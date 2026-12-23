// "Report a problem or suggestion": opens a prefilled GitHub issue in the browser (or copies the text).
// Nothing is sent by itself. Unexpected errors are remembered for the report and, in the desktop app, written to a
// small log file on this computer.
import { h, dialog, toast, settings } from "./ui";
import { tauri, isDesktop } from "./store";
import { app } from "./state";
import { closeEditor } from "./editorview";
import { REPORT_KINDS, reportTitle, issueUrl, scrubPaths, type ReportKind } from "../../src/chem/report";

declare const __APP_VERSION__: string;
export const VERSION: string = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";
export const REPO = "https://github.com/ruzx/ChemEdit";
const DRAFT = "ce.reportDraft";

const errors: string[] = [];
let written = 0;
function remember(msg: string, detail = "") {
  const line = `${new Date().toISOString().slice(11, 19)} ${msg}`.slice(0, 300);
  if (errors.some((e) => e.slice(9) === line.slice(9))) return; // the same error again
  errors.push(line);
  if (errors.length > 8) errors.shift();
  // an error in a loop must not fill the disk
  if (isDesktop() && written++ < 30) void tauri()!.invoke("log_error", { text: `${VERSION} ${msg}${detail ? "\n" + detail : ""}`.slice(0, 4000) }).catch(() => undefined);
}
/** Call once at start-up. */
export function watchErrors() {
  addEventListener("error", (e) => remember(e.message || "Script error", (e.error as Error | undefined)?.stack));
  addEventListener("unhandledrejection", (e) => { const r: unknown = e.reason; remember(r instanceof Error ? r.message : String(r), r instanceof Error ? r.stack : ""); });
  const orig = console.error;
  console.error = (...a: unknown[]) => {
    orig.apply(console, a);
    const er = a.find((x): x is Error => x instanceof Error);
    remember(a.map((x) => (x instanceof Error ? x.message : typeof x === "string" ? x : "")).filter(Boolean).join(" ") || "Error", er?.stack);
  };
}

function platform(): string {
  const ua = navigator.userAgent;
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "unknown";
  const web = /(Edg|Chrome|Firefox|Version)\/(\d+)/.exec(ua);
  return `${os}${web ? `, web engine ${web[1] === "Edg" ? "Edge" : web[1] === "Version" ? "WebKit" : web[1]} ${web[2]}` : ""}`;
}
export function systemInfo(): string {
  const s = settings();
  return [
    `ChemEdit ${VERSION} (${isDesktop() ? "desktop app" : "web app"})`,
    `System: ${platform()}`,
    `Page: ${location.hash.split("/")[1] || "start"}${document.body.classList.contains("ed-open") ? ", editor open" : ""}`,
    `Files kept in: ${app.store?.kind === "folder" ? "a folder" : "the app"}; new structures: ${s.defaultFormat}; theme: ${s.theme}`,
    errors.length ? "Recent errors:\n" + errors.map((e) => "  " + scrubPaths(e)).join("\n") : "Recent errors: none",
  ].join("\n");
}

export async function reportProblem(): Promise<void> {
  const kind = h("select", { class: "inp" }, ...Object.entries(REPORT_KINDS).map(([k, l]) => h("option", { value: k }, l)));
  const text = h("textarea", { class: "inp report-text", rows: 7, placeholder: "What happened, or what would you like? The first line becomes the title.\nFor a problem: what you did, what you expected, what you saw." });
  try { text.value = sessionStorage.getItem(DRAFT) ?? ""; } catch { /* private mode */ }
  text.addEventListener("input", () => { try { sessionStorage.setItem(DRAFT, text.value); } catch { /* private mode */ } });
  const info = systemInfo();
  const pre = h("pre", { class: "report-info" }, info);
  const withInfo = h("input", { type: "checkbox", checked: true, onchange: () => pre.classList.toggle("hidden", !withInfo.checked) });
  const body = h("div", { class: "col" },
    h("p", { class: "muted small" }, "This opens a prefilled page on GitHub in your browser, where you can edit it before you send it (a free GitHub account is needed). Or copy the text and send it another way. GitHub reports are public."),
    kind, text,
    h("label", { class: "report-check" }, withInfo, h("span", {}, "Include these details (no file names, no notes, no structures)")), pre);
  for (;;) {
    const act = await dialog("Report a problem or suggestion", body, [
      { label: "Cancel", value: null },
      ...(isDesktop() ? [{ label: "Show error log", value: "log" }] : []),
      { label: "Copy", value: "copy" }, { label: "Open GitHub", value: "open", primary: true }], { wide: true });
    if (!act) return;
    if (act === "log") { await tauri()!.invoke("open_app_folder", { which: "logs" }).catch((e) => toast(String(e), "err")); continue; }
    if (!text.value.trim()) { toast("Write a few words first", "err"); continue; }
    const title = reportTitle(kind.value as ReportKind, text.value);
    const full = text.value.trim() + (withInfo.checked ? "\n\n---\n" + info : "");
    const copy = async () => { try { await navigator.clipboard.writeText(`${title}\n\n${full}`); return true; } catch { toast("Could not use the clipboard", "err"); return false; } };
    if (act === "copy") { if (!(await copy())) continue; toast("Report copied", "ok"); return; }
    // Windows hands a link to the browser only up to about 2000 characters
    const { url, truncated } = issueUrl(REPO, title, full, isDesktop() ? 1900 : 7000);
    const copied = truncated && await copy();
    try { await openLink(url); } catch (e) { toast("Could not open the browser: " + String(e), "err", 5000); continue; }
    if (copied) toast("The text was long: the full report is on the clipboard, paste it there", "info", 7000);
    try { sessionStorage.removeItem(DRAFT); } catch { /* private mode */ }
    return;
  }
}

