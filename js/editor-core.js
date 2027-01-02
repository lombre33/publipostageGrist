// Boîte à outils bas niveau de l'éditeur : les utilitaires utilisés par plusieurs modules sans propriétaire naturel (patchNodeAndReselect, le kit de
// panneaux flottants, createSelectionPreserver, les commandes sur une sélection de cases). Aucune logique métier, que des primitives. Script
// classique (pas type="module"), même partage de portée globale que GristAPI, Editor et Variables.
const EditorCore = (function () {
  let editor = null;
  let floatingUi = null;
  let NodeSelectionClass = null;
  let TextSelectionClass = null;
  function setEditor(ed) { editor = ed; }
  function getEditor() { return editor; }
  // Rend le clavier à l'éditeur quand une fenêtre se referme ; sans éditeur, rien.
  function focusEditor() { if (editor) editor.commands.focus(); }
  function setFloatingUi(lib) { floatingUi = lib; }
  function setNodeSelectionClass(cls) { NodeSelectionClass = cls; }
  function getTextSelectionClass() { return TextSelectionClass; }
  function setTextSelectionClass(cls) { TextSelectionClass = cls; }

  function patchNodeAndReselect(ed, pos, newAttrs) {
    // Partagé par updateAttrs/updateSelectedImage/updateSelectedBadge : setNodeMarkup() remplace le nœud, donc la NodeSelection doit être recréée
    // explicitement dessus (sinon retombe en curseur texte).
    const { state, view } = ed;
    const tr = state.tr.setNodeMarkup(pos, undefined, newAttrs);
    if (NodeSelectionClass) tr.setSelection(NodeSelectionClass.create(tr.doc, pos));
    view.dispatch(tr);
  }

  // En Aperçu A4 la feuille a la largeur de la page, quel que soit le panneau (`--pp-page-width`, ou la plus large de ses pages quand elles ne sont pas toutes du même sens), et
  // `.tiptap` la remplit moins les marges : la largeur du texte se lit sur ces variables (PageLayout.applyToPreviewCss, que la règle CSS lit de même) plutôt qu'à la mesure. `clientWidth`
  // est un entier, que le moteur arrondit autrement à chaque échelle de la feuille (719 ou 720 px selon le panneau) : une largeur utile qui bouge d'un pixel avec le panneau fait bouger
  // ce qu'on en écrit dans le document. 0 : variables absentes ou illisibles, l'appelant mesure.
  function pageContentWidthPx(container) {
    const cs = getComputedStyle(container);
    const sheet = parseFloat(cs.getPropertyValue(container.classList.contains('pp-mixed-pages') ? '--pp-mixed-sheet-width' : '--pp-page-width'));
    const left = parseFloat(cs.getPropertyValue('--pp-margin-left'));
    const right = parseFloat(cs.getPropertyValue('--pp-margin-right'));
    return sheet > 0 && left >= 0 && right >= 0 && sheet > left + right ? sheet - left - right : 0;
  }

  function editorContentWidthPx(currentEditor) {
    // clientWidth inclut son propre padding (la marge de page de l'Aperçu A4) ; partagé entre clampOverflowingTables et l'alignement des images en
    // calque. Jamais négative : un éditeur masqué (Lecture, macro-modèle) a un clientWidth de 0 mais garde son padding calculé, et la soustraction
    // donnerait une largeur négative que clampOverflowingTables prendrait pour une vraie mesure, ramenant toutes les colonnes d'un tableau à 25 px. 0
    // veut dire « pas de mise en page, rien à mesurer ». En Aperçu A4, la largeur de la page elle-même (pageContentWidthPx) : la même à toutes les tailles de panneau.
    const rootEl = currentEditor.view.dom;
    const rootCs = getComputedStyle(rootEl);
    const measured = Math.max(0, rootEl.clientWidth - (parseFloat(rootCs.paddingLeft) || 0) - (parseFloat(rootCs.paddingRight) || 0));
    const container = measured && rootEl.closest ? rootEl.closest('#editor-container.a4-preview') : null;
    return (container && pageContentWidthPx(container)) || measured;
  }

  // --- Les mesures qui s'écrivent dans le document ---
  // La taille du panneau ne doit jamais changer ce qu'un modèle enregistre. Or tout ce que le DOM mesure dépend de l'échelle de la feuille (le zoom d'ajustement à la largeur du panneau,
  // que chaque moteur arrondit à sa façon : des entiers pour `clientWidth` et `offsetLeft`, des soixante-quatrièmes de pixel pour `getBoundingClientRect`) et, sans Aperçu A4, de la
  // largeur du panneau même. `pageScale` ouvre donc, le temps d'une mesure, la page telle que l'export la voit : la feuille à l'échelle 1 (`--pp-fit-zoom` et `--pp-content-fix` à 1) et,
  // sans aperçu, à la largeur d'une page A4 (la classe `a4-preview` posée le temps de la mesure). Ouverte à la première mesure seulement (`measure`) : un document sans colonne à geler
  // ni image à placer ne paie rien. Le tout dans le même tour de boucle : rien ne s'affiche entre l'ouverture et la fermeture, et les observateurs (ResizeObserver, MutationObserver)
  // ne voient que l'état d'avant et celui d'après, identiques. Aucune transaction ne doit partir pendant que la fenêtre est ouverte (la mise à jour d'une feuille de pages mêlées y
  // poserait son propre zoom, que la fermeture écraserait) : l'appelant mesure, ferme, puis écrit. Un éditeur masqué n'a rien à mesurer : la fenêtre ne s'ouvre pas.
  // Les variables qui font l'échelle de la feuille, avec leur valeur à l'échelle 1 : le zoom d'ajustement, sa correction, et l'écart de hauteur des lignes de tableau que le zoom provoque
  // (`--pp-row-grow`, js/page-zoom.js:rowGrow, retranché du bas des cases par css/editor-v2.css) - nul à l'échelle 1, où la ligne est celle de l'hôte de mesure.
  const PAGE_SCALE_VARS = { '--pp-fit-zoom': '1', '--pp-content-fix': '1', '--pp-row-grow': '0px' };
  const PAGE_SCALE_NAMES = Object.keys(PAGE_SCALE_VARS);
  function openPageScale(container) {
    // Une grille n'a pas de page : ses tailles se mesurent là où elles sont, sans lui poser d'Aperçu A4 le temps d'une mesure.
    if (container.classList.contains('v2-grid-mode')) return null;
    const wasA4 = container.classList.contains('a4-preview');
    const was = PAGE_SCALE_NAMES.map(name => container.style.getPropertyValue(name));
    if (wasA4 && was.every((value, i) => !value || parseFloat(value) === parseFloat(PAGE_SCALE_VARS[PAGE_SCALE_NAMES[i]]))) return null;
    const { scrollTop, scrollLeft } = container;
    PAGE_SCALE_NAMES.forEach(name => container.style.setProperty(name, PAGE_SCALE_VARS[name]));
    if (!wasA4) container.classList.add('a4-preview');
    return () => {
      PAGE_SCALE_NAMES.forEach((name, i) => { if (was[i]) container.style.setProperty(name, was[i]); else container.style.removeProperty(name); });
      if (!wasA4) container.classList.remove('a4-preview');
      // Le défilement reste là où il était : l'ancrage du défilement du moteur a pu le déplacer pendant que la feuille changeait de hauteur.
      if (container.scrollTop !== scrollTop) container.scrollTop = scrollTop;
      if (container.scrollLeft !== scrollLeft) container.scrollLeft = scrollLeft;
    };
  }
  function pageScale(currentEditor) {
    const tiptapEl = currentEditor && currentEditor.view ? currentEditor.view.dom : null;
    const container = tiptapEl && tiptapEl.closest ? tiptapEl.closest('#editor-container') : null;
    let opened = false;
    let restore = null;
    return {
      measure(read) {
        if (!opened && container && tiptapEl.getClientRects().length) { opened = true; restore = openPageScale(container); }
        return read();
      },
      // Rend true quand la page a vraiment changé d'échelle le temps de la mesure : ce que l'écran affiche (la pagination) est alors à refaire à son échelle.
      close() {
        const changed = !!restore;
        if (restore) restore();
        restore = null;
        opened = false;
        return changed;
      },
    };
  }
  // Le cas courant d'une mesure unique : `fn` s'exécute sur la page à l'échelle 1, qui se referme avant le retour (même si `fn` lève).
  function atPageScale(currentEditor, fn) {
    const scale = pageScale(currentEditor);
    try { return scale.measure(fn); } finally { scale.close(); }
  }

  function layoutZoom(el) {
    // Facteur de réduction de la feuille A4 (`zoom: var(--pp-fit-zoom)` sur .v2-page-sheet et .reader-content, posé par applyPageFitZoom de js/main.js)
    // : à ~700 px de panneau il vaut ~0,85. Les rectangles de getBoundingClientRect et les déplacements de la souris sont en pixels écran, alors que
    // `left`, `top` et `width` d'une image s'écrivent en pixels de mise en page : tout geste qui passe de l'un à l'autre divise par ce facteur
    // (redimensionner, déplacer, aligner, passer en calque). Repli sur 1 : feuille non réduite (grand panneau, Aperçu A4 décoché). La Lecture
    // (js/reader-mode.js) mesure de même sa feuille `.reader-content`.
    const sheet = el && el.closest ? el.closest('.v2-page-sheet, .reader-content') : null;
    const zoom = sheet ? parseFloat(getComputedStyle(sheet).zoom) : NaN;
    return (isFinite(zoom) && zoom > 0) ? zoom : 1;
  }

  // Le zoom que le moteur applique vraiment au texte et aux marges de la page, que la feuille doit lui avoir donné (`zoom` de .v2-page-sheet, lu par layoutZoom). Chez une personne,
  // sous Firefox (capture du 21/10), le contenu se dessinait au carré du zoom de la feuille (63 % quand la feuille est à 79 %) : le texte et la marge de gauche plus petits que
  // ceux de la page, et chaque réserve posée sous le dernier bloc d'une page, en pixels du contenu, trop courte du rapport : la copie d'une diapositive tombait au bas de la page
  // d'avant. Aucun moteur d'ici (Chromium, Firefox 136, Gecko 158) ne le fait ; la mesure, elle, le dit : la largeur dessinée de `.tiptap` sur sa largeur de mise en page. Quand
  // elle s'écarte du zoom de la feuille, `--pp-content-fix` (sur le conteneur ; css/editor-v2.css en fait le `zoom` de `.tiptap`) prend le rapport qui manque, jusqu'à ce que
  // le contenu soit au zoom de la feuille. Sans écart, la variable n'existe pas et rien ne change.
  // Deux seuils : le rapport se corrige dès 0,3 % d'écart (l'arrondi de `offsetWidth` en laisse moins de 0,2 %), et une correction qui laisse 1,5 % d'écart est retirée.
  // Le rapport se corrige comme si le zoom dessiné suivait `--pp-content-fix` à la puissance un (le double zoom de la feuille). Si la première correction ne suffit pas, c'est
  // que le moteur le combine autrement : la puissance se tire alors des deux dernières mesures, et la passe suivante vise juste (sinon une correction trop forte, puis trop faible,
  // finissait retirée et le contenu restait à la mauvaise échelle).
  const CONTENT_ZOOM_SETTLE = 0.003;
  const CONTENT_ZOOM_REJECT = 0.015;
  function contentZoom(tiptapEl) {
    const layoutWidth = tiptapEl.offsetWidth;
    const drawnWidth = tiptapEl.getBoundingClientRect().width;
    return (layoutWidth >= 300 && drawnWidth > 0) ? drawnWidth / layoutWidth : null;
  }
  function adjustContentZoom(container, tiptapEl) {
    const sheet = tiptapEl.parentElement;
    if (!sheet || !sheet.classList.contains('v2-page-sheet')) return;
    const wanted = layoutZoom(tiptapEl);
    const offBy = (got, limit) => got !== null && Math.abs(got / wanted - 1) >= limit;
    let fix = parseFloat(container.style.getPropertyValue('--pp-content-fix')) || 1;
    let previous = null;
    for (let k = 0; k < 3; k++) {
      const got = contentZoom(tiptapEl);
      if (!offBy(got, CONTENT_ZOOM_SETTLE)) return;
      let power = 1;
      if (previous && Math.abs(fix / previous.fix - 1) > 0.01) {
        const measured = Math.log(got / previous.got) / Math.log(fix / previous.fix);
        if (measured > 0.3 && measured < 3) power = measured;
      }
      const next = Math.round(fix * Math.pow(wanted / got, 1 / power) * 10000) / 10000;
      if (!(next > 0.1 && next < 10)) break;
      previous = { fix, got };
      fix = next;
      container.style.setProperty('--pp-content-fix', String(fix));
    }
    if (offBy(contentZoom(tiptapEl), CONTENT_ZOOM_REJECT)) container.style.removeProperty('--pp-content-fix');
  }
  // Le contenu se dessine-t-il à une autre échelle que la feuille, au-delà du seuil de rejet ? Deux largeurs lues, rien de posé (la veille de js/editor.js:watchContentZoom).
  function contentZoomIsOff(tiptapEl) {
    const got = contentZoom(tiptapEl);
    return got !== null && Math.abs(got / layoutZoom(tiptapEl) - 1) >= CONTENT_ZOOM_REJECT;
  }
  // Rend true si `--pp-content-fix` a changé : la pagination, mesurée avec l'ancien rapport, est alors à refaire.
  function settleContentZoom(container, tiptapEl) {
    const before = container.style.getPropertyValue('--pp-content-fix');
    adjustContentZoom(container, tiptapEl);
    return container.style.getPropertyValue('--pp-content-fix') !== before;
  }

  function createStepSheets(anchor, className) {
    // Règles posées une à une pendant le calcul d'une pagination (js/header-footer-preview.js, js/reader-mode.js) : la coupure suivante mesure le
    // document avec les réserves déjà posées, donc chaque règle agit avant la mesure d'après. Réécrire la feuille entière à chaque coupure refait le
    // style de tout le document (86 ms par page pour un tableau de 1 000 lignes : un calcul quadratique en nombre de pages) alors qu'une feuille
    // ajoutée n'invalide que ce qu'elle vise (8 ms). Chaque règle va donc dans sa feuille <style>, posée à la suite de `anchor` et des précédentes :
    // même ordre, même cascade que dans la feuille unique, que l'appelant remplit d'un coup à la fin du calcul avant `clear()`. `className` est repris
    // par chaque feuille posée. `add` rend la feuille posée : un calcul qui pose plusieurs règles d'un coup peut en retirer une partie.
    const sheets = [];
    return {
      add(rule) {
        const sheet = document.createElement('style');
        if (className) sheet.className = className;
        sheet.textContent = rule;
        (sheets.length ? sheets[sheets.length - 1] : anchor).after(sheet);
        sheets.push(sheet);
        return sheet;
      },
      clear() {
        sheets.forEach(sheet => sheet.remove());
        sheets.length = 0;
      },
    };
  }

  // L'écart toléré entre le haut d'un bloc qui ouvre une page et le haut du corps de cette page (pixels de mise en page) : les arrondis du moteur (1/64 de pixel écran) en
  // restent loin.
  const RESERVE_TOLERANCE_PX = 0.5;
  function opensPageAt(topRel, bodyTopRel) { return Math.abs(topRel - bodyTopRel) < RESERVE_TOLERANCE_PX; }
  function fitReserve(sheet, ruleFor, margin, topOf, bodyTopRel) {
    // La réserve d'une coupure entre deux blocs (js/header-footer-preview.js, js/reader-mode.js) : `sheet` porte déjà la règle `ruleFor(margin)` (pixels de mise en page) sous le
    // bloc qui finit la page, et `topOf()` lit le haut du bloc qui ouvre la page suivante, qui doit commencer au haut du corps de cette page (`bodyTopRel`, même repère). Il n'y
    // est pas toujours (sous Firefox, chez une personne, la diapositive dupliquée commençait au bas de la page 1, au-dessus de la couture) : la règle se corrige alors de l'écart,
    // puis, si le bloc n'a pas bougé d'autant, de ce que la dernière correction a vraiment fait (trois essais au plus). Une correction qui ne le rapproche pas (sa propre marge
    // l'emporte) est retirée. Vrai si le bloc est au rendez-vous.
    let off = topOf() - bodyTopRel;
    let moves = 1;
    for (let k = 0; k < 3 && !opensPageAt(off + bodyTopRel, bodyTopRel); k++) {
      const tried = margin - off / moves;
      if (tried < 0) break;
      sheet.textContent = ruleFor(tried);
      const after = topOf() - bodyTopRel;
      const slope = (after - off) / (tried - margin);
      if (!(slope > 0.1) || Math.abs(after) >= Math.abs(off)) { sheet.textContent = ruleFor(margin); break; }
      margin = tried; off = after; moves = slope;
    }
    return opensPageAt(topOf(), bodyTopRel);
  }

  // La règle de réserve d'une coupure : `px` de marge sous le bloc `afterEl`, enfant de rang `nth` de la feuille `sheetSelector` (`#editor-container .tiptap`, ou la feuille de la
  // Lecture). Sa FORME décide de ce que le navigateur refait à chaque feuille posée, réécrite ou retirée (trois à quatre par pagination) :
  //   - un bloc quelconque : `feuille > *:nth-child(N)`. La règle peut viser n'importe quel bloc ; Chromium refait le style de tous les blocs (629 pour 39 diapositives : 16 ms la
  //     feuille de 38 règles) ;
  //   - le repère d'un saut de page (ce par quoi finit chaque diapositive d'une présentation ; la classe lui vient du texte et ne change jamais) : la règle le nomme, et Chromium
  //     ne revoit que les repères (4 ms). Elle s'écrit de plus SANS combinateur d'ancêtre, `.page-break-marker:nth-child(N):is(feuille > *)`, pour Gecko : d'une règle
  //     `#editor-container .tiptap > .page-break-marker…`, Firefox retient l'id le plus à gauche et refait le style de TOUT ce que `#editor-container` contient
  //     (servo/components/style/invalidation/stylesheets.rs, collect_invalidations : « the outermost local name, class, or ID selector to the left of an ancestor combinator ») ;
  //     d'une règle sans combinateur d'ancêtre, il ne retient que la classe du bloc visé et ne revoit que les repères. Relevé du 11/11 chez une personne, sous Firefox, sur une
  //     présentation de 57 diapositives : 69 800 éléments restylés à chaque feuille, 0,27 s chacune, 112 fois par pagination (29 s ; l'autre moitié du relevé est dans
  //     placeReservesAtOnce). `:is()` ne se lit pas comme un ancêtre : le sélecteur n'a qu'une suite, celle du bloc.
  // Le même bloc est visé, avec la même cascade ou une plus forte (un id, deux ou trois classes : aucune autre règle de marge n'a d'id).
  function reserveRule(sheetSelector, afterEl, nth, px) {
    const marker = !!(afterEl && afterEl.classList && afterEl.classList.contains('page-break-marker'));
    return (marker ? '.page-break-marker:nth-child(' + nth + '):is(' + sheetSelector + ' > *)' : sheetSelector + ' > *:nth-child(' + nth + ')') + ' { margin-bottom: ' + px + 'px; }';
  }

  // --- Les réserves d'une suite de coupures simples, posées d'un coup (js/header-footer-preview.js et js/reader-mode.js:placeSimpleSeamsAtOnce) ---------------------------------
  // Le calcul une à une pose la règle d'une coupure puis mesure le document avant la suivante : une mise en page par page. Ici, une lecture d'abord (le bas du bloc de chaque coupure,
  // l'écart jusqu'au bloc suivant) ; puis chaque coupure se calcule comme une à une, sur la position que son bloc aura une fois les règles d'avant posées ; toutes les règles se posent
  // d'un coup, et une seconde lecture vérifie chaque coupure. Ce qui en sort est toujours ce que le calcul une à une aurait posé : la première coupure qui n'est pas au rendez-vous,
  // et toutes celles d'après, sont rendues à l'appelant.
  //
  // Prévoir la position d'un bloc, c'est savoir ce que le moteur fait d'une marge : posée en px, elle devient, sous le zoom de la feuille, l'écart jusqu'au bloc suivant, rangé sur
  // la grille de mise en page du moteur. Chromium et WebKit rangent au 1/64 de pixel, vers le bas (mesuré) ; Gecko au 1/60, au plus proche, en simple précision (ses « unités
  // d'application » : layout/base/Units.h, NSToCoordRound), et ses rectangles sortent au 1/65536 (dom/base/DOMRect.cpp). Relevé du 11/11 chez une personne, sous Firefox : avec
  // le seul arrondi de Chromium, la deuxième coupure n'était jamais où le calcul la prévoyait, chaque appel n'en posait donc qu'une, et une présentation de 57 diapositives payait
  // 112 feuilles de style posées ou réécrites par pagination (29 s ; reserveRule dit ce que chacune coûtait). L'arrondi s'apprend donc sur ce que
  // le moteur a vraiment posé (learnReserveRounding) : le premier calcul d'une session part de celui de Chromium, le suivant de celui qui explique les écarts lus.
  //   `laid(margin, zoom)` : l'écart posé, en cases de la grille ; `at(bottom, shift)` : la position (pixels écran, telle que le moteur la rendra) d'un bord lu à `bottom` et
  //   descendu de `shift` cases.
  const gecko = au => Math.round(au * 65536 / 60) / 65536;
  const RESERVE_ROUNDINGS = [
    { name: 'floor64', units: 64, laid: (margin, zoom) => Math.floor(margin * zoom * 64), at: (bottom, shift) => bottom + shift / 64 },
    { name: 'round60', units: 60, laid: (margin, zoom) => Math.floor(Math.fround(Math.fround(Math.fround(Math.fround(margin) * Math.fround(zoom)) * 60) + 0.5)), at: (bottom, shift) => gecko(Math.round(bottom * 60) + shift) },
    { name: 'round64', units: 64, laid: (margin, zoom) => Math.round(margin * zoom * 64), at: (bottom, shift) => bottom + shift / 64 },
    { name: 'floor60', units: 60, laid: (margin, zoom) => Math.floor(margin * zoom * 60), at: (bottom, shift) => gecko(Math.round(bottom * 60) + shift) },
  ];
  let reserveRounding = RESERVE_ROUNDINGS[0];
  // L'arrondi retenu (son nom) ; avec un nom, le pose (les essais rejouent un moteur qui n'arrondit pas comme prévu).
  function reserveRoundingName(name) {
    if (name !== undefined) reserveRounding = RESERVE_ROUNDINGS.find(r => r.name === name) || RESERVE_ROUNDINGS[0];
    return reserveRounding.name;
  }
  // Deux cases voisines de deux grilles différentes sont à 1/960 de pixel au plus près ; les rectangles de Gecko sont justes au 1/65536.
  const RESERVE_GRID_SLACK_PX = 1 / 4096;
  // Ce que le moteur a posé pour chaque marge (`samples` : { margin, gap } - l'écart lu sous le bloc, en pixels écran) désigne son arrondi : celui qui explique quatre écarts sur cinq
  // au moins, et plus que tous les autres, est retenu pour la suite. Rend vrai si l'arrondi courant n'expliquait pas les écarts et qu'aucun autre ne le fait (un moteur inconnu, ou
  // un contenu qui ne se dessine pas au zoom de la feuille) : l'appelant cesse alors de poser d'un coup.
  function learnReserveRounding(samples, zoom) {
    if (samples.length < 2) return false;
    const fits = rounding => samples.filter(s => Math.abs(rounding.laid(s.margin, zoom) / rounding.units - s.gap) < RESERVE_GRID_SLACK_PX).length;
    const enough = Math.max(2, Math.ceil(samples.length * 0.8));
    const current = fits(reserveRounding);
    let best = reserveRounding;
    let bestFits = current;
    RESERVE_ROUNDINGS.forEach((rounding) => { const n = fits(rounding); if (n > bestFits) { best = rounding; bestFits = n; } });
    if (best !== reserveRounding && bestFits >= enough) { reserveRounding = best; return false; }
    return current < enough;
  }
  // Le calcul d'une coupure, celui du calcul une à une (placePaginationSeam, placeSeam), depuis le bas à l'écran du bloc qui finit la page et le haut du corps de cette page.
  function reserveStep(geo, i, afterBottomScreen, bodyTopRel) {
    const afterBottomRel = (afterBottomScreen - geo.rootTop) / geo.zoom;
    const remaining = Math.max(geo.minRemaining || 0, geo.capacityOf(i) - (afterBottomRel - bodyTopRel));
    const seamHeight = geo.seamHeightOf(i);
    return { afterBottomScreen, remaining, margin: seamHeight + remaining, bodyTopRel: afterBottomRel + remaining + seamHeight };
  }
  // Pose d'un coup les réserves de `count` coupures simples qui se suivent.
  //   `geo` : { zoom, rootTop (le haut du texte, pixels écran), bodyTopRel (le haut du corps de la première page de la suite, pixels de mise en page depuis `rootTop`),
  //             capacityOf(i) (la place du corps de la page que la coupure i finit), seamHeightOf(i) (la hauteur de sa couture) } ;
  //   `io`  : { bottom(i) (lit le bas à l'écran du bloc qui finit la page), nextTop(i) (lit le haut du bloc qui ouvre la page suivante ; null s'il n'y en a pas),
  //             write(margins) (pose la feuille des réserves, une marge par coupure dans l'ordre, à la place de celle d'avant) }.
  // Rend { steps, missed } : `steps`, les coupures posées dans l'ordre ({ afterBottomScreen, remaining, margin, bodyTopRel }, les nombres du calcul une à une), la feuille ne
  // portant plus que leurs règles ; `missed`, vrai quand l'arrondi du moteur n'a pas été reconnu.
  // Une marge qui ne l'emporte pas sur l'écart d'avant (une marge du bloc suivant plus grande) arrête la prévision.
  function placeReservesAtOnce(count, geo, io) {
    const { zoom } = geo;
    const rounding = reserveRounding;
    const unitsOf = px => Math.round((px - geo.rootTop) * rounding.units);
    const natural = [];
    for (let i = 0; i < count; i++) {
      const bottom = io.bottom(i);
      const top = io.nextTop(i);
      natural.push({ bottom, gap: top === null ? null : Math.round((top - bottom) * rounding.units) });
    }
    const planned = [];
    let shift = 0;
    let bodyTopRel = geo.bodyTopRel;
    for (let i = 0; i < count; i++) {
      const { bottom, gap } = natural[i];
      const step = reserveStep(geo, i, rounding.at(bottom, shift), bodyTopRel);
      step.units = unitsOf(bottom) + shift;
      bodyTopRel = step.bodyTopRel;
      planned.push(step);
      const laid = rounding.laid(step.margin, zoom);
      if (gap === null || laid < gap) break;
      step.wins = true;
      shift += laid - gap;
    }
    io.write(planned.map(step => step.margin));
    // Une lecture pour toutes les coupures. Chaque coupure posée l'est vraiment : son bloc finit sur la case prévue, et le bloc qui ouvre la page suivante commence au haut de son
    // corps (comme fitReserve le vérifie).
    const actual = planned.map((step, i) => ({ bottom: io.bottom(i), top: io.nextTop(i) }));
    const opens = (top, step) => top === null || opensPageAt((top - geo.rootTop) / zoom, step.bodyTopRel);
    let held = 0;
    while (held < planned.length && unitsOf(actual[held].bottom) === planned[held].units && opens(actual[held].top, planned[held])) held++;
    let exact = 0;
    while (exact < held && actual[exact].bottom === planned[exact].afterBottomScreen) exact++;
    // L'arrondi se réapprend dès qu'une coupure n'est pas au nombre prévu, même sur sa case (comptées sur une grille qui n'est pas celle du moteur, les cases tombent parfois justes
    // par hasard) ; il n'est dit « non reconnu » que si une coupure a manqué sa case.
    const unknown = exact < planned.length
      && learnReserveRounding(planned.map((step, i) => ({ margin: step.margin, gap: step.wins && actual[i].top !== null ? actual[i].top - actual[i].bottom : null })).filter(s => s.gap !== null), zoom);
    const missed = unknown && held < planned.length;
    // Sur la bonne case, le bloc n'est pas toujours au nombre prévu (un arrondi pas encore appris, un rectangle rendu en simple précision très bas dans un long document) : la règle
    // du calcul une à une se calcule sur le nombre LU. À partir de la première coupure dans ce cas, les règles se recalculent donc sur ce qui vient d'être lu et se reposent ; une
    // relecture les confirme : un bloc resté exactement où il était a la règle que le calcul une à une lui aurait donnée.
    let placed = held;
    let inSheet = planned.length;
    if (exact < held) {
      bodyTopRel = exact ? planned[exact - 1].bodyTopRel : geo.bodyTopRel;
      for (let i = exact; i < held; i++) {
        planned[i] = reserveStep(geo, i, actual[i].bottom, bodyTopRel);
        bodyTopRel = planned[i].bodyTopRel;
      }
      io.write(planned.slice(0, held).map(step => step.margin));
      inSheet = held;
      placed = exact;
      while (placed < held && io.bottom(placed) === actual[placed].bottom && opens(io.nextTop(placed), planned[placed])) placed++;
    }
    if (placed < inSheet) io.write(planned.slice(0, placed).map(step => step.margin));
    // `held`, `exact`, `rounding` : de quoi lire, dans le rapport de fluidité, pourquoi une suite s'arrête avant sa fin (js/reader-mode.js:placeSimpleSeamsAtOnce).
    return { steps: planned.slice(0, placed), missed, held, exact, rounding: reserveRounding.name };
  }

  function nextInFlow(el) {
    // Le bloc qui ouvre la page après `el`, la réserve d'une coupure posée sous lui (js/header-footer-preview.js, js/reader-mode.js) : son premier frère dans le flux. Un
    // bloc en position absolue (un cadre posé sur sa diapositive) ne prend pas de place dans la page et n'en ouvre aucune.
    let next = el.nextElementSibling;
    while (next && /^(absolute|fixed)$/.test(getComputedStyle(next).position)) next = next.nextElementSibling;
    return next;
  }

  function previousInFlow(el) {
    // Le bloc qui précède `el` dans le flux : son premier frère d'avant qui prend de la place (ni en position absolue, ni caché : une feuille de style posée dans la page n'est pas un bloc).
    let previous = el.previousElementSibling;
    while (previous) {
      const style = getComputedStyle(previous);
      if (!/^(absolute|fixed)$/.test(style.position) && style.display !== 'none') break;
      previous = previous.previousElementSibling;
    }
    return previous;
  }

  function gapAbove(el, root, zoom) {
    // L'écart naturel (pixels de mise en page) entre le bord haut de `el`, un bloc de premier niveau de `root`, et ce qui le précède : le bord bas du bloc d'avant ou, pour le premier, le haut du
    // contenu de `root` (sous son remplissage). C'est la marge d'un bloc que la hauteur d'aucun des deux ne porte - un tableau (6 px), une citation ou un bloc de code (4 px) : elle sort de la boîte
    // de l'enveloppe du tableau (`overflow-x: visible` en Aperçu A4) et se confond avec celle du voisin. La pagination (js/header-footer-preview.js:computePageBreaks, js/reader-mode.js:
    // computePageBreakOffsets) l'ajoute à la place que la page prend ; à lire avant qu'elle pose ses réserves, qui écartent les blocs.
    const previous = previousInFlow(el);
    const edge = previous ? previous.getBoundingClientRect().bottom : root.getBoundingClientRect().top + (parseFloat(getComputedStyle(root).paddingTop) || 0) * zoom;
    return Math.max(0, (el.getBoundingClientRect().top - edge) / zoom);
  }

  // Barre contextuelle flottante, positionnée par @floating-ui/dom et ancrée dans document.body (aucun contexte d'empilement d'un ancêtre ne la
  // gêne).
  function createFloatingPanel(className, innerHTML, onAction, onInput) {
    const el = document.createElement('div');
    el.className = className;
    Dom.setMarkup(el, innerHTML);
    // Le nom de chaque bouton tel qu'il est à sa création (son nom accessible, ou son info-bulle d'alors, celle du bouton non grisé) : un bouton grisé prend sa raison pour info-bulle et pour nom,
    // et la bulle de l'icône (js/lock-diagnostic.js:identify) retrouve ici le nom que l'icône avait.
    el.querySelectorAll('button[data-action]').forEach((btn) => {
      const label = btn.getAttribute('aria-label') || btn.getAttribute('title');
      if (label) btn.setAttribute('data-pp-bar-label', label);
    });
    // mousedown+preventDefault : évite de perdre le focus/la sélection ProseMirror avant que l'action ne s'exécute.
    let pressedBtn = null;
    // Une icône grisée AVEC sa raison (`is-disabled`, posée par setDisabled de js/floating-toolbars.js : aria-disabled et `title` = la raison).
    const greyedWithReason = (btn) => btn.classList.contains('is-disabled') && btn.getAttribute('aria-disabled') === 'true';
    // Grisée ou non AU MOMENT DE L'APPUI : l'action (mousedown) peut griser son propre bouton (« Fusionner » fait UNE case, où il n'a plus d'objet), et le clic qui suit ne doit pas expliquer un
    // grisé que le geste vient de créer.
    let pressedGreyed = false;
    el.addEventListener('mousedown', (event) => {
      const btn = event.target.closest('button[data-action]');
      if (!btn) return;
      event.preventDefault();
      pressedBtn = btn;
      pressedGreyed = greyedWithReason(btn);
      // Le bouton n'est « appuyé » que jusqu'au relâchement, où qu'il ait lieu (le clic qui suit, s'il y en a un, passe avant la minuterie).
      document.addEventListener('mouseup', () => { setTimeout(() => { pressedBtn = null; }, 0); }, { once: true, capture: true });
      onAction(btn.dataset.action);
    });
    if (onInput) el.addEventListener('input', (event) => {
      const input = event.target.closest('[data-role]');
      if (input) onInput(input.dataset.role, input.value);
    });
    // Un bouton de la barre se déclenche aussi au clavier (Tab puis Entrée ou Espace) : ce clic-là n'est précédé d'aucun mousedown ; celui de la
    // souris est déjà passé par le mousedown ci-dessus.
    el.addEventListener('click', (event) => {
      const btn = event.target.closest('button[data-action]');
      if (!btn) return;
      // Une icône grisée AVEC sa raison ne fait rien, au clic comme au clavier : une bulle s'ouvre dessous et dit pourquoi (js/lock-bubble.js). Une icône grisée sans raison (`v2-hf-locked`) suit son chemin d'avant.
      // À la souris, c'est l'état de l'appui qui compte (le clic arrive après l'action) ; au clavier, aucun appui ne précède : l'état d'aujourd'hui.
      const greyed = pressedBtn === btn ? pressedGreyed : greyedWithReason(btn);
      if (greyed && LockBubble.openFor(btn, { keyboard: event.detail === 0 })) { pressedBtn = null; return; }
      if (pressedBtn === btn) { pressedBtn = null; return; }
      onAction(btn.dataset.action);
    });
    document.body.appendChild(el);
    let stopAutoUpdate = null;
    let docked = false;
    // Le calcul de position de la barre affichée, à refaire quand la barre de GFS bouge ou que le cadre change de taille (la zone est alors autre).
    let relayout = null;
    GfsBar.onChange(() => { if (relayout && !docked && el.classList.contains('visible')) relayout(); });
    function undock() {
      if (!docked) return;
      docked = false;
      el.classList.remove('docked', 'visible');
      el.style.left = '0px';
      el.style.top = '0px';
      document.body.appendChild(el);
    }
    return {
      el,
      // Fixée dans `slot` (une bande de la page, hors du défilement) au lieu de flotter : dans une grille, la barre de la case posée sur la case
      // courante recouvrirait les cases voisines, et un appui dessus tomberait sur ses boutons (js/grid-editor.js, css/grid.css). Une barre fixée
      // reste visible : hide() n'y fait plus rien, c'est la bande qui se montre ou se cache.
      dock(slot) {
        relayout = null;
        ViewportFit.releaseBar(el);
        if (stopAutoUpdate) { stopAutoUpdate(); stopAutoUpdate = null; }
        if (el.parentElement !== slot) slot.appendChild(el);
        docked = true;
        el.classList.add('docked', 'visible');
      },
      undock,
      isDocked() { return docked; },
      // `options` (facultatif, valeur ou fonction relue à chaque calcul) : { flip, shift } passés tels quels aux intergiciels de floating-ui (la
      // grille s'en sert pour que la barre ne recouvre pas ses bandeaux, js/grid-editor.js:floatingOptions), { offset } (l'écart avec l'ancre, 8 px par
      // défaut : la barre d'un tableau de document laisse la place aux lettres de ses bandeaux) et { placement } (au-dessus par défaut :
      // le menu d'une barre fixée en haut de la page, comme celle de la case d'une grille, s'ouvre dessous plutôt que sur la barre d'outils). Sans
      // `options`, rien ne change.
      show(referenceEl, options) {
        undock();
        // À l'ouverture seulement : show est rappelé à chaque transaction, panneau déjà affiché. Un menu (couleur, police) passe au-dessus de ceux
        // déjà ouverts et de toute barre flottante ; une barre flottante garde l'ordre du DOM (celle d'une bulle ou d'une image reste au-dessus de
        // celle du tableau que le même clic ouvre : Layers.raise la laisse, js/layers.js).
        const opening = !el.classList.contains('visible');
        el.classList.add('visible');
        if (opening) Layers.raise(el);
        const update = () => {
          const opts = (typeof options === 'function' ? options() : options) || {};
          ViewportFit.releaseBar(el); // la taille entière, pour que floating-ui la mesure (le plafond que la barre de GFS a pu imposer est rendu)
          floatingUi.computePosition(referenceEl, el, {
            placement: opts.placement || 'top',
            middleware: [floatingUi.offset(opts.offset == null ? 8 : opts.offset), floatingUi.flip(opts.flip), floatingUi.shift(Object.assign({ padding: 8 }, opts.shift))],
          }).then(({ x, y }) => {
            el.style.left = `${x}px`;
            el.style.top = `${y}px`;
            // La barre de GFS (js/gfs-bar.js) : la barre ou le menu qui en recouvre la zone glisse, ou se plafonne et défile sous une barre en bas, sans quitter son ancre.
            ViewportFit.avoidBar(el, referenceEl.getBoundingClientRect());
          });
        };
        relayout = update;
        if (stopAutoUpdate) stopAutoUpdate();
        stopAutoUpdate = floatingUi.autoUpdate(referenceEl, el, update);
      },
      hide() {
        if (docked) return;
        el.classList.remove('visible');
        relayout = null;
        if (stopAutoUpdate) { stopAutoUpdate(); stopAutoUpdate = null; }
      },
    };
  }

  // Filet de sécurité : les barres contextuelles (tableau, image, variable) ne se ferment normalement que sur un vrai changement de sélection
  // ProseMirror ; un clic hors de `.tiptap` et hors de `.v2-floating-toolbar` les referme toutes, pour les cas sans évènement ProseMirror (ex. clic
  // sur "Mode lecture"). La pastille du zoom de la page (js/page-zoom.js) n'en fait pas partie : un appui dessus ne prend pas le focus et ne change ni la
  // sélection ni le contexte, la barre de l'image ou du tableau reste ouverte et suit la feuille qui change d'échelle. Le menu qu'une de ces barres a
  // ouvert (les bordures du tableau, setOpenDropdownPanel avec son bouton) n'en fait pas partie non plus, ni les bandeaux d'un tableau de document
  // (`.pp-doc-strips`, js/grid-editor.js) : un appui sur une lettre ou un numéro garde le focus de l'éditeur et choisit une colonne ou une ligne du
  // tableau dont la barre est ouverte.
  // `ownerEl` (facultatif) : le champ texte à bulles (js/field-editor.js) dont `panel` est la barre ; sans lui, c'est une barre de l'éditeur du
  // document. Un clic dans l'un laisse ouvertes les barres de CET éditeur et referme celles des autres : le curseur d'un champ ne bouge pas quand on
  // clique dans le document, et inversement.
  const floatingContextPanels = [];
  function registerFloatingPanel(panel, ownerEl) { floatingContextPanels.push({ panel, ownerEl: ownerEl || null }); }
  function hideFloatingContextToolbars() { floatingContextPanels.forEach(entry => entry.panel.hide()); }
  // Un appui dans le menu qu'une barre flottante a ouvert fait partie de cette barre : choisir la couleur d'un trait ou cocher le quadrillage ne la referme pas, sinon son bouton
  // disparaît et le menu, resté ouvert, perd son ancre et saute dans un coin. Il est jugé à la phase de capture, avant l'action de la ligne : quand elle referme le menu (un
  // réglage de bordures, « Mettre à jour depuis le modèle », « Détacher »), le menu n'est plus ouvert pour la suite de l'évènement et l'appui passerait pour un appui hors de la
  // barre, qui disparaîtrait alors que le curseur est toujours dans le tableau.
  let pressInBarMenu = false;
  document.addEventListener('mousedown', (event) => {
    pressInBarMenu = !!(openDropdownPanel && openDropdownButton && openDropdownButton.closest('.v2-floating-toolbar') && openDropdownPanel.el.contains(event.target));
  }, true);
  document.addEventListener('mousedown', (event) => {
    const target = event.target;
    // La bulle d'une icône grisée (js/lock-bubble.js) s'ouvre sous une icône de la barre : la presser ne ferme pas la barre, dont l'icône resterait sans ancre.
    if (target.closest('.v2-floating-toolbar') || target.closest('.pp-page-zoom') || target.closest('.pp-doc-strips') || target.closest('.pp-lockbubble')) return;
    if (pressInBarMenu) return;
    const inDocument = !!target.closest('.tiptap');
    floatingContextPanels.forEach(({ panel, ownerEl }) => {
      if (!(ownerEl ? ownerEl.contains(target) : inDocument)) panel.hide();
    });
  });

  // Un seul menu déroulant à la fois (couleur/police/taille), fermé au clic ailleurs.
  let openDropdownPanel = null;
  let openDropdownButton = null;
  function getOpenDropdownPanel() { return openDropdownPanel; }
  function setOpenDropdownPanel(panel, button) {
    // `button` (facultatif) : le bouton qui a ouvert `panel` - il annonce son état ouvert (aria-expanded) jusqu'à ce que closeDropdownPanel referme le
    // menu, comme ceux de wireDropdownButton.
    openDropdownPanel = panel;
    openDropdownButton = button || null;
    if (openDropdownButton) openDropdownButton.setAttribute('aria-expanded', 'true');
  }
  document.addEventListener('mousedown', (event) => {
    if (!openDropdownPanel) return;
    if (event.target.closest('.v2-color-dropdown') || event.target.closest('.v2-color-split')
      || event.target.closest('.v2-format-panel') || event.target.closest('.v2-format-chip')
      || event.target.closest('.v2-stepper') || event.target.closest('.v2-fill-chip')) return;
    closeDropdownPanel();
  });
  function closeDropdownPanel() {
    // aria-expanded est posé sur le bouton déclencheur tant que son panneau est ouvert, comme dans TemplateTreeSelect (js/template-tree-select.js) :
    // c'est aussi le signal que lit la règle CSS qui masque l'info-bulle [data-tip] d'un bouton à menu ouvert (css/toolbar-v2.css). Le pendant pour le
    // survol d'un .v2-hover-group est la délégation mouseover/mouseout/focusin/focusout plus bas, câblée une fois au chargement de ce script.
    if (!openDropdownPanel) return;
    openDropdownPanel.hide();
    openDropdownPanel = null;
    if (openDropdownButton) { openDropdownButton.setAttribute('aria-expanded', 'false'); openDropdownButton = null; }
  }
  function wireDropdownButton(btn, panel, captureSelection) {
    // Ouvre ou ferme `panel` au clic sur `btn`, sur mousedown + preventDefault (pas click) comme les barres du tableau et de l'image, pour ne pas
    // perdre la sélection avant l'ouverture. `captureSelection` mémorise la sélection au moment du clic, que `withSavedSelection` rétablit quand une
    // couleur est vraiment choisie.
    if (!btn) return;
    btn.setAttribute('aria-haspopup', 'true');
    btn.setAttribute('aria-expanded', 'false');
    btn.addEventListener('mousedown', (event) => {
      event.preventDefault();
      // Un bouton grisé qui dit pourquoi (js/lock-reasons.js) reçoit la souris : son appui n'ouvre rien, son clic écrit la raison dans le coin d'état.
      if (btn.closest('[data-pp-lock-blocks]')) return;
      captureSelection();
      if (openDropdownPanel === panel) { closeDropdownPanel(); return; }
      closeDropdownPanel();
      panel.show(btn);
      openDropdownPanel = panel;
      openDropdownButton = btn;
      btn.setAttribute('aria-expanded', 'true');
    });
  }
  function groupOf(target) { return target.closest && target.closest('.v2-hover-group'); }
  // Classe d'un groupe dont le menu vient d'être refermé par un clic de souris sur son bouton (plus bas) : css/editor-v2.css le garde fermé, souris dessus.
  const CLOSED_BY_CLICK = 'v2-hover-closed';
  // Posée avec la précédente quand la souris n'était PAS sur le groupe à la fermeture (Échap, un choix au clavier) : la fermeture ne vaut que pour le clavier, la prochaine entrée de la souris rouvre le menu.
  const CLOSED_AWAY = 'v2-hover-closed-away';
  // Une vraie entrée ou sortie du groupe : ignore un simple passage entre deux de ses descendants (relatedTarget encore ou déjà dans le groupe).
  function realCrossing(event, group) { return !event.relatedTarget || !group.contains(event.relatedTarget); }
  // Un menu que la barre de GFS (ou le bord du cadre) a fait glisser de côté ne recouvre plus son bouton : positionFlyout lui pose `v2-hover-offset`. Il ne touche alors son bouton que par un
  // coin (le pont de survol, 3 px sous le bouton, n'y mène qu'au ras du coin) : la souris qui va de l'icône au menu, en biais, sort du groupe en chemin et le menu se ferme sous elle
  // (« Exporter » passé à la deuxième ligne d'un petit panneau, tout à gauche contre la barre). Un pont plus large volerait le survol des boutons voisins, et aucun ne suit tous les chemins :
  // la sortie du groupe de ce menu, par son BOUTON, le laisse ouvert `GRACE_MS` (classe `v2-hover-grace`, css/editor-v2.css), le temps d'atteindre le menu, où `:hover` reprend la main. Le menu quitté
  // par lui-même, un menu qui recouvre son bouton (les autres, et tous sans barre) et la sortie vers un autre menu ne gardent aucun délai.
  const OFFSET = 'v2-hover-offset';
  const GRACE = 'v2-hover-grace';
  const GRACE_MS = 400;
  const graceTimers = new Map();
  function endGrace(group, close) {
    if (!graceTimers.has(group)) return;
    clearTimeout(graceTimers.get(group));
    graceTimers.delete(group);
    group.classList.remove(GRACE);
    // Le délai écoulé sans que la souris soit revenue (ni le clavier) : le menu se ferme, et le bouton le dit. Revenue, `:hover` tient le menu ouvert et `mouseover` a déjà tout remis en place.
    if (close && !group.matches(':hover, :focus-within')) setGroupExpanded(group, false);
  }
  function endOtherGraces(group) { Array.from(graceTimers.keys()).forEach(other => { if (other !== group) endGrace(other, true); }); }
  // La souris sort du groupe d'un menu décalé, ouvert, ailleurs que par le menu lui-même (le bouton, ou le pont de survol qu'il porte) : le menu reste ouvert un instant. Rend vrai quand le délai
  // est pris (le menu garde son état « ouvert », aria-expanded compris).
  function startGrace(group, event) {
    const trigger = group.querySelector(':scope > button');
    const flyout = group.querySelector(':scope > .v2-hover-flyout');
    // `data-hover-grace` (index.html) : un menu large dont des lignes sont à côté de son bouton (« Type d'export » en deux volets : les familles sont à gauche du bouton, que le bord du cadre
    // empêche de recouvrir ; « + » en deux colonnes : « Importer » est à droite du bouton) garde le même délai, pour la même raison : on y va en biais.
    if (!trigger || (flyout && flyout.contains(event.target)) || !(group.classList.contains(OFFSET) || group.hasAttribute('data-hover-grace')) || trigger.getAttribute('aria-expanded') !== 'true') return false;
    if (group.classList.contains(CLOSED_BY_CLICK) || group.closest('[data-pp-lock-blocks]')) return false;
    endGrace(group, false);
    group.classList.add(GRACE);
    graceTimers.set(group, setTimeout(() => endGrace(group, true), GRACE_MS));
    return true;
  }
  function positionFlyout(group, opening) {
    // positionFlyout : même principe que positionPopup() de TemplateTreeSelect (js/template-tree-select.js). Un flyout `.v2-hover-flyout`
    // (position:absolute; top:100%; left:0, CSS) suppose une barre d'outils toujours à peu près à la même hauteur et largeur, ce qui est faux dans un
    // petit panneau Grist : le mode email (avec Cci déplié) ajoute deux lignes au-dessus de la barre (#v2-email-fields-row), qui finit alors à 311-387
    // px selon la taille, et aucune constante CSS ne suit toutes ces variantes. La position est donc calculée depuis celle du groupe à chaque ouverture
    // (délégation déjà en place pour tous les groupes, y compris ceux créés après coup, ex. #v2-hf-pagenum-group) ; entre deux ouvertures le flyout est
    // en display:none (cf. le commentaire CSS de .v2-hover-flyout), ce qui rend inutile une correction proactive (redimensionnement, bascule email) :
    // un flyout en display:none se mesure à zéro.
    // La correction horizontale (left) s'applique à tous les flyouts : un left ne change que leur position, jamais le clipping de leur contenu. Le
    // max-height et le scrollTop ne touchent que .v2-hover-flyout-scrollable (#v2-heading-flyout) et, chez GFS, un menu que sa barre posée en bas
    // empêcherait de tenir (.v2-hover-flyout-capped, qui défile alors aussi) : un max-height sur un flyout resté en
    // overflow:visible ne ferait que rétrécir sa boîte, son contenu continuerait de déborder par-dessus, hors de la boîte. scrollTop est remis à 0 à
    // chaque ouverture : sans cela, le défilement interne mémorisé à la fermeture rouvrirait le menu sur une portion qui cache « Normal » et « Titre
    // 1 » (comportement de Chromium, déjà rencontré avec TemplateTreeSelect). Il n'est remis à 0 qu'à l'ouverture, jamais pendant que le menu est
    // ouvert : dans un panneau de 400 px les boutons de numérotation sont sous le pli, la personne fait défiler le menu puis clique, et le focus que
    // son appui donne au bouton (focusin, plus bas) rappelle cette fonction, menu déjà ouvert ; remonté à ce moment-là, le menu éloignait le bouton
    // avant le relâchement et le clic était perdu.
    const flyout = group.querySelector(':scope > .v2-hover-flyout');
    if (!flyout) return;
    // À l'ouverture seulement (js/layers.js) : le menu passe au-dessus de l'existant, barre flottante de tableau ou autre menu. Le navigateur renvoie
    // un `mouseover` au groupe déjà ouvert dès que l'icône de son bouton est redessinée sous une souris au repos (l'alignement, à chaque frappe) : il
    // ne doit pas repasser devant la liste # ouverte après lui.
    if (opening) Layers.raise(flyout);
    const scrollable = flyout.classList.contains('v2-hover-flyout-scrollable');
    // Lu avant de vider max-height : la mise en page forcée plus bas ramène scrollTop à 0 dès que la boîte, sans max-height, n'a plus rien à défiler.
    const keptScroll = flyout.scrollTop;
    // Le recalage part de zéro à chaque appel (ouverture, focus d'une ligne, barre de GFS qui change menu ouvert) : ce que le passage d'avant a posé est
    // rendu avant de mesurer.
    flyout.style.left = '';
    group.style.removeProperty('--v2-flyout-gap');
    flyout.classList.remove('v2-hover-flyout-capped');
    if (!scrollable) flyout.style.maxHeight = '';
    const overflowRight = flyout.getBoundingClientRect().right - (window.innerWidth - 8);
    if (overflowRight > 0) flyout.style.left = (-overflowRight) + 'px';
    // La barre de GFS (js/gfs-bar.js, consigne GFS 025) passe par-dessus le cadre : le menu ne s'ouvre pas sous elle. Tout se lit de sa zone, aucun chiffre ici.
    // À sa droite ou à sa gauche, le menu glisse de côté sans quitter le dessous de son bouton (le pont de survol déborde de 8 px de chaque côté du groupe :
    // au-delà, le pointeur n'irait plus du bouton au menu sans perdre le survol) ; sous une barre en haut, il s'ouvre plus bas du même écart, que le pont
    // reprend aussi ; au-dessus d'une barre en bas, il défile dans la place qui reste, comme le menu « Titre ». Sans barre, ou hors de sa zone : rien de tout cela.
    const groupRect = group.getBoundingClientRect();
    let rect = flyout.getBoundingClientRect();
    let room = GfsBar.limits(rect);
    // Deux passes au plus : la mise en page arrondit au 64e de pixel, un reste de cet ordre se rattrape à la seconde.
    for (let pass = 0; pass < 2; pass += 1) {
      let slide = 0;
      if (rect.left < room.left) slide = Math.ceil(Math.min(room.left - rect.left, groupRect.right + 8 - rect.left));
      else if (rect.right > room.right) slide = -Math.ceil(Math.min(rect.right - room.right, rect.right - groupRect.left + 8));
      if (!slide) break;
      flyout.style.left = ((parseFloat(flyout.style.left) || 0) + slide) + 'px';
      rect = flyout.getBoundingClientRect();
      room = GfsBar.limits(rect);
    }
    // Le menu qui ne recouvre plus son bouton que sur un trait (moins de 16 px, ou de la largeur du bouton s'il est plus étroit) : voir `OFFSET`. Posé et retiré à chaque calcul : sans décalage, aucune trace.
    // Un menu sans boîte (`display: none`, pas encore survolé : l'ouverture n'est pas celle de la souris) n'est pas décalé, il n'a pas de place.
    group.classList.toggle(OFFSET, rect.width > 0 && Math.min(groupRect.right, rect.right) - Math.max(groupRect.left, rect.left) < Math.min(groupRect.width, 16));
    // Un menu large (`data-hover-grace`) dit où il est par rapport à son bouton : le second pont de survol de ce groupe (css/editor-v2.css) longe tout son bord du haut, sauf sous le bouton.
    if (group.hasAttribute('data-hover-grace')) {
      group.style.setProperty('--v2-flyout-left', Math.round(rect.left - groupRect.left) + 'px');
      group.style.setProperty('--v2-flyout-width', Math.round(rect.width) + 'px');
      group.style.setProperty('--v2-group-width', Math.round(groupRect.width) + 'px');
    }
    const gap = parseFloat(getComputedStyle(group).getPropertyValue('--v2-flyout-gap')) || 0;
    let dropped = 0;
    if (room.top > 0 && rect.top < room.top) {
      dropped = Math.ceil(room.top - rect.top);
      group.style.setProperty('--v2-flyout-gap', (gap + dropped) + 'px');
      rect = flyout.getBoundingClientRect();
    }
    // Le menu qui sortirait du cadre ou entrerait dans la zone d'une barre en bas défile : ce que la barre en haut fait passer à la ligne d'en dessous (le vide de la barre
    // d'outils) ouvre ses menus plus bas. Sans barre, les menus restent ce qu'ils étaient.
    const cappedByBar = !scrollable && GfsBar.edge() !== null && rect.bottom > Math.min(window.innerHeight, room.bottom - 4);
    if (!scrollable && !cappedByBar) return;
    if (cappedByBar) flyout.classList.add('v2-hover-flyout-capped');
    flyout.style.maxHeight = '';
    // -10 : max-height cible la boîte de contenu du flyout (bordure 1px + padding 4px de chaque côté,
    // css/editor-v2.css), pas border-box - même piège que positionPopup(). Le bas : 12 px avant celui du cadre, 4 px avant la zone de la barre ; `dropped`, l'écart
    // dont la barre en haut a descendu le menu, est pris sur sa hauteur.
    const available = Math.min(window.innerHeight - 12, room.bottom - 4 - gap) - groupRect.bottom - 10 - dropped;
    flyout.style.maxHeight = Math.max(60, available) + 'px';
    flyout.scrollTop = opening ? 0 : keptScroll;
  }
  function setGroupExpanded(group, expanded) {
    // Un bouton qui ouvre un `.v2-hover-flyout` au survol (css/editor-v2.css, `.v2-hover-group:hover .v2-hover-flyout`) afficherait aussi sa propre
    // info-bulle [data-tip] (css/toolbar-v2.css) : les deux apparaîtraient sous le bouton et se chevaucheraient. Mécanisme commun plutôt qu'un
    // correctif par bouton : aria-expanded="true"/"false" est posé sur le déclencheur du `.v2-hover-group` pendant que son flyout est visible, et la
    // même règle CSS ([data-tip][aria-expanded="true"]::after) masque alors l'info-bulle, comme pour wireDropdownButton, closeDropdownPanel et
    // TemplateTreeSelect.
    // Par délégation sur document (comme mousedown plus haut) plutôt qu'en balayant les .v2-hover-group au chargement : un groupe créé après ce script
    // (ex. #v2-hf-pagenum-group, injecté à la demande par ensureHfPill(), js/header-footer-preview.js) a le même défaut et doit être couvert sans
    // qu'aucun autre fichier rappelle une fonction de câblage ici.
    // mouseover/mouseout (pas mouseenter/mouseleave, qui ne remontent pas et ne se délèguent donc pas sur document), avec vérification de relatedTarget
    // : c'est l'émulation usuelle d'une vraie entrée ou sortie du groupe (un simple passage entre deux de ses descendants est ignoré). focusin/focusout
    // remontent nativement. Ce sont de vrais évènements DOM, jamais les pseudo-classes :hover/:focus-within qui pilotent déjà l'ouverture du flyout :
    // dispatchEvent() ne peut pas déclencher :hover dans le banc de test (openFlyout, dev-tests/helpers.js), et un mécanisme fondé sur :hover seul n'y
    // serait pas vérifiable.
    const trigger = group.querySelector(':scope > button');
    if (!trigger) return;
    // Un menu refermé par un clic de souris le reste, souris dessus : un mouseover venu d'ailleurs (l'icône du bouton redessinée sous une souris au repos)
    // ne le rouvre pas, et aria-expanded dit ce que la personne voit.
    // Un groupe grisé qui dit pourquoi (js/lock-reasons.js) reçoit la souris, mais son menu ne s'ouvre pas (css/toolbar-v2.css) : aria-expanded reste « false ».
    const open = expanded && !group.classList.contains(CLOSED_BY_CLICK) && !group.closest('[data-pp-lock-blocks]');
    if (open) { trigger.setAttribute('aria-haspopup', 'true'); positionFlyout(group, trigger.getAttribute('aria-expanded') !== 'true'); }
    trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  // La main qui va du bouton d'un menu large (`data-hover-grace`) à l'une de ses lignes, en biais, frôle le bouton voisin (« + » puis Enregistrer, « Type d'export » puis le bouton d'à côté) : si
  // ce voisin ouvrait son menu aussitôt, il fermerait celui qu'on est en train de rejoindre. Tant que le menu large est dans son délai de grâce, le voisin attend `PASS_MS` avant de s'ouvrir
  // (classe `v2-hover-held`, css/editor-v2.css : son menu reste fermé, souris dessus) : la souris repartie avant, il ne s'est rien passé ; encore là, il s'ouvre et le menu large se ferme, comme
  // sans attente. Hors de ce délai de grâce, aucun menu n'attend.
  const HELD = 'v2-hover-held';
  const PASS_MS = 160;
  const holdTimers = new Map();
  function wideGraceRunning(group) { return Array.from(graceTimers.keys()).some(other => other !== group && other.hasAttribute('data-hover-grace')); }
  function endHold(group) {
    if (!holdTimers.has(group)) return false;
    clearTimeout(holdTimers.get(group));
    holdTimers.delete(group);
    group.classList.remove(HELD);
    return true;
  }
  function enterGroup(group) {
    // La souris entre dans un menu : celui qui attendait encore son délai se ferme tout de suite (pas deux menus ouverts), et ce groupe-ci reprend la main (`:hover`).
    endOtherGraces(group);
    endGrace(group, false);
    if (group.classList.contains(CLOSED_AWAY)) group.classList.remove(CLOSED_BY_CLICK, CLOSED_AWAY);
    setGroupExpanded(group, true);
  }
  document.addEventListener('mouseover', (event) => {
    const group = groupOf(event.target);
    if (!group || !realCrossing(event, group)) return;
    if (!graceTimers.has(group) && wideGraceRunning(group)) {
      endHold(group);
      group.classList.add(HELD);
      holdTimers.set(group, setTimeout(() => { endHold(group); if (group.matches(':hover')) enterGroup(group); }, PASS_MS));
      return;
    }
    enterGroup(group);
  });
  document.addEventListener('mouseout', (event) => {
    const group = groupOf(event.target);
    if (!group || !realCrossing(event, group)) return;
    // Le voisin qu'on n'a fait que frôler : il n'a rien ouvert, il n'a rien à fermer.
    if (endHold(group)) return;
    if (startGrace(group, event)) return;
    setGroupExpanded(group, false);
  });
  document.addEventListener('focusin', (event) => {
    const group = groupOf(event.target);
    if (!group) return;
    group.classList.remove(CLOSED_BY_CLICK, CLOSED_AWAY); // le clavier retrouve toujours son menu
    setGroupExpanded(group, true);
  });
  document.addEventListener('focusout', (event) => {
    const group = groupOf(event.target);
    if (group && realCrossing(event, group)) setGroupExpanded(group, false);
  });
  // La barre de GFS qui change pendant qu'un menu est ouvert (au clavier, le focus le garde ouvert ; à la souris, la personne a quitté le cadre pour l'atteindre) :
  // il se recale sur la nouvelle zone, sans toucher au défilement de son contenu. Une fois tout de suite, une fois à l'image suivante : la barre d'outils peut encore
  // y déplacer le bouton du menu (js/toolbar-gap.js, retour à la ligne), et le menu suit son bouton.
  function repositionOpenFlyouts() {
    document.querySelectorAll('.v2-hover-group > button[aria-expanded="true"]').forEach(trigger => positionFlyout(trigger.parentElement, false));
  }
  GfsBar.onChange(() => { repositionOpenFlyouts(); requestAnimationFrame(repositionOpenFlyouts); });
  function menuTriggerOf(target) {
    // Un clic de souris sur le bouton d'un menu au survol ne lui donne pas le focus : le menu s'ouvre et se referme avec le survol, le focus est pour
    // le clavier. Sinon le bouton cliqué le garde, son menu avec lui (:focus-within, css/editor-v2.css), et le curseur quitte le texte en cours : rien
    // ne se tape plus tant qu'on n'a pas recliqué dans l'éditeur. Tab, Entrée et Espace ne changent pas.
    // Un champ de saisie qui avait le focus (nom du modèle en renommage, nom du PDF, objet de l'email...) le perd à ce clic et se valide à la perte du
    // focus : il le perd donc au clic, avant le gestionnaire du bouton (phase de capture), et non à l'appui. Le nom validé peut être plus large, la
    // barre se redessine et le bouton quitterait la souris avant le relâchement : le clic serait perdu. Seul l'éditeur garde son focus. Mécanisme
    // commun, par délégation, pour la même raison que ci-dessus : tout groupe à menu, y compris créé après ce script, en hérite.
    const group = groupOf(target);
    const trigger = group && group.querySelector(':scope > button');
    return trigger && trigger.contains(target) ? trigger : null;
  }
  // Le champ de saisie, autre que l'éditeur du document, qui a le focus : un <input>, un <textarea> ou un <select> de la page, ou un champ texte à
  // bulles (js/field-editor.js, un éditeur lui aussi, mais dont la saisie se valide à la perte du focus comme celle d'un <input>). Un clic sur un menu
  // ou sur une ligne de menu le lui retire (ici, js/main.js:wireSaveMenu et js/orientation-toggle.js:wireRow).
  function isFormFieldFocus(active) {
    if (!active || active === document.body) return false;
    if (active.closest('.pp-field-editor')) return true;
    return !active.closest('.ProseMirror') && active.matches('input, textarea, select');
  }
  document.addEventListener('mousedown', (event) => { if (menuTriggerOf(event.target)) event.preventDefault(); });
  // Un menu qui défile et dont aucune ligne ne se focalise (« + », « Type d'export ») porte `tabindex="-1"` (index.html) : le navigateur fait d'un cadre qui défile, et dont rien ne se focalise, un arrêt de Tab
  // à lui seul (Chromium et Firefox), dès que le cadre est trop petit pour le montrer en entier (le menu « + » à 700×400) ; Tab depuis « + » s'arrêtait sur le menu au lieu d'aller à Enregistrer, et le clavier de
  // tout le menu Enregistrer avec lui. Un `tabindex="-1"` se focalise pourtant à la souris : un appui sur le titre, un filet ou une ligne du menu lui donnerait le focus, qui garderait son menu ouvert souris
  // partie (`:focus-within`). Le focus qu'il prend ainsi est rendu aussitôt : il tombe sur le document, comme il le faisait quand le navigateur n'avait aucun élément à focaliser (un champ en cours de saisie
  // le perd et se valide, voir isFormFieldFocus). L'appui, lui, n'est pas retenu : une ligne de menu garde son geste (toolbar_every_menu_button_refuses_the_focus_on_a_mouse_press…). Tout menu qui porte
  // `tabindex="-1"` hérite de ce traitement.
  document.addEventListener('focusin', (event) => {
    const flyout = event.target;
    if (flyout instanceof HTMLElement && flyout.matches('.v2-hover-flyout[tabindex="-1"]')) flyout.blur();
  });
  document.addEventListener('click', (event) => {
    if (!menuTriggerOf(event.target)) return;
    const active = document.activeElement;
    if (isFormFieldFocus(active)) active.blur();
  }, true);
  // Un groupe marqué `data-close-on-click` (Enregistrer, « + », « Mode lecture », « Type d'export ») referme son menu au clic de la souris sur son bouton et le
  // garde fermé, souris encore dessus, jusqu'à ce qu'elle sorte du groupe : le clic est le geste, et le menu resté ouvert sous la souris recouvrait ce qu'on vise
  // juste après (« À » et la fin d'« Objet » d'un email, à 700×400, pour Enregistrer), où le clic suivant tombait sur une de ses lignes (« Historique des
  // versions… »). Une sortie puis un retour de la souris le rouvrent comme avant. Ni le clavier (Entrée et Espace : `detail` à 0, et le focus rend toujours son
  // menu au groupe, plus haut) ni le doigt (le survol y colle : le menu y reste atteignable) ne sont touchés. Marque par groupe, pas pour tous : les autres menus
  // (« Exporter », « Titre », l'alignement, les listes) gardent leur comportement.
  document.addEventListener('click', (event) => {
    if (!event.detail || event.pointerType === 'touch' || event.pointerType === 'pen') return;
    const trigger = menuTriggerOf(event.target);
    const group = trigger && groupOf(trigger);
    if (!group || !group.hasAttribute('data-close-on-click')) return;
    closeHoverMenu(group, true);
  });
  // Referme le menu d'un groupe au survol et le garde fermé, souris encore dessus, jusqu'à ce qu'elle sorte du groupe : le geste de la souris est fait (un clic sur le bouton d'un groupe marqué
  // `data-close-on-click`, ou le choix d'une ligne du menu « Objets », js/objects-menu.js), le menu resté ouvert recouvrirait ce qu'on vise ensuite. Le clavier lui rend toujours son menu (`focusin`).
  // Fermé au clavier (Échap sur le menu « Objets », une ligne choisie par Entrée) la souris étant ailleurs, il n'y a pas de sortie à attendre : sans cela le premier survol qui suivrait ne
  // l'ouvrirait pas (`mouseleave` ne vient qu'après être entré) ; c'est la prochaine entrée de la souris qui rouvre le menu (plus haut, `mouseover`).
  // `mouseIsOver` : la souris est sur le groupe (le clic ci-dessus vient d'elle) ; absent, il se lit sur le groupe (`:hover`), le choix d'une ligne de « Objets » pouvant venir du clavier.
  function closeHoverMenu(group, mouseIsOver) {
    if (group.classList.contains(CLOSED_BY_CLICK)) return;
    group.classList.add(CLOSED_BY_CLICK);
    if (mouseIsOver === undefined ? group.matches(':hover') : mouseIsOver) group.addEventListener('mouseleave', () => group.classList.remove(CLOSED_BY_CLICK), { once: true });
    else group.classList.add(CLOSED_AWAY);
    setGroupExpanded(group, false);
  }
  function setColorBar(id, color) {
    const el = document.getElementById(id);
    if (!el) return;
    el.style.background = color || 'transparent';
    el.classList.toggle('is-none', !color);
  }
  function setColorIcon(id, color) {
    const el = document.getElementById(id);
    if (el) el.style.color = color || '';
  }

  // Une sélection de cases (CellSelection de prosemirror-tables) se reconnaît à `forEachCell` et à sa case d'ancrage, sans importer la classe : même
  // convention que setCellsBackground de js/floating-toolbars.js. Ses deux cases d'angle suffisent à la refaire ; son `from` / `to` n'est que le
  // texte de la case de tête.
  function isCellSelection(selection) { return !!selection && typeof selection.forEachCell === 'function' && !!selection.$anchorCell; }
  const cellEnds = selection => ({ anchorCell: selection.$anchorCell.pos, headCell: selection.$headCell.pos });

  function createSelectionPreserver() {
    // Un menu ou panneau flottant vole le focus au clic : sans mémoriser la sélection avant de l'ouvrir, `editor.chain().focus()` retomberait sur la
    // position du curseur, pas sur la sélection visée. Une sélection de cases est mémorisée par ses deux cases d'angle : rétablie en simple texte, elle
    // ne mettrait en forme que la case de tête (police, taille, couleur, surlignage) et éteindrait la sélection de cases.
    let savedSelection = null;
    const captureSelection = () => {
      const { selection } = editor.state;
      savedSelection = { from: selection.from, to: selection.to, cells: isCellSelection(selection) ? cellEnds(selection) : null };
    };
    const withSavedSelection = (fn) => {
      const chain = editor.chain().focus();
      if (savedSelection) chain.command(({ commands }) => restoreSelection(commands, savedSelection));
      fn(chain);
      chain.run();
    };
    return { captureSelection, withSavedSelection };
  }
  function restoreSelection(commands, saved) {
    // Les cases ont pu disparaître depuis (document remplacé) : le texte de la case de tête reprend alors la place de la sélection de cases.
    if (saved.cells) { try { return commands.setCellSelection(saved.cells); } catch (e) { /* repli ci-dessous */ } }
    return commands.setTextSelection({ from: saved.from, to: saved.to });
  }

  function cellTextRange(node, pos) {
    // Plage de texte d'une case (de son premier à son dernier bloc de texte), `pos` étant la position avant la case ; null pour une case sans bloc de
    // texte.
    let from = null, to = null;
    node.descendants((child, offset) => {
      if (!child.isTextblock) return true;
      const start = pos + 1 + offset;
      if (from === null) from = start + 1;
      to = start + child.nodeSize - 1;
      return false;
    });
    return from === null ? null : { from, to };
  }

  function runOnSelectedCells(ordinary, perCell) {
    // Une commande de bloc (liste...) se calcule sur le bloc commun à `$from.blockRange($to)`, qui pour une sélection de cases est celui de la seule
    // case de tête : le gras, l'italique ou l'alignement, eux, parcourent les `ranges` de la sélection. Ici la commande est rejouée dans chaque case,
    // de la dernière à la première (envelopper le contenu d'une case décale tout ce qui la suit), en une seule transaction (un seul Annuler) : pour
    // chaque case, son texte devient la sélection puis `perCell(chain)` ajoute ses commandes à la chaîne, avant que la sélection de cases soit
    // rétablie. Chaque commande de la chaîne s'exécute tout de suite, sur l'état que la case précédente a laissé : une seconde commande ou une
    // condition qui dépend de la première (poser une liste, puis régler son style) est donc une commande de plus dans la chaîne
    // (`chain.command(({ state, commands }) => ...)`), pas la suite d'un même rappel, qui lirait encore l'état d'avant. Hors sélection de cases,
    // `ordinary()` fait ce qu'on faisait sans cases sélectionnées.
    const selection = editor.state.selection;
    if (!isCellSelection(selection)) return ordinary();
    const chain = editor.chain().focus();
    selectedCells(selection).reverse().forEach(({ node, pos }) => {
      const range = cellTextRange(node, pos);
      if (!range) return;
      chain.setTextSelection(range);
      perCell(chain);
    });
    return keepCellSelection(chain, cellEnds(selection)).run();
  }
  function selectedCells(selection) {
    // Les cases d'une sélection de cases, dans l'ordre du document : { node, pos }, `pos` étant la position avant la case.
    const cells = [];
    selection.forEachCell((node, pos) => cells.push({ node, pos }));
    return cells.sort((a, b) => a.pos - b.pos);
  }
  function keepCellSelection(chain, ends) {
    // Dernière commande d'une chaîne qui a déplacé le curseur de case en case : les deux cases d'angle, suivies à travers les changements, redeviennent
    // la sélection de cases.
    return chain.command(({ tr, commands }) => commands.setCellSelection({ anchorCell: tr.mapping.map(ends.anchorCell, -1), headCell: tr.mapping.map(ends.headCell, -1) }));
  }
  function isInsideNode($pos, typeName) {
    // Le curseur est-il dans un nœud de ce type ? (une liste, une citation...) - lu sur l'état d'une commande en chaîne, qui voit les cases déjà
    // traitées.
    for (let depth = $pos.depth; depth > 0; depth--) if ($pos.node(depth).type.name === typeName) return true;
    return false;
  }
  // Une transaction qui n'écrit que du TEXTE dans un seul bloc de texte (une lettre tapée, un effacement, un mot collé au milieu d'une ligne) : chaque pas remplace du texte par du texte à l'intérieur d'un même
  // paragraphe, titre ou case, sans qu'aucun nœud n'entre ni ne sorte, et rien d'autre n'a bougé (`appendedTransactions` : celles qu'un plugin a ajoutées derrière, qui ne doivent rien changer au document).
  // Ni la liste des blocs de premier niveau, ni les signets, ni les largeurs de colonnes, ni les repères de page ne peuvent alors changer : tout ce qui les relit à chaque frappe (parcours du document entier,
  // 0,5 à 2 ms par lettre dans un texte de 117 pages) peut s'en dispenser.
  function isTextOnlyEdit(transaction, appendedTransactions) {
    if (!transaction || !transaction.docChanged || !transaction.steps.length) return false;
    if (appendedTransactions && appendedTransactions.some(appended => appended.docChanged)) return false;
    return transaction.steps.every((step, index) => {
      if (step.jsonID !== 'replace') return false;
      const before = transaction.docs[index];
      const $from = before.resolve(step.from);
      const $to = before.resolve(step.to);
      if (!$from.parent.isTextblock || !$from.sameParent($to)) return false;
      const slice = step.slice;
      if (slice.openStart || slice.openEnd) return false;
      let textOnly = true;
      slice.content.forEach((node) => { if (!node.isText) textOnly = false; });
      if (!textOnly) return false;
      $from.parent.nodesBetween($from.parentOffset, $to.parentOffset, (node) => { if (!node.isText) textOnly = false; return false; });
      return textOnly;
    });
  }
  // Un morceau ajouté À LA FIN d'un texte (js/track-changes.js : appendTrackedDocument, la pose par morceaux d'un gros fichier - un import, l'ouverture d'un gros modèle) : la position, dans le texte d'après, où
  // il commence ; null pour toute autre suite de transactions. Le texte d'avant est celui que les greffons ont déjà rangé, rien n'y change : ce qu'un greffon relit à chaque transaction sur le texte ENTIER
  // (un parcours de tous les nœuds : 5 ms par morceau à 19 000 cadres, d'autant plus que le texte grandit) ne regarde plus que ce morceau. Les transactions qu'un greffon ajoute derrière (le paragraphe que
  // TipTap range sous le dernier bloc) sont comptées avec elle quand elles ne touchent que la fin ; un greffon qui ne voit que celles-là (ProseMirror ne lui donne que les nouvelles) en est averti de même,
  // par la transaction de départ qu'elles portent (`appendedTransaction`).
  const APPENDED_FROM_META = 'ppAppendedFrom';
  function appendedFrom(transactions) {
    let from = null;
    for (const tr of transactions) {
      const root = tr.getMeta('appendedTransaction') || tr;
      const at = root.getMeta(APPENDED_FROM_META);
      if (typeof at !== 'number' || (from !== null && at !== from)) return null;
      from = at;
      if (tr !== root && !tr.steps.every(step => typeof step.from === 'number' && step.from >= at)) return null;
    }
    return from;
  }
  function toggleList(name, command) {
    // Pose la liste `name` (bulletList, orderedList...) avec la commande `command` de TipTap, ou la retire : ce que font le bouton « Liste à puces » et
    // les touches Ctrl+Maj+8 et Ctrl+Maj+7 (js/shortcuts.js). Sur une sélection de cases, dans toutes les cases, l'état voulu étant l'inverse de celui
    // que montre la case de tête : enfoncé, un appui retire la liste de chaque case, sinon il la pose dans chacune. Hors sélection de cases, c'est la
    // bascule de TipTap.
    //
    // Une ligne qui a déjà une puce, un numéro ou une case prend le genre demandé pour elle seule, à son niveau (ListKind.convert, js/list-kind.js) : le bouton ne change plus la liste entière.
    const wanted = !editor.isActive(name);
    const kind = ListKind.KIND_OF_LIST[name];
    return runOnSelectedCells(
      () => editor.chain().focus().command(({ tr, commands }) => ListKind.convert(tr, kind) || commands[command]()).run(),
      chain => chain.command(({ tr, state, commands }) => {
        if (ListKind.convert(tr, kind)) return true;
        if (isInsideNode(state.selection.$from, name) !== wanted) commands[command]();
        return true;
      }));
  }

  // Règle le style d'une liste (`attrs` : `bulletStyle`, `numberStyle`, `taskListStyle`, `bulletChar`...), après l'avoir posée si le curseur n'y est pas (dans chaque case d'une sélection de cases) : les boutons de style du menu
  // Liste (js/main-toolbar.js) et la ligne « Autres formes de puces… » (js/bullet-format.js) passent par là, hors d'une liste comme dedans.
  // Une ligne qui a une autre puce, un autre numéro ou une autre case change de genre pour elle seule, à son niveau, et sa liste neuve prend le style demandé (ListKind.convert, js/list-kind.js) ; le style d'une liste
  // qui a déjà ce genre se règle comme avant, pour la liste entière. `after(chain)` ajoute, si on le donne, des commandes à la chaîne une fois la liste posée et son style réglé (la couleur et la taille de la puce) : tout
  // reste UNE transaction, un seul Annuler.
  function applyListStyle(name, command, attrs, after) {
    const kind = ListKind.KIND_OF_LIST[name];
    // Chaque commande de la chaîne lit l'état que la précédente a laissé : poser la liste, puis régler son style, sont deux commandes (pas la suite d'un même rappel, qui lirait encore l'état d'avant).
    let converted = false;
    const more = chain => (after ? after(chain) : chain);
    return runOnSelectedCells(
      () => more(editor.chain().focus()
        .command(({ tr, commands }) => {
          converted = ListKind.convert(tr, kind, attrs);
          if (!converted && !editor.isActive(name)) commands[command]();
          return true;
        })
        .command(({ commands }) => (converted ? true : commands.updateAttributes(name, attrs)))).run(),
      chain => more(chain
        .command(({ tr, state, commands }) => {
          converted = ListKind.convert(tr, kind, attrs);
          if (!converted && !isInsideNode(state.selection.$from, name)) commands[command]();
          return true;
        })
        .command(({ commands }) => (converted ? true : commands.updateAttributes(name, attrs)))));
  }

  // Le niveau d'un point de liste : Tab, Maj+Tab et les boutons de retrait le changent pour le point qui porte le curseur, une case à cocher (`taskItem`) comme une puce ou un numéro
  // (`listItem`) ; le plus proche quand une liste de cases est dans un point de puce. Null hors d'une liste.
  function listItemNameAt($pos) {
    for (let depth = $pos.depth; depth > 0; depth -= 1) {
      const name = $pos.node(depth).type.name;
      if (name === 'taskItem' || name === 'listItem') return name;
    }
    return null;
  }
  // Une case glissée sous la précédente ouvre une sous-liste de cases : elle prend le style des cases et le sens d'écriture de la liste qui la porte (sans cela, des cases « classiques » repartaient au style
  // par défaut au premier Tab). Une sous-liste qui existait déjà, et qui a donc d'autres cases, garde les siens.
  function inheritTaskListSettings(tr) {
    const { $from } = tr.selection;
    const lists = [];
    for (let depth = $from.depth; depth > 0 && lists.length < 2; depth -= 1) if ($from.node(depth).type.name === 'taskList') lists.push(depth);
    if (lists.length < 2 || $from.node(lists[0]).childCount !== 1) return;
    tr.setNodeMarkup($from.before(lists[0]), null, Object.assign({}, $from.node(lists[0]).attrs, $from.node(lists[1]).attrs));
  }
  function canShiftListItem(ed, direction) {
    // Le retrait ('in') ou le retrait inverse ('out') du point du curseur a-t-il quelque chose à faire ? (sinon le bouton reste grisé)
    const name = listItemNameAt(ed.state.selection.$from);
    if (!name) return false;
    if (direction === 'out') return ed.can().liftListItem(name);
    // Une ligne qui ouvre sa liste glisse sous la liste d'avant, même d'un autre genre (ListKind.sink) : le bouton n'est pas grisé pour autant.
    return ed.can().sinkListItem(name) || ListKind.sink(ed.state.tr);
  }
  function shiftListItem(ed, direction) {
    // Descend ('in') le point de liste du curseur d'un niveau, sous le point qui le précède, ou le remonte ('out'). Vrai quand le curseur est dans une liste, même quand rien ne bouge (le premier point n'a
    // aucun frère avant lui où s'emboîter) : la touche Tab est alors prise quand même, jamais de repli sur une tabulation écrite dans le texte ou sur la case suivante d'un tableau.
    const name = listItemNameAt(ed.state.selection.$from);
    if (!name) return false;
    // La ligne garde son genre en changeant de niveau (js/list-kind.js) : Tab sur la première ligne d'une liste la glisse sous la liste d'avant, Maj+Tab sort une ligne de la liste d'une autre sorte que celle de sa ligne mère.
    if (direction === 'out') ed.chain().focus().command(({ tr, commands }) => ListKind.lift(tr) || commands.liftListItem(name)).run();
    else ed.chain().focus().command(({ commands, tr }) => {
      if (ListKind.sink(tr)) return true;
      if (!commands.sinkListItem(name)) return false;
      if (name === 'taskItem') inheritTaskListSettings(tr);
      return true;
    }).run();
    return true;
  }

  // Citation et retrait sur une sélection de cases : `toggleBlockquote`, `sinkListItem` et `liftListItem` partent de `$from.blockRange($to)`, donc de
  // la seule case de tête, et les boutons du retrait se grisent (`can()` faux : le début d'une sélection de cases est avant la liste, pas dedans).
  // Ici chaque case est traitée pour elle-même.

  const hasQuote = cell => { let found = false; cell.forEach(child => { if (child.type.name === 'blockquote') found = true; }); return found; };
  function isQuotedCell(cell) {
    // Une case « en citation » : tout ce qu'elle contient est dans une citation (c'est ce que fait le bouton : il entoure le contenu entier de la
    // case). Le bouton la montre enfoncée pour la case de tête d'une sélection de cases.
    let quoted = cell.childCount > 0;
    cell.forEach(child => { if (child.type.name !== 'blockquote') quoted = false; });
    return quoted;
  }
  function isQuoteActive() {
    const selection = editor.state.selection;
    return isCellSelection(selection) ? isQuotedCell(selection.$headCell.nodeAfter) : editor.isActive('blockquote');
  }
  function unquoteCell(tr, pos) {
    // Sort de leur citation les blocs d'une case (d'un niveau), de la dernière citation à la première : les positions des précédentes restent valables.
    const quotes = [];
    tr.doc.nodeAt(pos).forEach((child, offset) => { if (child.type.name === 'blockquote') quotes.push({ child, at: pos + 1 + offset }); });
    quotes.reverse().forEach(({ child, at }) => {
      const range = tr.doc.resolve(at + 1).blockRange(tr.doc.resolve(at + 1 + child.content.size));
      if (range) tr.lift(range, tr.doc.resolve(at).depth);
    });
  }
  function quoteCell(tr, pos) {
    // Entoure le contenu entier d'une case d'une seule citation (le `blockRange` du contenu de la case).
    const quote = tr.doc.type.schema.nodes.blockquote;
    const cell = tr.doc.nodeAt(pos);
    const range = tr.doc.resolve(pos + 1).blockRange(tr.doc.resolve(pos + 1 + cell.content.size));
    if (range && quote.validContent(cell.content)) tr.wrap(range, [{ type: quote }]);
  }
  function quoteSelectedCells(wanted) {
    // Met chaque case de la sélection en citation (`wanted` vrai : celles qui ne le sont pas encore, une citation partielle est d'abord défaite pour
    // qu'il n'y en ait qu'une) ou l'en sort (faux), en une seule transaction (un seul Annuler) ; la sélection de cases suit d'elle-même (les cases ne
    // bougent pas, leur contenu seul change). Faux si ce n'est pas une sélection de cases.
    const selection = editor.state.selection;
    if (!isCellSelection(selection)) return false;
    const cells = selectedCells(selection).reverse();
    editor.chain().focus().command(({ tr }) => {
      cells.forEach(({ node, pos }) => {
        if (wanted ? isQuotedCell(node) : !hasQuote(node)) return;
        unquoteCell(tr, pos);
        if (wanted) quoteCell(tr, pos);
      });
      return true;
    }).run();
    return true;
  }

  function listRangesInCells(cells, direction) {
    // Les listes de plus haut niveau (à puces ou numérotées) des cases, une plage de texte chacune, dans l'ordre du document : ce que le retrait décale
    // d'un niveau, leurs sous-listes suivent leur élément. Le retrait va du deuxième élément au dernier (le premier n'a aucun frère avant lui où
    // s'emboîter, comme dans une case seule : une liste d'un seul élément n'a rien à décaler) ; le retrait inverse prend la liste entière, qui sort de
    // la liste (ses éléments deviennent des paragraphes, ses sous-listes d'un niveau de moins).
    const ranges = [];
    cells.forEach(({ node, pos }) => {
      node.descendants((child, offset) => {
        if (child.type.name !== 'bulletList' && child.type.name !== 'orderedList') return true;
        const items = [];
        child.forEach((item, itemOffset) => { if (item.type.name === 'listItem') items.push({ item, pos: pos + 1 + offset + 1 + itemOffset }); });
        const first = items[direction === 'in' ? 1 : 0], last = items[items.length - 1];
        const from = first && cellTextRange(first.item, first.pos), to = last && cellTextRange(last.item, last.pos);
        if (from && to) ranges.push({ from: from.from, to: to.to });
        return false;
      });
    });
    return ranges;
  }
  function canShiftListsInSelectedCells(direction) {
    // Le bouton de retrait (`direction` 'in') ou de retrait inverse ('out') a-t-il quelque chose à faire dans la sélection de cases ? (sinon il reste
    // grisé)
    const selection = editor.state.selection;
    return isCellSelection(selection) && listRangesInCells(selectedCells(selection), direction).length > 0;
  }
  function shiftListsInSelectedCells(direction) {
    // Décale chaque liste des cases sélectionnées : une commande par liste, de la dernière à la première (les positions des précédentes ne bougent
    // pas), la plage de la liste étant le texte sélectionné comme le ferait la souris dans une case seule. Faux si ce n'est pas une sélection de cases.
    const selection = editor.state.selection;
    if (!isCellSelection(selection)) return false;
    const command = direction === 'in' ? 'sinkListItem' : 'liftListItem';
    const chain = editor.chain().focus();
    listRangesInCells(selectedCells(selection), direction).reverse().forEach(range => chain.setTextSelection(range)[command]('listItem'));
    keepCellSelection(chain, cellEnds(selection)).run();
    return true;
  }

  // Amène la position `pos` du texte à la vue, dans le conteneur qui défile (le plus proche ancêtre de l'éditeur qui défile), à un tiers de sa hauteur. ProseMirror (`scrollIntoView` d'une transaction) ne
  // défile que par la sélection DOM : quand le focus est resté ailleurs (le volet « Modifications » et « Commentaires » garde la main, Suivant, Précédent), cette sélection n'est pas dans le texte et rien ne
  // bouge. Une position cachée par l'affichage « Sans marque », « Marques simples » ou « Original » (js/track-changes-pane.js) n'a aucune coordonnée : on amène alors le premier bloc visible qui l'entoure.
  // Rien à faire quand elle est déjà à la vue.
  function scrollToPosition(view, pos) {
    if (!view || !view.dom) return;
    // Un titre replié qui cache cette position se déplie d'abord (js/heading-fold.js) : on ne va pas à un texte qu'on ne voit pas.
    if (typeof HeadingFold !== 'undefined') HeadingFold.reveal(view, pos);
    let rect = view.coordsAtPos(pos);
    if (rect.top === 0 && rect.bottom === 0) {
      const { node } = view.domAtPos(pos);
      let block = node.nodeType === 1 ? node : node.parentElement;
      while (block && block !== view.dom && block.getClientRects().length === 0) block = block.parentElement;
      if (!block || block === view.dom) return;
      rect = block.getBoundingClientRect();
    }
    let box = view.dom.parentElement;
    while (box && box !== document.documentElement && !(box.scrollHeight > box.clientHeight && /(auto|scroll)/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
    if (!box || box === document.documentElement) return;
    const frame = box.getBoundingClientRect();
    if (rect.top >= frame.top && rect.bottom <= frame.bottom) return;
    box.scrollTop += rect.top - frame.top - Math.min(frame.height / 3, 120);
  }

  return {
    setEditor, getEditor, focusEditor, scrollToPosition, setFloatingUi, setNodeSelectionClass, getTextSelectionClass, setTextSelectionClass,
    patchNodeAndReselect, editorContentWidthPx, pageScale, atPageScale, layoutZoom, contentZoom, contentZoomIsOff, settleContentZoom, createStepSheets, nextInFlow, gapAbove, opensPageAt, fitReserve, reserveRule, placeReservesAtOnce, reserveRoundingName, createFloatingPanel,
    registerFloatingPanel, hideFloatingContextToolbars, isFormFieldFocus, closeHoverMenu,
    getOpenDropdownPanel, setOpenDropdownPanel, closeDropdownPanel, wireDropdownButton,
    setColorBar, setColorIcon, createSelectionPreserver, isCellSelection, runOnSelectedCells, isInsideNode, isTextOnlyEdit, appendedFrom, APPENDED_FROM_META,
    toggleList, applyListStyle, isQuoteActive, quoteSelectedCells, canShiftListsInSelectedCells, shiftListsInSelectedCells, canShiftListItem, shiftListItem,
  };
})();
