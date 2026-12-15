// Éditeur — TipTap/ProseMirror. Script classique (pas type="module") : TipTap et ProseMirror sont chargés par import() dynamique dans
// loadLibraries(), ce qui garde la portée globale partagée avec GristAPI, Templates et ReaderMode. Nœuds et extensions sont construits par des
// createXxx(...) : les classes TipTap n'existent pas avant cet import.
const Editor = (function () {
  const el = Dom.el;
  let editor = null;
  // Suivi des modifications : auteur et horodatage par id de suggestion en attente, hors du document ProseMirror ; ils voyagent dans la colonne Grist
  // SuiviModifications (même UpdateRecord que Contenu, planning/feature-track-changes.md) et repartent de zéro à chaque setHTML.
  let suiviMetadataCache = {};
  // Qui est devant l'écran : { email, name }, lu une fois par session ; null avant la lecture ou si Grist ne le donne pas. Une lecture ratée n'est
  // retentée qu'après une minute par la barre (chaque lecture écrit dans la table interne), à chaque modification neuve par l'enregistrement.
  let currentAuthor = null;
  let currentAuthorRead = null;
  let currentAuthorFailedAt = 0;
  const AUTHOR_RETRY_MS = 60000;
  const authorListeners = [];
  // API de TrackChanges.createExtensions() (js/track-changes.js), construite dans init() : isSuggestModeOn a besoin des fonctions de la librairie.
  let trackChangesApi = null;
  let tableTools = null; // { selectedRect, isInTable } de prosemirror-tables, posés par init()

  async function insertImageAtDefaultSize(src) {
    // Partagée par le bouton toolbar et le collage presse-papiers (src = URL ou data URI). Dans un en-tête ou un pied de page l'image se pose à la même taille que
    // dans le texte, quelle que soit celle de la zone : si elle la dépasse, la zone le dit (HeaderFooterPreview.refreshZoneOverflow) et propose de la réduire.
    editor.chain().focus().insertImage({ src, width: '320px' }).run();
  }

  // Popup d'édition d'une note de bas de page. Une seule est active à la fois : en ouvrir une valide celle qui était ouverte (commitFootnotePopup).
  // Il ne se ferme que par une action explicite (OK, Supprimer, Échap, ouverture d'une autre note), jamais au clic extérieur.
  let footnotePopup = null; // { box, textarea }, créé à la première ouverture
  let footnotePopupPos = null;
  function ensureFootnotePopup() {
    if (footnotePopup) return footnotePopup;
    const textarea = el('textarea');
    textarea.rows = 3;
    textarea.placeholder = I18n.t('footnotePopup.placeholder');
    textarea.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); commitFootnotePopup(); }
    });
    const delBtn = Dom.button('v2-footnote-popup-delete', I18n.t('footnotePopup.delete'));
    delBtn.addEventListener('mousedown', event => { event.preventDefault(); deleteFootnotePopupNode(); });
    const okBtn = Dom.button('v2-footnote-popup-ok', I18n.t('footnotePopup.ok'));
    okBtn.addEventListener('mousedown', event => { event.preventDefault(); commitFootnotePopup(); });
    const actions = el('div', 'v2-footnote-popup-actions');
    actions.append(delBtn, okBtn);
    const box = el('div');
    box.id = 'v2-footnote-popup';
    box.style.display = 'none';
    box.append(textarea, actions);
    document.body.appendChild(box);
    footnotePopup = { box, textarea };
    return footnotePopup;
  }
  function closeFootnotePopup() {
    // Ferme le popup et rend le nœud footnoteRef qu'il éditait, relu au moment du clic (footnotePopupPos) : le document a pu changer depuis
    // l'ouverture (texte tapé ailleurs). Rien si le popup était fermé ou si le nœud n'existe plus.
    const pos = footnotePopupPos;
    footnotePopupPos = null;
    if (footnotePopup) footnotePopup.box.style.display = 'none';
    const node = pos == null ? null : editor.state.doc.nodeAt(pos);
    return node && node.type.name === 'footnoteRef' ? { pos, node } : null;
  }
  function commitFootnotePopup() {
    if (!footnotePopup || footnotePopup.box.style.display === 'none') return;
    const note = closeFootnotePopup();
    if (note) editor.view.dispatch(editor.state.tr.setNodeMarkup(note.pos, undefined, Object.assign({}, note.node.attrs, { text: footnotePopup.textarea.value })));
  }
  function deleteFootnotePopupNode() {
    // Retire le nœud footnoteRef lui-même, pas seulement son texte.
    const note = closeFootnotePopup();
    if (note) editor.view.dispatch(editor.state.tr.delete(note.pos, note.pos + note.node.nodeSize));
  }
  function openFootnoteEditorAt(pos) {
    const { box, textarea } = ensureFootnotePopup();
    if (footnotePopupPos != null && footnotePopupPos !== pos) commitFootnotePopup();
    const node = editor.state.doc.nodeAt(pos);
    if (!node || node.type.name !== 'footnoteRef') {
      console.warn('[Editor] openFootnoteEditorAt(' + pos + ') : aucun nœud footnoteRef à cette position (trouvé : ' + (node && node.type && node.type.name) + ') - popup non ouverte.');
      return;
    }
    footnotePopupPos = pos;
    textarea.value = node.attrs.text || '';
    box.style.display = 'block';
    // Placé une fois affiché (sa taille réelle est mesurée), sous la note ou au-dessus s'il y a plus de place, et au-dessus de ce qui est déjà ouvert
    // (barre flottante du tableau ou de l'image) ; toute erreur de mesure retombe sur un positionnement générique plutôt que de bloquer l'ouverture.
    try {
      const dom = editor.view.nodeDOM(pos);
      const anchor = (dom && dom.getBoundingClientRect) ? dom : editor.view.dom;
      ViewportFit.placePopup(box, anchor.getBoundingClientRect(), { gap: 4 });
    } catch (e) {
      console.warn('[Editor] positionnement du popup de note échoué, repli générique :', e);
      box.style.position = 'fixed';
      box.style.left = '40%';
      box.style.top = '30%';
      Layers.raise(box);
    }
    // setTimeout(...,0), pas un appel synchrone : le mousedown déclencheur fait reprendre le focus sur .tiptap par ProseMirror juste après le retour
    // de cette fonction - un focus() synchrone ici serait écrasé.
    setTimeout(() => { textarea.focus(); }, 0);
  }

  async function pasteImageFile(file) {
    // Image collée depuis le presse-papiers, convertie en data URI (forme requise par pdf-export.js) avant insertion.
    let dataUri;
    try {
      dataUri = await ImageIo.toDataUri(file);
    } catch (e) {
      console.warn('[Editor] image collée illisible :', e);
      return;
    }
    await insertImageAtDefaultSize(dataUri);
  }

  function dispatchColumnWidthFix(currentEditor, tr, trigger) {
    // Applique une correction de largeurs de colonnes lancée depuis onUpdate : les fonctions ci-dessous mesurent le DOM, elles ne peuvent donc pas
    // passer par un appendTransaction. Rangée à part, la correction formerait son propre événement d'historique : Annuler ne défairait qu'elle,
    // qu'onUpdate rejouerait aussitôt (l'état rétabli redevient « à corriger »), et l'action d'origine (ajout d'une colonne, glissement d'une
    // bordure) ne pourrait plus jamais être annulée dans un tableau qui a des largeurs. `appendedTransaction` est le contrat que ProseMirror pose
    // lui-même sur les transactions d'un appendTransaction : prosemirror-history les range dans l'événement de la transaction racine, y compris
    // pendant un Annuler ou un Rétablir. Sans transaction d'origine (chargement d'un modèle, changement de marges), la correction ne vient pas d'un
    // geste de la personne : hors historique.
    if (trigger) tr.setMeta('appendedTransaction', trigger.getMeta('appendedTransaction') || trigger);
    else tr.setMeta('addToHistory', false);
    // Avec le suivi, ces largeurs ne sont pas une modification de la personne mais le widget qui remet le tableau d'aplomb : suivies, elles posaient
    // une marque « modification » sur chaque case, et sur la case d'une colonne ajoutée elles remplaçaient la marque « insertion » (la colonne ne
    // pouvait plus être refusée).
    TrackChanges.skipTracking(tr);
    currentEditor.view.dispatch(tr);
  }

  function fixColumnWidths(currentEditor, trigger, widthsFor) {
    // Pose sur les cases des tableaux du document les largeurs que choisit `widthsFor(table)` : pour un tableau, la fonction (case, position) ->
    // `colwidth` voulu (undefined : case laissée telle quelle), ou null pour ne pas toucher au tableau. Les tableaux imbriqués dans une case ne sont
    // pas parcourus. `widthsFor(table, pos, page)` reçoit aussi la position du tableau, pour le mesurer dans le DOM, et la fenêtre de mesure
    // (EditorCore.pageScale) : ce qui s'écrit dans le document se mesure sur la page à l'échelle 1, jamais à celle que le panneau impose à l'écran.
    // Elle se referme avant la transaction.
    const { state } = currentEditor;
    const page = EditorCore.pageScale(currentEditor);
    let tr = null;
    try {
      state.doc.descendants((table, pos) => {
        if (table.type.name !== 'table') return true;
        const widthOf = table.firstChild && widthsFor(table, pos, page);
        if (widthOf) {
          table.forEach((row, rowOffset) => row.forEach((cell, cellOffset) => {
            const cellPos = pos + 2 + rowOffset + cellOffset;
            const colwidth = widthOf(cell, cellPos);
            if (!colwidth) return;
            tr = tr || state.tr;
            tr.setNodeMarkup(cellPos, undefined, Object.assign({}, cell.attrs, { colwidth }));
          }));
        }
        return false;
      });
    } finally {
      page.close();
    }
    if (tr) dispatchColumnWidthFix(currentEditor, tr, trigger);
  }

  const DEFAULT_COL_PX = 25;
  // Ce qu'une largeur de colonne lue à l'échelle de l'écran peut s'écarter de la vraie (entiers arrondis deux fois, à la feuille réduite jusqu'à moitié).
  const ZONE_QUICK_MARGIN_PX = 2;
  // Un tableau qui dépasse sa page de moins d'un pixel n'en sort pas : la bêta écrit « toute la page » en pixels entiers (658 px pour une page de 657,65 px, 18 mm de marges), et la
  // largeur exacte de la page (EditorCore.pageContentWidthPx) rognait ces modèles d'un pixel par colonne à chaque ouverture.
  const OVERFLOW_TOLERANCE_PX = 1;

  function backfillAutoColumnWidths(currentEditor, trigger) {
    // Tant qu'une colonne reste "auto" (sans `colwidth`), le tableau garde `width:100%` et une poignée de bord droit ne peut jamais l'agrandir ; on
    // gèle donc la largeur rendue de chaque colonne "auto" dès le premier redimensionnement, pour libérer le `width` exact du tableau.
    fixColumnWidths(currentEditor, trigger, (table, pos, page) => {
      let hasExplicit = false; let hasAuto = false;
      table.firstChild.forEach(cell => { if (cell.attrs.colwidth) hasExplicit = true; else hasAuto = true; });
      if (!hasExplicit || !hasAuto) return null;
      return (cell, cellPos) => {
        if (cell.attrs.colwidth) return undefined;
        const dom = currentEditor.view.nodeDOM(cellPos);
        if (!dom || !dom.getBoundingClientRect) return undefined;
        // Une mesure est en pixels écran, un `colwidth` en pixels de mise en page : la feuille réduite (~0,85 dans un panneau de 700 px, EditorCore.layoutZoom)
        // sépare les deux. Gelée sur la mesure brute, une colonne perdait 15 % de sa largeur et le tableau rétrécissait d'autant dès la première largeur posée.
        // Prise sur la page à l'échelle 1 (`page`) : à une autre, le moteur arrondit la mesure à sa façon et le même modèle se figeait à 1 ou 2 px près selon le
        // panneau ; sans Aperçu A4, la page garde sa largeur d'une page A4 au lieu de prendre celle du panneau (les colonnes se figeaient à 236 px dans un panneau de 700 px,
        // 586 px dans un de 1400, et le modèle les enregistrait).
        // Éditeur masqué (Lecture, macro-modèle) : la largeur mesurée vaut 0 et geler la colonne dessus la ramènerait au plancher de 25 px
        // ci-dessous. Rejoué quand l'éditeur redevient visible (refreshLayout).
        const renderedWidth = page.measure(() => dom.getBoundingClientRect().width / EditorCore.layoutZoom(dom));
        if (!(renderedWidth > 0)) return undefined;
        const span = cell.attrs.colspan || 1;
        return Array(span).fill(Math.max(DEFAULT_COL_PX, Math.round(renderedWidth / span)));
      };
    });
  }

  function clampOverflowingTables(currentEditor, trigger) {
    // Un <col> à largeur explicite n'a pas de plafond naturel (contrairement à min-width) : rétrécit après coup les colonnes redimensionnées quand le
    // tableau dépasse la page en Aperçu A4 (léger rebond au relâcher, tolérable). Un tableau d'une colonne de zone à deux colonnes se règle sur le texte de
    // sa colonne, plus étroit que la page : il ne passe plus sur le texte de l'autre colonne.
    const editorContainer = document.getElementById('editor-container');
    if (!editorContainer || !editorContainer.classList.contains('a4-preview')) return;
    const containerWidth = EditorCore.editorContentWidthPx(currentEditor);
    // 0 : éditeur masqué (Lecture, macro-modèle), rien à mesurer - les largeurs restent celles du modèle. Rejoué quand l'éditeur redevient visible
    // (refreshLayout). Calculé sur une largeur négative, le facteur ci-dessous ramenait toutes les colonnes à 25 px.
    if (!containerWidth) return;
    fixColumnWidths(currentEditor, trigger, (table, pos, page) => {
      // Calculé sur la première ligne, mais appliqué à toutes : sinon prosemirror-tables (largeur cohérente par colonne exigée) annule la correction
      // pour la réaligner sur les lignes non corrigées.
      const rowWidth = widthOf => {
        let sum = 0;
        table.firstChild.forEach(cell => {
          const colwidth = cell.attrs.colwidth;
          sum += colwidth ? colwidth.reduce((acc, w) => acc + widthOf(w), 0) : DEFAULT_COL_PX * (cell.attrs.colspan || 1);
        });
        return sum;
      };
      const total = rowWidth(w => w || DEFAULT_COL_PX);
      const tableDom = currentEditor.view.nodeDOM(pos);
      // Une page plus étroite que la feuille (js/page-section-view.js) laisse un écart de chaque côté de ses blocs : la largeur utile d'un tableau est celle de SA page.
      const pageWidth = Math.max(0, containerWidth - 2 * PageSectionView.gapAt(tableDom));
      // Un tableau qui dépasse la marge à dessein (le cadre d'un paragraphe de Word, ses traits hors de la marge : retrait négatif, js/word-layout.js `tableIndent`) a de chaque côté ce dépassement en plus.
      const outset = table.attrs.tableIndent < 0 ? -table.attrs.tableIndent : 0;
      let limit = pageWidth + 2 * outset;
      // Un tableau de colonne de zone se règle sur sa colonne, dont la largeur se mesure sur la page à l'échelle 1 (`page`). La lecture rapide, à l'échelle de l'écran, dit à
      // un pixel ou deux près si le tableau en est loin : c'est presque toujours le cas, et la mise en page n'est refaite que pour un tableau qui frôle sa colonne ou la dépasse.
      const quickColumnWidth = ExportCommon.zoneColumnWidthPx(tableDom);
      if (quickColumnWidth > 0) {
        if (total <= Math.min(pageWidth, quickColumnWidth - ZONE_QUICK_MARGIN_PX)) return null;
        const columnWidth = page.measure(() => ExportCommon.zoneColumnWidthPx(tableDom));
        if (columnWidth > 0) limit = Math.min(pageWidth, columnWidth);
      }
      if (total <= limit + OVERFLOW_TOLERANCE_PX) return null;
      const scale = limit / total;
      // Une colonne "auto" par défaut reste telle quelle.
      const columnAt = round => w => (w ? Math.max(DEFAULT_COL_PX, round(w * scale)) : w);
      // Arrondies au plus près, les colonnes peuvent dépasser ensemble la limite d'un demi-pixel chacune (3 × 161,57 donnent 3 × 162 pour une page de 484,7) : le tableau
      // sortait de sa page, ou non selon la décimale que la mesure du panneau laissait à la limite. Elles s'arrondissent alors vers le bas.
      let scaled = columnAt(Math.round);
      if (rowWidth(w => scaled(w) || DEFAULT_COL_PX) > limit) scaled = columnAt(Math.floor);
      // Déjà au plus étroit (chaque colonne à son plancher de 25 px) : rien à ramener, et rien à écrire - la correction, rejouée par onUpdate à chaque
      // écriture, ne finirait jamais.
      if (rowWidth(w => scaled(w) || DEFAULT_COL_PX) >= total) return null;
      return cell => cell.attrs.colwidth && cell.attrs.colwidth.map(scaled);
    });
  }

  // Les classes de TipTap et de ProseMirror, chargées une seule fois : l'éditeur du document (init) et les champs texte à bulles (js/field-editor.js)
  // les prennent au même endroit.
  let librariesLoading = null;
  let librariesLoaded = null;
  function loadLibraries() {
    if (!librariesLoading) librariesLoading = importLibraries().then(libs => { librariesLoaded = libs; return libs; });
    return librariesLoading;
  }
  // Les mêmes classes, tout de suite, ou null tant qu'elles ne sont pas chargées : la fenêtre de condition (js/variable-condition.js) monte son champ « Sinon afficher » à
  // l'ouverture, sans attendre - le document dont elle règle un nœud a déjà chargé l'éditeur.
  const loadedLibraries = () => librariesLoaded;
  async function importLibraries() {
    // TipTap et ProseMirror se chargent par import() : leurs classes n'existent pas avant. Aucune dépendance d'ordre entre ces modules (chacun
    // n'alimente que sa propre variable) : ils partent en parallèle plutôt qu'en `await` séquentiels, car un import() est une requête réseau (un fichier de
    // vendor/editeur/, la copie rangée avec l'app) et la cascade ajoutait jusqu'à 1 à 2 s au démarrage sur une connexion lente ou à cache froid.
    const [
      { Editor: TiptapEditor, Extension, Node, Mark, mergeAttributes, InputRule, getHTMLFromFragment, commands: coreCommands },
      { StarterKit },
      { TextAlign },
      { TextStyle },
      { FontFamily },
      { Suggestion },
      { Document },
      { Table, TableView },
      { TableRow },
      { TableCell },
      { TableHeader },
      { TaskList },
      { TaskItem },
      { Placeholder },
      { computePosition, offset, flip, shift, autoUpdate },
      { NodeSelection, TextSelection, EditorState, Plugin, PluginKey },
      { Decoration, DecorationSet },
      { TableMap, CellSelection, selectedRect, isInTable, addRow, addColumn, __pastedCells: pastedCells },
      { DOMParser: PMDOMParser, DOMSerializer: PMDOMSerializer },
      { Step, StepResult, StepMap },
      { undoDepth },
    ] = await Promise.all([
      import('@tiptap/core'),
      import('@tiptap/starter-kit'),
      import('@tiptap/extension-text-align'),
      import('@tiptap/extension-text-style'),
      import('@tiptap/extension-font-family'),
      import('@tiptap/suggestion'),
      import('@tiptap/extension-document'),
      import('@tiptap/extension-table'),
      import('@tiptap/extension-table-row'),
      import('@tiptap/extension-table-cell'),
      import('@tiptap/extension-table-header'),
      import('@tiptap/extension-task-list'),
      import('@tiptap/extension-task-item'),
      import('@tiptap/extension-placeholder'),
      import('@floating-ui/dom'),
      import('prosemirror-state'),
      import('prosemirror-view'),
      import('prosemirror-tables'),
      import('prosemirror-model'),
      import('prosemirror-transform'),
      import('prosemirror-history'),
    ]);
    return {
      TiptapEditor, Extension, Node, Mark, mergeAttributes, InputRule, getHTMLFromFragment, coreCommands, StarterKit, TextAlign, TextStyle, FontFamily, Suggestion, Document,
      Table, TableView, TableRow, TableCell, TableHeader, TaskList, TaskItem, Placeholder, computePosition, offset, flip, shift, autoUpdate,
      NodeSelection, TextSelection, EditorState, Plugin, PluginKey, Decoration, DecorationSet, TableMap, CellSelection, selectedRect, isInTable,
      addRow, addColumn, pastedCells, PMDOMParser, PMDOMSerializer, Step, StepResult, StepMap, undoDepth,
    };
  }

  function configureModules({
    computePosition, offset, flip, shift, autoUpdate, NodeSelection, TextSelection, EditorState, Plugin, PluginKey, Decoration, DecorationSet,
    TableMap, CellSelection, selectedRect, isInTable, addRow, addColumn, pastedCells, PMDOMParser, PMDOMSerializer,
  }) {
    // Remet aux modules du widget les classes de TipTap et de ProseMirror dont ils ont besoin : bulles flottantes, sélections, tableaux, grille.
    EditorCore.setFloatingUi({ computePosition, offset, flip, shift, autoUpdate });
    GridEditor.configure({ Plugin, PluginKey, TextSelection, EditorState, Decoration, DecorationSet, TableMap, CellSelection, addRow, addColumn, pastedCells });
    LinkedTable.configure({ Plugin, PluginKey, TextSelection, Decoration, DecorationSet, PMDOMParser, PMDOMSerializer });
    SlideLinks.configure({ PMDOMParser, EditorState });
    FreeFrame.configure({ NodeSelection, TextSelection });
    tableTools = { selectedRect, isInTable };
    TableMerge.configure({ TableMap, selectedRect, isInTable });
    EditorCore.setNodeSelectionClass(NodeSelection);
    EditorCore.setTextSelectionClass(TextSelection);
  }

  // `doc` et tout conteneur de bloc dont un enfant direct peut être supprimé ou inséré en bloc autorisent les trois marques de suivi par
  // `.extend({marks: '...'})`, sans quoi ProseMirror lève « Invalid content for node X » à la première suppression de bloc entier sous suivi
  // (js/track-changes.js).
  function tracked(extension) { return TrackChanges.extendForTracking(extension); }

  // Une lettre tapée ou effacée dans du texte HORS d'un tableau ne change la largeur d'aucune colonne : les deux corrections ci-dessous parcourent le document entier (et la seconde force une mise en page) à
  // chaque lettre, pour ne rien trouver (2 ms par lettre dans un texte de 117 pages).
  function typedOutsideTables(transaction, appendedTransactions) {
    if (!EditorCore.isTextOnlyEdit(transaction, appendedTransactions)) return false;
    return !transaction.steps.some((step, index) => EditorCore.isInsideNode(transaction.docs[index].resolve(step.from), 'table'));
  }

  function onEditorUpdate({ editor: updatedEditor, transaction, appendedTransactions }) {
    HeaderFooterPreview.scheduleZoneCheck();
    // Ce qu'une autre personne vient d'écrire (écriture en direct, js/live-entry.js) a déjà eu ses largeurs de colonnes corrigées chez elle, et la correction est revenue dans le texte partagé : la
    // refaire ici, d'après une autre fenêtre, ferait écrire les mêmes cases par tout le monde.
    if (!LiveEntry.isRemote(transaction) && !typedOutsideTables(transaction, appendedTransactions)) {
      backfillAutoColumnWidths(updatedEditor, transaction);
      clampOverflowingTables(updatedEditor, transaction);
    }
    // Un texte dont seuls des cadres libres (de hauteur nulle) ont changé garde la pagination qu'il avait : rien à recalculer (HeaderFooterPreview.paginationHolds).
    if (!HeaderFooterPreview.paginationHolds()) HeaderFooterPreview.schedulePaginationAfterEdit();
    refreshVariableBadgeValidity();
  }

  // Ce que Windows ajoute autour du HTML d'un presse-papiers (Chrome, Edge et Firefox le rendent tel quel à `getData('text/html')`) : `<html><body>` puis `<!--StartFragment-->`, ce qui a été copié,
  // `<!--EndFragment-->` et `</body></html>`, avec un retour à la ligne (\r\n) entre ces balises. Ce qui est copié par l'éditeur porte `data-pm-slice` : ProseMirror le lit alors en gardant les blancs,
  // et un retour à la ligne laissé derrière une bulle de variable copiée seule (une sélection de nœud : aucun paragraphe autour) devient un saut de ligne forcé, un par retour - deux en tout, collés sous
  // la bulle dans la case ou le paragraphe visé. Les blancs d'avant le repère de début et ceux d'après le repère de fin sont du remplissage, jamais du contenu : ils sont retirés, et ce qui est entre
  // les repères reste tel quel (le HTML d'Excel garde ses styles, ils sont plus haut, dans `<head>`). Un HTML sans les deux repères n'est pas touché.
  const FRAGMENT_START = '<!--StartFragment-->';
  const FRAGMENT_END = '<!--EndFragment-->';
  function withoutFragmentPadding(html) {
    if (typeof html !== 'string') return html;
    const start = html.indexOf(FRAGMENT_START);
    const end = start < 0 ? -1 : html.indexOf(FRAGMENT_END, start + FRAGMENT_START.length);
    if (end < 0) return html;
    const stop = end + FRAGMENT_END.length;
    return html.slice(0, start).replace(/\s+$/, '') + html.slice(start, stop) + html.slice(stop).replace(/>\s+</g, '><').trim();
  }

  // Les images d'une page web collée. Copier une partie d'une page (texte et photos) ne met dans le presse-papiers que du HTML : chaque photo y est une `<img src="https://…">` (Chromium rend
  // l'adresse absolue et recopie sur la balise le style qui fixe sa largeur), aucune image « fichier » n'accompagne - seul « Copier l'image » du clic droit en joint une, que `handlePaste` prend
  // déjà. L'éditeur ne lit que ses propres images (`img.editor-image`, js/editor-nodes.js) : ProseMirror écarte chaque `<img>` collée en silence.
  // Depuis le 24/11 (« plus aucun appel vers un autre site » : la politique de contenu de la page n'en admettra plus), l'adresse d'un site n'est PLUS reprise : le texte arrive sans la photo, et le coin d'état le dit
  // avec le geste qui marche (`pp:webImagesNotPasted`, js/main.js : « Copier l'image » du clic droit, puis coller). Ne sont reprises que les images qui portent leurs octets (`data:image/…` : ce que Word, LibreOffice
  // ou un logiciel de courrier écrivent dans leur HTML), à la façon de l'import Markdown (js/markdown-import.js) ; jamais `javascript:`, `file:`, `blob:` ni un chemin relatif (une image lue depuis un fichier de
  // l'ordinateur ne s'ouvrirait pas : elle reste écartée, comme avant). Rien d'autre de la balise n'est repris que l'adresse, le texte alternatif et la largeur - ni gestionnaire (`onerror`), ni `srcset`, ni style, ni
  // classe : l'image est écrite à neuf, et la balise est construite par le navigateur, un texte qui porte des guillemets et des chevrons reste du texte. La largeur est celle que le PDF et le Word lisent, en px
  // (l'attribut `width`, ou le style qui prime sur lui) ; en pourcentage, en em, absente, ou donnée par la seule hauteur, l'image prend la largeur de l'éditeur (320 px), comme une image insérée. Une image dont les
  // deux mesures déclarées ne dépassent pas 2 px est le pixel espion d'une infolettre : elle n'est pas collée, et pas comptée. Ce qui n'est pas gardé garde ses octets (la balise reste telle quelle, ProseMirror
  // l'écarte) ; une image de l'éditeur (`editor-image`) n'est pas touchée (le copier-coller d'un passage du document lui-même).
  const PASTED_IMG_TAG = /<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
  const PASTED_PX = /^(\d+(?:\.\d+)?)(?:px)?$/i;
  const TRACKING_PIXEL_PX = 2;
  const declaredPx = value => { const found = PASTED_PX.exec(String(value || '').trim()); return found ? parseFloat(found[1]) : null; };
  // `left` (facultatif) compte les images d'une adresse web que ce collage n'a pas reprises : { count }.
  function pastedImageAsEditorImage(img, left) {
    if (!img || img.classList.contains('editor-image')) return null;
    const src = (img.getAttribute('src') || '').trim();
    const isData = /^data:image\//i.test(src);
    const isWeb = /^(?:https?:)?\/\//i.test(src);
    if (!isData && !isWeb) return null;
    // Le style prime sur l'attribut, comme à l'écran.
    const width = declaredPx(img.style.width) ?? declaredPx(img.getAttribute('width'));
    const height = declaredPx(img.style.height) ?? declaredPx(img.getAttribute('height'));
    if (width !== null && height !== null && width <= TRACKING_PIXEL_PX && height <= TRACKING_PIXEL_PX) return null;
    if (!isData) { if (left) left.count += 1; return null; }
    const made = Dom.inertTemplate('<img>').content.firstElementChild;
    made.setAttribute('class', 'editor-image');
    made.setAttribute('src', src);
    made.setAttribute('alt', (img.getAttribute('alt') || '').replace(/\s+/g, ' ').trim());
    if (width > 0) made.setAttribute('style', 'width: ' + Math.round(width * 100) / 100 + 'px');
    return made.outerHTML;
  }
  function webImagesAsEditorImages(html) {
    if (typeof html !== 'string' || !/<img\b/i.test(html)) return html;
    const left = { count: 0 };
    const out = html.replace(PASTED_IMG_TAG, tag => pastedImageAsEditorImage(Dom.inertTemplate(tag).content.firstElementChild, left) || tag);
    if (left.count && typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('pp:webImagesNotPasted', { detail: { count: left.count } }));
    return out;
  }

  // Un texte brut collé dans un document (Notepad++, le Bloc-notes, un terminal, un fichier .md ouvert dans un éditeur de texte : le presse-papiers ne porte alors que `text/plain`) : une ligne,
  // un paragraphe, les lignes vides comprises. ProseMirror coupe ce texte avec `split(/(?:\r\n?|\n)+/)` : les retours qui se suivent n'en comptent qu'un, et la ligne vide qui séparait deux
  // paragraphes disparaissait au collage (relevé du 23/11 : « je vois mes sauts de ligne dans Notepad++, je colle, je ne les ai plus »). Même règle que l'e-mail (js/email-plain-text.js,
  // `textToSlice`), qui garde déjà les lignes vides ; les marques du curseur sont reprises comme ProseMirror le fait. Le Markdown n'est pas lu : un « # » reste un « # » (c'est l'import
  // d'un fichier .md qui le lit, js/markdown-import.js). Ni la grille (ses cases rognent déjà ce qu'elles reçoivent : `GridEditor.trimPastedSlice`) ni l'e-mail (son propre lecteur, qui écarte les
  // marques qu'il refuse) ne passent par ici : `null` rend la main à ProseMirror, donc à eux. Un bloc de code ne passe pas non plus ici (ProseMirror y colle le texte tel quel, sans appeler le lecteur).
  function plainTextToSlice(text, $context, plain, view) {
    if (GridEditor.isActive() || EmailPlainText.isActive()) return null;
    const { schema, doc } = view.state;
    const marks = $context.marks();
    const paragraphs = text.replace(/\r\n?/g, '\n').split('\n').map(line => schema.nodes.paragraph.create(null, line ? schema.text(line, marks) : null));
    return new (doc.slice(0, 0).constructor)(doc.content.constructor.fromArray(paragraphs), 0, 0);
  }

  // Le texte brut d'une copie : une ligne par bloc de texte (un paragraphe, un titre, une ligne de puce), jamais séparés par une ligne vide. Celui de ProseMirror et de TipTap met « \n\n » entre les
  // blocs (et un de plus à chaque bloc qui en contient d'autres : une puce en écrivait six) : un texte collé de Notepad++ (une ligne, un paragraphe : plainTextToSlice) puis recopié dans un éditeur de
  // texte doublait ses lignes (relevé du 23/11 : « deux sauts de ligne à chaque fois »). Ici un paragraphe est une ligne, un paragraphe vide est une ligne vide : ce qui est collé revient à l'identique,
  // comme depuis Word ou Google Docs. Un nœud sans texte propre (le retour à la ligne forcé, une tabulation, un renvoi, un smiley) donne celui que son extension déclare (`renderText`, devenu
  // `spec.toText`), comme le texte par défaut de TipTap ; les autres (une bulle de variable, une image) n'en ont aucun, comme avant. Une sélection de cases reste un tableau tabulé (TableSelect).
  const copiedLeafText = node => (node.type.spec.toText ? node.type.spec.toText({ node }) : '');
  function copiedPlainText(slice) {
    return TableSelect.clipboardText(slice) || slice.content.textBetween(0, slice.content.size, '\n', copiedLeafText);
  }

  // Le HTML d'une copie (ce que lisent ONLYOFFICE, Word, Google Docs ou un client de messagerie quand on colle « en reproduisant la mise en forme ») : un paragraphe vide s'écrit `<p></p>` dans le
  // document, et un `<p></p>` n'a aucune hauteur dans ces logiciels, qui l'écartent : toutes les lignes vides disparaissaient au collage, alors que « conserver uniquement le texte » les gardait (relevé
  // du 23/11, ONLYOFFICE). Un bloc de texte vide se copie donc avec un retour à la ligne dedans, `<p><br></p>`, l'écriture que les navigateurs et les traitements de texte donnent eux-mêmes à une ligne
  // vide. Le collage dans l'éditeur n'y voit toujours qu'un paragraphe vide (le `<br>` final d'un bloc est écarté à la lecture : `parseFromClipboard`, `ruleFromNode`). Le texte brut de la copie n'est
  // pas concerné (copiedPlainText), ni le HTML enregistré du document (documentHtml : `<p></p>` comme avant).
  const CLIPBOARD_TEXT_BLOCKS = 'p, h1, h2, h3, h4, h5, h6';
  const clipboardHtmlSerializer = {
    serializeFragment(fragment, options, target) {
      const copied = domSerializerClass.fromSchema(editor.schema).serializeFragment(fragment, options, target);
      copied.querySelectorAll(CLIPBOARD_TEXT_BLOCKS).forEach(block => {
        if (!block.firstChild) block.appendChild(block.ownerDocument.createElement('br'));
      });
      return copied;
    },
  };

  function clipboardProps() {
    return {
      // Copier une sélection de cases : le texte brut est un tableau tabulé (js/table-select.js), le HTML reste le tableau des cases ; tout le reste, une ligne par paragraphe (copiedPlainText).
      clipboardTextSerializer: copiedPlainText,
      // Le HTML copié garde ses lignes vides pour un logiciel qui colle « en reproduisant la mise en forme » (clipboardHtmlSerializer).
      clipboardSerializer: clipboardHtmlSerializer,
      // Le texte brut collé garde ses lignes vides (plainTextToSlice) : une ligne, un paragraphe.
      clipboardTextParser: plainTextToSlice,
      // Le remplissage que Windows ajoute autour du HTML copié est retiré d'abord (withoutFragmentPadding : sans lui, une variable copiée seule se colle suivie de deux sauts de ligne),
      // puis chaque emoji collé comme une image (Teams, Outlook sur le web, Gmail, WhatsApp Web : `<img alt="😀">`) redevient son caractère (js/emoji-paste.js) : l'éditeur n'aurait gardé aucune image.
      // Un tableau de tableur (Excel, Sheets, LibreOffice) collé dans un document devient un tableau du document, case par case
      // (js/grid-table.js) ; dans une grille, c'est le plugin de la grille (GridEditor.createExtension) qui le réécrit pour elle. Un exposant collé de
      // Google Docs perd d'abord la taille réduite de son <span> (js/script-marks.js : la marque réduit déjà le texte). Une diapositive copiée de la bande des diapositives devient du texte du
      // document, à sa taille (js/slide-text.js) ; ni une grille ni un e-mail n'en veulent. En dernier, les photos d'une page web collée redeviennent des images de l'éditeur
      // (webImagesAsEditorImages : après le tableur et la diapositive, qui réécrivent leur HTML tout entier) ; un e-mail est du texte brut, il n'en reçoit aucune.
      transformPastedHTML: pastedHtml => {
        const html = EmojiPaste.textFromImages(withoutFragmentPadding(pastedHtml));
        const slide = GridEditor.isActive() || EmailPlainText.isActive() ? html : SlidesEntry.pastedInDocument(html);
        const pasted = ScriptMarks.cleanPastedHtml(slide);
        const cleaned = GridEditor.isActive() ? pasted : GridTable.cleanPastedDocumentHtml(pasted);
        return EmailPlainText.isActive() ? cleaned : webImagesAsEditorImages(cleaned);
      },
      // Ne consomme que si le presse-papiers contient réellement une image ; un collage de texte normal suit le traitement natif de ProseMirror.
      handlePaste(view, event, slice) {
        // Un email est du texte brut : pas d'image, le collage suit alors le traitement natif (le texte du presse-papiers, s'il y en a un).
        if (EmailPlainText.isActive()) return false;
        // Une pastille ou un bloc à condition est choisi et le presse-papiers porte une condition (copiée seule) : la cible la prend et garde son contenu (js/condition-pick.js:pasteOver).
        if (ConditionPick.pasteOver(view, slice, event)) return true;
        const items = Array.from((event.clipboardData && event.clipboardData.items) || []);
        const imageItem = items.find(item => item.kind === 'file' && item.type && item.type.startsWith('image/'));
        if (!imageItem) return false;
        // Excel joint à son tableau HTML une image de la plage copiée : dans une grille comme dans un document, c'est le tableau, case par case,
        // que la personne veut.
        if (GridTable.clipboardHasSpreadsheetTable(event.clipboardData)) return false;
        const file = imageItem.getAsFile();
        if (!file) return false;
        event.preventDefault();
        pasteImageFile(file);
        return true;
      },
    };
  }

  function textExtensions({
    Extension, Node, Mark, mergeAttributes, StarterKit, Document, TextAlign, TextStyle, FontFamily, TaskList, TaskItem, Placeholder,
  }) {
    // Le texte et ses styles, les listes, les pastilles en ligne, les commentaires et le suivi des modifications.
    return [
      // Liens (js/link-dialog.js) : un clic place le curseur (Ctrl/⌘+clic ouvre le lien) ; une adresse tapée sans schéma prend https, plus http.
      // StarterKit embarque son propre `Document`, jamais extensible de l'extérieur : `document: false` le désactive pour lui substituer la version
      // étendue.
      StarterKit.configure({ document: false, link: { openOnClick: false, defaultProtocol: 'https' } }),
      tracked(Document),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      TextStyle,
      FontFamily,
      EditorNodes.createFontSizeExtension(Extension),
      EditorNodes.createTextColorExtension(Extension),
      EditorNodes.createHighlightExtension(Extension),
      // Exposant et indice (js/script-marks.js) : deux marques de caractère, qui s'excluent l'une l'autre.
      ...ScriptMarks.createMarks(Mark),
      EditorNodes.createBulletStyleExtension(Extension),
      EditorNodes.createOrderedListStyleExtension(Extension),
      TaskList,
      // Une case peut porter des sous-listes : Tab la glisse sous la case qui la précède, comme pour une puce (js/editor-nodes.js:createTabNavigationExtension), et chaque ligne a sa puce, son numéro ou sa case
      // (js/list-kind.js) : sous une case, des cases, des puces ou des numéros. Le contenu reste celui d'une case (du texte, puis ses sous-listes) : `nested` seul ouvrirait la case à tout bloc
      // (`paragraph block*`), un tableau compris, que scenarios-nesting.js refuse.
      TaskItem.extend({ content: 'paragraph+ (taskList | bulletList | orderedList)*' }).configure({ nested: true }),
      EditorNodes.createTaskListStyleExtension(Extension),
      // Une puce, un numéro ou une case à chaque ligne : les touches Ctrl+Maj+7, 8 et 9 changent la ligne du curseur, pas toute la liste (js/list-kind.js).
      ListKind.createExtension(Extension),
      // `includeChildren` n'est volontairement pas activé (défaut false) : un placeholder par cellule de tableau ou colonne vide encombrerait
      // l'écran de plusieurs textes gris, alors que seul le document principal, pris dans son ensemble, doit en montrer un. `placeholder` est une
      // fonction, pas une chaîne figée à la construction : l'extension la relit à chaque recalcul de décoration, et ce même éditeur sert à
      // éditer un en-tête ou un pied de page vide (contenu échangé par setContent, cf. header-footer-preview.js) : « Commencez à écrire votre
      // modèle ici… » y serait trompeur, donc rien n'y est affiché. Une présentation vierge parle de sa première diapositive, pas d'un modèle.
      Placeholder.configure({ placeholder: () => (HeaderFooterPreview.isEditingHeaderFooter() ? '' : I18n.t(SlidesEntry.presentationShown() ? 'editor.placeholder.slide' : 'editor.placeholder')) }),
      EditorNodes.createVarBadgeNode(Node, mergeAttributes),
      EditorNodes.createCalcBadgeNode(Node, mergeAttributes),
      EditorNodes.createCalcBadgeKeysExtension(Extension),
      EmojiChip.createKeysExtension(Extension),
      AppValues.createKeysExtension(Extension),
      EditorNodes.createPageNumberBadgeNode(Node, mergeAttributes),
      EditorNodes.createSmartChipNode(Node, mergeAttributes),
      // Tabulation (js/tab-indent.js) : ce que Tab écrit, un nœud en ligne que le HTML relu garde jusqu'en fin de bloc (un caractère de blanc y serait effacé).
      TabIndent.createNode(Node),
      // Pastille « @ » (js/mention.js) : la fiche d'une ligne précise d'une table, pas une valeur de la ligne affichée.
      Mention.createNode(Node, mergeAttributes),
      EditorNodes.createFootnoteRefNode(Node, mergeAttributes),
      // Renvoi (js/cross-refs.js) : le nom d'un titre ou d'un signet écrit tout seul, qui suit le titre et mène à lui.
      CrossRefs.createNode(Node),
      // Les marques de ces nœuds en ligne, gardées dans un attribut pour l'écriture en direct (js/editor-nodes.js:createInlineMarksCarrier) : inerte tant qu'elle ne s'en sert pas.
      EditorNodes.createInlineMarksCarrier(Extension),
      EditorNodes.createCommentMark(Mark, mergeAttributes),
      trackChangesApi.InsertionMark,
      trackChangesApi.DeletionMark,
      trackChangesApi.ModificationMark,
      trackChangesApi.SuggestChangesBridge,
    ];
  }

  function structureExtensions({
    Extension, Node, mergeAttributes, Plugin, PluginKey, Decoration, DecorationSet, EditorState, Suggestion, InputRule, coreCommands,
    Table, TableView, TableRow, TableHeader, TableCell, PMDOMParser, Step, StepResult, StepMap, undoDepth,
  }) {
    // Les touches, les variables, les liens, la recherche, les tableaux, les colonnes, les blocs conditionnels, la légende, les images et les pages,
    // puis la grille.
    const withCellStyle = Cell => EditorNodes.withCondStyle(EditorNodes.withCellBackground(GridEditor.withCellAttributes(EditorNodes.withFastColwidth(Cell))));
    const { TwoColumnsColumn, TwoColumnsZone } = EditorNodes.createTwoColumnsNodes(Node, mergeAttributes);
    return [
      // Entrée d'une case de tableau, de grille ou de document (descend d'une case), rangée à cet endroit : après StarterKit et avant Variables et
      // TextExpansion. TipTap essaie la dernière extension rangée en premier : leurs listes ouvertes gardent donc Entrée, et la liste à puces aussi (cf.
      // GridEditor.createEnterExtension). Hors d'une case de tableau, elle ne fait rien.
      GridEditor.createEnterExtension(Extension),
      // Les touches d'une valeur conditionnelle (Entrée = retour à la ligne dans la valeur, Retour arrière la retire vide) : même rang que l'Entrée
      // d'une grille, pour la même raison.
      EditorNodes.createConditionalValueKeysExtension(Extension, Plugin, PluginKey),
      // Retour arrière et Suppr n'emportent plus une image en calque avec le texte voisin (la ligne qui la porte n'est qu'une ancre invisible) :
      // même rang, même raison ; un texte tapé, collé ou composé sur une sélection qui la contient la laisse aussi.
      EditorNodes.createFloatingImageKeysExtension(Extension, Plugin, PluginKey),
      // Un clic sur du texte posé sur une image « derrière le texte » atteint le texte, pas l'image (le cadre de l'image laisse passer les
      // clics quand le pointeur est sur un caractère).
      EditorNodes.createBehindImageClickThroughExtension(Extension, Plugin, PluginKey),
      Variables.createExtension(Extension, Suggestion),
      TextExpansion.createExtension(Extension, Suggestion, InputRule, PluginKey),
      // La typographie française à la frappe (js/french-typography.js) : espace insécable avant « : ; ! ? », guillemets « », apostrophe courbe, points de suspension.
      FrenchTypography.createExtension(Extension, InputRule),
      // La liste « @ » (js/mention.js), rangée après celle de « § » : elle voit les touches avant celle de « # » et de « § » quand elle est ouverte.
      Mention.createExtension(Extension, Suggestion, PluginKey),
      LinkDialog.createExtension(Extension, { Plugin, PluginKey }),
      // Rechercher / Remplacer (js/find-replace.js) : surlignage des résultats par décorations (Ctrl+F et Ctrl+H sont écoutés sur le document, cf.
      // wireEditor).
      FindReplace.createExtension(Extension, { Plugin, PluginKey, Decoration, DecorationSet, PMDOMParser }),
      // Le tableau porte les attributs de la grille (quadrillage) et le numéro du modèle Grille dont il est la copie (js/linked-table.js).
      tracked(LinkedTable.withAttributes(GridEditor.withTableAttributes(Table))).configure({ resizable: true, View: EditorNodes.createTableView(TableView) }),
      // La ligne aussi : « Colonne avant / après » et « Supprimer la colonne » posent une marque sur chaque case de la colonne, des enfants directs
      // d'une ligne.
      tracked(EditorNodes.withCondStyle(GridEditor.withRowAttributes(TableRow))),
      tracked(withCellStyle(TableHeader)),
      tracked(withCellStyle(TableCell)),
      tracked(TwoColumnsColumn),
      tracked(TwoColumnsZone),
      // Encadré (js/callout.js) : un bloc qui contient des blocs, comme une colonne - il doit donc, lui aussi, accepter les marques de suivi sur
      // ses enfants.
      tracked(Callout.createNode(Node, mergeAttributes)),
      tracked(EditorNodes.createConditionalTextNode(Node, mergeAttributes, Plugin, PluginKey)),
      EditorNodes.createConditionalCheckboxNode(Node, mergeAttributes),
      EditorNodes.createConditionalValueNode(Node, mergeAttributes),
      // Légende (js/caption.js) : un attribut du paragraphe, plus le texte d'attente de la légende vide où se trouve le curseur.
      Caption.createExtension(Extension, { Plugin, PluginKey, Decoration, DecorationSet }),
      // Dernière ligne d'un paragraphe justifié (js/last-line-spacing.js) : ses espaces reprennent leur largeur naturelle si elle tient ainsi, comme dans Word ; une décoration, rien dans le document.
      LastLineSpacing.createExtension(Extension, { Plugin, PluginKey, Decoration, DecorationSet }),
      // Titres repliables (js/heading-fold.js) : le texte sous un titre se masque à l'écran de l'éditeur seulement ; une décoration, rien dans le document, ni Annuler.
      HeadingFold.createExtension(Extension, { Plugin, PluginKey, Decoration, DecorationSet }),
      // « Garder avec le suivant » (js/keep-with-next.js) : un attribut du paragraphe, sans plugin.
      KeepWithNext.createExtension(Extension),
      // « En bas de la page » (js/bottom-anchor.js) : un attribut des blocs de premier niveau, plus la marque que la pagination de l'éditeur lit sur leur élément.
      BottomAnchor.createExtension(Extension, { Plugin, PluginKey, Decoration, DecorationSet }),
      // « Texte de droite à gauche » (js/text-direction.js) : le sens d'écriture d'un paragraphe, d'un titre ou d'une liste, un attribut `dir`, sans plugin.
      TextDirection.createExtension(Extension),
      // « Paragraphe… » (js/paragraph-format.js) : l'interligne, l'espace avant et après et les retraits d'un paragraphe, cinq attributs du paragraphe, sans plugin.
      ParagraphFormat.createExtension(Extension),
      // La taille et la police de la marque d'un paragraphe venu de Word (js/word-layout.js) : la ligne a la hauteur que Word lui donne.
      WordLayout.createExtension(Extension, { Plugin, PluginKey, Decoration, DecorationSet }),
      // L'animation d'un élément du texte d'une diapositive (js/block-anim.js) : un attribut du paragraphe, du titre, du point de liste, de l'image et du tableau, sans plugin.
      BlockAnim.createExtension(Extension),
      // « Caractère… » (js/character-format.js) : l'espacement des caractères et les petites capitales, deux réglages de la marque textStyle, sans plugin.
      CharacterFormat.createExtension(Extension),
      BulletFormat.createExtension(Extension),
      // Le style de frappe d'une case vide (js/typing-style.js) : la mise en forme de caractère choisie sur des cases sans texte, gardée pour ce qu'on y écrira ensuite (un attribut du paragraphe vide, un
      // plugin, et les trois commandes de marque de TipTap reprises pour l'écrire).
      TypingStyle.createExtension(Extension, { Plugin, PluginKey, commands: coreCommands }),
      // Les ronds et les numéros d'une liste suivent la couleur et la taille du début de leur texte (js/list-markers.js) : une décoration par point de liste, rien n'est écrit dans le document.
      ListMarkers.createExtension(Extension, { Plugin, PluginKey, Decoration, DecorationSet }),
      // Le style d'un niveau de titre (js/heading-styles.js), pris d'après la sélection et gardé dans le modèle : une décoration par titre, rien n'est écrit dans le titre.
      HeadingStyles.createExtension(Extension, { Plugin, PluginKey, Decoration, DecorationSet }),
      // Signets (js/anchors.js) : l'adresse et le nom d'un paragraphe ou d'un titre, plus le drapeau de l'éditeur et la correction des doublons.
      Anchors.createExtension(Extension, { Plugin, PluginKey, Decoration, DecorationSet }),
      // La condition seule d'un objet à condition (js/condition-pick.js) : un deuxième clic sur sa bulle bleue la choisit, Ctrl+C la copie, Ctrl+V la colle ; un seul plugin, sans touche propre.
      ConditionPick.createExtension(Extension, { Plugin, PluginKey, Decoration, DecorationSet }),
      // Renvois (js/cross-refs.js) : leur texte remis à jour dans la transaction qui change le titre visé, `broken` quand il n'existe plus.
      CrossRefs.createExtension(Extension, { Plugin, PluginKey }),
      EditorNodes.createEditorImageNode(Node),
      EditorNodes.createPageBreakNode(Node),
      // « Fin de la section » (js/loop-sections.js) : la marque qui arrête la section répétée par un titre en boucle, et le repère de chaque section (une décoration par bloc), rien d'écrit dans le texte.
      EditorNodes.createLoopEndNode(Node),
      LoopSections.createExtension(Extension, { Plugin, PluginKey, Decoration, DecorationSet }),
      // Pages tournées d'un document (js/page-section-view.js) : les blocs d'une page plus étroite que la feuille sont rentrés (une décoration), la feuille prend la largeur de la plus large.
      PageSectionView.createExtension(Extension, { Plugin, PluginKey, Decoration, DecorationSet }),
      EditorNodes.createHeadingNumberingConfigNode(Node),
      EditorNodes.createTocNode(Node),
      // Diapositive liée d'une présentation (js/slide-links.js) : son repère caché, et ses garde-fous (un collage ne lie jamais, une diapositive bloquée refuse la frappe).
      EditorNodes.createSlideLinkNode(Node),
      SlideLinks.createExtension(Extension, { Plugin, PluginKey }),
      // La copie en texte d'une diapositive, dans un document (js/slide-copies.js) : son verrou et le trait d'accent qui la signale dans la marge.
      SlideCopies.createExtension(Extension, { Plugin, PluginKey, Decoration, DecorationSet }),
      // Les diapositives d'une page de document, liées à elle (js/page-copies.js) : leur verrou dans la présentation, et dans le document source, le repère de la page qui ne gêne pas l'écriture.
      PageCopies.createExtension(Extension, { Plugin, PluginKey }),
      // Le texte neuf d'une présentation, à 20 pt, et ses titres plus grands (js/slides-entry.js).
      SlidesEntry.createTextExtension(Extension, { Plugin, PluginKey }),
      // Cadre de texte libre d'une présentation (js/free-frame.js) : un bloc de texte posé n'importe où sur sa diapositive, rangé au début d'elle ; ses gestes, son rangement et son collage.
      tracked(FreeFrame.createNode(Node)),
      // Ligne d'une présentation (js/free-frame.js) : une feuille sans texte, rangée avec les cadres, que ses deux bouts se glissent ; sa pointe est une extrémité, comme dans PowerPoint.
      tracked(FreeFrame.createLineNode(Node)),
      FreeFrame.createExtension(Extension, { Plugin, PluginKey, Decoration, DecorationSet }),
      // Transition d'une diapositive (js/slide-props.js) : son repère caché, rangé au début d'elle, et ses garde-fous (un seul, Retour arrière ne l'efface pas, un collage hors d'une présentation ne le pose pas).
      SlideProps.createNode(Node),
      SlideProps.createExtension(Extension, { Plugin, PluginKey }),
      // Le décor commun d'une présentation (js/slide-theme.js : bandeau, logo, numéro, pied du thème) : une décoration au début de chaque diapositive, jamais dans le texte.
      SlideTheme.createExtension(Extension, { Plugin, PluginKey, Decoration, DecorationSet }),
      EditorNodes.createTabNavigationExtension(Extension),
      // Échap dans l'en-tête ou le pied de page (js/header-footer-preview.js) : la sortie du mode, comme « Terminer ». À la priorité de la tabulation et AVANT elle dans cette liste : TipTap essaie à priorité
      // égale la dernière ajoutée d'abord, si bien que la tabulation arme sa sortie (« Échap puis Tab ») avant que celle-ci ne referme le mode.
      HeaderFooterPreview.createEscapeExtension(Extension, { Plugin, PluginKey }),
      // Tab dans le texte (js/tab-indent.js) : une tabulation, Maj+Tab la retire. La priorité la plus basse : ce que Tab faisait déjà (liste, colonnes, case) passe d'abord.
      TabIndent.createExtension(Extension, { Plugin, PluginKey }),
      EditorNodes.createClearHistoryExtension(Extension, EditorState),
      // Les gestes de la page (format, sens, marges, filigrane, couleurs du modèle) dans l'historique d'Annuler / Rétablir, entre les frappes (js/history-markers.js).
      HistoryMarkers.createExtension(Extension, { Step, StepResult, StepMap, undoDepth, Plugin, PluginKey }),
      // Modèle email (js/email-plain-text.js) : ni raccourci de mise en forme, ni mise en forme collée, que le texte brut du lien ne porte pas.
      EmailPlainText.createExtension(Extension, { Plugin, PluginKey }),
      // Tableau lié à un modèle Grille : ses cases suivent les règles d'une grille, un modèle n'y est lié qu'une fois par document, un repère le montre.
      LinkedTable.createExtension(Extension),
      // La ligne de grille qui porte un tableau croisé (js/pivot-editor.js) : son cadre et son aperçu dans l'éditeur, la saisie refusée dans ses cases.
      PivotEditor.createExtension(Extension, { Plugin, PluginKey, Decoration, DecorationSet }),
      GridEditor.createExtension(Extension),
    ];
  }

  async function init() {
    const libs = await loadLibraries();
    htmlOfFragment = libs.getHTMLFromFragment;
    domSerializerClass = libs.PMDOMSerializer;
    domParserClass = libs.PMDOMParser;
    configureModules(libs);
    // Les marques de suivi et le pont ProseMirror se construisent une fois, avant les extensions qui s'en servent.
    trackChangesApi = await TrackChanges.createExtensions(libs.Node, libs.Mark, libs.Extension, libs.mergeAttributes);
    // Une modification neuve ne reprend jamais le numéro d'une modification que la session connaît, résolue ou non
    // (js/track-changes.js:nextSuggestionId).
    TrackChanges.setKnownSuggestionIds(() => Object.keys(suiviMetadataCache));
    // Le caractère de déclenchement du panneau # est lu une fois, à la construction de l'éditeur (js/variables.js) : hébergé par GFS, il vient de l'espace de l'app, qui arrive avec le contexte. Les bibliothèques se
    // sont chargées pendant ce temps ; seul, ou si GFS ne répond pas (5 secondes au plus), rien n'attend.
    await PersonStore.ready;
    editor = new libs.TiptapEditor({
      element: document.getElementById('editor-container'),
      onUpdate: onEditorUpdate,
      editorProps: clipboardProps(),
      // « Tout accepter » et « Tout refuser » sont UNE transaction de milliers d'étapes (js/track-changes-commands.js) : l'événement `delete` de TipTap, que rien du widget n'écoute, lui lit
      // `getChangedRanges` dans une tâche qui suit, un coût qui grandit comme le carré de ses étapes. Ce filtre l'écarte ; il garde l'écart que TipTap fait seul quand il n'y a pas de filtre,
      // les transactions venues d'une autre personne en écriture en direct (`y-sync$`).
      coreExtensionOptions: { delete: { filterTransaction: tr => !!(tr.getMeta('y-sync$') || TrackChanges.isBulkResolution(tr)) } },
      // L'ordre compte : TipTap essaie la dernière extension rangée en premier (cf. GridEditor.createEnterExtension).
      extensions: [...textExtensions(libs), ...structureExtensions(libs)],
      content: '',
    });
    wireEditor();
    // La table de la page change avec le widget : les bulles reprennent alors la couleur qu'elle leur donne. La ligne sélectionnée change plus souvent : un lien qui ne trouve aucune
    // ligne ne se juge que pour elle, le verdict est donc à relire (page au repos, scheduleLinkMisses). Une cellule retouchée sur la même ligne laisse le verdict affiché jusqu'à
    // cette relecture ; une autre ligne le retire tout de suite, sa phrase citerait la valeur de la ligne d'avant.
    let selectedRowId = null;
    GristAPI.onRecord(() => {
      const record = GristAPI.getCurrentRecord();
      const sameRow = !!record && record.id != null && record.id === selectedRowId;
      selectedRowId = record && record.id != null ? record.id : null;
      if (GristAPI.getCurrentTableId() !== markedPage) { refreshLinkState(); return; }
      Variables.forgetLinkMisses(sameRow);
      refreshVariableBadgeValidity();
    });
    return editor;
  }

  // Ce que lit un lecteur d'écran sur la zone où l'on écrit : une zone de texte à plusieurs lignes qui porte un nom (RGAA ; relevé par axe-core sur la bêta). Une fonction relue par ProseMirror
  // à chaque état, jamais un objet figé : le nom dit « En-tête ou pied de page » quand ce même
  // éditeur sert à les écrire (header-footer-preview.js : `hfMode` posé avant l'échange du contenu, donc avant l'état qui relit ce nom). Elle est posée après la construction par
  // `view.setProps`, pas par `editorProps.attributes` : TipTap n'y accepte qu'un objet (il le recopie dans un autre) et `role` y est déjà son seul attribut ; `role` est donc repris ici.
  function editorAttributes() {
    return {
      role: 'textbox',
      'aria-multiline': 'true',
      'aria-label': I18n.t(HeaderFooterPreview.isEditingHeaderFooter() ? 'editor.ariaLabelHeaderFooter' : 'editor.ariaLabel'),
      // Tab écrit une tabulation dans cette zone (js/tab-indent.js) : la sortie au clavier (Échap puis Tab) s'annonce, sans quoi le clavier n'en sortirait plus que par la souris.
      'aria-description': I18n.t('editor.ariaTabHint'),
    };
  }

  function wireEditor() {
    // Branche l'éditeur construit sur les modules qui le pilotent (barres d'outils, boîtes, pagination).
    EditorCore.setEditor(editor);
    editor.view.setProps({ attributes: editorAttributes });
    trackChangesApi.installSerializer(editor.schema);
    HeaderFooterPreview.setEditor(editor);
    watchContentZoom();

    // Enveloppe posée une seule fois, jamais recréée ensuite (renderPaginationOverlay relit juste tiptapEl.parentElement) : porte le fond/liseré
    // "page" en Aperçu A4 pour que les zones d'en-tête/pied restent visuellement collées au corps.
    const pageSheet = el('div', 'v2-page-sheet');
    editor.view.dom.parentNode.insertBefore(pageSheet, editor.view.dom);
    pageSheet.appendChild(editor.view.dom);
    GridEditor.attach(editor);
    TableSelect.attach(editor);

    FloatingToolbars.setEditor(editor);
    MainToolbar.setEditor(editor);
    MainToolbar.wireToolbar();
    LinkDialog.wireEditor(editor);
    VariableTip.wire(editor);
    FindReplace.wireEditor(editor);
    FloatingToolbars.wireColorPickers();
    FloatingToolbars.wireTableFloatingToolbar();
    FloatingToolbars.wireImageFloatingToolbar();
    FloatingToolbars.wireVariableFloatingToolbar();
    FloatingToolbars.wireTimeChipFloatingToolbar();
    FloatingToolbars.wireEmojiChipFloatingToolbar();
    FloatingToolbars.wireMentionFloatingToolbar();
    FloatingToolbars.wireCopyFloatingToolbar();
    FloatingToolbars.wireTocFloatingToolbar();
    FloatingToolbars.wireSuggestionFloatingToolbar({ of: getSuggestionAuthors, onChange: onSuggestionAuthorsChange });
    TrackChangesPane.wireEditor(editor, { onAuthorsChange: onSuggestionAuthorsChange });
    StateCheckPane.wireEditor(editor);
    FreeFrame.wireToolbar(editor);
    Comments.setEditor(editor);
    Comments.wireClickToOpen();
    editor.on('selectionUpdate', syncToolbarFromEditor);
    editor.on('transaction', syncToolbarFromEditor);
    window.addEventListener('resize', HeaderFooterPreview.schedulePaginationRecompute);
  }

  // La barre d'outils se relit à chaque transaction ET à chaque changement de sélection : une lettre tapée la faisait relire deux fois pour le même état (2,3 ms chaque fois dans un texte de 117 pages, le
  // tiers du travail d'une lettre). Deux économies, sans rien changer de ce qu'elle montre : (1) un état déjà relu ne l'est pas de nouveau ; (2) une lettre tapée ou effacée dans du texte, le curseur gardant
  // le même contexte (mêmes blocs autour avec les mêmes attributs, mêmes marques sous le curseur, même sélection vide, même présence de modifications suivies), ne change rien à ce que la barre montre.
  // Une dépendance que ce contexte oublierait ne reste pas fausse : une relecture complète suit la dernière lettre, une demi-seconde plus tard.
  let toolbarState = null;
  let toolbarContext = '';
  let lateToolbarSync = 0;
  const TOOLBAR_LATE_SYNC_MS = 500;
  const markKey = marks => marks.map(mark => mark.type.name + JSON.stringify(mark.attrs)).join(',');
  function toolbarContextOf(state) {
    const { selection, storedMarks } = state;
    const $from = selection.$from;
    const parts = [selection.empty ? 'c' : 'r', storedMarks ? markKey(storedMarks) : '-', markKey($from.marks()), TrackChanges.hasPendingSuggestions(state) ? 'p' : '-'];
    for (let depth = $from.depth; depth > 0; depth--) { const node = $from.node(depth); parts.push(node.type.name + JSON.stringify(node.attrs)); }
    return parts.join('|');
  }
  function syncToolbarFromEditor({ editor: current, transaction, appendedTransactions }) {
    if (!current || current.state === toolbarState) return;
    toolbarState = current.state;
    const context = toolbarContextOf(toolbarState);
    if (context === toolbarContext && EditorCore.isTextOnlyEdit(transaction, appendedTransactions)) {
      clearTimeout(lateToolbarSync);
      lateToolbarSync = setTimeout(() => { if (editor) MainToolbar.syncToolbarState(); }, TOOLBAR_LATE_SYNC_MS);
      return;
    }
    toolbarContext = context;
    clearTimeout(lateToolbarSync);
    MainToolbar.syncToolbarState();
  }

  let htmlOfFragment = null;
  let domSerializerClass = null;
  let domParserClass = null;
  // Le HTML du document, un bloc de premier niveau après l'autre : l'enregistrement automatique le relit toutes les 2,5 s tant qu'on écrit (90 ms pour « Présentation commerciale », 590 blocs de premier niveau), alors
  // qu'une frappe n'en change qu'un. ProseMirror ne remplace que les nœuds qu'un pas touche, les autres gardent leur identité : le HTML d'un bloc se garde donc par nœud (WeakMap, il s'en va avec lui)
  // et seuls les blocs neufs se sérialisent. Même sérialiseur que `editor.getHTML()` (celui du schéma, qui écrit les marques de suivi des cases) sur le même nœud ; les blocs d'un document ne
  // portent aucune marque (`serializeFragment` n'a alors rien à regrouper d'un bloc à l'autre) et l'`innerHTML` d'un conteneur est la suite des HTML de ses enfants : la sortie est la même, octet pour octet.
  // Seul le rendu peut changer sans que le nœud change : ce qui ne vient pas de ses attributs (la langue de l'interface pour la puce d'une date, la touche de déclenchement du panneau « # » pour la
  // bulle d'une variable ou d'un calcul) fait repartir la mémoire à neuf. Une marque sur un bloc de premier niveau, ou une erreur : le calcul d'avant, en entier.
  // UN BLOC DE PLUS DE 64 Ko (une photo posée dans le texte) ne se garde pas en entier : le texte gardé doublerait le poids de l'image en mémoire. Il se garde EN MORCEAUX (11/11, un PowerPoint de 29 Mo :
  // ses 57 photos se réécrivaient à chaque passage de l'enregistrement automatique, 215 ms de page prise et 38 Mo de textes jetés aussitôt) : ce que son HTML écrit autour de ses valeurs lourdes - l'adresse
  // de données de la photo, des centaines de milliers de signes -, et ces valeurs elles-mêmes, qui sont DÉJÀ en mémoire puisque ce sont les attributs du nœud. Rien de lourd n'est donc gardé en double, et
  // le texte du document se recompose d'une seule recopie. Les morceaux viennent du HTML rendu lui-même, coupé là où une valeur lourde s'y retrouve telle quelle : leur réunion est ce HTML, octet pour octet.
  // Une valeur que le rendu a transformée (un `&` devenu `&amp;`) ne s'y retrouve pas : le bloc reste alors réécrit à chaque fois, comme avant ; de même quand ce qui resterait à garder dépasse 64 Ko.
  const BLOCK_HTML_KEPT_MAX = 65536;
  const HEAVY_VALUE_MIN = 8192;
  let blockHtml = new WeakMap();
  let blockHtmlSetup = '';
  // La mémoire repart à neuf quand ce qui change le rendu sans changer le nœud a changé.
  function syncBlockHtmlSetup() {
    const setup = I18n.getLang() + '|' + Variables.triggerChar();
    if (setup !== blockHtmlSetup) { blockHtml = new WeakMap(); blockHtmlSetup = setup; }
  }
  // Les valeurs lourdes d'un bloc : chaque attribut en texte d'au moins HEAVY_VALUE_MIN signes de ce nœud, de ses descendants et de leurs marques, une fois chacune.
  function heavyValuesOf(node) {
    const values = [];
    const take = (attrs) => {
      for (const name in attrs) {
        const value = attrs[name];
        if (typeof value === 'string' && value.length >= HEAVY_VALUE_MIN && values.indexOf(value) === -1) values.push(value);
      }
    };
    const visit = (current) => { take(current.attrs); current.marks.forEach((mark) => { take(mark.attrs); }); };
    visit(node);
    node.descendants((child) => { visit(child); });
    return values;
  }
  // Un court morceau de `html` recopié à part : la tranche d'un long texte (`slice`) pointe dans ce texte et le retient en entier tant qu'elle vit - ici les centaines de milliers de signes d'une photo
  // pour quelques dizaines de signes gardés.
  const ownCopy = text => JSON.parse(JSON.stringify(text));
  // `html` coupé autour de ses valeurs lourdes : la liste des morceaux, dans l'ordre (les valeurs y sont les textes de `values`, pas des copies), ou null quand aucune ne s'y retrouve telle quelle ou
  // quand le reste dépasse BLOCK_HTML_KEPT_MAX. À chaque pas, la valeur retrouvée le plus tôt dans ce qui reste (la plus longue quand deux commencent au même endroit) ; `next` garde où chacune se retrouve
  // ensuite, pour ne pas relire le texte à chaque pas.
  function piecesOf(html, values) {
    if (!values.length) return null;
    const next = values.map(value => html.indexOf(value));
    const pieces = [];
    let from = 0;
    let kept = 0;
    for (;;) {
      let first = -1;
      for (let i = 0; i < values.length; i++) {
        if (next[i] === -1) continue;
        if (first === -1 || next[i] < next[first] || (next[i] === next[first] && values[i].length > values[first].length)) first = i;
      }
      if (first === -1) break;
      const at = next[first];
      kept += at - from;
      if (kept > BLOCK_HTML_KEPT_MAX) return null;
      if (at > from) pieces.push(ownCopy(html.slice(from, at)));
      pieces.push(values[first]);
      from = at + values[first].length;
      for (let i = 0; i < values.length; i++) if (next[i] !== -1 && next[i] < from) next[i] = html.indexOf(values[i], from);
    }
    if (!pieces.length) return null;
    kept += html.length - from;
    if (kept > BLOCK_HTML_KEPT_MAX) return null;
    if (from < html.length) pieces.push(ownCopy(html.slice(from)));
    return pieces;
  }
  // Ce qu'un bloc de premier niveau écrit : son HTML (un texte) ou ses morceaux (une liste, voir plus haut), tels que la mémoire les tient ; sinon le HTML rendu par `serializer` dans le conteneur de `hold`
  // (créé au premier besoin, gardé d'un bloc à l'autre), gardé en entier ou en morceaux quand il peut l'être.
  // Les éléments du rendu sont créés dans le document du conteneur, qui n'est pas celui de la page : une image créée dans la page se charge dès que son adresse est posée, même hors de la page - le navigateur
  // relisait ainsi chaque photo (une adresse de données de plusieurs Mo) à chaque passage de l'enregistrement automatique, pour un élément jeté aussitôt. Le texte écrit est le même.
  function blockHtmlOf(node, serializer, hold) {
    let kept = blockHtml.get(node);
    if (kept === undefined) {
      if (!hold.div) hold.div = document.implementation.createHTMLDocument().createElement('div');
      hold.div.appendChild(serializer.serializeNode(node, { document: hold.div.ownerDocument }));
      kept = hold.div.innerHTML;
      hold.div.textContent = '';
      if (kept.length <= BLOCK_HTML_KEPT_MAX) blockHtml.set(node, kept);
      else {
        const pieces = piecesOf(kept, heavyValuesOf(node));
        if (pieces) blockHtml.set(node, pieces);
      }
    }
    return kept;
  }
  // Ajoute à `parts` ce qu'un bloc écrit (`blockHtmlOf`) : son texte, ou ses morceaux un à un.
  function pushBlockHtml(parts, kept) {
    if (typeof kept === 'string') parts.push(kept);
    else for (let i = 0; i < kept.length; i++) parts.push(kept[i]);
  }
  function documentHtml(content, schema) {
    let plain = !!domSerializerClass;
    content.forEach(node => { if (node.marks.length) plain = false; });
    if (!plain) return htmlOfFragment(content, schema);
    try {
      syncBlockHtmlSetup();
      const serializer = domSerializerClass.fromSchema(schema);
      const hold = { div: null };
      const parts = [];
      content.forEach(node => { pushBlockHtml(parts, blockHtmlOf(node, serializer, hold)); });
      return parts.join('');
    } catch (e) {
      return htmlOfFragment(content, schema);
    }
  }
  // La mémoire se remplit d'avance, page au repos, quelques millisecondes à la fois, après l'ouverture d'un document : le premier enregistrement automatique qui suit une modification n'a plus que les blocs
  // touchés à rendre. Avant, il relisait tout le document d'un coup (125 ms pour 39 diapositives, 410 ms pour 117 ; environ quatre fois plus sur un poste lent), deux secondes après le geste qui venait de
  // figer la page (déplacer une diapositive, par exemple). Même sérialiseur, même mémoire : l'enregistrement écrit les mêmes octets. Une modification pendant ce temps : le travail reprend sur le texte
  // d'alors, les blocs déjà rendus se retrouvent d'un coup. Un bloc de premier niveau qui porte une marque : documentHtml n'utilise pas la mémoire, rien à préparer.
  const WARM_START_MS = 600;
  const WARM_SLICE_MS = 6;
  let warmHandle = 0;
  let warmIdle = false;
  function stopWarmingHtml() {
    if (!warmHandle) return;
    if (warmIdle) cancelIdleCallback(warmHandle); else clearTimeout(warmHandle);
    warmHandle = 0;
  }
  function warmDocumentHtml() {
    stopWarmingHtml();
    if (!editor || !domSerializerClass) return;
    let doc = null;
    let index = 0;
    const hold = { div: null };
    const wait = () => {
      warmIdle = typeof requestIdleCallback === 'function';
      warmHandle = warmIdle ? requestIdleCallback(step, { timeout: 3000 }) : setTimeout(step, 50);
    };
    const step = () => {
      warmHandle = 0;
      if (!editor || !editor.view || editor.view.isDestroyed) return;
      if (editor.state.doc !== doc) { doc = editor.state.doc; index = 0; }
      const until = performance.now() + WARM_SLICE_MS;
      try {
        syncBlockHtmlSetup();
        const serializer = domSerializerClass.fromSchema(editor.schema);
        while (index < doc.childCount && performance.now() < until) {
          const node = doc.child(index);
          if (node.marks.length) return;
          blockHtmlOf(node, serializer, hold);
          index += 1;
        }
      } catch (e) { return; }
      if (index < doc.childCount) wait();
    };
    warmIdle = false;
    warmHandle = setTimeout(wait, WARM_START_MS);
  }
  // Une grille s'enregistre et s'exporte sans le paragraphe vide caché sous son tableau (GridEditor.serialize). `doc` : le HTML d'un état à venir du document, jamais posé dans l'éditeur,
  // écrit par le même sérialiseur que celui de l'éditeur (js/linked-table.js:prepareSend écrit le document avec les bases d'après un envoi aux modèles, que l'éditeur ne prend qu'une fois
  // Grist d'accord).
  // Une grille à onglets (js/grid-sheets.js) s'enregistre et s'exporte en un seul texte, les tableaux de toutes ses feuilles à la suite : celui de l'éditeur est la feuille montrée, les autres attendent dans GridSheets.
  function getHTML(doc) {
    if (!editor) return '';
    return GridSheets.compose(sheetHTML(doc));
  }
  // Le texte du document de l'éditeur seul : pour une grille à onglets, le tableau de la feuille montrée.
  function sheetHTML(doc) {
    // Le texte écrit d'avance par `prepareHTML`, tant que le document n'a pas changé : rendu une fois, puis oublié (une copie de plus en mémoire n'a pas à rester).
    if (!doc && preparedHtml) {
      const prepared = preparedHtml;
      preparedHtml = null;
      if (prepared.doc === editor.state.doc) return prepared.html;
    }
    return GridEditor.serialize(documentHtml(doc && doc.content ? doc.content : editor.state.doc.content, editor.schema));
  }
  // Écrit le texte du document d'avance, bloc après bloc, en rendant la main entre deux (`pause()` : js/import-placing.js) : l'enregistrement qui suit l'import d'un gros fichier le trouve prêt au lieu de
  // tenir la page 600 ms d'un seul bloc (un bloc lourd qui ne se garde ni en entier ni en morceaux, voir BLOCK_HTML_KEPT_MAX, serait relu par ce getHTML). Un document qui change
  // pendant ce temps, ou dont un bloc porte une marque (documentHtml s'y passe de la mémoire) : rien n'est préparé, getHTML fait comme avant.
  let preparedHtml = null;   // { doc, html } : le texte du document `doc`
  async function prepareHTML(pause) {
    if (!editor || !domSerializerClass) return;
    const doc = editor.state.doc;
    preparedHtml = null;
    try {
      syncBlockHtmlSetup();
      const serializer = domSerializerClass.fromSchema(editor.schema);
      const hold = { div: null };
      const parts = [];
      for (let i = 0; i < doc.childCount; i++) {
        const node = doc.child(i);
        if (node.marks.length) return;
        pushBlockHtml(parts, blockHtmlOf(node, serializer, hold));
        await pause();
        if (!editor || editor.state.doc !== doc) return;
      }
      preparedHtml = { doc, html: GridEditor.serialize(parts.join('')) };
    } catch (e) { /* getHTML fera ce travail d'un seul bloc */ }
  }

  function getHeadingNumberingStyle() {
    if (!editor) return 'none';
    let style = 'none';
    editor.state.doc.forEach(node => { if (node.type.name === 'headingNumberingConfig') style = node.attrs.numberingStyle; });
    return style;
  }

  function badgeProblemText(table, column) {
    // Message en info-bulle d'une bulle #Variable dont la table, la colonne ou un maillon du chemin n'existe plus ; '' quand tout va bien.
    switch (Variables.badgeProblem(table, column)) {
      case 'table': return I18n.t('varBadge.brokenTable', { table });
      // Bulle qui descend de référence en référence (« Accompagnateur.Email ») : chaque maillon doit exister et, sauf le dernier, être une Référence.
      case 'path': return I18n.t('varBadge.brokenPath', { column, table });
      case 'column': return I18n.t('varBadge.brokenColumn', { column, table });
      default: return '';
    }
  }

  // Message en info-bulle d'une bulle #Variable dont la table n'a plus de lien avec la page (Variables.isUnlinked) : la Lecture et les exports écrivent
  // « aucune correspondance configurée » à sa place. Sauf dans une zone répétée qui lui donne sa ligne (VariableColumn.isUnlinkedAt, d'après la position
  // de la bulle dans `owner`, l'éditeur du DOM marqué) ; '' quand tout va bien. Le même orange dit aussi un lien qui existe mais ne trouve aucune ligne pour
  // la ligne sélectionnée : la phrase d'aide est celle que la dernière lecture a rangée pour la table (Variables.linkMissText, lue page au repos), et la zone répétée
  // qui donne sa ligne à la bulle l'écarte de même (VariableColumn.isMissAt).
  function badgeUnlinkedText(badge, owner) {
    const table = badge.dataset.table;
    const unlinked = Variables.isUnlinked(table);
    const miss = unlinked ? '' : Variables.linkMissText(table);
    if (!unlinked && !miss) return '';
    try {
      if (owner) {
        // Les attributs du nœud, avec sa boucle : « toutes les lignes » posée sur la bulle seule lui donne ses lignes.
        const pos = owner.view.posAtDOM(badge, 0);
        const node = owner.state.doc.nodeAt(pos);
        const attrs = node && node.type.name === 'varBadge' ? node.attrs : { table, column: badge.dataset.column };
        if (!(unlinked ? VariableColumn.isUnlinkedAt(owner, pos, attrs) : VariableColumn.isMissAt(owner, pos, attrs))) return '';
      }
    } catch (e) { /* bulle hors de la vue : sans zone connue autour d'elle, le lien manque bel et bien */ }
    return unlinked ? I18n.t('varBadge.unlinked', { table, page: GristAPI.getCurrentTableId() }) : miss;
  }

  // Message en info-bulle d'une bulle « Calcul » dont la formule lit une table sans lien avec la page : la Lecture et les exports écrivent à sa place l'erreur de
  // la première variable qui ne se lit pas (Variables.resolveCalcResult). Mêmes règles qu'une bulle #Variable (badgeUnlinkedText), table par table de la
  // formule et d'après la position de la bulle : une zone répétée qui donne sa ligne à cette table la lui fait lire. '' quand tout va bien, et pour une formule
  // qui ne se lit pas ou cite une colonne disparue (rouge, Variables.calcProblem) : l'appelant ne demande rien alors.
  function calcUnlinkedText(badge, owner) {
    const parsed = Formula.parse(badge.getAttribute('data-formula') || '');
    if (parsed.error) return '';
    const unlinked = Formula.variablesOf(parsed.ast).filter(variable => Variables.isUnlinked(variable.table));
    if (!unlinked.length) return '';
    let pos = null;
    try { if (owner) pos = owner.view.posAtDOM(badge, 0); } catch (e) { /* bulle hors de la vue : sans zone connue autour d'elle, le lien manque bel et bien */ }
    const missing = unlinked.find(variable => pos === null || VariableColumn.isUnlinkedAt(owner, pos, variable));
    return missing ? I18n.t('varBadge.calcUnlinked', { table: missing.table, page: GristAPI.getCurrentTableId() }) : '';
  }

  // Ce qui manque à un sinon en texte et variables (js/variable-otherwise.js) : le problème de la première de ses variables dont la table ou la colonne n'existe plus, '' sinon.
  function otherwiseTextProblem(raw) {
    if (!raw) return '';
    for (const { table, column } of FieldCodec.variablesIn(raw)) {
      const problem = badgeProblemText(table, column);
      if (problem) return problem;
    }
    return '';
  }

  // Signale, dans `root` (le DOM de l'éditeur `owner`), les bulles #Variable dont la table ou la colonne n'existe plus : une classe et un title sur le
  // <span> rendu, jamais un attribut du nœud (cela dépend d'un état externe, pas du contenu). Rouge pour une table, une colonne ou un maillon de chemin
  // disparus ; orange (`var-badge-unlinked`) pour une table qui n'a plus de lien avec la page, la colonne étant là : c'est le lien à refaire. Une
  // bulle « Calcul » est cassée (rouge) quand sa formule ne se lit plus ou cite une colonne qui n'existe plus (Variables.calcProblem), orange
  // (`calc-badge-unlinked`) quand elle lit une table sans lien avec la page (calcUnlinkedText), avec le message en info-bulle. Le sinon d'une bulle
  // (js/variable-otherwise.js) qui n'existe plus rougit sa seule pastille (`var-badge-otherwise-broken`), la bulle gardant son aspect : sa condition peut
  // très bien être remplie.
  function markBadgeValidity(root, owner) {
    root.querySelectorAll('span.var-badge').forEach(badge => {
      const problem = badgeProblemText(badge.dataset.table, badge.dataset.column);
      const unlinked = problem ? '' : badgeUnlinkedText(badge, owner);
      const otherwise = badge.dataset.otherwiseKey ? badgeProblemText(badge.dataset.otherwiseTable, badge.dataset.otherwiseColumn) : otherwiseTextProblem(badge.getAttribute('data-otherwise'));
      badge.classList.toggle('var-badge-otherwise-broken', !!otherwise);
      badge.classList.toggle('var-badge-broken', !!problem);
      badge.classList.toggle('var-badge-unlinked', !!unlinked);
      // Orange parce que le lien existe mais ne trouve aucune ligne (et non parce qu'il manque) : la classe en plus ne change aucun style, elle dit à setHTML que ce n'est pas un schéma
      // périmé (sa phrase vient de la dernière lecture des lignes, Variables.linkMissText) : afficher un modèle n'en relit pas tout le schéma.
      badge.classList.toggle('var-badge-linkmiss', !!unlinked && unlinked === Variables.linkMissText(badge.dataset.table));
      const title = problem || unlinked || (otherwise ? I18n.t('varBadge.brokenOtherwise', { problem: otherwise }) : '');
      if (title) badge.title = title; else badge.removeAttribute('title');
    });
    root.querySelectorAll('span.calc-badge').forEach(badge => {
      const problem = Variables.calcProblem(badge.getAttribute('data-formula') || '');
      const unlinked = problem ? '' : calcUnlinkedText(badge, owner);
      badge.classList.toggle('calc-badge-broken', !!problem);
      badge.classList.toggle('calc-badge-unlinked', !!unlinked);
      const title = problem || unlinked;
      if (title) badge.title = title; else badge.removeAttribute('title');
    });
    // Le cadre d'une image liée à une colonne Pièces jointes (js/editor-nodes.js : `data-image-var-table` / `-column` sur le cadre) : rouge (`editor-image-broken`, le rouge d'une bulle cassée) quand sa table ou sa
    // colonne n'existe plus, avec le message de la bulle en info-bulle ; sa barre a alors « Colonne… » (js/variable-column.js). Comme une bulle, la classe et le titre ne sont jamais
    // enregistrés (le cadre n'a aucune autre info-bulle).
    root.querySelectorAll('.editor-image-view[data-image-var-table]').forEach(view => {
      const problem = badgeProblemText(view.dataset.imageVarTable, view.dataset.imageVarColumn);
      view.classList.toggle('editor-image-broken', !!problem);
      if (problem) view.title = problem; else view.removeAttribute('title');
    });
    // Les pastilles « @ » : rouges quand leur fiche n'existe plus, nom à jour (js/mention.js).
    Mention.markChips(root);
    // Le coin d'état compte les bulles à revoir (js/variable-review.js) : seulement pour le document, pas pour les champs texte à bulles.
    if (editor && root === editor.view.dom) VariableReview.refresh();
  }
  // La table de la page au dernier signalement : ce qu'une bulle doit à la page (Variables.isUnlinked) change avec elle, sans que le document bouge.
  let markedPage = null;
  function refreshVariableBadgeValidity() {
    // ProseMirror peut reconstruire le <span> d'une bulle à tout moment : le signalement est rejoué à chaque déclencheur pertinent plutôt que posé une
    // fois. Les champs texte à bulles (Objet, À, Cc, Cci, nom du PDF) y passent aussi.
    if (!editor) return;
    markedPage = GristAPI.getCurrentTableId();
    markBadgeValidity(editor.view.dom, editor);
    FieldEditor.refreshBadgeValidity();
    // Un lien qui ne trouve aucune ligne ne se sait qu'en lisant sa table : la lecture est demandée seulement quand il y a du neuf à lire (une ligne, un lien, une
    // table de bulle encore jamais lue), jamais à chaque frappe.
    if (Variables.linkMissesStale(badgeTables())) scheduleLinkMisses();
  }
  // Un lien vient de changer - une règle enregistrée ou supprimée, la table de la page - : les bulles reprennent leur couleur, et la barre de la bulle
  // sélectionnée relit ses boutons (« Colonne… » n'y est plus une fois le lien refait). Une transaction vide suffit : chaque barre se relit à toutes.
  function refreshLinkState() {
    if (!editor) return;
    Variables.forgetLinkMisses();
    refreshVariableBadgeValidity();
    editor.view.dispatch(editor.state.tr);
    FieldEditor.resyncBars();
  }

  // === Un lien qui ne trouve aucune ligne (consigne 062 de GFS) ===
  // Les tables que citent les bulles #Variable ouvertes : celles du modèle et celles des champs texte à bulles (Objet, À, Cc, Cci, nom du PDF).
  function badgeTables() {
    const tables = new Set();
    const collect = root => root.querySelectorAll('span.var-badge').forEach(badge => { if (badge.dataset.table) tables.add(badge.dataset.table); });
    collect(editor.view.dom);
    FieldEditor.badgeRoots().forEach(collect);
    return Array.from(tables);
  }
  // La lecture de ces tables (Variables.scanLinkMisses) part page au repos, comme la passe qui relit le schéma, et pas avant que la ligne, le lien ou le schéma ait fini de
  // bouger : chaque demande repousse la précédente. Le verdict rangé, les bulles reprennent leur couleur et les barres relisent leurs boutons (« Lien… »).
  const LINK_MISS_DELAY_MS = 600;
  let linkMissTimer = 0;
  function scheduleLinkMisses() {
    clearTimeout(linkMissTimer);
    linkMissTimer = setTimeout(readLinkMisses, LINK_MISS_DELAY_MS);
  }
  // Le schéma vient d'être relu : le verdict garde sa phrase affichée, mais il est à relire (la colonne qu'une Référence montre a pu changer).
  function readLinkMissesAgain() {
    if (!editor) return;
    Variables.forgetLinkMisses(true);
    scheduleLinkMisses();
  }
  async function readLinkMisses() {
    linkMissTimer = 0;
    const open = () => !!editor && !!editor.view && !editor.view.isDestroyed;
    if (!open() || !Variables.linkMissesStale(badgeTables())) return;
    let changed = false;
    try { changed = await Variables.scanLinkMisses(badgeTables()); }
    catch (e) { console.warn('[Editor] lecture du lien des bulles impossible', e); return; }
    if (!open()) return;
    if (changed) {
      markBadgeValidity(editor.view.dom, editor);
      FieldEditor.refreshBadgeValidity();
      editor.view.dispatch(editor.state.tr);
      FieldEditor.resyncBars();
    }
    // Un changement arrivé pendant la lecture n'est pas dans son verdict : elle repart.
    if (Variables.linkMissesStale(badgeTables())) scheduleLinkMisses();
  }

  // Âge au-delà duquel l'affichage d'un modèle relit le schéma exact même sans bulle rouge (setHTML) ; le même qu'au démarrage (js/main.js).
  const SCHEMA_MAX_AGE_MS = 60000;

  function setHTML(html, suiviModifications, options) {
    // `options.sheets` : le texte est celui d'une grille (js/main.js:loadContentIntoEditor) ; s'il porte plusieurs tableaux nommés, ce sont les feuilles d'une grille à onglets (js/grid-sheets.js) : l'éditeur reçoit la
    // première, les autres attendent dans GridSheets. Sans cette option (tout autre chargement), les onglets s'effacent.
    // `suiviModifications` : métadonnée { [id]: {author, createdAt} } relue depuis la colonne Grist du modèle (null pour un modèle jamais suivi, ou
    // de type macro, cf. js/templates.js). Le chargement passe par `loadTrackedDocument` (js/track-changes.js), pas par `setContent` : le suivi peut
    // être actif à ce moment (rien ne l'aurait désactivé entre deux modèles), et le pont TipTap interpréterait un `setContent` comme une suggestion
    // géante, qui doublerait tout le contenu au lieu de le remplacer (planning/feature-track-changes.md).
    if (!editor) return;
    suiviMetadataCache = suiviModifications || {};
    const wasTrackChangesOn = isTrackChangesOn();
    // Les repères de la zone répétée d'une boucle (css/loop-marks.css) ne servent que si le texte chargé a une boucle : leur feuille s'éteint ici et se rallume pendant la pose s'il en a une (js/loop-marks.js).
    LoopMarks.reset();
    // Une section répétée dans le texte chargé : ses décorations (js/loop-sections.js) se calculent dès la première pose, sans attendre que la bulle de son titre soit dessinée - elle ne l'est qu'un moment
    // après (retour du 08/12 : la teinte de la zone n'apparaissait qu'au bout d'une seconde) - et la feuille de leurs repères s'active avec elles.
    if (html && html.indexOf('data-loop-repeat="section"') !== -1) { LoopMarks.need(); LoopMarks.needSections(); }
    html = GridSheets.adopt(html || '', !!(options && options.sheets));
    editor.commands.loadTrackedDocument(html || '');
    // Sans cela, l'historique Annuler/Rétablir s'accumulerait à travers les changements de modèle : un Annuler après chargement pouvait faire
    // réapparaître le contenu d'un modèle précédent.
    editor.commands.clearHistory();
    HistoryMarkers.reset();
    // Les modifications en attente que le document n'a jamais attribuées n'ont pas d'auteur : elles ne sont mises au nom de personne, ni à l'écran ni
    // à l'enregistrement.
    suiviMetadataCache = TrackChanges.seedMetadata(editor.state, suiviMetadataCache);
    // clearHistory() reconstruit l'état ProseMirror par EditorState.create(), qui réinitialise l'état de tous les plugins (pas seulement l'historique
    // qu'elle vise) : le mode suivi (un booléen de plugin, jamais stocké dans le document) repasserait sinon silencieusement à « désactivé » à chaque
    // changement de modèle, y compris en rechargeant le même. Cf. TrackChanges.restoreSuggestModeIfNeeded (js/track-changes.js).
    trackChangesApi.restoreSuggestModeIfNeeded(editor, wasTrackChangesOn);
    editor.view.dom.dataset.headingStyle = getHeadingNumberingStyle();
    // Force un rafraîchissement du NodeView du sommaire : son premier rendu (pendant setContent) a eu lieu avant que headingStyle soit posé
    // ci-dessus.
    editor.view.dispatch(editor.state.tr);
    settleLoadedDocument(html || '');
    // Un document vient d'être posé (ouverture, import, un autre modèle) : le bandeau des polices que le PDF ne peut pas écrire se refait pour lui (js/pdf-font-notice.js).
    if (typeof PdfFontNotice !== 'undefined') PdfFontNotice.documentLoaded();
    // Les titres qu'on y avait repliés reviennent (clearHistory ci-dessus a remis le plugin à zéro) : js/heading-fold.js.
    if (typeof HeadingFold !== 'undefined') HeadingFold.loaded();
  }

  // Montre une autre feuille d'une grille à onglets (js/grid-sheets.js) : le tableau de l'éditeur est remplacé par `html`, celui de la feuille qu'on ouvre, comme le fait le chargement d'un modèle (ni suivi, ni 'update' : rien
  // n'est marqué modifié, le document entier n'a pas changé). L'historique d'Annuler est celui du texte de l'éditeur : celui de la feuille qu'on quitte est mis de côté sous `leaving`, celui de la feuille qu'on ouvre est
  // rendu sous `entering` (s'il défait toujours le même tableau, sinon on repart d'un historique vide). `at` : la position du curseur dans la feuille qu'on ouvre, celle où on l'avait laissé (sans elle, la première case). Rend
  // { html, at } de la feuille quittée : son tableau et la position de son curseur, que GridSheets garde.
  function swapSheet(html, leaving, entering, at) {
    if (!editor) return null;
    const left = { html: sheetHTML(), at: editor.state.selection.anchor };
    HeaderFooterPreview.stashHistory(leaving);
    LoopMarks.reset();
    editor.commands.loadTrackedDocument(html || '');
    HeaderFooterPreview.restoreHistory(entering);
    // Le curseur d'une feuille est celui qu'elle avait : le tableau est le même qu'à la sortie, ses positions aussi. Sans lui il suivrait le remplacement jusqu'en fin de tableau.
    const { state, view } = editor;
    const pos = Math.max(1, Math.min(at || 1, state.doc.content.size));
    view.dispatch(state.tr.setSelection(EditorCore.getTextSelectionClass().near(state.doc.resolve(pos), 1)).setMeta('addToHistory', false).setMeta('preventUpdate', true));
    settleLoadedDocument(html || '');
    GridEditor.refresh();
    return left;
  }

  // Ce que la pose d'un document fait une fois le texte en place : colonnes de tableau, pagination, images en calque, validité des bulles, copie du HTML au repos. `html` : le texte chargé (le verdict des
  // images en calque s'y accroche) ; null après un chargement par morceaux (appendHTML : le texte entier n'est jamais réuni).
  // Trois étapes, dans cet ordre, chacune avec son nom (`kind`) : un chargement d'un bloc les enchaîne (settleLoadedDocument) ; la pose par morceaux d'un gros fichier (js/import-placing.js) rend la main à la
  // page entre deux et dit au voile laquelle est en cours (settleAppendedSteps).
  function settleSteps(html) {
    return [
      { kind: 'tables', run() {
        // Le chargement ne déclenche pas onUpdate (pas de changement réel) : clampOverflowingTables ne tournerait donc pas seule pour un tableau
        // déjà trop large à l'import, d'où l'appel explicite.
        backfillAutoColumnWidths(editor);
        clampOverflowingTables(editor);
      } },
      { kind: 'pages', run() { HeaderFooterPreview.renderPaginationOverlay(); } },
      { kind: 'images', run() {
        const imagesRegridded = HeaderFooterPreview.migrateLegacyImagePositions();
        HeaderFooterPreview.reconcileLayerImagesWithGrid(typeof html === 'string' ? { layoutFresh: !imagesRegridded, verdictOf: html } : { layoutFresh: !imagesRegridded });
        // Vérification immédiate (schéma en cache) puis après rafraîchissement explicite (couvre une table/colonne supprimée entretemps). La passe
        // exacte lit toutes les tables en entier (1,4 M de cases à chaque modèle affiché dans un document de 40 tables de 2 000 lignes) : quand aucune
        // bulle n'est rouge, celle d'il y a moins d'une minute suffit (js/main.js la demande de même à l'ouverture) ; une bulle rouge peut venir d'un
        // schéma périmé (une colonne ajoutée depuis), la passe repart alors comme avant.
        refreshVariableBadgeValidity();
        // L'orange d'un lien qui ne trouve aucune ligne (`var-badge-linkmiss`) ne compte pas : ce n'est pas le signe d'un schéma périmé. Et le schéma relu peut changer la colonne qu'une Référence
        // montre, donc la phrase d'aide de ce lien : le verdict est à relire (readLinkMissesAgain), sans le retirer d'ici là (un schéma qui n'a pas bougé ne doit pas faire clignoter l'orange à
        // chaque ouverture d'un modèle).
        const looksBroken = !!editor.view.dom.querySelector('.var-badge-broken, .var-badge-unlinked:not(.var-badge-linkmiss), .calc-badge-broken, .calc-badge-unlinked, .editor-image-broken');
        GristAPI.refreshSchema(looksBroken ? undefined : { maxAgeMs: SCHEMA_MAX_AGE_MS }).then(refreshVariableBadgeValidity).then(readLinkMissesAgain)
          .catch(e => console.warn('[Editor] refreshSchema pour la validation des #Variable a échoué', e));
        warmDocumentHtml();
      } },
    ];
  }
  function settleLoadedDocument(html) {
    settleSteps(html).forEach((step) => { step.run(); });
  }

  // Un chargement par morceaux (js/import-placing.js) : `setHTML` pose le premier, `appendHTML` chacun des suivants À LA FIN, sans historique ni évènement `update` ; `settleAppended` clôt comme setHTML. Rend
  // le nombre de blocs qu'avait l'éditeur avant ce morceau (là où commence le morceau).
  // `options.dropTrailing` : voir appendTrackedDocument (js/track-changes.js) ; le bloc retiré n'est plus compté dans « le nombre de blocs d'avant ».
  function appendHTML(html, options) {
    if (!editor) return 0;
    const last = editor.state.doc.lastChild;
    const dropped = !!(options && options.dropTrailing && last && last.type.name === 'paragraph' && last.content.size === 0);
    const before = editor.view.dom.children.length - (dropped ? 1 : 0);
    editor.commands.appendTrackedDocument(html || '', options);
    return before;
  }
  function settleAppended() {
    if (!editor) return;
    settleLoadedDocument(null);
  }
  // Les mêmes étapes, une par une : [{ kind, run }] ; l'appelant rend la main à la page entre deux. Rien quand l'éditeur n'est plus là.
  function settleAppendedSteps() {
    return editor ? settleSteps(null) : [];
  }

  // La pagination se refait à l'échelle que la feuille vient de prendre (changement de taille du panneau, de zoom, de page), puis le zoom du contenu se revérifie à l'image suivante :
  // `--pp-content-fix` (EditorCore.settleContentZoom) se règle sur la mise en page du moment, et un moteur qui n'a pas fini de tout redessiner à la nouvelle échelle la laisserait
  // sur l'ancienne - le contenu plus grand que la feuille, un tableau qui dépasse la page, jusqu'au prochain changement de mode. Sans écart, rien ne bouge.
  let contentZoomFrame = 0;
  function recheckContentZoom() {
    const tiptapEl = editor && editor.view && editor.view.dom;
    const container = tiptapEl && tiptapEl.closest ? tiptapEl.closest('#editor-container.a4-preview') : null;
    if (container && EditorCore.settleContentZoom(container, tiptapEl)) {
      HeaderFooterPreview.renderPaginationOverlay();
      GridEditor.refresh();
    }
  }
  function recheckContentZoomNextFrame() {
    if (contentZoomFrame || typeof requestAnimationFrame !== 'function') return;
    contentZoomFrame = requestAnimationFrame(() => {
      contentZoomFrame = 0;
      recheckContentZoom();
    });
  }
  // L'échelle du contenu se revérifie aussi toute seule, toutes les CONTENT_ZOOM_WATCH_MS : chez une personne, sous Firefox (capture du 11/11, un PowerPoint de 57 diapositives tout juste importé), le
  // contenu est passé au carré du zoom de la feuille APRÈS la dernière pagination - les diapositives à 20 % dans une feuille à 45 % - et rien ne relisait l'échelle avant la pagination suivante, des
  // minutes plus tard : quand seul le dessin change d'échelle, ni taille ni réserve ne bougent, aucun observateur ne se réveille. La veille lit deux largeurs (EditorCore.contentZoomIsOff) ; sans écart
  // elle ne touche à rien. Elle se tait pendant qu'un import ou une ouverture pose ses diapositives (le texte peut être masqué, la clôture pagine), page cachée ou éditeur masqué.
  // Deux bornes, parce qu'une correction refait le style et la mise en page de tout le document (des secondes pour 40 000 éléments) : après CONTENT_ZOOM_WATCH_FAILS corrections qui laissent l'écart
  // (un moteur que la correction ne ramène pas), plus rien tant qu'une mesure n'est pas redevenue juste ; et CONTENT_ZOOM_WATCH_PER_MINUTE corrections par minute au plus (un moteur qui change d'avis).
  const CONTENT_ZOOM_WATCH_MS = 2000;
  const CONTENT_ZOOM_WATCH_FAILS = 2;
  const CONTENT_ZOOM_WATCH_PER_MINUTE = 3;
  let contentZoomWatch = 0;
  let contentZoomFails = 0;
  let contentZoomFixedAt = [];
  function watchContentZoom() {
    if (contentZoomWatch) return;
    contentZoomWatch = setInterval(() => {
      const tiptapEl = editor && editor.view && editor.view.dom;
      if (!tiptapEl || document.hidden || ImportPlacing.isPlacing() || !tiptapEl.getClientRects().length) return;
      if (!EditorCore.contentZoomIsOff(tiptapEl)) { contentZoomFails = 0; return; }
      const now = Date.now();
      contentZoomFixedAt = contentZoomFixedAt.filter(at => now - at < 60000);
      if (contentZoomFails >= CONTENT_ZOOM_WATCH_FAILS || contentZoomFixedAt.length >= CONTENT_ZOOM_WATCH_PER_MINUTE) return;
      contentZoomFixedAt.push(now);
      recheckContentZoom();
      if (EditorCore.contentZoomIsOff(tiptapEl)) contentZoomFails += 1;
    }, CONTENT_ZOOM_WATCH_MS);
  }
  function refreshPaginationPreview() {
    HeaderFooterPreview.renderPaginationOverlay();
    HeaderFooterPreview.reconcileLayerImagesWithGrid({ onlyIfPending: true });
    // Les bandeaux d'un tableau (lettres et numéros, posés par-dessus la page à partir de rectangles écran) suivent l'échelle de la feuille : le redimensionnement du panneau
    // les place avant que le zoom ne change, et un changement d'échelle seul ne bouge la taille d'aucun élément observé.
    GridEditor.refresh();
    recheckContentZoomNextFrame();
  }

  function fitTablesToPage() {
    // Colonnes automatiques gelées, puis tableau trop large ramené dans la page (Aperçu A4 seulement : sans page il n'y a pas de limite). Partagé par
    // refreshLayout et par l'Aperçu A4 qu'on rallume (js/main.js:applyA4Preview) : un tableau posé quand la page n'existait pas y rentre aussitôt,
    // sans attendre la frappe suivante.
    if (!editor) return;
    backfillAutoColumnWidths(editor);
    clampOverflowingTables(editor);
  }

  function refreshLayout() {
    // Appelé après un changement de marges de page (js/page-layout.js) et chaque fois que l'éditeur redevient visible
    // (js/main.js:syncEditorVisibilityForMode). Les zones à deux colonnes n'ont rien à recalculer ici : `--layout-left` porte une longueur en mm (cf.
    // js/editor-nodes.js), que le moteur CSS réévalue seul quand le padding de `.tiptap` change. Reste ce que CSS ne sait pas faire : la pagination
    // affichée dépend de la hauteur de contenu d'une page, donc des marges haut et bas, et sans ce recalcul les bandes de couture restaient figées
    // sur la géométrie des marges précédentes. Un modèle chargé pendant que l'éditeur était masqué (Lecture, macro-modèle) n'a pu ni geler ses
    // colonnes automatiques ni ramener un tableau trop large dans la page : ces deux mesures exigent une mise en page réelle.
    if (!editor) return;
    fitTablesToPage();
    // Les images en calque d'un ancien modèle chargé masqué n'ont pas pu recevoir leur position de page (cf.
    // HeaderFooterPreview.migrateLegacyImagePositions) : mesurées ici, une fois les largeurs de colonnes réglées, avec la mise en page que l'éditeur
    // vient de retrouver.
    HeaderFooterPreview.migrateLegacyImagePositions();
    HeaderFooterPreview.settleImportedAnchors();   // les images d'un Word importé qui attendaient une page mesurable
    HeaderFooterPreview.reconcileLayerImagesWithGrid({ onlyIfPending: true });
    HeaderFooterPreview.schedulePaginationRecompute();
    GridEditor.refresh();
  }

  function isTrackChangesOn() {
    return !!editor && !!trackChangesApi && trackChangesApi.isSuggestModeOn(editor.state);
  }

  function setTrackChanges(on) {
    // Allume ou éteint le suivi sans passer par le bouton de la barre : une grille l'éteint à l'ouverture (js/grid-editor.js:setActive).
    if (!editor || !trackChangesApi || isTrackChangesOn() === !!on) return;
    trackChangesApi.toggleSuggestMode(editor);
  }

  // L'option « Suivre la mise en forme » du menu « Édition collaborative » (js/track-changes.js) : éteinte, une mise en forme seule ne laisse aucune suggestion.
  const isFormatTrackingOn = () => TrackChanges.isFormatTracking();
  const setFormatTracking = on => TrackChanges.setFormatTracking(on);

  function selectedColumnsCrossMergedCell() {
    // La ou les colonnes de la sélection sont-elles traversées par une case fusionnée en largeur ? Les supprimer revient à réduire la largeur de
    // cette case et à retirer les autres cases de la colonne ; avec le suivi, le premier changement s'applique tout de suite et le second seulement à
    // l'acceptation. Entre les deux, le tableau n'est plus rectangulaire et prosemirror-tables le « répare » en ajoutant des cases vides : le tableau
    // accepté (ou refusé) n'a plus la forme voulue. La barre du tableau grise donc « Supprimer la colonne » dans ce cas (js/floating-toolbars.js).
    // Ajouter une colonne à travers une case fusionnée se résout proprement.
    if (!editor || !tableTools || !tableTools.isInTable(editor.state)) return false;
    const { map, left, right } = tableTools.selectedRect(editor.state);
    // Chaque ligne, colonne par colonne (cellsInRect, lui, ne rend pas les cases qui commencent avant `left`).
    for (let row = 0; row < map.height; row++) {
      for (let col = left; col < right; col++) {
        const cell = map.findCell(map.map[row * map.width + col]);
        if (cell.left < left || cell.right > right) return true;
      }
    }
    return false;
  }

  function selectedRowsCrossMergedCell() {
    // Même question pour la ou les lignes de la sélection, traversées par une case fusionnée en hauteur (rowspan). Supprimer une ligne réduit la
    // hauteur de cette case et retire les autres cases de la ligne ; avec le suivi, le premier changement s'applique tout de suite et le second
    // seulement à l'acceptation. Mesuré : « Tout refuser » rendait un tableau d'une colonne de trop (prosemirror-tables « répare » le tableau devenu
    // non rectangulaire en ajoutant des cases vides), « Tout accepter » des cases décalées. La barre du tableau grise donc « Supprimer la ligne »
    // dans ce cas (js/floating-toolbars.js). Ajouter une ligne à travers une case fusionnée se résout proprement.
    if (!editor || !tableTools || !tableTools.isInTable(editor.state)) return false;
    const { map, top, bottom } = tableTools.selectedRect(editor.state);
    for (let col = 0; col < map.width; col++) {
      for (let row = top; row < bottom; row++) {
        const cell = map.findCell(map.map[row * map.width + col]);
        if (cell.top < top || cell.bottom > bottom) return true;
      }
    }
    return false;
  }

  function hasPendingTrackedChanges() {
    return !!editor && TrackChanges.hasPendingSuggestions(editor.state);
  }

  // Le nombre de propositions de modification en attente dans le document à l'écran (le volet « Modifications » le compte aussi), pour la colonne `Proposals` du modèle que l'enregistrement écrit (js/main-autosave.js:saveScreenAs).
  function countPendingProposals() {
    return editor ? TrackChanges.countPending(editor.state) : 0;
  }

  // Le même compte pour un TEXTE qui n'est pas dans l'éditeur - le Word que l'import en coulisse range sans rien afficher (js/main-import.js `importQuietly`, consigne GFS 111) : le texte est lu par le schéma de l'éditeur,
  // sans lui être donné (rien ne change à l'écran, ni dans l'historique), puis compté comme le volet « Modifications » le compte. null : l'éditeur n'est pas prêt ou le texte ne se lit pas ; l'appelant se rabat alors sur les métadonnées du suivi.
  function countProposalsInHtml(html) {
    if (!editor || !domParserClass || typeof html !== 'string') return null;
    try {
      return TrackChanges.countPending({ doc: domParserClass.fromSchema(editor.schema).parse(HtmlSanitize.parseInert(html)) });
    } catch (e) {
      return null;
    }
  }

  function readCurrentAuthor() {
    // Qui est devant l'écran, lu une fois (les demandes qui se chevauchent n'en font qu'une). Le nom d'abord demandé ajoute une colonne à la table
    // interne de l'identification (js/grist-api.js) : une personne sans droit sur la structure du document ne l'obtient pas, son adresse suffit
    // alors. Repli anonyme silencieux (null) si l'identification échoue, même convention que js/comments.js.
    if (currentAuthor) return Promise.resolve(currentAuthor);
    if (!currentAuthorRead) {
      currentAuthorRead = (async () => {
        let email = '';
        try { email = await GristAPI.getCurrentUserEmail(); } catch (e) { /* repli anonyme silencieux */ }
        if (!email) { currentAuthorFailedAt = Date.now(); return null; }
        let name = '';
        try { name = await GristAPI.getCurrentUserName(); } catch (e) { /* l'adresse suffit */ }
        currentAuthor = { email, name: name || '' };
        authorListeners.forEach((fn) => { try { fn(); } catch (e) { console.warn('[Editor] écouteur des auteurs en échec', e); } });
        return currentAuthor;
      })();
      const done = () => { currentAuthorRead = null; };
      currentAuthorRead.then(done, done);
    }
    return currentAuthorRead;
  }

  function getSuggestionAuthors(ids) {
    // Les personnes derrière les modifications d'ids donnés : [{ name, email }] (js/track-changes.js:authorsOfSuggestions), pour la barre « Accepter
    // / Refuser ». Une modification que les métadonnées ne connaissent pas est celle de la personne devant l'écran : tant qu'on ne l'a pas lue, la
    // liste ne la compte pas, et sa lecture part (la barre est prévenue par onSuggestionAuthorsChange quand elle arrive).
    const fresh = ids.some(id => !suiviMetadataCache[String(id)]);
    if (fresh && !currentAuthor && !currentAuthorRead && Date.now() - currentAuthorFailedAt > AUTHOR_RETRY_MS) readCurrentAuthor();
    return TrackChanges.authorsOfSuggestions(ids, suiviMetadataCache, currentAuthor);
  }
  function onSuggestionAuthorsChange(fn) {
    if (typeof fn === 'function') authorListeners.push(fn);
  }

  // La liste des modifications en attente (le volet « Modifications ») : TrackChanges.suggestionEntries, avec les personnes et les dates des métadonnées. Une modification que
  // les métadonnées ne connaissent pas est celle de la personne devant l'écran : tant qu'on ne l'a pas lue (`authorPending`), sa lecture part et les écouteurs de
  // onSuggestionAuthorsChange sont prévenus quand elle arrive.
  function getSuggestionEntries() {
    if (!editor) return [];
    const entries = TrackChanges.suggestionEntries(editor.state.doc, suiviMetadataCache, currentAuthor);
    if (entries.some(entry => entry.authorPending) && !currentAuthorRead && Date.now() - currentAuthorFailedAt > AUTHOR_RETRY_MS) readCurrentAuthor();
    return entries;
  }
  // Accepte (`accept` vrai) ou refuse une modification de la liste, avec tout ce qui se résout avec elle, en un seul pas d'historique.
  function resolveSuggestionEntry(entry, accept) {
    return !!editor && !!entry && TrackChanges.resolveIds(editor, entry.ids, accept);
  }
  // Les modifications de plusieurs entrées d'un coup (« Tout accepter de Marie »), en UNE transaction : un seul Annuler.
  function resolveSuggestionEntries(entries, accept) {
    const ids = [];
    entries.forEach(entry => entry.ids.forEach(id => ids.push(id)));
    return !!editor && ids.length > 0 && TrackChanges.resolveIds(editor, ids, accept);
  }
  // Pose le curseur au début d'une modification de la liste et l'amène à l'écran. Le focus reste où il est : le volet garde la main (Suivant, Précédent, Accepter au clavier).
  function revealSuggestion(entry) {
    if (!editor || !entry) return false;
    // L'entrée a pu vieillir depuis que la liste l'a lue (le texte a changé avant son redessin) : sa place se relit.
    const current = getSuggestionEntries().find(other => other.id === entry.id) || entry;
    const { doc } = editor.state;
    const $from = doc.resolve(Math.max(0, Math.min(current.from, doc.content.size)));
    const selection = EditorCore.getTextSelectionClass().near($from, 1);
    editor.view.dispatch(editor.state.tr.setSelection(selection).scrollIntoView());
    EditorCore.scrollToPosition(editor.view, selection.from);
    return true;
  }
  // Va à la modification suivante (`step` 1) ou précédente (-1) de celle où est le curseur, en reprenant de l'autre côté au bout de la liste ; `keep(entry)`, quand il est donné, ne laisse
  // passer que certaines modifications (celles d'une personne). Rend l'entrée atteinte, ou null sans modification.
  function goToSuggestion(step, keep) {
    const entries = getSuggestionEntries().filter(entry => !keep || keep(entry));
    const index = TrackChanges.entryNeighbor(entries, editor.state.selection.from, step);
    if (index === -1) return null;
    revealSuggestion(entries[index]);
    return entries[index];
  }

  async function getSuiviModificationsForSave() {
    // Auteur et horodatage par suggestion en attente (colonne Grist SuiviModifications, cf. suiviMetadataCache plus haut). Appelée juste avant chaque
    // Templates.save() (enregistrement manuel et automatique, js/main.js), jamais séparément : cette colonne ne s'écrit jamais hors du même
    // UpdateRecord que Contenu et DateModif (planning/feature-track-changes.md, fenêtre de risque en cas de conflit). Le nom de la personne devant
    // l'écran ne se lit que quand une modification neuve attend son auteur (il ajoute une colonne à la table d'identification). Le JSON rendu ne
    // garde que les modifications en attente ; la session garde tout ce qu'elle a vu, y compris ce qui est résolu depuis : « Annuler » le ramène avec
    // son auteur.
    if (!editor) return suiviMetadataCache;
    const fresh = Array.from(TrackChanges.collectPendingIds(editor.state)).some(id => !suiviMetadataCache[id]);
    let author = null;
    if (fresh) {
      author = await readCurrentAuthor();
    } else {
      // Aucune modification neuve : l'adresse ne sert à rien ici, mais elle se lit à chaque enregistrement comme avant. GristAPI la garde une fois
      // lue (un seul passage par la table d'identification) et d'autres modules s'appuient sur ce premier passage ; sans lui il viendrait pendant la
      // frappe suivante, au milieu d'un enregistrement automatique (dev-tests/scenarios-autosave-race.js : jamais deux écritures à la fois).
      try { await GristAPI.getCurrentUserEmail(); } catch (e) { /* repli anonyme silencieux */ }
    }
    const saved = TrackChanges.computeMetadata(editor.state, suiviMetadataCache, author);
    suiviMetadataCache = Object.assign({}, suiviMetadataCache, saved);
    return saved;
  }

  return {
    init, loadLibraries, loadedLibraries, markBadgeValidity, refreshLinkState, badgeProblemText, getHTML, prepareHTML, setHTML, swapSheet, appendHTML, settleAppended, settleAppendedSteps, getHeadingNumberingStyle, insertImageAtDefaultSize,
    getHeaderFooterData: HeaderFooterPreview.getHeaderFooterData, setHeaderFooterData: HeaderFooterPreview.setHeaderFooterData,
    exitHeaderFooterModeIfActive: HeaderFooterPreview.exitHeaderFooterModeIfActive,
    // Aperçu A4 rallumé, facteur d'ajustement changé... : la pagination est refaite, et la position des images d'un modèle chargé sans mise en page
    // se relit sur leur grille.
    refreshPaginationPreview,
    refreshLayout, fitTablesToPage, openFootnoteEditorAt, isEditingHeaderFooter: HeaderFooterPreview.isEditingHeaderFooter, isTrackChangesOn, setTrackChanges, isFormatTrackingOn, setFormatTracking,
    hasPendingTrackedChanges, countPendingProposals, countProposalsInHtml, selectedColumnsCrossMergedCell, selectedRowsCrossMergedCell, getSuiviModificationsForSave, getSuggestionAuthors,
    onSuggestionAuthorsChange, getSuggestionEntries, resolveSuggestionEntry, resolveSuggestionEntries, revealSuggestion, goToSuggestion,
  };
})();
