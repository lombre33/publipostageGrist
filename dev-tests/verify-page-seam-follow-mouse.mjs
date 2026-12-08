#!/usr/bin/env node
// Les bandes grises qui séparent deux pages suivent la page quand elle glisse sans changer de taille (js/header-footer-preview.js : sheetShift / followSheet, js/reader-mode.js : watchGeometry),
// à la vraie souris et au vrai clavier. Constat d'Antoine (08/12) : le volet « Modifications » ouvert à droite du texte, la bande qui sépare deux pages (avec le pied de page et son trait pointillé)
// dépassait sous le volet et n'était plus calée sur la page. Cause : la page, plus étroite que le conteneur, y est centrée ; un volet qui retire de la place au conteneur la fait glisser de moitié
// SANS changer sa taille ni celle d'un bloc, et les bandes, posées à une distance du coin du conteneur au moment de la pagination, restaient où elles avaient été lues (seul le plan du document
// refaisait la pagination, à la main : `HeaderFooterPreview.schedulePaginationRecompute()`).
// Deux cadres : 700x400 (le panneau Grist), la page réduite par Ctrl + moins pour qu'elle soit plus étroite que le conteneur ET que le conteneur rétréci par un volet (à 700 px elle est sinon réduite
// pour tenir : sa taille change, la pagination se refait, et le défaut ne se voit pas), et 1274x435 (la capture d'Antoine, page à sa taille). Clair/français et sombre/anglais à 700x400.
// Pour chaque geste, les bandes (`.v2-page-band`) ont le bord gauche et la largeur de la feuille (0,6 px près), sans barre de défilement horizontale de plus, d'abord à l'instant (avant la pause de la
// pagination, 80 ms) puis une fois la pagination refaite :
//   1) le volet « Modifications » (vraie souris sur la ligne du menu « Édition collaborative »), l'onglet « Commentaires » (même volet), la fermeture ; la page a bien glissé (le test mesure quelque chose) ;
//   2) le contrôle du style de l'État (même mise en page par marge à droite ; l'extension de GFS est simulée par le verrou de StateStyle) ;
//   3) le plan du document (languette à gauche : il pousse le texte au-delà de 900 px, il passe par-dessus en dessous) ;
//   4) « Insérer depuis » de Slides+ (extensions/diapositives/slide-import.css : `padding-right` du conteneur ; la règle est reprise telle quelle, l'extension ne se charge pas ici) ;
//   5) la recherche, le panneau du haut replié puis déplié, une fenêtre plus étroite puis rétablie, une lettre tapée volet ouvert ;
//   6) la Lecture : sans volet, puis avec le plan ouvert (les bandes de la page lue : même défaut avant, la Lecture ne comparait que les tailles).
// Lancé par run-headless.mjs (groupe Node "pageSeamFollowMouse", cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-page-seam-follow-mouse.mjs
// (PAGE_SEAM_SHOTS=<dossier> range une capture par étape, à regarder - aucune vérification n'en dépend).
import { createServer } from 'node:http';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { existsSync, mkdirSync } from 'node:fs';
import { extname, join, resolve, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const CACHE = join(ROOT, 'dev-tests', '.offline-cache');
const PORT = Number(process.env.PAGE_SEAM_FOLLOW_MOUSE_PORT || 8967);
const SHOTS = process.env.PAGE_SEAM_SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

// Même régénération du harnais et même miroir hors-ligne que dev-tests/verify-track-pane-mouse.mjs.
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
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/docx@.*$/, 'umd/docx.iife.js'],
] : [];
if (!OFFLINE) console.log('[verify-page-seam-follow-mouse] miroir hors-ligne absent (dev-tests/offline-deps.sh) - les CDN seront appelés en direct.');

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

// Un document de plusieurs pages (deux coutures au moins), avec un pied de page : la bande porte alors le pied et son trait pointillé, comme sur la capture d'Antoine.
const PARAGRAPHS = Array.from({ length: 70 }, (_, i) => `<p>Paragraphe ${i + 1}. Un texte assez long pour remplir une ligne ou deux de la page et faire passer le document sur plusieurs pages.</p>`).join('');

