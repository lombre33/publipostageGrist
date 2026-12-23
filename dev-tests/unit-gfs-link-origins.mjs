// L'appel `origines` que le lien de l'app fait à GFS (js/gfs-link.js : `origins()` et `fileRight(id)`) - consigne 137 de GFS (contrats 5.4 point 18, kit 0.51.0 : `GfsLink.origins`) : « d'où vient chacun de mes fichiers, et que m'y donne « Partager… » ? ».
// Les versions d'un modèle suivent le fichier en écriture seulement : Grist ne montre aucune version à qui n'a que la lecture du modèle. L'app le sait par cet appel, sans argument, qui rend `{ partage, fichiers: [{ id, type, origine, droit }] }`
// (`droit` : `admin`, `ecriture`, `lecture`) ou, quand GFS ne peut pas le dire, `{ partage: false, fichiers: null, raison }` ; un GFS d'avant la consigne répond `GFS_INCONNU`. C'est une INDICATION, jamais une décision : Grist reste seul à refuser.
//
// Node seul, sans navigateur (dev-tests/unit-harness.mjs) : le VRAI js/gfs-link.js, lu dans un contexte `vm` dont `window` est un faux cadre (un parent qui note les messages et un écouteur qu'on joue), et des minuteries que l'essai déclenche lui-même.
//  1. seule (pas de `gfs=` dans l'adresse) : `origins()` et `fileRight()` rendent null, rien ne part ;
//  2. hébergée : un seul appel `origines`, sans argument, même demandé deux fois ; la réponse est lue avec méfiance (ids en texte, seuls les droits du contrat, `partage` vrai seulement s'il vaut `true`, ce qui n'est pas un fichier est écarté) ;
//  3. tout le reste vaut null et ne dit rien : `{ partage: false, fichiers: null, raison }`, une liste absente ou qui n'en est pas une, une réponse d'une autre forme ou vide ;
//  4. une erreur de GFS (`GFS_INCONNU` d'un GFS d'avant, un refus) vaut null, jamais un rejet ; un délai (4 secondes) vaut null et une réponse tardive n'y change rien ;
//  5. rien n'est gardé : un partage donné ou retiré joue à la relecture, après une réponse comme après une erreur ou un délai ;
//  6. `fileRight(id)` : le droit du fichier (`lecture`, `ecriture`, `admin`), l'identifiant dit en nombre ou en texte ; null quand le partage est faux (Grist décide seul), que le fichier n'est pas dans la liste ou que son droit n'est pas du contrat ;
//  7. un message d'un autre cadre ou d'un autre contrat n'est pas une réponse ;
//  8. le lien d'avant la consigne (sans `origins`) : la vérification de la forme échoue - ce que cet essai doit prouver (GFS_LINK_FILE=… pour l'essayer sur un autre état du lien).
//
// Lancer : node dev-tests/unit-gfs-link-origins.mjs
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createContext, check, summarizeAndExit } from './unit-harness.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = process.env.GFS_LINK_FILE || join(ROOT, 'js', 'gfs-link.js');
const SOURCE = readFileSync(FILE, 'utf8');
const GFS = 'https://gfs.example';

function load(search = '?gfs=0') {
  const sent = [];
  const listeners = [];
  const timers = [];
  const parent = { postMessage: (message, origin) => { sent.push({ message: JSON.parse(JSON.stringify(message)), origin }); } };
  const window = { location: { search }, parent, addEventListener: (type, fn) => { if (type === 'message') listeners.push(fn); } };
  const setTimeoutFake = (fn, ms) => { timers.push({ fn, ms, cleared: false }); return timers.length; };
  const clearTimeoutFake = (id) => { if (timers[id - 1]) timers[id - 1].cleared = true; };
  const context = createContext({ window, console: { ...console, warn() {} }, setTimeout: setTimeoutFake, clearTimeout: clearTimeoutFake, URLSearchParams, Blob, File });
  vm.runInContext(SOURCE, context, { filename: FILE });
  const deliver = (data, { source = parent, origin = GFS } = {}) => listeners.forEach(fn => fn({ data, source, origin }));
  // Le délai de l'appel que l'app vient d'envoyer : la minuterie de 4 secondes qui n'a pas été annulée.
  const expire = () => { const timer = timers.find(one => one.ms === 4000 && !one.cleared); if (timer) { timer.cleared = true; timer.fn(); } return !!timer; };
  return { sent, listeners, deliver, parent, expire, GfsLink: vm.runInContext('GfsLink', context) };
}
const originCalls = link => link.sent.filter(entry => entry.message.nom === 'origines');
const hasOrigins = link => typeof link.GfsLink.origins === 'function' && typeof link.GfsLink.fileRight === 'function';
const asked = link => (hasOrigins(link) ? link.GfsLink.origins() : Promise.resolve('PAS DE origins()'));
const rightOf = (link, id) => (hasOrigins(link) ? link.GfsLink.fileRight(id) : Promise.resolve('PAS DE fileRight()'));
const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const filesOf = list => (list && Array.isArray(list.fichiers) ? list.fichiers : []);
const firstOf = list => (list && Array.isArray(list.fichiers) && list.fichiers[0]) || {};   // le lien d'avant ne rend rien : les vérifications échouent, l'essai ne s'arrête pas

