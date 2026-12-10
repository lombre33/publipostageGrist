// Suite "docx" - STRUCTURE du .docx généré (tout ce qui n'est pas la position des images, traité par scenarios-docx-images.js) : titres, formats de texte,
// listes, tableaux, 2-colonnes, en-tête/pied, marges de page, sauts de page, notes, sommaire.
//
// Même principe que la suite images : on DÉZIPPE le .docx et on lit l'OOXML réel (word/document.xml, numbering.xml, footnotes.xml, header*.xml), jamais
// les objets docx.js d'entrée. Un `docx.Paragraph` correct en mémoire ne prouve rien sur le fichier - la sérialisation de docx.js a déjà introduit deux
// vrais défauts dans ce projet (compteur wp:docPr repartant à 1, <w:tblGrid> à 100 twips/colonne quand `columnWidths` est absent), tous deux invisibles
// avant d'ouvrir le paquet.
//
// Périmètre : l'export DOCX est volontairement plus modeste que l'export PDF (cf. l'en-tête de js/docx-export.js). Ces scénarios testent donc ce que DOCX
// promet, pas la fidélité pixel du PDF - et vérifient explicitement, quand c'est pertinent, les choses que DOCX fait MIEUX que le PDF (vrais champs
// numéro de page, vraies notes de bas de page, vrais styles "Titre N", numérotation de liste native).
(function () {
  const cases = [];
  const add = (id, description, run) => cases.push({ id, description, run });
  // Paragraphes "utiles" : docx.js pose des <w:p> vides dans ses propres parties (séparateurs de notes...), et un paragraphe vide du document a du sens
  // dans ce projet (c'est lui qui fait l'espacement vertical). Filtrer sur "a du texte OU un dessin" donne le contenu réellement produit.
  const meaningful = ps => ps.filter(p => (p.text && p.text.trim()) || p.drawingCount);

  // --- Titres ---
  add('docx_headings_native_word_styles',
    'H1..H6 -> vrais styles Word "Heading N" (repris par le volet de navigation), avec la taille de l\'éditeur et pas la couleur du thème Word',
    async (h) => {
      const html = [1, 2, 3, 4, 5, 6].map(n => '<h' + n + '>Titre ' + n + '</h' + n + '>').join('');
      const parts = await h.exportDocxParts(html);
      const ps = meaningful(h.docxParagraphs(parts.doc));
      const expectedSizes = { 1: 48, 2: 40, 3: 32, 4: 28, 5: 26, 6: 24 }; // demi-points, cf. HEADING_HALF_PT / HEADING_SIZES de js/pdf-export.js
      const bad = [];
      ps.forEach((p, i) => {
        const n = i + 1;
        if (p.style !== 'Heading' + n) bad.push('p' + n + ' style=' + p.style);
        const r = p.runs[0] || {};
        if (r.sizeHalfPt !== expectedSizes[n]) bad.push('p' + n + ' size=' + r.sizeHalfPt + ' (attendu ' + expectedSizes[n] + ')');
        if (!r.bold) bad.push('p' + n + ' non gras');
        // 'auto' = hérite du noir du corps de texte. Sans ça, le style Word "Titre N" impose SA couleur d'accent (bleu) - régression 86cf0e7.
        if (r.color !== 'auto') bad.push('p' + n + ' color=' + r.color + ' (attendu auto)');
      });
      return { pass: ps.length === 6 && !bad.length, notes: bad.length ? bad.join(' | ') : JSON.stringify(ps.map(p => ({ style: p.style, size: p.runs[0] && p.runs[0].sizeHalfPt }))) };
    });

  add('docx_headings_carry_outline_level',
    'Chaque titre porte son niveau de plan (w:outlineLvl : 0 pour H1 à 5 pour H6) en plus du style Word « Titre N » : LibreOffice, sinon, ne retrouve aucun titre quand on met le sommaire à jour et le vide ; un paragraphe ordinaire n\'en porte pas',
    async (h) => {
      const html = [1, 2, 3, 4, 5, 6].map(n => '<h' + n + '>Titre ' + n + '</h' + n + '>').join('') + '<p>texte</p>';
      const parts = await h.exportDocxParts(html);
      const levels = Array.from(parts.doc.getElementsByTagName('w:p')).map(p => { const el = p.getElementsByTagName('w:outlineLvl')[0]; return el ? el.getAttribute('w:val') : null; });
      const wanted = ['0', '1', '2', '3', '4', '5', null];
      return { pass: JSON.stringify(levels) === JSON.stringify(wanted), notes: JSON.stringify(levels) };
    });

  add('docx_heading_numbering_marker',
    'La numérotation de titres choisie dans l\'éditeur produit le MÊME marqueur littéral que le PDF et le mode Lecture',
    async (h) => {
      const html = '<div class="heading-numbering-config" data-style="numeric"></div><h1>Alpha</h1><h2>Beta</h2><h1>Gamma</h1>';
      const parts = await h.exportDocxParts(html);
      const texts = meaningful(h.docxParagraphs(parts.doc)).map(p => p.text);
      const attendu = HeadingNumbering.markersFor(Array.from(new DOMParser().parseFromString('<div>' + html + '</div>', 'text/html').querySelectorAll('h1,h2')), 'numeric');
      const pass = texts.length === 3 && texts[0] === attendu[0] + 'Alpha' && texts[1] === attendu[1] + 'Beta' && texts[2] === attendu[2] + 'Gamma';
      return { pass, notes: JSON.stringify({ docx: texts, marqueursAttendus: attendu }) };
    });

  add('docx_heading_numbering_article_marker',
    'La numérotation « Article » sort en littéral dans le Word, comme dans le PDF et le Markdown : « Article 1 Alpha », « 1.a Beta », « 1.a.1 Gamma », puis « Article 2 Delta » et « 2.a Epsilon »',
    async (h) => {
      const html = '<div class="heading-numbering-config" data-style="article"></div><h1>Alpha</h1><h2>Beta</h2><h3>Gamma</h3><h1>Delta</h1><h2>Epsilon</h2>';
      const parts = await h.exportDocxParts(html);
      const texts = meaningful(h.docxParagraphs(parts.doc)).map(p => p.text);
      const wanted = ['Article 1 Alpha', '1.a Beta', '1.a.1 Gamma', 'Article 2 Delta', '2.a Epsilon'];
      return { pass: JSON.stringify(texts) === JSON.stringify(wanted), notes: JSON.stringify({ docx: texts, wanted }) };
    });

  // --- Formats de texte (run properties) ---
  add('docx_run_formats',
    'Gras / italique / souligné / barré / couleur / surlignage / police / taille sont portés par les <w:rPr> du bon run',
    async (h) => {
      const html = '<p><strong>G</strong><em>I</em><u>U</u><s>S</s>'
        + '<span style="color: #ff0000">C</span>'
        + '<span style="background-color: rgb(255, 255, 0)">H</span>'
        + '<span style="font-family: Georgia, serif">F</span>'
        + '<span style="font-size: 24px">T</span></p>';
      const parts = await h.exportDocxParts(html);
      const runs = h.docxParagraphs(parts.doc)[0].runs;
      const by = t => runs.find(r => r.text === t) || {};
      const bad = [];
      if (!by('G').bold) bad.push('gras');
      if (!by('I').italics) bad.push('italique');
      if (!by('U').underline) bad.push('souligné');
      if (!by('S').strike) bad.push('barré');
      if (by('C').color !== 'FF0000') bad.push('couleur=' + by('C').color);
      if (by('H').highlight !== 'FFFF00') bad.push('surlignage=' + by('H').highlight);
      if (by('F').font !== 'Georgia') bad.push('police=' + by('F').font);
      // 24px = 18pt = 36 demi-points.
      if (by('T').sizeHalfPt !== 36) bad.push('taille=' + by('T').sizeHalfPt);
      return { pass: !bad.length, notes: bad.length ? 'incorrect : ' + bad.join(', ') : JSON.stringify(runs.map(r => ({ t: r.text, b: r.bold, i: r.italics, u: r.underline, s: r.strike, c: r.color, hl: r.highlight, f: r.font, sz: r.sizeHalfPt }))) };
    });

  add('docx_run_formats_inherited_through_nesting',
    'Un format posé sur un conteneur est hérité par le texte imbriqué (<strong><em>...)',
    async (h) => {
      const parts = await h.exportDocxParts('<p><strong>gras <em>et italique</em></strong></p>');
      const runs = h.docxParagraphs(parts.doc)[0].runs;
      const inner = runs.find(r => r.text === 'et italique') || {};
      return { pass: !!(inner.bold && inner.italics), notes: JSON.stringify(runs.map(r => ({ t: r.text, b: r.bold, i: r.italics }))) };
    });

  // « Erreur génération DOCX. » sur la Fiche mission d'Antoine (2026-10-01) : le modèle, collé de Word, porte des couleurs NOMMÉES (`color: black`, `color: red`) que le navigateur ne réécrit pas en
  // rgb(). docx.js ne prend qu'un « RRGGBB » et levait « Invalid hex value 'BLACK'. Expected 6 digit hex value » : l'export ENTIER échouait pour une couleur de texte.
  add('docx_run_color_forms',
    'Toute forme de couleur CSS (nom, #f00, rgb() en %, hsl(), rgba()) sort en « RRGGBB » dans le Word, texte comme fond ; une valeur illisible, transparente ou « currentColor » laisse la couleur héritée, sans faire échouer l\'export',
    async (h) => {
      // [texte, style du run, couleur du parent (null = aucune), « RRGGBB » attendu]
      const texts = [
        ['nom-noir', 'color: black', null, '000000'], ['nom-rouge', 'color: red', null, 'FF0000'], ['nom-majuscules', 'color: ReD', null, 'FF0000'],
        ['hex-court', 'color: #f00', null, 'FF0000'], ['hex-long', 'color: #00ff00', null, '00FF00'], ['rgb', 'color: rgb(138, 210, 254)', null, '8AD2FE'],
        ['rgb-pourcents', 'color: rgb(100%, 0%, 0%)', null, 'FF0000'], ['hsl', 'color: hsl(120, 100%, 50%)', null, '00FF00'], ['rgba', 'color: rgba(255, 0, 0, 0.5)', null, 'FF0000'],
        ['illisible', 'color: pas-une-couleur', '#0000ff', '0000FF'], ['transparent', 'color: transparent', '#0000ff', '0000FF'],
        ['currentcolor', 'color: currentColor', '#0000ff', '0000FF'], ['inherit', 'color: inherit', '#0000ff', '0000FF'],
      ];
      // [texte, style du run, remplissage attendu (null = aucun fond)]
      const fills = [
        ['fond-jaune', 'background-color: yellow', 'FFFF00'], ['fond-rgb', 'background-color: rgb(138, 210, 254)', '8AD2FE'],
        ['fond-transparent', 'background-color: transparent', null], ['fond-rgba-zero', 'background-color: rgba(0, 0, 0, 0)', null], ['fond-illisible', 'background-color: nope', null],
      ];
      const html = texts.map(([t, style, parent]) => '<p>' + (parent ? '<span style="color: ' + parent + '">' : '') + '<span style="' + style + '">' + t + '</span>' + (parent ? '</span>' : '') + '</p>').join('')
        + fills.map(([t, style]) => '<p><span style="' + style + '">' + t + '</span></p>').join('');
      const parts = await h.exportDocxParts(html);
      const runs = [].concat(...h.docxParagraphs(parts.doc).map(p => p.runs));
      const by = t => runs.find(r => r.text === t) || {};
      const bad = [];
      texts.forEach(([t, , , want]) => { if (by(t).color !== want) bad.push(t + ' color=' + by(t).color + ' (attendu ' + want + ')'); });
      fills.forEach(([t, , want]) => { if (by(t).highlight !== want) bad.push(t + ' fond=' + by(t).highlight + ' (attendu ' + want + ')'); });
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : texts.length + ' couleurs de texte et ' + fills.length + ' fonds en « RRGGBB »' };
    });

  add('docx_default_font_size',
    'La taille par défaut du corps de texte est 10.5pt, la même que l\'éditeur et le PDF',
    async (h) => {
      const parts = await h.exportDocxParts('<p>texte simple</p>');
      const r = h.docxParagraphs(parts.doc)[0].runs[0];
      return { pass: r.sizeHalfPt === 21, notes: 'sz=' + r.sizeHalfPt + ' demi-points (attendu 21 = 10.5pt)' };
    });

  add('docx_line_spacing_matches_editor',
    'L\'interligne posé est celui de l\'éditeur (1.42 fois le corps), pas celui du style Word "Normal" : en multiples de la ligne simple de la police (1,172 pour Roboto), 1.42 / 1.172 = 1,2116 (291 deux-cent-quarantièmes), comme le PDF',
    async (h) => {
      const parts = await h.exportDocxParts('<p>a</p>');
      const spacing = parts.doc.getElementsByTagName('w:spacing')[0];
      const line = spacing && spacing.getAttribute('w:line');
      // 240èmes de ligne quand lineRule="auto" : 240 * 1.42 / 1.172 = 291 (l'éditeur compte en multiples du corps, Word en multiples de la ligne simple).
      return { pass: Number(line) === 291 && spacing.getAttribute('w:lineRule') === 'auto' && spacing.getAttribute('w:after') === '0', notes: 'line=' + line + ' rule=' + (spacing && spacing.getAttribute('w:lineRule')) + ' after=' + (spacing && spacing.getAttribute('w:after')) };
    });

  add('docx_line_spacing_is_counted_in_the_simple_line_of_the_paragraph_font',
    'Word lit `w:line` en multiples de la ligne SIMPLE de la police du paragraphe (Arial 1,149, Calibri 1,22, Roboto 1,172), l\'éditeur compte en multiples du corps : un interligne simple d\'Arial (1,15) s\'écrit 240, 1,5 ligne de Calibri (1,831) s\'écrit 360, une police inconnue compte comme Roboto ; la police est celle de la marque du paragraphe (`data-mark-font`, import Word), sinon celle de son premier texte',
    async (h) => {
      const parts = await h.exportDocxParts('<p data-line-height="1.15" data-mark-font="Arial" style="line-height: 1.15; font-family: Arial">Aa</p>'
        + '<p data-line-height="1.831" data-mark-font="Calibri" style="line-height: 1.831">Bb</p>'
        + '<p data-line-height="1.758" style="line-height: 1.758"><span style="font-family: Calibri">Cc</span></p>'
        + '<p data-line-height="1.758" style="line-height: 1.758">Dd</p>'
        + '<p data-line-height="1.5" data-mark-font="Police Inconnue" style="line-height: 1.5">Ee</p>');
      const lineOf = (text) => {
        const p = Array.from(parts.doc.getElementsByTagName('w:p')).find(el => Array.from(el.getElementsByTagName('w:t')).map(t => t.textContent).join('') === text);
        const sp = p && p.getElementsByTagName('w:spacing')[0];
        return sp ? Number(sp.getAttribute('w:line')) : null;
      };
      const got = { Aa: lineOf('Aa'), Bb: lineOf('Bb'), Cc: lineOf('Cc'), Dd: lineOf('Dd'), Ee: lineOf('Ee') };
      return { pass: got.Aa === 240 && got.Bb === 360 && got.Cc === 346 && got.Dd === 360 && got.Ee === 307, notes: JSON.stringify(got) + ' (attendu 240, 360, 346, 360, 307)' };
    });

  add('docx_exact_and_at_least_line_heights_of_word_are_written_in_points',
    'Un interligne « exactement » ou « au moins » de Word (`data-line-rule`, hauteur gardée en multiple de la taille : `data-line-height` x `data-mark-size`) s\'écrit en points (14 pt = 280 vingtièmes de point, règle `exact` ou `atLeast`) ; sans règle, l\'interligne reste en lignes simples (`auto`)',
    async (h) => {
      const parts = await h.exportDocxParts('<p data-line-height="1.2727" data-mark-size="11" data-line-rule="exact" style="line-height: 1.2727">Aa</p>'
        + '<p data-line-height="1.6364" data-mark-size="11" data-line-rule="atLeast" style="line-height: 1.6364">Bb</p><p data-line-height="1.5" data-mark-size="11" style="line-height: 1.5">Cc</p>');
      const spacingOf = (text) => {
        const p = Array.from(parts.doc.getElementsByTagName('w:p')).find(el => Array.from(el.getElementsByTagName('w:t')).map(t => t.textContent).join('') === text);
        const sp = p && p.getElementsByTagName('w:spacing')[0];
        return sp ? sp.getAttribute('w:line') + '/' + sp.getAttribute('w:lineRule') : null;
      };
      const got = { Aa: spacingOf('Aa'), Bb: spacingOf('Bb'), Cc: spacingOf('Cc') };
      return { pass: got.Aa === '280/exact' && got.Bb === '360/atLeast' && /^\d+\/auto$/.test(got.Cc), notes: JSON.stringify(got) };
    });

  add('docx_space_before_adds_the_space_after_of_the_paragraph_above',
    'L\'éditeur additionne l\'espace après d\'un paragraphe et l\'espace avant du suivant ; Word, en mode de compatibilité 15 (celui que le fichier écrit), n\'en garde que le plus grand : l\'espace avant écrit est la somme des deux (8 pt après + 12 pt avant : 20 pt avant), et rien de plus quand rien ne précède ou quand le paragraphe d\'avant n\'a pas d\'espace après',
    async (h) => {
      const parts = await h.exportDocxParts('<p data-space-before="12">Un</p><p data-space-after="8">Deux</p><h2 data-space-before="12" data-space-after="4">Trois</h2><p>Quatre</p><p data-space-before="6">Cinq</p>'
        + '<ul><li><p data-space-after="5">Six</p></li></ul><p data-space-before="10">Sept</p>');
      const spacing = (text) => {
        const p = Array.from(parts.doc.getElementsByTagName('w:p')).find(el => Array.from(el.getElementsByTagName('w:t')).map(t => t.textContent).join('').indexOf(text) >= 0);
        const sp = p && p.getElementsByTagName('w:spacing')[0];
        return sp ? { before: Number(sp.getAttribute('w:before') || 0), after: Number(sp.getAttribute('w:after') || 0) } : null;
      };
      const got = { Un: spacing('Un'), Deux: spacing('Deux'), Trois: spacing('Trois'), Quatre: spacing('Quatre'), Cinq: spacing('Cinq'), Sept: spacing('Sept') };
      const pass = got.Un.before === 240 && got.Deux.after === 160 && got.Trois.before === 400 && got.Trois.after === 80 && got.Quatre.before === 0 && got.Cinq.before === 120 && got.Sept.before === 300;
      return { pass, notes: JSON.stringify(got) + ' (attendu Un 240, Trois avant 400, Quatre avant 0 (rien de réglé), Cinq 120, Sept 300)' };
    });

  // --- Alignement ---
  add('docx_paragraph_alignment',
    'L\'alignement de paragraphe (gauche/centre/droite/justifié) se retrouve en <w:jc>',
    async (h) => {
      const parts = await h.exportDocxParts(['left', 'center', 'right', 'justify'].map(a => '<p style="text-align:' + a + '">' + a + '</p>').join(''));
      const got = meaningful(h.docxParagraphs(parts.doc)).map(p => p.align);
      // OOXML nomme "both" le justifié.
      const attendu = ['left', 'center', 'right', 'both'];
      return { pass: JSON.stringify(got) === JSON.stringify(attendu), notes: JSON.stringify({ got, attendu }) };
    });

  // --- Alignement d'une puce, d'un numéro, d'une tâche et d'une citation (14/10, carte « Respecter dans le Word l'alignement des puces, numéros, tâches et citations ? », réponse « Respecter ») ---
  // L'éditeur pose `text-align` sur le PARAGRAPHE de l'élément (jamais sur le <li> ni sur la citation) : le Word ne lisait que le <li> et la citation, et écrivait donc à gauche ce que l'éditeur centre, aligne à droite
  // ou justifie. Il lit maintenant le premier paragraphe de l'élément (celui de sa zone de texte, dans une liste de tâches), comme le PDF. Un paragraphe ordinaire garde son alignement (cas ci-dessus).
  const JC = { left: 'left', center: 'center', right: 'right', justify: 'both' };
  const ALIGN_ORDER = ['center', 'right', 'justify', 'left', null];
  const alignedPara = (align, word) => '<p' + (align ? ' style="text-align: ' + align + '"' : '') + '>' + word + '</p>';
  const expectedJc = align => (align ? JC[align] : null);
  const taskLi = (align, word, checked) => '<li data-checked="' + !!checked + '" data-type="taskItem"><label><input type="checkbox"' + (checked ? ' checked' : '') + '><span></span></label><div>' + alignedPara(align, word) + '</div></li>';
  const itemsOf = (words, build) => ALIGN_ORDER.map((a, i) => build(a, words + i)).join('');

  add('docx_list_item_alignment',
    'Une puce et un numéro centrés, à droite ou justifiés le restent dans le Word (<w:jc> du paragraphe de l\'élément), et restent de vraies listes Word (numbering.xml) ; sans alignement, aucun <w:jc>',
    async (h) => {
      const html = '<ul>' + itemsOf('puce', (a, w) => '<li>' + alignedPara(a, w) + '</li>') + '</ul><ol>' + itemsOf('num', (a, w) => '<li>' + alignedPara(a, w) + '</li>') + '</ol>';
      const parts = await h.exportDocxParts(html);
      const ps = meaningful(h.docxParagraphs(parts.doc));
      const got = ps.map(p => p.align);
      const attendu = ALIGN_ORDER.map(expectedJc).concat(ALIGN_ORDER.map(expectedJc));
      const natives = ps.length === 10 && ps.every(p => p.numId);
      return { pass: JSON.stringify(got) === JSON.stringify(attendu) && natives, notes: JSON.stringify({ got, attendu, natives, textes: ps.map(p => p.text) }) };
    });

  add('docx_nested_list_item_alignment',
    'Une sous-liste garde l\'alignement de ses propres éléments, pas celui de son parent : parent centré, enfant à droite, petit-enfant justifié',
    async (h) => {
      const html = '<ul><li>' + alignedPara('center', 'Parent') + '<ul><li>' + alignedPara('right', 'Enfant') + '<ul><li>' + alignedPara('justify', 'Petit') + '</li></ul></li></ul></li></ul>';
      const parts = await h.exportDocxParts(html);
      const ps = meaningful(h.docxParagraphs(parts.doc));
      const got = ps.map(p => [p.text, p.align]);
      const attendu = [['Parent', 'center'], ['Enfant', 'right'], ['Petit', 'both']];
      return { pass: JSON.stringify(got) === JSON.stringify(attendu), notes: JSON.stringify({ got, attendu }) };
    });

  add('docx_task_item_alignment',
    'Une tâche centrée, à droite ou justifiée le reste dans le Word (<w:jc>, lu sur le paragraphe de sa zone de texte), et la case ☐/☑ reste au début du texte ; sans alignement, aucun <w:jc>',
    async (h) => {
      const html = '<ul data-type="taskList">' + itemsOf('tache', (a, w) => taskLi(a, w, a === 'right')) + '</ul>';
      const parts = await h.exportDocxParts(html);
      const ps = meaningful(h.docxParagraphs(parts.doc));
      const got = ps.map(p => p.align);
      const attendu = ALIGN_ORDER.map(expectedJc);
      const cases = ps.map(p => p.text.slice(0, 2));
      const attenduCases = ALIGN_ORDER.map(a => (a === 'right' ? '☑ ' : '☐ '));
      return { pass: JSON.stringify(got) === JSON.stringify(attendu) && JSON.stringify(cases) === JSON.stringify(attenduCases) && ps.every(p => !p.numId), notes: JSON.stringify({ got, attendu, cases }) };
    });

  add('docx_quote_alignment',
    'Une citation centrée, à droite ou justifiée le reste dans le Word (<w:jc> du paragraphe de sa citation), avec son retrait et son filet gauche ; une citation de deux paragraphes prend l\'alignement du premier',
    async (h) => {
      const quote = (a, w) => '<blockquote>' + alignedPara(a, w) + '</blockquote>';
      const html = itemsOf('citation', quote) + '<blockquote>' + alignedPara('center', 'Premier') + alignedPara('right', 'Second') + '</blockquote>';
      const parts = await h.exportDocxParts(html);
      const ps = meaningful(h.docxParagraphs(parts.doc));
      const got = ps.map(p => p.align);
      const attendu = ALIGN_ORDER.map(expectedJc).concat(['center']);
      const bordures = parts.doc.getElementsByTagName('w:pBdr').length;
      const retraits = ps.map(p => p.indentLeft);
      const pass = JSON.stringify(got) === JSON.stringify(attendu) && bordures === ps.length && retraits.every(v => v === '400');
      return { pass, notes: JSON.stringify({ got, attendu, bordures, retraits }) };
    });

  add('docx_aligned_items_in_table_cell',
    'Dans une case de tableau, une puce, une tâche et une citation alignées le restent aussi (même parcours que le corps du document)',
    async (h) => {
      const cell = '<td><ul>' + '<li>' + alignedPara('center', 'puce') + '</li></ul><ul data-type="taskList">' + taskLi('right', 'tache') + '</ul><blockquote>' + alignedPara('justify', 'citation') + '</blockquote></td>';
      const parts = await h.exportDocxParts('<table><tbody><tr>' + cell + '</tr></tbody></table>');
      const ps = meaningful(h.docxParagraphs(parts.doc));
      const got = ps.map(p => [p.text.replace(/^[☐☑] /, ''), p.align]);
      const attendu = [['puce', 'center'], ['tache', 'right'], ['citation', 'both']];
      return { pass: JSON.stringify(got) === JSON.stringify(attendu), notes: JSON.stringify({ got, attendu }) };
    });

  add('docx_aligned_items_from_editor',
    'Avec le vrai éditeur : « Centrer » sur une puce, un numéro, une tâche et une citation pose l\'alignement sur leur paragraphe (jamais sur le <li> ni la citation), et le Word les lit centrés',
    async (h) => {
      await h.resetEditor();
      const ed = EditorCore.getEditor();
      ed.commands.setContent('<ul><li><p>puce</p></li></ul><ol><li><p>numero</p></li></ol><ul data-type="taskList"><li data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>tache</p></div></li></ul><blockquote><p>citation</p></blockquote>');
      await h.sleep(60);
      ed.commands.focus();
      ed.commands.selectAll();
      await h.sleep(30);
      document.getElementById('v2-btn-align-center').click();
      await h.sleep(80);
      const html = Editor.getHTML();
      const parts = await h.exportDocxParts(html);
      const ps = meaningful(h.docxParagraphs(parts.doc));
      const got = ps.map(p => [p.text.replace(/^[☐☑] /, ''), p.align]);
      const attendu = [['puce', 'center'], ['numero', 'center'], ['tache', 'center'], ['citation', 'center']];
      const surLeParagraphe = !/<(li|blockquote)[^>]*text-align/.test(html);
      return { pass: JSON.stringify(got) === JSON.stringify(attendu) && surLeParagraphe, notes: JSON.stringify({ got, attendu, surLeParagraphe, html: html.slice(0, 400) }) };
    });

  // --- Listes ---
  add('docx_list_native_numbering',
    'Une <ol> utilise la numérotation Word NATIVE (numbering.xml), pas un marqueur texte figé - c\'est ce qui la fait renuméroter après édition',
    async (h) => {
      const parts = await h.exportDocxParts('<ol><li>un</li><li>deux</li></ol>');
      const ps = meaningful(h.docxParagraphs(parts.doc));
      const numbering = h.docxNumbering(parts.part('word/numbering.xml'));
      const ok = ps.length === 2 && ps[0].numId && ps[0].numId === ps[1].numId && ps[0].ilvl === '0';
      const def = ps[0].numId ? numbering[ps[0].numId] : null;
      const pass = ok && def && def.format === 'decimal' && def.text === '%1.'
        && ps.every(p => !/^\s*\d+[.)]/.test(p.text)); // aucun numéro écrit en dur dans le texte
      return { pass, notes: JSON.stringify({ textes: ps.map(p => p.text), numId: ps[0].numId, def }) };
    });

  add('docx_a_boxed_paragraph_keeps_the_space_around_its_frame',
    'Le cadre d\'un paragraphe de Word (tableau d\'une case, `data-margin-before` / `data-margin-after` en points, HORS du cadre) garde son espace dans le Word : un paragraphe vide à ligne exacte (12 pt = 240, 6 pt = 120) avant et après le tableau ; celui d\'après garde avec le suivant quand le cadre le fait ; sans espace réglé, aucun paragraphe de plus',
    async (h) => {
      const parts = await h.exportDocxParts('<p>Avant</p><table data-margin-before="12" data-margin-after="6" data-keep-next="true"><tbody><tr><td><p>Cadre</p></td></tr></tbody></table><p>Après</p>'
        + '<table><tbody><tr><td><p>Nu</p></td></tr></tbody></table><p>Fin</p>');
      const body = parts.doc.getElementsByTagName('w:body')[0];
      const blocks = Array.from(body.children).filter(el => el.nodeName !== 'w:sectPr');
      const describe = el => {
        if (el.nodeName === 'w:tbl') return 'tbl';
        const sp = el.getElementsByTagName('w:spacing')[0];
        const text = Array.from(el.getElementsByTagName('w:t')).map(t => t.textContent).join('');
        const exact = sp && sp.getAttribute('w:lineRule') === 'exact' && !text ? 'exact' + sp.getAttribute('w:line') + (el.getElementsByTagName('w:keepNext')[0] ? '+keep' : '') : text;
        return exact;
      };
      const got = blocks.map(describe);
      const pass = got[0] === 'Avant' && got[1] === 'exact240+keep' && got[2] === 'tbl' && got[3] === 'exact120+keep' && got[4] === 'Après' && got[5] === 'tbl' && got[6] === 'Fin';
      return { pass, notes: JSON.stringify(got) };
    });

  add('docx_a_list_item_kept_with_the_next_one_keeps_with_it_in_word',
    'Le paragraphe d\'un point de liste gardé avec le suivant (le titre d\'un article numéroté : `data-keep-next`) s\'écrit avec « Conserver avec le suivant » (w:keepNext) dans le Word ; les autres points non',
    async (h) => {
      const parts = await h.exportDocxParts('<ol><li><p data-keep-next="true">Titre</p></li><li><p>Texte</p></li></ol>');
      const keep = text => {
        const p = Array.from(parts.doc.getElementsByTagName('w:p')).find(el => Array.from(el.getElementsByTagName('w:t')).map(t => t.textContent).join('') === text);
        return !!(p && p.getElementsByTagName('w:keepNext')[0]);
      };
      const got = { Titre: keep('Titre'), Texte: keep('Texte') };
      return { pass: got.Titre === true && got.Texte === false, notes: JSON.stringify(got) };
    });

  add('docx_list_from_word_keeps_its_indents_and_number_text',
    'Une liste venue de Word (retrait du texte `data-list-left` de SA liste, avance du signe `data-list-hang`, texte du numéro `data-num-text`) s\'écrit avec les mêmes retraits (le retrait des sous-listes s\'ajoute : 720 puis 1440 twips, pas 360 par cran) et le même texte de numéro (« Article %1 », la sous-liste « %* » : le numéro de l\'article qui la porte, puis le sien : « 2.%1 ») ; sans ces attributs, le cran de Word (360) et « %1. »',
    async (h) => {
      const parts = await h.exportDocxParts('<ul data-list-left="36" data-list-hang="18"><li><p>Aa</p><ul data-list-left="36" data-list-hang="18"><li><p>Bb</p></li></ul></li></ul>'
        + '<ol data-list-left="0" data-list-hang="0" data-num-text="Article %n"><li><p>Cc</p></li><li><p>Dd</p><ol data-list-left="36" data-list-hang="18" data-num-text="%*"><li><p>Ee</p></li></ol></li></ol>'
        + '<ul><li>Ff</li></ul>');
      const ps = meaningful(h.docxParagraphs(parts.doc));
      const numbering = h.docxNumbering(parts.part('word/numbering.xml'));
      const of = text => { const p = ps.find(x => x.text === text); return p && p.numId ? numbering[p.numId] : null; };
      const got = { Aa: of('Aa'), Bb: of('Bb'), Cc: of('Cc'), Ee: of('Ee'), Ff: of('Ff') };
      const pass = got.Aa && got.Aa.indentLeft === '720' && got.Aa.hanging === '360' && got.Bb && got.Bb.indentLeft === '1440' && got.Bb.hanging === '360'
        && got.Cc && got.Cc.text === 'Article %1' && got.Cc.indentLeft === '0' && got.Ee && got.Ee.text === '2.%1' && got.Ee.indentLeft === '720'
        && got.Ff && got.Ff.indentLeft === '360' && got.Ff.hanging === '260';
      return { pass, notes: JSON.stringify(got) };
    });

  add('docx_list_number_styles',
    'Les styles de numérotation de l\'éditeur (décimal / alpha / romain) et le `start` deviennent les formats Word correspondants',
    async (h) => {
      const parts = await h.exportDocxParts('<ol><li>d</li></ol><ol data-number-style="alpha" start="3"><li>a</li></ol><ol data-number-style="roman"><li>r</li></ol>');
      const ps = meaningful(h.docxParagraphs(parts.doc));
      const numbering = h.docxNumbering(parts.part('word/numbering.xml'));
      const defs = ps.map(p => numbering[p.numId]);
      const pass = defs.length === 3
        && defs[0].format === 'decimal' && defs[0].start === '1'
        && defs[1].format === 'lowerLetter' && defs[1].start === '3'
        && defs[2].format === 'lowerRoman';
      return { pass, notes: JSON.stringify(defs) };
    });

  add('docx_list_bullet_styles',
    'Les puces de l\'éditeur (disc / circle / square) deviennent les glyphes Unicode correspondants',
    async (h) => {
      const parts = await h.exportDocxParts('<ul><li>a</li></ul><ul data-bullet-style="circle"><li>b</li></ul><ul data-bullet-style="square"><li>c</li></ul>');
      const ps = meaningful(h.docxParagraphs(parts.doc));
      const numbering = h.docxNumbering(parts.part('word/numbering.xml'));
      const glyphes = ps.map(p => numbering[p.numId] && numbering[p.numId].text);
      return { pass: JSON.stringify(glyphes) === JSON.stringify(['•', '○', '▪']), notes: JSON.stringify(glyphes) };
    });

  add('docx_each_list_has_its_own_numbering',
    'Deux <ol> distinctes ne PARTAGENT jamais une référence de numérotation : la seconde redémarre donc bien à 1',
    async (h) => {
      const parts = await h.exportDocxParts('<ol><li>a</li><li>b</li></ol><p>entre</p><ol><li>c</li></ol>');
      const ps = meaningful(h.docxParagraphs(parts.doc)).filter(p => p.numId);
      const pass = ps.length === 3 && ps[0].numId === ps[1].numId && ps[2].numId !== ps[0].numId;
      return { pass, notes: JSON.stringify(ps.map(p => ({ t: p.text, numId: p.numId }))) };
    });

  add('docx_nested_list_indent',
    'Une sous-liste est indentée d\'un cran de plus que sa liste parente (aplatie en paragraphes, pas de vraie imbrication Word - choix assumé)',
    async (h) => {
      const parts = await h.exportDocxParts('<ul><li>parent<ul><li>enfant</li></ul></li></ul>');
      const ps = meaningful(h.docxParagraphs(parts.doc));
      const numbering = h.docxNumbering(parts.part('word/numbering.xml'));
      if (ps.length !== 2) return { pass: false, notes: 'attendu 2 paragraphes, trouvé ' + ps.length + ' : ' + JSON.stringify(ps.map(p => p.text)) };
      const indents = ps.map(p => Number(numbering[p.numId].indentLeft));
      // INDENT_STEP_TWIP = 360 par niveau.
      return { pass: indents[1] === indents[0] + 360 && ps[0].text === 'parent' && ps[1].text === 'enfant', notes: JSON.stringify({ textes: ps.map(p => p.text), indents }) };
    });

  add('docx_task_list_glyphs',
    'Case à cocher : glyphe Unicode littéral (☑/☐) et texte barré quand l\'item est coché, dans le gris foncé de la Lecture (#667085, 4,97:1 sur blanc ; c\'était #98a2b3, 2,6:1)',
    async (h) => {
      const parts = await h.exportDocxParts('<ul data-type="taskList"><li data-checked="true">fait</li><li data-checked="false">a faire</li></ul>');
      const ps = meaningful(h.docxParagraphs(parts.doc));
      if (ps.length !== 2) return { pass: false, notes: 'attendu 2 items, trouvé ' + ps.length };
      const coche = ps[0], aFaire = ps[1];
      const texteCoche = coche.runs.find(r => r.text === 'fait') || {};
      const pass = coche.text === '☑ fait' && aFaire.text === '☐ a faire'
        && texteCoche.strike === true && texteCoche.color === '667085'
        && !coche.numId; // jamais une liste numérotée Word : le glyphe EST le marqueur
      return { pass, notes: JSON.stringify({ textes: ps.map(p => p.text), barreSiCoche: texteCoche.strike, couleur: texteCoche.color, numId: coche.numId }) };
    });

  add('docx_task_list_style_classic_keeps_plain_text',
    'Style de case "classic" : la case est cochée mais le texte reste normal (pas barré) - même règle que le PDF',
    async (h) => {
      const parts = await h.exportDocxParts('<ul data-type="taskList" data-tasklist-style="classic"><li data-checked="true">fait</li></ul>');
      const run = h.docxParagraphs(parts.doc)[0].runs.find(r => r.text === 'fait') || {};
      return { pass: run.strike === false, notes: JSON.stringify(run) };
    });

  // --- Blocs ---
  add('docx_blockquote',
    'Une citation garde son retrait et son filet vertical gauche',
    async (h) => {
      const parts = await h.exportDocxParts('<blockquote><p>cite</p></blockquote>');
      const p = meaningful(h.docxParagraphs(parts.doc))[0];
      const bdr = parts.doc.getElementsByTagName('w:pBdr')[0];
      const left = bdr && bdr.getElementsByTagName('w:left')[0];
      return { pass: p.indentLeft === '400' && !!left && left.getAttribute('w:val') === 'single', notes: JSON.stringify({ indent: p.indentLeft, bordure: left && left.getAttribute('w:val') }) };
    });

  add('docx_horizontal_rule',
    'Un trait horizontal devient un paragraphe à filet bas (OOXML n\'a pas de <hr>)',
    async (h) => {
      const parts = await h.exportDocxParts('<p>avant</p><hr><p>apres</p>');
      const bdr = Array.from(parts.doc.getElementsByTagName('w:pBdr'));
      const bottom = bdr.length === 1 && bdr[0].getElementsByTagName('w:bottom')[0];
      return { pass: !!bottom && bottom.getAttribute('w:val') === 'single', notes: 'pBdr trouvés : ' + bdr.length };
    });

  add('docx_page_break',
    'Un saut de page manuel devient <w:pageBreakBefore> sur le paragraphe SUIVANT (pas un paragraphe vide en plus)',
    async (h) => {
      const parts = await h.exportDocxParts('<p>page 1</p><div class="page-break-marker"></div><p>page 2</p>');
      const ps = meaningful(h.docxParagraphs(parts.doc));
      const pass = ps.length === 2 && ps[0].pageBreakBefore === false && ps[1].pageBreakBefore === true && ps[1].text === 'page 2';
      return { pass, notes: JSON.stringify(ps.map(p => ({ t: p.text, brk: p.pageBreakBefore }))) };
    });

  add('docx_page_break_before_list',
    'Un saut de page devant une liste s\'applique à son PREMIER item seulement',
    async (h) => {
      const parts = await h.exportDocxParts('<p>a</p><div class="page-break-marker"></div><ul><li>un</li><li>deux</li></ul>');
      const ps = meaningful(h.docxParagraphs(parts.doc));
      const pass = ps.length === 3 && ps[1].pageBreakBefore === true && ps[2].pageBreakBefore === false;
      return { pass, notes: JSON.stringify(ps.map(p => ({ t: p.text, brk: p.pageBreakBefore }))) };
    });

  // --- Tableaux ---
  add('docx_table_grid_matches_cell_widths',
    'Le <w:tblGrid> correspond aux largeurs réelles des cellules (régression f7bfb78 : un tblGrid incohérent faisait refuser le fichier par Word)',
    async (h) => {
      const parts = await h.exportDocxParts('<table><tbody><tr><td><p>A</p></td><td><p>B</p></td><td><p>C</p></td></tr><tr><td><p>D</p></td><td><p>E</p></td><td><p>F</p></td></tr></tbody></table>');
      const tables = h.docxTables(parts.doc);
      if (tables.length !== 1) return { pass: false, notes: 'attendu 1 tableau, trouvé ' + tables.length };
      const t = tables[0];
      const largeursCellules = t.rows[0].cells.map(c => c.widthTwip);
      const coherent = t.gridCols.length === 3 && t.gridCols.every((w, i) => w === largeursCellules[i]);
      // 100 twips/colonne = le repli interne de docx.js quand `columnWidths` est absent : le symptôme exact de la régression.
      const pasLeRepli = t.gridCols.every(w => w > 200);
      return { pass: coherent && pasLeRepli && t.rows.length === 2, notes: JSON.stringify({ gridCols: t.gridCols, cellules: largeursCellules, lignes: t.rows.length }) };
    });

  add('docx_table_measured_widths_not_equal_split',
    'Les largeurs de colonnes sont MESURÉES sur le rendu réel (comme le PDF), pas réparties à parts égales',
    async (h) => {
      // Un <colgroup> avec des largeurs explicites, ce que TipTap sérialise après un redimensionnement de colonne : c'est exactement le cas que la
      // répartition à parts égales de la V1 ignorait (le <col> ne porte qu'un minimum px, jamais un pourcentage - d'où la mesure du rendu réel).
      const parts = await h.exportDocxParts('<table><colgroup><col style="width: 500px"><col style="width: 150px"></colgroup><tbody><tr><td><p>large</p></td><td><p>etroite</p></td></tr></tbody></table>');
      const t = h.docxTables(parts.doc)[0];
      const [a, b] = t.gridCols;
      // 500px/150px = un rapport d'environ 3.3 ; on vérifie l'ORDRE DE GRANDEUR (la mesure inclut padding/bordures), pas une égalité au twip près.
      const ratio = a / b;
      return { pass: ratio > 2.5 && ratio < 4.5, notes: JSON.stringify({ gridCols: t.gridCols, ratio }) };
    });

  add('docx_table_equal_columns_stay_equal_when_the_small_gap_to_the_margin_is_closed',
    'Trois colonnes égales qui n\'atteignent pas tout à fait la marge se partagent le petit reste : aucune ne devient plus large que les autres (sinon une ligne de plus ou de moins dans ses cases, d\'autres coupures de page)',
    async (h) => {
      // Un tableau aux marges de Word (`data-cell-padding="word"`) dont 3 colonnes de 229 px, marges comprises, tombent un peu (< 2 %) sous la largeur utile : la page entière.
      // Avant, tout le reste allait à la colonne la plus large (3 590 / 3 590 / 3 606 sur une page de 10 786 twips).
      const parts = await h.exportDocxParts('<table data-cell-padding="word"><colgroup><col style="width: 229px"><col style="width: 229px"><col style="width: 229px"></colgroup><tbody><tr><td><p>A</p></td><td><p>B</p></td><td><p>C</p></td></tr></tbody></table>');
      const t = h.docxTables(parts.doc)[0];
      const [a, b, c] = t.gridCols;
      const somme = a + b + c;
      const ecart = Math.max(a, b, c) - Math.min(a, b, c);
      return { pass: t.gridCols.length === 3 && ecart <= 2 && somme > 10000, notes: JSON.stringify({ gridCols: t.gridCols, somme, ecart }) };
    });

  add('docx_table_colspan',
    'Un colspan devient <w:gridSpan> et la cellule occupe la largeur cumulée des colonnes fusionnées',
    async (h) => {
      const parts = await h.exportDocxParts('<table><tbody><tr><td colspan="2"><p>fusion</p></td></tr><tr><td><p>A</p></td><td><p>B</p></td></tr></tbody></table>');
      const t = h.docxTables(parts.doc)[0];
      const fusion = t.rows[0].cells[0];
      const somme = t.gridCols.reduce((x, y) => x + y, 0);
      return { pass: fusion.gridSpan === 2 && Math.abs(fusion.widthTwip - somme) <= 1, notes: JSON.stringify({ gridSpan: fusion.gridSpan, largeur: fusion.widthTwip, sommeColonnes: somme }) };
    });

  add('docx_table_cell_keeps_rich_content',
    'Une cellule garde ses blocs riches (liste, titre), pas seulement du texte brut',
    async (h) => {
      const parts = await h.exportDocxParts('<table><tbody><tr><td><h2>Titre</h2><ul><li>item</li></ul></td><td><p>B</p></td></tr></tbody></table>');
      const ps = h.docxParagraphs(parts.doc);
      const titre = ps.find(p => p.text === 'Titre');
      const item = ps.find(p => p.text === 'item');
      return { pass: !!titre && titre.style === 'Heading2' && !!item && !!item.numId, notes: JSON.stringify({ titreStyle: titre && titre.style, itemNumId: item && item.numId }) };
    });

  // Le fond de chaque cellule, dans l'ordre du document : le <w:shd> posé directement sur sa <w:tcPr> (celui d'un texte surligné est dans un <w:rPr>, jamais pris pour un fond de cellule).
  const tableCellFills = doc => Array.from(doc.getElementsByTagName('w:tc')).map(tc => {
    const tcPr = Array.from(tc.children).find(n => n.nodeName === 'w:tcPr');
    const shd = tcPr && Array.from(tcPr.children).find(n => n.nodeName === 'w:shd');
    return { text: tc.textContent, fill: shd ? shd.getAttribute('w:fill') : null, val: shd ? shd.getAttribute('w:val') : null };
  });

  // Fiche mission d'Antoine (01/10) : la colonne d'étiquettes est bleue dans l'éditeur, la Lecture et le PDF, et sortait sans fond dans le Word. Le fond est celui du style en ligne de la cellule, comme le PDF
  // (js/pdf-export.js) : le fond calculé suivrait le thème sombre de l'éditeur.
  add('docx_table_cell_background_follows_the_editor',
    'Le fond d\'une cellule de tableau (rgb, nom de couleur, #abc) devient le <w:shd> de sa <w:tcPr>, comme dans le PDF ; sans fond ou transparent, la cellule n\'en a pas, et un texte surligné n\'en donne pas à sa cellule',
    async (h) => {
      const cell = (style, inner) => '<td' + (style ? ' style="' + style + '"' : '') + '><p>' + inner + '</p></td>';
      const html = '<table><tbody>'
        + '<tr>' + cell('background-color: rgb(138, 210, 254);', 'bleu') + cell('', 'sans fond') + '</tr>'
        + '<tr>' + cell('background-color: yellow', 'nommé') + cell('background-color: #f00', 'court') + '</tr>'
        + '<tr>' + cell('background-color: transparent', 'transparent') + cell('background-color: rgba(0, 0, 0, 0)', 'alpha nul') + '</tr>'
        + '<tr>' + cell('', '<span style="background-color: #00ff00">surligné</span>') + cell('background-color: rgb(138, 210, 254);', 'bleu bis') + '</tr>'
        + '<tr><td colspan="2" style="background-color: rgb(138, 210, 254);"><p>fusion</p></td></tr>'
        + '</tbody></table>';
      const parts = await h.exportDocxParts(html);
      const fills = tableCellFills(parts.doc);
      const wanted = { bleu: '8AD2FE', 'sans fond': null, 'nommé': 'FFFF00', court: 'FF0000', transparent: null, 'alpha nul': null, 'surligné': null, 'bleu bis': '8AD2FE', fusion: '8AD2FE' };
      const bad = [];
      fills.forEach(f => {
        if (f.fill !== wanted[f.text]) bad.push(f.text + ' : fond=' + f.fill + ' (attendu ' + wanted[f.text] + ')');
        if (f.fill && f.val !== 'clear') bad.push(f.text + ' : motif=' + f.val + ' (attendu clear)');
      });
      const surligne = h.docxParagraphs(parts.doc).flatMap(p => p.runs).find(r => r.text === 'surligné');
      if (!surligne || surligne.highlight !== '00FF00') bad.push('le surlignage du texte a changé : ' + (surligne && surligne.highlight));
      const fusion = h.docxTables(parts.doc)[0].rows[4].cells[0];
      if (fusion.gridSpan !== 2) bad.push('fusion : gridSpan=' + fusion.gridSpan);
      return { pass: fills.length === 9 && !bad.length, notes: bad.length ? bad.join(' | ') : JSON.stringify(fills.map(f => f.text + '=' + f.fill)) };
    });

  add('docx_a_patterned_cell_fill_becomes_the_nearest_word_shading',
    'Un fond de case à motif sort en <w:shd> de Word : la trame la plus proche en w:val (hachures → diagStripe, quadrillage → horzCross, points → pctNN), l\'encre en w:color, le fond de la case en w:fill (blanc à défaut) ; une case au fond uni reste « clear »',
    async (h) => {
      const cell = (attrs, inner) => '<td' + attrs + '><p>' + inner + '</p></td>';
      const html = '<table><tbody>'
        + '<tr>' + cell(' data-fill-pattern="dnDiag" data-fill-ink="#c00000" style="background-color: #ffff00"', 'hachure') + cell(' data-fill-pattern="pct25" data-fill-ink="#000000"', 'points') + '</tr>'
        + '<tr>' + cell(' data-fill-pattern="diagCross" data-fill-ink="#1f4e79"', 'croisé') + cell(' style="background-color: #ffff00"', 'uni') + '</tr>'
        + '<tr>' + cell(' data-fill-pattern="dnDiag" data-fill-ink="rouge" style="background-color: #00ff00"', 'encre illisible') + cell('', 'nu') + '</tr>'
        + '</tbody></table>';
      const parts = await h.exportDocxParts(html);
      const fills = Object.fromEntries(Array.from(parts.doc.getElementsByTagName('w:tc')).map((tc) => {
        const tcPr = Array.from(tc.children).find(n => n.nodeName === 'w:tcPr');
        const shd = tcPr && Array.from(tcPr.children).find(n => n.nodeName === 'w:shd');
        return [tc.textContent, shd ? { val: shd.getAttribute('w:val'), fill: shd.getAttribute('w:fill'), color: shd.getAttribute('w:color') } : null];
      }));
      const wanted = {
        hachure: { val: 'diagStripe', fill: 'FFFF00', color: 'C00000' },
        points: { val: 'pct25', fill: 'FFFFFF', color: '000000' },
        'croisé': { val: 'diagCross', fill: 'FFFFFF', color: '1F4E79' },
        uni: { val: 'clear', fill: 'FFFF00', color: 'auto' },
        'encre illisible': { val: 'clear', fill: '00FF00', color: 'auto' },
        nu: null,
      };
      const bad = Object.keys(wanted).filter(name => JSON.stringify(fills[name]) !== JSON.stringify(wanted[name])).map(name => name + ' : ' + JSON.stringify(fills[name]) + ' (attendu ' + JSON.stringify(wanted[name]) + ')');
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : JSON.stringify(fills) };
    });

  // --- Réglages de la grille sur un tableau de document (tableau réglé : bords, alignement vertical, hauteurs de lignes, quadrillage masqué, largeur) ---
  // Le Word lisait la couleur de fond et rien d'autre : un tableau de document réglé avec la barre de la case (js/grid-editor.js, marques `data-border-*`, `data-valign`,
  // `data-row-height`, `data-grid-lines`) sortait avec les traits de départ de Word, tous les contenus en haut des cases et des lignes à la hauteur de leur texte.
  const tableCellsOf = doc => Array.from(doc.getElementsByTagName('w:tc')).map(tc => ({
    text: tc.textContent,
    borders: (() => {
      const el = tc.getElementsByTagName('w:tcBorders')[0];
      if (!el) return null;
      const out = {};
      Array.from(el.children).forEach((b) => { out[b.nodeName.slice(2)] = b.getAttribute('w:val') + (b.getAttribute('w:val') === 'single' ? ':' + b.getAttribute('w:color') : ''); });
      return out;
    })(),
    vAlign: (() => { const el = tc.getElementsByTagName('w:vAlign')[0]; return el ? el.getAttribute('w:val') : null; })(),
  }));
  // Les quatre bords d'une case sur une ligne, dans un ordre fixe (docx.js écrit haut, gauche, bas, droite).
  const bordersLine = sides => ['top', 'right', 'bottom', 'left'].map(side => side + '=' + (sides ? sides[side] : null)).join(' ');
  const tableLevelBorders = doc => {
    const el = doc.getElementsByTagName('w:tblBorders')[0];
    return el ? Array.from(el.children).map(b => b.nodeName.slice(2) + '=' + b.getAttribute('w:val')).join(',') : null;
  };
  const tableWidthTwip = doc => { const el = doc.getElementsByTagName('w:tblW')[0]; return el ? Number(el.getAttribute('w:w')) : null; };

  add('docx_table_borders_set_with_the_cell_bar_come_out_in_word',
    'Les bords réglés d\'un tableau (aucun trait, une couleur) sortent dans le <w:tcBorders> de chaque case, accordés d\'une case à sa voisine, et les traits du tableau sont coupés en dessous ; un tableau sans réglage garde les traits de départ de Word',
    async (h) => {
      const cell = (label, attrs) => '<td' + (attrs || '') + '><p>' + label + '</p></td>';
      const set = '<table><tbody>'
        + '<tr>' + cell('A', ' data-border-right="none"') + cell('B', ' data-border-bottom="#ff0000"') + '</tr>'
        + '<tr>' + cell('C') + cell('D') + '</tr>'
        + '</tbody></table>';
      const plain = '<table><tbody><tr>' + cell('A') + cell('B') + '</tr><tr>' + cell('C') + cell('D') + '</tr></tbody></table>';
      const withMarks = await h.exportDocxParts(set);
      const without = await h.exportDocxParts(plain);
      const cells = tableCellsOf(withMarks.doc);
      const byText = Object.fromEntries(cells.map(c => [c.text, c.borders]));
      const bad = [];
      const expect = (label, got, wanted) => { if (bordersLine(got) !== bordersLine(wanted)) bad.push(label + ' : ' + bordersLine(got) + ' (attendu ' + bordersLine(wanted) + ')'); };
      // A : trait de droite coupé, et B (sa voisine) dit la même chose pour son trait de gauche ; B : trait du bas rouge, D (en dessous) dit la même chose pour son trait du haut.
      expect('A', byText.A, { top: 'single:auto', right: 'none', bottom: 'single:auto', left: 'single:auto' });
      expect('B', byText.B, { top: 'single:auto', right: 'single:auto', bottom: 'single:FF0000', left: 'none' });
      expect('C', byText.C, { top: 'single:auto', right: 'single:auto', bottom: 'single:auto', left: 'single:auto' });
      expect('D', byText.D, { top: 'single:FF0000', right: 'single:auto', bottom: 'single:auto', left: 'single:auto' });
      if (tableLevelBorders(withMarks.doc) !== 'top=none,left=none,bottom=none,right=none,insideH=none,insideV=none') bad.push('traits du tableau : ' + tableLevelBorders(withMarks.doc));
      if (tableCellsOf(without.doc).some(c => c.borders)) bad.push('un tableau sans réglage ne doit porter aucun <w:tcBorders>');
      if (tableLevelBorders(without.doc) !== 'top=single,left=single,bottom=single,right=single,insideH=single,insideV=single') bad.push('traits de départ : ' + tableLevelBorders(without.doc));
      return { pass: cells.length === 4 && !bad.length, notes: bad.length ? bad.join(' | ') : JSON.stringify(byText) };
    });

  add('docx_table_grid_lines_off_hides_the_start_lines_in_word',
    'Le quadrillage masqué d\'un tableau (`data-grid-lines="off"`) retire les traits de départ dans le Word, mais pas un trait posé exprès (« Par défaut » : auto, ou une couleur)',
    async (h) => {
      const html = '<table data-grid-lines="off"><tbody>'
        + '<tr><td data-border-bottom="auto"><p>A</p></td><td><p>B</p></td></tr>'
        + '<tr><td><p>C</p></td><td data-border-left="#00aa00"><p>D</p></td></tr>'
        + '</tbody></table>';
      const parts = await h.exportDocxParts(html);
      const byText = Object.fromEntries(tableCellsOf(parts.doc).map(c => [c.text, c.borders]));
      const none = 'none';
      const bad = [];
      const expect = (label, got, wanted) => { if (bordersLine(got) !== bordersLine(wanted)) bad.push(label + ' : ' + bordersLine(got) + ' (attendu ' + bordersLine(wanted) + ')'); };
      // A garde son trait du bas (posé exprès), que C partage pour son trait du haut ; B et D n'ont que le trait de gauche de D (vert), que C partage pour son trait de droite.
      expect('A', byText.A, { top: none, right: none, bottom: 'single:auto', left: none });
      expect('B', byText.B, { top: none, right: none, bottom: none, left: none });
      expect('C', byText.C, { top: 'single:auto', right: 'single:00AA00', bottom: none, left: none });
      expect('D', byText.D, { top: none, right: none, bottom: none, left: 'single:00AA00' });
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : JSON.stringify(byText) };
    });

  add('docx_table_vertical_align_set_with_the_cell_bar_comes_out_in_word',
    'L\'alignement vertical d\'une case (en haut, au milieu, en bas) devient le <w:vAlign> de sa cellule ; une case sans réglage n\'en a pas',
    async (h) => {
      const html = '<table><tbody><tr>'
        + '<td data-valign="top"><p>H</p></td><td data-valign="middle"><p>M</p></td><td data-valign="bottom"><p>B</p></td><td><p>N</p></td><td data-valign="diagonal"><p>X</p></td>'
        + '</tr></tbody></table>';
      const parts = await h.exportDocxParts(html);
      const got = Object.fromEntries(tableCellsOf(parts.doc).map(c => [c.text, c.vAlign]));
      const pass = got.H === 'top' && got.M === 'center' && got.B === 'bottom' && got.N === null && got.X === null;
      return { pass, notes: JSON.stringify(got) };
    });

  add('docx_table_row_height_set_with_the_grid_comes_out_as_a_minimum_in_word',
    'La hauteur d\'une ligne (`data-row-height`, en px) devient un <w:trHeight> « au moins » en twips (15 par px) : une ligne que son texte agrandit grandit ; une ligne sans réglage n\'en a pas',
    async (h) => {
      const html = '<table><tbody>'
        + '<tr data-row-height="40" style="height: 40px"><td><p>A</p></td></tr>'
        + '<tr><td><p>B</p></td></tr>'
        + '<tr data-row-height="100" style="height: 100px"><td><p>C</p></td></tr>'
        + '</tbody></table>';
      const parts = await h.exportDocxParts(html);
      const heights = Array.from(parts.doc.getElementsByTagName('w:tr')).map((tr) => {
        const el = tr.getElementsByTagName('w:trHeight')[0];
        return el ? el.getAttribute('w:val') + ':' + el.getAttribute('w:hRule') : null;
      });
      const pass = JSON.stringify(heights) === JSON.stringify(['600:atLeast', null, '1500:atLeast']);
      return { pass, notes: JSON.stringify(heights) };
    });

  add('docx_table_narrower_than_the_page_keeps_its_width_in_word',
    'Un tableau dont les colonnes sont plus étroites que la page garde sa largeur dans le Word (Word l\'étirait à toute la page) ; un tableau de la largeur du texte reste à la largeur de la page',
    async (h) => {
      const narrow = '<table style="width: 240px;"><colgroup><col style="width: 120px;"><col style="width: 120px;"></colgroup><tbody><tr><td><p>A</p></td><td><p>B</p></td></tr></tbody></table>';
      const full = '<table><tbody><tr><td><p>A</p></td><td><p>B</p></td></tr></tbody></table>';
      const narrowParts = await h.exportDocxParts(narrow);
      const fullParts = await h.exportDocxParts(full);
      const section = h.docxSectionProps(fullParts.doc);
      const pageText = section.widthTwip - section.margins.left - section.margins.right;
      const narrowTable = h.docxTables(narrowParts.doc)[0];
      const widthNarrow = tableWidthTwip(narrowParts.doc);
      const sum = narrowTable.gridCols.reduce((a, b) => a + b, 0);
      const pass = widthNarrow === sum && widthNarrow < pageText / 2 && tableWidthTwip(fullParts.doc) === pageText;
      return { pass, notes: JSON.stringify({ narrow: widthNarrow, sumOfColumns: sum, full: tableWidthTwip(fullParts.doc), pageText }) };
    });

  // --- Module 2 colonnes ---
  add('docx_two_columns_borderless_table',
    'Le module 2 colonnes est émulé par un tableau SANS bordures, avec une cellule vide au milieu qui reproduit la gouttière CSS',
    async (h) => {
      const parts = await h.exportDocxParts('<div class="two-columns-zone" style="--layout-left: 50%"><div class="two-columns-column"><p>G</p></div><div class="two-columns-column"><p>D</p></div></div>');
      const t = h.docxTables(parts.doc)[0];
      if (!t) return { pass: false, notes: 'aucun tableau produit' };
      const cells = t.rows[0].cells;
      const pass = t.rows.length === 1 && cells.length === 3 && cells.every(c => c.borderless === true)
        && cells[0].text === 'G' && cells[1].text === '' && cells[2].text === 'D';
      return { pass, notes: JSON.stringify({ lignes: t.rows.length, cellules: cells.map(c => ({ t: c.text, sansBordure: c.borderless })) }) };
    });

  add('docx_two_columns_gutter_matches_css_gap',
    'La colonne séparatrice fait exactement la largeur de la gouttière CSS (gap: 16px) - sans elle, les deux colonnes se touchent dans Word',
    async (h) => {
      const parts = await h.exportDocxParts('<div class="two-columns-zone" style="--layout-left: 50%"><div class="two-columns-column"><p>G</p></div><div class="two-columns-column"><p>D</p></div></div>');
      const t = h.docxTables(parts.doc)[0];
      const gouttiere = Math.round(16 * 15); // 16px * PX_TO_TWIP
      return { pass: t.gridCols[1] === gouttiere, notes: JSON.stringify({ gridCols: t.gridCols, gouttiereAttendue: gouttiere }) };
    });

  add('docx_two_columns_cells_keep_the_editor_inset_and_the_zone_margin',
    'Les cases de la zone 2 colonnes ont les marges de l\'éditeur : 5 px (4 de remplissage, 1 de bordure) entre le bord de la colonne et son texte, 6 px de marge au-dessus et au-dessous de la zone (un paragraphe de cette hauteur avant et après le tableau) ; la gouttière n\'en a pas (campagne « Fiabiliser les exports » du 27/11 : le Word coupait ses lignes 10 px plus large et tenait 22 px de moins)',
    async (h) => {
      const parts = await h.exportDocxParts('<p>Avant</p><div class="two-columns-zone" style="--layout-left: 50%"><div class="two-columns-column"><p>G</p></div><div class="two-columns-column"><p>D</p></div></div><p>Après</p>');
      const marges = Array.from(parts.doc.getElementsByTagName('w:tcMar')).map(m => Array.from(m.children).map(c => c.getAttribute('w:w')).join(','));
      const attendu = ['75,75,75,75', '0,0,0,0', '75,75,75,75'].map(x => x);
      const norm = m => m.split(',').sort().join(',');
      const margesOk = marges.length === 3 && marges.map(norm).join('|') === attendu.map(norm).join('|');
      const body = parts.doc.getElementsByTagName('w:body')[0];
      const blocs = Array.from(body.children).filter(el => el.nodeName !== 'w:sectPr');
      const names = blocs.map(el => el.nodeName);
      const iTable = names.indexOf('w:tbl');
      const exact = el => { const sp = el && el.getElementsByTagName ? el.getElementsByTagName('w:spacing')[0] : null; return sp ? sp.getAttribute('w:line') + '/' + sp.getAttribute('w:lineRule') : ''; };
      const avant = exact(blocs[iTable - 1]); const apres = exact(blocs[iTable + 1]);
      return { pass: margesOk && avant === '90/exact' && apres === '90/exact', notes: JSON.stringify({ marges, names, avant, apres }) };
    });

  add('docx_two_columns_text_is_narrower_than_the_column_box',
    'Ce qui s\'écrit dans une colonne l\'est pour la largeur du TEXTE de l\'éditeur (la boîte moins 2 x 5 px), pas celle de la boîte : un encadré dans la colonne tient dans le texte de la colonne',
    async (h) => {
      const box = 11906 - 560 - 560; // le contenu de la page A4, en twips
      const gauche = Math.round(box * 0.5);
      const colonne = gauche - 2 * 75;
      const parts = await h.exportDocxParts('<div class="two-columns-zone" style="--layout-left: 50%"><div class="two-columns-column"><div class="callout" data-color="blue" data-icon="info" role="note"><p>Note</p></div></div><div class="two-columns-column"><p>D</p></div></div>');
      const all = Array.from(parts.doc.getElementsByTagName('w:tbl'));
      const intern = all.length > 1 ? all[1] : null;
      const width = intern ? Number(intern.getElementsByTagName('w:tblW')[0].getAttribute('w:w')) : 0;
      return { pass: !!intern && width > 0 && width <= colonne + 2, notes: JSON.stringify({ width, colonne, gauche }) };
    });

  add('docx_two_columns_percentage_width',
    'Une répartition en POURCENTAGE est appliquée à la largeur de contenu de la page',
    async (h) => {
      const parts = await h.exportDocxParts('<div class="two-columns-zone" style="--layout-left: 34%"><div class="two-columns-column"><p>G</p></div><div class="two-columns-column"><p>D</p></div></div>');
      const t = h.docxTables(parts.doc)[0];
      const contenu = 11906 - 560 - 560; // A4 moins les marges par défaut, en twips
      const gouttiere = Math.round(16 * 15);
      const gauche = Math.round(contenu * 0.34);
      const attendu = [gauche, gouttiere, contenu - gauche - gouttiere];
      return { pass: JSON.stringify(t.gridCols) === JSON.stringify(attendu), notes: JSON.stringify({ gridCols: t.gridCols, attendu }) };
    });

  add('docx_two_columns_from_a_word_section_keep_the_section_gap_and_have_no_inset_nor_margin',
    'Une zone 2 colonnes venue d\'une section de Word (`data-zone-gap`) garde l\'intervalle de la section (283 twips pour 0,5 cm, pas les 240 de l\'éditeur), ses cases n\'ont aucune marge (5 px de chaque côté rétrécissaient le texte de 10 px : « Socio-Economiques » passait à la ligne) et aucun paragraphe d\'espace ne l\'entoure (le CSS de l\'import lui ôte sa marge)',
    async (h) => {
      const zone = '<div class="two-columns-zone" style="--layout-left: 90mm; --layout-left-mm: 90mm; --pp-zone-gap: 18.9px" data-zone-gap="18.9"><div class="two-columns-column"><p>G</p></div><div class="two-columns-column"><p>D</p></div></div>';
      const parts = await h.exportDocxParts('<p>Avant</p>' + zone + '<p>Après</p>');
      const t = h.docxTables(parts.doc)[0];
      const marges = Array.from(parts.doc.getElementsByTagName('w:tcMar')).map(m => Array.from(m.children).map(c => c.getAttribute('w:w')).join(','));
      const body = parts.doc.getElementsByTagName('w:body')[0];
      const blocs = Array.from(body.children).filter(el => el.nodeName !== 'w:sectPr').map(el => el.nodeName);
      const gauche = Math.round(90 * 1440 / 25.4);
      const gouttiere = Math.round(18.9 * 15);
      const pass = t.gridCols[0] === gauche && t.gridCols[1] === gouttiere && t.gridCols[0] + t.gridCols[1] + t.gridCols[2] === 11906 - 560 - 560
        && marges.length === 3 && marges.every(m => m === '0,0,0,0') && blocs.join(',') === 'w:p,w:tbl,w:p';
      return { pass, notes: JSON.stringify({ gridCols: t.gridCols, gauche, gouttiere, marges, blocs }) };
    });

  add('docx_two_columns_mm_width',
    'Une largeur de colonne réglée en MILLIMÈTRES est convertie directement, sans repasser par un pourcentage arrondi',
    async (h) => {
      const parts = await h.exportDocxParts('<div class="two-columns-zone" style="--layout-left: 50%; --layout-left-mm: 60"><div class="two-columns-column"><p>G</p></div><div class="two-columns-column"><p>D</p></div></div>');
      const t = h.docxTables(parts.doc)[0];
      const gauche = Math.round(60 * 1440 / 25.4); // 60mm en twips
      const contenu = 11906 - 560 - 560;
      const gouttiere = Math.round(16 * 15);
      // La largeur en mm choisie par l'utilisateur doit se retrouver EXACTE dans le fichier : c'est tout l'intérêt du réglage en mm.
      return { pass: t.gridCols[0] === gauche && t.gridCols[2] === contenu - gauche - gouttiere, notes: JSON.stringify({ gridCols: t.gridCols, attenduGauche: gauche }) };
    });

  // --- Mise en page de section ---
  add('docx_page_size_and_default_margins',
    'Page A4 et marges par défaut (28pt = 560 twips) identiques à celles du PDF',
    async (h) => {
      const parts = await h.exportDocxParts('<p>a</p>');
      const s = h.docxSectionProps(parts.doc);
      const pass = s.widthTwip === 11906 && s.heightTwip === 16838
        && ['top', 'right', 'bottom', 'left'].every(k => s.margins[k] === 560);
      return { pass, notes: JSON.stringify(s) };
    });

  add('docx_custom_page_margins',
    'Les marges de page configurées dans l\'éditeur (PageLayout) arrivent telles quelles en <w:pgMar>',
    async (h) => {
      const margins = { top: 1134, right: 850, bottom: 1701, left: 2268 }; // 20 / 15 / 30 / 40 mm
      const parts = await h.exportDocxParts('<p>a</p>', null, margins);
      const s = h.docxSectionProps(parts.doc);
      const ok = ['top', 'right', 'bottom', 'left'].every(k => s.margins[k] === margins[k]);
      return { pass: ok, notes: JSON.stringify({ got: s.margins, attendu: margins }) };
    });

  add('docx_custom_margins_shrink_content_width',
    'Des marges plus larges rétrécissent d\'autant la largeur de contenu utilisée par les tableaux',
    async (h) => {
      const margins = { top: 560, right: 1440, bottom: 560, left: 1440 };
      const html = '<div class="two-columns-zone" style="--layout-left: 50%"><div class="two-columns-column"><p>G</p></div><div class="two-columns-column"><p>D</p></div></div>';
      const parts = await h.exportDocxParts(html, null, margins);
      const t = h.docxTables(parts.doc)[0];
      const contenu = 11906 - 1440 - 1440;
      return { pass: t.gridCols.reduce((a, b) => a + b, 0) === contenu, notes: JSON.stringify({ gridCols: t.gridCols, contenuAttendu: contenu }) };
    });

  // --- En-tête / pied de page ---
  add('docx_header_footer_parts',
    'En-tête et pied activés -> parties header1.xml / footer1.xml référencées par la section',
    async (h) => {
      const hf = { enabled: true, differentFirstPage: false, header: { default: '<p>Mon en-tete</p>' }, footer: { default: '<p>Mon pied</p>' } };
      const parts = await h.exportDocxParts('<p>corps</p>', hf);
      const s = h.docxSectionProps(parts.doc);
      const header = parts.part('word/header1.xml');
      const footer = parts.part('word/footer1.xml');
      const pass = s.headerRefs.includes('default') && s.footerRefs.includes('default')
        && meaningful(h.docxParagraphs(header)).map(p => p.text).join('') === 'Mon en-tete'
        && meaningful(h.docxParagraphs(footer)).map(p => p.text).join('') === 'Mon pied'
        && s.titlePg === false;
      return { pass, notes: JSON.stringify({ headerRefs: s.headerRefs, footerRefs: s.footerRefs, titlePg: s.titlePg }) };
    });

  add('docx_header_footer_different_first_page',
    '"Première page différente" -> <w:titlePg> + une seconde paire de parties (type "first")',
    async (h) => {
      const hf = { enabled: true, differentFirstPage: true, header: { default: '<p>Suite</p>', first: '<p>Premiere</p>' }, footer: { default: '<p>PiedSuite</p>', first: '<p>PiedPremiere</p>' } };
      const parts = await h.exportDocxParts('<p>corps</p>', hf);
      const s = h.docxSectionProps(parts.doc);
      const textes = parts.names.filter(n => /word\/header\d+\.xml$/.test(n)).map(n => meaningful(h.docxParagraphs(parts.part(n))).map(p => p.text).join(''));
      const pass = s.titlePg === true && s.headerRefs.includes('first') && s.headerRefs.includes('default')
        && s.footerRefs.includes('first') && textes.sort().join('|') === 'Premiere|Suite';
      return { pass, notes: JSON.stringify({ titlePg: s.titlePg, headerRefs: s.headerRefs, footerRefs: s.footerRefs, textes }) };
    });

  add('docx_header_footer_absent_when_disabled',
    'En-tête/pied désactivés -> aucune partie header/footer dans le paquet',
    async (h) => {
      const parts = await h.exportDocxParts('<p>corps</p>', { enabled: false, header: { default: '<p>ignore</p>' } });
      const hf = parts.names.filter(n => /word\/(header|footer)\d+\.xml$/.test(n));
      return { pass: hf.length === 0, notes: 'parties trouvées : ' + JSON.stringify(hf) };
    });

  add('docx_page_number_native_field',
    'Le badge "numéro de page" devient un VRAI champ Word (PAGE / NUMPAGES), pas un nombre figé - ce que le PDF ne peut pas faire',
    async (h) => {
      const hf = { enabled: true, differentFirstPage: false, footer: { default: '<p><span class="page-number-badge" data-format="n-slash-total">1/1</span></p>' } };
      const parts = await h.exportDocxParts('<p>corps</p>', hf);
      const footer = parts.part('word/footer1.xml');
      const champs = h.docxFields(footer);
      const texte = meaningful(h.docxParagraphs(footer)).map(p => p.text).join('');
      return { pass: JSON.stringify(champs) === JSON.stringify(['PAGE', 'NUMPAGES']) && texte === '/', notes: JSON.stringify({ champs, texte }) };
    });

  add('docx_page_number_formats',
    'Les formats du badge ("n", "Page n", "n/total", et "total" : le nombre de pages seul, posé par l\'import Word) produisent les bons champs et libellés',
    async (h) => {
      const attendus = { n: { champs: ['PAGE'], texte: '' }, 'page-n': { champs: ['PAGE'], texte: 'Page ' }, 'n-slash-total': { champs: ['PAGE', 'NUMPAGES'], texte: '/' }, total: { champs: ['NUMPAGES'], texte: '' } };
      const bad = [];
      for (const [format, attendu] of Object.entries(attendus)) {
        const hf = { enabled: true, footer: { default: '<p><span class="page-number-badge" data-format="' + format + '"></span></p>' } };
        const parts = await h.exportDocxParts('<p>c</p>', hf);
        const footer = parts.part('word/footer1.xml');
        const champs = h.docxFields(footer);
        const texte = meaningful(h.docxParagraphs(footer)).map(p => p.text).join('');
        if (JSON.stringify(champs) !== JSON.stringify(attendu.champs) || texte !== attendu.texte) bad.push(format + ' -> ' + JSON.stringify({ champs, texte }));
      }
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'les 4 formats sont conformes' };
    });

  // --- Notes de bas de page ---
  add('docx_footnotes_native',
    'Les notes de bas de page sont de VRAIES notes Word (footnotes.xml + <w:footnoteReference>), numérotées dans l\'ordre du document',
    async (h) => {
      const marker = (txt, n) => '<span class="footnote-ref-marker" data-note-text="' + txt + '">' + n + '</span>';
      const parts = await h.exportDocxParts('<p>a' + marker('Premiere note', 1) + ' b' + marker('Seconde note', 2) + '</p>');
      const notes = h.docxFootnotes(parts.part('word/footnotes.xml'));
      const refs = Array.from(parts.doc.getElementsByTagName('w:footnoteReference')).map(r => r.getAttribute('w:id'));
      const pass = JSON.stringify(refs) === JSON.stringify(['1', '2']) && notes['1'] === 'Premiere note' && notes['2'] === 'Seconde note';
      return { pass, notes: JSON.stringify({ refs, notes }) };
    });

  // Antoine, 22/10 (carte « Faire pareil dans le Word, le PDF et la Lecture pour ces trois ? », « Oui, aligner partout ») : la couleur, le souligné, le barré et le surlignage posés sur une note
  // s'écrivent sur son renvoi, qui reste le style « Renvoi de note » de Word (exposant). La bibliothèque (docx.FootnoteReferenceRun) ne prend aucun réglage de run : js/docx-export.js:footnoteRuns
  // écrit le même run avec les réglages en plus.
  add('docx_footnote_reference_carries_the_color_lines_and_highlight_put_on_the_note',
    'Le renvoi d\'une note de bas de page prend la couleur, le souligné, le barré et le surlignage que la personne a posés sur la note (avant, aucune marque n\'était écrite sur le renvoi) ; il garde le style « Renvoi de note » (exposant), sa référence à la note, et ni le gras ni la taille des marques autour de lui ; un renvoi sans réglage n\'écrit que ce style',
    async (h) => {
      const marker = txt => '<sup class="footnote-ref-marker" data-note-id="fn-' + txt + '" data-note-text="' + txt + '"></sup>';
      const html = '<p>a<span style="color: #b91c1c; background-color: #fde68a"><u><s>' + marker('Premiere') + '</s></u></span> b' + marker('Seconde') + ' c'
        + '<span style="color: #1d4ed8"><strong>' + marker('Troisieme') + '</strong></span></p>';
      const parts = await h.exportDocxParts(html);
      const runs = Array.from(parts.doc.getElementsByTagName('w:footnoteReference')).map(ref => ({ id: ref.getAttribute('w:id'), run: ref.parentNode }));
      const read = run => {
        const rPr = run.getElementsByTagName('w:rPr')[0];
        const el = tag => (rPr ? rPr.getElementsByTagName(tag)[0] : null);
        const val = (tag, attr = 'w:val') => { const found = el(tag); return found ? found.getAttribute(attr) : null; };
        return { style: val('w:rStyle'), color: val('w:color'), underline: !!el('w:u'), strike: !!el('w:strike'), fill: val('w:shd', 'w:fill'), bold: !!el('w:b') };
      };
      const got = runs.map(r => Object.assign({ id: r.id }, read(r.run)));
      const notes = h.docxFootnotes(parts.part('word/footnotes.xml'));
      const want = [
        { id: '1', style: 'FootnoteReference', color: 'B91C1C', underline: true, strike: true, fill: 'FDE68A', bold: false },
        { id: '2', style: 'FootnoteReference', color: null, underline: false, strike: false, fill: null, bold: false },
        { id: '3', style: 'FootnoteReference', color: '1D4ED8', underline: false, strike: false, fill: null, bold: false },
      ];
      const upper = got.map(g => Object.assign({}, g, { color: g.color && g.color.toUpperCase(), fill: g.fill && g.fill.toUpperCase() }));
      const pass = JSON.stringify(upper) === JSON.stringify(want) && notes['1'] === 'Premiere' && notes['2'] === 'Seconde' && notes['3'] === 'Troisieme';
      return { pass, notes: JSON.stringify({ got, notes }) };
    });

  // --- Sommaire ---
  // Le sommaire du .docx, lu dans le fichier : le contrôle de contenu `w:sdt` qui porte le champ (instruction, drapeau « à mettre à jour », entrées avec
  // leur style et leur lien) et, pour chaque lien, le paragraphe dont le signet porte ce nom (son style et son texte). null sans sommaire.
  const textOfNode = node => Array.from(node.getElementsByTagName('w:t')).map(t => t.textContent).join('');
  const styleOfParagraph = p => { const el = p.getElementsByTagName('w:pStyle')[0]; return el ? el.getAttribute('w:val') : null; };
  function tocOf(parts, sdtIndex) {
    const sdt = parts.doc.getElementsByTagName('w:sdt')[sdtIndex || 0];
    if (!sdt) return null;
    const chars = Array.from(sdt.getElementsByTagName('w:fldChar'));
    const bookmarks = Array.from(parts.doc.getElementsByTagName('w:bookmarkStart')).map(b => ({ id: b.getAttribute('w:id'), name: b.getAttribute('w:name'), paragraph: b.parentNode }));
    const alias = sdt.getElementsByTagName('w:alias')[0];
    return {
      sdt,
      alias: alias ? alias.getAttribute('w:val') : null,
      instructions: Array.from(sdt.getElementsByTagName('w:instrText')).map(el => el.textContent.trim()),
      fieldChars: chars.map(c => c.getAttribute('w:fldCharType')),
      dirty: chars.length ? chars[0].getAttribute('w:dirty') : null,
      entries: Array.from(sdt.getElementsByTagName('w:hyperlink')).map(link => {
        const target = bookmarks.find(b => b.name === link.getAttribute('w:anchor'));
        return { style: styleOfParagraph(link.parentNode), text: textOfNode(link), anchor: link.getAttribute('w:anchor'), targetStyle: target ? styleOfParagraph(target.paragraph) : null, targetText: target ? textOfNode(target.paragraph) : null };
      }),
    };
  }

  add('docx_toc_is_a_real_word_field',
    'Le sommaire est un VRAI champ TOC de Word (Word le refait, numéros de page compris, à « Mettre à jour les champs »), pas une liste fixe : instruction « TOC \\o "1-6" \\h », champ à mettre à jour à l\'ouverture, une entrée par titre qui mène à lui',
    async (h) => {
      const parts = await h.exportDocxParts('<div class="toc-marker"></div><h1>Alpha</h1><h2>Beta</h2><h1>Gamma</h1>');
      const toc = tocOf(parts);
      if (!toc) return { pass: false, notes: 'aucun contrôle de contenu (w:sdt) : le sommaire n\'est pas un champ' };
      const bad = [];
      if (toc.instructions.length !== 1 || !/^TOC\b/.test(toc.instructions[0]) || !toc.instructions[0].includes('\\o "1-6"') || !/\\h\b/.test(toc.instructions[0])) bad.push('instruction ' + JSON.stringify(toc.instructions));
      if (toc.fieldChars.join() !== 'begin,separate,end') bad.push('champ ' + toc.fieldChars.join());
      if (toc.dirty !== 'true') bad.push('w:dirty=' + toc.dirty);
      const wanted = [['TOC1', 'Alpha', 'Heading1'], ['TOC2', 'Beta', 'Heading2'], ['TOC1', 'Gamma', 'Heading1']];
      const got = toc.entries.map(e => [e.style, e.text, e.targetStyle]);
      if (JSON.stringify(got) !== JSON.stringify(wanted)) bad.push('entrées ' + JSON.stringify(got) + ' (attendu ' + JSON.stringify(wanted) + ')');
      toc.entries.forEach(e => { if (e.targetText !== e.text) bad.push('le lien « ' + e.text + ' » mène à « ' + e.targetText + ' »'); });
      // Le titre « Sommaire » est un paragraphe à part : hors du champ (une mise à jour ne l'efface pas) et sans style de titre (il ne se liste pas lui-même).
      const title = meaningful(h.docxParagraphs(parts.doc)).find(p => p.text === 'Sommaire');
      if (!title || title.style) bad.push('titre ' + JSON.stringify(title && title.style));
      if (toc.sdt.textContent.includes('Sommaire')) bad.push('le titre est dans le champ');
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : JSON.stringify({ instruction: toc.instructions[0], entrees: got }) };
    });

  // Les réglages du sommaire (js/toc-options.js, la barre au-dessus de lui) : les niveaux listés sont ceux du champ (`\\o "de-à"`) ET des entrées posées ; sans numéros de page le champ porte `\\n`.
  add('docx_toc_follows_levels_and_page_numbers_of_the_toc',
    'Le sommaire du Word suit ses réglages : « H2 à H3 » écrit `\\o "2-3"` et ne pose que les entrées de ces niveaux (les quatre titres gardent leur signet) ; « sans numéro de page » ajoute `\\n` au champ ; sans réglage rien ne change (`\\o "1-6"`, pas de `\\n`)',
    async (h) => {
      const body = '<h1>Alpha</h1><h2>Beta</h2><h3>Gamma</h3><h4>Delta</h4>';
      const bad = [];
      const read = async (marker, label) => {
        const parts = await h.exportDocxParts(marker + body);
        const toc = tocOf(parts);
        if (!toc) { bad.push(label + ' : aucun sommaire'); return null; }
        if (Array.from(parts.doc.getElementsByTagName('w:bookmarkStart')).length !== 4) bad.push(label + ' : les quatre titres n\'ont pas tous leur signet');
        return { instruction: toc.instructions[0], entries: toc.entries.map(e => e.style + '=' + e.text).join('|'), dirty: toc.dirty };
      };
      const plain = await read('<div class="toc-marker"></div>', 'sans réglage');
      if (plain && (!plain.instruction.includes('\\o "1-6"') || /\\n\b/.test(plain.instruction) || plain.entries !== 'TOC1=Alpha|TOC2=Beta|TOC3=Gamma|TOC4=Delta')) bad.push('sans réglage : ' + JSON.stringify(plain));
      const levels = await read('<div class="toc-marker" data-toc-from="2" data-toc-to="3" data-toc-pages="false"></div>', 'H2 à H3, sans numéros');
      if (levels && (!levels.instruction.includes('\\o "2-3"') || !/\\n "2-3"/.test(levels.instruction) || levels.entries !== 'TOC2=Beta|TOC3=Gamma' || levels.dirty !== 'true')) bad.push('H2 à H3, sans numéros : ' + JSON.stringify(levels));
      const withPages = await read('<div class="toc-marker" data-toc-to="3"></div>', 'jusqu\'à H3, avec numéros');
      if (withPages && (!withPages.instruction.includes('\\o "1-3"') || /\\n\b/.test(withPages.instruction) || withPages.entries !== 'TOC1=Alpha|TOC2=Beta|TOC3=Gamma')) bad.push('jusqu\'à H3 : ' + JSON.stringify(withPages));
      const noPagesAll = await read('<div class="toc-marker" data-toc-pages="false"></div>', 'tous niveaux, sans numéros');
      if (noPagesAll && (!noPagesAll.instruction.includes('\\o "1-6"') || !/\\n "1-6"/.test(noPagesAll.instruction) || noPagesAll.entries !== 'TOC1=Alpha|TOC2=Beta|TOC3=Gamma|TOC4=Delta')) bad.push('tous niveaux, sans numéros : ' + JSON.stringify(noPagesAll));
      // Aucun titre dans les niveaux choisis : la phrase « aucun titre » reste, rien à mettre à jour (pas de w:dirty).
      const none = await read('<div class="toc-marker" data-toc-from="5" data-toc-to="6"></div>', 'H5 à H6');
      if (none && (none.entries !== '' || none.dirty === 'true')) bad.push('H5 à H6 : ' + JSON.stringify(none));
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : JSON.stringify({ levels, noPagesAll }) };
    });

  add('docx_toc_bookmarks_unique_and_paired',
    'Chaque titre du corps porte son signet (nom « _Toc… » et w:id propres, début et fin appariés) : Word apparie un signet par son w:id, et docx.js 9.7.1 donne sinon le même id à tous ; deux sommaires visent les mêmes signets',
    async (h) => {
      const html = '<div class="toc-marker"></div><h1>Un</h1><h2>Deux</h2><h2>Trois</h2><h1>Quatre</h1><div class="toc-marker"></div>';
      const parts = await h.exportDocxParts(html);
      const starts = Array.from(parts.doc.getElementsByTagName('w:bookmarkStart')).map(b => ({ id: b.getAttribute('w:id'), name: b.getAttribute('w:name') }));
      const ends = Array.from(parts.doc.getElementsByTagName('w:bookmarkEnd')).map(b => b.getAttribute('w:id'));
      const bad = [];
      if (starts.length !== 4) bad.push(starts.length + ' signets (4 titres)');
      if (new Set(starts.map(b => b.id)).size !== starts.length) bad.push('w:id en double : ' + starts.map(b => b.id).join());
      if (new Set(starts.map(b => b.name)).size !== starts.length) bad.push('noms en double : ' + starts.map(b => b.name).join());
      if (starts.some(b => !/^_Toc\d+$/.test(b.name))) bad.push('noms hors « _Toc… » : ' + starts.map(b => b.name).join());
      if (ends.slice().sort().join() !== starts.map(b => b.id).sort().join()) bad.push('fins ' + ends.join() + ' / débuts ' + starts.map(b => b.id).join());
      [0, 1].forEach(i => {
        const toc = tocOf(parts, i);
        if (!toc) bad.push('sommaire ' + (i + 1) + ' absent');
        else if (toc.entries.map(e => e.targetText).join('|') !== 'Un|Deux|Trois|Quatre') bad.push('sommaire ' + (i + 1) + ' : ' + JSON.stringify(toc.entries.map(e => e.targetText)));
      });
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : JSON.stringify(starts) };
    });

  add('docx_toc_lists_body_headings_in_cells_and_boxes_not_in_headers',
    'Les titres du corps rangés dans une case de tableau ou un encadré sont au sommaire, avec leur signet ; un titre posé dans l\'en-tête n\'y est pas (ni signet)',
    async (h) => {
      const html = '<div class="toc-marker"></div><h1>Haut</h1><table><tbody><tr><td><h2>Dans la case</h2></td><td><p>x</p></td></tr></tbody></table>'
        + '<div class="callout" data-color="green" data-icon="check"><h3>Dans l\'encadré</h3></div>';
      const parts = await h.exportDocxParts(html, { enabled: true, differentFirstPage: false, header: { default: '<h1>Titre d\'en-tête</h1>' }, footer: { default: '<p>Pied</p>' } });
      const toc = tocOf(parts);
      const header = parts.parts['word/header1.xml'] || '';
      const bad = [];
      if (!toc) return { pass: false, notes: 'aucun sommaire' };
      const got = toc.entries.map(e => e.text + ' > ' + e.targetText);
      const wanted = ['Haut > Haut', 'Dans la case > Dans la case', 'Dans l\'encadré > Dans l\'encadré'];
      if (JSON.stringify(got) !== JSON.stringify(wanted)) bad.push('entrées ' + JSON.stringify(got));
      if (/_Toc/.test(header)) bad.push('un signet dans l\'en-tête');
      if (!header.includes('Titre d\'en-tête') && !header.includes('Titre d&apos;en-tête')) bad.push('le titre d\'en-tête a disparu de l\'en-tête');
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : JSON.stringify(got) };
    });

  add('docx_toc_styles_are_defined_with_the_toc',
    'Un document qui a un sommaire définit les styles « toc 1 » à « toc 6 » (indentation par niveau, gras du premier niveau), une seule fois chacun, que Word reprend en mettant le sommaire à jour ; sans sommaire, le document ne porte pas les leurs (docx 9.15 garde ses styles « toc » neutres et masqués dans tout document)',
    async (h) => {
      const withToc = await h.exportDocxParts('<div class="toc-marker"></div><h1>Alpha</h1><h2>Beta</h2>');
      const without = await h.exportDocxParts('<h1>Alpha</h1><h2>Beta</h2>');
      const stylesOf = (parts, id) => Array.from(parts.part('word/styles.xml').getElementsByTagName('w:style')).filter(st => st.getAttribute('w:styleId') === id);
      const hidden = st => !!st.getElementsByTagName('w:semiHidden')[0];
      const bad = [];
      [1, 2, 3, 4, 5, 6].forEach(n => {
        const found = stylesOf(withToc, 'TOC' + n);
        if (!found.length) return bad.push('TOC' + n + ' absent');
        // Un identifiant de style n'existe qu'une fois : celui du widget remplace le style neutre de la bibliothèque, il ne s'y ajoute pas.
        if (found.length !== 1) return bad.push('TOC' + n + ' défini ' + found.length + ' fois');
        const st = found[0];
        const name = st.getElementsByTagName('w:name')[0].getAttribute('w:val');
        const left = st.getElementsByTagName('w:ind')[0] ? st.getElementsByTagName('w:ind')[0].getAttribute('w:left') : null;
        const bold = !!st.getElementsByTagName('w:b')[0];
        if (name !== 'toc ' + n) bad.push('TOC' + n + ' nom ' + name);
        if (left !== String((n - 1) * 360)) bad.push('TOC' + n + ' retrait ' + left);
        if (bold !== (n === 1)) bad.push('TOC' + n + ' gras ' + bold);
        if (hidden(st)) bad.push('TOC' + n + ' masqué alors que le sommaire s\'en sert');
      });
      // Sans sommaire, ce qui reste est le style neutre et masqué de la bibliothèque : jamais celui du widget (ni gras, ni retrait de 360).
      [1, 2, 3, 4, 5, 6].forEach(n => {
        const found = stylesOf(without, 'TOC' + n);
        if (found.length > 1) bad.push('TOC' + n + ' défini ' + found.length + ' fois sans sommaire');
        found.forEach((st) => { if (!hidden(st) || st.getElementsByTagName('w:b')[0]) bad.push('TOC' + n + ' du widget présent sans sommaire'); });
      });
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'six styles, un seul de chaque avec le sommaire, aucun du widget sans' };
    });

  add('docx_toc_without_headings',
    'Un sommaire sans aucun titre dans le document ne casse pas l\'export : le champ garde la phrase « aucun titre » et n\'est pas marqué à mettre à jour (rien à mettre à jour, Word ne demande rien)',
    async (h) => {
      const parts = await h.exportDocxParts('<div class="toc-marker"></div><p>juste du texte</p>');
      const textes = meaningful(h.docxParagraphs(parts.doc)).map(p => p.text);
      const toc = tocOf(parts);
      const bad = [];
      if (!(textes[0] === 'Sommaire' && textes.length >= 2)) bad.push('textes ' + JSON.stringify(textes));
      if (!toc) bad.push('aucun champ');
      else {
        if (toc.fieldChars.join() !== 'begin,separate,end') bad.push('champ ' + toc.fieldChars.join());
        if (toc.dirty === 'true') bad.push('w:dirty=true sans titre');
        if (toc.entries.length) bad.push('des entrées sans titre');
        if (!toc.sdt.textContent.includes('aucun titre')) bad.push('la phrase « aucun titre » n\'est pas dans le champ');
      }
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : JSON.stringify(textes) };
    });

  // Le titre suit la langue de l'interface (mêmes clés que le PDF et le mode Lecture), jamais « Sommaire » écrit en dur (carte d'Antoine du 29/09, « Oui, les deux »).
  ['fr', 'en'].forEach(lang => add('docx_toc_title_follows_interface_language_' + lang,
    'Le titre du sommaire de l\'export DOCX est écrit dans la langue de l\'interface (' + lang + ') : « Sommaire » en français, « Table of Contents » en anglais',
    async (h) => {
      const previousLang = I18n.getLang();
      try {
        I18n.setLang(lang);
        const parts = await h.exportDocxParts('<div class="toc-marker"></div><h1>Alpha</h1><h2>Beta</h2>');
        const textes = meaningful(h.docxParagraphs(parts.doc)).map(p => p.text);
        const wanted = lang === 'en' ? 'Table of Contents' : 'Sommaire';
        // Le contrôle de contenu du champ porte le même titre : c'est le nom que Word montre quand on le sélectionne.
        const alias = tocOf(parts) && tocOf(parts).alias;
        return { pass: textes[0] === wanted && textes.includes('Alpha') && textes.includes('Beta') && !textes.includes(lang === 'en' ? 'Sommaire' : 'Table of Contents') && alias === wanted, notes: JSON.stringify({ textes, alias }) };
      } finally { I18n.setLang(previousLang); }
    }));

  // Sans aucun titre, le sommaire dit « (aucun titre dans ce document) » sous son titre : sa phrase suit aussi la langue de l'interface (carte d'Antoine du 30/09,
  // « Traduire »). Le français ne change pas.
  ['fr', 'en'].forEach(lang => add('docx_toc_empty_follows_interface_language_' + lang,
    'Le sommaire DOCX d\'un document sans titre dit sa phrase « aucun titre » dans la langue de l\'interface (' + lang + ') : « (aucun titre dans ce document) » en français, « (no heading in this document) » en anglais',
    async (h) => {
      const previousLang = I18n.getLang();
      try {
        I18n.setLang(lang);
        const parts = await h.exportDocxParts('<div class="toc-marker"></div><p>juste du texte</p>');
        const textes = meaningful(h.docxParagraphs(parts.doc)).map(p => p.text);
        const wantedTitle = lang === 'en' ? 'Table of Contents' : 'Sommaire';
        const wantedEmpty = lang === 'en' ? '(no heading in this document)' : '(aucun titre dans ce document)';
        const otherEmpty = lang === 'en' ? '(aucun titre dans ce document)' : '(no heading in this document)';
        return { pass: textes[0] === wantedTitle && textes[1] === wantedEmpty && !textes.includes(otherEmpty) && textes.includes('juste du texte'), notes: JSON.stringify(textes) };
      } finally { I18n.setLang(previousLang); }
    }));

  add('docx_toc_ignored_inside_table',
    'Un sommaire égaré dans une cellule est ignoré silencieusement plutôt que de faire planter la sérialisation',
    async (h) => {
      const parts = await h.exportDocxParts('<h1>Titre</h1><table><tbody><tr><td><div class="toc-marker"></div><p>cellule</p></td><td><p>x</p></td></tr></tbody></table>');
      const textes = meaningful(h.docxParagraphs(parts.doc)).map(p => p.text);
      return { pass: !textes.includes('Sommaire') && textes.includes('cellule'), notes: JSON.stringify(textes) };
    });

  // --- Variables / chips ---
  add('docx_resolved_variables_are_plain_text',
    'Une #Variable déjà résolue par le mode Lecture ressort en texte simple, sans reliquat de balise',
    async (h) => {
      const parts = await h.exportDocxParts('<p>Bonjour <span class="resolved-var">Dupont</span>, bienvenue</p>');
      const p = meaningful(h.docxParagraphs(parts.doc))[0];
      return { pass: p.text === 'Bonjour Dupont, bienvenue', notes: JSON.stringify(p.text) };
    });

  add('docx_smart_chip_resolved_before_export',
    'Un smart chip (date du jour) est résolu en texte AVANT l\'export - jamais exporté comme un jeton brut',
    async (h) => {
      const parts = await h.exportDocxParts('<p>Le <span class="smart-chip" data-chip-kind="date">@date</span> a Paris</p>');
      const texte = meaningful(h.docxParagraphs(parts.doc))[0].text;
      const d = new Date();
      const attendu = 'Le ' + String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear() + ' a Paris';
      return { pass: texte === attendu, notes: JSON.stringify({ texte, attendu }) };
    });

  // --- Intégrité du paquet ---
  add('docx_package_is_complete_and_wellformed',
    'Le paquet contient les parties obligatoires d\'un .docx et chaque XML est bien formé',
    async (h) => {
      const parts = await h.exportDocxParts('<h1>T</h1><p>a</p><ul><li>b</li></ul><table><tbody><tr><td><p>c</p></td></tr></tbody></table>');
      const requises = ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml', 'word/_rels/document.xml.rels'];
      const manquantes = requises.filter(n => !parts.names.includes(n));
      const malFormees = Object.keys(parts.parts).filter(n => {
        const d = parts.part(n);
        return !d || d.getElementsByTagName('parsererror').length > 0;
      });
      return { pass: !manquantes.length && !malFormees.length, notes: JSON.stringify({ manquantes, malFormees, nbParties: parts.names.length }) };
    });

  add('docx_empty_document_still_valid',
    'Un document vide produit quand même un .docx valide (un <w:p> vide, jamais un corps sans enfant que Word refuserait)',
    async (h) => {
      const parts = await h.exportDocxParts('');
      const body = parts.doc.getElementsByTagName('w:body')[0];
      const ps = parts.doc.getElementsByTagName('w:p');
      return { pass: !!body && ps.length >= 1, notes: 'paragraphes : ' + ps.length };
    });

  add('docx_filename_from_template',
    'Le nom de fichier suit le modèle de nom configuré, comme pour le PDF',
    async (h) => {
      await DocxExport.ensureDocxLibLoaded();
      const { filename } = await DocxExport.getDocxBlobForRecord('<p>a</p>', null, {}, 'contrat-fixe', null, null);
      return { pass: filename === 'contrat-fixe', notes: 'filename=' + JSON.stringify(filename) };
    });

  // --- Un modèle réel d'Antoine, de bout en bout (en dernier : il fixe la ligne courante de la page) ---
  // Fiche mission d'Antoine (2026-10-01), l'« Annexe 7 » collée de Word : tableau à colonne d'étiquettes bleue, textes `color: black` et `color: red`, bulles à chemin de références sur plusieurs
  // niveaux (personne -> service -> établissement) et une date, sur la ligne que grist.onRecord livre. Avant le correctif des couleurs, l'export s'arrêtait net sur « Invalid hex value 'BLACK' ».
  add('docx_fiche_mission_named_colors_and_reference_paths',
    'Un modèle collé de Word (couleurs nommées, fond de cellule) avec des bulles à chemin de références sur trois niveaux et une date s\'exporte en Word, valeurs résolues et fond bleu des étiquettes gardé',
    async (h) => {
      const PAGE = 'FmOrdres';
      const stub = window.__gristStub;
      stub.setVariables('FmEtablissements', { Nom: 'Text' });
      stub.setRows('FmEtablissements', [{ id: 1, Nom: 'Université de Bordeaux' }]);
      stub.setVariables('FmServices', { Nom: 'Text', Etablissement: 'Ref:FmEtablissements', gristHelper_Display: 'Text' }, null, { Etablissement: 'gristHelper_Display' });
      stub.setRows('FmServices', [{ id: 3, Nom: 'Laboratoire X', Etablissement: 1, gristHelper_Display: 'Université de Bordeaux' }]);
      stub.setVariables('FmPersonnes', { Nom: 'Text', Email: 'Text', Naissance: 'Date', Service: 'Ref:FmServices', gristHelper_Display: 'Text' }, null, { Service: 'gristHelper_Display' });
      stub.setRows('FmPersonnes', [{ id: 7, Nom: 'Dupont Jean', Email: 'jean.dupont@ex.fr', Naissance: 631152000, Service: 3, gristHelper_Display: 'Laboratoire X' }]);
      stub.setVariables(PAGE, { Personne: 'Ref:FmPersonnes', Debut: 'Date', gristHelper_Display: 'Text' }, null, { Personne: 'gristHelper_Display' });
      stub.setRows(PAGE, [{ id: 1, Personne: 7, Debut: 1790812800, gristHelper_Display: 'Dupont Jean' }]);
      await GristAPI.refreshSchema();
      const record = { id: 1, Personne: 'Dupont Jean', Debut: 1790812800 };
      stub.fireRecord(Object.assign({}, record), PAGE);
      await h.sleep(30);
      const badge = column => '<span class="var-badge" contenteditable="false" data-table="' + PAGE + '" data-column="' + column + '" data-key="' + PAGE + '.' + column + '">#' + PAGE + '.' + column + '</span>';
      const row = (label, value) => '<tr><td colspan="1" rowspan="1" colwidth="217" style="background-color: rgb(138, 210, 254);"><p style="text-align: center;"><span style="font-size: 12pt; color: black;">' + label
        + '</span></p></td><td colspan="1" rowspan="1" colwidth="500"><p>' + value + '</p></td></tr>';
      const html = '<h1 style="text-align: center;"><span style="font-family: &quot;Arial Black&quot;, sans-serif; font-size: 16pt;"><u>Annexe 7&nbsp;: Fiche mission</u></span></h1>'
        + '<table style="width: 717px;"><colgroup><col style="width: 217px;"><col style="width: 500px;"></colgroup><tbody>'
        + row('Nom et Prénom', badge('Personne')) + row('Adresse mail', badge('Personne.Email')) + row('Date de naissance', badge('Personne.Naissance'))
        + row('Employeur', badge('Personne.Service.Etablissement') + '<br><br>') + row('Dates', 'Début : ' + badge('Debut'))
        + '</tbody></table><p style="text-align: center;"><span style="font-size: 12pt; color: red;"><u>Rappel&nbsp;: </u></span><span style="font-size: 12pt; color: black;">Factures à transmettre.</span></p>';
      await ExportCommon.ensureJsZipLoaded();
      await DocxExport.ensureDocxLibLoaded();
      const noHeaderFooter = { enabled: false, differentFirstPage: false, header: { default: '', first: '' }, footer: { default: '', first: '' } };
      const { blob } = await DocxExport.getDocxBlobForRecord(html, PAGE, record, '', noHeaderFooter, null);
      const zip = await JSZip.loadAsync(await blob.arrayBuffer());
      const doc = new DOMParser().parseFromString(await zip.file('word/document.xml').async('string'), 'application/xml');
      const rows = Array.from(doc.getElementsByTagName('w:tr')).map(tr => Array.from(tr.getElementsByTagName('w:tc')).map(tc => tc.textContent));
      const colors = h.docxParagraphs(doc).flatMap(p => p.runs.map(r => r.color));
      const expected = [['Nom et Prénom', 'Dupont Jean'], ['Adresse mail', 'jean.dupont@ex.fr'], ['Date de naissance', '01/01/1990'], ['Employeur', 'Université de Bordeaux'], ['Dates', 'Début : 01/10/2026']];
      // Le bleu des étiquettes (colonne de gauche) sort aussi : un fond par ligne sur la cellule de gauche, aucun sur celle de droite.
      const fills = tableCellFills(doc).map(f => f.fill);
      const expectedFills = [].concat(...expected.map(() => ['8AD2FE', null]));
      const pass = JSON.stringify(rows) === JSON.stringify(expected) && colors.includes('000000') && colors.includes('FF0000') && JSON.stringify(fills) === JSON.stringify(expectedFills);
      return { pass, notes: JSON.stringify({ rows, couleurs: Array.from(new Set(colors)), fonds: fills }) };
    });

  add('docx_text_without_a_chosen_font_gets_the_editor_font_in_the_document_defaults',
    'Le Word déclare la police de l\'éditeur (Roboto) dans les valeurs par défaut du document, pour le texte qui n\'en a pas choisi ; une police choisie (Georgia) et le bloc de code (Courier New) gardent la leur, avec ou sans sommaire',
    async (h) => {
      const fontsOf = (parts) => {
        const defaults = parts.part('word/styles.xml').getElementsByTagName('w:rPrDefault')[0];
        const fonts = defaults ? defaults.getElementsByTagName('w:rFonts')[0] : null;
        return fonts ? ['w:ascii', 'w:hAnsi', 'w:cs', 'w:eastAsia'].map(a => fonts.getAttribute(a)) : null;
      };
      const html = '<h1>Titre</h1><p>Sans police choisie</p><p><span style="font-family: Georgia, serif">Avec Georgia</span></p><pre>code</pre>';
      const plain = await h.exportDocxParts(html);
      const runFonts = Array.from(plain.doc.getElementsByTagName('w:r')).map(r => {
        const f = r.getElementsByTagName('w:rFonts')[0];
        return (r.textContent || '').trim() + '=' + (f ? f.getAttribute('w:ascii') : '-');
      });
      const withToc = await h.exportDocxParts('<div class="toc-marker"></div><h1>Titre</h1><p>Texte</p>');
      const got = { plain: fontsOf(plain), toc: fontsOf(withToc), tocStyle: withToc.part('word/styles.xml').getElementsByTagName('w:style').length > 0 && !!tocOf(withToc), runFonts };
      const ROBOTO = ['Roboto', 'Roboto', 'Roboto', 'Roboto'];
      const pass = JSON.stringify(got.plain) === JSON.stringify(ROBOTO) && JSON.stringify(got.toc) === JSON.stringify(ROBOTO)
        && got.tocStyle && runFonts.includes('Titre=-') && runFonts.includes('Sans police choisie=-') && runFonts.includes('Avec Georgia=Georgia') && runFonts.some(r => /^code=Courier New/.test(r));
      return { pass, notes: JSON.stringify(got) };
    });

  // Sans taille par défaut, Word compte 10 pt pour la marque d'un paragraphe (la hauteur d'une ligne vide, le texte d'un style sans taille) et la réimportation d'un document de l'éditeur écrivait 10 pt sur CHAQUE paragraphe
  // (la matrice d'aller-retour : 31 cases changées). Le texte de l'éditeur fait 10,5 pt : c'est la taille des valeurs par défaut.
  add('docx_the_editor_text_size_is_the_document_default_size_and_a_round_trip_keeps_it',
    'le Word déclare la taille du texte de l\'éditeur (10,5 pt) dans les valeurs par défaut du document ; réimporté, un paragraphe ordinaire ne porte plus de taille de 10 pt ni de série de caractères en plus',
    async (h) => {
      const parts = await h.exportDocxParts('<p>Bonjour tout le monde</p><p></p>');
      const defaults = parts.part('word/styles.xml').getElementsByTagName('w:rPrDefault')[0];
      const size = defaults ? defaults.getElementsByTagName('w:sz')[0] : null;
      await ExportEngines.ensure(['docx', 'docxImport']);
      await ExportCommon.ensureJsZipLoaded();
      await DocxExport.ensureDocxLibLoaded();
      const { blob } = await DocxExport.getDocxBlobForRecord('<p>Bonjour tout le monde</p>', null, {}, '', null, null);
      const back = (await DocxImport.fromBuffer(await blob.arrayBuffer())).html;
      const got = { defaultSize: size ? size.getAttribute('w:val') : null, back };
      const pass = got.defaultSize === '21' && !/font-size: 10pt/.test(back) && !/<span/.test(back);
      return { pass, notes: JSON.stringify(got) };
    });

  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.docx = cases;
})();
