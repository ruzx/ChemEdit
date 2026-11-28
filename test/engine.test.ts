import { parseAny, docToSmiles, docToMolfile, computeProperties, parseMolfile, isSubstructure, smilesToDoc, writeRxn, writeSdf, parseSdf, writeCdxml, writeKet, contractAbbreviations, detectFormat } from "../src/chem/index";
import { isotopeLabel } from "../src/chem/formats";
import { renderSVG } from "../src/render/svg";
import { calculateEln } from "../src/chem/eln";
import { analyse } from "../src/chem/analysis";
import { predictNmr, acsText, SOLVENTS, spectrumSvg } from "../src/chem/nmr/spectrum";
import { parseCdx, mdlctToMolfile } from "../src/chem/cdx";
import { parsePlan, layoutPlan, serializePlan, viewGraph, makeFilter, stepReactionSmiles, routeReactionSmiles, normStatus } from "../src/chem/plan";
import { richRuns, plainOf } from "../src/chem/richtext";
import { planToCdxml, planToSvg } from "../src/chem/planexport";
import { cloneDoc, addAtom, addBond } from "../src/chem/model";

let fails = 0;
const eq = (name: string, got: any, exp: any) => {
  const ok = JSON.stringify(got) === JSON.stringify(exp);
  if (!ok) { fails++; console.log("FAIL", name, "got", got, "expected", exp); } else console.log("ok  ", name, got);
};
const near = (name: string, got: number, exp: number, tol = 0.02) => {
  const ok = Math.abs(got - exp) <= tol;
  if (!ok) { fails++; console.log("FAIL", name, got, "expected", exp); } else console.log("ok  ", name, got.toFixed(3));
};

const cases: Array<[string, string, number]> = [
  ["ethanol", "CCO", 46.069],
  ["benzene", "c1ccccc1", 78.114],
  ["aspirin", "CC(=O)Oc1ccccc1C(=O)O", 180.159],
  ["caffeine", "Cn1cnc2c1c(=O)n(C)c(=O)n2C", 194.194],
  ["pyrrole", "c1cc[nH]c1", 67.091],
  ["indole", "c1ccc2[nH]ccc2c1", 117.151],
  ["naphthalene", "c1ccc2ccccc2c1", 128.174],
  ["pyridinium", "C[n+]1ccccc1", 94.137],
  ["acetate", "CC(=O)[O-]", 59.044],
  ["NaCl", "[Na+].[Cl-]", 58.44],
  ["thiophene", "c1ccsc1", 84.14],
  ["azulene", "c1ccc2cccc2cc1", 128.174],
  ["ibuprofen", "CC(C)Cc1ccc(cc1)C(C)C(=O)O", 206.285],
  ["cholesterol", "C[C@H](CCCC(C)C)[C@H]1CC[C@@H]2[C@@]1(CC[C@H]3[C@H]2CC=C4[C@@]3(CC[C@@H](C4)O)C)C", 386.664],
  ["adamantane", "C1C2CC3CC1CC(C2)C3", 136.238],
  ["norbornane", "C1CC2CCC1C2", 96.173],
  ["spiro", "C1CCC2(C1)CCCC2", 124.227],
  ["cubane", "C12C3C4C1C5C2C3C45", 104.152],
  ["paclitaxel-core-ish", "CC1=C2C(C(=O)C3(C(CC4C(C3C(C(C2(C)C)(CC1O)O)OC(=O)C5=CC=CC=C5)(CO4)OC(=O)C)O)C)O", 544.597],
];
for (const [name, smi, mw] of cases) {
  const d = parseAny(smi);
  const p = computeProperties(d)!;
  near(`MW ${name} (${p.formula})`, p.mw, mw, 0.05);
  // round trip
  const out = docToSmiles(d);
  const p2 = computeProperties(parseAny(out))!;
  eq(`roundtrip formula ${name} -> ${out}`, p2.formula, p.formula);
  // bonds length sanity
  const bad = d.bonds.filter((b) => { const A = d.atoms.find((a) => a.id === b.a)!, B = d.atoms.find((a) => a.id === b.b)!; const L = Math.hypot(A.x - B.x, A.y - B.y); return L < 0.7 || L > 1.4; });
  if (["adamantane", "cubane", "paclitaxel-core-ish"].includes(name)) { if (bad.length) console.log("   note: distorted bonds in cage", name, bad.length); }
  else eq(`bond lengths ${name}`, bad.length, 0);
  // atom clashes
  let clash = 0;
  for (let i = 0; i < d.atoms.length; i++) for (let j = i + 1; j < d.atoms.length; j++) if (Math.hypot(d.atoms[i].x - d.atoms[j].x, d.atoms[i].y - d.atoms[j].y) < 0.5) clash++;
  if (clash) console.log("   note: clashes", name, clash);
}

