#!/usr/bin/env node
// « Créer un graphique… » (consigne 131 de GFS : le panneau « Ajouter une visualisation » du module graphique du kit, posé dans une fenêtre de Publipostage+ ; extensions/graphique/chart-make-ui.js, chart-make.css, chart-module.js ;
// js/chart-entry.js, js/main-toolbar.js, index.html) : la fenêtre de 700x400, à la VRAIE souris (page.mouse) et au VRAI clavier (frappe, flèches, Tab, Échap, Ctrl+Z), hébergé par GFS (simulé par dev-tests/gfs-stub.js), les extensions
// « graphique » et « diapositives » actives, en français clair puis en anglais sombre. Ce que dev-tests/scenarios-chart-make.js ne peut pas voir depuis la page :
//  - le survol de l'Image ouvre son menu : la ligne « Créer un graphique… » y est, entière dans le panneau et au premier plan, sous « Image depuis une variable… » ; le menu « Lien et blocs de contenu » garde les siennes
//    (neuf, plus « Vidéo… », « Pages d'un PDF… » et « Diapositive d'une présentation… » : le volet défile pour la dernière) ;
//  - un clic sur la ligne ouvre la fenêtre : elle tient dans 700x400, le panneau du kit y défile seul et garde ses boutons « Ajouter » et « Annuler » sous les yeux, le titre est celui de la fenêtre (celui du panneau est masqué),
//    le focus est dans le panneau (sur la forme choisie), la table du document est choisie d'office et « Lignes liées » grisée (la table de la page n'a que la ligne affichée) ; les neuf formes du module sont là, dans l'ordre ;
//    les textes (titre, lot de lignes, libellés, formes choisie et non choisie, aide, boutons) ont un contraste d'au moins 4,5:1, en clair comme en sombre ;
//  - une forme se choisit au clic (celle d'avant se décoche, les réglages qui ne vont qu'aux barres partent) et aux flèches du clavier ; la table se change à la frappe (le champ est celui du kit), l'aperçu montre le vrai
//    graphique, dessiné dans le panneau ; un autre lot de lignes (« Lignes liées » / « Toute la table ») et un autre calcul changent l'image ;
//  - Tab ne sort pas de la fenêtre, Échap la ferme sans toucher au texte, le clavier revient dans l'éditeur ;
//  - « Ajouter » pose le graphique dessiné dans le cadre (le modèle ne garde que sa définition, celle du module : version 2) ; un clic le sélectionne, la ligne devient « Modifier le graphique… » et rouvre la fenêtre sur ses
//    réglages (« Enregistrer ») ; valider une autre forme le redessine à la même place et à la même taille, UN Ctrl+Z rend l'ancienne définition ; le titre se tape au clavier dans le champ du kit et reste dans la définition ;
//  - la Lecture montre la même image dans le panneau ;
//  - aucune boîte native du navigateur, aucune erreur de page, aucun avertissement du module des graphiques.
// Lancé par run-headless.mjs (groupe Node « chartMakeMouse », cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-chart-make-mouse.mjs
// CHART_MAKE_SHOTS=<dossier> : enregistre aussi des captures (à relire à l'œil) ; sans lui, rien n'est écrit.
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { start, seedModels, ROOT } from './gfs-page.mjs';
import { click, hoverRow, clickHoverRow } from './load-lib.mjs';

const SHOTS = process.env.CHART_MAKE_SHOTS || '';
if (SHOTS) await mkdir(SHOTS, { recursive: true });
const t = await start({ name: 'verify-chart-make-mouse', port: Number(process.env.CHART_MAKE_MOUSE_PORT || 9181) });
const { check } = t;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ACTIVE = ['graphique', 'diapositives'];
const SEED = seedModels({});
const WIDTH = 700;
const HEIGHT = 400;

const KINDS = ['bar', 'line', 'pie', 'scatter', 'combo', 'funnel', 'waterfall', 'histogram', 'radar'];
const TEXTS = {
  fr: {
    row: 'Créer un graphique…', rowEdit: 'Modifier le graphique…', pageRow: 'Graphique de la page…', title: 'Créer un graphique', titleEdit: 'Modifier le graphique', add: 'Ajouter', save: 'Enregistrer', cancel: 'Annuler',
    kinds: ['Barres', 'Courbe ou aire', 'Camembert ou anneau', 'Nuage de points ou bulles', 'Barres + courbe', 'Entonnoir', 'Cascade', 'Histogramme', 'Radar'],
    imageLabel: 'Ajouter une image', rowsLabel: 'Lignes du graphique', linked: 'Lignes liées', all: 'Toute la table', typed: 'Ventes & coûts',
  },
  en: {
    row: 'Create a chart…', rowEdit: 'Edit chart…', pageRow: 'Chart from the page…', title: 'Create a chart', titleEdit: 'Edit the chart', add: 'Add', save: 'Save', cancel: 'Cancel',
    kinds: ['Bars', 'Line or area', 'Pie or donut', 'Scatter or bubbles', 'Bars + line', 'Funnel', 'Waterfall', 'Histogram', 'Radar'],
    imageLabel: 'Add an image', rowsLabel: 'Rows to plot', linked: 'Linked rows', all: 'Whole table', typed: 'Sales & costs',
  },
};

