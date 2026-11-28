// Builds ChemEdit (pwa/) and ChemGame (arcade/) and copies them into the website folder.
//   node tools/publish-site.mjs [path-to-site]
//   default: ~/Documents/GitHub/ruzx.github.io (if it exists), otherwise ./site
// Then commit & push the ruzx.github.io repo — GitHub Pages serves it.
import { execFileSync } from "child_process";
import { cpSync, rmSync, existsSync } from "fs";
import { join, resolve, dirname } from "path";
import { homedir } from "os";
import { fileURLToPath } from "url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const guess = [join(homedir(), "Documents", "GitHub", "ruzx.github.io"), join(root, "site")].find((p) => existsSync(join(p, "build.mjs")));
const site = resolve(process.argv[2] ?? guess ?? join(root, "site"));
if (!existsSync(join(site, "build.mjs"))) { console.error(`No site found at ${site} (expected build.mjs there)`); process.exit(1); }
for (const app of ["pwa", "arcade"]) execFileSync(process.execPath, [join(root, app, "build.mjs")], { stdio: "inherit" });
for (const [from, to] of [["pwa/app", "chemedit"], ["arcade/app", "chemgame"]]) {
  rmSync(join(site, to), { recursive: true, force: true });
  cpSync(join(root, from), join(site, to), { recursive: true });
  console.log(`copied ${from} → ${join(site, to)}`);
}
execFileSync(process.execPath, [join(site, "build.mjs")], { stdio: "inherit", cwd: site });
console.log(`Done. Preview: cd "${site}" && npm run serve   — then commit & push.`);
