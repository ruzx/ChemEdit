// Records the README demo: node tools/record-demo.mjs (needs `npm i -D playwright` and `npx playwright install chromium`;
// build main.js first). Then: ffmpeg -i demo-video/*.webm -vf "fps=10,scale=880:-1" docs/chemedit-demo.gif
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const W = 1100, H = 640;
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: 'demo-video', size: { width: W, height: H } } });
const p = await ctx.newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto(pathToFileURL(path.resolve('test/mock/demo.html')).href);
await p.waitForFunction(() => window.__ready || window.__err, null, { timeout: 20000 });
await p.evaluate(async () => { await window.__openLab(); });
let mx = W / 2, my = H / 2;
const move = async (x, y, steps = 18) => { await p.mouse.move(x, y, { steps }); mx = x; my = y; };
const to = async (sel, dx = 0, dy = 0) => { const bb = await (await p.waitForSelector(sel)).boundingBox(); await move(bb.x + bb.width / 2 + dx, bb.y + bb.height / 2 + dy); return bb; };
const click = async (sel) => { await to(sel); await p.waitForTimeout(120); await p.mouse.down(); await p.mouse.up(); };
const cap = (t) => p.evaluate((t) => window.__cap(t), t);
const wait = (ms) => p.waitForTimeout(ms);
await move(600, 300, 1);
const t0 = Date.now(); const marks = []; const M = (n) => marks.push([n, (Date.now() - t0) / 1000]);

// 1. overview
M('overview'); await cap('ChemEdit Lab: your lab notebook inside Obsidian'); await wait(2600);
// 2. experiment search
M('search'); await cap('Search experiments by code, compound, solvent or project');
await click('.ce-lab-navitem:has-text("Experiments")'); await wait(700);
await click('.ce-lab-search'); await p.keyboard.type('heck', { delay: 160 }); await wait(1800);
// 3. substructure search
M('substructure'); await cap('Substructure search: draw a query and find matching compounds');
await click('.ce-lab-navitem:has-text("Compounds")'); await wait(1100);
await click('text=Substructure…'); await wait(700);
await click('button[title^="Benzene"]'); await wait(250);
const ed = await (await p.$('.chemedit-modal-editor')).boundingBox();
const cx = ed.x + ed.width / 2, cy = ed.y + ed.height / 2;
await move(cx, cy); await p.mouse.down(); await p.mouse.up(); await wait(500);
// find the top vertex of the ring in screen coordinates
const topAtom = () => p.evaluate(() => { const svg = document.querySelector('.chemedit-modal-editor svg.ce-canvas'); let best = null;
  for (const l of svg.querySelectorAll('line')) { const m = l.getScreenCTM(); for (const k of ['1', '2']) { const pt = svg.createSVGPoint(); pt.x = +l.getAttribute('x' + k); pt.y = +l.getAttribute('y' + k); const q = pt.matrixTransform(m); if (!best || q.y < best.y) best = { x: q.x, y: q.y }; } }
  return best; });
const top = await topAtom();
await click('button[title^="Single bond"]'); await wait(200);
await move(top.x, top.y); await p.mouse.down(); await p.mouse.up(); await wait(500);
const tip = await topAtom();
await click('button.ce-el-N'); await wait(200);
await move(tip.x, tip.y); await p.mouse.down(); await p.mouse.up(); await wait(900);
await click('.modal button.mod-cta'); await wait(2400);
// 4. route map
M('routemap'); await cap('Route map built automatically from your experiments');
await click('.ce-lab-navitem:has-text("Synthesis map")'); await wait(1500);
await click('input[placeholder^="Find compound"]'); await p.keyboard.type('RS-044', { delay: 150 }); await wait(2200);
// 5. synthesis plan
M('plan'); await cap('Synthesis plans as mind maps: structures, conditions and ideas');
await p.evaluate(() => { window.__showNote(); const n = document.getElementById('note'); n.createEl('h2', { text: 'Lidocaine route' });
  window.__mk('synthesis-plan', 'title: Route to lidocaine\nCc1cccc(C)c1N|2,6-dimethylaniline -[ClCH2COCl, AcOH]-> ClCC(=O)Nc1c(C)cccc1C|chloroacetamide -[Et2NH, toluene, reflux]-> CCN(CC)CC(=O)Nc1c(C)cccc1C|lidocaine\n"Idea: one-pot from aniline" ..> CCN(CC)CC(=O)Nc1c(C)cccc1C|lidocaine'); });
await wait(600); await move(300, 260); await wait(500); await move(780, 330); await wait(1800);
// 6. NMR
M('nmr'); await cap('Offline ¹H / ¹³C NMR prediction: hover a peak to see its atoms');
await p.evaluate(() => { window.__showNote(); const n = document.getElementById('note'); n.createEl('h2', { text: 'Lidocaine: predicted NMR' });
  window.__mk('chem-nmr', 'smiles: CCN(CC)CC(=O)Nc1c(C)cccc1C\nname: lidocaine'); });
await wait(800);
const rows = await p.$$('tbody tr');
for (const i of [0, 2, 4, 5]) { if (rows[i]) { const bb = await rows[i].boundingBox(); if (bb.y + bb.height < H) { await move(bb.x + 120, bb.y + bb.height / 2, 12); await wait(750); } } }
await click('.ce-nmr-tab:nth-child(2)'); await wait(1600);
// end card
M('end'); await move(W - 40, H - 80, 10); await cap('ChemEdit: free, offline, open source · SMILES · MOL · CDXML · ELN · NMR'); await wait(2400);
await ctx.close(); await b.close();
console.log(JSON.stringify(marks)); console.log('errors', errs.slice(0, 5));
