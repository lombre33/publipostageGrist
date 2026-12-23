#!/usr/bin/env node
// La ligne du NOM en tête de la barre d'une variable du document (js/floating-toolbars.js:syncNameRow, css/variable-actions.css) à la VRAIE souris et au vrai clavier, dans le panneau de Grist d'Antoine
// (700x400, cadre isolé de GFS), clair, sombre et anglais.
// Demande d'Antoine (15/12) : « quand les colonnes d'un tableau ne permettent pas de lire/écrire les variables, propose-moi qqch pour les lire et surtout les écrire/modifier ». Dans une case de ~95 px la
// pastille ne montre que « #…ancement » (le milieu du nom est coupé, js/editor-nodes.js:splitBadgeView : un seul trait, éditeur = Lecture = PDF) ; il a choisi la piste B : le NOM ENTIER dans la barre de la
// variable, avec « Autre colonne… » (le choix de colonne de « Colonne… », js/variable-column.js, offert aussi sur une variable saine). Ce que la suite de la page ne voit pas :
//  1) LE NOM ENTIER : clic sur la pastille coupée d'une case, la barre montre « #Projets.Taux_d_avancement » en entier, la pastille reste coupée et ne bouge pas (la case ne change pas de taille) ;
//  2) LA BARRE TIENT DANS LE PANNEAU : un nom de 110 signes passe à la ligne dans la barre, qui reste dans les 700 x 400 ; ses boutons restent atteignables (rien ne les recouvre) ; cliquer le nom ne ferme pas la barre ;
//  3) « AUTRE COLONNE… » : un vrai clic ouvre la liste, une frappe et Entrée changent la colonne, le texte « Avant » / « Après » reste, un seul Annuler rend l'ancienne colonne ;
//  4) UNE VARIABLE CASSÉE : le nom est en rouge, « Autre colonne… » n'y est PAS (c'est « Colonne… », déjà dans la barre, qui fait ce choix : pas deux fois la même chose) ;
//  5) CE QUI N'EN A PAS : un calcul n'a pas la ligne (et la retrouve en revenant à une variable, pas de reste d'une sélection à l'autre) ;
//  6) CLAIR, SOMBRE, ANGLAIS : le nom se lit (≥ 4,5:1), le bouton et le nom accessible parlent anglais.
// VAR_NAME_ROW_SHOTS=<dossier> y range une capture par étape (à regarder - aucune vérification n'en dépend). Lancé par run-headless.mjs (groupe Node « varNameRowMouse », cf. NODE_SCRIPTS), ou seul :
// node dev-tests/verify-var-name-row-mouse.mjs
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { start, seedModels, contrastOf } from './gfs-page.mjs';

const t = await start({ name: 'verify-var-name-row-mouse', port: Number(process.env.VAR_NAME_ROW_PORT || 9561) });
const { check } = t;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SHOTS = process.env.VAR_NAME_ROW_SHOTS || '';
if (SHOTS) await mkdir(SHOTS, { recursive: true });
const FRAME = [700, 400];
const TABLE = 'Projets';
const LONG = 'Adresse_postale_complete_du_client_avec_tous_les_complements_et_le_bureau_distributeur_final_de_livraison';
const SEED = seedModels();

async function prepare(app) {
  await app.evaluate(async ({ table, long }) => {
    const stub = window.__gristStub;
    stub.setViewRows(null);
    stub.setVariables(table, { Nom: 'Text', Taux_d_avancement: 'Numeric', Budget_des_programmes: 'Numeric', Statut: 'Text', [long]: 'Text' });
    stub.setRows(table, [{ id: 1, Nom: 'Réfection du toit', Taux_d_avancement: 0.35, Budget_des_programmes: 180000, Statut: 'En cours', [long]: 'Rue du Port' }]);
    await GristAPI.refreshSchema();
    stub.fireRecord({ id: 1, Nom: 'Réfection du toit', Taux_d_avancement: 0.35, Budget_des_programmes: 180000, Statut: 'En cours', [long]: 'Rue du Port' }, table);
  }, { table: TABLE, long: LONG });
  await sleep(300);
}
const badge = (column, extra) => `<span class="var-badge" data-table="${TABLE}" data-column="${column}" data-key="${TABLE}.${column}"${extra || ''}></span>`;
const cell = (width, inner) => `<td colwidth="${width}"><p>${inner}</p></td>`;
const DOC = '<p>Suivi</p><table><tbody>'
  + '<tr>' + cell(95, 'Avancement') + cell(95, 'Adresse') + cell(95, 'Programmes') + '</tr>'
  + '<tr>' + cell(95, badge('Taux_d_avancement', ' data-before="~" data-after=" %"')) + cell(95, badge(LONG)) + cell(95, badge('Budget_des_programmes')) + '</tr>'
  + '</tbody></table><p>Fin</p>';
