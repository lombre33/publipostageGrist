#!/usr/bin/env node
// Répondre d'abord, écrire ensuite (consigne GFS 120, rejeu du laboratoire de GFS dans un vrai Grist, 03/12), 700x400, GFS simulé (dev-tests/gfs-stub.js, adresse `?gfs=0`).
// GFS ne retient comme « le fichier ouvert » (et ne range dans le dossier de la personne) que la première ligne que l'app écrit APRÈS avoir reçu la réponse à son appel `ouvrir` : une ligne écrite avant elle est pour
// lui un fichier de plus, et la reprise après un rechargement de la page ne la rouvre pas (ce que le laboratoire a montré : le texte importé était dans Grist, mais la page rechargée rouvrait l'explorateur). Or « Importer »
// et « Depuis un modèle » écrivent leur ligne dès l'ouverture (consigne 120) : dans une app DÉJÀ OUVERTE, la réponse part donc dès que le document neuf est à l'écran, avant l'écriture (js/gfs-open.js `documentShown`,
// appelé par js/main-import.js `saveImportedDocument` et js/template-gallery-modal.js `openFromGfs`), et l'ouverture ne finit qu'après l'écriture. Le script note l'ordre où l'app parle à GFS (sa réponse à `ouvrir`) et à Grist
// (l'ajout de la ligne du document dans la table des modèles) : l'ordre est celui des appels de l'app, pas celui où le faux GFS ou le faux Grist les reçoivent.
//  1. « Importer » (un fichier Markdown) : la réponse `{ ouvert: true }` part AVANT l'ajout de la ligne ; la ligne s'écrit ensuite, sous le nom du fichier, avec son texte, et c'est le document à l'écran ;
//  2. « Depuis un modèle » (la galerie, avec l'accord de création des tables) : de même ; le modèle a son nom, son texte, et le dossier que GFS donne le range ;
//  3. deux appels de suite : chacun répond avant sa propre écriture, dans l'ordre, une réponse par appel, deux lignes ;
//  4. une écriture que Grist refuse : la réponse est déjà partie (le document est à l'écran), le coin d'état dit « Non enregistré » en rouge, et l'écriture se réessaie toute seule dès que Grist l'accepte ;
//  5. un import qui n'a pas de nom lisible (« .md ») n'écrit rien (le nom reste à donner, comme avant) : la réponse part à la fin de l'ouverture, sans ligne.
// Lancé par run-headless.mjs (groupe Node "gfsAnswerFirst", cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-gfs-answer-first.mjs
import { start, seedModels } from './gfs-page.mjs';

const t = await start({ name: 'verify-gfs-answer-first', port: Number(process.env.GFS_ANSWER_FIRST_PORT || 8958) });
const { check } = t;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const TABLE = 'Publipostage_Modeles';
const REFUSAL = 'Blocked by row update access rules';
const MODEL = (id, extra) => Object.assign({ fichier: null, type: 'document', dossier: '', raison: 'modele', modele: { id } }, extra || {});
const MARKDOWN = { name: 'note.md', mime: 'text/markdown', text: '# Titre importé\n\nTexte du fichier de GFS.' };
const SECOND = { name: 'suite.md', mime: 'text/markdown', text: '# Seconde note\n\nEncore un texte.' };
const NAMELESS = { name: '.md', mime: 'text/markdown', text: '# Sans nom\n\nUn fichier sans nom lisible.' };

