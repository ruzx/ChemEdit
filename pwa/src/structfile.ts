// Structure files: read any supported format into a ChemDoc and write a ChemDoc back in the file's own format.
import { parseAny, formatForExtension, docToSmiles, docToMolfile, docToNative, writeRxn, writeCdxml, writeKet, docToSdf, type Format } from "../../src/chem/index";
import type { ChemDoc } from "../../src/chem/model";
import { renderSVG } from "../../src/render/svg";
import { settings } from "./ui";

export const STRUCT_EXT = ["svg", "chemedit", "mol", "mdl", "sdf", "sd", "rxn", "cdxml", "ket", "smi", "smiles"];
export const SAVE_FORMATS: Array<[string, string]> = [
  ["svg", "SVG image (editable)"], ["chemedit", "ChemEdit (lossless)"], ["mol", "Molfile"], ["sdf", "SDF"],
  ["rxn", "RXN (reaction)"], ["cdxml", "ChemDraw CDXML"], ["ket", "Ketcher KET"], ["smi", "SMILES"],
];

// ---- data embedded in SVG (same format as the Obsidian plugin's svgmeta.ts)
const xmlEsc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const xmlUnesc = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
export function metadataXml(data: string, format: string, smiles = ""): string {
  return `<chemedit xmlns="https://github.com/chemedit" format="${format}" smiles="${xmlEsc(smiles).replace(/"/g, "&quot;")}">${xmlEsc(data)}</chemedit>`;
}
export function extractDataFromSvg(svg: string): { data: string; format: string } | null {
  const m = /<chemedit[^>]*format="([^"]+)"[^>]*>([\s\S]*?)<\/chemedit>/.exec(svg);
  if (m) return { format: m[1], data: xmlUnesc(m[2]) };
  const c = /<!--\s*(?:chemedit|ketcher)[-_ ]?(?:data)?[:\s]+([\s\S]*?)-->/i.exec(svg);
  if (c) return { format: /V2000|V3000/.test(c[1]) ? "mol" : "smiles", data: c[1].trim() };
  const a = /data-(?:chemedit|smiles|molfile)="([^"]+)"/i.exec(svg);
  if (a) { const d = xmlUnesc(a[1]); return { format: /V2000|V3000/.test(d) ? "mol" : "smiles", data: d }; }
  return null;
}

export function isStructFile(name: string) { const e = name.toLowerCase().split(".").pop() ?? ""; return name.includes(".") && STRUCT_EXT.includes(e); }

/** Parse file text by extension. Returns null for an SVG without ChemEdit data. */
export function docFromFile(text: string, ext: string): ChemDoc | null {
  ext = ext.toLowerCase();
  if (ext === "svg") {
    const meta = extractDataFromSvg(text);
    if (!meta) return null;
    return parseAny(meta.data, (meta.format === "smiles" || meta.format === "mol" || meta.format === "ket" ? meta.format : meta.format === "chemedit" ? "chemedit" : "auto") as Format);
  }
  return parseAny(text, formatForExtension(ext));
}

export function svgForFile(doc: ChemDoc): string {
  let smiles = "";
  try { smiles = docToSmiles(doc); } catch { /* text only */ }
  return renderSVG(doc, { colorAtoms: settings().colorAtoms, color: "#000000", background: null, padding: 8, metadata: metadataXml(docToNative(doc), "chemedit", smiles) });
}

export function serializeForExt(doc: ChemDoc, ext: string): string {
  switch (ext.toLowerCase()) {
    case "svg": return svgForFile(doc);
    case "mol": case "mdl": return docToMolfile(doc);
    case "sdf": case "sd": return docToSdf(doc);
    case "rxn": return writeRxn(doc);
    case "cdxml": return writeCdxml(doc);
    case "ket": return writeKet(doc);
    case "smi": case "smiles": return docToSmiles(doc) + "\n";
    default: return docToNative(doc);
  }
}
