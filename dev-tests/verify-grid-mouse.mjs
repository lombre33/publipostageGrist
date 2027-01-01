#!/usr/bin/env node
// Mode grille (js/grid-editor.js) à la VRAIE souris et au vrai clavier (page.mouse / page.keyboard, Node/Playwright), à la taille du panneau Grist d'Antoine (~700x400),
// en thème clair puis sombre. dev-tests/scenarios-grid.js (groupe « grid ») vérifie la logique DANS la page avec des évènements synthétiques ; une page.evaluate ne
// déclenche ni un geste « trusted », ni le survol d'un menu, ni la molette, ni une vraie frappe : c'est ici qu'on s'assure que
//   - « + » puis « Nouvelle grille » se choisit à la souris et la grille tient dans le panneau (bandeaux visibles, pas recouverts) ;
//   - tirer le trait d'une colonne ou d'une ligne marche au vrai pointeur : aperçu en direct, info-bulle de la taille, UNE transaction, un seul Annuler (Ctrl+Z) ;
//   - cliquer une lettre, un numéro ou le coin sélectionne ; Tab, flèches, Ctrl+A et Suppr se comportent comme dans un tableur et ne sortent jamais du tableau ;
//   - les bandeaux restent collés au défilement (molette, vertical et horizontal) et la barre de la case reste dans le panneau ;
//   - les textes des bandeaux, leur état « sélectionné » et le cadre de la case courante tiennent les contrastes de la charte (F5), clair et sombre.
// Lancé par run-headless.mjs (groupe Node « gridMouse », cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-grid-mouse.mjs
import { createServer } from 'node:http';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, resolve, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const CACHE = join(ROOT, 'dev-tests', '.offline-cache');
const PORT = Number(process.env.GRID_MOUSE_PORT || 8909);
const WIDTH = 700;
const HEIGHT = 400;
// Hauteur de départ d'une ligne de grille neuve (marges « Compact », js/grid-editor.js:COMPACT_ROW_HEIGHT_PX) ; 28 avant le 01/12.
const START_ROW = 23;

