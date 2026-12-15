#!/usr/bin/env node
// L'OUVERTURE SANS ATTENDRE LA TABLE DES MODÈLES (15/12, Antoine : « l'ouverture reste super longue, genre 10 à 20 secondes »). La table `Publipostage_Templates` porte les noms ET les contenus (42 Mo chez lui) : sa lecture entière
// prend 10 à 20 s, et tout ce qui l'attendait attendait autant. Le banc des chemins d'ouverture (table lue en 10 s) montrait cinq chemins qui l'attendaient : le cadre que GFS ou Grist recrée (le marqueur du dernier document :
// `reload`, `replay`, `guess`), l'arrivée sans fichier désigné (le ★), un appel `ouvrir` pour un AUTRE document reçu pendant la lecture, et le modèle de la vue ; seul le fichier que GFS désigne à l'ouverture s'ouvrait déjà depuis sa ligne.
// Ici la ligne du document que le démarrage ouvrira se lit seule par l'interface REST (js/early-preview.js : `aim`, le marqueur de js/frame-memory.js ou le ★ par son filtre), pose le cache partiel (js/early-open.js) et le
// document s'ouvre ; un autre document demandé pendant la lecture se lit de même (`EarlyOpen.ensureRow`). La table entière se lit ensuite, en fond, comme avant.
// Ce que les cas vérifient (la table met 8 s ; chaque « tout de suite » veut dire avant 4,5 s) :
//  1. GFS dit qu'il refait le cadre (`rechargement`) : le document du marqueur s'ouvre depuis sa ligne, la table n'est pas lue ; le marqueur garde le TYPE du document (`k`) pour la fois suivante ;
//  2. GFS rejoue sa première ouverture (le même fichier, alors que l'écran en montre un autre) : c'est le document de l'écran (marqueur) qui s'ouvre, jamais le fichier rejoué (sa ligne seule n'est pas lue : le cache partiel porte l'autre) ;
//  3. GFS ne désigne rien et le marqueur est frais : devinette, depuis sa ligne ; un marqueur d'avant le type (sans `k`) s'ouvre aussi depuis sa ligne ;
//  4. GFS ne désigne rien, pas de marqueur : le ★ du document s'ouvre depuis sa ligne (le filtre du serveur ne rend que lui) ; sans ligne marquée, ou un marqueur de type macro-modèle : la table entière se lit, comme avant ;
//  5. le modèle choisi pour la vue passe devant la devinette : sa ligne se lit seule et c'est lui qui s'ouvre (la devinette n'ouvre pas son document), sans la table ;
//  6. un appel `ouvrir` pour un AUTRE document pendant la lecture : sa ligne se lit seule, il s'ouvre tout de suite, GFS reçoit `{ ouvert: true }`, la liste et l'arbre le montrent, la table arrivée ne le défait pas ;
//     un document dont le texte désigne un autre modèle, un macro-modèle, ou une ligne que Grist refuse : l'appel attend la liste entière, comme avant, puis ouvre.
// Lancé par run-headless.mjs (groupe Node « openWithoutTable », cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-open-without-table.mjs
import { start, seedModels } from './gfs-page.mjs';

const t = await start({ name: 'verify-open-without-table', port: Number(process.env.OPEN_WITHOUT_TABLE_PORT || 9296) });
const { check } = t;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const BASE = 'http://grist.test/api/docs/DOC1';
const DOC_KEY = 'grist.test/DOC1';
const KEY = 'pp_frame_open';
const SLOW = 8000;
const SOON = 4500;
const SEEN = { pp_news_seen: '1.0' };   // la fenêtre des nouveautés déjà vue : elle ne s'ouvre pas toute seule

