#!/usr/bin/env node
// « Historique des versions… » d'une personne qui ne fait que LIRE le modèle, sous GFS (js/versions-history.js : `explainEmpty` ; js/gfs-link.js : `origins`, `fileRight` ; consigne 137 de GFS du 23/12, contrats 5.4 point 18),
// à la VRAIE souris à la taille du panneau Grist d'Antoine (~700x400), français clair puis anglais sombre. Les scénarios de dev-tests/scenarios-versions-gfs.js tournent DANS la page (dispatchEvent, aucune mise en
// page contrainte à 700x400) : ils prouvent ce que la fenêtre dit, pas que la phrase tient dans le panneau, reste lisible en thème sombre ni que « Nommer… » grisé garde son info-bulle sous la vraie souris.
// Un GFS simulé (dev-tests/gfs-stub.js, adresse `?gfs=0`) répond à l'appel `origines` ; le faux Grist ne filtre aucune ligne, donc « aucune version vue » est un modèle jamais copié.
//   1) français, clair, GFS dit « lecture » : le menu Enregistrer s'ouvre au survol, un vrai clic sur « Historique des versions… » ouvre la fenêtre ; elle tient dans 700x400 (cadre, titre et boutons entiers, au premier
//      plan, ni le cadre ni la page qui défilent) ; la liste ne montre que « Version actuelle » ; la phrase « Seuls ceux qui modifient ce modèle voient ses versions. Pour les voir, demandez le droit de modifier ce modèle
//      à la personne qui le partage. » remplace « Aucune ancienne version », entière dans la liste, de contraste d'au moins 4,5:1 ; « Nommer… » est grisé avec la première phrase pour info-bulle ; UN seul appel `origines` ;
//      « Fermer » (un vrai clic) la ferme ;
//   2) anglais, sombre, GFS dit « lecture » : la même chose dans la langue de la page, en thème sombre ;
//   3) français, clair, GFS dit « ecriture » : le texte d'avant (« Aucune ancienne version pour l'instant… »), « Nommer… » actif avec son info-bulle d'avant, la fenêtre dans 700x400 ;
//   4) un GFS d'avant l'appel (`origines` absent) : le texte d'avant, rien de grisé, aucune erreur dans la page.
// Lancé par run-headless.mjs (groupe Node « versionsReaderMouse », cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-versions-reader-mouse.mjs
// VERSIONS_READER_SHOTS=<dossier> enregistre aussi des captures (à relire à l'œil) ; VERSIONS_READER_MOUSE_PORT : le port du petit serveur (9613 par défaut).
import { mkdirSync } from 'node:fs';
import { start, seedModels } from './gfs-page.mjs';

const t = await start({ name: 'verify-versions-reader-mouse', port: Number(process.env.VERSIONS_READER_MOUSE_PORT || 9613) });
const { check } = t;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SHOTS = process.env.VERSIONS_READER_SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const MODEL_ID = 2;   // « Départ B » (dev-tests/gfs-page.mjs : seedModels)

const FR = {
  sentence: 'Seuls ceux qui modifient ce modèle voient ses versions.',
  ask: 'Pour les voir, demandez le droit de modifier ce modèle à la personne qui le partage.',
  usual: 'Aucune ancienne version pour l’instant',
  hint: 'Donne un nom à la version choisie',
  title: 'Historique des versions : Départ B', current: 'Version actuelle',
};
const EN = {
  sentence: 'Only people who can edit this template see its versions.',
  ask: 'To see them, ask the person who shares it for the right to edit this template.',
  usual: 'No earlier version yet',
  hint: 'Gives the chosen version a name',
  title: 'Version history: Départ B', current: 'Current version',
};

// Ce que GFS répond à `origines` pour ce modèle (la liste ne parle que de lui) ; `null` : un GFS d'avant l'appel (GFS_INCONNU).
const gfsSays = droit => (droit === null ? {} : { origines: { reponse: { partage: true, fichiers: [{ id: String(MODEL_ID), type: 'document', origine: 'partage', droit }] } } });

