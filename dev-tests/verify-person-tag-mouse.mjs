#!/usr/bin/env node
// Taguer une personne dans un commentaire (consigne 113 de GFS, point 2 ; contrats de GFS 11.18 points 5 à 7 et 5.4 point 16 ; kit 0.32.0 : GfsLink.choosePerson), à la vraie souris et au vrai clavier, à la taille du panneau Grist
// (700x400). Un GFS simulé (dev-tests/gfs-stub.js, adresse `?gfs=0`, réglage `personnes`) rend la personne que le test pose à l'appel `choisirPersonne` ; le faux Grist (dev-tests/grist-stub.js) garde la table des commentaires :
// ce script lit ce que la personne voit ET ce qui part dans le document. Le vrai lecteur du kit (kit/js/person-message.js, par la carte d'importation de la page) lit la réponse de GFS.
//  1) « @ » TAPÉ EN DÉBUT DE MOT dans la zone d'un fil : GFS reçoit UN appel `choisirPersonne` (titre « Taguer une personne », ou « Tag a person ») ; la personne choisie remplace le « @ » par `@[Nom](adresse)` suivi d'une espace, le
//     curseur après ; la suite se tape normalement ; le message publié garde ce texte dans la table ; la fenêtre du fil le montre en pastille (le nom, l'adresse en info-bulle, le « @ » dessiné à part), le volet des commentaires
//     en « @Nom » ; Ctrl + Z défait le tag d'un coup ;
//  2) CE QUI NE TAGUE PAS : « Annuler » (réponse `null`) laisse le « @ » du texte ; un « @ » au milieu d'un mot (une adresse), un « @ » collé et un « @ » tapé hors de GFS n'appellent rien ; GFS qui refuse (`GFS_REFUSE`) ou qui ne
//     connaît pas le geste (un GFS d'avant) ou échoue laisse le « @ » ET la phrase sous la zone le dit (consigne GFS 124, « jamais d'impasse » : la console seule ne suffit pas) ; une personne sans adresse utilisable (vide, avec une espace ou une
//     parenthèse) n'est pas taguée, la phrase sous la zone le dit (elle part à la frappe suivante) et le bouton « Choisir une autre personne » refait le choix pour le MÊME « @ » (vraie souris, puis le clavier) ;
//  3) LA FORME DU TAG : un nom avec `[`, `]` ou des parenthèses, un nom de plus de 80 signes, une personne sans nom (l'adresse en tient lieu), une espace insécable ou un retour à la ligne dans le nom : le tag se relit toujours en entier ;
//  4) UN SEUL CHOIX À LA FOIS : un second « @ » tapé pendant que la fenêtre de GFS est ouverte n'ouvre rien ; le texte tapé pendant ce temps est gardé ;
//  5) LE TEXTE EST DU TEXTE : un message qui contient du HTML ne crée aucun élément (la pastille est la seule balise) ;
//  6) clair, sombre, français et anglais : le texte de la pastille se lit (4,5:1 au moins) et tient dans la fenêtre.
// Lancé par run-headless.mjs (groupe Node "personTagMouse", cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-person-tag-mouse.mjs
import { start, seedModels } from './gfs-page.mjs';

const t = await start({ name: 'verify-person-tag-mouse', port: Number(process.env.PERSON_TAG_PORT || 9105) });
const { check } = t;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const WHAT = id => ({ fichier: { id: String(id), type: 'modele' }, type: '', dossier: '', raison: 'explorateur' });
const JEANNE = { nom: 'Jeanne Martin', email: 'jeanne.martin@exemple.fr', titre: 'Cheffe de service', telephone: '', annuaire: 'Direction' };
const TAG_JEANNE = '@[Jeanne Martin](jeanne.martin@exemple.fr)';
const AREA = '#v2-comment-popup .v2-comment-popup-reply';
const TABLE = 'Publipostage_Commentaires';
const FAILED = { fr: 'Le choix d’une personne n’a pas abouti : Grist Factory Suite n’a pas répondu ou ne l’a pas permis. Le « @ » reste du texte.', en: 'Choosing a person did not work: Grist Factory Suite did not answer or did not allow it. The “@” stays as text.' };
const AGAIN = { fr: 'Choisir une autre personne', en: 'Choose another person' };
const NOBODY = { nom: 'Paul Sansadresse', email: '' };
const SHOTS = process.env.PP_SHOTS || '';
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

