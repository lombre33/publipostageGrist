// Le document que le cadre de l'app montrait, gardé pendant que le cadre vit, pour que celui qui le remplace le rouvre (demande du 09/12 : « je suis sur un document, j'utilise l'outil de sélection de GFS
// pour aller choisir une table/ligne, ça force un reload et je reviens sur un document vide »).
// Pourquoi : GFS ne rend l'`ouverture` (le fichier qu'il désigne) qu'UNE fois, au premier contexte (contrats 5.2, point 3). Un cadre que GFS ou Grist recrée ensuite - un changement de table ou de ligne de la page,
// une règle posée, un réglage de la vue - repart sans rien qui désigne un document : l'ordre habituel de js/main.js (la ligne, le modèle de la vue, le ★) ouvrait un AUTRE document, ou, sans ★, un document vide.
// Le cadre isolé de GFS (origine opaque) n'a ni stockage de navigateur ni fragment d'adresse que son hôte lui rende : seul l'espace que GFS garde pour l'app (PersonStore, clé `pp_frame_open`) survit à un cadre.
// Quand il est écrit : un cadre qui part n'a pas de voix (un message envoyé par `pagehide` arrive à l'hôte sans `event.source`, qu'un hôte qui vérifie son cadre refuse), donc le marqueur s'écrit PENDANT que le cadre vit,
// aux moments où la personne le quitte pour l'interface de GFS ou de Grist : le départ du cadre (`wire`, une fois le premier document à l'écran), la perte du clavier (`blur` : un clic dans l'outil de sélection de GFS,
// un autre widget, un autre onglet - le marqueur dit alors « partie », `a: 1`) et son retour (`focus`). Rien ne s'écrit quand rien n'a changé (même document, même état, peu de temps d'écart).
// Quand il vaut : au démarrage, `take()` rend le numéro du document que le cadre d'avant montrait, que js/main.js ouvre comme un document que la page rouvre après un rechargement voulu par elle
// (Settings.takeReopenId) - même chemin, même ordre : avant les règles habituelles, mais SEULEMENT quand GFS ne désigne rien. Une minute après l'écriture ; vingt minutes quand la personne était partie dans l'interface
// de GFS (le temps d'y choisir une table et une ligne), jamais plus.
// Ce qui ne rouvre rien : un ordre de GFS (un double-clic, un « Nouveau », un import, une lecture de PDF : la personne vient de demander autre chose) ; un marqueur trop vieux (une autre visite : le départ habituel) ;
// celui d'un AUTRE document de Grist ; un document sans ligne (un « Nouveau » que personne n'a touché : rien n'est perdu, rien à rouvrir) ; une page sans espace chez GFS (seule, ou GFS d'avant la consigne 024 : le cadre
// n'a nulle part où garder quoi que ce soit, et un F5 de la page seule garde son départ habituel).
// Ce que le marqueur ne fait pas : écrire le document (c'est l'enregistrement automatique, js/main-autosave.js ; coupé pour ce document, rien n'est écrit et la fenêtre « Enregistrement automatique coupé » revient à
// la réouverture) ni garder un texte non enregistré.
//   FrameMemory.take() -> Promise<string | null> : le numéro du document à rouvrir, ou null ; à appeler une fois le contexte de GFS arrivé (après `GfsLink.ready`). Ne retire rien : un second rechargement de suite le rouvre aussi.
//   FrameMemory.wire({ currentId }) : à la fin du démarrage ; `currentId()` rend le numéro de ligne du document de l'écran, null sans ligne.
const FrameMemory = (function () {
  const KEY = 'pp_frame_open';
  const FRESH_MS = 60000;           // un cadre qui repart dans la minute qui suit la dernière écriture est le même cadre, rechargé
  const AWAY_MS = 20 * 60000;       // la personne avait quitté le cadre pour l'interface de GFS ou de Grist : le temps d'y choisir une table et une ligne
  const SKEW_MS = 5000;             // l'écart que deux horloges d'une même machine peuvent avoir (un cadre à l'heure de GFS, l'autre à la sienne)
  const KEEP_MAX = 8;               // au plus huit documents de Grist à la fois : l'espace que GFS garde pour l'app est borné
  const AGAIN_AWAY_MS = 2 * 60000;  // « partie » déjà écrit pour ce document : pas avant deux minutes
  const AGAIN_BACK_MS = 20000;      // « de retour » déjà écrit pour ce document : pas avant vingt secondes
  const ID = /^\d{1,15}$/;

  let readId = null;
  let keyKnown = false;             // la clé du document de Grist est lue : avant, une écriture irait sous une clé qui ne sera pas celle du démarrage suivant

  // { "<hôte/document de Grist>": { i: "<numéro de ligne>", t: <heure, en millisecondes>, a: 1 si la personne était partie } } ; un texte illisible vaut « rien ».
  function readMap() {
    try {
      const map = JSON.parse(PersonStore.get(KEY) || '{}');
      return map && typeof map === 'object' && !Array.isArray(map) ? map : {};
    } catch (e) { return {}; }
  }
  const isEntry = entry => !!entry && typeof entry === 'object' && ID.test(String(entry.i)) && Number.isFinite(entry.t);
  const has = (map, key) => Object.prototype.hasOwnProperty.call(map, key);

  // GFS désigne quelque chose : un fichier, un type de document vierge, ou une raison (importer, lire, modèle de départ…). Une `ouverture` vide ou nulle ne désigne rien.
  const orders = opening => !!opening && !!(opening.fichier || opening.type || opening.raison);

  async function take() {
    if (!PersonStore.shared() || orders(GfsLink.opening())) return null;
    const map = readMap();
    if (!Object.keys(map).length) return null;
    const key = await AutosaveCut.documentKey();
    if (!has(map, key) || !isEntry(map[key])) return null;
    const entry = map[key];
    const age = Date.now() - entry.t;
    return age > -SKEW_MS && age < (entry.a === 1 ? AWAY_MS : FRESH_MS) ? String(entry.i) : null;
  }

  // Écrit le document de l'écran pour ce document de Grist (sa ligne remplace celle d'avant) ; sans ligne, celle d'avant s'efface (le document a été quitté, ou il n'a jamais eu de ligne).
  function remember(away) {
    if (!readId || !keyKnown || !PersonStore.shared()) return;
    const key = AutosaveCut.knownKey();
    const id = readId();
    const now = Date.now();
    const before = readMap();
    const mine = has(before, key) && isEntry(before[key]) ? before[key] : null;
    const kept = {};
    Object.keys(before).filter(name => name !== key && isEntry(before[name]) && now - before[name].t < AWAY_MS).slice(-(KEEP_MAX - 1)).forEach((name) => { kept[name] = before[name]; });
    if (id != null && ID.test(String(id))) {
      const again = mine && String(mine.i) === String(id) && (mine.a === 1) === away && now - mine.t < (away ? AGAIN_AWAY_MS : AGAIN_BACK_MS);
      if (again) return;
      kept[key] = { i: String(id), t: now, a: away ? 1 : 0 };
    } else if (!mine) return;
    if (Object.keys(kept).length) PersonStore.set(KEY, JSON.stringify(kept));
    else PersonStore.remove(KEY);
  }

  function wire(hooks) {
    if (readId || !hooks || typeof hooks.currentId !== 'function') return;
    readId = hooks.currentId;
    window.addEventListener('blur', () => remember(true));
    window.addEventListener('focus', () => remember(false));
    // La clé du document de Grist se lit d'abord (js/autosave-cut.js la garde) : le premier marqueur s'écrit dès qu'elle est là.
    AutosaveCut.documentKey().then(() => { keyKnown = true; remember(!document.hasFocus()); }).catch(() => {});
  }

  return { take, wire };
})();
