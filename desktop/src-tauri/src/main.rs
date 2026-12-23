// ChemEdit desktop shell: a native window around the ChemEdit web app (pwa/), the same app as on the website.
// The Rust side only does what a web page can't: real file paths, native dialogs,
// opening files from the OS (command line, file associations, drag and drop),
// and reading ChemDraw's native clipboard formats on Windows.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod update;

use std::sync::Mutex;
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow, WindowEvent};
#[cfg(any(target_os = "macos", target_os = "ios"))]
use tauri::RunEvent;
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

/// Files the OS asked us to open before the page was ready, and whether the page is ready.
#[derive(Default)]
struct Pending {
    paths: Mutex<Vec<String>>,
    ready: Mutex<bool>,
}

#[tauri::command]
fn read_file(path: String) -> Result<Response, String> {
    std::fs::read(&path).map(Response::new).map_err(|e| format!("{path}: {e}"))
}

fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Raw bytes in the request body; the target path (URI-encoded) in the `path` header.
/// Written to a temporary file next to the target first, so a failed save never leaves a half-written file.
#[tauri::command]
fn write_file(request: Request<'_>) -> Result<(), String> {
    let path = request
        .headers()
        .get("path")
        .and_then(|v| v.to_str().ok())
        .map(percent_decode)
        .ok_or("missing path")?;
    let InvokeBody::Raw(data) = request.body() else {
        return Err("expected raw bytes".into());
    };
    write_atomic(std::path::Path::new(&path), data).map_err(|e| format!("{path}: {e}"))
}

// ---------------------------------------------------------------- library folder (the web app's DesktopStore)

/// `root` joined with a relative path from the app ("ELN/EXP-001.md"); refuses anything that would leave `root`.
fn inside(root: &str, rel: &str) -> Result<std::path::PathBuf, String> {
    let mut p = std::path::PathBuf::from(root);
    for part in rel.split(['/', '\\']).filter(|s| !s.is_empty()) {
        if part == ".." || part == "." || part.contains(':') {
            return Err(format!("invalid path: {rel}"));
        }
        p.push(part);
    }
    Ok(p)
}

#[derive(serde::Serialize)]
struct FsEntry {
    name: String,
    dir: bool,
    mtime: f64,
    size: u64,
}

fn entry_of(name: String, md: &std::fs::Metadata) -> FsEntry {
    let mtime = md
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as f64)
        .unwrap_or(0.0);
    FsEntry { name, dir: md.is_dir(), mtime, size: if md.is_dir() { 0 } else { md.len() } }
}

#[tauri::command]
async fn fs_list(root: String, rel: String, stat: bool) -> Result<Vec<FsEntry>, String> {
    let dir = inside(&root, &rel)?;
    let mut out = Vec::new();
    for e in std::fs::read_dir(&dir).map_err(|e| format!("{}: {e}", dir.display()))? {
        let Ok(e) = e else { continue };
        let name = e.file_name().to_string_lossy().into_owned();
        if stat {
            if let Ok(md) = e.metadata() {
                out.push(entry_of(name, &md));
            }
        } else {
            let dir = e.file_type().map(|t| t.is_dir()).unwrap_or(false);
            out.push(FsEntry { name, dir, mtime: 0.0, size: 0 });
        }
    }
    Ok(out)
}

#[tauri::command]
async fn fs_read(root: String, rel: String) -> Result<Response, String> {
    let p = inside(&root, &rel)?;
    std::fs::read(&p).map(Response::new).map_err(|e| format!("{rel}: {e}"))
}

#[tauri::command]
fn fs_write(request: Request<'_>) -> Result<(), String> {
    let h = |k: &str| request.headers().get(k).and_then(|v| v.to_str().ok()).map(percent_decode);
    let (Some(root), Some(rel)) = (h("root"), h("rel")) else {
        return Err("missing path".into());
    };
    let InvokeBody::Raw(data) = request.body() else {
        return Err("expected raw bytes".into());
    };
    let p = inside(&root, &rel)?;
    if let Some(parent) = p.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("{rel}: {e}"))?;
    }
    write_atomic(&p, data).map_err(|e| format!("{rel}: {e}"))
}

