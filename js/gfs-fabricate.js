// L'appel `fabriquer` de GFS (consigne GFS 123, contrats 5.4 point 20) : une AUTRE app - Calendrier+ - demande à celle-ci le PNG ou le PDF d'un modèle pour des lignes d'une table de Grist, sans que la personne quitte la sienne. GFS démarre cette page CACHÉE dans un second
// cadre (jamais à l'écran : aucun focus, aucune fenêtre, aucun `ouvrir`, `choisir`, `ranger`, `joindre` ni barre), ne lui envoie que cet appel après le contexte, vérifie le fichier rendu (1 octet à 50 Mo, premiers octets) et le nomme lui-même.
//
//   fabriquer { de: { app }, modele, format: 'png'|'pdf', table, lignes: [numéros de ligne], periode?: { du, au, libelle }, valeurs?: { nom: valeur }, nom? }
//     -> { fichier: File, nom?, modele?: { app: 'publipostage', id, type } }
//        ou une erreur : GFS_INTROUVABLE (le modèle n'existe pas), GFS_ACCES (la table ne se lit pas, ou l'export n'est pas permis à la personne), GFS_ANNULE (la personne a refusé la création des tables dans la fenêtre de GFS), le reste GFS_ECHEC ;
//        chaque erreur porte une phrase en clair dans la langue de la page (js/i18n-texts-export.js, `fab.err.*`), que GFS rend telle quelle à l'app qui demande.
//   fabriquer { de: { app: 'gfs' }, modele: '<numéro de ligne, en texte>', format: 'docx'|'xlsx'|'pptx'|'eml', nom?, valeurs? }      (consigne 130 : « Télécharger en ZIP » dans l'explorateur de GFS ; ni `table` ni `lignes`)
//     -> le fichier du modèle dans son format, sans table ni ligne : un format par genre de modèle (document : docx, grille : xlsx, présentation : pptx, email : eml), jamais un macro-modèle. Aucune ligne n'est lue : un champ lié à une ligne de Grist
//        sort VIDE, comme « Exporter » sans ligne choisie (le choix du porteur, 11/12) ; la personne a le droit d'exporter (GFS_ACCES, `fab.err.noExportRight`), aucune fenêtre ne s'ouvre (le rappel des images sans texte alternatif non plus) et aucune table n'est créée.
//
// Le droit « Export » de la personne (Réglages > Accès) est demandé avant tout, pour les six formats, PNG et PDF compris (consigne GFS 133, point 5) : un fichier fabriqué est un fichier qui sort de l'app. Sans lui, GFS_ACCES et la phrase `fab.err.noExportRight`, rien n'est lu,
// rien n'est rangé dans le document (pas même la copie d'un modèle du catalogue), aucun fichier n'est rendu.
//
// Rien ne vient avec l'appel que des numéros de ligne : la table se lit ici, dans Grist (GristAPI.fetchTableRows), et rien n'est lu qui ne soit pas celle de l'appel, les tables que le modèle met en page et celles de ses liens.
//
// Le modèle (`modele`) : un nombre est une ligne de la table des documents de CETTE app (la copie que la personne a pu modifier, et que la réponse a nommée la première fois : `modele.id`) ; sinon c'est l'identifiant d'un modèle du catalogue de la galerie
// (`agenda-linkedin-mois`), dont la copie se range dans le document - une fois : une demande suivante du même modèle retrouve la copie par son nom (TemplateGallery.nameOf) - avec les règles de liaison de son pack (TemplatePack.apply, `create: false` : aucune
// table n'est jamais créée, ni pour un modèle sans ses tables - `tables: false` au catalogue - ni pour un modèle qui les apporte : une table qui manque au document arrête l'appel). Un document en lecture seule ne reçoit pas de copie : seule une copie déjà rangée s'y fabrique.
//
// Les lignes : `lignes` désigne des lignes de `table`, pas forcément celles que le modèle met en page. Calendrier+ donne les événements d'une période (`Calendrier_Events`) pour des modèles dont la table de page est `Calendrier_Agendas` ou `Calendrier_Macros` et dont
// une boucle parcourt les événements : la table de page du modèle (la table de sa première bulle hors boucle, mainTableOf) est celle qui fait le document, une ligne chacun ; les lignes de l'appel sont rattachées aux siennes par la règle de liaison du document
// (celle de la boucle : Variables.resolveLinkedRows), et la boucle ne parcourt que les lignes de l'appel (GristAPI.restrictRows) - jamais tous les événements d'un agenda. Une demande sans ligne met en page l'unique ligne de la table du modèle (la boucle dit alors
// qu'il n'y a rien), et en refuse plusieurs ; une table de page qui est celle de l'appel fait un document par ligne.
//
// Les valeurs de l'app (`periode`, `valeurs`) : elles n'ont pas de colonne. Chaque puce « Valeur d'une app » du modèle (js/app-values.js : un nom et un texte sans l'app) écrit la valeur que l'app a envoyée sous son nom - `valeurs` à son nom,
// et la période sous `periode` et `periode.libelle` (son libellé), `periode.du` et `periode.au` - sinon son texte sans l'app. Elles ne valent que le temps du rendu. `valeurs` est lu ici sur l'appel tel que GFS le donne : le kit (`fabricationArgs`) ne le
// connaît pas encore et le laisse tomber.
//
// Un PNG est un seul document d'une seule page ; un PDF de plusieurs documents est un PDF réuni, chaque document sur de nouvelles pages (MainExport.renderStored, qui tient le verrou des exports : l'enregistrement automatique n'écrit rien pendant ce temps).
//
// Cette page est CACHÉE pendant l'appel : GfsLink.behind() est vrai (aucune fenêtre ne s'ouvre) et la question de l'app « Créer les tables du widget ? » n'est pas posée - personne ne la verrait. L'accord est donné d'avance le temps de l'appel
// (GristAPI.delegateTableConsent, comme pour un import en coulisse : js/gfs-open.js) : GFS pose sa propre question (« Créer des tables pour fabriquer ce fichier ? ») devant le premier lot qui crée une table, et son refus se lit comme celui de la personne.
// Le délai de GFS (90 s pour démarrer, 120 s pour fabriquer) n'est pas lu ici ; cette page ne garde rien en mémoire qu'elle compte retrouver : GFS la détruit 30 s après sa réponse.
//
//   GfsFabricate.init({ render, isReadOnly })     branché par js/main.js : `render(job)` est MainExport.renderStored, `isReadOnly()` celui des droits de la personne
//   GfsFabricate.fabricate(args) -> Promise<{ fichier, nom?, modele? }>   ce que GfsLink donne à l'abonné (inscrit au chargement du script : l'appel arrive 150 ms après le contexte, bien avant le démarrage de l'app)
//   GfsFabricate.readCall(args), GfsFabricate.mainTableOf(html, fallback)   la lecture de la demande et la table de page d'un modèle (les essais)
const GfsFabricate = (function () {
  const APP = 'publipostage';        // l'identifiant de cette app chez GFS : `modele.app` de la réponse
  const LINES_MAX = 5000;
  const MIME = {
    png: 'image/png', pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', eml: 'message/rfc822',
  };
  // Les fichiers que GFS demande dans le format du modèle, sans table ni ligne : le genre de modèle que chaque format écrit - un seul format par genre.
  const FILE_TYPES = { docx: 'document', xlsx: 'grille', pptx: 'presentation', eml: 'email' };
  const FILE_FORMATS = { document: 'docx', grille: 'xlsx', presentation: 'pptx', email: 'eml' };
  const NAMES_POLL_MS = 300;

  let hooks = null;                  // ce que js/main.js donne (init)
  let hooked = () => {};
  const whenHooked = new Promise((resolve) => { hooked = resolve; });
  let turn = Promise.resolve();      // une fabrication à la fois : la suivante attend la fin de celle-ci

  // Une erreur que GFS rend à l'app qui demande : son `code` (GFS_...) et sa phrase en clair.
  function failure(code, key, params) {
    return Object.assign(new Error(I18n.t(key, params)), { code });
  }
  const isText = (value, max) => typeof value === 'string' && value.trim() !== '' && value.length <= max;

  // Le droit « Export » de la personne (Réglages > Accès), demandé AVANT tout le reste, pour tout fichier que l'appel fabrique - un PNG ou un PDF qu'une autre app demande aussi bien que le Word, l'Excel, le PowerPoint ou le .eml de la 130 : c'est un fichier
  // qui sort de l'app (consigne GFS 133, point 5). Refusé, rien n'est lu, rien n'est rangé dans le document, aucun fichier n'est rendu.
  function requireExportRight() {
    if (!AccessRights.get().canExport) throw failure('GFS_ACCES', 'fab.err.noExportRight');
  }

  // La demande telle que GFS la donne, lue sans rien supposer (un champ de plus ne casse rien ; une forme hors règle est refusée avec sa phrase). Les lignes sont des entiers d'au moins 1, une fois chacun, dans l'ordre demandé.
  // Un fichier dans le format du modèle (`docx`, `xlsx`, `pptx`, `eml`) ne demande que le modèle : GFS ne donne alors ni table ni lignes (le kit les rend vides, `table` et `lignes` sont ignorés), `file` est vrai et `table` vaut ''.
  function readCall(args) {
    const given = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
    const asFile = Object.prototype.hasOwnProperty.call(FILE_TYPES, given.format);
    const lines = Array.isArray(given.lignes) ? given.lignes : null;
    if (!isText(given.modele, 200)) throw failure('GFS_ECHEC', 'fab.err.badCall');
    if (!asFile && (!isText(given.table, 100) || (given.format !== 'png' && given.format !== 'pdf')
      || !lines || lines.length > LINES_MAX || !lines.every(line => Number.isInteger(line) && line >= 1))) throw failure('GFS_ECHEC', 'fab.err.badCall');
    const call = asFile ? { modele: given.modele.trim(), table: '', format: given.format, lignes: [], file: true } : { modele: given.modele.trim(), table: given.table, format: given.format, lignes: Array.from(new Set(lines)) };
    const period = given.periode;
    if (period && typeof period === 'object' && isText(period.libelle, 120)) call.periode = { du: String(period.du || ''), au: String(period.au || ''), libelle: period.libelle };
    if (isText(given.nom, 120)) call.nom = given.nom;
    // Les valeurs de l'app : celles qui sont utilisables (un nom, un texte, un nombre ou un booléen), jamais une demande refusée pour elles - la puce qui n'en trouve pas écrit son texte sans l'app.
    const sent = AppValues.readSent(given.valeurs);
    if (Object.keys(sent).length) call.valeurs = sent;
    return call;
  }

  // La table de page d'un modèle, celle dont une ligne fait un document : la table de la première bulle du texte qui n'est celle d'aucune boucle (les bulles d'une zone répétée parlent de la table de sa boucle), sinon la table qu'une boucle « par une liste de
  // références » nomme pour sa page, sinon `fallback` (la table de l'appel : un modèle sans variable met en page chaque ligne qu'on lui donne).
  function mainTableOf(html, fallback) {
    const root = Dom.inertTemplate(html || '').content;
    const loops = new Set();
    let via = null;
    root.querySelectorAll('[data-loop]').forEach((node) => {
      let loop = null;
      try { loop = LoopRules.normalizeLoop(JSON.parse(node.getAttribute('data-loop'))); } catch (e) { loop = null; }
      if (!loop) return;
      loops.add(loop.table);
      if (!via && loop.via) via = loop.via.table;
    });
    const bubbles = root.querySelectorAll('.var-badge[data-table], img.editor-image[data-var-table]');
    for (const bubble of bubbles) {
      const table = bubble.getAttribute('data-table') || bubble.getAttribute('data-var-table');
      if (table && !loops.has(table)) return table;
    }
    return via || fallback;
  }

  // ---- Le modèle ----

  // Pourquoi un modèle du catalogue ne se fabrique pas ici, en une phrase ('' quand rien ne manque) : l'extension de son type (une présentation demande « diapositives »), puis la première que son pack exige et que GFS n'a pas allumée.
  function unavailableReason(pack, type) {
    const byType = SlidesEntry.unavailableReason(type);
    if (byType) return byType;
    const missing = ((pack && pack.requires) || []).filter(id => Extensions.isKnown(id) && !Extensions.isActive(id));
    return missing.length ? I18n.t('template.unavailable.extension', { name: Extensions.nameOf(missing[0]) }) : '';
  }

  // Le modèle enregistré, lu en entier et d'un genre qui se fabrique : jamais celui dont le texte n'a pas pu être lu (un texte vide en sortirait un document vide), ni un macro-modèle (il s'assemble avec ses annexes, ligne par ligne : MacroTemplates).
  function checked(tpl, loaded) {
    if (!loaded || tpl.chargee === false) throw failure('GFS_ECHEC', 'fab.err.modelUnreadable', { name: tpl.nom });
    if (tpl.typeModele === 'macro') throw failure('GFS_ECHEC', 'fab.err.modelMacro', { name: tpl.nom });
    if (!Templates.isOpenableType(tpl.typeModele)) throw failure('GFS_ECHEC', 'fab.err.modelUnavailable', { name: tpl.nom, why: Templates.unavailableText(tpl.typeModele) });
    return tpl;
  }

  async function storedModel(id) {
    const loaded = await Templates.ensureWithReferences([id]).catch(() => false);
    const tpl = Templates.byId(id);
    if (!tpl) throw failure('GFS_INTROUVABLE', 'fab.err.modelMissing', { modele: id });
    return checked(tpl, loaded);
  }

  // Les règles de liaison du pack : celles qu'un modèle de la galerie pose en s'installant, hors de tout écran - SANS jamais créer de table (`create: false` : la question « Créer les tables du modèle ? » est celle de la galerie, que personne ne verrait ici).
  // Une table qui manque au document (`absent`) arrête l'appel, que le modèle vienne sans ses tables (`tables: false` au catalogue) ou avec elles ; une table qui n'a pas les colonnes du pack (`conflict`) aussi.
  async function installPack(pack, name) {
    try { await TemplatePack.apply(pack, { create: false }); }
    catch (e) {
      if (!TemplatePack.isPackError(e)) throw e;
      const tables = e.packCode === 'absent' ? e.details.tables : (e.details.conflicts || []).map(conflict => conflict.table);
      throw failure('GFS_ACCES', 'fab.err.tablesMissing', { n: tables.length || 1, tables: tables.join(', '), name });
    }
  }

  // Le modèle du catalogue : sa copie dans le document (retrouvée par son nom si une demande précédente l'a rangée), créée sinon, avec ses règles de liaison. Rien n'est écrit avant que tout soit lisible : le catalogue, le modèle, son pack.
  async function catalogueModel(id) {
    let entry;
    try { entry = (await TemplateGallery.loadManifest()).find(candidate => candidate.id === id); }
    catch (e) { console.warn('[GfsFabricate] catalogue illisible', e); throw failure('GFS_ECHEC', 'fab.err.failed'); }
    if (!entry) throw failure('GFS_INTROUVABLE', 'fab.err.modelMissing', { modele: id });
    const name = TemplateGallery.nameOf(entry);
    const [html, pack, headerFooter] = await Promise.allSettled([TemplateGallery.fetchHtml(entry), TemplateGallery.fetchPack(entry), TemplateGallery.fetchHeaderFooter(entry)]);
    if (html.status === 'rejected' || pack.status === 'rejected' || headerFooter.status === 'rejected' || !html.value) {
      console.warn('[GfsFabricate] modèle du catalogue illisible', id);
      throw failure('GFS_ECHEC', 'fab.err.modelUnreadable', { name });
    }
    const found = pack.value;
    const type = found ? found.template.type : 'document';
    const why = unavailableReason(found, type);
    if (why) throw failure('GFS_ECHEC', 'fab.err.modelUnavailable', { name, why });
    const kept = Templates.getCached().find(tpl => tpl.nom === name && (tpl.typeModele || 'document') === type);
    if (hooks.isReadOnly()) {
      if (!kept) throw failure('GFS_ECHEC', 'fab.err.readOnly', { name });
      return checked(kept, await Templates.ensureWithReferences([kept.id]).catch(() => false));
    }
    if (found) await installPack(found, name);
    if (kept) return checked(kept, await Templates.ensureWithReferences([kept.id]).catch(() => false));
    const created = await Templates.createInBackground({
      nom: Templates.uniqueName(name), contenu: found ? html.value : TemplateGallery.stripVariableBadges(html.value), nomFichierPDF: found ? found.template.pdfName : '',
      headerFooter: headerFooter.value || null, margins: found ? TemplatePack.marginsOf(found) : null, typeModele: type,
    });
    // La ligne neuve est dans le cache dès son écriture, quel que soit le mode de lecture de la table (Templates.createInBackground l'y range : consigne 132 de GFS, aucune lecture de plus) ; si une lecture partie avant elle l'a retirée, elle se relit seule.
    if (!Templates.byId(created.id)) await Templates.refreshRows([created.id]).catch(() => undefined);
    return storedModel(String(created.id));
  }

  // ---- Les lignes ----

  // Les lignes demandées de la table de l'appel, dans l'ordre demandé (une ligne que Grist n'a plus est laissée) ; une table qui ne se lit pas (absente, refusée par une règle d'accès) est GFS_ACCES.
  async function readCallRows(call) {
    let all;
    try { all = await GristAPI.fetchTableRows(call.table); }
    catch (e) { console.warn('[GfsFabricate] table illisible', call.table, e); throw failure('GFS_ACCES', 'fab.err.tableUnreadable', { table: call.table }); }
    const byId = new Map(all.map(row => [row.id, row]));
    const rows = call.lignes.map(id => byId.get(id)).filter(Boolean);
    if (call.lignes.length && !rows.length) throw failure('GFS_ECHEC', 'fab.err.noRows', { table: call.table });
    return rows;
  }

  // Les lignes de la table de page du modèle qui font chacune un document : celles de l'appel quand c'est la même table ; sinon celles que la règle de liaison du document rattache aux lignes de l'appel (les événements d'un agenda : l'agenda). Une demande sans
  // ligne met en page l'unique ligne de la table de page.
  async function pageRows(call, main, rows) {
    const readMain = async () => {
      try { return await GristAPI.fetchTableRows(main); }
      catch (e) { console.warn('[GfsFabricate] table du modèle illisible', main, e); throw failure('GFS_ACCES', 'fab.err.tableUnreadable', { table: main }); }
    };
    if (main === call.table) {
      if (!rows.length) throw failure('GFS_ECHEC', 'fab.err.noRowsAsked');
      return rows;
    }
    if (!rows.length) {
      const all = await readMain();
      if (all.length === 1) return all;
      throw failure('GFS_ECHEC', all.length ? 'fab.err.noMainRow' : 'fab.err.emptyMain', { main, n: all.length });
    }
    const rule = GristAPI.getLinkRule(call.table, main);
    if (!rule) throw failure('GFS_ECHEC', 'fab.err.noLink', { table: call.table, main });
    if (rule.mode !== 'match') throw failure('GFS_ECHEC', 'fab.err.linkUnsupported', { table: call.table, main });
    const candidates = await readMain();
    const asked = new Set(rows.map(row => row.id));
    const owners = [];
    try {
      // Chaque ligne de la table de page demande ses lignes liées par la règle que la boucle suit à la lecture : le même rattachement (colonne Référence, texte affiché, liste), jamais une règle réécrite ici.
      await GristAPI.withReadPass(async () => {
        for (const candidate of candidates) {
          const linked = await Variables.resolveLinkedRows(call.table, rule, candidate, main, { fetchRows: GristAPI.fetchTableRows });
          if (linked.some(row => asked.has(row.id))) owners.push(candidate);
        }
      });
    } catch (e) {
      console.warn('[GfsFabricate] lien illisible', call.table, main, e);
      throw failure('GFS_ECHEC', 'fab.err.linkUnsupported', { table: call.table, main });
    }
    if (!owners.length) throw failure('GFS_ECHEC', 'fab.err.noOwner', { table: call.table, main });
    return owners;
  }

  // ---- La fabrication ----

  // La cause d'un échec du rendu (MainExport.renderStored) en phrase ; une erreur qui n'est pas de celles-là est notée et dite sans détail.
  function renderFailure(error, tpl) {
    if (error && typeof error.code === 'string' && /^GFS_[A-Z_]{1,40}$/.test(error.code)) return error;
    if (GristAPI.isTablesDeclined(error) || GristAPI.isHostDeclined(error)) return failure('GFS_ANNULE', 'fab.err.declined');
    const cause = error && error.fabrication;
    if (cause === 'manyDocuments') return failure('GFS_ECHEC', 'fab.err.manyDocuments', { n: error.documents });
    if (cause === 'manyPages') return failure('GFS_ECHEC', 'fab.err.manyPages', { n: error.pages });
    if (cause === 'unsupported') return failure('GFS_ECHEC', 'fab.err.modelMacro', { name: tpl.nom });
    if (cause === 'busy') return failure('GFS_ECHEC', 'fab.err.busy');
    console.error('[GfsFabricate] la fabrication a échoué', error);
    return failure('GFS_ECHEC', 'fab.err.failed');
  }

  // La fin du démarrage de la page cachée ; fausse quand il a échoué, ou quand la fenêtre des noms des tables (js/schema-columns.js) le retient : personne ne la verrait, le démarrage ne finirait pas et GFS renoncerait au bout de 90 s.
  function startedPage() {
    const namesWindowOpen = () => typeof NamesUpdateBridge !== 'undefined' && !!NamesUpdateBridge && typeof NamesUpdateBridge.isWindowOpen === 'function' && NamesUpdateBridge.isWindowOpen();
    return new Promise((resolve) => {
      const poll = setInterval(() => { if (namesWindowOpen()) { clearInterval(poll); resolve(false); } }, NAMES_POLL_MS);
      GfsOpen.whenStarted().then((ok) => { clearInterval(poll); resolve(ok === true); }, () => { clearInterval(poll); resolve(false); });
    });
  }

  // La réponse : le fichier rendu, nommé d'après le modèle, et le modèle que GFS peut ouvrir de son explorateur.
  function answer(call, tpl, made) {
    const base = (made.filename || tpl.nom || call.format).trim();
    const reply = {
      fichier: new File([made.blob], base + '.' + call.format, { type: MIME[call.format] }),
      modele: { app: APP, id: String(tpl.id), type: tpl.typeModele || 'document' },
    };
    // GFS nomme le fichier d'après la demande (`nom`, puis le libellé de la période) quand l'app n'en dit pas ; le nom que le modèle donne à son document vient avant le nom du modèle, jamais avant ce que l'app qui demande a choisi.
    if (!call.nom && !call.periode && made.filename) reply.nom = made.filename;
    return reply;
  }

  // Le fichier d'un modèle ENREGISTRÉ dans son format, sans table ni ligne (consigne 130) : GFS ne désigne le modèle que par le numéro de sa ligne, la personne doit pouvoir exporter, et le modèle est du genre que ce format écrit.
  async function fileOf(call) {
    if (!/^\d+$/.test(call.modele)) throw failure('GFS_INTROUVABLE', 'fab.err.modelMissing', { modele: call.modele });
    await Templates.whenComplete();
    const tpl = await storedModel(call.modele);
    const type = tpl.typeModele || 'document';
    if (type !== FILE_TYPES[call.format]) {
      if (!FILE_FORMATS[type]) throw failure('GFS_ECHEC', 'fab.err.failed');
      throw failure('GFS_ECHEC', 'fab.err.formatMismatch', { name: tpl.nom, format: '.' + call.format, expected: '.' + FILE_FORMATS[type] });
    }
    let made;
    try { made = await AppValues.run(AppValues.fromCall(call), () => hooks.render({ tpl, format: call.format, tableId: '', rows: [] })); }
    catch (e) { throw renderFailure(e, tpl); }
    return answer(call, tpl, made);
  }

  async function work(args) {
    const call = readCall(args);
    if (!(await startedPage())) throw failure('GFS_ECHEC', 'fab.err.notStarted');
    await whenHooked;
    try {
      requireExportRight();
      if (call.file) return await fileOf(call);
      const rows = await readCallRows(call);
      // La liste entière des documents : le nom d'une copie déjà rangée ne se cherche pas dans une liste partielle (lecture légère).
      await Templates.whenComplete();
      const tpl = /^\d+$/.test(call.modele) ? await storedModel(call.modele) : await catalogueModel(call.modele);
      const main = mainTableOf(tpl.contenu, call.table);
      const documents = await pageRows(call, main, rows);
      const release = GristAPI.restrictRows({ [call.table]: rows.map(row => row.id) });
      let made;
      try { made = await AppValues.run(AppValues.fromCall(call), () => hooks.render({ tpl, format: call.format, tableId: main, rows: documents })); }
      catch (e) { throw renderFailure(e, tpl); }
      finally { release(); }
      return answer(call, tpl, made);
    } catch (e) {
      if (e && typeof e.code === 'string' && /^GFS_[A-Z_]{1,40}$/.test(e.code)) throw e;
      if (GristAPI.isTablesDeclined(e) || GristAPI.isHostDeclined(e)) throw failure('GFS_ANNULE', 'fab.err.declined');
      console.error('[GfsFabricate] fabrication impossible', e);
      throw failure('GFS_ECHEC', 'fab.err.failed');
    }
  }

  // L'accord pour créer les tables, donné d'avance le temps de l'appel (voir plus haut) ; la question déjà ouverte par le démarrage d'un document sans table est retirée.
  function delegateTables(token, on) {
    if (typeof GristAPI !== 'undefined' && typeof GristAPI.delegateTableConsent === 'function') GristAPI.delegateTableConsent(token, on);
  }

  // L'appel que GfsLink donne : le premier geste est de retirer la question « Créer les tables ? » (le démarrage peut l'avoir ouverte avant que ce script soit chargé), puis la fabrication passe à son tour.
  function fabricate(args) {
    const token = {};
    delegateTables(token, true);
    const run = turn.then(() => work(args));
    turn = run.catch(() => {});
    return run.finally(() => delegateTables(token, false));
  }

  function init(given) {
    hooks = given;
    hooked();
  }

  // Inscrit au chargement : GFS envoie l'appel 150 ms après le contexte, bien avant que js/main.js ait démarré l'app (GfsLink le garde et le donne à l'inscription).
  GfsLink.onFabriquer(fabricate);

  return { init, fabricate, readCall, mainTableOf };
})();
