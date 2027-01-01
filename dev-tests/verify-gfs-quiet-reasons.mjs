#!/usr/bin/env node
// « Importer » en coulisse : la feuille sans plafond de 5 000 cases et la RAISON de chaque refus (consigne GFS 142), 700x400, GFS simulé (dev-tests/gfs-stub.js, adresse `?gfs=0`).
// Un fichier déposé dans l'explorateur de GFS devient un modèle enregistré (`ouvrir`, raison `importer-en-coulisse`). Trois choses, que la consigne demande :
//  1. la feuille du porteur - 171 lignes, 40 colonnes, 6 840 cases - n'est plus refusée (le plafond d'avant : 1 000 lignes, 100 colonnes et 5 000 cases ; celui d'aujourd'hui, mesuré par dev-tests/measure-grid-size.mjs : 2 000 lignes,
//     1 000 colonnes et 20 000 cases) : en coulisse `{ ouvert: true }` (sans `raison`), une ligne de modèle « grille » de 171 lignes de 40 cases, par « Importer » aussi ; au-delà du plafond, le refus le CITE ;
//  2. TOUT refus d'un import en coulisse répond `{ ouvert: false, raison: "<phrase>" }` : la phrase que l'app aurait mise à l'écran (langue de l'app, texte seul, une ligne, 240 signes au plus), pour chaque cas connu de la consigne
//     (feuille trop grande, fichier vide, illisible, protégé par un mot de passe, d'avant 2007, trop lourd) et ceux que l'app y ajoute (document en lecture seule, tables refusées, écriture refusée, extension absente, valeur inconnue,
//     pas d'importation, classeur que les onglets ne peuvent pas porter en entier, tableur à plusieurs feuilles à cases) ; une réponse ouverte n'en porte jamais ;
//  3. rien n'est JAMAIS coupé en silence : un classeur à plusieurs feuilles dont l'une ne tient pas est refusé en entier, avec la raison (avant : la feuille était passée sans un mot).
// Chaque refus : rien d'écrit, rien de montré, le modèle ouvert intact. Le français d'abord, puis l'anglais (la phrase suit la langue de l'app).
// Lancé par run-headless.mjs (groupe Node « gfsQuietReasons », cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-gfs-quiet-reasons.mjs
// GFS_QUIET_REASONS_PORT : le port du petit serveur (9851 par défaut).
import { start, seedModels } from './gfs-page.mjs';

const t = await start({ name: 'verify-gfs-quiet-reasons', port: Number(process.env.GFS_QUIET_REASONS_PORT || 9851) });
const { check } = t;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const MIME = {
  markdown: 'text/markdown',
  html: 'text/html',
  zip: 'application/zip',
  excel: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  powerpoint: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  word: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  opendocument: 'application/vnd.oasis.opendocument.text',
  spreadsheet: 'application/vnd.oasis.opendocument.spreadsheet',
};
const TYPE_OF = { excel: 'grille', markdown: 'document', html: 'document', powerpoint: 'presentation', word: 'document', opendocument: 'document' };
const MARKDOWN = { name: 'note.md', mime: MIME.markdown, text: '# Titre importé\n\nTexte du fichier de GFS.' };
const EMPTY_MARKDOWN = { name: 'vide.md', mime: MIME.markdown, text: '' };
const EMPTY_HTML = { name: 'vide.html', mime: MIME.html, text: '<!doctype html><html><head><title>Vide</title></head><body></body></html>' };
const NOT_A_BOOK = { name: 'faux.xlsx', mime: MIME.excel, text: 'ceci n’est pas un classeur' };
const NOT_A_DOC = { name: 'faux.docx', mime: MIME.word, text: 'ceci n’est pas un document Word' };
const NOT_AN_ODT = { name: 'faux.odt', mime: MIME.opendocument, text: 'ceci n’est pas un document OpenDocument' };
const NOT_A_DECK = { name: 'faux.pptx', mime: MIME.powerpoint, text: 'ceci n’est pas une présentation' };
const NOT_A_ZIP = { name: 'faux.zip', mime: MIME.zip, base64: 'UEsDBAECAwQFBgcICQo=' };
// Un conteneur OLE (D0 CF 11 E0) : un .xls, un .doc, un .ppt d'avant 2007, ou un fichier protégé par un mot de passe, que les lecteurs reconnaissent aux quatre premiers octets.
const OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, ...new Array(512).fill(0)]).toString('base64');
const HEAVY = 101 * 1024 * 1024;   // un octet de plus que les 100 Mo d'un classeur
const READY = 'Widget prêt.';