// Les lignes que « Grist » sert par REST : leurs textes ne sont pas ceux de la table (« Contenu A »...), pour qu'on voie d'où vient celui de l'écran.
const row = (id, name, text, extra = {}) => ({ id, fields: Object.assign({ Name: name, TemplateType: 'document', Margins: '', HeaderFooter: '', IsDefault: false, ModifiedAt: 1790000000, Content: '<h1>' + text + '</h1><p>Un paragraphe</p>' }, extra) });
const rowsOf = () => [
  row(1, 'Départ A défaut', 'LIGNE-A', { IsDefault: true }),
  row(2, 'Départ B', 'LIGNE-B'),
  row(3, 'Départ C', 'LIGNE-C'),
  row(4, 'Départ E email', 'LIGNE-E', { TemplateType: 'email', Subject: 'Objet', To: 'a@exemple.fr' }),
  row(5, 'Départ M macro', 'LIGNE-M', { TemplateType: 'macro', Content: JSON.stringify({ slots: [{ type: 'fixed', modeleId: 2 }] }) }),
  row(8, 'Départ L liée', 'LIGNE-L', { Content: '<p data-link-model="2" data-link-mode="push">LIGNE-L liée</p>' }),
  { id: 9, fields: { Name: 'Réglages du document', TemplateType: 'reglages', Content: JSON.stringify({ marqueur: 'reglages-lus-par-rest' }) } },
];
const LINKED = `\nadd(8, 'Départ L liée', '<p>Contenu L</p>', false, 'document'); stub.state.nextRowId.Publipostage_Modeles = 9;`;
const WHAT = (id, type = 'document', raison = 'explorateur') => ({ fichier: { id: String(id), type }, type: '', dossier: '', raison });
const RELOADED = { fichier: null, type: null, dossier: '', raison: 'rechargement' };
const marker = (i, { age = 1000, away = 1, k, o } = {}) => JSON.stringify({ [DOC_KEY]: Object.assign({ i: String(i), t: Date.now() - age, a: away }, k === undefined ? {} : { k }, o == null ? {} : { o: String(o) }) });

async function openIt({ ouverture = null, stockage = null, rows = rowsOf(), slowMs = SLOW, framed = true, seed = '', options = null, deny = null } = {}) {
  const seen = [];
  const opened = await t.openPage({
    hosted: true, framed: framed ? true : null, lang: 'fr', colorScheme: 'light', ready: false,
    init: `window.__stubDocId = 'DOC1';`,
    stub: Object.assign({ contextDelayMs: 300, ouverture }, stockage ? { stockage: Object.assign({}, SEEN, stockage) } : { stockage: Object.assign({}, SEEN) }),
    seed: seedModels(options ? { options } : {}) + `\nstub.state.tokenBaseUrl = ${JSON.stringify(BASE)}; stub.state.slowTable = 'Publipostage_Modeles'; stub.state.slowMs = ${slowMs};` + seed,
    before: async (p) => {
      await p.route('http://grist.test/**', async (route) => {
        const asked = new URL(route.request().url());
        seen.push(asked.pathname + asked.search);
        const cors = { 'Access-Control-Allow-Origin': '*' };
        if (deny && deny.on) return route.fulfill({ status: 403, headers: cors, contentType: 'application/json', body: '{"error":"refusé"}' });
        const filter = asked.searchParams.has('filter') ? JSON.parse(asked.searchParams.get('filter')) : {};
        if (/\/tables\/[^/]+\/records$/.test(asked.pathname)) {
          const found = rows.filter(r => (!filter.id || filter.id.includes(r.id)) && (!filter.TemplateType || filter.TemplateType.includes(r.fields.TemplateType)) && (!filter.IsDefault || filter.IsDefault.includes(!!r.fields.IsDefault)));
          return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ records: found }) });
        }
        return route.fulfill({ status: 404, headers: cors, contentType: 'application/json', body: '{}' });
      });
    },
  });
  return Object.assign(opened, { app: opened.app || opened.page, seen, at: Date.now() });
}
const showsText = (run, re, timeout = 40000) => run.app.waitForFunction((source) => { const e = typeof EditorCore !== 'undefined' && EditorCore.getEditor && EditorCore.getEditor(); return !!e && new RegExp(source).test(e.getText()); }, re.source, { timeout, polling: 50 }).then(() => Date.now() - run.at, () => -1);
const isComplete = (run, timeout = 40000) => run.app.waitForFunction(() => typeof Templates !== 'undefined' && Templates.isComplete(), null, { timeout, polling: 100 });
const look = app => app.evaluate(() => {
  const editor = EditorCore.getEditor && EditorCore.getEditor();
  const select = document.getElementById('template-select');
  return {
    complete: Templates.isComplete(), plan: EarlyOpen.plan(), text: editor ? editor.getText() : null, currentId: Templates.getCurrentId(), cached: Templates.getCached().length,
    options: Array.from(select.options).map(o => o.value), selected: select.value, defaultId: Templates.getDefaultId(), why: FrameMemory.why(),
    marker: (window.__gfsStub && window.__gfsStub.stockage && window.__gfsStub.stockage.pp_frame_open) || null,
  };
});
const parent = run => run.page.evaluate((key) => (window.__gfsStub && window.__gfsStub.stockage) ? window.__gfsStub.stockage[key] || null : null, KEY);