// --- Gestes réels --------------------------------------------------------------------------------------------------------------------------------------------------------
const rectOf = (page, sel) => page.evaluate((s) => {
  const e = document.querySelector(s); if (!e) return null;
  const r = e.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height, onTop: !!top && (top === e || e.contains(top)) };
}, sel);
// Le survol réel de Enregistrer, puis la descente lente de la souris vers la ligne « Historique des versions… » (le menu doit rester ouvert tout du long), puis le clic.
async function openHistoryByMouse(page) {
  const save = await rectOf(page, '#btn-save');
  await page.mouse.move(save.x - 16, save.y - 8, { steps: 2 });
  await page.mouse.move(save.x, save.y, { steps: 4 });
  await page.waitForTimeout(150);
  const row = await rectOf(page, '#v2-btn-history');
  await page.mouse.move(save.x, row.y, { steps: 14 });
  await page.mouse.move(row.x, row.y, { steps: 4 });
  await page.waitForTimeout(150);
  await page.mouse.click(row.x, row.y);
}
async function clickByMouse(page, sel, wait = 400) {
  const c = await rectOf(page, sel);
  await page.mouse.move(c.x - 12, c.y, { steps: 2 }); await page.mouse.move(c.x, c.y, { steps: 3 }); await page.mouse.click(c.x, c.y);
  await page.waitForTimeout(wait);
}
const CLOSE = '#pp-versions-modal .pp-modal-actions button:not(.var-modal-primary):not([class*="pp-versions-"])';

// --- Lectures de la page -------------------------------------------------------------------------------------------------------------------------------------------------
const winLook = page => page.evaluate(() => {
  const ov = document.getElementById('pp-versions-modal');
  if (!ov) return null;
  const box = ov.querySelector('.pp-modal-box');
  const r = (e) => { const b = e.getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) }; };
  const hit = (e) => { const b = e.getBoundingClientRect(); const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!top && (top === e || e.contains(top)); };
  const title = ov.querySelector('h3'), actions = ov.querySelector('.pp-modal-actions'), host = ov.querySelector('.pp-versions-listhost'), side = ov.querySelector('.pp-versions-side'), empty = ov.querySelector('.pp-versions-empty'), name = ov.querySelector('.pp-versions-name');
  const buttons = Array.from(actions.querySelectorAll('button')).map(b => ({ text: b.textContent, disabled: b.disabled, onTop: hit(b), ...r(b) }));
  const em = empty && !empty.hidden ? r(empty) : null;
  const hostBox = r(host), sideBox = r(side);
  return {
    open: getComputedStyle(ov).display !== 'none', vw: innerWidth, vh: innerHeight, box: r(box), title: r(title), titleText: title.textContent, titleOnTop: hit(title), actions: r(actions), buttons,
    rows: Array.from(ov.querySelectorAll('.pp-versions-row')).map(row => row.textContent), emptyText: empty && !empty.hidden ? empty.textContent : '', empty: em, host: hostBox,
    side: sideBox, emptyInside: !!em && em.t >= sideBox.t - 1 && em.b <= sideBox.b + 1 && em.l >= sideBox.l - 1 && em.r <= sideBox.r + 1 && em.b <= box.getBoundingClientRect().bottom && em.b <= innerHeight, listH: hostBox.h, sideOver: side.scrollHeight - side.clientHeight,
    nameDisabled: name ? name.disabled : null, nameTitle: name ? name.title : null, pageScroll: window.scrollY, bodyScroll: document.documentElement.scrollHeight - document.documentElement.clientHeight,
    boxOver: box.scrollHeight - box.clientHeight, hostOver: host.scrollHeight - host.clientHeight,
  };
});
const inViewport = (look, part) => part.l >= 0 && part.t >= 0 && part.r <= look.vw && part.b <= look.vh;
// Le contraste d'un texte sur son fond opaque le plus proche (WCAG).
const contrastOf = (page, selector) => page.evaluate((sel) => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = (el) => { let n = el; while (n) { const c = parse(getComputedStyle(n).backgroundColor); if (c.a > 0.95) return c; n = n.parentElement; } return { r: 255, g: 255, b: 255, a: 1 }; };
  const el = document.querySelector(sel); if (!el) return null;
  const a = lum(parse(getComputedStyle(el).color)), b = lum(bgOf(el));
  return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100;
}, selector);

