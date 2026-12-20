# ChemEdit

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25458014.svg)](https://doi.org/10.5281/zenodo.25458014)

A free chemical structure editor and lab notebook for Windows, macOS, Linux, Android and the browser.

- **Keeps CDXML files intact.** Open a `.cdxml`, change it, save it: styles, fonts and every object you didn't touch are written back exactly as they were; only what you edited is rewritten.
- **Opens and saves:** `.cdxml`, `.cdx` (read), `.mol`, `.sdf`, `.rxn`, `.ket`, `.smi`, and `.svg` with the drawing embedded.
- **Structure library and lab notebook:** experiments with stoichiometry, reaction scheme and lab book, stored as ordinary files in a folder you choose (the same format as the Obsidian plugin).
- **Also inside Obsidian:** the same editor in your notes, with a lab notebook, synthesis-plan mind maps and offline ¹H/¹³C NMR prediction. See [docs/obsidian-plugin.md](docs/obsidian-plugin.md).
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
- Dashboard, route map, calculators and HTE planner: see the handout [docs/user-guide.md](docs/user-guide.md). What changed and when: [docs/CHANGELOG.md](docs/CHANGELOG.md).

## Build it yourself

Needs [Node.js](https://nodejs.org) 20+ and [Rust](https://rustup.rs).

```bash
npm install
cd desktop
npm install
npx tauri build      # → desktop/src-tauri/target/release/chemedit.exe (portable) + installer in .../bundle/
```

Web version only: `npm run build:pwa` → `pwa/app/`.

## Citing

If you use ChemEdit in your work, please cite it:

> Sitdikov, R. *ChemEdit: chemical structure editor and lab notebook.* Zenodo. https://doi.org/10.5281/zenodo.25458014

This DOI always points to the latest version. GitHub's *Cite this repository* button gives the same citation in APA and BibTeX.

## Licence

Apache-2.0 © Ruzal Sitdikov
