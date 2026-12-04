#!/usr/bin/env node
// L'enregistrement automatique COUPÉ ne vaut que pour le document ouvert et la session en cours (demande du 04/12 : « si on désactive la save automatique, ce n'est valable QUE pour le document en cours et la
// session en cours. Et au retour sur le même document une autre fois (même après un F5) tu mets un pop-up qui indique que ça avait été coupé la dernière fois : est-ce qu'on veut le réactiver ? » ; js/autosave-cut.js,
// js/main-autosave.js `offerToReenable`). Dans le vrai widget (index.html servi tel quel, faux Grist semé avant l'init), à 700x400, à la VRAIE souris et au VRAI clavier, ce que le script établit :
//  1. la ligne « Enregistrement automatique » du menu « Enregistrer » (survol, clic) coupe l'enregistrement automatique : la coche, le bouton noir et blanc et le coin d'état le disent (« … pour ce document ») ;
//  2. un AUTRE document (la liste, vrai clic) garde l'enregistrement automatique allumé : bouton bleu, coche, et une lettre tapée y est enregistrée sans geste ;
//  3. le retour sur le document coupé (la liste) : la fenêtre « Enregistrement automatique coupé » arrive, dans le panneau, avec son nom et deux boutons (« Le laisser coupé », « Le réactiver ») ; « Le laisser coupé » : il le reste
//     (rien ne s'écrit pendant la frappe, « Modifications non enregistrées. ») ;
//  4. un F5 : au retour sur ce document, la même fenêtre revient ; « Le réactiver » : coche, bouton bleu, « Enregistrement automatique réactivé. », et la frappe s'enregistre ;
//  5. un F5 de plus : plus de fenêtre, l'enregistrement automatique est allumé ;
//  6. Échap sur la fenêtre vaut « Le laisser coupé » ;
//  7. l'ancien réglage global posé par les versions d'avant (pp_autosave_enabled = 'false') : la session démarre coupée, sans fenêtre, et la clé est effacée du stockage ; au F5 d'après tout est allumé ;
//  8. en anglais, thème sombre : la fenêtre et le coin d'état dans la langue, entiers dans le panneau ;
//  9. aucune erreur de page pendant tout le parcours.
// Sur l'ancien code (réglage global du navigateur) : le constat 2 échoue (l'autre document est coupé aussi) et la fenêtre du 3 ne vient jamais.
// Lancé par run-headless.mjs (groupe Node « autosaveCutMouse », cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-autosave-cut-mouse.mjs
// AUTOSAVE_CUT_SHOTS=<dossier> : enregistre aussi des captures (à relire à l'œil) ; sans elle, rien n'est écrit.
import { mkdir } from 'node:fs/promises';
import { start, seedModels } from './gfs-page.mjs';

const t = await start({ name: 'verify-autosave-cut-mouse', port: Number(process.env.AUTOSAVE_CUT_PORT || 9831) });
const { check } = t;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const TABLE = 'Publipostage_Modeles';
const SHOTS = process.env.AUTOSAVE_CUT_SHOTS || '';
if (SHOTS) await mkdir(SHOTS, { recursive: true });
const SEED = seedModels();
// Le même document de Grist à chaque chargement de la page (un F5) : le faux Grist en change au hasard sinon (js/autosave-cut.js retient la coupure avec l'identifiant du document).
const SAME_DOC = "window.__stubDocId = 'stubdocfixe1';";
const READY = /prêt|ready|ouvert|opened|non enregistré|not saved|enregistré|saved|désactivé|turned off/i;

const T = {
  fr: {
    off: 'Enregistrement automatique désactivé pour ce document.', on: 'Enregistrement automatique réactivé.', unsaved: /^Modifications non enregistrées/, saved: /^Enregistré à /,
    title: 'Enregistrement automatique coupé', keepOff: 'Le laisser coupé', reenable: 'Le réactiver',
    message: nom => `L’enregistrement automatique était coupé la dernière fois sur « ${nom} ». Voulez-vous le réactiver ?`,
  },
  en: {
    off: 'Auto-save turned off for this document.', on: 'Auto-save turned back on.', unsaved: /^Unsaved changes/, saved: /^Saved at /,
    title: 'Auto-save turned off', keepOff: 'Keep it off', reenable: 'Turn it back on',
    message: nom => `Auto-save was turned off for “${nom}” last time. Do you want to turn it back on?`,
  },
};

