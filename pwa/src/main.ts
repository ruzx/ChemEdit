// ChemEdit PWA — app shell: storage set-up, navigation, settings, install, offline service worker.
import "./style";
import { h, toast, settings, saveSettings, applyTheme, confirmDlg, download, pickFiles, closeMenu } from "./ui";
import { app } from "./state";
import { initDesktop, offerRecovery, openDialog, newDrawing, openPath, recentFiles } from "./desktop";
import { VERSION, REPO, watchErrors, reportProblem, checkRelease, openLink } from "./report";
import { openPalette, type Command } from "./palette";
import { DiskSource, type DiskApi } from "./spec/source";
import { tauri, isDesktop, BrowserStore, FolderStore, fsAccessSupported, pickFolder, restoreFolder, regrant, importBackup, copyAll, kvDel, kvGet, kvSet, syncStores, join, basename, type Store } from "./store";
import { cachedExperiments, listExperiments, loadExperiment, saveExperiment, insertIntoSection, mediaDirFor, moveExperimentsToFolders } from "./elnfile";
import { docToMolfile, parseAny } from "../../src/chem/index";
import { prompt, dialog, popupMenu, resolveName } from "./ui";
import { libraryView, SPEC_EXT } from "./library";
import { elnListView, experimentView, createExperiment } from "./elnview";
import { SAVE_FORMATS, docFromFile, serializeForExt, isStructFile } from "./structfile";
import { editorOpen, openEditor, closeEditor, editorCommands } from "./editorview";
import { dashboardView } from "./dashview";

watchErrors();
const main = h("main", { class: "app-main" });
const nav = h("nav", { class: "app-nav" });
/** right-hand context pane (structure, shelf, route neighbours); opened with the button at the top right */
const ctxPane = h("aside", { class: "app-ctx", hidden: "" });
const ctxOn = () => localStorage.getItem("ce.context") === "1";
let installEvt: any = null;

