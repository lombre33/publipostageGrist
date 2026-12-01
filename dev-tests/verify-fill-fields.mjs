#!/usr/bin/env node
// Les champs à remplir (extension « Champs à remplir » : js/fill-entry.js, extensions/champs-a-remplir/) dans le VRAI widget, à la vraie souris et au vrai clavier, avec le faux Grist de dev-tests/grist-stub.js et le GFS simulé
// de dev-tests/gfs-stub.js (demande du 01/12 : remplir un modèle comme un formulaire, en extension activable dans GFS).
//  SEUL, ou hébergé SANS l'extension : rien ne s'offre - ni champ, ni bande, ni bouton dans la barre d'une bulle - ; le code de l'extension n'est jamais demandé au réseau ; la Lecture écrit la valeur comme avant ;
//   le modèle qui porte des champs se réenregistre à l'identique (attribut `data-fill` gardé tel quel, deux tours de suite).
//  HÉBERGÉ AVEC l'extension : la Lecture montre les champs et la bande « N sur M » ; une colonne à formule est verrouillée avec sa raison ; un clic ouvre la saisie du type de la colonne (texte, nombre, date, choix, plusieurs
//   choix, case à cocher) et la valeur s'écrit dans UNE cellule de la ligne affichée ; une valeur illisible reste ouverte avec sa raison ; une valeur inchangée n'écrit rien ; l'écho de Grist ne redessine pas une ligne identique
//   et ne détruit pas la saisie en cours ; si la valeur a changé dans Grist pendant qu'on écrivait, une ligne le dit ; le bouton « Champ à remplir » de la barre d'une bulle pose et retire la marque (Annuler la rend) et se grise,
//   avec sa raison, pour une colonne à formule ; l'événement `extensions` de GFS fait apparaître et disparaître les champs sans recharger ; un document en lecture seule les verrouille ; la saisie tient dans un panneau de 700 x 400.
//   La mise en page de la Lecture, tous les champs remplis, est celle de la Lecture sans l'extension (la même hauteur, le même texte).
// Lancé par run-headless.mjs (groupe Node "fillFields", cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-fill-fields.mjs
// FILL_FIELDS_SHOTS=<dossier> : enregistre aussi des captures (à relire à l'œil) ; sans elle, rien n'est écrit.
import { mkdirSync } from 'node:fs';
import { createKit, sleep } from './real-widget-kit.mjs';

const PORT = Number(process.env.FILL_FIELDS_PORT || 8943);
const SHOTS = process.env.FILL_FIELDS_SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const T = 'Fiche';
const EXT = 'champs-a-remplir';

const results = [];
const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); console.log((ok ? '  ok  ' : '  ÉCHEC  ') + name + (ok || !detail ? '' : ' — ' + detail)); };

const kit = await createKit({ port: PORT, viewW: 1000, viewH: 800 });
const browser = await kit.launch();

const badge = (column, fill) => `<span class="var-badge" data-table="${T}" data-column="${column}" data-key="${T}.${column}"${fill ? ` data-fill='${JSON.stringify(fill)}'` : ''}></span>`;
const DOC = '<h1>Fiche d’arrivée</h1>'
  + `<p>Nom : <strong>${badge('Nom', {})}</strong></p>`
  + `<p>Bureau : ${badge('Bureau', { hint: 'ex. 3e étage' })}</p>`
  + `<p>Places : ${badge('Places', {})}</p>`
  + `<p>Arrivée : ${badge('Arrivee', {})}</p>`
  + `<p>Télétravail : ${badge('Mode', {})}</p>`
  + `<p>Matériel : ${badge('Materiel', {})}</p>`
  + `<p>${badge('Charte', {})} Charte lue.</p>`
  + `<p>Calculé : ${badge('Calcul', {})}</p>`
  + `<p>Sans champ : ${badge('Nom')} / ${badge('Calcul')}</p>`;
const PAGE = { orientation: 'portrait', format: 'A4', top: 20, right: 20, bottom: 20, left: 20 };

