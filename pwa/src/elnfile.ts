// ELN experiment files: Markdown notes with front matter + a ```eln YAML block (same format as the Obsidian plugin).
import { parseYaml, stringifyYaml } from "./yaml";
import { parseAny, docToSmiles, reactionRoles } from "../../src/chem/index";
import { buildGraph, components, newId, type ChemDoc } from "../../src/chem/model";
import { characterizationTemplate, type ElnData, type ElnCompound } from "../../src/chem/eln";
import { app } from "./state";
import { join, stem, dirname, basename, safeName, kvGet, kvSet, type Entry } from "./store";
import { settings } from "./ui";
import { matchExperiment, attachMarkdown } from "../../src/attach/inbox";
import { attachKind } from "../../src/attach/view";

export const STATUSES = ["Planned", "Running", "Work-up", "Purification", "Completed", "Failed", "On hold"];

export interface ElnFile {
  path: string;
  front: string;      // raw front matter (without ---), may be ""
  pre: string;        // text between front matter and the eln block
  data: ElnData;
  body: string;       // markdown after the block
  mtime: number;
}

export function parseElnYaml(source: string): ElnData {
  // quote unquoted SMILES values (they may contain '#', ':' or '[') — same trick as the plugin
  const safe = source.replace(/^(\s*-?\s*smiles:\s*)(.*)$/gm, (m, pre, v) => {
    let s = String(v).trim();
    if (!s) return m;
    if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) return m;
    s = s.replace(/\s+#.*$/, "");
    return `${pre}'${s.replace(/'/g, "''")}'`;
  });
  const d = (parseYaml(safe) ?? {}) as ElnData;
  if (typeof d !== "object" || Array.isArray(d)) throw new Error("ELN block must be YAML key: value pairs");
  d.reactants = Array.isArray(d.reactants) ? d.reactants : [];
  d.products = Array.isArray(d.products) ? d.products : [];
  return d;
}

function clean(d: ElnData): ElnData {
  const strip = (c: ElnCompound) => {
    const o: ElnCompound = {};
    for (const [k, v] of Object.entries(c)) {
      if (v === undefined || v === null || v === "") continue;
      if (["theory_mass", "theory_mmol"].includes(k)) continue;
      o[k] = v;
    }
    return o;
  };
  const out: ElnData = {};
  for (const [k, v] of Object.entries(d)) if (v !== undefined && v !== null && v !== "") out[k] = v;
  out.reactants = (d.reactants ?? []).map(strip);
  out.products = (d.products ?? []).map(strip);
  return out;
}

const BLOCK_RE = /(^|\n)(`{3,}|~{3,})eln[ \t]*\n([\s\S]*?)\n\2[ \t]*(?=\n|$)/;

export function parseElnFile(text: string, path: string, mtime = 0): ElnFile | null {
  text = text.replace(/^﻿/, "").replace(/\r\n/g, "\n");
  let front = "", rest = text;
  const fm = /^---\n([\s\S]*?)\n---[ \t]*(\n|$)/.exec(text);
  if (fm) { front = fm[1]; rest = text.slice(fm[0].length); }
  const m = BLOCK_RE.exec(rest);
  if (!m) return null;
  const start = m.index + m[1].length;
  const data = parseElnYaml(m[3]);
  return { path, front, pre: rest.slice(0, start), data, body: rest.slice(m.index + m[0].length).replace(/^\n/, ""), mtime };
}

export function composeElnFile(f: ElnFile): string {
  let front = f.front;
  // keep simple front-matter fields in sync with the block (Obsidian Dataview / Bases use them)
  const sync = (key: string, val: any) => {
    if (val === undefined || val === null) return;
    const line = `${key}: ${typeof val === "string" && /[:#\[\]{}]/.test(val) ? JSON.stringify(val) : val}`;
    const re = new RegExp(`^${key}:.*$`, "m");
    if (re.test(front)) front = front.replace(re, line);
  };
  sync("status", f.data.status);
  sync("project", f.data.project ?? "");
  sync("title", f.data.title);
  const block = "```eln\n" + stringifyYaml(clean(f.data)).replace(/\n$/, "") + "\n```";
  return (front ? `---\n${front}\n---\n` : "") + (f.pre || (front ? "\n" : "")) + block + "\n" + (f.body ? "\n" + f.body.replace(/^\n+/, "") : "");
}

export function elnDir() { return settings().elnFolder.replace(/^\/|\/$/g, ""); }
export function mediaDir() { return join(elnDir(), "media"); }

/** Folder note: ELN/EXP-001/EXP-001.md, the note named like its folder (same rule as the Folder Notes plugin). */
export function isFolderNote(path: string) { const d = dirname(path); return !!d && stem(path) === basename(d); }
/** Where photos, TLC images and attachments of this experiment go: its own folder, or the shared media folder. */
export function mediaDirFor(path: string) { return isFolderNote(path) ? dirname(path) : mediaDir(); }
/** Path for a new experiment note (folder note when that setting is on). */
export function newExperimentPath(code: string, n = 0) {
  const name = safeName(code) + (n ? `-${n}` : "");
  return settings().elnFolderNotes ? join(elnDir(), name, name + ".md") : join(elnDir(), name + ".md");
}
/** Experiment-code pattern from the settings, e.g. EXP-001 / EXP_12 / EXP 7. */
export function codeRe(flags = "i") { return new RegExp(`^${escRe(settings().codePrefix || "EXP")}[-_ ]?\\d+`, flags); }

/** Run async jobs with limited parallelism (file handles are slow one by one, but too many at once stall). */
export async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}

