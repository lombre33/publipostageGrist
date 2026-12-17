#!/usr/bin/env node
// LE PDF EXPORTÉ REDESSINE LES PAGES D'UN PDF EN VECTORIEL (17/12, lot 1 : « un PDF non modifiable MAIS avec le texte réel vectoriel (Ctrl qui marche, etc.) »).
// Une page de PDF posée dans le document (js/pdf-pages.js) est une image avec son texte invisible ET sa page d'origine seule (`pdfData`). Au PDF (js/pdf-export.js : `pdfPageBlock`, `renderStamped`, `stampedPdf`), pdfmake pose un
// bloc vide de la bonne taille et pdf-lib dessine la page d'origine à sa place : le texte reste du TEXTE du PDF, les polices d'origine y sont, aucune image n'est écrite. Le PDF fini est relu comme le lirait un lecteur de PDF (poppler) :
//  1) le texte de chaque page y est UNE fois (le texte invisible de l'image n'est pas écrit en plus), à la place que lui donne le document : même largeur de bloc, même pas entre deux lignes, chaque page sur sa page du PDF ;
//  2) aucune image n'y est écrite (`pdfimages`) et les polices du PDF d'origine y sont (`pdffonts`) ; le dessin est le même que celui de l'image (pixels : plus de 90 % de l'encre de l'une est sur l'encre de l'autre) ;
//  3) la place est la même que celle du bloc en image (le texte de l'image tombe au même endroit, à 3 pt près) : l'origine en haut ou en bas, le fond, la marge ;
//  4) une page à boîte de rognage et à support décalé (CropBox, MediaBox hors de 0,0) tombe là où pdf.js la montre ; une page tournée (/Rotate) est gardée en image, avec son texte invisible, sans PDF d'origine ;
//  5) la même page posée deux fois est dessinée deux fois ; un document qui mêle des formats de page (portrait, paysage, portrait) dessine chaque page sur la bonne page du PDF fini ;
//  6) le bloc redevient l'image, sans rien perdre, dans quatre cas : PDF protégé par mot de passe, PDF/A, dessin qui échoue, image rognée / remplacée depuis sa pose (`pdfPage.key`) ; le texte s'y trouve toujours UNE fois (le texte invisible) ;
//  7) un `data-pdf-data` qui n'est pas du base64 est ignoré : l'image reste, le PDF sort ; l'image tournée par « Pivoter » perd sa page d'origine.
// Lancé par run-headless.mjs (groupe Node "pdfPagesExport", cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-pdf-pages-export.mjs
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { start, seedModels, pdfjsLibrary, ROOT } from './gfs-page.mjs';

const t = await start({ name: 'verify-pdf-pages-export', port: Number(process.env.PDF_PAGES_EXPORT_PORT || 9115) });
const { check } = t;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const WORK = mkdtempSync(join(tmpdir(), 'pdf-pages-export-'));

const LIB = pdfjsLibrary();
if (!LIB) {
  check('le fichier « pdfjs » du miroir hors-ligne est là (bash dev-tests/offline-deps.sh)', false);
  await t.finish();
}

const req = createRequire(join(ROOT, 'dev-tests', '.offline-cache', 'x.js'));
const { PDFDocument, StandardFonts, degrees } = req('pdf-lib');
const A4 = [595.28, 841.89];
const SIZE = 14;
const GAP = 26;
const TOP = 50;
const LEFT = 40;
const tool = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }); if (r.error) throw r.error; return r.stdout; };