#[tauri::command]
async fn fs_remove(root: String, rel: String) -> Result<(), String> {
    if rel.trim_matches(['/', '\\']).is_empty() {
        return Err("refusing to delete the library folder itself".into());
    }
    let p = inside(&root, &rel)?;
    let r = if p.is_dir() { std::fs::remove_dir_all(&p) } else { std::fs::remove_file(&p) };
    r.map_err(|e| format!("{rel}: {e}"))
}

#[tauri::command]
async fn fs_mkdir(root: String, rel: String) -> Result<(), String> {
    std::fs::create_dir_all(inside(&root, &rel)?).map_err(|e| format!("{rel}: {e}"))
}

#[tauri::command]
async fn fs_stat(root: String, rel: String) -> Result<Option<FsEntry>, String> {
    let p = inside(&root, &rel)?;
    Ok(std::fs::metadata(&p).ok().map(|md| entry_of(String::new(), &md)))
}

/// Open a file of the library with the program the system uses for it (Excel for .xlsx, a PDF reader, …).
#[tauri::command]
async fn fs_open(root: String, rel: String) -> Result<(), String> {
    let p = inside(&root, &rel)?;
    if !p.is_file() {
        return Err(format!("{rel}: not found"));
    }
    #[cfg(target_os = "windows")]
    let r = std::process::Command::new("explorer").arg(&p).spawn();
    #[cfg(target_os = "macos")]
    let r = std::process::Command::new("open").arg(&p).spawn();
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    let r = std::process::Command::new("xdg-open").arg(&p).spawn();
    r.map(|_| ()).map_err(|e| format!("{rel}: {e}"))
}

#[tauri::command]
async fn pick_folder(app: AppHandle, title: Option<String>) -> Option<String> {
    app.dialog()
        .file()
        .set_title(title.unwrap_or_else(|| "Choose the folder for your ChemEdit files".into()))
        .blocking_pick_folder()
        .and_then(|f| f.into_path().ok())
        .map(|p| p.to_string_lossy().into_owned())
}

fn write_atomic(path: &std::path::Path, data: &[u8]) -> std::io::Result<()> {
    let tmp = path.with_extension(format!(
        "{}chemedit-tmp",
        path.extension().map(|e| format!("{}.", e.to_string_lossy())).unwrap_or_default()
    ));
    std::fs::write(&tmp, data)?;
    std::fs::rename(&tmp, path).or_else(|_| {
        // renaming over an existing file can fail on some network shares: write directly instead
        let _ = std::fs::remove_file(&tmp);
        std::fs::write(path, data)
    })
}

#[tauri::command]
async fn pick_open(app: AppHandle, exts: Vec<String>) -> Vec<String> {
    let refs: Vec<&str> = exts.iter().map(String::as_str).collect();
    app.dialog()
        .file()
        .set_title("Open structure")
        .add_filter("Chemical structures", &refs)
        .add_filter("All files", &["*"])
        .blocking_pick_files()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|f| f.into_path().ok())
        .map(|p| p.to_string_lossy().into_owned())
        .collect()
}

/// Save dialog. `filters` are (label, extension) pairs, the default one first. A name typed without one of these
/// extensions gets the default one.
#[tauri::command]
async fn pick_save(app: AppHandle, default_name: String, dir: Option<String>, filters: Vec<(String, String)>) -> Option<String> {
    let first = filters.first()?.1.clone();
    let mut dlg = app.dialog().file().set_title("Save as").set_file_name(&default_name);
    if let Some(d) = dir.filter(|d| !d.is_empty()) {
        dlg = dlg.set_directory(d);
    }
    for (label, ext) in &filters {
        dlg = dlg.add_filter(label, &[ext.as_str()]);
    }
    let path = dlg.blocking_save_file().and_then(|f| f.into_path().ok())?;
    let has = path
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .is_some_and(|e| filters.iter().any(|(_, x)| x.eq_ignore_ascii_case(&e)));
    if has || first.is_empty() {
        return Some(path.to_string_lossy().into_owned());
    }
    let full = format!("{}.{first}", path.to_string_lossy());
    // the dialog asked about replacing the name as typed, not about this one
    if std::path::Path::new(&full).exists() {
        let name = std::path::Path::new(&full).file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        let ok = app
            .dialog()
            .message(format!("{name} already exists. Replace it?"))
            .title("Save as")
            .kind(MessageDialogKind::Warning)
            .buttons(MessageDialogButtons::OkCancel)
            .blocking_show();
        if !ok {
            return None;
        }
    }
    Some(full)
}

