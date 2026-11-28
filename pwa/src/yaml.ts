// Minimal YAML (the subset used by ```eln blocks and front matter): nested maps, lists of scalars or maps,
// flow lists [a, b], quoted and plain scalars, numbers, booleans, null. Output matches Obsidian's stringifyYaml closely.

type Y = any;

function scalar(raw: string): Y {
  let s = raw.trim();
  if (s === "") return null;
  if ((s.startsWith('"') && s.endsWith('"') && s.length > 1)) {
    try { return JSON.parse(s); } catch { return s.slice(1, -1); }
  }
  if (s.startsWith("'") && s.endsWith("'") && s.length > 1) return s.slice(1, -1).replace(/''/g, "'");
  s = s.replace(/\s+#.*$/, "");
  if (s.startsWith("[") && s.endsWith("]")) {
    const inner = s.slice(1, -1).trim();
    if (!inner) return [];
    return splitFlow(inner).map(scalar);
  }
  if (s === "{}") return {};
  if (/^(true|True|TRUE)$/.test(s)) return true;
  if (/^(false|False|FALSE)$/.test(s)) return false;
  if (/^(null|Null|NULL|~)$/.test(s)) return null;
  if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s) && !/^0\d/.test(s)) return parseFloat(s);
  return s;
}
function splitFlow(s: string): string[] {
  const out: string[] = []; let depth = 0, q: string | null = null, cur = "";
  for (const ch of s) {
    if (q) { cur += ch; if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === "[" || ch === "{") depth++;
    if (ch === "]" || ch === "}") depth--;
    if (ch === "," && depth === 0) { out.push(cur); cur = ""; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

interface Line { ind: number; text: string }

/** Split "key: value" at the first ": " not inside quotes. */
function keyVal(t: string): [string, string] | null {
  let q: string | null = null;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === q) q = null; continue; }
    if ((c === '"' || c === "'") && i === 0) { q = c; continue; }
    if (c === ":" && (i === t.length - 1 || t[i + 1] === " ")) {
      let k = t.slice(0, i).trim();
      if ((k.startsWith('"') && k.endsWith('"')) || (k.startsWith("'") && k.endsWith("'"))) k = k.slice(1, -1);
      return [k, t.slice(i + 1)];
    }
  }
  return null;
}

export function parseYaml(src: string): Y {
  const lines: Line[] = [];
  for (const raw of src.replace(/\t/g, "  ").split(/\r?\n/)) {
    if (!raw.trim() || /^\s*#/.test(raw) || raw.trim() === "---") continue;
    lines.push({ ind: raw.length - raw.trimStart().length, text: raw.trim() });
  }
  let i = 0;
  function block(ind: number): Y {
    if (i >= lines.length) return null;
    if (lines[i].text.startsWith("- ") || lines[i].text === "-") return list(lines[i].ind);
    return map(ind);
  }
  function map(ind: number): Y {
    const o: Record<string, Y> = {};
    while (i < lines.length && lines[i].ind === ind && !lines[i].text.startsWith("- ")) {
      const kv = keyVal(lines[i].text);
      if (!kv) { i++; continue; }
      const [k, v] = kv;
      i++;
      if (v.trim() === "" || v.trim() === "|" || v.trim() === ">") {
        if (v.trim() === "|" || v.trim() === ">") {
          const parts: string[] = [];
          while (i < lines.length && lines[i].ind > ind) parts.push(lines[i++].text);
          o[k] = parts.join(v.trim() === "|" ? "\n" : " ");
        } else if (i < lines.length && (lines[i].ind > ind || (lines[i].ind === ind && lines[i].text.startsWith("- ")))) o[k] = block(lines[i].ind);
        else o[k] = null;
      } else o[k] = scalar(v);
    }
    return o;
  }
  function list(ind: number): Y[] {
    const a: Y[] = [];
    while (i < lines.length && lines[i].ind === ind && (lines[i].text.startsWith("- ") || lines[i].text === "-")) {
      const rest = lines[i].text === "-" ? "" : lines[i].text.slice(2);
      const itemInd = ind + 2;
      if (!rest.trim()) { i++; a.push(i < lines.length && lines[i].ind > ind ? block(lines[i].ind) : null); continue; }
      const kv = keyVal(rest);
      if (kv && !rest.trim().startsWith("[") && !/^["']/.test(rest.trim())) {
        // a map item: first key on the dash line, others indented under it
        lines[i] = { ind: itemInd, text: rest };
        a.push(map(itemInd));
      } else { a.push(scalar(rest)); i++; }
    }
    return a;
  }
  const r = block(lines[0]?.ind ?? 0);
  return r ?? {};
}

function needsQuote(s: string): boolean {
  if (s === "") return true;
  if (/^[\s]|[\s]$/.test(s)) return true;
  if (/^[-?:,\[\]{}#&*!|>'"%@`]/.test(s)) return true;
  if (/: |\s#|^#/.test(s) || s.includes("\n")) return true;
  if (/^(true|false|null|yes|no|on|off|~)$/i.test(s)) return true;
  if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return true;
  if (/[#\[\]{}:]/.test(s)) return true; // SMILES with ring bonds, brackets etc.
  return false;
}
function fmtScalar(v: Y): string {
  if (v === null || v === undefined) return "null";
  if (typeof v === "number") return isFinite(v) ? String(v) : "null";
  if (typeof v === "boolean") return v ? "true" : "false";
  const s = String(v);
  return needsQuote(s) ? JSON.stringify(s) : s;
}

export function stringifyYaml(v: Y, ind = 0): string {
  const pad = " ".repeat(ind);
  if (Array.isArray(v)) {
    if (!v.length) return pad + "[]\n";
    let out = "";
    for (const item of v) {
      if (item && typeof item === "object" && !Array.isArray(item)) {
        const keys = Object.keys(item).filter((k) => item[k] !== undefined);
        if (!keys.length) { out += pad + "- {}\n"; continue; }
        const body = stringifyYaml(item, ind + 2);
        out += pad + "- " + body.slice(ind + 2);
      } else if (Array.isArray(item)) out += pad + "-\n" + stringifyYaml(item, ind + 2);
      else out += pad + "- " + fmtScalar(item) + "\n";
    }
    return out;
  }
  if (v && typeof v === "object") {
    let out = "";
    for (const [k, val] of Object.entries(v)) {
      if (val === undefined) continue;
      const key = /^[A-Za-z_][\w-]*$/.test(k) ? k : JSON.stringify(k);
      if (Array.isArray(val)) out += val.length ? `${pad}${key}:\n${stringifyYaml(val, ind + 2)}` : `${pad}${key}: []\n`;
      else if (val && typeof val === "object") out += Object.keys(val).length ? `${pad}${key}:\n${stringifyYaml(val, ind + 2)}` : `${pad}${key}: {}\n`;
      else out += `${pad}${key}: ${fmtScalar(val)}\n`;
    }
    return out;
  }
  return pad + fmtScalar(v) + "\n";
}