// stereo round trips
const stereo: Array<[string, string]> = [
  ["L-Ala", "N[C@@H](C)C(=O)O"],
  ["D-Ala", "N[C@H](C)C(=O)O"],
  ["trans-2-butene", "C/C=C/C"],
  ["cis-2-butene", "C/C=C\\C"],
  ["E-stilbene", "c1ccccc1/C=C/c1ccccc1"],
  ["(R)-CHFClBr", "F[C@H](Cl)Br"],
  ["(S)-CHFClBr", "F[C@@H](Cl)Br"],
  ["quaternary", "C[C@](N)(O)CC"],
];
for (const [name, smi] of stereo) {
  const d = parseAny(smi);
  const out = docToSmiles(d);
  console.log("     ", name, smi, "->", out, " wedges:", d.bonds.filter((b) => b.stereo).length);
}

// Molfile round trip
const mol = docToMolfile(parseAny("CC(=O)Oc1ccccc1C(=O)O"));
const back = parseMolfile(mol);
eq("mol roundtrip formula", computeProperties(back)!.formula, "C9H8O4");
eq("mol charge", computeProperties(parseMolfile(docToMolfile(parseAny("C[N+](C)(C)C.[Cl-]"))))!.formula, "C4H12ClN");

// reaction
const rx = parseAny("CC(=O)O.OCC>>CC(=O)OCC.O");
eq("reaction arrows", rx.arrows.length, 1);
eq("reaction pluses", rx.pluses.length, 2);
eq("reaction smiles", docToSmiles(rx).includes(">"), true);
console.log("     reaction ->", docToSmiles(rx));

// substructure
eq("sub benzene in aspirin", isSubstructure("CC(=O)Oc1ccccc1C(=O)O", "c1ccccc1"), true);
eq("sub kekule benzene", isSubstructure("c1ccc2ccccc2c1", "C1=CC=CC=C1"), true);
eq("sub not N in aspirin", isSubstructure("CC(=O)Oc1ccccc1C(=O)O", "CN"), false);
eq("sub carboxylic", isSubstructure("CC(C)Cc1ccc(cc1)C(C)C(=O)O", "C(=O)O"), true);

// abbreviations
const d = smilesToDoc("CC");
d.atoms[1].label = "OMe"; d.atoms[1].el = "*"; d.atoms[1].expand = "OC";
eq("abbrev expand", docToSmiles(d), "COC");
eq("abbrev formula", computeProperties(d)!.formula, "C2H6O");

// non-stereogenic centre with a wedge must not get @/@@
{
  const d = smilesToDoc("CC(C)(N)C(=O)O");
  const c = d.atoms.find((a) => a.el === "C" && d.bonds.filter((b) => b.a === a.id || b.b === a.id).length === 4)!;
  const nb = d.bonds.find((b) => (b.a === c.id || b.b === c.id) && d.atoms.find((a) => a.id === (b.a === c.id ? b.b : b.a))!.el === "N")!;
  if (nb.a !== c.id) { const t = nb.a; nb.a = nb.b; nb.b = t; }
  nb.stereo = 1;
  eq("no chirality on symmetric centre", docToSmiles(d).includes("@"), false);
}
// stereo idempotence
for (const s of ["N[C@@H](C)C(=O)O", "C[C@H](CCCC(C)C)[C@H]1CC[C@@H]2[C@@]1(CC[C@H]3[C@H]2CC=C4[C@@]3(CC[C@@H](C4)O)C)C", "C/C=C/C=C/C(=O)OC", "CC1(C)S[C@@H]2[C@H](NC(=O)Cc3ccccc3)C(=O)N2[C@H]1C(=O)O"]) {
  const o1 = docToSmiles(parseAny(s)), o2 = docToSmiles(parseAny(o1));
  eq("stereo stable " + s.slice(0, 18), o1, o2);
  eq("stereo count kept " + s.slice(0, 18), (o1.match(/@/g) ?? []).length > 0 || !s.includes("@"), true);
}

