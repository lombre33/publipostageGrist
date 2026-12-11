#!/usr/bin/env node
// « Autres formes de puces… » (js/bullet-format.js, ligne du menu Liste : le signe de la puce ; chantier 9d de « Import PowerPoint sans perte ») : le panneau de 700x400 d'Antoine, à la VRAIE souris (page.mouse) et au vrai clavier,
// en clair, en sombre et en anglais. Ce que scenarios-bullet-format.js ne peut pas voir depuis la page :
//  - au survol de l'icône Liste, le volet s'ouvre dans le panneau et sa ligne « Autres formes de puces… » (« More bullet shapes… ») est visible, au premier plan, lisible, avec son nom (français, anglais) ; hors d'une liste à puces elle n'est PAS grisée (demande du 11/12) : un clic ouvre la fenêtre, « Valider » pose la liste avec le signe, UN Ctrl+Z la retire ;
//  - la rangée de signes du menu Liste (➢ ➔ ✓ ❖, 11/12) : quatre boutons nommés, dans le panneau, un vrai clic pose la liste avec le signe, le bouton du signe est enfoncé, un autre signe ou le disque le remplace, un Ctrl+Z par geste ;
//  - dans une liste à puces, un vrai clic sur la ligne ouvre la fenêtre : titre, champ, les 32 signes en quatre rangées nommées, indication et boutons tiennent dans le panneau SANS défilement, le champ a le clavier ;
//  - un signe tapé (➢) puis Entrée devient la puce de la liste (le `::marker` le montre), seulement celle de cette liste ; UN Ctrl+Z le retire, Ctrl+Maj+Z le remet ;
//  - un signe courant choisi à la souris puis « Valider » ; « Par défaut » rend le rond ; un bouton de style (carré) retire le signe choisi ;
//  - une saisie de plusieurs caractères garde la fenêtre ouverte, dit pourquoi, grise « Valider », Entrée ne fait rien ; Échap ferme sans toucher au document.
// Lancé par run-headless.mjs (groupe Node "bulletFormatMouse", cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-bullet-format-mouse.mjs
// BULLET_FORMAT_SHOTS=<dossier> : enregistre aussi des captures (à relire à l'œil) ; sans elle, rien n'est écrit.
import { createServer } from 'node:http';
import { readFile, stat, writeFile, mkdir } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, resolve, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const CACHE = join(ROOT, 'dev-tests', '.offline-cache');
const PORT = Number(process.env.BULLET_FORMAT_MOUSE_PORT || 8963);
const SHOTS = process.env.BULLET_FORMAT_SHOTS || '';
const WIDTH = 700;
const HEIGHT = 400;
if (SHOTS) await mkdir(SHOTS, { recursive: true });

// Même régénération du harnais et même miroir hors-ligne que dev-tests/verify-keep-next-mouse.mjs.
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
if (!OFFLINE) console.log('[verify-bullet-format-mouse] miroir hors-ligne absent (dev-tests/offline-deps.sh) - les CDN seront appelés en direct.');

const require = createRequire(import.meta.url);
const { chromium } = require('/opt/node22/lib/node_modules/playwright');

let total = 0, failures = 0;
function check(name, pass, notes) {
  total++;
  if (pass) console.log('  ok   - ' + name);
  else { failures++; console.log('  FAIL - ' + name + (notes !== undefined ? ' (' + JSON.stringify(notes) + ')' : '')); }
}

const browser = await chromium.launch({ args: ['--no-sandbox', '--font-render-hinting=none'] });
const context = await browser.newContext({ bypassCSP: true, viewport: { width: WIDTH, height: HEIGHT } });
const page = await context.newPage();
const pageErrors = [];
const consoleProblems = [];
page.on('pageerror', e => { pageErrors.push(e.message); console.log('[pageerror]', e.message); });
// Un avertissement de ProseMirror ou de TipTap (sélection invalide, contenu refusé) trahit un geste qui n'a pas la forme attendue : aucun ne doit sortir pendant le parcours.
page.on('console', m => { if ((m.type() === 'warning' || m.type() === 'error') && /TextSelection|Invalid content|RangeError|bulletFormat|bullet-format/i.test(m.text())) consoleProblems.push(m.text()); });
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