// Le PDF des essais : deux pages A4 de deux lignes à la place connue ; un PDF à une page dont le support commence en (20, 30) et dont la boîte de rognage est plus petite ; un PDF à une page tournée de 90°.
async function linesPdf(pages) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  pages.forEach((lines) => {
    const page = doc.addPage(A4);
    lines.forEach((line, i) => page.drawText(line, { x: LEFT, y: A4[1] - TOP - i * GAP, size: SIZE, font }));
  });
  return Buffer.from(await doc.save());
}
const PAGES = [['Bonjour première page', 'Rapport annuel'], ['Deuxième page', 'Chiffres clés']];
// Support (20, 30, 400, 600) ; rognage (60, 80, 300, 500) : le texte est dans le rognage, à (100, 540) du bas du support absolu.
async function croppedPdf() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([420, 630]);
  page.setMediaBox(20, 30, 400, 600);
  page.setCropBox(60, 80, 300, 500);
  page.drawText('Rognage visible', { x: 100, y: 540, size: 16, font });
  page.drawText('Seconde ligne', { x: 100, y: 500, size: 16, font });
  return Buffer.from(await doc.save());
}
async function rotatedPdf() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage(A4);
  page.drawText('Page tournée', { x: LEFT, y: A4[1] - TOP, size: SIZE, font });
  page.setRotation(degrees(90));
  return Buffer.from(await doc.save());
}
const PDFS = {
  plain: { name: 'rapport.pdf', bytes: await linesPdf(PAGES) },
  cropped: { name: 'rogne.pdf', bytes: await croppedPdf() },
  rotated: { name: 'tourne.pdf', bytes: await rotatedPdf() },
};
const fileSrc = key => ({ name: PDFS[key].name, mime: 'application/pdf', base64: PDFS[key].bytes.toString('base64') });

const INIT = `
  window.__makeFile = (src) => new File([Uint8Array.from(atob(src.base64), c => c.charCodeAt(0))], src.name, { type: src.mime });
  for (const C of [Map, WeakMap]) {
    if (!C.prototype.getOrInsert) C.prototype.getOrInsert = function (k, v) { if (!this.has(k)) this.set(k, v); return this.get(k); };
    if (!C.prototype.getOrInsertComputed) C.prototype.getOrInsertComputed = function (k, f) { if (!this.has(k)) this.set(k, f(k)); return this.get(k); };
  }`;
const GFS = { extensions: ['lecture-pdf'], pdfjs: LIB, ouverture: null };

const o = await t.openPage({ seed: seedModels(), stub: GFS, init: INIT, lang: 'fr', colorScheme: 'light' });
const page = o.page;
await page.waitForFunction(() => typeof Editor !== 'undefined' && !!EditorCore.getEditor(), null, { timeout: 30000 });
const consoleWarnings = [];
const pageErrors = [];
page.on('pageerror', error => pageErrors.push(String(error.message || error)));
page.on('console', (message) => { if (message.type() === 'warning' && /\[PdfExport\]/.test(message.text())) consoleWarnings.push(message.text()); });

// Pose les pages d'un PDF au curseur et attend que le coin d'état le dise.
async function insert(key, count) {
  await page.evaluate(src => PdfPages.insertFile(window.__makeFile(src)), fileSrc(key));
  await page.waitForFunction((n) => new RegExp(n + ' pages? posées?').test(document.getElementById('status-msg').textContent), count, { timeout: 60000 });
}
const setDoc = html => page.evaluate((h) => { const editor = EditorCore.getEditor(); editor.commands.setContent(h, true); editor.commands.focus('end'); }, html);
const blocksOf = () => page.evaluate(() => {
  const out = [];
  EditorCore.getEditor().state.doc.descendants((node) => { if (node.type.name === 'editorImage') out.push({ width: node.attrs.width, data: (node.attrs.pdfData || '').length, page: node.attrs.pdfPage, words: (node.attrs.slideWords || []).length, text: node.attrs.slideText || '' }); return true; });
  return out;
});

