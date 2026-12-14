// Édition de l'en-tête et du pied de page, et aperçu de la pagination. Un seul éditeur TipTap : le contenu affiché est échangé par setContent() entre
// le document principal et le fragment en cours d'édition (enterHeaderFooterMode, exitHeaderFooterMode).
const HeaderFooterPreview = (function () {
  let editor = null;
  function setEditor(ed) { editor = ed; paginatedDoc = null; paginatedBlocks = []; watchPaginationGeometry(); hookEscape(); }

  const ZONES = ['header', 'footer'];
  const VARIANTS = ['default', 'first'];
  function editorContainer() { return document.getElementById('editor-container'); }
  function isA4Preview() {
    const container = editorContainer();
    return !!container && container.classList.contains('a4-preview');
  }
  // Éditeur visible (pas masqué par la Lecture) : sans mise en page, tous les rectangles valent 0 et rien ne se mesure.
  function tiptapShowsLayout(tiptapEl) { return !!tiptapEl && tiptapEl.getClientRects().length > 0; }

  // Posé par js/main.js (comme MainToolbar.setEmailMode) pour un modèle email : un mailto: est du texte brut, sans pages, donc sans en-tête ni pied.
  // Les zones de marge restent visibles, inertes et grisées (classe v2-hf-locked) au lieu de disparaître ; enterHeaderFooterMode refuse d'ouvrir.
  let inEmailMode = false;
  function setEmailMode(active) { inEmailMode = !!active; }

  // `null` en édition normale ; sinon la zone et la variante affichées.
  let hfMode = null; // { zone: 'header'|'footer', variant: 'default'|'first' }
  // La séance d'écriture en cours (de la première zone ouverte à « Terminer ») : le début d'un geste de js/history-markers.js ; null hors d'une séance.
  let hfSession = null;
  function getHfMode() { return hfMode; }
  let mainDocSnapshot = null;
  // Le HTML du document pendant qu'un en-tête ou un pied s'écrit à sa place dans l'éditeur ; null sinon (l'éditeur montre alors le document lui-même).
  function mainDocumentHtml() { return hfMode ? mainDocSnapshot : null; }
  function emptyHeaderFooterData() {
    return { enabled: false, differentFirstPage: false, header: { default: '', first: '' }, footer: { default: '', first: '' } };
  }
  let headerFooterDraft = emptyHeaderFooterData();

  // La zone d'un en-tête ou d'un pied de page a la taille de la bande que la page lui réserve (PageLayout.HEADER_FOOTER_ZONE_PX de contenu), un standard de la page :
  // la Lecture, l'impression, le PDF et le Word coupent tous ce qui la dépasse, sans que le texte de la page bouge. L'éditeur ne refuse donc plus rien, ni une image de
  // toute taille ni une ligne de plus : la zone ouverte grandit (le corps n'est pas à l'écran pendant l'édition, rien d'autre ne bouge), un trait montre la limite et une
  // note dit ce qui la dépasse (refreshZoneOverflow, shrinkZoneImage).

  // Met dans l'éditeur le fragment d'une zone, ou le document principal. Jamais par `setContent` : avec le suivi allumé, le pont le prend pour une frappe
  // et empile le texte d'avant (barré) et celui d'après (souligné) dans des <del> et <ins> géants, qui se retrouvent ensuite dans le brouillon de la zone et
  // dans le document ; et l'échange s'ajoute à l'historique, si bien qu'un Annuler après « Terminer » remettait le texte de l'en-tête dans le corps.
  // `loadTrackedDocument` (js/track-changes.js) remplace tout sans suivi ni historique, comme le chargement d'un modèle.
  function loadStory(html) { editor.commands.loadTrackedDocument(html || ''); }

  // L'éditeur n'a qu'un historique d'Annuler, celui du texte qu'il contient. En changeant de texte (le corps, l'en-tête, le pied) on met de côté celui qu'on quitte et on rend
  // celui du texte qu'on retrouve, à condition qu'il défasse toujours le même document : sans cela ses pas ne s'y appliqueraient pas, on repart d'un historique vide.
  const storyHistory = new Map(); // « main » ou « zone:variante » -> { history, doc } ; « feuille:n » pour les feuilles d'une grille à onglets (js/grid-sheets.js, Editor.swapSheet)
  const storyKey = mode => (mode ? mode.zone + ':' + mode.variant : 'main');
  const historyPlugin = () => (editor && editor.state.plugins.find(plugin => plugin.key === 'history$')) || null;
  function stashHistory(key) {
    const plugin = historyPlugin();
    if (plugin) storyHistory.set(key, { history: plugin.getState(editor.state), doc: editor.state.doc });
  }
  function restoreHistory(key) {
    const plugin = historyPlugin();
    if (!plugin) return;
    const kept = storyHistory.get(key);
    const history = kept && kept.doc.eq(editor.state.doc) ? kept.history : plugin.spec.state.init();
    // La même transaction que prosemirror-history envoie à la fin d'un Annuler : elle remplace l'état du plugin, sans toucher au document.
    editor.view.dispatch(editor.state.tr.setMeta(plugin, { redo: false, historyState: history }).setMeta('addToHistory', false).setMeta('preventUpdate', true));
  }

  // Le clic sur une zone d'en-tête ou de pied : elle s'ouvre ; pendant l'écriture en direct elle reste fermée et le clic dit pourquoi (js/live-entry.js).
  // `at` ({ page, total }) : la page dont la marge a été cliquée, que la pastille de numéro de page prend pour exemple pendant l'écriture (pageHint).
  function openZone(zone, variant, at) {
    if (LiveEntry.isLive()) { LiveEntry.explainLocked('headerFooter'); return; }
    enterHeaderFooterMode(zone, variant, at);
  }
  // Charge le fragment voulu dans l'éditeur, après avoir gardé ce qu'on quitte : le brouillon de la zone ouverte, ou le document principal à la
  // première entrée.
  function enterHeaderFooterMode(zone, variant, at) {
    if (!editor || inEmailMode) return;
    // Écriture en direct : le texte de l'en-tête et du pied n'est pas partagé, et échanger le texte de l'éditeur romprait son lien avec le salon (js/live-entry.js). Le clic sur une zone l'explique
    // (openZone) ; ici, refus sans bruit - la Recherche, qui ouvre les zones à son tour, n'en est pas interrompue.
    if (LiveEntry.isLive()) return;
    // Une page trop basse pour la bande d'un en-tête ou d'un pied (un format libre de la taille d'une étiquette : PageLayout.fitsHeaderFooter) n'en
    // reçoit plus de nouveau, mais une zone qui a déjà un contenu s'ouvre, pour qu'on puisse le retirer. Depuis l'édition d'une zone, passer à
    // l'autre reste permis.
    if (!hfMode && !PageLayout.fitsHeaderFooter() && !hasZoneContent(headerFooterDraft[zone][variant])) return;
    // Entrer dans une zone depuis le document ouvre une séance d'écriture : son état d'avant est pris ici, son repère se pose à la sortie (exitHeaderFooterMode).
    if (!hfMode) {
      if (typeof HeadingFold !== 'undefined') HeadingFold.leaveBody();   // le texte de la zone prend la place du corps : ses titres repliés attendent (js/heading-fold.js)
      hfSession = HistoryMarkers.begin('headerFooter');
      // Le nombre de pages et la page cliquée se lisent ici : la pagination s'éteint avec l'échange du contenu.
      pageHint = { page: at && at.page > 0 ? at.page : null, total: at && at.total > 0 ? at.total : (lastPageLayout ? lastBreaks.length + 1 : 0) };
    }
    stashHistory(storyKey(hfMode));
    if (hfMode) headerFooterDraft[hfMode.zone][hfMode.variant] = editor.getHTML();
    else mainDocSnapshot = editor.getHTML();
    headerFooterDraft.enabled = true;
    hfMode = { zone, variant };
    loadStory(headerFooterDraft[zone][variant]);
    restoreHistory(storyKey(hfMode));
    syncHfMode();
  }
  // L'éditeur vient d'échanger son contenu : la classe d'édition, la barre d'outils, la pastille et la pagination suivent `hfMode`.
  function syncHfMode() {
    const container = editorContainer();
    if (container) container.classList.toggle('hf-editing', !!hfMode);
    MainToolbar.syncToolbarState();
    renderHfPill();
    renderPaginationOverlay();
    refreshZoneOverflow();
  }

  // Même règle que les exports : ce qu'ils ignorent, l'écran l'ignore aussi.
  const hasZoneContent = PageLayout.hasZoneContent;
  // Un en-tête ou un pied sans contenu n'existe pas : cliquer dans la marge puis « Terminer » sans rien écrire ne doit rien laisser « activé ». Un
  // fragment vide (le « <p></p> » que l'éditeur rend d'un fragment sans texte) devient une chaîne vide, sinon la Lecture ouvre une bande blanche de
  // 26 px. Sans contenu dans les variantes utilisées, ni en-tête, ni pied, ni première page différente ne reste activé. Un fragment qui a du contenu
  // n'est jamais touché, y compris une variante « première page » inutilisée (case décochée).
  function dropEmptyZones(data) {
    ZONES.forEach(zone => VARIANTS.forEach(variant => { if (!hasZoneContent(data[zone][variant])) data[zone][variant] = ''; }));
    const used = data.differentFirstPage ? VARIANTS : ['default'];
    if (!ZONES.some(zone => used.some(variant => data[zone][variant]))) { data.enabled = false; data.differentFirstPage = false; }
  }

  function exitHeaderFooterMode() {
    if (!hfMode || !editor) return;
    stashHistory(storyKey(hfMode));
    headerFooterDraft[hfMode.zone][hfMode.variant] = editor.getHTML();
    dropEmptyZones(headerFooterDraft);
    hfMode = null;
    pageHint = null;
    loadStory(mainDocSnapshot);
    restoreHistory('main');
    mainDocSnapshot = null;
    syncHfMode();
    if (typeof HeadingFold !== 'undefined') HeadingFold.backToBody();
    // L'historique du document est de nouveau celui de l'éditeur : la séance y laisse UN repère, s'il en reste quelque chose (le texte des zones, les cases de la pastille, un geste de la page). Ctrl + Z la
    // défait d'un bloc, Ctrl + Y la rend ; pendant la séance, Ctrl + Z défaisait la frappe de la zone (son historique), comme avant.
    const session = hfSession;
    hfSession = null;
    if (session) session.commit({ alone: true });
  }

  // Appelé par main.js avant Enregistrer, Exporter et la Lecture : sinon editor.getHTML() rendrait le fragment chargé, pas le document.
  function exitHeaderFooterModeIfActive() {
    if (hfMode) exitHeaderFooterMode();
  }
  // « Échap » quitte l'édition de l'en-tête et du pied comme « Terminer » (consigne 034 de GFS, demande du porteur). La touche arrive de deux endroits. Dans le texte, ProseMirror annule d'office
  // tout Échap (`defaultPrevented` est vrai à la sortie de l'éditeur, qu'un autre l'ait pris ou non) : le mode est donc une touche de l'éditeur (createEscapeExtension), essayée après les
  // autres, listes ouvertes et cadre libre compris, et après la tabulation, qui arme sa sortie : « Échap puis Tab » sort toujours de l'éditeur. Ailleurs (la case de la pastille, un bouton
  // de la barre), l'écouteur de `window` passe après ceux de `document` et des champs : un menu, une fenêtre (js/modal-base.js) ou un outil qui prend Échap l'a déjà dit par preventDefault,
  // et fermer un menu ne fait pas aussi quitter le mode. Dans les deux cas : pas pendant une composition de texte (Échap n'y annule que la composition), ni avec Maj, Ctrl, Alt ou Méta
  // (touches du système et de l'éditeur), ni tant que le pinceau (js/format-painter.js) est armé : il range son outil à Échap sans le dire, et son écouteur de `document` passe après celui du texte.
  const isPlainEscape = event => event.key === 'Escape' && !event.isComposing && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey;
  function leaveWithEscape() {
    if (!hfMode || FormatPainter.isArmed()) return false;
    exitHeaderFooterMode();
    return true;
  }
  function createEscapeExtension(Extension, { Plugin, PluginKey }) {
    return Extension.create({
      name: 'headerFooterEscape',
      priority: 1,
      addProseMirrorPlugins() {
        return [new Plugin({
          key: new PluginKey('headerFooterEscape'),
          props: { handleKeyDown: (_view, event) => isPlainEscape(event) && leaveWithEscape() },
        })];
      },
    });
  }
  let paintArmedAtEscape = false;
  function noteEscapeBeforeTools(event) {
    paintArmedAtEscape = !!hfMode && event.key === 'Escape' && FormatPainter.isArmed();
  }
  function onEscapeKey(event) {
    if (paintArmedAtEscape || event.defaultPrevented || !isPlainEscape(event)) return;
    if (leaveWithEscape()) event.preventDefault();
  }
  let escapeHooked = false;
  function hookEscape() {
    if (escapeHooked) return;
    escapeHooked = true;
    window.addEventListener('keydown', noteEscapeBeforeTools, true);
    window.addEventListener('keydown', onEscapeKey);
  }
  // Note de bas de page masquée en zone en-tête/pied : répétée sur chaque page, aucune page physique à laquelle l'ancrer (le pipeline PDF ne les
  // résout que depuis le corps principal).
  function isEditingHeaderFooter() { return !!hfMode; }

  // Les textes du modèle, dans l'ordre de la page : l'en-tête, le corps, le pied (et, quand « première page différente » est cochée, leurs variantes de première page), sans les
  // zones vides. Rechercher / Remplacer (js/find-replace.js) les parcourt tous. `live` : celui que l'éditeur contient (il se lit dans l'éditeur) ; `html` : celui des autres.
  // Un modèle email n'a ni en-tête ni pied.
  function listStories() {
    if (!editor) return [];
    // Écriture en direct : l'en-tête et le pied ne s'ouvrent pas (enterHeaderFooterMode), la Recherche n'en cherche donc pas le texte.
    if (LiveEntry.isLive()) return [{ id: 'main', zone: null, variant: null, live: true, html: null }];
    const stories = [];
    const add = zone => VARIANTS.forEach(variant => {
      const live = !!hfMode && hfMode.zone === zone && hfMode.variant === variant;
      const html = live ? null : headerFooterDraft[zone][variant];
      const shown = variant === 'default' || headerFooterDraft.differentFirstPage;
      if (live || (!inEmailMode && shown && hasZoneContent(html))) stories.push({ id: zone + ':' + variant, zone, variant, live, html });
    });
    add('header');
    stories.push({ id: 'main', zone: null, variant: null, live: !hfMode, html: hfMode ? mainDocSnapshot : null });
    add('footer');
    return stories;
  }
  // Ceux qui lisent cette liste sont prévenus quand elle change sans que l'éditeur ne bouge : « Première page différente » cochée ou décochée, un autre modèle chargé.
  const storiesListeners = [];
  function onStoriesChange(listener) { storiesListeners.push(listener); }
  const storiesChanged = () => storiesListeners.forEach(listener => listener());
  // L'éditeur passe à ce texte (« main », « header:default », « footer:first »…), comme après un clic sur la marge ou sur « Terminer ». Vrai quand il le contient ensuite (faux si
  // l'entrée est refusée : modèle email, page trop basse pour une zone vide).
  function openStory(id) {
    if (id === 'main') { exitHeaderFooterModeIfActive(); return !hfMode; }
    const [zone, variant] = id.split(':');
    if (!hfMode || hfMode.zone !== zone || hfMode.variant !== variant) enterHeaderFooterMode(zone, variant);
    return !!hfMode && hfMode.zone === zone && hfMode.variant === variant;
  }

  // Le brouillon en cours, zone et variante affichées comprises, sans sortir du mode (les appelants réels appellent exitHeaderFooterModeIfActive
  // juste avant, mais un appel en plein mode reste cohérent).
  function getHeaderFooterData() {
    if (hfMode && editor) headerFooterDraft[hfMode.zone][hfMode.variant] = editor.getHTML();
    return headerFooterDraft;
  }

  // Une copie du brouillon, pour le repère d'une séance (js/history-markers.js, domaine « headerFooter »).
  function snapshot() {
    return JSON.parse(JSON.stringify(getHeaderFooterData()));
  }

  // Rend au brouillon l'état `next` de ce qu'une séance a changé : seulement ce qui diffère entre `next` et `prev` (une zone que la séance n'a pas touchée, changée depuis par une autre séance, reste telle quelle).
  // Rien pendant une séance : la zone ouverte est le texte de l'éditeur, qu'un retour du corps du document n'a pas à écraser. Rend vrai si quelque chose a changé.
  function restore(next, prev) {
    if (hfMode || !next || !prev) return false;
    let changed = false;
    const set = (target, key, value) => {
      if (target[key] === value) return;
      target[key] = value;
      changed = true;
    };
    ['enabled', 'differentFirstPage'].forEach(key => { if (next[key] !== prev[key]) set(headerFooterDraft, key, next[key]); });
    ZONES.forEach(zone => VARIANTS.forEach(variant => {
      if (next[zone][variant] !== prev[zone][variant]) set(headerFooterDraft[zone], variant, next[zone][variant]);
    }));
    if (changed) { renderPaginationOverlay(); storiesChanged(); }
    return changed;
  }

  // Appelé au chargement d'un modèle, hfMode déjà garanti inactif (main.js appelle exitHeaderFooterModeIfActive juste avant).
  function setHeaderFooterData(data) {
    storyHistory.clear();
    const empty = emptyHeaderFooterData();
    headerFooterDraft = data && typeof data === 'object'
      ? Object.assign(empty, data, {
          header: Object.assign({}, empty.header, data.header),
          footer: Object.assign({}, empty.footer, data.footer),
        })
      : empty;
    // Assaini ici : seul point d'entrée d'un en-tête/pied venant de la colonne Grist (modifiable par un autre collaborateur sans ouvrir ce widget).
    ZONES.forEach(zone => VARIANTS.forEach(variant => { headerFooterDraft[zone][variant] = HtmlSanitize.clean(headerFooterDraft[zone][variant]); }));
    // Un modèle enregistré avec un en-tête « activé » mais vide est remis à plat à l'ouverture, et enregistré ainsi à la prochaine sauvegarde.
    dropEmptyZones(headerFooterDraft);
    renderPaginationOverlay();
    storiesChanged();
  }

  // Pastille d'édition de l'en-tête et du pied, collée en haut de #editor-container pendant l'édition (hfMode actif). On y entre par un clic sur une
  // zone de marge posée par renderPaginationOverlay. Construite une fois, puis resynchronisée.
  function renderHfPill() {
    const container = editorContainer();
    if (!container) return;
    let pill = document.getElementById('v2-hf-pill');
    if (!hfMode) { if (pill) pill.remove(); return; }
    if (!pill) {
      pill = document.createElement('div');
      pill.id = 'v2-hf-pill';
      pill.className = 'v2-hf-pill';
      Dom.setMarkup(pill,
        '<span class="v2-segmented" id="v2-hf-zone-segment">'
        + `<button type="button" class="v2-segmented-btn" data-zone="header">${I18n.t('hf.zoneHeader')}</button>`
        + `<button type="button" class="v2-segmented-btn" data-zone="footer">${I18n.t('hf.zoneFooter')}</button>`
        + '</span>'
        + `<label class="v2-hf-checkbox"><input type="checkbox" id="v2-hf-different-first">${I18n.t('hf.differentFirstPage')}</label>`
        + '<span class="v2-segmented" id="v2-hf-variant-segment" hidden>'
        + `<button type="button" class="v2-segmented-btn" data-variant="default">${I18n.t('hf.variantDefault')}</button>`
        + `<button type="button" class="v2-segmented-btn" data-variant="first">${I18n.t('hf.variantFirst')}</button>`
        + '</span>'
        + '<span class="v2-hover-group" id="v2-hf-pagenum-group">'
        + `<button type="button" id="v2-hf-btn-pagenum" data-tip="${I18n.t('hf.insertPageNumber')}" aria-label="${I18n.t('hf.insertPageNumber')}"><span class="v2-hf-pagenum-icon" aria-hidden="true">#</span></button>`
        + '<span class="v2-hover-flyout v2-hover-flyout-v" id="v2-hf-pagenum-flyout">'
        + `<span class="v2-hover-row" data-pagenum-format="n">${I18n.t('hf.pagenumSimple')}</span>`
        + `<span class="v2-hover-row" data-pagenum-format="page-n">${I18n.t('hf.pagenumPageN')}</span>`
        + `<span class="v2-hover-row" data-pagenum-format="n-slash-total">${I18n.t('hf.pagenumSlash')}</span>`
        + '</span>'
        + '</span>'
        + `<button type="button" id="v2-hf-btn-done" class="v2-hf-btn-done">${I18n.t('hf.done')}</button>`);
      container.insertBefore(pill, container.firstChild);

      pill.querySelectorAll('#v2-hf-zone-segment button').forEach(btn => {
        btn.addEventListener('click', () => { if (hfMode && hfMode.zone !== btn.dataset.zone) enterHeaderFooterMode(btn.dataset.zone, hfMode.variant); });
      });
      pill.querySelectorAll('#v2-hf-variant-segment button').forEach(btn => {
        btn.addEventListener('click', () => { if (hfMode && hfMode.variant !== btn.dataset.variant) enterHeaderFooterMode(hfMode.zone, btn.dataset.variant); });
      });
      pill.querySelector('#v2-hf-different-first').addEventListener('change', (event) => {
        headerFooterDraft.differentFirstPage = event.target.checked;
        if (!event.target.checked && hfMode && hfMode.variant === 'first') enterHeaderFooterMode(hfMode.zone, 'default');
        else renderHfPill();
        storiesChanged();
      });
      pill.querySelector('#v2-hf-btn-done').addEventListener('click', () => exitHeaderFooterMode());
      // mousedown+preventDefault (pas click) : un simple click perdrait la sélection ProseMirror avant l'exécution de la commande.
      pill.querySelectorAll('#v2-hf-pagenum-flyout .v2-hover-row').forEach(row => {
        row.addEventListener('mousedown', (event) => {
          event.preventDefault();
          editor.chain().focus().insertPageNumberBadge(row.dataset.pagenumFormat).run();
        });
      });
    }
    pill.querySelectorAll('#v2-hf-zone-segment button').forEach(btn => btn.classList.toggle('active', btn.dataset.zone === hfMode.zone));
    pill.querySelectorAll('#v2-hf-variant-segment button').forEach(btn => btn.classList.toggle('active', btn.dataset.variant === hfMode.variant));
    pill.querySelector('#v2-hf-different-first').checked = !!headerFooterDraft.differentFirstPage;
    pill.querySelector('#v2-hf-variant-segment').hidden = !headerFooterDraft.differentFirstPage;
  }

  // --- Ce que la zone ouverte a de trop ---
  const PX_TO_MM = 25.4 / 96;
  // « Réduire l'image » ne ramène pas une image sous cette hauteur : au-delà, la note dit seulement que le reste sera coupé.
  const HF_MIN_IMAGE_PX = 16;
  let zoneNoteEl = null;
  let zoneCheckFrame = 0;

  // Une image que le contenu ne retient pas dans son flux (un calque, posé en absolu) ne dit rien de la hauteur de la zone.
  function inFlow(img) {
    const wrap = img.closest('.editor-image-view') || img;
    return getComputedStyle(wrap).position !== 'absolute';
  }
  // Le contenu de la zone ouverte : sa hauteur (pixels de mise en page) du haut de la zone, sous le padding de `.tiptap`, au bas de son dernier bloc ou de la dernière
  // image qui le dépasse (un logo aligné à côté d'une ligne de texte n'ajoute rien à la hauteur du bloc qui le porte), et ce padding. Les lignes vides de la fin
  // (isBlankParagraph : celle que l'éditeur laisse sous un tableau, par exemple) ne comptent pas : il n'y a rien à couper dessous, et un tableau d'une ligne tient dans la
  // zone ; les exports, eux, les coupent à la limite. `null` hors édition, ou éditeur masqué.
  function openZoneContent() {
    const tiptapEl = editor && editor.view && editor.view.dom;
    if (!hfMode || !tiptapEl || !tiptapShowsLayout(tiptapEl)) return null;
    const zoom = layoutZoom(tiptapEl);
    const paddingTopPx = parseFloat(getComputedStyle(tiptapEl).paddingTop) || 0;
    const top = tiptapEl.getBoundingClientRect().top + paddingTopPx * zoom;
    let bottom = top;
    const blocks = Array.from(tiptapEl.children);
    while (blocks.length && isBlankParagraph(blocks[blocks.length - 1])) blocks.pop();
    blocks.forEach(child => {
      if (child.offsetHeight > 0) bottom = Math.max(bottom, child.getBoundingClientRect().bottom + (parseFloat(getComputedStyle(child).marginBottom) || 0) * zoom);
    });
    tiptapEl.querySelectorAll('img').forEach(img => { if (inFlow(img)) bottom = Math.max(bottom, img.getBoundingClientRect().bottom); });
    return { heightPx: (bottom - top) / zoom, paddingTopPx };
  }
  // Les images de la zone ouverte, à la taille qu'elles ont à l'écran (pixels de mise en page).
  function openZoneImages() {
    const found = [];
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name !== 'editorImage') return;
      const wrap = editor.view.nodeDOM(pos);
      const img = wrap && wrap.querySelector ? wrap.querySelector('img') : null;
      if (!img) return;
      const zoom = layoutZoom(img);
      const rect = img.getBoundingClientRect();
      found.push({ node, pos, widthPx: rect.width / zoom, heightPx: rect.height / zoom });
    });
    return found;
  }

  // « Réduire l'image » : l'image qui pèse le plus - la sélectionnée, sinon la plus haute - est ramenée à ce qu'il faut pour que la zone tienne, sans passer sous
  // HF_MIN_IMAGE_PX de haut et en gardant ses proportions. Un seul pas d'annulation. Rend vrai si une image a changé.
  function shrinkZoneImage() {
    if (!hfMode || !editor) return false;
    const content = openZoneContent();
    const over = content ? PageLayout.zoneOverflowPx(content.heightPx) : 0;
    const images = over ? openZoneImages() : [];
    if (!images.length) return false;
    const selection = editor.state.selection;
    const target = images.find(image => selection.node && selection.from === image.pos) || images.reduce((tall, image) => (image.heightPx > tall.heightPx ? image : tall));
    const heightPx = Math.max(HF_MIN_IMAGE_PX, target.heightPx - over - 1);
    if (heightPx >= target.heightPx) return false;
    const scale = heightPx / target.heightPx;
    const attrs = Object.assign({}, target.node.attrs, { width: Math.max(1, Math.round(target.widthPx * scale)) + 'px' });
    // Un cadre sans image du modèle (colonne Pièces jointes, graphique) a sa hauteur à lui.
    if (target.node.attrs.height) attrs.height = Math.max(1, Math.round(target.heightPx * scale)) + 'px';
    // `closeHistory$` : le meta de prosemirror-history qui ouvre un nouveau groupe d'annulation (comme `history$` dans js/editor-nodes.js). Sans lui, une image réduite
    // moins d'une demi-seconde après sa pose partage son pas d'annulation avec la pose, et un Annuler retire l'image au lieu de la rendre telle qu'elle était.
    editor.view.dispatch(editor.state.tr.setNodeMarkup(target.pos, undefined, attrs).setMeta('closeHistory$', true));
    return true;
  }

  // La note de la zone qui dépasse : sous la feuille, collée au bas du panneau quand la zone est plus haute que lui. Créée à la première fois.
  function ensureZoneNote(container) {
    if (zoneNoteEl && zoneNoteEl.isConnected) return zoneNoteEl;
    const note = document.createElement('div');
    note.id = 'v2-hf-overflow';
    note.className = 'v2-hf-overflow';
    note.setAttribute('role', 'status');
    note.hidden = true;
    const text = document.createElement('span');
    text.className = 'v2-hf-overflow-text';
    const shrink = document.createElement('button');
    shrink.type = 'button';
    shrink.className = 'v2-hf-overflow-btn';
    // mousedown+preventDefault (pas click) : l'éditeur garde le focus et sa sélection, comme pour les boutons de la pastille.
    shrink.addEventListener('mousedown', event => event.preventDefault());
    shrink.addEventListener('click', () => { if (shrinkZoneImage()) editor.commands.focus(); });
    note.append(text, shrink);
    container.appendChild(note);
    zoneNoteEl = note;
    return note;
  }
  function renderZoneNote(container, overPx, shrinkable) {
    const note = ensureZoneNote(container);
    note.hidden = !overPx;
    if (!overPx) return;
    const what = I18n.t(hfMode.zone === 'header' ? 'hf.overflow.header' : 'hf.overflow.footer');
    const message = I18n.t('hf.overflow.note', { what, n: Math.max(1, Math.ceil(overPx * PX_TO_MM)) });
    const text = note.querySelector('.v2-hf-overflow-text');
    // Le même texte n'est pas réécrit : un lecteur d'écran ne le redit pas à chaque frappe.
    if (text.textContent !== message) text.textContent = message;
    const shrink = note.querySelector('.v2-hf-overflow-btn');
    shrink.hidden = !shrinkable;
    shrink.textContent = I18n.t('hf.overflow.shrink');
    shrink.setAttribute('data-tip', I18n.t('hf.overflow.shrinkTip'));
  }
  // Le trait de la limite et le fond sous lui sont dessinés par le CSS (`hf-over` et `--v2-hf-limit` sur #editor-container, css/editor-v2.css) ; la note dit de combien la
  // zone dépasse, en millimètres comme les marges. Rappelée à chaque changement du texte (onUpdate), de la taille de la zone et de la zone ouverte.
  function refreshZoneOverflow() {
    const container = editorContainer();
    if (!container) return;
    const content = openZoneContent();
    const over = content ? PageLayout.zoneOverflowPx(content.heightPx) : 0;
    container.classList.toggle('hf-over', over > 0);
    if (over > 0) container.style.setProperty('--v2-hf-limit', (content.paddingTopPx + PageLayout.HEADER_FOOTER_ZONE_PX) + 'px');
    else container.style.removeProperty('--v2-hf-limit');
    if (!over && !zoneNoteEl) return;
    renderZoneNote(container, over, over > 0 && openZoneImages().some(image => image.heightPx > HF_MIN_IMAGE_PX + 1));
  }
  function scheduleZoneCheck() {
    if (!hfMode) return;
    cancelAnimationFrame(zoneCheckFrame);
    zoneCheckFrame = requestAnimationFrame(refreshZoneOverflow);
  }

  const PT_TO_PX = 96 / 72;
  // Facteur `zoom` effectif de la feuille (EditorCore.layoutZoom, js/main.js:applyPageFitZoom). Les rectangles de getBoundingClientRect() sont en
  // pixels écran, donc déjà multipliés par ce facteur, alors que pageContentHeightPx, offsetTop/offsetLeft et les styles des bandes sont en pixels de
  // mise en page : toute mesure se divise par lui, sinon les coupures tombent au mauvais endroit sur une feuille réduite.
  const layoutZoom = EditorCore.layoutZoom;
  const nextInFlow = EditorCore.nextInFlow;

  // Blocs que l'export coupe au pixel (pdfmake : une colonne, un tableau, une liste) mais que l'aperçu, qui ne coupe pas le DOM, traite d'une pièce.
  // Un bloc de texte conditionnel en fait partie : son cadre n'existe que dans l'éditeur, à l'export son texte coule d'une page à l'autre.
  function isSplittableByExport(el) {
    return el.classList.contains('two-columns-zone-outer') || el.classList.contains('tableWrapper') || el.classList.contains('conditional-text') || el.tagName === 'TABLE' || el.tagName === 'UL' || el.tagName === 'OL';
  }
  // Paragraphe sans texte ni objet (un <br> décoratif ne compte pas) : la ligne vide que l'éditeur ajoute derrière un bloc (zone, tableau, image)
  // pour pouvoir y poser le curseur. Le repère d'une diapositive liée (js/slide-links.js), de hauteur nulle, compte comme elle : la Lecture et les exports ne le voient pas.
  function isBlankParagraph(el) {
    if (el.classList.contains(SlideLinks.CLASS)) return true;
    return el.tagName === 'P' && !el.textContent.trim() && !el.querySelector(':scope > :not(br)');
  }
  function isPageBreakBlock(el) { return el.classList.contains('page-break-marker'); }
  // Les lignes vides qui terminent le document : l'éditeur les garde (il faut pouvoir écrire à la suite), mais elles n'ouvrent pas de page, comme
  // dans la Lecture et les exports (ReaderMode.trimTrailingBlankBlocks) : elles dépassent simplement la dernière. Un saut de page posé à la main qui
  // TERMINE le document (rien derrière lui que des lignes vides ou d'autres sauts) n'ouvre pas de page non plus : la Lecture et les exports le retirent avec
  // sa queue, l'éditeur n'en dessine donc pas le repère « Page 2 » (carte du 14/10, « Cacher dans l'éditeur ») ; le repère revient dès qu'il y a quelque
  // chose à montrer derrière lui, un texte tapé sur la ligne de dessous par exemple. Le premier bloc du document reste toujours, comme en Lecture. Une présentation garde la page de
  // chaque diapositive, la dernière comprise, même vide (carte du 19/10, « Tout de suite », SlidesEntry.showsEveryPage) : ses sauts de page de fin ouvrent leur page, comme en Lecture.
  // Rend l'index du premier bloc de cette suite (children.length s'il n'y en a pas).
  function trailingBlankStart(children) {
    let start = children.length;
    while (start > 0 && isBlankParagraph(children[start - 1])) start--;
    let endingBreaks = start;
    while (endingBreaks > 1 && (isBlankParagraph(children[endingBreaks - 1]) || isPageBreakBlock(children[endingBreaks - 1]))) endingBreaks--;
    if (!SlidesEntry.showsEveryPage() && children.slice(endingBreaks, start).some(isPageBreakBlock)) start = endingBreaks;
    // Les lignes de fin qui ne portent que des images en calque de la page 1 en font partie, avec les lignes vides qui les séparent, quand un
    // paragraphe de texte les précède : la Lecture et les exports lui font reprendre les images (js/reader-mode.js:trimTrailingBlankBlocks). Sans
    // lui, la ligne reste une ligne comme une autre.
    let anchorStart = start;
    while (anchorStart > 0 && (isBlankParagraph(children[anchorStart - 1]) || isTailAnchorParagraph(children[anchorStart - 1]))) anchorStart--;
    const host = children[anchorStart - 1];
    return anchorStart < start && host && host.tagName === 'P' && !host.hasAttribute('data-caption') && !isBlankParagraph(host) && !isTailAnchorParagraph(host) ? anchorStart : start;
  }
  // Une ligne de fin qui ne porte que des images en calque posées sur la page 1 : dans un petit format, une image flottante sur la première page «
  // crée une deuxième page ». L'image est placée par sa grille de page, pas par la ligne qui la porte, et cette ligne n'a rien à montrer dans le flux
  // ; ouvrir une page pour elle seule serait ouvrir une page blanche. La page 1 existe toujours : seules ces images-là sont dispensées, celle d'une
  // page 2 ou plus a pu demander la page que sa ligne ouvre. Il faut la grille entière (page et deux décalages, ce que lisent le PDF et le Word) ;
  // elle se lit sur le nœud ProseMirror, la vue de l'image ne la porte pas (le séparateur et le <br> que ProseMirror pose derrière une image ne
  // comptent pas). Le texte se lit lui aussi sur le nœud : la vue d'une image liée à une colonne PJ porte son libellé « #Table.Colonne », que
  // `textContent` prendrait pour du texte. Même règle, sur le HTML, dans js/reader-mode.js:isTailAnchor.
  function isTailAnchorParagraph(el) {
    if (el.tagName !== 'P' || !el.querySelector(':scope > .editor-image-layered') || el.querySelector(':scope > :not(br):not(.ProseMirror-separator):not(.editor-image-layered)')) return false;
    try {
      const paragraph = editor.state.doc.resolve(editor.view.posAtDOM(el, 0)).parent;
      let onlyFirstPageLayers = paragraph.type.name === 'paragraph' && paragraph.childCount > 0;
      paragraph.forEach(child => {
        const imageAttrs = child.attrs;
        if (child.isText && !child.text.trim()) return;
        if (child.type.name !== 'editorImage' || imageAttrs.layer === 'normal' || imageAttrs.pageIndex !== 0 || imageAttrs.pageLeftPt == null || imageAttrs.pageTopPt == null) onlyFirstPageLayers = false;
      });
      return onlyFirstPageLayers;
    } catch (e) { return false; }
  }

  // Les rangs des lignes vides qui précèdent un saut de page posé à la main (la suite de lignes vides juste devant lui, le premier bloc de la page exclu : celui
  // du document ou celui qui suit un saut) : quand le texte arrive à la marge du bas elles n'y tiennent plus et ouvriraient une page que le saut referme
  // aussitôt, une page blanche. La Lecture et les exports les retirent (ReaderMode.trimTrailingBlankBlocks) ; l'éditeur les garde (il faut pouvoir écrire sur
  // ces lignes) : elles dépassent simplement la page.
  function blanksBeforeBreaks(children) {
    const ranks = new Set();
    const isBreak = el => el.classList.contains('page-break-marker');
    children.forEach((child, index) => {
      if (!isBreak(child)) return;
      for (let i = index - 1; i > 0 && isBlankParagraph(children[i]) && !isBreak(children[i - 1]); i--) ranks.add(i);
    });
    return ranks;
  }

  // Les tranches de hauteur d'un tableau de premier niveau que TablePageCut sait couper entre deux lignes, `null` pour tout autre bloc.
  function cuttableTable(el, pageContentHeightPx, zoom, captionPx) {
    if (!el.classList.contains('tableWrapper')) return null;
    const table = el.querySelector(':scope > table');
    return table ? TablePageCut.measure(el, table, zoom, pageContentHeightPx, row => appliedRowPad.get(row), captionPx) : null;
  }
  // Les tranches de hauteur d'une liste de premier niveau que TablePageCut sait couper entre deux éléments, `null` pour tout autre bloc.
  function cuttableList(el, pageContentHeightPx, zoom) {
    return el.tagName === 'UL' || el.tagName === 'OL' ? TablePageCut.measureList(el, el, zoom, pageContentHeightPx, item => appliedItemPad.get(item)) : null;
  }
  // Les coupures de page de l'aperçu : accumule la hauteur des blocs de premier niveau de .tiptap, un `.page-break-marker` étant une coupure forcée.
  // Le grain est le bloc, jamais coupé en deux (pdfmake coupe au pixel). Rend, pour chaque coupure, le bloc après lequel elle tombe (`afterEl`). Un
  // bloc qui ne tient pas passe entier à la page suivante, sauf pour ne pas afficher une coupure que l'export ni la Lecture n'ont :
  //  - un bloc que l'export coupe (isSplittableByExport) reste sur la page où sa plus grande partie tient, le repère tombe derrière lui : le déplacer
  //    en entier se tromperait de tout ce qui tenait dans la page au lieu de ce qui déborde ;
  //  - les lignes vides de fin de document ne comptent pas (trailingBlankStart) : elles ouvriraient une page pour elles seules, pas plus que le saut de page
  //    posé à la main qui termine le document, que la Lecture et les exports retirent avec elles ; ni celles qui précèdent un saut de page posé à la main
  //    (blanksBeforeBreaks), que la Lecture et les exports retirent aussi : le saut referme aussitôt la page qu'elles ouvriraient.
  // Un tableau de premier niveau se coupe entre deux lignes (js/table-page-cut.js), comme le PDF (dontBreakRows) et le Word (cantSplit) : la coupure
  // porte `rowIndex` (rang de la première ligne de la nouvelle page) et `afterEl` est l'enveloppe du tableau. Les lignes qu'une case fusionnée sur
  // plusieurs lignes lie ne se séparent pas : elles passent ensemble à la page suivante, comme une seule ligne. Un tableau qu'on ne sait pas couper
  // ainsi (ligne ou groupe de lignes plus haut que la page...) suit la règle des blocs que l'export coupe. Une légende d'image ou de tableau
  // (js/caption.js) reste avec son bloc, jamais seule en haut de la page suivante : le bloc et ses légendes comptent pour un seul bloc. Pour un
  // tableau coupé entre deux lignes, la dernière ligne et la légende font ce bloc. Un bloc et sa légende qui ne tiennent pas ensemble dans une page
  // (Caption.fitsWithCaption) ne sont pas gardés ensemble. Une zone à deux colonnes se coupe où la page finit, chaque colonne à son bloc (js/zone-page-cut.js),
  // comme le PDF : la coupure porte `zone` (pour chaque colonne le rang du bloc qui ouvre la page suivante et celui du dernier qu'elle garde sur la page qui
  // finit) et `afterEl` est l'enveloppe de la zone. « Garder avec le suivant » (js/keep-with-next.js) : une suite de paragraphes gardés et le
  // bloc qui la suit passent à la page suivante d'un seul tenant quand ils ne tiennent pas dans la place restante (le bloc qui la suit compte par sa
  // tête : la première ligne d'un tableau qu'on coupe entre deux lignes), sauf au-delà de 90 % d'une page.
  // L'écart qui sépare un bloc de celui d'avant (EditorCore.gapAbove : la marge de 6 px d'un tableau, de 4 px d'une citation ou d'un bloc de code, que la
  // hauteur d'aucun des deux ne porte) compte dans la place que la page prend, comme dans la mise en page réelle : sans lui, la dernière ligne d'une
  // page qui porte un tableau dépassait son corps de 12 px au plus, et la page grandissait d'autant. Il ne compte pas en haut d'une page ouverte par
  // une coupure : la réserve de la page qui finit absorbe cette marge. Les marges de tableau comptent comme les autres, sur un tableau de toute longueur : une ligne
  // de tableau du PDF a la hauteur d'une ligne de l'écran (js/pdf-export.js, `rowHeightsPt`), la coupure du PDF tombe donc où celle de l'aperçu tombe.
  // Une page tournée (un saut de page qui porte `data-page-orientation`, js/page-sections.js) change la place du corps des pages qui le suivent : `capacityOf(sens)` la donne
  // (currentPageGeometry), et `pageContentHeightPx` prend sa valeur au saut, où `consumed` repart de zéro de toute façon. Sans saut tourné, rien ne change.
  function computePageBreaks(tiptapEl, pageContentHeightPx, capacityOf, firstPageHeightPx) {
    const breaks = [];
    // La première page peut avoir une autre place que les suivantes (« première page différente » d'un document « comme Word ») : sa hauteur sert jusqu'à la première coupure, la hauteur des autres ensuite.
    if (firstPageHeightPx != null && Math.abs(firstPageHeightPx - pageContentHeightPx) > 0.01) {
      const restHeightPx = pageContentHeightPx;
      pageContentHeightPx = firstPageHeightPx;
      breaks.push = (...cuts) => { delete breaks.push; pageContentHeightPx = restHeightPx; return breaks.push(...cuts); };
    }
    const zoom = layoutZoom(tiptapEl);
    const heightOf = el => el.getBoundingClientRect().height / zoom;
    const children = Array.from(tiptapEl.children);
    const blankTailStart = trailingBlankStart(children);
    const tailEl = children[blankTailStart];
    const blankBeforeBreak = blanksBeforeBreaks(children);
    let consumed = 0;
    let lastBlock = null;
    // Les légendes d'un bloc sont comptées avec lui : on saute leurs rangs.
    let counted = 0;
    // « En bas de la page » (js/bottom-anchor.js) : la suite de blocs calés dont la page n'est pas encore refermée (`{ first, last }`) ; la coupure qui la referme, forcée ou non, la porte (`anchor`), et la
    // pagination la pose au bas de la page par un décalage visuel (anchorShiftOf). Une suite qu'aucune coupure ne referme est sur la dernière page : `breaks.tailAnchor`.
    let pendingAnchor = null;
    const takeAnchor = () => { const anchor = pendingAnchor; pendingAnchor = null; return anchor ? { anchor } : {}; };
    const cutAfterLast = () => breaks.push(Object.assign({ afterEl: lastBlock, forced: false, remainingPx: 0 }, takeAnchor()));
    // L'écart au-dessus de `el` qui compte dans la place prise : pas en haut d'une page ouverte par une coupure (la réserve de la page qui finit absorbe cette marge ; en haut
    // de la première page, elle est dans le remplissage de la feuille et compte), ni pour le bloc qui suit une zone à deux colonnes, que la zone a déjà compté (`gapCountedFor`).
    let gapCountedFor = null;
    const leadGap = el => (el === gapCountedFor || !(consumed > 0 || breaks.length === 0) ? 0 : EditorCore.gapAbove(el, tiptapEl, zoom));
    // Hauteur de ce qui suit le bloc `el`, jusqu'au bas de `last` : les écarts entre eux compris (la légende d'un tableau est séparée de lui par sa marge).
    const heightBelow = (el, last) => (last.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom) / zoom;
    // Hauteur d'une suite « Garder avec le suivant » d'un seul tenant : de l'écart qui la précède jusqu'au bas de ses blocs et de celui qui la suit, avec sa
    // légende ou, pour un tableau, sa première tranche, les écarts entre eux compris.
    const keptRunPx = run => {
      const first = run.members[0];
      const lastMember = run.members[run.members.length - 1];
      const membersPx = leadGap(first) + (lastMember.getBoundingClientRect().bottom - first.getBoundingClientRect().top) / zoom;
      if (!run.target) return membersPx;
      const captions = Caption.captionsAfter(run.target, tailEl);
      const targetPx = heightOf(run.target);
      const withCaptionPx = captions.length > 0 ? targetPx + heightBelow(run.target, captions[captions.length - 1]) : targetPx;
      const toTargetPx = Math.max(0, (run.target.getBoundingClientRect().top - lastMember.getBoundingClientRect().bottom) / zoom);
      const table = cuttableTable(run.target, pageContentHeightPx, zoom, 0);
      if (table) return membersPx + toTargetPx + table.segs[0];
      // « Comme Word » : le bloc gardé n'emporte que la tête du paragraphe qui le suit (ses deux premières lignes), pas le paragraphe entier (LineCut.headPx).
      const head = captions.length === 0 ? LineCut.headPx(run.target, zoom) : null;
      if (head !== null) return membersPx + toTargetPx + head;
      return membersPx + toTargetPx + (captions.length > 0 && Caption.fitsWithCaption(withCaptionPx, pageContentHeightPx) ? withCaptionPx : targetPx);
    };
    // « Garder avec le suivant » (js/keep-with-next.js) : les blocs gardés qui se suivent et le bloc qui les suit ne se coupent pas entre deux
    // pages. S'ils ne tiennent pas dans la place restante, c'est toute la suite qui ouvre la page suivante, au lieu du seul bloc qui ne tient plus.
    const keepRunTogether = index => {
      const run = KeepWithNext.runFrom(children, index, blankTailStart);
      if (!(consumed > 0 && run)) return;
      const unit = keptRunPx(run);
      if (unit > pageContentHeightPx - PageLayout.PAGE_FIT_SLACK_PX - consumed && KeepWithNext.fits(unit, pageContentHeightPx)) { cutAfterLast(); consumed = 0; }
    };
    // Une ligne de tableau coupée entre deux lignes de texte (js/row-cut.js) : une coupure par page que la ligne quitte, qui porte `rowCut` (RowCut.fragmentsOf : le rang de la ligne, celui du morceau, pour chaque
    // case qui continue la ligne de texte qui ouvre la page suivante et `pos`, la position dans le texte où son espaceur se pose, comme celle d'une coupure à la ligne ; `finishing`, les cases qui finissent ici).
    const rowCutsOf = (event, measured) => RowCut.fragmentsOf(event.rowIndex, event.cuts, measured).map((fragment) => {
      fragment.cells.forEach((entry) => {
        const { anchor } = entry;
        delete entry.anchor;
        entry.pos = null;
        try { entry.pos = editor.view.posAtDOM(anchor.node, anchor.offset); } catch (e) { entry.pos = null; }
      });
      return fragment;
    });
    const placeCutTable = (block, cuttable) => {
      const { child, index, captions } = block;
      const tablePlan = TablePageCut.plan(consumed, cuttable.segs, pageContentHeightPx, cuttable.starts, cuttable.forced, leadGap(child), null, cuttable.titleUnits, cuttable.titlePx, cuttable.splits, cuttable.lead);
      if (tablePlan.blockBreakBefore) cutAfterLast();
      tablePlan.events.forEach((event) => {
        if (event.type === 'row') breaks.push({ afterEl: child, rowIndex: event.rowIndex, forced: event.forced, remainingPx: 0 });
        else rowCutsOf(event, cuttable.rowMeasures[event.rank]()).forEach(rowCut => breaks.push({ afterEl: child, rowCut, forced: false, remainingPx: 0 }));
      });
      consumed = tablePlan.consumedAfter;
      lastBlock = child;
      if (cuttable.keepsTail) { counted = index + 1 + captions.length; lastBlock = captions[captions.length - 1]; }
    };
    // Une liste de premier niveau se coupe entre deux éléments (TablePageCut.measureList), comme le PDF et le Word : la coupure porte `itemIndex` (rang du premier élément de la nouvelle page) et `afterEl`
    // est la liste. Un élément ne se coupe jamais en deux ; une liste qu'on ne sait pas couper ainsi suit la règle des blocs que l'export coupe.
    const placeCutList = (block, cuttable) => {
      const { child } = block;
      const listPlan = TablePageCut.plan(consumed, cuttable.segs, pageContentHeightPx, cuttable.starts, null, leadGap(child), cuttable.trails);
      if (listPlan.blockBreakBefore) cutAfterLast();
      listPlan.cuts.forEach(itemIndex => breaks.push({ afterEl: child, itemIndex, forced: false, remainingPx: 0 }));
      consumed = listPlan.consumedAfter;
      lastBlock = child;
    };
    // Une zone à deux colonnes se coupe entre deux blocs de chaque colonne (js/zone-page-cut.js), comme le PDF : sa colonne la plus longue continue sur
    // la page suivante, l'autre finit sur la première si elle y tient. L'écart avec le bloc d'avant (la marge de la zone) compte dans la place prise, sauf
    // en haut d'une page ouverte par une coupure : la réserve de la page qui finit absorbe cette marge. Les lignes vides au bas des colonnes de la
    // dernière zone du document ne comptent pas (trimTail : comme la Lecture et les exports).
    const zoneOf = el => (el.classList.contains('two-columns-zone-outer') ? el.querySelector(':scope > .two-columns-zone') : null);
    const cuttableZone = (el, index) => {
      const zoneEl = zoneOf(el);
      return zoneEl ? ZonePageCut.measure(zoneEl, zoom, index === blankTailStart - 1) : null;
    };
    const placeCutZone = (block, cuttable) => {
      const { child } = block;
      const zoneEl = cuttable.zone;
      const previous = child.previousElementSibling;
      const edge = previous ? previous.getBoundingClientRect().bottom : tiptapEl.getBoundingClientRect().top + (parseFloat(getComputedStyle(tiptapEl).paddingTop) || 0) * zoom;
      const naturalGapAbove = Math.max(0, (zoneEl.getBoundingClientRect().top - edge) / zoom);
      const next = child.nextElementSibling;
      const gapBelow = next ? Math.max(0, (next.getBoundingClientRect().top - zoneEl.getBoundingClientRect().bottom) / zoom) : 0;
      let zonePlan = ZonePageCut.plan(consumed, consumed > 0 || lastBlock === null ? naturalGapAbove : 0, cuttable, pageContentHeightPx, gapBelow);
      if (zonePlan.blockBreakBefore) {
        cutAfterLast();
        zonePlan = ZonePageCut.plan(0, 0, cuttable, pageContentHeightPx, gapBelow);
      }
      zonePlan.cuts.forEach(cut => breaks.push({ afterEl: child, zone: Object.assign({ blocks: cuttable.columns.map(column => column.blocks) }, cut), forced: false, remainingPx: 0 }));
      consumed = zonePlan.consumedAfter;
      lastBlock = child;
      gapCountedFor = next;
    };
    // « En bas de la page » : la suite de blocs calés qui commence au bloc `index` tient d'un seul tenant dans la place restante de la page, ou ouvre la page suivante ; elle finit sa page (ce qui
    // la suit repart en haut de la page d'après), sauf devant un saut de page posé à la main, qui la referme lui-même, et en fin de texte. Faux (rien n'est posé, les blocs se rangent comme
    // les autres) quand la suite est plus haute qu'une page.
    const placeAnchorRun = (run, index) => {
      const { members } = run;
      const first = members[0];
      const last = members[members.length - 1];
      const gap = leadGap(first);
      const runPx = (last.getBoundingClientRect().bottom - first.getBoundingClientRect().top) / zoom;
      if (!BottomAnchor.fits(gap + runPx, pageContentHeightPx)) return false;
      if (consumed > 0 && gap + runPx > pageContentHeightPx - consumed) { cutAfterLast(); consumed = runPx; }
      else { consumed += gap + runPx; }
      lastBlock = last;
      counted = index + members.length;
      pendingAnchor = { first, last };
      let next = index + members.length;
      while (next < blankTailStart && (blankBeforeBreak.has(next) || (tiptapShown && !children[next].getClientRects().length))) next++;
      if (next < blankTailStart && !children[next].classList.contains('page-break-marker')) { cutAfterLast(); consumed = 0; }
      return true;
    };
    // Un document « comme Word » (js/line-cut.js) : un paragraphe qui ne tient pas dans la place restante se coupe ENTRE DEUX LIGNES (au moins 2 lignes de chaque côté, comme Word), la coupure porte `lineCut`
    // (`pos`, la position dans le texte où l'espaceur se pose, la fin du dernier mot de la ligne qui finit la page) et `afterEl` est le paragraphe. Faux quand le bloc se range comme un autre (il tient, ou
    // ne se coupe pas à la ligne) ; vrai quand la coupure est placée.
    const placeCutText = (block) => {
      const { child, height } = block;
      const gap = leadGap(child);
      const room = pageContentHeightPx - consumed - gap;
      if (height - LineCut.trailingEndPx(child) <= room - PageLayout.PAGE_FIT_SLACK_PX || !LineCut.isCuttable(child)) return false;
      const measured = LineCut.measure(child, zoom);
      if (!measured) return false;
      const rules = LineCut.rulesOf(child);
      let result = LineCut.plan(measured, room, pageContentHeightPx, PageLayout.PAGE_FIT_SLACK_PX, rules);
      if (result.fits) return false;
      if (result.whole) {
        if (consumed > 0) { cutAfterLast(); consumed = 0; }
        result = LineCut.plan(measured, pageContentHeightPx, pageContentHeightPx, PageLayout.PAGE_FIT_SLACK_PX, rules);
        if (result.fits) { consumed = height; lastBlock = child; return true; }
      }
      result.cuts.forEach((line) => {
        const anchor = measured.anchors[line - 1];
        let pos = null;
        try { pos = editor.view.posAtDOM(anchor.node, anchor.offset); } catch (e) { pos = null; }
        breaks.push({ afterEl: child, lineCut: { line, pos }, forced: false, remainingPx: 0 });
      });
      consumed = result.consumedAfter;
      lastBlock = child;
      return true;
    };
    const placeBlock = block => {
      const { child, index, height, captions, captionPx } = block;
      if (captions.length === 0 && placeCutText(block)) return;
      const gap = leadGap(child);
      const keeps = captions.length > 0 && Caption.fitsWithCaption(height + captionPx, pageContentHeightPx);
      const unitHeight = keeps ? height + captionPx : height;
      const room = pageContentHeightPx - consumed - gap;
      const staysOnPage = !keeps && isSplittableByExport(child) && room > height / 2;
      // « Comme Word » : l'espace que l'interligne met sous la dernière ligne et l'espace après le paragraphe peuvent passer dans la marge du bas (LineCut.trailingEndPx).
      const overshootPx = captions.length === 0 ? LineCut.trailingEndPx(child) : 0;
      if (consumed > 0 && unitHeight - overshootPx > room - PageLayout.PAGE_FIT_SLACK_PX && !staysOnPage) { cutAfterLast(); consumed = unitHeight; }
      else { consumed += gap + unitHeight; }
      lastBlock = child;
      if (keeps) { counted = index + 1 + captions.length; lastBlock = captions[captions.length - 1]; }
    };
    // Texte entier non affiché (aucun bloc n'a de rectangle) : on ne triche pas, rien ne change.
    const tiptapShown = tiptapEl.getClientRects().length > 0;
    children.forEach((child, index) => {
      if (index < counted) return;
      // Un bloc non rendu (`display: none` : le réglage de numérotation des titres, `heading-numbering-config`, que porte tout document aux titres numérotés ou au style de titres) ne prend ni
      // place ni page, et son rectangle est nul à l'origine de l'ÉCRAN, non du texte : l'écart qu'EditorCore.gapAbove lui trouvait avec le bloc d'avant grandissait avec le défilement du
      // conteneur, et une pagination faite plus bas que le haut du document ouvrait un blanc de plusieurs pages (la vue sautait à chaque pause de frappe). Il ne compte pas et ne porte
      // jamais une coupure : la marge d'une coupure sur lui n'aurait aucun effet.
      // Un cadre libre endormi (js/frame-sleep.js) n'est pas rendu non plus : même sort, sans lui demander son rectangle (ils sont des milliers). Éveillé, son ancre de hauteur nulle ne compte pas
      // davantage : la pagination est la même.
      if (child.classList.contains(FreeFrame.ASLEEP) || (tiptapShown && !child.getClientRects().length)) return;
      const height = heightOf(child);
      if (child.classList.contains('page-break-marker')) {
        if (index >= blankTailStart) return;
        breaks.push(Object.assign({ afterEl: child, forced: true, remainingPx: Math.max(0, pageContentHeightPx - consumed) }, takeAnchor()));
        consumed = 0;
        lastBlock = child;
        const turn = capacityOf ? PageSections.senseOf(child) : null;
        if (turn) pageContentHeightPx = capacityOf(turn);
        return;
      }
      if (index >= blankTailStart || blankBeforeBreak.has(index)) return;
      const anchorRun = BottomAnchor.runFrom(children, index, blankTailStart);
      if (anchorRun && placeAnchorRun(anchorRun, index)) return;
      keepRunTogether(index);
      const captions = Caption.captionsAfter(child, tailEl);
      const captionPx = captions.length > 0 ? heightBelow(child, captions[captions.length - 1]) : 0;
      const block = { child, index, height, captions, captionPx };
      const cuttable = cuttableTable(child, pageContentHeightPx, zoom, captionPx);
      const cuttableL = cuttable || captions.length > 0 ? null : cuttableList(child, pageContentHeightPx, zoom);
      const cuttableZ = cuttable || cuttableL ? null : cuttableZone(child, index);
      if (cuttable) placeCutTable(block, cuttable);
      else if (cuttableL) placeCutList(block, cuttableL);
      else if (cuttableZ) placeCutZone(block, cuttableZ);
      else placeBlock(block);
    });
    if (pendingAnchor) breaks.tailAnchor = pendingAnchor;
    return breaks;
  }

  // Les coupures de page qu'aurait un texte posé hors de l'éditeur : `tiptapEl` est un .tiptap de la largeur de la page à l'écran (ses marges en remplissage), hors de la feuille, affiché mais invisible. Mêmes règles et même
  // place que la pagination de l'éditeur (computePageBreaks, la géométrie de la page courante) : extensions/diapositives/page-slides.js y coupe une page de document en diapositives, aux endroits où l'éditeur couperait.
  function breaksOf(tiptapEl) { const geometry = currentPageGeometry(); return computePageBreaks(tiptapEl, geometry.pageContentHeightPx, undefined, geometry.firstPageContentHeightPx); }

  let paginationOverlayEl = null;
  const edgeZones = { top: null, bottom: null };
  // Couche des copies de « Sur toutes les pages » : premier enfant de la feuille, sous `.tiptap` (cf. paintRepeatedCopies).
  let paginationCopiesEl = null;
  function removeCopiesLayer() {
    if (paginationCopiesEl) paginationCopiesEl.remove();
    paginationCopiesEl = null;
  }
  // Couche des papiers d'une feuille de pages de sens différents (js/page-section-view.js) : la feuille est alors transparente et chaque page y est un papier à sa taille (premier enfant de la
  // feuille, sous les copies de « Sur toutes les pages »). Retirée dès que toutes les pages ont le sens des marges.
  let paginationPapersEl = null;
  function removePapersLayer() {
    if (paginationPapersEl) paginationPapersEl.remove();
    paginationPapersEl = null;
  }
  // Les pages de la dernière pagination (haut de la feuille et haut du corps, en pixels de mise en page dans le repère du conteneur) et le haut de
  // `.tiptap` dans ce repère. Lu par computePageGridPosition et reconcileLayerImagesWithGrid.
  let lastPageLayout = null;
  let paginationRecomputeTimer = null;
  // Les coupures de la dernière pagination (vides sans aperçu de la page, ou pendant l'écriture d'un en-tête ou d'un pied), et qui veut les suivre : la bande des diapositives
  // (extensions/diapositives/slide-strip.js) y lit qu'une diapositive coupée par une coupure qui n'est pas un saut de page dépasse de sa page.
  let lastBreaks = [];
  const paginatedListeners = new Set();
  function notifyPaginated() {
    paintPageNumbers();
    settleWordAnchorsSoon();
    paginatedListeners.forEach((fn) => { try { fn(); } catch (e) { console.warn('[HeaderFooterPreview] abonné à la pagination en échec', e); } });
  }
  // `fn()` après chaque pagination de l'éditeur ; rend de quoi se désabonner.
  function onPaginated(fn) { paginatedListeners.add(fn); return () => paginatedListeners.delete(fn); }
  // Les coupures de la dernière pagination, dans l'ordre : { afterEl, forced, inner } (`afterEl`, l'enfant de `.tiptap` après lequel la page change ; `forced`, vrai pour un saut de page ; `inner`, vrai pour une
  // coupure qui tombe dans un bloc, entre deux lignes d'un tableau ou entre deux blocs d'une colonne de zone : elle n'est pas entre deux blocs de `.tiptap`, aucun saut de page ne peut s'y poser).
  function pageBreaks() { return lastBreaks.map(b => ({ afterEl: b.afterEl, forced: !!b.forced, inner: b.rowIndex != null || b.itemIndex != null || !!b.lineCut || !!b.rowCut || !!b.zone })); }
  // La page (rang depuis 0) de la dernière pagination où tombe `el`, un élément de l'éditeur. Null sans pagination (Aperçu éteint, en-tête ou pied en cours d'écriture, Lecture), quand elle n'est plus
  // celle du document (le bloc d'une coupure n'y est plus) et quand `el` est dans une zone à deux colonnes que la coupure traverse : sa page dépend de la colonne et du bloc. Un élément d'un tableau coupé
  // entre deux lignes est de la page de sa ligne, comme pageStartFromBreaks.
  // Le même calcul pour plusieurs éléments à la suite (le sommaire demande la page de chacun de ses titres) : le rang de chaque bloc de premier niveau et celui du bloc de chaque coupure se lisent UNE fois,
  // au premier élément. Sans cela, chaque élément refaisait un `indexOf` sur tous les blocs pour chaque coupure : 234 titres, 117 coupures et 1 084 blocs, 195 ms à chaque lettre tapée (le sommaire se redessinait
  // à chaque modification du texte).
  function pageIndexResolver() {
    const tiptapEl = editor && editor.view && editor.view.dom;
    const shown = !!lastPageLayout && tiptapShowsLayout(tiptapEl);
    let rankOf = null;
    let afterRanks = null;
    return (el) => {
      const top = shown && el ? topLevelAncestorIn(tiptapEl, el) : null;
      if (!top) return null;
      if (!rankOf) {
        rankOf = new Map(Array.from(tiptapEl.children).map((child, index) => [child, index]));
        afterRanks = lastBreaks.map(brk => (rankOf.has(brk.afterEl) ? rankOf.get(brk.afterEl) : -1));
      }
      const elIdx = rankOf.has(top) ? rankOf.get(top) : -1;
      let pageIndex = 0;
      for (let k = 0; k < lastBreaks.length; k++) {
        const brk = lastBreaks[k];
        const afterIdx = afterRanks[k];
        if (afterIdx < 0) return null;
        if (brk.zone && elIdx === afterIdx) return null;
        if (elIdx > afterIdx || (brk.rowIndex != null && elIdx === afterIdx && rowRankOf(brk.afterEl, el) >= brk.rowIndex) || (brk.itemIndex != null && elIdx === afterIdx && itemRankOf(brk.afterEl, el) >= brk.itemIndex) || (brk.lineCut && elIdx === afterIdx && followsLineCut(brk, el)) || (brk.rowCut && elIdx === afterIdx && followsRowCut(brk, el))) pageIndex++; else break;
      }
      return pageIndex;
    };
  }
  function pageIndexOf(el) { return pageIndexResolver()(el); }

  // --- LE VRAI NUMÉRO DANS LA PASTILLE DE NUMÉRO DE PAGE (20/11, « qu'ils apparaissent même en mode édition, en gardant la couleur verte ») ---
  // La vue de la pastille (js/editor-nodes.js:createPageNumberBadgeNode) s'inscrit ici avec son libellé d'espace réservé (« # », « Page # », « #/# »). Le numéro n'est qu'AFFICHÉ, jamais écrit dans le document :
  // le texte de la vue change, `getHTML` garde `#`. Il se met à jour à chaque pagination (notifyPaginated), pas à la frappe : une lettre qui ne change la hauteur d'aucun bloc ne relance aucune pagination
  // (textEditsKeepPagination), donc aucun travail ; le coût d'un passage est celui du nombre de pastilles (0,4 ms pour 11 dans 22 pages).
  //  - Dans le texte d'un document : la page où la pastille tombe (pageIndexResolver), sur le nombre de pages de la pagination (celui que lisent déjà les bandes d'en-tête et de pied).
  //  - Dans une présentation : le rang de sa diapositive (1 plus les sauts de page de premier niveau qui la précèdent), comme js/slides-entry.js:resolveSlideNumbers l'écrit en Lecture, au PDF et au diaporama.
  //  - Pendant l'écriture d'un en-tête ou d'un pied (`hfMode`) : une seule zone sert toutes les pages, le numéro est un EXEMPLE : la page dont la marge a été cliquée (pageHint), la première pour la variante
  //    « première page », et le vrai nombre de pages.
  //  - Sans pages (Aperçu A4 éteint, éditeur masqué) : le libellé d'espace réservé, comme avant.
  const liveBadges = new Set();
  let badgePaintFrame = 0;
  // { page, total } de la zone ouverte : la page de la marge cliquée (null quand la zone s'ouvre sans clic : la première pour un en-tête, la dernière pour un pied) et le nombre de pages au moment de l'ouverture,
  // la pagination étant éteinte tant qu'une zone s'écrit. Null hors de l'écriture d'une zone.
  let pageHint = null;
  function watchPageNumber(entry) {
    liveBadges.add(entry);
    // La vue naît pendant la mise à jour de ProseMirror, avant d'être attachée à la page : son numéro se pose à la prochaine image, avant que l'écran ne la dessine.
    if (!badgePaintFrame) badgePaintFrame = requestAnimationFrame(paintPageNumbers);
    return () => { liveBadges.delete(entry); };
  }
  function sampleNumber() {
    if (!hfMode || !pageHint || !(pageHint.total > 0)) return null;
    const total = pageHint.total;
    if (hfMode.variant === 'first') return { page: 1, total };
    let page = pageHint.page != null ? pageHint.page : (hfMode.zone === 'footer' ? total : 1);
    // Avec « première page différente », la page 1 porte la variante « première page » : la variante courante s'affiche sur la suivante.
    if (headerFooterDraft.differentFirstPage && page === 1 && total > 1) page = 2;
    return { page: Math.min(Math.max(page, 1), total), total };
  }
  // Le rang de diapositive de chaque bloc de premier niveau, et leur nombre.
  function slideNumberResolver(tiptapEl) {
    const rankOf = new Map();
    let rank = 1;
    Array.from(tiptapEl.children).forEach((child) => { if (child.classList.contains('page-break-marker')) rank += 1; else rankOf.set(child, rank); });
    const total = rank;
    return (el) => { const page = rankOf.get(topLevelAncestorIn(tiptapEl, el)); return page ? { page, total } : null; };
  }
  function numberResolver(tiptapEl) {
    if (hfMode) { const sample = sampleNumber(); return () => sample; }
    if (!tiptapEl) return () => null;
    if (SlidesEntry.presentationShown()) return slideNumberResolver(tiptapEl);
    if (!lastPageLayout) return () => null;
    const pageOf = pageIndexResolver();
    const total = lastBreaks.length + 1;
    return (el) => { const index = pageOf(el); return index == null ? null : { page: index + 1, total }; };
  }
  function paintPageNumbers() {
    if (badgePaintFrame) { cancelAnimationFrame(badgePaintFrame); badgePaintFrame = 0; }
    if (!liveBadges.size) return;
    const tiptapEl = editor && editor.view && editor.view.dom;
    const resolve = numberResolver(tiptapEl && tiptapShowsLayout(tiptapEl) ? tiptapEl : null);
    liveBadges.forEach((entry) => {
      // Seules les pastilles de l'éditeur du document : une autre vue du même nœud n'a pas la pagination de celui-ci.
      if (!entry.dom.isConnected || !tiptapEl || !tiptapEl.contains(entry.dom)) return;
      const at = resolve(entry.dom);
      const text = at ? PageLayout.pageNumberText(entry.format, at.page, at.total) : entry.label;
      if (entry.dom.textContent !== text) entry.dom.textContent = text;
    });
  }
  // Le haut du corps de chaque page de la dernière pagination, en pixels de mise en page depuis le haut de `.tiptap` (là où le `top` d'une image en calque posée sur la page la dessine,
  // comme reconcileLayerImagesWithGrid le relit) ; null sans pagination. La bande des diapositives y lit où va une image en calque quand sa diapositive change de page.
  function pageBodyTops() { return lastPageLayout ? lastPageLayout.pages.map(page => page.bodyTop - lastPageLayout.tiptapTop) : null; }
  // Fait défiler l'éditeur jusqu'au haut de la page `index` (0 : la première) que la dernière pagination a posée, avec au-dessus l'écart du haut du conteneur : la bande des
  // diapositives y montre la diapositive choisie entière, marge du haut comprise. Faux sans cette page (pas d'aperçu de la page, en-tête en cours d'écriture) : l'appelant fait
  // défiler à sa façon.
  function scrollToPage(index) {
    const container = editorContainer();
    const top = pageScreenTop(index);
    if (!container || top == null) return false;
    container.scrollTop += top - container.getBoundingClientRect().top - container.clientTop - (parseFloat(getComputedStyle(container).paddingTop) || 0);
    return true;
  }
  // Le haut de la page `index` (0 : la première) de la dernière pagination, en pixels d'ÉCRAN (là où la page est dessinée maintenant, le défilement compris) ; null sans cette page. La bande des diapositives y lit
  // quelle diapositive l'éditeur montre (SlideStrip.shownSlide : celle qui tient le milieu de la zone qui défile).
  function pageScreenTop(index) {
    const container = editorContainer();
    const tiptapEl = editor && editor.view && editor.view.dom;
    const page = lastPageLayout && lastPageLayout.pages[index];
    if (!container || !tiptapEl || !page) return null;
    return layerCoords(container, layoutZoom(tiptapEl)).screenY(page.top);
  }
  // Feuille de style dédiée (règles `:nth-child`), pas un style inline : un style posé directement sur un nœud ProseMirror est silencieusement annulé
  // (ProseMirror répare toute mutation DOM qu'il n'a pas produite lui-même).
  let paginationMarginStyleEl = null;
  function ensurePaginationMarginStyle() {
    if (!paginationMarginStyleEl) {
      paginationMarginStyleEl = document.createElement('style');
      paginationMarginStyleEl.id = 'v2-pagination-margins-style';
      document.head.appendChild(paginationMarginStyleEl);
    }
    return paginationMarginStyleEl;
  }
  // Ligne de tableau -> hauteur ajoutée à son rembourrage haut pour la descendre sous une couture (règle de la feuille ci-dessus). Remise à zéro avec
  // la feuille : une mesure faite règle posée retranche ce que la règle a ajouté, une mesure faite feuille vide n'a rien à retrancher.
  let appliedRowPad = new WeakMap();
  // Élément de liste -> ce que la pagination a ajouté à sa marge haute pour le descendre sous une couture (TablePageCut.listPadRule) ; remis à zéro avec la feuille, comme appliedRowPad.
  let appliedItemPad = new WeakMap();
  // Ce rembourrage (pixels de mise en page) fait partie de la hauteur rendue d'une ligne, pas de la sienne : les bandeaux d'un tableau de document le retirent
  // (js/grid-editor.js:measureTable) pour lire la hauteur qu'une poignée règle, et pour laisser un vide devant le numéro de la ligne qui ouvre une page.
  function rowPadOf(row) { return appliedRowPad.get(row) || 0; }
  function clearPageBreakMargins() {
    if (paginationMarginStyleEl) paginationMarginStyleEl.textContent = '';
    if (paginationSteps) paginationSteps.clear();
    appliedRowPad = new WeakMap();
    appliedItemPad = new WeakMap();
    // Les espaceurs de coupure à la ligne d'une pagination d'avant sont retirés de la mesure (cachés) : chacun se repose à son tour, dans placePaginationSeam.
    const tiptapEl = editor && editor.view && editor.view.dom;
    if (tiptapEl) LineCut.hideSpacers(tiptapEl);
  }
  // Les espaceurs que portent les coupures à la ligne de la pagination qui vient d'être calculée : leurs positions entrent dans l'éditeur (une décoration, js/word-layout.js) quand elles ne sont pas déjà
  // celles d'avant. Rien à faire hors d'un document « comme Word » qui n'en portait pas.
  function syncLineCuts(breaks) {
    const positions = spacerEntriesOf(breaks).map(entry => entry.pos);
    if (!positions.length && !WordLayout.lineCutPositions(editor).length) return;
    WordLayout.setLineCuts(editor, positions);
  }
  // Les espaceurs que portent les coupures (celui d'une coupure à la ligne, ceux des cases d'une ligne de tableau qu'on coupe : `rowCut.cells`), dans l'ordre du texte ; chacun reçoit son `rank`, celui de son
  // espaceur dans le DOM (LineCut.spacersIn). Deux espaceurs à la même position (une case qui n'a rien gardé sur une page) se suivent dans l'ordre des coupures.
  function spacerEntriesOf(breaks) {
    const entries = [];
    breaks.forEach((brk) => {
      if (brk.lineCut && brk.lineCut.pos != null) entries.push(brk.lineCut);
      if (brk.rowCut) brk.rowCut.cells.forEach((entry) => { if (entry.pos != null) entries.push(entry); });
    });
    entries.forEach((entry, order) => { entry.order = order; });
    const ordered = entries.slice().sort((first, second) => first.pos - second.pos || first.order - second.order);
    ordered.forEach((entry, rank) => { entry.rank = rank; });
    return ordered;
  }
  // Les règles de la pagination en cours (EditorCore.createStepSheets) : retirées avec la feuille des marges, au cas où un calcul s'interromprait en
  // route.
  let paginationSteps = null;
  // Le calcul d'une pagination se lance après une pause de 200 ms, davantage quand le dernier a été long (1,5 fois sa durée, 700 ms au plus) : dans un texte de 117 pages il prend 0,2 s chez nous et plusieurs
  // secondes chez qui a une machine lente, et une pause de réflexion de 200 ms au milieu d'une phrase le lançait au moment où la frappe reprenait (les lettres tapées pendant le calcul n'apparaissent
  // qu'après lui).
  const PAGINATION_PAUSE_MS = 200;
  const PAGINATION_PAUSE_MAX_MS = 700;
  let lastPaginationMs = 0;
  const paginationPause = () => Math.min(PAGINATION_PAUSE_MAX_MS, Math.max(PAGINATION_PAUSE_MS, Math.round(lastPaginationMs * 1.5)));
  // Vrai tant qu'un calcul COMPLET est demandé (un redimensionnement, un changement de marges, un en-tête, une image arrivée...) : le calcul que seule une modification du texte demande
  // (schedulePaginationAfterEdit) se contente, quand la lettre tapée n'a changé la hauteur d'aucun bloc, de le constater (textEditsKeepPagination).
  let paginationFullRequested = false;
  function schedulePaginationRecompute() {
    paginationFullRequested = true;
    if (paginationRecomputeTimer) clearTimeout(paginationRecomputeTimer);
    paginationRecomputeTimer = setTimeout(recomputeIfShown, paginationPause());
  }
  function schedulePaginationAfterEdit() {
    if (paginationRecomputeTimer) clearTimeout(paginationRecomputeTimer);
    paginationRecomputeTimer = setTimeout(recomputeIfShown, paginationPause());
  }
  // L'éditeur masqué (Lecture, résumé d'un macro-modèle, carte de l'accès) n'a aucune mise en page à mesurer : le calcul ne trouverait que des rectangles vides, et prenait pourtant 0,2 s juste
  // après la première image de la Lecture (l'observateur de taille voit l'éditeur tomber à 0 et relance la minuterie). Rien n'est perdu : chaque retour de l'éditeur à l'écran
  // repagine (Editor.refreshLayout, js/main.js:syncEditorVisibilityForMode).
  function recomputeIfShown() {
    const tiptapEl = editor && editor.view && editor.view.dom;
    if (tiptapEl && !tiptapEl.getClientRects().length) { paginationRecomputeTimer = null; return; }
    // Une modification du texte qui n'a changé la hauteur d'aucun bloc ni rien à leur suite : la pagination d'avant est encore la bonne, elle ne se refait pas (0,2 s dans un texte de 117 pages).
    if (!paginationFullRequested && textEditsKeepPagination()) { paginationRecomputeTimer = null; paginatedDoc = editor.state.doc; return; }
    renderPaginationOverlay();
  }
  // La couture suit la géométrie du contenu, pas seulement les frappes : onUpdate (js/editor.js) ne rappelle schedulePaginationRecompute que si le
  // document change, or le contenu change de taille sans transaction (police chargée, image arrivée, bulle de variable devenue valide ou cassée,
  // largeur de la feuille), et la bande resterait là où elle était calculée, au milieu d'un tableau devenu plus haut. `renderedSize` est la taille du
  // contenu une fois les marges de coupure posées : un changement que renderPaginationOverlay vient de causer n'est pas une nouvelle raison de
  // recalculer. Au plus 8 recalculs de suite en 3 s, au cas où une mise en page ne se stabiliserait pas.
  // La taille de `.tiptap` ne suffit pas : son plancher (la hauteur de la dernière page, marginRules[0]) la garde quand un bloc d'une page raccourcit ou grandit sans en
  // changer le nombre, et les blocs d'après glissent sous la couture de leur page (une diapositive dessinée au bas de la précédente). Chaque bloc de premier niveau est donc
  // observé aussi (observeBlocks), et un changement qui ne touche pas la taille de `.tiptap` relance le calcul si une réserve ne tient plus (reservesHold) ; de même un peu
  // après chaque calcul (RESERVE_CHECKS_MS) et au défilement ou à la souris (checkDrift), pour un style arrivé après coup qui ne change la taille d'aucun bloc.
  let paginationObserver = null;
  let blocksObserver = null;
  let renderedSize = '';
  let observedRecomputes = 0;
  let observedRecomputesTimer = null;
  let shiftRecomputes = 0;
  let shiftRecomputesTimer = null;
  let reserveCheckTimers = [];
  const RESERVE_CHECKS_MS = [300, 1500];
  // Une modification qui ne touche que des cadres libres (leur texte, leurs mesures, leur aspect) ne change rien à la pagination : un cadre est une ancre de hauteur nulle (css/free-frame.css), ni sa
  // boîte ni son contenu ne comptent dans la place d'une page, et les règles de réserve de la dernière pagination visent encore les mêmes blocs. Elle se refaisait pourtant à chaque pause de frappe
  // ou de geste (0,12 s dans « Présentation commerciale »), pour retrouver au chiffre près la même. `paginatedDoc` est le texte que la dernière pagination a lu et `paginatedBlocks` ses blocs de
  // premier niveau dans le DOM (null et vide tant qu'aucune n'a abouti : sans aperçu de la page, pendant l'écriture d'un en-tête, calcul interrompu en route) : paginationHolds les compare à ceux du moment.
  let paginatedDoc = null;
  let paginatedBlocks = [];
  const isFrameAnchor = node => node.type.name === FreeFrame.NODE || node.type.name === FreeFrame.LINE_NODE;
  // Une image en calque (« Devant » ou « Derrière le texte ») est posée sur une page : ses copies de « Sur toutes les pages » se peignent avec la pagination (paintRepeatedCopies parcourt tout
  // le texte, cadres compris), et la bande des diapositives la suit de page en page à chaque pagination (followLayers, qui retient l'objet du nœud). Un cadre qui en porte une veut son calcul.
  function carriesPageImage(node) {
    let found = false;
    node.descendants((child) => {
      if (child.type.name === 'editorImage' && child.attrs.layer && child.attrs.layer !== 'normal') found = true;
      return !found;
    });
    return found;
  }
  // La dernière pagination vaut-elle encore pour le texte d'à présent ? Aucun calcul n'attend, chaque bloc de premier niveau est le même objet qu'à la dernière pagination ou, de part et d'autre,
  // un cadre libre à la même place (sans image en calque), et le DOM a les mêmes blocs aux mêmes rangs : les règles de marge visent des rangs (`:nth-child`), les coupures (`afterEl`) et la bande des
  // diapositives lisent ces blocs. Un cadre posé, retiré ou changé de rang dans le texte (pas de place sur la page) change les rangs : le calcul se refait. Au moindre doute, non, et le calcul se refait comme avant.
  function paginationHolds() {
    const tiptapEl = editor && editor.view && editor.view.dom;
    if (!tiptapEl || !paginatedDoc || paginationRecomputeTimer) return false;
    const doc = editor.state.doc;
    if (doc.childCount !== paginatedDoc.childCount) return false;
    for (let i = 0; i < doc.childCount; i++) {
      const now = doc.child(i);
      const then = paginatedDoc.child(i);
      if (now !== then && !(isFrameAnchor(now) && isFrameAnchor(then) && !carriesPageImage(now) && !carriesPageImage(then))) return false;
    }
    const blocks = tiptapEl.children;
    return blocks.length === paginatedBlocks.length && paginatedBlocks.every((block, i) => blocks[i] === block);
  }
  // Les hauteurs des blocs de premier niveau à la fin de la dernière pagination (pixels écran, comme `paginatedBlocks`) : ce qu'une lettre tapée ne doit pas avoir changé.
  let paginatedHeights = [];
  // Ce qui peut changer d'un bloc sans que la pagination change, tant que sa hauteur reste celle de la dernière : des blocs de texte ou de liste, de même type et mêmes attributs, avec du texte avant comme
  // après (une ligne vide de fin de texte ne compte pas pour une page : trailingBlankStart), sans image en calque. Un tableau, une zone, une légende (un autre type de bloc) : le calcul se refait.
  const PLAIN_TEXT_BLOCKS = new Set(['paragraph', 'heading', 'bulletList', 'orderedList', 'taskList']);
  // La dernière pagination vaut-elle encore pour le texte d'à présent, malgré des modifications dans des blocs de texte ? Le nombre de blocs est le même, chaque bloc modifié est de la sorte ci-dessus, le DOM a
  // les mêmes blocs aux mêmes rangs, et chaque bloc modifié a toujours la hauteur qu'il avait : rien ne glisse, les coupures, les réserves et les pages sont celles d'avant. Les cadres libres se traitent
  // comme dans paginationHolds. Au moindre doute, non, et le calcul se refait.
  function textEditsKeepPagination() {
    const tiptapEl = editor && editor.view && editor.view.dom;
    if (!tiptapEl || !paginatedDoc || paginatedHeights.length !== paginatedBlocks.length) return false;
    const doc = editor.state.doc;
    if (doc.childCount !== paginatedDoc.childCount) return false;
    const blocks = tiptapEl.children;
    if (blocks.length !== paginatedBlocks.length) return false;
    const edited = [];
    for (let i = 0; i < doc.childCount; i++) {
      if (blocks[i] !== paginatedBlocks[i]) return false;
      const now = doc.child(i);
      const then = paginatedDoc.child(i);
      if (now === then) continue;
      if (isFrameAnchor(now) && isFrameAnchor(then) && !carriesPageImage(now) && !carriesPageImage(then)) continue;
      if (!PLAIN_TEXT_BLOCKS.has(now.type.name) || !now.sameMarkup(then) || !now.textContent.trim() || !then.textContent.trim() || carriesPageImage(now) || carriesPageImage(then)) return false;
      edited.push(i);
    }
    // Les blocs modifiés ont gardé leur hauteur, mais la géométrie d'ensemble doit être aussi celle de la dernière pagination : un style arrivé après coup (une marge tirée vers le haut) déplace des blocs, ou
    // change la taille de `.tiptap`, sans qu'aucune hauteur ne change. Même contrôle que recomputeIfMoved : la taille d'avant et chaque bloc qui ouvre une page à sa place (reservesHold).
    if (tiptapEl.offsetWidth + 'x' + tiptapEl.offsetHeight !== renderedSize || !reservesHold()) return false;
    // Un paragraphe coupé entre deux lignes (js/line-cut.js) : une lettre peut déplacer des mots d'une ligne à l'autre sans changer sa hauteur, et la coupure n'est plus à la fin d'une ligne.
    if (lastBreaks.some(brk => brk.lineCut && edited.some(i => blocks[i] === brk.afterEl))) return false;
    return edited.every(i => Math.abs(blocks[i].getBoundingClientRect().height - paginatedHeights[i]) < 0.01);
  }
  // Les réserves de la dernière pagination qui tenaient quand elle les a posées (placeReserve) : { next, bodyTopRel }.
  let lastReserves = [];
  // Chaque bloc qui ouvre une page commence-t-il toujours au haut du corps de sa page ? Un bloc retiré du document ne compte pas : la transaction qui l'a retiré relance déjà
  // le calcul.
  function reservesHold() {
    const tiptapEl = editor && editor.view && editor.view.dom;
    if (!tiptapEl || !lastReserves.length) return true;
    const zoom = layoutZoom(tiptapEl);
    const top = tiptapEl.getBoundingClientRect().top;
    // Un cadre libre ENDORMI (js/frame-sleep.js) n'a pas de boîte : son rectangle est nul à l'origine de l'écran, il « aurait bougé » à chaque contrôle et relancerait la pagination à chaque défilement. Il se contrôle
    // quand il se réveille ; l'ancre qui porte sa réserve, elle, ne dort jamais.
    return lastReserves.every(r => !r.next.isConnected || r.next.classList.contains(FreeFrame.ASLEEP) || Math.abs((r.next.getBoundingClientRect().top - top) / zoom - r.bodyTopRel) < 1);
  }
  // Le bord gauche de la feuille, dans le repère du conteneur et en pixels de mise en page, tel que la dernière pagination l'a lu pour poser ses bandes (layoutPaginationSeams) : une bande est
  // posée à cette distance du coin du conteneur, pas sur la feuille. Une feuille plus étroite que le conteneur y est centrée : tout ce qui rétrécit ou élargit le conteneur sans toucher à la
  // taille de la feuille (le volet de relecture ou celui du contrôle du style à droite, le plan à gauche, une barre de défilement qui apparaît, une fenêtre redimensionnée) la fait glisser de moitié,
  // et les bandes de couture restaient là où elles avaient été lues, débordant d'un côté de la page (constaté avec le volet « Modifications » ouvert).
  let renderedSheetLeft = null;
  // Le bord gauche de la feuille pour lequel les bandes sont dessinées EN CE MOMENT : celui de la pagination, puis celui de chaque glissement suivi à l'instant (followSheet).
  let bandsSheetLeft = null;
  function sheetLeftNow(tiptapEl) {
    const container = editorContainer();
    const sheet = tiptapEl.parentElement;
    if (!container || !sheet) return null;
    return layerCoords(container, layoutZoom(tiptapEl)).x(sheet.getBoundingClientRect().left);
  }
  // Recale les bandes déjà dessinées sur la feuille, et dit de combien elle a glissé depuis la dernière pagination (pixels de mise en page ; 0 sans glissement, ou sans pagination à comparer).
  // Les bandes se décalent d'autant que la feuille a bougé depuis leur dernier calage (chacune garde son écart à la feuille : celui d'une page tournée d'une feuille mixte) : cela se fait
  // dans le rappel de l'observateur, avant la peinture, et la pagination programmée ensuite les repose à leur place exacte. Si la feuille revient où la pagination l'avait lue, elles
  // reviennent avec elle, sans nouveau calcul. Pas de `left` sur le calque : il déborderait du conteneur, et ferait apparaître une barre de défilement le temps de la pause.
  const SHEET_SHIFT_TOLERANCE_PX = 0.5;
  function followSheet(tiptapEl) {
    // L'éditeur masqué (Lecture, résumé d'un macro-modèle) n'a pas de feuille à suivre : son retour à l'écran repagine (recomputeIfShown).
    if (renderedSheetLeft === null || !tiptapEl.getClientRects().length) return 0;
    const now = sheetLeftNow(tiptapEl);
    if (now === null) return 0;
    if (paginationOverlayEl && bandsSheetLeft !== null && Math.abs(now - bandsSheetLeft) >= SHEET_SHIFT_TOLERANCE_PX) {
      const delta = now - bandsSheetLeft;
      Array.from(paginationOverlayEl.children).forEach((band) => { band.style.left = (parseFloat(band.style.left) + delta) + 'px'; });
      bandsSheetLeft = now;
    }
    const shift = now - renderedSheetLeft;
    return Math.abs(shift) < SHEET_SHIFT_TOLERANCE_PX ? 0 : shift;
  }
  function recomputeIfMoved() {
    // La zone ouverte change de taille sans transaction quand une image finit de charger : le trait et la note la suivent.
    if (hfMode) { scheduleZoneCheck(); return; }
    const tiptapEl = editor && editor.view && editor.view.dom;
    if (!tiptapEl || !isA4Preview()) return;
    // La feuille a glissé : les bandes la suivent à l'instant et la pagination se refait après sa pause (elle relit aussi tout le reste : une taille ou une réserve qui aurait changé en même temps).
    // Son compte à elle, séparé de celui des mises en page qui ne se stabilisent pas : un geste de l'utilisateur (volet qui s'ouvre, fenêtre qu'on tire) ne doit pas laisser les bandes de côté
    // parce que huit calculs viennent d'avoir lieu ; une pagination qui glisserait la feuille à chaque fois (une barre de défilement qui va et vient) s'arrête de la même façon, huit par 3 s.
    const shift = followSheet(tiptapEl);
    if (shift) {
      // Une seule demande par glissement : tant que la pagination demandée n'a pas eu lieu, les rappels qui suivent (l'observateur du conteneur, celui de la feuille, la souris) n'en comptent pas de plus.
      if (!paginationFullRequested && shiftRecomputes < 8) {
        shiftRecomputes++;
        clearTimeout(shiftRecomputesTimer);
        shiftRecomputesTimer = setTimeout(() => { shiftRecomputes = 0; }, 3000);
        schedulePaginationRecompute();
      }
      return;
    }
    if (observedRecomputes >= 8) return;
    if (tiptapEl.offsetWidth + 'x' + tiptapEl.offsetHeight === renderedSize && reservesHold()) return;
    observedRecomputes++;
    clearTimeout(observedRecomputesTimer);
    observedRecomputesTimer = setTimeout(() => { observedRecomputes = 0; }, 3000);
    schedulePaginationRecompute();
  }
  // Un bloc peut aussi glisser sans qu'aucune taille ne change (une marge qui disparaît) : les réserves se relisent encore quand on fait défiler ou qu'on bouge la souris sur
  // l'éditeur, une fois toutes les DRIFT_CHECK_MS au plus.
  const DRIFT_CHECK_MS = 400;
  let driftCheckedAt = 0;
  function checkDrift() {
    const now = Date.now();
    if (now - driftCheckedAt < DRIFT_CHECK_MS || !lastReserves.length) return;
    driftCheckedAt = now;
    recomputeIfMoved();
  }
  function watchPaginationGeometry() {
    const tiptapEl = editor && editor.view && editor.view.dom;
    if (!tiptapEl || paginationObserver || typeof ResizeObserver !== 'function') return;
    paginationObserver = new ResizeObserver(recomputeIfMoved);
    paginationObserver.observe(tiptapEl);
    blocksObserver = new ResizeObserver(recomputeIfMoved);
    if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', recomputeIfMoved);
    const container = editorContainer();
    // Le conteneur aussi : la feuille centrée glisse quand sa largeur change, sans que la taille de la feuille ni celle d'un bloc ne change (followSheet).
    if (container) paginationObserver.observe(container);
    if (container) ['scroll', 'pointermove'].forEach(type => container.addEventListener(type, checkDrift, { passive: true }));
    // Une image qui finit de charger peut arriver juste après la dernière pagination, quand la feuille a déjà sa taille (image en cache, taille imposée) : aucun observateur ne bouge,
    // et les coupures restent celles d'avant le chargement. Le chargement lui-même est donc un motif de refaire la pagination (l'événement ne remonte pas : écoute à la capture).
    tiptapEl.addEventListener('load', onEditorImageLoad, true);
  }
  function onEditorImageLoad(e) {
    if (!e || !e.target || e.target.tagName !== 'IMG' || hfMode || !isA4Preview()) return;
    schedulePaginationRecompute();
  }
  // Après chaque pagination : les blocs de premier niveau du moment (ProseMirror en remplace à chaque transaction), leur boîte entière (un rembourrage compte, la boîte du
  // contenu seule, par défaut, ne le voit pas), et les vérifications différées.
  const BORDER_BOX = { box: 'border-box' };
  function observeBlocks(tiptapEl) {
    reserveCheckTimers.forEach(clearTimeout);
    reserveCheckTimers = RESERVE_CHECKS_MS.map(ms => setTimeout(recomputeIfMoved, ms));
    if (!blocksObserver) return;
    blocksObserver.disconnect();
    Array.from(tiptapEl.children).forEach(child => blocksObserver.observe(child, BORDER_BOX));
  }
  function clearPaginationOverlay() {
    paginatedDoc = null;
    paginatedBlocks = [];
    renderedSheetLeft = null;
    bandsSheetLeft = null;
    if (paginationOverlayEl) paginationOverlayEl.innerHTML = '';
    ['top', 'bottom'].forEach(pos => {
      if (edgeZones[pos]) edgeZones[pos].remove();
      edgeZones[pos] = null;
    });
    removeCopiesLayer();
    removePapersLayer();
    lastPageLayout = null;
    lastBreaks = [];
    lastReserves = [];
    hoveredZoneEl = null;
    clearPageBreakMargins();
  }

  // Zones de marge cliquables (comme Google Docs ou Word) : un clic appelle enterHeaderFooterMode(zone, variant). Le début et la fin du document ont
  // un vrai espace dans le flux (`.v2-page-edge-spacer`, jamais enfant de `.tiptap`) ; les limites intermédiaires sont de purs overlays absolus dans
  // la marge réservée.
  function ensureEdgeZone(pageSheet, tiptapEl, pos) {
    if (edgeZones[pos]) return;
    const el = document.createElement('div');
    el.className = 'v2-page-edge-spacer v2-page-edge-' + pos + ' v2-hf-zone';
    pageSheet.insertBefore(el, pos === 'top' ? tiptapEl : tiptapEl.nextSibling);
    edgeZones[pos] = el;
  }
  // Bande cliquable d'une zone vide : le libellé « + Ajouter un en-tête » et un peu d'air. Rien n'étant imprimé, elle se pose dans la marge, à son
  // bord extérieur ; le reste de la marge garde son rôle de page (cliquer sous la dernière ligne place le curseur à la fin du texte au lieu d'ouvrir
  // le pied).
  const HF_EMPTY_STRIP_PX = 24;
  // Air sous le contenu d'une zone remplie : le bas de la bande cliquable.
  const HF_FILLED_PAD_PX = 8;
  // La boîte d'une zone est sa bande cliquable (celle que le survol teinte et qu'un clic ouvre), pas toute la marge : pour le haut, du bord de la
  // feuille jusque sous le contenu ; pour le bas, du dessous du texte jusque sous le contenu. Ses marges rendent à la page ce que le PDF y réserve
  // (`bandPx` : la bande placée sous la marge du haut ou au-dessus de la marge du bas, 0 sans contenu dans les deux variantes). Le padding de
  // `.tiptap` de ce côté reste : il porte les positions des images en calque. L'en-tête commence à la moitié de la marge du haut, le pied juste sous
  // le texte, là où le PDF les peint.
  function sizeHfZone(el, zone, hasContent, bandPx, word) {
    const mPx = PageLayout.getMarginsPx();
    const marginPx = zone === 'header' ? mPx.top : mPx.bottom;
    const band = bandPx || 0;
    let height;
    if (hasContent) {
      // Hauteur mesurée (en pixels de mise en page, hors zoom) : le contenu, sous la moitié de la marge pour l'en-tête, plus l'air du bas.
      el.style.height = 'auto';
      // « Comme Word » : le contenu de l'en-tête commence à sa distance du bord de la feuille, celui du pied finit à la sienne ; pas d'air en plus sous le contenu.
      el.style.paddingTop = zone === 'header' ? (word ? word.headerTopPx : marginPx / 2) + 'px' : '0';
      el.style.paddingBottom = (word ? 0 : HF_FILLED_PAD_PX) + 'px';
      height = el.offsetHeight;
    } else {
      height = Math.min(HF_EMPTY_STRIP_PX, marginPx + band);
      // Libellé au milieu de la bande (une ligne de texte fait 1,42 x 10,5 px).
      el.style.paddingTop = Math.max(0, (height - 15) / 2) + 'px';
      el.style.paddingBottom = '0';
    }
    el.style.height = height + 'px';
    if (zone === 'header') {
      // Avant `.tiptap`, collée au bord de la feuille : elle ne pèse dans la page que par la bande.
      el.style.marginTop = '0';
      el.style.marginBottom = (band - height) + 'px';
    } else {
      // Après `.tiptap`, dont le padding de bas de page (la marge) commence sous le texte. Remplie, ou quand une bande est réservée, la boîte démarre
      // sous le texte ; vide et sans bande, elle se pose au bord de la feuille, et la marge au-dessus d'elle reste de la page.
      const offsetBelowText = word && hasContent ? WordLayout.footerOffsetPx(word) : ((hasContent || band) ? 0 : marginPx - height);
      el.style.marginTop = (offsetBelowText - marginPx) + 'px';
      el.style.marginBottom = (band - (offsetBelowText - marginPx) - height) + 'px';
    }
  }
  function updateHfZone(el, html, pageNum, totalPages, zone, variant, ghostLabel, bandPx, word) {
    const resolved = html ? PageLayout.resolvePageNumberBadges(html, pageNum, totalPages) : '';
    const hasContent = hasZoneContent(resolved);
    el.classList.toggle('v2-hf-zone-empty', !hasContent);
    el.classList.toggle('v2-hf-zone-filled', hasContent);
    // Grisée (jamais retirée) : en mode e-mail, et, sur une page trop basse, tant que la zone est vide (cf. enterHeaderFooterMode).
    el.classList.toggle('v2-hf-locked', inEmailMode || (!hasContent && !PageLayout.fitsHeaderFooter()));
    Dom.setMarkup(el, hasContent
      ? '<div class="v2-hf-zone-body">' + resolved + '</div><span class="v2-hf-zone-pencil" aria-hidden="true"></span>'
      : '<span class="v2-hf-zone-ghost"><span aria-hidden="true">+</span> ' + ghostLabel + '</span>');
    sizeHfZone(el, zone, hasContent, bandPx, word);
    // Une image d'en-tête qui finit de se charger agrandit la boîte : les marges suivent, sinon le corps de la page glisserait de la différence.
    el.querySelectorAll('img').forEach(img => {
      if (!img.complete) img.addEventListener('load', () => { if (el.isConnected) sizeHfZone(el, zone, hasContent, bandPx, word); }, { once: true });
    });
    el.onclick = () => openZone(zone, variant, { page: pageNum, total: totalPages });
  }
  // Les espaceurs ne prennent jamais le clic (`pointer-events: none`, css/editor-v2.css) : ils recouvrent la marge de `.tiptap`, où une image en
  // calque (le triangle d'un coin de feuille, par exemple) doit rester atteignable. La zone sous le curseur se retrouve donc ici, pour un clic tombé
  // sur le padding de `.tiptap` ou sur le fond de la feuille seulement : une image, une ligne de texte ou une poignée gardent leur clic.
  function zoneUnderPointer(event) {
    // Bouton principal seulement : le menu contextuel d'un clic droit dans la marge n'ouvre rien.
    if (hfMode || inEmailMode || !editor || !editor.view || event.button) return null;
    const tiptapEl = editor.view.dom;
    if (event.target !== tiptapEl && event.target !== tiptapEl.parentElement) return null;
    const under = el => {
      if (!el || !el.isConnected || el.classList.contains('v2-hf-locked')) return false;
      const r = el.getBoundingClientRect();
      return event.clientX >= r.left && event.clientX < r.right && event.clientY >= r.top && event.clientY < r.bottom;
    };
    return [edgeZones.top, edgeZones.bottom].find(under) || null;
  }
  // Survol : l'espaceur ne le reçoit pas non plus, la classe tient lieu de :hover (mêmes règles, css/editor-v2.css).
  let hoveredZoneEl = null;
  function setHoveredZone(el) {
    if (hoveredZoneEl === el) return;
    if (hoveredZoneEl) hoveredZoneEl.classList.remove('v2-hf-zone-hover');
    hoveredZoneEl = el;
    if (el) el.classList.add('v2-hf-zone-hover');
    // Le curseur main que la zone donnait d'elle-même : posé sur la feuille (jamais sur `.tiptap`, dont ProseMirror garde les attributs).
    const sheet = editor && editor.view && editor.view.dom.parentElement;
    if (sheet) sheet.classList.toggle('v2-hf-zone-pointing', !!el);
  }
  let marginZonesWired = false;
  function wireMarginZones(container) {
    if (marginZonesWired) return;
    marginZonesWired = true;
    // En capture : le clic est pris avant ProseMirror, qui poserait sinon le curseur au début du document avant d'ouvrir la zone.
    container.addEventListener('mousedown', event => { if (zoneUnderPointer(event)) { event.preventDefault(); event.stopPropagation(); } }, true);
    container.addEventListener('click', event => {
      const el = zoneUnderPointer(event);
      if (!el) return;
      event.preventDefault(); event.stopPropagation();
      el.onclick();
    }, true);
    // Bouton enfoncé : on glisse une image ou on sélectionne du texte, la marge ne doit pas s'allumer au passage. L'invitation « + Ajouter un
    // en-tête » est la seule partie d'un espaceur à recevoir la souris : tant que le curseur est dessus, sa zone reste allumée.
    container.addEventListener('mousemove', event => {
      const own = event.target.closest && event.target.closest('.v2-page-edge-spacer');
      setHoveredZone(event.buttons ? null : (own || zoneUnderPointer(event)));
    });
    container.addEventListener('mouseleave', () => setHoveredZone(null));
  }
  // Repère de la couche de pagination (coutures, copies) : des pixels de mise en page depuis le coin du contenu défilant du conteneur, zoom de la
  // feuille compris. `x` et `y` y amènent un point de l'écran, `screenY` en revient : toutes les positions de page se lisent sur des rectangles,
  // jamais sur offsetTop (arrondi à l'entier).
  function layerCoords(container, zoom) {
    const r = container.getBoundingClientRect();
    return {
      x: v => (v - r.left - container.clientLeft + container.scrollLeft) / zoom,
      y: v => (v - r.top - container.clientTop + container.scrollTop) / zoom,
      screenY: v => v * zoom + r.top + container.clientTop - container.scrollTop,
    };
  }

  // Géométrie de page courante : en-tête et pied activés, avec la bande réservée toujours à pleine hauteur (PageLayout.HEADER_FOOTER_ZONE_PX) et
  // jamais à la hauteur rendue du contenu : le PDF réserve cette bande fixe dès qu'une zone a du contenu, et la mesurer ici décalerait tout le corps,
  // donc chaque image en calque, par rapport à l'export. Partagée par renderPaginationOverlay et computePageGridPosition : les deux doivent voir la
  // même page pour qu'une position capturée dans l'un vaille pour l'autre.
  function currentPageGeometry() {
    const enabled = !!headerFooterDraft.enabled;
    const differentFirstPage = enabled && !!headerFooterDraft.differentFirstPage;
    const headerHtml = enabled ? headerFooterDraft.header.default : null;
    const headerFirstHtml = differentFirstPage ? headerFooterDraft.header.first : null;
    const footerHtml = enabled ? headerFooterDraft.footer.default : null;
    const footerFirstHtml = differentFirstPage ? headerFooterDraft.footer.first : null;
    // Même test que pdf-export.js:resolveZone (du texte, une image, un tableau ou une ligne horizontale) sur les deux variantes : la hauteur rendue du contenu
    // ne compte pas, seule sa présence.
    const headerHasContent = enabled && (hasZoneContent(headerHtml) || hasZoneContent(headerFirstHtml));
    const footerHasContent = enabled && (hasZoneContent(footerHtml) || hasZoneContent(footerFirstHtml));
    const headerHeightPx = headerHasContent ? PageLayout.HEADER_FOOTER_ZONE_PX : 0;
    const footerHeightPx = footerHasContent ? PageLayout.HEADER_FOOTER_ZONE_PX : 0;
    // Les bandes que le PDF réserve sous la marge du haut et au-dessus de la marge du bas : sur toutes les pages dès qu'une variante a du contenu,
    // rien sinon.
    // Un document « comme Word » (js/word-layout.js) : l'en-tête et le pied sont dans la marge, la bande n'est que ce qui en dépasse et la zone a la hauteur de son contenu.
    const word = WordLayout.bands(enabled ? headerFooterDraft : null, () => schedulePaginationRecompute());
    const topExtraPx = word ? word.topExtraPx : (headerHeightPx ? headerHeightPx + PageLayout.HEADER_FOOTER_GAP_PX : 0);
    const bottomExtraPx = word ? word.bottomExtraPx : (footerHeightPx ? footerHeightPx + PageLayout.HEADER_FOOTER_GAP_PX : 0);
    // Un document « comme Word » donne à la première page ses propres bandes quand « première page différente » est cochée : son en-tête et son pied (plus hauts ou plus bas, ou absents) changent la place de son corps.
    const firstTopExtraPx = word ? word.first.topExtraPx : topExtraPx;
    const firstBottomExtraPx = word ? word.first.bottomExtraPx : bottomExtraPx;
    const capacityFor = (topPx, bottomPx) => () => {
      const mPx = PageLayout.getMarginsPx();
      return Math.max(50, PageLayout.getPageSizePx().height - mPx.top - mPx.bottom - topPx - bottomPx);
    };
    const capacity = capacityFor(topExtraPx, bottomExtraPx);
    const firstCapacity = capacityFor(firstTopExtraPx, firstBottomExtraPx);
    const pageContentHeightPx = capacity();
    const firstPageContentHeightPx = firstCapacity();
    // La place du corps d'une page du sens `sense` (une page tournée, js/page-section-view.js) : la même bande réservée, la page dans l'autre sens ; `first` : celle de la première page.
    const capacityOf = (sense, first) => PageLayout.withOrientation(sense, first ? firstCapacity : capacity);
    return { enabled, differentFirstPage, headerForPage: n => (n === 1 && differentFirstPage) ? headerFirstHtml : headerHtml, footerForPage: n => (n === 1 && differentFirstPage) ? footerFirstHtml : footerHtml, pageContentHeightPx, firstPageContentHeightPx, capacityOf, topBandPx: topExtraPx, bottomBandPx: bottomExtraPx, firstTopBandPx: firstTopExtraPx, firstBottomBandPx: firstBottomExtraPx, word };
  }

  // Ancêtre direct de .tiptap qui contient `el` : computePageBreaks ne regarde jamais plus profond qu'un enfant direct (une zone 2 colonnes ou un
  // tableau compte pour UN bloc).
  function topLevelAncestorIn(tiptapEl, el) {
    let cur = el;
    while (cur && cur.parentElement !== tiptapEl) cur = cur.parentElement;
    return cur;
  }

  // La page d'une image est celle où se trouve son bord haut, pas celle du paragraphe qui la porte : tirée de la page 1 sur la page 2, elle garde son
  // paragraphe sur la page 1 et sa grille dirait « page 1 » hors de la feuille. Les feuilles ont une place fixe (k hauteurs de feuille plus les
  // gouttières) ; dans une gouttière, l'image est de la page suivante, que clampToPageEdge ramène à son bord. Rend l'index de la page et le haut de
  // son corps, en pixels écran.
  function pageStartFromLayout(elTop, zoom) {
    const pages = lastPageLayout.pages;
    const lc = layerCoords(editorContainer(), zoom);
    const pageH = PageLayout.getPageSizePx().height;
    const y = lc.y(elTop);
    // Des pages de sens différents ont chacune leur bas (`bottom`, posé par layoutPaginationSeams) et leur écart au bord de la feuille (`gap`).
    let pageIndex = pages.findIndex(page => y < (page.bottom != null ? page.bottom : page.top + pageH));
    if (pageIndex < 0) pageIndex = pages.length - 1;
    return { pageIndex, pageStartTop: lc.screenY(pages[pageIndex].bodyTop), gapPx: pages[pageIndex].gap || 0 };
  }

  // Édition d'en-tête ou de pied : pas de mise en page mesurée, la page est celle du bloc qui porte l'élément, lue sur les coupures du fragment.
  // `firstPageTop` : haut du corps de la première page, en pixels écran.
  // Le rang, parmi les lignes du tableau que `wrapper` enveloppe, de la ligne qui contient `el` (-1 s'il n'est dans aucune) : un élément dans un tableau coupé entre deux lignes est sur la page de sa ligne.
  function rowRankOf(wrapper, el) {
    const rows = TablePageCut.rowsOf(wrapper.querySelector(':scope > table'));
    let row = el.closest('tr');
    while (rows && row && rows.indexOf(row) < 0) row = row.parentElement && row.parentElement.closest('tr');
    return rows && row ? rows.indexOf(row) : -1;
  }
  // Le rang, parmi les éléments de la liste `list`, de celui qui contient `el` (-1 s'il n'est dans aucun) : un élément dans une liste coupée entre deux éléments est sur la page de son élément.
  // Un élément d'un paragraphe coupé entre deux lignes (brk.lineCut) est sur la page d'après quand il vient après la position de la coupure.
  function followsLineCut(brk, el) {
    if (brk.lineCut.pos == null) return false;
    try { return editor.view.posAtDOM(el, 0) >= brk.lineCut.pos; } catch (e) { return false; }
  }
  // Un élément d'une ligne de tableau coupée entre deux lignes de texte (brk.rowCut) est sur la page d'après quand sa ligne vient après celle qu'on coupe, ou quand il est dans une case qui continue sur la page d'après
  // et vient après la position de son espaceur ; une case qui finit sur la page qui finit n'a rien sur la suivante.
  function followsRowCut(brk, el) {
    const rank = rowRankOf(brk.afterEl, el);
    if (rank !== brk.rowCut.rowIndex) return rank > brk.rowCut.rowIndex;
    const row = (TablePageCut.rowsOf(brk.afterEl.querySelector(':scope > table')) || [])[rank];
    let cell = el.closest('td, th');
    while (cell && cell.parentElement !== row) cell = cell.parentElement && cell.parentElement.closest('td, th');
    if (!row || !cell) return false;
    const entry = brk.rowCut.cells.find(item => item.cell === Array.from(row.children).indexOf(cell));
    if (!entry || entry.pos == null) return false;
    try { return editor.view.posAtDOM(el, 0) >= entry.pos; } catch (e) { return false; }
  }
  function itemRankOf(list, el) {
    const items = TablePageCut.listItemsOf(list);
    let item = el.closest('li');
    while (items && item && items.indexOf(item) < 0) item = item.parentElement && item.parentElement.closest('li');
    return items && item ? items.indexOf(item) : -1;
  }
  function pageStartFromBreaks(tiptapEl, topLevelEl, el, pageContentHeightPx, zoom, firstPageTop, capacityOf, firstPageHeightPx) {
    const breaks = computePageBreaks(tiptapEl, pageContentHeightPx, capacityOf, firstPageHeightPx);
    const children = Array.from(tiptapEl.children);
    const elIdx = children.indexOf(topLevelEl);
    // Un élément dans un tableau coupé entre deux lignes est sur la page de sa ligne : rang de la ligne parmi celles du tableau, -1 s'il n'est dans
    // aucune.
    const rowRankIn = (wrapper) => rowRankOf(wrapper, el);
    let pageIndex = 0;
    let lastBreak = null;
    for (const brk of breaks) {
      const afterIdx = children.indexOf(brk.afterEl);
      if (elIdx > afterIdx || (brk.rowIndex != null && elIdx === afterIdx && rowRankIn(brk.afterEl) >= brk.rowIndex) || (brk.itemIndex != null && elIdx === afterIdx && itemRankOf(brk.afterEl, el) >= brk.itemIndex) || (brk.lineCut && elIdx === afterIdx && followsLineCut(brk, el)) || (brk.rowCut && elIdx === afterIdx && followsRowCut(brk, el))) { pageIndex++; lastBreak = brk; } else break;
    }
    let pageStartTop = firstPageTop;
    if (lastBreak && lastBreak.rowIndex != null) {
      // La page commence à la ligne qui l'ouvre, sous la couture : haut de la ligne plus ce que la règle de coupure lui a ajouté (computePageBreaks
      // mesure feuille posée et ne le compte pas ; renderPaginationOverlay vient de la poser, ou de la retirer : la ligne n'a alors rien reçu).
      const row = (TablePageCut.rowsOf(lastBreak.afterEl.querySelector(':scope > table')) || [])[lastBreak.rowIndex];
      if (row) pageStartTop = row.getBoundingClientRect().top + (appliedRowPad.get(row) || 0) * zoom;
    } else if (lastBreak && lastBreak.lineCut) {
      // La page commence sous l'espaceur de la coupure : la ligne qui l'ouvre est à son bas.
      spacerEntriesOf(breaks);
      const spacer = LineCut.spacersIn(tiptapEl)[lastBreak.lineCut.rank];
      pageStartTop = spacer && spacer.style.display === 'block' ? spacer.getBoundingClientRect().bottom : lastBreak.afterEl.getBoundingClientRect().bottom;
    } else if (lastBreak && lastBreak.itemIndex != null) {
      // La page commence à l'élément qui l'ouvre : son haut, la marge que la règle de coupure lui a ajoutée comprise (la couture est au-dessus d'elle, sous la marge).
      const item = (TablePageCut.listItemsOf(lastBreak.afterEl) || [])[lastBreak.itemIndex];
      if (item) pageStartTop = item.getBoundingClientRect().top;
    } else if (lastBreak) {
      // Le margin-bottom de coupure est déjà dans le DOM (ensurePaginationMarginStyle) : le frère suivant est déjà poussé au début de la page
      // suivante.
      const nextSibling = lastBreak.afterEl.nextElementSibling;
      pageStartTop = nextSibling ? nextSibling.getBoundingClientRect().top : lastBreak.afterEl.getBoundingClientRect().bottom;
    }
    return { pageIndex, pageStartTop };
  }

  // Une image en calque tirée au-delà du bord physique de la page donnerait une position exportée négative (marge plus grille) : coupée dans le PDF
  // alors que le navigateur l'affiche en entier. Elle est donc repoussée dans le DOM réel jusqu'à ce bord, le seul point commun aux appelants, qui
  // relisent ensuite offsetLeft/offsetTop pour le left/top à enregistrer. Le bord est à -marge du coin imprimable (marges asymétriques comprises),
  // plus la bande de l'en-tête en haut : le PDF la compte dans la marge du haut de chaque page. Rend la position corrigée, en points, et si l'élément
  // a bougé.
  function clampToPageEdge(el, leftPt, topPt, topBandPx) {
    const margins = PageLayout.getMarginsPt();
    const minLeftPt = -margins.left;
    const minTopPt = -(margins.top + topBandPx / PT_TO_PX);
    const clampDeltaLeftPt = leftPt < minLeftPt ? minLeftPt - leftPt : 0;
    const clampDeltaTopPt = topPt < minTopPt ? minTopPt - topPt : 0;
    const moved = !!(clampDeltaLeftPt || clampDeltaTopPt);
    if (moved) {
      const curLeftPx = parseFloat(el.style.left) || 0;
      const curTopPx = parseFloat(el.style.top) || 0;
      el.style.left = (curLeftPx + clampDeltaLeftPt * PT_TO_PX) + 'px';
      el.style.top = (curTopPx + clampDeltaTopPt * PT_TO_PX) + 'px';
    }
    return { moved, pageLeftPt: leftPt + clampDeltaLeftPt, pageTopPt: topPt + clampDeltaTopPt };
  }

  // La pagination se repose à la première mesure d'une passe (`pass`, cf. computePageGridPosition), puis après une image repoussée.
  function syncPaginationFor(pass) {
    if (pass && pass.synced) return;
    renderPaginationOverlay();
    if (pass) pass.synced = true;
  }
  // Un remplissage lu par getComputedStyle, en pixels de mise en page (0 quand il n'est pas chiffré).
  const paddingPx = (computedStyle, side) => parseFloat(computedStyle[side]) || 0;
  const roundPt = pt => Math.round(pt * 10000) / 10000;
  // Position d'un élément sur la grille de page : index de page et décalage en points depuis le coin haut gauche imprimable de cette page, lus sur le
  // DOM mis en page (jamais reconstruits), ce qui permet à pdf-export.js de placer l'image au même endroit. `null` sans Aperçu A4, éditeur masqué
  // (Lecture : tous les rectangles valent 0) ou élément hors de .tiptap. Repousse `el` jusqu'au bord physique de la page s'il en sort
  // (clampToPageEdge). `pass` (facultatif) : objet partagé par les mesures d'une même passe sur plusieurs images. La pagination n'est reposée qu'à la
  // première, puis après une image repoussée : mesurer ne change rien, et une pagination par image rendrait la passe quadratique.
  function computePageGridPosition(el, pass) {
    const tiptapEl = editor && editor.view && editor.view.dom;
    if (!tiptapEl || !el || !isA4Preview() || !tiptapShowsLayout(tiptapEl)) return null;
    const topLevelEl = topLevelAncestorIn(tiptapEl, el);
    if (!topLevelEl) return null;
    // Marges de coupure remises à jour d'abord : une règle laissée par un calcul précédent (contenu ou en-tête différents) gonflerait la hauteur d'un
    // bloc et déclencherait des coupures trop tôt.
    syncPaginationFor(pass);
    const { pageContentHeightPx, firstPageContentHeightPx, topBandPx, firstTopBandPx, capacityOf } = currentPageGeometry();
    const tiptapRect = tiptapEl.getBoundingClientRect();
    const cs = getComputedStyle(tiptapEl);
    // Les rectangles sont en pixels écran, le remplissage en pixels de mise en page : à ~700 px la feuille est réduite, le remplissage se multiplie
    // par son zoom.
    const zoom = layoutZoom(tiptapEl);
    const elRect = el.getBoundingClientRect();
    const { pageIndex, pageStartTop, gapPx } = lastPageLayout && lastPageLayout.pages.length
      ? pageStartFromLayout(elRect.top, zoom)
      : pageStartFromBreaks(tiptapEl, topLevelEl, el, pageContentHeightPx, zoom, tiptapRect.top + paddingPx(cs, 'paddingTop') * zoom, capacityOf, firstPageContentHeightPx);
    // Le bord gauche de la page : la marge de `.tiptap`, plus l'écart d'une page plus étroite que la feuille (js/page-section-view.js).
    const pageStartLeft = tiptapRect.left + (paddingPx(cs, 'paddingLeft') + (gapPx || 0)) * zoom;
    // Écarts en pixels écran : à ramener en pixels de mise en page avant la conversion en points.
    const rawLeftPt = ((elRect.left - pageStartLeft) / zoom) / PT_TO_PX;
    const rawTopPt = ((elRect.top - pageStartTop) / zoom) / PT_TO_PX;
    const edge = clampToPageEdge(el, rawLeftPt, rawTopPt, pageIndex === 0 ? firstTopBandPx : topBandPx);
    if (edge.moved && pass) pass.synced = false;
    // Au dix-millième de point (soit 0,00013 px) : la position de la feuille dans le panneau, centrée, ajoute au calcul un bruit de 1e-14 qui changerait le HTML enregistré d'un
    // panneau à l'autre.
    return { pageIndex, pageLeftPt: roundPt(edge.pageLeftPt), pageTopPt: roundPt(edge.pageTopPt) };
  }

  // Les images en calque dont les attributs passent `keep`, avec leur position dans le document.
  function layeredImages(keep) {
    const found = [];
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === 'editorImage' && node.attrs.layer !== 'normal' && keep(node.attrs)) found.push({ pos, attrs: node.attrs });
    });
    return found;
  }

  // Les attributs de chaque image de `images` recalés sur sa grille de page, `extra(dom)` ajoutant ce qui se lit sur le DOM après la mesure. Toutes
  // les mesures d'abord, la transaction ensuite (elle pourrait redessiner un nœud pendant qu'on mesure le suivant), sur une seule mise en page pour
  // toute la passe (`pass` de computePageGridPosition). Elles se prennent sur la page à l'échelle 1 (EditorCore.pageScale) : ce qui s'enregistre ne doit pas changer d'un
  // pixel avec la taille du panneau. La pagination qu'elle a posée à cette échelle se refait ensuite à celle de l'écran.
  function regridImages(images, extra) {
    if (!images.length) return [];
    const pass = {};
    const patches = [];
    const page = EditorCore.pageScale(editor);
    try {
      page.measure(() => images.forEach(({ pos, attrs }) => {
        const dom = editor.view.nodeDOM(pos);
        const grid = dom && computePageGridPosition(dom, pass);
        if (grid) patches.push({ pos, attrs: Object.assign({}, attrs, grid, extra && extra(dom)) });
      }));
    } finally {
      if (page.close()) renderPaginationOverlay();
    }
    return patches;
  }

  // Une seule transaction pour tous les correctifs d'une passe, hors historique et hors suivi des modifications : ces passes ne sont pas une
  // modification de la personne (suivie, la bibliothèque en ferait une suppression plus une insertion, et chaque passe ajouterait une copie en
  // suggestion). La sélection n'est pas touchée. Rend true si le document a changé.
  function applyImagePatches(patches) {
    if (!patches.length) return false;
    const tr = editor.state.tr;
    patches.forEach(p => tr.setNodeMarkup(p.pos, undefined, p.attrs));
    tr.setMeta('addToHistory', false);
    TrackChanges.skipTracking(tr);
    editor.view.dispatch(tr);
    return true;
  }

  // Migration silencieuse : une image en calque posée avant la grille de page n'a que left/top, que pdf-export.js ne sait lire qu'en les prenant pour
  // une distance au paragraphe hôte, faux dès que l'image a été glissée ailleurs. Sa grille est capturée dès que le document est chargé en Aperçu A4,
  // sans geste de la personne. Un modèle chargé pendant que l'éditeur est masqué (Lecture) n'a rien de mesurable : il garde ses images sans grille et
  // la passe est rejouée au retour de l'éditeur (Editor.refreshLayout) ; mesurée masquée, l'image recevrait -marge/-marge et cette position
  // s'enregistrerait pour de bon (pageIndex n'étant plus nul).
  function migrateLegacyImagePositions() {
    noteLoadedAnchors();
    // En édition d'en-tête/pied, le document affiché est le fragment, pas le corps du modèle.
    if (!editor || !isA4Preview() || hfMode || !tiptapShowsLayout(editor.view.dom)) return false;
    // Une image d'un Word qui porte encore son repère (`wordAnchor`) n'a pas de position de page à prendre : ses `left` / `top` sont ceux du fichier, la mise en page de Word les remplace (settleImportedAnchors).
    return applyImagePatches(regridImages(layeredImages(a => a.pageIndex == null && a.left != null && !a.wordAnchor)));
  }

  // Après un changement d'orientation ou de format, la page change de hauteur : la grille de chaque image en calque, lue par le PDF et le Word, est
  // recapturée, sinon l'export la place sur une page que l'éditeur ne lui montre plus. Même mesure que migrateLegacyImagePositions, pour les images
  // qui ont déjà une grille ; left/top suivent la position que computePageGridPosition a pu corriger. Rend true si le document a changé.
  function recaptureLayeredImageGrids() {
    if (!editor || !isA4Preview()) return false;
    const images = layeredImages(a => a.pageIndex != null);
    return applyImagePatches(regridImages(images, dom => ({ left: Math.round(dom.offsetLeft - PageSectionView.layerGapAt(dom)), top: Math.round(dom.offsetTop) })));
  }

  // Les feuilles ont leur taille réelle : le haut du corps d'une page 2, 3... n'est plus là où l'ancienne mise en page compacte le posait. Une image
  // en calque d'un modèle enregistré avant garde son `top` d'alors, alors que sa grille (lue par le PDF et le Word) dit « tant de points depuis le
  // haut du corps de sa page » : au chargement, son `top` se relit sur la grille. Rien ne change pour un modèle enregistré depuis (l'écart toléré
  // couvre l'arrondi), pour la page 1, ni pour une image dans un tableau ou une colonne (autre repère que `.tiptap`). Rend true si le document a
  // changé. Sans mise en page mesurable (éditeur masqué par la Lecture, Aperçu A4 décoché) elle reste « en attente » : `{ onlyIfPending: true }` la
  // rejoue quand l'éditeur en a une.
  let reconcilePending = false;
  function reconcileLayerImagesWithGrid(opts) {
    if (opts && opts.onlyIfPending && !reconcilePending) return false;
    const tiptapEl = editor && editor.view && editor.view.dom;
    if (!tiptapEl || hfMode || !isA4Preview() || !tiptapShowsLayout(tiptapEl)) { reconcilePending = true; return false; }
    reconcilePending = false;
    const images = layeredImages(a => a.pageIndex >= 1 && a.pageTopPt != null);
    // `layoutFresh` : l'appelant vient de poser la pagination et rien ne l'a changée depuis, la refaire rendrait exactement la même.
    if (!images.length) {
      if (!(opts && opts.layoutFresh)) renderPaginationOverlay();
      return false;
    }
    // `verdictOf` : le texte que l'appelant vient de charger (Editor.setHTML, le seul à le dire). S'il a déjà été relu avec la même page, le même en-tête et pied, la même version de l'app et le même
    // navigateur, sans rien trouver à corriger (layerCheckKeep plus bas), la fenêtre à l'échelle 1 n'a rien à y changer : on passe comme pour un texte sans image en calque.
    const signature = opts && typeof opts.verdictOf === 'string' ? layerCheckSignature(opts.verdictOf) : null;
    if (signature && layerCheckHolds(signature)) {
      if (!opts.layoutFresh) renderPaginationOverlay();
      return false;
    }
    // Le `top` qui s'enregistre se lit sur la pagination de la page à l'échelle 1 (EditorCore.pageScale), refaite pour cela : la même à toutes les tailles de panneau. Celle de
    // l'écran la remplace ensuite.
    const patches = [];
    let measured = false;   // la page avait une mise en page, et chaque image qu'elle devait comparer a trouvé sa page et son élément
    const scale = EditorCore.pageScale(editor);
    try {
      scale.measure(() => {
        renderPaginationOverlay();
        if (!lastPageLayout) return;
        measured = true;
        images.forEach(({ pos, attrs }) => {
          const page = lastPageLayout.pages[attrs.pageIndex];
          const dom = editor.view.nodeDOM(pos);
          if (!page || !dom) { measured = false; return; }
          if (dom.offsetParent !== tiptapEl) return;
          const wantedTop = Math.round(page.bodyTop - lastPageLayout.tiptapTop + attrs.pageTopPt * PT_TO_PX);
          if (Math.abs(wantedTop - (attrs.top || 0)) <= 1.5) return;
          patches.push({ pos, attrs: Object.assign({}, attrs, { top: wantedTop }) });
        });
      });
    } finally {
      if (scale.close()) renderPaginationOverlay();
    }
    const changed = applyImagePatches(patches);
    if (signature && measured && !changed) layerCheckKeep(signature);
    return changed;
  }

  // Les images flottantes d'un fichier Word (`wp:anchor` sans habillage, importées en calques : js/docx-import.js) portent LEUR repère de Word (`wordAnchor`, `data-word-anchor` : { h, v : { rel, off | align } en px de mise
  // en page ; width, height }) et prennent leur place de Word dès que le document est posé et mis en page : le repère que Word donne (la page, la marge, la colonne, le paragraphe...) se lit sur la page où est le
  // paragraphe qui porte l'image, comme Word (`wp:anchor` suit son paragraphe). Le calque reçoit sa grille de page (le PDF et le Word la lisent) et son `left` / `top`, hors historique, et perd son repère. Le repère
  // voyage avec l'image (et non dans une liste à part) : un fichier importé en coulisse (consigne GFS 111, jamais affiché), inséré dans un document ouvert, ou importé quand rien ne se mesure se pose à sa
  // première mise en page, par le chemin qui l'ouvre. Rend true si le document a changé.
  function settleImportedAnchors() {
    if (!editor || hfMode) return false;
    if (!wordAnchoredImages().length) { anchorsWaiting = false; return false; }
    // Le document importé alors que la Lecture cache l'éditeur : il s'ouvre le temps de la mesure (même tour de boucle, rien ne s'affiche) ; sans cela les images gardaient les `left` / `top` bruts du fichier,
    // la Lecture les montrait en haut de la page 1, et le retour à l'éditeur en prenait la grille telle quelle (migrateLegacyImagePositions : l'écart de Word s'enregistrait pour de bon).
    const closeEditor = openHiddenEditor();
    try {
      // Sans page à mesurer (aperçu éteint, en-tête ou pied en cours d'écriture) les repères attendent : la pagination qui suit le retour de la page les pose (settleWordAnchorsSoon).
      if (!isA4Preview() || !tiptapShowsLayout(editor.view.dom)) { anchorsWaiting = true; return false; }
      const placed = placeImportedAnchors(wordAnchoredImages());
      // Trois essais au plus quand la mesure ne pose rien (pas de mise en page encore) : sans cela elle se rejouerait à chaque pagination.
      anchorTries = placed ? 0 : anchorTries + 1;
      anchorsWaiting = !placed && anchorTries < ANCHOR_TRIES;
      return placed;
    } finally {
      if (closeEditor) closeEditor();
    }
  }
  // Les images qui attendent leur place de Word : { pos, attrs, spec }. Un repère illisible n'attend pas : l'image le perd sans bouger (placeImportedAnchors).
  function wordAnchoredImages() {
    return layeredImages(attrs => !!attrs.wordAnchor).map(({ pos, attrs }) => {
      let spec = null;
      try { spec = JSON.parse(attrs.wordAnchor); } catch (e) { spec = null; }
      return { pos, attrs, spec: spec && spec.h && spec.v ? spec : null };
    });
  }
  let anchorsWaiting = false;
  let anchorTries = 0;
  let anchorTimer = null;
  const ANCHOR_TRIES = 3;
  // Des repères attendent (un document chargé qui en porte, une pose sans page à mesurer) : elle se rejoue juste après la pagination suivante, jamais pendant (la mesure de la pose repagine). Rien à payer quand rien n'attend.
  function settleWordAnchorsSoon() {
    if (!anchorsWaiting || anchorTimer) return;
    anchorTimer = setTimeout(() => {
      anchorTimer = null;
      if (settleImportedAnchors()) anchorsPlacedListeners.forEach((fn) => { try { fn(); } catch (e) { console.warn('[HeaderFooterPreview] abonné à la pose des images en échec', e); } });
    }, 0);
  }
  // Un document chargé : ses images qui portent un repère de Word attendent la première pagination d'après son en-tête et ses marges (la pose ne se fait pas pendant `setHTML`, où l'en-tête est encore celui du document d'avant).
  function noteLoadedAnchors() {
    if (!editor || hfMode) return;   // en édition d'en-tête ou de pied, l'éditeur montre le fragment : le corps du modèle et ses repères en attente restent ce qu'ils étaient
    anchorTries = 0;
    anchorsWaiting = wordAnchoredImages().length > 0;
    settleWordAnchorsSoon();   // après la fin du chargement (en-tête et marges posés) ; l'éditeur caché ne se pagine pas : aucune pagination ne la déclencherait
  }
  // `fn()` quand des images ont pris leur place de Word après coup (hors de l'ouverture elle-même) : la Lecture, déjà dessinée avec leurs positions brutes, se redessine (js/main.js).
  const anchorsPlacedListeners = new Set();
  function onAnchorsPlaced(fn) { anchorsPlacedListeners.add(fn); return () => anchorsPlacedListeners.delete(fn); }
  // L'éditeur caché par la Lecture (`display: none` posé par js/main.js:syncEditorVisibilityForMode) s'ouvre ; rend de quoi le refermer, ou null quand il n'y avait rien à ouvrir.
  function openHiddenEditor() {
    const container = editorContainer();
    if (!container || container.style.display !== 'none' || !editor || !isA4Preview()) return null;
    container.style.display = 'block';
    return () => { container.style.display = 'none'; };
  }

  function placeImportedAnchors(images) {
    const pass = {};
    const patches = [];
    const scale = EditorCore.pageScale(editor);
    try {
      scale.measure(() => {
        renderPaginationOverlay();
        if (!lastPageLayout) return;
        const margins = PageLayout.getMarginsPx();
        const sheet = PageLayout.getPageSizePx();
        const textWidth = sheet.width - margins.left - margins.right;
        const textHeight = sheet.height - margins.top - margins.bottom;
        const spansH = { page: { from: 0, size: sheet.width }, margin: { from: margins.left, size: textWidth }, column: { from: margins.left, size: textWidth }, leftMargin: { from: 0, size: margins.left }, rightMargin: { from: sheet.width - margins.right, size: margins.right } };
        const along = (spec, spans, size, fallback) => {
          const span = spans[spec.rel] || spans[fallback];
          if (!span) return null;
          if (spec.align) return spec.align === 'center' ? span.from + (span.size - size) / 2 : (spec.align === 'right' || spec.align === 'bottom') ? span.from + span.size - size : span.from;
          return span.from + spec.off;
        };
        images.forEach(({ pos, attrs, spec }) => {
          if (!spec) { patches.push({ pos, attrs: Object.assign({}, attrs, { wordAnchor: null }) }); return; }
          const $pos = editor.state.doc.resolve(pos);
          const host = $pos.depth > 0 ? editor.view.nodeDOM($pos.before($pos.depth)) : null;
          const grid = host && computePageGridPosition(host, pass);
          if (!grid || !spec || !spec.h || !spec.v) return;
          const page = lastPageLayout.pages[grid.pageIndex];
          if (!page) return;
          // Le haut du corps de la page (la marge du haut, plus la bande de son en-tête quand elle en a une : celle de la première page n'est pas celle des autres) depuis le haut de la feuille, d'où la grille compte,
          // puis le haut du paragraphe.
          const origin = page.bodyTop - page.top;
          const paragraphTop = origin + grid.pageTopPt * PT_TO_PX;
          const spansV = { page: { from: 0, size: sheet.height }, margin: { from: margins.top, size: textHeight }, topMargin: { from: 0, size: margins.top }, bottomMargin: { from: sheet.height - margins.bottom, size: margins.bottom }, paragraph: { from: paragraphTop, size: 0 }, line: { from: paragraphTop, size: 0 } };
          const x = along(spec.h, spansH, spec.width, 'margin');
          const y = along(spec.v, spansV, spec.height, 'paragraph');
          if (x === null || y === null) return;
          const leftPt = (x - margins.left) / PT_TO_PX;
          const topPt = (y - origin) / PT_TO_PX;
          // Un calque dans une case de tableau (la case est `position: relative`) se compte depuis le coin de SA case, non depuis celui du texte : on retranche la place de la case dans le texte.
          const wrapper = editor.view.nodeDOM(pos);
          const holder = wrapper && wrapper.offsetParent;
          let shiftX = 0;
          let shiftY = 0;
          if (holder && holder !== editor.view.dom) {
            const zoom = layoutZoom(editor.view.dom);
            const rootRect = editor.view.dom.getBoundingClientRect();
            const holderRect = holder.getBoundingClientRect();
            shiftX = (holderRect.left - rootRect.left) / zoom + holder.clientLeft;
            shiftY = (holderRect.top - rootRect.top) / zoom + holder.clientTop;
          }
          const left = Math.round(margins.left + leftPt * PT_TO_PX - shiftX);
          const top = Math.round(page.bodyTop - lastPageLayout.tiptapTop + topPt * PT_TO_PX - shiftY);
          // Une image répétée que Word cale à droite ou au centre garde ce bord : sur une page d'une autre largeur (une section paysage) ses copies le suivent (PageLayer.anchorShift).
          const anchor = attrs.repeat && (spec.h.anchor === 'right' || spec.h.anchor === 'center') ? spec.h.anchor : null;
          patches.push({ pos, attrs: Object.assign({}, attrs, { left, top, pageIndex: grid.pageIndex, pageLeftPt: roundPt(leftPt), pageTopPt: roundPt(topPt), pageAnchor: anchor, wordAnchor: null }) });
        });
      });
    } finally {
      if (scale.close()) renderPaginationOverlay();
    }
    return applyImagePatches(patches);
  }

  // Le verdict de cette relecture, gardé par personne (PersonStore : `pp_layer_checks`, une courte liste de signatures, jamais le contenu d'un modèle ; chez GFS, l'espace de l'app). La signature est celle
  // de tout ce dont la mesure dépend : le texte chargé, la page du modèle (PageLayout.snapshot), son en-tête et son pied, les versions de tous les fichiers de js/ et css/ de la page (une version de l'app
  // qui met la page autrement fait relire), la densité de l'écran et le navigateur. Un verdict n'est gardé que si la mesure a eu lieu en entier et n'a rien corrigé ; absent, illisible ou refusé par le
  // stockage : on mesure comme avant.
  const LAYER_CHECKS_KEY = 'pp_layer_checks';
  const LAYER_CHECKS_MAX = 40;
  let appVersions = null;
  const layerCheckSignature = (text) => {
    if (appVersions === null) {
      appVersions = Array.from(document.querySelectorAll('script[src], link[rel="stylesheet"][href]')).map(el => el.getAttribute('src') || el.getAttribute('href')).filter(url => /^(\.\/)?(js|css)\//.test(url)).join(' ');
    }
    let hashLow = 0x811c9dc5;
    let hashHigh = 0x9e3779b9;
    let length = 0;
    [text, JSON.stringify(PageLayout.snapshot()), JSON.stringify(headerFooterDraft), appVersions, String(window.devicePixelRatio), navigator.userAgent].forEach((part) => {
      for (let i = 0; i < part.length; i += 1) {
        const code = part.charCodeAt(i);
        hashLow = Math.imul(hashLow ^ code, 16777619);
        hashHigh = Math.imul(hashHigh ^ code, 2654435761) ^ (hashHigh >>> 15);
      }
      hashLow = Math.imul(hashLow ^ 0x1f, 16777619);   // la frontière entre deux parties
      hashHigh = Math.imul(hashHigh ^ 0x1f, 2654435761) ^ (hashHigh >>> 15);
      length += part.length;
    });
    return (hashLow >>> 0).toString(36) + '.' + (hashHigh >>> 0).toString(36) + '.' + length.toString(36);
  };
  function layerChecks() {
    if (typeof PersonStore === 'undefined') return [];
    try {
      const list = JSON.parse(PersonStore.get(LAYER_CHECKS_KEY) || '[]');
      return Array.isArray(list) ? list.filter(item => typeof item === 'string') : [];
    } catch (e) { return []; }
  }
  const layerCheckHolds = signature => layerChecks().includes(signature);
  function layerCheckKeep(signature) {
    if (typeof PersonStore === 'undefined') return;
    const list = layerChecks().filter(item => item !== signature);
    list.push(signature);
    PersonStore.set(LAYER_CHECKS_KEY, JSON.stringify(list.slice(-LAYER_CHECKS_MAX)));
  }

  // Une couture rejoue ce qui sépare deux feuilles physiques, à leur vraie taille : le bas de la page qui finit (sa marge du bas et la bande de son
  // pied, `foot`, le pied juste sous le texte), la gouttière du plan de travail, puis le haut de la page qui commence (la bande de son en-tête et sa
  // marge du haut, `head`, l'en-tête à la moitié de la marge). Les deux zones sont transparentes : la feuille (`.v2-page-sheet`) est blanche, et ce
  // qu'on peint dessus, l'image d'un coin répétée sur chaque page, doit passer à travers. Seuls la gouttière et les zones prennent la souris.
  // Une feuille de pages de largeurs différentes (js/page-section-view.js) : le bas de la page qui finit et le haut de celle qui commence ont chacun la largeur de SA page, centrée sur la feuille
  // (`footBox` et `headBox` : { gap, width }, en pixels de mise en page) ; la gouttière, elle, garde toute la largeur.
  const placeInBox = (el, box) => {
    if (!box) return;
    el.style.marginLeft = box.gap + 'px';
    el.style.width = box.width + 'px';
  };
  function buildSeam(opts) {
    const { footerText, headerText, pageEnding, pageStarting, totalPages, differentFirstPage, footAreaPx, headAreaPx, topMarginPx, footBox, headBox, word } = opts;
    const seam = document.createElement('div');
    seam.className = 'v2-page-band ' + ((!footerText && !headerText) ? 'v2-page-break-line' : 'v2-page-seam');
    const foot = document.createElement('div');
    foot.className = 'v2-page-seam-foot';
    foot.style.height = footAreaPx + 'px';
    placeInBox(foot, footBox);
    if (footerText) {
      const footer = document.createElement('div');
      footer.className = 'v2-page-band-footer v2-hf-zone v2-hf-zone-filled' + (inEmailMode ? ' v2-hf-locked' : '');
      Dom.setMarkup(footer, PageLayout.resolvePageNumberBadges(footerText, pageEnding, totalPages));
      footer.style.paddingTop = (word ? WordLayout.footerOffsetPx(word) : 0) + 'px';
      footer.style.maxHeight = footAreaPx + 'px';
      footer.onclick = () => openZone('footer', (pageEnding === 1 && differentFirstPage) ? 'first' : 'default', { page: pageEnding, total: totalPages });
      foot.appendChild(footer);
    }
    const divider = document.createElement('div');
    divider.className = 'v2-page-seam-divider';
    if (!footerText && !headerText) divider.appendChild(Dom.el('span', 'v2-page-break-label', SlidesEntry.seamLabel(pageStarting)));
    const head = document.createElement('div');
    head.className = 'v2-page-seam-head';
    head.style.height = headAreaPx + 'px';
    placeInBox(head, headBox);
    if (headerText) {
      const h = document.createElement('div');
      h.className = 'v2-page-band-header v2-hf-zone v2-hf-zone-filled' + (inEmailMode ? ' v2-hf-locked' : '');
      Dom.setMarkup(h, PageLayout.resolvePageNumberBadges(headerText, pageStarting, totalPages));
      h.style.paddingTop = (word ? word.headerTopPx : topMarginPx / 2) + 'px';
      h.style.maxHeight = headAreaPx + 'px';
      h.onclick = () => openZone('header', 'default', { page: pageStarting, total: totalPages });
      head.appendChild(h);
    }
    seam.appendChild(foot); seam.appendChild(divider); seam.appendChild(head);
    return { seam, divider };
  }

  // « Sur toutes les pages » : l'image d'origine reste où la personne l'a posée (c'est elle qu'on déplace) ; ses copies se peignent sur les autres
  // feuilles, à la même place de la page, donnée par la grille page de l'image (la même que lit le PDF). La couche est le premier enfant de la
  // feuille, donc au-dessus de son fond blanc et sous `.tiptap`, dont le texte passe devant : « derrière le texte ». Elle est posée dans le repère
  // des bandes de couture (le conteneur, zoom de la feuille compris).
  // Les papiers : de son bord haut à son bas, la largeur de son sens et centrée sur la feuille (positions de `pages`, posées par layoutPaginationSeams). Le fond du conteneur fait la gouttière.
  function paintPapers(pageSheet, pages) {
    if (!paginationPapersEl || paginationPapersEl.parentNode !== pageSheet) {
      removePapersLayer();
      paginationPapersEl = document.createElement('div');
      paginationPapersEl.className = 'v2-page-papers';
      paginationPapersEl.setAttribute('aria-hidden', 'true');
      pageSheet.insertBefore(paginationPapersEl, pageSheet.firstChild);
    }
    paginationPapersEl.replaceChildren(...pages.map(page => {
      const paper = document.createElement('div');
      paper.className = 'v2-page-paper';
      paper.style.left = page.left + 'px';
      paper.style.top = page.top + 'px';
      paper.style.width = page.width + 'px';
      paper.style.height = Math.max(0, page.bottom - page.top) + 'px';
      return paper;
    }));
  }
  function paintRepeatedCopies(pageSheet, pages, view) {
    const items = [];
    if (tiptapShowsLayout(view.tiptapEl)) {
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name !== 'editorImage' || node.attrs.varTable || !node.attrs.src || !PageLayer.isRepeatedAttrs(node.attrs)) return;
        // Une image d'un autre site n'est pas répétée : ses copies se peindraient hors de son cadre.
        if (ExternalImages.blockedSiteOf(node.attrs.src)) return;
        const dom = editor.view.nodeDOM(pos);
        const img = dom && dom.querySelector ? dom.querySelector('img') : null;
        if (!img) return;
        const rect = img.getBoundingClientRect();
        items.push({
          src: node.attrs.src, width: rect.width / view.zoom, height: rect.height / view.zoom,
          leftPt: node.attrs.pageLeftPt, topPt: node.attrs.pageTopPt, opacity: node.attrs.opacity, anchor: node.attrs.pageAnchor,
          // La page où l'original se trouve déjà : sa copie y serait un doublon.
          skipPage: PageLayer.pageIndexAt(pages, view.toLayoutY(rect.top + rect.height / 2)),
        });
      });
    }
    // Le filigrane du modèle (PageLayout.getWatermark) se peint dans la même couche, sur chaque feuille, sous les copies d'images. Une page tournée a le sien, calculé sur sa taille.
    const watermarkOf = () => {
      const pageSize = PageLayout.getPageSizePt();
      return PageLayer.watermarkLayout(PageLayout.getWatermark(), pageSize.width, pageSize.height);
    };
    const watermark = watermarkOf();
    if (view.sections) pages.forEach(page => { page.watermark = PageLayout.withOrientation(page.sense, watermarkOf); });
    if (!items.length && !watermark) {
      removeCopiesLayer();
      return;
    }
    if (!paginationCopiesEl || paginationCopiesEl.parentNode !== pageSheet) {
      removeCopiesLayer();
      paginationCopiesEl = document.createElement('div');
      paginationCopiesEl.className = 'v2-page-layer';
      paginationCopiesEl.setAttribute('aria-hidden', 'true');
      pageSheet.insertBefore(paginationCopiesEl, paginationPapersEl && paginationPapersEl.parentNode === pageSheet ? paginationPapersEl.nextSibling : pageSheet.firstChild);
    }
    PageLayer.paintCopies(paginationCopiesEl, {
      left: view.sheetLeft, width: view.sheetWidth, pageHeight: PageLayout.getPageSizePx().height, contentLeft: view.contentLeftPx, pages, items, watermark,
    });
  }
  // Le tableau est rogné sous la dernière ligne de la page qui finit, jusqu'au bas de la couture (TablePageCut.clipRule) : le trait du haut de la
  // ligne qui ouvre la page, qui est dans la partie rognée, se redessine au bord bas de la bande par un filet de 1 px de la largeur du tableau (même
  // gris que les cases, css/editor-v2.css).
  function addTitleCopy(seam, tableEl, titleRows, pageSheet, zoom, seamHeight) {
    const tableRect = tableEl.getBoundingClientRect();
    const sheetRect = pageSheet.getBoundingClientRect();
    const copy = TablePageCut.titleCopy(tableEl, titleRows);
    copy.style.left = ((tableRect.left - sheetRect.left) / zoom) + 'px';
    copy.style.top = seamHeight + 'px';
    copy.style.width = (tableRect.width / zoom) + 'px';
    copy.style.height = TablePageCut.titleHeightPx(titleRows, zoom) + 'px';
    seam.appendChild(copy);
  }
  function addTableSeamCaps(seam, tableEl, pageSheet, zoom) {
    const tableRect = tableEl.getBoundingClientRect();
    const sheetRect = pageSheet.getBoundingClientRect();
    const cap = document.createElement('div');
    cap.className = 'v2-page-seam-cap';
    cap.style.left = ((tableRect.left - sheetRect.left) / zoom) + 'px';
    cap.style.width = (tableRect.width / zoom) + 'px';
    seam.appendChild(cap);
  }

  // « En bas de la page » (js/bottom-anchor.js) : de combien la suite de blocs calés `anchor` ({ first, last }) descend pour que son bas soit celui du corps de la page (pixels de mise en page,
  // lu sur le DOM déjà mis en page, les réserves d'avant posées). Le décalage est VISUEL (`transform`, posé par layoutPaginationSeams une fois toutes les coupures placées) : il n'ajoute rien à la
  // hauteur de la page, que la réserve de la coupure garde exacte, et le vide qu'il traverse est celui du bas de la page. `endEl` est le dernier bloc de la page (celui que la coupure suit) : les lignes
  // vides ou le repère de saut de page qui séparent la suite de la coupure descendent avec elle, au lieu de la recouvrir.
  function anchorShiftOf(pass, anchor, endEl, pageContentHeightPx) {
    const bottomRel = (anchor.last.getBoundingClientRect().bottom - pass.tiptapRect.top) / pass.zoom;
    return { first: anchor.first, end: endEl, px: Math.max(0, pass.bodyTopRel + pageContentHeightPx - bottomRel) };
  }
  // La règle de ces décalages : chaque suite descend de sa part, tous les blocs de son premier à celui qui finit sa page.
  function anchorShiftRules(pass) {
    const rules = [];
    pass.anchorShifts.forEach((shift) => {
      const lo = pass.tiptapChildren.indexOf(shift.first) + 1;
      const hi = pass.tiptapChildren.indexOf(shift.end) + 1;
      if (lo > 0 && hi >= lo && shift.px > 0.01) rules.push(SHEET + ' > *:nth-child(n+' + lo + '):nth-child(-n+' + hi + ') { transform: translateY(' + Math.round(shift.px * 100) / 100 + 'px); }');
    });
    return rules;
  }
  // « En bas de la page » DANS une colonne d'une zone à deux colonnes (BottomAnchor.columnShifts) : les blocs calés d'une colonne descendent par un `transform` visuel, posé comme celui des blocs de
  // premier niveau, une fois les coupures placées (la zone, son autre colonne et ce qui suit ne bougent pas). Une zone déjà calée en entier ne se double pas.
  function columnAnchorRules(pass) {
    const rules = [];
    const { tiptapChildren, tiptapRect, zoom } = pass;
    const topRel = el => (el.getBoundingClientRect().top - tiptapRect.top) / zoom;
    const bottomRel = el => (el.getBoundingClientRect().bottom - tiptapRect.top) / zoom;
    const tiptapTopLayout = pass.toLayoutY(tiptapRect.top);
    const bodies = pass.pages.map(page => page.bodyTop - tiptapTopLayout);
    const pageOf = (rel) => { let found = 0; bodies.forEach((top, index) => { if (top <= rel + 1) found = index; }); return found; };
    // Les lignes vides qui terminent le document (que l'éditeur garde) ne sont pas du texte sous la zone : la Lecture et les exports les retirent (trailingBlankStart).
    const tailStart = trailingBlankStart(tiptapChildren);
    tiptapChildren.forEach((wrapper, index) => {
      if (BottomAnchor.isAnchoredElement(wrapper)) return;
      const columns = ZonePageCut.columnsOf(wrapper.querySelector(':scope > .two-columns-zone'));
      if (!columns) return;
      let below = null;
      for (let next = index + 1; next < tailStart; next++) { if (tiptapChildren[next].getBoundingClientRect().height > 0) { below = tiptapChildren[next]; break; } }
      BottomAnchor.columnShifts({ columns, below, topRel, bottomRel, pageOf, bodyBottomOf: page => bodies[page] + pass.capacityOfPage(page) }).forEach((shift) => {
        rules.push(SHEET + ' > *:nth-child(' + (index + 1) + ') > .two-columns-zone > .two-columns-column:nth-child(' + (shift.column + 1) + ') > *:nth-child(n+' + shift.lo + '):nth-child(-n+' + shift.hi + ') { transform: translateY(' + shift.px + 'px); }');
      });
    });
    return rules;
  }
  // --- LA LIGNE DE TABLEAU COUPÉE ENTRE DEUX LIGNES DE TEXTE (brk.rowCut, js/row-cut.js) ---
  // Les espaceurs des cases de la ligne qu'on coupe, montrés à hauteur nulle, et le bas du texte de la page qui finit (RowCut.openSeam). Null quand la ligne n'est plus celle de la coupure.
  function openRowCutSeam(pass, brk) {
    if (!pass.lineSpacers) pass.lineSpacers = LineCut.spacersIn(pass.tiptapEl);
    const table = brk.afterEl.querySelector(':scope > table');
    const rows = table ? (TablePageCut.rowsOf(table) || []) : [];
    const row = rows[brk.rowCut.rowIndex];
    if (!row) return null;
    const seam = RowCut.openSeam(row, brk.rowCut.cells.map(entry => ({ cell: entry.cell, el: pass.lineSpacers[entry.rank] })), brk.rowCut.finishing, pass.zoom);
    return seam ? Object.assign(seam, { rows, table }) : null;
  }
  // Pose la coupure d'une ligne de tableau entre deux lignes de texte : chaque espaceur descend le texte qui le suit sous la couture (au haut de la page suivante, sous les lignes de titres reprises, avec le remplissage du haut
  // de sa case), la ligne est rognée entre le bas de ce qu'elle porte sur la page qui finit et le haut de ce qu'elle porte sur la suivante (clipRule), et les traits de ses cases se redessinent des deux côtés.
  function placeRowCutSeam(pass, brk, rowSeam, place) {
    const { zoom, tiptapRect, tableStrips, pageSheet, tiptapChildren } = pass;
    const { seam, seamHeight, remaining, afterBottomScreen, afterBottomRel } = place;
    const nextBodyTopRel = afterBottomRel + remaining + seamHeight;
    const titleRows = TablePageCut.titleRowsOf(rowSeam.rows, brk.rowCut.rowIndex);
    const titlePx = titleRows ? TablePageCut.titleHeightPx(titleRows, zoom) : 0;
    RowCut.setSpacerHeights(rowSeam.spacers, tiptapRect.top, zoom, nextBodyTopRel, titlePx);
    const nthChild = tiptapChildren.indexOf(brk.afterEl) + 1;
    const wrapperTop = brk.afterEl.getBoundingClientRect().top;
    if (!tableStrips.has(nthChild)) tableStrips.set(nthChild, []);
    tableStrips.get(nthChild).push({ top: (afterBottomScreen - wrapperTop) / zoom, bottom: nextBodyTopRel + titlePx - (wrapperTop - tiptapRect.top) / zoom });
    RowCut.addCaps(seam, rowSeam.cells, pageSheet.getBoundingClientRect().left, zoom, width => -remaining - width, titleRows ? null : width => seamHeight - width);
    if (titleRows) addTitleCopy(seam, rowSeam.table, titleRows, pageSheet, zoom, seamHeight);
  }
  // Pose la couture qui sépare la page `i + 1` de la suivante : sa bande, la réserve sous le dernier bloc de la page qui finit, la page qui
  // commence. `pass` porte les mesures de la pagination et son état courant (haut du corps de page, règles de marge, rognages, pages).
  function placePaginationSeam(pass, brk, i) {
    const { geometry, totalPages, mPx, headAreaPx, sheetLeft, sheetWidth, zoom, tiptapRect, toLayoutY, tiptapChildren, tableStrips, marginRules, pages, pageSheet } = pass;
    const { enabled, differentFirstPage, headerForPage, footerForPage } = geometry;
    const footAreaPx = pass.footAreaOf(i);
    // La place du corps de la page qui finit : celle de son sens (pass.capacityOfPage), la même pour toutes quand aucune page ne tourne.
    const pageContentHeightPx = pass.capacityOfPage(i);
    const pageEnding = i + 1;
    const pageStarting = i + 2;
    const footerText = enabled ? footerForPage(pageEnding) : null;
    const headerText = enabled ? headerForPage(pageStarting) : null;
    const { seam, divider } = buildSeam({ footerText, headerText, pageEnding, pageStarting, totalPages, differentFirstPage, footAreaPx, headAreaPx, topMarginPx: mPx.top, footBox: pass.boxOfPage(i), headBox: pass.boxOfPage(i + 1), word: pass.footBandOf(i) });
    paginationOverlayEl.appendChild(seam);
    seam.style.left = sheetLeft + 'px';
    seam.style.width = sheetWidth + 'px';
    const seamHeight = seam.getBoundingClientRect().height / zoom;
    // Coupure entre deux lignes d'un tableau (brk.rowIndex, js/table-page-cut.js) : le bas de la page qui finit est celui de la ligne qui précède
    // celle qui ouvre la page, non celui du tableau entier (le tableau est le bloc des deux pages).
    const tableEl = brk.rowIndex != null ? brk.afterEl.querySelector(':scope > table') : null;
    const tableRows = tableEl ? (TablePageCut.rowsOf(tableEl) || []) : [];
    const rowAbove = tableRows[brk.rowIndex - 1] || null;
    const rowOpening = rowAbove ? tableRows[brk.rowIndex] : null;
    // Coupure entre deux éléments d'une liste (brk.itemIndex, TablePageCut.measureList) : même principe, le bas de la page qui finit est celui de l'élément qui précède celui qui ouvre la page.
    const listItems = brk.itemIndex != null ? (TablePageCut.listItemsOf(brk.afterEl) || []) : [];
    const itemAbove = listItems[brk.itemIndex - 1] || null;
    const itemOpening = itemAbove ? listItems[brk.itemIndex] : null;
    const nthChild = tiptapChildren.indexOf(brk.afterEl) + 1;
    // Coupure entre deux lignes d'un paragraphe (brk.lineCut, js/line-cut.js) : l'espaceur que la pagination vient de poser à cet endroit (ils suivent l'ordre du texte, comme les coupures), montré sans
    // hauteur d'abord : son haut est le bas de la ligne qui finit la page, les réserves d'avant comprises.
    let lineSpacer = null;
    if (brk.lineCut && brk.lineCut.pos != null) {
      if (!pass.lineSpacers) pass.lineSpacers = LineCut.spacersIn(pass.tiptapEl);
      lineSpacer = pass.lineSpacers[brk.lineCut.rank] || null;
      if (lineSpacer) { lineSpacer.style.display = 'block'; lineSpacer.style.height = '0px'; }
    }
    // Coupure dans une ligne de tableau, entre deux lignes de texte (brk.rowCut, js/row-cut.js) : les espaceurs des cases qui continuent, montrés sans hauteur d'abord ; le bas de la page qui finit est le plus bas
    // de leur texte et de celui des cases qui y finissent.
    const rowSeam = brk.rowCut ? openRowCutSeam(pass, brk) : null;
    // Coupure dans une zone à deux colonnes (brk.zone, js/zone-page-cut.js) : le bas de la page qui finit est le plus bas des derniers blocs que les deux
    // colonnes y gardent, et c'est le bloc qui ouvre la page suivante, dans chaque colonne qui continue, qui descend sous la couture.
    const zoneCut = brk.zone ? ZonePageCut.place(brk.zone, brk.afterEl.querySelector(':scope > .two-columns-zone'), brk.zone.blocks, {
      rootTop: tiptapRect.top, zoom, bodyTopRel: pass.bodyTopRel, pageContentHeightPx, seamHeight, selector: '#editor-container .tiptap > *:nth-child(' + nthChild + ') > .two-columns-zone',
    }) : null;
    // Bas du contenu de la page qui finit, lu après les réserves déjà posées : la coupure suivante doit voir leur effet avant de mesurer sa propre
    // position.
    const afterBottomScreen = zoneCut ? zoneCut.afterBottomScreen : (rowSeam ? rowSeam.bottomScreen : lineSpacer ? lineSpacer.getBoundingClientRect().top : (itemAbove && !rowAbove ? TablePageCut.itemBottom(itemAbove) : (rowAbove || brk.afterEl).getBoundingClientRect().bottom));
    const afterBottomRel = (afterBottomScreen - tiptapRect.top) / zoom;
    const remaining = Math.max(PageLayout.isWordLayout() ? -LineCut.MAX_OVERSHOOT_PX : 0, pageContentHeightPx - (afterBottomRel - pass.bodyTopRel));
    if (brk.anchor) pass.anchorShifts.push(anchorShiftOf(pass, brk.anchor, brk.afterEl, pageContentHeightPx));
    if (zoneCut) {
      zoneCut.rules.forEach(rule => { marginRules.push(rule); paginationSteps.add(rule); });
      if (!pass.zoneStrips.has(nthChild)) pass.zoneStrips.set(nthChild, []);
      pass.zoneStrips.get(nthChild).push(zoneCut.strip);
    } else if (rowSeam) {
      placeRowCutSeam(pass, brk, rowSeam, { seam, seamHeight, remaining, afterBottomScreen, afterBottomRel });
    } else if (rowOpening) {
      // La ligne qui ouvre la page descend de la réserve de la page qui finit, puis de la couture (rembourrage haut de ses cases, jamais un style
      // sur le nœud) ; le reste du tableau la suit. Ce rembourrage est peint par les cases (fond, traits verticaux) : le tableau est rogné sur
      // cette hauteur (clipRule, plus bas) pour que la réserve et les marges de la couture, transparentes, restent blanches. Le trait du haut de la
      // ligne, rogné avec le reste, est redessiné au bord bas de la couture (addTableSeamCaps).
      // Les lignes de titres du tableau reviennent en haut de la page qui s'ouvre (TablePageCut.titleRowsOf, comme le PDF et Word) : la ligne descend d'autant, et la copie est posée dans la couture,
      // sous la bande : le rognage la couvre aussi (le fond et les traits des cases de la ligne descendue ne se voient pas sous la copie), qui dessine elle-même le trait du haut de la ligne.
      const titleRows = TablePageCut.titleRowsOf(tableRows, brk.rowIndex);
      const titlePx = titleRows ? TablePageCut.titleHeightPx(titleRows, zoom) : 0;
      const restingPad = TablePageCut.restingPadTop(rowOpening);
      marginRules.push(TablePageCut.padRule('#editor-container .tiptap > *:nth-child(' + nthChild + ') > table', brk.rowIndex, restingPad + seamHeight + remaining + titlePx, TablePageCut.fixedHeightPx(rowOpening), seamHeight + remaining + titlePx));
      appliedRowPad.set(rowOpening, seamHeight + remaining + titlePx);
      const stripTop = (afterBottomScreen - brk.afterEl.getBoundingClientRect().top) / zoom;
      if (!tableStrips.has(nthChild)) tableStrips.set(nthChild, []);
      tableStrips.get(nthChild).push({ top: stripTop + 1, bottom: stripTop + remaining + seamHeight + titlePx });
      if (titleRows) addTitleCopy(seam, tableEl, titleRows, pageSheet, zoom, seamHeight);
      else addTableSeamCaps(seam, tableEl, pageSheet, zoom);
    } else if (itemOpening) {
      // L'élément qui ouvre la page descend de la réserve de la page qui finit, puis de la couture (sa marge haute, jamais un style sur le nœud) ; le reste de la liste le suit.
      const gapBefore = Math.max(0, (itemOpening.getBoundingClientRect().top - afterBottomScreen) / zoom);
      marginRules.push(TablePageCut.listPadRule('#editor-container .tiptap > *:nth-child(' + nthChild + ')', brk.afterEl, itemOpening, seamHeight + remaining));
      appliedItemPad.set(itemOpening, seamHeight + remaining - gapBefore);
    } else if (lineSpacer) {
      // Les lignes d'après descendent de la place qui reste sous la page puis de la couture : l'espaceur a cette hauteur (un flottant de toute la largeur, sous la ligne qui précède).
      lineSpacer.style.height = (seamHeight + remaining) + 'px';
    } else {
      marginRules.push(placeReserve(pass, brk.afterEl, nthChild, seamHeight + remaining, afterBottomRel + remaining + seamHeight));
    }
    if (rowOpening || itemOpening) paginationSteps.add(marginRules[marginRules.length - 1]);
    const seamTop = toLayoutY(afterBottomScreen) + remaining;
    seam.style.top = seamTop + 'px';
    pass.bodyTopRel = afterBottomRel + remaining + seamHeight;
    if (pass.sections) pages[i].bottom = seamTop + footAreaPx;
    pages.push({ top: seamTop + footAreaPx + divider.getBoundingClientRect().height / zoom, bodyTop: seamTop + seamHeight });
  }
  // La réserve d'une coupure entre deux blocs : `margin` (pixels de mise en page) sous le bloc qui finit la page, posée tout de suite (la coupure suivante mesure avec elle),
  // puis vérifiée et corrigée sur le bloc qui ouvre la page suivante (EditorCore.fitReserve), qui doit commencer au haut du corps de cette page (`bodyTopRel`, depuis le haut
  // de `.tiptap`). Le bloc et l'endroit voulu d'une réserve qui tient vont dans `pass.reserves`, que la surveillance relit (reservesHold). Rend la règle posée.
  function placeReserve(pass, afterEl, nthChild, margin, bodyTopRel) {
    const { zoom, tiptapRect } = pass;
    const ruleFor = px => EditorCore.reserveRule(SHEET, afterEl, nthChild, px);
    const sheet = paginationSteps.add(ruleFor(margin));
    const next = nextInFlow(afterEl);
    if (next && EditorCore.fitReserve(sheet, ruleFor, margin, () => (next.getBoundingClientRect().top - tiptapRect.top) / zoom, bodyTopRel)) pass.reserves.push({ next, bodyTopRel });
    return sheet.textContent;
  }
  // La feuille de l'éditeur, pour les règles que la pagination pose (EditorCore.reserveRule dit pourquoi leur forme compte), et la règle de son plancher : `.tiptap` ne descend pas
  // sous `px`. Le plancher s'écrit sans combinateur d'ancêtre, comme la réserve d'un repère : `#editor-container .tiptap { … }` faisait refaire à Firefox le style de tout l'éditeur,
  // deux fois par pagination. Même élément, même poids dans la cascade (un id, une classe).
  const SHEET = '#editor-container .tiptap';
  const floorRule = px => '.tiptap:is(#editor-container *) { min-height: ' + px + 'px; }';
  // Les coutures d'une suite de coupures simples (ni entre deux lignes d'un tableau, ni dans une zone à deux colonnes) qui commence à la coupure `start`, posées d'un coup (carte du
  // 21/10, « Accélérer »). placePaginationSeam pose la règle d'une coupure puis mesure le document avant la suivante : une mise en page par page, 2 à 3 ms chacune (0,2 s pour une
  // présentation de 70 diapositives chargées). Ici, une lecture d'abord (chaque couture, le bloc qui ouvre la page d'après chaque coupure), puis EditorCore.placeReservesAtOnce, qui
  // le dit en entier : chaque coupure calculée comme dans placePaginationSeam sur la position que son bloc aura une fois les règles d'avant posées, toutes les règles posées d'un coup,
  // chaque coupure vérifiée. La première coupure qui n'est pas au rendez-vous, et toutes celles d'après, repassent par placePaginationSeam : ce qui en sort est toujours ce que le
  // calcul une à une aurait posé. Rend le nombre de coupures posées (0 : rien n'a pu l'être, et plus aucune suite n'est tentée dans ce calcul : `pass.atOnce`, qui tombe aussi quand
  // le moteur n'arrondit comme aucun de ceux que le calcul connaît, deux suites de rang). Les coupures déjà posées avant `start` (une coupure dans un tableau ou une zone, posée une à
  // une) sont dans le document : la lecture les voit.
  function placeSimpleSeamsAtOnce(pass, breaks, start) {
    let count = 0;
    while (start + count < breaks.length && breaks[start + count].rowIndex == null && breaks[start + count].itemIndex == null && !breaks[start + count].lineCut && !breaks[start + count].rowCut && !breaks[start + count].zone && !breaks[start + count].anchor) count++;
    if (count < 2) return 0;
    const { geometry, totalPages, mPx, headAreaPx, sheetLeft, sheetWidth, zoom, tiptapRect, toLayoutY, tiptapChildren, marginRules, pages } = pass;
    const { enabled, differentFirstPage, headerForPage, footerForPage } = geometry;
    const built = [];
    for (let i = 0; i < count; i++) {
      const page = start + i;
      const { seam, divider } = buildSeam({
        footerText: enabled ? footerForPage(page + 1) : null, headerText: enabled ? headerForPage(page + 2) : null, pageEnding: page + 1, pageStarting: page + 2, totalPages, differentFirstPage,
        footAreaPx: pass.footAreaOf(page), headAreaPx, topMarginPx: mPx.top, footBox: pass.boxOfPage(page), headBox: pass.boxOfPage(page + 1), word: pass.footBandOf(page),
      });
      paginationOverlayEl.appendChild(seam);
      seam.style.left = sheetLeft + 'px';
      seam.style.width = sheetWidth + 'px';
      built.push({ seam, divider });
    }
    // Le bloc qui ouvre la page d'après chaque coupure se cherche une fois (nextInFlow relit le style calculé de ses frères : relu après chaque écriture, il redemandait le style).
    const cuts = built.map(({ seam, divider }, i) => {
      const afterEl = breaks[start + i].afterEl;
      return { afterEl, next: nextInFlow(afterEl), nth: tiptapChildren.indexOf(afterEl) + 1, seamHeight: seam.getBoundingClientRect().height / zoom, dividerHeight: divider.getBoundingClientRect().height / zoom };
    });
    const ruleOf = (i, margin) => EditorCore.reserveRule(SHEET, cuts[i].afterEl, cuts[i].nth, margin);
    let sheet = null;
    const { steps, missed } = EditorCore.placeReservesAtOnce(count, {
      zoom, rootTop: tiptapRect.top, bodyTopRel: pass.bodyTopRel, capacityOf: i => pass.capacityOfPage(start + i), seamHeightOf: i => cuts[i].seamHeight, minRemaining: PageLayout.isWordLayout() ? -LineCut.MAX_OVERSHOOT_PX : 0,
    }, {
      bottom: i => cuts[i].afterEl.getBoundingClientRect().bottom,
      nextTop: i => (cuts[i].next ? cuts[i].next.getBoundingClientRect().top : null),
      write(margins) {
        const text = margins.map((margin, i) => ruleOf(i, margin)).join('\n');
        if (sheet) sheet.textContent = text; else sheet = paginationSteps.add(text);
      },
    });
    built.slice(steps.length).forEach(({ seam }) => seam.remove());
    // Toutes les hauteurs de couture se lisent avant la première écriture (js/reader-mode.js:placeSimpleSeamsAtOnce dit pourquoi : `toLayoutY` demande la mise en page, `seam.style.top` la défait).
    const seamTops = steps.map(step => toLayoutY(step.afterBottomScreen) + step.remaining);
    steps.forEach((step, i) => {
      const seamTop = seamTops[i];
      if (cuts[i].next) pass.reserves.push({ next: cuts[i].next, bodyTopRel: step.bodyTopRel });
      marginRules.push(ruleOf(i, step.margin));
      built[i].seam.style.top = seamTop + 'px';
      const footAreaPx = pass.footAreaOf(start + i);
      if (pass.sections) pages[pages.length - 1].bottom = seamTop + footAreaPx;
      pages.push({ top: seamTop + footAreaPx + cuts[i].dividerHeight, bodyTop: seamTop + cuts[i].seamHeight });
    });
    if (steps.length > 0) pass.bodyTopRel = steps[steps.length - 1].bodyTopRel;
    if (missed) pass.atOnceMisses = (pass.atOnceMisses || 0) + 1;
    if (steps.length === 0 || pass.atOnceMisses >= 2) pass.atOnce = false;
    return steps.length;
  }
  // Les coutures de toutes les frontières de page, les règles de marge qui réservent leur place (`marginRules[0]` : le plancher de `.tiptap`, remis à
  // sa valeur finale ici) et les copies de « Sur toutes les pages » peintes sur les pages posées.
  // `sections` : la feuille de pages de sens différents (sectionsOf), ou null quand toutes ont celui des marges.
  function layoutPaginationSeams(container, tiptapEl, pageSheet, geometry, breaks, marginRules, sections) {
    const { topBandPx, bottomBandPx, firstBottomBandPx } = geometry;
    const totalPages = breaks.length + 1;
    // Les bandes couvrent toute la largeur de la feuille, pas de la colonne de texte : ce sont des frontières entre deux pages physiques dessinées
    // comme une gouttière (fond gris et tranche des deux feuilles, css/editor-v2.css), et une bande de la seule colonne laisserait deux bandes
    // blanches sur les côtés, à l'aplomb des marges. `.v2-page-band-header/footer` ajoute son propre padding de marge : la bande ne doit donc pas
    // être rentrée des marges de page, sinon l'en-tête de couture serait indenté deux fois.
    const zoom = layoutZoom(tiptapEl);
    // Positions des bandes (et des pages) lues sur les rectangles, jamais sur offsetTop/offsetLeft/offsetWidth : ceux-ci s'arrondissent à l'entier,
    // et une page posée à 0,4 px près n'est plus au même endroit que le PDF à quelques dixièmes de point. Les rectangles sont en pixels écran, déjà
    // multipliés par le zoom de la feuille ; la bande, enfant du conteneur et zoomée comme elle, se place en pixels de mise en page depuis le coin du
    // contenu défilant du conteneur.
    const lc = layerCoords(container, zoom);
    const toLayoutX = lc.x;
    const toLayoutY = lc.y;
    const sheetRect = pageSheet.getBoundingClientRect();
    const sheetLeft = toLayoutX(sheetRect.left);
    renderedSheetLeft = sheetLeft;
    bandsSheetLeft = sheetLeft;
    const sheetWidth = sheetRect.width / zoom;
    const tiptapRect = tiptapEl.getBoundingClientRect();

    // Chaque page est une feuille entière, la dernière comprise, alors que son contenu ne la remplit pas toujours (saut forcé, bloc trop haut renvoyé
    // à la suivante, dernier paragraphe d'une ligne). `remaining` est la place qui reste sous son texte jusqu'au bas du corps de la page (la hauteur
    // utile, sans marges ni bandes) : une réserve de plus sur le dernier bloc, avant la couture. Elle se lit sur le DOM déjà mis en page (repère de
    // saut de page et écart entre blocs compris), jamais sur la somme des hauteurs de computePageBreaks : la page vaut alors exactement la hauteur
    // utile.
    const mPx = PageLayout.getMarginsPx();
    const footAreaPx = mPx.bottom + bottomBandPx;
    const headAreaPx = mPx.top + topBandPx;
    const firstFootAreaPx = mPx.bottom + firstBottomBandPx;
    const tiptapPaddingTop = parseFloat(getComputedStyle(tiptapEl).paddingTop) || 0;
    const pages = [{ top: toLayoutY(sheetRect.top), bodyTop: toLayoutY(tiptapRect.top) + tiptapPaddingTop }];
    // `bodyTopRel` : haut du corps de la page courante depuis le haut de `.tiptap`, en pixels de mise en page (la première page : sa marge du haut).
    // `tableStrips` : pour chaque tableau coupé entre deux lignes (rang de son bloc), les bandes de sa hauteur à rogner (cf. TablePageCut.clipRule).
    // Une bande par frontière entre 2 pages (repère "— Page N —" par défaut sans en-tête/pied) ; espace réservé via `:nth-child` externe, pas un
    // style inline sur `afterEl` (même piège que paginationMarginStyleEl).
    const pass = {
      geometry, totalPages, mPx, footAreaPx, headAreaPx, sheetLeft, sheetWidth, zoom, tiptapRect, toLayoutY, tiptapEl, tiptapChildren: Array.from(tiptapEl.children), lineSpacers: null,
      tableStrips: new Map(), zoneStrips: new Map(), marginRules, pages, pageSheet, bodyTopRel: tiptapPaddingTop, reserves: [], sections, anchorShifts: [],
      // Ce qui change d'une page à l'autre quand certaines sont tournées : la place du corps de la page `k` et la boîte (écart, largeur) de son bas et de son haut dans la feuille.
      capacityOfPage: k => (sections ? geometry.capacityOf(sections.senses[k], k === 0) : (k === 0 ? geometry.firstPageContentHeightPx : geometry.pageContentHeightPx)),
      // Le bas de la page `k` (depuis 0) : la marge et la bande de son pied, celle de la première page quand elle a son propre pied (« comme Word »).
      footAreaOf: k => (k === 0 ? firstFootAreaPx : footAreaPx),
      footBandOf: k => (geometry.word ? WordLayout.bandOfPage(geometry.word, k + 1) : null),
      boxOfPage: k => (sections ? { gap: sections.gapOf(sections.senses[k]), width: sections.sheetOf(sections.senses[k]) } : null),
    };
    // Les coupures simples d'une suite d'un coup, chaque coupure dans un tableau ou une zone une à une, puis la suite simple d'après d'un coup : un long texte coupe un tableau toutes les
    // trois ou quatre pages, et la première coupure de ce genre renvoyait toutes les suivantes au calcul une à une (une mise en page par coupure : 0,5 s à 117 pages).
    pass.atOnce = true;
    for (let i = 0; i < breaks.length;) {
      const placed = pass.atOnce ? placeSimpleSeamsAtOnce(pass, breaks, i) : 0;
      if (placed > 0) { i += placed; continue; }
      placePaginationSeam(pass, breaks[i], i);
      i++;
    }
    // La dernière page, jusqu'à sa hauteur réelle : `.tiptap` ne descend jamais sous le haut du corps de cette page + B + sa marge du bas (le
    // plancher ne gêne pas un contenu plus long). Ajouté à la même feuille de style que les réserves : effacé avec elles.
    marginRules[0] = floorRule(pass.bodyTopRel + pass.capacityOfPage(totalPages - 1) + mPx.bottom);
    // « En bas de la page » : la suite de la dernière page descend elle aussi (jusqu'au dernier bloc du texte : un repère de saut de page qui finit le texte descend avec elle), puis toutes les suites
    // se décalent d'un coup, une fois les coupures placées (le décalage ne change aucune mesure, mais celles des coupures se lisent feuille nue).
    if (breaks.tailAnchor && pass.tiptapChildren.length) pass.anchorShifts.push(anchorShiftOf(pass, breaks.tailAnchor, pass.tiptapChildren[pass.tiptapChildren.length - 1], pass.capacityOfPage(totalPages - 1)));
    anchorShiftRules(pass).forEach(rule => marginRules.push(rule));
    columnAnchorRules(pass).forEach(rule => marginRules.push(rule));
    pass.tableStrips.forEach((strips, nth) => marginRules.push(TablePageCut.clipRule('#editor-container .tiptap > *:nth-child(' + nth + ')', strips)));
    // Une zone coupée par une couture est rognée sur la bande que la couture recouvre : son liseré et les bordures de ses colonnes (au survol) s'arrêtent sous
    // le dernier bloc de la page qui finit et reprennent en haut de la page suivante, au lieu de traverser les marges blanches de la couture.
    pass.zoneStrips.forEach((strips, nth) => marginRules.push(TablePageCut.clipRule('#editor-container .tiptap > *:nth-child(' + nth + ') > .two-columns-zone', strips)));
    ensurePaginationMarginStyle().textContent = marginRules.join('\n');
    paginationSteps.clear();
    // Des pages de sens différents : chacune dit son sens, son écart et sa largeur, son bas (la dernière : celui de la feuille), et son papier se pose derrière le texte.
    if (sections) {
      pages[pages.length - 1].bottom = toLayoutY(pageSheet.getBoundingClientRect().bottom);
      pages.forEach((page, k) => {
        const sense = sections.senses[k];
        page.sense = sense;
        page.gap = sections.gapOf(sense);
        page.left = sheetLeft + page.gap;
        page.width = sections.sheetOf(sense);
        page.height = sections.heightOf(sense);
      });
      paintPapers(pageSheet, pages);
    } else {
      removePapersLayer();
    }
    // Les pages sont posées : les copies de « Sur toutes les pages » se peignent dessus (la dernière réserve vient de changer la hauteur de la
    // feuille).
    lastPageLayout = { pages, tiptapTop: toLayoutY(tiptapRect.top) };
    lastReserves = pass.reserves;
    paintRepeatedCopies(pageSheet, pages, { tiptapEl, zoom, toLayoutY, sheetLeft, sheetWidth, contentLeftPx: mPx.left, sections });
  }

  // Le curseur est-il dans la partie visible du conteneur d'édition ? `null` quand il n'y a rien à suivre : l'éditeur n'a pas le clavier, une plage est sélectionnée
  // ou la position est illisible.
  function caretShownIn(container) {
    if (!editor || !editor.view || !editor.view.hasFocus()) return null;
    const { selection } = editor.state;
    if (!selection.empty) return null;
    try {
      const caret = editor.view.coordsAtPos(selection.head);
      const box = container.getBoundingClientRect();
      return caret.bottom > box.top && caret.top < box.bottom;
    } catch (e) { return null; }
  }
  // Les pages de sens différents de cette pagination (js/page-section-view.js), ou null quand la feuille n'a qu'une largeur : le sens de chaque page, la largeur de la feuille de chaque sens,
  // l'écart qu'une page plus étroite laisse de chaque côté, et la hauteur de la page de chaque sens.
  function sectionsOf(container, tiptapEl, breaks) {
    const read = container.classList.contains(PageSectionView.MIXED_CLASS) ? PageSectionView.read(tiptapEl) : null;
    if (!read) return null;
    return { senses: PageSectionView.pageSenses(breaks), gapOf: sense => read.gapPx[sense], sheetOf: sense => read.sheetPx[sense], heightOf: PageSectionView.pageHeightPx };
  }
  // Les zones de bord (l'en-tête de la première page, le pied de la dernière) ont la largeur de leur page, centrée sur la feuille.
  function placeEdgeBox(el, sections, pageIndex) {
    const gap = sections ? sections.gapOf(sections.senses[pageIndex]) : 0;
    el.style.marginLeft = gap ? gap + 'px' : '';
    el.style.marginRight = gap ? gap + 'px' : '';
  }
  function renderPaginationOverlay() {
    // Ce calcul remplace celui que la minuterie attendait (schedulePaginationRecompute) : un geste qui pagine tout de suite après sa transaction (la bande des diapositives, le
    // bouton « Saut de page ») ne paie plus deux fois la même pagination.
    clearTimeout(paginationRecomputeTimer);
    paginationRecomputeTimer = null;
    paginationFullRequested = false;
    const startedAt = performance.now();
    const container = editorContainer();
    const tiptapEl = editor && editor.view && editor.view.dom;
    if (!container || !tiptapEl) return;
    if (hfMode || !isA4Preview()) { container.style.removeProperty('--pp-top-band'); clearPaginationOverlay(); notifyPaginated(); return; }
    // Le calcul commence : tant qu'il n'a pas abouti (une exception en route laisse des règles à demi posées), aucune pagination ne vaut pour le texte (paginationHolds).
    paginatedDoc = null;
    paginatedBlocks = [];
    wireMarginZones(container);
    EditorCore.settleContentZoom(container, tiptapEl);

    if (!paginationOverlayEl) {
      paginationOverlayEl = document.createElement('div');
      paginationOverlayEl.className = 'v2-pagination-overlay';
      container.appendChild(paginationOverlayEl);
    }
    paginationOverlayEl.innerHTML = '';

    const geometry = currentPageGeometry();
    const { differentFirstPage, headerForPage, footerForPage, pageContentHeightPx, firstPageContentHeightPx, firstTopBandPx, firstBottomBandPx, bottomBandPx, word } = geometry;
    // La bande du haut, déposée sur le conteneur : ce qui se place depuis le COIN de la page (un cadre de texte libre, css/free-frame.css) retranche la marge ET cette bande de son ancre, qui est
    // au haut du corps de la page.
    container.style.setProperty('--pp-top-band', firstTopBandPx + 'px');
    const caretShownBefore = caretShownIn(container);
    // On nettoie avant de recalculer : le dernier bloc d'une page change d'une frappe à l'autre, une ancienne réserve orpheline gonflerait le
    // document. Les réserves retirées, le document raccourcit de leur somme (jusqu'à une page) : un conteneur défilé près de la fin ramènerait sa
    // position à ce nouveau bas, et une frappe sur la dernière page ferait sauter l'éditeur. `.tiptap` garde donc sa hauteur d'avant jusqu'au bout du
    // calcul, où le plancher final prend sa place (première règle de `marginRules`).
    const heightBefore = tiptapEl.getBoundingClientRect().height / layoutZoom(tiptapEl);
    clearPageBreakMargins();
    const marginRules = [floorRule(heightBefore)];
    ensurePaginationMarginStyle().textContent = marginRules[0];
    paginationSteps = EditorCore.createStepSheets(ensurePaginationMarginStyle());
    const breaks = computePageBreaks(tiptapEl, pageContentHeightPx, geometry.capacityOf, firstPageContentHeightPx);
    syncLineCuts(breaks);
    lastBreaks = breaks;
    const totalPages = breaks.length + 1;
    const sections = sectionsOf(container, tiptapEl, breaks);

    const pageSheet = tiptapEl.parentElement;
    ensureEdgeZone(pageSheet, tiptapEl, 'top');
    ensureEdgeZone(pageSheet, tiptapEl, 'bottom');
    updateHfZone(edgeZones.top, headerForPage(1), 1, totalPages, 'header', differentFirstPage ? 'first' : 'default', I18n.t('hf.addHeader'), firstTopBandPx, WordLayout.bandOfPage(word, 1));
    updateHfZone(edgeZones.bottom, footerForPage(totalPages), totalPages, totalPages, 'footer', (totalPages === 1 && differentFirstPage) ? 'first' : 'default', I18n.t('hf.addFooter'), totalPages === 1 ? firstBottomBandPx : bottomBandPx, WordLayout.bandOfPage(word, totalPages));
    placeEdgeBox(edgeZones.top, sections, 0);
    placeEdgeBox(edgeZones.bottom, sections, totalPages - 1);
    layoutPaginationSeams(container, tiptapEl, pageSheet, geometry, breaks, marginRules, sections);
    renderedSize = tiptapEl.offsetWidth + 'x' + tiptapEl.offsetHeight;
    observeBlocks(tiptapEl);
    // Les marges de coupure ont pu descendre la ligne du curseur d'une page (la « Page 2 » qui apparaît sous un texte tapé derrière un saut de page posé en fin de
    // document) : le panneau la suit, sans quoi la frappe suivante se fait hors de vue. Seulement si le curseur était à l'écran avant le calcul.
    if (caretShownBefore === true && caretShownIn(container) === false) editor.view.dispatch(editor.state.tr.scrollIntoView());
    // Posé avant d'avertir les abonnés : ce qu'ils écrivent dans le texte (la bande des diapositives qui replace une image en calque) vaut alors un nouveau calcul, comme avant.
    paginatedDoc = editor.state.doc;
    paginatedBlocks = Array.from(tiptapEl.children);
    paginatedHeights = paginatedBlocks.map(block => block.getBoundingClientRect().height);
    lastPaginationMs = performance.now() - startedAt;
    notifyPaginated();
  }

  return {
    setEditor, setEmailMode, getHfMode, mainDocumentHtml, scheduleZoneCheck, refreshZoneOverflow, shrinkZoneImage, createEscapeExtension,
    enterHeaderFooterMode, exitHeaderFooterModeIfActive, isEditingHeaderFooter, listStories, openStory, onStoriesChange,
    getHeaderFooterData, setHeaderFooterData, snapshot, restore, stashHistory, restoreHistory,
    schedulePaginationRecompute, schedulePaginationAfterEdit, paginationHolds, renderPaginationOverlay, computePageGridPosition, migrateLegacyImagePositions, reconcileLayerImagesWithGrid, settleImportedAnchors, onAnchorsPlaced, recaptureLayeredImageGrids,
    rowPadOf, pageBreaks, pageIndexOf, pageIndexResolver, watchPageNumber, paintPageNumbers, pageBodyTops, onPaginated, scrollToPage, pageScreenTop, breaksOf,
  };
})();
