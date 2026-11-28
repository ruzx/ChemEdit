/**
 * @OnlyCurrentDoc
 */

/**
 * ChemEdit for Google Docs — server side (Apps Script).
 *
 * Structures are inserted as inline PNG images. The editable drawing travels inside the
 * image's alt text:
 *   alt title       = "ChemEdit: <SMILES>"      (readable, screen readers)
 *   alt description = "chemedit:z:<base64>"     (deflate-compressed native ChemEdit JSON)
 * so a structure stays editable when it is copied into another document.
 *
 * Google Docs does not let add-ons react to a double-click on an image. Instead the
 * sidebar watches the selection: with "Open editor when I click a structure" switched on,
 * a single click on a structure opens the editor.
 */

var PREFIX = 'chemedit:';
var PENDING_KEY = 'chemedit-pending';
var LAST_KEY = 'chemedit-last';

// ---------------------------------------------------------------- menus

function onOpen(e) {
  DocumentApp.getUi()
    .createAddonMenu()
    .addItem('Insert structure…', 'menuInsert')
    .addItem('Edit selected structure', 'menuEdit')
    .addItem('Convert selected SMILES / name to structure', 'menuConvert')
    .addSeparator()
    .addItem('Open ChemEdit sidebar', 'showSidebar')
    .addToUi();
}

function onInstall(e) {
  onOpen(e);
}

function menuInsert() { openEditor_({ mode: 'insert' }); }

function menuEdit() {
  var info = getSelectionInfo();
  if (info.kind !== 'structure' && info.kind !== 'image') {
    DocumentApp.getUi().alert('ChemEdit', 'Click a structure image first (it must be "In line with text").', DocumentApp.getUi().ButtonSet.OK);
    return;
  }
  openEditorForSelection();
}

function menuConvert() {
  var info = getSelectionInfo();
  if (info.kind !== 'text' || !info.text) {
    DocumentApp.getUi().alert('ChemEdit', 'Select a SMILES string or a compound name (e.g. "aspirin") first.', DocumentApp.getUi().ButtonSet.OK);
    return;
  }
  openEditor_({ mode: 'text', data: info.text, text: info.text });
}

function showSidebar() {
  var html = HtmlService.createHtmlOutputFromFile('Sidebar').setTitle('ChemEdit');
  html.append(bootScript_({ settings: getSettings() }));
  DocumentApp.getUi().showSidebar(html);
}

// ---------------------------------------------------------------- editor dialog

/** Called from the menu and from the sidebar. */
function openEditorForSelection() {
  var img = selectedImage_();
  if (!img) { openEditor_({ mode: 'insert' }); return; }
  var desc = img.getAltDescription() || '';
  var title = img.getAltTitle() || '';
  openEditor_({ mode: 'replace', data: desc, title: title, origDesc: desc });
}

function openEditorBlank() { openEditor_({ mode: 'insert' }); }

/** Opens the editor pre-filled with a SMILES / name typed in the sidebar. */
function openEditorWith(text) { openEditor_({ mode: 'insert', data: String(text || '') }); }

function openEditor_(payload) {
  CacheService.getUserCache().put(PENDING_KEY, JSON.stringify(payload), 900);
  // the structure and settings travel with the page, so the dialog needs no extra round trips
  var html = HtmlService.createHtmlOutputFromFile('Editor')
    .setWidth(1100)
    .setHeight(700);
  html.append(bootScript_({ pending: payload, settings: getSettings() }));
  DocumentApp.getUi().showModalDialog(html, payload.mode === 'replace' ? 'Edit structure' : 'Insert structure');
}

/** Inline JSON for the page; <, > and & are escaped so nothing can close the script or look like HTML. */
function bootScript_(data) {
  var json = JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
  return '<script>window.__CE_BOOT=' + json + ';</script>';
}

/** Fallback for older pages: the dialog asks for what it should load. */
function getPending() {
  var s = CacheService.getUserCache().get(PENDING_KEY);
  return s ? JSON.parse(s) : { mode: 'insert' };
}

