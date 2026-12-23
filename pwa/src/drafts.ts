// Unsaved drawings: a copy is kept in the app's own storage while you draw, so a crash or power cut does not lose it.
// Each open editor holds a Web Lock with its draft's name; a draft nobody holds belongs to a window that is gone.
import type { ChemDoc } from "../../src/chem/model";
import { kvGet, kvSet, kvDel, kvKeys } from "./store";

export interface Draft {
  /** "library": file of the library; "disk": file opened from anywhere (desktop); "other": drawn for an experiment, a spectrum … */
  kind: "library" | "disk" | "other";
  path: string; dir?: string; title: string; at: number; doc: string;
}
const PRE = "draft:";
type Locks = { request(n: string, cb: () => Promise<void>): Promise<void>; query(): Promise<{ held?: Array<{ name?: string }> }> };
const locks = () => (navigator as unknown as { locks?: Locks }).locks;

export class DraftKeeper {
  private readonly key = PRE + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  private timer: number | undefined;
  private release: () => void = () => {};
  private closed = false;
  private queue: Promise<unknown> = Promise.resolve();
  constructor() { void locks()?.request(this.key, () => new Promise<void>((r) => { if (this.closed) r(); else this.release = r; })).catch(() => undefined); }
  /** Something changed: store a copy once drawing pauses for a moment. */
  touch(make: () => { doc: ChemDoc } & Omit<Draft, "doc" | "at">) {
    if (this.timer !== undefined) return;
    this.timer = window.setTimeout(() => {
      this.timer = undefined;
      if (this.closed) return;
      const d = make();
      this.queue = this.queue.then(() => kvSet(this.key, { ...d, doc: JSON.stringify(d.doc), at: Date.now() } satisfies Draft)).catch(() => undefined);
    }, 1500);
  }
  /** Saved: the copy is not needed. */
  clear() {
    clearTimeout(this.timer); this.timer = undefined;
    this.queue = this.queue.then(() => kvDel(this.key)).catch(() => undefined);
    return this.queue;
  }
  async close() { this.closed = true; await this.clear(); this.release(); }
}

/** Drafts left behind by a window that did not close normally, newest first. */
export async function orphanDrafts(): Promise<Array<Draft & { key: string }>> {
  const keys = (await kvKeys().catch(() => [])).filter((k) => k.startsWith(PRE));
  if (!keys.length) return [];
  const held = new Set((await locks()?.query().catch(() => null))?.held?.map((l) => l.name));
  const out: Array<Draft & { key: string }> = [];
  for (const key of keys) { if (held.has(key)) continue; const d = await kvGet<Draft>(key).catch(() => undefined); if (d) out.push({ ...d, key }); }
  return out.sort((a, b) => b.at - a.at);
}
