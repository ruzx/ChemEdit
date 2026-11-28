# ChemGame

Four short learning games for organic chemistry, made mainly for teaching and self-study. Published on the website at `/chemgame/` (the source folder is still called `arcade/`). It's a standalone PWA: it runs in the browser, installs as an app and works offline, and scores stay on the device. The drawing engine is shared with ChemEdit (`../src`), and some UI helpers come from `../pwa/src/ui.ts`.

| Game | Mechanic |
|---|---|
| **Transform Link** | A board of 4 starting materials, 4 sets of conditions and 4 products, all shuffled. Link each matching triple; fewer mistakes means more points. Three boards per round, with an explanation for every link. |
| **Route Forge** | A route from start to target. Place reagent cards (the real ones plus decoys) into numbered slots, then **Run route**. The route runs step by step and stops at the first failure, explaining why: a wrong reagent, or the right reagent at the wrong moment. Diamonds depend on the number of runs and hints. |
| **Mystery Molecule** | A hidden molecule. You get the formula; more clues (DBE, functional groups, rings and heteroatoms, first letters of the name) cost points. Draw the answer in the full editor and check it (canonical SMILES; stereo ignored). |
| **Group Bingo** | A 4×4 card of functional groups. For each molecule, mark every group it contains, then Daub. Correct marks stay, wrong and missed ones cost points. Complete a row, column or diagonal to win. |

```bash
npm run build:arcade     # → arcade/app
npm run serve:arcade     # → http://localhost:5175
npm run test:arcade      # checks every SMILES, answer and group tag in src/data.ts
```

Content is in `src/data.ts` (molecules with group tags, 48 transformations, 10 routes). Add your own entries there and run the test.
