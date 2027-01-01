// Le lien avec Grist Factory Suite (GFS) : ce que le widget en sait quand GFS l'héberge, et rien quand il tourne seul (une fenêtre de Grist qui charge l'adresse de ce dépôt).
// Les messages de GFS ont leur enveloppe (contrats de GFS, section 5) : { gfs: <contrat>, type: 'appel' | 'reponse' | 'erreur' | 'evenement', id, nom, args | data }, sans le `mtype` du
// protocole des widgets de Grist, envoyée au cadre parent par une seule fonction (`sendToHost`) : à `targetOrigin "*"` tant que GFS n'a rien dit (la demande de `contexte`, la première, ne porte aucune donnée : le sous-cadre d'une app
// a une origine opaque et ne sait pas encore d'où il est cadré), puis à l'origine de GFS, retenue à son premier message valide (`holdOrigin`, consigne 086, contrats de GFS 1.2 point 4). Rien d'autre que ceci :
//  - `contexte`, demandé au démarrage (5 secondes au plus) : les extensions que la personne a activées, la source de chaque bibliothèque qu'elles exigent ({ id: { src, integrite, forme } }), les copies figées des bibliothèques natives de l'app
//    dont la personne a mis la fonction en « copie figée » (`natives`, { id: { version, src, integrite, forme } }, consigne 065 : js/native-libs.js, le seul à les lire), et, pour chaque bibliothèque que l'app charge par un CDN, la copie
//    de GFS à essayer quand ce CDN échoue ou tarde (`secours`, la même forme, contrats 5.2 point 14, consigne 108 : js/export-common.js, `loadScriptOnce`, par le chargeur du kit),
//    l'adresse du widget dans Grist (`adresseWidget`, sans requête : celle de GFS, que portent les sections de la page, pas celle de cette app qui n'en est que le sous-cadre),
//    `ouverture`, ce que GFS demande d'ouvrir au démarrage (consigne 010 ; pour « Nouveau > Importer », le fichier à importer que GFS donne, consigne 035 ; pour « Nouveau > Depuis un modèle », l'identifiant du modèle de départ choisi, consigne 075), `langue`, la langue qui vaut maintenant (`fr` ou `en`, consigne 019), `stockage`, l'espace de cette app chez GFS
//    (`{ clé: texte }`, consigne 024) et `barre`, la barre de GFS posée par-dessus le cadre (`{ bord, epaisseur, zone }` ou null, consigne 025) ;
//  - l'appel `stockage.ecrire { cle, valeur }`, sans `id` (GFS ne répond rien) : une clé de cet espace change (`valeur` null la retire). Le cadre isolé de GFS refuse son propre stockage de navigateur ;
//    ce sont ces deux-là qui gardent, pour chaque personne, ce que l'app se rappelle (js/person-store.js, le seul à s'en servir) ;
//  - l'événement `barre`, `{ barre }` de la même forme, une fois par changement (la personne déplace la barre, le cadre change de taille, l'explorateur s'ouvre ou se ferme, l'app la masque ou la
//    rend) et l'appel `barre.masquer { masquee }`, sans `id`, que fait un diaporama à son ouverture et à chaque sortie : GFS pose la barre, l'app écarte ce qu'elle met sous la zone (js/gfs-bar.js,
//    le seul à s'en servir) ;
//  - l'événement `extensions`, quand la personne en active ou en désactive une dans GFS, ou change le choix « CDN ou copie figée » d'une fonction : la même forme (`natives` comprise : `{}` quand tout est au CDN ; `secours` aussi) ;
//  - l'événement `langue`, `{ langue: 'fr' | 'en' }`, quand la personne change la langue de GFS (un seul choix pour GFS et toutes ses apps, contrats 5.2 point 6) : une seule fois par changement, sans que GFS
//    touche au cadre de l'app, qui décide comment suivre (js/settings.js:followGfsLanguage) ;
//  - l'événement `reglages`, `{ enregistres: true | false }` (consigne 039), que GFS envoie après chaque écriture des réglages de la vue de l'app (`setOption`, `setOptions`, `clearOptions`) : `true`, le réglage est
//    dans la vue de Grist, il n'y a plus de « Enregistrer » à cliquer ; `false`, il est resté un brouillon de Grist (GFS s'est replié dessus), que « Enregistrer » partage. Le dernier est gardé (`settingsSaved()`),
//    les abonnés de `onSettings` sont rappelés quand il change (js/save-reminder.js, le seul à s'en servir) ;
//  - `ambiance` (contrats 5.2, point 10, consigne 041), au contexte puis par l'événement `ambiance` `{ ambiance }` (une fois par geste de la personne dans la fenêtre « Thème » de GFS) : le choix d'ambiance et de couleur
//    de la personne, un seul pour GFS et toutes ses apps, `{ id, couleur, ajustee, clair, sombre, forme }` ou `null` (rien n'est choisi : l'app garde ses couleurs). Il est lu par `normalizeAmbiance` du kit
//    (kit/js/ambiance-message.js, une carte d'importation de index.html le nomme) : les jetons que l'app connaît et des valeurs vérifiées, rien d'autre. Le dernier est gardé (`ambiance()`, une copie),
//    les abonnés de `onAmbiance` sont rappelés quand il change vraiment (js/gfs-ambiance.js, le seul à s'en servir : il pose les jetons sur la page) ;
//  - `correcteurs` (contrats 5.2, point 13, consigne 068), au contexte puis par l'événement `correcteurs` `{ correcteurs }` (une fois par changement, quand la personne coupe ou rallume les correcteurs du navigateur, LanguageTool,
//    par le bouton de la barre de GFS) : `{ coupes: true | false }`, vrai quand elle les a coupés. Il est lu par `normalizeCorrecteurs` du kit (kit/js/correcteurs-message.js, une carte d'importation de index.html le nomme) :
//    tout ce qui n'est pas exactement `{ coupes: true }` vaut « pas coupé ». Le dernier est gardé (`correcteurs()`, une copie), les abonnés de `onCorrecteurs` sont rappelés quand `coupes` change vraiment (js/gfs-correcteurs.js,
//    le seul à s'en servir : il pose la marque que LanguageTool respecte sur chaque zone de texte de la page) ;
//  - `identite` (contrats 5.2, point 9, consignes 094 et 095), au contexte puis par l'événement `identite` `{ identite }` (une fois par changement : GFS apprend l'adresse après le contexte, ou la perd) : `{ email }`, l'adresse de la personne telle que Grist la
//    donne (la casse est gardée), que GFS ne dit qu'à l'app qui a déclaré `permissions.identite` dans son manifeste, ou null (GFS ne la connaît pas encore, un compte Lecteur, un document sans sa table de rangement). Elle remplace la sonde de
//    l'ouverture (une ligne écrite, relue et retirée dans une table interne) : js/grist-api.js (getCurrentUserEmail), le seul à s'en servir, ne passe par la sonde que quand `identity()` rend null ;
//  - `choosePerson({ titre? })` (contrats 5.4, point 16, consigne 113 de GFS, kit 0.32.0) : GFS ouvre « Choisir une personne dans l'annuaire », une fenêtre à lui par-dessus l'app, et rend `{ nom, email, titre, telephone, annuaire }` (des textes,
//    lus par `normalizePerson` du kit : kit/js/person-message.js, une carte d'importation de index.html le nomme) ou `null` quand la personne annule ou n'a aucun annuaire à lire. `titre` : le texte de la fenêtre, déjà traduit. Un refus
//    de GFS (`GFS_REFUSE` : le manifeste de l'app ne déclare pas encore `actions.personnes.choisir`, ou un choix est déjà en cours) garde son `code` ; seule, la promesse est rejetée. L'app ne lit jamais l'annuaire : js/person-tag.js, le seul à s'en
//    servir, écrit le tag `@[Nom](adresse)` d'une personne dans le texte d'un commentaire ;
//  - `role` (contrats 5.2, point 8, consigne 104), au contexte seulement (sans événement : GFS le relit à chaque appel `contexte`, et seule une règle posée recharge la page) : `{ proprietaire: true | false | null }` (et `responsableDe`, que l'app ne lit pas).
//    `true` ou `false` quand GFS a prouvé que la personne est propriétaire du document ou non (`GET /webhooks` de l'API REST, que Grist ne rend qu'aux propriétaires : 200, ou 403 « No owner access »), `null` quand il ne sait pas (le cas de départ, pas de
//    jeton, pas de réponse). Gardé tel quel (`role()`, `{ owner }`) : la fenêtre de mise à jour des noms (js/names-update.js, le seul à s'en servir) ne s'ouvre que pour `true`, et la personne que GFS ne connaît pas encore continue sur les noms d'avant ;
//  - `lecteurs` (demande du 06/11, objet vidéo de Slides+, js/video-frame.js), au contexte puis par l'événement `lecteurs` `{ lecteurs }` : les sites dont GFS sait jouer le lecteur (`youtube`, `vimeo`), qu'il pose lui-même par-dessus
//    le cadre de l'app (le cadre isolé n'a pas d'identité et un lecteur posé dedans échoue) ; l'app lui dit quoi et où par les appels `lecteur.afficher { id, fournisseur, video, debut?, rect, zone }`, `lecteur.deplacer { id, rect, zone }`,
//    `lecteur.masquer { id, masque }` et `lecteur.fermer { id }`, sans `id` d'appel (GFS ne répond rien), et GFS dit où en est son lecteur par l'événement `lecteur { id, etat }` (`lecture`, `pause`, `fin`, `erreur`). Sans la clé, la liste est vide
//    et l'app n'appelle rien (js/video-frame.js ouvre la vidéo sur son site) ;
//  - `installer`, quand la personne clique une fonction grisée dans GFS : GFS ouvre sa fenêtre d'installation ;
//  - l'appel `ranger { fichier, nom, type, lot?, suivants? }` (consigne 043), que l'app envoie pour qu'un PDF qu'elle vient de fabriquer se range parmi les fichiers de GFS, un fichier par appel, sans délai (GFS pose lui-même la
//    question du nom pris) : la réponse est `{ statut, id, nom }` et une erreur de GFS garde son `code` (`GFS_ANNULE`, `GFS_ECHEC`…), de quoi js/pdf-delivery.js, le seul à s'en servir, décide de la suite ;
//  - l'appel `joindre { table, colonne, mode?, fichiers: [{ ligne, fichier, nom }] }` (consigne 053, contrats 5.4 point 12), que l'app envoie pour que GFS joigne lui-même chaque PDF à la cellule « Pièces jointes » de sa ligne : l'app ne reçoit
//    aucun jeton d'écriture, elle donne les octets (`fichier` : un `File` ou un `Blob`), au plus 200 entrées par appel, sans délai (GFS envoie les fichiers un à un) ; la réponse est `{ colonne, probleme, joints, echecs }` (ce que Grist refuse est dans
//    `probleme` et `echecs`, pas une erreur de l'appel) et un refus de l'appel lui-même garde son `code` (`GFS_REFUSE`, `GFS_LECTURE_SEULE`, `GFS_INACTIF`, `GFS_INCONNU` pour un GFS d'avant ce geste) : js/row-attachment.js, le seul à s'en servir, traduit le rapport ;
//  - l'appel `ouvrir`, que GFS envoie à l'app déjà ouverte quand la personne double-clique un autre fichier (consigne 010) ou choisit « Nouveau > Importer » (consigne 035, avec le fichier) ou « Lire » sur un PDF (consigne 040, avec le PDF) ou « Nouveau > Depuis un modèle » (consigne 075, avec l'identifiant du modèle) : l'abonné de `onOpen` répond, ce fichier lui rend la réponse ;
//  - l'appel `fermer { raison }` (consigne 047), que GFS envoie à l'app active avant de la remplacer par une autre app ou de lui faire laisser la place au fichier d'une autre app (`raison` : `app`, `explorateur`, `nouveau`,
//    `importer`, `lire` ou `lien`) et dont il attend `{ ferme: true | false }` avant de détruire son cadre : l'abonné de `onClose` répond (js/gfs-open.js : ce qui attend est enregistré avant le `oui`). Une réponse qui
//    échoue est une erreur (`GFS_ECHEC`, GFS demande alors à la personne), jamais un `oui`. Tout autre appel de GFS reçoit `GFS_INCONNU` (contrats 5.1, point 3) ;
//  - l'appel `securite` (consigne 084, contrats 5.4 point 14, règle S8), sans `id` (GFS ne répond rien) : le relais des appels que la politique de contenu de la page bloque. `{ quoi: 'relais', kit }` une fois, quand il démarre ;
//    `{ quoi: 'bloque', directive, cible, source, disposition, fois }` à chaque appel bloqué que le relais n'a pas déjà dit, par `tell` (le kit, kit/js/violations-pose.js, en fait les messages : le nom d'hôte seul, jamais l'adresse
//    entière, son chemin ni ses paramètres ; js/gfs-violations.js, le seul à s'en servir). Cela informe GFS, cela ne protège pas : la protection est la politique de contenu de la page ;
//  - l'appel `section` (consigne 097, contrats 5.4 point 15), sans argument, que l'app envoie UNE fois pour savoir quelle ligne de `_grist_Views_section` est la section de GFS dans la page : `{ id }` (un entier de 1 ou plus) ou `{ id: null, raison }`
//    (`acces`, `lecture-seule`, `inconnue` : GFS n'en est pas sûr) ; un GFS d'avant la consigne répond `GFS_INCONNU`. `section()` rend l'identifiant, ou null pour tout le reste, et seule (sans rien envoyer) ; la réponse est gardée pour la vie du cadre,
//    null comprise (GFS ne la change pas : une vue défaite ou une page recopiée en change le numéro, pas la vie du cadre). js/view-source.js (readLinkedRows), le seul à s'en servir, prend alors cette section au lieu de « toutes les sections de la table à
//    l'adresse de GFS » ; sans identifiant il garde sa recherche par adresse.
//  - `behind()` et `onShown(fn)` (consigne 117, contrats 5.4 point 1 : une app en coulisse ne montre rien) : vrai tant que l'app est CACHÉE derrière l'explorateur de GFS - un import en coulisse a été demandé (l'appel `ouvrir` de raison
//    `importer-en-coulisse`, ou l'`ouverture` du contexte) et GFS ne l'a pas montrée depuis : il le fait en lui rendant le clavier (js/broker/session.js `show` puis `focus` : l'événement `focus` de la page) ; une ouverture ordinaire la montre aussi.
//    `fn()` est rappelée à chaque fois que GFS la montre. Faux seule. Le contexte n'a pas de champ de visibilité : c'est tout ce que l'app peut savoir. js/schema-columns.js, le seul à s'en servir, y retient la fenêtre de mise à jour des noms.
//    Un import en coulisse reçu avant l'inscription de js/gfs-open.js (`onEarlyQuiet`) lui est annoncé à son inscription : l'appel de GFS suit le contexte de 150 ms, le script n'est chargé que bien après.
//  - l'appel `fabriquer` (consigne 123, contrats 5.4 point 20 : une autre app, Calendrier+, demande à celle-ci un PNG ou un PDF d'après un modèle et des lignes de Grist, sans que la personne quitte la sienne ; consigne 130 : l'explorateur de GFS lui demande aussi un document dans son format, `docx`, `xlsx`, `pptx` ou `eml`, sans table ni ligne, pour son ZIP) : GFS démarre cette page CACHÉE dans un
//    second cadre et ne lui envoie que cet appel après le contexte ; `fn(demande)` de `onFabriquer(fn)` reçoit les arguments tels que GFS les a donnés (js/gfs-fabricate.js les lit : un champ de plus ne casse rien) et rend (une promesse de)
//    `{ fichier, nom?, modele? }`, ou rejette une erreur qui porte un `code` (`GFS_INTROUVABLE`, `GFS_ACCES`, `GFS_ECHEC`, `GFS_ANNULE`) et une phrase en clair : GFS les rend telles quelles à l'app qui demande. Un seul abonné ; les appels arrivés avant lui
//    lui sont donnés dans l'ordre. `fabricating()` : vrai tant qu'un appel `fabriquer` reçu n'a pas de réponse ; `behind()` l'est alors aussi (aucune fenêtre ne s'ouvre : personne ne verrait cette page). La question « Créer les tables du widget ? » n'est pas posée non plus :
//    js/gfs-fabricate.js donne l'accord d'avance le temps de l'appel (js/grist-api.js `delegateTableConsent`) - GFS pose la sienne devant le premier lot qui crée une table, et refuse par `GFS_ANNULE` quand la personne dit non. Seule, `fabricating()` rend faux.
//  - les gestes « jamais d'impasse » (consigne 129, contrats 5.4 points 23, 25 et 26, kit 0.49.0) : les appels `reglages { section }`, `ouvrirApp { app }` et `montrer { app, fichier: { id, type } }`, que l'app envoie quand une de ses phrases renvoie la personne chez GFS
//    (« la langue se choisit dans GFS », « ouvrez Calendrier+ dans ce document », « déplacez le document depuis la liste ») et qui y ajoutent le bouton : `openSettings({ section })`, `openApp(id)` et `showFile({ app, id, type })`, sans délai (la fenêtre de GFS dure
//    autant que la personne la garde). Chaque réponse est lue avec méfiance (seul le booléen attendu compte) ; un refus de GFS garde son `code` (`GFS_INCONNU` d'un GFS d'avant, `GFS_REFUSE` quand une autre fenêtre de GFS est ouverte, `GFS_ANNULE`, `GFS_INTROUVABLE`,
//    `GFS_ACCES`). Seule, chacun rejette `Error('GFS absent')`. js/gfs-gestures.js, le seul à s'en servir, en fait les boutons et leurs phrases.
//  - l'appel `origines` (consigne 137, contrats 5.4 point 18, kit 0.51.0 : `GfsLink.origins`), sans argument : d'où vient chacun des fichiers de l'app pour la personne et ce que « Partager… » lui y donne, `{ partage, fichiers: [{ id, type, origine, droit }] }`
//    (`droit` : `admin`, `ecriture` ou `lecture`). Une INDICATION, jamais une décision : Grist reste seul à refuser. `origins()` rend la réponse lue avec méfiance, ou null pour tout le reste (seule, un GFS d'avant, un refus, un délai de 4 secondes, un GFS qui ne peut pas le dire) ;
//    `fileRight(id)` rend le droit de la personne sur UN fichier (le numéro de ligne du modèle), ou null quand GFS ne le dit pas ou que le partage de GFS ne couvre pas le document (alors Grist décide seul). Rien n'est gardé : un partage donné ou retiré joue à la relecture.
//    js/versions-history.js, le seul à s'en servir, dit à qui ne fait que LIRE un modèle pourquoi il n'en voit aucune version (les versions suivent le fichier en écriture seulement, consigne 137).
// Une app sait qu'elle est hébergée par `gfs=<n>` dans sa propre adresse (<n> : le contrat de GFS), pas par une question : seule, il n'y a ni écouteur ni message, `extensions()` est vide,
// `library()` et `native()` ne rendent rien, `widgetAddress()` rend '', `opening()` rend null, `language()` rend null, `hasStorage()` rend faux, `bar()` rend null, `players()` rend [], `player()` rend faux, `settingsSaved()` rend null, `ambiance()` rend null, `role()` rend `{ owner: null }`, `correcteurs()` rend { coupes: false }, `identity()` rend null, `section()` rend null, `hideBar()` rend faux, `tell()` rend faux, `opensInNewTab()` rend faux et `deposit()` et `attach()` rejettent sans rien envoyer (et rien du kit n'est chargé). Un message n'est lu que s'il vient du cadre parent (`event.source`) et porte le contrat de GFS (le premier de ceux-là dit, par `event.origin`, l'origine que viseront les envois suivants) ; l'écouteur est un addEventListener, jamais `window.onmessage =`,
// qui remplacerait celui du script d'API de Grist. Le reste du widget passe par js/extensions.js, js/gfs-open.js, js/person-store.js et js/gfs-bar.js, jamais par ce fichier (sauf `opensInNewTab`, que trois liens consultent, consigne 011).
const GfsLink = (function () {
  const CONTRACT = 0;                // le contrat que parle l'app, celui de son manifeste
  const CONTEXT_TIMEOUT_MS = 5000;   // contrats 5.1, point 4 : l'app attend `contexte` 5 secondes au plus
  const ID_PATTERN = /^[a-z][a-z0-9_-]{0,63}$/;
  const SRI_PATTERN = /^sha(?:256|384|512)-[A-Za-z0-9+/]+={0,2}$/;   // une empreinte (SRI) : sans elle, une copie figée de GFS ne se charge jamais
  const STORAGE_KEY = /^[A-Za-z0-9_.:-]{1,64}$/;   // contrats 5.3 : la forme d'une clé de l'espace d'une app (1 à 64 caractères)
  const BAR_EDGES = { gauche: 'left', haut: 'top', droite: 'right', bas: 'bottom' };   // contrats 5.2, point 7 : les quatre bords où GFS pose sa barre, nommés comme le reste de l'app
  const IMPORT_REASON = 'importer';   // contrats 5.2, point 3 (consigne 035) : la raison d'une ouverture qui porte `importation`
  const QUIET_IMPORT_REASON = 'importer-en-coulisse';   // contrats 5.2, point 3 et 5.4, point 1 (consigne 111) : la même `importation`, pour un fichier déposé dans l'explorateur que l'app enregistre sans rien montrer
  const READ_REASON = 'lire';         // contrats 5.2, point 3 (consigne 040) : la raison d'une ouverture qui porte `lecture`
  const MODEL_REASON = 'modele';      // contrats 5.2, point 3 (consigne 075) : la raison d'une ouverture qui porte `modele`
  const PLAYER_PROVIDERS = ['youtube', 'vimeo'];   // les sites dont l'app sait monter l'identifiant (js/video-frame.js) : un autre nom que GFS annoncerait n'est pas gardé
  const PLAYER_CALLS = ['afficher', 'deplacer', 'masquer', 'fermer'];   // les quatre appels `lecteur.<nom>` que l'app envoie
  const PLAYER_STATES = ['lecture', 'pause', 'fin', 'erreur'];
  const TELL_CALLS = ['securite'];   // les appels sans réponse que le relais des appels bloqués (js/gfs-violations.js) envoie par `tell` : un autre nom n'est pas envoyé
  const AMBIANCE_WAIT_MS = 1500;      // le contexte porte une ambiance et le lecteur du kit n'est pas encore là : `ready` l'attend ce temps au plus (l'ambiance se pose alors avant l'affichage)
  const ORIGIN_PATTERN = /^https?:\/\/[^/]+$/;   // contrats de GFS 1.2, point 4 : l'origine que le navigateur donne à un message, `http(s)://hôte` sans chemin ; `"null"` (une origine opaque), rien ou une adresse avec chemin n'est pas retenu

  const hostContract = (function () {
    try {
      const raw = new URLSearchParams(window.location.search).get('gfs');
      return /^\d{1,6}$/.test(raw || '') ? Number(raw) : null;
    } catch (e) { return null; }
  })();
  const hosted = hostContract !== null;

  let extensions = [];
  let libraries = new Map();   // identifiant -> { src, integrite, forme } (forme : 'script' ou 'module', contrats de GFS 5.2 point 4)
  let natives = new Map();     // identifiant -> { version, src, integrite, forme } : la copie figée que GFS donne d'une bibliothèque native de l'app, quand la personne a mis sa fonction en « copie figée » (contrats 5.2 point 12, consigne 065)
  let spares = new Map();      // identifiant -> { version, src, integrite, forme } : la copie de GFS à essayer quand le CDN d'une bibliothèque échoue ou tarde (contrats 5.2 point 14, consigne 108) ; vide : un GFS d'avant, ou rien à secourir
  let address = '';            // `adresseWidget` du contexte ('' : seul, ou GFS ne l'a pas donnée)
  let opening = null;          // `ouverture` du contexte : null, ou { fichier: null | { id, type }, type, dossier, raison[, importation: { valeur, fichier: File }][, lecture: { id, fichier: File }][, modele: { id }] }
  let language = null;         // `langue` du contexte, puis de l'événement `langue` : 'fr' ou 'en' (null : seul, ou GFS ne la donne pas)
  let storage = null;          // `stockage` du contexte (consigne 024) : Map clé -> texte, l'espace de cette app chez GFS (null : seul, GFS ne répond pas ou ne le donne pas)
  let players = [];            // `lecteurs` du contexte, puis de l'événement `lecteurs` : les sites que GFS sait jouer (vide : seul, ou GFS ne les donne pas)
  const playerListeners = new Set();
  const languageListeners = new Set();
  let settingsSaved = null;    // `enregistres` du dernier événement `reglages` (consigne 039) : true (les réglages écrits sont dans la vue), false (restés un brouillon de Grist) ; null : aucun événement (seul, GFS ne l'envoie pas, ou pas encore)
  const settingsListeners = new Set();
  let bar = null;             // `barre` du contexte, puis de l'événement `barre` (consigne 025) : null (seul, GFS ne la donne pas, l'explorateur est ouvert ou l'app l'a masquée) ou { edge, depth, zone: { x, y, width, height } }
  const barListeners = new Set();
  let ambiance = null;         // `ambiance` du contexte, puis de l'événement `ambiance` (consigne 041), lue par `normalizeAmbiance` du kit : { id, couleur, ajustee, clair, sombre, forme } ou null (seul, GFS ne la donne pas, rien n'est choisi, ou le lecteur du kit n'est pas là)
  let ambianceRaw = null;      // ce que GFS a dit, tel quel : relu dès que le lecteur du kit est là
  let readAmbiance = null;     // `normalizeAmbiance` du kit, une fois son module chargé (hébergée seulement)
  const ambianceListeners = new Set();
  let identity = null;         // `identite` du contexte, puis de l'événement `identite` (consignes 094 et 095), lue par `normalizeIdentity` : { email } ou null (seul, GFS ne la donne pas, l'app n'a pas la permission `identite`, ou GFS ne connaît pas encore la personne)
  let role = { owner: null };    // `role` du contexte (consigne 104), lu par `normalizeRole` : { owner } ; { owner: null } seul, si GFS ne répond pas, ne le donne pas, ou n'a pas prouvé (le cas de départ)
  let correcteurs = { coupes: false };   // `correcteurs` du contexte, puis de l'événement `correcteurs` (consigne 068), lu par `normalizeCorrecteurs` du kit : { coupes } ; { coupes: false } seul, si GFS ne le donne pas, ou si le lecteur du kit n'est pas là
  let correcteursRaw = null;   // ce que GFS a dit, tel quel : relu dès que le lecteur du kit est là
  let readCorrecteurs = null;  // `normalizeCorrecteurs` du kit, une fois son module chargé (hébergée seulement)
  const correcteursListeners = new Set();
  let openHandler = null;      // celui qui s'est inscrit pour l'appel `ouvrir` (onOpen)
  const earlyOpens = [];       // les appels `ouvrir` arrivés avant lui : ils attendent son inscription
  let earlyQuiet = null;       // qui est prévenu, avant l'inscription de `onOpen`, qu'un import en coulisse (consigne 111) arrive : js/gfs-open.js (onEarlyQuiet)
  // Vrai dès qu'un import en coulisse est demandé (l'appel `ouvrir` de raison `importer-en-coulisse`, ou l'`ouverture` du contexte) : l'app est CACHÉE derrière l'explorateur de GFS, et le reste jusqu'à ce qu'il la montre et lui rende le clavier
  // (js/broker/session.js `show` puis `focus` : l'événement `focus` de la page) ; une ouverture ordinaire que GFS envoie (il montre l'app avant) la montre aussi. Rien d'autre ne le dit : le contexte n'a pas de champ de visibilité (consigne 117).
  let behind = false;
  const shownListeners = new Set();
  let closeHandler = null;     // celui qui s'est inscrit pour l'appel `fermer` (onClose)
  const earlyCloses = [];      // les appels `fermer` arrivés avant lui : ils attendent son inscription
  let fabricationHandler = null;   // celui qui s'est inscrit pour l'appel `fabriquer` (onFabriquer)
  const earlyFabrications = [];    // les appels `fabriquer` arrivés avant lui : ils attendent son inscription
  let fabricationsOpen = 0;        // les appels `fabriquer` reçus et pas encore répondus (consigne 123) : tant qu'il y en a un, l'app est la page cachée d'une autre app
  let known = false;          // le contexte (ou un événement) est arrivé
  let hostOrigin = null;      // l'origine de GFS, retenue au premier message valide de son cadre (consigne 086) : null tant qu'il n'a rien dit, et les envois partent alors à '*'
  const listeners = new Set();
  const pending = new Map();   // id d'appel -> { resolve, reject }
  const installing = new Map();
  let nextId = 1;
  let settleReady;
  // Résolue quand le contexte est arrivé ou que ses 5 secondes sont passées (jamais rejetée) : tout de suite quand l'app est seule.
  const ready = new Promise((resolve) => { settleReady = resolve; });

  // L'envoi à GFS, le seul de ce fichier (consigne 086, contrats de GFS 1.2 point 4). Le tout premier message de l'app, la demande de `contexte`, part à '*' : elle ne sait pas encore d'où elle est cadrée, et son cadre a
  // une origine opaque. Dès le premier message valide de GFS, `holdOrigin` retient l'origine que le navigateur lui donne et tout envoi suivant la vise : un cadre parent qui n'est plus à cette origine ne reçoit rien.
  // Le sens inverse (de GFS vers l'app) garde '*' : une origine opaque ne se vise pas. Lève comme `postMessage` : chaque appelant garde son `try`.
  function sendToHost(message) { window.parent.postMessage(message, hostOrigin || '*'); }

  // Retient l'origine d'un message que `onMessage` vient de reconnaître (sa source est le cadre parent, son contrat est celui de GFS) : un `http(s)://hôte` sans chemin. `"null"`, rien ou une adresse avec chemin ne le
  // sont pas, et la première retenue reste : un message qui vient ensuite d'une autre origine ne la remplace pas.
  function holdOrigin(origin) {
    if (hostOrigin === null && typeof origin === 'string' && ORIGIN_PATTERN.test(origin)) hostOrigin = origin;
  }

  // Les messages d'erreur qui nomment GFS (la raison d'un rangement qui échoue peut finir à l'écran) : le nom vient de WhiteLabel (js/white-label.js : « GFS », « Explorateur+ » en marque blanche), jamais écrit en dur.
  const said = text => WhiteLabel.fill(text, 'fr');
  const hostAbsent = () => new Error(said('{nom.gfs} absent'));

  function call(name, args, timeoutMs) {
    return new Promise((resolve, reject) => {
      const id = nextId;
      nextId += 1;
      let timer = 0;
      const done = fn => (value) => { clearTimeout(timer); pending.delete(id); fn(value); };
      pending.set(id, { resolve: done(resolve), reject: done(reject) });
      if (timeoutMs) timer = setTimeout(() => done(reject)(new Error(said('{nom.gfs} ne répond pas : ') + name)), timeoutMs);
      const message = { gfs: CONTRACT, type: 'appel', id, nom: name };
      if (args !== undefined) message.args = args;
      try { sendToHost(message); } catch (e) { done(reject)(e); }
    });
  }

  // `ouverture` (contrats 5.2, point 3) ou `args` de l'appel `ouvrir` (5.4) : { fichier, type, dossier, raison } où `fichier` est null ou { id, type }, l'`id` pris comme texte (le numéro de
  // ligne du modèle). Pour la raison `importer` (« Nouveau > Importer », consigne 035 : GFS a ouvert le sélecteur lui-même et donne le fichier choisi, une seule fois), s'y ajoute
  // `importation: { valeur, fichier }` : `valeur` un texte (`excel`, `markdown`, `html`, `powerpoint`, `word` ou `opendocument`) et `fichier` un `File` ; la raison `importer-en-coulisse` (consigne 111 : un fichier déposé dans l'explorateur de GFS, que l'app enregistre
  // sans rien montrer) porte la même. Pour toute autre raison, ou si `valeur` n'est pas un texte ou `fichier` pas un `File`, l'ouverture est lue sans importation. Pour la raison `lire` (« Lire » sur un PDF, consigne 040 : GFS garde le PDF, le télécharge lui-même et le donne, une seule fois), s'y ajoute
  // `lecture: { id, fichier }` : `id` un texte (l'identifiant du PDF chez GFS) et `fichier` un `File` (le PDF, à son nom) ; pour toute autre raison, ou si `id` n'est pas un texte ou `fichier` pas un `File`,
  // l'ouverture est lue sans lecture. Pour la raison `modele` (« Nouveau > Depuis un modèle », consigne 075 : la personne a choisi un modèle de départ dans la fenêtre de GFS, parmi le catalogue `modeles/modeles.json` de
  // cette app), s'y ajoute `modele: { id }` : `id` un texte, l'identifiant d'une entrée de ce catalogue (rogné) ; pour toute autre raison, ou si `id` n'est pas un texte ou est vide, l'ouverture est lue sans modèle
  // (js/gfs-open.js n'ouvre alors rien). Rien d'autre n'est gardé ; null quand ce n'est pas un objet.
  function normalizeOpening(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const file = raw.fichier && typeof raw.fichier === 'object' && raw.fichier.id != null && String(raw.fichier.id).trim() !== '' ? raw.fichier : null;
    const text = value => (typeof value === 'string' ? value : '');
    const found = { fichier: file ? { id: String(file.id).trim(), type: text(file.type) } : null, type: text(raw.type), dossier: text(raw.dossier), raison: text(raw.raison) };
    const imported = raw.importation;
    if ((found.raison === IMPORT_REASON || found.raison === QUIET_IMPORT_REASON) && imported && typeof imported === 'object' && typeof imported.valeur === 'string' && typeof File === 'function' && imported.fichier instanceof File) {
      found.importation = { valeur: imported.valeur, fichier: imported.fichier };
    }
    const reading = raw.lecture;
    if (found.raison === READ_REASON && reading && typeof reading === 'object' && typeof reading.id === 'string' && typeof File === 'function' && reading.fichier instanceof File) {
      found.lecture = { id: reading.id, fichier: reading.fichier };
    }
    const model = raw.modele;
    if (found.raison === MODEL_REASON && model && typeof model === 'object' && typeof model.id === 'string' && model.id.trim() !== '') {
      found.modele = { id: model.id.trim() };
    }
    return found;
  }

  // `identite` du contexte ou de l'événement `identite` (contrats 5.2, point 9, consignes 094 et 095) : { email }, l'adresse telle que Grist la donne, sans espaces autour, la casse gardée (qui la compare met les deux côtés en minuscules). null
  // quand ce n'est pas une adresse (rien, un autre type, un texte sans « @ » ou avec deux) : l'app fait alors comme seule, par sa sonde, plutôt que de croire une forme inconnue.
  function normalizeIdentity(raw) {
    const email = raw && typeof raw === 'object' && typeof raw.email === 'string' ? raw.email.trim() : '';
    return /^[^@\s]+@[^@\s]+$/.test(email) ? { email } : null;
  }

  // `role` du contexte (contrats 5.2, point 8, consigne 104) : `{ proprietaire: true | false | null, responsableDe }` ; l'app ne retient que `proprietaire`, et seulement quand c'est un booléen (`{ owner }`). Tout le reste (rien, un autre type,
  // `null`) vaut « GFS ne sait pas » : `{ owner: null }`, que la fenêtre de mise à jour des noms traite comme « pas propriétaire » (elle ne s'ouvre que pour `true`).
  function normalizeRole(raw) {
    return { owner: raw && typeof raw === 'object' && typeof raw.proprietaire === 'boolean' ? raw.proprietaire : null };
  }

  // `stockage` du contexte (contrats 5.2, consigne 024) : l'espace de cette app chez GFS, `{ clé: texte }`. Une clé hors de la règle de GFS ou une valeur qui n'est pas un texte n'est pas gardée ; null quand
  // ce n'est pas un objet (un GFS d'avant la consigne 024 n'en donne pas : l'app garde alors ses préférences comme avant).
  function normalizeStorage(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const found = new Map();
    Object.keys(raw).forEach((key) => { if (STORAGE_KEY.test(key) && typeof raw[key] === 'string') found.set(key, raw[key]); });
    return found;
  }

  // `barre` du contexte ou de l'événement `barre` (contrats 5.2, point 7, consigne 025) : { bord, epaisseur, zone: { x, y, largeur, hauteur } } ou null. `bord` est gauche, haut, droite ou bas ; `zone` est le
  // rectangle que la barre occupe, 4 px de marge compris, en pixels du cadre de l'app (origine en haut à gauche) et `epaisseur` la profondeur dont s'écarte ce qu'on pose à ce bord. Rend { edge, depth, zone }
  // avec le bord nommé en anglais ('left', 'top', 'right', 'bottom') et la zone en { x, y, width, height } ; null quand GFS n'affiche pas sa barre, et pour une forme hors de cette règle (un bord inconnu,
  // une largeur, une hauteur ou une épaisseur qui n'est pas un nombre positif ou nul) : mieux vaut ne rien écarter que de se fier à une zone qui n'en est pas une. Une origine négative reste une origine : la barre
  // déborde d'un cadre plus petit qu'elle.
  function normalizeBar(raw) {
    if (!raw || typeof raw !== 'object' || typeof raw.bord !== 'string' || !Object.prototype.hasOwnProperty.call(BAR_EDGES, raw.bord) || !raw.zone || typeof raw.zone !== 'object') return null;
    const size = value => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);
    const origin = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);
    const zone = { x: origin(raw.zone.x), y: origin(raw.zone.y), width: size(raw.zone.largeur), height: size(raw.zone.hauteur) };
    const depth = size(raw.epaisseur);
    if (depth === null || Object.keys(zone).some(key => zone[key] === null)) return null;
    return { edge: BAR_EDGES[raw.bord], depth, zone };
  }

  // `lecteurs` du contexte ou de l'événement `lecteurs` : la liste des sites que GFS sait jouer, réduite à ceux que l'app connaît, sans doublon ; vide quand ce n'est pas une liste.
  function normalizePlayers(raw) {
    const list = Array.isArray(raw) ? raw.filter(name => typeof name === 'string' && PLAYER_PROVIDERS.indexOf(name) !== -1) : [];
    return list.filter((name, at) => list.indexOf(name) === at);
  }

  // `natives` du contexte ou de l'événement `extensions` (contrats 5.2 point 12, consigne 065) : { id: { version, src, integrite, forme } }, une entrée par bibliothèque native dont la personne a mis la
  // fonction en « copie figée » ; `{}` ou rien quand tout est au CDN (le défaut, et un GFS d'avant). Une entrée n'est gardée que complète et lisible : un identifiant de bibliothèque, une version, une adresse,
  // une empreinte (SRI) et une forme `script` ou `module` (`script` quand GFS n'en dit rien). Le reste est écarté sans bruit : la fonction se charge alors par le CDN, comme avant.
  function normalizeNatives(raw) {
    const out = new Map();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    Object.keys(raw).sort().forEach((id) => {
      const lib = raw[id];
      if (!ID_PATTERN.test(id) || !lib || typeof lib !== 'object') return;
      if (typeof lib.version !== 'string' || !lib.version.trim() || typeof lib.src !== 'string' || !lib.src.trim() || typeof lib.integrite !== 'string' || !SRI_PATTERN.test(lib.integrite)) return;
      out.set(id, { version: lib.version.trim(), src: lib.src.trim(), integrite: lib.integrite, forme: lib.forme === 'module' ? 'module' : 'script' });
    });
    return out;
  }

  // Ce que GFS donne (contexte ou événement `extensions`) : une liste d'identifiants, des sources, les copies figées des bibliothèques natives, l'adresse du widget, l'ouverture demandée, la langue, l'espace de l'app, la barre, l'ambiance, les correcteurs, l'identité et le rôle, rien d'autre n'est gardé. L'événement
  // `extensions` n'a ni adresse, ni ouverture, ni langue, ni espace, ni barre, ni ambiance, ni correcteurs, ni identité, ni rôle : il ne les efface pas. La langue du contexte (`fr` ou `en`) fait foi à chaque appel `contexte` ; elle est gardée sans rappeler personne
  // (applyLanguage rappelle ceux qui suivent l'événement `langue`). Il en va de même de la barre : celle du contexte est gardée sans rappeler personne (le départ lit `bar()`), applyBar rappelle ceux qui suivent
  // l'événement `barre`.
  function apply(data) {
    if (!data || typeof data !== 'object') return;
    if (typeof data.adresseWidget === 'string' && data.adresseWidget.trim()) address = data.adresseWidget.trim();
    if ('ouverture' in data) opening = normalizeOpening(data.ouverture);
    if (opening && opening.raison === QUIET_IMPORT_REASON) behind = true;
    if (data.langue === 'fr' || data.langue === 'en') language = data.langue;
    if ('stockage' in data) storage = normalizeStorage(data.stockage);
    if ('barre' in data) bar = normalizeBar(data.barre);
    if ('ambiance' in data) setAmbiance(data.ambiance);
    if ('correcteurs' in data) setCorrecteurs(data.correcteurs);
    if ('identite' in data) identity = normalizeIdentity(data.identite);
    if ('role' in data) role = normalizeRole(data.role);
    if ('lecteurs' in data) players = normalizePlayers(data.lecteurs);
    const nextExtensions = (Array.isArray(data.extensions) ? data.extensions : []).filter(id => typeof id === 'string' && ID_PATTERN.test(id));
    const nextLibraries = new Map();
    const given = data.bibliotheques && typeof data.bibliotheques === 'object' ? data.bibliotheques : {};
    Object.keys(given).forEach((id) => {
      const lib = given[id];
      // `forme` manque chez un GFS d'avant le 16/10 : un script classique, comme ECharts.
      if (ID_PATTERN.test(id) && lib && typeof lib.src === 'string' && typeof lib.integrite === 'string') nextLibraries.set(id, { src: lib.src, integrite: lib.integrite, forme: lib.forme === 'module' ? 'module' : 'script' });
    });
    const nextNatives = normalizeNatives(data.natives);
    // Le secours (consigne 108) se lit comme les copies figées et se garde sans bruit : un secours qui change seul ne change rien à ce que l'app charge, il ne rappelle donc personne (`changed` ne le compte pas).
    spares = normalizeNatives(data.secours);
    const changed = !known || JSON.stringify([extensions, Array.from(libraries), Array.from(natives)]) !== JSON.stringify([nextExtensions, Array.from(nextLibraries), Array.from(nextNatives)]);
    extensions = nextExtensions;
    libraries = nextLibraries;
    natives = nextNatives;
    known = true;
    if (changed) listeners.forEach((fn) => { try { fn(); } catch (e) { console.warn('[GfsLink] abonné en échec', e); } });
  }

  // L'événement `langue` (contrats 5.2, points 2 et 6) : la personne a changé la langue de GFS, `{ langue: 'fr' | 'en' }`. Les abonnés de `onLanguage` sont rappelés une fois par changement ; une langue
  // qui ne change rien, ou qui n'est ni `fr` ni `en`, n'est pas gardée et ne rappelle personne.
  function applyLanguage(data) {
    known = true;
    const next = data && typeof data === 'object' ? data.langue : null;
    if ((next !== 'fr' && next !== 'en') || next === language) return;
    language = next;
    languageListeners.forEach((fn) => { try { fn(language); } catch (e) { console.warn('[GfsLink] abonné de la langue en échec', e); } });
  }

  // L'événement `reglages` (contrats 5.2, point 2, consigne 039) : GFS l'envoie après chaque écriture des réglages de la vue de l'app, `{ enregistres: true }` quand le réglage est dans la vue (personne n'a rien à
  // enregistrer dans Grist), `{ enregistres: false }` quand il est resté un brouillon de Grist. Le dernier état est gardé ; les abonnés de `onSettings` sont rappelés (`fn(true | false)`) quand il change. Un événement
  // dont `enregistres` n'est pas un booléen n'est pas gardé et ne rappelle personne : l'état d'avant vaut toujours. Rien n'est jamais écrit ici : l'app n'écrit aucun réglage sans un geste de la personne.
  function applySettings(data) {
    known = true;
    const next = data && typeof data === 'object' && typeof data.enregistres === 'boolean' ? data.enregistres : null;
    if (next === null || next === settingsSaved) return;
    settingsSaved = next;
    settingsListeners.forEach((fn) => { try { fn(settingsSaved); } catch (e) { console.warn('[GfsLink] abonné des réglages en échec', e); } });
  }

  // L'événement `barre` (contrats 5.2, point 7) : `{ barre }`, de la même forme que celle du contexte, une fois par changement chez GFS (la personne déplace la barre, le cadre change de taille, l'explorateur
  // s'ouvre ou se ferme, l'app la masque ou la rend). Les abonnés de `onBar` sont rappelés (`fn(bar())`) quand l'état change vraiment ; un événement qui répète l'état d'avant, ou qui n'a pas de `barre`, ne
  // rappelle personne.
  function applyBar(data) {
    known = true;
    if (!data || typeof data !== 'object' || !('barre' in data)) return;
    const next = normalizeBar(data.barre);
    if (JSON.stringify(next) === JSON.stringify(bar)) return;
    bar = next;
    barListeners.forEach((fn) => { try { fn(getBar()); } catch (e) { console.warn('[GfsLink] abonné de la barre en échec', e); } });
  }

  // L'événement `lecteurs` : `{ lecteurs }`, la liste des sites que GFS sait jouer, à chaque changement (rien ne rappelle personne quand elle reste la même).
  function applyPlayers(data) {
    known = true;
    if (!data || typeof data !== 'object' || !('lecteurs' in data)) return;
    const next = normalizePlayers(data.lecteurs);
    if (JSON.stringify(next) === JSON.stringify(players)) return;
    players = next;
  }

  // L'événement `lecteur` : `{ id, etat }`, où en est le lecteur que GFS joue pour l'app (`lecture`, `pause`, `fin`, `erreur`). Les abonnés de `onPlayerEvent` reçoivent `{ id, etat }` ; un événement sans `id` de l'app
  // (une chaîne de la forme des siens) ou d'un état hors de la liste ne rappelle personne.
  function applyPlayerEvent(data) {
    known = true;
    if (!data || typeof data !== 'object' || typeof data.id !== 'string' || !ID_PATTERN.test(data.id) || PLAYER_STATES.indexOf(data.etat) === -1) return;
    playerListeners.forEach((fn) => { try { fn({ id: data.id, etat: data.etat }); } catch (e) { console.warn('[GfsLink] abonné du lecteur en échec', e); } });
  }

  // L'ambiance du contexte ou de l'événement `ambiance` (contrats 5.2, point 10, consigne 041) : le message est gardé tel que GFS l'a dit puis lu par `normalizeAmbiance` du kit, qui ne retient que les jetons que l'app
  // connaît et des valeurs vérifiées (une couleur `#rrggbb`, une forme sans `;`, `{`, `}`, `url(` ni `@import`) et rend null pour tout ce qui n'est pas un message d'ambiance. Les abonnés de `onAmbiance` sont rappelés
  // (`fn(ambiance())`) quand le message lu change vraiment, au contexte comme à l'événement ; un message qui, lu, donne le même résultat que le précédent ne rappelle personne. Tant que le lecteur du kit n'est
  // pas là, rien n'est lu (null) : il relit alors le dernier message dès son arrivée.
  function setAmbiance(raw) {
    ambianceRaw = raw === undefined ? null : raw;
    const next = readAmbiance === null ? null : readAmbiance(ambianceRaw);
    if (JSON.stringify(next) === JSON.stringify(ambiance)) return;
    ambiance = next;
    ambianceListeners.forEach((fn) => { try { fn(getAmbiance()); } catch (e) { console.warn('[GfsLink] abonné de l\'ambiance en échec', e); } });
  }

  // L'événement `ambiance` : `{ ambiance }`, le message ou null. Un événement sans `ambiance` ne dit rien et ne change rien.
  function applyAmbiance(data) {
    known = true;
    if (!data || typeof data !== 'object' || !('ambiance' in data)) return;
    setAmbiance(data.ambiance);
  }

  // L'événement `identite` (contrats 5.2, point 9, consignes 094 et 095) : GFS a appris l'adresse de la personne après le contexte, ou l'a perdue, `{ identite }` de la même forme que celle du contexte. Elle est gardée pour la prochaine
  // lecture (`identity()`) ; personne n'est rappelé : l'app la lit au moment où elle en a besoin (js/grist-api.js, getCurrentUserEmail). Un événement sans `identite` ne dit rien et ne change rien.
  function applyIdentity(data) {
    known = true;
    if (!data || typeof data !== 'object' || !('identite' in data)) return;
    identity = normalizeIdentity(data.identite);
  }

  // Le lecteur du kit : kit/js/ambiance-message.js par la carte d'importation de index.html, une seule adresse (le kit le demande). Seule l'app hébergée le charge, dès le départ et en même temps que le contexte se
  // demande ; seule, rien n'est téléchargé. Un module qui ne se charge pas (le dépôt de l'app sans son kit, un réseau qui le coupe) ne casse rien : l'app garde ses couleurs et le dit une fois dans la console.
  const ambianceReader = !hosted ? Promise.resolve() : import('kit/ambiance-message').then((module) => {
    if (typeof module.normalizeAmbiance !== 'function') throw new TypeError('normalizeAmbiance manque au module');
    readAmbiance = module.normalizeAmbiance;
    setAmbiance(ambianceRaw);
  }).catch(e => console.warn('[GfsLink] le lecteur d\'ambiance du kit ne se charge pas : l\'app garde ses couleurs', e));

  // Les correcteurs du contexte ou de l'événement `correcteurs` (contrats 5.2, point 13, consigne 068) : le message est gardé tel que GFS l'a dit puis lu par `normalizeCorrecteurs` du kit, pour qui tout ce qui n'est pas exactement
  // `{ coupes: true }` vaut « pas coupé ». Les abonnés de `onCorrecteurs` sont rappelés (`fn(correcteurs())`) quand `coupes` change vraiment, au contexte comme à l'événement ; un message qui, lu, donne le même résultat que
  // le précédent ne rappelle personne. Tant que le lecteur du kit n'est pas là, rien n'est lu (pas coupé) : il relit alors le dernier message dès son arrivée.
  function setCorrecteurs(raw) {
    correcteursRaw = raw === undefined ? null : raw;
    const next = readCorrecteurs === null ? { coupes: false } : readCorrecteurs(correcteursRaw);
    if (next.coupes === correcteurs.coupes) return;
    correcteurs = { coupes: next.coupes };
    correcteursListeners.forEach((fn) => { try { fn(getCorrecteurs()); } catch (e) { console.warn('[GfsLink] abonné des correcteurs en échec', e); } });
  }

  // L'événement `correcteurs` : `{ correcteurs }`, le message. Un événement sans `correcteurs` ne dit rien et ne change rien.
  function applyCorrecteurs(data) {
    known = true;
    if (!data || typeof data !== 'object' || !('correcteurs' in data)) return;
    setCorrecteurs(data.correcteurs);
  }

  // Le lecteur du kit : kit/js/correcteurs-message.js par la carte d'importation de index.html, une seule adresse (le kit la demande). Seule l'app hébergée le charge, dès le départ et en même temps que le contexte se demande ;
  // seule, rien n'est téléchargé. Un module qui ne se charge pas (le dépôt de l'app sans son kit, un réseau qui le coupe) ne casse rien : l'app ne coupe rien et le dit une fois dans la console.
  const correcteursReader = !hosted ? Promise.resolve() : import('kit/correcteurs-message').then((module) => {
    if (typeof module.normalizeCorrecteurs !== 'function') throw new TypeError('normalizeCorrecteurs manque au module');
    readCorrecteurs = module.normalizeCorrecteurs;
    setCorrecteurs(correcteursRaw);
  }).catch(e => console.warn('[GfsLink] le lecteur des correcteurs du kit ne se charge pas : l\'app ne coupe rien', e));

  // Le lecteur des personnes du kit : kit/js/person-message.js par la carte d'importation de index.html, une seule adresse (le kit la demande). Seule l'app hébergée le charge, dès le départ ; seule, rien n'est téléchargé. Un module qui
  // ne se charge pas (le dépôt de l'app sans son kit, un réseau qui le coupe) ne casse rien : l'app ne tague personne et le dit une fois dans la console.
  let readPerson = null;       // `normalizePerson` du kit, une fois son module chargé (hébergée seulement)
  const personReader = !hosted ? Promise.resolve() : import('kit/person-message').then((module) => {
    if (typeof module.normalizePerson !== 'function') throw new TypeError('normalizePerson manque au module');
    readPerson = module.normalizePerson;
  }).catch(e => console.warn('[GfsLink] le lecteur de personnes du kit ne se charge pas : l\'app ne tague personne', e));

  function onMessage(event) {
    if (event.source !== window.parent) return;
    const message = event.data;
    if (!message || typeof message !== 'object' || message.gfs !== hostContract) return;
    holdOrigin(event.origin);
    if (message.type === 'reponse' || message.type === 'erreur') {
      const entry = pending.get(message.id);
      if (!entry) return;
      if (message.type === 'reponse') entry.resolve(message.data);
      // L'erreur garde le `code` de GFS (`GFS_ANNULE`, `GFS_ECHEC`, `GFS_REFUSE`…, contrats 5.1 point 3) : la réaction de l'appelant en dépend (consigne 043 : `GFS_ANNULE` arrête les rangements d'un export, `GFS_ECHEC` non).
      else entry.reject(Object.assign(new Error(String(message.message || message.code || said('erreur de {nom.gfs}'))), { code: typeof message.code === 'string' ? message.code : '' }));
    } else if (message.type === 'evenement' && message.nom === 'extensions') apply(message.data);
    else if (message.type === 'evenement' && message.nom === 'langue') applyLanguage(message.data);
    else if (message.type === 'evenement' && message.nom === 'barre') applyBar(message.data);
    else if (message.type === 'evenement' && message.nom === 'reglages') applySettings(message.data);
    else if (message.type === 'evenement' && message.nom === 'ambiance') applyAmbiance(message.data);
    else if (message.type === 'evenement' && message.nom === 'correcteurs') applyCorrecteurs(message.data);
    else if (message.type === 'evenement' && message.nom === 'identite') applyIdentity(message.data);
    else if (message.type === 'evenement' && message.nom === 'lecteurs') applyPlayers(message.data);
    else if (message.type === 'evenement' && message.nom === 'lecteur') applyPlayerEvent(message.data);
    else if (message.type === 'appel') receiveCall(message);
  }

  // La réponse de l'app à un appel de GFS : l'enveloppe porte le contrat de l'app et reprend l'`id` de l'appel.
  function reply(id, fields) {
    try { sendToHost(Object.assign({ gfs: CONTRACT, id }, fields)); } catch (e) { /* GFS n'est plus là : personne n'attend la réponse */ }
  }

  // La raison d'un appel `fermer` (contrats 5.4, point 3) : l'un des sept mots du contrat (`rechargement` : GFS refait le cadre, par le « Recharger » du kit 0.49.0 ou au changement de table de travail), '' pour tout autre texte ou une forme inattendue.
  // La réponse n'en dépend pas - l'app enregistre avant de partir quelle que soit la raison - mais l'abonné la reçoit, et un appel dont la raison est inconnue est répondu comme les autres.
  const CLOSE_REASONS = ['app', 'explorateur', 'nouveau', 'importer', 'lire', 'lien', 'rechargement'];
  function normalizeCloseReason(args) {
    const reason = args && typeof args === 'object' && typeof args.raison === 'string' ? args.raison : '';
    return CLOSE_REASONS.includes(reason) ? reason : '';
  }

  // Un appel de GFS vers l'app : `ouvrir` va à celui qui s'est inscrit (onOpen), `fermer` à celui de onClose, tout autre nom reçoit `GFS_INCONNU` (contrats 5.1, point 3). Un appel sans `id` entier n'attend pas de réponse (point 2).
  function receiveCall(message) {
    const id = Number.isInteger(message.id) ? message.id : null;
    if (message.nom === 'fermer') {
      const call = { id, reason: normalizeCloseReason(message.args) };
      if (closeHandler) deliverClose(call); else earlyCloses.push(call);
      return;
    }
    if (message.nom === 'fabriquer') {
      // L'app est la page CACHÉE d'une autre app (contrats 5.4, point 20) : rien de ce qu'elle ouvrirait ne serait vu, comme derrière l'explorateur (consigne 117) ; la fenêtre des noms de ses tables reste fermée.
      const call = { id, args: message.args };
      behind = true;
      fabricationsOpen++;
      if (fabricationHandler) deliverFabrication(call); else earlyFabrications.push(call);
      return;
    }
    if (message.nom !== 'ouvrir') {
      if (id !== null) reply(id, { type: 'erreur', code: 'GFS_INCONNU', message: 'Appel inconnu : ' + String(message.nom).slice(0, 60) });
      return;
    }
    const call = { id, args: normalizeOpening(message.args) };
    const quiet = !!call.args && call.args.raison === QUIET_IMPORT_REASON;
    // L'app est derrière l'explorateur dès l'appel d'un import en coulisse ; une ouverture ordinaire la montre (GFS l'a montrée avant de l'envoyer).
    if (quiet) behind = true; else markShown();
    if (openHandler) { deliverOpen(call); return; }
    // Un import en coulisse (consigne 111) reçu avant l'inscription de `onOpen` : le démarrage de l'app peut attendre la personne - « Créer les tables du widget dans ce document ? » - et derrière l'explorateur personne ne répond.
    // L'abonné en est prévenu tout de suite (il retire cette question : GFS pose la sienne) ; l'appel, lui, attend l'abonné comme les autres. Un abonné qui échoue ne retient rien. Un abonné qui rend `false` refuse l'import tout de
    // suite (consigne 117 : le démarrage attend déjà une fenêtre que personne ne voit, derrière l'explorateur) : GFS reçoit `{ ouvert: false }` sans que l'appel attende le démarrage. Sans abonné encore (l'appel de GFS suit le contexte de
    // 150 ms, js/gfs-open.js n'est chargé que bien après), il est prévenu à son inscription (`onEarlyQuiet`).
    if (quiet && earlyQuiet && !announceQuiet(call)) return;
    earlyOpens.push(call);
  }

  // Prévient celui qui suit les imports en coulisse (`earlyQuiet`) d'un appel que l'app n'a pas encore ouvert ; faux quand il le refuse sur-le-champ (GFS reçoit `{ ouvert: false }` et, si le refus la donne, sa `raison` ; l'appel ne passe jamais par `onOpen`). Une fois par appel.
  // Un refus est `false` ou un objet `{ raison }` (la phrase du refus : js/gfs-open.js) ; tout autre rendu, `true` compris, laisse l'appel suivre son cours.
  function announceQuiet(call) {
    call.announced = true;
    let verdict;
    try { verdict = earlyQuiet(call.args); } catch (e) { console.warn('[GfsLink] import en coulisse annoncé avant l\'inscription en échec', e); }
    if (verdict !== false && !(verdict && typeof verdict === 'object')) return true;
    if (call.id !== null) reply(call.id, { type: 'reponse', data: openAnswer(verdict) });
    return false;
  }

  // La raison d'un refus d'ouverture, dite à GFS (consigne 142 : `{ ouvert: false, raison }`) : la phrase que l'app aurait mise à l'écran, en texte seul - ni balise, ni saut de ligne ni signe de commande -, 240 signes au plus (GFS coupe au-delà et ramène
  // les sauts de ligne à une espace : coupée ici, elle finit par « … » au lieu d'être tranchée). '' quand le refus n'en donne pas (`false`) : GFS garde alors sa phrase seule.
  const REASON_MAX = 240;
  function reasonOf(refusal) {
    const raw = refusal && typeof refusal === 'object' ? refusal.raison : '';
    if (typeof raw !== 'string') return '';
    const text = raw.replace(/[<>]/g, '').replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim();
    if (text.length <= REASON_MAX) return text;
    let cut = '';
    for (const sign of text) { if ((cut + sign).length > REASON_MAX - 1) break; cut += sign; }
    return cut.trimEnd() + '…';
  }
  // Le corps de la réponse à `ouvrir` : `{ ouvert: true }` quand l'ouverture est vraie, sinon `{ ouvert: false }` et la raison du refus quand il en donne une.
  function openAnswer(opened) {
    if (opened === true) return { ouvert: true };
    const raison = reasonOf(opened);
    return raison ? { ouvert: false, raison } : { ouvert: false };
  }

  // GFS a montré l'app : ceux qui attendaient qu'elle ne soit plus cachée sont prévenus, une fois (la page reprend le clavier : `focus`).
  function markShown() {
    if (!behind) return;
    behind = false;
    shownListeners.forEach((fn) => { try { fn(); } catch (e) { console.warn('[GfsLink] l\'abonné de « app montrée » a échoué', e); } });
  }

  // Donne l'appel `ouvrir` à l'abonné et renvoie sa réponse à GFS : `{ ouvert: true }` si l'abonné rend vrai, `{ ouvert: false }` sinon - et quand il échoue, qui n'a rien ouvert. Un abonné qui refuse en disant pourquoi (un objet `{ raison }`, js/gfs-open.js) donne
  // `{ ouvert: false, raison }` : GFS redit la phrase à la personne (consigne 142).
  function deliverOpen(call) {
    const answer = opened => { if (call.id !== null) reply(call.id, { type: 'reponse', data: openAnswer(opened) }); };
    let result;
    try { result = Promise.resolve(openHandler(call.args)); } catch (e) { result = Promise.reject(e); }
    result.then(answer, (e) => { console.warn('[GfsLink] ouverture demandée par GFS en échec', e); answer(false); });
  }

  // Donne l'appel `fermer` à l'abonné et renvoie sa réponse à GFS : `{ ferme: true }` si l'abonné rend vrai (tout ce qui attendait est enregistré, ou la personne a abandonné), `{ ferme: false }` sinon (la personne reste). Quand
  // l'abonné échoue, GFS reçoit une erreur et jamais un `oui` : ce qui n'est pas enregistré le resterait pour rien, et c'est à GFS de demander à la personne (« Fermer quand même » ou « Rester », contrats 5.4, point 3).
  function deliverClose(call) {
    const answer = fields => { if (call.id !== null) reply(call.id, fields); };
    let result;
    try { result = Promise.resolve(closeHandler(call.reason)); } catch (e) { result = Promise.reject(e); }
    result.then(
      closed => answer({ type: 'reponse', data: { ferme: closed === true } }),
      (e) => { console.warn('[GfsLink] fermeture demandée par GFS en échec', e); answer({ type: 'erreur', code: 'GFS_ECHEC', message: 'La fermeture a échoué' }); },
    );
  }

  // Donne l'appel `fabriquer` à l'abonné et renvoie sa réponse à GFS : `{ fichier, nom?, modele? }` quand l'abonné rend un fichier, ou l'erreur qu'il rejette - son `code` (`GFS_...`) et sa phrase, que GFS rend telles quelles à l'app qui demande (contrats 5.4,
  // point 20) ; un abonné qui échoue sans code donne `GFS_ECHEC`. GFS vérifie le fichier (taille, premiers octets) et pose le nom : l'app n'y ajoute rien.
  function deliverFabrication(call) {
    const answer = (fields) => {
      fabricationsOpen = Math.max(0, fabricationsOpen - 1);
      if (call.id !== null) reply(call.id, fields);
    };
    let result;
    try { result = Promise.resolve(fabricationHandler(call.args)); } catch (e) { result = Promise.reject(e); }
    result.then(
      (made) => {
        const given = made && typeof made === 'object' ? made : {};
        const data = {};
        if (typeof Blob !== 'undefined' && given.fichier instanceof Blob) data.fichier = given.fichier;
        if (typeof given.nom === 'string' && given.nom.trim() !== '') data.nom = given.nom.slice(0, 200);
        if (given.modele && typeof given.modele === 'object') data.modele = given.modele;
        answer({ type: 'reponse', data });
      },
      (e) => {
        const code = e && typeof e.code === 'string' && /^GFS_[A-Z_]{1,40}$/.test(e.code) ? e.code : 'GFS_ECHEC';
        const text = String((e && e.message) || 'La fabrication a échoué').slice(0, 300);
        if (code === 'GFS_ECHEC') console.warn('[GfsLink] fabrication demandée par une autre app en échec', e);
        answer({ type: 'erreur', code, message: text });
      },
    );
  }

  // Les extensions que la personne a activées dans GFS, et la source de la bibliothèque `id` ({ src, integrite, forme } ou null).
  const getExtensions = () => extensions.slice();
  const library = id => libraries.get(id) || null;
  // La copie figée que GFS donne de la bibliothèque native `id` ({ version, src, integrite, forme }, une copie) ou null : seule, avec un GFS d'avant la 065, ou quand la personne a laissé la fonction de `id` au CDN.
  // js/native-libs.js, le seul à s'en servir, compare sa `version` à celle de la liste de l'app avant de la charger.
  const native = (id) => {
    const copy = natives.get(id);
    return copy ? { version: copy.version, src: copy.src, integrite: copy.integrite, forme: copy.forme } : null;
  };
  // La copie de GFS à essayer quand le CDN de la bibliothèque `id` échoue ou tarde ({ version, src, integrite, forme }, une copie), ou null : seule, avec un GFS d'avant la consigne 108, pour une bibliothèque que GFS sert déjà
  // par sa copie, ou, quand `version` est donnée (celle que la liste de l'app attend), pour une copie d'une autre version : elle ne vaut pas la sienne. Le chargeur (js/export-common.js : loadScriptOnce) l'essaie après le CDN.
  const spare = (id, version) => {
    const entry = spares.get(id);
    return entry && (version === undefined || entry.version === version) ? { version: entry.version, src: entry.src, integrite: entry.integrite, forme: entry.forme } : null;
  };
  // L'adresse du widget dans Grist (sans requête) que GFS a donnée dans le contexte : celle de GFS, que portent les sections de la page. '' seul, si GFS ne répond pas ou ne la donne pas.
  const widgetAddress = () => address;
  // GFS a répondu (le contexte ou un événement est arrivé) : faux seul, et faux tant qu'un GFS qui ne répond pas laisse passer ses 5 secondes.
  const isAnswering = () => known;
  // Un lien `mailto:` ou `tel:` suivi dans le cadre isolé de GFS le fait mourir (sa politique `frame-src` ne connaît pas ces adresses, consigne 011) : hébergée, l'app l'ouvre donc dans un
  // nouvel onglet, où rien ne casse. Seule, faux : ces liens se comportent comme avant.
  const opensInNewTab = href => hosted && /^(?:mailto|tel):/i.test(String(href == null ? '' : href).trim());
  // Ce que GFS demande d'ouvrir au démarrage (`ouverture` du contexte) : null, ou { fichier: null | { id, type }, type, dossier, raison[, importation: { valeur, fichier }][, lecture: { id, fichier }][, modele: { id }] } (voir normalizeOpening). null seul, si GFS
  // ne répond pas, ou s'il n'a rien demandé.
  const getOpening = () => opening;
  // La langue de GFS qui vaut maintenant, 'fr' ou 'en' : celle du contexte, puis celle du dernier événement `langue`. null seul, si GFS ne répond pas ou ne la donne pas (un GFS d'avant la consigne 019).
  const getLanguage = () => language;
  // Où en sont les réglages de la vue que l'app a écrits (consigne 039) : true (GFS les a mis dans la vue : plus de « Enregistrer » dans Grist), false (restés un brouillon de Grist), null (aucun événement
  // `reglages` : seule, un GFS qui ne l'envoie pas, ou rien d'écrit depuis l'ouverture). Seul `true` éteint ce qui demande d'enregistrer ; tout le reste le garde.
  const getSettingsSaved = () => settingsSaved;
  // L'espace de cette app chez GFS (consigne 024) : vrai quand le contexte en a donné un, même vide ; faux seul, sans réponse de GFS, ou avec un GFS d'avant la consigne 024 (js/person-store.js garde alors les
  // préférences comme avant). La valeur d'une clé est un texte, null quand elle n'y est pas.
  const hasStorage = () => storage !== null;
  const storageGet = key => (storage !== null && storage.has(key) ? storage.get(key) : null);
  // Écrit une clé de cet espace par l'appel `stockage.ecrire { cle, valeur }` (`valeur` null la retire) : la copie d'ici change à l'instant, GFS garde la clé pour les prochains `contexte`. Sans `id`, GFS ne répond
  // rien (contrats 5.1, point 2) : un refus (`GFS_QUOTA`, `GFS_REFUSE`) ne revient pas ici, GFS le dit dans sa console. Rend faux, sans rien envoyer, quand GFS n'a pas donné d'espace ou que la clé ou la valeur est
  // hors de sa règle.
  function storageSet(key, value) {
    if (storage === null || typeof key !== 'string' || !STORAGE_KEY.test(key) || (value !== null && typeof value !== 'string')) return false;
    if (value === null) storage.delete(key); else storage.set(key, value);
    try { sendToHost({ gfs: CONTRACT, type: 'appel', nom: 'stockage.ecrire', args: { cle: key, valeur: value } }); } catch (e) { return false; }
    return true;
  }
  // La barre de GFS qui vaut maintenant (consigne 025) : celle du contexte, puis celle du dernier événement `barre`. null seul, si GFS ne répond pas ou ne la donne pas (un GFS d'avant la consigne 025), si son
  // explorateur est ouvert ou si l'app l'a masquée ; sinon { edge: 'left' | 'top' | 'right' | 'bottom', depth, zone: { x, y, width, height } } (voir normalizeBar), une copie que l'appelant peut garder.
  function getBar() { return bar === null ? null : { edge: bar.edge, depth: bar.depth, zone: Object.assign({}, bar.zone) }; }
  // Demande à GFS de masquer sa barre (`masked` vrai : le diaporama prend tout le cadre) ou de la rendre (faux), par l'appel `barre.masquer { masquee }` sans `id` : aucune réponse n'est attendue (contrats 5.1,
  // point 2) et un GFS d'avant la consigne 025 n'en fait rien. GFS remontre la barre de lui-même quand l'explorateur s'ouvre, que l'app se ferme et à chaque contexte : la sortie du diaporama, quelle qu'elle soit,
  // la rend quand même. Rend faux, sans rien envoyer, seule ou quand `masked` n'est pas un booléen.
  function hideBar(masked) {
    if (!hosted || typeof masked !== 'boolean') return false;
    try { sendToHost({ gfs: CONTRACT, type: 'appel', nom: 'barre.masquer', args: { masquee: masked } }); } catch (e) { return false; }
    return true;
  }
  // L'ambiance que la personne a choisie pour GFS et ses apps (consigne 041) : celle du contexte, puis celle du dernier événement `ambiance`, lue par le kit : { id, couleur, ajustee, clair, sombre, forme } (voir
  // setAmbiance), une copie que l'appelant peut garder. null seul, si GFS ne répond pas ou ne la donne pas (un GFS d'avant la consigne 041), quand rien n'est choisi, ou quand le lecteur du kit ne s'est pas chargé.
  function getAmbiance() { return ambiance === null ? null : JSON.parse(JSON.stringify(ambiance)); }
  // Les correcteurs du navigateur (LanguageTool), coupés ou non par la personne (consigne 068) : ceux du contexte, puis ceux du dernier événement `correcteurs`, lus par le kit : { coupes }, une copie que l'appelant peut garder.
  // { coupes: false } seul, si GFS ne répond pas ou ne les donne pas (un GFS d'avant la consigne 068), tant que le bouton n'est pas dans sa barre, et quand le lecteur du kit ne s'est pas chargé.
  function getCorrecteurs() { return { coupes: correcteurs.coupes }; }
  // L'adresse de la personne que GFS donne (consignes 094 et 095, contrats 5.2 point 9) : celle du contexte, puis celle du dernier événement `identite`, `{ email }` (une copie que l'appelant peut garder). null seul, si GFS ne répond pas, quand il ne connaît pas
  // encore la personne (un compte Lecteur, un document sans sa table de rangement), ou quand il ne la donne pas à cette app (la permission `identite` de son manifeste, un GFS d'avant la consignes 094 et 095).
  function getIdentity() { return identity === null ? null : { email: identity.email }; }
  // Le rôle que GFS a prouvé pour la personne (consigne 104, contrats 5.2 point 8) : `{ owner: true | false | null }`, celui du dernier contexte. `true` : propriétaire du document ; `false` : GFS a vu un refus ; `null` : seule, GFS ne répond pas
  // ou ne l'a pas prouvé. Seul `true` ouvre la fenêtre de mise à jour des noms (js/names-update.js) : `null` vaut « non », sans rien montrer, et l'app continue sur les noms que le document a.
  function getRole() { return { owner: role.owner }; }
  // Les sites que GFS sait jouer (`['youtube', 'vimeo']`), une copie ; vide seul ou quand GFS ne les donne pas.
  function getPlayers() { return players.slice(); }
  // Un appel `lecteur.<action>` vers GFS (`afficher`, `deplacer`, `masquer`, `fermer`), sans `id` d'appel : GFS ne répond rien. `args` est un objet simple (js/video-frame.js en fait la forme : identifiants et nombres, jamais
  // une adresse). Faux, sans rien envoyer, seul ou pour une action hors de la liste.
  function player(action, args) {
    if (!hosted || PLAYER_CALLS.indexOf(action) === -1 || !args || typeof args !== 'object') return false;
    try { sendToHost({ gfs: CONTRACT, type: 'appel', nom: 'lecteur.' + action, args }); } catch (e) { return false; }
    return true;
  }
  // Un appel à GFS qui n'attend aucune réponse (contrats 5.1, point 2) : `{ gfs, type: 'appel', nom, args? }`, sans `id`. C'est ce que le relais des appels bloqués du kit (kit/js/violations-pose.js) appelle, avec le nom `securite`
  // (consigne 084) : `args` est ce que le kit a réduit (l'hôte seul, jamais l'adresse). Rend faux, sans rien envoyer, seule, pour un nom hors de TELL_CALLS, ou quand GFS n'est plus là (le cadre parent refuse le message).
  function tell(name, args) {
    if (!hosted || TELL_CALLS.indexOf(name) === -1) return false;
    const message = { gfs: CONTRACT, type: 'appel', nom: name };
    if (args !== undefined) message.args = args;
    try { sendToHost(message); } catch (e) { return false; }
    return true;
  }
  // Un abonné est rappelé (`fn({ id, etat })`) à chaque événement `lecteur` de GFS. Rend de quoi se désabonner.
  function onPlayerEvent(fn) { playerListeners.add(fn); return () => playerListeners.delete(fn); }
  // Un abonné est rappelé à chaque changement des extensions actives ou de leurs sources, et une fois quand le contexte arrive. Rend de quoi se désabonner.
  function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
  // Un abonné de la barre est rappelé (`fn(bar)`, ce que rend `bar()`) à chaque événement `barre` qui change l'état, jamais à l'arrivée du contexte : le départ lit `bar()`. Rend de quoi se désabonner.
  function onBar(fn) { barListeners.add(fn); return () => barListeners.delete(fn); }
  // Un abonné de l'ambiance est rappelé (`fn(ambiance())`) à chaque changement du message lu : au contexte quand il en porte un, à chaque événement `ambiance` qui change l'état, et quand le lecteur du kit arrive après
  // eux. Rend de quoi se désabonner.
  function onAmbiance(fn) { ambianceListeners.add(fn); return () => ambianceListeners.delete(fn); }
  // Un abonné des correcteurs est rappelé (`fn(correcteurs())`) à chaque changement de `coupes` : au contexte quand il dit « coupés », à chaque événement `correcteurs` qui change l'état, et quand le lecteur du kit arrive après
  // eux. Rend de quoi se désabonner.
  function onCorrecteurs(fn) { correcteursListeners.add(fn); return () => correcteursListeners.delete(fn); }
  // Un abonné de la langue est rappelé (`fn('fr' | 'en')`) à chaque événement `langue` qui change celle de GFS, jamais à l'arrivée du contexte : le départ lit `language()`. Rend de quoi se désabonner.
  function onLanguage(fn) { languageListeners.add(fn); return () => languageListeners.delete(fn); }
  // Un abonné des réglages est rappelé (`fn(true | false)`, ce que rend `settingsSaved()`) à chaque événement `reglages` qui change l'état, jamais à l'arrivée du contexte (il n'en porte pas) : le départ lit
  // `settingsSaved()`. Rend de quoi se désabonner.
  function onSettings(fn) { settingsListeners.add(fn); return () => settingsListeners.delete(fn); }
  // Inscrit celui qui ouvre ce que GFS demande : `fn({ fichier, type, dossier, raison[, importation][, lecture][, modele] })` rend (une promesse de) vrai quand le fichier demandé est ouvert à la fin, faux sinon - ou, pour un import en coulisse refusé, `{ raison }` : la phrase du refus ; GFS en reçoit
  // `{ ouvert }` (et `raison`, consigne 142 : une ligne de texte, 240 signes au plus), sans délai (la personne peut prendre son temps). Un seul abonné ; les appels arrivés avant lui lui sont donnés dans l'ordre.
  function onOpen(fn) {
    openHandler = fn;
    earlyOpens.splice(0).forEach(deliverOpen);
  }

  // Inscrit celui qui est prévenu, avant l'inscription de `onOpen`, qu'un import en coulisse est demandé (`fn(ouverture)` : l'ouverture normalisée, la même que `onOpen` recevra ; js/gfs-open.js). Un seul abonné. Il rend `false` (ou `{ raison }`, la phrase du refus) pour refuser l'import
  // sur-le-champ : GFS reçoit `{ ouvert: false }` (avec sa `raison`) et l'appel ne passe jamais par `onOpen`.
  // Les imports en coulisse arrivés avant son inscription lui sont annoncés tout de suite, dans l'ordre : ceux qu'il refuse sont répondus `{ ouvert: false }` et ne sont jamais donnés à `onOpen`.
  function onEarlyQuiet(fn) {
    earlyQuiet = fn;
    earlyOpens.filter(call => !call.announced && call.args && call.args.raison === QUIET_IMPORT_REASON).forEach((call) => {
      if (!announceQuiet(call)) earlyOpens.splice(earlyOpens.indexOf(call), 1);
    });
  }

  // Vrai tant que l'app est cachée derrière l'explorateur de GFS (un import en coulisse a été demandé, GFS ne l'a pas montrée depuis) : rien de ce qu'elle ouvrirait ne serait vu (consigne 117). Faux seule.
  function isBehind() { return hosted && behind; }
  // `fn()` à chaque fois que GFS montre l'app après l'avoir tenue cachée (js/schema-columns.js : la fenêtre des noms retenue s'ouvre alors). Rend de quoi se désabonner.
  function onShown(fn) { shownListeners.add(fn); return () => shownListeners.delete(fn); }

  // Inscrit celui qui répond à `fermer` (consigne 047) : `fn(raison)` rend (une promesse de) vrai quand l'app peut laisser la place - rien n'attend, tout ce qui attendait est enregistré, ou la personne a répondu « Abandonner » -,
  // faux quand la personne reste. GFS en reçoit `{ ferme }` et ne détruit le cadre qu'après `{ ferme: true }` ; il n'y a pas de délai à tenir (au bout de 10 secondes, c'est lui qui demande à la personne). Un seul abonné ; les
  // appels arrivés avant lui lui sont donnés dans l'ordre.
  function onClose(fn) {
    closeHandler = fn;
    earlyCloses.splice(0).forEach(deliverClose);
  }

  // Inscrit celui qui fabrique ce qu'une autre app demande (consigne 123, `fabriquer`) : `fn(demande)` rend (une promesse de) `{ fichier, nom?, modele? }`, ou rejette une erreur à `code`. Un seul abonné ; les appels arrivés avant lui lui sont donnés dans l'ordre.
  function onFabriquer(fn) {
    fabricationHandler = fn;
    earlyFabrications.splice(0).forEach(deliverFabrication);
  }
  // Vrai tant qu'un appel `fabriquer` n'a pas sa réponse : cette page est celle que GFS fait tourner cachée pour une autre app. Faux seule.
  function isFabricating() { return hosted && fabricationsOpen > 0; }

  // Ouvre, dans GFS, la fenêtre d'installation de l'extension `extension` (un clic sur une fonction grisée). Rend les extensions actives après le choix de la personne ; l'événement
  // `extensions` suit si elle en a activé une. Deux clics pendant que la fenêtre est ouverte ne posent qu'une demande.
  function install(extension) {
    if (!hosted) return Promise.reject(hostAbsent());
    if (!installing.has(extension)) {
      const request = call('installer', { extension }).then(data => (data && Array.isArray(data.actives) ? data.actives : []));
      installing.set(extension, request);
      const settled = () => installing.delete(extension);
      request.then(settled, settled);
    }
    return installing.get(extension);
  }

  // L'appel `section` (consigne 097, contrats 5.4 point 15) : le numéro de la ligne de `_grist_Views_section` où GFS se trouve dans la page, quand GFS en est sûr. Sans argument (ceux qu'on donne seraient ignorés). La réponse est
  // `{ id }` (un entier de 1 ou plus) ou `{ id: null, raison }` ; tout le reste vaut null et ne dit rien à la personne : `{ id: null }`, une réponse d'une autre forme (un nombre à virgule, un texte, zéro, un négatif), `GFS_INCONNU` d'un GFS
  // d'avant la consigne, un refus, un délai de SECTION_TIMEOUT_MS. Demandée UNE fois par vie du cadre : la première demande peut poser un instant une marque dans les sections de GFS de la table, les suivantes ne coûtent rien ; la réponse est
  // gardée, null comprise, et les appels qui arrivent pendant l'attente reçoivent la même promesse. Ne rejette jamais. Seule, rend null sans rien envoyer.
  const SECTION_TIMEOUT_MS = 4000;
  let sectionRequest = null;
  function getSection() {
    if (!hosted) return Promise.resolve(null);
    if (!sectionRequest) sectionRequest = call('section', undefined, SECTION_TIMEOUT_MS).then(data => (data && Number.isInteger(data.id) && data.id >= 1 ? data.id : null), () => null);
    return sectionRequest;
  }

  // Ce que GFS répond à `ranger` : `{ statut, id, nom }` (contrats 5.4, point 9), `statut` l'un des quatre mots du contrat, `id` et `nom` un texte ou null (`ignore` : la personne n'en veut pas, les deux sont null). Une réponse
  // hors de cette forme n'est pas lue au hasard : elle est une erreur (`GFS_REPONSE`), et l'export, lui, ne se perd pas (PdfDelivery télécharge le fichier).
  const DEPOSIT_STATUSES = ['ajoute', 'remplace', 'copie', 'ignore'];
  function normalizeDeposit(data) {
    if (!data || typeof data !== 'object' || DEPOSIT_STATUSES.indexOf(data.statut) === -1) throw Object.assign(new Error(said('Réponse de {nom.gfs} illisible : ranger')), { code: 'GFS_REPONSE' });
    return { statut: data.statut, id: data.id == null ? null : String(data.id), nom: typeof data.nom === 'string' ? data.nom : null };
  }

  // Donne à GFS un PDF que l'app vient de fabriquer, pour qu'il le garde parmi ses fichiers (consigne 043, contrats 5.4 point 9) : l'appel `ranger { fichier, nom, type: 'pdf', lot?, suivants? }`, sans délai (GFS pose lui-même à la
  // personne la question du nom pris, et elle répond quand elle veut). `fichier` : un `File` ou un `Blob` (les octets passent dans le message) ; `nom` : 1 à 200 signes ; `lot` : un texte de 1 à 64 signes qui nomme CET export quand il a
  // plusieurs fichiers, et `suivants` : combien d'autres fichiers du même export viendront après celui-ci (0 pour le dernier) - GFS offre alors « Faire pareil pour les suivants ». Jamais de `dossier` : les PDF arrivent à la racine.
  // Rend `{ statut: 'ajoute' | 'remplace' | 'copie' | 'ignore', id, nom }` (`nom` : celui que GFS a gardé, « Facture (1).pdf » pour une copie) ; rejette avec le `code` de GFS quand il refuse ou échoue. Un seul fichier à la fois : l'appelant
  // attend la réponse avant d'envoyer le suivant (chaque appel copie les octets). Seule, rejette sans rien envoyer.
  function deposit(fields) {
    if (!hosted) return Promise.reject(hostAbsent());
    const given = fields && typeof fields === 'object' ? fields : {};
    const args = { fichier: given.fichier, nom: given.nom, type: 'pdf' };
    if (typeof given.lot === 'string' && given.lot) args.lot = given.lot;
    if (Number.isInteger(given.suivants) && given.suivants >= 0) args.suivants = given.suivants;
    return call('ranger', args).then(normalizeDeposit);
  }

  // Fait désigner à la personne une personne de l'annuaire du document, dans une fenêtre de GFS par-dessus l'app (contrats 5.4, point 16 ; consigne 113, point 2) : l'appel `choisirPersonne { titre? }`, sans délai (la personne
  // prend le temps qu'elle veut). Rend `{ nom, email, titre, telephone, annuaire }` ou `null` (elle annule, ou GFS n'a aucun annuaire à lui lire) ; rejette avec le `code` de GFS quand il refuse : `GFS_REFUSE` (le manifeste de l'app
  // ne déclare pas `actions.personnes.choisir`), `GFS_INCONNU` (un GFS d'avant ce geste). Un second choix pendant le premier est refusé, le même (deux gestes de suite) rend la même promesse. Seule, rejette sans rien envoyer.
  let personChoice = null;   // { key, promise } : le choix en cours
  function choosePerson(request) {
    if (!hosted) return Promise.reject(hostAbsent());
    const args = request && typeof request.titre === 'string' ? { titre: request.titre } : {};
    const key = JSON.stringify(args);
    if (personChoice) return personChoice.key === key ? personChoice.promise : failure('Un choix de personne est déjà en cours', 'GFS_REFUSE');
    const promise = personReader.then(() => {
      if (readPerson === null) throw Object.assign(new Error('Le lecteur de personnes du kit manque'), { code: 'GFS_ECHEC' });
      return call('choisirPersonne', args);
    }).then(data => readPerson(data));
    const settled = () => { if (personChoice && personChoice.promise === promise) personChoice = null; };
    promise.then(settled, settled);
    personChoice = { key, promise };
    return promise;
  }

  const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const asText = value => (typeof value === 'string' ? value : '');
  const isBlob = value => typeof Blob === 'function' && value instanceof Blob;
  const failure = (message, code) => Promise.reject(Object.assign(new Error(message), { code }));

  // Ce que GFS répond à `joindre` : `{ colonne, probleme, joints, echecs }` (contrats 5.4, point 12). Un mot d'un GFS plus récent que cette app est rendu tel quel : le lecteur (js/row-attachment.js) le prend pour `echec` plutôt que pour un autre.
  function normalizeAttach(raw) {
    const data = isObject(raw) ? raw : {};
    const entries = value => (Array.isArray(value) ? value : []).filter(each => isObject(each) && Number.isInteger(each.index));
    return {
      colonne: asText(data.colonne),
      probleme: typeof data.probleme === 'string' && data.probleme !== '' ? data.probleme : null,
      joints: entries(data.joints).map(each => ({ index: each.index, remplace: each.remplace === true })),
      echecs: entries(data.echecs).map(each => ({ index: each.index, raison: asText(each.raison) })),
    };
  }

  // Demande à GFS de joindre des fichiers à la cellule « Pièces jointes » de leur ligne (consigne 053, contrats 5.4 point 12) : `table` et `colonne` (identifiants de Grist), `fichiers` (une liste de { ligne (un entier d'au moins 1), fichier (un `File` ou
  // un `Blob`), nom }) et `mode` (`remplacer` par défaut, ou `ajouter`) ; GFS en vérifie les limites (`GFS_REFUSE`, avec sa phrase). Sans délai : GFS envoie les fichiers un à un et ne rend son rapport qu'à la fin. Rend `{ colonne, probleme, joints, echecs }` ;
  // rejette avec le `code` de GFS quand il refuse l'appel. Seule, rejette sans rien envoyer.
  function attach(request) {
    if (!hosted) return Promise.reject(hostAbsent());
    const asked = isObject(request) ? request : {};
    const entries = Array.isArray(asked.fichiers) ? asked.fichiers : [];
    const valid = entry => isObject(entry) && Number.isInteger(entry.ligne) && entry.ligne >= 1 && isBlob(entry.fichier) && typeof entry.nom === 'string' && entry.nom.trim() !== '';
    const named = key => typeof asked[key] === 'string' && asked[key].trim() !== '';
    if (!named('table') || !named('colonne') || entries.length === 0 || !entries.every(valid)) return failure('attach : { table, colonne, fichiers: [{ ligne, fichier (un File ou un Blob), nom }] } est attendu', 'GFS_REFUSE');
    const args = { table: asked.table, colonne: asked.colonne, fichiers: entries.map(({ ligne, fichier, nom }) => ({ ligne, fichier, nom })) };
    if (asked.mode !== undefined) args.mode = asked.mode;
    return call('joindre', args).then(normalizeAttach);
  }

  // LES GESTES « JAMAIS D'IMPASSE » du kit 0.49.0 (consigne 129 de GFS, contrats 5.4 points 23, 25 et 26) : trois appels qui ouvrent quelque chose chez GFS et rendent la main. Écrits ici, avec la lecture de leur réponse, plutôt que repris de `kit/js/gfs-redirections.js` :
  // ce module du kit en importe un autre sans `?v=` (la page le chargerait deux fois, et `once()` le dit dans la console). Rien n'est supposé de la réponse : seul le booléen attendu compte, faux pour tout le reste. Un même geste redemandé pendant qu'il attend rend
  // la même promesse (deux clics ne posent qu'une demande) ; GFS ne tient qu'UNE de ses fenêtres à la fois pour les apps (`reglages` et `ouvrirApps`) : une seconde demande de cette sorte est refusée par lui (`GFS_REFUSE`). Aucun délai : la personne garde la fenêtre autant qu'elle veut.
  const SETTINGS_SECTIONS = ['langue', 'theme'];
  const APP_ID_PATTERN = /^[A-Za-z0-9_~-]{1,64}$/;
  const gestures = new Map();   // le geste en cours : son nom et ses arguments -> sa promesse
  function gesture(name, args, read) {
    const key = name + ':' + JSON.stringify(args);
    if (!gestures.has(key)) {
      const promise = call(name, args).then(read);
      const settled = () => gestures.delete(key);
      promise.then(settled, settled);
      gestures.set(key, promise);
    }
    return gestures.get(key);
  }

  // `openSettings({ section })` : `langue` ou `theme`. La fenêtre « Langue » ou « Thème » de GFS s'ouvre par-dessus l'app, qui reste en place et reçoit le choix par ses événements habituels (`onLanguage`, `onAmbiance`) ; rend `true` à la fermeture de la fenêtre.
  function openSettings(request) {
    if (!hosted) return Promise.reject(hostAbsent());
    const section = isObject(request) ? request.section : undefined;
    if (!SETTINGS_SECTIONS.includes(section)) return failure('openSettings : { section: \'langue\' | \'theme\' } est attendu', 'GFS_REFUSE');
    return gesture('reglages', { section }, raw => isObject(raw) && raw.ferme === true);
  }

  // `openApp(id)` : l'app `id` du catalogue de GFS (`calendrier`) s'ouvre dans ce document, sans fichier ; CETTE app s'enregistre d'abord (`onClose`) puis part : la promesse ne se règle donc pas quand l'autre app prend sa place. Rend `false` quand la personne a annulé la question
  // de cette app (rien ne bouge) ; rejette `GFS_ANNULE` (l'app n'est pas installée et la personne ne l'a pas voulue : cette fenêtre reste en place), `GFS_INTROUVABLE` (GFS ne la connaît pas), `GFS_ACCES` (l'accès complet est requis).
  function openApp(id) {
    if (!hosted) return Promise.reject(hostAbsent());
    if (typeof id !== 'string' || !APP_ID_PATTERN.test(id)) return failure('openApp : l\'identifiant d\'une app est attendu', 'GFS_REFUSE');
    return gesture('ouvrirApp', { app: id }, raw => isObject(raw) && raw.ouvert === true);
  }

  // `showFile({ app, id, type })` : l'explorateur de GFS s'ouvre sur le dossier du fichier, sa ligne choisie ; l'app reste en place derrière lui (« Retour à l'app »). `app`, `id` (pris comme texte) et `type` : la clé d'un fichier, comme celle que rend le choix d'un
  // lien. Rend `true` ; rejette `GFS_INTROUVABLE` (le fichier n'est plus dans la liste : GFS le dit lui-même à la personne), `GFS_ACCES` (l'accès complet est requis).
  function showFile(target) {
    if (!hosted) return Promise.reject(hostAbsent());
    const named = key => isObject(target) && typeof target[key] === 'string' && target[key] !== '';
    if (!named('app') || !named('type') || !isObject(target) || target.id == null || String(target.id).trim() === '') return failure('showFile : { app, id, type } est attendu', 'GFS_REFUSE');
    return gesture('montrer', { app: target.app, fichier: { id: String(target.id).trim(), type: target.type } }, raw => isObject(raw) && raw.montre === true);
  }

  // L'appel `origines` (consigne 137 de GFS, contrats 5.4 point 18 ; le kit l'enveloppe en `GfsLink.origins`) : d'où vient chacun des fichiers de l'app pour la personne, et ce que « Partager… » lui y donne. Sans argument. GFS rend
  // `{ partage, fichiers: [{ id, type, origine, droit, espace? }] }` : `partage` est vrai quand le partage de GFS couvre ces fichiers (sinon tout est `moi` et `ecriture` : Grist décide seul), `droit` vaut `admin`, `ecriture` ou `lecture`.
  // Une INDICATION, jamais une décision : Grist reste seul à refuser ; l'app dit pourquoi, n'empêche rien. Lue avec méfiance (seuls `id`, `type`, `origine` et un `droit` du contrat sont gardés) ; null pour tout le reste, sans rien dire à
  // la personne : app seule, un délai de ORIGINS_TIMEOUT_MS, un refus, `GFS_INCONNU` d'un GFS d'avant, `{ partage: false, fichiers: null, raison }` (GFS ne peut pas le dire). Rien n'est gardé : un partage donné ou retiré joue à la
  // relecture (GFS ne garde rien en mémoire non plus) ; les demandes qui arrivent pendant l'attente reçoivent la même promesse. Ne rejette jamais.
  const ORIGINS_TIMEOUT_MS = 4000;
  const RIGHTS = ['admin', 'ecriture', 'lecture'];
  function normalizeOrigins(raw) {
    if (!isObject(raw) || !Array.isArray(raw.fichiers)) return null;
    const files = [];
    raw.fichiers.forEach((one) => {
      if (!isObject(one)) return;
      const id = typeof one.id === 'number' ? (Number.isFinite(one.id) ? String(one.id) : '') : asText(one.id).trim();
      if (id === '') return;
      files.push({ id, type: asText(one.type).trim(), origine: asText(one.origine).trim(), droit: RIGHTS.includes(one.droit) ? one.droit : '' });
    });
    return { partage: raw.partage === true, fichiers: files };
  }
  let originsRequest = null;
  function origins() {
    if (!hosted) return Promise.resolve(null);
    if (!originsRequest) {
      originsRequest = call('origines', undefined, ORIGINS_TIMEOUT_MS).then(normalizeOrigins, () => null);
      const settled = () => { originsRequest = null; };
      originsRequest.then(settled, settled);
    }
    return originsRequest;
  }

  // Ce que la personne peut sur le fichier `id` (le numéro de ligne du modèle, en nombre ou en texte) : `admin`, `ecriture` ou `lecture` ; null quand GFS ne le dit pas : app seule, `partage` faux (Grist décide seul), fichier absent de la liste,
  // réponse illisible. Une question à GFS à chaque appel : à ne poser que quand elle sert (js/versions-history.js, une liste de versions vide).
  async function fileRight(id) {
    const answer = await origins();
    if (!answer || !answer.partage) return null;
    const mine = answer.fichiers.find(one => one.id === String(id));
    return mine && mine.droit ? mine.droit : null;
  }

  if (hosted) {
    window.addEventListener('message', onMessage);
    window.addEventListener('focus', markShown);
    // `ready` attend aussi le lecteur du kit (1,5 seconde au plus) quand le contexte porte une ambiance : elle est lue avant que l'app ne s'affiche. Sans ambiance, rien à attendre.
    const readerIfNeeded = () => (ambianceRaw !== null && readAmbiance === null ? Promise.race([ambianceReader, new Promise(resolve => setTimeout(resolve, AMBIANCE_WAIT_MS))]) : undefined);
    call('contexte', undefined, CONTEXT_TIMEOUT_MS).then(apply, e => console.warn('[GfsLink] contexte indisponible', e)).then(readerIfNeeded).then(settleReady);
  } else settleReady();

  return { hosted, ready, isAnswering, extensions: getExtensions, library, native, secours: spare, widgetAddress, opening: getOpening, language: getLanguage, settingsSaved: getSettingsSaved, hasStorage, storageGet, storageSet, bar: getBar, hideBar, opensInNewTab, ambiance: getAmbiance, correcteurs: getCorrecteurs, identity: getIdentity, role: getRole, section: getSection, players: getPlayers, player, tell, onChange, onLanguage, onSettings, onBar, onAmbiance, onCorrecteurs, onPlayerEvent, onOpen, onEarlyQuiet, behind: isBehind, onShown, onClose, onFabriquer, fabricating: isFabricating, install, choosePerson, deposit, attach, openSettings, openApp, showFile, origins, fileRight };
})();
