#!/usr/bin/env node
// Plusieurs documents à la fois dans « Organiser mes documents » (js/template-organize-modal.js : chooseEntry, pinChosen, moveChosen, la rangée du choix, glisser le choix ; js/template-arrangement.js : pinMany, moveMany ; demande du 08/12,
// « Ctrl+clic et Maj+clic partout »), à la vraie souris et au vrai clavier, 700x400, français clair puis anglais sombre, le widget seul (sans GFS), sur la fenêtre en explorateur (liste à colonnes, vignettes, volet des dossiers).
//  CHOISIR : un clic choisit une ligne, Ctrl+clic en ajoute une (la ligne déjà choisie en fait partie) ou en retire une, Maj+clic choisit de la dernière atteinte à celle-ci dans l'ordre de la liste, Ctrl+Maj+clic (⌘+Maj) ajoute
//   cette plage à ce qui était choisi au lieu de le remplacer (comme l'explorateur de GFS, consigne 127) ; au clavier Ctrl+Espace, Maj+Espace, Ctrl+Maj+Espace, Maj+↓ et Ctrl+A ; à partir de deux documents la barre du bas devient la rangée « N choisis · Épingler · Déplacer vers… · × » (dans la fenêtre, la liste gardant sa place) ; un clic simple vide le choix ; « Vider le choix » aussi ; les vignettes de même.
//  LES GESTES : « Épingler » (« Désépingler » quand tout est épinglé) épingle tout le choix, « Déplacer vers… » (le dossier tapé) le range, glisser l'une des lignes choisies sur une ligne du volet emporte tout le choix, une ligne hors du choix part seule ;
//   chaque geste est UN pas d'Annuler (un Ctrl+Z défait tout, un Ctrl+Y refait tout) et vide le choix.
// Lancé par run-headless.mjs (groupe Node "templateOrganizeChoice", cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-template-organize-choice.mjs
import { start, seedModels } from './gfs-page.mjs';

