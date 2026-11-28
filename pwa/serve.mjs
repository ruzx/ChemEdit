// Tiny local web server for the built PWA (service workers and "Install" need http://localhost, not file://).
//   node pwa/serve.mjs [port] [pwa|arcade]
import { createServer } from "http";
import { readFile, stat } from "fs/promises";
import { extname, join, normalize, dirname } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", process.argv[3] ?? "pwa", "app");
const port = +(process.argv[2] ?? 5174);
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".json": "application/json" };

createServer(async (req, res) => {
  let p = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^([/\\])+/, "");
  if (p.includes("..")) { res.writeHead(400).end(); return; }
  let file = join(root, p || "index.html");
  try { if ((await stat(file)).isDirectory()) file = join(file, "index.html"); }
  catch { file = join(root, "index.html"); }
  try {
    const body = await readFile(file);
    res.writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(body);
  } catch { res.writeHead(404).end("Not found"); }
}).listen(port, "127.0.0.1", () => console.log(`${process.argv[3] ?? "pwa"} → http://localhost:${port}/`));
