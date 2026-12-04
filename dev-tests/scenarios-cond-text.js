// Suite "condText" - bloc de texte conditionnel (demande d'Antoine du 2026-10-01 : « un bloc de texte conditionnel » dans le menu des variables, onglet Chips, délimité
// sobrement dans la direction artistique des bulles, avec la barre flottante des variables pour atteindre le même menu de condition, des variables - conditionnelles
// comprises - dans son texte, et des blocs emboîtés). Nœud conditionalText (js/editor-nodes.js), entrée du panneau et pose du bloc (js/variables.js, js/conditional-text.js),
// barre flottante (js/floating-toolbars.js), fenêtre de condition partagée avec les bulles (js/variable-condition.js), résolution à la Lecture et aux exports
// (js/reader-mode.js -> ConditionalText.resolve). Jeu de données de la suite varCondition, sous d'autres noms de tables.
(function () {
  const cases = [];

  const COND_URGENT = { mode: 'all', rules: [{ column: 'Statut', operator: '=', value: 'Urgent' }] };
  const COND_NORMAL = { mode: 'all', rules: [{ column: 'Statut', operator: '=', value: 'Normal' }] };
  const RECORD_1 = { id: 1, Titre: 'Dossier A', Statut: 'Urgent', Responsable: 'Dupont Jean', Montant: 1200 };
  const RECORD_2 = { id: 2, Titre: 'Dossier B', Statut: 'Normal', Responsable: 'Martin Anne', Montant: 50 };
  const NO_HF = { enabled: false, differentFirstPage: false, header: { default: '', first: '' }, footer: { default: '', first: '' } };
  const TABLE = 'CtDossiers';

  function attr(name, value) { return ` ${name}="${JSON.stringify(value).replace(/"/g, '&quot;')}"`; }
  // `otherwise` : le sinon du bloc (data-otherwise), écrit tel qu'il est tapé - guillemets, « & » et « < » protégés, retours à la ligne gardés ; absent quand il n'est pas donné.
  function block(inner, condition, otherwise) {
    const text = otherwise == null ? '' : ` data-otherwise="${String(otherwise).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}"`;
    return `<div class="conditional-text"${condition ? attr('data-condition', condition) : ''}${text}>${inner}</div>`;
  }
  function badgeHtml(column, condition) {
    return `<span class="var-badge" data-table="${TABLE}" data-column="${column}" data-key="${TABLE}.${column}"${condition ? attr('data-condition', condition) : ''}></span>`;
  }

  async function seed(h) {
    await h.resetEditor();
    const stub = window.__gristStub;
    stub.setVariables('CtAnnuaire', { NomPrenom: 'Text', Telephone: 'Text' });
    stub.setVariables(TABLE, { Titre: 'Text', Statut: 'Text', Responsable: 'Ref:CtAnnuaire', Montant: 'Numeric' });
    stub.setVariables('CtLignes', { Dossier: 'Ref:' + TABLE, Designation: 'Text', Qte: 'Numeric' });
    stub.setRows('CtAnnuaire', [{ id: 7, NomPrenom: 'Dupont Jean', Telephone: '06 11 22 33 44' }, { id: 8, NomPrenom: 'Martin Anne', Telephone: '06 55 66 77 88' }]);
    stub.setRows(TABLE, [
      { id: 1, Titre: 'Dossier A', Statut: 'Urgent', Responsable: 7, Montant: 1200 },
      { id: 2, Titre: 'Dossier B', Statut: 'Normal', Responsable: 8, Montant: 50 },
    ]);
    stub.setRows('CtLignes', [
      { id: 1, Dossier: 1, Designation: 'Audit', Qte: 1 },
      { id: 2, Dossier: 1, Designation: 'Livret', Qte: 12 },
      { id: 3, Dossier: 1, Designation: 'Déplacement', Qte: 1 },
    ]);
    await GristAPI.refreshSchema();
    await GristAPI.deleteLinkRule('CtAnnuaire');
    await GristAPI.deleteLinkRule('CtLignes');
    await GristAPI.saveLinkRule('CtLignes', { mode: 'match', colonneCible: 'Dossier', colonneSource: 'id' });
    await GristAPI.refreshSchema();
    stub.fireRecord(Object.assign({}, RECORD_1), TABLE);
    await h.sleep(50);
  }

  async function setRecord(h, record) {
    window.__gristStub.fireRecord(Object.assign({}, record), TABLE);
    await h.sleep(50);
  }
  // Ce que la Lecture écrit pour ce HTML : le conteneur .reader-content, une fois résolu.
  async function renderReader(html, hf) {
    const reader = document.getElementById('reader-container');
    reader.style.display = 'block';
    await ReaderMode.render(html, TABLE, GristAPI.getCurrentRecord(), hf || NO_HF);
    return reader.querySelector('.reader-content');
  }
  // Ce que reçoivent le PDF, le Word et l'e-mail : ReaderMode.preview, le même HTML résolu que la Lecture.
  async function previewHtml(html) {
    const box = document.createElement('div');
    box.innerHTML = await ReaderMode.preview(html, TABLE, GristAPI.getCurrentRecord());
    return box;
  }
  // La forme d'un conteneur, lisible d'un coup d'œil : « p:Avant | ul | p:Après » (texte des paragraphes, tag des autres blocs).
  function shape(root) {
    return Array.from(root.children).filter(c => c.tagName !== 'STYLE').map(c => (c.tagName === 'P' ? 'p:' + c.textContent.trim() : c.tagName.toLowerCase())).join(' | ');
  }

  function ed() { return EditorCore.getEditor(); }
  function blockNodes() {
    const out = [];
    ed().state.doc.descendants((node, pos) => { if (node.type.name === 'conditionalText') out.push({ node, pos }); });
    return out;
  }
  function tags() { return Array.from(document.querySelectorAll('.tiptap .conditional-text-tag')); }
  function panelBox() { return document.getElementById('autocomplete-box'); }
  function panelOpen() { const b = panelBox(); return !!b && b.style.display !== 'none'; }
  function panelItems() { return panelOpen() ? Array.from(panelBox().querySelectorAll('.ac-item')).map(i => i.textContent) : []; }
  function panelSelected() { const i = panelBox() && panelBox().querySelector('.ac-item.selected'); return i ? i.textContent : null; }
  function activeTab() { const t = panelBox() && panelBox().querySelector('.ac-tab.active'); return t ? t.dataset.tab : null; }
  async function openChipsTab(h) {
    document.querySelectorAll('.ac-tab').forEach(t => { if (t.dataset.tab === 'chips') t.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); });
    await h.sleep(30);
  }
  async function pickEntry(h) {
    // Une liste fermée garde ses lignes dans le DOM : sans cette garde, un « # » que le panneau n'a pas reconnu se choisirait quand même, sur la plage de la fois d'avant.
    if (!panelOpen()) return false;
    const item = Array.from(document.querySelectorAll('#autocomplete-box .ac-item')).find(i => i.textContent === I18n.t('chips.conditionalText'));
    if (!item) return false;
    item.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    await h.sleep(80);
    return true;
  }
  // Frappe du « # » au curseur - derrière une espace quand `afterSpace` (un « # » collé à un mot n'ouvre pas la liste) -, puis choix de l'entrée dans l'onglet Chips.
  async function insertViaPanel(h, afterSpace) {
    if (afterSpace) ed().commands.insertContent({ type: 'text', text: ' ' });
    await h.typeText('#');
    await h.sleep(60);
    await openChipsTab(h);
    return pickEntry(h);
  }
  // Place le curseur dans le paragraphe qui contient `needle`, à `offset` caractères de son début.
  function cursorIn(needle, offset) {
    let found = null;
    ed().state.doc.descendants((node, pos) => { if (!found && node.isTextblock && node.textContent.indexOf(needle) !== -1) found = pos + 1 + (offset == null ? node.content.size : offset); });
    if (found == null) return false;
    ed().commands.setTextSelection(found);
    ed().view.focus();
    return true;
  }
  function selectText(needle) {
    let found = null;
    ed().state.doc.descendants((node, pos) => {
      if (found || !node.isText) return;
      const i = node.text.indexOf(needle);
      if (i !== -1) found = { from: pos + i, to: pos + i + needle.length };
    });
    if (!found) return false;
    ed().commands.setTextSelection(found);
    ed().view.focus();
    return true;
  }
  function pressKey(key) {
    document.querySelector('.tiptap').dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  }
  function visible(el) { return !!el && el.style.display !== 'none' && el.getClientRects().length > 0; }
  function toolbar() { return document.querySelector('.v2-varfmt-toolbar'); }
  function toolbarButton(action) { return toolbar().querySelector(`button[data-action="${action}"]`); }
  function pressToolbarButton(action) { toolbarButton(action).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); }
  function conditionModal() { return document.getElementById('var-condition-modal'); }
  function setSelect(select, value) { select.value = value; select.dispatchEvent(new Event('change', { bubbles: true })); }
  function setInput(input, value) { input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); }
  // Un clic sur l'étiquette, comme une personne : mousedown sur l'étiquette du n-ième bloc.
  async function clickTag(h, index) {
    document.querySelector('.tiptap').focus();
    const tag = tags()[index || 0];
    if (!tag) return null;
    tag.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    await h.sleep(120);
    return tag;
  }
  // Colonne choisie comme une personne, dans le champ avec recherche (cf. suite varCondition).
  async function pickColumn(h, row, name) {
    row.querySelector('.macro-rule-column-wrap .ss-trigger').click();
    await h.sleep(30);
    const input = row.querySelector('.macro-rule-column-wrap .ss-panel .ss-input');
    setInput(input, name);
    await h.sleep(10);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await h.sleep(40);
  }
  async function saveCondition(h, column, value) {
    const modal = conditionModal();
    const row = modal.querySelector('.macro-rule-row');
    await pickColumn(h, row, column);
    setInput(row.querySelector('.macro-rule-value'), value);
    await h.sleep(700);
    const debug = Array.from(modal.querySelectorAll('.var-condition-debug-line')).map(l => l.textContent);
    modal.querySelector('.var-modal-actions .var-modal-primary').click();
    await h.sleep(80);
    return debug;
  }

  // === Éditeur : entrée du panneau, pose du bloc ===
  cases.push({
    id: 'condtext_chips_tab_lists_the_block_entry_in_both_languages',
    description: 'L’onglet Chips du panneau « # » propose « Texte conditionnel » (« Conditional text » en anglais), après les chips existants et « Valeur d’une app » (suite appValues), puis « Valeur conditionnelle » (suite condValue), « Case conditionnelle » (suite condCheckbox) et « Calcul » (« Calculation »)',
    run: async (h) => {
      await seed(h);
      await h.focusAtEnd();
      await h.typeText('#');
      await h.sleep(60);
      await openChipsTab(h);
      const fr = panelItems();
      const lang = I18n.getLang();
      let en = null;
      try {
        I18n.setLang('en');
        en = panelItems();
        // Le panneau est reconstruit à chaque rendu : la liste anglaise se lit après un nouvel onglet.
        await openChipsTab(h);
        document.querySelectorAll('.ac-tab').forEach(t => { if (t.dataset.tab === 'variables') t.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); });
        await h.sleep(30);
        await openChipsTab(h);
        en = panelItems();
      } finally { I18n.setLang(lang); }
      // Douze lignes : « Nom de l'utilisateur » vient juste après l'email, « N° de ligne » (js/loop-rules.js) juste après lui, « Smiley » (js/emoji-chip.js) ensuite, « Valeur d'une app » (js/app-values.js) juste après le smiley, puis le bloc ; « Valeur conditionnelle » (js/conditional-value.js) juste après le bloc, « Case conditionnelle » puis « Calcul » ensuite.
      const pass = fr.length === 12 && fr[6] === 'Smiley' && fr[7] === 'Valeur d’une app' && fr[8] === 'Texte conditionnel' && fr[9] === 'Valeur conditionnelle' && fr[10] === 'Case conditionnelle' && fr[11] === 'Calcul' && fr.slice(0, 6).join('|') === 'Note de bas de page|Date du jour|Heure actuelle|Email de l’utilisateur|Nom de l’utilisateur|N° de ligne'
        && en.length === 12 && en[3] === 'User’s email' && en[4] === 'User’s name' && en[5] === 'Row number' && en[6] === 'Emoji' && en[7] === 'App value' && en[8] === 'Conditional text' && en[9] === 'Conditional value' && en[10] === 'Conditional checkbox' && en[11] === 'Calculation';
      return { pass, notes: JSON.stringify({ fr, en }) };
    },
  });

  cases.push({
    id: 'condtext_empty_block_replaces_the_hash_and_the_cursor_goes_inside',
    description: 'Sans sélection, « Texte conditionnel » pose un bloc vide à la place de « # », le curseur dans son premier paragraphe : la frappe suivante est dans le bloc',
    run: async (h) => {
      await seed(h);
      await h.focusAtEnd();
      const picked = await insertViaPanel(h);
      const htmlAfterPick = Editor.getHTML();
      const sel = ed().state.selection;
      const insideBlock = sel.empty && sel.$from.node(sel.$from.depth - 1).type.name === 'conditionalText' && sel.$from.parent.type.name === 'paragraph';
      await h.typeText('Texte du bloc');
      const html = Editor.getHTML();
      const pass = picked && htmlAfterPick === block('<p></p>') + '<p></p>' && insideBlock && html === block('<p>Texte du bloc</p>') + '<p></p>' && !panelOpen();
      return { pass, notes: JSON.stringify({ picked, htmlAfterPick, insideBlock, html }) };
    },
  });

  cases.push({
    id: 'condtext_empty_block_in_the_middle_of_a_paragraph_splits_it',
    description: 'Le bloc posé dans un paragraphe qui a du texte avant et après « # » le coupe en deux et se place entre les deux moitiés ; en fin ou en début de paragraphe, il se place après ou avant',
    run: async (h) => {
      const results = {};
      for (const where of ['middle', 'end', 'start']) {
        await seed(h);
        Editor.setHTML('<p>Bonjour monsieur</p>');
        await h.sleep(40);
        cursorIn('Bonjour', where === 'middle' ? 'Bonjour '.length : where === 'end' ? undefined : 0);
        const picked = await insertViaPanel(h, where === 'end');
        results[where] = { picked, html: Editor.getHTML() };
      }
      // La requête « # » (et l'espace tapée devant) disparaît ; l'espace, elle, reste dans le texte qu'elle sépare.
      const pass = results.middle.picked && results.middle.html === '<p>Bonjour </p>' + block('<p></p>') + '<p>monsieur</p>'
        && results.end.picked && results.end.html === '<p>Bonjour monsieur </p>' + block('<p></p>') + '<p></p>'
        && results.start.picked && results.start.html === block('<p></p>') + '<p>Bonjour monsieur</p>';
      return { pass, notes: JSON.stringify(results) };
    },
  });

  cases.push({
    id: 'condtext_empty_block_goes_in_a_table_cell_a_list_item_and_a_column',
    description: 'Le bloc se pose aussi dans une case de tableau, derrière le premier paragraphe d’un élément de liste, et dans une colonne de zone 2 colonnes',
    run: async (h) => {
      const results = {};
      await seed(h);
      Editor.setHTML('<table><tbody><tr><td><p></p></td><td><p>x</p></td></tr></tbody></table>');
      await h.sleep(40);
      ed().commands.setTextSelection(4);
      ed().view.focus();
      results.cellPicked = await insertViaPanel(h);
      results.cell = Editor.getHTML().replace(/<table[^>]*>.*<\/table>/, m => (m.indexOf('<td colspan="1" rowspan="1"><div class="conditional-text"><p></p></div></td>') !== -1 ? 'CELL_OK' : m));
      await seed(h);
      Editor.setHTML('<ul><li><p>un</p></li><li><p>deux</p></li></ul>');
      await h.sleep(40);
      cursorIn('un');
      results.itemPicked = await insertViaPanel(h, true);
      results.item = Editor.getHTML();
      await seed(h);
      Editor.setHTML('<div class="two-columns-zone"><div class="two-columns-column"><p></p></div><div class="two-columns-column"><p>b</p></div></div>');
      await h.sleep(40);
      ed().commands.setTextSelection(3);
      ed().view.focus();
      results.columnPicked = await insertViaPanel(h);
      results.column = Editor.getHTML().indexOf('<div class="two-columns-column">' + block('<p></p>') + '</div>') !== -1;
      const pass = results.cellPicked && results.cell.indexOf('CELL_OK') !== -1
        && results.itemPicked && results.item === '<ul><li><p>un </p>' + block('<p></p>') + '</li><li><p>deux</p></li></ul><p></p>'
        && results.columnPicked && results.column;
      return { pass, notes: JSON.stringify(results) };
    },
  });

  cases.push({
    id: 'condtext_empty_block_goes_after_the_first_paragraph_of_a_list_item_when_it_cannot_replace_or_precede_it',
    description: 'Dans un élément de liste, le bloc ne peut ni prendre la place du premier paragraphe vide ni le précéder : il se pose après lui, dans l’élément, le curseur dedans',
    run: async (h) => {
      const results = {};
      const caretBlock = () => { const $from = ed().state.selection.$from; return $from.node($from.depth - 1).type.name; };
      await seed(h);
      Editor.setHTML('<ul><li><p></p></li><li><p>deux</p></li></ul>');
      await h.sleep(40);
      ed().commands.setTextSelection(3);
      ed().view.focus();
      results.emptyPicked = await insertViaPanel(h);
      results.empty = Editor.getHTML();
      results.emptyCaret = caretBlock();
      await seed(h);
      Editor.setHTML('<ul><li><p>un</p></li><li><p>deux</p></li></ul>');
      await h.sleep(40);
      cursorIn('un', 0);
      results.startPicked = await insertViaPanel(h);
      results.start = Editor.getHTML();
      results.startCaret = caretBlock();
      const pass = results.emptyPicked && results.empty === '<ul><li><p></p>' + block('<p></p>') + '</li><li><p>deux</p></li></ul><p></p>' && results.emptyCaret === 'conditionalText'
        && results.startPicked && results.start === '<ul><li><p>un</p>' + block('<p></p>') + '</li><li><p>deux</p></li></ul><p></p>' && results.startCaret === 'conditionalText';
      return { pass, notes: JSON.stringify(results) };
    },
  });

  cases.push({
    id: 'condtext_block_nests_inside_a_block_at_any_depth',
    description: 'Dans un bloc, « Texte conditionnel » pose un second bloc, puis un troisième : le HTML garde l’emboîtement et chaque bloc sa propre condition',
    run: async (h) => {
      await seed(h);
      await h.focusAtEnd();
      await insertViaPanel(h);
      await h.typeText('Dehors ');
      const second = await insertViaPanel(h);
      await h.typeText('Dedans ');
      const third = await insertViaPanel(h);
      await h.typeText('Tout dedans');
      const html = Editor.getHTML();
      const nodes = blockNodes();
      const depths = nodes.map(n => ed().state.doc.resolve(n.pos).depth);
      const domNested = !!document.querySelector('.tiptap .conditional-text .conditional-text .conditional-text');
      const pass = second && third && nodes.length === 3 && domNested && depths.join(',') === '0,1,2' && html.split('class="conditional-text"').length === 4
        && html.indexOf('Tout dedans') > html.indexOf('Dedans') && html.indexOf('Dedans') > html.indexOf('Dehors');
      return { pass, notes: JSON.stringify({ second, third, depths, domNested, html }) };
    },
  });

  // === Éditeur : entourer un texte sélectionné ===
  cases.push({
    id: 'condtext_selection_is_wrapped_via_the_variable_button_not_replaced_by_the_hash',
    description: 'Le bouton « Insérer une variable » avec du texte sélectionné ne le remplace plus par « # » : la liste s’ouvre sur Chips, « Texte conditionnel » surligné, Entrée entoure le paragraphe et la sélection reste',
    run: async (h) => {
      await seed(h);
      Editor.setHTML('<p>Alpha</p><p>Beta gamma</p><p>Delta</p>');
      await h.sleep(40);
      selectText('gamma');
      await h.sleep(60);
      await h.clickButton('v2-btn-insert-variable');
      await h.sleep(120);
      const afterClick = Editor.getHTML();
      const opened = { open: panelOpen(), tab: activeTab(), selected: panelSelected() };
      pressKey('Enter');
      await h.sleep(100);
      const html = Editor.getHTML();
      const sel = ed().state.selection;
      const pass = afterClick === '<p>Alpha</p><p>#Beta gamma</p><p>Delta</p>' && opened.open && opened.tab === 'chips' && opened.selected === 'Texte conditionnel'
        && html === '<p>Alpha</p>' + block('<p>Beta gamma</p>') + '<p>Delta</p>' && ed().state.doc.textBetween(sel.from, sel.to) === 'gamma' && !panelOpen();
      return { pass, notes: JSON.stringify({ afterClick, opened, html, selected: ed().state.doc.textBetween(sel.from, sel.to) }) };
    },
  });

  cases.push({
    id: 'condtext_selection_over_two_paragraphs_wraps_both_and_a_list_item_wraps_its_list',
    description: 'Une sélection sur deux paragraphes entoure les deux ; dans un élément de liste, où un bloc ne peut pas être le premier enfant, c’est la liste entière qui est entourée ; dans une case, le paragraphe de la case',
    run: async (h) => {
      const results = {};
      await seed(h);
      Editor.setHTML('<p>Alpha</p><p>Beta</p><p>Gamma</p><p>Delta</p>');
      await h.sleep(40);
      ed().commands.setTextSelection({ from: 3, to: 12 });
      await h.clickButton('v2-btn-insert-variable');
      await h.sleep(100);
      pressKey('Enter');
      await h.sleep(100);
      results.two = Editor.getHTML();
      await seed(h);
      Editor.setHTML('<p>Avant</p><ul><li><p>un</p></li><li><p>deux</p></li></ul><p>Après</p>');
      await h.sleep(40);
      selectText('deux');
      await h.clickButton('v2-btn-insert-variable');
      await h.sleep(100);
      pressKey('Enter');
      await h.sleep(100);
      results.list = Editor.getHTML();
      await seed(h);
      Editor.setHTML('<table><tbody><tr><td><p>cellule</p></td><td><p>x</p></td></tr></tbody></table>');
      await h.sleep(40);
      selectText('cellule');
      await h.clickButton('v2-btn-insert-variable');
      await h.sleep(100);
      pressKey('Enter');
      await h.sleep(100);
      results.cellOk = Editor.getHTML().indexOf('<td colspan="1" rowspan="1">' + block('<p>cellule</p>') + '</td>') !== -1;
      const pass = results.two === block('<p>Alpha</p><p>Beta</p>') + '<p>Gamma</p><p>Delta</p>'
        && results.list === '<p>Avant</p>' + block('<ul><li><p>un</p></li><li><p>deux</p></li></ul>') + '<p>Après</p>' && results.cellOk;
      return { pass, notes: JSON.stringify(results) };
    },
  });

  cases.push({
    id: 'condtext_closing_the_list_without_choosing_leaves_no_pending_wrap',
    description: 'Échap sur la liste ouverte par le bouton laisse « # » (comme un « # » tapé) et n’entoure rien ; la liste suivante, ouverte sans sélection, pose un bloc vide et n’entoure pas l’ancien texte',
    run: async (h) => {
      await seed(h);
      Editor.setHTML('<p>Alpha</p><p>Beta gamma</p>');
      await h.sleep(40);
      selectText('gamma');
      await h.clickButton('v2-btn-insert-variable');
      await h.sleep(100);
      pressKey('Escape');
      await h.sleep(60);
      const afterEscape = Editor.getHTML();
      const stillOpen = panelOpen();
      // « # » effacé, puis une liste ouverte sans sélection, à la fin du document.
      Editor.setHTML('<p>Alpha</p><p>Beta gamma</p><p></p>');
      await h.sleep(40);
      ed().commands.setTextSelection(ed().state.doc.content.size - 1);
      ed().view.focus();
      const picked = await insertViaPanel(h);
      const html = Editor.getHTML();
      const pass = afterEscape === '<p>Alpha</p><p>#Beta gamma</p>' && !stillOpen && picked && html === '<p>Alpha</p><p>Beta gamma</p>' + block('<p></p>') + '<p></p>';
      return { pass, notes: JSON.stringify({ afterEscape, stillOpen, picked, html }) };
    },
  });

  cases.push({
    id: 'condtext_variable_button_without_selection_keeps_its_old_behaviour',
    description: 'Sans texte sélectionné (ou avec une bulle sélectionnée), le bouton « Insérer une variable » garde son comportement : il insère « # » et ouvre la liste sur l’onglet Variables',
    run: async (h) => {
      await seed(h);
      Editor.setHTML('<p>Alpha</p>');
      await h.sleep(40);
      cursorIn('Alpha');
      ed().commands.insertContent({ type: 'text', text: ' ' });
      await h.clickButton('v2-btn-insert-variable');
      await h.sleep(100);
      const html = Editor.getHTML();
      const pass = html === '<p>Alpha #</p>' && panelOpen() && activeTab() === 'variables';
      return { pass, notes: JSON.stringify({ html, open: panelOpen(), tab: activeTab() }) };
    },
  });

  cases.push({
    id: 'condtext_html_round_trip_keeps_conditions_nesting_and_variables',
    description: 'Le HTML d’un bloc (data-condition, blocs emboîtés, bulle conditionnelle dedans) survit à un aller-retour dans l’éditeur ; sans condition, aucun attribut',
    run: async (h) => {
      await seed(h);
      const source = '<p>Avant</p>'
        + block('<p>Dossier ' + badgeHtml('Titre') + ' ' + badgeHtml('Montant', COND_NORMAL) + '</p>'
          + block('<p>Intérieur</p>', COND_NORMAL), COND_URGENT)
        + block('<p>Libre</p>') + '<p>Après</p>';
      Editor.setHTML(source);
      await h.sleep(60);
      const nodes = blockNodes();
      const html = Editor.getHTML();
      const again = (() => { Editor.setHTML(html); return Editor.getHTML(); })();
      const conditions = nodes.map(n => n.node.attrs.condition);
      // Trois conditions dans le HTML : les deux blocs conditionnés et la bulle ; le bloc « Libre » n'en porte aucune.
      const count = html.split('data-condition').length - 1;
      const pass = nodes.length === 3 && JSON.stringify(conditions[0]) === JSON.stringify(COND_URGENT) && JSON.stringify(conditions[1]) === JSON.stringify(COND_NORMAL) && conditions[2] === null
        && html.indexOf('<div class="conditional-text">') !== -1 && count === 3 && again === html;
      return { pass, notes: JSON.stringify({ conditions, count, same: again === html, html }) };
    },
  });

  // === Étiquette et barre flottante d'un bloc ===
  function badgePos(column) {
    let found = -1;
    ed().state.doc.descendants((node, pos) => { if (found < 0 && node.type.name === 'varBadge' && node.attrs.column === column) found = pos; });
    return found;
  }
  async function selectBadge(h, column) {
    document.querySelector('.tiptap').focus();
    ed().commands.setNodeSelection(badgePos(column));
    await h.sleep(120);
  }
  function barButton(action) {
    const b = toolbar().querySelector(`button[data-action="${action}"]`);
    return b ? { disabled: b.classList.contains('is-disabled'), aria: b.getAttribute('aria-disabled'), active: b.classList.contains('is-active'), title: b.title } : null;
  }
  function barState() {
    const bar = toolbar();
    return {
      visible: visible(bar), condition: barButton('var-condition'), linked: barButton('var-linked'), loop: barButton('var-loop'),
      numberHidden: bar.querySelector('[data-var-panel="number"]').hidden, dateHidden: bar.querySelector('[data-var-panel="date"]').hidden, sepHidden: bar.querySelector('[data-var-sep]').hidden,
    };
  }
  const isBlockSelected = () => { const n = ed().state.selection.node; return !!n && n.type.name === 'conditionalText'; };

  cases.push({
    id: 'condtext_tag_shows_the_condition_and_a_click_selects_the_block',
    description: 'L’étiquette du bloc dit sa condition (« Si Statut = Urgent », « Texte conditionnel · sans condition » sans condition), a une info-bulle ; un clic dessus sélectionne le bloc entier, sans déplacer le texte',
    run: async (h) => {
      await seed(h);
      Editor.setHTML('<p>Avant</p>' + block('<p>Premier</p>', COND_URGENT) + block('<p>Second</p>') + '<p>Après</p>');
      await h.sleep(80);
      const [first, second] = tags();
      const labels = { first: first.textContent, second: second.textContent };
      const titles = { first: first.title, second: second.title };
      const classes = { first: first.closest('.conditional-text').classList.contains('has-condition'), second: second.closest('.conditional-text').classList.contains('has-condition') };
      const htmlBefore = Editor.getHTML();
      await clickTag(h, 1);
      const secondSelected = isBlockSelected() && ed().state.selection.node.textContent === 'Second';
      await clickTag(h, 0);
      const firstSelected = isBlockSelected() && ed().state.selection.node.textContent === 'Premier';
      const pass = labels.first === 'Si Statut = Urgent' && labels.second === I18n.t('condText.tag.none') && labels.second === 'Texte conditionnel · sans condition'
        && titles.first === I18n.t('condText.tag.titleIf', { condition: 'Statut = Urgent' }) && titles.second === I18n.t('condText.tag.titleNone')
        && classes.first && !classes.second && secondSelected && firstSelected && Editor.getHTML() === htmlBefore
        && first.getAttribute('contenteditable') === 'false' && first.getAttribute('role') === 'button';
      return { pass, notes: JSON.stringify({ labels, titles, classes, secondSelected, firstSelected }) };
    },
  });

  cases.push({
    id: 'condtext_block_selected_opens_the_variable_toolbar_with_two_buttons_greyed',
    description: 'Bloc sélectionné : la barre des variables s’ouvre au-dessus de son étiquette, condition active (bleue) si posée, « Autres attributs » et « Boucle » grisés - pas retirés - avec leur raison en info-bulle, sans réglage nombre/date',
    run: async (h) => {
      await seed(h);
      Editor.setHTML('<p>Avant</p>' + block('<p>Texte du bloc</p>', COND_URGENT) + block('<p>Libre</p>') + '<p>Après</p>');
      await h.sleep(80);
      const hiddenBefore = !visible(toolbar());
      const tag = await clickTag(h, 0);
      const withCondition = barState();
      const tagRect = tag.getBoundingClientRect();
      const barRect = toolbar().getBoundingClientRect();
      // Posée au-dessus de l'étiquette, centrée dessus (pas au milieu de la largeur du bloc). Une étiquette près du bord gauche du panneau : la barre, trop large pour être centrée
      // (son bouton « Mise en forme conditionnelle » l'a élargie d'un bouton), glisse au bord visible (8 px) mais reste au-dessus de l'étiquette, qu'elle recouvre en largeur.
      const tagCenter = tagRect.left + tagRect.width / 2;
      const centered = Math.abs((barRect.left + barRect.width / 2) - tagCenter) <= 12;
      const clampedAtEdge = barRect.left <= 9 && barRect.left <= tagCenter && barRect.right >= tagCenter;
      const anchored = (centered || clampedAtEdge) && barRect.bottom <= tagRect.top + 2;
      const selectedFirst = isBlockSelected();
      await clickTag(h, 1);
      const withoutCondition = barState();
      const grey = s => s.linked.disabled && s.linked.aria === 'true' && !s.linked.active && s.loop.disabled && s.loop.aria === 'true' && !s.loop.active
        && s.linked.title === I18n.t('varToolbar.linkedBlock') && s.loop.title === I18n.t('varToolbar.loopBlock') && s.numberHidden && s.dateHidden && s.sepHidden;
      const pass = hiddenBefore && selectedFirst && withCondition.visible && withCondition.condition.active && !withCondition.condition.disabled && withCondition.condition.title === I18n.t('varToolbar.condition')
        && grey(withCondition) && withoutCondition.visible && !withoutCondition.condition.active && grey(withoutCondition) && anchored
        && !!toolbar().querySelector('button[data-action="var-linked"]') && !!toolbar().querySelector('button[data-action="var-loop"]');
      return { pass, notes: JSON.stringify({ hiddenBefore, withCondition, withoutCondition, anchored, bar: barRect.toJSON(), tag: tagRect.toJSON() }) };
    },
  });

  cases.push({
    id: 'condtext_greyed_toolbar_buttons_open_nothing_on_a_block',
    description: 'Un clic sur « Autres attributs » ou « Boucle » grisés d’un bloc n’ouvre aucune fenêtre, ne change ni le bloc ni la sélection, et la barre reste là',
    run: async (h) => {
      await seed(h);
      const source = '<p>Avant</p>' + block('<p>Texte</p>') + '<p>Après</p>';
      Editor.setHTML(source);
      await h.sleep(80);
      await clickTag(h, 0);
      pressToolbarButton('var-linked');
      await h.sleep(60);
      pressToolbarButton('var-loop');
      await h.sleep(60);
      const open = { linked: VariableLinkedAttrs.isOpen(), loop: VariableLoop.isOpen(), condition: VariableCondition.isOpen() };
      const pass = !open.linked && !open.loop && !open.condition && isBlockSelected() && visible(toolbar()) && Editor.getHTML() === source;
      return { pass, notes: JSON.stringify({ open, selected: isBlockSelected(), html: Editor.getHTML() }) };
    },
  });

  cases.push({
    id: 'condtext_toolbar_goes_back_to_normal_for_a_variable_after_a_block',
    description: 'La barre revient à la normale sur une bulle après un bloc (Autres attributs et titre habituel, réglage nombre pour une colonne nombre) et se grise à nouveau en revenant au bloc : aucun état d’un bloc ne reste sur une bulle',
    run: async (h) => {
      await seed(h);
      Editor.setHTML('<p>Dossier ' + badgeHtml('Responsable') + ' ' + badgeHtml('Montant') + '</p>' + block('<p>Texte</p>') + '<p>Après</p>');
      await h.sleep(80);
      await clickTag(h, 0);
      const onBlock = barState();
      await selectBadge(h, 'Responsable');
      const onRef = barState();
      await selectBadge(h, 'Montant');
      const onNumber = barState();
      await clickTag(h, 0);
      const backOnBlock = barState();
      const pass = onBlock.linked.disabled && onBlock.linked.title === I18n.t('varToolbar.linkedBlock') && onBlock.numberHidden
        && onRef.visible && !onRef.linked.disabled && onRef.linked.aria === 'false' && onRef.linked.title === I18n.t('varToolbar.linked') && onRef.loop.title !== I18n.t('varToolbar.loopBlock')
        && onNumber.visible && !onNumber.numberHidden && onNumber.dateHidden && !onNumber.sepHidden && onNumber.linked.title !== I18n.t('varToolbar.linkedBlock')
        && backOnBlock.visible && backOnBlock.linked.disabled && backOnBlock.loop.disabled && backOnBlock.numberHidden && backOnBlock.sepHidden && backOnBlock.loop.title === I18n.t('varToolbar.loopBlock');
      return { pass, notes: JSON.stringify({ onBlock, onRef, onNumber, backOnBlock }) };
    },
  });

  cases.push({
    id: 'condtext_toolbar_closes_when_the_selection_leaves_the_block_or_a_window_opens',
    description: 'La barre se ferme quand la sélection quitte le bloc et pendant que la fenêtre de condition est ouverte (comme pour une bulle)',
    run: async (h) => {
      await seed(h);
      Editor.setHTML('<p>Avant</p>' + block('<p>Texte</p>') + '<p>Après</p>');
      await h.sleep(80);
      await clickTag(h, 0);
      const opened = visible(toolbar());
      ed().commands.setTextSelection(3);
      await h.sleep(80);
      const closedAfterLeaving = !visible(toolbar());
      await clickTag(h, 0);
      const reopened = visible(toolbar());
      pressToolbarButton('var-condition');
      await h.sleep(80);
      const windowOpen = !!conditionModal() && VariableCondition.isOpen();
      const hiddenUnderWindow = !visible(toolbar());
      conditionModal().querySelector('.var-modal-actions button:not(.var-modal-primary):not(.var-modal-danger)').click();
      await h.sleep(60);
      const pass = opened && closedAfterLeaving && reopened && windowOpen && hiddenUnderWindow && !VariableCondition.isOpen();
      return { pass, notes: JSON.stringify({ opened, closedAfterLeaving, reopened, windowOpen, hiddenUnderWindow }) };
    },
  });

  // === Fenêtre de condition d'un bloc ===
  function windowRulesOf(modal) {
    return Array.from(modal.querySelectorAll('.macro-rule-row')).map(row => ({
      column: row.querySelector('select.macro-rule-column').value,
      operator: row.querySelector(':scope > select').value,
      value: row.querySelector('.macro-rule-value').value,
    }));
  }
  function cancelWindow(modal) { modal.querySelector('.var-modal-actions button:not(.var-modal-primary):not(.var-modal-danger)').click(); }
  const unwrapButton = modal => Array.from(modal.querySelectorAll('.var-modal-actions button')).find(b => b.textContent === I18n.t('varCond.unwrapBlock'));
  const footerLabels = modal => Array.from(modal.querySelectorAll('.var-modal-actions button')).filter(b => !b.hidden).map(b => b.textContent);
  async function openBlockWindow(h, index) {
    await clickTag(h, index || 0);
    pressToolbarButton('var-condition');
    await h.sleep(80);
    return conditionModal();
  }

  cases.push({
    id: 'condtext_condition_window_on_a_block_saves_edits_and_removes',
    description: 'La fenêtre de condition (la même que celle d’une bulle) s’ouvre sur un bloc avec son introduction, dit si le bloc s’affiche pour la ligne courante, enregistre sur le bloc (étiquette, bleu de la barre, HTML), se rouvre sur ce qui est posé, et « Retirer la condition » la supprime',
    run: async (h) => {
      await seed(h);
      Editor.setHTML('<p>Avant</p>' + block('<p>Texte</p>') + '<p>Après</p>');
      await h.sleep(80);
      let modal = await openBlockWindow(h);
      const opened = {
        open: VariableCondition.isOpen(), intro: modal.querySelector('.var-modal-intro').textContent, pill: !!modal.querySelector('.var-modal-intro .var-badge'),
        removeHidden: modal.querySelector('.var-modal-danger').hidden, rows: windowRulesOf(modal).length,
      };
      const debug = await saveCondition(h, 'Statut', 'Urgent');
      const saved = blockNodes()[0].node.attrs.condition;
      const afterSave = {
        closed: !VariableCondition.isOpen(), label: tags()[0].textContent, has: tags()[0].closest('.conditional-text').classList.contains('has-condition'),
        selected: isBlockSelected(), htmlHasCondition: Editor.getHTML().indexOf('data-condition') !== -1,
      };
      await h.sleep(60);
      const barActive = visible(toolbar()) && barButton('var-condition').active;
      // Plus de 500 ms entre les deux modifications : l'historique les groupe sinon en une seule (un seul « Annuler » reviendrait avant l'enregistrement).
      await h.sleep(650);
      modal = await openBlockWindow(h);
      const reopened = { rules: windowRulesOf(modal), removeHidden: modal.querySelector('.var-modal-danger').hidden };
      modal.querySelector('.var-modal-danger').click();
      await h.sleep(80);
      const afterRemove = { condition: blockNodes()[0].node.attrs.condition, label: tags()[0].textContent, html: Editor.getHTML(), closed: !VariableCondition.isOpen() };
      ed().commands.undo();
      await h.sleep(60);
      const afterUndo = blockNodes()[0].node.attrs.condition;
      const pass = opened.open && opened.intro === I18n.t('varCond.introBlock') && !opened.pill && opened.removeHidden && opened.rows === 1
        && debug[0] === I18n.t('varCond.debug.currentMetBlock', { id: 1 }) && JSON.stringify(saved) === JSON.stringify(COND_URGENT)
        && afterSave.closed && afterSave.label === 'Si Statut = Urgent' && afterSave.has && afterSave.selected && afterSave.htmlHasCondition && barActive
        && reopened.rules.length === 1 && reopened.rules[0].column === 'Statut' && reopened.rules[0].operator === '=' && reopened.rules[0].value === 'Urgent' && !reopened.removeHidden
        && afterRemove.condition == null && afterRemove.label === I18n.t('condText.tag.none') && afterRemove.html.indexOf('data-condition') === -1 && afterRemove.closed
        && JSON.stringify(afterUndo) === JSON.stringify(COND_URGENT);
      return { pass, notes: JSON.stringify({ opened, debug, saved, afterSave, barActive, reopened, afterRemove, afterUndo }) };
    },
  });

  cases.push({
    id: 'condtext_condition_window_on_a_block_says_when_the_block_is_hidden',
    description: 'Pour une ligne qui ne remplit pas la condition, l’aperçu de la fenêtre dit que le bloc est masqué (et non plus « valeur »)',
    run: async (h) => {
      await seed(h);
      Editor.setHTML('<p>Avant</p>' + block('<p>Texte</p>') + '<p>Après</p>');
      await h.sleep(80);
      await openBlockWindow(h);
      const debug = await saveCondition(h, 'Statut', 'Normal');
      const pass = debug[0] === I18n.t('varCond.debug.currentNotMetBlock', { id: 1 }) && debug[0] === 'Ligne sélectionnée (n° 1) : condition non remplie, le bloc est masqué.'
        && /^Première ligne qui la remplit : n° 2/.test(debug[1] ? debug[1].replace(/^.*?(?=Première)/, '') : '');
      return { pass, notes: JSON.stringify({ debug }) };
    },
  });

  cases.push({
    id: 'condtext_condition_window_offers_the_same_columns_as_a_variable',
    description: 'Les colonnes proposées dans la fenêtre d’un bloc sont celles de la fenêtre d’une bulle de la même page (table de la page, tables liées), dans le même ordre',
    run: async (h) => {
      await seed(h);
      Editor.setHTML('<p>Dossier ' + badgeHtml('Titre') + '</p>' + block('<p>Texte</p>') + '<p>Après</p>');
      await h.sleep(80);
      const optionsOf = modal => Array.from(modal.querySelectorAll('.macro-rule-row select.macro-rule-column option')).map(o => o.value);
      await selectBadge(h, 'Titre');
      pressToolbarButton('var-condition');
      await h.sleep(80);
      const forBadge = optionsOf(conditionModal());
      cancelWindow(conditionModal());
      await h.sleep(40);
      const modal = await openBlockWindow(h);
      const forBlock = optionsOf(modal);
      cancelWindow(modal);
      const pass = forBadge.length > 3 && JSON.stringify(forBadge) === JSON.stringify(forBlock) && forBlock.indexOf('Statut') !== -1 && forBlock.some(c => /^CtLignes\./.test(c));
      return { pass, notes: JSON.stringify({ forBadge, forBlock }) };
    },
  });

  cases.push({
    id: 'condtext_condition_copy_and_paste_between_a_variable_and_a_block',
    description: 'Copier la condition d’une bulle et la coller dans la fenêtre d’un bloc (et l’inverse) : la phrase de « Coller » parle du bloc ou de la variable, rien n’est écrit avant « Enregistrer »',
    run: async (h) => {
      await seed(h);
      Editor.setHTML('<p>Dossier ' + badgeHtml('Titre', COND_URGENT) + ' ' + badgeHtml('Statut') + '</p>' + block('<p>Texte</p>') + '<p>Après</p>');
      await h.sleep(80);
      const clipButtons = modal => { const b = Array.from(modal.querySelectorAll('.var-condition-clip button')); return { copy: b[0], paste: b[1] }; };
      await selectBadge(h, 'Titre');
      pressToolbarButton('var-condition');
      await h.sleep(80);
      clipButtons(conditionModal()).copy.click();
      cancelWindow(conditionModal());
      await h.sleep(40);
      let modal = await openBlockWindow(h);
      clipButtons(modal).paste.click();
      await h.sleep(60);
      const toBlock = { rules: windowRulesOf(modal), status: modal.querySelector('.var-condition-clip-status').textContent, stored: blockNodes()[0].node.attrs.condition };
      modal.querySelector('.var-modal-actions .var-modal-primary').click();
      await h.sleep(80);
      const blockSaved = blockNodes()[0].node.attrs.condition;
      // Du bloc vers une autre bulle.
      modal = await openBlockWindow(h);
      clipButtons(modal).copy.click();
      cancelWindow(modal);
      await h.sleep(40);
      await selectBadge(h, 'Statut');
      pressToolbarButton('var-condition');
      await h.sleep(80);
      modal = conditionModal();
      clipButtons(modal).paste.click();
      await h.sleep(60);
      const toBadge = { rules: windowRulesOf(modal), status: modal.querySelector('.var-condition-clip-status').textContent };
      cancelWindow(modal);
      const pass = JSON.stringify(toBlock.rules) === JSON.stringify(COND_URGENT.rules) && toBlock.status === I18n.t('varCond.clip.pastedStatusBlock') && toBlock.stored == null
        && JSON.stringify(blockSaved) === JSON.stringify(COND_URGENT)
        && JSON.stringify(toBadge.rules) === JSON.stringify(COND_URGENT.rules) && toBadge.status === I18n.t('varCond.clip.pastedStatus');
      return { pass, notes: JSON.stringify({ toBlock, blockSaved, toBadge }) };
    },
  });

  // L'étiquette, les info-bulles de la barre et la fenêtre de condition s'écrivent dans la langue de la page, sans clé manquante : le même parcours en français, puis dans une page qui démarre en anglais.
  const tagTextsCase = {
    id: 'condtext_french_interface_tag_toolbar_and_window',
    description: 'Interface en français : étiquette (« Si Statut = Urgent », « Texte conditionnel · sans condition »), info-bulles de la barre et fenêtre de condition en français - sans clé manquante ; la même chose en anglais dans la page qui démarre en anglais',
    run: async (h) => {
      await seed(h);
      Editor.setHTML('<p>Avant</p>' + block('<p>Texte</p>', COND_URGENT) + block('<p>Libre</p>') + '<p>Après</p>');
      await h.sleep(80);
      const en = I18n.getLang() === 'en';
      const want = en
        ? { first: 'If Statut = Urgent', second: 'Conditional text · no condition', intro: /^This text block only appears in Read mode/, debug: 'Selected row (#1): condition met, the block is shown.', linked: 'Available for a variable, not for a text block',
          loop: /^Available for a variable, not for a text block/, titleIf: /^Shown if Statut = Urgent\./, unwrap: 'Unwrap block', unwrapTitle: /^Removes the frame and the condition/ }
        : { first: 'Si Statut = Urgent', second: 'Texte conditionnel · sans condition', intro: /^Ce bloc de texte n’apparaît en lecture et à l’export que si la condition est remplie/, debug: 'Ligne sélectionnée (n° 1) : condition remplie, le bloc s’affiche.', linked: 'Disponible pour une variable, pas pour un bloc de texte',
          loop: /^Disponible pour une variable, pas pour un bloc de texte/, titleIf: /^S’affiche si Statut = Urgent\./, unwrap: 'Défaire le bloc', unwrapTitle: /^Retire le cadre et la condition/ };
      const labels = tags().map(t => t.textContent);
      const modal = await openBlockWindow(h, 0);
      const intro = modal.querySelector('.var-modal-intro').textContent;
      const unwrap = { text: unwrapButton(modal) ? unwrapButton(modal).textContent : null, title: unwrapButton(modal) ? unwrapButton(modal).title : null };
      const debug = Array.from(modal.querySelectorAll('.var-condition-debug-line')).map(l => l.textContent);
      cancelWindow(modal);
      await h.sleep(40);
      await clickTag(h, 0);
      const bar = barState();
      const seen = { labels, intro, debug, linked: bar.linked.title, loop: bar.loop.title, titleIf: tags()[0].title, unwrap };
      const missing = ['chips.conditionalText', 'varToolbar.linkedBlock', 'varToolbar.loopBlock', 'varCond.introBlock', 'varCond.debug.currentMetBlock', 'varCond.debug.currentNotMetBlock', 'varCond.debug.firstBlock',
        'varCond.saveLostBlock', 'varCond.unwrapBlock', 'varCond.unwrapBlockTitle', 'varCond.unwrapLostBlock', 'varCond.clip.pastedStatusBlock', 'condText.tag.none', 'condText.tag.if', 'condText.tag.titleNone', 'condText.tag.titleIf'].filter(k => I18n.t(k) === k);
      const pass = seen.labels[0] === want.first && seen.labels[1] === want.second && want.intro.test(seen.intro) && seen.debug[0] === want.debug
        && seen.linked === want.linked && want.loop.test(seen.loop) && want.titleIf.test(seen.titleIf) && seen.unwrap.text === want.unwrap && want.unwrapTitle.test(seen.unwrap.title) && missing.length === 0;
      return { pass, notes: JSON.stringify({ seen, missing }) };
    },
  };
  cases.push(tagTextsCase, Object.assign({}, tagTextsCase, {
    id: 'condtext_english_interface_tag_toolbar_and_window',
    lang: 'en',
    description: 'Page qui démarre en anglais : étiquette (« If Statut = Urgent », « Conditional text · no condition »), info-bulles de la barre et fenêtre de condition en anglais - sans clé manquante',
  }));

  // === Clavier ===
  cases.push({
    id: 'condtext_keyboard_enter_twice_leaves_the_block_and_the_selected_block_is_deleted_whole',
    description: 'Entrée sur un paragraphe vide en fin de bloc en sort (comme une citation ou une liste) ; Retour arrière sur le bloc sélectionné par son étiquette le supprime avec son contenu',
    run: async (h) => {
      await seed(h);
      Editor.setHTML('<p>Avant</p>' + block('<p>Dedans</p>', COND_URGENT) + '<p>Après</p>');
      await h.sleep(80);
      cursorIn('Dedans');
      pressKey('Enter');
      await h.sleep(40);
      const afterFirstEnter = Editor.getHTML();
      pressKey('Enter');
      await h.sleep(40);
      const afterSecondEnter = Editor.getHTML();
      await clickTag(h, 0);
      pressKey('Backspace');
      await h.sleep(60);
      const afterDelete = Editor.getHTML();
      const pass = afterFirstEnter === '<p>Avant</p>' + block('<p>Dedans</p><p></p>', COND_URGENT) + '<p>Après</p>'
        && afterSecondEnter === '<p>Avant</p>' + block('<p>Dedans</p>', COND_URGENT) + '<p></p><p>Après</p>'
        && afterDelete === '<p>Avant</p><p></p><p>Après</p>';
      return { pass, notes: JSON.stringify({ afterFirstEnter, afterSecondEnter, afterDelete }) };
    },
  });

  // === Souris : la place libre derrière et devant un bloc qui finit ou ouvre sa case (demande d'Antoine du 2026-10-22 : « dans un tableau une puce texte conditionnel ne me laisse
  // placer le curseur après elle pour que je puisse entrer d'autres éléments dans la même cellule. Les variables elles le permettent », puis sa réponse du 2026-10-28 à la carte
  // « Poser aussi le curseur avant un texte conditionnel qui ouvre sa cellule ? » : « Oui, avant le texte conditionnel ») ===
  // Un bloc posé dans une case vide en est le seul enfant : rien ne le suit ni ne le précède, aucune place pour le curseur à côté de lui (la flèche passe à la case voisine, un clic
  // dessous ou dessus retombe dans son texte). Un clic dans la place libre de la case - sous le cadre du bloc ou à sa droite, le cadre n'ayant que la largeur de son texte - y pose un
  // paragraphe vide et le curseur dedans (ConditionalText.addParagraphAfter, branché par le plugin `conditionalTextAfter` de createConditionalTextNode), un clic au-dessus du cadre
  // de même devant lui (ConditionalText.addParagraphBefore).
  // Un clic jusqu'à ProseMirror : mousedown puis mouseup sur l'élément que le navigateur trouve sous le point, comme une personne qui clique là.
  function clickPoint(x, y) {
    const target = document.elementFromPoint(x, y);
    const opts = { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y };
    target.dispatchEvent(new MouseEvent('mousedown', opts));
    target.dispatchEvent(new MouseEvent('mouseup', opts));
    return target;
  }
  // Le point à cliquer pour une zone du n-ième bloc : « below » sous son cadre, « right » à sa droite à sa hauteur, « above » au-dessus, « text » dans son texte.
  function pointAround(zone, index) {
    const frame = document.querySelectorAll('.tiptap .conditional-text')[index || 0].getBoundingClientRect();
    if (zone === 'below') return { x: frame.left + frame.width / 2, y: frame.bottom + 4 };
    if (zone === 'right') return { x: frame.right + 8, y: (frame.top + frame.bottom) / 2 };
    if (zone === 'above') return { x: frame.left + frame.width / 2, y: frame.top - 4 };
    return { x: frame.left + 12, y: frame.bottom - 8 };
  }
  // Ce qu'il y a autour du n-ième bloc : le nom de son conteneur, les types de ses enfants, et si le curseur est dans un paragraphe vide qui le suit (`inNext`) ou le précède (`inPrev`) directement.
  function around(index) {
    const { pos } = blockNodes()[index || 0];
    const $block = ed().state.doc.resolve(pos);
    const container = $block.parent;
    const at = $block.index();
    const sel = ed().state.selection;
    const inEmptyBeside = offset => sel.empty && sel.$from.parent.type.name === 'paragraph' && sel.$from.parent.content.size === 0 && sel.$from.node(sel.$from.depth - 1) === container && sel.$from.index(sel.$from.depth - 1) === at + offset;
    return { container: container.type.name, kids: container.content.content.map(n => n.type.name).join(','), inNext: inEmptyBeside(1), inPrev: inEmptyBeside(-1) };
  }
  const tableWith = (column, extra, before) => '<table><tbody><tr>' + [0, 1, 2].map(i => '<td>' + (i === column ? (before || '') + block('<p>Dedans</p>', COND_URGENT) + (extra || '') : '<p>x' + i + '</p>') + '</td>').join('')
    + '</tr><tr><td><p>d</p></td><td><p>e</p></td><td><p>f</p></td></tr></tbody></table><p>Fin</p>';

  cases.push({
    id: 'condtext_click_behind_a_block_that_ends_a_table_cell_adds_a_paragraph_after_it',
    description: 'Un bloc seul dans une case de tableau (la première colonne comme la dernière) : un clic dans la place libre de la case, sous le cadre ou à sa droite, y pose un paragraphe vide derrière lui, le curseur dedans - la frappe suivante s’y écrit, le bloc ne bouge pas',
    run: async (h) => {
      const results = {};
      for (const column of [0, 2]) {
        for (const zone of ['below', 'right']) {
          await seed(h);
          Editor.setHTML(tableWith(column));
          await h.sleep(80);
          const before = around();
          const point = pointAround(zone);
          const target = clickPoint(point.x, point.y);
          await h.sleep(60);
          const clicked = around();
          await h.typeText('suite');
          const last = blockNodes()[0] && ed().state.doc.resolve(blockNodes()[0].pos).parent.lastChild;
          results[column + ':' + zone] = { target: target.tagName, before: before.kids, clicked, text: last ? last.textContent : null, block: blockNodes()[0].node.textContent };
        }
      }
      const pass = Object.values(results).every(r => r.target === 'TD' && r.before === 'conditionalText' && r.clicked.container === 'tableCell' && r.clicked.kids === 'conditionalText,paragraph' && r.clicked.inNext
        && r.text === 'suite' && r.block === 'Dedans');
      return { pass, notes: JSON.stringify(results) };
    },
  });

  cases.push({
    id: 'condtext_click_above_a_block_that_opens_a_table_cell_adds_a_paragraph_before_it',
    description: 'Un bloc qui ouvre sa case de tableau (seul, ou suivi d’un paragraphe ; première colonne comme dernière) : un clic juste au-dessus de son cadre y pose un paragraphe vide devant lui, le curseur dedans - la frappe suivante s’y écrit, le bloc ne bouge pas',
    run: async (h) => {
      const results = {};
      for (const column of [0, 2]) {
        for (const extra of ['', '<p>après</p>']) {
          await seed(h);
          Editor.setHTML(tableWith(column, extra));
          await h.sleep(80);
          const before = around();
          const point = pointAround('above');
          const target = clickPoint(point.x, point.y);
          await h.sleep(60);
          const clicked = around();
          await h.typeText('avant');
          const { pos } = blockNodes()[0];
          results[column + ':' + (extra ? 'followed' : 'alone')] = { target: target.tagName, before: before.kids, clicked, text: ed().state.doc.resolve(pos).parent.firstChild.textContent, block: blockNodes()[0].node.textContent };
        }
      }
      const pass = Object.values(results).every(r => r.target === 'TD' && /^conditionalText/.test(r.before) && r.clicked.container === 'tableCell' && /^paragraph,conditionalText/.test(r.clicked.kids) && r.clicked.inPrev
        && r.text === 'avant' && r.block === 'Dedans');
      return { pass, notes: JSON.stringify(results) };
    },
  });

  cases.push({
    id: 'condtext_click_behind_a_block_adds_nothing_where_the_cursor_already_has_a_place',
    description: 'Aucun paragraphe de plus quand le curseur a déjà sa place : clic dans le texte du bloc, au-dessus du cadre d’un bloc qu’un paragraphe précède déjà dans sa case, à côté d’un bloc que quelque chose suit déjà, ou à côté d’un bloc du corps du document (le paragraphe de fin de TipTap le suit)',
    run: async (h) => {
      const results = {};
      const trial = async (name, html, zone) => {
        await seed(h);
        Editor.setHTML(html);
        await h.sleep(80);
        const was = JSON.stringify(ed().state.doc.toJSON());
        const point = pointAround(zone);
        const target = clickPoint(point.x, point.y);
        await h.sleep(60);
        results[name] = { target: target.tagName, unchanged: JSON.stringify(ed().state.doc.toJSON()) === was };
      };
      await trial('text', tableWith(2), 'text');
      await trial('aboveAfterAParagraph', tableWith(2, '', '<p>avant</p>'), 'above');
      await trial('aboveInTheDocument', '<p>Avant</p>' + block('<p>Dedans</p>', COND_URGENT) + '<p>Après</p>', 'above');
      await trial('followed', tableWith(2, '<p>après</p>'), 'right');
      await trial('followedBelow', tableWith(2, '<p>après</p>'), 'below');
      await trial('document', '<p>Avant</p>' + block('<p>Dedans</p>', COND_URGENT) + '<p>Après</p>', 'right');
      const pass = Object.values(results).every(r => r.unchanged);
      return { pass, notes: JSON.stringify(results) };
    },
  });

  cases.push({
    id: 'condtext_click_behind_a_block_that_ends_a_column_or_a_list_item_adds_a_paragraph_after_it',
    description: 'Même geste dans une colonne de zone 2 colonnes (sous le cadre et à sa droite) et dans un élément de liste (à sa droite) : un paragraphe vide derrière le bloc, dans le même conteneur, le curseur dedans',
    run: async (h) => {
      const results = {};
      const trial = async (name, html, zone) => {
        await seed(h);
        Editor.setHTML(html);
        await h.sleep(80);
        const point = pointAround(zone);
        const target = clickPoint(point.x, point.y);
        await h.sleep(60);
        results[name] = Object.assign({ target: target.className || target.tagName }, around());
      };
      const column = block('<p>Dedans</p>', COND_URGENT);
      await trial('column:below', '<div class="two-columns-zone"><div class="two-columns-column">' + column + '</div><div class="two-columns-column"><p>b</p></div></div><p>Fin</p>', 'below');
      await trial('column:right', '<div class="two-columns-zone"><div class="two-columns-column">' + column + '</div><div class="two-columns-column"><p>b</p></div></div><p>Fin</p>', 'right');
      await trial('item:right', '<ul><li><p>un</p>' + column + '</li><li><p>deux</p></li></ul><p>Fin</p>', 'right');
      const pass = results['column:below'].container === 'twoColumnsColumn' && results['column:right'].container === 'twoColumnsColumn' && results['item:right'].container === 'listItem'
        && Object.values(results).every(r => /conditionalText,paragraph$/.test(r.kids) && r.inNext);
      return { pass, notes: JSON.stringify(results) };
    },
  });

  cases.push({
    id: 'condtext_click_above_a_block_that_opens_a_column_or_a_callout_adds_a_paragraph_before_it',
    description: 'Même geste dans une colonne de zone 2 colonnes et dans un encadré : un clic juste au-dessus du cadre d’un bloc qui ouvre son conteneur y pose un paragraphe vide devant lui, le curseur dedans',
    run: async (h) => {
      const results = {};
      const trial = async (name, html) => {
        await seed(h);
        Editor.setHTML(html);
        await h.sleep(80);
        const point = pointAround('above');
        const target = clickPoint(point.x, point.y);
        await h.sleep(60);
        results[name] = Object.assign({ target: target.className || target.tagName }, around());
      };
      const inside = block('<p>Dedans</p>', COND_URGENT);
      await trial('column', '<div class="two-columns-zone"><div class="two-columns-column">' + inside + '</div><div class="two-columns-column"><p>b</p></div></div><p>Fin</p>');
      await trial('callout', '<div class="callout">' + inside + '</div><p>Fin</p>');
      const pass = results.column.container === 'twoColumnsColumn' && results.callout.container === 'callout'
        && Object.values(results).every(r => r.kids === 'paragraph,conditionalText' && r.inPrev);
      return { pass, notes: JSON.stringify(results) };
    },
  });

  cases.push({
    id: 'condtext_click_above_a_block_is_one_undo_step_and_the_cursor_stays_in_the_new_paragraph_while_tracking_changes',
    description: 'Le paragraphe posé devant le bloc s’annule d’un seul Ctrl+Z (la case redevient le bloc seul) ; suivi des modifications allumé, le paragraphe est une insertion suggérée et le curseur reste dedans (la bibliothèque le ramenait hors de la case)',
    run: async (h) => {
      const results = {};
      await seed(h);
      Editor.setHTML(tableWith(2));
      await h.sleep(700);
      const point = pointAround('above');
      clickPoint(point.x, point.y);
      await h.sleep(60);
      results.added = around().kids;
      ed().commands.undo();
      await h.sleep(40);
      results.undone = around().kids;
      ed().commands.redo();
      await h.sleep(40);
      results.redone = around().kids;
      for (const column of [0, 2]) {
        await seed(h);
        Editor.setHTML(tableWith(column));
        await h.sleep(80);
        Editor.setTrackChanges(true);
        try {
          await h.sleep(300);
          const again = pointAround('above');
          clickPoint(again.x, again.y);
          await h.sleep(60);
          const tracked = around();
          await h.typeText('avant');
          results['tracked' + column] = Object.assign({ suggested: /<ins [^>]*><p>(<ins [^>]*>avant<\/ins>)?<\/p><\/ins>/.test(Editor.getHTML()), typedInside: /<ins [^>]*><p><ins [^>]*>avant<\/ins><\/p><\/ins>/.test(Editor.getHTML()) }, tracked);
        } finally { Editor.setTrackChanges(false); }
      }
      const pass = results.added === 'paragraph,conditionalText' && results.undone === 'conditionalText' && results.redone === 'paragraph,conditionalText'
        && [0, 2].every(column => results['tracked' + column].kids === 'paragraph,conditionalText' && results['tracked' + column].inPrev && results['tracked' + column].suggested && results['tracked' + column].typedInside);
      return { pass, notes: JSON.stringify(results) };
    },
  });

  cases.push({
    id: 'condtext_click_behind_a_block_is_one_undo_step_and_the_cursor_stays_in_the_new_paragraph_while_tracking_changes',
    description: 'Le paragraphe posé derrière le bloc s’annule d’un seul Ctrl+Z (la case redevient le bloc seul) ; suivi des modifications allumé, le paragraphe est une insertion suggérée et le curseur reste dedans (la bibliothèque le ramenait dans la case d’en dessous)',
    run: async (h) => {
      const results = {};
      await seed(h);
      Editor.setHTML(tableWith(2));
      await h.sleep(700);
      const point = pointAround('right');
      clickPoint(point.x, point.y);
      await h.sleep(60);
      results.added = around().kids;
      ed().commands.undo();
      await h.sleep(40);
      results.undone = around().kids;
      ed().commands.redo();
      await h.sleep(40);
      results.redone = around().kids;
      await seed(h);
      Editor.setHTML(tableWith(2));
      await h.sleep(80);
      Editor.setTrackChanges(true);
      try {
        await h.sleep(300);
        const again = pointAround('right');
        clickPoint(again.x, again.y);
        await h.sleep(60);
        const tracked = around();
        await h.typeText('suite');
        results.tracked = Object.assign({ suggested: /<ins [^>]*><p>(<ins [^>]*>suite<\/ins>)?<\/p><\/ins>/.test(Editor.getHTML()), typedInside: /<ins [^>]*><p><ins [^>]*>suite<\/ins><\/p><\/ins>/.test(Editor.getHTML()) }, tracked);
      } finally { Editor.setTrackChanges(false); }
      const pass = results.added === 'conditionalText,paragraph' && results.undone === 'conditionalText' && results.redone === 'conditionalText,paragraph'
        && results.tracked.kids === 'conditionalText,paragraph' && results.tracked.suggested && results.tracked.typedInside;
      return { pass, notes: JSON.stringify(results) };
    },
  });

  // === Lecture, aperçu d'export, PDF et Word ===
  function closeReader() {
    document.getElementById('reader-container').style.display = '';
    document.getElementById('editor-container').style.display = '';
  }
  const textsOf = nodes => Array.from(nodes).map(n => n.textContent.trim());
  const framesIn = root => root.querySelectorAll('.conditional-text, .conditional-text-tag, [data-condition]:not(.var-badge)').length;

  cases.push({
    id: 'condtext_reader_true_condition_unwraps_the_block_false_removes_it_without_blank_line',
    description: 'Lecture et aperçu d’export : condition remplie, le cadre disparaît et le texte reste tel quel, sans rien ajouter autour ; non remplie, le bloc et tout son contenu disparaissent sans laisser de ligne vide',
    run: async (h) => {
      try {
        await seed(h);
        const html = '<p>Avant</p>' + block('<p>Urgent</p><p>Suite</p>', COND_URGENT) + block('<p>Normal</p>', COND_NORMAL) + '<p>Après</p>';
        const reader1 = await renderReader(html);
        const read1 = { shape: shape(reader1), frames: framesIn(reader1) };
        const prev1 = await previewHtml(html);
        await setRecord(h, RECORD_2);
        const reader2 = await renderReader(html);
        const read2 = { shape: shape(reader2), frames: framesIn(reader2) };
        const prev2 = await previewHtml(html);
        const pass = read1.shape === 'p:Avant | p:Urgent | p:Suite | p:Après' && read1.frames === 0 && shape(prev1) === read1.shape && framesIn(prev1) === 0
          && read2.shape === 'p:Avant | p:Normal | p:Après' && read2.frames === 0 && shape(prev2) === read2.shape && framesIn(prev2) === 0;
        return { pass, notes: JSON.stringify({ read1, read2, prev1: shape(prev1), prev2: shape(prev2) }) };
      } finally { closeReader(); }
    },
  });

  cases.push({
    id: 'condtext_reader_nested_blocks_follow_their_own_condition_and_a_hidden_outer_hides_all',
    description: 'Blocs emboîtés : chacun suit sa condition ; un bloc extérieur masqué emporte les blocs qu’il contient, même dont la condition est remplie ; un bloc extérieur affiché laisse chaque bloc intérieur à son verdict',
    run: async (h) => {
      try {
        await seed(h);
        const html = block('<p>Dehors normal</p>' + block('<p>Dedans urgent</p>', COND_URGENT) + '<p>Fin normal</p>', COND_NORMAL)
          + block('<p>X</p>' + block('<p>Y normal</p>', COND_NORMAL) + block('<p>Z urgent</p>' + block('<p>Tout dedans libre</p>'), COND_URGENT), COND_URGENT);
        const read1 = shape(await renderReader(html));
        await setRecord(h, RECORD_2);
        const read2 = shape(await renderReader(html));
        const pass = read1 === 'p:X | p:Z urgent | p:Tout dedans libre' && read2 === 'p:Dehors normal | p:Fin normal';
        return { pass, notes: JSON.stringify({ read1, read2 }) };
      } finally { closeReader(); }
    },
  });

  cases.push({
    id: 'condtext_reader_block_without_condition_is_shown_and_an_unreadable_one_is_hidden_like_a_variable',
    description: 'Sans condition (ou sans règle complète) le bloc s’affiche toujours ; une condition illisible ou sur une colonne qui n’existe pas le masque, comme une bulle',
    run: async (h) => {
      try {
        await seed(h);
        const unknown = { mode: 'all', rules: [{ column: 'Inexistante', operator: '=', value: 'x' }] };
        const html = block('<p>Libre</p>') + block('<p>Sans règle</p>', { mode: 'all', rules: [] })
          + '<div class="conditional-text" data-condition="{pas du json"><p>Illisible</p></div>' + block('<p>Colonne inconnue</p>', unknown)
          + '<p>Bulle ' + badgeHtml('Titre', unknown) + '|</p>';
        const read = shape(await renderReader(html));
        const pass = read === 'p:Libre | p:Sans règle | p:Bulle |';
        return { pass, notes: JSON.stringify({ read }) };
      } finally { closeReader(); }
    },
  });

  cases.push({
    id: 'condtext_reader_variables_and_conditional_variables_inside_a_block',
    description: 'Un bloc contient des variables, y compris à condition : la valeur de chaque variable est écrite, une variable à condition non remplie disparaît, indépendamment de la condition du bloc',
    run: async (h) => {
      try {
        await seed(h);
        const html = block('<p>[' + badgeHtml('Titre') + '][' + badgeHtml('Titre', COND_URGENT) + '][' + badgeHtml('Titre', COND_NORMAL) + ']</p>', COND_URGENT)
          + block('<p>{' + badgeHtml('Titre') + '}</p>', COND_NORMAL)
          + block('<p>(' + badgeHtml('Statut', COND_NORMAL) + ')</p>' + block('<p>&lt;' + badgeHtml('Responsable') + '&gt;</p>'));
        const read1 = shape(await renderReader(html));
        await setRecord(h, RECORD_2);
        const read2 = shape(await renderReader(html));
        const pass = read1 === 'p:[Dossier A][Dossier A][] | p:() | p:<Dupont Jean>' && read2 === 'p:{Dossier B} | p:(Normal) | p:<Martin Anne>';
        return { pass, notes: JSON.stringify({ read1, read2 }) };
      } finally { closeReader(); }
    },
  });

  cases.push({
    id: 'condtext_reader_block_in_a_table_cell_a_list_item_and_a_column',
    description: 'Un bloc dans une case de tableau, un élément de liste ou une colonne de zone 2 colonnes : affiché, il se défait en place ; masqué, la case ou la colonne reste vide et le tableau, la liste, la zone gardent leur forme',
    run: async (h) => {
      try {
        await seed(h);
        const html = '<table><tbody><tr><td>' + block('<p>Case vraie</p>', COND_URGENT) + '</td><td>' + block('<p>Case fausse</p>', COND_NORMAL) + '</td></tr></tbody></table>'
          + '<ul><li><p>un</p>' + block('<p>sous-texte faux</p>', COND_NORMAL) + '</li><li><p>deux</p>' + block('<p>sous-texte vrai</p>', COND_URGENT) + '</li></ul>'
          + '<div class="two-columns-zone"><div class="two-columns-column">' + block('<p>Gauche fausse</p>', COND_NORMAL) + '</div><div class="two-columns-column"><p>Droite</p></div></div>';
        const reader = await renderReader(html);
        const cells = textsOf(reader.querySelectorAll('td'));
        const items = Array.from(reader.querySelectorAll('li')).map(li => li.textContent.trim());
        const columns = textsOf(reader.querySelectorAll('.two-columns-column'));
        const pass = JSON.stringify(cells) === JSON.stringify(['Case vraie', '']) && JSON.stringify(items) === JSON.stringify(['un', 'deuxsous-texte vrai'])
          && JSON.stringify(columns) === JSON.stringify(['', 'Droite']) && framesIn(reader) === 0;
        return { pass, notes: JSON.stringify({ cells, items, columns, frames: framesIn(reader) }) };
      } finally { closeReader(); }
    },
  });

  cases.push({
    id: 'condtext_block_and_callout_nest_in_either_order',
    description: 'Un encadré dans un bloc et un bloc dans un encadré : l’éditeur garde les deux emboîtements, la Lecture et l’aperçu défont le bloc vrai, retirent le bloc faux avec l’encadré qu’il contient, et un bloc faux dans un encadré ne retire que le bloc',
    run: async (h) => {
      try {
        await seed(h);
        const callout = inner => '<div class="callout">' + inner + '</div>';
        Editor.setHTML(block(callout('<p>Encadré dans un bloc vrai</p>'), COND_URGENT) + block(callout('<p>Encadré dans un bloc faux</p>'), COND_NORMAL)
          + callout('<p>Titre</p>' + block('<p>Bloc vrai dans l’encadré</p>', COND_URGENT) + block('<p>Bloc faux dans l’encadré</p>', COND_NORMAL)));
        await h.sleep(60);
        const nesting = [];
        ed().state.doc.descendants((node, pos) => {
          if (node.type.name === 'conditionalText' || node.type.name === 'callout') nesting.push(node.type.name + '>' + ed().state.doc.resolve(pos).parent.type.name);
        });
        const html = Editor.getHTML();
        const reader = await renderReader(html);
        const callouts = textsOf(reader.querySelectorAll('.callout'));
        const preview = await previewHtml(html);
        const previewCallouts = textsOf(preview.querySelectorAll('.callout'));
        const expected = ['Encadré dans un bloc vrai', 'TitreBloc vrai dans l’encadré'];
        const pass = JSON.stringify(nesting) === JSON.stringify(['conditionalText>doc', 'callout>conditionalText', 'conditionalText>doc', 'callout>conditionalText', 'callout>doc',
          'conditionalText>callout', 'conditionalText>callout'])
          && JSON.stringify(callouts) === JSON.stringify(expected) && JSON.stringify(previewCallouts) === JSON.stringify(expected)
          && framesIn(reader) === 0 && framesIn(preview) === 0;
        return { pass, notes: JSON.stringify({ nesting, callouts, previewCallouts, frames: framesIn(reader) + framesIn(preview) }) };
      } finally { closeReader(); }
    },
  });

  cases.push({
    id: 'condtext_reader_block_inside_a_repeated_row_reads_the_row_of_its_turn',
    description: 'Un bloc dans une ligne de tableau répétée (boucle sur une table liée) lit la ligne de son tour : une condition sur une colonne de la table parcourue n’affiche son texte que pour les lignes qui la remplissent',
    run: async (h) => {
      try {
        await seed(h);
        const loop = { repeat: 'row', table: 'CtLignes', empty: 'header' };
        const designation = `<span class="var-badge" data-table="CtLignes" data-column="Designation" data-key="CtLignes.Designation"${attr('data-loop', loop)} data-loop-repeat="row"></span>`;
        const bigQuantity = { mode: 'all', rules: [{ column: 'CtLignes.Qte', operator: '>', value: '5' }] };
        const html = '<table><tbody><tr><th><p>Désignation</p></th><th><p>Remarque</p></th></tr>'
          + '<tr><td><p>' + designation + '</p></td><td>' + block('<p>Gros volume</p>', bigQuantity) + '</td></tr></tbody></table>';
        const reader = await renderReader(html);
        const rows = Array.from(reader.querySelectorAll('tr')).map(tr => Array.from(tr.children).map(c => c.textContent.trim()).join(' | '));
        const pass = JSON.stringify(rows) === JSON.stringify(['Désignation | Remarque', 'Audit | ', 'Livret | Gros volume', 'Déplacement | ']) && framesIn(reader) === 0;
        return { pass, notes: JSON.stringify({ rows }) };
      } finally { closeReader(); }
    },
  });

  cases.push({
    id: 'condtext_condition_on_a_linked_table_column_holds_if_any_linked_row_does',
    description: 'Condition d’un bloc sur une colonne d’une table liée : remplie si une des lignes liées la remplit (même règle que pour une bulle), fausse pour une ligne sans ligne liée',
    run: async (h) => {
      try {
        await seed(h);
        const big = { mode: 'all', rules: [{ column: 'CtLignes.Qte', operator: '>', value: '10' }] };
        const huge = { mode: 'all', rules: [{ column: 'CtLignes.Qte', operator: '>', value: '100' }] };
        const html = block('<p>Gros</p>', big) + block('<p>Énorme</p>', huge) + '<p>Fin</p>';
        const read1 = shape(await renderReader(html));
        await setRecord(h, RECORD_2);
        const read2 = shape(await renderReader(html));
        const pass = read1 === 'p:Gros | p:Fin' && read2 === 'p:Fin';
        return { pass, notes: JSON.stringify({ read1, read2 }) };
      } finally { closeReader(); }
    },
  });

  cases.push({
    id: 'condtext_header_and_footer_blocks_are_resolved_in_reading_and_in_exports',
    description: 'Un bloc dans l’en-tête ou le pied de page se résout comme dans le corps : affichage en Lecture (aperçu A4) et zones préparées pour le PDF et le Word',
    run: async (h) => {
      try {
        await seed(h);
        h.setA4Preview(true);
        const hf = {
          enabled: true, differentFirstPage: false,
          header: { default: block('<p>En-tête urgent</p>', COND_URGENT) + block('<p>En-tête normal</p>', COND_NORMAL), first: '' },
          footer: { default: '<p>Pied</p>' + block('<p>Pied normal</p>', COND_NORMAL) + block('<p>Pied urgent</p>', COND_URGENT), first: '' },
        };
        await renderReader('<p>Corps</p>', hf);
        const header = document.querySelector('#reader-container .v2-page-edge-top');
        const headerText = header ? header.textContent.trim() : null;
        const headerFrames = header ? framesIn(header) : -1;
        const zones = await ExportCommon.resolveHeaderFooterVariables(hf, TABLE, GristAPI.getCurrentRecord());
        const box = document.createElement('div');
        box.innerHTML = zones.footer.default;
        const headerBox = document.createElement('div');
        headerBox.innerHTML = zones.header.default;
        const pass = headerText === 'En-tête urgent' && headerFrames === 0 && shape(box) === 'p:Pied | p:Pied urgent' && shape(headerBox) === 'p:En-tête urgent' && framesIn(box) === 0 && framesIn(headerBox) === 0;
        return { pass, notes: JSON.stringify({ headerText, headerFrames, footer: shape(box), header: shape(headerBox) }) };
      } finally { h.setA4Preview(false); closeReader(); }
    },
  });

  async function pdfText(h, blob) {
    await h.ensurePdfJsLoaded();
    const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
    let text = '';
    for (let n = 1; n <= pdf.numPages; n++) text += ' ' + (await (await pdf.getPage(n)).getTextContent()).items.map(it => it.str).join(' ');
    return text.replace(/\s+/g, ' ').trim();
  }
  async function docxBodyParagraphs(blob) {
    await ExportCommon.ensureJsZipLoaded();
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = new DOMParser().parseFromString(await zip.file('word/document.xml').async('string'), 'application/xml');
    return Array.from(xml.getElementsByTagName('w:p')).map(p => Array.from(p.getElementsByTagName('w:t')).map(t => t.textContent).join(''));
  }
  cases.push({
    id: 'condtext_pdf_and_word_files_follow_the_block_condition_of_each_row',
    description: 'Les vrais fichiers : le PDF et le Word d’une ligne ne contiennent que les blocs dont la condition est remplie pour cette ligne, sans cadre, sans paragraphe vide à la place d’un bloc masqué, case de tableau comprise (Word : une case vide garde son paragraphe)',
    run: async (h) => {
      try {
        await seed(h);
        const html = '<p>Début</p>' + block('<p>Bloc urgent</p>', COND_URGENT) + block('<p>Bloc normal</p>', COND_NORMAL)
          + '<table><tbody><tr><td>' + block('<p>Case urgente</p>', COND_URGENT) + '</td><td>' + block('<p>Case normale</p>', COND_NORMAL) + '</td></tr></tbody></table><p>Fin</p>';
        await PdfExport.ensurePdfLibsLoaded();
        await DocxExport.ensureDocxLibLoaded();
        const out = {};
        for (const [key, record] of [['urgent', RECORD_1], ['normal', RECORD_2]]) {
          out['pdf_' + key] = await pdfText(h, (await PdfExport.getNativePdfBlobForRecord(html, TABLE, record, '', NO_HF, undefined)).blob);
          out['docx_' + key] = await docxBodyParagraphs((await DocxExport.getDocxBlobForRecord(html, TABLE, record, '', NO_HF, null)).blob);
        }
        const nonEmpty = list => list.filter(t => t !== '');
        const pass = out.pdf_urgent === 'Début Bloc urgent Case urgente Fin' && out.pdf_normal === 'Début Bloc normal Case normale Fin'
          && JSON.stringify(nonEmpty(out.docx_urgent)) === JSON.stringify(['Début', 'Bloc urgent', 'Case urgente', 'Fin'])
          && JSON.stringify(nonEmpty(out.docx_normal)) === JSON.stringify(['Début', 'Bloc normal', 'Case normale', 'Fin'])
          && out.docx_urgent[0] === 'Début' && out.docx_urgent[1] === 'Bloc urgent' && out.docx_normal[1] === 'Bloc normal';
        return { pass, notes: JSON.stringify(out) };
      } finally { closeReader(); }
    },
  });

  cases.push({
    id: 'condtext_reading_keeps_comment_positions_of_the_text_in_a_shown_block',
    description: 'Commentaires en Lecture : le texte d’un bloc affiché garde ses repères de position (le texte retrouvé à ces positions est le bon), celui d’un bloc masqué disparaît avec lui',
    run: async (h) => {
      try {
        await seed(h);
        Editor.setHTML('<p>Avant</p>' + block('<p>Dedans visible</p>', COND_URGENT) + block('<p>Dedans masqué</p>', COND_NORMAL) + '<p>Après</p>');
        await h.sleep(80);
        const tagged = await Comments.buildReaderHtml();
        const reader = await renderReader(tagged);
        const marks = Array.from(reader.querySelectorAll('[data-pp-pos]')).map(span => {
          const raw = span.getAttribute('data-pp-pos');
          const pos = Number(raw.slice(raw.indexOf(':') + 1));
          return { text: span.textContent, found: ed().state.doc.textBetween(pos, pos + span.textContent.length) };
        });
        const pass = marks.length === 3 && marks.every(m => m.text === m.found) && marks.map(m => m.text).join('|') === 'Avant|Dedans visible|Après' && framesIn(reader) === 0;
        return { pass, notes: JSON.stringify({ marks, shape: shape(reader) }) };
      } finally { closeReader(); }
    },
  });

  // === Éditeur : géométrie, pagination, copier-coller, mode suivi ===
  const A4_HEIGHT_PX = 841.89 * 96 / 72;
  const sheetZoom = () => {
    const sheet = document.querySelector('#editor-container .v2-page-sheet');
    const z = sheet ? parseFloat(getComputedStyle(sheet).zoom) : NaN;
    return (isFinite(z) && z > 0) ? z : 1;
  };
  const layoutHeight = el => el.getBoundingClientRect().height / sheetZoom();
  function setPageContentHeight(contentPx) {
    const halfMm = (A4_HEIGHT_PX - contentPx) / 2 / PageLayout.MM_TO_PX;
    PageLayout.setMarginsMm({ top: halfMm, bottom: halfMm, left: PageLayout.DEFAULT_MARGIN_MM, right: PageLayout.DEFAULT_MARGIN_MM });
  }

  const layoutWidth = el => el.getBoundingClientRect().width / sheetZoom();
  const r1 = n => Math.round(n * 10) / 10;
  const LONG = 'Un texte assez long pour passer à la ligne dans le cadre, comme à la Lecture et à l’export. '.repeat(10).trim();

  // Un texte qui tient JUSTE sur une ligne dans la largeur d'un paragraphe hors bloc (une lettre de plus et il passe à la ligne) : « fits » et « over ». C'est là que
  // le moindre écart de largeur entre l'éditeur et l'export se verrait (un cadre ajusté au texte qui le ferait passer à la ligne un cran trop tôt).
  async function textsAroundOneLine(h) {
    const heightOf = async text => { Editor.setHTML('<p>' + text + '</p>'); await h.sleep(30); return layoutHeight(h.tiptap().querySelector('p')); };
    const oneLine = await heightOf('mot');
    const words = n => Array.from({ length: n }, (_, i) => ['mot', 'un', 'chat', 'très', 'a'][i % 5]).join(' ');
    let lo = 1, hi = 400;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (await heightOf(words(mid)) <= oneLine + 1) lo = mid; else hi = mid; }
    let letters = 0;
    while (letters < 40 && await heightOf(words(lo) + ' ' + 'x'.repeat(letters + 1)) <= oneLine + 1) letters++;
    return { oneLine, fits: words(lo) + ' ' + 'x'.repeat(letters), over: words(lo) + ' ' + 'x'.repeat(letters + 1) };
  }

  cases.push({
    id: 'condtext_frame_does_not_change_the_text_width_so_the_editor_wraps_like_the_export',
    description: 'Le bloc, même ajusté à son texte, ne change aucun retour à la ligne : un paragraphe dans un bloc, dans un bloc d’un bloc, passe à la ligne exactement là où le même paragraphe hors bloc (même position, même hauteur), pour un long texte, pour un texte qui tient juste sur une ligne et pour celui qui la dépasse d’une lettre',
    run: async (h) => {
      await seed(h);
      const { oneLine, fits, over } = await textsAroundOneLine(h);
      const results = {};
      for (const [name, text] of [['long', LONG], ['fits', fits], ['over', over]]) {
        Editor.setHTML('<p>' + text + '</p>' + block('<p>' + text + '</p>' + block('<p>' + text + '</p>', COND_URGENT)) + '<p>Fin</p>');
        await h.sleep(100);
        const paragraphs = Array.from(document.querySelectorAll('.tiptap p')).filter(p => p.textContent === text);
        results[name] = paragraphs.map(p => { const r = p.getBoundingClientRect(); const z = sheetZoom(); return { left: r1(r.left / z), width: r1(r.width / z), height: r1(r.height / z) }; });
      }
      const same = (a, b) => Math.abs(a.left - b.left) <= 0.5 && Math.abs(a.height - b.height) <= 0.5;
      const lines = (r, n) => Math.abs(r.height - n * oneLine) <= 1;
      const [lo, li, ld] = results.long, [fo, fi, fd] = results.fits, [oo, oi, od] = results.over;
      const pass = results.long.length === 3 && results.fits.length === 3 && results.over.length === 3
        && same(lo, li) && same(lo, ld) && Math.round(lo.height / oneLine) >= 3 && Math.abs(lo.width - li.width) <= 0.5 && Math.abs(lo.width - ld.width) <= 0.5 && lo.width > 100
        && same(fo, fi) && same(fo, fd) && lines(fo, 1) && lines(fi, 1) && lines(fd, 1) && fi.width <= fo.width + 0.5 && fd.width <= fo.width + 0.5
        && same(oo, oi) && same(oo, od) && lines(oo, 2) && lines(oi, 2) && lines(od, 2) && Math.abs(oo.width - oi.width) <= 0.5 && Math.abs(oo.width - od.width) <= 0.5;
      return { pass, notes: JSON.stringify({ oneLine, results }) };
    },
  });

  cases.push({
    id: 'condtext_block_is_small_by_default_and_grows_with_its_text_and_line_breaks',
    description: 'Un bloc de texte conditionnel est petit par défaut (vide : la largeur de son étiquette ; une valeur courte ne l’élargit pas) et son cadre s’agrandit à mesure qu’on y écrit : plus large avec le texte jusqu’à la largeur de la page, plus haut à chaque retour à la ligne',
    run: async (h) => {
      await seed(h);
      Editor.setHTML('<p>Dehors</p>' + block('<p></p>', COND_URGENT) + '<p>Fin</p>');
      await h.sleep(120);
      const pageWidth = layoutWidth(h.tiptap().querySelector('p'));
      const blockEl = () => h.tiptap().querySelector('.conditional-text');
      const sizes = () => ({ w: r1(layoutWidth(blockEl())), h: r1(layoutHeight(blockEl())), tag: r1(layoutWidth(blockEl().querySelector('.conditional-text-tag'))) });
      const typeAtEnd = async content => {
        const { pos, node } = blockNodes()[0];
        ed().chain().setTextSelection(pos + node.nodeSize - 2).insertContent(content).run();
        await h.sleep(60);
        return sizes();
      };
      const step = {};
      step.empty = sizes();
      step.value = await typeAtEnd('350 €');
      step.sentence = await typeAtEnd(' à régler avant la fin du mois, sans autre formalité, merci');
      step.wrapped = await typeAtEnd(' ' + LONG);
      // Les retours à la ligne : un paragraphe de plus à chaque fois, le cadre s'allonge d'autant et suit le plus large.
      Editor.setHTML('<p>Dehors</p>' + block('<p>Un</p>', COND_URGENT) + '<p>Fin</p>');
      await h.sleep(120);
      step.oneLine = sizes();
      ed().chain().setTextSelection(blockNodes()[0].pos + blockNodes()[0].node.nodeSize - 2).splitBlock().insertContent('Deux lignes plus longues que la première').run();
      await h.sleep(60);
      step.twoLines = sizes();
      ed().chain().splitBlock().insertContent('Trois').run();
      await h.sleep(60);
      step.threeLines = sizes();
      const tagInside = blockEl().querySelector('.conditional-text-tag').getBoundingClientRect().right <= blockEl().getBoundingClientRect().right + 0.5;
      const pass = step.empty.w <= pageWidth / 2 && Math.abs(step.empty.w - step.empty.tag) <= 1
        && Math.abs(step.value.w - step.empty.w) <= 1
        && step.sentence.w > step.value.w + 80 && step.sentence.w < pageWidth - 20
        && Math.abs(step.wrapped.w - pageWidth) <= 1 && step.wrapped.h > step.sentence.h + 20
        && step.oneLine.w <= pageWidth / 2
        && step.twoLines.h >= step.oneLine.h + 15 && step.twoLines.w > step.oneLine.w + 50 && step.twoLines.w < pageWidth - 20
        && step.threeLines.h >= step.twoLines.h + 15 && Math.abs(step.threeLines.w - step.twoLines.w) <= 1 && tagInside;
      return { pass, notes: JSON.stringify({ pageWidth: r1(pageWidth), step }) };
    },
  });

  cases.push({
    id: 'condtext_block_keeps_the_page_width_when_the_export_places_its_content_on_it',
    description: 'Un bloc ne s’ajuste à son texte que si l’export aligne ce texte de la même façon : texte centré, à droite ou justifié, image, tableau, ligne, code, encadré, zone 2 colonnes, saut de page, bloc emboîté qui en contient un, image flottante à gauche plus haut (bloc emboîté compris), ainsi que tableau, ligne, code, encadré, zone, saut de page et sommaire dans une citation, gardent toute la largeur de la page ; un texte à gauche, une liste, une citation, un titre et une image flottante à droite laissent le bloc petit',
    run: async (h) => {
      await seed(h);
      const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
      const img = extra => '<img class="editor-image" src="' + png + '" style="width: 120px"' + (extra || '') + '>';
      const fixtures = [
        ['texte centré', 'full', block('<p style="text-align: center">Centré</p>', COND_URGENT)],
        ['texte à droite', 'full', block('<p style="text-align: right">À droite</p>', COND_URGENT)],
        ['texte justifié', 'full', block('<p style="text-align: justify">Justifié</p>', COND_URGENT)],
        ['titre centré dans une liste de blocs', 'full', block('<p>Un</p><h2 style="text-align: center">Titre</h2>', COND_URGENT)],
        ['image', 'full', block('<p>Texte ' + img() + '</p>', COND_URGENT)],
        ['tableau', 'full', block('<table><tbody><tr><td><p>A</p></td><td><p>B</p></td></tr></tbody></table>', COND_URGENT)],
        ['ligne', 'full', block('<p>Texte</p><hr>', COND_URGENT)],
        ['code', 'full', block('<pre><code>code</code></pre>', COND_URGENT)],
        ['encadré', 'full', block('<div class="callout" data-color="blue" data-icon="info"><p>Encadré</p></div>', COND_URGENT)],
        ['zone 2 colonnes', 'full', block('<div class="two-columns-zone" style="--layout-left: 50%"><div class="two-columns-column"><p>G</p></div><div class="two-columns-column"><p>D</p></div></div>', COND_URGENT)],
        ['saut de page', 'full', block('<p>Avant</p><div class="page-break-marker" contenteditable="false">Saut de page</div><p>Après</p>', COND_URGENT)],
        ['sommaire (un bloc que la liste des enfants permis ne connaît pas)', 'full', block('<div class="toc-marker">Sommaire</div>', COND_URGENT)],
        ['liste avec une image', 'full', block('<ul><li><p>Un ' + img() + '</p></li></ul>', COND_URGENT)],
        ['bloc emboîté avec une image', 'full', block('<p>Dedans</p>' + block('<p>Tout ' + img() + '</p>', COND_URGENT))],
        ['texte à gauche (explicite)', 'small', block('<p style="text-align: left">À gauche</p>', COND_URGENT)],
        ['titre', 'small', block('<h2>Titre court</h2>', COND_URGENT)],
        ['liste', 'small', block('<ul><li><p>Un</p></li><li><p>Deux</p></li></ul>', COND_URGENT)],
        ['citation', 'small', block('<blockquote><p>Citation</p></blockquote>', COND_URGENT)],
        ['bloc emboîté', 'small', block('<p>Dedans</p>' + block('<p>Tout dedans</p>', COND_URGENT))],
        ['retour à la ligne dans le paragraphe', 'small', block('<p>Ligne un<br>Ligne deux un peu plus longue</p>', COND_URGENT)],
      ];
      const floating = side => '<p>' + img(' data-align="' + side + '"') + ' Logo flottant, puis du texte qui coule autour de lui sur plusieurs lignes pour que l’image soit encore là.</p>';
      fixtures.push(['après une image flottante à gauche', 'full', floating('left') + block('<p>Court</p>', COND_URGENT)]);
      fixtures.push(['après une image flottante à droite', 'small', floating('right') + block('<p>Court</p>', COND_URGENT)]);
      // Le bloc intérieur (2e dans l'ordre du document), à un autre niveau que l'image flottante : lui aussi garde toute la largeur.
      fixtures.push(['bloc emboîté après une image flottante à gauche (le bloc intérieur)', 'full', floating('left') + block('<p>Dedans</p>' + block('<p>Tout dedans</p>', COND_URGENT)), 1]);
      // Un bloc de contenu dans une citation (le bloc n'a alors pour enfant direct que la citation) : il garde lui aussi toute la largeur.
      const deeper = [['tableau', '<table><tbody><tr><td><p>A</p></td></tr></tbody></table>', 'table'], ['ligne', '<hr>', 'hr'], ['code', '<pre><code>code</code></pre>', 'pre'],
        ['encadré', '<div class="callout" data-color="blue" data-icon="info"><p>Encadré</p></div>', '.callout'],
        ['zone 2 colonnes', '<div class="two-columns-zone" style="--layout-left: 50%"><div class="two-columns-column"><p>G</p></div><div class="two-columns-column"><p>D</p></div></div>', '.two-columns-zone-outer'],
        ['saut de page', '<div class="page-break-marker" contenteditable="false">Saut de page</div>', '.page-break-marker'], ['sommaire', '<div class="toc-marker">Sommaire</div>', '.toc-marker']];
      deeper.forEach(([name, html, selector]) => fixtures.push([name + ' dans une citation', 'full', block('<blockquote><p>Avant</p>' + html + '</blockquote>', COND_URGENT), 0, 'blockquote ' + selector]));
      const rows = [];
      for (const [name, expected, html, index, mustContain] of fixtures) {
        Editor.setHTML('<p>Dehors</p>' + html + '<p>Fin</p>');
        await h.sleep(90);
        const outside = layoutWidth(h.tiptap().querySelector('p'));
        const target = h.tiptap().querySelectorAll('.conditional-text')[index || 0];
        const width = layoutWidth(target);
        const kept = !mustContain || !!target.querySelector(mustContain);
        const ok = kept && (expected === 'full' ? Math.abs(width - outside) <= 0.5 : width < outside / 2);
        rows.push({ name, expected, width: r1(width), outside: r1(outside), kept, ok });
      }
      return { pass: rows.every(r => r.ok), notes: rows.filter(r => !r.ok).length ? JSON.stringify(rows.filter(r => !r.ok)) : rows.length + ' contenus, tous comme prévu' };
    },
  });

  cases.push({
    id: 'condtext_click_in_the_text_of_a_selected_block_puts_the_caret_there',
    description: 'Un clic dans le texte d’un bloc resté sélectionné y pose le curseur (le bloc sélectionné est déplaçable à la souris : ProseMirror gardait sa sélection, et seule la marge vide à droite de la ligne y échappait, qui n’existe plus avec le cadre qui épouse le texte) ; une bulle ou l’étiquette gardent leur propre clic, et sans bloc sélectionné le clic ne change rien',
    run: async (h) => {
      await seed(h);
      Editor.setHTML('<p>Avant</p>' + block('<p>Texte réservé aux dossiers urgents ' + badgeHtml('Titre') + '</p>', COND_URGENT) + '<p>Après</p>');
      await h.sleep(120);
      const paragraph = () => document.querySelector('.tiptap .conditional-text p');
      const clickAt = (target, x, y) => target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }));
      const state = () => { const sel = ed().state.selection; return { node: sel.node ? sel.node.type.name : null, empty: sel.empty, text: sel.$from.parent.textContent.slice(0, 14), offset: sel.$from.parentOffset }; };
      const middle = () => { const r = paragraph().getBoundingClientRect(); return { x: r.left + 60, y: r.top + r.height / 2 }; };
      const results = {};
      // 1) Bloc sélectionné, clic au milieu du texte : le curseur y est, le bloc n'est plus sélectionné.
      ed().commands.setNodeSelection(blockNodes()[0].pos);
      await h.sleep(60);
      const m = middle();
      clickAt(paragraph(), m.x, m.y);
      await h.sleep(60);
      results.textClick = Object.assign(state(), { selectedClass: !!document.querySelector('.conditional-text-selected') });
      // 2) Bloc sélectionné, clic sur la bulle puis sur l'étiquette : la sélection n'est pas touchée (chacune a son propre clic).
      ed().commands.setNodeSelection(blockNodes()[0].pos);
      await h.sleep(60);
      const badge = document.querySelector('.tiptap .conditional-text .var-badge').getBoundingClientRect();
      clickAt(document.querySelector('.tiptap .conditional-text .var-badge'), badge.left + badge.width / 2, badge.top + badge.height / 2);
      await h.sleep(40);
      results.badgeClick = state();
      const tag = document.querySelector('.tiptap .conditional-text-tag').getBoundingClientRect();
      clickAt(document.querySelector('.tiptap .conditional-text-tag'), tag.left + tag.width / 2, tag.top + tag.height / 2);
      await h.sleep(40);
      results.tagClick = state();
      // 3) Bloc non sélectionné (curseur dans « Avant »), même clic dans son texte : rien ne bouge, c'est ProseMirror qui s'en charge.
      ed().commands.setTextSelection(3);
      await h.sleep(60);
      const m2 = middle();
      clickAt(paragraph(), m2.x, m2.y);
      await h.sleep(40);
      results.unselectedClick = state();
      const pass = results.textClick.node === null && results.textClick.empty && /^Texte réservé/.test(results.textClick.text) && results.textClick.offset > 3 && results.textClick.offset < 30 && !results.textClick.selectedClass
        && results.badgeClick.node === 'conditionalText' && results.tagClick.node === 'conditionalText'
        && results.unselectedClick.node === null && /^Avant/.test(results.unselectedClick.text) && results.unselectedClick.offset === 2;
      return { pass, notes: JSON.stringify(results) };
    },
  });

  cases.push({
    id: 'condtext_editor_pagination_keeps_a_long_block_on_its_page_like_a_list_or_a_table',
    description: 'Pagination de l’aperçu A4 : un bloc long qui déborde de peu reste sur sa page (son texte coule d’une page à l’autre à l’export), un bloc dont moins de la moitié tient passe en entier à la page suivante',
    run: async (h) => {
      const overshoot = async (px, factor) => {
        await h.resetEditor();
        h.setA4Preview(true);
        PageLayout.setMarginsMm(null);
        Editor.setHTML('<p>Titre du document</p><p></p>' + block(Array.from({ length: 38 }, (_, i) => '<p>Ligne ' + i + ' du bloc conditionnel</p>').join('')));
        await h.sleep(500);
        const kids = () => Array.from(h.tiptap().children);
        const target = kids().find(k => k.classList.contains('conditional-text'));
        const before = kids().slice(0, kids().indexOf(target)).reduce((sum, k) => sum + layoutHeight(k), 0);
        const blockPx = layoutHeight(target);
        setPageContentHeight(before + blockPx - (factor ? blockPx * factor : px));
        Editor.refreshPaginationPreview();
        await h.sleep(350);
        const top = target.getBoundingClientRect().top;
        const bands = Array.from(document.querySelectorAll('#editor-container .v2-page-band'));
        return { blockPx, bandsAbove: bands.filter(b => b.getBoundingClientRect().top < top).length };
      };
      try {
        const small = await overshoot(30, 0);
        const large = await overshoot(0, 0.7);
        const pass = small.bandsAbove === 0 && small.blockPx > 300 && large.bandsAbove === 1;
        return { pass, notes: JSON.stringify({ small, large }) };
      } finally { PageLayout.setMarginsMm(null); h.setA4Preview(false); }
    },
  });

  cases.push({
    id: 'condtext_copy_and_paste_of_a_block_keeps_its_condition_and_content',
    description: 'Copier un bloc sélectionné par son étiquette et le coller ailleurs recrée le bloc avec sa condition, ses variables et ses blocs emboîtés',
    run: async (h) => {
      await seed(h);
      const source = block('<p>Dossier ' + badgeHtml('Titre') + '</p>' + block('<p>Intérieur</p>', COND_NORMAL), COND_URGENT);
      Editor.setHTML(source + '<p>Suite</p><p></p>');
      await h.sleep(80);
      await clickTag(h, 0);
      const { dom } = ed().view.serializeForClipboard(ed().state.selection.content());
      const copied = dom.innerHTML;
      const last = ed().state.doc.content.size - 1;
      ed().commands.setTextSelection(last);
      ed().view.focus();
      ed().view.pasteHTML(copied);
      await h.sleep(120);
      const nodes = blockNodes();
      const conditions = nodes.map(n => JSON.stringify(n.node.attrs.condition));
      const pass = nodes.length === 4 && conditions[0] === JSON.stringify(COND_URGENT) && conditions[1] === JSON.stringify(COND_NORMAL)
        && conditions[2] === JSON.stringify(COND_URGENT) && conditions[3] === JSON.stringify(COND_NORMAL)
        && Editor.getHTML().split('data-key="CtDossiers.Titre"').length === 3;
      return { pass, notes: JSON.stringify({ count: nodes.length, conditions, copied: copied.slice(0, 200), html: Editor.getHTML() }) };
    },
  });

  cases.push({
    id: 'condtext_suggest_mode_wrap_is_tracked_and_accepting_all_gives_the_block',
    description: 'En mode suivi, entourer un texte d’un bloc se suit (ancien texte barré, bloc inséré) et « Tout accepter » rend exactement le document avec le bloc',
    run: async (h) => {
      await seed(h);
      const ed0 = ed();
      let suggest = false;
      try {
        ed0.commands.loadTrackedDocument('<p>Alpha</p><p>Beta gamma</p><p>Delta</p>');
        ed0.commands.toggleSuggestMode();
        suggest = true;
        await h.sleep(60);
        selectText('gamma');
        const started = ConditionalText.startFromSelection(ed0);
        await h.sleep(100);
        const picked = await pickEntry(h);
        const tracked = Editor.getHTML();
        ed0.commands.acceptAllSuggestionsChunked();
        await h.sleep(120);
        const accepted = Editor.getHTML();
        const pass = started && picked && /<ins|<del/.test(tracked) && accepted === '<p>Alpha</p>' + block('<p>Beta gamma</p>') + '<p>Delta</p>';
        return { pass, notes: JSON.stringify({ started, picked, tracked: tracked.slice(0, 400), accepted }) };
      } finally { if (suggest) ed0.commands.toggleSuggestMode(); }
    },
  });

  // === « Défaire le bloc » (fenêtre de condition ; demande d'Antoine du 2026-10-01 : le texte reste, le cadre disparaît) ===
  // La forme d'un document en types de nœuds, sans le texte : « tableCell(paragraph) ».
  function outline(node) {
    const children = Array.from({ length: node.childCount }, (_, i) => node.child(i)).filter(child => !child.isText).map(outline);
    return children.length ? node.type.name + '(' + children.join(',') + ')' : node.type.name;
  }
  const afterFirstParagraph = html => html.slice(html.indexOf('</p>') + 4);

  cases.push({
    id: 'condtext_window_unwrap_button_keeps_the_text_drops_the_frame_and_one_undo_brings_it_back',
    description: '« Défaire le bloc » (à côté de « Retirer la condition », avec une info-bulle) : le cadre et la condition disparaissent, tout le texte reste à sa place - les blocs emboîtés gardent leur condition -, la fenêtre se ferme, le curseur est au début du texte libéré, et un Annuler rend le bloc avec sa condition',
    run: async (h) => {
      await seed(h);
      const inner = block('<p>Intérieur</p>', COND_NORMAL);
      const original = '<p>Avant</p>' + block('<p>Texte 1</p><ul><li><p>Item</p></li></ul>' + inner, COND_URGENT) + '<p>Après</p>';
      Editor.setHTML(original);
      // Plus de 500 ms avant la modification : l'historique la groupe sinon avec le chargement du document (un seul « Annuler » reviendrait avant lui).
      await h.sleep(650);
      const modal = await openBlockWindow(h, 0);
      const button = unwrapButton(modal);
      const opened = { footer: footerLabels(modal), title: button && button.title, firstDanger: modal.querySelector('.var-modal-danger').textContent };
      if (!button) return { pass: false, notes: JSON.stringify({ opened }) };
      button.click();
      await h.sleep(100);
      const selection = ed().state.selection;
      const after = {
        html: Editor.getHTML(), closed: !VariableCondition.isOpen() && !visible(conditionModal()), blocks: blockNodes().length, tags: tags().length,
        caret: selection.empty && selection.toJSON().type === 'text' && selection.$from.parent.textContent === 'Texte 1' && selection.$from.parentOffset === 0,
        focus: !!document.activeElement && !!document.activeElement.closest('.tiptap'), barHidden: !visible(toolbar()),
      };
      await h.clickButton('v2-btn-undo');
      await h.sleep(120);
      const undone = { html: Editor.getHTML(), condition: blockNodes()[0] && blockNodes()[0].node.attrs.condition };
      await h.clickButton('v2-btn-redo');
      await h.sleep(120);
      const redone = Editor.getHTML();
      const pass = JSON.stringify(opened.footer) === JSON.stringify([I18n.t('varCond.remove'), I18n.t('varCond.unwrapBlock'), I18n.t('varCond.toValue'), I18n.t('common.cancel'), I18n.t('common.save')])
        && opened.firstDanger === I18n.t('varCond.remove') && opened.title === I18n.t('varCond.unwrapBlockTitle')
        && after.html === '<p>Avant</p><p>Texte 1</p><ul><li><p>Item</p></li></ul>' + inner + '<p>Après</p>' && after.closed && after.blocks === 1 && after.tags === 1 && after.caret && after.focus && after.barHidden
        && undone.html === original && JSON.stringify(undone.condition) === JSON.stringify(COND_URGENT) && redone === after.html;
      return { pass, notes: JSON.stringify({ opened, after, undone, redone }) };
    },
  });

  cases.push({
    id: 'condtext_window_unwrap_button_is_only_for_blocks_and_needs_no_condition',
    description: 'La fenêtre d’une bulle n’a pas « Défaire le bloc » (ses boutons ne bougent pas) ; celle d’un bloc sans condition l’a, sans « Retirer la condition » ; défaire un bloc emboîté laisse le bloc qui l’entoure, puis défaire celui-ci ne laisse que le texte',
    run: async (h) => {
      await seed(h);
      Editor.setHTML('<p>Dossier ' + badgeHtml('Titre', COND_URGENT) + '</p>' + block('<p>Un</p>' + block('<p>Deux</p>')) + '<p>Fin</p>');
      await h.sleep(80);
      await selectBadge(h, 'Titre');
      pressToolbarButton('var-condition');
      await h.sleep(80);
      let modal = conditionModal();
      const forBadge = { footer: footerLabels(modal), hidden: unwrapButton(modal).hidden };
      cancelWindow(modal);
      await h.sleep(40);
      modal = await openBlockWindow(h, 1);
      const forInner = { footer: footerLabels(modal), removeHidden: modal.querySelector('.var-modal-danger').hidden, unwrapHidden: unwrapButton(modal).hidden };
      unwrapButton(modal).click();
      await h.sleep(100);
      const afterInner = afterFirstParagraph(Editor.getHTML());
      modal = await openBlockWindow(h, 0);
      unwrapButton(modal).click();
      await h.sleep(100);
      const afterOuter = afterFirstParagraph(Editor.getHTML());
      const pass = JSON.stringify(forBadge.footer) === JSON.stringify([I18n.t('varCond.remove'), I18n.t('common.cancel'), I18n.t('common.save')]) && forBadge.hidden === true
        && JSON.stringify(forInner.footer) === JSON.stringify([I18n.t('varCond.unwrapBlock'), I18n.t('varCond.toValue'), I18n.t('common.cancel'), I18n.t('common.save')]) && forInner.removeHidden === true && forInner.unwrapHidden === false
        && afterInner === block('<p>Un</p><p>Deux</p>') + '<p>Fin</p>' && afterOuter === '<p>Un</p><p>Deux</p><p>Fin</p>' && blockNodes().length === 0;
      return { pass, notes: JSON.stringify({ forBadge, forInner, afterInner, afterOuter }) };
    },
  });

  cases.push({
    id: 'condtext_unwrap_works_in_a_list_item_a_table_cell_a_column_and_a_callout',
    description: 'Défaire un bloc posé dans un élément de liste, une case de tableau, une colonne ou un encadré : tous ses blocs prennent sa place, rien du texte n’est perdu ni déplacé',
    run: async (h) => {
      await seed(h);
      Editor.setHTML('<ul><li><p>un</p>' + block('<p>Dans la liste</p><p>Suite</p>', COND_URGENT) + '</li></ul>'
        + '<table><tbody><tr><td>' + block('<p>Dans la case</p>', COND_NORMAL) + '</td><td><p>x</p></td></tr></tbody></table>'
        + '<div class="two-columns-zone"><div class="two-columns-column">' + block('<p>Dans la colonne</p>') + '</div><div class="two-columns-column"><p>Droite</p></div></div>'
        + '<div class="callout"><p>Titre</p>' + block('<p>Dans l’encadré</p><ul><li><p>puce</p></li></ul>', COND_URGENT) + '</div>');
      await h.sleep(80);
      const textBefore = ed().state.doc.textContent;
      const count = blockNodes().length;
      const outcomes = [];
      let guard = 0;
      while (blockNodes().length && guard++ < 10) outcomes.push(ConditionalText.unwrap(ed(), blockNodes()[0].pos));
      await h.sleep(60);
      const shapes = [];
      ed().state.doc.descendants(node => { if (['listItem', 'tableCell', 'twoColumnsColumn', 'callout'].indexOf(node.type.name) !== -1) shapes.push(outline(node)); });
      const pass = count === 4 && outcomes.length === 4 && outcomes.every(Boolean) && blockNodes().length === 0 && ed().state.doc.textContent === textBefore
        && JSON.stringify(shapes) === JSON.stringify(['listItem(paragraph,paragraph,paragraph)', 'tableCell(paragraph)', 'tableCell(paragraph)', 'twoColumnsColumn(paragraph)', 'twoColumnsColumn(paragraph)',
          'callout(paragraph,paragraph,bulletList(listItem(paragraph)))', 'listItem(paragraph)']);
      return { pass, notes: JSON.stringify({ count, outcomes, shapes, textBefore, textAfter: ed().state.doc.textContent }) };
    },
  });

  cases.push({
    id: 'condtext_unwrap_does_nothing_and_warns_when_the_block_is_gone',
    description: 'Si le bloc a disparu ou changé de place pendant que la fenêtre est ouverte, « Défaire le bloc » ne touche à rien : l’alerte le dit et la fenêtre se ferme ; la fonction rend faux sur une position qui ne porte pas un bloc',
    run: async (h) => {
      await seed(h);
      const html = '<p>Avant</p>' + block('<p>Texte</p>', COND_URGENT) + '<p>Après</p>';
      Editor.setHTML(html);
      await h.sleep(80);
      const refusals = [ConditionalText.unwrap(ed(), 0), ConditionalText.unwrap(ed(), ed().state.doc.content.size), ConditionalText.unwrap(ed(), 3)];
      const unchanged = Editor.getHTML() === html;
      const realAlert = window.alert;
      const alerts = [];
      window.alert = message => { alerts.push(String(message)); };
      let outcome;
      try {
        const modal = await openBlockWindow(h, 0);
        // Le bloc disparaît pendant que la fenêtre est ouverte (elle garde sa position d'ouverture).
        const found = blockNodes()[0];
        ed().view.dispatch(ed().state.tr.delete(found.pos, found.pos + found.node.nodeSize));
        unwrapButton(modal).click();
        await h.sleep(100);
        outcome = { html: Editor.getHTML(), closed: !VariableCondition.isOpen() && !visible(modal) };
      } finally { window.alert = realAlert; }
      const pass = refusals.every(r => r === false) && unchanged && alerts.length === 1 && alerts[0] === I18n.t('varCond.unwrapLostBlock')
        && alerts[0] === 'Le bloc de texte a été déplacé ou supprimé pendant l’édition : il n’a pas été défait.'
        && outcome.html === '<p>Avant</p><p>Après</p>' && outcome.closed;
      return { pass, notes: JSON.stringify({ refusals, unchanged, alerts, outcome }) };
    },
  });

  cases.push({
    id: 'condtext_suggest_mode_unwrap_is_tracked_accepting_gives_the_text_alone_and_refusing_the_block',
    description: 'En mode suivi, défaire un bloc se suit (bloc entier barré, texte inséré) : « Tout accepter » rend le document sans le bloc, sans cadre vide laissé derrière, et « Tout refuser » rend le bloc avec sa condition',
    run: async (h) => {
      await seed(h);
      const ed0 = ed();
      const original = '<p>Alpha</p>' + block('<p>Beta</p><p>Gamma</p>', COND_URGENT) + '<p>Delta</p>';
      const results = {};
      let suggest = false;
      try {
        for (const verdict of ['accept', 'reject']) {
          ed0.commands.loadTrackedDocument(original);
          if (!suggest) { ed0.commands.toggleSuggestMode(); suggest = true; }
          await h.sleep(80);
          const done = ConditionalText.unwrap(ed0, blockNodes()[0].pos);
          await h.sleep(80);
          const tracked = Editor.getHTML();
          if (verdict === 'accept') ed0.commands.acceptAllSuggestionsChunked(); else ed0.commands.rejectAllSuggestionsChunked();
          await h.sleep(150);
          results[verdict] = { done, struck: /<del[^>]*><div class="conditional-text"/.test(tracked), inserted: /<ins[^>]*><p>Beta<\/p><p>Gamma<\/p><\/ins>/.test(tracked), html: Editor.getHTML() };
        }
      } finally { if (suggest) ed0.commands.toggleSuggestMode(); }
      const pass = results.accept.done && results.accept.struck && results.accept.inserted && results.accept.html === '<p>Alpha</p><p>Beta</p><p>Gamma</p><p>Delta</p>'
        && results.reject.done && results.reject.html === original;
      return { pass, notes: JSON.stringify(results) };
    },
  });

  // L'AUTRE colonne d'une règle (bouton « autre colonne » du champ Valeur), choisie comme une personne dans son champ avec recherche.
  async function pickOtherColumn(h, row, name) {
    const wrap = row.querySelector('.macro-rule-value-slot .macro-rule-column-wrap');
    wrap.querySelector('.ss-trigger').click();
    await h.sleep(30);
    const input = wrap.querySelector('.ss-panel .ss-input');
    setInput(input, name);
    await h.sleep(10);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await h.sleep(40);
  }

  // === Une règle qui compare à une autre colonne : la fenêtre est celle des bulles, avec le même bouton (demande d'Antoine, 2026-10-08) ===
  cases.push({
    id: 'condtext_condition_window_compares_with_another_column_and_the_reader_follows',
    description: 'La fenêtre d’un bloc a le bouton « autre colonne » des bulles : Montant = Paye (autre colonne) s’enregistre sur le bloc (étiquette « Si Montant = {Paye} »), la Lecture et l’aperçu d’export gardent le texte pour la ligne où les deux colonnes s’accordent et retirent le bloc pour l’autre',
    run: async (h) => {
      try {
        await seed(h);
        const stub = window.__gristStub;
        stub.setVariables(TABLE, { Titre: 'Text', Statut: 'Text', Responsable: 'Ref:CtAnnuaire', Montant: 'Numeric', Paye: 'Numeric' });
        stub.setRows(TABLE, [
          { id: 1, Titre: 'Dossier A', Statut: 'Urgent', Responsable: 7, Montant: 1200, Paye: 1200 },
          { id: 2, Titre: 'Dossier B', Statut: 'Normal', Responsable: 8, Montant: 50, Paye: 20 },
        ]);
        await GristAPI.refreshSchema();
        const rows = [Object.assign({}, RECORD_1, { Paye: 1200 }), Object.assign({}, RECORD_2, { Paye: 20 })];
        await setRecord(h, rows[0]);
        Editor.setHTML('<p>Avant</p>' + block('<p>Texte</p>') + '<p>Après</p>');
        await h.sleep(80);
        const modal = await openBlockWindow(h);
        const row = modal.querySelector('.macro-rule-row');
        await pickColumn(h, row, 'Montant');
        const toggle = row.querySelector('.macro-rule-compare');
        if (!toggle) { cancelWindow(modal); return { pass: false, notes: 'bouton « autre colonne » absent de la fenêtre du bloc' }; }
        toggle.click();
        await h.sleep(40);
        await pickOtherColumn(h, row, 'Paye');
        await h.sleep(700);
        const debug = Array.from(modal.querySelectorAll('.var-condition-debug-line')).map(l => l.textContent);
        modal.querySelector('.var-modal-actions .var-modal-primary').click();
        await h.sleep(80);
        const saved = blockNodes()[0].node.attrs.condition;
        const label = tags()[0].textContent;
        const html = Editor.getHTML();
        const read1 = shape(await renderReader(html));
        const prev1 = shape(await previewHtml(html));
        await setRecord(h, rows[1]);
        const read2 = shape(await renderReader(html));
        const prev2 = shape(await previewHtml(html));
        const pass = debug[0] === I18n.t('varCond.debug.currentMetBlock', { id: 1 })
          && JSON.stringify(saved) === JSON.stringify({ mode: 'all', rules: [{ column: 'Montant', operator: '=', value: '', valueColumn: 'Paye' }] }) && label === 'Si Montant = {Paye}'
          && read1 === 'p:Avant | p:Texte | p:Après' && prev1 === read1 && read2 === 'p:Avant | p:Après' && prev2 === read2;
        return { pass, notes: JSON.stringify({ debug, saved, label, read1, prev1, read2, prev2 }) };
      } finally { document.getElementById('reader-container').style.display = ''; document.getElementById('editor-container').style.display = ''; }
    },
  });

  // === Le sinon d'un bloc (carte « Ajouter aussi un « sinon » aux blocs de texte conditionnels ? », réponse « Oui, aux blocs » d'Antoine, 2026-10-14) ===
  // Comme le sinon d'une valeur (suite condValue) : un second texte, écrit à la place du bloc quand sa condition n'est pas remplie - une ligne, un paragraphe -, en texte brut.
  // Attribut `otherwise` du nœud, `data-otherwise` dans le HTML ; ligne « Sinon afficher » de la fenêtre de condition (js/variable-condition.js, un champ de plusieurs lignes) ;
  // lu par ConditionalText.resolve.
  const areaOf = modal => modal.querySelector('#var-condition-otherwise-area');
  const nodeAt = type => { let found = -1; ed().state.doc.descendants((node, pos) => { if (found < 0 && node.type.name === type) found = pos; }); return found; };
  const firstBlock = () => blockNodes()[0].node;
  const stripConditions = html => html.replace(/ data-condition="[^"]*"/g, ' data-condition=…');
  const debugLines = modal => Array.from(modal.querySelectorAll('.var-condition-debug-line')).filter(l => !l.hidden).map(l => l.textContent);
  // Le `data-otherwise` du premier bloc du HTML enregistré, relu par un vrai analyseur (les retours à la ligne, guillemets et « < » y sont tels qu'ils ont été tapés).
  const writtenOtherwise = () => { const el = new DOMParser().parseFromString(Editor.getHTML(), 'text/html').querySelector('.conditional-text'); return el ? el.getAttribute('data-otherwise') : undefined; };
  // Comme saveCondition, avec le sinon tapé dans son champ avant « Enregistrer » (`otherwise` null : le champ n'est pas touché).
  async function saveConditionWith(h, column, value, otherwise) {
    const modal = conditionModal();
    const row = modal.querySelector('.macro-rule-row');
    await pickColumn(h, row, column);
    setInput(row.querySelector('.macro-rule-value'), value);
    if (otherwise != null) setInput(areaOf(modal), otherwise);
    await h.sleep(700);
    const debug = debugLines(modal);
    modal.querySelector('.var-modal-actions .var-modal-primary').click();
    await h.sleep(80);
    return debug;
  }

  cases.push({
    id: 'condtext_otherwise_row_is_a_text_area_for_blocks_only_and_greys_until_a_rule_is_complete',
    description: 'La fenêtre d’un bloc a une ligne « Sinon afficher » : un champ de plusieurs lignes (1000 caractères au plus, avec son texte d’attente), vide au départ, grisé - l’info-bulle de la ligne dit pourquoi - tant qu’aucune règle n’est complète, dégrisé ensuite avec sa propre info-bulle ; les fenêtres d’une bulle, d’une valeur et d’une case ne l’ont pas',
    run: async (h) => {
      await seed(h);
      const checkbox = '<span class="conditional-checkbox" data-checkbox-style="classic">☐</span>';
      Editor.setHTML('<p>Dossier ' + badgeHtml('Titre') + ' <span class="conditional-value">Texte</span></p>' + block('<p>Bloc</p>') + '<p>Case ' + checkbox + '</p>');
      await h.sleep(80);
      const elsewhere = {};
      for (const type of ['varBadge', 'conditionalValue', 'conditionalCheckbox']) {
        VariableCondition.openAt(ed(), nodeAt(type));
        await h.sleep(80);
        const modal = conditionModal();
        const row = modal.querySelector('.var-condition-otherwise-area-row');
        elsewhere[type] = !!row && !row.hidden && row.getClientRects().length > 0;
        cancelWindow(modal);
        await h.sleep(40);
      }
      const modal = await openBlockWindow(h, 0);
      const row = modal.querySelector('.var-condition-otherwise-area-row');
      const area = areaOf(modal);
      const label = modal.querySelector('label[for="var-condition-otherwise-area"]');
      const field = area && area.closest('.var-condition-otherwise-field');
      if (!row || !area || !label || !field) { cancelWindow(modal); return { pass: false, notes: JSON.stringify({ elsewhere, row: !!row, area: !!area, label: !!label, field: !!field }) }; }
      const visibleRow = selector => { const r = modal.querySelector(selector); return !!r && !r.hidden && r.getClientRects().length > 0; };
      const state = () => ({ disabled: area.disabled, value: area.value, title: field.title, labelTitle: label.title });
      const found = {
        shown: visibleRow('.var-condition-otherwise-area-row'), valueRow: visibleRow('.var-condition-otherwise-text-row'), bubbleList: visibleRow('.var-condition-otherwise-row'),
        tag: area.tagName, editor: !!area.querySelector('.pp-field-text[role="textbox"][aria-multiline="true"]'), label: label.textContent, placeholder: area.placeholder, max: area.maxLength, grey: state(),
      };
      await pickColumn(h, modal.querySelector('.macro-rule-row'), 'Statut');
      await h.sleep(60);
      found.ready = state();
      modal.querySelector('.macro-rule-row .macro-rule-remove').click();
      await h.sleep(60);
      found.greyAgain = state();
      cancelWindow(modal);
      const needs = I18n.t('varCond.otherwiseTextNeedsRule');
      const pass = elsewhere.varBadge === false && elsewhere.conditionalValue === false && elsewhere.conditionalCheckbox === false
        && found.shown && !found.valueRow && !found.bubbleList && found.tag === 'DIV' && found.editor && found.label === I18n.t('varCond.otherwiseLabel') && found.placeholder === I18n.t('varCond.otherwiseBlockPlaceholder') && found.max === 1000
        && found.grey.disabled && found.grey.value === '' && found.grey.title === needs && found.grey.labelTitle === needs
        && !found.ready.disabled && found.ready.title === I18n.t('varCond.otherwiseBlockTitle') && found.ready.labelTitle === I18n.t('varCond.otherwiseBlockTitle')
        && found.greyAgain.disabled && found.greyAgain.title === needs;
      return { pass, notes: JSON.stringify({ elsewhere, found }) };
    },
  });

  cases.push({
    id: 'condtext_otherwise_window_saves_the_text_with_the_condition_reopens_with_it_and_clears_it',
    description: 'La fenêtre enregistre le sinon avec la condition, en une fois : attribut du nœud (retours à la ligne gardés), HTML, étiquette du bloc qui le dit (« Si … · sinon »), info-bulle qui en donne le texte,  ; rouverte elle montre le texte, Annuler ne change rien, un champ vide ou fait d’espaces et de lignes vides enlève le sinon (la condition reste)',
    run: async (h) => {
      await seed(h);
      Editor.setHTML('<p>Avant</p>' + block('<p>Texte</p>') + '<p>Après</p>');
      await h.sleep(80);
      const typed = 'Dossier à compléter.\nContactez le service.';
      await openBlockWindow(h, 0);
      await saveConditionWith(h, 'Statut', 'Normal', typed);
      const snapshot = () => ({
        otherwise: firstBlock().attrs.otherwise, condition: JSON.stringify(firstBlock().attrs.condition), written: writtenOtherwise(), label: tags()[0].textContent, title: tags()[0].title,
        html: stripConditions(Editor.getHTML()),
      });
      const afterSave = Object.assign(snapshot(), { closed: !VariableCondition.isOpen() });
      await h.sleep(650);
      let modal = await openBlockWindow(h, 0);
      const reopened = { value: areaOf(modal).value, disabled: areaOf(modal).disabled, rules: windowRulesOf(modal).length };
      setInput(areaOf(modal), 'autre chose');
      await h.sleep(60);
      const draftOnly = firstBlock().attrs.otherwise;
      cancelWindow(modal);
      await h.sleep(60);
      const afterCancel = snapshot();
      await h.sleep(650);
      modal = await openBlockWindow(h, 0);
      setInput(areaOf(modal), ' \n  \n');
      modal.querySelector('.var-modal-actions .var-modal-primary').click();
      await h.sleep(80);
      const afterBlank = snapshot();
      const pass = afterSave.closed && afterSave.otherwise === typed && afterSave.written === typed && afterSave.condition === JSON.stringify(COND_NORMAL)
        && afterSave.label === 'Si Statut = Normal · sinon' && afterSave.label === I18n.t('condText.tag.ifOtherwise', { condition: 'Statut = Normal' })
        && afterSave.title === I18n.t('condText.tag.titleIfOtherwise', { condition: 'Statut = Normal', otherwise: 'Dossier à compléter. / Contactez le service.' })
        && reopened.value === typed && !reopened.disabled && reopened.rules === 1 && draftOnly === typed
        && afterCancel.otherwise === typed && afterCancel.html === afterSave.html
        && afterBlank.otherwise == null && afterBlank.condition === JSON.stringify(COND_NORMAL) && afterBlank.written == null && afterBlank.html.indexOf('data-otherwise') === -1
        && afterBlank.label === 'Si Statut = Normal' && afterBlank.title === I18n.t('condText.tag.titleIf', { condition: 'Statut = Normal' });
      return { pass, notes: JSON.stringify({ afterSave, reopened, draftOnly, afterCancel, afterBlank }) };
    },
  });

  cases.push({
    id: 'condtext_otherwise_goes_with_its_condition_removal_and_unwrap_and_one_undo_brings_both_back',
    description: '« Retirer la condition », une règle retirée dans la fenêtre (le champ grisé garde son texte à l’écran) puis Enregistrer, et « Défaire le bloc » emportent le sinon avec la condition - le texte du bloc reste - ; un seul Annuler rend la condition ET le sinon',
    run: async (h) => {
      await seed(h);
      Editor.setHTML('<p>Avant</p>' + block('<p>Texte</p>', COND_URGENT, 'secours\nsuite') + '<p>Après</p>');
      await h.sleep(80);
      const both = () => ({ condition: JSON.stringify(firstBlock().attrs.condition), otherwise: firstBlock().attrs.otherwise });
      const initial = both();
      let modal = await openBlockWindow(h, 0);
      const removeHidden = modal.querySelector('.var-modal-danger').hidden;
      modal.querySelector('.var-modal-danger').click();
      await h.sleep(80);
      const removed = Object.assign(both(), { html: Editor.getHTML(), label: tags()[0].textContent });
      ed().commands.undo();
      await h.sleep(60);
      const undone = both();
      await h.sleep(650);
      modal = await openBlockWindow(h, 0);
      modal.querySelector('.macro-rule-row .macro-rule-remove').click();
      await h.sleep(60);
      const greyed = { disabled: areaOf(modal).disabled, value: areaOf(modal).value };
      modal.querySelector('.var-modal-actions .var-modal-primary').click();
      await h.sleep(80);
      const droppedWithRule = Object.assign(both(), { html: Editor.getHTML() });
      ed().commands.undo();
      await h.sleep(60);
      const undoneAgain = both();
      await h.sleep(650);
      modal = await openBlockWindow(h, 0);
      unwrapButton(modal).click();
      await h.sleep(80);
      const unwrapped = { count: blockNodes().length, html: Editor.getHTML() };
      ed().commands.undo();
      await h.sleep(60);
      const afterUnwrapUndo = Object.assign(both(), { count: blockNodes().length });
      const pass = initial.otherwise === 'secours\nsuite' && initial.condition === JSON.stringify(COND_URGENT) && !removeHidden
        && removed.condition === 'null' && removed.otherwise == null && removed.html.indexOf('data-otherwise') === -1 && removed.html.indexOf('data-condition') === -1 && removed.label === I18n.t('condText.tag.none')
        && undone.condition === initial.condition && undone.otherwise === 'secours\nsuite'
        && greyed.disabled && greyed.value === 'secours\nsuite'
        && droppedWithRule.condition === 'null' && droppedWithRule.otherwise == null && droppedWithRule.html === '<p>Avant</p><div class="conditional-text"><p>Texte</p></div><p>Après</p>'
        && undoneAgain.condition === initial.condition && undoneAgain.otherwise === 'secours\nsuite'
        && unwrapped.count === 0 && unwrapped.html === '<p>Avant</p><p>Texte</p><p>Après</p>'
        && afterUnwrapUndo.count === 1 && afterUnwrapUndo.condition === initial.condition && afterUnwrapUndo.otherwise === 'secours\nsuite';
      return { pass, notes: JSON.stringify({ initial, removed, undone, greyed, droppedWithRule, undoneAgain, unwrapped, afterUnwrapUndo }) };
    },
  });

  cases.push({
    id: 'condtext_otherwise_round_trips_through_html_paste_and_column_renames',
    description: 'Le sinon se garde tel qu’il est tapé (retours à la ligne, guillemets, « < », « & », accents, espaces) dans le HTML enregistré, relu, copié-collé et après le renommage d’une colonne de la condition ; un sinon vide ou fait d’espaces et de lignes vides n’existe pas ; jamais lu comme du HTML',
    run: async (h) => {
      await seed(h);
      const awkward = 'à "confirmer" <b>vite</b> & plus\n  – l’été\n';
      Editor.setHTML(block('<p>A</p>', COND_URGENT, awkward) + block('<p>B</p>', COND_NORMAL, '   \n ') + block('<p>C</p>', COND_NORMAL, '') + block('<p>D</p>', COND_URGENT, ' (à voir) '));
      await h.sleep(80);
      const attrs = () => blockNodes().map(n => n.node.attrs.otherwise);
      const expected = [awkward, null, null, ' (à voir) '];
      const first = attrs();
      const saved = Editor.getHTML();
      const reparsed = new DOMParser().parseFromString(saved, 'text/html');
      const written = Array.from(reparsed.querySelectorAll('.conditional-text')).map(e => e.getAttribute('data-otherwise'));
      Editor.setHTML(saved);
      await h.sleep(80);
      const second = attrs();
      ed().commands.selectAll();
      const copied = ed().view.serializeForClipboard(ed().state.selection.content()).dom.innerHTML;
      ed().commands.setTextSelection(ed().state.doc.content.size - 1);
      ed().view.focus();
      ed().view.pasteHTML(copied);
      await h.sleep(120);
      const pasted = attrs();
      const m = SchemaRenames.createMapper(
        { f: 1, t: { 1: [TABLE, { 1: 'Titre', 2: 'Montant' }] } },
        { f: 1, t: { 1: [TABLE, { 1: 'Titre', 2: 'Total' }] } },
        {}
      );
      const ctx = { page: m.tableContext(TABLE), trigger: Variables.triggerChar() };
      const renamed = SchemaRenames.rewriteHtml(block('<p>x</p>', { mode: 'all', rules: [{ column: 'Montant', operator: '>', value: '100' }] }, awkward), m, ctx);
      const box = document.createElement('div');
      box.innerHTML = renamed.html;
      const renamedEl = box.querySelector('.conditional-text');
      const pass = JSON.stringify(first) === JSON.stringify(expected) && JSON.stringify(written) === JSON.stringify(expected) && !reparsed.querySelector('b')
        && saved.indexOf('data-otherwise=""') === -1 && (saved.match(/data-otherwise=/g) || []).length === 2
        && JSON.stringify(second) === JSON.stringify(expected) && JSON.stringify(pasted) === JSON.stringify(expected.concat(expected))
        && renamed.count === 1 && !!renamedEl && renamedEl.getAttribute('data-otherwise') === awkward && JSON.parse(renamedEl.getAttribute('data-condition')).rules[0].column === 'Total';
      return { pass, notes: JSON.stringify({ first, written, second, pasted, renamed: renamed.html }) };
    },
  });

  cases.push({
    id: 'condtext_reader_unmet_block_writes_its_otherwise_as_plain_paragraphs',
    description: 'Lecture et aperçu d’export : condition non remplie, le bloc est remplacé par son sinon, un paragraphe par ligne non vide (les lignes vides et les espaces seuls ne comptent pas), en texte brut jamais lu comme du HTML et sans cadre ; condition remplie, le contenu du bloc s’écrit et le sinon n’apparaît pas ; sans sinon, ou avec un sinon fait d’espaces, le bloc disparaît sans ligne vide comme avant',
    run: async (h) => {
      try {
        await seed(h);
        const html = '<p>Avant</p>'
          + block('<p>Urgent</p><ul><li><p>Détail</p></li></ul>', COND_URGENT, 'Ordinaire un\nOrdinaire deux')
          + block('<p>Normal</p><ul><li><p>Détail</p></li></ul>', COND_NORMAL, 'Ligne un\n\n   \r\nLigne <b>deux</b> & "q"\n\n')
          + block('<p>Sans sinon</p>', COND_NORMAL)
          + block('<p>Espaces</p>', COND_NORMAL, ' \n  ')
          + '<p>Après</p>';
        const look = reader => ({ shape: shape(reader), frames: framesIn(reader), traces: reader.querySelectorAll('[data-otherwise]').length, b: reader.querySelectorAll('b').length, blanks: Array.from(reader.querySelectorAll('p')).filter(p => !p.textContent.trim()).length });
        const read1 = look(await renderReader(html));
        const prev1 = look(await previewHtml(html));
        await setRecord(h, RECORD_2);
        const read2 = look(await renderReader(html));
        const prev2 = look(await previewHtml(html));
        const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
        const pass = same(read1.shape, 'p:Avant | p:Urgent | ul | p:Ligne un | p:Ligne <b>deux</b> & "q" | p:Après') && read1.frames === 0 && read1.traces === 0 && read1.b === 0 && read1.blanks === 0 && same(prev1, read1)
          && same(read2.shape, 'p:Avant | p:Ordinaire un | p:Ordinaire deux | p:Normal | ul | p:Sans sinon | p:Espaces | p:Après') && read2.frames === 0 && read2.traces === 0 && read2.b === 0 && read2.blanks === 0 && same(prev2, read2);
        return { pass, notes: JSON.stringify({ read1, read2, prev1, prev2 }) };
      } finally { closeReader(); }
    },
  });

  cases.push({
    id: 'condtext_reader_otherwise_nested_unreadable_in_cells_and_in_repeated_rows',
    description: 'Blocs emboîtés : un bloc extérieur non rempli écrit son sinon seul (celui des blocs qu’il contient ne compte pas), un bloc extérieur affiché laisse chaque bloc intérieur à son verdict et à son sinon ; une condition illisible ou sur une colonne inconnue écrit le sinon ; dans un élément de liste, une case de tableau et une ligne répétée par une boucle, le sinon prend la place du bloc',
    run: async (h) => {
      try {
        await seed(h);
        const unknown = { mode: 'all', rules: [{ column: 'Inexistante', operator: '=', value: 'x' }] };
        const html = '<p>Début</p>'
          + block('<p>Dehors</p>' + block('<p>Dedans</p>', COND_URGENT, 'sinon-dedans'), COND_NORMAL, 'sinon-dehors')
          + block('<p>Ext</p>' + block('<p>Int</p>', COND_NORMAL, 'sinon-int'), COND_URGENT, 'sinon-ext')
          + '<div class="conditional-text" data-condition="{pas du json" data-otherwise="repli1"><p>illisible</p></div>'
          + block('<p>inconnue</p>', unknown, 'repli2');
        const read1 = shape(await renderReader(html));
        await setRecord(h, RECORD_2);
        const read2 = shape(await renderReader(html));
        await setRecord(h, RECORD_1);
        const inside = '<ul><li><p>Item</p>' + block('<p>Détail</p>', COND_NORMAL, 'Sans détail') + '</li></ul>'
          + '<table><tbody><tr><td>' + block('<p>Urgente</p>', COND_URGENT, 'pas urgente') + '</td><td>' + block('<p>Normale</p>', COND_NORMAL, 'pas normale') + '</td></tr></tbody></table>';
        const reader = await renderReader(inside);
        const items = Array.from(reader.querySelectorAll('li')).map(li => Array.from(li.children).map(c => c.textContent.trim()).join(' | '));
        const cells = Array.from(reader.querySelectorAll('td')).map(td => td.textContent.trim());
        const loop = { repeat: 'row', table: 'CtLignes', empty: 'header' };
        const designation = `<span class="var-badge" data-table="CtLignes" data-column="Designation" data-key="CtLignes.Designation"${attr('data-loop', loop)} data-loop-repeat="row"></span>`;
        const bigQuantity = { mode: 'all', rules: [{ column: 'CtLignes.Qte', operator: '>', value: '5' }] };
        const table = '<table><tbody><tr><th><p>Désignation</p></th><th><p>Remarque</p></th></tr>'
          + '<tr><td><p>' + designation + '</p></td><td>' + block('<p>Gros volume</p>', bigQuantity, 'Volume courant') + '</td></tr></tbody></table>';
        const repeated = await renderReader(table);
        const rows = Array.from(repeated.querySelectorAll('tr')).map(tr => Array.from(tr.children).map(c => c.textContent.trim()).join(' | '));
        const pass = read1 === 'p:Début | p:sinon-dehors | p:Ext | p:sinon-int | p:repli1 | p:repli2'
          && read2 === 'p:Début | p:Dehors | p:sinon-dedans | p:sinon-ext | p:repli1 | p:repli2'
          && JSON.stringify(items) === JSON.stringify(['Item | Sans détail']) && JSON.stringify(cells) === JSON.stringify(['Urgente', 'pas normale'])
          && JSON.stringify(rows) === JSON.stringify(['Désignation | Remarque', 'Audit | Volume courant', 'Livret | Gros volume', 'Déplacement | Volume courant']) && framesIn(reader) === 0 && framesIn(repeated) === 0;
        return { pass, notes: JSON.stringify({ read1, read2, items, cells, rows }) };
      } finally { closeReader(); }
    },
  });

  cases.push({
    id: 'condtext_otherwise_in_header_footer_pdf_and_word_files',
    description: 'L’en-tête et le pied de page (Lecture et zones préparées pour les exports) et les vrais fichiers PDF et Word écrivent le sinon du bloc dont la condition n’est pas remplie pour la ligne exportée - dans le corps et dans une case de tableau -, un paragraphe par ligne',
    run: async (h) => {
      try {
        await seed(h);
        h.setA4Preview(true);
        const hf = {
          enabled: true, differentFirstPage: false,
          header: { default: block('<p>En-tête urgent</p>', COND_URGENT, 'repli-haut') + block('<p>En-tête normal</p>', COND_NORMAL, 'repli-haut-n'), first: '' },
          footer: { default: '<p>Pied</p>' + block('<p>Pied normal</p>', COND_NORMAL, 'repli-pied un\nrepli-pied deux'), first: '' },
        };
        await renderReader('<p>Corps</p>', hf);
        const header = document.querySelector('#reader-container .v2-page-edge-top');
        const headerParagraphs = header ? Array.from(header.querySelectorAll('p')).map(p => p.textContent.trim()) : null;
        const headerFrames = header ? framesIn(header) : -1;
        const zones = await ExportCommon.resolveHeaderFooterVariables(hf, TABLE, GristAPI.getCurrentRecord());
        const headerBox = document.createElement('div');
        headerBox.innerHTML = zones.header.default;
        const footerBox = document.createElement('div');
        footerBox.innerHTML = zones.footer.default;
        h.setA4Preview(false);
        closeReader();
        const html = '<p>Début</p>' + block('<p>Bloc urgent</p>', COND_URGENT, 'secours urgent') + block('<p>Bloc normal</p>', COND_NORMAL, 'secours un\nsecours deux')
          + '<table><tbody><tr><td>' + block('<p>Case urgente</p>', COND_URGENT, 'repli urgente') + '</td><td>' + block('<p>Case normale</p>', COND_NORMAL, 'repli normale') + '</td></tr></tbody></table><p>Fin</p>';
        await PdfExport.ensurePdfLibsLoaded();
        await DocxExport.ensureDocxLibLoaded();
        const out = {};
        for (const [key, record] of [['urgent', RECORD_1], ['normal', RECORD_2]]) {
          out['pdf_' + key] = await pdfText(h, (await PdfExport.getNativePdfBlobForRecord(html, TABLE, record, '', NO_HF, undefined)).blob);
          out['docx_' + key] = await docxBodyParagraphs((await DocxExport.getDocxBlobForRecord(html, TABLE, record, '', NO_HF, null)).blob);
        }
        const nonEmpty = list => list.filter(t => t !== '');
        const pass = JSON.stringify(headerParagraphs) === JSON.stringify(['En-tête urgent', 'repli-haut-n']) && headerFrames === 0 && shape(headerBox) === 'p:En-tête urgent | p:repli-haut-n' && shape(footerBox) === 'p:Pied | p:repli-pied un | p:repli-pied deux'
          && out.pdf_urgent === 'Début Bloc urgent secours un secours deux Case urgente repli normale Fin' && out.pdf_normal === 'Début secours urgent Bloc normal repli urgente Case normale Fin'
          && JSON.stringify(nonEmpty(out.docx_urgent)) === JSON.stringify(['Début', 'Bloc urgent', 'secours un', 'secours deux', 'Case urgente', 'repli normale', 'Fin'])
          && JSON.stringify(nonEmpty(out.docx_normal)) === JSON.stringify(['Début', 'secours urgent', 'Bloc normal', 'repli urgente', 'Case normale', 'Fin']);
        return { pass, notes: JSON.stringify({ headerParagraphs, header: shape(headerBox), footer: shape(footerBox), out }) };
      } finally { h.setA4Preview(false); closeReader(); }
    },
  });

  cases.push({
    id: 'condtext_otherwise_in_the_email_body_and_the_excel_file',
    description: 'Le corps de l’e-mail (texte brut tiré de la Lecture) et le fichier Excel (les cases d’un tableau) écrivent le sinon du bloc dont la condition n’est pas remplie - une ligne par paragraphe, à la place du bloc -, et le contenu du bloc quand elle l’est',
    run: async (h) => {
      try {
        await seed(h);
        const html = '<p>Début</p>' + block('<p>Bloc urgent</p>', COND_URGENT, 'secours urgent') + block('<p>Bloc normal</p>', COND_NORMAL, 'secours un\nsecours deux') + '<p>Fin</p>';
        // Un document sans tableau tient dans une seule case de l'Excel, ses paragraphes mis bout à bout : le sinon se lit dans les cases d'un tableau.
        const table = '<table><tbody><tr><td>' + block('<p>Case urgente</p>', COND_URGENT, 'repli urgente') + '</td><td>' + block('<p>Case normale</p>', COND_NORMAL, 'repli un\nrepli deux') + '</td></tr></tbody></table>';
        const out = {};
        for (const [key, record] of [['urgent', RECORD_1], ['normal', RECORD_2]]) {
          await setRecord(h, record);
          const reader = await renderReader(html);
          out['mail_' + key] = MailtoExport.plainTextFromHtml(reader.innerHTML).replace(/\n+$/, '');
          GridEditor.setActive(false);
          const { blob } = await XlsxExport.getXlsxBlobForRecord(table, TABLE, record, '');
          await ExportCommon.ensureJsZipLoaded();
          const zip = await JSZip.loadAsync(await blob.arrayBuffer());
          const sst = new DOMParser().parseFromString(await zip.file('xl/sharedStrings.xml').async('string'), 'application/xml');
          out['xlsx_' + key] = Array.from(sst.getElementsByTagName('si')).map(si => Array.from(si.getElementsByTagName('t')).map(t => t.textContent).join('').replace(/\r?\n/g, ' / '));
        }
        const lines = text => text.split(/\n+/).map(line => line.trim()).filter(Boolean);
        const pass = JSON.stringify(lines(out.mail_urgent)) === JSON.stringify(['Début', 'Bloc urgent', 'secours un', 'secours deux', 'Fin'])
          && JSON.stringify(lines(out.mail_normal)) === JSON.stringify(['Début', 'secours urgent', 'Bloc normal', 'Fin'])
          && JSON.stringify(out.xlsx_urgent) === JSON.stringify(['Case urgente', 'repli un / repli deux'])
          && JSON.stringify(out.xlsx_normal) === JSON.stringify(['repli urgente', 'Case normale']);
        return { pass, notes: JSON.stringify(out) };
      } finally { closeReader(); }
    },
  });

  cases.push({
    id: 'condtext_window_preview_lines_tell_what_the_selected_row_and_the_others_write_with_the_otherwise',
    description: 'L’aperçu de la fenêtre dit, avec un sinon tapé, que la ligne sélectionnée écrit son sinon (« remplacé par son sinon « … » », les lignes jointes par « / ») quand la condition n’est pas remplie, combien de lignes le font (« N autres affichent le sinon », ou « toutes les lignes affichent le sinon » quand aucune ne remplit la condition) ; sans sinon, les phrases d’avant',
    run: async (h) => {
      await seed(h);
      Editor.setHTML('<p>Avant</p>' + block('<p>Texte</p>') + '<p>Après</p>');
      await h.sleep(80);
      const modal = await openBlockWindow(h, 0);
      const row = modal.querySelector('.macro-rule-row');
      await pickColumn(h, row, 'Statut');
      const setRule = async text => { setInput(row.querySelector('.macro-rule-value'), text); await h.sleep(700); };
      await setRule('Normal');
      const withoutOtherwise = debugLines(modal);
      setInput(areaOf(modal), 'ordinaire\ndeuxième\n');
      await h.sleep(700);
      const withOtherwise = debugLines(modal);
      await setRule('Introuvable');
      const none = debugLines(modal);
      setInput(areaOf(modal), '');
      await h.sleep(700);
      const noneWithout = debugLines(modal);
      setInput(areaOf(modal), 'ordinaire');
      await setRule('Urgent');
      const met = debugLines(modal);
      cancelWindow(modal);
      const t = (key, vars) => I18n.t(key, vars);
      const pass = withoutOtherwise[0] === t('varCond.debug.currentNotMetBlock', { id: 1 }) && withoutOtherwise[1].indexOf(t('varCond.debug.count', { table: TABLE, count: 1, total: 2 })) === 0
        && withOtherwise[0] === t('varCond.debug.currentNotMetBlockOtherwise', { id: 1, value: 'ordinaire / deuxième' }) && withOtherwise[0].indexOf('ordinaire / deuxième') !== -1
        && withOtherwise[1].indexOf(t('varCond.debug.countOtherwise', { table: TABLE, count: 1, total: 2, others: 1 })) === 0
        && none[0] === withOtherwise[0] && none[1] === t('varCond.debug.noneOtherwise', { table: TABLE, total: 2 })
        && noneWithout[0] === t('varCond.debug.currentNotMetBlock', { id: 1 }) && noneWithout[1] === t('varCond.debug.none', { table: TABLE, total: 2 })
        && met[0] === t('varCond.debug.currentMetBlock', { id: 1 }) && met[1].indexOf(t('varCond.debug.countOtherwise', { table: TABLE, count: 1, total: 2, others: 1 })) === 0;
      return { pass, notes: JSON.stringify({ withoutOtherwise, withOtherwise, none, noneWithout, met }) };
    },
  });

  // La ligne « Sinon afficher » de la fenêtre d'un bloc (étiquette, texte d'attente, info-bulle), l'étiquette et l'info-bulle du bloc et la phrase de l'aperçu s'écrivent dans la langue de la page, sans clé manquante :
  // le même parcours en français, puis dans une page qui démarre en anglais.
  const otherwiseTextsCase = {
    id: 'condtext_otherwise_french_interface_and_keys',
    description: 'Interface en français : ligne « Sinon afficher » de la fenêtre d’un bloc (étiquette, texte d’attente, info-bulle), étiquette et info-bulle du bloc et phrase de l’aperçu en français - sans clé manquante ; la même chose en anglais dans la page qui démarre en anglais',
    run: async (h) => {
      await seed(h);
      Editor.setHTML('<p>Avant</p>' + block('<p>Texte</p>', COND_NORMAL, 'à confirmer') + '<p>Après</p>');
      await h.sleep(80);
      const en = I18n.getLang() === 'en';
      const keys = ['varCond.otherwiseLabel', 'varCond.otherwiseBlockTitle', 'varCond.otherwiseTextNeedsRule', 'varCond.otherwiseBlockPlaceholder', 'varCond.debug.currentNotMetBlockOtherwise', 'condText.tag.ifOtherwise', 'condText.tag.titleIfOtherwise'];
      const missing = keys.filter(k => I18n.t(k) === k);
      const want = en
        ? { label: 'If Statut = Normal · otherwise', title: /^Shown if Statut = Normal, otherwise “à confirmer”\./, row: 'Otherwise show', placeholder: 'Empty: block disappears (#Variable allowed)', fieldTitle: /^The text written in place of this block/,
          line: 'Selected row (#1): condition not met, the block is replaced by “à confirmer”.' }
        : { label: 'Si Statut = Normal · sinon', title: /^S’affiche si Statut = Normal, sinon « à confirmer »\./, row: 'Sinon afficher', placeholder: 'Vide : le bloc disparaît (#Variable autorisée)', fieldTitle: /^Le texte écrit à la place de ce bloc/,
          line: 'Ligne sélectionnée (n° 1) : condition non remplie, le bloc est remplacé par « à confirmer ».' };
      const label = tags()[0].textContent;
      const title = tags()[0].title;
      const modal = await openBlockWindow(h, 0);
      await h.sleep(700);
      const area = areaOf(modal);
      const seen = {
        label, title, row: modal.querySelector('label[for="var-condition-otherwise-area"]').textContent, placeholder: area.placeholder, fieldTitle: area.closest('.var-condition-otherwise-field').title,
        value: area.value, line: debugLines(modal)[0],
      };
      cancelWindow(modal);
      const pass = missing.length === 0 && seen.label === want.label && want.title.test(seen.title) && seen.row === want.row && seen.placeholder === want.placeholder
        && want.fieldTitle.test(seen.fieldTitle) && seen.value === 'à confirmer' && seen.line === want.line;
      return { pass, notes: JSON.stringify({ seen, missing }) };
    },
  };
  cases.push(otherwiseTextsCase, Object.assign({}, otherwiseTextsCase, {
    id: 'condtext_otherwise_english_interface_and_keys',
    lang: 'en',
    description: 'Page qui démarre en anglais : ligne « Otherwise show » de la fenêtre d’un bloc (étiquette, texte d’attente, info-bulle), étiquette et info-bulle du bloc et phrase de l’aperçu en anglais - sans clé manquante',
  }));

  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.condText = cases;
})();
