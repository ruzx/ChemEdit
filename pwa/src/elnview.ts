// ELN: experiment dashboard + experiment page (scheme, stoichiometry, products, lab-book notes).
import { settings, h, toast, prompt, confirmDlg, popupMenu, download, pickFiles, structSvg, resolveName, debounce, dialog, esc } from "./ui";
import { app } from "./state";
import { join, safeName, basename, dirname, stem, type Store } from "./store";
import { renderAttachment, attachKind, type AttachActions } from "../../src/attach/view";
import { attachMarkdown, parseAttachBlock } from "../../src/attach/inbox";
import { mountAnnotator } from "../../src/attach/annotate";
import {
  STATUSES, listExperiments, cachedExperiments, nextFreeCode, loadExperiment, saveExperiment, nextCode, newExperimentText, schemeDoc, applySchemeToData,
  insertIntoSection, nextStepNo, nowHM, today, elnDir, mediaDir, mediaDirFor, newExperimentPath, composeElnFile, type ElnFile,
} from "./elnfile";
import { calculateEln, fmtMass, fmtVol, fmtMmol as fmtMmolBase, fmtEq, characterizationTemplate, type ElnData, type ElnCompound, type Role, type CalcRow } from "../../src/chem/eln";
import { parseAny, looksLikeSmiles } from "../../src/chem/index";
import { openEditor } from "./editorview";
import { renderMarkdown } from "./md";
import { addSyncButton } from "./storeui";

/** like the engine formatter, but 0.9998 mmol reads "1.00 mmol", not "1000 µmol" */
const fmtMmol = (v: number | null) => fmtMmolBase(v !== null && v >= 0.9995 && v < 1 ? 1 : v);
const localStamp = () => `${today()} ${nowHM()}`;
const stCls = (s?: string) => "st st-" + (s ?? "Planned").toLowerCase().replace(/[^a-z]/g, "");
const yieldOf = (f: ElnFile) => { try { const p = calculateEln(f.data).products[0]; return p?.yieldPct ?? null; } catch { return null; } };

// ======================================================================== dashboard
export async function elnListView(root: HTMLElement) {
  let all: ElnFile[] = [];
  let status = "", project = "", q = "";
  const head = h("div", { class: "view-head" }, h("h2", {}, "Experiments"), h("div", { class: "spacer" }));
  const search = h("input", { class: "inp search", type: "search", placeholder: "Search code, title, compound…" });
  head.append(search);
  const tools = h("div", { class: "toolbar" },
    h("button", { class: "btn primary", onclick: () => createExperiment({}) }, "＋ New experiment"),
    h("button", { class: "btn", onclick: () => fromReaction() }, "New from drawn reaction"),
    h("button", { class: "btn ghost", onclick: () => load() }, "⟳"));
  addSyncButton(tools);
  const kpis = h("div", { class: "kpis" });
  const chips = h("div", { class: "chips" });
  const list = h("div", { class: "eln-list" });
  root.append(head, tools, kpis, chips, list);
  search.addEventListener("input", () => { q = search.value.toLowerCase(); draw(); });

  const status2 = h("div", { class: "eln-status muted small" });
  list.before(status2);
  const sortAll = () => all.sort((a, b) => String(b.data.date ?? "").localeCompare(String(a.data.date ?? "")) || String(b.data.code ?? "").localeCompare(String(a.data.code ?? ""), undefined, { numeric: true }));
  async function load() {
    // 1) last known list immediately (names, status, yields — pictures appear as rows scroll into view)
    all = await cachedExperiments();
    if (all.length) { sortAll(); draw(); status2.textContent = "Checking for new or changed notes…"; }
    else { list.replaceChildren(h("div", { class: "spinner big" })); status2.textContent = "Reading experiments…"; }
    // 2) then only the files that are new or changed are read
    try {
      const fresh = await listExperiments((d, t) => { if (t > 20 && (d % 10 === 0 || d === t)) status2.textContent = `Reading experiments… ${d}/${t}`; });
      all = fresh; sortAll(); draw();
      status2.textContent = "";
    } catch (e: any) {
      if (e?.name === "PermissionNeeded" || /NotAllowed|permission/i.test(String(e))) {
        status2.replaceChildren(all.length ? "Showing the last known list — " : "", h("button", { class: "btn small primary", onclick: async () => {
          try { await (app.store as any).ensure?.(true); load(); } catch { toast("Folder access was not granted", "err"); }
        } }, `Open folder “${app.store.label}”`));
        if (!all.length) list.replaceChildren(h("div", { class: "empty" }, "ChemEdit needs your OK to read the folder (the browser asks once per session on phones)."));
      } else { status2.textContent = ""; throw e; }
    }
  }

  function draw() {
    // KPIs
    const month = new Date().toISOString().slice(0, 7);
    const ys = all.map(yieldOf).filter((y): y is number => y !== null && isFinite(y));
    kpis.replaceChildren(
      kpi(all.length, "experiments"),
      kpi(all.filter((f) => ["Running", "Work-up", "Purification"].includes(f.data.status ?? "")).length, "in progress"),
      kpi(all.filter((f) => f.data.status === "Completed" && String(f.data.date ?? "").startsWith(month)).length, "completed this month"),
      kpi(ys.length ? Math.round(ys.reduce((a, b) => a + b, 0) / ys.length) + "%" : "–", "average yield"),
    );
    // chips
    chips.replaceChildren();
    const counts = new Map<string, number>();
    for (const f of all) counts.set(f.data.status ?? "Planned", (counts.get(f.data.status ?? "Planned") ?? 0) + 1);
    const chip = (label: string, val: string, n: number) => h("button", { class: "chip" + (status === val ? " on" : ""), onclick: () => { status = status === val ? "" : val; draw(); } }, label, h("span", { class: "chip-n" }, n));
    chips.append(chip("All", "", all.length));
    for (const s of STATUSES) if (counts.get(s)) chips.append(chip(s, s, counts.get(s)!));
    const projects = [...new Set(all.map((f) => String(f.data.project ?? "")).filter(Boolean))].sort();
    if (projects.length) {
      const sel = h("select", { class: "inp small" }, h("option", { value: "" }, "All projects"), ...projects.map((p) => h("option", { value: p }, p)));
      sel.value = project;
      sel.onchange = () => { project = sel.value; draw(); };
      chips.append(sel);
    }
    // rows
    let rows = all;
    if (status) rows = rows.filter((f) => (f.data.status ?? "Planned") === status);
    if (project) rows = rows.filter((f) => f.data.project === project);
    if (q) rows = rows.filter((f) => JSON.stringify(f.data).toLowerCase().includes(q) || f.path.toLowerCase().includes(q));
    list.replaceChildren();
    if (!all.length) {
      list.append(h("div", { class: "empty", html: `<div class="empty-art">⚗</div><p>No experiments yet.</p><p class="muted">They are saved as Markdown notes in the <b>${esc(elnDir())}</b> folder — the same format as the Obsidian plugin, so you can open them there too.</p><p class="muted small">Only notes named like <b>${esc(settings().codePrefix || "EXP")}-001…</b> directly in that folder are listed — change this in Settings → Lab notebook.</p>` }));
      return;
    }
    for (const f of rows) {
      const p = f.data.products?.find((x) => x.smiles);
      const y = yieldOf(f);
      const row = h("a", { class: "eln-row", href: "#/eln/" + encodeURIComponent(f.path) },
        lazyPic(p?.smiles ? String(p.smiles) : ""),
        h("div", { class: "eln-row-main" },
          h("div", { class: "eln-row-code" }, String(f.data.code ?? basename(f.path))),
          h("div", { class: "eln-row-title" }, String(f.data.title ?? p?.name ?? "")),
          h("div", { class: "eln-row-meta" }, [f.data.project, f.data.date].filter(Boolean).join(" · "))),
        h("div", { class: "eln-row-yield" + (y === null ? "" : y >= 70 ? " good" : y >= 30 ? " mid" : " bad") }, y !== null && isFinite(y) ? y.toFixed(0) + "%" : "–"),
        h("span", { class: stCls(f.data.status) }, f.data.status ?? "Planned"));
      list.append(row);
    }
    if (!rows.length) list.append(h("div", { class: "empty" }, "No experiments match."));
  }

  async function fromReaction() {
    await openEditor(null, {
      title: "Draw the reaction (reactants → products)", saveLabel: "Create experiment",
      onSave: async ({ doc }) => {
        const d: ElnData = { reactants: [], products: [] };
        applySchemeToData(d, doc);
        if (d.reactants!.length) d.reactants![0].is_limiting = true;
        await createExperiment(d);
      },
    });
  }

  await load();
}

