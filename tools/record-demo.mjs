// Records docs/chemedit-demo.gif from the web app with textbook example data only (nothing is read from a real notebook,
// and the page has no network). Needs ffmpeg, Chrome and `npm i --no-save playwright-core`:
//   node pwa/build.mjs && node tools/record-demo.mjs [--chrome=/path/to/chrome] [--stills]
// Every frame is a screenshot with its own duration, so the result is sharp and does not depend on the computer's speed.
import { chromium } from "playwright-core";
import { build } from "esbuild";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";

const W = 1120, H = 660, OUT = "docs/chemedit-demo.gif";
const arg = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const tmp = mkdtempSync(path.join(tmpdir(), "chemedit-demo-"));

// ---------------------------------------------------------------- example data
await build({ stdin: { contents: 'export { smilesToDoc, writeCdxml, parseAny } from "./src/chem/index"; export { components, docBBox, translateDoc, newId } from "./src/chem/model";', resolveDir: process.cwd() }, bundle: true, platform: "node", format: "esm", outfile: path.join(tmp, "chem.mjs"), logLevel: "error" });
const C = await import("file://" + path.join(tmp, "chem.mjs"));
const experiments = [
  ["EXP-001", "Nitro reduction", "Benzocaine", "2026-03-02", "Completed", [["4-nitrobenzoic acid", "O=C(O)c1ccc([N+](=O)[O-])cc1", 10, 1]], ["4-aminobenzoic acid", "Nc1ccc(C(=O)O)cc1", 1250, 91]],
  ["EXP-002", "Fischer esterification", "Benzocaine", "2026-03-04", "Running", [["4-aminobenzoic acid", "Nc1ccc(C(=O)O)cc1", 5, 1], ["ethanol", "CCO", 100, 20]], ["benzocaine", "CCOC(=O)c1ccc(N)cc1", null, null]],
  ["EXP-003", "Acetylation", "Paracetamol", "2026-03-05", "Completed", [["4-aminophenol", "Nc1ccc(O)cc1", 10, 1], ["acetic anhydride", "CC(=O)OC(C)=O", 12, 1.2]], ["paracetamol", "CC(=O)Nc1ccc(O)cc1", 1240, 82]],
  ["EXP-004", "Chloroacetylation", "Lidocaine", "2026-03-09", "Completed", [["2,6-dimethylaniline", "Cc1cccc(C)c1N", 10, 1], ["chloroacetyl chloride", "O=C(Cl)CCl", 11, 1.1]], ["chloroacetanilide", "Cc1cccc(C)c1NC(=O)CCl", 1740, 88]],
  ["EXP-005", "Amination, in ethanol", "Lidocaine", "2026-03-11", "Completed", [["chloroacetanilide", "Cc1cccc(C)c1NC(=O)CCl", 5, 1], ["diethylamine", "CCNCC", 15, 3]], ["lidocaine", "Cc1cccc(C)c1NC(=O)CN(CC)CC", 655, 56]],
  ["EXP-006", "Amination", "Lidocaine", "2026-03-12", "Completed", [["chloroacetanilide", "Cc1cccc(C)c1NC(=O)CCl", 5, 1], ["diethylamine", "CCNCC", 15, 3]], ["lidocaine", "Cc1cccc(C)c1NC(=O)CN(CC)CC", 960, 82]],
];
const note = ([code, title, project, date, status, sm, [pn, ps, mass, y]]) => `---\ntags: [experiment]\ncode: ${code}\n---\n\n\`\`\`eln\ncode: ${code}\ntitle: ${title}\nproject: ${project}\ndate: ${date}\nstatus: ${status}\nreactants:\n${sm.map(([n, s, mmol, eq]) => `  - name: ${JSON.stringify(n)}\n    smiles: '${s}'\n    mmol: ${mmol}\n    eq: ${eq}\n`).join("")}products:\n  - name: ${pn}\n    smiles: '${ps}'\n${mass ? `    mass_isolated: ${mass}\n    yield: ${y}\n` : ""}\`\`\`\n\n## Experimental\n\n- Example data.\n`;

