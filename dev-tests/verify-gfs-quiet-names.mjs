#!/usr/bin/env node
// Un import en coulisse dans un document aux NOMS D'AVANT (consigne GFS 117, point 4 ; contrats 5.4, point 1 : « une app en coulisse ne montre ni fenêtre ni message »), 700x400, GFS simulé qui joue le VRAI cadre :
// l'app est dans un <iframe> isolé (sans `allow-same-origin`), CACHÉ (`visibility: hidden`, la classe `app-frame--behind` de GFS) pendant tout l'import ; GFS ne le montre qu'ensuite, et lui rend le clavier
// (`frame.contentWindow.focus()` : js/broker/session.js `show` puis `focus`). La page parente joue GFS comme `quiet-import.js` : à peine le contexte servi, elle envoie l'appel `ouvrir` de raison `importer-en-coulisse`
// (le sondage de GFS est de 150 ms). Le faux Grist est en mode « migrate » : le widget tel qu'il est servi (la fenêtre de mise à jour des noms allumée, js/names-update.js, js/schema-columns.js, le vrai module du kit et sa vraie
// fenêtre) devant un document d'avant (dev-tests/verify-names-update.mjs : deux modèles, un commentaire, une règle de liaison).
// Avant la consigne, la fenêtre « Mise à jour des noms de vos tables » s'ouvrait dans le cadre caché, le démarrage l'attendait, l'appel `ouvrir` restait sans réponse (GFS : 121 s, puis une erreur) ; le « Fait quand » de la consigne :
// la fenêtre ne s'ouvre JAMAIS derrière l'explorateur, rien n'est écrit, aucun renommage en silence, et la manière choisie est dite à GFS. Ce que ça vérifie :
//  A. propriétaire, noms d'avant, l'appel arrive tout de suite après le contexte (le vrai déroulé) : `{ ouvert: false, raison }` (consigne 142 : la phrase « ce document attend une mise à jour des noms de l'app… ») ; AUCUNE fenêtre à l'écran (ni dans le cadre caché), AUCUNE écriture (ni renommage, ni création, ni ligne), le
//     document garde ses six tables d'avant ; l'app a démarré quand même (« Widget prêt. ») ; un second import reçoit `{ ouvert: false }` tout de suite ; GFS montre l'app : la fenêtre s'offre alors à la personne (la même, au clavier
//     et à la souris), un clic la met à jour, les tables passent à l'anglais, les modèles se lisent, et un import en coulisse suivant s'écrit dans la table anglaise, sous le nom du fichier ;
//  B. la fenêtre est DÉJÀ à l'écran quand l'appel arrive (une app qui démarre sans personne devant) : `{ ouvert: false }` tout de suite, sans attendre la personne, la fenêtre reste, et elle est faite quand la personne montre l'app ;
//  C. PAS propriétaire (GFS dit non) : l'app n'aurait jamais ouvert la fenêtre, l'import suit les noms que le document a (`{ ouvert: true }`, une ligne dans la table d'avant), aucune fenêtre, aucun renommage ;
//  D. l'import en coulisse que le CONTEXTE demande (l'app démarre pour lui) : la fenêtre ne s'ouvre pas, rien n'est écrit, elle s'offre quand la personne montre l'app ;
//  E. (point 5 de la consigne) un document SANS aucune table du widget, l'appel de GFS arrive AVANT que js/gfs-open.js soit chargé (le fichier est retenu 1,5 s : GFS appelle 150 ms après le contexte, l'app a alors à peine commencé à charger
//     ses scripts) : la question de l'app « Créer les tables du widget dans ce document ? » n'est JAMAIS posée dans le cadre caché (avant, l'annonce que GFS fait n'atteignait personne et la question restait posée, le démarrage et
//     l'import suspendus jusqu'au délai de GFS), GFS pose la sienne (une seule fenêtre), le modèle s'écrit, `{ ouvert: true }`.
// Lancé par run-headless.mjs (groupe Node « gfsQuietNames », cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-gfs-quiet-names.mjs
// GFS_QUIET_NAMES_PORT : le port du petit serveur (9811 par défaut) ; GFS_QUIET_NAMES_ONLY=E : un seul scénario (A, B, C, D ou E).
import { start } from './gfs-page.mjs';

