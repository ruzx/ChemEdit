// Games: Reaction Flash, Synthesis by Design, Chem ASAP (draw it / name it / spot the group).
import { h, structSvg, esc } from "../ui";
import { app } from "../state";
import { MOLECULES, FLASH, SYNTH, FG_CLASSES, type FlashCard, type Molecule, type SynthLevel } from "./data";
import { ChemEditor } from "../../../src/editor/editor";
import { parseAny, docToSmiles, computeProperties } from "../../../src/chem/index";

// ---------------------------------------------------------------- scores
type Scores = Record<string, number>;
const loadScores = (): Scores => { try { return JSON.parse(localStorage.getItem("ce.scores") || "{}"); } catch { return {}; } };
const best = (k: string) => loadScores()[k] ?? 0;
function record(k: string, v: number): boolean {
  const s = loadScores();
  if (v <= (s[k] ?? 0)) return false;
  s[k] = v; try { localStorage.setItem("ce.scores", JSON.stringify(s)); } catch { /* */ }
  return true;
}
const shuffle = <T,>(a: T[]): T[] => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const canon = (s: string) => { try { return docToSmiles(parseAny(s), { stereo: false }); } catch { return ""; } };
const pic = (smi: string, max = 150, w = 260) => structSvg(smi, { maxHeight: max, maxWidth: w });

let cleanup: (() => void) | null = null;
export function stopGames() { cleanup?.(); cleanup = null; }

// ---------------------------------------------------------------- hub
export function gamesView(root: HTMLElement, sub: string) {
  stopGames();
  if (sub === "flash") return flashGame(root);
  if (sub === "synth") return synthLevels(root);
  if (sub.startsWith("synth/")) return synthGame(root, +sub.slice(6));
  if (sub === "draw") return drawGame(root);
  if (sub === "name") return quizGame(root, "name");
  if (sub === "fg") return quizGame(root, "fg");
  const done = synthDone();
  root.append(
    h("div", { class: "view-head" }, h("h2", {}, "Chemistry games"), h("div", { class: "spacer" }), h("span", { class: "muted small" }, "Everything works offline")),
    h("div", { class: "game-grid" },
      gameCard("⚡", "Reaction Flash", "Starting material + reagents → pick the product. 48 reactions from Grignard to Suzuki, with a one-line why after each one.", "#/games/flash", `Best: ${best("flash")}`),
      gameCard("🧭", "Synthesis by Design", "Plan multistep routes: choose the right reagents step by step, from styrene to ibuprofen. Wrong choices explain what would really happen.", "#/games/synth", `${done.size}/${SYNTH.length} routes solved`),
      gameCard("✏️", "Chem ASAP · Draw it", "A name appears — draw the structure before the clock runs out. Checked by canonical SMILES (abbreviations like Ph and OMe count).", "#/games/draw", `Best: ${best("draw")}`),
      gameCard("🏷", "Chem ASAP · Name it", "Structure on screen, four names, eight seconds. Streaks multiply your score.", "#/games/name", `Best: ${best("name")}`),
      gameCard("🔍", "Chem ASAP · Spot the group", "Classify the main functional group: ester, amide, nitrile, heteroarene… against the clock.", "#/games/fg", `Best: ${best("fg")}`),
    ),
  );
}
function gameCard(icon: string, title: string, text: string, href: string, meta: string) {
  return h("a", { class: "game-card", href }, h("div", { class: "game-icon" }, icon), h("div", { class: "game-title" }, title), h("p", {}, text), h("div", { class: "game-meta" }, meta));
}
function gameHead(root: HTMLElement, title: string) {
  const stats = h("div", { class: "game-stats" });
  root.append(h("div", { class: "view-head" }, h("a", { class: "btn ghost", href: "#/games" }, "← Games"), h("h2", {}, title), h("div", { class: "spacer" }), stats));
  return stats;
}
function levelPicker(onPick: (lvl: number) => void, label = "Difficulty") {
  return h("div", { class: "lvl-pick" }, h("span", { class: "muted" }, label + ":"),
    ...[["All", 0], ["Basic", 1], ["Intermediate", 2], ["Advanced", 3]].map(([l, v]) => h("button", { class: "btn", onclick: () => onPick(v as number) }, l as string)));
}

