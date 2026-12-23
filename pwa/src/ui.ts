// Small DOM helpers: element builder, toasts, dialogs, popup menus, structure thumbnails.
import { renderSVG, type RenderOptions } from "../../src/render/svg";
import { parseAny } from "../../src/chem/index";
import type { ChemDoc } from "../../src/chem/model";

type Child = Node | string | number | null | undefined | false;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, any> = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "html") el.innerHTML = v;
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k in el && typeof v !== "string") (el as any)[k] = v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of kids) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}

export const esc = (s: string) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

let toastBox: HTMLElement | null = null;
export function toast(msg: string, kind: "info" | "err" | "ok" = "info", ms = 2600) {
  if (!toastBox) { toastBox = h("div", { class: "app-toasts" }); document.body.append(toastBox); }
  const t = h("div", { class: "app-toast app-toast-" + kind }, msg);
  toastBox.append(t);
  setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 300); }, ms);
}

export interface DialogButton { label: string; value: any; primary?: boolean; danger?: boolean }
export function dialog(title: string, body: HTMLElement | string, buttons: DialogButton[] = [{ label: "OK", value: true, primary: true }], opts: { wide?: boolean } = {}): Promise<any> {
  return new Promise((resolve) => {
    const back = h("div", { class: "app-dlg-back" });
    const box = h("div", { class: "app-dlg" + (opts.wide ? " wide" : ""), role: "dialog" });
    const close = (v: any) => { back.remove(); document.removeEventListener("keydown", key, true); resolve(v); };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); close(null); }
      if (e.key === "Enter" && !(e.target instanceof HTMLTextAreaElement)) { const p = buttons.find((b) => b.primary); if (p) { e.preventDefault(); close(p.value); } }
    };
    document.addEventListener("keydown", key, true);
    box.append(h("div", { class: "app-dlg-title" }, title));
    const content = h("div", { class: "app-dlg-body" });
    if (typeof body === "string") content.innerHTML = body; else content.append(body);
    box.append(content);
    const row = h("div", { class: "app-dlg-btns" });
    for (const b of buttons) row.append(h("button", { class: "btn" + (b.primary ? " primary" : "") + (b.danger ? " danger" : ""), onclick: () => close(b.value) }, b.label));
    box.append(row);
    back.append(box);
    back.addEventListener("pointerdown", (e) => { if (e.target === back) close(null); });
    document.body.append(back);
    setTimeout(() => (box.querySelector("input,textarea,select") as HTMLElement | null)?.focus(), 30);
    (box as any).__close = close;
  });
}

export async function prompt(title: string, placeholder = "", initial = "", label = ""): Promise<string | null> {
  const inp = h("input", { type: "text", class: "inp", placeholder, value: initial });
  const body = h("div", {}, label ? h("label", { class: "lbl" }, label) : null, inp);
  setTimeout(() => inp.select(), 40);
  const ok = await dialog(title, body, [{ label: "Cancel", value: false }, { label: "OK", value: true, primary: true }]);
  return ok ? inp.value.trim() : null;
}

export async function confirmDlg(msg: string, okLabel = "OK", danger = false): Promise<boolean> {
  return !!(await dialog("Please confirm", h("p", {}, msg), [{ label: "Cancel", value: false }, { label: okLabel, value: true, primary: !danger, danger }]));
}

export interface MenuItem { label?: string; action?: () => void; danger?: boolean; sep?: boolean; disabled?: boolean; hint?: string }
let openMenu: HTMLElement | null = null;
export function closeMenu() { openMenu?.remove(); openMenu = null; }
export function popupMenu(at: { x: number; y: number } | MouseEvent | HTMLElement, items: MenuItem[]) {
  closeMenu();
  let x: number, y: number;
  if (at instanceof HTMLElement) { const r = at.getBoundingClientRect(); x = r.left; y = r.bottom + 2; }
  else if (at instanceof MouseEvent) { x = at.clientX; y = at.clientY; }
  else ({ x, y } = at);
  const m = h("div", { class: "app-menu" });
  for (const it of items) {
    if (it.sep) { m.append(h("div", { class: "app-menu-sep" })); continue; }
    m.append(h("button", { class: "app-menu-item" + (it.danger ? " danger" : ""), disabled: !!it.disabled, onclick: () => { closeMenu(); it.action?.(); } },
      h("span", {}, it.label ?? ""), it.hint ? h("span", { class: "app-menu-hint" }, it.hint) : null));
  }
  document.body.append(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 4)) + "px";
  m.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 4)) + "px";
  openMenu = m;
  setTimeout(() => document.addEventListener("pointerdown", function off(e) {
    if (openMenu && !openMenu.contains(e.target as Node)) { closeMenu(); document.removeEventListener("pointerdown", off, true); }
  }, true), 0);
}