const t = await start({ name: 'verify-gfs-quiet-names', port: Number(process.env.GFS_QUIET_NAMES_PORT || 9811) });
const { check } = t;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const OWNER = { proprietaire: true, responsableDe: [] };
const NOT_OWNER = { proprietaire: false, responsableDe: [] };
const NOTE = { name: 'note.md', mime: 'text/markdown', text: '# Titre importé\n\nTexte du fichier de GFS.' };
const SECOND = { name: 'suite.md', mime: 'text/markdown', text: '# Suite\n\nUn second fichier.' };
const THIRD = { name: 'fin.md', mime: 'text/markdown', text: '# Fin\n\nUn troisième fichier.' };
const WINDOW = '#nu-modal';
const PRIMARY = '#nu-modal .pp-modal-primary';
// Les trois tables que le document d'avant porte sous leur nom d'avant (le seed ci-dessous), et ce qu'elles deviennent : la fenêtre dit « 3 tables ».
const OLD = ['Publipostage_Modeles', 'Publipostage_Commentaires', 'Publipostage_LiensTables'];
const NEW = ['Publipostage_Templates', 'Publipostage_Comments', 'Publipostage_TableLinks'];
const hasOld = names => OLD.every(n => names.includes(n)) && NEW.every(n => !names.includes(n));
const hasNew = names => NEW.every(n => names.includes(n)) && OLD.every(n => !names.includes(n));
// Ce que tout démarrage de l'app écrit dans ce document, caché ou non (rien à voir avec l'import ni avec les noms) : les colonnes qui manquent à la table des modèles d'avant, la table des réglages de documents qu'il n'a pas, et la sonde de l'adresse
// e-mail (ajoutée puis retirée de sa propre table). Tout autre écriture - un renommage, une ligne de modèle - vient de l'import ou de la mise à jour des noms.
const STARTUP_WRITES = /^(AddVisibleColumn:Publipostage_Modeles|AddTable:Publipostage_TemplatePreferences|AddRecord:Publipostage_UserProbe|RemoveRecord:Publipostage_UserProbe)$/;
const otherWrites = log => log.filter(entry => !STARTUP_WRITES.test(entry));

// Le document d'avant, semé dans le faux Grist avant que le widget ne lise quoi que ce soit (comme dev-tests/verify-names-update.mjs) : deux modèles (les lignes 1 et 2), un commentaire, une règle de liaison, les libellés d'avant.
const SEED = `
  const seed = (table, rows) => {
    const columnar = stub.state.rows[table];
    rows.forEach(row => Object.keys(row).forEach(k => { if (!(k in columnar)) columnar[k] = columnar.id.map(() => null); }));
    rows.forEach(row => { columnar.id.push(row.id); Object.keys(columnar).forEach(k => { if (k !== 'id') columnar[k].push(k in row ? row[k] : null); }); });
    stub.state.nextRowId[table] = rows.reduce((max, row) => Math.max(max, row.id), 0) + 1;
  };
  seed('Publipostage_Modeles', [
    { id: 1, Nom: 'Facture', Contenu: '<p>Bonjour {{Nom}}</p>', Jeton: 'tok-facture', Margins: '20,20,20,20' },
    { id: 2, Nom: 'Devis', Contenu: '<p>Devis</p>', Jeton: 'tok-devis' },
  ]);
  seed('Publipostage_Commentaires', [{ id: 1, ModeleId: 1, CommentId: 'c1', Auteur: 'Alice', Texte: 'à relire', CreeLe: 1 }]);
  seed('Publipostage_LiensTables', [{ id: 1, TableCible: 'Factures', Mode: 'column', ColonneCible: 'Client', ColonneSource: 'Nom' }]);
  stub.setColumnLabels('Publipostage_Modeles', { DateModif: 'Dernière modification', HeaderFooter: 'En-tête / pied de page', Margins: 'Marges de page', EstParDefaut: 'Modèle par défaut' });
`;

