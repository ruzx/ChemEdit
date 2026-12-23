// Command search (Ctrl+K): pages, actions, files, experiments and, while drawing, every tool and command of the editor.
import { h } from "./ui";

export interface Command { group: string; label: string; hint?: string; keywords?: string; run: () => void }

/** How well `q` fits `text`: 0 = not at all. Whole start > start of a word > inside > letters in order. */
export function fit(q: string, text: string): number {
  const t = text.toLowerCase(), s = q.toLowerCase().trim();
  if (!s) return 1;
  const near = 1 - Math.min(t.length, 100) / 1000; // shorter names first
  if (t.startsWith(s)) return 5 * near;
  const at = t.indexOf(s);
  if (at > 0) return (/[a-z0-9]/.test(t[at - 1]) ? 3 : 4) * near;
  const words = s.split(/\s+/);
  if (words.length > 1 && words.every((w) => t.includes(w))) return 2.5 * near;
  if (s.length < 2) return 0;
  let i = -1, gaps = 0;
  for (const c of s) { if (c === " ") continue; const n = t.indexOf(c, i + 1); if (n < 0) return 0; if (i >= 0) gaps += n - i - 1; i = n; }
  return gaps > s.length * 3 ? 0 : near / (1 + gaps / 10);
}
export function rank(q: string, list: Command[]): Command[] {
  return list.map((c, i) => ({ c, i, s: Math.max(fit(q, c.label), 0.8 * fit(q, c.group + " " + c.label), c.keywords ? 0.7 * fit(q, c.keywords) : 0) }))
    .filter((x) => x.s > 0).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.c);
}

let close: (() => void) | null = null;
export const paletteOpen = () => !!close;
/** `more` (files, experiments) is added when it arrives, so the box itself opens at once. */
export function openPalette(commands: Command[], more?: Promise<Command[]>) {
  if (close) { close(); return; }
  const back0 = document.activeElement as HTMLElement | null;
  let all = commands, shown: Command[] = [], cur = 0;
  const inp = h("input", { class: "inp pal-inp", placeholder: "Search commands, files and experiments…", spellcheck: false, role: "combobox", "aria-expanded": "true", "aria-controls": "pal-list", "aria-label": "Search commands" });
  const list = h("div", { class: "pal-list", id: "pal-list", role: "listbox" });
  // the class keeps the editor's own Esc handling away while the box is open
  const back = h("div", { class: "app-dlg-back pal-back" }, h("div", { class: "pal", role: "dialog", "aria-label": "Command search" }, inp, list));
  const mark = () => {
    [...list.children].forEach((el, i) => { el.classList.toggle("on", i === cur); el.setAttribute("aria-selected", String(i === cur)); });
    (list.children[cur] as HTMLElement | undefined)?.scrollIntoView({ block: "nearest" });
    if (list.children[cur]?.id) inp.setAttribute("aria-activedescendant", list.children[cur].id); else inp.removeAttribute("aria-activedescendant");
  };
  const draw = () => {
    shown = rank(inp.value, all).slice(0, 40);
    list.replaceChildren(...shown.map((c, i) => h("div", { class: "pal-item", role: "option", id: "pal-" + i, onclick: () => go(i), onpointermove: () => { if (cur !== i) { cur = i; mark(); } } },
      h("span", { class: "pal-group" }, c.group), h("span", { class: "pal-label" }, c.label), c.hint ? h("kbd", {}, c.hint) : null)));
    if (!shown.length) list.append(h("div", { class: "pal-none muted" }, "Nothing found"));
    mark();
  };
  const go = (i: number) => { const c = shown[i]; if (!c) return; close?.(); c.run(); };
  const key = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.isComposing) return;
    if (e.key === "Escape") { e.preventDefault(); close?.(); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (shown.length) { cur = (cur + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length; mark(); } }
    else if (e.key === "Enter") { e.preventDefault(); go(cur); }
    else if (e.key === "Tab") e.preventDefault();
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); close?.(); }
  };
  close = () => { back.remove(); close = null; back0?.focus?.(); };
  back.addEventListener("keydown", key);
  back.addEventListener("pointerdown", (e) => { if (e.target === back) close?.(); });
  inp.addEventListener("input", () => { cur = 0; draw(); });
  document.body.append(back);
  draw(); inp.focus();
  void more?.then((m) => { if (!close || !back.isConnected) return; all = [...commands, ...m]; const keep = shown[cur]; draw(); const i = shown.indexOf(keep); if (i > 0) { cur = i; mark(); } }).catch(() => undefined);
}
