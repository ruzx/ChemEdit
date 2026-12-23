// Full-screen editor overlay: edits a structure file in place, or any structure for the ELN / games.
import { ChemEditor } from "../../src/editor/editor";
import { svgToPngBlob } from "../../src/render/png";
import type { ChemDoc } from "../../src/chem/model";
import { docToSmiles, computeProperties } from "../../src/chem/index";
import { h, toast, confirmDlg, resolveName, settings, download } from "./ui";
import { SAVE_FORMATS, serializeForExt } from "./structfile";
import { app } from "./state";
import { extname, stem, dirname, join, safeName, isDesktop } from "./store";
import { desktopClipboard } from "./desktop";
import { DraftKeeper } from "./drafts";

export interface EditorResult { doc: ChemDoc; smiles: string }

export interface OpenEditorOpts {
  title?: string;
  saveLabel?: string;
  /** file mode: path of the file being edited ("" for a new file in `dir`) */
  file?: { path: string; dir: string; /** name to suggest for a new file */ name?: string };
  /** a returned text becomes the editor's title */
  onSave?: (r: EditorResult) => void | Promise<void | string>;
  /** keep editing after Save (a file opened from Explorer/Finder, like ChemDraw); default: Save closes */
  stayOpen?: boolean;
  /** desktop: path on disk of the file being edited ("" for a new drawing), for the recovery copy */
  disk?: () => string;
  /** desktop: write the drawing to another file; resolves with the new title, or null if cancelled */
  saveAs?: (doc: ChemDoc) => Promise<string | null>;
  /** the drawing was recovered: it counts as changed from the start */
  unsaved?: boolean;
}

export interface EditorCommand { group: string; label: string; hint?: string; run: () => void }
// the open editor, shared by every script of the page (app.js and the on-demand labs.js)
type Active = { close: (force?: boolean) => Promise<boolean>; commands: () => EditorCommand[] } | null;
const shared = globalThis as unknown as { __chemeditEditor?: { active: Active } };
const slot = (shared.__chemeditEditor ??= { active: null });
export const editorOpen = () => !!slot.active;
/** Tools and commands of the open editor, for the command search. */
export const editorCommands = (): EditorCommand[] => slot.active?.commands() ?? [];
/** Close the open editor (asks about unsaved changes). True if nothing is open any more. */
export const closeEditor = async (): Promise<boolean> => (slot.active ? slot.active.close() : true);

