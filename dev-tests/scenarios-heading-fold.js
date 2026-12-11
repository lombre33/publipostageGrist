// Suite "headingFold" - titres repliables (demande d'Antoine du 11/12 : « que les titres soient repliables, le texte est replié jusqu'au titre de niveau équivalent suivant » ; son choix : le repli est retenu
// pour lui, document par document, js/heading-fold.js). Ce que la page peut voir sans souris :
//  1) la PLAGE d'un titre replié : jusqu'au prochain titre de niveau égal ou supérieur (un titre 3 replié ne cache pas le titre 3 suivant, un titre 2 replié cache ses titres 3), la dernière section va jusqu'à
//     la fin, un titre sans rien dessous n'est pas repliable ;
//  2) rien n'est ÉCRIT : le texte du document, Annuler et l'évènement « update » (donc « à enregistrer ») ne voient pas un repli ;
//  3) on ne modifie jamais ce qu'on ne voit pas : une sélection qui touche le passage replié le déplie dans la même transaction (clic de plan, Ctrl+A, Entrée en fin de titre) ; replier ramène le curseur au titre ;
//  4) le repli suit la frappe (positions mappées) et s'efface avec le titre ;
//  5) les EXPORTS, la LECTURE et le Word montrent le document entier ;
//  6) la MÉMOIRE par document : des signatures, jamais le texte d'un titre ; un autre document, un titre changé ou un document sans numéro ne reprennent rien ;
//  7) la palette (Alt+/) : trois lignes, grisées avec leur raison là où le repli ne vaut pas ; l'écriture d'un en-tête garde les titres repliés du corps ;
//  8) le plan du document : triangle, titres cachés grisés, flèches gauche et droite, « Tout replier » et « Tout déplier ».
// La vraie souris à 700x400 (survol, clic sur le triangle, pastille, pages qui se resserrent, clair, sombre, anglais) est dans dev-tests/verify-heading-fold-mouse.mjs.
(function () {
  const cases = [];
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const ed = () => EditorCore.getEditor();
  const surface = () => document.querySelector('#editor-container .tiptap');

  // A (h1) > A1 (h2) > A1a, A1b (h3) ; A2 (h2) ; B (h1) > B1 (h2, sans rien dessous) ; C (h1, sans rien dessous).
  const DOC = [
    '<h1>Titre A</h1><p>a1</p><p>a2</p>',
    '<h2>Sous A1</h2><p>s1</p>',
    '<h3>Détail A1a</h3><p>d1</p>',
    '<h3>Détail A1b</h3><p>d2</p>',
    '<h2>Sous A2</h2><p>s2</p>',
    '<h1>Titre B</h1><p>b1</p>',
    '<h2>Sous B1</h2>',
    '<h1>Titre C</h1>',
  ].join('');

  async function setDoc(h, html) {
    await h.resetEditor();
    HeadingFold.forDocument(null);
    Editor.setHTML(html);
    await sleep(200);
  }
  // Le début du titre qui a ce texte (la position que prennent toggleAt et statuses).
  function headPos(text) {
    let found = null;
    ed().state.doc.forEach((node, offset) => { if (found === null && node.type.name === 'heading' && node.textContent === text) found = offset; });
    return found;
  }
  function textPos(text) {
    let found = null;
    ed().state.doc.descendants((node, pos) => { if (found === null && node.isText && node.text.indexOf(text) !== -1) found = pos; });
    return found;
  }
  // Les blocs de premier niveau qu'on voit (texte), dans l'ordre.
  const visible = () => Array.from(surface().children).filter(node => !node.classList.contains('pp-fold-hidden') && node.getClientRects().length && node.textContent).map(node => node.textContent.replace(/\s+/g, ' ').trim()).join('|');
  const hiddenCount = () => surface().querySelectorAll(':scope > .pp-fold-hidden').length;
  const foldedNames = () => {
    const names = [];
    HeadingFold.statuses().forEach((status, pos) => { if (status.folded) names.push(ed().state.doc.nodeAt(pos).textContent); });
    return names.join('|');
  };
  const fold = (text, want) => HeadingFold.toggleAt(headPos(text), want);

  // === 1) La plage ===================================================================================================================================================
  cases.push({
    id: 'headingfold_a_folded_heading_hides_everything_down_to_the_next_heading_of_the_same_or_higher_level',
    description: 'Un titre 2 replié cache ses paragraphes ET ses titres 3 jusqu\'au titre 2 suivant ; un titre 3 replié ne cache pas le titre 3 suivant ; un titre 1 va jusqu\'au titre 1 suivant, le dernier jusqu\'à la fin du texte ; un titre sans rien dessous n\'est pas repliable (pas de triangle)',
    run: async (h) => {
      await setDoc(h, DOC);
      const out = {};
      out.available = HeadingFold.available();
      out.start = visible();
      out.foldable = Array.from(HeadingFold.statuses().entries()).map(([pos, status]) => ed().state.doc.nodeAt(pos).textContent + (status.foldable ? '+' : '-')).join('|');
      out.handles = surface().querySelectorAll('.pp-fold-handle').length;
      fold('Sous A1');
      await sleep(100);
      out.h2 = visible();
      fold('Sous A1', false);
      fold('Détail A1a');
      await sleep(100);
      out.h3 = visible();
      fold('Détail A1a', false);
      fold('Titre A');
      await sleep(100);
      out.h1 = visible();
      out.pill = surface().querySelector('.pp-fold-pill') ? surface().querySelector('.pp-fold-pill').dataset.text : '';
      out.refuse = [HeadingFold.toggleAt(headPos('Titre C')), HeadingFold.toggleAt(headPos('Sous B1'))];
      fold('Titre A', false);
      fold('Titre B');
      await sleep(100);
      out.last = visible();
      out.count = HeadingFold.count();
      const pass = out.available
        && out.foldable === 'Titre A+|Sous A1+|Détail A1a+|Détail A1b+|Sous A2+|Titre B+|Sous B1-|Titre C-' && out.handles === 6
        && out.h2 === 'Titre A|a1|a2|Sous A1|Sous A2|s2|Titre B|b1|Sous B1|Titre C'
        && out.h3 === 'Titre A|a1|a2|Sous A1|s1|Détail A1a|Détail A1b|d2|Sous A2|s2|Titre B|b1|Sous B1|Titre C'
        && out.h1 === 'Titre A|Titre B|b1|Sous B1|Titre C' && out.pill === '⋯ 10 blocs'
        && out.refuse[0] === false && out.refuse[1] === false
        && out.last === 'Titre A|a1|a2|Sous A1|s1|Détail A1a|d1|Détail A1b|d2|Sous A2|s2|Titre B|Titre C' && out.count === 1;
      return { pass, notes: JSON.stringify(out) };
    },
  });

  // === 2) Rien n'est écrit ===========================================================================================================================================
  cases.push({
    id: 'headingfold_nothing_is_written_no_undo_step_no_update_event_the_html_is_the_same',
    description: 'Replier ou déplier ne change ni le HTML du document (aucune classe, aucun attribut), ni l\'historique d\'Annuler, ni l\'évènement « update » qui marque « à enregistrer » ; Annuler après une frappe laisse le repli en place',
    run: async (h) => {
      await setDoc(h, DOC);
      const before = Editor.getHTML();
      let updates = 0;
      const count = () => { updates++; };
      ed().on('update', count);
      fold('Sous A1');
      fold('Titre B');
      HeadingFold.foldAll();
      await sleep(100);
      HeadingFold.unfoldAll();
      fold('Titre A');
      await sleep(100);
      const out = { updates, sameHtml: Editor.getHTML() === before, noMark: Editor.getHTML().indexOf('pp-fold') === -1, canUndo: ed().can().undo() };
      // Une frappe se défait sans toucher au repli.
      ed().view.focus();
      ed().commands.setTextSelection(textPos('Sous B1') + 2);
      document.execCommand('insertText', false, 'xyz');
      await sleep(150);
      out.typed = Editor.getHTML().indexOf('xyz') !== -1;
      ed().commands.undo();
      await sleep(150);
      out.undone = Editor.getHTML() === before;
      out.stillFolded = foldedNames();
      ed().off('update', count);
      // `updates` est lu avant la frappe : les gestes de repli (six, dont « tout replier » et « tout déplier ») n'ont déclenché aucun « update ».
      const pass = out.updates === 0 && out.sameHtml && out.noMark && out.canUndo === false && out.typed && out.undone && out.stillFolded === 'Titre A';
      return { pass, notes: JSON.stringify(out) };
    },
  });

  // === 3) La sélection déplie ========================================================================================================================================
  cases.push({
    id: 'headingfold_a_selection_touching_folded_text_unfolds_it_in_the_same_transaction_and_folding_moves_the_cursor_to_the_heading',
    description: 'Le curseur placé dans un passage replié (un clic de plan, une recherche, Annuler), Ctrl+A et Entrée en fin de titre replié le déplient ; replier avec le curseur dans le passage le ramène en fin du titre',
    run: async (h) => {
      await setDoc(h, DOC);
      const out = {};
      fold('Sous A1');
      await sleep(100);
      ed().commands.setTextSelection(textPos('d1') + 1);
      await sleep(100);
      out.cursorInside = { folded: foldedNames(), hidden: hiddenCount() };
      // Replier avec le curseur dans le passage : il va en fin du titre.
      ed().commands.setTextSelection(textPos('s1') + 1);
      await sleep(100);
      fold('Sous A1');
      await sleep(100);
      const head = ed().state.selection.head;
      out.moved = { inHeading: ed().state.doc.resolve(head).parent.type.name === 'heading' && ed().state.doc.resolve(head).parent.textContent === 'Sous A1', folded: foldedNames() };
      // Entrée en fin de titre replié : la nouvelle ligne est dans le passage, il se déplie.
      ed().view.focus();
      ed().commands.setTextSelection(headPos('Sous A1') + 1 + 'Sous A1'.length);
      ed().commands.splitBlock();
      await sleep(150);
      out.enter = { folded: foldedNames(), hidden: hiddenCount() };
      ed().commands.undo();
      await sleep(100);
      fold('Titre B');
      fold('Sous A2');
      await sleep(100);
      out.twoFolded = foldedNames();
      ed().commands.selectAll();
      await sleep(150);
      out.selectAll = { folded: foldedNames(), hidden: hiddenCount() };
      const pass = out.cursorInside.folded === '' && out.cursorInside.hidden === 0
        && out.moved.inHeading && out.moved.folded === 'Sous A1'
        && out.enter.folded === '' && out.enter.hidden === 0
        && out.twoFolded === 'Sous A2|Titre B' && out.selectAll.folded === '' && out.selectAll.hidden === 0;
      return { pass, notes: JSON.stringify(out) };
    },
  });

  // === 4) La frappe ==================================================================================================================================================
  cases.push({
    id: 'headingfold_follows_the_text_around_it_and_drops_a_heading_that_is_deleted',
    description: 'Du texte tapé avant un titre replié, ou dans son titre, le laisse replié ; supprimer le titre (ou tout ce qu\'il cachait) retire son repli ; deux titres repliés restent distincts',
    run: async (h) => {
      await setDoc(h, DOC);
      const out = {};
      fold('Sous A2');
      fold('Titre B');
      await sleep(100);
      ed().view.focus();
      ed().commands.setTextSelection(textPos('a1') + 1);
      document.execCommand('insertText', false, 'Avant ');
      await sleep(150);
      out.before = { folded: foldedNames(), hidden: hiddenCount(), visible: visible() };
      ed().commands.setTextSelection(headPos('Titre B') + 1 + 'Titre B'.length);
      document.execCommand('insertText', false, ' bis');
      await sleep(150);
      out.inHeading = foldedNames();
      // Supprime le titre « Sous A2 » entier : son repli s'en va, celui de B reste.
      const from = headPos('Sous A2');
      const node = ed().state.doc.nodeAt(from);
      ed().view.dispatch(ed().state.tr.delete(from, from + node.nodeSize));
      await sleep(150);
      out.deleted = { folded: foldedNames(), count: HeadingFold.count() };
      const pass = out.before.folded === 'Sous A2|Titre B' && out.before.hidden === 3 && out.inHeading === 'Sous A2|Titre B bis' && out.deleted.folded === 'Titre B bis' && out.deleted.count === 1;
      return { pass, notes: JSON.stringify(out) };
    },
  });

  // === 5) Les exports, la Lecture, le Word ===========================================================================================================================
  cases.push({
    id: 'headingfold_exports_reading_and_word_always_show_the_whole_document',
    description: 'Avec des titres repliés, le texte du document (getHTML), le fichier HTML exporté, la Lecture et le Word contiennent TOUT le texte, y compris celui qu\'on ne voit pas dans l\'éditeur',
    run: async (h) => {
      await setDoc(h, DOC);
      fold('Titre A');
      fold('Titre B');
      await sleep(150);
      const out = { editorSees: visible() };
      const html = Editor.getHTML();
      const words = ['a1', 'a2', 'd1', 'd2', 's2', 'b1'];
      out.model = words.every(word => html.indexOf('>' + word + '<') !== -1);
      const exported = await h.exportHtml(html, null, {}, null, '');
      out.html = words.every(word => exported.text.indexOf('>' + word + '<') !== -1) && exported.text.indexOf('pp-fold') === -1;
      const docx = await h.exportDocxParts(html);
      const texts = h.docxParagraphs(docx.doc).map(paragraph => paragraph.text || '').join('|');
      out.word = words.every(word => texts.indexOf(word) !== -1);
      const readerBox = document.getElementById('reader-container');
      const editorBox = document.getElementById('editor-container');
      const shown = { reader: readerBox.style.display, editor: editorBox.style.display };
      const reader = await h.renderReaderMode(html);
      const seen = Array.from(reader.children).filter(node => node.getClientRects().length).map(node => node.textContent).join('|');
      out.reading = words.every(word => seen.indexOf(word) !== -1);
      readerBox.style.display = shown.reader;
      editorBox.style.display = shown.editor;
      const pass = out.editorSees === 'Titre A|Titre B|Titre C' && out.model && out.html && out.word && out.reading;
      return { pass, notes: JSON.stringify(out) };
    },
  });

  // === 6) La mémoire, document par document ==========================================================================================================================
  cases.push({
    id: 'headingfold_is_remembered_per_document_as_signatures_never_the_text_of_a_heading',
    description: 'Le repli est rangé sous « pp_heading_fold » (document de Grist + numéro de ligne -> signatures), jamais avec le texte d\'un titre, et revient quand le même document se rouvre ; un autre document, un titre dont le texte a changé et un document sans numéro n\'en reprennent rien ; deux titres de même texte restent distincts',
    run: async (h) => {
      await AutosaveCut.documentKey();
      await setDoc(h, DOC + '<h2>Sous A2</h2><p>copie</p>');
      const id = 4242;
      const was = Templates.getCurrentId();
      Templates.setCurrentId(id);
      PersonStore.remove('pp_heading_fold');
      const out = {};
      try {
        // Le second « Sous A2 » (le rang 1 parmi les titres identiques) se replie ; le premier non.
        let second = null;
        ed().state.doc.forEach((node, offset) => { if (node.type.name === 'heading' && node.textContent === 'Sous A2') second = offset; });
        HeadingFold.toggleAt(second);
        fold('Titre B');
        await sleep(1500);
        const stored = PersonStore.get('pp_heading_fold') || '';
        out.stored = stored.length > 0 && stored.indexOf('Sous') === -1 && stored.indexOf('Titre') === -1 && stored.indexOf('copie') === -1;
        out.keyShape = Object.keys(JSON.parse(stored || '{}')).every(key => /\|4242$/.test(key));
        // Le même document se rouvre : les mêmes titres reviennent.
        HeadingFold.forDocument(id);
        Editor.setHTML(DOC + '<h2>Sous A2</h2><p>copie</p>');
        await sleep(400);
        out.reopened = foldedNames();
        out.reopenedSecond = (() => { const names = []; HeadingFold.statuses().forEach((status, pos) => { if (status.folded) names.push(pos === second ? 'second' : ed().state.doc.nodeAt(pos).textContent); }); return names.join('|'); })();
        // Un autre document ne reprend rien.
        HeadingFold.forDocument(4343);
        Editor.setHTML(DOC + '<h2>Sous A2</h2><p>copie</p>');
        await sleep(400);
        out.other = foldedNames();
        // Même document, un titre dont le texte a changé : on ne le retrouve pas, l'autre revient.
        HeadingFold.forDocument(id);
        Editor.setHTML(DOC.replace('Titre B', 'Titre Z') + '<h2>Sous A2</h2><p>copie</p>');
        await sleep(400);
        out.renamed = foldedNames();
        // Un document sans numéro (neuf) ne retient rien.
        Templates.setCurrentId(null);
        PersonStore.remove('pp_heading_fold');
        HeadingFold.forDocument(null);
        Editor.setHTML(DOC);
        await sleep(200);
        fold('Titre A');
        await sleep(1500);
        out.noId = PersonStore.get('pp_heading_fold');
      } finally {
        Templates.setCurrentId(was);
        PersonStore.remove('pp_heading_fold');
      }
      const pass = out.stored && out.keyShape && out.reopened === 'Titre B|Sous A2' && out.reopenedSecond === 'Titre B|second'
        && out.other === '' && out.renamed === 'Sous A2' && out.noId === null;
      return { pass: !!pass, notes: JSON.stringify(out) };
    },
  });

  // === 7) La palette, les en-têtes ===================================================================================================================================
  cases.push({
    id: 'headingfold_palette_rows_work_in_the_text_and_are_greyed_with_their_reason_elsewhere',
    description: 'Les trois lignes de la palette (replier ou déplier le titre où est le curseur, tout replier, tout déplier) agissent dans le texte en Édition ; dans une grille, la Lecture épurée ou l\'écriture d\'un en-tête, elles sont grisées avec leur raison, et la pastille « N repliés » se cache',
    run: async (h) => {
      await setDoc(h, DOC);
      const out = {};
      out.state = Shortcuts.state('foldHeading');
      ed().commands.setTextSelection(textPos('s1') + 1);
      out.runCursor = Shortcuts.run('foldHeading');
      await sleep(100);
      out.afterCursor = foldedNames();
      Shortcuts.run('unfoldAll');
      await sleep(100);
      Shortcuts.run('foldAll');
      await sleep(100);
      out.foldAll = { count: HeadingFold.count(), visible: visible(), chip: document.getElementById('pp-fold-chip').hidden === false };
      Shortcuts.run('unfoldAll');
      await sleep(100);
      out.unfoldAll = { count: HeadingFold.count(), hidden: hiddenCount() };
      Shortcuts.run('foldAll');
      await sleep(100);
      document.body.classList.add('pp-grid-mode');
      HeadingFold.sync();
      await sleep(100);
      out.grid = { state: Shortcuts.state('foldAll'), ran: Shortcuts.run('unfoldAll'), chipHidden: document.getElementById('pp-fold-chip').hidden, handles: getComputedStyle(surface().querySelector('.pp-fold-handle')).display };
      document.body.classList.remove('pp-grid-mode');
      HeadingFold.sync();
      HeadingFold.unfoldAll();
      await sleep(100);
      const pass = out.state.available === true && out.runCursor === true && out.afterCursor === 'Sous A1'
        && out.foldAll.count === 2 && out.foldAll.visible === 'Titre A|Titre B|Titre C' && out.foldAll.chip === true
        && out.unfoldAll.count === 0 && out.unfoldAll.hidden === 0
        && out.grid.state.available === false && out.grid.state.reason === I18n.t('fold.unavailable') && out.grid.ran === false && out.grid.chipHidden === true && out.grid.handles === 'none';
      return { pass, notes: JSON.stringify(out) };
    },
  });

  cases.push({
    id: 'headingfold_folded_headings_come_back_after_writing_in_a_header_or_footer',
    description: 'Écrire dans un en-tête ou un pied échange le texte de l\'éditeur : les titres repliés du corps sont mis de côté, pas de repli pendant l\'écriture de la zone, et ils reviennent quand on termine',
    run: async (h) => {
      await setDoc(h, DOC);
      fold('Sous A1');
      fold('Titre B');
      await sleep(100);
      const out = { before: foldedNames() };
      HeaderFooterPreview.enterHeaderFooterMode('header', 'default');
      await sleep(200);
      out.inHeader = { available: HeadingFold.available(), count: HeadingFold.count() };
      HeaderFooterPreview.exitHeaderFooterModeIfActive();
      await sleep(300);
      out.after = foldedNames();
      out.hidden = hiddenCount();
      HeadingFold.unfoldAll();
      await sleep(50);
      const pass = out.before === 'Sous A1|Titre B' && out.inHeader.available === false && out.inHeader.count === 0 && out.after === 'Sous A1|Titre B' && out.hidden === 7;
      return { pass, notes: JSON.stringify(out) };
    },
  });

  // === 8) Le plan du document ========================================================================================================================================
  cases.push({
    id: 'headingfold_outline_shows_the_state_greys_hidden_headings_and_folds_from_its_triangle_and_arrow_keys',
    description: 'Le plan du document : un triangle devant chaque titre repliable (aria-expanded), les titres cachés grisés, un clic sur le triangle ou la flèche gauche replie, la flèche droite déplie, « Tout replier » et « Tout déplier » agissent ; un clic sur un titre caché le montre',
    run: async (h) => {
      await setDoc(h, DOC);
      DocumentOutline.sync();
      DocumentOutline.open({ focus: false });
      await sleep(400);
      const out = {};
      const list = () => document.querySelector('#pp-outline-pane .pp-outline-list');
      const buttons = () => Array.from(list().querySelectorAll('.pp-outline-item'));
      const folds = () => Array.from(list().querySelectorAll('.pp-outline-fold')).map(button => (button.getAttribute('aria-expanded') === 'true' ? 't' : 'f')).join('');
      out.start = { items: buttons().length, folds: folds(), tools: !document.querySelector('.pp-outline-tools').hidden };
      // Le triangle de « Sous A1 » (3e titre).
      list().querySelectorAll('.pp-outline-fold')[1].click();
      await sleep(300);
      out.clicked = { folds: folds(), away: buttons().filter(button => button.classList.contains('is-folded-away')).map(button => button.textContent).join('|'), name: foldedNames() };
      // Flèche gauche sur « Titre B » : replié ; flèche droite : déplié.
      const titleB = buttons().find(button => button.textContent === 'Titre B');
      titleB.focus();
      titleB.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
      await sleep(300);
      out.left = foldedNames();
      const again = buttons().find(button => button.textContent === 'Titre B');
      again.focus();
      again.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      await sleep(300);
      out.right = foldedNames();
      const tools = Array.from(document.querySelectorAll('.pp-outline-tool'));
      out.toolStates = tools.map(button => button.textContent + (button.disabled ? '(off)' : '')).join('|');
      tools[0].click();
      await sleep(300);
      out.foldAll = { names: foldedNames(), disabled: tools[0].disabled };
      tools[1].click();
      await sleep(300);
      out.unfoldAll = { names: foldedNames(), disabled: tools[1].disabled };
      // Un titre caché : un clic sur lui déplie ce qui le cache (la sélection le fait).
      fold('Titre A');
      await sleep(300);
      const hidden = buttons().find(button => button.textContent === 'Détail A1b');
      out.hiddenGrey = hidden.classList.contains('is-folded-away');
      hidden.click();
      await sleep(400);
      out.reached = { folded: foldedNames(), line: ed().state.doc.resolve(ed().state.selection.head).parent.textContent };
      DocumentOutline.close({ focus: false });
      HeadingFold.unfoldAll();
      const pass = out.start.items === 8 && out.start.folds === 'tttttt' && out.start.tools === true
        && out.clicked.folds === 'tftttt' && out.clicked.away === 'Détail A1a|Détail A1b' && out.clicked.name === 'Sous A1'
        && out.left === 'Sous A1|Titre B' && out.right === 'Sous A1'
        && out.toolStates === 'Tout replier|Tout déplier' && out.foldAll.names === 'Titre A|Sous A1|Détail A1a|Détail A1b|Sous A2|Titre B' && out.foldAll.disabled === true
        && out.unfoldAll.names === '' && out.hiddenGrey === true && out.reached.folded === '' && out.reached.line === 'Détail A1b';
      return { pass, notes: JSON.stringify(out) };
    },
  });

  // === 9) Les deux langues ===========================================================================================================================================
  cases.push({
    id: 'headingfold_texts_are_in_french_and_english_with_plurals',
    description: 'La pastille du titre, la pastille « N repliés », les noms accessibles du triangle et les lignes de la palette sont écrits en français',
    run: async (h) => {
      await setDoc(h, DOC);
      fold('Titre A');
      await sleep(100);
      const handle = surface().querySelector('.pp-fold-handle.is-folded');
      const out = {
        pill1: I18n.t('fold.pill', { n: 1 }), pill2: I18n.t('fold.pill', { n: 2 }), chip1: I18n.t('fold.chip', { n: 1 }), chip3: I18n.t('fold.chip', { n: 3 }),
        handle: handle.getAttribute('aria-label'), expanded: handle.getAttribute('aria-expanded'), pillLabel: surface().querySelector('.pp-fold-pill').getAttribute('aria-label'),
        rows: ['foldHeading', 'foldAll', 'unfoldAll'].map(id => I18n.t('shortcuts.action.' + id) + '/' + (I18n.t('palette.kw.' + id) ? 'kw' : '')).join(' ; '),
      };
      HeadingFold.unfoldAll();
      const pass = out.pill1 === '⋯ 1 bloc' && out.pill2 === '⋯ 2 blocs' && out.chip1 === '1 replié' && out.chip3 === '3 repliés'
        && out.handle === 'Déplier le texte sous ce titre' && out.expanded === 'false' && /^Déplier le texte sous ce titre \(\d+ blocs masqués\)$/.test(out.pillLabel)
        && out.rows === 'Replier ou déplier le titre/kw ; Replier tous les titres/kw ; Déplier tous les titres/kw';
      return { pass, notes: JSON.stringify(out) };
    },
  });

  cases.push({
    id: 'headingfold_texts_in_english',
    lang: 'en',
    description: 'The same texts in English: the heading pill, the “N folded” chip, the triangle\'s accessible names and the palette rows',
    run: async (h) => {
      await setDoc(h, DOC);
      fold('Titre A');
      await sleep(100);
      const handle = surface().querySelector('.pp-fold-handle.is-folded');
      const out = {
        pill1: I18n.t('fold.pill', { n: 1 }), pill2: I18n.t('fold.pill', { n: 2 }), chip1: I18n.t('fold.chip', { n: 1 }), chip3: I18n.t('fold.chip', { n: 3 }), chipTitle: I18n.t('fold.chip.title', { n: 2 }),
        handle: handle.getAttribute('aria-label'), pillLabel: surface().querySelector('.pp-fold-pill').getAttribute('aria-label'),
        rows: ['foldHeading', 'foldAll', 'unfoldAll'].map(id => I18n.t('shortcuts.action.' + id)).join(' ; '), unavailable: I18n.t('fold.unavailable'),
      };
      HeadingFold.unfoldAll();
      const pass = out.pill1 === '⋯ 1 block' && out.pill2 === '⋯ 2 blocks' && out.chip1 === '1 folded' && out.chip3 === '3 folded' && out.chipTitle === '2 folded headings · Unfold all'
        && out.handle === 'Unfold the text under this heading' && /^Unfold the text under this heading \(\d+ blocks hidden\)$/.test(out.pillLabel)
        && out.rows === 'Fold or unfold the heading ; Fold all headings ; Unfold all headings' && out.unavailable === 'Folding a heading only works in the text, in Edit mode.';
      return { pass, notes: JSON.stringify(out) };
    },
  });

  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.headingFold = cases;
})();
