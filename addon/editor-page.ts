// Editor dialog (HtmlService modal) — wraps the framework-free ChemEditor.
import { ChemEditor } from "../src/editor/editor";
import { parseAny, looksLikeSmiles } from "../src/chem/index";
import { rpc, decodeData, buildPayload, DEFAULT_SETTINGS, SIZE_LABELS, propsText, type Settings } from "./shared";

declare const google: any;

interface Pending { mode: "insert" | "replace" | "text"; data?: string; title?: string; origDesc?: string; text?: string }

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

let editor: ChemEditor;
let pending: Pending = { mode: "insert" };
let settings: Settings = { ...DEFAULT_SETTINGS };
let busy = false;

function setStatus(msg: string, err = false) {
  const el = $("#ce-msg");
  el.textContent = msg;
  el.classList.toggle("err", err);
}

async function resolveName(name: string): Promise<string | null> {
  try { return await rpc<string | null>("resolveName", name); } catch { return null; }
}

async function load() {
  const boot = (window as any).__CE_BOOT as { pending?: Pending; settings?: Settings } | undefined;
  const [p, s] = boot?.pending
    ? [boot.pending, boot.settings ?? DEFAULT_SETTINGS]
    : await Promise.all([
        rpc<Pending>("getPending").catch(() => ({ mode: "insert" } as Pending)),
        rpc<Settings>("getSettings").catch(() => DEFAULT_SETTINGS),
      ]);
  pending = p;
  settings = { ...DEFAULT_SETTINGS, ...s };
  ($("#ce-size") as HTMLSelectElement).value = settings.size;
  ($("#ce-color") as HTMLInputElement).checked = settings.colorAtoms;
  $("#ce-save").textContent = pending.mode === "replace" ? "Update" : "Insert";

  if (!pending.data) { setStatus(""); return; }
  try {
    let text: string | null;
    if (pending.mode === "replace") {
      text = await decodeData(pending.data, pending.title);
      if (!text) { setStatus("This image has no ChemEdit data. Draw a new structure to replace it.", true); return; }
    } else {
      text = pending.data.trim();
      if (!/V2000|V3000|^\s*\{/.test(text) && !looksLikeSmiles(text)) {
        setStatus(`Looking up “${text}”…`);
        const smi = await resolveName(text);
        if (!smi) { setStatus(`“${text}” was not found (OPSIN / PubChem).`, true); return; }
        text = smi;
      }
    }
    editor.setDoc(parseAny(text), false);
    editor.fit();
    setStatus("");
  } catch (e: any) {
    setStatus("Could not read the structure: " + (e?.message ?? e), true);
  }
}

async function save() {
  if (busy) return;
  if (editor.isEmpty()) { setStatus("Nothing drawn yet.", true); return; }
  busy = true;
  $("#ce-save").setAttribute("disabled", "");
  setStatus(pending.mode === "replace" ? "Updating…" : "Inserting…");
  try {
    settings.size = ($("#ce-size") as HTMLSelectElement).value as Settings["size"];
    settings.colorAtoms = ($("#ce-color") as HTMLInputElement).checked;
    const payload = await buildPayload(editor.getDoc(), settings);
    await rpc("saveStructure", { ...payload, mode: pending.mode, origDesc: pending.origDesc ?? "" });
    rpc("saveSettings", settings).catch(() => undefined);
    google.script.host.close();
  } catch (e: any) {
    setStatus("Could not insert: " + (e?.message ?? e), true);
    busy = false;
    $("#ce-save").removeAttribute("disabled");
  }
}

function updateInfo() {
  const p = propsText(editor.getDoc());
  $("#ce-info").innerHTML = p ? `${p.formulaHtml} · MW ${p.mw.toFixed(2)}` : "";
}

function main() {
  const sizeSel = $("#ce-size") as HTMLSelectElement;
  for (const [k, v] of Object.entries(SIZE_LABELS)) sizeSel.add(new Option(v, k));
  editor = new ChemEditor($("#ce-host"), { resolveName, onSubmit: save, onChange: updateInfo });
  $("#ce-save").addEventListener("click", save);
  $("#ce-cancel").addEventListener("click", () => google.script.host.close());
  load().then(updateInfo);
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", main);
else main();
