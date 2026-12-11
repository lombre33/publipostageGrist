#!/usr/bin/env node
// « Jamais d'impasse » vers GFS : les trois boutons de la consigne 129 (règle 17 du guide des apps de GFS : une phrase de l'app qui renvoie la personne chez GFS a son bouton ; js/gfs-gestures.js, js/gfs-link.js
// `openSettings` / `openApp` / `showFile`, kit 0.49.0), à la vraie souris, à la taille du panneau Grist (700x400), dans le GFS simulé (dev-tests/gfs-stub.js : `fenetreReglages`, `ouvrirApp`, `montrer`, qui tiennent le
// contrat 5.4 points 23, 25 et 26). Ce script lit ce que la personne voit ET ce que GFS reçoit.
//  1) RÉGLAGES, « Langue » (français, clair) : sous la phrase « la langue se choisit dans GFS », « Ouvrir les réglages de GFS » envoie `reglages { section: 'langue' }`, une fois ; pendant que la fenêtre de GFS est
//     ouverte les deux boutons sont occupés (un second clic n'envoie rien, GFS n'en tient qu'une à la fois) ; la fenêtre fermée ils se rendent ; un GFS d'avant (`GFS_INCONNU`), une autre fenêtre ouverte (`GFS_REFUSE`),
//     un refus (`GFS_ECHEC`) disent leur phrase à côté du bouton, qui reste actif ; l'app remplacée (`GFS_INACTIF`) ne dit rien ;
//  2) RÉGLAGES, « Thème » (anglais, sombre) : sous une ambiance de GFS, la phrase des couleurs a son bouton (`reglages { section: 'theme' }`), et la ligne de « Langue » dit « Open the GFS settings » ; sans langue ni
//     ambiance chez GFS, et seule, aucune des deux lignes n'est là (il n'y a pas de phrase qui renvoie à GFS) ;
//  3) LE BANDEAU « MONTRER DANS LA LISTE » (français, clair) : un document enregistré mais pas rangé dans le dossier de GFS (écriture refusée) dit la phrase au coin d'état ET au bandeau, avec « Montrer dans la liste » et
//     « Fermer » ; le bouton envoie `montrer { app: 'publipostage', fichier: { id, type } }` (l'identifiant en texte, le type du document) ; montré, le bandeau s'en va ; un fichier qui n'est plus dans la liste
//     (`GFS_INTROUVABLE`) le retire sans phrase de l'app (GFS la dit lui-même) ; un refus (`GFS_ECHEC`) le garde avec sa phrase ; un GFS d'avant (`GFS_INCONNU`) aussi ; « Fermer » et un autre document à l'écran le retirent ;
//  4) LE MÊME BANDEAU, seule (anglais, sombre) : le bouton est grisé (`aria-disabled`, opacité) avec sa raison au survol, son clic la dit au coin d'état, aucun appel à GFS ;
//  5) LA FENÊTRE « LES TABLES DE CE MODÈLE MANQUENT » (un agenda de Calendrier+ sans ses tables) : « Ouvrir Calendrier+ » envoie `ouvrirApp { app: 'calendrier' }` ; la personne qui annule (`{ ouvert: false }`) n'entend rien ;
//     une app non installée (`GFS_ANNULE`), inconnue de GFS (`GFS_INTROUVABLE`), sans l'accès complet (`GFS_ACCES`), un GFS d'avant (`GFS_INCONNU`) disent leur phrase au coin d'état ; seule, le bouton est grisé avec sa raison,
//     son clic ne ferme pas la fenêtre ;
//  6) français clair et anglais sombre : tout tient dans 700 px, le texte se lit (4,5:1 au moins), aucune boîte native.
// Lancé par run-headless.mjs (groupe Node "gfsGestures", cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-gfs-gestures.mjs
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { start, seedModels, ROOT } from './gfs-page.mjs';

const t = await start({ name: 'verify-gfs-gestures', port: Number(process.env.GFS_GESTURES_PORT || 9114) });
const { check } = t;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const SHOTS = process.env.PP_SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, name + '.png') }); };

const POP = JSON.parse(readFileSync(join(ROOT, 'dev-tests', 'fixtures', 'ambiances-gfs.json'), 'utf8')).pop;
const CATALOGUE = JSON.parse(readFileSync(join(ROOT, 'modeles', 'modeles.json'), 'utf8'));
// Un agenda de Calendrier+ : un modèle venu SANS ses tables (`tables: false` au catalogue alors que son pack en nomme).
const AGENDA = CATALOGUE.find(entry => entry.tables === false && /^agenda-/.test(entry.id));
const PREFS = 'Publipostage_PreferencesModeles';

