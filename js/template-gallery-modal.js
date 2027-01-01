// Galerie « Créer à partir d'un modèle » (js/main.js : wireTemplateGalleryModal) : la grille des modèles du catalogue (js/template-gallery.js) avec
// sa recherche et ses étiquettes, l'aperçu d'un modèle, et les façons de partir de lui : « Utiliser ce modèle » (le texte seul), « Utiliser avec une
// nouvelle table de données » (les anciens modèles : une table de colonnes simples) et « Créer avec ses tables » (les modèles à pack, js/template-pack.js :
// les tables du modèle, vides, avec leurs calculs, leurs liens et la page du modèle).
// L'aperçu d'un modèle à captures montre le document rempli de lignes d'exemple, en images faites avec le vrai widget (dev-tests/gallery-captures.mjs) :
// aucune ligne n'est jamais écrite dans le document. Sans captures (ou si elles ne chargent pas), l'aperçu en lecture seule est une simple reconstruction
// DOM passive (le HTML lu dans un conteneur .tiptap), pas une seconde instance TipTap, donc sans risque pour le document en cours d'édition.
// Ce que la galerie demande à js/main.js lui est donné à wire : changer le modèle de l'éditeur, l'enregistrer, poser un message dans le coin d'état,
// poser la question « Enregistrer / Abandonner / Annuler » quand une modification attend.
// Une seconde porte, celle de GFS (consigne GFS 075, « Nouveau > Depuis un modèle ») : `openFromGfs(id)` ouvre à l'écran le modèle de ce catalogue que la personne a choisi dans la fenêtre de GFS
// (js/gfs-open.js, `ouverture.modele`), ÉCRIT dès l'ouverture sous le nom de la galerie (consigne GFS 120) ; les 22 entrées du catalogue de GFS (modeles/modeles.json) sont celles de cette galerie, aux mêmes identifiants.
const TemplateGalleryModal = (function () {
  let host = null; // ce que js/main.js met à la disposition de la galerie (cf. wire)
  let galleryModal = null;
  let grid = null;
  let tagsBar = null;
  let searchInput = null;
  let previewModal = null;
  let previewName = null;
  let previewTiptap = null;
  let previewSheet = null;
  let previewNote = null;
  let previewShows = null;
  let previewCaptures = null;
  let previewCaptureNote = null;
  let previewUseData = null;
  let previewUseEmpty = null;
  let previewUsePack = null;
  let manifest = [];
  let activeTag = '';
  let currentEntry = null;
  let currentHtml = '';
  let currentPack = null; // le pack validé du modèle ouvert (js/template-pack.js), null pour un modèle sans pack
  let previewToken = 0; // la dernière ouverture d'aperçu : une réponse qui arrive après un autre clic ou une fermeture ne repeint rien
  let useStartedAt = 0; // 0 : aucune création en cours

  const isRaster = path => /\.(png|jpe?g|webp)$/i.test(String(path || ''));

  // Le catalogue (templates-gallery/catalogue.json) est écrit en français : en français ses noms se montrent tels quels ; dans une autre langue, js/i18n.js les traduit
  // (gallery.name.<id du modèle>). Un mot-clé se montre toujours par son libellé de js/i18n.js (gallery.tag.<mot-clé sans accent>), qui prend une majuscule comme « Tous » ; sans libellé
  // (un modèle de ?dev), le nom et le mot-clé gardent leur texte du catalogue. Les modèles eux-mêmes restent en français. Ce que la personne voit (carte, recherche, aperçu, nom du
  // modèle créé) passe par ces deux fonctions ; `entry.name` et `entry.tags` restent ceux du catalogue.
  const entryName = entry => TemplateGallery.nameOf(entry);

  function tagLabel(tag) {
    const key = 'gallery.tag.' + String(tag).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    return I18n.has(key) ? I18n.t(key) : tag;
  }

  function renderGrid() {
    const matchesName = SearchSelect.nameMatcher(searchInput.value);
    const filtered = manifest.filter(entry => {
      const matchesTerm = matchesName(entryName(entry));
      const matchesTag = !activeTag || (entry.tags || []).includes(activeTag);
      return matchesTerm && matchesTag;
    });
    grid.innerHTML = '';
    if (!filtered.length) {
      const empty = document.createElement('div');
      empty.className = 'tpl-gallery-empty';
      empty.textContent = I18n.t('gallery.noMatch');
      grid.appendChild(empty);
      return;
    }
    filtered.forEach(entry => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'tpl-gallery-card';
      // Le nom et les mots-clés viennent d'un manifeste : du texte, jamais du HTML.
      const name = entryName(entry);
      const shot = document.createElement('img');
      shot.src = TemplateGallery.resolveUrl(entry.screenshot, entry);
      shot.alt = name;
      if (isRaster(entry.screenshot)) shot.classList.add('is-capture');
      const cardName = document.createElement('span');
      cardName.className = 'tpl-gallery-card-name';
      cardName.textContent = name;
      const cardTags = document.createElement('span');
      cardTags.className = 'tpl-gallery-card-tags';
      (entry.tags || []).forEach(t => { const tag = document.createElement('span'); tag.textContent = tagLabel(t); cardTags.appendChild(tag); });
      card.append(shot, cardName, cardTags);
      card.addEventListener('click', () => openPreview(entry));
      grid.appendChild(card);
    });
  }

  function renderTags() {
    const allTags = Array.from(new Set(manifest.flatMap(entry => entry.tags || [])));
    tagsBar.innerHTML = '';
    const allChip = document.createElement('button');
    allChip.type = 'button';
    allChip.className = 'tpl-gallery-tag' + (activeTag ? '' : ' is-active');
    allChip.textContent = I18n.t('gallery.allTag');
    allChip.addEventListener('click', () => { activeTag = ''; renderTags(); renderGrid(); });
    tagsBar.appendChild(allChip);
    allTags.forEach(tag => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'tpl-gallery-tag' + (activeTag === tag ? ' is-active' : '');
      chip.textContent = tagLabel(tag);
      chip.addEventListener('click', () => { activeTag = tag; renderTags(); renderGrid(); });
      tagsBar.appendChild(chip);
    });
  }

  async function openGallery() {
    galleryModal.style.display = 'flex';
    if (!manifest.length) {
      try { manifest = await TemplateGallery.loadManifest(); }
      catch (e) {
        console.error('[template-gallery-modal] échec du chargement du manifeste', e);
        host.setStatus(I18n.t('status.galleryLoadError'), true);
      }
    }
    renderTags();
    renderGrid();
  }

  // ---- L'aperçu ----

  // La page du modèle dans une phrase (« Page A6 portrait. »), vide pour l'A4 en portrait que personne ne remarque.
  function pageNote(pack) {
    const page = pack.template.page;
    if (page.format === 'A4' && page.orientation === 'portrait') return '';
    const orientation = I18n.t(page.orientation === 'landscape' ? 'sheetAssembly.orientation.landscape' : 'sheetAssembly.orientation.portrait').toLowerCase();
    return I18n.t('gallery.packPage', { format: PageLayout.formatLabel(page.format, page.orientation), orientation });
  }

  // La ligne sous le nom (les tables que « Créer avec ses tables » ajoutera, la page), les fonctions montrées et le bouton « Créer avec ses tables » :
  // tout ce qui dépend du pack et de la langue. Appelée à l'ouverture (vide) et quand le pack est lu.
  function renderPreviewMeta() {
    const entry = currentEntry;
    const pack = currentPack;
    const note = pack ? [I18n.t(pack.existing ? 'gallery.packExisting' : 'gallery.packTables', { tables: pack.tables.map(table => table.id).join(', ') }), pageNote(pack)].filter(Boolean).join(' ') : '';
    previewNote.textContent = note;
    previewNote.hidden = !note;
    previewShows.replaceChildren();
    const shows = entry && Array.isArray(entry.shows) ? entry.shows : [];
    if (shows.length) {
      const label = document.createElement('span');
      label.className = 'tpl-preview-shows-label';
      label.textContent = I18n.t('gallery.showsLabel');
      previewShows.appendChild(label);
      shows.forEach(key => {
        const chip = document.createElement('span');
        chip.className = 'tpl-preview-chip';
        chip.textContent = I18n.t('gallery.shows.' + key);
        previewShows.appendChild(chip);
      });
    }
    previewShows.hidden = !shows.length;
    previewUsePack.hidden = !pack;
    previewModal.classList.toggle('has-pack', !!pack);
    if (pack) previewUsePack.textContent = pack.existing ? I18n.t('gallery.useWithExisting') : I18n.t('gallery.useWithTables', { n: pack.tables.length });
    // Un modèle de présentation sans l'extension « diapositives », ou dont le pack exige une extension éteinte (`requires`) : ses deux boutons restent, grisés avec leur raison, et leur clic l'explique (useEmpty, useWithPack).
    const reason = unavailableReason(pack);
    [previewUseEmpty, previewUsePack].forEach(button => {
      button.setAttribute('aria-disabled', reason ? 'true' : 'false');
      if (reason) button.title = reason; else button.removeAttribute('title');
    });
  }

  function showLivePreview() {
    previewCaptures.hidden = true;
    previewCaptureNote.hidden = true;
    previewSheet.hidden = false;
    // Un aperçu s'affiche : une image d'un autre site (la vitrine de ?dev en a) y prend son cadre ; le modèle enregistré garde son HTML.
    Dom.setMarkup(previewTiptap, ExternalImages.block(HtmlSanitize.clean(currentHtml), { zoom: 1 })); // pas de feuille réduite dans cette fenêtre
  }

  // Les captures du document rempli, une image par page, à leur taille d'écran. Une image qui ne charge pas (fichier absent d'un déploiement) rend la
  // main à l'aperçu en lecture seule : la fenêtre ne montre jamais une image cassée.
  function showCaptures(entry, token) {
    previewCaptures.replaceChildren();
    entry.preview.forEach((shot, index) => {
      const img = document.createElement('img');
      img.alt = I18n.t('gallery.captureAlt', { name: entryName(entry), page: index + 1 });
      if (shot.w > 0 && shot.h > 0) { img.width = shot.w; img.height = shot.h; }
      img.addEventListener('error', () => { if (token === previewToken) showLivePreview(); }, { once: true });
      img.src = TemplateGallery.resolveUrl(shot.src, entry);
      previewCaptures.appendChild(img);
    });
    previewCaptures.hidden = false;
    previewCaptureNote.hidden = false;
    previewSheet.hidden = true;
  }

  async function openPreview(entry) {
    const token = ++previewToken;
    currentEntry = entry;
    currentHtml = '';
    currentPack = null;
    galleryModal.style.display = 'none';
    previewModal.style.display = 'flex';
    previewName.textContent = entryName(entry);
    previewTiptap.innerHTML = '';
    previewCaptures.replaceChildren();
    previewCaptures.hidden = true;
    previewCaptureNote.hidden = true;
    previewSheet.hidden = false;
    // Un modèle à pack remplace « avec une nouvelle table de données » : ses tables viennent de son pack, pas de son schema.py.
    previewUseData.hidden = !entry.schema || !!entry.pack;
    renderPreviewMeta();
    const [html, pack] = await Promise.allSettled([TemplateGallery.fetchHtml(entry), TemplateGallery.fetchPack(entry)]);
    if (token !== previewToken) return;
    if (pack.status === 'rejected') {
      console.error('[template-gallery-modal] échec du chargement du pack', pack.reason);
      host.setStatus(I18n.t('status.packLoadError'), true);
    } else currentPack = pack.value;
    if (html.status === 'rejected') {
      console.error('[template-gallery-modal] échec du chargement du modèle', html.reason);
      host.setStatus(I18n.t('status.templateLoadError'), true);
    } else {
      currentHtml = html.value;
      if (Array.isArray(entry.preview) && entry.preview.length) showCaptures(entry, token);
      else showLivePreview();
    }
    renderPreviewMeta();
  }

  function closeAll() {
    previewToken++;
    galleryModal.style.display = 'none';
    previewModal.style.display = 'none';
  }

  // ---- Les extensions que le modèle exige ----

  // La fonction que la fenêtre d'explication cite pour chaque extension qu'un pack peut exiger (Extensions.explain) ; une extension qui n'est pas ici explique par la fonction des présentations.
  const REQUIRED_FEATURE = { graphique: 'chart.make.function', diapositives: 'slides.function' };
  // Les extensions que le pack exige (`requires`, js/template-pack.js) et que Grist Factory Suite n'a pas allumées. Une extension que le widget ne connaît pas n'est jamais attendue.
  const missingExtensions = pack => ((pack && pack.requires) || []).filter(id => Extensions.isKnown(id) && !Extensions.isActive(id));
  // Pourquoi les deux boutons du modèle sont grisés, dans la langue de l'interface : l'extension de son type d'abord (une présentation demande « diapositives »), puis la première que son pack exige ; '' quand rien ne manque.
  function unavailableReason(pack) {
    if (!pack) return '';
    const byType = SlidesEntry.unavailableReason(pack.template.type);
    if (byType) return byType;
    const missing = missingExtensions(pack);
    return missing.length ? I18n.t('template.unavailable.extension', { name: Extensions.nameOf(missing[0]) }) : '';
  }
  // Avant tout effet : vrai quand le modèle peut s'installer. Sinon le clic a expliqué (ou demandé à GFS d'installer l'extension) et rien n'est créé : ni table, ni modèle.
  async function ensureExtensions(pack) {
    if (!(await SlidesEntry.ensureFor(pack && pack.template.type))) return false;
    const missing = missingExtensions(pack);
    if (!missing.length) return true;
    await Extensions.explain(missing[0], REQUIRED_FEATURE[missing[0]] || 'slides.function');
    return false;
  }

  // ---- Créer le modèle ----

  // Ce que le modèle enregistré reçoit en plus de son texte quand la galerie le tire d'un pack : la page (format, sens, marges), le type (document,
  // e-mail, grille), le nom du fichier PDF et les champs de l'e-mail. `bare` (« Utiliser ce modèle », sans les tables) garde la page et le type mais pas
  // les noms de fichier ni d'e-mail, qui parlent de variables d'une table que le document n'a peut-être pas.
  function packSettings(pack, bare) {
    if (!pack) return {};
    const email = pack.template.email;
    return {
      marginsMm: TemplatePack.marginsOf(pack),
      typeModele: pack.template.type,
      nomFichierPDF: bare ? '' : pack.template.pdfName,
      destinataires: bare ? '' : email.destinataires,
      cc: bare ? '' : email.cc,
      cci: bare ? '' : email.cci,
      objet: bare ? '' : email.objet,
    };
  }

  // Charger le modèle ne suffit pas : sans enregistrement explicite, il ne reste qu'un tampon d'édition, invisible dans #template-select. Passe par
  // l'enregistrement de la page (host.saveCreated : onSave, puis le modèle neuf entre dans l'historique d'Annuler / Rétablir) plutôt que d'appeler
  // Templates.save à part. `madeTables` : des tables viennent d'être créées avec lui (Annuler les laisse, et le dit dans sa question).
  async function saveEntryAsTemplate(html, settings, madeTables) {
    const headerFooter = await TemplateGallery.fetchHeaderFooter(currentEntry);
    const from = host.currentTemplateId(); // le modèle qu'on quitte : Annuler le rouvre
    host.clearTemplateSelection();
    host.loadTemplateIntoEditor(Object.assign({ id: null, contenu: html, headerFooter, nom: entryName(currentEntry), nomFichierPDF: '' }, settings || {}));
    await host.saveCreated(from, !!madeTables);
    closeAll();
  }

  async function useEmpty() {
    if (!currentEntry || !currentHtml) return;
    // Un modèle de présentation, ou dont le pack exige une extension (`requires`) : l'extension d'abord (sans elle, le clic l'explique et rien n'est créé).
    if (!(await ensureExtensions(currentPack))) return;
    // Le nouveau modèle remplace l'éditeur : même question que pour un changement de modèle (« Annuler » laisse la galerie ouverte, rien n'est
    // créé).
    if (host.hasEditsToConfirmBeforeLeaving() && !(await host.askBeforeLeaving())) return;
    await saveEntryAsTemplate(TemplateGallery.stripVariableBadges(currentHtml), packSettings(currentPack, true));
    if (host.currentTemplateId() == null) return; // Grist n'a pas écrit : le coin d'état dit « Non enregistré » et l'écriture se réessaie, pas de « enregistré » par-dessus
    host.setStatus(I18n.t('status.templateSavedAsNew', { name: host.savedTemplateName(entryName(currentEntry)) }));
  }

  async function useWithData() {
    if (!currentEntry || !currentHtml) return;
    // Avant tout effet (la table Grist n'est créée qu'après) : « Annuler » ne laisse rien derrière elle.
    if (host.hasEditsToConfirmBeforeLeaving() && !(await host.askBeforeLeaving())) return;
    let schema;
    try { schema = await TemplateGallery.fetchSchema(currentEntry); }
    catch (e) {
      console.error('[template-gallery-modal] échec du chargement du schéma', e);
      host.setStatus(I18n.t('status.schemaLoadError'), true);
      return;
    }
    if (!schema || !schema.columns.length) { host.setStatus(I18n.t('status.noColumnsDefined'), true); return; }
    const defaultName = schema.tableName || entryName(currentEntry).replace(/[^a-zA-Z0-9_]+/g, '_');
    const tableName = await Dialogs.prompt({ title: I18n.t('dialog.newTable.title'), label: I18n.t('prompt.newTableName'), value: defaultName, confirmLabel: I18n.t('common.create') });
    if (!tableName) return;
    // Les badges #Variable du HTML statique pointent vers schema.tableName : si Grist crée la table sous un autre nom (renommée à la saisie, ou
    // dédupliquée), ces références sont réalignées avant de charger le HTML, faute de quoi les variables pointeraient vers une table inexistante.
    let actualTableId = tableName;
    try {
      const result = await grist.docApi.applyUserActions([['AddTable', tableName, schema.columns]]);
      // Le vrai Grist rend { id, table_id, columns, views } ; le faux de dev-tests/ rendait { tableId } : les deux se lisent.
      const created = result && result.retValues && result.retValues[0];
      if (created && (created.table_id || created.tableId)) actualTableId = created.table_id || created.tableId;
    } catch (e) {
      console.error('[template-gallery-modal] échec de la création de la table', e);
      host.setStatus(I18n.t('status.tableCreationError', { table: tableName }), true);
      return;
    }
    await saveEntryAsTemplate(TemplateGallery.rebindVariableTable(currentHtml, schema.tableName, actualTableId), null, true);
    if (host.currentTemplateId() == null) return; // la table est créée mais le document n'est pas écrit : le coin d'état le dit (voir plus haut)
    host.setStatus(I18n.t('status.tableCreatedSummary', { table: actualTableId, count: schema.columns.length, name: host.savedTemplateName(entryName(currentEntry)) }));
  }

  // Le rôle d'une table du catalogue dans la langue de l'interface (gallery.tableRole.<table>, js/i18n-texts-templates.js : de six à dix mots, sans phrase) ; sans entrée (une table d'un modèle de ?dev), vide : la liste montre
  // alors le nom seul, rien n'est inventé. dev-tests/verify-gallery-captures.mjs veut une entrée pour chaque table que les modèles du catalogue créent.
  const roleOfTable = id => (I18n.has('gallery.tableRole.' + id) ? I18n.t('gallery.tableRole.' + id) : '');

  // La question avant de créer (consigne 138 de GFS, décision du porteur du 23/12 : une liste à puces pour les fenêtres qui proposent de créer des tables) : UNE phrase (le modèle, le nombre de tables vides), les tables à créer en LISTE - le nom exact de
  // chacune, puis son rôle -, et sous « Détails » ce que le modèle apporte en plus : les colonnes de chaque table (dont celles de calcul), les tables qui y sont déjà et restent telles quelles, les règles de liaison ajoutées.
  function confirmRequest(pack, plan, entry = currentEntry) {
    const lines = [];
    plan.create.forEach(id => {
      const table = pack.tables.find(t => t.id === id);
      const calc = table.columns.filter(column => column.formula).length;
      lines.push(I18n.t(calc ? 'dialog.pack.tableLineCalc' : 'dialog.pack.tableLine', { table: id, columns: table.columns.length, calc }));
    });
    const notes = [];
    if (plan.reuse.length) notes.push(I18n.t('dialog.pack.reused', { tables: plan.reuse.join(', ') }));
    if (pack.links.length) notes.push(I18n.t('dialog.pack.links'));
    if (notes.length) lines.push('', ...notes);
    return {
      message: I18n.t('dialog.pack.intro', { name: entryName(entry), n: plan.create.length }),
      tables: plan.create.map(id => ({ name: id, role: roleOfTable(id) })),
      details: lines.join('\n'),
    };
  }

  // Le refus : une ligne par table qui gêne (colonnes manquantes, type différent, nom pris sans respecter la casse), puis quoi faire.
  function conflictMessage(conflicts, entry = currentEntry) {
    const lines = [I18n.t('dialog.pack.conflictIntro', { name: entryName(entry) }), ''];
    conflicts.forEach(conflict => {
      const table = conflict.table;
      const named = conflict.problems.find(problem => problem.kind === 'name');
      if (named) { lines.push(I18n.t('dialog.pack.conflictName', { table, found: named.found })); return; }
      const missing = conflict.problems.filter(problem => problem.kind === 'missing').map(problem => problem.column);
      if (missing.length) lines.push(I18n.t('dialog.pack.conflictMissing', { table, columns: missing.join(', ') }));
      conflict.problems.filter(problem => problem.kind === 'type').forEach(problem => lines.push(I18n.t('dialog.pack.conflictType', { table, column: problem.column, found: problem.found, wanted: problem.wanted })));
    });
    lines.push('', I18n.t('dialog.pack.conflictAdvice'));
    return lines.join('\n');
  }

  // Une seule touche : « Fermer » (Dialogs.choose sans choix ne garde que le bouton d'annulation).
  function showConflicts(conflicts, entry = currentEntry) {
    return Dialogs.choose({ title: I18n.t('dialog.pack.conflictTitle'), message: conflictMessage(conflicts, entry), choices: [], cancelLabel: I18n.t('common.close') });
  }

  // Un modèle qui vient sans ses tables (`pack.existing`, `tables: false` au catalogue : les agendas de Calendrier+) ne les crée jamais : les tables qui manquent au document, et qui les crée (l'app dont le modèle vient). « Jamais d'impasse » (consigne GFS 129) : la fenêtre porte
  // le bouton « Ouvrir Calendrier+ » (GfsGestures.openApp : cette app s'enregistre, puis Calendrier+ s'ouvre dans ce document ; le choix de la personne qui annule, ou une app non installée, laisse la galerie en place avec sa phrase au coin d'état). Hors de GFS le bouton est grisé et le message dit pourquoi.
  const ABSENT_APP = 'calendrier';   // l'identifiant de l'app qui crée les tables des agendas, chez GFS
  async function showAbsent(tables, entry = currentEntry) {
    const alone = !GfsGestures.canReach();
    const lines = [I18n.t('dialog.pack.absentIntro', { name: entryName(entry), tables: tables.join(', ') }), '', I18n.t('dialog.pack.absentAdvice')];
    if (alone) lines.push('', I18n.t('gfs.gesture.alone'));
    const choices = [{ value: 'open', label: I18n.t('dialog.pack.openApp', { app: I18n.t('gfs.app.' + ABSENT_APP) }), primary: true, unavailable: alone ? I18n.t('gfs.gesture.alone') : '' }];
    const chosen = await Dialogs.choose({ title: I18n.t('dialog.pack.absentTitle'), message: lines.join('\n'), choices, cancelLabel: I18n.t('common.close') });
    if (chosen !== 'open') return;
    const outcome = await GfsGestures.openApp(ABSENT_APP);
    if (outcome.text) host.setStatus(outcome.text, true);
  }

  async function useWithPack() {
    if (!currentEntry || !currentHtml || !currentPack) return;
    const pack = currentPack;
    if (!(await ensureExtensions(pack))) return;
    // Avant tout effet : « Annuler » ne laisse rien derrière elle (ni table ni modèle).
    if (host.hasEditsToConfirmBeforeLeaving() && !(await host.askBeforeLeaving())) return;
    let plan;
    try { plan = TemplatePack.plan(pack, await TemplatePack.readDocumentSchema()); }
    catch (e) {
      console.error('[template-gallery-modal] échec de la lecture des tables du document', e);
      host.setStatus(I18n.t('status.packReadError'), true);
      return;
    }
    if (pack.existing && plan.create.length) { await showAbsent(plan.create); return; }
    if (plan.conflicts.length) { await showConflicts(plan.conflicts); return; }
    if (plan.create.length && !(await Dialogs.confirm(Object.assign({ title: I18n.t('dialog.pack.title'), confirmLabel: I18n.t('common.create') }, confirmRequest(pack, plan))))) return;
    let result;
    try { result = await TemplatePack.apply(pack); }
    catch (e) {
      // Un conflit apparu entre la question et la création (une autre fenêtre a créé une table) se dit comme le premier ; les autres échecs, au coin d'état.
      if (TemplatePack.isPackError(e) && e.packCode === 'conflict') { await showConflicts(e.details.conflicts); return; }
      console.error('[template-gallery-modal] échec de la création des tables du modèle', e);
      host.setStatus(I18n.t(TemplatePack.isPackError(e) && e.packCode === 'renamed' ? 'status.packRenamed' : 'status.packError'), true);
      return;
    }
    await saveEntryAsTemplate(currentHtml, packSettings(pack, false), result.created.length > 0);
    if (host.currentTemplateId() == null) return; // les tables sont prêtes mais le document n'est pas écrit : le coin d'état le dit (voir plus haut)
    const name = host.savedTemplateName(entryName(currentEntry));
    const parts = [result.created.length
      ? I18n.t('status.packCreated', { name, n: result.created.length, tables: result.created.join(', ') })
      : I18n.t('status.packReused', { name, n: result.reused.length, tables: result.reused.join(', ') })];
    if (result.linksKept.length) parts.push(I18n.t('status.packLinksKept', { n: result.linksKept.length, tables: result.linksKept.join(', ') }));
    host.setStatus(parts.join(' '));
  }

  // ---- « Nouveau > Depuis un modèle » de GFS (consigne GFS 075) ----

  // Le modèle du catalogue que GFS désigne par son identifiant s'ouvre à l'écran comme un « Nouveau » vierge qui aurait déjà son texte : le texte du modèle, son type, sa page, son en-tête et son pied, le nom de la
  // galerie dans le champ du nom, et sa ligne ÉCRITE dans la table des modèles dès l'ouverture (consigne GFS 120 : plus aucun texte qui n'existe que dans la page ; jusqu'au 03/12 il restait non enregistré jusqu'au premier
  // « Enregistrer »). Un modèle à pack (js/template-pack.js) vient avec ses tables :
  // la demande d'accord habituelle de « Créer avec ses tables » les liste d'abord, et rien n'est créé sans elle. Tout se contrôle AVANT le premier effet - l'identifiant, le type, la lecture du modèle et de son pack, l'extension qu'il
  // exige (une présentation demande « diapositives », un graphique « graphique » : sans elle, la fenêtre d'explication s'ouvre comme au clic de la galerie), la question « Enregistrer / Abandonner / Annuler » quand des modifications
  // attendent, les conflits de tables, l'accord - et rend faux, sans rien avoir changé, au premier refus : jamais un modèle vierge à la place. true : le modèle est à l'écran (ses tables créées avec l'accord, ou celles du document
  // qui lui conviennent) ; false : il ne l'est pas. Un document en lecture seule ne peut rien enregistrer : faux d'emblée, comme « Nouveau ».
  async function openFromGfs(id) {
    if (!host || host.isReadOnly()) return false;
    let entry;
    try { entry = (await TemplateGallery.loadManifest()).find(candidate => candidate.id === id); }
    catch (e) {
      console.error('[template-gallery-modal] échec du chargement du manifeste', e);
      host.setStatus(I18n.t('status.galleryLoadError'), true);
      return false;
    }
    if (!entry) { host.setStatus(I18n.t('status.gfsModelUnknown'), true); return false; }
    const [html, pack, headerFooter] = await Promise.allSettled([TemplateGallery.fetchHtml(entry), TemplateGallery.fetchPack(entry), TemplateGallery.fetchHeaderFooter(entry)]);
    if (pack.status === 'rejected') {
      console.error('[template-gallery-modal] échec du chargement du pack', pack.reason);
      host.setStatus(I18n.t('status.packLoadError'), true);
      return false;
    }
    if (html.status === 'rejected' || headerFooter.status === 'rejected' || !html.value) {
      console.error('[template-gallery-modal] échec du chargement du modèle', html.status === 'rejected' ? html.reason : headerFooter.status === 'rejected' ? headerFooter.reason : 'modèle vide');
      host.setStatus(I18n.t('status.templateLoadError'), true);
      return false;
    }
    const found = pack.value;
    // La garde « type inconnu » : un modèle d'un type que cette version ne sait pas ouvrir (un type d'un catalogue plus récent) n'est pas ouvert, il n'est pas non plus remplacé par un autre.
    if (!Templates.isOpenableType(found ? found.template.type : 'document')) { host.setStatus(I18n.t('status.gfsModelUnknown'), true); return false; }
    if (!(await ensureExtensions(found))) return false;
    // Avant tout effet : « Annuler » ne laisse rien derrière elle (ni table ni modèle).
    if (host.hasEditsToConfirmBeforeLeaving() && !(await host.askBeforeLeaving())) return false;
    let madeTables = false;
    if (found) {
      let plan;
      try { plan = TemplatePack.plan(found, await TemplatePack.readDocumentSchema()); }
      catch (e) {
        console.error('[template-gallery-modal] échec de la lecture des tables du document', e);
        host.setStatus(I18n.t('status.packReadError'), true);
        return false;
      }
      if (found.existing && plan.create.length) { await showAbsent(plan.create, entry); return false; }
      if (plan.conflicts.length) { await showConflicts(plan.conflicts, entry); return false; }
      if (plan.create.length && !(await Dialogs.confirm(Object.assign({ title: I18n.t('dialog.pack.title'), confirmLabel: I18n.t('common.create') }, confirmRequest(found, plan, entry))))) return false;
      madeTables = plan.create.length > 0;
      try { await TemplatePack.apply(found); }
      catch (e) {
        // Un conflit apparu entre la question et la création (une autre fenêtre a créé une table) se dit comme le premier ; les autres échecs, au coin d'état.
        if (TemplatePack.isPackError(e) && e.packCode === 'conflict') { await showConflicts(e.details.conflicts, entry); return false; }
        console.error('[template-gallery-modal] échec de la création des tables du modèle', e);
        host.setStatus(I18n.t(TemplatePack.isPackError(e) && e.packCode === 'renamed' ? 'status.packRenamed' : 'status.packError'), true);
        return false;
      }
    }
    // La galerie ouverte dans l'app (ou son aperçu) ne reste pas devant le modèle qui vient d'arriver ; un aperçu en cours de lecture ne repeint plus rien.
    closeAll();
    // Un modèle sans pack n'a pas de tables : « Utiliser ce modèle », les badges en moins ; avec son pack, il garde ses variables.
    const from = host.currentTemplateId(); // le modèle qu'on quitte : Annuler le rouvre
    host.clearTemplateSelection();
    host.loadTemplateIntoEditor(Object.assign({ id: null, contenu: found ? html.value : TemplateGallery.stripVariableBadges(html.value), headerFooter: headerFooter.value, nom: entryName(entry), nomFichierPDF: '' }, packSettings(found, !found)));
    // Le modèle de départ est un document NEUF qui arrive avec son texte : sa ligne s'écrit à l'ouverture, sous le nom de la galerie (consigne 120 de GFS, « plus aucun texte qui n'existe que dans la page »), comme « Utiliser ce
    // modèle » de la galerie de l'app. Une écriture que Grist refuse se dit dans le coin d'état (« Non enregistré ») et se réessaie 1 s, 3 s, 8 s après (js/main-autosave.js) ; le modèle est à l'écran dans tous les cas.
    // GFS attend la réponse à son appel `ouvrir` avant de voir écrire le fichier neuf (il ne retient comme « le fichier ouvert » que la première ligne écrite après elle) : le modèle est à l'écran, la réponse part (`documentShown`), puis la ligne s'écrit.
    if (host.documentShown) await host.documentShown();
    await host.saveCreated(from, madeTables);
    return true;
  }

  // `options` (gardé dans `host`) : { clearTemplateSelection, loadTemplateIntoEditor, saveCreated, currentTemplateId, setStatus,
  // hasEditsToConfirmBeforeLeaving, askBeforeLeaving, savedTemplateName, isReadOnly, saveWatchdogMs, documentShown? }.
  function wire(options) {
    const openLink = document.getElementById('v2-btn-new-from-template');
    const galleryClose = document.getElementById('tpl-gallery-close');
    const previewBack = document.getElementById('tpl-preview-back');
    const previewCloseBtn = document.getElementById('tpl-preview-close');
    galleryModal = document.getElementById('template-gallery-modal');
    grid = document.getElementById('tpl-gallery-grid');
    tagsBar = document.getElementById('tpl-gallery-tags');
    searchInput = document.getElementById('tpl-gallery-search');
    previewModal = document.getElementById('template-preview-modal');
    previewName = document.getElementById('tpl-preview-name');
    previewTiptap = document.getElementById('tpl-preview-tiptap');
    previewSheet = document.getElementById('tpl-preview-sheet');
    previewNote = document.getElementById('tpl-preview-note');
    previewShows = document.getElementById('tpl-preview-shows');
    previewCaptures = document.getElementById('tpl-preview-captures');
    previewCaptureNote = document.getElementById('tpl-preview-capture-note');
    previewUseData = document.getElementById('tpl-preview-use-data');
    previewUseEmpty = document.getElementById('tpl-preview-use-empty');
    previewUsePack = document.getElementById('tpl-preview-use-pack');
    if (!openLink || !galleryModal || !grid || !previewModal) return;
    host = options;

    openLink.addEventListener('click', openGallery);
    if (galleryClose) galleryClose.addEventListener('click', closeAll);
    if (previewCloseBtn) previewCloseBtn.addEventListener('click', closeAll);
    if (previewBack) previewBack.addEventListener('click', () => { previewToken++; previewModal.style.display = 'none'; galleryModal.style.display = 'flex'; });
    if (searchInput) searchInput.addEventListener('input', renderGrid);
    // Un seul « Utiliser… » à la fois : avec Grist lent, rien ne bouge à l'écran et la personne clique une deuxième fois, ce qui créerait un second
    // modèle (« Facture » puis « Facture (2) ») ou, sur « Utiliser avec une nouvelle table de données », rouvrirait la fenêtre du nom avant la fin de
    // la première création. Le clic en trop est ignoré tant que la première création n'est pas finie ; une création qui ne revient jamais ne bloque
    // pas les boutons au-delà de saveWatchdogMs.
    const once = (action) => async function () {
      if (useStartedAt && Date.now() - useStartedAt < host.saveWatchdogMs) return;
      const startedAt = useStartedAt = Date.now();
      try { await action(); } finally { if (useStartedAt === startedAt) useStartedAt = 0; }
    };
    previewUseEmpty.addEventListener('click', once(useEmpty));
    previewUseData.addEventListener('click', once(useWithData));
    if (previewUsePack) previewUsePack.addEventListener('click', once(useWithPack));
    // GFS allume ou éteint l'extension « diapositives » pendant l'aperçu : les boutons d'un modèle de présentation suivent.
    SlidesEntry.onChange(() => { if (currentEntry) renderPreviewMeta(); });
  }

  return { wire, openFromGfs, confirmRequest };
})();
