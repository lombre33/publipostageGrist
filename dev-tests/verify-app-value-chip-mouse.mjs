#!/usr/bin/env node
// Puce « Valeur d'une app » (js/app-values.js) à la VRAIE souris, au VRAI clavier et au VRAI presse-papiers (page.mouse / page.keyboard, Node/Playwright), à la taille du panneau Grist
// (~700x400), en français (thème clair) puis en anglais (thème sombre). dev-tests/scenarios-app-values.js vérifie la valeur DANS la page (types envoyés, durée de vie, HTML du modèle, menu,
// barre, Lecture, HTML, Markdown, PDF, Word) ; ici, ce que seuls de vrais gestes prouvent :
//  - la liste « # », onglet Puces : la ligne « Valeur d'une app » (« App value ») juste après « Smiley » (« Emoji »), entière dans le panneau, au premier plan, texte non rogné ;
//  - UN clic sur la ligne pose UNE puce à la place du « # », sélectionnée, sur une ligne, et la barre RESTE ouverte (le clic sur la liste referme les barres flottantes à la fin de son
//    « mousedown » : la sélection est reposée juste après) : ses deux champs entiers dans le panneau, au premier plan, texte et substituts lisibles (contraste >= 4,5:1) ;
//  - un clic dans le champ du nom, la frappe au vrai clavier : la puce prend le nom à chaque touche SANS que le focus quitte le champ (une seule frappe qui perdrait le focus couperait le nom) ;
//    Tab va au champ du texte sans l'app, la frappe y écrit ; Entrée rend le clavier à l'éditeur, derrière la puce (la frappe suivante s'écrit derrière), la barre se referme ;
//  - un clic sur la puce rouvre la barre, les deux champs remplis ; Entrée sur la puce (focus dans le texte) met le clavier dans le champ du nom, tout y est sélectionné ; Échap rend l'éditeur ;
//  - Ctrl + Z / Ctrl + Y : ce qu'une saisie de la barre défait ; Ctrl + C puis Ctrl + V : la puce se recopie avec son nom et son texte sans l'app ;
//  - un nom très long (le plafond de 100 caractères, sans espace) ne fait pas déborder la feuille ;
//  - la barre d'une puce posée près du bas du panneau reste entière dans le panneau ;
//  - la Lecture écrit le texte sans l'app (« Ce mois-ci » : aucune app ne demande), plus aucune puce, aucune erreur, rien ne déborde ; le retour à l'édition retrouve la puce et ses réglages.
// Lancé par run-headless.mjs (groupe Node "appValueChipMouse", cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-app-value-chip-mouse.mjs
import { createServer } from 'node:http';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, resolve, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const CACHE = join(ROOT, 'dev-tests', '.offline-cache');
const PORT = Number(process.env.APP_VALUE_CHIP_MOUSE_PORT || 9612);
const WIDTH = 700;
const HEIGHT = 400;

// Même régénération du harnais et même miroir hors-ligne que dev-tests/verify-emoji-chip-mouse.mjs.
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
] : [];
if (!OFFLINE) console.log('[verify-app-value-chip-mouse] miroir hors-ligne absent (dev-tests/offline-deps.sh) - les CDN seront appelés en direct.');

const require = createRequire(import.meta.url);
const { chromium } = require('/opt/node22/lib/node_modules/playwright');

// APP_VALUE_SHOTS=<dossier> : enregistre des captures aux moments clés, à relire à l'œil.
const SHOTS = process.env.APP_VALUE_SHOTS || '';
async function shot(page, name) { if (SHOTS) await page.screenshot({ path: join(SHOTS, name + '.png') }); }

let total = 0, failures = 0;
function check(name, pass, notes) {
  total++;
  if (pass) console.log('  ok   - ' + name);
  else { failures++; console.log('  FAIL - ' + name + (notes !== undefined ? ' (' + JSON.stringify(notes) + ')' : '')); }
}

const browser = await chromium.launch({ args: ['--no-sandbox', '--font-render-hinting=none'] });
const pageErrors = [];

