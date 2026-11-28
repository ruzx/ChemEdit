// Sidebar: watches the selection, previews the selected structure, quick insert, settings.
import { parseAny, looksLikeSmiles, docToSmiles } from "../src/chem/index";
import type { ChemDoc } from "../src/chem/model";
import { rpc, decodeData, buildPayload, svgFor, propsText, DEFAULT_SETTINGS, SIZE_LABELS, type Settings } from "./shared";

interface SelInfo { kind: "structure" | "image" | "text" | "none"; desc?: string; title?: string; text?: string; justEdited?: boolean }

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
let settings: Settings = { ...DEFAULT_SETTINGS };
let lastKey = "";          // alt description of the structure shown in the card
let armed = true;          // a fresh click on a structure may auto-open the editor
let lastAutoDesc = "";     // structure the editor was last auto-opened for
let opening = false;
let current: { doc: ChemDoc; smiles: string } | null = null;

function msg(text: string, err = false) {
  const el = $("#sb-msg");
  el.textContent = text;
  el.classList.toggle("err", err);
  if (text && !err) setTimeout(() => { if (el.textContent === text) el.textContent = ""; }, 2500);
}

async function copy(text: string) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const ta = document.createElement("textarea");
    ta.value = text; document.body.appendChild(ta); ta.select();
    document.execCommand("copy"); ta.remove();
  }
  msg("Copied");
}

function escapeHtml(s: string) { return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!)); }

// ---------------------------------------------------------------- selection card

async function showSelection(info: SelInfo) {
  const card = $("#sb-sel");
  const key = info.kind + "|" + (info.desc ?? info.text ?? "");
  if (key === lastKey) return;
  lastKey = key;
  current = null;
  $("#sb-convert").hidden = info.kind !== "text";
  if (info.kind === "text") $("#sb-convert").textContent = `Convert “${info.text!.length > 24 ? info.text!.slice(0, 24) + "…" : info.text}” to structure`;

  if (info.kind !== "structure" && info.kind !== "image") {
    card.innerHTML = `<div class="sb-empty">Click a structure in the document to see it here.</div>`;
    return;
  }
  let doc: ChemDoc | null = null;
  try {
    const text = await decodeData(info.desc ?? "", info.title ?? "");
    if (text) doc = parseAny(text);
  } catch { /* unreadable */ }
  if (!doc) {
    card.innerHTML = `<div class="sb-empty">This image has no ChemEdit data.<br><button class="sb-btn" id="sb-replace">Draw a structure to replace it</button></div>`;
    $("#sb-replace").onclick = openSelected;
    return;
  }
  let smiles = "";
  try { smiles = docToSmiles(doc); } catch { /* text only */ }
  current = { doc, smiles };
  const p = propsText(doc);
  card.innerHTML = `
    <div class="sb-preview">${svgFor(doc, settings, { maxWidth: 260, maxHeight: 200 })}</div>
    ${p ? `<table class="sb-props">
      <tr><td>Formula</td><td>${p.formulaHtml}</td></tr>
      <tr><td>MW</td><td>${p.mw.toFixed(2)}</td></tr>
      <tr><td>Exact mass</td><td>${p.exactMass.toFixed(4)}</td></tr></table>` : ""}
    ${smiles ? `<div class="sb-smiles" title="Click to copy">${escapeHtml(smiles)}</div>` : ""}
    <div class="sb-row">
      <button class="sb-btn sb-primary" id="sb-edit">Edit</button>
      <button class="sb-btn" id="sb-caption" ${p ? "" : "disabled"}>Add formula / MW</button>
    </div>`;
  $("#sb-edit").onclick = openSelected;
  const sm = card.querySelector(".sb-smiles") as HTMLElement | null;
  if (sm) sm.onclick = () => copy(smiles);
  $("#sb-caption").onclick = async () => {
    if (!p) return;
    try { await rpc("insertCaption", `${p.formula} · MW ${p.mw.toFixed(2)}`); msg("Caption added"); }
    catch (e: any) { msg(e.message, true); }
  };
}