// Les aides de la page : la fabrication d'un `File` (il ne passe ni par `page.evaluate` ni par le JSON du stub ; `size` : un fichier de zéros de cette taille), tout nœud posé sur <body> et toute fenêtre qui s'ouvre (`__seen`, vidé avant chaque appel).
const HELPERS = `
  window.__started = false; window.__seen = []; window.__picker = 0;
  window.__makeFile = (src) => new File([src.size ? new ArrayBuffer(src.size) : src.base64 ? Uint8Array.from(atob(src.base64), c => c.charCodeAt(0)) : src.text], src.name, { type: src.mime });
  const nativeClick = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function (...args) { if (this.type === 'file') window.__picker += 1; return nativeClick.apply(this, args); };
  document.addEventListener('DOMContentLoaded', () => {
    const ready = FirstContact.ready.bind(FirstContact);
    FirstContact.ready = (...args) => { window.__started = true; return ready(...args); };
    new MutationObserver(records => records.forEach(r => r.addedNodes.forEach(n => { if (n.nodeType === 1) window.__seen.push('+' + n.tagName + '#' + n.id + '.' + n.className); }))).observe(document.body, { childList: true });
    new MutationObserver(records => records.forEach(r => { const el = r.target; if (el.classList && el.classList.contains('pp-modal') && getComputedStyle(el).display !== 'none') window.__seen.push('fenêtre#' + el.id); }))
      .observe(document.body, { attributes: true, subtree: true, attributeFilter: ['style', 'class', 'hidden'] });
  });`;
const started = page => page.waitForFunction(() => window.__started === true, null, { timeout: 90000 });

// Les classeurs et les tableurs de l'essai, fabriqués dans une page (ExcelJS, JSZip : ceux que le widget charge lui-même) et rejoués dans les autres.
async function buildFixtures(page) {
  return page.evaluate(async () => {
    const base64 = (buffer) => {
      const bytes = new Uint8Array(buffer);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      return btoa(binary);
    };
    await ExportEngines.ensure('xlsx');
    await XlsxExport.ensureExcelLibLoaded();
    // Une feuille de `rows` lignes et `cols` colonnes : des titres, du texte et des nombres, comme un tableau de suivi.
    const fill = (sheet, rows, cols) => {
      for (let r = 0; r < rows; r++) sheet.addRow(Array.from({ length: cols }, (_, c) => (r === 0 ? 'Colonne ' + (c + 1) : c % 3 === 0 ? 'Ligne ' + r + ' texte' : r * (c + 1))));
    };
    const book = (sheets) => {
      const wb = new ExcelJS.Workbook();
      sheets.forEach(([name, rows, cols]) => fill(wb.addWorksheet(name), rows, cols));
      return wb.xlsx.writeBuffer();
    };
    await ExportCommon.ensureJsZipLoaded();
    const URN = 'urn:oasis:names:tc:opendocument:xmlns:';
    const NS = `xmlns:office="${URN}office:1.0" xmlns:style="${URN}style:1.0" xmlns:text="${URN}text:1.0" xmlns:table="${URN}table:1.0" xmlns:draw="${URN}drawing:1.0" xmlns:fo="${URN}xsl-fo-compatible:1.0" xmlns:svg="${URN}svg-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:number="${URN}datastyle:1.0" xmlns:calcext="urn:org:documentfoundation:names:experimental:calc:xmlns:calcext:1.0" xmlns:meta="${URN}meta:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:manifest="${URN}manifest:1.0"`;
    const HEAD = '<?xml version="1.0" encoding="UTF-8"?>';
    const SHEET_MIME = 'application/vnd.oasis.opendocument.spreadsheet';
    const cell = value => (typeof value === 'number'
      ? `<table:table-cell office:value-type="float" office:value="${value}" calcext:value-type="float"><text:p>${value}</text:p></table:table-cell>`
      : `<table:table-cell office:value-type="string" calcext:value-type="string"><text:p>${value}</text:p></table:table-cell>`);
    const odsSheet = (name, rows) => `<table:table table:name="${name}">${rows.map(row => `<table:table-row>${row.map(cell).join('')}</table:table-row>`).join('')}</table:table>`;
    const ods = async (sheets, encrypted = false) => {
      const zip = new JSZip();
      zip.file('mimetype', SHEET_MIME, { compression: 'STORE' });
      zip.file('META-INF/manifest.xml', `${HEAD}<manifest:manifest ${NS} manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:media-type="${SHEET_MIME}"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml">${encrypted ? '<manifest:encryption-data manifest:checksum-type="SHA1/1K" manifest:checksum="AAAA"/>' : ''}</manifest:file-entry></manifest:manifest>`);
      zip.file('content.xml', `${HEAD}<office:document-content ${NS} office:version="1.3"><office:font-face-decls/><office:automatic-styles/><office:body><office:spreadsheet>${sheets.join('')}</office:spreadsheet></office:body></office:document-content>`);
      zip.file('styles.xml', `${HEAD}<office:document-styles ${NS} office:version="1.3"><office:font-face-decls/><office:styles/></office:document-styles>`);
      return zip.generateAsync({ type: 'arraybuffer', mimeType: SHEET_MIME });
    };
    const small = [['Produit', 'Quantité'], ['Vis', 12], ['Clou', 7]];
    const tallRows = Array.from({ length: 2001 }, (_, i) => [i]);
    const out = {
      // Le classeur du porteur : 171 lignes, 40 colonnes (6 840 cases).
      wide: base64(await book([['Suivi', 171, 40]])),
      // Juste au-delà de chaque plafond : 2 001 lignes, 21 000 cases (1 000 lignes de 21), 1 001 colonnes.
      tall: base64(await book([['Longue', 2001, 1]])), cells: base64(await book([['Large', 1000, 21]])), veryWide: base64(await book([['Étendue', 2, 1001]])),
      // Plusieurs feuilles : une petite et une trop grande ; 21 feuilles à cases ; 9 feuilles de 5 000 cases (45 000 en tout, au-delà des 40 000 des onglets) ; et une feuille au nom que les balises ne doivent pas traverser.
      bigAmongSmall: base64(await book([['Petite', 3, 2], ['Énorme', 2001, 1]])),
      manySheets: base64(await book(Array.from({ length: 21 }, (_, i) => ['F' + (i + 1), 2, 2]))),
      heavySheets: base64(await book(Array.from({ length: 9 }, (_, i) => ['Lot ' + (i + 1), 500, 10]))),
      markedName: base64(await book([['Petite', 3, 2], ['<i>Très <b>longue feuille', 2001, 1]])),
      empty: base64(await (() => { const wb = new ExcelJS.Workbook(); wb.addWorksheet('Vide'); return wb.xlsx.writeBuffer(); })()),
      ods: base64(await ods([odsSheet('Ventes', small)])),
      odsTwo: base64(await ods([odsSheet('Ventes', small), odsSheet('Stock', [['Article', 'Reste'], ['Écrou', 40]])])),
      odsTall: base64(await ods([odsSheet('Longue', tallRows)])),
      odsLocked: base64(await ods([odsSheet('Ventes', small)], true)),
    };
    return out;
  });
}

