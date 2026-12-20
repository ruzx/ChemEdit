// Dashboard: everything at a glance, from the experiment notes (status board, projects, to-dos, recent changes).
import { h, toast, settings, dialog, pickFiles, prompt, download } from "./ui";
import { renderMarkdown } from "./md";
import { buildSupportingInfo } from "../../src/chem/si";
import { app } from "./state";
import { basename, stem, join, safeName } from "./store";
import { cachedExperiments, listExperiments, loadExperiment, saveExperiment, inboxFiles, fileInbox, mediaDirFor, insertIntoSection, nowHM, today, type ElnFile } from "./elnfile";
import { createExperiment, downscale } from "./elnview";
import { calculateEln } from "../../src/chem/eln";

const isDone = (s: string) => /complete/i.test(s);
const isFailed = (s: string) => /fail/i.test(s);
const isActive = (s: string) => /running|work|purif/i.test(s);
const statusOf = (f: ElnFile) => String(f.data.status ?? "Planned");

function yieldOf(f: ElnFile): number | null {
  try { const y = calculateEln(f.data).products[0]?.yieldPct; return y !== undefined && y !== null && isFinite(y) ? y : null; } catch { return null; }
}
/** What a completed experiment still lacks in its data: a yield. */
function missingData(f: ElnFile): string[] {
  if (!isDone(statusOf(f))) return [];
  return yieldOf(f) === null ? ["the product amount (no yield yet)"] : [];
}

export async function dashboardView(root: HTMLElement) {
  const head = h("div", { class: "view-head" }, h("h2", {}, "Dashboard"), h("div", { class: "spacer" }),
    h("button", { class: "btn", title: "Take a photo and put it straight into an experiment", onclick: () => quickPhoto() }, "📷 Photo to experiment"),
    h("button", { class: "btn primary", onclick: () => createExperiment({}) }, "＋ New experiment"));
  const inbox = h("div");
  const body = h("div", { class: "dash" });
  root.append(head, inbox, body);
  void drawInbox(inbox, settings().inboxAuto);
  let all = await cachedExperiments();
  const draw = () => drawDashboard(body, all);
  if (all.length) draw(); else body.append(h("div", { class: "spinner big" }));
  try { all = await listExperiments(); draw(); } catch (e) { if (!all.length) throw e; }
}

