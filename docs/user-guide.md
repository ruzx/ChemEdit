# ChemEdit user guide (desktop and web app)

A short handout for everyone who uses ChemEdit for drawing structures and keeping the lab notebook.
The desktop app (Windows, macOS, Linux) and the web app are the same program; the desktop app can also open files
straight from Explorer or Total Commander.

ChemEdit keeps everything as ordinary files in one folder you choose (Settings → Storage). The experiment notes,
calculations and structures use the same format as the ChemEdit Obsidian plugin, so you can open that folder as an
Obsidian vault as well. Nothing is uploaded anywhere.

---

## 1. Pages at a glance

| Page | What it is for |
|---|---|
| **Dashboard** | Everything at a glance: counts, status board, projects, to-dos, recent changes |
| **Structures** | Your structure library: thumbnails, open, draw, import, export |
| **Lab notebook** | All experiments; open one to edit scheme, stoichiometry, products and notes |
| **Routes** | Synthesis route map built from your experiments |
| **Lab** | Inventory, orders, equipment, protocols, compounds, analytics, status board |
| **Calculators** | lab calculators and the HTE plate screen |
| **Spectra** | NMR / IR / MS viewer and prediction |
| **Settings** | Storage folder, experiment folder, code prefix (EXP-001…), theme |

---

## 2. Dashboard

![Dashboard](img/dashboard.png)

- **Numbers at the top:** experiments, running, planned, completed, failed, average yield, changed this week.
- **Status board:** one column per status (Planned → Running → Work-up → Purification → Completed / Failed / On hold).
  Click a card to open the experiment. Change the status inside the experiment; the board follows.
- **Projects:** one card per project (the *project* field of an experiment). The coloured bar shows completed
  (green), running (blue) and failed (red). *Route map* opens the Routes page for just that project.
- **To do:** completed experiments without a yield, experiments running for over a week without changes, and
  experiments planned more than two weeks ago.
- **Recently changed:** the last 12 notes you edited.
- **Drag a card** on the status board to another column to change the experiment's status.
- **📷 Photo to experiment** (top right): pick the experiment (running ones are listed first), take or choose the
  photo, add a caption. It goes into that experiment's Experimental section.
- **Inbox banner:** shows files waiting in the inbox folder (see section 3).

Tip: give every experiment a **project** name. Dashboard, filters and the route map all group by it.

---

## 3. Lab notebook

- **＋ New experiment** creates the next code (EXP-001, EXP-002…) as a note in the experiments folder.
- **New from drawn reaction:** draw the reaction; reactants and products fill the stoichiometry table.
- In an experiment: set the status, the scale (mmol of the limiting reagent) and amounts; masses, volumes,
  equivalents and the yield are calculated for you. Lab-book buttons add dated steps, observations and photos.

- **📎 Attach** adds any file to the experiment: spectra, Excel or CSV tables, PDFs, images, Word files…
  The file is copied next to the experiment and shown in *Analytical Data*:
  - **JCAMP-DX spectra** (`.jdx`, `.dx`) as a plot. Drag across it to zoom, double-click to zoom out.
    *Copy XY* puts the data points on the clipboard for Excel.
  - **Excel and CSV files** as a table with one tab per sheet. *Copy table* pastes into Excel as cells.
    *Open* starts Excel (desktop app) so you can edit the file; the table shows the new values next time.
  - **PDFs** inline. **Other files** as a link that opens them.

  ![Attachments in an experiment](img/attachments.png)
- **Annotate a photo or TLC:** click an image in the notes → *Annotate a copy*. Draw arrows, circles, boxes,
  free lines, text, or numbered spots (1, 2, 3 … on each click). The original stays; the copy
  (`NAME-annotated.png`) appears right under it.

  ![Annotating a TLC photo](img/annotate.png)

### One folder per experiment (optional)

Settings → Lab notebook → **One folder per experiment**. New experiments are then created as
`ELN/EXP-012/EXP-012.md`, and their photos, spectra and files go into that folder. The note has the same name as
its folder, which is what the *Folder Notes* plugin for Obsidian expects, so there the folder opens as the
experiment. **Move existing experiments into folders…** converts older ones, with the files they link.

