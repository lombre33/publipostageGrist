// Le volet « Importer » d'une présentation, à droite du document (extension « diapositives » de Grist Factory Suite) : « Importer », au bas de la bande des diapositives
// (extensions/diapositives/slide-strip.js), l'ouvre et le ferme ; la page se réduit à la largeur qui reste tant qu'il est ouvert (demande du 21/10, carte « Volet »).
//  - La SOURCE : une autre présentation du document, choisie dans la liste avec recherche (js/search-select.js) ; le volet la garde d'une ouverture à l'autre, tant qu'elle existe et
//    qu'elle n'est pas celle à l'écran.
//  - Ses DIAPOSITIVES, en miniatures, dans l'ordre : un clic sur l'une (Entrée ou Espace au clavier) la copie après la diapositive du curseur, comme si elle avait été copiée là-bas
//    puis collée ici (Ctrl+C, Ctrl+V : SlideStrip.importAfterCurrent) : ses images répétées sur toutes les pages et ses commentaires restent chez elle, ses images en calque se posent
//    sur sa nouvelle page, et un Ctrl+Z défait cet import seul. Le volet reste ouvert : les imports se suivent, chacun après le précédent, et le coin d'état les dit. Un double-clic
//    n'importe qu'une fois.
//  - Les MINIATURES sont celles de la bande, plus larges : la page de la présentation à l'écran (celle où la diapositive arrive), réduite à leur largeur. Elles sont tirées du HTML que
//    la source a enregistré, lu une fois, assaini et inerte (aucune image n'y charge, rien ne s'y exécute) ; LÉGÈRES sur une source chargée (70 diapositives d'images, de graphiques et
//    de formes, demande du 21/10) : seules celles que le volet montre, et un peu au-delà, sont dessinées, les autres quand la liste défile jusqu'à elles. Le volet fermé, il n'en garde
//    que le choix de la source.
//  - Au clavier, la liste est une liste d'options (un seul arrêt de Tab) : ↑ ↓ Début Fin passent d'une miniature à l'autre, Ctrl+Z et Ctrl+Y défont et refont dans le document ; Échap
//    ferme le volet et rend le clavier au bouton « Importer ». À la souris, le clavier reste où il est : dans le document, le curseur passe au début de la diapositive importée.
//  - « GARDER LIÉE » (demande du 21/10, carte « Case du volet ») : la case sous le choix de la source, décochée à chaque ouverture de la page (rien n'est gardé dans le navigateur).
//    Cochée, la diapositive importée reste liée à la sienne (js/slide-links.js) : avant de la copier, le volet relit la source et y pose le repère de la diapositive (écrit tout de
//    suite dans sa ligne), puis le collage pose le sien ici, dans le même pas d'annulation. Une diapositive déjà liée ici arrive en copie, et le coin d'état le dit. Grisée avec sa
//    raison pendant le suivi des modifications et l'écriture en direct : l'import est alors une copie.
//  - PLUSIEURS À LA FOIS (demande du 08/12, « Ctrl+clic et Maj+clic partout ») : Ctrl+clic (⌘ sur Mac) ajoute une miniature au choix ou l'en retire, Maj+clic choisit de la dernière atteinte à celle-ci,
//    Maj+↑ ↓ étend, Ctrl+Espace ajoute celle du clavier, Ctrl+A prend tout le fichier ; Échap vide le choix (puis ferme le volet). Un clic simple garde son sens : il n'importe que cette diapositive (et vide le choix).
//    La rangée « N choisies · Importer · × » sous l'indication (ou Entrée) pose le choix, dans l'ordre de la source, après la diapositive du curseur : sans lien, en UN collage (un Ctrl+Z défait tout) ; liées, en
//    texte, en bloc ou en pages, une à une par les mêmes gestes qu'un clic, chacune avec son pas d'annulation (le coin d'état compte celles qui sont arrivées). Pas de choix pendant « Modifier la diapo ».
//  - L'extension éteinte par GFS, volet ouvert : ses miniatures restent, grisées, l'indication dit pourquoi et leur clic explique (SlidesEntry.explainOff), comme les gestes de la bande.
//  - « EN TEXTE » (demande du 22/10, carte « En texte, dans les deux sens ») : le même volet s'ouvre aussi depuis un DOCUMENT, par la ligne « Diapositive d'une présentation… » du menu « Lien et blocs
//    de contenu » (SlidesEntry.openTextImport). Toutes les présentations du document sont des sources ; leurs miniatures gardent la page de leur présentation (celle du document n'est pas la
//    sienne) ; un clic insère la diapositive en texte du document, à l'endroit du curseur, à la taille du document, en un seul pas d'annulation (js/slide-text.js : la conversion, du socle). La case
//    est alors « Garder la mise en forme d'origine » (décochée à chaque ouverture : le texte garde les tailles de la diapositive) et la ligne d'état dit ce qui n'est pas entré (formes, traits, notes,
//    transition, fond). Ni liens ni images répétées : rien de la source ne reste dans le document. Un Ctrl+V d'une diapositive copiée de la bande fait la même conversion (SlidesEntry.pastedInDocument).
//  - « GARDER LIÉE » EN TEXTE (demande du 22/10, lot 3, carte « Sens unique : la copie suit la source ») : la case de la source, à côté de « Garder la mise en forme d'origine », décochée à chaque
//    ouverture du volet. Cochée, le texte posé reste lié à sa diapositive (js/slide-copies.js) : la source est relue comme pour un import lié de présentation à présentation
//    (SlideLinks.anchorSource écrit tout de suite le repère de la diapositive dans sa ligne), puis le texte arrive avec son repère, dans le même pas d'annulation. Il suit sa diapositive quand
//    elle change et ne s'écrit plus ici, jusqu'à « Détacher » (la barre flottante du texte). Une diapositive déjà liée à ce document arrive en copie, et le coin d'état le dit. Grisée avec sa raison
//    pendant le suivi des modifications et l'écriture en direct.
//  - « PAGES DE DOCUMENT » (demande du 22/10, lot 2, carte « En texte, dans les deux sens ») : la liste des sources propose aussi les documents ; une page (ce qui sépare deux sauts de page) est
//    une miniature, à la page du document (sa taille, son sens, ses marges), et un clic la pose en diapositives après celle du curseur (extensions/diapositives/page-slides.js : les tailles d'une
//    diapositive, une page trop longue en plusieurs). La case est alors « Garder la mise en forme d'origine » (décochée à chaque ouverture : le texte garde les tailles du document) ; le lien
//    (« Garder liée ») ne vaut que d'une présentation à une autre. Le curseur se pose sur la dernière diapositive posée : l'import suivant vient après elle.
//  - La barre de GFS (consigne GFS 025) recouvre le cadre au bord que la personne a choisi : à droite elle tombe sur le volet et sur la barre de défilement du document. Ce qu'elle en mord
//    (GfsBar.bite), le volet le cède : il s'élargit de cette profondeur vers la gauche, une gouttière à droite que la barre occupe, et la page et la pastille du zoom lui laissent la même
//    place (`--pp-slide-import-bar`) ; aux autres bords, dans un cadre étroit, il perd la hauteur mordue. Les miniatures ne bougent pas et la barre n'en recouvre aucune.
// Styles : extensions/diapositives/slide-import.css (dont la place que le volet prend à droite du document, `body.pp-slide-import-on`).
const SlideImport = (function () {
  const el = Dom.el;
  const THUMB_WIDTH_PX = 148;      // la largeur d'une miniature (celle de slide-import.css) ; sa hauteur suit la page (13/11 : 96 px avant, « les diapos sont toutes petites »)
  const THUMB_COMPACT_PX = 96;     // celle d'une fenêtre basse (moins de COMPACT_BELOW_PX de haut, un panneau de 700 x 400 : la liste y montre une miniature entière sous les cases, 148 px de large n'y tiendrait pas)
  const COMPACT_BELOW_PX = 480;
  const ZOOM_MAX_PX = 520;         // le zoom au survol : la diapositive en grand, à gauche du volet, sur le document ; sa largeur au plus,
  const ZOOM_MIN_PX = 200;         // et au moins (la place à gauche du volet en dessous : pas de zoom)
  const ZOOM_DELAY_MS = 300;       // le temps que la souris reste sur une miniature avant que le zoom s'ouvre (d'une miniature à l'autre, il suit tout de suite)
  const DRAW_AHEAD_PX = 300;       // au-delà de ce que la liste montre, la hauteur de miniatures dessinées, au-dessus et au-dessous
  const PT_TO_PX = PageLayout.MM_TO_PX / PageLayout.MM_TO_PT;
  const SOURCE_ID = 'pp-slide-import-source';
  const HINT_ID = 'pp-slide-import-hint';
  const KEEP_ID = 'pp-slide-import-keep';
  const FORMAT_ID = 'pp-slide-import-format';
  const LAYERED = 'img.editor-image[data-layer="front"], img.editor-image[data-layer="behind"]';
  const BREAK_HTML = '<div class="page-break-marker" contenteditable="false"></div>';   // le saut qui sépare deux diapositives collées d'un coup (le même que celui de page-slides.js)

  let zoomEl = null;               // le zoom au survol, créé au premier survol, posé dans <body> (la liste coupe ce qui la dépasse)
  let zoomTimer = 0;
  let zoomIndex = -1;              // la miniature qu'il montre (-1 : fermé)
  let zoomPending = -1;            // celle dont il attend l'instant d'ouverture (-1 : aucune)
  let panel = null;                // le volet (<aside>), créé à la première ouverture
  let field = null;                // le choix de la source : son libellé et son <select>, que la liste avec recherche remplace à l'écran
  let select = null;
  let hint = null;                 // « Un clic sur une diapositive l'importe après la diapositive 3. », ou la raison du grisé
  let empty = null;                // « Aucun autre modèle à importer. »
  let keep = null;                 // la case « Garder liée » : { row (son <label>), box (la case), label (son texte) }
  let format = null;               // la case « Garder la mise en forme d'origine » (en texte et pour une page de document) : { row, box, label }
  let keepLinked = false;          // ce que la personne a coché pour une diapositive, le temps de la page
  let linkText = false;            // en texte : ce qu'elle a coché (« Garder liée »), le temps du volet : un texte lié ne s'écrit plus, la case ne reste pas cochée d'une ouverture à l'autre
  let keepFormat = false;          // en texte : ce qu'elle a coché (« Garder la mise en forme d'origine »), le temps du volet
  let asBlock = true;              // en texte : « En bloc » (la diapositive arrive en une image, avec son décor) ou « En texte » ; gardé le temps de la page, « En bloc » d'abord
  let kind = null;                 // le choix « En bloc » / « En texte » : { row, block, text }
  let titleLabel = null;           // le titre du volet, libellé du choix de la source
  let mode = 'slides';             // 'slides' : le volet « Importer » de la bande, dans une présentation ; 'text' : le volet d'un document, qui insère une diapositive en texte
  const remembered = { slides: null, text: null };   // la source de chacun des deux usages du volet, que `sourceId` porte quand il est ouvert
  let editing = null;              // « Modifier la diapo » : la diapositive du document que le prochain clic remplace (js/slide-copies.js : editTargetAt), ou null : un clic insère au curseur
  let linking = false;             // un import lié en cours (la source se relit et s'écrit) : les clics suivants attendent qu'il ait fini
  let list = null;                 // les miniatures de la source
  let opener = null;               // le bouton qui l'a ouvert : Échap lui rend le clavier
  let open = false;
  let sourceId = null;             // la présentation choisie, gardée d'une ouverture à l'autre
  let source = null;               // ce qui en est lu : { id, contenu, doc, slides, kind, marks } (`slides` : les blocs de premier niveau de chacune, dans le document inerte `doc` ; `kind` : 'slides' pour une présentation, 'pages'
                                   // pour un document ; `marks` : le sens que porte le saut de page qui ouvre chaque page, ou null)
  let rows = [];                   // une rangée par diapositive de la source : { item, thumb, page, drawn, near }
  let chosen = new Set();          // les miniatures choisies ensemble (rangs dans la source) : Ctrl+clic, Maj+clic, Maj+↑ ↓, Ctrl+A ; vide : un clic importe la diapositive seule
  let chosenAt = -1;               // d'où part un Maj+clic ou un Maj+↑ ↓ : la dernière miniature ajoutée au choix (-1 : celle que Tab atteint)
  let many = null;                 // la rangée du choix : { row, count, go, clear }
  let active = 0;                  // la miniature que Tab atteint
  let sizedFor = '';               // la page à laquelle les miniatures sont taillées (geometryKey())
  let said = null;                 // l'indication écrite et le grisé de la liste, pour ne les écrire que quand ils changent : la bande les redemande à chaque transaction
  let reading = null;              // le nom de la source dont le texte arrive de Grist (lecture légère de la table des modèles, js/templates.js) : l'indication le dit tant qu'il n'est pas là
  let readTicket = 0;              // le dernier choix qui a demandé un texte : une lecture qui revient après un autre choix, ou la fermeture du volet, ne change plus rien
  let reloadQueued = false;
  let nearObserver = null;         // dit quelles rangées le volet montre, ou presque (DRAW_AHEAD_PX) : elles seules se dessinent
  let resizeObserver = null;
  let stopPaginated = null;
  let stopBar = null;              // se désabonne de la barre de GFS
  let gutter = 0;                  // ce que la barre de GFS mord du volet, en px (la gouttière qu'elle occupe à droite)

  const container = () => document.getElementById('editor-container');
  const nameOf = tpl => String((tpl && tpl.nom) ?? '');
  const inText = () => mode === 'text';
  // Les pages d'un document (volet « Importer » d'une présentation, source choisie parmi les documents).
  const inPages = () => !inText() && !!source && source.kind === 'pages';
  const isDocument = tpl => (tpl.typeModele || 'document') === 'document';
  const isOff = () => (inText() ? !SlidesEntry.isAvailable() : SlideStrip.isOff());
  const hideIcon = button => { const svg = button.querySelector('svg'); if (svg) svg.setAttribute('aria-hidden', 'true'); };
  const itemOf = target => (target && target.closest ? target.closest('.pp-slide-item') : null);
  const indexOf = (target) => { const item = itemOf(target); return item ? rows.findIndex(r => r.item === item) : -1; };

  // La page des miniatures : celle de la présentation à l'écran (PageLayout), en pixels CSS, et l'échelle qui la ramène à la largeur d'une miniature (`thumbWidth`, celle du volet
  // sans elle). `key` change avec elle. `index` : la page de la source qu'on dessine (le sens d'une page de document peut changer de l'une à l'autre).
  function geometry(thumbWidth, index = 0) {
    const own = ownPage(index);
    const width = own ? own.width : PageLayout.getSheetWidthPx();
    const height = own ? own.height : PageLayout.getPageSizePx().height;
    const margins = own ? own.margins : PageLayout.getMarginsPx();
    return { width, height, margins, scale: (thumbWidth || currentThumbWidth()) / width, key: [width, height, margins.top, margins.right, margins.bottom, margins.left].join(' '), own: !!own };
  }
  const currentThumbWidth = () => (window.innerHeight < COMPACT_BELOW_PX ? THUMB_COMPACT_PX : THUMB_WIDTH_PX);
  // Ce qui change la taille des miniatures : leur largeur (la fenêtre basse les réduit) et la page de chacune.
  const geometryKey = () => currentThumbWidth() + ':' + (rows.map((row, index) => geometry(undefined, index).key).join('|') || geometry().key);
  // La page de la source quand ce n'est pas celle de la présentation à l'écran, en pixels CSS : en texte, celle de la présentation source (le document qui reçoit la diapositive n'a pas la même) ; pour une
  // page de document, celle du document, dans le sens de cette page (un saut de page qui porte un sens tourne la page qu'il ouvre et celles qui suivent, js/page-sections.js).
  function ownPage(index) {
    if (!inText() && !inPages()) return null;
    const tpl = sourceId == null ? null : Templates.byId(sourceId);
    const stored = inPages() ? Object.assign({}, tpl && tpl.marginsMm) : SlidesEntry.pageFor(SlidesEntry.TYPE, tpl ? tpl.marginsMm : null);
    return pageFromStored(stored, inPages() ? senseAt(stored.orientation, index) : stored.orientation);
  }
  // La page (taille et marges, en pixels CSS) que dit la colonne Margins d'un modèle (`stored`), dans le sens `orientation`.
  function pageFromStored(stored, orientation) {
    const size = PageLayout.pageSizeMmFor(orientation, stored.format || PageLayout.DEFAULT_FORMAT);
    const px = (mm, fallback) => (Number.isFinite(mm) ? mm : fallback) * PageLayout.MM_TO_PX;
    const side = name => px(stored[name], PageLayout.DEFAULT_MARGIN_MM);
    return { width: size.width * PageLayout.MM_TO_PX, height: size.height * PageLayout.MM_TO_PX, margins: { top: side('top'), right: side('right'), bottom: side('bottom'), left: side('left') } };
  }
  // Le sens de la page `index` d'un document : celui du dernier saut de page qui en porte un, sinon celui du document.
  function senseAt(base, index) {
    let sense = base === PageLayout.LANDSCAPE ? PageLayout.LANDSCAPE : PageLayout.PORTRAIT;
    for (let i = 1; i <= index && source && i < source.marks.length; i++) if (source.marks[i]) sense = source.marks[i];
    return sense;
  }

  // Le volet
  function build() {
    if (panel) return;
    panel = el('aside', 'pp-slide-import');
    panel.hidden = true;
    // Ctrl+Z et Ctrl+Y sur une miniature se traitent ici (undoRedo) et gardent le clavier dans le volet : le raccourci d'Annuler de js/shortcuts.js ne prend pas la touche (`data-own-undo`).
    panel.setAttribute('data-own-undo', '');
    panel.setAttribute('aria-label', I18n.t('slides.import.label'));
    const head = el('div', 'pp-slide-import-head');
    const close = Dom.button('pp-slide-import-close');
    Dom.setMarkup(close, Icons.svg('closeFind'));
    hideIcon(close);
    close.title = I18n.t('common.close');
    close.setAttribute('aria-label', I18n.t('common.close'));
    close.addEventListener('click', () => closePanel(true));
    // Le titre, « Importer depuis », est le libellé du choix de la source, juste dessous : un clic dessus ouvre la liste.
    titleLabel = el('label', 'pp-slide-import-title', I18n.t('slides.import.source'));
    titleLabel.htmlFor = SOURCE_ID;
    head.append(titleLabel, close);
    field = el('div', 'pp-slide-import-field');
    select = el('select');
    select.id = SOURCE_ID;
    select.addEventListener('change', () => choose(select.value));
    field.appendChild(select);
    empty = el('p', 'pp-slide-import-empty', I18n.t('slides.import.noOther'));
    empty.hidden = true;
    // « En bloc » / « En texte » (un document seulement) : deux boutons radio, une flèche passe de l'un à l'autre.
    const kindRow = el('div', 'pp-slide-import-kind');
    kindRow.setAttribute('role', 'radiogroup');
    kindRow.setAttribute('aria-label', I18n.t('slides.block.kindLabel'));
    kindRow.hidden = true;
    const kindButton = (value, labelKey, tipKey) => {
      const button = Dom.button('pp-slide-import-kind-btn');
      button.setAttribute('role', 'radio');
      button.textContent = I18n.t(labelKey);
      button.title = I18n.t(tipKey);
      button.addEventListener('click', () => chooseKind(value, false));
      button.addEventListener('keydown', (event) => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
        event.preventDefault();
        chooseKind(!value, true);
      });
      return button;
    };
    kind = { row: kindRow, block: kindButton(true, 'slides.block.kindBlock', 'slides.block.kindBlockTip'), text: kindButton(false, 'slides.block.kindText', 'slides.block.kindTextTip') };
    kindRow.append(kind.block, kind.text);
    const row = el('label', 'pp-slide-import-keep');
    row.hidden = true;
    const box = el('input');
    box.type = 'checkbox';
    box.id = KEEP_ID;
    box.addEventListener('change', () => { if (inText()) linkText = box.checked; else keepLinked = box.checked; said = null; syncHint(); });
    const label = el('span', null, I18n.t('slides.import.keepLinked'));
    row.append(box, label);
    keep = { row, box, label };
    const formatRow = el('label', 'pp-slide-import-keep');
    formatRow.hidden = true;
    const formatBox = el('input');
    formatBox.type = 'checkbox';
    formatBox.id = FORMAT_ID;
    formatBox.addEventListener('change', () => { keepFormat = formatBox.checked; said = null; syncHint(); });
    const formatLabel = el('span', null, I18n.t('slides.text.keepFormat'));
    formatRow.append(formatBox, formatLabel);
    format = { row: formatRow, box: formatBox, label: formatLabel };
    hint = el('p', 'pp-slide-import-hint');
    hint.id = HINT_ID;
    hint.hidden = true;
    // Le choix de plusieurs miniatures : combien, « Importer » et « Vider le choix » ; la rangée n'est là que tant qu'il y a un choix.
    const manyRow = el('div', 'pp-slide-import-many');
    manyRow.hidden = true;
    const manyCount = el('span', 'pp-slide-import-many-count');
    manyCount.setAttribute('role', 'status');
    const manyGo = Dom.button('pp-slide-import-many-go', I18n.t('slides.import.many.go'));
    manyGo.addEventListener('click', () => { importChosen(); });
    const manyClear = Dom.button('pp-slide-import-many-clear');
    Dom.setMarkup(manyClear, Icons.svg('closeFind'));
    hideIcon(manyClear);
    manyClear.title = I18n.t('slides.import.many.clear');
    manyClear.setAttribute('aria-label', I18n.t('slides.import.many.clear'));
    manyClear.addEventListener('click', () => { clearChoice(); });
    manyRow.append(manyCount, manyGo, manyClear);
    many = { row: manyRow, count: manyCount, go: manyGo, clear: manyClear };
    list = el('div', 'pp-slide-import-list');
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-multiselectable', 'true');
    list.setAttribute('aria-describedby', HINT_ID);
    panel.append(head, field, empty, kind.row, keep.row, format.row, hint, many.row, list);
    document.body.appendChild(panel);
    // La liste avec recherche ; sans elle (une erreur), le <select> natif reste et sert de même.
    try { SearchSelect.attachTemplates(select); } catch (e) { console.warn('[SlideImport] liste avec recherche indisponible, liste native gardée', e); }
    wireList();
    panel.addEventListener('keydown', onPanelKey);
  }

  // Les mots du volet, selon ce qu'il fait (importer une diapositive dans une présentation, ou l'insérer en texte dans un document).
  function applyMode() {
    const text = inText();
    panel.setAttribute('aria-label', I18n.t(text ? 'slides.text.label' : 'slides.import.label'));
    titleLabel.textContent = I18n.t(text ? 'slides.text.source' : 'slides.import.source');
    empty.textContent = I18n.t(text ? 'slides.text.noPresentation' : 'slides.import.noOther');
    said = null;
  }

  // Ouvrir, fermer
  // `from` : le bouton « Importer » ; `byKeyboard` : le clavier va dans le volet (sur la miniature qu'il avait, ou sur le choix de la source), sinon il reste où il est. `asText` : le volet d'un
  // document (la ligne « Diapositive d'une présentation… » du menu), qui insère en texte ; la case y est décochée à chaque ouverture.
  function openPanel(from, byKeyboard, asText) {
    build();
    const next = asText ? 'text' : 'slides';
    if (open && mode !== next) closePanel(false, true);
    if (mode !== next) { remembered[mode] = sourceId; mode = next; sourceId = remembered[next]; }
    if (!open) { keepFormat = false; linkText = false; }
    applyMode();
    opener = asText ? null : (from || opener);
    if (!open) {
      open = true;
      panel.hidden = false;
      document.body.classList.add('pp-slide-import-on');
      if (opener) opener.setAttribute('aria-expanded', 'true');
      observe();
      place();
      // Le document a une marge de plus à droite : la page se réajuste à la largeur qui reste, et sa pagination se refait.
      SlidesEntry.relayout();
    }
    reload();
    if (byKeyboard) focusInside();
  }
  // `returnFocus` : le clavier revient au bouton « Importer », comme quand il était dans le volet qui se ferme. `quiet` : la bande se cache, et refait elle-même la page.
  function closePanel(returnFocus, quiet) {
    if (!open) return;
    const hadFocus = panel.contains(document.activeElement);
    open = false;
    panel.hidden = true;
    document.body.classList.remove('pp-slide-import-on');
    document.body.style.removeProperty('--pp-slide-import-bar');
    gutter = 0;
    if (opener) opener.setAttribute('aria-expanded', 'false');
    unobserve();
    clearRows();
    source = null;
    said = null;
    reading = null;
    readTicket++;
    editing = null;
    const wasText = inText();
    remembered[mode] = sourceId;
    mode = 'slides';
    sourceId = remembered.slides;
    if (!quiet) SlidesEntry.relayout();
    if (!(returnFocus || hadFocus)) return;
    // Le clavier revient au bouton « Importer » ; en texte, au document.
    if (wasText) { const editor = EditorCore.getEditor(); if (editor && !editor.isDestroyed) editor.commands.focus(); } else if (opener && opener.isConnected) opener.focus();
  }
  // « Modifier la diapo » (20/11, « quand on clique sur la diapo importée, ça devrait rouvrir le menu » ; la barre flottante de la diapositive et son double clic) : le volet s'ouvre sur la diapositive
  // du document que `target` désigne (js/slide-copies.js : editTargetAt) - sa présentation choisie, sa diapositive mise en évidence, les choix qu'elle avait (« En bloc » ou « En texte », « Garder
  // liée », la mise en forme d'origine). Le clic suivant sur une miniature la REMPLACE, à sa place, d'un seul pas d'annulation, avec les choix du moment ; ensuite le volet insère de nouveau au
  // curseur. Sans présentation connue (un bloc d'avant qui n'a pas gardé son origine, une présentation supprimée) il s'ouvre sans diapositive choisie, pour qu'on la désigne dans la liste.
  function openFor(target) {
    build();
    const model = target.model != null ? Templates.byId(target.model) : null;
    const known = model && model.typeModele === SlidesEntry.TYPE ? model : null;
    editing = target;
    if (known) { remembered.text = known.id; if (open && inText()) sourceId = known.id; }
    openPanel(null, false, true);
    linkText = !!target.linked;
    asBlock = !!target.asBlock;
    keepFormat = !!target.keepFormat;
    said = null;
    syncHint();
    markCurrent();
  }
  // La clé d'une diapositive de la source, pour retrouver celle d'un bloc posé sans lien : l'empreinte de son texte.
  const textKeyOf = index => SlideLinks.hashOf(cleanCopy(index).textContent || '');
  // Le rang, dans la source à l'écran, de la diapositive que `editing` remplace (-1 : on ne le sait pas, ou ce n'est pas la présentation d'où elle vient).
  function editedIndex() {
    if (!editing || !source || editing.model == null || String(source.id) !== String(editing.model)) return -1;
    if (editing.index >= 0) return editing.index < rows.length ? editing.index : -1;
    if (editing.rank >= 0) {
      const same = editing.h ? source.slides.findIndex((slide, index) => textKeyOf(index) === editing.h) : -1;
      if (same >= 0) return same;
      return editing.rank < rows.length ? editing.rank : -1;
    }
    return -1;
  }
  // Met en évidence la miniature de la diapositive qu'on modifie, et la montre.
  function markCurrent() {
    const at = editedIndex();
    rows.forEach((row, index) => { row.item.classList.toggle('pp-slide-current', index === at); if (index === at) row.item.setAttribute('aria-current', 'true'); else row.item.removeAttribute('aria-current'); });
    if (at >= 0) {
      setActive(at, false);
      rows[at].item.scrollIntoView({ block: 'nearest' });
    }
  }
  // La modification est faite (ou la diapositive n'est plus là) : le volet insère de nouveau au curseur.
  function endEditing() {
    if (!editing) return;
    editing = null;
    rows.forEach((row) => { row.item.classList.remove('pp-slide-current'); row.item.removeAttribute('aria-current'); });
    said = null;
    syncHint();
  }
  // Ce que l'insertion en cours remplace, relu à l'instant où elle se fait (le texte a pu bouger depuis le clic) : { range, like, except } ; `range` null sans « Modifier la diapo » ; `gone` quand la
  // diapositive à remplacer n'est plus dans le document (rien n'est posé, le coin d'état le dit).
  function replacing(editor) {
    if (!editing) return { range: null, like: null, except: null, gone: false };
    const range = SlideCopies.rangeOf(editor, editing);
    return { range, like: SlideCopies.blockAttrsOf(editor, editing), except: editing.match, gone: !range };
  }
  function sayGone() {
    SlidesEntry.status(I18n.t('slides.edit.gone'), true);
    endEditing();
  }
  function toggle(from, byKeyboard) {
    if (open) closePanel(byKeyboard); else openPanel(from, byKeyboard);
  }
  // Le volet d'un document (js/slides-entry.js : registerTextImport). `screen` : ce que l'écran montre ({ type, editing }) ; le volet se ferme dès que l'écran n'est plus un document en Édition.
  function openText(byKeyboard) { openPanel(null, byKeyboard, true); }
  function syncScreen(screen) {
    if (!open || !inText()) return;
    if (screen.type === 'document' && screen.editing) sync(true); else closePanel(false);
  }
  function focusInside() {
    if (rows.length) rows[active].item.focus();
    else if (!field.hidden) select.focus();
    else panel.querySelector('.pp-slide-import-close').focus();
  }

  // Ce que montre le volet, relu à chaque ouverture et quand l'écran change (une autre présentation à l'écran, l'extension allumée ou éteinte) : les sources possibles, la source
  // (relue si son HTML a changé), ses miniatures et l'indication.
  function reload() {
    fillSources();
    readSource();
    syncRows();
    syncHint();
    markCurrent();
  }
  // Rappelé par la bande : à chaque changement de son texte ou de son curseur, l'indication (`full` faux) ; quand l'écran change (`full`), tout ce que montre le volet, une fois
  // l'ouverture en cours finie : js/main.js montre la bande d'une présentation qui s'ouvre avant d'en faire le modèle courant (Templates.isCurrent), que la liste des sources écarte.
  function sync(full) {
    if (!open) return;
    if (!full) { syncHint(); return; }
    if (reloadQueued) return;
    reloadQueued = true;
    queueMicrotask(() => { reloadQueued = false; if (open) reload(); });
  }

  // Les sources possibles, par nom : dans une présentation, les autres présentations du document et ses documents (leurs pages deviennent des diapositives) ; dans un document, toutes les présentations.
  // La source choisie le reste tant qu'elle est là et qu'elle n'est pas celle à l'écran ; sinon le choix revient à « — Choisir une présentation ou un document — ».
  function fillSources() {
    const lang = I18n.getLang() === 'en' ? 'en' : 'fr';
    const found = Templates.getCached().filter(tpl => (tpl.typeModele === SlidesEntry.TYPE ? (inText() || !Templates.isCurrent(tpl.id)) : !inText() && isDocument(tpl)))
      .sort((a, b) => nameOf(a).localeCompare(nameOf(b), lang, { numeric: true, sensitivity: 'base' }));
    if (!found.some(tpl => String(tpl.id) === String(sourceId))) sourceId = null;
    const placeholder = Dom.option('', I18n.t(inText() ? 'slides.import.choose' : 'slides.page.choose'));
    placeholder.disabled = true;
    select.replaceChildren(placeholder, ...found.map(tpl => Dom.option(String(tpl.id), nameOf(tpl))));
    select.value = sourceId == null ? '' : String(sourceId);
    SearchSelect.sync(select);
    field.hidden = !found.length;
    empty.hidden = found.length > 0;
    // Le document s'est ouvert avant la fin de la lecture de la liste (js/early-open.js) : les autres présentations n'y sont pas encore, le volet se remplit à son arrivée.
    if (!Templates.isComplete()) Templates.whenComplete().then(() => { if (open) reload(); });
  }
  function choose(value) {
    const tpl = value ? Templates.getCached().find(t => String(t.id) === value) : null;
    sourceId = tpl ? tpl.id : null;
    readSource();
    syncRows();
    syncHint();
    markCurrent();
  }

  // La source, lue de son HTML enregistré (le cache des modèles, js/templates.js), une fois tant qu'il ne change pas : assainie et inerte (HtmlSanitize.parseInert), puis coupée à ses sauts
  // de page de premier niveau, comme la bande coupe le texte de l'éditeur (une présentation qui finit sur un saut de page finit sur une diapositive vide). Les miniatures et l'import en
  // prennent des copies, qu'aucun HTML réécrit ne remplace à l'affichage.
  function readSource() {
    reading = null;
    const tpl = sourceId == null ? null : Templates.byId(sourceId);
    if (!tpl) { source = null; clearRows(); return; }
    // Un gros texte que la liste légère de la table n'a pas rapporté : il se demande à Grist, et le volet se remplit à son arrivée (jamais d'un texte vide pris pour la source).
    if (tpl.chargee === false) { source = null; clearRows(); fetchSource(tpl); return; }
    const contenu = String(tpl.contenu || '');
    // Le même texte relu par le cache est une autre chaîne : gardée, la comparaison suivante est immédiate.
    if (source && String(source.id) === String(tpl.id) && source.contenu === contenu) { source.contenu = contenu; return; }
    const body = HtmlSanitize.parseInert(contenu);
    const slides = [[]];
    const marks = [null];
    Array.from(body.childNodes).forEach((node) => {
      if (node.nodeType === Node.ELEMENT_NODE && node.classList.contains('page-break-marker')) { slides.push([]); marks.push(PageSections.senseOf(node)); return; }
      if (node.nodeType === Node.TEXT_NODE && !node.nodeValue.trim()) return;
      slides[slides.length - 1].push(node);
    });
    source = { id: tpl.id, contenu, body, doc: body.ownerDocument, slides, marks, kind: tpl.typeModele === SlidesEntry.TYPE ? 'slides' : 'pages' };
    clearRows();
  }
  // Demande le texte de la source choisie à Grist (Templates.ensureLoaded : seule sa ligne est lue), puis dessine ce que le volet montrait. Un échec laisse le volet sans miniatures, sans relire en boucle.
  function fetchSource(tpl) {
    const ticket = ++readTicket;
    reading = nameOf(tpl);
    Templates.ensureLoaded([tpl.id]).then(() => {
      if (ticket !== readTicket) return;
      reading = null;
      if (!open) return;
      const entry = Templates.byId(tpl.id);
      if (entry && entry.chargee !== false && String(sourceId) === String(tpl.id)) { readSource(); syncRows(); }
      syncHint();
      markCurrent();
    });
  }
  // L'indication quand il n'y a pas de source : « Lecture de ... dans Grist » tant que son texte arrive, sinon `fallback`.
  const idleText = fallback => (reading ? I18n.t('status.templateReading', { name: reading }) : fallback);
  // Une copie des blocs de la diapositive `index`, dans le document inerte de la source, sans ce qui appartient à la source : ses images répétées sur toutes les pages (le fond de ses
  // pages) et ses commentaires (leurs fils vivent dans sa table), comme la copie d'un Ctrl+C (slide-strip.js:slideForClipboard).
  function cleanCopy(index) {
    const holder = source.doc.createElement('div');
    source.slides[index].forEach(node => holder.appendChild(node.cloneNode(true)));
    holder.querySelectorAll('img').forEach((img) => { if (PageLayer.isRepeatedEl(img)) img.remove(); });
    holder.querySelectorAll('span.comment-mark').forEach(span => span.replaceWith(...span.childNodes));
    holder.querySelectorAll('div.' + SlideLinks.CLASS).forEach(tag => tag.remove());
    return holder;
  }

  // Les miniatures
  // Une rangée par diapositive de la source, taillée à la page ; ses miniatures se dessinent quand la liste les montre (onNear), toutes d'un coup sans observateur (navigateur ancien).
  function syncRows() {
    if (!source) { list.removeAttribute('aria-label'); return; }
    list.setAttribute('aria-label', I18n.t(inPages() ? 'slides.page.list' : 'slides.import.list', { name: nameOf(Templates.byId(source.id)) }));
    if (!rows.length) {
      const total = source.slides.length;
      rows = source.slides.map((nodes, index) => makeRow(index, total));
      list.append(...rows.map(r => r.item));
      list.scrollTop = 0;
      sizedFor = '';
      setActive(0, false);
    }
    const key = geometryKey();
    if (sizedFor !== key) {
      sizedFor = key;
      rows.forEach((r, index) => { size(r, geometry(undefined, index)); r.drawn = false; });
    }
    draw();
  }
  function makeRow(index, total) {
    const item = el('div', 'pp-slide-item');
    item.setAttribute('role', 'option');
    item.setAttribute('aria-label', I18n.t(inPages() ? 'slides.page.item' : 'slides.strip.item', { n: index + 1, total }));
    item.tabIndex = -1;
    const side = el('div', 'pp-slide-side');
    side.setAttribute('aria-hidden', 'true');
    side.appendChild(el('span', 'pp-slide-num', String(index + 1)));
    const thumb = el('div', 'pp-slide-thumb');
    thumb.setAttribute('aria-hidden', 'true');
    const page = el('div', 'pp-slide-page tiptap');
    page.inert = true;
    thumb.appendChild(page);
    item.append(side, thumb);
    if (nearObserver) nearObserver.observe(item);
    return { item, thumb, page, drawn: false, near: !nearObserver };
  }
  function clearRows() {
    hideZoom();
    rows.forEach((r) => { if (nearObserver) nearObserver.unobserve(r.item); r.item.remove(); });
    rows = [];
    active = 0;
    chosen = new Set();
    chosenAt = -1;
    if (many) many.row.hidden = true;
  }
  function size(r, g) {
    r.thumb.style.height = Math.round(g.height * g.scale) + 'px';
    r.page.style.width = g.width + 'px';
    r.page.style.height = g.height + 'px';
    r.page.style.transform = 'scale(' + g.scale + ')';
    // La page d'une présentation vue d'un document : ses marges et sa taille, que les cadres libres et le fond lisent (css/free-frame.css), sont les siennes, pas celles du document.
    if (!g.own) return;
    ['top', 'right', 'bottom', 'left'].forEach(side => r.page.style.setProperty('--pp-margin-' + side, g.margins[side] + 'px'));
    r.page.style.setProperty('--pp-page-width', g.width + 'px');
    r.page.style.setProperty('--pp-page-height', g.height + 'px');
  }
  // La miniature de `html` (une diapositive, déjà sans ce qui n'appartient qu'à sa présentation) dans `host`, large de `width` pixels, dessinée comme celles du volet : la fenêtre
  // « Demander » des diapositives liées (slide-links-ui.js) y montre ses deux versions. `host` doit être affiché : la place des images en calque se lit sur la page.
  function paint(host, html, width, geom) {
    const g = geom || geometry(width);
    const thumb = el('div', 'pp-slide-thumb');
    thumb.setAttribute('aria-hidden', 'true');
    thumb.style.width = width + 'px';
    const page = el('div', 'pp-slide-page tiptap');
    page.inert = true;
    thumb.appendChild(page);
    size({ thumb, page }, g);
    const body = HtmlSanitize.parseInert(html);
    ExternalImages.blockIn(body, { zoom: g.scale });
    page.replaceChildren(...body.childNodes);
    host.replaceChildren(thumb);
    placeLayers(layersOf(page), g);
  }
  // Dessine les miniatures que la liste montre, ou presque, et qui ne le sont pas encore : toutes les copies d'abord, puis toutes les lectures de la mise en page, puis toutes les
  // places des images en calque (le navigateur ne refait sa mise en page qu'une fois). Une image d'un autre site y montre son cadre « Afficher » (js/external-images.js).
  function draw() {
    if (!open || !source) return;
    const due = rows.filter(r => r.near && !r.drawn);
    if (!due.length) return;
    due.forEach((r) => {
      const index = rows.indexOf(r);
      const copy = cleanCopy(index);
      ExternalImages.blockIn(copy, { zoom: geometry(undefined, index).scale });
      r.page.replaceChildren(...copy.childNodes);
      r.drawn = true;
    });
    due.map(r => ({ layers: layersOf(r.page), g: geometry(undefined, rows.indexOf(r)) })).forEach(({ layers, g }) => placeLayers(layers, g));
  }
  // Les images en calque d'une miniature qui ont leur grille (page, gauche et haut sur cette page), et si chacune est posée sur la page même (`flat` : pas dans un bloc qui la place
  // lui-même).
  function layersOf(page) {
    return Array.from(page.querySelectorAll(LAYERED)).map(img => ({ img, grid: PageLayer.gridOfEl(img) })).filter(layer => layer.grid)
      .map(layer => Object.assign(layer, { flat: layer.img.offsetParent === page }));
  }
  // Une image en calque enregistrée se place par son `top`, compté depuis le haut du texte entier de sa présentation : dans la miniature, posée sur la page même, elle reprend sa place
  // sur sa page, celle de sa grille (comme dans la bande, slide-strip.js:placeLayers), la page de la miniature étant la première de la diapositive, celle de ses images en calque
  // (la plus petite) ; une image d'une page suivante (une diapositive qui dépasse) tombe sous la miniature, avec le reste de cette page.
  function placeLayers(layers, g) {
    if (!layers.length) return;
    const first = Math.min(...layers.map(layer => layer.grid.pageIndex));
    layers.forEach(({ img, grid, flat }) => {
      if (!flat) return;
      img.style.left = (g.margins.left + grid.leftPt * PT_TO_PX) + 'px';
      img.style.top = (g.margins.top + grid.topPt * PT_TO_PX + (grid.pageIndex - first) * g.height) + 'px';
    });
  }
  // Les rangées qui entrent dans le volet, ou presque, se dessinent.
  function onNear(entries) {
    let arrived = false;
    entries.forEach((entry) => {
      const r = rows.find(candidate => candidate.item === entry.target);
      if (!r) return;
      if (entry.isIntersecting && !r.near) arrived = true;
      r.near = entry.isIntersecting;
    });
    if (arrived) draw();
  }
  // Après chaque pagination : la page a pu changer (format, sens, marges), et les miniatures avec elle.
  function onPaginated() {
    if (open && rows.length && geometryKey() !== sizedFor) syncRows();
  }

  // L'indication sous le choix de la source : après quelle diapositive l'import se pose (celle du curseur), ou pourquoi il est grisé.
  // La case « Garder liée » se montre avec la source, grisée avec sa raison quand un lien ne peut pas se poser (l'import est alors une copie : la case s'y montre décochée).
  function syncHint() {
    if (inText()) { syncTextHint(); return; }
    if (inPages()) { syncPageHint(); return; }
    const off = isOff();
    const reason = SlideLinks.blockedReason();
    const blocked = off ? SlidesEntry.reason() : (reason ? I18n.t(reason) : '');
    const linked = keepLinked && !blocked;
    const text = !source ? idleText('') : off ? SlidesEntry.reason() : I18n.t(linked ? 'slides.import.hintLinked' : 'slides.import.hint', { n: SlideStrip.current() + 1 });
    const state = text + '|' + off + '|' + blocked + '|' + keepLinked;
    if (state === said) return;
    said = state;
    hint.textContent = text;
    hint.hidden = !text;
    list.setAttribute('aria-disabled', off ? 'true' : 'false');
    keep.row.hidden = !source;
    keep.box.checked = linked;
    keep.box.disabled = !!blocked;
    keep.row.classList.toggle('pp-slide-import-keep-off', !!blocked);
    keep.row.title = blocked || I18n.t('slides.import.keepLinkedTip');
    format.row.hidden = true;
    kind.row.hidden = true;
  }
  // En texte : l'indication dit où la diapositive arrive, ou pourquoi le volet est grisé ; les cases « Garder liée » (grisée avec sa raison quand un lien ne peut pas se poser : la case s'y montre
  // décochée) et « Garder la mise en forme d'origine » se montrent avec la source.
  function syncTextHint() {
    const off = isOff();
    const reason = SlideLinks.blockedReason();
    const blocked = off ? SlidesEntry.reason() : (reason ? I18n.t(reason) : '');
    const linked = linkText && !blocked;
    const hintKey = asBlock ? (linked ? 'slides.block.hintLinked' : 'slides.block.hint')
      : linked ? (keepFormat ? 'slides.copy.hintLinkedKeep' : 'slides.copy.hintLinked') : (keepFormat ? 'slides.text.hintKeep' : 'slides.text.hint');
    const text = !source ? idleText(editing ? I18n.t('slides.edit.pick') : '') : off ? SlidesEntry.reason() : I18n.t(editing ? 'slides.edit.hint' : hintKey);
    const state = 'text|' + text + '|' + off + '|' + blocked + '|' + linkText + '|' + keepFormat + '|' + asBlock + '|' + !!editing;
    if (state === said) return;
    said = state;
    hint.textContent = text;
    hint.hidden = !text;
    list.setAttribute('aria-disabled', off ? 'true' : 'false');
    keep.row.hidden = !source;
    keep.box.checked = linked;
    keep.box.disabled = !!blocked;
    keep.row.classList.toggle('pp-slide-import-keep-off', !!blocked);
    keep.row.title = blocked || I18n.t(asBlock ? 'slides.block.keepLinkedTip' : 'slides.copy.keepLinkedTip');
    kind.row.hidden = !source;
    kind.block.setAttribute('aria-checked', asBlock ? 'true' : 'false');
    kind.text.setAttribute('aria-checked', asBlock ? 'false' : 'true');
    kind.block.tabIndex = asBlock ? 0 : -1;
    kind.text.tabIndex = asBlock ? -1 : 0;
    kind.row.classList.toggle('pp-slide-import-kind-off', off);
    // La mise en forme d'origine ne vaut que pour le texte : une diapositive en bloc a toujours la sienne.
    format.row.hidden = !source || asBlock;
    format.box.checked = keepFormat;
    format.box.disabled = off;
    format.row.classList.toggle('pp-slide-import-keep-off', off);
    format.row.title = off ? SlidesEntry.reason() : I18n.t('slides.text.keepFormatTip');
  }
  // « En bloc » ou « En texte » : le choix se garde le temps de la page ; `focus` : le clavier suit le bouton choisi.
  function chooseKind(block, focus) {
    asBlock = !!block;
    said = null;
    syncHint();
    if (focus) (asBlock ? kind.block : kind.text).focus();
  }
  // Une page de document : l'indication dit où les diapositives arrivent, ou pourquoi le volet est grisé ; les cases « Garder liée » (grisée avec sa raison quand un lien ne peut pas se poser : la case s'y montre
  // décochée) et « Garder la mise en forme d'origine » se montrent avec la source.
  function syncPageHint() {
    const off = isOff();
    const reason = SlideLinks.blockedReason();
    const blocked = off ? SlidesEntry.reason() : (reason ? I18n.t(reason) : '');
    const linked = keepLinked && !blocked;
    const hintKey = linked ? (keepFormat ? 'slides.page.hintLinkedKeep' : 'slides.page.hintLinked') : (keepFormat ? 'slides.page.hintKeep' : 'slides.page.hint');
    const text = !source ? idleText('') : off ? SlidesEntry.reason() : I18n.t(hintKey, { n: SlideStrip.current() + 1 });
    const state = 'page|' + text + '|' + off + '|' + blocked + '|' + keepLinked + '|' + keepFormat;
    if (state === said) return;
    said = state;
    hint.textContent = text;
    hint.hidden = !text;
    list.setAttribute('aria-disabled', off ? 'true' : 'false');
    keep.row.hidden = !source;
    keep.box.checked = linked;
    keep.box.disabled = !!blocked;
    keep.row.classList.toggle('pp-slide-import-keep-off', !!blocked);
    keep.row.title = blocked || I18n.t('slides.page.keepLinkedTip');
    kind.row.hidden = true;
    format.row.hidden = !source;
    format.box.checked = keepFormat;
    format.box.disabled = off;
    format.row.classList.toggle('pp-slide-import-keep-off', off);
    format.row.title = off ? SlidesEntry.reason() : I18n.t('slides.page.keepFormatTip');
  }
  // La miniature que Tab atteint (la liste est un seul arrêt de Tab) ; `focus` : le clavier y va.
  function setActive(index, focus) {
    if (!rows.length) return;
    active = Math.max(0, Math.min(index, rows.length - 1));
    rows.forEach((r, i) => {
      r.item.tabIndex = i === active ? 0 : -1;
      // Avec un choix, « sélectionnée » veut dire « choisie » ; sans, c'est celle que Tab atteint, comme avant.
      r.item.setAttribute('aria-selected', (chosen.size ? chosen.has(i) : i === active) ? 'true' : 'false');
    });
    if (focus) rows[active].item.focus();
  }

  // Le choix de plusieurs miniatures (Ctrl+clic, Maj+clic, Maj+↑ ↓, Ctrl+Espace, Ctrl+A)
  // Pas de choix pendant « Modifier la diapo » (un clic y remplace une seule diapositive) ni sans miniatures.
  const canChoose = () => !editing && !!source && rows.length > 0 && !isOff();
  const rangeOf = (from, to) => Array.from({ length: Math.abs(to - from) + 1 }, (_, k) => Math.min(from, to) + k);
  // Redessine ce qui dit le choix : le cadre des miniatures choisies, « N choisies » et les deux boutons.
  function syncChoice() {
    rows.forEach((r, i) => r.item.classList.toggle('pp-slide-chosen', chosen.has(i)));
    setActive(active, false);
    if (!many) return;
    many.row.hidden = !chosen.size;
    if (chosen.size) many.count.textContent = I18n.t(inPages() ? 'slides.page.many.count' : 'slides.import.many.count', { n: chosen.size });
  }
  function clearChoice() {
    if (!chosen.size && chosenAt < 0) return;
    chosen = new Set();
    chosenAt = -1;
    syncChoice();
  }
  // `how` : 'toggle' (Ctrl+clic : celle-ci entre ou sort du choix), 'range' (Maj+clic : le choix devient de la dernière atteinte à celle-ci) ou 'rangeadd' (Ctrl+Maj+clic : cette plage s'ajoute au choix, comme chez GFS).
  function chooseAt(index, how) {
    if (!canChoose() || index < 0 || index >= rows.length) return;
    hideZoom();
    if (Dom.isRange(how)) {
      const from = chosenAt >= 0 ? chosenAt : active;
      chosen = new Set(how === 'rangeadd' ? [...chosen, ...rangeOf(from, index)] : rangeOf(from, index));
      chosenAt = from;
    } else {
      chosen = new Set(chosen);
      if (chosen.has(index)) chosen.delete(index); else chosen.add(index);
      chosenAt = index;
    }
    active = index;
    syncChoice();
    if (list.contains(document.activeElement)) rows[index].item.focus();
  }
  function chooseAll() {
    if (!canChoose()) return;
    chosen = new Set(rangeOf(0, rows.length - 1));
    chosenAt = 0;
    syncChoice();
  }

  // Importer
  // La diapositive `index` de la source, après celle du curseur (SlideStrip.importAfterCurrent) ; le coin d'état le dit. Une diapositive vide arrive comme « Ajouter » en pose une.
  // Grisé (l'extension éteinte), il explique.
  function importSlide(index) {
    if (!source || !source.slides[index]) return;
    if (linking) { SlidesEntry.status(I18n.t('slides.pending.wait')); return; }
    if (isOff()) { SlidesEntry.explainOff(); return; }
    if (inText()) {
      const linked = linkText && !SlideLinks.blockedReason();
      if (asBlock) { if (linked) insertLinkedBlock(index); else insertBlock(index); } else if (linked) insertLinkedText(index); else insertText(index);
      return;
    }
    if (inPages()) { if (keepLinked && !SlideLinks.blockedReason()) importLinkedPage(index); else importPage(index); return; }
    if (keepLinked && !SlideLinks.blockedReason()) { importLinked(index); return; }
    const markup = cleanCopy(index).innerHTML;
    if (!SlideStrip.importAfterCurrent(markup.trim() ? markup : '<p></p>')) return;
    SlidesEntry.status(I18n.t('slides.import.done', { n: index + 1, name: nameOf(Templates.byId(source.id)) }));
    setActive(index, list.contains(document.activeElement));
  }
  // « En texte » : la diapositive `index` de la source devient du texte du document, à l'endroit du curseur (js/slide-text.js), par le collage de l'éditeur (EditorView.pasteHTML : ses nettoyages, ses
  // images) et dans un pas d'annulation à lui, que l'historique ne joint pas à la frappe d'avant ; le curseur reste après le texte inséré, si bien que les insertions se suivent. Le coin d'état dit ce
  // qui n'est pas entré. Une diapositive vide n'insère rien.
  function insertText(index) {
    const editor = EditorCore.getEditor();
    if (!editor || editor.isDestroyed || !editor.isEditable) return;
    const name = nameOf(Templates.byId(source.id));
    if (HeaderFooterPreview.getHfMode()) { SlidesEntry.status(I18n.t('slides.text.notHere'), true); return; }
    const copy = cleanCopy(index);
    const result = SlideText.toDocument(copy, { keepFormat });
    const byKeyboard = list.contains(document.activeElement);
    setActive(index, byKeyboard);
    if (result.blank) { SlidesEntry.status(I18n.t('slides.text.empty', { n: index + 1, name })); return; }
    const { view } = editor;
    // « Modifier la diapo » : le texte prend la place de la diapositive d'avant, en un seul pas d'annulation (comme une copie liée, sans son repère).
    const replaced = replacing(editor);
    if (replaced.gone) { sayGone(); return; }
    if (replaced.range) SlideCopies.insert(editor, { html: copy.innerHTML, link: null, keepFormat, replace: replaced.range });
    else {
      view.dispatch(view.state.tr.setMeta('closeHistory$', true));
      view.pasteHTML(copy.innerHTML);
      SlideText.leaveBlockAtEnd(view);
    }
    if (replaced.range) endEditing();
    // À la souris, le clavier revient dans le texte, là où le curseur s'est posé (après la diapositive) ; au clavier, il reste sur la miniature, pour la suivante.
    if (!byKeyboard) editor.commands.focus();
    const said = I18n.t('slides.text.done', { n: index + 1, name });
    const dropped = SlideText.report(result.dropped);
    SlidesEntry.status(dropped ? said + ' ' + dropped : said);
  }
  // Le cadre « chargement » de la diapositive `index` dans le document, à la place où elle se posera, jusqu'à ce qu'elle y soit (js/slide-copies.js : startPending) : une diapositive d'un gros
  // PowerPoint met plusieurs secondes à se lier et à se dessiner, la page reste libre pendant ce temps. `at()` : où elle se pose maintenant, `release()` : le cadre part (idempotent).
  // Rien de tel quand « Modifier la diapo » remplace une diapositive : l'ancienne reste à l'écran jusqu'à la nouvelle.
  function holdPlace(editor, index, name) {
    if (editing) return null;
    const id = SlideCopies.startPending(editor, I18n.t('slides.pending.label', { n: index + 1, name }));
    return id == null ? null : { id, at: () => SlideCopies.pendingAt(editor, id), release: () => SlideCopies.endPending(editor, id) };
  }
  // Laisse la page dessiner le cadre avant le premier pas lourd (une image au plus, 120 ms sinon : un onglet caché ne dessine rien).
  const paintFirst = () => new Promise((resolve) => {
    const late = setTimeout(resolve, 120);
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(() => { clearTimeout(late); resolve(); }, 0));
  });
  // « En texte », « Garder liée » : la source relue reçoit le repère de la diapositive (SlideLinks.anchorSource), puis le texte arrive à l'endroit du curseur avec le sien, lié (js/slide-copies.js), en
  // un seul pas d'annulation. Pendant ce temps, le document à l'écran ne doit pas changer. Ce qui empêche le lien se dit sur la ligne d'état, et rien n'est inséré ; une source changée depuis que le
  // volet l'a lue se relit, pour que la personne choisisse de nouveau. Une diapositive déjà liée à ce document, ou vide, arrive comme sans la case (une vide n'écrit rien dans sa source).
  async function insertLinkedText(index) {
    const editor = EditorCore.getEditor();
    if (!editor || editor.isDestroyed || !editor.isEditable) return;
    const id = source.id;
    const name = nameOf(Templates.byId(id));
    if (HeaderFooterPreview.getHfMode()) { SlidesEntry.status(I18n.t('slides.text.notHere'), true); return; }
    if (SlideText.toDocument(cleanCopy(index), { keepFormat }).blank) { insertText(index); return; }
    const here = Templates.getCurrentId();
    const byKeyboard = list.contains(document.activeElement);
    linking = true;
    const hold = holdPlace(editor, index, name);
    SlidesEntry.status(I18n.t('slides.link.linking', { name }));
    try {
      await paintFirst();
      const { html, link } = await SlideLinks.anchorSource(editor, id, index, source.contenu, source.body);
      if (!open || EditorCore.getEditor() !== editor || String(Templates.getCurrentId()) !== String(here) || !source || String(source.id) !== String(id)) return;
      if (isOff()) { SlidesEntry.explainOff(); return; }
      if (SlideCopies.linkedFrom(editor, id, editing && editing.match).has(link.linkSlide)) {
        insertText(index);
        SlidesEntry.status(I18n.t('slides.link.already', { n: index + 1, name }));
        return;
      }
      const replaced = replacing(editor);
      if (replaced.gone) { sayGone(); return; }
      const place = !replaced.range && hold ? hold.at() : null;
      const result = SlideCopies.insert(editor, { html, link, keepFormat, replace: replaced.range || (place && place.range), leave: !!place && !place.untouched, pending: place ? hold.id : null });
      if (replaced.range && !result.blank) endEditing();
      setActive(index, byKeyboard);
      if (result.blank) { SlidesEntry.status(I18n.t('slides.text.empty', { n: index + 1, name })); return; }
      // À la souris, le clavier revient dans le texte, là où le curseur s'est posé (après la copie) ; au clavier, il reste sur la miniature, pour la suivante.
      if (!byKeyboard && !(place && !place.untouched)) editor.commands.focus();
      const said = I18n.t('slides.copy.done', { n: index + 1, name });
      const dropped = SlideText.report(result.dropped);
      SlidesEntry.status(dropped ? said + ' ' + dropped : said);
    } catch (error) {
      if (!error || !error.reason) console.warn('[SlideImport] copie liée en échec', error);
      SlidesEntry.status(I18n.t((error && error.reason) || 'slides.link.failed', { name }), true);
      if (error && (error.reason === 'slides.link.changed' || error.reason === 'slides.link.gone') && open) reload();
    } finally {
      linking = false;
      if (hold) hold.release();
    }
  }
  // « En bloc » (demande du 12/11, carte « Un bloc comme une image ») : la diapositive `index` arrive dans le document en UNE image, dessinée comme la miniature (son décor, son logo, son numéro, ses
  // tableaux), large comme le texte, qu'on sélectionne, redimensionne et supprime d'un geste ; l'image garde le texte de la diapositive (Ctrl+F, texte alternatif). Le dessin est asynchrone (le
  // navigateur peint la page dans un SVG, puis un canevas : extensions/diapositives/slide-raster.js) ; pendant ce temps, les clics suivants attendent (`linking`), et rien ne s'insère si le document
  // ou la source a changé entre-temps. La largeur est celle du texte du document, 16:9 par la source : la personne la règle ensuite aux poignées. Un seul pas d'annulation.
  // La photo de `html` (une diapositive, sans repère) à la page de la présentation `tpl`, dessinée hors de l'écran à l'échelle 1. `at` : { rank, total }, la place de la diapositive dans sa présentation
  // (13/11, « mon numéro de page apparaît en # vert ») : sa pastille de numéro y est écrite en texte de la diapositive, comme la Lecture et les exports, non laissée en espace réservé « # ».
  const breathe = () => (typeof WorkPacer !== 'undefined' ? WorkPacer.yieldTask() : new Promise(resolve => setTimeout(resolve, 0)));
  async function snapshotHtml(html, tpl, at) {
    const stored = SlidesEntry.pageFor(SlidesEntry.TYPE, tpl ? tpl.marginsMm : null);
    const page = pageFromStored(stored, stored.orientation);
    const g = Object.assign({ scale: 1, own: true }, page);
    const host = el('div');
    host.setAttribute('aria-hidden', 'true');
    host.inert = true;
    host.style.cssText = 'position: fixed; left: -30000px; top: 0; width: ' + g.width + 'px; pointer-events: none;';
    document.body.appendChild(host);
    try {
      paint(host, html, g.width, g);
      await breathe();
      const thumb = host.querySelector('.pp-slide-thumb');
      if (at) SlidesEntry.resolveSlideNumbers(thumb.querySelector('.pp-slide-page'), at);
      thumb.style.contentVisibility = 'visible';
      thumb.style.boxShadow = 'none';
      // La mise en page d'abord (les polices ne se chargent qu'à la première ligne qui s'en sert), puis les polices.
      thumb.getBoundingClientRect();
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      await breathe();
      return await SlideRaster.snapshot(thumb, Math.round(g.width), Math.round(g.height));
    } finally {
      host.remove();
    }
  }
  const blockWidthPx = () => Math.floor(PageLayout.getContentWidthMm() * PageLayout.MM_TO_PX);
  // Une diapositive sans texte, sans image, sans objet ni tableau n'a rien à montrer.
  const isBlank = (holder) => !holder.textContent.trim() && !holder.querySelector('img, table, .pp-free-frame');
  // Dessine la diapositive `html` et la pose au curseur (`link` : celui de SlideLinks.anchorSource, ou rien) ; rend vrai quand elle est posée. Le dessin qui échoue le dit et ne pose rien.
  async function placeBlock(editor, index, html, link, here, hold) {
    const name = nameOf(Templates.byId(source.id));
    const id = source.id;
    const byKeyboard = list.contains(document.activeElement);
    SlidesEntry.status(I18n.t('slides.block.drawing', { n: index + 1 }));
    let shot = null;
    try { shot = await snapshotHtml(html, Templates.byId(id), { rank: index + 1, total: source.slides.length }); } catch (error) { console.warn('[SlideImport] diapositive en bloc : dessin impossible', error); }
    if (!shot) { SlidesEntry.status(I18n.t('slides.block.failed'), true); return false; }
    // Le document, la source ou le volet ont changé pendant le dessin : rien n'est posé.
    if (!open || editor.isDestroyed || EditorCore.getEditor() !== editor || String(Templates.getCurrentId()) !== String(here) || !source || String(source.id) !== String(id)) return false;
    if (isOff()) { SlidesEntry.explainOff(); return false; }
    // Une diapositive qui parle d'une ligne (une variable, une puce...) garde sa diapositive : la Lecture et les exports la redessinent pour chaque ligne (js/slide-copies.js : `fillBlocks`).
    const slideSource = SlideCopies.blockSourceOf(html, Templates.byId(id), { rank: index + 1, total: source.slides.length });
    // « Modifier la diapo » : le bloc d'avant est remplacé à sa place, il laisse sa taille et son alignement au nouveau ; un bloc posé sans lien retient sa diapositive d'origine (`slideFrom`).
    const replaced = replacing(editor);
    if (replaced.gone) { sayGone(); return false; }
    // Le cadre « chargement » dit où elle se pose ; la personne a pu écrire ou bouger le curseur pendant ce temps : il reste alors où elle l'a mis.
    const place = !replaced.range && hold ? hold.at() : null;
    SlideCopies.insertBlock(editor, {
      shot, width: blockWidthPx(), link, slideSource, slideFrom: link ? null : { model: id, rank: index, h: textKeyOf(index) }, replace: replaced.range || (place && place.range), like: replaced.like,
      leave: !!place && !place.untouched, pending: place ? hold.id : null,
    });
    if (replaced.range) endEditing();
    setActive(index, byKeyboard);
    // À la souris, le clavier revient dans le texte, là où le curseur s'est posé (après le bloc) ; au clavier, il reste sur la miniature, pour la suivante.
    if (!byKeyboard && !(place && !place.untouched)) editor.commands.focus();
    SlidesEntry.status(I18n.t(link ? 'slides.block.doneLinked' : 'slides.block.done', { n: index + 1, name }));
    return true;
  }
  async function insertBlock(index) {
    const editor = EditorCore.getEditor();
    if (!editor || editor.isDestroyed || !editor.isEditable) return;
    const name = nameOf(Templates.byId(source.id));
    if (HeaderFooterPreview.getHfMode()) { SlidesEntry.status(I18n.t('slides.text.notHere'), true); return; }
    const copy = cleanCopy(index);
    if (isBlank(copy)) { setActive(index, list.contains(document.activeElement)); SlidesEntry.status(I18n.t('slides.text.empty', { n: index + 1, name })); return; }
    linking = true;
    const hold = holdPlace(editor, index, name);
    try {
      await paintFirst();
      await placeBlock(editor, index, copy.innerHTML, null, Templates.getCurrentId(), hold);
    } finally {
      linking = false;
      if (hold) hold.release();
    }
  }
  // « En bloc », « Garder liée » : comme en texte, la source relue reçoit le repère de la diapositive (SlideLinks.anchorSource), puis le bloc arrive avec son lien (js/slide-copies.js : `slideLink`,
  // `followBlocks`). Une diapositive déjà liée à ce document arrive sans lien, et le coin d'état le dit ; ce qui empêche le lien se dit sur la ligne d'état, et rien n'est inséré.
  async function insertLinkedBlock(index) {
    const editor = EditorCore.getEditor();
    if (!editor || editor.isDestroyed || !editor.isEditable) return;
    const id = source.id;
    const name = nameOf(Templates.byId(id));
    if (HeaderFooterPreview.getHfMode()) { SlidesEntry.status(I18n.t('slides.text.notHere'), true); return; }
    if (isBlank(cleanCopy(index))) { insertBlock(index); return; }
    const here = Templates.getCurrentId();
    linking = true;
    const hold = holdPlace(editor, index, name);
    SlidesEntry.status(I18n.t('slides.link.linking', { name }));
    try {
      await paintFirst();
      const { html, link } = await SlideLinks.anchorSource(editor, id, index, source.contenu, source.body);
      if (!open || EditorCore.getEditor() !== editor || String(Templates.getCurrentId()) !== String(here) || !source || String(source.id) !== String(id)) return;
      if (isOff()) { SlidesEntry.explainOff(); return; }
      if (SlideCopies.linkedFrom(editor, id, editing && editing.match).has(link.linkSlide)) {
        if (await placeBlock(editor, index, html, null, here, hold)) SlidesEntry.status(I18n.t('slides.link.already', { n: index + 1, name }));
        return;
      }
      // L'empreinte d'une diapositive qui porte son numéro garde son rang et le nombre de diapositives (SlideCopies.numberStamp) : le bloc se redessine quand ils changent.
      const stamp = SlideCopies.numberStamp(html.indexOf('page-number-badge') !== -1, index + 1, source.slides.length);
      await placeBlock(editor, index, html, Object.assign({}, link, { srcHash: link.srcHash + stamp }), here, hold);
    } catch (error) {
      if (!error || !error.reason) console.warn('[SlideImport] bloc lié en échec', error);
      SlidesEntry.status(I18n.t((error && error.reason) || 'slides.link.failed', { name }), true);
      if (error && (error.reason === 'slides.link.changed' || error.reason === 'slides.link.gone') && open) reload();
    } finally {
      linking = false;
      if (hold) hold.release();
    }
  }
  // Une page de document en diapositives (extensions/diapositives/page-slides.js) : leurs tailles sont celles d'une diapositive, sauf la case « Garder la mise en forme d'origine » ; une page trop longue en
  // fait plusieurs, que le coin d'état compte. Elles arrivent après la diapositive du curseur d'un seul Ctrl+Z, et le curseur se pose sur la dernière : la page suivante viendra après elle. Une page vide
  // n'ajoute rien.
  function importPage(index) {
    const name = nameOf(Templates.byId(source.id));
    const result = PageSlides.fromPage(cleanCopy(index), { keepFormat });
    setActive(index, list.contains(document.activeElement));
    if (result.blank) { SlidesEntry.status(I18n.t('slides.page.empty', { n: index + 1, name })); return; }
    if (!SlideStrip.importAfterCurrent(result.html, null, 'last')) return;
    SlidesEntry.status(I18n.t('slides.page.done', { n: index + 1, name, slides: result.slides }));
  }
  // Une page de document, « Garder liée » : le document relu reçoit le repère de la page (PageCopies.anchorPage), puis les diapositives arrivent après celle du curseur avec le leur, liées (js/page-copies.js), en un
  // seul pas d'annulation. Pendant ce temps, la présentation à l'écran ne doit pas changer : une autre ouverte entre-temps ne reçoit rien. Ce qui empêche le lien se dit sur la ligne d'état, et rien n'est
  // importé ; un document changé depuis que le volet l'a lu se relit, pour que la personne choisisse de nouveau. Une page déjà liée ici, ou vide, arrive comme sans la case (une vide n'écrit rien dans son document).
  async function importLinkedPage(index) {
    const editor = EditorCore.getEditor();
    const id = source.id;
    const name = nameOf(Templates.byId(id));
    if (PageSlides.fromPage(cleanCopy(index), { keepFormat }).blank) { importPage(index); return; }
    const here = Templates.getCurrentId();
    linking = true;
    SlidesEntry.status(I18n.t('slides.link.linking', { name }));
    try {
      const { link } = await PageCopies.anchorPage(editor, id, index, source.contenu);
      if (!open || EditorCore.getEditor() !== editor || String(Templates.getCurrentId()) !== String(here) || !source || String(source.id) !== String(id)) return;
      if (isOff()) { SlidesEntry.explainOff(); return; }
      if (PageCopies.linkedFrom(editor, id).has(link.linkPage)) {
        importPage(index);
        SlidesEntry.status(I18n.t('slides.pagecopy.already', { n: index + 1, name }));
        return;
      }
      const result = PageSlides.fromPage(cleanCopy(index), { keepFormat });
      if (!SlideStrip.importAfterCurrent(result.html, Object.assign({}, link, { keep: keepFormat }), 'last')) return;
      SlidesEntry.status(I18n.t('slides.pagecopy.done', { n: index + 1, name, slides: result.slides }));
      setActive(index, list.contains(document.activeElement));
    } catch (error) {
      if (!error || !error.reason) console.warn('[SlideImport] page liée en échec', error);
      SlidesEntry.status(I18n.t((error && error.reason) || 'slides.link.failed', { name }), true);
      if (error && (error.reason === 'slides.link.changed' || error.reason === 'slides.link.gone') && open) reload();
    } finally {
      linking = false;
    }
  }
  // « Garder liée » : la source relue reçoit le repère de la diapositive (SlideLinks.anchorSource), puis la diapositive arrive après celle du curseur avec le sien. Pendant ce temps, la
  // présentation à l'écran ne doit pas changer : une autre ouverte entre-temps ne reçoit rien. Ce qui empêche le lien se dit sur la ligne d'état, et rien n'est importé ; une source
  // changée depuis que le volet l'a lue se relit, pour que la personne choisisse de nouveau.
  async function importLinked(index) {
    const editor = EditorCore.getEditor();
    const id = source.id;
    const name = nameOf(Templates.byId(id));
    const here = Templates.getCurrentId();
    linking = true;
    SlidesEntry.status(I18n.t('slides.link.linking', { name }));
    try {
      const { html, link } = await SlideLinks.anchorSource(editor, id, index, source.contenu, source.body);
      if (!open || EditorCore.getEditor() !== editor || String(Templates.getCurrentId()) !== String(here) || !source || String(source.id) !== String(id)) return;
      if (isOff()) { SlidesEntry.explainOff(); return; }
      // Un lien par diapositive source et par présentation : déjà liée ici, elle arrive en copie.
      const already = SlideLinks.linkedFrom(editor, id).has(link.linkSlide);
      if (!SlideStrip.importAfterCurrent(html.trim() ? html : '<p></p>', already ? null : link)) return;
      SlidesEntry.status(I18n.t(already ? 'slides.link.already' : 'slides.link.done', { n: index + 1, name }));
      setActive(index, list.contains(document.activeElement));
    } catch (error) {
      if (!error || !error.reason) console.warn('[SlideImport] import lié en échec', error);
      SlidesEntry.status(I18n.t((error && error.reason) || 'slides.link.failed', { name }), true);
      if (error && (error.reason === 'slides.link.changed' || error.reason === 'slides.link.gone') && open) reload();
    } finally {
      linking = false;
    }
  }
  // Le choix (Ctrl+clic, Maj+clic, Ctrl+A) arrive d'un coup, dans l'ordre de la source, après la diapositive du curseur, la dernière arrivée prenant le curseur. Sans lien, une présentation vers une
  // présentation : UN collage de toutes (un Ctrl+Z les défait ensemble, comme le Ctrl+V de plusieurs diapositives copiées). Autrement (liées, en texte, en bloc, en pages) : une à une, par le geste
  // d'un clic, que la suivante attend (`linking`) ; un import qui n'a rien changé au document (une vide, un refus dit sur la ligne d'état) ne compte pas, et la file s'arrête quand la source ou le
  // volet ont changé sous elle.
  const idle = () => new Promise((resolve) => { const tick = () => (linking ? setTimeout(tick, 30) : resolve()); tick(); });
  async function importChosen() {
    if (!source || !chosen.size) return;
    if (linking) { SlidesEntry.status(I18n.t('slides.pending.wait')); return; }
    if (isOff()) { SlidesEntry.explainOff(); return; }
    const wanted = Array.from(chosen).filter(i => source.slides[i]).sort((p, q) => p - q);
    if (!wanted.length) return;
    const id = source.id;
    const total = source.slides.length;
    const name = nameOf(Templates.byId(id));
    const pages = inPages();
    const keyDone = pages ? 'slides.page.many.done' : 'slides.import.many.done';
    hideZoom();
    clearChoice();
    if (!inText() && !pages && !(keepLinked && !SlideLinks.blockedReason())) {
      const html = wanted.map((i) => { const markup = cleanCopy(i).innerHTML; return markup.trim() ? markup : '<p></p>'; }).join(BREAK_HTML);
      if (!SlideStrip.importAfterCurrent(html, null, 'last')) return;
      SlidesEntry.status(I18n.t(keyDone, { n: wanted.length, name }));
      setActive(wanted[wanted.length - 1], list.contains(document.activeElement));
      return;
    }
    let done = 0;
    for (const index of wanted) {
      if (!open || !source || String(source.id) !== String(id) || source.slides.length !== total) break;
      const before = EditorCore.getEditor() && EditorCore.getEditor().state.doc;
      importSlide(index);
      await idle();
      const editor = EditorCore.getEditor();
      if (editor && editor.state.doc !== before) done += 1;
    }
    if (open && source && String(source.id) === String(id)) SlidesEntry.status(I18n.t(done === wanted.length ? keyDone : 'slides.import.many.partial', { n: done, total: wanted.length, name }), done === 0);
  }
  // Ctrl+Z et Ctrl+Y dans le volet défont et refont dans le document (un import, un geste), sans y emmener le clavier.
  function undoRedo(which) {
    const editor = EditorCore.getEditor();
    const command = editor && editor.commands[which];
    if (typeof command === 'function') command();
  }

  // Le zoom au survol (13/11, « possible au survol de les avoir zoomées ? ») : la diapositive de la miniature survolée (ou qui a le clavier), en grand à gauche du volet, sur le document, avec son numéro
  // de page écrit comme dans le bloc qu'elle donnera. Il ne prend ni la souris ni le clavier (aucun clic n'y tombe), se ferme dès que la souris quitte la liste, qu'elle défile, qu'on clique ou valide,
  // et ne s'ouvre pas quand la place à gauche du volet manque.
  function hideZoom() {
    clearTimeout(zoomTimer);
    zoomPending = -1;
    zoomIndex = -1;
    if (zoomEl && !zoomEl.hidden) { zoomEl.hidden = true; zoomEl.replaceChildren(); }
  }
  function showZoom(index) {
    clearTimeout(zoomTimer);
    zoomPending = -1;
    const row = rows[index];
    const left = panel ? panel.getBoundingClientRect().left : 0;
    if (!open || !source || !row || left - 24 < ZOOM_MIN_PX) { hideZoom(); return; }
    if (!zoomEl) {
      zoomEl = el('div', 'pp-slide-import-zoom');
      zoomEl.setAttribute('aria-hidden', 'true');
      zoomEl.hidden = true;
      document.body.appendChild(zoomEl);
    }
    const width = Math.round(Math.min(ZOOM_MAX_PX, left - 24));
    const g = geometry(width, index);
    paint(zoomEl, cleanCopy(index).innerHTML, width, g);
    SlidesEntry.resolveSlideNumbers(zoomEl.querySelector('.pp-slide-page'), { rank: index + 1, total: rows.length });
    const height = Math.round(g.height * g.scale);
    const at = row.item.getBoundingClientRect();
    const top = Math.max(8, Math.min(at.top + at.height / 2 - height / 2, window.innerHeight - height - 8));
    zoomEl.style.left = Math.round(left - 10 - width) + 'px';
    zoomEl.style.top = Math.round(top) + 'px';
    zoomEl.style.width = width + 'px';
    zoomEl.hidden = false;
    zoomIndex = index;
  }
  // La souris bouge sur une miniature : le zoom s'ouvre après un court instant, ou tout de suite s'il est déjà ouvert sur une autre. Le mouvement (et non l'arrivée) le rouvre quand la liste a défilé
  // sous une souris immobile : le défilement le ferme.
  function onListMove(event) {
    const index = indexOf(event.target);
    if (index < 0) { clearTimeout(zoomTimer); zoomPending = -1; return; }
    if (index === zoomIndex || index === zoomPending) return;
    clearTimeout(zoomTimer);
    zoomPending = -1;
    if (zoomIndex >= 0) { showZoom(index); return; }
    zoomPending = index;
    zoomTimer = setTimeout(() => showZoom(index), ZOOM_DELAY_MS);
  }
  // La souris et le clavier
  function wireList() {
    list.addEventListener('mousemove', onListMove);
    list.addEventListener('mouseleave', hideZoom);
    // Au clavier, la miniature qui a le focus montre son zoom ; il se ferme quand le focus sort de la liste. La liste qui défile sous la molette le ferme ; celle que le focus fait défiler
    // (la miniature qui le prend est amenée à l'écran) le garde, sous la miniature qui l'a.
    const focusedIndex = () => { const index = indexOf(document.activeElement); return index >= 0 && document.activeElement === rows[index].item && document.activeElement.matches(':focus-visible') ? index : -1; };
    list.addEventListener('scroll', () => { const index = focusedIndex(); if (index >= 0) showZoom(index); else hideZoom(); }, { passive: true });
    list.addEventListener('focusin', (event) => { const index = indexOf(event.target); if (index >= 0 && event.target === rows[index].item && event.target.matches(':focus-visible')) showZoom(index); });
    list.addEventListener('focusout', (event) => { if (!list.contains(event.relatedTarget)) hideZoom(); });
    // Ni focus ni sélection de texte à l'appui : le clavier reste où il est. Le second clic d'un double-clic (detail 2) n'importe pas une seconde fois.
    list.addEventListener('mousedown', (event) => { if (itemOf(event.target)) event.preventDefault(); });
    list.addEventListener('click', (event) => {
      const index = indexOf(event.target);
      if (index < 0 || event.detail > 1) return;
      hideZoom();
      // Ctrl+clic et Maj+clic choisissent sans importer ; un clic simple importe cette diapositive seule et vide le choix.
      const how = Dom.choiceGesture(event);
      if (how && canChoose()) { chooseAt(index, how); return; }
      clearChoice();
      importSlide(index);
    });
    list.addEventListener('keydown', onListKey);
  }
  function onListKey(event) {
    const index = indexOf(event.target);
    if (index < 0 || event.target !== rows[index].item) return;
    const key = event.key;
    const mod = event.ctrlKey || event.metaKey;
    if (mod && /^[zy]$/i.test(key)) { event.preventDefault(); undoRedo(key.toLowerCase() === 'y' || event.shiftKey ? 'redo' : 'undo'); return; }
    // Ctrl+A : tout le fichier est choisi ; Ctrl+Espace : celle du clavier entre dans le choix ou en sort.
    if (mod && !event.shiftKey && !event.altKey && /^a$/i.test(key) && canChoose()) { event.preventDefault(); chooseAll(); return; }
    if (mod && !event.shiftKey && !event.altKey && key === ' ' && canChoose()) { event.preventDefault(); if (!event.repeat) chooseAt(index, 'toggle'); return; }
    if (mod || event.altKey) return;
    if (key === 'ArrowUp' || key === 'ArrowDown' || key === 'Home' || key === 'End') {
      event.preventDefault();
      const next = Math.max(0, Math.min(key === 'Home' ? 0 : key === 'End' ? rows.length - 1 : index + (key === 'ArrowUp' ? -1 : 1), rows.length - 1));
      // Maj : le choix s'étend de la dernière atteinte sans Maj jusqu'à celle-ci.
      if (event.shiftKey && canChoose()) { if (!chosen.size) chosenAt = index; chooseAt(next, 'range'); return; }
      setActive(next, true);
    } else if (key === 'Enter' || key === ' ') {
      // Une touche tenue enfoncée n'importe qu'une fois. Avec un choix, Entrée importe tout le choix (la rangée du volet le dit) ; Espace importe toujours la miniature seule.
      event.preventDefault();
      if (event.repeat) return;
      hideZoom();
      if (key === 'Enter' && chosen.size) importChosen(); else { clearChoice(); importSlide(index); }
    }
  }
  // Échap ferme le volet ; la liste avec recherche ouverte se ferme d'abord seule (elle arrête son Échap).
  function onPanelKey(event) {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    // Un choix en cours : Échap le vide d'abord, un second Échap ferme le volet.
    if (chosen.size) { clearChoice(); return; }
    closePanel(true);
  }

  // La page
  // Le volet couvre la marge droite du document, sur sa hauteur visible, à gauche de sa barre de défilement, moins ce que la barre de GFS en mord. Sa largeur de base est celle de la
  // variable CSS (`--pp-slide-import-width`) : la barre n'y entre pas, le calcul part toujours du volet sans elle.
  function place() {
    const box = container();
    if (!open || !box) return;
    const rect = box.getBoundingClientRect();
    const top = rect.top + box.clientTop;
    const right = rect.left + box.clientLeft + box.clientWidth;
    const width = parseFloat(getComputedStyle(document.body).getPropertyValue('--pp-slide-import-width')) || panel.offsetWidth;
    const bite = GfsBar.bite({ left: right - width, top, right, bottom: top + box.clientHeight });
    gutter = Math.max(0, Math.ceil(bite.right));
    document.body.style.setProperty('--pp-slide-import-bar', gutter + 'px');
    panel.style.top = (top + bite.top) + 'px';
    panel.style.height = Math.max(0, box.clientHeight - bite.top - bite.bottom) + 'px';
    panel.style.left = (right - width - gutter) + 'px';
    // Une fenêtre basse (ou qui le devient) a des miniatures réduites : la classe en règle la largeur (css), les miniatures se retaillent.
    panel.classList.toggle('pp-slide-import-compact', currentThumbWidth() === THUMB_COMPACT_PX);
    if (rows.length && geometryKey() !== sizedFor) syncRows();
  }
  // La barre de GFS arrive, part ou change de bord : le volet se replace et, si la gouttière a changé, la page se réajuste à la largeur qui reste. Pendant le diaporama GFS masque sa
  // barre pour lui : le volet ne bouge pas.
  function onBar() {
    if (typeof SlideShow !== 'undefined' && SlideShow.isRunning()) return;
    const before = gutter;
    place();
    if (gutter !== before) SlidesEntry.relayout();
  }
  function observe() {
    window.addEventListener('resize', place);
    stopBar = GfsBar.onChange(onBar);
    if (typeof ResizeObserver === 'function' && container()) {
      resizeObserver = new ResizeObserver(place);
      resizeObserver.observe(container());
    }
    if (typeof IntersectionObserver === 'function') nearObserver = new IntersectionObserver(onNear, { root: list, rootMargin: DRAW_AHEAD_PX + 'px 0px' });
    stopPaginated = HeaderFooterPreview.onPaginated(onPaginated);
  }
  function unobserve() {
    window.removeEventListener('resize', place);
    if (stopBar) { stopBar(); stopBar = null; }
    if (resizeObserver) { resizeObserver.disconnect(); resizeObserver = null; }
    if (nearObserver) { nearObserver.disconnect(); nearObserver = null; }
    if (stopPaginated) { stopPaginated(); stopPaginated = null; }
  }

  SlidesEntry.registerBlockRaster(snapshotHtml);
  SlidesEntry.registerTextImport({ open: openText, edit: openFor, close: closePanel, isOpen: () => open && inText(), syncScreen, keepsFormat: () => open && inText() && keepFormat });

  // `keepsFormat` : le volet ouvert sur un document garde les tailles du document (le Ctrl+V d'une sélection de document sur la bande, slide-strip.js, suit la case).
  return { open: openPanel, close: closePanel, toggle, isOpen: () => open, sync, paint, keepsFormat: () => open && inPages() && keepFormat };
})();