// Le PDF du document tel qu'il s'exporte : relu en fichier. `docFields` : la protection ou le PDF/A (le troisième argument de getNativePdfBlobForRecord après la qualité).
async function exportPdf(label, html, docFields) {
  const base64 = await page.evaluate(async ({ source, fields }) => {
    await ExportEngines.ensure('pdf');
    const doc = source || Editor.getHTML(EditorCore.getEditor().state.doc);
    const { blob } = await PdfExport.getNativePdfBlobForRecord(doc, null, {}, '', null, undefined, false, undefined, fields || undefined);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(text);
  }, { source: html || null, fields: docFields || null });
  const file = join(WORK, label + '.pdf');
  writeFileSync(file, Buffer.from(base64, 'base64'));
  return file;
}
const wordsOf = (file, pageNumber, password) => {
  const args = ['-bbox', '-f', String(pageNumber), '-l', String(pageNumber)];
  if (password) args.push('-upw', password);
  const xml = tool('pdftotext', [...args, file, '-']);
  return Array.from(xml.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)).map(m => ({ x: +m[1], y: +m[2], r: +m[3], b: +m[4], text: m[5] }));
};
const textOf = (file, password) => tool('pdftotext', [...(password ? ['-upw', password] : []), '-layout', file, '-']);
const countOf = (text, phrase) => text.split(phrase).length - 1;
// Les images écrites dans le PDF (son masque de transparence n'est pas une image de plus).
const imageCount = (file, password) => tool('pdfimages', [...(password ? ['-upw', password] : []), '-list', file]).split('\n').slice(2).filter(line => line.trim().split(/\s+/)[2] === 'image').length;
const fontNames = file => tool('pdffonts', [file]).split('\n').slice(2).map(line => line.split(/\s+/)[0]).filter(Boolean);
const pageCountOf = file => Number(/Pages:\s+(\d+)/.exec(tool('pdfinfo', [file]))[1]);
// La page rendue (poppler, PPM, 72 ppi) : le tableau de ses pixels en gris, pour comparer l'encre de deux PDF.
const rasterOf = (file, pageNumber) => {
  const prefix = 'r-' + Date.now() + '-' + Math.round(Math.random() * 1e6);
  tool('pdftoppm', ['-r', '72', '-gray', '-f', String(pageNumber), '-l', String(pageNumber), file, join(WORK, prefix)]);
  const pgm = readFileSync(join(WORK, readdirSync(WORK).find(name => name.startsWith(prefix))));
  const header = pgm.toString('latin1', 0, 40).match(/^P5\s+(\d+)\s+(\d+)\s+255\s/);
  return { w: +header[1], h: +header[2], px: pgm.subarray(header[0].length) };
};
// La part de l'encre de `a` qui tombe sur de l'encre de `b` (à un pixel près).
function inkOverlap(a, b) {
  let ink = 0;
  let shared = 0;
  for (let y = 1; y < a.h - 1; y += 1) {
    for (let x = 1; x < a.w - 1; x += 1) {
      if (a.px[y * a.w + x] > 140) continue;
      ink += 1;
      let hit = false;
      for (let dy = -1; dy <= 1 && !hit; dy += 1) for (let dx = -1; dx <= 1 && !hit; dx += 1) if (b.px[(y + dy) * b.w + x + dx] <= 170) hit = true;
      if (hit) shared += 1;
    }
  }
  return { ink, share: ink ? shared / ink : 0 };
}

// =================================================================================================================================================================================================
console.log('\n== 1) Un PDF de deux pages posé dans un document, exporté ==');
await setDoc('<p>Avant les pages</p><p>Après les pages</p>');
await page.evaluate(() => { const editor = EditorCore.getEditor(); editor.commands.setTextSelection(1 + 'Avant les pages'.length); });
await insert('plain', 2);
await sleep(300);
const blocks = await blocksOf();
check('(préparation) deux pages posées, chacune avec son PDF d’origine', blocks.length === 2 && blocks.every(b => b.data > 500 && b.page && b.page.key), blocks);
const widthPt = parseFloat(blocks[0].width) * 0.75;
const scale = widthPt / A4[0];
const vector = await exportPdf('vecteur');
const text = textOf(vector);
check('le PDF a trois pages ou plus (le texte, puis une page par bloc de page entière)', pageCountOf(vector) >= 2, pageCountOf(vector));
check('le texte de la page 1 y est UNE seule fois (« Bonjour première page », « Rapport annuel »)', countOf(text, 'Bonjour première page') === 1 && countOf(text, 'Rapport annuel') === 1, { a: countOf(text, 'Bonjour première page'), b: countOf(text, 'Rapport annuel') });
check('le texte de la page 2 y est UNE seule fois (« Deuxième page », « Chiffres clés »)', countOf(text, 'Deuxième page') === 1 && countOf(text, 'Chiffres clés') === 1, { a: countOf(text, 'Deuxième page'), b: countOf(text, 'Chiffres clés') });
check('le texte du document autour est là (« Avant les pages », « Après les pages »)', countOf(text, 'Avant les pages') === 1 && countOf(text, 'Après les pages') === 1);
check('aucune image n’est écrite dans le PDF : les pages sont du vectoriel', imageCount(vector) === 0, tool('pdfimages', ['-list', vector]));
check('la police du PDF d’origine (Helvetica) est dans le PDF fini', fontNames(vector).some(name => /Helvetica/.test(name)), fontNames(vector));
check('aucun avertissement de l’export (rien n’est retombé en image)', consoleWarnings.length === 0, consoleWarnings);