/** Cached index of experiment notes: only files whose size/date changed are read again. */
type IndexEntry = { mtime: number; size: number; data: ElnData | null };
const indexKey = () => `elnIndex:${app.store.kind}:${app.store.label}:${elnDir()}`;
const escRe = (s: string) => s.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");

/** File names that count as experiments: PREFIX-001.md, PREFIX_12 title.md, prefix 7.md … (or every .md note if enabled). */
export function experimentNameFilter(): (name: string, kind: "file" | "dir") => boolean {
  const s = settings();
  const re = s.elnAllNotes ? /\.md$/i : new RegExp(`^${escRe(s.codePrefix || "EXP")}[-_ ]?\\d+.*\\.md$`, "i");
  const dirRe = codeRe();
  // experiment folders (EXP-001/) are always looked into, project folders only with the sub-folder setting
  return (name, kind) => kind === "dir" ? (dirRe.test(name) || (s.elnSubfolders && name !== "media" && !name.startsWith("_"))) : re.test(name);
}

/** Matching note files (names only, or with size/date). Only the experiments folder unless sub-folders are enabled. */
async function scanExperimentFiles(noStat: boolean): Promise<Entry[]> {
  const filter = experimentNameFilter();
  const files: Entry[] = [];
  const scan = async (dir: string, depth: number) => {
    let entries: Entry[] = [];
    try { entries = await app.store.list(dir, { filter, noStat }); } catch (e: any) { if (depth === 0 && e?.name === "PermissionNeeded") throw e; return; }
    files.push(...entries.filter((e) => e.kind === "file"));
    if (depth < 2) await Promise.all(entries.filter((e) => e.kind === "dir").map((d) => scan(d.path, depth + 1)));
  };
  await scan(elnDir(), 0);
  return files;
}

const toFiles = (idx: Record<string, IndexEntry>) => Object.entries(idx).filter(([, v]) => v.data).map(([path, v]) => ({ path, front: "", pre: "", data: v.data!, body: "", mtime: v.mtime } as ElnFile));

/** The last known list, instantly (from the cache), or [] */
export async function cachedExperiments(): Promise<ElnFile[]> {
  try { return toFiles((await kvGet<Record<string, IndexEntry>>(indexKey())) ?? {}); } catch { return []; }
}

/** All experiments. Bodies are not loaded. Unchanged notes come from the cache, so only new/edited files are read. */
export async function listExperiments(onProgress?: (done: number, total: number) => void): Promise<ElnFile[]> {
  const files = await scanExperimentFiles(false);
  let cache: Record<string, IndexEntry> = {};
  try { cache = (await kvGet<Record<string, IndexEntry>>(indexKey())) ?? {}; } catch { /* no cache */ }
  const next: Record<string, IndexEntry> = {};
  const todo: Entry[] = [];
  for (const e of files) {
    const c = cache[e.path];
    if (c && c.mtime === e.mtime && c.size === e.size && e.mtime) next[e.path] = c; else todo.push(e);
  }
  let done = files.length - todo.length;
  onProgress?.(done, files.length);
  await pool(todo, 8, async (e) => {
    let data: ElnData | null = null;
    try { data = parseElnFile(await app.store.read(e.path), e.path, e.mtime)?.data ?? null; } catch { /* not an experiment */ }
    next[e.path] = { mtime: e.mtime, size: e.size, data };
    onProgress?.(++done, files.length);
  });
  kvSet(indexKey(), next).catch(() => {});
  return toFiles(next);
}

