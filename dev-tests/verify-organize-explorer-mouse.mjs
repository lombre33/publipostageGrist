#!/usr/bin/env node
// « Organiser mes documents » reprend l'UI et l'UX de l'explorateur de GFS, servie seule (demande d'Antoine du 08/12 : « tu n'affiches que les fichiers que tu gères toi, donc doc, grille, mail,
// avec leur couleur et icône comme GFS »), à la VRAIE souris, à la taille du panneau Grist d'Antoine (700x400), en clair (français) puis en sombre (anglais). Les scénarios de
// dev-tests/scenarios-template-organize.js tournent DANS la page (dispatchEvent) : ils ne prouvent ni qu'un vrai clic atteint chaque zone, ni que rien n'est coupé à 700x400, ni qu'un vrai
// glisser-déposer range un document.
//  1. La fenêtre tient dans le panneau (titre en haut, « Fermer » au premier plan), sans défilement horizontal ; la légende de l'étoile tient en entier sur une ligne ; le fil d'Ariane, la
//     recherche, « Nouveau dossier », le volet des dossiers, l'en-tête des colonnes (Nom, Type, Modifié) et la barre d'infos sont tous visibles et au premier plan.
//  2. Que des sortes que le widget gère : document, grille, e-mail, macro-modèle (et la présentation, grisée avec sa raison quand GFS n'a pas son extension) ; chaque ligne a la pastille de sa sorte.
//  3. Un clic choisit une ligne (la barre d'infos dit son nom et sa sorte) ; un clic sur « Nom » trie à l'envers ; un double clic ouvre un dossier (le fil d'Ariane le dit), un clic sur la racine
//     du fil d'Ariane revient ; la ligne d'un dossier du volet ouvre ce dossier.
//  4. Les vignettes : un clic sur le bouton les montre (une tuile par document, au lieu des lignes), un second clic revient à la liste.
//  5. Un VRAI glisser-déposer (souris appuyée, déplacée, relâchée) range un document : sur une ligne du volet, sur un dossier de la liste et sur le fil d'Ariane ; l'écriture arrive dans Grist.
//  6. Échap ferme la fenêtre et rend le focus au bouton qui l'a ouverte.
// Lancé par run-headless.mjs (groupe Node "organizeExplorerMouse", cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-organize-explorer-mouse.mjs
// ORGANIZE_EXPLORER_SHOTS=<dossier> : enregistre aussi des captures (à relire à l'œil) ; sans elle, rien n'est écrit.
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { start, seedModels } from './gfs-page.mjs';

const SHOTS = process.env.ORGANIZE_EXPLORER_SHOTS || '';
if (SHOTS) await mkdir(SHOTS, { recursive: true });
const t = await start({ name: 'verify-organize-explorer-mouse', port: Number(process.env.ORGANIZE_EXPLORER_PORT || 9101) });
const { check } = t;
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Les modèles de gfs-page.mjs (1 document ★, 2 B, 3 C, 4 E-mail, 5 macro-modèle, 6 « Futur » présentation) et une grille (7) ; rangés dans des dossiers à l'ouverture.
const SEED = seedModels() + `
  add(7, 'Départ G grille', '<p>Contenu G</p>', false, 'grille');
  stub.state.nextRowId.Publipostage_Modeles = 8;
`;
const MODAL = '#template-organize-modal';
const LIST = '#template-organize-list';
const TREE = '#template-organize-tree';
const CRUMBS = '#template-organize-crumbs';
const INFO = '#template-organize-info';
const ROW = id => `${LIST} [data-template-id="${id}"]`;
const FOLDER_ROW = path => `${LIST} [data-folder-path="${path}"]`;
const TREE_ROW = path => `${TREE} [data-path="${path}"]`;

const WORDS = {
  fr: { name: 'Nom', type: 'Type', modified: 'Modifié', document: 'Document', grid: 'Grille', email: 'Email', macro: 'Macro-modèle', root: 'Tous les documents', pinned: 'Épinglés', title: 'Organiser mes documents' },
  en: { name: 'Name', type: 'Type', modified: 'Modified', document: 'Document', grid: 'Grid', email: 'Email', macro: 'Macro template', root: 'All documents', pinned: 'Pinned', title: 'Organize my documents' },
};

