// ChemGame: Transform Link, Route Forge, Mystery Molecule, Group Bingo.
// Every game starts at once; the difficulty switch in the header works mid-game.
import { h, structSvg, esc, toast } from "../../pwa/src/ui";
import { MOLECULES, TRANSFORMS, ROUTES, GROUPS, type Transform, type Molecule, type RouteLevel } from "./data";
import { ICON } from "./icons";
import { ChemEditor } from "../../src/editor/editor";
import { parseAny, docToSmiles, computeProperties } from "../../src/chem/index";
import { analyse } from "../../src/chem/analysis";

// ---------------------------------------------------------------- helpers
type Store = Record<string, any>;
const load = (k: string): Store => { try { return JSON.parse(localStorage.getItem("arcade." + k) || "{}"); } catch { return {}; } };
const save = (k: string, v: Store) => { try { localStorage.setItem("arcade." + k, JSON.stringify(v)); } catch { /* private mode */ } };
const best = (k: string) => (load("best")[k] ?? 0) as number;
function record(k: string, v: number): boolean { const b = load("best"); if (v <= (b[k] ?? 0)) return false; b[k] = v; save("best", b); return true; }
const shuffle = <T,>(a: T[]): T[] => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const canon = (s: string) => { try { return docToSmiles(parseAny(s), { stereo: false }); } catch { return ""; } };
const pic = (smi: string, max = 120, w = 220) => structSvg(smi, { maxHeight: max, maxWidth: w });
const go = (r: string) => { location.hash = r; };

let cleanup: (() => void) | null = null;
export function stopGame() { cleanup?.(); cleanup = null; }

// ---------------------------------------------------------------- difficulty (shared by all games, remembered)
const LEVELS: Array<[string, number]> = [["Mixed", 0], ["Foundation", 1], ["Core", 2], ["Advanced", 3]];
let LEVEL = (() => { const v = Number(localStorage.getItem("arcade.level") ?? 0); return [0, 1, 2, 3].includes(v) ? v : 0; })();
const levelName = () => LEVELS.find(([, v]) => v === LEVEL)![0];
/** does an item of difficulty `l` fit the current setting? (Advanced also accepts Core where content is scarce) */
const fits = (l: number, scarce = false) => !LEVEL || l === LEVEL || (scarce && LEVEL === 3 && l === 2);

function head(root: HTMLElement, icon: string, title: string, onLevel?: () => void) {
  const stats = h("div", { class: "g-stats" });
  const row = h("div", { class: "g-head" }, h("a", { class: "btn ghost", href: "#/" }, "← Games"), h("span", { class: "g-ico", html: icon }), h("h2", {}, title), h("div", { class: "spacer" }));
  if (onLevel) {
    const seg = h("div", { class: "seg", role: "group", "aria-label": "Difficulty" });
    for (const [label, v] of LEVELS) seg.append(h("button", { class: "seg-b" + (LEVEL === v ? " on" : ""), "data-v": String(v), onclick: () => {
      if (LEVEL === v) return;
      LEVEL = v;
      try { localStorage.setItem("arcade.level", String(v)); } catch { /* */ }
      seg.querySelectorAll<HTMLElement>(".seg-b").forEach((b) => b.classList.toggle("on", b.dataset.v === String(v)));
      onLevel();
    } }, label));
    row.append(seg);
  }
  root.append(row, h("div", { class: "g-statrow" }, stats));
  return stats;
}