// ---------------------------------------------------------------- selection

function selectedImage_() {
  var doc = DocumentApp.getActiveDocument();
  var sel = doc.getSelection();
  if (sel) {
    var els = sel.getRangeElements();
    for (var i = 0; i < els.length; i++) {
      var el = els[i].getElement();
      if (el.getType() === DocumentApp.ElementType.INLINE_IMAGE) return el.asInlineImage();
    }
  }
  return null;
}

function selectedText_() {
  var sel = DocumentApp.getActiveDocument().getSelection();
  if (!sel) return null;
  var out = [];
  var els = sel.getRangeElements();
  for (var i = 0; i < els.length; i++) {
    var re = els[i];
    var el = re.getElement();
    if (el.editAsText) {
      var t = el.asText().getText();
      if (re.isPartial()) t = t.substring(re.getStartOffset(), re.getEndOffsetInclusive() + 1);
      out.push(t);
    }
  }
  var s = out.join(' ').trim();
  return s || null;
}

/** Polled by the sidebar about once a second. */
function getSelectionInfo() {
  var img = selectedImage_();
  if (img) {
    var desc = img.getAltDescription() || '';
    var title = img.getAltTitle() || '';
    var isChem = desc.indexOf(PREFIX) === 0 || title.indexOf('ChemEdit') === 0;
    var last = CacheService.getUserCache().get(LAST_KEY);
    return { kind: isChem ? 'structure' : 'image', desc: desc, title: title, justEdited: !!last && last === desc };
  }
  var text = selectedText_();
  if (text) return { kind: 'text', text: text.length > 400 ? text.substring(0, 400) : text };
  return { kind: 'none' };
}

// ---------------------------------------------------------------- inserting

/**
 * @param {Object} p  { png: base64, width, height (px), title, desc, mode: insert|replace|text, origDesc?, text? }
 */
function saveStructure(p) {
  var doc = DocumentApp.getActiveDocument();
  var blob = Utilities.newBlob(Utilities.base64Decode(p.png), 'image/png', 'structure.png');
  var img = null;

  if (p.mode === 'replace') {
    var old = selectedImage_();
    if (!old || (p.origDesc && old.getAltDescription() !== p.origDesc)) old = findImageByDesc_(doc, p.origDesc);
    if (old) img = replaceImage_(old, blob);
  } else if (p.mode === 'text') {
    img = replaceSelectedText_(doc, blob);
  }
  if (!img) img = insertAtCursor_(doc, blob);
  if (!img) throw new Error('Could not find a place to insert the structure. Click into the document and try again.');

  img.setWidth(Math.round(p.width)).setHeight(Math.round(p.height));
  img.setAltTitle(p.title || 'ChemEdit structure');
  img.setAltDescription(p.desc || '');
  CacheService.getUserCache().put(LAST_KEY, p.desc || '', 600);
  return true;
}

function replaceImage_(old, blob) {
  var parent = old.getParent();
  var idx = parent.getChildIndex(old);
  var link = old.getLinkUrl();
  var img = parent.insertInlineImage(idx, blob);
  if (link) img.setLinkUrl(link);
  old.removeFromParent();
  return img;
}

function findImageByDesc_(doc, desc) {
  if (!desc) return null;
  var imgs = doc.getBody().getImages();
  for (var i = 0; i < imgs.length; i++) if (imgs[i].getAltDescription() === desc) return imgs[i];
  return null;
}

function insertAtCursor_(doc, blob) {
  var cursor = doc.getCursor();
  if (cursor) {
    var img = cursor.insertInlineImage(blob);
    if (img) return img;
  }
  var sel = doc.getSelection();
  if (sel) {
    var els = sel.getRangeElements();
    var el = els[els.length - 1].getElement();
    while (el && el.getType() !== DocumentApp.ElementType.PARAGRAPH && el.getType() !== DocumentApp.ElementType.LIST_ITEM) el = el.getParent();
    if (el) return el.appendInlineImage(blob);
  }
  return doc.getBody().appendParagraph('').appendInlineImage(blob);
}