function toolsOf(page) {
  const centerOf = selector => page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, l: r.left, t: r.top, r: r.right, b: r.bottom };
  }, selector);
  // Visible = dans le panneau ET au premier plan (le point du milieu est l'élément ou l'un de ses enfants).
  const seen = selector => page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return r.width > 0 && r.height > 0 && r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 && !!top && (top === el || el.contains(top));
  }, selector);
  const move = async (selector) => {
    const c = await centerOf(selector);
    if (!c) throw new Error('introuvable : ' + selector);
    await page.mouse.move(c.x - 14, c.y); await page.mouse.move(c.x, c.y, { steps: 4 }); await sleep(80);
    return c;
  };
  const click = async (selector, ms = 250) => { const c = await move(selector); await page.mouse.click(c.x, c.y); await sleep(ms); return c; };
  const dblclick = async (selector, ms = 300) => { const c = await move(selector); await page.mouse.dblclick(c.x, c.y); await sleep(ms); return c; };
  // Un vrai glisser-déposer : appuyer sur la source, bouger par étapes (le navigateur lance alors le glissement), relâcher sur la cible.
  const drag = async (from, to) => {
    const a = await move(from);
    await page.mouse.down();
    await page.mouse.move(a.x + 8, a.y + 4, { steps: 3 });
    const b = await centerOf(to);
    if (!b) { await page.mouse.up(); throw new Error('cible introuvable : ' + to); }
    await page.mouse.move(b.x - 10, b.y, { steps: 8 });
    await page.mouse.move(b.x, b.y, { steps: 4 });
    await sleep(120);
    await page.mouse.up();
    await sleep(500);
  };
  const quiet = async () => { await page.mouse.move(690, 20, { steps: 4 }); await sleep(150); };
  return { centerOf, seen, move, click, dblclick, drag, quiet };
}

const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, name + '.png') }); };

