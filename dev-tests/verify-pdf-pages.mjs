#!/usr/bin/env node
// Les pages d'un PDF posées dans un document (js/pdf-pages.js ; demande du 17/12, lot 1 : « ajouter un PDF dans un doc comme on ajoute une slide », avec le texte réel), à la vraie souris, à la taille du panneau Grist (700x400).
// Un GFS simulé (dev-tests/gfs-stub.js, adresse `?gfs=0`) allume « lecture-pdf » et donne pdf.js (le miroir hors ligne) ; un PDF de trois pages à lignes de texte connues est fabriqué avec pdf-lib.
//  1) LES MOTS : `PdfPages.wordsOf` met chaque mot à sa place (en millièmes de l'image, la ligne de base à 0,8 de la boîte), garde un texte tourné dans le texte de la page seulement, rend le texte ligne par ligne ;
//  2) LA LIGNE DU MENU « Pages d'un PDF… » (menu « Lien et blocs de contenu ») choisit le PDF dans le sélecteur de fichiers : trois images posées, une par page, chacune avec son texte (`slideText`), ses mots, sa page
//     (`pdfPage`) et la page seule en PDF (`pdfData`, relue par pdf-lib : UNE page) ; le mot sort au bon endroit de l'image (position du texte du PDF) ; la couche de texte invisible est là et le texte se cherche (Ctrl+F) ;
//     un seul Ctrl+Z retire les trois pages, le coin d'état dit le travail ;
//  3) LE DÉPÔT d'un .pdf sur la page pose les mêmes pages ; un fichier qui n'est pas un PDF ou un PDF vide le disent sans rien poser ;
//  4) SEUL (hors de Grist Factory Suite) : la ligne est grisée avec sa raison, jamais retirée, son clic explique comment passer par GFS, rien n'est posé ; le dépôt le dit aussi ;
//  5) LE HTML ENREGISTRÉ garde `data-pdf-page` et `data-pdf-data` : recharger ce HTML rend les mêmes pages, avec les mêmes attributs.
// Lancé par run-headless.mjs (groupe Node "pdfPages", cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-pdf-pages.mjs
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { start, seedModels, pdfjsLibrary, ROOT } from './gfs-page.mjs';

const t = await start({ name: 'verify-pdf-pages', port: Number(process.env.PDF_PAGES_PORT || 9114) });
const { check } = t;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const SHOTS = process.env.PP_SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, name + '.png') }); };

const LIB = pdfjsLibrary();
if (!LIB) {
  check('le fichier « pdfjs » du miroir hors-ligne est là (bash dev-tests/offline-deps.sh)', false);
  await t.finish();
}

// Le PDF des essais : trois pages A4, chacune de deux lignes de texte à la place connue (x = 40 pt, première ligne de base à 50 pt du haut, la seconde 26 pt plus bas, corps 14).
const req = createRequire(join(ROOT, 'dev-tests', '.offline-cache', 'x.js'));
const { PDFDocument, StandardFonts } = req('pdf-lib');
const A4 = [595.28, 841.89];
const TOP = 50;
const GAP = 26;
const SIZE = 14;
async function linesPdf(pages) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  pages.forEach((lines) => {
    const page = doc.addPage(A4);
    lines.forEach((line, i) => page.drawText(line, { x: 40, y: A4[1] - TOP - i * GAP, size: SIZE, font }));
  });
  return Buffer.from(await doc.save());
}
const PAGES = [['Bonjour première page', 'Rapport annuel'], ['Deuxième page', 'Chiffres clés'], ['Troisième page', 'Conclusion']];
const PDFS = {
  three: { name: 'rapport.pdf', bytes: await linesPdf(PAGES) },
  empty: { name: 'vide.pdf', bytes: Buffer.alloc(0) },
  notPdf: { name: 'faux.pdf', bytes: Buffer.from('ceci n’est pas un PDF, seulement du texte') },
};
const fileSrc = key => ({ name: PDFS[key].name, mime: 'application/pdf', base64: PDFS[key].bytes.toString('base64') });
const FILE_ARG = key => ({ name: PDFS[key].name, mimeType: 'application/pdf', buffer: PDFS[key].bytes });

const INIT = `
  window.__makeFile = (src) => new File([Uint8Array.from(atob(src.base64), c => c.charCodeAt(0))], src.name, { type: src.mime });
  for (const C of [Map, WeakMap]) {
    if (!C.prototype.getOrInsert) C.prototype.getOrInsert = function (k, v) { if (!this.has(k)) this.set(k, v); return this.get(k); };
    if (!C.prototype.getOrInsertComputed) C.prototype.getOrInsertComputed = function (k, f) { if (!this.has(k)) this.set(k, f(k)); return this.get(k); };
  }`;
