// Lets the Obsidian plugin's lab tools (calculators, HTE planner, synthesis map) run in the app: a small "plugin"
// object with a vault over the app's own folder. Files keep the plugin's format, so the same notes work in both.
import { App, TFile } from "obsidian";
import type { ChemDoc } from "../../src/chem/model";
import type { ElnData } from "../../src/chem/eln";
import { renderSVG } from "../../src/render/svg";
import { app } from "./state";
import { settings, saveSettings, resolveName } from "./ui";
import type { SavedView } from "../../src/chem/views";
import { listExperiments, elnDir } from "./elnfile";
import { createExperiment } from "./elnview";
import { openEditor } from "./editorview";
import type { EditorResult } from "./editorview";
import { stringifyYaml, parseYaml } from "./yaml";

/** Called after a tool wrote a file, so the page can redraw the tool from the new text. */
type Changed = (path: string, text: string) => void;
const listeners = new Set<Changed>();
export function onFileWritten(cb: Changed) { listeners.add(cb); return () => listeners.delete(cb); }

/** Text of files the tools have read, so getSectionInfo/process work synchronously like in Obsidian. */
const textCache = new Map<string, string>();
export function rememberText(path: string, text: string) { textCache.set(path, text); }

// the real class at run time is obsidian-lite's TFile (constructor: path, mtime); the type comes from the Obsidian API
const mkFile = (path: string, mtime = 0) => new (TFile as unknown as new (p: string, m: number) => TFile)(path, mtime);
let mdFiles: TFile[] = [];
const frontmatter = new Map<string, Record<string, unknown>>();

// tiny event hub: the Lab pages listen for "changed" to redraw after an edit
const handlers = new Map<string, Set<(...a: unknown[]) => void>>();
const on = (name: string, cb: (...a: unknown[]) => void) => { (handlers.get(name) ?? handlers.set(name, new Set()).get(name)!).add(cb); return { name, cb }; };
const trigger = (name: string, ...a: unknown[]) => { for (const cb of handlers.get(name) ?? []) { try { cb(...a); } catch (e) { console.error(e); } } };

/** Front matter of a note as an object ({} without one). */
export function splitFrontmatter(text: string): { fm: Record<string, unknown>; rest: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!m) return { fm: {}, rest: text };
  try { const v = parseYaml(m[1]); return { fm: v && typeof v === "object" ? (v as Record<string, unknown>) : {}, rest: text.slice(m[0].length) }; } catch { return { fm: {}, rest: text.slice(m[0].length) }; }
}

/** Folders the Lab pages read (compounds, inventory, orders …), as in the plugin's settings. */
export function labFolders(): Record<string, string> {
  let saved: Record<string, string> = {};
  try { saved = JSON.parse(localStorage.getItem("ce.labFolders") || "{}"); } catch { /* defaults */ }
  return { compounds: "Library", inventory: "Inventory", orders: "Orders", equipment: "Equipment", protocols: "Protocols", analytics: "Characterization", ...saved };
}

/** Index every note the Lab pages use: the experiments plus the notes in the lab folders (with their front matter). */
export async function refreshVault() {
  const exps = await refreshExperiments();
  const walk = async (dir: string, depth: number) => {
    let entries: Awaited<ReturnType<typeof app.store.list>> = [];
    try { entries = await app.store.list(dir); } catch { return; }
    await Promise.all(entries.map(async (e) => {
      if (e.kind === "dir") { if (depth < 2) await walk(e.path, depth + 1); return; }
      if (!/\.md$/i.test(e.name) || frontmatter.has(e.path)) return;
      try {
        const t = await app.store.read(e.path);
        textCache.set(e.path, t);
        frontmatter.set(e.path, splitFrontmatter(t).fm);
        mdFiles.push(mkFile(e.path, e.mtime));
      } catch { /* unreadable */ }
    }));
  };
  for (const dir of new Set(Object.values(labFolders()))) await walk(dir, 0);
  return exps;
}

/** Load the experiment list for the synthesis map (bodies are not needed: the ```eln block is rebuilt from the index). */
export async function refreshExperiments() {
  const exps = await listExperiments();
  mdFiles = [];
  frontmatter.clear();
  for (const e of exps) {
    mdFiles.push(mkFile(e.path, e.mtime));
    textCache.set(e.path, "```eln\n" + stringifyYaml(e.data as never) + "\n```\n");
    frontmatter.set(e.path, { tags: ["experiment"], status: e.data.status, project: e.data.project, code: e.data.code, date: e.data.date });
  }
  return exps;
}