// L'appel `ouvrir` d'un import en coulisse, le fichier fabriqué dans la page ; `patch` change la forme normale (une autre raison, pas d'importation…).
const quiet = (page, valeur, src, patch = {}, ms = 60000) => page.evaluate(({ valeur, src, patch, type, ms }) => {
  const opening = Object.assign({ fichier: null, type, dossier: '', raison: 'importer-en-coulisse', importation: { valeur, fichier: window.__makeFile(src) } }, patch);
  return Promise.race([window.__gfsStub.call('ouvrir', opening), new Promise(r => setTimeout(() => r({ type: 'sans-reponse' }), ms))]);
}, { valeur, src, patch, type: TYPE_OF[valeur] || 'document', ms });
const ask = (page, args, ms = 20000) => page.evaluate(({ args, ms }) => Promise.race([window.__gfsStub.call('ouvrir', args), new Promise(r => setTimeout(() => r({ type: 'sans-reponse' }), ms))]), { args, ms });

const snap = page => page.evaluate(() => ({
  current: Templates.getCurrentId(), name: document.getElementById('template-name').value, html: Editor.getHTML(), status: document.getElementById('status-msg').textContent,
  seen: window.__seen.slice(), picker: window.__picker, grid: GridEditor.isActive(),
}));
const resetSeen = page => page.evaluate(() => { window.__seen = []; });
const writeLog = page => page.evaluate(() => window.__gristStub.getActionLog().map(a => a[0] + ':' + a[1]));
const clearLog = page => page.evaluate(() => window.__gristStub.clearActionLog());
const records = log => log.filter(entry => /^(Add|Update|Remove|BulkAdd|BulkUpdate|BulkRemove)Record:/.test(entry));
const rowsOf = (page, after = 6) => page.evaluate((after) => {
  const tbl = window.__gristStub.state.rows.Publipostage_Modeles;
  if (!tbl) return [];
  return tbl.id.map((id, i) => ({ id, name: tbl.Nom[i], type: tbl.TypeModele ? tbl.TypeModele[i] : undefined, content: String(tbl.Contenu[i] || '') })).filter(row => row.id > after);
}, after);
const dialogOpen = page => page.evaluate(() => Array.from(document.querySelectorAll('.pp-modal')).some(m => getComputedStyle(m).display !== 'none'));
const openHosted = async (stubOptions, extra = {}) => {
  const o = await t.openPage(Object.assign({ hosted: true, stub: stubOptions, seed: seedModels({}), init: HELPERS }, extra));
  await started(o.page);
  return o;
};
// Le nombre de lignes et la taille de la plus large, d'une grille enregistrée ou de celle de l'éditeur.
const shapeOf = (page, html) => page.evaluate((html) => {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const rows = Array.from(doc.querySelectorAll('tr'));
  return { rows: rows.length, cols: Math.max(0, ...rows.map(row => row.querySelectorAll('td, th').length)), cells: doc.querySelectorAll('td, th').length };
}, html);
const langueOf = lang => ({ ouverture: null, langue: lang });