// line icons (emoji render differently on every platform)
const NAV_ICON: Record<string, string> = {
  dashboard: `<rect x="3.5" y="3.5" width="7" height="9" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="5" rx="1.5"/><rect x="13.5" y="11.5" width="7" height="9" rx="1.5"/><rect x="3.5" y="15.5" width="7" height="5" rx="1.5"/>`,
  routes: `<circle cx="5.5" cy="18.5" r="2"/><circle cx="18.5" cy="5.5" r="2"/><circle cx="18.5" cy="18.5" r="2"/><path d="M7.5 18.5h9M7 17l10-10M18.5 7.5v9"/>`,
  lab: `<path d="M3.5 8 12 3.5 20.5 8v8L12 20.5 3.5 16z"/><path d="M3.5 8 12 12.5 20.5 8M12 12.5v8"/>`,
  tools: `<rect x="5" y="2.8" width="14" height="18.4" rx="2"/><path d="M8 6.5h8v3.5H8z"/><path d="M8.5 13.5h.01M12 13.5h.01M15.5 13.5h.01M8.5 17h.01M12 17h.01M15.5 17h.01" stroke-width="2.4"/>`,
  library: `<path d="M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9z"/><path d="M12.8 6l4 2.3M11.2 18l-4-2.3" opacity=".75"/>`, // cyclohexa-1,4-diene: inner bonds on opposite edges C1=C2 and C4=C5
  spectra: `<path d="M2.5 20.5h19"/><path d="M3 18.5h2.2l1.2-1.4 1.1 1.4h1.6L10.2 5l1.3 13.5h1.2l.9-6 .9 6h1.2l.7-3.2.7 3.2H21"/>`,
  eln: `<path d="M9 3h6M10 3v5.2L4.6 18.4A1.8 1.8 0 0 0 6.2 21h11.6a1.8 1.8 0 0 0 1.6-2.6L14 8.2V3"/><path d="M7.2 15h9.6"/>`,
  settings: `<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>`,
};
function navLink(href: string, icon: string, label: string) {
  const svg = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${NAV_ICON[icon] ?? ""}</svg>`;
  return h("a", { href, class: "nav-link", "data-route": href.split("/")[1] }, h("span", { class: "nav-icon", html: svg }), h("span", { class: "nav-label" }, label));
}

function shell() {
  const brand = h("div", { class: "brand" }, h("img", { src: "icons/icon.svg", alt: "" }), h("span", {}, "ChemEdit"));
  const storeBadge = h("button", { class: "store-badge", title: "Where your files are saved", onclick: () => app.go("#/settings") });
  nav.append(brand,
    navLink("#/dashboard", "dashboard", "Dashboard"),
    navLink("#/library", "library", "Structures"),
    navLink("#/eln", "eln", "Lab notebook"),
    navLink("#/lab", "lab", "Lab"),
    navLink("#/routes", "routes", "Routes"),
    navLink("#/tools", "tools", "Calculators"),
    navLink("#/spectra", "spectra", "Spectra"),
    navLink("#/settings", "settings", "Settings"),
    h("div", { class: "spacer" }),
    h("button", { class: "nav-mini", title: "Find a command, file or experiment (Ctrl+K)", onclick: () => palette() }, h("span", {}, "Search"), h("kbd", {}, "Ctrl K")),
    h("button", { class: "nav-mini", title: "Report a problem or make a suggestion", onclick: () => void reportProblem() }, h("span", {}, "Report a problem")),
    storeBadge);
  (nav as any).__badge = storeBadge;
  document.body.append(nav, main, ctxPane);
}
function updateBadge() {
  const b = (nav as any).__badge as HTMLElement;
  b.innerHTML = app.store.kind === "folder" ? `📁 <span>${app.store.label}</span>` : `💾 <span>In this browser</span>`;
}

// ---------------------------------------------------------------- router
async function route() {
  if (editorOpen()) return;
  closeMenu();
  const hash = location.hash || "#/library";
  const [, top = "library", ...rest] = hash.split("/");
  const sub = decodeURIComponent(rest.join("/"));
  nav.querySelectorAll(".nav-link").forEach((a) => a.classList.toggle("on", (a as HTMLElement).dataset.route === top));
  main.replaceChildren();
  main.scrollTop = 0;
  const view = h("div", { class: "view view-" + top });
  main.append(view);
  try {
    if (top === "library") await libraryView(view, sub);
    else if (top === "eln") { if (sub) await experimentView(view, sub); else await elnListView(view); }
    else if (top === "spectra") await spectraView(view, sub);
    else if (top === "dashboard") await dashboardView(view);
    else if (top === "routes" || top === "tools" || top === "lab" || top === "note") await labsView(top, view, sub);
    else if (top === "settings") settingsView(view);
    else app.go("#/library");
    void updateContext(top, sub, view);
  } catch (e: any) {
    if (e?.name === "PermissionNeeded" || (app.store.kind === "folder" && /NotAllowed|permission/i.test(String(e)))) {
      if (app.store instanceof FolderStore) app.store.granted = false;
      view.replaceChildren(reconnectCard());
      return;
    }
    console.error(e);
    view.append(h("div", { class: "err" }, "Something went wrong: " + (e?.message ?? e)));
  }
}
app.go = (r: string) => { if (location.hash === r) route(); else location.hash = r; };
app.refresh = () => route();
app.sync = () => runSync();
app.report = () => void reportProblem();

// ---------------------------------------------------------------- command search (Ctrl+K)
const baseName = (p: string) => p.split(/[\\/]/).pop() ?? p;
function palette() {
  const go = (label: string, r: string): Command => ({ group: "Go to", label, run: () => app.go(r) });
  const drawing = editorOpen();
  // a page can only be shown once the editor is closed (which asks about unsaved changes)
  const away = (c: Command): Command => (drawing ? { ...c, run: () => void closeEditor().then((ok) => { if (ok) c.run(); }) } : c);
  const cmds: Command[] = [
    ...(drawing ? editorCommands() : []),
    ...(isDesktop() ? [
      { group: "File", label: "New drawing", hint: "Ctrl+N", keywords: "structure draw", run: () => void newDrawing() },
      { group: "File", label: "Open file…", hint: "Ctrl+O", keywords: "cdxml cdx mol word powerpoint excel docx pptx", run: () => void openDialog() },
      ...recentFiles().map((p) => ({ group: "Recent", label: baseName(p), keywords: p, run: () => void openPath(p) })),
    ] : []),
    ...[go("Dashboard", "#/dashboard"), go("Structures", "#/library"), go("Lab notebook", "#/eln"), go("Lab", "#/lab"), go("Routes", "#/routes"), go("Calculators", "#/tools"), go("Spectra", "#/spectra"), go("Settings", "#/settings"),
      { group: "Create", label: "New experiment", keywords: "eln notebook reaction", run: () => void createExperiment({}) },
      { group: "Create", label: "New structure in the library", keywords: "draw molecule", run: () => void openEditor(null, { file: { path: "", dir: "" } }).then(() => route()) },
    ].map(away),
    { group: "Help", label: "Report a problem or suggestion", keywords: "feedback bug issue idea", run: () => void reportProblem() },
    { group: "Help", label: "Check for a newer version", keywords: "update release", run: () => void checkRelease() },
    { group: "Help", label: "User guide", keywords: "manual documentation", run: () => void openLink(REPO + "/blob/main/docs/user-guide.md") },
    ...(isDesktop() ? [
      { group: "Help", label: "Show earlier versions of saved files", keywords: "backup restore undo", run: () => showFolder("backups") },
      { group: "Help", label: "Show the error log", run: () => showFolder("logs") },
    ] : []),
  ];
  openPalette(cmds, paletteFiles().then((l) => l.map(away)));
}
const showFolder = (which: string) => void tauri()!.invoke("open_app_folder", { which }).catch((e) => toast(String(e), "err"));
/** Experiments and library files (three folders deep at most) for the command search. */
async function paletteFiles(): Promise<Command[]> {
  if (!app.store) return [];
  const exps = (await cachedExperiments().catch(() => [])).map((f): Command => ({ group: "Experiment", label: [f.data.code ?? basename(f.path), f.data.title].filter(Boolean).join(" "), run: () => app.go("#/eln/" + encodeURIComponent(f.path)) }));
  const files: Command[] = [];
  const walk = async (dir: string, depth: number): Promise<void> => {
    for (const e of await app.store.list(dir).catch(() => [])) {
      if (files.length >= 2000) return;
      if (e.kind === "dir") { if (depth < 3) await walk(e.path, depth + 1); }
      else if (isStructFile(e.name)) files.push({ group: "Structure", label: e.name, hint: dir, run: () => void app.store.read(e.path).then(async (t) => {
        const doc = docFromFile(t, e.name.split(".").pop() ?? "");
        if (!doc) { toast(e.name + " has no editable structure", "err"); return; }
        await openEditor(doc, { file: { path: e.path, dir } }); route();
      }).catch((er) => toast("Could not open " + e.name + ": " + String(er?.message ?? er), "err")) });
      else if (SPEC_EXT.includes(e.name.toLowerCase().split(".").pop() ?? "")) files.push({ group: "Spectrum", label: e.name, hint: dir, run: () => app.go("#/spectra/" + encodeURIComponent(e.path)) });
    }
  };
  await walk("", 0);
  return [...exps, ...files];
}
document.addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "k") return;
  if (!app.store || document.querySelector(".app-dlg-back, .welcome")) return;
  e.preventDefault(); e.stopPropagation(); palette();
}, true);

/** Shown instead of a page when the browser wants a tap before ChemEdit may open the folder again. */
function reconnectCard() {
  const name = app.store.label;
  return h("div", { class: "reconnect" },
    h("div", { class: "empty-art" }, "📁"),
    h("h3", {}, `Open the folder “${name}”?`),
    h("p", { class: "muted" }, "Your browser asks once per session before ChemEdit may read the folder again (phones ask on every start). Nothing is uploaded — the files stay on this device."),
    h("button", { class: "btn primary big", onclick: async () => {
      try { await (app.store as FolderStore).ensure(true); route(); } catch { toast("Access was not granted", "err"); }
    } }, "Open " + name),
    h("p", { class: "muted small" }, "Tired of the question on a phone? Settings → Storage → keep files in this browser and sync with the folder only when you want."),
  );
}

// ---------------------------------------------------------------- calculators and route map (labs.js, loaded on demand)
let labsMod: any = null;
function loadLabs(): Promise<any> {
  if (labsMod) return Promise.resolve(labsMod);
  return new Promise((res, rej) => {
    const sc = document.createElement("script");
    sc.src = "labs.js?v=" + VERSION;
    sc.onload = () => { labsMod = (window as any).ChemEditLabs; labsMod ? res(labsMod) : rej(new Error("Lab tools did not load")); };
    sc.onerror = () => rej(new Error("Could not load the lab tools (offline before they were cached?)"));
    document.head.append(sc);
  });
}
/** The context pane follows the open experiment or note; on the Lab and route pages it keeps the last one (or the map selection). */
async function updateContext(top: string, sub: string, view: HTMLElement) {
  const eligible = ["eln", "note", "lab", "routes"].includes(top);
  const btn = h("button", { class: "ctx-toggle" + (ctxOn() ? " on" : ""), title: "Context: structure, what is in stock, the route around this experiment", onclick: () => {
    localStorage.setItem("ce.context", ctxOn() ? "0" : "1");
    void updateContext(top, sub, view);
  } }, "◧ Context");
  view.querySelector(".ctx-toggle")?.remove();
  if (eligible) view.prepend(btn);
  const show = eligible && ctxOn();
  btn.classList.toggle("on", show);
  if (show) ctxPane.removeAttribute("hidden"); else ctxPane.setAttribute("hidden", "");
  if (!show) return;
  const path = (top === "eln" || top === "note") && sub ? sub : null;
  const mod = await loadLabs();
  await mod.contextShow(ctxPane, path);
}

async function labsView(page: "routes" | "tools" | "lab" | "note", root: HTMLElement, sub: string) {
  root.append(h("div", { class: "spinner big" }));
  const mod = await loadLabs();
  root.replaceChildren();
  await (page === "routes" ? mod.routesView(root, sub) : page === "lab" ? mod.labPage(root, sub) : page === "note" ? mod.notePage(root, sub) : mod.toolsView(root, sub));
}

// ---------------------------------------------------------------- spectra (loaded on demand)
let spectraMod: any = null;
function loadSpectra(): Promise<any> {
  if (spectraMod) return Promise.resolve(spectraMod);
  return new Promise((res, rej) => {
    const sc = document.createElement("script");
    sc.src = "spectra.js?v=" + VERSION;
    sc.onload = () => { spectraMod = (window as any).ChemEditSpectra; spectraMod ? res(spectraMod) : rej(new Error("Spectra module did not load")); };
    sc.onerror = () => rej(new Error("Could not load the spectra module (offline before it was cached?)"));
    document.head.append(sc);
  });
}
async function spectraView(root: HTMLElement, sub: string) {
  root.append(h("div", { class: "spinner big" }));
  const mod = await loadSpectra();
  root.replaceChildren();
  await mod.mount(root, spectraHost, sub);
}
/** Read-only access to folders on disk (desktop app). */
const diskApi: DiskApi = {
  list: (root, rel) => tauri()!.invoke<Array<{ name: string; dir: boolean }>>("fs_list", { root, rel, stat: false }),
  read: async (root, rel) => { const v = await tauri()!.invoke<ArrayBuffer | number[]>("fs_read", { root, rel }); return new Uint8Array(v as ArrayBuffer); },
};
const spectraHost = {
  store: () => app.store,
  h, toast, prompt, dialog, popupMenu, download, pickFiles,
  // desktop app: the system folder dialog, read from disk (a browser folder picker would ask to "upload" every file)
  pickDiskFolder: isDesktop() ? async () => {
    const core = tauri()!;
    const dir = await core.invoke<string | null>("pick_folder", { title: "Choose the spectrum folder (e.g. a Bruker experiment)" }).catch(() => null);
    if (!dir) return null;
    const m = /^(.*)[\\/]([^\\/]+)[\\/]?$/.exec(dir);
    if (!m) return null;
    return new DiskSource(diskApi, m[1] || m[0].slice(0, 3), m[2]);
  } : undefined,
  disk: isDesktop() ? diskApi : undefined,
  kvGet, kvSet,
  go: (r: string) => app.go(r),
  resolveName,
  toMolfile: (data: string) => { try { return docToMolfile(parseAny(data)); } catch { return null; } },
  drawStructure: async (initial: string | null) => {
    let out: string | null = null;
    await openEditor(initial, { title: "Structure for the spectrum", saveLabel: "Use structure", onSave: ({ doc }) => { out = docToMolfile(doc); } });
    return out;
  },
  listExperiments: async () => {
    let list = await cachedExperiments();
    if (!list.length) list = await listExperiments();
    return list.sort((a, b) => String(b.data.code ?? "").localeCompare(String(a.data.code ?? ""), undefined, { numeric: true }))
      .map((f) => ({ path: f.path, code: String(f.data.code ?? basename(f.path)), title: String(f.data.title ?? "") }));
  },
  addToExperiment: async (path: string, text: string, image: { blob: Blob; name: string } | null) => {
    const f = await loadExperiment(path);
    let add = "- " + text;
    if (image) {
      await app.store.mkdir(mediaDirFor(path));
      await app.store.write(join(mediaDirFor(path), image.name), image.blob);
      add += `\n  ![[${image.name}]]`;
    }
    f.body = insertIntoSection(f.body, /analytical|characteri[sz]ation|analysis/i, "Analytical Data", add);
    await saveExperiment(f);
  },
};

// ---------------------------------------------------------------- settings
function settingsView(root: HTMLElement) {
  const s = settings();
  root.append(h("div", { class: "view-head" }, h("h2", {}, "Settings")));
  const sec = (title: string, ...kids: (Node | string)[]) => h("section", { class: "set-sec" }, h("h3", {}, title), ...kids);
  const row = (label: string, ctl: HTMLElement, help = "") => h("label", { class: "set-row" }, h("div", {}, h("div", { class: "set-label" }, label), help ? h("div", { class: "set-help" }, help) : ""), ctl);

  // storage
  root.append(storageSection(sec));

  // drawing
  const fmt = h("select", { class: "inp" });
  for (const [e, l] of SAVE_FORMATS) fmt.add(new Option(`.${e} — ${l}`, e));
  fmt.value = s.defaultFormat; fmt.onchange = () => saveSettings({ defaultFormat: fmt.value });
  const col = h("input", { type: "checkbox", checked: s.colorAtoms, onchange: () => saveSettings({ colorAtoms: col.checked }) });
  const all = h("input", { type: "checkbox", checked: s.showAllFiles, onchange: () => saveSettings({ showAllFiles: all.checked }) });
  const names = h("input", { type: "checkbox", checked: s.nameLookup, onchange: () => saveSettings({ nameLookup: names.checked }) });
  const theme = h("select", { class: "inp" }, h("option", { value: "auto" }, "Follow system"), h("option", { value: "light" }, "Light"), h("option", { value: "dark" }, "Dark"));
  theme.value = s.theme; theme.onchange = () => saveSettings({ theme: theme.value as any });
  root.append(sec("Structures",
    row("Format for new structures", fmt, "SVG keeps the editable drawing inside the image: it previews in Explorer/Finder, pastes into Word, and still opens for editing here or in Obsidian."),
    row("Colour heteroatoms", col),
    row("Show all files in the library", all, "Also list images, notes and other files, not just structures."),
    row("Look up names online", names, "Name → structure via OPSIN / PubChem when you are online. Everything else works offline."),
    row("Theme", theme)));

  // ELN
  const folder = h("input", { class: "inp", value: s.elnFolder, onchange: () => saveSettings({ elnFolder: folder.value.trim() || "ELN" }) });
  const prefix = h("input", { class: "inp", value: s.codePrefix, onchange: () => saveSettings({ codePrefix: prefix.value.trim() || "EXP" }) });
  const user = h("input", { class: "inp", value: s.userName, placeholder: "e.g. R. Sitdikov", onchange: () => saveSettings({ userName: user.value.trim() }) });
  const subs = h("input", { type: "checkbox", checked: s.elnSubfolders, onchange: () => saveSettings({ elnSubfolders: subs.checked }) });
  const allMd = h("input", { type: "checkbox", checked: s.elnAllNotes, onchange: () => saveSettings({ elnAllNotes: allMd.checked }) });
  const inboxDir = h("input", { class: "inp", value: s.inboxFolder, onchange: () => saveSettings({ inboxFolder: inboxDir.value.trim().replace(/^\/|\/$/g, "") }) });
  const inboxAuto = h("input", { type: "checkbox", checked: s.inboxAuto, onchange: () => saveSettings({ inboxAuto: inboxAuto.checked }) });
  const fnotes = h("input", { type: "checkbox", checked: s.elnFolderNotes, onchange: () => saveSettings({ elnFolderNotes: fnotes.checked }) });
  const moveBtn = h("button", { class: "btn small" }, "Move existing experiments into folders…");
  moveBtn.onclick = async () => {
    if (!(await confirmDlg("Each experiment note EXP-001.md becomes EXP-001/EXP-001.md, and the photos and files it links move with it. Links keep working in ChemEdit and Obsidian. Experiments already in a folder are left alone.", "Move"))) return;
    moveBtn.disabled = true;
    try {
      const r = await moveExperimentsToFolders((d, t) => { moveBtn.textContent = `Moving… ${d}/${t}`; });
      toast(`Moved ${r.moved} experiment${r.moved === 1 ? "" : "s"} and ${r.files} file${r.files === 1 ? "" : "s"}` + (r.skipped.length ? `; ${r.skipped.length} skipped (folder already there)` : ""), "ok", 6000);
    } catch (e: any) { toast("Could not move: " + (e?.message ?? e), "err", 6000); }
    moveBtn.disabled = false; moveBtn.textContent = "Move existing experiments into folders…";
  };
  root.append(sec("Lab notebook",
    row("Experiments folder", folder, "Notes are Markdown with a ```eln block — point Obsidian at the same folder to use them in both."),
    row("Code prefix", prefix, "Experiments are numbered PREFIX-001, PREFIX-002 … Only notes whose file name starts like that are read, so other notes in the folder cost no time."),
    row("Look in sub-folders", subs, "Off (fastest): only the experiments folder itself. On: also project sub-folders, two levels deep."),
    row("One folder per experiment", h("div", { class: "col", style: "align-items:flex-start" }, fnotes, moveBtn), "New experiments become EXP-001/EXP-001.md (a folder note, as in the Folder Notes plugin for Obsidian); their photos, TLC images, spectra and files are kept in that folder. Off: one note each, images in the shared media folder."),
    row("Inbox folder", inboxDir, "Drop photos, spectra (JCAMP-DX), Excel files … here. Any file whose name holds an experiment code, e.g. EXP-012_1H.jdx or IMG EXP-012.jpg, is moved into that experiment and shown in its notes. Point your NMR/HPLC export or phone upload folder here."),
    row("File the inbox automatically", inboxAuto, "When the dashboard opens. Off: use the File now button."),
    row("Read every note", allMd, "Also open .md files with other names to look for an eln block (slow with many notes, especially on phones)."),
    row("Your name", user, "Added as author to new experiments.")));

  // spectra
  const sp = (window as any).ChemEditSpectra?.getSettings?.() ?? JSON.parse(localStorage.getItem("ce.spec") || "{}");
  const setSp = (p: any) => { const cur = JSON.parse(localStorage.getItem("ce.spec") || "{}"); localStorage.setItem("ce.spec", JSON.stringify({ ...cur, ...p })); };
  const field = h("select", { class: "inp" }); for (const f of [60, 80, 300, 400, 500, 600, 700, 800]) field.add(new Option(f + " MHz", String(f)));
  field.value = String(sp.predictField ?? 400); field.onchange = () => setSp({ predictField: +field.value });
  const sens = h("input", { class: "inp", type: "number", min: 3, max: 30, step: 1, value: String(sp.peakSensitivity ?? 8), onchange: () => setSp({ peakSensitivity: Math.max(3, Math.min(30, +sens.value || 8)) }) });
  const paper = h("input", { type: "checkbox", checked: sp.plotStyle === "paper", onchange: () => setSp({ plotStyle: paper.checked ? "paper" : "auto" }) });
  const fid = h("input", { type: "checkbox", checked: !!sp.brukerPreferFid, onchange: () => setSp({ brukerPreferFid: fid.checked }) });
  const rawDirs = h("input", { class: "inp", value: sp.nmrDataFolders ?? "", placeholder: "D:\\NMR; \\\\server\\nmr", onchange: () => setSp({ nmrDataFolders: rawDirs.value.trim() }) });
  root.append(sec("Spectra",
    row("Field for predicted spectra", field, "¹H frequency used when you predict an NMR spectrum from a structure (¹³C uses a quarter of it)."),
    row("Peak picking sensitivity", sens, "Threshold in multiples of the noise level — lower finds more (smaller) peaks."),
    row("White “paper” plots", paper, "Always draw spectra black on white, also in dark mode. Exports are always paper style."),
    isDesktop() ? row("Folders with raw NMR data", rawDirs, "A .mnova file is drawn from the original Bruker data. ChemEdit looks next to the file, at the place recorded in it, and in these folders (separate several with ;). Network folders are only opened when listed here.") : "",
    row("Process Bruker data from the FID", fid, "Off: use TopSpin’s processed spectrum (1r/1i) when present. On: Fourier-transform the raw FID here (LB / zero filling adjustable).")));

  // app
  const appBtns = h("div", { class: "row wrap" });
  if (installEvt) appBtns.append(h("button", { class: "btn primary", onclick: async () => { installEvt.prompt(); await installEvt.userChoice; installEvt = null; route(); } }, "Install as an app"));
  if (isDesktop()) appBtns.append(h("button", { class: "btn", onclick: () => void checkRelease() }, "Check for a newer version"));
  else appBtns.append(h("button", { class: "btn", onclick: async () => {
    const regs = await navigator.serviceWorker?.getRegistrations?.() ?? [];
    for (const r of regs) await r.update();
    toast("Checked for updates — reload to apply", "ok");
  } }, "Check for updates"));
  appBtns.append(h("button", { class: "btn", onclick: () => void reportProblem() }, "Report a problem…"));
  if (isDesktop()) appBtns.append(
    h("button", { class: "btn", title: "Copies of files on disk as they were before ChemEdit first overwrote them (the newest 100)", onclick: () => showFolder("backups") }, "Earlier versions of files"),
    h("button", { class: "btn", onclick: () => showFolder("logs") }, "Error log"));
  const upd = h("input", { type: "checkbox", checked: s.updateCheck, onchange: () => saveSettings({ updateCheck: upd.checked }) });
  const standalone = isDesktop() || matchMedia("(display-mode: standalone)").matches;
  root.append(sec("App",
    h("p", {}, standalone ? "Running as an installed app. " : "", `ChemEdit ${VERSION} · a free educational tool for teaching and learning chemistry · works fully offline once loaded · no account, no server — your files never leave this device (only a name you look up online is sent, to OPSIN or PubChem).`),
    !standalone && !installEvt ? h("p", { class: "muted small" }, "To install: in Chrome/Edge use the install icon in the address bar; on iPhone/iPad use Share → Add to Home Screen; on Android use ⋮ → Install app.") : "",
    isDesktop() ? row("Look for updates once a day", upd, "Asks GitHub which version is the newest. Nothing about you or your files is sent, and nothing is installed without your click.") : "",
    appBtns));
}