/// When the file was last changed (ms since 1970); None if it does not exist.
#[tauri::command]
async fn file_mtime(path: String) -> Option<f64> {
    std::fs::metadata(&path).ok().map(|md| entry_of(String::new(), &md).mtime)
}

// ---------------------------------------------------------------- earlier versions, error log, web links

const KEEP_BACKUPS: usize = 100;

/// Copy a file as it is on disk into the app's own "backups" folder, before it is overwritten for the first time.
/// `stamp` (local time, from the page) goes into the name; only the newest KEEP_BACKUPS copies are kept.
#[tauri::command]
async fn backup_file(app: AppHandle, path: String, stamp: String) -> Result<(), String> {
    let src = std::path::Path::new(&path);
    if !src.is_file() {
        return Ok(());
    }
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("backups");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let stamp: String = stamp.chars().filter(|c| c.is_ascii_digit() || *c == '-' || *c == ' ').take(32).collect();
    let stem = src.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    let ext = src.extension().map(|s| format!(".{}", s.to_string_lossy())).unwrap_or_default();
    // read + write, not copy: the copy's own time says when it was made, which the clean-up goes by
    let data = std::fs::read(src).map_err(|e| e.to_string())?;
    std::fs::write(dir.join(format!("{stem} {stamp}{ext}")), data).map_err(|e| e.to_string())?;
    let mut old: Vec<(std::time::SystemTime, std::path::PathBuf)> = std::fs::read_dir(&dir)
        .map_err(|e| e.to_string())?
        .flatten()
        .filter_map(|e| {
            let md = e.metadata().ok()?;
            (md.is_file()).then_some((md.modified().ok()?, e.path()))
        })
        .collect();
    old.sort();
    for (_, p) in old.iter().take(old.len().saturating_sub(KEEP_BACKUPS)) {
        let _ = std::fs::remove_file(p);
    }
    Ok(())
}

/// Append an unexpected error to errors.log in the app's log folder (kept small: one older file, half a megabyte each).
#[tauri::command]
async fn log_error(app: AppHandle, text: String) -> Result<(), String> {
    use std::io::Write;
    let dir = app.path().app_log_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = dir.join("errors.log");
    if std::fs::metadata(&file).map(|m| m.len() > 512 * 1024).unwrap_or(false) {
        let _ = std::fs::rename(&file, dir.join("errors.old.log"));
    }
    let mut f = std::fs::OpenOptions::new().create(true).append(true).open(&file).map_err(|e| e.to_string())?;
    writeln!(f, "{text}\n").map_err(|e| e.to_string())
}

/// Show one of the app's own folders in Explorer / Finder.
#[tauri::command]
async fn open_app_folder(app: AppHandle, which: String) -> Result<(), String> {
    let dir = match which.as_str() {
        "logs" => app.path().app_log_dir(),
        "backups" => app.path().app_data_dir().map(|d| d.join("backups")),
        _ => return Err("unknown folder".into()),
    }
    .map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    system_open(dir.as_os_str())
}

/// Hand a web or mail address to the system's browser. Anything else is refused, so a link in a note cannot start a program.
#[tauri::command]
async fn open_url(url: String) -> Result<(), String> {
    if !is_web_address(&url) {
        return Err("not a web address".into());
    }
    #[cfg(target_os = "windows")]
    return std::process::Command::new("rundll32")
        .arg("url.dll,FileProtocolHandler")
        .arg(&url)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string());
    #[cfg(not(target_os = "windows"))]
    system_open(std::ffi::OsStr::new(&url))
}

fn is_web_address(url: &str) -> bool {
    let l = url.to_ascii_lowercase();
    (l.starts_with("https://") || l.starts_with("http://") || l.starts_with("mailto:"))
        && !url.chars().any(|c| c.is_control() || c.is_whitespace() || matches!(c, '"' | '<' | '>' | '`'))
}

fn system_open(what: &std::ffi::OsStr) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    let prog = "explorer";
    #[cfg(target_os = "macos")]
    let prog = "open";
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    let prog = "xdg-open";
    std::process::Command::new(prog).arg(what).spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