// v2.1: canonical aromatic SMILES
eq("aromatic aspirin", docToSmiles(parseAny("CC(Oc1c(C(O)=O)cccc1)=O")), "CC(=O)Oc1ccccc1C(=O)O");
eq("canonical independent of input order", docToSmiles(parseAny("OC(=O)c1ccccc1OC(C)=O")), docToSmiles(parseAny("CC(=O)Oc1ccccc1C(=O)O")));
eq("kekule option", docToSmiles(parseAny("c1ccccc1"), { aromatic: false }), "C1=CC=CC=C1");
// formats
for (const [fmt, w] of [["rxn", writeRxn], ["cdxml", writeCdxml], ["ket", writeKet]] as const) {
  const src = parseAny("CC(=O)O.OCC>>CC(=O)OCC");
  const txt = (w as any)(src);
  eq(`${fmt} detect`, detectFormat(txt), fmt);
  eq(`${fmt} roundtrip`, docToSmiles(parseAny(txt)), docToSmiles(src));
}
{
  const sdf = writeSdf([{ doc: parseAny("CCO"), name: "ethanol", fields: { CAS: "64-17-5" } }, { doc: parseAny("C[C@H](N)C(=O)O"), name: "Ala" }]);
  const r = parseSdf(sdf);
  eq("sdf records", r.map((x) => [x.name, docToSmiles(x.doc)]), [["ethanol", "CCO"], ["Ala", "C[C@H](N)C(=O)O"]]);
  eq("sdf fields", r[0].fields.CAS, "64-17-5");
}
// abbreviations contract/expand
{
  const d = parseAny("CC(C)(C)[Si](C)(C)OCc1ccc([N+](=O)[O-])cc1C(F)(F)F");
  const c = contractAbbreviations(d);
  eq("contract labels", c.atoms.filter((a) => a.label).map((a) => a.label).sort(), ["CF3", "NO2", "OTBS"]);
  eq("contract preserves smiles", docToSmiles(c), docToSmiles(d));
}
// analysis
{
  const an = analyse(parseAny("CC(=O)Oc1ccccc1C(=O)O"))!;
  near("[M+H]+ aspirin", an.adducts[0].mz, 181.0495, 0.0005);
  near("EA C aspirin", an.ea.find((x) => x.el === "C")!.pct, 60.0, 0.01);
  eq("DBE aspirin", an.dbe, 6);
  eq("stereocentres alanine", analyse(parseAny("CC(N)C(=O)O"))!.stereo, 1);
}
// ELN stoichiometry (ChemEdit 1.x format)
{
  const c = calculateEln({ reactants: [{ smiles: "OC(=O)c1ccccc1O", mass: 1380, is_limiting: true }, { smiles: "CC(=O)OC(C)=O", eq: 3, density: 1.08 }], products: [{ smiles: "CC(=O)Oc1ccccc1C(=O)O", mass_isolated: 1530 }] });
  near("eln ref mmol", c.refMmol!, 9.991, 0.01);
  near("eln Ac2O volume", c.rows[1].volume!, 2.833, 0.01);
  near("eln yield", c.products[0].yieldPct!, 85.0, 0.2);
}