// --- 1. GFS refait le cadre (`rechargement`) : le document du marqueur depuis sa ligne ---
{
  const run = await openIt({ ouverture: RELOADED, stockage: { [KEY]: marker(2, { age: 3 * 3600 * 1000, k: 'document' }) } });
  const ms = await showsText(run, /LIGNE-B/);
  const view = await look(run.app);
  check('GFS refait le cadre (`rechargement`) : le document du marqueur (« Départ B ») est à l\'écran, depuis SA LIGNE, bien avant la fin de la table (8 s)', ms > 0 && ms < SOON && view.complete === false && view.plan === 'partial' && view.currentId === 2, { ms, view });
  check('le motif est « reload » et le cache partiel ne porte que ce document', view.why === 'reload' && view.cached === 1 && String(view.selected) === '2', view);
  await isComplete(run);
  await sleep(800);
  const done = await look(run.app);
  check('la table arrivée : 6 documents, le document de l\'écran reste « Départ B » avec le texte de sa ligne', done.complete === true && done.cached === 6 && done.currentId === 2 && /LIGNE-B/.test(done.text || ''), done);
  // Le marqueur garde le type du document (`k`) : la fois suivante, sa ligne se demande de son type.
  await sleep(1200);
  const written = JSON.parse((await parent(run)) || '{}')[DOC_KEY];
  check('le marqueur écrit par le cadre garde le TYPE du document (`k` : « document »)', !!written && written.i === '2' && written.k === 'document', written);
  await run.context.close();
}

// --- 2. GFS rejoue sa première ouverture : le document de l'écran (marqueur), jamais le fichier rejoué ---
{
  const run = await openIt({ ouverture: WHAT(1), stockage: { [KEY]: marker(2, { age: 10 * 1000, away: 0, k: 'document', o: 1 }) } });
  const ms = await showsText(run, /LIGNE-B/);
  const view = await look(run.app);
  check('GFS rejoue sa première ouverture (le fichier 1, alors que l\'écran montrait le 2) : « Départ B » s\'ouvre depuis sa ligne, avant la table', ms > 0 && ms < SOON && view.complete === false && view.currentId === 2 && view.why === 'replay', { ms, view });
  check('ce n\'est pas le fichier rejoué (« Départ A ») : son texte n\'est pas à l\'écran', !/LIGNE-A|Contenu A/.test(view.text || ''), view.text);
  await run.context.close();
}