async function openPage({ width, height, dark, en }) {
  const context = await browser.newContext({ bypassCSP: true, viewport: { width, height }, colorScheme: dark ? 'dark' : 'light' });
  const page = await context.newPage();
  page.on('pageerror', e => { pageErrors.push(e.message); console.log('[pageerror]', e.message); });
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
  await page.waitForFunction(() => { const el = document.getElementById('status-msg'); return !!el && /prêt|ready/i.test(el.textContent || ''); }, null, { timeout: 90000 });
  if (en) {
    await page.evaluate(() => I18n.storeLang('en'));
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => typeof EditorCore !== 'undefined' && EditorCore.getEditor && EditorCore.getEditor(), null, { timeout: 60000 });
    await page.waitForFunction(() => { const el = document.getElementById('status-msg'); return !!el && /prêt|ready/i.test(el.textContent || ''); }, null, { timeout: 90000 });
  }
  await page.evaluate((html) => {
    Editor.setTrackChanges(false);
    Editor.setHTML(html, {});
    // Un pied de page : la couture le porte (le texte et son trait pointillé, ce qui dépassait sous le volet sur la capture d'Antoine).
    HeaderFooterPreview.setHeaderFooterData({ enabled: true, differentFirstPage: false, header: { default: '', first: '' }, footer: { default: '<p>Avenant 1 - pied de page</p>', first: '' } });
  }, PARAGRAPHS);
  await page.waitForTimeout(1200);
  return { page, context };
}

const rectOf = (page, sel) => page.evaluate((s) => {
  const e = document.querySelector(s); if (!e) return null;
  const r = e.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
}, sel);
async function hover(page, sel) {
  const c = await rectOf(page, sel);
  if (!c) throw new Error('introuvable : ' + sel);
  await page.mouse.move(c.x - 14, c.y - 6, { steps: 2 }); await page.mouse.move(c.x, c.y, { steps: 4 });
  await page.waitForTimeout(150);
  return c;
}
async function clickRow(page, rowSel) {
  const btn = await hover(page, '#v2-btn-collab');
  const row = await rectOf(page, rowSel);
  await page.mouse.move(btn.x, row.y, { steps: 10 });
  await page.mouse.move(row.x, row.y, { steps: 4 });
  await page.waitForTimeout(120);
  await page.mouse.click(row.x, row.y);
}
const away = async (page) => { await page.mouse.move(120, 392, { steps: 6 }); await page.waitForTimeout(250); };
async function clickAt(page, sel) {
  await away(page);
  const c = await rectOf(page, sel);
  if (!c) throw new Error('introuvable : ' + sel);
  await page.mouse.move(c.x, c.y, { steps: 4 });
  await page.mouse.click(c.x, c.y);
}

// Les bandes d'une page (Édition : `#editor-container`, Lecture : `#reader-container`) et la feuille qu'elles doivent border.
const seamState = (page, reader) => page.evaluate((rd) => {
  const root = document.getElementById(rd ? 'reader-container' : 'editor-container');
  const sheet = rd ? root.querySelector('.reader-content') : root.querySelector('.v2-page-sheet');
  if (!sheet) return { n: 0, bands: [], sheetLeft: 0, sheetWidth: 0, overflowX: 0 };
  const sr = sheet.getBoundingClientRect();
  const bands = Array.from(root.querySelectorAll('.v2-page-band')).map((band) => { const r = band.getBoundingClientRect(); return [Math.round(r.left * 10) / 10, Math.round(r.width * 10) / 10]; });
  return { n: bands.length, bands, sheetLeft: Math.round(sr.left * 10) / 10, sheetWidth: Math.round(sr.width * 10) / 10, overflowX: root.scrollWidth - root.clientWidth, containerWidth: Math.round(root.getBoundingClientRect().width) };
}, reader);
const aligned = s => s.n >= 1 && s.bands.every(([left, width]) => Math.abs(left - s.sheetLeft) <= 0.6 && Math.abs(width - s.sheetWidth) <= 0.6);
// Attend la pagination (200 ms de pause, davantage sur un long texte) : l'état rendu au plus 3 s après, dès que les bandes sont calées.
async function settled(page, reader) {
  let s = await seamState(page, reader);
  for (let waited = 0; waited < 3000 && !aligned(s); waited += 150) { await page.waitForTimeout(150); s = await seamState(page, reader); }
  return s;
}
let shotNo = 0;
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, String(++shotNo).padStart(2, '0') + '-' + name + '.png') }); };