let SOURCES;
{
  const o = await t.openPage({ hosted: true, stub: { ouverture: null }, seed: seedModels(), init: HELPERS });
  await started(o.page);
  const f = await buildFixtures(o.page);
  const xlsx = (name, base64) => ({ name, mime: MIME.excel, base64 });
  const ods = (name, base64) => ({ name, mime: MIME.spreadsheet, base64 });
  SOURCES = {
    wide: xlsx('suivi.xlsx', f.wide), tall: xlsx('longue.xlsx', f.tall), cells: xlsx('large.xlsx', f.cells), veryWide: xlsx('etendue.xlsx', f.veryWide),
    bigAmongSmall: xlsx('mixte.xlsx', f.bigAmongSmall), manySheets: xlsx('vingt-et-une.xlsx', f.manySheets), heavySheets: xlsx('lots.xlsx', f.heavySheets), markedName: xlsx('balises.xlsx', f.markedName),
    empty: xlsx('rien.xlsx', f.empty), ods: ods('tableur.ods', f.ods), odsTwo: ods('deux-feuilles.ods', f.odsTwo), odsTall: ods('longue.ods', f.odsTall), odsLocked: ods('protege.ods', f.odsLocked),
  };
  await o.context.close();
}

// --- 1. Le classeur du porteur -----------------------------------------------------------------------------------------------------------------------------------------------------------------
console.log('\n== 1. Une feuille de 171 lignes et 40 colonnes (6 840 cases) n’est plus refusée ==');
{
  const o = await openHosted(langueOf('fr'), { storage: { pp_autosave_enabled: 'false' } });
  const page = o.page;
  await clearLog(page);
  await resetSeen(page);
  const got = await quiet(page, 'excel', SOURCES.wide);
  const row = (await rowsOf(page)).find(r => r.name === 'suivi');
  const shape = row ? await shapeOf(page, row.content) : null;
  const log = await writeLog(page);
  check('en coulisse : `{ ouvert: true }`, SANS `raison` (une réponse ouverte n’en porte jamais)', got.data && got.data.ouvert === true && !('raison' in got.data), got);
  check('… le modèle « suivi » est une grille de 171 lignes de 40 cases (6 840 cases), UNE seule écriture, la ligne du modèle', !!row && row.type === 'grille' && !!shape && shape.rows === 171 && shape.cols === 40 && shape.cells === 6840 && JSON.stringify(records(log)) === JSON.stringify(['AddRecord:Publipostage_Modeles']), { row: row && row.type, shape, log });
  check('… la première et la dernière case y sont (« Colonne 1 », « Colonne 40 », la dernière ligne)', !!row && /Colonne 1</.test(row.content) && /Colonne 40</.test(row.content) && /Ligne 170 texte/.test(row.content), { head: row && row.content.slice(0, 200) });
  check('… rien de montré : aucune fenêtre, aucun nœud posé, aucun sélecteur de fichier, aucune boîte native', (await snap(page)).seen.length === 0 && !(await dialogOpen(page)) && (await snap(page)).picker === 0 && o.natives.length === 0, { seen: (await snap(page)).seen, natives: o.natives });

  // Le même classeur par « Importer » (la personne qui le choisit dans le menu, ou GFS qui l'ouvre : raison `importer`) : la grille s'ouvre, les 171 lignes y sont.
  const imported = await page.evaluate(({ src }) => window.__gfsStub.call('ouvrir', { fichier: null, type: 'grille', dossier: '', raison: 'importer', importation: { valeur: 'excel', fichier: window.__makeFile(src) } }), { src: SOURCES.wide });
  await sleep(1500);
  const now = await snap(page);
  const editorShape = await shapeOf(page, now.html);
  check('par « Importer » : `{ ouvert: true }`, la grille de 171 lignes et 40 colonnes est ouverte dans l’éditeur, aucune phrase de refus', imported.data && imported.data.ouvert === true && now.grid === true && editorShape.rows >= 171 && editorShape.cols === 40 && !/trop grande|too big/i.test(now.status), { imported, grid: now.grid, editorShape, status: now.status });

  // Juste au-delà du plafond, le refus le CITE (2 000 lignes, 1 000 colonnes, 20 000 cases), de quelque côté que ce soit.
  const cap = /\(au plus 2\s000 lignes, 1\s000 colonnes et 20\s000 cases\)/;
  await clearLog(page);
  const cases = [
    ['2 001 lignes (une de plus que le plafond)', SOURCES.tall, /trop grande pour une grille : 2\s001 lignes et 1 colonne /],
    ['1 000 lignes de 21 colonnes (21 000 cases, une de plus que… mille de plus que le plafond des cases)', SOURCES.cells, /trop grande pour une grille : 1\s000 lignes et 21 colonnes /],
    ['1 001 colonnes', SOURCES.veryWide, /trop grande pour une grille : 2 lignes et 1\s001 colonnes /],
  ];
  for (const [label, src, sentence] of cases) {
    const out = await quiet(page, 'excel', src);
    check(`${label} : \`{ ouvert: false }\`, la raison dit la taille ET cite le plafond`, out.data && out.data.ouvert === false && sentence.test(out.data.raison || '') && cap.test(out.data.raison || ''), out);
  }
  check('… et rien n’est écrit pour ces trois refus', (await writeLog(page)).length === 0, await writeLog(page));
  await o.context.close();
}

