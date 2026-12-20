# ChemEdit change log

Newest first. Each entry says what changed, where, and how it was checked.

## 1.12.0 (2026-12-20)

Release of everything below since 1.11.0: context pane, saved views, sized embeds, attachments, SI draft,
plate view, the lab pages in the web and desktop app, and the faithful CDXML look. Also fixes the web/desktop build
(`setTooltip` was missing from `pwa/src/obsidian-lite.ts`).

## 2026-12-19: context pane, saved views, sized embeds

**Context pane** (new, both apps). Follows the open experiment or compound note, or a step picked in the route map:
structure, formula and mass, whether it is in the inventory or compound library, the route around the experiment
(made from, goes on to make, other attempts at the same step), look-up links, and actions (open, show on route map,
repeat this experiment).
- Shared code: `src/plugin/contextpanel.ts` (the panel, plus the Obsidian side-bar view), `src/chem/synthesis.ts`
  (`contextFor`, pure and unit-tested), `src/chem/context.ts` (look-up link templates with `{{smiles}}`, `{{name}}`,
  `{{inchikey}}`; setting "Context panel: look-up links" in the plugin).
- App: **◧ Context** button, `pwa/src/labviews.ts` (`contextShow`), `pwa/src/main.ts`, `pwa/src/labhost.ts`
  (`workspace.trigger`). Obsidian: command "Open chem context", ribbon icon, right side bar.
- Nothing is sent anywhere until a look-up link is clicked.

**Saved views** for the experiment list: status, project, minimum yield, search, colour by yield. Stored in the settings
(`savedViews`), usable in an `eln-gallery` block as `view: <name>`. Files: `src/chem/views.ts` (pure, tested),
`src/plugin/lab.ts`, `src/plugin/embeds.ts`.

**Sized embeds**: `|WIDTHxHEIGHT`, `|WIDTH`, `|xHEIGHT` on `![[...]]`; `size:`, `width:`, `height:` in `chem-attach`.
Files: `src/attach/inbox.ts` (`parseEmbedSize`, `splitEmbed`), `src/attach/view.ts`, `src/plugin/render.ts`
(structure files), `src/plugin/attachments.ts`, `pwa/src/md.ts`, `pwa/src/elnview.ts`.

**Checked**: type checks (`pwa`, offline, `addon`, chemobile real and offline) and `npm test` pass, with 17 new tests
(sizes, views, route context, link templates). Headless Chrome: a 320 px sized table, save and re-apply a view,
colour by yield, the context pane follows a clicked neighbour. Obsidian mock page: context panel built from the real
`main.js`. Not tried in real Obsidian: the `|WIDTHxHEIGHT` suffix on `.cdxml`/`.mol` embeds, because it reads the embed
element Obsidian creates; please try `![[some.cdxml|300]]` once.

## 2026-12-18 (late): simple HTE plate screen, SI draft, Lab page in the app

**HTE planner, rebuilt as a plate map**
- A screen is now four plain steps: what varies down and across the plate, what is in every well, the plate with the
  yields, and the dispense list for the whole plate. Results can be pasted as a block from Excel; wells colour by
  yield and the best condition is named.
- New screens start empty. The worked example is gone from the menu, from the Lab tools list and from `calcBlock`.
- The old planner is still there as *Advanced planner* (prep step, stock solutions, timepoints, main effects,
  Bayesian next batch), with *← Simple plate view* to go back. Same `chem-calc` block either way.
- Files: `src/plugin/plateview.ts` (new), `src/plugin/calcview.ts` (switch, blank start), `src/chem/hte.ts`
  (`BLANK_HTE` now two empty factors), `src/plugin/plugin.css`, `pwa/src/labviews.ts` (wording).

**Supporting Information draft**
- Dashboard project cards have an **SI draft** button: it writes `SI/SI <project> <date>.md` from the completed
  experiments (general information placeholder, overview table, per-product procedure, yield line, characterisation,
  spectra file list), with `[ ]` where something is missing.
- Preview dialog with *Copy for Word* (rich text) and *Download .md*.
- Files: `src/chem/si.ts` (new, shared), `pwa/src/dashview.ts`, and in the plugin `src/plugin/sinote.ts` (new),
  command "Supporting information draft", SI draft button on the Lab project cards.

