// File sources for spectra: files picked from the device (single files or a whole Bruker/Varian folder),
// or the app's own storage (folder on disk or browser).
export interface FileSource {
    readonly kind: 'store' | 'local';
    read(path: string): Promise<string>;
    readBinary(path: string): Promise<ArrayBuffer>;
    exists(path: string): Promise<boolean>;
    list(path: string): Promise<{ files: string[]; folders: string[] }>;
    isFolder(path: string): Promise<boolean>;
}

export const normalizePath = (p: string) => p.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\.?\/|\/$/g, '');
export const baseName = (p: string) => p.split('/').filter((s) => s).pop() || p;
export const dirName = (p: string) => { const i = p.lastIndexOf('/'); return i > 0 ? p.substring(0, i) : ''; };
export const extOf = (p: string) => { const b = baseName(p); const i = b.lastIndexOf('.'); return i > 0 ? b.substring(i + 1).toLowerCase() : ''; };
export const joinPath = (a: string, b: string) => normalizePath(a ? `${a}/${b}` : b);

/** Files chosen with <input type=file> (optionally a whole folder via webkitdirectory). */
export class LocalSource implements FileSource {
    readonly kind = 'local' as const;
    private files = new Map<string, File>();
    constructor(list: File[]) {
        for (const f of list) {
            const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
            this.files.set(normalizePath(rel), f);
        }
    }
    get paths() { return [...this.files.keys()]; }
    private get(p: string) {
        const f = this.files.get(normalizePath(p));
        if (!f) throw new Error(`File not found: ${p}`);
        return f;
    }
    read(p: string) { return this.get(p).text(); }
    readBinary(p: string) { return this.get(p).arrayBuffer(); }
    async exists(p: string) { return this.files.has(normalizePath(p)); }
    async isFolder(p: string) { const pre = normalizePath(p) + '/'; return [...this.files.keys()].some((k) => k.startsWith(pre)); }
    async list(p: string) {
        const pre = p ? normalizePath(p) + '/' : '';
        const files: string[] = [], folders = new Set<string>();
        for (const k of this.files.keys()) {
            if (!k.startsWith(pre)) continue;
            const rest = k.substring(pre.length);
            const slash = rest.indexOf('/');
            if (slash < 0) files.push(k); else folders.add(pre + rest.substring(0, slash));
        }
        return { files, folders: [...folders] };
    }
}

/** Minimal view of the app store (folder on disk / IndexedDB). */
export interface AppStoreLike {
    list(dir: string): Promise<{ name: string; path: string; kind: 'file' | 'dir' }[]>;
    read(path: string): Promise<string>;
    readBlob(path: string): Promise<Blob>;
    stat(path: string): Promise<{ kind: 'file' | 'dir' } | null>;
}

export class StoreSource implements FileSource {
    readonly kind = 'store' as const;
    constructor(private s: AppStoreLike) {}
    read(p: string) { return this.s.read(normalizePath(p)); }
    async readBinary(p: string) { return (await this.s.readBlob(normalizePath(p))).arrayBuffer(); }
    async exists(p: string) { return !!(await this.s.stat(normalizePath(p)).catch(() => null)); }
    async isFolder(p: string) { const st = await this.s.stat(normalizePath(p)).catch(() => null); return !!st && st.kind === 'dir'; }
    async list(p: string) {
        const e = await this.s.list(normalizePath(p));
        return { files: e.filter((x) => x.kind === 'file').map((x) => x.path), folders: e.filter((x) => x.kind === 'dir').map((x) => x.path) };
    }
}