function drawDashboard(body: HTMLElement, all: ElnFile[]) {
  body.replaceChildren();
  if (!all.length) {
    body.append(h("div", { class: "empty", html: `<div class="empty-art">⚗</div><p>No experiments yet.</p><p class="muted">Create one in the Lab notebook; the dashboard fills in by itself.</p>` }));
    return;
  }
  // ---- totals
  const by = (pred: (s: string) => boolean) => all.filter((f) => pred(statusOf(f))).length;
  const yields = all.map(yieldOf).filter((y): y is number => y !== null);
  const avg = yields.length ? yields.reduce((a, b) => a + b, 0) / yields.length : null;
  const weekAgo = Date.now() - 7 * 864e5;
  body.append(h("div", { class: "kpis" },
    kpi(all.length, "experiments"), kpi(by(isActive), "running"), kpi(by((s) => /planned/i.test(s)), "planned"),
    kpi(by(isDone), "completed"), kpi(by(isFailed), "failed"), kpi(avg === null ? "–" : avg.toFixed(0) + "%", "average yield"),
    kpi(all.filter((f) => f.mtime > weekAgo).length, "changed this week")));

  // ---- status board (kanban)
  body.append(h("h3", { class: "calc-group" }, "Status board ", h("span", { class: "muted small" }, "drag a card to another column to change its status")));
  const board = h("div", { class: "kanban" });
  const cols = ["Planned", "Running", "Work-up", "Purification", "Completed", "Failed", "On hold"];
  for (const c of cols) {
    const items = all.filter((f) => statusOf(f).toLowerCase() === c.toLowerCase()).slice(0, 30);
    const col = h("div", { class: "kanban-col" }, h("div", { class: "kanban-head" }, `${c} `, h("span", { class: "muted" }, String(all.filter((f) => statusOf(f).toLowerCase() === c.toLowerCase()).length))));
    for (const f of items) col.append(expCard(f));
    col.addEventListener("dragover", (e) => { e.preventDefault(); col.classList.add("over"); });
    col.addEventListener("dragleave", () => col.classList.remove("over"));
    col.addEventListener("drop", async (e) => {
      e.preventDefault(); col.classList.remove("over");
      const f = all.find((x) => x.path === e.dataTransfer?.getData("text/x-chemedit-exp"));
      if (!f || statusOf(f) === c) return;
      try {
        const full = await loadExperiment(f.path);
        full.data.status = c;
        await saveExperiment(full);
        f.data.status = c; f.mtime = Date.now();
        drawDashboard(body, all);
        toast(`${String(f.data.code ?? stem(basename(f.path)))} → ${c}`, "ok");
      } catch (err: any) { toast("Could not change the status: " + (err?.message ?? err), "err"); }
    });
    board.append(col);
  }
  body.append(board);

  // ---- projects
  const projects = new Map<string, ElnFile[]>();
  for (const f of all) { const p = String(f.data.project ?? "").trim() || "(no project)"; (projects.get(p) ?? projects.set(p, []).get(p)!).push(f); }
  body.append(h("h3", { class: "calc-group" }, "Projects"));
  const pgrid = h("div", { class: "proj-grid" });
  for (const [name, list] of [...projects].sort((a, b) => b[1].length - a[1].length)) {
    const done = list.filter((f) => isDone(statusOf(f))).length, failed = list.filter((f) => isFailed(statusOf(f))).length, active = list.filter((f) => isActive(statusOf(f))).length;
    const ys = list.map(yieldOf).filter((y): y is number => y !== null);
    const best = ys.length ? Math.max(...ys) : null;
    const last = list.reduce((m, f) => Math.max(m, f.mtime), 0);
    const pct = (n: number) => `${(100 * n) / list.length}%`;
    const bar = h("div", { class: "proj-bar", title: `${done} completed · ${active} running · ${failed} failed · ${list.length - done - active - failed} other` },
      h("span", { class: "ok", style: `width:${pct(done)}` }), h("span", { class: "act", style: `width:${pct(active)}` }), h("span", { class: "bad", style: `width:${pct(failed)}` }));
    const missing = list.filter((f) => missingData(f).length).length;
    pgrid.append(h("div", { class: "proj-card" },
      h("div", { class: "proj-name" }, name),
      h("div", { class: "proj-meta muted small" }, `${list.length} experiments · best yield ${best === null ? "–" : best.toFixed(0) + "%"}${last ? " · last change " + new Date(last).toLocaleDateString() : ""}`),
      bar,
      missing ? h("div", { class: "proj-warn small" }, `${missing} completed without a yield`) : "",
      h("div", { class: "proj-actions" },
        h("a", { class: "btn small", href: "#/eln" }, "Experiments"),
        name !== "(no project)" ? h("a", { class: "btn small", href: "#/routes/" + encodeURIComponent(name) }, "Route map") : "",
        h("button", { class: "btn small", title: "Supporting Information draft from the completed experiments of this project", onclick: () => siDraft(name === "(no project)" ? "" : name, list) }, "SI draft"))));
  }
  body.append(pgrid);

  // ---- to do: completed without a yield, running or planned experiments nobody touched for a while
  const todo: HTMLElement[] = [];
  const twoWeeks = Date.now() - 14 * 864e5;
  for (const f of all) {
    const miss = missingData(f);
    if (miss.length) todo.push(todoRow(f, "Completed: add " + miss.join(", ")));
    else if (isActive(statusOf(f)) && f.mtime && f.mtime < weekAgo) todo.push(todoRow(f, "Running for over a week without changes: update the status?"));
    else if (/planned/i.test(statusOf(f)) && f.mtime && f.mtime < twoWeeks) todo.push(todoRow(f, "Planned over two weeks ago: start it, or put it on hold?"));
  }
  if (todo.length) {
    body.append(h("h3", { class: "calc-group" }, "To do"));
    body.append(h("div", { class: "eln-list" }, ...todo.slice(0, 40)));
  }

  // ---- recent activity
  body.append(h("h3", { class: "calc-group" }, "Recently changed"));
  body.append(h("div", { class: "eln-list" }, ...[...all].sort((a, b) => b.mtime - a.mtime).slice(0, 12).map((f) => todoRow(f, `${statusOf(f)}${f.mtime ? " · " + new Date(f.mtime).toLocaleString() : ""}`))));
}

