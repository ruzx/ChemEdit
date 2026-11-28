// Builds ChemGame into arcade/app/ (static files).   node arcade/build.mjs [dev]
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
await esbuild.build({ entryPoints: [join(here, "src/main.ts")], outfile: join(out, "app.js"), bundle: true, format: "iife", target: "es2020", loader: { ".css": "text" }, minify: !dev, sourcemap: dev, legalComments: "none", charset: "utf8", logLevel: "info" });
const version = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 12);
const sw = join(out, "sw.js");
writeFileSync(sw, readFileSync(sw, "utf8").replace("__VERSION__", version));
console.log(`ChemGame built → ${out} (cache ${version})`);