// ---- Les gestes -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
const WIN = '#pp-chartmake-modal';
const BOX = `${WIN} .pp-modal-box`;
const PANEL = `${WIN} .gr-panneau`;
const FORME = type => `${WIN} .gr-forme[data-type="${type}"]`;
const CHECKED = `${WIN} .gr-forme[aria-checked="true"]`;
const TABLE = `${WIN} #gr-table`;
const FIELD = name => `${WIN} [data-champ="${name}"]`;
const PRIMARY = `${WIN} .gr-actions .gr-primaire`;
const CANCEL = `${WIN} .gr-actions .gr-bouton:not(.gr-primaire)`;
const PREVIEW = `${WIN} .gr-apercu canvas`;
const ROWS = value => `${WIN} input[name="pp-chartmake-rows"][value="${value}"]`;
const NOTE = `${WIN} .pp-chartmake-note`;
const FRAME = '.tiptap .editor-image-chart-placeholder';

async function openApp(lang, colorScheme) {
  const opened = await t.openPage({ hosted: true, stub: { extensions: ACTIVE }, seed: SEED, lang, colorScheme });
  const { page } = opened;
  // Le document de Grist est celui de scenarios-chart-block.js : une seule description des données, chargée dans la page.
  await page.addScriptTag({ path: join(ROOT, 'dev-tests', 'scenarios-chart-block.js') });
  await page.evaluate(async () => { await GfsLink.ready; await Extensions.loadAll(); await window.__chartFixture.seed({ resetEditor: async () => {} }); });
  await sleep(300);
  return opened;
}
const textOf = (page, selector) => page.evaluate(sel => { const e = document.querySelector(sel); return e ? e.textContent.trim() : null; }, selector);
const boxOf = (page, selector) => page.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, selector);
const inPanel = box => !!box && box.l >= -0.5 && box.t >= -0.5 && box.r <= WIDTH + 0.5 && box.b <= HEIGHT + 0.5;
const isChecked = (page, selector) => page.evaluate(sel => { const e = document.querySelector(sel); return !!e && e.checked; }, selector);
const isDisabled = (page, selector) => page.evaluate(sel => { const e = document.querySelector(sel); return !!e && e.disabled; }, selector);
const isShown = (page, selector) => page.evaluate(sel => { const e = document.querySelector(sel); return !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none'; }, selector);
const winOpen = page => page.evaluate(() => { const m = document.getElementById('pp-chartmake-modal'); return !!m && m.style.display !== 'none'; });
const checkedKind = page => page.evaluate(() => { const e = document.querySelector('#pp-chartmake-modal .gr-forme[aria-checked="true"]'); return e ? e.dataset.type : ''; });
// Un clic réel au centre d'un contrôle du panneau, amené dans sa vue avant (le panneau défile seul : un champ plus bas n'a pas de centre à l'écran).
async function clickIn(page, selector) {
  await page.evaluate(sel => { const e = document.querySelector(sel); if (e) e.scrollIntoView({ block: 'nearest' }); }, selector);
  await sleep(80);
  await click(page, selector);
  await sleep(120);
}
// Un clic réel au centre du libellé d'une case d'option (la case seule est trop petite pour une souris).
async function clickLabelOf(page, inputSelector) {
  const c = await page.evaluate((sel) => { const i = document.querySelector(sel); const l = i && i.closest('label'); if (!l) return null; const r = l.getBoundingClientRect(); return { x: r.left + Math.min(r.width / 2, 40), y: r.top + r.height / 2 }; }, inputSelector);
  if (!c) throw new Error('introuvable : ' + inputSelector);
  await page.mouse.move(c.x - 15, c.y); await page.mouse.move(c.x, c.y, { steps: 3 }); await sleep(50);
  await page.mouse.click(c.x, c.y);
  await sleep(120);
}
// La fenêtre est ouverte et le panneau a lu sa table : une forme est choisie et l'aperçu est posé.
async function ready(page) {
  await page.waitForFunction(() => { const m = document.getElementById('pp-chartmake-modal'); return !!m && m.style.display !== 'none' && !!m.querySelector('.gr-forme[aria-checked="true"]') && !!m.querySelector('.gr-apercu canvas'); }, null, { timeout: 30000 });
  await sleep(600);
}
async function openFromMenu(page) {
  await clickHoverRow(page, '#v2-btn-image', '#v2-btn-chart-make');
  await ready(page);
}
// L'image de l'aperçu (la toile du panneau, en PNG) et ce qu'elle porte d'encre (pixels ni blancs ni transparents).
const previewUrl = page => page.evaluate(() => { const c = document.querySelector('#pp-chartmake-modal .gr-apercu canvas'); return c ? c.toDataURL('image/png') : ''; });
const previewInk = page => page.evaluate(() => {
  const c = document.querySelector('#pp-chartmake-modal .gr-apercu canvas');
  if (!c || !c.width || !c.height) return 0;
  const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let ink = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 0 && (data[i] < 235 || data[i + 1] < 235 || data[i + 2] < 235)) ink += 1;
  return ink;
});
// Attend que l'aperçu ne soit plus `previous` : rend la nouvelle image, ou '' si rien n'a changé.
async function changed(page, previous) {
  const until = Date.now() + 9000;
  while (Date.now() < until) {
    const now = await previewUrl(page);
    if (now && now !== previous) { await sleep(400); return previewUrl(page); }
    await sleep(120);
  }
  return '';
}
// Rapport de contraste WCAG du texte d'un élément sur son fond réel (les fonds transparents des ancêtres sont composés jusqu'au premier opaque).
const contrastOf = (page, selector) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  if (!el) return null;
  const parse = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(',').map(s => parseFloat(s)); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const mix = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
  const layers = [];
  for (let n = el; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; } }
  let base = { r: 255, g: 255, b: 255, a: 1 };
  for (const c of layers.reverse()) base = mix(c, base);
  let fg = parse(getComputedStyle(el).color);
  if (fg.a < 1) fg = mix(fg, base);
  const a = lum(fg), b = lum(base);
  return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100;
}, selector);
const snap = async (page, name) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, name + '.png') }); };
// Les graphiques créés du modèle, tels qu'écrits : définition, lot de lignes, nom, présence d'une image, taille réglée.
const madeNodes = page => page.evaluate(() => Array.from(new DOMParser().parseFromString(Editor.getHTML(), 'text/html').querySelectorAll('img[data-chart-spec]')).map(i => ({
  raw: i.getAttribute('data-chart-spec'), scope: i.getAttribute('data-chart-scope'), name: i.getAttribute('data-chart-name'), src: i.hasAttribute('src'), width: i.style.width, height: i.style.height,
}))).then(list => list.map((n) => { let spec = null; try { spec = JSON.parse(n.raw); } catch (e) { /* illisible : null */ } return Object.assign({ spec }, n); }));
const frameInfo = page => page.evaluate(sel => Array.from(document.querySelectorAll(sel)).filter(w => !w.closest('.pp-slide-list')).map((w) => {
  const r = w.getBoundingClientRect();
  return { drawn: w.classList.contains('editor-image-chart-drawn'), src: w.querySelector('img').getAttribute('src') || '', w: r.width, h: r.height };
}), FRAME);
const waitDrawn = (page, previous) => page.waitForFunction(({ sel, previous }) => {
  const frames = Array.from(document.querySelectorAll(sel)).filter(w => !w.closest('.pp-slide-list'));
  if (frames.length !== 1) return false;
  const src = frames[0].querySelector('img').getAttribute('src') || '';
  return frames[0].classList.contains('editor-image-chart-drawn') && src.startsWith('data:image/png') && src !== previous;
}, { sel: FRAME, previous: previous || '' }, { timeout: 25000 }).then(() => true, () => false);
const sheetZoom = page => page.evaluate(() => { const sheet = document.querySelector('.tiptap').closest('.v2-page-sheet'); const z = sheet ? parseFloat(getComputedStyle(sheet).zoom) : NaN; return z > 0 ? z : 1; });