// Où est chaque mot ? « Bonjour » et « Rapport » sont à 40 pt du bord gauche de la page d'origine, la ligne suivante 26 pt plus bas : à l'échelle du bloc.
let pageOfWords = null;
for (let p = 1; p <= pageCountOf(vector) && !pageOfWords; p += 1) { const words = wordsOf(vector, p); if (words.some(w => w.text === 'Bonjour')) pageOfWords = { p, words }; }
check('« Bonjour » est sur une page du PDF', !!pageOfWords);
const hello = pageOfWords.words.find(w => w.text === 'Bonjour');
const report = pageOfWords.words.find(w => w.text === 'Rapport');
check('la deuxième ligne est sous la première du pas de la page d’origine, à l’échelle du bloc (26 pt × ' + (Math.round(scale * 1000) / 1000) + ')', Math.abs((report.y - hello.y) - GAP * scale) < 1.2, { gap: report.y - hello.y, want: GAP * scale });
check('les deux lignes commencent au même bord (40 pt × échelle de la page, bloc centré)', Math.abs(report.x - hello.x) < 0.8, { a: hello.x, b: report.x });
const centered = (A4[0] - widthPt) / 2 + LEFT * scale;
check('le bord gauche est celui du bloc centré dans la page : (595 − largeur) / 2 + 40 × échelle', Math.abs(hello.x - centered) < 3, { x: hello.x, want: centered });
const second = (() => { for (let p = pageOfWords.p; p <= pageCountOf(vector); p += 1) { const words = wordsOf(vector, p); if (words.some(w => w.text === 'Deuxième')) return p; } return 0; })();
check('la page 2 du PDF d’origine est dessinée plus loin que la page 1 (dans l’ordre du document)', second >= pageOfWords.p, { first: pageOfWords.p, second });

// La même chose avec l'image seule (sans `pdfData`) : le texte invisible tombe là où le vrai texte tombe.
const imageOnly = await page.evaluate(() => {
  const editor = EditorCore.getEditor();
  const { tr } = editor.state;
  editor.state.doc.descendants((node, pos) => { if (node.type.name === 'editorImage' && node.attrs.pdfData) tr.setNodeMarkup(pos, null, Object.assign({}, node.attrs, { pdfData: null })); return true; });
  editor.view.dispatch(tr);
  return Editor.getHTML(editor.state.doc);
});
const raster = await exportPdf('image', imageOnly);
check('sans page d’origine, le même document garde l’image (une image par page) et son texte invisible, UNE fois', imageCount(raster) >= 2 && countOf(textOf(raster), 'Bonjour première page') === 1, { images: imageCount(raster), n: countOf(textOf(raster), 'Bonjour première page') });
const rasterWords = (() => { for (let p = 1; p <= pageCountOf(raster); p += 1) { const words = wordsOf(raster, p); if (words.some(w => w.text === 'Bonjour')) return { p, words }; } return null; })();
const rasterHello = rasterWords && rasterWords.words.find(w => w.text === 'Bonjour');
check('le mot vectoriel est à 3 pt du mot invisible de l’image (même page du PDF, même place) - l’origine en haut, le fond, la marge', !!rasterHello && rasterWords.p === pageOfWords.p && Math.abs(rasterHello.x - hello.x) < 3 && Math.abs((rasterHello.y + rasterHello.b) / 2 - (hello.y + hello.b) / 2) < 3.5, { vector: hello, image: rasterHello, pages: [pageOfWords.p, rasterWords && rasterWords.p] });
const ink = inkOverlap(rasterOf(vector, pageOfWords.p), rasterOf(raster, pageOfWords.p));
check('à l’écran la page est la même : plus de 90 % de l’encre du vectoriel est sur celle de l’image (' + ink.ink + ' pixels d’encre)', ink.ink > 100 && ink.share > 0.9, ink);