// structure thumbnails in long lists are drawn only when they scroll into view
const picObserver = typeof IntersectionObserver !== "undefined" ? new IntersectionObserver((items) => {
  for (const it of items) if (it.isIntersecting) { const el = it.target as HTMLElement; picObserver!.unobserve(el); el.innerHTML = structSvg(el.dataset.smi!, { maxHeight: 64, maxWidth: 120 }); }
}, { rootMargin: "300px" }) : null;
function lazyPic(smi: string) {
  const el = h("div", { class: "eln-row-pic" });
  if (!smi) return el;
  if (picObserver) { el.dataset.smi = smi; picObserver.observe(el); } else el.innerHTML = structSvg(smi, { maxHeight: 64, maxWidth: 120 });
  return el;
}

function kpi(v: string | number, label: string) { return h("div", { class: "kpi" }, h("div", { class: "kpi-v" }, String(v)), h("div", { class: "kpi-l" }, label)); }

export async function createExperiment(data: ElnData, title?: string) {
  const code = await nextFreeCode();
  const t = title ?? (await prompt("New experiment " + code, "Short title (optional), e.g. Suzuki coupling of 4-bromoanisole"));
  if (t === null) return;
  if (t) data.title = t;
  await app.store.mkdir(elnDir());
  let path = newExperimentPath(code), n = 1;
  while (await app.store.exists(path)) path = newExperimentPath(code, n++);
  await app.store.mkdir(dirname(path));
  await app.store.write(path, newExperimentText(code, data));
  app.go("#/eln/" + encodeURIComponent(path));
}

// ======================================================================== experiment page
const objectUrls: string[] = [];