// `__order` : ce que l'app dit, dans l'ordre de ses appels - sa réponse à `ouvrir` (« reponse », le message que GfsLink envoie à GFS : le faux GFS prend `window.postMessage` au passage, ce journal
// l'enveloppe) et l'ajout d'une ligne dans la table des modèles (« ligne », posé par `watchWrites` une fois la page prête).
const TRACK = `window.__order = []; window.__started = false;
  document.addEventListener('DOMContentLoaded', () => {
    const ready = FirstContact.ready.bind(FirstContact);
    FirstContact.ready = (...args) => { window.__started = true; return ready(...args); };
  });
  (function () {
    const post = window.postMessage;
    window.postMessage = function (message) {
      if (message && message.gfs === 0 && message.type === 'reponse' && message.data && typeof message.data.ouvert === 'boolean') window.__order.push('reponse');
      return post.apply(this, arguments);
    };
  })();
  window.__makeFile = (src) => new File([src.text], src.name, { type: src.mime });`;
const started = page => page.waitForFunction(() => window.__started === true, null, { timeout: 90000 });
const openHosted = async () => {
  const o = await t.openPage({ hosted: true, stub: {}, seed: seedModels({}), init: TRACK });
  await started(o.page);
  await o.page.evaluate((table) => {
    const real = grist.docApi.applyUserActions;
    grist.docApi.applyUserActions = function (actions) {
      if (Array.isArray(actions) && actions.some(a => a[1] === table && (a[0] === 'AddRecord' || a[0] === 'BulkAddRecord') && !(a[3] && a[3].TemplateType === 'reglages'))) window.__order.push('ligne');
      return real.apply(this, arguments);
    };
  }, TABLE);
  return o;
};

const ask = (page, args, ms = 40000) => page.evaluate(({ args, ms }) => Promise.race([window.__gfsStub.call('ouvrir', args), new Promise(r => setTimeout(() => r({ type: 'sans-reponse' }), ms))]), { args, ms });
const askImport = (page, src, patch = {}, ms = 40000) => page.evaluate(({ src, patch, ms }) => {
  const opening = Object.assign({ fichier: null, type: 'document', dossier: '', raison: 'importer', importation: { valeur: 'markdown', fichier: window.__makeFile(src) } }, patch);
  return Promise.race([window.__gfsStub.call('ouvrir', opening), new Promise(r => setTimeout(() => r({ type: 'sans-reponse' }), ms))]);
}, { src, patch, ms });
const orderOf = page => page.evaluate(() => window.__order.slice());
const resetOrder = page => page.evaluate(() => { window.__order.length = 0; });
const rows = page => page.evaluate((table) => {
  const data = window.__gristStub.state.rows[table];
  return data.id.map((id, i) => ({ id, name: data.Nom[i], content: String(data.Contenu[i] || ''), type: data.TypeModele ? data.TypeModele[i] : '' })).filter(r => r.type !== 'reglages');
}, TABLE);
const answersCount = page => page.evaluate(() => window.__gfsStub.answers.filter(a => a.data && typeof a.data.ouvert === 'boolean').length);
const status = page => page.evaluate(() => { const el = document.getElementById('status-msg'); return { text: el.textContent || '', error: el.classList.contains('error-msg') }; });
const currentId = page => page.evaluate(() => Templates.getCurrentId());
const folderOf = page => page.evaluate(() => { const id = Templates.getCurrentId(); return id == null ? null : (TemplatePreferences.getFolder(id) || ''); });
// Attend que la table porte `count` documents (le temps que l'écriture, partie après la réponse, arrive).
const waitRows = (page, count, ms = 15000) => page.waitForFunction(({ table, count }) => {
  const data = window.__gristStub.state.rows[table];
  return data.id.filter((id, i) => !data.TypeModele || data.TypeModele[i] !== 'reglages').length >= count;
}, { table: TABLE, count }, { timeout: ms }).then(() => true, () => false);

