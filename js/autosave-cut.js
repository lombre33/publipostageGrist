// L'enregistrement automatique COUPÉ, document par document (demande du 04/12) : couper l'enregistrement automatique ne vaut QUE pour le document ouvert et pour la session en cours. Un autre document garde
// l'enregistrement automatique allumé, et au retour sur le document qui avait été coupé - un autre jour, après un F5, ou en revenant de l'autre document - une fenêtre rappelle qu'il l'était et propose de le réactiver
// (js/main-autosave.js, `offerToReenable`). Avant, la coupure était un réglage global du navigateur : elle restait posée sur tous les documents, des semaines après, sans que rien ne le rappelle.
//   AutosaveCut.isEnabled(id, epoch)   vrai quand l'enregistrement automatique est allumé pour le document que l'écran montre (`id` : son numéro de ligne, null pour un document neuf ; `epoch` : le numéro de chargement,
//                                      persist.autosaveEpoch, qui distingue un document neuf d'un autre). Un document neuf coupé qui reçoit son numéro (le premier Enregistrer) reste coupé : c'est le même document.
//   AutosaveCut.cut(id, epoch)         coupe pour ce document, et le retient par personne (PersonStore : `pp_autosave_cut`, une courte liste « document dans Grist + numéro de ligne » en JSON ; chez GFS, l'espace de l'app).
//   AutosaveCut.reenable(id, epoch)    rallume pour ce document et l'oublie.
//   AutosaveCut.wasCut(id)             vrai quand la personne l'avait coupé (une session d'avant, ou ce document avant qu'elle n'aille ailleurs) : la question « le réactiver ? » se pose alors.
//   AutosaveCut.hold(id)               le garde coupé en attendant la réponse à cette question : rien ne s'écrit derrière la fenêtre.
//   AutosaveCut.nameOf(id)             rien ; voir js/main-autosave.js.
//   AutosaveCut.settleLegacy()         une promesse, la même à chaque appel : la reprise de l'ancien réglage global (ci-dessous), faite dès que l'espace de la personne est là (js/main.js, au démarrage).
//   AutosaveCut.init()                 une promesse, la même à chaque appel : la lecture du document (son adresse dans Grist, une fois Grist prêt) et la reprise de l'ancien réglage, faites quand elle se résout.
//   AutosaveCut.documentKey()          une promesse : le document dans Grist (`hôte/identifiant`, '' quand Grist ne le dit pas), la même lecture que pour la liste ci-dessus ; js/frame-memory.js s'en sert pour ne rouvrir que le document d'ici.
//   AutosaveCut.knownKey()             le même, tout de suite : '' tant que `init()` n'a pas fini (un document est alors ouvert, il a fini).
// L'ANCIEN réglage global (`pp_autosave_enabled` = 'false', posé par les versions d'avant) vaut encore pour toute cette session, sur tous les documents, puis il est effacé : la personne qui l'avait posé retrouve l'enregistrement
// automatique allumé à sa prochaine visite, ce que la règle d'aujourd'hui demande, et un essai qui part « coupé » le reste le temps de sa page. Cette version ne l'écrit plus ; s'il reparaît pendant la séance (un autre onglet
// d'une version d'avant), il vaut de la même façon jusqu'à « réactiver ».
const AutosaveCut = (function () {
  const LEGACY_KEY = 'pp_autosave_enabled';
  const LIST_KEY = 'pp_autosave_cut';
  const LIST_MAX = 20;                // une courte liste : PersonStore garde des textes, et GFS borne ce qu'elle range pour l'app
  const SEP = '|';

  let docKey = '';                    // le document dans Grist (hôte et identifiant), '' tant qu'il n'est pas lu ou quand Grist ne le dit pas : les numéros de ligne se suffisent alors à eux-mêmes
  let legacyAll = false;              // l'ancien réglage global lu à l'ouverture : coupé partout jusqu'au rechargement
  let legacyChecked = false;
  let cutEntry = null;                // le document coupé en ce moment (« document|numéro »)
  let cutNewEpoch = null;             // le numéro de chargement d'un document neuf (sans numéro de ligne) coupé en ce moment

  const entryOf = id => docKey + SEP + String(id);

  function readList() {
    if (typeof PersonStore === 'undefined') return [];
    try {
      const list = JSON.parse(PersonStore.get(LIST_KEY) || '[]');
      return Array.isArray(list) ? list.filter(item => typeof item === 'string') : [];
    } catch (e) { return []; }
  }
  function writeList(list) {
    if (typeof PersonStore === 'undefined') return;
    if (list.length) PersonStore.set(LIST_KEY, JSON.stringify(list.slice(-LIST_MAX)));
    else PersonStore.remove(LIST_KEY);
  }
  const remember = id => { const entry = entryOf(id); writeList(readList().filter(item => item !== entry).concat(entry)); };
  const forget = id => { const entry = entryOf(id); writeList(readList().filter(item => item !== entry)); };

  // L'ancien réglage : lu une fois que l'espace de la personne est là (chez GFS il arrive avec le contexte), repris pour la session et effacé (takeLegacy). Cette version ne l'écrit plus jamais ; une page d'une version
  // d'avant qui le repose pendant la séance (un autre onglet resté ouvert) est suivie de même, par une lecture directe : la coupure vaut alors pour la séance, jusqu'à « réactiver » (qui l'efface).
  const legacyKeyIsOff = () => typeof PersonStore !== 'undefined' && PersonStore.get(LEGACY_KEY) === 'false';
  const legacyOff = () => legacyAll || legacyKeyIsOff();
  function takeLegacy() {
    if (legacyChecked || typeof PersonStore === 'undefined') return;
    legacyChecked = true;
    legacyAll = legacyKeyIsOff();
    if (legacyAll) PersonStore.remove(LEGACY_KEY);
  }

  // Le document dans Grist, tel que son interface de programmation le nomme (même clé que js/table-doubles.js) : deux documents ouverts avec le même widget ont des numéros de ligne qui se ressemblent.
  async function readDocKey() {
    try {
      // Le jeton de lecture que le démarrage a déjà demandé (js/grist-api.js : prefetchAccessToken) donne la même adresse sans un appel de plus : l'hôte de Grist traite ses appels dans l'ordre, et un appel posé pendant la grosse
      // lecture de la table des modèles attend sa fin (15/12 : js/frame-memory.js a besoin de cette clé AVANT que le démarrage lise quoi que ce soit). Sans lui, la demande d'avant.
      let info = null;
      if (typeof GristAPI !== 'undefined' && typeof GristAPI.prefetchAccessToken === 'function') {
        const cached = await GristAPI.prefetchAccessToken();
        if (cached && cached.rawBaseUrl) info = { baseUrl: cached.rawBaseUrl };
      }
      if (!info) info = await grist.docApi.getAccessToken({ readOnly: true });
      const url = new URL(String((info && info.baseUrl) || ''));
      const found = /\/api\/docs\/([^/?#]+)/.exec(url.pathname);
      return found ? url.host + '/' + found[1] : '';
    } catch (e) { return ''; }
  }

  // L'ancien réglage global se prend dès que l'espace de la personne est là (au démarrage de la page, sans attendre un document) : une coupure posée plus tard dans la séance est la sienne, pas l'ancienne.
  let legacyPromise = null;
  function settleLegacy() {
    if (!legacyPromise) legacyPromise = Promise.resolve(typeof PersonStore !== 'undefined' && PersonStore.ready ? PersonStore.ready : null).then(takeLegacy);
    return legacyPromise;
  }
  // Le document dans Grist se lit une fois Grist prêt (au premier document ouvert) : avant, son interface de programmation n'est pas encore là.
  let initPromise = null;
  function init() {
    if (initPromise) return initPromise;
    initPromise = Promise.all([settleLegacy(), readDocKey()]).then(([, key]) => { docKey = key; });
    return initPromise;
  }

  function isEnabled(id, epoch) {
    if (legacyOff()) return false;
    if (id == null) return cutNewEpoch !== epoch;
    if (cutNewEpoch !== null && cutNewEpoch === epoch) { // un document neuf coupé vient de recevoir son numéro : c'est le même document, il reste coupé
      cutNewEpoch = null;
      cutEntry = entryOf(id);
      remember(id);
    }
    return cutEntry !== entryOf(id);
  }

  function cut(id, epoch) {
    if (id == null) { cutNewEpoch = epoch; return; }
    cutEntry = entryOf(id);
    remember(id);
  }

  function reenable(id, epoch) {
    takeLegacy();                     // l'ancien réglage global, s'il est encore là, ne doit pas garder coupé ce qu'on rallume
    legacyAll = false;
    if (legacyKeyIsOff()) PersonStore.remove(LEGACY_KEY);
    if (id == null) { if (cutNewEpoch === epoch) cutNewEpoch = null; return; }
    if (cutEntry === entryOf(id)) cutEntry = null;
    forget(id);
  }

  const wasCut = id => id != null && readList().indexOf(entryOf(id)) !== -1;
  function hold(id) { if (id != null) cutEntry = entryOf(id); }

  const documentKey = () => init().then(() => docKey);
  const knownKey = () => docKey;

  return { init, settleLegacy, isEnabled, cut, reenable, wasCut, hold, documentKey, knownKey };
})();