// --- 2 et 3. Chaque refus dit pourquoi ---------------------------------------------------------------------------------------------------------------------------------------------------------
// [libellé, valeur, fichier, ce qu'on change à l'appel, ce que dit la phrase en français, en anglais, `seul` : la langue dans laquelle on ne l'essaie qu'une fois]
const REFUSALS = [
  ['un Markdown vide', 'markdown', EMPTY_MARKDOWN, {}, /^Ce fichier Markdown est vide : il n’y a rien à importer\.$/, /^This Markdown file is empty: there is nothing to import\.$/],
  ['une page HTML vide', 'html', EMPTY_HTML, {}, /^Cette page HTML est vide : il n’y a rien à importer\.$/, /^This HTML page is empty: there is nothing to import\.$/],
  ['une archive qui n’en est pas une', 'html', NOT_A_ZIP, {}, /^Ce fichier n’est pas une page HTML lisible\.$/, /^This file is not a readable HTML page\.$/],
  ['un fichier qui n’est pas un classeur', 'excel', NOT_A_BOOK, {}, /^Ce fichier n’est pas un classeur Excel \(\.xlsx\) lisible\.$/, /^This file is not a readable Excel \(\.xlsx\) workbook\.$/],
  ['un classeur dont l’unique feuille est vide', 'excel', 'empty', {}, /^Ce classeur ne contient aucune case à importer\.$/, /^This workbook has no cells to import\.$/],
  ['un .xls d’avant 2007 (ou protégé par un mot de passe : conteneur OLE)', 'excel', { name: 'ancien.xls', mime: MIME.excel, base64: OLE }, {}, /^Ce classeur est au format \.xls ou protégé par un mot de passe : enregistrez-le en \.xlsx, sans mot de passe, pour l’importer\.$/, /^This workbook is in the \.xls format or password-protected: save it as \.xlsx without a password to import it\.$/],
  ['une feuille de 2 001 lignes', 'excel', 'tall', {}, /^Cette feuille est trop grande pour une grille : 2\s001 lignes et 1 colonne \(au plus 2\s000 lignes, 1\s000 colonnes et 20\s000 cases\)\.$/, /^This sheet is too big for a grid: 2,001 rows and 1 column \(at most 2,000 rows, 1,000 columns and 20,000 cells\)\.$/],
  ['une feuille de 21 000 cases', 'excel', 'cells', {}, /^Cette feuille est trop grande pour une grille : 1\s000 lignes et 21 colonnes \(au plus 2\s000 lignes, 1\s000 colonnes et 20\s000 cases\)\.$/, /^This sheet is too big for a grid: 1,000 rows and 21 columns \(at most 2,000 rows, 1,000 columns and 20,000 cells\)\.$/],
  ['une feuille de 1 001 colonnes', 'excel', 'veryWide', {}, /^Cette feuille est trop grande pour une grille : 2 lignes et 1\s001 colonnes \(au plus 2\s000 lignes, 1\s000 colonnes et 20\s000 cases\)\.$/, /^This sheet is too big for a grid: 2 rows and 1,001 columns \(at most 2,000 rows, 1,000 columns and 20,000 cells\)\.$/],
  ['un classeur à deux feuilles dont l’une est trop grande (rien n’est coupé en silence)', 'excel', 'bigAmongSmall', {}, /^La feuille « Énorme » est trop grande pour une grille : 2\s001 lignes et 1 colonne \(au plus 2\s000 lignes, 1\s000 colonnes et 20\s000 cases\)\. Aucune feuille n’a été importée\.$/, /^The sheet “Énorme” is too big for a grid: 2,001 rows and 1 column \(at most 2,000 rows, 1,000 columns and 20,000 cells\)\. No sheet was imported\.$/],
  ['un classeur de 21 feuilles à cases (les onglets en portent 20)', 'excel', 'manySheets', {}, /^Ce classeur a trop de feuilles ou de cases pour des onglets \(au plus 20 feuilles et 40\s000 cases en tout\)\. Aucune feuille n’a été importée\.$/, /^This workbook has too many sheets or cells for tabs \(at most 20 sheets and 40,000 cells in all\)\. No sheet was imported\.$/],
  ['un classeur de 9 feuilles de 5 000 cases (les onglets en portent 40 000 en tout)', 'excel', 'heavySheets', {}, /^Ce classeur a trop de feuilles ou de cases pour des onglets \(au plus 20 feuilles et 40\s000 cases en tout\)\. Aucune feuille n’a été importée\.$/, /^This workbook has too many sheets or cells for tabs \(at most 20 sheets and 40,000 cells in all\)\. No sheet was imported\.$/],
  ['un classeur dont la feuille trop grande a des balises dans son nom (aucune ne traverse la phrase)', 'excel', 'markedName', {}, /^La feuille « iTrès blongue feuille » est trop grande pour une grille : 2\s001 lignes et 1 colonne/, /^The sheet “iTrès blongue feuille” is too big for a grid: 2,001 rows and 1 column/],
  ['un classeur trop lourd (101 Mo)', 'excel', { name: 'gros.xlsx', mime: MIME.excel, size: HEAVY }, {}, /^Ce classeur est trop volumineux pour être importé : 101 Mo \(au plus 100 Mo\)\.$/, /^This workbook is too big to import: 101 MB \(at most 100 MB\)\.$/, 'fr'],
  ['un fichier qui n’est pas un document Word', 'word', NOT_A_DOC, {}, /^Ce fichier n’est pas un document Word \(\.docx\) lisible\.$/, /^This file is not a readable Word \(\.docx\) document\.$/],
  ['un .doc d’avant 2007 (conteneur OLE)', 'word', { name: 'ancien.doc', mime: MIME.word, base64: OLE }, {}, /^Format \.doc d’avant 2007 ou fichier protégé : enregistrez-le en \.docx sans mot de passe\.$/, /^Pre-2007 \.doc format or password-protected file: save it as \.docx without a password\.$/],
  ['un fichier qui n’est pas un document OpenDocument', 'opendocument', NOT_AN_ODT, {}, /^Ce fichier n’est pas un document OpenDocument lisible\.$/, /^This file is not a readable OpenDocument file\.$/],
  ['un tableur OpenDocument protégé par un mot de passe', 'opendocument', 'odsLocked', {}, /^Fichier OpenDocument protégé par un mot de passe : enregistrez-le sans mot de passe\.$/, /^Password-protected OpenDocument file: save it without a password\.$/],
  ['un tableur OpenDocument de 2 001 lignes', 'opendocument', 'odsTall', {}, /^Cette feuille est trop grande pour une grille : 2\s001 lignes et 1 colonne \(au plus 2\s000 lignes, 1\s000 colonnes et 20\s000 cases\)\.$/, /^This sheet is too big for a grid: 2,001 rows and 1 column \(at most 2,000 rows, 1,000 columns and 20,000 cells\)\.$/],
  ['un tableur OpenDocument de deux feuilles à cases (une grille n’en reprend qu’une : rien n’est choisi pour la personne)', 'opendocument', 'odsTwo', {}, /^Ce tableur a plusieurs feuilles avec des cases et une grille n’en reprend qu’une : importez-le par le menu pour choisir la feuille\.$/, /^This spreadsheet has several sheets with cells and a grid takes only one: import it from the menu to choose the sheet\.$/],
  ['PowerPoint sans l’extension « diapositives »', 'powerpoint', { name: 'bilan.pptx', mime: MIME.powerpoint, text: 'peu importe' }, {}, /^Cette présentation demande l’extension « Diapositives » de [^{}]+, qui n’est pas activée : activez-la, puis déposez de nouveau le fichier\.$/, /^This presentation needs the “Slides” extension of [^{}]+, which is not turned on: turn it on, then drop the file again\.$/],
  ['une valeur que l’app ne connaît pas (`keynote`)', 'keynote', MARKDOWN, {}, /^L’app ne sait pas lire ce genre de fichier\.$/, /^The app cannot read this kind of file\.$/],
  ['une ouverture sans importation (`importation: null`)', 'markdown', MARKDOWN, { importation: null }, /^L’app n’a pas reçu le fichier à importer\.$/, /^The app did not receive the file to import\.$/],
  ['une importation dont le fichier n’en est pas un', 'markdown', MARKDOWN, { importation: { valeur: 'markdown', fichier: 'note.md' } }, /^L’app n’a pas reçu le fichier à importer\.$/, /^The app did not receive the file to import\.$/],
];
// Avec l'extension « diapositives » : la même présentation qui n'en est pas une, et le .ppt d'avant 2007 - la phrase est alors celle du lecteur, plus celle de l'extension absente.
const WITH_SLIDES = [
  ['un fichier qui n’est pas une présentation', 'powerpoint', NOT_A_DECK, {}, /^Ce fichier n’est pas une présentation PowerPoint \(\.pptx\) lisible\.$/, /^This file is not a readable PowerPoint \(\.pptx\) presentation\.$/],
  ['un .ppt d’avant 2007 (conteneur OLE)', 'powerpoint', { name: 'ancien.ppt', mime: MIME.powerpoint, base64: OLE }, {}, /^Format \.ppt d’avant 2007 ou fichier protégé : enregistrez-le en \.pptx sans mot de passe\.$/, /^Pre-2007 \.ppt format or password-protected file: save it as \.pptx without a password\.$/],
];