const boxOf = (page, selector) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
}, selector);
const waitPopup = (page, shown = true) => page.waitForFunction((want) => { const b = document.getElementById('v2-comment-popup'); return (!!b && getComputedStyle(b).display !== 'none') === want; }, shown, { timeout: 10000 });
const areaValue = page => page.evaluate(sel => { const a = document.querySelector(sel); return a ? a.value : null; }, AREA);
const caret = page => page.evaluate(sel => { const a = document.querySelector(sel); return a ? [a.selectionStart, a.selectionEnd, a.value.length] : null; }, AREA);
const calls = page => page.evaluate(() => (window.__gfsStub ? window.__gfsStub.personnesAppels.slice() : null));
const rowsOf = page => page.evaluate((TABLE) => {
  const table = window.__gristStub.state.rows[TABLE];
  if (!table) return [];
  return table.id.map((id, i) => { const row = { id }; Object.keys(table).forEach((k) => { if (k !== 'id') row[k] = table[k][i]; }); return row; });
}, TABLE);
const setPeople = (page, setting) => page.evaluate((s) => { window.__gfsStub.personnes = s; }, setting);
const note = page => page.evaluate(() => { const n = document.querySelector('#v2-comment-popup .pp-person-tag-note'); return n ? n.textContent : null; });
// Le bouton « Choisir une autre personne » de la phrase (null quand il n'y est pas) : ce que la personne voit et où cliquer.
const againButton = page => page.evaluate(() => {
  const b = document.querySelector('#v2-comment-popup .pp-person-tag-note .pp-person-tag-again');
  if (!b) return null;
  const r = b.getBoundingClientRect();
  return { label: b.textContent, tag: b.tagName, type: b.type, x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, right: r.right, top: r.top, bottom: r.bottom };
});
const sentenceOf = page => page.evaluate(() => { const n = document.querySelector('#v2-comment-popup .pp-person-tag-note .pp-person-tag-note-text'); return n ? n.textContent : null; });
const waitFailed = page => page.waitForFunction(() => !!document.querySelector('#v2-comment-popup .pp-person-tag-note'), null, { timeout: 5000 });
const waitAgain = page => page.waitForFunction(() => !!document.querySelector('#v2-comment-popup .pp-person-tag-note .pp-person-tag-again'), null, { timeout: 5000 });
// Un clic de vraie souris sur le bouton (la souris vient de la gauche, comme une main).
async function pressAgain(page) {
  const b = await againButton(page);
  if (!b) throw new Error('bouton « Choisir une autre personne » absent');
  await page.mouse.move(b.x - 40, b.y, { steps: 2 });
  await page.mouse.move(b.x, b.y, { steps: 3 });
  await page.mouse.click(b.x, b.y);
}
// Le rapport de contraste du texte d'un élément sur le premier fond opaque de ses parents (le bouton n'a pas de fond à lui).
const contrastUnder = (page, selector) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  if (!el) return null;
  const parse = (value) => { const m = /rgba?\(([^)]+)\)/.exec(value); return m ? m[1].split(',').slice(0, 3).map(Number) : null; };
  const lum = ([r, g, b]) => { const f = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  let bgEl = el; let bg = null;
  while (bgEl && !bg) { const css = getComputedStyle(bgEl).backgroundColor; const alpha = /rgba\([^)]*,\s*([\d.]+)\)$/.exec(css); const value = parse(css); if (value && !(alpha && Number(alpha[1]) === 0)) bg = value; else bgEl = bgEl.parentElement; }
  const fg = parse(getComputedStyle(el).color);
  if (!fg || !bg) return null;
  const a = lum(fg); const b = lum(bg);
  return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100;
}, selector);
const messages = page => page.evaluate(() => Array.from(document.querySelectorAll('#v2-comment-popup .v2-comment-popup-message .v2-comment-popup-text')).map(m => ({
  text: m.textContent, html: m.innerHTML,
  tags: Array.from(m.querySelectorAll('.pp-person-tag')).map(p => ({ name: p.textContent, title: p.title, email: p.getAttribute('data-person-email'), before: getComputedStyle(p, '::before').content, tag: p.tagName })),
  elements: m.querySelectorAll('*').length, overflow: m.scrollWidth > m.clientWidth + 1,
})));
// Le rapport de contraste du texte sur le fond d'un élément (couleurs de la page, avant tout mélange : la pastille a un fond opaque).
const contrastOf = (page, selector) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  if (!el) return null;
  const parse = (value) => { const m = /rgba?\(([^)]+)\)/.exec(value); return m ? m[1].split(',').slice(0, 3).map(Number) : null; };
  const lum = ([r, g, b]) => { const f = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const style = getComputedStyle(el);
  const fg = parse(style.color); const bg = parse(style.backgroundColor);
  if (!fg || !bg) return null;
  const a = lum(fg); const b = lum(bg);
  return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100;
}, selector);

