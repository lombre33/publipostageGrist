// Bibliothèque du banc de charge (dev-tests/load-tests.mjs) : ouvre le VRAI widget (index.html servi tel quel) dans Chromium à la taille du panneau d'Antoine (700x400), avec le faux Grist
// de dev-tests/grist-stub.js, un document en volume fabriqué avant l'init (dev-tests/load-doc.js, description posée dans window.__LOAD_SPEC), le miroir hors ligne des CDN
// (dev-tests/.offline-cache, voir offline-deps.sh) et des compteurs de ce que le widget lit et écrit. Rien n'est écrit dans le dépôt : la page de test est servie à la volée.
import { createServer } from 'node:http';
import { readFile, stat, mkdir, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

export const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const CACHE = join(ROOT, 'dev-tests', '.offline-cache');
export const sleep = ms => new Promise(r => setTimeout(r, ms));
// Une vraie modification du document ouvert : son nom change à la frappe, comme quand une personne le retape (ASCII : le Chromium des essais ne sait pas nommer un téléchargement accentué, il propose « download ») (le texte reste le même, les comparaisons de contenu tiennent). Le document devient « à enregistrer ».
// À poser après un import (déjà enregistré sous le nom de son fichier) et enregistrement automatique coupé (open({ storage: { pp_autosave_enabled: 'false' } })), pour qu'il reste à enregistrer.
export const makeUnsaved = async page => { await page.evaluate(() => { const el = document.getElementById('template-name'); el.value = (el.value || 'document') + ' edit'; el.dispatchEvent(new Event('input', { bubbles: true })); }); await sleep(250); };

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
};