const setHtml = async (app, html) => { await app.evaluate(h => { Editor.setHTML(h); const box = document.getElementById('editor-container'); if (box) box.scrollTop = 0; }, html); await sleep(500); };
const BAR = '.v2-varfmt-toolbar.visible';
const rectOf = (app, selector, index = 0) => app.evaluate(([sel, n]) => {
  const el = document.querySelectorAll(sel)[n];
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height } : null;
}, [selector, index]);
const centerOf = r => ({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 });
const inFrame = r => !!r && r.left >= -0.5 && r.top >= -0.5 && r.right <= FRAME[0] + 0.5 && r.bottom <= FRAME[1] + 0.5;
const badgeKeys = app => app.evaluate(() => Array.from(document.querySelectorAll('.tiptap span.var-badge')).map(b => b.getAttribute('data-key')));
async function shot(page, name) { if (SHOTS) await page.screenshot({ path: join(SHOTS, name + '.png') }); }
// Clic sur la pastille `index` du document (le milieu de sa boîte), puis attente de la barre.
async function clickBadge(page, app, index) {
  const r = await rectOf(app, '.tiptap span.var-badge', index);
  const c = centerOf(r);
  await page.mouse.click(c.x, c.y);
  await app.waitForFunction(sel => !!document.querySelector(sel), BAR, { timeout: 3000 }).catch(() => {});
  await sleep(350);
  return r;
}
const barState = app => app.evaluate(() => {
  const bar = document.querySelector('.v2-varfmt-toolbar.visible');
  if (!bar) return null;
  const row = bar.querySelector('[data-var-name]');
  const text = bar.querySelector('[data-role="var-name"]');
  const pick = bar.querySelector('[data-action="var-pick-column"]');
  const column = bar.querySelector('[data-action="var-column"]');
  const box = el => { if (!el) return null; const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height }; };
  return {
    rowShown: !!row && !row.hidden && row.getClientRects().length > 0, name: text ? text.textContent : null, nameLabel: text ? text.getAttribute('aria-label') : null, broken: !!text && text.classList.contains('is-broken'),
    pickShown: !!pick && !pick.hidden && pick.getClientRects().length > 0, pickText: pick ? pick.textContent : null, pickTitle: pick ? pick.title : null,
    columnShown: !!column && !column.hidden && column.getClientRects().length > 0,
    bar: box(bar), rowBox: box(row), nameBox: box(text), pickBox: box(pick), nameOverflows: !!text && text.scrollWidth > text.clientWidth + 1,
    // La rangée des actions (tout ce qui n'est pas la ligne du nom) : sa hauteur, et la place de chacun de ses boutons - une seule ligne de 36 px, la ligne du nom est AU-DESSUS (choix d'Antoine du 15/12 : « 2 lignes à 700 px »).
    actionsHeight: row && !row.hidden ? Math.round(bar.getBoundingClientRect().height - (row.getBoundingClientRect().height + (parseFloat(getComputedStyle(row).marginBottom) || 0) + (parseFloat(getComputedStyle(bar).rowGap) || 0))) : null,
    actionTops: Array.from(new Set(Array.from(bar.querySelectorAll('button, select')).filter(el => !el.closest('[data-var-name]') && el.getClientRects().length > 0).map(el => Math.round(el.getBoundingClientRect().top)))),
  };
});
// Ce qui se trouve vraiment au premier plan au centre d'un bouton de la barre.
const reachable = (app, selector) => app.evaluate(sel => {
  const el = document.querySelector(sel);
  if (!el || !el.getClientRects().length) return false;
  const r = el.getBoundingClientRect();
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !!top && (top === el || el.contains(top));
}, selector);
const geometry = app => app.evaluate(() => {
  const td = Array.from(document.querySelectorAll('.tiptap td'));
  const b = Array.from(document.querySelectorAll('.tiptap span.var-badge'));
  const px = n => Math.round(n * 10) / 10;
  return { cells: td.map(c => { const r = c.getBoundingClientRect(); return [px(r.left), px(r.top), px(r.width), px(r.height)]; }), badges: b.map(e => { const r = e.getBoundingClientRect(); return [px(r.left), px(r.top), px(r.width), px(r.height)]; }) };
});