const waitFor = async (test, ms, each = 40) => {
  const until = Date.now() + ms;
  while (Date.now() < until) { if (await test()) return true; await sleep(each); }
  return false;
};
const state = page => page.evaluate(() => {
  const status = document.getElementById('status-msg');
  const row = document.getElementById('v2-btn-autosave');
  const save = document.getElementById('btn-save');
  const m = window.__gristStub.state.rows.Publipostage_Modeles;
  const bar = status.getBoundingClientRect();
  return {
    current: Templates.getCurrentId(), status: status.textContent, statusInPanel: bar.right <= window.innerWidth + 0.5 && bar.left >= -0.5,
    checked: row ? row.getAttribute('aria-checked') : null, blackWhite: !!save && save.classList.contains('is-autosave-off'), htmlOff: document.documentElement.classList.contains('pp-autosave-off'),
    label: (document.querySelector('.tts-trigger-label') || {}).textContent || '', text: (document.querySelector('#editor-container .tiptap') || {}).textContent || '',
    rows: m.id.map((id, i) => ({ id, nom: m.Nom[i], contenu: String(m.Contenu[i] || '') })),
    legacyKey: (() => { try { return localStorage.getItem('pp_autosave_enabled'); } catch (e) { return 'illisible'; } })(),
    cutKey: (() => { try { return localStorage.getItem('pp_autosave_cut'); } catch (e) { return 'illisible'; } })(),
  };
});
const dialog = page => page.evaluate(() => {
  const ov = document.getElementById('pp-dialog-modal');
  if (!ov || getComputedStyle(ov).display === 'none') return { open: false };
  const box = ov.querySelector('.modal-content').getBoundingClientRect();
  const buttons = Array.from(ov.querySelectorAll('.pp-modal-actions button, .var-modal-actions button')).filter(b => !b.hidden && b.offsetWidth > 0).map(b => { const r = b.getBoundingClientRect(); return { label: b.textContent, x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  return { open: true, title: ov.querySelector('h3').textContent, message: (ov.querySelector('.pp-dialog-message') || {}).textContent || '', buttons, inPanel: box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight };
});
const clickButton = async (page, label) => {
  const d = await dialog(page);
  const b = d.open && d.buttons.find(x => x.label === label);
  if (!b) { check('la fenêtre propose le bouton « ' + label + ' »', false, d); return false; }
  await page.mouse.move(b.x - 10, b.y, { steps: 2 });
  await page.mouse.click(b.x, b.y);
  await sleep(450);
  return true;
};
// Le menu « Enregistrer » au vrai survol, puis sa ligne « Enregistrement automatique » au vrai clic.
async function clickAutosaveRow(page) {
  const rect = sel => page.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
  const save = await rect('#btn-save');
  await page.mouse.move(save.x - 8, save.y, { steps: 2 });
  await page.mouse.move(save.x, save.y, { steps: 3 });
  await sleep(450);
  const row = await rect('#v2-btn-autosave');
  await page.mouse.move(save.x, row.y, { steps: 8 });
  await page.mouse.move(row.x, row.y, { steps: 4 });
  await page.mouse.click(row.x, row.y);
  await sleep(400);
  await page.mouse.move(save.x + 140, save.y + 120, { steps: 4 });
  await sleep(250);
}
// Un modèle choisi dans la liste, à la vraie souris.
async function pickTemplate(page, name) {
  const trigger = await page.evaluate(() => { const r = document.querySelector('.tts-trigger').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.mouse.move(trigger.x - 10, trigger.y, { steps: 2 });
  await page.mouse.click(trigger.x, trigger.y);
  await sleep(300);
  const pos = await page.evaluate(n => {
    const row = Array.from(document.querySelectorAll('.tts-popup .tts-row-leaf')).find(e => e.querySelector('.tts-row-label').textContent.replace(' ★', '').trim() === n);
    if (!row) return null;
    row.scrollIntoView({ block: 'nearest' });
    const b = row.getBoundingClientRect();
    return { x: b.left + 60, y: b.top + b.height / 2 };
  }, name);
  if (!pos) throw new Error('ligne introuvable dans la liste : ' + name);
  await page.mouse.move(pos.x - 20, pos.y, { steps: 3 });
  await page.mouse.click(pos.x, pos.y);
  await sleep(700);
}
// Une vraie frappe à la fin du premier paragraphe.
async function typeAtEnd(page, text) {
  const para = await page.evaluate(() => { const r = document.querySelector('#editor-container .tiptap p').getBoundingClientRect(); return { x: r.right - 3, y: r.top + r.height / 2 }; });
  await page.mouse.click(para.x, para.y);
  await page.keyboard.press('End');
  await page.keyboard.type(text, { delay: 30 });
}
async function reload(page) {
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(re => typeof EditorCore !== 'undefined' && !!EditorCore.getEditor && !!EditorCore.getEditor() && re.test(document.getElementById('status-msg').textContent), READY, { timeout: 30000 });
  await sleep(500);
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const nameOf = (s, id) => (s.rows.find(r => String(r.id) === String(id)) || {}).nom;
const contentOf = (s, id) => (s.rows.find(r => String(r.id) === String(id)) || { contenu: '' }).contenu;
const pageErrors = [];

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------
console.log('\n== Français, clair : couper, un autre document, le retour, un F5 ==');
{
  const { page, context } = await t.openPage({ hosted: false, seed: SEED, lang: 'fr', colorScheme: 'light', init: SAME_DOC });
  page.on('pageerror', e => pageErrors.push(e.message));
  let s = await state(page);
  check('au départ le « Départ A défaut » est ouvert, l’enregistrement automatique est allumé (coche, bouton bleu), aucune fenêtre', String(s.current) === '1' && s.checked === 'true' && !s.blackWhite && !s.htmlOff && !(await dialog(page)).open && s.cutKey === null, s);

  await clickAutosaveRow(page);
  s = await state(page);
  check('la ligne du menu coupe : décochée, bouton noir et blanc, et le coin d’état dit « … pour ce document »', s.checked === 'false' && s.blackWhite && s.htmlOff && s.status === T.fr.off && s.statusInPanel, s);
  check('la coupure est retenue pour ce document seulement (une liste d’un seul document, jamais l’ancienne clé globale)', /\|1"\]$/.test(s.cutKey || '') && s.legacyKey === null, { cut: s.cutKey, legacy: s.legacyKey });
  await shot(page, 'fr-1-coupe');

  // Un autre document : l'enregistrement automatique y est allumé.
  await pickTemplate(page, 'Départ B');
  s = await state(page);
  check('un AUTRE document (« Départ B ») : l’enregistrement automatique est allumé (coche, bouton bleu), sans fenêtre', s.label.startsWith('Départ B') && s.checked === 'true' && !s.blackWhite && !s.htmlOff && !(await dialog(page)).open, s);
  await typeAtEnd(page, ' vu par B');
  const savedB = await waitFor(async () => /vu par B/.test(contentOf(await state(page), 2)), 5000);
  s = await state(page);
  check('une lettre tapée dans l’autre document y est enregistrée sans geste (le passage de 2,5 s), « Enregistré à… »', savedB && T.fr.saved.test(s.status), s);
  await shot(page, 'fr-2-autre-document');

  // Le retour sur le document coupé : la fenêtre.
  await pickTemplate(page, 'Départ A défaut');
  await sleep(900);
  let d = await dialog(page);
  s = await state(page);
  check('le retour sur le document coupé : la fenêtre « Enregistrement automatique coupé » arrive, dans le panneau, avec le nom du document et ses deux boutons',
    d.open && d.title === T.fr.title && d.message === T.fr.message('Départ A défaut') && d.inPanel && d.buttons.map(b => b.label).join('|') === `${T.fr.keepOff}|${T.fr.reenable}`, d);
  check('derrière la fenêtre le document est tenu coupé (bouton noir et blanc), rien ne s’écrit', s.checked === 'false' && s.blackWhite, s);
  await shot(page, 'fr-3-fenetre-retour');
  await clickButton(page, T.fr.keepOff);
  s = await state(page);
  check('« Le laisser coupé » : la fenêtre se ferme, le document reste coupé', !(await dialog(page)).open && s.checked === 'false' && s.blackWhite, s);
  await typeAtEnd(page, ' sans enregistrer');
  await sleep(3400);
  s = await state(page);
  check('une frappe dans le document coupé n’est pas enregistrée (le texte est à l’écran, pas dans Grist), le coin d’état le dit', /sans enregistrer/.test(s.text) && !/sans enregistrer/.test(contentOf(s, 1)) && T.fr.unsaved.test(s.status), { status: s.status, content: contentOf(s, 1) });

  // Un F5 : la fenêtre revient. (La frappe en attente est perdue, comme à tout F5 : le faux Grist est semé de nouveau.)
  await reload(page);
  await waitFor(async () => (await dialog(page)).open, 8000);
  d = await dialog(page);
  s = await state(page);
  check('après un F5, au retour sur ce document : la même fenêtre revient', d.open && d.title === T.fr.title && d.message === T.fr.message('Départ A défaut') && d.inPanel, { d, s });
  check('... et le document est tenu coupé en attendant la réponse', s.checked === 'false' && s.blackWhite, s);
  await clickButton(page, T.fr.reenable);
  s = await state(page);
  check('« Le réactiver » : coche, bouton bleu, « Enregistrement automatique réactivé. », la coupure oubliée', !(await dialog(page)).open && s.checked === 'true' && !s.blackWhite && s.status === T.fr.on && s.cutKey === null, s);
  await typeAtEnd(page, ' enregistré seul');
  const savedA = await waitFor(async () => /enregistré seul/.test(contentOf(await state(page), 1)), 5000);
  check('la frappe qui suit est enregistrée sans geste', savedA, (await state(page)).status);
  await shot(page, 'fr-4-reactive');

  // Un F5 de plus : plus de fenêtre.
  await reload(page);
  await sleep(2600);
  s = await state(page);
  check('un F5 de plus : plus aucune fenêtre, l’enregistrement automatique est allumé', !(await dialog(page)).open && s.checked === 'true' && !s.blackWhite, s);

  // Échap = « Le laisser coupé ».
  await clickAutosaveRow(page);
  await reload(page);
  await waitFor(async () => (await dialog(page)).open, 8000);
  await page.keyboard.press('Escape');
  await sleep(500);
  s = await state(page);
  check('Échap sur la fenêtre vaut « Le laisser coupé » : fermée, le document reste coupé', !(await dialog(page)).open && s.checked === 'false' && s.blackWhite, s);
  await context.close();
}

console.log('\n== Un document neuf, coupé avant la première lettre ==');
{
  const { page, context } = await t.openPage({ hosted: false, seed: SEED, lang: 'fr', colorScheme: 'light', init: SAME_DOC });
  page.on('pageerror', e => pageErrors.push(e.message));
  await page.click('#btn-new');
  await sleep(500);
  await clickAutosaveRow(page);
  let s = await state(page);
  const before = s.rows.length;
  check('« Nouveau » puis la ligne du menu : coupé pour ce document neuf (coche décochée, bouton noir et blanc, « … pour ce document »), rien n’est écrit', s.current == null && s.checked === 'false' && s.blackWhite && s.status === T.fr.off && s.rows.length === before, s);
  // La première lettre fait naître la ligne (le réglage ne coupe jamais cette naissance) ; la suite de la frappe, elle, ne part pas.
  const box = await page.evaluate(() => { const r = document.querySelector('#editor-container .tiptap p').getBoundingClientRect(); return { x: r.left + 12, y: r.top + r.height / 2 }; });
  await page.mouse.move(box.x - 6, box.y);
  await page.mouse.click(box.x, box.y);
  await page.keyboard.type('B');
  const born = await waitFor(async () => (await state(page)).rows.length === before + 1, 4000);
  s = await state(page);
  const row = s.rows[s.rows.length - 1];
  check('la première lettre fait naître la ligne malgré la coupure, avec la lettre', born && /B/.test(row.contenu), row);
  check('le document né reste coupé : coche décochée, bouton noir et blanc, et la coupure est retenue sous SON numéro de ligne', born && s.checked === 'false' && s.blackWhite && String(s.current) === String(row.id) && new RegExp('\\|' + row.id + '"\\]$').test(s.cutKey || ''), { s: s.checked, cut: s.cutKey, current: s.current, row: row.id });
  await page.keyboard.type('onjour la suite', { delay: 40 });
  await sleep(3600);
  s = await state(page);
  const after = s.rows.find(r => r.id === row.id);
  check('la suite de la frappe n’est pas enregistrée toute seule (coupé) : la ligne ne porte pas « onjour », le coin d’état le dit', /onjour la suite/.test(s.text) && !/onjour/.test(after.contenu) && T.fr.unsaved.test(s.status), { status: s.status, contenu: after.contenu });
  // Le retour sur ce document, depuis un autre : la fenêtre.
  await pickTemplate(page, 'Départ B');
  // La frappe en attente (coupé : rien ne part tout seul) fait demander ce qu'on en fait avant de quitter ; « Enregistrer » la garde, puis le document est quitté.
  const leaving = await dialog(page);
  check('quitter le document coupé avec une frappe en attente : la question « Modifications non enregistrées » (la coupure ne la supprime pas)', leaving.open && leaving.title === 'Modifications non enregistrées', leaving);
  if (leaving.open) await clickButton(page, 'Enregistrer');
  await sleep(700);
  if (!(await state(page)).label.startsWith('Départ B')) await pickTemplate(page, 'Départ B');
  await pickTemplate(page, row.nom);
  await sleep(900);
  const d = await dialog(page);
  check('le retour sur ce document né coupé : la fenêtre « Enregistrement automatique coupé » arrive', d.open && d.title === T.fr.title && d.inPanel, d);
  await context.close();
}

console.log('\n== L’ancien réglage global des versions d’avant ==');
{
  const { page, context } = await t.openPage({ hosted: false, seed: SEED, lang: 'fr', colorScheme: 'light', storage: { pp_autosave_enabled: 'false' } });
  page.on('pageerror', e => pageErrors.push(e.message));
  await sleep(1200);
  let s = await state(page);
  check('l’ancien réglage « coupé » vaut pour la session : coupé, sans fenêtre, et la clé est effacée du stockage', s.checked === 'false' && s.blackWhite && !(await dialog(page)).open && s.legacyKey === null, s);
  await pickTemplate(page, 'Départ B');
  s = await state(page);
  check('... sur tous les documents de la session', s.label.startsWith('Départ B') && s.checked === 'false', s);
  await context.close();
}

console.log('\n== Anglais, thème sombre ==');
{
  const { page, context } = await t.openPage({ hosted: false, seed: SEED, lang: 'en', colorScheme: 'dark', init: SAME_DOC });
  page.on('pageerror', e => pageErrors.push(e.message));
  await clickAutosaveRow(page);
  let s = await state(page);
  check('en anglais : « Auto-save turned off for this document. », entier dans le panneau', s.checked === 'false' && s.status === T.en.off && s.statusInPanel, s);
  await reload(page);
  await waitFor(async () => (await dialog(page)).open, 8000);
  const d = await dialog(page);
  check('en anglais : la fenêtre du retour, dans le panneau, ses deux boutons', d.open && d.title === T.en.title && d.message === T.en.message('Départ A défaut') && d.inPanel && d.buttons.map(b => b.label).join('|') === `${T.en.keepOff}|${T.en.reenable}`, d);
  await shot(page, 'en-sombre-fenetre-retour');
  await clickButton(page, T.en.reenable);
  s = await state(page);
  check('en anglais : « Auto-save turned back on. », bouton bleu', s.checked === 'true' && !s.blackWhite && s.status === T.en.on, s);
  await context.close();
}

check('aucune erreur de page (pageerror) pendant tout le parcours', pageErrors.length === 0, pageErrors);
await t.finish();
