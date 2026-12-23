// App pages for the lab tools: Calculators (incl. HTE planner) and Synthesis routes (map).
// Built as its own script (labs.js) and loaded the first time one of these pages opens, so start-up stays fast.
// Calculators and the map are the Obsidian plugin's own tools (src/plugin), running through labhost.ts; their
// files are ordinary Markdown notes with a ```chem-calc block, so they open in Obsidian as well.
import "./obsidian-lite";
import { MarkdownPostProcessorContext } from "obsidian";
import { h, confirmDlg, prompt, toast } from "./ui";
import { runCalc } from "../../src/units/calc";
import { app } from "./state";
import { join, safeName, stem, basename, type Entry } from "./store";
import { asPlugin, labHost, openPath, onFileWritten, rememberText, refreshExperiments, refreshVault, splitFrontmatter } from "./labhost";
import { ContextPanel, repeatOf } from "../../src/plugin/contextpanel";
import type { ElnData } from "../../src/chem/eln";
import { LabCore, type PageId } from "../../src/plugin/lab";
import type ChemEditPlugin from "../../src/plugin/main";
import { renderMarkdown } from "./md";
import { today } from "./elnfile";
import { parseYaml } from "./yaml";
import { CALCS, CALC_BY_ID } from "../../src/chem/calcs";
import { CalcRenderer, calcBlock } from "../../src/plugin/calcview";
import { SynthesisMap } from "../../src/plugin/synthmap";
import PLUGIN_CSS from "../../src/plugin/plugin.css";

export const CALC_DIR = "Calculations";

let cssDone = false;
function pluginCss() {
  if (cssDone) return;
  cssDone = true;
  const st = document.createElement("style");
  st.id = "chemedit-tools-css";
  st.textContent = PLUGIN_CSS;
  document.head.appendChild(st);
}