const ctx = await t.openPage({ framed: true, seed: SEED, lang: 'fr', stub: { barre: null } });
const { page, app } = ctx;
await prepare(app);

// 1) Le nom entier d'une pastille coupée.
console.log('\n1) Le nom entier, case de 95 px');
await setHtml(app, DOC);
{
  const before = await geometry(app);
  const keys = await badgeKeys(app);
  const cut = await app.evaluate(() => { const b = document.querySelectorAll('.tiptap span.var-badge')[0]; const head = b.querySelector('.var-badge-head'); const tail = b.querySelector('.var-badge-tail'); return { head: head.scrollWidth > head.clientWidth, shown: b.textContent }; });
  check('1) les trois pastilles sont dans leur case', keys.length === 3 && keys[0] === TABLE + '.Taux_d_avancement', keys);
  check('1) la pastille de la case étroite est bien coupée (début rogné par « … »)', cut.head, cut);
  await clickBadge(page, app, 0);
  await shot(page, '1-nom-entier');
  const s = await barState(app);
  check('1) la barre de la variable est ouverte et montre la ligne du nom', !!s && s.rowShown, s);
  check('1) le nom est entier : « #Projets.Taux_d_avancement »', !!s && s.name === '#' + TABLE + '.Taux_d_avancement', s && s.name);
  check('1) le nom accessible dit « Variable : … » en français', !!s && s.nameLabel === 'Variable : #' + TABLE + '.Taux_d_avancement', s && s.nameLabel);
  check('1) « Autre colonne… » est là, avec son info-bulle', !!s && s.pickShown && s.pickText === 'Autre colonne…' && /autre colonne/i.test(s.pickTitle || ''), s);
  check('1) la barre reste dans le panneau de 700 x 400', !!s && inFrame(s.bar), s && s.bar);
  check('1) la rangée des actions garde UNE seule ligne de 36 px sous la ligne du nom', !!s && s.actionsHeight === 36 && s.actionTops.length === 1 && s.rowBox.bottom <= s.actionTops[0], s && { actionsHeight: s.actionsHeight, actionTops: s.actionTops, rowBottom: s.rowBox && s.rowBox.bottom });
  check('1) le nom tient dans sa ligne (rien ne déborde sur le côté)', !!s && !!s.nameBox && !s.nameOverflows && s.nameBox.left >= s.bar.left - 0.5 && s.nameBox.right <= s.bar.right + 0.5, s);
  const after = await geometry(app);
  check('1) rien ne bouge dans le tableau : cases et pastilles gardent leur place et leur taille', JSON.stringify(before) === JSON.stringify(after), { before, after });
  check('1) « Condition d\'affichage » (ligne des actions) reste atteignable : rien ne la recouvre', await reachable(app, BAR + ' [data-action="var-condition"]'));
  check('1) « Autre colonne… » est atteignable', await reachable(app, BAR + ' [data-action="var-pick-column"]'));
  // Un clic sur le nom ne ferme pas la barre et garde la pastille choisie.
  const name = await rectOf(app, BAR + ' [data-role="var-name"]');
  const c = centerOf(name);
  await page.mouse.click(c.x, c.y);
  await sleep(300);
  const kept = await barState(app);
  const selected = await app.evaluate(() => { const sel = EditorCore.getEditor().state.selection; return sel.node ? sel.node.type.name : null; });
  check('1) cliquer le nom garde la barre ouverte et la pastille sélectionnée', !!kept && kept.rowShown && selected === 'varBadge', { kept: kept && kept.rowShown, selected });
}