// Une page hébergée qui a ouvert le modèle 2 (GFS l'ouvre comme le fait son explorateur), puis la fenêtre de l'historique ouverte à la vraie souris.
async function historyWindow({ lang, theme, droit, tag }) {
  const { page, natives } = await t.openPage({ hosted: true, stub: gfsSays(droit), seed: seedModels(), lang, colorScheme: theme });
  await page.evaluate((th) => Settings.setTheme(th), theme);
  await Promise.race([
    page.evaluate(n => window.__gfsStub.ouvrir({ fichier: { id: String(n), type: 'modele' }, type: '', dossier: '', raison: 'explorateur' }), MODEL_ID),
    sleep(30000),
  ]);
  await page.waitForFunction(n => String(Templates.getCurrentId()) === String(n) && !!document.querySelector('#editor-container .tiptap p'), MODEL_ID, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(600);
  // La page s'est ouverte sur le bon modèle : sans cela, tout ce qui suit parlerait d'un autre.
  check(tag + 'le modèle « Départ B » est ouvert', (await page.evaluate(() => String(Templates.getCurrentId()))) === String(MODEL_ID));
  // Le modèle est enregistré (sinon l'historique refuse de s'ouvrir) : le faux Grist l'a dès le départ ; l'historique ne lit que la table des versions, absente ici.
  await page.evaluate(() => { window.__gfsStub.origineAppels = []; });
  await openHistoryByMouse(page);
  await page.waitForFunction(() => { const o = document.getElementById('pp-versions-modal'); return !!o && getComputedStyle(o).display !== 'none' && o.querySelectorAll('.pp-versions-row').length > 0; }, null, { timeout: 15000 }).catch(() => {});
  // Le texte dit pourquoi la liste est vide : il attend la réponse de GFS (au plus 4 s) ; la fenêtre du GFS d'avant l'appel le dit tout de suite.
  await page.waitForFunction(() => { const e = document.querySelector('#pp-versions-modal .pp-versions-empty'); return !!e && !e.hidden && e.textContent.length > 0; }, null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(250);
  return { page, natives };
}
const calls = page => page.evaluate(() => (window.__gfsStub.origineAppels || []).map(one => ({ rang: one.rang, args: one.args })));

// 1) et 2) : la lectrice, dans les deux langues et les deux thèmes.
for (const { lang, theme, text, T } of [{ lang: 'fr', theme: 'light', text: FR, T: 'français clair' }, { lang: 'en', theme: 'dark', text: EN, T: 'anglais sombre' }]) {
  console.log(`\n== ${T} : GFS dit « lecture » ==`);
  const tag = T + ' : ';
  const { page, natives } = await historyWindow({ lang, theme, droit: 'lecture', tag });
  const look = await winLook(page);
  check(tag + 'un vrai clic sur la ligne du menu Enregistrer ouvre la fenêtre de l\'historique', !!look && look.open, look);
  if (look) {
    check(tag + `la fenêtre « ${text.title} » tient dans 700x400 : cadre, titre et boutons entiers et au premier plan, rien ne défile`,
      inViewport(look, look.box) && inViewport(look, look.title) && inViewport(look, look.actions) && look.titleOnTop && look.titleText === text.title && look.buttons.length === 4 && look.buttons.every(b => b.onTop && b.t >= look.box.t && b.b <= look.box.b)
        && look.boxOver <= 1 && look.bodyScroll <= 0 && look.pageScroll === 0, look);
    check(tag + `la liste ne montre que « ${text.current} »`, look.rows.length === 1 && look.rows[0].startsWith(text.current), look.rows);
    check(tag + 'la phrase dit pourquoi la liste est vide, en deux phrases, et le texte d\'avant ne s\'affiche plus', look.emptyText === text.sentence + ' ' + text.ask && look.emptyText.indexOf(text.usual) === -1, look.emptyText);
    check(tag + 'la phrase est entière dans sa colonne, sous la liste (ni coupée ni hors de la fenêtre), et la liste garde la place de sa ligne', look.emptyInside && look.sideOver <= 1 && look.listH >= 40, { empty: look.empty, side: look.side, listH: look.listH, sideOver: look.sideOver });
    const contrast = await contrastOf(page, '#pp-versions-modal .pp-versions-empty');
    check(tag + `le texte a un contraste d'au moins 4,5:1 (${contrast})`, contrast >= 4.5, contrast);
    const nommer = look.buttons[1];
    check(tag + '« Nommer… » est grisé et « Restaurer » aussi, « Fermer » reste actif', look.nameDisabled === true && look.buttons[3].disabled && !look.buttons[2].disabled && nommer.disabled, look.buttons);
    check(tag + '« Nommer… » grisé garde la première phrase pour info-bulle (la personne sait pourquoi)', look.nameTitle === text.sentence, look.nameTitle);
    const asked = await calls(page);
    check(tag + 'GFS n\'a reçu qu\'UN appel `origines`, sans argument', asked.length === 1 && asked[0].args === undefined, asked);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/lectrice-${lang}-${theme}.png` });
    // Un vrai clic sur « Fermer » ferme la fenêtre.
    await clickByMouse(page, CLOSE, 500);
    check(tag + '« Fermer » (un vrai clic) ferme la fenêtre', !(await winLook(page)) || !(await winLook(page)).open);
  }
  check(tag + 'aucune boîte native ouverte', natives.length === 0, natives);
  await page.context().close();
}

// 3) l'écriture : le texte d'avant.
{
  console.log('\n== français clair : GFS dit « ecriture » ==');
  const tag = 'écriture : ';
  const { page } = await historyWindow({ lang: 'fr', theme: 'light', droit: 'ecriture', tag });
  const look = await winLook(page);
  check(tag + 'le texte d\'avant (« Aucune ancienne version pour l\'instant… ») et pas la phrase de la lectrice', !!look && look.emptyText.startsWith(FR.usual) && look.emptyText.indexOf('Seuls') === -1, look && look.emptyText);
  check(tag + '« Nommer… » est actif avec son info-bulle d\'avant', !!look && look.nameDisabled === false && look.nameTitle.indexOf(FR.hint) === 0, look && look.nameTitle);
  check(tag + 'la fenêtre tient dans 700x400, rien ne défile', !!look && inViewport(look, look.box) && inViewport(look, look.actions) && look.boxOver <= 1 && look.pageScroll === 0 && look.buttons.every(b => b.onTop), look);
  check(tag + 'GFS a reçu UN appel `origines`', (await calls(page)).length === 1, await calls(page));
  await page.context().close();
}

// 4) un GFS d'avant l'appel.
{
  console.log('\n== français clair : un GFS d\'avant l\'appel `origines` ==');
  const tag = 'GFS d\'avant : ';
  const { page } = await historyWindow({ lang: 'fr', theme: 'light', droit: null, tag });
  const look = await winLook(page);
  check(tag + 'le texte d\'avant, « Nommer… » actif, aucune phrase de lectrice', !!look && look.emptyText.startsWith(FR.usual) && look.nameDisabled === false && look.emptyText.indexOf('Seuls') === -1, look && { text: look.emptyText, nom: look.nameDisabled });
  check(tag + 'l\'appel a bien été fait (GFS_INCONNU), sans rien montrer à la personne', (await calls(page)).length === 1, await calls(page));
  await page.context().close();
}

await t.finish();