/** Next free code — from file names only (fast, no file is opened). */
export async function nextFreeCode(): Promise<string> {
  const names = await scanExperimentFiles(true).catch(() => [] as Entry[]);
  const fake = names.map((e) => ({ path: e.path, data: {} } as ElnFile));
  return nextCode([...fake, ...(await cachedExperiments())]);
}

export async function loadExperiment(path: string): Promise<ElnFile> {
  const st = await app.store.stat(path);
  const f = parseElnFile(await app.store.read(path), path, st?.mtime ?? 0);
  if (!f) throw new Error("This note has no ```eln block");
  return f;
}
export async function saveExperiment(f: ElnFile) {
  await app.store.write(f.path, composeElnFile(f));
}

export function nextCode(all: ElnFile[]): string {
  const prefix = settings().codePrefix || "EXP";
  const re = new RegExp(`^${prefix.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}-?(\\d+)`);
  let max = 0;
  for (const f of all) {
    const m = re.exec(String(f.data.code ?? "")) ?? re.exec(stem(f.path));
    if (m) max = Math.max(max, parseInt(m[1]));
  }
  return `${prefix}-${String(max + 1).padStart(3, "0")}`;
}

export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const nowHM = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
export function dateStamp(d = new Date()) {
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()} (${days[d.getDay()]})`;
}

export function newExperimentText(code: string, data: ElnData): string {
  const date = today();
  const prod = data.products?.find((p) => p.smiles);
  const charact = prod?.smiles ? characterizationTemplate(String(prod.smiles)) : "- **¹H NMR** \n- **¹³C NMR** \n- **HRMS** ";
  const f: ElnFile = {
    path: "", front: `tags: [experiment]\ndate: ${date}\nproject: ${data.project ?? ""}\nstatus: Planned`, pre: "\n",
    data: { code, date, status: "Planned", ...(settings().userName ? { author: settings().userName } : {}), ...data },
    body: `## General Remarks
**Purpose:**
**Literature:**
**Risks & quenching:**
-

## Chemicals & Equipment
- Glassware:
- Inert gas:
- Anhydrous solvents:

## Experimental
**${dateStamp()}**

## Work-up/Purification


## Analytical Data
${charact}

## Conclusion