// Le widget d'une personne qui a choisi sa langue dans Réglages : elle est lue dans le stockage local avant tout autre script.
async function openWidget(lang, colorScheme) {
  const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, bypassCSP: true, colorScheme, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  page.on('pageerror', e => { pageErrors.push(e.message); console.log('[pageerror]', e.message); });
  page.on('dialog', d => { pageErrors.push('boîte inattendue : ' + d.message()); d.accept().catch(() => {}); });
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
  await page.addInitScript(l => { try { localStorage.setItem('pp_lang', l); } catch (e) { /* stockage indisponible */ } }, lang);
  await page.goto(`${BASE}/_test-harness.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof EditorCore !== 'undefined' && EditorCore.getEditor && EditorCore.getEditor(), null, { timeout: 60000 });
  await page.waitForFunction(() => {
    const el = document.getElementById('status-msg');
    return !!el && /prêt|ready/i.test(el.textContent || '');
  }, null, { timeout: 90000 });
  // Aperçu A4, le réglage d'Antoine (page réduite dans le panneau).
  await page.evaluate(() => { document.getElementById('editor-container').classList.add('a4-preview'); });
  return { context, page };
}

// Centre d'un élément, entièrement dans le panneau ?, au premier plan (un contrôle recouvert par autre chose ne recevrait pas le clic) ?
async function hitTest(page, selector) {
  return page.evaluate(sel => {
    const el = document.querySelector(sel);
    if (!el) return { found: false };
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const top = document.elementFromPoint(x, y);
    return {
      found: true, x, y, left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width, h: r.height,
      inViewport: r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5,
      onTop: !!top && (top === el || el.contains(top)),
    };
  }, selector);
}
// Une ligne de liste retrouvée par son texte exact (la liste « # » n'a pas d'identifiant par ligne), et son texte tient-il dans sa boîte ?
async function hitByText(page, selector, text) {
  return page.evaluate(({ selector, text }) => {
    const el = Array.from(document.querySelectorAll(selector)).find(e => e.textContent.trim() === text);
    if (!el) return { found: false };
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const top = document.elementFromPoint(x, y);
    return {
      found: true, x, y, inViewport: r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5,
      onTop: !!top && (top === el || el.contains(top)),
      fits: el.scrollWidth <= el.clientWidth + 0.5,
    };
  }, { selector, text });
}
// La liste « # » a son propre défilement (sa hauteur est limitée à la place libre autour du curseur : à 700x400, la huitième ligne est sous le bord visible) : la molette posée sur la liste amène la ligne, comme le ferait une personne.
async function rowInView(page, text) {
  let row = await hitByText(page, '#autocomplete-box .ac-item', text);
  for (let wheels = 0; row.found && !(row.inViewport && row.onTop) && wheels < 8; wheels++) {
    const list = await hitTest(page, '#autocomplete-box .ac-items');
    await page.mouse.move(list.x, list.y);
    await page.mouse.wheel(0, 60);
    await page.waitForTimeout(120);
    row = await hitByText(page, '#autocomplete-box .ac-item', text);
  }
  return row;
}
// Vrai geste : la souris rejoint le centre en quelques pas (survol compris) puis clique.
async function realClick(page, box) {
  await page.mouse.move(box.x - 6, box.y, { steps: 2 });
  await page.mouse.move(box.x, box.y, { steps: 3 });
  await page.mouse.click(box.x, box.y);
}
// Garer la souris au bord droit de la feuille, à la hauteur visée : sur son chemin vers le texte, elle ne survole plus la barre du haut, dont un menu au survol (style de
// paragraphe, …) s'ouvrirait sous le pointeur et recevrait le clic à la place du paragraphe.
const park = (page, y) => page.mouse.move(WIDTH - 4, y);

const ROWS = {
  fr: { insert: 'Valeur d’une app', before: 'Smiley', after: 'Texte conditionnel', tab: 'Puces', generic: 'Valeur d’une app', namePlaceholder: 'Nom de la valeur', fallbackPlaceholder: 'Texte sans l’app' },
  en: { insert: 'App value', before: 'Emoji', after: 'Conditional text', tab: 'Chips', generic: 'App value', namePlaceholder: 'Value name', fallbackPlaceholder: 'Text without the app' },
};

const NAME_SEL = '.v2-timechip-toolbar.visible input[data-role="app-name"]';
const FALLBACK_SEL = '.v2-timechip-toolbar.visible input[data-role="app-fallback"]';

// Les puces « Valeur d'une app » du document : leur texte, leurs réglages, leur place, tiennent-elles dans le panneau (et dans la feuille) ?
const chipsInEditor = page => page.evaluate(() => Array.from(document.querySelectorAll('.tiptap .smart-chip[data-chip-kind="appValue"]')).map(c => {
  const r = c.getBoundingClientRect();
  const sheet = document.querySelector('.tiptap').getBoundingClientRect();
  return {
    label: c.textContent, name: c.getAttribute('data-chip-app'), fallback: c.getAttribute('data-chip-fallback'), lines: c.getClientRects().length, selected: c.classList.contains('ProseMirror-selectednode'),
    inViewport: r.width > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5,
    insideSheet: r.right <= sheet.right + 1 && r.left >= sheet.left - 1,
    x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width,
  };
}));
// La barre de la puce : ouverte ?, ses deux champs entiers dans le panneau, au premier plan, lisibles (contraste du texte tapé et du substitut sur le fond du champ) ?
const barState = page => page.evaluate(() => {
  const el = document.querySelector('.v2-timechip-toolbar');
  if (!el || !el.classList.contains('visible')) return { open: false };
  const parse = css => { const m = css.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(',').map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  const backgroundOf = node => { for (let n = node; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a > 0.9) return c; } return { r: 255, g: 255, b: 255, a: 1 }; };
  const field = role => {
    const input = el.querySelector('input[data-role="' + role + '"]');
    if (!input) return null;
    const r = input.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const bg = backgroundOf(input);
    const ink = parse(getComputedStyle(input).color);
    const hint = parse(getComputedStyle(input, '::placeholder').color);
    return {
      shown: r.width > 0 && r.height > 0, w: Math.round(r.width), h: Math.round(r.height), value: input.value, placeholder: input.placeholder, focused: document.activeElement === input,
      inViewport: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5, onTop: !!top && (top === input || input.contains(top)),
      inkContrast: ink ? Math.round(ratio(ink, bg) * 100) / 100 : 0, hintContrast: hint ? Math.round(ratio(hint, bg) * 100) / 100 : 0,
      aria: input.getAttribute('aria-label') || '', title: input.title || '', selection: [input.selectionStart, input.selectionEnd],
    };
  };
  const r = el.getBoundingClientRect();
  return {
    open: true, left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: Math.round(r.width), h: Math.round(r.height),
    inViewport: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5,
    name: field('app-name'), fallback: field('app-fallback'),
    timeShown: !!el.querySelector('select[data-role="chip-time"]') && el.querySelector('select[data-role="chip-time"]').offsetParent !== null,
    dateShown: !!el.querySelector('[data-chip-panel="date"]') && el.querySelector('[data-chip-panel="date"]').offsetParent !== null,
  };
});
const editorHasFocus = page => page.evaluate(() => !!document.activeElement && !!document.activeElement.closest('.tiptap'));
const paragraphText = page => page.evaluate(() => Array.from(document.querySelectorAll('.tiptap > p')).map(p => p.textContent));
const cursorAfterChip = page => page.evaluate(() => {
  const editor = EditorCore.getEditor();
  let end = null;
  editor.state.doc.descendants((node, pos) => { if (node.type.name === 'smartChip' && node.attrs.kind === 'appValue' && end === null) end = pos + node.nodeSize; });
  const sel = editor.state.selection;
  return end !== null && sel.empty && sel.from === end;
});

// Une table et sa fiche, comme dans Grist : sans elles la liste « # » n'a rien à proposer et ne s'ouvre pas.
async function seedTable(page) {
  await page.evaluate(async () => {
    const stub = window.__gristStub;
    stub.setVariables('AvFiches', { Titre: 'Text' });
    stub.setRows('AvFiches', [{ id: 1, Titre: 'Dossier A' }]);
    await GristAPI.refreshSchema();
    stub.fireRecord({ id: 1, Titre: 'Dossier A' }, 'AvFiches');
  });
  await page.waitForTimeout(300);
}
async function seedDocument(page, html) {
  await page.evaluate(h => Editor.setHTML(h), html);
  await page.waitForTimeout(300);
}
// Le curseur au bout du paragraphe : un vrai clic dans sa partie vide à droite du texte.
async function clickEndOfParagraph(page, index) {
  const target = await page.evaluate(i => {
    const p = document.querySelectorAll('.tiptap > p')[i];
    p.scrollIntoView({ block: 'nearest' });
    const r = p.getBoundingClientRect();
    return { x: r.right - 12, y: r.top + r.height / 2 };
  }, index || 0);
  await park(page, target.y);
  await realClick(page, target);
  // La sélection d'un clic dans le texte arrive de l'observateur du DOM de ProseMirror, un instant après le clic : on la laisse arriver avant de taper ou de coller.
  await page.waitForTimeout(220);
  await page.keyboard.press('End');
  await page.waitForTimeout(80);
}
async function openHashList(page, label, nth) {
  await clickEndOfParagraph(page, nth);
  await page.keyboard.type(' ');
  const insertButton = await hitTest(page, '#v2-btn-insert-variable');
  check(`${label} - le bouton « Insérer une variable » est dans le panneau et au premier plan`, insertButton.found && insertButton.inViewport && insertButton.onTop, insertButton);
  await realClick(page, insertButton);
  await page.waitForTimeout(250);
  const chipsTab = await hitTest(page, '#autocomplete-box .ac-tab[data-tab="chips"]');
  await realClick(page, chipsTab);
  await page.waitForTimeout(150);
  return page.evaluate(() => Array.from(document.querySelectorAll('#autocomplete-box .ac-item')).map(i => i.textContent.trim()));
}

async function runCase({ lang, colorScheme, title }) {
  const R = ROWS[lang];
  const label = `${lang === 'en' ? 'anglais' : 'français'}, ${colorScheme === 'dark' ? 'sombre' : 'clair'}`;
  const tag = `${lang}-${colorScheme}`;
  console.log(`\n=== ${title}, ${WIDTH}x${HEIGHT}, interface ${lang === 'en' ? 'anglaise' : 'française'}, thème ${colorScheme === 'dark' ? 'sombre' : 'clair'} ===`);
  const { context, page } = await openWidget(lang, colorScheme);
  check(`${label} - l'interface est bien en ${lang === 'en' ? 'anglais' : 'français'}`, await page.evaluate(l => I18n.getLang() === l && document.documentElement.lang === l, lang));
  await seedTable(page);
  await seedDocument(page, '<p>Merci</p><p>Fin</p>');

  // 1) La liste « # » et la pose.
  const items = await openHashList(page, label, 0);
  const wanted = await rowInView(page, R.insert);
  check(`${label} - la ligne « ${R.insert} » vient juste après « ${R.before} » et avant « ${R.after} » dans l'onglet ${R.tab}`, items.indexOf(R.insert) === items.indexOf(R.before) + 1 && items.indexOf(R.before) > 0 && items[items.indexOf(R.insert) + 1] === R.after, items);
  check(`${label} - elle est entière dans le panneau, au premier plan, texte non rogné`, wanted.found && wanted.inViewport && wanted.onTop && wanted.fits, wanted);
  await shot(page, `${tag}-1-liste`);
  if (wanted.found) await realClick(page, wanted);
  await page.waitForTimeout(450);
  const listClosed = !(await hitTest(page, '#autocomplete-box')).inViewport;
  let chips = await chipsInEditor(page);
  let bar = await barState(page);
  check(`${label} - un clic sur la ligne : une seule puce « ${R.generic} » remplace « # », sélectionnée, sur une ligne, dans le panneau, et la liste se ferme`,
    chips.length === 1 && chips[0].label === R.generic && chips[0].name === '' && chips[0].fallback === null && chips[0].lines === 1 && chips[0].inViewport && chips[0].selected && listClosed, { chips, listClosed });
  check(`${label} - sa barre est ouverte (elle ne s'est pas refermée avec la liste), entière dans le panneau : les deux champs vides, ni liste d'heure ni réglage de date`,
    bar.open && bar.inViewport && !bar.timeShown && !bar.dateShown && !!bar.name && !!bar.fallback && bar.name.value === '' && bar.fallback.value === '', bar);
  check(`${label} - ses champs : au premier plan, de quoi se viser (≥ 24 px de haut, ≥ 120 px de large), substituts « ${R.namePlaceholder} » et « ${R.fallbackPlaceholder} », noms accessibles, texte et substituts lisibles (contraste ≥ 4,5:1)`,
    !!bar.name && !!bar.fallback && bar.name.onTop && bar.fallback.onTop && bar.name.inViewport && bar.fallback.inViewport && bar.name.h >= 24 && bar.fallback.h >= 24 && bar.name.w >= 120 && bar.fallback.w >= 120
    && bar.name.placeholder === R.namePlaceholder && bar.fallback.placeholder === R.fallbackPlaceholder && !!bar.name.aria && !!bar.fallback.aria
    && bar.name.inkContrast >= 4.5 && bar.fallback.inkContrast >= 4.5 && bar.name.hintContrast >= 4.5 && bar.fallback.hintContrast >= 4.5, bar);
  await shot(page, `${tag}-2-puce-posee`);

  // 2) Le nom, au vrai clavier : la puce le prend à chaque touche, le focus reste dans le champ.
  await realClick(page, await hitTest(page, NAME_SEL));
  await page.waitForTimeout(120);
  await page.keyboard.type('periode', { delay: 45 });
  await page.waitForTimeout(120);
  chips = await chipsInEditor(page);
  bar = await barState(page);
  check(`${label} - la frappe au clavier dans le champ du nom : la puce s'appelle « periode » (le focus n'a pas quitté le champ, toutes les touches y sont), sa barre reste ouverte`,
    chips.length === 1 && chips[0].label === 'periode' && chips[0].name === 'periode' && chips[0].selected && bar.open && bar.name.focused && bar.name.value === 'periode', { chips, bar });
  await page.waitForTimeout(700);
  await page.keyboard.press('Tab');
  await page.waitForTimeout(100);
  bar = await barState(page);
  check(`${label} - Tab va au champ du texte sans l'app`, bar.open && bar.fallback.focused && !bar.name.focused, bar);
  await page.keyboard.type('Ce mois-ci', { delay: 45 });
  await page.waitForTimeout(150);
  chips = await chipsInEditor(page);
  bar = await barState(page);
  check(`${label} - la frappe y écrit le texte sans l'app dans la puce (le nom est gardé), les deux champs ont ce qu'on y a tapé`, chips.length === 1 && chips[0].name === 'periode' && chips[0].fallback === 'Ce mois-ci' && bar.fallback.value === 'Ce mois-ci' && bar.name.value === 'periode', { chips, bar });
  await shot(page, `${tag}-3-saisie`);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  bar = await barState(page);
  check(`${label} - Entrée rend le clavier à l'éditeur, le curseur derrière la puce, la barre se referme`, !bar.open && await editorHasFocus(page) && await cursorAfterChip(page), { bar, focus: await editorHasFocus(page) });
  await page.keyboard.type('!');
  let paragraphs = await paragraphText(page);
  check(`${label} - la frappe suivante s'écrit derrière la puce`, paragraphs[0] === 'Merci periode!', paragraphs);

  // 3) Un clic sur la puce rouvre la barre, les champs remplis ; Entrée sur la puce met le clavier dans le champ du nom.
  chips = await chipsInEditor(page);
  await park(page, chips[0].y);
  await realClick(page, chips[0]);
  await page.waitForTimeout(250);
  bar = await barState(page);
  check(`${label} - un clic sur la puce rouvre la barre, entière dans le panneau, avec le nom et le texte sans l'app`, bar.open && bar.inViewport && bar.name.value === 'periode' && bar.fallback.value === 'Ce mois-ci', bar);
  const paragraphCount = (await paragraphText(page)).length;
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  bar = await barState(page);
  check(`${label} - Entrée sur la puce sélectionnée : le clavier entre dans le champ du nom, tout y est sélectionné, sans couper le paragraphe`,
    bar.open && bar.name.focused && bar.name.selection[0] === 0 && bar.name.selection[1] === 'periode'.length && (await paragraphText(page)).length === paragraphCount, { bar });
  await page.keyboard.type('lieu', { delay: 45 });
  await page.waitForTimeout(150);
  chips = await chipsInEditor(page);
  check(`${label} - ce qu'on tape remplace le nom : « lieu » (le texte sans l'app est resté)`, chips.length === 1 && chips[0].name === 'lieu' && chips[0].label === 'lieu' && chips[0].fallback === 'Ce mois-ci', chips);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  bar = await barState(page);
  check(`${label} - Échap rend l'éditeur : curseur derrière la puce, barre refermée, le nom gardé`, !bar.open && await editorHasFocus(page) && await cursorAfterChip(page) && (await chipsInEditor(page))[0].name === 'lieu', { bar });
  // Plus d'une demi-seconde d'attente : la frappe qui suit ne se range pas avec la saisie du nom dans un même pas d'Annuler (ProseMirror regroupe ce qui se suit à moins de 500 ms, au même endroit).
  await page.waitForTimeout(700);
  await page.keyboard.type('?');
  paragraphs = await paragraphText(page);
  check(`${label} - la frappe suivante s'écrit derrière la puce, devant le « ! » déjà écrit`, paragraphs[0] === 'Merci lieu?!', paragraphs);

  // 4) Annuler / Rétablir à la vraie touche.
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(200);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(200);
  chips = await chipsInEditor(page);
  paragraphs = await paragraphText(page);
  const afterUndo = { chips, paragraphs };
  await page.keyboard.press('Control+y');
  await page.waitForTimeout(150);
  await page.keyboard.press('Control+y');
  await page.waitForTimeout(150);
  chips = await chipsInEditor(page);
  paragraphs = await paragraphText(page);
  check(`${label} - Ctrl + Z deux fois défait la frappe « ? » puis le nom tapé d'un seul geste (« periode » revient, pas une lettre à la fois) ; Ctrl + Y deux fois les rend`,
    afterUndo.chips.length === 1 && afterUndo.chips[0].name === 'periode' && afterUndo.paragraphs[0] === 'Merci periode!' && chips.length === 1 && chips[0].name === 'lieu' && paragraphs[0] === 'Merci lieu?!', { afterUndo, chips, paragraphs });

  // 4b) Le texte sans l'app se défait d'un geste lui aussi : sa frappe passe dans l'historique de l'éditeur, comme celle du nom (Ctrl + Z y défait la frappe d'un champ tant que le clavier y est : on rend d'abord l'éditeur par Échap).
  chips = await chipsInEditor(page);
  await park(page, chips[0].y);
  await realClick(page, chips[0]);
  await page.waitForTimeout(250);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  await page.keyboard.press('Tab');
  await page.waitForTimeout(100);
  await page.keyboard.type('Ailleurs', { delay: 45 });
  await page.waitForTimeout(150);
  chips = await chipsInEditor(page);
  const typedFallback = chips[0].fallback;
  await page.keyboard.press('Escape');
  await page.waitForTimeout(700);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(200);
  chips = await chipsInEditor(page);
  const undoneFallback = chips[0].fallback;
  await page.keyboard.press('Control+y');
  await page.waitForTimeout(200);
  chips = await chipsInEditor(page);
  const redoneFallback = chips[0].fallback;
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(200);
  chips = await chipsInEditor(page);
  check(`${label} - le texte sans l'app aussi : la frappe de « Ailleurs » se défait d'un seul Ctrl + Z (« Ce mois-ci » revient), Ctrl + Y la rend ; le nom reste « lieu »`,
    typedFallback === 'Ailleurs' && undoneFallback === 'Ce mois-ci' && redoneFallback === 'Ailleurs' && chips.length === 1 && chips[0].fallback === 'Ce mois-ci' && chips[0].name === 'lieu', { typedFallback, undoneFallback, redoneFallback, chips });

  // 5) Le presse-papiers : copier la puce, la coller.
  chips = await chipsInEditor(page);
  await park(page, chips[0].y);
  await realClick(page, chips[0]);
  await page.waitForTimeout(250);
  await page.keyboard.press('Control+c');
  await page.waitForTimeout(150);
  await clickEndOfParagraph(page, 1);
  await page.keyboard.press('Control+v');
  await page.waitForTimeout(300);
  chips = await chipsInEditor(page);
  check(`${label} - Ctrl + C sur la puce puis Ctrl + V ailleurs : la puce se recopie avec son nom et son texte sans l'app (deux puces, les mêmes)`,
    chips.length === 2 && chips.every(chip => chip.name === 'lieu' && chip.fallback === 'Ce mois-ci' && chip.label === 'lieu'), chips);
  await shot(page, `${tag}-4-colle`);

  // 6) Un nom très long, sans espace : la puce ne fait pas déborder la feuille.
  await seedDocument(page, '<p>Merci</p>');
  const longName = 'W'.repeat(100);
  const longItems = await openHashList(page, label, 0);
  const longRow = await rowInView(page, R.insert);
  if (longRow.found) await realClick(page, longRow);
  await page.waitForTimeout(450);
  await realClick(page, await hitTest(page, NAME_SEL));
  await page.keyboard.type(longName + 'zzz', { delay: 4 });
  await page.waitForTimeout(250);
  chips = await chipsInEditor(page);
  bar = await barState(page);
  const overflow = await page.evaluate(() => { const sheet = document.getElementById('editor-container'); return sheet.scrollWidth - sheet.clientWidth; });
  check(`${label} - un nom de 100 caractères sans espace (le champ n'en prend pas plus) : la puce reste dans la feuille, la barre dans le panneau, rien ne fait défiler en travers`,
    longItems.includes(R.insert) && chips.length === 1 && chips[0].name === longName && chips[0].insideSheet && bar.open && bar.inViewport && bar.name.value === longName && overflow <= 1, { chip: chips[0], bar: { inViewport: bar.inViewport, value: bar.name && bar.name.value.length }, overflow });
  await shot(page, `${tag}-5-nom-long`);
  await page.keyboard.press('Escape');

  // 7) Près du bas du panneau : la barre reste entière dans le panneau.
  await seedDocument(page, Array.from({ length: 14 }, (_, i) => `<p>Ligne ${i + 1}</p>`).join(''));
  const nearBottom = await page.evaluate(() => {
    const ps = Array.from(document.querySelectorAll('.tiptap > p'));
    // Le dernier paragraphe qui tient dans le panneau : le plus bas visible.
    const visible = ps.filter(p => { const r = p.getBoundingClientRect(); return r.top >= 60 && r.bottom <= innerHeight - 4; });
    return visible.length - 1;
  });
  const lowItems = await openHashList(page, label, Math.max(nearBottom, 0));
  const lowRow = await rowInView(page, R.insert);
  if (lowRow.found) await realClick(page, lowRow);
  await page.waitForTimeout(450);
  bar = await barState(page);
  chips = await chipsInEditor(page);
  check(`${label} - puce posée en bas du panneau : la barre s'ouvre et reste entière dans le panneau, ses champs au premier plan`, lowItems.includes(R.insert) && chips.length === 1 && bar.open && bar.inViewport && !!bar.name && bar.name.onTop && bar.fallback.onTop, { lowRow, chips, bar, nearBottom });
  await shot(page, `${tag}-6-bas`);
  await page.keyboard.press('Escape');

  // 8) La Lecture : le texte sans l'app (aucune app ne demande), plus aucune puce, aucune erreur, rien ne déborde ; le retour à l'édition retrouve la puce.
  await seedDocument(page, '<p>Agenda <span class="smart-chip" contenteditable="false" data-chip-kind="appValue" data-chip-app="periode" data-chip-fallback="Ce mois-ci">periode</span> à tous</p>'
    + '<p>Lieu : <span class="smart-chip" contenteditable="false" data-chip-kind="appValue" data-chip-app="lieu">lieu</span>.</p>');
  await realClick(page, await hitTest(page, '#btn-mode-read'));
  await page.waitForTimeout(900);
  const reading = await page.evaluate(() => {
    const reader = document.getElementById('reader-container');
    return { shown: reader.style.display === 'block', text: Array.from(reader.querySelectorAll('p')).map(p => p.textContent.replace(/\s+/g, ' ').trim()), chipsLeft: reader.querySelectorAll('.smart-chip').length, errors: reader.querySelectorAll('.error-msg').length, overflowX: reader.scrollWidth - reader.clientWidth };
  });
  check(`${label} - Lecture : « Agenda Ce mois-ci à tous » (le texte sans l'app), « Lieu : . » (une puce sans texte n'écrit rien), plus aucune puce ni erreur, la feuille ne déborde pas`,
    reading.shown && reading.text[0] === 'Agenda Ce mois-ci à tous' && reading.text[1] === 'Lieu : .' && reading.chipsLeft === 0 && reading.errors === 0 && reading.overflowX <= 1, reading);
  await shot(page, `${tag}-7-lecture`);
  await realClick(page, await hitTest(page, '#btn-mode-edit'));
  await page.waitForTimeout(500);
  chips = await chipsInEditor(page);
  check(`${label} - retour à l'édition : les deux puces sont toujours dans le modèle, avec leur nom et leur texte sans l'app`, chips.length === 2 && chips[0].name === 'periode' && chips[0].fallback === 'Ce mois-ci' && chips[1].name === 'lieu' && chips[1].fallback === null, chips);

  await context.close();
}

try {
  await runCase({ lang: 'fr', colorScheme: 'light', title: 'Puce « Valeur d\'une app » : pose, saisie, clavier, presse-papiers, Lecture' });
  await runCase({ lang: 'en', colorScheme: 'dark', title: 'App value chip: insert, typing, keyboard, clipboard, reading' });
} finally {
  check('aucune erreur de page ni boîte inattendue', pageErrors.length === 0, pageErrors);
  await browser.close();
  server.close();
}
console.log(`\n${total - failures}/${total} passés`);
process.exit(failures ? 1 : 0);
