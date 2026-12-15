// Publipostage Grist : enveloppe de l'API Grist (ligne courante et options du widget, schéma du document, lecture des tables, règles de liaison,
// identité de la personne, pièces jointes).

const GristAPI = (function () {
  // Tables internes du widget (modèles, règles de liaison, sonde de l'utilisateur, préférences de l'arbre de modèles, fils de commentaires,
  // abréviations, formats de page, versions des modèles, salon de l'écriture en direct) : jamais des tables « métier » de la personne, donc exclues de _tables, de getAllVariables et
  // de tout sélecteur de table, sinon elles s'afficheraient dans l'autocomplétion # et les sélecteurs de liaison. Le vrai listTables() les rend avec
  // les autres (grist-core, WidgetFrame.ts : _grist_Tables sans filtre) ; une nouvelle table interne s'ajoute donc ici, car dev-tests/grist-stub.js ne
  // liste jamais ses tables internes et ne révélerait pas l'oubli.
  const INTERNAL_TABLES = [
    'Publipostage_Templates', 'Publipostage_TableLinks', 'Publipostage_UserProbe', 'Publipostage_TemplatePreferences', 'Publipostage_Comments',
    'Publipostage_Abbreviations', 'Publipostage_PageFormats', 'Publipostage_Versions', 'Publipostage_Direct',
  ];
  const LINKS_TABLE_NAME = 'Publipostage_TableLinks';
  // Table interne de getCurrentUserEmail() et getCurrentUserName() (chips « Email de l'utilisateur » et « Nom de l'utilisateur ») : des colonnes à
  // formule déclenchée (`user.Email`, `user.Name`) capturent qui a réellement déclenché le calcul ; la ligne est supprimée après chaque lecture.
  const USER_PROBE_TABLE_NAME = 'Publipostage_UserProbe';
  let _tables = [];
  let _columnsByTable = {};
  // { tableId: [colId…] } - ce que les MÉTADONNÉES disaient des colonnes de chaque table à la dernière passe de schéma (metaColumnsOf) : le repère qui fait reconnaître une colonne
  // AJOUTÉE (ou retirée) depuis, sans prendre pour une nouvelle celle qu'une règle d'accès cache aux listes exactes (refreshColumnMeta).
  let _metaColumns = {};
  let _columnTypesByTable = {};
  let _columnChoicesByTable = {};
  // { tableId: { colId: colonne d'affichage } } - pour une Référence, la colonne d'aide (« gristHelper_Display… ») que Grist calcule dans la même
  // table avec la valeur affichée, cf. getDisplayColumn.
  let _displayColByTable = {};
  // { tableId: { colId: libellé } } - le nom que Grist montre dans l'en-tête de la colonne, seulement quand il diffère de l'identifiant, cf. getColumnLabel.
  let _columnLabelsByTable = {};
  // { tableId: { colId: true } } - les colonnes à formule (isFormula vrai et formule non vide), que Grist refuse d'écrire, cf. isFormulaColumn. Une colonne « vide »
  // (isFormula vrai, formule vide : celle que l'on vient d'ajouter dans Grist) n'en est pas une : la première écriture en fait une colonne de données.
  let _formulaColumnsByTable = {};
  // { tableId: { colId: true } } - les colonnes « vides » (isFormula vrai, formule vide), cf. isEmptyColumn : le jeu de métadonnées doit porter les DEUX champs, sinon on ne sait pas.
  let _emptyColumnsByTable = {};
  // { tableId: { colId: réglages d'affichage } } - pour une colonne Numérique, Entier, Date ou Date et heure, ce que son widgetOptions dit de l'écriture de ses valeurs
  // (formatOptionsOf) : {} quand elle n'a rien de réglé, absente quand ses réglages sont illisibles. Cf. getColumnFormatOptions.
  let _columnFormatsByTable = {};
  // { tableId: { colId: [{ helper, style }] } } - la mise en forme conditionnelle d'une colonne dans Grist (panneau « Mise en forme conditionnelle »), dans l'ordre : `helper` est la
  // colonne d'aide (« gristHelper_ConditionalRule… ») dont chaque ligne de fetchTable porte le verdict de la règle (vrai ou faux), `style` ce qu'elle pose { color, fill, bold,
  // italic, underline, strike }. Seulement les colonnes qui ont au moins une règle ; cf. getColumnConditionalRules, conditionalRulesOf.
  let _conditionalRulesByTable = {};
  // Les réglages du document (langue, devise : _grist_DocInfo.documentSettings), null tant qu'ils ne sont pas lus ou quand ils sont illisibles, cf. getDocumentSettings.
  let _documentSettings = null;
  // { tableId: { colId: { table, column } } } - pour une colonne Référence / liste de références, la colonne de la table liée que Grist affiche à la
  // place de l'id (visibleCol, « Colonne à afficher » du panneau de droite), cf. getReferenceColumn. Seules celles dont le type se lit comme du texte
  // ou un nombre.
  let _referenceColumnByTable = {};
  // Lignes lues par fetchTable (fetchTableRows, fetchRowById) : forme brute (une Référence = id de ligne), contrairement à la ligne que livre
  // grist.onRecord (valeur affichée) ; cf. isRawRow.
  const _rawRows = new WeakSet();
  // Liste brute de listTables(), tables internes comprises, gardée pour ne pas la redemander à chaque ensureXxxTableExists() : `_tables` exclut les
  // tables internes, il ne sert pas ici. Complétée à la main après un AddTable réussi (addTableIfMissing), pour ne jamais répondre « table absente »
  // à propos d'une table que la session vient de créer.
  let _rawTables = null;
  // listTables en cours : partagé par refreshSchema et listAllTablesCached (deux demandes qui se chevauchent n'en font qu'une).
  let _rawTablesLoading = null;
  function loadRawTables() {
    if (!_rawTablesLoading) {
      _rawTablesLoading = SchemaColumns.docApi.listTables().then(list => { _rawTables = list || []; return _rawTables; });
      const done = () => { _rawTablesLoading = null; };
      _rawTablesLoading.then(done, done);
    }
    return _rawTablesLoading;
  }
  async function listAllTablesCached() {
    return _rawTables || loadRawTables();
  }
  // Accord de la personne pour créer les tables internes (choix du 05/10 : demander une fois, puis à chaque action si elle refuse). js/table-consent.js branche la question (`ask`) et le compteur de
  // gestes (`gesture`) ; sans eux (un module essayé seul), rien n'est demandé.
  //  - Un document qui porte déjà une table du widget a déjà donné son accord (la personne a dit oui, ou le widget y est installé d'avant cette question) :
  //    aucune question, pour les sept tables comme pour celles qu'une fonction rare crée plus tard (commentaires, abréviations, formats de page).
  //  - Sinon la première création pose la question ; celles qui arrivent pendant qu'elle est ouverte (au premier lancement, quatre tables partent
  //    ensemble) attendent la même réponse. « Oui » vaut pour la session.
  //  - « Non » n'est jamais gardé : une création demandée après un geste de la personne (clic, touche) repose la question ; sans geste depuis le refus,
  //    elle est refusée sans bruit (ce que le même geste demande ensuite, la lecture du démarrage, l'enregistrement automatique).
  //  - Un import en coulisse de GFS (consigne 111 : un fichier déposé dans l'explorateur, l'app cachée derrière lui) ne pose pas SA question - personne ne la verrait : GFS pose la sienne (« Créer des tables pour importer ce fichier ? »,
  //    contrats 5.4, point 1) devant le premier lot qui crée une table, et refuse ce lot par `GFS_ANNULE` quand la personne dit non. Le temps de cet import (`delegateTableConsent`) l'accord est donc donné d'avance, SANS rien garder (ni
  //    « oui » pour la session, ni refus) : la création part, GFS décide, et son refus se lit comme celui de la personne (`tablesDeclinedError`). Une question de l'app déjà ouverte à ce moment-là - le démarrage d'un document sans
  //    table l'a posée - est retirée.
  let _consentHooks = null;
  let _consentGranted = false;
  let _consentAsking = null;
  let _declinedAtGesture = null;
  const _delegations = new Set();   // les imports en coulisse en cours (leur jeton) : tant qu'il y en a un, GFS pose la question
  function setTableConsent(hooks) { _consentHooks = hooks; }
  // Le refus : une erreur à part, que les gestes de la personne (Enregistrer, règle de liaison...) reconnaissent pour s'arrêter sans message d'échec ni
  // journal d'erreur.
  function tablesDeclinedError() {
    const error = new Error('Création des tables du widget refusée par la personne.');
    error.tablesDeclined = true;
    return error;
  }
  function isTablesDeclined(error) { return !!error && error.tablesDeclined === true; }
  // Grist refuse l'écriture à cause d'une règle d'accès (« Blocked by row update access rules », « Only owners can... ») : la personne lit ce qu'elle ne peut pas modifier, par exemple un fichier que GFS lui partage en lecture
  // (consigne 060 de GFS ; contrats 11.6, points 2 et 3). Ce n'est pas une panne (réseau coupé, Grist qui ne répond pas) : la même écriture serait refusée de nouveau, l'appelant la dit et ne la redemande pas.
  function isAccessRefusal(error) {
    return !!error && /\bBlocked by\b|\bOnly owners\b/i.test(String(error.message || error));
  }
  // Le dernier refus d'une règle d'accès, gardé pour le constat d'une icône grisée (js/lock-diagnostic.js, « Dernier refus de Grist ») : sa phrase et son genre, rien de personnel. `noteRefusal` est appelée par le chemin des écritures
  // (SchemaColumns.docApi.applyUserActions) et par les écritures directes ; elle rend si c'était un refus.
  let _lastRefusal = null;
  function lastRefusal() { return _lastRefusal; }
  function noteRefusal(error) {
    const refused = isAccessRefusal(error);
    if (refused) _lastRefusal = { phrase: refusalPhrase(error), kind: refusalKind(error), at: Date.now() };
    return refused;
  }
  // La phrase de la règle que Grist cite, sans rien d'autre (jamais un nom de table, de colonne ou de document) : « Blocked by full structure access rules », « Blocked by row update access rules », « Only owners can ... ».
  function refusalPhrase(error) {
    const text = String((error && error.message) || error || '');
    const rule = text.match(/Blocked by (?:[A-Za-z ]{1,60}? )?access rules?/i);
    if (rule) return rule[0];
    const owners = text.match(/Only owners [A-Za-z ]{1,60}/i);
    if (owners) return owners[0].trim();
    return /\bBlocked by\b/i.test(text) ? 'Blocked by' : '';
  }
  // Ce que le refus interdit : 'structure' (créer ou modifier une table, une colonne, une vue : « full structure », « table structure »), 'read' (lire), 'owners' (réservé aux propriétaires), 'write' (écrire des lignes : « row update »,
  // « table update »…), '' (pas un refus de règle d'accès).
  function refusalKind(error) {
    const phrase = refusalPhrase(error);
    if (!phrase) return '';
    if (/^Only owners/i.test(phrase)) return 'owners';
    if (/structure|schema/i.test(phrase)) return 'structure';
    if (/\bread\b/i.test(phrase)) return 'read';
    return 'write';
  }
  // Un document que Grist ouvre en lecture seule pour cette personne (compte Lecteur du document, ou instantané de son historique) : Grist ajoute
  // `readonly=true` à l'adresse du cadre du widget (WidgetFrame.ts, `gristDoc.isReadonly`, faux pour qui peut modifier le document). Il l'ajoute après les
  // paramètres de l'adresse du widget : la dernière valeur est la sienne. Absent (Grist plus ancien) ou autre que `true` : personne n'est tenu pour
  // lecteur, comme avant. `search` : la partie de l'adresse après le « ? » (`location.search`).
  function isReadOnlyAddress(search) {
    let values = [];
    try { values = new URLSearchParams(search || '').getAll('readonly'); } catch (e) { return false; }
    return values.length > 0 && values[values.length - 1] === 'true';
  }
  function isDocumentReadOnly() {
    return isReadOnlyAddress(typeof location === 'undefined' ? '' : location.search);
  }
  // Vrai : la personne accepte ; faux : elle refuse ; null : la question a été retirée (delegateTableConsent) - ni accord ni refus, rien n'est gardé.
  async function askToCreateTables(hooks) {
    let answer = false;
    try { answer = await hooks.ask(); }
    catch (e) { console.error('[GristAPI] la question de création des tables a échoué', e); }
    if (answer === null) return null;
    const granted = answer === true;
    if (granted) _consentGranted = true;
    else _declinedAtGesture = hooks.gesture();
    return granted;
  }
  // { granted, asked } : `asked` quand la création a attendu la réponse de la personne (le document a pu changer pendant ce temps).
  async function tableCreationConsent(tables) {
    // Un compte Lecteur ne crée rien : la question serait posée pour rien, et Grist refuserait la création.
    if (isDocumentReadOnly()) return { granted: false, asked: false };
    if (_consentGranted) return { granted: true, asked: false };
    if (tables.some(name => INTERNAL_TABLES.includes(name))) { _consentGranted = true; return { granted: true, asked: false }; }
    // Un import en coulisse de GFS : GFS pose la question, l'accord n'est ni demandé ni gardé ici.
    if (_delegations.size > 0) return { granted: true, asked: false };
    const hooks = _consentHooks;
    if (!hooks) return { granted: true, asked: false };
    if (!_consentAsking) {
      if (_declinedAtGesture !== null && hooks.gesture() === _declinedAtGesture) return { granted: false, asked: false };
      _consentAsking = askToCreateTables(hooks).finally(() => { _consentAsking = null; });
    }
    const verdict = await _consentAsking;
    // Question retirée pendant l'attente : l'import en coulisse qui l'a retirée passe par GFS, dont la fenêtre décide ; le document a pu changer, comme après une réponse.
    return { granted: verdict !== false, asked: true };
  }
  function rememberRawTable(name) {
    if (_rawTables && !_rawTables.includes(name)) _rawTables.push(name);
  }
  // Un import en coulisse de GFS (js/gfs-open.js, consigne 111) commence (`on` vrai) ou finit (`on` faux) : `token` le désigne (l'ouverture que GFS a envoyée). Tant qu'il y en a un, l'accord pour créer les tables est donné d'avance
  // et l'app ne pose pas sa propre question (voir plus haut) ; celle qui était déjà ouverte est retirée, et les créations qui l'attendaient partent - GFS demande à la personne devant le premier lot qui crée une table. Appeler avec le même
  // jeton deux fois est sans effet de plus.
  function delegateTableConsent(token, on) {
    if (!on) { _delegations.delete(token); return; }
    _delegations.add(token);
    if (_consentAsking && _consentHooks && typeof _consentHooks.withdraw === 'function') _consentHooks.withdraw();
  }
  // GFS a refusé le lot qui crée la table : la personne a dit non à la fenêtre qu'il lui a posée (`GFS_ANNULE`, contrats 5.4, point 1 ; le code arrive tel quel, consigne 030 de GFS). C'est le refus de créer les tables, au même titre que celui de
  // la question de l'app (`tablesDeclinedError`) : rien de plus à dire, rien à journaliser.
  function isHostDeclined(error) {
    return !!error && (error.code === 'GFS_ANNULE' || /\bGFS_ANNULE\b/.test(String(error.message || '')));
  }
  // Crée la table interne `name` (colonnes `columns`) quand `tables`, la liste que l'appelant vient de lire, ne la contient pas, et que la personne y
  // consent (tableCreationConsent : lève l'erreur de refus, cf. isTablesDeclined) ; vrai si elle vient d'être créée. Grist crée une page avec la table :
  // js/page-tree.js la range sous celle des modèles, sans qu'on l'attende, rien n'en dépend.
  async function addTableIfMissing(tables, name, columns) {
    if (tables.includes(name)) return false;
    const { granted, asked } = await tableCreationConsent(tables);
    if (!granted) throw tablesDeclinedError();
    // La question a pu durer : une autre fenêtre du même document a pu créer la table entre-temps, et la créer une seconde fois la doublerait (Grist
    // nommerait la seconde « …2 »).
    if (asked && (await SchemaColumns.docApi.listTables()).includes(name)) { rememberRawTable(name); return false; }
    try {
      await SchemaColumns.docApi.applyUserActions([['AddTable', name, columns]]);
    } catch (e) {
      if (isHostDeclined(e)) throw tablesDeclinedError();
      throw e;
    }
    rememberRawTable(name);
    if (typeof PageTree !== 'undefined') PageTree.afterTableCreated(name);
    return true;
  }
  // La table interne `name` d'un module du widget (modèles, commentaires, préférences, abréviations, formats de page), créée au premier besoin. La
  // liste des tables est relue à neuf : une autre fenêtre a pu créer la table depuis la dernière lecture, et la créer une seconde fois la doublerait.
  async function ensureTable(name, columns) {
    return addTableIfMissing(await SchemaColumns.docApi.listTables(), name, columns);
  }
  // File d'écritures d'un module : les tâches passent l'une après l'autre, et l'échec de l'une n'arrête pas les suivantes (il ne remonte qu'à son
  // appelant). `reset` repart d'une file vide.
  function createWriteQueue() {
    let tail = Promise.resolve();
    return {
      enqueue(job) {
        const run = tail.then(job);
        tail = run.catch(() => {});
        return run;
      },
      reset() { tail = Promise.resolve(); },
    };
  }
  // L'adresse de la personne connectée, lue une seule fois par module (`read` : la lecture à faire, GristAPI.getCurrentUserEmail passée en fonction
  // pour que le module la relise à chaque essai). Identification impossible (lecteur Grist, document sans formule déclenchée) : personne anonyme,
  // `null`, jamais bloquant - et pas de nouvel essai avant `reset()`. Sauf le refus de créer la table d'identification : `null` cette fois-ci, mais
  // pas gardé - la personne qui accepte plus tard doit être reconnue (sinon ses données iraient au repli anonyme, partagé).
  function createUserEmailCache(read) {
    let cached; // undefined = jamais tentée, null = tentée et échouée
    return {
      async get() {
        if (cached !== undefined) return cached;
        try {
          cached = await read();
        } catch (e) {
          if (isTablesDeclined(e)) return null;
          cached = null;
        }
        return cached;
      },
      reset() { cached = undefined; },
    };
  }
  // Une liste lue dans Grist (`read()`, qui rend la liste) et gardée en mémoire : `load()` rend la liste en mémoire, `load(true)` la relit ; une seule
  // lecture à la fois, que les appels simultanés partagent. `get()` rend la liste en mémoire (null tant que rien n'est lu), `reset()` oublie tout.
  function createMemoizedLoad(read) {
    let list = null;
    let loading = null;
    return {
      load(force) {
        if (!force && list) return Promise.resolve(list);
        if (loading) return loading;
        loading = read().then(found => { list = found; return list; }).finally(() => { loading = null; });
        return loading;
      },
      get() { return list; },
      reset() { list = null; loading = null; },
    };
  }
  // Lectures de tables partagées pendant un rendu. fetchTable est un aller-retour jusqu'au serveur de Grist, qui renvoie la table entière
  // (WidgetFrame.ts : docComm.fetchTable, dans grist-core). Une bulle d'une autre table en demandait plusieurs d'affilée (la ligne de la table liée,
  // celle de la page, les deux tables de métadonnées pour trouver la colonne Référence) : des centaines de lectures identiques pour un macro-modèle,
  // que la Lecture attendait une à une. Le temps d'un rendu (withReadPass), chaque table n'est lue qu'une fois et tous les appels, simultanés ou
  // suivants, partagent cette lecture. Le cache est jeté à la fin du rendu : une ligne modifiée dans Grist apparaît au rendu suivant, et un rendu qui
  // démarre repart d'un cache neuf, pour qu'une modification arrivée entre deux rendus ne lui échappe pas.
  let _readPass = null;
  let _readPassesOpen = 0;
  async function withReadPass(work) {
    _readPass = { tables: new Map(), rows: new Map() };
    _readPassesOpen++;
    try { return await work(); }
    finally { if (--_readPassesOpen === 0) _readPass = null; }
  }
  // Une lecture partagée entre des gestes qui se suivent hors de tout rendu : l'info-bulle de valeur d'une bulle (js/variable-tip.js) survolée l'une après l'autre relit les mêmes tables,
  // et chaque fetchTable renvoie la table entière. Sans rendu en cours, les appels de `maxAgeMs` au plus d'écart et pour la même ligne affichée de la page partagent une lecture ; une autre
  // ligne (ou une même ligne que Grist vient de renvoyer, une cellule modifiée) en repart d'une neuve, et elle est jetée au bout de ce délai (rien ne reste en mémoire). Un rendu en cours
  // (withReadPass) passe devant : on lit alors avec lui, jamais avec un cache plus ancien que le sien.
  let _sharedPass = null;
  async function withSharedReadPass(work, maxAgeMs) {
    if (_readPassesOpen === 0) {
      if (!_sharedPass || _sharedPass.record !== _currentRecord || Date.now() - _sharedPass.at > maxAgeMs) {
        const made = { at: Date.now(), record: _currentRecord, pass: { tables: new Map(), rows: new Map() } };
        _sharedPass = made;
        setTimeout(() => { if (_sharedPass === made) _sharedPass = null; }, maxAgeMs + 50);
      }
      _readPass = _sharedPass.pass;
    }
    _readPassesOpen++;
    try { return await work(); }
    finally { if (--_readPassesOpen === 0) _readPass = null; }
  }
  // Données colonnaires d'une table (le résultat de fetchTable, jamais modifié par les appelants). `fresh` : lecture directe, hors rendu - quand le
  // résultat dépend d'une écriture qui vient d'avoir lieu (getCurrentUserEmail).
  function readTable(tableId, fresh) {
    const pass = _readPass;
    if (!pass || fresh) return grist.docApi.fetchTable(tableId);
    if (!pass.tables.has(tableId)) {
      const read = Promise.resolve(grist.docApi.fetchTable(tableId));
      // Une lecture qui échoue n'est pas mémorisée : l'appel suivant la retente.
      read.catch(() => { if (pass.tables.get(tableId) === read) pass.tables.delete(tableId); });
      pass.tables.set(tableId, read);
    }
    return pass.tables.get(tableId);
  }
  // Les liens entre tables, un par couple « table de la page, table liée » (linkPairKey) ; `tableSource` vide : le lien commun à toutes les tables.
  let _linkRulesByPair = {};
  let _currentRecord = null;
  let _currentMappings = null;
  let _currentOptions = null;
  let _currentTableId = null;
  let _onRecordCallbacks = [];
  let _recordSubscriptionRegistered = false;
  // Vrai une fois que la souscription includeColumns:'normal' a réellement livré au moins un record (pas quand elle a seulement été enregistrée ou
  // demandée ; cf. init()). Les souscriptions 'shown' et 'normal' sont enregistrées ensemble au démarrage : ce drapeau sert à faire taire le repli
  // 'shown' dès que 'normal' a prouvé qu'elle fonctionne, pour ne jamais écraser une donnée enrichie par une donnée bridée.
  let _normalDataDelivered = false;
  let _limitedAccessWarned = false;
  let _tokenCache = null;
  // Abonnés aux options JSON du widget (js/access-rights.js) : grist.onOptions n'est enregistré qu'une fois, ici, et redistribué.
  let _optionsCallbacks = [];
  // Abonnés aux écritures d'options faites par le widget (js/save-reminder.js) : ils reçoivent { before, after }.
  let _optionWriteCallbacks = [];
  // Le lien « Sélectionner par » de ce widget, d'après settings.linking de grist.onOptions (js/reader-guide.js). 'unknown' tant que Grist ne le dit
  // pas.
  let _linkState = 'unknown';
  let _linkStateCallbacks = [];
  // Le niveau d'accès accordé à ce widget, d'après settings.accessLevel de grist.onOptions ('none', 'read table' ou 'full') : null tant que Grist ne
  // le dit pas. Sans accès, Grist ne lui envoie aucune ligne, même relié et avec une ligne cliquée (js/reader-guide.js : l'étape « accès complet » à
  // la place de « Aucune ligne sélectionnée »).
  let _accessLevel = null;
  let _accessLevelCallbacks = [];

  // Corps commun aux deux souscriptions onRecord (repli 'shown' et souscription enrichie 'normal') : écrit une fois pour que leur traitement
  // (notification des abonnés, detectTableId) ne se désynchronise pas.
  function handleIncomingRecord(record, mappings) {
    _currentRecord = record;
    _currentMappings = mappings || null;
    if (!record) {
      console.warn('[GristAPI] onRecord: aucune ligne sélectionnée (record=null).');
    }

    // Notifier immédiatement à chaque événement de sélection. La détection du tableId peut nécessiter des appels async et ne doit pas retarder le
    // rendu du mode lecture ni bloquer les événements suivants.
    const mappedTableId = mappings && mappings.tableId
      ? String(mappings.tableId).trim()
      : null;
    if (mappedTableId) _currentTableId = mappedTableId;
    for (const cb of _onRecordCallbacks) {
      try {
        Promise.resolve(cb(record, _currentTableId, mappings)).catch(function (e) {
          console.error('[GristAPI] erreur callback onRecord:', e);
        });
      } catch (e) {
        console.error('[GristAPI] erreur callback onRecord:', e);
      }
    }

    detectTableId(mappings, 'onRecord').then(function (tableId) {
      if (tableId) _currentTableId = tableId;
    }).catch(function (e) {
      console.warn('[GristAPI] onRecord: échec detectTableId —', e);
    });
  }

  // settings.linking = { asTarget, asSource } (WidgetFrame.ts de grist-core) : asTarget est le type du lien qui pilote ce widget
  // (« Cursor:Same-Table »...) ou null quand « Sélectionner par » est vide, et Grist le renvoie à chaque changement de ce réglage. Absent des
  // versions de Grist qui ne le disent pas : rien n'est alors affirmé.
  function linkStateOf(settings) {
    const linking = settings && settings.linking;
    if (!linking || typeof linking !== 'object') return 'unknown';
    if (linking.asTarget === null) return 'unlinked';
    return typeof linking.asTarget === 'string' && linking.asTarget ? 'linked' : 'unknown';
  }

  // Avertit une seule fois, depuis onOptions, que l'accès accordé n'est pas « full ». Purement informatif : la souscription 'normal' (cf. init())
  // reste enregistrée dans tous les cas, elle échoue seulement, sans bruit, à chaque événement tant que l'accès n'est pas complet ; le repli 'shown'
  // continue de livrer les données.
  function warnIfLimitedAccess(accessLevel) {
    if (accessLevel === 'full' || _limitedAccessWarned) return;
    _limitedAccessWarned = true;
    console.warn('[GristAPI] accès accordé au widget = "' + accessLevel + '" (pas "full") : includeColumns:\'normal\' pour onRecord échoue - '
      + 'les règles macro-modèle testant une colonne non cochée dans le panneau de droite de CE widget échoueront silencieusement '
      + '(record[col] absent) tant qu\'un accès complet n\'est pas accordé.');
  }

  // Prévient les abonnés d'un état : la panne de l'un n'empêche pas les suivants.
  function notifyAll(callbacks, label, value, extra) {
    for (const cb of callbacks) {
      try { cb(value, extra); } catch (e) { console.error('[GristAPI] erreur callback ' + label + ':', e); }
    }
  }

  // Ce que Grist envoie à chaque changement d'options : les options JSON du widget, le lien « Sélectionner par » et le niveau d'accès. Les abonnés du
  // lien et de l'accès ne sont prévenus que si leur état change.
  function handleIncomingOptions(options, settings) {
    _currentOptions = options || null;
    warnIfLimitedAccess(settings && settings.accessLevel);
    // Les deux états sont posés avant tout rappel : un abonné qui lit l'un pendant que l'autre change ne voit jamais un mélange des deux versions
    // des options.
    const linkState = linkStateOf(settings);
    const accessLevel = settings && typeof settings.accessLevel === 'string' ? settings.accessLevel : null;
    const linkChanged = linkState !== _linkState;
    const accessChanged = accessLevel !== _accessLevel;
    _linkState = linkState;
    _accessLevel = accessLevel;
    if (linkChanged) notifyAll(_linkStateCallbacks, 'onLinkStateChange', linkState);
    if (accessChanged) notifyAll(_accessLevelCallbacks, 'onAccessLevelChange', accessLevel);
    // Second argument : un message qui apporte aussi un changement du lien ou de l'accès n'est pas un « Retour » de Grist, qui rend les options
    // enregistrées (js/save-reminder.js). Grist n'envoie rien du tout au clic sur « Enregistrer ».
    notifyAll(_optionsCallbacks, 'onOptions', _currentOptions, { settingsChanged: linkChanged || accessChanged });
  }

  function subscribeToRecords() {
    if (_recordSubscriptionRegistered) return;
    try {
      // includeColumns:'normal' (au lieu du défaut 'shown') : avec 'shown', seules les colonnes cochées dans le panneau de droite de ce widget
      // arrivent dans `record` (GristAPI.ts, FetchSelectedOptions.includeColumns) ; une colonne créée depuis une autre vue, ou simplement pas
      // affichée ici, est absente (record[col] === undefined), jamais seulement vide. Une règle de macro-modèle qui teste cette colonne échoue alors
      // sans bruit en « = » (undefined ne correspond jamais) et retombe sur le cas par défaut. 'normal' exige un accès complet, demandé ci-dessus
      // (requiredAccess:'full') mais pas forcément accordé.
      //
      // Deux souscriptions onRecord indépendantes sont enregistrées ici, ensemble, avant tout await : Grist n'a pas d'« offRecord », et un abonnement
      // ajouté plus tard ne reçoit jamais les messages déjà distribués.
      //  - 'normal' (enrichie) : la source de vérité dès qu'elle a livré un record (_normalDataDelivered). Si l'accès n'est pas « full », chaque
      //    tentative échoue sans bruit côté Grist (rejet RPC que le widget ne rattrape pas ; warnIfLimitedAccess donne le diagnostic) et
      //    _normalDataDelivered reste faux, sans conséquence : le repli continue de fonctionner.
      //  - 'shown' (repli) : ignorée seulement une fois que 'normal' a livré un record. Tant que ce n'est pas le cas (accès encore incertain, ou pas
      //    « full »), ses données passent toujours par handleIncomingRecord, jamais perdues.
      //
      // Pourquoi pas une bascule (repli 'shown' seul au démarrage, souscription 'normal' ajoutée une fois l'accès complet confirmé par onOptions) :
      // au démarrage, la ligne courante et les options arrivent presque ensemble (WidgetFrame.ts : TableNotifier puis ConfigNotifier au ready), si
      // bien que la confirmation d'onOptions précède la réponse RPC du repli. La souscription 'normal', ajoutée après coup, ne recevait jamais ce
      // premier message (aucun rejeu côté RPC) : aucun rappel n'était appelé pour la ligne initiale, et getCurrentRecord() restait null jusqu'au
      // changement de ligne suivant. Enregistrer les deux dès le départ supprime ce délai.
      grist.onRecord(function (record, mappings) {
        if (_normalDataDelivered) return;
        handleIncomingRecord(record, mappings);
      }, { includeColumns: 'shown' });
      grist.onRecord(function (record, mappings) {
        _normalDataDelivered = true;
        handleIncomingRecord(record, mappings);
      }, { includeColumns: 'normal' });
      _recordSubscriptionRegistered = true;
    } catch (e) {
      console.error('[GristAPI] ERREUR lors de grist.onRecord():', e);
    }
  }

  function subscribeToOptions() {
    try {
      grist.onOptions(handleIncomingOptions);
    } catch (e) {
      console.warn('[GristAPI] onOptions non disponible:', e);
    }
  }

  // Les options JSON propres au widget se lisent tout de suite, sans accessLevel : grist.getOptions() (WidgetAPI.getOptions) rend les options
  // personnalisées du widget lui-même (activeCustomOptions côté grist-core), pas InteractionOptions ; seul onOptions(cb) reçoit {accessLevel,
  // linking} en second argument.
  async function loadSeedOptions() {
    try {
      if (typeof grist.getOptions === 'function') {
        const seedOptions = await grist.getOptions();
        _currentOptions = seedOptions || _currentOptions;
      }
    } catch (e) {
      console.warn('[GristAPI] getOptions indisponible:', e);
    }
  }

  // Schéma rapide : noms des tables, types et colonnes tirées des métadonnées (cf. runSchemaPass). La lecture complète de chaque table, qui rend
  // les colonnes exactes, ne bloque plus l'ouverture : Editor.setHTML la demande dès le premier modèle affiché (et js/main.js la rappelle quelques
  // secondes après l'ouverture si rien ne l'a fait).
  async function loadInitialSchema() {
    try {
      await (_schemaPass ? refreshSchema() : startSchemaPass(true));
    } catch (e) {
      console.error('[GristAPI] refreshSchema a échoué:', e);
    }
  }

  async function loadInitialLinkRules() {
    try {
      await loadLinkRules();
    } catch (e) {
      console.error('[GristAPI] loadLinkRules a échoué:', e);
    }
  }

  async function init() {
    try {
      // N'ajouter columns:[...] qu'après un essai dans un vrai Grist : cela change mappings.tableId, dont dépend la détection de la table courante,
      // et casserait toute la résolution des #Variable.
      grist.ready({ requiredAccess: 'full' });
    } catch (e) {
      console.error('[GristAPI] ERREUR lors de grist.ready():', e);
      throw e;
    }

    // Enregistrer onRecord avant tout await, pour ne pas rater l'événement initial.
    subscribeToRecords();
    subscribeToOptions();

    // Les options du widget, le schéma du document et les règles de liaison se lisent ensemble : en série, ces appels feraient attendre cinq
    // aller-retour de plus l'affichage du premier modèle. Aucun ne dépend d'un autre, et chacun attrape ses propres erreurs.
    await Promise.all([loadSeedOptions(), loadInitialSchema(), loadInitialLinkRules()]);
  }

  // Le tableId que dit l'objet table de grist.getTable() : getTableId() d'abord, sinon ses propriétés.
  async function tableIdOf(table) {
    if (typeof table.getTableId === 'function') {
      const id = await table.getTableId();
      if (id) return id;
    }
    if (table.tableId) return String(table.tableId);
    for (const key of ['id', 'tableRef', 'name']) {
      if (table[key]) return String(table[key]);
    }
    return null;
  }
  async function tableIdFromGristTable(source) {
    try {
      if (typeof grist.getTable !== 'function') return null;
      const table = await grist.getTable();
      return table ? await tableIdOf(table) : null;
    } catch (e) {
      console.warn('[GristAPI] detectTableId(' + source + '): échec grist.getTable —', e);
      return null;
    }
  }
  // La première table du schéma dont une colonne est une clé de la ligne courante.
  function tableIdFromRecordKeys() {
    const keys = new Set(Object.keys(_currentRecord));
    return _tables.find(tableId => (_columnsByTable[tableId] || []).some(column => keys.has(column))) || null;
  }

  // Récupération robuste du tableId : mappings -> grist.getTable() -> schéma -> vues
  async function detectTableId(mappings, source) {
    source = source || 'unknown';
    // 1. Via mappings.tableId (présent en accès full)
    const mapped = mappings && String(mappings.tableId || '').trim();
    if (mapped) return mapped;
    // 2. Via grist.getTable()
    const fromTable = await tableIdFromGristTable(source);
    if (fromTable) return fromTable;
    // 3. Repli par le schéma : les clés de la ligne courante contre les colonnes de chaque table
    const fromRecord = _currentRecord && tableIdFromRecordKeys();
    if (fromRecord) return fromRecord;
    console.warn('[GristAPI] detectTableId(' + source + '): aucune source de tableId disponible.');
    return null;
  }

  // Une passe de schéma à la fois (jamais deux lectures complètes de toutes les tables en même temps) : un appel qui arrive pendant une passe attend
  // la suivante, qui part dès la fin de celle-ci et sert tous ceux qui l'ont demandée entre-temps - la passe en cours a pu lire avant le changement
  // que l'appelant vient de faire (une colonne ajoutée, renommée), elle ne le dispense pas d'une relecture. `maxAgeMs` (facultatif) : se contente
  // d'une passe commencée il y a moins que ça, en cours ou terminée - Editor.setHTML le demande, le schéma qu'init() vient de lire n'a aucune raison
  // d'être relu à l'instant où s'affiche le premier modèle.
  let _schemaPass = null;       // { startedAt, promise } de la passe en cours
  let _schemaNext = null;       // promesse de la passe qui suivra
  let _schemaLastStart = 0;     // début de la dernière passe terminée
  function startSchemaPass(fast) {
    const pass = { startedAt: Date.now(), fast: !!fast };
    _schemaPass = pass;
    // Une passe rapide (init) ne compte pas comme « lue il y a moins de maxAgeMs » : ses listes de colonnes sont provisoires, la passe complète qui
    // la suit les rend exactes.
    pass.promise = runSchemaPass(fast).then(() => { if (!fast) _schemaLastStart = pass.startedAt; }).finally(() => { if (_schemaPass === pass) _schemaPass = null; });
    return pass.promise;
  }
  function refreshSchema(options) {
    const maxAgeMs = options && options.maxAgeMs > 0 ? options.maxAgeMs : 0;
    if (maxAgeMs) {
      if (_schemaPass && !_schemaPass.fast && Date.now() - _schemaPass.startedAt < maxAgeMs) return _schemaPass.promise;
      if (!_schemaPass && _schemaLastStart && Date.now() - _schemaLastStart < maxAgeMs) return Promise.resolve();
    }
    if (!_schemaPass) return startSchemaPass();
    if (!_schemaNext) _schemaNext = _schemaPass.promise.then(() => { _schemaNext = null; return startSchemaPass(); });
    return _schemaNext;
  }

  // `fast` (init) : les listes de colonnes viennent des métadonnées (provisionalColumnsByTable), quelques Ko lus avec listTables, au lieu de la
  // lecture complète de chaque table, qui faisait attendre plusieurs secondes l'affichage du premier modèle sur un gros document. La passe complète
  // qui suit les rend exactes.
  async function runSchemaPass(fast) {
    // Les métadonnées des colonnes partent en même temps que listTables (un aller-retour de moins) ; leur échec éventuel est traité par
    // refreshColumnTypes.
    const metaRead = readColumnMeta();
    metaRead.catch(() => {});
    try {
      await loadRawTables();
      _tables = _rawTables.filter(t => INTERNAL_TABLES.indexOf(t) === -1);
      _columnsByTable = await (fast ? provisionalColumnsByTable(metaRead) : exactColumnsByTable());
    } catch (e) {
      console.error('[GristAPI] refreshSchema: erreur globale —', e);
    }
    // Le repère des colonnes ajoutées depuis (refreshColumnMeta) : les métadonnées de CETTE passe ; illisibles, il n'y en a pas et rien n'est deviné.
    try { const [tablesMeta, colsMeta] = await metaRead; _metaColumns = metaColumnsOf(tablesMeta, colsMeta); } catch (e) { _metaColumns = {}; }
    await refreshColumnTypes(metaRead);
  }

  // Colonnes exactes : les clés que Grist rend à fetchTable pour chaque table (lecture complète de toutes les tables).
  async function exactColumnsByTable() {
    // fetchTable en parallèle (latence = le plus lent, pas la somme) ; écrit dans un objet temporaire, remplacé d'un coup par l'appelant pour éviter
    // un schéma vidé-mais-pas-repeuplé pendant les allers-retours réseau.
    const nextColumnsByTable = {};
    await Promise.all(_tables.map(async t => {
      try {
        const tableData = await readTable(t);
        const cols = Object.keys(tableData || {}).filter(k => k !== 'id' && k !== 'manualSort');
        nextColumnsByTable[t] = cols;
      } catch (e) {
        // Une table qu'on ne parvient pas à lire garde les colonnes déjà connues (celles des métadonnées, ou d'une passe réussie) : sans elles,
        // toutes ses variables disparaissaient de la liste « # » et des choix de colonne, avec ce seul avertissement dans la console.
        console.warn('[GristAPI] refreshSchema: échec fetchTable(' + t + ') —', e);
        nextColumnsByTable[t] = _columnsByTable[t] || [];
      }
    }));
    return nextColumnsByTable;
  }

  // Identifiant de chaque table des métadonnées (_grist_Tables), par numéro de ligne : { [rowId]: tableId }. Une colonne que la réponse ne porte pas
  // (règle d'accès qui la cache, lecture partielle) se lit vide : la passe continue, sans colonnes pour ces tables.
  function tableIdsByRowId(tablesMeta) {
    const tableIds = tablesMeta.tableId || [];
    const byRowId = {};
    for (let i = 0; i < tablesMeta.id.length; i++) byRowId[tablesMeta.id[i]] = tableIds[i];
    return byRowId;
  }

  // Colonnes provisoires : celles que les métadonnées (_grist_Tables_column) rangent sous chaque table, dans l'ordre de leur position (parentPos,
  // celui du code que Grist génère pour la table). Les mêmes que les clés de fetchTable, à l'ordre et aux colonnes qu'un accès restreint cache près :
  // ce que la passe complète corrige.
  // Les colonnes que les métadonnées rangent sous chaque table : { tableId: [colId…] } dans l'ordre de leur position (parentPos), sans manualSort.
  function metaColumnsOf(tablesMeta, colsMeta) {
    const tableIdByRowId = tableIdsByRowId(tablesMeta);
    const parentIds = colsMeta.parentId || [];
    const colIds = colsMeta.colId || [];
    const found = {};
    for (let i = 0; i < colsMeta.id.length; i++) {
      const tableId = tableIdByRowId[parentIds[i]];
      const colId = colIds[i];
      if (!tableId || !colId || colId === 'manualSort') continue;
      const pos = colsMeta.parentPos && colsMeta.parentPos[i] != null ? colsMeta.parentPos[i] : i;
      (found[tableId] = found[tableId] || []).push({ colId, pos });
    }
    const listed = {};
    Object.keys(found).forEach(tableId => { listed[tableId] = found[tableId].sort((a, b) => a.pos - b.pos).map(c => c.colId); });
    return listed;
  }
  async function provisionalColumnsByTable(metaRead) {
    const [tablesMeta, colsMeta] = await metaRead;
    const listed = metaColumnsOf(tablesMeta, colsMeta);
    const next = {};
    _tables.forEach(t => { next[t] = listed[t] || []; });
    return next;
  }

  // Relecture LÉGÈRE des colonnes et de leurs types (consigne 093 de GFS), pour une fenêtre qui les liste et qui s'ouvre : Grist change pendant que l'app reste ouverte à côté (une colonne
  // ajoutée, une colonne vide passée en case à cocher) et la passe complète (refreshSchema : fetchTable de chaque table, 1,4 million de cases sur un gros document) n'est pas pour une fenêtre
  // qui s'ouvre. Les métadonnées suffisent (_grist_Tables, _grist_Tables_column, _grist_DocInfo : quelques Ko) avec listTables : les types, choix et libellés se refont d'un coup
  // (refreshColumnTypes) ; les listes de colonnes gardent celles que fetchTable a rendues - une colonne qu'une règle d'accès cache n'y est pas et n'y revient pas, jamais remplacée par la liste
  // provisoire des métadonnées -, moins celles que Grist a retirées, plus celles qu'il a ajoutées depuis la dernière lecture des métadonnées (`_metaColumns`), à leur place dans l'ordre de Grist. Une
  // table que l'app ne connaissait pas prend toutes les colonnes que disent les métadonnées. Rend une promesse de vrai quand quelque chose a changé (la liste des tables, des colonnes, un type, un choix,
  // un libellé), de faux sinon ou quand les métadonnées sont illisibles : l'appelant ne retrace sa fenêtre que dans le premier cas. Une seule relecture à la fois : les appels qui se chevauchent
  // en partagent une.
  let _columnMetaPass = null;
  const schemaSignature = () => JSON.stringify([_tables, _columnsByTable, _columnTypesByTable, _columnChoicesByTable, _columnLabelsByTable]);
  function refreshColumnMeta() {
    if (_columnMetaPass) return _columnMetaPass;
    const pass = (async () => {
      // Ce que la fenêtre qui demande a sous les yeux : une passe complète déjà partie, qui change des listes avant la fin, compte aussi comme un changement à retracer.
      const before = schemaSignature();
      // Une passe complète déjà partie lit des métadonnées plus anciennes que celles de cette relecture : elle finit d'abord, pour ne pas écraser par du périmé ce que celle-ci rend.
      if (_schemaPass) await _schemaPass.promise.catch(() => {});
      const metaRead = readColumnMeta();
      metaRead.catch(() => {});
      let listed;
      try {
        const [tablesMeta, colsMeta] = await metaRead;
        listed = metaColumnsOf(tablesMeta, colsMeta);
        await loadRawTables();
      } catch (e) {
        return schemaSignature() !== before;
      }
      _tables = _rawTables.filter(t => INTERNAL_TABLES.indexOf(t) === -1);
      const next = {};
      _tables.forEach(t => {
        const now = listed[t] || [];
        const known = _columnsByTable[t];
        const earlier = _metaColumns[t];
        if (!known) { next[t] = now; return; }
        if (!earlier) { next[t] = known; return; }
        const kept = known.filter(c => now.indexOf(c) !== -1 || earlier.indexOf(c) === -1);
        next[t] = kept;
        now.forEach((c, at) => {
          if (earlier.indexOf(c) !== -1 || kept.indexOf(c) !== -1) return;
          let after = -1;
          for (let k = at - 1; k >= 0 && after === -1; k--) after = kept.indexOf(now[k]);
          kept.splice(after + 1, 0, c);
        });
      });
      _columnsByTable = next;
      _metaColumns = listed;
      await refreshColumnTypes(metaRead);
      return schemaSignature() !== before;
    })().finally(() => { _columnMetaPass = null; });
    _columnMetaPass = pass;
    return pass;
  }

  // Types de la « colonne à afficher » d'une Référence dont les valeurs se proposent dans un champ Valeur (getReferenceValues). « Any » : une colonne
  // à formule dont Grist n'a pas encore fixé le type ; ses valeurs qui ne sont ni du texte ni un nombre sont écartées à la lecture.
  const REFERENCE_SHOWN_TYPES = ['Text', 'Choice', 'Int', 'Numeric', 'Any'];

  // Type Grist de chaque colonne (ex. "Ref:Employes", "Text"...) : signale dans la modale de liaison qu'une colonne est une Référence, pour que
  // l'utilisateur la compare à l'Identifiant de ligne, pas à une colonne texte. Les deux tables de métadonnées sont demandées ensemble (un
  // aller-retour au lieu de deux) ; refreshSchema les lance en même temps que listTables et les passe à refreshColumnTypes.
  function readColumnMeta() {
    // La troisième lecture, _grist_DocInfo (une seule ligne : les réglages du document, dont la devise par défaut), part avec les deux autres sans les retarder ;
    // sa lecture refusée (règle d'accès) se lit « réglages inconnus » (null) sans faire échouer les types des colonnes.
    return Promise.all([readTable('_grist_Tables'), readTable('_grist_Tables_column'), Promise.resolve(readTable('_grist_DocInfo')).catch(() => null)]);
  }
  // Choix d'une colonne Choice/ChoiceList : widgetOptions est un JSON stocké en Text (schema.ts), clé « choices » (ChoiceTextBox.ts de grist-core),
  // un tableau de chaînes. Un widgetOptions absent ou mal formé ne doit pas faire échouer tout refreshSchema : la colonne reste sans choix connus, et
  // le champ de valeur retombe sur le texte libre (js/condition-fields.js:buildValueField).
  function choicesOf(colsMeta, i) {
    try {
      const raw = colsMeta.widgetOptions && colsMeta.widgetOptions[i];
      const options = raw ? JSON.parse(raw) : null;
      return options && Array.isArray(options.choices) ? options.choices : null;
    } catch (e) {
      return null;
    }
  }
  // Le libellé de la colonne `i` (label, schema.ts : le nom de son en-tête dans Grist), '' quand il manque ou qu'il redit l'identifiant.
  function labelOf(colsMeta, i) {
    const label = colsMeta.label && colsMeta.label[i];
    return typeof label === 'string' && label !== colsMeta.colId[i] ? label : '';
  }
  // La colonne `i` est-elle une colonne à formule (isFormula vrai, formule non vide) ? Les métadonnées qui ne portent pas ces deux champs (accès restreint) la disent
  // de données : une écriture que Grist refuserait échoue alors à l'écriture, pas avant.
  function hasFormulaOf(colsMeta, i) {
    return !!(colsMeta.isFormula && colsMeta.isFormula[i] && String((colsMeta.formula && colsMeta.formula[i]) || '').trim());
  }
  // La colonne `i` est-elle une colonne « vide » (isFormula vrai, formule vide : celle que l'on vient d'ajouter dans Grist, même typée ensuite) ? Il faut les deux champs : sans eux, on ne le sait pas.
  function isEmptyOf(colsMeta, i) {
    return Array.isArray(colsMeta.isFormula) && Array.isArray(colsMeta.formula) && !!colsMeta.isFormula[i] && !String(colsMeta.formula[i] || '').trim();
  }
  // Les réglages d'affichage d'une colonne Numérique, Entier, Date ou Date et heure, tirés de son widgetOptions (JSON stocké en Text, comme les choix) : numMode
  // (« currency », « decimal », « percent », « scientific » ; absent : nombre brut), numSign (« parens »), decimals (au moins) et maxDecimals (au plus) des chiffres
  // après la virgule, currency (le code ISO d'une devise propre à la colonne), dateFormat et timeFormat (écrits comme moment.js ; timeFormat vide : pas d'heure).
  // {} quand la colonne n'a rien de réglé ; null pour une autre colonne, pour des réglages mal formés et quand les métadonnées ne portent pas widgetOptions (accès
  // restreint) - on ne sait pas alors comment Grist écrit la colonne.
  const FORMAT_TYPE = /^(Numeric|Int|Date|DateTime)(:|$)/;
  const FORMAT_TEXT_KEYS = ['numMode', 'numSign', 'currency', 'dateFormat', 'timeFormat'];
  const FORMAT_NUMBER_KEYS = ['decimals', 'maxDecimals'];
  function formatOptionsOf(colsMeta, i) {
    if (!FORMAT_TYPE.test(String(colsMeta.type[i] || '')) || !Array.isArray(colsMeta.widgetOptions)) return null;
    const raw = colsMeta.widgetOptions[i];
    if (!raw) return {};
    let options;
    try { options = JSON.parse(raw); } catch (e) { return null; }
    if (!options || typeof options !== 'object' || Array.isArray(options)) return null;
    const found = {};
    FORMAT_TEXT_KEYS.forEach(key => { if (typeof options[key] === 'string') found[key] = options[key]; });
    FORMAT_NUMBER_KEYS.forEach(key => { if (typeof options[key] === 'number' && Number.isFinite(options[key])) found[key] = options[key]; });
    return found;
  }
  // Les réglages du document (_grist_DocInfo, une ligne : documentSettings est un JSON { locale, currency?, … }) : { locale, currency } (les deux facultatifs, du
  // texte), null quand la table, la colonne ou le JSON manquent.
  function documentSettingsOf(docInfo) {
    const raw = docInfo && Array.isArray(docInfo.documentSettings) ? docInfo.documentSettings[0] : undefined;
    if (raw === undefined) return null;
    if (!raw) return {};
    try {
      const settings = JSON.parse(raw);
      if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return null;
      const found = {};
      ['locale', 'currency'].forEach(key => { if (typeof settings[key] === 'string' && settings[key]) found[key] = settings[key]; });
      return found;
    } catch (e) {
      return null;
    }
  }
  // Les règles de mise en forme conditionnelle de la colonne `i` : `rules` (schema.ts : RefList:_grist_Tables_column, « ['L', 36, 37] » : les colonnes d'aide, dans l'ordre) et,
  // dans le même ordre, `rulesOptions` du widgetOptions (JSON : { fillColor, textColor, fontBold, fontItalic, fontUnderline, fontStrikethrough } par règle ; mesuré dans un vrai Grist
  // le 05/11, app/common/Styles.ts). [] sans règle, quand les métadonnées ne portent pas `rules` (accès restreint) ou quand widgetOptions est illisible. Une couleur qui n'est pas
  // #rgb ou #rrggbb est laissée de côté.
  function conditionalRulesOf(colsMeta, i, colIdByRowId) {
    const listed = Array.isArray(colsMeta.rules) ? colsMeta.rules[i] : null;
    const helpers = Array.isArray(listed) && listed[0] === 'L' ? listed.slice(1).map(id => colIdByRowId[id]).filter(Boolean) : [];
    if (!helpers.length) return [];
    let options = [];
    try {
      const parsed = JSON.parse((Array.isArray(colsMeta.widgetOptions) && colsMeta.widgetOptions[i]) || '{}');
      options = parsed && Array.isArray(parsed.rulesOptions) ? parsed.rulesOptions : [];
    } catch (e) { /* réglages illisibles : les règles restent, sans style */ }
    const hex = value => {
      const found = typeof value === 'string' ? /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim()) : null;
      if (!found) return null;
      const digits = found[1].length === 3 ? found[1].replace(/./g, d => d + d) : found[1];
      return '#' + digits.toLowerCase();
    };
    return helpers.map((helper, at) => {
      const option = options[at] && typeof options[at] === 'object' ? options[at] : {};
      const style = {};
      if (hex(option.textColor)) style.color = hex(option.textColor);
      if (hex(option.fillColor)) style.fill = hex(option.fillColor);
      if (option.fontBold === true) style.bold = true;
      if (option.fontItalic === true) style.italic = true;
      if (option.fontUnderline === true) style.underline = true;
      if (option.fontStrikethrough === true) style.strike = true;
      return { helper, style };
    });
  }
  // displayCol (schema.ts : Ref:_grist_Tables_column) : la colonne dont Grist affiche la valeur, la colonne elle-même si 0
  // (ColumnRec.displayColModel, grist-core). L'identifiant de colonne de l'aide d'affichage de la colonne `i`, null si elle s'affiche elle-même.
  function displayColIdOf(colsMeta, i, colIdByRowId) {
    const displayRef = colsMeta.displayCol ? colsMeta.displayCol[i] : 0;
    return displayRef && displayRef !== colsMeta.id[i] && colIdByRowId[displayRef] || null;
  }
  // visibleCol (schema.ts : Ref:_grist_Tables_column ; 0 = aucune, la Référence montre alors l'id de la ligne) : la colonne de la table liée dont la
  // valeur s'affiche. Retenue seulement si elle porte du texte ou un nombre, seules valeurs qu'une règle peut proposer : une date ou un booléen
  // s'afficheraient autrement que la valeur brute lue dans la table liée. { table, column } pour la colonne `i`, null si elle n'en a pas.
  function shownColumnOf(colsMeta, i, colIndexByRowId) {
    const reference = referenceOf(String(colsMeta.type[i] || ''));
    if (!reference) return null;
    const shown = colIndexByRowId[colsMeta.visibleCol ? colsMeta.visibleCol[i] : 0];
    if (shown === undefined || !REFERENCE_SHOWN_TYPES.includes(colsMeta.type[shown])) return null;
    return { table: reference.table, column: colsMeta.colId[shown] };
  }
  const rowOf = (map, tableId) => map[tableId] || (map[tableId] = {});

  // Écrit dans des objets temporaires, remplacés d'un coup à la fin (comme refreshSchema pour les colonnes) : pendant les allers-retours, un autre
  // rendu qui lit un type (getColumnType) ne tombe plus sur un schéma vidé. `metaRead` : la lecture des métadonnées déjà lancée par refreshSchema,
  // sinon elle est faite ici.
  async function refreshColumnTypes(metaRead) {
    const types = {};
    const choices = {};
    const displayCols = {};
    const referenceCols = {};
    const labels = {};
    const formulaColumns = {};
    const emptyColumns = {};
    const formats = {};
    const conditionalRules = {};
    try {
      const [tablesMeta, colsMeta, docInfo] = await (metaRead || readColumnMeta());
      const tableIdByRowId = tableIdsByRowId(tablesMeta);
      const colIdByRowId = {};
      const colIndexByRowId = {};
      for (let i = 0; i < colsMeta.id.length; i++) { colIdByRowId[colsMeta.id[i]] = colsMeta.colId[i]; colIndexByRowId[colsMeta.id[i]] = i; }
      for (let i = 0; i < colsMeta.id.length; i++) {
        const tableId = tableIdByRowId[colsMeta.parentId[i]];
        if (!tableId) continue;
        const colId = colsMeta.colId[i];
        rowOf(types, tableId)[colId] = colsMeta.type[i];
        const displayColId = displayColIdOf(colsMeta, i, colIdByRowId);
        if (displayColId) rowOf(displayCols, tableId)[colId] = displayColId;
        const shown = shownColumnOf(colsMeta, i, colIndexByRowId);
        if (shown) rowOf(referenceCols, tableId)[colId] = shown;
        const columnChoices = choicesOf(colsMeta, i);
        if (columnChoices) rowOf(choices, tableId)[colId] = columnChoices;
        const label = labelOf(colsMeta, i);
        if (label) rowOf(labels, tableId)[colId] = label;
        if (hasFormulaOf(colsMeta, i)) rowOf(formulaColumns, tableId)[colId] = true;
        if (isEmptyOf(colsMeta, i)) rowOf(emptyColumns, tableId)[colId] = true;
        const formatOptions = formatOptionsOf(colsMeta, i);
        if (formatOptions) rowOf(formats, tableId)[colId] = formatOptions;
        const rules = conditionalRulesOf(colsMeta, i, colIdByRowId);
        if (rules.length) rowOf(conditionalRules, tableId)[colId] = rules;
      }
      _columnTypesByTable = types;
      _columnChoicesByTable = choices;
      _displayColByTable = displayCols;
      _referenceColumnByTable = referenceCols;
      _columnLabelsByTable = labels;
      _formulaColumnsByTable = formulaColumns;
      _emptyColumnsByTable = emptyColumns;
      _columnFormatsByTable = formats;
      _conditionalRulesByTable = conditionalRules;
      _documentSettings = documentSettingsOf(docInfo);
    } catch (e) {
      console.warn('[GristAPI] refreshColumnTypes: échec', e);
    }
  }

  // La mise en forme conditionnelle de la colonne `colId` de `tableId` dans Grist : [{ helper, style }] dans l'ordre des règles, null quand la colonne n'en a aucune (js/conditional-style.js :
  // « Comme dans Grist »). Pas de chemin « Réf.Colonne » ici : l'appelant descend d'abord jusqu'à la table de la colonne.
  function getColumnConditionalRules(tableId, colId) {
    return (_conditionalRulesByTable[tableId] && _conditionalRulesByTable[tableId][colId]) || null;
  }

  // La table que vise un type Référence (« Ref:Annuaire ») ou Liste de références (« RefList:Annuaire ») : { table, list }, `list` vrai pour la
  // seconde ; null pour tout autre type.
  function referenceOf(type) {
    const found = /^(Ref|RefList):(.+)$/.exec(type);
    return found ? { table: found[2], list: found[1] === 'RefList' } : null;
  }
  // Type d'une colonne. Un chemin « Ref.Colonne » (bulle qui descend de référence en référence, cf. resolveColumnPath) a le type de sa dernière
  // colonne : c'est lui qui décide du format date/nombre et des images d'une variable.
  function getColumnType(tableId, colId) {
    if (typeof colId === 'string' && colId.indexOf('.') !== -1) {
      const end = resolveColumnPath(tableId, colId);
      return end ? end.type : null;
    }
    return (_columnTypesByTable[tableId] && _columnTypesByTable[tableId][colId]) || null;
  }
  // Un maillon « ligne voisine » dans le chemin d'une variable : « +1(Date;Instance) » est la ligne qui suit celle-ci quand les lignes de la table sont rangées
  // selon la colonne Date, parmi celles qui ont la même valeur dans Instance (« ;Instance » est facultatif : sans lui, toute la table) ; « -2(Date) » la deuxième
  // d'avant ; « first(Date;Instance) » et « last(Date;Instance) » la PREMIÈRE et la DERNIÈRE de cette série (la ligne elle-même quand elle l'est). Les identifiants de
  // colonne de Grist ne contiennent ni point, ni parenthèse, ni point-virgule, ni espace : le maillon passe tel quel là où un chemin se coupe aux points
  // (resolveColumnPath, Variables.resolveRows) et ne se confond jamais avec une colonne. { offset, order, group } (group : '' sans groupe) ; { offset: 0, edge:
  // 'first' | 'last', order, group } pour le début ou la fin de la série ; null pour tout autre maillon - y compris un décalage nul, qui ne désigne aucune autre ligne.
  const STEP_HOP = /^(?:([+-])(\d{1,3})|(first|last))\(([^;().\s]+)(?:;([^;().\s]*))?\)$/;
  function stepOf(hop) {
    const found = STEP_HOP.exec(String(hop));
    if (!found) return null;
    if (found[3]) return { offset: 0, edge: found[3], order: found[4], group: found[5] || '' };
    const offset = Number(found[2]) * (found[1] === '-' ? -1 : 1);
    return offset ? { offset, order: found[4], group: found[5] || '' } : null;
  }
  // Le maillon « ligne voisine » qui commence à la position `from` d'un texte (« +1(Date;Instance) » dans « #Séances.+1(Date;Instance).Titre ») : son écriture, ou
  // null quand il n'y en a pas. Ne dit pas si ses colonnes existent (tableAtEndOf).
  const STEP_IN_TEXT = /(?:[+-]\d{1,3}|first|last)\([^;().\s]+(?:;[^;().\s]*)?\)/y;
  function stepAt(text, from) {
    STEP_IN_TEXT.lastIndex = from;
    const found = STEP_IN_TEXT.exec(text);
    return found && stepOf(found[0]) ? found[0] : null;
  }
  // Le maillon qui désigne la ligne `offset` rangs plus loin (négatif : avant), rangée selon `order`, dans le groupe `group` ('' : toute la table), ou, avec `edge`
  // ('first' | 'last'), la première ou la dernière de la série (`offset` ne compte alors pas).
  function stepToken(offset, order, group, edge) {
    return (edge === 'first' || edge === 'last' ? edge : (offset < 0 ? '-' : '+') + Math.abs(offset)) + '(' + order + (group ? ';' + group : '') + ')';
  }
  // Les colonnes d'un maillon existent-elles dans `table` ?
  function stepColumnsExist(table, jump) {
    const types = _columnTypesByTable[table];
    return !!types && types[jump.order] !== undefined && (!jump.group || types[jump.group] !== undefined);
  }
  // Table où mène une suite de colonnes Référence ou Liste de références à partir de `tableId` (la table elle-même si la suite est vide), null si un maillon
  // manque ou n'est pas une référence. Une liste de références désigne plusieurs lignes : la suite les lit toutes (Variables.resolveRows) et ce qu'on y lit est
  // une valeur par ligne. `singleOnly` : les seules Références simples, pour ce qui n'ouvre qu'une ligne (la flèche des listes de colonnes).
  function tableAtEndOf(tableId, hops, singleOnly) {
    let table = tableId;
    for (let i = 0; i < hops.length; i++) {
      // Un maillon « ligne voisine » (stepOf) reste dans la même table, sur UNE ligne : il ne vaut que si les colonnes qu'il nomme existent encore.
      const jump = stepOf(hops[i]);
      if (jump) {
        if (!stepColumnsExist(table, jump)) return null;
        continue;
      }
      const ref = referenceOf(_columnTypesByTable[table] && _columnTypesByTable[table][hops[i]]);
      if (!ref || (ref.list && singleOnly)) return null;
      table = ref.table;
    }
    return table;
  }
  // Une bulle #Variable peut descendre de référence en référence, comme $Projet.Accompagnateur.Email dans une formule Grist : sa colonne est alors un
  // chemin « Accompagnateur.Email » (colonnes Référence puis colonne finale) à partir de sa table. Les identifiants de colonne de Grist ne
  // contiennent jamais de point, il sépare donc sans ambiguïté. Retourne { table, column, type } pour la colonne où le chemin aboutit, null si un
  // maillon manque ou n'est pas une Référence. Une colonne ordinaire (sans point) est un chemin d'un seul maillon.
  function resolveColumnPath(tableId, path) {
    const hops = String(path == null ? '' : path).split('.');
    const column = hops.pop();
    const table = tableAtEndOf(tableId, hops);
    const type = table && _columnTypesByTable[table] && _columnTypesByTable[table][column];
    return type ? { table, column, type } : null;
  }

  // Colonne qui porte la valeur AFFICHÉE d'une Référence/liste de références (ex. "gristHelper_Display2", présente dans les lignes de fetchTable),
  // null si la colonne s'affiche elle-même (identifiant de ligne) ou n'est pas une Référence.
  function getDisplayColumn(tableId, colId) {
    return (_displayColByTable[tableId] && _displayColByTable[tableId][colId]) || null;
  }
  // Colonne de la table liée que montre une colonne Référence / liste de références ({ table, column }), null si la colonne n'en est pas une, si elle
  // montre l'id de la ligne, ou si la colonne montrée n'est ni du texte ni un nombre - pas de valeurs à lui proposer
  // (js/condition-fields.js:buildValueField).
  function getReferenceColumn(tableId, colId) {
    return (_referenceColumnByTable[tableId] && _referenceColumnByTable[tableId][colId]) || null;
  }
  // Lectures de table en cours, par colonne lue : les règles d'une même fenêtre qui portent sur la même Référence partagent une seule lecture (sans
  // mémoire ensuite : une ligne ajoutée dans Grist entre deux ouvertures apparaît à la suivante).
  const _referenceValuesPending = {};
  // Valeurs qu'une colonne Référence / liste de références peut afficher, telles que le compare une règle : celles de la colonne montrée
  // (getReferenceColumn) sur toutes les lignes de la table liée, texte ou nombre écrits en texte, sans espaces autour (compareValues les rogne), sans
  // doublon, dans l'ordre alphabétique (chiffres compris). [] si la colonne n'a rien à proposer ; rejette si la table liée est illisible.
  function getReferenceValues(tableId, colId) {
    const source = getReferenceColumn(tableId, colId);
    if (!source) return Promise.resolve([]);
    const key = source.table + '\u0000' + source.column;
    if (!_referenceValuesPending[key]) {
      const read = grist.docApi.fetchTable(source.table).then(data => {
        const seen = new Set();
        ((data && data[source.column]) || []).forEach(value => {
          const text = typeof value === 'string' ? value : (typeof value === 'number' && isFinite(value) ? String(value) : '');
          if (text.trim()) seen.add(text.trim());
        });
        return Array.from(seen).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
      });
      const done = () => { if (_referenceValuesPending[key] === read) delete _referenceValuesPending[key]; };
      read.then(done, done);
      _referenceValuesPending[key] = read;
    }
    return _referenceValuesPending[key];
  }
  // Vrai pour une ligne lue par fetchTableRows/fetchRowById (forme brute), faux pour la ligne de grist.onRecord - js/variables.js:cellValue ne
  // convertit que la première.
  function isRawRow(row) { return !!row && typeof row === 'object' && _rawRows.has(row); }

  // Liste des choix configurés (widgetOptions.choices) d'une colonne Choice/ChoiceList, ou null si absente/non applicable - cf. refreshColumnTypes.
  function getColumnChoices(tableId, colId) {
    return (_columnChoicesByTable[tableId] && _columnChoicesByTable[tableId][colId]) || null;
  }

  // Le libellé que Grist montre en tête d'une colonne, '' quand il redit l'identifiant. Grist tire l'identifiant du libellé en retirant les accents et
  // en remplaçant le reste (espaces, ponctuation, « œ ») par « _ » (« Date d'envoi » devient Date_d_envoi), mais les deux peuvent ensuite être
  // changés l'un sans l'autre : la recherche par nom (js/variables.js:columnSearchText) cherche dans les deux.
  function getColumnLabel(tableId, colId) {
    return (_columnLabelsByTable[tableId] && _columnLabelsByTable[tableId][colId]) || '';
  }
  // Vrai pour une colonne à formule : Grist n'y accepte aucune écriture (le lot entier est refusé), la date du dernier export (js/export-date.js) ne la propose pas.
  function isFormulaColumn(tableId, colId) {
    return !!(_formulaColumnsByTable[tableId] && _formulaColumnsByTable[tableId][colId]);
  }
  // Vrai pour une colonne « vide » de Grist : isFormula vrai et formule vide, l'état d'une colonne que l'on vient d'ajouter, qui le reste même une fois typée Pièces jointes ; la première écriture en fait une
  // colonne de données. Grist l'accepte (et l'app seule) ; GFS la refuse pour l'instant (`inutilisable`), d'où la phrase de js/pdf-delivery.js.
  function isEmptyColumn(tableId, colId) {
    return !!(_emptyColumnsByTable[tableId] && _emptyColumnsByTable[tableId][colId]);
  }
  // Les réglages d'affichage d'une colonne nombre ou date tels que Grist les garde (formatOptionsOf), {} quand elle n'a rien de réglé, null quand ils sont
  // inconnus ou illisibles. Un chemin « Ref.Colonne » (cf. resolveColumnPath) se lit sur sa dernière colonne, comme getColumnType.
  function getColumnFormatOptions(tableId, colId) {
    const end = resolveColumnPath(tableId, colId);
    const options = end && _columnFormatsByTable[end.table] && _columnFormatsByTable[end.table][end.column];
    return options || null;
  }
  // Les réglages du document, { locale, currency } (facultatifs), dont la devise par défaut des colonnes « Monnaie » ; null quand Grist ne les a pas rendus.
  function getDocumentSettings() { return _documentSettings; }

  function getTables() { return _tables; }

  function getColumns(tableId) {
    return _columnsByTable[tableId] || [];
  }
  // Une colonne d'aide « gristHelper_… » : le texte affiché d'une Référence, que Grist range dans la même table. Le widget ne la propose ni ne la
  // nomme jamais.
  function isHelperColumn(column) { return String(column).indexOf('gristHelper_') === 0; }
  function getVisibleColumns(tableId) { return getColumns(tableId).filter(column => !isHelperColumn(column)); }

  function getAllVariables() {
    const vars = [];
    for (const t of _tables) {
      for (const column of getColumns(t)) {
        vars.push({ key: t + '.' + column, table: t, column: column });
      }
    }
    return vars;
  }

  function onRecord(cb) {
    _onRecordCallbacks.push(cb);
    // Rejouer immédiatement le dernier record connu si on est déjà prêt
    if (_currentRecord) {
      try { cb(_currentRecord, _currentTableId, _currentMappings); }
      catch (e) { console.error('[GristAPI] onRecord replay callback erreur:', e); }
    }
  }

  // La table à laquelle Grist a rattaché ce widget, telle que grist-plugin-api la retient dès le premier message de Grist (getSelectedTableIdSync), avec ou sans ligne :
  // onRecord ne se déclenche pas quand la table est vide ni quand « Sélectionner par » n'a choisi aucune ligne (il ignore un message sans `rowId` ou dont il vaut « new »),
  // et _currentTableId, la table de la dernière ligne reçue, reste alors inconnue - la liste « # » ne mettait plus la table de la page en tête - ou périmée quand le widget
  // change de table sans qu'une ligne suive. null quand l'API n'a pas ce lecteur ou qu'il n'a encore rien reçu : on retombe sur la table de la dernière ligne.
  function selectedTableId() {
    try {
      const id = typeof grist !== 'undefined' && typeof grist.getSelectedTableIdSync === 'function' ? grist.getSelectedTableIdSync() : null;
      return id ? String(id).trim() || null : null;
    } catch (e) { return null; }
  }

  function getCurrentRecord() { return _currentRecord; }
  function getCurrentTableId() { return selectedTableId() || _currentTableId; }

  // Options JSON propres au widget (jamais accessLevel, cf. init()) : lues au démarrage par getOptions puis tenues à jour par onOptions.
  function getWidgetOptions() { return _currentOptions; }
  function onWidgetOptionsChange(cb) { _optionsCallbacks.push(cb); }
  // Ce qu'un écran vient d'écrire dans les options du widget : Grist le renvoie par onOptions, parfois après un choix plus récent, et l'écho d'une valeur déjà remplacée ne doit pas défaire le réglage
  // en cours. `remember(texte)` note une écriture (vingt au plus) ; `isEcho(texte)` rend vrai pour le renvoi d'une écriture notée (et oublie celles d'avant), faux pour un changement venu d'ailleurs.
  function createEchoGuard() {
    const expected = [];
    return {
      remember(text) { expected.push(text); if (expected.length > 20) expected.shift(); },
      isEcho(text) {
        const at = expected.indexOf(text);
        if (at !== -1) { expected.splice(0, at + 1); return true; }
        expected.length = 0;
        return false;
      },
    };
  }
  function onWidgetOptionWrite(cb) { _optionWriteCallbacks.push(cb); }
  // 'linked' (relié à une autre vue), 'unlinked' (« Sélectionner par » vide) ou 'unknown' ; le rappel reçoit le nouvel état à chaque changement.
  function getLinkState() { return _linkState; }
  function onLinkStateChange(cb) { _linkStateCallbacks.push(cb); }
  // 'none', 'read table', 'full' ou null (Grist ne l'a pas encore dit) ; Grist renvoie les options, donc le rappel, quand l'accès est accordé ou
  // retiré.
  function getAccessLevel() { return _accessLevel; }
  function onAccessLevelChange(cb) { _accessLevelCallbacks.push(cb); }
  // grist.setOption ne pose qu'un brouillon des options de la section (ViewSectionRec.activeCustomOptions, grist-core) : Grist affiche alors un
  // bouton Enregistrer en haut du widget, seul moyen de le rendre durable et visible des autres personnes. Recopié localement tout de suite, sans
  // attendre le retour d'onOptions ; les abonnés aux écritures (le rappel « Enregistrer », js/save-reminder.js) en sont prévenus au même moment.
  async function setWidgetOption(key, value) {
    const before = _currentOptions;
    _currentOptions = Object.assign({}, _currentOptions, { [key]: value });
    notifyAll(_optionWriteCallbacks, 'onWidgetOptionWrite', { before, after: _currentOptions });
    try { await grist.setOption(key, value); }
    catch (e) {
      // Écriture refusée (clé que GFS ne déclare pas, accès retiré) : il n'y a pas de brouillon dans Grist, donc rien à « Enregistrer ». Les abonnés le savent : le rappel ne demande pas un clic qui n'existe pas. La valeur reste
      // celle de la page (elle vit jusqu'au rechargement) ; l'appelant reçoit le refus et le dit à l'écran.
      notifyAll(_optionWriteCallbacks, 'onWidgetOptionWrite', { before: _currentOptions, after: before });
      throw e;
    }
  }

  async function findReferenceColumns(fromTableId, toTableId) {
    if (!fromTableId || !toTableId) return [];
    try {
      const [tablesMeta, colsMeta] = await Promise.all([readTable('_grist_Tables'), readTable('_grist_Tables_column')]);
      const tableRowId = {};
      for (let i = 0; i < tablesMeta.id.length; i++) {
        tableRowId[tablesMeta.tableId[i]] = tablesMeta.id[i];
      }
      const fromRowId = tableRowId[fromTableId];
      const toRowId = tableRowId[toTableId];
      if (!fromRowId || !toRowId) return [];
      const refCols = [];
      if (colsMeta && colsMeta.parentId && colsMeta.type) {
        colsMeta.parentId.forEach((parent, i) => {
          const ref = referenceOf(colsMeta.type[i]);
          if (parent === fromRowId && ref && !ref.list && ref.table === toTableId) refCols.push(colsMeta.colId[i]);
        });
      }
      return refCols;
    } catch (e) {
      console.warn('[GristAPI] findReferenceColumns: échec:', e);
      return [];
    }
  }

  async function fetchRowById(tableId, rowId, fresh) {
    const tableData = await readTable(tableId, fresh);
    const ids = tableData && tableData.id ? tableData.id : [];
    const idx = ids.indexOf(rowId);
    if (idx === -1) return null;
    const row = {};
    for (const key of Object.keys(tableData)) row[key] = tableData[key][idx];
    _rawRows.add(row);
    return row;
  }

  // Toutes les lignes d'une table sous forme de tableau d'objets {colonne: valeur} (au lieu du format colonnaire de fetchTable) - utilisé par la
  // résolution "match"/"singleton" des règles de liaison, qui compare plusieurs lignes à la fois, contrairement à fetchRowById.
  async function fetchTableRows(tableId) {
    // Pendant un rendu, les lignes sont construites une fois par table (readTable partage déjà la lecture) : les appelants ne font que chercher,
    // filtrer ou trier une copie (tableOrder), jamais modifier une ligne.
    const pass = _readPass;
    if (!pass) return restrictedRows(tableId, rowsOf(await readTable(tableId)));
    if (!pass.rows.has(tableId)) {
      const built = readTable(tableId).then(rowsOf);
      built.catch(() => { if (pass.rows.get(tableId) === built) pass.rows.delete(tableId); });
      pass.rows.set(tableId, built);
    }
    return restrictedRows(tableId, (await pass.rows.get(tableId)).slice());
  }
  // Les lignes qu'un rendu a le droit de lire d'une table (consigne GFS 123, `fabriquer`) : Calendrier+ demande « l'agenda du mois » en donnant les événements de la période, et la boucle du modèle sur « Calendrier_Events » ne doit
  // parcourir que ceux-là - pas tous les événements de l'agenda, qu'une lecture de la table entière donnerait. `restrictRows({ Table: [identifiants de ligne] })` borne, tant qu'elle dure, ce que `fetchTableRows` rend de ces tables
  // (la table principale d'un rendu, lue par `fetchRowById`, n'est jamais bornée) ; elle rend de quoi la lever. Deux restrictions ouvertes à la fois se recoupent ; une table qu'aucune ne nomme est lue en entier.
  const _rowRestrictions = new Set();
  function restrictRows(byTable) {
    const scope = new Map();
    Object.keys(byTable || {}).forEach((tableId) => { scope.set(tableId, new Set(byTable[tableId])); });
    _rowRestrictions.add(scope);
    return () => { _rowRestrictions.delete(scope); };
  }
  function restrictedRows(tableId, rows) {
    if (_rowRestrictions.size === 0) return rows;
    let kept = rows;
    _rowRestrictions.forEach((scope) => { const ids = scope.get(tableId); if (ids) kept = kept.filter(row => ids.has(row.id)); });
    return kept;
  }
  // Les lignes d'une lecture colonnaire (fetchTable) : un objet par ligne, marqué brut comme celles de fetchTableRows - pour qui lit une table lui-même (js/mention.js).
  function rowsOf(data) {
    const ids = data && data.id ? data.id : [];
    const rows = [];
    for (let i = 0; i < ids.length; i++) {
      const row = {};
      for (const key of Object.keys(data)) row[key] = data[key][i];
      _rawRows.add(row);
      rows.push(row);
    }
    return rows;
  }

  // Table de bookkeeping stockant, pour chaque table cible référencée via # depuis une autre table, comment en trouver la bonne ligne : "singleton"
  // (une seule ligne pertinente) ou "match" (comparer ColonneCible à ColonneSource, "id" désignant l'identifiant de ligne Grist). Une ligne par couple
  // « table de la page (TableSource), table cible (TableCible) » : ColonneSource est une colonne de la table de la page. Une ligne sans TableSource est
  // le lien commun à toutes les tables, celui d'avant cette colonne, qui sert de repli aux tables qui n'ont pas le leur. Créée à la volée au 1er besoin ;
  // la colonne TableSource n'est ajoutée qu'au premier lien propre à une table (ensureLinkSourceColumn), jamais à la lecture.
  async function ensureLinksTableExists() {
    const tables = await listAllTablesCached();
    try {
      await addTableIfMissing(tables, LINKS_TABLE_NAME, [
        { id: 'TargetTable', type: 'Text' },
        { id: 'Mode', type: 'Text' },
        { id: 'TargetColumn', type: 'Text' },
        { id: 'SourceColumn', type: 'Text' },
      ]);
    } catch (e) {
      if (isTablesDeclined(e)) throw e; // la personne refuse la table : l'appelant s'arrête (lire ne demande rien, enregistrer une règle s'interrompt)
      console.error('[GristAPI] Erreur création table de liaison', e);
    }
  }

  const LINK_SOURCE_COLUMN = 'SourceTable';
  const linkPairKey = (tableCible, tableSource) => tableCible + '\u0000' + (tableSource || '');

  async function loadLinkRules() {
    try { await ensureLinksTableExists(); }
    catch (e) {
      if (!isTablesDeclined(e)) throw e;
      _linkRulesByPair = {}; // pas de table, donc aucune règle : rien à lire
      return;
    }
    _linkRulesByPair = {};
    try {
      const linksData = await SchemaColumns.docApi.fetchTable(LINKS_TABLE_NAME);
      const ids = linksData && linksData.id ? linksData.id : [];
      for (let i = 0; i < ids.length; i++) {
        // Une table créée avant la colonne TableSource, ou une ligne qui l'a vide, ne porte que le lien commun à toutes les tables.
        const tableSource = (linksData[LINK_SOURCE_COLUMN] && linksData[LINK_SOURCE_COLUMN][i]) || '';
        _linkRulesByPair[linkPairKey(linksData.TargetTable[i], tableSource)] = {
          id: linksData.id[i],
          tableCible: linksData.TargetTable[i],
          tableSource,
          mode: linksData.Mode[i],
          colonneCible: linksData.TargetColumn[i],
          colonneSource: linksData.SourceColumn[i]
        };
      }
    } catch (e) {
      console.warn('[GristAPI] loadLinkRules: échec de lecture', e);
    }
  }

  // Une règle « match » lit, dans la ligne de la page, la colonne `colonneSource` : quand la table de la page n'a pas cette colonne, la règle n'a rien à y lire et
  // ne s'applique pas à cette page. Un lien commun écrit avant les liens propres à une table, ou pour une autre page, masquait sinon la colonne Référence qui relie
  // vraiment les deux tables : des champs vides, sans un mot (consigne 038 de GFS). La règle reste telle quelle dans « Tables liées » (getAllLinkRules, findLinkRule),
  // seule sa portée change. L'identifiant de ligne (« Auto », `id`) et la règle « singleton » ne lisent aucune colonne de la page : ils s'appliquent à toute page.
  // Tant que le schéma de la page n'est pas lu (métadonnées illisibles, table pas encore connue), la règle s'applique comme avant.
  // La colonne source peut être un chemin de références (« Personne.Structure » : la colonne Structure de la ligne de l'annuaire que désigne Personne, comme une bulle
  // #Badge.Personne.Structure) : la règle s'applique tant que chaque maillon existe encore. Une copie plus ancienne de l'app ne connaît pas ces chemins : la colonne
  // « Personne.Structure » n'est pas une colonne de la page pour elle, la règle ne s'y applique pas (la colonne Référence de la page, sinon la bulle orange).
  function linkRuleApplies(rule, page) {
    if (!rule || rule.mode !== 'match' || rule.colonneSource === 'id') return !!rule;
    const columns = page && _columnTypesByTable[page];
    if (String(rule.colonneSource).indexOf('.') !== -1) return !columns || !!resolveColumnPath(page, rule.colonneSource);
    return !columns || Object.prototype.hasOwnProperty.call(columns, rule.colonneSource);
  }

  // Le lien à suivre pour lire `tableId` depuis `pageTable` (la table de la page du moment quand on ne la donne pas) : celui de ce couple, sinon le lien
  // commun à toutes les tables, pourvu que sa colonne source soit une colonne de la table de la page (linkRuleApplies) ; null s'il n'y en a aucun.
  function getLinkRule(tableId, pageTable) {
    const page = pageTable == null ? getCurrentTableId() : pageTable;
    const own = page && _linkRulesByPair[linkPairKey(tableId, page)];
    if (own && linkRuleApplies(own, page)) return own;
    const shared = _linkRulesByPair[linkPairKey(tableId, '')];
    return shared && linkRuleApplies(shared, page) ? shared : null;
  }

  // Le lien réglé pour ce couple exactement, sans repli sur le lien commun (`tableSource` vide : le lien commun lui-même).
  function findLinkRule(tableCible, tableSource) { return _linkRulesByPair[linkPairKey(tableCible, tableSource)] || null; }

  function getAllLinkRules() {
    return Object.keys(_linkRulesByPair).map(key => Object.assign({}, _linkRulesByPair[key]));
  }

  // La colonne TableSource, ajoutée à la table des liens d'un document qui l'a créée sans elle. Au premier lien propre à une table seulement : lire
  // n'écrit rien, et un compte en lecture seule n'a rien à migrer. Un seul essai à la fois (deux appels qui se chevauchent liraient tous deux la colonne
  // absente, puis la poseraient deux fois : Grist nommerait la seconde « TableSource2 ») ; un échec se retente au lien suivant.
  let _linkSourceColumn = null;
  function ensureLinkSourceColumn() {
    if (!_linkSourceColumn) {
      _linkSourceColumn = (async () => {
        const linksData = await SchemaColumns.docApi.fetchTable(LINKS_TABLE_NAME);
        if (linksData && LINK_SOURCE_COLUMN in linksData) return;
        await SchemaColumns.docApi.applyUserActions([['AddVisibleColumn', LINKS_TABLE_NAME, LINK_SOURCE_COLUMN, { type: 'Text', isFormula: false }]]);
      })();
      _linkSourceColumn.catch(() => { _linkSourceColumn = null; });
    }
    return _linkSourceColumn;
  }

  // Upsert (un seul lien par couple) - écrase le précédent si l'utilisateur reconfigure un couple déjà lié (depuis le panneau de gestion, ou en
  // réinsérant la variable après une modification de schéma). `rule.tableSource` : la table de la page pour laquelle le lien est réglé ; absent ou vide,
  // c'est le lien commun à toutes les tables. Un compte qui ne peut pas poser la colonne TableSource (pas le droit de modifier la structure du
  // document) enregistre quand même le premier lien d'une table liée, pour toutes les tables comme avant : il n'écrase rien. Pour une table liée qui a
  // déjà un lien, l'erreur remonte plutôt que d'écraser celui d'une autre table.
  async function saveLinkRule(tableCible, rule) {
    await ensureLinksTableExists();
    let tableSource = rule.tableSource || '';
    if (tableSource) {
      try { await ensureLinkSourceColumn(); }
      catch (e) {
        if (Object.keys(_linkRulesByPair).some(key => _linkRulesByPair[key].tableCible === tableCible)) throw e;
        tableSource = '';
      }
    }
    const columns = {
      TargetTable: tableCible,
      Mode: rule.mode,
      TargetColumn: rule.mode === 'match' ? (rule.colonneCible || '') : '',
      SourceColumn: rule.mode === 'match' ? (rule.colonneSource || '') : ''
    };
    if (tableSource) columns[LINK_SOURCE_COLUMN] = tableSource;
    const key = linkPairKey(tableCible, tableSource);
    const existing = _linkRulesByPair[key];
    let id;
    if (existing) {
      await SchemaColumns.docApi.applyUserActions([['UpdateRecord', LINKS_TABLE_NAME, existing.id, columns]]);
      id = existing.id;
    } else {
      const result = await SchemaColumns.docApi.applyUserActions([['AddRecord', LINKS_TABLE_NAME, null, columns]]);
      id = result.retValues[0];
    }
    _linkRulesByPair[key] = { id, tableCible, tableSource, mode: columns.Mode, colonneCible: columns.TargetColumn, colonneSource: columns.SourceColumn };
  }

  // Retire le lien d'un couple (`tableSource` vide : le lien commun). Sans `tableSource`, tous les liens de `tableCible`.
  async function deleteLinkRule(tableCible, tableSource) {
    const keys = tableSource === undefined
      ? Object.keys(_linkRulesByPair).filter(key => _linkRulesByPair[key].tableCible === tableCible)
      : [linkPairKey(tableCible, tableSource)].filter(key => _linkRulesByPair[key]);
    if (!keys.length) return;
    await SchemaColumns.docApi.applyUserActions(keys.map(key => ['RemoveRecord', LINKS_TABLE_NAME, _linkRulesByPair[key].id]));
    keys.forEach(key => { delete _linkRulesByPair[key]; });
  }

  // Sur certaines instances Grist auto-hébergées (APP_HOME_URL mal configuré), getAccessToken() renvoie un baseUrl dont l'hôte interne est
  // injoignable (ex. 0.0.0.0) : on reprend l'origine de document.referrer, la page Grist qui embarque ce widget en iframe.
  function fixBaseUrl(baseUrl) {
    try {
      const url = new URL(baseUrl);
      if (['0.0.0.0', 'localhost', '127.0.0.1'].includes(url.hostname) && document.referrer) {
        const ref = new URL(document.referrer);
        url.protocol = ref.protocol;
        url.hostname = ref.hostname;
        url.port = ref.port;
        return url.toString().replace(/\/$/, '');
      }
    } catch (e) {
      console.warn('[GristAPI] fixBaseUrl: impossible d’analyser', baseUrl, e);
    }
    return baseUrl;
  }

  // Jeton d'accès court terme (quelques minutes) réutilisé pour télécharger des pièces jointes, avec une marge de sécurité avant expiration. En
  // lecture seule : ce jeton ne sert qu'à LIRE des pièces jointes, et un jeton capable d'écrire serait un risque inutile s'il sortait du widget. L'envoi
  // d'un PDF en pièce jointe a son propre jeton, demandé à chaque export et jamais gardé (getWriteAccess).
  // Une seule demande de jeton à la fois : celui qui la demande pendant qu'une autre est en route (l'aperçu du démarrage, js/early-preview.js, la lance avant la lecture de la table des modèles) attend la même réponse
  // au lieu d'en poser une seconde, que Grist ne traiterait qu'APRÈS cette lecture de plusieurs secondes.
  let _tokenPending = null;
  async function getAccessTokenCached() {
    const now = Date.now();
    if (_tokenCache && _tokenCache.expiresAt - now > 15000) return _tokenCache;
    if (!_tokenPending) {
      _tokenPending = (async () => {
        const info = await grist.docApi.getAccessToken({ readOnly: true });
        const baseUrl = fixBaseUrl(info.baseUrl);
        if (baseUrl !== info.baseUrl) console.warn('[GristAPI] baseUrl corrigé:', info.baseUrl, '->', baseUrl);
        // `rawBaseUrl` : l'adresse telle que Grist la donne, avant fixBaseUrl : la clé du document de js/autosave-cut.js la lit ici (15/12 : un appel de plus à l'hôte de Grist fait la queue derrière ses autres appels)
        _tokenCache = { token: info.token, baseUrl, rawBaseUrl: info.baseUrl, expiresAt: now + (info.ttlMsecs || 120000) };
        // La politique de la page ne peut pas nommer le serveur de Grist (chaque instance a le sien) : elle ouvre `https:` pour les pièces jointes et la lecture légère. Maintenant que son adresse est connue, une seconde
        // balise la referme à cette seule origine (js/csp-narrow.js : une fois par page, sans effet pour une adresse qui n'est pas une origine https simple).
        try { if (typeof CspNarrow !== 'undefined') CspNarrow.toGristServer(new URL(baseUrl).origin); } catch (e) { /* la politique reste telle qu'index.html l'écrit */ }
        return _tokenCache;
      })();
      const forget = () => { _tokenPending = null; };
      _tokenPending.then(forget, forget);
    }
    return _tokenPending;
  }
  // Le jeton en lecture seule demandé tout de suite, pour qu'il parte AVANT une grosse lecture (Grist traite ses appels dans l'ordre : un appel posé pendant la lecture de la table des modèles attend sa fin). Ne lève jamais : null
  // quand Grist n'en donne pas.
  function prefetchAccessToken() {
    try { return getAccessTokenCached().catch(() => null); } catch (e) { return Promise.resolve(null); }
  }

  // Une lecture SQL « légère » du document, par l'adresse de son interface de programmation : de quoi lire les noms, les dates et les longueurs des modèles sans leur texte (le rapport de fluidité la sonde,
  // js/perf-trace.js:probeLight, 23/11 ; la table des modèles se lit sinon en entier par fetchTable, contenus compris). Le jeton est celui de lecture seule des pièces jointes (getAccessTokenCached) ; la demande
  // est un GET simple (ni corps ni en-tête particulier : pas de pré-requête CORS) ; elle ne peut rien écrire. Rend les lignes, des objets { colonne: valeur } aux valeurs brutes de SQLite (un booléen y est 0 ou 1,
  // une date des secondes). Lève une erreur dont `reason` dit pourquoi : 'jeton' (Grist n'en donne pas), 'réseau' (hors ligne, CORS, politique de GFS), 'http' (avec `status` : droits, instance sans cette
  // interface), 'délai', 'forme' (réponse sans `records`). Rien ne dépend d'elle : celui qui l'appelle sait toujours lire autrement.
  // `access` 'write' : avec le jeton qui peut ÉCRIRE (getWriteAccess, jamais gardé) au lieu de celui de lecture seule ; le seul appelant est lightQuery, au refus du premier (voir plus bas), pour le SQL d'un document à règles d'accès.
  // La demande reste un GET de lecture : le jeton qui peut écrire ne sert ici qu'à passer le contrôle « peut tout copier » de Grist, rien ne s'écrit.
  async function lightGet(path, timeoutMs, kind, access) {
    const fail = (reason, extra) => Object.assign(new Error('lightGet : ' + reason), { reason }, extra);
    // Le rapport de fluidité (js/perf-trace.js, temporaire) compte chaque lecture au moment où elle part, dans la phase du moment (ouverture, repos, enregistrement, gestes) : `kind` dit laquelle.
    if (typeof PerfTrace !== 'undefined' && typeof PerfTrace.noteRead === 'function') PerfTrace.noteRead(kind);
    let info;
    try { info = access === 'write' ? await getWriteAccess() : await getAccessTokenCached(); } catch (e) { throw fail('jeton'); }
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs || 8000) : 0;
    try {
      let response;
      try {
        response = await fetch(info.baseUrl + path + (path.indexOf('?') === -1 ? '?' : '&') + 'auth=' + encodeURIComponent(info.token), { method: 'GET', credentials: 'omit', signal: controller ? controller.signal : undefined });
      } catch (e) { throw fail(e && e.name === 'AbortError' ? 'délai' : 'réseau'); }
      if (!response.ok) {
        // Ce que Grist dit de son refus (« {"error": …} ») : quelques mots, pour le rapport de fluidité ; jamais l'adresse (elle porte le jeton).
        let detail = '';
        try { detail = (await response.text()).replace(/\s+/g, ' ').slice(0, 160); } catch (e) { /* corps illisible */ }
        throw fail('http', { status: response.status, detail });
      }
      let text;
      try { text = await response.text(); } catch (e) { throw fail(e && e.name === 'AbortError' ? 'délai' : 'forme'); }
      let body;
      const parseStart = performance.now();
      try { body = JSON.parse(text); } catch (e) { throw fail('forme'); }
      return { body, bytes: text.length, parseMs: Math.round(performance.now() - parseStart) };
    } finally { clearTimeout(timer); }
  }
  // LE SQL D'UN DOCUMENT À RÈGLES D'ACCÈS (consigne 103 de GFS, faits vérifiés 43 et 173 ; choix du porteur le 26/11 : « Oui, comme GFS »). Grist ne rend le SQL qu'à qui « peut tout copier » : un document qui a des règles d'accès le refuse (403) au
  // jeton de lecture seule, même à son propriétaire ; il le laisse au jeton qui peut écrire, entre les mains d'un propriétaire (un éditeur ou un lecteur n'a ce droit avec aucun jeton : 403 aux deux). Sans cela la liste des modèles se lit
  // en entier (mesuré par GFS sur un document de 120 Mo : 7,5 s par la lecture entière, 1,9 s par le SQL). Comme GFS (js/broker/sql-gate.js) : le jeton de lecture seule d'abord ; refusé (403), UNE seconde demande avec le jeton qui peut écrire. Passé : ce document est appris
  // 'write' (getSqlAccess) et les demandes suivantes partent tout de suite avec lui, un jeton neuf à chaque fois et jamais gardé (getWriteAccess) ; refusé à son tour : rien n'est appris, l'erreur est celle de ce second essai (403 ou 'jeton', un
  // refus que l'appelant tient pour définitif, comme le premier). Jamais dans GFS : son courtier ne donne à l'app qu'un jeton de lecture seule (manifeste, `jeton.lectureSeule`), le jeton demandé y serait refusé comme l'autre ; et jamais pour un
  // document ouvert en lecture seule (compte Lecteur : refusé aux deux, la demande serait pour rien). Les lectures REST (lightRecords) n'ont pas ce contrôle : elles gardent le jeton de lecture seule.
  let _sqlAccess = 'read';
  function sqlWriteAllowed() {
    if (typeof GfsLink !== 'undefined' && GfsLink && GfsLink.hosted) return false;
    return !isDocumentReadOnly();
  }
  // 'read' (le jeton de lecture seule suffit, ou rien d'autre n'est appris) ou 'write' (ce document ne rend le SQL qu'au jeton qui peut écrire) : pour le rapport de fluidité et les essais.
  function getSqlAccess() { return _sqlAccess; }
  async function lightQuery(sql, timeoutMs) {
    const path = '/sql?q=' + encodeURIComponent(sql);
    let answer;
    if (_sqlAccess === 'write' && sqlWriteAllowed()) {
      try { answer = await lightGet(path, timeoutMs, 'sql', 'write'); } catch (error) {
        // Les droits ont changé (le jeton n'est plus donné, ou le SQL refusé à celui-là) : la prochaine demande repart du jeton de lecture seule.
        if (error && (error.reason === 'jeton' || (error.reason === 'http' && error.status === 403))) _sqlAccess = 'read';
        throw error;
      }
    } else {
      try { answer = await lightGet(path, timeoutMs, 'sql'); } catch (error) {
        if (!error || error.reason !== 'http' || error.status !== 403 || !sqlWriteAllowed()) throw error;
        answer = await lightGet(path, timeoutMs, 'sql', 'write');
        _sqlAccess = 'write';
      }
    }
    const body = answer.body;
    if (!body || !Array.isArray(body.records)) throw Object.assign(new Error('lightQuery : forme'), { reason: 'forme' });
    return body.records.map(record => (record && record.fields) || {});
  }
  // Les lignes d'une table par l'interface REST (`/tables/<table>/records`), au jeton en lecture seule, sans passer par la lecture complète du module de Grist : `ids` les restreint à ces numéros de ligne (le filtre de Grist). Rend
  // { records: [{ id, fields }], bytes }. Lecture seule, une seule demande ; refusée ou illisible : la même erreur que lightQuery (reason, status, detail).
  // `ids` absent (null) : TOUTES les lignes de la table, sans limite (le rapport de fluidité mesure ce que coûterait lire la table des modèles par là plutôt que par fetchTable) ; `parseMs` : ce que le décodage du texte a pris à la page.
  // `only` : d'autres colonnes que le filtre de Grist impose en plus du numéro de ligne (`{ TemplateType: ['document', ''] }` : la ligne n'est rendue que si elle est de ce type, sans que son texte soit envoyé sinon).
  async function lightRecords(table, ids, timeoutMs, only) {
    const some = Array.isArray(ids);
    // `ids` nul avec `only` : les lignes dont ces colonnes ont ces valeurs (la ligne des réglages du document, js/early-open.js) ; sans l'un ni l'autre, la table entière.
    const byColumns = !some && only && Object.keys(only).length ? only : null;
    const query = some ? '?limit=' + ids.length + '&filter=' + encodeURIComponent(JSON.stringify(Object.assign({ id: ids }, only || {})))
      : (byColumns ? '?filter=' + encodeURIComponent(JSON.stringify(byColumns)) : '');
    const { body, bytes, parseMs } = await lightGet('/tables/' + encodeURIComponent(table) + '/records' + query, timeoutMs, some || byColumns ? 'lignes' : 'entiere');
    if (!body || !Array.isArray(body.records)) throw Object.assign(new Error('lightRecords : forme'), { reason: 'forme' });
    return { records: body.records, bytes, parseMs };
  }

  // L'hôte de l'instance de Grist qui sert le document (`grist.numerique.gouv.fr`, `docs.getgrist.com`...), en minuscules : celui de l'adresse de l'interface de programmation que donne le jeton d'accès. '' quand Grist ne
  // donne pas d'adresse lisible (jeton refusé, adresse sans hôte) ; ne lève jamais. Un constat, pas une preuve : js/state-mode.js s'en sert pour avertir, jamais pour autoriser.
  async function getInstanceHost() {
    try { return new URL((await getAccessTokenCached()).baseUrl).hostname.toLowerCase(); } catch (e) { return ''; }
  }

  // L'origine (schéma, hôte, port) du serveur de Grist qui sert le document : celle de l'adresse de l'interface que donne le jeton d'accès, '' quand Grist ne donne rien de lisible ; ne lève jamais.
  // Les pièces jointes viennent de là, et d'aucun autre site : js/external-images.js (mayRead) s'en sert pour ne laisser lire que cette adresse-là parmi celles du web (24/11 : plus aucun appel vers un
  // autre site). Jamais devinée d'après l'adresse d'une image.
  async function getServerOrigin() {
    try { return new URL((await getAccessTokenCached()).baseUrl).origin; } catch (e) { return ''; }
  }

  // Un jeton d'accès capable d'ÉCRIRE, pour envoyer un fichier en pièce jointe (js/row-attachment.js) : { token, baseUrl, expiresAt }. Le seul de tout le widget qui puisse écrire par l'adresse de l'interface de
  // programmation. Il n'est JAMAIS gardé ici : pas de cache comme getAccessTokenCached (un jeton capable d'écrire ne reste pas en mémoire plus longtemps que l'export qui l'a demandé), l'appelant le tient pour la
  // durée d'un export et le jette à la fin ; un export plus long que `expiresAt` en redemande un autre. Rejette quand Grist refuse d'en donner un. Un seul autre appelant, hors GFS : js/names-update.js, pour
  // prouver que la personne est propriétaire du document avant la fenêtre de mise à jour des noms (un `GET /webhooks`, que Grist ne rend qu'aux propriétaires : rien n'est écrit, le jeton est jeté avec la réponse).
  async function getWriteAccess() {
    const info = await grist.docApi.getAccessToken({ readOnly: false });
    return { token: info.token, baseUrl: fixBaseUrl(info.baseUrl), expiresAt: Date.now() + (info.ttlMsecs || 120000) };
  }

  // L'identifiant d'une pièce jointe de Grist est un numéro de ligne : des chiffres, rien d'autre. Un modèle écrit `data-attachment-id` comme il
  // veut ; tout ce qui n'est pas un numéro (`..`, `/`, `?`, `#`, `@`...) est refusé ici, avant de se glisser dans le chemin de l'adresse. '' :
  // refusé.
  function attachmentIdOf(value) {
    if (!value || (typeof value !== 'number' && typeof value !== 'string')) return '';
    const id = String(value).trim();
    return /^\d+$/.test(id) ? id : '';
  }

  // L'adresse de téléchargement d'une pièce jointe, ou '' quand il n'y en a pas : pas d'identifiant, ou un identifiant refusé (aucun jeton n'est
  // alors demandé).
  async function getAttachmentDownloadUrl(attachmentId) {
    const id = attachmentIdOf(attachmentId);
    if (!id) return '';
    const info = await getAccessTokenCached();
    return `${info.baseUrl}/attachments/${id}/download?auth=${info.token}`;
  }

  // Ce que Grist sait de ces pièces jointes (sa table interne _grist_Attachments : le nom du fichier, son type MIME, son extension, les dimensions d'une image) : une Map
  // « numéro → { fileName, fileType, isImage } » pour celles qu'elle connaît. Pour savoir, avant de dessiner une image, si la pièce jointe en est une : un PDF ou un Word n'en est pas
  // une, la Lecture et les exports écrivent alors son nom (js/reader-mode.js:attachmentNotice). Une pièce jointe est une image quand Grist lui donne un type « image/… »
  // ou des dimensions, ou à défaut une extension d'image. Table illisible (accès, réseau) : la Map est vide - toute pièce jointe est alors tenue pour une image, comme avant.
  const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp', '.avif', '.ico', '.heic', '.heif', '.tif', '.tiff'];
  async function getAttachmentInfos(ids) {
    const infos = new Map();
    const wanted = new Set((ids || []).map(Number));
    if (!wanted.size) return infos;
    try {
      const table = await readTable('_grist_Attachments');
      (table.id || []).forEach((id, index) => {
        if (!wanted.has(Number(id))) return;
        const at = column => (table[column] ? table[column][index] : undefined);
        const type = String(at('fileType') || '').toLowerCase();
        const extension = String(at('fileExt') || '').toLowerCase();
        const name = String(at('fileName') || '');
        const dotted = extension ? (extension.charAt(0) === '.' ? extension : '.' + extension) : (name.lastIndexOf('.') !== -1 ? name.slice(name.lastIndexOf('.')).toLowerCase() : '');
        const isImage = type.indexOf('image/') === 0 || Number(at('imageWidth')) > 0 || (!type && IMAGE_EXTENSIONS.indexOf(dotted) !== -1);
        infos.set(Number(id), { fileName: name, fileType: type, isImage });
      });
    } catch (e) { console.warn('[GristAPI] getAttachmentInfos: _grist_Attachments illisible, toute pièce jointe est tenue pour une image', e); }
    return infos;
  }

  // Email et nom de la personne (chips #Variable) : le jeton de getAccessTokenCached() renvoie toujours « anon@getgrist.com » (identité scopée au
  // document, pas à la session navigateur). Contournement : une formule déclenchée sur `user.Email`, dans une table interne dédiée, attribue la vraie
  // valeur (ligne ajoutée puis retirée). `user.Name` se lit de la même ligne, dans une seconde colonne ajoutée à la première demande de nom
  // (sandbox/grist/user.py de grist-core : `Name` comme `Email` ; GranularAccess.ts:getUser : le nom du profil Grist, à défaut la partie de l'adresse
  // avant le @, ou null pour un compte sans nom).
  // Quand GFS héberge l'app et connaît l'adresse (consignes 094 et 095 : `identite` du contexte, js/gfs-link.js), c'est elle qui sert : l'ouverture n'écrit plus de ligne dans la table-sonde. La sonde reste le repli (seule, GFS qui
  // ne la donne pas, qui ne la connaît pas encore ou à qui l'app n'a pas la permission `identite`) et le SEUL chemin du nom : GFS ne donne que l'adresse.
  function gfsEmailNow() {
    try {
      const identity = typeof GfsLink !== 'undefined' && GfsLink.hosted ? GfsLink.identity() : null;
      return identity && identity.email ? identity.email : null;
    } catch (e) { return null; }
  }
  // Attend le contexte de GFS (ses 5 secondes au plus, que le démarrage attend déjà) : l'ouverture demande l'adresse avant qu'il n'arrive et passerait sinon par la sonde pour rien. Seule, rien à attendre. Ne rejette jamais.
  async function emailFromGfs() {
    if (typeof GfsLink === 'undefined' || !GfsLink.hosted) return null;
    try { await GfsLink.ready; } catch (e) { /* `ready` ne rejette jamais ; au cas où, la sonde prend le relais */ }
    return gfsEmailNow();
  }
  async function ensureUserProbeTable() {
    await addTableIfMissing(await listAllTablesCached(), USER_PROBE_TABLE_NAME, [
      // recalcWhen:0 = RecalcWhen.DEFAULT (nouvelles lignes ou changement de recalcDeps) ; recalcDeps:null car seule la création de ligne doit
      // déclencher le calcul.
      { id: 'Email', type: 'Text', isFormula: false, formula: 'user.Email', recalcWhen: 0, recalcDeps: null },
    ]);
  }
  // Une lecture de la sonde : la ligne que les formules déclenchées viennent de remplir (Email, et Name si sa colonne existe). Les demandes qui se
  // chevauchent n'en font qu'une - plusieurs chips d'un même rendu, Email et Nom ensemble : deux cycles en parallèle sur un document sans table-sonde
  // auraient créé la table deux fois.
  let _userProbeRead = null;
  function probeUserRow() {
    // La sonde écrit une ligne : un compte Lecteur ne le peut pas, la tenter ne ferait que fabriquer un refus (js/access-rights.js : un Lecteur n'est pas
    // identifié, et ne cherche pas à l'être).
    if (isDocumentReadOnly()) return Promise.reject(new Error('document ouvert en lecture seule : identification impossible'));
    if (!_userProbeRead) {
      _userProbeRead = readUserProbeRow();
      const done = () => { _userProbeRead = null; };
      _userProbeRead.then(done, done);
    }
    return _userProbeRead;
  }
  async function readUserProbeRow() {
    await ensureUserProbeTable();
    const addResult = await grist.docApi.applyUserActions([['AddRecord', USER_PROBE_TABLE_NAME, null, {}]]);
    const rowId = addResult && addResult.retValues && addResult.retValues[0];
    if (rowId == null) throw new Error('AddRecord sur ' + USER_PROBE_TABLE_NAME + ' n’a renvoyé aucun id de ligne');
    try {
      return await fetchRowById(USER_PROBE_TABLE_NAME, rowId, true);
    } finally {
      // Nettoyage best-effort - une ligne orpheline ici n'est pas grave (la table reste de toute façon interne/invisible), mais mieux vaut ne rien
      // laisser trainer à chaque appel.
      grist.docApi.applyUserActions([['RemoveRecord', USER_PROBE_TABLE_NAME, rowId]]).catch(() => {});
    }
  }
  let _userEmailCache = null;
  async function getCurrentUserEmail() {
    if (_userEmailCache) return _userEmailCache;
    const given = await emailFromGfs();
    // Une lecture partie pendant l'attente a pu poser l'adresse : la première gardée reste (la casse de GFS comme celle de Grist se comparent en minuscules, mais ne se mélangent pas dans une session).
    if (_userEmailCache) return _userEmailCache;
    if (given) { _userEmailCache = given; return given; }
    const row = await probeUserRow();
    const email = row && row.Email;
    if (!email) throw new Error('la formule déclenchée user.Email n’a renvoyé aucune valeur');
    rememberUserRow(row);
    return email;
  }

  // Nom de la personne : null tant qu'il n'est pas lu, '' quand Grist n'en donne aucun (une réponse comme une autre, gardée pour la session). Une
  // lecture qui échoue n'est pas gardée.
  let _userNameCache = null;
  let _userNameRead = null;
  // Le nom que porte une ligne de la sonde : null si elle n'a pas la colonne `Name` (table-sonde d'avant la chip Nom), sinon le texte sans espaces
  // autour - '' pour un compte sans nom ou une formule en erreur (une valeur qui n'est pas du texte).
  function userNameOf(row) {
    if (!row || !('Name' in row)) return null;
    return typeof row.Name === 'string' ? row.Name.trim() : '';
  }
  // Une ligne lue donne les deux : l'email et, si la ligne a sa colonne, le nom sont gardés pour la session - la chip qui demande l'autre ensuite n'a
  // rien à relire.
  function rememberUserRow(row) {
    if (row && row.Email && !_userEmailCache) _userEmailCache = row.Email;
    const name = userNameOf(row);
    if (name !== null) _userNameCache = name;
  }
  // Ce que la session sait déjà de la personne devant l'écran : { email, name }, '' pour ce qui n'est pas lu. Ne lit ni n'écrit rien (jamais de passage par la table-sonde) : l'enregistrement d'un
  // modèle s'en sert pour dire qui l'a écrit (colonne « Modifié par ») sans rien ajouter à ses écritures.
  function peekCurrentUser() { return { email: _userEmailCache || gfsEmailNow() || '', name: _userNameCache || '' }; }
  async function getCurrentUserName() {
    if (_userNameCache !== null) return _userNameCache;
    if (!_userNameRead) {
      _userNameRead = readUserName();
      const done = () => { _userNameRead = null; };
      _userNameRead.then(done, done);
    }
    return _userNameRead;
  }
  async function readUserName() {
    let row = await probeUserRow();
    if (!row) throw new Error('la ligne ajoutée à ' + USER_PROBE_TABLE_NAME + ' est introuvable');
    if (userNameOf(row) === null) {
      // Table-sonde d'avant la chip Nom : sa colonne s'ajoute une fois pour toutes (la ligne qu'on vient de lire ne l'avait pas, donc aucun id pris :
      // AddColumn renommerait sinon), puis une ligne neuve la remplit. Lue hors du partage de probeUserRow : une lecture déjà partie a pu être écrite
      // avant la colonne.
      await grist.docApi.applyUserActions([['AddColumn', USER_PROBE_TABLE_NAME, 'Name', { type: 'Text', isFormula: false, formula: 'user.Name', recalcWhen: 0, recalcDeps: null }]]);
      row = await readUserProbeRow();
    }
    const name = userNameOf(row);
    if (name === null) throw new Error('la colonne Name de ' + USER_PROBE_TABLE_NAME + ' reste absente après son ajout');
    rememberUserRow(row);
    return name;
  }

  // Rafraîchit le src des images de pièces jointes dans un DOM donné : le jeton d'accès expire après quelques minutes, donc le src ne doit jamais
  // être conservé tel quel dans le HTML enregistré — seul data-attachment-id est persistant.
  async function hydrateAttachmentImages(root) {
    if (!root || !root.querySelectorAll) return;
    const images = Array.from(root.querySelectorAll('img.editor-image[data-source="attachment"][data-attachment-id]'));
    await Promise.all(images.map(async img => {
      const id = img.dataset.attachmentId;
      if (!id) return;
      try {
        const url = await getAttachmentDownloadUrl(id);
        // Un identifiant refusé ne donne aucune adresse : le src de l'image reste ce qu'il est, jamais vidé ni remplacé par une adresse bricolée.
        if (url) img.src = url;
        else console.warn('[GristAPI] hydrateAttachmentImages: identifiant de pièce jointe refusé', id);
      } catch (e) { console.warn('[GristAPI] hydrateAttachmentImages: échec pour', id, e); }
    }));
  }

  async function detectCurrentContext() {
    if (!_currentRecord) {
      console.warn('[GristAPI] detectCurrentContext: pas de record courant.');
      return null;
    }
    if (!_currentTableId) _currentTableId = await detectTableId(_currentMappings, 'detectCurrentContext');
    if (!_currentTableId) return null;
    return { tableId: _currentTableId, record: _currentRecord, mappings: _currentMappings };
  }

  return { rowsOf, init, refreshSchema, refreshColumnTypes, refreshColumnMeta, withReadPass, withSharedReadPass, getTables, getColumns, getVisibleColumns, isHelperColumn, referenceOf, getColumnType, getColumnConditionalRules, getColumnChoices, getColumnLabel, isFormulaColumn, isEmptyColumn, getColumnFormatOptions, getDocumentSettings, getAllVariables, onRecord, getCurrentRecord, getCurrentTableId, getWidgetOptions, onWidgetOptionsChange, createEchoGuard, onWidgetOptionWrite, setWidgetOption, detectTableId, findReferenceColumns, fetchRowById, fetchTableRows, restrictRows, detectCurrentContext, getAttachmentDownloadUrl, getAttachmentInfos, getWriteAccess, getInstanceHost, getServerOrigin, lightQuery, getSqlAccess, lightRecords, prefetchAccessToken, getCurrentUserEmail, getCurrentUserName, peekCurrentUser, hydrateAttachmentImages, getLinkRule, findLinkRule, getAllLinkRules, saveLinkRule, deleteLinkRule, getDisplayColumn, getReferenceColumn, getReferenceValues, isRawRow, resolveColumnPath, tableAtEndOf, stepOf, stepAt, stepToken, getLinkState, onLinkStateChange, getAccessLevel, onAccessLevelChange, ensureTable, setTableConsent, delegateTableConsent, isTablesDeclined, isHostDeclined, isAccessRefusal, noteRefusal, refusalPhrase, refusalKind, lastRefusal, isDocumentReadOnly, isReadOnlyAddress, createWriteQueue, createUserEmailCache, createMemoizedLoad };
})();