### Inbox: files filed by their name

Settings → Lab notebook → **Inbox folder** (default `ELN/Inbox`). Put files there, or let your NMR/HPLC export or
phone upload save there. Any file whose name contains an experiment code is moved into that experiment and shown
in its notes when the dashboard opens:

| File name | Goes to |
|---|---|
| `EXP-012_1H.jdx` | EXP-012, Analytical Data (spectrum plot) |
| `IMG EXP12 tlc.jpg` | EXP-012, Experimental (photo) |
| `exp-012 HPLC.xlsx` | EXP-012, Analytical Data (table) |
| `crude.jpg` | stays in the inbox (no code) |

Tip: name samples by their experiment code (EXP-012-1, EXP-012-crude) when you submit them; the instrument files
then carry the code and file themselves.

---

## 4. Routes (synthesis map)

![Route map](img/routes.png)

ChemEdit links experiments automatically: when the product of one experiment is a reactant of another, they become
consecutive steps of a route. Nothing to set up.

- **Left:** the routes, with the number of steps and the longest linear sequence (LLS).
- **Middle:** the map. Each step shows its best yield in a ring; line colour shows status
  (green completed, orange in progress, grey dashed planned, red dotted failed). Drag to pan, scroll to zoom.
- **Click a step** to see every run of it (yield, mass, status) and open the experiment.
- **Click a compound** for its best route and overall yield.
- **Find compound / code** searches the map; the project list limits it to one project.

---

## 5. Calculators and the HTE plate screen

![Calculators](img/calculators.png)

Click a calculator to start a new calculation. Each one is saved as a note in the **Calculations** folder, so you
find it again under *Your calculations* (and in Obsidian). Results update while you type; the copy button puts the
results on the clipboard for Excel.

Groups: Organic (qNMR yield, Faradaic efficiency, TON/TOF, titration, column planner, green metrics,
recrystallisation, solutions, dilution), Analytical (calibration curve, standard addition, serial dilutions,
acid/base dilution, HPLC/GC method), Bio (PCR, buffers, cell seeding, NGS pooling, A280, oligo, ligation, checklist),
Polymer (DP/Mn, formulation).

**HTE plate screen**

![HTE plate screen](img/hte.png)

The planner now works in four steps, top to bottom:

1. **What are you screening?** One thing down the plate (A, B, C…) and one across (1, 2, 3…), for example catalyst
   against base. Give each entry a name, and the equivalents and molar mass if you want the amounts worked out.
2. **The same in every well.** Substrate and reagents with their equivalents, then scale per well, volume per well,
   solvent, temperature, time and how much extra to make.
3. **Plate and results.** The grid is the plate. Type a yield into a well, or press *Paste results* and paste a block
   of numbers straight from Excel. Wells colour in from red to green, and the best condition is named underneath.
4. **Dispense list.** What to weigh out and pipette for the whole plate, per well and in total with the overage,
   ready to copy into Excel.

A new screen starts empty, with no example to clear out. *Advanced planner* (top right) opens the old planner with
the prep step, stock-solution details, timepoints, main effects and the Bayesian next batch; *← Simple plate view*
goes back. Both read and write the same block, so nothing is lost either way.

---

## 5b. Supporting Information draft

![SI draft](img/si-draft.png)

On the Dashboard, each project card has an **SI draft** button. It collects the completed experiments of that
project and writes `SI/SI <project> <date>.md`: a General information placeholder, an overview table, then one
section per product with the structure, the procedure as prose, the isolated yield line and the characterisation
data you recorded. Gaps you still have to fill are marked `[ ]`.

The preview has **Copy for Word** (paste into Word or Google Docs with the formatting) and **Download .md**. Check
every number before you submit it: the draft only repeats what is in your notes.

---

## 5c. Lab page

![Lab](img/lab-page.png)

The **Lab** page is the same lab management the Obsidian plugin has, running in the app: inventory with stock levels
and locations, orders, equipment and bookings, protocols, the compound library, analytics, the gallery and the
status board. Records are ordinary notes in `Inventory/`, `Orders/`, `Equipment/`, `Protocols/` and so on, so the two
apps show exactly the same lab. Click a card to open the note, edit it and save.