export function openEditor(initial: ChemDoc | string | null, opts: OpenEditorOpts = {}): Promise<boolean> {
  return new Promise((resolveOpen) => {
    const fileMode = !!opts.file;
    let path = opts.file?.path ?? "";
    const startExt = path ? extname(path) : settings().defaultFormat;
    let dirty = false;

    const back = h("div", { class: "ed-overlay" });
    const bar = h("div", { class: "ed-bar" });
    const closeBtn = h("button", { class: "btn ghost", title: "Close (Esc)" }, "← Back");
    bar.append(closeBtn);
    let nameInp: HTMLInputElement | null = null, extSel: HTMLSelectElement | null = null;
    if (fileMode) {
      nameInp = h("input", { class: "inp ed-name", value: path ? stem(path) : opts.file?.name ?? "structure", spellcheck: false, title: "File name" });
      extSel = h("select", { class: "inp ed-ext", title: "File format" });
      for (const [e, label] of SAVE_FORMATS) extSel.add(new Option("." + e + "  — " + label, e));
      if (![...extSel.options].some((o) => o.value === startExt)) extSel.add(new Option("." + startExt, startExt));
      extSel.value = startExt;
      bar.append(nameInp, extSel);
      nameInp.addEventListener("input", () => setDirty(true));
      extSel.addEventListener("change", () => setDirty(true));
    }
    const titleEl = h("div", { class: "ed-title" }, opts.title ?? "Edit structure");
    if (!fileMode) bar.append(titleEl);
    const info = h("div", { class: "ed-info" });
    bar.append(info, h("div", { class: "spacer" }));
    const pngBtn = h("button", { class: "btn ghost", title: "Download PNG image" }, "PNG");
    const saveBtn = h("button", { class: "btn primary", title: "Save (Ctrl+S)" }, opts.saveLabel ?? (fileMode ? "Save" : "Done"));
    const asBtn = opts.saveAs ? h("button", { class: "btn ghost", title: "Save to another file or format (Ctrl+Shift+S)", onclick: () => void saveAs() }, "Save as…") : null;
    bar.append(pngBtn, ...(asBtn ? [asBtn] : []), saveBtn);
    const host = h("div", { class: "ed-host" });
    back.append(bar, host);
    document.body.append(back);
    document.body.classList.add("ed-open");

    const setDirty = (v: boolean) => { dirty = v; saveBtn.classList.toggle("dirty", v); };
    const editor = new ChemEditor(host, {
      initial: initial ?? undefined,
      colorAtoms: settings().colorAtoms,
      resolveName,
      onChange: () => { setDirty(true); updateInfo(); keep(); },
      onSubmit: () => save(true),
      saveFile: (name, data) => download(name, data),
      readClipboard: isDesktop() ? () => desktopClipboard() : undefined,
    });
    const updateInfo = () => {
      try {
        const p = computeProperties(editor.doc, editor.doc.arrows?.length ? "products" : "all");
        info.innerHTML = p ? `${p.formulaHtml} · ${p.mw.toFixed(2)}` : "";
      } catch { info.textContent = ""; }
    };
    updateInfo();
    setDirty(!!opts.unsaved);
    // recovery copy of unsaved work (see drafts.ts)
    const draft = new DraftKeeper();
    function keep() {
      draft.touch(() => ({
        doc: editor.getDoc(), title: nameInp ? nameInp.value : titleEl.textContent ?? "",
        ...(fileMode ? { kind: "library" as const, path, dir: opts.file!.dir } : opts.disk ? { kind: "disk" as const, path: opts.disk() } : { kind: "other" as const, path: "" }),
      }));
    }
    if (opts.unsaved) keep();

    async function save(andClose = false) {
      const doc = editor.getDoc();
      let smiles = "";
      try { smiles = docToSmiles(doc); } catch { /* */ }
      if (fileMode) {
        if (editor.isEmpty()) { toast("Nothing drawn yet", "err"); return; }
        const name = safeName(nameInp!.value) || "structure";
        const ext = extSel!.value;
        const target = join(opts.file!.path ? dirname(opts.file!.path) : opts.file!.dir, `${name}.${ext}`);
        try {
          if (target !== path && (await app.store.exists(target)) && !(await confirmDlg(`“${name}.${ext}” already exists. Replace it?`, "Replace", true))) return;
          await app.store.write(target, serializeForExt(doc, ext));
          path = target;
          setDirty(false);
          void draft.clear();
          toast("Saved " + name + "." + ext, "ok");
          await opts.onSave?.({ doc, smiles });
        } catch (e: any) { toast("Could not save: " + (e?.message ?? e), "err", 5000); return; }
      } else {
        try { const t = await opts.onSave?.({ doc, smiles }); if (typeof t === "string") { titleEl.textContent = t; saveBtn.textContent = "Save"; } } catch { return; }
        setDirty(false);
        void draft.clear();
        if (!opts.stayOpen) andClose = true;
      }
      if (andClose) close(true);
    }

    async function saveAs() {
      if (editor.isEmpty()) { toast("Nothing drawn yet", "err"); return; }
      const t = await opts.saveAs!(editor.getDoc()).catch((er) => { toast("Could not save: " + (er instanceof Error ? er.message : String(er)), "err", 5000); return null; });
      if (t === null) return;
      titleEl.textContent = t;
      saveBtn.textContent = "Save";
      setDirty(false);
      void draft.clear();
    }

    async function close(force = false): Promise<boolean> {
      if (!force && dirty && !editor.isEmpty() && !(await confirmDlg("Discard unsaved changes?", "Discard", true))) return false;
      document.removeEventListener("keydown", keys, true);
      editor.destroy();
      back.remove();
      document.body.classList.remove("ed-open");
      slot.active = null;
      await draft.close(); // before the desktop app quits
      resolveOpen(true);
      return true;
    }
    const keys = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); e.stopPropagation(); if (document.querySelector(".app-dlg-back")) return; if (e.shiftKey && opts.saveAs) void saveAs(); else void save(false); }
      else if (e.key === "Escape" && !document.querySelector(".app-dlg-back")) {
        // let the editor cancel its own modes first (text editing, popups, selection)
        const t = e.target as HTMLElement;
        if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA") && host.contains(t)) return;
        e.preventDefault(); e.stopPropagation();
        if (!editor.handleEscape()) close();
      }
    };
    document.addEventListener("keydown", keys, true);
    closeBtn.onclick = () => close();
    saveBtn.onclick = () => save(false);
    pngBtn.onclick = async () => {
      if (editor.isEmpty()) return;
      const svg = editor.getSVG({ color: "#000000", background: null });
      download((nameInp?.value || "structure") + ".png", await svgToPngBlob(svg, 4, "#ffffff"));
    };
    const commands = (): EditorCommand[] => [
      { group: "File", label: "Save", hint: "Ctrl+S", run: () => void save(false) },
      ...(opts.saveAs ? [{ group: "File", label: "Save as…", hint: "Ctrl+Shift+S", run: () => void saveAs() }] : []),
      { group: "File", label: "Close the editor", hint: "Esc", run: () => void close() },
      ...editor.commands(),
    ];
    slot.active = { close, commands };
  });
}
