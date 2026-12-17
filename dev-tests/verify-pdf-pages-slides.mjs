#!/usr/bin/env node
// UN PDF DANS UNE PRÉSENTATION : UNE DIAPOSITIVE PAR PAGE (17/12, lot 1 : « ajouter un PDF dans un doc ou Slides+ comme j'ajouterais une slide »).
// Dans une présentation (extension « diapositives » de GFS, l'app dans le cadre isolé de GFS comme pour de vrai), les pages d'un PDF ne se posent pas dans le texte d'une diapositive : js/pdf-pages.js (`insertSlides`) en fait
// UNE DIAPOSITIVE PAR PAGE, derrière celle du curseur (à sa place quand elle est vide), chacune une image de la page à la hauteur de la diapositive, avec son vrai texte (Ctrl+F) et sa page d'origine.
//  1) la ligne « Pages d'un PDF… » du menu « Lien et blocs de contenu » reste ACTIVE dans une présentation (elle ne l'est plus grisée comme « Diapositive d'une présentation… ») ; le PDF choisi pose deux diapositives de plus, derrière
//     la diapositive du curseur, la présentation d'avant intacte ; le coin d'état dit « 2 diapositives posées dans la présentation » ; la bande a deux miniatures de plus ; la diapositive d'un PDF a UNE image (sa page, `pdfPage`) ;
//     un seul Ctrl+Z les retire toutes les deux ;
//  2) dans une diapositive vide, la première page prend sa place : le nombre de diapositives est celui du PDF ;
//  3) un .pdf déposé sur la présentation pose les mêmes diapositives ;
//  4) le PDF de la présentation a une page par diapositive, la page d'origine redessinée en vectoriel (le texte du PDF y est UNE fois, aucune image) ;
//  5) dans un document, la même ligne pose toujours les pages dans le texte, sans saut de page.
// Lancé par run-headless.mjs (groupe Node "pdfPagesSlides", cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-pdf-pages-slides.mjs
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { start, seedModels, pdfjsLibrary, ROOT } from './gfs-page.mjs';

const t = await start({ name: 'verify-pdf-pages-slides', port: Number(process.env.PDF_PAGES_SLIDES_PORT || 9116) });
const { check } = t;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const WORK = mkdtempSync(join(tmpdir(), 'pdf-pages-slides-'));
const LIB = pdfjsLibrary();
if (!LIB) {
  check('le fichier « pdfjs » du miroir hors-ligne est là (bash dev-tests/offline-deps.sh)', false);
  await t.finish();
}

const req = createRequire(join(ROOT, 'dev-tests', '.offline-cache', 'x.js'));
const { PDFDocument, StandardFonts } = req('pdf-lib');
const A4 = [595.28, 841.89];
const PAGES = [['Bonjour première page', 'Rapport annuel'], ['Deuxième page', 'Chiffres clés']];
async function linesPdf() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  PAGES.forEach((lines) => {
    const page = doc.addPage(A4);
    lines.forEach((line, i) => page.drawText(line, { x: 40, y: A4[1] - 50 - i * 26, size: 14, font }));
  });
  return Buffer.from(await doc.save());
}
const BYTES = await linesPdf();
const SRC = { name: 'rapport.pdf', mime: 'application/pdf', base64: BYTES.toString('base64') };

const BR = '<div class="page-break-marker" contenteditable="false">Saut de page</div>';
const DECK = ['<h2>Un titre</h2><p>Premier texte</p>', '<h2>Deux titre</h2><p>Deuxième texte</p>'].join(BR);
const SEED = seedModels() + `
  add(7, 'Présentation', '${DECK}', false, 'presentation');
  add(8, 'Présentation vide', '<p></p>', false, 'presentation');
  stub.state.nextRowId.Publipostage_Modeles = 20;
`;
const ACTIVE = ['diapositives', 'lecture-pdf'];