// 2) Un nom de 110 signes.
console.log('\n2) Un nom de 110 signes');
{
  await clickBadge(page, app, 1);
  await shot(page, '2-nom-tres-long');
  const s = await barState(app);
  check('2) le nom de 110 signes est écrit en entier dans la barre', !!s && s.name === '#' + TABLE + '.' + LONG, s && s.name && s.name.length);
  check('2) il passe à la ligne : sa boîte est plus haute que celle d\'une ligne de texte', !!s && !!s.nameBox && s.nameBox.h > 30, s && s.nameBox);
  check('2) la barre d\'une variable sans format garde une largeur de 340 px au moins : le nom ne s\'écrit pas sur cinq lignes', !!s && s.bar.w >= 339.5 && !!s.nameBox && s.nameBox.h <= 80, s && { bar: s.bar.w, name: s.nameBox && s.nameBox.h });
  check('2) la barre reste dans le panneau de 700 x 400 malgré ses lignes en plus', !!s && inFrame(s.bar), s && s.bar);
  check('2) rien ne déborde de la ligne du nom', !!s && !!s.nameBox && !s.nameOverflows && s.nameBox.right <= s.bar.right + 0.5, s);
  check('2) « Autre colonne… » reste atteignable', await reachable(app, BAR + ' [data-action="var-pick-column"]'));
  check('2) « Condition d\'affichage » reste atteignable', await reachable(app, BAR + ' [data-action="var-condition"]'));
}

