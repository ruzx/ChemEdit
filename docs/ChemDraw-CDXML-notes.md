# How ChemDraw's CDXML makes your schemes look the way they do

These notes come from reading your own files (tianCupraelectro…2019, zhangNickel…2018, A20, aisoCatalytic…2012, Amatory2007, boosMultipleAtropo…2025, BudnikovaPhosphorilations, caoCobalt…2020) and comparing them with ChemDraw's PNG exports. They describe what ChemDraw 25 writes and how it draws it, and what ChemEdit now does with each part. "pt" means points (1/72 inch); all CDXML coordinates are in points, with y pointing down.

## 1. The document header: your drawing style

Your files all use a small "ACS-like" style, written as attributes on `<CDXML>`:

| Attribute | Your files | Meaning |
|---|---|---|
| `BondLength` | 8.53 | normal bond length (pt) |
| `LineWidth` | 0.36–0.37 | plain line width (pt) |
| `BoldWidth` | 1.19 | bold bond / wedge width (pt) |
| `BondSpacing` | 18 | gap between the two lines of a double bond, in % of the bond length (18 % × 8.53 = 1.54 pt) |
| `MarginWidth` | 0.95–0.96 | white space between a label and the bond that ends at it |
| `HashSpacing` | 1.47 | distance between hash marks |
| `LabelSize`, `CaptionSize` | 5.9 | font size of atom labels and of free text (pt) |
| `LabelFont`, `CaptionFont` | 3 | font id in the font table (3 = Arial) |

Everything else is drawn relative to these numbers, so a scheme keeps its look at any zoom. Any object (a group, a fragment, a single bond) can override a style attribute for itself and everything inside it, for example a fragment with its own `BondSpacing`.

## 2. Colours

- `<colortable>` lists colours as r, g, b from 0 to 1. **Index 0 is black and 1 is white; the first table entry is index 2.** Most of your files start the table with white and black again (entries 2 and 3), then red, yellow, green, cyan, blue, magenta, and your own colours after that.
- Every object says `color="N"`. Atoms, bonds and labels each carry their own colour, which is how a coloured substituent (navy Ph, blue bonds) sits on a black ring.
- **A text run `<s>` without its own `color` is black**, even inside a `<t color="11">`. This is why "H2SO4 (aq, cathode)" is black although the whole text is marked red.
- Each run can have a different colour. That is how one text block holds black conditions and a blue "(+) RVC || Pt (−), 6.0 mA / Undivided cell" line.

## 3. Text: runs, faces, line breaks

A text is `<t p="x y">` with one or more runs `<s font size face color>`. `p` is the **baseline of the first line** at the justification point (`Justification="Left|Center|Right"`).

The `face` number is a set of bits:

| Bit | Value | Meaning |
|---|---|---|
| bold | 1 | **Ph**, **{A019Te}** |
| italic | 2 | *o*-, *e-ON/OFF* |
| subscript | 32 | |
| superscript | 64 | ⁿBu, ᵗAm |
| formula | 96 | (32+64) digits after a letter or ")" become subscripts: Cs2CO3 → Cs₂CO₃ |

You combine them: 97 = bold formula (bold **Ph**, **HP(O)(OEt)₂**), 98 = italic formula, 65 = bold superscript, 66 = italic superscript (ⁿBu). A run that is only a number in formula style continues the formula before it ("Cl" + "2" → Cl₂).

**Line breaks.** `LineStarts="24 56 57 72"` lists where each line ends. Two details matter:
- The numbers are **UTF-8 byte offsets**, not characters: "°" counts as 2, so every "°C" shifts later breaks by one.
- They include the breaks ChemDraw makes itself when a text has a `WordWrapWidth`. Your "HP(O)(OEt)₂ or / HOC(CH₃)₂P(O)(OEt)₂" is one line in the text, and ChemDraw wraps it only through `LineStarts`.

**Line height.** `LineHeight` / `CaptionLineHeight`:
- `auto`: about 1.2 × font size between baselines.
- `variable`: about 1.06 × font size, and **an empty line takes no space**. Many of your condition texts contain "\n\n" (for example after "MnCl₂/CoCl₂(bipy) (10/0.5 mol%)"). In ChemDraw those blank lines vanish, so the next line follows directly.
- a number: that many points.

## 4. Atom labels

