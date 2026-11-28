// ChemGame content. All SMILES are checked by test/data.test.ts (parse + distinct canonical answers).

export interface Molecule { name: string; smiles: string; fg: string; groups: string[]; noBingo?: boolean; level: 1 | 2 | 3; alt?: string[] }

/** Molecules for Mystery Molecule and Group Bingo. groups = every functional group present (most specific name: an epoxide is not also listed as ether, a lactone is an ester). */
export const MOLECULES: Molecule[] = [
  { name: "Ethanol", smiles: "CCO", fg: "Alcohol", groups: ["Alcohol"], level: 1 },
  { name: "Acetone", smiles: "CC(C)=O", fg: "Ketone", groups: ["Ketone"], level: 1, alt: ["propan-2-one", "propanone"] },
  { name: "Acetic acid", smiles: "CC(=O)O", fg: "Carboxylic acid", groups: ["Carboxylic acid"], level: 1, alt: ["ethanoic acid"] },
  { name: "Ethyl acetate", smiles: "CCOC(C)=O", fg: "Ester", groups: ["Ester"], level: 1 },
  { name: "Diethyl ether", smiles: "CCOCC", fg: "Ether", groups: ["Ether"], level: 1 },
  { name: "Acetaldehyde", smiles: "CC=O", fg: "Aldehyde", groups: ["Aldehyde"], level: 1, alt: ["ethanal"] },
  { name: "Benzene", smiles: "c1ccccc1", fg: "Arene", groups: ["Arene"], level: 1 },
  { name: "Toluene", smiles: "Cc1ccccc1", fg: "Arene", groups: ["Arene"], level: 1 },
  { name: "Phenol", smiles: "Oc1ccccc1", fg: "Phenol", groups: ["Phenol", "Arene"], level: 1 },
  { name: "Aniline", smiles: "Nc1ccccc1", fg: "Amine", groups: ["Amine", "Arene"], level: 1 },
  { name: "Benzaldehyde", smiles: "O=Cc1ccccc1", fg: "Aldehyde", groups: ["Aldehyde", "Arene"], level: 1 },
  { name: "Benzoic acid", smiles: "O=C(O)c1ccccc1", fg: "Carboxylic acid", groups: ["Carboxylic acid", "Arene"], level: 1 },
  { name: "Acetophenone", smiles: "CC(=O)c1ccccc1", fg: "Ketone", groups: ["Ketone", "Arene"], level: 1 },
  { name: "Anisole", smiles: "COc1ccccc1", fg: "Ether", groups: ["Ether", "Arene"], level: 1, alt: ["methoxybenzene"] },
  { name: "Nitrobenzene", smiles: "O=[N+]([O-])c1ccccc1", fg: "Nitro compound", groups: ["Nitro", "Arene"], level: 1 },
  { name: "Styrene", smiles: "C=Cc1ccccc1", fg: "Alkene", groups: ["Alkene", "Arene"], level: 1 },
  { name: "Cyclohexanone", smiles: "O=C1CCCCC1", fg: "Ketone", groups: ["Ketone"], level: 1 },
  { name: "Cyclohexene", smiles: "C1=CCCCC1", fg: "Alkene", groups: ["Alkene"], level: 1 },
  { name: "Acetonitrile", smiles: "CC#N", fg: "Nitrile", groups: ["Nitrile"], level: 1 },
  { name: "Benzonitrile", smiles: "N#Cc1ccccc1", fg: "Nitrile", groups: ["Nitrile", "Arene"], level: 1 },
  { name: "Triethylamine", smiles: "CCN(CC)CC", fg: "Amine", groups: ["Amine"], level: 1 },
  { name: "Acetamide", smiles: "CC(N)=O", fg: "Amide", groups: ["Amide"], level: 1 },
  { name: "Acetyl chloride", smiles: "CC(=O)Cl", fg: "Acid chloride", groups: ["Acid chloride"], level: 1 },
  { name: "Acetic anhydride", smiles: "CC(=O)OC(C)=O", fg: "Anhydride", groups: ["Anhydride"], level: 2 },
  { name: "Chlorobenzene", smiles: "Clc1ccccc1", fg: "Aryl halide", groups: ["Halide", "Arene"], level: 1 },
  { name: "Bromoethane", smiles: "CCBr", fg: "Alkyl halide", groups: ["Halide"], level: 1, alt: ["ethyl bromide"] },
  { name: "1-Propyne", smiles: "C#CC", fg: "Alkyne", groups: ["Alkyne"], level: 1, alt: ["propyne"] },
  { name: "Pyridine", smiles: "c1ccncc1", fg: "Heteroarene", groups: ["Heteroarene"], level: 2 },
  { name: "Pyrrole", smiles: "c1cc[nH]c1", fg: "Heteroarene", groups: ["Heteroarene"], level: 2 },
  { name: "Furan", smiles: "c1ccoc1", fg: "Heteroarene", groups: ["Heteroarene"], level: 2 },
  { name: "Thiophene", smiles: "c1ccsc1", fg: "Heteroarene", groups: ["Heteroarene"], level: 2 },
  { name: "Indole", smiles: "c1ccc2[nH]ccc2c1", fg: "Heteroarene", groups: ["Heteroarene", "Arene"], level: 2 },
  { name: "Naphthalene", smiles: "c1ccc2ccccc2c1", fg: "Arene", groups: ["Arene"], level: 2 },
  { name: "Tetrahydrofuran (THF)", smiles: "C1CCOC1", fg: "Ether", groups: ["Ether"], level: 2 },
  { name: "N,N-Dimethylformamide (DMF)", smiles: "CN(C)C=O", fg: "Amide", groups: ["Amide"], level: 2 },
  { name: "Dimethyl sulfoxide (DMSO)", smiles: "CS(C)=O", fg: "Sulfoxide", groups: ["Sulfoxide"], level: 2 },
  { name: "Morpholine", smiles: "C1COCCN1", fg: "Amine", groups: ["Amine", "Ether"], level: 2 },
  { name: "Piperidine", smiles: "C1CCNCC1", fg: "Amine", groups: ["Amine"], level: 2 },
  { name: "Urea", smiles: "NC(N)=O", fg: "Urea", groups: ["Urea"], level: 2 },
  { name: "Glycine", smiles: "NCC(=O)O", fg: "Amino acid", groups: ["Amine", "Carboxylic acid"], level: 2 },
  { name: "Alanine", smiles: "CC(N)C(=O)O", fg: "Amino acid", groups: ["Amine", "Carboxylic acid"], level: 2 },
  { name: "Benzyl alcohol", smiles: "OCc1ccccc1", fg: "Alcohol", groups: ["Alcohol", "Arene"], level: 2 },
  { name: "Benzylamine", smiles: "NCc1ccccc1", fg: "Amine", groups: ["Amine", "Arene"], level: 2 },
  { name: "Methyl benzoate", smiles: "COC(=O)c1ccccc1", fg: "Ester", groups: ["Ester", "Arene"], level: 2 },
  { name: "Benzophenone", smiles: "O=C(c1ccccc1)c1ccccc1", fg: "Ketone", groups: ["Ketone", "Arene"], level: 2 },
  { name: "Cinnamaldehyde", smiles: "O=C/C=C/c1ccccc1", fg: "Aldehyde", groups: ["Aldehyde", "Alkene", "Arene"], level: 2 },
  { name: "ε-Caprolactone", smiles: "O=C1CCCCCO1", fg: "Ester", groups: ["Ester"], level: 2, alt: ["caprolactone"] },
  { name: "γ-Butyrolactone", smiles: "O=C1CCCO1", fg: "Ester", groups: ["Ester"], level: 2, alt: ["butyrolactone", "GBL"] },
  { name: "Methyl vinyl ketone", smiles: "C=CC(C)=O", fg: "Ketone", groups: ["Ketone", "Alkene"], level: 2, alt: ["but-3-en-2-one"] },
  { name: "Acrylonitrile", smiles: "C=CC#N", fg: "Nitrile", groups: ["Nitrile", "Alkene"], level: 2 },
  { name: "Thioanisole", smiles: "CSc1ccccc1", fg: "Thioether", groups: ["Thioether", "Arene"], level: 2 },
  { name: "Ethylene oxide", smiles: "C1CO1", fg: "Epoxide", groups: ["Epoxide"], level: 2, alt: ["oxirane"] },
  { name: "Aspirin", smiles: "CC(=O)Oc1ccccc1C(=O)O", fg: "Ester", groups: ["Ester", "Carboxylic acid", "Arene"], level: 3, alt: ["acetylsalicylic acid"] },
  { name: "Paracetamol", smiles: "CC(=O)Nc1ccc(O)cc1", fg: "Amide", groups: ["Amide", "Phenol", "Arene"], level: 3, alt: ["acetaminophen"] },
  { name: "Ibuprofen", smiles: "CC(C)Cc1ccc(C(C)C(=O)O)cc1", fg: "Carboxylic acid", groups: ["Carboxylic acid", "Arene"], level: 3 },
  { name: "Caffeine", smiles: "Cn1cnc2c1c(=O)n(C)c(=O)n2C", fg: "Heteroarene", groups: ["Heteroarene"], noBingo: true, level: 3 },
  { name: "Vanillin", smiles: "COc1cc(C=O)ccc1O", fg: "Aldehyde", groups: ["Aldehyde", "Ether", "Phenol", "Arene"], level: 3 },
  { name: "Salicylic acid", smiles: "O=C(O)c1ccccc1O", fg: "Carboxylic acid", groups: ["Carboxylic acid", "Phenol", "Arene"], level: 3 },
  { name: "Nicotine", smiles: "CN1CCCC1c1cccnc1", fg: "Amine", groups: ["Amine", "Heteroarene"], level: 3 },
  { name: "Menthol", smiles: "CC(C)C1CCC(C)CC1O", fg: "Alcohol", groups: ["Alcohol"], level: 3 },
  { name: "Benzocaine", smiles: "CCOC(=O)c1ccc(N)cc1", fg: "Ester", groups: ["Ester", "Amine", "Arene"], level: 3 },
  { name: "Lidocaine", smiles: "CCN(CC)CC(=O)Nc1c(C)cccc1C", fg: "Amide", groups: ["Amide", "Amine", "Arene"], level: 3 },
  { name: "Di-tert-butyl dicarbonate (Boc₂O)", smiles: "CC(C)(C)OC(=O)OC(=O)OC(C)(C)C", fg: "Anhydride", groups: ["Anhydride"], noBingo: true, level: 3, alt: ["Boc anhydride", "Boc2O"] },
  { name: "Triphenylphosphine", smiles: "c1ccc(P(c2ccccc2)c2ccccc2)cc1", fg: "Phosphine", groups: ["Phosphine", "Arene"], level: 3, alt: ["PPh3"] },
  { name: "Ethyl acetoacetate", smiles: "CCOC(=O)CC(C)=O", fg: "Ester", groups: ["Ester", "Ketone"], level: 3 },
  { name: "Diethyl malonate", smiles: "CCOC(=O)CC(=O)OCC", fg: "Ester", groups: ["Ester"], level: 3 },
  { name: "Dopamine", smiles: "NCCc1ccc(O)c(O)c1", fg: "Amine", groups: ["Amine", "Phenol", "Arene"], level: 3 },
  { name: "Serotonin", smiles: "NCCc1c[nH]c2ccc(O)cc12", fg: "Amine", groups: ["Amine", "Phenol", "Heteroarene", "Arene"], level: 3 },
  { name: "Phenylalanine", smiles: "NC(Cc1ccccc1)C(=O)O", fg: "Amino acid", groups: ["Amine", "Carboxylic acid", "Arene"], level: 3 },
  { name: "Methyl salicylate", smiles: "COC(=O)c1ccccc1O", fg: "Ester", groups: ["Ester", "Phenol", "Arene"], level: 3 },
];