// ---------------------------------------------------------------- storage settings
const isPhone = () => /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);

function storageSection(sec: (title: string, ...kids: (Node | string)[]) => HTMLElement) {
  const box = h("div", { class: "store-cards" });
  const cur = app.store;
  const card = (on: boolean, icon: string, title: string, text: string, ...actions: (Node | string)[]) =>
    h("div", { class: "store-card" + (on ? " on" : "") }, h("div", { class: "store-card-head" }, h("span", { class: "store-ic" }, icon), h("b", {}, title), on ? h("span", { class: "pill" }, "in use") : ""), h("p", { class: "muted small" }, text), h("div", { class: "row wrap" }, ...actions));

  const useFolder = async () => {
    const old = app.store;
    const fs = await pickFolder();
    if (!fs) return;
    if (old.kind === "browser" && (await old.list("")).length && await confirmDlg("Copy the files stored in this browser into the new folder?", "Copy files")) {
      let n = 0; await copyAll(old, fs, "", () => n++); toast(`Copied ${n} files`, "ok");
    }
    app.store = fs; updateBadge(); route();
  };
  const useBrowser = async () => {
    const copy = cur.kind === "folder" ? await dialog("Keep files in this browser", h("p", {}, "Copy the files from the folder into the browser now? (The folder is not changed. You can sync both later.)"),
      [{ label: "Cancel", value: null }, { label: "Switch, start empty", value: "no" }, { label: "Copy and switch", value: "yes", primary: true }]) : "no";
    if (!copy) return;
    const bs = new BrowserStore();
    if (copy === "yes") { let n = 0; await copyAll(cur, bs, "", () => n++); toast(`Copied ${n} files`, "ok"); await kvSet("syncFolder", (cur as FolderStore).root); }
    localStorage.setItem("ce.storage", "browser"); app.store = bs; updateBadge(); route();
  };

  const fsOk = fsAccessSupported();
  box.append(card(cur.kind === "folder", "📁", cur.kind === "folder" ? `Folder “${cur.label}”` : "A folder on this device",
    "Ordinary files (.svg, .mol, .md …) that Explorer/Finder, Obsidian or a cloud-sync app can open. " + (isPhone() ? "On phones the browser asks for permission each time the app starts." : "An installed app can be allowed to keep access (“Allow on every visit”)."),
    ...(fsOk ? [h("button", { class: "btn" + (cur.kind === "folder" ? "" : " primary"), onclick: useFolder }, cur.kind === "folder" ? "Choose another folder…" : "Use a folder…")] : [h("span", { class: "muted small" }, "Not available in this browser (use Chrome or Edge).")])));
  const bActions: (Node | string)[] = [];
  if (cur.kind === "folder") bActions.push(h("button", { class: "btn", onclick: useBrowser }, "Keep files in this browser…"));
  else {
    bActions.push(
      h("button", { class: "btn", onclick: async () => download(`chemedit-backup-${new Date().toISOString().slice(0, 10)}.json`, await (app.store as BrowserStore).exportBackup(), "application/json") }, "Download backup"),
      h("button", { class: "btn", onclick: async () => {
        const [f] = await pickFiles(".json,application/json", false); if (!f) return;
        try { const n = await importBackup(app.store, await f.text()); toast(`Restored ${n} files`, "ok"); } catch (e: any) { toast(String(e?.message ?? e), "err"); }
      } }, "Restore backup…"));
  }
  box.append(card(cur.kind === "browser", "💾", "Inside this browser", "Fast and private, works offline, never asks for permission — the best choice on phones. Pair it with a folder below to keep a copy as normal files.", ...bActions));
  const wrap = sec("Storage", box);
  if (cur.kind === "browser" && fsOk && !isDesktop()) wrap.append(syncBlock());
  return wrap;
}