`, mtime: 0,
  };
  return composeElnFile(f);
}

// ---------------------------------------------------------------- scheme <-> data (ported from the plugin)
export function schemeDoc(d: ElnData): ChemDoc | null {
  const R = (d.reactants ?? []).filter((r) => (r.role ?? "reactant") === "reactant" && r.smiles);
  const P = (d.products ?? []).filter((p) => p.smiles);
  if (!R.length && !P.length) return null;
  let doc: ChemDoc;
  try { doc = parseAny(`${R.map((r) => r.smiles).join(".")}>>${P.map((p) => p.smiles).join(".")}`); } catch { return null; }
  const ar = doc.arrows[0];
  if (!ar) return doc;
  const above = (d.reactants ?? []).filter((r) => r.role === "reagent" || r.role === "catalyst").map((r) => r.name || r.smiles || "").filter(Boolean).join(", ");
  const solv = [...new Set([d.solvent, ...(d.reactants ?? []).filter((r) => r.role === "solvent").map((r) => r.name)].filter(Boolean).map(String))].join(", ");
  const below = [solv, d.temperature, d.duration, d.atmosphere, d.conditions].filter(Boolean).join(", ");
  const need = Math.max(above.length, below.length) * 0.34 + 0.8;
  const len = ar.x2 - ar.x1;
  if (need > len) {
    const delta = need - len;
    for (const a of doc.atoms) if (a.x > ar.x2) a.x += delta;
    for (const p of doc.pluses) if (p.x > ar.x2) p.x += delta;
    ar.x2 += delta;
  }
  const mx = (ar.x1 + ar.x2) / 2;
  if (above) doc.texts.push({ id: newId(doc), x: mx, y: ar.y1 - 0.5, text: above });
  if (below) doc.texts.push({ id: newId(doc), x: mx, y: ar.y1 + 0.55, text: below });
  return doc;
}

function cxOf(g: ReturnType<typeof buildGraph>, c: number[]) { let s = 0; for (const id of c) s += g.atomById.get(id)!.x; return s / c.length; }

export function applySchemeToData(d: ElnData, doc: ChemDoc) {
  const g = buildGraph(doc);
  const comps = components(doc, g).sort((a, b) => cxOf(g, a) - cxOf(g, b));
  const roles = reactionRoles(doc, comps);
  const sub = (ids: number[]) => {
    const s = new Set(ids);
    return docToSmiles({ atoms: doc.atoms.filter((a) => s.has(a.id)), bonds: doc.bonds.filter((b) => s.has(b.a) && s.has(b.b)), arrows: [], pluses: [], texts: [], nextId: 0 });
  };
  const rs = comps.filter((_, i) => !roles || roles[i] === "r").map(sub);
  const ps = roles ? comps.filter((_, i) => roles[i] === "p").map(sub) : [];
  const ags = roles ? comps.filter((_, i) => roles[i] === "a").map(sub) : [];
  const reactants = d.reactants ?? [];
  const mainIdx = reactants.map((r, i) => ((r.role ?? "reactant") === "reactant" ? i : -1)).filter((i) => i >= 0);
  rs.forEach((smi, k) => {
    if (k < mainIdx.length) { const r = reactants[mainIdx[k]]; if (r.smiles !== smi) { r.smiles = smi; delete r.mw; } }
    else reactants.push({ name: "", smiles: smi, eq: 1 });
  });
  for (let k = mainIdx.length - 1; k >= rs.length; k--) if (reactants[mainIdx[k]].smiles) reactants.splice(mainIdx[k], 1);
  for (const smi of ags) if (!reactants.some((r) => r.smiles === smi)) reactants.push({ name: "", smiles: smi, eq: 1, role: "reagent" });
  const products = d.products ?? [];
  ps.forEach((smi, k) => {
    if (k < products.length) { if (products[k].smiles !== smi) { products[k].smiles = smi; delete products[k].mw; } }
    else products.push({ name: "", smiles: smi, eq: 1 });
  });
  if (ps.length < products.length) products.splice(ps.length);
  d.reactants = reactants; d.products = products;
}

// ---------------------------------------------------------------- lab-book text helpers
/** Insert text at the end of a "## Section" of the note body (creating the section if needed). */
export function insertIntoSection(body: string, section: RegExp, title: string, text: string, opts: { date?: boolean } = {}): string {
  const lines = body.split("\n");
  let s = lines.findIndex((l) => /^##\s/.test(l) && section.test(l));
  if (s < 0) { lines.push("", `## ${title}`); s = lines.length - 1; }
  let e = lines.findIndex((l, i) => i > s && /^##?\s/.test(l));
  if (e < 0) e = lines.length;
  // trim blank lines at the end of the section
  let end = e;
  while (end > s + 1 && !lines[end - 1].trim()) end--;
  const add: string[] = [];
  if (opts.date) {
    const stamp = `**${dateStamp()}**`;
    const sectionText = lines.slice(s, end).join("\n");
    const lastDay = [...sectionText.matchAll(/\*\*(\d\d\.\d\d\.\d{4}) \(\w+\)\*\*/g)].pop();
    if (!lastDay || `**${lastDay[0].slice(2, -2)}**` !== stamp) add.push(stamp);
  }
  add.push(...text.split("\n"));
  lines.splice(end, 0, ...add, ...(end === e ? [""] : []));
  return lines.join("\n");
}

