// Shared browser-side helpers for the Google Docs dialog and sidebar.
import { renderSVG, type RenderOptions } from "../src/render/svg";
import type { ChemDoc } from "../src/chem/model";
import { docToSmiles, docToNative, computeProperties } from "../src/chem/index";

declare const google: any;

/** google.script.run as a Promise. */
export function rpc<T = any>(fn: string, ...args: any[]): Promise<T> {
  return new Promise((resolve, reject) => {
    if (typeof google === "undefined" || !google.script) { reject(new Error("Not running inside Google Docs")); return; }
    google.script.run.withSuccessHandler(resolve).withFailureHandler((e: any) => reject(e instanceof Error ? e : new Error(String(e?.message ?? e))))[fn](...args);
  });
}

export interface Settings { size: "small" | "acs" | "large" | "xl"; colorAtoms: boolean; autoOpen: boolean }
export const DEFAULT_SETTINGS: Settings = { size: "acs", colorAtoms: true, autoOpen: true };

/** Display scale relative to the renderer's 24 px bond. ACS 1996 = 0.2 in bond = 19.2 px. */
export const SIZE_FACTORS: Record<Settings["size"], number> = { small: 0.6, acs: 0.8, large: 1.05, xl: 1.35 };
export const SIZE_LABELS: Record<Settings["size"], string> = { small: "Small", acs: "ACS 1996", large: "Large", xl: "Extra large" };
const MAX_WIDTH_PX = 620; // a portrait Letter/A4 page with normal margins
const PNG_OVERSAMPLE = 4; // pixels in the PNG per displayed pixel (sharp in print and at 200 % zoom)

// ---------------------------------------------------------------- data in the alt text

export const PREFIX = "chemedit:";

function bytesToB64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function b64ToBytes(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
async function pipe(bytes: Uint8Array, stream: any): Promise<Uint8Array> {
  const r = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await r.arrayBuffer());
}

export async function encodeData(native: string): Promise<string> {
  const raw = new TextEncoder().encode(native);
  const CS = (globalThis as any).CompressionStream;
  if (CS) {
    try { return PREFIX + "z:" + bytesToB64(await pipe(raw, new CS("deflate-raw"))); } catch { /* fall through */ }
  }
  return PREFIX + "b:" + bytesToB64(raw);
}

/** Returns structure text (native JSON, Molfile or SMILES) from an image's alt text, or null. */
export async function decodeData(desc: string, title = ""): Promise<string | null> {
  desc = (desc || "").trim();
  if (desc.startsWith(PREFIX + "z:")) {
    const DS = (globalThis as any).DecompressionStream;
    if (!DS) throw new Error("This browser cannot read compressed ChemEdit data (use a current Chrome, Edge, Firefox or Safari).");
    return new TextDecoder().decode(await pipe(b64ToBytes(desc.slice(PREFIX.length + 2)), new DS("deflate-raw")));
  }
  if (desc.startsWith(PREFIX + "b:")) return new TextDecoder().decode(b64ToBytes(desc.slice(PREFIX.length + 2)));
  if (desc.startsWith(PREFIX)) return desc.slice(PREFIX.length);
  // a structure whose description was cleared: the title still carries the SMILES
  const m = /^ChemEdit:\s*(\S+)/.exec(title || "");
  if (m) return m[1];
  // foreign images whose alt text holds a SMILES or a Molfile
  if (desc && (/V2000|V3000/.test(desc) || /^[A-Za-z0-9@+\-\[\]\(\)=#\\\/%.:*]+$/.test(desc))) return desc;
  return null;
}

// ---------------------------------------------------------------- rendering

export function svgFor(doc: ChemDoc, s: Settings, extra: RenderOptions = {}): string {
  return renderSVG(doc, { colorAtoms: s.colorAtoms, color: "#000000", background: null, padding: 6, ...extra });
}

function svgSize(svg: string): { w: number; h: number } {
  const m = /width="([\d.]+)"\s+height="([\d.]+)"/.exec(svg);
  return m ? { w: parseFloat(m[1]), h: parseFloat(m[2]) } : { w: 300, h: 200 };
}

async function rasterise(svg: string, scale: number): Promise<string> {
  const { w, h } = svgSize(svg);
  const src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg.replace(/currentColor/g, "#000000"));
  const img = new Image();
  await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error("Could not draw the structure image")); img.src = src; });
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w * scale));
  c.height = Math.max(1, Math.ceil(h * scale));
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/png").replace(/^data:image\/png;base64,/, "");
}

export interface Payload { png: string; width: number; height: number; title: string; desc: string }

/** Everything the server needs to place the structure in the document. */
export async function buildPayload(doc: ChemDoc, s: Settings): Promise<Payload> {
  const svg = svgFor(doc, s);
  const { w, h } = svgSize(svg);
  let f = SIZE_FACTORS[s.size] ?? SIZE_FACTORS.acs;
  if (w * f > MAX_WIDTH_PX) f = MAX_WIDTH_PX / w;
  const png = await rasterise(svg, f * PNG_OVERSAMPLE);
  let smiles = "";
  try { smiles = docToSmiles(doc); } catch { /* text-only drawings */ }
  return {
    png,
    width: w * f,
    height: h * f,
    title: smiles ? "ChemEdit: " + smiles : "ChemEdit structure",
    desc: await encodeData(docToNative(doc)),
  };
}

export function propsText(doc: ChemDoc): { formula: string; formulaHtml: string; mw: number; exactMass: number } | null {
  try {
    const p = computeProperties(doc, doc.arrows?.length ? "products" : "all");
    return p ? { formula: p.formula, formulaHtml: p.formulaHtml, mw: p.mw, exactMass: p.exactMass } : null;
  } catch { return null; }
}
