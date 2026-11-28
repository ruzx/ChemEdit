// Builds the Google Docs add-on (Apps Script) into addon/dist/: Code.gs, appsscript.json, Editor.html, Sidebar.html.
// HtmlService serves single files, so each page is one HTML file with its script inlined.
import esbuild from "esbuild";
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from "fs";
import { deflateRawSync } from "zlib";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

// paths below are relative to the repository root; output goes to addon/dist (clasp pushes that folder)
process.chdir(join(dirname(fileURLToPath(import.meta.url)), ".."));

const prod = process.argv[2] !== "dev";
mkdirSync("addon/dist", { recursive: true });

async function bundle(entry) {
  const r = await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: "iife",
    target: "es2020",
    loader: { ".css": "text" },
    minify: prod,
    legalComments: "none",
    charset: "ascii",
    logLevel: "warning",
  });
  return r.outputFiles[0].text;
}

// Google's HtmlService rewrites the served HTML: it strips "<!-- ... -->" and treats "<? ... ?>" as
// template tags, even inside <script>. The engine contains such text (XML/CDXML readers), which
// corrupted the code. So the bundle is shipped as base64 (letters, digits, + / = only) inside a
// template literal (line breaks inside it are harmless) and run by adding a <script> element.
function loader(js) {
  // deflate-compressed, base64url (A–Z a–z 0–9 - _ only), decoded by hand. Anything outside that
  // alphabet is ignored, the loader contains no "<", and the decoded length is checked, so the
  // page reports precisely if the served text was altered.
  const raw = deflateRawSync(Buffer.from(js, "utf8"), { level: 9 });
  const b64 = raw.toString("base64url").replace(/.{1,100}/g, "$&\n");
  return [
    "(async function(){try{",
    'var A="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_",M={};',
    "for(var i=0;64>i;i++)M[A.charAt(i)]=i;",
    "var S=`\n" + b64 + "`;",
    "var N=" + raw.length + ",o=new Uint8Array(N),n=0,acc=0,bits=0;",
    "for(var j=0;S.length>j;j++){var v=M[S.charAt(j)];if(v===undefined)continue;",
    "acc=acc*64+v;bits+=6;if(bits>=8){bits-=8;var p=Math.pow(2,bits);if(N>n)o[n]=Math.floor(acc/p)%256;n++;acc=acc%p;}}",
    'if(n!==N)throw new Error("the code arrived damaged ("+n+" of "+N+" bytes)");',
    'var c=await new Response(new Blob([o]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();',
    'var s=document.createElement("script");s.textContent=c;document.body.appendChild(s);}',
    'catch(e){var d=document.createElement("p");d.style.cssText="color:#c5221f;font:13px sans-serif;padding:8px";',
    'd.textContent="ChemEdit could not start: "+(e&&e.message||e);document.body.insertBefore(d,document.body.firstChild);}})();',
  ].join("");
}

for (const [name, entry] of [["Editor", "addon/editor-page.ts"], ["Sidebar", "addon/sidebar-page.ts"]]) {
  const js = await bundle(entry);
  const html = readFileSync(`addon/${name}.template.html`, "utf8").replace("/*BUNDLE*/", () => loader(js));
  writeFileSync(`addon/dist/${name}.html`, html);
  console.log(`addon/dist/${name}.html  ${(html.length / 1024).toFixed(0)} KB`);
}
copyFileSync("addon/Code.gs", "addon/dist/Code.gs");
copyFileSync("addon/appsscript.json", "addon/dist/appsscript.json");
console.log("addon/dist/Code.gs, addon/dist/appsscript.json");
