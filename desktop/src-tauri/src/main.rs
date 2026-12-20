// ChemEdit desktop shell: a native window around the ChemEdit web app (pwa/), the same app as on the website.
// The Rust side only does what a web page can't: real file paths, native dialogs,
// opening files from the OS (command line, file associations, drag and drop),
// and reading ChemDraw's native clipboard formats on Windows.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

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
async fn pick_open(app: AppHandle, exts: Vec<String>) -> Option<String> {
    let refs: Vec<&str> = exts.iter().map(String::as_str).collect();
    app.dialog()
        .file()
        .set_title("Open structure")
        .add_filter("Chemical structures", &refs)
        .add_filter("All files", &["*"])
        .blocking_pick_file()
        .and_then(|f| f.into_path().ok())
        .map(|p| p.to_string_lossy().into_owned())
}

#[tauri::command]
async fn pick_save(app: AppHandle, default_name: String, ext: String, label: String) -> Option<String> {
    let path = app
        .dialog()
        .file()
        .set_title("Save as")
        .set_file_name(&default_name)
        .add_filter(label, &[ext.as_str()])
        .blocking_save_file()
        .and_then(|f| f.into_path().ok())?;
    // make sure the chosen format's extension is there (some dialogs drop it)
    let mut p = path.to_string_lossy().into_owned();
    if !p.to_lowercase().ends_with(&format!(".{}", ext.to_lowercase())) {
        p.push('.');
        p.push_str(&ext);
    }
    Some(p)
}

#[tauri::command]
async fn confirm(app: AppHandle, message: String) -> bool {
    app.dialog()
        .message(message)
        .title("ChemEdit")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancel)
        .blocking_show()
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
            confirm,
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