const nativeDialogs = [];
page.on('dialog', async d => { nativeDialogs.push(d.type() + ' : ' + d.message()); await d.dismiss(); });

async function snap(name) { if (SHOTS) await page.screenshot({ path: join(SHOTS, name + '.png') }); }
const centerOf = selector => page.evaluate(sel => {
  const el = document.querySelector(sel);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height };
}, selector);
const html = () => page.evaluate(() => Editor.getHTML());


const ROW = '#v2-btn-bullet-char';
const MAIN = '#v2-btn-bullet';
const hit = selector => page.evaluate(({ sel, width, height }) => {
  const el = document.querySelector(sel);
  if (!el) return { found: false };
  const r = el.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const top = document.elementFromPoint(x, y);
  return { found: true, x, y, w: r.width, h: r.height, box: [r.left, r.top, r.right, r.bottom].map(Math.round), inPanel: r.left >= -0.5 && r.top >= -0.5 && r.right <= width + 0.5 && r.bottom <= height + 0.5, onTop: !!top && (top === el || el.contains(top)) };
}, { sel: selector, width: WIDTH, height: HEIGHT });
const seen = b => b.found && b.inPanel && b.onTop && b.w > 8 && b.h > 8;
const rowState = () => page.evaluate(sel => {
  const row = document.querySelector(sel);
  return { label: row.textContent.trim(), aria: row.getAttribute('aria-label'), disabled: row.getAttribute('aria-disabled') === 'true', title: row.title || '' };
}, ROW);
const windowState = () => page.evaluate(({ width, height }) => {
  const overlay = document.getElementById('pp-bulletfmt-modal');
  if (!overlay) return { shown: false };
  const shown = overlay.style.display !== 'none';
  const seenIn = (el) => {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.left < -0.5 || r.top < -0.5 || r.right > width + 0.5 || r.bottom > height + 0.5) return false;
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!top && (top === el || el.contains(top));
  };
  const input = document.getElementById('pp-bulletfmt-char');
  const box = overlay.querySelector('.pp-modal-box');
  const buttons = Array.from(overlay.querySelectorAll('.pp-modal-actions button'));
  const presets = Array.from(overlay.querySelectorAll('.pp-bulletfmt-preset'));
  const error = document.getElementById('pp-bulletfmt-error');
  const hint = document.getElementById('pp-bulletfmt-hint');
  const ok = overlay.querySelector('.var-modal-primary');
  const body = overlay.querySelector('.pp-modal-body');
  const active = document.activeElement;
  return {
    shown,
    boxIn: shown && seenIn(box),
    titleIn: shown && seenIn(overlay.querySelector('h3')),
    title: overlay.querySelector('h3').textContent.trim(),
    buttonsIn: shown && buttons.length === 3 && buttons.every(seenIn),
    buttons: buttons.map(b => b.textContent.trim()),
    inputIn: shown && seenIn(input),
    presetsIn: shown && presets.length === 32 && presets.every(seenIn),
    presetsPressed: presets.filter(p => p.getAttribute('aria-pressed') === 'true').map(p => p.textContent),
    labels: Array.from(overlay.querySelectorAll('.pp-parafmt-label')).map(l => l.textContent.trim()),
    value: input.value,
    invalid: input.getAttribute('aria-invalid') === 'true',
    focus: active && active.id,
    selected: active === input ? input.selectionStart === 0 && input.selectionEnd === input.value.length && input.value.length > 0 : false,
    error: error.hidden ? '' : error.textContent.trim(),
    hint: hint.textContent.trim(),
    hintIn: shown && seenIn(hint),
    okDisabled: ok.disabled,
    scrolls: body.scrollHeight > body.clientHeight + 1,
  };
}, { width: WIDTH, height: HEIGHT });
// Le signe que l'éditeur dessine pour l'item qui porte `text` (le `content` de son ::marker), sans les guillemets.
const markerOf = text => page.evaluate((needle) => {
  const li = Array.from(document.querySelectorAll('.tiptap li')).find(item => item.textContent.indexOf(needle) !== -1);
  return li ? getComputedStyle(li, '::marker').content.replace(/^"|"$/g, '') : null;
}, text);
// La couleur et la taille que l'éditeur dessine pour la puce de l'item qui porte `text`.
const lookOf = text => page.evaluate((needle) => {
  const li = Array.from(document.querySelectorAll('.tiptap li')).find(item => item.textContent.indexOf(needle) !== -1);
  if (!li) return null;
  const style = getComputedStyle(li, '::marker');
  return { color: style.color, size: Math.round(parseFloat(style.fontSize) * 75) / 100 };
}, text);
const pointOf = (text, at = 0.5) => page.evaluate(({ text, at }) => {
  const walker = document.createTreeWalker(document.querySelector('.tiptap'), NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walker.nextNode())) {
    const i = n.textContent.indexOf(text);
    if (i < 0) continue;
    const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + text.length);
    const b = r.getBoundingClientRect();
    return { x: b.left + b.width * at, y: b.top + b.height / 2 };
  }
  return null;
}, { text, at });
async function setDoc(doc) {
  await page.evaluate(d => { Editor.setHTML(d); }, doc);
  await page.mouse.move(WIDTH / 2, HEIGHT - 20, { steps: 3 });
  await page.waitForTimeout(300);
}
async function clickText(text, at = 0.5) {
  const p = await pointOf(text, at);
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(250);
}
async function openMenu() {
  const c = await centerOf(MAIN);
  await page.mouse.move(c.x, c.y + 150);
  await page.mouse.move(c.x, c.y, { steps: 4 });
  await page.waitForTimeout(350);
  return c;
}
async function closeMenu() {
  await page.mouse.move(WIDTH / 2, HEIGHT - 20, { steps: 3 });
  await page.waitForTimeout(250);
}
async function pressRow({ click = true } = {}) {
  const c = await openMenu();
  const r = await centerOf(ROW);
  const x = Math.min(Math.max(c.x, r.l + 8), r.r - 8);
  await page.mouse.move(x, r.y, { steps: 8 });
  await page.waitForTimeout(100);
  if (click) { await page.mouse.click(x, r.y); await page.waitForTimeout(350); }
  return { x, y: r.y };
}
async function clickButton(label) {
  const point = await page.evaluate((text) => {
    const button = Array.from(document.querySelectorAll('#pp-bulletfmt-modal .pp-modal-actions button')).find(b => b.textContent.trim() === text);
    if (!button) return null;
    const r = button.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, label);
  if (!point) return false;
  await page.mouse.move(point.x, point.y, { steps: 3 });
  await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(350);
  return true;
}
async function clickField(id) {
  const point = await page.evaluate((fieldId) => {
    const r = document.getElementById(fieldId).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, id);
  await page.mouse.move(point.x, point.y, { steps: 3 });
  await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(150);
}
async function clickSwatch(color) {
  const point = await page.evaluate((c) => {
    const button = Array.from(document.querySelectorAll('#pp-bulletfmt-modal .pp-bulletfmt-swatch')).find(b => b.dataset.color === c);
    if (!button) return null;
    const r = button.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, color);
  if (!point) return false;
  await page.mouse.move(point.x, point.y, { steps: 3 });
  await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(200);
  return true;
}
const fieldsOf = () => page.evaluate(() => ({
  color: document.getElementById('pp-bulletfmt-color').value,
  size: document.getElementById('pp-bulletfmt-size').value,
  swatches: Array.from(document.querySelectorAll('#pp-bulletfmt-modal .pp-bulletfmt-swatch[aria-pressed="true"]')).map(b => b.dataset.color),
  invalid: ['pp-bulletfmt-color', 'pp-bulletfmt-size'].filter(id => document.getElementById(id).getAttribute('aria-invalid') === 'true'),
  error: document.getElementById('pp-bulletfmt-error').hidden ? '' : document.getElementById('pp-bulletfmt-error').textContent.trim(),
  ok: !document.querySelector('#pp-bulletfmt-modal .var-modal-primary').disabled,
  scrolls: (() => { const body = document.querySelector('#pp-bulletfmt-modal .pp-modal-body'); return body.scrollHeight > body.clientHeight + 1; })(),
}));
async function clickPreset(char) {
  const point = await page.evaluate((c) => {
    const button = Array.from(document.querySelectorAll('#pp-bulletfmt-modal .pp-bulletfmt-preset')).find(b => b.textContent === c);
    if (!button) return null;
    const r = button.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, char);
  if (!point) return false;
  await page.mouse.move(point.x, point.y, { steps: 3 });
  await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(200);
  return true;
}

const DOC = '<ul><li><p>Alpha liste</p></li></ul><ul><li><p>Beta liste</p></li></ul><p>Libre texte</p>';

async function run(theme) {
  const T = theme;
  const en = (await page.evaluate(() => I18n.getLang())) === 'en';
  const texts = en
    ? { row: 'More bullet shapes…', aria: 'More bullet shapes: choose the character, color and size of the bullet', title: 'Bullet', labels: ['Character', 'Arrows', 'Checks and boxes', 'Shapes', 'Others', 'Color', 'Size (pt)'], quick: ['Arrowhead bullet ➢', 'Arrow bullet ➔', 'Check mark bullet ✓', 'Diamonds bullet ❖'], buttons: ['Default', 'Cancel', 'Confirm'] }
    : { row: 'Autres formes de puces…', aria: 'Autres formes de puces : choisir le signe, la couleur et la taille de la puce', title: 'Puce', labels: ['Signe', 'Flèches', 'Coches et cases', 'Formes', 'Autres', 'Couleur', 'Taille (pt)'], quick: ['Puce flèche ➢', 'Puce flèche pleine ➔', 'Puce coche ✓', 'Puce losanges ❖'], buttons: ['Par défaut', 'Annuler', 'Valider'] };

  // 1) Hors d'une liste à puces (demande du 11/12 : « le menu grisé quand on n'a pas déjà une liste à puces, ça n'a pas de sens ») : la ligne est là, ACTIVE, sans info-bulle ; un vrai clic ouvre la fenêtre, un signe choisi à la souris
  // puis « Valider » pose la liste à puces avec ce signe sur le texte simple, et UN Ctrl+Z la retire.
  await setDoc(DOC);
  await clickText('Libre');
  await pressRow({ click: false });
  const free = await hit(ROW);
  const freeState = await rowState();
  check(`${T}, hors d'une liste : la ligne « ${texts.row} » est visible, au premier plan, dans le panneau`, seen(free), free);
  check(`${T}, hors d'une liste : elle n'est pas grisée, sans info-bulle, son nom est « ${texts.row} »`, !freeState.disabled && freeState.title === '' && freeState.label === texts.row && freeState.aria === texts.aria, freeState);
  await snap(`bullet-${T}-row-outside-a-list`);
  await page.mouse.click(free.x, free.y);
  await page.waitForTimeout(350);
  const outside = await windowState();
  check(`${T}, hors d'une liste : un clic sur la ligne ouvre la fenêtre, le champ du signe est vide`, outside.shown && outside.value === '', outside);
  const preset = await hit('#pp-bulletfmt-modal .pp-bulletfmt-preset[aria-label$="➢"]');
  await page.mouse.click(preset.x, preset.y);
  await page.waitForTimeout(150);
  const ok = await hit('#pp-bulletfmt-modal .var-modal-primary');
  await page.mouse.click(ok.x, ok.y);
  await page.waitForTimeout(350);
  check(`${T}, hors d'une liste : « ${texts.buttons[2]} » pose la liste à puces avec ➢ sur « Libre », la fenêtre se ferme`, !(await windowState()).shown && (await markerOf('Libre')) === '➢ ' && (await markerOf('Alpha')) === '• ', { libre: await markerOf('Libre'), alpha: await markerOf('Alpha') });
  await snap(`bullet-${T}-created-from-text`);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(300);
  check(`${T}, hors d'une liste : UN Ctrl+Z rend le texte simple (plus de puce)`, (await markerOf('Libre')) === null, await markerOf('Libre'));
  await closeMenu();

  // 1 bis) La rangée de signes du menu Liste (➢ ➔ ✓ ❖, demande du 11/12) : au survol de l'icône Liste, les quatre boutons sont dans le panneau, au premier plan, nommés ; un vrai clic sur ➢ pose la liste avec ce signe
  // sur le texte simple, le bouton du signe est enfoncé (et aucun des trois styles), UN Ctrl+Z la retire ; un clic sur ❖ change le signe de la même liste ; le bouton « disque » le retire.
  await setDoc(DOC);
  await clickText('Libre');
  await openMenu();
  const quick = [];
  for (const [i, key] of ['arrowhead', 'arrow', 'check', 'diamonds'].entries()) quick.push(Object.assign({ key }, await hit('#v2-btn-bullet-sign-' + key), { name: await page.evaluate(k => document.getElementById('v2-btn-bullet-sign-' + k).getAttribute('aria-label'), key) }));
  check(`${T}, le menu Liste : les quatre signes ➢ ➔ ✓ ❖ sont dans le panneau, au premier plan, assez grands`, quick.every(b => seen(b) && b.w >= 24 && b.h >= 24), quick);
  check(`${T}, le menu Liste : chaque signe est nommé en ${en ? 'anglais' : 'français'}`, JSON.stringify(quick.map(b => b.name)) === JSON.stringify(texts.quick), quick.map(b => b.name));
  const rowAgain = await hit(ROW);
  check(`${T}, le menu Liste, rangée de signes comprise : la ligne « ${texts.row} » reste visible dans le panneau`, seen(rowAgain), rowAgain);
  await snap(`bullet-${T}-menu-signs`);
  await page.mouse.move(quick[0].x, quick[0].y, { steps: 6 });
  await page.waitForTimeout(150);
  await page.mouse.click(quick[0].x, quick[0].y);
  await page.waitForTimeout(350);
  check(`${T}, un clic sur ➢ pose la liste à puces avec ➢ sur « Libre » seul`, (await markerOf('Libre')) === '➢ ' && (await markerOf('Alpha')) === '• ', { libre: await markerOf('Libre'), alpha: await markerOf('Alpha') });
  await openMenu();
  const pressedNow = await page.evaluate(() => ['arrowhead', 'arrow', 'check', 'diamonds', 'disc'].filter(k => document.getElementById(k === 'disc' ? 'v2-btn-bullet-disc' : 'v2-btn-bullet-sign-' + k).classList.contains('is-active')));
  check(`${T}, le bouton ➢ est enfoncé, ni le disque ni un autre signe`, JSON.stringify(pressedNow) === JSON.stringify(['arrowhead']), pressedNow);
  const diamonds = await hit('#v2-btn-bullet-sign-diamonds');
  await page.mouse.move(diamonds.x, diamonds.y, { steps: 5 });
  await page.mouse.click(diamonds.x, diamonds.y);
  await page.waitForTimeout(350);
  check(`${T}, un clic sur ❖ change le signe de la même liste`, (await markerOf('Libre')) === '❖ ', await markerOf('Libre'));
  await openMenu();
  const disc = await hit('#v2-btn-bullet-disc');
  await page.mouse.move(disc.x, disc.y, { steps: 5 });
  await page.mouse.click(disc.x, disc.y);
  await page.waitForTimeout(350);
  check(`${T}, le bouton disque retire le signe : la puce est le rond`, (await markerOf('Libre')) === '• ', await markerOf('Libre'));
  await closeMenu();
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(250);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(250);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(300);
  check(`${T}, trois Ctrl+Z (un par geste) rendent le texte simple`, (await markerOf('Libre')) === null, await markerOf('Libre'));

  // 2) Dans une liste à puces : un vrai clic ouvre la fenêtre.
  await setDoc(DOC);
  await clickText('Alpha');
  await pressRow({ click: false });
  const inList = await rowState();
  check(`${T}, dans une liste à puces : la ligne est active, sans info-bulle`, !inList.disabled && inList.title === '', inList);
  await page.mouse.click((await hit(ROW)).x, (await hit(ROW)).y);
  await page.waitForTimeout(350);
  const w1 = await windowState();
  check(`${T}, la fenêtre s'ouvre : titre « ${texts.title} », libellés, trois boutons, tout dans le panneau, sans défilement`, w1.shown && w1.boxIn && w1.titleIn && w1.title === texts.title && JSON.stringify(w1.labels) === JSON.stringify(texts.labels) && w1.buttonsIn && JSON.stringify(w1.buttons) === JSON.stringify(texts.buttons) && !w1.scrolls, w1);
  check(`${T}, les 32 signes de la galerie et l'indication sont visibles dans le panneau ; le champ a le clavier`, w1.presetsIn && w1.inputIn && w1.hintIn && w1.focus === 'pp-bulletfmt-char' && w1.value === '', w1);
  await snap(`bullet-${T}-window`);

  // 3) Un signe tapé puis Entrée : la puce de cette liste seulement.
  await page.keyboard.type('➢', { delay: 20 });
  const w2 = await windowState();
  check(`${T}, le signe tapé est dans le champ et « ${texts.buttons[2]} » reste actif`, w2.value === '➢' && !w2.okDisabled && w2.error === '' && JSON.stringify(w2.presetsPressed) === JSON.stringify(['➢']), w2);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(350);
  check(`${T}, Entrée valide et ferme : la puce de « Alpha » est ➢, celle de « Beta » reste le rond`, !(await windowState()).shown && (await markerOf('Alpha')) === '➢ ' && (await markerOf('Beta')) === '• ', { alpha: await markerOf('Alpha'), beta: await markerOf('Beta') });
  await snap(`bullet-${T}-applied`);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(250);
  check(`${T}, UN Ctrl+Z retire le signe`, (await markerOf('Alpha')) === '• ', await markerOf('Alpha'));
  await page.keyboard.press('Control+Shift+z');
  await page.waitForTimeout(250);
  check(`${T}, Ctrl+Maj+Z le remet`, (await markerOf('Alpha')) === '➢ ', await markerOf('Alpha'));

  // 4) Un signe courant choisi à la souris, puis « Valider ».
  await clickText('Alpha');
  await pressRow();
  const w3 = await windowState();
  check(`${T}, la fenêtre rouverte montre le signe de la liste, sélectionné, et son bouton enfoncé`, w3.shown && w3.value === '➢' && w3.selected && JSON.stringify(w3.presetsPressed) === JSON.stringify(['➢']), w3);
  await clickPreset('✓');
  const w4 = await windowState();
  check(`${T}, un clic sur ✓ le met dans le champ et enfonce son bouton`, w4.value === '✓' && JSON.stringify(w4.presetsPressed) === JSON.stringify(['✓']), w4);
  await clickButton(texts.buttons[2]);
  check(`${T}, « ${texts.buttons[2]} » pose ✓`, !(await windowState()).shown && (await markerOf('Alpha')) === '✓ ', await markerOf('Alpha'));

  // 5) Plusieurs caractères : la fenêtre reste ouverte, dit pourquoi, Entrée ne fait rien ; Échap ferme sans toucher.
  await clickText('Alpha');
  await pressRow();
  await page.keyboard.type('ab', { delay: 20 });
  const w5 = await windowState();
  check(`${T}, deux caractères : l'erreur est dite, le champ marqué, « ${texts.buttons[2]} » grisé`, w5.invalid && w5.error !== '' && w5.okDisabled, w5);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(250);
  check(`${T}, Entrée sur une saisie refusée laisse la fenêtre ouverte et la puce intacte`, (await windowState()).shown && (await markerOf('Alpha')) === '✓ ', { alpha: await markerOf('Alpha') });
  await snap(`bullet-${T}-error`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check(`${T}, Échap ferme sans toucher au document`, !(await windowState()).shown && (await markerOf('Alpha')) === '✓ ', { alpha: await markerOf('Alpha') });

  // 6) « Par défaut » rend le rond ; un bouton de style retire le signe choisi.
  await clickText('Alpha');
  await pressRow();
  await clickButton(texts.buttons[0]);
  const w6 = await windowState();
  check(`${T}, « ${texts.buttons[0]} » vide le champ sans fermer la fenêtre`, w6.shown && w6.value === '' && !w6.okDisabled, w6);
  await clickButton(texts.buttons[2]);
  check(`${T}, valider un champ vide rend le rond`, (await markerOf('Alpha')) === '• ', await markerOf('Alpha'));
  await clickText('Alpha');
  await pressRow();
  await page.keyboard.type('◆', { delay: 20 });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  await openMenu();
  const square = await centerOf('#v2-btn-bullet-square');
  await page.mouse.move(square.x, square.y, { steps: 6 });
  await page.mouse.click(square.x, square.y);
  await page.waitForTimeout(300);
  check(`${T}, le bouton « carré » de la liste retire le signe choisi : la puce est le carré`, (await markerOf('Alpha')) === '* ', await markerOf('Alpha'));
  await closeMenu();

  // 7) La couleur et la taille de la puce (lot 9e) : posées sur le point du curseur seul, en un pas d'historique, sans toucher au signe.
  const beta = await lookOf('Beta');
  await clickText('Alpha');
  await pressRow();
  const f0 = await fieldsOf();
  check(`${T}, la fenêtre a ses deux champs vides (« comme le texte »), sans défilement ni erreur`, f0.color === '' && f0.size === '' && !f0.scrolls && f0.error === '' && f0.ok && f0.swatches.length === 0, f0);
  await clickField('pp-bulletfmt-color');
  await page.keyboard.type('cc0000', { delay: 20 });
  await clickField('pp-bulletfmt-size');
  await page.keyboard.type('20', { delay: 20 });
  const f1 = await fieldsOf();
  check(`${T}, un code sans dièse et une taille tapés : pas d'erreur, « ${texts.buttons[2]} » actif`, f1.color === 'cc0000' && f1.size === '20' && f1.error === '' && f1.ok, f1);
  await snap(`bullet-${T}-look`);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(350);
  const alphaLook = await lookOf('Alpha');
  check(`${T}, Entrée pose la puce rouge de 20 pt sur « Alpha » seul, le signe est resté`, !(await windowState()).shown && alphaLook.color === 'rgb(204, 0, 0)' && alphaLook.size === 20 && (await markerOf('Alpha')) === '* ' && JSON.stringify(await lookOf('Beta')) === JSON.stringify(beta), { alphaLook, beta: await lookOf('Beta') });
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(250);
  check(`${T}, UN Ctrl+Z retire la couleur et la taille`, JSON.stringify(await lookOf('Alpha')) === JSON.stringify(beta), await lookOf('Alpha'));
  await page.keyboard.press('Control+Shift+z');
  await page.waitForTimeout(250);
  check(`${T}, Ctrl+Maj+Z les remet`, (await lookOf('Alpha')).color === 'rgb(204, 0, 0)', await lookOf('Alpha'));
  await clickText('Alpha');
  await pressRow();
  const f2 = await fieldsOf();
  check(`${T}, rouverte, la fenêtre montre #cc0000 et 20`, f2.color === '#cc0000' && f2.size === '20', f2);
  await clickSwatch('#000000');
  const f3 = await fieldsOf();
  check(`${T}, un clic sur la teinte noire met #000000 dans le champ et l'enfonce`, f3.color === '#000000' && JSON.stringify(f3.swatches) === JSON.stringify(['#000000']), f3);
  await clickField('pp-bulletfmt-color');
  await page.keyboard.press('Control+a');
  await page.keyboard.type('rouge', { delay: 20 });
  const f4 = await fieldsOf();
  check(`${T}, un code qui n'en est pas un : l'erreur est dite, le champ marqué, « ${texts.buttons[2]} » grisé`, JSON.stringify(f4.invalid) === JSON.stringify(['pp-bulletfmt-color']) && f4.error !== '' && !f4.ok, f4);
  await page.keyboard.press('Control+a');
  await page.keyboard.type('#0a0', { delay: 20 });
  await clickField('pp-bulletfmt-size');
  await page.keyboard.press('Control+a');
  await page.keyboard.type('0,5', { delay: 20 });
  const f5 = await fieldsOf();
  check(`${T}, une taille trop petite (0,5 pt) : l'erreur de la taille est dite`, JSON.stringify(f5.invalid) === JSON.stringify(['pp-bulletfmt-size']) && f5.error !== '' && !f5.ok, f5);
  // Les tailles de 1 à 4 pt que l'import PowerPoint pose (2 et 3,5 pt) sont permises : « Valider » reste libre (avant, il restait grisé sous 4 pt).
  for (const small of ['2', '3,5']) {
    await page.keyboard.press('Control+a');
    await page.keyboard.type(small, { delay: 20 });
    const fSmall = await fieldsOf();
    check(`${T}, une petite taille de ${small} pt est permise : pas d'erreur, « ${texts.buttons[2]} » actif`, fSmall.invalid.length === 0 && fSmall.error === '' && fSmall.ok, fSmall);
  }
  await page.keyboard.press('Control+a');
  await page.keyboard.type('18,5', { delay: 20 });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(350);
  const green = await lookOf('Alpha');
  check(`${T}, #0a0 devient le vert #00aa00 et la virgule est acceptée : 18,5 pt`, green.color === 'rgb(0, 170, 0)' && green.size === 18.5, green);
  await clickText('Alpha');
  await pressRow();
  await clickButton(texts.buttons[0]);
  const f6 = await fieldsOf();
  check(`${T}, « ${texts.buttons[0]} » vide aussi la couleur et la taille`, f6.color === '' && f6.size === '', f6);
  await clickButton(texts.buttons[2]);
  check(`${T}, valider des champs vides rend à la puce la couleur et la taille du texte`, JSON.stringify(await lookOf('Alpha')) === JSON.stringify(beta), await lookOf('Alpha'));
}

async function restartIn(lang) {
  await page.evaluate(next => I18n.storeLang(next), lang);
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => typeof EditorCore !== 'undefined' && EditorCore.getEditor && EditorCore.getEditor(), null, { timeout: 60000 });
  await page.waitForFunction(() => {
    const el = document.getElementById('status-msg');
    return !!el && /prêt|ready/i.test(el.textContent || '');
  }, null, { timeout: 90000 });
}

await run('light');
await page.evaluate(() => Settings.setTheme('dark'));
await page.waitForTimeout(250);
await run('dark');
await restartIn('en');
await page.waitForTimeout(300);
await run('anglais');

check('aucune boîte native (prompt, confirm, alert) ne s’est ouverte', nativeDialogs.length === 0, nativeDialogs);
check('aucun avertissement de ProseMirror (sélection invalide, contenu refusé) pendant le parcours', consoleProblems.length === 0, consoleProblems);
check('aucune erreur JavaScript pendant le parcours', pageErrors.length === 0, pageErrors);

await browser.close();
server.close();
console.log(`\n${total - failures}/${total} passés`);
process.exit(failures ? 1 : 0);