const oneLine = text => typeof text === 'string' && text.length > 0 && !/[\r\n\t<>]/.test(text) && !/ {2}/.test(text) && text === text.trim();
async function refuse(o, lang, label, valeur, src, patch, fr, en, { namesNow, base }) {
  const { page } = o;
  await clearLog(page);
  await resetSeen(page);
  const source = typeof src === 'string' ? SOURCES[src] : src;
  const t0 = Date.now();
  const out = await quiet(page, valeur, source, patch);
  const waited = Date.now() - t0;
  const reason = out.data && out.data.raison;
  const state = await snap(page);
  const names = (await rowsOf(page)).map(r => r.name).join('|');
  check(`[${lang}] ${label} : \`{ ouvert: false }\` avec sa raison, qui dit ce qui s’est passé`, out.data && out.data.ouvert === false && typeof reason === 'string' && (lang === 'fr' ? fr : en).test(reason), out);
  check(`[${lang}] … une ligne de texte seul de ${reason ? reason.length : '?'} signes (240 au plus), sans balise ni saut de ligne, sans mot laissé entre accolades`, oneLine(reason) && reason.length <= 240 && !/[{}]/.test(reason), { reason });
  check(`[${lang}] … AUCUNE écriture, rien de montré, aucun modèle de plus, le modèle ouvert intact, la réponse sans attendre personne`, (await writeLog(page)).length === 0 && names === namesNow && state.seen.length === 0 && !(await dialogOpen(page)) && state.current === base.current && state.name === base.name && state.html === base.html && waited < 30000, { log: await writeLog(page), seen: state.seen, names, waited });
}
for (const lang of ['fr', 'en']) {
  console.log(`\n== ${lang === 'fr' ? '2' : '3'}. Chaque refus dit pourquoi (${lang === 'fr' ? 'français' : 'anglais'}) ==`);
  const o = await openHosted(langueOf(lang), { lang, storage: { pp_autosave_enabled: 'false' } });
  const { page } = o;
  const base = await snap(page);
  const namesNow = (await rowsOf(page)).map(r => r.name).join('|');
  for (const [label, valeur, src, patch, fr, en, only] of REFUSALS) {
    if (only && only !== lang) continue;
    await refuse(o, lang, label, valeur, src, patch, fr, en, { namesNow, base });
  }
  // Une ouverture en coulisse sans importation, avec un `type` : jamais un modèle vierge, et la raison le dit.
  await resetSeen(page);
  const blank = await ask(page, { fichier: null, type: 'document', dossier: '', raison: 'importer-en-coulisse' });
  check(`[${lang}] une ouverture en coulisse sans importation, avec un \`type\` : \`{ ouvert: false }\` et la raison « l’app n’a pas reçu le fichier »`, blank.data && blank.data.ouvert === false && (lang === 'fr' ? /^L’app n’a pas reçu le fichier à importer\.$/ : /^The app did not receive the file to import\.$/).test(blank.data.raison || ''), blank);
  // L'extension « diapositives » active : les refus de présentation disent le vrai motif.
  await page.evaluate(() => window.__gfsStub.setExtensions(['graphique', 'diapositives']));
  await page.waitForFunction(() => SlidesEntry.isAvailable(), null, { timeout: 6000 });
  await sleep(500);
  const baseSlides = await snap(page);
  for (const [label, valeur, src, patch, fr, en] of WITH_SLIDES) await refuse(o, lang, label + ' (l’extension est active)', valeur, src, patch, fr, en, { namesNow, base: baseSlides });
  check(`[${lang}] aucune erreur de page, aucune boîte native, aucun sélecteur de fichier sur tout ce parcours`, o.natives.length === 0 && (await snap(page)).picker === 0, o.natives);
  await o.context.close();
}

