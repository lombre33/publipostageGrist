#!/usr/bin/env node
// Le menu « + » en deux colonnes, « Créer » et « Importer », au VRAI survol et au VRAI clic, à 700x400 (le panneau de Grist) : audit d'interface du 23/12, changement n° 8, validé par le porteur.
// Avant : douze lignes dans une seule colonne de 374 px qui défilait dans un panneau de 400 ; la dernière, la galerie de modèles, était sous le bord et ne se voyait qu'à la molette.
//   1) deux colonnes titrées « Créer » et « Importer », six lignes chacune, dans l'ordre de la maquette ; « Importer » à droite de « Créer », « Créer » sous le bouton ;
//   2) les douze lignes sont entières dans le panneau, sans texte coupé, atteignables à la souris, lisibles (>= 4,5:1) ; le menu ne défile plus et finit avant le bas du panneau ;
//   3) rien n'a disparu : les douze lignes d'avant sont là, avec leur identifiant ;
//   4) un vrai clic sur « À partir d'un modèle… » ouvre la galerie ; un vrai clic sur « Un Markdown… » ouvre le choix du fichier ; un vrai clic sur « Nouvel email » crée un email ;
//   5) en français clair puis en anglais sombre ; aucune erreur de page.
// Lancé par run-headless.mjs (groupe Node « newMenuMouse », cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-new-menu-mouse.mjs
import { open, stopServer, sleep, center, hoverRow, clickHoverRow } from './load-lib.mjs';

const PORT = Number(process.env.NEW_MENU_PORT || 9046);
const SPEC = { tables: [{ id: 'PbClients', rows: 2, columns: [{ id: 'Nom', type: 'Text' }] }] };
const MENU = '#btn-new';
const FLYOUT = '#v2-new-template-flyout';
const CREATE = ['v2-btn-new-document', 'v2-btn-new-email', 'v2-btn-new-macro', 'v2-btn-new-presentation', 'v2-btn-new-grid', 'v2-btn-new-from-template'];
const IMPORT = ['v2-btn-import-docx', 'v2-btn-import-xlsx', 'v2-btn-import-pptx', 'v2-btn-import-odf', 'v2-btn-import-md', 'v2-btn-import-html'];
const WORDS = {
  fr: { titles: ['Créer', 'Importer'], create: ['Nouveau document', 'Nouvel email', 'Nouveau macro-modèle', 'Nouvelle présentation', 'Nouvelle grille', 'À partir d’un modèle…'],
    import: ['Un Word…', 'Un Excel…', 'Un PowerPoint…', 'Un OpenDocument…', 'Un Markdown…', 'Un HTML…'] },
  en: { titles: ['Create', 'Import'], create: ['New document', 'New email', 'New macro template', 'New presentation', 'New grid', 'From a template…'],
    import: ['From Word…', 'From Excel…', 'From PowerPoint…', 'From OpenDocument…', 'From Markdown…', 'From HTML…'] },
};

let total = 0, failures = 0;
function check(name, pass, notes) {
  total++;
  if (pass) console.log('  ok   - ' + name);
  else { failures++; console.log('  FAIL - ' + name + (notes !== undefined ? ' (' + JSON.stringify(notes) + ')' : '')); }
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const realErrors = w => w.errors.filter(e => !/Failed to load resource|ERR_TUNNEL|net::ERR_/.test(e));
const parkMouse = async page => { await page.mouse.move(690, 390, { steps: 3 }); await sleep(350); };

// Ce que le menu montre, lu dans la page : ses colonnes (titre, lignes), la place de chaque ligne, ce qui la recouvre, le contraste de son texte.
const menuState = page => page.evaluate((sel) => {
  const opaque = el => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c; } return 'rgb(255, 255, 255)'; };
  const lum = c => {
    const [r, g, b] = (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => { const la = lum(a), lb = lum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
  const menu = document.querySelector(sel);
  const box = el => { const r = el.getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) }; };
  const rowState = (el) => {
    const r = el.getBoundingClientRect();
    const shown = r.width > 0 && r.height > 0;
    const top = shown ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
    return {
      id: el.id, text: el.textContent.trim(), ...box(el), shown, inside: shown && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight - 4, reachable: !!top && el.contains(top),
      cut: el.scrollWidth > el.clientWidth + 1, greyed: el.classList.contains('v2-hover-row-disabled'), contrast: Math.round(ratio(getComputedStyle(el).color, opaque(el)) * 100) / 100,
    };
  };
  const columns = Array.from(menu.querySelectorAll(':scope > .v2-menu-col')).map(col => ({
    title: (col.querySelector('.v2-hover-flyout-label') || { textContent: '' }).textContent.trim(), ...box(col), rows: Array.from(col.querySelectorAll('.v2-hover-row')).map(rowState),
  }));
  const loose = Array.from(menu.querySelectorAll('.v2-hover-row')).filter(r => !r.closest('.v2-menu-col')).map(rowState);
  const button = document.getElementById('btn-new').getBoundingClientRect();
  return { open: menu.getBoundingClientRect().width > 0, ...box(menu), scrolls: menu.scrollHeight > menu.clientHeight + 1, panel: innerHeight, columns, loose, button: { left: Math.round(button.left), right: Math.round(button.right) } };
}, FLYOUT);

