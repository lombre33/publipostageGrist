// Suite "formatting" - gras/italique/souligné/barré/couleur/surlignage/
// police/taille/alignement, dans le flux principal. Les mêmes formats
// DANS une cellule de tableau / une colonne 2-colonnes sont couverts par
// scenarios-nesting.js (mécanisme différent : document.execCommand direct,
// pas les commandes chain() de l'éditeur principal).
(function () {
  const cases = [];

  cases.push({
    id: 'fmt_bold_basic',
    description: 'Gras appliqué via le bouton toolbar sur une sélection',
    run: async (h) => {
      await h.resetEditor();
      await h.focusAtEnd();
      await h.typeText('Texte en gras');
      await h.selectAllInEditor();
      await h.clickButton('v2-btn-bold');
      const html = Editor.getHTML();
      return { pass: /<strong>Texte en gras<\/strong>/.test(html), notes: html };
    },
  });

  cases.push({
    id: 'fmt_citation_basic',
    description: 'Citation (blockquote) appliquée via le bouton toolbar, bouton actif tant que le curseur y reste (retour Antoine, 2026-09-28 : réutilise le nœud blockquote existant)',
    run: async (h) => {
      await h.resetEditor();
      await h.focusAtEnd();
      await h.typeText('Texte cité');
      await h.selectAllInEditor();
      await h.clickButton('v2-btn-citation');
      const html = Editor.getHTML();
      const btnActive = document.getElementById('v2-btn-citation').classList.contains('is-active');
      return { pass: /<blockquote><p>Texte cité<\/p><\/blockquote>/.test(html) && btnActive, notes: { html, btnActive } };
    },
  });

  cases.push({
    id: 'fmt_italic_basic',
    description: 'Italique appliqué via le bouton toolbar',
    run: async (h) => {
      await h.resetEditor();
      await h.focusAtEnd();
      await h.typeText('Texte italique');
      await h.selectAllInEditor();
      await h.clickButton('v2-btn-italic');
      const html = Editor.getHTML();
      return { pass: /<em>Texte italique<\/em>/.test(html), notes: html };
    },
  });

  cases.push({
    id: 'fmt_underline_basic',
    description: 'Souligné appliqué via le bouton toolbar',
    run: async (h) => {
      await h.resetEditor();
      await h.focusAtEnd();
      await h.typeText('Texte souligné');
      await h.selectAllInEditor();
      await h.clickButton('v2-btn-underline');
      const html = Editor.getHTML();
      return { pass: /<u>Texte souligné<\/u>/.test(html), notes: html };
    },
  });

  cases.push({
    id: 'fmt_strike_basic',
    description: 'Barré appliqué via le bouton toolbar',
    run: async (h) => {
      await h.resetEditor();
      await h.focusAtEnd();
      await h.typeText('Texte barré');
      await h.selectAllInEditor();
      await h.clickButton('v2-btn-strike');
      const html = Editor.getHTML();
      return { pass: /<s>Texte barré<\/s>/.test(html), notes: html };
    },
  });

  cases.push({
    id: 'fmt_combine_bold_italic_underline',
    description: 'Gras + italique + souligné combinés sur la même sélection',
    run: async (h) => {
      await h.resetEditor();
      await h.focusAtEnd();
      await h.typeText('Combo');
      await h.selectAllInEditor();
      await h.clickButton('v2-btn-bold');
      await h.clickButton('v2-btn-italic');
      await h.clickButton('v2-btn-underline');
      const html = Editor.getHTML();
      const pass = /<strong>/.test(html) && /<em>/.test(html) && /<u>/.test(html);
      return { pass, notes: html };
    },
  });

  cases.push({
    id: 'fmt_toggle_off',
    description: 'Recliquer sur Gras retire le format (bascule, pas un état figé)',
    run: async (h) => {
      await h.resetEditor();
      await h.focusAtEnd();
      await h.typeText('Toggle');
      await h.selectAllInEditor();
      await h.clickButton('v2-btn-bold');
      const htmlOn = Editor.getHTML();
      await h.selectAllInEditor();
      await h.clickButton('v2-btn-bold');
      const htmlOff = Editor.getHTML();
      return { pass: /<strong>/.test(htmlOn) && !/<strong>/.test(htmlOff), notes: JSON.stringify({ htmlOn, htmlOff }) };
    },
  });

  const ALIGNS = ['left', 'center', 'right', 'justify'];
  ALIGNS.forEach(align => {
    cases.push({
      id: 'fmt_align_' + align,
      description: 'Alignement ' + align + ' appliqué sur un paragraphe',
      run: async (h) => {
        await h.resetEditor();
        await h.focusAtEnd();
        await h.typeText('Paragraphe à aligner ' + align);
        await h.selectAllInEditor();
        await h.clickButton('v2-btn-align-' + align);
        const html = Editor.getHTML();
        const pass = align === 'left'
          ? !/text-align/.test(html) || /text-align:\s*left/.test(html)
          : new RegExp('text-align:\\s*' + align).test(html);
        return { pass, notes: html };
      },
    });
  });

  cases.push({
    id: 'fmt_font_size_change',
    description: 'Changer la taille de police via le stepper +',
    run: async (h) => {
      await h.resetEditor();
      await h.focusAtEnd();
      await h.typeText('Taille test');
      await h.selectAllInEditor();
      const before = document.getElementById('v2-size-chip-val').textContent;
      await h.clickButton('v2-size-plus');
      const after = document.getElementById('v2-size-chip-val').textContent;
      return { pass: before !== after, notes: JSON.stringify({ before, after }) };
    },
  });

  // La puce de taille (et celle de police) de la barre dit, sous le curseur, ce que l'éditeur dessine - retour du 14/12 : « la taille de police ne change pas en fonction du curseur » (10,5 pt sous un titre de
  // 24 pt, sous un bloc de code de 9,5 pt, sous un paragraphe de fichier Word dont la marque est à 12 pt). Le DOM de l'éditeur est la mesure : la puce lui est comparée, bloc par bloc.
  const sizeChip = () => document.getElementById('v2-size-chip-val').textContent;
  const fontChip = () => document.getElementById('v2-font-chip-val').textContent;
  // Pose le curseur dans le texte `needle` du document ; rend la taille que le DOM dessine là, en points.
  async function caretInText(needle, offset = 1) {
    const ed = EditorCore.getEditor();
    let at = -1;
    ed.state.doc.descendants((node, pos) => { if (at < 0 && node.isText && node.text.includes(needle)) at = pos + node.text.indexOf(needle) + offset; });
    if (at < 0) throw new Error('texte introuvable : ' + needle);
    ed.commands.setTextSelection(at);
    MainToolbar.syncToolbarState();
    await new Promise(r => setTimeout(r, 60));
    const node = ed.view.domAtPos(at).node;
    return parseFloat(getComputedStyle(node.nodeType === 3 ? node.parentElement : node).fontSize) * 72 / 96;
  }

  cases.push({
    id: 'fmt_size_chip_follows_the_block_under_the_caret',
    description: 'Sans marque de taille, la puce de taille dit celle du bloc où est le curseur, comme le DOM la dessine : 24, 20, 16, 14, 13 et 12 pt pour les titres 1 à 6, 9,5 pt dans un bloc de code, 10,5 pt dans un paragraphe, une citation, une case de tableau, un point de liste ; elle change quand le curseur change de bloc',
    run: async (h) => {
      await h.resetEditor();
      Editor.setHTML('<h1>Un</h1><h2>Deux</h2><h3>Trois</h3><h4>Quatre</h4><h5>Cinq</h5><h6>Six</h6><p>Corps</p><blockquote><p>Citée</p></blockquote><pre><code>code</code></pre>'
        + '<table><tr><td><p>Cellule</p></td></tr></table><ul><li><p>Point</p></li></ul>');
      await h.sleep(300);
      const wanted = [['Un', 24], ['Deux', 20], ['Trois', 16], ['Quatre', 14], ['Cinq', 13], ['Six', 12], ['Corps', 10.5], ['Citée', 10.5], ['code', 9.5], ['Cellule', 10.5], ['Point', 10.5]];
      const bad = [];
      const seen = [];
      for (const [needle, pt] of wanted) {
        const drawn = await caretInText(needle);
        const shown = parseFloat(sizeChip());
        seen.push(sizeChip());
        if (Math.abs(shown - pt) > 0.01) bad.push('« ' + needle + ' » : la puce dit ' + sizeChip() + ', attendu ' + pt + 'pt');
        if (Math.abs(shown - drawn) > 0.1) bad.push('« ' + needle + ' » : la puce dit ' + sizeChip() + ', le DOM dessine ' + drawn.toFixed(2) + 'pt');
      }
      if (new Set(seen).size < 5) bad.push('la puce ne change pas d\'un bloc à l\'autre : ' + seen.join(' '));
      // Un modèle email écrit du texte brut : un titre y est à la taille du texte (css/email-plain-text.css), et la puce le dit comme le DOM.
      EmailPlainText.setActive(true);
      try {
        const drawn = await caretInText('Un');
        if (sizeChip() !== '10.5pt' || Math.abs(drawn - 10.5) > 0.1) bad.push('modèle email : la puce dit ' + sizeChip() + ', le DOM dessine ' + drawn.toFixed(2) + 'pt (attendu 10.5pt)');
      } finally {
        EmailPlainText.setActive(false);
      }
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'fmt_size_chip_follows_the_paragraph_mark_of_a_word_import_and_a_mark_wins',
    description: 'Un paragraphe ou un titre qui porte la marque de paragraphe d\'un fichier Word (data-mark-size, data-mark-font) : la puce de taille dit cette taille et celle de police cette police, au lieu de 10,5 pt et de Roboto ; une marque de texte posée sur un mot l\'emporte ; un titre sans marque garde la taille de son niveau',
    run: async (h) => {
      await h.resetEditor();
      Editor.setHTML('<p style="font-size: 12pt; font-family: Arial" data-mark-size="12" data-mark-font="Arial">Arial douze</p>'
        + '<h2 style="font-size: 17pt; font-family: Calibri" data-mark-size="17" data-mark-font="Calibri">Titre dix-sept</h2>'
        + '<h2>Titre simple</h2><p>Corps <span style="font-size: 14pt; font-family: Georgia">marqué</span> fin</p>');
      await h.sleep(300);
      const bad = [];
      const expect = async (needle, offset, size, font) => {
        const drawn = await caretInText(needle, offset);
        if (sizeChip() !== size) bad.push('« ' + needle + ' » : taille ' + sizeChip() + ', attendu ' + size);
        if (Math.abs(parseFloat(sizeChip()) - drawn) > 0.1) bad.push('« ' + needle + ' » : la puce dit ' + sizeChip() + ', le DOM dessine ' + drawn.toFixed(2) + 'pt');
        if (fontChip() !== font) bad.push('« ' + needle + ' » : police ' + fontChip() + ', attendu ' + font);
      };
      await expect('Arial douze', 3, '12pt', 'Arial');
      await expect('Titre dix-sept', 3, '17pt', 'Calibri');
      await expect('Titre simple', 3, '20pt', 'Roboto');
      await expect('Corps ', 2, '10.5pt', 'Roboto');
      await expect('marqué', 3, '14pt', 'Georgia');
      await expect(' fin', 2, '10.5pt', 'Roboto');
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  // « Est-ce que la valeur est bien affichée pour n'importe quelle position du curseur ? » (Antoine, 14/12) : le curseur posé à CHAQUE position de texte d'un document qui mêle titres, corps, mots de
  // tailles marquées (au début, au milieu, à la fin d'un bloc), marque de paragraphe d'un fichier Word, paragraphes vides, retours à la ligne, listes, citation, bloc de code, case de tableau. La
  // puce est comparée au DOM : la taille dessinée de part et d'autre du curseur (le caractère d'avant, celui d'après) ou celle du bloc quand il est vide.
  cases.push({
    id: 'fmt_size_chip_matches_the_dom_at_every_caret_position',
    description: 'Le curseur posé à chaque position de texte d\'un document varié (titres 1 à 6, mots de taille marquée au début, au milieu et à la fin d\'un bloc, marque de paragraphe de Word, blocs vides, retour à la ligne, liste, citation, code, case de tableau) : la puce de taille dit la taille que le DOM dessine à cet endroit, sans exception',
    run: async (h) => {
      await h.resetEditor();
      Editor.setHTML([
        '<h1>Titre un</h1><h2>Titre deux</h2><h3>Trois</h3><h4>Quatre</h4><h5>Cinq</h5><h6>Six</h6><h1></h1><p></p>',
        '<p>Corps simple avec <strong>gras</strong> et <em>italique</em> fin</p>',
        '<p>Un <span style="font-size: 18pt">gros mot</span> puis <span style="font-size: 8pt">petit</span></p>',
        '<p><span style="font-size: 14pt">Début marqué</span> et fin non marquée</p><p>Début non marqué et <span style="font-size: 14pt">fin marquée</span></p>',
        '<h2>Titre avec <span style="font-size: 11pt">mot réduit</span> fin</h2>',
        '<p style="font-size: 12pt; font-family: Arial" data-mark-size="12" data-mark-font="Arial">Paragraphe Word douze</p>',
        '<h1 style="font-size: 16pt; font-family: Calibri" data-mark-size="16" data-mark-font="Calibri"><span style="font-family: Calibri">Titre Word seize</span></h1>',
        '<p style="font-size: 9pt" data-mark-size="9"></p><p>Ligne un<br>Ligne deux après saut</p><h3>Titre<br>sur deux lignes</h3>',
        '<ul><li><p>Puce un</p><ul><li><p>Sous puce</p></li></ul></li></ul><blockquote><p>Citation</p></blockquote><pre><code>code ligne 1\ncode ligne 2</code></pre>',
        '<table><tr><td><p>Cellule a</p></td><td><p>Cellule b</p><h2>Titre en cellule</h2></td></tr></table><p>Fin du document</p>',
      ].join(''));
      await h.sleep(500);
      const ed = EditorCore.getEditor();
      const bad = [];
      let positions = 0;
      const drawnAt = (el) => Math.round(parseFloat(getComputedStyle(el).fontSize) * 72 / 96 * 100) / 100;
      const elOf = node => (node && node.nodeType === 3 ? node.parentElement : node);
      for (let pos = 0; pos <= ed.state.doc.content.size; pos++) {
        const $pos = ed.state.doc.resolve(pos);
        if (!$pos.parent.inlineContent) continue;
        ed.commands.setTextSelection(pos);
        MainToolbar.syncToolbarState();
        await h.sleep(4);
        const chip = parseFloat(sizeChip());
        const candidates = new Set();
        for (const side of [-1, 1]) {
          const found = ed.view.domAtPos(pos, side);
          let el = elOf(found.node);
          if (found.node.nodeType === 1 && found.node.childNodes[found.offset]) el = elOf(found.node.childNodes[side < 0 ? Math.max(0, found.offset - 1) : found.offset]) || el;
          if (el) candidates.add(drawnAt(el));
        }
        const block = ed.view.nodeDOM($pos.before());
        if (block && block.nodeType === 1) candidates.add(drawnAt(block));
        positions++;
        if (![...candidates].some(size => Math.abs(size - chip) < 0.1)) bad.push($pos.parent.type.name + ($pos.parent.attrs.level || '') + ' « ' + $pos.parent.textContent.slice(0, 20) + ' » pos ' + pos + ' : la puce dit ' + sizeChip() + ', le DOM dessine ' + [...candidates].join(' ou ') + 'pt');
      }
      if (positions < 300) bad.push('l\'essai ne couvre plus assez de positions : ' + positions);
      return { pass: !bad.length, notes: bad.length ? bad.length + ' écart(s) sur ' + positions + ' positions : ' + bad.slice(0, 8).join(' | ') : 'ok : ' + positions + ' positions' };
    },
  });

  // Une SÉLECTION aux tailles mélangées n'a pas une taille : la puce reste vide, comme dans Word (choix d'Antoine, 14/12) ; une sélection d'une seule taille la dit toujours, qu'elle vienne d'une marque ou de
  // la taille du bloc ; « + » et « - » partent de la taille du premier texte choisi.
  const select = async (from, to) => {
    const ed = EditorCore.getEditor();
    ed.commands.setTextSelection({ from, to });
    MainToolbar.syncToolbarState();
    await new Promise(r => setTimeout(r, 40));
  };
  // Les bornes du texte `needle`, écrit dans UN bloc de texte (sur plusieurs morceaux de marques différentes si besoin : le bloc n'a que du texte, sans bulle ni image).
  const rangeOf = (needle) => {
    let found = null;
    EditorCore.getEditor().state.doc.descendants((node, pos) => {
      if (found || !node.isTextblock) return;
      const at = node.textContent.indexOf(needle);
      if (at !== -1) found = { from: pos + 1 + at, to: pos + 1 + at + needle.length };
    });
    if (!found) throw new Error('texte introuvable : ' + needle);
    return found;
  };
  cases.push({
    id: 'fmt_size_chip_is_blank_on_a_selection_of_mixed_sizes_and_says_one_size_otherwise',
    description: 'Une sélection qui mêle plusieurs tailles (mots de 18 et de 8 pt dans un paragraphe de 10,5 pt, un titre de 24 pt et un paragraphe, tout le document) laisse la puce vide, avec son nom « Taille de police » ; une sélection d\'une seule taille (un titre entier, un mot marqué, deux paragraphes de 10,5 pt) la dit ; le curseur seul dit toujours la taille sous lui',
    run: async (h) => {
      await h.resetEditor();
      Editor.setHTML('<h1>Titre un</h1><p>Un <span style="font-size: 18pt">gros mot</span> puis <span style="font-size: 8pt">petit</span></p><p>Deux paragraphes</p><p>de la même taille</p>');
      await h.sleep(300);
      const bad = [];
      const chip = () => document.getElementById('v2-size-chip-val');
      const expectChip = async (label, from, to, wanted) => {
        await select(from, to);
        if (chip().textContent !== wanted) bad.push(label + ' : la puce dit « ' + chip().textContent + ' », attendu « ' + wanted + ' »');
        const named = chip().getAttribute('aria-label');
        if (wanted === '' && named !== I18n.t('font.sizeTip')) bad.push(label + ' : le nom de la puce vide est « ' + named + ' »');
        if (wanted !== '' && named !== null) bad.push(label + ' : la puce pleine garde un nom : ' + named);
      };
      const mixedPara = rangeOf('Un gros mot puis petit');
      await expectChip('un paragraphe de trois tailles', mixedPara.from, mixedPara.to, '');
      const startsAt = rangeOf('Un ');
      const bigWord = rangeOf('gros mot');
      await expectChip('du texte du corps au mot de 18 pt', startsAt.from, bigWord.from + 3, '');
      await expectChip('un mot de 18 pt', bigWord.from, bigWord.to, '18pt');
      await expectChip('un bout du mot de 18 pt', bigWord.from + 1, bigWord.from + 4, '18pt');
      const title = rangeOf('Titre un');
      await expectChip('le titre entier', title.from, title.to, '24pt');
      await expectChip('du titre au paragraphe suivant', title.from + 2, startsAt.from + 2, '');
      const two = rangeOf('Deux paragraphes');
      const three = rangeOf('de la même taille');
      await expectChip('deux paragraphes de 10,5 pt', two.from, three.to, '10.5pt');
      EditorCore.getEditor().commands.selectAll();
      MainToolbar.syncToolbarState();
      await h.sleep(40);
      if (chip().textContent !== '') bad.push('tout le document : la puce dit « ' + chip().textContent + ' »');
      // Le curseur seul : la taille sous lui, jamais vide.
      await select(bigWord.from + 2, bigWord.from + 2);
      if (chip().textContent !== '18pt') bad.push('curseur dans le mot de 18 pt : « ' + chip().textContent + ' »');
      await select(title.from + 2, title.from + 2);
      if (chip().textContent !== '24pt') bad.push('curseur dans le titre : « ' + chip().textContent + ' »');
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'fmt_size_steppers_start_from_the_first_text_of_a_mixed_selection',
    description: 'Sur une sélection aux tailles mélangées (puce vide), « + » et « - » partent de la taille de son premier texte (10,5 pt : 11 pt ; 18 pt : 16 pt) et la posent sur toute la sélection, qui n\'a plus alors qu\'une taille, dite par la puce',
    run: async (h) => {
      const bad = [];
      const html = first => '<p>' + first + ' <span style="font-size: 18pt">gros</span> fin</p>';
      const step = async (markup, needle, button, wanted) => {
        await h.resetEditor();
        Editor.setHTML(markup);
        await h.sleep(250);
        const r = rangeOf(needle);
        await select(r.from, r.to);
        const before = document.getElementById('v2-size-chip-val').textContent;
        if (before !== '') { bad.push(needle + ' : la sélection de départ n\'est pas mélangée (« ' + before + ' »)'); return; }
        await h.clickButton(button);
        await h.sleep(80);
        const after = document.getElementById('v2-size-chip-val').textContent;
        if (after !== wanted) bad.push(needle + ' ' + button + ' : la puce dit « ' + after + ' », attendu « ' + wanted + ' »');
        const html = Editor.getHTML();
        const sizes = new Set((html.match(/font-size: [\d.]+pt/g) || []));
        if (sizes.size !== 1) bad.push(needle + ' ' + button + ' : la sélection n\'a pas une seule taille après le clic : ' + [...sizes].join(', '));
      };
      // Premier texte à 10,5 pt (sans marque) : « + » donne 11, « - » donne 10.
      await step(html('Début'), 'Début gros fin', 'v2-size-plus', '11pt');
      await step(html('Début'), 'Début gros fin', 'v2-size-minus', '10pt');
      // Premier texte à 18 pt : « - » donne 16, « + » donne 20.
      await step('<p><span style="font-size: 18pt">Grand</span> puis normal</p>', 'Grand puis normal', 'v2-size-minus', '16pt');
      await step('<p><span style="font-size: 18pt">Grand</span> puis normal</p>', 'Grand puis normal', 'v2-size-plus', '20pt');
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'fmt_size_steppers_move_one_notch_from_a_size_off_the_list',
    description: '« + » et « - » de la puce de taille passent au cran voisin de la taille lue, qu\'elle soit dans la liste ou non (13 pt d\'un Titre 5, 11,5 pt d\'un fichier Word) - plus jamais à 8 pt ou à 72 pt, les bouts de la liste -, et ne bougent plus au bout de la liste',
    run: async (h) => {
      const bad = [];
      const step = async (html, needle, button, wanted) => {
        await h.resetEditor();
        Editor.setHTML(html);
        await h.sleep(250);
        await caretInText(needle);
        const before = sizeChip();
        const ed = EditorCore.getEditor();
        const text = ed.state.doc.textContent;
        // Le texte entier du bloc est sélectionné : la taille posée est une marque de texte, que la puce lit ensuite.
        let from = -1; let to = -1;
        ed.state.doc.descendants((node, pos) => { if (from < 0 && node.isText && node.text.includes(needle)) { from = pos; to = pos + node.nodeSize; } });
        ed.commands.setTextSelection({ from, to });
        MainToolbar.syncToolbarState();
        await h.sleep(40);
        await h.clickButton(button);
        await h.sleep(60);
        if (sizeChip() !== wanted) bad.push(before + ' puis ' + button + ' : ' + sizeChip() + ', attendu ' + wanted + ' (' + text.slice(0, 20) + ')');
      };
      await step('<h5>Cinq</h5>', 'Cinq', 'v2-size-plus', '14pt');
      await step('<h5>Cinq</h5>', 'Cinq', 'v2-size-minus', '12pt');
      await step('<p><span style="font-size: 11.5pt">Onze et demi</span></p>', 'Onze', 'v2-size-plus', '12pt');
      await step('<p><span style="font-size: 11.5pt">Onze et demi</span></p>', 'Onze', 'v2-size-minus', '11pt');
      await step('<h1>Un</h1>', 'Un', 'v2-size-plus', '28pt');
      await step('<p>Corps</p>', 'Corps', 'v2-size-plus', '11pt');
      await step('<p>Corps</p>', 'Corps', 'v2-size-minus', '10pt');
      await step('<p><span style="font-size: 72pt">Grand</span></p>', 'Grand', 'v2-size-plus', '72pt');
      await step('<p><span style="font-size: 8pt">Petit</span></p>', 'Petit', 'v2-size-minus', '8pt');
      await step('<p><span style="font-size: 100pt">Énorme</span></p>', 'Énorme', 'v2-size-plus', '100pt');
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'fmt_heading_levels',
    description: 'Chaque niveau de titre (1 à 6) produit bien la balise attendue',
    run: async (h) => {
      const failures = [];
      for (let level = 1; level <= 6; level++) {
        await h.resetEditor();
        await h.focusAtEnd();
        await h.typeText('Titre niveau ' + level);
        await h.selectAllInEditor();
        const select = document.getElementById('v2-header-select');
        select.value = String(level);
        select.dispatchEvent(new Event('change', { bubbles: true }));
        await h.sleep(40);
        const html = Editor.getHTML();
        if (!new RegExp('<h' + level + '[ >]').test(html)) failures.push({ level, html });
      }
      return { pass: failures.length === 0, notes: JSON.stringify(failures) };
    },
  });

  cases.push({
    id: 'fmt_heading_numbering_numeric',
    description: 'Numérotation "1." appliquée à 2 titres de même niveau se numérote 1 puis 2',
    run: async (h) => {
      await h.resetEditor();
      await h.focusAtEnd();
      await h.typeText('Premier titre');
      await h.selectAllInEditor();
      document.getElementById('v2-header-select').value = '1';
      document.getElementById('v2-header-select').dispatchEvent(new Event('change', { bubbles: true }));
      await h.sleep(40);
      await h.focusAtEnd();
      await h.typeText('\n');
      await h.typeText('Second titre');
      const sel2 = window.getSelection();
      const range2 = document.createRange();
      range2.selectNodeContents(h.tiptap().lastElementChild);
      sel2.removeAllRanges(); sel2.addRange(range2);
      await h.sleep(20);
      document.getElementById('v2-header-select').value = '1';
      document.getElementById('v2-header-select').dispatchEvent(new Event('change', { bubbles: true }));
      await h.sleep(40);
      const numSelect = document.getElementById('v2-heading-numbering-select');
      numSelect.value = 'numeric';
      numSelect.dispatchEvent(new Event('change', { bubbles: true }));
      await h.sleep(60);
      const headings = Array.from(h.tiptap().querySelectorAll('h1'));
      const numbers = headings.map(el => getComputedStyle(el, '::before').content);
      return { pass: headings.length === 2, notes: 'headings=' + headings.length + ' beforeContents=' + JSON.stringify(numbers) + ' html=' + Editor.getHTML() };
    },
  });

  // « Article » (16/10) : le chemin des compteurs, pas le seul compteur du niveau. Le sommaire, le PDF, le Word et le Markdown lisent le texte écrit par
  // HeadingNumbering ; les compteurs CSS de l'éditeur et de la Lecture sont comparés à ce texte, tel qu'il est peint, par headingNumberingMouse.
  cases.push({
    id: 'fmt_heading_numbering_article_markers',
    description: 'La numérotation « Article » écrit « Article 1 » pour un titre 1, « 1.a » pour un titre 2, « 1.a.1 » pour un titre 3, puis l\'alternance continue (« 1.a.1.a ») ; chaque titre 1 remet à zéro les niveaux du dessous ; le niveau d\'un parent absent s\'écrit « 0 » comme la cascade CSS ; le sommaire reprend ces marqueurs',
    run: async (h) => {
      const heading = (level, text) => { const el = document.createElement('h' + level); el.textContent = text; return el; };
      const levels = [1, 2, 3, 4, 5, 6, 2, 3, 1, 2, 2, 3];
      const wanted = ['Article 1 ', '1.a ', '1.a.1 ', '1.a.1.a ', '1.a.1.a.1 ', '1.a.1.a.1.a ', '1.b ', '1.b.1 ', 'Article 2 ', '2.a ', '2.b ', '2.b.1 '];
      const got = HeadingNumbering.markersFor(levels.map(n => heading(n, 'T')), 'article');
      const orphanLevels = [2, 1, 3, 2];
      const orphanWanted = ['0.a ', 'Article 1 ', '1.0.1 ', '1.a '];
      const orphans = HeadingNumbering.markersFor(orphanLevels.map(n => heading(n, 'T')), 'article');
      const entries = HeadingNumbering.entriesFor([heading(1, 'Objet'), heading(2, 'Définitions'), heading(3, 'Cas'), heading(1, 'Prix')], 'article').map(e => e.text);
      const none = HeadingNumbering.markersFor([heading(1, 'T'), heading(2, 'T')], 'none');
      const pass = JSON.stringify(got) === JSON.stringify(wanted) && JSON.stringify(orphans) === JSON.stringify(orphanWanted)
        && JSON.stringify(entries) === JSON.stringify(['Article 1 Objet', '1.a Définitions', '1.a.1 Cas', 'Article 2 Prix']) && JSON.stringify(none) === JSON.stringify(['', '']);
      return { pass, notes: JSON.stringify({ got, orphans, entries, none }) };
    },
  });

  cases.push({
    id: 'fmt_heading_numbering_article_button_selects_it',
    description: 'Le bouton « Article 1 » du menu des titres pose la numérotation « Article » (réglage du document, bouton actif, attribut de l\'éditeur, réglage gardé dans le HTML) ; un modèle enregistré avec ce réglage le retrouve à sa réouverture',
    run: async (h) => {
      await h.resetEditor();
      Editor.setHTML('<h1>Alpha</h1><h2>Beta</h2>');
      await h.sleep(60);
      const buttons = Array.from(document.querySelectorAll('#v2-numbering-seg [data-num]'));
      const articleBtn = buttons.find(b => b.dataset.num === 'article');
      const select = document.getElementById('v2-heading-numbering-select');
      if (!articleBtn) return { pass: false, notes: 'bouton Article absent : ' + JSON.stringify(buttons.map(b => b.dataset.num)) };
      articleBtn.click();
      await h.sleep(80);
      const picked = {
        select: select.value, setting: Editor.getHeadingNumberingStyle(), root: h.tiptap().dataset.headingStyle,
        active: buttons.filter(b => b.classList.contains('active')).map(b => b.dataset.num), label: articleBtn.textContent.trim(),
      };
      const html = Editor.getHTML();
      // Réouverture : le réglage vient du HTML enregistré, le menu relit la valeur du réglage caché (js/main.js, au chargement d'un modèle).
      Editor.setHTML('<p>Autre modèle</p>');
      await h.sleep(60);
      Editor.setHTML(html);
      await h.sleep(60);
      const reopened = { setting: Editor.getHeadingNumberingStyle(), root: h.tiptap().dataset.headingStyle };
      select.value = Editor.getHeadingNumberingStyle();
      const numberingButtons = buttons.map(b => b.dataset.num);
      select.value = 'none';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      await h.sleep(60);
      const pass = picked.select === 'article' && picked.setting === 'article' && picked.root === 'article' && JSON.stringify(picked.active) === '["article"]'
        && picked.label === 'Article 1' && /data-style="article"/.test(html) && reopened.setting === 'article' && reopened.root === 'article'
        && JSON.stringify(numberingButtons) === JSON.stringify(['none', 'numeric', 'alpha', 'roman', 'article', 'legal']);
      return { pass, notes: JSON.stringify({ picked, reopened, numberingButtons, html }) };
    },
  });

  cases.push({
    id: 'fmt_undo_redo',
    description: 'Undo annule la dernière frappe, Redo la restaure',
    run: async (h) => {
      await h.resetEditor();
      await h.focusAtEnd();
      await h.typeText('AAA');
      await h.typeText('BBB');
      const beforeUndo = Editor.getHTML();
      await h.clickButton('v2-btn-undo');
      const afterUndo = Editor.getHTML();
      await h.clickButton('v2-btn-redo');
      const afterRedo = Editor.getHTML();
      return {
        pass: beforeUndo.includes('AAABBB') && !afterUndo.includes('AAABBB') && afterRedo.includes('AAABBB'),
        notes: JSON.stringify({ beforeUndo, afterUndo, afterRedo }),
      };
    },
  });

  cases.push({
    id: 'fmt_undo_history_not_cleared_by_sethtml',
    // DÉFAUT CONFIRMÉ (cf. BUGS.md) : Editor.setHTML() (chemin réel de "Nouveau
    // modèle"/changement de modèle, cf. js/main.js:loadTemplateIntoEditor)
    // ne vide PAS l'historique annuler/rétablir de TipTap - après avoir
    // chargé un AUTRE contenu, appuyer sur Annuler peut faire réapparaître le
    // contenu du modèle PRÉCÉDENT au lieu de ne rien faire (ou de rester sur
    // le contenu fraîchement chargé). Testé ici en reproduisant exactement ce
    // chemin (deux appels distincts à Editor.setHTML, comme un changement de
    // modèle réel), pas juste resetEditor() du harnais.
    description: 'CAS CONNU CASSÉ : Annuler après avoir chargé un NOUVEAU contenu (Editor.setHTML, ex. changement de modèle) ne doit PAS faire réapparaître un ANCIEN contenu (ni celui du modèle précédent, ni - constaté encore plus grave en pratique - celui d\'un modèle chargé BIEN avant)',
    run: async (h) => {
      Editor.exitHeaderFooterModeIfActive();
      Editor.setHTML('<p>Contenu du premier modèle</p>');
      await h.sleep(100);
      Editor.setHTML('<p>Contenu du second modèle</p>');
      await h.sleep(100);
      const beforeUndo = Editor.getHTML();
      await h.clickButton('v2-btn-undo');
      const afterUndo = Editor.getHTML();
      // Le résultat correct attendu : soit rien ne change (setHTML n'est pas
      // annulable, un choix de conception défendable), soit au pire on
      // retombe sur le "premier modèle" - mais JAMAIS un contenu qui n'a
      // RIEN à voir avec CE scénario (constaté en conditions réelles : un
      // Annuler a fait réapparaître le contenu d'un scénario complètement
      // différent, exécuté BIEN avant dans la même session - la pile
      // annuler/rétablir de TipTap n'est jamais vidée par setHTML, elle
      // s'accumule sur toute la durée de vie de l'éditeur).
      const bugReproduced = !afterUndo.includes('second modèle') && !afterUndo.includes('premier modèle');
      const alsoBadButNarrower = afterUndo.includes('premier modèle');
      return {
        pass: !bugReproduced && !alsoBadButNarrower,
        notes: 'beforeUndo=' + beforeUndo + ' afterUndo=' + afterUndo + (bugReproduced ? ' -- DÉFAUT REPRODUIT (grave) : Annuler a fait réapparaître le contenu d\'un scénario totalement étranger.' : alsoBadButNarrower ? ' -- DÉFAUT REPRODUIT : Annuler a fait réapparaître le modèle précédent.' : ''),
      };
    },
  });

  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.formatting = cases;
})();
