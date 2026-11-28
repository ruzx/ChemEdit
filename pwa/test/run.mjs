// Runs the TypeScript tests with plain Node: bundle with esbuild, then execute.
import esbuild from "esbuild";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join, dirname } from "path";
import { fileURLToPath, pathToFileURL } from "url";
const here = dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "chemedit-pwa-test-"));
const out = join(dir, "games-data.test.mjs");
await esbuild.build({ entryPoints: [join(here, "games-data.test.ts")], outfile: out, bundle: true, platform: "node", format: "esm", logLevel: "warning", loader: { ".css": "text" } });
try { await import(pathToFileURL(out).href); } finally { setTimeout(() => rmSync(dir, { recursive: true, force: true }), 100); }