export async function experimentView(root: HTMLElement, path: string) {
  let f: ElnFile;
  try { f = await loadExperiment(path); }
  catch (e: any) { root.append(h("div", { class: "err" }, "Could not open " + path + ": " + (e?.message ?? e))); return; }
  for (const u of objectUrls.splice(0)) URL.revokeObjectURL(u);

  const imgCache = new Map<string, string>();
  const mediaFiles = new Map<string, string>(); // name -> path
  const indexMedia = async () => {
    for (const dir of new Set([mediaDirFor(path), mediaDir(), elnDir()])) {
      try { for (const e of await app.store.list(dir)) if (e.kind === "file" && !/\.md$/i.test(e.name) && !mediaFiles.has(e.name)) mediaFiles.set(e.name, e.path); } catch { /* none */ }
    }
  };
  await indexMedia();
  const loadImg = async (name: string) => {
    const p = mediaFiles.get(basename(name)) ?? mediaFiles.get(name);
    if (!p || imgCache.has(name)) return;
    try { const u = URL.createObjectURL(await app.store.readBlob(p)); objectUrls.push(u); imgCache.set(name, u); } catch { /* */ }
  };
  for (const m of f.body.matchAll(/!\[\[([^\]|]+)/g)) if (attachKind(m[1].trim()) === "image") await loadImg(m[1].trim());

  const save = async (mut?: (d: ElnData) => void) => {
    if (mut) mut(f.data);
    try { await saveExperiment(f); } catch (e: any) { toast("Could not save: " + (e?.message ?? e), "err", 5000); }
    if (mut) drawData();
  };

  // ---- layout
  const top = h("div", { class: "view-head" },
    h("a", { class: "btn ghost", href: "#/eln" }, "← Experiments"), h("div", { class: "spacer" }));
  const moreBtn = h("button", { class: "btn ghost", title: "More" }, "⋯");
  top.append(moreBtn);
  const dataBox = h("div", { class: "exp" });
  const lbBar = h("div", { class: "lb-bar" });
  const notesHead = h("div", { class: "notes-head" });
  const notesView = h("div", { class: "md" });
  const notesEdit = h("textarea", { class: "notes-edit hidden", spellcheck: true });
  root.append(top, dataBox, lbBar, notesHead, notesView, notesEdit);

  moreBtn.onclick = () => popupMenu(moreBtn, [
    { label: "Next step from product…", action: () => nextStep() },
    { label: "Duplicate experiment (new run)", action: () => newRun() },
    { sep: true },
    { label: "Download note (.md)", action: () => download(basename(f.path), composeElnFile(f), "text/markdown") },
    { label: "Print / PDF", action: () => window.print() },
    { sep: true },
    { label: "Delete experiment…", danger: true, action: async () => {
      if (!(await confirmDlg(`Delete ${f.data.code ?? basename(f.path)}? The note file will be removed.`, "Delete", true))) return;
      await app.store.remove(f.path); app.go("#/eln");
    } },
  ]);

  // ---------------------------------------------------------------- structured part
  function drawData() {
    const d = f.data;
    const calc = calculateEln(d);
    dataBox.replaceChildren();

    // header
    const head = h("div", { class: "exp-head" });
    head.append(h("span", { class: "exp-code" }, String(d.code ?? basename(f.path))));
    const title = h("span", { class: "exp-title ed" }, String(d.title ?? "") || "Add a title…");
    editable(title, String(d.title ?? ""), "text", (v) => save((x) => { if (v) x.title = v; else delete x.title; }));
    head.append(title, h("div", { class: "spacer" }));
    const st = h("select", { class: "inp small " + stCls(d.status) });
    for (const s of STATUSES) st.add(new Option(s, s));
    st.value = d.status ?? "Planned";
    st.onchange = () => save((x) => {
      x.status = st.value;
      if (st.value === "Running" && !x.started) x.started = localStamp();
      if (st.value === "Completed" && !x.finished) x.finished = localStamp();
    });
    head.append(st);
    dataBox.append(head);

    const meta = h("div", { class: "exp-meta" });
    for (const [k, label] of [["project", "Project"], ["date", "Date"], ["author", "Author"]] as const) {
      const v = h("span", { class: "ed" }, String(d[k] ?? "") || "–");
      editable(v, String(d[k] ?? ""), "text", (val) => save((x) => { if (val) x[k] = val; else delete x[k]; }));
      meta.append(h("span", { class: "exp-meta-k" }, label), v);
    }
    dataBox.append(meta);

    // scheme
    const sch = schemeDoc(d);
    const schemeEl = h("div", { class: "exp-scheme", title: "Double-click to draw / edit the reaction" });
    schemeEl.innerHTML = sch ? structSvg(sch, { maxHeight: 230 }) : `<div class="muted">No structures yet — double-click (or tap ✎) to draw the reaction</div>`;
    const editScheme = () => openEditor(sch, { title: "Edit reaction scheme", saveLabel: "Update experiment", onSave: ({ doc }) => save((x) => applySchemeToData(x, doc)) });
    onDouble(schemeEl, editScheme);
    schemeEl.append(h("button", { class: "exp-scheme-edit btn ghost", title: "Edit scheme", onclick: editScheme }, "✎"));
    dataBox.append(schemeEl);

    // conditions
    const cond = h("div", { class: "exp-cond" });
    for (const [k, label] of [["solvent", "Solvent"], ["temperature", "Temp"], ["duration", "Time"], ["atmosphere", "Atm."]] as const) {
      const v = h("span", { class: "chip-v ed" }, String(d[k] ?? "") || "–");
      editable(v, String(d[k] ?? ""), "text", (val) => save((x) => { if (val) x[k] = val; else delete x[k]; }));
      cond.append(h("span", { class: "cchip" }, h("span", { class: "chip-k" }, label), v));
    }
    if (calc.refMmol !== null) cond.append(h("span", { class: "cchip calc" }, `Scale ${fmtMmol(calc.refMmol)}`));
    if (calc.concentration !== null) cond.append(h("span", { class: "cchip calc" }, `c = ${calc.concentration.toFixed(calc.concentration < 0.1 ? 3 : 2)} M`));
    if (calc.atomEconomy !== null) cond.append(h("span", { class: "cchip calc" }, `Atom economy ${calc.atomEconomy.toFixed(0)}%`));
    dataBox.append(cond);

    // reagents table
    const wrap = h("div", { class: "tbl-wrap" });
    const t = h("table", { class: "tbl" });
    t.append(h("thead", {}, h("tr", {}, ...["", "Compound", "MW", "eq", "n", "m", "V", "ρ / c", ""].map((x) => h("th", {}, x)))));
    const tb = h("tbody");
    for (const r of calc.rows) tb.append(reagentRow(r));
    if (!calc.rows.length) tb.append(h("tr", {}, h("td", { colspan: 9, class: "muted center" }, "No reagents yet — draw the scheme or use + Reagent")));
    t.append(tb); wrap.append(t);

    // products table
    const pt = h("table", { class: "tbl prod" });
    pt.append(h("thead", {}, h("tr", {}, ...["", "Product", "MW", "Theory n", "Theory m", "Isolated (mg)", "Yield", ""].map((x) => h("th", {}, x)))));
    const ptb = h("tbody");
    for (const p of calc.products) {
      const tr = h("tr");
      tr.append(thumbCell(p.src.smiles, () => openEditor(p.src.smiles ? String(p.src.smiles) : null, { title: "Edit product", onSave: ({ smiles }) => save((x) => { x.products![p.index].smiles = smiles; delete x.products![p.index].mw; }) })));
      const nameTd = h("td");
      const nm = h("div", { class: "cname ed" }, String(p.src.name || "") || "(unnamed)");
      editable(nm, String(p.src.name ?? ""), "text", (v) => save((x) => { x.products![p.index].name = v; }));
      nameTd.append(nm, p.formula ? h("div", { class: "cformula" }, p.formula) : "");
      tr.append(nameTd, h("td", {}, p.mw ? p.mw.toFixed(2) : "–"), h("td", {}, fmtMmol(p.theoryMmol)), h("td", {}, fmtMass(p.theoryMass)));
      const iso = h("td", { class: "ed num" }, p.src.mass_isolated !== undefined ? String(p.src.mass_isolated) : "—");
      editable(iso, String(p.src.mass_isolated ?? ""), "number", (v) => save((x) => { const pp = x.products![p.index]; if (v === "") delete pp.mass_isolated; else pp.mass_isolated = +v; delete pp.yield; }));
      tr.append(iso);
      const yv = p.yieldPct;
      tr.append(h("td", { class: "yield" + (yv === null || !isFinite(yv) ? "" : yv >= 70 ? " good" : yv >= 30 ? " mid" : " bad") }, yv !== null && isFinite(yv) ? yv.toFixed(0) + "%" : "–"));
      const mb = h("button", { class: "btn ghost small" }, "⋯");
      mb.onclick = () => popupMenu(mb, [
        { label: "Edit structure", action: () => openEditor(p.src.smiles ? String(p.src.smiles) : null, { title: "Edit product", onSave: ({ smiles }) => save((x) => { x.products![p.index].smiles = smiles; delete x.products![p.index].mw; }) }) },
        { label: "Insert characterization template", disabled: !p.src.smiles, action: () => setBody(insertIntoSection(f.body, /analytical|characteri/i, "Analytical Data", characterizationTemplate(String(p.src.smiles)))) },
        { label: "Copy characterization template", disabled: !p.src.smiles, action: async () => { await navigator.clipboard.writeText(characterizationTemplate(String(p.src.smiles))); toast("Copied (HRMS calcd, EA…)", "ok"); } },
        { label: "Next step from this product", action: () => nextStep(p.index) },
        { sep: true },
        { label: "Remove product", danger: true, action: () => save((x) => { x.products!.splice(p.index, 1); }) },
      ]);
      tr.append(h("td", { class: "act" }, mb));
      ptb.append(tr);
    }
    if (!calc.products.length) ptb.append(h("tr", {}, h("td", { colspan: 8, class: "muted center" }, "No product yet")));
    pt.append(ptb); wrap.append(pt);
    dataBox.append(wrap);
    for (const w of calc.warnings) dataBox.append(h("div", { class: "warn" }, "⚠ " + w));

    // actions
    const bar = h("div", { class: "toolbar" });
    const rb = h("button", { class: "btn" }, "＋ Reagent");
    rb.onclick = () => {
      const add = (role: Role) => (c: ElnCompound) => save((x) => { x.reactants!.push({ ...c, ...(role === "reactant" ? {} : { role }), eq: role === "solvent" ? undefined : c.eq ?? 1 }); });
      popupMenu(rb, [
        { label: "Draw structure…", action: () => openEditor(null, { title: "New reagent", saveLabel: "Add", onSave: ({ smiles }) => add("reactant")({ name: "", smiles }) }) },
        { label: "From name or SMILES…", action: () => addByName(add("reactant")) },
        { label: "Reagent / catalyst (above arrow)…", action: () => addByName(add("reagent")) },
        { label: "Catalyst…", action: () => addByName(add("catalyst")) },
        { label: "Solvent…", action: async () => { const v = await prompt("Solvent", "e.g. THF"); if (v) add("solvent")({ name: v }); } },
      ]);
    };
    bar.append(rb,
      h("button", { class: "btn", onclick: () => openEditor(null, { title: "New product", saveLabel: "Add", onSave: ({ smiles }) => save((x) => { x.products!.push({ name: "", smiles, eq: 1 }); }) }) }, "＋ Product"),
      h("button", { class: "btn", onclick: editScheme }, "Edit scheme"),
      h("button", { class: "btn", onclick: () => copyTable(calc) }, "Copy table"),
      h("button", { class: "btn", onclick: () => nextStep() }, "Next step →"));
    dataBox.append(bar);
  }

  function reagentRow(r: CalcRow): HTMLElement {
    const tr = h("tr", { class: `role-${r.role}` + (r.limiting ? " limiting" : "") });
    const at = (x: ElnData) => x.reactants![r.index];
    tr.append(thumbCell(r.src.smiles, () => openEditor(r.src.smiles ? String(r.src.smiles) : null, { title: "Edit structure", onSave: ({ smiles }) => save((x) => { at(x).smiles = smiles; delete at(x).mw; }) })));
    const nameTd = h("td");
    const nm = h("div", { class: "cname ed" }, String(r.src.name || "") || r.formula || "(unnamed)");
    editable(nm, String(r.src.name ?? ""), "text", (v) => save((x) => { at(x).name = v; }));
    nameTd.append(nm, h("div", { class: "cformula" }, [r.limiting ? "limiting" : r.role !== "reactant" ? r.role : "", r.src.name && r.formula ? r.formula : ""].filter(Boolean).join(" · ")));
    tr.append(nameTd, h("td", {}, r.mw ? r.mw.toFixed(2) : "–"));
    const numCell = (key: string, shown: string, raw: any) => {
      const td = h("td", { class: "ed num" }, shown);
      editable(td, raw === undefined || raw === null ? "" : String(raw), "number", (v) => save((x) => {
        const c = at(x);
        if (v === "") delete c[key]; else c[key] = +v;
        if (["mass", "volume", "mmol"].includes(key) && v !== "") {
          for (const o of ["mass", "volume", "mmol"]) if (o !== key) delete c[o];
          if (!r.limiting) { for (const rr of x.reactants!) delete rr.is_limiting; c.is_limiting = true; }
        }
      }));
      return td;
    };
    if (r.role === "solvent") {
      tr.append(h("td"), h("td"), h("td"), numCell("volume", r.volume !== null ? fmtVol(r.volume) : "—", r.src.volume), h("td"));
    } else {
      tr.append(numCell("eq", fmtEq(r), r.src.eq ?? 1), h("td", {}, fmtMmol(r.mmol)),
        numCell("mass", fmtMass(r.mass), r.src.mass ?? (r.mass !== null ? +r.mass.toFixed(2) : "")),
        numCell("volume", r.volume !== null ? fmtVol(r.volume) : "–", r.src.volume ?? (r.volume !== null ? +r.volume.toFixed(3) : "")));
      const dc = h("td", { class: "ed num", title: "Density (g/mL), or e.g. “2.5 M” for a solution" }, r.src.molarity ? `${r.src.molarity} M` : r.src.density ? `${r.src.density} g/mL` : "–");
      editable(dc, r.src.molarity ? `${r.src.molarity} M` : String(r.src.density ?? ""), "text", (v) => save((x) => {
        const c = at(x);
        delete c.molarity; delete c.density;
        const m = /^([\d.,]+)\s*(m|mol\/l)?$/i.exec(v.trim());
        if (!m) return;
        const val = parseFloat(m[1].replace(",", "."));
        if (m[2]) c.molarity = val; else c.density = val;
      }));
      tr.append(dc);
    }
    const mb = h("button", { class: "btn ghost small" }, "⋯");
    mb.onclick = () => popupMenu(mb, [
      ...(r.role !== "solvent" ? [{ label: "Set as limiting reagent", action: () => save((x) => { for (const rr of x.reactants!) delete rr.is_limiting; at(x).is_limiting = true; }) }] : []),
      ...(["reactant", "reagent", "catalyst", "solvent"] as Role[]).filter((ro) => ro !== r.role).map((ro) => ({ label: `Mark as ${ro}`, action: () => save((x) => { if (ro === "reactant") delete at(x).role; else at(x).role = ro; }) })),
      { label: "Purity (%)…", action: async () => { const v = await prompt("Purity (%)", "e.g. 97", String(r.src.purity ?? "")); if (v !== null) save((x) => { if (v) at(x).purity = parseFloat(v); else delete at(x).purity; }); } },
      { label: "MW manually…", action: async () => { const v = await prompt("Molecular weight (g/mol)", "e.g. 308.62 for NiBr₂·glyme", String(r.src.mw ?? "")); if (v !== null) save((x) => { if (v) at(x).mw = parseFloat(v); else delete at(x).mw; }); } },
      { label: "CAS / lot…", action: async () => { const v = await prompt("CAS number", "", String(r.src.cas ?? "")); if (v !== null) save((x) => { if (v) at(x).cas = v; else delete at(x).cas; }); } },
      { label: "Edit structure", action: () => openEditor(r.src.smiles ? String(r.src.smiles) : null, { title: "Edit structure", onSave: ({ smiles }) => save((x) => { at(x).smiles = smiles; delete at(x).mw; }) }) },
      { sep: true },
      { label: "Remove", danger: true, action: () => save((x) => { x.reactants!.splice(r.index, 1); }) },
    ]);
    tr.append(h("td", { class: "act" }, mb));
    return tr;
  }

  async function addByName(onOk: (c: ElnCompound) => void) {
    const v = await prompt("Add compound", "Name (e.g. benzaldehyde) or SMILES");
    if (!v) return;
    let smi: string | null = null;
    if (looksLikeSmiles(v)) { try { parseAny(v, "smiles"); smi = v; } catch { /* name */ } }
    if (!smi) { toast("Looking up " + v + "…"); smi = await resolveName(v); }
    if (!smi) { toast(`Could not resolve “${v}” — added by name only (enter the MW via ⋯)`, "info", 4000); onOk({ name: v }); return; }
    onOk({ name: smi === v ? "" : v, smiles: smi });
  }

  async function copyTable(calc: ReturnType<typeof calculateEln>) {
    const lines = ["Role\tCompound\tSMILES\tMW\teq\tmmol\tmass (mg)\tvolume (mL)"];
    for (const r of calc.rows) lines.push([r.role, r.src.name ?? "", r.src.smiles ?? "", r.mw?.toFixed(2) ?? "", r.eq ?? "", r.mmol?.toFixed(3) ?? "", r.mass?.toFixed(2) ?? "", r.volume?.toFixed(3) ?? ""].join("\t"));
    for (const p of calc.products) lines.push(["product", p.src.name ?? "", p.src.smiles ?? "", p.mw?.toFixed(2) ?? "", "", p.theoryMmol?.toFixed(3) ?? "", p.isoMass?.toFixed(2) ?? "", p.yieldPct !== null ? p.yieldPct.toFixed(1) + "%" : ""].join("\t"));
    await navigator.clipboard.writeText(lines.join("\n"));
    toast("Table copied — paste into Excel", "ok");
  }

  async function nextStep(idx = 0) {
    const calc = calculateEln(f.data);
    const p = calc.products[idx];
    if (!p?.src.smiles) { toast("Add a product structure first", "err"); return; }
    const d: ElnData = {
      project: f.data.project, previous: `[[${String(f.data.code ?? basename(f.path)).replace(/\.md$/, "")}]]`,
      reactants: [{ name: p.src.name || "", smiles: p.src.smiles, eq: 1, is_limiting: true, ...(p.isoMmol ? { mmol: +p.isoMmol.toFixed(3) } : {}) }],
      products: [],
    };
    await createExperiment(d);
  }
  async function newRun() {
    const d: ElnData = JSON.parse(JSON.stringify(f.data));
    for (const k of ["code", "date", "status", "started", "finished"]) delete d[k];
    for (const p of d.products ?? []) { delete p.mass_isolated; delete p.yield; delete p.mmol_isolated; }
    await createExperiment(d, String(f.data.title ?? ""));
  }

  // ---------------------------------------------------------------- lab book
  const EXP = /experimental|procedure/i, WORK = /work-?up|purification/i, ANALYT = /analytical|characteri/i, CONC = /conclusion/i, OBS = /observ|experimental/i;
  const lbBtn = (label: string, title: string, fn: () => void) => lbBar.append(h("button", { class: "lb-btn", title, onclick: fn }, label));
  lbBtn("➕ Step", "Numbered step with reagent phrases and time", () => stepDialog("Experimental", EXP));
  lbBtn("👁 Observe", "Observation", () => observeDialog());
  lbBtn("⏱ Time", "Start / end time stamp", () => {
    const running = f.data.status === "Running";
    setBody(insertIntoSection(f.body, EXP, "Experimental", `(${running ? "End" : "Start"}: ${nowHM()})`, { date: true }));
    if (!running) save((x) => { x.status = "Running"; x.started ??= localStamp(); });
  });
  lbBtn("📷 Photo", "Take or choose a photo", () => addPhoto());
  lbBtn("📎 Attach", "Attach files: spectra (JCAMP-DX), Excel/CSV tables, PDFs, images or any other file. They are kept with the experiment and shown in the notes.", () => attachFiles());
  lbBtn("🧪 Work-up", "Work-up / purification step", () => stepDialog("Work-up/Purification", WORK));
  lbBtn("📊 Characterization", "Insert NMR / HRMS / EA template for the product", () => {
    const p = f.data.products?.find((x) => x.smiles);
    if (!p) { toast("Add a product structure first", "err"); return; }
    setBody(insertIntoSection(f.body, ANALYT, "Analytical Data", characterizationTemplate(String(p.smiles))));
  });
  lbBtn("🏁 Conclusion", "Conclusion with yield", () => conclusionDialog());

  async function stepDialog(title: string, section: RegExp) {
    const calc = calculateEln(f.data);
    const ta = h("textarea", { class: "inp", rows: 4, placeholder: "e.g. To a solution of … in THF was added … dropwise at 0 °C." });
    const chips = h("div", { class: "phrase-chips" });
    for (const r of calc.rows) {
      const ph = reagentPhrase(r);
      if (!ph) continue;
      chips.append(h("button", { class: "chip", title: "Insert at cursor", onclick: () => insertAt(ta, ph) }, ph));
    }
    const ts = h("input", { type: "checkbox", checked: true });
    const body = h("div", {}, chips.childElementCount ? h("div", { class: "lbl" }, "Tap a reagent to insert its phrase:") : "", chips, ta,
      h("label", { class: "check" }, ts, " add time stamp"));
    if (!(await dialog(title + " — new step", body, [{ label: "Cancel", value: false }, { label: "Insert", value: true, primary: true }], { wide: true }))) return;
    const txt = ta.value.trim();
    if (!txt) return;
    const n = nextStepNo(f.body, section);
    setBody(insertIntoSection(f.body, section, title, `${n}. ${txt}${ts.checked ? ` (${nowHM()})` : ""}`, { date: true }));
  }
  async function observeDialog() {
    const v = await prompt("Observation", "e.g. colour change to deep red; gas evolution");
    if (v) setBody(insertIntoSection(f.body, OBS, "Experimental", `- *Observation (${nowHM()}):* ${v}`, { date: true }));
  }
  async function conclusionDialog() {
    const calc = calculateEln(f.data);
    const p = calc.products[0];
    let def = "";
    if (p && p.isoMass !== null) def = `${p.src.name || "The product"} was obtained (${fmtMass(p.isoMass)}, ${fmtMmol(p.isoMmol)}${p.yieldPct !== null ? `, ${p.yieldPct.toFixed(0)}%` : ""}) as a `;
    const v = await prompt("Conclusion", "Outcome, yield, appearance…", def);
    if (v) setBody(insertIntoSection(f.body, CONC, "Conclusion", v));
  }
  async function addPhoto() {
    const [file] = await pickFiles("image/*", false, true);
    if (!file) return;
    try {
      const blob = await downscale(file, 1600);
      const d = new Date();
      const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}-${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}${String(d.getSeconds()).padStart(2, "0")}`;
      const name = `${safeName(String(f.data.code ?? "photo"))}-${stamp}.jpg`;
      const mdir = mediaDirFor(f.path);
      await app.store.mkdir(mdir);
      await app.store.write(join(mdir, name), blob);
      mediaFiles.set(name, join(mdir, name));
      const u = URL.createObjectURL(blob); objectUrls.push(u); imgCache.set(name, u);
      const cap = await prompt("Photo caption", "e.g. reaction mixture after 2 h", "");
      setBody(insertIntoSection(f.body, EXP, "Experimental", `![[${name}]]\n*Photo (${nowHM()})${cap ? ": " + cap : ""}*`, { date: true }));
      toast("Photo saved to " + mediaDirFor(f.path), "ok");
    } catch (e: any) { toast("Could not add the photo: " + (e?.message ?? e), "err"); }
  }

  async function uniquePath(dir: string, name: string) {
    let p = join(dir, name), n = 1;
    const dot = name.lastIndexOf(".");
    while (await app.store.exists(p)) p = join(dir, dot > 0 ? `${name.slice(0, dot)}-${n++}${name.slice(dot)}` : `${name}-${n++}`);
    return p;
  }
  async function attachFiles() {
    const files = await pickFiles("", true);
    if (!files.length) return;
    const dir = mediaDirFor(f.path);
    await app.store.mkdir(dir);
    const parts: string[] = [];
    for (const file of files) {
      try {
        const p = await uniquePath(dir, safeName(file.name));
        await app.store.write(p, file);
        const name = basename(p);
        mediaFiles.set(name, p);
        if (attachKind(name) === "image") { const u = URL.createObjectURL(file); objectUrls.push(u); imgCache.set(name, u); }
        parts.push(attachMarkdown(name));
      } catch (e: any) { toast(`Could not attach ${file.name}: ${e?.message ?? e}`, "err"); }
    }
    if (parts.length) { setBody(insertIntoSection(f.body, ANALYT, "Analytical Data", parts.join("\n\n"), { date: true })); toast(`${parts.length} file${parts.length > 1 ? "s" : ""} attached in ${dir}`, "ok"); }
  }
  async function annotateImage(name: string) {
    const p = mediaFiles.get(basename(name)) ?? mediaFiles.get(name);
    if (!p) { toast("Image file not found", "err"); return; }
    const host = h("div");
    const ann = await mountAnnotator(host, await app.store.readBlob(p), (label) => prompt(label, "Text on the image"));
    const ok = await dialog("Annotate " + basename(p) + " (the original is kept)", host, [{ label: "Cancel", value: false }, { label: "Save annotated copy", value: true, primary: true }], { wide: true });
    try {
      if (!ok || !ann.changed()) return;
      const blob = await ann.toBlob();
      const out = await uniquePath(dirname(p), stem(basename(p)) + "-annotated.png");
      await app.store.write(out, blob);
      const nm = basename(out);
      mediaFiles.set(nm, out);
      const u = URL.createObjectURL(blob); objectUrls.push(u); imgCache.set(nm, u);
      const re = new RegExp(`!\\[\\[${name.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}(\\|[^\\]]*)?\\]\\]`);
      const m = re.exec(f.body);
      setBody(m ? f.body.slice(0, m.index + m[0].length) + `\n![[${nm}]]` + f.body.slice(m.index + m[0].length) : insertIntoSection(f.body, EXP, "Experimental", `![[${nm}]]`, { date: true }));
    } finally { ann.destroy(); }
  }
  /** Show chem-attach blocks and ![[x.jdx/xlsx/pdf]] embeds; make images and file links clickable. */
  function hydrateNotes() {
    for (const box of Array.from(notesView.querySelectorAll<HTMLElement>(".md-attach"))) {
      const o = parseAttachBlock(box.dataset.src ?? "");
      const p = mediaFiles.get(basename(o.file)) ?? mediaFiles.get(o.file);
      if (!p) { box.innerHTML = `<span class="md-missing">📎 ${o.file} (not found next to this experiment)</span>`; continue; }
      void app.store.readBlob(p).then(async (b) => renderAttachment(box, basename(p), await b.arrayBuffer(), fileActions(p, b), { caption: o.caption, height: o.height, width: o.width }))
        .catch((e) => { box.textContent = `${o.file}: ${e?.message ?? e}`; });
    }
    for (const img of Array.from(notesView.querySelectorAll<HTMLImageElement>("img[data-name]"))) {
      img.style.cursor = "pointer";
      img.onclick = (ev) => { ev.stopPropagation(); popupMenu(ev, [{ label: "✏️ Annotate a copy", action: () => void annotateImage(img.dataset.name!) }, { label: "Open full size", action: () => window.open(img.src, "_blank") }]); };
    }
    for (const a of Array.from(notesView.querySelectorAll<HTMLAnchorElement>("a.md-file"))) {
      a.onclick = async (ev) => {
        ev.preventDefault(); ev.stopPropagation();
        const p = mediaFiles.get(basename(a.dataset.file!)) ?? mediaFiles.get(a.dataset.file!);
        if (!p) { toast("File not found", "err"); return; }
        const b = await app.store.readBlob(p);
        const acts = fileActions(p, b);
        (acts.open ?? acts.download)?.();
      };
    }
  }
  function fileActions(p: string, b: Blob): AttachActions {
    const st = app.store as Store & { openExternal?: (path: string) => Promise<void> };
    return {
      open: st.openExternal ? () => { st.openExternal!(p).catch((e) => toast("Could not open: " + (e?.message ?? e), "err")); } : undefined,
      download: () => download(basename(p), b),
      annotate: attachKind(p) === "image" ? () => void annotateImage(basename(p)) : undefined,
      copied: (m) => toast(m + ". Paste it into Excel.", "ok"),
    };
  }

  // ---------------------------------------------------------------- notes
  let editing = false;
  const saveBody = debounce(() => save(), 700);
  const toggle = h("button", { class: "btn small" }, "Edit notes");
  notesHead.append(h("h3", {}, "Lab book"), h("div", { class: "spacer" }), h("span", { class: "muted small" }, "Markdown · saved automatically"), toggle);
  toggle.onclick = () => setEditing(!editing);
  notesView.addEventListener("dblclick", () => setEditing(true));
  notesEdit.addEventListener("input", () => { f.body = notesEdit.value; autosize(); saveBody(); });
  notesEdit.addEventListener("blur", () => saveBody.flush());
  function setEditing(v: boolean) {
    editing = v;
    if (!v) { saveBody.flush(); drawNotes(); }
    notesEdit.value = f.body;
    notesEdit.classList.toggle("hidden", !v);
    notesView.classList.toggle("hidden", v);
    toggle.textContent = v ? "Done" : "Edit notes";
    if (v) { autosize(); notesEdit.focus(); }
  }
  const autosize = () => { notesEdit.style.height = "auto"; notesEdit.style.height = Math.max(300, notesEdit.scrollHeight + 4) + "px"; };
  function drawNotes() { notesView.innerHTML = renderMarkdown(f.body, (n) => imgCache.get(n) ?? imgCache.get(basename(n)) ?? null) || `<p class="muted">Empty — double-click to write.</p>`; hydrateNotes(); }
  function setBody(b: string) {
    f.body = b;
    if (editing) { notesEdit.value = b; autosize(); } else drawNotes();
    save();
    toast("Added to the lab book", "ok", 1500);
  }

  drawData();
  drawNotes();
}


// ---------------------------------------------------------------- helpers
function reagentPhrase(r: CalcRow): string {
  const name = r.src.name || r.formula || "";
  if (!name) return "";
  if (r.role === "solvent") return r.volume ? `${name} (${fmtVol(r.volume)})` : name;
  const eq = r.eq !== null ? (r.role === "catalyst" && r.eq < 1 ? `${+(r.eq * 100).toFixed(1)} mol%` : `${+r.eq.toFixed(2)} eq.`) : "";
  if (r.src.molarity && r.volume !== null) return `${name} solution (${r.src.molarity} M, ${fmtVol(r.volume)}, ${fmtMmol(r.mmol)}, ${eq})`;
  const parts = [r.mass !== null ? fmtMass(r.mass) : "", r.src.density && r.volume !== null ? fmtVol(r.volume) : "", r.mmol !== null ? fmtMmol(r.mmol) : "", eq].filter(Boolean);
  return parts.length ? `${name} (${parts.join(", ")})` : name;
}

function insertAt(ta: HTMLTextAreaElement, text: string) {
  const s = ta.selectionStart ?? ta.value.length, e = ta.selectionEnd ?? s;
  ta.value = ta.value.slice(0, s) + text + ta.value.slice(e);
  ta.focus(); ta.selectionStart = ta.selectionEnd = s + text.length;
}

function thumbCell(smiles: any, onEdit: () => void): HTMLElement {
  const td = h("td", { class: "thumb", title: "Double-click to draw / edit" });
  td.innerHTML = smiles ? structSvg(String(smiles), { maxHeight: 46, maxWidth: 90, padding: 2 }) || "?" : `<span class="muted">＋</span>`;
  onDouble(td, onEdit);
  return td;
}

/** Double-click with the mouse, double-tap on touch. */
function onDouble(el: HTMLElement, fn: () => void) {
  let last = 0;
  el.addEventListener("dblclick", (e) => { e.preventDefault(); fn(); });
  el.addEventListener("pointerup", (e) => {
    if (e.pointerType === "mouse") return;
    const now = Date.now();
    if (now - last < 350) { last = 0; fn(); } else last = now;
  });
}

/** Double-click (or tap on touch) to edit a value in place. */
function editable(cell: HTMLElement, raw: string, type: "text" | "number", commit: (v: string) => void) {
  const start = (e: Event) => {
    e.preventDefault(); e.stopPropagation();
    if (cell.querySelector("input")) return;
    const old = cell.innerHTML;
    cell.replaceChildren();
    const inp = h("input", { type: "text", class: "cell-inp", value: raw });
    inp.inputMode = type === "number" ? "decimal" : "text";
    cell.append(inp); inp.focus(); inp.select();
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return; done = true;
      const v = inp.value.trim().replace(type === "number" ? "," : "\u0000", ".");
      if (!ok || v === raw) { cell.innerHTML = old; return; }
      if (type === "number" && v !== "" && !isFinite(+v)) { cell.innerHTML = old; toast("Please enter a number", "err"); return; }
      commit(v);
    };
    inp.addEventListener("keydown", (ev) => { ev.stopPropagation(); if (ev.key === "Enter") finish(true); if (ev.key === "Escape") finish(false); });
    inp.addEventListener("blur", () => finish(true));
  };
  cell.addEventListener("dblclick", start);
  cell.addEventListener("pointerup", (e) => { if (e.pointerType !== "mouse") start(e); });
}

export async function downscale(file: File, max: number): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error("not an image")); img.src = url; });
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("encode failed"))), "image/jpeg", 0.85));
  } finally { URL.revokeObjectURL(url); }
}