export const GROUPS = [...new Set(MOLECULES.flatMap((m) => m.groups))].sort();

// ------------------------------------------------------------------ transformations (Transform Link)
export interface Transform {
  sm: string;           // starting material(s), "." separated
  reagents: string;     // shown above the arrow
  answer: string;       // product
  wrong: string[];      // three distractors
  name: string;         // reaction name / type
  why: string;          // one-line explanation
  level: 1 | 2 | 3;
}

export const TRANSFORMS: Transform[] = [
  { sm: "O=Cc1ccccc1", reagents: "1. MeMgBr, Et₂O  2. H₃O⁺", answer: "CC(O)c1ccccc1", wrong: ["CC(=O)c1ccccc1", "OCc1ccccc1", "CCc1ccccc1"], name: "Grignard addition", why: "The carbanion adds to the aldehyde C=O; acidic work-up gives the secondary alcohol.", level: 1 },
  { sm: "O=C1CCCCC1", reagents: "NaBH₄, MeOH", answer: "OC1CCCCC1", wrong: ["C1=CCCCC1", "C1CCCCC1", "CC1(O)CCCCC1"], name: "Hydride reduction", why: "NaBH₄ reduces ketones to secondary alcohols.", level: 1 },
  { sm: "CCCCCCO", reagents: "PCC, CH₂Cl₂", answer: "CCCCCC=O", wrong: ["CCCCCC(=O)O", "C=CCCCC", "CCCCCCOCCCCCC"], name: "PCC oxidation", why: "PCC (anhydrous) stops at the aldehyde.", level: 1 },
  { sm: "OCc1ccccc1", reagents: "KMnO₄, NaOH, Δ; then H₃O⁺", answer: "O=C(O)c1ccccc1", wrong: ["O=Cc1ccccc1", "Cc1ccccc1", "Oc1ccccc1"], name: "Permanganate oxidation", why: "Strong aqueous oxidants take primary alcohols all the way to the carboxylic acid.", level: 1 },
  { sm: "C=Cc1ccccc1", reagents: "1. BH₃·THF  2. H₂O₂, NaOH", answer: "OCCc1ccccc1", wrong: ["CC(O)c1ccccc1", "CCc1ccccc1", "O=CCc1ccccc1"], name: "Hydroboration–oxidation", why: "Anti-Markovnikov: boron (then OH) goes to the less substituted carbon.", level: 1 },
  { sm: "C=Cc1ccccc1", reagents: "1. Hg(OAc)₂, H₂O  2. NaBH₄", answer: "CC(O)c1ccccc1", wrong: ["OCCc1ccccc1", "CC(=O)c1ccccc1", "CCc1ccccc1"], name: "Oxymercuration", why: "Markovnikov hydration without carbocation rearrangement.", level: 1 },
  { sm: "C=CC", reagents: "HBr", answer: "CC(C)Br", wrong: ["CCCBr", "CC(Br)CBr", "CC(C)O"], name: "Hydrohalogenation", why: "Markovnikov: H⁺ adds to give the more stable secondary cation.", level: 1 },
  { sm: "C=CCC", reagents: "HBr, ROOR, hν", answer: "BrCCCC", wrong: ["CCC(C)Br", "BrCC(Br)CC", "OCCCC"], name: "Radical HBr addition", why: "With peroxides Br· adds first, to the terminal carbon (anti-Markovnikov).", level: 2 },
  { sm: "C1=CCCCC1", reagents: "Br₂, CH₂Cl₂", answer: "BrC1CCCCC1Br", wrong: ["BrC1CCCCC1", "BrC1C=CCCC1", "OC1CCCCC1O"], name: "Bromination of an alkene", why: "Anti addition through a bromonium ion gives trans-1,2-dibromocyclohexane.", level: 1 },
  { sm: "C1=CCCCC1", reagents: "NBS, AIBN, CCl₄, Δ", answer: "BrC1C=CCCC1", wrong: ["BrC1CCCCC1Br", "BrC1CCCCC1", "BrC1=CCCCC1"], name: "Allylic bromination", why: "NBS keeps Br₂ low, so the allylic radical substitution wins over addition.", level: 2 },
  { sm: "CC1=CCCCC1", reagents: "1. O₃, −78 °C  2. Me₂S", answer: "CC(=O)CCCCC=O", wrong: ["CC(=O)CCCCC(=O)O", "CC1CCCCC1=O", "O=CCCCCC=O"], name: "Ozonolysis (reductive)", why: "The ring C=C is cleaved; the trisubstituted carbon becomes a ketone, the other an aldehyde.", level: 2 },
  { sm: "C=CC=C.O=C1C=CC(=O)O1", reagents: "toluene, Δ", answer: "O=C1OC(=O)C2CC=CCC12", wrong: ["C1=CCCCC1", "O=C1OC(=O)c2ccccc12", "C=CC=CC1CC(=O)OC1=O"], name: "Diels–Alder", why: "[4+2] cycloaddition of diene and dienophile builds the cyclohexene ring.", level: 2 },
  { sm: "CC(=O)O.CCO", reagents: "H₂SO₄ (cat.), Δ", answer: "CCOC(C)=O", wrong: ["CCOCC", "CC=O", "CC(=O)OC(C)=O"], name: "Fischer esterification", why: "Acid-catalysed condensation of acid and alcohol (equilibrium; remove water).", level: 1 },
  { sm: "COC(=O)c1ccccc1", reagents: "1. NaOH, H₂O, Δ  2. H₃O⁺", answer: "O=C(O)c1ccccc1", wrong: ["OCc1ccccc1", "O=Cc1ccccc1", "COc1ccccc1"], name: "Saponification", why: "Hydroxide attacks the ester; acidification liberates the carboxylic acid.", level: 1 },
  { sm: "CCOC(=O)c1ccccc1", reagents: "1. LiAlH₄, THF  2. H₂O", answer: "OCc1ccccc1", wrong: ["O=Cc1ccccc1", "O=C(O)c1ccccc1", "Cc1ccccc1"], name: "LiAlH₄ reduction", why: "LiAlH₄ reduces esters past the aldehyde to the primary alcohol.", level: 1 },
  { sm: "CCOC(=O)c1ccccc1", reagents: "DIBAL-H (1 eq), −78 °C", answer: "O=Cc1ccccc1", wrong: ["OCc1ccccc1", "O=C(O)c1ccccc1", "CCOC(O)c1ccccc1"], name: "DIBAL-H reduction", why: "At −78 °C the tetrahedral intermediate survives until work-up, releasing the aldehyde.", level: 2 },
  { sm: "O=Cc1ccccc1", reagents: "Ph₃P=CH₂, THF", answer: "C=Cc1ccccc1", wrong: ["CC(O)c1ccccc1", "C(=Cc1ccccc1)c1ccccc1", "O=CCc1ccccc1"], name: "Wittig olefination", why: "The ylide swaps C=O for C=CH₂ (driven by Ph₃P=O formation).", level: 1 },
  { sm: "O=Cc1ccccc1.CC(C)=O", reagents: "NaOH, EtOH/H₂O, Δ", answer: "CC(=O)/C=C/c1ccccc1", wrong: ["CC(=O)CC(O)c1ccccc1", "O=C(/C=C/c1ccccc1)/C=C/c1ccccc1", "O=C/C=C/c1ccccc1"], name: "Claisen–Schmidt (aldol) condensation", why: "Acetone enolate adds to benzaldehyde; heating dehydrates to the conjugated enone.", level: 2 },
  { sm: "c1ccccc1", reagents: "CH₃COCl, AlCl₃", answer: "CC(=O)c1ccccc1", wrong: ["CCc1ccccc1", "Clc1ccccc1", "CC(=O)Oc1ccccc1"], name: "Friedel–Crafts acylation", why: "The acylium ion is the electrophile; no rearrangement, no polyacylation.", level: 1 },
  { sm: "Cc1ccccc1", reagents: "HNO₃, H₂SO₄", answer: "Cc1ccc([N+](=O)[O-])cc1", wrong: ["Cc1cccc([N+](=O)[O-])c1", "O=[N+]([O-])c1ccccc1", "O=C(O)c1ccc([N+](=O)[O-])cc1"], name: "Nitration (o/p director)", why: "Methyl is an activating ortho/para director; para shown (ortho also forms).", level: 1 },
  { sm: "O=[N+]([O-])c1ccccc1", reagents: "HNO₃, H₂SO₄, Δ", answer: "O=[N+]([O-])c1cccc([N+](=O)[O-])c1", wrong: ["O=[N+]([O-])c1ccc([N+](=O)[O-])cc1", "O=[N+]([O-])c1ccccc1[N+](=O)[O-]", "Nc1ccccc1"], name: "Nitration (meta director)", why: "NO₂ is a deactivating meta director.", level: 2 },
  { sm: "O=[N+]([O-])c1ccccc1", reagents: "H₂, Pd/C, EtOH", answer: "Nc1ccccc1", wrong: ["Oc1ccccc1", "NC1CCCCC1", "c1ccc(N=Nc2ccccc2)cc1"], name: "Nitro reduction", why: "Catalytic hydrogenation (or Sn/HCl, Fe/HCl) gives the aniline.", level: 1 },
  { sm: "Nc1ccccc1", reagents: "1. NaNO₂, HBr, 0 °C  2. CuBr", answer: "Brc1ccccc1", wrong: ["Nc1ccc(Br)cc1", "Oc1ccccc1", "Clc1ccccc1"], name: "Sandmeyer reaction", why: "The diazonium salt is replaced by Br via Cu(I).", level: 2 },
  { sm: "Oc1ccccc1", reagents: "1. NaH, DMF  2. CH₃I", answer: "COc1ccccc1", wrong: ["Cc1ccccc1O", "COC(=O)c1ccccc1", "Ic1ccccc1"], name: "Williamson ether synthesis", why: "The phenoxide does an SN2 on methyl iodide.", level: 1 },
  { sm: "CCCCBr", reagents: "NaCN, DMSO", answer: "CCCCC#N", wrong: ["CCCC#N", "C=CCC", "CCCCO"], name: "SN2 substitution", why: "Cyanide displaces bromide on a primary carbon; the chain grows by one C.", level: 1 },
  { sm: "CCC(C)(C)Br", reagents: "KOtBu, tBuOH, Δ", answer: "C=C(C)CC", wrong: ["CC=C(C)C", "CCC(C)(C)OC(C)(C)C", "CCC(C)(C)O"], name: "E2 (Hofmann)", why: "A bulky base removes the more accessible primary H → less substituted alkene.", level: 2 },
  { sm: "CCC(C)(C)Br", reagents: "NaOEt, EtOH, Δ", answer: "CC=C(C)C", wrong: ["C=C(C)CC", "CCOC(C)(C)CC", "CCC(C)(C)O"], name: "E2 (Zaitsev)", why: "A small base gives the more substituted, more stable alkene.", level: 2 },
  { sm: "OC1CCCCC1", reagents: "(COCl)₂, DMSO, −78 °C; then Et₃N", answer: "O=C1CCCCC1", wrong: ["C1=CCCCC1", "ClC1CCCCC1", "O=C1CCCCCO1"], name: "Swern oxidation", why: "Activated DMSO oxidises secondary alcohols to ketones under mild conditions.", level: 2 },
  { sm: "Br[Mg]c1ccccc1", reagents: "1. CO₂ (dry ice)  2. H₃O⁺", answer: "O=C(O)c1ccccc1", wrong: ["O=Cc1ccccc1", "O=C(c1ccccc1)c1ccccc1", "Oc1ccccc1"], name: "Grignard carboxylation", why: "The Grignard adds to CO₂; protonation gives the carboxylic acid.", level: 1 },
  { sm: "CCOC(C)=O", reagents: "1. PhMgBr (2 eq)  2. H₃O⁺", answer: "CC(O)(c1ccccc1)c1ccccc1", wrong: ["CC(=O)c1ccccc1", "O=C(c1ccccc1)c1ccccc1", "CC(O)c1ccccc1"], name: "Double Grignard addition to an ester", why: "The ketone formed first is more reactive, so a second equivalent adds → tertiary alcohol.", level: 2 },
  { sm: "C1=CCCCC1", reagents: "mCPBA, CH₂Cl₂", answer: "C1CCC2OC2C1", wrong: ["OC1CCCCC1", "O=C1CCCCC1", "OC1CCCCC1O"], name: "Epoxidation", why: "The peracid delivers one O atom to the C=C in a concerted step.", level: 1 },
  { sm: "C1=CCCCC1", reagents: "OsO₄ (cat.), NMO", answer: "OC1CCCCC1O", wrong: ["C1CCC2OC2C1", "O=CCCCCC=O", "OC1CCCCC1"], name: "Dihydroxylation", why: "Syn addition via an osmate ester → cis-1,2-diol.", level: 1 },
  { sm: "CCOC(C)=O", reagents: "1. NaOEt, EtOH  2. H₃O⁺", answer: "CCOC(=O)CC(C)=O", wrong: ["CC(C)=O", "CCOC(=O)CC(=O)OCC", "CCOC(=O)/C=C/C"], name: "Claisen condensation", why: "An ester enolate attacks a second ester; loss of EtO⁻ gives the β-keto ester.", level: 2 },
  { sm: "O=C1CCCCC1.NCc1ccccc1", reagents: "NaBH(OAc)₃, AcOH, DCE", answer: "C(NC1CCCCC1)c1ccccc1", wrong: ["C(N=C1CCCCC1)c1ccccc1", "OC1CCCCC1", "O=C(NC1CCCCC1)c1ccccc1"], name: "Reductive amination", why: "The iminium formed in situ is reduced faster than the ketone.", level: 2 },
  { sm: "O=C(O)c1ccccc1.C1COCCN1", reagents: "HATU, DIPEA, DMF", answer: "O=C(c1ccccc1)N1CCOCC1", wrong: ["O=C(OCCN)c1ccccc1", "C(c1ccccc1)N1CCOCC1", "O=C(O)c1ccccc1N1CCOCC1"], name: "Amide coupling", why: "HATU activates the acid; the amine attacks to form the amide.", level: 2 },
  { sm: "COc1ccc(Br)cc1.OB(O)c1ccccc1", reagents: "Pd(PPh₃)₄, K₂CO₃, dioxane/H₂O, 90 °C", answer: "COc1ccc(-c2ccccc2)cc1", wrong: ["COc1ccccc1", "c1ccc(-c2ccccc2)cc1", "COc1ccc(-c2ccc(OC)cc2)cc1"], name: "Suzuki coupling", why: "Oxidative addition, transmetalation and reductive elimination join the two aryl groups.", level: 2 },
  { sm: "NCc1ccccc1", reagents: "Boc₂O, Et₃N, CH₂Cl₂", answer: "CC(C)(C)OC(=O)NCc1ccccc1", wrong: ["CC(C)(C)NCc1ccccc1", "CC(=O)NCc1ccccc1", "O=C(O)NCc1ccccc1"], name: "Boc protection", why: "The amine attacks Boc₂O to form the carbamate (CO₂ + tBuOH released).", level: 2 },
  { sm: "CC(C)(C)OC(=O)NCc1ccccc1", reagents: "TFA, CH₂Cl₂", answer: "NCc1ccccc1", wrong: ["CC(C)(C)NCc1ccccc1", "O=C(O)NCc1ccccc1", "OCc1ccccc1"], name: "Boc deprotection", why: "Acid cleaves the tert-butyl carbamate (isobutene + CO₂).", level: 2 },
  { sm: "CC(=O)c1ccccc1", reagents: "N₂H₄, KOH, ethylene glycol, Δ", answer: "CCc1ccccc1", wrong: ["CC(O)c1ccccc1", "C=Cc1ccccc1", "CC(=NN)c1ccccc1"], name: "Wolff–Kishner reduction", why: "The hydrazone loses N₂ under strong base: C=O → CH₂.", level: 2 },
  { sm: "O=C1CCCCC1", reagents: "mCPBA, CH₂Cl₂", answer: "O=C1CCCCCO1", wrong: ["C1CCC2OC2C1", "O=C(O)CCCCC(=O)O", "O=C1CCCC1"], name: "Baeyer–Villiger oxidation", why: "An O atom inserts next to the carbonyl → ring-expanded lactone.", level: 2 },
  { sm: "C=CC(C)=O.CCOC(=O)CC(=O)OCC", reagents: "NaOEt (cat.), EtOH", answer: "CCOC(=O)C(CCC(C)=O)C(=O)OCC", wrong: ["CCOC(=O)C(=CCC(C)=O)C(=O)OCC", "CCOC(=O)C(C(C)(O)C=C)C(=O)OCC", "CC(=O)CCC(=O)OCC"], name: "Michael addition", why: "The soft malonate enolate adds 1,4 to the enone.", level: 3 },
  { sm: "O=C1CCCCC1.OCCO", reagents: "TsOH (cat.), toluene, Dean–Stark", answer: "C1CCC2(CC1)OCCO2", wrong: ["OCCOC1CCCCC1", "OC1CCCCC1", "O=C1CCCCC1OCCO"], name: "Acetal protection", why: "Acid-catalysed acetal formation; removing water drives it to completion.", level: 2 },
  { sm: "N#Cc1ccccc1", reagents: "1. LiAlH₄  2. H₂O", answer: "NCc1ccccc1", wrong: ["O=Cc1ccccc1", "O=C(O)c1ccccc1", "Nc1ccccc1"], name: "Nitrile reduction", why: "Two hydride additions turn C≡N into CH₂NH₂.", level: 2 },
  { sm: "N#Cc1ccccc1", reagents: "H₂SO₄, H₂O, Δ", answer: "O=C(O)c1ccccc1", wrong: ["NCc1ccccc1", "O=Cc1ccccc1", "Oc1ccccc1"], name: "Nitrile hydrolysis", why: "Via the amide all the way to the carboxylic acid.", level: 1 },
  { sm: "O=C(O)c1ccccc1", reagents: "SOCl₂, Δ", answer: "O=C(Cl)c1ccccc1", wrong: ["Clc1ccccc1", "O=C(O)c1ccc(Cl)cc1", "ClCc1ccccc1"], name: "Acid chloride formation", why: "SOCl₂ converts the OH into a leaving group; SO₂ and HCl escape.", level: 1 },
  { sm: "CC#C", reagents: "1. NaNH₂  2. CH₃CH₂Br", answer: "CCC#CC", wrong: ["CC=CCC", "CC(Br)=C", "C#CCCC"], name: "Alkyne alkylation", why: "The terminal acetylide (pKa ≈ 25) is a good nucleophile for SN2 on primary halides.", level: 2 },
  { sm: "CCCC#CC", reagents: "H₂, Lindlar catalyst", answer: "CCC/C=C\\C", wrong: ["CCC/C=C/C", "CCCCCC", "CCCC(C)=O"], name: "Lindlar hydrogenation", why: "The poisoned catalyst stops at the alkene, with syn addition → cis (Z).", level: 3 },
  { sm: "CCCC#CC", reagents: "Na, NH₃(l), −33 °C", answer: "CCC/C=C/C", wrong: ["CCC/C=C\\C", "CCCCCC", "CCCC#C"], name: "Dissolving-metal reduction", why: "Radical-anion intermediates give the trans (E) alkene.", level: 3 },
];

