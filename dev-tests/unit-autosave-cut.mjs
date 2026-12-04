#!/usr/bin/env node
// Tests purs (sans navigateur) de l'enregistrement automatique coupé document par document - js/autosave-cut.js (`AutosaveCut`), demande du 04/12 : « si on désactive la save automatique, ce n'est valable
// QUE pour le document en cours et la session en cours ; au retour sur le même document une autre fois (même après un F5), un pop-up dit que c'était coupé la dernière fois : on le réactive ? ». Le stockage de la personne
// (PersonStore) et le document de Grist sont de faux modules que le test pilote ; chaque « session » est un contexte neuf qui garde le même stockage (un F5).
//  - couper ne vaut que pour le document de l'écran : un autre document reste allumé, y compris avec le même numéro de ligne dans un autre document de Grist ;
//  - dans la session, le document coupé reste coupé (on y revient) ; la liste « coupé la dernière fois » est gardée par personne et se retrouve après un F5 ;
//  - au retour d'une autre session le document n'est PAS coupé tant qu'on ne le tient pas (`hold`, pendant la question) ; réactiver l'oublie ;
//  - un document neuf coupé reste coupé quand il reçoit son numéro (premier Enregistrer) et s'ajoute alors à la liste ; un autre document neuf est allumé ;
//  - l'ancien réglage global (pp_autosave_enabled = 'false') vaut pour toute la session, sur tous les documents, puis est effacé ; reposé pendant la séance (un autre onglet d'une version d'avant) il vaut de même ; réactiver le lève ;
//  - la liste est bornée ; une liste illisible est ignorée ; sans nom de document dans Grist (docApi refusé) les numéros de ligne se suffisent.
// Lancer : node dev-tests/unit-autosave-cut.mjs
import { createContext, loadScript, evalIn, check, summarizeAndExit } from './unit-harness.mjs';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Un stockage de personne qui survit aux « sessions » (contextes) du test.
function makeStore(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    api: { get: key => (data.has(key) ? data.get(key) : null), set: (key, value) => { data.set(key, value); return true; }, remove: key => { data.delete(key); return true; }, ready: Promise.resolve() },
  };
}
// Une session : un contexte neuf (variables du module remises à zéro, comme après un F5) sur le même stockage. `docUrl` : le document de Grist ; null : docApi refuse.
function session(store, docUrl = 'https://docs.getgrist.com/api/docs/AbCdEf123/') {
  const grist = { docApi: { getAccessToken: async () => { if (docUrl === null) throw new Error('refusé'); return { baseUrl: docUrl }; } } };
  const context = createContext({ PersonStore: store.api, grist, URL });
  loadScript(context, 'js/autosave-cut.js');
  return { run: expr => evalIn(context, expr), ready: () => evalIn(context, 'AutosaveCut.init()') };
}

console.log('\n== Couper un document ne coupe que lui ==');
{
  const store = makeStore();
  const s = session(store); await s.ready();
  check('au départ, tout est allumé', s.run('AutosaveCut.isEnabled(5, 1)') === true && s.run('AutosaveCut.isEnabled(null, 1)') === true);
  s.run('AutosaveCut.cut(5, 1)');
  check('le document coupé : coupé', s.run('AutosaveCut.isEnabled(5, 1)') === false);
  check('un autre document (autre numéro de ligne) reste allumé', s.run('AutosaveCut.isEnabled(6, 2)') === true);
  check('un document neuf reste allumé', s.run('AutosaveCut.isEnabled(null, 3)') === true);
  check('on revient au document coupé dans la même session : il est toujours coupé', s.run('AutosaveCut.isEnabled(5, 4)') === false);
  check('la liste « coupé la dernière fois » est gardée par personne, une seule ligne, avec le document de Grist', same(JSON.parse(store.data.get('pp_autosave_cut')), ['docs.getgrist.com/AbCdEf123|5']), store.data.get('pp_autosave_cut'));
  const other = session(store, 'https://docs.getgrist.com/api/docs/ZzZzZz999/'); await other.ready();
  check('... idem, relu : la ligne 5 de l\'autre document de Grist n\'a pas été coupée', other.run('AutosaveCut.wasCut(5)') === false && other.run('AutosaveCut.isEnabled(5, 1)') === true);
}

