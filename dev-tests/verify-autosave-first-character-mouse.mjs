#!/usr/bin/env node
// Un document NEUF, jamais enregistré, s'enregistre dès le premier caractère tapé (demande d'Antoine du 03/12 : « dès le premier caractère tapé dans un document, tu l'as sauvé » ; js/main-autosave.js:createUnsavedDocument,
// js/main-save.js:saveNewDocumentQuietly). Dans le vrai widget (index.html servi tel quel, faux Grist semé avant l'init), à 700x400, à la VRAIE souris et au VRAI clavier (page.mouse, page.keyboard), ce que le
// script établit :
//  1. « Nouveau » (vrai clic) : le coin d'état dit « Prêt : le document s'enregistre dès le premier caractère. » (calme, pas d'alerte rouge), aucune ligne n'est écrite ;
//  2. UNE lettre tapée au clavier : la ligne existe dans Grist avant le premier passage de 2,5 s (en moins de 1,5 s), sous « Document sans titre », avec la lettre ; le titre, la liste et le coin d'état (« Enregistré à… »)
//     le montrent ; aucune fenêtre ne s'ouvre ; le curseur reste dans le texte, à sa place ;
//  3. la frappe qui continue (à la cadence d'une personne, pendant que la création est en route) va dans la MÊME ligne : une seule ligne en tout, le texte entier dans l'ordre, rien de perdu, rien de doublé ;
//  4. « Nouveau » de nouveau : aucune question « Enregistrer / Abandonner / Annuler » (tout est enregistré) ; une lettre de plus crée « Document sans titre (2) » ;
//  5. un nom validé au crayon avant la frappe est celui de la ligne ; le champ ouvert ne crée rien tant qu'il n'est pas validé ;
//  6. enregistrement automatique COUPÉ : rien n'est créé, l'alerte rouge « Document non enregistré : cliquez sur Enregistrer pour le garder. » reste, et le premier Enregistrer (vrai clic) ouvre la fenêtre du nom ;
//  7. en anglais, thème sombre : mêmes constats, « Untitled document », le coin d'état entier dans le panneau ;
//  8. aucune erreur de page pendant tout le parcours.
// Sur l'ancien code, rien ne s'écrit sans Enregistrer : les constats 2 à 5 échouent.
// Lancé par run-headless.mjs (groupe Node « autosaveFirstCharMouse », cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-autosave-first-character-mouse.mjs
// AUTOSAVE_FIRST_SHOTS=<dossier> : enregistre aussi des captures (à relire à l'œil) ; sans elle, rien n'est écrit.
import { mkdir } from 'node:fs/promises';
import { start, seedModels } from './gfs-page.mjs';

const t = await start({ name: 'verify-autosave-first-character-mouse', port: Number(process.env.AUTOSAVE_FIRST_PORT || 9830) });
const { check } = t;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const TABLE = 'Publipostage_Modeles';
const SHOTS = process.env.AUTOSAVE_FIRST_SHOTS || '';
if (SHOTS) await mkdir(SHOTS, { recursive: true });
const SEED = seedModels();

const T = {
  fr: {
    hint: /^Prêt : le document s’enregistre dès le premier caractère\.$/, saved: /^Enregistré à /, untitled: /^Document sans titre( \(\d+\))?$/, warning: /^Document non enregistré : cliquez sur Enregistrer pour le garder\.$/,
  },
  en: {
    hint: /^Ready: the document saves as soon as you type\.$/, saved: /^Saved at /, untitled: /^Untitled document( \(\d+\))?$/, warning: /^Document not saved: click Save to keep it\.$/,
  },
};

