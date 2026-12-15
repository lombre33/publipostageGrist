#!/usr/bin/env node
// Le cadre de l'app rechargé par son hôte rouvre le MÊME document (js/frame-memory.js, `FrameMemory`, demande d'Antoine du 09/12 : « je suis sur un document, j'utilise l'outil de sélection de GFS pour aller choisir
// une table/ligne, ça force un reload et je reviens sur un document vide »). Hébergée, l'app reçoit de GFS l'`ouverture` UNE fois (contrats 5.2 point 3) : un cadre que GFS ou Grist recharge ensuite repart sans
// rien qui désigne le document, et l'ordre habituel (la ligne, le modèle de la vue, le ★, sinon rien) ouvrait un autre document, ou un document vide. Le cadre garde maintenant le document de l'écran dans l'espace
// de l'app chez GFS (`pp_frame_open`, une entrée par document de Grist), PENDANT qu'il vit : dès que le document est à l'écran, quand la personne quitte le cadre pour l'interface de GFS (`blur` : un vrai clic hors du
// cadre, l'outil de sélection d'une table ou d'une ligne) et quand elle y revient (`focus`) ; jamais à la frappe. Un cadre qui part n'a pas de voix (un message de `pagehide` arrive sans `event.source`, qu'un hôte qui
// vérifie son cadre refuse) : rien ne s'écrit au départ. Le cadre qui repart sans rien qui le désigne rouvre ce document : dans la minute qui suit l'écriture, ou dans les vingt minutes quand la personne était « partie ».
// Un GFS simulé (dev-tests/gfs-stub.js, page parente) joue l'hôte : il rend l'`ouverture` au premier contexte seulement, garde l'espace de l'app, et recharge le cadre comme il le ferait (`src` remis). Le cadre est
// rétréci pour laisser à la page de GFS un bout où cliquer (la souris est réelle : le `blur` et le `focus` du cadre viennent du navigateur). Le faux Grist reprend ses lignes à chaque rechargement du cadre : ce que
// l'enregistrement automatique a écrit se lit AVANT le rechargement, jamais après.
//  1. LE CADRE RECHARGÉ SANS RIEN QUI DÉSIGNE LE DOCUMENT : le document ouvert depuis l'explorateur (« Départ B », pas le ★) revient, en Édition ; le marqueur est écrit dès le départ (« partie » : la personne n'a pas
//     touché le cadre), au clic dans le document (« de retour »), à la sortie du cadre (« partie »), jamais à la frappe ; un second rechargement de suite le rouvre aussi ; un autre document ouvert dans l'app est
//     celui qui revient ; un cadre rechargé pendant que la personne y a le clavier le rouvre aussi.
//  2. CE QUI PASSE DEVANT : un fichier que GFS désigne au même moment (un double-clic) ; un « Nouveau » ; un marqueur trop vieux (une minute, vingt s'il était « parti ») ; un marqueur d'un AUTRE document de Grist ;
//     un marqueur illisible ou mal formé ; un document qui n'a pas de ligne (un « Nouveau » que personne n'a touché : rien à perdre, rien à rouvrir, l'ancien marqueur est retiré).
//  2 bis. LA « TABLE DE TRAVAIL » DE GFS rejoue l'ouverture du PREMIER fichier (c.opening jamais effacé) : le marqueur garde ce fichier (`o`) ; la même ouverture, un marqueur qui dit un autre document et a moins de cinq
//     minutes : le document de l'écran passe devant ; un autre fichier, un marqueur plus vieux, sans `o` ou d'un autre document de Grist, un « Nouveau » : l'ordre de GFS.
//  2 ter. GFS DIT LUI-MÊME QU'IL REFAIT LE CADRE (consigne 128, `ouverture.rechargement` du manifeste) : la raison `rechargement` rouvre le document du marqueur quel que soit son âge (trois heures, vingt heures), et le marqueur
//     se met à jour à CHAQUE ouverture (un autre document ouvert sans quitter le cadre) ; sans marqueur, avec celui d'un autre document de Grist ou illisible : l'ordre habituel ; avec un fichier désigné : c'est lui.
//  3. UN GFS SANS ESPACE pour l'app : rien n'est écrit, rien n'est rouvert.
//  4. L'ENREGISTREMENT AUTOMATIQUE COUPÉ pour ce document, en français clair puis en anglais sombre : le document revient, tenu coupé derrière la fenêtre « Enregistrement automatique coupé », rien n'est écrit par-dessus.
//  5. « NOUVEAU » DE GFS SUR UN CADRE QUI MONTRE UN DOCUMENT (14/12, « quand on ouvre un nouveau document depuis Nouveau dans GFS, on arrive toujours sur le dernier document ouvert avant la page blanche ») : GFS montre le
//     cadre AVANT de lui envoyer `ouvrir` (il ne peut pas attendre la réponse : l'app peut poser sa question d'enregistrement), le document d'avant restait donc à l'écran le temps de l'enregistrement et de la page
//     blanche. L'écran d'attente (`pp-opening`, js/first-contact.js `holdOpeningScreen`) recouvre le plan de travail dès que l'appel est reçu et ne se retire qu'à la page blanche : (a) le cadre vivant sur « Départ B »,
//     (b) le cadre reparti sans ordre qui montre le dernier document (le marqueur), (c) l'appel reçu PENDANT le démarrage : jamais un document sans l'écran d'attente, (d) des modifications que l'app ne peut pas enregistrer
//     seule (enregistrement automatique coupé) : l'écran d'attente se retire avant la question « Enregistrer / Ne pas enregistrer / Annuler », qui se lit devant le document.
// Lancé par run-headless.mjs (groupe Node "frameReload", cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-frame-reload.mjs
import { start, seedModels } from './gfs-page.mjs';

const t = await start({ name: 'verify-frame-reload', port: Number(process.env.FRAME_RELOAD_PORT || 9832) });
const { check } = t;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const SEED = seedModels();
const DOC_ID = 'framedoc00001';
const SAME_DOC = `window.__stubDocId = '${DOC_ID}';`;
const DOC_KEY = 'localhost/' + DOC_ID;
const KEY = 'pp_frame_open';
const SEEN = { pp_news_seen: '1.0' };   // la fenêtre des nouveautés déjà vue : elle ne s'ouvre pas toute seule
const READY = /prêt|ready|ouvert|opened|non enregistré|not saved|enregistré|saved/i;
const WHAT = id => ({ fichier: { id: String(id), type: 'modele' }, type: '', dossier: '', raison: 'explorateur' });
const NEW_DOCUMENT = { fichier: null, type: 'document', dossier: '', raison: 'nouveau' };
// GFS dit lui-même qu'il refait le cadre (contrats 5.2 point 3, consigne 128) : le manifeste de l'app déclare `ouverture.rechargement`.
const RELOADED = { fichier: null, type: null, dossier: '', raison: 'rechargement' };
const MIN = 60 * 1000;
const FRAME_WIDTH = 520;                 // le cadre laisse à droite un bout de la page de GFS, où la personne clique pour aller choisir une table ou une ligne
const T = {
  fr: { title: 'Enregistrement automatique coupé', keepOff: 'Le laisser coupé', cut: 'Enregistrement automatique désactivé pour ce document.' },
  en: { title: 'Auto-save turned off', keepOff: 'Keep it off', cut: 'Auto-save turned off for this document.' },
};