const PHRASE = {
  fr: {
    open: 'Ouvrir les réglages de GFS', show: 'Montrer dans la liste', close: 'Fermer',
    notSaved: 'Le document est enregistré, mais pas rangé dans le dossier choisi : il est à la racine. Déplace-le depuis la liste.',
    alone: 'Ce bouton ne marche que dans Grist Factory Suite : l’app y est hébergée.',
    busy: 'Une autre fenêtre de GFS est déjà ouverte : fermez-la, puis recommencez.',
    access: 'Ce geste demande l’accès complet au document, que GFS n’a pas.',
    failed: 'GFS n’a pas pu faire ce geste.',
    missing: 'GFS ne connaît pas Calendrier+.',
    notInstalled: 'Calendrier+ n’est pas installée : rien ne s’est ouvert.',
    unknownSettings: 'Cette version de GFS n’ouvre pas encore ses réglages d’ici : ouvrez-les depuis le bouton Réglages de son explorateur.',
    unknownFile: 'Cette version de GFS ne montre pas encore un document dans sa liste d’ici : cherchez-le dans son explorateur.',
    unknownApp: 'Cette version de GFS n’ouvre pas encore une autre app d’ici : ouvrez-la depuis son explorateur.',
    absentTitle: 'Les tables de ce modèle manquent', openApp: 'Ouvrir Calendrier+',
  },
  en: {
    open: 'Open the GFS settings', show: 'Show in the list', close: 'Close',
    notSaved: 'The document is saved, but not filed in the chosen folder: it is at the root. Move it from the list.',
    alone: 'This button only works inside Grist Factory Suite, where the app is hosted.',
    busy: 'Another GFS window is already open: close it, then try again.',
    access: 'This needs full access to the document, which GFS does not have.',
    failed: 'GFS could not do this.',
    missing: 'GFS does not know Calendar+.',
    notInstalled: 'Calendar+ is not installed: nothing was opened.',
    unknownSettings: 'This version of GFS cannot open its settings from here yet: open them from the Settings button of its explorer.',
    unknownFile: 'This version of GFS cannot show a document in its list from here yet: look for it in its explorer.',
    unknownApp: 'This version of GFS cannot open another app from here yet: open it from its explorer.',
    absentTitle: 'This template’s tables are missing', openApp: 'Open Calendar+',
  },
};

const NEW = (type, extra) => Object.assign({ fichier: null, type, dossier: '', raison: 'nouveau' }, extra || {});
const MODEL = id => ({ fichier: null, type: 'document', dossier: '', raison: 'modele', modele: { id } });
const TRACK = `window.__started = false;
  document.addEventListener('DOMContentLoaded', () => {
    const ready = FirstContact.ready.bind(FirstContact);
    FirstContact.ready = (...args) => { window.__started = true; return ready(...args); };
  });`;
const started = page => page.waitForFunction(() => window.__started === true, null, { timeout: 90000 });
const openHosted = async (stub, extra = {}) => {
  const o = await t.openPage(Object.assign({ hosted: true, stub, seed: seedModels(), init: TRACK }, extra));
  await started(o.page);
  return o;
};
const ask = (page, args, ms = 30000) => page.evaluate(({ args, ms }) => Promise.race([window.__gfsStub.call('ouvrir', args), new Promise(r => setTimeout(() => r({ type: 'sans-reponse' }), ms))]), { args, ms });

const center = (page, selector) => page.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, selector);
// Un clic de vraie souris sur un contrôle : amené à l'écran d'abord (le corps de Réglages défile), la souris vient de côté.
async function press(page, selector) {
  await page.evaluate((sel) => { const el = document.querySelector(sel); if (el) el.scrollIntoView({ block: 'nearest' }); }, selector);
  await sleep(120);
  const b = await center(page, selector);
  await page.mouse.move(b.x - 30, b.y, { steps: 2 });
  await page.mouse.move(b.x, b.y, { steps: 3 });
  await page.mouse.click(b.x, b.y);
}
const stubOf = (page, name) => page.evaluate(n => JSON.parse(JSON.stringify(window.__gfsStub[n])), name);
const setStub = (page, name, value) => page.evaluate(({ name, value }) => { window.__gfsStub[name] = value; }, { name, value });
const statusOf = page => page.evaluate(() => { const el = document.getElementById('status-msg'); return { text: el.textContent, cls: el.className }; });
const contrastOf = (page, selector) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  if (!el) return null;
  const parse = (value) => { const m = /rgba?\(([^)]+)\)/.exec(value); return m ? m[1].split(',').slice(0, 3).map(Number) : null; };
  const lum = ([r, g, b]) => { const f = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  let bgEl = el; let bg = null;
  while (bgEl && !bg) { const value = parse(getComputedStyle(bgEl).backgroundColor); const alpha = /rgba\([^)]*,\s*([\d.]+)\)$/.exec(getComputedStyle(bgEl).backgroundColor); if (value && !(alpha && Number(alpha[1]) === 0)) bg = value; else bgEl = bgEl.parentElement; }
  const fg = parse(getComputedStyle(el).color);
  if (!fg || !bg) return null;
  const a = lum(fg); const b = lum(bg);
  return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100;
}, selector);