// --- 3. GFS ne désigne rien, marqueur frais : devinette depuis sa ligne ; marqueur sans type ---
{
  const run = await openIt({ ouverture: null, stockage: { [KEY]: marker(2, { age: 5000, away: 1, k: 'document' }) } });
  const ms = await showsText(run, /LIGNE-B/);
  const view = await look(run.app);
  check('GFS ne désigne rien et le marqueur est frais : la devinette (« Départ B ») s\'ouvre depuis sa ligne, avant la table', ms > 0 && ms < SOON && view.complete === false && view.currentId === 2 && view.why === 'guess', { ms, view });
  await run.context.close();
  const old = await openIt({ ouverture: null, stockage: { [KEY]: marker(2, { age: 5000, away: 1 }) } });
  const oldMs = await showsText(old, /LIGNE-B/);
  const oldView = await look(old.app);
  check('un marqueur d\'avant le type (sans `k`) s\'ouvre aussi depuis sa ligne : tous les types qu\'une ligne seule ouvre sont demandés', oldMs > 0 && oldMs < SOON && oldView.complete === false && oldView.currentId === 2, { oldMs, oldView });
  await old.context.close();
}

// --- 4. Le ★, et ce qui garde la table entière ---
{
  const run = await openIt({ ouverture: null });
  const ms = await showsText(run, /LIGNE-A/);
  const view = await look(run.app);
  check('GFS ne désigne rien, pas de marqueur : le ★ du document (« Départ A ») s\'ouvre depuis sa ligne, avant la table', ms > 0 && ms < SOON && view.complete === false && view.plan === 'partial' && view.currentId === 1 && String(view.defaultId) === '1', { ms, view });
  const asked = run.seen.filter(entry => /IsDefault/.test(decodeURIComponent(entry)));
  check('c\'est le filtre du serveur qui ne rend que la ligne marquée (`IsDefault`), pas une lecture de toute la table', asked.length === 1, run.seen);
  await isComplete(run);
  await sleep(600);
  const done = await look(run.app);
  check('la table arrivée : le ★ reste le document de l\'écran, la liste est complète', done.complete === true && done.cached === 6 && done.currentId === 1, done);
  await run.context.close();

  const none = await openIt({ ouverture: null, rows: rowsOf().map(r => r.id === 1 ? Object.assign({}, r, { fields: Object.assign({}, r.fields, { IsDefault: false }) }) : r) });
  await sleep(1500);
  const noneView = await look(none.app);
  check('aucune ligne marquée (« IsDefault ») : la table entière se lit comme avant, le ★ vient d\'elle (plan « full », « Contenu A » après la lecture)', noneView.plan === 'full', noneView);
  await showsText(none, /Contenu A/);
  check('… et le ★ de la table (« Départ A ») finit par s\'ouvrir', (await look(none.app)).currentId === 1);
  await none.context.close();

  const macro = await openIt({ ouverture: RELOADED, stockage: { [KEY]: marker(5, { age: 1000, k: 'macro' }) } });
  await sleep(1500);
  const macroView = await look(macro.app);
  check('le marqueur dit un macro-modèle (ses emplacements désignent d\'autres documents) : la table entière se lit, comme avant', macroView.plan === 'full', macroView);
  await macro.context.close();
}

// --- 5. Le modèle choisi pour la vue passe devant la devinette ---
{
  const run = await openIt({ ouverture: null, stockage: { [KEY]: marker(2, { age: 5000, away: 1, k: 'document' }) }, options: { modeleDeLaVue: '3' } });
  const ms = await showsText(run, /LIGNE-C/);
  const view = await look(run.app);
  check('le modèle de la vue (« Départ C ») passe devant la devinette (« Départ B ») : sa ligne se lit seule, il s\'ouvre avant la table', ms > 0 && ms < SOON && view.complete === false && view.currentId === 3, { ms, view });
  check('la liste montre les deux documents lus (la devinette et celui de la vue), le choix de la vue est celui de l\'écran', view.options.indexOf('2') !== -1 && view.options.indexOf('3') !== -1 && String(view.selected) === '3', view);
  await run.context.close();
}