**Lab page in the desktop app**
- The app now runs the plugin's own Lab pages (inventory, orders, equipment, protocols, compounds, analytics,
  gallery, status board) instead of a second implementation, so both apps behave the same.
- `pwa/src/labhost.ts` grew the missing pieces of the Obsidian API (events, front matter, folders, file opening) and
  `pwa/src/labviews.ts` gained `labPage()` and `notePage()`; new **Lab** entry in the sidebar.
- Fixed: saving a calculator block from the app failed with "Couldn't locate the calculator block"
  (`getAbstractFileByPath` did not return the note being edited).
- Added the Lucide icons the Lab pages use to `pwa/src/obsidian-lite.ts`.

**Checked**
- `npx tsc --noEmit` for `pwa`, `tsconfig.offline.json` and `addon`, plus `npm test`: all pass.
- Headless Chrome: new plate screen renders, a typed yield is written back to the note, the dispense list adds up
  (0.05 mmol x 272.14 = 13.6 mg per well, 59.9 mg for four wells with 10% extra), the advanced switch works both
  ways, the SI draft saves and previews, and the Lab pages render inventory, compounds, board and experiments.
- Same checks in the Obsidian mock (`test/mock/lab.html`) against the built `main.js`.

## 2026-12-18 (evening): experiment folders, attachments, inbox, status board

**One folder per experiment** (Settings → Lab notebook, off by default)
- New experiments become `ELN/EXP-012/EXP-012.md`, a folder note as the Obsidian *Folder Notes* plugin expects.
  Photos, TLC images, spectra and attachments go into that folder.
- "Move existing experiments into folders…" converts older experiments with the files they link.
- Experiment folders are always read (no need for "Look in sub-folders").
- Files: `pwa/src/elnfile.ts` (`isFolderNote`, `mediaDirFor`, `newExperimentPath`, `moveExperimentsToFolders`),
  `pwa/src/elnview.ts`, `pwa/src/main.ts`, `pwa/src/ui.ts` (settings `elnFolderNotes`).

**Attachments** (new shared code in `src/attach/`, used by the app and the Obsidian plugin)
- `src/attach/view.ts`: shows JCAMP-DX spectra (zoomable plot, Copy XY), `.xlsx`/`.csv` tables (sheet tabs,
  Copy table), PDFs, images and other files.