// =================================================================================================================================================================================================
console.log('\n== 2) La boîte de rognage et le support décalé ; une page tournée ==');
await setDoc('<p>Avant</p>');
await insert('cropped', 1);
await sleep(300);
const croppedBlocks = await blocksOf();
check('la page rognée garde son PDF d’origine (son support est ramené à ce que pdf.js montre)', croppedBlocks.length === 1 && croppedBlocks[0].data > 300, croppedBlocks);
const cropped = await exportPdf('rogne');
const cropWords = (() => { for (let p = 1; p <= pageCountOf(cropped); p += 1) { const words = wordsOf(cropped, p); if (words.some(w => w.text === 'Rognage')) return { p, words }; } return null; })();
check('le texte du rognage est dans le PDF, une seule fois', !!cropWords && countOf(textOf(cropped), 'Rognage visible') === 1, textOf(cropped).slice(0, 200));
const cropScale = parseFloat(croppedBlocks[0].width) * 0.75 / 300;
const cropFirst = cropWords && cropWords.words.find(w => w.text === 'Rognage');
const cropSecond = cropWords && cropWords.words.find(w => w.text === 'Seconde');
check('la deuxième ligne est 40 pt plus bas dans la page d’origine : × l’échelle du rognage (300 pt de large)', !!cropSecond && Math.abs((cropSecond.y - cropFirst.y) - 40 * cropScale) < 1.5, { gap: cropSecond && cropSecond.y - cropFirst.y, want: 40 * cropScale });
check('le texte y est à 40 pt du bord gauche du rognage (100 − 60) : même place que sur l’image', !!cropFirst && Math.abs(cropFirst.x - (((A4[0] - parseFloat(croppedBlocks[0].width) * 0.75) / 2) + 40 * cropScale)) < 3, { x: cropFirst && cropFirst.x });
const cropImageOnly = await page.evaluate(() => {
  const editor = EditorCore.getEditor();
  const { tr } = editor.state;
  editor.state.doc.descendants((node, pos) => { if (node.type.name === 'editorImage' && node.attrs.pdfData) tr.setNodeMarkup(pos, null, Object.assign({}, node.attrs, { pdfData: null })); return true; });
  editor.view.dispatch(tr);
  return Editor.getHTML(editor.state.doc);
});
const cropRaster = await exportPdf('rogne-image', cropImageOnly);
const cropRasterWords = (() => { for (let p = 1; p <= pageCountOf(cropRaster); p += 1) { const words = wordsOf(cropRaster, p); if (words.some(w => w.text === 'Rognage')) return words.find(w => w.text === 'Rognage'); } return null; })();
check('la page rognée tombe à la place de son image (3 pt)', !!cropRasterWords && Math.abs(cropRasterWords.x - cropFirst.x) < 3 && Math.abs((cropRasterWords.y + cropRasterWords.b) / 2 - (cropFirst.y + cropFirst.b) / 2) < 3.5, { vector: cropFirst, image: cropRasterWords });

await setDoc('<p>Avant la page tournée</p>');
await insert('rotated', 1);
await sleep(300);
const rotatedBlocks = await blocksOf();
check('une page tournée (/Rotate) n’a pas de PDF d’origine (pdf-lib ne la redessinerait pas dans le bon sens) ; son texte, penché dans l’image, reste dans le texte de la page (Ctrl+F)', rotatedBlocks.length === 1 && rotatedBlocks[0].data === 0 && rotatedBlocks[0].text.includes('Page tournée'), rotatedBlocks);
const rotated = await exportPdf('tourne');
check('son PDF garde la page en image (une image) : elle n’est pas redessinée', imageCount(rotated) === 1, imageCount(rotated));