const vault = {
  getMarkdownFiles: () => mdFiles,
  getFiles: () => mdFiles,
  getAbstractFileByPath: (p: string) => mdFiles.find((f) => f.path === p) ?? (textCache.has(p) ? mkFile(p) : p && !p.includes(".") ? mkFile(p) : null),
  on: (name: string, cb: (...a: unknown[]) => void) => on("vault:" + name, cb),
  async read(f: TFile) { const t = await app.store.read(f.path); textCache.set(f.path, t); return t; },
  async cachedRead(f: TFile) { return textCache.get(f.path) ?? vault.read(f); },
  async modify(f: TFile, data: string) {
    await app.store.write(f.path, data); textCache.set(f.path, data);
    if (frontmatter.has(f.path) && !/```eln/.test(data)) frontmatter.set(f.path, splitFrontmatter(data).fm);
    for (const l of listeners) l(f.path, data);
    trigger("meta:changed", f); trigger("vault:modify", f);
  },
  async process(f: TFile, fn: (data: string) => string) {
    const cur = textCache.get(f.path) ?? (await app.store.read(f.path));
    const next = fn(cur);
    await vault.modify(f, next);
    return next;
  },
  async create(p: string, data: string) {
    await app.store.write(p, data);
    const f = mkFile(p, Date.now());
    textCache.set(p, data); frontmatter.set(p, splitFrontmatter(data).fm); mdFiles.push(f);
    trigger("vault:create", f); trigger("meta:changed", f);
    return f;
  },
  async createFolder(p: string) { await app.store.mkdir(p); },
  getName: () => app.store.label,
  adapter: { exists: (p: string) => app.store.exists(p) },
};

const obsApp = new App();
obsApp.vault = vault as unknown as App["vault"];
obsApp.metadataCache = ({
  getFileCache: (f: TFile) => ({ frontmatter: frontmatter.get(f.path) }),
  on: (name: string, cb: (...a: unknown[]) => void) => on("meta:" + name, cb),
  getFirstLinkpathDest: (link: string) => mdFiles.find((f) => f.basename === link || f.path === link || f.path === link + ".md") ?? null,
  fileToLinktext: (f: TFile) => f.basename,
}) as unknown as App["metadataCache"];
obsApp.fileManager = ({
  async processFrontMatter(f: TFile, fn: (fm: Record<string, unknown>) => void) {
    const text = textCache.get(f.path) ?? (await app.store.read(f.path));
    const { fm, rest } = splitFrontmatter(text);
    fn(fm);
    const head = Object.keys(fm).length ? "---\n" + stringifyYaml(fm as never).replace(/\n?$/, "\n") + "---\n" : "";
    await vault.modify(f, head + rest);
    frontmatter.set(f.path, fm);
  },
}) as unknown as App["fileManager"];
/** Open a note from the Lab: experiments on their own page, other notes (inventory, compounds …) on the note page. */
export const openPath = (p: string) => app.go((/```eln/.test(textCache.get(p) ?? "") || p.startsWith(elnDir() + "/") ? "#/eln/" : "#/note/") + encodeURIComponent(p));
obsApp.workspace = ({
  getLeaf: () => ({ openFile: async (f: TFile) => openPath(f.path) }),
  on: (name: string, cb: (...a: unknown[]) => void) => on("ws:" + name, cb),
  trigger: (name: string, ...a: unknown[]) => trigger("ws:" + name, ...a),
  getLeavesOfType: () => [],
  revealLeaf: () => {},
  getActiveViewOfType: () => null,
  openLinkText: async (link: string) => { const f = mdFiles.find((x) => x.basename === link || x.path === link); if (f) openPath(f.path); },
  getActiveFile: () => null,
}) as unknown as App["workspace"];

/** The stand-in for the Obsidian plugin object that the tools receive. */
// saved views of the experiment list: one array, changed in place by the Lab page and stored by saveSettings
const savedViews: SavedView[] = Array.isArray(settings().savedViews) ? settings().savedViews! : [];

export const labHost = {
  app: obsApp,
  get settings() {
    const s = settings();
    return { elnFolder: elnDir(), elnPrefix: s.codePrefix || "EXP", labFolders: labFolders(), userName: s.userName, charMetrics: "hnmr, cnmr, hrms, ir, mp", colorAtoms: s.colorAtoms, pngScale: 4, bondLength: 30, maxHeight: 220, maxWidth: 600, elnMediaFolder: elnDir() + "/media", elnFolderNotes: s.elnFolderNotes, savedViews };
  },
  svgFor(doc: ChemDoc, o: { maxHeight?: number; padding?: number } = {}) {
    return renderSVG(doc, { bondLength: 30, colorAtoms: settings().colorAtoms, color: "currentColor", maxHeight: o.maxHeight ?? 220, padding: o.padding ?? 6 });
  },
  /** Draw or edit a structure in the full editor; `done` gets the result (SMILES, document). */
  openEditor(initial: ChemDoc | string | null, done: (r: EditorResult) => void, o: { title?: string; saveLabel?: string } = {}) {
    void openEditor(initial, { title: o.title, saveLabel: o.saveLabel ?? "Use", onSave: (r) => done(r) });
  },
  newExperiment(_folder?: string, data: ElnData = { reactants: [], products: [] }) { void createExperiment(data); },
  async saveExport() { /* not used in the app */ },
  async saveSettings() { saveSettings({ savedViews: [...savedViews] }); },
  manifest: { id: "chemedit-app" },
  reportProblem: () => app.report(),
  resolveName: (n: string) => resolveName(n),
};
// the tools are typed against the real plugin class; the host provides what they use
export const asPlugin = <T>() => labHost as unknown as T;