function kpi(v: string | number, label: string) { return h("div", { class: "kpi" }, h("div", { class: "kpi-v" }, String(v)), h("div", { class: "kpi-l" }, label)); }
function expCard(f: ElnFile) {
  const y = yieldOf(f);
  return h("a", { class: "kanban-card", href: "#/eln/" + encodeURIComponent(f.path), draggable: "true",
    ondragstart: (e: DragEvent) => { e.dataTransfer?.setData("text/x-chemedit-exp", f.path); (e.currentTarget as HTMLElement).classList.add("drag"); },
    ondragend: (e: DragEvent) => (e.currentTarget as HTMLElement).classList.remove("drag") },
    h("b", {}, String(f.data.code ?? stem(basename(f.path)))), " ", h("span", {}, String(f.data.title ?? "")),
    h("div", { class: "muted small" }, [f.data.project, y !== null ? y.toFixed(0) + "%" : ""].filter(Boolean).join(" · ")));
}
function todoRow(f: ElnFile, what: string) {
  return h("a", { class: "eln-row", href: "#/eln/" + encodeURIComponent(f.path) },
    h("div", { class: "eln-row-main" }, h("div", { class: "eln-row-code" }, String(f.data.code ?? stem(basename(f.path)))),
      h("div", { class: "eln-row-title" }, String(f.data.title ?? "")), h("div", { class: "eln-row-meta" }, what)));
}


// ---------------------------------------------------------------- inbox
/** Inbox banner: files waiting in the inbox folder; files whose name has an experiment code are filed (automatically if enabled). */
async function drawInbox(box: HTMLElement, auto: boolean) {
  const dir = settings().inboxFolder || "ELN/Inbox";
  let names = await inboxFiles();
  if (!names.length) { box.replaceChildren(); return; }
  if (auto) {
    try {
      const r = await fileInbox();
      if (r.filed.length) toast(`Filed ${r.filed.length} file${r.filed.length > 1 ? "s" : ""} from ${dir}: ` + r.filed.slice(0, 4).map((x) => `${x.name} → ${x.code}`).join(", ") + (r.filed.length > 4 ? " …" : ""), "ok", 7000);
      names = r.left;
    } catch (e: any) { toast("Could not file the inbox: " + (e?.message ?? e), "err"); }
  }
  if (!names.length) { box.replaceChildren(); return; }
  const prefix = settings().codePrefix || "EXP";
  box.replaceChildren(h("div", { class: "inbox-banner" },
    h("b", {}, `📥 ${names.length} file${names.length > 1 ? "s" : ""} in “${dir}”`),
    h("span", { class: "muted small" }, auto ? ` without an experiment code in the name (e.g. ${prefix}-012_1H.jdx). Rename them, or open them from Structures.` : " waiting to be filed by the experiment code in their names."),
    h("span", { class: "spacer" }),
    h("button", { class: "btn small", onclick: async () => { await drawInbox(box, true); } }, "File now")));
}

