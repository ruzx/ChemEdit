// Updates the app from the project's GitHub releases (Windows portable .exe and installer, Linux AppImage).
// Only two requests are made, both to GitHub: which release is newest, and the file itself. Nothing about the user or
// their files is sent. The file is checked against the SHA-256 that GitHub publishes for it before it is used.

use std::io::Read;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter};

const LATEST: &str = "https://api.github.com/repos/ruzx/ChemEdit/releases/latest";
const DOWNLOADS: &str = "https://github.com/ruzx/ChemEdit/releases/download/";
const MAX_SIZE: u64 = 200 * 1024 * 1024;

#[derive(serde::Deserialize)]
struct Asset {
    name: String,
    size: u64,
    digest: Option<String>,
    browser_download_url: String,
}

#[derive(serde::Deserialize)]
struct Release {
    tag_name: String,
    #[serde(default)]
    assets: Vec<Asset>,
}

/// How this copy of the app is run, which decides how it is updated.
#[derive(Clone, Debug, PartialEq)]
#[allow(dead_code)] // each system uses only some of these
enum Kind {
    /// one file that is replaced where it is
    Portable(PathBuf),
    AppImage(PathBuf),
    /// installed with the setup program: the new setup program is run
    Installed,
    /// macOS, .deb: the user downloads the new version
    Manual,
}

fn kind() -> Kind {
    #[cfg(target_os = "windows")]
    if let Ok(exe) = std::env::current_exe() {
        let setup = exe.parent().is_some_and(|d| d.join("uninstall.exe").exists());
        return if setup { Kind::Installed } else { Kind::Portable(exe) };
    }
    #[cfg(target_os = "linux")]
    if let Some(p) = std::env::var_os("APPIMAGE") {
        return Kind::AppImage(p.into());
    }
    Kind::Manual
}

fn asset_for<'a>(kind: &Kind, assets: &'a [Asset]) -> Option<&'a Asset> {
    assets.iter().find(|a| match kind {
        Kind::Portable(_) => a.name.eq_ignore_ascii_case("ChemEdit-portable.exe"),
        Kind::AppImage(_) => a.name.ends_with(".AppImage"),
        Kind::Installed => a.name.ends_with("-setup.exe"),
        Kind::Manual => false,
    })
}

fn numbers(v: &str) -> Option<[u64; 3]> {
    let mut it = v.trim().trim_start_matches('v').split('.');
    let out = [it.next()?.parse().ok()?, it.next()?.parse().ok()?, it.next()?.parse().ok()?];
    it.next().is_none().then_some(out)
}
fn is_newer(a: &str, b: &str) -> bool {
    matches!((numbers(a), numbers(b)), (Some(x), Some(y)) if x > y)
}

/// "sha256:<64 hex digits>" → the digits
fn sha256_of(digest: &str) -> Option<String> {
    let h = digest.strip_prefix("sha256:")?.to_ascii_lowercase();
    (h.len() == 64 && h.bytes().all(|c| c.is_ascii_hexdigit())).then_some(h)
}

/// Put `fresh` in the place of `exe` and keep the old program next to it as "<name>-previous". A running program can
/// be renamed on Windows, but not overwritten. If the second step fails, the first is undone.
fn swap(exe: &Path, fresh: &Path) -> std::io::Result<PathBuf> {
    let mut name = exe.file_stem().unwrap_or_default().to_os_string();
    name.push("-previous");
    if let Some(e) = exe.extension() {
        name.push(".");
        name.push(e);
    }
    let old = exe.with_file_name(name);
    if old.exists() {
        std::fs::remove_file(&old)?;
    }
    std::fs::rename(exe, &old)?;
    if let Err(e) = std::fs::rename(fresh, exe) {
        let _ = std::fs::rename(&old, exe);
        return Err(e);
    }
    Ok(old)
}

#[derive(serde::Serialize)]
pub struct Found {
    version: String,
    newer: bool,
    /// the app can install it by itself
    auto: bool,
    portable: bool,
}

#[cfg(not(any(target_os = "windows", target_os = "linux")))]
mod net {
    pub fn text(_: &str) -> Result<String, String> { Err("not available on this system".into()) }
    pub fn file(_: &str, _: u64, _: &str, _: &std::path::Path, _: impl Fn(u64)) -> Result<(), String> { text("").map(|_| ()) }
}

