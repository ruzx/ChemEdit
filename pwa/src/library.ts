// Structure library: browse the workspace folder, thumbnails, double-click to edit, import / export.
import { h, toast, prompt, confirmDlg, popupMenu, download, pickFiles, settings, resolveName, structSvg, type MenuItem } from "./ui";
import { app } from "./state";
import { join, dirname, basename, extname, stem, safeName, isDesktop, type Entry } from "./store";
import { isStructFile, docFromFile, serializeForExt, SAVE_FORMATS } from "./structfile";
import { OFFICE_EXT } from "../../src/chem/office";
import { isOffice, pickFromOffice } from "./officeview";
import { openEditor } from "./editorview";
import { openDialog, newDrawing, openPath, recentFiles, clearRecent } from "./desktop";
import { addSyncButton, storageTip } from "./storeui";
import { parseAny, docToSmiles, computeProperties, substructureMatch, looksLikeSmiles } from "../../src/chem/index";
import type { ChemDoc } from "../../src/chem/model";
import { svgToPngBlob } from "../../src/render/png";
import { renderSVG } from "../../src/render/svg";

interface Thumb { svg: string; sub: string; doc: ChemDoc | null }
const thumbs = new Map<string, Thumb>(); // key: path|mtime

async function loadDoc(e: Entry): Promise<ChemDoc | null> {
  const text = await app.store.read(e.path);
  return docFromFile(text, extname(e.name));
}

async function thumbFor(e: Entry): Promise<Thumb> {
  const key = e.path + "|" + e.mtime;
  const c = thumbs.get(key);
  if (c) return c;
  let t: Thumb = { svg: "", sub: "", doc: null };
  try {
    if (e.size > 2_000_000) t.sub = "large file";
    else {
      const doc = await loadDoc(e);
      if (!doc) t.sub = "no ChemEdit data";
      else {
        t.doc = doc;
        t.svg = structSvg(doc, { maxWidth: 220, maxHeight: 150 });
        try { const p = computeProperties(doc, doc.arrows.length ? "products" : "all"); if (p) t.sub = `${p.formulaHtml} · ${p.mw.toFixed(1)}`; } catch { /* */ }
      }
    }
  } catch { t.sub = "unreadable"; }
  thumbs.set(key, t);
  return t;
}

export const SPEC_EXT = ["nmr", "jdx", "dx", "jcamp", "spc", "mnova", "nmredata"];
const isSpecFile = (n: string) => SPEC_EXT.includes(extname(n));

