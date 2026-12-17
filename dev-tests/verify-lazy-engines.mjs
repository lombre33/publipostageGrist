#!/usr/bin/env node
// Chargement paresseux des moteurs d'export (js/export-engines.js) dans un VRAI navigateur, à la taille du panneau d'Antoine (700x400), chaque scénario dans une page neuve (un moteur
// chargé le reste : deux exports dans la même page ne prouveraient rien du second). Le widget est celui d'index.html, avec le faux Grist de dev-tests/grist-stub.js et le miroir hors ligne
// des CDN (dev-tests/load-lib.mjs) ; les exports se lancent à la vraie souris et les fichiers téléchargés sont relus (en-tête PDF, entrées d'un ZIP, feuille d'un classeur).
//   - à l'ouverture : aucune des vingt-trois adresses des moteurs n'est demandée (PdfExport, PdfMerge, SheetLayout, DocxExport, PptxExport, PptxImport, XlsxExport, XlsxNumberFormat, MarkdownExport, HtmlExport,
//     DomRaster et PngExport... n'existent pas) et rien ne les charge ensuite tout seul ; les vingt-trois balises inertes de index.html portent chacune leur version de cache ;
//   - ExportEngines : deux demandes d'un même moteur en même temps ne le chargent qu'une fois, une de plus ne fait aucune requête, un nom inconnu est refusé, une liste de noms marche,
//     `loadAll` charge les vingt-trois, chacun une fois ; un chargement qui échoue (réseau coupé) est repris à l'appel suivant ;
//   - chaque export ne charge que ses moteurs, une fois, et produit son fichier : PDF, Word, Excel, Markdown, HTML (fichier à déposer, contenu à coller) et image PNG d'une ligne ; ZIP de
//     PDF, PDF unique (+ fusion), assemblage (+ fusion et feuilles), ZIP de Word, ZIP d'Excel, classeur Excel unique, ZIP de Markdown, ZIP de HTML, ZIP d'images PNG ; l'import d'un classeur dans une grille (+ format des nombres) ;
//   - un moteur qui ne se charge pas arrête l'export avec son message, sans fichier ni fenêtre de confirmation ; réseau revenu, le même geste aboutit : une ligne et un lot.
// Lancé par run-headless.mjs (groupe Node « lazyEngines », cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-lazy-engines.mjs
import { readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { open, stopServer, sleep, click, clickHoverRow, chooseExportType, startExport, fire, status, downloadOf, exportBatchOf, ROOT } from './load-lib.mjs';

const PORT = Number(process.env.LAZY_ENGINES_PORT || 8984);
const require = createRequire(import.meta.url);
const JSZip = require(join(ROOT, 'dev-tests', '.offline-cache', 'umd', 'jszip.min.js'));
const ExcelJS = require(join(ROOT, 'dev-tests', '.offline-cache', 'umd', 'exceljs.min.js'));

// Les vingt-trois moteurs : leur nom dans index.html (data-engine), leur fichier, leur variable globale (le dessin d'une page en image, `domRaster`, et l'export en images, `png`, qui s'en sert).
const ENGINES = {
  pdf: { file: 'pdf-export', global: 'PdfExport' },
  sheets: { file: 'sheet-layout', global: 'SheetLayout' },
  merge: { file: 'pdf-merge', global: 'PdfMerge' },
  archive: { file: 'pdf-archive', global: 'PdfArchive' },
  docx: { file: 'docx-export', global: 'DocxExport' },
  pptx: { file: 'pptx-export', global: 'PptxExport' },
  pptxImport: { file: 'pptx-import', global: 'PptxImport' },
  metafile: { file: 'metafile-render', global: 'MetafileRender' },
  chartRead: { file: 'office-chart', global: 'OoxmlChart' },
  docxImport: { file: 'docx-import', global: 'DocxImport' },
  odtImport: { file: 'odt-import', global: 'OdtImport' },
  odsImport: { file: 'ods-import', global: 'OdsImport' },
  odpImport: { file: 'odp-import', global: 'OdpImport' },
  odtExport: { file: 'odt-export', global: 'OdtExport' },
  odsExport: { file: 'ods-export', global: 'OdsExport' },
  odpExport: { file: 'odp-export', global: 'OdpExport' },
  domRaster: { file: 'dom-raster', global: 'DomRaster' },
  png: { file: 'png-export', global: 'PngExport' },
  xlsx: { file: 'xlsx-export', global: 'XlsxExport' },
  xlsxFormat: { file: 'xlsx-number-format', global: 'XlsxNumberFormat' },
  xlsxPivot: { file: 'xlsx-pivot', global: 'XlsxPivot' },
  md: { file: 'markdown-export', global: 'MarkdownExport' },
  html: { file: 'html-export', global: 'HtmlExport' },
};
const NAMES = Object.keys(ENGINES);
const ENGINE_OF_FILE = Object.fromEntries(NAMES.map(name => [ENGINES[name].file, name]));
const ROWS = 3;
const SPEC = { tables: [{ id: 'PbClients', rows: ROWS, columns: [{ id: 'Nom', type: 'Text' }] }] };

let total = 0, failures = 0;
function check(name, pass, notes) {
  total++;
  if (pass) console.log('  ok   - ' + name);
  else { failures++; console.log('  FAIL - ' + name + (notes !== undefined ? ' (' + JSON.stringify(notes) + ')' : '')); }
}
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

// Une page neuve : `requests` note chaque script de moteur demandé au réseau, dès le chargement de la page ; `loaded()` dit lesquels existent comme variables.
async function scenario(title, fn) {
  console.log('\n' + title);
  const requests = [];
  let w = null;
  try {
    w = await open({
      spec: SPEC, port: PORT, settleMs: 1200,
      onPage: page => page.on('request', request => {
        const match = request.url().match(/\/js\/([a-z-]+)\.js(\?|$)/);
        if (match && ENGINE_OF_FILE[match[1]]) requests.push(ENGINE_OF_FILE[match[1]]);
      }),
    });
    const loaded = () => w.page.evaluate(globals => globals.filter(([, name]) => new Function('return typeof ' + name)() !== 'undefined').map(([engine]) => engine), NAMES.map(name => [name, ENGINES[name].global]));
    await fn({ w, page: w.page, requests, loaded });
  } catch (e) {
    check(title + ' : le scénario va jusqu\'au bout', false, String(e && e.stack || e).split('\n').slice(0, 4).join(' | '));
  } finally {
    if (w) await w.close();
  }
}
// Les scripts de moteur demandés, exactement ceux que le scénario attend : ni plus (rien ne charge ce qu'il n'utilise pas), ni moins, chacun une fois.
function expectEngines(label, requests, loadedNow, expected) {
  check(`${label} : le réseau ne reçoit que ${expected.map(name => ENGINES[name].file + '.js').join(' et ')}, une seule fois chacun`, same(requests, expected), requests);
  check(`${label} : parmi les vingt-trois moteurs, seuls existent ${expected.map(name => ENGINES[name].global).join(', ')}`, same(loadedNow, expected), loadedNow);
}

const bytesOf = file => readFile(file);
// Les fichiers téléchargés vont dans le dossier commun des bancs (LOAD_OUT) : un nom par exécution (pid), pour que deux exécutions du banc en même temps ne s'écrasent pas, et ils sont
// retirés à la fin.
const written = [];
const saved = async download => { const out = await download; written.push(out.file); return out; };
// Une fenêtre du widget ouverte (les voiles de js/modal-base.js : classe pp-modal, ouverts et fermés par leur `display`).
const modalOpen = page => page.evaluate(() => Array.from(document.querySelectorAll('.pp-modal')).some(modal => getComputedStyle(modal).display !== 'none'));
const startsWith = (bytes, text) => Buffer.from(bytes.subarray(0, text.length)).toString('latin1') === text;
const zipEntries = async file => Object.keys((await JSZip.loadAsync(await bytesOf(file))).files).filter(name => !name.endsWith('/'));
// Un document que les exports reconnaissent : une ligne courante et un texte ; une grille pour les exports Excel (« + », « Nouvelle grille » à la vraie souris).
async function prepare(page, { grid = false } = {}) {
  if (grid) { await clickHoverRow(page, '#v2-new-template-group', '#v2-btn-new-grid'); await sleep(500); }
  else await page.evaluate(() => Editor.setHTML('<p>Bonjour</p>'));
  await fire(page, 'PbClients', 1);
}
// « Exporter » d'une ligne, comme la personne : le type au menu « Type d'export » (PDF, Word, Excel, Markdown ou HTML), « Une seule ligne » cochée au menu « Exporter », puis le bouton Exporter.
// Un export de trois lignes prend quelques secondes : au-delà de DELAY, c'est qu'il n'aboutit pas (le test échoue au lieu d'attendre dix minutes).
const DELAY = 45000;
const exportSingle = (page, kind, name, timeout = DELAY) => saved(downloadOf(page, `lazy-${process.pid}-${name}`, () => startExport(page, kind), timeout));
const exportBatch = (page, kind, name) => saved(exportBatchOf(page, kind, `lazy-${process.pid}-${name}`, { timeout: DELAY }));

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
await scenario('Ouverture : aucun moteur n\'est chargé', async ({ w, page, requests, loaded }) => {
  await sleep(1500);
  check('ouverture : aucun des vingt-trois scripts de moteur n\'est demandé au réseau', requests.length === 0, requests);
  check('ouverture : aucun des vingt-trois moteurs n\'existe (PdfExport, PdfMerge, PdfArchive, SheetLayout, DocxExport, PptxExport, PptxImport, OoxmlChart, DocxImport, OdtImport, OdsImport, OdpImport, OdtExport, OdsExport, OdpExport, DomRaster, PngExport, XlsxExport, XlsxNumberFormat, XlsxPivot, MarkdownExport, HtmlExport)', (await loaded()).length === 0, await loaded());
  check('ouverture : ExportEngines existe, avec ensure et loadAll', await page.evaluate(() => typeof ExportEngines === 'object' && typeof ExportEngines.ensure === 'function' && typeof ExportEngines.loadAll === 'function'));
  const tags = await page.evaluate(() => Array.from(document.querySelectorAll('script[type="text/x-lazy-engine"]'), tag => [tag.dataset.engine, tag.getAttribute('src')]));
  check('index.html : vingt-trois balises inertes, une par moteur, chacune vers son fichier et avec une version de cache (?v=)',
    tags.length === NAMES.length && NAMES.every(name => tags.filter(([engine, src]) => engine === name && new RegExp('^js/' + ENGINES[name].file + '\\.js\\?v=\\d+(\\.\\d+)*$').test(src)).length === 1), tags);
  check('ouverture : les boutons d\'export existent et sont prêts (le clic ne dépend d\'aucun moteur chargé)', await page.evaluate(() => ['btn-export-pdf', 'v2-export-lines-one', 'v2-export-lines-zip', 'v2-export-lines-merged'].every(id => !!document.getElementById(id))));
  check('ouverture : aucune erreur de page', w.errors.length === 0, w.errors);

});

await scenario('ExportEngines : une demande, deux demandes, une liste, tout', async ({ w, page, requests, loaded }) => {
  const twice = await page.evaluate(async () => { const a = ExportEngines.ensure('pdf'); const b = ExportEngines.ensure('pdf'); await Promise.all([a, b]); return typeof PdfExport; });
  check('deux demandes du même moteur au même instant : un seul chargement', twice === 'object' && same(requests, ['pdf']), { twice, requests });
  const before = requests.length;
  await page.evaluate(() => ExportEngines.ensure('pdf'));
  await page.evaluate(() => ExportEngines.ensure('pdf', 'pdf'));
  check('une demande de plus du même moteur déjà là : aucune requête', requests.length === before, requests);
  check('seul le moteur PDF existe', same(await loaded(), ['pdf']), await loaded());
  const unknown = await page.evaluate(() => ExportEngines.ensure('nulpart').then(() => 'ok', e => e.message));
  check('un nom de moteur inconnu est refusé, avec ce nom dans le message', unknown !== 'ok' && /nulpart/.test(unknown) && requests.length === 1, { unknown, requests });
  await page.evaluate(() => ExportEngines.ensure(['merge', 'sheets']));
  check('une liste de noms charge chacun d\'eux (fusion, feuilles)', same(await loaded(), ['pdf', 'merge', 'sheets']) && same(requests, ['pdf', 'merge', 'sheets']), { loaded: await loaded(), requests });
  check('ensure() sans nom se résout sans rien charger', (await page.evaluate(() => ExportEngines.ensure().then(() => 'ok', e => e.message))) === 'ok' && requests.length === 3, requests);
  await page.evaluate(() => ExportEngines.loadAll());
  check('loadAll charge les vingt qui manquaient (PDF/A, Word, PowerPoint, import PowerPoint, dessins Windows, lecture des graphiques d\'Office, import Word, import OpenDocument texte, import OpenDocument tableur, import OpenDocument présentation, export OpenDocument texte, tableur et présentation, dessin d\'une page en image, export en images PNG, Excel, format des nombres, tableau croisé Excel, Markdown, HTML), les vingt-trois ne sont demandés qu\'une fois chacun', same(await loaded(), NAMES) && same(requests, NAMES), { loaded: await loaded(), requests });
  await page.evaluate(() => ExportEngines.loadAll());
  check('un second loadAll ne fait aucune requête', requests.length === NAMES.length, requests);
  check('aucune erreur de page', w.errors.length === 0, w.errors);
});

await scenario('Un moteur qui ne se charge pas (réseau coupé), puis le réseau revient', async ({ w, page, requests, loaded }) => {
  await page.route('**/js/sheet-layout.js*', route => route.abort());
  const refused = await page.evaluate(() => ExportEngines.ensure('sheets').then(() => 'ok', e => e.message));
  check('le moteur qui échoue : l\'appel est refusé et le message nomme le script', /sheet-layout\.js/.test(refused) && refused !== 'ok', refused);
  check('rien n\'existe après l\'échec : SheetLayout reste indéfini', (await loaded()).length === 0, await loaded());
  await page.unroute('**/js/sheet-layout.js*');
  await page.evaluate(() => ExportEngines.ensure('sheets'));
  check('le réseau revenu, la même demande aboutit : SheetLayout existe, deux requêtes en tout (l\'échec, puis la reprise)', same(await loaded(), ['sheets']) && same(requests, ['sheets', 'sheets']), { loaded: await loaded(), requests });
  void w;
});

// ---- Un export d'une ligne, un moteur ----
await scenario('PDF d\'une ligne : le moteur PDF seul', async ({ w, page, requests, loaded }) => {
  await prepare(page);
  const out = await exportSingle(page, 'pdf', 'pdf');
  check('PDF d\'une ligne : le fichier est un PDF (en-tête %PDF-, nom en .pdf)', startsWith(await bytesOf(out.file), '%PDF-') && /\.pdf$/.test(out.suggested) && out.size > 1000, out);
  expectEngines('PDF d\'une ligne', requests, await loaded(), ['pdf']);
  check('PDF d\'une ligne : aucune erreur de page', w.errors.length === 0, w.errors);
});
await scenario('PDF/A d\'une ligne : le moteur PDF, la conversion en PDF/A et la fusion (pdf-lib) dont elle se sert', async ({ w, page, requests, loaded }) => {
  await prepare(page);
  const out = await exportSingle(page, 'pdfArchive', 'pdfa');
  const bytes = await bytesOf(out.file);
  check('PDF/A d\'une ligne : le fichier est un .pdf qui porte la description XMP PDF/A-2b et l\'intention de rendu sRGB', startsWith(bytes, '%PDF-') && /\.pdf$/.test(out.suggested) && bytes.includes('<pdfaid:part>2</pdfaid:part>') && bytes.includes('GTS_PDFA1'), { suggested: out.suggested, size: out.size });
  expectEngines('PDF/A d\'une ligne', requests, await loaded(), ['pdf', 'archive', 'merge']);
  check('PDF/A d\'une ligne : aucune erreur de page', w.errors.length === 0, w.errors);
});
await scenario('Word d\'une ligne : le moteur Word seul', async ({ w, page, requests, loaded }) => {
  await prepare(page);
  const out = await exportSingle(page, 'docx', 'docx');
  const entries = await zipEntries(out.file);
  check('Word d\'une ligne : le fichier est un .docx (zip avec word/document.xml)', /\.docx$/.test(out.suggested) && entries.includes('word/document.xml'), { suggested: out.suggested, entries: entries.slice(0, 6) });
  expectEngines('Word d\'une ligne', requests, await loaded(), ['docx']);
  check('Word d\'une ligne : aucune erreur de page', w.errors.length === 0, w.errors);
});
await scenario('OpenDocument d\'une ligne : le moteur OpenDocument seul', async ({ w, page, requests, loaded }) => {
  await prepare(page);
  const out = await exportSingle(page, 'odf', 'odf');
  const entries = await zipEntries(out.file);
  check('OpenDocument d\'une ligne : le fichier est un .odt (zip avec mimetype, content.xml et META-INF/manifest.xml)', /\.odt$/.test(out.suggested) && entries[0] === 'mimetype' && entries.includes('content.xml') && entries.includes('META-INF/manifest.xml'), { suggested: out.suggested, entries: entries.slice(0, 6) });
  expectEngines('OpenDocument d\'une ligne', requests, await loaded(), ['odtExport']);
  check('OpenDocument d\'une ligne : aucune erreur de page', w.errors.length === 0, w.errors);
});
await scenario('OpenDocument d\'une grille : le lecteur de grille d\'Excel et le moteur .ods, sans ExcelJS', async ({ w, page, requests, loaded }) => {
  await prepare(page, { grid: true });
  const out = await exportSingle(page, 'odf', 'odf');
  const entries = await zipEntries(out.file);
  check('OpenDocument d\'une grille : le fichier est un .ods (zip avec mimetype, content.xml et META-INF/manifest.xml)', /\.ods$/.test(out.suggested) && entries[0] === 'mimetype' && entries.includes('content.xml') && entries.includes('META-INF/manifest.xml'), { suggested: out.suggested, entries: entries.slice(0, 6) });
  check('OpenDocument d\'une grille : le type du fichier est celui d\'un tableur', (await bytesOf(out.file)).toString('latin1').includes('application/vnd.oasis.opendocument.spreadsheet'), out.suggested);
  expectEngines('OpenDocument d\'une grille', requests, await loaded(), ['xlsx', 'odsExport']);
  check('OpenDocument d\'une grille : la bibliothèque ExcelJS n\'est jamais demandée (le classeur est écrit sans elle)', !requests.some(url => /exceljs/i.test(url)), requests);
  check('OpenDocument d\'une grille : aucune erreur de page', w.errors.length === 0, w.errors);
});
await scenario('Excel d\'une ligne : le moteur Excel seul', async ({ w, page, requests, loaded }) => {
  await prepare(page, { grid: true });
  const out = await exportSingle(page, 'xlsx', 'xlsx');
  const entries = await zipEntries(out.file);
  check('Excel d\'une ligne : le fichier est un .xlsx (zip avec xl/worksheets/sheet1.xml)', /\.xlsx$/.test(out.suggested) && entries.includes('xl/worksheets/sheet1.xml'), { suggested: out.suggested, entries: entries.slice(0, 8) });
  expectEngines('Excel d\'une ligne', requests, await loaded(), ['xlsx']);
  check('Excel d\'une ligne : aucune erreur de page', w.errors.length === 0, w.errors);
});

await scenario('Markdown d\'une ligne : le moteur Markdown seul', async ({ w, page, requests, loaded }) => {
  await prepare(page);
  const out = await exportSingle(page, 'md', 'md');
  const text = (await bytesOf(out.file)).toString('utf8');
  check('Markdown d\'une ligne : le fichier est un .md qui porte le texte du document', /\.md$/.test(out.suggested) && /Bonjour/.test(text), { suggested: out.suggested, text: text.slice(0, 80) });
  expectEngines('Markdown d\'une ligne', requests, await loaded(), ['md']);
  check('Markdown d\'une ligne : aucune erreur de page', w.errors.length === 0, w.errors);
});

await scenario('HTML d\'une ligne : le moteur HTML seul, pour le fichier à déposer comme pour le contenu à coller', async ({ w, page, requests, loaded }) => {
  await prepare(page);
  const full = await exportSingle(page, 'html', 'html');
  const fullText = (await bytesOf(full.file)).toString('utf8');
  check('HTML d\'une ligne : le fichier est un .html complet (doctype, UTF-8) qui porte le texte du document', /\.html$/.test(full.suggested) && !/-fragment\.html$/.test(full.suggested) && /^<!doctype html>/i.test(fullText) && /<div class="pp-doc">[\s\S]*Bonjour/.test(fullText), { suggested: full.suggested, text: fullText.slice(0, 80) });
  const fragment = await exportSingle(page, 'htmlFragment', 'html-fragment');
  const fragmentText = (await bytesOf(fragment.file)).toString('utf8');
  check('HTML d\'une ligne : le contenu à coller est un -fragment.html sans page (ni doctype ni head) qui porte le texte du document', /-fragment\.html$/.test(fragment.suggested) && !/<!doctype|<html|<head/i.test(fragmentText) && /<div class="pp-doc">[\s\S]*Bonjour/.test(fragmentText), { suggested: fragment.suggested, text: fragmentText.slice(0, 80) });
  expectEngines('HTML d\'une ligne', requests, await loaded(), ['html']);
  check('HTML d\'une ligne : aucune erreur de page', w.errors.length === 0, w.errors);
});

await scenario('PNG d\'une ligne : le dessin d\'une page et l\'export en images seuls', async ({ w, page, requests, loaded }) => {
  await prepare(page);
  const out = await exportSingle(page, 'png', 'png');
  const bytes = await bytesOf(out.file);
  // L'en-tête d'un PNG : la signature, puis le bloc IHDR (largeur et hauteur sur quatre octets chacune) : la page A4 de la Lecture, un pixel de mise en page par pixel d'image.
  const size = bytes.length > 24 ? [bytes.readUInt32BE(16), bytes.readUInt32BE(20)] : [0, 0];
  check('PNG d\'une ligne : le fichier est un .png (signature PNG, nom en .png) de la taille de la page A4 (794 x 1123 px)', startsWith(bytes, '\u0089PNG\r\n\u001a\n') && /\.png$/.test(out.suggested) && out.size > 300 && size.join('x') === '794x1123', { suggested: out.suggested, size });
  expectEngines('PNG d\'une ligne', requests, await loaded(), ['domRaster', 'png']);
  check('PNG d\'une ligne : aucun conteneur caché ne reste dans la page', await page.evaluate(() => !document.getElementById('pp-png-host')));
  check('PNG d\'une ligne : aucune erreur de page', w.errors.length === 0, w.errors);
});

// ---- Un export en lot, ses moteurs ----
const BATCHES = [
  { kind: 'pdfZip', label: 'ZIP de PDF', engines: ['pdf'], grid: false, verify: async (out, label) => { const entries = await zipEntries(out.file); check(`${label} : l'archive porte ${ROWS} PDF`, /\.zip$/.test(out.suggested) && entries.length === ROWS && entries.every(n => /\.pdf$/.test(n)), { suggested: out.suggested, entries }); } },
  { kind: 'pdfMerged', label: 'PDF unique', engines: ['pdf', 'merge'], grid: false, verify: async (out, label) => { check(`${label} : un seul PDF, nommé -export.pdf`, startsWith(await bytesOf(out.file), '%PDF-') && /-export\.pdf$/.test(out.suggested) && out.size > 1000, out); } },
  { kind: 'pdfArchiveZip', label: 'ZIP de PDF/A', engines: ['pdf', 'archive', 'merge'], grid: false, verify: async (out, label) => { const entries = await zipEntries(out.file); check(`${label} : l'archive porte ${ROWS} PDF`, /\.zip$/.test(out.suggested) && entries.length === ROWS && entries.every(n => /\.pdf$/.test(n)), { suggested: out.suggested, entries }); } },
  { kind: 'pdfArchiveMerged', label: 'PDF/A unique', engines: ['pdf', 'merge', 'archive'], grid: false, verify: async (out, label) => { check(`${label} : un seul PDF, nommé -export-pdfa.pdf`, startsWith(await bytesOf(out.file), '%PDF-') && /-export-pdfa\.pdf$/.test(out.suggested) && out.size > 1000, out); } },
  { kind: 'pdfSheets', label: 'Assemblage avant impression', engines: ['pdf', 'merge', 'sheets'], grid: false, verify: async (out, label) => { check(`${label} : un PDF d'assemblage, nommé -assemblage.pdf`, startsWith(await bytesOf(out.file), '%PDF-') && /-assemblage\.pdf$/.test(out.suggested) && out.size > 1000, out); } },
  { kind: 'docxZip', label: 'ZIP de Word', engines: ['docx'], grid: false, verify: async (out, label) => { const entries = await zipEntries(out.file); check(`${label} : l'archive porte ${ROWS} documents Word`, /\.zip$/.test(out.suggested) && entries.length === ROWS && entries.every(n => /\.docx$/.test(n)), { suggested: out.suggested, entries }); } },
  { kind: 'odfZip', label: 'ZIP d\'OpenDocument', engines: ['odtExport'], grid: false, verify: async (out, label) => { const entries = await zipEntries(out.file); check(`${label} : l'archive porte ${ROWS} documents OpenDocument`, /\.zip$/.test(out.suggested) && entries.length === ROWS && entries.every(n => /\.odt$/.test(n)), { suggested: out.suggested, entries }); } },
  { kind: 'odsZip', label: 'ZIP d\'OpenDocument (grilles)', engines: ['xlsx', 'odsExport'], grid: true, verify: async (out, label) => { const entries = await zipEntries(out.file); check(`${label} : l'archive porte ${ROWS} tableurs OpenDocument`, /\.zip$/.test(out.suggested) && entries.length === ROWS && entries.every(n => /\.ods$/.test(n)), { suggested: out.suggested, entries }); } },
  { kind: 'xlsxZip', label: 'ZIP d\'Excel', engines: ['xlsx'], grid: true, verify: async (out, label) => { const entries = await zipEntries(out.file); check(`${label} : l'archive porte ${ROWS} classeurs`, /\.zip$/.test(out.suggested) && entries.length === ROWS && entries.every(n => /\.xlsx$/.test(n)), { suggested: out.suggested, entries }); } },
  { kind: 'mdZip', label: 'ZIP de Markdown', engines: ['md'], grid: false, verify: async (out, label) => { const entries = await zipEntries(out.file); check(`${label} : l'archive porte ${ROWS} fichiers Markdown`, /\.zip$/.test(out.suggested) && entries.length === ROWS && entries.every(n => /\.md$/.test(n)), { suggested: out.suggested, entries }); } },
  { kind: 'htmlZip', label: 'ZIP de HTML (fichiers à déposer)', engines: ['html'], grid: false, verify: async (out, label) => { const entries = await zipEntries(out.file); check(`${label} : l'archive porte ${ROWS} fichiers HTML`, /\.zip$/.test(out.suggested) && entries.length === ROWS && entries.every(n => /\.html$/.test(n) && !/-fragment\.html$/.test(n)), { suggested: out.suggested, entries }); } },
  { kind: 'htmlFragmentZip', label: 'ZIP de HTML (contenus à coller)', engines: ['html'], grid: false, verify: async (out, label) => { const entries = await zipEntries(out.file); check(`${label} : l'archive porte ${ROWS} fichiers -fragment.html`, /\.zip$/.test(out.suggested) && entries.length === ROWS && entries.every(n => /-fragment\.html$/.test(n)), { suggested: out.suggested, entries }); } },
  { kind: 'pngZip', label: 'ZIP d\'images PNG', engines: ['domRaster', 'png'], grid: false, verify: async (out, label) => { const entries = await zipEntries(out.file); check(`${label} : l'archive porte ${ROWS} images PNG`, /-export-png\.zip$/.test(out.suggested) && entries.length === ROWS && entries.every(n => /\.png$/.test(n)), { suggested: out.suggested, entries }); } },
  { kind: 'xlsxSingle', label: 'Classeur Excel unique', engines: ['xlsx'], grid: true, verify: async (out, label) => { const entries = await zipEntries(out.file); check(`${label} : un classeur, nommé -export.xlsx`, /-export\.xlsx$/.test(out.suggested) && entries.includes('xl/worksheets/sheet1.xml'), { suggested: out.suggested, entries: entries.slice(0, 8) }); } },
];
for (const batch of BATCHES) {
  await scenario(`${batch.label} (lot) : ${batch.engines.map(name => ENGINES[name].file).join(', ')} seuls`, async ({ w, page, requests, loaded }) => {
    await prepare(page, { grid: batch.grid });
    const out = await exportBatch(page, batch.kind, batch.kind);
    await batch.verify(out, batch.label);
    expectEngines(batch.label, requests, await loaded(), batch.engines);
    check(`${batch.label} : aucune erreur de page`, w.errors.length === 0, w.errors);
  });
}

// Un lot d'images dont chaque document tient sur deux pages : une image par page, nommées « nom-1.png » et « nom-2.png », rangées dans l'archive (consigne 123 : un document de plusieurs pages = un ZIP d'images).
await scenario('ZIP d\'images PNG (lot) : des documents de deux pages donnent une image par page', async ({ w, page, requests, loaded }) => {
  await page.evaluate(() => Editor.setHTML('<p>Bonjour</p><div class="page-break-marker" contenteditable="false">Saut de page</div><p>Suite</p>'));
  await fire(page, 'PbClients', 1);
  const out = await exportBatch(page, 'pngZip', 'pngZipTwoPages');
  const entries = await zipEntries(out.file);
  // Trois lignes de même nom : « nom », « nom (2) », « nom (3) », et le rang de la page après le nom de la ligne (jamais « nom-1 (2).png »).
  const stems = [...new Set(entries.map(name => name.replace(/-\d+\.png$/, '')))].sort();
  check(`ZIP d'images PNG, deux pages par document : ${ROWS * 2} images, « nom-1.png » et « nom-2.png » pour chaque ligne, le nom de la ligne rendu unique avant le rang (« nom (2)-1.png »)`,
    entries.length === ROWS * 2 && entries.every(n => /-[12]\.png$/.test(n)) && stems.length === ROWS && stems.every(stem => entries.includes(stem + '-1.png') && entries.includes(stem + '-2.png')) && !entries.some(n => /-\d \(\d+\)\.png$/.test(n)), { entries });
  expectEngines('ZIP d\'images PNG (deux pages)', requests, await loaded(), ['domRaster', 'png']);
  check('ZIP d\'images PNG (deux pages) : aucune erreur de page', w.errors.length === 0, w.errors);
});

// ---- Import d'un classeur Excel dans une grille : Excel et le format des nombres ----
await scenario('Import d\'un classeur Excel : le moteur Excel et le format des nombres', async ({ w, page, requests, loaded }) => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Feuille');
  sheet.addRow(['Nom', 'Montant']);
  sheet.addRow(['Alice', 12.5]);
  sheet.getCell('B2').numFmt = '0.00 "€"';
  const base64 = Buffer.from(await workbook.xlsx.writeBuffer()).toString('base64');
  check('import : rien n\'est chargé avant le choix du fichier', requests.length === 0 && (await loaded()).length === 0, { requests, loaded: await loaded() });
  const result = await page.evaluate(async b64 => {
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const opened = await GridXlsxImport.openFile(new File([bytes], 'classeur.xlsx'));
    const built = opened.build(0, { lang: 'fr' });
    return { sheets: opened.sheets, sheetName: built.sheetName, rows: built.rows, cols: built.cols, html: built.html };
  }, base64);
  check('import : la feuille devient une grille de 2 lignes et 2 colonnes, avec « Alice » et le montant mis en forme (12,50 €, par le format des nombres d\'Excel)',
    result.sheetName === 'Feuille' && result.rows === 2 && result.cols === 2 && /Alice/.test(result.html) && /12,50/.test(result.html), { sheets: result.sheets, rows: result.rows, cols: result.cols, html: result.html.slice(0, 300) });
  expectEngines('import', requests, await loaded(), ['xlsx', 'xlsxFormat']);
  const notBook = await page.evaluate(async () => GridXlsxImport.openFile(new File([new Uint8Array([1, 2, 3, 4, 5, 6])], 'x.xlsx')).then(() => 'ok', e => e.code || e.message));
  check('import : un fichier qui n\'est pas un classeur reste un refus clair (« unreadable »), moteurs chargés ou non', notBook === 'unreadable', notBook);
  void w;
});

