// Desktop app (Tauri) glue: files opened from Explorer/Finder or the command line (drops onto the window are handled
// by the pages, as in the browser), saving straight
// back to them, asking about unsaved changes on close, and ChemDraw's native clipboard on Windows.
// Does nothing in a normal browser.
import type { ChemDoc } from "../../src/chem/model";
import { parseAny } from "../../src/chem/index";
import { parseCdx, isCdx, mdlctToMolfile } from "../../src/chem/cdx";
import { app } from "./state";
import { tauri, isDesktop, kvDel } from "./store";
import { docFromFile, serializeForExt, SAVE_FORMATS, STRUCT_EXT } from "./structfile";
import { openEditor, closeEditor, editorOpen } from "./editorview";
import { OFFICE_EXT } from "../../src/chem/office";
import { isOffice, pickFromOffice } from "./officeview";
import { orphanDrafts } from "./drafts";
import { openLink } from "./report";
import { h, toast, dialog, settings, setSaver, structSvg } from "./ui";

interface TauriEvent { listen<T>(ev: string, cb: (e: { payload: T }) => void): Promise<() => void> }
const events = (): TauriEvent | null => (window as unknown as { __TAURI__?: { event: TauriEvent } }).__TAURI__?.event ?? null;
const OPENABLE = [...STRUCT_EXT, "cdx", ...OFFICE_EXT];
const base = (p: string) => p.split(/[\\/]/).pop() ?? p;
const extOf = (p: string) => (/\.([^./\\]+)$/.exec(p)?.[1] ?? "").toLowerCase();

async function readBytes(path: string): Promise<Uint8Array> {
  const v = await tauri()!.invoke<ArrayBuffer | number[]>("read_file", { path });
  return v instanceof ArrayBuffer ? new Uint8Array(v) : new Uint8Array(v);
}
async function writeText(path: string, text: string) {
  await tauri()!.invoke("write_file", new TextEncoder().encode(text), { headers: { path: encodeURIComponent(path) } });
}

