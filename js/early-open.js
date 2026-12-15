// L'ouverture du document que GFS désigne SANS lire la table des modèles entière d'abord (24/11 : « ça ne sera pas tenable de tout lire en mémoire dès que GFS aura des centaines de dossiers... quand on lance PP sur un
// document, ne lire que celui-là, de la manière la plus efficace possible »). La table `Publipostage_Templates` porte les noms ET les contenus : chez une personne elle pèse 42 Mo, dont 94 % de présentations, et sa lecture
// (4,6 s sur 7,3) tient tout le démarrage, jusqu'au document qu'elle n'a pas besoin de lire. Ici, la ligne du document désigné et celle des réglages du document, lues par l'interface REST de Grist (js/early-preview.js, une
// demande chacune, le jeton en lecture seule), prennent la place du cache des modèles (Templates.seedPartial) : le document s'ouvre depuis lui, et la table entière se lit ensuite, en fond (`finish`, à la fin du démarrage).
//
// Quand cela se fait : GFS désigne un fichier (ni import, ni lecture de PDF, ni modèle du catalogue) d'un type que sa seule ligne suffit à ouvrir (un document, une présentation, une grille, un e-mail : consigne 103 de GFS,
// demande 1, « ces types s'ouvrent aussi depuis leur ligne » ; pas un macro-modèle, dont les emplacements désignent d'autres documents), son texte ne désigne aucun autre modèle (un tableau lié à une grille, une diapositive liée à une
// présentation ou à la page d'un document : `CITES`), la table a ses colonnes d'aujourd'hui (une table d'avant les noms anglais passe par la lecture entière de la liste), les réglages du document ont été lus, et la
// personne n'est pas revenue d'un changement de langue (le modèle qu'elle rouvre est celui du fragment de l'adresse, et il n'est pas forcément la ligne désignée). Au moindre doute, le démarrage est celui d'avant : la
// liste se lit tout de suite, comme avant (par SQL et sans les longs textes quand la table est lourde : js/templates.js, lecture légère), et le fichier se lit ensuite, lui et ceux qu'il désigne, ligne à ligne par numéros.
//
// La lecture d'un PDF (30/11, plan « pdf ») : seuls les RÉGLAGES du document se lisent (aucune ligne de document), la liste n'a aucun document et aucun modèle ne s'ouvre avant le PDF ; la table entière se lit après lui (`finish`).
//
// Ce que le cache partiel ne sait pas : les autres documents. Tout geste qui s'en sert (la liste, « Organiser », le ★, l'e-mail lié, un nom à rendre unique, un autre document que GFS demande d'ouvrir) l'attend
// (Templates.whenComplete), et toute écriture aussi. Le rapport de fluidité (js/perf-trace.js) dit les étapes (`modèles : cache partiel`, `modèles : liste complète`, `ouverture : …`).
const EarlyOpen = (function () {
  // Un texte qui désigne un autre modèle, DONT LE NUMÉRO EST DANS CET ATTRIBUT : le tableau lié à une grille (js/linked-table.js, `data-linked-template`), la diapositive liée à une présentation (js/slide-links.js,
  // `data-link-model`, `data-slide-lock`) ou à la page d'un document (js/page-copies.js, `data-link-page` : « modèle:jeton:… »), le bloc d'une diapositive qui garde sa source ou son origine (js/slide-copies.js : `data-slide-link`
  // et `data-slide-from`, un petit JSON qui porte `model`). Les autres attributs `data-slide-…` et `data-page-…` (le numéro, le texte, les mots d'une diapositive, le format, l'orientation et les sauts d'une page) disent la mise en
  // page du texte lui-même : une présentation en est pleine, ils ne désignent rien. Un faux positif ouvre le fichier comme avant, un faux négatif lui ferait chercher un modèle que le cache partiel n'a pas : dev-tests/
  // verify-early-open.mjs fait lire à cette liste la même chose que les lecteurs de Templates.declareReferences.
  const CITES = /\bdata-(?:linked-template|link-model|link-page|slide-lock|slide-link|slide-from)\s*=/i;
  // Les types que la ligne seule ouvre (js/early-preview.js : ROW_TYPES).
  const OPENS_FROM_ROW = ['document', 'presentation', 'grille', 'email'];
  // Au plus ce temps pour que la ligne arrive : au-delà, la table entière se lit sans elle (une ligne qui n'arrive pas ne doit pas retarder la lecture d'avant de plus que cela). Une présentation pèse des Mo : sa ligne a
  // le temps de sa lecture (EarlyPreview.longReadMs) - sans elle il n'y a rien à ouvrir, et la lire à part, ensuite, la ferait lire deux fois.
  const ROW_WAIT_MS = 2500;
  // 'idle' : pas décidé ; 'partial' : le document s'ouvre depuis son cache ; 'pdf' : un PDF se lit, sans aucun document derrière lui ; 'full' : la table entière se lit, comme avant.
  let plan = 'idle';

  const trace = (label, extra) => { if (typeof PerfTrace !== 'undefined') { try { PerfTrace.mark(label, extra); } catch (e) { /* le rapport ne doit rien casser */ } } };

  // Un rechargement voulu par l'app (changement de langue : `#pp-open=<id>`) rouvre le modèle de l'adresse, avant celui que GFS désigne (js/main.js) : pas de cache partiel, ce modèle n'y est pas forcément.
  const reopens = () => /^#pp-open=/.test(String(location.hash || ''));

  const waitFor = (promise, ms) => Promise.race([promise, new Promise(resolve => setTimeout(() => resolve(null), ms))]);

  // La raison pour laquelle le cache partiel ne convient pas, ou '' quand il convient (la ligne est posée) : `row` est ce que EarlyPreview.row() a rendu.
  async function seedFrom(row) {
    if (!row) return 'pas de ligne désignée';
    if (reopens()) return 'rechargement qui rouvre un modèle';
    if (OPENS_FROM_ROW.indexOf(row.tpl.typeModele) === -1) return 'fichier de type ' + row.tpl.typeModele;
    if (CITES.test(row.tpl.contenu || '')) return 'texte lié à un autre modèle';
    const settings = await waitFor(row.settings, ROW_WAIT_MS);
    if (!settings) return 'réglages du document illisibles';
    return Templates.seedPartial(row.record, settings) ? '' : 'ligne sans les colonnes d’aujourd’hui';
  }

  // La lecture d'un PDF que GFS donne (raison `lire`, avec sa `lecture`) : aucun modèle ne s'ouvre avant lui ni derrière lui (30/11 : « ouvrir un pdf depuis GFS, c'est lent de fou » - la table entière se lisait d'abord,
  // 4,6 s chez la personne, puis le ★ s'ouvrait, puis seulement l'extension et le PDF se chargeaient). Seuls les réglages du document se lisent (js/early-preview.js : `readSettingsOnly`) ; la table entière, le ★ et la ligne
  // de la vue viennent après le PDF (`finish`), ou tout de suite quand il ne s'ouvre pas (js/main.js `openUsualModel`).
  const isReading = opening => !!opening && opening.raison === 'lire' && !!opening.lecture;

  async function seedForReading() {
    if (reopens()) return 'rechargement qui rouvre un modèle';
    const row = await waitFor(EarlyPreview.row(), ROW_WAIT_MS);
    if (!row) return 'réglages du document non demandés';
    const settings = await waitFor(row.settings, ROW_WAIT_MS);
    if (!settings) return 'réglages du document illisibles';
    return Templates.seedPartial(null, settings) ? '' : 'cache des modèles déjà posé';
  }

  // Le cache qui sert au démarrage : la même promesse que Templates.loadAll() (la liste des modèles), prête dès que le document est lu quand le cache partiel convient, après la table entière sinon.
  async function startupTemplates() {
    let reason = '';
    let reading = false;
    try {
      // GFS dit le type du fichier qu'il désigne : un macro-modèle (ses emplacements désignent d'autres documents) ou un type que cette version ne connaît pas ne s'ouvre pas depuis sa seule ligne, et la liste n'attend
      // pas la demande de sa ligne (jeton compris).
      await GfsLink.ready;
      reading = isReading(GfsLink.opening());
      if (reading) reason = await seedForReading();
      else {
        // Le document que le démarrage ouvrira, deviné sans la liste (js/early-preview.js : `aim`) : le fichier que GFS désigne, mais aussi celui du cadre d'avant (marqueur) et le ★ quand GFS ne désigne rien.
        const target = await EarlyPreview.aim();
        const kind = target ? target.kind : EarlyPreview.kindOf(GfsLink.opening());
        reason = kind !== null && !EarlyPreview.covers(kind) ? 'GFS désigne un fichier de type ' + kind : await seedFrom(await waitFor(EarlyPreview.row(), target ? EarlyPreview.waitMsFor(target) : ROW_WAIT_MS));
      }
    } catch (e) { reason = 'erreur : ' + ((e && e.message) || e); }
    if (!reason) {
      plan = reading ? 'pdf' : 'partial';
      trace(reading ? 'ouverture : le PDF seul' : 'ouverture : le document seul', { ms: Math.round(performance.now()) });
      return Templates.getCached();
    }
    plan = 'full';
    trace('ouverture : la table entière', { raison: reason });
    return Templates.loadAll();
  }

  // UN AUTRE DOCUMENT PENDANT LA LECTURE DE LA LISTE (15/12 : « l'ouverture reste super longue, 10 à 20 secondes » - un appel `ouvrir` de GFS ou la ligne de la vue pour un document que le cache partiel ne porte pas attendait la fin de la
  // table entière) : sa ligne seule se lit par l'interface REST, comme celle du démarrage, et se pose dans le cache partiel ; l'appel n'attend plus que cette ligne. Rend vrai quand le document est dans le cache (il y était, ou la
  // liste entière est arrivée entre-temps, ou sa ligne vient d'y être posée), faux quand il faut la liste entière : un type que la ligne seule n'ouvre pas, un texte qui en désigne un autre, une ligne illisible ou introuvable.
  // Jamais rejetée. `kind` : le type que dit GFS (`undefined` : inconnu).
  const pendingRows = new Map();
  function ensureRow(id, kind) {
    if (Templates.isComplete() || Templates.byId(id)) return Promise.resolve(true);
    const key = String(id);
    if (pendingRows.has(key)) return pendingRows.get(key);
    const known = typeof kind === 'string' ? kind : null;
    const run = (async () => {
      const number = Number(id);
      if (!Number.isInteger(number) || number <= 0 || (known !== null && !EarlyPreview.covers(known))) return false;
      const token = await GristAPI.prefetchAccessToken();
      if (!token) return false;
      const timeout = known === 'document' || known === '' ? EarlyPreview.readMs : EarlyPreview.longReadMs;
      const read = await GristAPI.lightRecords(Templates.TABLE_NAME, [number], timeout, { TemplateType: EarlyPreview.typesFor(known) });
      if (Templates.isComplete()) return !!Templates.byId(id);
      const record = read.records && read.records[0];
      const tpl = record ? Templates.templateFromRecord(record) : null;
      if (!tpl || OPENS_FROM_ROW.indexOf(tpl.typeModele) === -1 || CITES.test(tpl.contenu || '')) return false;
      if (!Templates.addPartialRow(tpl)) return !!Templates.byId(id);
      trace('ouverture : la ligne d’un autre document', { numero: number, type: tpl.typeModele });
      return true;
    })().catch(() => false);
    pendingRows.set(key, run);
    const forget = () => { if (pendingRows.get(key) === run) pendingRows.delete(key); };
    run.then(forget, forget);
    return run;
  }

  // À la fin du démarrage : la table entière se lit, en fond, et prend la place du cache partiel (js/main.js redessine alors la liste). Rien quand la table entière est déjà lue.
  function finish() {
    if ((plan !== 'partial' && plan !== 'pdf') || Templates.isComplete()) return;
    // Le rapport de fluidité compte cette lecture avec l'ouverture (js/perf-trace.js : « ouverture ») : c'est la fin du démarrage, pas une relecture d'après.
    const read = () => Templates.loadAll();
    (typeof PerfTrace !== 'undefined' && typeof PerfTrace.phase === 'function' ? PerfTrace.phase('ouverture', read) : read()).catch((e) => { console.warn('[EarlyOpen] la liste des documents n’a pas pu être lue', e); });
  }

  return { startupTemplates, finish, ensureRow, plan: () => plan, isReading: () => plan === 'pdf' };
})();
