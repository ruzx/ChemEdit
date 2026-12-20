// A small stand-in for the parts of the Obsidian API that ChemEdit's lab tools use (calculators, HTE planner,
// synthesis map, lab-book dialogs), so the same tool code runs in the web/desktop app.
// The app's build points the module name "obsidian" here (see pwa/build.mjs). Written for ChemEdit; no Obsidian code.
import { parseYaml as yamlParse, stringifyYaml as yamlStringify } from "./yaml";
import { toast, popupMenu, type MenuItem as AppMenuItem } from "./ui";

// ------------------------------------------------------------------ DOM helpers (Obsidian adds these to every element)
type DomInfo = { cls?: string | string[]; text?: string | DocumentFragment; attr?: Record<string, string | number | boolean | null>; title?: string; parent?: Node; value?: string; type?: string; prepend?: boolean; placeholder?: string; href?: string };

function applyInfo(el: HTMLElement, o?: DomInfo | string) {
  if (!o) return;
  if (typeof o === "string") { addCls(el, o); return; }
  if (o.cls) addCls(el, o.cls);
  if (o.text !== undefined) { if (typeof o.text === "string") el.textContent = o.text; else el.append(o.text); }
  if (o.attr) for (const [k, v] of Object.entries(o.attr)) { if (v === null || v === false) continue; el.setAttribute(k, v === true ? "" : String(v)); }
  if (o.title) el.title = o.title;
  if (o.value !== undefined) (el as HTMLInputElement).value = o.value;
  if (o.type) el.setAttribute("type", o.type);
  if (o.placeholder) el.setAttribute("placeholder", o.placeholder);
  if (o.href) el.setAttribute("href", o.href);
}
function addCls(el: Element, c: string | string[]) { for (const x of (Array.isArray(c) ? c : c.split(/\s+/))) if (x) el.classList.add(x); }

function createElIn<K extends keyof HTMLElementTagNameMap>(parent: Node | null, tag: K, o?: DomInfo | string, cb?: (el: HTMLElementTagNameMap[K]) => void): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  applyInfo(el, o);
  const p = (typeof o === "object" && o?.parent) || parent;
  if (p) { if (typeof o === "object" && o?.prepend) p.insertBefore(el, p.firstChild); else p.appendChild(el); }
  cb?.(el);
  return el;
}

function installDomHelpers() {
  const N = Node.prototype as any, E = Element.prototype as any, H = HTMLElement.prototype as any;
  if (N.createEl) return;
  N.createEl = function (tag: any, o?: any, cb?: any) { return createElIn(this, tag, o, cb); };
  N.createDiv = function (o?: any, cb?: any) { return createElIn(this, "div", o, cb); };
  N.createSpan = function (o?: any, cb?: any) { return createElIn(this, "span", o, cb); };
  N.createSvg = function (tag: string, o?: any, cb?: any) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    if (o?.cls) addCls(el, o.cls);
    if (o?.attr) for (const [k, v] of Object.entries(o.attr)) el.setAttribute(k, String(v));
    this.appendChild(el); cb?.(el); return el;
  };
  N.empty = function () { while (this.firstChild) this.removeChild(this.firstChild); };
  N.detach = function () { this.parentNode?.removeChild(this); };
  N.appendText = function (t: string) { this.appendChild(document.createTextNode(t)); };
  N.setText = function (t: string | DocumentFragment) { this.textContent = ""; if (typeof t === "string") this.textContent = t; else this.appendChild(t); };
  N.instanceOf = function (T: any) { return this instanceof T; };
  Object.defineProperty(N, "doc", { configurable: true, get() { return this.ownerDocument ?? document; } });
  Object.defineProperty(N, "win", { configurable: true, get() { return (this.ownerDocument ?? document).defaultView ?? window; } });
  E.addClass = function (...c: string[]) { for (const x of c) addCls(this, x); };
  E.addClasses = function (c: string[]) { for (const x of c) addCls(this, x); };
  E.removeClass = function (...c: string[]) { for (const x of c) this.classList.remove(x); };
  E.removeClasses = function (c: string[]) { for (const x of c) this.classList.remove(x); };
  E.toggleClass = function (c: string | string[], v: boolean) { for (const x of (Array.isArray(c) ? c : [c])) this.classList.toggle(x, v); };
  E.hasClass = function (c: string) { return this.classList.contains(c); };
  E.setAttr = function (k: string, v: any) { if (v === null || v === undefined) this.removeAttribute(k); else this.setAttribute(k, String(v)); };
  E.setAttrs = function (o: Record<string, any>) { for (const [k, v] of Object.entries(o)) E.setAttr.call(this, k, v); };
  E.getAttr = function (k: string) { return this.getAttribute(k); };
  E.find = function (s: string) { return this.querySelector(s); };
  E.findAll = function (s: string) { return Array.from(this.querySelectorAll(s)); };
  H.setCssStyles = function (o: Record<string, string>) { Object.assign(this.style, o); };
  H.setCssProps = function (o: Record<string, string>) { for (const [k, v] of Object.entries(o)) this.style.setProperty(k, v); };
  H.show = function () { this.style.display = ""; };
  H.hide = function () { this.style.display = "none"; };
  H.toggle = function (v: boolean) { this.style.display = v ? "" : "none"; };
  H.isShown = function () { return this.style.display !== "none"; };
  H.onClickEvent = function (cb: (e: MouseEvent) => void) { this.addEventListener("click", cb); };
  const g = globalThis as any;
  g.createEl ??= (tag: any, o?: any, cb?: any) => createElIn(null, tag, o, cb);
  g.createDiv ??= (o?: any, cb?: any) => createElIn(null, "div", o, cb);
  g.createSpan ??= (o?: any, cb?: any) => createElIn(null, "span", o, cb);
  g.createFragment ??= (cb?: (f: DocumentFragment) => void) => { const f = document.createDocumentFragment(); cb?.(f); return f; };
  g.activeDocument ??= document;
  g.activeWindow ??= window;
  g.sleep ??= (ms: number) => new Promise((r) => setTimeout(r, ms));
}
installDomHelpers();