// ------------------------------------------------------------------ multistep routes (Route Forge)
export interface RouteStep {
  correct: string;
  options: string[];          // includes `correct`
  product: string;            // SMILES after the step
  productName: string;
  hint: string;
  wrongWhy?: Record<string, string>;
}
export interface RouteLevel { title: string; story: string; start: string; startName: string; target: string; targetName: string; steps: RouteStep[]; level: 1 | 2 | 3 }

export const ROUTES: RouteLevel[] = [
  {
    title: "Styrene from benzene", level: 1, story: "Make the polystyrene monomer from benzene in three steps.",
    start: "c1ccccc1", startName: "benzene", target: "C=Cc1ccccc1", targetName: "styrene",
    steps: [
      { correct: "CH₃COCl, AlCl₃", options: ["CH₃COCl, AlCl₃", "CH₃Cl, AlCl₃", "Br₂, FeBr₃", "HNO₃, H₂SO₄"], product: "CC(=O)c1ccccc1", productName: "acetophenone", hint: "Install a two-carbon unit that you can later turn into C=C.",
        wrongWhy: { "CH₃Cl, AlCl₃": "That only adds one carbon (toluene), and Friedel–Crafts alkylation over-alkylates.", "Br₂, FeBr₃": "Bromobenzene: no C–C bond formed.", "HNO₃, H₂SO₄": "Nitrobenzene: no carbon chain." } },
      { correct: "NaBH₄, MeOH", options: ["NaBH₄, MeOH", "KMnO₄, Δ", "mCPBA", "PCC"], product: "CC(O)c1ccccc1", productName: "1-phenylethanol", hint: "Reduce the ketone to an alcohol that can be dehydrated.",
        wrongWhy: { "KMnO₄, Δ": "Strong oxidation cleaves the side chain to benzoic acid.", "mCPBA": "Baeyer–Villiger gives phenyl acetate.", "PCC": "PCC oxidises alcohols; there is nothing to oxidise." } },
      { correct: "TsOH, toluene, Δ", options: ["TsOH, toluene, Δ", "NaBH₄", "O₃; Me₂S", "H₂, Pd/C"], product: "C=Cc1ccccc1", productName: "styrene", hint: "Acid-catalysed elimination of water (E1).",
        wrongWhy: { "NaBH₄": "No carbonyl left to reduce.", "O₃; Me₂S": "Ozone needs a C=C.", "H₂, Pd/C": "Hydrogenolysis of the benzylic C–O gives ethylbenzene." } },
    ],
  },
  {
    title: "Triphenylmethanol", level: 1, story: "From toluene to the classic Grignard teaching product.",
    start: "Cc1ccccc1", startName: "toluene", target: "OC(c1ccccc1)(c1ccccc1)c1ccccc1", targetName: "triphenylmethanol",
    steps: [
      { correct: "KMnO₄, H₂O, Δ; then H₃O⁺", options: ["KMnO₄, H₂O, Δ; then H₃O⁺", "NBS, hν", "Br₂, FeBr₃", "PCC"], product: "O=C(O)c1ccccc1", productName: "benzoic acid", hint: "Oxidise the benzylic methyl group completely.",
        wrongWhy: { "NBS, hν": "Benzyl bromide — useful, but not on the way to an ester.", "Br₂, FeBr₃": "Ring bromination (o/p-bromotoluene).", "PCC": "PCC does not oxidise C–H bonds." } },
      { correct: "MeOH, H₂SO₄ (cat.), Δ", options: ["MeOH, H₂SO₄ (cat.), Δ", "MeOH, NaOH", "MeOH, rt (no catalyst)", "LiAlH₄"], product: "COC(=O)c1ccccc1", productName: "methyl benzoate", hint: "Fischer esterification.",
        wrongWhy: { "MeOH, NaOH": "Base just makes sodium benzoate.", "MeOH, rt (no catalyst)": "Without an acid catalyst (and heat) esterification is far too slow.", "LiAlH₄": "Reduces the acid to benzyl alcohol." } },
      { correct: "PhMgBr (2.2 eq), Et₂O; then H₃O⁺", options: ["PhMgBr (2.2 eq), Et₂O; then H₃O⁺", "PhMgBr (1 eq), −78 °C", "PhLi, then CO₂", "Ph₃P=CH₂"], product: "OC(c1ccccc1)(c1ccccc1)c1ccccc1", productName: "triphenylmethanol", hint: "Esters take two equivalents of a Grignard reagent.",
        wrongWhy: { "PhMgBr (1 eq), −78 °C": "Gives a mixture: the benzophenone formed reacts faster than the ester.", "PhLi, then CO₂": "Makes another benzoic acid, not the target.", "Ph₃P=CH₂": "Wittig reagents don't react usefully with esters." } },
    ],
  },
  {
    title: "4-Bromoaniline (protecting groups)", level: 2, story: "Aniline over-brominates. Use a protecting group to get just one para-Br.",
    start: "c1ccccc1", startName: "benzene", target: "Nc1ccc(Br)cc1", targetName: "4-bromoaniline",
    steps: [
      { correct: "HNO₃, H₂SO₄", options: ["HNO₃, H₂SO₄", "NaNH₂, NH₃", "NH₃, AlCl₃", "NaNO₂, HCl"], product: "O=[N+]([O-])c1ccccc1", productName: "nitrobenzene", hint: "Nitrogen enters an arene as NO₂⁺.",
        wrongWhy: { "NaNH₂, NH₃": "Benzene has no leaving group for amide to displace.", "NH₃, AlCl₃": "Ammonia just complexes the Lewis acid.", "NaNO₂, HCl": "Nitrous acid does not attack benzene — it is used to diazotise amines." } },
      { correct: "H₂, Pd/C", options: ["H₂, Pd/C", "NaBH₄", "LiAlH₄", "KMnO₄"], product: "Nc1ccccc1", productName: "aniline", hint: "Reduce NO₂ to NH₂.",
        wrongWhy: { "NaBH₄": "NaBH₄ alone does not reduce aromatic nitro groups.", "LiAlH₄": "Aryl nitro + LiAlH₄ gives azo compounds.", "KMnO₄": "That is an oxidant." } },
      { correct: "Ac₂O, pyridine", options: ["Ac₂O, pyridine", "Br₂, H₂O", "AcCl, AlCl₃", "Boc₂O, TFA"], product: "CC(=O)Nc1ccccc1", productName: "acetanilide", hint: "Tame the NH₂: an amide is a weaker activator and is bulky.",
        wrongWhy: { "Br₂, H₂O": "Gives 2,4,6-tribromoaniline at once.", "AcCl, AlCl₃": "The amine binds AlCl₃ and kills Friedel–Crafts.", "Boc₂O, TFA": "TFA removes Boc groups; it does not install them." } },
      { correct: "Br₂, AcOH", options: ["Br₂, AcOH", "NBS, hν", "Cl₂, FeCl₃", "CuBr₂, Δ"], product: "CC(=O)Nc1ccc(Br)cc1", productName: "4-bromoacetanilide", hint: "Electrophilic bromination; the acetamido group directs para.",
        wrongWhy: { "NBS, hν": "Radical conditions — there is no benzylic C–H.", "Cl₂, FeCl₃": "That installs chlorine, not bromine.", "CuBr₂, Δ": "Brominates ketones α, not arenes." } },
      { correct: "HCl (aq), Δ; then NaOH", options: ["HCl (aq), Δ; then NaOH", "NaBH₄", "H₂, Pd/C", "TFA, rt"], product: "Nc1ccc(Br)cc1", productName: "4-bromoaniline", hint: "Hydrolyse the amide to release the amine.",
        wrongWhy: { "NaBH₄": "Doesn't touch amides.", "H₂, Pd/C": "Risk of removing the Br (hydrodehalogenation); amide stays.", "TFA, rt": "Acetamides are stable to TFA (unlike Boc)." } },
    ],
  },
  {
    title: "Paracetamol", level: 1, story: "The industrial-style route from phenol.",
    start: "Oc1ccccc1", startName: "phenol", target: "CC(=O)Nc1ccc(O)cc1", targetName: "paracetamol",
    steps: [
      { correct: "dilute HNO₃, 20 °C", options: ["dilute HNO₃, 20 °C", "conc. HNO₃, H₂SO₄, Δ", "NaNO₂, HCl", "NH₃, 200 °C"], product: "O=[N+]([O-])c1ccc(O)cc1", productName: "4-nitrophenol", hint: "Phenol is very activated: mild nitration (separate p from o).",
        wrongWhy: { "conc. HNO₃, H₂SO₄, Δ": "Picric acid (2,4,6-trinitrophenol) — explosive!", "NaNO₂, HCl": "Nitrosation, not nitration.", "NH₃, 200 °C": "No reaction worth having." } },
      { correct: "H₂, Pd/C", options: ["H₂, Pd/C", "NaBH₄", "Zn, NaOH", "LiAlH₄"], product: "Nc1ccc(O)cc1", productName: "4-aminophenol", hint: "Reduce the nitro group.",
        wrongWhy: { "NaBH₄": "NaBH₄ alone won't reduce Ar–NO₂.", "Zn, NaOH": "Basic Zn gives azoxy/hydrazo compounds.", "LiAlH₄": "Aryl nitro compounds + LiAlH₄ give azo compounds, not anilines." } },
      { correct: "Ac₂O, H₂O, 80 °C", options: ["Ac₂O, H₂O, 80 °C", "AcCl, AlCl₃", "CH₃COOH, rt", "MeI, K₂CO₃"], product: "CC(=O)Nc1ccc(O)cc1", productName: "paracetamol", hint: "N is more nucleophilic than O: selective N-acetylation.",
        wrongWhy: { "AcCl, AlCl₃": "Friedel–Crafts on an aminophenol fails (Lewis-acid complexation).", "CH₃COOH, rt": "The acid alone is not an acylating agent at rt.", "MeI, K₂CO₃": "Alkylation, not acylation." } },
    ],
  },
  {
    title: "cis-Alkene from an alkyne", level: 2, story: "Make (Z)-hept-2-ene from 1-hexyne.",
    start: "C#CCCCC", startName: "1-hexyne", target: "CCCC/C=C\\C", targetName: "(Z)-hept-2-ene",
    steps: [
      { correct: "NaNH₂, NH₃; then CH₃I", options: ["NaNH₂, NH₃; then CH₃I", "CH₃MgBr; then H₂O", "CH₃I, AlCl₃", "HBr; then CH₃Li"], product: "CCCCC#CC", productName: "hept-2-yne", hint: "Deprotonate the terminal alkyne, then SN2.",
        wrongWhy: { "CH₃MgBr; then H₂O": "Makes the acetylide, but water just protonates it back.", "CH₃I, AlCl₃": "No Friedel–Crafts on alkynes.", "HBr; then CH₃Li": "Vinyl bromides don't do SN2." } },
      { correct: "H₂, Lindlar catalyst", options: ["H₂, Lindlar catalyst", "Na, NH₃(l)", "H₂, Pd/C", "HgSO₄, H₂SO₄, H₂O"], product: "CCCC/C=C\\C", productName: "(Z)-hept-2-ene", hint: "Syn addition, and stop at the alkene.",
        wrongWhy: { "Na, NH₃(l)": "Gives the trans (E) alkene.", "H₂, Pd/C": "Over-reduces to heptane.", "HgSO₄, H₂SO₄, H₂O": "Hydration → ketone (heptan-2/3-one)." } },
    ],
  },
  {
    title: "Cyclohexanecarbaldehyde", level: 2, story: "Add one carbon to cyclohexanol and end up with an aldehyde.",
    start: "OC1CCCCC1", startName: "cyclohexanol", target: "O=CC1CCCCC1", targetName: "cyclohexanecarbaldehyde",
    steps: [
      { correct: "PCC, CH₂Cl₂", options: ["PCC, CH₂Cl₂", "H₂SO₄, Δ", "SOCl₂", "NaBH₄"], product: "O=C1CCCCC1", productName: "cyclohexanone", hint: "Oxidise the secondary alcohol.",
        wrongWhy: { "H₂SO₄, Δ": "Dehydration → cyclohexene.", "SOCl₂": "Chlorocyclohexane.", "NaBH₄": "Already an alcohol." } },
      { correct: "Ph₃P=CH₂, THF", options: ["Ph₃P=CH₂, THF", "CH₃MgBr; H₃O⁺", "HCN, KCN", "CH₂N₂"], product: "C=C1CCCCC1", productName: "methylenecyclohexane", hint: "Swap C=O for C=CH₂.",
        wrongWhy: { "CH₃MgBr; H₃O⁺": "1-Methylcyclohexanol — dehydration would give the wrong (endocyclic) alkene.", "HCN, KCN": "Cyanohydrin.", "CH₂N₂": "Ring expansion to cycloheptanone." } },
      { correct: "BH₃·THF; then H₂O₂, NaOH", options: ["BH₃·THF; then H₂O₂, NaOH", "H₂O, H₂SO₄", "Hg(OAc)₂, H₂O; NaBH₄", "OsO₄, NMO"], product: "OCC1CCCCC1", productName: "cyclohexylmethanol", hint: "Anti-Markovnikov hydration.",
        wrongWhy: { "H₂O, H₂SO₄": "Markovnikov: 1-methylcyclohexanol.", "Hg(OAc)₂, H₂O; NaBH₄": "Also Markovnikov.", "OsO₄, NMO": "A 1,2-diol." } },
      { correct: "(COCl)₂, DMSO; Et₃N", options: ["(COCl)₂, DMSO; Et₃N", "KMnO₄, Δ", "CrO₃, H₂SO₄, H₂O", "LiAlH₄"], product: "O=CC1CCCCC1", productName: "cyclohexanecarbaldehyde", hint: "Mild oxidation that stops at the aldehyde.",
        wrongWhy: { "KMnO₄, Δ": "Over-oxidises to the carboxylic acid.", "CrO₃, H₂SO₄, H₂O": "Jones conditions give the acid.", "LiAlH₄": "A reductant." } },
    ],
  },
  {
    title: "N,N-Diethylbenzamide", level: 2, story: "From bromobenzene via a Grignard reagent.",
    start: "Brc1ccccc1", startName: "bromobenzene", target: "CCN(CC)C(=O)c1ccccc1", targetName: "N,N-diethylbenzamide",
    steps: [
      { correct: "Mg, dry Et₂O", options: ["Mg, dry Et₂O", "Mg, H₂O", "NaOH, H₂O", "Li, NH₃"], product: "Br[Mg]c1ccccc1", productName: "phenylmagnesium bromide", hint: "Make the organometallic — keep it dry!",
        wrongWhy: { "Mg, H₂O": "Water destroys the Grignard (→ benzene).", "NaOH, H₂O": "Aryl halides don't undergo SN2/SNAr without activation.", "Li, NH₃": "Birch conditions." } },
      { correct: "CO₂ (dry ice); then H₃O⁺", options: ["CO₂ (dry ice); then H₃O⁺", "HCHO; then H₃O⁺", "Et₂NH", "DMF; then H₃O⁺"], product: "O=C(O)c1ccccc1", productName: "benzoic acid", hint: "Carboxylate the Grignard.",
        wrongWhy: { "HCHO; then H₃O⁺": "Benzyl alcohol.", "Et₂NH": "The amine just protonates the Grignard.", "DMF; then H₃O⁺": "Benzaldehyde (Bouveault)." } },
      { correct: "SOCl₂, Δ", options: ["SOCl₂, Δ", "NaOH", "HCl (aq)", "PCC"], product: "O=C(Cl)c1ccccc1", productName: "benzoyl chloride", hint: "Activate the acid.",
        wrongWhy: { "NaOH": "Sodium benzoate is not electrophilic.", "HCl (aq)": "No reaction.", "PCC": "No alcohol to oxidise." } },
      { correct: "Et₂NH (2 eq), CH₂Cl₂, 0 °C", options: ["Et₂NH (2 eq), CH₂Cl₂, 0 °C", "EtNH₂ then EtI", "Et₃N only", "NH₃ then EtBr"], product: "CCN(CC)C(=O)c1ccccc1", productName: "N,N-diethylbenzamide (DEET relative)", hint: "Amine + acid chloride; the second equivalent mops up HCl.",
        wrongWhy: { "EtNH₂ then EtI": "Amide N-alkylation needs a strong base — and you'd get mixtures.", "Et₃N only": "A tertiary amine can't form an amide.", "NH₃ then EtBr": "Benzamide; amide N is a poor nucleophile." } },
    ],
  },
  {
    title: "4-Phenylphenol (Suzuki)", level: 3, story: "Biaryls by cross-coupling — protect, couple, deprotect.",
    start: "Oc1ccc(Br)cc1", startName: "4-bromophenol", target: "Oc1ccc(-c2ccccc2)cc1", targetName: "4-phenylphenol",
    steps: [
      { correct: "MeI, K₂CO₃, acetone", options: ["MeI, K₂CO₃, acetone", "MeOH, H₂SO₄", "CH₃COCl, AlCl₃", "MeMgBr"], product: "COc1ccc(Br)cc1", productName: "4-bromoanisole", hint: "Cap the acidic OH as a methyl ether.",
        wrongWhy: { "MeOH, H₂SO₄": "Phenols don't do Fischer etherification.", "CH₃COCl, AlCl₃": "Fries/FC chemistry, not protection.", "MeMgBr": "Simply deprotonates the phenol." } },
      { correct: "PhB(OH)₂, Pd(PPh₃)₄, K₂CO₃, 90 °C", options: ["PhB(OH)₂, Pd(PPh₃)₄, K₂CO₃, 90 °C", "PhMgBr, rt", "Ph–H, AlCl₃", "PhLi, CuI, −78 °C then H₂O"], product: "COc1ccc(-c2ccccc2)cc1", productName: "4-methoxybiphenyl", hint: "Pd-catalysed C–C coupling with a boronic acid.",
        wrongWhy: { "PhMgBr, rt": "No catalyst — no coupling.", "Ph–H, AlCl₃": "Aryl halides don't alkylate arenes.", "PhLi, CuI, −78 °C then H₂O": "Gilman cuprates couple poorly with aryl bromides." } },
      { correct: "BBr₃, CH₂Cl₂, −78 °C → rt", options: ["BBr₃, CH₂Cl₂, −78 °C → rt", "NaOH, H₂O, Δ", "H₂, Pd/C", "TFA"], product: "Oc1ccc(-c2ccccc2)cc1", productName: "4-phenylphenol", hint: "Cleave the aryl methyl ether.",
        wrongWhy: { "NaOH, H₂O, Δ": "Aryl methyl ethers are base-stable.", "H₂, Pd/C": "Doesn't cleave Ar–OMe.", "TFA": "Too weak for Ar–OMe." } },
    ],
  },
  {
    title: "Ibuprofen (BHC route)", level: 3, story: "The award-winning 3-step green process (atom economy ≈ 77%).",
    start: "CC(C)Cc1ccccc1", startName: "isobutylbenzene", target: "CC(C)Cc1ccc(C(C)C(=O)O)cc1", targetName: "ibuprofen",
    steps: [
      { correct: "Ac₂O, HF", options: ["Ac₂O, HF", "AcCl, hν", "CH₃CHO, H₂SO₄", "Ac₂O, NaOAc"], product: "CC(=O)c1ccc(CC(C)C)cc1", productName: "4-isobutylacetophenone", hint: "Friedel–Crafts acylation (HF is catalyst and solvent, and is recycled).",
        wrongWhy: { "AcCl, hν": "Radical conditions don't acylate arenes.", "CH₃CHO, H₂SO₄": "Condensation/oligomers.", "Ac₂O, NaOAc": "Perkin conditions — no reaction with an alkylbenzene." } },
      { correct: "H₂, Raney Ni", options: ["H₂, Raney Ni", "KMnO₄", "N₂H₄, KOH, Δ", "PhMgBr"], product: "CC(O)c1ccc(CC(C)C)cc1", productName: "1-(4-isobutylphenyl)ethanol", hint: "Hydrogenate the ketone to the alcohol.",
        wrongWhy: { "KMnO₄": "Oxidises the side chains.", "N₂H₄, KOH, Δ": "Wolff–Kishner removes the oxygen completely.", "PhMgBr": "Adds a phenyl group." } },
      { correct: "CO, PdCl₂(PPh₃)₂, HCl", options: ["CO, PdCl₂(PPh₃)₂, HCl", "CO₂, Mg", "HCOOH, H₂SO₄", "KCN, then H₃O⁺"], product: "CC(C)Cc1ccc(C(C)C(=O)O)cc1", productName: "ibuprofen", hint: "Pd-catalysed carbonylation inserts CO at the benzylic carbon.",
        wrongWhy: { "CO₂, Mg": "Needs a halide to make a Grignard first.", "HCOOH, H₂SO₄": "Koch-type conditions on this alcohol give rearrangements.", "KCN, then H₃O⁺": "OH is a bad leaving group for SN2 — two more steps would be needed." } },
    ],
  },
  {
    title: "4-Phenylbutan-2-ol", level: 2, story: "Aldol, hydrogenation, reduction — chemoselectivity in action.",
    start: "O=Cc1ccccc1", startName: "benzaldehyde", target: "CC(O)CCc1ccccc1", targetName: "4-phenylbutan-2-ol",
    steps: [
      { correct: "acetone, NaOH, Δ", options: ["acetone, NaOH, Δ", "acetone, NaBH₄", "CH₃MgBr", "acetaldehyde, NaOH"], product: "CC(=O)/C=C/c1ccccc1", productName: "benzylideneacetone", hint: "Crossed aldol condensation.",
        wrongWhy: { "acetone, NaBH₄": "NaBH₄ simply reduces benzaldehyde to benzyl alcohol.", "CH₃MgBr": "1-Phenylethanol.", "acetaldehyde, NaOH": "Gives cinnamaldehyde — one carbon short of the target skeleton." } },
      { correct: "H₂ (1 atm), Pd/C, EtOAc", options: ["H₂ (1 atm), Pd/C, EtOAc", "NaBH₄, CeCl₃", "LiAlH₄", "Br₂"], product: "CC(=O)CCc1ccccc1", productName: "4-phenylbutan-2-one", hint: "Reduce only the C=C.",
        wrongWhy: { "NaBH₄, CeCl₃": "Luche reduction hits the C=O (allylic alcohol).", "LiAlH₄": "Mostly 1,2-reduction of the C=O.", "Br₂": "Dibromide." } },
      { correct: "NaBH₄, MeOH", options: ["NaBH₄, MeOH", "Zn(Hg), HCl", "PCC", "mCPBA"], product: "CC(O)CCc1ccccc1", productName: "4-phenylbutan-2-ol", hint: "Reduce the ketone.",
        wrongWhy: { "Zn(Hg), HCl": "Clemmensen reduction removes the oxygen completely (→ butylbenzene).", "PCC": "Oxidant.", "mCPBA": "Baeyer–Villiger to an ester." } },
    ],
  },
];
