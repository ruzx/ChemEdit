// ChemEdit Spectra — NMR / IR / UV-Vis / MS / CV / LC viewer, processor and predictor.
// Built as a separate script (spectra.js) that the app loads only when the Spectra page is opened,
// so the start-up of ChemEdit stays fast. Everything it needs from the app comes in through `SpecHost`.
import { ChemSpecSettings, DEFAULT_SPEC_SETTINGS, KIND_LABEL, SOLVENTS, SpecDoc } from './types';
import { Viewer, TOOL_INFO, Tool, ViewerMenuItem } from './viewer';
import { LocalSource, StoreSource, AppStoreLike, DiskApi, FileSource, filesFromDrop, baseName, extOf } from './source';
import { loadDocuments, serializeDoc, parseNmrJson, nmrReport, peakReport, toCSV, peaksCSV, toJcamp, simulateFromText, integralValues, ALL_EXT } from './docio';
import { makeStructure, setMolfileConverter, standalonePrediction, hrmsCheck, patternDoc, AssignResult } from './analysis';
import { composition, exactMass, avgMass, hillFormula, dbe, parseFormula } from './mol';
import { ADDUCTS } from './mass';
import { processDoc } from './processing';
import { hoseTable, isHoseTable, setHoseTable } from './hose';

type Child = Node | string | number | null | undefined | false;
export interface MenuItem { label?: string; action?: () => void; danger?: boolean; sep?: boolean; disabled?: boolean; hint?: string }
export interface SpecHost {
    store: () => AppStoreLike & { write(path: string, data: string | Blob): Promise<void>; mkdir(path: string): Promise<void>; kind: string };
    h: (tag: any, attrs?: Record<string, any>, ...kids: Child[]) => any;
    toast: (msg: string, kind?: 'info' | 'err' | 'ok', ms?: number) => void;
    prompt: (title: string, placeholder?: string, initial?: string, label?: string) => Promise<string | null>;
    dialog: (title: string, body: HTMLElement | string, buttons?: { label: string; value: any; primary?: boolean; danger?: boolean }[], opts?: { wide?: boolean }) => Promise<any>;
    popupMenu: (at: { x: number; y: number } | MouseEvent | HTMLElement, items: MenuItem[]) => void;
    download: (name: string, data: string | Blob, type?: string) => void;
    pickFiles: (accept?: string, multiple?: boolean) => Promise<File[]>;
    /** desktop app only: choose a folder with the system dialog and read it from disk */
    pickDiskFolder?: () => Promise<FileSource | null>;
    /** desktop app only: read-only access to any folder (raw data behind a .mnova document) */
    disk?: DiskApi;
    /** small persistent store for the optional ¹³C table */
    kvGet: <T>(key: string) => Promise<T | undefined>;
    kvSet: (key: string, value: unknown) => Promise<unknown>;
    /** Opens the structure editor; resolves with a molfile (null if cancelled). */
    drawStructure: (initial: string | null) => Promise<string | null>;
    toMolfile: (data: string) => string | null;
    resolveName: (name: string) => Promise<string | null>;
    listExperiments: () => Promise<{ path: string; code: string; title: string }[]>;
    addToExperiment: (path: string, text: string, image: { blob: Blob; name: string } | null) => Promise<void>;
    go: (route: string) => void;
}

const SPEC_DIR = 'Spectra';
const settingsKey = 'ce.spec';
const loadSettings = (): ChemSpecSettings => { try { return { ...DEFAULT_SPEC_SETTINGS, ...JSON.parse(localStorage.getItem(settingsKey) || '{}') }; } catch { return { ...DEFAULT_SPEC_SETTINGS }; } };
const saveSettingsPatch = (p: Partial<ChemSpecSettings>) => { const s = { ...loadSettings(), ...p }; localStorage.setItem(settingsKey, JSON.stringify(s)); return s; };

// open documents survive navigation inside the app
const session: { docs: SpecDoc[]; active: number; overlays: Map<string, SpecDoc[]> } = { docs: [], active: -1, overlays: new Map() };
const ACCEPT = ALL_EXT.map((e) => '.' + e).join(',');

let H: SpecHost;

const TABLE_KEY = 'hose13c';
async function useTable(f: Blob) {
    const gz = new Uint8Array(await f.slice(0, 2).arrayBuffer());
    const text = gz[0] === 0x1f && gz[1] === 0x8b ? await new Response(f.stream().pipeThrough(new DecompressionStream('gzip'))).text() : await f.text();
    const t: unknown = JSON.parse(text);
    if (!isHoseTable(t)) throw new Error('wrong file');
    setHoseTable(t);
}
let tableTried = false;

