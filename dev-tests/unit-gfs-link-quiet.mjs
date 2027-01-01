// L'app cachée derrière l'explorateur de GFS (js/gfs-link.js : `behind()`, `onShown(fn)`, `onEarlyQuiet(fn)`) - consigne 117 de GFS (contrats 5.4, point 1 : une app en coulisse ne montre ni fenêtre ni message).
// GFS démarre l'app d'un fichier déposé DERRIÈRE son explorateur (cadre caché), attend que le contexte soit servi (sondage de 150 ms), puis envoie l'appel `ouvrir` de raison `importer-en-coulisse`. L'app ne peut rien savoir d'autre de sa
// visibilité : le contexte n'a pas de champ pour elle. Elle est CACHÉE de cet appel (ou d'une `ouverture` du contexte de cette raison) jusqu'à ce que GFS la montre et lui rende le clavier (`focus` de la page).
// Le script qui suit l'import (js/gfs-open.js, `onEarlyQuiet`) ne se charge qu'après plus de 200 scripts : l'appel est presque toujours arrivé AVANT lui. Ce que l'essai vérifie, sur le VRAI js/gfs-link.js lu dans un contexte `vm` dont
// `window` est un faux cadre (un parent qui note les messages, des écouteurs qu'on joue) :
//  1. l'appel d'un import en coulisse met l'app « derrière » tout de suite, qu'un abonné soit inscrit ou non ; l'événement `focus` la montre, une seule fois, et les abonnés de `onShown` en sont prévenus ; un `focus` d'une app qui n'était pas
//     cachée ne prévient personne ; une ouverture ordinaire de GFS (il montre l'app avant de l'envoyer) la montre aussi ; l'`ouverture` du contexte qui demande un import en coulisse la met derrière ;
//  2. l'abonné de `onEarlyQuiet` est prévenu de l'appel qui l'a PRÉCÉDÉ, à son inscription, dans l'ordre, une seule fois par appel ; qu'il rende `false` et GFS reçoit `{ ouvert: false }` à l'instant, sans que `onOpen` voie jamais l'appel ;
//     qu'il rende vrai (ou échoue) et l'appel attend `onOpen` comme avant ; inscrit AVANT l'appel, il est prévenu à son arrivée ;
//  3. seule (sans `gfs=`), l'app n'est jamais derrière : `behind()` est faux, aucun écouteur n'est posé ;
//  4. la RAISON d'un refus (consigne GFS 142, contrats 5.4 : `{ ouvert: false, raison }`) : un abonné qui refuse en disant pourquoi (un objet `{ raison }`, au lieu de `false`) donne à GFS `{ ouvert: false, raison }`, que le refus vienne de
//     `onEarlyQuiet` (avant le démarrage) ou de `onOpen` ; la phrase est rendue en texte seul, sur UNE ligne, de 240 signes au plus (coupée par « … », jamais au milieu d'un signe) ; sans phrase (`false`, un objet sans texte, un texte vide)
//     la réponse reste `{ ouvert: false }` sans clé `raison` ; une ouverture acceptée reste `{ ouvert: true }`, sans `raison` jamais.
// Lancer : node dev-tests/unit-gfs-link-quiet.mjs
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createContext, check, summarizeAndExit } from './unit-harness.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = process.env.GFS_LINK_FILE || join(ROOT, 'js', 'gfs-link.js');
const SOURCE = readFileSync(FILE, 'utf8');
const GFS = 'https://gfs.example';
const QUIET = 'importer-en-coulisse';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function load(search = '?gfs=0') {
  const sent = [];
  const listeners = {};
  const warnings = [];
  const parent = { postMessage: (message, origin) => { sent.push({ message: JSON.parse(JSON.stringify(message)), origin }); } };
  const window = { location: { search }, parent, addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); } };
  const context = createContext({ window, console: { ...console, warn: (...args) => warnings.push(args.map(String).join(' ')) }, setTimeout: () => 0, clearTimeout: () => {}, URLSearchParams, Blob, File });
  vm.runInContext(SOURCE, context, { filename: FILE });
  const deliver = (data, { source = parent, origin = GFS } = {}) => (listeners.message || []).forEach(fn => fn({ data, source, origin }));
  const focus = () => (listeners.focus || []).forEach(fn => fn({ type: 'focus' }));
  const answers = () => sent.map(s => s.message).filter(m => m.type === 'reponse');
  const real = vm.runInContext('GfsLink', context);
  // Le lien d'avant la consigne n'a ni `behind` ni `onShown` : l'essai le dit par des vérifications rouges (`undefined`), pas par une exception qui l'arrête.
  const GfsLink = {
    ready: real.ready,
    behind: () => (typeof real.behind === 'function' ? real.behind() : undefined),
    onShown: fn => (typeof real.onShown === 'function' ? real.onShown(fn) : undefined),
    onEarlyQuiet: fn => real.onEarlyQuiet(fn),
    onOpen: fn => real.onOpen(fn),
  };
  return { sent, listeners, warnings, deliver, focus, answers, GfsLink };
}
const opening = (raison, extra = {}) => Object.assign({ fichier: null, type: 'document', dossier: '', raison }, extra);
const ouvrir = (id, raison) => ({ gfs: 0, type: 'appel', id, nom: 'ouvrir', args: opening(raison) });
// Un lien hébergé dont le contexte est arrivé (avec `ouverture` quand on la donne).
async function served(extra = {}) {
  const link = load();
  link.deliver({ gfs: 0, type: 'reponse', id: link.sent[0].message.id, data: Object.assign({ langue: 'fr', stockage: {} }, extra) });
  await link.GfsLink.ready;
  return link;
}