- `src/attach/jcamp.ts`: the Spectra page's JCAMP-DX decoder without its dependencies.
- `src/attach/xlsx.ts`: own `.xlsx` reader (ZIP + XML, browser's DecompressionStream) and CSV reader.
- `src/attach/annotate.ts`: image annotator (arrow, circle, box, pen, text, numbered spots, colours, undo).
- `src/attach/inbox.ts`: experiment code in file names, Markdown for an attached file, `chem-attach` options.
- Lab book: new **📎 Attach** button; images in notes: click → *Annotate a copy*; `![[x.xlsx]]`, `![[x.jdx]]`,
  `![[x.pdf]]` embeds and ```` ```chem-attach ```` blocks are shown (`pwa/src/md.ts`, `pwa/src/elnview.ts`).
- Desktop app: *Open* starts the file's own program (Excel, PDF reader). New Rust command `fs_open`
  (`desktop/src-tauri/src/main.rs`) and `DesktopStore.openExternal` (`pwa/src/store.ts`).

**Inbox and quick photo**
- Settings → Lab notebook → *Inbox folder* (default `ELN/Inbox`) and *File the inbox automatically*.
  Files named with an experiment code (EXP-012_1H.jdx, IMG EXP12.jpg) are moved into that experiment when the
  dashboard opens; photos go to Experimental, everything else to Analytical Data. Files without a code stay.
- Dashboard: inbox banner with *File now*, and **📷 Photo to experiment** (pick the experiment, running first).
- Status board: drag a card to another column to change the status.
- Files: `pwa/src/elnfile.ts` (`inboxFiles`, `fileInbox`), `pwa/src/dashview.ts`, `pwa/src/app.css`.

**Obsidian plugin (chemobile)**: same folder option, a Status board page and ```` ```eln-board ```` block, Attach
button, `chem-attach` blocks, "Annotate a copy" on images, inbox watcher and "Photo to experiment" command.
See chemobile's README.

**Checked**: type checks (pwa, offline, addon; chemobile with Obsidian's types and offline) pass; `npm test` all
OK in both, with 6 new attachment tests; in headless Chrome with made-up files: folder-note experiment listed and
opened, JCAMP plot, xlsx and CSV tables shown, annotated copy saved and inserted, inbox filed 2 of 3 files into
the right experiments, "Move into folders" moved a note with its photo, quick photo saved into the running
experiment; chemobile in its mock Obsidian: status change from the board, chem-attach spectrum and table, inbox.

**Not done**: the desktop installer must be rebuilt (`cd desktop`, `npx tauri build`), because of the new `fs_open`
command. Editing an .xlsx inside ChemEdit is not possible; *Open* edits it in Excel.

## 2026-12-18: Dashboard, route map and lab calculators in the desktop/web app

**New pages**
- **Dashboard** (`pwa/src/dashview.ts`): counts, status board over the 7 experiment statuses, project cards with
  progress bar, best yield and last change, a to-do list (completed without yield, running unchanged > 7 days,
  planned > 14 days) and recently changed notes. Now the first item in the side bar.
- **Routes** (`pwa/src/labviews.ts`): the synthesis route map from the Obsidian plugin (SynthesisMap), optionally
  limited to one project (Dashboard → project → Route map).
- **Calculators** (`pwa/src/labviews.ts`): the plugin's calculator gallery and the HTE reaction-array planner.
  Every calculation is saved as `Calculations/<name>.md` with a `chem-calc` block, the same format as the Obsidian
  plugin, so the notes open in both.

**How it works**
- `pwa/src/obsidian-lite.ts`: a small stand-in for the parts of the Obsidian API those views use (DOM helpers,
  Notice, Menu, Modal, Setting, icons, YAML). Own code, no third-party code.
- `pwa/src/labhost.ts`: gives the views a vault backed by the app's storage (browser or folder) and live updates
  when a note is saved.
- These pages are a separate bundle, `labs.js`, loaded only when you open them, so start-up stays as fast as before
  (app.js about 347 KB, labs.js about 519 KB).

**Other changed files**
- `pwa/src/main.ts`: new side-bar entries and routes (`#/dashboard`, `#/routes`, `#/tools`).
- `pwa/src/state.ts`, `pwa/src/editorview.ts`: app state and open editor shared between the two bundles.
- `pwa/build.mjs`: builds `labs.js`. `pwa/public/sw.js`: caches it for offline use.
- `pwa/tsconfig.json`: uses the Obsidian shim types. `pwa/src/app.css`: styles for the new pages and theme colours.
- `docs/user-guide.md` (handout), `docs/img/*` (screenshots with made-up demo data), this log.

**Checked**: type checks (pwa, offline, addon) pass; `npm test` all OK; production build OK; every new page opened
in headless Chrome without errors; a qNMR value edited in the app was saved and the result updated.

**Not done yet**: NMR and TLC pages of the plugin; mind maps (`.canvas`); ELN extras (signing, templates, search).
The desktop installer must be rebuilt on your PC: `cd desktop` then `npx tauri build`.

## 2026-12-17: faithful CDXML look, quick palette, speed

- CDXML files: rendering rules from chemobile (`src/chem/{model,formats,richtext,abbrev}.ts`,
  `src/render/svg.ts`, `src/render/kept.ts`), so `.cdxml`/`.cdx` files keep their look; unchanged parts are written
  back exactly as they were.
- `.cdx` fix (`src/chem/cdx.ts`): files with the short 22-byte header lost all but a few bytes; now read fully.
  Test added in `test/engine.test.ts`.
- Right-click **quick palette** in the editor (`src/editor/editor.ts`, `menu.ts`, `editor.css`): elements, charge,
  periodic table, bond and arrow types, edit actions and all tools.
- Speed: redraws while dragging are grouped per frame, rotation no longer copies the whole drawing, status bar is
  updated after you stop moving.
- Same changes copied to the chemobile Obsidian plugin source and installed in the Obsidian vault
  (previous plugin files kept in `obsidian-plugin-build/previous-install/`).