// NMR prediction (increment tables; ±0.3 ppm 1H)
{
  const ea = predictNmr(parseAny("CCOC(C)=O"));
  eq("EtOAc 1H signals", ea.h.map((s) => [s.mult, s.n]), [["q", 2], ["s", 3], ["t", 3]]);
  near("EtOAc OCH2", ea.h[0].shift, 4.12, 0.3);
  near("EtOAc C=O", ea.c[0].shift, 171.1, 3);
  const an = predictNmr(parseAny("COc1ccccc1"));
  near("anisole OMe", an.h.find((s) => s.n === 3)!.shift, 3.80, 0.2);
  eq("anisole 13C count", an.c.length, 5);
  eq("ACS text", acsText(ea.h, "1H", 400, SOLVENTS[0]).startsWith("¹H NMR (400 MHz, CDCl₃) δ 4.25 (q, J = 7.0 Hz, 2H)"), true);
  eq("pyridine H2", predictNmr(parseAny("c1ccncc1")).h[0].shift > 8.3, true);
  eq("kekulé pyrrole NH kept", predictNmr(parseAny("C1=CNC=C1")).h.some((s) => s.exch), true);
  eq("spectrum svg", spectrumSvg(an.h, { nucleus: "1H", mhz: 400 }).includes("ce-nmr-sig"), true);
}
// synthesis-plan parser
{
  const g = parsePlan("[[EXP-001]] -> [[EXP-002]] -> [[EXP-003]]\n[[EXP-005]] -> [[EXP-002]]\nC1=CC=CC=C1 -> Intermediate Step -> [[EXP-005]]\nNode A -> Node B\n\nNode B -> Node A\nCCO -[PCC]-> CC=O".split("\n"), (t) => { try { return parseAny(t, "smiles").atoms.length > 0; } catch { return false; } });
  eq("plan nodes", [...g.nodes.values()].map((n) => n.kind[0]).join(""), "llllsttts s".replace(" ", ""));
  eq("plan edges", g.edges.length, 8);
  eq("plan label", g.edges.find((e) => e.label)?.label, "PCC");
  const l = layoutPlan(g);
  eq("plan cycle → back edge", g.edges.filter((e) => e.back).length, 1);
  // round trip: serialise → parse gives the same graph
  g.pos.set("text:Node A", { x: 120, y: 80 });
  const txt = serializePlan(g, { path: "ELN" });
  const g2 = parsePlan(txt.split("\n").filter((l) => !/^path:/.test(l)), (t) => { try { return parseAny(t, "smiles").atoms.length > 0; } catch { return false; } });
  eq("plan round-trip nodes", [...g2.nodes.keys()].sort(), [...g.nodes.keys()].sort());
  eq("plan round-trip edges", g2.edges.map((e) => e.from + ">" + e.to + (e.label ?? "")).sort(), g.edges.map((e) => e.from + ">" + e.to + (e.label ?? "")).sort());
  eq("plan round-trip pos", g2.pos.get("text:Node A"), { x: 120, y: 80 });
  eq("plan quoted label", serializePlan(parsePlan(['"Idea: C–H arylation" ..> [[EXP-3]]']), {}), 'Idea: C–H arylation ..> [[EXP-3]]');
  eq("plan dashed label", serializePlan(parsePlan(["A -[PCC]..> B"]), {}), "A -[PCC]..> B");
  eq("plan EXP-002 after EXP-001", l.pos.get("link:exp-002")!.layer > l.pos.get("link:exp-001")!.layer, true);
}

// rich text + captions + plan exports
{
  const sub = (s: string) => richRuns(s).map((r) => (r.sub ? "_" + r.t : r.sup ? "^" + r.t : r.t)).join("");
  eq("formula subscripts", sub("Cs2CO3, Pd(OAc)2, Et3N"), "Cs_2CO_3, Pd(OAc)_2, Et_3N");
  eq("no false subscripts", sub("Step 2, 4 h, 60 °C"), "Step 2, 4 h, 60 °C");
  eq("tags & shortcuts", sub("<sub>x</sub> CH_{3} Fe^{3+}"), "_x CH_3 Fe^3+");
  eq("plain text", plainOf(richRuns("NiBr<sub>2</sub>·glyme")), "NiBr2·glyme");
  const ok = (t: string) => { try { return parseAny(t, "smiles").atoms.length > 0; } catch { return false; } };
  const g = parsePlan(["CCO|Ethanol -> CC=O|Acetaldehyde", "CCO -> [[EXP-1]]"], ok);
  eq("caption parsed", g.nodes.get("smiles:CCO")?.alias, "Ethanol");
  eq("caption written once", serializePlan(g, {}).split("Ethanol").length - 1, 1);
  const nodes = [{ id: "a", kind: "smiles" as const, x: 20, y: 20, w: 172, h: 140, smiles: "CCO", caption: "Ethanol" }, { id: "b", kind: "text" as const, x: 284, y: 60, w: 172, h: 46, title: "H2SO4" }];
  const cdx = planToCdxml(nodes, [{ from: "a", to: "b", label: "Cs2CO3" }]);
  eq("plan cdxml", cdx.includes("<CDXML") && cdx.includes("<fragment") && cdx.includes("<arrow") && cdx.includes(`face="32"`), true);
  eq("plan svg", planToSvg(nodes, []).startsWith("<svg"), true);
}