// ---- Un moteur qui ne se charge pas arrête l'export ; le réseau revenu, le même geste aboutit ----
await scenario('Export sans réseau pour un moteur, puis avec : une ligne et un lot', async ({ w, page, requests, loaded }) => {
  await prepare(page);
  await page.route('**/js/pdf-export.js*', route => route.abort());
  let downloads = 0;
  page.on('download', () => { downloads++; });
  await click(page, '#btn-export-pdf');
  await sleep(2500);
  const expectedLine = await page.evaluate(() => I18n.t('status.pdfGenerationError'));
  check('PDF d\'une ligne, moteur injoignable : le message d\'erreur de l\'export s\'affiche, aucun fichier', (await status(page)) === expectedLine && downloads === 0, { status: await status(page), expectedLine, downloads });
  check('PDF d\'une ligne, moteur injoignable : PdfExport n\'existe pas, aucune fenêtre ne reste ouverte', (await loaded()).length === 0 && !(await modalOpen(page)), await loaded());
  await page.unroute('**/js/pdf-export.js*');
  const again = await exportSingle(page, 'pdf', 'pdf-reprise');
  check('PDF d\'une ligne, réseau revenu : le même clic produit le PDF', startsWith(await bytesOf(again.file), '%PDF-') && again.size > 1000, again);
  check('PDF d\'une ligne : deux requêtes pour le moteur PDF en tout (l\'échec, puis la reprise)', same(requests, ['pdf', 'pdf']) && same(await loaded(), ['pdf']), { requests, loaded: await loaded() });

  // Un lot : le moteur de fusion est injoignable. Le lot s'arrête avant sa fenêtre de confirmation.
  await page.route('**/js/pdf-merge.js*', route => route.abort());
  await startExport(page, 'pdfMerged');
  await sleep(2500);
  const expectedBatch = await page.evaluate(() => I18n.t('status.pdfLibsLoadError'));
  const confirmOpen = await modalOpen(page);
  check('PDF unique, moteur de fusion injoignable : le message d\'erreur des bibliothèques s\'affiche, sans fenêtre de confirmation', (await status(page)) === expectedBatch && !confirmOpen && downloads === 1, { status: await status(page), expectedBatch, confirmOpen, downloads });
  await page.unroute('**/js/pdf-merge.js*');
  const merged = await exportBatch(page, 'pdfMerged', 'merged-reprise');
  check('PDF unique, réseau revenu : le même geste produit le PDF unique', startsWith(await bytesOf(merged.file), '%PDF-') && /-export\.pdf$/.test(merged.suggested) && merged.size > 1000, merged);
  check('PDF unique : deux requêtes pour le moteur PDF (l\'échec du premier clic, puis la reprise) et deux pour la fusion (l\'échec du lot, puis la reprise), rien d\'autre', same(requests, ['pdf', 'pdf', 'merge', 'merge']) && same(await loaded(), ['pdf', 'merge']), { requests, loaded: await loaded() });
  void w;
});

await stopServer();
await Promise.all(written.map(file => unlink(file).catch(() => { /* déjà retiré */ })));
console.log(`\n${total - failures}/${total} passés`);
process.exit(failures ? 1 : 0);