// Ce que la personne voit : le document ouvert (liste, texte), le mode, le coin d'état, et ce que Grist a de ce document.
const shown = app => app.evaluate(() => ({
  current: String(Templates.getCurrentId()), name: document.getElementById('template-name').value, text: (document.querySelector('#editor-container .tiptap') || {}).textContent || '',
  reading: (() => { const r = document.getElementById('reader-container'); return !!r && r.getClientRects().length > 0; })(),
  status: document.getElementById('status-msg').textContent,
  cutOff: typeof AutosaveCut !== 'undefined' && !AutosaveCut.isEnabled(Templates.getCurrentId(), 0),
}));
const stored = (app, id) => app.evaluate((n) => { const m = window.__gristStub.state.rows.Publipostage_Modeles; const i = m.id.findIndex(x => String(x) === String(n)); return i < 0 ? null : String(m.Contenu[i] || ''); }, id);
const space = page => page.evaluate(() => Object.assign({}, window.__gfsStub.stockage || {}));
const writesOf = page => page.evaluate((key) => window.__gfsStub.calls.filter(c => c.nom === 'stockage.ecrire' && c.args && c.args.cle === key).map(c => c.args.valeur), KEY);
const allWrites = page => page.evaluate(() => window.__gfsStub.calls.filter(c => c.nom === 'stockage.ecrire').length);
// Le dernier `pp_frame_open` écrit, lu : { "<hôte/document>": { i, t, a } } ou null (rien d'écrit, ou retiré).
const lastMarker = async (page) => { const w = await writesOf(page); if (!w.length || w[w.length - 1] == null) return null; try { return JSON.parse(w[w.length - 1]); } catch (e) { return null; } };
const entryOf = async (page) => { const m = await lastMarker(page); return m ? m[DOC_KEY] || null : null; };
const dialogOf = app => app.evaluate(() => {
  const ov = document.getElementById('pp-dialog-modal');
  if (!ov || getComputedStyle(ov).display === 'none') return { open: false };
  return { open: true, title: ov.querySelector('h3').textContent, buttons: Array.from(ov.querySelectorAll('.pp-modal-actions button, .var-modal-actions button')).filter(b => b.offsetWidth > 0).map(b => { const r = b.getBoundingClientRect(); return { label: b.textContent, x: r.left + r.width / 2, y: r.top + r.height / 2 }; }) };
});
const centerOf = (app, selector) => app.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, right: r.right }; }, selector);

// Ce que GFS a gardé pour l'app sous `pp_frame_open`, posé à la main : le document `i`, vieux de `age` millisecondes, « partie » (a: 1) ou pas (a: 0) ; sous la clé de ce document de Grist, ou une autre.
const setMarker = (i, age, a, key = DOC_KEY, o = null) => p => p.evaluate(([k, d, id, ago, away, first]) => { const entry = { i: id, t: Date.now() - ago, a: away }; if (first != null) entry.o = first; window.__gfsStub.stockage[k] = JSON.stringify({ [d]: entry }); }, [KEY, key, i, age, a, o]);
const setRaw = text => p => p.evaluate(([k, raw]) => { window.__gfsStub.stockage[k] = raw; }, [KEY, text]);
const noMarker = p => p.evaluate((k) => { delete window.__gfsStub.stockage[k]; }, KEY);

// La personne quitte le cadre pour la page de GFS (l'outil de sélection d'une table ou d'une ligne) : un vrai clic à droite du cadre, que le navigateur compte comme la perte du clavier du cadre (`blur`).
async function leaveFrame(page) { await page.mouse.click(FRAME_WIDTH + 90, 200); await sleep(450); }
// Elle revient dans le cadre : un vrai clic dans le texte du document, qui lui rend le clavier (`focus`).
async function backInFrame(page, app) {
  const para = await centerOf(app, '#editor-container .tiptap p');
  await page.mouse.click(para.right - 3, para.y);
  await sleep(450);
}

// La page de GFS recharge le cadre : l'`ouverture` n'est rendue qu'une fois (elle est vide au second contexte, sauf si le test en pose une), le cadre repart de son adresse, comme quand GFS ou Grist le recrée.
async function hostReloadsFrame(page, app, { ouverture = null, between = null } = {}) {
  await app.evaluate(() => { window.__old = true; });
  await page.evaluate((o) => { window.__gfsStub.ouverture = o; }, ouverture);
  if (between) {
    await page.evaluate(() => { const f = document.querySelector('iframe[name="app"]'); window.__appSrc = f.src; f.src = 'about:blank'; });   // le cadre part : il n'écrit plus rien
    await sleep(500);
    await between(page);
    await page.evaluate(() => { document.querySelector('iframe[name="app"]').src = window.__appSrc; });
  } else {
    await page.evaluate(() => { const f = document.querySelector('iframe[name="app"]'); f.src = f.src; });
  }
  // Prêt : « Widget prêt. » (ou une autre phrase du départ), ou un document neuf que personne n'a touché, qui ne dit rien (consigne GFS 120) une fois l'écran d'attente parti.
  await app.waitForFunction((re) => {
    if (window.__old === true || typeof EditorCore === 'undefined' || !EditorCore.getEditor || !EditorCore.getEditor()) return false;
    const text = document.getElementById('status-msg').textContent || '';
    if (re.test(text)) return true;
    return !document.documentElement.classList.contains('pp-opening') && typeof Templates !== 'undefined' && Templates.getCurrentId() == null && !text.trim();
  }, READY, { timeout: 60000 });
  await sleep(700);
}