// synthesis-plan v1.7: groups, attributes, arrow kinds, fan-out, notes, reaction SMILES
{
  const ok = (t: string) => { try { return parseAny(t, "smiles").atoms.length > 0; } catch { return false; } };
  const src = [
    'group P1 "Core" {',
    '  color: teal',
    '  CCBr|bromide {status: done, prio: A} -[smiles:[Na+].[S-]c1ccccc1 + DMF @92%]-> CCSc1ccccc1|<b>2a</b>',
    '  CCBr -[ArSNa]-> {CCSc1ccc(C)cc1, CCSc1ccc(OC)cc1}',
    "}",
    "CCSc1ccccc1 -[mCPBA]-> CCS(=O)c1ccccc1 <=> \"sulfenate\"",
    "CCS(=O)c1ccccc1 -[Ti, DET]x> \"asym. ox.\"",
    "CCS(=O)c1ccccc1 ==> Idea",
    'note: [[EXP-9]] "check scale"',
  ];
  const g = parsePlan(src, ok);
  eq("v17 no errors", g.errors, []);
  eq("v17 group", [...g.groups.values()].map((x) => [x.id, x.title, x.color]), [["P1", "Core", "teal"]]);
  eq("v17 members", [...g.nodes.values()].filter((n) => n.group === "P1").length, 4);
  eq("v17 attrs", g.nodes.get("smiles:CCBr")?.attrs, { status: "done", prio: "A" });
  const e0 = g.edges[0];
  eq("v17 reagent + yield", [e0.label, e0.yield, e0.reagents], ["DMF", "92%", ["[Na+].[S-]c1ccccc1"]]);
  eq("v17 fan-out", g.edges.filter((e) => e.from === "smiles:CCBr").length, 3);
  eq("v17 kinds", g.edges.map((e) => e.kind), ["normal", "normal", "normal", "normal", "equil", "failed", "retro"]);
  eq("v17 note", g.nodes.get("link:exp-9")?.attrs.note, "check scale");
  const s1 = serializePlan(g, {});
  eq("v17 round-trip", serializePlan(parsePlan(s1.split("\n"), ok), {}), s1);
  eq("v17 fan-out kept on one line", /\{CCSc1ccc\(C\)cc1, CCSc1ccc\(OC\)cc1\}/.test(s1), true);
  eq("status aliases", ["Completed", "workup", "?", "on hold"].map(normStatus), ["done", "running", "idea", "onhold"]);
  const f = makeFilter("prio=A; status!=failed")!;
  eq("filter", [...g.nodes.values()].filter(f).map((n) => n.id), ["smiles:CCBr"]);
  const v = viewGraph(g, { collapsed: new Set(["P1"]) });
  eq("collapsed group → one node", [...v.nodes.values()].filter((n) => n.kind === "group").map((n) => n.members?.length), [4]);
  const sm = (n: { kind: string; text: string }) => n.kind === "smiles" ? n.text : undefined;
  eq("step rxn", stepReactionSmiles(g, "smiles:CCSc1ccccc1", sm), "CCBr>[Na+].[S-]c1ccccc1>CCSc1ccccc1");
  eq("route rxn", routeReactionSmiles(g, "smiles:CCS(=O)c1ccccc1", sm).map((r) => r.rxn), ["CCBr>[Na+].[S-]c1ccccc1>CCSc1ccccc1", "CCSc1ccccc1>>CCS(=O)c1ccccc1"]);
  const L = layoutPlan(g, { rank: "prio" });
  eq("rank columns", L.columns, ["", "A"].slice(L.columns![0] === "" ? 0 : 1));
  const nodes = [...g.nodes.values()].map((n, i) => ({ id: n.id, kind: (n.kind === "link" ? "link" : n.kind) as "smiles", x: 20 + i * 200, y: 40, w: 172, h: 120, smiles: n.kind === "smiles" ? n.text : undefined, title: n.text }));
  const edges = g.edges.map((e) => ({ from: e.from, to: e.to, label: e.label, kind: e.kind, yield: e.yield, reagents: e.reagents }));
  const cdx = planToCdxml(nodes, edges, { groups: [{ id: "P1", title: "P1 Core", color: "teal", x: 10, y: 10, w: 900, h: 200 }], legend: true });
  eq("cdxml arrow kinds", [/NoGo="Cross"/, /HalfLeft/, /Hollow/, /GraphicType="Rectangle"/].map((r) => r.test(cdx)), [true, true, true, true]);
  const svg = planToSvg(nodes, edges, { title: "T", legend: true, style: "elbow", dir: "TB" });
  eq("svg legend + markers", svg.includes("Tried, failed") && svg.includes('id="half"'), true);
}


