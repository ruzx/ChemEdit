// Storage: a real folder on disk (File System Access API, Chrome/Edge desktop) or IndexedDB inside the browser.
// Both expose the same path-based API ("ELN/EXP-001.md"), so the rest of the app does not care which one is used.

export interface Entry { name: string; path: string; kind: "file" | "dir"; mtime: number; size: number }

export interface ListOpts {
  /** keep only these entries (checked before the slow per-file stat) */
  filter?: (name: string, kind: "file" | "dir") => boolean;
  /** skip size/date (much faster for big folders on phones) */
  noStat?: boolean;
}

export interface Store {
  readonly kind: "folder" | "browser";
  readonly label: string;
  list(dir: string, opts?: ListOpts): Promise<Entry[]>;
  read(path: string): Promise<string>;
  readBlob(path: string): Promise<Blob>;
  write(path: string, data: string | Blob): Promise<void>;
  remove(path: string): Promise<void>;
  mkdir(path: string): Promise<void>;
  exists(path: string): Promise<boolean>;
  stat(path: string): Promise<Entry | null>;
}

export const join = (...p: string[]) => p.filter(Boolean).join("/").replace(/\/+/g, "/").replace(/^\/|\/$/g, "");
export const dirname = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
export const basename = (p: string) => p.slice(p.lastIndexOf("/") + 1);
export const extname = (p: string) => { const b = basename(p); const i = b.lastIndexOf("."); return i > 0 ? b.slice(i + 1).toLowerCase() : ""; };
export const stem = (p: string) => { const b = basename(p); const i = b.lastIndexOf("."); return i > 0 ? b.slice(0, i) : b; };
export const safeName = (s: string) => s.replace(/[\\/:*?"<>|]/g, "-").trim();

// ---------------------------------------------------------------- tiny IndexedDB wrapper
function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open("chemedit-pwa", 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
      if (!db.objectStoreNames.contains("files")) db.createObjectStore("files", { keyPath: "path" });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const db = await idb();
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    const req = fn(s);
    let val: any;
    if (req) req.onsuccess = () => { val = req.result; };
    t.oncomplete = () => res(val);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}
export const kvGet = <T = any>(k: string) => tx<T>("kv", "readonly", (s) => s.get(k) as IDBRequest<T>);
export const kvSet = (k: string, v: any) => tx("kv", "readwrite", (s) => { s.put(v, k); });
/** Names of everything in the key-value store. */
export const kvKeys = () => tx<IDBValidKey[]>("kv", "readonly", (s) => s.getAllKeys() as IDBRequest<IDBValidKey[]>).then((k) => k.map(String));
export const kvDel = (k: string) => tx("kv", "readwrite", (s) => { s.delete(k); });

// ---------------------------------------------------------------- folder store
/** Thrown when the browser wants the user to confirm folder access again (Android asks once per session). */
export class PermissionNeeded extends Error {
  constructor(public folder: string) { super(`Access to the folder “${folder}” needs your OK`); this.name = "PermissionNeeded"; }
}

export class FolderStore implements Store {
  readonly kind = "folder";
  granted = false;
  constructor(readonly root: any /* FileSystemDirectoryHandle */) {}
  get label() { return this.root.name as string; }

  /** Ask for permission lazily: works when called right after a tap (transient user activation). */
  async ensure(interactive = true) {
    if (this.granted) return;
    let p = "granted";
    try { if (this.root.queryPermission) p = await this.root.queryPermission({ mode: "readwrite" }); } catch { /* old browsers */ }
    if (p !== "granted" && interactive) { try { p = await this.root.requestPermission({ mode: "readwrite" }); } catch { /* needs a tap */ } }
    if (p !== "granted") throw new PermissionNeeded(this.label);
    this.granted = true;
  }

  private async dir(path: string, create = false): Promise<any> {
    await this.ensure();
    let d = this.root;
    for (const part of path.split("/").filter(Boolean)) d = await d.getDirectoryHandle(part, { create });
    return d;
  }
  private async fileHandle(path: string, create = false): Promise<any> {
    const d = await this.dir(dirname(path), create);
    return d.getFileHandle(basename(path), { create });
  }
  async list(path: string, opts: ListOpts = {}): Promise<Entry[]> {
    const d = await this.dir(path);
    const raw: Array<[string, any]> = [];
    for await (const pair of d.entries() as AsyncIterable<[string, any]>) {
      if (pair[0].startsWith(".")) continue;
      if (opts.filter && !opts.filter(pair[0], pair[1].kind === "directory" ? "dir" : "file")) continue;
      raw.push(pair);
    }
    const out: Entry[] = new Array(raw.length);
    let i = 0;
    // getFile() per entry is the slow part (very slow on Android), so ask for several at once — or skip it
    await Promise.all(Array.from({ length: Math.min(16, raw.length) }, async () => {
      while (i < raw.length) {
        const k = i++; const [name, hnd] = raw[k];
        if (hnd.kind === "directory") { out[k] = { name, path: join(path, name), kind: "dir", mtime: 0, size: 0 }; continue; }
        let mtime = 0, size = 0;
        if (!opts.noStat) { try { const f = await hnd.getFile(); mtime = f.lastModified; size = f.size; } catch { /* locked */ } }
        out[k] = { name, path: join(path, name), kind: "file", mtime, size };
      }
    }));
    return out;
  }
  async read(path: string) { return (await (await this.fileHandle(path)).getFile()).text(); }
  async readBlob(path: string) { return (await this.fileHandle(path)).getFile(); }
  async write(path: string, data: string | Blob) {
    const fh = await this.fileHandle(path, true);
    const w = await fh.createWritable();
    await w.write(data);
    await w.close();
  }
  async remove(path: string) {
    const d = await this.dir(dirname(path));
    await d.removeEntry(basename(path), { recursive: true });
  }
  async mkdir(path: string) { await this.dir(path, true); }
  async exists(path: string) { return !!(await this.stat(path)); }
  async stat(path: string): Promise<Entry | null> {
    if (!path) return { name: this.label, path: "", kind: "dir", mtime: 0, size: 0 };
    try {
      const d = await this.dir(dirname(path));
      try { const f = await (await d.getFileHandle(basename(path))).getFile(); return { name: basename(path), path, kind: "file", mtime: f.lastModified, size: f.size }; }
      catch { await d.getDirectoryHandle(basename(path)); return { name: basename(path), path, kind: "dir", mtime: 0, size: 0 }; }
    } catch { return null; }
  }
}

// ---------------------------------------------------------------- desktop app (Tauri) store
/** The desktop app's bridge to Rust (window.__TAURI__ when running inside ChemEdit desktop). */
interface TauriCore { invoke<T>(cmd: string, args?: unknown, opts?: { headers?: Record<string, string> }): Promise<T> }
export const tauri = (): TauriCore | null => (window as unknown as { __TAURI__?: { core: TauriCore } }).__TAURI__?.core ?? null;
export const isDesktop = () => !!tauri();

/**
 * A real folder, read and written by the desktop app's Rust side (works the same on Windows, macOS and Linux,
 * never asks for permission again). It is a FolderStore so the rest of the app treats it like a picked folder.
 */
export class DesktopStore extends FolderStore {
  constructor(readonly dirPath: string) { super({ name: dirPath.split(/[\\/]/).filter(Boolean).pop() ?? dirPath }); this.granted = true; }
  private get core() { const c = tauri(); if (!c) throw new Error("not running in the desktop app"); return c; }
  async ensure() { /* the desktop app always has access */ }
  async list(path: string, opts: ListOpts = {}): Promise<Entry[]> {
    const rows = await this.core.invoke<Array<{ name: string; dir: boolean; mtime: number; size: number }>>("fs_list", { root: this.dirPath, rel: path, stat: !opts.noStat });
    return rows.filter((r) => !r.name.startsWith(".") && (!opts.filter || opts.filter(r.name, r.dir ? "dir" : "file")))
      .map((r) => ({ name: r.name, path: join(path, r.name), kind: r.dir ? "dir" as const : "file" as const, mtime: r.mtime, size: r.size }));
  }
  private async bytes(path: string): Promise<Uint8Array> {
    const v = await this.core.invoke<ArrayBuffer | number[]>("fs_read", { root: this.dirPath, rel: path });
    return v instanceof ArrayBuffer ? new Uint8Array(v) : new Uint8Array(v);
  }
  async read(path: string) { return new TextDecoder().decode(await this.bytes(path)); }
  async readBlob(path: string) { return new Blob([(await this.bytes(path)).slice().buffer as ArrayBuffer]); }
  async write(path: string, data: string | Blob) {
    const body = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(await data.arrayBuffer());
    await this.core.invoke("fs_write", body, { headers: { root: encodeURIComponent(this.dirPath), rel: encodeURIComponent(path) } });
  }
  async remove(path: string) { await this.core.invoke("fs_remove", { root: this.dirPath, rel: path }); }
  /** Open with the system's program for this file type (desktop app only). */
  async openExternal(path: string) { await this.core.invoke("fs_open", { root: this.dirPath, rel: path }); }
  async mkdir(path: string) { await this.core.invoke("fs_mkdir", { root: this.dirPath, rel: path }); }
  async stat(path: string): Promise<Entry | null> {
    const r = await this.core.invoke<{ name: string; dir: boolean; mtime: number; size: number } | null>("fs_stat", { root: this.dirPath, rel: path });
    return r ? { name: path ? basename(path) : this.label, path, kind: r.dir ? "dir" : "file", mtime: r.mtime, size: r.size } : null;
  }
}

// ---------------------------------------------------------------- browser (IndexedDB) store
interface FileRec { path: string; kind: "file" | "dir"; data?: string | Blob; mtime: number }
export class BrowserStore implements Store {
  readonly kind = "browser";
  readonly label = "This browser";
  private all(): Promise<FileRec[]> { return tx<FileRec[]>("files", "readonly", (s) => s.getAll() as IDBRequest<FileRec[]>); }
  private get(path: string): Promise<FileRec | undefined> { return tx<FileRec | undefined>("files", "readonly", (s) => s.get(path) as IDBRequest<FileRec | undefined>); }
  async list(dir: string, opts: ListOpts = {}): Promise<Entry[]> {
    const pre = dir ? dir + "/" : "";
    const seen = new Map<string, Entry>();
    for (const r of await this.all()) {
      if (!r.path.startsWith(pre) || r.path === dir) continue;
      const rest = r.path.slice(pre.length);
      const i = rest.indexOf("/");
      if (i >= 0) { const n = rest.slice(0, i); if (!seen.has(n)) seen.set(n, { name: n, path: pre + n, kind: "dir", mtime: 0, size: 0 }); }
      else if (!seen.has(rest)) {
        const size = r.data instanceof Blob ? r.data.size : (r.data?.length ?? 0);
        seen.set(rest, { name: rest, path: r.path, kind: r.kind, mtime: r.mtime, size });
      }
    }
    const all = [...seen.values()];
    return opts.filter ? all.filter((e) => opts.filter!(e.name, e.kind)) : all;
  }
  async read(path: string) {
    const r = await this.get(path);
    if (!r || r.kind !== "file") throw new Error("File not found: " + path);
    return typeof r.data === "string" ? r.data : await (r.data as Blob).text();
  }
  async readBlob(path: string) {
    const r = await this.get(path);
    if (!r || r.kind !== "file") throw new Error("File not found: " + path);
    return r.data instanceof Blob ? r.data : new Blob([r.data ?? ""]);
  }
  async write(path: string, data: string | Blob) {
    await tx("files", "readwrite", (s) => { s.put({ path, kind: "file", data, mtime: Date.now() } as FileRec); });
  }
  async remove(path: string) {
    const all = await this.all();
    await tx("files", "readwrite", (s) => { for (const r of all) if (r.path === path || r.path.startsWith(path + "/")) s.delete(r.path); });
  }
  async mkdir(path: string) {
    if (!(await this.get(path))) await tx("files", "readwrite", (s) => { s.put({ path, kind: "dir", mtime: Date.now() } as FileRec); });
  }
  async exists(path: string) { return !!(await this.stat(path)); }
  async stat(path: string): Promise<Entry | null> {
    if (!path) return { name: this.label, path: "", kind: "dir", mtime: 0, size: 0 };
    const r = await this.get(path);
    if (r) return { name: basename(path), path, kind: r.kind, mtime: r.mtime, size: r.data instanceof Blob ? r.data.size : (r.data?.length ?? 0) };
    const all = await this.all();
    return all.some((x) => x.path.startsWith(path + "/")) ? { name: basename(path), path, kind: "dir", mtime: 0, size: 0 } : null;
  }
  /** Everything as one JSON backup (blobs as data URLs). */
  async exportBackup(): Promise<string> {
    const out: any[] = [];
    for (const r of await this.all()) {
      let data: any = r.data;
      if (data instanceof Blob) data = { blob: await blobToDataUrl(data) };
      out.push({ path: r.path, kind: r.kind, mtime: r.mtime, data });
    }
    return JSON.stringify({ app: "chemedit-pwa", version: 1, files: out });
  }
}

export function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
}
export async function dataUrlToBlob(u: string): Promise<Blob> { return (await fetch(u)).blob(); }

/** Copy every file of one store into another (backup restore, browser → folder migration). */
export async function copyAll(from: Store, to: Store, dir = "", onFile?: (p: string) => void) {
  for (const e of await from.list(dir)) {
    if (e.kind === "dir") { await to.mkdir(e.path); await copyAll(from, to, e.path, onFile); }
    else { await to.write(e.path, await from.readBlob(e.path)); onFile?.(e.path); }
  }
}

export async function importBackup(to: Store, json: string): Promise<number> {
  const j = JSON.parse(json);
  if (j?.app !== "chemedit-pwa" || !Array.isArray(j.files)) throw new Error("Not a ChemEdit backup file");
  let n = 0;
  for (const f of j.files) {
    if (f.kind === "dir") { await to.mkdir(f.path); continue; }
    const data = f.data && typeof f.data === "object" && f.data.blob ? await dataUrlToBlob(f.data.blob) : String(f.data ?? "");
    await to.write(f.path, data); n++;
  }
  return n;
}

// ---------------------------------------------------------------- choosing / restoring the store
export const fsAccessSupported = () => isDesktop() || typeof (window as any).showDirectoryPicker === "function";

export async function pickFolder(): Promise<FolderStore | null> {
  const core = tauri();
  if (core) {
    const p = await core.invoke<string | null>("pick_folder").catch(() => null);
    if (!p) return null;
    localStorage.setItem("ce.desktopFolder", p);
    localStorage.setItem("ce.storage", "folder");
    return new DesktopStore(p);
  }
  try {
    const hnd = await (window as any).showDirectoryPicker({ id: "chemedit", mode: "readwrite", startIn: "documents" });
    await kvSet("folder", hnd);
    localStorage.setItem("ce.storage", "folder");
    return new FolderStore(hnd);
  } catch { return null; }
}

/** The remembered folder; `needsGesture` means the browser wants the user to click once to re-grant access. */
export async function restoreFolder(): Promise<{ store?: FolderStore; handle?: any; needsGesture?: boolean }> {
  if (isDesktop()) { const p = localStorage.getItem("ce.desktopFolder"); return p ? { store: new DesktopStore(p) } : {}; }
  const hnd = await kvGet<any>("folder").catch(() => undefined);
  if (!hnd) return {};
  const store = new FolderStore(hnd);
  try { await store.ensure(false); return { store, handle: hnd }; }
  catch { return { store, handle: hnd, needsGesture: true }; }
}
export async function regrant(hnd: any): Promise<FolderStore | null> {
  try { return (await hnd.requestPermission({ mode: "readwrite" })) === "granted" ? new FolderStore(hnd) : null; } catch { return null; }
}

// ---------------------------------------------------------------- two-way sync (browser storage <-> a folder)
type SyncRec = { l: number; r: number };
const syncKey = (to: Store) => "sync:" + to.label;

async function walk(s: Store, dir: string, out: Map<string, Entry>, depth = 0) {
  if (depth > 6) return;
  let list: Entry[] = [];
  try { list = await s.list(dir); } catch { return; }
  for (const e of list) {
    if (e.kind === "dir") { if (!/^(node_modules|\.)/.test(e.name)) await walk(s, e.path, out, depth + 1); }
    else out.set(e.path, e);
  }
}
const conflictName = (p: string) => { const d = new Date().toISOString().slice(0, 10); const i = p.lastIndexOf("."); return i > p.lastIndexOf("/") ? `${p.slice(0, i)} (conflict ${d})${p.slice(i)}` : `${p} (conflict ${d})`; };

/** Mirror two stores: new and changed files go both ways, deletions too when the other copy is unchanged.
 *  If a file changed on both sides, the newer one wins and the other is kept as "name (conflict date)". */
export async function syncStores(local: Store, remote: Store, onFile?: (p: string) => void): Promise<{ up: number; down: number; deleted: number; conflicts: number }> {
  const L = new Map<string, Entry>(), R = new Map<string, Entry>();
  await Promise.all([walk(local, "", L), walk(remote, "", R)]);
  const state: Record<string, SyncRec> = (await kvGet<Record<string, SyncRec>>(syncKey(remote)).catch(() => undefined)) ?? {};
  const next: Record<string, SyncRec> = {};
  const res = { up: 0, down: 0, deleted: 0, conflicts: 0 };
  const copy = async (from: Store, to: Store, p: string, dst = p) => { await to.write(dst, await from.readBlob(p)); onFile?.(dst); };
  const mt = async (s: Store, p: string) => (await s.stat(p))?.mtime ?? 0;
  for (const p of new Set([...L.keys(), ...R.keys()])) {
    const l = L.get(p), r = R.get(p), was = state[p];
    try {
      if (l && !r) {
        if (was && was.l === l.mtime) { await local.remove(p); res.deleted++; continue; }   // deleted in the folder
        await copy(local, remote, p); res.up++;
      } else if (r && !l) {
        if (was && was.r === r.mtime) { await remote.remove(p); res.deleted++; continue; }  // deleted in the browser
        await copy(remote, local, p); res.down++;
      } else if (l && r) {
        const lc = !was || was.l !== l.mtime, rc = !was || was.r !== r.mtime;
        if (!was && l.size === r.size) { next[p] = { l: l.mtime, r: r.mtime }; continue; }  // first sync, same file
        if (lc && rc) {
          const [win, lose, loseStore] = l.mtime >= r.mtime ? [local, remote, remote] : [remote, local, local];
          await copy(lose, loseStore, p, conflictName(p)); res.conflicts++;
          await copy(win, lose, p); l.mtime >= r.mtime ? res.up++ : res.down++;
        } else if (lc) { await copy(local, remote, p); res.up++; }
        else if (rc) { await copy(remote, local, p); res.down++; }
      }
      next[p] = { l: await mt(local, p), r: await mt(remote, p) };
    } catch (e) { console.warn("sync", p, e); }
  }
  await kvSet(syncKey(remote), next);
  return res;
}