// La fenêtre de l'app (l'accord de création des tables), à la vraie souris.
const dialogOf = page => page.evaluate(() => {
  const ov = document.getElementById('pp-dialog-modal');
  if (!ov || getComputedStyle(ov).display === 'none') return { open: false };
  const buttons = Array.from(ov.querySelectorAll('.pp-modal-actions button')).filter(b => !b.hidden).map((b) => { const r = b.getBoundingClientRect(); return { label: b.textContent, x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  return { open: true, title: ov.querySelector('h3').textContent, buttons };
});
const waitDialog = (page, ms = 20000) => page.waitForFunction(() => { const ov = document.getElementById('pp-dialog-modal'); return !!ov && getComputedStyle(ov).display !== 'none'; }, null, { timeout: ms }).then(() => true, () => false);
const pressDialog = async (page, label) => {
  const d = await dialogOf(page);
  const b = d.open && d.buttons.find(x => x.label === label);
  if (!b) { check('la fenêtre propose le bouton « ' + label + ' »', false, d); return false; }
  await page.mouse.move(b.x - 10, b.y, { steps: 2 });
  await page.mouse.click(b.x, b.y);
  await sleep(500);
  return true;
};

const o = await openHosted();
const { page } = o;
const before = await rows(page);

// ---- 1. « Importer » ----
console.log('\n[1] « Importer » dans l’app déjà ouverte : la réponse part avant la ligne');
let reply = await askImport(page, MARKDOWN);
check('`{ ouvert: true }` pour l’import', reply.type === 'reponse' && reply.data && reply.data.ouvert === true, reply);
check('la ligne s’écrit tout de même, tout de suite', await waitRows(page, before.length + 1));
check('la réponse à GFS part AVANT l’ajout de la ligne du document (GFS ne retient que la ligne écrite après elle)', JSON.stringify((await orderOf(page)).slice(0, 2)) === JSON.stringify(['reponse', 'ligne']), await orderOf(page));
let after = await rows(page);
let born = after.find(r => before.every(b => b.id !== r.id));
check('c’est le document importé : nommé d’après le fichier, avec son texte', !!born && born.name === 'note' && born.content.includes('Titre importé') && born.content.includes('Texte du fichier de GFS.'), born);
check('c’est le document à l’écran', !!born && (await currentId(page)) === born.id, { shown: await currentId(page), born });
check('une seule réponse, une seule ligne', (await answersCount(page)) === 1 && after.length === before.length + 1, { answers: await answersCount(page), rows: after.length });
await sleep(400);
check('l’ouverture est finie : le coin d’état dit l’import, sans phrase rouge', !(await status(page)).error && /note/.test((await status(page)).text), await status(page));

// ---- 2. « Depuis un modèle » ----
console.log('\n[2] « Depuis un modèle » : la réponse part avant la ligne, le dossier de GFS range le modèle');
await resetOrder(page);
const countBefore = (await rows(page)).length;
const pending = ask(page, MODEL('facture', { dossier: 'Litiges' }));
check('l’accord « Créer les tables du modèle ? » se pose', await waitDialog(page));
await pressDialog(page, 'Créer');
reply = await pending;
check('`{ ouvert: true }` pour le modèle', reply.type === 'reponse' && reply.data && reply.data.ouvert === true, reply);
check('la ligne du modèle s’écrit, tout de suite', await waitRows(page, countBefore + 1));
check('la réponse à GFS part AVANT l’ajout de la ligne du modèle', JSON.stringify((await orderOf(page)).slice(0, 2)) === JSON.stringify(['reponse', 'ligne']), await orderOf(page));
after = await rows(page);
born = after.find(r => r.name === 'Facture, devis ou avoir');
check('c’est le modèle de la galerie, sous son nom, avec son texte', !!born && born.content.length > 200, born && { name: born.name, length: born.content.length });
check('c’est le document à l’écran', !!born && (await currentId(page)) === born.id, { shown: await currentId(page), born });
await sleep(1200);
check('le dossier que GFS donne le range : « Litiges »', (await folderOf(page)) === 'Litiges', await folderOf(page));
check('toujours une seule ligne de plus pour ce modèle', (await rows(page)).length === countBefore + 1, (await rows(page)).map(r => r.name));

// ---- 3. Deux appels de suite ----
console.log('\n[3] Deux appels de suite : chacun répond avant sa propre écriture');
await resetOrder(page);
const answersBefore = await answersCount(page);
const countThen = (await rows(page)).length;
const first = await askImport(page, SECOND);
const second = await askImport(page, Object.assign({}, MARKDOWN, { name: 'troisieme.md' }));
check('deux réponses `{ ouvert: true }`', first.data && first.data.ouvert === true && second.data && second.data.ouvert === true, { first, second });
check('une réponse par appel', (await answersCount(page)) === answersBefore + 2, { answers: await answersCount(page), before: answersBefore });
check('deux lignes de plus, et chaque réponse part avant son écriture, dans l’ordre', (await waitRows(page, countThen + 2)) && JSON.stringify(await orderOf(page)) === JSON.stringify(['reponse', 'ligne', 'reponse', 'ligne']), await orderOf(page));
check('les deux documents portent le nom de leur fichier', (await rows(page)).filter(r => r.name === 'suite' || r.name === 'troisieme').length === 2, (await rows(page)).map(r => r.name));

// ---- 4. Une écriture que Grist refuse ----
console.log('\n[4] Une écriture refusée : la réponse est partie, le coin d’état le dit, l’écriture se réessaie');
await resetOrder(page);
await page.evaluate(({ table, refusal }) => {
  const real = grist.docApi.applyUserActions;
  window.__refused = { calls: 0, lift() { grist.docApi.applyUserActions = real; } };
  grist.docApi.applyUserActions = async function (actions) {
    if (Array.isArray(actions) && actions.some(a => a[1] === table && (a[0] === 'AddRecord' || a[0] === 'BulkAddRecord'))) { window.__refused.calls++; throw new Error(refusal); }
    return real.apply(this, arguments);
  };
}, { table: TABLE, refusal: REFUSAL });
const countRefused = (await rows(page)).length;
reply = await askImport(page, Object.assign({}, MARKDOWN, { name: 'refusee.md' }));
check('`{ ouvert: true }` : le document est à l’écran, même si Grist refuse de l’écrire', reply.data && reply.data.ouvert === true, reply);
await sleep(600);
let corner = await status(page);
check('le coin d’état dit « Non enregistré » en rouge', corner.error && /Non enregistré|Not saved/i.test(corner.text), corner);
check('aucune ligne n’a été écrite', (await rows(page)).length === countRefused, (await rows(page)).map(r => r.name));
check('Grist a bien été sollicité', (await page.evaluate(() => window.__refused.calls)) >= 1, await page.evaluate(() => window.__refused.calls));
await page.evaluate(() => window.__refused.lift());
check('l’écriture se réessaie toute seule (1 s, 3 s, 8 s) dès que Grist accepte', await waitRows(page, countRefused + 1, 14000));
after = await rows(page);
check('le document refusé est enfin écrit, sous son nom, et c’est celui à l’écran', after.some(r => r.name === 'refusee') && (await currentId(page)) === after.find(r => r.name === 'refusee').id, after.map(r => r.name));
await sleep(500);
corner = await status(page);
check('la phrase rouge est partie', !corner.error, corner);

// ---- 5. Un fichier sans nom lisible ----
console.log('\n[5] Un fichier sans nom lisible : rien n’est écrit, la réponse part à la fin');
await resetOrder(page);
const countNameless = (await rows(page)).length;
reply = await askImport(page, NAMELESS);
await sleep(1500);
check('`{ ouvert: true }` : le document est à l’écran, à nommer', reply.data && reply.data.ouvert === true, reply);
check('aucune ligne n’est écrite (le nom reste à donner, comme avant)', (await rows(page)).length === countNameless && !(await orderOf(page)).includes('ligne'), { order: await orderOf(page), rows: (await rows(page)).length });

check('aucune boîte native (confirm / alert / prompt) n’a été posée', o.natives.length === 0, o.natives);
await t.finish();