// Ce que la page de l'essai fait avant les scripts : dans la page PARENTE (qui joue GFS), cacher le cadre dès sa naissance, armer les appels `ouvrir` prévus (`plan` : { tag, after, file }, `after` : les ms après la demande du
// contexte, le sondage de GFS est de 150 ms) et garder leurs réponses ; dans le CADRE de l'app, le mode « migrate », ce que la page a vu de la fenêtre des noms, les `focus` que le cadre a reçus et le démarrage fini.
const initFor = ({ plan = [], opening = null, names = 'migrate' }) => `
  (function () {
    if (window.parent === window) {
      window.__quiet = { replies: {}, pending: {} };
      const file = src => new File([src.text], src.name, { type: src.mime });
      const normal = src => ({ fichier: null, type: 'document', dossier: '', raison: 'importer-en-coulisse', importation: { valeur: 'markdown', fichier: file(src) } });
      window.__quietCall = (tag, src, ms) => {
        const at = performance.now();
        window.__quiet.pending[tag] = Promise.race([window.__gfsStub.call('ouvrir', normal(src)), new Promise(r => setTimeout(() => r({ type: 'sans-reponse' }), ms || 40000))])
          .then(reply => (window.__quiet.replies[tag] = { after: Math.round(performance.now() - at), reply }));
        return window.__quiet.pending[tag];
      };
      // Le cadre n'est montré qu'à la demande (GFS : \`show(true)\` puis \`focus()\`).
      window.__show = () => { const frame = document.querySelector('iframe[name="app"]'); frame.style.visibility = 'visible'; frame.contentWindow.focus(); };
      document.addEventListener('DOMContentLoaded', () => {
        document.querySelector('iframe[name="app"]').style.visibility = 'hidden';
        ${opening ? `window.__gfsStub.ouverture = { fichier: null, type: 'document', dossier: '', raison: 'importer-en-coulisse', importation: { valeur: 'markdown', fichier: file(${JSON.stringify(opening)}) } };` : ''}
      });
      const plan = ${JSON.stringify(plan)};
      const arm = () => {
        const stub = window.__gfsStub;
        if (!stub || !stub.calls || !stub.calls.some(call => call.nom === 'contexte')) { setTimeout(arm, 5); return; }
        plan.forEach(step => setTimeout(() => window.__quietCall(step.tag, step.file, step.ms), step.after));
      };
      arm();
    } else {
      window.__schemaNames = ${JSON.stringify(names)};
      window.__nu = { seen: [], focus: [], started: false, questions: 0, callAt: null, openAt: null };
      window.addEventListener('focus', () => window.__nu.focus.push(Math.round(performance.now())));
      // Quand l'appel \`ouvrir\` de GFS arrive dans le cadre, et quand js/gfs-open.js s'est inscrit (l'ordre de ces deux instants est ce que l'essai E tient).
      window.addEventListener('message', event => { const d = event.data; if (d && d.type === 'appel' && d.nom === 'ouvrir' && window.__nu.callAt === null) window.__nu.callAt = Math.round(performance.now()); }, true);
      const watchOpen = setInterval(() => { if (typeof GfsOpen !== 'undefined') { window.__nu.openAt = Math.round(performance.now()); clearInterval(watchOpen); } }, 5);
      document.addEventListener('DOMContentLoaded', () => {
        // La question de l'app « Créer les tables du widget dans ce document ? » (une fenêtre de l'app autre que celle des noms) : combien de fois elle s'est montrée.
        let questionShown = false;
        setInterval(() => {
          const open = Array.from(document.querySelectorAll('.pp-modal')).some(m => m.id !== 'nu-modal' && getComputedStyle(m).display !== 'none' && /table/i.test(m.textContent));
          if (open && !questionShown) window.__nu.questions += 1;
          questionShown = open;
        }, 40);
        const ready = FirstContact.ready.bind(FirstContact);
        FirstContact.ready = (...args) => { window.__nu.started = true; return ready(...args); };
        new MutationObserver(records => records.forEach(r => r.addedNodes.forEach(n => {
          if (n.nodeType === 1 && (n.id === 'nu-modal' || (n.querySelector && n.querySelector('#nu-modal')))) window.__nu.seen.push(Math.round(performance.now()));
        }))).observe(document.body, { childList: true, subtree: true });
      });
    }
  })();`;