const BLOCK = /^(\s*)(`{3,}|~{3,})\s*(chem-calc|organic-helper|analytical-eln|bio-eln|polymer-eln|matrix-eln)\b.*$/;
function findBlock(text: string): { tag: string; source: string; lineStart: number; lineEnd: number } | null {
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const m = BLOCK.exec(lines[i]);
    if (!m) continue;
    for (let j = i + 1; j < lines.length; j++) if (lines[j].trim().startsWith(m[2])) return { tag: m[3], source: lines.slice(i + 1, j).join("\n"), lineStart: i, lineEnd: j };
  }
  return null;
}

// ====================================================================== Calculators
interface CalcEntry { path: string; title: string; type: string; mtime: number }

async function listCalcs(): Promise<CalcEntry[]> {
  let files: Entry[] = [];
  try { files = (await app.store.list(CALC_DIR)).filter((e) => e.kind === "file" && /\.md$/i.test(e.name)); } catch { return []; }
  const out: CalcEntry[] = [];
  for (const e of files) {
    try {
      const b = findBlock(await app.store.read(e.path));
      if (!b) continue;
      let d: Record<string, unknown> = {};
      try { d = (parseYaml(b.source) ?? {}) as Record<string, unknown>; } catch { /* still list it */ }
      out.push({ path: e.path, title: String(d.title ?? stem(e.name)), type: String(d.type ?? b.tag), mtime: e.mtime });
    } catch { /* unreadable */ }
  }
  return out.sort((a, b) => b.mtime - a.mtime);
}

const typeTitle = (t: string) => (t === "hte" || t === "matrix" ? "HTE plate screen" : CALC_BY_ID.get(t)?.title ?? t);

async function newCalc(id: string) {
  const title = id === "hte" ? "HTE plate screen" : CALC_BY_ID.get(id)?.title ?? "Calculation";
  const name = await prompt("New calculation", "Name, e.g. " + title + " for EXP-012", `${title} ${today()}`);
  if (name === null) return;
  await app.store.mkdir(CALC_DIR);
  let path = join(CALC_DIR, safeName(name || title) + ".md"), n = 2;
  while (await app.store.exists(path)) path = join(CALC_DIR, `${safeName(name || title)} ${n++}.md`);
  await app.store.write(path, `---\ntags: [calculation]\ncreated: ${today()}\n---\n` + calcBlock(id));
  app.go("#/tools/" + encodeURIComponent(path));
}

export async function toolsView(root: HTMLElement, sub: string) {
  pluginCss();
  if (sub === UNITS) return unitsPage(root);
  if (sub) return calcPage(root, sub);
  root.append(h("div", { class: "view-head" }, h("h2", {}, "Calculators"), h("div", { class: "spacer" })));
  root.append(h("p", { class: "muted small" }, `Each calculation is saved as a note in the “${CALC_DIR}” folder, so it also opens in the Obsidian plugin.`));
  const saved = h("div", { class: "calc-saved" });
  root.append(saved);
  const groups = ["Organic", "Analytical", "Bio", "Polymer"] as const;
  for (const g of groups) {
    root.append(h("h3", { class: "calc-group" }, g));
    const grid = h("div", { class: "calc-grid" });
    for (const c of CALCS.filter((x) => x.group === g)) grid.append(h("button", { class: "calc-card", onclick: () => newCalc(c.id) }, h("b", {}, c.title), h("span", {}, c.desc)));
    if (g === "Organic") grid.append(h("button", { class: "calc-card", onclick: () => newCalc("hte") }, h("b", {}, "HTE plate screen"), h("span", {}, "Rows and columns, the yields, and the dispense list for the whole plate.")));
    root.append(grid);
  }
  root.append(h("h3", { class: "calc-group" }, "General"), h("div", { class: "calc-grid" },
    h("a", { class: "calc-card", href: "#/tools/" + UNITS }, h("b", {}, "Units and uncertainty"), h("span", {}, "Type quantities as you would on paper; units convert and errors propagate."))));
  const list = await listCalcs();
  if (!list.length) return;
  saved.append(h("h3", { class: "calc-group" }, "Your calculations"));
  const tbl = h("div", { class: "eln-list" });
  for (const c of list) {
    tbl.append(h("a", { class: "eln-row", href: "#/tools/" + encodeURIComponent(c.path) },
      h("div", { class: "eln-row-main" }, h("div", { class: "eln-row-title" }, c.title), h("div", { class: "eln-row-meta" }, typeTitle(c.type) + " · " + new Date(c.mtime || Date.now()).toLocaleDateString()))));
  }
  saved.append(tbl);
}

// ---------------------------------------------------------------- units and uncertainty (engine from PhysLab)
/** route name; no file of the Calculations folder can have it */
const UNITS = "units:";
const UNITS_KEY = "ce.unitsPad";
const UNITS_EXAMPLE = `# value ± uncertainty unit; 2.245(5) means 2.245 ± 0.005
m = 125.3 ± 0.2 mg
M1 = 328.18 g/mol
n = m/M1 -> µmol
V = 2.00 ± 0.02 mL
c = n/V -> mM
# rate constant from a half-life
t = 35 ± 2 min
k = ln(2)/t -> 1/s`;
function unitsPage(root: HTMLElement) {
  const ta = h("textarea", { class: "inp units-in", spellcheck: false, "aria-label": "Quantities, one per line" });
  ta.value = localStorage.getItem(UNITS_KEY) || UNITS_EXAMPLE;
  const out = h("div", { class: "units-out" });
  const draw = () => {
    localStorage.setItem(UNITS_KEY, ta.value);
    const rows = new Map(runCalc(ta.value).map((r) => [r.line, r]));
    // one row per line, so results stand beside what was typed
    out.replaceChildren(...ta.value.split("\n").map((_, i) => {
      const r = rows.get(i + 1);
      return h("div", { class: "units-row" + (r?.kind === "error" ? " bad" : "") }, !r || r.kind === "comment" ? "\u00a0" : r.kind === "error" ? r.error ?? "" : `${r.name ? r.name + " = " : ""}${r.text ?? ""} ${r.unit ?? ""}`,
        r?.rel ? h("span", { class: "muted" }, " (" + r.rel + ")") : null);
    }));
    ta.style.height = Math.max(12, ta.value.split("\n").length + 1) * 24 + 20 + "px";
  };
  ta.addEventListener("input", draw);
  root.append(h("div", { class: "view-head" }, h("a", { class: "btn ghost", href: "#/tools" }, "← Calculators"), h("h2", {}, "Units and uncertainty"), h("div", { class: "spacer" }),
    h("button", { class: "btn", onclick: () => void navigator.clipboard.writeText([...out.children].map((e) => (e.textContent ?? "").trim()).filter(Boolean).join("\n")).then(() => toast("Results copied", "ok"), () => toast("Could not use the clipboard", "err")) }, "Copy results"),
    h("button", { class: "btn ghost", onclick: async () => { if (ta.value !== UNITS_EXAMPLE && !(await confirmDlg("Replace your lines with the example?", "Replace"))) return; ta.value = UNITS_EXAMPLE; draw(); } }, "Example")),
    h("div", { class: "units-pad" }, ta, out),
    h("p", { class: "muted small" }, "Operators + - * / ^, functions sqrt sin cos tan exp ln log10 abs, constants R NA kB h c e pi. “-> unit” converts. SI units with prefixes, also L, M, Da, min, h, cal, eV, bar, atm, torr, psi, Å; degC only by itself. Errors are treated as independent (first order); a value used twice cancels correctly. The lines are remembered on this computer."));
  draw();
}

async function calcPage(root: HTMLElement, path: string) {
  const text = await app.store.read(path);
  rememberText(path, text);
  const head = h("div", { class: "view-head" }, h("a", { class: "btn ghost", href: "#/tools" }, "← Calculators"), h("div", { class: "spacer" }),
    h("button", { class: "btn ghost", title: "Delete this calculation", onclick: async () => {
      if (!(await confirmDlg(`Delete “${stem(basename(path))}”?`, "Delete", true))) return;
      await app.store.remove(path); app.go("#/tools");
    } }, "Delete"));
  const host = h("div", { class: "calc-host markdown-rendered" });
  root.append(head, host);
  const renderer = new CalcRenderer(asPlugin());
  const draw = (t: string) => {
    const b = findBlock(t);
    host.replaceChildren();
    if (!b) { host.append(h("div", { class: "err" }, "This note has no calculator block.")); return; }
    const ctx = {
      docId: path, sourcePath: path, frontmatter: {},
      addChild: () => {},
      getSectionInfo: () => { const cur = findBlock(currentText); return cur ? { text: currentText, lineStart: cur.lineStart, lineEnd: cur.lineEnd } : null; },
    } as unknown as MarkdownPostProcessorContext;
    renderer.render(b.tag, b.source, host, ctx);
  };
  let currentText = text;
  draw(text);
  // a tool saved: redraw it from the new text, keeping the scroll position
  const off = onFileWritten((p, t) => {
    if (p !== path) return;
    if (!host.isConnected) { off(); return; }
    currentText = t;
    const main = root.closest("main") ?? document.scrollingElement;
    const y = main?.scrollTop ?? 0;
    draw(t);
    if (main) main.scrollTop = y;
  });
}

// ====================================================================== Synthesis routes
export async function routesView(root: HTMLElement, sub: string) {
  pluginCss();
  root.classList.add("view-wide");
  root.append(h("div", { class: "view-head" }, h("h2", {}, "Synthesis routes"), h("div", { class: "spacer" }),
    h("span", { class: "muted small" }, "Built from your experiments: products of one step that are reactants of another are linked.")));
  const box = h("div", { class: "routes-host" });
  root.append(box);
  box.append(h("div", { class: "spinner big" }));
  await refreshExperiments();
  box.replaceChildren();
  const map = new SynthesisMap(asPlugin(), box, { project: sub || undefined, height: Math.max(480, window.innerHeight - 170) });
  await map.load();
}

// ---------------------------------------------------------------- the plugin's Lab (status board, compounds, inventory …)
/** The Obsidian plugin's Lab pages, the same code as in Obsidian: #/lab/<page> */
export async function labPage(root: HTMLElement, sub: string) {
  pluginCss();
  root.classList.add("view-wide", "view-lab");
  root.append(h("div", { class: "spinner big" }));
  await refreshVault();
  root.replaceChildren();
  const core = new LabCore(asPlugin<ChemEditPlugin>());
  const page = (sub || "overview") as PageId;
  core.page = page;
  const host = h("div", { class: "lab-host" });
  root.append(host);
  core.load();
  core.mount(host);
  if (page !== "overview") core.go(page);
  // leaving the page: stop listening
  const stop = () => { if (!document.body.contains(host)) { core.unload(); window.removeEventListener("hashchange", stop); } };
  window.addEventListener("hashchange", () => setTimeout(stop, 0));
}

/** A plain note (inventory item, compound, protocol, SI draft …): rendered, with its fields, and editable. */
export async function notePage(root: HTMLElement, path: string) {
  let text = "";
  try { text = await app.store.read(path); } catch (e: any) { root.append(h("div", { class: "err" }, `Could not open ${path}: ${e?.message ?? e}`)); return; }
  const { fm, rest } = splitFrontmatter(text);
  const back = h("a", { class: "back", href: "javascript:history.back()" }, "← Back");
  const title = String(fm.name ?? fm.title ?? stem(basename(path)));
  const edit = h("button", { class: "btn small" }, "Edit");
  root.append(h("div", { class: "view-head" }, back, h("h2", {}, title), h("div", { class: "spacer" }), h("span", { class: "muted small" }, path), edit));
  const fields = h("div", { class: "note-fields" });
  for (const [k, v] of Object.entries(fm)) if (v !== null && v !== "" && k !== "tags") fields.append(h("div", { class: "note-field" }, h("span", { class: "muted small" }, k), h("span", {}, Array.isArray(v) ? v.join(", ") : String(v))));
  const view = h("div", { class: "md-view note-body", html: renderMarkdown(rest, () => null) });
  const ta = h("textarea", { class: "note-edit hidden" }) as HTMLTextAreaElement;
  ta.value = text;
  let editing = false;
  edit.onclick = async () => {
    editing = !editing;
    if (!editing) {
      await app.store.write(path, ta.value);
      const p = splitFrontmatter(ta.value);
      view.innerHTML = renderMarkdown(p.rest, () => null);
      fields.replaceChildren(...Object.entries(p.fm).filter(([k, v]) => v !== null && v !== "" && k !== "tags").map(([k, v]) => h("div", { class: "note-field" }, h("span", { class: "muted small" }, k), h("span", {}, Array.isArray(v) ? v.join(", ") : String(v)))));
    }
    ta.classList.toggle("hidden", !editing); view.classList.toggle("hidden", editing); fields.classList.toggle("hidden", editing);
    edit.textContent = editing ? "Save" : "Edit";
  };
  root.append(fields, view, ta);
}

// ---------------------------------------------------------------- context side pane (follows the open note or a map selection)
let ctxPanel: ContextPanel | null = null;
/** Show a note in the context pane `host` (created on first use). `path` null = keep showing the last one. */
export async function contextShow(host: HTMLElement, path: string | null) {
  pluginCss();
  await refreshExperiments();
  if (!ctxPanel) {
    const plugin = asPlugin<ChemEditPlugin>();
    ctxPanel = new ContextPanel(plugin, host, {
      openNote: (p) => openPath(p),
      openMap: () => app.go("#/routes"),
      newRepeat: (p) => void repeatOf(plugin, p).then((d) => { if (d) labHost.newExperiment(undefined, d as ElnData); }),
    });
    plugin.app.workspace.on("chemedit:context", (p: unknown) => { if (typeof p === "string" && p !== ctxPanel!.current) void ctxPanel!.show(p); });
    let t = 0;
    const stale = () => { window.clearTimeout(t); t = window.setTimeout(() => { ctxPanel?.invalidate(); const c = ctxPanel?.current; if (c) void ctxPanel!.show(c); }, 2500); };
    plugin.app.vault.on("modify", stale); plugin.app.vault.on("create", stale); plugin.app.vault.on("delete", stale);
  }
  if (path === null) { if (!ctxPanel.current) await ctxPanel.show(null); return; }
  if (path !== ctxPanel.current) await ctxPanel.show(path);
}

(window as unknown as { ChemEditLabs: unknown }).ChemEditLabs = { toolsView, routesView, labPage, notePage, contextShow };