/** SVG markup for a structure (document or any text format); "" if it cannot be read. */
export function structSvg(src: ChemDoc | string | null | undefined, opts: RenderOptions = {}): string {
  if (!src) return "";
  try {
    const doc = typeof src === "string" ? parseAny(src) : src;
    if (!doc.atoms.length && !doc.arrows.length && !doc.texts.length) return "";
    return renderSVG(doc, { colorAtoms: settings().colorAtoms, padding: 4, ...opts });
  } catch { return ""; }
}

/** Set by the desktop app: saves through the system's dialog. Kept on the page so that every script of it finds it. */
const saver = globalThis as unknown as { __chemeditSaver?: (name: string, data: string | Blob) => Promise<void> };
export function setSaver(fn: (name: string, data: string | Blob) => Promise<void>) { saver.__chemeditSaver = fn; }
export function download(name: string, data: string | Blob, type = "text/plain") {
  if (saver.__chemeditSaver) { void saver.__chemeditSaver(name, data); return; }
  const blob = typeof data === "string" ? new Blob([data], { type }) : data;
  const a = h("a", { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export function pickFiles(accept = "", multiple = true, capture = false): Promise<File[]> {
  return new Promise((resolve) => {
    const inp = h("input", { type: "file", accept, multiple, style: { display: "none" } });
    if (capture) inp.setAttribute("capture", "environment");
    inp.onchange = () => { resolve([...(inp.files ?? [])]); inp.remove(); };
    document.body.append(inp);
    inp.click();
  });
}

export function debounce<T extends (...a: any[]) => void>(fn: T, ms: number): T & { flush: () => void } {
  let t: number | undefined, last: any[] | null = null;
  const d = ((...a: any[]) => { last = a; clearTimeout(t); t = window.setTimeout(() => { t = undefined; const l = last; last = null; if (l) fn(...l); }, ms); }) as any;
  d.flush = () => { if (t !== undefined) { clearTimeout(t); t = undefined; const l = last; last = null; if (l) fn(...l); } };
  return d;
}

// ---------------------------------------------------------------- settings (localStorage)
export interface AppSettings {
  colorAtoms: boolean; defaultFormat: string; elnFolder: string; codePrefix: string; userName: string;
  /** desktop app: look for a newer release once a day */
  updateCheck: boolean;
  nameLookup: boolean; theme: "auto" | "light" | "dark"; showAllFiles: boolean;
  /** ELN: also look in sub-folders of the experiments folder (slower) */
  elnSubfolders: boolean;
  /** ELN: read every .md note, not only files named like PREFIX-001 (slower) */
  elnAllNotes: boolean;
  /** ELN: new experiments get their own folder ELN/EXP-001/EXP-001.md (a "folder note"); photos and files go in it */
  elnFolderNotes: boolean;
  /** saved filter combinations of the experiment list */
  savedViews?: import("../../src/chem/views").SavedView[];
  /** ELN: files dropped here whose name holds an experiment code (EXP-450_1H.jdx) are moved to that experiment */
  inboxFolder: string;
  /** ELN: file the inbox by itself when the dashboard opens */
  inboxAuto: boolean;
}
const DEFAULTS: AppSettings = {
  colorAtoms: true, defaultFormat: "svg", elnFolder: "ELN", codePrefix: "EXP", userName: "",
  updateCheck: true, nameLookup: true, theme: "auto", showAllFiles: false, elnSubfolders: false, elnAllNotes: false, elnFolderNotes: false, inboxFolder: "ELN/Inbox", inboxAuto: true,
};
let cached: AppSettings | null = null;
export function settings(): AppSettings {
  if (!cached) { try { cached = { ...DEFAULTS, ...JSON.parse(localStorage.getItem("ce.settings") || "{}") }; } catch { cached = { ...DEFAULTS }; } }
  return cached!;
}
export function saveSettings(patch: Partial<AppSettings>) {
  cached = { ...settings(), ...patch };
  try { localStorage.setItem("ce.settings", JSON.stringify(cached)); } catch { /* private mode */ }
  applyTheme();
}
export function applyTheme() {
  const t = settings().theme;
  document.documentElement.dataset.theme = t === "auto" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : t;
}

// ---------------------------------------------------------------- name lookup (online, optional)
export async function resolveName(name: string): Promise<string | null> {
  const q = name.trim();
  if (!q || !settings().nameLookup || !navigator.onLine) return null;
  const get = async (url: string) => { try { const r = await fetch(url); return r.ok ? (await r.text()).trim() : ""; } catch { return ""; } };
  const o = await get(`https://opsin.ch.cam.ac.uk/opsin/${encodeURIComponent(q)}.smi`);
  if (o && !/<|error/i.test(o)) return o;
  for (const prop of ["SMILES", "IsomericSMILES", "CanonicalSMILES"]) {
    const t = await get(`https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(q)}/property/${prop}/TXT`);
    if (t && !/<|Status/i.test(t)) return t.split("\n")[0].trim();
  }
  return null;
}
