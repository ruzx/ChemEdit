// Smoke test: loads dist/Editor.html and dist/Sidebar.html in headless Chromium with a mocked
// google.script.run, round-trips a structure through the alt text, and saves screenshots.
import { chromium } from "playwright";
import { readFileSync, writeFileSync, mkdirSync } from "fs";

mkdirSync("addon/test-out", { recursive: true });
// imitate Google HtmlService, which strips HTML comments and <? ?> template tags from served pages
for (const n of ["Editor", "Sidebar"]) {
  const html = readFileSync(`addon/dist/${n}.html`, "utf8").replace(/<!--[\s\S]*?-->/g, "").replace(/<\?[\s\S]*?\?>/g, "")
    .replace(/\\\r?\n/g, "\n")   // drop line-continuation backslashes
    .replace(/\r?\n/g, "\r\n");    // Windows line endings
  writeFileSync(`addon/test-out/${n}.html`, html);
}
const mock = (server) => `
  window.__calls = [];
  const SERVER = ${server};
  function runner(ok, fail) {
    return new Proxy({}, { get(_, k) {
      if (k === "withSuccessHandler") return (f) => runner(f, fail);
      if (k === "withFailureHandler") return (f) => runner(ok, f);
      return (...args) => { window.__calls.push([k, args]); setTimeout(async () => {
        try { const r = await SERVER[k](...args); ok && ok(r); } catch (e) { fail && fail(e); } }, 5); };
    }});
  }
  window.google = { script: { run: runner(null, null), host: { close() { window.__closed = true; } } } };
`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));

// 1) insert mode with a name → resolve → save
await page.addInitScript(mock(`{
  getPending: () => ({ mode: "insert", data: "aspirin" }),
  getSettings: () => ({ size: "acs", colorAtoms: true, autoOpen: true }),
  resolveName: (n) => n === "aspirin" ? "CC(=O)Oc1ccccc1C(=O)O" : null,
  saveStructure: (p) => { window.__saved = p; return true; },
  saveSettings: () => true,
}`));
await page.goto("file://" + process.cwd() + "/addon/test-out/Editor.html");
await page.waitForFunction(() => document.querySelector("#ce-info")?.textContent.includes("MW"), null, { timeout: 8000 });
console.log("editor info:", await page.textContent("#ce-info"));
await page.screenshot({ path: "addon/test-out/editor.png" });
await page.click("#ce-save");
await page.waitForFunction(() => window.__closed === true, null, { timeout: 8000 });
const saved = await page.evaluate(() => window.__saved);
console.log("saved:", { title: saved.title, w: saved.width.toFixed(1), h: saved.height.toFixed(1), descLen: saved.desc.length, pngKB: (saved.png.length * 0.75 / 1024).toFixed(1) });
writeFileSync("addon/test-out/inserted.png", Buffer.from(saved.png, "base64"));

// 2) replace mode with the saved alt text → must load the same molecule
const page2 = await browser.newPage({ viewport: { width: 1100, height: 700 } });
page2.on("pageerror", (e) => errors.push(e.message));
await page2.addInitScript(mock(`{
  getPending: () => { throw new Error("getPending should not be called when __CE_BOOT is present"); },
  saveStructure: (p) => { window.__saved = p; return true; },
  saveSettings: () => true,
}`));
// page 2 gets its data the way Code.gs sends it: an appended __CE_BOOT script (no getPending call)
writeFileSync("addon/test-out/Editor-boot.html", readFileSync("addon/test-out/Editor.html", "utf8") +
  "<script>window.__CE_BOOT=" + JSON.stringify({ pending: { mode: "replace", data: saved.desc, title: saved.title, origDesc: "x" }, settings: { size: "large", colorAtoms: false, autoOpen: true } }).replace(/</g, "\\u003c") + ";</script>");
await page2.goto("file://" + process.cwd() + "/addon/test-out/Editor-boot.html");
await page2.waitForFunction(() => document.querySelector("#ce-info")?.textContent.includes("MW"), null, { timeout: 8000 });
console.log("replace info:", await page2.textContent("#ce-info"), "| button:", await page2.textContent("#ce-save"));
await page2.keyboard.press("Control+Enter");
await page2.waitForFunction(() => window.__closed === true, null, { timeout: 8000 });
const saved2 = await page2.evaluate(() => window.__saved);
console.log("re-saved:", saved2.mode, saved2.title === saved.title ? "same SMILES ✓" : "SMILES CHANGED " + saved2.title, "size", saved2.width.toFixed(1));

// 3) sidebar showing the selected structure; auto-open should fire once
const page3 = await browser.newPage({ viewport: { width: 300, height: 760 } });
page3.on("pageerror", (e) => errors.push(e.message));
await page3.addInitScript(mock(`{
  getSettings: () => ({ size: "acs", colorAtoms: true, autoOpen: true }),
  getSelectionInfo: () => ({ kind: "structure", desc: ${JSON.stringify(saved.desc)}, title: ${JSON.stringify(saved.title)}, justEdited: false }),
  openEditorForSelection: () => true,
  saveSettings: () => true,
}`));
await page3.goto("file://" + process.cwd() + "/addon/test-out/Sidebar.html");
await page3.waitForSelector(".sb-props", { timeout: 8000 });
await page3.fill("#sb-q", "c1ccc2[nH]ccc2c1");
await page3.waitForTimeout(3000);
const opens = await page3.evaluate(() => window.__calls.filter((c) => c[0] === "openEditorForSelection").length);
console.log("sidebar auto-open calls over 3 s:", opens, opens === 1 ? "✓" : "✗");
await page3.screenshot({ path: "addon/test-out/sidebar.png", fullPage: true });

const rpcs2 = await page2.evaluate(() => window.__calls.map((c) => c[0]));
console.log("page 2 server calls:", rpcs2.join(", "));
console.log(errors.length ? "PAGE ERRORS:\n" + errors.join("\n") : "no page errors");
await browser.close();
