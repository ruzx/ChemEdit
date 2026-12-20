// A small Markdown renderer for ELN notes: headings, paragraphs, lists, tables, bold/italic/code, links,
import { parseEmbedSize } from "../../src/attach/inbox";
// images (![](x) and Obsidian ![[x]]), ```smiles blocks and the plugin's <span class="ce-exp"> highlights.
import { esc, structSvg } from "./ui";

export type ImgResolver = (name: string) => string | null; // returns an object URL or null

function inline(s: string, img: ImgResolver): string {
  let t = esc(s);
  t = t.replace(/&lt;span class=&quot;ce-exp&quot;&gt;([\s\S]*?)&lt;\/span&gt;/g, '<span class="ce-exp">$1</span>');
  t = t.replace(/!\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (_, n, sfx) => {
    const sz = parseEmbedSize(sfx);
    if (/\.(jdx|dx|jcamp|xlsx|xlsm|csv|tsv|pdf)$/i.test(n.trim())) return `<span class="md-attach" data-src="file: ${n.trim()}${sz.width ? `\nwidth: ${sz.width}` : ""}${sz.height ? `\nheight: ${sz.height}` : ""}"></span>`;
    const u = img(n.trim());
    const style = [sz.width ? `width:${sz.width}px` : "", sz.height ? `max-height:${sz.height}px;object-fit:contain` : ""].filter(Boolean).join(";");
    return u ? `<img src="${u}" alt="${n}" data-name="${n.trim()}" title="Click to annotate a copy"${style ? ` style="${style}"` : ""}>` : `<span class="md-missing">🖼 ${n}</span>`;
  });
  t = t.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, src) => { const u = /^(https?:|data:|blob:)/.test(src) ? src : img(decodeURIComponent(src)); return u ? `<img src="${u}" alt="${alt}">` : `<span class="md-missing">🖼 ${alt || src}</span>`; });
  t = t.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, n, l) => /\.[a-z0-9]{1,5}$/i.test(n.trim()) && !/\.md$/i.test(n.trim()) ? `<a class="md-wikilink md-file" data-file="${n.trim()}" href="#">📎 ${l ?? n}</a>` : `<span class="md-wikilink">${l ?? n}</span>`);
  t = t.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  t = t.replace(/`([^`]+)`/g, "<code>$1</code>");
  t = t.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
  t = t.replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, "$1<i>$2</i>");
  t = t.replace(/(^|\W)_([^_\n]+)_(?!\w)/g, "$1<i>$2</i>");
  t = t.replace(/\$smiles=([^\s<]+)/g, (_, smi) => structSvg(smi.replace(/&amp;/g, "&"), { maxHeight: 60 }) || smi);
  return t;
}

export function renderMarkdown(src: string, img: ImgResolver): string {
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    const fence = /^(`{3,}|~{3,})\s*([\w-]*)/.exec(l);
    if (fence) {
      const lang = fence[2].toLowerCase(); const body: string[] = []; i++;
      while (i < lines.length && !lines[i].startsWith(fence[1])) body.push(lines[i++]);
      i++;
      if (lang === "chem-attach") out.push(`<div class="md-attach" data-src="${esc(body.join("\n"))}"></div>`);
      else if (["smiles", "mol", "molfile", "chemedit"].includes(lang)) out.push(`<div class="md-struct">${structSvg(body.join("\n"), { maxHeight: 200 }) || esc(body.join("\n"))}</div>`);
      else out.push(`<pre><code>${esc(body.join("\n"))}</code></pre>`);
      continue;
    }
    const hd = /^(#{1,6})\s+(.*)$/.exec(l);
    if (hd) { out.push(`<h${hd[1].length}>${inline(hd[2], img)}</h${hd[1].length}>`); i++; continue; }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) { out.push("<hr>"); i++; continue; }
    if (/^\s*\|/.test(l) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const row = (r: string) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const head = row(l); i += 2;
      let html = "<table><thead><tr>" + head.map((c) => `<th>${inline(c, img)}</th>`).join("") + "</tr></thead><tbody>";
      while (i < lines.length && /^\s*\|/.test(lines[i])) { html += "<tr>" + row(lines[i]).map((c) => `<td>${inline(c, img)}</td>`).join("") + "</tr>"; i++; }
      out.push(html + "</tbody></table>"); continue;
    }
    if (/^\s*([-*+]|\d+\.)\s+/.test(l)) {
      const ordered = /^\s*\d+\./.test(l);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
        let it = lines[i].replace(/^\s*([-*+]|\d+\.)\s+/, ""); i++;
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*([-*+]|\d+\.)\s+/.test(lines[i])) it += " " + lines[i++].trim();
        const task = /^\[([ xX])\]\s*(.*)$/.exec(it);
        items.push(task ? `<li class="task"><input type="checkbox" disabled ${task[1] !== " " ? "checked" : ""}> ${inline(task[2], img)}</li>` : `<li>${inline(it, img)}</li>`);
      }
      const start = ordered ? /^\s*(\d+)\./.exec(l)![1] : "";
      out.push(ordered ? `<ol start="${start}">${items.join("")}</ol>` : `<ul>${items.join("")}</ul>`); continue;
    }
    if (/^>\s?/.test(l)) {
      const q: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) q.push(lines[i++].replace(/^>\s?/, ""));
      out.push(`<blockquote>${renderMarkdown(q.join("\n"), img)}</blockquote>`); continue;
    }
    if (!l.trim()) { i++; continue; }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|~~~|\s*\||\s*([-*+]|\d+\.)\s|>)/.test(lines[i])) para.push(lines[i++]);
    if (!para.length) { out.push(`<p>${inline(lines[i++], img)}</p>`); continue; }
    out.push(`<p>${para.map((p) => inline(p, img)).join("<br>")}</p>`);
  }
  return out.join("\n");
}