// --- 4. Un document qui ne peut pas recevoir le modèle ---------------------------------------------------------------------------------------------------------------------------------------
console.log('\n== 4. Le document refuse : lecture seule, tables refusées, écriture refusée ==');
for (const lang of ['fr', 'en']) {
  {
    const o = await openHosted(langueOf(lang), { lang, search: '&readonly=true' });
    await resetSeen(o.page);
    await clearLog(o.page);
    const got = await quiet(o.page, 'markdown', MARKDOWN);
    check(`[${lang}] un document en lecture seule : \`{ ouvert: false }\`, la raison le dit, rien d’écrit, rien de montré`, got.data && got.data.ouvert === false && (lang === 'fr' ? /^Ce document Grist est en lecture seule : l’app ne peut pas y ranger le modèle\.$/ : /^This Grist document is read-only: the app cannot store the template in it\.$/).test(got.data.raison || '') && (await writeLog(o.page)).length === 0 && (await snap(o.page)).seen.length === 0, { got, log: await writeLog(o.page) });
    await o.context.close();
  }
  {
    // Un document neuf (aucune table du widget) : GFS pose sa fenêtre de création ; « Refuser » donne `GFS_ANNULE` : la raison dit que la création a été refusée.
    const noTables = `stub.state.tables = []; ['Publipostage_Modeles', 'Publipostage_LiensTables', 'Publipostage_UserProbe', 'Publipostage_Commentaires'].forEach(name => { delete stub.state.rows[name]; }); stub.setStrictTables(true); stub.state.hostTables.mode = 'refuse';`;
    const o = await t.openPage({ hosted: true, stub: langueOf(lang), lang, seed: noTables, init: HELPERS, ready: false });
    await started(o.page).catch(() => {});
    await o.page.waitForFunction(() => window.__started === true || (document.getElementById('status-msg') && document.getElementById('status-msg').textContent.length > 0), null, { timeout: 60000 }).catch(() => {});
    await sleep(1500);
    await resetSeen(o.page);
    await clearLog(o.page);
    const got = await quiet(o.page, 'markdown', MARKDOWN, {}, 30000);
    const windows = await o.page.evaluate(() => window.__gristStub.state.hostTables.windows.map(names => names.slice()));
    check(`[${lang}] un document sans les tables du widget, GFS refuse de les créer : \`{ ouvert: false }\`, la raison dit que la création a été refusée, une seule fenêtre (celle de GFS), aucune écriture`, got.data && got.data.ouvert === false && (lang === 'fr' ? /^La création des tables de l’app a été refusée : rien n’a été importé\.$/ : /^Creating the app’s tables was declined: nothing was imported\.$/).test(got.data.raison || '') && windows.length === 1 && (await writeLog(o.page)).length === 0, { got, windows, log: await writeLog(o.page) });
    await o.context.close();
  }
  {
    // Grist refuse d'écrire la ligne du modèle (droits, réseau…) : la raison le dit, aucune ligne de modèle.
    const o = await openHosted(langueOf(lang), { lang });
    await o.page.evaluate(() => { window.__gristStub.state.failWritesTo.Publipostage_Modeles = 'Accès refusé'; });
    await resetSeen(o.page);
    await clearLog(o.page);
    const got = await quiet(o.page, 'markdown', MARKDOWN);
    check(`[${lang}] Grist refuse d’écrire la ligne du modèle : \`{ ouvert: false }\`, la raison dit que rien n’a été enregistré, aucune ligne de modèle`, got.data && got.data.ouvert === false && (lang === 'fr' ? /^Grist n’a pas enregistré le modèle : rien n’a été importé\.$/ : /^Grist did not save the template: nothing was imported\.$/).test(got.data.raison || '') && (await rowsOf(o.page)).length === 0, { got, rows: (await rowsOf(o.page)).length });
    await o.context.close();
  }
}

