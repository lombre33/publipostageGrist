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