const GFS = (extra = {}) => Object.assign({ extensions: ['lecture-pdf'], pdfjs: LIB, ouverture: null }, extra);

const PHRASE = {
  off: 'La lecture de PDF n’est pas activée dans Grist Factory Suite.',
  empty: name => `Le PDF « ${name} » est vide.`,
  notPdf: name => `Le fichier « ${name} » n’est pas un PDF lisible.`,
  done: (name, n) => `PDF « ${name} » : ${n} ${n > 1 ? 'pages posées' : 'page posée'} dans le document.`,
  noticeTitle: 'Cette fonction demande Grist Factory Suite',
};

// Ce que la personne voit : le coin d'état, et les pages posées (l'image, sa couche de texte, ce que le document en garde).
const seen = page => page.evaluate(() => {
  const editor = EditorCore.getEditor();
  const blocks = [];
  editor.state.doc.descendants((node) => {
    if (node.type.name === 'editorImage' && node.attrs.pdfPage) blocks.push({ attrs: node.attrs });
    return true;
  });
  const status = document.getElementById('status-msg');
  return {
    status: status.textContent, statusClass: status.className,
    blocks: blocks.map(b => ({
      page: b.attrs.pdfPage, text: b.attrs.slideText, words: b.attrs.slideWords, width: b.attrs.width, align: b.attrs.align,
      src: String(b.attrs.src).slice(0, 22), srcLength: String(b.attrs.src).length, alt: b.attrs.alt, data: b.attrs.pdfData ? b.attrs.pdfData.length : 0,
    })),
    layers: document.querySelectorAll('.pp-slide-words').length,
    images: document.querySelectorAll('.tiptap img.editor-image').length,
    html: editor.getHTML().length,
  };
});
const wordOf = (block, text) => (block.words || []).find(w => w[4] === text) || null;
const near = (a, b, tolerance) => Math.abs(a - b) <= tolerance;
const dialogOf = page => page.evaluate(() => {
  const ov = document.getElementById('pp-dialog-modal');
  if (!ov || getComputedStyle(ov).display === 'none') return { open: false };
  const buttons = Array.from(ov.querySelectorAll('.pp-modal-actions button')).filter(b => !b.hidden).map((b) => { const r = b.getBoundingClientRect(); return { label: b.textContent, x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  return { open: true, title: ov.querySelector('h3').textContent, buttons };
});
const closeDialog = async (page) => {
  const d = await dialogOf(page);
  if (d.open && d.buttons[0]) { await page.mouse.move(d.buttons[0].x - 8, d.buttons[0].y, { steps: 2 }); await page.mouse.click(d.buttons[0].x, d.buttons[0].y); await sleep(300); }
};

// Le geste de la personne : la souris vient sur « Lien et blocs de contenu », le menu s'ouvre au survol, la molette le fait défiler (onze lignes ne tiennent pas dans 400 px) jusqu'à la ligne « Pages d'un PDF… », la souris descend dessus et
// clique ; le sélecteur de fichiers s'ouvre.
async function clickRow(page) {
  const button = await page.evaluate(() => { const r = document.getElementById('v2-btn-link').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.mouse.move(button.x - 40, button.y, { steps: 2 });
  await page.mouse.move(button.x, button.y, { steps: 3 });
  await page.waitForFunction(() => { const row = document.getElementById('v2-btn-pdf-pages'); return !!row && row.getClientRects().length > 0; }, null, { timeout: 5000 });
  await page.mouse.move(button.x, button.y + 20, { steps: 3 });
  for (let i = 0; i < 6; i += 1) {
    const hidden = await page.evaluate(() => {
      const f = document.getElementById('v2-blocks-flyout').getBoundingClientRect();
      const r = document.getElementById('v2-btn-pdf-pages').getBoundingClientRect();
      return r.bottom > f.bottom - 1 || r.top < f.top;
    });
    if (!hidden) break;
    const link = await page.evaluate(() => { const r = document.getElementById('v2-row-link').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.mouse.move(link.x, link.y + 40, { steps: 3 });
    await page.mouse.wheel(0, 120);
    await sleep(150);
  }
  const row = await page.evaluate(() => { const r = document.getElementById('v2-btn-pdf-pages').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.mouse.move(row.x, row.y, { steps: 8 });
  return row;
}
async function chooseWithMenu(page, key) {
  const row = await clickRow(page);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 8000 }), page.mouse.click(row.x, row.y)]);
  await chooser.setFiles(FILE_ARG(key));
}
const waitDone = (page, count) => page.waitForFunction((n) => {
  const status = document.getElementById('status-msg').textContent;
  return (n === 0 ? /vide|n’est pas un PDF|pas pris en charge|Grist Factory Suite/.test(status) : new RegExp(n + ' pages? posées?').test(status)) && !/page \d+ sur/.test(status);
}, count, { timeout: 60000 });

// =================================================================================================================================================================================================
console.log('\n== 1) Les mots d’une page : leur place, leur texte ==');
{
  const o = await t.openPage({ seed: seedModels(), stub: GFS(), init: INIT });
  const page = o.page;
  const r = await page.evaluate(() => {
    // Une page de 1000 x 2000 px (échelle 1) : « Bonjour monde » à 100 px du bord, ligne de base à 200 px, corps 20 ; une deuxième ligne ; un texte tourné ; un élément vide.
    const t = [1, 0, 0, -1, 0, 2000];
    const items = [
      { str: 'Bonjour monde', transform: [20, 0, 0, 20, 100, 1800], width: 260 },
      { str: ' suite', transform: [20, 0, 0, 20, 360, 1800], width: 60 },
      { str: 'Ligne deux', transform: [20, 0, 0, 20, 100, 1750], width: 200 },
      { str: 'penché', transform: [0, 20, -20, 0, 500, 1500], width: 120 },
      { str: '', transform: [20, 0, 0, 20, 0, 0], width: 0 },
    ];
    return PdfPages.wordsOf(items, t, 1000, 2000);
  });
  const hello = r.words.find(w => w[4] === 'Bonjour');
  const world = r.words.find(w => w[4] === 'monde');
  check('trois mots droits sont posés (« Bonjour », « monde », « suite »…) ; le texte tourné n’a pas de boîte', r.words.map(w => w[4]).join(' ') === 'Bonjour monde suite Ligne deux', r.words.map(w => w[4]));
  check('« Bonjour » : à 100 px sur 1000 (x = 100 ‰), de la largeur de 7 signes sur 13 de « Bonjour monde » (260 px × 7/13)', !!hello && near(hello[0], 100, 0.2) && near(hello[2], 140, 0.2), hello);
  check('« monde » commence où le mot suivant de la ligne l’attend (x = 100 + 260 × 8/13 = 260 px → 260 ‰)', !!world && near(world[0], 260, 0.3), world);
  check('la boîte du mot : hauteur = corps / 0,85 (23,5 px sur 2000 = 11,8 ‰) et ligne de base à 0,8 de la boîte (y = (200 − 0,8 × 23,53) / 2000 = 90,6 ‰)', !!hello && near(hello[3], 11.8, 0.1) && near(hello[1], 90.6, 0.2), hello);
  check('le texte : une ligne par ligne du PDF, la suite sur la même ligne reçoit une espace, le texte tourné est repris à part', r.text === 'Bonjour monde suite\nLigne deux\npenché', JSON.stringify(r.text));
  await o.page.context().close();
}

console.log('\n== 2) La ligne du menu : un PDF de trois pages, hébergé par GFS ==');
let htmlAfter = '';
{
  const o = await t.openPage({ seed: seedModels(), stub: GFS(), init: INIT });
  const page = o.page;
  const row = await clickRow(page);
  const label = await page.evaluate(() => { const r = document.getElementById('v2-btn-pdf-pages'); return { text: r.textContent.trim(), disabled: r.getAttribute('aria-disabled'), cls: r.className, icon: !!r.querySelector('.v2-menu-row-icon svg') }; });
  check('la ligne « Pages d’un PDF… » est dans le menu, avec son icône, active (extension allumée, moteur donné)', label.text === 'Pages d’un PDF…' && label.disabled === 'false' && label.icon && !/disabled/.test(label.cls), label);
  await shot(page, 'pdf-pages-menu');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 8000 }), page.mouse.click(row.x, row.y)]);
  const accept = await chooser.element().evaluate(el => el.accept);
  check('le sélecteur de fichiers propose les PDF', /\.pdf/.test(accept) && /application\/pdf/.test(accept), accept);
  await chooser.setFiles(FILE_ARG('three'));
  await waitDone(page, 3);
  await sleep(500);
  const v = await seen(page);
  check('le coin d’état dit le travail fait, sans erreur', v.status === PHRASE.done('rapport.pdf', 3) && v.statusClass === '', { status: v.status, cls: v.statusClass });
  check('trois pages posées, dans l’ordre (1, 2, 3 sur 3), du nom du fichier', v.blocks.length === 3 && v.blocks.every((b, i) => b.page && b.page.n === i + 1 && b.page.of === 3 && b.page.name === 'rapport.pdf'), v.blocks.map(b => b.page));
  check('chaque page est une image PNG ou JPEG, centrée, à la largeur du texte au plus (la page tient en hauteur)', v.blocks.every(b => /^data:image\/(png|jpeg)/.test(b.src) && b.align === 'center' && parseInt(b.width, 10) > 200 && parseInt(b.width, 10) <= 794), v.blocks.map(b => [b.src, b.align, b.width]));
  check('le texte de chaque page est celui du PDF (Ctrl+F le lit) : « Bonjour première page » puis « Rapport annuel »…', v.blocks.every((b, i) => b.text === PAGES[i].join('\n')), v.blocks.map(b => b.text));
  check('le texte alternatif nomme la page, le PDF et dit le texte', v.blocks[1].alt.startsWith('Page 2 sur 3 du PDF « rapport.pdf » : Deuxième page ; Chiffres clés'), v.blocks[1].alt);
  const w = wordOf(v.blocks[0], 'Bonjour');
  const wantX = 40 / A4[0] * 1000;
  const baseline = TOP / A4[1] * 1000;
  const box = SIZE / 0.85 / A4[1] * 1000;
  check('« Bonjour » est à la place du texte du PDF : x = 40 pt de 595, hauteur de boîte = corps 14 / 0,85, ligne de base à 50 pt du haut', !!w && near(w[0], wantX, 1.5) && near(w[3], box, 1.2) && near(w[1] + 0.8 * w[3], baseline, 1.5), { w, wantX, box, baseline });
  const second = wordOf(v.blocks[0], 'annuel');
  check('la deuxième ligne est 26 pt plus bas (« annuel » : ligne de base à 76 pt)', !!second && near(second[1] + 0.8 * second[3], (TOP + GAP) / A4[1] * 1000, 1.5), second);
  check('chaque page porte son PDF d’une seule page (pdfData, base64), plus léger que le PDF entier ne le ferait trois fois', v.blocks.every(b => b.data > 500) && v.blocks.reduce((sum, b) => sum + b.data, 0) < PDFS.three.bytes.length * 4 / 3 * 3, v.blocks.map(b => b.data));
  const decoded = await page.evaluate(async () => {
    const out = [];
    const editor = EditorCore.getEditor();
    const datas = [];
    editor.state.doc.descendants((node) => { if (node.type.name === 'editorImage' && node.attrs.pdfData) datas.push(node.attrs.pdfData); return true; });
    await ExportEngines.ensure('merge');
    await PdfMerge.ensureLibLoaded();
    for (const base64 of datas) {
      const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
      const doc = await window.PDFLib.PDFDocument.load(bytes);
      const size = doc.getPage(0).getSize();
      out.push({ pages: doc.getPageCount(), width: Math.round(size.width), height: Math.round(size.height), header: String.fromCharCode(...bytes.slice(0, 5)) });
    }
    return out;
  });
  check('chaque pdfData se relit : un PDF de UNE page, au format du PDF d’origine (A4)', decoded.length === 3 && decoded.every(d => d.header === '%PDF-' && d.pages === 1 && d.width === 595 && d.height === 842), decoded);
  check('la couche de texte invisible est posée sur chaque page (js/slide-words.js)', v.layers === 3 && v.images >= 3, { layers: v.layers, images: v.images });
  const found = await page.evaluate(() => {
    const editor = EditorCore.getEditor();
    const at = word => FindReplaceEngine.findMatches(editor.state.doc, word).length;
    return { deux: at('Deuxième'), chiffres: at('chiffres clés'), rien: at('introuvable') };
  });
  check('Ctrl+F trouve le texte du PDF : « Deuxième » (page 2), « chiffres clés » (casse ignorée), rien pour un mot absent', found.deux === 1 && found.chiffres === 1 && found.rien === 0, found);
  await shot(page, 'pdf-pages-posees');
  // Un seul pas d'annulation pour les trois pages.
  await page.keyboard.press('Control+z');
  await sleep(500);
  const undone = await seen(page);
  check('un seul Ctrl+Z retire les trois pages', undone.blocks.length === 0, undone.blocks.length);
  await page.keyboard.press('Control+y');
  await sleep(500);
  const redone = await seen(page);
  check('Rétablir les rend, avec leurs attributs', redone.blocks.length === 3 && redone.blocks[2].page.n === 3 && redone.blocks[2].data > 500, redone.blocks.length);
  htmlAfter = await page.evaluate(() => EditorCore.getEditor().getHTML());
  check('le HTML enregistré porte `data-pdf-page` et `data-pdf-data` sur chaque image', (htmlAfter.match(/data-pdf-page="/g) || []).length === 3 && (htmlAfter.match(/data-pdf-data="/g) || []).length === 3, { pages: (htmlAfter.match(/data-pdf-page="/g) || []).length, data: (htmlAfter.match(/data-pdf-data="/g) || []).length });
  // 5) Le HTML relu rend les mêmes pages.
  const again = await page.evaluate((html) => {
    const editor = EditorCore.getEditor();
    editor.commands.setContent(html, true);
    const blocks = [];
    editor.state.doc.descendants((node) => { if (node.type.name === 'editorImage' && node.attrs.pdfPage) blocks.push({ page: node.attrs.pdfPage, data: (node.attrs.pdfData || '').length, words: (node.attrs.slideWords || []).length, text: node.attrs.slideText }); return true; });
    return blocks;
  }, htmlAfter);
  check('le HTML relu rend les trois pages avec leur page, leur PDF, leurs mots et leur texte', again.length === 3 && again.every((b, i) => b.page.n === i + 1 && b.data > 500 && b.words === [5, 4, 3][i] && b.text === PAGES[i].join('\n')), again.map(b => [b.page.n, b.data, b.words]));
  await o.page.context().close();
}

console.log('\n== 3) Le dépôt d’un .pdf, un fichier qui n’en est pas un, un PDF vide ==');
{
  const o = await t.openPage({ seed: seedModels(), stub: GFS(), init: INIT });
  const page = o.page;
  const dropped = key => page.evaluate((src) => {
    const dt = new DataTransfer();
    dt.items.add(window.__makeFile(src));
    document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, fileSrc(key));
  await dropped('three');
  await waitDone(page, 3);
  await sleep(300);
  let v = await seen(page);
  check('un .pdf déposé sur la page pose les mêmes trois pages', v.blocks.length === 3 && v.status === PHRASE.done('rapport.pdf', 3), { n: v.blocks.length, status: v.status });
  await page.keyboard.press('Control+z');
  await sleep(300);
  await dropped('empty');
  await waitDone(page, 0);
  v = await seen(page);
  check('un PDF vide le dit (en erreur) et ne pose rien', v.status === PHRASE.empty('vide.pdf') && v.statusClass === 'error-msg' && v.blocks.length === 0, { status: v.status, cls: v.statusClass, n: v.blocks.length });
  await dropped('notPdf');
  await waitDone(page, 0);
  v = await seen(page);
  check('un fichier qui n’est pas un PDF le dit (en erreur) et ne pose rien', v.status === PHRASE.notPdf('faux.pdf') && v.statusClass === 'error-msg' && v.blocks.length === 0, { status: v.status, cls: v.statusClass, n: v.blocks.length });
  await o.page.context().close();
}

console.log('\n== 4) Seul, hors de Grist Factory Suite : grisé avec sa raison, le clic explique ==');
{
  const o = await t.openPage({ hosted: false, seed: seedModels(), init: INIT });
  const page = o.page;
  const row = await clickRow(page);
  const state = await page.evaluate(() => { const r = document.getElementById('v2-btn-pdf-pages'); return { aria: r.getAttribute('aria-disabled'), cls: r.className, explains: r.hasAttribute('data-explains'), title: r.getAttribute('title') || r.getAttribute('data-tip') || '' }; });
  check('la ligne est grisée (aria-disabled) mais jamais retirée, et dit pourquoi', state.aria === 'true' && /disabled/.test(state.cls) && state.explains, state);
  await page.mouse.click(row.x, row.y);
  await sleep(500);
  const d = await dialogOf(page);
  check('son clic explique comment passer par Grist Factory Suite (fenêtre de l’app), sans sélecteur de fichiers', d.open && d.title === PHRASE.noticeTitle, d);
  await closeDialog(page);
  const dropped = await page.evaluate((src) => {
    const dt = new DataTransfer();
    dt.items.add(window.__makeFile(src));
    document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, fileSrc('three'));
  await sleep(600);
  const v = await seen(page);
  check('le dépôt d’un PDF dit la même phrase (en erreur) et ne pose rien', v.status === PHRASE.off && v.statusClass === 'error-msg' && v.blocks.length === 0, { status: v.status, cls: v.statusClass, n: v.blocks.length });
  await o.page.context().close();
}

await t.finish();