---

## 5d. Context pane, saved views and sized embeds

![Context pane](img/context.png)

**Context pane.** Press **◧ Context** at the top right of an experiment, a note or the Lab and Routes pages. The pane
on the right follows what you look at: the structure with formula and mass, whether the compound is in the inventory or
the compound library (with its location and amount), and **This step**: what the starting material was made from, what
this product goes on to make, and the other attempts at the same step with their yields. Click any of them to open it.
Pick a step in the route map and the pane follows that too. *Look up* opens PubChem with the structure filled in, only when
you click. *Repeat this experiment* starts a new planned experiment with the same reactants and conditions.
The sections fold; the pane remembers which ones you closed.

![Saved views](img/saved-views.png)

**Saved views.** On **Lab → Experiments**, set the status, project, a minimum yield (the *yield ≥ %* box) and a search,
then **Views ▾ → Save the current filters as a view…**. Pick it again from the same menu any time. The percent button
colours the experiments by yield, red to green. In Obsidian a note can show one with `view: Good yields` in an
`eln-gallery` block.

**Sized embeds.** Add a size after a bar: `![[EXP-012_1H.jdx|500x240]]`, `![[screen.xlsx|400]]` (width only) or
`![[drawing.cdxml|x200]]` (height only). A `chem-attach` block takes `size: 500x240`, `width:` or `height:`.

---

## 6. Structure editor

- **Right-click** anywhere for the quick palette:
  - over an atom: element buttons (C N O S P F Cl Br I H B Si), charge +/−, periodic table, label;
  - over a bond: single, double, triple, wedge, hash, wavy (click the active wedge again to flip it);
  - over an arrow: arrow types and reverse;
  - always: Delete, Copy, Paste, Undo, Redo, Select all, and every drawing tool.
  The detailed menu is still below the palette.

  ![Quick palette](img/quick-palette.png)

- **Keys over an atom:** C N O S P F I H…, `+`/`−` for charge. Over a bond: 1 2 3 for the order.
- **Double-click** a structure to select all of it; **Alt+drag** draws a lasso.
- **Check drawing:** the chip at the bottom of the editor shows how many things look wrong: too many bonds, atoms lying
  on each other without a bond, a forgotten wedge, charges that do not balance, labels missing from the formula, a
  compound number used for two structures. Click it for the list and click a line to see the atoms.
- **Ctrl+K** finds any tool, page, file or experiment by a few letters.
- CDXML and CDX files (`.cdxml`, `.cdx`) are shown as they were drawn, and saving a `.cdxml` keeps everything
  you did not change exactly as it was.

### Files anywhere on the computer (desktop app)

*Open file…* (Ctrl+O) on the Structures page, *New drawing* (Ctrl+N) and *Save as…* (Ctrl+Shift+S) work with files
outside the library. The first time ChemEdit overwrites a file it keeps a copy of the earlier version
(Settings → Earlier versions of files). A drawing that was not saved because of a crash is offered at the next start.

### ChemDraw drawings in Word, PowerPoint and Excel

Open the Office file with *Open file…* (desktop app), or use *Import files* or drop it on the Structures page. ChemEdit
shows every ChemDraw drawing in it, with the slide it is on. Click one to edit a copy, or save all of them in the
library. The Office file itself is not changed. Drawings pasted as plain pictures cannot be opened.

### Something wrong, or an idea?

**Report a problem** at the bottom left (or Settings) opens a prefilled page on GitHub in your browser. You see
everything before it is sent, and nothing is sent by itself.

### Updates (desktop app)

ChemEdit asks GitHub once a day which version is the newest and offers to install it (Settings → App to switch this off
or to check now). The portable version replaces its own file and restarts; the old one stays next to it as
`…-previous.exe` until the next update, so you can go back.

---

## 7. Good habits

- One experiment per note; fill in **project**, **status** and the **products** (with mass) when you finish.
- Use the same name or SMILES for a compound across experiments so the route map can link the steps.
- Keep the folder in a backed-up place (a synced drive or a lab share). Settings → Download backup makes one file
  of everything when you use browser storage.