// ---------------------------------------------------------------- timer
function timer(el: HTMLElement, seconds: number, onEnd: () => void) {
  const t0 = performance.now();
  let raf = 0, stopped = false;
  const bar = h("div", { class: "tbar" }, h("div", { class: "tbar-fill" }));
  el.replaceChildren(bar);
  const fill = bar.firstChild as HTMLElement;
  const tick = () => {
    if (stopped) return;
    const left = Math.max(0, seconds - (performance.now() - t0) / 1000);
    fill.style.width = (100 * left / seconds) + "%";
    fill.classList.toggle("low", left < seconds * 0.25);
    if (left <= 0) { stopped = true; onEnd(); return; }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return { stop: () => { stopped = true; cancelAnimationFrame(raf); return Math.max(0, seconds - (performance.now() - t0) / 1000); } };
}

// ================================================================ Reaction Flash
function flashGame(root: HTMLElement) {
  const stats = gameHead(root, "⚡ Reaction Flash");
  const body = h("div", { class: "game-body" });
  root.append(body);
  body.append(h("div", { class: "game-intro" },
    h("p", {}, "10 reactions per round, 20 s each. Faster answers score more."),
    levelPicker((l) => start(l)),
    h("p", { class: "muted small" }, "Or study at your own pace:"),
    h("button", { class: "btn", onclick: () => study() }, "📖 Flashcards (no timer)")));

  function reactionStrip(c: FlashCard, product: string | null) {
    const parts = c.sm.split(".");
    const strip = h("div", { class: "rx" });
    parts.forEach((p, i) => { if (i) strip.append(h("div", { class: "rx-plus" }, "+")); strip.append(h("div", { class: "rx-mol", html: pic(p, 130, 220) })); });
    strip.append(h("div", { class: "rx-arrow" }, h("div", { class: "rx-cond" }, c.reagents), h("div", { class: "rx-line" })));
    strip.append(product ? h("div", { class: "rx-mol", html: pic(product, 130, 220) }) : h("div", { class: "rx-q" }, "?"));
    return strip;
  }

  function start(level: number) {
    const pool = shuffle(FLASH.filter((c) => !level || c.level === level)).slice(0, 10);
    let i = 0, score = 0, correct = 0;
    const missed: FlashCard[] = [];
    const next = () => {
      if (i >= pool.length) return end();
      const c = pool[i++];
      body.replaceChildren();
      stats.textContent = `Question ${i}/${pool.length} · Score ${score}`;
      const tEl = h("div");
      body.append(tEl, reactionStrip(c, null));
      const opts = shuffle([c.answer, ...c.wrong]);
      const grid = h("div", { class: "opt-grid" });
      const fb = h("div", { class: "feedback" });
      let answered = false;
      const tm = timer(tEl, 20, () => answer(null));
      function answer(pick: string | null) {
        if (answered) return; answered = true;
        const left = tm.stop();
        const ok = pick === c.answer;
        if (ok) { correct++; score += 100 + Math.round(left * 5); } else missed.push(c);
        grid.querySelectorAll<HTMLElement>(".opt").forEach((o) => {
          o.classList.add("done");
          if (o.dataset.smi === c.answer) o.classList.add("right"); else if (o.dataset.smi === pick) o.classList.add("wrong");
        });
        fb.className = "feedback " + (ok ? "ok" : "no");
        fb.innerHTML = `<div class="fb-text"><b>${ok ? "Correct!" : pick === null ? "Time's up." : "Not quite."}</b> <span class="fb-name">${esc(c.name)}</span> — ${esc(c.why)}</div>`;
        fb.append(h("button", { class: "btn primary", onclick: next }, i >= pool.length ? "See results" : "Next →"));
        stats.textContent = `Question ${i}/${pool.length} · Score ${score}`;
      }
      for (const o of opts) grid.append(h("button", { class: "opt", "data-smi": o, html: pic(o, 120, 220), onclick: () => answer(o) }));
      body.append(grid, fb);
    };
    const end = () => {
      const rec = record("flash", score);
      body.replaceChildren(h("div", { class: "game-end" },
        h("div", { class: "big" }, score), h("p", {}, `${correct}/${pool.length} correct${rec ? " · 🏆 new best!" : ` · best ${best("flash")}`}`),
        missed.length ? h("div", { class: "review" }, h("h3", {}, "Review"), ...missed.map((c) => h("div", { class: "review-item" }, reactionStrip(c, c.answer), h("p", {}, h("b", {}, c.name + ": "), c.why)))) : h("p", {}, "Flawless! 🎉"),
        h("div", { class: "row" }, h("button", { class: "btn primary", onclick: () => start(level) }, "Play again"), h("a", { class: "btn", href: "#/games" }, "Other games"))));
    };
    next();
  }

  function study() {
    const deck = shuffle(FLASH);
    let i = 0;
    const show = () => {
      const c = deck[i];
      stats.textContent = `Card ${i + 1}/${deck.length}`;
      body.replaceChildren();
      const strip = reactionStrip(c, null);
      const info = h("div", { class: "feedback hidden" });
      const reveal = h("button", { class: "btn primary", onclick: () => {
        strip.replaceWith(reactionStrip(c, c.answer));
        info.classList.remove("hidden"); info.innerHTML = `<div class="fb-text"><b>${esc(c.name)}</b> — ${esc(c.why)}</div>`; reveal.remove();
      } }, "Reveal product");
      body.append(strip, info, h("div", { class: "row" },
        h("button", { class: "btn", disabled: i === 0, onclick: () => { i--; show(); } }, "← Prev"), reveal,
        h("button", { class: "btn", onclick: () => { i = (i + 1) % deck.length; show(); } }, "Next →")));
    };
    show();
  }
}

// ================================================================ Synthesis by Design
const synthDone = (): Set<number> => { try { return new Set(JSON.parse(localStorage.getItem("ce.synth") || "[]")); } catch { return new Set(); } };
const synthStars = (): Record<number, number> => { try { return JSON.parse(localStorage.getItem("ce.synthStars") || "{}"); } catch { return {}; } };

function synthLevels(root: HTMLElement) {
  gameHead(root, "🧭 Synthesis by Design");
  const stars = synthStars();
  const grid = h("div", { class: "lvl-grid" });
  SYNTH.forEach((l, i) => grid.append(h("a", { class: "lvl-card", href: "#/games/synth/" + i },
    h("div", { class: "lvl-route", html: `${pic(l.start, 60, 90)}<span class="lvl-arrow">⟶</span>${pic(l.target, 60, 120)}` }),
    h("div", { class: "lvl-title" }, `${i + 1}. ${l.title}`),
    h("div", { class: "lvl-meta" }, `${l.steps.length} steps · ${["", "basic", "intermediate", "advanced"][l.level]}`, h("span", { class: "stars" }, "★".repeat(stars[i] ?? 0) + "☆".repeat(3 - (stars[i] ?? 0)))))));
  root.append(h("p", { class: "muted" }, "Choose the reagents for each step. Each route allows 3 mistakes; a hint costs points."), grid);
}

function synthGame(root: HTMLElement, idx: number) {
  if (!SYNTH[idx]) { app.go("#/games/synth"); return; }
  const L: SynthLevel = SYNTH[idx];
  const stats = gameHead(root, `🧭 ${L.title}`);
  const body = h("div", { class: "game-body" });
  root.append(body);
  let step = 0, hearts = 3, score = 0, mistakes = 0;
  const made: string[] = [L.start];

  function route() {
    const r = h("div", { class: "route" });
    made.forEach((smi, i) => {
      if (i) r.append(h("div", { class: "route-arrow" }, h("div", { class: "rx-cond" }, L.steps[i - 1].correct), h("div", { class: "rx-line" })));
      r.append(h("div", { class: "route-mol" + (i === made.length - 1 ? " cur" : "") }, h("div", { html: pic(smi, 110, 180) }), h("div", { class: "route-name" }, i === 0 ? L.startName : L.steps[i - 1].productName)));
    });
    if (step < L.steps.length) {
      const unknown = L.steps.length - 1 - step;
      if (unknown > 0) r.append(h("div", { class: "route-arrow ghost" }, h("div", { class: "rx-line" })), h("div", { class: "route-mol unknown", title: `${unknown} more intermediate${unknown > 1 ? "s" : ""}` }, "?", h("div", { class: "route-name" }, `${unknown} intermediate${unknown > 1 ? "s" : ""}`)));
      r.append(h("div", { class: "route-arrow ghost" }, h("div", { class: "rx-line" })), h("div", { class: "route-mol target" }, h("div", { html: pic(L.target, 110, 180) }), h("div", { class: "route-name" }, "target: " + L.targetName)));
    }
    return r;
  }

  function draw(msg?: { ok: boolean; text: string }) {
    stats.innerHTML = `Step ${Math.min(step + 1, L.steps.length)}/${L.steps.length} · ${"❤️".repeat(hearts)}${"🤍".repeat(3 - hearts)} · ${score} pts`;
    const rt = route();
    body.replaceChildren(h("p", { class: "muted" }, L.story), rt);
    requestAnimationFrame(() => { rt.scrollLeft = rt.scrollWidth; });
    if (step >= L.steps.length) return win();
    if (hearts <= 0) return lose();
    const s = L.steps[step];
    const fb = h("div", { class: "feedback" + (msg ? (msg.ok ? " ok" : " no") : " hidden") }, msg?.text ?? "");
    const opts = h("div", { class: "reagent-grid" });
    for (const o of shuffle(s.options)) {
      const b = h("button", { class: "reagent", onclick: () => {
        if (o === s.correct) { score += 100; made.push(s.product); step++; draw({ ok: true, text: `✓ ${s.correct} → ${s.productName}` }); }
        else { hearts--; mistakes++; score = Math.max(0, score - 40); b.disabled = true; b.classList.add("wrong");
          fb.className = "feedback no"; fb.textContent = "✗ " + (s.wrongWhy?.[o] ?? "That doesn't lead to the target."); stats.innerHTML = `Step ${step + 1}/${L.steps.length} · ${"❤️".repeat(hearts)}${"🤍".repeat(3 - hearts)} · ${score} pts`;
          if (hearts <= 0) setTimeout(() => draw(), 900); }
      } }, o);
      opts.append(b);
    }
    const hint = h("button", { class: "btn ghost", onclick: () => { score = Math.max(0, score - 20); hint.replaceWith(h("div", { class: "hint" }, "💡 " + s.hint)); } }, "💡 Hint (−20)");
    body.append(h("h3", {}, `Step ${step + 1}: which conditions?`), opts, fb, hint);
  }
  function win() {
    const st = mistakes === 0 ? 3 : mistakes === 1 ? 2 : 1;
    const done = synthDone(); done.add(idx); localStorage.setItem("ce.synth", JSON.stringify([...done]));
    const stars = synthStars(); stars[idx] = Math.max(stars[idx] ?? 0, st); localStorage.setItem("ce.synthStars", JSON.stringify(stars));
    body.append(h("div", { class: "game-end" }, h("div", { class: "big" }, "★".repeat(st) + "☆".repeat(3 - st)), h("p", {}, `Route complete — ${score} points.`),
      h("div", { class: "row" }, idx + 1 < SYNTH.length ? h("a", { class: "btn primary", href: "#/games/synth/" + (idx + 1) }, "Next route →") : null,
        h("button", { class: "btn", onclick: () => { step = 0; hearts = 3; score = 0; mistakes = 0; made.splice(1); draw(); } }, "Replay"),
        h("a", { class: "btn", href: "#/games/synth" }, "All routes"))));
  }
  function lose() {
    body.append(h("div", { class: "game-end" }, h("p", {}, "Out of hearts. The correct reagents were:"),
      h("ol", {}, ...L.steps.map((s) => h("li", {}, `${s.correct} → ${s.productName}`))),
      h("div", { class: "row" }, h("button", { class: "btn primary", onclick: () => { step = 0; hearts = 3; score = 0; mistakes = 0; made.splice(1); draw(); } }, "Try again"), h("a", { class: "btn", href: "#/games/synth" }, "All routes"))));
  }
  draw();
}

// ================================================================ Chem ASAP · Draw it
function drawGame(root: HTMLElement) {
  const stats = gameHead(root, "✏️ Draw it ASAP");
  const body = h("div", { class: "game-body" });
  root.append(body);
  body.append(h("div", { class: "game-intro" }, h("p", {}, "8 molecules. Draw each one before time runs out (90 s basic, 120 s advanced). Press Check (or Ctrl+Enter) when ready."), levelPicker((l) => start(l))));
  let editor: ChemEditor | null = null;
  cleanup = () => { editor?.destroy(); editor = null; };

  function start(level: number) {
    const pool = shuffle(MOLECULES.filter((m) => (!level || m.level === level) && m.level <= 3)).slice(0, 8);
    let i = 0, score = 0, solved = 0;
    const results: Array<{ m: Molecule; ok: boolean; drawn: string }> = [];
    let tm: { stop: () => number } | null = null;
    const next = () => {
      cleanup?.();
      if (i >= pool.length) return end();
      const m = pool[i++];
      const target = canon(m.smiles);
      const secs = m.level === 3 ? 120 : 90;
      body.replaceChildren();
      stats.textContent = `${i}/${pool.length} · Score ${score}`;
      const tEl = h("div");
      const prompt = h("div", { class: "draw-prompt" }, "Draw: ", h("b", {}, m.name));
      const fb = h("div", { class: "feedback hidden" });
      const host = h("div", { class: "draw-host" });
      const hintBtn = h("button", { class: "btn ghost" }, "💡 Formula (−30)");
      const check = h("button", { class: "btn primary" }, "Check");
      const skip = h("button", { class: "btn" }, "Skip");
      body.append(tEl, prompt, host, h("div", { class: "row" }, hintBtn, h("div", { class: "spacer" }), skip, check), fb);
      let penalty = 0, finished = false;
      editor = new ChemEditor(host, { onSubmit: () => doCheck() });
      hintBtn.onclick = () => { try { const p = computeProperties(parseAny(m.smiles), "all"); hintBtn.replaceWith(h("span", { class: "hint", html: "Formula: " + (p?.formulaHtml ?? "?") })); penalty += 30; } catch { /* */ } };
      const finish = (ok: boolean, drawn: string, why: string) => {
        if (finished) return; finished = true;
        const left = tm?.stop() ?? 0;
        if (ok) { solved++; score += Math.max(10, 100 + Math.round(left * 2) - penalty); }
        results.push({ m, ok, drawn });
        fb.className = "feedback " + (ok ? "ok" : "no");
        fb.innerHTML = `<div class="fb-text">${ok ? `<b>Correct!</b> ${esc(m.name)}` : `<b>${esc(why)}</b> This is ${esc(m.name)}:`}</div>`;
        if (!ok) fb.append(h("div", { class: "fb-pic", html: pic(m.smiles, 120) }));
        fb.append(h("button", { class: "btn primary", onclick: next }, i >= pool.length ? "Results" : "Next →"));
        check.disabled = skip.disabled = true;
        stats.textContent = `${i}/${pool.length} · Score ${score}`;
      };
      const doCheck = () => {
        if (finished || !editor) return;
        if (editor.isEmpty()) { fb.className = "feedback no"; fb.textContent = "Draw something first."; return; }
        let drawn = "";
        try { drawn = docToSmiles(editor.getDoc(), { stereo: false }); } catch { /* */ }
        if (drawn === target) return finish(true, drawn, "");
        // partial feedback without giving the answer away
        let msg = "Not the same molecule.";
        try {
          const a = computeProperties(editor.getDoc(), "all"), b = computeProperties(parseAny(m.smiles), "all");
          if (a && b && a.formula === b.formula) msg = "Right formula, wrong connectivity — an isomer.";
          else if (a && b) msg = `You drew ${a.formula}; the target has a different formula.`;
        } catch { /* */ }
        fb.className = "feedback no"; fb.textContent = msg + " Keep trying!";
        penalty += 10;
      };
      check.onclick = doCheck;
      skip.onclick = () => finish(false, "", "Skipped.");
      tm = timer(tEl, secs, () => finish(false, "", "Time's up!"));
    };
    const end = () => {
      cleanup?.();
      const rec = record("draw", score);
      body.replaceChildren(h("div", { class: "game-end" }, h("div", { class: "big" }, score), h("p", {}, `${solved}/${pool.length} drawn correctly${rec ? " · 🏆 new best!" : ` · best ${best("draw")}`}`),
        h("div", { class: "review-grid" }, ...results.map((r) => h("div", { class: "review-mol " + (r.ok ? "ok" : "no") }, h("div", { html: pic(r.m.smiles, 90, 150) }), h("div", {}, (r.ok ? "✓ " : "✗ ") + r.m.name)))),
        h("div", { class: "row" }, h("button", { class: "btn primary", onclick: () => start(level) }, "Play again"), h("a", { class: "btn", href: "#/games" }, "Other games"))));
    };
    next();
  }
}

// ================================================================ Chem ASAP · Name it / Spot the group
function quizGame(root: HTMLElement, mode: "name" | "fg") {
  const stats = gameHead(root, mode === "name" ? "🏷 Name it ASAP" : "🔍 Spot the group");
  const body = h("div", { class: "game-body" });
  root.append(body);
  const N = 15, SECS = mode === "name" ? 8 : 7;
  body.append(h("div", { class: "game-intro" }, h("p", {}, `${N} structures, ${SECS} s each. Streaks multiply your points (×2 after 3, ×3 after 6).`), levelPicker((l) => start(l))));
  let tm: { stop: () => number } | null = null;
  cleanup = () => { tm?.stop(); };

  function start(level: number) {
    const pool = shuffle(MOLECULES.filter((m) => !level || m.level === level)).slice(0, N);
    let i = 0, score = 0, streak = 0, right = 0;
    const next = () => {
      if (i >= pool.length) return end();
      const m = pool[i++];
      let options: string[];
      let answer: string;
      if (mode === "name") {
        answer = m.name;
        const same = shuffle(MOLECULES.filter((x) => x !== m && (x.fg === m.fg || Math.abs(x.level - m.level) <= 1)));
        options = shuffle([m.name, ...same.slice(0, 3).map((x) => x.name)]);
      } else {
        answer = m.fg;
        options = shuffle([m.fg, ...shuffle(FG_CLASSES.filter((f) => f !== m.fg)).slice(0, 3)]);
      }
      body.replaceChildren();
      const mult = streak >= 6 ? 3 : streak >= 3 ? 2 : 1;
      stats.textContent = `${i}/${pool.length} · Score ${score}${streak >= 3 ? ` · 🔥 ×${mult}` : ""}`;
      const tEl = h("div");
      const grid = h("div", { class: "name-grid" });
      body.append(tEl, h("div", { class: "quiz-mol", html: pic(m.smiles, 190, 380) }), grid);
      let done = false;
      const pick = (o: string | null) => {
        if (done) return; done = true;
        const left = tm?.stop() ?? 0;
        const ok = o === answer;
        if (ok) { right++; streak++; score += Math.round((50 + left * 10) * (streak >= 6 ? 3 : streak >= 3 ? 2 : 1)); } else streak = 0;
        grid.querySelectorAll<HTMLButtonElement>("button").forEach((b) => { b.disabled = true; if (b.dataset.v === answer) b.classList.add("right"); else if (b.dataset.v === o) b.classList.add("wrong"); });
        setTimeout(next, ok ? 650 : 1500);
      };
      for (const o of options) grid.append(h("button", { class: "name-opt", "data-v": o, onclick: () => pick(o) }, o));
      tm = timer(tEl, SECS, () => pick(null));
    };
    const key = mode;
    const end = () => {
      const rec = record(key, score);
      body.replaceChildren(h("div", { class: "game-end" }, h("div", { class: "big" }, score), h("p", {}, `${right}/${pool.length} right${rec ? " · 🏆 new best!" : ` · best ${best(key)}`}`),
        h("div", { class: "row" }, h("button", { class: "btn primary", onclick: () => start(level) }, "Play again"), h("a", { class: "btn", href: "#/games" }, "Other games"))));
    };
    next();
  }
}
