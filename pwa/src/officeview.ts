// Word, PowerPoint and Excel files: choose one of the ChemDraw drawings inside. The Office file is only read.
import { drawingsInOffice, OFFICE_EXT, type OfficeDrawing } from "../../src/chem/office";
import { writeCdxml } from "../../src/chem/index";
import type { ChemDoc } from "../../src/chem/model";
import { h, toast, dialog, structSvg } from "./ui";
import { app } from "./state";
import { extname, stem, join, safeName } from "./store";

export const isOffice = (name: string) => OFFICE_EXT.includes(extname(name));

/**
 * Show the drawings of an Office file. `open` gets the chosen one with a name for it. The other choice saves all of them
 * as .cdxml in the library folder `dir`; then the number of files is returned.
 */
export async function pickFromOffice(bytes: Uint8Array, file: string, dir: string, open: (doc: ChemDoc, name: string) => void | Promise<void>): Promise<number> {
  const { drawings, failed } = await drawingsInOffice(bytes);
  if (!drawings.length) {
    await dialog("No ChemDraw drawing found", h("p", {}, failed ? `“${file}” contains ChemDraw data, but it could not be read.` : `“${file}” has no editable ChemDraw drawing. Drawings that were pasted as pictures cannot be opened.`));
    return 0;
  }
  const count = new Map<string, number>(), total = new Map<string, number>();
  for (const d of drawings) total.set(d.place, (total.get(d.place) ?? 0) + 1);
  const labels = drawings.map((d) => {
    const n = (count.get(d.place) ?? 0) + 1;
    count.set(d.place, n);
    return !d.place ? `Drawing ${n}` : total.get(d.place)! > 1 ? `${d.place}, drawing ${n}` : d.place;
  });
  const name = (i: number) => safeName(`${stem(file)} ${labels[i].replace(",", "").toLowerCase()}`);
  if (drawings.length === 1 && !failed) { await open(drawings[0].doc, name(0)); return 0; }
  const pick = await choose(file, drawings, labels, failed);
  if (typeof pick === "number") { await open(drawings[pick].doc, name(pick)); return 0; }
  if (pick !== "all") return 0;
  let n = 0;
  for (const [i, d] of drawings.entries()) {
    let to = name(i);
    for (let k = 2; await app.store.exists(join(dir, to + ".cdxml")); k++) to = `${name(i)} (${k})`;
    await app.store.write(join(dir, to + ".cdxml"), writeCdxml(d.doc));
    n++;
  }
  toast(`Saved ${n} drawings in the library`, "ok");
  return n;
}

function choose(file: string, drawings: OfficeDrawing[], labels: string[], failed: number): Promise<number | "all" | null> {
  const grid = h("div", { class: "office-grid" });
  drawings.forEach((d, i) => {
    let svg = "";
    try { svg = structSvg(d.doc, { maxWidth: 260, maxHeight: 140 }); } catch { /* the name is enough */ }
    const b = h("button", { class: "office-item", title: "Open in the editor" }, h("div", { class: "office-pic", html: svg }), h("div", { class: "office-name" }, labels[i]));
    b.addEventListener("click", () => (b.closest(".app-dlg") as unknown as { __close(v: unknown): void }).__close(i));
    grid.append(b);
  });
  return dialog(`${drawings.length} drawings in “${file}”`, h("div", {}, h("p", { class: "muted small" }, "Click a drawing to edit a copy. The Office file is not changed." + (failed ? ` ${failed} more could not be read.` : "")), grid),
    [{ label: "Cancel", value: null }, { label: "Save all in the library", value: "all" }], { wide: true }) as Promise<number | "all" | null>;
}
