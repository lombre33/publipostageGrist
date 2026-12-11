// Les boutons « jamais d'impasse » vers GFS (consigne 129 de GFS, règle 17 du guide des apps : une phrase de l'app qui renvoie la personne chez GFS a son bouton) : ce que ces boutons ont en commun est ici (le geste, la phrase de ce qui n'a pas abouti, l'état occupé),
// ce que le geste demande à GFS est dans js/gfs-link.js (`openSettings`, `openApp`, `showFile`). Trois boutons :
//  - « Ouvrir les réglages de GFS », à côté des deux phrases de Réglages qui disent « la langue / les couleurs se choisissent dans GFS » : la fenêtre « Langue » ou « Thème » de GFS s'ouvre par-dessus l'app, qui reste en place et reçoit le choix par ses événements habituels ;
//  - « Montrer dans la liste », sur le bandeau (#gfs-folder-bar) que pose un document enregistré mais pas rangé dans le dossier que GFS avait donné : l'explorateur de GFS s'ouvre sur le dossier du document, sa ligne choisie, et l'app reste derrière lui ;
//  - « Ouvrir Calendrier+ », dans la fenêtre de la galerie qui dit que les tables d'un agenda manquent : l'app s'enregistre puis laisse la place à Calendrier+ dans ce document.
// Seule, ou quand GFS ne répond pas, un bouton est grisé et dit pourquoi (jamais retiré) ; un GFS d'avant rejette `GFS_INCONNU` et la phrase le dit.
//
//   GfsGestures.init({ say })                 branché par js/main.js : `say(texte, erreur?)` écrit au coin d'état
//   GfsGestures.canReach()                    vrai quand l'app est hébergée et que GFS répond : seul cas où un bouton agit
//   GfsGestures.settings(section)             -> Promise<{ done, text }>   `langue` ou `theme` ; `done` quand la personne a fermé la fenêtre de GFS
//   GfsGestures.showFile(fichier)             -> Promise<{ done, text }>   `fichier` : { id, type } d'un document de CETTE app
//   GfsGestures.openApp(id)                   -> Promise<{ done, text }>   `id` : l'identifiant de l'app chez GFS (`calendrier`) ; la promesse ne se règle pas quand l'autre app prend la place de celle-ci
//   GfsGestures.wireSettings()                branche les boutons `button[data-gfs-section]` de Réglages (index.html)
//   GfsGestures.showSettingsLine(section, shown)   montre ou cache la ligne du bouton d'une section (js/settings.js, avec la phrase qu'elle suit) et la grise quand GFS ne répond pas
//   GfsGestures.showFolderProblem(fichier)    le bandeau « Montrer dans la liste » pour ce document ; `hideFolderProblem()` le retire (il se retire aussi quand un autre document est à l'écran)
// `text` : la phrase de ce qui n'a pas abouti, vide quand GFS l'a déjà dite lui-même à la personne (un fichier qui n'est plus dans sa liste) ou que rien n'est à dire (la personne a annulé).
const GfsGestures = (function () {
  const APP = 'publipostage';     // l'identifiant de cette app chez GFS : la clé d'un de ses fichiers
  const FOLDER_BAR = 'gfs-folder-bar';
  const SECTIONS = ['langue', 'theme'];

  let say = () => {};

  const canReach = () => GfsLink.hosted && GfsLink.isAnswering();

  // La phrase d'un geste qui n'a pas abouti, d'après le `code` de l'erreur de GFS. `kind` : le geste (`settings`, `file`, `app`) ; `app` : le nom de l'app qu'on voulait ouvrir. '' quand GFS le dit lui-même.
  function sentenceOf(error, kind, app) {
    const code = error && typeof error.code === 'string' ? error.code : '';
    if (!code) return I18n.t('gfs.gesture.alone');                               // `Error('GFS absent')` : l'app n'est pas hébergée
    if (code === 'GFS_INCONNU') return I18n.t('gfs.gesture.unknown.' + kind);    // un GFS d'avant ce geste
    if (code === 'GFS_REFUSE') return I18n.t('gfs.gesture.busy');               // une autre fenêtre de GFS est ouverte
    if (code === 'GFS_ACCES') return I18n.t('gfs.gesture.access');
    if (code === 'GFS_INACTIF') return '';                                       // l'app a été remplacée pendant la fenêtre : plus personne à qui parler
    if (code === 'GFS_INTROUVABLE') return kind === 'app' ? I18n.t('gfs.gesture.missing', { app }) : '';   // un fichier qui n'est plus dans la liste : GFS le dit
    if (code === 'GFS_ANNULE' && kind === 'app') return I18n.t('gfs.gesture.notInstalled', { app });
    return I18n.t('gfs.gesture.failed');
  }

  // Un geste lancé : jamais une erreur pour l'appelant, `{ done, text }`. Une réponse qui n'est pas le `oui` attendu n'est pas une erreur de GFS : pour `openApp` c'est la personne qui a annulé la question de cette app (rien à dire), pour les deux autres gestes GFS n'a rien
  // fait de ce qu'il a promis (la phrase le dit). Hors de GFS (`Error('GFS absent')`) rien n'est noté ; tout autre refus l'est dans la console, et la phrase le dit à la personne.
  async function attempt(start, kind, app) {
    try {
      if ((await start()) === true) return { done: true, text: '' };
      return { done: false, text: kind === 'app' ? '' : I18n.t('gfs.gesture.failed') };
    } catch (error) {
      if (error && error.code) console.warn('[GfsGestures] le geste ' + kind + ' n\'a pas abouti', error.code);
      return { done: false, text: sentenceOf(error, kind, app) };
    }
  }

  const appName = id => (I18n.has('gfs.app.' + id) ? I18n.t('gfs.app.' + id) : id);

  let settingsOpen = false;   // une fenêtre de GFS est ouverte pour Réglages : GFS n'en tient qu'une à la fois pour les apps

  function settings(section) {
    if (!SECTIONS.includes(section)) return Promise.resolve({ done: false, text: I18n.t('gfs.gesture.failed') });
    settingsOpen = true;
    return attempt(() => GfsLink.openSettings({ section }), 'settings').finally(() => { settingsOpen = false; });
  }

  const showFile = file => attempt(() => GfsLink.showFile({ app: APP, id: file && file.id, type: file && file.type }), 'file');
  const openApp = id => attempt(() => GfsLink.openApp(id), 'app', appName(id));

  // ---- Les boutons de Réglages ----

  const settingsButtons = () => Array.from(document.querySelectorAll('button[data-gfs-section]'));
  const stateOf = button => button.parentElement && button.parentElement.querySelector('.settings-gfs-state');

  // Un bouton qui ne peut rien faire (l'app est seule, ou GFS ne répond pas) est grisé, avec sa raison au survol ; son clic la dit à côté de lui (le grisé n'est jamais retiré, jamais muet).
  function paintSettings(button, busy) {
    const alone = !canReach();
    button.disabled = !!busy;
    button.setAttribute('aria-busy', busy ? 'true' : 'false');
    if (alone) { button.setAttribute('aria-disabled', 'true'); button.title = I18n.t('gfs.gesture.alone'); }
    else { button.removeAttribute('aria-disabled'); button.removeAttribute('title'); }
  }

  async function clickSettings(button) {
    const state = stateOf(button);
    if (settingsOpen) return;
    if (!canReach()) { if (state) state.textContent = I18n.t('gfs.gesture.alone'); return; }
    if (state) state.textContent = '';
    settingsButtons().forEach(each => paintSettings(each, true));
    const outcome = await settings(button.dataset.gfsSection);
    settingsButtons().forEach(each => paintSettings(each, false));
    if (state) state.textContent = outcome.done ? '' : outcome.text;
  }

  let settingsWired = false;
  function wireSettings() {
    if (settingsWired) return;
    settingsWired = true;
    settingsButtons().forEach((button) => {
      button.addEventListener('click', () => { clickSettings(button); });
      paintSettings(button, false);
    });
  }

  // La ligne du bouton d'une section : montrée avec la phrase qui renvoie chez GFS (js/settings.js la pose à l'ouverture de Réglages), cachée avec elle. Sa phrase d'échec repart à zéro.
  function showSettingsLine(section, shown) {
    settingsButtons().filter(button => button.dataset.gfsSection === section).forEach((button) => {
      const line = button.parentElement;
      if (line) line.hidden = !shown;
      const state = stateOf(button);
      if (state && !shown) state.textContent = '';
      paintSettings(button, settingsOpen);
    });
  }

  // ---- Le bandeau « Montrer dans la liste » ----

  // `problem` : le document que GFS avait demandé de ranger dans un dossier et qui n'y est pas, `{ id, type }` ; `working` : le geste du bandeau attend la fermeture de la fenêtre de GFS.
  let problem = null;
  let working = false;
  let barWired = false;

  function barParts() {
    const band = document.getElementById(FOLDER_BAR);
    if (!band) return null;
    return { band, text: band.querySelector('.pp-gfs-folder-bar-text'), go: band.querySelector('.pp-gfs-folder-bar-go'), close: band.querySelector('.pp-gfs-folder-bar-close') };
  }

  function paintBar() {
    const parts = barParts();
    if (!parts) return;
    if (!problem) { parts.band.hidden = true; return; }
    parts.text.textContent = I18n.t('status.gfsFolderNotSaved');
    parts.go.textContent = I18n.t('gfs.folderBar.show');
    if (!canReach()) { parts.go.setAttribute('aria-disabled', 'true'); parts.go.title = I18n.t('gfs.gesture.alone'); }
    else { parts.go.removeAttribute('aria-disabled'); parts.go.removeAttribute('title'); }
    parts.go.disabled = working;
    parts.band.hidden = false;
  }

  async function runFolderGesture() {
    const shown = problem;
    if (!shown || working) return;
    if (!canReach()) { say(I18n.t('gfs.gesture.alone'), true); return; }
    working = true;
    paintBar();
    // Le type se relit dans la liste des documents au moment du geste (au moment de l'enregistrement elle n'avait pas encore la ligne neuve).
    const stored = Templates.byId(shown.id);
    const outcome = await showFile({ id: shown.id, type: (stored && stored.typeModele) || shown.type });
    working = false;
    // Montré (ou introuvable : GFS l'a dit lui-même, il n'y a plus rien à montrer) : le bandeau a fait son travail ; tout autre échec le laisse en place, avec sa phrase au coin d'état. Un autre document à l'écran pendant la fenêtre l'a déjà retiré.
    if (problem === shown) {
      if (outcome.done || !outcome.text) problem = null;
      else say(outcome.text, true);
    }
    paintBar();
  }

  function wireBar() {
    const parts = barParts();
    if (barWired || !parts) return;
    barWired = true;
    parts.go.addEventListener('click', () => { runFolderGesture(); });
    parts.close.addEventListener('click', () => { problem = null; paintBar(); });
  }

  function showFolderProblem(file) {
    if (!file || file.id == null || !file.type) return;
    problem = { id: String(file.id), type: String(file.type) };
    wireBar();
    paintBar();
  }

  function hideFolderProblem() {
    if (!problem) return;
    problem = null;
    paintBar();
  }

  function init(hooks) {
    if (hooks && typeof hooks.say === 'function') say = hooks.say;
    // Un autre document à l'écran : le bandeau parlait de celui d'avant.
    Templates.onCurrentChange(() => { hideFolderProblem(); });
  }

  return { init, canReach, settings, showFile, openApp, wireSettings, showSettingsLine, showFolderProblem, hideFolderProblem };
})();
