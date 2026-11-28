# ChemEdit

A free chemical structure editor and lab notebook by Ruzal Sitdikov. One engine, five ways to use it:

| Part | Folder | What it is | How people get it |
|---|---|---|---|
| **Obsidian plugin** (ChemEdit Universal) | `src/`, `manifest.json` | Structures in notes, ELN, lab workspace, synthesis plans, HTE planner, NMR prediction, calculators | Obsidian community plugins / GitHub release |
| **Web app** (PWA) | `pwa/` | Structure library, lab notebook, spectra viewer; offline, installable | https://ruzx.github.io/chemedit/ |
| **Desktop app** | `desktop/` | The web app in a native window (Windows, macOS, Linux): real folders, double-click `.cdxml`/`.mol` files, ChemDraw-faithful saving, ChemDraw clipboard on Windows | GitHub *Actions → Desktop app* (portable `.exe`, installers) |
| **ChemGame** | `arcade/` | Organic-chemistry learning games | https://ruzx.github.io/chemgame/ |
| **Google Docs add-on** | `addon/` | Draw structures in Google Docs and edit them again later | Apps Script (`clasp push`) |

Everything shares the engine in `src/chem` (SMILES, Molfile, CDXML, CDX, KET… formats, layout, stereo), `src/render` (SVG drawing) and `src/editor` (the drawing editor). A fix there reaches every part.

## ChemDraw files

Open a ChemDraw `.cdxml`, edit it, save it, and ChemDraw sees its own file again:
- the header (document settings, fonts, colours, page) and every object you didn't touch are written back **exactly** as ChemDraw wrote them;
- only edited or new structures, texts and arrows are rewritten, at their original position and scale.

Shapes, brackets, curved arrows and other objects ChemEdit can't edit are drawn on the canvas and kept in the file.

Tested on real schemes (`test/S3_…cdxml`, `test/S5_…cdxml`): an unchanged save keeps all page objects, compared element by element (162/162 and 166/166).

## Build

Requires Node.js 20+. For the desktop app you also need [Rust](https://rustup.rs).

```bash
npm install
npm run build:plugin     # → main.js, styles.css (Obsidian plugin; copy with manifest.json into .obsidian/plugins/chemedit-universal/)
npm run build:pwa        # → pwa/app/   (web app)
npm run build:arcade     # → arcade/app/ (ChemGame)
npm run build:addon      # → addon/dist/ (Google Docs add-on)
npm run desktop          # → desktop/src-tauri/target/release/chemedit(.exe) + installers
npm test                 # engine tests
npm run serve:pwa        # try the web app at http://localhost:5174
```

## Publish

- **Website** (`ruzx.github.io`): `npm run site` builds the web app and ChemGame and copies them into `../ruzx.github.io/chemedit` and `/chemgame`. Then commit and push the website repository. Nothing else on the site (home, CV, blog) is touched.
- **Desktop app**: on GitHub, *Actions → Desktop app → Run workflow*, then download the artifacts. Or push a tag `app-v1.11.0` to get a draft release.
- **Obsidian plugin**: push a tag `1.11.0`. The *Release* workflow builds and attests `main.js`, `styles.css` and `manifest.json` and makes a GitHub release.
- **App stores** (Microsoft Store, Google Play): see `store/README.md`. The store packages open the website, so they update themselves.

## More

- [docs/obsidian-plugin.md](docs/obsidian-plugin.md): everything about the Obsidian plugin (features, syntax, changelog)
- [pwa/README.md](pwa/README.md): web app
- [desktop/README.md](desktop/README.md): desktop app
- [store/README.md](store/README.md): Microsoft Store and Google Play
