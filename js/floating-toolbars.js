// Barres flottantes contextuelles : couleur et surlignage, tableau, image, variable, modification suivie. Chacune ferme sur la référence de l'éditeur
// posée une fois par setEditor() (Editor.init()) : câblées une seule fois, leurs gestionnaires doivent retrouver l'éditeur bien après leur mise en
// place, contrairement aux fabriques de nœuds (js/editor-nodes.js).
const FloatingToolbars = (function () {
  let editor = null;
  function setEditor(ed) { editor = ed; }

  // Le nœud sélectionné s'il est de ce type. Duck-typing sur `.node` : une NodeSelection réelle échoue `instanceof` (deux exemplaires du module
  // prosemirror-state), et editor.isActive() reste vrai pour un simple texte sélectionné à travers le nœud.
  function selectedNode(typeName) {
    const node = editor.state.selection.node;
    return (node && node.type && node.type.name === typeName) ? node : null;
  }

  // Les listes « Date » et « Heure » d'une barre montrent ce que le document écrira : « 12/09/2026 » ou « 09/12/2026 », « 23 h 30 » ou « 11:30 PM » (VariableFormat.presetLabel, timeLabel). Elles suivent le format
  // régional du document (js/format-locale.js), pas celle de l'interface : le document peut dire la sienne une fois la barre construite (ses réglages arrivent de Grist après le départ, ou la personne change son
  // choix dans Réglages). Une barre construite pour une langue qui n'est plus la bonne refait donc ses listes avant de s'afficher (refreshWritingLists), sans toucher à ce qui est choisi.
  const datePresetOptionsHtml = () => VariableFormat.DATE_PRESETS.map(p => `<option value="${p.key}">${VariableFormat.presetLabel(p)}</option>`).join('');
  const timeOptionsHtml = withNone => (withNone ? `<option value="">${I18n.t('varFmt.timeNone')}</option>` : '')
    + VariableFormat.timeChoices().map(t => `<option value="${t.key}">${VariableFormat.timeLabel(t)}</option>`).join('');
  // La liste « Région » de la barre d'une bulle : « Document » (la bulle suit le réglage du document), puis chaque région par son pays (« Belgique », « Royaume-Uni ») : la barre d'un nombre tient sur une ligne
  // à 700 px, il n'y a pas la place d'un nom entier ; le nom entier et ce que la région écrit sont dans l'info-bulle de la liste (syncRegion).
  const regionOptionsHtml = () => `<option value="">${I18n.t('varFmt.region.document')}</option>`
    + VariableFormat.REGIONS.map(region => `<option value="${region.locale}">${I18n.t('varFmt.region.country.' + region.locale.slice(3))}</option>`).join('');
  const chipDateOptionsHtml = () => VariableFormat.chipDateChoices().map(p => `<option value="${p.key}">${VariableFormat.presetLabel(p)}</option>`).join('');
  function refreshWritingLists(panel) {
    const locale = VariableFormat.formatLocale();
    if (!panel || !panel.el || panel.el.dataset.formatLocale === locale) return;
    panel.el.dataset.formatLocale = locale;
    const lists = [['select[data-role="date-preset"]', datePresetOptionsHtml], ['select[data-role="date-time"]', () => timeOptionsHtml(true)],
      ['select[data-role="chip-time"]', () => timeOptionsHtml(false)], ['select[data-role="chip-date"]', chipDateOptionsHtml]];
    lists.forEach(([selector, html]) => {
      const select = panel.el.querySelector(selector);
      if (!select) return;
      const kept = select.value;
      Dom.setMarkup(select, html());
      select.value = kept;
    });
  }

  // Les contrôles d'une barre, retrouvés par leur data-action ou leur sélecteur.
  function controlsOf(panel) {
    const button = action => panel.el.querySelector(`button[data-action="${action}"]`);
    return {
      button,
      refreshWritingLists() { refreshWritingLists(panel); },
      setActive(action, active) {
        const btn = button(action);
        if (btn) btn.classList.toggle('is-active', !!active);
      },
      // aria-disabled plutôt que disabled : un <button disabled> ne reçoit plus le survol, son info-bulle (qui dit pourquoi il est grisé) ne
      // s'afficherait pas.
      // `reasonKey` : la clé du texte de la raison (js/i18n.js) ; elle reste en attribut tant que le bouton est grisé, et la bulle de l'icône (js/lock-bar-causes.js) y lit son constat.
      setDisabled(action, disabled, title, reasonKey) {
        const btn = button(action);
        if (!btn) return;
        btn.classList.toggle('is-disabled', !!disabled);
        btn.setAttribute('aria-disabled', disabled ? 'true' : 'false');
        btn.title = title;
        if (disabled && reasonKey) btn.setAttribute('data-pp-bar-reason', reasonKey);
        else btn.removeAttribute('data-pp-bar-reason');
      },
      field: selector => panel.el.querySelector(selector),
      // Un champ qu'on est en train de saisir garde sa valeur.
      setField(selector, value) {
        const field = panel.el.querySelector(selector);
        if (field && document.activeElement !== field) field.value = value;
      },
    };
  }

  // Applique à toutes les cellules touchées par la sélection (CellSelection reconnue par duck-typing sur `forEachCell`, pas un instanceof).
  function setCellsBackground(nodeEditor, color, extra) {
    const { state, view } = nodeEditor;
    const { selection } = state;
    const set = Object.assign({ backgroundColor: color }, extra);
    if (typeof selection.forEachCell === 'function') {
      const tr = state.tr;
      selection.forEachCell((cell, pos) => {
        tr.setNodeMarkup(pos, undefined, Object.assign({}, cell.attrs, set));
      });
      view.dispatch(tr);
      return;
    }
    nodeEditor.chain().updateAttributes('tableCell', set).updateAttributes('tableHeader', set).run();
  }

  // Le motif de fond (js/cell-pattern.js) des cases touchées : `spec` = { kind, ink } (`ink` nul : la couleur qui se lit sur le fond de CHAQUE case, `CellPattern.autoInk`), ou null pour le retirer.
  // Une seule transaction, un seul Annuler ; la couleur de fond de la case ne bouge pas (le motif se pose par-dessus).
  function setCellsPattern(nodeEditor, spec) {
    const { state, view } = nodeEditor;
    const { selection } = state;
    const patternFor = attrs => (spec ? { kind: spec.kind, ink: spec.ink || CellPattern.autoInk(ColorMath.parseCss(attrs.backgroundColor)) } : null);
    if (typeof selection.forEachCell === 'function') {
      const tr = state.tr;
      selection.forEachCell((cell, pos) => {
        tr.setNodeMarkup(pos, undefined, Object.assign({}, cell.attrs, { fillPattern: patternFor(cell.attrs) }));
      });
      view.dispatch(tr);
      return;
    }
    ['tableCell', 'tableHeader'].forEach((name) => {
      const attrs = nodeEditor.getAttributes(name);
      nodeEditor.chain().updateAttributes(name, { fillPattern: patternFor(attrs) }).run();
    });
  }
  // Le motif de la case du curseur (ou de la première case choisie), ou null.
  function currentCellPattern(nodeEditor) {
    return nodeEditor.getAttributes('tableCell').fillPattern || nodeEditor.getAttributes('tableHeader').fillPattern || null;
  }

  // Menu de couleur partagé entre police, surlignage et fond de cellule (la palette, les couleurs gardées et le pied « Personnalisé… » / « aucune »
  // sont à js/color-palette.js). `onPick`/`onNone` reçoivent une chaîne déjà focus+sélection restaurée et ne doivent jamais appeler .run() eux-mêmes ;
  // `current` rend la couleur du moment, marquée dans la palette.
  function createColorDropdown({ noneKey, onPick, onNone, withSavedSelection, current, tail, onAction }) {
    const apply = fn => { withSavedSelection(fn); EditorCore.closeDropdownPanel(); };
    return ColorPalette.createMenu({
      className: 'v2-color-dropdown',
      noneKey,
      current,
      tail,
      onAction,
      onPick: color => apply(chain => onPick(chain, color)),
      onNone: () => apply(chain => onNone(chain)),
    });
  }

  // Menu « Bordures » d'une grille ou d'un tableau de document (css/grid.css) : une rangée de réglages en icônes, puis la couleur du stylo - le menu de
  // couleur ci-dessus, réduit à deux rangées de la palette (les gris et les tons foncés, ceux d'un trait) pour tenir sous la bande de la barre dans un
  // petit panneau, sans refermer le menu au choix d'une couleur (la fenêtre « Personnalisé… » le rouvre en se fermant) - et, tout en bas, la ligne à
  // cocher « Quadrillage » (montré ou masqué en Lecture et dans les exports, sans refermer le menu non plus : la coche répond). La couleur du trait a trois
  // choix en plus des nuances : « Personnalisé… » et « Par défaut » (le trait fin gris) au pied, « Transparent » à droite de son titre (pas de trait : le réglage
  // suivant n'efface que le côté qu'il vise, là où « Aucune bordure » les efface tous). `onPreset(preset)`, `onPen(color | null)`, `onTransparent()` et
  // `onGridLines()` et `onPadding(level)` ne touchent pas à l'éditeur eux-mêmes.
  function createBordersDropdown(presets, { onPreset, onPen, onTransparent, onGridLines, onPadding, current, afterRender }) {
    const buttons = presets.map(([preset, icon, title]) => `<button data-action="borders:${preset}" title="${title}" aria-label="${title}">${Icons.svg(icon)}</button>`).join('');
    const gridLines = '<div class="v2-borders-gridlines">'
      + `<button type="button" class="v2-hover-row v2-hover-row-check" data-action="gridlines" role="checkbox" aria-checked="true" title="${I18n.t('table.gridLinesTip')}">`
      + `<span><span class="v2-borders-gridlines-name">${I18n.t('table.gridLines')}</span><small>${I18n.t('table.gridLinesHint')}</small></span></button>`
      + '</div>';
    // Les marges internes des cases (js/cell-padding.js) : à droite de « Quadrillage », sur la même hauteur (le menu ne grandit pas : il tient sous la bande de la barre d'une grille), trois boutons côte à côte dont celui
    // du tableau est enfoncé ; un appui règle tout le tableau (une transaction, un Annuler) sans refermer le menu, comme la coche du quadrillage.
    const padding = `<div class="v2-borders-padding" role="group" aria-label="${I18n.t('table.padding')}" title="${I18n.t('table.paddingTip')}">`
      + `<span class="v2-borders-padding-name">${I18n.t('table.padding')}</span>`
      + '<span class="v2-borders-padding-choices">'
      + CellPadding.LEVELS.map(level => `<button type="button" data-action="padding:${level}" aria-pressed="false" title="${I18n.t(CellPadding.LEVEL_TIP_KEYS[level])}">${I18n.t(CellPadding.LEVEL_KEYS[level])}</button>`).join('')
      + '</span></div>';
    // « Transparent » : à droite de « Couleur du trait », sur la même ligne, pour que le menu ne grandisse ni en hauteur (il tient sous la bande de la barre d'une
    // grille) ni en largeur (le pied n'a pas la place d'un troisième bouton dans la colonne de la palette).
    const transparent = `<button type="button" data-action="pen-transparent" aria-pressed="false" title="${I18n.t('table.bordersTransparentTip')}">${Icons.svg('transparent')}<span>${I18n.t('colorDropdown.transparent')}</span></button>`;
    return ColorPalette.createMenu({
      className: 'v2-color-dropdown v2-borders-dropdown',
      head: '<div class="v2-borders-presets">' + buttons + '</div>'
        + `<div class="v2-borders-pen"><span>${I18n.t('table.bordersPen')}</span>${transparent}</div>`,
      tail: '<div class="v2-borders-foot">' + gridLines + padding + '</div>',
      rows: [0, 1],
      pickAction: 'pen',
      customAction: 'pen-custom',
      noneAction: 'pen-auto',
      noneKey: 'colorDropdown.noneDefault',
      markNone: true,
      transparentAction: 'pen-transparent',
      reopenAfterCustom: true,
      current,
      afterRender,
      onPick: color => onPen(color),
      onNone: () => onPen(null),
      onTransparent: () => onTransparent(),
      onAction: (action) => {
        if (action.indexOf('borders:') === 0) onPreset(action.slice('borders:'.length));
        else if (action === 'gridlines') onGridLines();
        else if (action.indexOf('padding:') === 0) onPadding(action.slice('padding:'.length));
      },
    });
  }

  // Couleur de police / surlignage : bouton "appliquer" (réapplique la dernière couleur choisie) + bouton chevron séparé (menu de nuances).
  function wireColorPickers() {
    const { captureSelection, withSavedSelection } = EditorCore.createSelectionPreserver();
    // « Aucune couleur » n'est jamais mémorisée comme dernier choix : un clic rapide sur l'icône doit toujours appliquer une vraie couleur.
    let lastTextColor = ColorPalette.DEFAULT_TEXT;
    let lastHighlightColor = ColorPalette.DEFAULT_HIGHLIGHT;
    const wireQuickApply = (id, fn) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.addEventListener('mousedown', (event) => { event.preventDefault(); captureSelection(); withSavedSelection(fn); });
    };

    const textColorPanel = createColorDropdown({
      noneKey: 'colorDropdown.noneDefault',
      withSavedSelection,
      current: () => editor.getAttributes('textStyle').color || null,
      onPick: (chain, color) => { lastTextColor = color; chain.setTextColor(color); EditorCore.setColorIcon('v2-text-color-icon', color); StateStyle.noteTextColor(color); },
      onNone: (chain) => { chain.unsetTextColor(); EditorCore.setColorIcon('v2-text-color-icon', null); },
    });
    wireQuickApply('v2-btn-text-color', (chain) => { chain.setTextColor(lastTextColor); StateStyle.noteTextColor(lastTextColor); });
    EditorCore.wireDropdownButton(document.getElementById('v2-btn-text-color-caret'), textColorPanel, captureSelection);

    const highlightPanel = createColorDropdown({
      noneKey: 'colorDropdown.none',
      withSavedSelection,
      current: () => editor.getAttributes('textStyle').backgroundColor || null,
      onPick: (chain, color) => { lastHighlightColor = color; chain.setHighlight(color); EditorCore.setColorIcon('v2-highlight-icon', color); },
      onNone: (chain) => { chain.unsetHighlight(); EditorCore.setColorIcon('v2-highlight-icon', null); },
    });
    wireQuickApply('v2-btn-highlight', chain => chain.setHighlight(lastHighlightColor));
    EditorCore.wireDropdownButton(document.getElementById('v2-btn-highlight-caret'), highlightPanel, captureSelection);
  }

  // Avec le suivi, « Supprimer la colonne » n'est pas possible à travers une case fusionnée (cf. Editor.selectedColumnsCrossMergedCell).
  function columnDeleteBlocked() {
    return Editor.isTrackChangesOn() && Editor.selectedColumnsCrossMergedCell();
  }
  // Idem pour « Supprimer la ligne » à travers une case fusionnée en hauteur (cf. Editor.selectedRowsCrossMergedCell).
  function rowDeleteBlocked() {
    return Editor.isTrackChangesOn() && Editor.selectedRowsCrossMergedCell();
  }

  // Dans un en-tête ou un pied de page ouvert, la pastille « Terminer » est collée en haut du plan de travail, juste au-dessus de la zone : une barre posée au-dessus d'un
  // tableau ou d'une image de la zone la recouvrirait (la barre du tableau qu'on vient d'insérer cachait « Terminer »). Elle passe dessous quand elle n'aurait pas la place
  // entre le haut de la fenêtre et la pastille : c'est le `padding` du retournement de floating-ui. Relu à chaque calcul de position, la pastille suit le défilement.
  // La barre de l'IMAGE est la plus large (635 px depuis « Pivoter » et « Rogner » du 09/11, presque tout le panneau de Grist à 700 px) : posée au-dessus d'une image tout en haut du document, elle se
  // posait SUR la barre du haut de la page, sur la rangée du bouton « Édition collaborative », et le clic y tombait sur « Texte alternatif… ». Elle passe donc SOUS l'image quand elle n'a pas la place entre
  // la dernière rangée de boutons de cette barre (`topBar` : le bas du plus bas de ses boutons, sans la marge de son cadre) et l'image. Les autres barres, plus étroites, gardent leur place : leur bulle ou leur tableau
  // d'au-dessus ne cache pas la ligne d'en dessous.
  const topBarRowsBottom = () => {
    const top = document.getElementById('toolbar-top');
    let bottom = 0;
    // Panneau replié (js/bar-fold.js) : ses boutons gardent leur boîte mais ne sont plus à l'écran, la barre de l'image n'a plus rien à éviter.
    if (top && !document.body.classList.contains('pp-bar-folded')) top.querySelectorAll('button, select, input').forEach((el) => { if (el.getClientRects().length && !el.closest('.v2-hover-flyout')) bottom = Math.max(bottom, el.getBoundingClientRect().bottom); });
    return bottom ? bottom + 4 : 0;
  };
  const zonePillClearance = (topBar) => {
    const pill = document.getElementById('v2-hf-pill');
    const below = Math.max(pill ? pill.getBoundingClientRect().bottom + 6 : 0, topBar ? topBarRowsBottom() : 0);
    return below > 0 ? { padding: { top: below } } : undefined;
  };
  // Les options d'une barre posée sur un élément du document : la grille garde les siennes (hors de ses bandeaux), une zone ouverte ne cache pas sa pastille.
  const anchoredBarOptions = () => GridEditor.floatingOptions() || { flip: zonePillClearance() };
  const imageBarOptions = () => GridEditor.floatingOptions() || { flip: zonePillClearance(true) };

  const { tableToolbarSpec, tableToolbarHtml } = (function () {
    // La barre d'un tableau : ses boutons, lus au câblage (la langue d'alors), et son HTML

    function tableToolbarSpec() {
      return {
        buttons: [
          ['row-before', 'rowBefore', I18n.t('table.rowBefore')],
          ['row-after', 'rowAfter', I18n.t('table.rowAfter')],
          ['row-del', 'rowDel', I18n.t('table.rowDel')],
          ['rows-equalize', 'rowsEqualize', I18n.t('table.rowsEqualize')],
          ['col-before', 'colBefore', I18n.t('table.colBefore')],
          ['col-after', 'colAfter', I18n.t('table.colAfter')],
          ['col-del', 'colDel', I18n.t('table.colDel')],
          ['cols-equalize', 'colsEqualize', I18n.t('table.colsEqualize')],
          ['table-del', 'trash', I18n.t('table.tableDel')],
        ],
        // Alignement vertical des cases : le même dans la barre d'une grille et dans celle d'un tableau de document (js/grid-editor.js). La fusion et
        // la scission de cases aussi (js/table-merge.js pour un document, js/grid-editor.js pour une grille).
        valign: [['valign-top', 'valignTop', 'top', I18n.t('table.valignTop')], ['valign-middle', 'valignMiddle', 'middle', I18n.t('table.valignMiddle')], ['valign-bottom', 'valignBottom', 'bottom', I18n.t('table.valignBottom')]],
        // Mise en forme conditionnelle des cases visées ou de leur ligne (js/conditional-style-window.js:openTable), après le fond de cellule.
        cellStyle: ['cell-style', 'varStyle', I18n.t('table.cellStyle')],
        // « Répéter la ligne » : la Boucle de la ligne du curseur (js/variable-loop.js:rowStatus), après les alignements.
        repeat: ['row-repeat', 'varLoop', I18n.t('table.rowRepeat')],
        // « Tableau croisé… » : la ligne du curseur devient un tableau croisé (js/pivot-editor.js:status, fenêtre js/pivot-window.js), juste après « Répéter la ligne ».
        pivot: ['row-pivot', 'pivot', I18n.t('table.pivot')],
        // Menu « Bordures » d'une grille et d'un tableau de document : les huit réglages (icône, info-bulle).
        borders: [['all', 'bordersAll', I18n.t('table.bordersAll')], ['outer', 'bordersOuter', I18n.t('table.bordersOuter')], ['inner', 'bordersInner', I18n.t('table.bordersInner')],
          ['top', 'bordersTop', I18n.t('table.bordersTop')], ['bottom', 'bordersBottom', I18n.t('table.bordersBottom')], ['left', 'bordersLeft', I18n.t('table.bordersLeft')],
          ['right', 'bordersRight', I18n.t('table.bordersRight')], ['none', 'bordersNone', I18n.t('table.bordersNone')]],
      };
    }

    function tableToolbarHtml(spec) {
      const barButton = (action, icon, title) => `<button data-action="${action}" title="${title}">${Icons.svg(icon)}</button>`;
      return spec.buttons.map(([action, icon, title]) => barButton(action, icon, title)).join('')
        + '<span class="v2-floating-sep"></span>'
        + barButton('cell-merge', 'cellMerge', I18n.t('table.cellMerge'))
        + barButton('cell-split', 'cellSplit', I18n.t('table.cellSplit'))
        + '<span class="v2-floating-sep"></span>'
        + `<button data-action="caption" title="${I18n.t('caption.addTable')}" aria-label="${I18n.t('caption.addTable')}">${Icons.svg('caption')}</button>`
        + `<button data-action="fill-open" class="v2-fill-chip has-bar" id="v2-table-fill-btn" title="${I18n.t('table.fillOpen')}">`
        + Icons.svg('fill') + '<span class="v2-fill-bar is-none" id="v2-table-fill-bar"></span>' + Icons.svg('caretDown')
        + '</button>'
        + barButton(...spec.cellStyle)
        + `<button data-action="borders-open" class="v2-fill-chip v2-borders-chip" id="v2-table-borders-btn" title="${I18n.t('table.bordersOpen')}" aria-haspopup="true" aria-expanded="false">`
        + Icons.svg('borders') + Icons.svg('caretDown') + '</button>'
        + '<span class="v2-floating-sep"></span>'
        + spec.valign.map(([action, icon, , title]) => barButton(action, icon, title)).join('')
        + '<span class="v2-floating-sep"></span>'
        + barButton(...spec.repeat)
        + barButton(...spec.pivot)
        // Tableau lié à un modèle Grille (js/linked-table.js) : un seul bouton à menu (icône du lien et chevron, comme « Bordures »), caché (jamais grisé : il n'a de sens que pour
        // un tableau lié) tant que le tableau du curseur n'est pas lié. Le nom du modèle et les actions sur le lien sont dans son menu : dans 700 px la barre n'a pas la place
        // d'un nom, et les lots suivants y ajoutent des actions.
        + '<span class="v2-floating-sep" data-linked-only hidden></span>'
        + `<button data-action="linked-open" class="v2-fill-chip v2-linked-btn" id="v2-table-linked-btn" data-linked-only hidden aria-haspopup="true" aria-expanded="false">`
        + Icons.svg('linkedTable') + Icons.svg('caretDown') + '</button>';
    }

    return { tableToolbarSpec, tableToolbarHtml };
  })();

  const { tableFillMenu, tablePatternMenu, tableBordersMenu, tableLinkedMenu, openFillMenu, openPatternMenu, openBordersMenu, openLinkedMenu } = (function () {
    // Les trois menus de la barre d'un tableau : le fond des cases, les bordures et, pour un tableau lié à un modèle Grille, le lien

    // `onPatternOpen` : ouvre le menu des motifs (« Motif… », sous le pied du menu de couleur : la couleur du menu est le FOND de la case, le motif se pose par-dessus).
    function tableFillMenu(onPatternOpen) {
      // Pas de sélection à restaurer ici : setCellsBackground lit editor.state.selection directement (persiste indépendamment du focus DOM).
      return createColorDropdown({
        noneKey: 'colorDropdown.none',
        withSavedSelection: fn => fn(null),
        current: () => editor.getAttributes('tableCell').backgroundColor || editor.getAttributes('tableHeader').backgroundColor || null,
        onPick: (chain, color) => { setCellsBackground(editor, color); EditorCore.setColorBar('v2-table-fill-bar', color); },
        // « Aucun » : plus aucun fond, motif compris.
        onNone: () => { setCellsBackground(editor, null, { fillPattern: null }); EditorCore.setColorBar('v2-table-fill-bar', null); },
        tail: `<div class="v2-pattern-open"><button type="button" data-action="pattern-open" title="${I18n.t('table.patternOpenTip')}">${I18n.t('table.patternOpen')}</button></div>`,
        onAction: (action) => { if (action === 'pattern-open' && onPatternOpen) onPatternOpen(); },
      });
    }

    // Le menu « Motif » : les motifs (js/cell-pattern.js) en pastilles qui montrent leur dessin, la couleur du motif, « Sans motif ». Un motif choisi sans couleur prend celle qui se lit sur le fond de la
    // case ; une couleur choisie change celle des cases qui ont un motif, et reste pour le motif suivant. Le menu reste ouvert : on essaie un motif, puis un autre.
    function tablePatternMenu() {
      let ink = null;
      const preview = kind => 'background-color: #ffffff; ' + CellPattern.paint(kind, '#404040');
      const kinds = CellPattern.KINDS.map(kind => `<button type="button" class="v2-pattern-kind" data-action="pattern:${kind}" aria-pressed="false" title="${I18n.t('table.pattern.' + kind)}" aria-label="${I18n.t('table.pattern.' + kind)}" style="${preview(kind)}"></button>`).join('');
      const inks = CellPattern.INKS.map(color => `<button type="button" class="v2-pattern-ink" data-action="ink:${color}" aria-pressed="false" title="${color}" aria-label="${I18n.t('table.patternInk')} ${color}" style="--swatch: ${color}"></button>`).join('');
      const markup = () => `<p class="v2-pattern-title">${I18n.t('table.patternTitle')}</p><div class="v2-pattern-grid" role="group">${kinds}</div>`
        + `<p class="v2-pattern-title">${I18n.t('table.patternInk')}</p><div class="v2-pattern-inks" role="group">${inks}</div>`
        + `<div class="v2-color-dropdown-footer"><button type="button" data-action="pattern:none">${I18n.t('table.patternNone')}</button></div>`;
      const mark = (panel) => {
        const now = currentCellPattern(editor);
        panel.el.querySelectorAll('.v2-pattern-kind').forEach((button) => {
          const on = !!now && button.dataset.action === 'pattern:' + now.kind;
          button.classList.toggle('is-active', on);
          button.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        const shown = (now && now.ink) || ink;
        panel.el.querySelectorAll('.v2-pattern-ink').forEach((button) => {
          const on = !!shown && button.dataset.action === 'ink:' + shown;
          button.classList.toggle('is-active', on);
          button.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      };
      const panel = EditorCore.createFloatingPanel('v2-color-dropdown v2-pattern-dropdown', markup(), (action) => {
        if (action === 'pattern:none') setCellsPattern(editor, null);
        else if (action.indexOf('pattern:') === 0) setCellsPattern(editor, { kind: action.slice('pattern:'.length), ink });
        else if (action.indexOf('ink:') === 0) {
          ink = action.slice('ink:'.length);
          const now = currentCellPattern(editor);
          if (now) setCellsPattern(editor, { kind: now.kind, ink });
        }
        mark(panel);
      });
      const show = panel.show;
      panel.show = (referenceEl, options) => {
        ink = null;
        Dom.setMarkup(panel.el, markup());
        mark(panel);
        show(referenceEl, options);
      };
      return panel;
    }

    function tableBordersMenu(presets) {
      // Menu « Bordures » : un réglage pose la couleur du stylo sur les traits qu'il vise (une seule transaction, un seul Annuler) et referme le menu ;
      // une couleur se choisit sans le refermer. La couleur du stylo (null = le trait de départ) se choisit une fois et reste pour les réglages
      // suivants. Le « Quadrillage » se coche ou se décoche sans refermer le menu non plus (une transaction, un Annuler). À chaque ouverture le menu se
      // redessine : « Intérieures » n'a rien à tracer pour une seule case, grisé (jamais retiré), un clic dessus ne fait rien. « Transparent » fait du stylo
      // « pas de trait » (TableBorders.NONE) : le réglage suivant n'efface que les traits qu'il vise, comme « Aucune bordure » le fait pour tous.
      let penColor = null;
      const penForPalette = () => (penColor === TableBorders.NONE ? ColorPalette.TRANSPARENT : penColor);
      const markGridLines = (menu) => {
        const row = menu.el.querySelector('button[data-action="gridlines"]');
        if (row) row.setAttribute('aria-checked', GridEditor.gridLinesShown(editor) ? 'true' : 'false');
      };
      const markPadding = (menu) => {
        const level = GridEditor.cellPaddingLevel(editor);
        menu.el.querySelectorAll('button[data-action^="padding:"]').forEach((button) => {
          button.setAttribute('aria-pressed', button.dataset.action === 'padding:' + level ? 'true' : 'false');
        });
      };
      const panel = createBordersDropdown(presets, {
        current: penForPalette,
        onPreset: (preset) => { if (GridEditor.applyBorders(editor, preset, penColor)) EditorCore.closeDropdownPanel(); },
        onPen: (color) => { penColor = color; panel.mark(penForPalette()); },
        onTransparent: () => { penColor = TableBorders.NONE; panel.mark(penForPalette()); },
        onGridLines: () => { GridEditor.setGridLinesShown(editor, !GridEditor.gridLinesShown(editor)); markGridLines(panel); },
        onPadding: (level) => { GridEditor.setCellPadding(editor, level); markPadding(panel); },
        afterRender: (menu) => {
          const inner = menu.el.querySelector('button[data-action="borders:inner"]');
          if (inner) inner.setAttribute('aria-disabled', GridEditor.canApplyBorders(editor, 'inner') ? 'false' : 'true');
          markGridLines(menu);
          markPadding(menu);
        },
      });
      return panel;
    }

    function tableLinkedMenu() {
      // Le menu du tableau lié à un modèle Grille (js/linked-table.js) : le nom du modèle, ce que le lien veut dire pour les cases, puis les actions sur le lien (mettre à jour depuis
      // le modèle, envoyer au modèle, ouvrir le modèle, détacher). `refresh(link)` le redessine d'après l'état du tableau sous le curseur (LinkedTable.status) à l'ouverture et à
      // chaque changement du document : verrouillé (suivi des modifications allumé), les actions qui écrivent dans le document sont grisées avec la raison en info-bulle, un clic dessus
      // ne fait rien (comme « Intérieures » du menu Bordures) ; « Ouvrir le modèle » n'écrit rien dans le document, il reste libre. Le nom d'un modèle est écrit comme texte, jamais
      // comme HTML.
      const ACTIONS = [
        ['linked-pull', 'linkedPull', 'linkedTable.pullRow', 'linkedTable.pull', true],
        ['linked-push', 'linkedPush', 'linkedTable.pushRow', 'linkedTable.push', true],
        ['linked-open', 'linkedOpen', 'linkedTable.openRow', 'linkedTable.open', false],
        ['linked-detach', 'unlink', 'linkedTable.detachRow', 'linkedTable.detach', true],
      ];
      const rows = ACTIONS.map(([action, icon]) => `<button type="button" class="v2-linked-menu-row" data-action="${action}">${Icons.svg(icon)}<span></span></button>`).join('');
      const panel = EditorCore.createFloatingPanel('v2-color-dropdown v2-linked-menu',
        `<div class="v2-linked-menu-head">${Icons.svg('linkedTable')}<span class="v2-linked-menu-name"></span></div>`
        + '<div class="v2-linked-menu-hint"></div>'
        + `<div class="v2-linked-menu-rows">${rows}</div>`,
        (action) => {
          // Verrouillé, une action ne fait rien et le menu reste ouvert, avec sa raison. Les deux sens sont asynchrones (le modèle se relit, « Envoyer » demande confirmation) :
          // le menu se referme tout de suite, ce qu'elles disent passe par la ligne d'état. « Ouvrir le modèle » referme le menu avant que le modèle prenne la place du document.
          if (action === 'linked-open') { EditorCore.closeDropdownPanel(); LinkedTable.open(editor); return; }
          if (action === 'linked-detach') { if (LinkedTable.detach(editor)) EditorCore.closeDropdownPanel(); return; }
          const run = action === 'linked-pull' ? LinkedTable.pull : action === 'linked-push' ? LinkedTable.push : null;
          if (!run || LinkedTable.lockReason()) return;
          EditorCore.closeDropdownPanel();
          run(editor);
        });
      panel.refresh = (link) => {
        const at = selector => panel.el.querySelector(selector);
        at('.v2-linked-menu-name').textContent = link.name;
        at('.v2-linked-menu-head').title = link.name;
        at('.v2-linked-menu-hint').textContent = I18n.t(link.locked ? 'linkedTable.menuLocked' : 'linkedTable.menuHint');
        ACTIONS.forEach(([action, , labelKey, titleKey, writes]) => {
          const row = at(`[data-action="${action}"]`);
          const locked = !!link.locked && writes;
          row.querySelector('span').textContent = I18n.t(labelKey);
          row.title = I18n.t(locked ? link.locked : titleKey, { name: link.name });
          row.setAttribute('aria-disabled', locked ? 'true' : 'false');
        });
      };
      return panel;
    }

    function tableMenuPlacement() {
      // Les menus de la barre d'une grille (fond, bordures) s'ouvrent sous la bande où elle est fixée : au-dessus, ils recouvriraient la barre
      // d'outils. Ceux de la barre d'un tableau de document, ancrée sur le tableau, s'ouvrent au-dessus de la barre (dessous si la place manque) et,
      // dans un panneau de 400 px, glissent le long de leur bouton pour tenir tout entiers (js/color-palette.js:fitInWindow).
      return GridEditor.isActive() ? { placement: 'bottom-start' } : undefined;
    }
    function openBordersMenu(menus) {
      const btn = document.getElementById('v2-table-borders-btn');
      if (EditorCore.getOpenDropdownPanel() === menus.borders) { EditorCore.closeDropdownPanel(); return; }
      EditorCore.closeDropdownPanel();
      menus.borders.show(btn, tableMenuPlacement());
      EditorCore.setOpenDropdownPanel(menus.borders, btn);
    }
    function openFillMenu(menus) {
      const btn = document.getElementById('v2-table-fill-btn');
      if (EditorCore.getOpenDropdownPanel() === menus.fill) { EditorCore.closeDropdownPanel(); return; }
      EditorCore.closeDropdownPanel();
      menus.fill.show(btn, tableMenuPlacement());
      EditorCore.setOpenDropdownPanel(menus.fill);
    }
    // Le menu des motifs s'ouvre à la place de celui du fond, sur le même bouton.
    function openPatternMenu(menus) {
      const btn = document.getElementById('v2-table-fill-btn');
      EditorCore.closeDropdownPanel();
      menus.pattern.show(btn, tableMenuPlacement());
      EditorCore.setOpenDropdownPanel(menus.pattern, btn);
    }

    function openLinkedMenu(menus) {
      const btn = document.getElementById('v2-table-linked-btn');
      if (EditorCore.getOpenDropdownPanel() === menus.linked) { EditorCore.closeDropdownPanel(); return; }
      const link = LinkedTable.status(editor.state);
      if (!btn || !link) return;
      EditorCore.closeDropdownPanel();
      menus.linked.refresh(link);
      menus.linked.show(btn, tableMenuPlacement());
      EditorCore.setOpenDropdownPanel(menus.linked, btn);
    }

    return { tableFillMenu, tablePatternMenu, tableBordersMenu, tableLinkedMenu, openFillMenu, openPatternMenu, openBordersMenu, openLinkedMenu };
  })();

  const { tableCommands } = (function () {
    // Ce que fait chaque bouton de la barre d'un tableau

    function tableCommands(menus) {
      // Ajouter autant de lignes ou de colonnes que la sélection en couvre (comme les supprimer), dans une grille comme dans un tableau de document.
      const lines = command => () => GridEditor.insertLines(editor, command);
      return {
        'row-before': lines('addRowBefore'),
        'row-after': lines('addRowAfter'),
        'row-del': () => { if (!rowDeleteBlocked()) editor.chain().focus().deleteRow().run(); },
        'col-before': lines('addColumnBefore'),
        'col-after': lines('addColumnAfter'),
        'col-del': () => { if (!columnDeleteBlocked()) editor.chain().focus().deleteColumn().run(); },
        // Égaliser : la moyenne des lignes (colonnes) que la sélection couvre ; sans effet (le bouton est grisé) quand elle n'en couvre qu'une.
        'rows-equalize': () => GridEditor.equalizeLines(editor, 'row'),
        'cols-equalize': () => GridEditor.equalizeLines(editor, 'col'),
        'table-del': () => editor.chain().focus().deleteTable().run(),
        'cell-merge': () => (GridEditor.isActive() ? GridEditor.mergeCells(editor) : TableMerge.mergeCells(editor)),
        'cell-split': () => (GridEditor.isActive() ? GridEditor.splitCell(editor) : TableMerge.splitCell(editor)),
        'valign-top': () => GridEditor.setVerticalAlign(editor, 'top'),
        'valign-middle': () => GridEditor.setVerticalAlign(editor, 'middle'),
        'valign-bottom': () => GridEditor.setVerticalAlign(editor, 'bottom'),
        'borders-open': () => { if (!GridEditor.tableSettingsBlocked()) openBordersMenu(menus); },
        // Grisé (cf. tableButtonSync), « Répéter la ligne » ne fait rien : openRow vérifie la ligne, et un tableau lié verrouillé refuserait d'écrire la boucle (le
        // garde-fou de js/linked-table.js) : la fenêtre ne s'ouvrirait que pour ne rien enregistrer.
        'row-repeat': () => { const link = LinkedTable.status(editor.state); if (!(link && link.locked)) VariableLoop.openRow(editor); },
        // Grisé (cf. tableButtonSync) hors grille, sur plusieurs lignes et sur une ligne traversée par une fusion : la fenêtre ne s'ouvrirait que pour ne rien écrire.
        'row-pivot': () => { const pivot = PivotEditor.status(editor); if (pivot.enabled) PivotWindow.open(editor, pivot.pos); },
        caption: () => Caption.run(editor, 'table'),
        'fill-open': () => openFillMenu(menus),
        // Grisé (cf. tableButtonSync) sous le suivi des modifications et dans un tableau lié verrouillé : la fenêtre ne s'ouvrirait que pour ne rien enregistrer.
        'cell-style': () => {
          const link = LinkedTable.status(editor.state);
          if (!GridEditor.tableSettingsBlocked() && !(link && link.locked)) ConditionalStyleWindow.openTable(editor);
        },
        'linked-open': () => openLinkedMenu(menus),
      };
    }

    return { tableCommands };
  })();

  const { tableButtonSync } = (function () {
    // L'état des boutons de la barre d'un tableau selon la sélection : une grille, un tableau de document

    function tableButtonSync(panel, spec, menus) {
      const valign = spec.valign;
      // Boutons d'une grille selon la sélection : « Fusionner » et « Scinder » grisés quand ils n'ont pas de sens (jamais retirés), l'alignement
      // vertical des cases visées enfoncé (aucun quand la sélection mêle plusieurs alignements).
      const { button, setActive, setDisabled } = controlsOf(panel);
      const setLocked = (action, locked) => {
        const btn = button(action);
        if (!btn) return;
        btn.classList.toggle('v2-hf-locked', locked);
        btn.setAttribute('aria-disabled', locked ? 'true' : 'false');
      };
      const syncFillBar = () => {
        const fill = editor.getAttributes('tableCell').backgroundColor || editor.getAttributes('tableHeader').backgroundColor;
        EditorCore.setColorBar('v2-table-fill-bar', fill || null);
      };
      // « Fusionner » et « Scinder » ont deux grisés : celui d'une grille (`v2-hf-locked`, sans raison) et celui d'un document (`is-disabled`, avec sa
      // raison pour info-bulle, comme « Supprimer la colonne »). La barre passe de l'un à l'autre sans se redessiner : chaque mode défait le grisé de
      // l'autre.
      const MERGE_BUTTONS = [['cell-merge', 'table.cellMerge', TableMerge.mergeBlock], ['cell-split', 'table.cellSplit', TableMerge.splitBlock]];
      const syncDocumentMergeButtons = () => {
        MERGE_BUTTONS.forEach(([action, labelKey, blockOf]) => {
          const btn = button(action);
          if (btn) btn.classList.remove('v2-hf-locked');
          const reason = blockOf(editor);
          setDisabled(action, !!reason, I18n.t(reason || labelKey), reason);
        });
      };
      // L'alignement vertical des cases visées, enfoncé (aucun quand la sélection en mêle plusieurs), et ses boutons, avec celui des bordures, grisés
      // quand ces réglages sont refusés : sous le suivi des modifications dans un document (js/grid-editor.js:tableSettingsBlocked).
      // Le grisé d'un document porte sa raison en info-bulle, comme « Supprimer la colonne » ; la barre passe d'une grille à un document sans se redessiner.
      const syncSettingButtons = () => {
        const blocked = GridEditor.tableSettingsBlocked();
        const align = GridEditor.selectedVerticalAlign(editor);
        valign.forEach(([action, , value, title]) => {
          const btn = button(action);
          if (!btn) return;
          btn.classList.toggle('is-active', align === value);
          btn.setAttribute('aria-pressed', align === value ? 'true' : 'false');
          setDisabled(action, blocked, blocked ? I18n.t('table.settingTracked') : title, 'table.settingTracked');
        });
        setDisabled('borders-open', blocked, I18n.t(blocked ? 'table.settingTracked' : 'table.bordersOpen'), 'table.settingTracked');
      };
      // « Égaliser » : grisé, avec sa raison pour info-bulle, tant que la sélection ne couvre pas au moins deux lignes (colonnes) - dans une grille comme
      // dans un document, de la même façon (jamais retiré).
      const EQUALIZE_BUTTONS = [['rows-equalize', 'row', 'table.rowsEqualize', 'table.rowsEqualizeNeed'], ['cols-equalize', 'col', 'table.colsEqualize', 'table.colsEqualizeNeed']];
      const syncEqualizeButtons = () => {
        EQUALIZE_BUTTONS.forEach(([action, kind, labelKey, needKey]) => {
          const can = GridEditor.canEqualize(editor, kind);
          setDisabled(action, !can, I18n.t(can ? labelKey : needKey), needKey);
        });
      };
      // « Répéter la ligne » (js/variable-loop.js:rowStatus) : allumé quand la ligne du curseur est déjà répétée par une Boucle ; grisé, sa raison en info-bulle comme
      // « Égaliser », quand aucune variable de la ligne ne peut la répéter, qu'une case fusionnée la traverse ou que la sélection couvre plusieurs lignes - dans une
      // grille comme dans un document (jamais retiré).
      // Mise en forme conditionnelle : allumé quand une case visée, ou sa ligne, porte un réglage ; grisé sous le suivi des modifications dans un document (un changement d'attribut que
      // le suivi ne verrait pas, comme les bordures).
      const syncStyleButton = () => {
        const blocked = GridEditor.tableSettingsBlocked();
        setDisabled('cell-style', blocked, I18n.t(blocked ? 'table.settingTracked' : 'table.cellStyle'), 'table.settingTracked');
        setActive('cell-style', !blocked && ConditionalStyleWindow.tableIsSet(editor));
      };
      const syncRepeatButton = () => {
        const row = VariableLoop.rowStatus(editor);
        setDisabled('row-repeat', !row.enabled, row.title, row.reason);
        setActive('row-repeat', row.active);
      };
      // « Tableau croisé… » (js/pivot-editor.js:status) : allumé quand la ligne du curseur en porte un ; grisé, sa raison en info-bulle, hors grille, sur plusieurs lignes ou sur une ligne traversée par une fusion.
      const syncPivotButton = () => {
        const pivot = PivotEditor.status(editor);
        setDisabled('row-pivot', !pivot.enabled, pivot.title, pivot.reason);
        setActive('row-pivot', pivot.active);
      };
      // Tableau lié à un modèle Grille : son bouton se montre pour lui seul, jamais dans une grille. Verrouillé (suivi des modifications allumé), tout ce qui changerait ses
      // cases se grise avec la raison - le garde-fou (js/linked-table.js) refuserait de toute façon ; les boutons que les autres synchronisations ne regrisent pas (ligne,
      // colonne, supprimer, fond) retrouvent leur titre au dégrisage. Le bouton du lien reste ouvert : son menu dit pourquoi le tableau est verrouillé. Le menu, s'il est
      // ouvert, suit le tableau sous le curseur et se referme quand il n'est plus lié.
      const LINK_LOCKED = ['row-before', 'row-after', 'row-del', 'rows-equalize', 'col-before', 'col-after', 'col-del', 'cols-equalize', 'table-del', 'cell-merge', 'cell-split', 'fill-open', 'cell-style', 'row-repeat'];
      const LINK_UNMANAGED = ['row-before', 'row-after', 'col-before', 'col-after', 'table-del', 'fill-open'];
      const plainTitles = { 'fill-open': I18n.t('table.fillOpen') };
      spec.buttons.forEach(([action, , title]) => { plainTitles[action] = title; });
      let greyedByLink = false;
      const syncLinkedGroup = () => {
        const link = LinkedTable.status(editor.state);
        panel.el.querySelectorAll('[data-linked-only]').forEach((part) => { part.hidden = !link; });
        const menuOpen = EditorCore.getOpenDropdownPanel() === menus.linked;
        if (!link && menuOpen) EditorCore.closeDropdownPanel();
        if (link) {
          const open = button('linked-open');
          open.title = I18n.t(link.locked || 'linkedTable.barTip', { name: link.name });
          open.classList.toggle('is-locked', !!link.locked);
          if (menuOpen) menus.linked.refresh(link);
          if (link.locked) {
            LINK_LOCKED.forEach(action => setDisabled(action, true, I18n.t(link.locked, { name: link.name }), link.locked));
            greyedByLink = true;
            return;
          }
        }
        if (greyedByLink) {
          LINK_UNMANAGED.forEach(action => setDisabled(action, false, plainTitles[action]));
          greyedByLink = false;
        }
      };
      const syncGridButtons = () => {
        panel.el.querySelectorAll('[data-linked-only]').forEach((part) => { part.hidden = true; });
        setLocked('table-del', true);
        syncEqualizeButtons();
        // Pas de légende dans une grille : le bouton reste dans la barre, grisé, avec sa raison pour info-bulle (js/caption.js).
        Caption.syncButton(button('caption'), editor, 'table');
        MERGE_BUTTONS.forEach(([action, labelKey]) => setDisabled(action, false, I18n.t(labelKey)));
        setLocked('cell-merge', !GridEditor.canMerge(editor));
        setLocked('cell-split', !GridEditor.canSplit(editor));
        syncSettingButtons();
        syncStyleButton();
        syncRepeatButton();
        syncPivotButton();
      };
      const syncDocumentButtons = () => {
        setLocked('table-del', false);
        const colBlocked = columnDeleteBlocked();
        setDisabled('col-del', colBlocked, I18n.t(colBlocked ? 'table.colDelMerged' : 'table.colDel'), 'table.colDelMerged');
        const rowBlocked = rowDeleteBlocked();
        setDisabled('row-del', rowBlocked, I18n.t(rowBlocked ? 'table.rowDelMerged' : 'table.rowDel'), 'table.rowDelMerged');
        syncEqualizeButtons();
        syncDocumentMergeButtons();
        syncSettingButtons();
        syncStyleButton();
        syncRepeatButton();
        syncPivotButton();
        Caption.syncButton(button('caption'), editor, 'table');
        syncFillBar();
        syncLinkedGroup();
      };
      return { syncGridButtons, syncDocumentButtons, syncFillBar };
    }

    return { tableButtonSync };
  })();

  const { wireTableFloatingToolbar } = (function () {
    // La barre d'un tableau : où elle se pose (fixée dans la bande d'une grille, ancrée sur le tableau d'un document) et son câblage

    function dockInGridBar(panel, sync) {
      // Une grille (js/grid-editor.js) : la barre est fixée dans sa bande au-dessus du tableau (css/grid.css) et y reste, focus ou non - posée sur la
      // case courante elle recouvrait les cases voisines (un appui dessus tombait sur ses boutons, rien ne se sélectionnait à la souris). « Supprimer
      // le tableau » est grisé (le garde-fou de la grille le refuserait de toute façon). Vrai quand la barre y est posée.
      if (!GridEditor.isActive()) return false;
      const slot = GridEditor.barSlot();
      if (!slot) return false;
      panel.dock(slot);
      sync.syncGridButtons();
      sync.syncFillBar();
      return true;
    }

    function tableUnderCursor() {
      // Le <table> sous le curseur, l'ancre de la barre d'un document (null hors d'un tableau).
      const { $from } = editor.state.selection;
      let depth = $from.depth;
      while (depth > 0 && $from.node(depth).type.name !== 'table') depth--;
      // nodeDOM d'une table renvoie le wrapper (.tableWrapper de prosemirror-tables), pas le <table> : on redescend dessus pour l'ancrage.
      const dom = depth > 0 ? editor.view.nodeDOM($from.before(depth)) : null;
      if (!dom) return null;
      return dom.tagName === 'TABLE' ? dom : (dom.querySelector && dom.querySelector('table')) || dom;
    }

    // L'écart entre la barre et son tableau : 8 px, plus la hauteur des lettres des bandeaux quand elles se montrent (js/grid-editor.js:documentStripsOffset),
    // pour que la barre ne les recouvre pas. Relu à chaque calcul de position.
    const tableBarOptions = () => ({ offset: 8 + GridEditor.documentStripsOffset(), flip: zonePillClearance() });

    function tableToolbarCheck(panel, sync, menus) {
      // La barre qui se cache emporte le menu du lien (il n'a plus de bouton où s'ancrer) ; les menus de fond et de bordures, eux, se ferment au prochain clic.
      const hideBar = () => {
        panel.hide();
        if (EditorCore.getOpenDropdownPanel() === menus.linked) EditorCore.closeDropdownPanel();
      };
      return () => {
        if (dockInGridBar(panel, sync)) return;
        if (panel.isDocked()) panel.undock();
        // editor.isActive(...) ne change pas seul quand le focus quitte l'éditeur : hasFocus() ferme le panneau au clic hors de l'éditeur.
        if (!editor.view.hasFocus() || !editor.isActive('table')) { hideBar(); return; }
        const anchor = tableUnderCursor();
        if (!anchor) { hideBar(); return; }
        panel.show(anchor, tableBarOptions);
        sync.syncDocumentButtons();
      };
    }

    // Toolbar de gestion de tableau : panneau flottant, visible seulement curseur dans une cellule, ancré sur le <table> réel.
    function wireTableFloatingToolbar() {
      const spec = tableToolbarSpec();
      // Les menus (fond, bordures, lien) viennent après la barre qui les ouvre : ses commandes les retrouvent ici.
      const menus = {};
      const panel = EditorCore.createFloatingPanel('v2-floating-toolbar v2-table-toolbar', tableToolbarHtml(spec), (action) => {
        (tableCommands(menus)[action] || (() => {}))();
      });
      menus.fill = tableFillMenu(() => openPatternMenu(menus));
      menus.pattern = tablePatternMenu();
      menus.borders = tableBordersMenu(spec.borders);
      menus.linked = tableLinkedMenu();
      EditorCore.registerFloatingPanel(panel);
      const check = tableToolbarCheck(panel, tableButtonSync(panel, spec, menus), menus);
      editor.on('selectionUpdate', check);
      editor.on('transaction', check);
    }

    return { wireTableFloatingToolbar };
  })();

  const { imageToolbarHtml, selectedImageNode, updateSelectedImage } = (function () {
    // L'image sélectionnée : son nœud, son <img>, la mise à jour de ses attributs ; le HTML de la barre

    function imageToolbarHtml() {
      return [
        // « Colonne… » : là seulement sur une image dont la colonne Pièces jointes a disparu (syncImageColumnButton), comme sur une variable cassée ; cachée sinon, pas grisée.
        `<button data-action="var-column" title="${I18n.t('imgToolbar.columnBroken')}" aria-label="${I18n.t('imgToolbar.columnBroken')}" hidden>${Icons.svg('varColumn')}</button>`,
        // Condition d'affichage : grisée, avec sa raison, sur une image qui n'est pas celle d'une colonne Pièces jointes (syncImageConditionButton) ; allumée quand une condition est posée.
        `<button data-action="var-condition" title="${I18n.t('varToolbar.condition')}" aria-label="${I18n.t('varToolbar.condition')}">${Icons.svg('varCondition')}</button>`,
        // Boucle : une image par ligne liée, ou la ligne, l'élément ou le paragraphe qui la contient (js/variable-loop.js) ; grisée avec sa raison hors image de colonne, allumée quand
        // une boucle est posée (syncImageLoopButton).
        `<button data-action="var-loop" title="${I18n.t('varToolbar.loop')}" aria-label="${I18n.t('varToolbar.loop')}">${Icons.svg('varLoop')}</button>`,
        '<span class="v2-floating-sep"></span>',
        `<button data-action="zoom-out" title="${I18n.t('imgToolbar.shrink')}">${Icons.svg('zoomOut')}</button>`,
        `<button data-action="zoom-in" title="${I18n.t('imgToolbar.grow')}">${Icons.svg('zoomIn')}</button>`,
        `<button data-action="reset" title="${I18n.t('imgToolbar.originalSize')}">${Icons.svg('resetSize')}</button>`,
        '<span class="v2-floating-sep"></span>',
        // « Pivoter et retourner » (js/image-reshape.js) : un bouton qui ouvre un petit menu (pivoter à gauche, à droite, retourner) - quatre boutons de plus ne tiendraient pas dans la barre d'un panneau de
        // 700 px ; grisé, avec sa raison, pour une image qui ne se redessine pas (syncImageReshapeButtons).
        `<button data-action="reshape" class="v2-fill-chip v2-image-reshape-btn" title="${I18n.t('imgToolbar.reshape')}" aria-label="${I18n.t('imgToolbar.reshape')}" aria-haspopup="true" aria-expanded="false">${Icons.svg('imageReshape')}${Icons.svg('caretDown')}</button>`,
        // « Rogner… » (js/image-crop.js) : la fenêtre où l'on tire le cadre de la partie à garder ; grisé, avec sa raison, comme « Pivoter et retourner » (syncImageReshapeButtons).
        `<button data-action="crop" title="${I18n.t('imgToolbar.crop')}" aria-label="${I18n.t('imgToolbar.crop')}" aria-haspopup="dialog">${Icons.svg('imageCrop')}</button>`,
        '<span class="v2-floating-sep"></span>',
        `<button data-action="align-left" title="${I18n.t('align.left')}">${Icons.svg('alignLeft')}</button>`,
        `<button data-action="align-center" title="${I18n.t('align.center')}">${Icons.svg('alignCenter')}</button>`,
        `<button data-action="align-right" title="${I18n.t('align.right')}">${Icons.svg('alignRight')}</button>`,
        `<button data-action="wrap" title="${I18n.t('imgToolbar.inlineToggle')}">${Icons.svg('wrapToggle')}</button>`,
        '<span class="v2-floating-sep"></span>',
        `<input type="range" data-role="opacity" min="10" max="100" value="100" title="${I18n.t('imgToolbar.opacity')}">`,
        '<span class="v2-floating-sep"></span>',
        `<button data-action="layer-normal" title="${I18n.t('imgToolbar.inText')}">${Icons.svg('layerNormal')}</button>`,
        `<button data-action="layer-front" title="${I18n.t('imgToolbar.front')}">${Icons.svg('layerFront')}</button>`,
        `<button data-action="layer-behind" title="${I18n.t('imgToolbar.behind')}">${Icons.svg('layerBehind')}</button>`,
        '<span class="v2-floating-sep"></span>',
        `<button data-action="repeat" title="${I18n.t('imgToolbar.repeat')}" aria-pressed="false">${Icons.svg('layerRepeat')}</button>`,
        '<span class="v2-floating-sep"></span>',
        `<button data-action="caption" title="${I18n.t('caption.addImage')}" aria-label="${I18n.t('caption.addImage')}">${Icons.svg('caption')}</button>`,
        // Texte alternatif (js/alt-text.js) : la fenêtre du texte lu à la place de l'image, avec la case « Image décorative » ; allumé quand l'image est décrite (syncImageToolbar).
        `<button data-action="alt" title="${I18n.t('altText.button')}" aria-label="${I18n.t('altText.button')}">${Icons.svg('altText')}</button>`,
        '<span class="v2-floating-sep"></span>',
        `<button data-action="delete" title="${I18n.t('imgToolbar.delete')}">${Icons.svg('trash')}</button>`,
      ].join('');
    }

    function selectedImageNode() { return selectedNode('editorImage'); }

    function updateSelectedImage(patch) {
      const node = selectedImageNode();
      if (!node) return;
      EditorCore.patchNodeAndReselect(editor, editor.state.selection.from, Object.assign({}, node.attrs, patch));
    }

    return { imageToolbarHtml, selectedImageNode, updateSelectedImage };
  })();

  const { alignOrSnap, setLayer } = (function () {
    // L'alignement et le calque de l'image sélectionnée

    function alignOrSnap(align) {
      // En flux normal, alignement classique ; en calque, réaligne sur le bord du conteneur (margin:auto n'a aucun effet en position:absolute).
      const node = selectedImageNode();
      if (!node) return;
      const { state } = editor;
      if (node.attrs.layer === 'normal') { updateSelectedImage({ align }); return; }
      const dom = editor.view.nodeDOM(state.selection.from);
      const img = dom && dom.querySelector && dom.querySelector('img');
      if (!img) return;
      // En pixels de mise en page, comme la largeur du conteneur : getBoundingClientRect est en pixels écran, plus petits que ceux de la page quand
      // la feuille est réduite (~0,85 à 700 px).
      const imgWidthPx = img.getBoundingClientRect().width / EditorCore.layoutZoom(img);
      // Une page plus étroite que la feuille (js/page-section-view.js) a un texte moins large : c'est celui de SA page que l'image vise.
      const containerWidthPx = EditorCore.editorContentWidthPx(editor) - 2 * PageSectionView.layerGapAt(dom);
      // `left` est stocké depuis le bord de la boîte de padding, mais l'alignement vise le bord du texte - décalage explicite du padding.
      const rootCs = getComputedStyle(editor.view.dom);
      const padLeft = parseFloat(rootCs.paddingLeft) || 0;
      const left = align === 'left' ? padLeft : align === 'center' ? padLeft + Math.max(0, (containerWidthPx - imgWidthPx) / 2) : padLeft + Math.max(0, containerWidthPx - imgWidthPx);
      updateSelectedImage({ left: Math.round(left) });
      // dispatch() ci-dessus a déjà mis à jour le DOM de façon synchrone (NodeView applyAttrs) : `dom` reflète donc déjà la nouvelle position,
      // mesurable immédiatement pour la grille page (voir setLayer, même schéma).
      const grid = HeaderFooterPreview.computePageGridPosition(dom);
      // offsetLeft/offsetTop après computePageGridPosition, qui corrige `dom` si l'alignement sortait de la page physique ; rattrape aussi un `top`
      // déjà hors bornes, sans quoi il resterait stocké tel quel malgré la correction visuelle.
      if (grid) updateSelectedImage(Object.assign({ left: Math.round(dom.offsetLeft - PageSectionView.layerGapAt(dom)), top: Math.round(dom.offsetTop) }, grid));
    }

    function setLayer(target) {
      // Chaque bouton fixe le calque visé (normal, devant, derrière). Au premier passage en calque, left/top partent de la position rendue : pas de
      // saut visuel.
      const node = selectedImageNode();
      if (!node) return;
      const pos = editor.state.selection.from;
      if (node.attrs.layer === target) return;
      const patch = { layer: target };
      // « Sur toutes les pages » n'existe que derrière le texte (js/page-layer.js) : la case s'efface avec le calque.
      if (target !== 'behind') patch.repeat = false;
      if (target !== 'normal') {
        const dom = editor.view.nodeDOM(pos);
        const img = dom && dom.querySelector && dom.querySelector('img');
        if (img && (node.attrs.left == null || node.attrs.top == null)) {
          const imgRect = img.getBoundingClientRect();
          // offsetParent du wrapper (pas toujours .tiptap - une cellule de tableau en est un elle-même) : sinon l'image saute à l'affichage.
          const rootRect = (dom.offsetParent || editor.view.dom).getBoundingClientRect();
          // Écart mesuré en pixels écran, `left`/`top` s'écrivent en pixels de mise en page (feuille réduite à ~0,85 dans un panneau de ~700 px).
          const zoom = EditorCore.layoutZoom(img);
          // Le décalage d'une page plus étroite que la feuille s'y ajoute à l'écran (la marge gauche d'une image en calque) : `left` s'enregistre sans lui.
          patch.left = Math.round((imgRect.left - rootRect.left) / zoom - PageSectionView.layerGapAt(dom));
          patch.top = Math.round((imgRect.top - rootRect.top) / zoom);
          // Reporté tout de suite sur `dom`, pas seulement sur `patch` (appliqué à la fin) : computePageGridPosition mesure et corrige `dom` lui-même
          // si cette position sort de la page physique, et la correction doit se retrouver dans le left/top enregistré. Sa classe de calque aussi (la vue la posera de toute façon) : c'est
          // elle qui lui donne le décalage d'une page plus étroite que la feuille, que la mesure doit voir.
          dom.classList.add('editor-image-layered');
          dom.style.position = 'absolute';
          dom.style.left = patch.left + 'px';
          dom.style.top = patch.top + 'px';
        }
        // Grille page (pageIndex/pageLeftPt/pageTopPt) : relue sur le rendu réel (Aperçu A4) à chaque passage en calque ; c'est elle, pas left/top,
        // que pdf-export.js utilise pour un rendu identique éditeur/PDF.
        if (dom) {
          const grid = HeaderFooterPreview.computePageGridPosition(dom);
          if (grid) {
            Object.assign(patch, grid);
            // offsetLeft/offsetTop après computePageGridPosition : la correction éventuelle y est reflétée. Seulement quand le bloc ci-dessus vient
            // de positionner `dom` (patch.left/top posés) ; pour un changement de calque ultérieur, `dom` n'est pas forcément en position:absolute au
            // bon endroit, et left/top restent ceux de node.attrs.
            if (patch.left != null && patch.top != null) {
              patch.left = Math.round(dom.offsetLeft - PageSectionView.layerGapAt(dom));
              patch.top = Math.round(dom.offsetTop);
            }
          }
        }
      }
      EditorCore.patchNodeAndReselect(editor, pos, Object.assign({}, node.attrs, patch));
    }

    return { alignOrSnap, setLayer };
  })();

  const { wireImageArrowKeys } = (function () {
    // Les flèches du clavier sur une image en calque

    function selectedLayeredImage() {
      // Une image en suppression suggérée (l'original d'un déplacement suivi) n'est pas visée : elle ne bouge pas, la flèche garde son sens ordinaire.
      const node = selectedImageNode();
      return node && node.attrs.layer !== 'normal' && !node.marks.some(m => m.type.name === 'deletion') ? { node, pos: editor.state.selection.from } : null;
    }

    function nudgeSelectedImage(target, dx, dy) {
      const dom = editor.view.nodeDOM(target.pos);
      if (!dom || !dom.style) return;
      const before = target.node.attrs;
      const left0 = before.left || 0;
      const top0 = before.top || 0;
      // Posée d'abord sur le DOM : la grille page se mesure sur le rendu, comme au glisser. computePageGridPosition repousse l'image au bord de la
      // page physique si elle en sortait : `left`/`top` se relisent donc après, sur le style qu'elle corrige (offsetLeft compterait aussi la marge
      // d'une image habillée à gauche ou à droite).
      dom.style.left = (left0 + dx) + 'px';
      dom.style.top = (top0 + dy) + 'px';
      const grid = HeaderFooterPreview.computePageGridPosition(dom);
      const patch = { left: Math.round(parseFloat(dom.style.left) || 0), top: Math.round(parseFloat(dom.style.top) || 0) };
      if (grid) Object.assign(patch, grid);
      if (!EditorNodes.moveImageNode(editor, target.pos, patch)) {
        // Contre le bord de la page : la flèche est consommée mais rien ne s'écrit (ni modification du document, ni étape d'historique de plus, ni
        // trace en suivi).
        dom.style.left = left0 + 'px';
        dom.style.top = top0 + 'px';
      }
    }

    function wireImageArrowKeys() {
      // Flèches du clavier sur une image en calque (devant ou derrière le texte) sélectionnée : 1 px de mise en page par appui, 10 px avec Maj,
      // répété quand la touche reste appuyée. Même chemin que le glisser de la NodeView (onMoveUp, js/editor-nodes.js) : `left`/`top` s'écrivent,
      // puis la grille page est relue sur le rendu pour que le PDF et le Word suivent.
      // Suivi des modifications actif, le déplacement laisse sa trace comme le glisser (EditorNodes.moveImageNode) : le premier appui d'une rafale
      // laisse l'original barré et pose la copie à sa nouvelle place, resélectionnée ; les appuis suivants déplacent cette copie sans empiler
      // d'autres traces.
      // Une image dans le texte et toute autre sélection gardent les flèches de ProseMirror. Une image que le curseur vient de sélectionner en
      // arrivant dessus (ProseMirror sélectionne un atome au lieu de le traverser) n'est pas visée non plus : la flèche suivante la traverse, sinon
      // on ne pourrait plus avancer dans le texte au clavier depuis l'ancre d'une image en calque (souvent le premier paragraphe) et la touche
      // tenue ferait glisser l'image sur la page. Un clic, une action de cette barre ou un glissé sont un choix : ils rendent les flèches à l'image.
      const ARROW_STEPS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      const ARROW_STEP_PX = 1;
      const ARROW_BIG_STEP_PX = 10;
      let arrivedAtPos = null;
      let arrowInFlight = false;
      // Phase de capture : avant ProseMirror et ses raccourcis (curseur de passerelle, tableaux), qui prennent aussi les flèches ; un événement
      // dont preventDefault a été appelé n'est plus traité par ProseMirror.
      editor.view.dom.addEventListener('keydown', event => {
        const step = ARROW_STEPS[event.key];
        if (!step || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || !editor.isEditable) return;
        const target = selectedLayeredImage();
        if (target && arrivedAtPos !== target.pos) {
          event.preventDefault();
          const size = event.shiftKey ? ARROW_BIG_STEP_PX : ARROW_STEP_PX;
          nudgeSelectedImage(target, step[0] * size, step[1] * size);
          return;
        }
        arrivedAtPos = null;
        // Rendue à ProseMirror : si sa flèche pose la sélection sur une image en calque, la transaction part pendant cet événement (cf. l'écoute de
        // 'transaction' plus bas).
        if (!target) { arrowInFlight = true; setTimeout(() => { arrowInFlight = false; }, 0); }
      }, true);
      editor.view.dom.addEventListener('mousedown', () => { arrivedAtPos = null; }, true);
      editor.on('transaction', ({ transaction }) => {
        if (transaction.docChanged) arrivedAtPos = null;
        else if (arrowInFlight && transaction.selectionSet) {
          const arrived = selectedLayeredImage();
          arrivedAtPos = arrived ? arrived.pos : null;
        }
      });
    }

    return { wireImageArrowKeys };
  })();

  const { repeatUnavailableReason, toggleRepeat, wrapUnavailableReason } = (function () {
    // Les deux bascules de l'image : « Sur toutes les pages » et « en ligne / bloc »

    function a4PreviewOn() {
      // « Sur toutes les pages » (js/page-layer.js) : la case de l'image « derrière le texte ». Il lui faut la place de la page (grille page),
      // connue dès que l'image a été positionnée dans l'Aperçu A4 ; une image plus ancienne la reçoit ici, mesurée sur le rendu comme au passage
      // en calque.
      return document.getElementById('editor-container').classList.contains('a4-preview');
    }
    function repeatUnavailableReason(attrs) {
      if (attrs.layer !== 'behind') return 'imgToolbar.repeatNeedsBehind';
      if (HeaderFooterPreview.getHfMode() || GridEditor.isActive()) return 'imgToolbar.repeatNeedsBehind';
      if (!PageLayer.isRepeatedAttrs(Object.assign({}, attrs, { repeat: true })) && !a4PreviewOn()) return 'imgToolbar.repeatNeedsPage';
      return null;
    }
    function toggleRepeat() {
      const node = selectedImageNode();
      if (!node || repeatUnavailableReason(node.attrs)) return;
      if (node.attrs.repeat) { updateSelectedImage({ repeat: false }); return; }
      const patch = { repeat: true };
      if (!PageLayer.isRepeatedAttrs(Object.assign({}, node.attrs, { repeat: true }))) {
        const dom = editor.view.nodeDOM(editor.state.selection.from);
        const grid = dom && HeaderFooterPreview.computePageGridPosition(dom);
        if (!grid) return;
        Object.assign(patch, grid);
      }
      updateSelectedImage(patch);
    }

    function wrapUnavailableReason(node) {
      // « Basculer en ligne / bloc » : « bloc » met l'image seule sur sa ligne, le texte d'avant finit sa ligne et celui d'après repart dessous,
      // pareil dans l'éditeur, la Lecture, le PDF et le Word ; « en ligne » la pose dans la ligne de texte. Rien à basculer pour une image seule
      // dans son paragraphe (aucun texte à séparer), une image alignée (gauche et droite flottent, le centre est toujours seul sur sa ligne) ni
      // une image en calque : le bouton est grisé, jamais retiré, et son info-bulle dit pourquoi. Autre contenu qui compte : du texte, un saut de
      // ligne, une autre image dans le flux, une bulle ; une image en calque ou un espace seul ne remplissent aucune ligne.
      const attrs = node.attrs;
      if (attrs.layer && attrs.layer !== 'normal') return 'imgToolbar.wrapNeedsText';
      if (attrs.align) return 'imgToolbar.wrapNeedsText';
      const parent = editor.state.selection.$from.parent;
      let hasOtherContent = false;
      parent.forEach(child => {
        if (child === node) return;
        if (child.type.name === 'editorImage') { if (!child.attrs.layer || child.attrs.layer === 'normal') hasOtherContent = true; return; }
        if (child.isText) { if (child.text.trim()) hasOtherContent = true; return; }
        hasOtherContent = true;
      });
      return hasOtherContent ? null : 'imgToolbar.wrapNeedsText';
    }

    return { repeatUnavailableReason, toggleRepeat, wrapUnavailableReason };
  })();

  const { imageToolbarAction, imageToolbarInput, closeReshapeMenu } = (function () {
    // Ce que fait un clic dans la barre de l'image, et son curseur d'opacité

    // Le menu de « Pivoter et retourner » : trois lignes (à gauche, à droite, retourner) qui redessinent l'image (ImageReshape.run, un pas d'historique) et ferment le menu. Il est de la barre de l'image :
    // un appui dedans ne la ferme pas (EditorCore.setOpenDropdownPanel avec son bouton). Fait au premier besoin.
    let reshapeMenu = null;
    function imageReshapeMenu() {
      if (reshapeMenu) return reshapeMenu;
      const rows = [['turn-left', 'imageTurnLeft', 'imgToolbar.turnLeft'], ['turn-right', 'imageTurnRight', 'imgToolbar.turnRight'], ['flip', 'imageFlip', 'imgToolbar.flip']]
        .map(([action, icon, key]) => `<button type="button" class="v2-image-menu-row" data-action="${action}">${Icons.svg(icon)}<span>${I18n.t(key)}</span></button>`).join('');
      reshapeMenu = EditorCore.createFloatingPanel('v2-color-dropdown v2-image-menu', rows, (action) => {
        EditorCore.closeDropdownPanel();
        ImageReshape.run(editor, action);
      });
      return reshapeMenu;
    }
    function toggleReshapeMenu() {
      const btn = document.querySelector('.v2-image-toolbar button[data-action="reshape"]');
      const menu = imageReshapeMenu();
      if (EditorCore.getOpenDropdownPanel() === menu) { EditorCore.closeDropdownPanel(); return; }
      if (!btn || btn.getAttribute('aria-disabled') === 'true') return;
      EditorCore.closeDropdownPanel();
      menu.show(btn);
      EditorCore.setOpenDropdownPanel(menu, btn);
    }
    // La barre de l'image se referme (une autre sélection, un autre geste) : son menu avec elle.
    function closeReshapeMenu() {
      if (reshapeMenu && EditorCore.getOpenDropdownPanel() === reshapeMenu) EditorCore.closeDropdownPanel();
    }

    function imageToolbarAction(action) {
      const selNode = selectedImageNode();
      if (!selNode) return;
      (imageCommands(selNode)[action] || (() => {}))();
    }

    function imageCommands(selNode) {
      const attrs = selNode.attrs;
      return {
        'zoom-out': () => updateSelectedImage({ width: Math.round((parseFloat(attrs.width) || 320) * 0.75) + 'px' }),
        'zoom-in': () => updateSelectedImage({ width: Math.round((parseFloat(attrs.width) || 320) * 1.25) + 'px' }),
        reset: () => updateSelectedImage({ width: '320px', align: null }),
        // Le menu « Pivoter et retourner » (js/image-reshape.js) ; sans effet sur une image grisée (syncImageReshapeButtons).
        reshape: toggleReshapeMenu,
        // La fenêtre du rognage (js/image-crop.js) ; sans effet sur une image grisée (ImageCrop.open le refuse).
        crop: () => { ImageCrop.open(); },
        'align-left': () => alignOrSnap('left'),
        'align-center': () => alignOrSnap('center'),
        'align-right': () => alignOrSnap('right'),
        wrap: () => { if (!wrapUnavailableReason(selNode)) updateSelectedImage({ wrap: attrs.wrap === 'block' ? 'inline' : 'block' }); },
        'layer-normal': () => setLayer('normal'),
        // Verrouillé en mode en-tête/pied (grisage : syncImageToolbar), en plus du CSS pointer-events:none : pdf-export.js ne résout pas la
        // position d'une image en calque dans un en-tête ou un pied (pas de mesure en deux passes pour cette zone). Idem dans une grille
        // (js/grid-editor.js) : une image y est posée sur sa case, à sa taille, jamais en calque.
        'layer-front': () => { if (!HeaderFooterPreview.getHfMode() && !GridEditor.isActive()) setLayer('front'); },
        'layer-behind': () => { if (!HeaderFooterPreview.getHfMode() && !GridEditor.isActive()) setLayer('behind'); },
        repeat: toggleRepeat,
        // Légende (js/caption.js) : pose la légende sous l'image et y met le curseur, ou y ramène le curseur ; grisé (cf. syncImageToolbar) pour
        // une image en calque ou habillée.
        caption: () => Caption.run(editor, 'image'),
        // Le texte alternatif de l'image sélectionnée (js/alt-text.js) : sa petite fenêtre.
        alt: () => AltText.open(),
        // Choisir une autre colonne Pièces jointes pour l'image dont la colonne a disparu (js/variable-column.js) ; sans effet sur une image saine (bouton caché).
        'var-column': () => { if (VariableColumn.isImageBroken(attrs)) VariableColumn.openAt(editor, editor.state.selection.from); },
        // La condition d'affichage de l'image d'une colonne Pièces jointes (js/variable-condition.js) ; sans effet sur une autre image (bouton grisé).
        'var-condition': () => { if (attrs.varTable) VariableCondition.openAt(editor, editor.state.selection.from); },
        // La boucle de l'image d'une colonne Pièces jointes (js/variable-loop.js) ; sans effet sur une autre image ou quand ses lignes ne se parcourent pas (bouton grisé).
        'var-loop': () => { if (attrs.varTable && VariableLoop.status(editor, editor.state.selection.from, selNode).enabled) VariableLoop.openAt(editor, editor.state.selection.from); },
        delete: () => {
          const pos = editor.state.selection.from;
          editor.chain().focus().deleteRange({ from: pos, to: pos + selNode.nodeSize }).run();
        },
      };
    }

    function imageToolbarInput(role, value) {
      if (role === 'opacity') updateSelectedImage({ opacity: Math.max(0.1, parseInt(value, 10) / 100) });
    }

    return { imageToolbarAction, imageToolbarInput, closeReshapeMenu };
  })();

  const { wireImageFloatingToolbar } = (function () {
    // L'état des boutons de la barre de l'image selon sa sélection, et le câblage de la barre

    function syncImageToolbar(controls) {
      const node = selectedImageNode();
      if (!node) return;
      const attrs = node.attrs;
      const layer = attrs.layer || 'normal';
      controls.setField('input[data-role="opacity"]', Math.round((attrs.opacity != null ? attrs.opacity : 1) * 100));
      ['left', 'center', 'right'].forEach(side => controls.setActive('align-' + side, attrs.align === side));
      ['normal', 'front', 'behind'].forEach(name => controls.setActive('layer-' + name, layer === name));
      syncImageWrapButton(controls, node);
      syncImageReshapeButtons(controls, attrs);
      syncImageLayerLocks(controls);
      syncImageRepeatButton(controls, attrs);
      syncImageColumnButton(controls, attrs);
      syncImageConditionButton(controls, attrs);
      syncImageLoopButton(controls, node);
      Caption.syncButton(controls.button('caption'), editor, 'image');
      controls.setActive('alt', AltText.isDescribed(attrs));
    }
    // « Colonne… » : n'est dans la barre que d'une image dont la colonne Pièces jointes (ou sa table) a disparu de Grist - la même lecture que le rouge de son cadre
    // (VariableColumn.isImageBroken) - ; relue à chaque ouverture de la barre : une image réparée la perd.
    function syncImageColumnButton(controls, attrs) {
      const btn = controls.button('var-column');
      if (!btn) return;
      const broken = VariableColumn.isImageBroken(attrs);
      btn.hidden = !broken;
      if (broken) {
        const title = I18n.t('imgToolbar.columnBroken');
        controls.setDisabled('var-column', false, title);
        btn.setAttribute('aria-label', title);
      }
    }
    // « Condition d'affichage » : réservée à l'image d'une colonne Pièces jointes - grisée avec sa raison pour une autre image (une photo, un QR code, un graphique), jamais retirée ;
    // allumée (bleue) quand l'image a une condition.
    function syncImageConditionButton(controls, attrs) {
      const btn = controls.button('var-condition');
      if (!btn) return;
      const title = I18n.t(attrs.varTable ? 'varToolbar.condition' : 'imgToolbar.conditionNeedsColumn');
      controls.setDisabled('var-condition', !attrs.varTable, title, 'imgToolbar.conditionNeedsColumn');
      controls.setActive('var-condition', !!attrs.varTable && !!ConditionRules.normalizeCondition(attrs.condition));
      btn.setAttribute('aria-label', title);
    }
    // « Boucle » : allumée quand l'image a une boucle ; grisée, avec sa raison, hors image de colonne Pièces jointes et quand ses lignes ne se parcourent pas (VariableLoop.status :
    // colonne disparue, table sans lien, zone répétée par une autre variable sans rattachement).
    function syncImageLoopButton(controls, node) {
      const btn = controls.button('var-loop');
      if (!btn) return;
      const column = !!node.attrs.varTable;
      const status = column ? VariableLoop.status(editor, editor.state.selection.from, node) : { active: false, enabled: false, title: I18n.t('imgToolbar.loopNeedsColumn') };
      controls.setDisabled('var-loop', !status.enabled, status.title, column ? '' : 'imgToolbar.loopNeedsColumn');
      controls.setActive('var-loop', status.enabled && status.active);
      btn.setAttribute('aria-label', status.title);
    }
    // « Pivoter et retourner » : grisé, avec sa raison, pour une image qui ne se redessine pas (ImageReshape.unavailableKey) ; jamais retiré.
    function syncImageReshapeButtons(controls, attrs) {
      const reason = ImageReshape.unavailableKey(attrs);
      const btn = controls.button('reshape');
      if (!btn) return;
      const title = I18n.t(reason || 'imgToolbar.reshape');
      controls.setDisabled('reshape', reason, title, reason);
      btn.setAttribute('aria-label', title);
      // « Rogner… » : la même raison, le même grisé.
      const crop = controls.button('crop');
      if (!crop) return;
      const cropTitle = I18n.t(reason || 'imgToolbar.crop');
      controls.setDisabled('crop', reason, cropTitle, reason);
      crop.setAttribute('aria-label', cropTitle);
    }
    function syncImageWrapButton(controls, node) {
      // Grisé (jamais retiré) quand la bascule ne change rien ; .v2-hf-locked : css/toolbar-v2.css.
      const wrapReason = wrapUnavailableReason(node);
      controls.setActive('wrap', !wrapReason && node.attrs.wrap === 'block');
      controls.setDisabled('wrap', wrapReason, I18n.t(wrapReason || 'imgToolbar.inlineToggle'), wrapReason);
    }
    function syncImageLayerLocks(controls) {
      // Grisés (jamais retirés) quand pdf-export.js ne résout pas les calques (en-tête/pied, grille) ; .v2-hf-locked : css/toolbar-v2.css.
      const layersLocked = !!HeaderFooterPreview.getHfMode() || GridEditor.isActive();
      ['layer-front', 'layer-behind'].forEach(action => {
        const btn = controls.button(action);
        if (btn) btn.classList.toggle('v2-hf-locked', layersLocked);
      });
    }
    function syncImageRepeatButton(controls, attrs) {
      // « Sur toutes les pages » : grisée tant que l'image n'est pas derrière le texte.
      const repeatReason = repeatUnavailableReason(attrs);
      controls.setActive('repeat', !repeatReason && attrs.repeat);
      controls.setDisabled('repeat', repeatReason, I18n.t(repeatReason || 'imgToolbar.repeat'), repeatReason);
      const repeatBtn = controls.button('repeat');
      if (repeatBtn) repeatBtn.setAttribute('aria-pressed', !repeatReason && attrs.repeat ? 'true' : 'false');
    }

    // Toolbar flottante d'image : zoom, taille d'origine, alignement, wrap, opacité, calque, suppression.
    function wireImageFloatingToolbar() {
      const html = imageToolbarHtml();
      wireImageArrowKeys();
      const panel = EditorCore.createFloatingPanel('v2-floating-toolbar v2-image-toolbar', html, imageToolbarAction, imageToolbarInput);
      const controls = controlsOf(panel);
      // Une icône grisée de cette barre ouvre sa bulle (js/lock-bubble.js) ; la Boucle d'une image de colonne Pièces jointes lit le document pour dire pourquoi (LockDiagnostic.forLoop).
      LockBubble.provide(panel.el, button => {
        const node = button.dataset.action === 'var-loop' ? selectedImageNode() : null;
        return node && node.attrs.varTable ? LockDiagnostic.forLoop({ editor, pos: editor.state.selection.from, node, taken: false }) : null;
      });
      // Sélection visuelle recalculée ici (pas via selectNode/deselectNode, peu fiable après un setNodeMarkup) : source de vérité unique.
      EditorCore.registerFloatingPanel(panel);
      const check = ({ transaction } = {}) => {
        // Le blur de l'éditeur (un clic ailleurs dans la page) est une transaction de plus, mais ne change ni la sélection ni le document : la
        // traiter rouvrirait la barre que le filet de editor-core.js vient de fermer (clic hors de .tiptap et hors de la barre).
        if (transaction && transaction.getMeta('blur')) return;
        // Pas de garde hasFocus() ici (contrairement à wireTableFloatingToolbar) : le panneau contient un vrai contrôle de formulaire (le curseur
        // d'opacité), voir wireVariableFloatingToolbar pour le détail. La fermeture au clic hors du panneau est gérée par
        // hideFloatingContextToolbars (js/editor-core.js) ; ici, seule la sélection décide.
        document.querySelectorAll('.tiptap .editor-image-view.editor-image-selected').forEach(el => el.classList.remove('editor-image-selected'));
        if (!selectedImageNode()) { closeReshapeMenu(); panel.hide(); return; }
        // La fenêtre de condition ouverte sur l'image garde sa barre masquée, comme celle d'une bulle (variableWindowOpen).
        if (variableWindowOpen()) { closeReshapeMenu(); panel.hide(); return; }
        const dom = editor.view.nodeDOM(editor.state.selection.from);
        const img = dom && dom.querySelector && dom.querySelector('img');
        if (!img) { closeReshapeMenu(); panel.hide(); return; }
        dom.classList.add('editor-image-selected');
        // Éditeur masqué (Lecture, résumé d'un macro-modèle) : l'image reste la sélection mais n'a plus de boîte, et floating-ui poserait la barre en
        // haut à gauche (8, 8), par-dessus la barre du haut et son bouton « Exporter ». Une transaction qui arrive alors - le choix du type d'export
        // en Lecture entre dans l'historique (HistoryMarkers.track) par l'éditeur masqué - ne doit pas la rouvrir : même garde que la barre d'une bulle
        // (variableToolbarCheck). La classe de sélection, posée plus haut, reste : l'image est toujours sélectionnée au retour en Édition.
        if (!img.getClientRects().length) { panel.hide(); return; }
        syncImageToolbar(controls);
        panel.show(img, imageBarOptions);
      };
      editor.on('selectionUpdate', check);
      editor.on('transaction', check);
    }

    return { wireImageFloatingToolbar };
  })();

  // Une fenêtre (condition, autres attributs, boucle, liste, calcul) est ouverte sur une bulle : sa barre reste masquée tant qu'elle l'est - son niveau,
  // sous les fenêtres, la cacherait de toute façon derrière le voile - et le champ texte qui porte la bulle ne remplace pas son document (js/field-editor.js).
  // `except` : la fenêtre dont la barre est celle d'un champ qu'elle porte (le sinon de js/variable-condition.js) - cette fenêtre-là est ouverte tant que le champ vit,
  // elle ne cache pas sa propre barre ; la fenêtre de condition ouverte par-dessus elle, pour une variable du champ, la cache. 'condition' : la fenêtre de condition ; 'loop' :
  // la fenêtre de la boucle (le texte « Si aucune ligne », js/variable-loop.js).
  function variableWindowOpen(except) {
    return VariableCondition.isOpen(except === 'condition' ? 1 : 0) || VariableLinkedAttrs.isOpen() || (except !== 'loop' && VariableLoop.isOpen()) || VariableList.isOpen() || VariableCalc.isOpen() || ConditionalStyleWindow.isOpen();
  }

  // La barre flottante d'une bulle #Variable pour UN éditeur : celui du document (wireVariableFloatingToolbar) ou celui d'un champ texte (Objet, À, Cc,
  // Cci, nom du PDF, js/field-editor.js:attachVariableToolbar). Tout ce qui suit lit `editor`, le paramètre, qui cache celui du module : une barre par
  // éditeur, chacune sur sa propre sélection. `options.field` : la barre d'un champ texte, qui n'écrit qu'une ligne de texte - la boucle n'y est que « dans
  // la phrase », « Un document par valeur » n'a pas d'objet, le zéro s'y écrit toujours et un Oui / Non y garde « true » / « false » (Variables.formatValue,
  // `rawNumbers`). `options.sinon` : le champ est le « Sinon afficher » d'un bloc, d'une valeur ou d'une bulle (js/variable-condition.js) ou le texte « Si aucune ligne » d'une boucle (js/variable-loop.js), qui s'écrit dans le document : même
  // barre qu'un champ, mais le zéro et les cases Oui / Non s'y règlent comme dans le document. `options.hostWindow` : la fenêtre qui porte ce champ (variableWindowOpen).
  // `options.ownerEl` : l'élément du champ, dont un clic ne ferme pas la barre (EditorCore.registerFloatingPanel).
  function createVariableToolbar(editor, options) {
    const inField = !!(options && options.field);
    // Un champ qui s'écrit en texte brut (l'objet d'un e-mail) : la valeur d'une variable y est celle de Grist, sans la mise en forme du document.
    const rawText = inField && !(options && options.sinon);
    // La fenêtre de la boucle porte un champ (son texte « Si aucune ligne ») et n'existe qu'une fois : tant qu'elle est ouverte, la barre d'une variable d'un champ - le sien, ou le
    // « Sinon afficher » d'une fenêtre de condition ouverte par-dessus - ne peut pas en ouvrir une seconde.
    const loopWindowTaken = () => inField && VariableLoop.isOpen();
    // Relit la sélection et remet la barre à jour (posé par wireToolbar) : pour un geste qui ne change pas le document et qui doit pourtant se voir (« Comme dans Grist » qui
    // trouve la colonne réglée autrement qu'il n'y paraissait).
    let refreshToolbar = () => {};

    const { variableToolbarHtml } = createVariableToolbarHtml();

    const { isFormatKind, variableTarget, variableColumnType } = createVariableTarget({ editor });

    const { patchVariableFormat, applyVariableFormat, gristFormatOf } = createVariableFormat({ editor, rawText, refreshToolbar: (...args) => refreshToolbar(...args), isFormatKind, variableTarget, variableColumnType });

    const { onVariableAction, onVariableInput } = createVariableHandlers({ editor, inField, loopWindowTaken, isFormatKind, variableTarget, patchVariableFormat, applyVariableFormat });

    const { setLabeled, greyOut, syncColumnButton, syncNameRow, syncListButton, syncConditionButton, syncStyleButton, showCalcEdit } = createVariableButtons({ editor, inField });

    const { syncConditionalState, syncBoolButtons } = createConditionalState({ greyOut, syncColumnButton, syncNameRow, syncListButton, syncConditionButton, showCalcEdit });

    const { syncVariableState } = createVariableState({ editor, inField, rawText, loopWindowTaken, variableColumnType, gristFormatOf, setLabeled, greyOut, syncColumnButton, syncNameRow, syncListButton, syncConditionButton, showCalcEdit, syncBoolButtons });

    const { wireToolbar } = createVariableToolbarWiring({ editor, options, inField, rawText, loopWindowTaken, setRefreshToolbar: value => { refreshToolbar = value; }, variableToolbarHtml, isFormatKind, variableTarget, variableColumnType, onVariableAction, onVariableInput, syncConditionalState, syncBoolButtons, syncVariableState, syncStyleButton });

    return { wire: wireToolbar };
  }

  // Les trois boutons Jour / Mois / Année d'une barre de date, écrits UNE seule fois pour la barre d'une bulle et celle de la puce « Date du jour » : leurs lettres suivent la langue de
  // la page (J M A en français, D M Y en anglais, cf. dev-tests/verify-code-hygiene.mjs). `action` : le début de leur action (« date-part », « chip-date-part ») ; `pressed` : la barre
  // de la puce donne à chaque bouton son nom accessible et son état allumé (aria-pressed), celle d'une bulle les pose à l'ouverture.
  function dateSegmentButtons(action, pressed) {
    const parts = { day: ['varFmt.showDay', 'varFmt.dayLetter'], month: ['varFmt.showMonth', 'varFmt.monthLetter'], year: ['varFmt.showYear', 'varFmt.yearLetter'] };
    return Object.keys(parts).map(part => {
      const title = I18n.t(parts[part][0]);
      return `<button data-action="${action}:${part}" title="${title}"${pressed ? ` aria-label="${title}" aria-pressed="true"` : ''}>${I18n.t(parts[part][1])}</button>`;
    }).join('');
  }

  function createVariableToolbarHtml() {
    // Le HTML de la barre d'une bulle : les boutons de gauche, puis les sous-panneaux de format (nombre, date, Oui / Non)

    function variableToolbarHtml() {
      return [
        // Le nom ENTIER de la variable et « Autre colonne… » (syncNameRow) : caché tant que la sélection n'est pas une bulle du document ; la pastille d'une case étroite coupe le milieu de son nom (css/variable-actions.css).
        '<div class="v2-varbadge-name" data-var-name hidden>',
        '<span class="v2-varbadge-name-text" data-role="var-name"></span>',
        `<button data-action="var-pick-column" title="${I18n.t('varToolbar.otherColumn')}" aria-label="${I18n.t('varToolbar.otherColumn')}">${I18n.t('varToolbar.otherColumnButton')}</button>`,
        '</div>',
        '<div class="v2-varbadge-actions">',
        `<button data-action="calc-edit" title="${I18n.t('varToolbar.calcEdit')}" aria-label="${I18n.t('varToolbar.calcEdit')}" hidden>${Icons.svg('calc')}</button>`,
        `<button data-action="var-condition" title="${I18n.t('varToolbar.condition')}" aria-label="${I18n.t('varToolbar.condition')}">${Icons.svg('varCondition')}</button>`,
        `<button data-action="var-style" title="${I18n.t('varToolbar.style')}" aria-label="${I18n.t('varToolbar.style')}">${Icons.svg('varStyle')}</button>`,
        `<button data-action="var-linked" title="${I18n.t('varToolbar.linked')}" aria-label="${I18n.t('varToolbar.linked')}">${Icons.svg('varLinked')}</button>`,
        `<button data-action="var-loop" title="${I18n.t('varToolbar.loop')}" aria-label="${I18n.t('varToolbar.loop')}">${Icons.svg('varLoop')}</button>`,
        `<button data-action="var-list" title="${I18n.t('varToolbar.list')}" aria-label="${I18n.t('varToolbar.list')}">${Icons.svg('varList')}</button>`,
        // « Champ à remplir » (extension « Champs à remplir », js/fill-entry.js:syncButton) : là seulement quand GFS a activé l'extension - sans elle on ne peut pas créer de champ, et rien n'est grisé à la place.
        `<button data-action="var-fill" title="${I18n.t('fill.toolbar.title')}" aria-label="${I18n.t('fill.toolbar.title')}" hidden>${Icons.svg('varFill')}</button>`,
        `<button data-action="var-column" title="${I18n.t('varToolbar.columnBroken')}" aria-label="${I18n.t('varToolbar.columnBroken')}" hidden>${Icons.svg('varColumn')}</button>`,
        // « Lien… » : le bouton d'une bulle dont le lien ne trouve aucune ligne pour la ligne sélectionnée (orange, VariableColumn.isMissAt). Un mot et non une icône : aucune icône ne dit
        // « revoir la règle de liaison » sans faire doublon avec « Colonne… », et une icône est une fonction.
        `<button data-action="var-link" title="${I18n.t('varToolbar.linkMiss')}" aria-label="${I18n.t('varToolbar.linkMiss')}" hidden>${I18n.t('varToolbar.linkButton')}</button>`,
        '</div>',
      ].join('') + variableFormatHtml();
    }

    // Les sous-panneaux de format d'une bulle (Comme dans Grist, nombre, date, Oui / Non), précédés de leur séparateur : ceux de la barre d'une bulle et ceux de la barre d'une pastille « @ »
    // (createMentionToolbar), écrits une seule fois. Ce que la barre en montre suit le type de la colonne (showVariableFormatPanels).
    function variableFormatHtml() {
      const dateOptions = datePresetOptionsHtml();
      const timeOptions = timeOptionsHtml(true);
      const boolTitles = { accentStrike: 'varFmt.boolAccentStrike', classic: 'list.checklistClassic.tip', accentPlain: 'list.checklistAccentPlain.tip', text: 'varFmt.boolTextTitle' };
      return [
        '<span class="v2-floating-sep" data-var-sep></span>',
        // « Comme dans Grist » : pour une colonne nombre ou date seulement (showVariableFormatPanels) ; son info-bulle dit ce que le bouton écrirait, ou pourquoi il est
        // grisé (syncGristButton).
        '<div data-var-panel="grist" hidden>',
        `<button data-action="grist-format" title="${I18n.t('varFmt.grist')}" aria-label="${I18n.t('varFmt.grist')}">${Icons.svg('gristFormat')}</button>`,
        '<span class="v2-floating-sep"></span>',
        '</div>',
        '<div data-var-panel="number">',
        '<span class="v2-varfmt-seg">',
        `<button data-action="num-style:fr" title="${I18n.t('varFmt.styleFr')}">FR</button>`,
        `<button data-action="num-style:us" title="${I18n.t('varFmt.styleUs')}">US</button>`,
        `<button data-action="num-style:none" title="${I18n.t('varFmt.styleNone')}">—</button>`,
        '</span>',
        `<select data-role="num-decimals" title="${I18n.t('varFmt.decimals')}"><option value="">${I18n.t('varFmt.decimalsAuto')}</option><option value="0">0</option><option value="1">1</option><option value="2">2</option><option value="3">3</option><option value="range" hidden></option></select>`,
        `<input type="text" data-role="num-currency" placeholder="${I18n.t('varFmt.currencyPlaceholder')}" title="${I18n.t('varFmt.currencyTitle')}" maxlength="6">`,
        `<button data-action="num-percent" title="${I18n.t('varFmt.percentTitle')}" aria-label="${I18n.t('varFmt.percentTitle')}" aria-pressed="false">%</button>`,
        '<span class="v2-floating-sep"></span>',
        `<button data-action="num-words" title="${I18n.t('varFmt.wordsNumberTitle')}">${I18n.t('varFmt.wordsButton')}</button>`,
        '<span class="v2-floating-sep"></span>',
        `<button data-action="num-zero" title="${I18n.t('varFmt.zero')}" aria-label="${I18n.t('varFmt.zero')}" aria-pressed="true">${Icons.svg('zeroToggle')}</button>`,
        '</div>',
        '<div data-var-panel="date" hidden>',
        '<span class="v2-varfmt-seg">',
        dateSegmentButtons('date-part', false),
        '</span>',
        `<select data-role="date-preset" title="${I18n.t('varFmt.datePreset')}">${dateOptions}</select>`,
        // L'heure : pour une colonne « Date et heure » seulement (showVariableFormatPanels) ; « Sans heure » est l'écriture d'avant ce réglage.
        `<select data-role="date-time" title="${I18n.t('varFmt.time')}" aria-label="${I18n.t('varFmt.time')}" hidden>${timeOptions}</select>`,
        '<span class="v2-floating-sep"></span>',
        `<button data-action="date-words" title="${I18n.t('varFmt.wordsDateTitle')}">${I18n.t('varFmt.wordsButton')}</button>`,
        '</div>',
        // Colonne Oui / Non : les trois cases de la liste à cases (mêmes icônes, mêmes noms) puis le texte « vrai / faux ».
        '<div data-var-panel="bool" hidden>',
        '<span class="v2-varfmt-seg">',
        VariableFormat.BOOL_CHECKBOX_STYLES.map(style => `<button data-action="bool-style:${style}" title="${I18n.t(boolTitles[style])}" aria-label="${I18n.t(boolTitles[style])}">${Icons.svg('checklist' + style.charAt(0).toUpperCase() + style.slice(1))}</button>`).join(''),
        `<button data-action="bool-style:text" title="${I18n.t(boolTitles.text)}" aria-label="${I18n.t(boolTitles.text)}">${I18n.t('varFmt.boolTextButton')}</button>`,
        '</span>',
        '</div>',
        // « Région » : la région dans laquelle CETTE variable écrit sa date ou son nombre (attribut `locale`, posé à son ajout) ; pour une bulle de colonne nombre ou date seulement, jamais dans une pastille « @ »,
        // un calcul ni un champ texte (showFormatPanels). « Document » retire le choix : la bulle suit de nouveau le réglage du document.
        '<div data-var-panel="region" hidden>',
        '<span class="v2-floating-sep"></span>',
        `<select data-role="var-region" aria-label="${I18n.t('varFmt.region.title')}">${regionOptionsHtml()}</select>`,
        '</div>',
      ].join('');
    }

    return { variableToolbarHtml, variableFormatHtml };
  }

  function createVariableTarget({ editor }) {
    // La cible de la barre d'une bulle (ce que la sélection désigne) et le type de sa colonne

    // Ce que la barre règle, d'après la sélection : une bulle (`badge`, variable) ou un `calc`, un bloc de texte conditionnel (`block`, clic sur son
    // étiquette), une case conditionnelle (`checkbox`, clic sur sa puce) ou une valeur conditionnelle (`value` : le curseur dans son texte, ou la
    // valeur sélectionnée en entier ; une sélection qui déborde ne l'ouvre pas). { kind, node, pos } ou null. Un seul cas à la fois : un nœud
    // sélectionné n'a qu'un type, et le curseur ne désigne une valeur que sans nœud sélectionné.
    const NODE_KINDS = { varBadge: 'badge', calcBadge: 'calc', conditionalText: 'block', conditionalCheckbox: 'checkbox', conditionalValue: 'value' };
    const isFormatKind = kind => kind === 'badge' || kind === 'calc';
    function variableTarget() {
      const { selection } = editor.state;
      if (selection.node) {
        const kind = selection.node.type && NODE_KINDS[selection.node.type.name];
        return kind ? { kind, node: selection.node, pos: selection.from } : null;
      }
      const { $from, $to } = selection;
      for (let depth = $from.depth; depth > 0; depth--) {
        const node = $from.node(depth);
        if (node.type.name === 'conditionalValue') return ($to.depth >= depth && $to.node(depth) === node) ? { kind: 'value', node, pos: $from.before(depth) } : null;
      }
      return null;
    }
    // Le type de colonne d'un calcul est « Numérique » : son résultat est un nombre, écrit et caché à zéro comme celui d'une colonne Numérique
    // (Variables.resolveCalcResult).
    function variableColumnType(node) { return node.type.name === 'calcBadge' ? 'Numeric' : GristAPI.getColumnType(node.attrs.table, node.attrs.column); }

    return { isFormatKind, variableTarget, variableColumnType };
  }

  function createVariableFormat({ editor, rawText, refreshToolbar, isFormatKind, variableTarget, variableColumnType, refit }) {
    // Le format d'une bulle ou d'un calcul

    // `setVariableFormat` le remplace (null = format vide), `patchVariableFormat` fusionne dans l'existant.
    // `refit` : ce qui reste à mettre à jour dans les attributs d'un élément dont le format change (le nom que garde une pastille « @ », cf. Mention.refit).
    const setVariableFormat = ({ node, pos }, format) => EditorCore.patchNodeAndReselect(editor, pos, refit ? refit(Object.assign({}, node.attrs, { format })) : Object.assign({}, node.attrs, { format }));
    // Une clé laissée à `undefined` est retirée du format (« Sans heure » : le format garde la forme d'avant ce réglage).
    const patchVariableFormat = (t, patch) => {
      const next = Object.assign({}, t.node.attrs.format, patch);
      Object.keys(next).forEach(key => { if (next[key] === undefined) delete next[key]; });
      setVariableFormat(t, next);
    };
    // Le format que « Comme dans Grist » donne à cette variable, d'après la colonne qu'elle écrit : { format, exact } ou { refusal, detail } (VariableFormat.gristColumnFormat) ;
    // un calcul n'a pas de colonne Grist.
    function gristFormatOf(node) {
      if (node.type.name === 'calcBadge') return { refusal: 'calc' };
      const { table, column } = node.attrs;
      return VariableFormat.withRegion(node.attrs.locale, () => VariableFormat.gristColumnFormat(GristAPI.getColumnType(table, column), GristAPI.getColumnFormatOptions(table, column),
        VariableFormat.documentCurrency(GristAPI.getDocumentSettings()), VariableFormat.formatLocale()));
    }
    // Pose le format de la colonne Grist en une seule opération (un seul « Annuler »). Les réglages de la colonne sont relus d'abord : ils ont pu changer dans Grist depuis la
    // dernière lecture du schéma, et le bouton écrit ce que Grist montre maintenant. Si la sélection a bougé pendant la lecture, ou si la colonne n'a plus de format que le
    // widget sait écrire, rien n'est posé et la barre se met à jour (le bouton se grise, avec sa raison).
    async function applyGristColumnFormat(t) {
      await GristAPI.refreshColumnTypes();
      const now = variableTarget();
      if (!now || !isFormatKind(now.kind) || now.pos !== t.pos || now.node.type !== t.node.type) return;
      const result = gristFormatOf(now.node);
      const next = result.refusal ? null : VariableFormat.applyGristFormat(now.node.attrs.format, result.format);
      if (next && !VariableFormat.sameFormat(next, now.node.attrs.format)) setVariableFormat(now, next);
      else refreshToolbar();
    }
    function applyVariableFormat(t, action) {
      const [name, arg] = action.split(':');
      const format = t.node.attrs.format || {};
      switch (name) {
        case 'num-style': patchVariableFormat(t, { type: 'number', style: arg }); break;
        // Enfoncé (0 barré), le zéro ne s'écrit pas - c'est l'écriture par défaut -, relâché la bulle l'affiche (`zero: 'show'`). Sans `type:
        // 'number'`, pour ne pas poser de style à la place de celui que la barre annonce déjà (FR, ou US en interface anglaise) ; revenir à
        // l'écriture par défaut retire la clé, et une bulle sans autre réglage retrouve un format vide.
        case 'num-zero': {
          // Grisé dans un champ texte (syncNumberFormat) : le zéro s'y écrit toujours.
          if (rawText) break;
          const next = Object.assign({}, format);
          if (Variables.zeroHidden(format, variableColumnType(t.node))) next.zero = 'show'; else delete next.zero;
          setVariableFormat(t, Object.keys(next).length ? next : null);
          break;
        }
        // « Lettres » et « % » s'excluent (le pourcentage ne s'écrit pas en toutes lettres) : le dernier choisi reste, comme la devise, qu'un pourcentage ne porte pas.
        case 'num-words': patchVariableFormat(t, { type: 'number', words: !format.words, percent: undefined }); break;
        case 'num-percent': patchVariableFormat(t, format.percent ? { type: 'number', percent: undefined } : { type: 'number', percent: true, currency: undefined, words: undefined }); break;
        case 'grist-format': applyGristColumnFormat(t); break;
        // Le dernier composant J/M/A actif ne peut pas être désactivé (date vide sinon).
        case 'date-part': {
          const active = ['day', 'month', 'year'].filter(part => format[part] !== false);
          if (active.length === 1 && active[0] === arg) break;
          patchVariableFormat(t, { type: 'date', [arg]: format[arg] === false });
          break;
        }
        case 'date-words': patchVariableFormat(t, { type: 'date', words: !format.words }); break;
        // Oui / Non : le style remplace tout le format (une colonne passée de nombre à Oui / Non ne garde pas ses décimales). « vrai / faux » est
        // l'écriture par défaut : la choisir retire le réglage, la bulle retrouve un format vide (sans le point bleu d'une bulle réglée), comme le
        // bouton du zéro d'un nombre.
        case 'bool-style':
          if (arg === 'text') setVariableFormat(t, null);
          else if (VariableFormat.isCheckboxStyle(arg)) setVariableFormat(t, { type: 'bool', style: arg });
          break;
      }
    }

    return { patchVariableFormat, applyVariableFormat, gristFormatOf };
  }

  function createVariableHandlers({ editor, inField, loopWindowTaken, isFormatKind, variableTarget, patchVariableFormat, applyVariableFormat }) {
    // Ce que fait un clic dans la barre d'une bulle, et un réglage de son format

    // Les fenêtres des boutons de gauche, ouvertes sur la bulle sélectionnée ; position capturée au clic, la fenêtre retire ensuite le focus de
    // l'éditeur. Un bouton grisé (cf. syncVariableState) ne fait rien. « Autres attributs » : variable d'une autre table (déjà liée à l'insertion)
    // ou colonne Référence de la table de la page, règle tenue par js/variable-linked-attrs.js.
    const WINDOWS = {
      'var-condition': (node, pos) => VariableCondition.openAt(editor, pos),
      'var-style': (node, pos) => ConditionalStyleWindow.openAt(editor, pos),
      'var-linked': (node, pos) => { if (VariableLinkedAttrs.isAvailable(node.attrs)) VariableLinkedAttrs.openAt(editor, pos); },
      'var-loop': (node, pos) => { if (VariableLoop.status(editor, pos, node).enabled && !loopWindowTaken()) VariableLoop.openAt(editor, pos, { inlineOnly: inField }); },
      'var-list': (node, pos) => { if (VariableList.status(node).enabled) VariableList.openAt(editor, pos, { field: inField }); },
      'var-column': (node, pos) => VariableColumn.openAt(editor, pos),
      // « Autre colonne… » de la ligne du nom (syncNameRow) : la même liste, sur une variable saine.
      'var-pick-column': (node, pos) => VariableColumn.openAt(editor, pos),
      'var-fill': (node, pos) => FillEntry.openAt(editor, pos),
      // La fenêtre du lien de la table de la bulle : la règle enregistrée, Editor.refreshLinkState relit alors le verdict (Variables.editLinkRule).
      'var-link': node => { Variables.editLinkRule(node.attrs.table).catch(e => console.warn('[floating-toolbars] fenêtre du lien impossible', e)); },
    };
    function onVariableAction(action) {
      const t = variableTarget();
      if (!t) return;
      const { kind, node, pos } = t;
      if (action === 'calc-edit') { if (kind === 'calc') VariableCalc.openAt(editor, pos); return; }
      const open = WINDOWS[action];
      if (open) {
        // Un bloc, une valeur et une case n'ont que la condition ; un calcul la condition et la mise en forme, pas les deux boutons que syncVariableState grise (autres attributs,
        // boucle). La mise en forme selon la ligne : tous sauf la case, et ni dans un champ texte (grisé par syncStyleButton).
        const styled = action === 'var-style' && kind !== 'checkbox' && !inField;
        if (kind === 'badge' || action === 'var-condition' || styled) open(node, pos);
      } else if (kind === 'checkbox') {
        if (action.indexOf('bool-style:') === 0 && VariableFormat.isCheckboxStyle(action.slice(11))) {
          EditorCore.patchNodeAndReselect(editor, pos, Object.assign({}, node.attrs, { style: action.slice(11) }));
        }
      } else if (isFormatKind(kind)) {
        applyVariableFormat(t, action);
      }
    }
    function onVariableInput(role, value) {
      const t = variableTarget();
      if (!t || !isFormatKind(t.kind)) return;
      // Choisir un nombre de décimales remplace le « de x à y » que « Comme dans Grist » a pu poser (maxDecimals) ; une devise remplace le pourcentage.
      if (role === 'num-decimals') patchVariableFormat(t, { type: 'number', decimals: value === '' ? null : parseInt(value, 10), maxDecimals: undefined });
      else if (role === 'num-currency') patchVariableFormat(t, value.trim() ? { type: 'number', currency: value.trim(), percent: undefined } : { type: 'number', currency: '' });
      else if (role === 'date-preset') patchVariableFormat(t, { type: 'date', preset: value });
      else if (role === 'date-time') patchVariableFormat(t, { type: 'date', time: value || undefined });
      // La région de CETTE variable (« Document » : sans région propre, elle suit de nouveau le document) : un seul pas d'historique, la valeur s'écrit aussitôt dans la nouvelle région.
      else if (role === 'var-region' && t.node.type.name === 'varBadge' && !inField) {
        const locale = VariableFormat.isRegion(value) ? value : null;
        if (locale !== (VariableFormat.isRegion(t.node.attrs.locale) ? t.node.attrs.locale : null)) EditorCore.patchNodeAndReselect(editor, t.pos, Object.assign({}, t.node.attrs, { locale }));
      }
    }

    return { onVariableAction, onVariableInput };
  }

  function createVariableButtons({ editor, inField }) {
    // Les boutons de gauche de la barre d'une bulle : grisés, actifs ou cachés selon la sélection. `ui` : les contrôles de la barre

    // Bouton grisé ou actif dont le nom accessible suit l'info-bulle.
    function setLabeled(ui, action, disabled, title) {
      ui.setDisabled(action, disabled, title);
      const btn = ui.button(action);
      if (btn) btn.setAttribute('aria-label', title);
    }
    // Bouton sans objet pour la sélection : grisé (jamais retiré) et éteint, sa raison en info-bulle.
    function greyOut(ui, action, reasonKey) {
      ui.setDisabled(action, true, I18n.t(reasonKey));
      ui.setActive(action, false);
    }
    // « Colonne… » : là seulement sur une variable cassée (la bulle rouge : colonne, chemin ou table disparus dans Grist), pour y choisir la bonne
    // colonne, ou sans lien (la bulle orange : sa table n'a plus de lien avec la page), pour y refaire le lien en choisissant sa colonne ; absente -
    // cachée, pas grisée : demande expresse, exception à « rien ne disparaît » - d'une variable saine, d'un calcul (même cassé), d'un bloc de texte,
    // d'une valeur et d'une case conditionnelle. Relue à chaque ouverture de la barre : une variable réparée la perd. `pos` : la place de la bulle
    // (une variable sans lien l'est selon l'endroit où elle est, VariableColumn.isUnlinkedAt).
    function syncColumnButton(ui, node, pos) {
      const btn = ui.button('var-column');
      if (!btn) return;
      const isVariable = node.type.name === 'varBadge';
      const broken = isVariable && VariableColumn.isBroken(node.attrs);
      const unlinked = isVariable && pos != null && VariableColumn.isUnlinkedAt(editor, pos, node.attrs);
      btn.hidden = !broken && !unlinked;
      if (broken || unlinked) setLabeled(ui, 'var-column', false, I18n.t(broken ? 'varToolbar.columnBroken' : 'varToolbar.columnUnlinked'));
      // « Lien… » : là seulement quand la bulle est orange parce que son lien ne trouve aucune ligne pour la ligne sélectionnée (VariableColumn.isMissAt) ; la raison précise, elle, est
      // l'info-bulle de la bulle.
      const link = ui.button('var-link');
      if (!link) return;
      const miss = isVariable && pos != null && VariableColumn.isMissAt(editor, pos, node.attrs);
      link.hidden = !miss;
      if (miss) setLabeled(ui, 'var-link', false, I18n.t('varToolbar.linkMiss'));
    }
    // « Liste… » : active (bleue) quand la bulle a un réglage de liste, grisée pour une colonne qui n'est pas une liste, une bulle en boucle, un
    // calcul, un bloc de texte, une valeur et une case conditionnelle, avec sa raison en info-bulle. `status` : { active, enabled, title }, comme
    // VariableList.status.
    function syncListButton(ui, status) {
      setLabeled(ui, 'var-list', !status.enabled, status.title);
      ui.setActive('var-list', status.active);
    }
    // La condition garde son nom d'origine pour une bulle, un calcul et un bloc ; une case conditionnelle dit « cochée si… » (une condition d'affichage n'aurait
    // pas de sens pour elle). Jamais grisée : une bulle, un calcul, un bloc, une valeur et une case en ont une. Allumée aussi pour une bulle qui n'a que du texte
    // « Avant » / « Après » : la même fenêtre le règle.
    function syncConditionButton(ui, node, labelKey) {
      const btn = ui.button('var-condition');
      if (!btn) return;
      btn.setAttribute('aria-label', I18n.t(labelKey));
      ui.setDisabled('var-condition', false, I18n.t(labelKey));
      const set = !!ConditionRules.normalizeCondition(node.attrs.condition) || !!VariableFormat.affixes(node.attrs.before, node.attrs.after);
      ui.setActive('var-condition', set);
    }
    // « Mise en forme conditionnelle » (js/conditional-style.js) : allumée quand l'élément a au moins une règle. Grisée - jamais retirée - avec sa raison pour une case
    // conditionnelle (une case n'a ni texte ni couleur à régler ici) et dans un champ texte (objet d'un e-mail, « Sinon afficher » : il écrit une ligne de texte).
    function syncStyleButton(ui, node, kind) {
      const btn = ui.button('var-style');
      if (!btn) return;
      const reasonKey = inField ? 'varToolbar.styleInField' : (kind === 'checkbox' ? 'varToolbar.styleCheckbox' : null);
      setLabeled(ui, 'var-style', !!reasonKey, I18n.t(reasonKey || 'varToolbar.style'));
      ui.setActive('var-style', !reasonKey && ConditionalStyle.isSet(node.attrs.condStyle));
    }
    // La ligne du nom, en tête de la barre d'une variable DU DOCUMENT (jamais celle d'un champ texte : sa pastille n'y est pas coupée, ni celle d'un calcul, d'un bloc ou d'une case) : le nom entier,
    // sur autant de lignes qu'il faut - la pastille d'une case étroite le coupe au milieu, WYSIWYG oblige (css/variable-actions.css) -, rouge quand la variable est cassée, et « Autre colonne… ».
    // Ce bouton fait ce que fait « Colonne… » (js/variable-column.js) ; sur une variable cassée ou sans lien c'est « Colonne… », déjà dans la barre, qui le fait : pas deux fois la même chose,
    // la ligne ne garde alors que le nom. À appeler APRÈS syncColumnButton, dont elle lit le résultat.
    function syncNameRow(ui, node, shown) {
      const row = ui.field('[data-var-name]');
      if (!row) return;
      const show = !!shown && !inField && node.type.name === 'varBadge';
      row.hidden = !show;
      // La barre d'une variable sans réglage de format (un texte) n'est large que de ses boutons : sans plancher, un nom long s'y écrirait sur cinq lignes (css/variable-actions.css : `has-var-name`).
      const toolbarEl = row.closest('.v2-floating-toolbar');
      if (toolbarEl) toolbarEl.classList.toggle('has-var-name', show);
      if (!show) return;
      const label = Variables.triggerChar() + node.attrs.key;
      const text = ui.field('[data-role="var-name"]');
      text.textContent = label;
      text.setAttribute('aria-label', I18n.t('varToolbar.nameLabel', { name: label }));
      text.classList.toggle('is-broken', VariableColumn.isBroken(node.attrs));
      const column = ui.button('var-column');
      const pick = ui.button('var-pick-column');
      if (pick) pick.hidden = !!column && !column.hidden;
    }
    // « Modifier le calcul » n'est là que pour un calcul : un calcul choisi juste avant l'a montré, l'autre sélection le cache.
    function showCalcEdit(ui, shown) {
      const btn = ui.button('calc-edit');
      if (btn) btn.hidden = !shown;
    }

    return { setLabeled, greyOut, syncColumnButton, syncNameRow, syncListButton, syncConditionButton, syncStyleButton, showCalcEdit };
  }

  function createConditionalState({ greyOut, syncColumnButton, syncNameRow, syncListButton, syncConditionButton, showCalcEdit }) {
    // Un bloc de texte conditionnel, une valeur et une case conditionnelle, et les boutons des styles de case

    // Un bloc de texte conditionnel, une valeur et une case ont la même barre : seuls le nom de la condition et les raisons des boutons grisés
    // changent (clés de js/i18n.js).
    const REASONS = {
      block: { condition: 'varToolbar.condition', linked: 'varToolbar.linkedBlock', loop: 'varToolbar.loopBlock', list: 'varToolbar.listBlock' },
      value: { condition: 'varToolbar.condition', linked: 'varToolbar.notForValue', loop: 'varToolbar.loopValue', list: 'varToolbar.notForValue' },
      checkbox: { condition: 'varToolbar.conditionCheckbox', linked: 'varToolbar.linkedCheckbox', loop: 'varToolbar.loopCheckbox', list: 'varToolbar.listCheckbox' },
    };
    function syncConditionalState(ui, node, kind) {
      const why = REASONS[kind];
      syncConditionButton(ui, node, why.condition);
      showCalcEdit(ui, false);
      greyOut(ui, 'var-linked', why.linked);
      greyOut(ui, 'var-loop', why.loop);
      syncListButton(ui, { active: false, enabled: false, title: I18n.t(why.list) });
      syncColumnButton(ui, node);
      syncNameRow(ui, node, false);
      FillEntry.syncButton(ui, node, true);
    }

    // Les boutons des styles de case : celui du style en cours est allumé et enfoncé. « vrai / faux » (`text`) est le style d'une bulle sans
    // réglage ; une case conditionnelle n'a pas ce bouton.
    function syncBoolButtons(ui, currentStyle) {
      VariableFormat.BOOL_CHECKBOX_STYLES.concat('text').forEach(style => {
        const btn = ui.button(`bool-style:${style}`);
        if (!btn) return;
        btn.classList.toggle('is-active', style === currentStyle);
        btn.setAttribute('aria-pressed', style === currentStyle ? 'true' : 'false');
      });
    }

    return { syncConditionalState, syncBoolButtons };
  }

  function createVariableState({ editor, inField, rawText, loopWindowTaken, variableColumnType, gristFormatOf, setLabeled, greyOut, syncColumnButton, syncNameRow, syncListButton, syncConditionButton, showCalcEdit, syncBoolButtons }) {
    // Une variable ou un calcul : la condition, les boutons de gauche et le sous-panneau de format que choisit le type de la colonne

    function syncVariableState(ui, node, pos) {
      syncVariableActions(ui, node, pos);
      syncFormatControls(ui, node, node.attrs.format || {});
      syncRegion(ui, node);
    }
    // La liste « Région » : la région que la bulle a gardée (ou « Document »), et en info-bulle ce qu'elle écrit - une date et un nombre d'exemple - et comment en changer.
    function syncRegion(ui, node) {
      const select = ui.field('select[data-role="var-region"]');
      if (!select || node.type.name !== 'varBadge') return;
      const own = VariableFormat.isRegion(node.attrs.locale) ? node.attrs.locale : '';
      const region = own || VariableFormat.formatLocale();
      select.title = I18n.t(own ? 'varFmt.region.tipOwn' : 'varFmt.region.tipDocument', { name: FormatLocale.nameOf(region), sample: FormatLocale.sampleOf(region) });
      ui.setField('select[data-role="var-region"]', own);
    }
    // Les réglages de format, ceux d'une bulle comme ceux d'une pastille « @ » (createMentionToolbar) : « Comme dans Grist », le nombre, la date et le Oui / Non.
    // Une bulle qui a gardé son format régional (attribut `locale`, posé à l'ajout) montre ses listes, son aperçu et ses réglages par défaut dans CETTE région, pas dans celle du document.
    function syncFormatControls(ui, node, format) {
      VariableFormat.withRegion(node.attrs.locale, () => {
        syncGristButton(ui, node, format);
        syncNumberFormat(ui, node, format);
        syncDateFormat(ui, format);
        // Oui / Non : le style en cours est allumé, « vrai / faux » tant que rien n'est réglé (c'est ce que la bulle écrit).
        syncBoolButtons(ui, VariableFormat.boolStyle(format));
      });
    }

    function syncVariableActions(ui, node, pos) {
      const isCalc = node.type.name === 'calcBadge';
      showCalcEdit(ui, isCalc);
      // La condition d'affichage est la même pour un calcul que pour une variable (la même fenêtre, la même évaluation sur la ligne affichée).
      syncConditionButton(ui, node, 'varToolbar.condition');
      syncColumnButton(ui, node, pos);
      syncNameRow(ui, node, !isCalc);
      FillEntry.syncButton(ui, node, inField);
      if (isCalc) {
        // Un calcul n'a ni autre attribut de sa ligne ni boucle : les deux boutons restent à leur place, grisés, avec leur raison en info-bulle.
        greyOut(ui, 'var-linked', 'varToolbar.notForCalc');
        greyOut(ui, 'var-loop', 'varToolbar.notForCalc');
        syncListButton(ui, { active: false, enabled: false, title: I18n.t('varToolbar.notForCalc') });
      } else {
        syncListButton(ui, VariableList.status(node));
        const linked = VariableLinkedAttrs.isAvailable(node.attrs);
        ui.setDisabled('var-linked', !linked, I18n.t(linked ? 'varToolbar.linked' : 'varToolbar.linkedDisabled'));
        // Boucle : active (bleue) quand posée ; grisée pour une variable qui ne montre qu'une ligne, ou déjà répétée avec une autre bulle
        // (js/variable-loop.js).
        const loop = VariableLoop.status(editor, pos, node);
        const taken = loopWindowTaken();
        ui.setActive('var-loop', loop.active);
        ui.setDisabled('var-loop', !loop.enabled || taken, taken ? I18n.t('varLoop.alreadyOpen') : loop.title);
      }
    }

    // « Comme dans Grist » : son info-bulle dit ce que le bouton écrirait (« Comme dans Grist : 1 234,57 € », suivi de « approché » quand ce n'est pas tout à fait le
    // même texte) ; grisé - jamais retiré -, elle dit pourquoi : la variable est déjà écrite ainsi, c'est un calcul, ou le widget ne sait pas écrire ce format.
    function syncGristButton(ui, node, format) {
      const result = gristFormatOf(node);
      let title;
      let disabled = true;
      if (result.refusal) title = I18n.t('varFmt.gristRefuse.' + result.refusal, { format: result.detail });
      else if (VariableFormat.sameFormat(VariableFormat.applyGristFormat(format, result.format), format)) title = I18n.t('varFmt.gristSame');
      else {
        disabled = false;
        const preview = VariableFormat.gristPreview(GristAPI.getColumnType(node.attrs.table, node.attrs.column), result.format);
        title = I18n.t(result.exact ? 'varFmt.gristTip' : 'varFmt.gristTipApprox', { preview });
      }
      setLabeled(ui, 'grist-format', disabled, title);
    }

    function syncNumberFormat(ui, node, format) {
      const isNumber = format.type === 'number';
      // Repli aligné sur le format régional du document, sauf si un style explicite est déjà posé.
      const defaultStyle = VariableFormat.defaultNumberStyle();
      const style = isNumber ? (format.style || defaultStyle) : defaultStyle;
      ['fr', 'us', 'none'].forEach(name => ui.setActive('num-style:' + name, style === name));
      ui.setActive('num-words', isNumber && format.words);
      ui.section('number').classList.toggle('v2-varfmt-words-active', isNumber && !!format.words);
      // Les décimales : un nombre fixe de 0 à 3, « Auto », ou - ce que « Comme dans Grist » pose - un « de x à y » ou plus de trois, que l'option cachée « range » montre.
      const digits = isNumber ? VariableFormat.decimalDigits(format) : null;
      const range = digits && (digits.min !== digits.max || digits.min > 3);
      const rangeOption = ui.section('number').querySelector('select[data-role="num-decimals"] option[value="range"]');
      if (rangeOption) rangeOption.textContent = range ? I18n.t('varFmt.decimalsRange', { min: digits.min, max: digits.max }) : '';
      ui.setField('select[data-role="num-decimals"]', range ? 'range' : (digits ? String(digits.min) : ''));
      ui.setActive('num-percent', isNumber && !!format.percent);
      const percentButton = ui.button('num-percent');
      if (percentButton) percentButton.setAttribute('aria-pressed', isNumber && format.percent ? 'true' : 'false');
      ui.setField('input[data-role="num-currency"]', isNumber && format.currency ? format.currency : '');
      // Même règle que le rendu (Variables.zeroHidden) : la barre montre ce que le document écrit - bouton enfoncé et 0 barré tant que le zéro ne
      // s'écrit pas. Le trait du 0 se cache par son attribut `display` : remplacer le SVG pendant le mousedown détacherait la cible du clic, que le
      // filet de editor-core.js (clic hors de la barre = on ferme) prendrait pour un clic ailleurs.
      const zeroBtn = ui.button('num-zero');
      if (zeroBtn) {
        // Dans un champ texte, le zéro s'écrit toujours (`rawNumbers`) : le bouton reste là, grisé et relâché, sa raison en info-bulle.
        const zeroOff = !rawText && Variables.zeroHidden(format, variableColumnType(node));
        ui.setActive('num-zero', zeroOff);
        zeroBtn.setAttribute('aria-pressed', zeroOff ? 'true' : 'false');
        const slash = zeroBtn.querySelector('svg path');
        if (slash) slash.setAttribute('display', zeroOff ? 'inline' : 'none');
        ui.setDisabled('num-zero', rawText, I18n.t(rawText ? 'varFmt.zeroInField' : 'varFmt.zero'));
        zeroBtn.setAttribute('aria-label', zeroBtn.title);
      }
    }

    function syncDateFormat(ui, format) {
      ui.refreshWritingLists();
      const isDate = format.type === 'date';
      ui.setField('select[data-role="date-preset"]', isDate && format.preset ? format.preset : VariableFormat.DATE_PRESETS[0].key);
      ui.setField('select[data-role="date-time"]', isDate ? VariableFormat.timeChoiceOf(format.time) : '');
      ['day', 'month', 'year'].forEach(part => ui.setActive('date-part:' + part, !isDate || format[part] !== false));
      ui.setActive('date-words', isDate && format.words);
    }

    return { syncVariableState, syncFormatControls };
  }

  // Les sous-panneaux de format que montre une barre selon le type de la colonne Grist (`type`) : celle d'une bulle et celle d'une pastille « @ ». `rawText` : un champ texte, où un Oui / Non s'écrit
  // « true » / « false » quel que soit le réglage (pas de cases) ; `checkbox` : la case conditionnelle, dont la barre n'a pas « vrai / faux ».
  function showFormatPanels(ui, panel, type, { rawText, checkbox, region }) {
    const isNumber = type === 'Numeric' || type === 'Int';
    // Le type d'une colonne « Date et heure » est « DateTime:<fuseau> » (VariableFormat.isDateType) ; elle seule a la liste « Heure ».
    const isDate = VariableFormat.isDateType(type);
    // Les trois cases : une colonne Oui / Non, et la case conditionnelle - dont la barre n'a pas « vrai / faux », elle est toujours une case.
    // Pas de cases dans un champ texte : un Oui / Non y est écrit « true » / « false », quel que soit le réglage (Variables.formatValue).
    const isBool = !rawText && (type === 'Bool' || !!checkbox);
    ui.section('grist').hidden = !isNumber && !isDate;
    ui.section('number').hidden = !isNumber;
    ui.section('date').hidden = !isDate;
    const timeSelect = panel.el.querySelector('select[data-role="date-time"]');
    if (timeSelect) timeSelect.hidden = !VariableFormat.isDateTimeType(type);
    ui.section('bool').hidden = !isBool;
    // La région d'une variable : une bulle de colonne nombre ou date du document ; ni pastille « @ », ni calcul, ni champ texte (qui écrivent comme le document).
    ui.section('region').hidden = !region || rawText || (!isNumber && !isDate);
    const textButton = ui.button('bool-style:text');
    if (textButton) textButton.hidden = !!checkbox;
    panel.el.querySelector('[data-var-sep]').hidden = !isNumber && !isDate && !isBool;
  }

  function createVariableToolbarWiring({ editor, options, inField, rawText, loopWindowTaken, setRefreshToolbar, variableToolbarHtml, isFormatKind, variableTarget, variableColumnType, onVariableAction, onVariableInput, syncConditionalState, syncBoolButtons, syncVariableState, syncStyleButton }) {
    // Barre flottante d'une bulle #Variable : ce qu'elle montre selon la sélection, où elle se pose, et son câblage

    function showVariableFormatPanels(ui, panel, kind, node) {
      showFormatPanels(ui, panel, isFormatKind(kind) ? variableColumnType(node) : null, { rawText, checkbox: kind === 'checkbox', region: kind === 'badge' });
    }

    function variableToolbarCheck(panel, ui) {
      return ({ transaction } = {}) => {
        // Le blur de l'éditeur est ignoré : cf. wireImageFloatingToolbar.
        if (transaction && transaction.getMeta('blur')) return;
        // Pas de garde hasFocus() ni document.activeElement ici : le panneau contient de vrais contrôles de formulaire (nombre de décimales, format
        // de date, devise). Cliquer dessus déplace le focus hors de l'éditeur (editor.view.hasFocus() devient faux), mais un <select> ne reçoit pas
        // toujours le focus de façon fiable ni synchrone : contrôler `panel.el.contains(document.activeElement)` fermait la barre au moment où la
        // liste native s'ouvrait. La fermeture au clic hors du panneau est gérée par hideFloatingContextToolbars (js/editor-core.js), sur la cible
        // du mousedown, fiable y compris pour un <select> ; ici, seule la sélection décide.
        const t = variableTarget();
        if (!t) { panel.hide(); return; }
        if (variableWindowOpen(options && options.hostWindow)) { panel.hide(); return; }
        const { kind, node, pos } = t;
        showVariableFormatPanels(ui, panel, kind, node);
        const dom = editor.view.nodeDOM(pos);
        // Éditeur masqué (Lecture, résumé d'un macro-modèle) : la bulle reste sélectionnée mais n'a plus de boîte, et floating-ui poserait la barre
        // en haut à gauche (8, 8) - une transaction qui arrive alors (le blur de l'éditeur à un clic sur « Lecture », par exemple) ne doit pas la
        // rouvrir.
        if (!dom || !dom.getClientRects().length) { panel.hide(); return; }
        if (isFormatKind(kind)) syncVariableState(ui, node, pos);
        else syncConditionalState(ui, node, kind);
        syncStyleButton(ui, node, kind);
        if (kind === 'checkbox') syncBoolButtons(ui, ConditionalCheckbox.styleOf(node.attrs.style));
        // Un bloc de texte conditionnel : la barre s'ancre sur son étiquette (en haut à gauche), pas au milieu de sa largeur.
        panel.show(kind === 'block' ? (dom.querySelector && dom.querySelector(':scope > .conditional-text-tag')) || dom : dom, inField ? undefined : anchoredBarOptions);
      };
    }

    // Barre flottante d'une bulle #Variable (même modèle que l'image), ouverte sur toutes les variables : en tête, pour une variable du document, le nom ENTIER de la variable et « Autre colonne… »
    // (syncNameRow : la pastille d'une case étroite en coupe le milieu) ; un groupe d'actions à gauche (condition
    // d'affichage, autres attributs de la même ligne, boucle sur les lignes liées, liste des valeurs d'une colonne Liste de choix ou de références,
    // et, seulement sur une variable cassée, le choix d'une autre colonne), puis, pour une colonne nombre, date ou Oui / Non seulement, le
    // sous-panneau de format choisi par le type de la colonne Grist (Oui /
    // Non : trois cases et « vrai / faux »). Une bulle « Calcul » (js/variable-calc.js) ouvre la même barre : « Modifier le calcul » prend la place du
    // groupe d'actions (condition, autres attributs et boucle sont grisés, sans objet pour une formule), avec le réglage nombre puisque son résultat
    // est un nombre.
    function wireToolbar() {
      const panel = EditorCore.createFloatingPanel('v2-floating-toolbar v2-varfmt-toolbar', variableToolbarHtml(), onVariableAction, onVariableInput);
      EditorCore.registerFloatingPanel(panel, inField ? options.ownerEl : null);
      // Une icône grisée de cette barre ouvre sa bulle (js/lock-bubble.js) ; celle de la Boucle sait lire le document pour dire pourquoi (LockDiagnostic.forLoop), les autres disent la phrase de leur info-bulle.
      LockBubble.provide(panel.el, button => {
        const target = button.dataset.action === 'var-loop' ? variableTarget() : null;
        return target && isFormatKind(target.kind) ? LockDiagnostic.forLoop({ editor, pos: target.pos, node: target.node, taken: loopWindowTaken() }) : null;
      });
      const ui = Object.assign(controlsOf(panel), { section: name => panel.el.querySelector(`[data-var-panel="${name}"]`) });
      const check = variableToolbarCheck(panel, ui);
      setRefreshToolbar(() => check());
      editor.on('selectionUpdate', check);
      editor.on('transaction', check);
      return panel;
    }

    return { wireToolbar };
  }


  // La barre de la bulle du document : câblée une seule fois, à la création de l'éditeur (Editor.init).
  function wireVariableFloatingToolbar() { return createVariableToolbar(editor).wire(); }
  // La barre des bulles d'un champ texte : une par champ, sur son propre éditeur ; `ownerEl` est l'élément du champ. `extra` : les réglages d'un champ porté par une
  // fenêtre (`sinon`, `hostWindow`, createVariableToolbar) et `windowEl`, l'élément de cette fenêtre : la barre passe devant elle.
  function attachVariableToolbar(fieldEditor, ownerEl, extra) {
    const panel = createVariableToolbar(fieldEditor, Object.assign({ field: true, ownerEl }, extra)).wire();
    if (extra && extra.windowEl) Layers.above(panel.el, extra.windowEl);
    return panel;
  }

  // La barre flottante d'une puce (date, heure, email, nom, n° de ligne) pour UN éditeur (celui du document ou celui d'un champ texte, comme createVariableToolbar) : « Mise en forme
  // conditionnelle » (js/conditional-style-window.js), et les réglages d'écriture que la bulle d'une colonne de même nature a déjà.
  // - La puce « Heure actuelle » : la liste « Heure » d'une bulle sur une colonne « Date et heure » (VariableFormat.timeChoices : 14:30, 14 h 30, 2:30 PM, 2:30pm), sans « Sans heure » - une puce
  //   écrit toujours une heure. Une puce sans réglage écrit sur 24 heures (« 14:30 »), comme avant ce choix : choisir cette écriture retire le réglage (`data-chip-time`) au lieu de l'enregistrer,
  //   le modèle garde sa forme d'avant.
  // - La puce « Date du jour » : ceux de la bulle d'une colonne Date - les boutons J / M / A, la liste des écritures (VariableFormat.chipDateChoices : « 12/09/2026 », « 2026-09-12 », « 12 septembre
  //   2026 »...) et « Lettres ». Le réglage est un seul attribut (`data-chip-date`, VariableFormat.chipDateFormat) ; une puce qui ne règle rien n'en a pas et écrit « 12/09/2026 », comme avant ce choix :
  //   revenir à cette écriture, relâcher « Lettres » et rallumer J, M et A retire l'attribut.
  // - La puce « Valeur d'une app » (js/app-values.js) : deux champs d'une ligne - le nom de la valeur, tel que l'app qui demande le document l'envoie, et le texte à écrire quand elle ne l'envoie pas - qui s'écrivent dans la puce à
  //   chaque frappe (un champ qu'on saisit garde sa valeur) ; Entrée ou Échap en sortent et rendent le clavier à l'éditeur, derrière la puce. Dans un document seulement : la puce n'est pas offerte à un champ texte.
  // Dans un champ texte (Objet, À…), qui écrit une ligne sans mise en forme, seules les puces « Date du jour » et « Heure actuelle » ont une barre, avec leur bouton de mise en forme grisé et sa raison ; les autres puces n'y en ont pas.
  function createTimeChipToolbar(editor, options) {
    const inField = !!(options && options.field);
    const DEFAULT_STYLE = 'colon';
    const DATE_PARTS = ['day', 'month', 'year'];
    function selectedChip() {
      const node = editor.state.selection.node;
      // Un smiley a sa propre barre (createEmojiChipToolbar : sa grille de choix), jamais celle-ci.
      return node && node.type.name === 'smartChip' && node.attrs.kind !== EmojiChip.KIND && (!inField || node.attrs.kind === 'time' || node.attrs.kind === 'date') ? { node, pos: editor.state.selection.from } : null;
    }
    function chipToolbarHtml() {
      const items = timeOptionsHtml(false);
      const dateItems = chipDateOptionsHtml();
      const parts = dateSegmentButtons('chip-date-part', true);
      const title = I18n.t('varToolbar.style');
      return `<select data-role="chip-time" title="${I18n.t('varFmt.time')}" aria-label="${I18n.t('varFmt.time')}">${items}</select>`
        + '<div data-chip-panel="date" hidden>'
        + `<span class="v2-varfmt-seg">${parts}</span>`
        + `<select data-role="chip-date" title="${I18n.t('varFmt.datePreset')}" aria-label="${I18n.t('varFmt.datePreset')}">${dateItems}</select>`
        + `<button data-action="chip-date-words" title="${I18n.t('varFmt.wordsDateTitle')}" aria-label="${I18n.t('varFmt.wordsDateTitle')}" aria-pressed="false">${I18n.t('varFmt.wordsButton')}</button>`
        + '<span class="v2-floating-sep"></span>'
        + '</div>'
        + '<div data-chip-panel="app" hidden>'
        + `<input type="text" data-role="${AppValues.INPUT_ROLE}" maxlength="${AppValues.NAME_MAX}" placeholder="${I18n.t('appValue.namePlaceholder')}" title="${I18n.t('appValue.nameTitle')}" aria-label="${I18n.t('appValue.nameTitle')}" autocomplete="off" spellcheck="false">`
        + `<input type="text" data-role="app-fallback" maxlength="${AppValues.FALLBACK_MAX}" placeholder="${I18n.t('appValue.fallbackPlaceholder')}" title="${I18n.t('appValue.fallbackTitle')}" aria-label="${I18n.t('appValue.fallbackTitle')}" autocomplete="off">`
        + '<span class="v2-floating-sep"></span>'
        + '</div>'
        + `<button data-action="chip-style" title="${title}" aria-label="${title}">${Icons.svg('varStyle')}</button>`;
    }
    // Pose le réglage de date de la puce : un réglage qui ne règle rien est retiré (la puce retrouve la forme d'avant ce choix), une clé laissée à `undefined` aussi.
    function setChipDate(chip, patch) {
      const next = Object.assign({}, VariableFormat.chipDateFormat(chip.node.attrs.date), patch);
      Object.keys(next).forEach(key => { if (next[key] === undefined) delete next[key]; });
      EditorCore.patchNodeAndReselect(editor, chip.pos, Object.assign({}, chip.node.attrs, { date: VariableFormat.chipDateFormat(next) }));
    }
    function onChipInput(role, value) {
      const chip = selectedChip();
      if (!chip) return;
      if (chip.node.attrs.kind === 'time' && role === 'chip-time') {
        EditorCore.patchNodeAndReselect(editor, chip.pos, Object.assign({}, chip.node.attrs, { time: value === DEFAULT_STYLE ? null : value }));
      } else if (chip.node.attrs.kind === 'date' && role === 'chip-date') {
        setChipDate(chip, { preset: value === VariableFormat.CHIP_DATE_START.key ? undefined : value });
      } else if (chip.node.attrs.kind === AppValues.KIND && (role === AppValues.INPUT_ROLE || role === 'app-fallback')) {
        // Le nom et le texte sans l'app s'écrivent dans la puce à chaque frappe, nettoyés comme à la lecture d'un modèle (une ligne, sans espace autour) ; le champ, lui, garde ce qu'on y tape.
        const patch = role === AppValues.INPUT_ROLE ? { appName: AppValues.cleanName(value) } : { appFallback: AppValues.cleanFallback(value) };
        if (Object.keys(patch).every(key => (chip.node.attrs[key] || '') === patch[key])) return;
        EditorCore.patchNodeAndReselect(editor, chip.pos, Object.assign({}, chip.node.attrs, patch));
      }
    }
    function onAction(action) {
      const chip = selectedChip();
      if (!chip) return;
      if (action === 'chip-style') { if (!inField) ConditionalStyleWindow.openAt(editor, chip.pos); return; }
      if (chip.node.attrs.kind !== 'date') return;
      const format = VariableFormat.chipDateFormat(chip.node.attrs.date) || {};
      if (action === 'chip-date-words') { setChipDate(chip, { words: format.words ? undefined : true }); return; }
      if (action.indexOf('chip-date-part:') !== 0) return;
      const part = action.slice('chip-date-part:'.length);
      if (DATE_PARTS.indexOf(part) === -1) return;
      // Le dernier composant allumé ne se relâche pas (la date serait vide) ; rallumer un composant retire sa clé.
      const shown = DATE_PARTS.filter(name => format[name] !== false);
      if (shown.length === 1 && shown[0] === part) return;
      setChipDate(chip, { [part]: format[part] === false ? undefined : false });
    }
    function wire() {
      const panel = EditorCore.createFloatingPanel('v2-floating-toolbar v2-timechip-toolbar', chipToolbarHtml(), onAction, onChipInput);
      EditorCore.registerFloatingPanel(panel, inField ? options.ownerEl : null);
      const ui = controlsOf(panel);
      const select = panel.el.querySelector('select[data-role="chip-time"]');
      const datePanel = panel.el.querySelector('[data-chip-panel="date"]');
      const appPanel = panel.el.querySelector('[data-chip-panel="app"]');
      // Entrée ou Échap dans un des deux champs de la puce « Valeur d'une app » : ce qui est tapé est déjà dans la puce, le clavier retourne à l'éditeur, derrière elle (la barre, qui ne se montre que sur la puce sélectionnée, se referme).
      appPanel.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== 'Escape') return;
        const chip = selectedChip();
        if (!chip) return;
        event.preventDefault();
        editor.chain().focus().setTextSelection(chip.pos + chip.node.nodeSize).run();
      });
      const check = ({ transaction } = {}) => {
        // Le blur de l'éditeur ne change ni la sélection ni le document : cf. wireImageFloatingToolbar.
        if (transaction && transaction.getMeta('blur')) return;
        const chip = selectedChip();
        if (!chip || variableWindowOpen()) { panel.hide(); return; }
        const dom = editor.view.nodeDOM(chip.pos);
        // Éditeur masqué (Lecture, résumé d'un macro-modèle) : cf. createVariableToolbar.
        if (!dom || !dom.getClientRects().length) { panel.hide(); return; }
        const isTime = chip.node.attrs.kind === 'time';
        const isDate = chip.node.attrs.kind === 'date';
        const isApp = chip.node.attrs.kind === AppValues.KIND;
        ui.refreshWritingLists();
        select.hidden = !isTime;
        datePanel.hidden = !isDate;
        appPanel.hidden = !isApp;
        if (isApp) {
          ui.setField('input[data-role="' + AppValues.INPUT_ROLE + '"]', chip.node.attrs.appName || '');
          ui.setField('input[data-role="app-fallback"]', chip.node.attrs.appFallback || '');
        }
        if (isTime) select.value = VariableFormat.timeChoiceOf(chip.node.attrs.time) || DEFAULT_STYLE;
        if (isDate) {
          // La barre dit ce que la puce écrit : l'écriture de départ tant que rien n'est réglé, un composant relâché ou « Lettres » allumés comme ceux d'une bulle.
          const format = VariableFormat.chipDateFormat(chip.node.attrs.date) || {};
          ui.setField('select[data-role="chip-date"]', VariableFormat.chipDateChoiceOf(format.preset));
          DATE_PARTS.forEach(part => {
            const shown = format[part] !== false;
            ui.setActive('chip-date-part:' + part, shown);
            ui.button('chip-date-part:' + part).setAttribute('aria-pressed', shown ? 'true' : 'false');
          });
          ui.setActive('chip-date-words', !!format.words);
          ui.button('chip-date-words').setAttribute('aria-pressed', format.words ? 'true' : 'false');
        }
        const title = I18n.t(inField ? 'varToolbar.styleInField' : 'varToolbar.style');
        ui.setDisabled('chip-style', inField, title);
        ui.button('chip-style').setAttribute('aria-label', title);
        ui.setActive('chip-style', !inField && ConditionalStyle.isSet(chip.node.attrs.condStyle));
        panel.show(dom, inField ? undefined : anchoredBarOptions);
      };
      editor.on('selectionUpdate', check);
      editor.on('transaction', check);
      return panel;
    }
    return { wire };
  }
  function wireTimeChipFloatingToolbar() { return createTimeChipToolbar(editor).wire(); }
  function attachTimeChipToolbar(fieldEditor, ownerEl, extra) {
    const panel = createTimeChipToolbar(fieldEditor, { field: true, ownerEl }).wire();
    if (extra && extra.windowEl) Layers.above(panel.el, extra.windowEl);
    return panel;
  }

  // La barre flottante d'un smiley (la puce « Smiley », js/emoji-chip.js) sélectionné - par un clic sur lui, ou à son insertion par le menu « # » : la grille des smileys offerts, le sien marqué
  // (`aria-pressed`). En haut, fixes : un champ de recherche par nom (français et anglais, js/emoji-names.js) et la rangée des thèmes. Choisir un autre smiley remplace celui-ci d'un seul geste
  // d'Annuler et remet le curseur derrière lui : la barre se referme. Au clavier, Entrée sur le smiley sélectionné met le focus dans la grille (EmojiChip.createKeysExtension), les flèches y vont
  // d'un smiley à l'autre (Flèche haut depuis la première rangée : le champ de recherche ; Flèche bas depuis le champ : le premier smiley ; Entrée dans le champ : le premier trouvé), Entrée ou
  // Espace choisit, Échap referme sans rien changer. Les ~1 400 boutons ne se construisent qu'à la première ouverture, pas au démarrage de la page.
  // Pour le document seulement : un champ texte (Objet, À, Cc...) n'a pas de smiley à changer, un emoji s'y tape ou s'y colle déjà (un smiley collé y devient du texte, js/field-editor.js).
  function createEmojiChipToolbar(editor) {
    let pickerEl = null;
    function selectedChip() {
      const node = editor.state.selection.node;
      return node && node.type.name === 'smartChip' && node.attrs.kind === EmojiChip.KIND && editor.isEditable ? { node, pos: editor.state.selection.from } : null;
    }
    // Remet le curseur derrière le smiley et rend le focus à l'éditeur : la barre, qui ne se montre que sur un smiley sélectionné, se referme.
    function leave(chip) { editor.chain().focus().setTextSelection(chip.pos + chip.node.nodeSize).run(); }
    function onAction(action) {
      const theme = EmojiChip.themeOfAction(action);
      if (theme) {
        if (pickerEl) EmojiChip.scrollToTheme(pickerEl, theme);
        return;
      }
      const chip = selectedChip();
      const emoji = EmojiChip.emojiOfAction(action);
      if (!chip || !emoji) return;
      if (emoji !== chip.node.attrs.emoji) EditorCore.patchNodeAndReselect(editor, chip.pos, Object.assign({}, chip.node.attrs, { emoji }));
      leave(chip);
    }
    // Rend visible le smiley en cours dans la grille, qui défile : par les rectangles, jamais `scrollIntoView` (il ferait défiler la page entière). Le haut fixe (recherche et thèmes) en recouvre le début.
    function keepCurrentVisible(panelEl, cell) {
      const view = panelEl.getBoundingClientRect();
      const top = panelEl.querySelector('.emoji-top');
      const covered = top ? top.getBoundingClientRect().height : 0;
      const box = cell.getBoundingClientRect();
      if (box.top < view.top + covered) panelEl.scrollTop -= view.top + covered - box.top + 4;
      else if (box.bottom > view.bottom) panelEl.scrollTop += box.bottom - view.bottom + 4;
    }
    function wire() {
      let query = '';
      // La saisie du champ de recherche (`data-role="emoji-search"`) : la grille se filtre dès que les noms sont là (chargés à la première ouverture ; une frappe plus rapide attend leur arrivée).
      function onInput(role, value) {
        if (role !== EmojiChip.SEARCH_ROLE || !pickerEl) return;
        query = value;
        const run = () => {
          if (query !== value) return;
          EmojiChip.filterPicker(pickerEl, value);
          pickerEl.scrollTop = 0;
          EmojiChip.markCurrentTheme(pickerEl);
        };
        if (EmojiChip.namesReady() || !value.trim()) run(); else EmojiChip.loadNames().then(run, run);
      }
      const panel = EditorCore.createFloatingPanel('v2-floating-toolbar v2-emoji-toolbar', EmojiChip.pickerShellHtml(), onAction, onInput);
      pickerEl = panel.el;
      EditorCore.registerFloatingPanel(panel);
      const input = panel.el.querySelector('.emoji-search-input');
      let built = false;
      let marked = null;
      panel.el.addEventListener('scroll', () => EmojiChip.markCurrentTheme(panel.el), { passive: true });
      // Le clavier dans la grille : flèches, Début et Fin déplacent le focus ; Échap referme (le focus revient à l'éditeur). Entrée et Espace sont ceux du bouton lui-même.
      panel.el.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
          const chip = selectedChip();
          if (!chip) return;
          event.preventDefault();
          leave(chip);
          return;
        }
        // Dans le champ de recherche, les touches écrivent (flèches gauche et droite, Début, Fin) ; seuls Flèche bas et Entrée y vont à la grille.
        if (event.target === input) {
          const first = EmojiChip.visibleCells(panel.el)[0];
          if (!first) return;
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            first.focus();
            keepCurrentVisible(panel.el, first);
          } else if (event.key === 'Enter') {
            event.preventDefault();
            onAction('emoji:' + first.getAttribute('aria-label'));
          }
          return;
        }
        const current = event.target.closest('.emoji-cell');
        const target = EmojiChip.cellAfterKey(EmojiChip.visibleCells(panel.el), current, event.key);
        if (!target) {
          // Depuis la première rangée, Flèche haut remonte au champ de recherche.
          if (current && event.key === 'ArrowUp' && input) {
            event.preventDefault();
            panel.el.scrollTop = 0;
            input.focus();
          }
          return;
        }
        event.preventDefault();
        target.focus();
        keepCurrentVisible(panel.el, target);
      });
      const check = ({ transaction } = {}) => {
        // Le blur de l'éditeur ne change ni la sélection ni le document : cf. wireImageFloatingToolbar. Il se produit quand le focus passe dans la grille.
        if (transaction && transaction.getMeta('blur')) return;
        const chip = selectedChip();
        if (!chip) { panel.hide(); marked = null; return; }
        const dom = editor.view.nodeDOM(chip.pos);
        // Éditeur masqué (Lecture, résumé d'un macro-modèle) : cf. createVariableToolbar.
        if (!dom || !dom.getClientRects().length) { panel.hide(); marked = null; return; }
        const opening = !panel.el.classList.contains('visible');
        // Les boutons ne se construisent qu'à la première ouverture.
        if (!built) {
          EmojiChip.fillPicker(panel.el);
          built = true;
        }
        // Le plafond de hauteur : la grille se place du côté de la puce où il y a le plus de place (au-dessus par défaut, dessous sinon) et défile ; dans un panneau de Grist bas (400 px)
        // la puce peut avoir moins de 240 px des deux côtés, et sa grille sortirait alors de la fenêtre, ses premières lignes inatteignables. Son écart à l'ancre (8 px) et sa marge au bord (8 px) en sont retirés.
        // Sous 170 px le haut fixe garde le seul champ de recherche (sans la rangée des thèmes) : il laisse plus de place aux smileys.
        const anchor = dom.getBoundingClientRect();
        const room = Math.max(anchor.top, document.documentElement.clientHeight - anchor.bottom) - 8 - 8 - 2;
        const height = Math.max(112, Math.min(240, Math.floor(room)));
        // Hauteur fixe : une recherche qui trouve peu de smileys ne raccourcit pas la grille (elle passerait de dessous la puce à dessus, la grille sauterait pendant la frappe).
        panel.el.style.maxHeight = height + 'px';
        panel.el.style.height = height + 'px';
        panel.el.classList.toggle('is-compact', height < 170);
        const current = chip.node.attrs.emoji;
        if (opening) EmojiChip.resetPicker(panel.el);
        if (current !== marked || opening) {
          panel.el.querySelectorAll('.emoji-cell').forEach(cell => cell.setAttribute('aria-pressed', cell.getAttribute('aria-label') === current ? 'true' : 'false'));
          marked = current;
        }
        panel.show(dom, anchoredBarOptions);
        if (opening) {
          const cell = panel.el.querySelector('.emoji-cell[aria-pressed="true"]');
          panel.el.scrollTop = 0;
          // À l'ouverture le smiley en cours se place en haut de la grille (une rangée de contexte au-dessus) : sur ~170 rangées, le laisser au bord du bas ne montrerait pas son thème.
          if (cell && !cell.hidden) {
            const covered = panel.el.querySelector('.emoji-top').getBoundingClientRect().height;
            panel.el.scrollTop += cell.getBoundingClientRect().top - (panel.el.getBoundingClientRect().top + covered) - 30;
          }
          EmojiChip.markCurrentTheme(panel.el);
          // Les noms (info-bulles et recherche) : chargés maintenant, prêts avant la première frappe.
          EmojiChip.loadNames().then(() => EmojiChip.labelCells(panel.el), () => {});
        }
      };
      editor.on('selectionUpdate', check);
      editor.on('transaction', check);
      return panel;
    }
    return { wire };
  }
  function wireEmojiChipFloatingToolbar() { return createEmojiChipToolbar(editor).wire(); }

  // La barre flottante d'une pastille « @ » (js/mention.js) sélectionnée, comme celle d'une bulle de variable : « Autres colonnes de la même fiche », qui ouvre la fenêtre des bulles
  // (js/variable-linked-attrs.js) sur la ligne de la fiche - et non sur celle que la page affiche - pour changer la colonne que la pastille lit ou en citer d'autres à la suite. Grisé, jamais retiré,
  // quand la table ou la ligne de la fiche n'existe plus : sa raison en info-bulle est le message de la pastille rouge. Un second bouton, « Mise en forme conditionnelle » (js/conditional-style-window.js), allumé quand la pastille en porte une. Masquée tant qu'une fenêtre de bulle est ouverte, comme celle d'une bulle.
  // Dans un champ texte (Objet, À, Cc…, `options.field`) la même barre : « Autres colonnes de la même fiche » y lit l'Email d'une personne dans « À » ; la mise en forme selon la ligne y est grisée, avec sa raison,
  // comme celle d'une puce (un champ écrit une ligne sans mise en forme).
  function createMentionToolbar(editor, options) {
    const inField = !!(options && options.field);
    function selectedMention() {
      const node = editor.state.selection.node;
      return node && node.type.name === 'mention' ? { node, pos: editor.state.selection.from } : null;
    }
    // Le réglage de la pastille : quand la colonne qu'elle cite est une date, un nombre ou un Oui / Non, la barre porte les mêmes sous-panneaux, les mêmes gestes et le même texte que la barre d'une
    // bulle sur cette colonne (« Comme dans Grist », FR / US, décimales, devise, %, Lettres, J / M / A, formats de date, cases) : ce sont les mêmes fonctions, avec la pastille pour cible. Le réglage
    // est l'attribut `format` du nœud, absent tant que rien n'est réglé : une pastille d'avant s'écrit comme avant.
    const mentionTarget = () => {
      const chip = selectedMention();
      return chip ? { kind: 'badge', node: chip.node, pos: chip.pos } : null;
    };
    const isFormatKind = kind => kind === 'badge';
    const columnTypeOf = node => GristAPI.getColumnType(node.attrs.table, node.attrs.column);
    let refreshToolbar = () => {};
    const { variableFormatHtml } = createVariableToolbarHtml();
    const { patchVariableFormat, applyVariableFormat, gristFormatOf } = createVariableFormat({ editor, rawText: inField, refreshToolbar: () => refreshToolbar(), isFormatKind,
      variableTarget: mentionTarget, variableColumnType: columnTypeOf, refit: attrs => Mention.refit(attrs, inField) });
    const { onVariableAction, onVariableInput } = createVariableHandlers({ editor, inField, loopWindowTaken: () => false, isFormatKind, variableTarget: mentionTarget, patchVariableFormat, applyVariableFormat });
    const { setLabeled } = createVariableButtons({ editor, inField });
    const { syncBoolButtons } = createConditionalState({});
    const { syncFormatControls } = createVariableState({ editor, rawText: inField, variableColumnType: columnTypeOf, gristFormatOf, setLabeled, syncBoolButtons });
    function onAction(action) {
      const chip = selectedMention();
      if (action === 'mention-linked') {
        if (chip && Mention.columnsStatus(chip.node.attrs).enabled) VariableLinkedAttrs.openAt(editor, chip.pos);
      // Mise en forme conditionnelle (js/conditional-style-window.js) : selon la ligne de la page, comme celle d'une puce.
      } else if (action === 'mention-style') {
        if (chip && !inField) ConditionalStyleWindow.openAt(editor, chip.pos);
      } else onVariableAction(action);
    }
    function wire() {
      const label = I18n.t('mention.toolbar.linked');
      const styleLabel = I18n.t('varToolbar.style');
      const html = `<button data-action="mention-linked" title="${label}" aria-label="${label}">${Icons.svg('varLinked')}</button>`
        + `<button data-action="mention-style" title="${styleLabel}" aria-label="${styleLabel}">${Icons.svg('varStyle')}</button>`
        + variableFormatHtml();
      const panel = EditorCore.createFloatingPanel('v2-floating-toolbar v2-mention-toolbar', html, onAction, onVariableInput);
      EditorCore.registerFloatingPanel(panel, inField ? options.ownerEl : null);
      const ui = Object.assign(controlsOf(panel), { section: name => panel.el.querySelector(`[data-var-panel="${name}"]`) });
      const check = ({ transaction } = {}) => {
        // Le blur de l'éditeur ne change ni la sélection ni le document : cf. wireImageFloatingToolbar.
        if (transaction && transaction.getMeta('blur')) return;
        const chip = selectedMention();
        if (!chip || variableWindowOpen(inField ? options.hostWindow : undefined)) { panel.hide(); return; }
        const dom = editor.view.nodeDOM(chip.pos);
        // Éditeur masqué (Lecture, résumé d'un macro-modèle) : cf. createVariableToolbar.
        if (!dom || !dom.getClientRects().length) { panel.hide(); return; }
        const status = Mention.columnsStatus(chip.node.attrs);
        ui.setDisabled('mention-linked', !status.enabled, status.title);
        ui.button('mention-linked').setAttribute('aria-label', status.title);
        if (inField) {
          const styleTitle = I18n.t('varToolbar.styleInField');
          ui.setDisabled('mention-style', true, styleTitle);
          ui.button('mention-style').setAttribute('aria-label', styleTitle);
        } else ui.setActive('mention-style', ConditionalStyle.isSet(chip.node.attrs.condStyle));
        showFormatPanels(ui, panel, columnTypeOf(chip.node), { rawText: inField });
        syncFormatControls(ui, chip.node, chip.node.attrs.format || {});
        panel.show(dom, inField ? undefined : anchoredBarOptions);
      };
      refreshToolbar = () => check();
      editor.on('selectionUpdate', check);
      editor.on('transaction', check);
      return panel;
    }
    return { wire };
  }
  function wireMentionFloatingToolbar() { return createMentionToolbar(editor).wire(); }
  // La barre des pastilles « @ » d'un champ texte : une par champ, sur son propre éditeur ; `ownerEl` est l'élément du champ, `extra` les réglages d'un champ porté par une fenêtre (cf. attachVariableToolbar).
  function attachMentionToolbar(fieldEditor, ownerEl, extra) {
    const panel = createMentionToolbar(fieldEditor, { field: true, ownerEl, hostWindow: extra && extra.hostWindow }).wire();
    if (extra && extra.windowEl) Layers.above(panel.el, extra.windowEl);
    return panel;
  }

  // La barre flottante de la copie en texte d'une diapositive (js/slide-copies.js), tant que la sélection tient dans la copie : la diapositive qu'elle suit et « Détacher », qui la libère (elle
  // garde ce qu'elle montre et s'écrit de nouveau). Ancrée sur le premier bloc de la copie ; elle se montre aussi quand la présentation ou la diapositive n'existe plus (la copie n'est alors plus
  // verrouillée, « Détacher » en retire le repère). Pour le document seulement : les champs texte (Objet, À, Cc…) n'ont pas de copie.
  function createCopyToolbar(editor) {
    function wire() {
      const html = `<span class="v2-copy-name"></span><button type="button" data-action="copy-edit" class="v2-copy-edit">${Icons.svg('edit')}<span></span></button><button type="button" data-action="copy-refresh" class="v2-copy-refresh">${Icons.svg('refresh')}</button><button type="button" data-action="copy-detach" class="v2-copy-detach">${Icons.svg('unlink')}<span></span></button>`;
      let shown = null;
      const panel = EditorCore.createFloatingPanel('v2-floating-toolbar v2-copy-toolbar', html, (action) => {
        if (action === 'copy-detach') SlideCopies.detach(editor);
        // « Mettre à jour maintenant » : la relecture à l'instant de la diapositive que la sélection suit.
        else if (action === 'copy-refresh') SlideCopies.updateNow(editor, shown);
        // « Modifier la diapo » : le volet « Insérer depuis » rouvert sur cette diapositive (et son double clic, plus bas).
        else if (action === 'copy-edit') SlideCopies.edit(editor);
      });
      EditorCore.registerFloatingPanel(panel);
      const name = panel.el.querySelector('.v2-copy-name');
      const detach = panel.el.querySelector('.v2-copy-detach');
      const refresh = panel.el.querySelector('.v2-copy-refresh');
      const editButton = panel.el.querySelector('.v2-copy-edit');
      const check = ({ transaction } = {}) => {
        // Le blur de l'éditeur ne change ni la sélection ni le document : cf. wireImageFloatingToolbar.
        if (transaction && transaction.getMeta('blur')) return;
        // Une diapositive posée sans lien (un bloc) n'a que « Modifier la diapo » : ni mise à jour ni « Détacher ».
        const status = SlideCopies.statusAt(editor.state) || SlideCopies.freeBlockAt(editor.state);
        if (!status) { panel.hide(); return; }
        const dom = editor.view.nodeDOM(status.from);
        // Éditeur masqué (Lecture, résumé d'un macro-modèle) : cf. createVariableToolbar.
        if (!dom || !dom.getClientRects().length) { panel.hide(); return; }
        const label = status.free ? (status.name ? I18n.t('slides.copy.barFreeFrom', { name: status.name }) : I18n.t('slides.copy.barFree')) : I18n.t(status.gone ? 'slides.copy.barGone' : 'slides.copy.bar', { n: status.n, name: status.name });
        name.textContent = label;
        name.title = label;
        shown = status;
        editButton.querySelector('span').textContent = I18n.t('slides.edit.button');
        editButton.title = I18n.t('slides.edit.tip');
        // Sans sa diapositive d'origine, il n'y a rien à reprendre : le bouton se retire (« Détacher » reste).
        refresh.hidden = !!status.gone || !!status.free;
        detach.hidden = !!status.free;
        refresh.title = I18n.t('slides.copy.refreshTip');
        refresh.setAttribute('aria-label', I18n.t('slides.copy.refresh'));
        detach.querySelector('span').textContent = I18n.t('slides.copy.detach');
        detach.title = I18n.t(status.block ? 'slides.block.detachTip' : 'slides.copy.detachTip');
        // Une diapositive en bloc est une image : sa propre barre (js/floating-toolbars.js : image) est déjà au-dessus d'elle, celle du lien se pose dessous.
        panel.show(dom, status.block ? () => Object.assign({}, anchoredBarOptions(), { placement: 'bottom' }) : anchoredBarOptions);
      };
      editor.on('selectionUpdate', check);
      editor.on('transaction', check);
      // Le double clic sur une diapositive posée (son image, ou son texte en copie liée) rouvre le volet sur elle, comme le bouton : le premier clic en a posé la sélection.
      editor.view.dom.addEventListener('dblclick', () => { if (editor.isEditable && !panel.el.hidden) SlideCopies.edit(editor); });
      return panel;
    }
    return { wire };
  }
  function wireCopyFloatingToolbar() { return createCopyToolbar(editor).wire(); }

  // La barre flottante du sommaire (js/toc-options.js), au-dessus de lui tant qu'il est sélectionné - juste après l'avoir inséré, ou d'un clic sur lui : les niveaux de titres listés (du premier au
  // dernier, deux listes « H1 » à « H6 ») et le numéro de page de chaque titre, qu'un bouton allume ou éteint. Elle ne prend aucune place dans la feuille : la pagination reste celle du PDF. Chaque
  // réglage change le nœud (une transaction : Ctrl + Z le défait) et le sommaire se redessine ; le sommaire reste sélectionné, la barre aussi. Pour le document seulement : un champ texte (Objet,
  // À, Cc…) n'a pas de sommaire.
  function createTocToolbar(editor) {
    const LEVELS = [1, 2, 3, 4, 5, 6];
    function selectedToc() {
      const node = editor.state.selection.node;
      return node && node.type.name === 'toc' ? { node, pos: editor.state.selection.from } : null;
    }
    // Un réglage changé : un autre nœud (EditorCore.patchNodeAndReselect), le sommaire resélectionné - la barre reste ouverte. Le focus revient à l'éditeur : Ctrl + Z défait le réglage, même
    // quand il vient d'une liste.
    function apply(patch) {
      const toc = selectedToc();
      if (!toc || !editor.isEditable) return;
      EditorCore.patchNodeAndReselect(editor, toc.pos, Object.assign({}, toc.node.attrs, { options: TocOptions.stored(TocOptions.change(toc.node.attrs.options, patch)) }));
      editor.view.focus();
    }
    function html() {
      const options = number => LEVELS.map(level => `<option value="${level}"${level === number ? ' selected' : ''}>H${level}</option>`).join('');
      const levelsTip = I18n.t('toc.bar.levelsTip');
      const fromTip = I18n.t('toc.bar.from');
      const toTip = I18n.t('toc.bar.to');
      const pagesTip = I18n.t('toc.bar.pagesTip');
      return `<span class="v2-toc-label" title="${levelsTip}">${I18n.t('toc.bar.levels')}</span>`
        + `<select data-role="toc-from" title="${fromTip}" aria-label="${fromTip}">${options(1)}</select>`
        + `<span class="v2-toc-to">${I18n.t('toc.bar.upTo')}</span>`
        + `<select data-role="toc-to" title="${toTip}" aria-label="${toTip}">${options(6)}</select>`
        + '<span class="v2-toc-sep"></span>'
        + `<button type="button" data-action="toc-pages" aria-pressed="true" title="${pagesTip}" aria-label="${pagesTip}">${I18n.t('toc.bar.pages')}</button>`;
    }
    function wire() {
      const panel = EditorCore.createFloatingPanel('v2-floating-toolbar v2-toc-toolbar', html(), (action) => {
        const toc = selectedToc();
        if (action === 'toc-pages' && toc) apply({ pages: !TocOptions.normalize(toc.node.attrs.options).pages });
      }, (role, value) => {
        if (role === 'toc-from') apply({ from: Number(value) });
        if (role === 'toc-to') apply({ to: Number(value) });
      });
      EditorCore.registerFloatingPanel(panel);
      const ui = controlsOf(panel);
      const check = ({ transaction } = {}) => {
        // Le blur de l'éditeur ne change ni la sélection ni le document : cf. wireImageFloatingToolbar.
        if (transaction && transaction.getMeta('blur')) return;
        const toc = selectedToc();
        // Un document en lecture seule garde son sommaire tel qu'il est : pas de barre.
        if (!toc || !editor.isEditable) { panel.hide(); return; }
        const dom = editor.view.nodeDOM(toc.pos);
        // Éditeur masqué (Lecture, résumé d'un macro-modèle) : cf. createVariableToolbar.
        if (!dom || !dom.getClientRects().length) { panel.hide(); return; }
        const options = TocOptions.normalize(toc.node.attrs.options);
        ui.setField('select[data-role="toc-from"]', options.from);
        ui.setField('select[data-role="toc-to"]', options.to);
        ui.setActive('toc-pages', options.pages);
        ui.button('toc-pages').setAttribute('aria-pressed', options.pages ? 'true' : 'false');
        panel.show(dom, anchoredBarOptions);
      };
      editor.on('selectionUpdate', check);
      editor.on('transaction', check);
      return panel;
    }
    return { wire };
  }
  function wireTocFloatingToolbar() { return createTocToolbar(editor).wire(); }

  const { suggestionToolbarHtml, wireSuggestionAuthors, createCaretAnchor } = (function () {
    // Barre flottante d'une modification suivie : son HTML, l'étiquette de l'auteur, l'ancre sous le curseur

    function suggestionToolbarHtml() {
      // Qui a proposé la modification vient APRÈS les boutons : l'identité de la personne se lit une fois, à l'ouverture de la barre, et son étiquette arrive un instant plus tard ;
      // devant les boutons, elle les décalerait sous la souris.
      // « Commenter » : le fil d'une discussion sur la modification (js/comments.js:commentOnRange) ; son libellé, son info-bulle et son état grisé se posent à l'ouverture de la barre (suggestionToolbarCheck).
      return ['accept', 'reject'].map((name) => {
        const key = 'trackChanges.' + name + '.label';
        return `<button data-action="${name}">${I18n.t(key)}</button>`;
      }).join('') + `<button data-action="comment" class="v2-suggest-comment">${Icons.svg('comment')}<span>${I18n.t('trackChanges.comment.label')}</span></button>` + '<span class="v2-suggest-author" hidden></span>';
    }

    function wireSuggestionAuthors(panel, authors, state) {
      // L'étiquette « Proposé par Marie Curie » : le nom de la personne (son adresse à défaut de nom), « et 2 autres » quand la sélection couvre des modifications de
      // plusieurs personnes ; son info-bulle les donne toutes, avec leur adresse. Vide et masquée quand aucune des modifications n'a d'auteur connu (le contenu de la barre est alors
      // celui d'avant). Un clic dessus ne fait rien et ne prend pas le focus de l'éditeur.
      const authorLabel = panel.el.querySelector('.v2-suggest-author');
      authorLabel.addEventListener('mousedown', (event) => event.preventDefault());
      const showAuthors = () => {
        const people = authors ? authors.of(state.shownIds) : [];
        const names = people.map((p) => p.name || p.email);
        if (!names.length) {
          authorLabel.hidden = true;
          authorLabel.textContent = '';
          authorLabel.removeAttribute('title');
          return;
        }
        // `n` avant `name` : le texte d'un nom n'est jamais relu comme une variable (I18n.t).
        authorLabel.textContent = names.length === 1
          ? I18n.t('trackChanges.proposedBy.one', { name: names[0] })
          : I18n.t('trackChanges.proposedBy.many', { n: names.length - 1, name: names[0] });
        authorLabel.title = I18n.t('trackChanges.proposedBy.one', { name: people.map((p) => (p.name && p.email ? p.name + ' (' + p.email + ')' : (p.name || p.email))).join(', ') });
        authorLabel.hidden = false;
      };
      if (authors) authors.onChange(() => { if (panel.el.classList.contains('visible')) showAuthors(); });
      return showAuthors;
    }

    function createCaretAnchor() {
      // Le point d'ancrage : un nœud sélectionné (image, tableau supprimé en entier) porte la barre sous lui, sinon le curseur (le bout de la
      // sélection, là où l'on a cliqué), relu à chaque calcul de floating-ui.
      let lastRect = null;
      return {
        get contextElement() { return editor.view.dom; },
        getBoundingClientRect() {
          try {
            const caret = editor.view.coordsAtPos(editor.state.selection.head);
            lastRect = { x: caret.left, y: caret.top, width: 0, height: caret.bottom - caret.top, top: caret.top, bottom: caret.bottom, left: caret.left, right: caret.left };
          } catch (e) { /* position hors du document le temps d'une transaction : le dernier rectangle connu */ }
          return lastRect || { x: 0, y: 0, width: 0, height: 0, top: 0, bottom: 0, left: 0, right: 0 };
        },
      };
    }

    return { suggestionToolbarHtml, wireSuggestionAuthors, createCaretAnchor };
  })();

  const { suggestionToolbarCheck, suggestionCommentRange } = (function () {
    // Quand la barre d'une modification suivie s'ouvre : fermée après la frappe, sans focus, hors d'une modification ; où elle se pose

    function trackSuggestionSuppression(state, transaction) {
      if (transaction && transaction.docChanged) state.suppressed = true;
      else if (transaction && transaction.selectionSet) state.suppressed = false;
    }

    function suggestionBarClosed(state) {
      // Pas de focus dans l'éditeur (la recherche, une fenêtre) : la sélection peut bouger sans que la personne regarde le texte. Aucun champ de
      // formulaire dans cette barre, ses boutons gardent le focus de l'éditeur (mousedown + preventDefault, js/editor-core.js) : la garde est sûre.
      return state.suppressed || state.pointerDown || !editor.isEditable || !editor.view.hasFocus();
    }

    function suggestionAnchor(caret) {
      const dom = editor.state.selection.node ? editor.view.nodeDOM(editor.state.selection.from) : null;
      return dom && dom.getClientRects && dom.getClientRects().length ? dom : caret;
    }

    // Ce que « Commenter » vise : le texte que la sélection recouvre, ou - le curseur seul dans une modification - toute la modification (ce qu'elle ajoute et ce qu'elle retire). Null quand les
    // modifications de la barre ne sont plus là.
    function suggestionCommentRange(ids) {
      const keys = ids.map(String);
      const entries = Editor.getSuggestionEntries().filter(entry => entry.keys.some(key => keys.includes(key)));
      if (!entries.length) return null;
      const { selection } = editor.state;
      if (!selection.empty) return { from: selection.from, to: selection.to, subject: 'text' };
      return { from: entries[0].from, to: entries[0].to, subject: entries[0].subject };
    }

    // Le bouton « Commenter » : « Commentaires (2) » quand un fil est déjà posé sur la modification (le geste l'ouvre), grisé AVEC sa raison pour qui ne peut pas commenter ou quand il n'y a pas de texte à commenter.
    function syncCommentButton(ui, ids) {
      const range = suggestionCommentRange(ids);
      const { threads, reason } = Comments.suggestionCommentState(range);
      const messages = threads.reduce((total, thread) => total + thread.count, 0);
      const button = ui.button('comment');
      button.querySelector('span').textContent = I18n.t(messages ? 'trackChanges.comment.labelN' : 'trackChanges.comment.label', { n: messages });
      ui.setDisabled('comment', !!reason, I18n.t(reason || (threads.length ? 'trackChanges.comment.tipOpen' : 'trackChanges.comment.tip'), { n: ids.length }), reason);
    }

    function suggestionToolbarCheck(panel, state, showAuthors) {
      const caret = createCaretAnchor();
      const ui = controlsOf(panel);
      const options = () => Object.assign({ placement: 'bottom-start' }, GridEditor.floatingOptions());
      return ({ transaction } = {}) => {
        // Le blur de l'éditeur est ignoré : cf. wireImageFloatingToolbar.
        if (transaction && transaction.getMeta('blur')) return;
        trackSuggestionSuppression(state, transaction);
        if (suggestionBarClosed(state)) { panel.hide(); return; }
        // Éditeur masqué (Lecture, résumé d'un macro-modèle) : cf. wireVariableFloatingToolbar.
        if (!editor.view.dom.getClientRects().length) { panel.hide(); return; }
        const ids = TrackChanges.selectionSuggestionIds(editor.state);
        if (!ids.length) { panel.hide(); return; }
        panel.el.querySelectorAll('button[data-action="accept"], button[data-action="reject"]').forEach((btn) => {
          btn.title = I18n.t('trackChanges.' + btn.dataset.action + '.tip', { n: ids.length });
        });
        syncCommentButton(ui, ids);
        state.shownIds = ids;
        showAuthors();
        panel.show(suggestionAnchor(caret), options);
      };
    }

    return { suggestionToolbarCheck, suggestionCommentRange };
  })();

  const { wireSuggestionFloatingToolbar } = (function () {
    // Le câblage de la barre d'une modification suivie : le geste de la souris et la barre elle-même

    function wireSuggestionPointer(state, check) {
      // Un clic est un geste voulu même quand il ne change pas la sélection (rester au bout du texte qu'on vient de taper) : il lève la fermeture due à
      // la frappe, et la barre s'ouvre au relâchement, une fois la sélection posée.
      editor.view.dom.addEventListener('mousedown', (event) => {
        if (event.button !== 0) return;
        state.pointerDown = true;
        state.suppressed = false;
      }, true);
      document.addEventListener('mouseup', () => {
        if (!state.pointerDown) return;
        state.pointerDown = false;
        setTimeout(() => check(), 0);
      }, true);
    }

    // Barre flottante d'une modification suivie : « Accepter » et « Refuser » ne traitent que celle sur laquelle on a cliqué (ou celles que la
    // sélection recouvre), « Tout accepter » et « Tout refuser » restant dans la barre du haut. Elle s'ouvre sous le curseur - au-dessus, elle
    // recouvrirait la barre du tableau, de l'image ou de la bulle que le même clic peut ouvrir - et jamais pendant la frappe : taper au bout d'une
    // suggestion ne doit pas la rouvrir à chaque lettre, elle attend un vrai déplacement de la sélection (ou un clic). Pendant un glisser à la souris
    // elle attend le relâchement.
    function wireSuggestionFloatingToolbar(authors) {
      const panel = EditorCore.createFloatingPanel('v2-floating-toolbar v2-suggest-toolbar', suggestionToolbarHtml(), (action) => {
        // « Commenter » : la discussion s'ouvre (le fil de la modification, ou un fil neuf qui attend son premier message) et la barre lui laisse la place ; une modification dont le fil ne peut pas
        // s'ouvrir (bouton grisé) ne fait rien. Les boutons gardent le focus de l'éditeur : la sélection reste celle de la modification.
        if (action === 'comment') {
          const range = suggestionCommentRange(state.shownIds);
          if (range && Comments.commentOnRange(range)) panel.hide();
          return;
        }
        const chain = editor.chain().focus();
        (action === 'accept' ? chain.acceptSuggestionsAtSelection() : chain.rejectSuggestionsAtSelection()).run();
        panel.hide();
      });
      EditorCore.registerFloatingPanel(panel);
      // Fermée après une modification du document (frappe, résolution, Annuler) jusqu'au prochain déplacement de la sélection ou clic ; fermée aussi
      // tant qu'un bouton de la souris est appuyé dans le texte. `shownIds` : les modifications que la barre montre.
      const state = { shownIds: [], suppressed: false, pointerDown: false };
      const check = suggestionToolbarCheck(panel, state, wireSuggestionAuthors(panel, authors, state));
      editor.on('transaction', check);
      wireSuggestionPointer(state, check);
    }

    return { wireSuggestionFloatingToolbar };
  })();

  return { setEditor, wireColorPickers, wireTableFloatingToolbar, wireImageFloatingToolbar, wireVariableFloatingToolbar, attachVariableToolbar, attachMentionToolbar, wireTimeChipFloatingToolbar, attachTimeChipToolbar, wireEmojiChipFloatingToolbar, wireMentionFloatingToolbar, wireCopyFloatingToolbar, wireTocFloatingToolbar, variableWindowOpen, wireSuggestionFloatingToolbar };
})();