- Each labelled atom `<n>` holds its own `<t>` with the label text exactly as drawn, its baseline point `p`, its `BoundingBox`, and `LabelJustification` (which character sits on the atom).
- `LabelAlignment="Below"` / `"Above"` stacks the label vertically: NH is drawn as N with H under it (or over it). The text stays "NH". The `LineStarts` there are not character offsets you can use directly, but the narrow, two-line `BoundingBox` shows it.
- `NodeType`:
  - `Element`: normal atom; `Element="18"` (argon) is what makes your "Ar" labels.
  - `Nickname`: Ph, Me, Ts, OMe; the real atoms sit in an inner `<fragment>`.
  - `Fragment`: an expandable group such as NQ, CONHMe, CF₃, COOH; its inner fragment holds the real atoms, and the outer `<t>` is what is shown.
  - `GenericNickname`: R, R¹, Q.
  - `Unspecified`: a free label with no chemistry, used for "⚫", for "Ackermann (2019)", "Selected examples:" and the scheme titles.
- A **right-attached group label is shown reversed**: the file says "CF3" or "CO2Me" with `LabelJustification="Right"`, and ChemDraw shows F₃C or MeO₂C.
- `objecttag` with `Name="query"` and a `<t>` inside is a small tag drawn next to an atom: the "*" marks on the atropisomeric N and C in boos…2025 (font 23 = Symbol).

## 5. Highlights: how your coloured rings and title boxes are made

These are the effects that give your schemes their look.

1. **Coloured ring fills.** `<ColoredMolecularArea bgcolor="N" BasisObjects="bond ids…"/>` sits inside a fragment and fills the polygon closed by those bonds.
   - Your dark "Ar" hexagons are `bgcolor` = dark grey (0.27), plus a white circle and a white "Ar" label.
   - Your pink lactam / lactone rings are `bgcolor` = pink (1, 0.78, 0.78).
   - Your light-blue "Het" and indole "Ar" rings are light-blue areas.
   - The fill goes from atom centre to atom centre, but **stops at atom labels** (the N of NQ, the S of the sultam), so the label stays readable.
   - ChemDraw paints these fills **underneath everything else**, including filled boxes. That is why the grey area that tian…2019 stores for the Td ring is hidden under the light-blue box in ChemDraw's picture.
2. **Highlighted labels.** `highlightColor="N"` on an atom draws a rounded box in that colour behind its label: "Ackermann (2019)", "Selected examples:", "Isoindolinone Synthesis", "[anode]" / "[cathode]". The box is about 0.3 × font size wider than the text on each side, with a corner radius of about 0.35 × font size.
3. **Filled boxes.** `<graphic GraphicType="Rectangle" RectangleType="RoundEdge Filled" CornerRadius="600">`:
   - "Filled" means a solid fill in the object's colour; "Shaded" is a light grey shade.
   - `CornerRadius` is in 1/256 pt (600 ≈ 2.3 pt).
   - The box is drawn in `Z` order, so a box with a lower `Z` than the structure sits behind it (the light-blue panel behind {A019Td} and behind the ligand in boos…2025).
4. **Filled ovals.**
   - `OvalType="Filled"` is a solid ellipse, such as the large pale-pink catalytic-cycle background in Amatory2007. It has a low `Z`, so the structures drawn later lie on top of it.
   - `OvalType="Circle"` with `color="1"` is the white aromatic circle inside your dark Ar rings.
5. **Dots.** You make the coloured substituent dot in two ways, and ChemDraw draws both as solid dots in the object's colour:
   - an `Unspecified` atom whose label is "⚫";
   - a `GraphicType="Orbital"` with `OrbitalType="sFilled"`, where the radius is the distance from `Center3D` to `MajorAxisEnd3D`.

## 6. Bonds

- `Order`: 1, 2, 3 or 1.5 (aromatic). In your Ar rings, 1.5 is drawn with the circle.
- `Display`:
  - `Bold`: your thick navy bonds;
  - `WedgeBegin`, `WedgedHashBegin`;
  - `Dash`, `Hash`, `Wavy`.
- `Display2` styles the second line of a double bond.
- `DoublePosition`: which side the second line goes on.
- `BondSpacing` (18 %) is the distance between the two lines. The inner line of a ring double bond is shortened so it ends on the bisector of the ring angle. Measured on tian…2019, ChemDraw and ChemEdit both give 18–19 % of the bond length.

## 7. Arrows and lines

- Modern files keep both a legacy `<graphic GraphicType="Line" … SupersededBy="…">` and the real `<arrow>`. Only the `<arrow>` is drawn.
- `<arrow>` gives `Head3D` and `Tail3D`, and `ArrowheadHead` / `ArrowheadTail` (Full, HalfLeft, HalfRight). It also gives `HeadSize`, `ArrowheadCenterSize` and `ArrowheadWidth`, in 1/100 % of the line width scale.
- With `AngularSize` and `Center3D`, the arrow is an arc: the curved electron and catalyst-cycle arrows in Amatory2007.