// --- 6. Un appel `ouvrir` pour un autre document pendant la lecture ---
{
  const run = await openIt({ ouverture: WHAT(2), framed: false, seed: LINKED });
  await showsText(run, /LIGNE-B/);
  const asked = Date.now();
  const reply = await run.app.evaluate(() => window.__gfsStub.call('ouvrir', { fichier: { id: '3', type: 'document' }, type: 'document', dossier: '', raison: 'explorateur' }));
  const took = Date.now() - asked;
  const view = await look(run.app);
  check('GFS demande un AUTRE document (« Départ C ») pendant la lecture de la table : il s\'ouvre tout de suite depuis sa ligne, la table n\'est pas lue', took < SOON && view.complete === false && view.currentId === 3 && /LIGNE-C/.test(view.text || ''), { took, view });
  check('GFS reçoit `{ ouvert: true }`', !!reply && !!reply.data && reply.data.ouvert === true, reply);
  check('le sélecteur de la liste montre les deux documents lus et le document ouvert est celui du choix', view.options.indexOf('2') !== -1 && view.options.indexOf('3') !== -1 && String(view.selected) === '3', view);
  await isComplete(run);
  await sleep(800);
  const done = await look(run.app);
  check('la table arrivée ne défait rien : « Départ C » reste à l\'écran, la liste est complète', done.complete === true && done.currentId === 3 && /LIGNE-C/.test(done.text || '') && done.cached >= 6, done);
  await run.context.close();

  // Ce que la ligne seule ne suffit pas à ouvrir : un texte qui désigne un autre modèle, un macro-modèle ; une ligne que Grist refuse.
  for (const [label, id, type] of [['un document dont le texte désigne un autre modèle (`data-link-model`)', 8, 'document'], ['un macro-modèle', 5, 'macro']]) {
    const waiting = await openIt({ ouverture: WHAT(2), framed: false, seed: LINKED });
    await showsText(waiting, /LIGNE-B/);
    const startedAt = Date.now();
    const answer = waiting.app.evaluate((wanted) => Promise.race([window.__gfsStub.call('ouvrir', { fichier: { id: String(wanted.id), type: wanted.type }, type: wanted.type, dossier: '', raison: 'explorateur' }), new Promise(resolve => setTimeout(() => resolve({ type: 'sans-reponse' }), 30000))]), { id, type });
    await sleep(1500);
    const during = await look(waiting.app);
    check(label + ' : l\'appel attend la liste entière (le cache partiel ne dit pas ce qu\'il désigne) : « Départ B » reste à l\'écran', during.complete === false && during.currentId === 2, during);
    const reply2 = await answer;
    check(label + ' : la liste arrivée, l\'appel est exécuté (GFS reçoit `{ ouvert: true }`) après la lecture entière', Date.now() - startedAt > SLOW - 3000 && !!reply2 && !!reply2.data && reply2.data.ouvert === true, { waited: Date.now() - startedAt, reply2 });
    await waiting.context.close();
  }
  const deny = { on: false };
  const refused = await openIt({ ouverture: WHAT(2), framed: false, deny });
  await showsText(refused, /LIGNE-B/);
  deny.on = true;
  const startedAt = Date.now();
  const answer = refused.app.evaluate(() => Promise.race([window.__gfsStub.call('ouvrir', { fichier: { id: '3', type: 'document' }, type: 'document', dossier: '', raison: 'explorateur' }), new Promise(resolve => setTimeout(() => resolve({ type: 'sans-reponse' }), 30000))]));
  const reply3 = await answer;
  check('Grist refuse la ligne (HTTP 403) : l\'appel attend la liste entière, comme avant, puis ouvre « Départ C » (de la table : « Contenu C »)', Date.now() - startedAt > SLOW - 3000 && !!reply3 && !!reply3.data && reply3.data.ouvert === true, { waited: Date.now() - startedAt, reply3 });
  await sleep(500);
  check('… le texte est celui de la table', /Contenu C/.test((await look(refused.app)).text || ''), (await look(refused.app)).text);
  await refused.context.close();
}

await t.finish();