/** Photo straight into an experiment: pick the experiment (in-progress ones first), take or choose the photo. */
async function quickPhoto() {
  let list = await cachedExperiments();
  if (!list.length) list = await listExperiments();
  if (!list.length) { toast("No experiments yet", "err"); return; }
  const rank = (f: ElnFile) => (isActive(statusOf(f)) ? 0 : /planned/i.test(statusOf(f)) ? 1 : 2);
  list = [...list].sort((a, b) => rank(a) - rank(b) || b.mtime - a.mtime).slice(0, 40);
  const pick = await new Promise<ElnFile | null>((res) => {
    const body = h("div", { class: "qp-list" }, ...list.map((f) => h("button", { class: "qp-item", onclick: () => { res(f); document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); } },
      h("b", {}, String(f.data.code ?? stem(basename(f.path)))), " ", String(f.data.title ?? ""), h("span", { class: "muted small" }, " · " + statusOf(f)))));
    void dialog("Photo for which experiment?", body, [{ label: "Cancel", value: null }]).then(() => res(null));
  });
  if (!pick) return;
  const [file] = await pickFiles("image/*", false, true);
  if (!file) return;
  try {
    const blob = await downscale(file, 1600);
    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}-${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}${String(d.getSeconds()).padStart(2, "0")}`;
    const code = String(pick.data.code ?? stem(basename(pick.path)));
    const dir = mediaDirFor(pick.path);
    const name = `${code.replace(/[\\/:*?"<>|]/g, "-")}-${stamp}.jpg`;
    await app.store.mkdir(dir);
    await app.store.write(join(dir, name), blob);
    const cap = await prompt("Photo caption", "e.g. reaction mixture after 2 h", "");
    const full = await loadExperiment(pick.path);
    full.body = insertIntoSection(full.body, /experimental|procedure/i, "Experimental", `![[${name}]]\n*Photo (${nowHM()})${cap ? ": " + cap : ""}*`, { date: true });
    await saveExperiment(full);
    toast(`Photo added to ${code}`, "ok");
  } catch (e: any) { toast("Could not add the photo: " + (e?.message ?? e), "err"); }
}

// ---------------------------------------------------------------- Supporting Information draft
async function siDraft(project: string, list: ElnFile[]) {
  const done = list.filter((f) => isDone(statusOf(f)));
  if (!done.length) { toast(`No completed experiments${project ? " in " + project : ""}`, "err"); return; }
  const full = await Promise.all(done.map((f) => loadExperiment(f.path)));
  full.sort((a, b) => String(a.data.code ?? "").localeCompare(String(b.data.code ?? ""), undefined, { numeric: true }));
  const md = buildSupportingInfo(full.map((f) => ({ code: String(f.data.code ?? stem(basename(f.path))), data: f.data, body: f.body })),
    { title: `Supporting Information${project ? ": " + project : ""}`, author: settings().userName || undefined, date: today() });
  await app.store.mkdir("SI");
  const base = safeName(`SI ${project || "all"} ${today()}`);
  let path = join("SI", base + ".md"), n = 2;
  while (await app.store.exists(path)) path = join("SI", `${base} ${n++}.md`);
  await app.store.write(path, md);
  const view = h("div", { class: "md-view si-preview", html: renderMarkdown(md, () => null) });
  const copyWord = async () => {
    const html = `<html><body>${view.innerHTML}</body></html>`;
    try { await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([md], { type: "text/plain" }) })]); toast("Copied: paste into Word", "ok"); }
    catch { await navigator.clipboard.writeText(md); toast("Copied as text", "ok"); }
  };
  const r = await dialog(`SI draft saved as ${path}`, h("div", {}, h("p", { class: "muted small" }, "Fill in the [ ] gaps and check every number. The note is in your files (SI folder) and opens in Obsidian too."), view),
    [{ label: "Download .md", value: "md" }, { label: "Copy for Word", value: "word", primary: true }, { label: "Close", value: null }], { wide: true });
  if (r === "word") await copyWord();
  else if (r === "md") download(basename(path), md, "text/markdown");
}