## 8. Drawing order (`Z`)

Every object has `Z`, and ChemDraw paints from low to high. Groups and fragments carry the `Z` of their whole block. In practice, ChemEdit now paints in this order:
1. ring fills;
2. filled boxes and filled ovals, by `Z`;
3. label highlights;
4. bonds and lines;
5. labels and text.

## 9. Things ChemDraw keeps that do not change the picture

- `<scheme>` / `<step>`: which objects are reactants, products, and above or below the arrow.
- `<chemicalproperty>`: links a caption such as "{A20c} (73%)" to its structure.
- `<annotation>`.
- Ids, `BoundingBox`, `AtomID`, `BS`, `BondCircularOrdering`, `Warning`, `IgnoreWarnings`, `NeedsClean`.

ChemEdit writes all of these back unchanged for every object you did not edit.

## 10. Practical tips for your files

- To recolour a whole substituent, colour its atoms, bonds and label runs. Remember that a label or text run without a colour is black.
- Line breaks you type with Enter are kept. Blank lines disappear in "variable" line height, so use "auto" if you want a visible gap.
- A ring fill only covers bonds that are listed in the area. If you add an atom to the ring, re-apply the colour in ChemDraw.
- Very old PNG exports can show an earlier layout. Several of your PNGs differ from the current CDXML (for example the Gryaznova box layout in Budnikova and the "e-ON/OFF" title box in aiso…2012). The CDXML is what ChemEdit draws.

## 11. What the second check (111 schemes against ChemDraw exports) taught

These came from comparing every scheme in "CDXML checking" with ChemDraw's own EMF export.

- **`LineStarts` can be out of date.** ChemDraw stores where each line of a text ends (UTF-8 byte offsets), but it often leaves the old values after you edit the text. In your files more than half of all texts had stale values. ChemDraw only uses them when the last value equals the text's length and every line break you typed is in the list; otherwise it lays the text out again from your own line breaks. This is why captions like "LSF (Dipeptide)" looked broken before.
- **Rotated text**: `RotationAngle` on a `<t>` is in 1/65536 degree, clockwise on the page, about the text's `p` point. 5898240 = 90°, as for "SET" and "2H⁺ + 2e⁻ → H₂" written along the electrodes.
- **Oxidation states on atom labels**: Co^III is the runs `Co` + `III` with `face="64"` (superscript). It is still a cobalt atom; the superscript is decoration.
- **Formula runs continue the run before**: `LiClO` (plain) followed by `4 (0.29 M)` with `face="96"` shows LiClO₄: the leading digits of a formula run are a subscript when the previous run ends in a letter.
- **Right-justified labels read backwards**: a node whose label text is `BF3K` with `LabelJustification="Right"` is displayed as KF₃B (the same rule as CF3 → F3C), also for `NodeType="Unspecified"` nodes that contain a fragment.
- **Polymer brackets**: each bracket is a `<graphic GraphicType="Bracket">`. A single bracket's direction is the order of its two `BoundingBox` points: drawn upwards (second y smaller) it is an opening "(", downwards a closing ")". Inside it, `<objecttag Name="parameterizedBracketLabel">` holds the n / m / x / p label, which ChemDraw shows even though it is marked `Visible="no"`. `<objecttag Name="bracketusage">` holds a "1" at y = 0 that is never shown.
- **Bond highlights**: `highlightColor` on bonds and bare atoms draws a wide soft band along the bonds (the cyan "Het" rings in Kucinski 2022). On a labelled atom it draws a rounded box behind the label.
- **Aromatic bond with a dashed second line**: `Order="1.5" Display2="Dash"` is drawn as one solid and one dashed line (the partial C=C in Sanford 593/594), not as a normal aromatic bond.
- **Pasted pictures**: an image pasted into ChemDraw is an `<embeddedobject>` with a `WindowsMetafile` attribute holding the picture as hexadecimal. Inside it is a bitmap, often at low resolution; ChemDraw itself shows a sharper copy kept in the same metafile.
- **Tables**: a ChemDraw table is a `<table>` whose cells are `<page>` objects with `BoundsInParent` (the cell's box on the real page). Each cell's contents can be stored relative to the cell, so a program that ignores tables piles every cell's structure in one place. That is what happened to the "Selected examples" in four of your files after an older ChemEdit save rewrote them.
- **A file saved by another program** says so in its header: `CreationProgram="ChemEdit"` instead of `ChemDraw 25.5…`. Four files in the folder (maPalladium 2017, saito 2014, dhawa 2021, frey 2022) were rewritten by an old ChemEdit save and lost their nicknames and table layout.