const dirOf = (p: string) => p.replace(/[\\/][^\\/]*$/, "");
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const stamp = () => { const d = new Date(), z = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}`; };
const mtime = (path: string) => tauri()!.invoke<number | null>("file_mtime", { path });

// ---------------------------------------------------------------- recent files
const RECENT = "ce.recent";
export function recentFiles(): string[] {
  try { const v: unknown = JSON.parse(localStorage.getItem(RECENT) || "[]"); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []; } catch { return []; }
}
function remember(path: string, there = true) {
  const rest = recentFiles().filter((p) => p !== path);
  localStorage.setItem(RECENT, JSON.stringify((there ? [path, ...rest] : rest).slice(0, 10)));
}
export const clearRecent = () => localStorage.removeItem(RECENT);

// ---------------------------------------------------------------- opening and saving
/** Open a file from anywhere on the computer in the editor. Resolves when the editor is open. */
export async function openPath(path: string) {
  const ext = extOf(path);
  if (!OPENABLE.includes(ext)) { toast(`${base(path)}: not a structure file`, "err"); return; }
  if (isOffice(path)) {
    try {
      const bytes = await readBytes(path);
      remember(path);
      const saved = await pickFromOffice(bytes, base(path), "", async (doc, name) => { if (await closeEditor()) void editOnDisk(doc, "", null, false, { name, dir: dirOf(path) }); });
      if (saved) app.refresh();
    } catch (e) { toast(`Could not open ${base(path)}: ${errText(e)}`, "err", 5000); }
    return;
  }
  let doc: ChemDoc | null, at: number | null;
  try {
    at = await mtime(path);
    const bytes = await readBytes(path);
    doc = isCdx(bytes) ? parseCdx(bytes) : docFromFile(new TextDecoder().decode(bytes), ext);
  } catch (e) { remember(path, false); toast(`Could not open ${base(path)}: ${errText(e)}`, "err", 5000); return; }
  if (!doc) { toast(base(path) + " has no editable structure", "err"); return; }
  if (!(await closeEditor())) return;
  remember(path);
  void editOnDisk(doc, path, at);
}

/** A drawing that is not in the library: Save asks where to put it. */
export async function newDrawing() {
  if (await closeEditor()) void editOnDisk(null, "", null);
}

/** Choose files with the system's dialog; more than one is opened one after the other. */
export async function openDialog() {
  const paths = await tauri()!.invoke<string[]>("pick_open", { exts: OPENABLE }).catch((e) => { toast(errText(e), "err"); return [] as string[]; });
  await openAll(paths);
}
/** Files wait their turn: the next one opens when the editor of the one before is closed. */
async function openAll(paths: string[]) {
  for (const p of paths) {
    await openPath(p);
    if (p !== paths[paths.length - 1]) await editing;
  }
}
let editing: Promise<unknown> = Promise.resolve();

/**
 * Edit a drawing that belongs to a file on disk ("" = no file yet). `at` is the file's time when it was read, so that
 * Save notices when another program has changed it since. Before the first overwrite the file is copied to the
 * app's folder of earlier versions. Binary .cdx is saved as .cdxml next to it. `from`: name and folder to suggest for
 * a drawing taken out of another file.
 */
async function editOnDisk(doc: ChemDoc | null, path: string, at: number | null, unsaved = false, from?: { name: string; dir: string }) {
  let target = /\.cdx$/i.test(path) ? path.replace(/\.cdx$/i, ".cdxml") : path;
  let known = target === path ? at : null; // time of the version we have seen; null: no such file as far as we know
  const kept = new Set<string>();
  const write = async (d: ChemDoc, to: string) => {
    if (!kept.has(to)) {
      // a failed copy must not block saving, but the user should know
      await tauri()!.invoke("backup_file", { path: to, stamp: stamp() }).catch((e) => toast("No copy of the earlier version was kept: " + errText(e), "err", 5000));
      kept.add(to);
    }
    await writeText(to, serializeForExt(d, extOf(to)));
    known = await mtime(to).catch(() => null);
    target = to;
    remember(to);
  };
  const saveAs = async (d: ChemDoc): Promise<string | null> => {
    const ext = SAVE_FORMATS.some(([e]) => e === extOf(target)) ? extOf(target) : from ? "cdxml" : settings().defaultFormat;
    const filters = [...SAVE_FORMATS].sort((a, b) => Number(b[0] === ext) - Number(a[0] === ext)).map(([e, l]) => [l, e]);
    const to = await tauri()!.invoke<string | null>("pick_save", { defaultName: (target ? base(target).replace(/\.[^.]*$/, "") : from?.name ?? "drawing") + "." + ext, dir: target ? dirOf(target) : from?.dir ?? null, filters });
    if (!to) return null;
    await write(d, to);
    toast("Saved " + base(to), "ok");
    return base(to);
  };
  const run = openEditor(doc, {
    title: path ? base(path) : from?.name ?? "New drawing", saveLabel: target !== path ? "Save as " + base(target) : "Save", stayOpen: true,
    disk: () => target, saveAs, unsaved,
    onSave: async ({ doc: d }) => {
      if (!target) { const t = await saveAs(d).catch((e) => { toast("Could not save: " + errText(e), "err", 5000); return null; }); if (t === null) throw new Error("not saved"); return t; }
      try {
        const now = await mtime(target);
        if (now !== null && now !== known) {
          const what = known === null ? `“${base(target)}” already exists.` : `“${base(target)}” was changed by another program since you opened it.`;
          const act = await dialog("Replace the file?", h("p", {}, what + " A copy of it is kept in ChemEdit’s folder of earlier versions."), [{ label: "Cancel", value: null }, { label: "Save as…", value: "as" }, { label: "Replace", value: "yes", danger: true }]);
          if (!act) throw new Error("not saved");
          if (act === "as") { const t = await saveAs(d); if (t === null) throw new Error("not saved"); return t; }
          kept.delete(target);
        }
        await write(d, target);
        toast("Saved " + base(target), "ok");
        return base(target);
      } catch (e) { if (errText(e) !== "not saved") toast("Could not save: " + errText(e), "err", 5000); throw e; }
    },
  });
  editing = run;
  await run;
}

/** Offer drawings that were not saved when ChemEdit last stopped (crash, power cut). */
export async function offerRecovery() {
  for (const d of await orphanDrafts()) {
    if (editorOpen()) return; // asked again at the next start
    let doc: ChemDoc;
    try { doc = JSON.parse(d.doc) as ChemDoc; if (!doc.atoms.length && !doc.arrows.length && !doc.texts.length) throw new Error("empty"); } catch { await kvDel(d.key); continue; }
    const pic = h("div", { class: "recover-pic", html: structSvg(doc, { maxHeight: 200, maxWidth: 420 }) });
    const act = await dialog("Unsaved drawing found", h("div", { class: "col" }, h("p", {}, `“${d.title || "Drawing"}” was not saved when ChemEdit stopped (${new Date(d.at).toLocaleString()}).`), pic),
      [{ label: "Not now", value: null }, { label: "Delete it", value: "del", danger: true }, { label: "Open it", value: "open", primary: true }], { wide: true });
    if (!act) return;
    if (act === "del") { await kvDel(d.key); continue; }
    setTimeout(() => void kvDel(d.key), 4000); // by then the editor has stored its own copy
    if (d.kind === "disk" && isDesktop()) await editOnDisk(doc, d.path, d.path ? await mtime(d.path).then((t) => (t !== null && t <= d.at ? t : null)).catch(() => null) : null, true);
    else await openEditor(doc, { file: { path: d.kind === "library" ? d.path : "", dir: d.kind === "library" ? d.dir ?? "" : "" }, unsaved: true });
    app.refresh();
  }
}

/** "Save as" for everything the app exports (images, tables, spectra …). */
async function saveExport(name: string, data: string | Blob) {
  const ext = extOf(name);
  try {
    const to = await tauri()!.invoke<string | null>("pick_save", { defaultName: name, dir: null, filters: [[ext ? ext.toUpperCase() + " file" : "File", ext]] });
    if (!to) return;
    const bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(await data.arrayBuffer());
    await tauri()!.invoke("write_file", bytes, { headers: { path: encodeURIComponent(to) } });
    toast("Saved " + base(to), "ok");
  } catch (e) { toast("Could not save: " + errText(e), "err", 5000); }
}

/** Web links go to the system's browser; in the app's own window they would do nothing or replace the app. */
function linksToBrowser() {
  const web = (u: string) => /^(https?|mailto):/i.test(u) && !u.startsWith(location.origin + "/");
  const go = (u: string) => void openLink(u).catch((e) => toast("Could not open the browser: " + errText(e), "err"));
  const orig = window.open.bind(window);
  window.open = (url?: string | URL, ...rest: [string?, string?]) => { const u = String(url ?? ""); if (!web(u)) return orig(url, ...rest); go(u); return null; };
  document.addEventListener("click", (e) => {
    const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (a && web(a.href) && !e.defaultPrevented) { e.preventDefault(); go(a.href); }
  });
}

/** ChemDraw's clipboard (CDX, or its Molfile flavour) — Windows desktop app only; null elsewhere. */
export async function desktopClipboard(): Promise<ChemDoc | null> {
  const core = tauri();
  if (!core) return null;
  const c = await core.invoke<{ format: string; data: number[] } | null>("read_chemdraw_clipboard").catch(() => null);
  if (!c) return null;
  const bytes = new Uint8Array(c.data);
  if (isCdx(bytes)) return parseCdx(bytes);
  return parseAny(/mdlct/i.test(c.format) ? mdlctToMolfile(bytes) : new TextDecoder().decode(bytes));
}

/** Call once at start-up. */
export async function initDesktop() {
  if (!isDesktop()) return;
  document.documentElement.classList.add("desktop-app");
  setSaver(saveExport);
  linksToBrowser();
  addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || document.querySelector(".app-dlg-back")) return;
    const k = e.key.toLowerCase();
    if (k === "o") { e.preventDefault(); void openDialog(); }
    else if (k === "n") { e.preventDefault(); void newDrawing(); }
  });
  const ev = events();
  if (ev) {
    void ev.listen<string[]>("open-paths", (e) => { void openAll(e.payload); });
    void ev.listen("close-requested", async () => { if (await closeEditor()) void tauri()!.invoke("quit"); });
  }
  // also tells the shell that the page is ready (until then, closing the window is never blocked)
  const paths = await tauri()!.invoke<string[]>("startup_paths").catch(() => [] as string[]);
  void openAll(paths.filter((p) => OPENABLE.includes(extOf(p))));
}