function stopwatch(el: HTMLElement) {
  const t0 = Date.now();
  const tick = () => { const s = Math.floor((Date.now() - t0) / 1000); el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  tick();
  const id = window.setInterval(tick, 1000);
  const stop = () => { clearInterval(id); return (Date.now() - t0) / 1000; };
  const prev = cleanup; cleanup = () => { stop(); prev?.(); };
  return { stop };
}

// ---------------------------------------------------------------- hub
export function hub(root: HTMLElement) {
  const stars = load("routeStars");
  root.append(
    h("div", { class: "hub-hero" }, h("h1", {}, "ChemGame"), h("p", {}, "Four quick learning games for organic chemistry — for classes, revision and self-study. Tap one to start; change the difficulty any time inside the game.")),
    h("div", { class: "hub-grid" },
      card(ICON.link, "Transform Link", "Starting materials, conditions and products are shuffled on a board. Link each triple that belongs together.", "#/link", `Best ${best("link")}`),
      card(ICON.route, "Route Forge", "Put reagent cards in the right order, run the route, and see exactly where it breaks.", "#/forge", `${Object.keys(stars).length}/${ROUTES.length} routes forged`),
      card(ICON.mystery, "Mystery Molecule", "Draw the hidden molecule from clues — formula, unsaturation, functional groups. Extra clues cost points.", "#/mystery", `Best ${best("mystery")}`),
      card(ICON.bingo, "Group Bingo", "Mark every functional group each molecule contains on your 4×4 card. Complete a line to win.", "#/bingo", `Best ${best("bingo")}`),
    ),
  );
}
function card(icon: string, title: string, text: string, href: string, meta: string) {
  return h("a", { class: "hub-card", href }, h("div", { class: "hub-ico", html: icon }), h("div", { class: "hub-title" }, title), h("p", {}, text), h("div", { class: "hub-foot" }, h("span", { class: "hub-meta" }, meta), h("span", { class: "hub-play" }, "Play ▸")));
}

// ================================================================ Transform Link
export function linkGame(root: HTMLElement) {
  const BOARDS = 3;
  let board = 0, total = 0, linkedNow = 0;
  const stats = head(root, ICON.link, "Transform Link", () => {
    if (board > BOARDS) return;
    if (linkedNow === 0) { board--; deal(); toast(`New board — ${levelName()}`); }
    else toast(`Next board will be ${levelName()}`);
  });
  const body = h("div", { class: "g-body" });
  root.append(body, h("p", { class: "g-help" }, "Pick one starting material, one set of conditions and one product that belong together — in any order."));
  const timeEl = h("span");
  const sw = stopwatch(timeEl);

  function pickBoard(): Transform[] {
    const pool = TRANSFORMS.filter((t) => fits(t.level, true));
    for (let attempt = 0; attempt < 200; attempt++) {
      const out: Transform[] = []; const seen = new Set<string>(), rg = new Set<string>();
      for (const t of shuffle(pool)) {
        const a = canon(t.sm), b = canon(t.answer);
        if (seen.has(a) || seen.has(b) || rg.has(t.reagents)) continue;
        seen.add(a); seen.add(b); rg.add(t.reagents); out.push(t);
        if (out.length === 4) return out;
      }
    }
    return shuffle(pool).slice(0, 4);
  }

  function deal() {
    board++;
    if (board > BOARDS) return end();
    const set = pickBoard();
    let mistakes = 0;
    linkedNow = 0;
    const sel: Record<"sm" | "rg" | "pr", number | null> = { sm: null, rg: null, pr: null };
    body.replaceChildren();
    const upd = () => stats.replaceChildren(`Board ${board}/${BOARDS} · ${levelName()} · score ${total} · mistakes ${mistakes} · `, timeEl);
    upd();
    const cols = { sm: h("div", { class: "lk-col" }), rg: h("div", { class: "lk-col mid" }), pr: h("div", { class: "lk-col" }) };
    const log = h("div", { class: "lk-log" });
    const items: Record<"sm" | "rg" | "pr", HTMLElement[]> = { sm: [], rg: [], pr: [] };
    const make = (kind: "sm" | "rg" | "pr", idx: number, content: HTMLElement) => { const el = h("button", { class: "lk-item lk-" + kind, onclick: () => choose(kind, idx) }, content); items[kind][idx] = el; return el; };
    shuffle(set.map((_, i) => i)).forEach((i) => cols.sm.append(make("sm", i, h("div", { class: "lk-pic", html: set[i].sm.split(".").map((s) => pic(s, 80, 150)).join('<span class="lk-plus">+</span>') }))));
    shuffle(set.map((_, i) => i)).forEach((i) => cols.rg.append(make("rg", i, h("div", { class: "lk-cond" }, set[i].reagents))));
    shuffle(set.map((_, i) => i)).forEach((i) => cols.pr.append(make("pr", i, h("div", { class: "lk-pic", html: pic(set[i].answer, 80, 150) }))));
    body.append(h("div", { class: "lk-board" }, h("div", { class: "lk-colhead" }, "Starting material"), h("div", { class: "lk-colhead" }, "Conditions"), h("div", { class: "lk-colhead" }, "Product"), cols.sm, cols.rg, cols.pr), log);

    function choose(kind: "sm" | "rg" | "pr", idx: number) {
      if (items[kind][idx].classList.contains("done")) return;
      sel[kind] = sel[kind] === idx ? null : idx;
      for (const k of ["sm", "rg", "pr"] as const) items[k].forEach((el, i) => el.classList.toggle("on", sel[k] === i));
      if (sel.sm === null || sel.rg === null || sel.pr === null) return;
      const ok = sel.sm === sel.rg && sel.rg === sel.pr;
      const picked = [items.sm[sel.sm], items.rg[sel.rg], items.pr[sel.pr]];
      if (ok) {
        linkedNow++;
        const t = set[sel.sm];
        picked.forEach((el) => { el.classList.remove("on"); el.classList.add("done", "c" + linkedNow); });
        log.prepend(h("div", { class: "lk-entry c" + linkedNow }, h("b", {}, t.name + ". "), t.why));
      } else {
        mistakes++;
        picked.forEach((el) => { el.classList.add("shake"); setTimeout(() => el.classList.remove("shake", "on"), 450); });
      }
      sel.sm = sel.rg = sel.pr = null;
      upd();
      if (linkedNow === 4) {
        const pts = Math.max(20, 100 - 15 * mistakes);
        total += pts; upd();
        log.prepend(h("div", { class: "g-banner ok" }, `Board cleared: +${pts}`, h("button", { class: "btn primary", onclick: deal }, board >= BOARDS ? "Results" : "Next board →")));
      }
    }
  }
  function end() {
    const secs = sw.stop();
    const rec = record("link", total);
    stats.textContent = `score ${total}`;
    body.replaceChildren(h("div", { class: "g-end" }, h("div", { class: "big" }, total), h("p", {}, `${BOARDS} boards in ${Math.round(secs)} s${rec ? " · new best!" : ` · best ${best("link")}`}`),
      h("div", { class: "row" }, h("button", { class: "btn primary", onclick: () => { root.replaceChildren(); linkGame(root); } }, "Play again"), h("a", { class: "btn", href: "#/" }, "All games"))));
  }
  deal();
}

// ================================================================ Route Forge
const routeStars = () => load("routeStars") as Record<number, number>;
/** first route that fits the difficulty, preferring unsolved ones */
function pickRoute(after = -1): number {
  const st = routeStars();
  const idx = ROUTES.map((_, i) => i).filter((i) => fits(ROUTES[i].level));
  const order = [...idx.filter((i) => i > after), ...idx.filter((i) => i <= after)];
  return order.find((i) => !st[i]) ?? order[0] ?? 0;
}

export function forgeLevels(root: HTMLElement) {
  head(root, ICON.route, "Route Forge — all routes", () => { root.replaceChildren(); forgeLevels(root); });
  const stars = routeStars();
  root.append(h("div", { class: "fg-grid" }, ...ROUTES.map((l, i) => h("a", { class: "fg-card" + (fits(l.level) ? "" : " dim"), href: "#/forge/" + i },
    h("div", { class: "fg-route", html: `${pic(l.start, 54, 90)}<span class="fg-dots">${"•".repeat(l.steps.length)}</span>${pic(l.target, 54, 120)}` }),
    h("div", { class: "fg-title" }, l.title),
    h("div", { class: "fg-meta" }, `${l.steps.length} steps · ${LEVELS[l.level][0]}`, h("span", { class: "stars" }, "◆".repeat(stars[i] ?? 0) + "◇".repeat(3 - (stars[i] ?? 0))))))));
}

export function forgeGame(root: HTMLElement, idx: number) {
  if (!Number.isFinite(idx) || !ROUTES[idx]) idx = pickRoute();
  const L: RouteLevel = ROUTES[idx];
  const stats = head(root, ICON.route, "Route Forge", () => {
    if (fits(L.level)) { toast(`${levelName()} — this route already fits`); return; }
    go("#/forge/" + pickRoute());
  });
  const body = h("div", { class: "g-body" });
  root.append(body);
  const n = L.steps.length;
  const decoys = shuffle(L.steps.flatMap((s) => s.options.filter((o) => o !== s.correct))).filter((d, i, a) => a.indexOf(d) === i && !L.steps.some((s) => s.correct === d)).slice(0, Math.min(4, n + 1));
  const deck = shuffle([...L.steps.map((s) => s.correct), ...decoys]);
  const slots: (string | null)[] = Array(n).fill(null);
  const locked: boolean[] = Array(n).fill(false);
  let runs = 0, hints = 0, solved = false, running = false;
  const reached: string[] = [];

  function draw(msg?: HTMLElement) {
    stats.replaceChildren(`Route ${idx + 1}/${ROUTES.length} (${LEVELS[L.level][0].toLowerCase()} route) · runs ${runs} · hints ${hints} · `, h("a", { href: "#/forge/list" }, "all routes"));
    body.replaceChildren(h("h3", { class: "fg-h" }, L.title), h("p", { class: "muted" }, L.story));
    const line = h("div", { class: "fg-line" });
    line.append(node(L.start, L.startName, "start"));
    slots.forEach((c, i) => {
      line.append(h("button", { class: "fg-slot" + (c ? " filled" : "") + (locked[i] ? " locked" : ""), disabled: solved || locked[i] || running, onclick: () => { if (c && !locked[i]) { slots[i] = null; reached.length = Math.min(reached.length, i); draw(); } } },
        h("span", { class: "fg-slotno" }, String(i + 1)), c ?? "tap a card"));
      line.append(i < n - 1 ? (reached[i] ? node(reached[i], L.steps[i].productName, "mid") : h("div", { class: "fg-node unknown" }, "?")) : node(L.target, L.targetName, solved ? "target done" : "target"));
    });
    body.append(h("div", { class: "fg-wrap" }, line));
    const left = new Map<string, number>();
    for (const s of slots) if (s) left.set(s, (left.get(s) ?? 0) + 1);
    const tray = h("div", { class: "fg-tray" });
    for (const c of deck) {
      const k = left.get(c) ?? 0;
      if (k > 0) { left.set(c, k - 1); continue; }
      tray.append(h("button", { class: "fg-chip", disabled: solved || running, onclick: () => { const e = slots.indexOf(null); if (e >= 0) { slots[e] = c; draw(); } } }, c));
    }
    if (!solved) body.append(h("div", { class: "fg-trayhead" }, "Reagent cards — more than you need"), tray,
      h("div", { class: "row" },
        h("button", { class: "btn ghost", onclick: hint, disabled: running || locked.every(Boolean) }, "Reveal one step"),
        h("div", { class: "spacer" }),
        h("button", { class: "btn", disabled: running, onclick: () => { for (let i = 0; i < n; i++) if (!locked[i]) slots[i] = null; reached.length = 0; draw(); } }, "Clear"),
        h("button", { class: "btn primary", disabled: running || slots.includes(null), onclick: run }, "Run route ▸")));
    if (msg) body.append(msg);
  }
  function node(smi: string, name: string, cls: string) {
    return h("div", { class: "fg-node " + cls }, h("div", { html: pic(smi, 90, 150) }), h("div", { class: "fg-name" }, name));
  }
  function hint() {
    const k = locked.findIndex((x, i) => !x && slots[i] !== L.steps[i].correct);
    const j = k >= 0 ? k : locked.findIndex((x) => !x);
    if (j < 0) return;
    hints++;
    const c = L.steps[j].correct;
    const other = slots.indexOf(c);
    if (other >= 0 && !locked[other]) slots[other] = null;
    slots[j] = c; locked[j] = true;
    draw(h("div", { class: "g-banner" }, `Step ${j + 1}: ${c} — ${L.steps[j].hint}`));
  }
  async function run() {
    runs++; running = true; reached.length = 0;
    for (let i = 0; i < n; i++) {
      const c = slots[i]!, s = L.steps[i];
      if (c === s.correct) {
        reached[i] = s.product;
        draw(h("div", { class: "g-banner ok" }, `Step ${i + 1} works: ${s.productName}`));
        await new Promise((r) => setTimeout(r, 450));
        continue;
      }
      running = false;
      const j = L.steps.findIndex((x) => x.correct === c);
      const why = s.wrongWhy?.[c] ?? L.steps.map((x) => x.wrongWhy?.[c]).find(Boolean);
      draw(h("div", { class: "g-banner no" }, j >= 0
        ? `Step ${i + 1} fails: ${c} is a real step of this route, but not here — the molecule isn't ready for it yet (it belongs at step ${j + 1}).`
        : `Step ${i + 1} fails: ${why ?? "that doesn't take this intermediate any closer to the target."}`));
      return;
    }
    running = false; solved = true;
    const st = runs === 1 && hints === 0 ? 3 : runs <= 2 && hints <= 1 ? 2 : 1;
    const stars = routeStars(); stars[idx] = Math.max(stars[idx] ?? 0, st); save("routeStars", stars);
    draw(h("div", { class: "g-end" }, h("div", { class: "big" }, "◆".repeat(st) + "◇".repeat(3 - st)), h("p", {}, `Route forged in ${runs} run${runs > 1 ? "s" : ""}${hints ? ` with ${hints} hint${hints > 1 ? "s" : ""}` : ""}.`),
      h("ol", { class: "fg-sum" }, ...L.steps.map((s) => h("li", {}, h("b", {}, s.correct), ` → ${s.productName}. `, h("span", { class: "muted" }, s.hint)))),
      h("div", { class: "row" }, h("a", { class: "btn primary", href: "#/forge/" + pickRoute(idx) }, "Next route →"), h("a", { class: "btn", href: "#/forge/list" }, "All routes"))));
  }
  draw();
}

// ================================================================ Mystery Molecule
export function mysteryGame(root: HTMLElement) {
  const ROUND = 6;
  let editor: ChemEditor | null = null;
  const killEditor = () => { editor?.destroy(); editor = null; };
  cleanup = killEditor;
  let i = 0, total = 0, doneCurrent = true;
  const used = new Set<string>();
  const results: Array<{ m: Molecule; pts: number }> = [];
  const stats = head(root, ICON.mystery, "Mystery Molecule", () => {
    if (i > ROUND) return;
    if (!doneCurrent) { i--; results.length = Math.min(results.length, i); next(); toast(`New molecule — ${levelName()}`); }
    else toast(`Next molecule will be ${levelName()}`);
  });
  const body = h("div", { class: "g-body" });
  root.append(body, h("p", { class: "g-help" }, "You start with the formula. Reveal more clues if you need them (−15 each); wrong checks cost 5. Stereochemistry is ignored; abbreviations like Ph or OMe are fine."));

  function clues(m: Molecule): Array<[string, string]> {
    const an = analyse(parseAny(m.smiles));
    const het = (an?.formula.match(/(N|O|S|P|F|Cl|Br|I)(\d*)/g) ?? []).join(" ");
    return [
      ["Formula", an?.formulaHtml ?? "?"],
      ["Rings + π bonds (DBE)", String(an?.dbe ?? "?")],
      ["Functional groups", m.groups.join(", ")],
      ["Rings · heteroatoms", `${an?.rings ?? "?"} ring${an?.rings === 1 ? "" : "s"} · ${het || "none"}`],
      ["Name starts with", esc(m.name.replace(/^[^A-Za-zα-ω]*/, "").slice(0, 3)) + "…"],
    ];
  }
  function pick(): Molecule {
    const pool = MOLECULES.filter((m) => fits(m.level) && !used.has(m.name));
    const m = shuffle(pool.length ? pool : MOLECULES.filter((x) => fits(x.level)))[0];
    used.add(m.name);
    return m;
  }
  function next() {
    killEditor();
    if (i >= ROUND) return end();
    const m = pick(); i++;
    const target = canon(m.smiles);
    const cl = clues(m);
    let shown = 1, wrong = 0;
    doneCurrent = false;
    body.replaceChildren();
    const clueBox = h("div", { class: "my-clues" });
    const fb = h("div", { class: "g-banner hidden" });
    const host = h("div", { class: "my-host" });
    const more = h("button", { class: "btn" }, "Next clue (−15)");
    const check = h("button", { class: "btn primary" }, "Check ✓");
    const give = h("button", { class: "btn ghost" }, "Give up");
    const upd = () => {
      stats.textContent = `Molecule ${i}/${ROUND} · ${levelName()} · score ${total}`;
      clueBox.replaceChildren(...cl.map(([k, v], n) => h("div", { class: "my-clue" + (n < shown ? "" : " locked") }, h("span", { class: "my-k" }, k), h("span", { class: "my-v", html: n < shown ? v : "••••" }))));
      more.disabled = shown >= cl.length || doneCurrent;
    };
    body.append(clueBox, host, h("div", { class: "row" }, more, h("div", { class: "spacer" }), give, check), fb);
    editor = new ChemEditor(host, { onSubmit: () => doCheck() });
    upd();
    more.onclick = () => { shown++; upd(); };
    const finish = (pts: number, text: string, ok: boolean) => {
      doneCurrent = true; total += pts; results.push({ m, pts });
      fb.className = "g-banner " + (ok ? "ok" : "no");
      fb.replaceChildren(h("div", { class: "fb-text", html: text }), h("div", { html: pic(m.smiles, 90, 160) }), h("button", { class: "btn primary", onclick: next }, i >= ROUND ? "Results" : "Next molecule →"));
      check.disabled = give.disabled = true; shown = cl.length; upd();
    };
    const doCheck = () => {
      if (doneCurrent || !editor) return;
      if (editor.isEmpty()) { fb.className = "g-banner no"; fb.textContent = "Draw something first."; return; }
      let drawn = "";
      try { drawn = docToSmiles(editor.getDoc(), { stereo: false }); } catch { /* */ }
      if (drawn === target) { const pts = Math.max(10, 100 - 15 * (shown - 1) - 5 * wrong); return finish(pts, `<b>Solved — ${esc(m.name)}</b> (+${pts})`, true); }
      wrong++;
      let msg = "Not it.";
      try {
        const a = computeProperties(editor.getDoc(), "all"), b = computeProperties(parseAny(m.smiles), "all");
        msg = a && b && a.formula === b.formula ? "Right formula — but a different isomer." : `Your drawing is ${a?.formula ?? "?"}.`;
      } catch { /* */ }
      fb.className = "g-banner no"; fb.textContent = msg + " (−5)";
    };
    check.onclick = doCheck;
    give.onclick = () => finish(0, `It was <b>${esc(m.name)}</b>.`, false);
  }
  function end() {
    killEditor();
    i = ROUND + 1;
    const rec = record("mystery", total);
    stats.textContent = `score ${total}`;
    body.replaceChildren(h("div", { class: "g-end" }, h("div", { class: "big" }, total), h("p", {}, rec ? "New best!" : `Best ${best("mystery")}`),
      h("div", { class: "rv-grid" }, ...results.map((r) => h("div", { class: "rv " + (r.pts ? "ok" : "no") }, h("div", { html: pic(r.m.smiles, 80, 140) }), h("div", {}, `${r.m.name} · ${r.pts}`)))),
      h("div", { class: "row" }, h("button", { class: "btn primary", onclick: () => { stopGame(); root.replaceChildren(); mysteryGame(root); } }, "Play again"), h("a", { class: "btn", href: "#/" }, "All games"))));
  }
  next();
}

// ================================================================ Group Bingo
export function bingoGame(root: HTMLElement) {
  const MAX = 25;
  const stats = head(root, ICON.bingo, "Group Bingo", () => toast(`Next molecules: ${levelName()}`));
  const body = h("div", { class: "g-body" });
  root.append(body, h("p", { class: "g-help" }, "Mark every group on your card that the molecule contains, then press Daub. Groups use the most specific name: an epoxide is not also an ether, a lactone counts as an ester, a phenol's ring is still an arene."));

  const freq = new Map<string, number>();
  for (const m of MOLECULES) if (!m.noBingo) for (const g of m.groups) freq.set(g, (freq.get(g) ?? 0) + 1);
  const grid = shuffle(shuffle(GROUPS.filter((g) => (freq.get(g) ?? 0) >= 3)).slice(0, 16));
  while (grid.length < 16) grid.push(shuffle(GROUPS.filter((g) => !grid.includes(g)))[0]);
  const daubed = new Set<number>(), picked = new Set<number>(), usedMol = new Set<string>();
  let turn = 0, score = 0, m: Molecule, over = false;

  const cardEl = h("div", { class: "bg-card" });
  const molEl = h("div", { class: "bg-mol" });
  const fb = h("div", { class: "bg-fb" });
  const daub = h("button", { class: "btn primary" }, "Daub ✓");
  body.append(h("div", { class: "bg-layout" }, h("div", {}, molEl, h("div", { class: "row" }, h("span", { class: "muted small" }, "Nothing on your card? Daub with no marks."), h("div", { class: "spacer" }), daub), fb), cardEl));
  const cells = grid.map((g, k) => h("button", { class: "bg-cell", onclick: () => { if (daubed.has(k) || over) return; picked.has(k) ? picked.delete(k) : picked.add(k); cells[k].classList.toggle("pick", picked.has(k)); } }, g));
  cardEl.append(...cells);
  const lines: number[][] = [];
  for (let r = 0; r < 4; r++) { lines.push([0, 1, 2, 3].map((c) => r * 4 + c)); lines.push([0, 1, 2, 3].map((c) => c * 4 + r)); }
  lines.push([0, 5, 10, 15], [3, 6, 9, 12]);

  function nextMol() {
    if (turn >= MAX) return end(false);
    const ok = (x: Molecule) => !x.noBingo && !usedMol.has(x.name) && x.groups.some((g) => grid.includes(g));
    const pool = MOLECULES.filter((x) => ok(x) && fits(x.level));
    const cand = pool.length ? pool : MOLECULES.filter(ok);
    if (!cand.length) return end(false);
    m = shuffle(cand)[0]; usedMol.add(m.name); turn++;
    molEl.innerHTML = `<div class="bg-name">Molecule ${turn}</div>` + pic(m.smiles, 170, 340);
    stats.textContent = `molecule ${turn}/${MAX} · ${levelName()} · score ${score}`;
  }
  daub.onclick = () => {
    if (over) return;
    let good = 0, bad = 0, miss = 0;
    grid.forEach((g, k) => {
      const has = m.groups.includes(g);
      if (picked.has(k)) {
        if (has) { daubed.add(k); cells[k].classList.add("daub"); good++; }
        else { bad++; cells[k].classList.add("bad"); setTimeout(() => cells[k].classList.remove("bad"), 900); }
      } else if (has && !daubed.has(k)) { miss++; cells[k].classList.add("miss"); setTimeout(() => cells[k].classList.remove("miss"), 1200); }
      cells[k].classList.remove("pick");
    });
    picked.clear();
    score += good * 10 - bad * 5 - miss * 3;
    fb.innerHTML = `<span class="muted">Previous:</span> <b>${esc(m.name)}</b> — ${esc(m.groups.join(", "))}<br><span class="muted">+${good * 10}${bad ? ` · −${bad * 5} wrong` : ""}${miss ? ` · −${miss * 3} missed` : ""}</span>`;
    const win = lines.find((l) => l.every((k) => daubed.has(k)));
    if (win) { win.forEach((k) => cells[k].classList.add("line")); return end(true); }
    nextMol();
  };
  function end(won: boolean) {
    over = true; daub.disabled = true;
    if (won) score += Math.max(50, 250 - 10 * turn);
    stats.textContent = `score ${score}`;
    const rec = won && record("bingo", score);
    fb.append(h("div", { class: "g-end" }, h("div", { class: "big" }, won ? "BINGO" : "Out of molecules"), h("p", {}, `${score} points after ${turn} molecules${rec ? " · new best!" : ""}`),
      h("div", { class: "row" }, h("button", { class: "btn primary", onclick: () => { root.replaceChildren(); bingoGame(root); } }, "New card"), h("a", { class: "btn", href: "#/" }, "All games"))));
  }
  nextMol();
}