const t = await start({ name: 'verify-template-organize-choice', port: Number(process.env.TEMPLATE_ORGANIZE_CHOICE_PORT || 9801) });
const { check } = t;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const DIALOG_OK = '#pp-dialog-modal .var-modal-primary';
// Départ A défaut (1), Départ B (2), Départ C (3), Départ E email (4), Départ M macro (5), Futur (6, présentation grisée) ; puis 7 « Doc D » et 8 « Doc E » : à la racine, dans l'ordre alphabétique 1 2 3 4 5 7 8 6.
const SEED = seedModels() + `
  add(7, 'Doc D', '<p>D</p>', false, 'document');
  add(8, 'Doc E', '<p>E</p>', false, 'document');
  stub.state.nextRowId.Publipostage_Modeles = 11;
`;
const TEXTS = {
  fr: { count: n => `${n} documents choisis`, pin: 'Épingler', unpin: 'Désépingler', move: 'Déplacer vers…', clear: 'Vider le choix' },
  en: { count: n => `${n} documents chosen`, pin: 'Pin', unpin: 'Unpin', move: 'Move to…', clear: 'Clear the choice' },
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const LIST = '#template-organize-list';

// Le centre du nom d'une ligne (ou du libellé d'une vignette) : jamais sur un de ses boutons.
const rowCenter = (page, id) => page.evaluate(([list, n]) => {
  const row = document.querySelector(list + ' [data-template-id="' + n + '"]');
  if (!row) return null;
  row.scrollIntoView({ block: 'nearest' });
  const label = row.querySelector('.nm .t, .tn');
  const r = label.getBoundingClientRect();
  return { x: r.left + Math.min(r.width / 2, 40), y: r.top + r.height / 2 };
}, [LIST, id]);
const centerOf = (page, selector) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  if (!el) return null;
  el.scrollIntoView({ block: 'nearest' });
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}, selector);
const reach = async (page, c) => { await page.mouse.move(c.x - 8, c.y); await page.mouse.move(c.x, c.y, { steps: 2 }); await sleep(80); };
// `modifier` : une touche tenue pendant le clic ('Control'), ou plusieurs (['Control', 'Shift'] : Ctrl+Maj+clic).
const clickAt = async (page, c, modifier = null, settle = 300) => {
  if (!c) throw new Error('introuvable');
  await reach(page, c);
  const keys = [].concat(modifier || []);
  for (const key of keys) await page.keyboard.down(key);
  await page.mouse.click(c.x, c.y);
  for (const key of keys.slice().reverse()) await page.keyboard.up(key);
  await sleep(settle);
};
const clickRow = (page, id, modifier = null) => rowCenter(page, id).then(c => clickAt(page, c, modifier));
const clickSel = async (page, selector, settle = 300) => clickAt(page, await centerOf(page, selector), null, settle);
const state = page => page.evaluate((listSel) => {
  const box = document.querySelector('#template-organize-modal .pp-modal-box');
  const list = document.querySelector(listSel);
  const mr = box.getBoundingClientRect();
  const lr = list.getBoundingClientRect();
  const bar = document.querySelector('#template-organize-info .tom-choice-bar');
  const br = bar ? bar.getBoundingClientRect() : null;
  const rows = Array.from(list.querySelectorAll('[data-template-id]'));
  const ids = rows.map(r => Number(r.dataset.templateId));
  const buttons = bar ? Array.from(bar.querySelectorAll('.tom-choice-btn')) : [];
  return {
    chosen: rows.filter(r => r.classList.contains('tom-chosen')).map(r => Number(r.dataset.templateId)).sort((p, q) => p - q),
    selected: rows.filter(r => r.getAttribute('aria-selected') === 'true').map(r => Number(r.dataset.templateId)).sort((p, q) => p - q),
    order: ids,
    bar: bar ? { count: bar.querySelector('.tom-choice-count').textContent, pin: buttons[0].textContent, move: buttons[1].textContent, clear: bar.querySelector('.tom-choice-clear').getAttribute('aria-label'),
      inModal: br.left >= mr.left - 0.5 && br.right <= mr.right + 0.5 && br.bottom <= mr.bottom + 0.5 && br.top >= lr.bottom - 0.5, listHeight: lr.height } : null,
    info: document.getElementById('template-organize-info').textContent,
    modalInWindow: mr.top >= -0.5 && mr.bottom <= window.innerHeight + 0.5 && mr.left >= -0.5 && mr.right <= window.innerWidth + 0.5,
    pinned: [1, 2, 3, 4, 5, 6, 7, 8].filter(id => TemplatePreferences.isPinned(id)),
    folders: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map(id => [id, TemplatePreferences.getFolder(id) || ''])),
    undoSteps: ActionHistory.count(),
    open: document.getElementById('template-organize-modal').style.display !== 'none',
  };
}, LIST);
const toEnd = page => page.evaluate(() => { document.getElementById('template-organize-modal').style.display = 'none'; EditorCore.getEditor().commands.focus('end'); });
const openOrganizer = async (page) => { await page.evaluate(() => TemplateOrganizeModal.open()); await sleep(700); };
// Un vrai glisser-déposer : appuyer sur le nom de la ligne, bouger par étapes, relâcher sur la cible.
const dragTo = async (page, id, targetSelector) => {
  const from = await rowCenter(page, id);
  const to = await centerOf(page, targetSelector);
  if (!from || !to) throw new Error('glisser : source ou cible introuvable');
  await reach(page, from);
  await page.mouse.down();
  await page.mouse.move(from.x + 8, from.y + 4, { steps: 3 });
  await page.mouse.move(to.x - 10, to.y, { steps: 8 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await sleep(150);
  await page.mouse.up();
  await sleep(800);
};
const focusRow = (page, id) => page.evaluate(([listSel, n]) => document.querySelector(listSel + ' [data-template-id="' + n + '"]').focus(), [LIST, id]);

async function run(lang, colorScheme) {
  const T = TEXTS[lang];
  const tag = `[${lang} ${colorScheme}] `;
  const A = await t.openPage({ hosted: false, framed: false, seed: SEED, lang, colorScheme });
  const { page } = A;
  await page.evaluate(() => ActionHistory.reset());
  await openOrganizer(page);
  let s = await state(page);
  check(tag + 'la fenêtre s\'ouvre sur huit documents à la racine, rien n\'est choisi, pas de rangée du choix', s.open && s.order.length === 8 && !s.chosen.length && s.bar === null && s.modalInWindow, { order: s.order, open: s.open });
  const order = s.order;

  // --- Choisir : Ctrl+clic ajoute (la ligne déjà choisie en fait partie), Maj+clic va d'une ligne à l'autre.
  await clickRow(page, 2);
  s = await state(page);
  check(tag + 'un clic simple choisit « Départ B » seule : pas de rangée du choix', same(s.selected, [2]) && s.bar === null, s);
  await clickRow(page, 4, 'Control');
  s = await state(page);
  check(tag + 'Ctrl+clic sur « Départ E email » : « Départ B » et elle sont choisies, la rangée dit « ' + T.count(2) + ' » avec « ' + T.pin + ' », « ' + T.move + ' » et « ' + T.clear + ' », dans la fenêtre, sous la liste',
    same(s.chosen, [2, 4]) && same(s.selected, [2, 4]) && !!s.bar && s.bar.count === T.count(2) && s.bar.pin === T.pin && s.bar.move === T.move && s.bar.clear === T.clear && s.bar.inModal && s.modalInWindow, s);
  check(tag + 'la liste garde sa place (au moins 60 px de haut)', !!s.bar && s.bar.listHeight >= 60, s.bar && s.bar.listHeight);
  await clickRow(page, 3, 'Control');
  s = await state(page);
  check(tag + 'Ctrl+clic sur « Départ C » l\'ajoute (« ' + T.count(3) + ' »)', same(s.chosen, [2, 3, 4]) && s.bar && s.bar.count === T.count(3), s.chosen);
  await clickRow(page, 3, 'Control');
  s = await state(page);
  check(tag + 'un second Ctrl+clic sur « Départ C » l\'en retire', same(s.chosen, [2, 4]), s.chosen);
  await clickRow(page, 1);
  await clickRow(page, 4, 'Shift');
  s = await state(page);
  const between = order.slice(order.indexOf(1), order.indexOf(4) + 1);
  check(tag + 'Maj+clic sur « Départ E email » après un clic sur « Départ A » choisit de l\'une à l\'autre, dans l\'ordre de la liste : ' + between.join(', '), same(s.chosen, between.slice().sort((p, q) => p - q)) && s.bar && s.bar.count === T.count(between.length), { chosen: s.chosen, between });
  await clickRow(page, 7);
  s = await state(page);
  check(tag + 'un clic simple sur une autre ligne vide le choix (la rangée disparaît, la barre dit « Doc D »)', !s.chosen.length && s.bar === null && same(s.selected, [7]) && /Doc D/.test(s.info), s);

  // --- Ctrl+Maj+clic : la plage s'ajoute au choix au lieu de le remplacer (comme dans l'explorateur de GFS) ; Maj+clic seul la remplace toujours.
  await clickRow(page, 1);
  await clickRow(page, 2, 'Control');
  await clickRow(page, 4, 'Control');
  s = await state(page);
  check(tag + 'trois lignes sont choisies au Ctrl+clic : « Départ A », « Départ B » et « Départ E email »', same(s.chosen, [1, 2, 4]), s.chosen);
  await clickRow(page, 7, ['Control', 'Shift']);
  s = await state(page);
  const added = order.slice(order.indexOf(4), order.indexOf(7) + 1);
  const keptAndAdded = Array.from(new Set([1, 2, 4].concat(added))).sort((p, q) => p - q);
  check(tag + 'Ctrl+Maj+clic sur « Doc D » ajoute au choix la plage de la dernière atteinte (« Départ E email ») à elle, ' + added.join(', ') + ' : le choix devient ' + keptAndAdded.join(', ') + ' (« ' + T.count(keptAndAdded.length) + ' »)',
    same(s.chosen, keptAndAdded) && same(s.selected, keptAndAdded) && s.bar && s.bar.count === T.count(keptAndAdded.length), { chosen: s.chosen, keptAndAdded });
  await clickRow(page, 8, 'Shift');
  s = await state(page);
  const replaced = order.slice(order.indexOf(4), order.indexOf(8) + 1).sort((p, q) => p - q);
  check(tag + 'Maj+clic seul sur « Doc E » remplace le choix par la plage de la dernière atteinte (« Départ E email ») à elle : ' + replaced.join(', '), same(s.chosen, replaced), { chosen: s.chosen, replaced });
  await clickRow(page, 7);

  // --- Au clavier : Ctrl+Espace, Maj+↓, Ctrl+A.
  await focusRow(page, 8);
  await page.keyboard.press('Control+ ');
  await sleep(250);
  s = await state(page);
  check(tag + 'Ctrl+Espace sur « Doc E » (« Doc D » étant choisie) en fait un choix de deux', same(s.chosen, [7, 8]) && s.bar && s.bar.count === T.count(2), s.chosen);
  await page.keyboard.press('Control+ ');
  await sleep(250);
  s = await state(page);
  check(tag + 'un second Ctrl+Espace retire « Doc E » : il ne reste que « Doc D », plus de rangée', s.bar === null && !s.chosen.length && same(s.selected, [7]), s);
  await clickRow(page, 7);
  await focusRow(page, 7);
  await page.keyboard.press('Shift+ArrowDown');
  await sleep(250);
  s = await state(page);
  check(tag + 'Maj+↓ depuis « Doc D » choisit aussi la ligne d\'après (« Doc E »)', same(s.chosen, [7, 8]), s.chosen);
  await page.keyboard.press('Control+a');
  await sleep(250);
  s = await state(page);
  check(tag + 'Ctrl+A choisit tous les documents de la liste (« ' + T.count(order.length) + ' »)', s.chosen.length === order.length && s.bar && s.bar.count === T.count(order.length), { chosen: s.chosen, bar: s.bar });
  await clickSel(page, '#template-organize-info .tom-choice-clear');
  s = await state(page);
  check(tag + '« ' + T.clear + ' » vide le choix', !s.chosen.length && s.bar === null, s);

  // Ctrl+Maj+Espace : la plage jusqu'à la ligne du clavier s'ajoute au choix (Maj+Espace seul le remplace).
  await clickRow(page, 1);
  await clickRow(page, 2, 'Control');
  await focusRow(page, 4);
  await page.keyboard.press('Control+Shift+ ');
  await sleep(250);
  s = await state(page);
  check(tag + 'Ctrl+Maj+Espace sur « Départ E email » (« Départ A » et « Départ B » étant choisies) ajoute la plage de « Départ B » à elle : 1, 2, 3, 4', same(s.chosen, [1, 2, 3, 4]) && s.bar && s.bar.count === T.count(4), s.chosen);
  await clickSel(page, '#template-organize-info .tom-choice-clear');

  // --- Les vignettes.
  await clickSel(page, '#template-organize-display-tiles');
  await clickRow(page, 2);
  await clickRow(page, 5, 'Control');
  s = await state(page);
  check(tag + 'en vignettes aussi : un clic puis Ctrl+clic choisissent deux documents (« ' + T.count(2) + ' »)', same(s.chosen, [2, 5]) && s.bar && s.bar.count === T.count(2) && s.bar.inModal, s);
  const tileOrder = s.order;
  await clickRow(page, 8, ['Meta', 'Shift']);
  s = await state(page);
  const tilesAdded = Array.from(new Set([2, 5].concat(tileOrder.slice(tileOrder.indexOf(5), tileOrder.indexOf(8) + 1)))).sort((p, q) => p - q);
  check(tag + 'en vignettes, ⌘+Maj+clic sur « Doc E » ajoute au choix la plage de la dernière atteinte (« Départ M macro ») à elle : ' + tilesAdded.join(', '), same(s.chosen, tilesAdded) && s.bar && s.bar.count === T.count(tilesAdded.length), { chosen: s.chosen, tilesAdded });
  await clickSel(page, '#template-organize-display-list');
  s = await state(page);
  await clickRow(page, 7);

  // --- Épingler : tout le choix, UN pas d'Annuler.
  await clickRow(page, 2);
  await clickRow(page, 3, 'Control');
  const before = (await state(page)).undoSteps;
  await clickSel(page, '#template-organize-info .tom-choice-btn', 600);
  s = await state(page);
  check(tag + '« ' + T.pin + ' » épingle « Départ B » et « Départ C », vide le choix ; un seul pas dans l\'historique', same(s.pinned, [2, 3]) && !s.chosen.length && s.bar === null && s.undoSteps === before + 1, { pinned: s.pinned, steps: [before, s.undoSteps] });
  await clickRow(page, 2);
  await clickRow(page, 3, 'Control');
  s = await state(page);
  check(tag + 'déjà épinglés, le bouton propose « ' + T.unpin + ' »', !!s.bar && s.bar.pin === T.unpin, s.bar);
  await toEnd(page);
  await page.keyboard.press('Control+z');
  await sleep(900);
  s = await state(page);
  check(tag + 'UN Ctrl+Z retire les deux épingles', same(s.pinned, []), s.pinned);
  await page.keyboard.press('Control+y');
  await sleep(900);
  s = await state(page);
  check(tag + 'UN Ctrl+Y les remet', same(s.pinned, [2, 3]), s.pinned);
  await page.keyboard.press('Control+z');
  await sleep(900);

  // --- Déplacer vers… : le dossier tapé, UN pas d'Annuler.
  await openOrganizer(page);
  await clickRow(page, 7);
  await clickRow(page, 8, 'Control');
  await clickSel(page, '#template-organize-info .tom-choice-btn:nth-of-type(2)', 500);
  await page.keyboard.press('Control+a');
  await page.keyboard.type('Lot');
  await clickSel(page, DIALOG_OK, 700);
  s = await state(page);
  check(tag + '« ' + T.move + ' » avec « Lot » range « Doc D » et « Doc E » dans le dossier « Lot », vide le choix', s.folders[7] === 'Lot' && s.folders[8] === 'Lot' && !s.chosen.length && s.bar === null, s.folders);
  await toEnd(page);
  await page.keyboard.press('Control+z');
  await sleep(900);
  s = await state(page);
  check(tag + 'UN Ctrl+Z les sort tous les deux du dossier', s.folders[7] === '' && s.folders[8] === '', s.folders);
  await page.keyboard.press('Control+y');
  await sleep(900);
  s = await state(page);
  check(tag + 'UN Ctrl+Y les y remet', s.folders[7] === 'Lot' && s.folders[8] === 'Lot', s.folders);

  // --- Glisser l'une des lignes choisies sur le dossier du volet : tout le choix part.
  await openOrganizer(page);
  await clickRow(page, 1);
  await clickRow(page, 2, 'Control');
  await dragTo(page, 1, '#template-organize-tree [data-path="Lot"]');
  s = await state(page);
  check(tag + 'glisser « Départ A défaut » (choisie avec « Départ B ») sur « Lot » dans le volet les y range tous les deux', s.folders[1] === 'Lot' && s.folders[2] === 'Lot' && !s.chosen.length, s.folders);
  // Une ligne qui n'est PAS dans le choix ne l'emporte pas : seule elle part.
  await clickRow(page, 3);
  await clickRow(page, 4, 'Control');
  await dragTo(page, 5, '#template-organize-tree [data-path="Lot"]');
  s = await state(page);
  check(tag + 'glisser « Départ M macro », qui n\'est PAS dans le choix (« Départ C » et « Départ E »), ne range qu\'elle', s.folders[5] === 'Lot' && s.folders[3] === '' && s.folders[4] === '', s.folders);

  check(tag + 'aucune boîte native du navigateur', A.natives.length === 0, A.natives);
  await A.context.close();
}

await run('fr', 'light');
await run('en', 'dark');
await t.finish();