// ---- Réglages -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
async function openSettings(page, tab) {
  await press(page, '#v2-btn-settings');
  await page.waitForFunction(() => getComputedStyle(document.getElementById('settings-modal')).display !== 'none', null, { timeout: 5000 });
  await sleep(250);
  await press(page, `#settings-modal .settings-tab[data-settings-tab="${tab}"]`);
  await sleep(200);
}
const closeSettings = async (page) => { await press(page, '#settings-close'); await sleep(250); };
// Ce que la personne voit de la ligne d'une section : son bouton (texte, grisé, occupé), la phrase d'échec à côté, la phrase de GFS au-dessus, et si tout tient dans la fenêtre.
const lineOf = async (page, section) => {
  await page.evaluate((s) => { const b = document.querySelector(`button[data-gfs-section="${s}"]`); if (b && b.getClientRects().length > 0) b.scrollIntoView({ block: 'nearest' }); }, section);
  return page.evaluate((s) => {
  const button = document.querySelector(`button[data-gfs-section="${s}"]`);
  if (!button) return null;
  const line = button.parentElement;
  const state = line.querySelector('.settings-gfs-state');
  const note = document.getElementById(s === 'langue' ? 'settings-language-gfs-note' : 'settings-palette-gfs-note');
  const shown = el => !!el && el.getClientRects().length > 0;
  const rect = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
  const body = document.querySelector('#settings-modal .settings-body').getBoundingClientRect();
  const box = document.querySelector('#settings-modal .settings-modal-content').getBoundingClientRect();
  const b = rect(button);
  const inBody = shown(button) && b.left >= body.left - 0.5 && b.right <= body.right + 0.5 && b.top >= body.top - 0.5 && b.bottom <= body.bottom + 0.5;
  return {
    shown: shown(line) && shown(button), label: button.textContent, disabled: button.disabled, ariaDisabled: button.getAttribute('aria-disabled'), busy: button.getAttribute('aria-busy'), title: button.getAttribute('title'),
    state: state ? state.textContent : null, noteShown: shown(note), noteBefore: shown(note) && note.getBoundingClientRect().bottom <= b.top + 1, describedBy: button.getAttribute('aria-describedby'),
    inBody, inWindow: b.left >= box.left - 0.5 && b.right <= box.right + 0.5 && box.right <= innerWidth && box.bottom <= innerHeight, docOverflow: document.documentElement.scrollWidth > innerWidth + 1,
  };
  }, section);
};
const callsOf = (page, name) => page.evaluate(n => window.__gfsStub[n].map(c => ({ rang: c.rang, args: c.args })), name);
const sectionsSent = async page => (await callsOf(page, 'fenetreReglagesAppels')).map(c => c.args && c.args.section);

// ---- Le bandeau « Montrer dans la liste » ---------------------------------------------------------------------------------------------------------------------------------------------------
const BAR = '#gfs-folder-bar';
const GO = '#gfs-folder-bar .pp-gfs-folder-bar-go';
const CLOSE = '#gfs-folder-bar .pp-gfs-folder-bar-close';
const barOf = page => page.evaluate(() => {
  const q = s => document.querySelector(s);
  const visible = el => !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
  const bar = q('#gfs-folder-bar');
  const text = bar && bar.querySelector('.pp-gfs-folder-bar-text');
  const go = bar && bar.querySelector('.pp-gfs-folder-bar-go');
  const close = bar && bar.querySelector('.pp-gfs-folder-bar-close');
  const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
  return {
    shown: visible(bar), text: text ? text.textContent : null, label: go ? go.textContent : null, closeLabel: close ? close.textContent : null, aria: bar ? bar.getAttribute('aria-label') : null,
    ariaDisabled: go ? go.getAttribute('aria-disabled') : null, title: go ? go.getAttribute('title') : null, disabled: go ? go.disabled : null, opacity: go ? getComputedStyle(go).opacity : null,
    barRect: rect(bar), goRect: rect(go), closeRect: rect(close), textFits: text ? text.scrollHeight <= text.clientHeight + 1 : null,
    barOverflow: bar ? bar.scrollWidth > bar.clientWidth + 1 : null, docOverflow: document.documentElement.scrollWidth > innerWidth + 1,
    toolbarShown: visible(q('#toolbar-top')),
  };
});
const fits = v => !!v.goRect && v.goRect.right <= 700 && v.closeRect.right <= 700 && v.barRect.left >= 0 && v.barRect.right <= 700 && !v.barOverflow && !v.docOverflow && v.textFits;
const waitBar = (page, shown) => page.waitForFunction((want) => { const bar = document.getElementById('gfs-folder-bar'); return !!bar && (getComputedStyle(bar).display !== 'none' && bar.getClientRects().length > 0) === want; }, shown, { timeout: 15000 });
// Nomme le document au clavier (le crayon du titre) puis clique « Enregistrer » : le chemin de la personne.
async function nameAndSave(page, name) {
  await press(page, '#btn-rename-template');
  await sleep(250);
  await page.keyboard.type(name);
  await page.keyboard.press('Enter');
  await sleep(200);
  await press(page, '#btn-save');
  await page.waitForFunction(() => Templates.getCurrentId() != null, null, { timeout: 15000 }).catch(() => {});
  await sleep(700);
  return page.evaluate(() => Templates.getCurrentId());
}