// Même régénération du harnais et même miroir hors-ligne que dev-tests/verify-read-mode-mouse.mjs.
async function regenerateHarness() {
  const html = await readFile(join(ROOT, 'index.html'), 'utf8');
  const stubbed = html.replace(
    '<script src="https://docs.getgrist.com/grist-plugin-api.js"></script>',
    '<script src="dev-tests/grist-stub.js"></script>'
  );
  await writeFile(join(ROOT, '_test-harness.html'), stubbed);
}
await regenerateHarness();

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
};
const server = createServer(async (req, res) => {
  try {
    const urlPath = decodeURIComponent(req.url.split('?')[0]);
    const filePath = join(ROOT, normalize(urlPath).replace(/^(\.\.[/\\])+/, ''));
    if (!filePath.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    const info = await stat(filePath);
    const target = info.isDirectory() ? join(filePath, 'index.html') : filePath;
    const body = await readFile(target);
    res.writeHead(200, { 'Content-Type': MIME[extname(target)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  } catch { res.writeHead(404).end('not found'); }
});
await new Promise((ok, ko) => server.listen(PORT, '127.0.0.1', ok).on('error', ko));
const BASE = `http://127.0.0.1:${PORT}`;

const OFFLINE = existsSync(join(CACHE, 'umd'));
const UMD_ROUTES = OFFLINE ? [
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/pdfmake@[\d.]+\/build\/pdfmake\.min\.js$/, 'umd/pdfmake.min.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/pdfmake@[\d.]+\/build\/vfs_fonts\.js$/, 'umd/vfs_fonts.min.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/pdfjs-dist@[\d.]+\/build\/pdf\.min\.js$/, 'umd/pdf.min.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/pdfjs-dist@[\d.]+\/build\/pdf\.worker\.min\.js$/, 'umd/pdf.worker.min.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/jszip@[\d.]+\/dist\/jszip\.min\.js$/, 'umd/jszip.min.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/pdf-lib@[\d.]+\/dist\/pdf-lib\.min\.js$/, 'umd/pdf-lib.min.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/docx@.*$/, 'umd/docx.iife.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/exceljs@[\d.]+\/dist\/exceljs\.min\.js$/, 'umd/exceljs.min.js'],
].filter(([, rel]) => rel !== 'umd/exceljs.min.js' || existsSync(join(CACHE, rel))) : [];
if (!OFFLINE) console.log('[verify-grid-mouse] miroir hors-ligne absent (dev-tests/offline-deps.sh) - les CDN seront appelés en direct.');

const require = createRequire(import.meta.url);
const { chromium } = require('/opt/node22/lib/node_modules/playwright');

let total = 0, failures = 0;
function check(name, pass, notes) {
  total++;
  if (pass) console.log('  ok   - ' + name);
  else { failures++; console.log('  FAIL - ' + name + (notes !== undefined ? ' (' + JSON.stringify(notes) + ')' : '')); }
}

const browser = await chromium.launch({ args: ['--no-sandbox', '--font-render-hinting=none'] });
const pageErrors = [];

async function openWidget(colorScheme) {
  const context = await browser.newContext({ bypassCSP: true, viewport: { width: WIDTH, height: HEIGHT }, colorScheme });
  const page = await context.newPage();
  page.on('pageerror', e => { pageErrors.push(e.message); console.log('[pageerror]', e.message); });
  page.on('dialog', d => { d.accept().catch(() => {}); });
  if (OFFLINE) {
    for (const [re, rel] of UMD_ROUTES) {
      await page.route(re, async route => route.fulfill({
        status: 200, contentType: 'text/javascript; charset=utf-8',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: await readFile(join(CACHE, rel), 'utf8'),
      }));
    }
    await page.addInitScript(() => {
      Object.defineProperty(HTMLScriptElement.prototype, 'integrity', { configurable: true, get: () => '', set: () => {} });
    });
    await page.route('**://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await page.route('**://fonts.gstatic.com/**', route => route.fulfill({ status: 200, body: '' }));
  }
  await page.goto(`${BASE}/_test-harness.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof EditorCore !== 'undefined' && EditorCore.getEditor && EditorCore.getEditor(), null, { timeout: 60000 });
  await page.waitForFunction(() => {
    const el = document.getElementById('status-msg');
    return !!el && /prêt|ready/i.test(el.textContent || '');
  }, null, { timeout: 90000 });
  return { context, page };
}

// Centre d'un élément et est-il entièrement dans le panneau ?
async function boxOf(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height,
      inViewport: r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight };
  }, selector);
}

// Vrai geste : la souris rejoint le centre en quelques pas (survol compris) puis clique.
async function realClick(page, selector) {
  const b = await boxOf(page, selector);
  if (!b) return null;
  await page.mouse.move(b.x - 6, b.y, { steps: 2 });
  await page.mouse.move(b.x, b.y, { steps: 3 });
  await page.mouse.click(b.x, b.y);
  return b;
}

// Tire à la vraie souris d'un point à un autre : appuyé, déplacé en `steps` pas, `during` lu AVANT le relâcher, puis relâché.
async function realDrag(page, from, to, during) {
  await page.mouse.move(from.x, from.y, { steps: 3 });
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  const live = during ? await during() : null;
  await page.mouse.up();
  await page.waitForTimeout(150);
  return live;
}

const gridState = page => page.evaluate(() => {
  const ed = EditorCore.getEditor();
  const doc = ed.state.doc;
  const table = doc.child(0);
  const widths = [];
  table.firstChild.forEach(cell => widths.push(cell.attrs.colwidth && cell.attrs.colwidth[0]));
  const heights = [];
  table.forEach(row => heights.push(row.attrs.rowHeight));
  const sel = ed.state.selection;
  let selected = 0;
  if (sel.forEachCell) sel.forEachCell(() => { selected++; });
  const insideTable = !!sel.$anchorCell || (sel.$from.depth >= 1 && sel.$from.node(1).type.name === 'table');
  return {
    rows: table.childCount, cols: table.firstChild.childCount, widths, heights, text: doc.textContent, selected, insideTable,
    cellsByWidth: (() => { const col0 = new Set(); table.forEach(row => col0.add(String(row.child(0).attrs.colwidth))); return Array.from(col0); })(),
  };
});

// Contraste WCAG de deux couleurs CSS « rgb(...) » (le fond rgba(0,0,0,0) d'un parent est remonté par `backdrop`).
const CONTRAST_FN = `(a, b) => {
  const parse = c => (c.match(/[\\d.]+/g) || []).slice(0, 3).map(Number);
  const lum = ([r, g, bl]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(bl); };
  const la = lum(parse(a)), lb = lum(parse(b));
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}`;

// « + » puis « Nouvelle grille » à la vraie souris : une grille de départ toute neuve (le menu s'ouvre au survol, l'entrée y est de tout widget).
// Une grille modifiée et pas enregistrée ouvre d'abord « Modifications non enregistrées » (retour d'Antoine du 01/10) : ce test repart à zéro, il clique « Abandonner ».
async function freshGrid(page) {
  const newBtn = await boxOf(page, '#btn-new');
  await page.mouse.move(newBtn.x, newBtn.y, { steps: 3 });
  await page.waitForTimeout(350);
  const entry = await boxOf(page, '#v2-btn-new-grid');
  await page.mouse.move(entry.x, entry.y, { steps: 4 });
  await page.mouse.click(entry.x, entry.y);
  await page.waitForTimeout(250);
  const discard = await page.evaluate(() => {
    const ov = document.getElementById('pp-dialog-modal');
    if (!ov || getComputedStyle(ov).display === 'none') return null;
    const button = Array.from(ov.querySelectorAll('.pp-modal-actions button')).filter(b => !b.hidden).find(b => b.textContent === 'Ne pas enregistrer');
    if (!button) return null;
    const r = button.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  if (discard) {
    await page.mouse.move(discard.x - 10, discard.y, { steps: 2 });
    await page.mouse.click(discard.x, discard.y);
  }
  await page.waitForFunction(() => GridEditor.isActive() && document.querySelectorAll('.v2-grid-colhead').length > 0, null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(400);
  await page.mouse.move(WIDTH - 10, HEIGHT - 10); // hors du menu
  return entry;
}

// Un clic réel exige que la cible soit DANS le panneau : sinon page.mouse clique dans le vide et le test échouerait pour une mauvaise raison.
// Le centre d'abord ; la pastille de zoom (#pp-page-zoom) couvrait le coin bas droit du panneau (jusqu'au 11/12 : elle est maintenant au coin haut droit, le geste reste prudent) et la dernière case d'une grille défilée jusqu'au bout passe
// dessous (son centre tombe sur le pourcentage) : elle se vise alors sur son côté gauche, que la pastille laisse libre.
async function clickInPanel(page, selector, label) {
  const b = await boxOf(page, selector);
  const at = b && await page.evaluate(({ sel, box }) => {
    const el = document.querySelector(sel);
    const reached = p => { const top = document.elementFromPoint(p.x, p.y); return !!top && el.contains(top); };
    return [{ x: box.x, y: box.y }, { x: box.left + box.w / 4, y: box.y }, { x: box.left + 10, y: box.y }].find(reached) || null;
  }, { sel: selector, box: b });
  if (!b || !b.inViewport || !at) { check(`${label} : ${selector} est sous le pointeur, dans le panneau (cible d'un vrai clic)`, false, { b, at }); return null; }
  await page.mouse.move(at.x - 6, at.y, { steps: 2 });
  await page.mouse.click(at.x, at.y);
  return b;
}

const rowHeightNow = (page, i) => page.evaluate(n => document.querySelectorAll('.tiptap table > tbody > tr')[n].getBoundingClientRect().height, i);

async function runTheme(theme) {
  const label = theme === 'dark' ? 'sombre' : 'clair';
  console.log(`\n=== Mode grille à la vraie souris, ${WIDTH}x${HEIGHT}, thème ${label} ===`);
  const { context, page } = await openWidget(theme);

  // 1) « + » puis « Nouvelle grille » à la souris.
  const entry = await freshGrid(page);
  check(`${label} - le menu « + » montre « Nouvelle grille » (sans rien dans l'adresse), dans le panneau`, !!entry && entry.inViewport && entry.w > 0, entry);
  const start = await gridState(page);
  check(`${label} - vrai clic sur « Nouvelle grille » : une grille de 15 lignes x 6 colonnes de 100 px, lignes de ${START_ROW} px (marges « Compact » de départ)`,
    start.rows === 15 && start.cols === 6 && start.widths.every(w => w === 100) && start.heights.every(h => h === START_ROW), start);
  // « Tout paraît gros comparé à un Gsheet » (Antoine, 01/12) : à 700x400 la grille neuve montrait 6 lignes entières (28,9 px la ligne) ; en « Compact » (23 px) elle en montre 8.
  const fit = await page.evaluate(() => {
    const panel = document.getElementById('editor-container').getBoundingClientRect();
    const rows = Array.from(document.querySelectorAll('.tiptap table > tbody > tr'));
    const whole = rows.filter(tr => { const r = tr.getBoundingClientRect(); return r.top >= panel.top - 0.5 && r.bottom <= panel.bottom + 0.5; }).length;
    return { whole, row: Math.round(rows[1].getBoundingClientRect().height * 100) / 100, panelHeight: Math.round(panel.height), mark: document.querySelector('.tiptap table').getAttribute('data-cell-padding') };
  });
  check(`${label} - la grille neuve est compacte à l'écran : marque « compact », lignes de 23 px, au moins 7 lignes entières dans le panneau de ${WIDTH}x${HEIGHT} (6 avec les 28,9 px d'avant)`,
    fit.mark === 'compact' && Math.abs(fit.row - START_ROW) <= 0.3 && fit.whole >= 7, fit);

  // 2) Ce qui se voit dans le panneau : les bandeaux et la première case sont à portée de souris, rien ne les recouvre.
  const layout = await page.evaluate(() => {
    const hit = sel => { const el = document.querySelector(sel); const r = el.getBoundingClientRect(); const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { ok: !!top && el.contains(top), box: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] }; };
    const container = document.getElementById('editor-container').getBoundingClientRect();
    return { corner: hit('.v2-grid-corner'), col: hit('.v2-grid-colhead'), row: hit('.v2-grid-rowhead'), cell: hit('.tiptap table td'), container: [Math.round(container.left), Math.round(container.top), Math.round(container.width), Math.round(container.height)],
      a4: document.getElementById('editor-container').classList.contains('a4-preview'), sheet: getComputedStyle(document.querySelector('.v2-page-sheet')).boxShadow };
  });
  check(`${label} - le coin, la lettre A, le numéro 1 et la première case sont visibles et atteignables à la souris (rien ne les recouvre)`, layout.corner.ok && layout.col.ok && layout.row.ok && layout.cell.ok, layout);
  check(`${label} - aucune feuille A4 : pas de classe a4-preview, pas d'ombre de page`, !layout.a4 && layout.sheet === 'none', { a4: layout.a4, sheet: layout.sheet });
  // La languette du panneau du haut (#v2-bar-fold-tab, css/bar-fold.css) pend au milieu du haut du plan de travail, et une feuille plus étroite que le panneau est centrée comme elle : sans gris au-dessus de la grille
  // (la ligne de la languette y prend la hauteur de la languette), la lettre ou la poignée de largeur du milieu du bandeau serait toujours sous elle, hors de portée du pointeur. Vrai avant comme après un défilement.
  const foldTab = await page.evaluate(() => {
    const box = document.getElementById('editor-container');
    // Ce que le pointeur trouve au centre de `at` est `owner` ou l'un de ses enfants (l'étiquette d'une lettre laisse passer la souris : c'est la lettre qui reçoit le clic).
    const reach = (owner, at) => { const r = at.getBoundingClientRect(); const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!top && (owner === top || owner.contains(top)); };
    const state = () => {
      const tab = document.getElementById('v2-bar-fold-tab').getBoundingClientRect();
      const band = document.querySelector('.v2-grid-cols').getBoundingClientRect();
      const heads = Array.from(document.querySelectorAll('.v2-grid-colhead'));
      const handles = Array.from(document.querySelectorAll('.v2-grid-colhead .v2-grid-handle'));
      return { above: tab.bottom <= band.top + 0.5, tab: [Math.round(tab.left), Math.round(tab.top), Math.round(tab.right), Math.round(tab.bottom)], bandTop: Math.round(band.top),
        letters: heads.length, lettersReached: heads.filter(head => reach(head, head.querySelector('.v2-grid-label') || head)).length, handles: handles.length, handlesReached: handles.filter(handle => reach(handle, handle)).length };
    };
    const rest = state();
    box.scrollTop = 40;
    const scrolled = state();
    box.scrollTop = 0;
    return { rest, scrolled, scrollable: box.scrollHeight > box.clientHeight };
  });
  const foldOk = st => st.above && st.letters > 0 && st.lettersReached === st.letters && st.handles > 0 && st.handlesReached === st.handles;
  check(`${label} - la languette du panneau du haut pend au-dessus du bandeau des lettres : les ${foldTab.rest.letters} lettres et les ${foldTab.rest.handles} poignées de largeur restent à portée du pointeur, au repos comme grille défilée`, foldOk(foldTab.rest) && foldTab.scrollable && foldOk(foldTab.scrolled), foldTab);

  // 3) Tirer le trait entre A et B au vrai pointeur : aperçu en direct, info-bulle, UNE transaction, un seul Ctrl+Z. Le curseur est dans la case A1 (première ligne) :
  //    la barre de la case ne doit pas recouvrir le bandeau des lettres, sinon la poignée n'est plus atteignable.
  await clickInPanel(page, '.tiptap table tr:nth-child(1) td:nth-child(1)', `${label} - colonne`);
  await page.keyboard.type('Nom');
  await page.waitForTimeout(700); // hors du groupe d'historique de la frappe
  const handleA = await boxOf(page, '.v2-grid-colhead:nth-child(1) .v2-grid-handle');
  const covered = await page.evaluate(() => {
    const hits = sel => { const el = document.querySelector(sel); const r = el.getBoundingClientRect(); const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!top && (el === top || el.contains(top)); };
    const bar = document.querySelector('.v2-floating-toolbar.visible');
    return { handleA: hits('.v2-grid-colhead:nth-child(1) .v2-grid-handle'), letterC: hits('.v2-grid-colhead:nth-child(3)'), number1: hits('.v2-grid-rowhead:nth-child(1)'), bar: bar ? Array.from(bar.getBoundingClientRect().toJSON ? [bar.getBoundingClientRect().left, bar.getBoundingClientRect().top, bar.getBoundingClientRect().right, bar.getBoundingClientRect().bottom] : []) : null };
  });
  check(`${label} - le curseur dans la première ligne : la barre de la case ne recouvre ni la poignée A|B, ni la lettre C, ni le numéro 1`, covered.handleA && covered.letterC && covered.number1, covered);
  await page.evaluate(() => { window.__gridTx = 0; EditorCore.getEditor().on('transaction', ({ transaction }) => { if (transaction.docChanged) window.__gridTx++; }); });
  const liveCol = await realDrag(page, { x: handleA.x, y: handleA.y }, { x: handleA.x + 60, y: handleA.y }, () => page.evaluate(() => ({
    width: document.querySelector('.tiptap table col').getBoundingClientRect().width,
    head: document.querySelector('.v2-grid-colhead').getBoundingClientRect().width,
    tip: (document.querySelector('.v2-grid-tip') || {}).textContent || null,
    txDuring: window.__gridTx,
    cursor: getComputedStyle(document.body).cursor,
  })));
  const afterCol = await gridState(page);
  const txCol = await page.evaluate(() => window.__gridTx);
  check(`${label} - tirer le trait A|B de 60 px : la colonne passe à 160 px en direct, l'info-bulle l'annonce, rien n'est enregistré avant le relâcher`,
    liveCol && Math.abs(liveCol.width - 160) <= 1 && Math.abs(liveCol.head - 160) <= 1 && liveCol.tip === '160 px' && liveCol.txDuring === 0 && liveCol.cursor === 'col-resize', liveCol);
  check(`${label} - au relâcher : UNE transaction, toute la colonne A à 160 px, les autres colonnes inchangées`,
    txCol === 1 && afterCol.cellsByWidth.join() === '160' && afterCol.widths.slice(1).every(w => w === 100), { txCol, afterCol });
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(200);
  const undoneCol = await gridState(page);
  check(`${label} - un seul Ctrl+Z rend la colonne A à 100 px (et le texte saisi avant reste)`, undoneCol.cellsByWidth.join() === '100' && undoneCol.text === 'Nom', undoneCol);

  // 4) Tirer le trait sous le numéro 1 : hauteur de ligne ; plancher = la hauteur du texte ; Échap annule.
  await freshGrid(page);
  const handle1 = await boxOf(page, '.v2-grid-rowhead:nth-child(1) .v2-grid-handle');
  const liveRow = await realDrag(page, { x: handle1.x, y: handle1.y }, { x: handle1.x, y: handle1.y + 40 }, () => page.evaluate(() => ({
    height: document.querySelector('.tiptap table > tbody > tr').getBoundingClientRect().height,
    head: document.querySelector('.v2-grid-rowhead').getBoundingClientRect().height,
    tip: (document.querySelector('.v2-grid-tip') || {}).textContent || null,
    cursor: getComputedStyle(document.body).cursor,
  })));
  const afterRow = await gridState(page);
  const shownRow = await rowHeightNow(page, 0);
  check(`${label} - tirer le trait sous le 1 de 40 px : la ligne passe à ~63 px EN DIRECT (la vraie ligne, pas seulement le bandeau), l'info-bulle l'annonce, puis 63 px enregistrés`,
    Math.abs(liveRow.height - (START_ROW + 40)) <= 2 && Math.abs(liveRow.head - liveRow.height) <= 1.5 && /^\d+ px$/.test(liveRow.tip || '') && liveRow.cursor === 'row-resize'
      && afterRow.heights[0] >= START_ROW + 38 && afterRow.heights[0] <= START_ROW + 42 && afterRow.heights.slice(1).every(h => h === START_ROW) && Math.abs(shownRow - liveRow.height) <= 1.5, { liveRow, shownRow, heights: afterRow.heights.slice(0, 3) });
  await clickInPanel(page, '.tiptap table tr:nth-child(2) td:nth-child(2)', `${label} - plancher`);
  await page.keyboard.type('Une ligne de texte assez longue pour passer sur trois lignes dans cette case');
  await page.waitForTimeout(250);
  const natural = await rowHeightNow(page, 1);
  // La bande de la barre de la case (35 px) a descendu la grille : le trait sous la ligne 2, haute de ~148 px, est sous le bord du panneau - on fait défiler d'autant, comme la personne.
  await page.evaluate(() => { const c = document.getElementById('editor-container'); c.scrollTop += 70; });
  await page.waitForTimeout(150);
  const handle2 = await boxOf(page, '.v2-grid-rowhead:nth-child(2) .v2-grid-handle');
  await realDrag(page, { x: handle2.x, y: Math.min(handle2.y, HEIGHT - 6) }, { x: handle2.x, y: Math.min(handle2.y, HEIGHT - 6) - 150 });
  const floorState = await gridState(page);
  const floorShown = await rowHeightNow(page, 1);
  check(`${label} - tirer la ligne 2 vers le haut s'arrête à la hauteur de son texte (plancher), jamais en dessous`,
    floorState.heights[1] >= Math.floor(natural) - 1 && Math.abs(floorShown - natural) <= 2.5 && natural > 60, { natural, floor: floorState.heights[1], shown: floorShown });
  const handle3 = await boxOf(page, '.v2-grid-colhead:nth-child(3) .v2-grid-handle');
  const widthsBefore = (await gridState(page)).widths.join();
  await page.mouse.move(handle3.x, handle3.y, { steps: 3 });
  await page.mouse.down();
  await page.mouse.move(handle3.x + 70, handle3.y, { steps: 6 });
  const duringEsc = await page.evaluate(() => document.querySelector('.tiptap table col:nth-child(3)').getBoundingClientRect().width);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await page.waitForTimeout(200);
  const afterEsc = await gridState(page);
  const bodyClass = await page.evaluate(() => document.body.className);
  const previewLeft = await page.evaluate(() => !!document.getElementById('pp-grid-resize-preview'));
  check(`${label} - Échap pendant le geste : la largeur d'avant est rendue, rien n'est enregistré, le pointeur redevient normal, l'aperçu est retiré`,
    Math.abs(duringEsc - 170) <= 1 && afterEsc.widths.join() === widthsBefore && !/pp-grid-resizing/.test(bodyClass) && !previewLeft, { duringEsc, before: widthsBefore, after: afterEsc.widths.join(), bodyClass, previewLeft });

  // 5) Cliquer une lettre, un numéro, le coin (vrai clic) ; Suppr vide, Ctrl+Z rend.
  await freshGrid(page);
  await clickInPanel(page, '.tiptap table tr:nth-child(1) td:nth-child(1)', `${label} - sélection`);
  await page.keyboard.type('Nom');
  await clickInPanel(page, '.tiptap table tr:nth-child(3) td:nth-child(3)', `${label} - sélection`);
  await page.keyboard.type('Total');
  await page.waitForTimeout(700);
  const colB = await boxOf(page, '.v2-grid-colhead:nth-child(2)');
  await page.mouse.click(colB.x - 6, colB.y);
  await page.waitForTimeout(150);
  const selCol = await gridState(page);
  const lit = await page.evaluate(() => ({ cols: Array.from(document.querySelectorAll('.v2-grid-colhead.sel')).map(e => e.textContent), rows: document.querySelectorAll('.v2-grid-rowhead.sel').length }));
  check(`${label} - vrai clic sur la lettre B : les 15 cases de la colonne sont sélectionnées et seule la lettre B s'allume`, selCol.selected === 15 && lit.cols.join() === 'B', { selected: selCol.selected, lit });
  const row3 = await boxOf(page, '.v2-grid-rowhead:nth-child(3)');
  await page.mouse.click(row3.x, row3.y - 4);
  await page.waitForTimeout(150);
  const selRow = await gridState(page);
  check(`${label} - vrai clic sur le numéro 3 : les 6 cases de la ligne sont sélectionnées`, selRow.selected === 6, selRow.selected);
  const colD = await boxOf(page, '.v2-grid-colhead:nth-child(4)');
  const colF = await boxOf(page, '.v2-grid-colhead:nth-child(6)');
  await page.mouse.click(colD.x - 6, colD.y);
  await page.keyboard.down('Shift');
  await page.mouse.click(colF.x - 6, colF.y);
  await page.keyboard.up('Shift');
  await page.waitForTimeout(150);
  const selExt = await gridState(page);
  check(`${label} - clic sur D puis Maj + clic sur F : les trois colonnes D, E et F (45 cases)`, selExt.selected === 45, selExt.selected);
  const corner = await boxOf(page, '.v2-grid-corner');
  await page.mouse.click(corner.x, corner.y);
  await page.waitForTimeout(150);
  const selAll = await gridState(page);
  check(`${label} - vrai clic sur le coin : toute la grille est sélectionnée`, selAll.selected === 90, selAll.selected);
  await page.keyboard.press('Delete');
  await page.waitForTimeout(150);
  const cleared = await gridState(page);
  check(`${label} - Suppr sur toute la grille vide les cases et garde la grille (15 x 6)`, cleared.text === '' && cleared.rows === 15 && cleared.cols === 6, cleared);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(200);
  const restored = await gridState(page);
  check(`${label} - un Ctrl+Z après Suppr rend les deux textes`, restored.text === 'NomTotal' && restored.rows === 15, restored.text);

  // 6) Le clavier d'un tableur : Tab passe à la case suivante, les flèches restent dans le tableau, Ctrl+A prend les cases.
  await freshGrid(page);
  await clickInPanel(page, '.tiptap table tr:nth-child(5) td:nth-child(1)', `${label} - clavier`);
  await page.keyboard.type('Total');
  await page.keyboard.press('Tab');
  await page.keyboard.type('12');
  const tabbed = await page.evaluate(() => { const cells = document.querySelectorAll('.tiptap table tr:nth-child(5) td'); return [cells[0].textContent, cells[1].textContent]; });
  check(`${label} - Tab passe à la case suivante : « Total » puis « 12 » dans la ligne 5`, tabbed.join('|') === 'Total|12', tabbed);
  for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowDown');
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(150);
  const arrows = await gridState(page);
  const lastRowCurrent = await page.evaluate(() => { const cur = document.querySelector('.v2-grid-cur'); return !!cur && cur.parentElement === document.querySelector('.tiptap table > tbody > tr:last-child'); });
  check(`${label} - 30 flèches bas puis 12 flèches droite : le curseur reste dans le tableau (dernière ligne), jamais dans le paragraphe caché dessous, et la grille garde ses 15 lignes`, arrows.insideTable && lastRowCurrent && arrows.rows === 15, { arrows: arrows.insideTable, lastRowCurrent, rows: arrows.rows });
  await page.keyboard.press('Control+a');
  await page.waitForTimeout(150);
  const ctrlA = await gridState(page);
  check(`${label} - Ctrl+A sélectionne les 90 cases (pas le document entier)`, ctrlA.selected === 90, ctrlA.selected);

  // 6 bis) Au vrai clavier, la case où l'on arrive est TOUTE visible, jamais sous un bandeau collé (Antoine, 02/10 : la flèche du haut et Maj+Tab cachaient le curseur sous le
  // bandeau). ProseMirror ne voit pas les bandeaux : il amenait le curseur au bord du panneau, dessous. Une grille de 14 colonnes x 16 lignes déborde dans les deux sens.
  const loadBigGrid = longCell => page.evaluate(({ withLongCell }) => {
    const cols = 14, rows = 16, w = 100;
    const long = Array.from({ length: 120 }, () => 'mot').join(' ');
    const row = r => '<tr data-row-height="28" style="height: 28px">' + Array.from({ length: cols }, (_, c) => '<td colwidth="' + w + '"><p>' + (withLongCell && r === 1 && c === 1 ? long : '') + '</p></td>').join('') + '</tr>';
    GridEditor.setActive(false);
    Editor.setHTML('<table style="width: ' + cols * w + 'px;"><colgroup>' + ('<col style="width: ' + w + 'px;">').repeat(cols) + '</colgroup><tbody>' + Array.from({ length: rows }, (_, r) => row(r)).join('') + '</tbody></table>');
    GridEditor.setActive(true);
  }, { withLongCell: !!longCell });
  const scrollPanel = (top, left) => page.evaluate(([t, l]) => { const b = document.getElementById('editor-container'); b.scrollTop = t; b.scrollLeft = l; }, [top, left]);
  // La case du curseur (pour des cases choisies : la dernière touchée) : où est-elle par rapport à ce qu'on voit, c'est-à-dire le panneau moins les bandeaux collés ?
  const landingNow = () => page.evaluate(() => {
    const ed = EditorCore.getEditor();
    const sel = ed.state.selection;
    let td;
    if (sel.$headCell) td = ed.view.nodeDOM(sel.$headCell.pos);
    else { const dom = ed.view.domAtPos(sel.head).node; td = (dom.nodeType === 1 ? dom : dom.parentElement).closest('td,th'); }
    const box = document.getElementById('editor-container');
    const r = td.getBoundingClientRect(), b = box.getBoundingClientRect();
    const top = b.top + document.querySelector('.v2-grid-cols').offsetHeight;
    const left = b.left + document.querySelector('.v2-grid-rows').offsetWidth;
    const bottom = b.top + box.clientHeight, right = b.left + box.clientWidth;
    return { cell: [td.parentElement.rowIndex, td.cellIndex], ok: r.top >= top - 0.5 && r.bottom <= bottom + 0.5 && r.left >= left - 0.5 && r.right <= right + 0.5,
      over: { top: Math.round(top - r.top), left: Math.round(left - r.left), bottom: Math.round(r.bottom - bottom), right: Math.round(r.right - right) } };
  });
  // Le curseur lui-même : ni sous un bandeau, ni hors du panneau.
  const caretNow = () => page.evaluate(() => {
    const ed = EditorCore.getEditor();
    const c = ed.view.coordsAtPos(ed.state.selection.head, 1);
    const box = document.getElementById('editor-container');
    const b = box.getBoundingClientRect();
    const top = b.top + document.querySelector('.v2-grid-cols').offsetHeight;
    const left = b.left + document.querySelector('.v2-grid-rows').offsetWidth;
    const bottom = b.top + box.clientHeight, right = b.left + box.clientWidth;
    return { ok: c.top >= top - 0.5 && c.bottom <= bottom + 0.5 && c.left >= left - 0.5 && c.right <= right + 0.5, caret: [Math.round(c.top), Math.round(c.bottom), Math.round(c.left)], visible: [Math.round(top), Math.round(bottom), Math.round(left), Math.round(right)] };
  });
  // `count` fois la même touche, au vrai clavier ; `measure` dit après chacune si la case (ou le curseur) est en vue.
  const walkKeys = async (name, count, measure) => {
    const bad = []; let last = null;
    for (let i = 1; i <= count; i++) {
      await page.keyboard.press(name);
      await page.waitForTimeout(60);
      const m = await measure();
      last = m.cell || null;
      if (!m.ok) bad.push(Object.assign({ n: i }, m));
    }
    return { badCount: bad.length, first: bad[0] || null, last };
  };
  const startAt = async (row, col, top, left, what) => {
    await scrollPanel(top, left);
    await page.waitForTimeout(100);
    await clickInPanel(page, `.tiptap table > tbody > tr:nth-child(${row + 1}) > td:nth-child(${col + 1})`, `${label} - ${what}`);
    await page.waitForTimeout(100);
  };
  await freshGrid(page);
  await loadBigGrid(false);
  await page.waitForTimeout(500);
  await page.mouse.move(WIDTH - 10, HEIGHT - 10);
  await startAt(15, 1, 99999, 0, 'départ de la flèche du haut');
  const keysUp = await walkKeys('ArrowUp', 15, landingNow);
  check(`${label} - 15 flèches du haut de suite (ligne 16 -> ligne 1) : chaque case d'arrivée est toute visible, jamais sous le bandeau des colonnes`, keysUp.badCount === 0 && keysUp.last + '' === '0,1', keysUp);
  await startAt(15, 13, 99999, 99999, 'départ de Maj+Tab');
  const keysBack = await walkKeys('Shift+Tab', 30, landingNow);
  check(`${label} - 30 Maj+Tab de suite (de la dernière case vers la gauche, ligne après ligne) : chaque case d'arrivée est toute visible, sous aucun bandeau`, keysBack.badCount === 0 && keysBack.last + '' === '13,11', keysBack);
  await startAt(4, 13, 0, 99999, 'départ de la flèche de gauche');
  const keysLeft = await walkKeys('ArrowLeft', 13, landingNow);
  check(`${label} - 13 flèches de gauche de suite (jusqu'à la colonne A) : chaque case d'arrivée est toute visible, jamais sous le bandeau des lignes`, keysLeft.badCount === 0 && keysLeft.last + '' === '4,0', keysLeft);
  await startAt(0, 0, 0, 0, 'départ de Tab');
  const keysTab = await walkKeys('Tab', 30, landingNow);
  check(`${label} - 30 Tab de suite : chaque case d'arrivée est toute visible, sans être coupée par le bord du panneau`, keysTab.badCount === 0 && keysTab.last + '' === '2,2', keysTab);
  await startAt(0, 3, 0, 0, 'départ de la flèche du bas');
  const keysDown = await walkKeys('ArrowDown', 15, landingNow);
  check(`${label} - 15 flèches du bas de suite : chaque case d'arrivée est toute visible, sans être coupée par le bord du panneau`, keysDown.badCount === 0 && keysDown.last + '' === '15,3', keysDown);
  await startAt(0, 0, 0, 0, 'départ de Maj+flèche du bas');
  await page.keyboard.down('Shift');
  const keysExtend = await walkKeys('ArrowDown', 13, landingNow);
  await page.keyboard.up('Shift');
  const extended = await gridState(page);
  check(`${label} - Maj+flèche du bas 13 fois : des cases choisies, et la case où le geste arrive est toute visible à chaque pas`, keysExtend.badCount === 0 && extended.selected === 14, { keysExtend, selected: extended.selected });
  // Taper dans une case que le bord du panneau coupe, sur laquelle on vient de cliquer : la grille ne défile pas (seul le curseur est ramené en vue, jamais la case entière).
  await scrollPanel(0, 0);
  await page.waitForTimeout(100);
  const cut = await page.evaluate(() => { const td = document.querySelector('.tiptap table > tbody > tr:nth-child(2) > td:nth-child(7)'); const r = td.getBoundingClientRect(); const box = document.getElementById('editor-container'); return { x: r.left + 20, y: r.top + r.height / 2, cut: r.right > box.getBoundingClientRect().left + box.clientWidth, onScreen: r.left + 20 < box.getBoundingClientRect().left + box.clientWidth }; });
  await page.mouse.move(cut.x - 6, cut.y, { steps: 2 });
  await page.mouse.click(cut.x, cut.y);
  await page.waitForTimeout(100);
  const scrollBefore = await page.evaluate(() => { const b = document.getElementById('editor-container'); return [b.scrollTop, b.scrollLeft]; });
  await page.keyboard.type('abc');
  await page.waitForTimeout(150);
  const scrollAfter = await page.evaluate(() => { const b = document.getElementById('editor-container'); return [b.scrollTop, b.scrollLeft]; });
  const typedIn = await page.evaluate(() => document.querySelector('.tiptap table > tbody > tr:nth-child(2) > td:nth-child(7)').textContent);
  check(`${label} - un vrai clic sur la partie visible d'une case coupée par le bord du panneau, puis une frappe : le texte entre dans la case et la grille ne défile pas`, cut.cut && cut.onScreen && typedIn === 'abc' && scrollBefore + '' === scrollAfter + '', { cut, scrollBefore, scrollAfter, typedIn });
  // Une case plus haute que le panneau : le curseur reste visible quand il descend puis remonte ligne à ligne dedans (le navigateur le déplace, ProseMirror le suit sans connaître les bandeaux).
  await freshGrid(page);
  await loadBigGrid(true);
  await page.waitForTimeout(500);
  await page.mouse.move(WIDTH - 10, HEIGHT - 10);
  await scrollPanel(0, 0);
  await page.waitForTimeout(100);
  const tallBox = await page.evaluate(() => { const td = document.querySelector('.tiptap table > tbody > tr:nth-child(2) > td:nth-child(2)'); const r = td.getBoundingClientRect(); return { x: r.left + 40, y: r.top + 10, height: r.height }; });
  await page.mouse.move(tallBox.x - 6, tallBox.y, { steps: 2 });
  await page.mouse.click(tallBox.x, tallBox.y);
  await page.waitForTimeout(100);
  const caretDown = await walkKeys('ArrowDown', 25, caretNow);
  const caretUp = await walkKeys('ArrowUp', 22, caretNow);
  check(`${label} - dans une case de ${Math.round(tallBox.height)} px (plus haute que le panneau), 25 flèches du bas puis 22 flèches du haut : le curseur est visible à chaque pas, jamais sous le bandeau des colonnes`, tallBox.height > 300 && caretDown.badCount === 0 && caretUp.badCount === 0, { tallBox, caretDown, caretUp });

  // 7) Barre de la case : fixée dans sa bande au-dessus de la grille (jamais sur une case ni sur un bandeau), la même quelle que soit la case courante.
  await freshGrid(page);
  await clickInPanel(page, '.tiptap table tr:nth-child(5) td:nth-child(3)', `${label} - barre`);
  await page.waitForTimeout(350);
  const barOf = () => page.evaluate(() => {
    const del = document.querySelector('.v2-floating-toolbar button[data-action="table-del"]');
    const el = del && del.closest('.v2-floating-toolbar');
    if (!el) return null;
    const b = el.getBoundingClientRect(); const dock = document.getElementById('v2-cell-bar-dock');
    const box = document.getElementById('editor-container').getBoundingClientRect();
    const overlap = r => r.width > 0 && r.right > b.left && r.left < b.right && r.bottom > b.top && r.top < b.bottom;
    const cells = Array.from(document.querySelectorAll('.tiptap td, .tiptap th')).filter(td => overlap(td.getBoundingClientRect())).length;
    const strips = Array.from(document.querySelectorAll('.v2-grid-corner, .v2-grid-cols, .v2-grid-rows')).filter(s => overlap(s.getBoundingClientRect())).length;
    return { visible: el.classList.contains('visible'), inDock: el.classList.contains('docked') && !!dock && dock.contains(el), left: b.left, right: b.right, top: b.top, bottom: b.bottom, boxTop: box.top, cells, strips, delGrey: del.classList.contains('v2-hf-locked') };
  });
  const bar = await barOf();
  check(`${label} - la barre de la case est fixée dans sa bande au-dessus de la grille, entièrement dans le panneau, ne recouvre ni case ni bandeau, « Supprimer le tableau » grisé`,
    !!bar && bar.visible && bar.inDock && bar.left >= 0 && bar.right <= WIDTH && bar.bottom <= bar.boxTop + 1 && bar.cells === 0 && bar.strips === 0 && bar.delGrey, bar);
  await clickInPanel(page, '.tiptap table tr:nth-child(2) td:nth-child(1)', `${label} - barre en haut`);
  await page.waitForTimeout(350);
  const barTop = await barOf();
  check(`${label} - curseur en 2e ligne, colonne A : la barre reste à la même place, elle ne passe ni sur la case, ni sur le bandeau des lettres, ni sur celui des numéros`,
    !!barTop && barTop.inDock && barTop.top === bar.top && barTop.cells === 0 && barTop.strips === 0, { bar, barTop });

  // 8) Les bandeaux restent collés quand on défile à la molette (vertical puis horizontal).
  await freshGrid(page);
  await page.mouse.move(WIDTH / 2, HEIGHT / 2 + 60);
  await page.mouse.wheel(0, 260);
  await page.waitForTimeout(250);
  const scrolledY = await page.evaluate(() => {
    const c = document.getElementById('editor-container').getBoundingClientRect();
    const col = document.querySelector('.v2-grid-colhead').getBoundingClientRect();
    const row = document.querySelector('.v2-grid-rowhead').getBoundingClientRect();
    const corner = document.querySelector('.v2-grid-corner').getBoundingClientRect();
    return { scrollTop: document.getElementById('editor-container').scrollTop, containerTop: c.top, colTop: col.top, rowTop: row.top, cornerTop: corner.top };
  });
  check(`${label} - défilement vertical à la molette : le bandeau des lettres reste collé en haut du panneau, le bandeau des numéros défile avec les lignes`,
    scrolledY.scrollTop > 100 && Math.abs(scrolledY.colTop - scrolledY.containerTop) <= 1 && Math.abs(scrolledY.cornerTop - scrolledY.containerTop) <= 1 && scrolledY.rowTop < scrolledY.containerTop - 50, scrolledY);
  await page.evaluate(() => { document.getElementById('editor-container').scrollTop = 0; });
  await page.waitForTimeout(150);
  const handleWide = await boxOf(page, '.v2-grid-colhead:nth-child(1) .v2-grid-handle');
  await realDrag(page, { x: handleWide.x, y: handleWide.y }, { x: handleWide.x + 520, y: handleWide.y });
  await page.mouse.move(WIDTH / 2, HEIGHT / 2 + 60);
  await page.mouse.wheel(300, 0);
  await page.waitForTimeout(250);
  const scrolledX = await page.evaluate(() => {
    const box = document.getElementById('editor-container');
    const c = box.getBoundingClientRect();
    const row = document.querySelector('.v2-grid-rowhead').getBoundingClientRect();
    const corner = document.querySelector('.v2-grid-corner').getBoundingClientRect();
    const col = document.querySelector('.v2-grid-colhead').getBoundingClientRect();
    return { scrollLeft: box.scrollLeft, containerLeft: c.left, rowLeft: row.left, cornerLeft: corner.left, colLeft: col.left, colWidth: col.width };
  });
  check(`${label} - défilement horizontal (colonne A élargie) : le bandeau des numéros et le coin restent collés à gauche, les lettres défilent avec les colonnes`,
    scrolledX.scrollLeft > 100 && Math.abs(scrolledX.rowLeft - scrolledX.containerLeft) <= 1 && Math.abs(scrolledX.cornerLeft - scrolledX.containerLeft) <= 1 && scrolledX.colLeft < scrolledX.containerLeft + 44 - 50, scrolledX);

  // Une grille neuve s'ouvre en haut à gauche, même quand la précédente avait défilé (le plan de travail est le même) : sans cela sa première ligne et ses bandeaux restaient hors de vue.
  await page.mouse.move(WIDTH / 2, HEIGHT / 2 + 60);
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(250);
  const scrolledBefore = await page.evaluate(() => document.getElementById('editor-container').scrollTop);
  await freshGrid(page);
  const reopened = await page.evaluate(() => {
    const b = document.getElementById('editor-container');
    const td = document.querySelector('.tiptap table td'); const r = td.getBoundingClientRect(); const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return { scrollTop: b.scrollTop, scrollLeft: b.scrollLeft, firstCellTouched: !!top && td.contains(top) };
  });
  check(`${label} - une grille neuve s'ouvre en haut à gauche même si la précédente avait défilé (première case sous le pointeur)`,
    scrolledBefore > 100 && reopened.scrollTop === 0 && reopened.scrollLeft === 0 && reopened.firstCellTouched, { scrolledBefore, reopened });

  // 9) Contrastes de la charte (F5) : texte des bandeaux, bandeau sélectionné, cadre de la case courante.
  await freshGrid(page);
  await clickInPanel(page, '.tiptap table tr:nth-child(2) td:nth-child(2)', `${label} - contrastes`);
  await page.waitForTimeout(200);
  const contrast = await page.evaluate(`(() => {
    const ratio = ${CONTRAST_FN};
    const colour = (sel, prop) => getComputedStyle(document.querySelector(sel))[prop];
    const colSel = document.querySelector('.v2-grid-colhead.sel');
    const cur = document.querySelector('.v2-grid-cur');
    return {
      label: ratio(colour('.v2-grid-colhead:not(.sel)', 'color'), colour('.v2-grid-colhead:not(.sel)', 'backgroundColor')),
      selectedLabel: colSel ? ratio(getComputedStyle(colSel).color, getComputedStyle(colSel).backgroundColor) : null,
      rowLabel: ratio(colour('.v2-grid-rowhead:not(.sel)', 'color'), colour('.v2-grid-rowhead:not(.sel)', 'backgroundColor')),
      frame: cur ? ratio(getComputedStyle(cur).outlineColor, getComputedStyle(document.querySelector('.tiptap table')).backgroundColor) : null,
    };
  })()`);
  check(`${label} - contrastes : lettres et numéros >= 4,5:1, bandeau sélectionné >= 4,5:1, cadre de la case >= 3:1`,
    contrast.label >= 4.5 && contrast.rowLabel >= 4.5 && contrast.selectedLabel >= 4.5 && contrast.frame >= 3, contrast);

  // 10) Lecture d'une grille (lot A2) au vrai bouton « Lecture » : la grille garde ses tailles (colonnes de 100 px, ligne de 60 px, texte au milieu de sa case), déborde du
  //     panneau au lieu d'être écrasée (défilement horizontal à la molette) et n'a ni bandeaux ni ligne vide sous elle ; « Édition » la rend avec ses bandeaux.
  await freshGrid(page);
  await page.evaluate(async () => {
    const T = 'GrilleSouris'; const stub = window.__gristStub;
    stub.setVariables(T, { Nom: 'Text' });
    stub.setRows(T, [{ id: 1, Nom: 'Alpha' }]);
    await GristAPI.refreshSchema();
    stub.fireRecord({ id: 1, Nom: 'Alpha' }, T);
    const badge = `<span class="var-badge" data-table="${T}" data-column="Nom" data-key="${T}.Nom"></span>`;
    const heights = [28, 60, 28];
    const cells = [Array.from({ length: 12 }, (_, c) => 'L1C' + (c + 1)), ['Centré', badge, ...Array(10).fill('')], ['fin', ...Array(11).fill('')]];
    const html = `<table style="width: 1200px;"><colgroup>${'<col style="width: 100px;">'.repeat(12)}</colgroup><tbody>`
      + cells.map((row, r) => `<tr data-row-height="${heights[r]}" style="height: ${heights[r]}px">${row.map(c => `<td colwidth="100"><p>${c}</p></td>`).join('')}</tr>`).join('') + '</tbody></table>';
    GridEditor.setActive(false); Editor.setHTML(html); GridEditor.setActive(true);
  });
  await page.waitForTimeout(300);
  await realClick(page, '#btn-mode-read');
  await page.waitForFunction(() => { const t = document.querySelector('#reader-container table'); return !!t && t.textContent.includes('Alpha'); }, null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(300);
  const reading = await page.evaluate(() => {
    const reader = document.getElementById('reader-container');
    const table = reader.querySelector('table');
    const rows = Array.from(table.rows);
    const box = table.getBoundingClientRect();
    const centre = (td, tr) => { const range = document.createRange(); range.selectNodeContents(td); const r = range.getBoundingClientRect(); return (r.top + r.bottom) / 2 - tr.getBoundingClientRect().top; };
    const opaque = el => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c; } return 'rgb(255, 255, 255)'; };
    const td = rows[1].cells[0];
    return {
      readerShown: getComputedStyle(reader).display !== 'none', editorHidden: getComputedStyle(document.getElementById('editor-container')).display === 'none',
      width: box.width, cols: Array.from(rows[0].cells).map(c => c.getBoundingClientRect().width), rows: rows.map(r => r.getBoundingClientRect().height),
      centre: centre(td, rows[1]), rowHeight: rows[1].getBoundingClientRect().height, align: getComputedStyle(td).verticalAlign,
      resolved: rows[1].cells[1].textContent.trim(), lastBlock: reader.querySelector('.reader-content').lastElementChild.tagName, a4: reader.classList.contains('a4-preview'),
      scrollW: reader.scrollWidth, clientW: reader.clientWidth,
      text: getComputedStyle(td).color, background: opaque(td),
    };
  });
  check(`${label} - Lecture d'une grille (vrai clic sur Lecture) : le tableau garde ses 12 colonnes de 100 px (1 201 px, plus large que le panneau) et ses lignes de 28, 60 et 28 px, sans feuille A4`,
    reading.readerShown && reading.editorHidden && Math.abs(reading.width - 1201) <= 1 && reading.cols.every(w => Math.abs(w - 100) <= 0.6) && Math.abs(reading.rows[1] - 60) <= 1 && Math.abs(reading.rows[0] - 28.9) <= 1.5 && !reading.a4, reading);
  check(`${label} - Lecture d'une grille : le texte est au milieu de sa case (ligne de 60 px), la bulle est remplacée par sa valeur « Alpha », aucune ligne vide sous le tableau`,
    reading.align === 'middle' && Math.abs(reading.centre - reading.rowHeight / 2) <= 1.5 && reading.resolved === 'Alpha' && reading.lastBlock === 'TABLE', reading);
  const readerContrast = await page.evaluate(`(() => { const ratio = ${CONTRAST_FN}; return ratio(${JSON.stringify(reading.text)}, ${JSON.stringify(reading.background)}); })()`);
  check(`${label} - Lecture d'une grille : texte des cases >= 4,5:1 sur le fond`, readerContrast >= 4.5, { text: reading.text, background: reading.background, readerContrast });
  const readerBox = await boxOf(page, '#reader-container');
  await page.mouse.move(readerBox.x, readerBox.y + 40);
  await page.mouse.wheel(300, 0);
  await page.waitForTimeout(250);
  const scrolledReading = await page.evaluate(() => { const r = document.getElementById('reader-container'); const t = r.querySelector('table').getBoundingClientRect(); return { scrollLeft: r.scrollLeft, tableLeft: t.left, tableWidth: t.width }; });
  check(`${label} - Lecture d'une grille large : la molette la fait défiler à l'horizontale (le tableau garde sa largeur, il n'est pas écrasé dans le panneau)`,
    reading.scrollW > reading.clientW + 400 && scrolledReading.scrollLeft >= 250 && Math.abs(scrolledReading.tableWidth - 1201) <= 1, { scrollW: reading.scrollW, clientW: reading.clientW, scrolledReading });
  await realClick(page, '#btn-mode-edit');
  await page.waitForTimeout(500);
  const backInEdit = await page.evaluate(() => ({ active: GridEditor.isActive(), cols: document.querySelectorAll('.v2-grid-colhead').length, rows: document.querySelectorAll('.v2-grid-rowhead').length, readerHidden: getComputedStyle(document.getElementById('reader-container')).display === 'none' }));
  check(`${label} - retour à l'édition (vrai clic) : la grille est là avec ses 12 lettres et ses 3 numéros`, backInEdit.active && backInEdit.cols === 12 && backInEdit.rows === 3 && backInEdit.readerHidden, backInEdit);

  // 11) Export Excel (lot D) à la vraie souris : le menu « Type d'export » (au survol du bouton à gauche d'« Exporter ») garde ses trois types, Word grisé dans une grille et Excel grisé dans un
  //     document ; le menu « Exporter » ne liste que des options de lignes et de classeur, celles du type choisi (la coche devant l'option cochée) ; dans une grille le bouton « Exporter »
  //     télécharge le classeur de la ligne courante, ou l'archive / le classeur unique de toutes les valeurs une fois l'option cochée ; le type Word grisé ne se choisit pas.
  await freshGrid(page);
  await page.evaluate(() => {
    const badge = `<span class="var-badge" data-table="GrilleSouris" data-column="Nom" data-key="GrilleSouris.Nom"></span>`;
    const html = `<table style="width: 300px;"><colgroup><col style="width: 150px;"><col style="width: 150px;"></colgroup><tbody><tr data-row-height="30" style="height: 30px"><td colwidth="150"><p>Nom</p></td><td colwidth="150"><p>${badge}</p></td></tr></tbody></table>`;
    GridEditor.setActive(false); Editor.setHTML(html); GridEditor.setActive(true);
  });
  await page.waitForTimeout(300);
  // `triggerSelector` : le bouton à survoler pour ouvrir son menu - '#v2-btn-quality' (« Type d'export ») ou '#btn-export-pdf' (« Exporter », par défaut).
  const openExportMenu = async (triggerSelector) => {
    const trigger = await boxOf(page, triggerSelector || '#btn-export-pdf');
    await page.mouse.move(trigger.x - 20, trigger.y + 40, { steps: 2 });
    await page.mouse.move(trigger.x, trigger.y, { steps: 3 });
    await page.waitForTimeout(450);
  };
  const TYPE_MENU = '#v2-btn-quality';
  const ROW = {
    // Le menu « Type d'export » est en deux volets (audit d'interface du 23/12, n° 9) : depuis Excel, famille sans variante, on revient au PDF par sa famille (volet de gauche), qui choisit le PDF simple.
    typePdf: '#v2-export-families .v2-hover-row[data-export-family="pdf"]', typeWord: '#v2-quality-flyout .v2-hover-row[data-export-type="docx"]', typeExcel: '#v2-quality-flyout .v2-hover-row[data-export-type="xlsx"]',
    // Les options du menu « Exporter » (une coche chacune) ; les neuf lignes « Exporter en… » d'avant sont masquées pour de bon, leur grisé seul est vérifié plus bas.
    linesOne: '#v2-export-pdf-flyout .v2-hover-row[data-export-lines="one"]', linesZip: '#v2-export-pdf-flyout .v2-hover-row[data-export-lines="zip"]',
    linesMerged: '#v2-export-pdf-flyout .v2-hover-row[data-export-lines="merged"]', linesSheets: '#v2-export-pdf-flyout .v2-hover-row[data-export-lines="sheets"]',
    linesWorkbook: '#v2-export-pdf-flyout .v2-hover-row[data-export-lines="workbook"]',
  };
  const TYPE_ROWS = ['typePdf', 'typeWord', 'typeExcel'];
  const WORD_ROWS = ['linesOne', 'linesZip'];
  const EXCEL_ROWS = ['linesOne', 'linesZip', 'linesWorkbook'];
  const PDF_ROWS = ['linesOne', 'linesZip', 'linesMerged', 'linesSheets'];
  const exportRows = (names) => page.evaluate(`(() => {
    const ratio = ${CONTRAST_FN};
    const opaque = el => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/rgba\\(0, 0, 0, 0\\)|transparent/.test(c)) return c; } return 'rgb(255, 255, 255)'; };
    const rows = ${JSON.stringify(ROW)};
    const out = {};
    for (const name of ${JSON.stringify(names)}) {
      const el = document.querySelector(rows[name]);
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      out[name] = { greyed: el.classList.contains('v2-hover-row-disabled'), aria: el.getAttribute('aria-disabled'), active: el.classList.contains('is-active'), ticked: el.getAttribute('aria-checked') === 'true', shown: r.width > 0 && r.height > 0, inPanel: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, reachable: !!top && el.contains(top),
        contrast: Math.round(ratio(getComputedStyle(el).color, opaque(el)) * 100) / 100, text: el.textContent.trim() };
    }
    return out;
  })()`);
  const typeValue = () => page.evaluate(() => document.getElementById('v2-export-type').value);
  // Le type d'export au vrai clic : survoler le bouton, cliquer la ligne (si elle est grisée, rien n'est choisi), puis ranger la souris pour fermer le menu.
  const pickType = async (name) => {
    await openExportMenu(TYPE_MENU);
    await realClick(page, ROW[name]);
    await page.waitForTimeout(300);
    await page.mouse.move(WIDTH - 10, HEIGHT - 10);
    await page.waitForTimeout(300);
    return typeValue();
  };
  await openExportMenu(TYPE_MENU);
  const inGridTypes = await exportRows(TYPE_ROWS);
  const g = inGridTypes;
  check(`${label} - menu « Type d'export » dans une grille : PDF, Word et Excel sont là, visibles dans le panneau et atteignables ; PDF (choisi) et Excel actifs, Word grisé`,
    Object.values(g).every(r => r.shown && r.inPanel && r.reachable) && !g.typePdf.greyed && g.typePdf.active && !g.typeExcel.greyed && g.typeExcel.aria === null && g.typeWord.greyed && g.typeWord.aria === 'true' && !g.typeWord.active, g);
  check(`${label} - menu « Type d'export » : le texte des trois types (Word grisé compris) reste lisible, >= 4,5:1`, Object.values(g).every(r => r.contrast >= 4.5), Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v.contrast])));
  // Un type grisé ne se choisit pas : vrai clic sur « Word », le type reste PDF et rien n'est téléchargé.
  let wordDownload = null;
  page.once('download', d => { wordDownload = d.suggestedFilename(); });
  await realClick(page, ROW.typeWord);
  await page.waitForTimeout(1500);
  await page.evaluate(() => LockBubble.close()); // la ligne grisée a ouvert sa bulle (js/lock-bubble.js) : fermée, elle ne recouvre pas la ligne suivante du menu
  check(`${label} - vrai clic sur le type Word grisé d'une grille : le type reste PDF, aucun téléchargement`, wordDownload === null && await typeValue() === 'pdf', { wordDownload, type: await typeValue() });
  await page.mouse.move(WIDTH - 10, HEIGHT - 10);
  check(`${label} - vrai clic sur le type Excel : Excel est choisi (menu « Type d'export » : ligne active, bouton du type allumé)`,
    await pickType('typeExcel') === 'xlsx' && await page.evaluate(() => document.getElementById('v2-btn-quality').classList.contains('active') && document.querySelector('#v2-quality-flyout .v2-hover-row[data-export-type="xlsx"]').classList.contains('is-active')));
  await openExportMenu();
  const excelMenu = await exportRows(EXCEL_ROWS);
  const x = excelMenu;
  check(`${label} - menu « Exporter » dans une grille, type Excel : les trois options (une seule ligne, toutes les valeurs en ZIP, un seul classeur) sont là, visibles dans le panneau (les deux plus longues comprises), atteignables et actives ; « une seule ligne » est cochée`,
    Object.values(x).every(r => r.shown && r.inPanel && r.reachable && !r.greyed && r.aria === null) && x.linesOne.ticked && !x.linesZip.ticked && !x.linesWorkbook.ticked, x);
  const hiddenWhileExcel = await exportRows(['linesMerged', 'linesSheets']);
  check(`${label} - menu « Exporter », type Excel : les options du PDF seul (un seul PDF, assemblage) sont masquées (elles restent dans la page)`,
    Object.values(hiddenWhileExcel).every(r => !r.shown), hiddenWhileExcel);
  const oldRowsShown = await page.evaluate(() => ['pdf', 'pdf-batch', 'pdf-merged', 'pdf-sheets', 'docx', 'docx-batch', 'xlsx', 'xlsx-batch', 'xlsx-single'].filter(n => { const r = document.getElementById('v2-btn-export-' + n).getBoundingClientRect(); return r.width > 0 || r.height > 0; }));
  check(`${label} - menu « Exporter » : aucune des neuf lignes « Exporter en… » d'avant n'est montrée (elles restent dans la page, masquées)`, oldRowsShown.length === 0, oldRowsShown);
  check(`${label} - menu « Exporter » dans une grille : les options « valeurs de la vue » disent « valeurs de la vue » (jamais « lignes »)`,
    /valeurs de la vue/.test(x.linesZip.text) && /valeurs de la vue/.test(x.linesWorkbook.text) && !/lignes?/i.test(x.linesZip.text + x.linesWorkbook.text), { batch: x.linesZip.text, single: x.linesWorkbook.text });
  check(`${label} - menu « Exporter » : le texte des options reste lisible, >= 4,5:1`, Object.values(x).every(r => r.contrast >= 4.5), Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v.contrast])));
  // Le bouton « Exporter », type Excel et « une seule ligne » : le classeur de la ligne courante (sans toucher au menu).
  await page.mouse.move(WIDTH - 10, HEIGHT - 10);
  await page.waitForTimeout(700);
  const downloadPromise = page.waitForEvent('download', { timeout: 20000 }).catch(() => null);
  await realClick(page, '#btn-export-pdf');
  const download = await downloadPromise;
  let xlsxInfo = null;
  if (download) {
    const stream = await download.createReadStream();
    const chunks = []; for await (const chunk of stream) chunks.push(chunk);
    const bytes = Buffer.concat(chunks);
    xlsxInfo = { name: download.suggestedFilename(), size: bytes.length, zip: bytes.slice(0, 2).toString() === 'PK', hasSheet: bytes.includes(Buffer.from('xl/worksheets/sheet1.xml')) };
  }
  await page.waitForTimeout(300);
  const statusAfter = await page.evaluate(() => document.getElementById('status-msg').textContent);
  check(`${label} - vrai clic sur le bouton « Exporter » (type Excel, une seule ligne) : un fichier .xlsx est téléchargé (archive avec sa feuille), et le coin d'état annonce « Fichier Excel généré. »`,
    !!xlsxInfo && /\.xlsx$/.test(xlsxInfo.name) && xlsxInfo.zip && xlsxInfo.size > 2000 && xlsxInfo.hasSheet && /Excel/.test(statusAfter), { xlsxInfo, statusAfter });
  await page.mouse.move(WIDTH - 10, HEIGHT - 10);
  await page.waitForTimeout(300);
  // Toutes les valeurs de la table (lot E), à la vraie souris : un clic sur l'option la coche sans rien exporter, puis le bouton Exporter ouvre la confirmation dans le panneau, son bouton « Continuer » se
  // clique, et le téléchargement est le bon fichier. L'option est remise sur « une seule ligne » ensuite (un vrai clic).
  const downloadAfterConfirm = async (optionSelector) => {
    await openExportMenu('#btn-export-pdf');
    await realClick(page, optionSelector);
    await page.waitForTimeout(500);
    const dialogAfterTick = await page.evaluate(() => { const ov = document.getElementById('pp-dialog-modal'); return !!ov && ov.style.display !== 'none'; });
    await page.mouse.move(WIDTH - 10, HEIGHT - 10);
    await page.waitForTimeout(500);
    const waiting = page.waitForEvent('download', { timeout: 30000 }).catch(() => null);
    await realClick(page, '#btn-export-pdf');
    await page.waitForFunction(() => { const ov = document.getElementById('pp-dialog-modal'); return !!ov && ov.style.display !== 'none'; }, null, { timeout: 8000 }).catch(() => {});
    const dialog = await page.evaluate(() => {
      const ov = document.getElementById('pp-dialog-modal');
      const box = ov && ov.querySelector('.modal-content');
      const ok = ov && ov.querySelector('.var-modal-primary');
      if (!ov || ov.style.display === 'none' || !box || !ok) return null;
      const inPanel = r => r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
      return { title: ov.querySelector('h3').textContent, message: ov.querySelector('.pp-dialog-message').textContent, boxInPanel: inPanel(box.getBoundingClientRect()), okInPanel: inPanel(ok.getBoundingClientRect()), ok: ok.textContent };
    });
    if (dialog) await realClick(page, '#pp-dialog-modal .var-modal-primary');
    const download = await waiting;
    let info = null;
    if (download) {
      const chunks = []; for await (const chunk of await download.createReadStream()) chunks.push(chunk);
      const bytes = Buffer.concat(chunks);
      info = { name: download.suggestedFilename(), size: bytes.length, zip: bytes.slice(0, 2).toString() === 'PK', hasSheet: bytes.includes(Buffer.from('xl/worksheets/sheet1.xml')), hasWorkbookInside: bytes.includes(Buffer.from('.xlsx')) };
    }
    await page.waitForTimeout(300);
    const result = { dialogAfterTick, dialog, info, status: await page.evaluate(() => document.getElementById('status-msg').textContent) };
    await page.mouse.move(WIDTH - 10, HEIGHT - 10);
    await page.waitForTimeout(400);
    await openExportMenu('#btn-export-pdf');
    await realClick(page, ROW.linesOne);
    await page.mouse.move(WIDTH - 10, HEIGHT - 10);
    await page.waitForTimeout(400);
    return result;
  };
  const zipRun = await downloadAfterConfirm(ROW.linesZip);
  check(`${label} - vrai clic sur « Toutes les valeurs de la vue (ZIP) » puis sur Exporter : la coche n'exporte rien, la confirmation parle d'Excel et de valeurs, tient dans le panneau, et l'archive « -export-xlsx.zip » contient un classeur`,
    !zipRun.dialogAfterTick && !!zipRun.dialog && zipRun.dialog.boxInPanel && zipRun.dialog.okInPanel && /Excel/.test(zipRun.dialog.message) && /valeur/.test(zipRun.dialog.message) && !/ligne|PDF/i.test(zipRun.dialog.message + zipRun.dialog.title)
    && !!zipRun.info && /-export-xlsx\.zip$/.test(zipRun.info.name) && zipRun.info.zip && zipRun.info.hasWorkbookInside && /Excel/.test(zipRun.status), zipRun);
  const singleRun = await downloadAfterConfirm(ROW.linesWorkbook);
  check(`${label} - vrai clic sur « Toutes les valeurs de la vue dans un seul classeur » puis sur Exporter : la confirmation tient dans le panneau, et le fichier « -export.xlsx » est un classeur d'une feuille par valeur`,
    !singleRun.dialogAfterTick && !!singleRun.dialog && singleRun.dialog.boxInPanel && singleRun.dialog.okInPanel && /Excel/.test(singleRun.dialog.message) && !/ligne|PDF/i.test(singleRun.dialog.message)
    && !!singleRun.info && /-export\.xlsx$/.test(singleRun.info.name) && singleRun.info.zip && singleRun.info.hasSheet && /Excel/.test(singleRun.status), singleRun);
  // Le type PDF dans une grille : les lignes du menu « Exporter » prennent les mots de la grille (lisibles, atteignables, sans « lignes »).
  await page.mouse.move(WIDTH - 10, HEIGHT - 10);
  check(`${label} - vrai clic sur le type PDF : PDF est de nouveau choisi, le bouton du type n'est plus allumé`, await pickType('typePdf') === 'pdf' && await page.evaluate(() => !document.getElementById('v2-btn-quality').classList.contains('active')));
  await openExportMenu('#btn-export-pdf');
  const pdfRows = await exportRows(PDF_ROWS);
  check(`${label} - menu « Exporter » dans une grille, type PDF : « Une seule ligne », « Toutes les valeurs de la vue (ZIP) », « … en un seul PDF » et l'assemblage sont visibles dans le panneau, atteignables, lisibles (>= 4,5:1), « une seule ligne » est cochée ; les deux options de lot disent « valeurs de la vue », jamais « lignes »`,
    Object.values(pdfRows).every(r => r.shown && r.inPanel && r.reachable && r.contrast >= 4.5) && pdfRows.linesOne.ticked && [pdfRows.linesZip, pdfRows.linesMerged].every(r => /valeurs de la vue/.test(r.text) && !/lignes?/i.test(r.text)), pdfRows);
  await page.mouse.move(WIDTH - 10, HEIGHT - 10);

  // Dans un document : l'inverse - Excel grisé, Word actif.
  await page.mouse.move(WIDTH - 10, HEIGHT - 10);
  const newBtn2 = await boxOf(page, '#btn-new');
  await page.mouse.move(newBtn2.x, newBtn2.y, { steps: 3 });
  await page.waitForTimeout(350);
  await clickInPanel(page, '#v2-btn-new-document', `${label} - Nouveau document`);
  await page.waitForTimeout(500);
  await page.mouse.move(WIDTH - 10, HEIGHT - 10);
  await openExportMenu(TYPE_MENU);
  const inDocTypes = await exportRows(TYPE_ROWS);
  const d = inDocTypes;
  check(`${label} - menu « Type d'export » dans un document : PDF et Word sont actifs, Excel est grisé (il reste dans le menu, lisible), les trois sont visibles dans le panneau`,
    Object.values(d).every(r => r.shown && r.inPanel && r.reachable && r.contrast >= 4.5) && !d.typePdf.greyed && !d.typeWord.greyed && d.typeExcel.greyed && d.typeExcel.aria === 'true', d);
  // Un type grisé ne se choisit pas : vrai clic sur « Excel » d'un document, le type reste PDF, aucune confirmation, aucun téléchargement.
  let excelDownload = null;
  page.on('download', dl => { excelDownload = dl.suggestedFilename(); });
  await realClick(page, ROW.typeExcel);
  await page.waitForTimeout(900);
  await page.evaluate(() => LockBubble.close());
  const dialogAfterGreyed = await page.evaluate(() => { const ov = document.getElementById('pp-dialog-modal'); return !!ov && ov.style.display !== 'none'; });
  check(`${label} - vrai clic sur le type Excel grisé d'un document : le type reste PDF, aucun téléchargement, aucune confirmation`, excelDownload === null && !dialogAfterGreyed && await typeValue() === 'pdf', { excelDownload, dialogAfterGreyed, type: await typeValue() });
  await page.mouse.move(WIDTH - 10, HEIGHT - 10);
  check(`${label} - vrai clic sur le type Word d'un document : Word est choisi`, await pickType('typeWord') === 'docx');
  await openExportMenu();
  const inDocWord = await exportRows(['linesOne', 'linesZip', 'linesMerged', 'linesSheets', 'linesWorkbook']);
  check(`${label} - menu « Exporter » dans un document, type Word : les deux options Word (une seule ligne, toutes les lignes en ZIP) sont visibles, atteignables, actives et lisibles ; les options du PDF seul et du classeur unique restent dans la page, masquées`,
    WORD_ROWS.every(n => inDocWord[n].shown && inDocWord[n].inPanel && inDocWord[n].reachable && !inDocWord[n].greyed && inDocWord[n].contrast >= 4.5) && inDocWord.linesOne.ticked
    && ['linesMerged', 'linesSheets', 'linesWorkbook'].every(n => !inDocWord[n].shown), inDocWord);
  // Les lignes « Exporter en… » d'avant, masquées, gardent leur grisé selon le modèle : Excel grisé dans un document, Word actif.
  const oldGrey = await page.evaluate(() => Object.fromEntries(['docx', 'docx-batch', 'xlsx', 'xlsx-batch', 'xlsx-single'].map(n => [n, document.getElementById('v2-btn-export-' + n).getAttribute('aria-disabled') === 'true'])));
  check(`${label} - dans un document, les lignes Excel d'avant (masquées) restent grisées et celles de Word actives`, oldGrey.xlsx && oldGrey['xlsx-batch'] && oldGrey['xlsx-single'] && !oldGrey.docx && !oldGrey['docx-batch'], oldGrey);

  await context.close();
}

await runTheme('light');
await runTheme('dark');
check('aucune erreur JavaScript pendant le parcours', pageErrors.length === 0, pageErrors);

await browser.close();
server.close();
console.log(`\n${total - failures}/${total} passés`);
process.exit(failures ? 1 : 0);
