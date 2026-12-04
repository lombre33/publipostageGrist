#!/usr/bin/env node
// « Jamais d'impasse » pour la lecture d'un PDF (consigne GFS 124, règle 17 du guide des apps de GFS : un état où la personne ne peut pas continuer dit POURQUOI par une phrase et QUOI FAIRE par un bouton) : js/pdf-reading.js,
// le bandeau fin #pdf-reading-bar (index.html, css/toolbar-v2.css), à la vraie souris, à la taille du panneau Grist (700x400). Un GFS simulé (dev-tests/gfs-stub.js, adresse `?gfs=0`) envoie l'appel `ouvrir` d'un PDF
// (`lecture: { id, fichier }`) et répond à `installer` ; ce script lit ce que la personne voit ET ce que GFS reçoit.
//  1) L'EXTENSION N'EST PAS ACTIVÉE : `{ ouvert: false }`, le coin d'état dit la phrase (comme avant), le bandeau la dit aussi et porte « Activer la lecture de PDF » + « Fermer » ; un clic sur le bouton envoie à GFS `installer { extension:
//     'lecture-pdf' }` ; la personne n'active rien (la fenêtre de GFS se ferme) : le bandeau reste, le bouton se rend ; la personne l'active (l'événement `extensions` arrive avec pdf.js) : le PDF s'ouvre TOUT SEUL dans la Lecture, le
//     bandeau s'en va, rien d'autre n'est demandé à GFS ;
//  2) ACTIVÉE MAIS SANS MOTEUR (GFS ne donne pas `bibliotheques.pdfjs`) : la phrase dit quoi faire, le bouton « Régler la lecture de PDF » ouvre la même fenêtre de GFS ; le moteur arrive, le PDF s'ouvre ;
//  3) LE CODE DE L'EXTENSION NE SE CHARGE PAS (réseau coupé un instant) : la phrase dit de vérifier la connexion, « Réessayer » relit le MÊME PDF (le `File` que GFS a donné) sans rien demander à GFS : le PDF s'ouvre ;
//  4) UN PDF PROTÉGÉ DONT LE MOT DE PASSE N'A PAS ÉTÉ DONNÉ : « Saisir le mot de passe » rouvre la question de l'app, le bon mot de passe ouvre le PDF ;
//  5) « FERMER » retire le bandeau (la phrase du coin d'état reste) ; un PDF qui n'a pas de geste (vide) ne montre aucun bandeau ; un PDF qui s'ouvre ensuite retire un bandeau resté ;
//  6) SEULE, HORS DE GFS : le bouton est grisé (`aria-disabled`, opacité) avec sa raison au survol, et son clic explique comment passer par GFS (la fenêtre de l'app), sans aucun appel à GFS ;
//  7) français clair et anglais sombre : le bandeau tient dans 700 px (le bouton entier, la phrase sur deux lignes au plus, rien qui déborde), le texte se lit (4,5:1 au moins), aucune boîte native.
// Lancé par run-headless.mjs (groupe Node "pdfReadingBar", cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-pdf-reading-bar-mouse.mjs
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { start, seedModels, pdfjsLibrary, ROOT } from './gfs-page.mjs';

const t = await start({ name: 'verify-pdf-reading-bar-mouse', port: Number(process.env.PDF_BAR_PORT || 9108) });
const { check } = t;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const SHOTS = process.env.PP_SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, name + '.png') }); };

const LIB = pdfjsLibrary();
if (!LIB) {
  check('le fichier « pdfjs » du miroir hors-ligne est là (bash dev-tests/offline-deps.sh)', false);
  await t.finish();
}