// ---- La fenêtre de l'app ------------------------------------------------------------------------------------------------------------------------------------------------------------------------
const dialogOf = page => page.evaluate(() => {
  const ov = document.getElementById('pp-dialog-modal');
  if (!ov || getComputedStyle(ov).display === 'none') return { open: false };
  const buttons = Array.from(ov.querySelectorAll('.pp-modal-actions button')).filter(b => !b.hidden).map((b) => {
    const r = b.getBoundingClientRect();
    return { label: b.textContent, x: r.left + r.width / 2, y: r.top + r.height / 2, ariaDisabled: b.getAttribute('aria-disabled'), title: b.getAttribute('title'), primary: b.classList.contains('var-modal-primary'), opacity: getComputedStyle(b).opacity, focused: document.activeElement === b };
  });
  const box = ov.querySelector('.pp-modal-content, .modal-content, [role="dialog"]') || ov;
  const r = box.getBoundingClientRect();
  return { open: true, title: ov.querySelector('h3').textContent, message: (ov.querySelector('#pp-dialog-message') || {}).textContent || '', buttons, inPanel: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight };
});
const waitDialog = (page, open = true) => page.waitForFunction((want) => { const ov = document.getElementById('pp-dialog-modal'); return !!ov && (getComputedStyle(ov).display !== 'none') === want; }, open, { timeout: 20000 });
async function clickDialog(page, label) {
  const d = await dialogOf(page);
  const b = d.open && d.buttons.find(x => x.label === label);
  if (!b) throw new Error('bouton « ' + label + ' » absent : ' + JSON.stringify(d));
  await page.mouse.move(b.x - 10, b.y, { steps: 2 });
  await page.mouse.click(b.x, b.y);
  await sleep(400);
}

// =================================================================================================================================================================================================
console.log('\n== 1) Réglages, « Langue » : « Ouvrir les réglages de GFS » (français, clair) ==');
{
  const P = PHRASE.fr;
  const o = await openHosted({ langue: 'fr', fenetreReglages: { attente: true } });
  const page = o.page;
  await openSettings(page, 'language');
  let v = await lineOf(page, 'langue');
  check('la phrase « la langue se choisit dans GFS » est là, et sa ligne avec « Ouvrir les réglages de GFS », dessous, dans la fenêtre', !!v && v.shown && v.noteShown && v.noteBefore && v.label === P.open && v.inBody && v.inWindow && !v.docOverflow, v);
  check('le bouton est actif (ni grisé, ni occupé) et sa phrase d’état est vide', v.disabled === false && v.ariaDisabled === null && v.busy === 'false' && v.title === null && v.state === '' && v.describedBy === 'settings-language-gfs-state', v);
  const ratio = await contrastOf(page, '#settings-language-gfs-open');
  check('le texte du bouton se lit (4,5:1 au moins)', ratio !== null && ratio >= 4.5, ratio);
  await shot(page, 'gestes-langue-fr-clair');

  await press(page, '#settings-language-gfs-open');
  await page.waitForFunction(() => window.__gfsStub.fenetreReglagesAppels.length === 1, null, { timeout: 10000 });
  check('un clic de souris envoie à GFS `reglages { section: \'langue\' }`, une seule fois', JSON.stringify(await sectionsSent(page)) === JSON.stringify(['langue']), await callsOf(page, 'fenetreReglagesAppels'));
  v = await lineOf(page, 'langue');
  const other = await lineOf(page, 'theme');
  check('la fenêtre de GFS est ouverte : le bouton est occupé (désactivé, `aria-busy`), l’autre bouton de Réglages aussi (GFS n’ouvre qu’une fenêtre à la fois pour les apps)', v.disabled === true && v.busy === 'true' && !!other && other.disabled === true && other.busy === 'true', { v, other });
  await page.mouse.click(...Object.values(await center(page, '#settings-language-gfs-open')));
  await sleep(300);
  check('un second clic pendant la fenêtre n’envoie rien de plus', (await callsOf(page, 'fenetreReglagesAppels')).length === 1);
  await page.evaluate(() => window.__gfsStub.fermerFenetre());
  await page.waitForFunction(() => document.getElementById('settings-language-gfs-open').getAttribute('aria-busy') === 'false', null, { timeout: 10000 });
  v = await lineOf(page, 'langue');
  check('la fenêtre fermée (« { ferme: true } »), le bouton se rend, sans phrase d’erreur', v.disabled === false && v.busy === 'false' && v.state === '', v);

  // Un GFS d'avant ce geste : `GFS_INCONNU`.
  await setStub(page, 'fenetreReglages', null);
  await press(page, '#settings-language-gfs-open');
  await page.waitForFunction(() => document.getElementById('settings-language-gfs-state').textContent !== '', null, { timeout: 10000 });
  v = await lineOf(page, 'langue');
  check('un GFS d’avant (`GFS_INCONNU`) : la phrase dit quoi faire à côté du bouton, qui reste actif', v.state === P.unknownSettings && v.disabled === false && v.ariaDisabled === null, v);
  check('la phrase d’état tient dans la fenêtre sans déborder de la page', v.inBody && v.inWindow && !v.docOverflow, v);
  // Une autre fenêtre de GFS déjà ouverte : `GFS_REFUSE`.
  await setStub(page, 'fenetreReglages', { erreur: { code: 'GFS_REFUSE', message: 'une fenêtre est déjà ouverte' } });
  await press(page, '#settings-language-gfs-open');
  await page.waitForFunction((want) => document.getElementById('settings-language-gfs-state').textContent === want, P.busy, { timeout: 10000 });
  check('une autre fenêtre de GFS est ouverte (`GFS_REFUSE`) : la phrase le dit, le bouton reste actif', (await lineOf(page, 'langue')).disabled === false);
  // Un refus sans mot du contrat : la phrase générale.
  await setStub(page, 'fenetreReglages', { erreur: { code: 'GFS_ECHEC', message: 'échec' } });
  await press(page, '#settings-language-gfs-open');
  await page.waitForFunction((want) => document.getElementById('settings-language-gfs-state').textContent === want, P.failed, { timeout: 10000 });
  v = await lineOf(page, 'langue');
  check('un refus (`GFS_ECHEC`) : « GFS n’a pas pu faire ce geste. », le bouton reste actif', v.state === P.failed && v.disabled === false, v);
  // L'app remplacée pendant la fenêtre : plus personne à qui parler, rien à dire.
  await setStub(page, 'fenetreReglages', { erreur: { code: 'GFS_INACTIF', message: 'app remplacée' } });
  await press(page, '#settings-language-gfs-open');
  await page.waitForFunction(() => window.__gfsStub.fenetreReglagesAppels.length === 5, null, { timeout: 10000 });
  await sleep(300);
  v = await lineOf(page, 'langue');
  check('l’app remplacée pendant la fenêtre (`GFS_INACTIF`) : aucune phrase (la phrase d’avant est effacée)', v.state === '' && v.disabled === false, v);
  // Un nouveau clic efface la phrase d'avant dès qu'il part.
  await setStub(page, 'fenetreReglages', { attente: true });
  await setStub(page, 'fenetreApps', 0);
  await press(page, '#settings-language-gfs-open');
  await page.waitForFunction(() => window.__gfsStub.fenetreReglagesAppels.length === 6, null, { timeout: 10000 });
  await page.evaluate(() => window.__gfsStub.fermerFenetre());
  await sleep(300);
  check('GFS a reçu six demandes en tout, toutes pour « langue », sans aucune boîte native', (await sectionsSent(page)).every(s => s === 'langue') && o.natives.length === 0, { sent: await sectionsSent(page), natives: o.natives });
  await closeSettings(page);
  await o.context.close();
}

