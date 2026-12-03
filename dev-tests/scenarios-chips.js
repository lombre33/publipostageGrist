// Suite "chips" - notes de bas de page (ajout/édition/suppression,
// numérotation, PDF) et chips intelligents Date/Heure (résolution locale,
// aucun appel Grist requis - Email exclu, nécessite Grist réel, sauf le texte
// « [Email indisponible] » que le chip écrit quand l'adresse ne se lit pas : il
// suit la langue de l'interface, l'échec est alors fabriqué dans le test).
// Le chip Nom de l'utilisateur, lui, se lit aussi par le faux Grist (colonne Name
// de la table-sonde) et se vérifie en Lecture, dans l'aperçu des exports, le PDF
// et le Word ; un nom qui ressemble à du HTML s'y écrit comme du texte.
(function () {
  const cases = [];

  async function openHashPanel(h) {
    await h.focusAtEnd();
    await h.typeText('#');
    await h.sleep(60);
  }

  cases.push({
    id: 'chip_footnote_insert_and_edit',
    description: 'Insertion d\'une note de bas de page via le panneau # puis édition de son texte',
    run: async (h) => {
      await h.resetEditor();
      await openHashPanel(h);
      const tabChips = Array.from(document.querySelectorAll('.ac-tab')).find(t => t.dataset.tab === 'chips');
      if (!tabChips) return { pass: false, notes: 'onglet des puces introuvable' };
      tabChips.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      await h.sleep(40);
      const item = Array.from(document.querySelectorAll('.ac-item')).find(i => /note de bas de page|footnote/i.test(i.textContent));
      if (!item) return { pass: false, notes: 'item note de bas de page introuvable' };
      item.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      await h.sleep(100);
      const popup = document.getElementById('v2-footnote-popup');
      if (!popup || popup.style.display === 'none') return { pass: false, notes: 'popup non ouverte - html=' + Editor.getHTML() };
      const textarea = popup.querySelector('textarea');
      textarea.focus();
      textarea.value = 'Texte de test de la note';
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      const okBtn = Array.from(popup.querySelectorAll('button')).find(b => /OK/i.test(b.textContent));
      okBtn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      await h.sleep(60);
      const html = Editor.getHTML();
      return { pass: html.includes('footnote-ref-marker') && html.includes('Texte de test de la note'), notes: html };
    },
  });

  cases.push({
    id: 'chip_footnote_delete',
    description: 'Le bouton Supprimer du popup retire complètement la note',
    run: async (h) => {
      await h.resetEditor();
      await openHashPanel(h);
      document.querySelectorAll('.ac-tab').forEach(t => { if (t.dataset.tab === 'chips') t.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
      await h.sleep(40);
      const item = Array.from(document.querySelectorAll('.ac-item')).find(i => /note de bas de page/i.test(i.textContent));
      item.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      await h.sleep(100);
      const popup = document.getElementById('v2-footnote-popup');
      const delBtn = Array.from(popup.querySelectorAll('button')).find(b => /Supprimer/i.test(b.textContent));
      delBtn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      await h.sleep(60);
      const html = Editor.getHTML();
      return { pass: !html.includes('footnote-ref-marker'), notes: html };
    },
  });

  cases.push({
    id: 'chip_footnote_popup_stays_in_the_window_and_clear_of_its_note',
    description: 'Le popup d\'une note tout en bas de la fenêtre s\'ouvre entièrement visible, au-dessus de la note qu\'il édite au lieu de la recouvrir',
    run: async (h) => {
      await h.resetEditor();
      Editor.setHTML('<p>Texte<sup class="footnote-ref-marker" data-note-id="n1" data-note-text="note"></sup> suite</p>');
      await h.sleep(300);
      const editor = EditorCore.getEditor();
      let notePos = null;
      editor.state.doc.descendants((node, pos) => { if (notePos == null && node.type.name === 'footnoteRef') notePos = pos; });
      if (notePos == null) return { pass: false, notes: 'note de bas de page introuvable' };
      // La note est placée tout en bas de la fenêtre en remplaçant la mesure que le popup en prend, plutôt qu'en faisant défiler une page dont la hauteur
      // change d'un banc à l'autre.
      const note = editor.view.nodeDOM(notePos);
      const noteRect = { left: 120, right: 140, top: innerHeight - 60, bottom: innerHeight - 40, width: 20, height: 20 };
      note.getBoundingClientRect = () => noteRect;
      try {
        Editor.openFootnoteEditorAt(notePos);
        await h.sleep(60);
        const popup = document.getElementById('v2-footnote-popup');
        const r = popup.getBoundingClientRect();
        const inside = r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
        const clear = r.bottom <= noteRect.top || r.top >= noteRect.bottom;
        Array.from(popup.querySelectorAll('button')).find(b => /OK/i.test(b.textContent)).dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        return { pass: inside && clear, notes: JSON.stringify({ popup: { top: r.top, bottom: r.bottom, left: r.left, right: r.right }, note: { top: noteRect.top, bottom: noteRect.bottom }, innerHeight, innerWidth }) };
      } finally { delete note.getBoundingClientRect; }
    },
  });

  cases.push({
    id: 'chip_footnote_two_notes_numbering',
    description: 'Deux notes de bas de page se numérotent 1 puis 2 (compteur CSS continu)',
    run: async (h) => {
      await h.resetEditor();
      for (let i = 0; i < 2; i++) {
        await h.focusAtEnd();
        await h.typeText('texte ' + i + ' #');
        await h.sleep(60);
        document.querySelectorAll('.ac-tab').forEach(t => { if (t.dataset.tab === 'chips') t.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
        await h.sleep(40);
        const item = Array.from(document.querySelectorAll('.ac-item')).find(it => /note de bas de page/i.test(it.textContent));
        item.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        await h.sleep(100);
        const popup = document.getElementById('v2-footnote-popup');
        const okBtn = Array.from(popup.querySelectorAll('button')).find(b => /OK/i.test(b.textContent));
        okBtn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        await h.sleep(60);
      }
      const markers = h.tiptap().querySelectorAll('.footnote-ref-marker');
      return { pass: markers.length === 2, notes: 'markers=' + markers.length + ' html=' + Editor.getHTML() };
    },
  });

  cases.push({
    id: 'chip_footnote_pdf_placement',
    description: 'Une note de bas de page apparaît dans le PIED DE PAGE du PDF (pas dans le corps)',
    run: async (h) => {
      await h.resetEditor();
      await h.focusAtEnd();
      await h.typeText('Corps avec une note #');
      await h.sleep(60);
      document.querySelectorAll('.ac-tab').forEach(t => { if (t.dataset.tab === 'chips') t.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
      await h.sleep(40);
      const item = Array.from(document.querySelectorAll('.ac-item')).find(it => /note de bas de page/i.test(it.textContent));
      item.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      await h.sleep(100);
      const popup = document.getElementById('v2-footnote-popup');
      const textarea = popup.querySelector('textarea');
      textarea.value = 'Contenu unique de la note de test';
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      const okBtn = Array.from(popup.querySelectorAll('button')).find(b => /OK/i.test(b.textContent));
      okBtn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      await h.sleep(60);
      const html = Editor.getHTML();
      const result = await h.exportPdfContent(html, null);
      const bodyHasNoteText = h.findTextBlocks(result.content, b => h.blockPlainText(b).includes('Contenu unique de la note de test')).length > 0;
      // Le footer étant une fonction (currentPage,pageCount)=>contenu (cf.
      // hf_page_number_format_* ci-dessus), même mécanique de lecture ici.
      const footerContent = typeof result.docDefinition.footer === 'function' ? result.docDefinition.footer(1, 1) : null;
      const footerHasNoteText = h.findTextBlocks(footerContent, b => h.blockPlainText(b).includes('Contenu unique de la note de test')).length > 0;
      return { pass: !bodyHasNoteText && footerHasNoteText, notes: JSON.stringify({ bodyHasNoteText, footerHasNoteText }) };
    },
  });

  ['date', 'time'].forEach(kind => {
    cases.push({
      id: 'chip_smart_' + kind + '_insert_and_resolve',
      description: 'Chip "' + (kind === 'date' ? 'Date du jour' : 'Heure actuelle') + '" inséré et résolu (aucun accès Grist nécessaire)',
      run: async (h) => {
        await h.resetEditor();
        await h.focusAtEnd();
        await h.typeText('#');
        await h.sleep(60);
        document.querySelectorAll('.ac-tab').forEach(t => { if (t.dataset.tab === 'chips') t.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
        await h.sleep(40);
        const label = kind === 'date' ? /date du jour|today/i : /heure actuelle|current time/i;
        const item = Array.from(document.querySelectorAll('.ac-item')).find(it => label.test(it.textContent));
        if (!item) return { pass: false, notes: 'item introuvable, items=' + Array.from(document.querySelectorAll('.ac-item')).map(i => i.textContent).join(',') };
        item.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        await h.sleep(60);
        const htmlBefore = Editor.getHTML();
        const hasChip = htmlBefore.includes('smart-chip');
        // Résolution : passe par ReaderMode.render (mode Lecture) - aucun
        // GristAPI.fetchTable nécessaire pour Date/Heure (cf. js/reader-mode.js,
        // pure new Date()).
        const wrapper = document.createElement('div');
        wrapper.innerHTML = htmlBefore;
        await ReaderMode.render(htmlBefore, 'FakeTable', {});
        await h.sleep(60);
        const readerContainer = document.getElementById('reader-container');
        const resolvedText = readerContainer ? readerContainer.textContent : '';
        const looksResolved = kind === 'date' ? /\d{4}/.test(resolvedText) : /\d{1,2}:\d{2}/.test(resolvedText);
        // Remet le mode édition pour ne pas perturber le scénario suivant.
        document.getElementById('btn-mode-edit').click();
        await h.sleep(60);
        return { pass: hasChip && looksResolved, notes: 'hasChip=' + hasChip + ' resolvedText="' + resolvedText.trim() + '"' };
      },
    });
  });

  // L'onglet des puces du panneau « # » (demande d'Antoine du 05/10 : corriger « Chips » en « puces » en français) : « Puces » en français, « Chips » en anglais, et le même mot partout où l'interface
  // française en parle - le nom du bouton « Insérer une variable » et l'aide du caractère déclencheur (Réglages). La page écrit ces textes une fois, dans sa langue de départ (changer de langue
  // recharge la page) : le cas lit la page où il joue, en français, puis une seconde fois dans une page qui démarre en anglais.
  const chipTabCase = {
    id: 'chip_tab_is_called_puces_in_french_and_chips_in_english',
    description: 'L\'onglet des puces du panneau « # » se lit « Puces » dans une page française (« Variables » aussi), et le nom du bouton « Insérer une variable » et l\'aide du caractère déclencheur de Réglages disent le même mot',
    run: async (h) => {
      try {
        await h.resetEditor();
        await openHashPanel(h);
        const got = {
          tabs: Array.from(document.querySelectorAll('#autocomplete-box .ac-tab')).map(t => t.dataset.tab + '=' + t.textContent).join(' | '),
          button: document.getElementById('v2-btn-insert-variable').getAttribute('aria-label'),
          help: document.getElementById('settings-trigger-intro').textContent,
        };
        const want = I18n.getLang() === 'en'
          ? { tabs: 'variables=Variables | chips=Chips', button: 'Insert a variable (#Variable or chip)', help: 'Character to type in the text to open the list of variables and Chips.' }
          : { tabs: 'variables=Variables | chips=Puces', button: 'Insérer une variable (#Variable ou puce)', help: 'Caractère à taper dans le texte pour ouvrir la liste des variables et des Puces.' };
        return { pass: Object.keys(want).every(key => got[key] === want[key]), notes: JSON.stringify({ lang: I18n.getLang(), got, want }) };
      } finally {
        await h.resetEditor();
      }
    },
  };
  cases.push(chipTabCase, Object.assign({}, chipTabCase, {
    id: 'chip_tab_is_called_chips_in_an_english_page',
    lang: 'en',
    description: 'Dans une page qui démarre en anglais, l\'onglet des puces du panneau « # » se lit « Chips » (« Variables » aussi), comme le nom du bouton « Insert a variable » et l\'aide du caractère déclencheur de Réglages',
  }));

  // La puce « N° de ligne » (point 5.1 d'Antoine, 09/10) : proposée par l'onglet Puces de la liste « # » du document, posée comme les autres puces, libellée dans
  // les deux langues, et relue telle quelle depuis le HTML enregistré. Son rang vient d'une zone répétée (suite varLoop) ; elle n'entre pas dans un champ texte (suite
  // fieldEditor, dont l'onglet Puces d'un champ n'a que les quatre puces qui s'écrivent en texte).
  cases.push({
    id: 'chip_row_number_is_offered_by_the_puces_tab_and_comes_back_from_the_html',
    description: 'La puce « N° de ligne » (« Row number » en anglais) est proposée par l’onglet Puces de la liste « # » du document, s’insère comme une puce (data-chip-kind="rowNumber") avec son libellé, et survit à un aller-retour HTML',
    run: async (h) => {
      const previousLang = I18n.getLang();
      try {
        I18n.setLang('fr');
        await h.resetEditor();
        await openHashPanel(h);
        document.querySelectorAll('.ac-tab').forEach(t => { if (t.dataset.tab === 'chips') t.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
        await h.sleep(40);
        const rows = Array.from(document.querySelectorAll('#autocomplete-box .ac-item')).map(i => i.textContent.trim());
        const item = Array.from(document.querySelectorAll('#autocomplete-box .ac-item')).find(i => i.textContent.trim() === 'N° de ligne');
        if (!item) return { pass: false, notes: 'item introuvable, lignes=' + rows.join(' | ') };
        item.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        await h.sleep(60);
        const html = Editor.getHTML();
        const read = markup => {
          const box = document.createElement('div');
          box.innerHTML = markup;
          return Array.from(box.querySelectorAll('.smart-chip[data-chip-kind="rowNumber"]')).map(c => c.textContent);
        };
        const inserted = read(html);
        Editor.setHTML(html);
        const again = read(Editor.getHTML());
        const labels = { fr: EditorNodes.smartChipLabel('rowNumber') };
        I18n.setLang('en');
        labels.en = EditorNodes.smartChipLabel('rowNumber');
        const pass = rows.includes('Date du jour') && rows.indexOf('N° de ligne') === rows.indexOf('Nom de l’utilisateur') + 1 && rows.indexOf('N° de ligne') > 0
          && JSON.stringify(inserted) === JSON.stringify(['N° de ligne']) && JSON.stringify(again) === JSON.stringify(['N° de ligne'])
          && labels.fr === 'N° de ligne' && labels.en === 'Row number';
        return { pass, notes: JSON.stringify({ rows, inserted, again, labels }) };
      } finally {
        I18n.setLang(previousLang);
        await h.resetEditor();
      }
    },
  });

  // Le chip « Email de l'utilisateur » écrit « [Email indisponible] » quand l'adresse ne peut pas être lue (réseau, portée du jeton insuffisante) : en Lecture et dans
  // les exports (ReaderMode.preview). Le texte suit la langue de l'interface (carte d'Antoine du 30/09, « Traduire ») ; l'échec est fabriqué ici (GristAPI.getCurrentUserEmail
  // rejette, ou rend vide) parce que le cache d'adresse de GristAPI peut avoir été rempli par une autre suite.
  ['fr', 'en'].forEach(lang => cases.push({
    id: 'chip_email_unavailable_follows_interface_language_' + lang,
    description: 'Chip Email dont l\'adresse ne se lit pas (' + lang + ') : « [Email indisponible] » en français, « [Email unavailable] » en anglais, en Lecture comme dans l\'aperçu des exports ; une adresse lisible s\'affiche telle quelle',
    run: async (h) => {
      const previousLang = I18n.getLang();
      const realGetEmail = GristAPI.getCurrentUserEmail;
      try {
        I18n.setLang(lang);
        const html = '<p>Par <span class="smart-chip" contenteditable="false" data-chip-kind="email">Email de l\'utilisateur</span>.</p>';
        const wanted = lang === 'en' ? '[Email unavailable]' : '[Email indisponible]';
        const shownIn = container => Array.from(container.querySelectorAll('.resolved-var')).map(el => ({ text: el.textContent, flagged: el.classList.contains('error-msg') }));
        const got = {};
        const failures = { rejette: async () => { throw new Error('test : jeton insuffisant'); }, vide: async () => '' };
        for (const name of Object.keys(failures)) {
          GristAPI.getCurrentUserEmail = failures[name];
          const box = document.createElement('div');
          box.innerHTML = await ReaderMode.preview(html, 'FakeTable', {});
          await ReaderMode.render(html, 'FakeTable', {});
          got[name] = { preview: shownIn(box), reader: shownIn(document.getElementById('reader-container')) };
        }
        GristAPI.getCurrentUserEmail = async () => 'lecteur@exemple.fr';
        const okBox = document.createElement('div');
        okBox.innerHTML = await ReaderMode.preview(html, 'FakeTable', {});
        got.lisible = shownIn(okBox);
        const same = list => list.length === 1 && list[0].text === wanted && list[0].flagged === true;
        const pass = Object.keys(failures).every(name => same(got[name].preview) && same(got[name].reader))
          && got.lisible.length === 1 && got.lisible[0].text === 'lecteur@exemple.fr' && got.lisible[0].flagged === false;
        return { pass, notes: JSON.stringify(got) };
      } finally {
        GristAPI.getCurrentUserEmail = realGetEmail;
        I18n.setLang(previousLang);
        document.getElementById('btn-mode-edit').click();
        await h.sleep(60);
      }
    },
  }));

  // Le chip « Nom de l'utilisateur » (demande d'Antoine du 04/10, sur le modèle de celui de l'email) : posé par le panneau #, JUSTE APRÈS « Email de l'utilisateur », il se
  // résout comme lui en Lecture, dans l'aperçu des exports, le PDF et le Word, corps et pied de page compris. Le nom vient de GristAPI.getCurrentUserName : le vrai, par le faux
  // Grist (sa table-sonde, d'avant la puce, reçoit sa colonne Name à la première lecture), dans le premier cas ; un faux dans les autres (le cache de GristAPI a pu être rempli par
  // une autre suite). La lecture elle-même (colonne ajoutée une fois, une seule lecture pour plusieurs puces, nom absent, lecteur Grist) est dans unit-user-identity.mjs.
  const NAME_CHIP_HTML = '<p>Par <span class="smart-chip" contenteditable="false" data-chip-kind="name">Nom de l\'utilisateur</span>.</p>';
  const shownChips = container => Array.from(container.querySelectorAll('.resolved-var')).map(el => ({ text: el.textContent, flagged: el.classList.contains('error-msg') }));

  cases.push({
    id: 'chip_name_insert_after_email_and_resolve_with_the_real_reader',
    description: 'Chip Nom : posé par le panneau # juste après « Email de l\'utilisateur », étiquette de l\'éditeur, HTML enregistré qui se rouvre, Lecture avec le nom lu par la vraie GristAPI (colonne Name ajoutée UNE fois à la table-sonde)',
    run: async (h) => {
      const stub = window.__gristStub;
      const previousLang = I18n.getLang();
      try {
        I18n.setLang('fr');
        stub.setUserName('Ada Lovelace');
        await h.resetEditor();
        await h.focusAtEnd();
        await h.typeText('Bonjour ');
        await h.typeText('#');
        await h.sleep(60);
        document.querySelectorAll('.ac-tab').forEach(t => { if (t.dataset.tab === 'chips') t.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
        await h.sleep(40);
        const rows = Array.from(document.querySelectorAll('.ac-item')).map(i => i.textContent);
        const nameRow = Array.from(document.querySelectorAll('.ac-item')).find(i => i.textContent === 'Nom de l’utilisateur');
        if (!nameRow) return { pass: false, notes: 'ligne introuvable, lignes=' + rows.join('|') };
        const rightAfterEmail = rows.indexOf('Nom de l’utilisateur') === rows.indexOf('Email de l’utilisateur') + 1 && rows.indexOf('Email de l’utilisateur') > 0;
        nameRow.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        await h.sleep(60);
        const chip = document.querySelector('.tiptap .smart-chip[data-chip-kind="name"]');
        const html = Editor.getHTML();
        const label = chip ? chip.textContent : null;
        // Le HTML enregistré se rouvre avec la même puce (parseHTML), jamais une puce « date » par défaut.
        Editor.setHTML(html);
        await h.sleep(40);
        const reopened = document.querySelector('.tiptap .smart-chip');
        const reopenedKind = reopened ? reopened.getAttribute('data-chip-kind') : null;
        const addColumnBefore = stub.countActions('AddColumn', 'Publipostage_UserProbe');
        await ReaderMode.render(Editor.getHTML(), 'FakeTable', {});
        await h.sleep(60);
        const reader = document.getElementById('reader-container');
        const shown = reader ? shownChips(reader) : [];
        const probeColumns = Object.keys(stub.state.rows.Publipostage_UserProbe).filter(k => k !== 'id');
        const pass = rightAfterEmail && label === 'Nom de l’utilisateur' && html.includes('data-chip-kind="name"') && reopenedKind === 'name'
          && shown.length === 1 && shown[0].text === 'Ada Lovelace' && shown[0].flagged === false && /Bonjour\s+Ada Lovelace/.test(reader.textContent)
          && probeColumns.indexOf('Name') !== -1 && probeColumns.indexOf('Name2') === -1 && stub.countActions('AddColumn', 'Publipostage_UserProbe') <= 1;
        return { pass, notes: JSON.stringify({ rightAfterEmail, rows, label, reopenedKind, shown, probeColumns, addColumn: [addColumnBefore, stub.countActions('AddColumn', 'Publipostage_UserProbe')] }) };
      } finally {
        stub.setUserName(null);
        I18n.setLang(previousLang);
        document.getElementById('btn-mode-edit').click();
        await h.sleep(60);
      }
    },
  });

  // Même repli que l'email, dans la langue de l'interface : « [Nom indisponible] » / « [Name unavailable] » quand le nom ne se lit pas (GristAPI.getCurrentUserName rejette) ou
  // que Grist n'en donne aucun (vide), en rouge ; un nom lisible s'affiche tel quel. Lecture ET aperçu des exports.
  ['fr', 'en'].forEach(lang => cases.push({
    id: 'chip_name_unavailable_follows_interface_language_' + lang,
    description: 'Chip Nom dont le nom ne se lit pas (' + lang + ') : « [Nom indisponible] » en français, « [Name unavailable] » en anglais, en Lecture comme dans l\'aperçu des exports ; un nom lisible s\'affiche tel quel, et l\'étiquette de l\'éditeur suit la langue',
    run: async (h) => {
      const previousLang = I18n.getLang();
      const realGetName = GristAPI.getCurrentUserName;
      try {
        I18n.setLang(lang);
        const wanted = lang === 'en' ? '[Name unavailable]' : '[Nom indisponible]';
        const got = {};
        const failures = { rejette: async () => { throw new Error('test : colonne refusée'); }, vide: async () => '' };
        for (const name of Object.keys(failures)) {
          GristAPI.getCurrentUserName = failures[name];
          const box = document.createElement('div');
          box.innerHTML = await ReaderMode.preview(NAME_CHIP_HTML, 'FakeTable', {});
          await ReaderMode.render(NAME_CHIP_HTML, 'FakeTable', {});
          got[name] = { preview: shownChips(box), reader: shownChips(document.getElementById('reader-container')) };
        }
        GristAPI.getCurrentUserName = async () => 'Ada Lovelace';
        const okBox = document.createElement('div');
        okBox.innerHTML = await ReaderMode.preview(NAME_CHIP_HTML, 'FakeTable', {});
        got.lisible = shownChips(okBox);
        const same = list => list.length === 1 && list[0].text === wanted && list[0].flagged === true;
        // L'étiquette de la puce dans l'éditeur : dans la langue de l'interface (clé chips.name).
        await h.resetEditor();
        Editor.setHTML(NAME_CHIP_HTML);
        await h.sleep(40);
        const chip = document.querySelector('.tiptap .smart-chip[data-chip-kind="name"]');
        got.etiquette = chip ? chip.textContent : null;
        const wantedLabel = lang === 'en' ? 'User’s name' : 'Nom de l’utilisateur';
        const pass = Object.keys(failures).every(name => same(got[name].preview) && same(got[name].reader))
          && got.lisible.length === 1 && got.lisible[0].text === 'Ada Lovelace' && got.lisible[0].flagged === false && got.etiquette === wantedLabel;
        return { pass, notes: JSON.stringify(got) };
      } finally {
        GristAPI.getCurrentUserName = realGetName;
        I18n.setLang(previousLang);
        document.getElementById('btn-mode-edit').click();
        await h.sleep(60);
      }
    },
  }));

  // Les exports lisent le nom comme la Lecture : le PDF et le Word écrivent le nom (jamais l'étiquette du chip) dans le corps ET dans le pied de page ; sans nom, « [Nom indisponible] ».
  cases.push({
    id: 'chip_name_written_in_pdf_and_word_body_and_footer',
    description: 'Chip Nom dans le corps et le pied de page : le vrai PDF et le vrai Word écrivent le nom de la personne, jamais l\'étiquette du chip ; sans nom, « [Nom indisponible] »',
    run: async (h) => {
      const previousLang = I18n.getLang();
      const realGetName = GristAPI.getCurrentUserName;
      try {
        I18n.setLang('fr');
        const footerHtml = NAME_CHIP_HTML.replace('Par', 'Pied de');
        const hf = { enabled: true, differentFirstPage: false, header: { default: '', first: '' }, footer: { default: footerHtml, first: '' } };
        const read = async name => {
          GristAPI.getCurrentUserName = async () => name;
          const pdf = await h.exportPdfContent(NAME_CHIP_HTML, hf);
          const footer = typeof pdf.docDefinition.footer === 'function' ? pdf.docDefinition.footer(1, 1) : null;
          const docx = await h.exportDocxParts(NAME_CHIP_HTML, hf);
          const footerPart = docx.part('word/footer1.xml');
          return {
            pdfBody: h.findTextBlocks(pdf.content, b => h.blockPlainText(b).includes('Par')).map(b => h.blockPlainText(b)).join(' | '),
            pdfFooter: h.findTextBlocks(footer, b => h.blockPlainText(b).includes('Pied de')).map(b => h.blockPlainText(b)).join(' | '),
            docxBody: docx.doc.documentElement.textContent,
            docxFooter: footerPart ? footerPart.documentElement.textContent : '',
          };
        };
        const withName = await read('Ada Lovelace');
        const withoutName = await read('');
        const label = 'Nom de l\'utilisateur';
        const ok = (r, text) => r.pdfBody.includes('Par ' + text + '.') && r.pdfFooter.includes('Pied de ' + text + '.') && r.docxBody.includes('Par ' + text + '.') && r.docxFooter.includes('Pied de ' + text + '.');
        const noLabel = r => !Object.values(r).some(v => v.includes(label));
        return { pass: ok(withName, 'Ada Lovelace') && ok(withoutName, '[Nom indisponible]') && noLabel(withName) && noLabel(withoutName), notes: JSON.stringify({ withName, withoutName }) };
      } finally {
        GristAPI.getCurrentUserName = realGetName;
        I18n.setLang(previousLang);
        document.getElementById('btn-mode-edit').click();
        await h.sleep(60);
      }
    },
  });

  // Le nom est une donnée que choisit la personne (son nom de profil Grist) : js/reader-mode.js:resolveSmartChips l'écrit en TEXTE (textContent), jamais en HTML. Un nom qui ressemble à des balises, à
  // une entité ou à un script garde tous ses caractères en Lecture, dans l'aperçu des exports relu comme un export le relit (innerHTML), le PDF et le Word, et ne crée ni élément ni appel de code.
  cases.push({
    id: 'chip_name_that_looks_like_html_is_written_as_plain_text',
    description: 'Chip Nom : un nom qui ressemble à du HTML (balise, entité, script) s\'écrit tel quel - Lecture, aperçu des exports relu comme le fait un export, PDF et Word - sans créer d\'élément ni lancer de code',
    run: async (h) => {
      const previousLang = I18n.getLang();
      const realGetName = GristAPI.getCurrentUserName;
      const hostile = '<img src=x onerror="window.__nameChipRan=1"><b>Ada</b> &amp; <script>window.__nameChipRan=2<\/script>';
      try {
        I18n.setLang('fr');
        window.__nameChipRan = 0;
        GristAPI.getCurrentUserName = async () => hostile;
        await ReaderMode.render(NAME_CHIP_HTML, 'FakeTable', {});
        const inReader = document.getElementById('reader-container').querySelector('.resolved-var');
        const box = document.createElement('div');
        box.innerHTML = await ReaderMode.preview(NAME_CHIP_HTML, 'FakeTable', {});
        const inPreview = box.querySelector('.resolved-var');
        const pdf = await h.exportPdfContent(NAME_CHIP_HTML, null);
        const docx = await h.exportDocxParts(NAME_CHIP_HTML, null);
        const pdfBody = h.findTextBlocks(pdf.content, b => h.blockPlainText(b).includes('Par')).map(b => h.blockPlainText(b)).join(' | ');
        // Une image « onerror » lancerait son code après le chargement : on lui laisse le temps.
        await h.sleep(250);
        const created = el => el ? el.querySelectorAll('img, b, script, [onerror]').length : -1;
        const pass = !!inReader && inReader.textContent === hostile && created(inReader) === 0
          && !!inPreview && inPreview.textContent === hostile && created(inPreview) === 0
          && pdfBody.includes('Par ' + hostile + '.') && docx.doc.documentElement.textContent.includes('Par ' + hostile + '.')
          && window.__nameChipRan === 0;
        return { pass, notes: JSON.stringify({ reader: inReader && inReader.innerHTML, preview: inPreview && inPreview.innerHTML, pdfBody, ran: window.__nameChipRan }) };
      } finally {
        GristAPI.getCurrentUserName = realGetName;
        I18n.setLang(previousLang);
        delete window.__nameChipRan;
        document.getElementById('btn-mode-edit').click();
        await h.sleep(60);
      }
    },
  });

  cases.push({
    id: 'chip_footnote_survives_twocolumns_zone',
    // DÉFAUT CONFIRMÉ ET CORRIGÉ (cf. AUDIT_CODE.md §4) : buildPdfContentFromRoot
    // (js/pdf-export.js) remettait footnoteCounter/footnoteEntries à zéro à
    // CHAQUE appel, y compris les appels IMBRIQUÉS déclenchés par
    // twoColumnsFrom (un par colonne) - la note de la 1ère colonne traitée
    // disparaissait silencieusement du PDF final (écrasée par la remise à
    // zéro de la 2e colonne), reproductible même sans aucune concurrence
    // réelle. Corrigé en ne remettant à zéro qu'au VRAI appel top-level
    // (nouveau paramètre isTopLevel, déjà utilisé par ailleurs pour la
    // numérotation des titres). Construit le HTML directement (marqueur
    // <sup class="footnote-ref-marker">) plutôt que de passer par l'UI - plus
    // simple pour placer une note dans chaque colonne à coup sûr.
    description: 'Une note de bas de page DANS CHAQUE colonne d\'une zone 2-colonnes apparaît bien deux fois (numérotées 1 et 2) dans le pied de page du PDF, aucune des deux ne disparaît',
    run: async (h) => {
      await h.resetEditor();
      const html = '<div class="two-columns-zone" style="--layout-left: 50%;">'
        + '<div class="two-columns-column"><p>Colonne gauche<sup class="footnote-ref-marker" data-note-id="a" data-note-text="Note colonne gauche">1</sup></p></div>'
        + '<div class="two-columns-column"><p>Colonne droite<sup class="footnote-ref-marker" data-note-id="b" data-note-text="Note colonne droite">1</sup></p></div>'
        + '</div><p></p>';
      Editor.setHTML(html);
      await h.sleep(80);
      const result = await h.exportPdfContent(Editor.getHTML(), null);
      const footerContent = typeof result.docDefinition.footer === 'function' ? result.docDefinition.footer(1, 1) : null;
      const footerJSON = JSON.stringify(footerContent);
      const hasLeft = footerJSON.includes('Note colonne gauche');
      const hasRight = footerJSON.includes('Note colonne droite');
      const numbers = footerJSON.match(/\d\. /g) || [];
      return { pass: hasLeft && hasRight && numbers.length === 2, notes: JSON.stringify({ hasLeft, hasRight, numbers, footerJSON }) };
    },
  });

  // --- La puce « Heure actuelle » : 24 heures ou 12 heures, au choix (carte « Les deux » d'Antoine, 21/10) ---
  // Sans réglage, la puce écrit « 14:30 » comme avant ; son réglage (`data-chip-time`) est l'une des écritures de la liste « Heure » d'une bulle sur une colonne « Date et heure »
  // (VariableFormat.TIME_STYLES : colon, natural, ampm, ampmlower) ; une barre au clic de la puce (js/floating-toolbars.js:createTimeChipToolbar) le choisit, dans le document
  // comme dans un champ texte (suite fieldEditor). L'heure est celle de l'appareil : ces cas la figent.
  async function atClock(hour, minute, fn) {
    const RealDate = window.Date;
    const frozen = new RealDate(2026, 8, 12, hour, minute, 0).getTime();
    window.Date = class extends RealDate {
      constructor(...args) { if (args.length) super(...args); else super(frozen); }
      static now() { return frozen; }
    };
    try { return await fn(); } finally { window.Date = RealDate; }
  }
  // « Automatique » : le format régional suit la langue de l'interface. Un document touché naît dès son premier geste (consigne 120) et son tout premier modèle fixe le format régional du document à la langue
  // du moment (js/templates.js:pinFormatLocale) : ces cas lisent la langue de l'interface, pas ce réglage, qu'ils mettent de côté le temps de leur lecture (la source du format est remise ensuite).
  const inLang = async (lang, fn) => {
    const before = I18n.getLang();
    I18n.setLang(lang);
    VariableFormat.setFormatLocaleSource(() => null);
    try { return await fn(); } finally { VariableFormat.setFormatLocaleSource(FormatLocale.effective); I18n.setLang(before); }
  };
  const chipHtml = (kind, time) => '<span class="smart-chip" contenteditable="false" data-chip-kind="' + kind + '"' + (time === undefined ? '' : ' data-chip-time="' + time + '"') + '>' + kind + '</span>';
  const previewText = async html => { const box = document.createElement('div'); box.innerHTML = await ReaderMode.preview(html, 'FakeTable', {}); return box.textContent.trim(); };
  const wrongRows = rows => rows.filter(([, got, expected]) => got !== expected).map(([cas, got, expected]) => ({ cas, got, expected }));

  cases.push({
    id: 'chip_time_writes_the_chosen_clock_style',
    description: 'La puce « Heure actuelle » écrit l\'heure de l\'appareil dans son réglage (data-chip-time) : sans réglage - ou avec un réglage vide ou inconnu - « 23:30 » comme avant, « 23 h 30 » en français, « 11:30 PM » et « 11:30pm » ; minuit est « 12:05 AM », midi « 12:00 PM », l\'heure à 12 heures sans zéro de tête ; la puce « Date du jour » ne lit pas ce réglage ; en anglais « 23 h 30 » s\'écrit « 11:30 PM »',
    run: async (h) => {
      await h.resetEditor();
      const read = (hour, minute, time, kind) => atClock(hour, minute, () => previewText('<p>' + chipHtml(kind || 'time', time) + '</p>'));
      const rows = [];
      for (const [label, time, expected] of [
        ['sans réglage : 24 heures comme avant', undefined, '23:30'], ['« colon »', 'colon', '23:30'], ['« natural » en français', 'natural', '23 h 30'], ['« ampm »', 'ampm', '11:30 PM'],
        ['« ampmlower »', 'ampmlower', '11:30pm'], ['réglage inconnu : 24 heures', 'bogus', '23:30'], ['réglage vide : 24 heures', '', '23:30'],
      ]) rows.push([label, await read(23, 30, time), expected]);
      rows.push(['minuit, 12 heures', await read(0, 5, 'ampm'), '12:05 AM'], ['minuit, minuscules', await read(0, 5, 'ampmlower'), '12:05am'], ['minuit, 24 heures', await read(0, 5), '00:05'],
        ['midi, 12 heures', await read(12, 0, 'ampm'), '12:00 PM'], ['midi, minuscules', await read(12, 0, 'ampmlower'), '12:00pm'],
        ['9 h 05 à 12 heures : sans zéro de tête', await read(9, 5, 'ampm'), '9:05 AM'], ['9 h 05 à 24 heures : avec zéro', await read(9, 5), '09:05'],
        ['« Date du jour » ne lit pas le réglage de l\'heure', await read(23, 30, 'ampm', 'date'), '12/09/2026']);
      const en = await inLang('en', async () => {
        const out = [];
        for (const [label, time, expected] of [['sans réglage', undefined, '23:30'], ['« natural » s\'écrit « ampm »', 'natural', '11:30 PM'], ['« ampm »', 'ampm', '11:30 PM'], ['« ampmlower »', 'ampmlower', '11:30pm'], ['« colon »', 'colon', '23:30']]) {
          out.push(['en anglais : ' + label, await read(23, 30, time), expected]);
        }
        return out;
      });
      const failed = wrongRows(rows.concat(en));
      return { pass: failed.length === 0, notes: JSON.stringify(failed) };
    },
  });

  cases.push({
    id: 'chip_time_setting_comes_back_from_the_html_and_no_other_chip_carries_it',
    description: 'Le réglage d\'une puce « Heure actuelle » est enregistré dans le modèle (data-chip-time) et relu tel quel ; une puce sans réglage s\'enregistre comme avant, sans cet attribut ; un réglage inconnu est gardé ; une autre puce (la date du jour) ne le porte pas, même collée avec lui ; la puce d\'un champ texte l\'écrit de la même façon',
    run: async (h) => {
      await h.resetEditor();
      Editor.setHTML('<p>' + chipHtml('time', 'ampmlower') + ' ' + chipHtml('time') + ' ' + chipHtml('date', 'ampm') + ' ' + chipHtml('time', 'bogus') + '</p>');
      await h.sleep(100);
      const html = Editor.getHTML();
      const written = html.match(/data-chip-time="[^"]*"/g) || [];
      const nodes = [];
      EditorCore.getEditor().state.doc.descendants(node => { if (node.type.name === 'smartChip') nodes.push(node.attrs.kind + ':' + node.attrs.time); });
      const html2 = Editor.getHTML();
      const element = (kind, time) => { const el = document.createElement('span'); el.className = 'smart-chip'; el.setAttribute('data-chip-kind', kind); if (time) el.setAttribute('data-chip-time', time); return el; };
      const json = JSON.stringify;
      const checks = {
        written: json(written) === json(['data-chip-time="ampmlower"', 'data-chip-time="bogus"']),
        nodes: json(nodes) === json(['time:ampmlower', 'time:null', 'date:null', 'time:bogus']),
        stable: html2 === html,
        plainChip: /data-chip-kind="time"(?! data-chip-time)[^>]*>/.test(html) && !/data-chip-kind="date"[^>]*data-chip-time/.test(html),
        attrsOf: json([EditorNodes.smartChipAttrsOf(element('time', 'ampm')), EditorNodes.smartChipAttrsOf(element('time')), EditorNodes.smartChipAttrsOf(element('date', 'ampm')), EditorNodes.smartChipAttrsOf(element('email'))])
          === json([{ kind: 'time', time: 'ampm' }, { kind: 'time' }, { kind: 'date' }, { kind: 'email' }]),
        htmlOf: EditorNodes.smartChipHtml({ kind: 'time', time: 'ampm' }).includes('data-chip-time="ampm"') && !EditorNodes.smartChipHtml({ kind: 'time' }).includes('data-chip-time')
          && !EditorNodes.smartChipHtml({ kind: 'email', time: 'ampm' }).includes('data-chip-time') && !EditorNodes.smartChipHtml({ kind: 'time', time: null }).includes('data-chip-time'),
      };
      const failed = Object.keys(checks).filter(key => !checks[key]);
      return { pass: failed.length === 0, notes: failed.join(', ') || json({ html, nodes }) };
    },
  });

  // La barre de la puce : sélectionnée (un clic), la puce « Heure actuelle » montre la liste « Heure » ; choisir une écriture la pose (un seul Annuler), choisir « 23:30 » retire le réglage.
  async function selectChip(h, kind) {
    await h.resetEditor();
    Editor.setHTML('<p>Le ' + chipHtml('time') + ' et ' + chipHtml('date') + ' et ' + chipHtml('email') + '</p>');
    await h.sleep(150);
    const ed = EditorCore.getEditor();
    document.querySelector('.tiptap').focus();
    let pos = -1;
    ed.state.doc.descendants((node, p) => { if (node.type.name === 'smartChip' && node.attrs.kind === kind) pos = p; });
    if (pos === -1) return null;
    ed.commands.setNodeSelection(pos);
    await h.sleep(150);
    return ed;
  }
  const timeBars = () => Array.from(document.querySelectorAll('.v2-timechip-toolbar.visible'));
  const timeSelect = () => (timeBars()[0] ? timeBars()[0].querySelector('select[data-role="chip-time"]') : null);
  const chipTime = () => { const times = []; EditorCore.getEditor().state.doc.descendants(node => { if (node.type.name === 'smartChip' && node.attrs.kind === 'time') times.push(node.attrs.time); }); return times[0]; };
  const choose = async (h, value) => { const select = timeSelect(); select.value = value; select.dispatchEvent(new Event('input', { bubbles: true })); await h.sleep(80); };

  cases.push({
    id: 'chip_time_bar_opens_on_the_chip_and_sets_the_writing',
    description: 'Un clic sur la puce « Heure actuelle » ouvre sa barre : la liste « Heure » (23:30, 23 h 30, 11:30 PM, 11:30pm), sur « 23:30 » tant que rien n\'est réglé, sans « Sans heure » ; choisir « 11:30 PM » ou « 11:30pm » pose le réglage sans fermer la barre, la Lecture l\'écrit, « 23 h 30 » aussi, choisir « 23:30 » retire l\'attribut, un seul « Annuler » rend le réglage d\'avant ; la barre d\'une bulle ne s\'ouvre pas, et la date du jour et l\'e-mail ont leur propre barre sans la liste « Heure »',
    run: async (h) => {
      const ed = await selectChip(h, 'time');
      if (!ed) return { pass: false, notes: 'puce introuvable' };
      const steps = {};
      const select = timeSelect();
      steps.open = { bars: timeBars().length, options: select ? Array.from(select.options).map(o => o.value + '=' + o.textContent) : null, title: select && select.title, value: select && select.value, varBar: !!document.querySelector('.v2-varfmt-toolbar.visible') };
      await choose(h, 'ampm');
      steps.ampm = { time: chipTime(), value: timeSelect() && timeSelect().value, open: timeBars().length, stored: /data-chip-time="ampm"/.test(Editor.getHTML()) };
      steps.readAmpm = await atClock(23, 30, () => previewText(Editor.getHTML()));
      await choose(h, 'ampmlower');
      steps.lower = { time: chipTime(), value: timeSelect().value };
      steps.readLower = await atClock(23, 30, () => previewText(Editor.getHTML()));
      await choose(h, 'natural');
      steps.natural = { time: chipTime(), value: timeSelect().value };
      steps.readNatural = await atClock(23, 30, () => previewText(Editor.getHTML()));
      await choose(h, 'colon');
      steps.colon = { time: chipTime(), value: timeSelect().value, stored: /data-chip-time/.test(Editor.getHTML()) };
      await choose(h, 'ampm');
      ed.commands.undo();
      await h.sleep(120);
      steps.undone = { time: chipTime(), value: timeSelect() ? timeSelect().value : null };
      const dateEd = await selectChip(h, 'date');
      steps.dateChip = { bars: timeBars().length, selected: !!dateEd && !!dateEd.state.selection.node, timeList: timeSelect() ? !timeSelect().hidden : null };
      const mailEd = await selectChip(h, 'email');
      steps.emailChip = { bars: timeBars().length, selected: !!mailEd && !!mailEd.state.selection.node, timeList: timeSelect() ? !timeSelect().hidden : null };
      await selectChip(h, 'time');
      const aside = EditorCore.getEditor();
      aside.commands.setTextSelection(1);
      await h.sleep(120);
      steps.deselected = { bars: timeBars().length };
      const json = JSON.stringify;
      const checks = {
        open: steps.open.bars === 1 && json(steps.open.options) === json(['colon=23:30', 'natural=23 h 30', 'ampm=11:30 PM', 'ampmlower=11:30pm']) && steps.open.title === 'Heure' && steps.open.value === 'colon' && !steps.open.varBar,
        ampm: steps.ampm.time === 'ampm' && steps.ampm.value === 'ampm' && steps.ampm.open === 1 && steps.ampm.stored && steps.readAmpm.startsWith('Le 11:30 PM et 12/09/2026 et '),
        lower: steps.lower.time === 'ampmlower' && steps.lower.value === 'ampmlower' && steps.readLower.startsWith('Le 11:30pm et 12/09/2026 et '),
        natural: steps.natural.time === 'natural' && steps.natural.value === 'natural' && steps.readNatural.startsWith('Le 23 h 30 et 12/09/2026 et '),
        colon: steps.colon.time === null && steps.colon.value === 'colon' && !steps.colon.stored,
        undo: steps.undone.time === null && steps.undone.value === 'colon',
        // Les autres puces ont aussi une barre (« Mise en forme conditionnelle », js/conditional-style-window.js), mais sans la liste « Heure ».
        noTimeListOnOthers: steps.dateChip.selected && steps.dateChip.bars === 1 && steps.dateChip.timeList === false && steps.emailChip.selected && steps.emailChip.bars === 1 && steps.emailChip.timeList === false,
        closes: steps.deselected.bars === 0,
      };
      return { pass: Object.values(checks).every(Boolean), notes: json({ checks, steps }) };
    },
  });

  cases.push({
    id: 'chip_time_bar_in_an_english_page_lists_each_writing_once',
    lang: 'en',
    description: 'Page qui démarre en anglais : la liste « Time » de la puce « Current time » propose « 23:30 », « 11:30 PM » et « 11:30pm » - chaque écriture une fois, « natural » et « ampm » écrivant pareil en anglais -, une puce réglée en « natural » montre « 11:30 PM », choisir « 11:30pm » pose « ampmlower » et la Lecture écrit « 11:30pm »',
    run: async (h) => {
      await h.resetEditor();
      Editor.setHTML('<p>' + chipHtml('time', 'natural') + '</p>');
      await h.sleep(150);
      const ed = EditorCore.getEditor();
      document.querySelector('.tiptap').focus();
      let pos = -1;
      ed.state.doc.descendants((node, p) => { if (node.type.name === 'smartChip') pos = p; });
      ed.commands.setNodeSelection(pos);
      await h.sleep(150);
      const select = timeSelect();
      const seen = {
        lang: I18n.getLang(), options: select ? Array.from(select.options).map(o => o.value + '=' + o.textContent) : null, title: select && select.title, natural: select && select.value,
        label: document.querySelector('.tiptap .smart-chip') && document.querySelector('.tiptap .smart-chip').textContent,
      };
      await choose(h, 'ampmlower');
      seen.lower = { time: chipTime(), value: timeSelect().value };
      seen.read = await atClock(23, 30, () => previewText(Editor.getHTML()));
      await choose(h, 'colon');
      seen.readColon = await atClock(23, 30, () => previewText(Editor.getHTML()));
      const json = JSON.stringify;
      const checks = {
        lang: seen.lang === 'en', options: json(seen.options) === json(['colon=23:30', 'ampm=11:30 PM', 'ampmlower=11:30pm']) && seen.title === 'Time', natural: seen.natural === 'ampm',
        label: seen.label === 'Current time', lower: seen.lower.time === 'ampmlower' && seen.lower.value === 'ampmlower' && seen.read === '11:30pm', colon: seen.readColon === '23:30',
      };
      return { pass: Object.values(checks).every(Boolean), notes: json({ checks, seen }) };
    },
  });

  // Les exports lisent le réglage comme la Lecture : le vrai PDF et le vrai Word écrivent l'heure dans l'écriture choisie, dans le corps comme dans le pied de page. L'heure est celle de l'appareil : le cas la met à
  // deux heures données, 9 h 05 (un seul chiffre : « 9 h 05 » et « 9:05 AM » sans zéro de tête, « 09:05 » à 24 heures) et 23 h 30, au lieu de dépendre de l'heure à laquelle il tourne (à un seul chiffre il échouait,
  // sa « 08 h 36 » attendue n'étant pas l'écriture de l'application). L'horloge n'est pas arrêtée (une attente qui compte les millisecondes ne finirait plus) : elle est mise à l'heure puis elle coule, et l'heure est
  // relevée avant et après l'appel, une minute qui change entre-temps ne fausse rien.
  async function atClockRunning(hour, minute, fn) {
    const RealDate = window.Date;
    const offset = new RealDate(2026, 8, 12, hour, minute, 0).getTime() - RealDate.now();
    window.Date = class extends RealDate {
      constructor(...args) { if (args.length) super(...args); else super(RealDate.now() + offset); }
      static now() { return RealDate.now() + offset; }
    };
    try { return await fn(); } finally { window.Date = RealDate; }
  }
  // L'heure de l'appareil comme l'application l'écrit : « 9 h 05 » (l'heure sans zéro de tête, les minutes sur deux chiffres), « 09:05 » à 24 heures.
  const nowText = style => {
    const d = new Date();
    const hour = d.getHours();
    const minutes = String(d.getMinutes()).padStart(2, '0');
    const twelve = (hour % 12 || 12) + ':' + minutes;
    return { colon: String(hour).padStart(2, '0') + ':' + minutes, natural: hour + ' h ' + minutes, ampm: twelve + ' ' + (hour < 12 ? 'AM' : 'PM'), ampmlower: twelve + (hour < 12 ? 'am' : 'pm') }[style];
  };
  cases.push({
    id: 'chip_time_setting_is_written_in_pdf_and_word_body_and_footer',
    description: 'Puce « Heure actuelle » réglée : le vrai PDF et le vrai Word écrivent l\'heure de l\'appareil dans l\'écriture choisie - « 11:30 PM » dans le corps et « 11:30pm » dans le pied de page, puis « 23 h 30 » dans le pied de page - et sur 24 heures (« 23:30 ») sans réglage, comme avant ; à 9 h 05 (un seul chiffre : « 9:05 AM », « 9 h 05 », « 09:05 ») comme à 23 h 30, quelle que soit l\'heure à laquelle le cas tourne',
    run: async (h) => {
      const previousLang = I18n.getLang();
      try {
        I18n.setLang('fr');
        const read = async (bodyTime, footerTime) => {
          const hf = { enabled: true, differentFirstPage: false, header: { default: '', first: '' }, footer: { default: '<p>Pied de ' + chipHtml('time', footerTime) + '.</p>', first: '' } };
          const body = '<p>Reçu à ' + chipHtml('time', bodyTime) + '.</p>';
          const before = { bodyTime, footerTime, colon: nowText('colon'), natural: nowText('natural'), ampm: nowText('ampm'), ampmlower: nowText('ampmlower') };
          const pdf = await h.exportPdfContent(body, hf);
          const footer = typeof pdf.docDefinition.footer === 'function' ? pdf.docDefinition.footer(1, 1) : null;
          const docx = await h.exportDocxParts(body, hf);
          const footerPart = docx.part('word/footer1.xml');
          const got = {
            pdfBody: h.findTextBlocks(pdf.content, b => h.blockPlainText(b).includes('Reçu à')).map(b => h.blockPlainText(b)).join(' | '),
            pdfFooter: h.findTextBlocks(footer, b => h.blockPlainText(b).includes('Pied de')).map(b => h.blockPlainText(b)).join(' | '),
            docxBody: docx.doc.documentElement.textContent,
            docxFooter: footerPart ? footerPart.documentElement.textContent : '',
          };
          const after = { colon: nowText('colon'), natural: nowText('natural'), ampm: nowText('ampm'), ampmlower: nowText('ampmlower') };
          const wrote = (text, lead, style) => [before[style], after[style]].some(clock => text.includes(lead + clock + '.'));
          return { got, ok: wrote(got.pdfBody, 'Reçu à ', bodyTime || 'colon') && wrote(got.docxBody, 'Reçu à ', bodyTime || 'colon') && wrote(got.pdfFooter, 'Pied de ', footerTime || 'colon') && wrote(got.docxFooter, 'Pied de ', footerTime || 'colon') };
        };
        const written = {};
        for (const [hour, minute] of [[9, 5], [23, 30]]) {
          written[hour + ' h ' + minute] = await atClockRunning(hour, minute, async () => ({ twelve: await read('ampm', 'ampmlower'), natural: await read(undefined, 'natural') }));
        }
        return { pass: Object.values(written).every(one => one.twelve.ok && one.natural.ok), notes: JSON.stringify(written) };
      } finally {
        I18n.setLang(previousLang);
        document.getElementById('btn-mode-edit').click();
        await h.sleep(60);
      }
    },
  });

  // --- La puce « Date du jour » : les réglages d'une bulle sur une colonne Date (25/11, « la date du jour n'a pas d'option de mise en forme de date ») ---
  // Sans réglage, la puce écrit « 12/09/2026 » comme avant, dans les deux langues ; son réglage (`data-chip-date`, du JSON : { preset?, day?, month?, year?, words? }) est celui d'une bulle sur une colonne
  // Date (VariableFormat.DATE_PRESETS, les boutons J / M / A, « Lettres »), et une barre au clic de la puce (js/floating-toolbars.js:createTimeChipToolbar) le choisit, dans le document comme dans un champ texte
  // (suite fieldEditor). Le jour est celui de l'appareil : ces cas le figent au samedi 12 septembre 2026.
  const dateChipHtml = (date, extra) => {
    const el = document.createElement('span');
    el.className = 'smart-chip';
    el.setAttribute('contenteditable', 'false');
    el.setAttribute('data-chip-kind', 'date');
    if (date !== undefined) el.setAttribute('data-chip-date', typeof date === 'string' ? date : JSON.stringify(date));
    Object.keys(extra || {}).forEach(name => el.setAttribute(name, extra[name]));
    el.textContent = 'date';
    return el.outerHTML;
  };
  const readDate = (date, extra) => atClock(23, 30, () => previewText('<p>' + dateChipHtml(date, extra) + '</p>'));

  cases.push({
    id: 'chip_date_writes_the_chosen_style',
    description: 'La puce « Date du jour » écrit le jour de l\'appareil dans son réglage (data-chip-date) comme une bulle sur une colonne Date : sans réglage - ou avec un réglage vide, illisible ou inconnu - « 12/09/2026 » comme avant ; chaque préréglage (« 12/9/26 », « 2026-09-12 », « 12 sept. 2026 », « 12 septembre 2026 », avec le jour de la semaine) ; le jour, le mois ou l\'année relâchés ; « Lettres » ; les trois composants relâchés ne laissent pas une date vide ; le réglage de l\'heure n\'agit pas sur la date et celui de la date n\'agit pas sur l\'heure ; en anglais « 12/09/2026 » reste l\'écriture de départ, « 09/12/2026 » est un préréglage',
    run: async (h) => {
      await h.resetEditor();
      const rows = [];
      for (const [label, date, expected] of [
        ['sans réglage : comme avant', undefined, '12/09/2026'], ['réglage vide', '{}', '12/09/2026'], ['JSON illisible', '{pas du json', '12/09/2026'], ['réglage qui n\'est pas un objet', '"iso"', '12/09/2026'],
        ['préréglage inconnu', { preset: 'bogus' }, '12/09/2026'], ['clé inconnue', { colour: 'red' }, '12/09/2026'], ['jour « vrai » : ne dit rien', { day: true }, '12/09/2026'],
        ['« 12/09/2026 » choisi en français', { preset: 'dmy_slash_full' }, '12/09/2026'], ['« 12/9/26 »', { preset: 'dmy_slash_short' }, '12/9/26'], ['ISO', { preset: 'iso' }, '2026-09-12'],
        ['« 12 sept. 2026 »', { preset: 'd_mmm_yyyy' }, '12 sept. 2026'], ['« 12 septembre 2026 »', { preset: 'd_mmmm_yyyy' }, '12 septembre 2026'],
        ['jour de la semaine abrégé', { preset: 'ddd_d_mmm_yyyy' }, 'sam. 12 sept. 2026'], ['jour de la semaine en entier', { preset: 'dddd_d_mmmm_yyyy' }, 'samedi 12 septembre 2026'],
        ['mois relâché', { month: false }, '12/2026'], ['jour et mois relâchés', { day: false, month: false }, '2026'], ['année relâchée', { year: false }, '12/09'],
        ['mois en lettres sans jour', { preset: 'd_mmmm_yyyy', day: false }, 'septembre 2026'], ['mois en lettres sans année', { preset: 'd_mmmm_yyyy', year: false }, '12 septembre'],
        ['les trois composants relâchés : la date entière', { day: false, month: false, year: false }, '12/09/2026'],
        ['« Lettres »', { words: true }, 'douze/neuf/deux mille vingt-six'], ['« Lettres » avec le mois écrit', { preset: 'd_mmmm_yyyy', words: true }, 'douze septembre deux mille vingt-six'],
      ]) rows.push([label, await readDate(date), expected]);
      rows.push(['l\'heure réglée sur la date n\'agit pas', await readDate(undefined, { 'data-chip-time': 'ampm' }), '12/09/2026'],
        ['la date réglée sur l\'heure n\'agit pas', await atClock(23, 30, () => previewText('<p>' + chipHtml('time').replace('contenteditable', 'data-chip-date=\'{"preset":"iso"}\' contenteditable') + '</p>')), '23:30']);
      // Le jour est celui de l'appareil à minuit passé comme à la veille de minuit : jamais celui d'un autre fuseau.
      rows.push(['une minute après minuit', await atClock(0, 1, () => previewText('<p>' + dateChipHtml({ preset: 'iso' }) + '</p>')), '2026-09-12'], ['une minute avant minuit', await atClock(23, 59, () => previewText('<p>' + dateChipHtml({ preset: 'iso' }) + '</p>')), '2026-09-12']);
      const first = async hour => { const RealDate = window.Date; const frozen = new RealDate(2026, 11, 1, hour, 0, 0).getTime(); window.Date = class extends RealDate { constructor(...args) { if (args.length) super(...args); else super(frozen); } static now() { return frozen; } }; try { return await previewText('<p>' + dateChipHtml({ preset: 'd_mmmm_yyyy' }) + ' ' + dateChipHtml({ preset: 'd_mmmm_yyyy', words: true }) + '</p>'); } finally { window.Date = RealDate; } };
      rows.push(['le premier du mois s\'écrit « 1er », « premier » en lettres', await first(10), '1er décembre 2026 premier décembre deux mille vingt-six']);
      const en = await inLang('en', async () => {
        const out = [];
        for (const [label, date, expected] of [
          ['sans réglage : jour d\'abord comme avant', undefined, '12/09/2026'], ['« 09/12/2026 » est un préréglage', { preset: 'dmy_slash_full' }, '09/12/2026'], ['« 9/12/26 »', { preset: 'dmy_slash_short' }, '9/12/26'],
          ['« September 12, 2026 »', { preset: 'd_mmmm_yyyy' }, 'September 12, 2026'], ['jour de la semaine en entier', { preset: 'dddd_d_mmmm_yyyy' }, 'Saturday, September 12, 2026'],
          ['« Lettres »', { words: true }, 'twelve/nine/two thousand twenty-six'], ['mois relâché', { month: false }, '12/2026'],
        ]) out.push(['en anglais : ' + label, await readDate(date), expected]);
        return out;
      });
      const failed = wrongRows(rows.concat(en));
      return { pass: failed.length === 0, notes: JSON.stringify(failed) };
    },
  });

  cases.push({
    id: 'chip_date_setting_comes_back_from_the_html_and_no_other_chip_carries_it',
    description: 'Le réglage d\'une puce « Date du jour » est enregistré dans le modèle (data-chip-date) et relu tel quel ; une puce sans réglage - ou dont le réglage ne règle rien - s\'enregistre comme avant, sans cet attribut ; un préréglage inconnu, une clé inconnue et une valeur qui ne dit rien sont écartés ; une autre puce (l\'heure) ne le porte pas, même collée avec lui ; la puce d\'un champ texte l\'écrit de la même façon',
    run: async (h) => {
      await h.resetEditor();
      Editor.setHTML('<p>' + dateChipHtml({ preset: 'iso', month: false, words: true }) + ' ' + dateChipHtml() + ' ' + dateChipHtml({ preset: 'bogus', colour: 'red', day: true }) + ' ' + chipHtml('time').replace('contenteditable', 'data-chip-date=\'{"preset":"iso"}\' contenteditable') + '</p>');
      await h.sleep(100);
      const html = Editor.getHTML();
      const written = html.match(/data-chip-date="[^"]*"/g) || [];
      const nodes = [];
      EditorCore.getEditor().state.doc.descendants(node => { if (node.type.name === 'smartChip') nodes.push(node.attrs.kind + ':' + JSON.stringify(node.attrs.date)); });
      const html2 = Editor.getHTML();
      const element = (kind, date) => { const el = document.createElement('span'); el.className = 'smart-chip'; el.setAttribute('data-chip-kind', kind); if (date) el.setAttribute('data-chip-date', date); return el; };
      const json = JSON.stringify;
      const checks = {
        written: json(written) === json(['data-chip-date="{&quot;preset&quot;:&quot;iso&quot;,&quot;month&quot;:false,&quot;words&quot;:true}"']),
        nodes: json(nodes) === json(['date:{"preset":"iso","month":false,"words":true}', 'date:null', 'date:null', 'time:null']),
        stable: html2 === html,
        plainChip: /data-chip-kind="date"(?! data-chip-date)[^>]*>/.test(html) && !/data-chip-kind="time"[^>]*data-chip-date/.test(html),
        attrsOf: json([EditorNodes.smartChipAttrsOf(element('date', '{"preset":"iso"}')), EditorNodes.smartChipAttrsOf(element('date')), EditorNodes.smartChipAttrsOf(element('date', '{}')), EditorNodes.smartChipAttrsOf(element('time', '{"preset":"iso"}')), EditorNodes.smartChipAttrsOf(element('email', '{"words":true}'))])
          === json([{ kind: 'date', date: { preset: 'iso' } }, { kind: 'date' }, { kind: 'date' }, { kind: 'time' }, { kind: 'email' }]),
        htmlOf: EditorNodes.smartChipHtml({ kind: 'date', date: { preset: 'iso' } }).includes('data-chip-date="{&quot;preset&quot;:&quot;iso&quot;}"') && !EditorNodes.smartChipHtml({ kind: 'date' }).includes('data-chip-date')
          && !EditorNodes.smartChipHtml({ kind: 'date', date: null }).includes('data-chip-date') && !EditorNodes.smartChipHtml({ kind: 'date', date: {} }).includes('data-chip-date') && !EditorNodes.smartChipHtml({ kind: 'time', date: { preset: 'iso' } }).includes('data-chip-date'),
        field: (() => {
          const stored = FieldCodec.toStored([{ text: 'Le ' }, { chip: { kind: 'date', date: { preset: 'iso' } } }]);
          const back = FieldCodec.itemsOf(stored);
          return FieldCodec.isRich(stored) && stored.includes('data-chip-date') && json(back[1].chip) === json({ kind: 'date', date: { preset: 'iso' } })
            && !FieldCodec.sameItems([{ chip: { kind: 'date' } }], [{ chip: { kind: 'date', date: { preset: 'iso' } } }]) && FieldCodec.sameItems([{ chip: { kind: 'date' } }], [{ chip: { kind: 'date', date: null } }])
            && FieldCodec.sameItems([{ chip: { kind: 'date', date: { preset: 'iso' } } }], [{ chip: { kind: 'date', date: { preset: 'iso' } } }]);
        })(),
      };
      const failed = Object.keys(checks).filter(key => !checks[key]);
      return { pass: failed.length === 0, notes: failed.join(', ') || json({ html, nodes, written }) };
    },
  });

  // La barre de la puce « Date du jour » : sélectionnée (un clic), elle montre les boutons J / M / A, la liste des écritures et « Lettres » d'une bulle sur une colonne Date, sur ce que la puce écrit.
  const dateBars = () => Array.from(document.querySelectorAll('.v2-timechip-toolbar.visible'));
  const datePanel = () => (dateBars()[0] ? dateBars()[0].querySelector('[data-chip-panel="date"]') : null);
  const dateSelect = () => (dateBars()[0] ? dateBars()[0].querySelector('select[data-role="chip-date"]') : null);
  const dateButton = action => (dateBars()[0] ? dateBars()[0].querySelector('button[data-action="' + action + '"]') : null);
  const dateSetting = () => { const found = []; EditorCore.getEditor().state.doc.descendants(node => { if (node.type.name === 'smartChip' && node.attrs.kind === 'date') found.push(node.attrs.date); }); return found[0]; };
  const chooseDate = async (h, value) => { const select = dateSelect(); select.value = value; select.dispatchEvent(new Event('input', { bubbles: true })); await h.sleep(80); };
  // Un clic de la souris sur un bouton de la barre : la barre agit au mousedown (EditorCore.createFloatingPanel), qui n'ôte pas la sélection de l'éditeur.
  const pressDate = async (h, action) => { const button = dateButton(action); button.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); button.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true })); await h.sleep(80); };
  const stateOfDateBar = () => ({
    panelShown: !!datePanel() && !datePanel().hidden, timeHidden: dateBars()[0] ? dateBars()[0].querySelector('select[data-role="chip-time"]').hidden : null,
    value: dateSelect() && dateSelect().value, parts: ['day', 'month', 'year'].map(part => dateButton('chip-date-part:' + part).classList.contains('is-active') + '/' + dateButton('chip-date-part:' + part).getAttribute('aria-pressed')),
    words: dateButton('chip-date-words').classList.contains('is-active') + '/' + dateButton('chip-date-words').getAttribute('aria-pressed'),
  });

  cases.push({
    id: 'chip_date_bar_opens_on_the_chip_and_sets_the_writing',
    description: 'Un clic sur la puce « Date du jour » ouvre sa barre : J, M et A allumés, la liste des écritures (12/09/2026, 12/9/26, 2026-09-12, 12 sept. 2026...) sur « 12/09/2026 » tant que rien n\'est réglé - sans doublon, la même écriture n\'y est qu\'une fois -, « Lettres » éteint ; choisir une écriture, relâcher un composant ou allumer « Lettres » la pose sans fermer la barre, la Lecture l\'écrit, le dernier composant allumé ne se relâche pas, revenir à l\'écriture de départ retire l\'attribut, un seul « Annuler » rend le réglage d\'avant ; l\'heure et l\'e-mail ont leur barre sans ces réglages',
    run: async (h) => {
      const ed = await selectChip(h, 'date');
      if (!ed) return { pass: false, notes: 'puce introuvable' };
      const steps = {};
      steps.open = Object.assign({ bars: dateBars().length, options: Array.from(dateSelect().options).map(o => o.value + '=' + o.textContent), title: dateSelect().title, partTitles: ['day', 'month', 'year'].map(part => dateButton('chip-date-part:' + part).title), wordsTitle: dateButton('chip-date-words').title }, stateOfDateBar());
      await chooseDate(h, 'iso');
      steps.iso = Object.assign({ date: dateSetting(), open: dateBars().length, stored: /data-chip-date="[^"]*iso/.test(Editor.getHTML()), read: await atClock(23, 30, () => previewText(Editor.getHTML())) }, stateOfDateBar());
      await pressDate(h, 'chip-date-part:month');
      steps.noMonth = Object.assign({ date: dateSetting(), read: await atClock(23, 30, () => previewText(Editor.getHTML())) }, stateOfDateBar());
      await pressDate(h, 'chip-date-part:day');
      steps.onlyYear = Object.assign({ date: dateSetting() }, stateOfDateBar());
      await pressDate(h, 'chip-date-part:year');
      steps.lastStays = Object.assign({ date: dateSetting() }, stateOfDateBar());
      await pressDate(h, 'chip-date-part:month');
      await pressDate(h, 'chip-date-part:day');
      steps.allBack = Object.assign({ date: dateSetting() }, stateOfDateBar());
      await pressDate(h, 'chip-date-words');
      steps.words = Object.assign({ date: dateSetting(), read: await atClock(23, 30, () => previewText(Editor.getHTML())) }, stateOfDateBar());
      await pressDate(h, 'chip-date-words');
      steps.wordsOff = Object.assign({ date: dateSetting() }, stateOfDateBar());
      await chooseDate(h, 'dmy_chip');
      steps.reset = Object.assign({ date: dateSetting(), stored: /data-chip-date/.test(Editor.getHTML()) }, stateOfDateBar());
      await chooseDate(h, 'd_mmmm_yyyy');
      steps.long = Object.assign({ date: dateSetting(), read: await atClock(23, 30, () => previewText(Editor.getHTML())) }, stateOfDateBar());
      // ProseMirror groupe les gestes faits à moins de 500 ms : la pause fait du dernier geste son propre pas d'historique.
      await h.sleep(700);
      await pressDate(h, 'chip-date-words');
      ed.commands.undo();
      await h.sleep(120);
      steps.undone = Object.assign({ date: dateSetting() }, stateOfDateBar());
      const timeEd = await selectChip(h, 'time');
      steps.timeChip = { bars: dateBars().length, selected: !!timeEd && !!timeEd.state.selection.node, panel: stateOfDateBar().panelShown, timeList: dateBars()[0] ? !dateBars()[0].querySelector('select[data-role="chip-time"]').hidden : null };
      const mailEd = await selectChip(h, 'email');
      steps.emailChip = { bars: dateBars().length, selected: !!mailEd && !!mailEd.state.selection.node, panel: stateOfDateBar().panelShown, timeList: dateBars()[0] ? !dateBars()[0].querySelector('select[data-role="chip-time"]').hidden : null };
      await selectChip(h, 'date');
      EditorCore.getEditor().commands.setTextSelection(1);
      await h.sleep(120);
      steps.deselected = { bars: dateBars().length };
      const json = JSON.stringify;
      const checks = {
        open: steps.open.bars === 1 && json(steps.open.options) === json(['dmy_chip=12/09/2026', 'dmy_slash_short=12/9/26', 'iso=2026-09-12', 'd_mmm_yyyy=12 sept. 2026', 'd_mmmm_yyyy=12 septembre 2026', 'ddd_d_mmm_yyyy=mar. 12 sept. 2026', 'dddd_d_mmmm_yyyy=mardi 12 septembre 2026'])
          && steps.open.title === 'Format de date' && steps.open.panelShown && steps.open.timeHidden && steps.open.value === 'dmy_chip' && json(steps.open.parts) === json(['true/true', 'true/true', 'true/true']) && steps.open.words === 'false/false'
          && json(steps.open.partTitles) === json(['Afficher/masquer le jour', 'Afficher/masquer le mois', 'Afficher/masquer l’année']) && steps.open.wordsTitle === 'Écriture en toutes lettres',
        iso: json(steps.iso.date) === json({ preset: 'iso' }) && steps.iso.value === 'iso' && steps.iso.open === 1 && steps.iso.stored && steps.iso.read.startsWith('Le ') && steps.iso.read.includes('2026-09-12'),
        noMonth: json(steps.noMonth.date) === json({ preset: 'iso', month: false }) && json(steps.noMonth.parts) === json(['true/true', 'false/false', 'true/true']) && steps.noMonth.read.includes('2026-12'),
        onlyYear: json(steps.onlyYear.date) === json({ preset: 'iso', day: false, month: false }) && json(steps.onlyYear.parts) === json(['false/false', 'false/false', 'true/true']),
        lastStays: json(steps.lastStays.date) === json({ preset: 'iso', day: false, month: false }) && json(steps.lastStays.parts) === json(['false/false', 'false/false', 'true/true']),
        allBack: json(steps.allBack.date) === json({ preset: 'iso' }) && json(steps.allBack.parts) === json(['true/true', 'true/true', 'true/true']),
        words: json(steps.words.date) === json({ preset: 'iso', words: true }) && steps.words.words === 'true/true' && steps.words.read.includes('deux mille vingt-six-neuf-douze'),
        wordsOff: json(steps.wordsOff.date) === json({ preset: 'iso' }) && steps.wordsOff.words === 'false/false',
        reset: steps.reset.date === null && steps.reset.value === 'dmy_chip' && !steps.reset.stored,
        long: json(steps.long.date) === json({ preset: 'd_mmmm_yyyy' }) && steps.long.value === 'd_mmmm_yyyy' && steps.long.read.includes('12 septembre 2026'),
        undo: json(steps.undone.date) === json({ preset: 'd_mmmm_yyyy' }) && steps.undone.words === 'false/false',
        // Les autres puces ont aussi une barre (« Mise en forme conditionnelle », js/conditional-style-window.js), sans les réglages de la date.
        noDateSettingsOnOthers: steps.timeChip.selected && steps.timeChip.bars === 1 && steps.timeChip.panel === false && steps.timeChip.timeList === true && steps.emailChip.selected && steps.emailChip.bars === 1 && steps.emailChip.panel === false && steps.emailChip.timeList === false,
        closes: steps.deselected.bars === 0,
      };
      return { pass: Object.values(checks).every(Boolean), notes: json({ checks, steps }) };
    },
  });

  cases.push({
    id: 'chip_date_bar_in_an_english_page_lists_each_writing_once',
    lang: 'en',
    description: 'Page qui démarre en anglais : la liste « Date format » de la puce « Today’s date » propose « 12/09/2026 » (l\'écriture de départ, jour d\'abord, comme avant), « 09/12/2026 » (un préréglage), « 9/12/26 », « 2026-09-12 », « Sep 12, 2026 »... - chaque écriture une fois -, sur « 12/09/2026 » tant que rien n\'est réglé ; choisir « 09/12/2026 » pose le préréglage et la Lecture écrit « 09/12/2026 », revenir à « 12/09/2026 » le retire ; « Lettres » s\'appelle « Words »',
    run: async (h) => {
      await h.resetEditor();
      Editor.setHTML('<p>' + dateChipHtml() + '</p>');
      await h.sleep(150);
      const ed = EditorCore.getEditor();
      document.querySelector('.tiptap').focus();
      let pos = -1;
      ed.state.doc.descendants((node, p) => { if (node.type.name === 'smartChip') pos = p; });
      ed.commands.setNodeSelection(pos);
      await h.sleep(150);
      const seen = Object.assign({ lang: I18n.getLang(), options: dateSelect() ? Array.from(dateSelect().options).map(o => o.value + '=' + o.textContent) : null, title: dateSelect() && dateSelect().title, wordsLabel: dateButton('chip-date-words') && dateButton('chip-date-words').textContent, label: document.querySelector('.tiptap .smart-chip') && document.querySelector('.tiptap .smart-chip').textContent }, stateOfDateBar());
      seen.readStart = await atClock(23, 30, () => previewText(Editor.getHTML()));
      await chooseDate(h, 'dmy_slash_full');
      seen.us = { date: dateSetting(), value: dateSelect().value, read: await atClock(23, 30, () => previewText(Editor.getHTML())) };
      await chooseDate(h, 'dmy_chip');
      seen.back = { date: dateSetting(), value: dateSelect().value, read: await atClock(23, 30, () => previewText(Editor.getHTML())) };
      const json = JSON.stringify;
      const checks = {
        lang: seen.lang === 'en', label: seen.label === 'Today’s date',
        options: json(seen.options) === json(['dmy_chip=12/09/2026', 'dmy_slash_full=09/12/2026', 'dmy_slash_short=9/12/26', 'iso=2026-09-12', 'd_mmm_yyyy=Sep 12, 2026', 'd_mmmm_yyyy=September 12, 2026', 'ddd_d_mmm_yyyy=Sat, Sep 12, 2026', 'dddd_d_mmmm_yyyy=Saturday, September 12, 2026']),
        title: seen.title === 'Date format', wordsLabel: seen.wordsLabel === 'Words', start: seen.value === 'dmy_chip' && seen.readStart === '12/09/2026',
        us: json(seen.us.date) === json({ preset: 'dmy_slash_full' }) && seen.us.value === 'dmy_slash_full' && seen.us.read === '09/12/2026',
        back: seen.back.date === null && seen.back.value === 'dmy_chip' && seen.back.read === '12/09/2026',
      };
      return { pass: Object.values(checks).every(Boolean), notes: json({ checks, seen }) };
    },
  });

  // Les exports lisent le réglage comme la Lecture : le vrai PDF et le vrai Word écrivent la date dans l'écriture choisie, dans le corps comme dans le pied de page. Le jour est celui de l'appareil, relevé
  // avant et après l'appel : un minuit qui passe entre-temps ne fausse rien.
  cases.push({
    id: 'chip_date_setting_is_written_in_pdf_and_word_body_and_footer',
    description: 'Puce « Date du jour » réglée : le vrai PDF et le vrai Word écrivent le jour de l\'appareil dans l\'écriture choisie - « 2026-09-12 » (ISO) dans le corps, « 12 septembre 2026 » dans le pied de page - et « 12/09/2026 » sans réglage, comme avant',
    run: async (h) => {
      const previousLang = I18n.getLang();
      try {
        I18n.setLang('fr');
        const days = () => { const d = new Date(); const two = n => String(n).padStart(2, '0'); const months = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']; return { dmy: two(d.getDate()) + '/' + two(d.getMonth() + 1) + '/' + d.getFullYear(), iso: d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()), long: (d.getDate() === 1 ? '1er' : d.getDate()) + ' ' + months[d.getMonth()] + ' ' + d.getFullYear() }; };
        const read = async (bodyDate, footerDate) => {
          const hf = { enabled: true, differentFirstPage: false, header: { default: '', first: '' }, footer: { default: '<p>Pied de ' + dateChipHtml(footerDate) + '.</p>', first: '' } };
          const body = '<p>Reçu le ' + dateChipHtml(bodyDate) + '.</p>';
          const before = days();
          const pdf = await h.exportPdfContent(body, hf);
          const footer = typeof pdf.docDefinition.footer === 'function' ? pdf.docDefinition.footer(1, 1) : null;
          const docx = await h.exportDocxParts(body, hf);
          const footerPart = docx.part('word/footer1.xml');
          const got = {
            pdfBody: h.findTextBlocks(pdf.content, b => h.blockPlainText(b).includes('Reçu le')).map(b => h.blockPlainText(b)).join(' | '),
            pdfFooter: h.findTextBlocks(footer, b => h.blockPlainText(b).includes('Pied de')).map(b => h.blockPlainText(b)).join(' | '),
            docxBody: docx.doc.documentElement.textContent,
            docxFooter: footerPart ? footerPart.documentElement.textContent : '',
          };
          const after = days();
          const wrote = (text, lead, style) => [before[style], after[style]].some(day => text.includes(lead + day + '.'));
          return { got, ok: wrote(got.pdfBody, 'Reçu le ', 'iso') && wrote(got.docxBody, 'Reçu le ', 'iso') && wrote(got.pdfFooter, 'Pied de ', 'long') && wrote(got.docxFooter, 'Pied de ', 'long') };
        };
        const set = await read({ preset: 'iso' }, { preset: 'd_mmmm_yyyy' });
        const plain = await (async () => {
          const before = days();
          const pdf = await h.exportPdfContent('<p>Reçu le ' + dateChipHtml() + '.</p>', null);
          const text = h.findTextBlocks(pdf.content, b => h.blockPlainText(b).includes('Reçu le')).map(b => h.blockPlainText(b)).join(' | ');
          return { text, ok: [before.dmy, days().dmy].some(day => text.includes('Reçu le ' + day + '.')) };
        })();
        return { pass: set.ok && plain.ok, notes: JSON.stringify({ set, plain }) };
      } finally {
        I18n.setLang(previousLang);
        document.getElementById('btn-mode-edit').click();
        await h.sleep(60);
      }
    },
  });

  // --- Un « # » qui n'est pas une variable (12/11) : la liste « # » se ferme à la croix ou à Échap, et Entrée redevient un saut de ligne ---
  // Avant : la liste, ouverte dès que le curseur est derrière un « # » (« Lot # »), gardait Entrée : impossible de passer à la ligne sans poser la première variable de la liste.
  const listShown = () => { const box = document.getElementById('autocomplete-box'); return !!box && box.style.display !== 'none'; };
  // Une touche envoyée à l'éditeur, comme le navigateur ; vrai si elle a été prise (par la liste ou par l'éditeur).
  function pressInEditor(key, options) {
    const event = new KeyboardEvent('keydown', Object.assign({ key, bubbles: true, cancelable: true }, options));
    document.querySelector('.tiptap').dispatchEvent(event);
    return event.defaultPrevented;
  }
  // Ce que le document porte : un texte par paragraphe, avec ses nœuds en ligne (`hardBreak`, `varBadge`, `smartChip`) à leur place.
  const shapeOfDocument = () => EditorCore.getEditor().getJSON().content.map(node => node.type + ':' + (node.content || []).map(inline => (inline.type === 'text' ? inline.text : inline.type)).join('|'));
  // Un « # » en fin de texte, derrière un mot : « Lot # ». Un « # » seul sur sa ligne n'est pas ce cas : Entrée y est une règle de saisie de TipTap (un titre vide), sans rapport avec la liste.
  // La liste « # » n'a de lignes dans l'onglet des variables que si le document a une table : le faux Grist en reçoit une, rendue à la fin du cas.
  const HASH_TABLE = 'ChHashDossiers';
  async function withHashTable(body) {
    window.__gristStub.setVariables(HASH_TABLE, { Titre: 'Text', Statut: 'Text' });
    window.__gristStub.setRows(HASH_TABLE, [{ id: 1, Titre: 'Dossier A', Statut: 'Urgent' }]);
    await GristAPI.refreshSchema();
    try {
      return await body();
    } finally {
      window.__gristStub.dropTable(HASH_TABLE);
      await GristAPI.refreshSchema();
    }
  }
  const hashCase = entry => Object.assign({}, entry, { run: h => withHashTable(() => entry.run(h)) });
  async function openLotHash(h) {
    await h.focusAtEnd();
    await h.typeText('Lot #');
    await h.sleep(120);
  }
  const closeCross = () => document.querySelector('#autocomplete-box .ac-close');
  const pressCross = () => {
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    const cross = closeCross();
    if (cross) cross.dispatchEvent(event);
    return !!cross && event.defaultPrevented;
  };

  const crossCase = {
    id: 'hash_list_cross_closes_it_and_enter_breaks_the_line',
    description: 'Derrière un « # » qui n\'est pas une variable, la croix de la liste « # » la ferme (nom et info-bulle dans la langue de la page, hors de l\'ordre de tabulation, sans voler le focus de l\'éditeur) et Entrée passe alors à la ligne : rien n\'est posé',
    run: async (h) => {
      try {
        await h.resetEditor();
        await openLotHash(h);
        await h.sleep(120);
        const cross = closeCross();
        const label = I18n.getLang() === 'en' ? 'Close the list (Esc)' : 'Fermer la liste (Échap)';
        const opened = { shown: listShown(), cross: !!cross, label: cross && cross.getAttribute('aria-label'), title: cross && cross.title, tabIndex: cross && cross.tabIndex, tag: cross && cross.tagName };
        const keptFocus = pressCross();
        await h.sleep(80);
        const closed = { shown: listShown(), shape: shapeOfDocument() };
        const taken = pressInEditor('Enter');
        await h.sleep(80);
        const afterEnter = { shown: listShown(), shape: shapeOfDocument(), taken };
        const checks = {
          opened: opened.shown && opened.cross && opened.tag === 'BUTTON' && opened.label === label && opened.title === label && opened.tabIndex === -1,
          keptFocus,
          closed: !closed.shown && JSON.stringify(closed.shape) === JSON.stringify(['paragraph:Lot #']),
          enterBreaksTheLine: afterEnter.taken && !afterEnter.shown && JSON.stringify(afterEnter.shape) === JSON.stringify(['paragraph:Lot #', 'paragraph:']),
        };
        const failed = Object.keys(checks).filter(k => !checks[k]);
        return { pass: failed.length === 0, notes: failed.join(', ') || JSON.stringify({ lang: I18n.getLang(), opened, closed, afterEnter }) };
      } finally {
        await h.resetEditor();
      }
    },
  };
  cases.push(hashCase(crossCase), hashCase(Object.assign({}, crossCase, {
    id: 'hash_list_cross_is_called_close_the_list_in_an_english_page',
    lang: 'en',
    description: 'Dans une page qui démarre en anglais, la croix de la liste « # » s\'appelle « Close the list (Esc) » et fait la même chose : elle ferme la liste, Entrée passe à la ligne',
  })));

  cases.push(hashCase({
    id: 'hash_list_escape_closes_it_and_enter_breaks_the_line',
    description: 'Échap ferme la liste « # » ouverte derrière un « # » de texte, et Entrée passe alors à la ligne sans poser de variable (la liste fermée ne garde plus ses lignes ni la touche Entrée)',
    run: async (h) => {
      await h.resetEditor();
      await openLotHash(h);
      await h.sleep(120);
      const opened = listShown();
      pressInEditor('Escape');
      await h.sleep(80);
      const closed = listShown();
      const taken = pressInEditor('Enter');
      await h.sleep(80);
      const shape = shapeOfDocument();
      return { pass: opened && !closed && taken && JSON.stringify(shape) === JSON.stringify(['paragraph:Lot #', 'paragraph:']) && !listShown(), notes: JSON.stringify({ opened, closed, taken, shape }) };
    },
  }));

  cases.push(hashCase({
    id: 'hash_list_stays_closed_while_typing_and_reopens_on_a_new_hash',
    description: 'Une fois fermée (croix), la liste « # » reste fermée tant qu\'on écrit à la suite du même « # », même ce qui nomme une colonne (« #Tit ») - Entrée passe à la ligne -, un nouveau « # » la rouvre, et l\'onglet des puces choisi avant la fermeture ne reste pas : elle repart des variables',
    run: async (h) => {
      const activeTab = () => (listShown() ? document.querySelector('#autocomplete-box .ac-tab.active').dataset.tab : null);
      await h.resetEditor();
      await openLotHash(h);
      await h.sleep(120);
      pressCross();
      await h.sleep(80);
      // « Tit » nomme la colonne « Titre » : sans la croix la liste se rouvrirait sur elle.
      await h.typeText('Tit');
      await h.sleep(80);
      const stillClosed = !listShown();
      const taken = pressInEditor('Enter');
      await h.sleep(80);
      const afterEnter = shapeOfDocument();
      await h.typeText('#');
      await h.sleep(120);
      const reopened = { shown: listShown(), tab: activeTab() };
      // Les puces choisies, la liste fermée à la croix : le « # » suivant rouvre les variables.
      document.querySelector('#autocomplete-box .ac-tab[data-tab="chips"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      await h.sleep(40);
      const onChips = activeTab();
      pressCross();
      await h.sleep(80);
      pressInEditor('Enter');
      await h.sleep(80);
      await h.typeText('#');
      await h.sleep(120);
      const again = { shown: listShown(), tab: activeTab() };
      const pass = stillClosed && taken && JSON.stringify(afterEnter) === JSON.stringify(['paragraph:Lot #Tit', 'paragraph:']) && reopened.shown && reopened.tab === 'variables' && onChips === 'chips' && again.shown && again.tab === 'variables';
      return { pass, notes: JSON.stringify({ stillClosed, taken, afterEnter, reopened, onChips, again }) };
    },
  }));

  cases.push(hashCase({
    id: 'hash_list_modified_enter_keeps_its_meaning_and_plain_enter_still_picks',
    description: 'La liste « # » ouverte laisse passer Maj + Entrée et Ctrl + Entrée (le saut de ligne de l\'éditeur : un retour à la ligne, rien de posé, comme dans les listes « § » et « @ »), et Entrée seule pose toujours la ligne choisie, sur la même ligne du document',
    run: async (h) => {
      const round = async (options) => {
        await h.resetEditor();
        await openLotHash(h);
        await h.sleep(120);
        const opened = listShown();
        pressInEditor('Enter', options);
        await h.sleep(80);
        return { opened, shape: shapeOfDocument() };
      };
      const shift = await round({ shiftKey: true });
      const ctrl = await round({ ctrlKey: true });
      const plain = await round({});
      await h.resetEditor();
      const breaks = r => r.opened && r.shape.length === 1 && r.shape[0] === 'paragraph:Lot #|hardBreak';
      const picked = plain.opened && plain.shape.length === 1 && /varBadge|smartChip/.test(plain.shape[0]) && !plain.shape[0].includes('hardBreak');
      return { pass: breaks(shift) && breaks(ctrl) && picked, notes: JSON.stringify({ shift, ctrl, plain }) };
    },
  }));

  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.chips = cases;
})();
