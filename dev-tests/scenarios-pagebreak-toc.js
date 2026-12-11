// Suite "pageBreakToc" - saut de page (insertion + effet sur la pagination
// PDF) et sommaire (insertion, détection des titres, résolution des numéros
// de page en PDF).
(function () {
  const cases = [];
  const near = (a, b, tolerance) => Math.abs(a - b) <= tolerance;

  cases.push({
    id: 'pagebreak_insert',
    description: 'Insertion d\'un saut de page produit bien un nœud dédié',
    run: async (h) => {
      await h.resetEditor();
      await h.focusAtEnd();
      await h.typeText('Avant le saut');
      await h.clickButton('v2-btn-page-break');
      await h.sleep(60);
      const html = Editor.getHTML();
      return { pass: /page-break/.test(html), notes: html };
    },
  });

  // Le curseur après le bouton « Saut de page » (choix d'Antoine du 14/10, « Curseur dessous ») : le saut posé est un atome, il restait sélectionné et la frappe qui suivait le REMPLAÇAIT
  // (mesuré à la vraie souris le 14/10 ; Ctrl+Z le rendait). Le curseur est maintenant sur la ligne de dessous, ajoutée quand rien ne suit.
  const BREAK_NODE = '<div class="page-break-marker" contenteditable="false">Saut de page</div>';
  // Les blocs du premier niveau : « type » et leur texte, « paragraph:X ».
  const topLevel = () => {
    const blocks = [];
    EditorCore.getEditor().state.doc.forEach(node => blocks.push(node.type.name + (node.textContent ? ':' + node.textContent : '')));
    return blocks;
  };
  // Pose le curseur dans le premier bloc de texte pour lequel `at(node)` rend un décalage (dans le bloc), ou le saut de la position `nodeAt` en sélection de nœud.
  function placeCaret(situation) {
    const editor = EditorCore.getEditor();
    editor.commands.focus();
    if (situation.nodeAt !== undefined) return editor.commands.setNodeSelection(situation.nodeAt);
    let found = null;
    editor.state.doc.descendants((node, pos) => {
      if (found === null && node.isTextblock) { const offset = situation.at(node); if (offset !== null) found = pos + 1 + offset; }
      return found === null;
    });
    return editor.commands.setTextSelection(found);
  }
  const caretState = () => {
    const { selection } = EditorCore.getEditor().state;
    const $from = selection.$from;
    const container = $from.node($from.depth - 1);
    const index = $from.index($from.depth - 1);
    const before = index > 0 ? container.child(index - 1) : null;
    return { isNodeSelection: !!selection.node, empty: selection.empty, inTextblock: $from.parent.isTextblock, offset: $from.parentOffset, afterBreak: !!before && before.type.name === 'pageBreak', breaks: (Editor.getHTML().match(/page-break-marker/g) || []).length };
  };
  const SITUATIONS = [
    { name: 'un document vide', html: '<p></p>', at: node => (node.content.size === 0 ? 0 : null), top: ['pageBreak', 'paragraph:X'] },
    { name: 'la fin d\'un paragraphe', html: '<p>Avant</p>', at: node => (node.textContent === 'Avant' ? 5 : null), top: ['paragraph:Avant', 'pageBreak', 'paragraph:X'] },
    { name: 'une ligne vide sous du texte', html: '<p>Avant</p><p></p>', at: node => (node.content.size === 0 ? 0 : null), top: ['paragraph:Avant', 'pageBreak', 'paragraph:X'] },
    { name: 'une ligne vide entre deux textes', html: '<p>Avant</p><p></p><p>Après</p>', at: node => (node.content.size === 0 ? 0 : null), top: ['paragraph:Avant', 'pageBreak', 'paragraph:XAprès'] },
    { name: 'le milieu d\'un paragraphe (le texte est coupé en deux, le curseur est déjà dessous)', html: '<p>Avant et après</p>', at: () => 6, top: ['paragraph:Avant ', 'pageBreak', 'paragraph:Xet après'] },
    { name: 'la fin d\'un titre', html: '<h1>Un titre</h1>', at: node => (node.type.name === 'heading' ? 8 : null), top: ['heading:Un titre', 'pageBreak', 'paragraph:X'] },
    { name: 'une ligne vide devant un saut de page déjà posé', html: '<p>A</p><p></p>' + BREAK_NODE + '<p>B</p>', at: node => (node.content.size === 0 ? 0 : null), top: ['paragraph:A', 'pageBreak', 'paragraph:X', 'pageBreak', 'paragraph:B'] },
    { name: 'un saut de page déjà sélectionné (le bouton ne le remplace pas par un autre : le curseur passe dessous)', html: '<p>A</p>' + BREAK_NODE + '<p>B</p>', nodeAt: 3, top: ['paragraph:A', 'pageBreak', 'paragraph:XB'] },
  ];

  cases.push({
    id: 'pagebreak_button_puts_the_caret_below_the_break',
    description: 'Le bouton « Saut de page » laisse le curseur sur la ligne de DESSOUS (ajoutée quand rien ne suit), jamais le saut sélectionné : ce que la personne tape ensuite s\'écrit sous le saut au lieu de le remplacer',
    run: async (h) => {
      await h.resetEditor();
      const problems = [];
      const seen = {};
      for (const situation of SITUATIONS) {
        Editor.setHTML(situation.html);
        await h.sleep(60);
        placeCaret(situation);
        await h.sleep(30);
        await h.clickButton('v2-btn-page-break');
        await h.sleep(60);
        const after = caretState();
        const tag = situation.name;
        seen[tag] = { apresLeBouton: after };
        if (after.isNodeSelection) problems.push(tag + ' : le saut reste sélectionné, la frappe suivante le remplacerait');
        if (!after.empty || !after.inTextblock) problems.push(tag + ' : le curseur n\'est pas dans une ligne de texte (' + JSON.stringify(after) + ')');
        if (!after.afterBreak) problems.push(tag + ' : la ligne du curseur ne suit pas directement le saut');
        const breaksBefore = after.breaks;
        EditorCore.getEditor().commands.insertContent('X');
        await h.sleep(30);
        const top = topLevel();
        seen[tag].apresLaFrappe = top;
        if (JSON.stringify(top) !== JSON.stringify(situation.top)) problems.push(tag + ' : après la frappe de « X », le document est ' + JSON.stringify(top) + ' (attendu ' + JSON.stringify(situation.top) + ')');
        if (caretState().breaks !== breaksBefore) problems.push(tag + ' : la frappe a retiré un saut de page (' + breaksBefore + ' avant, ' + caretState().breaks + ' après)');
      }
      return { pass: problems.length === 0, notes: JSON.stringify({ problems, seen }) };
    },
  });

  cases.push({
    id: 'pagebreak_button_is_one_undo_step',
    description: 'Le saut de page et la ligne ajoutée dessous s\'annulent ensemble : un seul Ctrl+Z rend le document tel qu\'il était avant le bouton',
    run: async (h) => {
      await h.resetEditor();
      const problems = [];
      const seen = {};
      for (const situation of SITUATIONS) {
        Editor.setHTML(situation.html);
        await h.sleep(60);
        placeCaret(situation);
        // Plus de 500 ms (newGroupDelay de l'historique) : sans ce délai le bouton se range dans le même pas d'annulation que le document posé à l'instant.
        await h.sleep(600);
        const html = Editor.getHTML();
        await h.clickButton('v2-btn-page-break');
        await h.sleep(60);
        const placed = Editor.getHTML();
        EditorCore.getEditor().commands.undo();
        await h.sleep(30);
        const undone = Editor.getHTML();
        seen[situation.name] = { avant: html, pose: placed !== html, apresUnCtrlZ: undone === html };
        // Un saut déjà sélectionné que le bouton ne fait que dépasser ne change pas le document : rien à annuler.
        if (situation.nodeAt === undefined && placed === html) problems.push(situation.name + ' : le bouton n\'a rien posé');
        if (undone !== html) problems.push(situation.name + ' : un Ctrl+Z ne rend pas le document d\'avant (' + undone + ' au lieu de ' + html + ')');
      }
      return { pass: problems.length === 0, notes: JSON.stringify({ problems, seen }) };
    },
  });

  // Le repère que l'éditeur montre à la place du saut (21/10, « Saut de page » en dur en français dans une interface anglaise) : la vue le dit dans la langue de l'interface, l'enregistrement
  // jamais - un document écrit en anglais est le même HTML qu'écrit en français, et la pagination, la Lecture et les exports retrouvent la même balise.
  cases.push({
    id: 'pagebreak_marker_follows_the_interface_language_but_the_saved_html_does_not',
    description: 'Le repère du saut de page dit « Saut de page » en français et « Page break » en anglais, qu\'il vienne du bouton ou d\'un modèle enregistré en français ; le HTML enregistré garde « Saut de page » dans les deux langues, et le repère reste la balise (classe, contenteditable) que la pagination et la Lecture cherchent',
    run: async (h) => {
      const wasLang = I18n.getLang();
      const wanted = { fr: 'Saut de page', en: 'Page break' };
      const labels = () => Array.from(h.tiptap().querySelectorAll('.page-break-marker')).map(el => el.textContent);
      const problems = [];
      const seen = {};
      try {
        for (const lang of ['fr', 'en']) {
          I18n.setLang(lang);
          await h.resetEditor();
          // Un modèle enregistré en français : son repère porte le texte français dans le HTML.
          Editor.setHTML('<p>Avant</p>' + BREAK_NODE + '<p>Après</p>');
          await h.sleep(80);
          const loaded = labels();
          await h.focusAtEnd();
          await h.clickButton('v2-btn-page-break');
          await h.sleep(80);
          const all = labels();
          const saved = Editor.getHTML();
          const markers = Array.from(h.tiptap().querySelectorAll('.page-break-marker'));
          const savedFrench = (saved.match(/<div class="page-break-marker" contenteditable="false">Saut de page<\/div>/g) || []).length;
          seen[lang] = { loaded, all, savedFrench, savedEnglish: /Page break/.test(saved), tags: markers.map(m => m.tagName + ':' + m.getAttribute('contenteditable')), top: topLevel() };
          if (loaded.length !== 1 || loaded[0] !== wanted[lang]) problems.push(lang + ' : le repère du modèle dit ' + JSON.stringify(loaded) + ' au lieu de « ' + wanted[lang] + ' »');
          if (all.length !== 2 || all.some(text => text !== wanted[lang])) problems.push(lang + ' : les repères disent ' + JSON.stringify(all) + ' au lieu de « ' + wanted[lang] + ' » deux fois');
          if (savedFrench !== 2 || /Page break/.test(saved)) problems.push(lang + ' : le HTML enregistré n\'est pas le même dans les deux langues (' + saved + ')');
          if (markers.some(m => m.tagName !== 'DIV' || m.getAttribute('contenteditable') !== 'false' || m.parentElement !== h.tiptap())) problems.push(lang + ' : le repère n\'est plus un <div contenteditable="false"> du premier niveau');
        }
        return { pass: problems.length === 0, notes: JSON.stringify({ problems, seen }) };
      } finally { I18n.setLang(wasLang); await h.resetEditor(); }
    },
  });

  cases.push({
    id: 'pagebreak_pdf_two_pages',
    description: 'Un saut de page force bien 2 pages distinctes à l\'export PDF',
    run: async (h) => {
      await h.resetEditor();
      await h.focusAtEnd();
      await h.typeText('Contenu page 1');
      await h.clickButton('v2-btn-page-break');
      await h.sleep(60);
      await h.focusAtEnd();
      await h.typeText('Contenu page 2');
      const html = Editor.getHTML();
      const result = await h.exportPdfContent(html, null);
      const blob = result.blob;
      // pdfmake expose pageCount uniquement après mise en page complète -
      // on a déjà forcé la mise en page via getBase64/exportPdfContent, donc
      // le nombre de pages RÉEL est lisible sur les positions des blocs.
      const textBlocks = h.findTextBlocks(result.content);
      const pages = new Set();
      textBlocks.forEach(b => (b.positions || []).forEach(p => pages.add(p.pageNumber)));
      return { pass: pages.size >= 2, notes: 'pages=' + JSON.stringify(Array.from(pages)) };
    },
  });

  cases.push({
    id: 'pagebreak_editor_gap_reserves_full_remaining_page',
    description: 'Un saut de page forcé après peu de contenu réserve tout le reste de la page (pas juste la hauteur de la bande en-tête/pied)',
    run: async (h) => {
      await h.resetEditor();
      // La bande en-tête/pied paginée (.v2-page-band-footer) n'est rendue que sous a4-preview (cf. header-footer-preview.js:renderPaginationOverlay) -
      // resetEditor() la retire par défaut (isolation entre scénarios), ce scénario la repose donc explicitement.
      document.getElementById('editor-container').classList.add('a4-preview');
      Editor.setHeaderFooterData({ enabled: true, differentFirstPage: false, header: { default: '<p>En-tête</p>', first: '' }, footer: { default: '<p>Pied</p>', first: '' } });
      // Du texte derrière le saut, comme dans le cas de la Lecture plus bas : un saut qui TERMINE le document n'ouvre pas de page et ne réserve rien (14/10, « Cacher dans l'éditeur »).
      Editor.setHTML('<p>Une seule ligne courte.</p>' + BREAK_NODE + '<p>Page suivante.</p>');
      await h.sleep(200);
      const marker = h.tiptap().querySelector('.page-break-marker');
      const marginBottom = parseFloat(getComputedStyle(marker).marginBottom) || 0;
      const seam = document.querySelector('.v2-page-band-footer');
      const pass = marginBottom > 400 && !!seam;
      return { pass, notes: 'marginBottom=' + marginBottom + ' seamFound=' + !!seam };
    },
  });

  cases.push({
    id: 'pagebreak_editor_final_break_reserves_no_page',
    description: 'Un saut de page qui termine le document (seul, ou suivi de la ligne vide que pose le bouton) ne réserve rien et n\'ouvre pas de page dans l\'éditeur, comme la Lecture et les exports ; avec du texte derrière lui il réserve de nouveau le reste de la page',
    run: async (h) => {
      await h.resetEditor();
      document.getElementById('editor-container').classList.add('a4-preview');
      Editor.setHeaderFooterData({ enabled: true, differentFirstPage: false, header: { default: '<p>En-tête</p>', first: '' }, footer: { default: '<p>Pied</p>', first: '' } });
      const problems = [];
      const seen = {};
      for (const [name, html, reserves] of [
        ['saut de page seul à la fin', '<p>Une seule ligne courte.</p>' + BREAK_NODE, false],
        ['saut de page + la ligne vide du bouton', '<p>Une seule ligne courte.</p>' + BREAK_NODE + '<p></p>', false],
        ['deux sauts de suite à la fin', '<p>Une seule ligne courte.</p>' + BREAK_NODE + BREAK_NODE, false],
        ['saut de page + texte', '<p>Une seule ligne courte.</p>' + BREAK_NODE + '<p>Page suivante.</p>', true],
      ]) {
        Editor.setHTML(html);
        await h.sleep(250);
        Editor.refreshPaginationPreview();
        await h.sleep(60);
        const marker = h.tiptap().querySelector('.page-break-marker');
        const marginBottom = parseFloat(getComputedStyle(marker).marginBottom) || 0;
        const seams = document.querySelectorAll('#editor-container .v2-pagination-overlay .v2-page-break-line, #editor-container .v2-pagination-overlay .v2-page-seam').length;
        seen[name] = { marginBottom, repères: seams };
        if (reserves && !(marginBottom > 400 && seams === 1)) problems.push(name + ' : le saut doit réserver le reste de la page et ouvrir la page 2 (' + marginBottom + ' px, ' + seams + ' repère(s))');
        if (!reserves && (marginBottom > 100 || seams !== 0)) problems.push(name + ' : le saut ne doit rien réserver ni ouvrir de page (' + marginBottom + ' px, ' + seams + ' repère(s))');
      }
      return { pass: problems.length === 0, notes: JSON.stringify({ problems, seen }) };
    },
  });

  cases.push({
    id: 'pagebreak_readmode_gap_matches_editor',
    description: 'En mode Lecture, un saut de page forcé après peu de contenu réserve aussi tout le reste de la page (même correctif que l\'éditeur, copie séparée dans reader-mode.js)',
    run: async (h) => {
      await h.resetEditor();
      const hf = { enabled: true, differentFirstPage: false, header: { default: '<p>En-tête</p>', first: '' }, footer: { default: '<p>Pied</p>', first: '' } };
      Editor.setHeaderFooterData(hf);
      const html = '<p>Une seule ligne courte.</p><div class="page-break-marker">Saut de page</div><p>Page suivante.</p>';
      // Bascule de visibilité manuelle (comme switchMode) : ReaderMode.render
      // seul ne suffit pas, #reader-container doit être visible pour que les
      // mesures de mise en page (getBoundingClientRect) soient réelles.
      document.getElementById('editor-container').style.display = 'none';
      const readerContainer = document.getElementById('reader-container');
      readerContainer.style.display = 'block';
      // Même garde a4-preview côté lecture (reader-mode.js), cf. commentaire sur pagebreak_editor_gap_reserves_full_remaining_page ci-dessus.
      readerContainer.classList.add('a4-preview');
      await ReaderMode.render(html, 'FakeTable', {}, hf);
      await h.sleep(200);
      const seam = document.querySelector('#reader-container .v2-page-band-footer');
      const wrapper = document.querySelector('#reader-container .reader-content');
      const pass = !!seam && !!wrapper && (seam.getBoundingClientRect().top - wrapper.getBoundingClientRect().top) > 400;
      const gapPx = seam && wrapper ? Math.round(seam.getBoundingClientRect().top - wrapper.getBoundingClientRect().top) : null;
      document.getElementById('editor-container').style.display = '';
      readerContainer.style.display = '';
      document.getElementById('btn-mode-edit').click();
      await h.sleep(60);
      return { pass, notes: 'gapPx=' + gapPx + ' seamFound=' + !!seam };
    },
  });

  cases.push({
    id: 'pagebreak_header_height_fixed_regardless_of_content',
    // Bug réel (signalé par l'utilisateur) : la bande d'en-tête/pied réservée par la pagination de l'ÉDITEUR (renderPaginationOverlay) mesurait la hauteur
    // RENDUE du contenu actuel (measureHtmlHeightPx), alors que pdf-export.js réserve TOUJOURS une bande fixe (HF_MAX_ZONE_HEIGHT_PT = PageLayout.HEADER_FOOTER_ZONE_PX,
    // 60px) dès qu'une zone a du contenu, quelle que soit sa hauteur réelle. Un en-tête plus court que 60px (le cas courant) faisait donc apparaître,
    // dans l'éditeur, moins de place réservée qu'à l'export réel - décalant tout le corps du document (paragraphes, images en calque...) vers le haut par
    // rapport à ce que produit vraiment le PDF. Vérifie qu'un même document force le même saut de page (même paragraphe hôte) qu'un en-tête tienne sur 1
    // ligne courte ou sur 2 lignes plus longues - la RÉSERVE doit rester fixe, seule la bande visuelle de la bannière de saut peut varier.
    description: 'La pagination réserve une hauteur fixe pour l\'en-tête, pas la hauteur réellement rendue de son contenu actuel',
    run: async (h) => {
      await h.resetEditor();
      document.getElementById('editor-container').classList.add('a4-preview');
      await h.sleep(50);
      const filler = Array.from({ length: 80 }, (_, i) => '<p>Ligne de remplissage ' + i + ' pour forcer un saut de page assez loin dans le document afin de declencher une vraie pagination.</p>').join('');
      Editor.setHTML(filler);
      await h.sleep(100);
      const styleEl = document.getElementById('v2-pagination-margins-style');
      const nthChildsOf = text => (text || '').match(/nth-child\((\d+)\)/g);
      Editor.setHeaderFooterData({ enabled: true, differentFirstPage: false, header: { default: '<p>Court</p>', first: '' }, footer: { default: '', first: '' } });
      await h.sleep(150);
      const nthChildShort = nthChildsOf(styleEl && styleEl.textContent);
      Editor.setHeaderFooterData({ enabled: true, differentFirstPage: false, header: { default: '<p>Ligne 1 assez longue pour occuper de la place dans la bande reservee</p><p>Ligne 2 du meme en-tete</p>', first: '' }, footer: { default: '', first: '' } });
      await h.sleep(150);
      const nthChildLong = nthChildsOf(styleEl && styleEl.textContent);
      const pass = !!nthChildShort && !!nthChildLong && JSON.stringify(nthChildShort) === JSON.stringify(nthChildLong);
      return { pass, notes: JSON.stringify({ nthChildShort, nthChildLong }) };
    },
  });

  // --- Pagination de l'aperçu : un bloc que l'export coupe reste sur sa page quand sa plus grande partie y tient ---
  // (09/10 : cela vaut encore pour une liste ; une zone à deux colonnes, elle, se coupe maintenant où la page finit - js/zone-page-cut.js, suite zonePageCut.)
  // Antoine (29/09) : deux images en haut de page, sans en-tête, puis une zone 2 colonnes d'à peu près une page. computePageBreaks traite chaque bloc de premier
  // niveau comme insécable ; la zone, une trentaine de pixels trop haute parce que l'éditeur affiche des NOMS de variables (longs, à la ligne dans la colonne
  // étroite) là où Lecture et l'export mettent des valeurs, sautait en entier en page 2 et laissait la page 1 aux seules images. Le paragraphe vide que l'éditeur
  // ajoute derrière un bloc (zone, tableau, image) partait lui aussi seul en « Page 2 ». Aucun commit de main n'a changé cette mise en page (mesuré sur les 69).
  const A4_HEIGHT_PX = 841.89 * 96 / 72;
  const sheetZoom = () => {
    const sheet = document.querySelector('#editor-container .v2-page-sheet');
    const z = sheet ? parseFloat(getComputedStyle(sheet).zoom) : NaN;
    return (isFinite(z) && z > 0) ? z : 1;
  };
  const layoutHeight = el => el.getBoundingClientRect().height / sheetZoom();
  const tinyPng = (w, hgt, color) => {
    const c = document.createElement('canvas'); c.width = w; c.height = hgt;
    const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, w, hgt);
    return c.toDataURL('image/png');
  };
  // Les deux images d'Antoine, mêmes attributs et mêmes tailles d'affichage (228 px de large en ligne ; 71 px en calque derrière le texte), mais des PNG minuscules
  // de même rapport (1280x448 et 377x370) : la hauteur rendue ne dépend que du rapport et de la largeur.
  const lettreImages = () => '<p><img class="editor-image" draggable="false" src="' + tinyPng(20, 7, '#3a3a3a') + '" alt="Image" style="width: 228px;" data-layer="normal" data-wrap="inline">'
    + '<img class="editor-image" draggable="false" src="' + tinyPng(38, 37, '#2f6fed') + '" alt="Image" style="width: 71px; position: absolute; left: 674px; top: 34px; z-index: -1;" data-layer="behind" data-wrap="inline" data-align="right" data-page-index="0" data-page-left-pt="477.5" data-page-top-pt="-2.5"></p><p></p>';
  const emptyLines = n => Array.from({ length: n }, () => '<p></p>').join('');
  const bigZoneHtml = lines => '<div class="two-columns-zone" style="--layout-left: 26%;"><div class="two-columns-column"><p><strong>Vice-présidence</strong></p>' + emptyLines(lines) + '<p>Adresse postale</p></div>'
    + '<div class="two-columns-column"><p style="text-align: right;">Madame, Monsieur,</p>' + emptyLines(Math.round(lines / 2)) + '</div></div>';
  const bigTableHtml = rows => '<table><tbody>' + Array.from({ length: rows }, (_, i) => '<tr><td><p>Ligne ' + i + '</p></td><td><p>Valeur</p></td></tr>').join('') + '</tbody></table>';
  const bigListHtml = items => '<ul>' + Array.from({ length: items }, (_, i) => '<li><p>Élément ' + i + '</p></li>').join('') + '</ul>';
  // Règle la hauteur utile d'une page (marges haut/bas seulement : les marges latérales, donc la largeur et la hauteur des blocs, ne bougent pas).
  function setPageContentHeight(contentPx) {
    const halfMm = (A4_HEIGHT_PX - contentPx) / 2 / PageLayout.MM_TO_PX;
    PageLayout.setMarginsMm({ top: halfMm, bottom: halfMm, left: PageLayout.DEFAULT_MARGIN_MM, right: PageLayout.DEFAULT_MARGIN_MM });
  }
  const BIG_BLOCKS = {
    zone: { html: bigZoneHtml(40), pick: k => k.classList.contains('two-columns-zone-outer') },
    table: { html: bigTableHtml(30), pick: k => k.classList.contains('tableWrapper') },
    list: { html: bigListHtml(38), pick: k => k.tagName === 'UL' },
  };
  // Charge `prelude` + un gros bloc, puis règle la page pour qu'il déborde de `overshootPx` (négatif : marge de reste). Renvoie ce qu'il faut pour juger.
  async function paginateBigBlock(h, kind, prelude, overshootPx) {
    await h.resetEditor();
    h.setA4Preview(true);
    PageLayout.setMarginsMm(null);
    const block = BIG_BLOCKS[kind];
    Editor.setHTML(prelude + block.html);
    await h.sleep(500);
    const kids = () => Array.from(h.tiptap().children);
    const target = kids().find(block.pick);
    const before = kids().slice(0, kids().indexOf(target)).reduce((sum, k) => sum + layoutHeight(k), 0);
    const blockPx = layoutHeight(target);
    setPageContentHeight(before + blockPx - overshootPx);
    Editor.refreshPaginationPreview();
    await h.sleep(350);
    const targetTop = target.getBoundingClientRect().top;
    const bands = Array.from(document.querySelectorAll('#editor-container .v2-page-band'));
    return { before, blockPx, room: blockPx - overshootPx, bandsAbove: bands.filter(b => b.getBoundingClientRect().top < targetTop).length, bands: bands.length };
  }
  const restoreMargins = () => PageLayout.setMarginsMm(null);

  cases.push({
    id: 'pagebreak_editor_big_zone_after_images_no_phantom_first_page',
    description: 'Deux images en haut de page puis une zone 2 colonnes d\'une page, ~30 px trop haute : la zone reste en page 1, pas de « Page 2 » entre les images et elle',
    run: async (h) => {
      try {
        const r = await paginateBigBlock(h, 'zone', lettreImages(), 30);
        return { pass: r.bandsAbove === 0 && r.blockPx > r.room, notes: JSON.stringify(r) };
      } finally { restoreMargins(); }
    },
  });

  cases.push({
    id: 'pagebreak_editor_table_and_list_follow_the_same_rule',
    description: 'Un tableau ou une liste qui déborde de peu de la page ne saute pas non plus en entier vers la page suivante',
    run: async (h) => {
      try {
        const prelude = '<p>Titre du document</p><p></p>';
        const table = await paginateBigBlock(h, 'table', prelude, 30);
        const list = await paginateBigBlock(h, 'list', prelude, 30);
        return { pass: table.bandsAbove === 0 && list.bandsAbove === 0 && table.blockPx > table.room && list.blockPx > list.room, notes: JSON.stringify({ table, list }) };
      } finally { restoreMargins(); }
    },
  });

  // Une zone dont moins de la moitié tient sur la page : avant le 09/10 elle passait en entier à la page suivante (la règle ne gardait que le bloc surtout là) ; elle se coupe
  // maintenant où la page finit, colonne par colonne, comme le PDF (js/zone-page-cut.js, demande d'Antoine du 09/10 : une zone n'ouvrait jamais de deuxième page dans l'éditeur).
  cases.push({
    id: 'pagebreak_editor_zone_mostly_beyond_page_is_cut_where_the_page_ends',
    description: 'Une zone dont moins de la moitié tient sur la page est coupée là où la page finit, comme le PDF : ses premières lignes restent sur la page, aucune « Page 2 » ne tombe au-dessus d\'elle',
    run: async (h) => {
      try {
        const zoneProbe = await paginateBigBlock(h, 'zone', lettreImages(), 30);
        // Place restante : 30 % de la hauteur de la zone, donc moins de la moitié.
        const r = await paginateBigBlock(h, 'zone', lettreImages(), zoneProbe.blockPx * 0.7);
        return { pass: r.bandsAbove === 0 && r.bands >= 1, notes: JSON.stringify(r) };
      } finally { restoreMargins(); }
    },
  });

  cases.push({
    id: 'pagebreak_editor_trailing_empty_paragraph_makes_no_page',
    description: 'Le paragraphe vide que l\'éditeur ajoute derrière le dernier bloc ne crée pas à lui seul une « Page 2 » quand il ne reste que quelques pixels',
    run: async (h) => {
      try {
        await h.resetEditor();
        h.setA4Preview(true);
        PageLayout.setMarginsMm(null);
        // Un tableau en dernier : l'éditeur y ajoute un <p></p> vide (nœud de fin), que rien d'autre ne suit.
        Editor.setHTML(Array.from({ length: 20 }, (_, i) => '<p>Ligne ' + i + '</p>').join('') + bigTableHtml(3));
        await h.sleep(400);
        const kids = Array.from(h.tiptap().children);
        const last = kids[kids.length - 1];
        const trailingIsBlank = last.tagName === 'P' && !last.textContent.trim();
        const contentPx = kids.slice(0, -1).reduce((sum, k) => sum + layoutHeight(k), 0);
        // La marge du tableau (6 px, que la boîte de son enveloppe ne porte pas) compte dans la place prise (EditorCore.gapAbove) : le reste se prend après elle.
        const tableGapPx = (kids[kids.length - 2].getBoundingClientRect().top - kids[kids.length - 3].getBoundingClientRect().bottom) / sheetZoom();
        // 6 px de reste : moins qu'une ligne (~20 px), donc le paragraphe final ne tient pas.
        setPageContentHeight(contentPx + tableGapPx + 6);
        Editor.refreshPaginationPreview();
        await h.sleep(350);
        const bands = document.querySelectorAll('#editor-container .v2-page-band').length;
        return { pass: trailingIsBlank && layoutHeight(last) > 6 && bands === 0, notes: JSON.stringify({ trailingIsBlank, contentPx, tableGapPx, bands }) };
      } finally { restoreMargins(); }
    },
  });

  // --- Même règle dans le mode Lecture (Antoine, 29/09 : « Oui, aussi en Lecture ») ---
  // computePageBreakOffsets (js/reader-mode.js) est la copie locale de computePageBreaks : elle gardait l'ancienne règle et aurait fait sauter en entier en page suivante
  // une zone, un tableau ou une liste qui déborde de peu dès que les valeurs affichées auraient été plus longues. Le HTML de la Lecture n'a pas l'enveloppe de
  // l'éditeur : `div.two-columns-zone` et `table` directement, sans `.two-columns-zone-outer` ni `.tableWrapper`. Le paragraphe vide final reste, lui, compté en
  // Lecture comme à l'export (ligne vide conservée par keepBlankLines) : seul l'éditeur l'ignore.
  const READER_PICK = {
    zone: k => k.classList.contains('two-columns-zone'),
    table: k => k.tagName === 'TABLE',
    list: k => k.tagName === 'UL',
  };
  const readerLayoutHeight = el => {
    const sheet = el.closest('.reader-content');
    const z = sheet ? parseFloat(getComputedStyle(sheet).zoom) : NaN;
    return el.getBoundingClientRect().height / ((isFinite(z) && z > 0) ? z : 1);
  };
  // Rend le document en Lecture à marges par défaut pour mesurer les blocs, règle la page pour que le bloc déborde de `overshootPx`, rend à nouveau et compte les
  // repères de page posés au-dessus du bloc (0 : il est resté sur sa page ; 1 : il est passé en entier à la page suivante).
  async function paginateBigBlockInReader(h, kind, prelude, overshootPx) {
    await h.resetEditor();
    h.setA4Preview(true);
    PageLayout.setMarginsMm(null);
    const html = prelude + BIG_BLOCKS[kind].html;
    const pick = READER_PICK[kind];
    const blocksOf = wrapper => Array.from(wrapper.children).filter(k => k.tagName !== 'STYLE');
    let wrapper = await h.renderReaderMode(html);
    await h.sleep(250);
    const first = blocksOf(wrapper);
    const target0 = first.find(pick);
    const before = first.slice(0, first.indexOf(target0)).reduce((sum, k) => sum + readerLayoutHeight(k), 0);
    const blockPx = readerLayoutHeight(target0);
    setPageContentHeight(before + blockPx - overshootPx);
    wrapper = await h.renderReaderMode(html);
    await h.sleep(350);
    const target = blocksOf(wrapper).find(pick);
    const targetTop = target.getBoundingClientRect().top;
    const bands = Array.from(document.querySelectorAll('#reader-container .v2-page-band'));
    return { before, blockPx, room: blockPx - overshootPx, bandsAbove: bands.filter(b => b.getBoundingClientRect().top < targetTop).length, bands: bands.length };
  }
  const restoreReader = () => {
    PageLayout.setMarginsMm(null);
    document.getElementById('reader-container').style.display = '';
    document.getElementById('editor-container').style.display = '';
  };

  cases.push({
    id: 'pagebreak_readmode_big_zone_after_images_stays_on_page',
    description: 'En mode Lecture, deux images en haut de page puis une zone 2 colonnes d\'une page, ~30 px trop haute : la zone reste en page 1, pas de « Page 2 » entre les images et elle',
    run: async (h) => {
      try {
        const r = await paginateBigBlockInReader(h, 'zone', lettreImages(), 30);
        return { pass: r.bandsAbove === 0 && r.blockPx > r.room, notes: JSON.stringify(r) };
      } finally { restoreReader(); }
    },
  });

  cases.push({
    id: 'pagebreak_readmode_table_and_list_follow_the_same_rule',
    description: 'En mode Lecture, un tableau ou une liste qui déborde de peu de la page ne saute pas non plus en entier vers la page suivante',
    run: async (h) => {
      try {
        const prelude = '<p>Titre du document</p><p></p>';
        const table = await paginateBigBlockInReader(h, 'table', prelude, 30);
        const list = await paginateBigBlockInReader(h, 'list', prelude, 30);
        return { pass: table.bandsAbove === 0 && list.bandsAbove === 0 && table.blockPx > table.room && list.blockPx > list.room, notes: JSON.stringify({ table, list }) };
      } finally { restoreReader(); }
    },
  });

  cases.push({
    id: 'pagebreak_readmode_zone_mostly_beyond_page_is_cut_where_the_page_ends',
    description: 'En mode Lecture, une zone dont moins de la moitié tient sur la page est coupée là où la page finit, comme le PDF : aucune « Page 2 » ne tombe au-dessus d\'elle',
    run: async (h) => {
      try {
        const zoneProbe = await paginateBigBlockInReader(h, 'zone', lettreImages(), 30);
        const r = await paginateBigBlockInReader(h, 'zone', lettreImages(), zoneProbe.blockPx * 0.7);
        return { pass: r.bandsAbove === 0 && r.bands >= 1, notes: JSON.stringify(r) };
      } finally { restoreReader(); }
    },
  });

  cases.push({
    id: 'toc_insert_and_detect_headings',
    description: 'Le sommaire détecte les titres présents dans le document',
    run: async (h) => {
      await h.resetEditor();
      await h.focusAtEnd();
      await h.typeText('Un titre');
      await h.selectAllInEditor();
      document.getElementById('v2-header-select').value = '1';
      document.getElementById('v2-header-select').dispatchEvent(new Event('change', { bubbles: true }));
      await h.sleep(60);
      await h.focusAtEnd();
      await h.typeText('\n');
      await h.clickButton('v2-btn-toc');
      await h.sleep(80);
      const html = Editor.getHTML();
      return { pass: html.includes('Un titre'), notes: html };
    },
  });

  cases.push({
    id: 'toc_empty_state',
    description: 'Sommaire sans aucun titre affiche un message plutôt qu\'une liste vide silencieuse',
    run: async (h) => {
      await h.resetEditor();
      await h.focusAtEnd();
      await h.clickButton('v2-btn-toc');
      await h.sleep(80);
      const tocEl = h.tiptap().querySelector('[data-type="toc"], .editor-toc, div[class*=toc]');
      const text = h.tiptap().textContent;
      return { pass: text.trim().length > 0, notes: 'tocText="' + text.trim() + '" html=' + Editor.getHTML() };
    },
  });

  cases.push({
    id: 'toc_pdf_page_numbers',
    description: 'Le sommaire exporté en PDF affiche de vrais numéros de page (pas juste les titres)',
    run: async (h) => {
      await h.resetEditor();
      await h.focusAtEnd();
      await h.typeText('Titre Alpha');
      await h.selectAllInEditor();
      document.getElementById('v2-header-select').value = '1';
      document.getElementById('v2-header-select').dispatchEvent(new Event('change', { bubbles: true }));
      await h.sleep(60);
      await h.focusAtEnd();
      await h.typeText('\n');
      await h.clickButton('v2-btn-page-break');
      await h.sleep(60);
      await h.focusAtEnd();
      await h.typeText('Titre Beta');
      await h.selectAllInEditor();
      document.getElementById('v2-header-select').value = '1';
      document.getElementById('v2-header-select').dispatchEvent(new Event('change', { bubbles: true }));
      await h.sleep(60);
      // Insère le sommaire au tout début du document.
      await h.focusInElement(h.tiptap().firstElementChild, true);
      await h.clickButton('v2-btn-toc');
      await h.sleep(80);
      const html = Editor.getHTML();
      const result = await h.exportPdfContent(html, null);
      const tocTextBlocks = h.findTextBlocks(result.content, b => /Alpha|Beta/.test(h.blockPlainText(b)));
      return { pass: tocTextBlocks.length >= 2, notes: 'blocksFound=' + tocTextBlocks.length + ' html=' + html };
    },
  });

  // « Article » dans le sommaire (16/10) : l'aperçu du sommaire de l'éditeur, les titres du PDF et le sommaire du PDF écrivent le même chemin ; le titre 2
  // repart à « a » sous chaque titre 1 (ce que les compteurs CSS de l'éditeur et de la Lecture ne faisaient pas, cf. headingNumberingMouse).
  cases.push({
    id: 'toc_article_numbering_editor_preview_and_pdf',
    description: 'Avec la numérotation « Article », l\'aperçu du sommaire de l\'éditeur, les titres du PDF et le sommaire du PDF portent « Article 1 », « 1.a », « 1.a.1 », puis « Article 2 » repart à « 2.a »',
    run: async (h) => {
      await h.resetEditor();
      Editor.setHTML('<div class="toc-marker"></div><h1>Alpha</h1><h2>Beta</h2><h3>Gamma</h3><h2>Delta</h2><h1>Epsilon</h1><h2>Zeta</h2>');
      await h.sleep(100);
      // Le réglage se pose comme la personne le pose, par le menu des titres : l'aperçu du sommaire se rafraîchit à ce changement du document.
      const numSelect = document.getElementById('v2-heading-numbering-select');
      numSelect.value = 'article';
      numSelect.dispatchEvent(new Event('change', { bubbles: true }));
      await h.sleep(150);
      const wanted = ['Article 1 Alpha', '1.a Beta', '1.a.1 Gamma', '1.b Delta', 'Article 2 Epsilon', '2.a Zeta'];
      const preview = Array.from(h.tiptap().querySelectorAll('.toc-entry-preview')).map(el => el.textContent);
      const result = await h.exportPdfContent(Editor.getHTML(), null);
      const headings = result.content.filter(b => b && b._isHeading).map(b => b._headingText);
      const texts = h.findTextBlocks(result.content).map(b => h.blockPlainText(b));
      // Une fois dans le sommaire, une fois sur le titre lui-même.
      const occurrences = wanted.map(line => texts.filter(t => t === line).length);
      numSelect.value = 'none';
      numSelect.dispatchEvent(new Event('change', { bubbles: true }));
      await h.sleep(60);
      const pass = JSON.stringify(preview) === JSON.stringify(wanted) && JSON.stringify(headings) === JSON.stringify(wanted) && occurrences.every(n => n >= 2);
      return { pass, notes: JSON.stringify({ preview, headings, occurrences }) };
    },
  });

  // L'aperçu du sommaire de l'éditeur à l'ouverture d'un modèle (16/10, carte d'Antoine « Corriger ») : Editor.setHTML pose le style de numérotation sur la racine APRÈS avoir chargé le
  // contenu, et le NodeView du sommaire ne se redessinait que sur un changement du document : l'aperçu gardait la numérotation du modèle précédent (aucun numéro, ou les siens) jusqu'à
  // la première frappe. Ici rien n'est tapé : seul le chargement par Editor.setHTML, comme l'ouverture d'un modèle.
  cases.push({
    id: 'toc_editor_preview_follows_numbering_of_opened_template',
    description: 'À l\'ouverture d\'un modèle, l\'aperçu du sommaire de l\'éditeur porte la numérotation de ce modèle sans rien taper (aucune, « Article », « 1) », puis de nouveau aucune)',
    run: async (h) => {
      await h.resetEditor();
      const docWith = style => (style ? `<div class="heading-numbering-config" data-style="${style}"></div>` : '') + '<div class="toc-marker"></div><h1>Alpha</h1><h2>Beta</h2><h1>Gamma</h1>';
      const previewAfterOpening = async style => {
        Editor.setHTML(docWith(style));
        await h.sleep(120);
        return Array.from(h.tiptap().querySelectorAll('.toc-entry-preview')).map(el => el.textContent);
      };
      const plain = ['Alpha', 'Beta', 'Gamma'];
      const opened = {
        aucune: await previewAfterOpening(null),
        article: await previewAfterOpening('article'),
        numeric: await previewAfterOpening('numeric'),
        deNouveauAucune: await previewAfterOpening(null),
      };
      const wanted = {
        aucune: plain,
        article: ['Article 1 Alpha', '1.a Beta', 'Article 2 Gamma'],
        numeric: ['1) Alpha', 'a) Beta', '2) Gamma'],
        deNouveauAucune: plain,
      };
      const pass = Object.keys(wanted).every(key => JSON.stringify(opened[key]) === JSON.stringify(wanted[key]));
      return { pass, notes: JSON.stringify({ opened, wanted }) };
    },
  });

  // L'aperçu du sommaire quand un document chargé (Editor.setHTML, qui n'émet pas 'update') garde le nœud du sommaire du document d'avant (gw audit 1.1 du 05/11, essai englishTextsMouse) : le même bloc
  // au même rang n'est pas recréé, son NodeView ne se redessinait pas, et l'aperçu restait sur son texte d'attente - ou sur les titres du document d'avant - jusqu'à la première frappe.
  cases.push({
    id: 'toc_editor_preview_follows_headings_of_a_document_that_replaces_one_with_a_toc',
    description: 'Un document chargé qui remplace un document déjà doté d\'un sommaire redessine l\'aperçu du sommaire d\'après ses propres titres, sans rien taper : texte d\'attente, puis « Alpha », puis de nouveau le texte d\'attente',
    run: async (h) => {
      await h.resetEditor();
      const state = () => { const marker = h.tiptap().querySelector('.toc-marker'); return { lines: Array.from(h.tiptap().querySelectorAll('.toc-entry-preview')).map(el => el.textContent), text: marker ? marker.textContent : null }; };
      Editor.setHTML('<p>Dear</p><div class="toc-marker"></div>');
      await h.sleep(120);
      const first = state();
      Editor.setHTML('<h1>Alpha</h1><div class="toc-marker"></div><p>Dear customer,</p>');
      await h.sleep(120);
      const second = state();
      Editor.setHTML('<p>Dear</p><div class="toc-marker"></div>');
      await h.sleep(120);
      const third = state();
      const waiting = I18n.t('toc.placeholder');
      const pass = first.lines.length === 0 && first.text === waiting && JSON.stringify(second.lines) === JSON.stringify(['Alpha']) && third.lines.length === 0 && third.text === waiting;
      return { pass, notes: JSON.stringify({ first, second, third, waiting }) };
    },
  });

  // L'aperçu du sommaire à la sortie d'un en-tête ou d'un pied (carte d'Antoine du 27/10, « Corriger le sommaire qui garde son texte d'attente après « Terminer » »). « Terminer » remet le
  // corps par `loadTrackedDocument`, qui n'émet pas 'update' ; le NodeView du sommaire naît PENDANT la mise à jour de la vue, quand ProseMirror n'a pas encore attaché les titres du corps à la
  // page : il y lisait ceux de la zone qu'on quitte, ou aucun, et gardait son texte d'attente jusqu'à la première frappe dans un titre. Les lignes se lisent dès le retour de la sortie
  // (la pagination qui suit mesure le sommaire tel qu'il sera), puis un peu après.
  const tocLines = h => Array.from(h.tiptap().querySelectorAll('.toc-entry-preview')).map(el => el.textContent);
  const PLAIN_LINES = ['Alpha', 'Beta', 'Gamma'];
  const TITLES = '<h1>Alpha</h1><h2>Beta</h2><h1>Gamma</h1>';
  const TOC_DOCS = [
    ['sommaire en tête', '<div class="toc-marker"></div>' + TITLES, PLAIN_LINES],
    ['sommaire en dernier', TITLES + '<div class="toc-marker"></div>', PLAIN_LINES],
    ['sommaire au milieu des titres', '<h1>Alpha</h1><div class="toc-marker"></div><h2>Beta</h2><h1>Gamma</h1>', PLAIN_LINES],
    ['titres numérotés « Article »', '<div class="heading-numbering-config" data-style="article"></div><div class="toc-marker"></div>' + TITLES, ['Article 1 Alpha', '1.a Beta', 'Article 2 Gamma']],
  ];
  [['header', 'l\'en-tête'], ['footer', 'le pied de page']].forEach(([zone, zoneName]) => cases.push({
    id: 'toc_editor_preview_is_drawn_when_' + zone + '_is_done',
    description: 'Après « Terminer » ' + zoneName + ', le sommaire du corps montre ses titres (lignes, numérotation) dès le retour, sans rien taper : sommaire en tête, en dernier, au milieu, titres numérotés',
    run: async (h) => {
      await h.resetEditor();
      const seen = {};
      for (const [name, html] of TOC_DOCS) {
        Editor.setHTML(html);
        await h.sleep(150);
        const before = tocLines(h);
        HeaderFooterPreview.enterHeaderFooterMode(zone, 'default');
        await h.sleep(100);
        const inZone = h.tiptap().querySelector('.toc-marker') ? 'sommaire présent' : 'aucun sommaire';
        Editor.exitHeaderFooterModeIfActive();
        const right = tocLines(h);
        await h.sleep(200);
        seen[name] = { before, inZone, right, later: tocLines(h) };
      }
      const wanted = Object.fromEntries(TOC_DOCS.map(([name, , lines]) => [name, lines]));
      const pass = TOC_DOCS.every(([name, , lines]) => {
        const s = seen[name];
        return JSON.stringify(s.before) === JSON.stringify(lines) && s.inZone === 'aucun sommaire' && JSON.stringify(s.right) === JSON.stringify(lines) && JSON.stringify(s.later) === JSON.stringify(lines);
      });
      await h.resetEditor();
      return { pass, notes: JSON.stringify({ seen, wanted }) };
    },
  }));

  // Le même retour quand la zone qu'on quitte a ELLE-MÊME un titre : le sommaire du corps n'en reprend pas la ligne (il lisait la page d'avant la mise à jour, celle de la zone).
  cases.push({
    id: 'toc_editor_preview_does_not_keep_the_headings_of_the_zone_left',
    description: 'Un en-tête qui contient un titre : après « Terminer », le sommaire du corps ne montre que les titres du corps',
    run: async (h) => {
      await h.resetEditor();
      Editor.setHTML(TITLES + '<div class="toc-marker"></div>');
      await h.sleep(150);
      HeaderFooterPreview.enterHeaderFooterMode('header', 'default');
      await h.sleep(100);
      EditorCore.getEditor().commands.insertContent('<h1>Titre de la zone</h1>');
      await h.sleep(100);
      const inZone = h.tiptap().querySelectorAll('h1').length;
      Editor.exitHeaderFooterModeIfActive();
      const right = tocLines(h);
      await h.sleep(200);
      const later = tocLines(h);
      await h.resetEditor();
      const pass = inZone === 1 && JSON.stringify(right) === JSON.stringify(PLAIN_LINES) && JSON.stringify(later) === JSON.stringify(PLAIN_LINES);
      return { pass, notes: JSON.stringify({ inZone, right, later }) };
    },
  });

  // Le titre du sommaire exporté en PDF suit la langue de l'interface (carte d'Antoine du 29/09, « Oui, les deux »). Chemin normal (buildTocStack) et repli
  // (js/pdf-export.js : le bloc garde son titre seul quand buildTocStack échoue) - le repli portait « Sommaire » en dur. Pour atteindre le repli sans toucher au
  // code de l'export, la clé du texte « aucun titre » lève une exception le temps de l'appel : buildTocStack échoue APRÈS avoir lu le titre, le bloc garde le
  // titre du repli.
  ['fr', 'en'].forEach(lang => cases.push({
    id: 'toc_pdf_title_follows_interface_language_' + lang,
    description: 'Le titre du sommaire exporté en PDF (' + lang + ') est celui de la langue de l\'interface, aussi dans le repli du sommaire',
    run: async (h) => {
      const previousLang = I18n.getLang();
      const realT = I18n.t;
      const realWarn = console.warn;
      try {
        I18n.setLang(lang);
        const wanted = lang === 'en' ? 'Table of Contents' : 'Sommaire';
        const other = lang === 'en' ? 'Sommaire' : 'Table of Contents';
        const titles = (result, text) => h.findTextBlocks(result.content, b => h.blockPlainText(b) === text).length;
        const normal = await h.exportPdfContent('<div class="toc-marker"></div><h1>Alpha</h1><p>texte</p>', null);
        I18n.t = (key, vars) => { if (key === 'pdf.tocEmpty') throw new Error('test : texte du sommaire vide indisponible'); return realT.call(I18n, key, vars); };
        console.warn = () => {};
        let fallback;
        try { fallback = await h.exportPdfContent('<div class="toc-marker"></div><p>juste du texte</p>', null); }
        finally { I18n.t = realT; console.warn = realWarn; }
        const counts = { normal: titles(normal, wanted), normalOther: titles(normal, other), fallback: titles(fallback, wanted), fallbackOther: titles(fallback, other) };
        return { pass: counts.normal === 1 && counts.fallback === 1 && counts.normalOther === 0 && counts.fallbackOther === 0, notes: JSON.stringify(counts) };
      } finally { I18n.t = realT; console.warn = realWarn; I18n.setLang(previousLang); }
    },
  }));

  // --- Les lignes d'un sommaire sont des liens (js/toc-links.js) : l'aperçu de l'éditeur, la Lecture, le PDF ---
  // Un document assez long pour que les titres soient hors de l'écran au départ.
  const FILLER = n => Array.from({ length: n }, (_, i) => `<p>Ligne ${i + 1} qui allonge le document.</p>`).join('');
  // Le dernier titre est suivi d'assez de texte pour que la zone puisse défiler jusqu'à lui (elle s'arrête là où le document finit).
  const LONG_DOC = '<div class="toc-marker"></div><h1>Alpha</h1>' + FILLER(40) + '<h2>Beta</h2>' + FILLER(40) + '<h1>Gamma</h1>' + FILLER(70);
  // Où un titre se pose dans la zone qui défile : sa distance au bord haut de la zone, mesurée à l'écran (js/toc-links.js garde 12 px).
  const offsetIn = (heading, scroller) => heading.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  const clickLink = link => link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const caretBlock = () => { const { $from } = EditorCore.getEditor().state.selection; return $from.parent.type.name + ':' + $from.parent.textContent; };

  cases.push({
    id: 'toc_editor_lines_are_links_that_bring_the_heading_to_the_top',
    description: 'Dans l\'éditeur, chaque ligne de l\'aperçu du sommaire est un lien : son texte reste celui de la ligne, il garde la couleur du sommaire (pas le bleu des liens), et un clic amène le titre en haut de la zone visible et y met le curseur',
    run: async (h) => {
      await h.resetEditor();
      Editor.setHTML(LONG_DOC);
      await h.sleep(250);
      const scroller = document.getElementById('editor-container');
      const lines = Array.from(h.tiptap().querySelectorAll('.toc-entry-preview'));
      const links = lines.map(line => line.querySelector('a.toc-link'));
      const headings = Array.from(h.tiptap().querySelectorAll(':scope > h1, :scope > h2'));
      const style = links[0] ? getComputedStyle(links[0]) : null;
      const looks = style && { notBlue: style.color !== 'rgb(5, 99, 193)' && style.color === getComputedStyle(lines[0]).color, noUnderline: style.textDecorationLine === 'none', pointer: style.cursor === 'pointer' };
      const canScroll = scroller.scrollHeight > scroller.clientHeight + 500;
      const texts = lines.map(line => line.textContent);
      clickLink(links[2]);
      await h.sleep(150);
      const gamma = { offset: offsetIn(headings[2], scroller), caret: caretBlock(), noBlockSelected: !EditorCore.getEditor().state.selection.node };
      clickLink(links[1]);
      await h.sleep(150);
      const beta = { offset: offsetIn(headings[1], scroller), caret: caretBlock() };
      clickLink(links[0]);
      await h.sleep(150);
      const alpha = { offset: offsetIn(headings[0], scroller), caret: caretBlock(), scrollTop: scroller.scrollTop };
      const pass = lines.length === 3 && links.every(Boolean) && JSON.stringify(texts) === JSON.stringify(['Alpha', 'Beta', 'Gamma']) && canScroll
        && looks && looks.notBlue && looks.noUnderline && looks.pointer
        && Math.abs(gamma.offset - 12) < 3 && gamma.caret === 'heading:Gamma' && gamma.noBlockSelected
        && Math.abs(beta.offset - 12) < 3 && beta.caret === 'heading:Beta'
        && alpha.caret === 'heading:Alpha' && Math.abs(alpha.offset - 12) < 3;
      return { pass, notes: JSON.stringify({ texts, canScroll, looks, gamma, beta, alpha }) };
    },
  });

  cases.push({
    id: 'toc_editor_link_follows_the_heading_when_numbering_and_text_change',
    description: 'La ligne du sommaire cherche son titre à chaque clic : avec la numérotation « Article » (la ligne dit « Article 2 Gamma ») et après un titre ajouté devant, elle mène toujours au titre qu\'elle nomme',
    run: async (h) => {
      await h.resetEditor();
      Editor.setHTML(LONG_DOC);
      await h.sleep(250);
      const numSelect = document.getElementById('v2-heading-numbering-select');
      numSelect.value = 'article';
      numSelect.dispatchEvent(new Event('change', { bubbles: true }));
      await h.sleep(200);
      const scroller = document.getElementById('editor-container');
      const lineTexts = () => Array.from(h.tiptap().querySelectorAll('.toc-entry-preview')).map(line => line.textContent);
      const before = lineTexts();
      clickLink(h.tiptap().querySelectorAll('.toc-entry-preview a.toc-link')[2]);
      await h.sleep(150);
      const onNumbered = caretBlock();
      // Un titre de plus au début du document : toutes les lignes se redessinent, la dernière mène toujours à « Gamma ».
      Editor.setHTML('<div class="toc-marker"></div><h1>Nouveau</h1>' + LONG_DOC.replace('<div class="toc-marker"></div>', ''));
      await h.sleep(250);
      const after = lineTexts();
      const links = Array.from(h.tiptap().querySelectorAll('.toc-entry-preview a.toc-link'));
      clickLink(links[links.length - 1]);
      await h.sleep(150);
      const lastHeading = Array.from(h.tiptap().querySelectorAll(':scope > h1, :scope > h2')).pop();
      const onLast = { caret: caretBlock(), offset: offsetIn(lastHeading, scroller) };
      numSelect.value = 'none';
      numSelect.dispatchEvent(new Event('change', { bubbles: true }));
      await h.sleep(60);
      const pass = before.join('|') === 'Article 1 Alpha|1.a Beta|Article 2 Gamma' && onNumbered === 'heading:Gamma'
        && after.length === 4 && onLast.caret === 'heading:Gamma' && Math.abs(onLast.offset - 12) < 3;
      return { pass, notes: JSON.stringify({ before, onNumbered, after, onLast }) };
    },
  });

  cases.push({
    id: 'toc_reader_lines_are_links_reachable_by_keyboard',
    description: 'En Lecture, chaque ligne du sommaire est un lien (texte et classes de la ligne inchangés) : un clic, ou Entrée et Espace au clavier, amène le titre en haut de la zone de lecture ; une autre touche ne fait rien',
    run: async (h) => {
      await h.resetEditor();
      h.setA4Preview(true);
      try {
        await h.renderReaderMode(LONG_DOC, null);
        await h.sleep(300);
        const scroller = document.getElementById('reader-container');
        const lines = Array.from(document.querySelectorAll('#reader-container .reader-content .toc-entry'));
        const links = lines.map(line => line.querySelector('a.toc-link'));
        const headings = Array.from(document.querySelectorAll('#reader-container .reader-content > h1, #reader-container .reader-content > h2'));
        const shape = lines.map(line => line.className + '=' + line.textContent);
        const style = links[0] ? getComputedStyle(links[0]) : null;
        const looks = style && { sameColorAsLine: style.color === getComputedStyle(lines[0]).color, noUnderline: style.textDecorationLine === 'none', pointer: style.cursor === 'pointer' };
        const tabbable = links.every(a => a && a.tabIndex === 0 && a.getAttribute('role') === 'link');
        const canScroll = scroller.scrollHeight > scroller.clientHeight + 500;
        clickLink(links[2]);
        await h.sleep(150);
        const byClick = offsetIn(headings[2], scroller);
        const press = (link, key) => link.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
        links[1].focus();
        press(links[1], 'Enter');
        await h.sleep(150);
        const byEnter = offsetIn(headings[1], scroller);
        // Le focus d'un lien le fait apparaître à l'écran (le navigateur défile de lui-même) : le défilement se relève une fois le focus posé.
        links[2].focus();
        await h.sleep(100);
        const topBefore = scroller.scrollTop;
        press(links[2], 'a');
        await h.sleep(100);
        const otherKeyMoved = scroller.scrollTop !== topBefore;
        links[0].focus();
        press(links[0], ' ');
        await h.sleep(150);
        const bySpace = offsetIn(headings[0], scroller);
        const pass = lines.length === 3 && links.every(Boolean) && JSON.stringify(shape) === JSON.stringify(['toc-entry toc-level-1=Alpha', 'toc-entry toc-level-2=Beta', 'toc-entry toc-level-1=Gamma'])
          && looks && looks.sameColorAsLine && looks.noUnderline && looks.pointer && tabbable && canScroll
          && Math.abs(byClick - 12) < 3 && Math.abs(byEnter - 12) < 3 && !otherKeyMoved && Math.abs(bySpace - 12) < 3;
        return { pass, notes: JSON.stringify({ shape, looks, tabbable, canScroll, byClick, byEnter, otherKeyMoved, bySpace }) };
      } finally {
        h.setA4Preview(false);
        document.getElementById('editor-container').style.display = '';
        document.getElementById('reader-container').style.display = '';
        document.getElementById('btn-mode-edit').click();
        await h.sleep(60);
      }
    },
  });

  // Le PDF : trois pages, un titre par page ou deux (Beta et Gamma partagent la deuxième). Les mots d'un titre sont chacun un morceau de texte pour pdf.js : des titres d'un mot.
  const PDF_BREAK = '<div class="page-break-marker" contenteditable="false">Saut de page</div>';
  const PDF_DOC = '<div class="toc-marker"></div><h1>Alpha</h1><p>Texte un.</p>' + PDF_BREAK + '<h1>Beta</h1><h2>Gamma</h2><p>Texte deux.</p>' + PDF_BREAK + '<h1>Delta</h1><p>Fin.</p>';
  const PDF_HEADINGS = [['Alpha', 1], ['Beta', 2], ['Gamma', 2], ['Delta', 3]];

  cases.push({
    id: 'toc_pdf_lines_link_to_their_heading',
    description: 'Dans le PDF, le texte et le numéro de page de chaque ligne du sommaire sont des liens qui mènent au haut de leur titre, sur la page où il est peint (lu dans les octets du PDF : une destination par titre, deux liens par ligne)',
    run: async (h) => {
      await h.resetEditor();
      const result = await h.exportPdfContent(PDF_DOC, null);
      const links = await h.extractPdfLinks(result.base64);
      const truth = await h.extractPdfGroundTruth(result.base64);
      const all = links.pages.flatMap((p, i) => p.links.map(l => Object.assign({ on: i + 1 }, l)));
      const items = (page, str) => truth.pages[page - 1].textItems.filter(it => it.str === str);
      const perHeading = PDF_HEADINGS.map(([text, page]) => {
        // Les liens qui mènent à ce titre : sur sa page, juste au-dessus de la ligne où le titre est peint (le haut du lieu visé précède la ligne de base de moins de 40 pt).
        const toIt = all.filter(l => l.page === page && items(page, text).some(it => it.y - l.top > 0 && it.y - l.top < 40));
        const onText = toIt.filter(l => items(1, text).some(it => it.y >= l.y - 1 && it.y <= l.y + l.height + 1 && it.x >= l.x - 1 && it.x <= l.x + l.width));
        const onNumber = toIt.filter(l => items(1, String(page)).some(it => it.y >= l.y - 1 && it.y <= l.y + l.height + 1 && it.x >= l.x - 1 && it.x <= l.x + l.width));
        return { text, page, links: toIt.length, onText: onText.length, onNumber: onNumber.length, oneName: new Set(toIt.map(l => l.name)).size === 1 };
      });
      const pass = links.pages.length === 3 && all.length === 2 * PDF_HEADINGS.length && all.every(l => l.on === 1) && links.destinations.length === PDF_HEADINGS.length
        && new Set(all.map(l => l.name)).size === PDF_HEADINGS.length
        && perHeading.every(p => p.links === 2 && p.onText === 1 && p.onNumber === 1 && p.oneName);
      return { pass, notes: JSON.stringify({ pages: links.pages.length, links: all.length, destinations: links.destinations, perHeading }) };
    },
  });

  cases.push({
    id: 'toc_pdf_without_a_toc_writes_no_destination',
    description: 'Sans sommaire, le PDF n\'écrit aucune destination ni aucun lien : rien de plus à porter dans un long document',
    run: async (h) => {
      await h.resetEditor();
      const result = await h.exportPdfContent('<h1>Alpha</h1><p>Texte.</p>' + PDF_BREAK + '<h1>Beta</h1><p>Texte.</p>', null);
      const links = await h.extractPdfLinks(result.base64);
      const ids = JSON.stringify(result.content, (key, value) => (key === 'positions' || key.charAt(0) === '_' ? undefined : value)).match(/"id":"pp-h-/g) || [];
      const pass = links.pages.length === 2 && links.destinations.length === 0 && links.pages.every(p => p.links.length === 0) && ids.length === 0;
      return { pass, notes: JSON.stringify({ pages: links.pages.length, destinations: links.destinations, ids: ids.length }) };
    },
  });

  cases.push({
    id: 'toc_pdf_two_tocs_share_one_destination_per_heading',
    description: 'Deux sommaires dans un même document : l\'export ne se plaint pas d\'un nom déjà pris (pdfmake refuse deux `id` égaux), chaque titre a UNE destination et les quatre lignes y mènent',
    run: async (h) => {
      await h.resetEditor();
      const result = await h.exportPdfContent('<div class="toc-marker"></div><h1>Alpha</h1><p>Texte.</p><div class="toc-marker"></div><h1>Beta</h1><p>Texte.</p>', null);
      const links = await h.extractPdfLinks(result.base64);
      const all = links.pages.flatMap(p => p.links);
      const names = new Set(all.map(l => l.name));
      // Deux sommaires de deux lignes, deux liens par ligne.
      const pass = links.destinations.length === 2 && names.size === 2 && all.length === 8 && Array.from(names).every(n => links.destinations.includes(n));
      return { pass, notes: JSON.stringify({ destinations: links.destinations, names: Array.from(names), links: all.length }) };
    },
  });

  cases.push({
    id: 'toc_pdf_link_text_with_a_character_the_font_lacks_still_links',
    description: 'Une ligne du sommaire dont le titre porte un caractère que la police du texte n\'a pas (repli de police, le texte se coupe en plusieurs passages) reste un lien en entier',
    run: async (h) => {
      await h.resetEditor();
      const result = await h.exportPdfContent('<div class="toc-marker"></div><h1>Écho ☑ final</h1><p>Texte.</p>', null);
      const links = await h.extractPdfLinks(result.base64);
      const all = links.pages.flatMap(p => p.links);
      const spans = all.filter(l => l.page === 1 && l.top != null);
      // Chaque passage du titre (« Écho », la case, « final ») et le numéro de page portent le lien : au moins quatre rectangles, tous vers la même destination.
      const pass = spans.length >= 4 && new Set(spans.map(l => l.name)).size === 1 && links.destinations.length === 1;
      return { pass, notes: JSON.stringify({ links: spans.length, destinations: links.destinations }) };
    },
  });

  // --- Les réglages du sommaire (js/toc-options.js, la barre qui le surmonte) : les niveaux listés (de Hx à Hy) et le numéro de page de chaque titre ---
  const TOC_DOC = (marker, extra) => marker + '<h1>Alpha</h1><h2>Beta</h2><h3>Gamma</h3><h2>Delta</h2><h1>Epsilon</h1>' + (extra || '');
  const previewLines = h => Array.from(h.tiptap().querySelectorAll('.toc-entry-preview')).map(el => el.textContent);
  const tocNode = () => { let found = null; EditorCore.getEditor().state.doc.descendants((node, pos) => { if (!found && node.type.name === 'toc') found = { node, pos }; }); return found; };

  cases.push({
    id: 'toc_options_are_written_in_the_html_and_read_back',
    description: 'Les réglages du sommaire s\'écrivent dans le HTML du modèle (`data-toc-from`, `data-toc-to`, `data-toc-pages="false"`, chacun seulement quand il n\'est pas celui d\'avant) et se relisent à l\'identique ; un sommaire sans réglage s\'écrit comme avant ; une valeur absurde ou renversée est remise en ordre',
    run: async (h) => {
      await h.resetEditor();
      const bad = [];
      const written = html => (html.match(/<div class="toc-marker"[^>]*>/) || [''])[0];
      const roundTrip = marker => { Editor.setHTML(marker + '<h1>Alpha</h1>'); return { html: written(Editor.getHTML()), options: tocNode() && tocNode().node.attrs.options }; };
      const plain = roundTrip('<div class="toc-marker"></div>');
      if (plain.html !== '<div class="toc-marker">' || plain.options !== null) bad.push('sans réglage=' + JSON.stringify(plain));
      const all = roundTrip('<div class="toc-marker" data-toc-from="2" data-toc-to="3" data-toc-pages="false"></div>');
      if (all.html !== '<div class="toc-marker" data-toc-from="2" data-toc-to="3" data-toc-pages="false">' || JSON.stringify(all.options) !== JSON.stringify({ from: 2, to: 3, pages: false })) bad.push('trois réglages=' + JSON.stringify(all));
      const onlyPages = roundTrip('<div class="toc-marker" data-toc-pages="false"></div>');
      if (onlyPages.html !== '<div class="toc-marker" data-toc-pages="false">') bad.push('sans numéros seul=' + JSON.stringify(onlyPages));
      // Les valeurs d'avant écrites à la main s'effacent : le HTML redevient celui d'un sommaire sans réglage.
      const explicitDefaults = roundTrip('<div class="toc-marker" data-toc-from="1" data-toc-to="6" data-toc-pages="true"></div>');
      if (explicitDefaults.html !== '<div class="toc-marker">' || explicitDefaults.options !== null) bad.push('valeurs d\'avant=' + JSON.stringify(explicitDefaults));
      const swapped = roundTrip('<div class="toc-marker" data-toc-from="5" data-toc-to="2"></div>');
      if (JSON.stringify(swapped.options) !== JSON.stringify({ from: 2, to: 5, pages: true })) bad.push('niveaux renversés=' + JSON.stringify(swapped));
      const absurd = roundTrip('<div class="toc-marker" data-toc-from="0" data-toc-to="abc"></div>');
      if (absurd.html !== '<div class="toc-marker">' || absurd.options !== null) bad.push('valeurs absurdes=' + JSON.stringify(absurd));
      // Un collage entre deux modèles garde les réglages (le HTML est ce que Ctrl + C emporte).
      Editor.setHTML('<div class="toc-marker" data-toc-from="2" data-toc-to="4"></div><h1>Alpha</h1>');
      const copied = written(Editor.getHTML());
      Editor.setHTML('<p>autre</p>' + copied + '</div>');
      const pasted = tocNode() && tocNode().node.attrs.options;
      if (JSON.stringify(pasted) !== JSON.stringify({ from: 2, to: 4, pages: true })) bad.push('collage=' + JSON.stringify(pasted));
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'toc_editor_preview_lists_only_the_chosen_levels_and_links_keep_their_heading',
    description: 'L\'aperçu du sommaire dans l\'éditeur ne liste que les niveaux choisis (de H2 à H3 : « Beta », « Gamma », « Delta »), garde la numérotation de TOUS les titres (« Article » : « 1.a Beta ») et chaque ligne mène toujours à SON titre (le rang parmi tous les titres, pas parmi les lignes)',
    run: async (h) => {
      await h.resetEditor();
      const bad = [];
      Editor.setHTML(TOC_DOC('<div class="toc-marker" data-toc-from="2" data-toc-to="3"></div>'));
      await h.sleep(200);
      const lines = previewLines(h);
      if (lines.join('|') !== 'Beta|Gamma|Delta') bad.push('H2 à H3=' + lines.join('|'));
      const padding = Array.from(h.tiptap().querySelectorAll('.toc-entry-preview')).map(el => el.style.paddingLeft).join('|');
      if (padding !== '14px|28px|14px') bad.push('retrait=' + padding);
      // La ligne « Gamma » (la deuxième) mène au titre Gamma, la troisième à « Delta » : leur rang parmi TOUS les titres est le troisième et le quatrième.
      const links = Array.from(h.tiptap().querySelectorAll('.toc-entry-preview a.toc-link'));
      const clickLink = link => link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      const caret = () => { const { $from } = EditorCore.getEditor().state.selection; return $from.parent.type.name + ':' + $from.parent.textContent; };
      clickLink(links[1]); await h.sleep(100);
      const onGamma = caret();
      clickLink(links[2]); await h.sleep(100);
      const onDelta = caret();
      clickLink(links[0]); await h.sleep(100);
      const onBeta = caret();
      if (onGamma !== 'heading:Gamma' || onDelta !== 'heading:Delta' || onBeta !== 'heading:Beta') bad.push('liens=' + [onBeta, onGamma, onDelta].join(','));
      // La numérotation « Article » compte tous les titres : le sommaire qui commence à H2 garde « 1.a » pour Beta.
      Editor.setHTML('<div class="heading-numbering-config" data-style="article"></div>' + TOC_DOC('<div class="toc-marker" data-toc-from="2"></div>'));
      await h.sleep(200);
      const numbered = previewLines(h);
      if (numbered.join('|') !== '1.a Beta|1.a.1 Gamma|1.b Delta') bad.push('Article=' + numbered.join('|'));
      // Aucun titre dans les niveaux : la phrase « aucun titre », comme les sorties.
      Editor.setHTML(TOC_DOC('<div class="toc-marker" data-toc-from="5" data-toc-to="6"></div>'));
      await h.sleep(200);
      const marker = h.tiptap().querySelector('.toc-marker');
      if (marker.textContent !== I18n.t('pdf.tocEmpty') || previewLines(h).length) bad.push('aucun titre=' + marker.textContent);
      // Le sommaire sans réglage liste tout (cinq lignes), comme avant.
      Editor.setHTML(TOC_DOC('<div class="toc-marker"></div>'));
      await h.sleep(200);
      if (previewLines(h).join('|') !== 'Alpha|Beta|Gamma|Delta|Epsilon') bad.push('sans réglage=' + previewLines(h).join('|'));
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'toc_editor_preview_shows_the_page_number_of_each_heading_when_asked',
    description: 'Dans l\'éditeur, l\'aperçu du sommaire écrit le numéro de page de chaque titre (celui de l\'aperçu de la page : Alpha 1, Beta 2, Gamma 2, Delta 3) sans changer le texte de la ligne ; sans le réglage « N° de page » aucun numéro ; sans aperçu de la page un tiret, jamais un numéro deviné',
    run: async (h) => {
      await h.resetEditor();
      const bad = [];
      const pageOf = () => Array.from(h.tiptap().querySelectorAll('.toc-entry-preview')).map(el => el.getAttribute('data-page'));
      const drawn = async marker => {
        Editor.setHTML(marker + '<h1>Alpha</h1><p>Texte un.</p>' + PDF_BREAK + '<h1>Beta</h1><h2>Gamma</h2><p>Texte deux.</p>' + PDF_BREAK + '<h1>Delta</h1><p>Fin.</p>');
        await h.sleep(200);
        HeaderFooterPreview.renderPaginationOverlay();
        await h.sleep(250);
      };
      h.setA4Preview(true);
      try {
        await drawn('<div class="toc-marker"></div>');
        if (pageOf().join() !== '1,2,2,3') bad.push('avec l\'aperçu de la page=' + pageOf().join());
        if (previewLines(h).join('|') !== 'Alpha|Beta|Gamma|Delta') bad.push('texte des lignes=' + previewLines(h).join('|'));
        const shown = Array.from(h.tiptap().querySelectorAll('.toc-entry-preview')).map(el => getComputedStyle(el, '::after').content);
        if (shown.join() !== '"1","2","2","3"') bad.push('numéros peints=' + shown.join());
        // Avec les niveaux H2 seuls, le numéro de Gamma reste celui de SON titre (page 2), pas celui du premier titre.
        await drawn('<div class="toc-marker" data-toc-from="2" data-toc-to="2"></div>');
        if (pageOf().join() !== '2' || previewLines(h).join('|') !== 'Gamma') bad.push('H2 seul=' + pageOf().join() + ' ' + previewLines(h).join('|'));
        await drawn('<div class="toc-marker" data-toc-pages="false"></div>');
        if (pageOf().some(value => value !== null) || previewLines(h).length !== 4) bad.push('sans numéros=' + pageOf().join());
      } finally { h.setA4Preview(false); }
      // Sans aperçu de la page, la pagination n'est pas connue : un tiret.
      HeaderFooterPreview.renderPaginationOverlay();
      Editor.setHTML('<div class="toc-marker"></div><h1>Alpha</h1><h1>Beta</h1>');
      await h.sleep(250);
      if (pageOf().join() !== '–,–') bad.push('sans aperçu de la page=' + pageOf().join());
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'toc_bar_changes_the_options_the_preview_keeps_the_selection_and_undoes',
    description: 'Les contrôles de la barre du sommaire changent ses réglages : l\'aperçu se redessine, le sommaire reste sélectionné et la barre ouverte, un seul Ctrl + Z rend l\'état d\'avant ; monter le premier niveau au-dessus du dernier emmène le dernier (et inversement) ; revenir aux valeurs d\'avant efface les attributs du HTML ; un document en lecture seule n\'a pas de barre',
    run: async (h) => {
      await h.resetEditor();
      const bad = [];
      Editor.setHTML(TOC_DOC('<div class="toc-marker"></div>'));
      await h.sleep(200);
      const editor = EditorCore.getEditor();
      editor.chain().setNodeSelection(tocNode().pos).run();
      await h.sleep(150);
      const bar = () => document.querySelector('.v2-toc-toolbar');
      const options = () => tocNode().node.attrs.options;
      // Une liste se règle comme la personne le fait : la valeur change, l'évènement « input » part ; le bouton répond à l'appui (js/editor-core.js:createFloatingPanel).
      const pick = async (role, value) => { const select = bar().querySelector(`select[data-role="${role}"]`); select.value = String(value); select.dispatchEvent(new Event('input', { bubbles: true })); await h.sleep(120); };
      const togglePages = async () => { bar().querySelector('button[data-action="toc-pages"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); await h.sleep(120); };
      const state = () => ({ from: bar().querySelector('select[data-role="toc-from"]').value, to: bar().querySelector('select[data-role="toc-to"]').value, pages: bar().querySelector('button[data-action="toc-pages"]').classList.contains('is-active'), open: bar().classList.contains('visible') });
      const selectedToc = () => !!(editor.state.selection.node && editor.state.selection.node.type.name === 'toc');
      if (!state().open) return { pass: false, notes: 'la barre du sommaire n\'est pas ouverte sur le sommaire sélectionné' };
      await pick('toc-from', 2);
      if (JSON.stringify(options()) !== JSON.stringify({ from: 2, to: 6, pages: true }) || previewLines(h).join('|') !== 'Beta|Gamma|Delta') bad.push('de H2=' + JSON.stringify(options()) + ' ' + previewLines(h).join('|'));
      if (!selectedToc() || !state().open || state().from !== '2') bad.push('après de H2 : sélection=' + selectedToc() + ' barre=' + JSON.stringify(state()));
      await pick('toc-to', 3);
      if (JSON.stringify(options()) !== JSON.stringify({ from: 2, to: 3, pages: true })) bad.push('à H3=' + JSON.stringify(options()));
      // Le dernier niveau choisi sous le premier emmène le premier ; le premier au-dessus du dernier emmène le dernier ; les listes le disent.
      await pick('toc-to', 1);
      if (JSON.stringify(options()) !== JSON.stringify({ from: 1, to: 1, pages: true }) || state().from !== '1' || state().to !== '1') bad.push('à H1 emmène le premier=' + JSON.stringify(options()) + JSON.stringify(state()));
      await pick('toc-from', 4);
      if (JSON.stringify(options()) !== JSON.stringify({ from: 4, to: 4, pages: true }) || state().to !== '4') bad.push('de H4 emmène le dernier=' + JSON.stringify(options()) + JSON.stringify(state()));
      await togglePages();
      if (options().pages !== false || !/data-toc-pages="false"/.test(Editor.getHTML()) || state().pages) bad.push('sans numéros=' + JSON.stringify(options()) + JSON.stringify(state()));
      // Revenir aux valeurs d'avant : plus aucun réglage, plus aucun attribut.
      await pick('toc-from', 1);
      await pick('toc-to', 6);
      await togglePages();
      if (options() !== null || /data-toc-/.test(Editor.getHTML()) || !state().pages) bad.push('retour aux valeurs d\'avant=' + JSON.stringify(options()) + ' ' + Editor.getHTML().slice(0, 120));
      // Ctrl + Z : un geste, un pas.
      await pick('toc-to', 3);
      editor.commands.undo();
      await h.sleep(150);
      if (options() !== null || previewLines(h).length !== 5 || state().to !== '6') bad.push('Ctrl+Z=' + JSON.stringify(options()) + ' ' + previewLines(h).length + ' lignes, barre ' + JSON.stringify(state()));
      // En lecture seule la barre n'existe pas, et ses contrôles ne changent rien.
      editor.setEditable(false);
      editor.chain().setNodeSelection(tocNode().pos).run();
      await h.sleep(150);
      const hidden = !bar().classList.contains('visible');
      await pick('toc-from', 3);
      const unchanged = options() === null;
      editor.setEditable(true);
      if (!hidden || !unchanged) bad.push('lecture seule : barre cachée=' + hidden + ' réglages inchangés=' + unchanged);
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'toc_insert_selects_the_new_toc_so_its_bar_opens',
    description: 'Insérer un sommaire (le bouton) le laisse sélectionné et la barre de ses réglages s\'ouvre au-dessus de lui (« Titres H1 à H6 », « N° de page » allumé) ; un second sommaire inséré est celui qui est sélectionné ; la barre se ferme dès que le curseur quitte le sommaire',
    run: async (h) => {
      await h.resetEditor();
      const bad = [];
      Editor.setHTML('<h1>Alpha</h1><p>Texte</p><h2>Beta</h2><p>Fin</p>');
      await h.sleep(150);
      const editor = EditorCore.getEditor();
      await h.focusInElement(h.tiptap().querySelectorAll('p')[0], true);
      await h.clickButton('v2-btn-toc');
      await h.sleep(250);
      const bar = () => document.querySelector('.v2-toc-toolbar');
      const open = () => !!bar() && bar().classList.contains('visible');
      const selected = () => editor.state.selection.node && editor.state.selection.node.type.name;
      if (selected() !== 'toc' || !open()) bad.push('après l\'insertion : sélection=' + selected() + ' barre=' + open());
      if (open()) {
        const state = { from: bar().querySelector('select[data-role="toc-from"]').value, to: bar().querySelector('select[data-role="toc-to"]').value, pages: bar().querySelector('button[data-action="toc-pages"]').classList.contains('is-active'), pressed: bar().querySelector('button[data-action="toc-pages"]').getAttribute('aria-pressed') };
        if (state.from !== '1' || state.to !== '6' || !state.pages || state.pressed !== 'true') bad.push('barre=' + JSON.stringify(state));
        const barBox = bar().getBoundingClientRect();
        const tocBox = h.tiptap().querySelector('.toc-marker').getBoundingClientRect();
        if (!(barBox.bottom <= tocBox.top + 1)) bad.push('la barre n\'est pas au-dessus du sommaire : ' + JSON.stringify({ barBottom: Math.round(barBox.bottom), tocTop: Math.round(tocBox.top) }));
      }
      // Un second sommaire : la sélection passe au nouveau, qui est celui dont la barre dit les réglages.
      await h.focusInElement(h.tiptap().querySelectorAll('p')[h.tiptap().querySelectorAll('p').length - 1], true);
      await h.clickButton('v2-btn-toc');
      await h.sleep(250);
      const tocs = []; editor.state.doc.descendants((node, pos) => { if (node.type.name === 'toc') tocs.push(pos); });
      if (tocs.length !== 2 || editor.state.selection.from !== tocs[1]) bad.push('second sommaire : positions=' + tocs.join() + ' sélection=' + editor.state.selection.from);
      // Le curseur dans le texte : la barre se ferme.
      await h.focusInElement(h.tiptap().querySelectorAll('p')[0], true);
      await h.sleep(200);
      if (open()) bad.push('la barre reste ouverte hors du sommaire');
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'toc_reader_lists_only_the_chosen_levels',
    description: 'En Lecture, le sommaire ne liste que les niveaux choisis (de H2 à H3), chaque ligne mène à SON titre, et le numéro de page n\'y est pas (pas de pages) ; sans réglage, tout est listé comme avant',
    run: async (h) => {
      await h.resetEditor();
      h.setA4Preview(true);
      try {
        const bad = [];
        const read = async marker => {
          await h.renderReaderMode(TOC_DOC(marker, FILLER(60)), null);
          await h.sleep(300);
          return Array.from(document.querySelectorAll('#reader-container .reader-content .toc-entry')).map(line => line.className.replace('toc-entry ', '') + '=' + line.textContent);
        };
        const levels = await read('<div class="toc-marker" data-toc-from="2" data-toc-to="3" data-toc-pages="false"></div>');
        if (levels.join('|') !== 'toc-level-2=Beta|toc-level-3=Gamma|toc-level-2=Delta') bad.push('H2 à H3=' + levels.join('|'));
        const links = Array.from(document.querySelectorAll('#reader-container .reader-content .toc-entry a.toc-link'));
        const scroller = document.getElementById('reader-container');
        const headings = Array.from(document.querySelectorAll('#reader-container .reader-content > h1, #reader-container .reader-content > h2, #reader-container .reader-content > h3'));
        links[1].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        await h.sleep(150);
        const gammaOffset = headings[2].getBoundingClientRect().top - scroller.getBoundingClientRect().top;
        if (headings[2].textContent !== 'Gamma' || Math.abs(gammaOffset - 12) > 3) bad.push('« Gamma » à ' + Math.round(gammaOffset) + ' px');
        const none = await read('<div class="toc-marker" data-toc-from="5" data-toc-to="6"></div>');
        const emptyText = (document.querySelector('#reader-container .reader-content .toc-empty') || {}).textContent;
        if (none.length || emptyText !== I18n.t('pdf.tocEmpty')) bad.push('aucun titre=' + none.join('|') + ' / ' + emptyText);
        const everything = await read('<div class="toc-marker"></div>');
        if (everything.length !== 5) bad.push('sans réglage=' + everything.length + ' lignes');
        return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
      } finally {
        h.setA4Preview(false);
        document.getElementById('editor-container').style.display = '';
        document.getElementById('reader-container').style.display = '';
        document.getElementById('btn-mode-edit').click();
        await h.sleep(60);
      }
    },
  });

  cases.push({
    id: 'toc_pdf_lists_only_the_chosen_levels_and_writes_page_numbers_only_when_asked',
    description: 'Le sommaire du PDF ne liste que les niveaux choisis et son numéro de page est celui de SON titre (H2 seul : « Gamma 2 », pas le numéro du premier titre) ; sans « N° de page » aucun numéro n\'est écrit dans le sommaire et le titre prend toute la ligne ; sans réglage rien ne change (quatre lignes, quatre numéros)',
    run: async (h) => {
      await h.resetEditor();
      const bad = [];
      // Les lignes du sommaire sur la première page : le texte et le numéro de chaque ligne, lus dans les octets du PDF (les mots des titres sont des morceaux de texte pour pdf.js).
      const page1 = async marker => {
        const result = await h.exportPdfContent(PDF_DOC.replace('<div class="toc-marker"></div>', marker), null);
        const truth = await h.extractPdfGroundTruth(result.base64);
        const items = truth.pages[0].textItems.filter(it => it.str.trim());
        // Combien de fois chaque titre est écrit sur la première page : le sommaire en ajoute une, et seul « Alpha » est aussi un titre de cette page (les autres sont sur les pages 2 et 3).
        const words = ['Alpha', 'Beta', 'Gamma', 'Delta'].map(word => items.filter(it => it.str === word).length);
        const numbers = items.filter(it => /^[0-9]+$/.test(it.str)).map(it => it.str);
        return { result, truth, words, numbers, pages: truth.pages.length };
      };
      // Sans réglage : quatre titres, leurs numéros de page 1, 2, 2, 3 (rien de changé).
      const plain = await page1('<div class="toc-marker"></div>');
      if (plain.pages !== 3 || plain.words.join() !== '2,1,1,1' || plain.numbers.join() !== '1,2,2,3') bad.push('sans réglage=' + JSON.stringify({ words: plain.words, numbers: plain.numbers }));
      // H2 seul : « Gamma » et son numéro de page, le deuxième (le rang du titre parmi tous, pas celui de la ligne).
      const h2 = await page1('<div class="toc-marker" data-toc-from="2" data-toc-to="2"></div>');
      if (h2.words.join() !== '1,0,1,0' || h2.numbers.join() !== '2') bad.push('H2 seul=' + JSON.stringify({ words: h2.words, numbers: h2.numbers }));
      // H1 seul : trois lignes (Alpha, Beta, Delta), numéros 1, 2, 3.
      const h1 = await page1('<div class="toc-marker" data-toc-to="1"></div>');
      if (h1.words.join() !== '2,1,0,1' || h1.numbers.join() !== '1,2,3') bad.push('H1 seul=' + JSON.stringify({ words: h1.words, numbers: h1.numbers }));
      // Sans numéro de page : les quatre titres, aucun nombre dans le sommaire.
      const noPages = await page1('<div class="toc-marker" data-toc-pages="false"></div>');
      if (noPages.words.join() !== '2,1,1,1' || noPages.numbers.length) bad.push('sans numéros=' + JSON.stringify({ words: noPages.words, numbers: noPages.numbers }));
      // Les liens : un par ligne listée, et la ligne de H2 seul mène à « Gamma » (page 2).
      const links = await h.extractPdfLinks(h2.result.base64);
      const all = links.pages.flatMap(p => p.links);
      if (all.length !== 2 || all.some(link => link.page !== 2)) bad.push('liens de H2 seul=' + JSON.stringify(all.map(link => link.page)));
      const noPagesLinks = (await h.extractPdfLinks(noPages.result.base64)).pages.flatMap(p => p.links);
      if (noPagesLinks.length !== 4) bad.push('liens sans numéros=' + noPagesLinks.length + ' (un par ligne, le numéro n\'est plus un lien)');
      // Aucun titre dans les niveaux : la phrase « aucun titre », sans numéro.
      const none = await h.exportPdfContent(PDF_DOC.replace('<div class="toc-marker"></div>', '<div class="toc-marker" data-toc-from="5" data-toc-to="6"></div>'), null);
      const noneTruth = await h.extractPdfGroundTruth(none.base64);
      const noneText = noneTruth.pages[0].textItems.map(it => it.str).join(' ');
      if (noneText.indexOf(I18n.t('pdf.tocEmpty').split(' ')[0]) === -1) bad.push('aucun titre : ' + noneText.slice(0, 120));
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  // Un sommaire venu de Word (`data-toc-look="word"`, js/toc-options.js) : la mise en forme de ses styles « TM 1 » à « TM 3 » (retrait 0, 11 et 22 pt ; avant 0, 0 et 2 pt ; après 5 pt ; corps 11, 10 et 11 pt ; interligne 1,08 ;
  // gras au troisième ; police Arial), pas de titre « Sommaire », des points de conduite avant le numéro de page.
  const WORD_LEVELS = '0/0/5/11/1.08/0/Arial;11/0/5/10/1.08/0/Arial;22/2/5/11/1.08/1/Arial';
  const WORD_TOC = extra => '<div class="toc-marker" data-toc-look="word" data-toc-levels="' + WORD_LEVELS + '"' + (extra || '') + '></div>';
  const PX = pt => pt * 96 / 72;

  cases.push({
    id: 'toc_word_look_editor_preview_has_the_style_of_each_level_and_dot_leaders',
    description: 'L\'aperçu d\'un sommaire venu de Word : une ligne par titre au retrait, à l\'espace, au corps, au gras, à la police et à l\'interligne de SON style (11 pt de retrait par niveau, 10 pt au deuxième, gras au troisième), des points de conduite entre le titre et le numéro de page, aucune boîte en pointillés qui prenne de la place (marge et remplissage nuls) ; sans la mise en forme de Word, rien ne change',
    run: async (h) => {
      await h.resetEditor();
      const bad = [];
      Editor.setHTML(TOC_DOC(WORD_TOC()));
      await h.sleep(250);
      const marker = h.tiptap().querySelector('.toc-marker');
      const lines = Array.from(h.tiptap().querySelectorAll('.toc-entry-preview'));
      if (lines.map(el => el.textContent.replace(/\.{3,}/g, '')).join('|') !== 'Alpha|Beta|Gamma|Delta|Epsilon') bad.push('lignes=' + lines.map(el => el.textContent.slice(0, 20)).join('|'));
      const style = el => ({ pad: parseFloat(el.style.paddingLeft), top: parseFloat(el.style.marginTop), bottom: parseFloat(el.style.marginBottom), size: el.style.fontSize, weight: el.style.fontWeight, family: el.style.fontFamily });
      const [alpha, beta, gamma] = lines.map(style);
      if (!near(alpha.pad, 0, 0.1) || !near(beta.pad, PX(11), 0.1) || !near(gamma.pad, PX(22), 0.1)) bad.push('retraits=' + [alpha.pad, beta.pad, gamma.pad]);
      if (!near(gamma.top, PX(2), 0.1) || !near(alpha.bottom, PX(5), 0.1)) bad.push('espaces=' + JSON.stringify([gamma.top, alpha.bottom]));
      if (alpha.size !== '11pt' || beta.size !== '10pt' || gamma.weight !== '700' || alpha.weight !== '' || !/Arial/.test(alpha.family)) bad.push('corps, gras, police=' + JSON.stringify([alpha, beta, gamma]));
      if (!lines.every(el => el.querySelector('.toc-leader'))) bad.push('points de conduite : ' + lines.map(el => !!el.querySelector('.toc-leader')));
      const box = getComputedStyle(marker);
      if (parseFloat(box.paddingTop) !== 0 || parseFloat(box.marginTop) !== 0 || box.borderTopStyle !== 'none') bad.push('boîte : remplissage ' + box.paddingTop + ', marge ' + box.marginTop + ', trait ' + box.borderTopStyle);
      // Les points remplissent la ligne : le numéro de page est collé à droite de la ligne.
      const lineRect = lines[0].getBoundingClientRect();
      const numberRight = lineRect.right;
      if (!(lines[0].querySelector('.toc-leader').getBoundingClientRect().width > 100) || numberRight - lineRect.left < 100) bad.push('les points ne remplissent pas la ligne : ' + Math.round(lines[0].querySelector('.toc-leader').getBoundingClientRect().width));
      // Sans les points demandés (`data-toc-leader="none"`) ou sans numéros de page : pas de points.
      Editor.setHTML(TOC_DOC(WORD_TOC(' data-toc-leader="none"')));
      await h.sleep(200);
      if (h.tiptap().querySelector('.toc-leader')) bad.push('data-toc-leader="none" : des points quand même');
      Editor.setHTML(TOC_DOC(WORD_TOC(' data-toc-pages="false"')));
      await h.sleep(200);
      if (h.tiptap().querySelector('.toc-leader')) bad.push('sans numéros de page : des points quand même');
      // Un sommaire de l'éditeur (sans la mise en forme de Word) : les retraits de 14 px par niveau, aucun point de conduite.
      Editor.setHTML(TOC_DOC('<div class="toc-marker"></div>'));
      await h.sleep(200);
      const plain = Array.from(h.tiptap().querySelectorAll('.toc-entry-preview')).map(el => el.style.paddingLeft).join('|');
      if (plain !== '0px|14px|28px|14px|0px' || h.tiptap().querySelector('.toc-leader')) bad.push('sans mise en forme de Word=' + plain);
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'toc_word_look_reader_has_no_title_and_the_style_of_each_level',
    description: 'En Lecture, un sommaire venu de Word n\'a pas de titre « Sommaire » et ses lignes ont le retrait, les espaces, le corps, le gras et la police de leur style ; un sommaire de l\'éditeur garde son titre',
    run: async (h) => {
      await h.resetEditor();
      h.setA4Preview(true);
      try {
        const bad = [];
        await h.renderReaderMode(TOC_DOC(WORD_TOC(), FILLER(10)), null);
        await h.sleep(300);
        const root = document.querySelector('#reader-container .reader-content');
        if (root.querySelector('.toc-title')) bad.push('un titre « Sommaire » en Lecture');
        const lines = Array.from(root.querySelectorAll('.toc-entry'));
        const style = el => ({ left: parseFloat(el.style.marginLeft), top: parseFloat(el.style.marginTop), bottom: parseFloat(el.style.marginBottom), size: el.style.fontSize, weight: el.style.fontWeight, family: el.style.fontFamily });
        const [alpha, beta, gamma] = lines.map(style);
        if (lines.length !== 5 || !near(alpha.left, 0, 0.1) || !near(beta.left, PX(11), 0.1) || !near(gamma.left, PX(22), 0.1)) bad.push('retraits=' + JSON.stringify(lines.map(style).map(l => l.left)));
        if (!near(gamma.top, PX(2), 0.1) || !near(alpha.bottom, PX(5), 0.1) || beta.size !== '10pt' || gamma.weight !== '700' || !/Arial/.test(alpha.family)) bad.push('style=' + JSON.stringify([alpha, beta, gamma]));
        const marker = root.querySelector('.toc-marker');
        if (parseFloat(getComputedStyle(marker).marginTop) !== 0) bad.push('marge du sommaire : ' + getComputedStyle(marker).marginTop);
        await h.renderReaderMode(TOC_DOC('<div class="toc-marker"></div>', FILLER(10)), null);
        await h.sleep(300);
        if (!document.querySelector('#reader-container .reader-content .toc-title')) bad.push('le sommaire de l\'éditeur a perdu son titre');
        return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
      } finally {
        h.setA4Preview(false);
        document.getElementById('editor-container').style.display = '';
        document.getElementById('reader-container').style.display = '';
        document.getElementById('btn-mode-edit').click();
        await h.sleep(60);
      }
    },
  });

  cases.push({
    id: 'toc_word_look_pdf_has_no_title_the_style_of_each_level_and_dot_leaders',
    description: 'Le PDF d\'un sommaire venu de Word n\'a pas de titre « Sommaire », écrit chaque ligne au retrait et au corps de son style (Gamma 11 pt plus à droite qu\'Alpha et en 10 pt ; Zeta 22 pt, en 11 pt gras), son numéro de page à droite, et une ligne de points de conduite entre les deux (un trait pointillé aux bouts ronds sur la ligne de base) ; sans points demandés, aucun trait',
    run: async (h) => {
      await h.resetEditor();
      const bad = [];
      const pdf = async marker => {
        const result = await h.exportPdfContent(PDF_DOC.replace('<div class="toc-marker"></div>', marker).replace('<h2>Gamma</h2>', '<h2>Gamma</h2><h3>Zeta</h3>'), null);
        const truth = await h.extractPdfGroundTruth(result.base64);
        const lines = await h.extractPdfLines(result.base64);
        return { result, items: truth.pages[0].textItems.filter(it => it.str.trim()), lines: lines.pages[0] ? lines.pages[0].lines : [] };
      };
      const word = await pdf(WORD_TOC());
      const text = word.items.map(it => it.str).join(' ');
      if (text.indexOf(I18n.t('pdf.tocTitle')) !== -1) bad.push('le titre « ' + I18n.t('pdf.tocTitle') + ' » est écrit : ' + text.slice(0, 120));
      const at = word2 => { const hits = word.items.filter(it => it.str === word2); return hits[0]; };
      const [alpha, gamma, zeta] = [at('Alpha'), at('Gamma'), at('Zeta')];
      if (!alpha || !gamma || !zeta) bad.push('lignes introuvables : ' + text.slice(0, 160));
      else if (!near(gamma.x - alpha.x, 11, 0.8) || !near(zeta.x - alpha.x, 22, 0.8)) bad.push('retraits (pt) : Gamma ' + (gamma.x - alpha.x).toFixed(1) + ', Zeta ' + (zeta.x - alpha.x).toFixed(1));
      // Le corps, le gras et la police de chaque ligne, lus dans le contenu pdfmake : Alpha (niveau 1) 11 pt, Gamma (niveau 2) 10 pt, Zeta (niveau 3) 11 pt gras ; la police d'Arial.
      const tocBlock = word.result.content.find(block => block && block.stack && block._tocOptions);
      const first = line => (line.columns ? line.columns[0] : line);
      const rows = tocBlock ? tocBlock.stack.map(first) : [];
      const sizes = rows.map(row => row.fontSize + (row.bold ? 'b' : ''));
      if (sizes.join() !== '11,11,10,11b,11') bad.push('corps et gras des lignes=' + sizes.join());
      if (rows.length && rows.some(row => !row.font || /roboto/i.test(row.font))) bad.push('police des lignes=' + rows.map(row => row.font).join());
      const dotted = word.lines.filter(line => Math.abs(line.y1 - line.y2) < 0.1 && line.x2 - line.x1 > 60);
      if (dotted.length < 4) bad.push('lignes de points de conduite : ' + dotted.length + ' (une par entrée listée, au moins 4)');
      const noLeader = await pdf(WORD_TOC(' data-toc-leader="none"'));
      if (noLeader.lines.filter(line => Math.abs(line.y1 - line.y2) < 0.1 && line.x2 - line.x1 > 60).length) bad.push('sans points demandés : des traits quand même');
      const numbers = word.items.filter(it => /^[0-9]+$/.test(it.str)).map(it => it.str);
      if (numbers.slice(0, 5).join() !== '1,2,2,2,3') bad.push('numéros de page=' + numbers.join());
      const plain = await pdf('<div class="toc-marker"></div>');
      if (plain.items.map(it => it.str).join(' ').indexOf(I18n.t('pdf.tocTitle')) === -1) bad.push('le sommaire de l\'éditeur a perdu son titre');
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'toc_word_look_word_export_has_no_title_and_the_toc_styles_of_the_file',
    description: 'Le Word exporté d\'un sommaire venu de Word n\'a pas de titre « Sommaire » avant le champ TOC, et ses styles « toc 1 » à « toc 3 » reprennent ceux du fichier : retrait 0, 220 et 440 twips, espaces avant et après, interligne, corps 11, 10 et 11 pt, gras au troisième, un cran à droite aux points de conduite ; un sommaire de l\'éditeur garde son titre et ses styles',
    run: async (h) => {
      await h.resetEditor();
      const bad = [];
      const exported = async marker => h.exportDocxParts(PDF_DOC.replace('<div class="toc-marker"></div>', marker), null, PageLayout.getMarginsTwip());
      const parts = await exported(WORD_TOC());
      const bodyText = Array.from(parts.doc.getElementsByTagName('w:t')).map(t => t.textContent).join('|');
      if (bodyText.indexOf(I18n.t('pdf.tocTitle')) !== -1) bad.push('un titre « ' + I18n.t('pdf.tocTitle') + ' » dans le Word : ' + bodyText.slice(0, 100));
      const styles = parts.part('word/styles.xml');
      const styleOf = id => Array.from(styles.getElementsByTagName('w:style')).find(el => el.getAttribute('w:styleId') === id);
      const attrOf = (el, tag, name) => { const found = el && el.getElementsByTagName(tag)[0]; return found ? found.getAttribute(name) : null; };
      const toc1 = styleOf('TOC1'); const toc2 = styleOf('TOC2'); const toc3 = styleOf('TOC3');
      if (!toc1 || !toc2 || !toc3) bad.push('styles toc 1 à 3 absents');
      else {
        if (attrOf(toc2, 'w:ind', 'w:left') !== '220' || attrOf(toc3, 'w:ind', 'w:left') !== '440') bad.push('retraits=' + [attrOf(toc2, 'w:ind', 'w:left'), attrOf(toc3, 'w:ind', 'w:left')]);
        if (attrOf(toc1, 'w:spacing', 'w:after') !== '100' || attrOf(toc3, 'w:spacing', 'w:before') !== '40') bad.push('espaces=' + [attrOf(toc1, 'w:spacing', 'w:after'), attrOf(toc3, 'w:spacing', 'w:before')]);
        if (attrOf(toc1, 'w:sz', 'w:val') !== '22' || attrOf(toc2, 'w:sz', 'w:val') !== '20') bad.push('corps=' + [attrOf(toc1, 'w:sz', 'w:val'), attrOf(toc2, 'w:sz', 'w:val')]);
        if (toc1.getElementsByTagName('w:b').length || !toc3.getElementsByTagName('w:b').length) bad.push('gras : niveau 1 ' + toc1.getElementsByTagName('w:b').length + ', niveau 3 ' + toc3.getElementsByTagName('w:b').length);
        if (attrOf(toc1, 'w:tab', 'w:leader') !== 'dot' || attrOf(toc1, 'w:tab', 'w:val') !== 'right') bad.push('cran à droite=' + [attrOf(toc1, 'w:tab', 'w:val'), attrOf(toc1, 'w:tab', 'w:leader')]);
        if (attrOf(toc1, 'w:rFonts', 'w:ascii') !== 'Arial') bad.push('police=' + attrOf(toc1, 'w:rFonts', 'w:ascii'));
      }
      const plain = await exported('<div class="toc-marker"></div>');
      const plainText = Array.from(plain.doc.getElementsByTagName('w:t')).map(t => t.textContent).join('|');
      if (plainText.indexOf(I18n.t('pdf.tocTitle')) === -1) bad.push('le sommaire de l\'éditeur a perdu son titre');
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  // Les coupures du PDF d'un document à sommaire. Le PDF suit les pages de la Lecture (readerCutsOf), qui mesure la racine du document : un sommaire que la racine n'avait pas encore résolu y tenait en UNE ligne
  // de 15 pt, la Lecture croyait donc la page 1 bien plus vide qu'elle ne l'est, et le PDF - qui, lui, écrit le vrai sommaire - gardait au bas de la page 1 un titre et la première ligne de son paragraphe, que Word, la
  // Lecture et l'éditeur passent en page 2 (un paragraphe de trois lignes ne se coupe pas : 2 lignes au moins de chaque côté). Le titre et les trois lignes de son paragraphe sont sur la même page, quel que soit le nombre de lignes
  // qui précèdent (on les fait varier d'une ligne : l'une de ces valeurs tombait pile sur la coupure).
  cases.push({
    id: 'toc_pdf_cut_after_a_word_look_toc_keeps_a_heading_with_the_whole_three_line_paragraph_under_it',
    description: 'PDF d\'un document à sommaire Word : sur tout nombre de lignes avant le titre, le titre et les trois lignes de son paragraphe sont sur la même page (aucun titre seul avec une ligne au bas de la page 1)',
    run: async (h) => {
      await h.resetEditor();
      const bad = [];
      const wasWordLayout = PageLayout.getWordLayout();
      PageLayout.setWordLayout({ header: 12.5, footer: 12.5 });
      await h.sleep(150);
      const body = 'Mots de ce paragraphe de trois lignes : ' + 'suite du texte '.repeat(13);
      const doc = fillers => WORD_TOC() + '<h1>Premier titre</h1>' + Array.from({ length: fillers }, (_, i) => '<p>Ligne courte ' + i + '.</p>').join('') + '<h1>Titre cible</h1><p>' + body + '</p><p>Fin du texte.</p>';
      const where = [];
      try {
        for (let fillers = 30; fillers <= 60; fillers++) {
          const result = await h.exportPdfContent(doc(fillers), null);
          const truth = await h.extractPdfGroundTruth(result.base64);
          const pages = truth.pages.map(page => page.textItems.map(it => it.str).join(' '));
          // Le sommaire (page 1) cite aussi ce titre : celui du texte est la DERNIÈRE page qui le porte.
          const headingPage = pages.map(text => text.indexOf('Titre cible') !== -1).lastIndexOf(true);
          const paragraphPages = pages.map((text, i) => (text.indexOf('Mots de ce paragraphe') !== -1 || text.indexOf('suite du texte') !== -1 ? i : -1)).filter(i => i >= 0);
          where.push(fillers + ':' + (headingPage + 1) + '/' + paragraphPages.map(i => i + 1).join('+'));
          if (paragraphPages.some(i => i !== headingPage)) bad.push(fillers + ' lignes avant : titre page ' + (headingPage + 1) + ', paragraphe pages ' + paragraphPages.map(i => i + 1).join('+'));
        }
      } finally { PageLayout.setWordLayout(wasWordLayout); }
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok ' + where.join(' ') };
    },
  });

  // Le champ TOC écrit comme Word : son ouverture dans le paragraphe de la première entrée, sa fermeture dans celui de la dernière. docx.js les écrivait dans deux paragraphes à part : une ligne vide avant
  // et après les entrées, que tout lecteur qui ne met pas le sommaire à jour (LibreOffice, un aperçu) montrait.
  cases.push({
    id: 'toc_word_export_writes_the_field_inside_the_first_and_last_entry_not_in_paragraphs_of_their_own',
    description: 'Le Word exporté d\'un sommaire : le champ TOC s\'ouvre dans le paragraphe de la première entrée et se ferme dans celui de la dernière (aucun paragraphe vide avant ou après les entrées), pour le sommaire de l\'éditeur comme pour celui de Word',
    run: async (h) => {
      await h.resetEditor();
      const bad = [];
      const check = async (label, marker) => {
        const parts = await h.exportDocxParts(PDF_DOC.replace('<div class="toc-marker"></div>', marker), null, PageLayout.getMarginsTwip());
        const paragraphs = Array.from(parts.doc.getElementsByTagName('w:p'));
        const withField = type => paragraphs.filter(p => Array.from(p.getElementsByTagName('w:fldChar')).some(f => f.getAttribute('w:fldCharType') === type));
        const textOf = p => Array.from(p.getElementsByTagName('w:t')).map(t => t.textContent).join('');
        const opens = withField('begin').filter(p => /\bTOC\b/.test(Array.from(p.getElementsByTagName('w:instrText')).map(t => t.textContent).join('')));
        const closes = withField('end');
        if (opens.length !== 1) bad.push(label + ' : ' + opens.length + ' ouvertures du champ TOC');
        else if (!textOf(opens[0]) || !/^TOC\d$/.test((opens[0].getElementsByTagName('w:pStyle')[0] || { getAttribute: () => '' }).getAttribute('w:val'))) bad.push(label + ' : le champ s\'ouvre dans un paragraphe sans entrée : « ' + textOf(opens[0]) + ' »');
        const last = closes[closes.length - 1];
        if (!last || !textOf(last)) bad.push(label + ' : le champ se ferme dans un paragraphe vide');
        const tocParagraphs = paragraphs.filter(p => /^TOC\d$/.test((p.getElementsByTagName('w:pStyle')[0] || { getAttribute: () => '' }).getAttribute('w:val')));
        if (tocParagraphs.length < 3) bad.push(label + ' : ' + tocParagraphs.length + ' entrées seulement');
        const emptyNext = tocParagraphs.length && tocParagraphs[tocParagraphs.length - 1].nextElementSibling;
        if (emptyNext && emptyNext.localName === 'p' && !textOf(emptyNext) && !emptyNext.getElementsByTagName('w:br').length) bad.push(label + ' : un paragraphe vide après la dernière entrée');
      };
      await check('sommaire de l\'éditeur', '<div class="toc-marker"></div>');
      await check('sommaire de Word', WORD_TOC());
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  // La trame de fond d'un titre (`data-shade`, le titre blanc sur bandeau bleu de Word) dans les sorties : le PDF peint un bandeau derrière le texte du titre (pas derrière l'espace avant et après), le sommaire
  // lit toujours le titre, le Word porte la trame du paragraphe. Ignorée, le titre blanc disparaissait sur le blanc de la page.
  cases.push({
    id: 'toc_heading_shading_pdf_paints_a_band_behind_the_title_and_word_export_writes_the_paragraph_shading',
    description: 'Un titre à trame (`data-shade="00b0f0"`) : dans le PDF, un bandeau bleu à la largeur du texte derrière la ligne du titre (le texte du titre est dedans, l\'espace avant le titre est en dehors), le sommaire liste le titre et lui donne sa page ; dans le Word, le paragraphe du titre a la trame 00B0F0 et son niveau de plan',
    run: async (h) => {
      await h.resetEditor();
      const bad = [];
      const html = '<div class="toc-marker"></div><p>Avant le titre.</p><h1 data-shade="00b0f0" data-space-before="18" data-space-after="6" style="padding-top: 18pt; padding-bottom: 6pt; background-color: #00b0f0; color: #ffffff"><span style="color: #ffffff">Titre sur bandeau</span></h1><p>Après le titre.</p>';
      const result = await h.exportPdfContent(html, null);
      const truth = await h.extractPdfGroundTruth(result.base64);
      const boxes = await h.extractPdfBoxes(result.base64);
      const fills = (boxes.pages[0] ? boxes.pages[0].shapes : []).filter(shape => /fill/.test(shape.kind) && shape.fill === '#00b0f0');
      const items = truth.pages[0].textItems.filter(it => it.str.trim());
      const titleItems = items.filter(it => it.str === 'Titre' || it.str === 'sur' || it.str === 'bandeau');
      const entry = items.filter(it => it.str === 'Titre');
      if (fills.length !== 1) bad.push('bandeaux bleus : ' + fills.length + ' (un attendu) ' + JSON.stringify(fills));
      else {
        const band = fills[0];
        const text = titleItems[titleItems.length - 1] || null;
        const lastTitle = items.filter(it => it.str === 'Titre').pop();
        if (!lastTitle) bad.push('texte du titre introuvable : ' + items.map(it => it.str).join(' ').slice(0, 100));
        else if (!(lastTitle.y >= band.y1 - 2 && lastTitle.y <= band.y2 + 2)) bad.push('le texte (y=' + lastTitle.y.toFixed(1) + ') n\'est pas dans le bandeau (' + band.y1 + ' à ' + band.y2 + ')');
        if (band.y2 - band.y1 > 40) bad.push('bandeau trop haut (' + (band.y2 - band.y1).toFixed(1) + ' pt) : il couvre aussi l\'espace avant ou après le titre');
        if (band.x2 - band.x1 < 400) bad.push('bandeau trop étroit : ' + (band.x2 - band.x1).toFixed(1) + ' pt');
      }
      const numbers = items.filter(it => /^[0-9]+$/.test(it.str)).map(it => it.str);
      if (entry.length < 2) bad.push('le sommaire n\'a pas listé le titre (« Titre » ' + entry.length + ' fois)');
      if (numbers.length < 1) bad.push('pas de numéro de page au sommaire');
      const parts = await h.exportDocxParts(html, null, PageLayout.getMarginsTwip());
      // Le sommaire cite aussi ce titre : celui du texte est le dernier paragraphe qui le porte.
      const heading = Array.from(parts.doc.getElementsByTagName('w:p')).filter(p => /Titre sur bandeau/.test(Array.from(p.getElementsByTagName('w:t')).map(t => t.textContent).join(''))).pop();
      const shd = heading && heading.getElementsByTagName('w:shd')[0];
      if (!shd || (shd.getAttribute('w:fill') || '').toLowerCase() !== '00b0f0') bad.push('trame du paragraphe du Word : ' + (shd ? shd.getAttribute('w:fill') : 'aucune'));
      const outline = heading && heading.getElementsByTagName('w:outlineLvl')[0];
      if (!outline || outline.getAttribute('w:val') !== '0') bad.push('niveau de plan du titre du Word : ' + (outline ? outline.getAttribute('w:val') : 'aucun'));
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.pageBreakToc = cases;
})();