// 1. L'app est derrière l'explorateur de l'appel d'un import en coulisse jusqu'à ce que GFS la montre.
{
  const link = await served();
  const shown = [];
  link.GfsLink.onShown(() => shown.push('montrée'));
  check('avant tout appel : pas derrière', link.GfsLink.behind() === false);
  link.focus();
  check('un `focus` d\'une app qui n\'était pas cachée ne prévient personne', shown.length === 0, shown);
  link.deliver(ouvrir(7, QUIET));
  check('l\'appel d\'un import en coulisse : derrière, tout de suite (aucun abonné inscrit)', link.GfsLink.behind() === true);
  check('rien n\'est répondu : l\'appel attend celui qui l\'ouvrira', link.answers().length === 0, link.answers());
  link.focus();
  check('GFS montre l\'app (`focus`) : plus derrière, l\'abonné en est prévenu une fois', link.GfsLink.behind() === false && same(shown, ['montrée']), shown);
  link.focus();
  check('un second `focus` ne prévient plus personne', shown.length === 1, shown);
  link.deliver(ouvrir(8, QUIET));
  link.focus();
  check('un autre import en coulisse la cache de nouveau, GFS la remontre : prévenu de nouveau', shown.length === 2, shown);
  const stop = link.GfsLink.onShown(() => shown.push('autre'));
  if (typeof stop === 'function') stop();
  link.deliver(ouvrir(9, QUIET));
  link.focus();
  check('qui s\'est désabonné n\'est plus prévenu', same(shown, ['montrée', 'montrée', 'montrée']), shown);
}

// 2. Une ouverture ordinaire la montre aussi (GFS la montre avant de l'envoyer).
{
  const link = await served();
  const shown = [];
  link.GfsLink.onShown(() => shown.push('montrée'));
  link.deliver(ouvrir(1, QUIET));
  check('derrière après l\'import en coulisse', link.GfsLink.behind() === true);
  link.deliver(ouvrir(2, 'lien'));
  check('une ouverture ordinaire : l\'app est montrée, l\'abonné en est prévenu', link.GfsLink.behind() === false && shown.length === 1, shown);
  link.deliver(ouvrir(3, 'lien'));
  check('une ouverture ordinaire d\'une app qui n\'était pas cachée ne prévient personne', shown.length === 1, shown);
}