// Un fil neuf sur le premier paragraphe du modèle ouvert (« Départ B ») : le paragraphe est sélectionné à la souris (trois clics), puis le bouton « Commenter » de la barre ; la zone du fil prend le focus.
async function newThread(page) {
  const p = await boxOf(page, '.tiptap p');
  await page.mouse.click(p.x, p.y, { clickCount: 3 });
  await sleep(120);
  const c = await boxOf(page, '#v2-btn-comment');
  await page.mouse.click(c.x, c.y);
  await waitPopup(page);
  await sleep(150);
}
async function focusArea(page) {
  const a = await boxOf(page, AREA);
  await page.mouse.click(a.x, a.y);
}
// « Publier » (la fenêtre agit au `mousedown`, un vrai clic suffit) ; attend que le message soit dans la liste.
async function post(page, count) {
  const b = await boxOf(page, '#v2-comment-popup .v2-comment-popup-post');
  await page.mouse.click(b.x, b.y);
  await page.waitForFunction(n => document.querySelectorAll('#v2-comment-popup .v2-comment-popup-message').length === n, count, { timeout: 10000 });
  await sleep(200);
}
const waitCalls = (page, n) => page.waitForFunction(count => window.__gfsStub.personnesAppels.length >= count, n, { timeout: 10000 });
const waitValue = (page, text) => page.waitForFunction(([sel, want]) => { const a = document.querySelector(sel); return !!a && a.value === want; }, [AREA, text], { timeout: 10000 });
// Vide la zone (sélection entière puis Suppr) : le prochain essai part d'un texte propre, le focus y reste.
async function clearArea(page) {
  await focusArea(page);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await sleep(80);
}
const open = async (opts = {}) => t.openPage(Object.assign({ seed: seedModels(), stub: { ouverture: WHAT(2), personnes: { reponse: JEANNE } } }, opts));

// ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
console.log('\n== Un « @ » en début de mot fait choisir une personne à GFS, et le message garde son tag ==');
{
  const { page } = await open();
  await newThread(page);
  await page.keyboard.type('Bonjour ');
  check('avant le « @ » : aucun appel à GFS', (await calls(page)).length === 0);
  await page.keyboard.type('@');
  await waitCalls(page, 1);
  const first = await calls(page);
  check('« @ » tapé en début de mot : GFS reçoit UN appel `choisirPersonne` (le titre de sa fenêtre, déjà traduit)', first.length === 1 && first[0].args.titre === 'Taguer une personne', JSON.stringify(first));
  await waitValue(page, `Bonjour ${TAG_JEANNE} `);
  check('la personne choisie remplace le « @ » par `@[Nom](adresse)`, suivi d\'une espace', (await areaValue(page)) === `Bonjour ${TAG_JEANNE} `, await areaValue(page));
  const where = await caret(page);
  check('le curseur est après le tag et son espace (la suite se tape tout de suite)', where[0] === where[2] && where[1] === where[2], JSON.stringify(where));
  const natives = await page.evaluate(() => document.querySelectorAll('dialog[open], .pp-person-window').length);
  check('l\'app ne pose aucune fenêtre à elle : celle de la personne est celle de GFS', natives === 0);
  await page.keyboard.type('pouvez-vous relire ?');
  check('la suite se tape après le tag, sans autre appel', (await areaValue(page)) === `Bonjour ${TAG_JEANNE} pouvez-vous relire ?` && (await calls(page)).length === 1, await areaValue(page));
  await post(page, 1);
  const rows = (await rowsOf(page)).filter(row => String(row.Texte || '').includes('@['));
  check('le message publié garde le tag tel que GFS le lit, dans le texte de la table des commentaires', rows.length === 1 && rows[0].Texte === `Bonjour ${TAG_JEANNE} pouvez-vous relire ?`, JSON.stringify(rows));
  const [shown] = await messages(page);
  check('la fenêtre du fil montre le tag en pastille : le nom, l\'adresse en info-bulle ; le texte lu ne porte ni crochets ni adresse', shown.tags.length === 1 && shown.tags[0].name === 'Jeanne Martin' && shown.tags[0].title === 'jeanne.martin@exemple.fr' && shown.tags[0].email === 'jeanne.martin@exemple.fr' && shown.text === 'Bonjour Jeanne Martin pouvez-vous relire ?', JSON.stringify(shown));
  check('le « @ » de la pastille est dessiné par la feuille de style, pas écrit dans le texte', shown.tags[0].before === '"@"' && shown.tags[0].tag === 'SPAN', JSON.stringify(shown.tags));
  const light = await contrastOf(page, '#v2-comment-popup .pp-person-tag');
  check('la pastille se lit en clair (4,5:1 au moins)', light >= 4.5, light);
  check('la pastille tient dans la fenêtre du fil à 700x400 (le texte ne déborde pas)', !shown.overflow);

  // Le volet des commentaires : « @Nom » à la place du tag.
  const btn = await boxOf(page, '#v2-btn-collab');
  await page.mouse.move(btn.x - 14, btn.y - 6, { steps: 2 }); await page.mouse.move(btn.x, btn.y, { steps: 4 }); await sleep(150);
  const row = await boxOf(page, '#v2-btn-comment-pane');
  await page.mouse.move(btn.x, row.y, { steps: 10 }); await page.mouse.move(row.x, row.y, { steps: 4 }); await sleep(120);
  await page.mouse.click(row.x, row.y); await sleep(350);
  const excerpt = await page.evaluate(() => Array.from(document.querySelectorAll('.pp-trackpane-excerpt')).map(e => e.textContent));
  check('le volet des commentaires dit « @Nom » à la place du tag (ni crochets ni adresse)', excerpt.length === 1 && excerpt[0] === 'Bonjour @Jeanne Martin pouvez-vous relire ?', JSON.stringify(excerpt));
  check('`Comments.kit.plain` (le morceau que prête la fenêtre d\'un modèle aux fils d\'un PDF) dit « @Nom »', await page.evaluate(() => typeof Comments.kit.plain === 'function' && Comments.kit.plain('a @[B C](b@c.fr) d') === 'a @B C d'));
  await page.close();
}

