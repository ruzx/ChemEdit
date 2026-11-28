// Validates ChemGame content: every SMILES parses, answers differ from distractors, options are sane.
import { parseAny, docToSmiles } from "../../src/chem/index";
import { MOLECULES, TRANSFORMS, ROUTES, GROUPS } from "../src/data";
let bad = 0;
const canon = (s: string, stereo = true) => docToSmiles(parseAny(s), { stereo });
const check = (s: string, where: string) => { try { const c = canon(s); if (!c) throw new Error("empty"); return c; } catch (e: any) { bad++; console.log("BAD", where, s, e?.message); return null; } };
const names = new Set<string>(), smis = new Map<string, string>();
for (const m of MOLECULES) {
  const c = check(m.smiles, m.name);
  if (names.has(m.name)) { bad++; console.log("dup name", m.name); } names.add(m.name);
  if (c && smis.has(c)) { bad++; console.log("dup smiles", m.name, smis.get(c)); } if (c) smis.set(c, m.name);
}
TRANSFORMS.forEach((f, i) => {
  check(f.sm, "flash " + i + " sm");
  const a = check(f.answer, "flash " + i + " answer");
  const ws = f.wrong.map((w, j) => check(w, `flash ${i} wrong ${j}`));
  if (f.wrong.length !== 3) { bad++; console.log("flash needs 3 wrong", i); }
  if (new Set([a, ...ws]).size !== 4) { bad++; console.log("flash duplicate options", i, f.name, a, ws); }
});
ROUTES.forEach((l, i) => {
  check(l.start, l.title + " start"); const t = check(l.target, l.title + " target");
  l.steps.forEach((s, j) => {
    check(s.product, `${l.title} step ${j}`);
    if (!s.options.includes(s.correct) || s.options.length !== 4 || new Set(s.options).size !== 4) { bad++; console.log("options", l.title, j); }
    for (const o of s.options) if (o !== s.correct && !s.wrongWhy?.[o]) { bad++; console.log("no wrongWhy", l.title, j, o); }
  });
  if (canon(l.steps[l.steps.length - 1].product) !== t) { bad++; console.log("last step != target", l.title); }
});
for (const m of MOLECULES) if (!m.groups.length || m.groups.some((g) => !GROUPS.includes(g))) { bad++; console.log("groups", m.name); }
console.log(`${GROUPS.length} groups: ${GROUPS.join(", ")}`);
console.log(`${MOLECULES.length} molecules, ${TRANSFORMS.length} transformations, ${ROUTES.length} routes — ${bad ? bad + " problems" : "all OK"}`);
process.exit(bad ? 1 : 0);
