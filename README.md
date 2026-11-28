# ChemEdit

A free chemical structure editor and lab notebook for Windows, macOS, Linux, Android and the browser.

- **Keeps CDXML files intact.** Open a `.cdxml`, change it, save it: styles, fonts and every object you didn't touch are written back exactly as they were; only what you edited is rewritten.
- **Opens and saves:** `.cdxml`, `.cdx` (read), `.mol`, `.sdf`, `.rxn`, `.ket`, `.smi`, and `.svg` with the drawing embedded.
- **Structure library and lab notebook:** experiments with stoichiometry, reaction scheme and lab book, stored as ordinary files in a folder you choose (the same format as the Obsidian plugin).
- **Fast and small:** about 4 MB. It works offline, with no account, and your files stay on your computer.

## Download

| System | File |
|---|---|
| Windows | `ChemEdit-portable.exe` (no installation; just run it) or `ChemEdit_…_x64-setup.exe` (installs and registers file types) |
| macOS | `ChemEdit_…_universal.dmg` |
| Linux | `ChemEdit_…_amd64.AppImage` or `.deb` |
| Browser / Android / iPhone | https://ruzx.github.io/chemedit/ (choose *Install app* in the browser menu) |

Files are on the [Releases](../../releases) page, or under *Actions → Build ChemEdit* → latest run → *Artifacts*.

The Windows app uses Microsoft WebView2, which Windows 11 and up-to-date Windows 10 already include. Windows may warn that the app is unrecognised: click *More info → Run anyway*.

## Use

- Double-click a `.cdxml` or `.mol` file, drop it on the window, or run `chemedit file.cdxml`. Ctrl+S saves back to the same file.
- `chemedit --folder=D:\Lab\ChemEdit` opens the library on that folder (e.g. a shared lab folder).
- In Total Commander, set `chemedit.exe` as the F4 editor for structure files.
- On Windows, Ctrl+V also pastes structures copied from other chemistry drawing programs.

## Build it yourself

Needs [Node.js](https://nodejs.org) 20+ and [Rust](https://rustup.rs).

```bash
npm install
cd desktop
npm install
npx tauri build      # → desktop/src-tauri/target/release/chemedit.exe (portable) + installer in .../bundle/
```

Web version only: `npm run build:pwa` → `pwa/app/`.

## Licence

Apache-2.0 © Ruzal Sitdikov
