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
// de GFS (le temps d'y choisir une table et une ligne), jamais plus. Sauf quand GFS dit lui-même qu'il refait le cadre (`rechargement`) ou rejoue sa première ouverture, ce n'est qu'une DEVINETTE (`why()` = 'guess') : elle passe
// APRÈS la ligne qui désigne un modèle et le modèle que la personne a choisi pour la vue (Réglages > Vue), qui sont des choix explicites ; avant le ★ seulement (js/main.js, demande du 14/12 : la mémoire du dernier document
// ne doit pas concurrencer le document défini pour une vue).
// Ce qui ne rouvre rien : un ordre de GFS (un double-clic, un « Nouveau », un import, une lecture de PDF : la personne vient de demander autre chose) ; un marqueur trop vieux (une autre visite : le départ habituel) ;
// celui d'un AUTRE document de Grist ; un document sans ligne (un « Nouveau » que personne n'a touché : rien n'est perdu, rien à rouvrir) ; une page sans espace chez GFS (seule, ou GFS d'avant la consigne 024 : le cadre
// n'a nulle part où garder quoi que ce soit, et un F5 de la page seule garde son départ habituel).
// Un fichier que GFS désigne pourtant, REJOUÉ : la « Table de travail » de GFS ferme puis rouvre l'app avec l'ouverture de la PREMIÈRE ouverture (jamais effacée de son côté), donc un fichier qui n'est plus celui de
// l'écran quand la personne a ouvert un autre document depuis la liste de l'app. Le marqueur garde pour cela le fichier que GFS a désigné au départ de la chaîne de cadres (`o`) : une ouverture qui désigne ce même
// fichier, quand le marqueur dit un AUTRE document et date de moins de cinq minutes, est tenue pour un rejeu et le document de l'écran passe devant ; une ouverture d'un autre fichier, ou un marqueur plus vieux, est un
// ordre de la personne. Limite : un vrai double-clic sur ce même fichier dans les cinq minutes qui suivent un départ du cadre, alors que l'app était fermée, est pris pour un rejeu (l'app déjà ouverte, elle, reçoit
// `ouvrir` et n'est pas touchée) ; GFS peut la lever en disant qu'il rejoue (voir la demande pour GFS du 09/12).
// GFS dit lui-même qu'il refait le cadre (consigne 128, contrats 5.2 point 3) : une app dont le manifeste déclare `ouverture.rechargement` reçoit `{ fichier: null, type: null, dossier: '', raison: 'rechargement' }` quand la personne
// change la table de travail (ou au « Recharger » du kit), à la place de l'ouverture que GFS avait gardée ; c'est à l'app de rouvrir son document. Ce n'est ni un ordre de la personne ni un rejeu à deviner : le document du marqueur
// revient, SANS limite d'âge (le cadre d'avant l'a écrit à chaque ouverture : `note`, abonné de Templates.onCurrentChange), même quand la personne était des heures dans l'interface de GFS. Sans marqueur (document sans ligne, autre
// document de Grist, GFS sans espace pour l'app), l'ordre habituel. La même raison avec un fichier ou un type (GFS désigne alors lui-même ce qui s'ouvre) n'est pas un rechargement : son fichier s'ouvre, comme un ordre.
// Ce que le marqueur ne fait pas : écrire le document (c'est l'enregistrement automatique, js/main-autosave.js ; coupé pour ce document, rien n'est écrit et la fenêtre « Enregistrement automatique coupé » revient à
// la réouverture) ni garder un texte non enregistré.
//   FrameMemory.why() -> 'reload' | 'replay' | 'guess' | null : pourquoi le dernier `take` a rendu son document (voir plus bas) ; un `guess` passe APRÈS la ligne qui désigne un modèle et le modèle choisi pour la vue (demande du 14/12).
//   FrameMemory.take() -> Promise<string | null> : le numéro du document à rouvrir, ou null ; à appeler une fois le contexte de GFS arrivé (après `GfsLink.ready`). Ne retire rien : un second rechargement de suite le rouvre aussi.
//     La réponse est GARDÉE pour la vie de la page (15/12) : js/early-preview.js la demande dès l'arrivée du contexte, pour lire la ligne de ce document sans attendre la table des modèles (10 à 20 s chez la personne), et js/main.js
//     la redemande ensuite : les deux doivent entendre la même (les âges se comptent en minutes, une seconde lecture à la limite dirait autre chose).
//   FrameMemory.typeOf() -> le type du document que `take` a rendu (`document`, `presentation`...) tel que le marqueur le garde (`k`), ou null (un marqueur d'avant : le type est alors inconnu).
//   FrameMemory.wire({ currentId, currentType?, onChange }) : à la fin du démarrage ; `currentId()` rend le numéro de ligne du document de l'écran, null sans ligne ; `currentType()` son type (`document`, `presentation`...) ; `onChange(fn)` inscrit `fn`, appelée à chaque changement de document (Templates.onCurrentChange).
const FrameMemory = (function () {
  const KEY = 'pp_frame_open';
  const FRESH_MS = 60000;           // un cadre qui repart dans la minute qui suit la dernière écriture est le même cadre, rechargé
  const AWAY_MS = 20 * 60000;       // la personne avait quitté le cadre pour l'interface de GFS ou de Grist : le temps d'y choisir une table et une ligne
  const SKEW_MS = 5000;             // l'écart que deux horloges d'une même machine peuvent avoir (un cadre à l'heure de GFS, l'autre à la sienne)
  const KEEP_MAX = 8;               // au plus huit documents de Grist à la fois : l'espace que GFS garde pour l'app est borné
  const AGAIN_AWAY_MS = 2 * 60000;  // « partie » déjà écrit pour ce document : pas avant deux minutes
  const AGAIN_BACK_MS = 20000;      // « de retour » déjà écrit pour ce document : pas avant vingt secondes
  const REPLAY_MS = 5 * 60000;      // une ouverture qui désigne le fichier du départ, rejouée dans les cinq minutes qui suivent le marqueur, est un rejeu de GFS
  const RELOAD = 'rechargement';    // la raison d'une ouverture par laquelle GFS dit « ton cadre est refait » (consigne 128) : à l'app de rouvrir son document
  const PLAIN_ONLY = ['importer', 'importer-en-coulisse', 'lire', 'modele', RELOAD];   // les raisons qui portent autre chose qu'un fichier à ouvrir (un `rechargement` qui porte un fichier ou un type : GFS désigne lui-même) : jamais rejouées, jamais écartées
  const ID = /^\d{1,15}$/;

  let readId = null;
  let readType = null;              // `currentType()` des crochets de `wire` : le type du document de l'écran (js/main.js)
  let kind = null;                  // pourquoi `take` a rendu un document : 'reload' (GFS dit qu'il refait le cadre), 'replay' (GFS rejoue sa première ouverture), 'guess' (GFS ne désigne rien), null (aucun)
  let origin = null;                // le fichier que GFS a désigné au départ de la chaîne de cadres (un numéro de ligne) ; gardé sous `o`
  let keyKnown = false;             // la clé du document de Grist est lue : avant, une écriture irait sous une clé qui ne sera pas celle du démarrage suivant

  // { "<hôte/document de Grist>": { i: "<numéro de ligne>", t: <heure, en millisecondes>, a: 1 si la personne était partie, o: "<le fichier que GFS a désigné au départ>" (facultatif) } } ; un texte illisible vaut « rien ».
  function readMap() {
    try {
      const map = JSON.parse(PersonStore.get(KEY) || '{}');
      return map && typeof map === 'object' && !Array.isArray(map) ? map : {};
    } catch (e) { return {}; }
  }
  // Le type du document de l'écran, tel que le marqueur le garde : null quand le crochet n'est pas donné ou ne rend pas un type bien formé.
  function currentTypeOf() {
    if (typeof readType !== 'function') return null;
    try { const type = readType(); return typeof type === 'string' && /^[a-z]{1,24}$/.test(type) ? type : null; } catch (e) { return null; }
  }
  const isEntry = entry => !!entry && typeof entry === 'object' && ID.test(String(entry.i)) && Number.isFinite(entry.t);
  // Le type que le marqueur garde pour son document (`k`) : un texte court fait de lettres, rien sinon (un marqueur d'avant la 15/12, ou illisible).
  const typeOfEntry = entry => (entry && typeof entry.k === 'string' && /^[a-z]{1,24}$/.test(entry.k) ? entry.k : null);
  const has = (map, key) => Object.prototype.hasOwnProperty.call(map, key);

  // GFS désigne quelque chose : un fichier, un type de document vierge, ou une raison (importer, lire, modèle de départ…). Une `ouverture` vide ou nulle ne désigne rien.
  const orders = opening => !!opening && !!(opening.fichier || opening.type || opening.raison);

  // Le numéro de ligne d'un fichier simple que GFS désigne (un double-clic, « Ouvrir »), ou null : ni « Nouveau », ni importer, lire ou modèle de départ.
  const fileOf = (opening) => {
    const file = opening && !opening.type && PLAIN_ONLY.indexOf(opening.raison) < 0 && opening.fichier ? opening.fichier : null;
    return file && ID.test(String(file.id)) ? String(file.id) : null;
  };

  // GFS dit que le cadre est refait : la raison `rechargement`, sans fichier ni type (contrats 5.2, point 3). Rien d'autre ne l'est.
  const reloads = opening => !!opening && opening.raison === RELOAD && !opening.fichier && !opening.type;

  let taken = null;                 // la réponse de `take`, gardée pour la vie de la page
  let takenType = null;             // le type du document rendu (`k` du marqueur), null quand le marqueur ne le dit pas
  const take = () => { if (!taken) taken = takeNow(); return taken; };

  async function takeNow() {
    kind = null;
    takenType = null;
    if (!PersonStore.shared()) return null;
    const opening = GfsLink.opening();
    const reload = reloads(opening);
    const given = fileOf(opening);
    origin = given;
    if (!reload && orders(opening) && given == null) return null;
    const map = readMap();
    if (!Object.keys(map).length) return null;
    const key = await AutosaveCut.documentKey();
    if (!has(map, key) || !isEntry(map[key])) return null;
    const entry = map[key];
    // GFS le dit lui-même : le document que le cadre d'avant montrait, quel que soit l'âge du marqueur (la personne a pu rester longtemps dans l'interface de GFS), et le fichier du départ de la chaîne est gardé.
    if (reload) {
      origin = ID.test(String(entry.o)) ? String(entry.o) : null;
      kind = 'reload';
      takenType = typeOfEntry(entry);
      return String(entry.i);
    }
    const age = Date.now() - entry.t;
    const span = entry.a === 1 ? AWAY_MS : FRESH_MS;
    if (given != null) {
      // Le même fichier que celui du départ, alors que l'écran en montre un autre : GFS rejoue sa première ouverture.
      if (String(entry.o) !== given || String(entry.i) === given) return null;
      if (!(age > -SKEW_MS && age < Math.min(span, REPLAY_MS))) return null;
      kind = 'replay';
      takenType = typeOfEntry(entry);
      return String(entry.i);
    }
    if (!(age > -SKEW_MS && age < span)) return null;
    origin = ID.test(String(entry.o)) ? String(entry.o) : null;
    kind = 'guess';
    takenType = typeOfEntry(entry);
    return String(entry.i);
  }

  // Écrit le document de l'écran pour ce document de Grist (sa ligne remplace celle d'avant) ; sans ligne, celle d'avant s'efface (le document a été quitté, ou il n'a jamais eu de ligne).
  function remember(away) {
    if (!readId || !keyKnown || !PersonStore.shared()) return;
    const key = AutosaveCut.knownKey();
    const id = readId();
    const type = currentTypeOf();
    const now = Date.now();
    const before = readMap();
    const mine = has(before, key) && isEntry(before[key]) ? before[key] : null;
    const kept = {};
    Object.keys(before).filter(name => name !== key && isEntry(before[name]) && now - before[name].t < AWAY_MS).slice(-(KEEP_MAX - 1)).forEach((name) => { kept[name] = before[name]; });
    if (id != null && ID.test(String(id))) {
      const again = mine && String(mine.i) === String(id) && (mine.a === 1) === away && (mine.o == null ? null : String(mine.o)) === origin && typeOfEntry(mine) === type && now - mine.t < (away ? AGAIN_AWAY_MS : AGAIN_BACK_MS);
      if (again) return;
      kept[key] = { i: String(id), t: now, a: away ? 1 : 0 };
      if (origin != null) kept[key].o = origin;
      // Le type du document (15/12) : la lecture d'avance de sa ligne (js/early-preview.js) en a besoin pour ne demander que les lignes de ce type (une présentation pèse des Mo, un document pas).
      if (type != null) kept[key].k = type;
    } else if (!mine) return;
    if (Object.keys(kept).length) PersonStore.set(KEY, JSON.stringify(kept));
    else PersonStore.remove(KEY);
  }

  // Le document de l'écran vient de changer : le marqueur le dit tout de suite (consigne GFS 128, « à chaque ouverture »), sans attendre que la personne quitte le cadre. « Partie » quand le cadre n'a pas le clavier (un document que GFS
  // vient d'ouvrir pour elle) ; le même document au même état, écrit depuis peu, n'est pas réécrit (`remember`).
  const note = () => remember(!document.hasFocus());

  function wire(hooks) {
    if (readId || !hooks || typeof hooks.currentId !== 'function') return;
    readId = hooks.currentId;
    readType = typeof hooks.currentType === 'function' ? hooks.currentType : null;
    window.addEventListener('blur', () => remember(true));
    window.addEventListener('focus', () => remember(false));
    if (typeof hooks.onChange === 'function') hooks.onChange(note);
    // La clé du document de Grist se lit d'abord (js/autosave-cut.js la garde) : le premier marqueur s'écrit dès qu'elle est là.
    AutosaveCut.documentKey().then(() => { keyKnown = true; remember(!document.hasFocus()); }).catch(() => {});
  }

  // Pourquoi le dernier `take` a rendu son document : 'reload' (GFS dit qu'il refait le cadre : un ordre), 'replay' (GFS rejoue sa première ouverture : le document de l'écran passe devant) ou 'guess' (GFS ne désigne rien :
  // une devinette, qui ne passe pas devant ce que la personne a réglé pour la vue ou la ligne - js/main.js) ; null quand rien n'est rendu.
  const why = () => kind;

  return { take, why, typeOf: () => takenType, wire };
})();