// Les PDF des essais : trois pages à texte accentué, un PDF protégé (mot de passe « secret »), un fichier vide.
const req = createRequire(join(ROOT, 'dev-tests', '.offline-cache', 'x.js'));
const { PDFDocument, StandardFonts } = req('pdf-lib');
const PdfPrinter = req('pdfmake');
async function textPdf(labels) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  labels.forEach((text) => { const page = doc.addPage([595.28, 841.89]); page.drawText(text, { x: 50, y: 780, size: 18, font }); });
  return Buffer.from(await doc.save());
}
const OWNER_PASSWORD_SAMPLE = 'proprietaire'; // valeur d'exemple du PDF d'essai, rien d'autre
function protectedPdf(password) {
  const printer = new PdfPrinter({ Helvetica: { normal: 'Helvetica', bold: 'Helvetica-Bold', italics: 'Helvetica-Oblique', bolditalics: 'Helvetica-BoldOblique' } });
  const doc = printer.createPdfKitDocument({ defaultStyle: { font: 'Helvetica' }, userPassword: password, ownerPassword: OWNER_PASSWORD_SAMPLE, content: ['Texte protégé : bonjour', { text: 'page deux', pageBreak: 'before' }] });
  return new Promise((resolve) => { const chunks = []; doc.on('data', c => chunks.push(c)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.end(); });
}
const PDFS = {
  three: { name: 'trois-pages.pdf', bytes: await textPdf(['Bonjour, première page', 'Deuxième page', 'Troisième page']) },
  locked: { name: 'protégé.pdf', bytes: await protectedPdf('secret') },
  empty: { name: 'vide.pdf', bytes: Buffer.alloc(0) },
};
const fileSrc = key => ({ name: PDFS[key].name, mime: 'application/pdf', base64: PDFS[key].bytes.toString('base64') });

const PHRASE = {
  fr: {
    off: 'La lecture de PDF n’est pas activée dans Grist Factory Suite.',
    engine: 'La lecture de PDF est activée, mais Grist Factory Suite ne lui a pas donné son moteur. Éteignez-la puis rallumez-la dans la fenêtre des apps.',
    loadFailed: 'La lecture de PDF n’a pas pu se charger. Vérifiez la connexion, puis réessayez.',
    password: name => `Le PDF « ${name} » reste fermé : son mot de passe n’a pas été donné ou n’est pas le bon.`,
    empty: name => `Le PDF « ${name} » est vide.`, opened: (name, n) => `PDF « ${name} » : ${n} ${n > 1 ? 'pages' : 'page'}.`,
    activate: 'Activer la lecture de PDF', setup: 'Régler la lecture de PDF', retry: 'Réessayer', enter: 'Saisir le mot de passe', close: 'Fermer',
    why: 'La lecture de PDF n’existe que dans Grist Factory Suite : un clic explique comment y passer.',
    noticeTitle: 'Cette fonction demande Grist Factory Suite', passwordTitle: 'PDF protégé',
  },
  en: {
    off: 'PDF reading is not turned on in Grist Factory Suite.',
    engine: 'PDF reading is turned on, but Grist Factory Suite did not give it its engine. Turn it off and on again in the apps window.',
    loadFailed: 'PDF reading could not be loaded. Check your connection, then try again.',
    password: name => `The PDF “${name}” stays closed: its password was not given or is not the right one.`,
    empty: name => `The PDF “${name}” is empty.`, opened: (name, n) => `PDF “${name}”: ${n} ${n > 1 ? 'pages' : 'page'}.`,
    activate: 'Turn on PDF reading', setup: 'Set up PDF reading', retry: 'Try again', enter: 'Enter the password', close: 'Close',
    why: 'PDF reading only exists in Grist Factory Suite: a click explains how to get there.',
    noticeTitle: 'This feature needs Grist Factory Suite', passwordTitle: 'Protected PDF',
  },
};

// Pour toutes les pages : le File se fabrique dans la page, le navigateur de l'essai prête à pdf.js ce qu'il lui faut (Chromium d'avant la 145).
const INIT = `
  window.__makeFile = (src) => new File([Uint8Array.from(atob(src.base64), c => c.charCodeAt(0))], src.name, { type: src.mime });
  for (const C of [Map, WeakMap]) {
    if (!C.prototype.getOrInsert) C.prototype.getOrInsert = function (k, v) { if (!this.has(k)) this.set(k, v); return this.get(k); };
    if (!C.prototype.getOrInsertComputed) C.prototype.getOrInsertComputed = function (k, f) { if (!this.has(k)) this.set(k, f(k)); return this.get(k); };
  }`;
const GFS = (extra = {}) => Object.assign({ extensions: ['lecture-pdf'], pdfjs: LIB, ouverture: null }, extra);
// L'appel `ouvrir` d'un PDF, comme GFS l'envoie (le File est fabriqué dans la page).
const readCall = (page, key, ms = 40000) => page.evaluate(({ src, ms }) => {
  const opening = { fichier: null, type: 'pdf', dossier: '', raison: 'lire', lecture: { id: 'pdf-1', fichier: window.__makeFile(src) } };
  return Promise.race([window.__gfsStub.call('ouvrir', opening), new Promise(r => setTimeout(() => r({ type: 'sans-reponse' }), ms))]);
}, { src: fileSrc(key), ms });
const refused = reply => reply.type === 'reponse' && reply.data && reply.data.ouvert === false;

// Ce que la personne voit du bandeau, du coin d'état et du PDF.
const seen = page => page.evaluate(() => {
  const q = s => document.querySelector(s);
  const visible = el => !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
  const bar = q('#pdf-reading-bar');
  const text = bar && bar.querySelector('.pp-pdf-reading-bar-text');
  const go = bar && bar.querySelector('.pp-pdf-reading-bar-go');
  const close = bar && bar.querySelector('.pp-pdf-reading-bar-close');
  const rect = el => { if (!el) return null; const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height, x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
  const calls = window.__gfsStub ? window.__gfsStub.calls.map(c => c.nom) : [];
  return {
    shown: visible(bar), hiddenAttr: bar ? bar.hidden : null, text: text ? text.textContent : null, label: go ? go.textContent : null, closeLabel: close ? close.textContent : null,
    ariaDisabled: go ? go.getAttribute('aria-disabled') : null, title: go ? go.getAttribute('title') : null, disabled: go ? go.disabled : null,
    barRect: rect(bar), goRect: rect(go), closeRect: rect(close), textFits: text ? text.scrollHeight <= text.clientHeight + 1 : null, textLines: text ? (() => { const range = document.createRange(); range.selectNodeContents(text); return new Set(Array.from(range.getClientRects()).map(r => Math.round(r.top))).size; })() : null,
    barOverflow: bar ? bar.scrollWidth > bar.clientWidth + 1 : null, docOverflow: document.documentElement.scrollWidth > innerWidth + 1,
    opacity: go ? getComputedStyle(go).opacity : null,
    status: q('#status-msg').textContent, statusClass: q('#status-msg').className,
    active: PdfReading.isActive(), info: PdfReading.info(), modeRead: q('#btn-mode-read').classList.contains('active'), modeEdit: q('#btn-mode-edit').classList.contains('active'),
    installCalls: calls.filter(n => n === 'installer').length, calls,
    installArgs: window.__gfsStub ? window.__gfsStub.calls.filter(c => c.nom === 'installer').map(c => c.args) : [],
    toolbarShown: visible(q('#toolbar-top')),
  };
});
const dialogOf = page => page.evaluate(() => {
  const ov = document.getElementById('pp-dialog-modal');
  if (!ov || getComputedStyle(ov).display === 'none') return { open: false };
  const input = ov.querySelector('#pp-dialog-input');
  const buttons = Array.from(ov.querySelectorAll('.pp-modal-actions button')).filter(b => !b.hidden).map((b) => { const r = b.getBoundingClientRect(); return { label: b.textContent, x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  return { open: true, title: ov.querySelector('h3').textContent, message: (ov.querySelector('#pp-dialog-message') || {}).textContent || '', inputShown: !!input && !input.hidden, inputType: input ? input.type : null, buttons };
});
const waitDialog = page => page.waitForFunction(() => { const ov = document.getElementById('pp-dialog-modal'); return !!ov && getComputedStyle(ov).display !== 'none'; }, null, { timeout: 20000 });
const clickDialog = async (page, label) => {
  const d = await dialogOf(page);
  const b = d.open && d.buttons.find(x => x.label === label);
  if (!b) throw new Error('bouton « ' + label + ' » absent : ' + JSON.stringify(d));
  await page.mouse.move(b.x - 10, b.y, { steps: 2 });
  await page.mouse.click(b.x, b.y);
  await sleep(400);
};
const waitBar = (page, shown) => page.waitForFunction((want) => { const bar = document.getElementById('pdf-reading-bar'); return !!bar && (getComputedStyle(bar).display !== 'none' && bar.getClientRects().length > 0) === want; }, shown, { timeout: 30000 });
const waitOpened = page => page.waitForFunction(() => { try { return PdfReading.isActive() && PdfView.isMounted() && PdfView.pagesShown().includes(1); } catch (e) { return false; } }, null, { timeout: 40000 });
// Un clic de vraie souris sur un contrôle du bandeau.
const press = async (page, selector) => {
  const b = await page.evaluate((sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, selector);
  if (!b) throw new Error('contrôle absent : ' + selector);
  await page.mouse.move(b.x - 30, b.y, { steps: 2 });
  await page.mouse.move(b.x, b.y, { steps: 3 });
  await page.mouse.click(b.x, b.y);
};
const GO = '#pdf-reading-bar .pp-pdf-reading-bar-go';
const CLOSE = '#pdf-reading-bar .pp-pdf-reading-bar-close';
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
const fits = v => !!v.goRect && v.goRect.right <= 700 && v.closeRect.right <= 700 && v.barRect.left >= 0 && v.barRect.right <= 700 && !v.barOverflow && !v.docOverflow && v.textFits;

// =================================================================================================================================================================================================
console.log('\n== 1) L’extension n’est pas activée : « Activer la lecture de PDF » (français, clair) ==');
{
  const P = PHRASE.fr;
  const o = await t.openPage({ seed: seedModels(), stub: GFS({ extensions: [] }), init: INIT });
  const page = o.page;
  const before = await seen(page);
  check('avant l’ouverture, le bandeau est caché', before.shown === false && before.hiddenAttr === true, before);
  const reply = await readCall(page, 'three');
  await waitBar(page, true);
  let v = await seen(page);
  check('GFS reçoit `{ ouvert: false }`, aucun PDF, le modèle reste en Édition', refused(reply) && !v.active && v.modeEdit, { reply, active: v.active });
  check('le coin d’état dit la phrase comme avant (en erreur)', v.status === P.off && v.statusClass === 'error-msg', { status: v.status, cls: v.statusClass });
  check('le bandeau dit la même phrase et porte « Activer la lecture de PDF » et « Fermer »', v.shown && v.text === P.off && v.label === P.activate && v.closeLabel === P.close, { text: v.text, label: v.label, close: v.closeLabel });
  check('le bouton est actif (ni grisé ni occupé) : hébergé, le geste existe', v.ariaDisabled === null && v.title === null && v.disabled === false && v.opacity === '1', { aria: v.ariaDisabled, title: v.title, disabled: v.disabled, opacity: v.opacity });
  check('le bandeau tient dans le panneau de 700 px : le bouton entier, rien ne déborde, la barre d’outils est toujours là', fits(v) && v.toolbarShown, { rect: v.barRect, go: v.goRect, close: v.closeRect });
  check('le bandeau est une ligne fine (moins de 50 px de haut)', v.barRect.height < 50, v.barRect);
  await shot(page, 'pdf-off-fr-clair');
  const ratio = await contrastOf(page, '#pdf-reading-bar .pp-pdf-reading-bar-text');
  check('la phrase se lit (4,5:1 au moins) sur le fond du bandeau', ratio !== null && ratio >= 4.5, ratio);
  const ratioBtn = await contrastOf(page, GO);
  check('le texte du bouton se lit (4,5:1 au moins)', ratioBtn !== null && ratioBtn >= 4.5, ratioBtn);

  // La personne clique le bouton : GFS ouvre sa fenêtre (ici : le simulé répond tout de suite) ; elle n'active rien.
  await press(page, GO);
  await page.waitForFunction(() => window.__gfsStub.calls.some(c => c.nom === 'installer'), null, { timeout: 10000 });
  v = await seen(page);
  check('un clic de souris sur le bouton envoie à GFS `installer { extension: \'lecture-pdf\' }`, une seule fois', v.installCalls === 1 && JSON.stringify(v.installArgs) === JSON.stringify([{ extension: 'lecture-pdf' }]), { calls: v.installCalls, args: v.installArgs });
  await page.waitForFunction(() => { const go = document.querySelector('#pdf-reading-bar .pp-pdf-reading-bar-go'); return go && !go.disabled; }, null, { timeout: 10000 });
  v = await seen(page);
  check('la personne n’a rien activé : le bandeau reste avec son bouton rendu, aucun PDF, aucune fenêtre de l’app', v.shown && v.label === P.activate && v.disabled === false && !v.active && !(await dialogOf(page)).open, { shown: v.shown, active: v.active });

  // Elle recommence et, cette fois, active l'extension dans la fenêtre de GFS : l'événement `extensions` arrive avec pdf.js.
  await press(page, GO);
  await page.waitForFunction(() => window.__gfsStub.calls.filter(c => c.nom === 'installer').length === 2, null, { timeout: 10000 });
  await sleep(300);
  await page.evaluate(() => window.__gfsStub.setExtensions(['lecture-pdf']));
  await waitOpened(page);
  v = await seen(page);
  check('l’extension activée dans GFS : le PDF s’ouvre TOUT SEUL dans la Lecture (3 pages), le bandeau s’en va', v.active && v.info && v.info.name === PDFS.three.name && v.info.pages === 3 && v.modeRead && !v.shown, { info: v.info, shown: v.shown, modeRead: v.modeRead });
  check('le coin d’état dit le PDF et ses pages, sans erreur', v.status === P.opened(PDFS.three.name, 3) && v.statusClass === '', { status: v.status, cls: v.statusClass });
  check('GFS n’a reçu que deux demandes `installer` (une par clic), aucune autre pour rouvrir le PDF', v.installCalls === 2 && v.calls.filter(n => n !== 'installer' && n !== 'contexte' && n !== 'securite').length === 0, v.calls);
  check('aucune boîte native (confirm / alert / prompt) n’a été posée', o.natives.length === 0, o.natives);
  await o.context.close();
}

// =================================================================================================================================================================================================
console.log('\n== 2) Activée mais sans moteur : « Régler la lecture de PDF » (anglais, sombre) ==');
{
  const P = PHRASE.en;
  const o = await t.openPage({ seed: seedModels(), stub: GFS({ pdfjs: null }), init: INIT, lang: 'en', colorScheme: 'dark' });
  const page = o.page;
  const reply = await readCall(page, 'three');
  await waitBar(page, true);
  let v = await seen(page);
  check('GFS reçoit `{ ouvert: false }`, aucun PDF, le coin d’état dit la phrase (en erreur)', refused(reply) && !v.active && v.status === P.engine && v.statusClass === 'error-msg', { status: v.status });
  check('le bandeau dit quoi faire et porte « Set up PDF reading » et « Close »', v.text === P.engine && v.label === P.setup && v.closeLabel === P.close, { text: v.text, label: v.label });
  check('la phrase de deux lignes tient dans le bandeau, qui tient dans le panneau de 700 px', fits(v) && v.textLines <= 2, { lines: v.textLines, fits: v.textFits, rect: v.barRect });
  const ratio = await contrastOf(page, '#pdf-reading-bar .pp-pdf-reading-bar-text');
  check('la phrase se lit en sombre (4,5:1 au moins)', ratio !== null && ratio >= 4.5, ratio);
  await shot(page, 'pdf-engine-en-sombre');
  await press(page, GO);
  await page.waitForFunction(() => window.__gfsStub.calls.some(c => c.nom === 'installer'), null, { timeout: 10000 });
  await sleep(300);
  // La personne éteint puis rallume l'extension dans la fenêtre de GFS : GFS donne maintenant pdf.js.
  await page.evaluate((lib) => { window.__gfsStub.pdfjs = lib; window.__gfsStub.setExtensions(['lecture-pdf']); }, LIB);
  await waitOpened(page);
  v = await seen(page);
  check('le moteur arrive : le PDF s’ouvre tout seul dans la Lecture, le bandeau s’en va', v.active && v.info.name === PDFS.three.name && !v.shown && v.status === P.opened(PDFS.three.name, 3), { info: v.info, shown: v.shown, status: v.status });
  check('aucune boîte native (confirm / alert / prompt) n’a été posée', o.natives.length === 0, o.natives);
  await o.context.close();
}

// =================================================================================================================================================================================================
console.log('\n== 3) Le code de l’extension ne se charge pas : « Réessayer » relit le même PDF ==');
{
  const P = PHRASE.fr;
  const o = await t.openPage({ seed: seedModels(), stub: GFS(), init: INIT });
  const page = o.page;
  let attempts = 0;
  await page.route('**/vendor/pdfjs/1.0.0/pdfjs.js*', (route) => { attempts += 1; if (attempts === 1) route.abort('failed'); else route.continue(); });
  const reply = await readCall(page, 'three');
  await waitBar(page, true);
  let v = await seen(page);
  check('le fichier de pdf.js ne vient pas : `{ ouvert: false }`, le coin d’état dit de vérifier la connexion (en erreur)', refused(reply) && !v.active && v.status === P.loadFailed && v.statusClass === 'error-msg', { status: v.status });
  check('le bandeau dit la même phrase, porte « Réessayer » et « Fermer », actif', v.text === P.loadFailed && v.label === P.retry && v.closeLabel === P.close && v.ariaDisabled === null && fits(v), { text: v.text, label: v.label });
  await shot(page, 'pdf-chargement-fr-clair');
  await press(page, GO);
  await waitOpened(page);
  v = await seen(page);
  check('« Réessayer » : pdf.js est redemandé (deux fois en tout), le PDF DE GFS s’ouvre dans la Lecture (3 pages) sans que la personne le rouvre', attempts === 2 && v.active && v.info.name === PDFS.three.name && v.info.pages === 3 && v.modeRead, { attempts, info: v.info });
  check('le bandeau s’en va ; GFS n’a reçu aucune demande de plus (ni `installer`, ni une autre ouverture)', !v.shown && v.installCalls === 0, { shown: v.shown, calls: v.calls });
  check('le coin d’état dit le PDF et ses pages, sans erreur', v.status === P.opened(PDFS.three.name, 3) && v.statusClass === '', { status: v.status, cls: v.statusClass });
  check('aucune boîte native (confirm / alert / prompt) n’a été posée', o.natives.length === 0, o.natives);
  await o.context.close();
}

// =================================================================================================================================================================================================
console.log('\n== 4) Un PDF protégé dont le mot de passe n’a pas été donné : « Saisir le mot de passe » ==');
{
  const P = PHRASE.fr;
  const o = await t.openPage({ seed: seedModels(), stub: GFS(), init: INIT });
  const page = o.page;
  const pending = readCall(page, 'locked');
  await waitDialog(page);
  let d = await dialogOf(page);
  check('l’app demande le mot de passe dans sa fenêtre (champ masqué)', d.open && d.title === P.passwordTitle && d.inputType === 'password', d);
  await clickDialog(page, 'Annuler');
  const reply = await pending;
  await waitBar(page, true);
  let v = await seen(page);
  check('« Annuler » : `{ ouvert: false }`, le coin d’état dit que le PDF reste fermé (en erreur)', refused(reply) && !v.active && v.status === P.password(PDFS.locked.name) && v.statusClass === 'error-msg', { status: v.status });
  check('le bandeau dit la même phrase et porte « Saisir le mot de passe » et « Fermer »', v.text === P.password(PDFS.locked.name) && v.label === P.enter && v.closeLabel === P.close && fits(v), { text: v.text, label: v.label });
  await shot(page, 'pdf-mot-de-passe-fr-clair');
  await press(page, GO);
  await waitDialog(page);
  d = await dialogOf(page);
  check('le bouton rouvre la question du mot de passe (champ masqué), le bandeau est parti pendant la question', d.open && d.title === P.passwordTitle && d.inputType === 'password' && !(await seen(page)).shown, d);
  await page.keyboard.type('secret');
  await clickDialog(page, 'Ouvrir');
  await waitOpened(page);
  v = await seen(page);
  check('le bon mot de passe : le PDF protégé s’ouvre dans la Lecture (2 pages), le bandeau reste parti', v.active && v.info.name === PDFS.locked.name && v.info.pages === 2 && !v.shown, { info: v.info, shown: v.shown });
  check('aucune demande de plus à GFS ; aucune boîte native', v.installCalls === 0 && o.natives.length === 0, { calls: v.calls, natives: o.natives });
  await o.context.close();
}

// =================================================================================================================================================================================================
console.log('\n== 5) « Fermer », un PDF sans geste, un PDF qui s’ouvre ensuite ==');
{
  const P = PHRASE.fr;
  const o = await t.openPage({ seed: seedModels(), stub: GFS({ extensions: [] }), init: INIT });
  const page = o.page;
  await readCall(page, 'three');
  await waitBar(page, true);
  await press(page, CLOSE);
  await waitBar(page, false);
  let v = await seen(page);
  check('« Fermer » retire le bandeau ; la phrase du coin d’état reste, en erreur', !v.shown && v.status === P.off && v.statusClass === 'error-msg', { shown: v.shown, status: v.status });
  // Un PDF vide : pas de geste, donc pas de bandeau - seulement la phrase (le fichier est en cause).
  await page.evaluate((lib) => { window.__gfsStub.pdfjs = lib; window.__gfsStub.setExtensions(['lecture-pdf']); }, LIB);
  await sleep(300);
  const reply = await readCall(page, 'empty');
  v = await seen(page);
  check('un PDF vide : `{ ouvert: false }`, la phrase du coin d’état le dit, AUCUN bandeau (rien à faire pour la personne)', refused(reply) && !v.shown && v.status === P.empty(PDFS.empty.name) && v.statusClass === 'error-msg', { status: v.status, shown: v.shown });
  // Un bandeau resté, puis un PDF qui s'ouvre : le bandeau s'en va.
  await page.evaluate(() => window.__gfsStub.setExtensions([]));
  await sleep(300);
  await readCall(page, 'three');
  await waitBar(page, true);
  await page.evaluate(() => window.__gfsStub.setExtensions(['lecture-pdf']));
  await sleep(300);
  const ok = await readCall(page, 'three');
  await waitOpened(page);
  v = await seen(page);
  check('un bandeau resté à l’écran : un PDF qui s’ouvre ensuite (par l’appel `ouvrir` de GFS) le retire', ok.type === 'reponse' && ok.data.ouvert === true && v.active && !v.shown, { shown: v.shown, active: v.active });
  check('aucune boîte native (confirm / alert / prompt) n’a été posée', o.natives.length === 0, o.natives);
  await o.context.close();
}

// =================================================================================================================================================================================================
console.log('\n== 6) Seule, hors de GFS : le bouton est grisé avec sa raison, son clic explique le passage par GFS ==');
for (const lang of ['fr', 'en']) {
  const P = PHRASE[lang];
  const o = await t.openPage({ hosted: false, seed: seedModels(), init: INIT, lang, colorScheme: lang === 'en' ? 'dark' : 'light' });
  const page = o.page;
  // Seule, GFS n'envoie aucune ouverture : on appelle la lecture comme le ferait un appel `ouvrir`.
  await page.evaluate((src) => { window.__result = null; PdfReading.open({ id: 'pdf-1', fichier: window.__makeFile(src) }).then((r) => { window.__result = r; }); }, fileSrc('three'));
  await waitBar(page, true);
  let v = await seen(page);
  check(`[${lang}] seule : la lecture ne s’ouvre pas, le bandeau dit la phrase et porte « ${P.activate} »`, v.text === P.off && v.label === P.activate && !v.active, { text: v.text, label: v.label });
  check(`[${lang}] le bouton est grisé (\`aria-disabled\`, opacité réduite) avec sa raison au survol`, v.ariaDisabled === 'true' && v.title === P.why && Number(v.opacity) < 0.5, { aria: v.ariaDisabled, title: v.title, opacity: v.opacity });
  check(`[${lang}] le bandeau tient dans 700 px`, fits(v), { rect: v.barRect, go: v.goRect });
  await shot(page, 'pdf-seule-grise-' + lang);
  await press(page, GO);
  await waitDialog(page);
  const d = await dialogOf(page);
  check(`[${lang}] son clic ouvre la fenêtre de l’app qui explique le passage par GFS (« ${P.noticeTitle} »), elle nomme la fonction`, d.open && d.title === P.noticeTitle && /PDF/.test(d.message), d);
  await shot(page, 'pdf-seule-explication-' + lang);
  await clickDialog(page, lang === 'en' ? 'Close' : 'Fermer');
  v = await seen(page);
  check(`[${lang}] la fenêtre fermée, le bandeau reste, aucun appel à GFS (il n’y en a pas), aucune boîte native`, v.shown && !(await dialogOf(page)).open && o.natives.length === 0 && v.installCalls === 0, { shown: v.shown, natives: o.natives });
  await o.context.close();
}

await t.finish();