// binary CDX (built from the documented layout) → structure, arrow, text
{
  const bytes: number[] = [];
  const u16 = (v: number) => bytes.push(v & 255, (v >> 8) & 255);
  const u32 = (v: number) => { u16(v & 0xffff); u16((v >>> 16) & 0xffff); };
  const i32 = (v: number) => u32(v >>> 0);
  const prop = (tag: number, data: number[]) => { u16(tag); u16(data.length); bytes.push(...data); };
  const le16 = (v: number) => [v & 255, (v >> 8) & 255];
  const le32 = (v: number) => { const x = v >>> 0; return [x & 255, (x >> 8) & 255, (x >> 16) & 255, (x >>> 24) & 255]; };
  const P = (x: number, y: number) => [...le32(Math.round(y * 65536)), ...le32(Math.round(x * 65536))];
  const obj = (tag: number, id: number, body: () => void) => { u16(tag); u32(id); body(); u16(0); };
  for (const c of "VjCD0100") bytes.push(c.charCodeAt(0));
  bytes.push(4, 3, 2, 1, ...new Array(16).fill(0));
  obj(0x8000, 1, () => {
    prop(0x0805, le32(14.4 * 65536));
    obj(0x8001, 2, () => {
      obj(0x8003, 3, () => {
        obj(0x8004, 10, () => prop(0x0200, P(100, 100)));
        obj(0x8004, 11, () => prop(0x0200, P(114.4, 100)));
        obj(0x8004, 12, () => { prop(0x0200, P(121.6, 112.47)); prop(0x0402, le16(8)); prop(0x0421, [0xff]); });
        obj(0x8005, 20, () => { prop(0x0604, le32(10)); prop(0x0605, le32(11)); prop(0x0600, le16(2)); });
        obj(0x8005, 21, () => { prop(0x0604, le32(11)); prop(0x0605, le32(12)); prop(0x0601, le16(6)); });
      });
      obj(0x8007, 30, () => { prop(0x0a00, le16(1)); prop(0x0a02, le16(2)); prop(0x0204, [...le32(110 * 65536), ...le32(200 * 65536), ...le32(110 * 65536), ...le32(150 * 65536)]); });
      obj(0x8006, 40, () => { prop(0x0200, P(160, 95)); const txt = [..."NaH, THF"].map((c) => c.charCodeAt(0)); prop(0x0700, [...le16(0), ...txt]); });
    });
  });
  u16(0);
  const d = parseCdx(new Uint8Array(bytes));
  eq("cdx atoms", d.atoms.map((a) => a.el), ["C", "C", "O"]);
  eq("cdx charge", d.atoms[2].charge, -1);
  eq("cdx bonds", d.bonds.map((b) => [b.order, b.stereo]), [[2, 0], [1, 1]]);
  eq("cdx coords (x,y order, bond length)", [Math.round(d.atoms[1].x - d.atoms[0].x), Math.round(d.atoms[0].y)], [1, Math.round(100 / 14.4)]);
  eq("cdx arrow head on the left of the box", d.arrows.length === 1 && d.arrows[0].x2 > d.arrows[0].x1, true);
  eq("cdx text", d.texts.map((t) => t.text), ["NaH, THF"]);
  const mol = "\n  test\n\n  1  0  0  0  0  0  0  0  0  0999 V2000\n    0.0000    0.0000    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0\nM  END";
  const ct = mol.split("\n").flatMap((l) => [l.length, ...[...l].map((c) => c.charCodeAt(0))]);
  eq("mdlct → molfile", mdlctToMolfile(new Uint8Array(ct)), mol);
}

