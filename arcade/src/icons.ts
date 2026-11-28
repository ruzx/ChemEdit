// Game icons: gradient tiles with chemical line art (own designs).
const hexPts = (cx: number, cy: number, r: number) =>
  Array.from({ length: 6 }, (_, k) => { const a = (Math.PI / 180) * (60 * k - 90); return `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`; }).join(" ");
const ring = (cx: number, cy: number, r: number, arom = true) =>
  `<polygon points="${hexPts(cx, cy, r)}"/>${arom ? `<circle cx="${cx}" cy="${cy}" r="${(r * 0.52).toFixed(2)}"/>` : ""}`;

let uid = 0;
function tile(c1: string, c2: string, body: string): string {
  const id = "g" + (++uid);
  return `<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">
<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
<rect width="64" height="64" rx="16" fill="url(#${id})"/>
<rect x="1" y="1" width="62" height="31" rx="15" fill="#fff" opacity=".10"/>
<g fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>`;
}

export const ICON = {
  // benzene → phenol: a single transformation
  link: tile("#19c3a6", "#0b6f8a",
    `${ring(15, 33, 8.5)}<path d="M27 33h9.5"/><path d="M33.5 29.5 37.5 33l-4 3.5" fill="#fff"/>${ring(49, 36, 8.5)}<path d="M49 27.5v-7"/>
<text x="49" y="17.5" fill="#fff" stroke="none" font-family="Arial,sans-serif" font-weight="700" font-size="8.5" text-anchor="middle">OH</text>`),
  // three rings climbing a staircase of arrows: a multistep route
  route: tile("#ffb347", "#e4473a",
    `${ring(13, 47, 6.5, false)}<path d="M21 43l5-5"/><path d="M23.5 38H26v2.5"/>${ring(32, 32, 6.5, false)}<path d="M40 28l5-5"/><path d="M42.5 23H45v2.5"/>${ring(51, 16, 7.5)}`),
  // a ring under a magnifying glass with a question mark
  mystery: tile("#8b7bff", "#3a2a9c",
    `${ring(26, 28, 13, false)}<text x="26" y="33.5" fill="#fff" stroke="none" font-family="Georgia,serif" font-weight="700" font-size="16" text-anchor="middle">?</text>
<circle cx="40" cy="42" r="8" stroke-width="2.8"/><path d="M46 48l7 7" stroke-width="4"/>`),
  // a 2×2 card of functional groups, two of them daubed
  bingo: tile("#ff6f9c", "#b8185a",
    `<rect x="9" y="9" width="21" height="21" rx="4"/><rect x="34" y="9" width="21" height="21" rx="4" fill="#fff" fill-opacity=".9"/>
<rect x="9" y="34" width="21" height="21" rx="4" fill="#fff" fill-opacity=".9"/><rect x="34" y="34" width="21" height="21" rx="4"/>
<g stroke="none" font-family="Arial,sans-serif" font-weight="700" text-anchor="middle"><text x="19.5" y="23" font-size="8.5" fill="#fff">OH</text><text x="44.5" y="23" font-size="7.5" fill="#b8185a">C=O</text>
<text x="19.5" y="48" font-size="7.5" fill="#b8185a">NH₂</text><text x="44.5" y="48" font-size="8.5" fill="#fff">CN</text></g>`),
};