function syncBlock() {
  const blk = h("div", { class: "sync-block" });
  const draw = async () => {
    const hnd = await kvGet<any>("syncFolder").catch(() => undefined);
    const last = localStorage.getItem("ce.lastSync");
    blk.replaceChildren(h("h4", {}, "Sync with a folder"),
      h("p", { class: "muted small" }, "Copies new and changed files both ways between the browser and a folder (e.g. one that OneDrive, Google Drive or Syncthing keeps in step with your computer). The browser asks for the folder only when you tap Sync."));
    const row = h("div", { class: "row wrap" });
    if (hnd) row.append(h("button", { class: "btn primary", onclick: () => runSync(hnd).then(draw) }, `↻ Sync with “${hnd.name}”`),
      h("button", { class: "btn ghost", onclick: async () => { await kvDel("syncFolder"); draw(); } }, "Forget folder"));
    row.append(h("button", { class: "btn", onclick: async () => {
      try { const d = await (window as any).showDirectoryPicker({ id: "chemedit-sync", mode: "readwrite", startIn: "documents" }); await kvSet("syncFolder", d); draw(); } catch { /* cancelled */ }
    } }, hnd ? "Choose another folder…" : "Choose folder…"));
    blk.append(row);
    if (last) blk.append(h("p", { class: "muted small" }, "Last sync: " + new Date(+last).toLocaleString()));
  };
  draw();
  return blk;
}