let server = null;
let BASE = null;
async function startServer(port) {
  if (server) return BASE;
  const indexHtml = await readFile(join(ROOT, 'index.html'), 'utf8');
  const harness = indexHtml.replace('<script src="https://docs.getgrist.com/grist-plugin-api.js"></script>', '<script src="dev-tests/grist-stub.js"></script>');
  server = createServer(async (req, res) => {
    try {
      const urlPath = decodeURIComponent(req.url.split('?')[0]);
      if (urlPath === '/_load.html') { res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store' }); res.end(harness); return; }
      const filePath = join(ROOT, normalize(urlPath).replace(/^(\.\.[/\\])+/, ''));
      if (!filePath.startsWith(ROOT)) { res.writeHead(403).end(); return; }
      const info = await stat(filePath);
      const target = info.isDirectory() ? join(filePath, 'index.html') : filePath;
      res.writeHead(200, { 'Content-Type': MIME[extname(target)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(await readFile(target));
    } catch { res.writeHead(404).end('not found'); }
  });
  await new Promise((ok, ko) => server.listen(port, '127.0.0.1', ok).on('error', ko));
  BASE = `http://127.0.0.1:${port}`;
  return BASE;
}
export async function stopServer() { if (server) { await new Promise(r => server.close(r)); server = null; } }

const OFFLINE = existsSync(join(CACHE, 'umd'));
if (!OFFLINE) throw new Error('miroir hors ligne absent : bash dev-tests/offline-deps.sh');
const UMD_ROUTES = [
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/pdfmake@[\d.]+\/build\/pdfmake\.min\.js$/, 'umd/pdfmake.min.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/pdfmake@[\d.]+\/build\/vfs_fonts\.js$/, 'umd/vfs_fonts.min.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/pdfjs-dist@[\d.]+\/build\/pdf\.min\.js$/, 'umd/pdf.min.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/pdfjs-dist@[\d.]+\/build\/pdf\.worker\.min\.js$/, 'umd/pdf.worker.min.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/jszip@[\d.]+\/dist\/jszip\.min\.js$/, 'umd/jszip.min.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/pdf-lib@[\d.]+\/dist\/pdf-lib\.min\.js$/, 'umd/pdf-lib.min.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/docx@.*$/, 'umd/docx.iife.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/exceljs@[\d.]+\/dist\/exceljs\.min\.js$/, 'umd/exceljs.min.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/qrcode-generator@[\d.]+\/(?:dist\/)?qrcode\.js$/, 'umd/qrcode.min.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/marked@[\d.]+\/marked\.min\.js$/, 'umd/marked.min.js'],
].filter(([, rel]) => existsSync(join(CACHE, rel)));

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || '/opt/node22/lib/node_modules/playwright');

// open({ spec, width, height, port, theme, lang }) -> { page, errors, stats(), resetStats(), ready, close }
//   spec : la description du document (voir dev-tests/load-doc.js). `ready` : millisecondes depuis le début de la navigation jusqu'à « Widget prêt. ».
//   onPage(page, context) : appelé dès que la page existe, avant sa première navigation (pour écouter les requêtes du chargement, par exemple).
export async function open({ spec = {}, width = 700, height = 400, port = Number(process.env.LOAD_PORT || 8971), theme = 'light', lang = 'fr', acceptDownloads = true, settleMs = 2500, onPage = null, storage = null } = {}) {
  const base = await startServer(port);
  const browser = await chromium.launch({ args: ['--no-sandbox', '--font-render-hinting=none', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
  const context = await browser.newContext({ bypassCSP: true, viewport: { width, height }, colorScheme: theme === 'dark' ? 'dark' : 'light', acceptDownloads });
  const page = await context.newPage();
  if (onPage) await onPage(page, context);
  const errors = [];
  const dialogs = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console.error: ' + m.text()); });
  page.on('dialog', async d => { dialogs.push({ type: d.type(), message: d.message() }); await d.accept(d.type() === 'prompt' ? 'Test' : undefined); });
  for (const [re, rel] of UMD_ROUTES) {
    await page.route(re, async route => route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', headers: { 'Access-Control-Allow-Origin': '*' }, body: await readFile(join(CACHE, rel), 'utf8') }));
  }
  // Le hash SRI de js/pdf-export.js ne peut pas être satisfait par un miroir local (comme dans dev-tests/run-headless.mjs) : neutralisé ici seulement.
  await page.addInitScript(() => { Object.defineProperty(HTMLScriptElement.prototype, 'integrity', { configurable: true, get: () => '', set: () => {} }); });
  await page.route('**://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.route('**://fonts.gstatic.com/**', route => route.fulfill({ status: 200, body: '' }));
  await page.route('**://docs.getgrist.com/**', route => route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  await page.addInitScript(({ theme, lang }) => {
    try { localStorage.setItem('pp_theme', theme); localStorage.setItem('pp_lang', lang); } catch (e) { /* stockage refusé : réglages par défaut */ }
  }, { theme, lang });
  // Des réglages du navigateur posés avant le chargement (ex. { pp_autosave_enabled: 'false' } : l'enregistrement automatique coupé, pour qu'une modification reste « à enregistrer »).
  if (storage) await page.addInitScript(values => { try { for (const [k, v] of Object.entries(values)) localStorage.setItem(k, v); } catch (e) { /* stockage refusé */ } }, storage);
  await page.addInitScript(s => { window.__LOAD_SPEC = s; }, spec);
  await page.addInitScript({ content: await readFile(join(ROOT, 'dev-tests', 'load-doc.js'), 'utf8') });
  const t0 = Date.now();
  await page.goto(`${base}/_load.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof EditorCore !== 'undefined' && EditorCore.getEditor && EditorCore.getEditor(), null, { timeout: 120000 });
  await page.waitForFunction(() => { const el = document.getElementById('status-msg'); return !!el && /prêt|ready/i.test(el.textContent || ''); }, null, { timeout: 180000 });
  const wall = Date.now() - t0;
  const ready = await page.evaluate(() => window.__LOAD.readyAt);
  const seedMs = await page.evaluate(() => window.__LOAD.seedMs);
  await page.evaluate(() => { document.getElementById('editor-container').classList.add('a4-preview'); });
  // « Widget prêt. » vient avant la fin des lectures différées de l'ouverture (passe exacte du schéma, vérifications de renommage) et le premier rendu de l'éditeur : taper trop tôt perd des touches.
  await sleep(settleMs);
  return {
    browser, context, page, errors, dialogs, ready, seedMs, wall,
    stats: () => page.evaluate(() => window.__LOAD.snapshot()),
    resetStats: () => page.evaluate(() => window.__LOAD.reset()),
    heapMb: () => page.evaluate(() => { try { gc(); } catch (e) { /* --expose-gc absent */ } return Math.round(performance.memory.usedJSHeapSize / 1048576 * 10) / 10; }),
    close: async () => { await browser.close(); },
  };
}

// ---- Fabrication des descriptions de documents ----
// Le mélange de types d'un tableau : Texte, Nombre, Entier, Date, Oui/Non, Choix, Choix multiple, plus une Référence et une Liste de références vers `refs[i]` s'il y en a.
const MIX = ['Text', 'Text', 'Numeric', 'Int', 'Date', 'Bool', 'Choice', 'ChoiceList', 'Text', 'Numeric'];
const CHOICES = ['Alpha', 'Bêta', 'Gamma', 'Delta', 'Epsilon', 'Zêta', 'Êta', 'Thêta'];
export function columnsMix(n, { refs = [], prefix = 'Col' } = {}) {
  const cols = [];
  for (let c = 0; c < n; c++) {
    let type = MIX[c % MIX.length];
    if (refs.length && c % 11 === 5) type = 'Ref:' + refs[(c / 11 | 0) % refs.length];
    else if (refs.length && c % 11 === 9) type = 'RefList:' + refs[(c / 11 | 0) % refs.length];
    const col = { id: prefix + String(c + 1).padStart(3, '0'), type };
    if (type === 'Choice' || type === 'ChoiceList') col.choices = CHOICES;
    cols.push(col);
  }
  return cols;
}
// tables : n tables de `cols` colonnes et `rows` lignes (les Références visent la table suivante, si elle existe).
export function tablesSpec({ tables, cols, rows, prefix = 'Table', refs = true }) {
  const ids = Array.from({ length: tables }, (_, i) => prefix + String(i + 1).padStart(2, '0'));
  return ids.map((id, i) => ({ id, rows: typeof rows === 'function' ? rows(i) : rows, columns: columnsMix(typeof cols === 'function' ? cols(i) : cols, { refs: refs && ids.length > 1 ? [ids[(i + 1) % ids.length]] : [] }) }));
}

// ---- Mesures et compte rendu ----
export class Report {
  constructor(title) { this.title = title; this.rows = []; this.notes = []; }
  // rec(section, name, value, { unit, budget, note }) : `budget` = la valeur au-delà de laquelle la mesure est signalée (LENT) ; `ok: false` = CASSE.
  rec(section, name, value, { unit = 'ms', budget = null, ok = null, note = '' } = {}) {
    let verdict = '';
    if (ok === false) verdict = 'CASSE';
    else if (budget != null && value > budget) verdict = 'LENT';
    const row = { section, name, value: typeof value === 'number' ? Math.round(value * 100) / 100 : value, unit, budget, verdict, note };
    this.rows.push(row);
    const shown = typeof row.value === 'number' ? row.value.toLocaleString('fr-FR') : String(row.value);
    console.log(`  ${verdict ? verdict.padEnd(5) : 'ok   '} ${section} | ${name} : ${shown}${unit ? ' ' + unit : ''}${budget != null ? ' (budget ' + budget + ')' : ''}${note ? ' - ' + note : ''}`);
    return row;
  }
  note(text) { this.notes.push(text); console.log('  ... ' + text); }
  async save(file) { await mkdir(resolve(file, '..'), { recursive: true }); await writeFile(file, JSON.stringify({ title: this.title, rows: this.rows, notes: this.notes }, null, 1)); }
  get flagged() { return this.rows.filter(r => r.verdict); }
}

// Temps d'une fonction exécutée dans la page : `await timed(page, 'code JS qui renvoie une promesse ou une valeur', arg)` -> { ms, value }.
export async function timed(page, code, arg) {
  return page.evaluate(async ({ code, arg }) => {
    const fn = new Function('arg', 'return (async () => { ' + code + ' })()');
    const t0 = performance.now();
    const value = await fn(arg);
    return { ms: performance.now() - t0, value };
  }, { code, arg });
}
// Idem, plus le temps jusqu'à la prochaine image peinte (deux requestAnimationFrame) : ce que la personne attend vraiment.
export async function timedPaint(page, code, arg) {
  return page.evaluate(async ({ code, arg }) => {
    const fn = new Function('arg', 'return (async () => { ' + code + ' })()');
    const t0 = performance.now();
    const value = await fn(arg);
    const tWork = performance.now() - t0;
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    return { ms: performance.now() - t0, workMs: tWork, value };
  }, { code, arg });
}

// ---- Gestes à la vraie souris ----
export const center = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; }, sel);
export async function click(page, sel) {
  const c = await center(page, sel);
  if (!c) throw new Error('introuvable : ' + sel);
  await page.mouse.move(c.x - 20, c.y); await page.mouse.move(c.x, c.y, { steps: 3 }); await sleep(50);
  await page.mouse.click(c.x, c.y);
}
export async function hoverRow(page, parentSel, rowSel) {
  const p = await center(page, parentSel);
  await page.mouse.move(p.x - 25, p.y); await page.mouse.move(p.x, p.y, { steps: 4 }); await sleep(600);
  // Un menu qui défile (`.v2-hover-flyout-scrollable` : « Titre », « Type d'export ») ne montre pas toutes ses lignes à la fois : celle qu'on vise est amenée dans sa boîte, comme le fait la molette.
  await page.evaluate((sel) => { const el = document.querySelector(sel); if (el && el.closest('.v2-hover-flyout-scrollable')) el.scrollIntoView({ block: 'nearest' }); }, rowSel);
  const r = await center(page, rowSel);
  if (!r || !r.w) throw new Error('ligne introuvable ou masquée : ' + rowSel); // une ligne masquée (type d'export autre) a un cadre vide : jamais cliquer en (0, 0)
  const hiddenStill = await page.evaluate((sel) => getComputedStyle(document.querySelector(sel)).visibility === 'hidden', rowSel);
  if (hiddenStill) throw new Error('ligne introuvable ou masquée : ' + rowSel);
  // Un menu large qui s'étend à côté de son bouton (`data-hover-grace`) : on descend d'abord dans le menu, sous le bouton, puis on va à la ligne sans en sortir.
  const wide = await page.evaluate((sel) => !!document.querySelector(sel).closest('.v2-hover-group[data-hover-grace]'), rowSel);
  if (wide) {
    await page.mouse.move(p.x, r.y, { steps: 6 });
    await page.mouse.move(r.x, r.y, { steps: 6 }); await sleep(200);
    return r;
  }
  const inRow = Math.min(Math.max(p.x, r.x - r.w / 2 + 6), r.x + r.w / 2 - 6);
  await page.mouse.move(inRow, p.y + 10, { steps: 2 });
  await page.mouse.move(inRow, r.y, { steps: 6 });
  await page.mouse.move(r.x, r.y, { steps: 4 }); await sleep(200);
  return r;
}
// Le menu « Type d'export » en deux volets (audit d'interface du 23/12, n° 9) : une variante (PDF protégé, Markdown (modèle), HTML (contenu à coller)…) n'est montrée que quand sa famille est
// choisie dans le volet de gauche. Le geste de la personne est en deux temps, et l'essai le fait comme elle : un vrai clic sur la famille, puis la variante. Une ligne invisible garde sa place
// (`visibility: hidden`) : sans ce premier clic, la souris tomberait sur la variante d'une autre famille. Rend le sélecteur de la famille à cliquer d'abord, ou null.
export const exportFamilyToOpen = (page, rowSel) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  const group = el && el.closest('#v2-export-variants > .v2-export-variant-group[hidden]');
  return group ? '#v2-export-families .v2-hover-row[data-export-family="' + group.dataset.exportFor.split(' ')[0] + '"]' : null;
}, rowSel);
export async function clickHoverRow(page, parentSel, rowSel) {
  const family = await exportFamilyToOpen(page, rowSel);
  if (family) {
    const f = await hoverRow(page, parentSel, family);
    await page.mouse.click(f.x, f.y);
    await sleep(250);
    // Une famille grisée (Markdown ou HTML dans une grille) ne s'ouvre pas : le geste de la personne s'arrête là, sur la ligne grisée, et rien n'est choisi.
    if (await exportFamilyToOpen(page, rowSel)) return;
  }
  const r = await hoverRow(page, parentSel, rowSel);
  await page.mouse.click(r.x, r.y);
}

// Ligne courante comme grist.onRecord la livre (valeurs brutes du faux Grist : une Référence vaut son identifiant).
export async function fire(page, table, rowId) {
  await page.evaluate(({ table, rowId }) => {
    const stub = window.__gristStub;
    const row = stub.getRow(table, rowId);
    const rec = { id: rowId };
    Object.keys(stub.state.columns[table] || {}).forEach(col => {
      let value = row[col];
      if (Array.isArray(value) && value[0] === 'L') value = value.slice(1);
      rec[col] = value;
    });
    stub.fireRecord(rec, table);
  }, { table, rowId });
  await sleep(250);
}

// Choisit un modèle dans la liste (vraie souris) : ouvre la liste si besoin, clique sa ligne (défile jusqu'à elle).
export async function pickTemplate(page, name) {
  const open = await page.evaluate(() => { const p = document.querySelector('.tts-popup'); return !!p && getComputedStyle(p).display !== 'none' && p.getBoundingClientRect().height > 0; });
  if (!open) { await click(page, '.tts-trigger'); await sleep(350); }
  const pos = await page.evaluate(n => {
    const row = Array.from(document.querySelectorAll('.tts-popup .tts-row-leaf')).find(e => e.querySelector('.tts-row-label').textContent.replace(/ ★| 📌/g, '').trim() === n);
    if (!row) return null;
    row.scrollIntoView({ block: 'nearest' });
    const b = row.getBoundingClientRect();
    return { x: b.left + 60, y: b.top + b.height / 2 };
  }, name);
  if (!pos) throw new Error('modèle introuvable dans la liste : ' + name);
  await page.mouse.move(pos.x, pos.y); await sleep(80); await page.mouse.click(pos.x, pos.y);
  await sleep(700);
  return page.evaluate(() => Templates.getCurrentId());
}
export async function status(page) { return page.evaluate(() => (document.getElementById('status-msg') || {}).textContent || ''); }
export async function mode(page, which) { await click(page, which === 'read' ? '#btn-mode-read' : '#btn-mode-edit'); await sleep(900); }

// ---- Exports : le fichier téléchargé est enregistré dans OUT_DIR puis mesuré ----
export const OUT_DIR = process.env.LOAD_OUT || '/tmp/pp-load-out';
export async function downloadOf(page, name, action, timeout = 600000) {
  await mkdir(OUT_DIR, { recursive: true });
  const t0 = Date.now();
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout }), action()]);
  const file = join(OUT_DIR, name + extname(dl.suggestedFilename()));
  await dl.saveAs(file);
  return { file, suggested: dl.suggestedFilename(), size: (await stat(file)).size, ms: Date.now() - t0 };
}
export async function confirmDialog(page) {
  await page.waitForSelector('#pp-dialog-modal .var-modal-primary', { state: 'visible', timeout: 30000 });
  await sleep(250);
  await click(page, '#pp-dialog-modal .var-modal-primary');
}
// Le type d'export (survol du bouton à gauche d'« Exporter », menu « Type d'export ») : PDF, Word, Excel ou Markdown, choisi à la vraie souris. Le menu « Exporter » (survol du bouton) ne liste que
// des options de lignes et de classeur, celles du type choisi : une seule ligne, toutes les lignes de la vue (ZIP), un seul PDF, l'assemblage pour le PDF ; une seule ligne, ZIP pour Word et Markdown ; une
// seule ligne, ZIP, un seul classeur pour Excel. Une option se coche à la vraie souris (rien ne s'exporte), et le bouton Exporter lance l'option cochée dans le type choisi.
export const EXPORT_TYPE_ROW = type => `#v2-quality-flyout .v2-hover-row[data-export-type="${type}"]`;
export async function chooseExportType(page, type) {
  if (await page.evaluate(() => document.getElementById('v2-export-type').value) === type) return;
  await clickHoverRow(page, '#v2-btn-quality', EXPORT_TYPE_ROW(type));
  await sleep(150);
  const now = await page.evaluate(() => document.getElementById('v2-export-type').value);
  if (now !== type) throw new Error(`type d'export « ${type} » non choisi (${now})`);
}
export const EXPORT_LINES_ROW = lines => `#v2-export-pdf-flyout .v2-hover-row[data-export-lines="${lines}"]`;
export async function chooseExportLines(page, lines) {
  await clickHoverRow(page, '#btn-export-pdf', EXPORT_LINES_ROW(lines));
  await sleep(150);
  const ticked = await page.evaluate(() => Array.from(document.querySelectorAll('#v2-export-pdf-flyout .v2-hover-row[data-export-lines][aria-checked="true"]')).map(row => row.dataset.exportLines).join());
  if (ticked !== lines) throw new Error(`option de lignes « ${lines} » non cochée (${ticked})`);
}
// Les neuf exports d'avant, chacun = un type et une option de lignes (les lignes d'avant ne sont plus montrées, cf. #v2-export-legacy-rows), les deux du Markdown (md, mdZip) et ceux du HTML
// (le fichier à déposer : html, htmlZip ; le contenu à coller : htmlFragment, htmlFragmentZip).
export const EXPORT_KINDS = {
  pdf: ['pdf', 'one'], pdfZip: ['pdf', 'zip'], pdfMerged: ['pdf', 'merged'], pdfSheets: ['pdf', 'sheets'],
  pdfArchive: ['pdfArchive', 'one'], pdfArchiveZip: ['pdfArchive', 'zip'], pdfArchiveMerged: ['pdfArchive', 'merged'], // « PDF/A (archivage) » : une ligne, ZIP, PDF unique
  docx: ['docx', 'one'], docxZip: ['docx', 'zip'],
  odf: ['odf', 'one'], odfZip: ['odf', 'zip'], odsZip: ['odf', 'zip'], // « OpenDocument » : un .odt, ou une archive de .odt (un .ods, ou une archive de .ods, quand le modèle est une grille)
  xlsx: ['xlsx', 'one'], xlsxZip: ['xlsx', 'zip'], xlsxSingle: ['xlsx', 'workbook'],
  md: ['md', 'one'], mdZip: ['md', 'zip'],
  html: ['html', 'one'], htmlZip: ['html', 'zip'], htmlFragment: ['htmlFragment', 'one'], htmlFragmentZip: ['htmlFragment', 'zip'],
  png: ['png', 'one'], pngZip: ['png', 'zip'], // « Image PNG » : une image par page, une archive ZIP d'images pour toutes les lignes
};
// Lance un de ces exports comme la personne : le type au menu « Type d'export », l'option au menu « Exporter », puis le bouton Exporter (vrai clic). Le choix de lignes est remis à
// « une seule ligne » aussitôt après (la liste cachée seulement : la coche se met à jour au prochain survol), de sorte qu'un clic suivant sur le bouton exporte la ligne affichée comme avant.
// Le module des choix gardés par modèle (js/export-choices.js) suit cette liste : il en est averti, sans quoi il rendrait « toutes les lignes » à la prochaine ouverture du modèle.
export async function startExport(page, kind) {
  const [type, lines] = EXPORT_KINDS[kind];
  await chooseExportType(page, type);
  await chooseExportLines(page, lines);
  await click(page, '#btn-export-pdf');
  await page.evaluate(() => {
    document.getElementById('v2-export-lines').value = 'one';
    if (typeof ExportChoices !== 'undefined') ExportChoices.remember('v2-export-lines', 'one');
  });
}
export const EXPORT_ROWS = {
  pdfZip: 'pdfZip', pdfMerged: 'pdfMerged', pdfArchiveZip: 'pdfArchiveZip', pdfArchiveMerged: 'pdfArchiveMerged', pdfSheets: 'pdfSheets', // « Assemblage avant impression » : la fenêtre de réglage tient lieu de confirmation
  docxZip: 'docxZip', odfZip: 'odfZip', odsZip: 'odsZip', xlsxZip: 'xlsxZip', xlsxSingle: 'xlsxSingle', mdZip: 'mdZip', htmlZip: 'htmlZip', htmlFragmentZip: 'htmlFragmentZip', pngZip: 'pngZip',
};
export async function exportBatchOf(page, kind, name, { timeout = 900000 } = {}) {
  return downloadOf(page, name, async () => {
    await startExport(page, EXPORT_ROWS[kind]);
    if (kind === 'pdfSheets') { await page.waitForSelector('#pp-sheets-modal .var-modal-primary', { state: 'visible', timeout: 30000 }); await sleep(250); await click(page, '#pp-sheets-modal .var-modal-primary'); }
    else await confirmDialog(page);
  }, timeout);
}