const rows = app => app.evaluate(table => { const m = window.__gristStub.state.rows[table]; return m.id.map((id, i) => ({ id, nom: m.Nom[i], contenu: String(m.Contenu[i] || '') })); }, TABLE);
const state = app => app.evaluate(() => {
  const status = document.getElementById('status-msg');
  const modal = document.getElementById('pp-dialog-modal');
  const editor = document.querySelector('#editor-container .tiptap');
  const sel = window.getSelection();
  const bar = status.getBoundingClientRect();
  return {
    current: Templates.getCurrentId(), status: status.textContent, statusError: status.classList.contains('error-msg'), statusInPanel: bar.right <= window.innerWidth + 0.5 && bar.left >= -0.5,
    title: document.getElementById('template-name').value, listValue: document.getElementById('template-select').value,
    modalOpen: !!modal && getComputedStyle(modal).display !== 'none', text: editor ? editor.textContent : null,
    caretInEditor: !!editor && !!sel.anchorNode && editor.contains(sel.anchorNode), focusInEditor: !!editor && editor.contains(document.activeElement),
  };
});
const waitFor = async (test, ms, each = 40) => {
  const until = Date.now() + ms;
  while (Date.now() < until) { if (await test()) return true; await sleep(each); }
  return false;
};
async function clickNew(page) {
  await page.click('#btn-new');
  await sleep(500);
}
// Le vrai clic dans le premier paragraphe : un clic dans la marge du texte (le bord de .tiptap) ne donne pas le focus à l'éditeur.
async function clickIntoEditor(page, app) {
  const box = await app.evaluate(() => { const r = document.querySelector('#editor-container .tiptap p').getBoundingClientRect(); return { x: r.left + 12, y: r.top + r.height / 2 }; });
  await page.mouse.move(box.x - 6, box.y);
  await page.mouse.click(box.x, box.y);
  await sleep(150);
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------
// 1) Français, clair, enregistrement automatique allumé
{
  const { page, app } = await t.openPage({ hosted: false, seed: SEED, lang: 'fr', colorScheme: 'light' });
  await clickNew(page);
  let s = await state(app);
  const before = (await rows(app)).length;
  check('« Nouveau » : aucun modèle courant, aucune ligne de plus, le coin d’état dit qu’il s’enregistre dès le premier caractère (sans alerte rouge)', s.current == null && T.fr.hint.test(s.status) && !s.statusError && s.statusInPanel, s);
  await shot(page, 'fr-clair-1-nouveau-avant');

  await clickIntoEditor(page, app);
  const startedAt = Date.now();
  await page.keyboard.type('B');
  const created = await waitFor(async () => (await rows(app)).length === before + 1, 4000);
  const elapsed = Date.now() - startedAt;
  s = await state(app);
  const list = await rows(app);
  const row = list[list.length - 1];
  check('UNE lettre tapée : la ligne existe dans Grist avant le premier passage de 2,5 s (moins de 1,5 s)', created && elapsed < 1500, { created, elapsed });
  check('la ligne s’appelle « Document sans titre » et porte la lettre', created && T.fr.untitled.test(row.nom) && /B/.test(row.contenu), row);
  check('le titre, la liste et le coin d’état montrent le document enregistré (« Enregistré à… »), sans alerte', String(s.current) === String(row.id) && s.title === row.nom && s.listValue === String(row.id) && T.fr.saved.test(s.status) && !s.statusError && s.statusInPanel, s);
  check('aucune fenêtre ne s’est ouverte, le curseur est resté dans le texte', !s.modalOpen && s.caretInEditor && s.focusInEditor, s);
  await shot(page, 'fr-clair-2-apres-une-lettre');

  // La frappe continue à la cadence d'une personne, pendant que le passage suivant (2,5 s) tourne : tout va dans la même ligne, dans l'ordre.
  await page.keyboard.type('onjour tout le monde, voici la suite du texte', { delay: 70 });
  await sleep(3600);
  const after = await rows(app);
  const last = after.find(r => String(r.id) === String(row.id));
  s = await state(app);
  check('la suite de la frappe va dans la MÊME ligne : une seule ligne de plus en tout, le texte entier dans l’ordre', after.length === before + 1 && last && /Bonjour tout le monde, voici la suite du texte/.test(last.contenu.replace(/<[^>]+>/g, '')) && s.text === 'Bonjour tout le monde, voici la suite du texte', { rows: after.length - before, content: last && last.contenu, text: s.text });
  check('« Enregistré à… » à la fin, curseur toujours dans le texte', T.fr.saved.test(s.status) && s.caretInEditor && s.focusInEditor && !s.modalOpen, s);

  // « Nouveau » : plus rien ne attend, aucune question ; une lettre crée « (2) ».
  await clickNew(page);
  s = await state(app);
  check('« Nouveau » après tout ça : aucune question « Enregistrer / Abandonner / Annuler » (tout est enregistré), nouveau document propre', !s.modalOpen && s.current == null && s.text === '' && T.fr.hint.test(s.status), s);
  await clickIntoEditor(page, app);
  await page.keyboard.type('Z');
  await waitFor(async () => (await rows(app)).length === before + 2, 4000);
  const second = (await rows(app)).find(r => /Z/.test(r.contenu));
  check('une lettre de plus : « Document sans titre (2) » (le nom n’écrase jamais un autre document)', !!second && T.fr.untitled.test(second.nom) && second.nom !== row.nom && /\(2\)$/.test(second.nom), second);

  // Le crayon : le champ ouvert ne crée rien, validé il donne son nom à la ligne.
  await clickNew(page);
  const beforeName = (await rows(app)).length;
  await page.click('#btn-rename-template');
  await sleep(200);
  await page.keyboard.type('Contrat de prêt', { delay: 40 });
  await sleep(1500);
  s = await state(app);
  const whileOpen = (await rows(app)).length - beforeName;
  check('le champ du nom ouvert, à moitié tapé : rien n’est créé', whileOpen === 0 && s.current == null, { whileOpen, s });
  await page.keyboard.press('Enter');
  const named = await waitFor(async () => (await rows(app)).length === beforeName + 1, 4500);
  const namedRow = (await rows(app)).find(r => r.nom === 'Contrat de prêt');
  check('le nom validé (Entrée) : le document est créé sous ce nom, sans une frappe de plus', named && !!namedRow, { named, rows: (await rows(app)).map(r => r.nom) });
  await shot(page, 'fr-clair-3-nom-au-crayon');
  await page.context().close();
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------
// 2) Enregistrement automatique COUPÉ : rien n'est créé, l'alerte reste, le premier Enregistrer demande le nom
{
  const { page, app } = await t.openPage({ hosted: false, seed: SEED, lang: 'fr', colorScheme: 'light', storage: { pp_autosave_enabled: 'false' } });
  await clickNew(page);
  const before = (await rows(app)).length;
  let s = await state(app);
  check('enregistrement automatique coupé : « Nouveau » garde l’alerte rouge « Document non enregistré : cliquez sur Enregistrer pour le garder. »', T.fr.warning.test(s.status) && s.statusError && s.statusInPanel, s);
  await clickIntoEditor(page, app);
  await page.keyboard.type('brouillon');
  await sleep(3500);
  s = await state(app);
  check('coupé : rien n’est créé après une frappe et un passage, l’alerte reste', (await rows(app)).length === before && s.current == null && T.fr.warning.test(s.status) && s.statusError, s);
  await shot(page, 'fr-clair-4-coupe-alerte');
  await page.click('#btn-save');
  await sleep(500);
  s = await state(app);
  check('coupé : le premier Enregistrer (vrai clic) ouvre la fenêtre du nom', s.modalOpen, s);
  await shot(page, 'fr-clair-5-coupe-fenetre-du-nom');
  await page.keyboard.press('Enter');
  await sleep(900);
  s = await state(app);
  check('Entrée dans la fenêtre : le document est enregistré sous le nom proposé', (await rows(app)).length === before + 1 && s.current != null && T.fr.saved.test(s.status), s);
  await page.context().close();
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------
// 3) Anglais, sombre
{
  const { page, app } = await t.openPage({ hosted: false, seed: SEED, lang: 'en', colorScheme: 'dark' });
  await clickNew(page);
  const before = (await rows(app)).length;
  let s = await state(app);
  check('anglais, sombre : « Ready: the document saves as soon as you type. » dans le panneau', T.en.hint.test(s.status) && !s.statusError && s.statusInPanel, s);
  await shot(page, 'en-sombre-1-nouveau-avant');
  await clickIntoEditor(page, app);
  await page.keyboard.type('H');
  const created = await waitFor(async () => (await rows(app)).length === before + 1, 4000);
  s = await state(app);
  const row = (await rows(app)).find(r => /H/.test(r.contenu));
  check('anglais, sombre : une lettre crée « Untitled document », « Saved at… » dans le panneau', created && !!row && T.en.untitled.test(row.nom) && T.en.saved.test(s.status) && !s.statusError && s.statusInPanel && !s.modalOpen, { row, s });
  await shot(page, 'en-sombre-2-apres-une-lettre');
  await page.context().close();
}

await t.finish();
