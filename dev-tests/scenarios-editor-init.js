// Suite "editorInit" - ce que `Editor.init` assemble (js/editor.js) : les extensions TipTap dans l'ordre où l'éditeur les range, les nœuds et les
// marques du schéma, les plugins nommés, et les gestes de l'éditeur (mise à jour, presse-papiers). TipTap essaie la dernière extension rangée en
// premier : déplacer une entrée de la liste change l'extension qui reçoit Entrée, Retour arrière ou Suppr, sans qu'aucune autre suite ne le voie.
(function () {
  const cases = [];
  const words = text => text.split(/\s+/).filter(Boolean);
  const editor = () => EditorCore.getEditor();

  // Type (m = marque, n = nœud, e = extension) et nom, dans l'ordre que TipTap leur donne (priorité, puis rang). Une liste ouverte doit voir ↑, ↓ et Tab avant
  // prosemirror-tables : varBadgeSuggestion (« # »), textExpansion (« § »), mentionSuggestion (« @ »), emailPlainText (js/email-plain-text.js) et gridEditor sont de priorité 1000 ; loopSections (la sortie d'une section répétée, Entrée) de priorité 500 juste derrière, avant la touche Entrée de base (« # » dans une case : verify-grid-hash-mouse.mjs).
  const EXTENSIONS = words(`
    m:link n:paragraph e:calcBadgeKeys e:emojiChipKeys e:appValueKeys e:varBadgeSuggestion e:textExpansion e:mentionSuggestion e:emailPlainText e:gridEditor e:loopSections m:insertion m:deletion e:listItemBranchingDeleteKeymap m:textStyle e:taskItemBranchingDeleteKeymap e:editable
    e:clipboardTextSerializer e:commands e:focusEvents e:keymap e:tabindex e:drop e:paste e:delete e:textDirection e:starterKit m:bold n:blockquote
    n:bulletList m:code n:codeBlock e:dropCursor e:gapCursor n:hardBreak n:heading e:undoRedo n:horizontalRule m:italic n:listItem e:listKeymap
    n:orderedList m:strike n:text m:underline e:trailingNode n:doc e:textAlign e:fontFamily e:fontSize e:textColor e:highlightColor m:superscript m:subscript
    e:bulletStyle e:orderedListStyle n:taskList n:taskItem e:taskListStyle e:listKind e:placeholder n:varBadge n:calcBadge n:pageNumberBadge n:smartChip n:tabStop n:mention n:footnoteRef n:crossRef e:inlineMarksCarrier
    m:commentMark m:modification e:suggestChangesBridge e:gridEnter e:conditionalValueKeys e:floatingImageKeys e:behindImageClickThrough
    e:frenchTypography e:linkShortcut e:findReplace n:table n:tableRow n:tableHeader n:tableCell n:twoColumnsColumn n:twoColumnsZone n:callout
    n:conditionalText n:conditionalCheckbox n:conditionalValue e:caption e:lastLineSpacing e:headingFold e:keepNext e:bottomAnchor e:ppTextDirection e:paragraphFormat e:ppWordLayout e:blockAnimation e:characterFormat e:bulletFormat e:typingStyle e:listMarkers e:headingStyles e:anchors e:conditionPick e:crossRefSync n:editorImage n:pageBreak n:loopEnd e:pageSections n:headingNumberingConfig n:toc
    n:slideLink e:slideLinks e:slideCopies e:pageCopies e:slideText n:freeFrame n:freeLine e:freeFrameBehaviour n:slideProps e:slidePropsGuard e:slideThemeDecor e:tabNavigation e:clearHistory e:historyMarkers e:linkedTable e:pivotRows e:headerFooterEscape e:tabIndent
  `);
  const NODES = words(`
    paragraph blockquote bulletList codeBlock hardBreak heading horizontalRule listItem orderedList text doc taskList taskItem varBadge
    calcBadge pageNumberBadge smartChip tabStop mention footnoteRef crossRef table tableRow tableHeader tableCell twoColumnsColumn twoColumnsZone callout
    conditionalText conditionalCheckbox conditionalValue editorImage pageBreak loopEnd headingNumberingConfig toc slideLink freeFrame freeLine slideProps
  `);
  const MARKS = words('link insertion deletion textStyle bold code italic strike underline superscript subscript commentMark modification');
  // Les plugins qui portent un nom, dans l'ordre de l'état de l'éditeur (les autres s'appellent `plugin$`, `plugin$1`...).
  const NAMED_PLUGINS = words(`
    gridEditor$ emailPlainText$ mentionSuggestion$ textExpansionSuggestion$ suggestion$ autolink$ handleClickLink$ handlePasteLink$ loopSections$ pivotRows$ linkedTable$ historyKeepsLinks$ slideThemeDecor$ slideProps$ freeFrameViews$ freeFrameFlow$ ppFrameMulti$ frameSleep$ freeFrame$ slideText$ pageCopies$ slideCopies$ slideLinks$ pageSections$ crossRefs$ conditionPick$ anchors$ headingStyles$ listMarkers$ typingStyle$ ppLineCut$ bottomAnchorMark$ headingFold$ lastLineSpacing$ captionPlaceholder$ conditionalTextAfter$ tableColumnResizing$ selectingCells$
    ppFindReplace$ linkExitAfterPaste$ behindImageClickThrough$ floatingImageKeep$ conditionalValueInput$ @handlewithcare/prosemirror-suggest-changes$
    tiptap__placeholder$ trailingNode$ history$ codeBlockVSCodeHandler$ textDirection$ tiptapPaste$ tiptapDrop$ tabindex$ clearDocument$ focusEvents$
    clipboardTextSerializer$ editable$ tabIndent$ headerFooterEscape$
  `);
  const PLUGIN_COUNT = 212; // dont deux des titres repliables (js/heading-fold.js : le clavier que TipTap pose pour toute extension et `headingFold$`, l'état du repli et ses décorations), deux de la dernière ligne justifiée (js/last-line-spacing.js : son clavier et `lastLineSpacing$`), deux de la mise en page « comme Word » (js/word-layout.js : le clavier que TipTap pose pour toute extension, qui n'a que des attributs, et `ppLineCut$`, les espaceurs de la coupure à la ligne), dont un de « En bas de la page » (js/bottom-anchor.js : `bottomAnchorMark$`, la marque que la pagination lit sur les blocs à vue de nœud), dont deux du tableau croisé de la grille (js/pivot-editor.js : le clavier que TipTap pose pour toute extension, et `pivotRows$`, les décorations de la ligne qui le porte), dont un de l'animation d'un élément du texte (js/block-anim.js : le clavier que TipTap pose pour l'extension, qui n'a que des attributs), dont dont deux de la typographie française à la frappe (js/french-typography.js : le clavier que TipTap pose pour toute extension, et ses règles de saisie, `InputRule`), dont deux de l'historique des gestes de la page (js/history-markers.js : le clavier que TipTap pose pour toute extension, et `historyKeepsLinks$`, qui défend à l'extension Link de refaire un lien sur le texte que Ctrl + Z ou Ctrl + Y rend), un de « Texte de droite à gauche » (js/text-direction.js : de même), un de « Paragraphe… » (js/paragraph-format.js : de même), un de « Caractère… » (js/character-format.js : de même), un de « Puce… » (js/bullet-format.js : de même), deux d'emailPlainText (js/email-plain-text.js), un plugin de clavier par marque d'exposant et d'indice (js/script-marks.js), un du clavier de la puce « Smiley » (js/emoji-chip.js : Entrée met le focus dans sa grille),
  // deux du tableau lié (js/linked-table.js : le clavier que TipTap pose pour toute extension, et `linkedTable$`, le garde-fou et le repère), trois des diapositives liées
  // (js/slide-links.js : le clavier de son nœud, celui de son extension et `slideLinks$`, le garde-fou et le repère), deux des copies de diapositive qui suivent leur source dans un document (js/slide-copies.js : le clavier de son extension
  // et `slideCopies$`, le verrou et le trait d'accent), deux des diapositives d'une page de document et de leur source (js/page-copies.js : le clavier de son extension, Retour arrière et Suppr contre le repère d'une page, et `pageCopies$`, le
  // verrou et la protection des repères), deux du texte des diapositives (js/slides-entry.js : le clavier de son extension
  // et `slideText$`, qui pose les tailles du texte neuf), quatre des cadres de texte libres et des lignes (js/free-frame.js : le clavier du nœud du cadre, celui du nœud de la ligne, celui de l'extension et `freeFrame$` : le contour du cadre
  // actif, le collage, les touches et le rangement), trois du repère de transition d'une diapositive (js/slide-props.js : le clavier de son nœud, celui de son extension et `slideProps$` : le
  // rangement, Retour arrière et le collage), deux du décor commun d'une présentation (js/slide-theme.js : le clavier de son extension et `slideThemeDecor$`, qui pose en décoration le bandeau, le logo, le numéro et le pied de chaque diapositive),
  // trois de plus dans l'extension du comportement des cadres (`freeFrameViews$`, js/free-frame.js : les vues de diapositive qui se refont après un changement du texte ; `freeFrameFlow$`, js/free-frame.js : la classe `pp-ff-flow` du texte de la diapositive tant qu'un cadre est derrière le texte ; `ppFrameMulti$`, js/frame-multi.js : plusieurs objets à la fois, les repères et les groupes),
  // un du porteur des marques des nœuds en ligne
  // (js/editor-nodes.js : `inlineMarksCarrier`, qui n'a que ce clavier), un du bloc de texte conditionnel (js/editor-nodes.js : `conditionalTextAfter$`, le clic dans la place libre derrière un bloc
  // qui finit sa case), deux des signets (js/anchors.js : ce clavier et `anchors$`, les drapeaux et la correction des doublons), un du choix de la condition seule d'un objet à condition (js/condition-pick.js : `conditionPick$`, la décoration de l'objet, la copie, les touches et le collage de la condition),
  // un des cadres endormis (`frameSleep$`, js/frame-sleep.js : le réveil avant que la sélection soit écrite, rangé avec le comportement des cadres) ; trois de la section répétée d'une boucle (js/editor-nodes.js : le clavier du nœud `loopEnd`, la marque « Fin de la section » ; js/loop-sections.js : le clavier de son extension et `loopSections$`, qui pose en décoration le repère de chaque section),
  // deux de la vue des pages de sens différents (js/page-section-view.js : le clavier de son extension et `pageSections$`, qui pose les décorations des pages étroites et la classe de la feuille),
  // deux du style de frappe des cases vides (js/typing-style.js : le clavier de son extension et `typingStyle$`, qui rend les marques en attente au curseur et la frappe sur des cases sélectionnées),
  // deux des ronds et des numéros de liste qui suivent leur texte (js/list-markers.js : le clavier de son extension et `listMarkers$`, qui pose la couleur et la taille de la puce de chaque point en décoration),
  // deux du style d'un niveau de titre (js/heading-styles.js : le clavier de son extension et `headingStyles$`, qui pose en décoration l'aspect de chaque titre d'un niveau à style),
  // trois de la pastille « @ » (js/mention.js : le clavier de son nœud, celui de son extension et `mentionSuggestion$`) et trois de la tabulation (js/tab-indent.js : le clavier de son
  // nœud, celui de son extension et `tabIndent$`, qui change en nœud les tabulations brutes ; l'extension est de priorité 1, rangée en dernier : ses touches passent après toutes les autres),
  // deux de la sortie de l'en-tête et du pied par Échap (js/header-footer-preview.js : le clavier que TipTap pose pour toute extension, et `headerFooterEscape$` ; de priorité 1 aussi, rangée AVANT la
  // tabulation dans la liste : ses touches passent après celles de la tabulation, qui arme sa sortie, « Échap puis Tab », avant que le mode ne se referme) ;
  // un de la puce, du numéro ou de la case à chaque ligne (js/list-kind.js : le clavier de son extension, Ctrl+Maj+7, 8 et 9, qui changent la ligne du curseur ; rangée juste après le style des cases, essayée avant les listes),
  // un de la case à cocher qui porte des sous-cases (js/editor.js : `TaskItem` imbriquable, `taskItemBranchingDeleteKeymap` : Suppr en fin de case devant une sous-liste qui se ramifie, comme `listItemBranchingDeleteKeymap` pour les puces),
  // un de la sortie du lien après un collage (js/link-dialog.js : `linkExitAfterPaste$`, rangé avec le raccourci Ctrl+K dans l'extension `linkShortcut`),
  // un de la valeur d'une app (js/app-values.js : le clavier de son extension `appValueKeys`, Entrée sur la puce « Valeur d'une app » met le clavier dans le champ du nom de sa barre) et cinq des renvois (js/cross-refs.js : l'extension `crossRefSync` et son plugin `crossRefs$` ; js/editor-nodes.js : le nœud `crossRef` ; et le clavier que TipTap pose pour chaque extension),
  // les plugins vont dans l'ordre inverse des extensions
  // (la dernière rangée, `mentionSuggestion$`, reçoit les touches avant `textExpansionSuggestion$` puis `suggestion$`, la liste « # »)

  // Premier écart entre deux listes, pour un message qui dit où chercher.
  function firstDifference(actual, expected) {
    const length = Math.max(actual.length, expected.length);
    for (let i = 0; i < length; i++) if (actual[i] !== expected[i]) return `rang ${i} : ${actual[i]} au lieu de ${expected[i]}`;
    return '';
  }

  cases.push({
    id: 'editor_init_extensions_keep_their_order',
    description: 'les extensions de l\'éditeur sont rangées dans le même ordre : une entrée déplacée change celle qui reçoit Entrée, Retour arrière ou Suppr',
    run: () => {
      const actual = editor().extensionManager.extensions.map(extension => extension.type[0] + ':' + extension.name);
      const diff = firstDifference(actual, EXTENSIONS);
      return { pass: !diff, notes: diff || actual.length + ' extensions' };
    },
  });

  cases.push({
    id: 'editor_init_schema_and_plugins_follow_the_extensions',
    description: 'le schéma (nœuds, marques) et les plugins nommés de l\'état suivent l\'ordre des extensions',
    run: () => {
      const ed = editor();
      const named = ed.state.plugins.map(plugin => plugin.key).filter(key => !/^plugin\$\d*$/.test(key));
      const diffs = [
        firstDifference(Object.keys(ed.schema.nodes), NODES) && 'nœuds ' + firstDifference(Object.keys(ed.schema.nodes), NODES),
        firstDifference(Object.keys(ed.schema.marks), MARKS) && 'marques ' + firstDifference(Object.keys(ed.schema.marks), MARKS),
        firstDifference(named, NAMED_PLUGINS) && 'plugins ' + firstDifference(named, NAMED_PLUGINS),
        ed.state.plugins.length !== PLUGIN_COUNT && `${ed.state.plugins.length} plugins au lieu de ${PLUGIN_COUNT}`,
      ].filter(Boolean);
      return { pass: diffs.length === 0, notes: diffs.join(' ; ') || 'schéma et plugins conformes' };
    },
  });

  cases.push({
    id: 'editor_init_update_refreshes_the_page_view',
    description: 'une modification du texte recalcule la pagination et ce que la zone d\'en-tête ou de pied ouverte a de trop (trait et note de dépassement), puis les largeurs de colonnes (onUpdate)',
    run: () => {
      const calls = { pagination: 0, zones: 0 };
      // La modification du texte demande le calcul « après une modification » (schedulePaginationAfterEdit : abrégé quand la lettre ne change la hauteur d'aucun bloc, voir `typingCost`) ; schedulePaginationRecompute
      // est le calcul complet que demandent les autres gestes. L'un ou l'autre compte ici.
      const { schedulePaginationRecompute, schedulePaginationAfterEdit, scheduleZoneCheck } = HeaderFooterPreview;
      HeaderFooterPreview.schedulePaginationRecompute = () => { calls.pagination++; };
      HeaderFooterPreview.schedulePaginationAfterEdit = () => { calls.pagination++; };
      HeaderFooterPreview.scheduleZoneCheck = () => { calls.zones++; };
      try {
        editor().commands.setContent('<p>Bonjour</p>');
        calls.pagination = 0;
        calls.zones = 0;
        editor().commands.insertContent('!');
      } finally {
        HeaderFooterPreview.schedulePaginationRecompute = schedulePaginationRecompute;
        HeaderFooterPreview.schedulePaginationAfterEdit = schedulePaginationAfterEdit;
        HeaderFooterPreview.scheduleZoneCheck = scheduleZoneCheck;
      }
      return { pass: calls.pagination >= 1 && calls.zones >= 1, notes: JSON.stringify(calls) };
    },
  });

  cases.push({
    id: 'editor_init_clipboard_props',
    description: 'le presse-papiers : texte copié d\'une sélection (une ligne par paragraphe : copiedPlainText ; les cas sont ceux de plainTextPaste), HTML copié (un bloc vide garde son retour : clipboardHtmlSerializer), tableau de tableur nettoyé et préféré à son image, collage de texte brut en paragraphes lignes vides comprises (plainTextToSlice ; ses cas sont ceux de plainTextPaste)',
    run: () => {
      const ed = editor();
      const props = ed.options.editorProps;
      ed.commands.setContent('<p>Bonjour le monde</p>');
      const slice = ed.state.doc.slice(1, 8);
      const sheetHtml = '<meta name="generator" content="Sheets"><table><tbody><tr><td>a</td><td>b</td></tr></tbody></table>';
      const prevented = [];
      const clipboard = (items, getData) => ({ clipboardData: { items, getData: getData || (() => '') }, preventDefault: () => prevented.push(true) });
      const textOnly = props.handlePaste(null, clipboard([{ kind: 'string', type: 'text/plain' }]));
      const imageWithoutFile = props.handlePaste(null, clipboard([{ kind: 'file', type: 'image/png', getAsFile: () => null }]));
      const sheetWithImage = props.handlePaste(null, clipboard([{ kind: 'file', type: 'image/png', getAsFile: () => new Blob(['x'], { type: 'image/png' }) }],
        type => (type === 'text/html' ? sheetHtml : '')));
      const cleaned = props.transformPastedHTML(sheetHtml);
      const checks = {
        keys: Object.keys(props).sort().join(',') === 'clipboardSerializer,clipboardTextParser,clipboardTextSerializer,handlePaste,transformPastedHTML',
        // Le HTML copié : un bloc de texte vide garde son retour à la ligne (`<p><br></p>`), un bloc qui a du texte est celui du schéma, sans rien de plus.
        htmlSerializer: (() => {
          const doc = document.implementation.createHTMLDocument('');
          const node = ed.schema.nodeFromJSON({ type: 'doc', content: [{ type: 'paragraph' }, { type: 'paragraph', content: [{ type: 'text', text: 'a' }] }] });
          const box = doc.createElement('div');
          box.appendChild(props.clipboardSerializer.serializeFragment(node.content, { document: doc }));
          return box.innerHTML === '<p><br></p><p>a</p>';
        })(),
        serializer: TableSelect.clipboardText(slice) === null && props.clipboardTextSerializer(slice) === 'Bonjour',
        cleaned: cleaned !== sheetHtml && cleaned === GridTable.cleanPastedDocumentHtml(sheetHtml) && props.transformPastedHTML('<p>texte</p>') === '<p>texte</p>',
        textOnly: textOnly === false,
        // Un texte brut : une ligne, un paragraphe, les lignes vides comprises ; la main rendue à ProseMirror (null) dans une grille et dans un e-mail.
        plainText: (() => { const parsed = props.clipboardTextParser('a\r\n\r\nb', ed.state.doc.resolve(1), false, ed.view); return !!parsed && parsed.content.childCount === 3 && parsed.content.child(1).childCount === 0; })(),
        imageWithoutFile: imageWithoutFile === false,
        sheetBeatsImage: sheetWithImage === false,
        nothingPrevented: prevented.length === 0,
      };
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify(checks) };
    },
  });

  // `Editor.setHTML` remet l'historique à zéro par `clearHistory` (js/editor-nodes.js) : EditorState.create relance l'`init` de chaque plugin, et celui de prosemirror-tables refait la fonction de la vue de nœud
  // du tableau. ProseMirror compare ces fonctions par identité : à la moindre différence il détruit toute la vue du document pour la reconstruire, ce qui doublait la construction du texte à chaque modèle ouvert
  // (0,5 s pour une présentation de 39 diapositives, et la mise en page de la première construction jetée avec elle). Le texte chargé n'est construit qu'une fois et les vues de nœud gardent leur fonction.
  cases.push({
    id: 'editor_init_set_html_builds_the_document_view_once',
    description: 'charger un texte (Editor.setHTML) ne reconstruit pas la vue : aucun bloc posé par le chargement n\'est retiré par lui-même, les vues de nœud des plugins gardent leur fonction, et l\'historique est bien remis à zéro',
    run: () => {
      const ed = editor();
      const html = Array.from({ length: 12 }, (_, i) => '<p>Paragraphe ' + i + '</p>').join('');
      Editor.setHTML('<p>Avant</p>', null);
      ed.commands.insertContent('x');
      const canUndoBefore = ed.can().undo();
      const viewsBefore = Object.assign({}, ed.view.nodeViews);
      const observer = new MutationObserver(() => {});
      observer.observe(ed.view.dom, { childList: true, subtree: true });
      let records;
      try {
        Editor.setHTML(html, null);
      } finally {
        records = observer.takeRecords();
        observer.disconnect();
      }
      const added = new Set();
      records.forEach(record => record.addedNodes.forEach(node => added.add(node)));
      const builtThenRemoved = records.reduce((count, record) => count + Array.from(record.removedNodes).filter(node => added.has(node)).length, 0);
      const viewsAfter = ed.view.nodeViews;
      const sameViews = Object.keys(viewsAfter).length === Object.keys(viewsBefore).length && Object.keys(viewsBefore).every(name => viewsAfter[name] === viewsBefore[name]);
      const canUndoAfter = ed.can().undo();
      const rendered = ed.view.dom.querySelectorAll('p').length;
      return {
        pass: canUndoBefore && !canUndoAfter && builtThenRemoved === 0 && sameViews && added.size > 0 && rendered === 12,
        notes: JSON.stringify({ canUndoBefore, canUndoAfter, added: added.size, builtThenRemoved, sameViews, rendered }),
      };
    },
  });

  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.editorInit = cases;
})();