// ------------------------------------------------------------------ icons (own drawings, 24×24, stroke = currentColor)
const P: Record<string, string> = {
  copy: `<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>`,
  "more-vertical": `<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>`,
  x: `<path d="M6 6l12 12M18 6L6 18"/>`,
  "trash-2": `<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>`,
  "refresh-cw": `<path d="M20 11a8 8 0 0 0-14-5l-2 2M4 4v4h4M4 13a8 8 0 0 0 14 5l2-2M20 20v-4h-4"/>`,
  "arrow-right": `<path d="M4 12h15M13 6l6 6-6 6"/>`,
  "grid-3x3": `<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>`,
  layers: `<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>`,
  "layout-template": `<rect x="3" y="3" width="18" height="6" rx="1"/><rect x="3" y="12" width="8" height="9" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/>`,
  "list-tree": `<path d="M4 5h6M8 12h8M8 19h8M4 5v14M4 12h4M4 19h4"/>`,
  route: `<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7"/>`,
  sparkles: `<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.7 1.6 1.6.7-1.6.7L19 21l-.7-1.7-1.6-.6 1.6-.7z"/>`,
  activity: `<path d="M3 12h4l3-8 4 16 3-8h4"/>`,
  beaker: `<path d="M5 3h14M7 3v15a3 3 0 0 0 3 3h4a3 3 0 0 0 3-3V3M7 12h10"/>`,
  "columns-3": `<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18"/>`,
  dna: `<path d="M7 3c0 6 10 6 10 12s-10 6-10 6M17 3c0 6-10 6-10 12M9 6h6M8 18h8"/>`,
  droplets: `<path d="M8 3l4 6a5 5 0 1 1-8 0z"/><path d="M17 9l3 4a3.5 3.5 0 1 1-6 0z"/>`,
  "flask-conical": `<path d="M9 3h6M10 3v6L4 19a1.5 1.5 0 0 0 1.3 2h13.4a1.5 1.5 0 0 0 1.3-2L14 9V3M7 15h10"/>`,
  "flask-round": `<path d="M10 3h4M10 3v6.3a7 7 0 1 0 4 0V3"/><path d="M6 15h12"/>`,
  gauge: `<path d="M4 18a9 9 0 1 1 16 0"/><path d="M12 14l4-5"/>`,
  leaf: `<path d="M5 20c0-9 6-15 15-15 0 9-6 15-15 15zM5 20l8-8"/>`,
  "line-chart": `<path d="M3 3v18h18"/><path d="M7 15l4-5 3 3 5-6"/>`,
  link: `<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>`,
  "link-2": `<path d="M9 17H7a5 5 0 0 1 0-10h2M15 7h2a5 5 0 0 1 0 10h-2M8 12h8"/>`,
  "list-checks": `<path d="M3 6l2 2 3-3M3 13l2 2 3-3M11 6h10M11 13h10M11 19h10"/>`,
  "pie-chart": `<path d="M12 3a9 9 0 1 0 9 9h-9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>`,
  pipette: `<path d="M14 4l6 6M17 7l-9 9-3 1 1-3 9-9M4 20l2-2"/>`,
  scan: `<path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3M7 12h10"/>`,
  snowflake: `<path d="M12 2v20M3 7l18 10M21 7L3 17M9 4l3 3 3-3M9 20l3-3 3 3"/>`,
  "test-tube": `<path d="M9 3h8M15 3v13a4 4 0 0 1-8 0V3M7 11h8"/>`,
  "trending-up": `<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>`,
  waves: `<path d="M2 8c3-3 5 3 8 0s5 3 8 0 3-1 4-1M2 14c3-3 5 3 8 0s5 3 8 0 3-1 4-1"/>`,
  zap: `<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>`,
  plus: `<path d="M12 5v14M5 12h14"/>`,
  pencil: `<path d="M4 20l1-5L16 4l4 4L9 19z"/>`,
  check: `<path d="M5 12l5 5 9-10"/>`,
  search: `<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>`,
  "external-link": `<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>`,
  download: `<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>`,
  camera: `<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>`,
  image: `<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-5-5-9 8"/>`,
  "chevron-down": `<path d="M6 9l6 6 6-6"/>`,
  "chevron-right": `<path d="M9 6l6 6-6 6"/>`,
  "archive": `<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11h14V8M10 12h4"/>`,
  "badge-check": `<path d="M12 3l2.5 2 3-.5.5 3 2 2.5-2 2.5-.5 3-3-.5-2.5 2-2.5-2-3 .5-.5-3-2-2.5 2-2.5.5-3 3 .5z"/><path d="M9 12l2 2 4-4"/>`,
  "bar-chart-3": `<path d="M3 3v18h18"/><path d="M8 17v-5M13 17V8M18 17v-9"/>`,
  "battery-low": `<rect x="2" y="7" width="17" height="10" rx="2"/><path d="M22 11v2M6 11v2"/>`,
  "calculator": `<rect x="5" y="2.8" width="14" height="18.4" rx="2"/><path d="M8 6.5h8v3.5H8z"/><path d="M8.5 14h.01M12 14h.01M15.5 14h.01M8.5 17.5h.01M12 17.5h.01M15.5 17.5h.01"/>`,
  "calendar-check": `<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M9 15l2 2 4-4"/>`,
  "calendar-plus": `<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M12 13v5M9.5 15.5h5"/>`,
  "check-circle": `<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>`,
  "check-circle-2": `<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>`,
  "file-text": `<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>`,
  "file-up": `<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4M12 17v-6M9.5 13.5 12 11l2.5 2.5"/>`,
  "folder-open": `<path d="M3 7a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v1H7l-3 9H3z"/><path d="M4 19l3-9h15l-3 9z"/>`,
  "git-fork": `<circle cx="6" cy="5" r="2"/><circle cx="18" cy="5" r="2"/><circle cx="12" cy="19" r="2"/><path d="M6 7v2a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3V7M12 12v5"/>`,
  "hexagon": `<path d="M12 2.8l8 4.6v9.2l-8 4.6-8-4.6V7.4z"/>`,
  "images": `<rect x="6" y="3" width="15" height="13" rx="2"/><path d="M3 7v12a2 2 0 0 0 2 2h12"/><path d="M21 13l-4-4-7 7"/>`,
  "kanban": `<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 7v7M12 7v4M16 7v9"/>`,
  "layout-dashboard": `<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>`,
  "log-in": `<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"/>`,
  "log-out": `<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>`,
  "microscope": `<path d="M6 18h8M3 22h18M14 22a7 7 0 1 0 0-14h-1M9 14h2M9 12a2 2 0 0 1-2-2V6h6v4a2 2 0 0 1-2 2zM12 6V3a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v3"/>`,
  "more-horizontal": `<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>`,
  "package": `<path d="M3.5 8 12 3.5 20.5 8v8L12 20.5 3.5 16z"/><path d="M3.5 8 12 12.5 20.5 8M12 12.5v8"/>`,
  "package-check": `<path d="M3.5 8 12 3.5 20.5 8v5M12 20.5 3.5 16V8M3.5 8 12 12.5 20.5 8M12 12.5v8"/><path d="M15 18l2 2 4-4"/>`,
  "package-plus": `<path d="M3.5 8 12 3.5 20.5 8v5M12 20.5 3.5 16V8M3.5 8 12 12.5 20.5 8M12 12.5v8"/><path d="M18 15v6M15 18h6"/>`,
  "pen-tool": `<path d="M12 19l7-7 3 3-7 7zM18 13l-1.5-7.5L2 2l3.5 14.5L13 18zM2 2l7.6 7.6"/><circle cx="11" cy="11" r="2"/>`,
  "percent": `<path d="M19 5 5 19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>`,
  "send": `<path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/>`,
  "sheet": `<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 9v12M15 9v12"/>`,
  "shopping-cart": `<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.7 12.4a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.6L21 7H6"/>`,
  "sliders-horizontal": `<path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/>`,
  "wrench": `<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/>`,
  "table-2": `<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M12 3v18"/>`,
  "layout-grid": `<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>`,
  "paperclip": `<path d="M21 11l-9 9a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-3-3l8-8"/>`,
  settings: `<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>`,
};
export function setIcon(el: HTMLElement, name: string) {
  const inner = P[name] ?? `<circle cx="12" cy="12" r="3"/>`;
  el.innerHTML = `<svg class="svg-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
}
export function setTooltip(el: HTMLElement, tooltip: string, _o?: unknown) { el.title = tooltip; el.setAttribute("aria-label", tooltip); }

// ------------------------------------------------------------------ small utilities
export const parseYaml = (s: string): any => yamlParse(s);
export const stringifyYaml = (v: unknown): string => { const s = yamlStringify(v as any); return s.endsWith("\n") ? s : s + "\n"; };
export const normalizePath = (p: string) => p.replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\/|\/$/g, "");
export function debounce<T extends (...a: any[]) => any>(fn: T, ms = 0, resetTimer = false) {
  let t: ReturnType<typeof setTimeout> | null = null;
  const d = ((...a: any[]) => { if (t && !resetTimer) return d; if (t) clearTimeout(t); t = setTimeout(() => { t = null; fn(...a); }, ms); return d; }) as any;
  d.cancel = () => { if (t) clearTimeout(t); t = null; return d; };
  d.run = () => { if (t) { clearTimeout(t); t = null; } return fn(); };
  return d as T & { cancel(): any; run(): any };
}
export const Platform = { isMobile: matchMedia?.("(pointer:coarse)").matches ?? false, isDesktop: true, isDesktopApp: true, isMacOS: /Mac/.test(navigator.platform) };

export class Notice {
  constructor(msg: string | DocumentFragment, timeout = 4000) { toast(typeof msg === "string" ? msg : msg.textContent ?? "", "info", timeout || 4000); }
  setMessage(_m: string) { return this; }
  hide() { /* toasts close by themselves */ }
}

// ------------------------------------------------------------------ files (the app gives these to the tools through its own vault)
export class TAbstractFile { vault: any; path = ""; name = ""; parent: any = null; }
export class TFile extends TAbstractFile {
  basename = ""; extension = ""; stat = { mtime: 0, ctime: 0, size: 0 };
  constructor(path = "", mtime = 0) {
    super();
    this.path = path; this.name = path.slice(path.lastIndexOf("/") + 1);
    const i = this.name.lastIndexOf(".");
    this.basename = i > 0 ? this.name.slice(0, i) : this.name; this.extension = i > 0 ? this.name.slice(i + 1) : "";
    this.stat.mtime = mtime;
  }
}
export class TFolder extends TAbstractFile { children: TAbstractFile[] = []; isRoot() { return !this.path; } }

// ------------------------------------------------------------------ components and views
export class Component {
  private cleanups: Array<() => void> = [];
  private kids: Component[] = [];
  load() { this.onload(); for (const k of this.kids) k.load(); }
  onload() {}
  unload() { for (const k of this.kids) k.unload(); this.kids = []; for (const c of this.cleanups.splice(0)) c(); this.onunload(); }
  onunload() {}
  addChild<T extends Component>(c: T): T { this.kids.push(c); c.load(); return c; }
  removeChild<T extends Component>(c: T): T { this.kids = this.kids.filter((k) => k !== c); c.unload(); return c; }
  register(cb: () => any) { this.cleanups.push(cb); }
  registerEvent(_e: unknown) {}
  registerDomEvent(el: EventTarget, type: string, cb: (e: any) => any, opts?: boolean | AddEventListenerOptions) { el.addEventListener(type, cb, opts); this.cleanups.push(() => el.removeEventListener(type, cb, opts)); }
  registerInterval(id: number) { this.cleanups.push(() => clearInterval(id)); return id; }
}
export class MarkdownRenderChild extends Component { constructor(public containerEl: HTMLElement) { super(); } }
export class View extends Component { app: any; containerEl = document.createElement("div"); leaf: any; getViewType() { return ""; } getDisplayText() { return ""; } getIcon() { return ""; } getState() { return {}; } async setState(_s: unknown, _r: unknown) {} }
export class ItemView extends View {
  contentEl: HTMLElement;
  constructor(leaf: any) { super(); this.leaf = leaf; this.contentEl = (this.containerEl as any).createDiv({ cls: "view-content" }); }
  async onOpen() {} async onClose() {}
  addAction(icon: string, title: string, cb: (e: MouseEvent) => any) { const b = (this.containerEl as any).createEl("button", { cls: "clickable-icon", attr: { "aria-label": title, title } }); setIcon(b, icon); b.onclick = cb; return b; }
}
export class FileView extends ItemView { file: TFile | null = null; allowNoFile = false; }
export class TextFileView extends FileView { data = ""; requestSave = () => {}; getViewData() { return this.data; } setViewData(d: string, _c: boolean) { this.data = d; } clear() {} async save() {} }
export class MarkdownView extends TextFileView { editor: any; getMode() { return "preview"; } previewMode = { rerender() {} }; }
export class WorkspaceLeaf { view: any; detach() {} async loadIfDeferred() {} async openFile() {} async setViewState() {} }
export class App { vault: any; workspace: any; metadataCache: any; fileManager: any; }

// ------------------------------------------------------------------ menus
export class MenuItem {
  title = ""; checked: boolean | null = null; cb: ((e: any) => any) | null = null; disabled = false; warning = false;
  setTitle(t: string | DocumentFragment) { this.title = typeof t === "string" ? t : t.textContent ?? ""; return this; }
  setIcon(_i: string) { return this; }
  setChecked(v: boolean | null) { this.checked = v; return this; }
  setDisabled(v: boolean) { this.disabled = v; return this; }
  setWarning(v: boolean) { this.warning = v; return this; }
  setSection(_s: string) { return this; }
  onClick(cb: (e: any) => any) { this.cb = cb; return this; }
}
export class Menu {
  private items: Array<MenuItem | "-"> = [];
  addItem(cb: (i: MenuItem) => any) { const i = new MenuItem(); cb(i); this.items.push(i); return this; }
  addSeparator() { if (this.items.length && this.items[this.items.length - 1] !== "-") this.items.push("-"); return this; }
  private list(): AppMenuItem[] {
    const out: AppMenuItem[] = [];
    for (const i of this.items) {
      if (i === "-") { out.push({ sep: true }); continue; }
      out.push({ label: (i.checked ? "✓ " : "") + i.title, danger: i.warning, disabled: i.disabled, action: () => { void i.cb?.(new MouseEvent("click")); } });
    }
    while (out.length && out[0].sep) out.shift();
    return out;
  }
  showAtMouseEvent(e: MouseEvent) { popupMenu(e, this.list()); return this; }
  showAtPosition(p: { x: number; y: number }) { popupMenu(p, this.list()); return this; }
  hide() { return this; }
}

// ------------------------------------------------------------------ dialogs
export class Modal {
  app: any; scope = { register() { return null; } };
  containerEl: HTMLElement; modalEl: HTMLElement; titleEl: HTMLElement; contentEl: HTMLElement;
  private onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); this.close(); } };
  constructor(app?: any) {
    this.app = app;
    const c = createElIn(null, "div", { cls: "modal-container ol-modal-container" });
    createElIn(c, "div", { cls: "modal-bg" }).addEventListener("click", () => this.close());
    this.modalEl = createElIn(c, "div", { cls: "modal ol-modal" });
    const x = createElIn(this.modalEl, "button", { cls: "modal-close-button", attr: { "aria-label": "Close" } });
    x.textContent = "×"; x.onclick = () => this.close();
    this.titleEl = createElIn(this.modalEl, "div", { cls: "modal-title" });
    this.contentEl = createElIn(this.modalEl, "div", { cls: "modal-content" });
    this.containerEl = c;
  }
  open() { document.body.appendChild(this.containerEl); document.addEventListener("keydown", this.onKey, true); this.onOpen(); }
  close() { if (!this.containerEl.isConnected) return; document.removeEventListener("keydown", this.onKey, true); this.onClose(); this.containerEl.remove(); }
  onOpen() {} onClose() {}
  setTitle(t: string) { this.titleEl.textContent = t; return this; }
  setContent(c: string | DocumentFragment) { (this.contentEl as any).setText(c); return this; }
}

/** Type-to-filter list dialog. */
export class SuggestModal<T> extends Modal {
  inputEl: HTMLInputElement; resultContainerEl: HTMLElement; limit = 200; emptyStateText = "No match";
  constructor(app?: any) {
    super(app);
    this.modalEl.classList.add("ol-suggest");
    this.inputEl = createElIn(this.modalEl, "input", { cls: "prompt-input", attr: { type: "text" } }, undefined);
    this.modalEl.insertBefore(this.inputEl, this.titleEl);
    this.resultContainerEl = createElIn(this.modalEl, "div", { cls: "prompt-results" });
    this.inputEl.addEventListener("input", () => this.refresh());
    this.inputEl.addEventListener("keydown", (e) => { if (e.key === "Enter") { const f = this.resultContainerEl.querySelector<HTMLElement>(".suggestion-item"); f?.click(); } });
  }
  setPlaceholder(s: string) { this.inputEl.placeholder = s; }
  setInstructions(_i: unknown) {}
  getSuggestions(_q: string): T[] | Promise<T[]> { return []; }
  renderSuggestion(v: T, el: HTMLElement) { el.textContent = String(v); }
  onChooseSuggestion(_v: T, _e: MouseEvent | KeyboardEvent) {}
  private async refresh() {
    const list = (await this.getSuggestions(this.inputEl.value)).slice(0, this.limit);
    this.resultContainerEl.replaceChildren();
    if (!list.length) createElIn(this.resultContainerEl, "div", { cls: "suggestion-empty", text: this.emptyStateText });
    for (const v of list) {
      const row = createElIn(this.resultContainerEl, "div", { cls: "suggestion-item" });
      this.renderSuggestion(v, row);
      row.addEventListener("click", (e) => { this.close(); this.onChooseSuggestion(v, e); });
    }
  }
  open() { super.open(); void this.refresh(); setTimeout(() => this.inputEl.focus(), 20); }
}
export class FuzzySuggestModal<T> extends SuggestModal<{ item: T; match: { score: number; matches: number[][] } }> {
  getItems(): T[] { return []; }
  getItemText(v: T): string { return String(v); }
  onChooseItem(_v: T, _e: MouseEvent | KeyboardEvent) {}
  getSuggestions(q: string) {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return this.getItems().filter((v) => { const t = this.getItemText(v).toLowerCase(); return words.every((w) => t.includes(w)); }).map((item) => ({ item, match: { score: 0, matches: [] } }));
  }
  renderSuggestion(v: { item: T }, el: HTMLElement) { el.textContent = this.getItemText(v.item); }
  onChooseSuggestion(v: { item: T }, e: MouseEvent | KeyboardEvent) { this.onChooseItem(v.item, e); }
}

// ------------------------------------------------------------------ settings rows (used inside dialogs)
class ValueComponent<T> { protected cbs: Array<(v: T) => any> = []; onChange(cb: (v: T) => any) { this.cbs.push(cb); return this; } protected fire(v: T) { for (const c of this.cbs) c(v); } }
export class TextComponent extends ValueComponent<string> {
  inputEl: HTMLInputElement;
  constructor(parent: HTMLElement, tag: "input" | "textarea" = "input") { super(); this.inputEl = createElIn(parent, tag as "input", tag === "input" ? { attr: { type: "text" } } : undefined); this.inputEl.addEventListener("input", () => this.fire(this.inputEl.value)); }
  getValue() { return this.inputEl.value; } setValue(v: string) { this.inputEl.value = v ?? ""; return this; }
  setPlaceholder(s: string) { this.inputEl.placeholder = s; return this; } setDisabled(v: boolean) { this.inputEl.disabled = v; return this; }
}
export class TextAreaComponent extends TextComponent { constructor(parent: HTMLElement) { super(parent, "textarea"); } }
export class ToggleComponent extends ValueComponent<boolean> {
  toggleEl: HTMLInputElement;
  constructor(parent: HTMLElement) { super(); this.toggleEl = createElIn(parent, "input", { attr: { type: "checkbox" } }); this.toggleEl.addEventListener("change", () => this.fire(this.toggleEl.checked)); }
  getValue() { return this.toggleEl.checked; } setValue(v: boolean) { this.toggleEl.checked = !!v; return this; } setDisabled(v: boolean) { this.toggleEl.disabled = v; return this; }
}
export class DropdownComponent extends ValueComponent<string> {
  selectEl: HTMLSelectElement;
  constructor(parent: HTMLElement) { super(); this.selectEl = createElIn(parent, "select", { cls: "dropdown" }); this.selectEl.addEventListener("change", () => this.fire(this.selectEl.value)); }
  addOption(v: string, label: string) { createElIn(this.selectEl, "option", { text: label, value: v }); return this; }
  addOptions(o: Record<string, string>) { for (const [k, v] of Object.entries(o)) this.addOption(k, v); return this; }
  getValue() { return this.selectEl.value; } setValue(v: string) { this.selectEl.value = v; return this; } setDisabled(v: boolean) { this.selectEl.disabled = v; return this; }
}
export class ButtonComponent {
  buttonEl: HTMLButtonElement;
  constructor(parent: HTMLElement) { this.buttonEl = createElIn(parent, "button"); }
  setButtonText(t: string) { this.buttonEl.textContent = t; return this; } setIcon(i: string) { setIcon(this.buttonEl, i); return this; }
  setCta() { this.buttonEl.classList.add("mod-cta"); return this; } setWarning() { this.buttonEl.classList.add("mod-warning"); return this; }
  setTooltip(t: string) { this.buttonEl.title = t; return this; } setDisabled(v: boolean) { this.buttonEl.disabled = v; return this; }
  onClick(cb: (e: MouseEvent) => any) { this.buttonEl.addEventListener("click", cb); return this; }
}
export class Setting {
  settingEl: HTMLElement; infoEl: HTMLElement; nameEl: HTMLElement; descEl: HTMLElement; controlEl: HTMLElement;
  constructor(parent: HTMLElement) {
    this.settingEl = createElIn(parent, "div", { cls: "setting-item" });
    this.infoEl = createElIn(this.settingEl, "div", { cls: "setting-item-info" });
    this.nameEl = createElIn(this.infoEl, "div", { cls: "setting-item-name" });
    this.descEl = createElIn(this.infoEl, "div", { cls: "setting-item-description" });
    this.controlEl = createElIn(this.settingEl, "div", { cls: "setting-item-control" });
  }
  setName(n: string | DocumentFragment) { (this.nameEl as any).setText(n); return this; }
  setDesc(d: string | DocumentFragment) { (this.descEl as any).setText(d); return this; }
  setHeading() { this.settingEl.classList.add("setting-item-heading"); return this; }
  setClass(c: string) { this.settingEl.classList.add(c); return this; }
  addText(cb: (c: TextComponent) => any) { cb(new TextComponent(this.controlEl)); return this; }
  addTextArea(cb: (c: TextAreaComponent) => any) { cb(new TextAreaComponent(this.controlEl)); return this; }
  addToggle(cb: (c: ToggleComponent) => any) { cb(new ToggleComponent(this.controlEl)); return this; }
  addDropdown(cb: (c: DropdownComponent) => any) { cb(new DropdownComponent(this.controlEl)); return this; }
  addButton(cb: (c: ButtonComponent) => any) { cb(new ButtonComponent(this.controlEl)); return this; }
  addExtraButton(cb: (c: ButtonComponent) => any) { cb(new ButtonComponent(this.controlEl)); return this; }
}
export class PluginSettingTab { containerEl = document.createElement("div"); constructor(public app: any, _p: unknown) {} display() {} hide() {} }
export class Plugin extends Component { app: any; manifest: any; constructor(app: any, manifest: any) { super(); this.app = app; this.manifest = manifest; } }