const tabOf = () => t.openPage({ hosted: true, framed: true, stub: { extensions: ACTIVE, pdfjs: LIB }, seed: SEED, lang: 'fr', colorScheme: 'light' });
async function open(tab, id, slides) {
  await Promise.race([
    tab.page.evaluate(n => window.__gfsStub.ouvrir({ fichier: { id: String(n), type: 'modele' }, type: '', dossier: '', raison: 'explorateur' }), id),
    sleep(20000),
  ]);
  await tab.app.waitForFunction(([n, count]) => {
    const strip = document.querySelector('.pp-slide-strip');
    return String(Templates.getCurrentId()) === String(n) && !!strip && !strip.hidden && document.querySelectorAll('.pp-slide-item').length === count;
  }, [id, slides], { timeout: 15000 }).catch(() => {});
  await sleep(1200);
}
const look = app => app.evaluate(() => {
  const editor = EditorCore.getEditor();
  const slides = SlideProps.slidesOf(editor.state.doc).map((slide) => {
    const images = [];
    editor.state.doc.nodesBetween(slide.start, slide.end, (node) => { if (node.type.name === 'editorImage') images.push({ page: node.attrs.pdfPage, data: (node.attrs.pdfData || '').length, width: node.attrs.width }); return true; });
    return { text: editor.state.doc.textBetween(slide.start, slide.end, ' '), images };
  });
  const row = document.getElementById('v2-btn-pdf-pages');
  return {
    slides, items: document.querySelectorAll('.pp-slide-item').length, status: document.getElementById('status-msg').textContent, statusClass: document.getElementById('status-msg').className,
    row: row ? { disabled: row.getAttribute('aria-disabled'), cls: row.className } : null, html: editor.getHTML(),
  };
});
const insert = async (app, expected) => {
  await app.evaluate(src => PdfPages.insertFile(new File([Uint8Array.from(atob(src.base64), c => c.charCodeAt(0))], src.name, { type: src.mime })), SRC);
  // Le coin d'état est lu au moment où il dit le geste : l'enregistrement automatique l'écrase quelques instants plus tard.
  const handle = await app.waitForFunction((n) => {
    const node = document.getElementById('status-msg');
    return new RegExp(n + ' (diapositives? posées?|pages? posées?)').test(node.textContent) ? { text: node.textContent, cls: node.className } : null;
  }, expected, { timeout: 60000 });
  await sleep(600);
  return handle.jsonValue();
};
const tool = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 });

// =================================================================================================================================================================================================
console.log('\n== 1) Deux pages de PDF dans une présentation de deux diapositives ==');
{
  const A = await tabOf();
  const { app } = A;
  await app.waitForFunction(() => typeof Editor !== 'undefined' && !!EditorCore.getEditor(), null, { timeout: 30000 });
  await open(A, 7, 2);
  const before = await look(app);
  check('(préparation) la présentation a deux diapositives, la ligne « Pages d’un PDF… » n’est pas grisée', before.slides.length === 2 && before.items === 2 && before.row && before.row.disabled !== 'true', { slides: before.slides.length, items: before.items, row: before.row });
  await app.evaluate(() => { const editor = EditorCore.getEditor(); editor.commands.setTextSelection(3); });
  const said = await insert(A.app, 2);
  const v = await look(app);
  check('le coin d’état dit « 2 diapositives posées dans la présentation, une par page »', said.text === 'PDF « rapport.pdf » : 2 diapositives posées dans la présentation, une par page.' && said.cls === '', said);
  check('la présentation a quatre diapositives, la bande quatre miniatures', v.slides.length === 4 && v.items === 4, { slides: v.slides.length, items: v.items });
  check('les deux nouvelles sont DERRIÈRE la diapositive du curseur (la première) : « Un titre », puis les deux pages, puis « Deux titre »', /Un titre/.test(v.slides[0].text) && v.slides[1].images.length === 1 && v.slides[2].images.length === 1 && /Deux titre/.test(v.slides[3].text), v.slides.map(s => [s.text.slice(0, 20), s.images.length]));
  check('chaque diapositive d’un PDF a UNE image : sa page (1 puis 2 sur 2, nom du fichier), avec sa page d’origine', v.slides[1].images[0].page.n === 1 && v.slides[2].images[0].page.n === 2 && v.slides[1].images[0].page.of === 2 && v.slides[1].images[0].page.name === 'rapport.pdf' && v.slides[1].images[0].data > 500 && v.slides[2].images[0].data > 500, v.slides.slice(1, 3).map(s => s.images));
  check('la présentation d’avant est intacte (ses deux textes)', /Premier texte/.test(v.slides[0].text) && /Deuxième texte/.test(v.slides[3].text), v.slides.map(s => s.text.slice(0, 40)));
  await app.evaluate(() => EditorCore.getEditor().commands.focus());
  await A.page.keyboard.press('Control+z');
  await sleep(700);
  const undone = await look(app);
  check('un seul Ctrl+Z retire les deux diapositives', undone.slides.length === 2 && undone.items === 2, { slides: undone.slides.length, items: undone.items });
  await A.page.context().close();
}