console.log('\n== Le retour, après un F5 ==');
{
  const store = makeStore();
  let s = session(store); await s.ready();
  s.run('AutosaveCut.cut(5, 1)');
  s = session(store); await s.ready();               // un F5 : tout ce qui est en mémoire est perdu, le stockage reste
  check('après un F5 le document avait été coupé la dernière fois : wasCut', s.run('AutosaveCut.wasCut(5)') === true);
  check('... sans le tenir, il n\'est pas coupé (la coupure d\'avant ne vaut pas pour la nouvelle session)', s.run('AutosaveCut.isEnabled(5, 1)') === true);
  check('un autre document n\'a jamais été coupé', s.run('AutosaveCut.wasCut(6)') === false);
  s.run('AutosaveCut.hold(5)');
  check('en attendant la réponse, le document est tenu coupé : rien ne s\'écrit derrière la fenêtre', s.run('AutosaveCut.isEnabled(5, 1)') === false);
  s.run('AutosaveCut.reenable(5, 1)');
  check('« le réactiver » : allumé, et oublié', s.run('AutosaveCut.isEnabled(5, 1)') === true && s.run('AutosaveCut.wasCut(5)') === false && !store.data.has('pp_autosave_cut'), store.data.get('pp_autosave_cut'));
  s = session(store); await s.ready();
  check('un F5 de plus : plus de question', s.run('AutosaveCut.wasCut(5)') === false && s.run('AutosaveCut.isEnabled(5, 1)') === true);
  // « Le laisser coupé » : tenu, jamais réactivé - la question revient au prochain retour
  s.run('AutosaveCut.cut(5, 1)');
  s = session(store); await s.ready();
  s.run('AutosaveCut.hold(5)');
  check('« le laisser coupé » : il reste coupé dans cette session', s.run('AutosaveCut.isEnabled(5, 1)') === false);
  s = session(store); await s.ready();
  check('... et la question se repose à la session suivante', s.run('AutosaveCut.wasCut(5)') === true);
}

console.log('\n== Un document neuf ==');
{
  const store = makeStore();
  const s = session(store); await s.ready();
  s.run('AutosaveCut.cut(null, 3)');
  check('un document neuf coupé : coupé', s.run('AutosaveCut.isEnabled(null, 3)') === false);
  check('un autre document neuf (un autre chargement) : allumé', s.run('AutosaveCut.isEnabled(null, 4)') === true);
  check('rien n\'est encore gardé pour la personne (il n\'a pas de numéro)', !store.data.has('pp_autosave_cut'));
  check('le premier Enregistrer lui donne le numéro 9 : le même document, toujours coupé, et la liste le retient', s.run('AutosaveCut.isEnabled(9, 3)') === false && same(JSON.parse(store.data.get('pp_autosave_cut')), ['docs.getgrist.com/AbCdEf123|9']), store.data.get('pp_autosave_cut'));
  check('un autre document, lui, est allumé', s.run('AutosaveCut.isEnabled(10, 5)') === true);
  s.run('AutosaveCut.cut(null, 6)');
  s.run('AutosaveCut.reenable(null, 6)');
  check('un document neuf coupé puis rallumé : allumé', s.run('AutosaveCut.isEnabled(null, 6)') === true);
}