// =================================================================================================================================================================================================
console.log('\n== 2) Réglages, « Thème » : le bouton des couleurs (anglais, sombre) ; sans phrase, pas de bouton ==');
{
  const P = PHRASE.en;
  const o = await openHosted({ langue: 'en', ambiance: POP, fenetreReglages: { delai: 500 } }, { lang: 'en', colorScheme: 'dark' });
  const page = o.page;
  await openSettings(page, 'language');
  let v = await lineOf(page, 'langue');
  check('« Language » : la phrase de GFS et le bouton « Open the GFS settings » (anglais)', !!v && v.shown && v.noteShown && v.label === P.open && v.inBody && v.inWindow, v);
  const ratioLang = await contrastOf(page, '#settings-language-gfs-open');
  check('le texte du bouton se lit en sombre (4,5:1 au moins)', ratioLang !== null && ratioLang >= 4.5, ratioLang);
  await press(page, '#settings-modal .settings-tab[data-settings-tab="theme"]');
  await sleep(250);
  v = await lineOf(page, 'theme');
  check('« Theme » sous l’ambiance de GFS : la phrase des couleurs et son bouton « Open the GFS settings », dans la fenêtre', !!v && v.shown && v.noteShown && v.noteBefore && v.label === P.open && v.inBody && v.inWindow && !v.docOverflow, v);
  const ratioTheme = await contrastOf(page, '#settings-palette-gfs-open');
  check('le texte du bouton des couleurs se lit en sombre (4,5:1 au moins)', ratioTheme !== null && ratioTheme >= 4.5, ratioTheme);
  await shot(page, 'gestes-theme-en-sombre');
  await press(page, '#settings-palette-gfs-open');
  await page.waitForFunction(() => window.__gfsStub.fenetreReglagesAppels.length === 1, null, { timeout: 10000 });
  check('un clic envoie `reglages { section: \'theme\' }`', JSON.stringify(await sectionsSent(page)) === JSON.stringify(['theme']), await callsOf(page, 'fenetreReglagesAppels'));
  v = await lineOf(page, 'theme');
  check('pendant les 500 ms de la fenêtre de GFS, le bouton est occupé ; ensuite il se rend, sans phrase', v.disabled === true && v.busy === 'true', v);
  await page.waitForFunction(() => document.getElementById('settings-palette-gfs-open').getAttribute('aria-busy') === 'false', null, { timeout: 10000 });
  v = await lineOf(page, 'theme');
  check('la fenêtre fermée : le bouton est actif, aucune phrase d’erreur', v.disabled === false && v.state === '', v);
  await closeSettings(page);
  check('aucune boîte native (confirm / alert / prompt) n’a été posée', o.natives.length === 0, o.natives);
  await o.context.close();
}
{
  // GFS ne donne ni langue ni ambiance (un GFS d'avant, `ambiance: null` : Grist Factory sans couleur) : aucune phrase ne renvoie chez lui, donc aucun bouton.
  const o = await openHosted({ ambiance: null, fenetreReglages: {} });
  const page = o.page;
  await openSettings(page, 'language');
  let lang = await lineOf(page, 'langue');
  check('GFS ne donne pas la langue : pas de phrase, la ligne du bouton est cachée', !!lang && !lang.shown && !lang.noteShown, lang);
  await press(page, '#settings-modal .settings-tab[data-settings-tab="theme"]');
  await sleep(250);
  const theme = await lineOf(page, 'theme');
  check('GFS ne donne pas d’ambiance : pas de phrase des couleurs, la ligne du bouton est cachée', !!theme && !theme.shown && !theme.noteShown, theme);
  await closeSettings(page);
  await o.context.close();
}
{
  const o = await t.openPage({ hosted: false, seed: seedModels() });
  const page = o.page;
  await openSettings(page, 'language');
  const lang = await lineOf(page, 'langue');
  check('seule, hors de GFS : la langue est celle de l’app, aucune phrase, aucun bouton (la ligne est cachée)', !!lang && !lang.shown && !lang.noteShown, lang);
  await closeSettings(page);
  await o.context.close();
}