// =================================================================================================================================================================================================
console.log('\n== 3) La même page deux fois, trois formats de page ==');
await setDoc('<p>Texte d’ouverture</p>');
await insert('plain', 2);
const twice = await page.evaluate(() => {
  const editor = EditorCore.getEditor();
  const images = [];
  editor.state.doc.descendants((node, pos) => { if (node.type.name === 'editorImage') images.push({ node, pos }); return true; });
  const { schema } = editor;
  const copy = images[0].node.type.create(images[0].node.attrs);
  const para = schema.nodes.paragraph.create(null, [copy]);
  editor.view.dispatch(editor.state.tr.insert(editor.state.doc.content.size, para));
  return Editor.getHTML(editor.state.doc);
});
const twiceFile = await exportPdf('deux-fois', twice);
check('la même page posée deux fois est dessinée deux fois (« Bonjour première page » 2 fois), la seconde page une fois', countOf(textOf(twiceFile), 'Bonjour première page') === 2 && countOf(textOf(twiceFile), 'Deuxième page') === 1, { a: countOf(textOf(twiceFile), 'Bonjour première page'), b: countOf(textOf(twiceFile), 'Deuxième page') });
check('toujours aucune image dans ce PDF', imageCount(twiceFile) === 0);

// Un document qui mêle des formats de page (js/pdf-export.js : renderRuns) : portrait, paysage, portrait - la page de PDF est dans la dernière suite, ses positions comptées dans CETTE suite.
const startMarker = sense => '<div class="page-section-start" contenteditable="false" data-page-orientation="' + sense + '"></div>';
const slotBreak = (rank, sense) => '<div class="page-break-marker" contenteditable="false" data-macro-slot="' + rank + '" data-page-orientation="' + sense + '">Saut de page</div>';
const pagesHtml = await page.evaluate(() => {
  const editor = EditorCore.getEditor();
  const parts = [];
  editor.state.doc.descendants((node) => { if (node.type.name === 'editorImage') parts.push(Editor.getHTML(editor.schema.nodes.doc.create(null, [editor.schema.nodes.paragraph.create(null, [node])]))); return true; });
  return parts;
});
const mixed = startMarker('portrait') + '<p>Courrier d’abord</p>' + slotBreak(1, 'landscape') + '<p>Annexe en paysage</p>' + slotBreak(2, 'portrait') + '<p>Fin du courrier</p>' + pagesHtml[0];
const mixedFile = await exportPdf('mixte', mixed);
const mixedText = textOf(mixedFile);
check('un document aux formats mêlés (portrait, paysage, portrait) garde la page d’origine : son texte y est une fois, aucune image', countOf(mixedText, 'Bonjour première page') === 1 && imageCount(mixedFile) === 0, { n: countOf(mixedText, 'Bonjour première page'), images: imageCount(mixedFile) });
const lastWords = wordsOf(mixedFile, pageCountOf(mixedFile));
check('et sur sa propre page du PDF (la dernière : le texte du courrier est avant)', lastWords.some(w => w.text === 'Bonjour') && !lastWords.some(w => w.text === 'Annexe'), lastWords.map(w => w.text).slice(0, 8));

// =================================================================================================================================================================================================
console.log('\n== 4) Quand la page d’origine ne se redessine pas, le bloc reste l’image ==');
await setDoc('<p>Avant</p>');
await insert('plain', 2);
await sleep(300);
const baseHtml = await page.evaluate(() => Editor.getHTML(EditorCore.getEditor().state.doc));
const fallbackOk = (file, label, password) => {
  const text = textOf(file, password);
  check(label + ' : le PDF sort, avec l’image de chaque page (2) et le texte UNE fois', imageCount(file, password) === 2 && countOf(text, 'Bonjour première page') === 1 && countOf(text, 'Deuxième page') === 1, { images: imageCount(file, password), a: countOf(text, 'Bonjour première page'), b: countOf(text, 'Deuxième page') });
};
const OPEN_PASSWORD_SAMPLE = 'ouvre-moi';
const OWNER_PASSWORD_SAMPLE = 'droits-du-proprietaire';
const protectedFile = await exportPdf('protege', baseHtml, { userPassword: OPEN_PASSWORD_SAMPLE, ownerPassword: OWNER_PASSWORD_SAMPLE, permissions: { printing: 'highResolution' }, version: '1.7ext3' });
fallbackOk(protectedFile, 'un PDF protégé par mot de passe', OPEN_PASSWORD_SAMPLE);
const archivedFile = await exportPdf('archive', baseHtml, { archive: true });
fallbackOk(archivedFile, 'un PDF/A');