console.log('\n== L\'ancien réglage global ==');
{
  const store = makeStore({ pp_autosave_enabled: 'false' });
  const s = session(store);
  check('avant la lecture du document : l\'ancien réglage se lit tel quel, coupé', s.run('AutosaveCut.isEnabled(5, 1)') === false);
  await s.ready();
  check('repris pour la session : coupé sur tous les documents', s.run('AutosaveCut.isEnabled(5, 1)') === false && s.run('AutosaveCut.isEnabled(6, 2)') === false && s.run('AutosaveCut.isEnabled(null, 3)') === false);
  check('et effacé du stockage : la personne ne le garde pas pour toujours', !store.data.has('pp_autosave_enabled'), [...store.data.keys()]);
  const next = session(store); await next.ready();
  check('à la session suivante : tout est allumé', next.run('AutosaveCut.isEnabled(5, 1)') === true && next.run('AutosaveCut.isEnabled(null, 1)') === true);
  s.run('AutosaveCut.reenable(5, 1)');
  check('« réactiver » lève aussi l\'ancien réglage', s.run('AutosaveCut.isEnabled(5, 1)') === true && s.run('AutosaveCut.isEnabled(6, 2)') === true);
  const late = makeStore(); const l = session(late); await l.ready();
  late.data.set('pp_autosave_enabled', 'false');     // une page d'une version d'avant (un autre onglet resté ouvert) le repose pendant la séance
  check('l\'ancien réglage reposé pendant la séance (un autre onglet d\'une version d\'avant) vaut aussi : coupé sur tous les documents', l.run('AutosaveCut.isEnabled(5, 1)') === false && l.run('AutosaveCut.isEnabled(null, 2)') === false);
  l.run('AutosaveCut.reenable(5, 1)');
  check('... « réactiver » l\'efface et rallume', l.run('AutosaveCut.isEnabled(5, 1)') === true && !late.data.has('pp_autosave_enabled'), [...late.data.keys()]);
  const boot = makeStore(); const bt = session(boot);
  await bt.run('AutosaveCut.settleLegacy()');                // la page démarre : l'ancien réglage est pris tout de suite, avant tout document
  boot.data.set('pp_autosave_enabled', 'false');              // une coupure posée ensuite, pendant la séance, avant le premier document ouvert
  await bt.ready();                                           // le premier document s'ouvre : cela ne doit pas la prendre pour l'ancien réglage (l'effacer, la garder coupée pour toujours)
  check('une coupure posée après le départ de la page n\'est pas prise pour l\'ancien réglage : elle vaut, et se lève quand la clé disparaît', bt.run('AutosaveCut.isEnabled(5, 1)') === false && boot.data.get('pp_autosave_enabled') === 'false' && (boot.data.delete('pp_autosave_enabled'), bt.run('AutosaveCut.isEnabled(5, 1)') === true));
  const early = makeStore({ pp_autosave_enabled: 'false' });
  const e = session(early);
  e.run('AutosaveCut.reenable(5, 1)');
  check('réactiver avant même la lecture du document : l\'ancien réglage ne garde pas coupé', e.run('AutosaveCut.isEnabled(5, 1)') === true && !early.data.has('pp_autosave_enabled'));
}

console.log('\n== Bornes et pannes ==');
{
  const store = makeStore();
  const s = session(store); await s.ready();
  for (let id = 1; id <= 25; id++) s.run(`AutosaveCut.cut(${id}, 1)`);
  const list = JSON.parse(store.data.get('pp_autosave_cut'));
  check('la liste est bornée à vingt documents, les plus récents', list.length === 20 && list[0].endsWith('|6') && list[19].endsWith('|25'), list);
  const broken = makeStore({ pp_autosave_cut: '{pas du json' });
  const b = session(broken); await b.ready();
  check('une liste illisible est ignorée', b.run('AutosaveCut.wasCut(5)') === false && b.run('AutosaveCut.isEnabled(5, 1)') === true);
  b.run('AutosaveCut.cut(5, 1)');
  check('... et réécrite proprement à la prochaine coupure', same(JSON.parse(broken.data.get('pp_autosave_cut')), ['docs.getgrist.com/AbCdEf123|5']), broken.data.get('pp_autosave_cut'));
  const noDoc = makeStore();
  const n = session(noDoc, null); await n.ready();
  n.run('AutosaveCut.cut(5, 1)');
  check('sans nom de document dans Grist, la coupure marche avec le seul numéro de ligne', n.run('AutosaveCut.isEnabled(5, 1)') === false && same(JSON.parse(noDoc.data.get('pp_autosave_cut')), ['|5']), noDoc.data.get('pp_autosave_cut'));
  const bare = createContext({});
  loadScript(bare, 'js/autosave-cut.js');
  let threw = false;
  try { evalIn(bare, 'AutosaveCut.cut(1, 1)'); } catch (e) { threw = true; }
  check('sans stockage de personne (module essayé seul) : tout est allumé et couper ne lève rien', evalIn(bare, 'AutosaveCut.isEnabled(2, 1)') === true && !threw);
}

summarizeAndExit();