export async function runSync(hnd?: any) {
  hnd = hnd ?? await kvGet<any>("syncFolder").catch(() => undefined);
  if (!hnd) { app.go("#/settings"); return; }
  const remote = new FolderStore(hnd);
  try { await remote.ensure(true); } catch { toast("Folder access was not granted", "err"); return; }
  const t = h("div", { class: "app-toast app-toast-info sync-toast" }, "Syncing…");
  document.body.append(t);
  try {
    let n = 0;
    const r = await syncStores(app.store, remote, () => { n++; t.textContent = `Syncing… ${n} files`; });
    localStorage.setItem("ce.lastSync", String(Date.now()));
    toast(`Synced: ${r.down} in, ${r.up} out${r.deleted ? `, ${r.deleted} removed` : ""}${r.conflicts ? `, ${r.conflicts} conflict copies` : ""}`, "ok", 4000);
    route();
  } catch (e: any) { toast("Sync failed: " + (e?.message ?? e), "err", 5000); }
  finally { t.remove(); }
}

// ---------------------------------------------------------------- boot / onboarding
function welcome(needs?: { handle: any }): Promise<Store> {
  return new Promise((resolve) => {
    const box = h("div", { class: "welcome" });
    const card = h("div", { class: "welcome-card" },
      h("img", { src: "icons/icon.svg", class: "welcome-logo", alt: "" }),
      h("h1", {}, "ChemEdit"),
      h("p", { class: "lead" }, "Draw chemical structures and practise keeping a lab notebook — a free tool for teaching and learning chemistry. Works offline, on your own device."));
    const choose = async () => { const fs = await pickFolder(); if (fs) done(fs); };
    const done = (s: Store) => { box.remove(); resolve(s); };
    if (needs) {
      card.append(h("p", {}, "ChemEdit needs your permission again to open the folder ", h("b", {}, needs.handle.name), "."),
        h("button", { class: "btn primary big", onclick: async () => { const fs = await regrant(needs.handle); if (fs) done(fs); } }, "Open " + needs.handle.name),
        h("button", { class: "btn ghost", onclick: choose }, "Choose another folder"),
        h("button", { class: "btn ghost", onclick: () => { localStorage.setItem("ce.storage", "browser"); done(new BrowserStore()); } }, "Use browser storage"));
    } else {
      if (fsAccessSupported()) card.append(
        h("button", { class: "btn primary big", onclick: choose }, "📁 Choose a folder for my files"),
        h("p", { class: "muted small" }, isPhone() ? "On phones the browser asks again for the folder every time the app starts — keeping files in the browser (with optional sync) avoids that." : "Recommended: make a folder like Documents\\ChemEdit. Structures and experiments are saved there as normal files."));
      card.append(h("button", { class: "btn" + (fsAccessSupported() ? "" : " primary big"), onclick: () => { localStorage.setItem("ce.storage", "browser"); done(new BrowserStore()); } }, "💾 Keep files in this browser"),
        h("p", { class: "muted small" }, fsAccessSupported() ? "You can switch to a folder later in Settings." : "This browser stores files privately on this device. Use Settings → Download backup to keep a copy."));
    }
    box.append(card);
    document.body.append(box);
  });
}