export async function libraryView(root: HTMLElement, dir: string) {
  let filter = "";
  let query: ChemDoc | null = null;
  let entries: Entry[] = [];
  let selected: string | null = null;

  const head = h("div", { class: "view-head" });
  const crumbs = h("div", { class: "crumbs" });
  const search = h("input", { class: "inp search", type: "search", placeholder: "Filter by name…" });
  const qChip = h("div", { class: "qchip hidden" });
  const tools = h("div", { class: "toolbar" });
  const grid = h("div", { class: "grid" });
  const empty = h("div", { class: "empty hidden" });
  head.append(crumbs, h("div", { class: "spacer" }), search);
  root.append(head, tools, qChip, grid, empty);

  const btn = (label: string, title: string, fn: (e: MouseEvent) => void, cls = "btn") => { const b = h("button", { class: cls, title, onclick: fn }, label); tools.append(b); return b; };
  btn("＋ New structure", "Draw a new structure", () => newStructure(), "btn primary");
  if (isDesktop()) btn("Open file…", "Open structure files from anywhere on this computer (Ctrl+O)", (e) => {
    const rec = recentFiles();
    if (!rec.length) { void openDialog(); return; }
    popupMenu(e.currentTarget as HTMLElement, [{ label: "Choose a file…", hint: "Ctrl+O", action: () => void openDialog() }, { label: "New drawing, saved anywhere", hint: "Ctrl+N", action: () => void newDrawing() }, { sep: true },
      ...rec.map((p) => ({ label: p.split(/[\\/]/).pop(), hint: p.length > 60 ? "…" + p.slice(-58) : p, action: () => void openPath(p) })), { sep: true }, { label: "Clear this list", action: clearRecent }]);
  });
  btn("From SMILES / name", "Create from a SMILES string or a name", () => fromText());
  btn("New folder", "Create a sub-folder", () => newFolder());
  btn("Import files", "Copy structure files into this folder, or take ChemDraw drawings out of a Word, PowerPoint or Excel file", () => importFiles());
  btn("Substructure search", "Draw a query; only matching structures stay", () => subSearch());
  btn("⟳", "Refresh", () => load(), "btn ghost");
  addSyncButton(tools);
  const tip = storageTip(); if (tip) head.after(tip);

  // breadcrumbs
  const parts = dir.split("/").filter(Boolean);
  const crumb = (label: string, p: string) => h("a", { href: "#/library/" + encodeURIComponent(p), class: "crumb" }, label);
  crumbs.append(crumb("📁 " + app.store.label, ""));
  parts.forEach((part, i) => crumbs.append(h("span", { class: "crumb-sep" }, "›"), crumb(part, parts.slice(0, i + 1).join("/"))));

  search.addEventListener("input", () => { filter = search.value.toLowerCase(); draw(); });

  // drag & drop import
  root.addEventListener("dragover", (e) => { e.preventDefault(); root.classList.add("drop"); });
  root.addEventListener("dragleave", (e) => { if (e.target === root) root.classList.remove("drop"); });
  root.addEventListener("drop", async (e) => {
    e.preventDefault(); root.classList.remove("drop");
    const files = [...(e.dataTransfer?.files ?? [])];
    if (files.length) await writeFiles(files);
  });

  async function load() {
    try { entries = await app.store.list(dir); }
    catch (e: any) { grid.replaceChildren(h("div", { class: "err" }, "Could not read this folder: " + (e?.message ?? e))); return; }
    entries.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, undefined, { numeric: true }) : a.kind === "dir" ? -1 : 1));
    draw();
  }

  const io = new IntersectionObserver((list) => {
    for (const it of list) if (it.isIntersecting) { io.unobserve(it.target); fillThumb(it.target as HTMLElement); }
  }, { rootMargin: "200px" });

  async function fillThumb(card: HTMLElement) {
    const e = (card as any).__entry as Entry;
    const t = await thumbFor(e);
    const pic = card.querySelector(".card-pic")!;
    pic.innerHTML = t.svg || `<div class="card-noprev">${t.sub || "no preview"}</div>`;
    const sub = card.querySelector(".card-sub")!;
    sub.innerHTML = t.svg ? t.sub : extname(e.name).toUpperCase();
  }

  function draw() {
    grid.replaceChildren();
    const showAll = settings().showAllFiles;
    let shown = entries.filter((e) => e.kind === "dir" || isStructFile(e.name) || isSpecFile(e.name) || showAll);
    if (filter) shown = shown.filter((e) => e.name.toLowerCase().includes(filter));
    if (query) shown = shown.filter((e) => {
      if (e.kind === "dir") return false;
      const t = thumbs.get(e.path + "|" + e.mtime);
      try { return !!t?.doc && substructureMatch(t.doc, query!); } catch { return false; }
    });
    if (dir) {
      const up = h("div", { class: "card folder up", tabindex: 0 }, h("div", { class: "card-pic folder-pic" }, "↰"), h("div", { class: "card-name" }, "Up"));
      up.addEventListener("click", () => app.go("#/library/" + encodeURIComponent(dirname(dir))));
      grid.append(up);
    }
    for (const e of shown) grid.append(card(e));
    const structs = shown.filter((e) => e.kind === "file").length;
    empty.classList.toggle("hidden", shown.length > 0);
    empty.innerHTML = query ? "No structure in this folder contains the query." : filter ? "Nothing matches the filter." :
      `<div class="empty-art">⬡</div><p>This folder has no structures yet.</p><p class="muted">Click <b>＋ New structure</b>, drop .mol / .sdf / .cdxml / .svg files here, or use <b>Import files</b>.</p>`;
    tools.dataset.count = String(structs);
  }

  function card(e: Entry): HTMLElement {
    if (e.kind === "dir") {
      const c = h("div", { class: "card folder", tabindex: 0, title: e.name },
        h("div", { class: "card-pic folder-pic" }, "📁"), h("div", { class: "card-name" }, e.name));
      c.addEventListener("click", () => app.go("#/library/" + encodeURIComponent(e.path)));
      c.addEventListener("contextmenu", (ev) => { ev.preventDefault(); folderMenu(ev, e); });
      return c;
    }
    const isStruct = isStructFile(e.name);
    const isSpec = isSpecFile(e.name);
    const c = h("div", { class: "card" + (selected === e.path ? " sel" : ""), tabindex: 0, title: isStruct ? "Double-click to edit" : isSpec ? "Double-click to open in Spectra" : e.name },
      h("div", { class: "card-pic" }, h("div", { class: "spinner" })),
      h("div", { class: "card-name" }, e.name),
      h("div", { class: "card-sub" }, ""),
      h("button", { class: "card-more", title: "More…", onclick: (ev: MouseEvent) => { ev.stopPropagation(); fileMenu(ev.currentTarget as HTMLElement, e); } }, "⋯"));
    (c as any).__entry = e;
    if (isStruct) io.observe(c);
    else (c.querySelector(".card-pic") as HTMLElement).innerHTML = isSpec ? `<div class="card-noprev spec">∿<br>${extname(e.name).toUpperCase()}</div>` : `<div class="card-noprev">${extname(e.name).toUpperCase() || "file"}</div>`;
    // selection, double-click / double-tap to open
    let lastTap = 0;
    c.addEventListener("click", () => {
      grid.querySelectorAll(".card.sel").forEach((x) => x.classList.remove("sel"));
      c.classList.add("sel"); selected = e.path;
      const now = Date.now();
      if (now - lastTap < 350) { lastTap = 0; if (isStruct) edit(e); else if (isSpec) app.go("#/spectra/" + encodeURIComponent(e.path)); } else lastTap = now;
    });
    c.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && isSpec) app.go("#/spectra/" + encodeURIComponent(e.path)); if (ev.key === "Enter" && isStruct) edit(e); if (ev.key === "Delete") del(e); });
    c.addEventListener("contextmenu", (ev) => { ev.preventDefault(); fileMenu(ev, e); });
    return c;
  }

  async function edit(e: Entry) {
    let doc: ChemDoc | null;
    try { doc = await loadDoc(e); } catch (err: any) { toast("Could not read " + e.name + ": " + (err?.message ?? err), "err", 5000); return; }
    if (!doc) { toast(`${e.name} has no embedded structure (not made with ChemEdit)`, "err", 4000); return; }
    await openEditor(doc, { file: { path: e.path, dir }, onSave: () => { thumbs.clear(); } });
    load();
  }

  async function newStructure(initial: ChemDoc | null = null) {
    await openEditor(initial, { file: { path: "", dir } });
    load();
  }

  async function fromText() {
    const v = await prompt("New structure from SMILES or name", "e.g. CC(=O)Oc1ccccc1C(=O)O or caffeine");
    if (!v) return;
    let doc: ChemDoc | null = null;
    if (looksLikeSmiles(v) || /V2000|V3000/.test(v)) { try { doc = parseAny(v); } catch { /* try name */ } }
    if (!doc) {
      toast("Looking up “" + v + "”…");
      const smi = await resolveName(v);
      if (!smi) { toast(navigator.onLine ? `“${v}” was not found` : "Name lookup needs an internet connection", "err", 4000); return; }
      doc = parseAny(smi);
    }
    newStructure(doc);
  }

  async function newFolder() {
    const n = await prompt("New folder", "Folder name");
    if (!n) return;
    await app.store.mkdir(join(dir, safeName(n)));
    load();
  }

  async function importFiles() {
    const files = await pickFiles(".mol,.mdl,.sdf,.sd,.rxn,.cdxml,.ket,.smi,.smiles,.chemedit,.svg,.txt," + OFFICE_EXT.map((x) => "." + x).join(","));
    if (files.length) await writeFiles(files);
  }
  async function writeFiles(files: File[]) {
    let n = 0;
    for (const f of files) {
      if (isOffice(f.name)) {
        try { await pickFromOffice(new Uint8Array(await f.arrayBuffer()), f.name, dir, async (doc, name) => { await openEditor(doc, { file: { path: "", dir, name } }); }); }
        catch (e) { toast(`Could not open ${f.name}: ${e instanceof Error ? e.message : String(e)}`, "err", 5000); }
        continue;
      }
      let name = safeName(f.name);
      if (await app.store.exists(join(dir, name))) {
        if (!(await confirmDlg(`“${name}” already exists here. Replace it?`, "Replace", true))) continue;
      }
      await app.store.write(join(dir, name), f); n++;
    }
    if (n) toast(`Imported ${n} file${n > 1 ? "s" : ""}`, "ok");
    load();
  }

  async function subSearch() {
    if (query) { query = null; qChip.classList.add("hidden"); draw(); return; }
    await openEditor(null, {
      title: "Draw the substructure to search for", saveLabel: "Search",
      onSave: async ({ doc }) => {
        if (!doc.atoms.length) return;
        query = doc;
        toast("Searching…");
        for (const e of entries) if (e.kind === "file" && isStructFile(e.name)) await thumbFor(e);
        qChip.classList.remove("hidden");
        qChip.innerHTML = "";
        qChip.append(h("span", {}, "Substructure:"), h("span", { class: "qchip-pic", html: structSvg(doc, { maxHeight: 40 }) }),
          h("button", { class: "btn ghost", onclick: () => { query = null; qChip.classList.add("hidden"); draw(); } }, "✕ Clear"));
        draw();
      },
    });
  }

  async function rename(e: Entry) {
    const n = await prompt("Rename", "", e.kind === "dir" ? e.name : stem(e.name));
    if (!n) return;
    const newName = e.kind === "dir" ? safeName(n) : safeName(n) + (extname(e.name) ? "." + extname(e.name) : "");
    const target = join(dir, newName);
    if (target === e.path) return;
    if (await app.store.exists(target)) { toast("A file with that name already exists", "err"); return; }
    if (e.kind === "dir") { toast("Folders can't be renamed here yet — rename it in your file manager", "err", 4000); return; }
    await app.store.write(target, await app.store.readBlob(e.path));
    await app.store.remove(e.path);
    load();
  }

  async function del(e: Entry) {
    if (!(await confirmDlg(`Delete “${e.name}”${e.kind === "dir" ? " and everything in it" : ""}?`, "Delete", true))) return;
    await app.store.remove(e.path);
    toast("Deleted " + e.name);
    load();
  }

  function folderMenu(at: MouseEvent, e: Entry) {
    popupMenu(at, [
      { label: "Open", action: () => app.go("#/library/" + encodeURIComponent(e.path)) },
      { sep: true },
      { label: "Delete folder…", danger: true, action: () => del(e) },
    ]);
  }

  async function fileMenu(at: MouseEvent | HTMLElement, e: Entry) {
    const isStruct = isStructFile(e.name);
    const withDoc = (fn: (d: ChemDoc) => void) => async () => {
      try { const d = await loadDoc(e); if (d) fn(d); else toast("No structure data", "err"); } catch (err: any) { toast(String(err?.message ?? err), "err"); }
    };
    const items: MenuItem[] = [];
    if (isStruct) {
      items.push({ label: "Edit", hint: "double-click", action: () => edit(e) });
      items.push({ label: "Copy SMILES", action: withDoc(async (d) => { await navigator.clipboard.writeText(docToSmiles(d)); toast("SMILES copied", "ok"); }) });
      items.push({ label: "Copy as PNG image", action: withDoc(async (d) => {
        try {
          const blob = await svgToPngBlob(renderSVG(d, { color: "#000000", background: null, colorAtoms: settings().colorAtoms }), 4, "#ffffff");
          await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
          toast("Image copied — paste into Word / PowerPoint", "ok");
        } catch { toast("This browser can't copy images; use Download PNG", "err"); }
      }) });
      items.push({ sep: true });
      items.push({ label: "Download PNG", action: withDoc(async (d) => download(stem(e.name) + ".png", await svgToPngBlob(renderSVG(d, { color: "#000000", background: null, colorAtoms: settings().colorAtoms }), 4, "#ffffff"))) });
      for (const [ext, label] of SAVE_FORMATS) if (ext !== extname(e.name)) {
        items.push({ label: `Save copy as .${ext}`, hint: label, action: withDoc(async (d) => {
          const target = join(dir, stem(e.name) + "." + ext);
          if (await app.store.exists(target) && !(await confirmDlg(`Replace existing ${basename(target)}?`, "Replace", true))) return;
          await app.store.write(target, serializeForExt(d, ext)); toast("Saved " + basename(target), "ok"); load();
        }) });
      }
      items.push({ sep: true });
    }
    items.push({ label: "Download original", action: async () => download(e.name, await app.store.readBlob(e.path)) });
    items.push({ label: "Duplicate", action: async () => {
      let n = 2, target: string;
      do target = join(dir, `${stem(e.name)} ${n++}${extname(e.name) ? "." + extname(e.name) : ""}`); while (await app.store.exists(target));
      await app.store.write(target, await app.store.readBlob(e.path)); load();
    } });
    items.push({ label: "Rename…", action: () => rename(e) });
    items.push({ label: "Delete…", danger: true, action: () => del(e) });
    popupMenu(at, items);
  }

  await load();
}