// L'app dans le cadre isolé et caché ; la page rendue est la PARENTE (qui joue GFS), `app` le cadre.
// `seed` : le document (le document d'avant par défaut), `names` : le mode des noms du faux Grist dans le cadre, `slow` : { script, ms } - le fichier de l'app que le réseau retient (la page parente le sert après `ms`).
async function openBehind({ role, plan = [], opening = null, seed = SEED, names = 'migrate', slow = null }) {
  const consoleLines = [];
  const before = async page => {
    page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') consoleLines.push(m.type() + ' : ' + m.text()); });
    if (slow) await page.route(slow.script, async route => { await sleep(slow.ms); await route.continue(); });
  };
  const o = await t.openPage({ framed: true, hosted: true, ready: false, stub: { role, ouverture: null }, seed, init: initFor({ plan, opening, names }), lang: 'fr', before });
  return Object.assign(o, { consoleLines });
}
const nuState = app => app.evaluate(() => {
  const el = document.getElementById('nu-modal');
  return { seen: window.__nu.seen.slice(), focus: window.__nu.focus.slice(), started: window.__nu.started, modal: !!el && getComputedStyle(el).display !== 'none', questions: window.__nu.questions, callAt: window.__nu.callAt, openAt: window.__nu.openAt };
});
const hostWindows = app => app.evaluate(() => window.__gristStub.state.hostTables.windows.map(names => names.slice()));
const appModals = app => app.evaluate(() => Array.from(document.querySelectorAll('.pp-modal')).filter(m => getComputedStyle(m).display !== 'none').map(m => m.textContent.replace(/\s+/g, ' ').trim().slice(0, 120)));
const actionLog = app => app.evaluate(() => window.__gristStub.getActionLog().map(a => a[0] + ':' + a[1]));
const tableNames = app => app.evaluate(() => Object.keys(window.__gristStub.state.rows).filter(name => /^Publipostage_/.test(name) && name !== 'Publipostage_UserProbe'));
const modelNames = app => app.evaluate(() => {
  const rows = window.__gristStub.state.rows;
  const table = rows.Publipostage_Templates ? 'Publipostage_Templates' : 'Publipostage_Modeles';
  const column = table === 'Publipostage_Templates' ? 'Name' : 'Nom';
  return { table, names: rows[table] ? rows[table].id.map((id, i) => rows[table][column][i]) : [] };
});
const started = app => app.waitForFunction(() => window.__nu.started === true, null, { timeout: 90000 });
const replyOf = async (page, tag, ms = 60000) => {
  await page.waitForFunction(tag => !!window.__quiet.pending[tag], tag, { timeout: ms });
  return page.evaluate(tag => window.__quiet.pending[tag], tag);
};
const boxOf = (app, selector) => app.evaluate(sel => {
  const el = document.querySelector(sel);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top, right: r.right, bottom: r.bottom };
}, selector);
async function mouseClick(page, app, selector) {
  const box = await boxOf(app, selector);
  if (!box) throw new Error('introuvable : ' + selector);
  await page.mouse.move(box.x - 20, box.y - 10);
  await page.mouse.move(box.x, box.y, { steps: 4 });
  await page.mouse.click(box.x, box.y);
}
// GFS montre l'app et lui rend le clavier : le cadre n'est plus caché et prend le focus (js/broker/session.js). Rend si l'événement `focus` est vraiment arrivé dans le cadre (sinon l'essai le joue, et le dit).
async function showApp(page, app) {
  const before = (await nuState(app)).focus.length;
  await page.evaluate(() => window.__show());
  await sleep(300);
  let real = (await nuState(app)).focus.length > before;
  if (!real) {
    await app.evaluate(() => window.dispatchEvent(new Event('focus')));
    await sleep(100);
  }
  return real;
}
const quietConsole = lines => lines.every(line => !/\[(NamesUpdate|SchemaColumns|GfsOpen|GfsLink)\]/.test(line));
// GFS_QUIET_NAMES_ONLY=E : ne joue que le scénario dont le libellé commence par cette lettre.
const ONLY = process.env.GFS_QUIET_NAMES_ONLY || '';
async function scenario(label, work) {
  if (ONLY && !label.startsWith(ONLY + '.')) return;
  console.log('\n# ' + label);
  try { await work(); } catch (e) { check(label + ' : aucune exception', false, String(e && e.stack || e).slice(0, 700)); }
}