/** Open a web address in the system's browser. */
export async function openLink(url: string) {
  if (isDesktop()) await tauri()!.invoke("open_url", { url }); else window.open(url, "_blank", "noopener");
}

interface Found { version: string; newer: boolean; auto: boolean; portable: boolean }
const CHECKED = "ce.updateCheck";
/**
 * Look for a newer release on GitHub. Only the version is asked for; nothing about the user or their files is sent.
 * `quiet`: at start-up, no message unless there is something new, at most once a day.
 */
export async function checkRelease(quiet = false) {
  if (quiet) {
    if (!isDesktop() || !settings().updateCheck || Date.now() - Number(localStorage.getItem(CHECKED) ?? 0) < 20 * 3600e3) return;
    localStorage.setItem(CHECKED, String(Date.now()));
  }
  try {
    const f = isDesktop() && !/Mac OS X/.test(navigator.userAgent) ? await tauri()!.invoke<Found>("update_check") : await askGitHub();
    if (!f.newer) { if (!quiet) toast(`ChemEdit ${VERSION} is up to date`, "ok"); return; }
    if (quiet && document.querySelector(".app-dlg-back")) return;
    const text = f.auto
      ? `ChemEdit ${f.version} is out; this is ${VERSION}. It is downloaded from GitHub, checked, and then ChemEdit restarts. Your files are not affected.${f.portable ? " This version is kept next to it with “-previous” in the name." : ""}`
      : `ChemEdit ${f.version} is out; this is ${VERSION}. Download it from the release page. Your files are not affected.`;
    if (!(await dialog("Update available", h("p", {}, text), [{ label: "Later", value: false }, { label: f.auto ? "Update and restart" : "Open the release page", value: true, primary: true }]))) return;
    if (!f.auto) { await openLink(REPO + "/releases/latest"); return; }
    if (await closeEditor()) await install();
  } catch (e) { if (!quiet) toast("Could not check for updates: " + (e instanceof Error ? e.message : String(e)), "err", 5000); }
}
async function install() {
  const bar = h("progress", { max: 100, value: 0 }), back = h("div", { class: "app-dlg-back" }, h("div", { class: "app-dlg" }, h("div", { class: "app-dlg-title" }, "Updating ChemEdit"), h("div", { class: "app-dlg-body" }, bar, h("p", { class: "muted small" }, "ChemEdit restarts by itself."))));
  document.body.append(back);
  const ev = (window as unknown as { __TAURI__?: { event?: { listen(n: string, cb: (e: { payload: number }) => void): Promise<() => void> } } }).__TAURI__?.event;
  const off = await ev?.listen("update-progress", (e) => { bar.value = e.payload; });
  try { await tauri()!.invoke("update_install"); }
  catch (e) {
    back.remove();
    if (await dialog("The update did not work", h("p", {}, `${String(e).replace(/^./, (c) => c.toUpperCase())}. Nothing was changed. You can download the new version yourself.`), [{ label: "Close", value: false }, { label: "Open the release page", value: true, primary: true }])) await openLink(REPO + "/releases/latest");
  } finally { off?.(); }
}
async function askGitHub(): Promise<Found> {
  const r = await fetch("https://api.github.com/repos/ruzx/ChemEdit/releases/latest");
  if (r.status === 404) throw new Error("no published release yet");
  if (!r.ok) throw new Error("GitHub answered " + r.status);
  const version = String(((await r.json()) as { tag_name?: string }).tag_name ?? "").replace(/^v/, "");
  return { version, newer: newer(version, VERSION), auto: false, portable: false };
}
export function newer(a: string, b: string): boolean {
  const p = a.split(".").map((x) => parseInt(x) || 0), q = b.split(".").map((x) => parseInt(x) || 0);
  for (let i = 0; i < 3; i++) if ((p[i] ?? 0) !== (q[i] ?? 0)) return (p[i] ?? 0) > (q[i] ?? 0);
  return false;
}