// 3. L'`ouverture` du contexte.
{
  const link = await served({ ouverture: opening(QUIET) });
  check('le contexte demande un import en coulisse : l\'app démarre derrière l\'explorateur', link.GfsLink.behind() === true);
  const shown = [];
  link.GfsLink.onShown(() => shown.push('montrée'));
  link.focus();
  check('GFS la montre : plus derrière', link.GfsLink.behind() === false && shown.length === 1, shown);
  const ordinary = await served({ ouverture: opening('lien') });
  check('une ouverture ordinaire dans le contexte ne la met pas derrière', ordinary.GfsLink.behind() === false);
  const none = await served({ ouverture: null });
  check('pas d\'ouverture : pas derrière', none.GfsLink.behind() === false);
}

// 4. L'abonné de `onEarlyQuiet` : inscrit APRÈS l'appel (le cas ordinaire : gfs-open.js se charge bien après).
{
  const link = await served();
  link.deliver(ouvrir(11, QUIET));
  link.deliver(ouvrir(12, QUIET));
  link.deliver(ouvrir(13, 'lien'));
  const heard = [];
  link.GfsLink.onEarlyQuiet(args => { heard.push(args.raison); return true; });
  check('inscrit après deux appels d\'import en coulisse : prévenu des deux, pas de l\'ouverture ordinaire', same(heard, [QUIET, QUIET]), heard);
  check('rien n\'est répondu : les appels attendent `onOpen`', link.answers().length === 0, link.answers());
  const delivered = [];
  link.GfsLink.onOpen((args) => { delivered.push(args.raison); return Promise.resolve(true); });
  await Promise.resolve();
  check('`onOpen` reçoit les trois appels, dans l\'ordre', same(delivered, [QUIET, QUIET, 'lien']), delivered);
  await new Promise(resolve => setImmediate(resolve));
  check('et les trois réponses partent avec l\'identifiant de chaque appel', same(link.answers().map(a => [a.id, a.data.ouvert]), [[11, true], [12, true], [13, true]]), link.answers());
}

// 5. Il refuse : GFS reçoit `{ ouvert: false }` à l'instant et `onOpen` ne voit jamais l'appel.
{
  const link = await served();
  link.deliver(ouvrir(21, QUIET));
  link.deliver(ouvrir(22, QUIET));
  link.deliver(ouvrir(23, 'lien'));
  const heard = [];
  link.GfsLink.onEarlyQuiet(args => { heard.push(args.raison); return heard.length === 1 ? false : true; });
  check('inscrit après les appels : le premier refusé est répondu `{ ouvert: false }` tout de suite, avec son identifiant', same(link.answers().map(a => [a.id, a.data.ouvert, a.gfs]), [[21, false, 0]]), link.answers());
  const delivered = [];
  link.GfsLink.onOpen((args) => { delivered.push(args.raison); return Promise.resolve(true); });
  await new Promise(resolve => setImmediate(resolve));
  check('`onOpen` ne reçoit pas l\'appel refusé : le second import et l\'ouverture ordinaire, dans l\'ordre', same(delivered, [QUIET, 'lien']), delivered);
  check('les réponses : le refus d\'abord, puis les deux appels ouverts', same(link.answers().map(a => [a.id, a.data.ouvert]), [[21, false], [22, true], [23, true]]), link.answers());
  check('l\'abonné n\'a été prévenu qu\'une fois par appel (à `onOpen`, personne n\'est prévenu de nouveau)', same(heard, [QUIET, QUIET]), heard);
}

// 6. Inscrit AVANT l'appel : prévenu à son arrivée, une seule fois.
{
  const link = await served();
  const heard = [];
  link.GfsLink.onEarlyQuiet(args => { heard.push(args.raison); return false; });
  link.deliver(ouvrir(31, QUIET));
  check('inscrit avant l\'appel : prévenu à l\'arrivée, refusé tout de suite', same(heard, [QUIET]) && same(link.answers().map(a => [a.id, a.data.ouvert]), [[31, false]]), link.answers());
  link.deliver(ouvrir(32, 'lien'));
  check('une ouverture ordinaire ne le prévient pas', heard.length === 1, heard);
  const delivered = [];
  link.GfsLink.onOpen((args) => { delivered.push(args.raison); return Promise.resolve(true); });
  await new Promise(resolve => setImmediate(resolve));
  check('`onOpen` ne reçoit que l\'ouverture ordinaire', same(delivered, ['lien']), delivered);
}