/** Next step number inside a section (continues numbering across days). */
export function nextStepNo(body: string, section: RegExp): number {
  const lines = body.split("\n");
  const s = lines.findIndex((l) => /^##\s/.test(l) && section.test(l));
  if (s < 0) return 1;
  let max = 0;
  for (let i = s + 1; i < lines.length && !/^##?\s/.test(lines[i]); i++) { const m = /^(\d+)\.\s/.exec(lines[i]); if (m) max = Math.max(max, +m[1]); }
  return max + 1;
}

/**
 * Move single-note experiments into their own folders: ELN/EXP-001.md → ELN/EXP-001/EXP-001.md, together with the
 * images and files the note embeds or links (![[x.jpg]] / [[x.xlsx]]) when they sit in the shared media folder.
 * Links are by file name, so they keep working. Nothing is overwritten: an existing target is skipped.
 */
export async function moveExperimentsToFolders(onProgress?: (done: number, total: number) => void): Promise<{ moved: number; files: number; skipped: string[] }> {
  const list = (await listExperiments()).filter((f) => !isFolderNote(f.path));
  const media = new Map<string, string>();
  for (const dir of [mediaDir(), elnDir()]) {
    try { for (const e of await app.store.list(dir)) if (e.kind === "file" && !/\.md$/i.test(e.name)) media.set(e.name, e.path); } catch { /* none */ }
  }
  const move = async (from: string, to: string) => { await app.store.write(to, await app.store.readBlob(from)); await app.store.remove(from); };
  let moved = 0, files = 0, done = 0;
  const skipped: string[] = [];
  for (const f of list) {
    const name = stem(f.path);
    const dir = join(dirname(f.path), name);
    const target = join(dir, name + ".md");
    if (await app.store.exists(target)) { skipped.push(f.path); onProgress?.(++done, list.length); continue; }
    await app.store.mkdir(dir);
    const text = await app.store.read(f.path);
    for (const m of text.matchAll(/!?\[\[([^\]|#]+)/g)) {
      const ref = basename(m[1].trim());
      const src = media.get(ref);
      if (!src || /\.md$/i.test(ref)) continue;
      const to = join(dir, ref);
      if (await app.store.exists(to)) continue;
      try { await move(src, to); media.delete(ref); files++; } catch { /* leave it where it is */ }
    }
    await app.store.write(target, text);
    await app.store.remove(f.path);
    moved++;
    onProgress?.(++done, list.length);
  }
  return { moved, files, skipped };
}

// ---------------------------------------------------------------- inbox: files named with an experiment code
export interface InboxResult { filed: Array<{ name: string; code: string; path: string }>; left: string[] }

/** Files waiting in the inbox folder (names only). */
export async function inboxFiles(): Promise<string[]> {
  const dir = (settings().inboxFolder || "").replace(/^\/|\/$/g, "");
  if (!dir) return [];
  try { return (await app.store.list(dir, { noStat: true })).filter((e) => e.kind === "file" && !e.name.startsWith(".") && !/\.md$/i.test(e.name)).map((e) => e.name); } catch { return []; }
}

/**
 * Move every inbox file whose name holds an experiment code (EXP-450_1H.jdx, "IMG EXP450.jpg") into that experiment
 * (its own folder, or the media folder) and show it in the note: photos under Experimental, the rest under
 * Analytical Data. Files without a matching code stay in the inbox.
 */
export async function fileInbox(): Promise<InboxResult> {
  const dir = (settings().inboxFolder || "").replace(/^\/|\/$/g, "");
  const names = await inboxFiles();
  const out: InboxResult = { filed: [], left: [] };
  if (!names.length) return out;
  const exps = (await listExperiments()).map((f) => ({ code: String(f.data.code ?? stem(f.path)), path: f.path }));
  const prefix = settings().codePrefix || "EXP";
  const byNote = new Map<string, string[]>();
  for (const name of names) {
    const hit = matchExperiment(name, prefix, exps);
    if (!hit) { out.left.push(name); continue; }
    const target = mediaDirFor(hit.path);
    await app.store.mkdir(target);
    let to = join(target, name), n = 1;
    const dot = name.lastIndexOf(".");
    while (await app.store.exists(to)) to = join(target, dot > 0 ? `${name.slice(0, dot)}-${n++}${name.slice(dot)}` : `${name}-${n++}`);
    const from = join(dir, name);
    await app.store.write(to, await app.store.readBlob(from));
    await app.store.remove(from);
    out.filed.push({ name: basename(to), code: hit.code, path: hit.path });
    (byNote.get(hit.path) ?? byNote.set(hit.path, []).get(hit.path)!).push(basename(to));
  }
  for (const [path, files] of byNote) {
    const f = await loadExperiment(path);
    const imgs = files.filter((x) => attachKind(x) === "image"), rest = files.filter((x) => attachKind(x) !== "image");
    if (imgs.length) f.body = insertIntoSection(f.body, /experimental|procedure/i, "Experimental", imgs.map((x) => attachMarkdown(x, "from the inbox")).join("\n\n"), { date: true });
    if (rest.length) f.body = insertIntoSection(f.body, /analytical|characteri/i, "Analytical Data", rest.map((x) => attachMarkdown(x)).join("\n\n"), { date: true });
    await saveExperiment(f);
  }
  return out;
}
