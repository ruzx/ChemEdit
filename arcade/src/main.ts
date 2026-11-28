// ChemGame — standalone, offline learning games for organic chemistry.
import BASE from "../../pwa/src/app.css";
import ARCADE from "./arcade.css";
import { h, applyTheme, toast } from "../../pwa/src/ui";
import { hub, linkGame, forgeLevels, forgeGame, mysteryGame, bingoGame, stopGame } from "./games";

const st = document.createElement("style");
st.textContent = BASE + "\n" + ARCADE;
document.head.appendChild(st);

const main = h("main", { class: "app-main" });
let installEvt: any = null;
const installBtn = h("button", { class: "btn hidden", onclick: async () => { installEvt?.prompt(); await installEvt?.userChoice; installEvt = null; installBtn.classList.add("hidden"); } }, "Install");
document.body.append(
  h("header", { class: "ar-top" }, h("a", { class: "ar-brand", href: "#/" }, h("img", { src: "icons/icon.svg", alt: "" }), "ChemGame"), h("div", { class: "spacer" }), installBtn,
    h("a", { class: "btn ghost", href: "../", title: "Back to the main site" }, "ruzx.github.io")),
  main);

function route() {
  stopGame();
  document.querySelectorAll(".app-toast").forEach((t) => t.remove());
  const [, top = "", sub = ""] = (location.hash || "#/").split("/");
  main.replaceChildren();
  main.scrollTop = 0;
  const view = h("div", { class: "view" });
  main.append(view);
  if (top === "link") linkGame(view);
  else if (top === "forge") sub === "list" ? forgeLevels(view) : forgeGame(view, sub ? +sub : NaN);
  else if (top === "mystery") mysteryGame(view);
  else if (top === "bingo") bingoGame(view);
  else hub(view);
}

applyTheme();
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);
window.addEventListener("hashchange", route);
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; installBtn.classList.remove("hidden"); });
window.addEventListener("appinstalled", () => toast("ChemGame installed", "ok"));
if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
route();