async function openGfs(options = {}) {
  const { lang = 'fr', colorScheme = 'light', ouverture = WHAT(2), stockage = { ...SEEN }, init = '' } = options;
  const opened = await t.openPage({ hosted: true, framed: true, lang, colorScheme, seed: SEED, init: SAME_DOC + init, stub: { stockage, ouverture, langue: lang } });
  // Le cadre laisse à droite un bout de la page de GFS (où il y a de quoi cliquer pour « aller choisir une table »).
  await opened.page.evaluate((w) => { document.querySelector('iframe[name="app"]').style.width = w + 'px'; }, FRAME_WIDTH);
  await sleep(600);
  return opened;
}

async function typeAtEnd(page, app, text) {
  const para = await centerOf(app, '#editor-container .tiptap p');
  await page.mouse.click(para.right - 3, para.y);
  await page.keyboard.press('End');
  await page.keyboard.type(text, { delay: 25 });
}
async function waitSaved(app, id, text, ms = 12000) {
  const until = Date.now() + ms;
  while (Date.now() < until) { if ((await stored(app, id) || '').includes(text)) return true; await sleep(150); }
  return false;
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
console.log('\n1) Le cadre rechargé sans rien qui désigne le document le rouvre, avec son texte');
{
  const { page, app } = await openGfs();
  const first = await shown(app);
  check('au départ, GFS désigne « Départ B » (pas le ★) : c’est lui qui est ouvert', first.current === '2' && /Contenu B/.test(first.text), first);
  const start = await entryOf(page);
  const startKeys = Object.keys((await lastMarker(page)) || {});
  check('dès que le document est à l’écran il est gardé chez GFS : ce document de Grist, la ligne 2, l’heure', !!start && startKeys.join() === DOC_KEY && start.i === '2' && Math.abs(Date.now() - start.t) < MIN, await writesOf(page));
  check('la personne n’a pas encore touché le cadre (elle vient de choisir le fichier chez GFS) : le marqueur la dit « partie » (a: 1), valable vingt minutes', !!start && start.a === 1, start);

  await backInFrame(page, app);
  check('elle clique dans le document : le marqueur la dit de retour (a: 0), même document', (await entryOf(page) || {}).a === 0 && (await entryOf(page)).i === '2', await writesOf(page));
  const before = await allWrites(page);
  await typeAtEnd(page, app, ' ajout du 09 décembre');
  check('l’enregistrement automatique écrit ce qui est tapé dans le document', await waitSaved(app, 2, 'ajout du 09 décembre'), await stored(app, 2));
  check('taper n’écrit rien chez GFS : aucun appel `stockage.ecrire` de plus pendant la frappe (le marqueur ne suit pas les touches)', (await allWrites(page)) === before, { before, after: await allWrites(page) });

  await leaveFrame(page);
  const away = await entryOf(page);
  check('elle va choisir une table dans l’outil de GFS (clic hors du cadre) : le marqueur la dit « partie » (a: 1), document 2', !!away && away.a === 1 && away.i === '2' && Math.abs(Date.now() - away.t) < MIN, await writesOf(page));

  await hostReloadsFrame(page, app);
  const back = await shown(app);
  check('le cadre rechargé (GFS ne rend plus l’`ouverture`) rouvre « Départ B », pas le ★ « Départ A »', back.current === '2' && back.name === 'Départ B' && /Contenu B/.test(back.text) && !/Contenu A/.test(back.text), back);
  check('le document n’est pas vide : son texte est à l’écran, en Édition', back.text.trim().length > 0 && back.reading === false, back);

  // Un second rechargement tout de suite (le cadre n’a pas fini de démarrer, ou GFS le recrée deux fois) : le marqueur tient, le même document revient.
  await hostReloadsFrame(page, app);
  check('un second rechargement de suite rouvre le même document', (await shown(app)).current === '2', await shown(app));

  // Un autre document ouvert dans l’app avant d’aller chez GFS : c’est lui qui revient.
  await backInFrame(page, app);
  await app.evaluate(() => { const s = document.getElementById('template-select'); s.value = '3'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await sleep(900);
  check('la personne a ouvert « Départ C » dans l’app (pas par GFS)', (await shown(app)).current === '3', await shown(app));
  await leaveFrame(page);
  check('elle quitte le cadre : le marqueur dit « Départ C » (ligne 3)', (await entryOf(page) || {}).i === '3', await writesOf(page));
  await hostReloadsFrame(page, app);
  const other = await shown(app);
  check('le cadre rechargé rouvre « Départ C », le dernier document de l’écran, pas celui que GFS avait désigné au départ', other.current === '3' && other.name === 'Départ C', other);

  // Un cadre que Grist recharge pendant que la personne est dedans (elle y a le clavier) : une minute de validité suffit.
  await backInFrame(page, app);
  const inside = await entryOf(page);
  check('la personne est dans le cadre : marqueur de retour (a: 0), « Départ C »', !!inside && inside.a === 0 && inside.i === '3', inside);
  await hostReloadsFrame(page, app);
  check('rechargé pendant qu’elle y est, le cadre rouvre le même document', (await shown(app)).current === '3', await shown(app));
  await page.context().close();
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
console.log('\n2) Ce qui passe devant le document gardé, et ce qui ne le rouvre pas');
{
  const { page, app } = await openGfs();
  check('départ : « Départ B » ouvert', (await shown(app)).current === '2', await shown(app));

  // a) un fichier que GFS désigne au même moment (un double-clic dans l’explorateur) passe devant.
  await hostReloadsFrame(page, app, { ouverture: WHAT(3), between: setMarker('2', 1000, 0) });
  const desig = await shown(app);
  check('GFS désigne « Départ C » au même moment : c’est lui qui s’ouvre, pas le document gardé', desig.current === '3', desig);

  // b) un « Nouveau » de GFS passe devant aussi, et rien n’est écrit tant que personne n’y touche : au rechargement suivant il n’y a rien à rouvrir.
  await hostReloadsFrame(page, app, { ouverture: NEW_DOCUMENT, between: setMarker('2', 1000, 0) });
  const fresh = await shown(app);
  check('un « Nouveau » de GFS s’ouvre vierge (sans ligne), le document gardé ne passe pas devant', fresh.current === 'null' && fresh.text.trim() === '', fresh);
  check('le « Nouveau » n’a pas de ligne : le marqueur de l’ancien document est retiré, il n’y a plus rien à rouvrir', !(KEY in (await space(page))), await space(page));
  await hostReloadsFrame(page, app);
  const afterFresh = await shown(app);
  check('au rechargement suivant : l’ordre habituel (le ★ « Départ A »)', afterFresh.current === '1', afterFresh);

  // c) la durée de vie du marqueur : une minute quand la personne était dans le cadre, vingt quand elle l’avait quitté pour GFS.
  const cases = [
    ['« de retour » (a: 0), écrit il y a 20 s', setMarker('2', 20 * 1000, 0), '2'],
    ['« de retour » (a: 0), écrit il y a 90 s : une autre visite', setMarker('2', 90 * 1000, 0), '1'],
    ['« partie » (a: 1), écrit il y a 5 minutes : le temps de choisir une table chez GFS', setMarker('2', 5 * MIN, 1), '2'],
    ['« partie » (a: 1), écrit il y a 15 minutes', setMarker('2', 15 * MIN, 1), '2'],
    ['« partie » (a: 1), écrit il y a 25 minutes : une autre visite', setMarker('2', 25 * MIN, 1), '1'],
    ['écrit dans dix minutes (une horloge qui ne va pas)', setMarker('2', -10 * MIN, 1), '1'],
  ];
  for (const [label, between, expected] of cases) {
    await hostReloadsFrame(page, app, { between });
    const now = await shown(app);
    check(`marqueur ${label} : ${expected === '2' ? 'le cadre rouvre « Départ B »' : 'rien n’est rouvert, l’ordre habituel (le ★)'}`, now.current === expected, now);
  }

  // d) un marqueur d’un AUTRE document de Grist ne vaut pas pour celui-ci.
  await hostReloadsFrame(page, app, { between: setMarker('2', 1000, 1, 'autre.exemple/zzzzzzzz') });
  const otherDoc = await shown(app);
  check('un marqueur d’un autre document de Grist ne rouvre rien ici : l’ordre habituel (le ★)', otherDoc.current === '1', otherDoc);

  // e) un marqueur illisible ou mal formé n’empêche rien.
  const broken = [
    ['illisible (pas du JSON)', setRaw('{pas du json')],
    ['une liste au lieu d’une table', setRaw('[1,2]')],
    ['une ligne qui n’est pas un nombre', setRaw(JSON.stringify({ [DOC_KEY]: { i: 'abc', t: Date.now(), a: 1 } }))],
    ['une ligne qui n’est pas un objet', setRaw(JSON.stringify({ [DOC_KEY]: 'oups' }))],
    ['sans heure', setRaw(JSON.stringify({ [DOC_KEY]: { i: '2', a: 1 } }))],
  ];
  for (const [label, between] of broken) {
    await hostReloadsFrame(page, app, { between });
    check(`un marqueur ${label} : la page démarre, l’ordre habituel (le ★)`, (await shown(app)).current === '1', await shown(app));
  }
  await page.context().close();
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
console.log('\n2 bis) La « Table de travail » de GFS rejoue l\u2019ouverture du PREMIER fichier : le document de l\u2019écran passe devant');
{
  const { page, app } = await openGfs();
  check('départ : « Départ B » ouvert par GFS', (await shown(app)).current === '2', await shown(app));
  const first = await entryOf(page);
  check('le marqueur garde le fichier que GFS a désigné au départ (`o` = 2) avec le document de l’écran', !!first && first.o === '2' && first.i === '2', first);
  await backInFrame(page, app);
  await app.evaluate(() => { const s = document.getElementById('template-select'); s.value = '3'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await sleep(900);
  await leaveFrame(page);
  const moved = await entryOf(page);
  check('la personne a ouvert « Départ C » depuis la liste de l’app puis quitté le cadre : le marqueur dit C (3) et garde `o` = 2', !!moved && moved.i === '3' && moved.o === '2' && moved.a === 1, moved);

  // GFS ferme puis rouvre l'app avec l'ouverture du premier fichier (jamais effacée de son côté).
  await hostReloadsFrame(page, app, { ouverture: WHAT(2) });
  const replayed = await shown(app);
  check('l’ouverture rejouée désigne « Départ B », le fichier du départ : le document de l’écran (« Départ C ») passe devant', replayed.current === '3' && replayed.name === 'Départ C', replayed);
  const carried = await entryOf(page);
  check('le marqueur garde `o` = 2 pour le rejeu suivant', !!carried && carried.i === '3' && carried.o === '2', carried);
  await hostReloadsFrame(page, app, { ouverture: WHAT(2) });
  check('un second rejeu rouvre « Départ C » aussi', (await shown(app)).current === '3', await shown(app));

  // Un AUTRE fichier désigné est un ordre de la personne (un double-clic) : il passe devant, et devient le départ de la chaîne.
  await hostReloadsFrame(page, app, { ouverture: WHAT(1) });
  const another = await shown(app);
  check('une ouverture d’un autre fichier (« Départ A défaut ») est un ordre : c’est lui qui s’ouvre', another.current === '1', another);
  const newFirst = await entryOf(page);
  check('le fichier du départ devient celui-là (`o` = 1)', !!newFirst && newFirst.o === '1' && newFirst.i === '1', newFirst);

  const cases = [
    ['plus vieux que cinq minutes (« partie », 6 minutes)', setMarker('3', 6 * MIN, 1, DOC_KEY, '2'), '2'],
    ['sans `o` (un marqueur d’avant ce correctif)', setMarker('3', 1000, 1, DOC_KEY, null), '2'],
    ['d’un AUTRE document de Grist', setMarker('3', 1000, 1, 'autre.exemple/zzzzzzzz', '2'), '2'],
    ['dont le document de l’écran est déjà le fichier ordonné', setMarker('2', 1000, 1, DOC_KEY, '2'), '2'],
    ['de quatre minutes (« partie »), dans le temps d’un rejeu', setMarker('3', 4 * MIN, 1, DOC_KEY, '2'), '3'],
  ];
  for (const [label, between, expected] of cases) {
    await hostReloadsFrame(page, app, { ouverture: WHAT(2), between });
    const now = await shown(app);
    check(`ouverture du fichier 2 et marqueur ${label} : ${expected === '3' ? 'le document de l’écran (« Départ C ») passe devant' : 'l’ordre de GFS (« Départ B »)'}`, now.current === expected, now);
  }
  await hostReloadsFrame(page, app, { ouverture: NEW_DOCUMENT, between: setMarker('3', 1000, 1, DOC_KEY, '2') });
  const blank = await shown(app);
  check('un « Nouveau » de GFS n’est jamais un rejeu : il s’ouvre vierge, même avec ce marqueur', blank.current === 'null', blank);
  await page.context().close();
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
console.log('\n2 ter) GFS dit lui-même qu\u2019il refait le cadre (raison `rechargement`, consigne 128) : le document gardé revient, quel que soit son âge');
{
  const { page, app } = await openGfs();
  check('départ : « Départ B » ouvert par GFS', (await shown(app)).current === '2', await shown(app));

  // a) un autre document ouvert dans l'app SANS que la personne quitte le cadre : le marqueur le dit aussitôt (« à chaque ouverture »), il n'attend ni la perte ni le retour du clavier.
  await backInFrame(page, app);
  const before = await entryOf(page);
  await app.evaluate(() => { const s = document.getElementById('template-select'); s.value = '3'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await sleep(900);
  const noted = await entryOf(page);
  check('la personne ouvre « Départ C » dans l\u2019app sans quitter le cadre : le marqueur dit « Départ C » (ligne 3) tout de suite, de retour (a: 0)', !!noted && noted.i === '3' && noted.a === 0 && !!before && before.i === '2', { before, noted });

  // b) GFS refait le cadre et le dit : le document du marqueur revient, même vieux de trois heures (la personne était dans l'interface de GFS) ; sans la raison, le même marqueur ne rouvre rien (vingt minutes au plus).
  await hostReloadsFrame(page, app, { ouverture: RELOADED });
  const reopened = await shown(app);
  check('GFS refait le cadre avec la raison `rechargement` : le dernier document de l\u2019écran (« Départ C »), pas celui que GFS avait désigné au départ', reopened.current === '3' && reopened.name === 'Départ C' && /Contenu C/.test(reopened.text), reopened);
  await hostReloadsFrame(page, app, { ouverture: RELOADED, between: setMarker('2', 3 * 60 * MIN, 1) });
  check('marqueur « partie » écrit il y a trois heures : « Départ B » revient quand même (GFS dit que c\u2019est un rechargement)', (await shown(app)).current === '2', await shown(app));
  await hostReloadsFrame(page, app, { ouverture: RELOADED, between: setMarker('3', 20 * 60 * 60 * 1000, 0) });
  check('même un marqueur « de retour » vieux de vingt heures : « Départ C » revient', (await shown(app)).current === '3', await shown(app));
  await hostReloadsFrame(page, app, { between: setMarker('2', 3 * 60 * MIN, 1) });
  check('la même chose SANS la raison (le cadre refait sans rien qui le dise) : le marqueur trop vieux ne rouvre rien, l\u2019ordre habituel (le ★)', (await shown(app)).current === '1', await shown(app));

  // c) ce qui ne rouvre rien malgré la raison : un marqueur d'un AUTRE document de Grist, pas de marqueur du tout, un document sans ligne.
  await hostReloadsFrame(page, app, { ouverture: RELOADED, between: setMarker('2', 1000, 1, 'autre.exemple/zzzzzzzz') });
  check('`rechargement` et un marqueur d\u2019un autre document de Grist : rien n\u2019est rouvert, l\u2019ordre habituel (le ★)', (await shown(app)).current === '1', await shown(app));
  await hostReloadsFrame(page, app, { ouverture: RELOADED, between: noMarker });
  check('`rechargement` sans aucun marqueur : l\u2019ordre habituel (le ★), jamais un document vide', (await shown(app)).current === '1', await shown(app));
  await hostReloadsFrame(page, app, { ouverture: RELOADED, between: setRaw('{pas du json') });
  check('`rechargement` et un marqueur illisible : l\u2019ordre habituel (le ★)', (await shown(app)).current === '1', await shown(app));

  // d) GFS désigne pourtant un fichier avec la raison (un `affiche` futur) : c'est lui qui s'ouvre, le marqueur ne passe pas devant.
  await hostReloadsFrame(page, app, { ouverture: { fichier: { id: '3', type: 'modele' }, type: '', dossier: '', raison: 'rechargement' }, between: setMarker('2', 1000, 0) });
  check('`rechargement` avec un fichier désigné (« Départ C ») : c\u2019est lui qui s\u2019ouvre, pas le document gardé', (await shown(app)).current === '3', await shown(app));

  // e) le marqueur n'est pas retiré par la lecture : un second rechargement de suite rouvre aussi le même document.
  await hostReloadsFrame(page, app, { ouverture: RELOADED, between: setMarker('2', 1000, 1) });
  check('`rechargement` : « Départ B » revient', (await shown(app)).current === '2', await shown(app));
  await hostReloadsFrame(page, app, { ouverture: RELOADED });
  check('un second `rechargement` de suite rouvre le même document', (await shown(app)).current === '2', await shown(app));
  await page.context().close();
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
console.log('\n3) Un GFS sans espace pour l’app (d’avant la consigne 024) : rien n’est écrit, rien n’est rouvert, rien ne casse');
{
  const { page, app } = await openGfs({ stockage: null });
  check('départ : « Départ B » ouvert', (await shown(app)).current === '2', await shown(app));
  await backInFrame(page, app);
  await leaveFrame(page);
  await hostReloadsFrame(page, app);
  const back = await shown(app);
  check('le cadre rechargé suit l’ordre habituel (le ★) : sans espace, le cadre isolé n’a nulle part où garder le document', back.current === '1', back);
  check('aucun appel `stockage.ecrire` : GFS ne le connaît pas', (await allWrites(page)) === 0, await allWrites(page));
  await hostReloadsFrame(page, app, { ouverture: RELOADED });
  check('la raison `rechargement` n\u2019y change rien : sans espace chez GFS il n\u2019y a rien à rouvrir, l\u2019ordre habituel (le ★)', (await shown(app)).current === '1', await shown(app));
  await page.context().close();
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
for (const [lang, scheme] of [['fr', 'light'], ['en', 'dark']]) {
  console.log(`\n4) Enregistrement automatique coupé pour ce document (${lang}, ${scheme}) : le document revient, tenu coupé, rien n’est écrit par-dessus`);
  const words = T[lang];
  const { page, app } = await openGfs({ lang, colorScheme: scheme });
  check('départ : « Départ B » ouvert', (await shown(app)).current === '2', await shown(app));
  // La ligne « Enregistrement automatique » du menu d’Enregistrer, à la vraie souris (le menu s’ouvre au survol).
  const save = await centerOf(app, '#btn-save');
  await page.mouse.move(save.x - 8, save.y, { steps: 2 });
  await page.mouse.move(save.x, save.y, { steps: 3 });
  await sleep(450);
  const row = await centerOf(app, '#v2-btn-autosave');
  await page.mouse.move(save.x, row.y, { steps: 8 });
  await page.mouse.move(row.x, row.y, { steps: 4 });
  await page.mouse.click(row.x, row.y);
  await sleep(500);
  await page.mouse.move(save.x + 140, save.y + 120, { steps: 4 });
  await sleep(250);
  check('l’enregistrement automatique est coupé pour ce document', (await shown(app)).cutOff === true && (await shown(app)).status === words.cut, await shown(app));
  await typeAtEnd(page, app, ' non enregistré');
  await sleep(3500);
  check('coupé : ce qui est tapé n’est PAS écrit dans le document', !((await stored(app, 2)) || '').includes('non enregistré'), await stored(app, 2));

  await leaveFrame(page);
  await hostReloadsFrame(page, app);
  const back = await shown(app);
  check('le cadre rechargé rouvre « Départ B », pas le ★', back.current === '2' && back.name === 'Départ B', back);
  const dlg = await dialogOf(app);
  check('la fenêtre « ' + words.title + ' » est là, avec « ' + words.keepOff + ' » : le document est tenu coupé', dlg.open && dlg.title === words.title && dlg.buttons.some(b => b.label === words.keepOff), dlg);
  check('derrière la fenêtre rien n’est écrit : ni le texte non enregistré, ni une réécriture du document', back.cutOff === true && !((await stored(app, 2)) || '').includes('non enregistré'), { back, stored: await stored(app, 2) });
  await page.context().close();
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
// Ce que la personne voit pendant un « Nouveau » de GFS : le document de l'écran et l'écran d'attente (`pp-opening`) à chaque instant, par un échantillon toutes les 8 ms ET par un observateur de la classe de <html> (une
// prise d'écran d'attente qui se rend dans le même tour de la boucle d'événements ne laisserait aucun échantillon : `raised` ne dépend que de l'observateur).
const TRACE = `(function () {
  window.__trace = []; window.__raised = [];
  const html = () => document.documentElement;
  const veilNow = () => html().classList.contains('pp-opening') || !!document.getElementById('pp-opening-hold');
  const snap = () => ({ at: Date.now(), id: typeof Templates !== 'undefined' && Templates.getCurrentId ? String(Templates.getCurrentId()) : 'n/a', text: ((document.querySelector('#editor-container .tiptap') || {}).textContent || '').slice(0, 14), veil: veilNow() });
  let last = '';
  const note = () => { const row = snap(); const key = row.id + '|' + row.text + '|' + row.veil; if (key !== last) { last = key; window.__trace.push(row); } };
  setInterval(() => { try { note(); } catch (e) { /* la page n'est pas encore là */ } }, 8);
  const watch = () => {
    if (!html() || !document.body) return false;
    // L'écran d'attente remonte : la classe d'<html> (le démarrage) ou la feuille pp-opening-hold (un appel de GFS qui remplace le document).
    new MutationObserver((records) => { records.forEach((r) => { const was = (r.oldValue || '').split(/\\s+/).indexOf('pp-opening') >= 0; if (!was && html().classList.contains('pp-opening')) window.__raised.push(Date.now()); }); try { note(); } catch (e) { /* idem */ } }).observe(html(), { attributes: true, attributeFilter: ['class'], attributeOldValue: true });
    new MutationObserver((records) => { records.forEach((r) => { r.addedNodes.forEach((n) => { if (n.id === 'pp-opening-hold') window.__raised.push(Date.now()); }); }); try { note(); } catch (e) { /* idem */ } }).observe(document.body, { childList: true });
    return true;
  };
  if (!watch()) { const iv = setInterval(() => { if (watch()) clearInterval(iv); }, 1); }
})();`;
// Le GFS simulé envoie l'appel `ouvrir { Nouveau }` `__lateMs` après avoir servi le premier contexte (page parente seulement).
const LATE_NEW = `if (window === window.top) { const iv = setInterval(() => { const s = window.__gfsStub; if (s && s.calls && s.calls.some(c => c.nom === 'contexte')) { clearInterval(iv); setTimeout(() => { window.__t0 = Date.now(); s.ouvrir(${JSON.stringify(NEW_DOCUMENT)}).then(r => { window.__reply = r; window.__replyAt = Date.now(); }); }, window.__lateMs || 150); } }, 2); }`;
const SHOWS_DOC = row => !['null', 'n/a', 'undefined'].includes(row.id);
// L'appel part sans qu'on attende sa réponse : une question d'enregistrement la retient tant que la personne n'a pas répondu.
const askOpen = (page, args) => page.evaluate((a) => { window.__t0 = Date.now(); window.__reply = null; window.__gfsStub.ouvrir(a).then((r) => { window.__reply = r; window.__replyAt = Date.now(); }); }, args);
const askNew = page => askOpen(page, NEW_DOCUMENT);
const veilOn = app => app.evaluate(() => document.documentElement.classList.contains('pp-opening') || !!document.getElementById('pp-opening-hold'));
// Après l'appel : le moment où l'écran d'attente est remonté, puis tout ce qui a été vu à partir de là.
async function seenAfter(page, app, expect = 'null') {
  const t0 = await page.evaluate(() => window.__t0);
  const { trace, raised } = await app.evaluate(() => ({ trace: window.__trace, raised: window.__raised }));
  const rise = raised.find(at => at >= t0 - 5);
  const after = rise == null ? [] : trace.filter(row => row.at >= rise);
  const flashes = after.filter(row => !row.veil && SHOWS_DOC(row) && row.id !== expect);   // le document demandé, lui, se montre à la fin
  // Le premier échantillon sans écran d'attente après qu'il est remonté : c'est déjà la page blanche (l'écran se retire dans le tour qui l'ouvre ; un échantillon ne tombe pas toujours entre les deux).
  const lifted = after.find(row => !row.veil);
  return { t0, rise, flashes, liftedOnBlank: !!lifted && lifted.id === expect, after };
}
async function replied(page) { await page.waitForFunction(() => !!window.__reply, null, { timeout: 30000 }); await sleep(450); return page.evaluate(() => window.__reply); }

console.log('\n5) « Nouveau » de GFS : le document d’avant ne reste pas à l’écran avant la page blanche');
{
  // (a) Le cadre vit sur « Départ B » (GFS l’a ouvert depuis l’explorateur) ; la personne retourne chez GFS, clique « Nouveau » : GFS montre le cadre puis envoie l’appel.
  const { page, app } = await openGfs({ init: TRACE });
  await sleep(300);
  check('(a) départ : le cadre montre « Départ B », sans écran d’attente', (await shown(app)).current === '2' && (await veilOn(app)) === false, await shown(app));
  await askNew(page);
  const reply = await replied(page);
  const seen = await seenAfter(page, app);
  check('(a) l’appel reçoit `{ ouvert: true }`', !!reply.data && reply.data.ouvert === true, reply);
  check('(a) l’écran d’attente recouvre le plan de travail dès que l’appel est reçu (le document d’avant n’attend plus l’enregistrement à découvert)', seen.rise != null, seen);
  check('(a) à partir de là, jamais un document à l’écran sans l’écran d’attente', seen.flashes.length === 0, seen.flashes);
  check('(a) l’écran d’attente ne se retire que sur la page blanche', seen.liftedOnBlank, seen.after);
  const end = await shown(app);
  check('(a) à la fin : la page blanche, sans écran d’attente, sans phrase restée', end.current === 'null' && !end.text.trim() && (await veilOn(app)) === false, end);
  await page.context().close();
}
{
  // (b) Le cadre repart sans ordre (GFS l’a démarré à l’arrivée sur la vue, ou « Ouvrir » de la fenêtre des apps) : il montre le dernier document, d’après le marqueur ; puis « Nouveau », bien après la fin du démarrage.
  const marker = JSON.stringify({ [DOC_KEY]: { i: '2', t: Date.now() - 4000, a: 1 } });
  const { page, app } = await t.openPage({ hosted: true, framed: true, seed: SEED, init: SAME_DOC + TRACE, stub: { stockage: { ...SEEN, [KEY]: marker }, ouverture: null } });
  await sleep(2500);
  check('(b) départ : le cadre démarré sans ordre montre le dernier document (« Départ B »), l’écran d’attente est parti', (await shown(app)).current === '2' && (await veilOn(app)) === false, await shown(app));
  await askNew(page);
  const reply = await replied(page);
  const seen = await seenAfter(page, app);
  check('(b) l’appel reçoit `{ ouvert: true }`', !!reply.data && reply.data.ouvert === true, reply);
  check('(b) l’écran d’attente remonte dès que l’appel est reçu', seen.rise != null, seen);
  check('(b) à partir de là, jamais un document à l’écran sans l’écran d’attente', seen.flashes.length === 0, seen.flashes);
  check('(b) l’écran d’attente ne se retire que sur la page blanche', seen.liftedOnBlank, seen.after);
  const end = await shown(app);
  check('(b) à la fin : la page blanche, sans écran d’attente', end.current === 'null' && !end.text.trim() && (await veilOn(app)) === false, end);
  await page.context().close();
}
{
  // (c) L’appel arrive PENDANT le démarrage (150 ms après le contexte) : le démarrage finit derrière l’écran d’attente, qui ne se retire qu’à la page blanche.
  const marker = JSON.stringify({ [DOC_KEY]: { i: '2', t: Date.now() - 4000, a: 1 } });
  const { page, app } = await t.openPage({ hosted: true, framed: true, seed: SEED, init: SAME_DOC + TRACE + 'window.__lateMs = 150;' + LATE_NEW, stub: { stockage: { ...SEEN, [KEY]: marker }, ouverture: null } });
  const reply = await replied(page);
  const { trace } = await app.evaluate(() => ({ trace: window.__trace }));
  const visible = trace.filter(row => !row.veil && SHOWS_DOC(row));
  check('(c) l’appel reçoit `{ ouvert: true }`', !!reply.data && reply.data.ouvert === true, reply);
  check('(c) pendant tout le démarrage et l’ouverture, jamais un document à l’écran sans l’écran d’attente', visible.length === 0, visible);
  const end = await shown(app);
  check('(c) à la fin : la page blanche, sans écran d’attente', end.current === 'null' && !end.text.trim() && (await veilOn(app)) === false, end);
  await page.context().close();
}
{
  // (d) Des modifications que l’app ne peut pas enregistrer seule (enregistrement automatique coupé) : la question se pose, et se lit devant le document, pas devant l’écran d’attente.
  const { page, app } = await openGfs();
  check('(d) départ : « Départ B » ouvert', (await shown(app)).current === '2', await shown(app));
  const save = await centerOf(app, '#btn-save');
  await page.mouse.move(save.x - 8, save.y, { steps: 2 });
  await page.mouse.move(save.x, save.y, { steps: 3 });
  await sleep(450);
  const row = await centerOf(app, '#v2-btn-autosave');
  await page.mouse.move(save.x, row.y, { steps: 8 });
  await page.mouse.move(row.x, row.y, { steps: 4 });
  await page.mouse.click(row.x, row.y);
  await sleep(500);
  await page.mouse.move(save.x + 140, save.y + 120, { steps: 4 });
  await typeAtEnd(page, app, ' à garder');
  await sleep(600);
  check('(d) l’enregistrement automatique est coupé et du texte attend : rien n’est écrit', (await shown(app)).cutOff === true && !((await stored(app, 2)) || '').includes('à garder'), await shown(app));
  await askNew(page);
  await app.waitForFunction(() => { const ov = document.getElementById('pp-dialog-modal'); return !!ov && getComputedStyle(ov).display !== 'none'; }, null, { timeout: 15000 }).catch(() => {});
  await sleep(300);
  const dlg = await dialogOf(app);
  const during = await shown(app);
  check('(d) la question « Enregistrer / Ne pas enregistrer / Annuler » est posée', dlg.open && dlg.buttons.length >= 2, dlg);
  check('(d) elle se lit devant le document (« Départ B »), l’écran d’attente est retiré', during.current === '2' && (await veilOn(app)) === false, { during, veil: await veilOn(app) });
  await page.keyboard.press('Escape');
  const reply = await replied(page);
  const end = await shown(app);
  check('(d) « Annuler » : la personne reste sur « Départ B », `{ ouvert: false }`, aucun écran d’attente', !!reply.data && reply.data.ouvert === false && end.current === '2' && (await veilOn(app)) === false, { reply, end });
  await page.context().close();
}

{
  // (e) Un double-clic sur un AUTRE fichier dans GFS, le cadre vivant sur « Départ B » : même chose, le document d'avant ne reste pas à l'écran le temps d'ouvrir le bon.
  const { page, app } = await openGfs({ init: TRACE });
  await sleep(300);
  check('(e) départ : « Départ B » ouvert', (await shown(app)).current === '2', await shown(app));
  await askOpen(page, WHAT(3));
  const reply = await replied(page);
  const seen = await seenAfter(page, app, '3');
  check('(e) l’appel reçoit `{ ouvert: true }`', !!reply.data && reply.data.ouvert === true, reply);
  check('(e) l’écran d’attente remonte dès que l’appel est reçu', seen.rise != null, seen);
  check('(e) à partir de là, jamais un document à l’écran sans l’écran d’attente', seen.flashes.length === 0, seen.flashes);
  check('(e) l’écran d’attente ne se retire que sur le document demandé (« Départ C »)', seen.liftedOnBlank, seen.after);
  const end = await shown(app);
  check('(e) à la fin : « Départ C », sans écran d’attente', end.current === '3' && end.name === 'Départ C' && (await veilOn(app)) === false, end);
  // Le document déjà à l’écran : rien ne change, aucun écran d’attente ne se pose.
  await app.evaluate(() => { window.__raised.length = 0; });
  await askOpen(page, WHAT(3));
  const again = await replied(page);
  check('(e) le même fichier encore : `{ ouvert: true }`, aucun écran d’attente', !!again.data && again.data.ouvert === true && (await app.evaluate(() => window.__raised.length)) === 0 && (await veilOn(app)) === false, again);
  await page.context().close();
}
{
  // (f) L’écran d’attente tient quel que soit le défilement du document d’avant, et sur la Lecture. L’écran du démarrage est un pseudo-élément de l’éditeur : il défile avec lui. La feuille de l’appel est posée en `fixed`
  // sur le rectangle du plan de travail affiché.
  const { app, page } = await openGfs();
  const area = () => app.evaluate(() => {
    const veil = document.getElementById('pp-opening-hold');
    const box = ['editor-container', 'reader-container'].map(id => document.getElementById(id)).find(n => n && n.getClientRects().length > 0);
    if (!veil || !box) return { veil: !!veil, box: !!box };
    const v = veil.getBoundingClientRect(); const b = box.getBoundingClientRect();
    return { id: box.id, fixed: getComputedStyle(veil).position, top: Math.round(v.top - b.top), left: Math.round(v.left - b.left), width: Math.round(v.width - b.width), height: Math.round(v.height - b.height), z: getComputedStyle(veil).zIndex };
  });
  await app.evaluate(() => { const box = document.getElementById('editor-container'); const spacer = document.createElement('div'); spacer.id = 'zz-spacer'; spacer.style.height = '4000px'; box.append(spacer); box.scrollTop = 1500; });
  await sleep(200);
  const scrolled = await app.evaluate(() => document.getElementById('editor-container').scrollTop);
  check('(f) l’éditeur est bien défilé de plus de mille pixels', scrolled > 1000, scrolled);
  await app.evaluate(() => { window.__release = FirstContact.holdOpeningScreen(); });
  const onEditor = await area();
  check('(f) éditeur défilé : la feuille d’attente est posée sur le plan de travail affiché, à sa taille', onEditor.id === 'editor-container' && onEditor.fixed === 'fixed' && Math.abs(onEditor.top) <= 1 && Math.abs(onEditor.left) <= 1 && Math.abs(onEditor.width) <= 1 && Math.abs(onEditor.height) <= 1, onEditor);
  const zOk = await app.evaluate(() => { const veil = document.getElementById('pp-opening-hold'); if (!veil) return false; const menu = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--z-menu'), 10); return parseInt(getComputedStyle(veil).zIndex, 10) < menu; });
  check('(f) elle est sous les menus et les fenêtres', zOk === true, await area());
  await app.evaluate(() => { window.__release(); });
  check('(f) rendue, elle disparaît', (await app.evaluate(() => !document.getElementById('pp-opening-hold'))) === true);
  await app.evaluate(() => { document.getElementById('zz-spacer').remove(); });
  await app.evaluate(() => document.getElementById('btn-mode-read').click());
  await app.waitForFunction(() => { const r = document.getElementById('reader-container'); return !!r && r.getClientRects().length > 0; }, null, { timeout: 15000 });
  await sleep(300);
  await app.evaluate(() => { window.__release = FirstContact.holdOpeningScreen(); });
  const onReader = await area();
  check('(f) Lecture : la feuille d’attente est posée sur la Lecture, à sa taille', onReader.id === 'reader-container' && onReader.fixed === 'fixed' && Math.abs(onReader.top) <= 1 && Math.abs(onReader.left) <= 1 && Math.abs(onReader.width) <= 1 && Math.abs(onReader.height) <= 1, onReader);
  await app.evaluate(() => { window.__release(); });
  await page.context().close();
}
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
console.log('\n6) La mémoire du dernier document ne concurrence pas le modèle choisi pour la vue (14/12)');
{
  // Réglages > Vue : « Départ C » s'ouvre sur cette vue (option `modeleDeLaVue`). Le cadre démarre sans ordre de GFS (l'arrivée sur la vue) alors que le marqueur dit « Départ B » : la devinette passe APRÈS le choix de la vue.
  const VIEW_C = seedModels({ options: { modeleDeLaVue: '3' } });
  const marker = JSON.stringify({ [DOC_KEY]: { i: '2', t: Date.now() - 4000, a: 1 } });
  const start = async (stub, seed = VIEW_C) => {
    const opened = await t.openPage({ hosted: true, framed: true, seed, init: SAME_DOC, stub: { langue: 'fr', ...stub } });
    await sleep(2200);
    return opened;
  };
  let o = await start({ stockage: { ...SEEN, [KEY]: marker }, ouverture: null });
  let got = await shown(o.app);
  check('une vue qui a son modèle (« Départ C ») : il s’ouvre, pas le dernier document du marqueur (« Départ B »)', got.current === '3' && got.name === 'Départ C', got);
  await o.page.context().close();

  o = await start({ stockage: { ...SEEN, [KEY]: marker }, ouverture: null }, seedModels());
  got = await shown(o.app);
  check('sans modèle choisi pour la vue : le dernier document du marqueur revient, avant le ★ (rien de changé pour le cadre rechargé)', got.current === '2' && got.name === 'Départ B', got);
  await o.page.context().close();

  o = await start({ stockage: { ...SEEN, [KEY]: marker }, ouverture: RELOADED });
  got = await shown(o.app);
  check('GFS dit « rechargement » : c’est un ordre, le document du marqueur passe devant le modèle de la vue', got.current === '2' && got.name === 'Départ B', got);
  await o.page.context().close();

  o = await start({ stockage: { ...SEEN, [KEY]: JSON.stringify({ [DOC_KEY]: { i: '2', t: Date.now() - 4000, a: 1, o: '3' } }) }, ouverture: WHAT(3) });
  got = await shown(o.app);
  check('GFS rejoue sa première ouverture (« Départ C », le même fichier que le marqueur dit être celui du départ) : le document de l’écran passe devant', got.current === '2', got);
  await o.page.context().close();

  o = await start({ stockage: { ...SEEN, [KEY]: marker }, ouverture: WHAT(1) });
  got = await shown(o.app);
  check('un fichier que GFS désigne passe devant tout (« Départ A défaut »)', got.current === '1', got);
  await o.page.context().close();
}

await t.finish();