// deuterium: Molfile D, CDXML labels, ChemDraw-style drawing
{

  eq("iso label CD3", JSON.stringify(isotopeLabel("CD3")), JSON.stringify({ heavy: [{ el: "C", H: 0, D: 3, T: 0 }], attach: 0, reversed: false }));
  eq("iso label D3CO", isotopeLabel("D3CO")?.heavy.map((h) => h.el + h.D).join(","), "C3,O0");
  eq("iso label D3CO attaches at O", isotopeLabel("D3CO")?.attach, 1);
  eq("no iso label for OMe", isotopeLabel("OMe"), null);
  const mol = "\n  t\n\n  2  1  0  0  0  0  0  0  0  0999 V2000\n    0.0000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0\n    0.8250    0.0000    0.0000 D   0  0  0  0  0  0  0  0  0  0  0  0\n  1  2  1  0\nM  END";
  eq("molfile D keeps isotope", docToSmiles(parseAny(mol)), "[2H]C");
  const cdxml = `<?xml version="1.0"?><CDXML BondLength="14.4"><page><fragment><n id="1" p="100 100" Element="16" Charge="1"/><n id="2" p="114 100" NodeType="Fragment"><t p="114 100"><s>CD</s><s face="32">3</s></t></n><n id="3" p="86 100"><t p="86 100"><s>D</s><s face="32">3</s><s>C</s></t></n><b id="4" B="1" E="2"/><b id="5" B="1" E="3"/></fragment></page></CDXML>`;
  const d = parseAny(cdxml, "cdxml");
  eq("cdxml CD3 labels → [2H]", docToSmiles(d).split("[2H]").length - 1, 6);
  const svg = renderSVG(d);
  eq("drawn as CD3 / D3C, not ²H atoms", /<tspan[^>]*>D<\/tspan>/.test(svg) || svg.includes(">D<"), true);
}
// formula text: smart vs ChemDraw style; long arrows get bend points
{
  const fmt = (t: string, m: boolean | "auto" | "on" | "off" = true) => richRuns(t, m).map((r) => r.sub ? `_${r.t}` : r.sup ? `^${r.t}` : r.t).join("");
  eq("smart: P1 stays a label", fmt("P1 iodide relay (N3)"), "P1 iodide relay (N_3)");
  eq("smart: Ph2S+ charge", fmt("acid-free Ph2S+–OR"), "acid-free Ph_2S^+–OR");
  eq("smart: (CD3)2S+", fmt("(CD3)2S+"), "(CD_3)_2S^+");
  eq("ChemDraw style: P1 → P₁", fmt("P1", "on"), "P_1");
  eq("off: as typed", fmt("CH2Cl2", "off"), "CH2Cl2");
  const g = parsePlan(["A -> B -> C -> D", "A -> D"]);
  const L = layoutPlan(g);
  const ei = g.edges.findIndex((e) => e.from === "text:A" && e.to === "text:D");
  eq("long arrow routed through 2 slots", L.bends?.get(ei)?.length, 2);
}