// 7. Un abonné qui échoue ne retient rien.
{
  const link = await served();
  link.deliver(ouvrir(41, QUIET));
  link.GfsLink.onEarlyQuiet(() => { throw new Error('échec de l\'abonné'); });
  check('l\'échec est dit dans la console, rien n\'est répondu : l\'appel attend `onOpen`', link.answers().length === 0 && link.warnings.some(w => /import en coulisse annoncé/.test(w)), link.warnings);
  const delivered = [];
  link.GfsLink.onOpen((args) => { delivered.push(args.raison); return Promise.resolve(false); });
  await new Promise(resolve => setImmediate(resolve));
  check('l\'appel est donné à `onOpen`, qui répond (ici : non)', same(delivered, [QUIET]) && same(link.answers().map(a => [a.id, a.data.ouvert]), [[41, false]]), link.answers());
}

// 8. Seule : jamais derrière.
{
  const link = load('');
  check('seule : `behind()` est faux, `onShown` rend de quoi se désabonner, aucun écouteur n\'est posé', link.GfsLink.behind() === false && typeof link.GfsLink.onShown(() => {}) === 'function' && Object.keys(link.listeners).length === 0, Object.keys(link.listeners));
}

// 9. La raison d'un refus (consigne 142 de GFS) : `{ ouvert: false, raison }`.
{
  const answer = (link, id) => (link.answers().find(a => a.id === id) || {}).data;
  // Refus annoncé AVANT le démarrage (`onEarlyQuiet`) : un objet `{ raison }` refuse, GFS reçoit la phrase ; l'appel ne passe jamais par `onOpen`.
  const link = await served();
  link.deliver(ouvrir(51, QUIET));
  link.deliver(ouvrir(52, QUIET));
  const heard = [];
  link.GfsLink.onEarlyQuiet(args => { heard.push(args.raison); return heard.length === 1 ? { raison: 'Ce document attend une mise à jour des noms de l’app.' } : true; });
  check('`onEarlyQuiet` refuse en disant pourquoi (un objet `{ raison }`) : GFS reçoit `{ ouvert: false, raison }` à l\'instant, avec l\'identifiant de l\'appel', same(answer(link, 51), { ouvert: false, raison: 'Ce document attend une mise à jour des noms de l’app.' }) && link.answers().length === 1, link.answers());
  const delivered = [];
  link.GfsLink.onOpen((args) => { delivered.push(args.raison); return Promise.resolve({ raison: 'Ce fichier est vide.' }); });
  await new Promise(resolve => setImmediate(resolve));
  check('`onOpen` ne reçoit pas l\'appel refusé ; celui qu\'il refuse à son tour reçoit sa propre raison', same(delivered, [QUIET]) && same(answer(link, 52), { ouvert: false, raison: 'Ce fichier est vide.' }), link.answers());

  // Refus de `onOpen` : avec phrase, sans phrase (`false`, objet sans texte, texte vide, texte qui n'en est pas un), accepté (`true`), et en échec.
  const verdicts = [
    ['`{ raison }` : la phrase passe', { raison: 'Phrase du refus.' }, { ouvert: false, raison: 'Phrase du refus.' }],
    ['`false` : `{ ouvert: false }`, aucune clé `raison`', false, { ouvert: false }],
    ['un objet sans `raison` : `{ ouvert: false }`', {}, { ouvert: false }],
    ['une `raison` vide : `{ ouvert: false }`', { raison: '' }, { ouvert: false }],
    ['une `raison` faite d\'espaces et de sauts de ligne : `{ ouvert: false }`', { raison: ' \n\t ' }, { ouvert: false }],
    ['une `raison` qui n\'est pas un texte (un nombre) : `{ ouvert: false }`', { raison: 42 }, { ouvert: false }],
    ['une valeur vraie qui n\'est pas `true` : `{ ouvert: false }` (comme avant)', 1, { ouvert: false }],
    ['`true` : `{ ouvert: true }`, aucune clé `raison`', true, { ouvert: true }],
    ['`true` portant une `raison` dans un objet n\'existe pas : un objet `{ ouvert: true, raison }` ne fait JAMAIS une réponse ouverte', { ouvert: true, raison: 'Pas ouvert.' }, { ouvert: false, raison: 'Pas ouvert.' }],
  ];
  for (const [label, verdict, expected] of verdicts) {
    const one = await served();
    one.deliver(ouvrir(61, QUIET));
    one.GfsLink.onOpen(() => Promise.resolve(verdict));
    await new Promise(resolve => setImmediate(resolve));
    check(label, same(answer(one, 61), expected) && (expected.ouvert === false || !('raison' in answer(one, 61))), one.answers());
  }
  const failing = await served();
  failing.deliver(ouvrir(62, QUIET));
  failing.GfsLink.onOpen(() => Promise.reject(new Error('échec')));
  await new Promise(resolve => setImmediate(resolve));
  check('un abonné qui échoue : `{ ouvert: false }` sans `raison` (comme avant)', same(answer(failing, 62), { ouvert: false }), failing.answers());
  const ordinary = await served();
  ordinary.deliver(ouvrir(63, 'lien'));
  ordinary.GfsLink.onOpen(() => Promise.resolve({ raison: 'Ce lien n’ouvre rien.' }));
  await new Promise(resolve => setImmediate(resolve));
  check('une ouverture ordinaire refusée en disant pourquoi : la raison passe aussi', same(answer(ordinary, 63), { ouvert: false, raison: 'Ce lien n’ouvre rien.' }), ordinary.answers());

  // La phrase : texte seul, une ligne, 240 signes au plus.
  const clean = async (raison) => {
    const one = await served();
    one.deliver(ouvrir(71, QUIET));
    one.GfsLink.onOpen(() => Promise.resolve({ raison }));
    await new Promise(resolve => setImmediate(resolve));
    return (answer(one, 71) || {}).raison;
  };
  check('sauts de ligne, tabulations et espaces répétés : ramenés à UNE espace, bords rognés', await clean('  Ligne 1\r\nLigne 2\t\t fin \n') === 'Ligne 1 Ligne 2 fin');
  check('les balises ne passent pas : ni « < » ni « > » dans la phrase (texte seul)', await clean('Feuille <b>« A<i> »</b> trop grande') === 'Feuille b« Ai »/b trop grande', await clean('Feuille <b>« A<i> »</b> trop grande'));
  check('un signe de commande (NUL, ESC) n\'y reste pas', await clean('un\u0000deux\u001btrois') === 'un deux trois', JSON.stringify(await clean('un\u0000deux\u001btrois')));
  const exact = 'é'.repeat(240);
  check('240 signes : la phrase passe telle quelle, sans « … »', await clean(exact) === exact);
  const long = await clean('é'.repeat(241));
  check('241 signes : coupée à 239 signes et finie par « … » (240 en tout), jamais tranchée sans le dire', long.length === 240 && long.endsWith('…') && long.slice(0, 239) === 'é'.repeat(239), { length: long.length });
  const huge = await clean('Mot '.repeat(500));
  check('une phrase de 2 000 signes : 240 au plus, finie par « … », sans espace avant la coupure', huge.length <= 240 && huge.endsWith('…') && !/ …$/.test(huge) && huge.startsWith('Mot Mot '), { length: huge.length, end: huge.slice(-12) });
  const emoji = await clean('😀'.repeat(200));
  check('un signe sur deux octets (émoji) n\'est jamais coupé en deux : 240 octets au plus, aucun demi-signe', emoji.length <= 240 && emoji.endsWith('…') && !/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(emoji), { length: emoji.length });
}

summarizeAndExit();