console.log('\n== Ctrl + Z défait le tag d\'un coup ; Annuler laisse le « @ » ==');
{
  const { page } = await open();
  await newThread(page);
  await page.keyboard.type('Merci @');
  await waitValue(page, `Merci ${TAG_JEANNE} `);
  await page.keyboard.press('Control+z');
  await sleep(200);
  const undone = await areaValue(page);
  check('Ctrl + Z défait le tag d\'un seul pas (le « @ » revient, rien d\'autre ne bouge)', undone === 'Merci @', JSON.stringify(undone));
  await clearArea(page);
  await setPeople(page, { reponse: null });
  const before = (await calls(page)).length;
  await page.keyboard.type('Avis @');
  await waitCalls(page, before + 1);
  await sleep(250);
  check('« Annuler » dans la fenêtre de GFS (réponse `null`) laisse le texte tel quel : le « @ » reste', (await areaValue(page)) === 'Avis @' && (await note(page)) === null, await areaValue(page));
  await page.close();
}

console.log('\n== Ce qui ne tague pas ==');
{
  const { page, context } = await open();
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await newThread(page);
  // un « @ » au milieu d'un mot : une adresse e-mail
  await page.keyboard.type('écrire à marie@exemple.fr');
  await sleep(250);
  check('un « @ » au milieu d\'un mot (une adresse e-mail) n\'appelle rien', (await calls(page)).length === 0 && (await areaValue(page)) === 'écrire à marie@exemple.fr', await areaValue(page));
  // un « @ » collé
  await clearArea(page);
  await page.evaluate(async () => { await navigator.clipboard.writeText('@'); });
  await page.keyboard.press('Control+v');
  await sleep(300);
  check('un « @ » collé n\'appelle rien (seule la frappe du signe taguera)', (await calls(page)).length === 0 && (await areaValue(page)) === '@', await areaValue(page));
  // après un retour à la ligne : un début de mot aussi
  await clearArea(page);
  await page.keyboard.type('Première ligne');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('@');
  await waitCalls(page, 1);
  await waitValue(page, `Première ligne\n${TAG_JEANNE} `);
  check('après un retour à la ligne, « @ » commence un mot : la personne est taguée', (await areaValue(page)) === `Première ligne\n${TAG_JEANNE} `, JSON.stringify(await areaValue(page)));

  // GFS refuse, ou ne connaît pas le geste : le « @ » reste, sans bruit
  for (const [label, setting] of [
    ['GFS refuse l\'appel (`GFS_REFUSE` : le manifeste de l\'app ne déclare pas le choix d\'une personne)', { erreur: { code: 'GFS_REFUSE', message: 'choisirPersonne : l\'app ne déclare pas actions.personnes.choisir.' } }],
    ['un GFS d\'avant ce geste (`GFS_INCONNU`)', null],
    ['GFS échoue (`GFS_ECHEC`)', { erreur: { code: 'GFS_ECHEC', message: 'annuaire illisible' } }],
  ]) {
    await clearArea(page);
    await setPeople(page, setting);
    const was = (await calls(page)).length;
    await page.keyboard.type('Pour @');
    await waitCalls(page, was + 1);
    await sleep(300);
    await waitFailed(page);
    const saidNow = await note(page);
    check(`${label} : le « @ » reste du texte et la phrase sous la zone dit que le choix n'a pas abouti (nom de la suite compris), sans fenêtre`, (await areaValue(page)) === 'Pour @' && saidNow === FAILED.fr, JSON.stringify({ value: await areaValue(page), saidNow }));
    check(`${label} : pas de bouton « Choisir une autre personne » (le refaire n'y change rien) ni de fenêtre de l'app`, (await againButton(page)) === null && (await page.evaluate(() => document.querySelectorAll('dialog[open], .pp-person-window').length)) === 0);
    await page.keyboard.type(' ');
    check(`${label} : la phrase part à la frappe suivante`, (await note(page)) === null);
  }

  // une personne sans adresse utilisable : pas de tag, la phrase le dit
  for (const [label, person] of [
    ['sans adresse', { nom: 'Paul Sansadresse', email: '' }],
    ['dont l\'adresse a une espace', { nom: 'Paul Espace', email: 'paul espace@exemple.fr' }],
    ['dont l\'adresse a une parenthèse', { nom: 'Paul Parenthèse', email: 'paul(1)@exemple.fr' }],
    ['dont l\'adresse n\'en est pas une (sans « @ »)', { nom: 'Paul Sansarobase', email: 'paul.sansarobase' }],
  ]) {
    await clearArea(page);
    await setPeople(page, { reponse: person });
    const was = (await calls(page)).length;
    await page.keyboard.type('Voir @');
    await waitCalls(page, was + 1);
    await page.waitForFunction(() => !!document.querySelector('#v2-comment-popup .pp-person-tag-note'), null, { timeout: 5000 });
    const said = await note(page);
    check(`une personne ${label} n'est pas taguée : le « @ » reste et la phrase sous la zone dit pourquoi (avec son nom)`, (await areaValue(page)) === 'Voir @' && said.includes(person.nom) && /pas taguée/.test(said) && /adresse/.test(said), JSON.stringify({ said, value: await areaValue(page) }));
    const again = await againButton(page);
    check(`… et le bouton « ${AGAIN.fr} » est là, à la suite de la phrase (un vrai bouton, qui ne soumet rien)`, !!again && again.label === AGAIN.fr && again.tag === 'BUTTON' && again.type === 'button' && (await sentenceOf(page)) === said.replace(' ' + AGAIN.fr, ''), JSON.stringify({ again, said }));
    await page.keyboard.type(' ');
    check(`la phrase part à la frappe suivante (personne ${label})`, (await note(page)) === null);
  }
  await page.close();
}

