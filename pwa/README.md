# ChemEdit PWA — structures & lab notebook (standalone, offline)

A free tool made mainly for teaching and learning chemistry.

A standalone version of ChemEdit that runs in any modern browser and installs like a normal app (Windows, macOS, Android, iOS). No Obsidian, no server and no account: files stay on your device and everything works offline.

It reuses the same engine as the Obsidian plugin and the Google Docs add-on (`../src/chem`, `../src/editor`, `../src/render`). Nothing is copied, so engine fixes reach all three.

## Run it

```bash
npm run serve:pwa          # → http://localhost:5174  (the built app is already in pwa/app)
```

Open the address in Chrome or Edge and click the **Install** icon in the address bar. ChemEdit then gets its own window, a Start-menu entry and file associations. Use `localhost` rather than opening `index.html` directly: offline mode and installing need http(s).

To publish it together with your website, run `npm run site` (see `site/README.md`). The app is then served at `/chemedit/`.

```bash
npm run build:pwa          # rebuild pwa/app after changing the code (esbuild, ~1 s)
```

## Where files are saved

On first start, choose one of two places:

| | Folder on this computer (recommended) | Inside the browser |
|---|---|---|
| Browsers | Chrome / Edge on Windows, macOS, Linux | all, including phones and Safari |
| Files | real files in e.g. `Documents\ChemEdit` | IndexedDB, private to this browser |
| Backup | your normal backup / OneDrive / Git | Settings → Download backup (one .json) |
| Obsidian | point a vault at the same folder | — |

You can switch later in **Settings**; files are copied across.

## Structures

- Thumbnail grid of the folder. Opens `.svg` (with ChemEdit data), `.chemedit`, `.mol`, `.sdf`, `.rxn`, `.cdxml`, `.ket` and `.smi`. Sub-folders, filter, drag & drop import.
- **Double-click** a card (double-tap on touch) to edit. **Save** (Ctrl+S) writes the file back in its own format. Change the name or format in the editor's title bar to save a copy.
- New structures default to **SVG with the drawing embedded**. Explorer and Finder show it as an image, Word and PowerPoint take it as a picture, and ChemEdit and the Obsidian plugin can still edit it. Change the default in Settings.
- ⋯ menu: copy SMILES, copy as PNG (paste into Word), download PNG, save a copy in another format, duplicate, rename, delete.
- **Substructure search**: draw a fragment, and only structures containing it stay.
- **From SMILES / name**: name lookup uses OPSIN/PubChem when online. Everything else works offline.
- Installed on Windows or macOS, ChemEdit opens `.mol/.sdf/.rxn/.cdxml/.ket/.smi` files from Explorer or Finder ("Open with ChemEdit"), and Save writes straight back to that file.

## Lab notebook (ELN)

- Experiments are Markdown notes in the `ELN` folder with front matter and a YAML `eln` block. This is **the same format as the Obsidian plugin**, so one folder works in both.
- The dashboard has status chips with counts, a project filter, search, average yield and product thumbnails.
- Each experiment has:
  - a reaction scheme (double-click to draw; reactants and products update from the drawing)
  - editable conditions
  - a stoichiometry table: double-click a value to edit; mass, volume, mmol, density or molarity; limiting reagent; purity; manual MW
  - products with theoretical amounts, isolated mass, yield and atom economy
  - Copy table (for Excel) and Next step → (a follow-up experiment with this product as the limiting reagent)
- Lab-book buttons, following the plugin's MBook template:
  - **Step**: numbered, with reagent phrases such as `4-bromoanisole (187.0 mg, 1.00 mmol, 1 eq.)` and a time stamp, plus an automatic day header
  - **Observe**, **Time** (start/end), **Photo**, **Work-up**, **Conclusion**
  - **Photo**: uses the camera on phones; the image is downscaled and saved to `ELN/media`
  - **Characterization**: ¹H/¹³C NMR lines, HRMS calcd [M+H]⁺ and Anal. calcd, with the numbers filled in
- Notes are Markdown and saved automatically. `![[photo.jpg]]` embeds and `$smiles=` render as in Obsidian.
- Print / PDF from the ⋯ menu prints just the experiment.

The chemistry games are now a separate app: see `../arcade` (ChemGame).

## Layout

```
pwa/
  src/main.ts        shell, navigation, settings, install, service-worker registration
  src/store.ts       folder (File System Access) and IndexedDB storage behind one API
  src/library.ts     structure library        src/editorview.ts  full-screen editor
  src/elnfile.ts     ELN note format           src/elnview.ts     ELN screens
  src/yaml.ts        small YAML reader/writer  src/md.ts          Markdown preview
  public/            index.html, manifest (file handlers, shortcuts), sw.js, icons
  app/               built app — this is what you serve or host
  build.mjs · serve.mjs
```

For scripts and tests there is a small console API: `ChemEditPWA.app.store.list("")`, or `ChemEditPWA.useFolderHandle(handle)`.
