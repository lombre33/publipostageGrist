// Suite "templatePack" - les modèles de la galerie qui s'installent AVEC leurs tables (js/template-pack.js, js/template-gallery-modal.js : « Créer avec ses tables »).
//
// Un modèle à pack apporte ses tables (types, choix, colonnes de calcul, « Colonne à afficher » des Références), ses règles de liaison et sa page. L'installation les crée VIDES :
// les lignes d'exemple n'existent que dans les captures de l'aperçu (Antoine, 09/10 : « le modèle crée les tables mais sans les données » ; l'aperçu « peut passer par des screenshots »).
// Les actions que l'installateur envoie ont été essayées dans un vrai Grist (labo grist-static, 09/10) ; le faux Grist de dev-tests/grist-stub.js les rejoue comme lui (noms de
// table, métadonnées, colonne d'aide des Références, RemoveTable) - ces scénarios ne prouvent rien de plus que ce que le stub a appris du vrai.
//
// Les tables d'essai portent un préfixe tiré par scénario (« Pk1x… ») : le stub garde ses tables d'un scénario à l'autre, et AddTable renomme un nom pris, comme Grist.
(function () {
  const cases = [];
  const stub = () => window.__gristStub;
  const clone = value => JSON.parse(JSON.stringify(value));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  let seq = 0;
  const nextPrefix = () => 'Pk' + (++seq) + 'x';
  const rowCount = tableId => (stub().state.rows[tableId] ? stub().state.rows[tableId].id.length : -1);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs) {
    const t0 = Date.now();
    while (Date.now() - t0 < (timeoutMs || 4000)) { if (fn()) return true; await sleep(40); }
    return !!fn();
  }

  // Le pack tel que le fichier le donne : deux tables, une Référence et une liste de références qui montrent « Nom », des choix, un format monétaire, deux colonnes de calcul,
  // une règle de liaison (le document est celui d'un invité, l'événement est lié) et une page A6 en paysage.
  function rawPack(p) {
    return {
      version: 1,
      main: p + 'Invites',
      tables: [
        { id: p + 'Evenements', columns: [
          { id: 'Nom', type: 'Text', label: 'Nom de l’événement' },
          { id: 'Date', type: 'Date' },
          { id: 'Statut', type: 'Choice', choices: ['Brouillon', 'Publié'] },
          { id: 'Prix', type: 'Numeric', options: { numMode: 'currency', currency: 'EUR' } },
          { id: 'NbInvites', type: 'Int', label: 'Nombre d’invités', formula: 'len(' + p + 'Invites.lookupRecords(Evenement=$id))' },
          { id: 'Invites', type: 'RefList:' + p + 'Invites', show: 'Nom', formula: p + 'Invites.lookupRecords(Evenement=$id)' },
        ] },
        { id: p + 'Invites', columns: [
          { id: 'Nom', type: 'Text' },
          { id: 'Evenement', type: 'Ref:' + p + 'Evenements', show: 'Nom' },
        ] },
      ],
      links: [{ table: p + 'Evenements', mode: 'match', target: 'id', source: 'Evenement' }],
      template: { type: 'document', pdfName: 'Badge #' + p + 'Invites.Nom', page: { format: 'A6', orientation: 'landscape', margins: [8, 8, 8, 8] } },
    };
  }

  // Remet le document de test comme avant : les tables du pack, leur règle de liaison.
  async function removeTables(ids) {
    const present = ids.filter(id => stub().state.tables.indexOf(id) !== -1);
    if (present.length) await stub().applyUserActions(present.map(id => ['RemoveTable', id]));
  }
  async function cleanPack(p) {
    await removeTables([p + 'Evenements', p + 'Invites']);
    try { await GristAPI.deleteLinkRule(p + 'Evenements'); } catch (e) { /* aucune règle : rien à retirer */ }
  }

  // Aucun lien enregistré vers cette table, pour AUCUNE table de page (getLinkRule ne lit que celui de la table ouverte : un lien posé pour la table principale du
  // modèle ne se verrait pas depuis une autre).
  const noLinkFor = table => GristAPI.getAllLinkRules().filter(rule => rule.tableCible === table).length === 0;

  // Les actions que le stub a reçues pour les tables d'un préfixe.
  const logFor = p => stub().getActionLog().filter(a => typeof a[1] === 'string' && a[1].indexOf(p) === 0);

  // ---- normalize ----

  cases.push({
    id: 'pack_normalize_completes_the_pack_and_reads_the_family_file',
    description: 'normalize rend un pack complet (table principale, règles, page, e-mail) avec des valeurs de départ pour ce que le fichier ne dit pas, lit les tables d’une famille, ne modifie pas le fichier lu et ne partage rien avec lui',
    run: async () => {
      const p = 'Zz';
      const full = rawPack(p);
      const family = { tables: clone(full.tables) };
      const raw = { version: 1, family: 'evt', main: p + 'Invites', tables: [p + 'Evenements', p + 'Invites'], links: clone(full.links).concat([{ table: p + 'Invites', mode: 'singleton' }]), template: { pdfName: 'x' } };
      const before = clone([raw, family]);
      const pack = TemplatePack.normalize(raw, family);
      const noMain = TemplatePack.normalize({ version: 1, tables: [p + 'Evenements', p + 'Invites'] }, family);
      const events = pack.tables[0];
      const statut = events.columns.find(c => c.id === 'Statut');
      const calc = events.columns.find(c => c.id === 'NbInvites');
      events.columns.find(c => c.id === 'Statut').choices.push('copie');
      const checks = {
        tables: same(pack.tables.map(t => t.id), [p + 'Evenements', p + 'Invites']),
        columns: events.columns.length === 6 && statut.type === 'Choice' && same(calc, { id: 'NbInvites', type: 'Int', label: 'Nombre d’invités', formula: calc.formula, choices: null, show: '', options: null }),
        main: pack.main === p + 'Invites' && noMain.main === p + 'Evenements' && noMain.links.length === 0,
        singleton: same(pack.links[1], { table: p + 'Invites', mode: 'singleton', target: '', source: '' }),
        match: same(pack.links[0], { table: p + 'Evenements', mode: 'match', target: 'id', source: 'Evenement' }),
        template: pack.template.type === 'document' && pack.template.pdfName === 'x' && pack.template.page.format === 'A4' && pack.template.page.orientation === 'portrait' && pack.template.page.margins === null
          && same(pack.template.email, { destinataires: '', cc: '', cci: '', objet: '' }),
        rawUntouched: same(raw, before[0]) && same(family, before[1]),
        independent: family.tables[0].columns[2].choices.length === 2,
      };
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify(checks) };
    },
  });

  cases.push({
    id: 'pack_normalize_refuses_each_defect_with_a_message_that_names_it',
    description: 'normalize lève, avec une phrase qui dit le défaut, pour chaque oubli d’un fichier de pack (version, table, colonne, type, choix, Référence, colonne à afficher, table principale, règle de liaison, type de modèle, sens, marges, famille) ; le pack sans défaut passe',
    run: async () => {
      const p = 'Zz';
      const defects = [
        ['version inconnue', r => { r.version = 2; }, 'version'],
        ['aucune table', r => { r.tables = []; }, 'aucune table'],
        ['identifiant de table en minuscule', r => { r.tables[0].id = 'evenements'; }, 'identifiant invalide'],
        ['table sans colonne', r => { r.tables[0].columns = []; }, 'aucune colonne'],
        ['colonne en double (casse)', r => { r.tables[1].columns.push({ id: 'nom', type: 'Text' }); }, 'en double'],
        ['table en double', r => { r.tables.push(clone(r.tables[0])); }, 'en double'],
        ['type inconnu', r => { r.tables[1].columns[0].type = 'Texte'; }, 'type inconnu'],
        ['identifiant de colonne avec accent', r => { r.tables[1].columns[0].id = 'Prénom'; }, 'identifiant invalide'],
        ['choix sur une colonne qui n’en est pas une', r => { r.tables[1].columns[0].choices = ['a']; }, 'choix'],
        ['choix qui ne sont pas des textes', r => { r.tables[0].columns[2].choices = [1]; }, 'choix'],
        ['Référence sans colonne à afficher', r => { delete r.tables[1].columns[1].show; }, 'colonne à afficher'],
        ['Référence vers une table absente', r => { r.tables[1].columns[1].type = 'Ref:Absente'; }, 'pas dans le modèle'],
        ['colonne à afficher inconnue', r => { r.tables[1].columns[1].show = 'Rien'; }, 'n’existe pas'],
        ['colonne à afficher sur autre chose qu’une Référence', r => { r.tables[1].columns[0].show = 'Nom'; }, 'sans être une Référence'],
        ['table principale inconnue', r => { r.main = 'Absente'; }, 'table principale'],
        ['règle vers une table absente', r => { r.links[0].table = 'Absente'; }, 'pas dans le modèle'],
        ['mode de règle inconnu', r => { r.links[0].mode = 'autre'; }, 'mode inconnu'],
        ['règle de correspondance sans colonnes', r => { r.links[0].target = ''; }, 'colonne cible'],
        ['règle sur une colonne absente', r => { r.links[0].source = 'Rien'; }, 'colonne qui n’existe pas'],
        ['type de modèle inconnu', r => { r.template.type = 'macro'; }, 'type inconnu'],
        ['sens de page inconnu', r => { r.template.page.orientation = 'diagonale'; }, 'sens inconnu'],
        ['marges illisibles', r => { r.template.page.margins = [1, 2, 3]; }, 'marges'],
        ['famille inconnue', r => { r.tables = ['Inconnue']; }, 'famille'],
      ];
      const problems = [];
      try { TemplatePack.normalize(rawPack(p), null); } catch (e) { problems.push('le pack sans défaut est refusé : ' + e.message); }
      defects.forEach(([name, mutate, expected]) => {
        const raw = rawPack(p);
        let message = null;
        mutate(raw);
        try { TemplatePack.normalize(raw, { tables: [] }); } catch (e) { message = e.message; }
        if (message === null) problems.push(name + ' : accepté');
        else if (message.indexOf(expected) === -1) problems.push(name + ' : « ' + message + ' » ne dit pas « ' + expected + ' »');
      });
      let unreadable = null;
      try { TemplatePack.normalize(null, null); } catch (e) { unreadable = e.message; }
      if (!unreadable || unreadable.indexOf('illisible') === -1) problems.push('fichier illisible : ' + unreadable);
      return { pass: problems.length === 0, notes: problems.length ? problems.join(' | ') : defects.length + ' défauts refusés, le pack sans défaut passe' };
    },
  });

  // ---- plan ----

  cases.push({
    id: 'pack_plan_sorts_tables_into_create_reuse_and_conflict',
    description: 'plan lit le document : table absente = à créer ; même nom et toutes les colonnes du même genre (entier/décimal, texte/choix, « Any ») = gardée telle quelle ; colonne manquante, type d’un autre genre ou nom qui ne diffère que par la casse = conflit ; les colonnes d’aide de Grist ne comptent pas',
    run: async () => {
      const p = nextPrefix();
      const pack = TemplatePack.normalize(rawPack(p), null);
      const ev = p + 'Evenements';
      const inv = p + 'Invites';
      const evColumns = { Nom: 'Text', Date: 'Date', Statut: 'Choice', Prix: 'Numeric', NbInvites: 'Int', Invites: 'RefList:' + inv };
      const invColumns = { Nom: 'Text', Evenement: 'Ref:' + ev };
      const planNow = async () => TemplatePack.plan(pack, await TemplatePack.readDocumentSchema());
      const out = {};
      try {
        out.empty = await planNow();
        stub().setVariables(ev, Object.assign({}, evColumns, { manualSort: 'ManualSortPos', gristHelper_Display: 'Any' }));
        stub().setVariables(inv, invColumns);
        out.same = await planNow();
        const schema = await TemplatePack.readDocumentSchema();
        out.helpersIgnored = !('gristhelper_display' in schema.tables[ev.toLowerCase()].columns) && !('manualsort' in schema.tables[ev.toLowerCase()].columns);
        stub().setVariables(ev, Object.assign({}, evColumns, { Prix: 'Int', Statut: 'Text', Nom: 'Any', Date: 'DateTime:Europe/Paris' }));
        out.compatible = await planNow();
        stub().setVariables(ev, Object.assign({}, evColumns, { NbInvites: 'Text' }));
        stub().setVariables(inv, { Nom: 'Text' });
        out.broken = await planNow();
        stub().dropTable(inv);
        stub().setVariables(p + 'INVITES', invColumns);
        out.casing = await planNow();
      } finally {
        await removeTables([ev, inv, p + 'INVITES']);
      }
      const checks = {
        empty: same(out.empty, { create: [ev, inv], reuse: [], conflicts: [] }),
        same: same(out.same, { create: [], reuse: [ev, inv], conflicts: [] }) && out.helpersIgnored,
        compatible: same(out.compatible, { create: [], reuse: [ev, inv], conflicts: [] }),
        broken: out.broken.create.length === 0 && out.broken.reuse.length === 0 && out.broken.conflicts.length === 2
          && same(out.broken.conflicts[0], { table: ev, problems: [{ kind: 'type', column: 'NbInvites', wanted: 'Int', found: 'Text' }] })
          && same(out.broken.conflicts[1], { table: inv, problems: [{ kind: 'missing', column: 'Evenement' }] }),
        casing: out.casing.create.length === 0 && out.casing.conflicts.some(c => c.table === inv && c.problems.some(x => x.kind === 'name' && x.found === p + 'INVITES')),
      };
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, out }) };
    },
  });

  // ---- les tables d'une autre app (`tables: false`) ----

  cases.push({
    id: 'pack_existing_tables_are_never_created_nor_compared_only_their_presence_is_checked',
    description: 'Un modèle venu SANS ses tables (`tables: false` au catalogue, `pack.existing`, ceux de Calendrier+) : normalize garde le drapeau (jamais sans l’option) et range un format libre au dixième de millimètre ; plan ne compare aucune colonne (des colonnes ou des types autres : la table est gardée) et met une table absente dans `create` ; apply ne crée rien, s’arrête sur « absent » avec la liste des tables, puis pose la règle de liaison quand les tables sont là',
    run: async () => {
      const p = nextPrefix();
      const ev = p + 'Evenements';
      const inv = p + 'Invites';
      const raw = rawPack(p);
      raw.template.page = { format: '285.75x357.19', orientation: 'portrait', margins: [8, 8, 8, 8] };
      const normal = TemplatePack.normalize(rawPack(p), null);
      const pack = TemplatePack.normalize(raw, null, { existing: true });
      const structural = ['AddTable', 'AddColumn', 'ModifyColumn', 'RemoveTable', 'RenameTable', 'RemoveColumn'];
      const structuralFor = () => stub().getActionLog().filter(a => structural.indexOf(a[0]) !== -1 && typeof a[1] === 'string' && a[1].indexOf(p) === 0).length;
      const out = {};
      try {
        out.planAbsent = TemplatePack.plan(pack, await TemplatePack.readDocumentSchema());
        let absent = null;
        try { await TemplatePack.apply(pack); } catch (e) { absent = e; }
        out.absentCode = absent && absent.packCode;
        out.absentTables = absent && absent.details && absent.details.tables;
        out.afterAbsent = structuralFor();
        // Le document a bien les deux tables, mais avec d'autres colonnes et un autre type : pour un modèle sans ses tables, ce n'est pas un conflit.
        stub().setVariables(ev, { Titre: 'Text' });
        stub().setVariables(inv, { Nom: 'Int' });
        out.planOther = TemplatePack.plan(pack, await TemplatePack.readDocumentSchema());
        out.planNormal = TemplatePack.plan(normal, await TemplatePack.readDocumentSchema());
        const done = await TemplatePack.apply(pack);
        out.created = done.created;
        out.reused = done.reused;
        out.linksSaved = done.linksSaved;
        out.afterApply = structuralFor();
      } finally { await cleanPack(p); }
      const checks = {
        flag: pack.existing === true && normal.existing === false,
        format: pack.template.page.format === '285.8x357.2',
        planAbsent: same(out.planAbsent, { create: [ev, inv], reuse: [], conflicts: [] }),
        absent: out.absentCode === 'absent' && same(out.absentTables, [ev, inv]) && out.afterAbsent === 0,
        planOther: same(out.planOther, { create: [], reuse: [ev, inv], conflicts: [] }),
        normalPackStillConflicts: out.planNormal.conflicts.length === 2,
        applied: same(out.created, []) && same(out.reused, [ev, inv]) && same(out.linksSaved, [ev]) && out.afterApply === 0,
      };
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, out }) };
    },
  });

  cases.push({
    id: 'pack_apply_without_creating_stops_on_a_missing_table_even_for_a_pack_with_its_tables',
    description: 'apply(pack, { create: false }) - l’appel `fabriquer` de GFS, qui ne montre rien à l’écran et ne peut donc pas poser « Créer les tables du modèle ? » : un pack AVEC ses tables s’arrête sur « absent » (la liste des tables qui manquent) et n’écrit rien, ni table ni règle de liaison ; les tables présentes (installées d’abord par la galerie) ne sont pas recréées, seule la règle de liaison manquante s’écrit ; sans l’option, le même pack crée ses tables',
    run: async () => {
      const p = nextPrefix();
      const ev = p + 'Evenements';
      const inv = p + 'Invites';
      const pack = TemplatePack.normalize(rawPack(p), null);
      const structural = ['AddTable', 'AddColumn', 'ModifyColumn', 'RemoveTable', 'RenameTable', 'RemoveColumn'];
      const structuralFor = () => stub().getActionLog().filter(a => structural.indexOf(a[0]) !== -1 && typeof a[1] === 'string' && a[1].indexOf(p) === 0).length;
      const out = {};
      try {
        stub().clearActionLog();
        let absent = null;
        try { await TemplatePack.apply(pack, { create: false }); } catch (e) { absent = e; }
        out.absentCode = absent && absent.packCode;
        out.absentTables = absent && absent.details && absent.details.tables;
        out.afterAbsent = structuralFor();
        out.noRule = noLinkFor(ev);
        // La galerie, elle, crée les tables (la question est posée avant) ; la règle de liaison retirée, l'appel sans création la remet sans toucher aux tables.
        const installed = await TemplatePack.apply(pack);
        out.created = installed.created;
        await GristAPI.deleteLinkRule(ev);
        stub().clearActionLog();
        const again = await TemplatePack.apply(pack, { create: false });
        out.againCreated = again.created;
        out.againReused = again.reused;
        out.againLinks = again.linksSaved;
        out.afterAgain = structuralFor();
        // Une des deux tables retirée : l'appel sans création s'arrête de nouveau sur celle qui manque, la table qui reste n'est pas touchée.
        await removeTables([inv]);
        stub().clearActionLog();
        let one = null;
        try { await TemplatePack.apply(pack, { create: false }); } catch (e) { one = e; }
        out.oneCode = one && one.packCode;
        out.oneTables = one && one.details && one.details.tables;
        out.afterOne = structuralFor();
      } finally { await cleanPack(p); }
      const checks = {
        absent: out.absentCode === 'absent' && same(out.absentTables, [ev, inv]) && out.afterAbsent === 0,
        noRuleWritten: out.noRule === true,
        galleryCreates: same(out.created, [ev, inv]),
        againCreatesNothing: same(out.againCreated, []) && same(out.againReused, [ev, inv]) && same(out.againLinks, [ev]) && out.afterAgain === 0,
        oneMissing: out.oneCode === 'absent' && same(out.oneTables, [inv]) && out.afterOne === 0,
      };
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, out }) };
    },
  });

  // ---- les actions ----

  cases.push({
    id: 'pack_actions_send_the_tables_alone_then_the_calculated_columns_and_never_a_row',
    description: 'Les actions : le premier lot ne porte que des AddTable (colonnes de donnée seules, avec libellé, choix et format), le second un AddColumn par colonne de calcul ; aucune ligne ; seules les tables demandées ; les « Colonnes à afficher » ne partent qu’avec les identifiants relus après coup',
    run: async () => {
      const p = 'Zz';
      const pack = TemplatePack.normalize(rawPack(p), null);
      const ev = p + 'Evenements';
      const inv = p + 'Invites';
      const addTables = TemplatePack.tableActions(pack, [ev, inv]);
      const calculated = TemplatePack.formulaActions(pack, [ev, inv]);
      const onlyInvites = TemplatePack.tableActions(pack, [inv]);
      const onlyInvitesCalculated = TemplatePack.formulaActions(pack, [inv]);
      const evSpec = addTables[0][2];
      const nb = calculated.find(a => a[2] === 'NbInvites');
      const list = calculated.find(a => a[2] === 'Invites');
      // Un schéma comme readDocumentSchema le rend après la création : les identifiants de ligne des colonnes.
      const schema = { tables: {} };
      let ref = 100;
      pack.tables.forEach(table => { schema.tables[table.id.toLowerCase()] = { ref: ++ref, id: table.id, columns: {} }; table.columns.forEach(column => { schema.tables[table.id.toLowerCase()].columns[column.id.toLowerCase()] = { ref: ++ref, id: column.id, type: column.type }; }); });
      const display = TemplatePack.displayActions(pack, [ev, inv], schema);
      const refOf = (table, column) => schema.tables[table.toLowerCase()].columns[column.toLowerCase()].ref;
      let displayError = null;
      try { TemplatePack.displayActions(pack, [inv], { tables: {} }); } catch (e) { displayError = e; }
      const checks = {
        lots: addTables.length === 2 && addTables.every(a => a[0] === 'AddTable') && calculated.length === 2 && calculated.every(a => a[0] === 'AddColumn'),
        names: same(addTables.map(a => a[1]), [ev, inv]),
        dataColumnsOnly: same(evSpec.map(c => c.id), ['Nom', 'Date', 'Statut', 'Prix']),
        label: evSpec[0].label === 'Nom de l’événement' && !('label' in evSpec[1]),
        choices: JSON.parse(evSpec[2].widgetOptions).choices.join('|') === 'Brouillon|Publié',
        format: same(JSON.parse(evSpec[3].widgetOptions), { numMode: 'currency', currency: 'EUR' }),
        typed: same(addTables[1][2], [{ id: 'Nom', type: 'Text' }, { id: 'Evenement', type: 'Ref:' + ev }]),
        calculated: same(nb, ['AddColumn', ev, 'NbInvites', { type: 'Int', isFormula: true, formula: 'len(' + inv + '.lookupRecords(Evenement=$id))', label: 'Nombre d’invités' }])
          && list[3].type === 'RefList:' + inv && list[3].isFormula === true,
        onlyTheTablesAsked: same(onlyInvites.map(a => a[0] + ' ' + a[1]), ['AddTable ' + inv]) && onlyInvitesCalculated.length === 0,
        display: same(display, [
          ['UpdateRecord', '_grist_Tables_column', refOf(ev, 'Invites'), { visibleCol: refOf(inv, 'Nom') }], ['SetDisplayFormula', ev, null, refOf(ev, 'Invites'), '$Invites.Nom'],
          ['UpdateRecord', '_grist_Tables_column', refOf(inv, 'Evenement'), { visibleCol: refOf(ev, 'Nom') }], ['SetDisplayFormula', inv, null, refOf(inv, 'Evenement'), '$Evenement.Nom'],
        ]),
        displayError: !!displayError && TemplatePack.isPackError(displayError) && displayError.packCode === 'display',
      };
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify(checks) };
    },
  });

  // ---- apply ----

  cases.push({
    id: 'pack_apply_creates_the_tables_empty_with_types_calculations_displays_and_the_link_rule',
    description: 'apply crée les tables du pack dans le document : colonnes typées, libellés, choix, colonnes de calcul, « Colonne à afficher » des Références et des listes, règle de liaison ; aucune ligne n’est écrite ; le widget relit le schéma',
    run: async () => {
      const p = nextPrefix();
      const pack = TemplatePack.normalize(rawPack(p), null);
      const ev = p + 'Evenements';
      const inv = p + 'Invites';
      stub().clearActionLog();
      try {
        const result = await TemplatePack.apply(pack);
        const st = stub().state;
        const log = logFor(p);
        const writes = log.map(a => a[0]);
        const rule = GristAPI.getLinkRule(ev, inv);
        const checks = {
          result: same(result, { created: [ev, inv], reused: [], linksSaved: [ev], linksKept: [] }),
          tables: st.tables.indexOf(ev) !== -1 && st.tables.indexOf(inv) !== -1,
          types: st.columns[ev].Statut === 'Choice' && st.columns[ev].Prix === 'Numeric' && st.columns[ev].NbInvites === 'Int' && st.columns[ev].Invites === 'RefList:' + inv && st.columns[inv].Evenement === 'Ref:' + ev,
          labels: st.labels[ev].Nom === 'Nom de l’événement' && st.labels[ev].NbInvites === 'Nombre d’invités' && !(st.labels[inv] && st.labels[inv].Nom),
          choices: same(st.choices[ev].Statut, ['Brouillon', 'Publié']),
          formulas: st.formulas[ev].NbInvites === 'len(' + inv + '.lookupRecords(Evenement=$id))' && st.formulas[ev].Invites === inv + '.lookupRecords(Evenement=$id)',
          shown: st.visibleCols[inv].Evenement === 'Nom' && st.visibleCols[ev].Invites === 'Nom' && /^gristHelper_Display/.test(st.displayCols[inv].Evenement) && /^gristHelper_Display/.test(st.displayCols[ev].Invites),
          empty: rowCount(ev) === 0 && rowCount(inv) === 0 && Object.keys(st.rows[ev]).every(k => st.rows[ev][k].length === 0),
          noRowWritten: !log.some(a => /Record$/.test(a[0])),
          order: writes.indexOf('AddTable') === 0 && writes.lastIndexOf('AddTable') < writes.indexOf('AddColumn') && writes.indexOf('AddColumn') < writes.indexOf('SetDisplayFormula'),
          schemaRead: GristAPI.getTables().indexOf(ev) !== -1 && GristAPI.getColumns(inv).indexOf('Evenement') !== -1 && GristAPI.getColumnType(inv, 'Evenement') === 'Ref:' + ev && GristAPI.getColumnChoices(ev, 'Statut').length === 2,
          referenceShown: same(GristAPI.getReferenceColumn(inv, 'Evenement'), { table: ev, column: 'Nom' }),
          rule: !!rule && rule.mode === 'match' && rule.colonneCible === 'id' && rule.colonneSource === 'Evenement' && rule.tableSource === inv && GristAPI.findLinkRule(ev, '') === null,
        };
        return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, writes: writes.join(',') }) };
      } finally { await cleanPack(p); }
    },
  });

  cases.push({
    id: 'pack_apply_a_second_time_reuses_the_tables_and_creates_nothing',
    description: 'Un pack déjà installé (mêmes tables, mêmes colonnes) : apply ne crée rien, ne réécrit ni les tables ni la règle de liaison, et le dit (created vide, reused)',
    run: async () => {
      const p = nextPrefix();
      const pack = TemplatePack.normalize(rawPack(p), null);
      try {
        await TemplatePack.apply(pack);
        stub().clearActionLog();
        const second = await TemplatePack.apply(pack);
        const log = logFor(p);
        const checks = {
          result: same(second, { created: [], reused: [p + 'Evenements', p + 'Invites'], linksSaved: [], linksKept: [] }),
          noWrite: log.length === 0 && stub().countActions('AddTable') === 0 && stub().countActions('AddRecord', 'Publipostage_LiensTables') === 0,
        };
        return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, log: log.map(a => a[0]) }) };
      } finally { await cleanPack(p); }
    },
  });

  cases.push({
    id: 'pack_apply_refuses_a_table_that_exists_with_other_columns_and_touches_nothing',
    description: 'Une table du même nom à laquelle il manque des colonnes du pack : apply lève un conflit (codes et tables dits) et ne crée, ne modifie, ne lie rien — pas même l’autre table du pack',
    run: async () => {
      const p = nextPrefix();
      const pack = TemplatePack.normalize(rawPack(p), null);
      const inv = p + 'Invites';
      stub().setVariables(inv, { Nom: 'Text', Telephone: 'Text' });
      stub().clearActionLog();
      let error = null;
      try { await TemplatePack.apply(pack); } catch (e) { error = e; }
      try {
        const checks = {
          conflict: !!error && TemplatePack.isPackError(error) && error.packCode === 'conflict'
            && same(error.details.conflicts, [{ table: inv, problems: [{ kind: 'missing', column: 'Evenement' }] }]),
          nothingWritten: logFor(p).length === 0 && stub().countActions('AddTable') === 0,
          otherTable: stub().state.tables.indexOf(p + 'Evenements') === -1,
          existingKept: same(Object.keys(stub().state.columns[inv]), ['Nom', 'Telephone']),
          noRule: noLinkFor(p + 'Evenements'),
        };
        return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, error: error && error.message }) };
      } finally { await cleanPack(p); }
    },
  });

  cases.push({
    id: 'pack_apply_removes_what_it_created_when_a_table_name_was_taken_in_between',
    description: 'Un nom de table pris entre la lecture du document et la création (une autre fenêtre) : Grist renomme en silence (« …2 »), apply retire tout ce que le lot vient de créer, lève « renamed » et laisse la table de l’autre fenêtre',
    run: async () => {
      const p = nextPrefix();
      const pack = TemplatePack.normalize(rawPack(p), null);
      const ev = p + 'Evenements';
      const realFetch = grist.docApi.fetchTable;
      let injected = false;
      grist.docApi.fetchTable = async function (tableId) {
        const out = await realFetch.apply(this, arguments);
        if (tableId === '_grist_Tables_column' && !injected) {
          injected = true;
          await stub().applyUserActions([['AddTable', ev, [{ id: 'Autre', type: 'Text' }]]]); // l'autre fenêtre crée la table juste après notre lecture
        }
        return out;
      };
      let error = null;
      try { await TemplatePack.apply(pack); } catch (e) { error = e; } finally { grist.docApi.fetchTable = realFetch; }
      try {
        const st = stub().state;
        const checks = {
          injected,
          renamed: !!error && TemplatePack.isPackError(error) && error.packCode === 'renamed' && same(error.details.wanted, [ev, p + 'Invites']) && error.details.given[0] === ev + '2',
          removed: st.tables.indexOf(ev + '2') === -1 && st.tables.indexOf(p + 'Invites') === -1 && !(ev + '2' in st.columns),
          otherWindowKept: st.tables.indexOf(ev) !== -1 && same(Object.keys(st.columns[ev]), ['Autre']),
          noRule: noLinkFor(ev),
          pagesGone: stub().readPages().every(page => page.table !== ev + '2' && page.table !== p + 'Invites'),
          // Le point qui compte : les colonnes de calcul visent leur table par son nom ; aucune n'est partie vers la table de l'autre fenêtre.
          noCalculatedColumnSent: logFor(p).every(a => a[0] !== 'AddColumn'),
        };
        return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, error: error && error.message, given: error && error.details && error.details.given }) };
      } finally { await cleanPack(p); }
    },
  });

  cases.push({
    id: 'pack_apply_removes_what_it_created_when_the_calculated_columns_cannot_be_added',
    description: 'Le lot des colonnes de calcul qui échoue : les tables créées par le premier lot sont retirées, l’erreur remonte, aucune règle de liaison n’est écrite',
    run: async () => {
      const p = nextPrefix();
      const pack = TemplatePack.normalize(rawPack(p), null);
      const real = grist.docApi.applyUserActions;
      grist.docApi.applyUserActions = function (actions) {
        if (actions.some(a => a[0] === 'AddColumn')) return Promise.reject(new Error('formule refusée (essai)'));
        return real.apply(this, arguments);
      };
      let error = null;
      try { await TemplatePack.apply(pack); } catch (e) { error = e; } finally { grist.docApi.applyUserActions = real; }
      try {
        const st = stub().state;
        const checks = {
          error: !!error && error.message === 'formule refusée (essai)',
          removed: st.tables.indexOf(p + 'Evenements') === -1 && st.tables.indexOf(p + 'Invites') === -1,
          noRule: noLinkFor(p + 'Evenements'),
        };
        return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify(checks) };
      } finally { await cleanPack(p); }
    },
  });

  cases.push({
    id: 'pack_apply_removes_what_it_created_when_the_displays_cannot_be_set',
    description: 'Le second appel (les « Colonnes à afficher ») qui échoue : les tables créées par le premier sont retirées, l’erreur remonte, aucune règle de liaison n’est écrite — le document ne garde pas de tables à moitié réglées',
    run: async () => {
      const p = nextPrefix();
      const pack = TemplatePack.normalize(rawPack(p), null);
      const real = grist.docApi.applyUserActions;
      grist.docApi.applyUserActions = function (actions) {
        if (actions.some(a => a[0] === 'SetDisplayFormula')) return Promise.reject(new Error('refusé par Grist (essai)'));
        return real.apply(this, arguments);
      };
      let error = null;
      try { await TemplatePack.apply(pack); } catch (e) { error = e; } finally { grist.docApi.applyUserActions = real; }
      try {
        const st = stub().state;
        const checks = {
          error: !!error && error.message === 'refusé par Grist (essai)',
          removed: st.tables.indexOf(p + 'Evenements') === -1 && st.tables.indexOf(p + 'Invites') === -1,
          noRule: noLinkFor(p + 'Evenements'),
          created: logFor(p).filter(a => a[0] === 'AddTable').length === 2,
        };
        return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify(checks) };
      } finally { await cleanPack(p); }
    },
  });

  cases.push({
    id: 'pack_apply_keeps_a_link_rule_that_already_exists_for_the_table',
    description: 'Un lien déjà posé pour la table principale du modèle - le lien commun d’avant les liens par table, ou le sien : un lien différent reste tel quel et est signalé (linksKept), le même lien ne fait rien ; le lien d’une AUTRE table de page vers la même table n’y change rien : le modèle pose le sien pour sa table principale et l’autre reste',
    run: async () => {
      const p = nextPrefix();
      const pack = TemplatePack.normalize(rawPack(p), null);
      const ev = p + 'Evenements';
      const inv = p + 'Invites';
      try {
        // Le lien commun d'avant (sans table de page), différent de celui du modèle.
        await GristAPI.saveLinkRule(ev, { mode: 'singleton' });
        const different = await TemplatePack.apply(pack);
        const keptRule = GristAPI.getLinkRule(ev, inv);
        await cleanPack(p);
        // Le lien de la table principale elle-même, identique à celui du modèle.
        await GristAPI.saveLinkRule(ev, { mode: 'match', colonneCible: 'id', colonneSource: 'Evenement', tableSource: inv });
        stub().clearActionLog();
        const identical = await TemplatePack.apply(pack);
        await cleanPack(p);
        // Le lien d'une autre table de page vers la même table : il ne compte pas pour la table principale du modèle.
        await GristAPI.saveLinkRule(ev, { mode: 'match', colonneCible: 'id', colonneSource: 'Contact', tableSource: p + 'Autre' });
        const other = await TemplatePack.apply(pack);
        const otherKept = GristAPI.findLinkRule(ev, p + 'Autre');
        const own = GristAPI.findLinkRule(ev, inv);
        const checks = {
          differentKept: same(different.linksKept, [ev]) && same(different.linksSaved, []) && keptRule.mode === 'singleton',
          identicalQuiet: same(identical.linksKept, []) && same(identical.linksSaved, []) && stub().countActions('UpdateRecord', 'Publipostage_LiensTables') === 0,
          otherPageNotInTheWay: same(other.linksSaved, [ev]) && same(other.linksKept, []) && !!otherKept && otherKept.colonneSource === 'Contact' && !!own && own.colonneSource === 'Evenement',
        };
        return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify(checks) };
      } finally { await cleanPack(p); }
    },
  });

  cases.push({
    id: 'pack_page_settings_follow_the_packs_format_orientation_and_margins',
    description: 'marginsOf donne à loadTemplateIntoEditor le format, le sens et les marges du pack (en mm) ; une marge que le pack ne dit pas reste absente',
    run: async () => {
      const p = 'Zz';
      const withMargins = TemplatePack.normalize(rawPack(p), null);
      const raw = rawPack(p);
      delete raw.template.page.margins;
      raw.template.page.format = 'A4';
      raw.template.page.orientation = 'portrait';
      const withoutMargins = TemplatePack.normalize(raw, null);
      const checks = {
        withMargins: same(TemplatePack.marginsOf(withMargins), { top: 8, right: 8, bottom: 8, left: 8, orientation: 'landscape', format: 'A6' }),
        withoutMargins: same(TemplatePack.marginsOf(withoutMargins), { orientation: 'portrait', format: 'A4' }),
      };
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify(checks) };
    },
  });

  cases.push({
    id: 'pack_theme_text_formats_and_required_extensions_travel_with_the_pack',
    description: 'Le thème d’une présentation (page.theme), les mises en forme gardées du modèle (page.textFormats) et les extensions exigées (requires) voyagent avec le pack : marginsOf les donne à loadTemplateIntoEditor, PageLayout les prend, un pack qui n’en a pas ne change rien, et chaque forme illisible est refusée avec la phrase qui la nomme',
    run: async () => {
      const make = (mutate, type) => { const raw = rawPack('Zz'); raw.template.type = type || 'presentation'; mutate(raw); return raw; };
      const attempt = raw => { try { return TemplatePack.normalize(raw, null); } catch (e) { return String(e.message); } };
      const theme = { name: 'Hélianthe', colors: { text: '#2a3b49', title: '#0d2e43', accent1: '#048189', accent2: '#d9742a' }, fonts: { title: 'Roboto', body: 'Roboto' } };
      const formats = [
        { name: 'Chiffre clé', style: { bold: true, fontSize: '40pt', color: '#048189' }, block: { type: 'paragraph', align: 'center' } },
        { name: 'Légende', style: { italic: true, fontSize: '10pt', color: '#5b6b79' } },
      ];
      const full = attempt(make((raw) => { raw.template.page.theme = theme; raw.template.page.textFormats = formats; raw.requires = ['graphique', 'graphique']; }));
      const plain = attempt(make(() => {}, 'document'));
      const kept = typeof full === 'object' ? TemplatePack.marginsOf(full) : {};
      const refuses = (mutate, pattern, type) => pattern.test(attempt(make(mutate, type)));
      // Ce que PageLayout garde quand le modèle s'installe : le thème borné par SlideTheme et les emplacements, puis l'écran est remis comme avant.
      const before = PageLayout.getMarginsMm();
      let installed = null;
      try {
        PageLayout.setMarginsMm(kept);
        installed = { theme: PageLayout.getTheme(), formats: PageLayout.getCustomFormats() };
      } finally { PageLayout.setMarginsMm(before); }
      const checks = {
        carried: typeof full === 'object' && same(full.template.page.theme, theme) && same(full.template.page.textFormats, formats),
        marginsOfKeepsThem: same(kept.theme, theme) && same(kept.textFormats, formats) && kept.format === 'A6' && kept.orientation === 'landscape' && kept.top === 8,
        independent: typeof full === 'object' && (full.template.page.theme.colors.accent1 = '#000000') && theme.colors.accent1 === '#048189',
        requiresWithoutDuplicates: typeof full === 'object' && same(full.requires, ['graphique']),
        plainPackChangesNothing: typeof plain === 'object' && same(plain.requires, []) && plain.template.page.theme === null && plain.template.page.textFormats === null
          && same(Object.keys(TemplatePack.marginsOf(plain)).sort(), ['bottom', 'format', 'left', 'orientation', 'right', 'top']),
        pageLayoutTakesTheTheme: !!installed && !!installed.theme && installed.theme.name === 'Hélianthe' && installed.theme.colors.title === '#0d2e43' && installed.theme.colors.accent2 === '#d9742a'
          && installed.theme.fonts.title === 'Roboto' && installed.theme.colors.bg === '#ffffff',
        pageLayoutTakesTheFormats: !!installed && installed.formats.length === 2 && installed.formats[0].name === 'Chiffre clé' && installed.formats[0].style.fontSize === '40pt' && installed.formats[1].name === 'Légende',
        themeNeedsColors: refuses((raw) => { raw.template.page.theme = { name: 'x' }; }, /thème illisible/),
        themeIsAnObject: refuses((raw) => { raw.template.page.theme = 'bleu'; }, /thème illisible/) && refuses((raw) => { raw.template.page.theme = [1]; }, /thème illisible/),
        themeNeedsAPresentation: refuses((raw) => { raw.template.page.theme = theme; }, /thème sans être une présentation/, 'document'),
        formatsAreSlotsWithAName: refuses((raw) => { raw.template.page.textFormats = [{ style: { bold: true } }]; }, /mises en forme illisibles/) && refuses((raw) => { raw.template.page.textFormats = 'gras'; }, /mises en forme illisibles/)
          && refuses((raw) => { raw.template.page.textFormats = []; }, /mises en forme illisibles/),
        formatsAreThreeAtMost: refuses((raw) => { raw.template.page.textFormats = [1, 2, 3, 4].map(n => ({ name: 'F' + n, style: { bold: true } })); }, /mises en forme illisibles/),
        requiresAreIds: refuses((raw) => { raw.requires = 'graphique'; }, /extensions requises illisibles/) && refuses((raw) => { raw.requires = ['Graphique']; }, /extensions requises illisibles/) && refuses((raw) => { raw.requires = [42]; }, /extensions requises illisibles/),
        requiresAreFourAtMost: refuses((raw) => { raw.requires = ['aa', 'bb', 'cc', 'dd', 'ee']; }, /extensions requises illisibles/),
      };
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify(checks) };
    },
  });

  cases.push({
    id: 'pack_page_format_takes_a_free_format_short_side_first_and_refuses_any_other_writing',
    description: 'Le format de la page : A3 à A6 ou « LARGEURxHAUTEUR » en mm, côté court d’abord (« 55x85 » + paysage = une carte de visite 85 x 55) ; B7, côté long d’abord, trop petit, trop grand ou une autre écriture sont refusés (ils seraient lus comme A4 en silence)',
    run: async () => {
      const make = (format, orientation) => { const raw = rawPack('Zz'); raw.template.page = { format, orientation: orientation || 'portrait', margins: [4, 5, 4, 5] }; return raw; };
      const accepted = (format, orientation) => { try { return TemplatePack.normalize(make(format, orientation), null); } catch (e) { return null; } };
      const refused = (format) => { try { TemplatePack.normalize(make(format), null); return 'accepté'; } catch (e) { return /format inconnu/.test(e.message) ? true : e.message; } };
      const card = accepted('55x85', 'landscape');
      const label = accepted('37.5x70', 'landscape');
      const checks = {
        standard: !!accepted('A3') && !!accepted('A4') && !!accepted('A5') && !!accepted('A6'),
        businessCard: !!card && same(TemplatePack.marginsOf(card), { top: 4, right: 5, bottom: 4, left: 5, orientation: 'landscape', format: '55x85' }),
        decimal: !!label && TemplatePack.marginsOf(label).format === '37.5x70',
        longSideFirst: refused('85x55') === true,
        otherSeries: refused('B7') === true && refused('A7') === true,
        tooSmall: refused('10x20') === true,
        tooBig: refused('300x600') === true,
        otherSpelling: refused('55X85') === true && refused('55×85') === true && refused('55 x 85') === true,
      };
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify(checks) };
    },
  });

  // ---- la galerie ----

  const FIXTURE_ID = 'test-tables';
  const DEV_BASE = 'templates-gallery-dev/';
  function setSearch(search) {
    const before = window.location.search;
    history.replaceState(null, '', window.location.pathname + search + window.location.hash);
    return () => history.replaceState(null, '', window.location.pathname + before + window.location.hash);
  }
  // Une copie de l'entrée d'essai (templates-gallery-dev/test-tables) dans le manifeste de la fenêtre (le tableau gardé en cache par TemplateGallery), le temps d'un scénario.
  async function withFixtureEntry(overrides, work) {
    const restore = setSearch('');
    const list = await TemplateGallery.loadManifest();
    const entry = Object.assign({
      id: 'essai-' + (++seq), name: 'Essai — Modèle avec ses tables', tags: ['essai'], screenshot: 'test-tables/capture-1.png', html: 'test-tables/template.html', pack: 'test-tables/pack.json',
      shows: ['qr', 'condition', 'pageFormat'], preview: [{ src: 'test-tables/capture-1.png', w: 148, h: 105 }], __base: DEV_BASE,
    }, overrides || {});
    list.push(entry);
    try { return await work(entry); }
    finally {
      list.splice(list.indexOf(entry), 1);
      closeGallery();
      restore();
    }
  }
  const galleryOpen = () => document.getElementById('template-gallery-modal').style.display !== 'none';
  const previewOpen = () => document.getElementById('template-preview-modal').style.display !== 'none';
  function closeGallery() {
    const closePreview = document.getElementById('tpl-preview-close');
    if (previewOpen() && closePreview) closePreview.click();
    document.getElementById('template-gallery-modal').style.display = 'none';
    document.getElementById('template-preview-modal').style.display = 'none';
  }
  // Ouvre la galerie, clique la carte de ce nom et attend l'aperçu (nom posé, pack lu quand l'entrée en a un).
  async function openPreviewOf(entry) {
    document.getElementById('v2-btn-new-from-template').click();
    await waitFor(() => Array.from(document.querySelectorAll('#tpl-gallery-grid .tpl-gallery-card-name')).some(n => n.textContent === entry.name), 5000);
    const card = Array.from(document.querySelectorAll('#tpl-gallery-grid .tpl-gallery-card')).find(c => c.querySelector('.tpl-gallery-card-name').textContent === entry.name);
    if (!card) return null;
    card.click();
    await waitFor(() => previewOpen() && document.getElementById('tpl-preview-name').textContent === entry.name, 3000);
    // Le pack et le HTML arrivent après l'ouverture : le bouton « Créer avec ses tables » ou l'aperçu prêt disent que la lecture est finie.
    await waitFor(() => (!entry.pack || !document.getElementById('tpl-preview-use-pack').hidden) && (document.getElementById('tpl-preview-tiptap').innerHTML.length > 0 || !document.getElementById('tpl-preview-captures').hidden), 5000);
    return card;
  }
  const el = id => document.getElementById(id);
  const visible = id => !el(id).hidden && el(id).style.display !== 'none';

  cases.push({
    id: 'gallery_dev_test_tables_fixture_is_a_valid_pack_with_its_files',
    description: 'Le modèle d’essai « Test — Modèle avec ses tables » (templates-gallery-dev, visible avec ?dev) est un pack valide, son HTML ne nomme que ses tables, sa capture et sa vignette existent',
    run: async () => {
      const restore = setSearch('?dev');
      try {
        const entry = (await TemplateGallery.loadManifest()).find(e => e.id === FIXTURE_ID);
        if (!entry) return { pass: false, notes: 'l’entrée « ' + FIXTURE_ID + ' » manque au catalogue de dev' };
        const pack = await TemplateGallery.fetchPack(entry);
        const html = await TemplateGallery.fetchHtml(entry);
        const tables = pack.tables.map(t => t.id);
        const used = Array.from(new Set((html.match(/data-table="[^"]+"/g) || []).map(s => s.slice(12, -1))));
        const image = await fetch(TemplateGallery.resolveUrl(entry.preview[0].src, entry), { cache: 'no-store' });
        const shot = await fetch(TemplateGallery.resolveUrl(entry.screenshot, entry), { cache: 'no-store' });
        const checks = {
          pack: same(tables, ['TestEvenements', 'TestInvites']) && pack.main === 'TestInvites' && pack.template.page.format === 'A6' && pack.template.page.orientation === 'landscape',
          htmlTables: used.length > 0 && used.every(t => tables.indexOf(t) !== -1),
          capture: image.ok && /image\/png/.test(image.headers.get('content-type') || ''),
          thumbnail: shot.ok,
          shows: same(entry.shows, ['qr', 'condition', 'pageFormat']),
        };
        return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, used }) };
      } finally { restore(); }
    },
  });

  cases.push({
    id: 'gallery_pack_preview_shows_the_captures_the_tables_the_page_and_the_features_in_both_languages',
    description: 'L’aperçu d’un modèle à pack montre le document rempli en images (taille donnée par le catalogue), la ligne des tables et de la page, une pastille par fonction montrée (dans la langue de l’interface, relue à la réouverture de l’aperçu) et le bouton « Créer avec ses tables » ; l’aperçu en lecture seule est caché',
    run: async (h) => {
      await h.resetEditor();
      const wasLang = I18n.getLang();
      I18n.setLang('fr');
      try {
        return await withFixtureEntry({}, async (entry) => {
          const card = await openPreviewOf(entry);
          if (!card) return { pass: false, notes: 'la carte du modèle n’est pas dans la grille' };
          const imgs = Array.from(document.querySelectorAll('#tpl-preview-captures img'));
          const fr = Array.from(document.querySelectorAll('#tpl-preview-shows .tpl-preview-chip')).map(c => c.textContent);
          const note = el('tpl-preview-note').textContent;
          const frButton = el('tpl-preview-use-pack').textContent;
          // L'aperçu écrit ses textes à l'ouverture, dans la langue de la page : l'anglais se lit à la réouverture, après le changement de langue.
          closeGallery();
          I18n.setLang('en');
          await sleep(60);
          await openPreviewOf(entry);
          const en = Array.from(document.querySelectorAll('#tpl-preview-shows .tpl-preview-chip')).map(c => c.textContent);
          const enButton = el('tpl-preview-use-pack').textContent;
          const enNote = el('tpl-preview-note').textContent;
          const checks = {
            cardCapture: card.querySelector(':scope > img').classList.contains('is-capture'),
            captures: imgs.length === 1 && /test-tables\/capture-1\.png$/.test(imgs[0].getAttribute('src')) && imgs[0].width > 0 && imgs[0].getAttribute('width') === '148' && imgs[0].getAttribute('height') === '105' && /Essai/.test(imgs[0].alt),
            capturesVisible: visible('tpl-preview-captures') && visible('tpl-preview-capture-note') && !visible('tpl-preview-sheet'),
            noteFr: /TestEvenements, TestInvites/.test(note) && /A6/.test(note) && /paysage/.test(note),
            chipsFr: same(fr, ['Code QR', 'Texte conditionnel', 'Format de page']),
            chipsEn: same(en, ['QR code', 'Conditional text', 'Page size']),
            buttons: frButton === 'Créer avec ses tables' && enButton === 'Create with its tables' && !visible('tpl-preview-use-data') && visible('tpl-preview-use-empty'),
            noteEn: /TestEvenements, TestInvites/.test(enNote) && /landscape/.test(enNote),
          };
          return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, note, enNote, fr, en }) };
        });
      } finally { I18n.setLang(wasLang); }
    },
  });

  cases.push({
    id: 'gallery_pack_preview_falls_back_to_the_read_only_preview_when_a_capture_does_not_load',
    description: 'Une capture qui ne charge pas (fichier absent d’un déploiement) : l’aperçu rend la main à l’aperçu en lecture seule du modèle, sans image cassée ; un modèle sans captures ni pack garde son aperçu habituel et aucun bouton de tables',
    run: async (h) => {
      await h.resetEditor();
      const out = {};
      await withFixtureEntry({ preview: [{ src: 'test-tables/absente.png', w: 148, h: 105 }] }, async (entry) => {
        await openPreviewOf(entry);
        await waitFor(() => visible('tpl-preview-sheet'), 4000);
        out.fallback = { sheet: visible('tpl-preview-sheet'), captures: visible('tpl-preview-captures'), note: visible('tpl-preview-capture-note'), text: el('tpl-preview-tiptap').textContent.indexOf('TEST') !== -1 || el('tpl-preview-tiptap').innerHTML.length > 20 };
      });
      await withFixtureEntry({ pack: undefined, preview: undefined, shows: undefined, schema: 'test-tables/schema.py' }, async (entry) => {
        await openPreviewOf(entry);
        out.plain = { sheet: visible('tpl-preview-sheet'), captures: visible('tpl-preview-captures'), pack: visible('tpl-preview-use-pack'), data: visible('tpl-preview-use-data'), chips: visible('tpl-preview-shows'), note: visible('tpl-preview-note') };
      });
      const pass = out.fallback.sheet && !out.fallback.captures && !out.fallback.note && out.fallback.text
        && out.plain.sheet && !out.plain.captures && !out.plain.pack && out.plain.data && !out.plain.chips && !out.plain.note;
      return { pass, notes: JSON.stringify(out) };
    },
  });

  // Les réponses toutes faites des fenêtres de question, et ce qu'elles ont reçu.
  function packFlow(h, answers) {
    // Les fenêtres « Enregistrer / Abandonner / Annuler » (avant de quitter un modèle modifié : le choix a des boutons) reçoivent « Abandonner » ; celle qui dit un refus (aucun choix, un seul bouton « Fermer ») reçoit null.
    return h.stubDialogs(Object.assign({ confirm: async () => true, choose: async opts => (opts.choices && opts.choices.length ? 'discard' : null) }, answers || {}));
  }
  // Les modèles de la table : SANS la ligne réservée « Réglages du document » (TypeModele 'reglages', js/templates.js), que l'écriture du format régional du document (js/format-locale.js) crée à la première sauvegarde
  // d'un document : ce n'est pas un modèle, aucune liste ne la montre, et c'est elle la dernière ligne tant qu'elle n'est pas là avant le premier essai.
  const modelIds = () => stub().state.rows.Publipostage_Modeles.id.filter(id => stub().getRow('Publipostage_Modeles', id).TypeModele !== 'reglages');
  const modelCount = () => modelIds().length;
  const newestModel = () => {
    const ids = modelIds();
    return ids.length ? stub().getRow('Publipostage_Modeles', ids[ids.length - 1]) : null;
  };
  const FIXTURE_TABLES = ['TestEvenements', 'TestInvites'];
  async function cleanFixture() {
    await removeTables(FIXTURE_TABLES);
    try { await GristAPI.deleteLinkRule('TestEvenements'); } catch (e) { /* aucune règle */ }
  }

  cases.push({
    id: 'gallery_pack_use_asks_then_creates_the_empty_tables_the_template_and_its_page',
    description: '« Créer avec ses tables » : la question tient en une phrase, met les tables en liste (nom, puis rôle quand le modèle en a un) et dit sous « Détails » leurs colonnes (calculs compris) et les règles de liaison ; après « Créer », les tables existent vides, la règle de liaison est posée, le modèle est enregistré avec sa page (A6 paysage, marges), son nom de PDF et le coin d’état dit ce qui a été créé ; la galerie se ferme',
    run: async (h) => {
      await h.resetEditor();
      await cleanFixture();
      const dialogs = packFlow(h);
      const wasLang = I18n.getLang();
      I18n.setLang('fr');
      try {
        return await withFixtureEntry({}, async (entry) => {
          const modelsBefore = modelCount();
          stub().clearActionLog();
          await openPreviewOf(entry);
          el('tpl-preview-use-pack').click();
          const done = await waitFor(() => !previewOpen() && modelCount() === modelsBefore + 1, 8000);
          await sleep(300);
          const asked = dialogs.asked.filter(a => a.kind === 'confirm');
          const message = asked[0] ? asked[0].message : '';
          // Consigne 138 de GFS : la question tient en UNE phrase, les tables à créer sont une liste (`tables` : le nom exact, puis son rôle), et ce que le modèle ajoute d'autre (colonnes, calculs, règles de liaison) est sous « Détails ».
          const listed = asked[0] && Array.isArray(asked[0].tables) ? asked[0].tables : [];
          const details = asked[0] ? String(asked[0].details || '') : '';
          const model = newestModel();
          const margins = model && model.Margins ? JSON.parse(model.Margins) : {};
          const st = stub().state;
          const rule = GristAPI.getLinkRule('TestEvenements', 'TestInvites');
          const status = el('status-msg').textContent;
          const checks = {
            done,
            asked: asked.length === 1 && asked[0].title === 'Créer les tables du modèle ?' && /2 tables vides/.test(message) && !/\n/.test(message) && !/[.?!]\s/.test(message),
            // Les deux tables d'un modèle de ?dev n'ont pas de rôle écrit : le nom seul, rien n'est inventé.
            list: JSON.stringify(listed.map(table => table.name)) === '["TestEvenements","TestInvites"]' && listed.every(table => !table.role),
            detailed: /TestEvenements \(4 colonnes, dont 1 de calcul\)/.test(details) && /TestInvites \(4 colonnes\)/.test(details) && /règles de liaison/.test(details) && !/règles de liaison/.test(message),
            tables: FIXTURE_TABLES.every(t => st.tables.indexOf(t) !== -1) && rowCount('TestEvenements') === 0 && rowCount('TestInvites') === 0,
            rule: !!rule && rule.mode === 'match' && rule.colonneCible === 'id' && rule.colonneSource === 'Evenement' && rule.tableSource === 'TestInvites',
            model: !!model && model.NomFichierPDF === 'Badge #TestInvites.Code' && /TestInvites/.test(model.Contenu) && margins.format === 'A6' && margins.orientation === 'landscape' && margins.top === 8 && margins.left === 8,
            status: /TestEvenements, TestInvites/.test(status) && /ses tables vides/.test(status),
            galleryClosed: !galleryOpen() && !previewOpen(),
          };
          return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, message, listed, details, status, margins }) };
        });
      } finally { dialogs.restore(); I18n.setLang(wasLang); await cleanFixture(); await h.resetEditor(); }
    },
  });

  cases.push({
    id: 'gallery_pack_cancel_at_the_question_creates_neither_tables_nor_template',
    description: '« Annuler » à la question de « Créer avec ses tables » : aucune table, aucune règle, aucun modèle ; l’aperçu reste ouvert',
    run: async (h) => {
      await h.resetEditor();
      await cleanFixture();
      const dialogs = packFlow(h, { confirm: async () => false });
      try {
        return await withFixtureEntry({}, async (entry) => {
          const modelsBefore = modelCount();
          stub().clearActionLog();
          await openPreviewOf(entry);
          el('tpl-preview-use-pack').click();
          await waitFor(() => dialogs.asked.some(a => a.kind === 'confirm'), 3000);
          await sleep(500);
          const checks = {
            asked: dialogs.asked.filter(a => a.kind === 'confirm').length === 1,
            noTable: stub().countActions('AddTable') === 0 && FIXTURE_TABLES.every(t => stub().state.tables.indexOf(t) === -1),
            noRule: noLinkFor('TestEvenements'),
            noModel: modelCount() === modelsBefore,
            stillThere: previewOpen(),
          };
          return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify(checks) };
        });
      } finally { dialogs.restore(); await cleanFixture(); await h.resetEditor(); }
    },
  });

  cases.push({
    id: 'gallery_pack_conflicting_table_is_told_and_nothing_is_created',
    description: 'Une table du document porte déjà le nom d’une table du modèle avec d’autres colonnes : la fenêtre le dit (la table, les colonnes qui manquent, quoi faire), la question de création n’est pas posée, rien n’est créé ni modifié',
    run: async (h) => {
      await h.resetEditor();
      await cleanFixture();
      stub().setVariables('TestInvites', { Nom: 'Text' });
      const dialogs = packFlow(h);
      const wasLang = I18n.getLang();
      I18n.setLang('fr');
      try {
        return await withFixtureEntry({}, async (entry) => {
          const modelsBefore = modelCount();
          stub().clearActionLog();
          await openPreviewOf(entry);
          el('tpl-preview-use-pack').click();
          await waitFor(() => dialogs.asked.some(a => a.kind === 'choose' && !(a.choices && a.choices.length)), 4000);
          await sleep(300);
          const told = dialogs.asked.find(a => a.kind === 'choose' && !(a.choices && a.choices.length));
          const message = told ? told.message : '';
          const checks = {
            told: !!told && told.title === 'Ce modèle ne peut pas être créé ici' && /TestInvites/.test(message) && /Code, Categorie, Evenement/.test(message) && /Rien n’a été créé ni modifié/.test(message) && /Renommez ou complétez/.test(message),
            noQuestion: dialogs.asked.every(a => a.kind !== 'confirm'),
            nothing: stub().countActions('AddTable') === 0 && stub().state.tables.indexOf('TestEvenements') === -1 && same(Object.keys(stub().state.columns.TestInvites), ['Nom']),
            noModel: modelCount() === modelsBefore,
            stillThere: previewOpen(),
          };
          return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, message }) };
        });
      } finally { dialogs.restore(); I18n.setLang(wasLang); await cleanFixture(); await h.resetEditor(); }
    },
  });

  cases.push({
    id: 'gallery_pack_with_all_its_tables_already_there_creates_only_the_template_without_asking',
    description: 'Toutes les tables du modèle sont déjà dans le document, telles que le modèle les veut : aucune question, aucune table touchée ; le modèle et la règle de liaison sont posés et le coin d’état dit que les tables du document sont utilisées',
    run: async (h) => {
      await h.resetEditor();
      await cleanFixture();
      const dialogs = packFlow(h);
      const wasLang = I18n.getLang();
      I18n.setLang('fr');
      try {
        // Les tables comme le modèle les veut, posées par un premier « Créer avec ses tables » puis laissées dans le document.
        const pack = await TemplateGallery.fetchPack({ pack: 'test-tables/pack.json', __base: DEV_BASE });
        await TemplatePack.apply(pack);
        await GristAPI.deleteLinkRule('TestEvenements');
        return await withFixtureEntry({}, async (entry) => {
          const modelsBefore = modelCount();
          stub().clearActionLog();
          await openPreviewOf(entry);
          el('tpl-preview-use-pack').click();
          const done = await waitFor(() => !previewOpen() && modelCount() === modelsBefore + 1, 8000);
          await sleep(300);
          const status = el('status-msg').textContent;
          const checks = {
            done,
            noQuestion: dialogs.asked.every(a => a.kind !== 'confirm'),
            noTable: stub().countActions('AddTable') === 0,
            rule: !!GristAPI.getLinkRule('TestEvenements', 'TestInvites'),
            status: /avec les tables du document/.test(status) && /TestEvenements, TestInvites/.test(status),
          };
          return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, status }) };
        });
      } finally { dialogs.restore(); I18n.setLang(wasLang); await cleanFixture(); await h.resetEditor(); }
    },
  });

  cases.push({
    id: 'gallery_pack_double_click_creates_the_tables_and_the_template_once',
    description: 'Deux clics sur « Créer avec ses tables » (Grist met du temps à répondre) : une seule question, un seul lot de tables, un seul modèle',
    run: async (h) => {
      await h.resetEditor();
      await cleanFixture();
      const dialogs = packFlow(h, { confirm: async () => { await sleep(250); return true; } });
      try {
        return await withFixtureEntry({}, async (entry) => {
          const modelsBefore = modelCount();
          stub().clearActionLog();
          await openPreviewOf(entry);
          const button = el('tpl-preview-use-pack');
          button.click();
          await sleep(60);
          button.click();
          await waitFor(() => !previewOpen() && modelCount() >= modelsBefore + 1, 8000);
          await sleep(800);
          const checks = {
            oneQuestion: dialogs.asked.filter(a => a.kind === 'confirm').length === 1,
            oneBatch: stub().getActionLog().filter(a => a[0] === 'AddTable' && a[1] === 'TestEvenements').length === 1,
            oneModel: modelCount() === modelsBefore + 1,
          };
          return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify(checks) };
        });
      } finally { dialogs.restore(); await cleanFixture(); await h.resetEditor(); }
    },
  });

  cases.push({
    id: 'gallery_pack_use_without_tables_keeps_the_page_but_no_variables_and_no_file_names',
    description: '« Utiliser ce modèle » sur un modèle à pack : le texte seul, sans les variables ni les tables, mais avec la page du modèle (A6 paysage) ; ni nom de fichier PDF ni champ d’e-mail qui parleraient de variables absentes',
    run: async (h) => {
      await h.resetEditor();
      await cleanFixture();
      const dialogs = packFlow(h);
      try {
        return await withFixtureEntry({}, async (entry) => {
          const modelsBefore = modelCount();
          stub().clearActionLog();
          await openPreviewOf(entry);
          el('tpl-preview-use-empty').click();
          const done = await waitFor(() => !previewOpen() && modelCount() === modelsBefore + 1, 8000);
          await sleep(300);
          const model = newestModel();
          const margins = model && model.Margins ? JSON.parse(model.Margins) : {};
          const checks = {
            done,
            noTable: stub().countActions('AddTable') === 0 && FIXTURE_TABLES.every(t => stub().state.tables.indexOf(t) === -1),
            noQuestion: dialogs.asked.every(a => a.kind !== 'confirm'),
            textOnly: !!model && model.Contenu.indexOf('var-badge') === -1 && /VIP/.test(model.Contenu),
            page: margins.format === 'A6' && margins.orientation === 'landscape',
            noFileName: !!model && !model.NomFichierPDF,
          };
          return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, margins }) };
        });
      } finally { dialogs.restore(); await cleanFixture(); await h.resetEditor(); }
    },
  });

  cases.push({
    id: 'gallery_use_in_english_names_the_model_like_the_card_and_keeps_its_text_in_french',
    description: 'Interface en anglais : « Use this template » sur la carte « Rent receipt » (quittance-loyer) enregistre le modèle sous le nom que la carte montrait (pas le nom français du catalogue), le dit au coin d’état, et son texte reste en français',
    run: async (h) => {
      await h.resetEditor();
      const restore = setSearch('');
      const dialogs = packFlow(h);
      const wasLang = I18n.getLang();
      try {
        I18n.setLang('en');
        const modelsBefore = modelCount();
        // La carte du catalogue réel, trouvée par le nom que la grille montre en anglais ; `pack` dit seulement à l'aide d'attendre la lecture du pack.
        const card = await openPreviewOf({ name: 'Rent receipt', pack: true });
        if (!card) return { pass: false, notes: 'la carte « Rent receipt » n’est pas dans la grille' };
        const title = el('tpl-preview-name').textContent;
        el('tpl-preview-use-empty').click();
        const done = await waitFor(() => !previewOpen() && modelCount() === modelsBefore + 1, 8000);
        await sleep(300);
        const model = newestModel();
        const status = el('status-msg').textContent;
        const checks = {
          done,
          title: title === 'Rent receipt',
          named: !!model && model.Nom === 'Rent receipt',
          status: status.indexOf('“Rent receipt”') !== -1,
          frenchText: !!model && /QUITTANCE DE LOYER/.test(model.Contenu),
        };
        return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, name: model && model.Nom, status }) };
      } finally { dialogs.restore(); I18n.setLang(wasLang); closeGallery(); restore(); await h.resetEditor(); }
    },
  });

  cases.push({
    id: 'gallery_every_feature_a_template_shows_has_a_label_in_both_languages',
    description: 'Chaque clé de `shows` des catalogues (templates-gallery et ?dev) a son libellé en français et en anglais, sans doublon dans une entrée',
    run: async () => {
      const restore = setSearch('?dev');
      const wasLang = I18n.getLang();
      const problems = [];
      try {
        const entries = await TemplateGallery.loadManifest();
        const keys = new Set();
        entries.forEach(entry => {
          const shows = entry.shows || [];
          if (!Array.isArray(shows)) { problems.push(entry.id + ' : shows n’est pas une liste'); return; }
          if (new Set(shows).size !== shows.length) problems.push(entry.id + ' : une fonction est nommée deux fois');
          shows.forEach(key => keys.add(key));
        });
        ['fr', 'en'].forEach(lang => {
          I18n.setLang(lang);
          keys.forEach(key => { if (I18n.t('gallery.shows.' + key) === 'gallery.shows.' + key) problems.push('« ' + key + ' » sans libellé en ' + lang); });
        });
        return { pass: problems.length === 0 && keys.size >= 3, notes: problems.length ? problems.join(' | ') : keys.size + ' fonctions, toutes libellées' };
      } finally { I18n.setLang(wasLang); restore(); }
    },
  });

  // Ce que les fichiers d'un pack disent, recoupé : les variables du texte (et de son en-tête et pied), les zones répétées (table, colonne de la liste, tri, filtre), les conditions,
  // les calculs, le nom du PDF et les champs de l'e-mail visent des tables et des colonnes du pack ; les formules ne nomment que des tables et des colonnes du pack.
  // (Un pack sans cette fermeture se paie en cellules d'erreur dans Grist : les formules d'une table inconnue échouent en silence, essai du 09/10.)
  // Une colonne SANS table dans une règle de condition est une colonne de la table de la page (`pack.main`), jamais celle d'une zone répétée qui la contient : pour lire la ligne
  // du tour il faut écrire « Table.Colonne » (essai du 09/10 : « SousSeuil » nu, dans l'astérisque d'une fiche d'inventaire, n'était jamais vrai). Les règles du FILTRE d'une zone,
  // elles, lisent les colonnes de la table de la zone.
  function closureProblems(entry, pack, html, headerFooter) {
    const problems = [];
    const tableById = {};
    pack.tables.forEach(table => { tableById[table.id] = table; });
    const hasColumn = (table, id) => id === 'id' || table.columns.some(column => column.id === id);
    const mention = (ref, defaultTable, where) => {
      const dot = String(ref).indexOf('.');
      const tableId = dot === -1 ? defaultTable : ref.slice(0, dot);
      const columnId = dot === -1 ? ref : ref.slice(dot + 1);
      const table = tableById[tableId];
      if (!table) problems.push(entry.id + ' : ' + where + ' nomme la table « ' + tableId + ' », absente du pack');
      else if (!hasColumn(table, columnId)) problems.push(entry.id + ' : ' + where + ' nomme « ' + tableId + '.' + columnId + ' », absente du pack');
    };
    const json = (node, name) => { try { return JSON.parse(node.getAttribute(name)); } catch (e) { problems.push(entry.id + ' : ' + name + ' illisible'); return null; } };
    const inspect = (source, label) => {
      const root = document.createElement('template');
      root.innerHTML = source;
      root.content.querySelectorAll('[data-table][data-column], [data-var-table][data-var-column]').forEach(node => {
        const tableId = node.getAttribute('data-table') || node.getAttribute('data-var-table');
        const columnId = node.getAttribute('data-column') || node.getAttribute('data-var-column');
        mention(tableId + '.' + columnId, null, label + 'le texte');
      });
      root.content.querySelectorAll('[data-otherwise-table][data-otherwise-column]').forEach(node => mention(node.getAttribute('data-otherwise-table') + '.' + node.getAttribute('data-otherwise-column'), null, label + 'un « sinon afficher »'));
      root.content.querySelectorAll('[data-loop]').forEach(node => {
        const loop = json(node, 'data-loop');
        if (!loop) return;
        if (!tableById[loop.table]) { problems.push(entry.id + ' : ' + label + 'une zone répétée nomme la table « ' + loop.table + ' », absente du pack'); return; }
        if (loop.via) {
          mention(loop.via.table + '.' + loop.via.column, null, label + 'la colonne d’une zone répétée');
          const viaTable = tableById[loop.via.table];
          const viaColumn = viaTable && viaTable.columns.find(column => column.id === loop.via.column);
          if (viaColumn && !new RegExp(':' + loop.table + '$').test(String(viaColumn.type))) problems.push(entry.id + ' : ' + label + loop.via.table + '.' + loop.via.column + ' ne liste pas des lignes de « ' + loop.table + ' »');
        }
        if (loop.sort && loop.sort.column) mention(loop.table + '.' + loop.sort.column, null, label + 'le tri d’une zone répétée');
        ((loop.filter && loop.filter.rules) || []).forEach(rule => mention(rule.column, loop.table, label + 'le filtre d’une zone répétée'));
      });
      root.content.querySelectorAll('[data-condition]').forEach(node => {
        const condition = json(node, 'data-condition');
        ((condition && condition.rules) || []).forEach(rule => {
          mention(rule.column, pack.main, label + 'une condition');
          if (rule.valueColumn) mention(rule.valueColumn, pack.main, label + 'une condition');
        });
      });
      root.content.querySelectorAll('[data-formula]').forEach(node => {
        (node.getAttribute('data-formula').match(/\{[^}]+\}/g) || []).forEach(ref => mention(ref.slice(1, -1), null, label + 'un calcul'));
      });
      root.content.querySelectorAll('[data-qr-text]').forEach(node => {
        (node.getAttribute('data-qr-text').match(/#[A-Z][A-Za-z0-9_]*\.[A-Za-z][A-Za-z0-9_]*/g) || []).forEach(ref => mention(ref.slice(1), null, label + 'un code QR'));
      });
    };
    inspect(html, '');
    if (headerFooter) ['header', 'footer'].forEach(zone => ['default', 'first'].forEach(which => { if (headerFooter[zone] && headerFooter[zone][which]) inspect(headerFooter[zone][which], 'l’en-tête et le pied : '); }));
    const template = pack.template || {};
    const email = template.email || {};
    [template.pdfName, email.destinataires, email.cc, email.cci, email.objet].forEach(field => {
      (String(field || '').match(/#[A-Z][A-Za-z0-9_]*\.[A-Za-z][A-Za-z0-9_]*/g) || []).forEach(ref => mention(ref.slice(1), null, 'le nom du PDF ou l’e-mail'));
    });
    pack.tables.forEach(table => table.columns.forEach(column => {
      if (!column.formula) return;
      const where = entry.id + ' : ' + table.id + '.' + column.id;
      (column.formula.match(/\b[A-Z][A-Za-z0-9_]*(?=\.(?:lookupRecords|lookupOne|all)\b)/g) || []).forEach(name => { if (!tableById[name]) problems.push(where + ' nomme la table « ' + name + ' », absente du pack'); });
      (column.formula.match(/\$[A-Za-z_][A-Za-z0-9_]*/g) || []).forEach(ref => { const id = ref.slice(1); if (!hasColumn(table, id)) problems.push(where + ' lit « ' + ref + ' », colonne absente de la table'); });
      (column.formula.match(/\b[A-Z][A-Za-z0-9_]*\.lookup(?:Records|One)\(([^)]*)\)/g) || []).forEach(call => {
        const target = tableById[call.slice(0, call.indexOf('.'))];
        if (!target) return;
        (call.match(/\b[A-Za-z_][A-Za-z0-9_]*(?==)/g) || []).forEach(id => { if (!hasColumn(target, id)) problems.push(where + ' cherche dans « ' + target.id + ' » la colonne « ' + id + ' », absente'); });
      });
    }));
    return problems;
  }

  cases.push({
    id: 'gallery_every_pack_in_the_catalogues_is_valid_closed_and_has_its_images',
    description: 'Chaque modèle à pack des catalogues (templates-gallery et ?dev) : pack valide, variables du texte et formules qui ne nomment que ses tables et ses colonnes, vignette et captures présentes avec leur taille, fonctions montrées libellées',
    run: async () => {
      const restore = setSearch('?dev');
      const problems = [];
      let count = 0;
      try {
        const entries = (await TemplateGallery.loadManifest()).filter(entry => entry.pack);
        for (const entry of entries) {
          count++;
          try {
            const [pack, html, headerFooter] = await Promise.all([TemplateGallery.fetchPack(entry), TemplateGallery.fetchHtml(entry), TemplateGallery.fetchHeaderFooter(entry)]);
            closureProblems(entry, pack, html, headerFooter).forEach(p => problems.push(p));
            const pages = entry.preview || [];
            if (!Array.isArray(pages)) problems.push(entry.id + ' : preview n’est pas une liste');
            for (const shot of Array.isArray(pages) ? pages : []) {
              if (!(shot.w > 0 && shot.h > 0)) problems.push(entry.id + ' : une capture sans taille (w, h)');
              const res = await fetch(TemplateGallery.resolveUrl(shot.src, entry), { cache: 'no-store' });
              if (!res.ok) problems.push(entry.id + ' : capture absente ' + shot.src);
            }
            const thumb = await fetch(TemplateGallery.resolveUrl(entry.screenshot, entry), { cache: 'no-store' });
            if (!thumb.ok) problems.push(entry.id + ' : vignette absente ' + entry.screenshot);
          } catch (e) { problems.push(entry.id + ' : ' + e.message); }
        }
        return { pass: problems.length === 0 && count >= 1, notes: problems.length ? problems.join(' | ') : count + ' modèle(s) à pack vérifiés' };
      } finally { restore(); }
    },
  });

  cases.push({
    id: 'gallery_pack_question_of_every_catalogue_template_is_one_sentence_and_a_list_of_tables_with_their_role_in_both_languages',
    description: 'La question « Créer les tables du modèle ? » de chaque modèle à tables du catalogue, en français et en anglais (consigne 138 de GFS) : une seule phrase ; les tables à créer en liste, dans l’ordre du pack, le nom exact puis son rôle dans la langue de l’interface (jamais vide, jamais le même dans les deux langues) ; les colonnes de chaque table sous « Détails »',
    run: async () => {
      const wasLang = I18n.getLang();
      const problems = [];
      let count = 0;
      try {
        const entries = (await TemplateGallery.loadManifest()).filter(entry => entry.pack && entry.tables !== false);
        for (const entry of entries) {
          const pack = await TemplateGallery.fetchPack(entry);
          const plan = TemplatePack.plan(pack, { tables: {} });
          const roles = {};
          for (const lang of ['fr', 'en']) {
            I18n.setLang(lang);
            const request = TemplateGalleryModal.confirmRequest(pack, plan, entry);
            count++;
            const where = entry.id + ' (' + lang + ')';
            if (/\n/.test(request.message) || /[.?!]\s/.test(request.message)) problems.push(where + ' : le message n’est pas une seule phrase : ' + JSON.stringify(request.message));
            if (JSON.stringify(request.tables.map(table => table.name)) !== JSON.stringify(plan.create)) problems.push(where + ' : la liste n’est pas celle des tables à créer, dans l’ordre du pack : ' + JSON.stringify(request.tables.map(table => table.name)));
            for (const table of request.tables) {
              if (!table.role) problems.push(where + ' : « ' + table.name + ' » sans rôle');
              else if (table.role !== I18n.t('gallery.tableRole.' + table.name)) problems.push(where + ' : « ' + table.name + ' » : le rôle n’est pas celui de gallery.tableRole.' + table.name);
              (roles[table.name] = roles[table.name] || {})[lang] = table.role;
              const columns = pack.tables.find(candidate => candidate.id === table.name).columns.length;
              if (!String(request.details).includes(table.name) || !new RegExp('\\b' + columns + '\\b').test(String(request.details).split('\n').find(line => line.includes(table.name)) || '')) problems.push(where + ' : « Détails » ne dit pas les ' + columns + ' colonnes de « ' + table.name + ' »');
            }
          }
          for (const [name, byLang] of Object.entries(roles)) if (byLang.fr === byLang.en) problems.push(entry.id + ' : le rôle de « ' + name + ' » est le même dans les deux langues : ' + byLang.fr);
        }
        return { pass: problems.length === 0 && count >= 2, notes: problems.length ? problems.slice(0, 6).join(' | ') : count + ' questions vérifiées (' + entries.length + ' modèles × 2 langues)' };
      } finally { I18n.setLang(wasLang); }
    },
  });

  cases.push({
    id: 'gallery_closure_check_sees_a_bare_condition_column_that_is_not_on_the_page_table_and_a_loop_that_lists_other_rows',
    description: 'Le contrôle des catalogues attrape ce qui échoue en silence : une condition dont la colonne nue n’est pas celle de la table de la page (astérisque d’une zone répétée), une colonne de liste qui ne liste pas la table de la zone, un calcul, un tri ou un champ d’e-mail qui nomment une colonne absente',
    run: async () => {
      const p = 'Zy';
      const raw = rawPack(p);
      raw.main = p + 'Evenements';
      raw.links = [];
      const pack = TemplatePack.normalize(raw, null);
      const entry = { id: 'controle' };
      const esc = value => JSON.stringify(value).replace(/"/g, '&quot;');
      // Une zone répétée sur les invités de l'événement (colonne de liste « Invites »), un astérisque conditionnel et un calcul ; chaque argument fait la variante fautive.
      const page = (o = {}) => '<p><span class="var-badge" data-table="' + p + 'Evenements" data-column="Invites" data-loop="'
        + esc({ repeat: 'row', table: p + 'Invites', via: { table: p + 'Evenements', column: o.via || 'Invites' }, sort: { column: o.sort || 'Nom', direction: 'asc' }, filter: { mode: 'all', rules: [{ column: 'Nom', operator: 'non vide', value: '' }] } }) + '"></span>'
        + '<span class="conditional-value" data-condition="' + esc({ mode: 'all', rules: [{ column: o.condition || p + 'Invites.Nom', operator: 'non vide', value: '' }, { column: 'Statut', operator: '=', value: 'Publié' }] }) + '"> *</span>'
        + '<span class="calc-badge" data-formula="{' + (o.calc || p + 'Invites.Nom') + '}"></span></p>';
      const emailRaw = rawPack(p);
      emailRaw.main = p + 'Evenements';
      emailRaw.links = [];
      emailRaw.template = { type: 'email', email: { to: '#' + p + 'Evenements.Absent', cc: '', bcc: '', subject: 'Essai' } };
      const problems = (source, thePack) => closureProblems(entry, thePack || pack, source);
      const checks = {
        good: problems(page()).length === 0,
        bareColumn: problems(page({ condition: 'Evenement' })).some(m => /Evenement/.test(m)), // « Evenement » est une colonne des invités, pas de la table de la page
        viaColumn: problems(page({ via: 'NbInvites' })).some(m => /ne liste pas/.test(m)),
        sortColumn: problems(page({ sort: 'Absent' })).some(m => /Absent/.test(m)),
        calcColumn: problems(page({ calc: p + 'Invites.Absent' })).some(m => /Absent/.test(m)),
        emailField: problems(page(), TemplatePack.normalize(emailRaw, null)).some(m => /Absent/.test(m)),
      };
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify(checks) };
    },
  });

  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.templatePack = cases;
})();