/** A reaction as CDXML; `lift` moves its parts up and down, so that there is something to line up. */
function scheme(smiles, texts, lift = []) {
  const d = C.smilesToDoc(smiles);
  C.components(d).forEach((ids, i) => { if (lift[i]) C.translateDoc(d, 0, lift[i], new Set(ids)); });
  const a = d.arrows[0];
  if (a) texts.forEach((t, i) => d.texts.push({ id: C.newId(d), x: (a.x1 + a.x2) / 2, y: a.y1 + (i ? 0.85 : -0.45), text: t, align: "center" }));
  return C.writeCdxml(d);
}
const drawings = [
  scheme("Cc1cccc(C)c1NC(=O)CCl.CCNCC>>Cc1cccc(C)c1NC(=O)CN(CC)CC", ["toluene", "reflux"], [-1.3, 1.5, 1.1]),
  scheme("Nc1ccc(C(=O)O)cc1.CCO>>CCOC(=O)c1ccc(N)cc1", ["H2SO4", "reflux"]),
  scheme("Nc1ccc(O)cc1.CC(=O)OC(C)=O>>CC(=O)Nc1ccc(O)cc1", ["water", "rt"]),
];
/** A PowerPoint file with one drawing on each slide; stored without packing. The drawings are CDXML text here. */
function deck() {
  const rel = (o) => `<Relationships>${Object.entries(o).map(([i, t]) => `<Relationship Id="${i}" Type="x" Target="${t}"/>`).join("")}</Relationships>`;
  const f = { "ppt/presentation.xml": `<p:sldIdLst>${drawings.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`).join("")}</p:sldIdLst>`, "ppt/_rels/presentation.xml.rels": rel(Object.fromEntries(drawings.map((_, i) => [`rId${i + 1}`, `slides/slide${i + 1}.xml`]))) };
  drawings.forEach((d, i) => { f[`ppt/slides/slide${i + 1}.xml`] = '<p:oleObj r:id="rId1"/>'; f[`ppt/slides/_rels/slide${i + 1}.xml.rels`] = rel({ rId1: `../embeddings/oleObject${i + 1}.bin` }); f[`ppt/embeddings/oleObject${i + 1}.bin`] = d; });
  const local = [], central = []; let at = 0;
  for (const [name, text] of Object.entries(f)) {
    const n = Buffer.from(name), b = Buffer.from(text), l = Buffer.alloc(30), c = Buffer.alloc(46);
    l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt32LE(b.length, 20); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    local.push(l, n, b); central.push(c, n); at += 30 + n.length + b.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(central.length / 2, 10); e.writeUInt32LE(at, 16);
  return Buffer.concat([...local, cd, e]);
}

// ---------------------------------------------------------------- the page
const types = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", png: "image/png", webmanifest: "application/json", json: "application/json", woff2: "font/woff2" };
const server = createServer((q, r) => {
  const p = path.join("pwa/app", path.normalize(new URL(q.url, "http://x").pathname).replace(/^\/$/, "/index.html"));
  if (!existsSync(p)) { r.writeHead(404).end(); return; }
  r.writeHead(200, { "content-type": types[p.split(".").pop()] ?? "application/octet-stream" }).end(readFileSync(p));
}).listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: arg("chrome"), channel: arg("chrome") ? undefined : "chrome" });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, colorScheme: "light", serviceWorkers: "block" });
await ctx.route("**/*", (r) => (r.request().url().startsWith(base) || /^(blob|data):/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(), errors = [];
p.on("pageerror", (e) => errors.push(e.message));
await p.goto(base);
await p.waitForFunction(() => window.ChemEditPWA?.app);
await p.evaluate(async (notes) => {
  localStorage.setItem("ce.settings", JSON.stringify({ theme: "light", nameLookup: false, updateCheck: false }));
  const root = await navigator.storage.getDirectory(), dir = await root.getDirectoryHandle("Chemistry", { create: true });
  const eln = await dir.getDirectoryHandle("ELN", { create: true });
  for (const [name, text] of notes) { const w = await (await eln.getFileHandle(name, { create: true })).createWritable(); await w.write(text); await w.close(); }
}, experiments.map((e) => [`${e[0]} ${e[1]}.md`, note(e)]));
await p.reload();
await p.waitForFunction(() => window.ChemEditPWA?.app);
await p.evaluate(async () => window.ChemEditPWA.useFolderHandle(await (await navigator.storage.getDirectory()).getDirectoryHandle("Chemistry")));
await p.addStyleTag({ content: `*{caret-color:transparent!important;transition:none!important;animation:none!important}
  #demo-cap{position:fixed;left:0;right:0;bottom:0;z-index:9999;height:44px;display:flex;align-items:center;padding:0 22px;background:#1c2a44;color:#fff;font:600 17px Inter,system-ui,sans-serif;pointer-events:none}
  #demo-cur{position:fixed;z-index:10000;width:22px;height:22px;pointer-events:none;left:0;top:0}
  .ce-ctx-toggle,.ctx-toggle{display:none!important}
  .app-toasts{bottom:64px!important}
  body{padding-bottom:44px}.ed-overlay{bottom:44px!important;height:auto!important}` });
await p.evaluate(() => {
  const cap = Object.assign(document.createElement("div"), { id: "demo-cap" }), cur = Object.assign(document.createElement("div"), { id: "demo-cur" });
  cur.innerHTML = '<svg viewBox="0 0 22 22"><path d="M3 2l14 9-6.3 1.2L14 19l-2.8 1.3-3.2-6.7L3 18z" fill="#111" stroke="#fff" stroke-width="1.3"/></svg>';
  document.documentElement.append(cap, cur);
});

// ---------------------------------------------------------------- frames
const frames = []; let mx = 700, my = 300;
const shot = async (ms) => { const f = path.join(tmp, `f${String(frames.length).padStart(4, "0")}.png`); await p.screenshot({ path: f }); frames.push([f, ms]); };
const hold = async (ms, settle = 350) => { await p.waitForTimeout(settle); await shot(ms); };
const cap = (t) => p.evaluate((t) => { document.getElementById("demo-cap").textContent = t; }, t);
const move = async (x, y, film = true) => {
  const n = film ? Math.min(9, Math.max(3, Math.round(Math.hypot(x - mx, y - my) / 60))) : 1, x0 = mx, y0 = my;
  for (let i = 1; i <= n; i++) {
    const t = i / n, s = t * t * (3 - 2 * t);
    mx = x0 + (x - x0) * s; my = y0 + (y - y0) * s;
    await p.mouse.move(mx, my);
    await p.evaluate(([a, b]) => { document.getElementById("demo-cur").style.transform = `translate(${a - 3}px,${b - 2}px)`; }, [mx, my]);
    if (film) await shot(50);
  }
};
const at = async (loc) => { const l = typeof loc === "string" ? p.locator(loc).first() : loc; await l.waitFor({ timeout: 8000 }); const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
const press = async () => { await p.mouse.down(); await p.mouse.up(); };
const click = async (loc) => { await move(...(await at(loc))); await press(); };
const type = async (t, ms = 70) => { for (const c of t) { await p.keyboard.type(c); await p.waitForTimeout(20); await shot(ms); } };
const scenes = [];
const scene = async (name, text) => { scenes.push([name, frames.length]); await cap(text); };

await import("file://" + path.resolve("tools/demo-scenes.mjs")).then((m) => m.default({ p, W, H, scene, hold, shot, move, click, press, type, at, deck }));

await browser.close(); server.close();
console.log(JSON.stringify(scenes), frames.length, "frames,", frames.reduce((s, f) => s + f[1], 0) / 1000, "s; errors:", errors.slice(0, 5));
if (process.argv.includes("--stills")) { console.log(tmp); process.exit(0); }
writeFileSync(path.join(tmp, "list.txt"), frames.map(([f, ms]) => `file '${f}'\nduration ${ms / 1000}`).join("\n") + `\nfile '${frames[frames.length - 1][0]}'\n`);
execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", path.join(tmp, "list.txt"), "-vf", "scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle", "-fps_mode", "vfr", "-loop", "0", OUT], { stdio: "inherit" });