// Un lien hébergé dont le contexte est arrivé.
async function hosted() {
  const link = load();
  link.deliver({ gfs: 0, type: 'reponse', id: link.sent[0].message.id, data: { langue: 'fr', stockage: {} } });
  await link.GfsLink.ready;
  return link;
}
const idOf = call => (call ? call.message.id : -1);   // le lien d'avant ne fait aucun appel : l'essai échoue alors sur ses vérifications, sans s'arrêter
const answer = (link, data) => { link.deliver({ gfs: 0, type: 'reponse', id: idOf(originCalls(link).slice(-1)[0]), data }); };
const file = (id, droit, more) => Object.assign({ id, type: 'document', origine: 'partage', droit }, more || {});

// 1. Seule.
{
  const link = load('');
  const got = await asked(link);
  check('seule : origins() existe et rend null', got === null, JSON.stringify(got));
  check('seule : fileRight() existe et rend null', (await rightOf(link, 6)) === null);
  check('seule : rien ne part, rien n\'écoute', link.sent.length === 0 && link.listeners.length === 0);
}

// 2. Hébergée : un seul appel, sans argument, même demandé deux fois.
{
  const link = await hosted();
  check('hébergée : origins() et fileRight() existent, rien n\'est demandé avant qu\'on les lise', hasOrigins(link) && originCalls(link).length === 0);
  const first = asked(link);
  const second = asked(link);
  await settle();
  const calls = originCalls(link);
  check('un seul appel `origines` part, sans argument ni délai oublié', calls.length === 1 && calls[0].message.type === 'appel' && calls[0].message.gfs === 0 && !('args' in calls[0].message) && Number.isInteger(calls[0].message.id), JSON.stringify(calls));
  check('l\'appel part à l\'origine de GFS retenue', calls.length === 1 && calls[0].origin === GFS, JSON.stringify(calls.map(c => c.origin)));
  check('deux demandes pendant l\'attente reçoivent la même promesse', first === second);
  answer(link, { partage: true, fichiers: [file('6', 'lecture', { espace: 'Équipe' })] });
  const got = await first;
  check('la réponse est rendue lue : partage vrai, un fichier, id en texte, droit du contrat', same(got, { partage: true, fichiers: [{ id: '6', type: 'document', origine: 'partage', droit: 'lecture' }] }), JSON.stringify(got));
  check('   ... l\'espace n\'est pas gardé (l\'app n\'en a pas l\'usage)', got !== null && typeof got === 'object' && !('espace' in firstOf(got)));
  check('   ... la seconde demande reçoit la même', (await second) === got);
}

// 2 bis. La lecture avec méfiance.
{
  const link = await hosted();
  const first = asked(link);
  await settle();
  answer(link, {
    partage: 'oui',
    fichiers: [
      file(7, 'ecriture'), file(' 8 ', 'admin'), file('9', 'proprietaire'), file('10', 'LECTURE'), file('11', 42), file('', 'lecture'), file(null, 'lecture'), file(undefined, 'lecture'), file(NaN, 'lecture'), file(Infinity, 'lecture'),
      { id: '12' }, { id: '13', type: 5, origine: ['moi'], droit: 'lecture' }, null, undefined, 'texte', 42, [1], true,
    ],
  });
  const got = await first;
  check('`partage` n\'est vrai que s\'il vaut `true` (pas « oui »)', got && got.partage === false, JSON.stringify(got));
  const ids = filesOf(got).map(one => one.id);
  check('une ligne qui n\'est pas un fichier (null, texte, nombre, tableau, sans identifiant, identifiant vide ou fou) est écartée', same(ids, ['7', '8', '9', '10', '11', '12', '13']), JSON.stringify(ids));
  const by = id => filesOf(got).find(one => one.id === id) || {};
  check('un identifiant en nombre devient du texte, un identifiant rogné', by('7').droit === 'ecriture' && by('8').droit === 'admin');
  check('un droit hors contrat (« proprietaire », « LECTURE », un nombre, rien) devient vide', by('9').droit === '' && by('10').droit === '' && by('11').droit === '' && by('12').droit === '', JSON.stringify([by('9'), by('10'), by('11'), by('12')]));
  check('un `type` ou une `origine` qui ne sont pas du texte deviennent vides', by('13').type === '' && by('13').origine === '' && by('13').droit === 'lecture', JSON.stringify(by('13')));
}