console.log('\n== « Choisir une autre personne » : un second choix pour le même « @ » (consigne GFS 124, jamais d\'impasse) ==');
{
  const { page } = await open({ stub: { ouverture: WHAT(2), personnes: { reponse: NOBODY } } });
  await newThread(page);
  await page.keyboard.type('Voir @');
  await waitCalls(page, 1);
  await waitAgain(page);
  const btn = await againButton(page);
  const popup = await boxOf(page, '#v2-comment-popup');
  check('le bouton est entier dans la fenêtre du fil, qui tient dans le panneau de 700x400', !!btn && btn.left >= popup.left && btn.right <= popup.right && btn.top >= popup.top && btn.bottom <= popup.bottom && popup.left >= 0 && popup.right <= 700 && popup.top >= 0 && popup.bottom <= 400, JSON.stringify({ btn, popup }));
  const ratio = await contrastUnder(page, '#v2-comment-popup .pp-person-tag-again');
  check('le texte du bouton se lit en clair (4,5:1 au moins)', ratio !== null && ratio >= 4.5, ratio);
  const noteSize = await page.evaluate(() => { const n = document.querySelector('#v2-comment-popup .pp-person-tag-note'); return { overflow: n.scrollWidth > n.clientWidth + 1, tall: n.getBoundingClientRect().height }; });
  check('la phrase et son bouton ne débordent pas de la fenêtre', noteSize.overflow === false, noteSize);
  await shot(page, 'etiquette-sans-adresse-fr-clair');

  // 1) la personne clique : GFS reçoit un SECOND appel ; il rend, cette fois, une personne qui a une adresse
  await setPeople(page, { reponse: JEANNE });
  await pressAgain(page);
  await waitCalls(page, 2);
  await waitValue(page, `Voir ${TAG_JEANNE} `);
  const afterSecond = await calls(page);
  check('un clic de souris sur le bouton refait le choix pour le même « @ » : GFS reçoit un SECOND appel (le même titre), la personne choisie remplace le « @ »', afterSecond.length === 2 && afterSecond[1].args.titre === 'Taguer une personne' && (await areaValue(page)) === `Voir ${TAG_JEANNE} `, JSON.stringify({ calls: afterSecond.length, value: await areaValue(page) }));
  check('la phrase et son bouton s’en vont, aucune fenêtre de l’app, la zone a le focus et le curseur est après le tag', (await note(page)) === null && (await againButton(page)) === null && await page.evaluate((sel) => document.activeElement === document.querySelector(sel), AREA) && (await caret(page))[0] === (await caret(page))[2], JSON.stringify(await caret(page)));
  await page.keyboard.press('Control+z');
  await sleep(200);
  check('Ctrl + Z défait ce second tag d’un coup, comme le premier (le « @ » revient)', (await areaValue(page)) === 'Voir @', JSON.stringify(await areaValue(page)));

  // 2) une autre personne sans adresse : le bouton reste, le même « @ » ; la phrase ne s'empile pas
  await clearArea(page);
  await setPeople(page, { reponse: NOBODY });
  const base = (await calls(page)).length;
  await page.keyboard.type('Encore @');
  await waitCalls(page, base + 1);
  await waitAgain(page);
  await pressAgain(page);
  await waitCalls(page, base + 2);
  await sleep(300);
  const stacked = await page.evaluate(() => ({ notes: document.querySelectorAll('#v2-comment-popup .pp-person-tag-note').length, buttons: document.querySelectorAll('#v2-comment-popup .pp-person-tag-again').length }));
  check('encore sans adresse : le bouton est toujours là, UNE seule phrase et UN seul bouton (rien ne s’empile), le « @ » reste', stacked.notes === 1 && stacked.buttons === 1 && (await areaValue(page)) === 'Encore @', JSON.stringify(stacked));

  // 3) « Annuler » dans la fenêtre de GFS : rien ne change, la phrase vraie reste avec son bouton
  await setPeople(page, { reponse: null });
  await pressAgain(page);
  await waitCalls(page, base + 3);
  await sleep(300);
  check('« Annuler » au second choix : le « @ » reste, la phrase (toujours vraie) et son bouton restent', (await areaValue(page)) === 'Encore @' && !!(await againButton(page)), JSON.stringify({ value: await areaValue(page), note: await note(page) }));

  // 4) GFS échoue au second choix : la phrase dit que le choix n'a pas abouti, sans bouton
  await setPeople(page, { erreur: { code: 'GFS_ECHEC', message: 'annuaire illisible' } });
  await pressAgain(page);
  await waitCalls(page, base + 4);
  await page.waitForFunction(() => !document.querySelector('#v2-comment-popup .pp-person-tag-again'), null, { timeout: 5000 });
  check('GFS qui échoue au second choix : la phrase dit que le choix n’a pas abouti, sans bouton, le « @ » reste', (await note(page)) === FAILED.fr && (await areaValue(page)) === 'Encore @', JSON.stringify(await note(page)));

  // 5) le texte change entre-temps (le « @ » n'y est plus) : le bouton n'écrit rien à la place
  await clearArea(page);
  await setPeople(page, { reponse: NOBODY });
  await page.keyboard.type('Plus @');
  await waitAgain(page);
  await setPeople(page, { reponse: JEANNE, delai: 700 });
  const b5 = await againButton(page);
  const before5 = (await calls(page)).length;
  await page.mouse.move(b5.x - 40, b5.y, { steps: 2 });
  await page.mouse.click(b5.x, b5.y);
  await waitCalls(page, before5 + 1);
  await focusArea(page);
  await page.keyboard.press('Control+a');
  await page.keyboard.type('autre texte');
  await sleep(1100);
  check('la fenêtre de GFS était ouverte pendant que le texte changeait : rien n’est écrit à la place du « @ » qui n’y est plus', (await areaValue(page)) === 'autre texte', JSON.stringify(await areaValue(page)));
  await page.close();
}