async function boot(forceReconnect = false) {
  applyTheme();
  // desktop app started with --folder=PATH: use that folder as the library
  const core = tauri();
  const folderArg = core ? await core.invoke<string | null>("startup_folder").catch(() => null) : null;
  if (folderArg) { localStorage.setItem("ce.desktopFolder", folderArg); localStorage.setItem("ce.storage", "folder"); }
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);
  const pref = localStorage.getItem("ce.storage");
  let store: Store | null = null;
  if (pref === "folder" || forceReconnect) {
    const r = await restoreFolder();
    // permission is asked lazily on the first tap (pages show a one-tap "Open folder" card meanwhile)
    if (r.store) store = r.store;
  } else if (pref === "browser") store = new BrowserStore();
  if (!store) store = await welcome();
  app.store = store;
  if (!nav.childElementCount) shell();
  updateBadge();
  if (!location.hash) location.hash = "#/library";
  route();
}

window.addEventListener("hashchange", route);
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; });
window.addEventListener("appinstalled", () => toast("ChemEdit installed — find it in your apps", "ok", 4000));
if ("serviceWorker" in navigator && location.protocol !== "file:" && !isDesktop()) {
  navigator.serviceWorker.register("sw.js").catch(() => { /* offline install unavailable */ });
}
// files opened with the installed app (Windows/macOS "Open with ChemEdit")
const lq = (window as any).launchQueue;
if (lq?.setConsumer) lq.setConsumer(async (params: any) => {
  if (!params.files?.length) return;
  while (!app.store) await new Promise((r) => setTimeout(r, 100));
  for (const fh of params.files) {
    const f = await fh.getFile();
    const ext = (f.name.split(".").pop() ?? "").toLowerCase();
    try {
      const doc = docFromFile(await f.text(), ext);
      if (!doc) { toast(f.name + " has no editable structure", "err"); continue; }
      // edit the file in place: Save writes straight back to the file that was opened
      await openEditor(doc, { title: f.name, saveLabel: "Save " + f.name, onSave: async ({ doc: d }) => {
        try { const w = await fh.createWritable(); await w.write(serializeForExt(d, ext)); await w.close(); toast("Saved " + f.name, "ok"); }
        catch (e: any) { toast("Could not save: " + (e?.message ?? e), "err", 5000); }
      } });
    } catch (e: any) { toast("Could not open " + f.name + ": " + (e?.message ?? e), "err"); }
  }
});

// small API for power users and tests: window.ChemEditPWA.useFolderHandle(await navigator.storage.getDirectory())
(window as any).ChemEditPWA = {
  version: VERSION, app,
  useFolderHandle: (hnd: any) => { document.querySelector(".welcome")?.remove(); kvSet("folder", hnd).catch(() => {}); localStorage.setItem("ce.storage", "folder"); app.store = new FolderStore(hnd); if (!nav.childElementCount) shell(); updateBadge(); route(); },
};
const booted = boot();
// desktop app: files opened from Explorer/Finder open straight away, even before a library folder is chosen
void initDesktop();
void booted.then(() => offerRecovery()).then(() => setTimeout(() => void checkRelease(true), 3000));