async function openSelected() {
  if (opening) return;
  opening = true;
  try { await rpc("openEditorForSelection"); } catch (e: any) { msg(e.message, true); }
  finally { setTimeout(() => (opening = false), 1500); }
}

// ---------------------------------------------------------------- polling

async function poll() {
  if (!document.hidden) {
    try {
      const info = await rpc<SelInfo>("getSelectionInfo");
      await showSelection(info);
      if (info.kind === "structure") {
        if (info.justEdited) { lastAutoDesc = info.desc!; armed = false; }
        else if (settings.autoOpen && !opening && (armed || info.desc !== lastAutoDesc)) {
          armed = false;
          lastAutoDesc = info.desc!;
          openSelected();
        }
      } else armed = true;
    } catch { /* document busy or closed; try again */ }
  }
  setTimeout(poll, 900);
}

// ---------------------------------------------------------------- quick insert

let quickTimer: number | undefined;
function quickPreview() {
  const t = ($("#sb-q") as HTMLInputElement).value.trim();
  const box = $("#sb-qprev");
  if (!t || !looksLikeSmiles(t)) { box.innerHTML = ""; return; }
  try { box.innerHTML = svgFor(parseAny(t), settings, { maxWidth: 260, maxHeight: 140 }); }
  catch { box.innerHTML = `<span class="sb-muted">Not a valid SMILES</span>`; }
}

async function quickInsert() {
  const input = $("#sb-q") as HTMLInputElement;
  let t = input.value.trim();
  if (!t) { await rpc("openEditorBlank"); return; }
  try {
    if (!looksLikeSmiles(t)) {
      msg(`Looking up “${t}”…`);
      const smi = await rpc<string | null>("resolveName", t);
      if (!smi) { msg(`“${t}” was not found`, true); return; }
      t = smi;
    }
    const payload = await buildPayload(parseAny(t), settings);
    await rpc("saveStructure", { ...payload, mode: "insert" });
    input.value = "";
    $("#sb-qprev").innerHTML = "";
    msg("Inserted");
  } catch (e: any) { msg(e.message ?? String(e), true); }
}

// ---------------------------------------------------------------- settings

function bindSettings() {
  const size = $("#sb-size") as HTMLSelectElement;
  for (const [k, v] of Object.entries(SIZE_LABELS)) size.add(new Option(v, k));
  const auto = $("#sb-auto") as HTMLInputElement, color = $("#sb-color") as HTMLInputElement;
  const apply = () => { size.value = settings.size; auto.checked = settings.autoOpen; color.checked = settings.colorAtoms; };
  const boot = (window as any).__CE_BOOT as { settings?: Settings } | undefined;
  if (boot?.settings) settings = { ...DEFAULT_SETTINGS, ...boot.settings };
  apply();
  const store = () => {
    settings = { size: size.value as Settings["size"], autoOpen: auto.checked, colorAtoms: color.checked };
    lastKey = ""; // re-render the preview with the new colours
    rpc("saveSettings", settings).catch(() => undefined);
  };
  size.onchange = auto.onchange = color.onchange = store;
  if (!boot?.settings) rpc<Settings>("getSettings").then((s) => { settings = { ...DEFAULT_SETTINGS, ...s }; apply(); }).catch(() => undefined);
}

function main() {
  bindSettings();
  $("#sb-new").onclick = () => rpc("openEditorBlank").catch((e) => msg(e.message, true));
  $("#sb-convert").onclick = () => rpc("menuConvert").catch((e) => msg(e.message, true));
  const q = $("#sb-q") as HTMLInputElement;
  q.oninput = () => { clearTimeout(quickTimer); quickTimer = window.setTimeout(quickPreview, 250); };
  q.onkeydown = (e) => { if (e.key === "Enter") quickInsert(); };
  $("#sb-qins").onclick = quickInsert;
  $("#sb-qdraw").onclick = () => rpc("openEditorWith", q.value.trim()).catch((e) => msg(e.message, true));
  showSelection({ kind: "none" });
  poll();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", main);
else main();