// --- 5. Le pire cas de chaque phrase tient en 240 signes -------------------------------------------------------------------------------------------------------------------------------------------
console.log('\n== 5. Le pire cas de chaque phrase : 240 signes au plus ==');
for (const lang of ['fr', 'en']) {
  const o = await openHosted(langueOf(lang), { lang });
  const worst = await o.page.evaluate(() => {
    const thousands = n => n.toLocaleString(I18n.getLang ? I18n.getLang() : document.documentElement.lang);
    const sheet = 'W'.repeat(31);   // Excel n'en permet pas plus de 31 à un nom de feuille
    const sizes = { rows: 1048576, cols: 16384, rowsText: thousands(1048576), colsText: thousands(16384), maxRows: thousands(2000), maxCols: thousands(1000), maxCells: thousands(20000), sheet };
    const keys = ['status.xlsxImportTooBig', 'status.xlsxImportSheetTooBig', 'status.xlsxImportTooManySheets', 'status.odsImportSeveralSheets', 'status.xlsxImportOldFormat', 'status.xlsxImportFileTooBig', 'status.docxImportLegacy', 'status.pptxImportLegacy', 'status.odtImportEncrypted',
      'gfs.quiet.readOnly', 'gfs.quiet.noName', 'gfs.quiet.noFile', 'gfs.quiet.nothing', 'gfs.quiet.unknownKind', 'gfs.quiet.tablesDeclined', 'gfs.quiet.writeFailed', 'gfs.quiet.notStarted', 'gfs.quiet.namesFirst'];
    const texts = keys.map(key => [key, I18n.t(key, Object.assign({ size: '2 047,9', max: '100', maxSheets: 20 }, sizes))]);
    texts.push(['gfs.quiet.slides', I18n.t('gfs.quiet.slides', { extension: I18n.t('extension.diapositives.name') })]);
    return texts.map(([key, text]) => ({ key, length: text.length, text }));
  });
  const tooLong = worst.filter(entry => entry.length > 240 || /[{}]/.test(entry.text) || entry.text === entry.key);
  check(`[${lang}] les ${worst.length} phrases de refus, avec les nombres et le nom de feuille les plus longs, tiennent en 240 signes, sans accolade restée dans le texte`, tooLong.length === 0, tooLong);
  await o.context.close();
}

await t.finish();