// =================================================================================================================================================================================================
console.log('\n== 3) Le bandeau « Montrer dans la liste » : un document enregistré mais pas rangé (français, clair) ==');
{
  const P = PHRASE.fr;
  const o = await openHosted({ ouverture: NEW('document', { dossier: 'Contrats/2026' }), montrer: {} });
  const page = o.page;
  await page.evaluate((table) => window.__gristStub.denyTable(table, true), PREFS);
  const id = await nameAndSave(page, 'Bail du dossier');
  await waitBar(page, true);
  let v = await barOf(page);
  const filed = await page.evaluate((table) => { const rows = window.__gristStub.state.rows[table]; return rows ? rows.id.length : 0; }, PREFS);
  check('le document est enregistré (il a un identifiant) mais son rangement est refusé : aucune ligne de rangement n’est écrite', id != null && filed === 0, { id, filed });
  check('le bandeau dit la même phrase et porte « Montrer dans la liste » et « Fermer »', v.shown && v.text === P.notSaved && v.label === P.show && v.closeLabel === P.close && v.aria === 'Rangement du document', v);
  check('le bouton est actif (ni grisé, ni occupé) : hébergé, le geste existe', v.ariaDisabled === null && v.title === null && v.disabled === false && v.opacity === '1', v);
  check('le bandeau tient dans 700 px (le bouton entier, rien ne déborde), c’est une ligne fine, la barre d’outils est toujours là', fits(v) && v.barRect.height < 60 && v.toolbarShown, v);
  const ratio = await contrastOf(page, BAR + ' .pp-gfs-folder-bar-text');
  const ratioBtn = await contrastOf(page, GO);
  check('la phrase et le bouton se lisent (4,5:1 au moins)', ratio !== null && ratio >= 4.5 && ratioBtn !== null && ratioBtn >= 4.5, { ratio, ratioBtn });
  await shot(page, 'gestes-bandeau-fr-clair');

  // Le geste : GFS reçoit l'application, l'identifiant en TEXTE et le type du document ; il montre le fichier, le bandeau a fait son travail.
  await setStub(page, 'montrer', { fichiers: [{ app: 'publipostage', id: String(id), type: 'document' }], delai: 400 });
  await press(page, GO);
  await page.waitForFunction(() => window.__gfsStub.montrerAppels.length === 1, null, { timeout: 10000 });
  let calls = await callsOf(page, 'montrerAppels');
  check('un clic de souris envoie `montrer { app: \'publipostage\', fichier: { id, type } }` (l’identifiant en texte, le type du document), une seule fois', JSON.stringify(calls[0].args) === JSON.stringify({ app: 'publipostage', fichier: { id: String(id), type: 'document' } }), calls);
  v = await barOf(page);
  check('pendant que GFS cherche le fichier, le bouton est occupé (désactivé) et le bandeau reste', v.shown && v.disabled === true, v);
  await waitBar(page, false);
  calls = await callsOf(page, 'montrerAppels');
  check('GFS l’a montré (`{ montre: true }`) : le bandeau s’en va, rien de plus n’est demandé, aucune phrase d’erreur au coin d’état', calls.length === 1 && (await statusOf(page)).cls !== 'error-msg', { calls, status: await statusOf(page) });

  // Le deuxième document, un e-mail : le type suit ce que le document est.
  let reply = await ask(page, NEW('email', { dossier: 'Litiges' }));
  check('un « Nouveau » e-mail dans « Litiges » est accepté', reply.type === 'reponse' && reply.data.ouvert === true, reply);
  const mailId = await nameAndSave(page, 'Courrier du dossier');
  await waitBar(page, true);
  await setStub(page, 'montrer', { fichiers: [] });   // le fichier n'est plus dans la liste de GFS : `GFS_INTROUVABLE`, GFS le dit lui-même
  await press(page, GO);
  await page.waitForFunction(() => window.__gfsStub.montrerAppels.length === 2, null, { timeout: 10000 });
  calls = await callsOf(page, 'montrerAppels');
  check('l’e-mail enregistré : `montrer` porte son identifiant en texte et le type « email »', JSON.stringify(calls[1].args) === JSON.stringify({ app: 'publipostage', fichier: { id: String(mailId), type: 'email' } }), calls[1]);
  await waitBar(page, false);
  check('un fichier qui n’est plus dans la liste (`GFS_INTROUVABLE`) : le bandeau s’en va, l’app ne dit rien de plus (GFS le dit lui-même)', (await statusOf(page)).cls !== 'error-msg' && (await callsOf(page, 'montrerAppels')).length === 2, await statusOf(page));

  // Un refus : le bandeau reste, la phrase est au coin d'état.
  reply = await ask(page, NEW('document', { dossier: 'Refus' }));
  await nameAndSave(page, 'Document du refus');
  await waitBar(page, true);
  await setStub(page, 'montrer', { erreur: { code: 'GFS_ECHEC', message: 'échec' } });
  await press(page, GO);
  await page.waitForFunction(() => window.__gfsStub.montrerAppels.length === 3, null, { timeout: 10000 });
  await sleep(500);
  v = await barOf(page);
  let st = await statusOf(page);
  check('un refus de GFS : le bandeau reste, le bouton se rend, le coin d’état dit « GFS n’a pas pu faire ce geste. » (en erreur)', v.shown && v.disabled === false && st.text === P.failed && st.cls === 'error-msg', { v, st });
  // Un GFS d'avant ce geste.
  await setStub(page, 'montrer', null);
  await press(page, GO);
  await page.waitForFunction(() => window.__gfsStub.montrerAppels.length === 4, null, { timeout: 10000 });
  await sleep(500);
  v = await barOf(page);
  st = await statusOf(page);
  check('un GFS d’avant (`GFS_INCONNU`) : le bandeau reste, la phrase dit où chercher le document', v.shown && v.disabled === false && st.text === P.unknownFile && st.cls === 'error-msg', { v, st });
  // « Fermer ».
  await press(page, CLOSE);
  await waitBar(page, false);
  check('« Fermer » retire le bandeau, sans rien envoyer à GFS', (await callsOf(page, 'montrerAppels')).length === 4);

  // Un autre document à l'écran : le bandeau parlait de celui d'avant.
  reply = await ask(page, NEW('document', { dossier: 'Encore' }));
  const lastId = await nameAndSave(page, 'Dernier document');
  await waitBar(page, true);
  await page.evaluate((v) => { const s = document.getElementById('template-select'); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, String(id));
  await waitBar(page, false);
  check('un autre document à l’écran retire le bandeau du document d’avant', (await page.evaluate(() => String(Templates.getCurrentId()))) === String(id) && lastId != null && !(await barOf(page)).shown);
  check('aucune boîte native (confirm / alert / prompt) n’a été posée', o.natives.length === 0, o.natives);
  await o.context.close();
}

// =================================================================================================================================================================================================
console.log('\n== 4) Le même bandeau, seule, hors de GFS : grisé avec sa raison (anglais, sombre) ==');
{
  const P = PHRASE.en;
  const o = await t.openPage({ hosted: false, seed: seedModels(), lang: 'en', colorScheme: 'dark' });
  const page = o.page;
  await page.evaluate(() => GfsGestures.showFolderProblem({ id: 7, type: 'document' }));
  await waitBar(page, true);
  let v = await barOf(page);
  check('le bandeau dit la phrase en anglais et porte « Show in the list » et « Close »', v.shown && v.text === P.notSaved && v.label === P.show && v.closeLabel === P.close, v);
  check('le bouton est grisé (`aria-disabled`, opacité réduite) avec sa raison au survol', v.ariaDisabled === 'true' && v.title === P.alone && Number(v.opacity) < 0.5, v);
  check('le bandeau tient dans 700 px', fits(v), v);
  const ratio = await contrastOf(page, BAR + ' .pp-gfs-folder-bar-text');
  check('la phrase se lit en sombre (4,5:1 au moins)', ratio !== null && ratio >= 4.5, ratio);
  await shot(page, 'gestes-bandeau-en-sombre-seule');
  await press(page, GO);
  await sleep(300);
  const st = await statusOf(page);
  v = await barOf(page);
  check('son clic dit pourquoi au coin d’état (en erreur), le bandeau reste, aucun appel à GFS (il n’y en a pas), aucune boîte native', st.text === P.alone && st.cls === 'error-msg' && v.shown && o.natives.length === 0, { st, shown: v.shown, natives: o.natives });
  await press(page, CLOSE);
  await waitBar(page, false);
  await o.context.close();
}

// =================================================================================================================================================================================================
console.log('\n== 5) La fenêtre « Les tables de ce modèle manquent » : « Ouvrir Calendrier+ » ==');
check('le catalogue compte un agenda de Calendrier+ sans ses tables', !!AGENDA, AGENDA && AGENDA.id);
{
  const P = PHRASE.fr;
  const o = await openHosted({ ouverture: null, ouvrirApp: { delai: 300 } });
  const page = o.page;
  const pending = ask(page, MODEL(AGENDA.id), 60000);
  await waitDialog(page);
  let d = await dialogOf(page);
  check('la fenêtre « Les tables de ce modèle manquent » dit les tables et le conseil, dans le panneau', d.open && d.title === P.absentTitle && /Calendrier\+/.test(d.message) && d.inPanel, d);
  check('elle porte « Fermer » puis « Ouvrir Calendrier+ » (le bouton principal, actif, sans raison de grisé)', d.buttons.map(b => b.label).join('|') === P.close + '|' + P.openApp && d.buttons[1].primary && d.buttons[1].ariaDisabled === null && d.buttons[1].title === null && d.buttons[1].opacity === '1', d.buttons);
  await shot(page, 'gestes-tables-manquent-fr');
  await clickDialog(page, P.openApp);
  await page.waitForFunction(() => window.__gfsStub.ouvrirAppAppels.length === 1, null, { timeout: 10000 });
  let calls = await callsOf(page, 'ouvrirAppAppels');
  check('« Ouvrir Calendrier+ » envoie `ouvrirApp { app: \'calendrier\' }`, une seule fois', JSON.stringify(calls.map(c => c.args)) === JSON.stringify([{ app: 'calendrier' }]), calls);
  let reply = await pending;
  check('GFS ouvre l’autre app (`{ ouvert: true }`) : aucune phrase d’erreur au coin d’état, aucune table créée', reply.type === 'reponse' && (await statusOf(page)).cls !== 'error-msg' && !(await dialogOf(page)).open, { reply, status: await statusOf(page) });

  // Les autres réponses de GFS, chacune avec sa phrase.
  const cases = [
    ['la personne annule la question de l’app qui demandait (`{ ouvert: false }`) : rien à dire', { reponse: { ouvert: false } }, ''],
    ['une app non installée (`GFS_ANNULE`)', { apps: { calendrier: 'absente' }, delai: 100 }, P.notInstalled],
    ['une app que GFS ne connaît pas (`GFS_INTROUVABLE`)', { apps: {} }, P.missing],
    ['sans l’accès complet au document (`GFS_ACCES`)', { erreur: { code: 'GFS_ACCES', message: 'accès complet requis' } }, P.access],
    ['une fenêtre de GFS déjà ouverte (`GFS_REFUSE`)', { erreur: { code: 'GFS_REFUSE', message: 'une fenêtre est déjà ouverte' } }, P.busy],
    ['un GFS d’avant ce geste (`GFS_INCONNU`)', null, P.unknownApp],
    ['un refus sans mot du contrat (`GFS_ECHEC`)', { erreur: { code: 'GFS_ECHEC', message: 'échec' } }, P.failed],
  ];
  for (const [label, setting, sentence] of cases) {
    await setStub(page, 'ouvrirApp', setting);
    await setStub(page, 'fenetreApps', 0);
    await page.evaluate(() => { document.getElementById('status-msg').textContent = ''; document.getElementById('status-msg').className = ''; });
    const before = (await callsOf(page, 'ouvrirAppAppels')).length;
    const next = ask(page, MODEL(AGENDA.id), 60000);
    await waitDialog(page);
    await clickDialog(page, P.openApp);
    await page.waitForFunction((n) => window.__gfsStub.ouvrirAppAppels.length === n, before + 1, { timeout: 10000 });
    await next;
    await sleep(200);
    const st = await statusOf(page);
    check(`${label} : ${sentence ? '« ' + sentence + ' » au coin d’état (en erreur)' : 'rien au coin d’état'}`, sentence ? st.text === sentence && st.cls === 'error-msg' : st.text === '' && st.cls !== 'error-msg', st);
  }
  check('aucune boîte native (confirm / alert / prompt) n’a été posée', o.natives.length === 0, o.natives);
  await o.context.close();
}
{
  // Seule : le bouton est grisé avec sa raison, son clic ne ferme pas la fenêtre (la fenêtre de l'app, jamais une impasse muette).
  const P = PHRASE.en;
  const o = await t.openPage({ hosted: false, seed: seedModels(), lang: 'en', colorScheme: 'dark' });
  const page = o.page;
  await page.evaluate((id) => { window.__result = null; TemplateGalleryModal.openFromGfs(id).then((r) => { window.__result = r; }); }, AGENDA.id);
  await waitDialog(page);
  let d = await dialogOf(page);
  check('seule, la fenêtre « This template’s tables are missing » dit que le bouton ne marche que dans GFS', d.open && d.title === P.absentTitle && d.message.includes(P.alone), d);
  const go = d.buttons.find(b => b.label === P.openApp);
  check('« Open Calendar+ » est grisé (`aria-disabled`, opacité réduite), jamais retiré, avec sa raison au survol ; il n’a pas le focus', !!go && go.ariaDisabled === 'true' && go.title === P.alone && Number(go.opacity) < 0.6 && !go.focused && !go.primary, d.buttons);
  await shot(page, 'gestes-tables-manquent-en-seule');
  await clickDialog(page, P.openApp);
  d = await dialogOf(page);
  check('son clic ne ferme pas la fenêtre et ne demande rien', d.open && (await page.evaluate(() => window.__result)) === null, d);
  await clickDialog(page, P.close);
  await page.waitForFunction(() => window.__result !== null, null, { timeout: 10000 });
  check('« Close » ferme la fenêtre : le modèle n’est pas ouvert (`false`), aucune boîte native', (await page.evaluate(() => window.__result)) === false && o.natives.length === 0, o.natives);
  await o.context.close();
}

await t.finish();