/** "Convert selected SMILES / name": the text is removed and the image takes its place. */
function replaceSelectedText_(doc, blob) {
  var sel = doc.getSelection();
  if (!sel) return null;
  var els = sel.getRangeElements();
  if (els.length !== 1) return null;
  var re = els[0];
  var el = re.getElement();
  if (el.getType() !== DocumentApp.ElementType.TEXT) {
    if (el.getType() === DocumentApp.ElementType.PARAGRAPH || el.getType() === DocumentApp.ElementType.LIST_ITEM) {
      var para = el;
      para.clear();
      return para.appendInlineImage(blob);
    }
    return null;
  }
  var text = el.asText();
  var start = re.isPartial() ? re.getStartOffset() : 0;
  var end = re.isPartial() ? re.getEndOffsetInclusive() : text.getText().length - 1;
  var parent = text.getParent();
  if (end >= start) text.deleteText(start, end);
  if (text.getText().length === 0) {
    var idx = parent.getChildIndex(text);
    return parent.insertInlineImage(idx, blob);
  }
  return doc.newPosition(text, start).insertInlineImage(blob);
}

/** Sidebar: adds "C9H8O4 · MW 180.16" as a paragraph after the selected structure. */
function insertCaption(caption) {
  var img = selectedImage_();
  if (!img) throw new Error('Select a structure first.');
  var para = img.getParent();
  while (para && para.getType() !== DocumentApp.ElementType.PARAGRAPH && para.getType() !== DocumentApp.ElementType.LIST_ITEM) para = para.getParent();
  var container = para.getParent();
  var p = container.insertParagraph(container.getChildIndex(para) + 1, caption);
  p.setAlignment(para.getAlignment() || DocumentApp.HorizontalAlignment.LEFT);
  var t = p.editAsText();
  // subscript digits that directly follow an element symbol or ')' in the formula part
  var formulaEnd = caption.indexOf(' ');
  if (formulaEnd < 0) formulaEnd = caption.length;
  for (var i = 1; i < formulaEnd; i++) {
    if (/\d/.test(caption[i]) && /[A-Za-z)\d]/.test(caption[i - 1])) {
      var prevIsCharge = /[+\-]/.test(caption[i + 1] || '');
      if (!prevIsCharge) t.setTextAlignment(i, i, DocumentApp.TextAlignment.SUBSCRIPT);
    }
  }
  return true;
}

// ---------------------------------------------------------------- name lookup

/** Name → SMILES via OPSIN (IUPAC) with PubChem fallback (trivial names). */
function resolveName(name) {
  var q = String(name || '').trim();
  if (!q) return null;
  try {
    var r = UrlFetchApp.fetch('https://opsin.ch.cam.ac.uk/opsin/' + encodeURIComponent(q) + '.smi', { muteHttpExceptions: true });
    if (r.getResponseCode() === 200 && r.getContentText().trim()) return r.getContentText().trim();
  } catch (e) { /* ignore */ }
  var props = ['SMILES', 'IsomericSMILES', 'CanonicalSMILES'];
  for (var i = 0; i < props.length; i++) {
    try {
      var u = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/' + encodeURIComponent(q) + '/property/' + props[i] + '/TXT';
      var r2 = UrlFetchApp.fetch(u, { muteHttpExceptions: true });
      if (r2.getResponseCode() === 200 && r2.getContentText().trim()) return r2.getContentText().trim().split('\n')[0].trim();
    } catch (e2) { /* ignore */ }
  }
  return null;
}

// ---------------------------------------------------------------- settings

function getSettings() {
  var s = PropertiesService.getUserProperties().getProperty('chemedit-settings');
  var d = { size: 'acs', colorAtoms: true, autoOpen: true };
  if (s) { try { var o = JSON.parse(s); for (var k in o) d[k] = o[k]; } catch (e) { /* ignore */ } }
  return d;
}

function saveSettings(s) {
  PropertiesService.getUserProperties().setProperty('chemedit-settings', JSON.stringify(s || {}));
  return true;
}
