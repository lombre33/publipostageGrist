// Les noms des tables et des colonnes que le widget range dans le document de la personne : tout le code les écrit en anglais, identifiant égal au libellé
// (« Publipostage_Templates », « Content », « Margins »). Ce fichier est le SEUL endroit du code où les noms français d'avant (« Publipostage_Modeles »,
// « Contenu », « DateModif »...) restent écrits : ceux des documents que la bêta et les versions d'avant ont créés, qui les portent encore.
//
// Le widget parle au document par SchemaColumns.docApi, qui a les trois appels dont les modules du widget se servent pour leurs tables (listTables, fetchTable,
// applyUserActions, comme grist.docApi ; getAccessToken et le reste restent à grist.docApi) et traduit au passage, dans les deux sens, les tables et les colonnes de la liste ci-dessous :
//  - listTables et fetchTable rendent les noms anglais, que le document porte les anciens ou les nouveaux ;
//  - applyUserActions reçoit les noms anglais et écrit ceux que le document a : une colonne qui existe sous son ancien nom est écrite sous cet ancien nom, une colonne
//    qui n'existe pas encore est créée sous le nom que dit l'interrupteur (englishOnDisk), avec, sous l'ancien nom, le libellé que l'ancien code lui donnait ;
//  - une table ou une colonne qui n'est pas dans la liste passe telle quelle : les tables de la personne, les métadonnées de Grist, et les deux tables du widget qui
//    s'appelaient déjà en anglais (Publipostage_Direct, Publipostage_UserProbe).
// Le renommage des documents d'avant se fait par la fenêtre commune de mise à jour des noms du kit (consigne 104 de GFS ; js/names-update.js la lance, `migrate` ci-dessous la prépare), JAMAIS en silence (consigne 105) : dès que le
// traducteur apprend qu'une table du widget porte son nom d'avant, il la demande. Elle ne s'ouvre que pour le propriétaire du document, dit « quelques secondes, vos données ne changent pas, seuls les noms changent », envoie UN seul lot (RenameTable,
// RenameColumn, puis le libellé de chaque colonne, qui ne suit pas le renommage dans Grist) que Grist rejoue en entier ou pas du tout, et relit les noms pour le vérifier. Une table que Sync+ utilise (sa colonne `id_sync`) garde son nom d'avant, et
// ses colonnes aussi. Tout ce que la fenêtre ne fait pas (pas propriétaire, compte Lecteur, nom d'arrivée déjà pris, deux jeux de noms à la fois, refus, « Continuer sans mettre à jour ») laisse le document à ses noms d'avant, et le traducteur
// continue de le lire et de l'écrire sous les noms qu'il a : le renommage est une commodité, jamais une condition. Il se demande une fois par page, jamais deux.
// Un renommage venu d'AILLEURS (un autre onglet, une autre personne, une restauration : ce que cette page a lu des noms ne vaut plus ; consigne 104 f de GFS, guide des apps 1.1 point 15) : une lecture ou une écriture de ces tables qui échoue relit
// les noms du document et se relance UNE fois quand ils ont changé (les noms relus décident, pas le texte de l'erreur : grist-static ne rend que « Error ») ; une écriture qui échoue encore dit « Rechargez la page »
// (NamesUpdateBridge.announceStale) et cette page n'écrit plus rien dans ses tables (un lot est rejoué en entier ou pas du tout : rien n'est resté à moitié écrit). Une table ou une colonne qui manque sans que
// aucun nom n'ait changé (supprimée à la main), un refus d'une règle d'accès et la création d'une table gardent l'erreur de Grist, sans relance.
// Deux interrupteurs : englishOnDisk (les noms que prend une table ou une colonne créée, et celui que l'on préfère quand un document porte les deux) et renameDocuments (la fenêtre ci-dessus ; allumé dans le widget tel qu'il est servi).
// Les essais posent `globalThis.__schemaNames` avant le chargement (dev-tests/grist-stub.js, dev-tests/unit-harness.mjs) : 'legacy' éteint les deux (le faux Grist porte les noms d'avant),
// 'english' allume le premier seul, 'migrate' les deux (pour essayer la fenêtre elle-même) ; absent (le widget en vrai), les deux sont allumés.
//
// Pourquoi un traducteur et pas `grist.docApi = ...` : le paquet de Grist (grist-plugin-api.js) exporte `docApi` par un accesseur sans écriture ; on ne peut pas
// le remplacer. Les modules qui lisent ou écrivent les tables du widget passent donc ici ; ce que la personne a dans ses tables passe toujours par grist.docApi.
//
//   SchemaColumns.docApi.listTables() / .fetchTable(table) / .applyUserActions(actions) -> comme grist.docApi, noms anglais
//   SchemaColumns.actualTable(nom anglais) -> le nom que la table a (ou aura) dans le document : page-tree.js le compare aux métadonnées de Grist
//   SchemaColumns.whereIs(table, colonne) -> { table, column, label } : où la colonne est dans CE document, avec les noms que la personne voit dans Grist
//   SchemaColumns.columnIds(table) -> les colonnes de la table sous leurs noms anglais, lues dans les métadonnées de Grist et jamais dans la table (null : le document n'a pas la table)
//   SchemaColumns.columnMap(table) -> { table: son nom réel, columns: Map(nom anglais -> nom réel) }, lue de même : de quoi parler au document sans docApi (une lecture par SQL)
//   SchemaColumns.setEnglishOnDisk(vrai | faux), SchemaColumns.reset() -> l'interrupteur, et l'oubli de ce qui a été lu du document (essais)
//   SchemaColumns.holdNamesWindow(vrai | faux) -> vrai : la fenêtre des noms ne s'ouvre pas (consigne 117 : personne ne la verrait) ; faux : la fenêtre retenue s'offre à la personne. Seul, GfsLink.behind() la retient déjà, depuis l'appel d'un import en coulisse
//     jusqu'à ce que GFS montre l'app (GfsLink.onShown)
//   SchemaColumns.namesUpdateDue() -> Promise<boolean> : une fenêtre de mise à jour des noms attend la personne (à l'écran ou retenue) ; n'en ouvre aucune
const SchemaColumns = (function () {
  // Faux : le document garde (et reçoit) les noms français d'avant. Vrai : les noms anglais.
  const testMode = typeof globalThis !== 'undefined' ? globalThis.__schemaNames : undefined;
  let englishOnDisk = testMode !== 'legacy';
  // Vrai : un document d'avant dont une table du widget porte son nom d'avant passe par la fenêtre commune de mise à jour des noms (migrate ; js/names-update.js, consigne 104 de GFS) : elle renomme ses tables et ses colonnes, avec l'accord de la
  // personne. Faux : il garde ses noms, lus tels quels. Allumé dans le widget tel qu'il est servi et par le mode d'essai « migrate » ; éteint par « legacy » et « english », dont les documents ne doivent rien voir de la fenêtre.
  let renameDocuments = testMode === undefined || testMode === 'migrate';

  // [nom anglais, nom d'avant, libellé que l'ancien code donnait à la colonne en l'ajoutant (absent : celui de Grist, c'est-à-dire l'identifiant)]. Les trois colonnes
  // dont le nom n'a pas changé (HeaderFooter, Margins, Cc) n'avaient que le libellé français.
  const TABLES = [
    {
      id: 'Publipostage_Templates',
      legacyId: 'Publipostage_Modeles',
      columns: [
        ['Name', 'Nom'],
        ['Content', 'Contenu'],
        ['PdfFileName', 'NomFichierPDF'],
        ['ModifiedAt', 'DateModif', 'Dernière modification'],
        ['HeaderFooter', 'HeaderFooter', 'En-tête / pied de page'],
        ['Margins', 'Margins', 'Marges de page'],
        ['IsDefault', 'EstParDefaut', 'Modèle par défaut'],
        ['TemplateType', 'TypeModele', 'Type de modèle'],
        ['To', 'Destinataires', 'Destinataires (À)'],
        ['Cc', 'Cc', 'Copie (Cc)'],
        ['Bcc', 'Cci', 'Copie cachée (Cci)'],
        ['Subject', 'Objet', 'Objet de l\'email'],
        ['Attachments', 'PJ', 'Pièces jointes (PJ)'],
        ['TrackedChanges', 'SuiviModifications', 'Suivi des modifications'],
        ['Token', 'Jeton', 'Identité du modèle'],
        ['ModifiedBy', 'ModifiePar', 'Modifié par'],
        ['PdfPassword', 'MotDePassePdf', 'Mot de passe des PDF protégés'],
        ['LinkedEmail', 'EmailLie', 'Email lié'],
        // La notice du modèle (js/template-notice.js) : née en anglais (rien d'avant à renommer), son nom d'avant est donc le même.
        ['Notice', 'Notice'],
        // Le nombre de propositions de modification en attente du modèle (js/templates.js, consigne 113 de GFS) : née en anglais comme la notice, son nom d'avant est le même.
        ['Proposals', 'Proposals'],
      ],
    },
    {
      id: 'Publipostage_Comments',
      legacyId: 'Publipostage_Commentaires',
      columns: [
        ['TemplateId', 'ModeleId'],
        ['Author', 'Auteur'],
        ['Text', 'Texte'],
        ['CreatedAt', 'CreeLe'],
        ['PdfId', 'LectureId'],
        ['Start', 'Debut'],
        ['End', 'Fin'],
        ['Quote', 'Citation'],
        ['Before', 'Avant'],
        ['After', 'Apres'],
        ['Resolved', 'Resolu'],
      ],
    },
    {
      id: 'Publipostage_Versions',
      legacyId: 'Publipostage_Versions',
      columns: [
        ['Token', 'Jeton'],
        ['Author', 'Auteur'],
        ['Name', 'Nom'],
        ['Kind', 'Genre'],
        ['Data', 'Donnees'],
      ],
    },
    {
      id: 'Publipostage_TemplatePreferences',
      legacyId: 'Publipostage_PreferencesModeles',
      columns: [
        ['User', 'Utilisateur'],
        ['TemplateId', 'ModeleId'],
        ['Pinned', 'Epingle'],
        ['Folder', 'Dossier'],
        ['Collapsed', 'Replie', 'Dossier replié par défaut'],
        ['ExportType', 'TypeExport', 'Type d\'export'],
        ['PdfQuality', 'QualitePdf', 'Qualité du PDF'],
        ['ExportLines', 'LignesExport', 'Lignes exportées'],
      ],
    },
    {
      id: 'Publipostage_Abbreviations',
      legacyId: 'Publipostage_Abreviations',
      columns: [
        ['User', 'Utilisateur'],
        ['Abbreviation', 'Abreviation'],
        ['Text', 'Texte'],
      ],
    },
    {
      id: 'Publipostage_PageFormats',
      legacyId: 'Publipostage_FormatsPage',
      columns: [
        ['Name', 'Nom'],
        ['Width', 'Largeur'],
        ['Height', 'Hauteur'],
      ],
    },
    {
      id: 'Publipostage_TableLinks',
      legacyId: 'Publipostage_LiensTables',
      columns: [
        ['TargetTable', 'TableCible'],
        ['TargetColumn', 'ColonneCible'],
        ['SourceColumn', 'ColonneSource'],
        ['SourceTable', 'TableSource', 'Table de la page'],
      ],
    },
  ];

  const byEnglish = new Map();
  const byLegacy = new Map();
  TABLES.forEach(table => {
    table.pairs = table.columns.map(([id, legacy, legacyLabel]) => ({ id, legacy, legacyLabel }));
    table.byId = new Map(table.pairs.map(pair => [pair.id, pair]));
    byEnglish.set(table.id, table);
    byLegacy.set(table.legacyId, table);
  });

  // Ce qui a été lu du document : les noms réels de ses tables (null : jamais lus) et, pour chaque table de la liste, ses colonnes (lues par fetchTable, ou par les
  // métadonnées de Grist quand une écriture arrive avant toute lecture de la table).
  let tableNames = null;
  let columnsByTable = new Map();
  let namesRead = null;
  // Le nombre de fois que ce qui a été lu du document a été oublié (un renommage, une réunion de tables) : une lecture qui échoue et dont le document a changé depuis se retente.
  let documentEpoch = 0;
  // Vrai dès qu'une écriture de ce widget a échoué DEUX fois sur des noms qui ont changé ailleurs : cette page ne sait plus où ranger ses données, elle n'écrit plus rien dans ses tables jusqu'au rechargement, et la personne le lit.
  let namesChangedElsewhere = false;
  // Un import en coulisse (consigne 117 de GFS) : l'app est cachée derrière l'explorateur, personne ne verrait la fenêtre des noms (contrats 5.4 point 1 : « ne montre rien »). `namesHold` : la fenêtre reste fermée à la demande de l'appelant
  // (holdNamesWindow) ; elle l'est aussi tant que GFS dit l'app cachée (GfsLink.behind). `namesDeferred` : elle était due (la personne peut la faire, il y a des noms à changer) et attend la personne (holdNamesWindow(false), GfsLink.onShown).
  let namesHold = false;
  let namesDeferred = false;
  const behindExplorer = () => typeof GfsLink !== 'undefined' && !!GfsLink && typeof GfsLink.behind === 'function' && GfsLink.behind() === true;
  const holdingNamesWindow = () => namesHold || behindExplorer();

  function real() { return grist.docApi; }

  function setEnglishOnDisk(on) { englishOnDisk = !!on; }
  function setRenameDocuments(on) { renameDocuments = !!on; }
  // Oublie ce qui a été lu du document (le document a changé sous nos pieds : un renommage, une autre fenêtre).
  function forgetDocument() { tableNames = null; columnsByTable = new Map(); namesRead = null; documentEpoch++; }
  // Oublie aussi la reprise du document (essais : chaque scénario repart d'un widget qui n'a rien lu ni renommé).
  function reset() { forgetDocument(); migration = null; migrationResult = null; lastPlan = null; namesChangedElsewhere = false; namesHold = false; namesDeferred = false; }

  // Le nom réel d'une table de la liste : celui que le document porte ; quand il porte les deux, celui que l'interrupteur préfère ; quand il n'en porte aucun
  // (ou qu'on ne sait pas encore), celui que l'interrupteur dit pour une table à créer.
  function actualTableIn(table, names) {
    const hasEnglish = !!names && names.has(table.id);
    const hasLegacy = !!names && names.has(table.legacyId);
    if (hasEnglish && hasLegacy) return englishOnDisk ? table.id : table.legacyId;
    if (hasEnglish) return table.id;
    if (hasLegacy) return table.legacyId;
    return englishOnDisk ? table.id : table.legacyId;
  }
  function actualTable(name) {
    const table = byEnglish.get(name);
    return table ? actualTableIn(table, tableNames) : name;
  }

  // Le nom réel d'une colonne : celui que la table porte ; les deux, celui que l'interrupteur préfère ; aucun, celui que l'interrupteur dit pour une colonne à créer.
  function columnIn(pair, columns) {
    const hasEnglish = !!columns && columns.has(pair.id);
    const hasLegacy = !!columns && columns.has(pair.legacy);
    if (hasEnglish && hasLegacy) return englishOnDisk ? pair.id : pair.legacy;
    if (hasEnglish) return pair.id;
    if (hasLegacy) return pair.legacy;
    return englishOnDisk ? pair.id : pair.legacy;
  }

  // Les noms réels des tables du document : une lecture à la fois, partagée par tous ceux qui la demandent en même temps. Dès qu'ils sont lus, un document qui porte une table du widget sous son nom d'avant passe par la fenêtre de mise à jour
  // des noms (updateIfNeeded) : tout ce qui attend les noms attend donc aussi la fenêtre, et la liste est relue quand elle a changé le document.
  function readTableNames() {
    if (!namesRead) {
      namesRead = (async () => {
        let list = (await real().listTables()) || [];
        tableNames = new Set(list);
        await updateIfNeeded();
        if (!tableNames) { list = (await real().listTables()) || []; tableNames = new Set(list); }
        return list;
      })().finally(() => { namesRead = null; });
    }
    return namesRead;
  }

  // Les colonnes d'une table de la liste quand aucune lecture de la table ne les a données : les métadonnées de Grist (quelques Ko), jamais la table entière, qui peut peser des dizaines de Mo.
  async function columnsOf(actual) {
    if (columnsByTable.has(actual)) return columnsByTable.get(actual);
    const found = new Set();
    try {
      const [tables, columns] = await Promise.all([real().fetchTable('_grist_Tables'), real().fetchTable('_grist_Tables_column')]);
      const row = (tables.tableId || []).indexOf(actual);
      // Une table absente (pas encore créée) ou des métadonnées illisibles : aucune colonne connue, et rien de gardé - la table peut naître juste après.
      if (row === -1) return found;
      (columns.colId || []).forEach((colId, i) => { if (columns.parentId[i] === tables.id[row]) found.add(colId); });
    } catch (e) { return found; }
    columnsByTable.set(actual, found);
    return found;
  }

  // Les colonnes d'une table de la liste SOUS LEURS NOMS ANGLAIS, lues dans les métadonnées de Grist (quelques Ko), jamais dans la table : elle peut peser des dizaines de Mo, et Grist ou son hôte peuvent refuser de la rendre d'un coup
  // (consigne 103 de GFS : au-delà d'un certain poids, chaque lecture entière échoue, et une migration qui la relisait pour compter ses colonnes échouait avec elle). Rend null quand le document n'a pas la table ; rejette quand les métadonnées ne se
  // lisent pas. Une lecture à neuf à chaque appel : celui qui s'en sert ajoute les colonnes qui manquent, il ne doit pas se fier à ce qu'une lecture plus ancienne a vu (pendant l'ouverture, ces métadonnées sont déjà lues en commun : js/open-reads.js).
  // `columnMap` en rend aussi le nom RÉEL de chaque colonne, pour parler au document sans passer par docApi (une lecture par SQL, js/templates-light.js) : { table: le nom réel de la table, columns: Map(nom anglais -> nom réel) }.
  async function columnMap(name) {
    if (migration) await migration;
    const [tables, columns] = await Promise.all([real().fetchTable('_grist_Tables'), real().fetchTable('_grist_Tables_column')]);
    const table = byEnglish.get(name);
    const tableIds = tables.tableId || [];
    const present = new Set((table ? [table.id, table.legacyId] : [name]).filter(candidate => tableIds.includes(candidate)));
    if (!present.size) return null;
    const actual = table ? actualTableIn(table, present) : name;
    const ref = tables.id[tableIds.indexOf(actual)];
    const keys = new Set();
    (columns.colId || []).forEach((colId, i) => { if (columns.parentId[i] === ref) keys.add(colId); });
    columnsByTable.set(actual, keys);
    const named = new Map();
    if (!table) { keys.forEach(key => named.set(key, key)); return { table: actual, columns: named }; }
    const chosen = englishOf(table, keys);
    keys.forEach(key => { if (!chosen.has(key)) named.set(key, key); });
    chosen.forEach((english, key) => named.set(english, key));
    return { table: actual, columns: named };
  }
  async function columnIds(name) {
    const found = await columnMap(name);
    return found ? new Set(found.columns.keys()) : null;
  }

  // --- La reprise des documents d'avant ---------------------------------------------------------------------------------------------------------------------------------------

  // Le lot d'actions qui met à l'anglais les tables et les colonnes que le document porte sous leurs noms d'avant. `names` : les tables du document ; `labelsOf(table)` : les colonnes d'une
  // table (nom -> libellé), absente quand la table n'existe pas. Rien n'est renommé quand le nom anglais est déjà pris (à la casse près : Grist numéroterait « …2 » au lieu de refuser) ni
  // quand le document porte les deux noms (le traducteur les départage) ; une colonne ou une table qui n'est pas dans la liste n'est jamais touchée. Grist ne change PAS le libellé d'une
  // colonne qu'il renomme (mesuré dans grist-static 0.1.6 : « Nom » devient « Name », libellé « Nom ») : chaque colonne de la liste reçoit donc le libellé de son identifiant.
  function planRenames(names, labelsOf) {
    const actions = [];
    const plan = { actions, tables: 0, columns: 0, labels: 0, skipped: [] };
    const takenTables = new Set([...names].map(name => name.toLowerCase()));
    TABLES.forEach(table => {
      const hasLegacy = names.has(table.legacyId);
      const hasEnglish = names.has(table.id);
      if (!hasLegacy && !hasEnglish) return;
      const renamed = hasLegacy && table.legacyId !== table.id;
      if (renamed && (hasEnglish || takenTables.has(table.id.toLowerCase()))) { plan.skipped.push(table.id); return; }
      const before = hasEnglish ? table.id : table.legacyId;
      const columns = labelsOf(before);
      if (!columns) return;
      if (renamed) { actions.push(['RenameTable', table.legacyId, table.id]); plan.tables++; }
      const takenColumns = new Set([...columns.keys()].map(column => column.toLowerCase()));
      table.pairs.forEach(pair => {
        const hasOld = columns.has(pair.legacy);
        const hasNew = columns.has(pair.id);
        if (!hasOld && !hasNew) return;
        const renamedColumn = hasOld && !hasNew && pair.legacy !== pair.id;
        if (renamedColumn && takenColumns.has(pair.id.toLowerCase())) { plan.skipped.push(table.id + '.' + pair.id); return; }
        if (hasOld && hasNew && pair.legacy !== pair.id) return;
        if (renamedColumn) { actions.push(['RenameColumn', table.id, pair.legacy, pair.id]); plan.columns++; }
        const label = columns.get(hasNew ? pair.id : pair.legacy);
        if (label !== undefined && label !== null && label !== pair.id) { actions.push(['ModifyColumn', table.id, pair.id, { label: pair.id }]); plan.labels++; }
      });
    });
    return plan;
  }

  // Les noms du document tels que le kit les lit (`{ tables: { table: [colonnes] } }`, les noms que Grist leur donne maintenant), avec en plus `labels` (table -> colonne -> libellé) pour le lot de l'app : les métadonnées de Grist,
  // quelques Ko, jamais les tables. Une lecture qui échoue rejette, et le kit la tient pour « pas de mise à jour pour cette personne » (état `wait`).
  async function readNamesSchema() {
    const [list, tables, columns] = await Promise.all([real().listTables(), real().fetchTable('_grist_Tables'), real().fetchTable('_grist_Tables_column')]);
    const byRef = new Map();
    (tables.tableId || []).forEach((tableId, i) => byRef.set(tables.id[i], tableId));
    const schema = { tables: Object.create(null), labels: new Map() };
    (list || []).forEach(name => { schema.tables[name] = []; schema.labels.set(name, new Map()); });
    (columns.colId || []).forEach((colId, i) => {
      const tableId = byRef.get(columns.parentId[i]);
      if (!schema.labels.has(tableId)) return;
      schema.tables[tableId].push(colId);
      schema.labels.get(tableId).set(colId, columns.label ? columns.label[i] : undefined);
    });
    return schema;
  }

  // Le lot de l'app d'après les noms que le document a MAINTENANT (le kit le recalcule sur des noms relus juste avant d'envoyer : un autre onglet a pu passer avant). Des libellés seuls ne sont pas des noms : la fenêtre, qui dit « les
  // noms de vos tables changent », ne s'ouvre pas pour eux.
  let lastPlan = null;
  function planNamesUpdate(schema) {
    const plan = planRenames(new Set(Object.keys(schema.tables)), tableId => schema.labels.get(tableId) || null);
    lastPlan = plan;
    return plan.tables || plan.columns ? plan.actions : [];
  }

  // UN seul lot, par grist.docApi et non par le traducteur : ses actions portent déjà les noms que le document aura (ou a) au moment de chacune, le traducteur les prendrait pour des noms anglais d'une table qui n'a pas encore ce nom.
  async function applyNamesUpdate(actions) {
    await real().applyUserActions(actions);
  }

  function isReadOnlyDocument() {
    return typeof GristAPI !== 'undefined' && typeof GristAPI.isDocumentReadOnly === 'function' && GristAPI.isDocumentReadOnly();
  }

  // Ce que la reprise a fait, pour que js/main.js le dise : { tables, columns, labels, skipped, held, failed } ; null tant qu'elle n'a pas fini ou quand elle n'avait rien à faire.
  let migration = null;
  let migrationResult = null;
  const migratedListeners = [];

  // La fenêtre commune de mise à jour des noms (js/names-update.js, consigne 104 de GFS) : elle ne s'ouvre que pour le propriétaire du document, et seulement s'il y a des noms à changer. Dans GFS comme seul, le widget ne renomme rien sans elle.
  // L'état qu'elle rend : none, wait (cette personne ne peut pas : pas propriétaire, compte Lecteur, noms illisibles), blocked (un nom d'arrivée est déjà pris), already (un autre onglet est passé), done, skipped (refus, puis « Continuer sans
  // mettre à jour »). Quel qu'il soit, le widget continue sur les noms que le document a : le traducteur les lit et les écrit tels quels, y compris ceux des tables que Sync+ garde (`held`).
  async function migrate() {
    if (!renameDocuments || !englishOnDisk || typeof NamesUpdateBridge === 'undefined') return null;
    let outcome;
    try {
      outcome = await NamesUpdateBridge.run({ readSchema: readNamesSchema, plan: planNamesUpdate, apply: applyNamesUpdate, readOnly: isReadOnlyDocument, hold: holdingNamesWindow });
    } catch (e) {
      console.warn('[SchemaColumns] la mise à jour des noms a échoué, les noms d\'avant sont gardés', e);
      forgetDocument();
      return null;
    }
    // La fenêtre était due et n'a pas été ouverte (l'app est cachée) : elle reste à offrir, les noms d'avant sont gardés d'ici là. Si GFS a montré l'app entre-temps (la reprise l'a manqué), elle s'offre tout de suite.
    namesDeferred = !!(outcome && outcome.deferred);
    if (namesDeferred && !holdingNamesWindow()) setTimeout(offerNamesUpdate, 0);
    const state = outcome && outcome.state;
    const held = (outcome && outcome.held) || [];
    // Rien n'a changé dans le document : les noms qui ont été lus restent valables.
    if (!state || state === 'none' || state === 'wait' || state === 'blocked') return null;
    // Le document a pu changer sous nos pieds (renommé, par la fenêtre ou par un autre onglet) : les noms et les colonnes lus ne valent plus.
    forgetDocument();
    if (state === 'already') return null;
    if (state !== 'done') {
      migrationResult = { tables: 0, columns: 0, labels: 0, skipped: [], held, failed: true, state };
      return migrationResult;
    }
    const result = outcome.result || {};
    migrationResult = { tables: result.tables || 0, columns: result.columns || 0, labels: lastPlan ? lastPlan.labels : 0, skipped: lastPlan ? lastPlan.skipped : [], held, failed: false };
    migratedListeners.splice(0).forEach(listener => { try { listener(migrationResult); } catch (e) { /* un écouteur qui échoue n'arrête pas les autres */ } });
    return migrationResult;
  }

  // Lancée une seule fois par page, par le premier qui apprend que le document porte une table du widget sous son nom d'avant ; tout appel suivant attend la même reprise.
  function ensureMigrated() {
    if (!migration) migration = migrate().catch(() => null);
    return migration;
  }
  // Une table du widget sous son nom d'avant, parmi les noms que le document porte ?
  function needsUpdate(names) {
    return !!names && TABLES.some(table => table.legacyId !== table.id && names.has(table.legacyId));
  }
  // Appelée dès que les noms des tables sont lus : un document d'avant passe par la fenêtre, et tout ce qui attendait les noms l'attend avec elle. Ne coûte rien à un document aux noms anglais : aucune lecture de plus, le module du kit n'est pas chargé.
  async function updateIfNeeded() {
    if (!renameDocuments || !englishOnDisk || !needsUpdate(tableNames)) return;
    await ensureMigrated();
  }
  function lastMigration() { return migrationResult; }

  // La fenêtre retenue s'offre : la même reprise que celle du démarrage (preuve de propriété, fenêtre), relancée une fois ; tout ce qui attend les noms l'attend avec elle. Rend la reprise, ou null quand rien n'était retenu.
  function offerNamesUpdate() {
    if (!namesDeferred) return null;
    namesDeferred = false;
    migration = null;
    return ensureMigrated();
  }
  // Consigne 117 : `true` retient la fenêtre des noms (l'app est cachée derrière l'explorateur de GFS, personne ne la verrait ; GfsLink.behind le dit seul, depuis l'appel d'un import en coulisse) ; `false` la lâche : la fenêtre retenue,
  // s'il y en avait une, s'ouvre alors devant la personne. GFS montre l'app (GfsLink.onShown, ci-dessous) : même chose.
  function holdNamesWindow(on) {
    namesHold = !!on;
    if (!holdingNamesWindow()) offerNamesUpdate();
  }
  if (typeof GfsLink !== 'undefined' && GfsLink && typeof GfsLink.onShown === 'function') GfsLink.onShown(() => { if (!namesHold) offerNamesUpdate(); });
  // Une fenêtre de mise à jour des noms attend la personne : à l'écran (cadre caché : elle est arrivée avant l'import) ou retenue. Faux quand le document n'a rien à mettre à jour ou que cette personne ne peut pas le faire (elle n'aurait jamais vu la
  // fenêtre : l'import suit les noms que le document a, comme « Importer »). N'ouvre rien : à lire pendant que la fenêtre est retenue.
  async function namesUpdateDue() {
    if (!renameDocuments || !englishOnDisk) return false;
    const open = () => typeof NamesUpdateBridge !== 'undefined' && !!NamesUpdateBridge && typeof NamesUpdateBridge.isWindowOpen === 'function' && NamesUpdateBridge.isWindowOpen();
    if (open()) return true;
    if (migration) await migration;
    else if (!tableNames) await readTableNames();
    return namesDeferred || open();
  }
  // `listener(result)` quand la reprise a renommé quelque chose ; tout de suite quand elle l'a déjà fait.
  function onMigrated(listener) {
    if (migrationResult && !migrationResult.failed) listener(migrationResult);
    else migratedListeners.push(listener);
  }

  // Les colonnes d'une lecture complète, rendues sous leurs noms anglais (les noms que le document porte, sauf une colonne de la personne qui aurait déjà le nom anglais).
  // Pour chaque colonne que `keys` porte sous un nom de la liste : son nom réel -> son identifiant anglais.
  function englishOf(table, keys) {
    const chosen = new Map();
    table.pairs.forEach(pair => {
      const actual = columnIn(pair, keys);
      if (keys.has(actual)) chosen.set(actual, pair.id);
    });
    return chosen;
  }
  function toEnglishColumns(table, columnsData) {
    if (!columnsData || typeof columnsData !== 'object' || Array.isArray(columnsData)) return columnsData;
    const chosen = englishOf(table, new Set(Object.keys(columnsData)));
    const out = {};
    Object.keys(columnsData).forEach(key => { if (!chosen.has(key)) out[key] = columnsData[key]; });
    chosen.forEach((english, actual) => { out[english] = columnsData[actual]; });
    return out;
  }

  function toActualFields(table, fields, columns) {
    if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return fields;
    const out = {};
    Object.keys(fields).forEach(key => {
      const pair = table.byId.get(key);
      out[pair ? columnIn(pair, columns) : key] = fields[key];
    });
    return out;
  }

  // La description d'une colonne qu'on crée (AddTable, AddVisibleColumn) : sous son ancien nom, elle reçoit le libellé que l'ancien code lui donnait ; sous son nom
  // anglais, celui de Grist, c'est-à-dire l'identifiant.
  function withLegacyLabel(pair, actual, info) {
    if (!pair || actual !== pair.legacy || !pair.legacyLabel || (info && info.label !== undefined)) return info;
    return Object.assign({}, info, { label: pair.legacyLabel });
  }

  function noteColumn(actualName, column) {
    const set = columnsByTable.get(actualName);
    if (set) set.add(column);
  }

  // Une action traduite, et ce qu'elle apprend sur le document une fois appliquée (`learn`).
  async function translate(action, learned) {
    const verb = action[0];
    const table = byEnglish.get(action[1]);
    if (!table) return action;
    if (!tableNames) await readTableNames();
    const actual = actualTableIn(table, tableNames);
    if (verb === 'AddTable') {
      const none = new Set();
      const columns = (action[2] || []).map(spec => {
        const pair = table.byId.get(spec.id);
        return pair ? Object.assign({}, spec, { id: columnIn(pair, none) }) : spec;
      });
      learned.push(() => { tableNames.add(actual); columnsByTable.set(actual, new Set(columns.map(spec => spec.id))); });
      return [verb, actual, columns, ...action.slice(3)];
    }
    const known = await columnsOf(actual);
    if (verb === 'AddColumn' || verb === 'AddVisibleColumn') {
      const pair = table.byId.get(action[2]);
      const column = pair ? columnIn(pair, known) : action[2];
      learned.push(() => noteColumn(actual, column));
      return [verb, actual, column, pair ? withLegacyLabel(pair, column, action[3]) : action[3], ...action.slice(4)];
    }
    if (verb === 'UpdateRecord' || verb === 'AddRecord') return [verb, actual, action[2], toActualFields(table, action[3], known), ...action.slice(4)];
    if (verb === 'BulkUpdateRecord' || verb === 'BulkAddRecord') return [verb, actual, action[2], toActualFields(table, action[3], known), ...action.slice(4)];
    if (verb === 'BulkAddOrUpdateRecord' || verb === 'AddOrUpdateRecord') return [verb, actual, toActualFields(table, action[2], known), toActualFields(table, action[3], known), ...action.slice(4)];
    return [verb, actual, ...action.slice(2)];
  }

  // Où se trouve une colonne dans CE document, tel que la personne le voit dans Grist : { table, column, label }. Les fenêtres qui disent où le widget range quelque chose
  // (le mot de passe commun des PDF) le disent avec les noms que le document porte.
  function whereIs(tableName, columnName) {
    const table = byEnglish.get(tableName);
    const pair = table && table.byId.get(columnName);
    const tableId = actualTable(tableName);
    if (!pair) return { table: tableId, column: columnName, label: columnName };
    const column = columnIn(pair, columnsByTable.get(tableId));
    return { table: tableId, column, label: column === pair.legacy && pair.legacyLabel ? pair.legacyLabel : column };
  }

  // --- Un renommage venu d'ailleurs (consigne 104 f) -------------------------------------------------------------------------------------------------------------------------

  // Ce que dit l'erreur d'une lecture ou d'une écriture : 'gone' (le moteur parle d'un nom qui n'existe pas : « KeyError 'Nom' », « Table not found », « Invalid column »), 'other' (un message précis qui parle d'autre chose : valeur refusée,
  // panne de réseau...) ou 'unknown' (aucun texte lisible : grist-static ne rend que « Error »). Elle ne décide pas d'une relance - les noms relus décident - elle sert à ne pas accuser un renommage quand l'erreur dit autre chose.
  const NAME_GONE = /KeyError|not found|no such (?:table|column)|unknown (?:table|column)|invalid (?:table|column)|does not exist|introuvable/i;
  function nameErrorKind(error) {
    const text = String((error && error.message) || (typeof error === 'string' ? error : '') || '').trim();
    if (NAME_GONE.test(text)) return 'gone';
    return !text || /^error$/i.test(text) ? 'unknown' : 'other';
  }

  // L'erreur d'une écriture refusée parce que cette page ne sait plus où ranger ses données : « Rechargez la page » (le texte vient de js/i18n-texts-status.js ; sans lui, en anglais).
  function staleError(cause) {
    const text = typeof I18n !== 'undefined' && I18n && typeof I18n.t === 'function' ? I18n.t('names.stale.error') : 'The table names of this document changed elsewhere: reload the page.';
    return Object.assign(new Error(text), { code: 'NAMES_CHANGED_ELSEWHERE', cause });
  }
  // La personne le lit dans une fenêtre (js/names-update.js) ; l'erreur, elle, part toujours chez l'appelant.
  function announceStale() {
    if (typeof NamesUpdateBridge === 'undefined' || !NamesUpdateBridge || typeof NamesUpdateBridge.announceStale !== 'function') return;
    try {
      const shown = NamesUpdateBridge.announceStale();
      if (shown && typeof shown.catch === 'function') shown.catch(() => {});
    } catch (e) { /* la fenêtre ne doit jamais masquer l'erreur de l'écriture */ }
  }

  // Les noms que des actions traduites visent existent-ils dans le document tel qu'il vient d'être relu ? Une table ou une colonne du widget qu'aucun nom ne retrouve (supprimée à la main) n'a pas été « renommée ailleurs » : traduite, elle
  // reprend le nom que l'interrupteur dit pour une création, qui n'existe pas non plus. Les colonnes qu'une action crée n'ont pas à exister.
  function targetsExist(translated) {
    return translated.every(action => {
      if (!byEnglish.has(action[1]) && !byLegacy.has(action[1])) return true;
      if (!tableNames || !tableNames.has(action[1])) return false;
      const fields = /^(?:Bulk)?(?:Add|Update)Record$/.test(action[0]) ? action[3] : null;
      const columns = columnsByTable.get(action[1]);
      return !fields || typeof fields !== 'object' || !columns || Object.keys(fields).every(key => columns.has(key));
    });
  }

  // Les actions, traduites sous les noms que le document a maintenant, et ce que chacune apprendra une fois appliquée.
  async function prepareActions(actions) {
    const learned = [];
    const translated = [];
    for (const action of actions || []) translated.push(await translate(action, learned));
    return { learned, translated };
  }
  async function sendActions(prepared, rest) {
    const result = await real().applyUserActions(prepared.translated, ...rest);
    prepared.learned.forEach(learn => learn());
    return result;
  }
  // Un refus d'une règle d'accès (« Blocked by full structure access rules »...) se garde pour le constat d'une icône grisée (js/lock-diagnostic.js), même quand l'appelant l'avale (une colonne à ajouter qu'on retentera). Rend si c'était un refus.
  function noteFailure(error) {
    return typeof GristAPI !== 'undefined' && typeof GristAPI.noteRefusal === 'function' ? !!GristAPI.noteRefusal(error) : false;
  }

  const docApi = {
    // Les tables du document, sous leurs noms anglais : une table portée sous l'ancien nom et sous le nouveau n'est rendue qu'une fois.
    async listTables(...rest) {
      if (migration) await migration;
      let list = await real().listTables(...rest);
      tableNames = new Set(list || []);
      // Un document d'avant passe par la fenêtre de mise à jour des noms (une fois par page) ; renommé, il est relu.
      await updateIfNeeded();
      if (!tableNames) { list = await real().listTables(...rest); tableNames = new Set(list || []); }
      const seen = new Set();
      return (list || []).map(name => (byLegacy.has(name) ? byLegacy.get(name).id : name)).filter(name => (seen.has(name) ? false : (seen.add(name), true)));
    },

    // Une table de la liste lue sous le nom qu'elle a dans le document : sans liste des tables lue, le nom de l'interrupteur d'abord (un aller-retour de moins à
    // l'ouverture) et l'autre quand le document ne connaît pas le premier.
    async fetchTable(name, ...rest) {
      const table = byEnglish.get(name);
      if (!table) return real().fetchTable(name, ...rest);
      // La fenêtre de mise à jour des noms est ouverte (ou vient de l'être) : on attend le nom que la table aura.
      if (migration) await migration;
      let epoch = documentEpoch;
      let actual = actualTableIn(table, tableNames);
      let columns;
      try {
        columns = await real().fetchTable(actual, ...rest);
      } catch (e) {
        let reread = false;
        if (tableNames) {
          // Les noms sont lus depuis un moment : la table a pu être renommée ailleurs (un autre onglet, une autre personne, une restauration). On les relit ; une erreur qui parle d'autre chose (une règle d'accès, le réseau) reste la sienne.
          if (nameErrorKind(e) === 'other') throw e;
          forgetDocument();
          epoch = documentEpoch;
          reread = true;
          try { await readTableNames(); } catch (readError) { throw e; }
        } else {
          await readTableNames();
        }
        const other = actualTableIn(table, tableNames);
        // Les noms viennent d'être lus : sous l'autre nom, ou sous le même quand la fenêtre a renommé le document entre-temps (le document a changé depuis le départ), on retente une fois.
        if (other === actual && epoch === documentEpoch) throw e;
        // Relus après coup : une table qu'aucun de ses deux noms ne retrouve n'a pas été renommée, elle n'existe plus.
        if (reread && !tableNames.has(other)) throw e;
        actual = other;
        columns = await real().fetchTable(actual, ...rest);
      }
      if (columns && typeof columns === 'object') columnsByTable.set(actual, new Set(Object.keys(columns)));
      return toEnglishColumns(table, columns);
    },

    async applyUserActions(actions, ...rest) {
      const touches = (actions || []).some(action => byEnglish.has(action[1]));
      if (migration && touches) await migration;
      // Cette page a déjà dû dire « Rechargez la page » : elle n'écrit plus rien dans les tables du widget (ni retente, ni crée une table qui existe sous un autre nom).
      if (touches && namesChangedElsewhere) throw staleError();
      const first = await prepareActions(actions);
      try { return await sendActions(first, rest); }
      catch (error) {
        const refused = noteFailure(error);
        // Un refus d'une règle d'accès se rejouerait tel quel ; une création de table ne se relance jamais (Grist numérote un nom pris, il ne le refuse pas) ; ce qui ne touche pas les tables du widget n'est pas notre affaire.
        if (!touches || refused || (actions || []).some(action => action[0] === 'AddTable')) throw error;
        // Une table ou une colonne du widget a pu changer de nom ailleurs depuis que cette page a lu les noms : relus, ils le disent. Aucun nom n'a changé (une colonne supprimée à la main) : l'erreur de Grist reste la sienne.
        let second = null;
        try {
          forgetDocument();
          const again = await prepareActions(actions);
          if (JSON.stringify(again.translated) !== JSON.stringify(first.translated) && targetsExist(again.translated)) second = again;
        } catch (readError) { second = null; }
        if (!second) throw error;
        try { return await sendActions(second, rest); }
        catch (secondError) {
          // Les noms ont changé et l'écriture échoue encore : cette page n'a plus la bonne image du document. Une erreur qui parle d'autre chose (une règle d'accès, une valeur refusée) reste la sienne.
          if (noteFailure(secondError) || nameErrorKind(secondError) === 'other') throw secondError;
          namesChangedElsewhere = true;
          announceStale();
          throw staleError(secondError);
        }
      }
    },
  };

  return { docApi, columnIds, columnMap, actualTable, whereIs, setEnglishOnDisk, setRenameDocuments, reset, TABLES, planRenames, lastMigration, onMigrated, holdNamesWindow, namesUpdateDue, isStale: () => namesChangedElsewhere };
})();
