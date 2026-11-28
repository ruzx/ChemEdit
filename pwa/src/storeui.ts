// Small storage helpers shared by pages: "↻ Sync" button and the "where are my files?" tip.
import { h } from "./ui";
import { app } from "./state";
import { kvGet, fsAccessSupported } from "./store";

/** Adds a "↻ Sync" button when browser storage is paired with a folder. */
export async function addSyncButton(bar: HTMLElement) {
  if (app.store.kind !== "browser" || !fsAccessSupported()) return;
  const hnd = await kvGet<any>("syncFolder").catch(() => undefined);
  if (!hnd) return;
  bar.append(h("button", { class: "btn", title: `Copy new and changed files between this browser and the folder “${hnd.name}”`, onclick: () => app.sync() }, "↻ Sync"));
}

/** One-line tip shown while files live inside the browser, so people know they can use a real folder. */
export function storageTip(): HTMLElement | null {
  if (app.store.kind !== "browser" || localStorage.getItem("ce.hideStoreTip")) return null;
  const tip = h("div", { class: "store-tip" },
    h("span", {}, "💾 Your files are kept inside this browser. "),
    h("a", { href: "#/settings" }, fsAccessSupported() ? "Use a folder or sync with one…" : "Back up or move them…"),
    h("button", { class: "btn ghost small", title: "Hide", onclick: () => { localStorage.setItem("ce.hideStoreTip", "1"); tip.remove(); } }, "✕"));
  return tip;
}
