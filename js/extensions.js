// Les extensions du widget : les fonctions lourdes dont le code vit à part, dans extensions/<identifiant>/, et que Grist Factory Suite (GFS) active ou non (guide des apps de GFS, règle 10).
// Le widget seul n'en a aucune : ses fonctions de base marchent sans, et celles d'une extension y sont GRISÉES - jamais cachées, jamais perdues (un modèle qui les porte s'ouvre et se
// réenregistre à l'identique) -, avec la raison au survol et, au clic, une fenêtre qui dit qu'il faut passer par GFS. Hébergé par GFS, le widget apprend du contexte quelles extensions sont
// actives (js/gfs-link.js) : le code d'une extension ne se charge qu'au premier usage, et seulement si elle est active, comme les moteurs d'export (js/export-engines.js).
// Ce registre nomme les fichiers de chaque extension à la place de balises de index.html : le widget seul n'en demande aucun, et l'outil d'audit de GFS ne les compte pas dans sa surface.
// Les bibliothèques d'une extension (ECharts pour le graphique, le fichier « edition-live » de l'écriture en direct) ne sont ni ici, ni dans la liste ni l'import map du widget : GFS les porte et en
// donne la source (`library`) ; l'extension dit seulement laquelle et en quelle version elle exige. Seule la politique de sécurité du contenu d'index.html garde l'adresse exacte de leur mode CDN (GFS ne
// peut rien imposer à un sous-cadre). Une bibliothèque de forme « module » (le fichier assemblé de l'écriture en direct, contrats de GFS 2.6 point 8) se charge par `loadModuleLibrary`.
const Extensions = (function () {
  // Une entrée par extension, dont l'identifiant est celui de GFS (`contexte.extensions`). `version` est la version de cache (?v=) de TOUS les fichiers du dossier : elle monte avec eux.
  const REGISTRY = {
    graphique: {
      nameKey: 'extension.graphique.name',
      version: '0.20',
      scripts: ['chart-source.js', 'chart-section.js', 'chart-host.js', 'chart-office.js', 'chart-module.js', 'chart-block.js', 'chart-make-ui.js'],
      styles: ['chart-block.css', 'chart-make.css'],
    },
    // L'écriture en direct du texte d'un modèle (extensions/edition/). Ses fichiers ne dépendent pas de leur ordre d'arrivée : aucun n'appelle un autre avant que l'extension soit chargée.
    // `libraries` : le fichier de GFS qu'elle exige, chargé avec elle (`id` et `forme` de la bibliothèque) ; il fait partie du chargement : s'il est refusé, l'extension ne se charge pas.
    edition: {
      nameKey: 'extension.edition.name',
      version: '0.7',
      scripts: ['live-sync.js', 'live-channel.js', 'live-page.js', 'live-editor.js', 'live-control.js'],
      styles: ['live.css'],
      libraries: [{ id: 'edition-live', forme: 'module' }],
    },
    // Les présentations (entrée unique js/slides-entry.js) : un modèle de type « presentation », du même éditeur que les documents, sans bibliothèque. Son code est ce qui est propre aux
    // diapositives : la bande des miniatures à gauche du document (extensions/diapositives/slide-strip.js), la vue d'ensemble en plein cadre (slide-overview.js), le volet « Importer » à droite (slide-import.js, avec la copie en texte qui suit sa diapositive, socle js/slide-copies.js ; page-slides.js : une page de document en diapositives, qui la suit quand le lien est gardé, socle js/page-copies.js), ce que la personne voit
    // des diapositives liées (slide-links-ui.js : la fenêtre « Demander », les lignes du lien ; le lien lui-même est dans le socle, js/slide-links.js), la fenêtre « Transition… » et les effets (slide-transitions-ui.js, slide-transitions.js ; la
    // transition elle-même est un repère du socle, js/slide-props.js), la fenêtre « Fond… » (slide-background-ui.js ; le fond aussi est dans ce repère), la fenêtre « Thème… » et ses thèmes prêts (slide-theme-ui.js, slide-themes.js, et sa fenêtre « Décor… » slide-decor-ui.js ; le thème lui-même, sa clé de la page et ce qu'il fait à l'écran et dans les exports sont du socle, js/slide-theme.js), la fenêtre « Notes… » (slide-notes-ui.js ; les notes de l'intervenant aussi) et « Présenter », le diaporama (slide-show.js : le bouton et le départ ; slide-player.js : la lecture, la même au panneau et dans la fenêtre à part ; slide-window.js : l'envoi vers cette fenêtre, dont la page present.html et son script slide-present.js se chargent d'elles-mêmes, jamais ici ; slide-speaker.js : la vue intervenant, la console du panneau pendant que le diaporama se joue dans sa fenêtre), chargés quand une présentation est à l'écran. Ses fichiers ne dépendent pas de leur ordre d'arrivée : chacun n'appelle l'autre qu'une fois l'extension
    // chargée.
    diapositives: {
      nameKey: 'extension.diapositives.name',
      version: '0.97',
      scripts: ['slide-strip.js', 'slide-overview.js', 'page-slides.js', 'slide-raster.js', 'slide-import.js', 'slide-links-ui.js', 'slide-transitions.js', 'slide-transitions-ui.js', 'slide-background-ui.js', 'slide-themes.js', 'slide-theme-ui.js', 'slide-decor-ui.js', 'slide-notes-ui.js', 'frame-anim-ui.js', 'slide-player.js', 'slide-window.js', 'slide-speaker.js', 'slide-show.js'],
      styles: ['slide-strip.css', 'slide-overview.css', 'slide-import.css', 'slide-transitions.css', 'slide-background.css', 'slide-theme-ui.css', 'slide-decor-ui.css', 'slide-notes.css', 'frame-anim.css', 'slide-show.css', 'slide-speaker.css'],
      // La fenêtre à part du diaporama : une page et son script, que le navigateur charge seul quand l'app ouvre la fenêtre (slide-window.js) ; le widget ne les charge jamais.
      standalone: ['present.html', 'slide-present.js'],
    },
    // La lecture d'un PDF dans le mode Lecture (extensions/lecture-pdf/, consigne GFS 040) : le moteur (pdf-engine.js, qui ouvre le PDF que GFS donne avec pdf.js), l'ancre d'un commentaire (pdf-anchor.js, consigne GFS 045 : où est le passage commenté, et le retrouver quand le PDF a changé), l'écran des pages (pdf-view.js et sa feuille de style) et les fils de commentaires (pdf-comments.js),
    // posés par js/pdf-reading.js. La bibliothèque « pdfjs » - pdf.js et son moteur, en UN fichier de forme « module » - vient de GFS seul, sans mode CDN : rien n'est à ajouter à la CSP ni à la liste du widget.
    'lecture-pdf': {
      nameKey: 'extension.lecturePdf.name',
      version: '0.8',
      scripts: ['pdf-engine.js', 'pdf-anchor.js', 'pdf-view.js', 'pdf-comments.js'],
      styles: ['pdf-view.css'],
      libraries: [{ id: 'pdfjs', forme: 'module' }],
    },
    // Les polices du PDF (extensions/polices/, demande du 11/11) : la police Marianne - celle de l'État, dont l'usage est réservé à l'administration, n'est PAS dans le dépôt - et les polices LIBRES de
    // js/free-fonts.js (Open Sans, Lato, Inter...) ; leurs fichiers sont lus de jsDelivr, vérifiés contre leur empreinte, quand la personne les inclut dans la fenêtre « Polices du document »
    // (js/pdf-font-plan.js). Sans GFS la fenêtre le dit et ces polices sont remplacées par la plus proche (Roboto...). woff.js : ce que les deux se partagent (lire, vérifier, rendre en TrueType).
    polices: {
      nameKey: 'extension.polices.name',
      version: '0.2',
      scripts: ['woff.js', 'marianne.js', 'libres.js'],
      styles: [],
    },
    // Les champs à remplir dans la Lecture (extensions/champs-a-remplir/, demande du 01/12) : une bulle devient un champ que la personne remplit DEPUIS le document, et la valeur s'écrit dans la cellule de
    // la ligne affichée. fill-field.js : le champ dans la Lecture, l'écriture d'une cellule, la bande « 5 sur 8 » ; fill-window.js : la fenêtre « Champ à remplir » de la bulle ; fill.css : leurs styles.
    // Posés par js/fill-entry.js, qui garde la forme (l'attribut `fill` de la bulle) : sans l'extension rien ne s'offre - on ne peut même pas créer un champ - et la Lecture écrit la valeur comme avant.
    'champs-a-remplir': {
      nameKey: 'extension.fill.name',
      version: '0.1',
      scripts: ['fill-field.js', 'fill-window.js'],
      styles: ['fill.css'],
    },
    // Le mode « Identité de l'État » (DSFR, étude du 13/11) : couleurs, styles, modèles et contrôle qui reprennent l'identité visuelle de l'État, réservés à l'administration. Au premier lot l'extension n'est que
    // le premier verrou du mode (js/state-mode.js : sans GFS, ou sans qu'elle soit active, tout est grisé) : elle n'a pas de code à charger. Le bloc-marque et les modèles (extensions/etat/) viendront avec elle.
    etat: {
      nameKey: 'extension.etat.name',
      version: '0.1',
      scripts: [],
      styles: [],
    },
  };

  const loaded = new Set();
  const loading = new Map();   // extension -> sa promesse de chargement, jusqu'à son échec
  const files = new Map();     // adresse d'un fichier -> sa promesse, jusqu'à son échec : un fichier déjà arrivé ne se recharge pas à la reprise d'un échec
  const failures = new Map();  // extension -> l'erreur de son dernier chargement raté, jusqu'à ce qu'un chargement réussisse
  const moduleLibraries = new Map();   // adresse + empreinte d'une bibliothèque de forme « module » -> sa promesse ({ version, modules }), jusqu'à son échec
  const moduleAttempts = new Map();    // adresse -> le nombre de chargements commencés, quelle que soit l'empreinte (une reprise change l'adresse d'une question, voir loadModuleLibrary)

  const isKnown = id => Object.prototype.hasOwnProperty.call(REGISTRY, id);
  // L'extension est active quand GFS l'a dit : seule, aucune ne l'est.
  const isActive = id => isKnown(id) && GfsLink.extensions().indexOf(id) !== -1;
  const isLoaded = id => loaded.has(id);
  // Son nom, dans la langue de l'interface.
  const nameOf = id => (isKnown(id) ? I18n.t(REGISTRY[id].nameKey) : String(id));
  // La source { src, integrite } que GFS donne de la bibliothèque `id`, ou null.
  const library = id => GfsLink.library(id);
  // La copie de GFS que le chargeur essaie quand le CDN de la bibliothèque `id` échoue ou tarde (consigne 108 de GFS) : { version, src, integrite, forme }, ou null (l'app seule, un GFS d'avant, une bibliothèque que GFS sert déjà
  // par sa copie : pdfjs, qui n'a pas de CDN). Sans version : GFS ne donne que celle de l'entrée.
  const rescue = id => GfsLink.secours(id);
  // L'adresse du widget dans Grist (sans requête) que GFS donne dans son contexte, ou '' : seul, ou si GFS ne la donne pas.
  const widgetAddress = () => GfsLink.widgetAddress();
  const onChange = fn => GfsLink.onChange(fn);

  function loadStyle(href) {
    return new Promise((resolve, reject) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      link.onload = () => resolve();
      link.onerror = () => { link.remove(); reject(new Error('Échec de chargement de la feuille de style : ' + href)); };
      document.head.appendChild(link);
    });
  }
  const loadScript = src => ExportCommon.loadScriptOnce({ src });

  function loadFile(url, loader) {
    if (!files.has(url)) {
      const promise = loader(url);
      files.set(url, promise);
      promise.catch(() => files.delete(url));
    }
    return files.get(url);
  }

  // Charge la bibliothèque de forme « module » que GFS donne sous `id` (le fichier assemblé d'une extension, contrats de GFS 2.6 points 8 et 9, 5.2 point 4) : par <script type="module" src integrity
  // crossorigin="anonymous">, jamais par import() qui n'accepte aucune empreinte ; une fois chargé, le fichier a posé globalThis.GfsPaquets[id] = { version, modules }. Résolu avec cet objet. Rejeté,
  // avec la raison, quand GFS ne la donne pas, qu'elle n'est pas de forme module, qu'il manque son empreinte, que le fichier est refusé (empreinte fausse, origine non permise, réseau coupé, politique de
  // sécurité du contenu) ou qu'il ne pose rien. Les bibliothèques d'un module partagent la fenêtre : charger deux fois la même adresse n'exécute le fichier qu'une fois.
  function loadModuleLibrary(id) {
    const source = library(id);
    if (!source) return Promise.reject(new Error(WhiteLabel.fill('Bibliothèque absente : {nom.gfs} ne donne pas « ', 'fr') + id + ' »'));
    if (source.forme !== 'module') return Promise.reject(new Error('Bibliothèque « ' + id + ' » : ' + WhiteLabel.fill('{nom.gfs} la donne en forme « ', 'fr') + source.forme + ' », pas en forme « module »'));
    if (!/^sha(?:256|384|512)-[A-Za-z0-9+/]+={0,2}$/.test(String(source.integrite || ''))) return Promise.reject(new Error('Bibliothèque « ' + id + ' » : empreinte absente ou illisible'));
    const refusal = ExportCommon.scriptRefusal({ src: source.src, integrity: source.integrite });
    if (refusal) return Promise.reject(new Error('Bibliothèque « ' + id + ' » refusée (' + refusal + ')'));
    const key = source.src + ' ' + source.integrite;
    if (!moduleLibraries.has(key)) {
      // Un fichier de forme « module » dont le chargement a raté (réseau coupé un instant, empreinte fausse que GFS corrige ensuite) reste « raté » pour cette adresse tant que la page vit : le navigateur
      // garde l'échec, sans regarder l'empreinte. La reprise (le clic suivant) change donc l'adresse d'une question (?r=<n>), que GFS, qui sert un fichier, ignore ; la première tentative garde l'adresse exacte de GFS.
      const attempt = moduleAttempts.get(source.src) || 0;
      moduleAttempts.set(source.src, attempt + 1);
      const retried = src => { if (!attempt) return src; const url = new URL(src, document.baseURI); url.searchParams.set('r', String(attempt)); return url.href; };
      const address = retried(source.src);
      // Le secours (consigne 108) : la copie de GFS, essayée après le CDN s'il échoue ou tarde ; elle change d'adresse à la reprise comme lui (le navigateur garde aussi l'échec de la sienne).
      const spare = rescue(id);
      // Le chargeur de script est celui de tout le widget (ExportCommon.loadScriptOnce) : une balise <script type="module" src integrity crossorigin="anonymous">.
      const promise = ExportCommon.loadScriptOnce({ src: address, integrity: source.integrite, type: 'module' }, spare ? Object.assign({}, spare, { src: retried(spare.src) }) : null).then(
        () => {
          const given = moduleGiven(id);
          if (given) return given;
          throw new Error('Bibliothèque « ' + id + ' » chargée mais elle ne pose rien sous GfsPaquets');
        },
        () => { throw new Error('Bibliothèque « ' + id + ' » : le fichier n\'a pas pu être chargé (empreinte, réseau ou politique de sécurité)'); },
      );
      moduleLibraries.set(key, promise);
      promise.catch(() => moduleLibraries.delete(key));
    }
    return moduleLibraries.get(key);
  }
  // Ce que le fichier assemblé `id` a posé ({ version, modules }), ou null tant qu'il n'a rien posé de lisible.
  function moduleGiven(id) {
    const packages = globalThis.GfsPaquets;
    const given = packages && Object.prototype.hasOwnProperty.call(packages, id) ? packages[id] : null;
    return given && given.modules && typeof given.modules === 'object' ? given : null;
  }
  // Les espaces de noms d'une bibliothèque de forme « module » déjà chargée (`modules['yjs']`...), ou null.
  function moduleNamespaces(id) {
    const given = moduleGiven(id);
    return given ? given.modules : null;
  }

  // Charge le code de l'extension `id` ; résolu quand tous ses fichiers sont là. Rejeté si elle est inconnue, inactive ou qu'un fichier ne charge pas (réessayé à l'appel suivant).
  function ensure(id) {
    if (!isKnown(id)) return Promise.reject(new Error('Extension inconnue : ' + id));
    if (!isActive(id)) return Promise.reject(new Error('Extension inactive : ' + id));
    if (loaded.has(id)) return Promise.resolve();
    if (!loading.has(id)) {
      const entry = REGISTRY[id];
      const base = 'extensions/' + id + '/';
      const query = '?v=' + entry.version;
      const promise = Promise.all([
        ...entry.scripts.map(file => loadFile(base + file + query, loadScript)),
        ...entry.styles.map(file => loadFile(base + file + query, loadStyle)),
        ...(entry.libraries || []).map(lib => loadModuleLibrary(lib.id)),
      ]).then(() => { loaded.add(id); loading.delete(id); failures.delete(id); });
      loading.set(id, promise);
      promise.catch((e) => { loading.delete(id); failures.set(id, e); });
    }
    return loading.get(id);
  }
  // Pourquoi le dernier chargement de l'extension `id` a raté (le message de l'erreur), ou '' quand il n'a pas raté ou que l'extension s'est chargée depuis.
  const failureOf = id => (failures.has(id) ? String(failures.get(id).message || failures.get(id)) : '');

  // Toutes les extensions actives : pour ce qui appelle leur code sans passer par un usage (les bancs d'essai, comme ExportEngines.loadAll).
  function loadAll() { return Promise.all(Object.keys(REGISTRY).filter(isActive).map(ensure)).then(() => undefined); }

  // Le clic sur une fonction grisée de l'extension `id`. Hébergé par GFS (et GFS répond), il ouvre la fenêtre d'installation de GFS ; seul, ou si GFS ne répond pas (l'appel `installer` n'a pas
  // de délai : il attend la personne), une fenêtre simple dit qu'il faut passer par GFS pour s'en servir. `featureKey` : la clé du nom de la fonction. Résolu quand la fenêtre est fermée.
  async function explain(id, featureKey) {
    if (GfsLink.hosted && GfsLink.isAnswering()) {
      try { await GfsLink.install(id); return; } catch (e) { console.warn('[Extensions] installation indisponible', e); }
    }
    await Dialogs.notice({
      title: I18n.t('extension.off.title'),
      message: I18n.t('extension.off.message', { feature: I18n.t(featureKey), extension: nameOf(id) }),
      closeLabel: I18n.t('common.close'),
    });
  }

  // Le code de l'extension n'a pas pu être chargé (réseau coupé) : la fenêtre le dit, la fonction se réessaie au clic suivant.
  function tellLoadFailed(id) {
    return Dialogs.notice({
      title: I18n.t('extension.failed.title'),
      message: I18n.t('extension.failed.message', { extension: nameOf(id) }),
      closeLabel: I18n.t('common.close'),
    });
  }

  return { isKnown, isActive, isLoaded, nameOf, library, rescue, widgetAddress, onChange, ensure, failureOf, loadModuleLibrary, moduleNamespaces, loadAll, explain, tellLoadFailed };
})();
