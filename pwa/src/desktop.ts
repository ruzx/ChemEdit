// Desktop app (Tauri) glue: files opened from Explorer/Finder, the command line or drag & drop, saving straight
// back to them, asking about unsaved changes on close, and ChemDraw's native clipboard on Windows.
// Does nothing in a normal browser.
import type { ChemDoc } from "../../src/chem/model";
import { parseAny } from "../../src/chem/index";
import { parseCdx, isCdx, mdlctToMolfile } from "../../src/chem/cdx";
import { tauri, isDesktop } from "./store";
import { docFromFile, serializeForExt, STRUCT_EXT } from "./structfile";
import { openEditor, closeEditor } from "./editorview";
import { toast } from "./ui";

interface TauriEvent { listen<T>(ev: string, cb: (e: { payload: T }) => void): Promise<() => void> }
const events = (): TauriEvent | null => (window as unknown as { __TAURI__?: { event: TauriEvent } }).__TAURI__?.event ?? null;
const OPENABLE = [...STRUCT_EXT, "cdx"];
const base = (p: string) => p.split(/[\\/]/).pop() ?? p;
const extOf = (p: string) => (/\.([^./\\]+)$/.exec(p)?.[1] ?? "").toLowerCase();

async function readBytes(path: string): Promise<Uint8Array> {
  const v = await tauri()!.invoke<ArrayBuffer | number[]>("read_file", { path });
  return v instanceof ArrayBuffer ? new Uint8Array(v) : new Uint8Array(v);
}
async function writeText(path: string, text: string) {
  await tauri()!.invoke("write_file", new TextEncoder().encode(text), { headers: { path: encodeURIComponent(path) } });
}

/** Open a file from anywhere on the computer in the editor; Save writes it back (binary .cdx is saved as .cdxml next to it). */
export async function openPath(path: string) {
  const ext = extOf(path);
  if (!OPENABLE.includes(ext)) { toast(`${base(path)}: not a structure file`, "err"); return; }
  let doc: ChemDoc | null;
  try {
    const bytes = await readBytes(path);
    doc = isCdx(bytes) ? parseCdx(bytes) : docFromFile(new TextDecoder().decode(bytes), ext);
  } catch (e) { toast(`Could not open ${base(path)}: ${e instanceof Error ? e.message : String(e)}`, "err", 5000); return; }
  if (!doc) { toast(base(path) + " has no editable structure", "err"); return; }
  if (!(await closeEditor())) return;
  const target = ext === "cdx" ? path.replace(/\.cdx$/i, ".cdxml") : path;
  const outExt = ext === "cdx" ? "cdxml" : ext;
  void openEditor(doc, {
    title: base(path), saveLabel: ext === "cdx" ? "Save as " + base(target) : "Save", stayOpen: true,
    onSave: async ({ doc: d }) => {
      try { await writeText(target, serializeForExt(d, outExt)); toast("Saved " + base(target), "ok"); }
      catch (e) { toast("Could not save: " + (e instanceof Error ? e.message : String(e)), "err", 5000); throw e; }
    },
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
  const ev = events();
  if (ev) {
    void ev.listen<string[]>("open-paths", (e) => { for (const p of e.payload) void openPath(p); });
    void ev.listen<{ paths: string[] }>("tauri://drag-drop", (e) => { const p = e.payload.paths.find((x) => OPENABLE.includes(extOf(x))); if (p) void openPath(p); });
    void ev.listen("close-requested", async () => { if (await closeEditor()) void tauri()!.invoke("quit"); });
  }
  // also tells the shell that the page is ready (until then, closing the window is never blocked)
  const paths = await tauri()!.invoke<string[]>("startup_paths").catch(() => [] as string[]);
  for (const p of paths) if (OPENABLE.includes(extOf(p))) await openPath(p);
}