console.log('\n== Le bouton « Choisir une autre personne » au clavier ==');
{
  const { page } = await open({ stub: { ouverture: WHAT(2), personnes: { reponse: NOBODY } } });
  await newThread(page);
  await page.keyboard.type('Clavier @');
  await waitCalls(page, 1);
  await waitAgain(page);
  await setPeople(page, { reponse: JEANNE });
  await page.keyboard.press('Tab');
  await sleep(120);
  const onButton = await page.evaluate(() => { const a = document.activeElement; return a ? { cls: a.className, text: a.textContent } : null; });
  check('la touche Tab depuis la zone de saisie arrive sur le bouton, qui montre son focus', !!onButton && onButton.cls === 'pp-person-tag-again' && onButton.text === AGAIN.fr && await page.evaluate(() => { const a = document.activeElement; return getComputedStyle(a).outlineStyle !== 'none' && parseFloat(getComputedStyle(a).outlineWidth) >= 2; }), JSON.stringify(onButton));
  await shot(page, 'etiquette-bouton-focus-fr-clair');
  await page.keyboard.press('Enter');
  await waitCalls(page, 2);
  await waitValue(page, `Clavier ${TAG_JEANNE} `);
  check('Entrée sur le bouton refait le choix : la personne choisie remplace le « @ », rien d’autre n’est publié', (await areaValue(page)) === `Clavier ${TAG_JEANNE} ` && (await rowsOf(page)).filter(row => String(row.Texte || '').includes('@[')).length === 0, JSON.stringify(await areaValue(page)));
  await page.close();
}