// 3. Tout le reste vaut null.
{
  const refused = [
    { partage: false, fichiers: null, raison: 'acces' }, { partage: false, fichiers: null, raison: 'inconnue' }, { partage: false, fichiers: null }, { partage: true, fichiers: null }, { partage: true }, { partage: false },
    { fichiers: 'x' }, { fichiers: { id: '6', droit: 'lecture' } }, { fichiers: 6 }, { raison: 'acces' }, {}, null, undefined, 'texte', 42, true, [], [file('6', 'lecture')],
  ];
  for (const data of refused) {
    const link = await hosted();
    const first = asked(link);
    await settle();
    answer(link, data);
    const got = await first;
    check('réponse ' + JSON.stringify(data) + ' : null', got === null, JSON.stringify(got));
    check('   ... fileRight() rend null aussi', (await (async () => { const next = rightOf(link, 6); await settle(); answer(link, data); return next; })()) === null);
  }
  const accepted = [
    [{ partage: false, fichiers: [] }, { partage: false, fichiers: [] }],
    [{ partage: true, fichiers: [] }, { partage: true, fichiers: [] }],
    [{ partage: false, fichiers: [file('6', 'ecriture', { origine: 'moi' })] }, { partage: false, fichiers: [{ id: '6', type: 'document', origine: 'moi', droit: 'ecriture' }] }],
  ];
  for (const [data, expected] of accepted) {
    const link = await hosted();
    const first = asked(link);
    await settle();
    answer(link, data);
    const got = await first;
    check('réponse ' + JSON.stringify(data) + ' : lue telle quelle', same(got, expected), JSON.stringify(got));
  }
}

// 4. Une erreur ou un délai : null, jamais un rejet.
{
  for (const [code, message] of [['GFS_INCONNU', 'appel inconnu : origines'], ['GFS_REFUSE', 'refusé'], ['GFS_ACCES', 'accès complet requis'], ['GFS_ECHEC', 'échec'], ['', 'sans code']]) {
    const link = await hosted();
    const first = asked(link);
    await settle();
    const call = originCalls(link)[0];
    link.deliver({ gfs: 0, type: 'erreur', id: idOf(call), code, message });
    let rejected = null; let got;
    try { got = await first; } catch (e) { rejected = e; }
    check('erreur ' + (code || '(sans code)') + ' : null, pas de rejet', rejected === null && got === null, JSON.stringify({ got, rejected: rejected && rejected.message }));
    let rightRejected = null; let right;
    try { const next = rightOf(link, 6); await settle(); link.deliver({ gfs: 0, type: 'erreur', id: idOf(originCalls(link).slice(-1)[0]), code, message }); right = await next; } catch (e) { rightRejected = e; }
    check('   ... fileRight() rend null, pas de rejet', rightRejected === null && right === null, JSON.stringify({ right, rejected: rightRejected && rightRejected.message }));
  }
  const link = await hosted();
  const first = asked(link);
  await settle();
  const call = originCalls(link)[0];
  const expired = link.expire();
  let rejected = null; let got;
  try { got = await first; } catch (e) { rejected = e; }
  check('le délai de 4 secondes passe : null, pas de rejet', expired && rejected === null && got === null, JSON.stringify({ expired, got, rejected: rejected && rejected.message }));
  link.deliver({ gfs: 0, type: 'reponse', id: idOf(call), data: { partage: true, fichiers: [file('6', 'lecture')] } });
  const after = asked(link);
  await settle();
  check('une réponse tardive n\'y change rien : la demande suivante repart', originCalls(link).length === 2, String(originCalls(link).length));
  answer(link, { partage: true, fichiers: [file('6', 'admin')] });
  check('   ... et reçoit sa propre réponse', same(await after, { partage: true, fichiers: [{ id: '6', type: 'document', origine: 'partage', droit: 'admin' }] }));
}