// Le geste vient d'être fait : les bandes sont calées à l'instant (80 ms, avant la pause de 200 ms de la pagination) puis une fois la pagination refaite, sans barre de défilement horizontale de plus.
async function expectFollows(page, label, { reader = false, start = null, moved = null } = {}) {
  await page.waitForTimeout(80);
  const quick = await seamState(page, reader);
  const slid = start !== null && moved !== null ? Math.abs(quick.sheetLeft - start.sheetLeft) : null;
  if (moved !== null) check(`${label} : la page a glissé (${slid} px), le test mesure bien quelque chose`, slid !== null && (moved ? slid > 20 : slid < 1), { start: start && start.sheetLeft, now: quick.sheetLeft });
  const quickOk = reader ? true : aligned(quick);
  if (!reader) check(`${label} : à l'instant, les bandes bordent déjà la feuille`, quickOk, quick);
  const final = await settled(page, reader);
  check(`${label} : les bandes (${final.n}) ont le bord gauche et la largeur de la feuille`, aligned(final), final);
  check(`${label} : aucune barre de défilement horizontale de plus`, final.overflowX <= 1, final.overflowX);
  return final;
}

// 1) à 5) Édition.
async function editionSuite(L, page, { wide }) {
  const start = await settled(page, false);
  check(`${L} : au départ, les bandes (${start.n}) bordent la feuille (au moins deux pages)`, aligned(start) && start.n >= 2, start);
  await shot(page, `${L}-depart`);

  // 1) Le volet « Modifications », l'onglet « Commentaires », la fermeture.
  await clickRow(page, '#v2-btn-track-pane');
  let s = await expectFollows(page, `${L} : volet « Modifications » ouvert`, { start, moved: true });
  await shot(page, `${L}-volet-modifications`);
  await away(page);
  await clickRow(page, '#v2-btn-comment-pane');
  s = await expectFollows(page, `${L} : onglet « Commentaires »`, { start, moved: true });
  await away(page);
  await clickRow(page, '#v2-btn-comment-pane');
  s = await expectFollows(page, `${L} : volet fermé`, { start, moved: false });
  check(`${L} : fermé, la page est revenue où elle était`, Math.abs(s.sheetLeft - start.sheetLeft) < 1, { start: start.sheetLeft, now: s.sheetLeft });

  // Une lettre tapée au vrai clavier volet ouvert : la pagination d'une frappe ne ramène pas les bandes où elles étaient.
  await away(page);
  await clickRow(page, '#v2-btn-track-pane');
  await settled(page, false);
  await page.evaluate(() => { EditorCore.getEditor().commands.focus('start'); });
  await page.keyboard.type('x');
  await expectFollows(page, `${L} : lettre tapée, volet ouvert`, { start, moved: true });
  await away(page);
  await clickRow(page, '#v2-btn-track-pane');
  await expectFollows(page, `${L} : volet refermé après la frappe`, { start, moved: false });
  await page.evaluate(() => { EditorCore.getEditor().commands.undo(); });
  await page.waitForTimeout(400);

  // 2) Le contrôle du style de l'État : même mise en page (marge à droite). L'extension de GFS n'est pas là, son verrou est simulé.
  const stateOpened = await page.evaluate(() => {
    try {
      StateStyle.lock = () => ({});
      return !!StateCheckPane.open();
    } catch (e) { return String(e && e.message || e); }
  });
  if (stateOpened === true) {
    await expectFollows(page, `${L} : contrôle du style de l'État ouvert`, { start, moved: true });
    await page.evaluate(() => StateCheckPane.closePane({ focus: false }));
    await expectFollows(page, `${L} : contrôle du style de l'État fermé`, { start, moved: false });
  } else {
    check(`${L} : le contrôle du style de l'État s'ouvre (verrou simulé)`, false, stateOpened);
  }

  // 3) Le plan du document : il pousse le texte au-delà de 900 px, il passe par-dessus en dessous (la page ne bouge alors pas). Ouvert, sa languette se cache : son bouton « Fermer » le referme.
  await clickAt(page, '#v2-outline-tab');
  await expectFollows(page, `${L} : plan du document ouvert`, { start, moved: wide });
  await shot(page, `${L}-plan`);
  await clickAt(page, '.pp-outline-close');
  await expectFollows(page, `${L} : plan du document fermé`, { start, moved: false });

  // 4) « Insérer depuis » de Slides+ : la règle de extensions/diapositives/slide-import.css (200 px de volet + 14 px) posée à la main.
  await page.addStyleTag({ content: 'body.pp-slide-import-on #editor-container { padding-right: calc(200px + 14px); }' });
  await page.evaluate(() => document.body.classList.add('pp-slide-import-on'));
  await expectFollows(page, `${L} : volet « Insérer depuis » (marge à droite du conteneur)`, { start, moved: true });
  await page.evaluate(() => document.body.classList.remove('pp-slide-import-on'));
  await expectFollows(page, `${L} : volet « Insérer depuis » refermé`, { start, moved: false });

  // 5) La recherche, le panneau du haut replié puis déplié, une fenêtre plus étroite puis rétablie.
  await clickAt(page, '#v2-btn-find');
  await expectFollows(page, `${L} : recherche ouverte`, { start });
  await page.keyboard.press('Escape');
  await expectFollows(page, `${L} : recherche fermée`, { start });
  await clickAt(page, '#v2-bar-fold-tab');
  await expectFollows(page, `${L} : panneau du haut replié`, { start });
  await shot(page, `${L}-panneau-replie`);
  await clickAt(page, '#v2-bar-fold-tab');
  await expectFollows(page, `${L} : panneau du haut déplié`, { start });
  const size = page.viewportSize();
  await page.setViewportSize({ width: Math.round(size.width * 0.8), height: size.height });
  await expectFollows(page, `${L} : fenêtre plus étroite`, { start });
  await page.setViewportSize(size);
  const back = await expectFollows(page, `${L} : fenêtre rétablie`, { start });
  check(`${L} : fenêtre rétablie, la page est revenue où elle était`, Math.abs(back.sheetLeft - start.sheetLeft) < 1, { start: start.sheetLeft, now: back.sheetLeft });
  return start;
}