console.log('\n== La forme du tag ==');
{
  const { page } = await open();
  await newThread(page);
  const cases = [
    ['un nom avec `[`, `]` et des parenthèses : les crochets deviennent des parenthèses', { nom: 'Dupont [RH] (Paris)', email: 'dupont@exemple.fr' }, '@[Dupont (RH) (Paris)](dupont@exemple.fr)'],
    ['un nom sans nom : l\'adresse en tient lieu', { nom: '', email: 'sans.nom@exemple.fr' }, '@[sans.nom@exemple.fr](sans.nom@exemple.fr)'],
    ['un nom qui n\'a que des espaces : l\'adresse en tient lieu', { nom: '   ', email: 'espaces@exemple.fr' }, '@[espaces@exemple.fr](espaces@exemple.fr)'],
    ['un nom sur plusieurs lignes, avec une espace insécable : une seule ligne, des espaces simples', { nom: 'Anne\n  Marie Durand', email: 'anne@exemple.fr' }, '@[Anne Marie Durand](anne@exemple.fr)'],
    ['un nom de plus de 80 signes : coupé à 80', { nom: 'N'.repeat(100), email: 'long@exemple.fr' }, `@[${'N'.repeat(80)}](long@exemple.fr)`],
    ['un nom qui finit par un signe de deux unités à la coupe : jamais un signe coupé en deux', { nom: 'a'.repeat(79) + '😀 suite', email: 'emoji@exemple.fr' }, `@[${'a'.repeat(79)}](emoji@exemple.fr)`],
    ['des espaces autour de l\'adresse sont retirées', { nom: 'Léa Roux', email: '  lea.roux@exemple.fr  ' }, '@[Léa Roux](lea.roux@exemple.fr)'],
  ];
  for (const [label, person, expected] of cases) {
    await clearArea(page);
    await setPeople(page, { reponse: person });
    const was = (await calls(page)).length;
    await page.keyboard.type('@');
    await waitCalls(page, was + 1);
    await waitValue(page, expected + ' ');
    const value = await areaValue(page);
    const read = await page.evaluate(v => PersonTag.parse(v.trim()), value);
    check(`${label}`, value === expected + ' ' && read.length === 1 && read[0].email === person.email.trim() && read[0].name.length <= 80, JSON.stringify({ value, read }));
  }
  await page.close();
}

console.log('\n== Un seul choix à la fois, et le texte tapé pendant la fenêtre est gardé ==');
{
  const { page } = await open({ stub: { ouverture: WHAT(2), personnes: { reponse: JEANNE, delai: 900 } } });
  await newThread(page);
  await page.keyboard.type('@');
  await waitCalls(page, 1);
  await page.keyboard.type(' puis @');
  await sleep(150);
  check('un second « @ » tapé pendant la fenêtre de GFS n\'ouvre rien (un seul appel)', (await calls(page)).length === 1, JSON.stringify(await calls(page)));
  await page.keyboard.type('x');
  await waitValue(page, `${TAG_JEANNE}  puis @x`.replace(`${TAG_JEANNE}  puis`, `${TAG_JEANNE} puis`));
  check('la personne remplace le premier « @ » seulement ; ce qui a été tapé pendant ce temps est gardé', (await areaValue(page)) === `${TAG_JEANNE} puis @x`, JSON.stringify(await areaValue(page)));
  check('toujours un seul appel à GFS', (await calls(page)).length === 1);
  await page.close();
}

console.log('\n== Le texte reste du texte ==');
{
  const { page } = await open();
  await newThread(page);
  await page.keyboard.type('<img src=x onerror="window.__xss=1"> et <b>gras</b> @');
  await waitValue(page, `<img src=x onerror="window.__xss=1"> et <b>gras</b> ${TAG_JEANNE} `);
  await post(page, 1);
  const [shown] = await messages(page);
  const xss = await page.evaluate(() => window.__xss === undefined);
  check('un message qui contient du HTML ne crée aucun élément : la pastille est la seule balise du texte', shown.elements === 1 && shown.tags.length === 1 && xss && shown.text.includes('<img src=x onerror="window.__xss=1"> et <b>gras</b>'), JSON.stringify(shown));
  await page.close();
}

console.log('\n== Un tag lu sans fenêtre de GFS (document ouvert hors de GFS, ou par une autre personne) ==');
{
  const { page } = await open({ hosted: false, stub: null });
  await newThread(page);
  await page.keyboard.type('Bonjour @');
  await sleep(300);
  check('hors de GFS (l\'app seule), « @ » reste du texte : rien n\'est appelé, rien n\'est grisé, aucune phrase', (await areaValue(page)) === 'Bonjour @' && (await note(page)) === null && (await calls(page)) === null && await page.evaluate(() => GfsLink.hosted === false && typeof PersonTag === 'object'));
  await page.keyboard.type(` ${TAG_JEANNE} ok`);
  await post(page, 1);
  const [shown] = await messages(page);
  check('hors de GFS, un tag écrit par une autre personne se montre quand même en pastille', shown.tags.length === 1 && shown.tags[0].name === 'Jeanne Martin' && shown.text === 'Bonjour @ Jeanne Martin ok', JSON.stringify(shown));
  await page.close();
}