// --- A. propriétaire, noms d'avant, l'appel arrive tout de suite après le contexte ---------------------------------------------------------------------------------------------------------
await scenario('A. propriétaire, noms d\'avant, import en coulisse derrière l\'explorateur', async () => {
  const { page, app, context, consoleLines } = await openBehind({ role: OWNER, plan: [{ tag: 'one', after: 150, file: NOTE }] });
  const first = await replyOf(page, 'one');
  check('`{ ouvert: false }` : le document porte des noms d\'avant, rien ne s\'écrit avant que la personne ait vu la fenêtre', first.reply.type === 'reponse' && first.reply.data && first.reply.data.ouvert === false, first);
  check('… et la `raison` (consigne 142) le dit à GFS : le document attend la mise à jour des noms, la personne doit ouvrir l\'app puis déposer de nouveau le fichier', /^Ce document attend une mise à jour des noms de l’app : ouvrez l’app, répondez à sa question, puis déposez de nouveau le fichier\.$/.test(first.reply.data.raison || ''), first.reply.data);
  check('la réponse vient bien avant le délai de GFS (90 s pour démarrer, 120 s pour répondre)', first.after > 0 && first.after < 60000, first.after);
  let now = await nuState(app);
  check('AUCUNE fenêtre ne s\'est ouverte derrière l\'explorateur : ni à l\'écran, ni posée puis cachée', now.seen.length === 0 && now.modal === false, now);
  check('le cadre n\'a reçu aucun focus tant que GFS ne le montre pas (rien ne retient la fenêtre autrement)', now.focus.length === 0, now.focus);
  check('l\'app a démarré quand même (le démarrage n\'attend pas une fenêtre que personne ne voit)', now.started === true, now);
  check('AUCUNE écriture de l\'import ni du renommage : ni renommage, ni ligne de modèle (seul le démarrage a écrit : colonnes qui manquent, réglages, sonde)', same(otherWrites(await actionLog(app)), []), await actionLog(app));
  check('le document garde ses trois tables d\'avant sous leurs noms d\'avant, aucune table anglaise à leur place', hasOld(await tableNames(app)), await tableNames(app));
  const baseline = await actionLog(app);
  // Un second import, l'app démarrée : refusé tout de suite, sans attendre.
  await page.evaluate(({ src }) => window.__quietCall('two', src, 20000), { src: SECOND });
  const second = await replyOf(page, 'two');
  check('un second fichier : `{ ouvert: false }` tout de suite (l\'app est démarrée, la fenêtre attend encore la personne), avec la même `raison`', second.reply.data && second.reply.data.ouvert === false && second.after < 3000 && /^Ce document attend une mise à jour des noms de l’app : ouvrez l’app, répondez à sa question, puis déposez de nouveau le fichier\.$/.test(second.reply.data.raison || ''), second);
  check('toujours rien d\'écrit, toujours aucune fenêtre', same(await actionLog(app), baseline) && (await nuState(app)).seen.length === 0, await actionLog(app));

  // GFS montre l'app : la fenêtre s'offre à la personne.
  const real = await showApp(page, app);
  console.log('  (focus ' + (real ? 'reçu par le cadre, comme chez GFS' : 'joué par l\'essai : le navigateur de l\'essai ne l\'a pas envoyé') + ')');
  await app.waitForSelector(PRIMARY, { state: 'visible', timeout: 30000 });
  await sleep(350);
  const text = await app.evaluate(() => document.getElementById('nu-modal').textContent.replace(/\s+/g, ' ').trim());
  check('la fenêtre s\'ouvre devant la personne, la même que toujours (« Mise à jour des noms de vos tables », trois tables)', /Mise à jour des noms de vos tables/.test(text) && /3 tables/.test(text) && /Vos données ne changent pas/.test(text), text);
  check('rien n\'est écrit tant que la personne n\'a pas cliqué', same(await actionLog(app), baseline), await actionLog(app));
  await mouseClick(page, app, PRIMARY);
  await app.waitForSelector('#nu-modal .nu-ok', { state: 'visible', timeout: 30000 });
  await sleep(300);
  await mouseClick(page, app, PRIMARY);
  await app.waitForSelector(WINDOW, { state: 'detached', timeout: 30000 });
  const names = await tableNames(app);
  check('le vrai clic met à jour : les tables sont en anglais, plus aucun nom d\'avant', hasNew(names), names);
  const models = await app.evaluate(() => Templates.loadAll().then(list => list.map(model => model.nom).sort()));
  check('l\'app, démarrée sous les noms d\'avant, lit ses modèles sous les noms d\'après', same(models, ['Devis', 'Facture']), models);
  // Un import en coulisse suivant : le document est à jour, il s'écrit.
  await app.evaluate(() => { window.__gristStub.clearActionLog(); });
  await page.evaluate(({ src }) => window.__quietCall('three', src, 30000), { src: THIRD });
  const third = await replyOf(page, 'three');
  check('un import en coulisse suivant : `{ ouvert: true }`', third.reply.data && third.reply.data.ouvert === true, third);
  const after = await modelNames(app);
  check('le modèle est écrit dans la table anglaise, sous le nom du fichier', after.table === 'Publipostage_Templates' && after.names.includes('fin') && after.names.length === 3, after);
  const shown = await nuState(app);
  check('et la fenêtre ne s\'est ouverte qu\'une fois, devant la personne', shown.seen.length === 1, shown.seen);
  check('rien d\'anormal dans la console (ni [NamesUpdate], ni [SchemaColumns], ni [GfsOpen], ni [GfsLink])', quietConsole(consoleLines), consoleLines.filter(line => !quietConsole([line])));
  await context.close();
});