#[cfg(any(target_os = "windows", target_os = "linux"))]
mod net {
    use super::*;
    use sha2::{Digest, Sha256};
    use std::io::Write;
    use std::time::Duration;

    fn client(total: u64) -> Result<reqwest::blocking::Client, String> {
        reqwest::blocking::Client::builder()
            .user_agent("ChemEdit") // GitHub wants one; it names the program and nothing else
            .https_only(!cfg!(debug_assertions))
            .connect_timeout(Duration::from_secs(15))
            .timeout(Duration::from_secs(total))
            .build()
            .map_err(|e| e.to_string())
    }
    fn get(url: &str, total: u64) -> Result<reqwest::blocking::Response, String> {
        let r = client(total)?.get(url).send().map_err(|e| if e.is_connect() || e.is_timeout() { "no connection to GitHub".to_string() } else { e.to_string() })?;
        match r.status().as_u16() {
            200 => Ok(r),
            404 => Err("no published release yet".into()),
            403 | 429 => Err("GitHub is busy, try again later".into()),
            s => Err(format!("GitHub answered {s}")),
        }
    }
    pub fn text(url: &str) -> Result<String, String> {
        let mut s = String::new();
        get(url, 30)?.take(4 << 20).read_to_string(&mut s).map_err(|e| e.to_string())?;
        Ok(s)
    }
    /// Download to `to`; the file is removed again unless size and SHA-256 are right.
    pub fn file(url: &str, size: u64, sha: &str, to: &Path, progress: impl Fn(u64)) -> Result<(), String> {
        let run = || -> Result<(), String> {
            let mut r = get(url, 1800)?;
            let mut f = std::fs::File::create(to).map_err(|e| format!("cannot write in {}: {e}", to.parent().unwrap_or(to).display()))?;
            let (mut h, mut n, mut buf) = (Sha256::new(), 0u64, vec![0u8; 64 * 1024]);
            loop {
                let k = r.read(&mut buf).map_err(|e| format!("the download stopped: {e}"))?;
                if k == 0 {
                    break;
                }
                n += k as u64;
                if n > size {
                    return Err("the downloaded file is not the published one".into());
                }
                h.update(&buf[..k]);
                f.write_all(&buf[..k]).map_err(|e| e.to_string())?;
                progress(n * 100 / size.max(1));
            }
            f.sync_all().map_err(|e| e.to_string())?;
            let got: String = h.finalize().iter().map(|b| format!("{b:02x}")).collect();
            if n != size || got != sha {
                return Err("the downloaded file is not the published one".into());
            }
            Ok(())
        };
        let out = run();
        if out.is_err() {
            let _ = std::fs::remove_file(to);
        }
        out
    }
}

/// Test builds can be pointed at a local server; release builds always use GitHub.
fn source() -> (String, String) {
    #[cfg(debug_assertions)]
    if let Ok(base) = std::env::var("CHEMEDIT_UPDATE_TEST") {
        return (format!("{base}/latest"), format!("{base}/"));
    }
    (LATEST.into(), DOWNLOADS.into())
}

fn latest() -> Result<Release, String> {
    serde_json::from_str(&net::text(&source().0)?).map_err(|_| "GitHub sent an answer ChemEdit does not understand".to_string())
}

