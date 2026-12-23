// Builds the PWA into pwa/app/ (static files — open with `npm run serve:pwa` or host anywhere, e.g. GitHub Pages).
//   node pwa/build.mjs          production build
//   node pwa/build.mjs dev      unminified, with source maps
import esbuild from "esbuild";
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "app");
const dev = process.argv[2] === "dev";
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(here, "public"), out, { recursive: true });

await esbuild.build({
  entryPoints: [join(here, "src/main.ts")],
  outfile: join(out, "app.js"),
  bundle: true,
  format: "iife",
  target: "es2020",
  loader: { ".css": "text" },
  minify: !dev,
  sourcemap: dev,
  define: { __APP_VERSION__: JSON.stringify(JSON.parse(readFileSync(join(here, "../package.json"), "utf8")).version) },
  legalComments: "none",
  charset: "utf8",
  logLevel: "info",
});

// spectra viewer: separate script, loaded only when the Spectra page is opened (keeps start-up fast)
await esbuild.build({
  entryPoints: [join(here, "src/spec/entry.ts")],
  outfile: join(out, "spectra.js"),
  bundle: true, format: "iife", target: "es2020", minify: !dev, sourcemap: dev, legalComments: "none", charset: "utf8", logLevel: "info",
});

// calculators, HTE planner and route map: the Obsidian plugin's own tools on a small stand-in for the
// Obsidian API (src/obsidian-lite.ts); separate script, loaded when one of those pages is opened
await esbuild.build({
  entryPoints: [join(here, "src/labviews.ts")],
  outfile: join(out, "labs.js"),
  bundle: true, format: "iife", target: "es2020", loader: { ".css": "text" },
  alias: { obsidian: join(here, "src/obsidian-lite.ts") },
  minify: !dev, sourcemap: dev, legalComments: "none", charset: "utf8", logLevel: "info",
});

// new cache name for every build, so installed apps pick up the update
const version = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 12);
const sw = join(out, "sw.js");
writeFileSync(sw, readFileSync(sw, "utf8").replace("__VERSION__", version));
console.log(`PWA built → ${out} (cache ${version})`);