// --- B. la fenêtre est déjà à l'écran quand l'appel arrive -------------------------------------------------------------------------------------------------------------------------------
await scenario('B. la fenêtre des noms est déjà à l\'écran (cadre caché) quand l\'appel arrive', async () => {
  const { page, app, context } = await openBehind({ role: OWNER });
  await app.waitForSelector(PRIMARY, { state: 'attached', timeout: 90000 });
  await sleep(500);
  let now = await nuState(app);
  check('sans appel de GFS, l\'app qui démarre ouvre sa fenêtre comme avant (c\'est l\'appel qui dit qu\'elle est cachée) et le démarrage l\'attend', now.seen.length === 1 && now.started === false, now);
  await page.evaluate(({ src }) => window.__quietCall('late', src, 20000), { src: NOTE });
  const reply = await replyOf(page, 'late');
  check('`{ ouvert: false }` tout de suite : l\'appel n\'attend ni le démarrage ni la personne, et la `raison` dit ce que la personne doit faire', reply.reply.data && reply.reply.data.ouvert === false && reply.after < 3000 && /^Ce document attend une mise à jour des noms de l’app : ouvrez l’app, répondez à sa question, puis déposez de nouveau le fichier\.$/.test(reply.reply.data.raison || ''), reply);
  check('rien n\'est écrit', same(await actionLog(app), []), await actionLog(app));
  now = await nuState(app);
  check('la fenêtre n\'a pas été touchée : elle reste, et le démarrage l\'attend toujours', now.seen.length === 1 && now.started === false, now);
  await showApp(page, app);
  await app.waitForSelector(PRIMARY, { state: 'visible', timeout: 30000 });
  await mouseClick(page, app, PRIMARY);
  await app.waitForSelector('#nu-modal .nu-ok', { state: 'visible', timeout: 30000 });
  await sleep(300);
  await mouseClick(page, app, PRIMARY);
  await app.waitForSelector(WINDOW, { state: 'detached', timeout: 30000 });
  await started(app);
  const names = await tableNames(app);
  check('la personne la fait : les tables sont en anglais et l\'app démarre', hasNew(names), names);
  await context.close();
});

// --- C. pas propriétaire ----------------------------------------------------------------------------------------------------------------------------------------------------------------------
await scenario('C. pas propriétaire (GFS dit non) : l\'import suit les noms du document', async () => {
  const { page, app, context } = await openBehind({ role: NOT_OWNER, plan: [{ tag: 'one', after: 150, file: NOTE }] });
  const reply = await replyOf(page, 'one');
  check('`{ ouvert: true }` : la fenêtre ne s\'ouvrirait jamais pour cette personne, l\'import n\'attend pas', reply.reply.data && reply.reply.data.ouvert === true, reply);
  const models = await modelNames(app);
  check('le modèle est écrit dans la table d\'avant (noms que le document a), sous le nom du fichier', models.table === 'Publipostage_Modeles' && models.names.includes('note') && models.names.length === 3, models);
  const log = await actionLog(app);
  check('aucun renommage : une seule ligne écrite, celle du modèle, dans la table d\'avant (hors ce que tout démarrage écrit)', same(otherWrites(log), ['AddRecord:Publipostage_Modeles']), log);
  check('aucune fenêtre', (await nuState(app)).seen.length === 0, await nuState(app));
  await showApp(page, app);
  await sleep(1200);
  const after = await nuState(app);
  check('montrer l\'app n\'ouvre rien non plus (rien à mettre à jour pour elle)', after.seen.length === 0 && after.modal === false, after);
  check('le document garde ses noms d\'avant', hasOld(await tableNames(app)), await tableNames(app));
  await context.close();
});