fn set_title(window: WebviewWindow, title: String) {
    let _ = window.set_title(&title);
}

/// Files given on the command line (Windows/Linux file associations, "Open with", Total Commander F4…) plus any
/// the OS sent before the page loaded (macOS). Calling this also tells the shell that the page is ready.
#[tauri::command]
fn startup_paths(pending: State<'_, Pending>) -> Vec<String> {
    *pending.ready.lock().unwrap() = true;
    let mut out: Vec<String> = std::env::args()
        .skip(1)
        .filter(|a| !a.starts_with('-'))
        .collect();
    out.append(&mut pending.paths.lock().unwrap());
    out
}

/// `--folder=PATH` on the command line: open the library on that folder (e.g. a shared lab folder).
#[tauri::command]
fn startup_folder() -> Option<String> {
    std::env::args().find_map(|a| a.strip_prefix("--folder=").map(str::to_string))
}

#[tauri::command]
fn quit(app: AppHandle) {
    app.exit(0);
}

#[derive(serde::Serialize)]
struct ClipOut {
    format: String,
    data: Vec<u8>,
}

/// ChemDraw puts its native binary (CDX) and an MDL Molfile flavour on the Windows clipboard under custom names,
/// which the web clipboard can't see.
#[cfg(windows)]
#[tauri::command]
fn read_chemdraw_clipboard() -> Option<ClipOut> {
    use clipboard_win::{formats, get_clipboard, register_format};
    for name in ["ChemDraw Interchange Format", "MDLCT", "MDL_Molfile"] {
        if let Some(id) = register_format(name) {
            if let Ok(data) = get_clipboard::<Vec<u8>, _>(formats::RawData(id.get())) {
                if !data.is_empty() {
                    return Some(ClipOut { format: name.to_string(), data });
                }
            }
        }
    }
    None
}

#[cfg(not(windows))]
#[tauri::command]
fn read_chemdraw_clipboard() -> Option<ClipOut> {
    None
}

fn main() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Pending::default())
        .invoke_handler(tauri::generate_handler![
            read_file,
            write_file,
            fs_list,
            fs_read,
            fs_write,
            fs_remove,
            fs_mkdir,
            fs_stat,
            fs_open,
            pick_folder,
            pick_open,
            pick_save,
            file_mtime,
            backup_file,
            log_error,
            open_app_folder,
            open_url,
            update::update_check,
            update::update_install,
            set_title,
            startup_paths,
            startup_folder,
            quit,
            read_chemdraw_clipboard
        ])
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                // let the page ask about unsaved changes — unless it never loaded
                let ready = *window.state::<Pending>().ready.lock().unwrap();
                if ready {
                    api.prevent_close();
                    let _ = window.emit("close-requested", ());
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building ChemEdit");

    app.run(|_handle, _event| {
        // macOS delivers "open with" / double-clicked files as an event, not on the command line
        #[cfg(any(target_os = "macos", target_os = "ios"))]
        if let RunEvent::Opened { urls } = &_event {
            let paths: Vec<String> = urls
                .iter()
                .filter_map(|u| u.to_file_path().ok())
                .map(|p| p.to_string_lossy().into_owned())
                .collect();
            let pending = _handle.state::<Pending>();
            if *pending.ready.lock().unwrap() {
                let _ = _handle.emit("open-paths", paths);
            } else {
                pending.paths.lock().unwrap().extend(paths);
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_web_addresses_are_opened() {
        assert!(is_web_address("https://github.com/ruzx/ChemEdit/issues/new?title=a%20b"));
        assert!(is_web_address("mailto:someone@example.org"));
        for bad in ["file:///C:/Windows/System32/calc.exe", "C:\\Windows\\calc.exe", "javascript:alert(1)", "https://a b", "https://a\"b", "ms-settings:", ""] {
            assert!(!is_web_address(bad), "{bad}");
        }
    }

    #[test]
    fn library_paths_stay_inside() {
        assert!(inside("/lib", "ELN/EXP-001.md").is_ok());
        for bad in ["../x", "a/../../x", "C:/x", "./x"] {
            assert!(inside("/lib", bad).is_err(), "{bad}");
        }
    }
}