console.log('\n== 2) Dans une diapositive vide, la première page prend sa place ; le dépôt du .pdf ==');
{
  const A = await tabOf();
  const { app } = A;
  await app.waitForFunction(() => typeof Editor !== 'undefined' && !!EditorCore.getEditor(), null, { timeout: 30000 });
  await open(A, 8, 1);
  const before = await look(app);
  check('(préparation) la présentation n’a qu’une diapositive, vide', before.slides.length === 1 && before.slides[0].text.trim() === '' && before.slides[0].images.length === 0, before.slides);
  await app.evaluate((src) => {
    const dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(src.base64), c => c.charCodeAt(0))], src.name, { type: src.mime }));
    document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, SRC);
  await app.waitForFunction(() => /2 diapositives posées/.test(document.getElementById('status-msg').textContent), null, { timeout: 60000 }).catch(() => {});
  await sleep(600);
  const v = await look(app);
  check('un .pdf déposé sur la présentation pose deux diapositives à la place de la vide : 2 diapositives, la première de la page 1', v.slides.length === 2 && v.items === 2 && v.slides[0].images.length === 1 && v.slides[0].images[0].page.n === 1 && v.slides[1].images[0].page.n === 2, { slides: v.slides.map(s => s.images.map(i => i.page && i.page.n)), items: v.items, status: v.status });

  // 4) Le PDF de la présentation : une page par diapositive, la page d'origine en vectoriel.
  const base64 = await app.evaluate(async () => {
    await ExportEngines.ensure('pdf');
    const html = SlidesEntry.outputHtml('presentation', Editor.getHTML(EditorCore.getEditor().state.doc));
    const { blob } = await PdfExport.getNativePdfBlobForRecord(html, null, {}, '', null, undefined, false, undefined, undefined, true);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(text);
  });
  const file = join(WORK, 'presentation.pdf');
  writeFileSync(file, Buffer.from(base64, 'base64'));
  const pages = Number(/Pages:\s+(\d+)/.exec(tool('pdfinfo', [file]))[1]);
  const page1 = tool('pdftotext', ['-f', '1', '-l', '1', '-layout', file, '-']);
  const page2 = tool('pdftotext', ['-f', '2', '-l', '2', '-layout', file, '-']);
  const images = tool('pdfimages', ['-list', file]).split('\n').slice(2).filter(line => line.trim().split(/\s+/)[2] === 'image').length;
  check('le PDF de la présentation a une page par diapositive (2) ; le texte de la page 1 du PDF sur la page 1, celui de la page 2 sur la page 2', pages === 2 && /Bonjour première page/.test(page1) && /Deuxième page/.test(page2) && !/Deuxième page/.test(page1), { pages, page1: page1.trim().slice(0, 60), page2: page2.trim().slice(0, 60) });
  check('les pages d’origine y sont redessinées en vectoriel : le texte une fois chacun, aucune image', (page1.match(/Rapport annuel/g) || []).length === 1 && (page2.match(/Chiffres clés/g) || []).length === 1 && images === 0, { images });
  await A.page.context().close();
}

console.log('\n== 3) Dans un document, la même ligne pose toujours les pages dans le texte ==');
{
  const A = await tabOf();
  const { app } = A;
  await app.waitForFunction(() => typeof Editor !== 'undefined' && !!EditorCore.getEditor(), null, { timeout: 30000 });
  await open(A, 2, 0).catch(() => {});
  await sleep(800);
  const said = await insert(app, 2);
  const v = await app.evaluate(() => {
    const editor = EditorCore.getEditor();
    let images = 0;
    let breaks = 0;
    editor.state.doc.descendants((node) => { if (node.type.name === 'editorImage' && node.attrs.pdfPage) images += 1; if (node.type.name === 'pageBreak') breaks += 1; return true; });
    return { images, breaks };
  });
  check('dans un document : deux pages posées dans le texte, sans saut de page, « pages posées » (pas « diapositives »)', v.images === 2 && v.breaks === 0 && /2 pages posées dans le document/.test(said.text), { v, said });
  await A.page.context().close();
}

await t.finish();