// --- D. l'import en coulisse que le contexte demande --------------------------------------------------------------------------------------------------------------------------------------
await scenario('D. l\'import en coulisse est demandé par le contexte (l\'app démarre pour lui)', async () => {
  const { page, app, context } = await openBehind({ role: OWNER, opening: NOTE });
  await started(app);
  await sleep(1500);
  const now = await nuState(app);
  check('aucune fenêtre derrière l\'explorateur, le démarrage a fini', now.seen.length === 0 && now.modal === false && now.started === true, now);
  check('rien n\'est écrit par l\'import : il est refusé comme les autres (les noms ne sont pas à jour), ni modèle ni renommage', same(otherWrites(await actionLog(app)), []), await actionLog(app));
  check('le document garde ses noms d\'avant', hasOld(await tableNames(app)), await tableNames(app));
  await showApp(page, app);
  await app.waitForSelector(PRIMARY, { state: 'visible', timeout: 30000 });
  check('GFS montre l\'app : la fenêtre s\'offre à la personne', (await nuState(app)).seen.length === 1, await nuState(app));
  await context.close();
});

// --- E. un document sans aucune table du widget, l'appel arrive avant l'inscription de js/gfs-open.js ----------------------------------------------------------------------------------------------
// Un document NEUF : aucune table du widget (ni listée ni lisible : le faux Grist est exigeant comme le vrai, « Table not found »), des noms anglais ; GFS accorde dans sa fenêtre la création que l'import demande.
const NO_TABLES = `
  stub.state.tables = [];
  [stub.names.models, stub.names.links, stub.names.comments, 'Publipostage_UserProbe'].forEach(name => { delete stub.state.rows[name]; });
  stub.setStrictTables(true);
  stub.state.hostTables.mode = 'accept';
`;
await scenario('E. document sans table du widget : l\'appel de GFS arrive avant que js/gfs-open.js soit chargé', async () => {
  const { page, app, context, consoleLines } = await openBehind({ role: OWNER, plan: [{ tag: 'one', after: 150, file: NOTE, ms: 60000 }], seed: NO_TABLES, names: 'english', slow: { script: /\/js\/gfs-open\.js/, ms: 1500 } });
  const got = await replyOf(page, 'one', 90000);
  const now = await nuState(app);
  check('l\'essai tient son pari : l\'appel de GFS est arrivé dans le cadre AVANT que js/gfs-open.js se soit inscrit', now.callAt !== null && now.openAt !== null && now.callAt < now.openAt, { callAt: now.callAt, openAt: now.openAt });
  check('`{ ouvert: true }` : GFS accorde la création, le modèle s\'écrit', got.reply.type === 'reponse' && got.reply.data && got.reply.data.ouvert === true, got);
  check('… sans attendre le délai de GFS (120 s)', got.after < 60000, got.after);
  check('la question de l\'app « Créer les tables du widget dans ce document ? » n\'a JAMAIS été posée dans le cadre caché (GFS pose la sienne)', now.questions === 0 && (await appModals(app)).length === 0, { questions: now.questions, modals: await appModals(app) });
  const windows = await hostWindows(app);
  check('UNE seule fenêtre de GFS pour les tables, celle de l\'import', windows.length === 1, windows);
  const model = await modelNames(app);
  check('le modèle est écrit dans la table de l\'app, sous le nom du fichier', model.table === 'Publipostage_Templates' && model.names.includes('note'), model);
  check('aucune fenêtre des noms (le document n\'a rien à renommer) et l\'app a démarré derrière l\'explorateur', now.seen.length === 0 && now.started === true, now);
  check('rien d\'anormal dans la console (ni [NamesUpdate], ni [SchemaColumns], ni [GfsOpen], ni [GfsLink])', quietConsole(consoleLines), consoleLines.filter(line => !quietConsole([line])));
  await context.close();
});

await t.finish();