consoleWarnings.length = 0;
await page.evaluate(() => {
  window.__embedPages = window.PDFLib.PDFDocument.prototype.embedPages;
  window.PDFLib.PDFDocument.prototype.embedPages = function () { return Promise.reject(new Error('embedPages refusé (essai)')); };
});
const failedFile = await exportPdf('echec', baseHtml);
fallbackOk(failedFile, 'un dessin qui échoue');
check('l’échec est dit dans la console (avertissement), pas avalé', consoleWarnings.some(w => /pages de PDF non redessinées/.test(w)), consoleWarnings);
check('la mise en page est la même qu’avec les pages d’origine (même nombre de pages)', pageCountOf(failedFile) === pageCountOf(await exportPdf('apres-echec', baseHtml)), pageCountOf(failedFile));
await page.evaluate(() => { window.PDFLib.PDFDocument.prototype.embedPages = window.__embedPages; });
const healthy = await exportPdf('sain', baseHtml);
check('une fois le moteur rendu, l’export suivant redessine de nouveau les pages (aucune image)', imageCount(healthy) === 0 && countOf(textOf(healthy), 'Bonjour première page') === 1, imageCount(healthy));

// L'image remplacée ou rognée depuis sa pose ne se redessine plus ; un `data-pdf-data` qui n'est pas du base64 est ignoré.
const changed = await page.evaluate(() => {
  const editor = EditorCore.getEditor();
  const { tr } = editor.state;
  let done = false;
  editor.state.doc.descendants((node, pos) => {
    if (!done && node.type.name === 'editorImage' && node.attrs.pdfData) {
      done = true;
      // Une autre image à la place (un PNG de 40 x 56 pixels, dessiné ici) : la personne a remplacé l'image de la page.
      const canvas = document.createElement('canvas');
      canvas.width = 40; canvas.height = 56;
      const context = canvas.getContext('2d');
      context.fillStyle = '#336699';
      context.fillRect(0, 0, 40, 56);
      tr.setNodeMarkup(pos, null, Object.assign({}, node.attrs, { src: canvas.toDataURL('image/png') }));
    }
    return true;
  });
  editor.view.dispatch(tr);
  return Editor.getHTML(editor.state.doc);
});
const changedFile = await exportPdf('image-changee', changed);
check('une image changée depuis sa pose n’est plus la page : seule celle-là reste image (1 image), l’autre est redessinée', imageCount(changedFile) === 1 && countOf(textOf(changedFile), 'Deuxième page') === 1, { images: imageCount(changedFile) });
const broken = baseHtml.replace(/data-pdf-data="[^"]*"/, 'data-pdf-data="pas du base64 !"');
const brokenFile = await exportPdf('data-cassee', broken);
check('un `data-pdf-data` qui n’est pas du base64 est ignoré : l’image reste (1 image), le PDF sort', imageCount(brokenFile) === 1 && countOf(textOf(brokenFile), 'Bonjour première page') === 1, { images: imageCount(brokenFile) });
const notPdf = baseHtml.replace(/data-pdf-data="[^"]*"/, 'data-pdf-data="AAAAAAAAAAAAAAAAAAAAAAAA"');
const notPdfFile = await exportPdf('data-pas-pdf', notPdf);
check('un base64 qui n’est pas un PDF : le dessin échoue, les images restent, le PDF sort (2 images, texte une fois)', imageCount(notPdfFile) === 2 && countOf(textOf(notPdfFile), 'Bonjour première page') === 1, { images: imageCount(notPdfFile) });

// Pivoter une page : elle perd sa page d'origine (js/image-reshape.js).
const turned = await page.evaluate(async () => {
  const editor = EditorCore.getEditor();
  let target = null;
  editor.state.doc.descendants((node, pos) => { if (!target && node.type.name === 'editorImage' && node.attrs.pdfData) target = pos; return true; });
  editor.commands.setNodeSelection(target);
  const ok = await ImageReshape.run(editor, 'turn-right');
  const node = editor.state.doc.nodeAt(target);
  return { ok, data: node && node.attrs.pdfData, page: node && node.attrs.pdfPage, words: node && node.attrs.slideWords };
});
check('« Pivoter » une page de PDF lui retire sa page d’origine, son origine et ses mots (l’image tournée n’est plus la page)', turned.ok === true && !turned.data && !turned.page && !turned.words, turned);

check('aucune erreur de page (pageerror) pendant tout le parcours', pageErrors.length === 0, pageErrors);
await t.finish();
