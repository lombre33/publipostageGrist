// Suite "lastLine" - la dernière ligne d'un paragraphe justifié reprend ses espaces entières quand elle tient ainsi (js/last-line-spacing.js, css/editor-v2.css), comme dans Word.
// En mise en page « comme Word », une ligne justifiée resserre ses espaces de 24 % pour y faire tenir un mot de plus ; la justification rend ensuite aux espaces ce qui reste de la
// ligne, SAUF à la dernière, que le navigateur ne justifie pas (banc LibreOffice, note d'Antoine : 23 % des mots décalés de 3 à 14 px, tous en dernière ligne d'un paragraphe justifié).
//  1) l'ÉDITEUR : une décoration ProseMirror (jamais écrite dans le document) sur le dernier bout de ligne, refaite après une pause de frappe ;
//  2) la MESURE (`LastLineSpacing.applyTo`, la Lecture) contre un ORACLE qui n'a aucun point commun avec elle : le début de la dernière ligne cherché caractère par caractère, et la
//     preuve par la hauteur (le paragraphe, avec des espaces entières sur sa dernière ligne, a-t-il une ligne de plus ?) ;
//  3) la LECTURE : les <span class="pp-last-line"> posés avant la mise en page.
(function () {
  const cases = [];
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const WAIT_MS = () => LastLineSpacing.DEBOUNCE_MS + 450;
  const WORDS = ['projet', 'avenant', 'comité', 'financement', 'convention', 'subvention', 'recherche', 'université', 'dotation', 'et', 'de', 'la', 'des', 'mission'];
  const JUSTIFIED = 'text-align: justify; font-family: Arial; font-size: 11pt';
  // `count` mots tirés au sort (graine fixe) : la dernière ligne change de longueur d'un paragraphe à l'autre.
  function text(count, seed) {
    let state = seed;
    return Array.from({ length: count }, () => { state = (state * 1103515245 + 12345) % 2147483648; return WORDS[state % WORDS.length]; }).join(' ');
  }
  const paragraph = (count, seed) => '<p style="' + JUSTIFIED + '" data-mark-font="Arial" data-mark-size="11">' + text(count, seed) + '</p>';
  // Des paragraphes de 3 à 90 mots : la dernière ligne va de quelques mots à presque toute la ligne (elle ne tient alors qu'resserrée).
  const COUNTS = [3, 7, 12, 19, 26, 31, 38, 44, 49, 55, 61, 68, 74, 80, 87, 93, 101, 108, 117, 126];
  const document20 = () => COUNTS.map((count, index) => paragraph(count, 101 + index)).join('');

  async function wordLayout(h, on) {
    await h.resetEditor();
    PageLayout.setWordLayout(on ? { header: 12.5, footer: 12.5 } : null);
    OrientationToggle.sync();
    h.setA4Preview(true);
    document.dispatchEvent(new CustomEvent('pp:pageLayoutChanged'));
    await sleep(250);
  }
  const editorParagraphs = () => Array.from(document.querySelectorAll('#editor-container .tiptap p[style*="justify"]'));
  // Le même texte sans la décoration : une feuille de style qui rend aux espaces le resserrement du paragraphe (aucune modification du DOM de ProseMirror).
  function withoutDecoration(run) {
    const style = document.createElement('style');
    style.textContent = 'html.pp-word-layout .tiptap .pp-last-line { word-spacing: inherit !important; }';
    document.head.appendChild(style);
    try { return run(); } finally { style.remove(); }
  }
  // Les lignes d'un élément : le haut de chaque caractère visible, regroupé (±3 px).
  function lineTops(el) {
    const tops = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (let i = 0; i < node.length; i++) {
        range.setStart(node, i); range.setEnd(node, i + 1);
        const rect = Array.from(range.getClientRects()).find(r => r.width > 0);
        if (rect && !tops.some(t => Math.abs(t - rect.top) < 3)) tops.push(rect.top);
      }
    }
    return tops;
  }
  const spacingOf = el => parseFloat(getComputedStyle(el).wordSpacing);
  // La largeur du texte de l'éditeur (sa feuille moins ses marges) : un paragraphe posé hors de l'éditeur doit couper ses lignes aux mêmes endroits.
  function contentWidth() {
    const tiptap = document.querySelector('#editor-container .tiptap');
    const style = getComputedStyle(tiptap);
    return Math.round((tiptap.getBoundingClientRect().width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth)) * 100) / 100;
  }

  // === 1) L'éditeur ===================================================================================================================================================
  cases.push({
    id: 'lastline_editor_gives_the_last_line_of_a_justified_paragraph_its_whole_spaces_when_it_fits_that_way',
    description: 'En mise en page Word, la dernière ligne d\'un paragraphe justifié qui tient avec des espaces entières les reprend (une décoration `pp-last-line`, word-spacing 0) : sur UNE ligne, jusqu\'à la fin du paragraphe, sans ligne de plus, le document enregistré ne la contient pas',
    run: async (h) => {
      const was = PageLayout.getWordLayout();
      try {
        await wordLayout(h, true);
        Editor.setHTML(document20());
        await sleep(WAIT_MS());
        const paragraphs = editorParagraphs();
        const decorated = paragraphs.filter(p => p.querySelector('.pp-last-line'));
        const notes = [];
        notes.push('paragraphes ' + paragraphs.length + ', décorés ' + decorated.length);
        if (paragraphs.length !== COUNTS.length) return { pass: false, notes: notes.join(' ; ') };
        if (decorated.length < 6) return { pass: false, notes: notes.join(' ; ') + ' : trop peu de dernières lignes reprennent leurs espaces' };
        const bad = [];
        decorated.forEach((p) => {
          const spans = Array.from(p.querySelectorAll('.pp-last-line'));
          const got = spans.map(span => getComputedStyle(span).wordSpacing);
          if (got.some(value => parseFloat(value) !== 0)) bad.push('espaces ' + got.join('/'));
          if (!(spacingOf(p) < 0)) bad.push('le paragraphe n\'est pas resserré');
          // Jusqu'à la fin du paragraphe : plus rien après le dernier span.
          const last = spans[spans.length - 1];
          const after = document.createRange(); after.setStartAfter(last); after.setEndAfter(p.lastChild);
          if (after.toString().trim()) bad.push('du texte après la décoration : « ' + after.toString().slice(0, 20) + ' »');
          // UNE ligne : la décoration commence au début de la dernière ligne du paragraphe.
          const tops = lineTops(p);
          const spanTops = []; spans.forEach(span => lineTops(span).forEach(t => { if (!spanTops.some(x => Math.abs(x - t) < 3)) spanTops.push(t); }));
          if (spanTops.length !== 1) bad.push('la décoration court sur ' + spanTops.length + ' lignes');
          else if (Math.abs(spanTops[0] - tops[tops.length - 1]) > 3) bad.push('la décoration n\'est pas sur la dernière ligne');
        });
        // Aucune ligne de plus : même hauteur avec et sans la décoration.
        const withDeco = decorated.map(p => p.getBoundingClientRect().height);
        const without = withoutDecoration(() => decorated.map(p => p.getBoundingClientRect().height));
        withDeco.forEach((height, i) => { if (Math.abs(height - without[i]) > 0.5) bad.push('hauteur ' + height + ' contre ' + without[i]); });
        // La décoration élargit vraiment la ligne (les espaces ont repris leur place).
        const widths = decorated.map(p => Array.from(p.querySelectorAll('.pp-last-line')).reduce((sum, span) => sum + span.getBoundingClientRect().width, 0));
        const squeezed = withoutDecoration(() => decorated.map(p => Array.from(p.querySelectorAll('.pp-last-line')).reduce((sum, span) => sum + span.getBoundingClientRect().width, 0)));
        const wider = widths.filter((width, i) => width > squeezed[i] + 0.5).length;
        if (wider < decorated.length) bad.push('seulement ' + wider + '/' + decorated.length + ' lignes élargies');
        // Une seconde mesure (un changement de page, une police qui arrive) retrouve les mêmes dernières lignes : une ligne déjà décorée ne se défait pas, pour se refaire à la mesure d'après.
        const marked = () => editorParagraphs().map(p => p.querySelector('.pp-last-line') ? 1 : 0).join('');
        const was1 = marked();
        document.dispatchEvent(new CustomEvent('pp:pageLayoutChanged'));
        await sleep(WAIT_MS());
        const was2 = marked();
        document.dispatchEvent(new CustomEvent('pp:pageLayoutChanged'));
        await sleep(WAIT_MS());
        if (was1 !== was2 || was2 !== marked()) bad.push('les dernières lignes décorées changent à chaque mesure : ' + was1 + ' / ' + was2 + ' / ' + marked());
        // Jamais dans le document.
        if (/pp-last-line/.test(Editor.getHTML())) bad.push('la décoration est écrite dans le HTML du document');
        return { pass: !bad.length, notes: notes.concat(bad.slice(0, 6)).join(' ; ') };
      } finally { PageLayout.setWordLayout(was); }
    },
  });

  cases.push({
    id: 'lastline_editor_keeps_a_last_line_squeezed_when_it_only_fits_squeezed_and_a_left_aligned_paragraph_alone',
    description: 'Une dernière ligne qui n\'entre qu\'resserrée reste resserrée (jamais une ligne de plus : même nombre de lignes avec la décoration que sans) ; un paragraphe à gauche, lui, n\'est pas touché ; sans la mise en page Word, aucune décoration',
    run: async (h) => {
      const was = PageLayout.getWordLayout();
      try {
        await wordLayout(h, true);
        Editor.setHTML(document20() + '<p style="text-align: left">' + text(60, 5) + '</p>');
        await sleep(WAIT_MS());
        const paragraphs = editorParagraphs();
        const left = document.querySelector('#editor-container .tiptap p[style*="left"]');
        const bad = [];
        const without = withoutDecoration(() => paragraphs.map(p => lineTops(p).length));
        paragraphs.forEach((p, i) => { const lines = lineTops(p).length; if (lines !== without[i]) bad.push('paragraphe ' + i + ' : ' + lines + ' lignes contre ' + without[i]); });
        if (!paragraphs.some(p => !p.querySelector('.pp-last-line') && lineTops(p).length > 1)) bad.push('aucun paragraphe de plusieurs lignes ne garde sa dernière ligne resserrée : la mesure ne refuse jamais');
        if (left && left.querySelector('.pp-last-line')) bad.push('un paragraphe à gauche est décoré');
        await wordLayout(h, false);
        Editor.setHTML(document20());
        await sleep(WAIT_MS());
        const plain = document.querySelectorAll('#editor-container .tiptap .pp-last-line').length;
        if (plain) bad.push('hors de la mise en page Word : ' + plain + ' décorations');
        return { pass: !bad.length, notes: bad.slice(0, 6).join(' ; ') || 'dernière ligne resserrée là où elle n\'entre pas autrement' };
      } finally { PageLayout.setWordLayout(was); }
    },
  });

  cases.push({
    id: 'lastline_editor_follows_typing_and_never_writes_the_decoration_into_the_text',
    description: 'On tape à la fin d\'un paragraphe justifié : le texte tapé est dans le document, la décoration est refaite après la pause (sur la nouvelle dernière ligne), le HTML du document n\'en porte aucune trace et Annuler rend le texte d\'avant',
    run: async (h) => {
      const was = PageLayout.getWordLayout();
      try {
        await wordLayout(h, true);
        Editor.setHTML(paragraph(40, 31));
        await sleep(WAIT_MS());
        const before = Editor.getHTML();
        const first = editorParagraphs()[0];
        const bad = [];
        if (!first.querySelector('.pp-last-line')) bad.push('pas de décoration au départ');
        const editor = EditorCore.getEditor();
        editor.commands.focus('end');
        editor.commands.insertContent(' avenant projet');
        await sleep(WAIT_MS());
        const typed = editorParagraphs()[0];
        if (!/avenant projet$/.test(typed.textContent)) bad.push('texte tapé absent : ' + typed.textContent.slice(-30));
        if (/pp-last-line/.test(Editor.getHTML())) bad.push('la décoration est dans le document');
        const tops = lineTops(typed);
        const decorated = Array.from(typed.querySelectorAll('.pp-last-line'));
        if (decorated.length) {
          const spanTops = []; decorated.forEach(span => lineTops(span).forEach(t => { if (!spanTops.some(x => Math.abs(x - t) < 3)) spanTops.push(t); }));
          if (spanTops.length !== 1 || Math.abs(spanTops[0] - tops[tops.length - 1]) > 3) bad.push('la décoration n\'est plus sur la dernière ligne (' + spanTops.length + ' lignes)');
        }
        editor.commands.undo();
        await sleep(WAIT_MS());
        if (Editor.getHTML() !== before) bad.push('Annuler ne rend pas le texte d\'avant');
        return { pass: !bad.length, notes: bad.join(' ; ') || 'décoration suivie, document intact' };
      } finally { PageLayout.setWordLayout(was); }
    },
  });

  // === 2) La mesure, contre un oracle ==================================================================================================================================
  // Un oracle sans rien de commun avec la mesure : le début de la dernière ligne cherché caractère par caractère (le dernier caractère dont le haut change), puis la preuve par la hauteur
  // - on pose `word-spacing: 0` sur ce bout de texte du CLONE du paragraphe, et on regarde s'il prend une ligne de plus.
  function oracleFits(p) {
    const probe = p.cloneNode(true);
    probe.querySelectorAll('.pp-last-line').forEach(span => span.replaceWith(...span.childNodes));
    p.parentNode.appendChild(probe);
    try {
      probe.normalize();
      const walker = document.createTreeWalker(probe, NodeFilter.SHOW_TEXT);
      const chars = []; const range = document.createRange();
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (let i = 0; i < node.length; i++) {
          range.setStart(node, i); range.setEnd(node, i + 1);
          const rect = Array.from(range.getClientRects()).find(r => r.width > 0);
          chars.push({ node, i, top: rect ? rect.top : null });
        }
      }
      const seen = chars.filter(c => c.top !== null);
      const lastTop = seen[seen.length - 1].top;
      const from = seen.find(c => Math.abs(c.top - lastTop) < 3);
      const lines = new Set(seen.map(c => Math.round(c.top / 3))).size;
      const height = probe.getBoundingClientRect().height;
      const piece = document.createElement('span'); piece.style.wordSpacing = '0px';
      const r = document.createRange(); r.setStart(from.node, from.i); r.setEndAfter(probe.lastChild);
      r.surroundContents(piece);
      return { fits: Math.abs(probe.getBoundingClientRect().height - height) < 0.5, lines, spaces: (r.toString().match(/[ \u00a0]/g) || []).length };
    } finally { probe.remove(); }
  }
  cases.push({
    id: 'lastline_measure_agrees_with_an_independent_oracle_on_which_last_lines_fit_with_whole_spaces',
    description: 'La mesure (`LastLineSpacing.applyTo`) contre un oracle indépendant (début de la dernière ligne cherché caractère par caractère, preuve par la hauteur) sur vingt paragraphes de 3 à 126 mots : elle ne pose jamais la classe sur une ligne qui ne tient pas, et en rate au plus un sur les lignes qui tiennent (sa marge de 0,5 px) ; une seule ligne compte aussi',
    run: async (h) => {
      const was = PageLayout.getWordLayout();
      try {
        await wordLayout(h, true);
        const scratch = document.createElement('div');
        scratch.className = 'tiptap';
        scratch.style.cssText = 'position: absolute; left: -20000px; top: 0; padding: 0; border: 0; width: ' + contentWidth() + 'px';
        // Vingt paragraphes de longueurs variées, puis cent trente dont la dernière ligne est faite de petits mots (beaucoup d'espaces) et finit par un mot qui grandit d'un « i » à chaque fois (3 px) : elle traverse la zone, large de quelques pixels, où elle tient resserrée et pas avec ses espaces entières.
        const walk = Array.from({ length: 130 }, (_, k) => '<p style="' + JUSTIFIED + '" data-mark-font="Arial" data-mark-size="11">' + text(24, 9) + ' ' + 'de la et '.repeat(14) + 'i'.repeat(k + 1) + '</p>').join('');
        scratch.innerHTML = document20() + walk;
        document.body.appendChild(scratch);
        try {
          const before = scratch.innerHTML;
          const touched = LastLineSpacing.applyTo(scratch);
          const bad = [];
          let fitting = 0; let missed = 0; let decoratedCount = 0; let refused = 0;
          Array.from(scratch.querySelectorAll('p')).forEach((p, index) => {
            const verdict = oracleFits(p);
            const decorated = !!p.querySelector('.pp-last-line');
            if (decorated) decoratedCount++;
            if (decorated && !verdict.fits) bad.push('paragraphe ' + index + ' : décoré mais la ligne de plus apparaît');
            if (!decorated && verdict.spaces > 0 && !verdict.fits) refused++;
            if (verdict.fits && verdict.spaces > 0) { fitting++; if (!decorated) missed++; }
            if (verdict.spaces === 0 && decorated) bad.push('paragraphe ' + index + ' : décoré sans espace à rendre');
          });
          if (touched !== decoratedCount) bad.push('applyTo dit ' + touched + ', le DOM en a ' + decoratedCount);
          if (missed > 1) bad.push(missed + ' dernières lignes qui tiennent sont restées resserrées (sur ' + fitting + ')');
          if (fitting < 10) bad.push('l\'essai ne contient que ' + fitting + ' dernières lignes qui tiennent');
          if (refused < 1) bad.push('l\'essai ne contient aucune dernière ligne qui n\'entre qu\'resserrée : la mesure n\'est pas mise à l\'épreuve');
          // Rejouer ne change rien, et `clear` rend exactement le HTML d'avant.
          LastLineSpacing.applyTo(scratch);
          if (Array.from(scratch.querySelectorAll('.pp-last-line')).length < decoratedCount) bad.push('rejouer perd des dernières lignes');
          LastLineSpacing.clear(scratch); scratch.normalize();
          if (scratch.innerHTML !== before) bad.push('clear ne rend pas le HTML d\'avant');
          return { pass: !bad.length, notes: bad.slice(0, 6).join(' ; ') || (decoratedCount + ' décorées, ' + fitting + ' qui tiennent, ' + missed + ' ratées, ' + refused + ' qui n\'entrent que resserrées') };
        } finally { scratch.remove(); }
      } finally { PageLayout.setWordLayout(was); }
    },
  });

  cases.push({
    id: 'lastline_a_single_line_paragraph_and_mixed_marks_get_whole_spaces_and_what_is_not_text_is_left_alone',
    description: 'Un paragraphe d\'une seule ligne a ses espaces entières ; une dernière ligne à cheval sur du gras ou un lien est décorée en entier ; un paragraphe qui porte une image, un saut de ligne ou une bulle n\'est pas mesuré ; un paragraphe vide ou d\'un mot, non plus',
    run: async (h) => {
      const was = PageLayout.getWordLayout();
      try {
        await wordLayout(h, true);
        const scratch = document.createElement('div');
        scratch.className = 'tiptap';
        scratch.style.cssText = 'position: absolute; left: -20000px; top: 0; padding: 0; border: 0; width: ' + contentWidth() + 'px';
        const open = '<p style="' + JUSTIFIED + '" data-mark-font="Arial" data-mark-size="11">';
        const fill = text(50, 77);
        scratch.innerHTML = open + 'une ligne seule de quelques mots' + '</p>'
          + open + fill + ' <strong>des mots en gras</strong> et <a href="#x">un lien</a> final</p>'
          + open + fill + ' un saut<br>de ligne</p>'
          + open + fill + ' <img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="10" height="10"> fin</p>'
          + open + 'seul</p>' + open + '</p>';
        document.body.appendChild(scratch);
        try {
          LastLineSpacing.applyTo(scratch);
          const [single, mixed, withBreak, withImage, oneWord, empty] = Array.from(scratch.querySelectorAll('p'));
          const bad = [];
          const spans = el => Array.from(el.querySelectorAll('.pp-last-line'));
          if (!spans(single).length || spans(single).map(s => s.textContent).join('') !== single.textContent) bad.push('une ligne seule : décoration absente ou partielle');
          if (!spans(mixed).length) bad.push('dernière ligne à cheval sur des marques : pas décorée');
          else {
            const tops = lineTops(mixed); const covered = spans(mixed).map(s => s.textContent).join('');
            if (!/final$/.test(covered)) bad.push('la décoration ne va pas jusqu\'au bout : « ' + covered.slice(-20) + ' »');
            const spanTops = []; spans(mixed).forEach(span => lineTops(span).forEach(t => { if (!spanTops.some(x => Math.abs(x - t) < 3)) spanTops.push(t); }));
            if (spanTops.length !== 1 || Math.abs(spanTops[0] - tops[tops.length - 1]) > 3) bad.push('à cheval sur des marques : pas une seule ligne (' + spanTops.length + ')');
            if (mixed.querySelector('a').textContent !== 'un lien') bad.push('le lien a perdu son texte');
          }
          [['saut de ligne', withBreak], ['image', withImage], ['un mot', oneWord], ['vide', empty]].forEach(([name, el]) => { if (spans(el).length) bad.push(name + ' : décoré'); });
          return { pass: !bad.length, notes: bad.slice(0, 6).join(' ; ') || 'ligne seule, marques, saut de ligne, image, vide' };
        } finally { scratch.remove(); }
      } finally { PageLayout.setWordLayout(was); }
    },
  });

  // === 3) La Lecture ===================================================================================================================================================
  cases.push({
    id: 'lastline_reader_marks_the_last_lines_before_the_layout_and_keeps_the_text_and_the_cuts',
    description: 'La Lecture balise les dernières lignes des paragraphes justifiés (`pp-last-line`, word-spacing 0) comme l\'éditeur ; le texte lu est le même, aucun paragraphe ne prend une ligne de plus, et une seconde mise en page ne duplique rien',
    run: async (h) => {
      const was = PageLayout.getWordLayout();
      try {
        await wordLayout(h, true);
        const html = document20();
        const plain = Array.from(new DOMParser().parseFromString(html, 'text/html').querySelectorAll('p')).map(p => p.textContent);
        await h.renderReaderMode(html, null);
        await sleep(300);
        const root = document.querySelector('#reader-container .reader-content');
        const bad = [];
        const paragraphs = Array.from(root.querySelectorAll('p[style*="justify"]'));
        if (paragraphs.length !== COUNTS.length) bad.push(paragraphs.length + ' paragraphes lus');
        const marked = paragraphs.filter(p => p.querySelector('.pp-last-line'));
        if (marked.length < 6) bad.push('trop peu de dernières lignes reprennent leurs espaces : ' + marked.length);
        paragraphs.forEach((p, i) => { if (p.textContent !== plain[i]) bad.push('texte du paragraphe ' + i + ' changé'); });
        marked.forEach((p) => {
          const spans = Array.from(p.querySelectorAll('.pp-last-line'));
          if (spans.some(span => parseFloat(getComputedStyle(span).wordSpacing) !== 0)) bad.push('espaces resserrées sous la classe');
          const style = document.createElement('style');
          style.textContent = 'html.pp-word-layout #reader-container .reader-content .pp-last-line { word-spacing: inherit !important; }';
          const withDeco = p.getBoundingClientRect().height;
          document.head.appendChild(style);
          const squeezed = p.getBoundingClientRect().height;
          style.remove();
          if (Math.abs(withDeco - squeezed) > 0.5) bad.push('une ligne de plus dans la Lecture (' + withDeco + ' contre ' + squeezed + ')');
        });
        const count = root.querySelectorAll('.pp-last-line').length;
        await h.renderReaderMode(html, null);
        await sleep(300);
        const again = document.querySelectorAll('#reader-container .reader-content .pp-last-line').length;
        if (again !== count) bad.push('un second rendu change le nombre de dernières lignes : ' + count + ' puis ' + again);
        return { pass: !bad.length, notes: bad.slice(0, 6).join(' ; ') || (marked.length + ' dernières lignes reprennent leurs espaces') };
      } finally { PageLayout.setWordLayout(was); }
    },
  });

  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.lastLine = cases;
})();