export async function mount(root: HTMLElement, host: SpecHost, sub: string) {
    H = host;
    setMolfileConverter(host.toMolfile);
    const h = host.h;
    const st = loadSettings();
    if (!tableTried) {
        tableTried = true;
        const f = await host.kvGet<Blob>(TABLE_KEY).catch(() => undefined);
        if (f) await useTable(f).catch(() => undefined);
    }
    root.classList.add('spec-root');

    const head = h('div', { class: 'view-head' }, h('h2', {}, 'Spectra'), h('div', { class: 'spacer' }));
    const openBtns = h('div', { class: 'toolbar' },
        h('button', { class: 'btn primary', onclick: () => openFiles() }, 'Open spectrum…'),
        h('button', { class: 'btn', title: 'A Bruker experiment folder (with acqus / fid / pdata) or a Varian .fid folder', onclick: () => openFolder() }, 'Bruker / Varian folder…'),
        h('button', { class: 'btn', onclick: () => predictNew() }, 'Predict NMR…'),
        h('button', { class: 'btn', onclick: (e: MouseEvent) => host.popupMenu(e.currentTarget as HTMLElement, [
            { label: 'Simulate a spectrum from published text…', action: () => simulateText() },
            { label: 'HRMS calculator (m/z, isotope pattern)…', action: () => hrmsTool() },
            { sep: true },
            hoseTable() ? { label: 'Remove the ¹³C environment table', action: () => dropTable() } : { label: 'Load a ¹³C environment table…', action: () => loadTable() },
        ]) }, 'Tools ▾'));
    const tabs = h('div', { class: 'spec-tabs' });
    const work = h('div', { class: 'spec-work' });
    root.append(head, openBtns, tabs, work);

    // drag & drop files onto the page
    root.addEventListener('dragover', (e: DragEvent) => { e.preventDefault(); root.classList.add('drop'); });
    root.addEventListener('dragleave', () => root.classList.remove('drop'));
    root.addEventListener('drop', async (e: DragEvent) => {
        e.preventDefault(); root.classList.remove('drop');
        if (!e.dataTransfer) return;
        const { items, folder } = await filesFromDrop(e.dataTransfer);
        if (items.length) await openLocal(items, !folder && items.length === 1 ? items[0].path : '');
    });

    let viewer: Viewer | null = null;

    if (sub) {
        const exists = session.docs.findIndex((d) => d.saveTarget === sub || d.originPath === sub);
        if (exists >= 0) session.active = exists;
        else {
            try { await addDocs(await loadDocuments(new StoreSource(host.store()), sub, { settings: st, disk: host.disk }), sub); }
            catch (e: any) { host.toast('Could not open ' + sub + ': ' + (e?.message ?? e), 'err', 6000); }
        }
    }
    render();

    // ── opening ─────────────────────────────────────────
    async function openFiles() {
        const files = await host.pickFiles(ACCEPT + ',.zip', true);
        if (!files.length) return;
        for (const f of files) await openLocal([f], f.name);
    }
    async function openFolder() {
        // desktop app: a native folder dialog, read straight from disk
        if (host.pickDiskFolder) {
            const src = await host.pickDiskFolder();
            if (src) await openSource(src, '');
            return;
        }
        const inp = h('input', { type: 'file', webkitdirectory: true, multiple: true, style: 'display:none' }) as HTMLInputElement;
        (inp as any).webkitdirectory = true;
        inp.onchange = async () => { const files = [...(inp.files ?? [])]; inp.remove(); if (files.length) await openLocal(files, ''); };
        document.body.append(inp); inp.click();
    }
    async function openLocal(files: Array<File | { file: File; path: string }>, path: string) {
        const src = new LocalSource(files);
        await openSource(src, path || (files.length === 1 ? src.paths[0] : ''));
    }
    async function openSource(src: FileSource, p: string) {
        const busy = host.h('div', { class: 'spec-busy' }, host.h('div', { class: 'spinner big' }), 'Reading…');
        work.prepend(busy);
        try {
            await addDocs(await loadDocuments(src, p, { settings: loadSettings(), disk: host.disk }));
            render();
        } catch (e: any) { host.toast(String(e?.message ?? e), 'err', 6000); }
        finally { busy.remove(); }
    }
    /** A file can hold several spectra: each gets its own tab, and the first one is shown. */
    async function addDocs(docs: SpecDoc[], storePath = '') {
        const first = session.docs.length;
        for (const d of docs) await addDoc(d, storePath);
        session.active = first;
        if (docs.length > 1) host.toast(`${docs.length} spectra in this file, one tab each`, 'ok', 4000);
    }
    async function addDoc(d: SpecDoc, storePath = '') {
        if (storePath && extOf(storePath) === 'nmr') d.saveTarget = storePath;
        session.docs.push(d); session.active = session.docs.length - 1;
    }

    async function predictNew() {
        const inp = host.h('input', { class: 'inp', placeholder: 'SMILES or a name, e.g. COc1ccc(C(C)=O)cc1 or vanillin' }) as HTMLInputElement;
        const r = await host.dialog('Predict an NMR spectrum', host.h('div', { class: 'col' }, inp,
            host.h('p', { class: 'muted small' }, 'Additive increment rules (typically ±0.2 ppm for ¹H, ±3–5 ppm for ¹³C) — good for teaching and for assigning measured spectra, not a replacement for them.')),
            [{ label: 'Cancel', value: null }, { label: 'Draw…', value: 'draw' }, { label: '¹³C', value: '13C' }, { label: '¹H', value: '1H', primary: true }]);
        if (!r) return;
        let data: string | null = inp.value.trim();
        let nuc = r;
        if (r === 'draw' || !data) {
            data = await host.drawStructure(data || null);
            if (!data) return;
            if (r === 'draw') {
                nuc = await host.dialog('Predict spectrum', 'Which nucleus?', [{ label: 'Cancel', value: null }, { label: '¹³C NMR', value: '13C' }, { label: '¹H NMR', value: '1H', primary: true }]);
                if (!nuc) return;
            }
        } else {
            let ok = false; try { makeStructure(data); ok = true; } catch { /* not SMILES — try it as a name */ }
            if (!ok) { const smi = await host.resolveName(data).catch(() => null); if (smi) data = smi; else { host.toast('Not a SMILES, and the name was not found' + (navigator.onLine ? '' : ' (offline)'), 'err', 5000); return; } }
        }
        try {
            const st = loadSettings();
            const { info, mol: m } = makeStructure(data!, inp.value.trim() && !/[=#()\[\]]/.test(inp.value) ? inp.value.trim() : undefined);
            const sf = nuc === '13C' ? Math.round(st.predictField / 4) : st.predictField;
            await addDoc(standalonePrediction(m, info, nuc, sf, st)); render();
        } catch (e: any) { host.toast('Could not read the structure: ' + (e?.message ?? e), 'err', 5000); }
    }
    // optional: ¹³C shifts looked up by atom environment instead of increment rules (table from the ChemSpec project)
    async function loadTable() {
        const ok = await host.dialog('Better ¹³C prediction', host.h('p', {}, 'Choose the file chemspec-hose-13c.json.gz (6 MB) from the data folder of github.com/ruzx/chemspec. It is built from nmrshiftdb2 spectra and has its own licence, so it is not included in ChemEdit. It stays on this computer.'),
            [{ label: 'Cancel', value: false }, { label: 'Choose file…', value: true, primary: true }]);
        if (!ok) return;
        const [f] = await host.pickFiles('.gz,.json', false); if (!f) return;
        try { await useTable(f); await host.kvSet(TABLE_KEY, f); host.toast('¹³C table loaded: new predictions use it', 'ok', 4000); }
        catch (e: any) { host.toast('Not a ChemSpec ¹³C table: ' + (e?.message ?? e), 'err', 5000); }
    }
    async function dropTable() { setHoseTable(null); await host.kvSet(TABLE_KEY, null); host.toast('Removed: ¹³C prediction uses increment rules again'); }
    async function simulateText() {
        const ta = host.h('textarea', { class: 'inp', rows: 5, placeholder: '1H NMR (400 MHz, CDCl3) δ 7.26 (d, J = 8.4 Hz, 2H), 6.88 (d, J = 8.4 Hz, 2H), 3.80 (s, 3H).' }) as HTMLTextAreaElement;
        const ok = await host.dialog('Simulate a spectrum from published data', host.h('div', {}, host.h('p', { class: 'muted small' }, 'Paste an ACS-style NMR report — useful to compare literature data with your own spectrum (open both and overlay).'), ta), [{ label: 'Cancel', value: false }, { label: 'Simulate', value: true, primary: true }], { wide: true });
        if (!ok || !ta.value.trim()) return;
        try { await addDoc(simulateFromText(ta.value, loadSettings())); render(); } catch (e: any) { host.toast(String(e?.message ?? e), 'err', 6000); }
    }

    // ── rendering ───────────────────────────────────────
    function render() {
        tabs.replaceChildren();
        session.docs.forEach((d, i) => {
            const t = host.h('button', { class: 'spec-tab' + (i === session.active ? ' on' : ''), title: d.spec.title, onclick: () => { session.active = i; render(); } },
                host.h('span', { class: 'spec-kind' }, d.spec.kind === 'NMR' ? (d.spec.nucleus || 'NMR') : KIND_LABEL[d.spec.kind]),
                host.h('span', { class: 'spec-tab-name' }, d.spec.title.length > 28 ? d.spec.title.slice(0, 27) + '…' : d.spec.title),
                d.dirty ? host.h('span', { class: 'spec-dirty', title: 'Unsaved changes' }, '●') : '',
                host.h('span', { class: 'spec-x', title: 'Close', onclick: (e: MouseEvent) => { e.stopPropagation(); closeDoc(i); } }, '×'));
            tabs.append(t);
        });
        work.replaceChildren();
        viewer?.destroy(); viewer = null;
        const doc = session.docs[session.active];
        if (!doc) { work.append(emptyState()); return; }
        workspace(doc);
    }

    async function closeDoc(i: number) {
        const d = session.docs[i];
        if (d.dirty && !(await host.dialog('Close spectrum', `“${d.spec.title}” has unsaved changes.`, [{ label: 'Cancel', value: false }, { label: 'Close without saving', value: true, danger: true }]))) return;
        session.docs.splice(i, 1); session.overlays.delete(d.id);
        session.active = Math.min(session.active, session.docs.length - 1);
        render();
    }

    function emptyState() {
        const box = host.h('div', { class: 'empty spec-empty' });
        box.innerHTML = `<div class="empty-art">∿</div><p><b>Open a spectrum</b> — or drop files here.</p>
<p class="muted">NMR: Bruker (fid / 1r), Varian, JCAMP-DX (also with several spectra), NMReDATA, .mnova (view only) · IR / Raman / UV-Vis: JCAMP, SPC, CSV · MS, XRD, CV and LC/GC traces as CSV/TXT.<br>
Phase, baseline, reference, pick peaks, integrate, analyse multiplets, attach a structure, compare with the predicted spectrum, auto-assign and copy an ACS-style report into your lab notebook.</p>`;
        const list = host.h('div', { class: 'spec-recent' });
        box.append(list);
        (async () => {
            try {
                const files = (await host.store().list(SPEC_DIR)).filter((e) => e.kind === 'file' && ALL_EXT.includes(extOf(e.name)));
                if (!files.length) return;
                list.append(host.h('div', { class: 'muted small' }, `Saved in ${SPEC_DIR}/`));
                for (const f of files.slice(0, 40)) list.append(host.h('a', { class: 'chip', href: '#/spectra/' + encodeURIComponent(f.path) }, f.name));
            } catch { /* no folder yet */ }
        })();
        return box;
    }

    // ── the workspace for one document ──────────────────
    function workspace(doc: SpecDoc) {
        const s = doc.spec; const nmr = s.kind === 'NMR';
        const toolRow = host.h('div', { class: 'spec-toolbar' });
        const plotWrap = host.h('div', { class: 'spec-plot-wrap' });
        const hint = host.h('div', { class: 'spec-hint muted small' });
        const side = host.h('div', { class: 'spec-side' });
        const procRow = host.h('div', { class: 'spec-proc' });
        work.append(toolRow, procRow, plotWrap, hint, side);

        const v = new Viewer(plotWrap, {
            settings: loadSettings(),
            notice: (m) => host.toast(m, 'info', 3200),
            prompt: (title, value) => host.prompt(title, '', value),
            menu: (e, items) => host.popupMenu(e, items.map((it: ViewerMenuItem) => ({ label: it.label, action: it.action, sep: it.sep, danger: it.danger }))),
            onChange: (what) => { if (what === 'ann' || what === 'proc') { refreshSide(); markDirty(); } if (what === 'proc') syncProc(); if (what === 'tool') syncTools(); },
            onAssign: () => refreshSide(),
            editStructure: () => editStructure(),
        });
        viewer = v;
        v.setDoc(doc);
        v.setOverlays(session.overlays.get(doc.id) ?? []);

        // tools
        const tools: Tool[] = nmr ? ['zoom', 'pan', 'peak', 'integrate', 'multiplet', 'phase', 'reference'] : s.kind === 'CHROM' ? ['zoom', 'pan', 'peak', 'integrate'] : ['zoom', 'pan', 'peak', 'cursor'];
        const seg = host.h('div', { class: 'seg' });
        for (const t of tools) seg.append(host.h('button', { class: 'seg-btn', 'data-tool': t, title: TOOL_INFO[t].hint, onclick: () => v.setTool(t) }, TOOL_INFO[t].label));
        const mbtn = (label: string, items: () => MenuItem[], cls = 'btn') => host.h('button', { class: cls, onclick: (e: MouseEvent) => host.popupMenu(e.currentTarget as HTMLElement, items()) }, label + ' ▾');
        toolRow.append(seg,
            mbtn('Auto', () => autoItems()),
            mbtn('Structure', () => structItems()),
            mbtn('Export', () => exportItems()),
            host.h('button', { class: 'btn', title: 'Undo (Ctrl+Z)', onclick: () => v.undo() }, '↶'),
            host.h('button', { class: 'btn', title: 'Redo (Ctrl+Y)', onclick: () => v.redo() }, '↷'),
            host.h('div', { class: 'spacer' }),
            host.h('button', { class: 'btn', title: 'Append the report (and a picture of the spectrum) to an experiment in the lab notebook', onclick: () => toExperiment() }, '→ Lab notebook'),
            host.h('button', { class: 'btn primary', onclick: () => save() }, 'Save'));
        function syncTools() { seg.querySelectorAll('.seg-btn').forEach((b: Element) => b.classList.toggle('on', (b as HTMLElement).dataset.tool === v.tool)); hint.textContent = TOOL_INFO[v.tool].hint; }
        syncTools();

        function autoItems(): MenuItem[] {
            const it: MenuItem[] = [];
            if (nmr) {
                it.push({ label: 'Auto phase', action: () => v.autoPhase() }, { label: 'Baseline correction (polynomial 3)', action: () => v.setProc({ baseline: 3 }) }, { label: 'Reference to solvent', action: () => v.referenceSolvent() }, { sep: true });
                it.push({ label: 'Peak picking (visible range)', action: () => v.autoPeaks() }, { label: 'Integrate (visible range)', action: () => v.autoIntegrate() }, { label: 'Multiplet analysis (visible range)', action: () => v.autoMultiplets() });
                it.push({ label: 'Full auto: phase → baseline → reference → multiplets', action: () => fullAuto() });
            } else if (s.kind === 'CHROM') it.push({ label: 'Integrate peaks', action: () => v.autoIntegrate() }, { label: 'Peak picking', action: () => v.autoPeaks() });
            else if (s.kind === 'CV') it.push({ label: 'Find Epa / Epc', action: () => v.cvFindPeaks() }, { label: 'Reference to Fc⁺/Fc (this trace is ferrocene)', action: () => v.cvFindPeaks(true) });
            else { it.push({ label: 'Peak picking', action: () => v.autoPeaks() }); if (s.kind === 'IR' || s.kind === 'RAMAN') it.push({ label: 'Label IR bands (correlation table)', action: () => v.labelIR() }); }
            it.push({ sep: true }, { label: 'Clear peaks', action: () => v.clear('peaks') }, { label: 'Clear integrals', action: () => v.clear('integrals') });
            if (nmr) it.push({ label: 'Clear multiplets', action: () => v.clear('multiplets') });
            it.push({ label: 'Clear everything', danger: true, action: () => v.clear('all') });
            return it;
        }
        function fullAuto() {
            const d = v.doc;
            if (d.spec.yi || d.useFid) v.autoPhase();
            v.setProc({ baseline: 3 });
            v.referenceSolvent();
            if (/13C/i.test(d.spec.nucleus || '')) v.autoPeaks(); else v.autoMultiplets();
        }
        function structItems(): MenuItem[] {
            const has = !!v.doc.structure;
            const it: MenuItem[] = [
                { label: has ? 'Edit structure…' : 'Draw structure…', action: () => editStructure() },
                { label: 'Paste SMILES / molfile…', action: () => pasteStructure() },
            ];
            if (has) {
                it.push({ sep: true });
                if (nmr || s.kind === 'IR') it.push({ label: v.predOverlay ? 'Hide predicted spectrum' : 'Show predicted spectrum', action: () => v.togglePrediction() });
                if (nmr || s.kind === 'IR' || s.kind === 'RAMAN') it.push({ label: 'Auto-assign signals', action: () => v.runAssign() }, { label: 'Clear assignment', action: () => v.clearAssign() });
                it.push({ label: v.showStructure ? 'Hide structure' : 'Show structure', action: () => { v.showStructure = !v.showStructure; v.requestDraw(); } });
                it.push({ label: 'Atom numbers on/off', action: () => { if (v.doc.structure) { v.doc.structure.numbers = !v.doc.structure.numbers; v.requestDraw(); } } });
                it.push({ label: 'Remove structure', danger: true, action: () => v.removeStructure() });
            }
            return it;
        }
        async function editStructure() {
            const cur = v.doc.structure;
            const mol = await host.drawStructure(cur ? (cur.molfile || cur.data) : null);
            if (!mol) return;
            try { const r = makeStructure(mol, cur?.name); v.setStructure(r.info, r.mol); refreshSide(); } catch (e: any) { host.toast(String(e?.message ?? e), 'err'); }
        }
        async function pasteStructure() {
            const t = await host.prompt('Structure', 'SMILES, e.g. COc1ccc(C=O)cc1 — or paste a molfile', '');
            if (!t) return;
            try { const r = makeStructure(t); v.setStructure(r.info, r.mol); refreshSide(); } catch (e: any) { host.toast(String(e?.message ?? e), 'err'); }
        }
        function exportItems(): MenuItem[] {
            const name = baseName(v.doc.spec.title).replace(/[\\/:*?"<>|]+/g, '-').slice(0, 60) || 'spectrum';
            return [
                { label: 'Copy report text', action: () => copy(reportText()) },
                { label: 'Picture (PNG, 300 dpi-ish)', action: async () => { const b = await v.exportPNG(1200, 600, 3); if (b) host.download(name + '.png', b, 'image/png'); } },
                { label: 'Picture (SVG, vector)', action: () => host.download(name + '.svg', v.exportSVG(), 'image/svg+xml') },
                { sep: true },
                { label: 'Data (CSV)', action: () => host.download(name + '.csv', toCSV(v.doc), 'text/csv') },
                { label: 'Peak list (CSV)', action: () => host.download(name + '-peaks.csv', peaksCSV(v.doc), 'text/csv') },
                { label: 'JCAMP-DX', action: () => host.download(name + '.jdx', toJcamp(v.doc), 'chemical/x-jcamp-dx') },
                { label: 'Processed spectrum (.nmr, opens in ChemSpec for Obsidian)', action: () => host.download(name + '.nmr', serializeDoc(v.doc), 'application/json') },
                { sep: true },
                { label: 'Overlay another spectrum…', action: () => addOverlay() },
                ...(session.overlays.get(v.doc.id)?.length ? [{ label: 'Remove overlays', action: () => { session.overlays.set(v.doc.id, []); v.setOverlays([]); } }] : []),
            ];
        }
        async function addOverlay() {
            const files = await host.pickFiles(ACCEPT, true);
            const list = session.overlays.get(v.doc.id) ?? [];
            for (const f of files) { try { list.push(...await loadDocuments(new LocalSource([f]), f.name, { settings: loadSettings(), disk: host.disk })); } catch (e: any) { host.toast(f.name + ': ' + (e?.message ?? e), 'err'); } }
            session.overlays.set(v.doc.id, list); v.setOverlays(list);
        }

        // processing controls (NMR)
        function syncProc() {
            procRow.replaceChildren();
            const d = v.doc;
            if (!nmr) {
                if (d.spec.channels && d.spec.channels.length > 1) {
                    const sel = host.h('select', { class: 'inp small' }) as HTMLSelectElement;
                    d.spec.channels.forEach((c, i) => sel.add(new Option(c.name, String(i))));
                    sel.value = String(d.proc.channel); sel.onchange = () => { v.setProc({ channel: +sel.value }); v.resetView(); };
                    procRow.append(lab('Trace', sel));
                }
                if (d.spec.kind === 'CV' && d.spec.cycleBreaks && d.spec.cycleBreaks.length > 3) {
                    const n = Math.floor((d.spec.cycleBreaks.length - 1) / 2);
                    const sel = host.h('select', { class: 'inp small' }) as HTMLSelectElement;
                    sel.add(new Option('All cycles', '0')); for (let i = 1; i <= n; i++) sel.add(new Option('Cycle ' + i, String(i)));
                    sel.value = String(d.proc.cycle); sel.onchange = () => { v.setProc({ cycle: +sel.value }); v.resetView(); };
                    procRow.append(lab('Cycle', sel));
                }
                procRow.append(host.h('span', { class: 'muted small' }, `${KIND_LABEL[d.spec.kind]} · ${d.spec.format} · ${d.px.length} points`));
                return;
            }
            const num = (label: string, val: number, step: number, set: (x: number) => void, w = 64) => {
                const i = host.h('input', { class: 'inp small', type: 'number', step, value: String(val), style: `width:${w}px` }) as HTMLInputElement;
                i.onchange = () => { const x = parseFloat(i.value); if (!isNaN(x)) set(x); };
                return lab(label, i);
            };
            if (d.spec.fid) {
                const cb = host.h('input', { type: 'checkbox', checked: d.useFid, onchange: () => v.setUseFid(cb.checked) }) as HTMLInputElement;
                procRow.append(lab('From FID', cb));
                if (d.useFid) {
                    procRow.append(num('LB (Hz)', d.proc.lb, 0.1, (x) => v.setProc({ lb: x })));
                    const zf = host.h('select', { class: 'inp small' }) as HTMLSelectElement; for (const z of [1, 2, 4, 8]) zf.add(new Option('×' + z, String(z)));
                    zf.value = String(d.proc.zf); zf.onchange = () => v.setProc({ zf: +zf.value }); procRow.append(lab('ZF', zf));
                }
            }
            procRow.append(num('PH0', d.proc.ph0, 1, (x) => v.setProc({ ph0: x })), num('PH1', d.proc.ph1, 1, (x) => v.setProc({ ph1: x })));
            const bl = host.h('select', { class: 'inp small' }) as HTMLSelectElement;
            [['0', 'off'], ['1', 'linear'], ['2', 'poly 2'], ['3', 'poly 3'], ['5', 'poly 5']].forEach(([a, b]) => bl.add(new Option(b, a)));
            bl.value = String(d.proc.baseline); bl.onchange = () => v.setProc({ baseline: +bl.value }); procRow.append(lab('Baseline', bl));
            const sv = host.h('select', { class: 'inp small' }) as HTMLSelectElement;
            sv.add(new Option(d.spec.solvent && !SOLVENTS.some((q) => q.name === d.spec.solvent) ? d.spec.solvent : 'Solvent…', ''));
            for (const q of SOLVENTS) sv.add(new Option(q.name, q.name));
            const known = SOLVENTS.find((q) => q.name === d.spec.solvent || q.aliases.some((a) => (d.spec.solvent || '').toLowerCase().includes(a)));
            sv.value = known ? known.name : '';
            sv.onchange = () => { if (sv.value) { v.doc.spec.solvent = sv.value; v.referenceSolvent(sv.value); } };
            procRow.append(lab('Ref.', sv));
            procRow.append(host.h('span', { class: 'muted small' }, `${d.spec.nucleus || ''} · ${(d.spec.sf || 0).toFixed(1)} MHz · ${d.spec.format}`));
        }
        function lab(t: string, el: HTMLElement) { return host.h('label', { class: 'spec-lab' }, host.h('span', {}, t), el); }
        syncProc();

        // side panel: report, multiplets / peaks, assignment, metadata
        function reportText() {
            const d = v.doc;
            if (d.spec.kind === 'NMR' && !/13C/i.test(d.spec.nucleus || '') && d.ann.multiplets.length) return nmrReport(d);
            if (d.ann.peaks.length) return peakReport(d, loadSettings().peakDecimals);
            return '';
        }
        function refreshSide() {
            side.replaceChildren();
            const d = v.doc;
            const rep = reportText();
            const card = (title: string, ...kids: Child[]) => host.h('section', { class: 'spec-card' }, host.h('h3', {}, title), ...kids);
            if (rep) side.append(card('Report', host.h('div', { class: 'spec-report' }, rep), host.h('div', { class: 'row' },
                host.h('button', { class: 'btn small', onclick: () => copy(rep) }, 'Copy'),
                host.h('button', { class: 'btn small', onclick: () => toExperiment() }, '→ Lab notebook'))));
            else side.append(card('Report', host.h('p', { class: 'muted small' }, nmr ? 'Use Auto ▸ Multiplet analysis (¹H) or Peak picking (¹³C), or drag with the Multiplet tool, to build an ACS-style report.' : 'Pick peaks (Auto ▸ Peak picking) to build a peak list.')));
            if (d.ann.multiplets.length) {
                const vals = integralValues(d).mults;
                const rows = d.ann.multiplets.map((m, i) => ({ m, i, n: vals[i] })).sort((a, b) => b.m.center - a.m.center);
                const tb = host.h('table', { class: 'spec-table' }, host.h('tr', {}, ...['δ', 'mult', 'J (Hz)', 'nH', 'assigned', ''].map((x) => host.h('th', {}, x))));
                for (const r of rows) {
                    const asg = d.ann.assign.find((q) => q.kind === 'mult' && Math.abs(q.x - r.m.center) < 1e-6);
                    tb.append(host.h('tr', {},
                        host.h('td', {}, r.m.mult === 'm' ? `${r.m.from.toFixed(2)}–${r.m.to.toFixed(2)}` : r.m.center.toFixed(2)),
                        host.h('td', { class: 'edit', title: 'Click to edit', onclick: async () => { const x = await host.prompt('Multiplicity', 's, d, t, q, dd, dt, td, m …', r.m.mult); if (x) v.updateMultiplet(r.i, { mult: x.trim() }); } }, r.m.mult),
                        host.h('td', {}, r.m.J.map((j) => j.toFixed(1)).join(', ')),
                        host.h('td', { class: 'edit', title: 'Click to set the number of protons (normalises all integrals)', onclick: async () => { const x = await host.prompt('Number of protons', '', r.n.toFixed(0)); const n = x ? parseFloat(x) : NaN; if (!isNaN(n)) v.setNormalization('mult', r.i, n); } }, r.n.toFixed(2)),
                        host.h('td', { class: 'edit', onclick: () => v.assignManually('mult', r.m.center) }, asg ? asg.label : d.structure ? '＋' : ''),
                        host.h('td', {}, host.h('button', { class: 'btn ghost small', title: 'Delete', onclick: () => v.removeAt('mult', r.i) }, '×'))));
                }
                side.append(card(`Multiplets (${rows.length})`, tb));
            } else if (d.ann.peaks.length) {
                const pk = [...d.ann.peaks].sort((a, b) => d.spec.xReversed ? b - a : a - b);
                side.append(card(`Peaks (${pk.length})`, host.h('div', { class: 'spec-peaks' }, pk.map((p) => p.toFixed(d.spec.kind === 'NMR' ? (/13C/i.test(d.spec.nucleus || '') ? 1 : 3) : d.spec.kind === 'MS' ? 4 : 0)).join(', '))));
            }
            if (d.ann.integrals.length) {
                const vals = integralValues(d).ints;
                side.append(card('Integrals', host.h('div', { class: 'spec-peaks' }, d.ann.integrals.map((r, i) => `${Math.max(r.from, r.to).toFixed(2)}–${Math.min(r.from, r.to).toFixed(2)}: ${vals[i].toFixed(2)}${d.spec.kind === 'CHROM' ? '%' : ''}`).join(' · '))));
            }
            const asg: AssignResult | null = v.lastAssign;
            if (asg && asg.rows.length) {
                const tb = host.h('table', { class: 'spec-table' }, host.h('tr', {}, ...['atom', 'pred.', 'exp.', 'Δ'].map((x) => host.h('th', {}, x))));
                for (const r of asg.rows) tb.append(host.h('tr', { class: r.exp === null ? 'miss' : '' },
                    host.h('td', {}, r.label), host.h('td', {}, r.pred.toFixed(nmr && !/13C/i.test(d.spec.nucleus || '') ? 2 : 1) + (r.predMult ? ` ${r.predMult}` : '')),
                    host.h('td', {}, r.exp === null ? '—' : r.exp.toFixed(2) + (r.expMult ? ` ${r.expMult}` : '')), host.h('td', {}, r.dev === null ? '' : (r.dev >= 0 ? '+' : '') + r.dev.toFixed(2))));
                side.append(card(`Assignment · ${asg.quality}${asg.mad === asg.mad ? ` · mean |Δ| ${asg.mad.toFixed(2)}` : ''}`, tb,
                    host.h('p', { class: 'muted small' }, (hoseTable() && /13C/i.test(d.spec.nucleus || '') ? 'Predicted from the ¹³C environment table. ' : 'Predicted by additive increments. ') + 'Hover a signal or an atom in the plot to see what belongs together.')));
            }
            if (d.structure) {
                try {
                    const m = d.mol; if (m) {
                        const c = composition(m);
                        side.append(card('Structure', host.h('div', { class: 'spec-peaks' }, `${hillFormula(c)} · MW ${avgMass(c).toFixed(2)} · exact ${exactMass(c).toFixed(4)} · DBE ${dbe(c)}`)));
                    }
                } catch { /* ignore */ }
            }
            const meta = host.h('details', { class: 'spec-card' }, host.h('summary', {}, 'Acquisition & file info'));
            const mt = host.h('table', { class: 'spec-table meta' });
            for (const [k, val] of d.spec.meta) mt.append(host.h('tr', {}, host.h('th', {}, k), host.h('td', {}, val)));
            meta.append(mt); side.append(meta);
        }
        refreshSide();

        function markDirty() { const t = tabs.children[session.active] as HTMLElement | undefined; if (t && !t.querySelector('.spec-dirty')) t.insertBefore(host.h('span', { class: 'spec-dirty', title: 'Unsaved changes' }, '●'), t.querySelector('.spec-x')); }

        async function save() {
            const d = v.doc;
            let path = d.saveTarget;
            if (!path) {
                const base = baseName(d.spec.title).replace(/[\\/:*?"<>|]+/g, '-').replace(/\.[a-z0-9]+$/i, '').trim().slice(0, 80) || 'spectrum';
                const name = await host.prompt('Save processed spectrum', 'File name', base);
                if (!name) return;
                path = `${SPEC_DIR}/${name.replace(/\.nmr$/i, '')}.nmr`;
            }
            try {
                await host.store().mkdir(SPEC_DIR);
                await host.store().write(path, serializeDoc(d));
                d.saveTarget = path; d.dirty = false;
                host.toast('Saved ' + path, 'ok');
                tabs.children[session.active]?.querySelector('.spec-dirty')?.remove();
            } catch (e: any) { host.toast('Could not save: ' + (e?.message ?? e), 'err', 5000); }
        }

        async function toExperiment() {
            const rep = reportText();
            const exps = await host.listExperiments();
            if (!exps.length) { host.toast('No experiments yet — create one in the Lab notebook first.', 'err', 4000); return; }
            const sel = host.h('select', { class: 'inp' }) as HTMLSelectElement;
            for (const e of exps) sel.add(new Option(`${e.code}${e.title ? ' — ' + e.title : ''}`, e.path));
            const last = localStorage.getItem('ce.spec.lastExp'); if (last && exps.some((e) => e.path === last)) sel.value = last;
            const pic = host.h('input', { type: 'checkbox', checked: true }) as HTMLInputElement;
            const ok = await host.dialog('Add to lab notebook', host.h('div', { class: 'col' },
                host.h('label', {}, 'Experiment', sel),
                host.h('label', { class: 'row' }, pic, ' include a picture of the spectrum'),
                rep ? host.h('div', { class: 'spec-report small' }, rep) : host.h('p', { class: 'muted small' }, 'No report yet — only the picture will be added.')),
                [{ label: 'Cancel', value: false }, { label: 'Add', value: true, primary: true }], { wide: true });
            if (!ok) return;
            localStorage.setItem('ce.spec.lastExp', sel.value);
            let image: { blob: Blob; name: string } | null = null;
            if (pic.checked) {
                const b = await v.exportPNG(1200, 560, 2);
                const safe = baseName(v.doc.spec.title).replace(/[^\w.-]+/g, '_').replace(/\.[a-z0-9]+$/i, '').slice(0, 40) || 'spectrum';
                if (b) image = { blob: b, name: `${safe}-${Date.now().toString(36)}.png` };
            }
            const label = v.doc.spec.kind === 'NMR' ? `${v.doc.spec.nucleus || ''} NMR` : KIND_LABEL[v.doc.spec.kind];
            try { await host.addToExperiment(sel.value, rep || `**${label}**`, image); host.toast('Added to ' + (exps.find((e) => e.path === sel.value)?.code ?? 'experiment'), 'ok'); }
            catch (e: any) { host.toast(String(e?.message ?? e), 'err', 5000); }
        }
    }

    async function copy(t: string) {
        if (!t) { host.toast('Nothing to copy yet', 'err'); return; }
        try { await navigator.clipboard.writeText(t); host.toast('Copied', 'ok'); } catch { await host.prompt('Copy the text', '', t); }
    }

    async function hrmsTool() {
        const f = host.h('input', { class: 'inp', placeholder: 'Formula, e.g. C10H12O2 — or SMILES' }) as HTMLInputElement;
        const ad = host.h('select', { class: 'inp' }) as HTMLSelectElement; for (const a of ADDUCTS) ad.add(new Option(a.name, a.name));
        const obs = host.h('input', { class: 'inp', placeholder: 'Found m/z (optional)', inputmode: 'decimal' }) as HTMLInputElement;
        const out = host.h('div', { class: 'spec-report' });
        const calc = () => {
            try {
                let comp: Record<string, number>;
                const t = f.value.trim(); if (!t) { out.textContent = ''; return; }
                if (/^([A-Z][a-z]?\d*)+$/.test(t)) comp = parseFormula(t); else comp = composition(makeStructure(t).mol);
                const a = ADDUCTS.find((x) => x.name === ad.value)!;
                const o = parseFloat(obs.value.replace(',', '.'));
                const r = hrmsCheck(comp, a, undefined, isNaN(o) ? undefined : o);
                const ion = r.ion + (a.z > 0 ? '+' : a.z < 0 ? '−' : '');
                out.textContent = `HRMS (ESI) m/z: ${r.adduct.replace('M', '')} calcd for ${ion} ${r.mz.toFixed(4)}` + (r.observed !== null ? `; found ${r.observed.toFixed(4)} (${r.ppm! >= 0 ? '+' : ''}${r.ppm!.toFixed(1)} ppm).` : '.') +
                    `\nIsotopes: ${r.pattern.map((p) => `${p.mz.toFixed(4)} (${p.rel.toFixed(0)}%)`).join(', ')}`;
                (out as any).__res = r;
            } catch (e: any) { out.textContent = String(e?.message ?? e); }
        };
        f.oninput = calc; ad.onchange = calc; obs.oninput = calc;
        const r = await host.dialog('HRMS calculator', host.h('div', { class: 'col' }, f, ad, obs, out), [{ label: 'Close', value: false }, { label: 'Copy', value: 'copy' }, { label: 'Show isotope pattern', value: 'show', primary: true }], { wide: true });
        if (r === 'copy') copy(out.textContent || '');
        if (r === 'show' && (out as any).__res) { const d = patternDoc((out as any).__res, loadSettings()); d.predicted = false; await addDoc(d); render(); }
    }
}

/** Spectrum settings (used by the app's Settings page). */
export function getSettings() { return loadSettings(); }
export function setSettings(p: Partial<ChemSpecSettings>) { return saveSettingsPatch(p); }
export { parseNmrJson, processDoc };