// 6) Lecture : les bandes de la page lue, sans volet puis avec le plan ouvert.
async function readingSuite(L, page, { wide }) {
  await clickAt(page, '#btn-mode-read');
  await page.waitForTimeout(1200);
  const start = await settled(page, true);
  check(`${L} : en Lecture, les bandes (${start.n}) bordent la feuille (au moins deux pages)`, aligned(start) && start.n >= 2, start);
  await clickAt(page, '#v2-outline-tab');
  const open = await expectFollows(page, `${L} : en Lecture, plan du document ouvert`, { reader: true, start, moved: wide });
  await shot(page, `${L}-lecture-plan`);
  await clickAt(page, '.pp-outline-close');
  const closed = await expectFollows(page, `${L} : en Lecture, plan du document fermé`, { reader: true, start, moved: false });
  check(`${L} : en Lecture, fermé, la page est revenue où elle était`, Math.abs(closed.sheetLeft - start.sheetLeft) < 1, { start: start.sheetLeft, now: closed.sheetLeft });
  const size = page.viewportSize();
  await page.setViewportSize({ width: Math.round(size.width * 0.8), height: size.height });
  await expectFollows(page, `${L} : en Lecture, fenêtre plus étroite`, { reader: true });
  await page.setViewportSize(size);
  await expectFollows(page, `${L} : en Lecture, fenêtre rétablie`, { reader: true });
  await clickAt(page, '#btn-mode-edit');
  await page.waitForTimeout(800);
  const edit = await settled(page, false);
  check(`${L} : de retour en Édition, les bandes bordent la feuille`, aligned(edit), edit);
  return open;
}

// Page réduite par Ctrl + moins (au vrai clavier) jusqu'à ce que la feuille tienne dans le conteneur rétréci par un volet.
async function shrinkPage(page) {
  await page.evaluate(() => { EditorCore.getEditor().commands.focus('end'); });
  for (let i = 0; i < 6; i++) { await page.keyboard.press('Control+Minus'); await page.waitForTimeout(120); }
  await page.waitForTimeout(900);
}

const CASES = [
  { L: '700x400 clair', width: 700, height: 400, dark: false, en: false, shrink: true, wide: false },
  { L: '700x400 sombre anglais', width: 700, height: 400, dark: true, en: true, shrink: true, wide: false },
  { L: '1274x435 (capture d\'Antoine)', width: 1274, height: 435, dark: false, en: false, shrink: false, wide: true },
];
for (const c of CASES) {
  console.log(`\n== ${c.L} ==`);
  const { page, context } = await openPage(c);
  if (c.shrink) {
    await shrinkPage(page);
    const s = await seamState(page, false);
    check(`${c.L} : la page réduite (${s.sheetWidth} px) tient dans le conteneur rétréci par un volet (452 px)`, s.sheetWidth > 0 && s.sheetWidth < 400, s);
  }
  await editionSuite(c.L, page, { wide: c.wide });
  await readingSuite(c.L, page, { wide: c.wide });
  await context.close();
}

check('aucune erreur de page', pageErrors.length === 0, pageErrors.slice(0, 3));
console.log(`\n${total - failures}/${total} passés`);
await browser.close();
server.close();
process.exit(failures ? 1 : 0);