// 3) « Autre colonne… » : le choix, le texte gardé, un seul Annuler.
console.log('\n3) Autre colonne…');
await setHtml(app, DOC);
{
  await clickBadge(page, app, 0);
  const pick = await rectOf(app, BAR + ' [data-action="var-pick-column"]');
  const c = centerOf(pick);
  await page.mouse.click(c.x, c.y);
  await app.waitForFunction(() => !!document.getElementById('v2-var-column-search'), null, { timeout: 3000 }).catch(() => {});
  await sleep(300);
  const open = await app.evaluate(() => !!document.getElementById('v2-var-column-search'));
  check('3) un vrai clic sur « Autre colonne… » ouvre la liste des colonnes', open);
  await shot(page, '3-liste');
  // On cherche « Projets.Statut » et on clique sa ligne, comme une personne (« PpDepart.Statut », d'une autre table, ouvrirait la fenêtre de la clé).
  await page.keyboard.type('Projets.Statut', { delay: 30 });
  await sleep(300);
  const option = await app.evaluate(() => {
    const row = Array.from(document.querySelectorAll('#v2-var-column-search li.ss-option, .ss-panel li.ss-option')).find(li => li.textContent.trim() === 'Projets.Statut');
    if (!row) return null;
    const r = row.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  check('3) la recherche « Projets.Statut » trouve sa ligne', !!option, option);
  if (option) await page.mouse.click(option.x, option.y);
  await sleep(700);
  const keys = await badgeKeys(app);
  const kept = await app.evaluate(() => { const b = document.querySelector('.tiptap span.var-badge'); return { before: b.getAttribute('data-before'), after: b.getAttribute('data-after') }; });
  check('3) la variable prend la colonne choisie (« Projets.Statut »), les deux autres ne bougent pas', keys[0] === TABLE + '.Statut' && keys[1] === TABLE + '.' + LONG && keys[2] === TABLE + '.Budget_des_programmes', keys);
  check('3) son texte « Avant » (~) et « Après » ( %) est gardé', kept.before === '~' && kept.after === ' %', kept);
  await clickBadge(page, app, 0);
  const s = await barState(app);
  check('3) la barre montre aussitôt le nouveau nom', !!s && s.name === '#' + TABLE + '.Statut', s && s.name);
  await shot(page, '3-apres-choix');
  await app.evaluate(() => EditorCore.getEditor().view.focus());
  await page.keyboard.press('Control+z');
  await sleep(500);
  const undone = await badgeKeys(app);
  check('3) un seul Annuler rend l\'ancienne colonne', undone[0] === TABLE + '.Taux_d_avancement', undone);
}

// 4) Une variable cassée.
console.log('\n4) Une variable cassée');
await setHtml(app, `<p>Suivi</p><table><tbody><tr>${cell(95, 'Total')}</tr><tr>${cell(95, badge('Colonne_supprimee_dans_Grist'))}</tr></tbody></table>`);
{
  await clickBadge(page, app, 0);
  await shot(page, '4-cassee');
  const s = await barState(app);
  check('4) la barre montre le nom de la variable cassée', !!s && s.rowShown && s.name === '#' + TABLE + '.Colonne_supprimee_dans_Grist', s);
  check('4) le nom est rouge', !!s && s.broken, s);
  check('4) « Autre colonne… » n\'y est pas : « Colonne… », déjà dans la barre, fait ce choix (pas deux fois la même chose)', !!s && !s.pickShown && s.columnShown, s);
  const red = await contrastOf(app, BAR + ' [data-role="var-name"]');
  check('4) le nom rouge se lit (≥ 4,5:1)', red !== null && red >= 4.5, red);
}

// 5) Un calcul n'a pas la ligne ; elle revient avec une variable.
console.log('\n5) Un calcul');
await setHtml(app, `<p>Suivi</p><table><tbody><tr>${cell(95, '<span class="calc-badge" data-formula="1+1"></span>')}${cell(95, badge('Nom'))}</tr></tbody></table>`);
{
  const calcRect = await rectOf(app, '.tiptap span.calc-badge');
  const cc = centerOf(calcRect);
  await page.mouse.click(cc.x, cc.y);
  await sleep(500);
  let s = await barState(app);
  check('5) la barre d\'un calcul n\'a pas la ligne du nom', !!s && !s.rowShown, s);
  await clickBadge(page, app, 0);
  s = await barState(app);
  check('5) la barre d\'une variable choisie ensuite la retrouve', !!s && s.rowShown && s.name === '#' + TABLE + '.Nom', s);
  await page.mouse.click(cc.x, cc.y);
  await sleep(500);
  s = await barState(app);
  check('5) et un calcul choisi après une variable la perd (pas de reste de la sélection d\'avant)', !!s && !s.rowShown, s);
}

// 6) Clair, sombre, anglais.
console.log('\n6) Clair, sombre, anglais');
await setHtml(app, DOC);
{
  await clickBadge(page, app, 0);
  const light = await contrastOf(app, BAR + ' [data-role="var-name"]');
  check('6) clair : le nom se lit (≥ 4,5:1)', light !== null && light >= 4.5, light);
  const lightBtn = await contrastOf(app, BAR + ' [data-action="var-pick-column"]');
  check('6) clair : « Autre colonne… » se lit (≥ 4,5:1)', lightBtn !== null && lightBtn >= 4.5, lightBtn);
}
await ctx.context.close();
for (const scheme of ['dark']) {
  const dark = await t.openPage({ framed: true, seed: SEED, lang: 'fr', stub: { barre: null }, colorScheme: scheme });
  await prepare(dark.app);
  await setHtml(dark.app, DOC);
  await clickBadge(dark.page, dark.app, 0);
  await shot(dark.page, '6-sombre');
  const s = await barState(dark.app);
  const name = await contrastOf(dark.app, BAR + ' [data-role="var-name"]');
  const btn = await contrastOf(dark.app, BAR + ' [data-action="var-pick-column"]');
  check('6) sombre : la ligne du nom est là et dans le panneau', !!s && s.rowShown && inFrame(s.bar), s && s.bar);
  check('6) sombre : le nom se lit (≥ 4,5:1)', name !== null && name >= 4.5, name);
  check('6) sombre : « Autre colonne… » se lit (≥ 4,5:1)', btn !== null && btn >= 4.5, btn);
  await dark.context.close();
}
{
  const en = await t.openPage({ framed: true, seed: SEED, lang: 'en', stub: { barre: null, langue: 'en' } });
  await prepare(en.app);
  await setHtml(en.app, DOC);
  await clickBadge(en.page, en.app, 0);
  await shot(en.page, '6-anglais');
  const s = await barState(en.app);
  check('6) anglais : « Other column… » et « Variable: … »', !!s && s.pickText === 'Other column…' && s.nameLabel === 'Variable: #' + TABLE + '.Taux_d_avancement', s);
  check('6) anglais : la barre reste dans le panneau', !!s && inFrame(s.bar), s && s.bar);
  await en.context.close();
}

await t.finish();