fn current(app: &AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
pub async fn update_check(app: AppHandle) -> Result<Found, String> {
    let now = current(&app);
    tauri::async_runtime::spawn_blocking(move || {
        let (r, k) = (latest()?, kind());
        let auto = asset_for(&k, &r.assets).is_some_and(|a| a.digest.as_deref().and_then(sha256_of).is_some());
        Ok(Found { newer: is_newer(&r.tag_name, &now), version: r.tag_name.trim_start_matches('v').to_string(), auto, portable: matches!(k, Kind::Portable(_) | Kind::AppImage(_)) })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Download, check and install the newest release, start it, and leave. The page has asked about unsaved work before.
#[tauri::command]
pub async fn update_install(app: AppHandle) -> Result<(), String> {
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || install(&handle)).await.map_err(|e| e.to_string())??;
    app.exit(0);
    Ok(())
}

fn install(app: &AppHandle) -> Result<(), String> {
    let (r, k) = (latest()?, kind());
    if !is_newer(&r.tag_name, &current(app)) {
        return Err("this is already the newest version".into());
    }
    let a = asset_for(&k, &r.assets).ok_or("the release has no file for this system")?;
    let sha = a.digest.as_deref().and_then(sha256_of).ok_or("the release has no checksum")?;
    if !a.browser_download_url.starts_with(&source().1) || a.size == 0 || a.size > MAX_SIZE {
        return Err("the release does not look right".into());
    }
    let last = std::cell::Cell::new(u64::MAX);
    let progress = |p: u64| {
        if p != last.replace(p) {
            let _ = app.emit("update-progress", p);
        }
    };
    let keep: Vec<String> = std::env::args().filter(|x| x.starts_with("--folder=")).collect();
    match k {
        Kind::Portable(exe) | Kind::AppImage(exe) => {
            let mut name = exe.file_name().unwrap_or_default().to_os_string();
            name.push(".download");
            let fresh = exe.with_file_name(name);
            net::file(&a.browser_download_url, a.size, &sha, &fresh, progress)?;
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                std::fs::set_permissions(&fresh, std::fs::Permissions::from_mode(0o755)).map_err(|e| e.to_string())?;
            }
            let old = swap(&exe, &fresh).map_err(|e| {
                let _ = std::fs::remove_file(&fresh);
                format!("could not replace the program: {e}")
            })?;
            if let Err(e) = std::process::Command::new(&exe).args(&keep).spawn() {
                // the new one does not start: go back
                let _ = std::fs::remove_file(&exe);
                let _ = std::fs::rename(&old, &exe);
                return Err(format!("the new version did not start: {e}"));
            }
        }
        Kind::Installed => {
            let dir = std::env::temp_dir().join(format!("chemedit-update-{}", std::process::id()));
            std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
            let setup = dir.join("ChemEdit-setup.exe");
            net::file(&a.browser_download_url, a.size, &sha, &setup, progress)?;
            // /P: only a progress bar, /R: start the app afterwards (as Tauri's own updater does)
            std::process::Command::new(&setup).args(["/P", "/R", "/UPDATE"]).spawn().map_err(|e| format!("could not start the setup program: {e}"))?;
        }
        Kind::Manual => unreachable!("no asset"),
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn versions() {
        assert!(is_newer("v1.13.0", "1.12.9") && is_newer("1.10.0", "1.9.9") && is_newer("2.0.0", "1.99.99"));
        for (a, b) in [("v1.13.0", "1.13.0"), ("1.12.0", "1.13.0"), ("nightly", "1.0.0"), ("v1.14.0-beta", "1.13.0"), ("", "1.0.0")] {
            assert!(!is_newer(a, b), "{a} {b}");
        }
    }

    #[test]
    fn the_right_file() {
        let a = |n: &str| Asset { name: n.into(), size: 1, digest: None, browser_download_url: String::new() };
        let l = [a("ChemEdit_1.14.0_x64-setup.exe"), a("ChemEdit_1.14.0_amd64.AppImage"), a("ChemEdit-portable.exe"), a("main.js")];
        let n = |k| asset_for(&k, &l).map(|x| x.name.as_str());
        assert_eq!(n(Kind::Portable("x".into())), Some("ChemEdit-portable.exe"));
        assert_eq!(n(Kind::Installed), Some("ChemEdit_1.14.0_x64-setup.exe"));
        assert_eq!(n(Kind::AppImage("x".into())), Some("ChemEdit_1.14.0_amd64.AppImage"));
        assert_eq!(n(Kind::Manual), None);
        assert!(sha256_of(&format!("sha256:{}", "Ab".repeat(32))).is_some());
        assert!(sha256_of("sha256:12").is_none() && sha256_of(&format!("md5:{}", "ab".repeat(32))).is_none());
    }

    #[test]
    fn swapping_keeps_the_old_program_and_can_go_back() {
        let d = std::env::temp_dir().join(format!("chemedit-swap-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        let (exe, new) = (d.join("My ChemEdit.exe"), d.join("new"));
        std::fs::write(&exe, "1").unwrap();
        std::fs::write(&new, "2").unwrap();
        let old = swap(&exe, &new).unwrap();
        assert_eq!((std::fs::read_to_string(&exe).unwrap().as_str(), std::fs::read_to_string(&old).unwrap().as_str()), ("2", "1"));
        assert_eq!(old.file_name().unwrap(), "My ChemEdit-previous.exe");
        assert!(swap(&exe, &d.join("missing")).is_err());
        assert_eq!(std::fs::read_to_string(&exe).unwrap(), "2");
        std::fs::remove_dir_all(&d).unwrap();
    }
}