// La table du document dans le faux Grist (une ligne vide à remplir, une ligne d'un autre), puis le document posé dans l'éditeur et la Lecture ouverte sur la ligne 1.
async function seed(page, rows) {
  await page.evaluate(async ({ T, rows }) => {
    const stub = window.__gristStub;
    stub.setVariables(T, { Nom: 'Text', Bureau: 'Text', Places: 'Int', Arrivee: 'Date', Mode: 'Choice', Materiel: 'ChoiceList', Charte: 'Bool', Calcul: 'Text' },
      { Mode: ['Aucun', '1 jour', '2 jours'], Materiel: ['Portable', 'Écran', 'Casque'] });
    stub.setFormulaColumn(T, 'Calcul', '$Nom.upper()');
    stub.setRows(T, rows);
    await GristAPI.refreshSchema();
  }, { T, rows });
}
const ROWS = [
  { id: 1, Nom: 'Martin', Bureau: '', Places: null, Arrivee: null, Mode: '', Materiel: ['L'], Charte: false, Calcul: 'MARTIN' },
  { id: 2, Nom: 'Durand', Bureau: '12', Places: 2, Arrivee: null, Mode: '', Materiel: ['L'], Charte: false, Calcul: 'DURAND' },
];
async function openLecture(page) {
  await kit.setDocument(page, { html: DOC, page: PAGE });
  await kit.fire(page, T, 1);
  await kit.click(page, '#btn-mode-read', 1500);
  await page.mouse.move(5, 5);
  await sleep(600);
}
// Ce que fait « une autre personne » : une écriture dans le faux Grist, dont Grist renvoie la ligne au widget (onRecord). Son écriture ne compte pas parmi celles du widget : le journal est vidé juste après.
async function otherWrites(page, rowId, values) {
  await page.evaluate(async ({ T, rowId, values }) => { await window.__gristStub.applyUserActions([['UpdateRecord', T, rowId, values]]); window.__gristStub.clearActionLog(); }, { T, rowId, values });
  await kit.fire(page, T, rowId);
}
const actions = (page) => page.evaluate(() => window.__gristStub.getActionLog().filter(a => a[0] === 'UpdateRecord' && a[1] === 'Fiche').map(a => ({ row: a[2], values: a[3] })));
const field = (page, column) => page.evaluate((c) => { const s = document.querySelector(`#reader-container .pp-fill[data-pp-fill-column="${c}"]`); return s ? { text: s.textContent, cls: s.className, title: s.title, hint: s.getAttribute('data-fill-hint'), hintContent: getComputedStyle(s, '::before').content } : null; }, column);
const fieldCount = (page) => page.evaluate(() => document.querySelectorAll('#reader-container .pp-fill').length);
const popup = (page) => page.evaluate(() => { const p = document.querySelector('.pp-fill-pop'); if (!p) return null; const r = p.getBoundingClientRect(); return { rect: { l: r.left, t: r.top, r: r.right, b: r.bottom }, text: p.textContent, focus: document.activeElement && p.contains(document.activeElement) }; });
const barText = (page) => page.evaluate(() => { const b = document.querySelector('#reader-container .pp-fill-bar'); return b ? b.textContent : null; });
const clickField = (page, column) => kit.click(page, `#reader-container .pp-fill[data-pp-fill-column="${column}"]`, 350);
const extensionRequests = (list) => list.filter(url => /\/extensions\/champs-a-remplir\//.test(url));
async function selectBadge(page, column, nth) {
  const pos = await page.evaluate(({ column, nth }) => { const list = [...document.querySelectorAll('.tiptap .var-badge')].filter(x => x.getAttribute('data-column') === column); return EditorCore.getEditor().view.posAtDOM(list[nth || 0], 0); }, { column, nth });
  for (let i = 0; i < 10; i++) {
    await page.evaluate((p) => { document.querySelector('.tiptap').focus(); EditorCore.getEditor().commands.setNodeSelection(p); }, pos);
    await sleep(250);
    if (await page.evaluate(() => !!document.querySelector('.v2-varfmt-toolbar.visible button[data-action="var-fill"]'))) break;
  }
  return pos;
}
const fillButton = (page) => page.evaluate(() => { const b = document.querySelector('.v2-varfmt-toolbar.visible button[data-action="var-fill"]'); return b ? { hidden: b.hidden || getComputedStyle(b).display === 'none', disabled: b.disabled || b.getAttribute('aria-disabled') === 'true', active: b.classList.contains('is-active') || b.getAttribute('aria-pressed') === 'true', title: b.title } : null; });

// ---------- SEUL : rien ne s'offre ----------
console.log('Le widget seul (adresse sans gfs=) :');
{
  const session = await kit.openBlankSession(browser);
  const { page } = session;
  const requested = [];
  page.on('request', request => requested.push(request.url()));
  await seed(page, ROWS);
  await openLecture(page);
  check('seul : la Lecture ne montre aucun champ', (await fieldCount(page)) === 0);
  check('seul : ni bande « N sur M »', (await barText(page)) === null);
  check('seul : la valeur s’écrit comme avant', await page.evaluate(() => document.querySelector('#reader-container').textContent.indexOf('Martin') !== -1 && document.querySelector('#reader-container').textContent.indexOf('MARTIN') !== -1));
  check('seul : le code de l’extension n’est ni chargé ni demandé', !(await page.evaluate((id) => Extensions.isLoaded(id) || Extensions.isActive(id), EXT)) && extensionRequests(requested).length === 0, extensionRequests(requested).join(' '));
  await kit.click(page, '#btn-mode-edit', 900);
  const first = await page.evaluate(() => Editor.getHTML());
  const marks = (first.match(/data-fill=/g) || []).length;
  check('seul : le modèle garde ses ' + 8 + ' champs marqués (data-fill) à l’identique', marks === 8, 'marques : ' + marks);
  await page.evaluate((html) => Editor.setHTML(html), first);
  await sleep(300);
  check('seul : deux tours de réenregistrement donnent le même HTML', (await page.evaluate(() => Editor.getHTML())) === first);
  await selectBadge(page, 'Nom', 0);
  const button = await fillButton(page);
  check('seul : le bouton « Champ à remplir » n’est pas dans la barre d’une bulle (on ne peut pas créer de champ)', button && button.hidden === true, JSON.stringify(button));
  check('seul : aucune erreur de page', session.problems.length === 0, session.problems.join(' | '));
  await session.context.close();
}

// ---------- HÉBERGÉ, extension non activée ----------
console.log('Hébergé par GFS, extension non activée :');
{
  const session = await kit.openBlankSession(browser, { hosted: true });
  const { page } = session;
  const requested = [];
  page.on('request', request => requested.push(request.url()));
  await seed(page, ROWS);
  await openLecture(page);
  check('non activée : aucun champ ni bande dans la Lecture', (await fieldCount(page)) === 0 && (await barText(page)) === null);
  check('non activée : rien n’est demandé au réseau', extensionRequests(requested).length === 0);
  await session.context.close();
}

// ---------- HÉBERGÉ, extension activée ----------
console.log('Hébergé par GFS, extension activée :');
const session = await kit.openBlankSession(browser, { hosted: true, extensions: [EXT] });
const { page } = session;
const requested = [];
page.on('request', request => requested.push(request.url()));
await seed(page, ROWS);
await openLecture(page);
if (SHOTS) await page.screenshot({ path: SHOTS + '/01-lecture-champs.png' });

check('la Lecture montre les 8 champs (celui de la colonne à formule compris)', (await fieldCount(page)) === 8, 'champs : ' + (await fieldCount(page)));
check('l’extension s’est chargée à la demande (fill-field.js, fill-window.js, fill.css)', ['fill-field.js', 'fill-window.js', 'fill.css'].every(file => requested.some(url => url.indexOf('/extensions/champs-a-remplir/' + file) !== -1)), requested.filter(u => /champs-a-remplir/.test(u)).join(' '));
check('la bande dit « 1 sur 7 » : le nom est rempli, la colonne à formule ne compte pas (rien à y remplir)', /1 sur 7/.test(await barText(page) || ''), String(await barText(page)));
const locked = await field(page, 'Calcul');
check('la colonne à formule est verrouillée, avec sa raison', locked && /pp-fill-locked/.test(locked.cls) && /formule/.test(locked.title), JSON.stringify(locked));
const empty = await field(page, 'Bureau');
check('un champ vide montre son texte d’aide', empty && /pp-fill-empty/.test(empty.cls) && /ex\. 3e étage/.test(empty.hintContent), JSON.stringify(empty));
// Le libellé collé au champ vide (la Lecture ne garde pas l'espace avant une valeur vide) garde ses deux-points visibles : le champ n'a ni halo extérieur qui les couvre, ni bord qui touche le texte.
const gap = await page.evaluate(() => {
  const span = document.querySelector('#reader-container .pp-fill[data-pp-fill-column="Bureau"]');
  const label = span.previousSibling && span.previousSibling.textContent ? span.previousSibling : (span.parentElement.firstChild);
  const range = document.createRange();
  range.selectNodeContents(label);
  const text = range.getBoundingClientRect();
  const box = span.getBoundingClientRect();
  const shadow = getComputedStyle(span).boxShadow;
  return { gap: Math.round((box.left - text.right) * 10) / 10, outerShadow: shadow !== 'none' && shadow.indexOf('inset') === -1, labelText: label.textContent };
});
check('un libellé collé à un champ vide garde ses deux-points visibles : au moins 2 px entre eux, aucun halo extérieur', gap.gap >= 2 && !gap.outerShadow && /:/.test(gap.labelText), JSON.stringify(gap));
// Le champ est posé sur la page, blanche dans les deux thèmes : le texte d'aide tient 4,5:1 sur le fond du champ, en clair comme en sombre (le fond ne prend pas le bleu sombre de l'interface).
const contrastIn = (theme) => page.evaluate((theme) => {
  document.documentElement.setAttribute('data-theme', theme);
  const parse = (css) => (css.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const span = document.querySelector('#reader-container .pp-fill.pp-fill-empty');
  const text = lum(parse(getComputedStyle(span, '::before').color));
  const back = lum(parse(getComputedStyle(span).backgroundColor));
  const ratio = (Math.max(text, back) + 0.05) / (Math.min(text, back) + 0.05);
  document.documentElement.removeAttribute('data-theme');
  return Math.round(ratio * 100) / 100;
}, theme);
const contrastLight = await contrastIn('light');
const contrastDark = await contrastIn('dark');
check('le texte d\'aide d\'un champ vide tient 4,5:1 sur son fond, en clair et en sombre', contrastLight >= 4.5 && contrastDark >= 4.5, 'clair ' + contrastLight + ' sombre ' + contrastDark);
const emptyDefault = await field(page, 'Places');
check('sans texte d’aide, le champ vide dit « À remplir »', emptyDefault && /À remplir/.test(emptyDefault.hintContent), JSON.stringify(emptyDefault));

// Texte : un clic, la saisie au clavier, Entrée.
await clickField(page, 'Bureau');
let pop = await popup(page);
check('un clic sur un champ ouvre la saisie, le focus dedans, sous le champ', pop && pop.focus && pop.rect.t > 0, JSON.stringify(pop));
await page.keyboard.type('312, 3e étage');
await page.keyboard.press('Enter');
await sleep(400);
let writes = await actions(page);
check('Entrée écrit UNE cellule : UpdateRecord de Bureau sur la ligne affichée', writes.length === 1 && writes[0].row === 1 && JSON.stringify(writes[0].values) === JSON.stringify({ Bureau: '312, 3e étage' }), JSON.stringify(writes));
check('la saisie se ferme', (await popup(page)) === null);
check('la bande dit « Enregistré à… »', /Enregistré à \d/.test(await barText(page) || ''), String(await barText(page)));
await kit.fire(page, T, 1);
check('l’écho de Grist redessine la Lecture avec la valeur (« 2 sur 7 »)', (await field(page, 'Bureau')).text === '312, 3e étage' && /2 sur 7/.test(await barText(page) || ''), String(await barText(page)));

// Une valeur inchangée n'écrit rien.
await page.evaluate(() => window.__gristStub.clearActionLog());
await clickField(page, 'Nom');
await page.keyboard.press('Enter');
await sleep(300);
check('valider une valeur inchangée n’écrit rien', (await actions(page)).length === 0 && (await popup(page)) === null);

// Nombre : une valeur illisible reste ouverte, puis un nombre entier.
await clickField(page, 'Places');
await page.keyboard.type('abc');
await page.keyboard.press('Enter');
await sleep(250);
pop = await popup(page);
check('un nombre illisible laisse la saisie ouverte avec sa raison, sans rien écrire', pop && /nombre/i.test(pop.text) && (await actions(page)).length === 0, JSON.stringify(pop));
await page.keyboard.press('Control+A');
await page.keyboard.type('12,5');
await page.keyboard.press('Enter');
await sleep(250);
pop = await popup(page);
check('un décimal dans une colonne entière est refusé', pop && /entier/i.test(pop.text) && (await actions(page)).length === 0, JSON.stringify(pop));
await page.keyboard.press('Control+A');
await page.keyboard.type('12');
await page.keyboard.press('Enter');
await sleep(300);
writes = await actions(page);
check('un entier s’écrit en nombre', writes.length === 1 && writes[0].values.Places === 12, JSON.stringify(writes));

// Date : le calendrier du navigateur (un <input type="date">), saisie au clavier.
await clickField(page, 'Arrivee');
await page.fill('.pp-fill-pop input[type="date"]', '2026-12-14');
await page.keyboard.press('Enter');
await sleep(300);
writes = await actions(page);
check('une date s’écrit en secondes, à minuit UTC', writes.length === 2 && writes[1].values.Arrivee === Date.UTC(2026, 11, 14) / 1000, JSON.stringify(writes));

// Choix : un clic sur la valeur la valide.
await clickField(page, 'Mode');
await kit.click(page, '.pp-fill-pop .pp-fill-option[role="option"]:nth-of-type(4)', 350);
writes = await actions(page);
check('un choix s’écrit au clic', writes.length === 3 && writes[2].values.Mode === '2 jours', JSON.stringify(writes));

// Plusieurs choix : cocher, puis valider.
await clickField(page, 'Materiel');
const boxes = await page.evaluate(() => [...document.querySelectorAll('.pp-fill-pop input[type="checkbox"]')].map(b => b.value));
check('la saisie de plusieurs choix propose ceux de la colonne', JSON.stringify(boxes) === JSON.stringify(['Portable', 'Écran', 'Casque']), JSON.stringify(boxes));
await kit.click(page, '.pp-fill-pop label.pp-fill-option:nth-of-type(1)', 150);
await kit.click(page, '.pp-fill-pop label.pp-fill-option:nth-of-type(3)', 150);
await kit.click(page, '.pp-fill-pop .pp-fill-primary', 350);
writes = await actions(page);
check('plusieurs choix s’écrivent en liste Grist (["L", …])', writes.length === 4 && JSON.stringify(writes[3].values.Materiel) === JSON.stringify(['L', 'Portable', 'Casque']), JSON.stringify(writes));

// Case à cocher : un clic.
await clickField(page, 'Charte');
await sleep(300);
writes = await actions(page);
check('une case à cocher s’écrit au clic, sans saisie', writes.length === 5 && writes[4].values.Charte === true && (await popup(page)) === null, JSON.stringify(writes));
// La ligne revient de Grist avec toutes ces valeurs.
await kit.fire(page, T, 1);
check('la Lecture montre ce qui a été écrit (bande « 7 sur 7 »)', /7 sur 7/.test(await barText(page) || ''), String(await barText(page)));
check('la liste de plusieurs choix s’affiche', /Portable.*Casque/.test((await field(page, 'Materiel')).text), JSON.stringify(await field(page, 'Materiel')));

// L'écho d'une ligne identique ne redessine rien ; une ligne qui change, si.
await page.evaluate(() => { window.__sheetBefore = document.querySelector('#reader-container .reader-content'); });
await kit.fire(page, T, 1);
check('une ligne identique à celle montrée ne redessine pas la Lecture', await page.evaluate(() => window.__sheetBefore === document.querySelector('#reader-container .reader-content')));
await otherWrites(page, 1, { Places: 13 });
check('une ligne qui change la redessine', await page.evaluate(() => window.__sheetBefore !== document.querySelector('#reader-container .reader-content')) && (await field(page, 'Places')).text.indexOf('13') !== -1);

// La saisie en cours survit à l'écho d'une autre colonne ; la valeur d'une même colonne qui change est signalée.
await page.evaluate(() => window.__gristStub.clearActionLog());
await clickField(page, 'Nom');
await page.keyboard.press('Control+A');
await page.keyboard.type('Dupont');
await otherWrites(page, 1, { Bureau: 'Salle 4' });
pop = await popup(page);
const typed = await page.evaluate(() => (document.querySelector('.pp-fill-pop input') || {}).value);
check('l’écho d’une autre colonne ne détruit ni ne remplace la saisie en cours', pop && typed === 'Dupont' && !/changé/.test(pop.text), JSON.stringify({ pop, typed }));
await otherWrites(page, 1, { Nom: 'Durand' });
pop = await popup(page);
const typed2 = await page.evaluate(() => (document.querySelector('.pp-fill-pop input') || {}).value);
check('la valeur changée dans Grist pendant la saisie est signalée, la saisie gardée', pop && /a changé dans Grist/.test(pop.text) && /Durand/.test(pop.text) && typed2 === 'Dupont', JSON.stringify({ pop, typed2 }));
if (SHOTS) await page.screenshot({ path: SHOTS + '/02-valeur-changee.png' });
await kit.click(page, '.pp-fill-pop .pp-fill-note button', 250);
const kept = await page.evaluate(() => (document.querySelector('.pp-fill-pop input') || {}).value);
check('« Garder celle de Grist » reprend la valeur de Grist dans la saisie', kept === 'Durand' && !/a changé dans Grist/.test((await popup(page)).text), kept);
await page.keyboard.press('Escape');
await sleep(250);
check('Échap ferme la saisie sans rien écrire', (await popup(page)) === null && (await actions(page)).length === 0);
// La dernière écriture gagne.
await clickField(page, 'Nom');
await page.keyboard.press('Control+A');
await page.keyboard.type('Dupont');
await otherWrites(page, 1, { Nom: 'Durand 2' });
await page.keyboard.press('Enter');
await sleep(300);
writes = await actions(page);
check('valider par-dessus une valeur changée écrit la saisie : la dernière écriture gagne', writes.length === 1 && writes[0].values.Nom === 'Dupont', JSON.stringify(writes));
await kit.fire(page, T, 1);

// Un refus de Grist (règles d'accès) : la bande le dit, la Lecture garde l'ancienne valeur, rien ne se passe pour les autres champs.
{
  const before = session.problems.length;
  await page.evaluate((T) => window.__gristStub.denyTable(T, true), T);
  await page.evaluate(() => window.__gristStub.clearActionLog());
  const shownBefore = (await field(page, 'Bureau')).text;
  await clickField(page, 'Bureau');
  await page.keyboard.press('Control+A');
  await page.keyboard.type('Refusé');
  await page.keyboard.press('Enter');
  await sleep(2200);
  const refused = session.problems.splice(before);
  const unexpected = refused.filter(message => !/\[FillField\] écriture refusée/.test(message));
  session.problems.push(...unexpected);
  check('un refus de Grist est dit dans la bande (« Non enregistré ») et la Lecture garde l\'ancienne valeur', /Non enregistré/.test(await barText(page) || '') && (await field(page, 'Bureau')).text === shownBefore && (await actions(page)).length === 0, JSON.stringify({ bar: await barText(page), now: (await field(page, 'Bureau')).text, shownBefore }));
  check('le refus n\'écrit qu\'un seul message dans la console, le sien', refused.length === 1 && unexpected.length === 0, refused.join(' | '));
  await page.evaluate((T) => window.__gristStub.denyTable(T, false), T);
  await kit.fire(page, T, 1);
}

// Changer de ligne ferme la saisie ouverte.
await clickField(page, 'Bureau');
await kit.fire(page, T, 2);
check('changer de ligne ferme la saisie : elle ne s’écrirait pas dans l’autre ligne', (await popup(page)) === null);
await kit.fire(page, T, 1);

// La mise en page : tous les champs remplis, la Lecture est celle de la Lecture sans l'extension.
await otherWrites(page, 1, { Nom: 'Martin', Bureau: 'Salle 4', Places: 13 });
const withFields = await page.evaluate(() => { const c = document.querySelector('#reader-container .reader-content'); return { h: Math.round(c.getBoundingClientRect().height * 10) / 10, text: c.innerText.replace(/\s+/g, ' ').trim() }; });
await page.evaluate(() => window.__gfsStub.setExtensions([]));
await sleep(900);
const without = await page.evaluate(() => { const c = document.querySelector('#reader-container .reader-content'); return { h: Math.round(c.getBoundingClientRect().height * 10) / 10, text: c.innerText.replace(/\s+/g, ' ').trim(), fields: document.querySelectorAll('#reader-container .pp-fill').length, bar: !!document.querySelector('.pp-fill-bar') }; });
check('l’événement `extensions` qui retire l’extension fait disparaître champs et bande sans recharger', without.fields === 0 && !without.bar);
check('Lecture = Lecture sans l’extension quand tous les champs sont remplis : même hauteur, même texte', withFields.h === without.h && withFields.text === without.text, JSON.stringify({ withFields, without }));
await page.evaluate(() => window.__gfsStub.setExtensions(['champs-a-remplir']));
await sleep(900);
check('l’extension réactivée fait revenir les champs', (await fieldCount(page)) === 8);

// Un document ouvert en lecture seule verrouille les champs.
const viewerRows = ROWS.map(row => (row.id === 1 ? Object.assign({}, row, { Nom: 'Martin', Bureau: '', Places: 13 }) : row));
await page.evaluate(({ T, rows }) => { window.__gristStub.setViewer(true); window.__gristStub.setRows(T, rows); }, { T, rows: viewerRows });
await kit.fire(page, T, 1);
const viewer = await field(page, 'Bureau');
check('document en lecture seule : les champs sont verrouillés, avec leur raison ; vide, un champ verrouillé n\'a pas de texte d\'aide', viewer && /pp-fill-locked/.test(viewer.cls) && !/pp-fill-empty/.test(viewer.cls) && /lecture seule/.test(viewer.title), JSON.stringify(viewer));
check('document en lecture seule : rien à remplir, la bande n\'est pas montrée', await page.evaluate(() => { const strip = document.querySelector('#reader-container .pp-fill-bar'); return !!strip && (strip.hidden || getComputedStyle(strip).display === 'none'); }));
await page.mouse.click(5, 5);
await clickField(page, 'Nom');
check('document en lecture seule : un clic sur un champ n’ouvre pas de saisie', (await popup(page)) === null);
await page.evaluate(({ T, rows }) => { window.__gristStub.setViewer(false); window.__gristStub.setRows(T, rows); }, { T, rows: viewerRows });
await otherWrites(page, 1, { Bureau: 'Salle 4' });

// La barre d'une bulle : poser, défaire, rendre.
console.log('La barre d’une bulle :');
await kit.click(page, '#btn-mode-edit', 900);
await selectBadge(page, 'Nom', 1);
let button = await fillButton(page);
check('une bulle ordinaire : le bouton est là, éteint, actif', button && !button.hidden && !button.disabled && !button.active, JSON.stringify(button));
await selectBadge(page, 'Calcul', 1);
button = await fillButton(page);
check('une colonne à formule : le bouton est grisé, avec sa raison', button && !button.hidden && button.disabled && /formule/.test(button.title), JSON.stringify(button));
await selectBadge(page, 'Nom', 1);
await kit.click(page, '.v2-varfmt-toolbar.visible button[data-action="var-fill"]', 500);
const windowOpen = await page.evaluate(() => { const m = document.getElementById('fill-window-modal'); return !!m && getComputedStyle(m).display !== 'none'; });
check('le bouton ouvre la fenêtre « Champ à remplir »', windowOpen);
const buttonLook = await page.evaluate(() => {
  const ok = document.querySelector('#fill-window-modal .var-modal-primary');
  const probe = document.createElement('div');
  probe.style.background = 'var(--accent-solid)';
  document.body.appendChild(probe);
  const expected = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return { actual: getComputedStyle(ok).backgroundColor, expected, styledRow: !!ok.closest('.var-modal-actions') };
});
check('la fenêtre a les boutons des autres fenêtres : « Enregistrer » plein, à la couleur des boutons pleins', buttonLook.styledRow && buttonLook.actual === buttonLook.expected, JSON.stringify(buttonLook));
if (SHOTS) await page.screenshot({ path: SHOTS + '/03-fenetre.png' });
await page.evaluate(() => { document.querySelector('#fill-window-modal input[type="checkbox"]').click(); });
await page.fill('#fill-window-hint', 'ex. Dupont');
await kit.click(page, '#fill-window-modal .var-modal-primary', 500);
const htmlAfter = await page.evaluate(() => Editor.getHTML());
const plain = [...htmlAfter.matchAll(/<span[^>]*class="var-badge"[^>]*data-column="Nom"[^>]*>/g)].map(m => m[0]);
check('« Enregistrer » pose la marque avec son texte d’aide sur cette seule bulle', plain.length === 2 && plain.filter(tag => /data-fill=/.test(tag)).length === 2 && /ex\. Dupont/.test(plain[1]) && !/ex\. Dupont/.test(plain[0]), plain.join(' // '));
await page.evaluate(() => { document.querySelector('.tiptap').focus(); });
await page.keyboard.press('Control+Z');
await sleep(400);
const undone = await page.evaluate(() => Editor.getHTML());
check('Annuler (Ctrl+Z) retire la marque posée', ([...undone.matchAll(/<span[^>]*class="var-badge"[^>]*data-column="Nom"[^>]*>/g)].map(m => m[0])[1] || '').indexOf('data-fill=') === -1);
check('aucune erreur de page', session.problems.length === 0, session.problems.join(' | '));

// Une saisie dans un panneau de 700 x 400.
console.log('Un panneau de 700 x 400 :');
await page.setViewportSize({ width: 700, height: 400 });
await sleep(500);
await kit.click(page, '#btn-mode-read', 1200);
await page.mouse.move(5, 5);
await clickField(page, 'Bureau');
pop = await popup(page);
check('700 x 400 : la saisie tient dans le panneau', pop && pop.rect.l >= 0 && pop.rect.t >= 0 && pop.rect.r <= 700 && pop.rect.b <= 400, JSON.stringify(pop));
if (SHOTS) await page.screenshot({ path: SHOTS + '/04-700x400.png' });
await page.keyboard.press('Escape');

await session.context.close();
await browser.close();
kit.close();
const failed = results.filter(r => !r.ok);
console.log('\n' + (results.length - failed.length) + ' / ' + results.length + ' contrôles passent' + (failed.length ? ' ; ÉCHECS : ' + failed.map(r => r.name).join(' | ') : '.'));
process.exit(failed.length ? 1 : 0);