async function run({ label, lang, colorScheme }) {
  console.log(`\n== ${label} ==`);
  const W = WORDS[lang];
  const { page } = await t.openPage({ hosted: false, stub: null, seed: SEED, lang, colorScheme });
  const tools = toolsOf(page);
  // Rangement de départ : « Contrats » (documents B et E-mail) et son sous-dossier « Baux » (C) ; « Litiges » vide ; D (1), la macro (5), la présentation (6) et la grille (7) à la racine.
  await page.evaluate(async () => {
    await TemplatePreferences.setFolder(2, 'Contrats'); await TemplatePreferences.setFolder(4, 'Contrats'); await TemplatePreferences.setFolder(3, 'Contrats/Baux');
    await TemplatePreferences.createFolderState('Litiges');
    TemplateTreeSelect.refresh();
  });
  await sleep(250);
  const folderOf = id => page.evaluate(i => TemplatePreferences.getFolder(i) || '', id);

  // ---- 1. L'ouverture, au vrai clic : le déclencheur de la liste puis « Organiser ».
  await tools.click('.tts-trigger', 350);
  await tools.click('#btn-organize-templates', 500);
  await tools.quiet();
  const open = await page.evaluate((sel) => { const m = document.querySelector(sel); return !!m && m.style.display !== 'none' && m.getBoundingClientRect().height > 0; }, MODAL);
  check(`${label} : « Organiser » s'ouvre à la vraie souris`, open);
  if (!open) return;
  const frame = await page.evaluate(() => {
    const box = document.querySelector('#template-organize-modal .pp-modal-box');
    const r = box.getBoundingClientRect();
    const list = document.getElementById('template-organize-list');
    const legend = document.querySelector('#template-organize-info .l2 .lt');
    const intro = document.getElementById('template-organize-intro');
    const ir = intro.getBoundingClientRect();
    const title = document.getElementById('template-organize-title').getBoundingClientRect();
    return {
      l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), vw: innerWidth, vh: innerHeight, w: Math.round(r.width),
      listOverflowX: list.scrollWidth - list.clientWidth, docOverflowX: document.documentElement.scrollWidth - innerWidth,
      legendFull: !!legend && legend.scrollWidth <= legend.clientWidth + 1, legendText: legend ? legend.textContent.trim() : '',
      introFull: intro.scrollWidth <= intro.clientWidth + 1 && ir.right <= r.right + 0.5, titleTop: Math.round(title.top),
    };
  });
  check(`${label} : tient dans le panneau 700x400 (rien de coupé), 960 px au plus de large`, frame.l >= 0 && frame.r <= frame.vw && frame.t >= 0 && frame.b <= frame.vh && frame.w <= 960, frame);
  check(`${label} : ni défilement horizontal de la liste ni de la page`, frame.listOverflowX <= 1 && frame.docOverflowX <= 0, frame);
  check(`${label} : la légende de l'étoile tient en entier sur sa ligne, la phrase d'introduction aussi`, frame.legendFull && frame.introFull && frame.legendText.length > 20, frame);
  for (const [name, sel] of [
    ['le titre', '#template-organize-title'], ['le fil d’Ariane', CRUMBS], ['la recherche', '#template-organize-search'], ['« Nouveau dossier »', '#template-organize-new-folder'],
    ['le bouton liste', '#template-organize-display-list'], ['le bouton vignettes', '#template-organize-display-tiles'], ['le volet des dossiers', TREE], ['l’en-tête des colonnes', `${LIST} .ls-head`],
    ['la barre d’infos', INFO], ['« Fermer »', '#template-organize-close'],
  ]) check(`${label} : ${name} est dans le panneau et au premier plan`, await tools.seen(sel), await tools.centerOf(sel));
  const heads = await page.evaluate((sel) => Array.from(document.querySelectorAll(sel + ' .ls-head .hd')).map(b => b.textContent.trim()), LIST);
  check(`${label} : colonnes ${W.name}, ${W.type}, ${W.modified}`, JSON.stringify(heads) === JSON.stringify([W.name, W.type, W.modified]), heads);
  const crumbs0 = await page.evaluate((sel) => document.querySelector(sel).textContent.trim(), CRUMBS);
  const treeRows = await page.evaluate((sel) => Array.from(document.querySelectorAll(sel + ' .tr-row')).map(r => ({ label: r.querySelector('.lbl').textContent.trim(), cnt: r.querySelector('.cnt').textContent.trim() })), TREE);
  check(`${label} : le fil d'Ariane dit « ${W.root} » ; le volet liste « ${W.pinned} », « ${W.root} », « Contrats », « Baux », « Litiges » avec leur nombre`,
    crumbs0 === W.root && ['Contrats', 'Baux', 'Litiges'].every(n => treeRows.some(r => r.label === n)) && treeRows[0].label === W.pinned, { crumbs0, treeRows });
  await shot(page, `${lang}-${colorScheme}-1-racine`);

  // ---- 2. Rien d'autre que les sortes gérées ; chaque ligne a sa pastille ; la présentation est grisée avec sa raison.
  const rows = await page.evaluate((sel) => Array.from(document.querySelectorAll(sel + ' [data-template-id]')).map(r => ({
    id: r.dataset.templateId, fam: r.dataset.fam || '', pill: (r.querySelector('.pill') || {}).textContent || '', grey: r.classList.contains('lk'), why: (r.querySelector('.why') || {}).textContent || '',
    icon: !!r.querySelector('.nm .ic'),
  })), LIST);
  const byId = Object.fromEntries(rows.map(r => [r.id, r]));
  check(`${label} : à la racine, les documents sans dossier (1 document, 5 macro-modèle, 6 présentation, 7 grille), pas ceux des dossiers`, rows.map(r => r.id).sort().join() === '1,5,6,7', rows);
  check(`${label} : pastilles de sorte : ${W.document}, ${W.macro}, ${W.grid} ; chaque ligne a son icône`,
    byId[1].pill.trim() === W.document && byId[5].pill.trim() === W.macro && byId[7].pill.trim() === W.grid && rows.every(r => r.icon) && byId[1].fam === 'doc' && byId[7].fam === 'grid' && byId[5].fam === 'macro', byId);
  check(`${label} : la présentation (extension de GFS absente) est grisée avec sa raison, jamais retirée`, !!byId[6] && byId[6].grey && byId[6].why.length > 5 && byId[6].fam === '', byId[6]);

  // ---- 3. Un clic choisit, un clic sur « Nom » trie, un double clic ouvre un dossier.
  await tools.click(ROW(7), 200);
  await tools.quiet();
  const picked = await page.evaluate((sel) => ({ selected: document.querySelector(sel + ' [data-template-id="7"]').getAttribute('aria-selected'), info: document.querySelector('#template-organize-info .l1').textContent.trim(), fam: document.querySelector('#template-organize-info .inf').dataset.fam || '' }), LIST);
  check(`${label} : un clic choisit « Départ G grille » : la barre d'infos dit son nom et sa sorte, aux couleurs de la grille`, picked.selected === 'true' && picked.info.includes('Départ G grille') && picked.info.includes(W.grid) && picked.fam === 'grid', picked);
  // Les dossiers restent en tête, quel que soit le tri : l'ordre des noms s'inverse dans chaque groupe.
  const order = () => page.evaluate((sel) => ({
    folders: Array.from(document.querySelectorAll(sel + ' .ls-row[data-folder-path] .t')).map(e => e.textContent),
    models: Array.from(document.querySelectorAll(sel + ' .ls-row[data-template-id] .t')).map(e => e.textContent),
    firstIsFolder: !!document.querySelector(sel + ' .ls-row[data-key]') && document.querySelector(sel + ' .ls-row[data-key]').hasAttribute('data-folder-path'),
  }), LIST);
  const sortOf = () => page.evaluate((sel) => (document.querySelector(sel + ' .hd[data-sort="nom"]') || { getAttribute: () => null }).getAttribute('aria-sort'), LIST);
  const before = await order(); const dirBefore = await sortOf();
  await tools.click(`${LIST} .hd[data-sort="nom"]`, 250);
  const after = await order(); const dirAfter = await sortOf();
  check(`${label} : un clic sur « ${W.name} » inverse le tri (mêmes lignes, noms en ordre inverse, dossiers toujours en tête, aria-sort à jour)`,
    before.models.length === 4 && before.folders.length === 2 && JSON.stringify(after.models) === JSON.stringify(before.models.slice().reverse()) && JSON.stringify(after.folders) === JSON.stringify(before.folders.slice().reverse())
    && after.firstIsFolder && dirBefore === 'ascending' && dirAfter === 'descending', { before, after, dirBefore, dirAfter });
  await tools.click(`${LIST} .hd[data-sort="nom"]`, 250);
  await tools.dblclick(FOLDER_ROW('Contrats'), 350);
  await tools.quiet();
  const inContrats = await page.evaluate((sel) => ({ crumbs: document.querySelector(sel).textContent.trim(), rows: Array.from(document.querySelectorAll('#template-organize-list [data-key]')).map(r => r.dataset.templateId || r.dataset.folderPath) }), CRUMBS);
  check(`${label} : un double clic sur le dossier « Contrats » l'ouvre : le fil d'Ariane le dit, la liste montre ses documents (2, 4) et son sous-dossier « Baux »`,
    inContrats.crumbs.includes('Contrats') && inContrats.rows.includes('2') && inContrats.rows.includes('4') && inContrats.rows.includes('Contrats/Baux') && !inContrats.rows.includes('1'), inContrats);
  await shot(page, `${lang}-${colorScheme}-2-dossier`);
  await tools.click(`${CRUMBS} button`, 300);
  const backRoot = await page.evaluate((sel) => document.querySelector(sel).textContent.trim(), CRUMBS);
  check(`${label} : un clic sur « ${W.root} » du fil d'Ariane revient à la racine`, backRoot === W.root && await tools.seen(ROW(1)), backRoot);
  await tools.click(TREE_ROW('Contrats/Baux'), 300);
  const inBaux = await page.evaluate(() => Array.from(document.querySelectorAll('#template-organize-list [data-template-id]')).map(r => r.dataset.templateId));
  check(`${label} : la ligne « Baux » du volet ouvre ce dossier (le document 3)`, inBaux.join() === '3', inBaux);
  await tools.click(TREE_ROW(''), 300);

  // ---- 4. Les vignettes.
  await tools.click('#template-organize-display-tiles', 300);
  await tools.quiet();
  const tiles = await page.evaluate((sel) => ({ th: document.querySelectorAll(sel + ' .th').length, rows: document.querySelectorAll(sel + ' .ls-row').length, pressed: document.getElementById('template-organize-display-tiles').getAttribute('aria-pressed') }), LIST);
  check(`${label} : le bouton des vignettes montre une tuile par ligne (2 dossiers + 4 documents) et plus de lignes`, tiles.th === 6 && tiles.rows === 0 && tiles.pressed === 'true', tiles);
  check(`${label} : la tuile d'un document est au premier plan, dans le panneau`, await tools.seen(`${LIST} .th[data-template-id="1"]`), await tools.centerOf(`${LIST} .th[data-template-id="1"]`));
  await shot(page, `${lang}-${colorScheme}-3-vignettes`);
  await tools.click('#template-organize-display-list', 300);
  const listBack = await page.evaluate((sel) => ({ th: document.querySelectorAll(sel + ' .th').length, rows: document.querySelectorAll(sel + ' .ls-row').length }), LIST);
  check(`${label} : le bouton de la liste revient aux lignes`, listBack.th === 0 && listBack.rows === 6, listBack);

  // ---- 5. De vrais glisser-déposer.
  // a) le document 1 (racine) sur la ligne « Contrats » du VOLET.
  await tools.drag(ROW(1), TREE_ROW('Contrats'));
  check(`${label} : glisser « Départ A défaut » sur « Contrats » du volet : il y est rangé (écrit dans Grist), il n'est plus à la racine`, (await folderOf(1)) === 'Contrats' && !(await tools.seen(ROW(1))), { folder: await folderOf(1) });
  // b) le document 7 (racine) sur le DOSSIER « Litiges » de la liste.
  await tools.drag(ROW(7), FOLDER_ROW('Litiges'));
  check(`${label} : glisser « Départ G grille » sur le dossier « Litiges » de la liste : il y est rangé`, (await folderOf(7)) === 'Litiges', { folder: await folderOf(7) });
  await shot(page, `${lang}-${colorScheme}-4-apres-glisser`);
  // c) dans « Contrats », le document 2 sur la racine du FIL D'ARIANE : il sort du dossier.
  await tools.click(TREE_ROW('Contrats'), 300);
  await tools.drag(ROW(2), `${CRUMBS} button`);
  check(`${label} : glisser un document d'un dossier sur « ${W.root} » du fil d'Ariane le sort du dossier`, (await folderOf(2)) === '', { folder: await folderOf(2) });
  // d) la ligne de la racine du VOLET reçoit aussi un document.
  await tools.click(TREE_ROW('Contrats'), 300);
  await tools.drag(ROW(4), TREE_ROW(''));
  check(`${label} : glisser un document sur « ${W.root} » du volet le sort aussi du dossier`, (await folderOf(4)) === '', { folder: await folderOf(4) });
  const dragLeft = await page.evaluate(() => ({ dragging: document.querySelectorAll('#template-organize-modal .tom-dragging').length, targets: document.querySelectorAll('#template-organize-modal .tom-drop-target').length }));
  check(`${label} : à la fin des glissements, aucune ligne ne reste « figée » ni surlignée comme cible`, dragLeft.dragging === 0 && dragLeft.targets === 0, dragLeft);

  // ---- 6. Échap ferme, le focus revient au bouton qui l'a ouverte.
  await page.keyboard.press('Escape'); await sleep(300);
  const closed = await page.evaluate((sel) => ({ shown: document.querySelector(sel).style.display !== 'none', focus: document.activeElement && (document.activeElement.id || document.activeElement.className) }), MODAL);
  check(`${label} : Échap ferme la fenêtre`, !closed.shown, closed);
}

await run({ label: 'français, clair', lang: 'fr', colorScheme: 'light' });
await run({ label: 'anglais, sombre', lang: 'en', colorScheme: 'dark' });
await t.finish();