console.log('\n== Le lecteur du kit ne se charge pas ==');
{
  const { page } = await open({ before: async (p) => { await p.route('**/kit/js/person-message.js*', route => route.abort()); } });
  await newThread(page);
  await page.keyboard.type('Bonjour @');
  await sleep(500);
  check('sans le lecteur de personnes du kit (réseau coupé, dépôt sans son kit), l\'app ne tague personne : le « @ » reste, rien n\'est envoyé à GFS, et la phrase dit que le choix n\'a pas abouti (consigne GFS 124)', (await areaValue(page)) === 'Bonjour @' && (await calls(page)).length === 0 && (await note(page)) === FAILED.fr, JSON.stringify({ value: await areaValue(page), note: await note(page) }));
  await page.keyboard.type(' suite');
  await post(page, 1);
  check('le commentaire se publie comme un autre', (await rowsOf(page)).some(row => row.Texte === 'Bonjour @ suite'));
  await page.close();
}

console.log('\n== Sombre, anglais ==');
{
  const { page } = await open({ colorScheme: 'dark', lang: 'en', stub: { ouverture: WHAT(2), personnes: { reponse: JEANNE }, langue: 'en' } });
  await newThread(page);
  await page.keyboard.type('Hello @');
  await waitCalls(page, 1);
  check('en anglais, le titre de la fenêtre de GFS est « Tag a person »', (await calls(page))[0].args.titre === 'Tag a person', JSON.stringify(await calls(page)));
  await waitValue(page, `Hello ${TAG_JEANNE} `);
  await post(page, 1);
  const dark = await contrastOf(page, '#v2-comment-popup .pp-person-tag');
  check('la pastille se lit en sombre (4,5:1 au moins)', dark >= 4.5, dark);
  await page.close();
}
{
  const { page } = await open({ lang: 'en', stub: { ouverture: WHAT(2), personnes: { reponse: { nom: 'No Address', email: '' } }, langue: 'en' } });
  await newThread(page);
  await page.keyboard.type('See @');
  await page.waitForFunction(() => !!document.querySelector('#v2-comment-popup .pp-person-tag-note'), null, { timeout: 5000 });
  const said = await note(page);
  check('en anglais, la phrase sous la zone est en anglais et nomme la personne', /No Address/.test(said) && /not tagged/.test(said) && /email/.test(said), said);
  await page.close();
}

console.log('\n== Anglais, sombre : le bouton et la phrase d’échec ==');
{
  const { page } = await open({ colorScheme: 'dark', lang: 'en', stub: { ouverture: WHAT(2), personnes: { reponse: { nom: 'No Address', email: '' } }, langue: 'en' } });
  await newThread(page);
  await page.keyboard.type('See @');
  await waitCalls(page, 1);
  await waitAgain(page);
  const btn = await againButton(page);
  check('en anglais, le bouton dit « Choose another person » et la phrase nomme la personne', !!btn && btn.label === AGAIN.en && /No Address/.test((await sentenceOf(page)) || ''), JSON.stringify({ btn, said: await note(page) }));
  const ratio = await contrastUnder(page, '#v2-comment-popup .pp-person-tag-again');
  check('le texte du bouton se lit en sombre (4,5:1 au moins)', ratio !== null && ratio >= 4.5, ratio);
  const popup = await boxOf(page, '#v2-comment-popup');
  check('le bouton est entier dans la fenêtre du fil à 700x400', btn.left >= popup.left && btn.right <= popup.right && btn.bottom <= popup.bottom && popup.right <= 700 && popup.bottom <= 400, JSON.stringify({ btn, popup }));
  await shot(page, 'etiquette-sans-adresse-en-sombre');
  await page.close();
}
{
  const { page } = await open({ colorScheme: 'dark', lang: 'en', stub: { ouverture: WHAT(2), personnes: { erreur: { code: 'GFS_REFUSE', message: 'no' } }, langue: 'en' } });
  await newThread(page);
  await page.keyboard.type('Hi @');
  await waitCalls(page, 1);
  await waitFailed(page);
  check('en anglais, quand GFS refuse, la phrase dit que le choix n’a pas abouti, sans bouton, le « @ » reste', (await note(page)) === FAILED.en && (await againButton(page)) === null && (await areaValue(page)) === 'Hi @', JSON.stringify(await note(page)));
  const ratio = await contrastUnder(page, '#v2-comment-popup .pp-person-tag-note');
  check('la phrase se lit en sombre (4,5:1 au moins)', ratio !== null && ratio >= 4.5, ratio);
  await shot(page, 'etiquette-refus-en-sombre');
  await page.close();
}

await t.finish();