// ---- Un passage : une langue, un thème ------------------------------------------------------------------------------------------------------------------------------------------------------
async function runPass(lang, scheme) {
  const T = `[${lang} ${scheme}]`;
  const X = TEXTS[lang];
  const { page } = await openApp(lang, scheme);
  const dialogs = [];
  const errors = [];
  const problems = [];
  page.on('dialog', (d) => { dialogs.push(d.message()); d.dismiss().catch(() => {}); });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', (m) => { if ((m.type() === 'warning' || m.type() === 'error') && /ChartModule|ChartMakeUi|ChartBlock|ChartHost|ChartSection|ChartOffice/.test(m.text())) problems.push(m.text().slice(0, 200)); });
  // Le curseur dans le texte du modèle.
  await click(page, '.tiptap p');
  await page.keyboard.press('End');
  await sleep(150);
  const before = await page.evaluate(() => Editor.getHTML());

  // 1) Le menu de l'Image : la ligne est dedans, entière dans le panneau et au premier plan ; le menu des blocs garde ses lignes.
  await hoverRow(page, '#v2-btn-image', '#v2-btn-chart-make');
  const menu = await page.evaluate(() => {
    const row = document.getElementById('v2-btn-chart-make');
    const r = row.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const flyout = document.getElementById('v2-image-flyout');
    const f = flyout.getBoundingClientRect();
    return {
      label: row.textContent.trim(), rect: { l: r.left, t: r.top, r: r.right, b: r.bottom }, flyout: { l: f.left, t: f.top, r: f.right, b: f.bottom }, onTop: !!top && !!top.closest('#v2-btn-chart-make'),
      title: flyout.querySelector('.v2-hover-flyout-label').textContent.trim(), rows: Array.from(flyout.children).map(c => c.id || c.className.split(' ')[0]), greyed: row.classList.contains('v2-hover-row-disabled'),
    };
  });
  check(`${T}, menu de l'Image : « ${X.row} » est sous « Image depuis une variable… », entière dans le panneau, au premier plan, active`,
    menu.label === X.row && menu.title === X.imageLabel && menu.rows.join() === 'v2-hover-flyout-label,v2-btn-image-from-variable,v2-btn-chart-make' && inPanel({ l: menu.rect.l, t: menu.rect.t, r: menu.rect.r, b: menu.rect.b }) && inPanel({ l: menu.flyout.l, t: menu.flyout.t, r: menu.flyout.r, b: menu.flyout.b }) && menu.onTop && !menu.greyed, menu);
  await snap(page, `${T}-1-menu-image`);
  await page.mouse.move(WIDTH - 30, HEIGHT - 30, { steps: 3 });
  await sleep(300);
  await hoverRow(page, '#v2-btn-link', '#v2-btn-video');
  const blocks = await page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('#v2-blocks-flyout .v2-menu-row'));
    const last = document.getElementById('v2-btn-video').getBoundingClientRect();
    const flyout = document.getElementById('v2-blocks-flyout');
    return { ids: rows.map(r => r.id), lastBottom: last.bottom, flyoutBottom: flyout.getBoundingClientRect().bottom, scrolls: flyout.scrollHeight > flyout.clientHeight, chart: (document.getElementById('v2-btn-chart') || {}).textContent.trim() };
  });
  check(`${T}, menu des blocs : il garde ses lignes (celle du graphique de la page comprise) plus « Vidéo… », entière dans le panneau, le volet défilant pour la dernière`,
    blocks.ids.length === 12 && !blocks.ids.includes('v2-btn-chart-make') && blocks.chart === X.pageRow && blocks.lastBottom <= HEIGHT + 0.5 && blocks.flyoutBottom <= HEIGHT + 0.5 && blocks.scrolls && blocks.ids[9] === 'v2-btn-video' && blocks.ids[10] === 'v2-btn-pdf-pages' && blocks.ids[11] === 'v2-btn-slide-text', blocks);
  await page.mouse.move(WIDTH - 30, HEIGHT - 30, { steps: 3 });
  await sleep(300);

  // 2) La fenêtre : ouverte par un clic sur la ligne, dans le panneau, le panneau du kit dedans avec ses boutons sous les yeux.
  await openFromMenu(page);
  const box = await boxOf(page, BOX);
  const shell = await page.evaluate(() => {
    const m = document.getElementById('pp-chartmake-modal');
    const panel = m.querySelector('.gr-panneau');
    const header = m.querySelector('.gr-entete');
    const buttons = Array.from(m.querySelectorAll('.gr-actions button')).map((b) => { const r = b.getBoundingClientRect(); return { text: b.textContent.trim(), disabled: b.disabled, l: r.left, t: r.top, r: r.right, b: r.bottom }; });
    const a = document.activeElement;
    return {
      title: (m.querySelector('#pp-chartmake-title') || {}).textContent, ownTitleHidden: !header || getComputedStyle(header).display === 'none', panelBox: (() => { const r = panel.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; })(),
      buttons, focus: a ? { inPanel: !!a.closest('.gr-panneau'), kind: a.dataset && a.dataset.type, role: a.getAttribute('role') } : null, table: (m.querySelector('#gr-table') || {}).value, kinds: Array.from(m.querySelectorAll('.gr-forme')).map(f => [f.dataset.type, f.textContent.trim()]),
    };
  });
  check(`${T}, fenêtre : « ${X.title} » est entière dans le panneau, le titre du panneau du kit est masqué (celui de la fenêtre le remplace), « ${X.cancel} » et « ${X.add} » sont sous les yeux, dans la fenêtre`,
    inPanel(box) && shell.title === X.title && shell.ownTitleHidden && shell.buttons.map(b => b.text).join() === `${X.cancel},${X.add}` && shell.buttons.every(b => inPanel(b) && b.l >= box.l && b.r <= box.r && b.b <= box.b), { box, shell: Object.assign({}, shell, { kinds: undefined }) });
  check(`${T}, fenêtre : le focus est dans le panneau, sur la forme choisie (ni dans l'éditeur ni sur la fenêtre elle-même), la table du document est choisie d'office`, shell.focus && shell.focus.inPanel && shell.focus.role === 'radio' && shell.focus.kind === 'bar' && shell.table === 'GfClients', { focus: shell.focus, table: shell.table });
  check(`${T}, fenêtre : les neuf formes du module sont là, dans l'ordre, avec leur nom (${X.kinds.join(', ')})`, shell.kinds.map(k => k[0]).join() === KINDS.join() && shell.kinds.map(k => k[1]).join() === X.kinds.join(), shell.kinds);
  const lots = { linkedOff: await isDisabled(page, ROWS('linked')), all: await isChecked(page, ROWS('all')), label: await textOf(page, `${WIN} #pp-chartmake-rows-label`), names: await page.evaluate(() => Array.from(document.querySelectorAll('#pp-chartmake-modal .pp-chartmake-rows .pp-chart-option-name')).map(n => n.textContent.trim())), note: await isShown(page, NOTE) };
  check(`${T}, lignes : la table du document ne trace que « ${X.all} » : « ${X.linked} » est grisée (la raison est son info-bulle), « ${X.all} » cochée, aucune note`, lots.linkedOff && lots.all && lots.label === X.rowsLabel && lots.names.join() === `${X.linked},${X.all}` && !lots.note, lots);
  const colors = {
    title: await contrastOf(page, '#pp-chartmake-title'), rowsLabel: await contrastOf(page, `${WIN} #pp-chartmake-rows-label`), optionOn: await contrastOf(page, `${WIN} .pp-chartmake-rows .pp-chart-option:not(.is-off) .pp-chart-option-name`),
    label: await contrastOf(page, `${WIN} .gr-etiquette`), kindOn: await contrastOf(page, CHECKED), kindOff: await contrastOf(page, `${WIN} .gr-forme[aria-checked="false"]`), help: await contrastOf(page, `${WIN} .gr-aide`),
    control: await contrastOf(page, TABLE), cancel: await contrastOf(page, CANCEL), primary: await contrastOf(page, PRIMARY),
  };
  check(`${T}, fenêtre : tous les textes ont un contraste d'au moins 4,5:1 (titre, lot de lignes, libellés, formes choisie et non choisie, aide, champ, boutons)`, Object.values(colors).every(v => v !== null && v >= 4.5), colors);
  const firstUrl = await previewUrl(page);
  const firstInk = await previewInk(page);
  check(`${T}, aperçu : le vrai graphique de la table du document est dessiné dans le panneau (une toile avec de l'encre), sur la feuille blanche même en sombre`, firstUrl.startsWith('data:image/png') && firstInk > 500 && await page.evaluate(sel => getComputedStyle(document.querySelector(sel)).backgroundColor, `${WIN} .gr-apercu`) === 'rgb(255, 255, 255)', { ink: firstInk });
  await snap(page, `${T}-2-fenetre`);

  // 3) Les formes : au clic, puis aux flèches du clavier ; les réglages qui ne vont qu'aux barres partent avec elles.
  const barsHave = await page.evaluate(() => !!document.querySelector('#pp-chartmake-modal [data-champ="horizontal"]'));
  await clickIn(page, FORME('pie'));
  const pie = { checked: await checkedKind(page), bar: await page.evaluate(() => document.querySelector('#pp-chartmake-modal .gr-forme[data-type="bar"]').getAttribute('aria-checked')), horizontal: await page.evaluate(() => !!document.querySelector('#pp-chartmake-modal [data-champ="horizontal"]')), donut: await page.evaluate(() => !!document.querySelector('#pp-chartmake-modal [data-champ="donut"]')) };
  await clickIn(page, FORME('bar'));
  const bars = { checked: await checkedKind(page), pie: await page.evaluate(() => document.querySelector('#pp-chartmake-modal .gr-forme[data-type="pie"]').getAttribute('aria-checked')), horizontal: await page.evaluate(() => !!document.querySelector('#pp-chartmake-modal [data-champ="horizontal"]')) };
  check(`${T}, formes : un clic choisit « ${X.kinds[2]} » (celle d'avant se décoche, « en anneau » arrive, « barres horizontales » part), un autre rend « ${X.kinds[0]} » ; une seule est choisie à la fois`,
    barsHave && pie.checked === 'pie' && pie.bar === 'false' && !pie.horizontal && pie.donut && bars.checked === 'bar' && bars.pie === 'false' && bars.horizontal, { barsHave, pie, bars });
  await page.focus(CHECKED);
  await page.keyboard.press('ArrowRight');
  await sleep(250);
  const right = await page.evaluate(() => ({ checked: (document.querySelector('#pp-chartmake-modal .gr-forme[aria-checked="true"]') || {}).dataset.type, focus: (document.activeElement.dataset || {}).type }));
  await page.keyboard.press('ArrowLeft');
  await sleep(250);
  const left = await page.evaluate(() => ({ checked: (document.querySelector('#pp-chartmake-modal .gr-forme[aria-checked="true"]') || {}).dataset.type, focus: (document.activeElement.dataset || {}).type }));
  check(`${T}, formes : les flèches du clavier passent d'une forme à l'autre (le focus suit le choix)`, right.checked === 'line' && right.focus === 'line' && left.checked === 'bar' && left.focus === 'bar', { right, left });

  // 4) La table : se change à la frappe dans le champ du kit ; l'aperçu se redessine, le lot de lignes suit la liaison.
  const documentUrl = await previewUrl(page);
  await page.focus(TABLE);
  await page.keyboard.type('GfVe', { delay: 30 });
  const salesUrl = await changed(page, documentUrl);
  await ready(page);
  const sales = {
    table: await page.evaluate(sel => document.querySelector(sel).value, TABLE), linked: await isChecked(page, ROWS('linked')), linkedOff: await isDisabled(page, ROWS('linked')), note: await isShown(page, NOTE), ink: await previewInk(page),
    primary: await isDisabled(page, PRIMARY), kind: await checkedKind(page),
  };
  check(`${T}, table : taper « GfVe » dans le champ de la table choisit « GfVentes » (le panneau relit ses colonnes et redessine l'aperçu), les lignes liées à celle du document sont cochées d'office, « ${X.add} » est allumé`,
    sales.table === 'GfVentes' && !!salesUrl && salesUrl !== documentUrl && sales.linked && !sales.linkedOff && !sales.note && sales.ink > 500 && !sales.primary && sales.kind === 'bar', sales);
  await clickLabelOf(page, ROWS('all'));
  const allUrl = await changed(page, salesUrl);
  const allState = { all: await isChecked(page, ROWS('all')), linked: await isChecked(page, ROWS('linked')) };
  check(`${T}, lignes : « ${X.all} » trace tout le tableau (une autre image que celle de la ligne liée)`, allState.all && !allState.linked && !!allUrl && allUrl !== salesUrl, allState);
  await clickLabelOf(page, ROWS('linked'));
  const linkedAgain = await changed(page, allUrl);
  check(`${T}, lignes : « ${X.linked} » revient aux lignes de la ligne affichée (le panneau garde la forme et les réglages)`, !!linkedAgain && (await isChecked(page, ROWS('linked'))) && (await checkedKind(page)) === 'bar', { image: !!linkedAgain });
  await snap(page, `${T}-3-ventes`);
  await page.focus(FIELD('aggFn'));
  await page.keyboard.press('ArrowDown');
  await sleep(150);
  await page.keyboard.press('ArrowDown');
  const calcUrl = await changed(page, linkedAgain);
  check(`${T}, réglages : changer le calcul (« ${await page.evaluate(sel => document.querySelector(sel).selectedOptions[0].textContent.trim(), FIELD('aggFn'))} ») au clavier redessine l'aperçu`, !!calcUrl && calcUrl !== linkedAgain, { image: !!calcUrl });

  // 5) Tab ne sort pas de la fenêtre ; Échap la ferme sans toucher au texte.
  const tabbed = [];
  for (let i = 0; i < 30; i += 1) { await page.keyboard.press('Tab'); tabbed.push(await page.evaluate(() => !!document.activeElement && !!document.activeElement.closest('#pp-chartmake-modal'))); }
  for (let i = 0; i < 12; i += 1) { await page.keyboard.press('Shift+Tab'); tabbed.push(await page.evaluate(() => !!document.activeElement && !!document.activeElement.closest('#pp-chartmake-modal'))); }
  check(`${T}, clavier : Tab et Maj+Tab restent dans la fenêtre (42 appuis)`, tabbed.every(Boolean), { out: tabbed.filter(v => !v).length });
  await page.keyboard.press('Escape');
  await sleep(300);
  const afterEscape = await page.evaluate(() => ({ html: Editor.getHTML(), inEditor: !!document.activeElement && !!document.activeElement.closest('.tiptap') }));
  check(`${T}, clavier : Échap ferme la fenêtre, le texte n'a pas bougé et le clavier revient dans l'éditeur`, !(await winOpen(page)) && afterEscape.html === before && afterEscape.inEditor, { open: await winOpen(page), same: afterEscape.html === before, inEditor: afterEscape.inEditor });

  // 6) Ajouter : le graphique est dessiné dans le cadre, le modèle ne garde que sa définition.
  await openFromMenu(page);
  await page.focus(TABLE);
  await page.keyboard.type('GfVe', { delay: 30 });
  await sleep(300);
  await ready(page);
  const barUrl = await previewUrl(page);
  await clickIn(page, FORME('line'));
  await changed(page, barUrl);
  await clickIn(page, PRIMARY);
  const drawnFirst = await waitDrawn(page);
  const zoom = await sheetZoom(page);
  const frames = await frameInfo(page);
  const nodes = await madeNodes(page);
  const modelHtml = await page.evaluate(() => Editor.getHTML());
  check(`${T}, ajout : « ${X.add} » ferme la fenêtre et le graphique est dessiné dans le cadre (480 x 300, proportions gardées) ; le modèle ne garde que sa définition (celle du module, version 2), jamais l'image`,
    !(await winOpen(page)) && drawnFirst && frames.length === 1 && frames[0].src.startsWith('data:image/png;base64,') && Math.abs(frames[0].w / frames[0].h - 1.6) < 0.03 && Math.abs(frames[0].w - 480 * zoom) < 2
      && nodes.length === 1 && !!nodes[0].spec && nodes[0].spec.v === 2 && nodes[0].spec.type === 'line' && nodes[0].spec.table === 'GfVentes' && nodes[0].scope === 'linked' && nodes[0].width === '480px' && nodes[0].height === '300px' && !nodes[0].src && !modelHtml.includes('data:image/png'),
    { drawnFirst, frames: frames.map(f => [Math.round(f.w), Math.round(f.h)]), zoom, nodes: nodes.map(n => [n.spec, n.scope, n.name]) });
  await snap(page, `${T}-4-insere`);

  // 7) Un clic sur le graphique le sélectionne : la ligne devient « Modifier le graphique… » et rouvre la fenêtre sur ses réglages.
  const frameSrcBefore = frames[0] ? frames[0].src : '';
  await click(page, FRAME);
  await sleep(300);
  await hoverRow(page, '#v2-btn-image', '#v2-btn-chart-make');
  const editRow = await page.evaluate(() => ({ label: document.getElementById('v2-btn-chart-make').textContent.trim(), page: document.getElementById('v2-btn-chart').textContent.trim() }));
  check(`${T}, modification : un clic sur le graphique le sélectionne et la ligne du menu devient « ${X.rowEdit} » (celle du graphique de la page garde son nom)`, editRow.label === X.rowEdit && editRow.page === X.pageRow, editRow);
  await page.mouse.click(...(await page.evaluate(() => { const r = document.getElementById('v2-btn-chart-make').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })));
  await ready(page);
  const edit = await page.evaluate(() => ({
    title: document.getElementById('pp-chartmake-title').textContent.trim(), primary: (document.querySelector('#pp-chartmake-modal .gr-actions .gr-primaire') || {}).textContent.trim(), kind: (document.querySelector('#pp-chartmake-modal .gr-forme[aria-checked="true"]') || {}).dataset.type,
    table: (document.querySelector('#pp-chartmake-modal #gr-table') || {}).value, linked: (document.querySelector('#pp-chartmake-modal input[name="pp-chartmake-rows"][value="linked"]') || {}).checked, focus: !!document.activeElement && !!document.activeElement.closest('.gr-panneau'),
  }));
  check(`${T}, modification : la fenêtre s'ouvre sur « ${X.titleEdit} » avec les réglages du graphique (forme, table, lignes liées) et « ${X.save} », le focus dans le panneau`, edit.title === X.titleEdit && edit.primary === X.save && edit.kind === 'line' && edit.table === 'GfVentes' && edit.linked && edit.focus, edit);
  await snap(page, `${T}-5-modifier`);
  const lineUrl = await previewUrl(page);
  await clickIn(page, FORME('pie'));
  await changed(page, lineUrl);
  await clickIn(page, PRIMARY);
  const drawnPie = await waitDrawn(page, frameSrcBefore);
  const afterEdit = await madeNodes(page);
  const frameAfter = (await frameInfo(page))[0];
  check(`${T}, modification : valider « ${X.kinds[2]} » change la définition et redessine le graphique (même taille, même place, un seul graphique)`,
    drawnPie && afterEdit.length === 1 && afterEdit[0].spec.type === 'pie' && afterEdit[0].spec.table === 'GfVentes' && afterEdit[0].width === '480px' && afterEdit[0].height === '300px' && !afterEdit[0].src && frameAfter.src !== frameSrcBefore && Math.abs(frameAfter.w - frames[0].w) < 2, { drawnPie, specs: afterEdit.map(n => n.spec.type) });
  await page.keyboard.press('Control+z');
  await sleep(500);
  const undone = await madeNodes(page);
  check(`${T}, modification : un seul Ctrl+Z rend l'ancienne définition`, undone.length === 1 && undone[0].spec.type === 'line', undone.map(n => n.spec));
  await page.keyboard.press('Control+y');
  await sleep(500);
  const redone = await madeNodes(page);
  check(`${T}, modification : Ctrl+Y la rend`, redone.length === 1 && redone[0].spec.type === 'pie', redone.map(n => n.spec));

  // 8) Le titre se tape au clavier dans le champ du kit ; il reste dans la définition, avec le nom du graphique, et se dessine dans l'image posée (l'aperçu du panneau ne le montre pas : c'est la fenêtre qui l'écrit sur l'image).
  await page.evaluate(() => { let n = document.querySelector('.tiptap'); while (n && n !== document.documentElement) { if (n.scrollHeight > n.clientHeight + 1 && ['auto', 'scroll'].includes(getComputedStyle(n).overflowY)) { n.scrollTop = 0; break; } n = n.parentElement; } });
  await sleep(300);
  await click(page, FRAME);
  await sleep(300);
  const untitledSrc = (await frameInfo(page))[0].src;
  await hoverRow(page, '#v2-btn-image', '#v2-btn-chart-make');
  await page.mouse.click(...(await page.evaluate(() => { const r = document.getElementById('v2-btn-chart-make').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })));
  await ready(page);
  await clickIn(page, FIELD('title'));
  await page.keyboard.type(X.typed, { delay: 12 });
  const typed = await page.evaluate(sel => ({ value: document.querySelector(sel).value, focus: document.activeElement === document.querySelector(sel) }), FIELD('title'));
  check(`${T}, titre : « ${X.typed} » se tape au clavier en entier dans le champ du panneau (le focus y reste)`, typed.value === X.typed && typed.focus, typed);
  await sleep(500);
  await clickIn(page, PRIMARY);
  const drawnTitled = await waitDrawn(page, untitledSrc);
  const titled = await madeNodes(page);
  check(`${T}, titre : valider le garde dans la définition, donne son nom au graphique (le nom du cadre) et le redessine avec son titre (une autre image)`, drawnTitled && titled.length === 1 && titled[0].spec.title === X.typed && titled[0].name === X.typed && titled[0].spec.type === 'pie', { drawnTitled, nodes: titled.map(n => [n.spec, n.name]) });
  await page.keyboard.press('Control+z');
  await sleep(500);
  const untitled = await madeNodes(page);
  check(`${T}, titre : un seul Ctrl+Z rend la définition d'avant (sans titre)`, untitled.length === 1 && !untitled[0].spec.title && untitled[0].spec.type === 'pie', untitled.map(n => n.spec));

  // 9) La Lecture montre le graphique : la même image dans le panneau.
  await page.mouse.move(WIDTH - 30, HEIGHT - 30);
  await click(page, '#btn-mode-read');
  await page.waitForFunction(() => { const img = document.querySelector('#reader-container img'); return !!img && (img.getAttribute('src') || '').startsWith('data:image/png') && img.naturalWidth > 0; }, null, { timeout: 25000 });
  const reading = await page.evaluate(() => { const imgs = Array.from(document.querySelectorAll('#reader-container img')); const r = imgs[0].getBoundingClientRect(); return { count: imgs.length, natural: [imgs[0].naturalWidth, imgs[0].naturalHeight], w: r.width, inPanel: r.right <= window.innerWidth + 0.5 && r.left >= -0.5 }; });
  check(`${T}, lecture : le graphique est une image PNG tracée (1 440 x 900) de la ligne affichée, dans le panneau`, reading.count === 1 && reading.natural[0] === 1440 && reading.natural[1] === 900 && reading.inPanel, reading);
  await click(page, '#btn-mode-edit');
  await sleep(500);

  check(`${T}, aucune boîte native du navigateur, aucune erreur de page, aucun avertissement du module des graphiques pendant tout le parcours`, dialogs.length === 0 && errors.length === 0 && problems.length === 0, { dialogs, errors, problems });
  await page.close();
}

await runPass('fr', 'light');
await runPass('en', 'dark');
await t.finish();