// ---- faithful CDXML: untouched ChemDraw objects are written back as they were
{
const CDX = `<?xml version="1.0" encoding="UTF-8" ?>
<!DOCTYPE CDXML SYSTEM "http://www.cambridgesoft.com/xml/cdxml.dtd" >
<CDXML CreationProgram="ChemDraw 22.2.0.3300" BondLength="14.40" LabelFont="24" LabelSize="10" CaptionFont="24" color="0" bgcolor="1">
<colortable><color r="1" g="1" b="1"/><color r="0" g="0" b="0"/><color r="0.8" g="0.1" b="0.1"/></colortable>
<fonttable><font id="24" charset="utf-8" name="Arial"/><font id="25" charset="utf-8" name="Times New Roman"/></fonttable>
<page id="2" BoundingBox="0 0 540 720" HeaderPosition="36" FooterPosition="36" PrintTrimMarks="yes" HeightPages="1" WidthPages="1">
<fragment id="10" BoundingBox="90 90 140 110"><n id="11" p="100 100"/><n id="12" p="114.4 100"/><n id="13" p="121.6 112.47" Element="8" NumHydrogens="1"><t p="118 116" LabelJustification="Left"><s font="24" size="10" color="4" face="96">OH</s></t></n><b id="14" B="11" E="12"/><b id="15" B="12" E="13"/></fragment>
<fragment id="20"><n id="21" p="250 100"/><n id="22" p="264.4 100" NodeType="Nickname"><fragment id="23"><n id="24" p="264.4 100" Element="8"/><n id="25" p="278.8 100"/><n id="26" p="264.4 100" NodeType="ExternalConnectionPoint"/><b id="27" B="24" E="25"/></fragment><t p="262 104"><s font="24" size="10" face="96">OMe</s></t></n><b id="28" B="21" E="22"/></fragment>
<t id="30" p="160 80" CaptionJustification="Center"><s font="25" size="12" face="2">NaH, THF</s><s font="25" size="9" face="32">2</s></t>
<arrow id="40" BoundingBox="150 95 230 105" FillType="None" ArrowheadHead="Full" ArrowheadType="Solid" Head3D="230 100 0" Tail3D="150 100 0"/>
<graphic id="41" SupersededBy="40" BoundingBox="230 100 150 100" GraphicType="Line" ArrowType="FullHead"/>
<graphic id="50" BoundingBox="80 70 300 130" GraphicType="Rectangle" RectangleType="RoundEdge Shadow" color="4"/>
<graphic id="51" BoundingBox="85 85 145 115" GraphicType="Bracket" BracketType="RoundPair"/>
<graphic id="52" BoundingBox="240 95 248 103" GraphicType="Symbol" SymbolType="Plus"/>
<scheme id="60"><step id="61" ReactionStepReactants="10" ReactionStepProducts="20" ReactionStepArrows="40"/></scheme>
</page>
</CDXML>`;

  const d = parseAny(CDX, "cdxml");
  eq("cdxml objects tracked", d.cdxmlSource?.objects.map((o) => o.kind).join(","), "tracked,tracked,tracked,tracked,superseded,raw,raw,tracked,scheme");
  const same = writeCdxml(cloneDoc(d));
  eq("unchanged: header, styles, shapes, nickname, scheme kept", ["ChemDraw 22.2.0.3300", 'name="Times New Roman"', 'color="4" face="96">OH', 'NodeType="Nickname"', "RoundEdge Shadow", "RoundPair", 'SupersededBy="40"', "<scheme"].every((x) => same.includes(x)), true);
  const d2 = cloneDoc(d); d2.atoms.find((x) => Math.abs(x.x * 14.4 - 250) < 0.1)!.y -= 0.5;
  const o2 = writeCdxml(d2);
  eq("moved atom: its fragment rewritten, others verbatim, scheme dropped", [!o2.includes('<fragment id="20"'), o2.includes('<fragment id="10"'), !o2.includes("<scheme"), o2.includes("RoundEdge Shadow"), o2.includes('<font id="3"')].join(), "true,true,true,true,true");
  const back = parseAny(o2, "cdxml").atoms.find((x) => Math.abs(x.x * 14.4 - 250) < 0.1);
  eq("rewritten fragment stays in place", back && Math.round(back.y * 14.4 * 100) / 100, 92.8);
  const d3 = cloneDoc(d); d3.arrows = [];
  const o3 = writeCdxml(d3);
  eq("deleted arrow takes its legacy twin along", !o3.includes('id="40"') && !o3.includes('SupersededBy="40"'), true);
  const d4 = cloneDoc(d); const c = d4.atoms[0]; const n = addAtom(d4, "N", c.x - 1, c.y + 0.5, {}); addBond(d4, c.id, n.id, 1, 0);
  const o4 = writeCdxml(d4);
  eq("new bond to an old fragment rewrites only that fragment", !o4.includes('<fragment id="10"') && o4.includes('<fragment id="20"') && /Element="7"/.test(o4), true);
}
console.log(fails ? `\n${fails} FAILURES` : "\nALL OK");
process.exit(fails ? 1 : 0);
