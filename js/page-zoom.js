// Zoom de la page, en Édition comme en Lecture : agrandir ou réduire la feuille à l'écran. Un petit document aux dimensions personnalisées (un badge)
// apparaîtrait sinon tout petit au milieu du gris. Affichage seulement : la page, le PDF, le Word et les exports gardent leurs dimensions réelles.
//  - Un seul mécanisme : le facteur `--pp-fit-zoom` (zoom CSS de la feuille, css/editor-v2.css), posé par js/main.js:applyPageFitZoom, qui demande
//    ici sa valeur (factorFor). Tout ce qui se mesure sur la feuille le divise déjà par ce facteur (EditorCore.layoutZoom). Trois états : « auto »
//    (l'affichage d'origine : la feuille réduite pour tenir dans le panneau quand elle est plus large, jamais agrandie), « fit » (« Ajuster » : la
//    feuille prend toute la largeur du panneau et la suit quand il change de taille) et « manual » (un niveau choisi, de 25 à 400 %, qui ne bouge
//    plus avec le panneau).
//  - Commandes : la pastille du coin haut droit du document (moins, pourcentage, plus, Ajuster - la barre d'outils reste gelée), Ctrl (⌘) + molette ou
//    pincement, Ctrl (⌘) + plus, moins ou 0 (0 rend l'affichage d'origine, comme un clic sur le pourcentage). Le point sous le pointeur ne bouge pas
//    (le centre du panneau pour les boutons et le clavier). Au repos la pastille n'est que le pourcentage, collée au coin le plus à droite possible
//    (placePill : sous la barre d'outils, contre la barre de défilement, sans la recouvrir) pour tomber sur le fond gris autour de la feuille plutôt que sur son texte ; le
//    survol et Tab ouvrent les autres commandes à sa gauche (moins, plus, Ajuster : css/page-zoom.css), un écran tactile seul les garde ouvertes.
//    Pourquoi en haut (11/12) : Grist pose ses notifications (« travail en cours » comprise : 240 à 320 px de large, à 8 px du coin bas droit de la FENÊTRE, hors du cadre
//    du widget : on ne peut ni les voir ni les déplacer) sur le coin bas droit du cadre et recouvraient la pastille ; le haut droit est le coin qu'elles n'occupent jamais.
//  - Indisponible - grisé, jamais retiré - quand rien ne s'affiche en page : aperçu de la page décoché, grille, résumé d'un macro-modèle. Les touches
//    et la molette laissent alors le navigateur faire ce qu'il faisait.
//  - Le niveau est gardé par modèle, dans ce navigateur (js/person-store.js : le navigateur, ou GFS quand elle héberge le widget) ; un modèle jamais zoomé repart de l'affichage d'origine.
// Script classique (pas type="module"), même convention de portée globale que CleanReading ; js/main.js le câble (wire) et lui annonce chaque modèle
// chargé (useTemplate).
const PageZoom = (function () {
  const STORAGE = 'pp_page_zoom';
  const EDITOR_ID = 'editor-container';
  const READER_ID = 'reader-container';
  const MIN = 0.25;
  const MAX = 4;
  // Plancher de l'ajustement automatique : en dessous, le texte devient illisible et le défilement horizontal reprend la main. Un niveau choisi, lui, peut
  // descendre jusqu'à MIN.
  const AUTO_FLOOR = 0.5;
  const STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];
  // Molette et pincement : un cran de 100 px de molette vaut +16 %, un pincement (quelques pixels par évènement) se suit en continu.
  const WHEEL_SPEED = 0.0015;
  const WHEEL_MAX_PX = 120;
  // La barre de GFS (js/gfs-bar.js) et la pastille : les deux variables qui la décalent (css/page-zoom.css) et la classe qui la montre ouverte le temps d'une mesure.
  const SHIFT_X = '--pp-gfs-shift-x';
  const SHIFT_Y = '--pp-gfs-shift-y';
  const MEASURING = 'pp-page-zoom-measuring';
  // Ce qui tient aussi le haut du document : le bouton de sortie de la Lecture épurée (js/clean-reading.js, coin haut droit) et la languette du panneau du haut (milieu du cadre).
  const EXIT_ID = 'btn-exit-clean-reading';
  const FOLD_TAB_ID = 'v2-bar-fold-tab';
  const TAB_GAP = 2;
  // Pause après le dernier changement avant de garder le niveau et de refaire la pagination, qui se mesure sur le rendu réel.
  const SETTLE_MS = 150;
  const KEPT_TEMPLATES = 60;

  let host = null;       // { apply, refresh, template } : ce que js/main.js fournit
  let mode = 'auto';     // 'auto' | 'fit' | 'manual'
  let level = 1;         // le niveau du mode 'manual'
  let changes = 0;       // compte les changements, pour qu'une repagination en retard ne ramène pas un défilement périmé
  let unsaved = false;   // un changement attend d'être gardé
  let settleTimer = 0;
  let needsRefresh = false;
  let pill = null;
  let outButton = null;
  let valueButton = null;
  let inButton = null;
  let fitButton = null;

  const clamp = z => Math.min(MAX, Math.max(MIN, z));
  const rounded = (z, scale) => Math.round(z * scale) / scale;

  // Garde du niveau par modèle

  function readStore() {
    try {
      const list = JSON.parse(PersonStore.get(STORAGE) || '[]');
      if (!Array.isArray(list)) return [];
      return list.filter(e => e && e.i != null && typeof e.n === 'string' && (e.m === 'fit' || (e.m === 'manual' && e.z >= MIN && e.z <= MAX)));
    } catch (e) { return []; }
  }
  function writeStore(list) {
    // Non retenu (stockage indisponible) : le niveau ne survivra pas au rechargement, sans plus de conséquence.
    if (list.length) PersonStore.set(STORAGE, JSON.stringify(list.slice(-KEPT_TEMPLATES)));
    else PersonStore.remove(STORAGE);
  }
  // Le même identifiant et le même nom : le stockage du navigateur est partagé par tous les documents Grist qui ouvrent ce widget, dont les numéros de
  // ligne se recoupent.
  const sameTemplate = (entry, id, name) => String(entry.i) === String(id) && entry.n === name;

  function persist() {
    unsaved = false;
    const current = host && host.template ? host.template() : null;
    if (!current || current.id == null || current.id === '') return; // modèle pas encore enregistré : le niveau vaut pour cette session
    const others = readStore().filter(e => String(e.i) !== String(current.id));
    if (mode === 'fit') others.push({ i: current.id, n: current.name, m: 'fit' });
    else if (mode === 'manual') others.push({ i: current.id, n: current.name, m: 'manual', z: rounded(level, 10000) });
    writeStore(others);
  }

  // Annoncé par js/main.js à chaque modèle chargé (nouveau, existant ou macro-modèle), avant que le facteur ne soit recalculé : le niveau gardé pour ce
  // modèle, ou l'affichage d'origine.
  function useTemplate(tpl) {
    if (unsaved) { clearTimeout(settleTimer); persist(); } // le niveau qu'on vient de choisir reste à celui qu'on quitte
    const id = tpl ? tpl.id : null;
    const name = tpl ? String(tpl.nom || '').trim() : '';
    const entry = id == null ? null : readStore().find(e => sameTemplate(e, id, name));
    mode = entry ? entry.m : 'auto';
    level = entry && entry.m === 'manual' ? entry.z : 1;
  }

  // La largeur que prend la barre de défilement verticale d'un conteneur (0 avec les barres qui se superposent au contenu), mesurée une fois.
  let scrollbarPx = null;
  function scrollbarWidth() {
    if (scrollbarPx != null) return scrollbarPx;
    const probe = Dom.el('div');
    probe.style.cssText = 'position:absolute;top:-9999px;left:0;width:100px;height:100px;overflow:scroll;visibility:hidden';
    document.body.appendChild(probe);
    scrollbarPx = probe.offsetWidth - probe.clientWidth;
    probe.remove();
    return scrollbarPx;
  }

  // Les lignes de tableau sous le zoom de la feuille. Le navigateur dessine le trait d'un tableau sur un nombre entier de pixels d'écran, jamais moins d'un : à 0,847 le trait de 1 px
  // fait 1,18 px de mise en page, à 1,25 il en fait 0,8. Chaque ligne de l'éditeur et de la Lecture est donc un peu plus haute (ou plus basse) que la même ligne de l'hôte de mesure
  // (js/export-common.js:attachMeasureHost, sans zoom), dont le PDF prend ses hauteurs, et l'écart se cumule sur un long tableau : l'écran le coupe une ligne avant (ou après) le PDF.
  // `rowGrow(zoom)` rend cet écart par ligne, en pixels de mise en page, mesuré sur un tableau-sonde posé comme l'hôte, avec et sans zoom : c'est le moteur et l'écran de la personne
  // qui le disent (trait, arrondis de la mise en page, densité de pixels), non une formule. `syncRowGrow` le pose sur le conteneur (`--pp-row-grow`) ; css/editor-v2.css le retranche
  // du bas des cases. Le premier jet est corrigé une fois sur la sonde elle-même, que la mise en page arrondit au soixante-quatrième de pixel.
  const ROW_GROW = '--pp-row-grow';
  const ROW_PROBE_ROWS = 13;
  const hostPitches = new Map();
  const rowGrows = new Map();
  const densityKey = () => String(window.devicePixelRatio || 1);
  // Le pas d'une ligne d'un tableau-sonde, en pixels de mise en page, sous `zoom` et avec `grow` retranché du bas des cases.
  function probePitch(zoom, grow) {
    const probe = Dom.el('div');
    probe.className = 'tiptap';
    probe.style.cssText = 'position:absolute; left:-99999px; top:0; visibility:hidden; width:300px; min-height:0; padding:0; margin:0; box-sizing:border-box; zoom:' + zoom + ';';
    if (grow) probe.style.setProperty(ROW_GROW, grow + 'px');
    Dom.setMarkup(probe, '<table><tbody>' + '<tr><td><p>Ligne</p></td></tr>'.repeat(ROW_PROBE_ROWS) + '</tbody></table>');
    document.body.appendChild(probe);
    try {
      const rows = probe.querySelectorAll('tr');
      return (rows[rows.length - 1].getBoundingClientRect().top - rows[0].getBoundingClientRect().top) / (rows.length - 1) / zoom;
    } finally { probe.remove(); }
  }
  function hostPitch() {
    const key = densityKey();
    if (!hostPitches.has(key)) hostPitches.set(key, probePitch(1, 0));
    return hostPitches.get(key);
  }
  function rowGrow(zoom) {
    if (!(zoom > 0)) return 0;
    const key = zoom + '@' + densityKey();
    if (rowGrows.has(key)) return rowGrows.get(key);
    let grow = 0;
    try {
      const target = hostPitch();
      grow = probePitch(zoom, 0) - target;
      for (let pass = 0; pass < 2; pass += 1) {
        const left = probePitch(zoom, grow) - target;
        if (Math.abs(left) < 0.004) break;
        grow += left;
      }
    } catch (e) { grow = 0; }
    grow = Math.abs(grow) < 0.004 || Math.abs(grow) > 4 ? 0 : Math.round(grow * 10000) / 10000;
    rowGrows.set(key, grow);
    return grow;
  }
  // Pose (ou retire, à l'échelle 1 et sans feuille) l'écart par ligne d'un conteneur, d'après le facteur qu'il vient de recevoir. Rend true quand la valeur a changé.
  function syncRowGrow(container, zoom) {
    if (!container) return false;
    const grow = zoom > 0 && zoom !== 1 ? rowGrow(zoom) : 0;
    if (grow) {
      if (parseFloat(container.style.getPropertyValue(ROW_GROW)) === grow) return false;
      container.style.setProperty(ROW_GROW, grow + 'px');
      return true;
    }
    if (!container.style.getPropertyValue(ROW_GROW)) return false;
    container.style.removeProperty(ROW_GROW);
    return true;
  }

  // Le facteur à poser sur `container` (js/main.js:applyPageFitZoom), ou null quand il ne se mesure pas : conteneur masqué (la Lecture quand on édite, et
  // l'inverse) en 'auto' et 'fit' - le facteur d'avant est gardé, le redimensionnement qui accompagne son retour le recalcule.
  function factorFor(container) {
    if (mode === 'manual') return clamp(level);
    const cs = getComputedStyle(container);
    const padding = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    // clientWidth exclut déjà la barre de défilement verticale ; le padding du conteneur, lui, encadre la feuille et doit être retiré à la main.
    const available = container.clientWidth - padding;
    if (!(available > 0)) return null;
    // Largeur de la feuille = celle de .v2-page-sheet / .reader-content en Aperçu A4 (--pp-page-width, css/editor-v2.css) : 793.71px en A4 portrait,
    // 1122.52px en A4 paysage, 559.37px en A5 portrait... Lue à chaque calcul, elle change avec le sens et le format du modèle. Un macro-modèle aux sens
    // mêlés (js/page-sections.js) a des feuilles de plusieurs largeurs : la Lecture dit la plus large sur son conteneur (js/reader-mode.js:syncWidestSheet),
    // toutes doivent tenir.
    const widest = parseFloat(container.getAttribute('data-pp-widest-sheet'));
    const sheetWidth = widest > 0 ? widest : PageLayout.getSheetWidthPx();
    if (mode === 'fit') {
      // La barre de défilement verticale est comptée comme toujours présente : si la page agrandie dépasse en hauteur, elle apparaît, et la largeur utile
      // ne doit pas changer pour autant - sinon la page rétrécirait, la barre disparaîtrait, la page regrandirait, sans fin. Arrondi vers le bas : un
      // millième de trop ferait déborder la feuille d'un demi-pixel et apparaître la barre du bas.
      const stable = container.offsetWidth - 2 * container.clientLeft - scrollbarWidth() - padding;
      return Math.floor(clamp(stable / sheetWidth) * 1000) / 1000;
    }
    const raw = available / sheetWidth;
    // Une diapositive (le format 16:9 d'une présentation, js/slides-entry.js, ou l'un des rapports du menu Page : 4:3, 16:10, 1:1) se voit en entier, comme dans PowerPoint, même à côté de la bande des
    // diapositives : le plancher ne vaut pas pour elle, seul MIN la borne. Un niveau choisi à la pastille garde la main.
    // Un macro-modèle qui assemble une présentation (js/reader-mode.js:syncWidestSheet) garde une diapositive parmi ses feuilles : de même.
    const floor = PageLayout.isSlideFormat(PageLayout.getFormat()) || container.hasAttribute('data-pp-slide-sheet') ? MIN : AUTO_FLOOR;
    return raw >= 1 ? 1 : Math.max(floor, raw);
  }

  // Ce qui est à l'écran

  const containerOf = id => document.getElementById(id);
  // Le conteneur du document qu'on voit : l'éditeur ou la Lecture, jamais le résumé d'un macro-modèle (l'éditeur est alors masqué, la Lecture aussi).
  function visibleContainer() {
    return [containerOf(EDITOR_ID), containerOf(READER_ID)].find(c => c && c.getClientRects().length > 0) || null;
  }
  // Celui qui montre une feuille : sans l'aperçu de la page (case décochée, grille), il n'y a rien à zoomer.
  function zoomable() {
    const container = visibleContainer();
    return container && container.classList.contains('a4-preview') ? container : null;
  }
  function sheetOf(c) {
    return c.querySelector(c.id === EDITOR_ID ? '.v2-page-sheet' : '.reader-content');
  }
  function appliedFactor(c) {
    const zoom = parseFloat(c.style.getPropertyValue('--pp-fit-zoom'));
    return zoom > 0 ? zoom : 1;
  }
  // Une fenêtre (js/modal-base.js) ouverte : ses champs gardent leurs touches, le zoom du navigateur reste ce qu'il était.
  function windowOpen() {
    return Array.from(document.querySelectorAll('.pp-modal')).some(m => m.isConnected && getComputedStyle(m).display !== 'none');
  }

  // Changer le niveau

  // Le point de la feuille qui est sous (x, y) - en pixels de mise en page de la feuille - avant le changement, pour le remettre au même endroit de
  // l'écran après. Sans pointeur, le centre de la zone visible.
  function hold(c, anchor) {
    const sheet = sheetOf(c);
    if (!sheet) return null;
    const zoom = appliedFactor(c);
    const box = c.getBoundingClientRect();
    const x = anchor ? anchor.x : box.left + c.clientWidth / 2;
    const y = anchor ? anchor.y : box.top + c.clientHeight / 2;
    const r = sheet.getBoundingClientRect();
    return { sheet, x, y, u: (x - r.left) / zoom, v: (y - r.top) / zoom };
  }
  function release(c, held) {
    const zoom = appliedFactor(c);
    const r = held.sheet.getBoundingClientRect();
    c.scrollLeft += r.left - (held.x - held.u * zoom);
    c.scrollTop += r.top - (held.y - held.v * zoom);
  }

  function change(update, anchor) {
    const container = zoomable();
    if (!container || !host) return;
    const held = hold(container, anchor);
    update();
    changes++;
    unsaved = true;
    const moved = host.apply();
    if (held) release(container, held);
    updatePill();
    clearTimeout(settleTimer);
    needsRefresh = needsRefresh || !!moved;
    settleTimer = setTimeout(settle, SETTLE_MS);
  }

  // Le calme est revenu : le niveau est gardé, et la pagination refaite sur le rendu réel (les bandes de pages se mesurent à l'écran, elles sont
  // périmées dès que le facteur a changé). La Lecture se redessine : le défilement qu'on avait est rendu s'il n'a pas bougé entre-temps.
  async function settle() {
    persist();
    if (!needsRefresh || !host) return;
    needsRefresh = false;
    const container = visibleContainer();
    const seen = changes;
    const kept = container ? { top: container.scrollTop, left: container.scrollLeft } : null;
    try { await host.refresh(); } catch (e) { console.error('[PageZoom] repagination impossible', e); }
    if (container && kept && seen === changes && container.isConnected) { container.scrollTop = kept.top; container.scrollLeft = kept.left; }
  }

  function nextStep(from, direction) {
    if (direction > 0) return STEPS.find(s => s > from + 0.005) || MAX;
    for (let i = STEPS.length - 1; i >= 0; i--) if (STEPS[i] < from - 0.005) return STEPS[i];
    return MIN;
  }
  function stepBy(direction) {
    const container = zoomable();
    if (!container) return;
    const from = appliedFactor(container);
    const target = nextStep(from, direction);
    if (Math.abs(target - from) < 0.0005) return;
    change(() => { mode = 'manual'; level = target; });
  }
  function fit() { if (mode !== 'fit') change(() => { mode = 'fit'; }); }
  function reset() { if (mode !== 'auto') change(() => { mode = 'auto'; }); }

  // Commandes

  function wheelPixels(event, c) {
    const px = event.deltaMode === 1 ? event.deltaY * 33 : event.deltaMode === 2 ? event.deltaY * c.clientHeight : event.deltaY;
    return Math.max(-WHEEL_MAX_PX, Math.min(WHEEL_MAX_PX, px));
  }
  function onWheel(event) {
    if (!(event.ctrlKey || event.metaKey) || !event.deltaY) return;
    const container = zoomable();
    if (!container) return;
    event.preventDefault();
    const from = mode === 'manual' ? level : appliedFactor(container);
    const target = clamp(from * Math.exp(-wheelPixels(event, container) * WHEEL_SPEED));
    if (mode === 'manual' && Math.abs(target - level) < 1e-6) return;
    change(() => { mode = 'manual'; level = target; }, { x: event.clientX, y: event.clientY });
  }

  // La touche d'une commande : plus (« + » ou « = », qui porte le plus sur un clavier QWERTY), moins, zéro (la touche physique du chiffre : sur un
  // clavier AZERTY il faut Maj pour taper « 0 », et le navigateur zoome pourtant sur Ctrl+0).
  function keyAction(event) {
    const key = event.key;
    if (key === '+' || key === '=') return 'in';
    if (key === '-' || key === '_') return 'out';
    if (key === '0' || event.code === 'Digit0') return 'reset';
    return null;
  }
  function onKeydown(event) {
    if (event.defaultPrevented || event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey)) return;
    const action = keyAction(event);
    if (!action || !zoomable() || windowOpen()) return;
    event.preventDefault();
    event.stopPropagation();
    if (action === 'in') stepBy(1);
    else if (action === 'out') stepBy(-1);
    else reset();
  }

  // Glisser la bordure d'une colonne de tableau (prosemirror-tables) : la bibliothèque ajoute le déplacement de la souris, en pixels de l'écran, à une
  // largeur en pixels de mise en page. Sous un zoom la bordure ne suit plus le pointeur (deux fois trop vite à 200 %, deux fois trop lentement à 50 %).
  // Pendant le glisser, la position de la souris que la bibliothèque lit est donc ramenée à l'échelle de la feuille : départ + déplacement / zoom, au pixel
  // de mise en page près - le document n'écrit ni ne relit que des largeurs entières (colwidth repasse par parseInt) : une largeur à fraction (102,774) serait
  // enregistrée autrement qu'elle est tirée. Le départ est arrondi lui aussi (un écran à échelle fractionnaire donne un clientX à fraction) pour que la
  // différence que la bibliothèque calcule reste exacte. Sans zoom (facteur 1) rien n'est touché. La poignée est « prise » quand l'éditeur porte la classe
  // resize-cursor au moment de l'appui.
  const shadowClientX = (e, x) => Object.defineProperty(e, 'clientX', { configurable: true, value: x });
  // La bibliothèque lit aussi, à l'appui, la largeur de départ d'une colonne automatique sur le rendu (`offsetWidth`) : sans Aperçu A4 c'est celle du panneau, et le document en
  // dépendait (la colonne tirée partait de 457 px dans un panneau de 1 400 px, de 224 px dans un de 700 px). Elle se lit sur la page à l'échelle 1 (EditorCore.pageScale) : la fenêtre
  // s'ouvre avant l'écouteur de la bibliothèque (sur l'éditeur) et se referme après lui (sur le document, en remontée), ou au tour de boucle suivant.
  function readStartWidthOnPage() {
    const page = EditorCore.pageScale(EditorCore.getEditor());
    page.measure(() => 0);
    let timer = 0;
    const close = () => {
      document.removeEventListener('mousedown', close);
      clearTimeout(timer);
      page.close();
    };
    document.addEventListener('mousedown', close);
    timer = setTimeout(close, 0);
  }
  function onColumnDragStart(event) {
    if (event.button !== 0 || !event.target || !event.target.closest) return;
    const editorDom = event.target.closest('.tiptap');
    if (!editorDom || !editorDom.classList.contains('resize-cursor')) return;
    const zoom = EditorCore.layoutZoom(editorDom);
    readStartWidthOnPage();
    if (Math.abs(zoom - 1) < 0.001) return;
    const startX = Math.round(event.clientX);
    shadowClientX(event, startX);
    const rescale = e => shadowClientX(e, startX + Math.round((e.clientX - startX) / zoom));
    const release = e => {
      rescale(e);
      window.removeEventListener('mousemove', rescale, true);
      window.removeEventListener('mouseup', release, true);
    };
    window.addEventListener('mousemove', rescale, true);
    window.addEventListener('mouseup', release, true);
  }

  function onPillClick(event) {
    const button = event.target.closest ? event.target.closest('button') : null;
    if (!button || !pill.contains(button) || button.getAttribute('aria-disabled') === 'true') return;
    if (button === outButton) stepBy(-1);
    else if (button === inButton) stepBy(1);
    else if (button === valueButton) reset();
    else if (button === fitButton) fit();
  }

  // La pastille

  // « Ctrl » ou « ⌘ » selon la plateforme, comme les autres raccourcis (Shortcuts.format).
  function modName() { return Shortcuts.format('Mod+x').replace(/X$/, '').replace(/\+$/, ''); }

  // Pourquoi il n'y a rien à zoomer : l'aperçu de la page est décoché, ou il n'y a pas de page (grille : sa case est alors grisée, résumé d'un
  // macro-modèle).
  function unavailableText() {
    const container = visibleContainer();
    const toggle = document.getElementById('v2-toggle-a4-preview');
    if (container && toggle && !toggle.disabled && !toggle.checked) return I18n.t('pageZoom.unavailable.preview', { format: PageLayout.getFormatLabel() });
    return I18n.t('pageZoom.unavailable.none');
  }

  function applyTexts(available) {
    const mod = modName();
    const off = available ? '' : unavailableText();
    const label = (button, text) => { button.title = available ? text : off; button.setAttribute('aria-label', available ? text : off); };
    pill.setAttribute('aria-label', I18n.t('pageZoom.group'));
    label(outButton, I18n.t('pageZoom.out', { keys: mod + ' −' }));
    label(inButton, I18n.t('pageZoom.in', { keys: mod + ' +' }));
    valueButton.title = available ? I18n.t('pageZoom.reset', { keys: mod + ' 0' }) : off;
    fitButton.title = available ? I18n.t('pageZoom.fit.tip') : off;
    fitButton.textContent = I18n.t('pageZoom.fit');
  }

  // L'angle du panneau, au plus près : la pastille se tient sous la barre d'outils, au haut du document qu'on voit, et longe sa barre de défilement (verticale à droite)
  // sans la recouvrir. Ce que la barre prend à `clientWidth` (0 avec des barres qui se superposent au contenu) et la hauteur de ce qui est au-dessus du document (la
  // barre d'outils, une recherche ouverte) sont posés en variables, css/page-zoom.css y ajoute l'écart au bord. Sans document à l'écran (résumé d'un macro-modèle), la dernière place est gardée.
  function placePill() {
    if (!pill) return;
    const container = visibleContainer();
    if (!container) return;
    const box = container.getBoundingClientRect();
    const root = document.documentElement;
    let top = box.top + container.clientTop;
    // Lecture épurée : le bouton de sortie tient le coin haut droit (js/clean-reading.js, déplacé lui-même par la barre de GFS) ; la pastille se range sous lui.
    const exit = document.body.classList.contains('pp-clean-reading') ? document.getElementById(EXIT_ID) : null;
    const out = exit && exit.getBoundingClientRect();
    if (out && out.width > 0) top = Math.max(top, out.bottom);
    pill.style.setProperty('--pp-zoom-right', Math.max(0, Math.round(root.clientWidth - (box.left + container.clientLeft + container.clientWidth))) + 'px');
    pill.style.setProperty('--pp-zoom-top', Math.max(0, Math.round(top)) + 'px');
    stepAside();
    // La pastille « N repliés » (js/heading-fold.js) se tient sous celle-ci.
    if (typeof HeadingFold !== 'undefined') HeadingFold.placeChip();
  }

  // Deux choses peuvent tomber sur le coin de la pastille et la font descendre ou reculer, jamais sauter sous la souris (sa place ne dépend pas du survol) :
  //  - la barre de GFS (consigne GFS 025), qui recouvre le cadre au bord que la personne a choisi, centrée sur lui : en haut ou à droite elle peut tomber sur le coin. La pastille OUVERTE (survol,
  //    Tab : moins, plus, Ajuster à gauche du pourcentage) ne doit pas passer dessous : quand sa place, ouverte, recouvre la zone, elle descend de la profondeur mordue (barre en haut) ou recule
  //    d'autant (barre à droite). Une barre à gauche ne la touche que dans un cadre minuscule ; une barre en bas seulement dans un cadre où le haut du document est à moins de 70 px du bas (la barre
  //    d'outils en prend presque toute la hauteur, 410 x 300) : rien n'est fait là, la pastille au repos reste hors de la zone ;
  //  - la languette du panneau du haut (#v2-bar-fold-tab), qui pend au milieu du cadre : un volet qui rétrécit le document (Modifications, plan) ramène le coin de la pastille jusqu'à elle ; la
  //    pastille AU REPOS passe alors sous la languette.
  // Le calcul part de la place de repos (la pastille déplacée y est ramenée par ce qu'elle a déjà cédé), jamais d'un chiffre de la barre ni de la languette.
  function stepAside() {
    if (!pill || !pill.isConnected) return;
    const moved = { x: parseFloat(pill.style.getPropertyValue(SHIFT_X)) || 0, y: parseFloat(pill.style.getPropertyValue(SHIFT_Y)) || 0 };
    const want = { x: 0, y: 0 };
    const tab = document.getElementById(FOLD_TAB_ID);
    const tabBox = tab && tab.getBoundingClientRect();
    const tabbed = !!tabBox && tabBox.width > 0 && tabBox.height > 0;
    if (GfsBar.edge() !== null || tabbed) {
      pill.classList.add(MEASURING);
      const open = pill.getBoundingClientRect();
      pill.classList.remove(MEASURING);
      if (open.width > 0) {
        // `open` est la place déplacée : on y ajoute ce qu'elle a cédé vers la gauche (x) et on en retire ce qu'elle a cédé vers le bas (y) pour retrouver la place de repos.
        const home = { left: open.left + moved.x, top: open.top - moved.y, right: open.right + moved.x, bottom: open.bottom - moved.y };
        if (GfsBar.edge() !== null) {
          const bite = GfsBar.bite(home);
          want.x = Math.ceil(bite.right);
          want.y = Math.ceil(bite.top);
        }
        if (tabbed) {
          // Au repos la pastille n'est que le pourcentage, calé sur son bord droit : sa place est celle du pourcentage, plus le cadre et le rembourrage (3 px de chaque côté).
          const value = valueButton.getBoundingClientRect();
          const restWidth = value.width + 6;
          const rest = { left: home.right - want.x - restWidth, right: home.right - want.x, top: home.top + want.y, bottom: home.bottom + want.y };
          if (rest.left < tabBox.right && rest.right > tabBox.left && rest.top < tabBox.bottom && rest.bottom > tabBox.top) want.y = Math.max(want.y, Math.ceil(tabBox.bottom + TAB_GAP - home.top));
        }
      }
    }
    if (want.x !== moved.x) { if (want.x) pill.style.setProperty(SHIFT_X, want.x + 'px'); else pill.style.removeProperty(SHIFT_X); }
    if (want.y !== moved.y) { if (want.y) pill.style.setProperty(SHIFT_Y, want.y + 'px'); else pill.style.removeProperty(SHIFT_Y); }
  }

  function updatePill() {
    if (!pill) return;
    placePill();
    const container = zoomable();
    const zoom = container ? appliedFactor(container) : 1;
    valueButton.textContent = I18n.t('pageZoom.value', { n: Math.round(zoom * 100) });
    const grey = (button, off) => { if (off) button.setAttribute('aria-disabled', 'true'); else button.removeAttribute('aria-disabled'); };
    grey(outButton, !container || zoom <= MIN + 0.001);
    grey(inButton, !container || zoom >= MAX - 0.001);
    grey(valueButton, !container);
    grey(fitButton, !container);
    fitButton.setAttribute('aria-pressed', container && mode === 'fit' ? 'true' : 'false');
    applyTexts(!!container);
  }

  function build() {
    pill = Dom.el('div', 'pp-page-zoom');
    pill.id = 'pp-page-zoom';
    pill.setAttribute('role', 'region'); // un repère nommé (l'étiquette est posée par applyTexts) : une pastille hors repère est du contenu hors repère pour un lecteur d'écran et pour l'audit (axe, règle region)
    outButton = Dom.button('pp-page-zoom-step', '−');
    outButton.id = 'pp-page-zoom-out';
    valueButton = Dom.button('pp-page-zoom-value');
    valueButton.id = 'pp-page-zoom-value';
    inButton = Dom.button('pp-page-zoom-step', '+');
    inButton.id = 'pp-page-zoom-in';
    const separator = Dom.el('span', 'pp-page-zoom-sep');
    separator.setAttribute('aria-hidden', 'true');
    fitButton = Dom.button('pp-page-zoom-fit');
    fitButton.id = 'pp-page-zoom-fit';
    // Le pourcentage en dernier, au bord droit : à l'ouverture (survol ou Tab) les autres commandes apparaissent à sa gauche et il ne bouge pas, sous la
    // souris qui l'a trouvé - un clic dessus rend toujours l'affichage d'origine, ouverte ou non.
    pill.append(outButton, inButton, fitButton, separator, valueButton);
    // Un appui sur la pastille ne prend pas le focus : le curseur et la sélection restent où ils sont (même geste que les barres flottantes). Au
    // clavier, Tab puis Entrée ou Espace font ce que fait le clic.
    pill.addEventListener('mousedown', event => event.preventDefault());
    pill.addEventListener('click', onPillClick);
    document.body.appendChild(pill);
  }

  // `options` : { apply, refresh, template }. apply() pose le facteur sur les deux conteneurs et dit si l'un a changé (js/main.js:applyPageFitZoomToBoth) ;
  // refresh() refait ce qui se mesure sur le rendu (pagination de l'éditeur, Lecture) ; template() donne { id, name } du modèle affiché.
  function wire(options) {
    if (pill) return;
    host = options;
    build();
    // La molette est écoutée sur les deux conteneurs et la pastille seulement (pas sur le document) : un écouteur qui peut annuler la molette fait
    // attendre le défilement du thread principal, il ne doit pas peser sur la barre d'outils ni sur les fenêtres.
    [containerOf(EDITOR_ID), containerOf(READER_ID), pill].forEach(target => { if (target) target.addEventListener('wheel', onWheel, { passive: false }); });
    document.addEventListener('keydown', onKeydown, true);
    document.addEventListener('mousedown', onColumnDragStart, true);
    // Le pourcentage et le grisé suivent tout ce qui change le facteur ou ce qu'on voit : redimensionnement, orientation, mode, case d'aperçu, modèle.
    if (typeof MutationObserver === 'function') {
      const observer = new MutationObserver(updatePill);
      [containerOf(EDITOR_ID), containerOf(READER_ID)].forEach(c => { if (c) observer.observe(c, { attributes: true, attributeFilter: ['class', 'style'] }); });
    }
    // Une barre de défilement qui apparaît ou disparaît (le texte s'allonge, un niveau plus grand fait dépasser la feuille) et un panneau qu'on
    // redimensionne changent la taille utile du document sans toucher à sa classe ni à son style : la pastille se replace.
    if (typeof ResizeObserver === 'function') {
      const sizes = new ResizeObserver(placePill);
      [containerOf(EDITOR_ID), containerOf(READER_ID)].forEach(c => { if (c) sizes.observe(c); });
    } else window.addEventListener('resize', placePill);
    // La barre de GFS qui bouge déplace aussi le bouton de sortie de la Lecture épurée (son propre abonné, qui peut passer après celui-ci) : la pastille se replace tout de suite, puis à l'image suivante.
    GfsBar.onChange(() => { placePill(); if (document.body.classList.contains('pp-clean-reading')) requestAnimationFrame(placePill); });
    updatePill();
  }

  return { wire, useTemplate, factorFor, place: placePill, rowGrow, syncRowGrow };
})();