// 5. Rien n'est gardé.
{
  const link = await hosted();
  const first = asked(link);
  await settle();
  answer(link, { partage: true, fichiers: [file('6', 'lecture')] });
  check('une réponse lue', firstOf(await first).droit === 'lecture');
  const second = asked(link);
  await settle();
  check('la demande suivante, une fois la réponse arrivée, repart : le partage donné ou retiré joue à la relecture', originCalls(link).length === 2, String(originCalls(link).length));
  answer(link, { partage: true, fichiers: [file('6', 'ecriture')] });
  check('   ... et lit la nouvelle réponse', firstOf(await second).droit === 'ecriture');
  const third = asked(link);
  await settle();
  link.deliver({ gfs: 0, type: 'erreur', id: idOf(originCalls(link).slice(-1)[0]), code: 'GFS_INCONNU', message: 'appel inconnu' });
  check('une erreur ne reste pas non plus : null', (await third) === null);
  const fourth = asked(link);
  await settle();
  check('   ... la demande d\'après repart', originCalls(link).length === 4, String(originCalls(link).length));
  answer(link, { partage: true, fichiers: [] });
  check('   ... et lit sa réponse', same(await fourth, { partage: true, fichiers: [] }));
}

// 6. Le droit d'un fichier.
{
  const link = await hosted();
  let asks = 0;
  const rights = (id, data) => { asks += 1; const next = rightOf(link, id); return settle().then(() => { answer(link, data); return next; }); };
  const list = { partage: true, fichiers: [file('6', 'lecture'), file('7', 'ecriture'), file('8', 'admin'), file('9', 'proprietaire'), file('10', ''), { id: '11', type: 'document', origine: 'moi' }, file('abc', 'lecture')] };
  check('« lecture » : fileRight(6) et fileRight(\'6\'), en nombre comme en texte', (await rights(6, list)) === 'lecture' && (await rights('6', list)) === 'lecture');
  check('« ecriture » : fileRight(7)', (await rights(7, list)) === 'ecriture');
  check('« admin » : fileRight(8)', (await rights(8, list)) === 'admin');
  check('un droit hors contrat : null', (await rights(9, list)) === null);
  check('un droit absent : null', (await rights(10, list)) === null && (await rights(11, list)) === null);
  check('un fichier qui n\'est pas dans la liste : null', (await rights(99, list)) === null);
  check('un identifiant en texte : fileRight(\'abc\')', (await rights('abc', list)) === 'lecture');
  check('l\'identifiant de la liste d\'un autre fichier n\'est pas pris pour le sien (6 n\'est pas 66, ni « 6 » dans « 16 »)', (await rights(66, { partage: true, fichiers: [file('6', 'lecture')] })) === null && (await rights(6, { partage: true, fichiers: [file('16', 'lecture')] })) === null);
  check('le partage faux : null, même si la liste dit « lecture » (Grist décide seul)', (await rights(6, { partage: false, fichiers: [file('6', 'lecture')] })) === null);
  check('GFS ne peut pas le dire : null', (await rights(6, { partage: false, fichiers: null, raison: 'acces' })) === null);
  check('le premier de deux fichiers de même identifiant fait foi', (await rights(6, { partage: true, fichiers: [file('6', 'lecture'), file('6', 'admin')] })) === 'lecture');
  check('chaque appel de fileRight() part à GFS (une question par appel, rien de gardé)', originCalls(link).length === asks && asks === 14, asks + ' demandes, ' + originCalls(link).length + ' appels');
}

// 7. Un autre cadre, un autre contrat.
{
  const link = await hosted();
  const first = asked(link);
  await settle();
  const call = originCalls(link)[0];
  link.deliver({ gfs: 0, type: 'reponse', id: idOf(call), data: { partage: true, fichiers: [file('6', 'lecture')] } }, { source: { postMessage() {} } });
  link.deliver({ gfs: 7, type: 'reponse', id: idOf(call), data: { partage: true, fichiers: [file('6', 'lecture')] } });
  const racing = await Promise.race([first.then(() => 'résolue'), settle().then(() => 'en attente')]);
  check('une réponse d\'un autre cadre ou d\'un autre contrat n\'est pas lue : la demande attend', racing === 'en attente', racing);
  answer(link, { partage: true, fichiers: [file('6', 'ecriture')] });
  check('la vraie réponse la résout', firstOf(await first).droit === 'ecriture');
}

summarizeAndExit();
