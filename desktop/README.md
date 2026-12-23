# ChemEdit desktop

The ChemEdit web app (`../pwa`) in a small native window, built with [Tauri 2](https://tauri.app). It's the same app as https://ruzx.github.io/chemedit/, with what a browser can't do:

- **A real folder on any system.** The library and lab notebook work on a folder you choose (e.g. `Documents\ChemEdit` or your Obsidian vault), on Windows, macOS and Linux, and the app never asks for permission again. Start it with `--folder=PATH` to open a specific folder, e.g. a shared lab folder.
- **Open files from anywhere.** Double-click a `.cdxml`, `.cdx`, `.mol`, `.sdf`, `.rxn` or `.ket` file (the installer registers them), drop it on the window, or run `chemedit file.cdxml`. This also makes it the F4 editor in Total Commander. *Save* (Ctrl+S) writes straight back to the file; a binary `.cdx` is saved as `.cdxml` next to it.
- **Faithful CDXML saving.** A saved `.cdxml` keeps its styles and every untouched object exactly as they were (see the main README).
- **Faithful CDXML display.** A `.cdxml` or `.cdx` is drawn with the file's own document style (bond length, line widths, bond spacing, label and caption sizes), colours, bold/italic/coloured text, label justification (HO, MeO, CH3), bold, hashed, dashed and dative bonds, curved and half-head arrows, brackets, boxes, ovals, symbols, coloured ring areas, highlights and embedded pictures. Rules: `../docs/CDXML-notes.md`.
- **Chemistry clipboard (Windows).** Ctrl+V in the editor pastes structures copied from other chemistry drawing programs.
- **Open and save dialogs.** *Open file…* (Ctrl+O), *New drawing* (Ctrl+N) and *Save as…* (Ctrl+Shift+S) with all formats, a list of recent files, and a save dialog for every export.
- **Word, PowerPoint, Excel.** Opens the ChemDraw drawings embedded in `.docx`, `.pptx`, `.xlsx` and the older `.doc`, `.ppt`, `.xls`; you edit a copy.
- **Your files are safe.** Unsaved changes are asked about before the window closes; after a crash or power cut the unsaved drawing is offered at the next start; before a file on disk is overwritten for the first time, the earlier version is copied to the app's own folder (newest 100, *Settings → Earlier versions of files*); and a file that another program changed meanwhile is not replaced without asking.
- **Report a problem.** Opens a prefilled GitHub issue in your browser, or copies the text. Unexpected errors are written to a small log on this computer (*Settings → Error log*). Nothing is sent by itself.
- **Updates itself.** Once a day (switch in *Settings*) it asks GitHub for the newest published release and offers it. The portable `.exe` and the AppImage are replaced where they are, with the old program kept as `…-previous`; the installed version runs the new setup program. The file must match the SHA-256 on GitHub. macOS and `.deb`: opens the release page.
- **Command search** (Ctrl+K), also in the web app: pages, files, experiments and every tool of the open editor.

Size: about 4 MB. It uses the web engine already on the computer (WebView2 on Windows, WebKit on macOS and Linux).

## Build

```bash
# once, in the repository root:
npm install
# then:
cd desktop
npm install
npx tauri build     # → src-tauri/target/release/chemedit(.exe) and installers in src-tauri/target/release/bundle/
npx tauri dev       # run while developing
npm run icons       # regenerate the icons from ../pwa/public/icons/icon-512.png
```

The build first runs `node ../pwa/build.mjs`; the window shows `pwa/app`.

On GitHub: *Actions → Desktop app → Run workflow*. It builds:
- **Windows:** `ChemEdit-portable.exe` (runs without installing) and the `-setup.exe` installer;
- **macOS:** `.dmg`;
- **Linux:** `.AppImage` and `.deb`.

## Files

| Path | What it is |
|---|---|
| `src-tauri/src/main.rs` | Native side: library folder access (`fs_*` commands, limited to the chosen folder), reading and writing opened files, dialogs, files from the OS, close handling, chemistry clipboard |
| `src-tauri/src/update.rs` | Finding, checking and installing a newer release. It relies on the names `ChemEdit-portable.exe`, `*-setup.exe` and `*.AppImage`, and on version tags such as `v1.14.0` |
| `src-tauri/tauri.conf.json` | Window, file associations, installers |
| `../pwa/src/desktop.ts` | Web-app side: opening and saving files, recent files, recovery, web links, close, clipboard |
| `../pwa/src/report.ts`, `drafts.ts`, `palette.ts` | Problem report and error log, copies of unsaved drawings, command search |
| `../pwa/src/store.ts` | `DesktopStore`: the library folder through Rust |