async function menu(page, lang, tag) {
  const W = WORDS[lang];
  console.log(`\n[${tag}] Le menu « + » en deux colonnes`);
  await hoverRow(page, MENU, '#v2-btn-new-document');
  const state = await menuState(page);
  const [create, imports] = [state.columns[0] || { rows: [] }, state.columns[1] || { rows: [] }];
  const rows = [...create.rows, ...imports.rows, ...state.loose];
  check(`${tag} : deux colonnes, titrées « ${W.titles[0]} » et « ${W.titles[1]} »`, state.open && state.columns.length === 2 && same(state.columns.map(c => c.title), W.titles), state.columns.map(c => c.title));
  check(`${tag} : « ${W.titles[0]} » porte six lignes, dans cet ordre (${W.create.join(', ')}) : la galerie de modèles est la sixième`, same(create.rows.map(r => r.text), W.create) && same(create.rows.map(r => r.id), CREATE), create.rows.map(r => r.text));
  check(`${tag} : « ${W.titles[1]} » porte six lignes, dans cet ordre (${W.import.join(', ')}) : aucune ne redit « ${W.titles[1]} »`, same(imports.rows.map(r => r.text), W.import) && same(imports.rows.map(r => r.id), IMPORT), imports.rows.map(r => r.text));
  check(`${tag} : rien n'a disparu : les douze lignes d'avant sont dans le menu, chacune avec son identifiant`, rows.length === 12 && [...CREATE, ...IMPORT].every(id => rows.some(r => r.id === id)), rows.map(r => r.id));
  check(`${tag} : dans chaque colonne les lignes se suivent de haut en bas ; « ${W.titles[1]} » est à droite de « ${W.titles[0]} », qui est sous le bouton « + »`,
    [create, imports].every(col => col.rows.every((r, i) => i === 0 || r.top >= col.rows[i - 1].bottom - 1)) && imports.left >= create.right - 1 && create.left <= state.button.left + 8 && create.right >= state.button.right - 1,
    { create: [create.left, create.right], imports: [imports.left, imports.right], button: state.button });
  check(`${tag} : le menu tient dans le panneau 700x400 SANS défiler (avant : une colonne de 374 px qui défilait, la dernière ligne sous le bord) : il finit avant le bas, avec 4 px de marge au moins`,
    !state.scrolls && state.bottom <= state.panel - 4 && state.right <= 700, { bottom: state.bottom, right: state.right, scrolls: state.scrolls, panel: state.panel });
  check(`${tag} : les douze lignes sont entières dans le panneau, sans texte coupé, atteignables à la souris sans molette`,
    rows.length === 12 && rows.every(r => r.shown && r.inside && r.reachable && !r.cut), rows.filter(r => !(r.shown && r.inside && r.reachable && !r.cut)).map(r => ({ id: r.id, bottom: r.bottom, reachable: r.reachable, cut: r.cut })));
  check(`${tag} : le texte des douze lignes est lisible (>= 4,5:1), lignes grisées comprises`, rows.length === 12 && rows.every(r => r.contrast >= 4.5), rows.filter(r => r.contrast < 4.5).map(r => ({ id: r.id, contrast: r.contrast, greyed: r.greyed })));

  // La souris va de la colonne « Créer » à la dernière ligne de la colonne « Importer » sans que le menu se ferme.
  await hoverRow(page, MENU, '#v2-btn-import-html');
  const hovered = await page.evaluate(() => ({ row: document.getElementById('v2-btn-import-html').matches(':hover'), open: document.getElementById('v2-new-template-flyout').getBoundingClientRect().width > 0 }));
  check(`${tag} : la souris atteint « ${W.import[5]} », dernière ligne de la seconde colonne, menu toujours ouvert`, hovered.row && hovered.open, hovered);
  await parkMouse(page);

  // En biais : du bouton « + » à la première ligne de la colonne « Importer », en ligne droite, à la vitesse d'une main. Le chemin sort du bouton par son côté droit et frôle le bouton
  // Enregistrer, qui a son propre menu : le menu « + » doit être encore là à l'arrivée (bien après son délai de grâce : il tient alors par le survol), et celui d'Enregistrer ne s'est pas ouvert.
  const from = await center(page, MENU);
  await page.mouse.move(from.x - 25, from.y); await page.mouse.move(from.x, from.y, { steps: 4 }); await sleep(600);
  const to = await center(page, '#v2-btn-import-docx');
  for (let i = 1; i <= 16; i++) { await page.mouse.move(from.x + (to.x - from.x) * i / 16, from.y + (to.y - from.y) * i / 16); await sleep(18); }
  await sleep(550);
  const diagonal = await page.evaluate(() => ({
    row: document.getElementById('v2-btn-import-docx').matches(':hover'), open: document.getElementById('v2-new-template-flyout').getBoundingClientRect().width > 0,
    saveMenu: document.getElementById('v2-save-flyout').getBoundingClientRect().width > 0, held: document.querySelectorAll('.v2-hover-held').length,
  }));
  check(`${tag} : en biais du bouton « + » à « ${W.import[0]} » (première ligne de la seconde colonne, en frôlant Enregistrer) : le menu est resté ouvert, celui d'Enregistrer ne s'est pas ouvert`,
    diagonal.row && diagonal.open && !diagonal.saveMenu && diagonal.held === 0, diagonal);
  // Et qui VEUT le menu Enregistrer l'a : du bouton « + » au bouton Enregistrer, la souris s'y arrête, son menu s'ouvre (après une courte attente) et le menu « + » se ferme.
  await parkMouse(page);
  await page.mouse.move(from.x - 25, from.y); await page.mouse.move(from.x, from.y, { steps: 4 }); await sleep(600);
  const save = await center(page, '#btn-save');
  await page.mouse.move(save.x, save.y, { steps: 5 });
  await sleep(700);
  const toSave = await page.evaluate(() => ({
    saveMenu: document.getElementById('v2-save-flyout').getBoundingClientRect().width > 0, newMenu: document.getElementById('v2-new-template-flyout').getBoundingClientRect().width > 0,
    expanded: document.getElementById('btn-save').getAttribute('aria-expanded'), held: document.querySelectorAll('.v2-hover-held').length,
  }));
  check(`${tag} : du bouton « + » au bouton Enregistrer, la souris arrêtée dessus : le menu Enregistrer s'ouvre et le menu « + » se ferme`, toSave.saveMenu && !toSave.newMenu && toSave.expanded === 'true' && toSave.held === 0, toSave);
  await parkMouse(page);

  // Les lignes font ce qu'elles faisaient : la galerie, le choix d'un fichier, un nouvel email.
  await clickHoverRow(page, MENU, '#v2-btn-new-from-template');
  await sleep(700);
  const gallery = await page.evaluate(() => { const m = document.getElementById('template-gallery-modal'); return !!m && m.getBoundingClientRect().width > 0; });
  check(`${tag} : un vrai clic sur « ${W.create[5]} » ouvre la galerie de modèles`, gallery);
  await page.keyboard.press('Escape');
  await sleep(400);
  await parkMouse(page);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 8000 }).catch(() => null), clickHoverRow(page, MENU, '#v2-btn-import-md')]);
  check(`${tag} : un vrai clic sur « ${W.import[4]} » ouvre le choix du fichier à importer`, !!chooser);
  await parkMouse(page);
  await clickHoverRow(page, MENU, '#v2-btn-new-email');
  await sleep(900);
  // Un document en cours non enregistré peut demander quoi en faire : on ne l'enregistre pas.
  const discard = await page.evaluate(() => {
    const ov = document.getElementById('pp-dialog-modal');
    if (!ov || !(ov.getBoundingClientRect().width > 0)) return null;
    const button = Array.from(ov.querySelectorAll('.pp-modal-actions button')).filter(b => !b.hidden).find(b => /^(Ne pas enregistrer|Don’t save)$/.test(b.textContent));
    if (!button) return null;
    const r = button.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  });
  if (discard) { await page.mouse.click(...discard); await sleep(900); }
  const email = await page.evaluate(() => { const row = document.getElementById('v2-email-fields-row'); return !!row && !row.hidden && row.getBoundingClientRect().height > 0; });
  check(`${tag} : un vrai clic sur « ${W.create[1]} » crée un email (ses champs sont montrés)`, email);
  await parkMouse(page);
  const closed = await page.evaluate(() => document.getElementById('v2-new-template-flyout').getBoundingClientRect().width === 0);
  check(`${tag} : la souris partie, le menu est refermé`, closed);
}

let w = null;
try {
  w = await open({ spec: SPEC, port: PORT, settleMs: 1500 });
  await menu(w.page, 'fr', 'français, clair');
  check('aucune erreur de page (passe française)', realErrors(w).length === 0, realErrors(w));
  await w.close();
  w = await open({ spec: SPEC, port: PORT, settleMs: 1500, theme: 'dark', lang: 'en' });
  await menu(w.page, 'en', 'anglais, sombre');
  check('aucune erreur de page (passe anglaise)', realErrors(w).length === 0, realErrors(w));
  await w.close();
  w = null;
} catch (e) {
  check('le script va jusqu\'au bout', false, String(e && e.stack || e).split('\n').slice(0, 4).join(' | '));
} finally {
  if (w) await w.close();
  await stopServer();
}
console.log('\n' + (total - failures) + '/' + total + ' passés');
process.exit(failures ? 1 : 0);
