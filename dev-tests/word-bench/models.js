// Le BANC de fidélité de l'import Word (dev-tests/word-bench/run-bench.mjs) : les modèles .docx, ÉCRITS ici avec les briques de dev-tests/scenarios-docx-import.js (window.DocxFixtures : un paquet OPC fait avec JSZip,
// du XML comme Word l'écrit) ; aucun fichier binaire dans le dépôt. Chaque modèle isole un trait de mise en page (police, interligne, marges, retraits, listes, tableaux, en-têtes et pieds, tabulations, cadres,
// images, colonnes...) ou reprend un document de bureau réel (lettre, convention, note de cadrage, compte rendu, facture...), sur une à quatre pages, avec un texte français fabriqué sans hasard (le même à chaque passe).
// Un modèle : { id, family, title, build(F) } ; `build` rend les options de F.docx(...). `window.WordBench.models` les liste, `window.WordBench.write(id)` rend le paquet en base64.
(function () {
  const rngOf = (seed) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const LEX = ('le projet la convention de reversement université bordeaux institut polytechnique fonds amorçage étudiants entrepreneurs jeunes diplômés dispositif comité sélection dossiers ' +
    'dotations non dilutives innovation partenariat recherche direction développement service pôle responsable mission budget financement subvention programme évaluation objectifs actions ' +
    'calendrier réunion décision proposition engagement signature article contrat avenant durée modalités versement montant euros année exercice rapport bilan analyse conclusion ' +
    'perspectives enjeux stratégie gouvernance pilotage indicateurs résultats coût dépenses recettes équipe partenaires établissement formation accompagnement soutien valorisation ' +
    'entreprise création transfert technologie propriété intellectuelle brevet licence incubateur accélérateur territoire régional national européen').split(' ');
  const sentence = (rand, min = 8, max = 20) => {
    const n = min + Math.floor(rand() * (max - min + 1));
    const words = [];
    for (let i = 0; i < n; i++) words.push(LEX[Math.floor(rand() * LEX.length)]);
    const text = words.join(' ');
    return text.charAt(0).toUpperCase() + text.slice(1) + '.';
  };
  const paragraphText = (rand, sentences) => Array.from({ length: sentences }, () => sentence(rand)).join(' ');

  const SECT = ({ w = 11906, h = 16838, top = 1417, right = 1417, bottom = 1417, left = 1417, header = 708, footer = 708, landscape = false, refs = '', cols = '', extra = '' } = {}) =>
    `<w:sectPr>${refs}<w:pgSz w:w="${landscape ? h : w}" w:h="${landscape ? w : h}"${landscape ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${top}" w:right="${right}" w:bottom="${bottom}" w:left="${left}" w:header="${header}" w:footer="${footer}" w:gutter="0"/>${cols}${extra}</w:sectPr>`;

  // Les styles d'un document : police, corps (demi-points), interligne et espaces (valeurs de w:spacing), plus les styles courants.
  const styles = ({ font = 'Arial', size = 22, after = 0, before = 0, line = 240, rule = 'auto', jc = '', widow = true, extra = '' } = {}) => {
    const F = window.DocxFixtures;
    const rf = `<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:eastAsia="${font}" w:cs="${font}"/>`;
    return `${F.HEAD}<w:styles ${F.NS}><w:docDefaults><w:rPrDefault><w:rPr>${rf}<w:sz w:val="${size}"/><w:szCs w:val="${size}"/><w:lang w:val="fr-FR"/></w:rPr></w:rPrDefault>`
      + `<w:pPrDefault><w:pPr>${widow ? '' : '<w:widowControl w:val="0"/>'}<w:spacing w:before="${before}" w:after="${after}" w:line="${line}" w:lineRule="${rule}"/>${jc ? `<w:jc w:val="${jc}"/>` : ''}</w:pPr></w:pPrDefault></w:docDefaults>`
      + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>'
      + '<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/></w:style>'
      + '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>'
      + `<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="360" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="${size + 10}"/></w:rPr></w:style>`
      + `<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="${size + 4}"/></w:rPr></w:style>`
      + `<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="60"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:i/><w:sz w:val="${size + 2}"/></w:rPr></w:style>`
      + '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="240"/><w:jc w:val="center"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style>'
      + '<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="720"/></w:pPr></w:style>'
      + '<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:tblPr><w:tblBorders>'
      + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`).join('') + `</w:tblBorders></w:tblPr></w:style>${extra}</w:styles>`;
  };

  // Les briques du corps, au-dessus de celles de DocxFixtures.
  const brick = () => {
    const F = window.DocxFixtures;
    const { p, r, tbl, tr, tc, esc, emu } = F;
    const para = (text, pPr = '', rPr = '') => p(r(text, rPr), pPr);
    const fld = (instr, shown, rPr = '') => `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:fldChar w:fldCharType="begin"/></w:r><w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:instrText xml:space="preserve"> ${instr} </w:instrText></w:r><w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:fldChar w:fldCharType="separate"/></w:r>${r(shown, rPr)}<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:fldChar w:fldCharType="end"/></w:r>`;
    const tab = '<w:r><w:tab/></w:r>';
    const pageBreak = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
    // Une image flottante sans habillage (comme un logo d'en-tête de lettre) ; `from` / `x` et `fromV` / `y` en points.
    const loose = ({ rid = 'rIdImg1', w = 100, h = 50, from = 'column', x = 0, fromV = 'paragraph', y = 0, wrap = '<wp:wrapNone/>', behind = false } = {}) => F.drawing({ rid, w, h, anchor: true })
      .replace('behindDoc="0"', `behindDoc="${behind ? 1 : 0}"`)
      .replace('<wp:simplePos x="0" y="0"/>', `<wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="${from}"><wp:posOffset>${emu(x)}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="${fromV}"><wp:posOffset>${emu(y)}</wp:posOffset></wp:positionV>`)
      .replace('<wp:docPr', `${wrap}<wp:docPr`);
    const logo = (label, w, h, color) => F.png(w, h, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = color; g.fillRect(4, 4, h - 8, h - 8); g.fillStyle = '#222'; g.font = `bold ${Math.round(h / 3)}px sans-serif`; g.fillText(label, h, h * 0.62); });
    const frame = (color = 'auto', sz = 4, space = 4) => `<w:pBdr>${['top', 'left', 'bottom', 'right'].map(s => `<w:${s} w:val="single" w:sz="${sz}" w:space="${s === 'top' || s === 'bottom' ? 1 : space}" w:color="${color}"/>`).join('')}</w:pBdr>`;
    const cellBorders = (sides = ['top', 'left', 'bottom', 'right'], sz = 4, color = 'auto') => `<w:tcBorders>${sides.map(s => `<w:${s} w:val="single" w:sz="${sz}" w:space="0" w:color="${color}"/>`).join('')}</w:tcBorders>`;
    const noBorders = '<w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders>';
    return { F, p, r, tbl, tr, tc, esc, emu, para, fld, tab, pageBreak, loose, logo, frame, cellBorders, noBorders };
  };

  const models = [];
  const add = (id, family, title, build) => models.push({ id, family, title, build });
  // Un corps de `n` paragraphes de texte courant (le même pour une même graine).
  const flow = (B, seed, n, sentences = [2, 5], pPr = '', rPr = '') => {
    const rand = rngOf(seed);
    let out = '';
    for (let i = 0; i < n; i++) out += B.para(paragraphText(rand, sentences[0] + Math.floor(rand() * (sentences[1] - sentences[0] + 1))), pPr, rPr);
    return out;
  };
  const doc = (opts) => Object.assign({}, opts);

  // ============================================================================================================================================================================================
  // A. Typographie et mise en page : un trait à la fois, sur du texte courant (3 pages environ)
  // ============================================================================================================================================================================================
  const TEXT_PAGES = 14;
  add('a01-arial11-gauche', 'texte', 'Arial 11, aligné à gauche, interligne simple, A4 25 mm', () => { const B = brick(); return { body: flow(B, 1, TEXT_PAGES), styles: styles(), sect: SECT() }; });
  add('a02-times12-justifie', 'texte', 'Times New Roman 12, justifié', () => { const B = brick(); return { body: flow(B, 2, TEXT_PAGES, [2, 5], '<w:jc w:val="both"/>'), styles: styles({ font: 'Times New Roman', size: 24 }), sect: SECT() }; });
  add('a03-calibri11-word-moderne', 'texte', 'Calibri 11, interligne 1,08, 8 pt après (défaut Word récent)', () => { const B = brick(); return { body: flow(B, 3, TEXT_PAGES), styles: styles({ font: 'Calibri', size: 22, after: 160, line: 259 }), sect: SECT() }; });
  add('a04-courier10', 'texte', 'Courier New 10', () => { const B = brick(); return { body: flow(B, 4, 10), styles: styles({ font: 'Courier New', size: 20 }), sect: SECT() }; });
  add('a05-arial10-interligne-1-5', 'texte', 'Arial 10, interligne 1,5', () => { const B = brick(); return { body: flow(B, 5, TEXT_PAGES), styles: styles({ size: 20, line: 360 }), sect: SECT() }; });
  add('a06-times11-double', 'texte', 'Times 11, interligne double, justifié', () => { const B = brick(); return { body: flow(B, 6, 8, [2, 4], '<w:jc w:val="both"/>'), styles: styles({ font: 'Times New Roman', size: 22, line: 480 }), sect: SECT() }; });
  add('a07-arial11-exact-14pt', 'texte', 'Arial 11, interligne exact 14 pt', () => { const B = brick(); return { body: flow(B, 7, TEXT_PAGES), styles: styles({ line: 280, rule: 'exact' }), sect: SECT() }; });
  add('a08-arial11-au-moins-18pt', 'texte', 'Arial 11, interligne « au moins » 18 pt', () => { const B = brick(); return { body: flow(B, 8, TEXT_PAGES), styles: styles({ line: 360, rule: 'atLeast' }), sect: SECT() }; });
  add('a09-calibri12-avant-apres', 'texte', 'Calibri 12, 6 pt avant et 6 pt après, justifié', () => { const B = brick(); return { body: flow(B, 9, TEXT_PAGES, [2, 4], '<w:jc w:val="both"/>'), styles: styles({ font: 'Calibri', size: 24, before: 120, after: 120 }), sect: SECT() }; });
  add('a10-lettre-us', 'page', 'Page Lettre US, marges 1 pouce', () => { const B = brick(); return { body: flow(B, 10, TEXT_PAGES), styles: styles({ font: 'Times New Roman', size: 24 }), sect: SECT({ w: 12240, h: 15840, top: 1440, right: 1440, bottom: 1440, left: 1440 }) }; });
  add('a11-marges-etroites', 'page', 'Marges étroites (1,27 cm)', () => { const B = brick(); return { body: flow(B, 11, TEXT_PAGES), styles: styles({ size: 20 }), sect: SECT({ top: 720, right: 720, bottom: 720, left: 720 }) }; });
  add('a12-marges-asymetriques', 'page', 'Marges asymétriques (gauche 3 cm, droite 2 cm, haut 2,5, bas 3)', () => { const B = brick(); return { body: flow(B, 12, TEXT_PAGES, [2, 5], '<w:jc w:val="both"/>'), styles: styles(), sect: SECT({ top: 1417, right: 1134, bottom: 1701, left: 1701 }) }; });
  add('a13-paysage', 'page', 'A4 paysage', () => { const B = brick(); return { body: flow(B, 13, 10), styles: styles(), sect: SECT({ landscape: true }) }; });
  add('a14-retrait-premiere-ligne', 'texte', 'Retrait de première ligne 1,25 cm, justifié', () => { const B = brick(); return { body: flow(B, 14, TEXT_PAGES, [2, 5], '<w:ind w:firstLine="709"/><w:jc w:val="both"/>'), styles: styles({ font: 'Times New Roman', size: 24 }), sect: SECT() }; });
  add('a15-retrait-suspendu', 'texte', 'Retrait suspendu (gauche 2 cm, suspendu 1 cm)', () => { const B = brick(); return { body: flow(B, 15, 10, [2, 4], '<w:ind w:left="1134" w:hanging="567"/>'), styles: styles(), sect: SECT() }; });
  add('a16-retraits-citation', 'texte', 'Retraits gauche 2 cm et droite 2 cm', () => { const B = brick(); return { body: flow(B, 16, 10, [2, 4], '<w:ind w:left="1134" w:right="1134"/><w:jc w:val="both"/>'), styles: styles(), sect: SECT() }; });
  add('a17-alignements-mixtes', 'texte', 'Paragraphes centrés, à droite, justifiés, à gauche en alternance', () => {
    const B = brick(); const rand = rngOf(17); const jcs = ['left', 'center', 'right', 'both'];
    let body = '';
    for (let i = 0; i < 16; i++) body += B.para(paragraphText(rand, 2 + (i % 3)), `<w:jc w:val="${jcs[i % 4]}"/><w:spacing w:after="120"/>`);
    return { body, styles: styles({ font: 'Calibri' }), sect: SECT() };
  });
  add('a18-mises-en-forme-en-ligne', 'texte', 'Gras, italique, souligné, exposant, indice, tailles et couleurs dans le fil du texte', () => {
    const B = brick(); const rand = rngOf(18); let body = '';
    for (let i = 0; i < 14; i++) {
      const parts = [B.r(sentence(rand, 4, 8) + ' '), B.r(sentence(rand, 2, 5).replace('.', '') + ' ', '<w:b/>'), B.r(sentence(rand, 2, 5).replace('.', '') + ' ', '<w:i/>'), B.r('souligné ', '<w:u w:val="single"/>'), B.r('2', '<w:vertAlign w:val="superscript"/>'), B.r(' H'), B.r('2', '<w:vertAlign w:val="subscript"/>'), B.r('O '), B.r('grand ', '<w:sz w:val="32"/>'), B.r('rouge ', '<w:color w:val="C00000"/>'), B.r(sentence(rand, 6, 14))];
      body += B.p(parts.join(''), '<w:spacing w:after="100"/>');
    }
    return { body, styles: styles({ font: 'Calibri' }), sect: SECT() };
  });
  add('a19-titres-et-corps', 'texte', 'Titres 1 à 3 (gardés avec le suivant) et corps de texte', () => {
    const B = brick(); const rand = rngOf(19); let body = B.para('Rapport d’activité', '<w:pStyle w:val="Title"/>');
    for (let i = 0; i < 6; i++) { body += B.para(`${i + 1}. ${sentence(rand, 3, 6).replace('.', '')}`, '<w:pStyle w:val="Heading1"/>'); body += B.para(paragraphText(rand, 4), '<w:spacing w:after="120"/>'); body += B.para(sentence(rand, 3, 5).replace('.', ''), '<w:pStyle w:val="Heading2"/>'); body += B.para(paragraphText(rand, 3), '<w:spacing w:after="120"/>'); }
    return { body, styles: styles({ font: 'Calibri' }), sect: SECT() };
  });
  add('a20-sauts-et-gardes', 'texte', 'Saut de page forcé, « saut avant », lignes gardées ensemble', () => {
    const B = brick(); const rand = rngOf(20);
    let body = flow(B, 201, 4) + B.pageBreak + flow(B, 202, 3);
    body += B.para(sentence(rand, 3, 5).replace('.', ''), '<w:pageBreakBefore/><w:pStyle w:val="Heading1"/>') + flow(B, 203, 4);
    body += B.para(paragraphText(rand, 7), '<w:keepLines/>') + flow(B, 204, 6) + B.para(paragraphText(rand, 8), '<w:keepLines/><w:keepNext/>') + flow(B, 205, 3);
    return { body, styles: styles(), sect: SECT() };
  });
  add('a21-veuves-et-orphelines', 'texte', 'Contrôle des veuves et orphelines coupé puis actif (même texte)', () => {
    const B = brick();
    return { body: flow(B, 21, TEXT_PAGES, [3, 6]), styles: styles({ after: 120, widow: false }), sect: SECT() };
  });
  add('a22-veuves-actives', 'texte', 'Veuves et orphelines actives, paragraphes de 3 à 6 phrases', () => { const B = brick(); return { body: flow(B, 21, TEXT_PAGES, [3, 6]), styles: styles({ after: 120 }), sect: SECT() }; });

  // ============================================================================================================================================================================================
  // B. Listes
  // ============================================================================================================================================================================================
  const lvl = (level, fmt, text, left, hanging, extra = '') => `<w:lvl w:ilvl="${level}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${left}" w:hanging="${hanging}"/></w:pPr>${extra}</w:lvl>`;
  const LISTS = '<w:abstractNum w:abstractNumId="0">' + [lvl(0, 'bullet', '•', 720, 360, '<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/></w:rPr>'), lvl(1, 'bullet', '-', 1440, 360), lvl(2, 'bullet', '▪', 2160, 360)].join('') + '</w:abstractNum>'
    + '<w:abstractNum w:abstractNumId="1">' + [lvl(0, 'decimal', '%1.', 720, 360), lvl(1, 'lowerLetter', '%2)', 1440, 360), lvl(2, 'lowerRoman', '%3.', 2160, 360)].join('') + '</w:abstractNum>'
    + '<w:abstractNum w:abstractNumId="2">' + [lvl(0, 'decimal', 'Article %1', 0, 0, ''), lvl(1, 'decimal', '%1.%2', 567, 567)].join('') + '</w:abstractNum>'
    + '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num><w:num w:numId="3"><w:abstractNumId w:val="2"/></w:num>';
  const item = (B, text, id, level = 0, pPr = '') => B.para(text, `<w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${id}"/></w:numPr>${pPr}`);
  add('b01-puces', 'liste', 'Liste à puces sur trois niveaux', () => {
    const B = brick(); const rand = rngOf(31); let body = B.para('Les points clés', '<w:pStyle w:val="Heading1"/>');
    for (let i = 0; i < 22; i++) body += item(B, sentence(rand, 6, 16), 1, i % 5 === 2 ? 1 : i % 7 === 5 ? 2 : 0, '<w:spacing w:after="60"/>');
    return { body, styles: styles({ font: 'Calibri' }), numbering: LISTS, sect: SECT() };
  });
  add('b02-numerotee-imbriquee', 'liste', 'Liste numérotée 1. a) i. imbriquée', () => {
    const B = brick(); const rand = rngOf(32); let body = '';
    for (let i = 0; i < 24; i++) body += item(B, sentence(rand, 6, 18), 2, i % 4 === 1 ? 1 : i % 6 === 4 ? 2 : 0, '<w:spacing w:after="80"/>');
    return { body, styles: styles(), numbering: LISTS, sect: SECT() };
  });
  add('b03-articles-numerotes', 'liste', 'Articles numérotés « Article 1 » avec sous-points 1.1 (contrat)', () => {
    const B = brick(); const rand = rngOf(33); let body = B.para('CONVENTION', '<w:pStyle w:val="Title"/>');
    for (let a = 0; a < 6; a++) { body += B.para(sentence(rand, 2, 4).replace('.', ''), '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="3"/></w:numPr><w:keepNext/><w:spacing w:before="240" w:after="80"/>', '<w:b/>'); for (let k = 0; k < 3; k++) body += B.para(paragraphText(rand, 2), '<w:numPr><w:ilvl w:val="1"/><w:numId w:val="3"/></w:numPr><w:spacing w:after="80"/><w:jc w:val="both"/>'); }
    return { body, styles: styles({ font: 'Times New Roman', size: 22 }), numbering: LISTS, sect: SECT() };
  });

  // ============================================================================================================================================================================================
  // C. Tableaux
  // ============================================================================================================================================================================================
  const grid = (B, rows, cols, rand, { widths, style = 'TableGrid', header = false, shade = '', words = [2, 6], pad = '' } = {}) => {
    const total = 9072; const w = widths || Array.from({ length: cols }, () => Math.floor(total / cols));
    const trs = [];
    for (let i = 0; i < rows; i++) trs.push(B.tr(Array.from({ length: cols }, (_, j) => B.tc(B.para(i === 0 && header ? `Colonne ${j + 1}` : sentence(rand, words[0], words[1]), '', i === 0 && header ? '<w:b/>' : ''), `<w:tcW w:w="${w[j]}" w:type="dxa"/>${i === 0 && header && shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${shade}"/>` : ''}`)), i === 0 && header ? '<w:tblHeader/>' : '<w:cantSplit/>'));
    return B.tbl(trs, { grid: w, style, tblPr: `<w:tblW w:w="${w.reduce((a, b) => a + b, 0)}" w:type="dxa"/>${pad}` });
  };
  add('c01-tableau-simple', 'tableau', 'Tableau quadrillé 3 colonnes entre deux paragraphes', () => { const B = brick(); const rand = rngOf(41); return { body: flow(B, 411, 3) + grid(B, 8, 3, rand) + flow(B, 412, 3), styles: styles({ after: 120 }), sect: SECT() }; });
  add('c02-tableau-entete-fond', 'tableau', 'Tableau avec ligne d’en-tête grisée et colonnes inégales', () => { const B = brick(); const rand = rngOf(42); return { body: flow(B, 421, 2) + grid(B, 12, 4, rand, { widths: [1800, 3200, 2400, 1672], header: true, shade: 'D9E2F3' }) + flow(B, 422, 2), styles: styles({ font: 'Calibri', after: 120 }), sect: SECT() }; });
  add('c03-tableau-long', 'tableau', 'Tableau de 40 lignes qui traverse plusieurs pages (ligne d’en-tête répétée)', () => { const B = brick(); const rand = rngOf(43); return { body: B.para('Annexe financière', '<w:pStyle w:val="Heading1"/>') + grid(B, 40, 3, rand, { header: true, shade: 'EDEDED', words: [3, 9] }), styles: styles({ font: 'Calibri', after: 0 }), sect: SECT() }; });
  add('c04-tableau-sans-bordure', 'tableau', 'Tableau de mise en page sans bordure (deux colonnes de texte)', () => {
    const B = brick(); const rand = rngOf(44); const w = [4536, 4536];
    const row = () => B.tr([B.tc(B.para(paragraphText(rand, 3)) + B.para(sentence(rand, 4, 8)), `<w:tcW w:w="4536" w:type="dxa"/>`), B.tc(B.para(paragraphText(rand, 4)), `<w:tcW w:w="4536" w:type="dxa"/>`)]);
    return { body: B.tbl([row(), row(), row(), row()], { grid: w, tblPr: `<w:tblW w:w="9072" w:type="dxa"/>${B.noBorders}` }) + flow(B, 441, 6), styles: styles({ after: 120 }), sect: SECT() };
  });
  add('c05-tableau-fusions', 'tableau', 'Cellules fusionnées horizontalement et verticalement, fonds', () => {
    const B = brick(); const rand = rngOf(45); const w = [2268, 2268, 2268, 2268];
    const rows = [
      B.tr([B.tc(B.para('Titre fusionné sur quatre colonnes', '<w:jc w:val="center"/>', '<w:b/>'), '<w:tcW w:w="9072" w:type="dxa"/><w:gridSpan w:val="4"/><w:shd w:val="clear" w:color="auto" w:fill="BDD7EE"/>')]),
      B.tr([B.tc(B.para('Fusion verticale'), '<w:tcW w:w="2268" w:type="dxa"/><w:vMerge w:val="restart"/>'), B.tc(B.para(sentence(rand, 3, 6)), '<w:tcW w:w="2268" w:type="dxa"/>'), B.tc(B.para(sentence(rand, 3, 6)), '<w:tcW w:w="2268" w:type="dxa"/>'), B.tc(B.para(sentence(rand, 3, 6)), '<w:tcW w:w="2268" w:type="dxa"/>')]),
      B.tr([B.tc(B.para(''), '<w:tcW w:w="2268" w:type="dxa"/><w:vMerge/>'), B.tc(B.para(sentence(rand, 3, 6)), '<w:tcW w:w="4536" w:type="dxa"/><w:gridSpan w:val="2"/><w:shd w:val="clear" w:color="auto" w:fill="FFF2CC"/>'), B.tc(B.para(sentence(rand, 3, 6)), '<w:tcW w:w="2268" w:type="dxa"/>')]),
      B.tr([B.tc(B.para(sentence(rand, 3, 6)), '<w:tcW w:w="2268" w:type="dxa"/>'), B.tc(B.para(sentence(rand, 3, 6)), '<w:tcW w:w="2268" w:type="dxa"/>'), B.tc(B.para(sentence(rand, 3, 6)), '<w:tcW w:w="2268" w:type="dxa"/>'), B.tc(B.para(sentence(rand, 3, 6)), '<w:tcW w:w="2268" w:type="dxa"/>')]),
    ];
    return { body: flow(B, 451, 2) + B.tbl(rows, { grid: w, style: 'TableGrid', tblPr: '<w:tblW w:w="9072" w:type="dxa"/>' }) + flow(B, 452, 2), styles: styles({ font: 'Calibri', after: 120 }), sect: SECT() };
  });
  add('c06-tableau-marges-cellules', 'tableau', 'Marges de cellule larges (0,3 cm) et alignements verticaux', () => {
    const B = brick(); const rand = rngOf(46);
    const pad = '<w:tblCellMar><w:top w:w="170" w:type="dxa"/><w:left w:w="170" w:type="dxa"/><w:bottom w:w="170" w:type="dxa"/><w:right w:w="170" w:type="dxa"/></w:tblCellMar>';
    const w = [3024, 3024, 3024];
    const row = (v) => B.tr(w.map((x, j) => B.tc(B.para(j === 0 ? sentence(rand, 12, 22) : sentence(rand, 2, 4)), `<w:tcW w:w="${x}" w:type="dxa"/><w:vAlign w:val="${j === 1 ? 'center' : j === 2 ? 'bottom' : 'top'}"/>`)));
    return { body: flow(B, 461, 2) + B.tbl([row(), row(), row(), row()], { grid: w, style: 'TableGrid', tblPr: `<w:tblW w:w="9072" w:type="dxa"/>${pad}` }) + flow(B, 462, 3), styles: styles({ after: 100 }), sect: SECT() };
  });
  // Lignes de tableau COUPÉES ENTRE DEUX LIGNES DE TEXTE (Word : « Autoriser la ligne à se couper sur deux pages », réglage de départ) : une page par position de coupure (le texte qui précède le tableau
  // grandit d'un paragraphe à chaque page, un saut de page avant chaque série), comme le compte rendu d'Antoine dont les lignes hautes passent d'une page à l'autre.
  const splitSweep = (B, seed, fillers, table) => fillers.map((n, i) => {
    const rand = rngOf(seed + i);
    const lead = B.para(sentence(rand, 8, 20), i > 0 ? '<w:pageBreakBefore/>' : '') + flow(B, seed + 100 + i, n - 1, [1, 1]);
    return lead + table(rngOf(seed + 200 + i), i) + B.para(sentence(rand, 6, 12));
  }).join('');
  const tallCells = (B, rand, w, shades = ['', '', ''], paras = [[2, 2, 2], [6], [2, 1]]) => w.map((x, j) => B.tc(paras[j].map(n => B.para(paragraphText(rand, n))).join(''), `<w:tcW w:w="${x}" w:type="dxa"/>${shades[j] ? `<w:shd w:val="clear" w:color="auto" w:fill="${shades[j]}"/>` : ''}`));
  add('c07-ligne-haute-coupee', 'tableau', 'Ligne de tableau quadrillé plus haute que la place restante : coupée entre deux lignes de texte, titre repris, une page par position', () => {
    const B = brick(); const w = [3024, 3024, 3024];
    const head = B.tr(w.map((x, j) => B.tc(B.para(`Colonne ${j + 1}`, '', '<w:b/>'), `<w:tcW w:w="${x}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="D9E2F3"/>`)), '<w:tblHeader/>');
    const table = (rand) => B.tbl([head, B.tr(tallCells(B, rand, w, ['', '', 'FFF2CC'])), B.tr(w.map(x => B.tc(B.para('Fin de ligne'), `<w:tcW w:w="${x}" w:type="dxa"/>`)))], { grid: w, style: 'TableGrid', tblPr: '<w:tblW w:w="9072" w:type="dxa"/>' });
    return { body: splitSweep(B, 471, [14, 16, 18, 20, 22, 24, 26], table), styles: styles({ font: 'Calibri', after: 120, widow: false }), sect: SECT() };
  });
  add('c08-ligne-de-deux-pages', 'tableau', 'Une seule ligne de tableau sans bordure haute de plus d’une page : coupée en deux fois, de page en page', () => {
    const B = brick(); const w = [4536, 4536];
    const table = (rand) => B.tbl([B.tr([B.tc(Array.from({ length: 12 }, () => B.para(paragraphText(rand, 3))).join(''), `<w:tcW w:w="4536" w:type="dxa"/>`), B.tc(Array.from({ length: 5 }, () => B.para(paragraphText(rand, 4))).join(''), `<w:tcW w:w="4536" w:type="dxa"/>`)])], { grid: w, tblPr: `<w:tblW w:w="9072" w:type="dxa"/>${B.noBorders}` });
    return { body: splitSweep(B, 481, [3, 9, 15], table), styles: styles({ after: 120, widow: false }), sect: SECT() };
  });
  add('c09-ligne-ne-pas-couper', 'tableau', 'Ligne de tableau « ne pas couper » (cantSplit) : elle passe entière à la page suivante, ses voisines se coupent', () => {
    const B = brick(); const w = [3024, 3024, 3024];
    const table = (rand, i) => B.tbl([B.tr(tallCells(B, rand, w, ['', '', ''], [[2, 2], [3], [1]]), '<w:cantSplit/>'), B.tr(tallCells(B, rand, w, ['', '', ''], [[2, 2], [3], [1]]), i % 2 ? '<w:cantSplit/>' : ''), B.tr(tallCells(B, rand, w, ['', '', ''], [[2], [2], [2]]))], { grid: w, style: 'TableGrid', tblPr: '<w:tblW w:w="9072" w:type="dxa"/>' });
    return { body: splitSweep(B, 491, [14, 17, 20, 23, 26, 29], table), styles: styles({ font: 'Calibri', after: 120, widow: false }), sect: SECT() };
  });
  add('c10-ligne-veuves-et-orphelines', 'tableau', 'Cellules de courts paragraphes (2 à 4 lignes) coupées entre deux pages : veuves et orphelines contrôlées dans la cellule (ARTEFACT LibreOffice : il ne les contrôle pas dans une cellule, sa référence est celle de c11 ; Word, lui, les contrôle : règle « w:widowControl » de la norme sans exception de tableau)', () => {
    const B = brick(); const w = [3024, 3024, 3024];
    const table = (rand) => B.tbl([B.tr(w.map((x, j) => B.tc(Array.from({ length: 7 - j * 2 }, () => B.para(sentence(rand, 8 + j * 4, 14 + j * 6))).join(''), `<w:tcW w:w="${x}" w:type="dxa"/>`)))], { grid: w, style: 'TableGrid', tblPr: '<w:tblW w:w="9072" w:type="dxa"/>' });
    return { body: splitSweep(B, 501, [20, 21, 22, 23, 24, 25, 26, 27], table), styles: styles({ font: 'Calibri', after: 80 }), sect: SECT() };
  });
  add('c11-ligne-sans-controle-des-veuves', 'tableau', 'Le même tableau, contrôle des veuves et orphelines coupé dans les styles : la coupure tombe à la dernière ligne qui tient', () => {
    const B = brick(); const w = [3024, 3024, 3024];
    const table = (rand) => B.tbl([B.tr(w.map((x, j) => B.tc(Array.from({ length: 7 - j * 2 }, () => B.para(sentence(rand, 8 + j * 4, 14 + j * 6))).join(''), `<w:tcW w:w="${x}" w:type="dxa"/>`)))], { grid: w, style: 'TableGrid', tblPr: '<w:tblW w:w="9072" w:type="dxa"/>' });
    return { body: splitSweep(B, 501, [20, 21, 22, 23, 24, 25, 26, 27], table), styles: styles({ font: 'Calibri', after: 80, widow: false }), sect: SECT() };
  });
  add('c12-ligne-coupee-marges-larges', 'tableau', 'Ligne coupée d’un tableau aux marges de cellule larges (0,3 cm), fonds et trait épais : le haut et le bas de chaque morceau', () => {
    const B = brick(); const w = [3024, 3024, 3024];
    const pad = '<w:tblCellMar><w:top w:w="170" w:type="dxa"/><w:left w:w="170" w:type="dxa"/><w:bottom w:w="170" w:type="dxa"/><w:right w:w="170" w:type="dxa"/></w:tblCellMar>';
    const table = (rand) => B.tbl([B.tr(tallCells(B, rand, w, ['DEEAF6', '', 'E2EFD9'], [[2, 2], [4], [1, 2]])), B.tr(tallCells(B, rand, w, ['', '', ''], [[1], [1], [1]]))], { grid: w, style: 'TableGrid', tblPr: `<w:tblW w:w="9072" w:type="dxa"/>${pad}` });
    return { body: splitSweep(B, 511, [16, 19, 22, 25], table), styles: styles({ after: 100, widow: false }), sect: SECT() };
  });

  // ============================================================================================================================================================================================
  // D. En-têtes et pieds de page
  // ============================================================================================================================================================================================
  const refs = (h, f, first = false) => `${h ? '<w:headerReference w:type="default" r:id="rIdH1"/>' : ''}${f ? '<w:footerReference w:type="default" r:id="rIdF1"/>' : ''}${first ? '<w:headerReference w:type="first" r:id="rIdH2"/><w:footerReference w:type="first" r:id="rIdF2"/>' : ''}${first ? '<w:titlePg/>' : ''}`;
  add('d01-pied-numero-centre', 'entete-pied', 'Pied de page : numéro de page centré', () => { const B = brick(); return { body: flow(B, 51, TEXT_PAGES), styles: styles(), footers: { 1: B.para('', '<w:jc w:val="center"/>').replace('<w:r><w:t xml:space="preserve"></w:t></w:r>', B.fld('PAGE', '1')) }, sect: SECT({ refs: refs(false, true) }) }; });
  add('d02-pied-texte-et-page-droite', 'entete-pied', 'Pied : texte à gauche et « Page n / total » à droite par tabulation', () => {
    const B = brick(); const tabs = '<w:tabs><w:tab w:val="clear" w:pos="4513"/><w:tab w:val="clear" w:pos="9026"/><w:tab w:val="right" w:pos="9072"/></w:tabs>';
    return { body: flow(B, 52, TEXT_PAGES), styles: styles(), footers: { 1: B.p(B.r('Convention de reversement - version finale') + B.tab + B.r('Page ') + B.fld('PAGE', '1') + B.r(' / ') + B.fld('NUMPAGES', '3'), `${tabs}`) }, sect: SECT({ refs: refs(false, true) }) };
  });
  add('d03-entete-texte-et-ligne', 'entete-pied', 'En-tête : titre à droite avec filet dessous', () => {
    const B = brick();
    return { body: flow(B, 53, TEXT_PAGES), styles: styles(), headers: { 1: B.p(B.r('Note fonds d’amorçage UB', '<w:i/><w:color w:val="595959"/><w:sz w:val="18"/>'), '<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="1" w:color="A6A6A6"/></w:pBdr><w:jc w:val="right"/>') }, sect: SECT({ refs: refs(true, false) }) };
  });
  add('d04-entete-pied-complets', 'entete-pied', 'En-tête et pied sur chaque page (texte, numéro, filets)', () => {
    const B = brick();
    return { body: flow(B, 54, TEXT_PAGES, [2, 5], '<w:jc w:val="both"/>'), styles: styles({ font: 'Calibri', after: 120 }),
      headers: { 1: B.p(B.r('Université de Bordeaux', '<w:color w:val="E36C0A"/><w:sz w:val="18"/>') + B.tab + B.r('DiPSI - Direction de la planification', '<w:color w:val="E36C0A"/><w:sz w:val="18"/>'), '<w:pBdr><w:bottom w:val="dotted" w:sz="4" w:space="4" w:color="A6A6A6"/></w:pBdr>') },
      footers: { 1: B.p(B.r('Note fonds d’amorçage UB', '<w:i/><w:color w:val="A6A6A6"/><w:sz w:val="18"/>') + B.tab + B.tab + B.fld('PAGE', '1', '<w:sz w:val="18"/>'), '<w:pBdr><w:top w:val="single" w:sz="4" w:space="4" w:color="A6A6A6"/></w:pBdr><w:tabs><w:tab w:val="clear" w:pos="4513"/><w:tab w:val="clear" w:pos="9026"/><w:tab w:val="right" w:pos="9072"/></w:tabs>') },
      sect: SECT({ refs: refs(true, true), header: 567, footer: 567 }) };
  });
  add('d05-premiere-page-differente', 'entete-pied', 'Première page différente (en-tête de couverture, pied seulement ensuite)', () => {
    const B = brick();
    return { body: B.para('Titre du document', '<w:pStyle w:val="Title"/>') + flow(B, 55, TEXT_PAGES), styles: styles(), headers: { 1: B.para('En-tête courant', '<w:jc w:val="right"/>'), 2: B.para('En-tête de première page', '<w:jc w:val="center"/>', '<w:b/>') }, footers: { 1: B.para('', '<w:jc w:val="center"/>').replace('<w:r><w:t xml:space="preserve"></w:t></w:r>', B.fld('PAGE', '1')), 2: B.para('') }, sect: SECT({ refs: refs(true, true, true) }) };
  });
  add('d06-pied-haut-3-lignes', 'entete-pied', 'Pied de page de trois lignes (plus haut que la marge)', () => {
    const B = brick();
    return { body: flow(B, 56, TEXT_PAGES), styles: styles(), footers: { 1: B.para('Université de Bordeaux - Direction du développement', '<w:jc w:val="center"/>', '<w:sz w:val="16"/>') + B.para('351 cours de la libération 33405 Talence Cedex', '<w:jc w:val="center"/>', '<w:sz w:val="16"/>') + B.para('SIRET 130 018 351 00010 - APE 8542 Z', '<w:jc w:val="center"/>', '<w:sz w:val="16"/>') }, sect: SECT({ bottom: 1134, footer: 454, refs: refs(false, true) }) };
  });
  add('d07-entete-logo-image', 'entete-pied', 'En-tête avec un logo en image (en ligne) et un titre à droite', () => {
    const B = brick();
    return { body: flow(B, 57, TEXT_PAGES), styles: styles(), media: { 'logo.png': B.logo('UNIV', 220, 60, '#0b9ad6') }, docRels: [], headers: { 1: B.p(B.F.drawing({ rid: 'rIdLogo', w: 110, h: 30 }) + B.tab + B.tab + B.r('Direction')) }, parts: {}, sect: SECT({ refs: refs(true, false) }), headerRels: [{ id: 'rIdLogo', type: 'image', target: 'media/logo.png' }] };
  });

  // ============================================================================================================================================================================================
  // E. Tabulations
  // ============================================================================================================================================================================================
  add('e01-tabulations-gauche', 'tabulation', 'Taquets à gauche (4 cm, 8 cm) : colonnes de texte par tabulation', () => {
    const B = brick(); const rand = rngOf(61); let body = B.para('Équipe projet', '<w:pStyle w:val="Heading1"/>');
    for (let i = 0; i < 14; i++) body += B.p(B.r(`Personne ${i + 1}`) + B.tab + B.r(LEX[(i * 7) % LEX.length]) + B.tab + B.r(sentence(rand, 2, 4)), '<w:tabs><w:tab w:val="left" w:pos="2268"/><w:tab w:val="left" w:pos="4536"/></w:tabs><w:spacing w:after="60"/>');
    return { body, styles: styles(), sect: SECT() };
  });
  add('e02-tabulation-droite-points', 'tabulation', 'Sommaire : taquet à droite avec points de conduite', () => {
    const B = brick(); const rand = rngOf(62); let body = B.para('Sommaire', '<w:pStyle w:val="Title"/>');
    for (let i = 0; i < 20; i++) body += B.p(B.r(`${i + 1}. ${sentence(rand, 2, 5).replace('.', '')}`) + B.tab + B.r(String(3 + i * 2)), '<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9072"/></w:tabs><w:spacing w:after="80"/>');
    return { body, styles: styles({ font: 'Times New Roman', size: 24 }), sect: SECT() };
  });
  add('e03-tabulation-centre-droite', 'tabulation', 'Taquets centré et à droite sur une même ligne (en-tête de lettre, signatures)', () => {
    const B = brick(); const rand = rngOf(63); let body = flow(B, 631, 3);
    body += B.p(B.r('Fait à Talence') + B.tab + B.r('Le directeur') + B.tab + B.r('Le président'), '<w:tabs><w:tab w:val="center" w:pos="4536"/><w:tab w:val="right" w:pos="9072"/></w:tabs><w:spacing w:before="480"/>');
    body += B.p(B.r('Dean LEWIS') + B.tab + B.r('Guillaume FERRÉ') + B.tab + B.r('Alexandre SAVIN'), '<w:tabs><w:tab w:val="center" w:pos="4536"/><w:tab w:val="right" w:pos="9072"/></w:tabs>');
    return { body, styles: styles(), sect: SECT() };
  });
  add('e04-tabulations-par-defaut', 'tabulation', 'Tabulations de largeur par défaut (1,25 cm) dans le texte', () => {
    const B = brick(); const rand = rngOf(64); let body = '';
    for (let i = 0; i < 16; i++) body += B.p(B.r(`Poste ${i + 1}`) + B.tab + B.tab + B.r(sentence(rand, 3, 7)) + B.tab + B.r('montant'), '<w:spacing w:after="80"/>');
    return { body, styles: styles(), sect: SECT() };
  });

  // ============================================================================================================================================================================================
  // F. Cadres, filets et fonds de paragraphe
  // ============================================================================================================================================================================================
  add('f01-cadre-titre', 'cadre', 'Titre dans un cadre (quatre traits, centré, gras)', () => { const B = brick(); return { body: B.para('NOTE DE CADRAGE', `${B.frame()}<w:jc w:val="center"/><w:spacing w:before="240" w:after="240"/>`, '<w:b/><w:sz w:val="32"/>') + flow(B, 71, 8), styles: styles({ after: 120 }), sect: SECT() }; });
  add('f02-filet-sous-titre', 'cadre', 'Titres avec un filet dessous', () => { const B = brick(); const rand = rngOf(72); let body = ''; for (let i = 0; i < 5; i++) body += B.para(sentence(rand, 3, 6).replace('.', ''), '<w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="8" w:space="2" w:color="1F4E79"/></w:pBdr><w:spacing w:before="240" w:after="120"/>', '<w:b/><w:color w:val="1F4E79"/><w:sz w:val="28"/>') + flow(B, 720 + i, 3); return { body, styles: styles(), sect: SECT() }; });
  add('f03-paragraphe-ombre', 'cadre', 'Paragraphes sur fond grisé et barre à gauche', () => { const B = brick(); const rand = rngOf(73); let body = ''; for (let i = 0; i < 8; i++) body += B.para(paragraphText(rand, 3), i % 2 ? '<w:shd w:val="clear" w:color="auto" w:fill="E7E6E6"/><w:spacing w:after="120"/>' : '<w:pBdr><w:left w:val="single" w:sz="24" w:space="8" w:color="2E74B5"/></w:pBdr><w:ind w:left="284"/><w:spacing w:after="120"/>'); return { body, styles: styles(), sect: SECT() }; });
  add('f04-cadre-multi-paragraphes', 'cadre', 'Plusieurs paragraphes dans le même cadre', () => { const B = brick(); const rand = rngOf(74); const fr = B.frame(); return { body: flow(B, 741, 2) + B.para('Encadré', `${fr}<w:jc w:val="center"/>`, '<w:b/>') + B.para(paragraphText(rand, 4), `${fr}<w:jc w:val="both"/>`) + B.para(paragraphText(rand, 3), `${fr}<w:jc w:val="both"/>`) + flow(B, 742, 4), styles: styles({ after: 120 }), sect: SECT() }; });

  // ============================================================================================================================================================================================
  // G. Images
  // ============================================================================================================================================================================================
  add('g01-image-en-ligne', 'image', 'Image en ligne (240 × 100 pt) entre des paragraphes', () => {
    const B = brick();
    return { body: flow(B, 81, 3) + B.p(B.F.drawing({ rid: 'rIdImg1', w: 240, h: 100, descr: 'Schéma' }), '<w:jc w:val="center"/><w:spacing w:before="120" w:after="120"/>') + flow(B, 82, 4), styles: styles(), media: { 'image1.png': B.logo('SCHEMA', 480, 200, '#70AD47') }, docRels: [B.F.IMAGE_REL('rIdImg1', 'image1.png')], sect: SECT() };
  });
  add('g02-logos-en-tete-de-lettre', 'image', 'Deux logos en tête de lettre (un flottant sans habillage, un en ligne), titre encadré', () => {
    const B = brick(); const tabs = '<w:tabs><w:tab w:val="clear" w:pos="520"/></w:tabs>';
    return { body: B.p(B.loose({ x: 18, y: -2, w: 200, h: 80 }) + B.tab + B.tab + B.tab + B.tab + B.tab + B.F.drawing({ rid: 'rIdImg2', w: 118, h: 70 }), `${tabs}<w:ind w:firstLine="708"/>`)
      + B.para('') + B.para('Avenant n° 1', `${B.frame()}<w:jc w:val="center"/>`, '<w:b/><w:sz w:val="28"/>') + B.para('à la convention de reversement du 3/10/2024', `${B.frame()}<w:jc w:val="center"/>`, '<w:b/><w:sz w:val="28"/>') + B.para('', `${B.frame()}<w:jc w:val="center"/>`) + B.para('') + flow(B, 91, 7, [2, 4], '<w:jc w:val="both"/>'),
    styles: styles(), media: { 'image1.png': B.logo('UNIV', 400, 160, '#0b9ad6'), 'image2.png': B.logo('INP', 236, 140, '#1f2a4a') }, docRels: [B.F.IMAGE_REL('rIdImg1', 'image1.png'), B.F.IMAGE_REL('rIdImg2', 'image2.png')], sect: SECT() };
  });
  add('g03-image-derriere-le-texte', 'image', 'Image derrière le texte (filigrane de page)', () => {
    const B = brick();
    return { body: B.p(B.loose({ from: 'page', x: 150, fromV: 'page', y: 250, w: 300, h: 300, behind: true })) + flow(B, 92, 10), styles: styles(), media: { 'image1.png': B.logo('COPIE', 300, 300, '#d9d9d9') }, docRels: [B.F.IMAGE_REL('rIdImg1', 'image1.png')], sect: SECT() };
  });
  add('g04-image-habillage-carre', 'image', 'Image avec habillage carré (texte autour) à droite', () => {
    const B = brick(); const sq = '<wp:wrapSquare wrapText="bothSides"/>';
    return { body: B.p(B.loose({ from: 'margin', x: 0, w: 140, h: 100, wrap: sq }).replace('positionH relativeFrom="margin"><wp:posOffset>0</wp:posOffset>', 'positionH relativeFrom="margin"><wp:align>right</wp:align>') + B.r(paragraphText(rngOf(93), 4)), '<w:jc w:val="both"/>') + flow(B, 94, 8, [2, 4], '<w:jc w:val="both"/>'), styles: styles(), media: { 'image1.png': B.logo('PHOTO', 280, 200, '#c55a11') }, docRels: [B.F.IMAGE_REL('rIdImg1', 'image1.png')], sect: SECT() };
  });

  // ============================================================================================================================================================================================
  // H. Documents de bureau réels
  // ============================================================================================================================================================================================
  add('h01-lettre-administrative', 'document', 'Lettre : expéditeur à gauche, destinataire à droite (tableau), objet, corps, signature', () => {
    const B = brick(); const rand = rngOf(101); const w = [4536, 4536];
    const head = B.tbl([B.tr([B.tc(B.para('Université de Bordeaux', '', '<w:b/>') + B.para('Direction du développement') + B.para('351 cours de la Libération') + B.para('33405 Talence Cedex'), '<w:tcW w:w="4536" w:type="dxa"/>'), B.tc(B.para('Monsieur Guillaume FERRÉ') + B.para('Directeur général') + B.para('Bordeaux INP') + B.para('1 avenue du Docteur Albert Schweitzer'), '<w:tcW w:w="4536" w:type="dxa"/>')])], { grid: w, tblPr: `<w:tblW w:w="9072" w:type="dxa"/>${B.noBorders}` });
    return { body: head + B.para('', '') + B.para('Talence, le 10 novembre 2026', '<w:jc w:val="right"/><w:spacing w:before="240" w:after="240"/>') + B.para('Objet : proposition de fonds d’amorçage', '<w:spacing w:after="240"/>', '<w:b/>') + B.para('Monsieur le Directeur,', '<w:spacing w:after="160"/>') + flow(B, 1011, 6, [3, 5], '<w:jc w:val="both"/><w:spacing w:after="160"/>') + B.para('Je vous prie d’agréer, Monsieur le Directeur, l’expression de mes salutations distinguées.', '<w:spacing w:before="240"/>') + B.para('Le président', '<w:ind w:left="5670"/><w:spacing w:before="480"/>') + B.para('Dean LEWIS', '<w:ind w:left="5670"/>'), styles: styles({ font: 'Arial', size: 22 }), sect: SECT() };
  });
  add('h02-convention-avenant', 'document', 'Convention : parties, articles numérotés, signatures', () => {
    const B = brick(); const rand = rngOf(102); let body = B.para('Avenant n° 1', `${B.frame()}<w:jc w:val="center"/>`, '<w:b/><w:sz w:val="28"/>') + B.para('à la convention de reversement', `${B.frame()}<w:jc w:val="center"/>`, '<w:b/><w:sz w:val="28"/>') + B.para('');
    body += B.para('Entre', '') + B.para('') + B.para('L’UNIVERSITE DE BORDEAUX,', '', '<w:b/>') + B.para(paragraphText(rand, 2), '<w:jc w:val="both"/>') + B.para('') + B.para('D’une part,') + B.para('') + B.para('Et') + B.para('') + B.para('L’INSTITUT POLYTECHNIQUE DE BORDEAUX,', '', '<w:b/>') + B.para(paragraphText(rand, 2), '<w:jc w:val="both"/>') + B.para('') + B.para('D’autre part,') + B.para('');
    body += B.para('PREAMBULE', '', '<w:b/><w:u w:val="single"/>') + B.para('');
    for (let a = 1; a <= 4; a++) { body += B.para(`ARTICLE ${a} - ${sentence(rand, 2, 4).replace('.', '').toUpperCase()}`, '<w:keepNext/><w:spacing w:before="240" w:after="120"/>', '<w:b/>') + B.para(paragraphText(rand, 4), '<w:jc w:val="both"/><w:spacing w:after="120"/>') + B.para(paragraphText(rand, 3), '<w:jc w:val="both"/><w:spacing w:after="120"/>'); }
    body += B.p(B.r('Fait à Talence, le 10/11/2026'), '<w:spacing w:before="360"/>') + B.p(B.r('Pour l’Université') + B.tab + B.r('Pour Bordeaux INP'), '<w:tabs><w:tab w:val="left" w:pos="5103"/></w:tabs><w:spacing w:before="240"/>') + B.p(B.r('Dean LEWIS') + B.tab + B.r('Guillaume FERRÉ'), '<w:tabs><w:tab w:val="left" w:pos="5103"/></w:tabs><w:spacing w:before="720"/>');
    return { body, styles: styles(), footers: { 1: B.p(B.r('Avenant 1 à la convention de reversement', '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="20"/>') + B.tab + B.tab + B.fld('PAGE', '1', '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/>') + B.r(' / ', '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/>') + B.fld('NUMPAGES', '3', '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/>'), '<w:tabs><w:tab w:val="clear" w:pos="4513"/><w:tab w:val="clear" w:pos="9026"/><w:tab w:val="center" w:pos="4536"/><w:tab w:val="right" w:pos="9072"/></w:tabs>') }, sect: SECT({ refs: refs(false, true), top: 1134, bottom: 1134, left: 1134, right: 1134, w: 12240, h: 15840 }) };
  });
  add('h03-note-de-cadrage', 'document', 'Note de cadrage : en-tête à deux colonnes (tableau), titre encadré, intitulés numérotés', () => {
    const B = brick(); const rand = rngOf(103); const w = [4536, 4536];
    const brown = '<w:color w:val="3F2E26"/>';
    const head = B.tbl([B.tr([B.tc(B.para('Pôle / Direction / Service :', '', `<w:b/>${brown}<w:sz w:val="16"/>`) + B.para('Pôle Recherche, International, Partenariats et Innovation (RIPI)', '', `${brown}<w:sz w:val="16"/>`) + B.para('Direction du Développement par l’Innovation, l’Entrepreneuriat et le lien avec les acteurs Socio-Economiques (DIESE)', '', `${brown}<w:sz w:val="16"/>`) + B.para('', '', '<w:sz w:val="16"/>') + B.para('Nom du responsable du projet : Alexandre Savin', '', `${brown}<w:sz w:val="16"/>`), '<w:tcW w:w="4536" w:type="dxa"/>'), B.tc(B.para('Service Dev Entrepreneuriat', '', `${brown}<w:sz w:val="16"/>`), '<w:tcW w:w="4536" w:type="dxa"/>')])], { grid: w, tblPr: `<w:tblW w:w="9072" w:type="dxa"/>${B.noBorders}` });
    let body = B.p(B.F.drawing({ rid: 'rIdImg1', w: 160, h: 60 }) + B.tab + B.tab + B.r('note de cadrage', '<w:sz w:val="44"/><w:color w:val="999999"/>'), '<w:tabs><w:tab w:val="left" w:pos="3402"/><w:tab w:val="left" w:pos="5103"/></w:tabs><w:spacing w:after="240"/>') + head + B.para('') + B.para('Note de cadrage pour la création d’un fonds d’amorçage pour étudiants entrepreneurs et jeunes alumni', `${B.frame()}<w:jc w:val="center"/><w:spacing w:before="240" w:after="240"/>`, '<w:sz w:val="28"/>') + B.para('');
    for (let a = 1; a <= 4; a++) { body += B.para(`${a}  ${sentence(rand, 2, 4).replace('.', '').toUpperCase()}`, '<w:pStyle w:val="Heading1"/><w:pBdr><w:top w:val="single" w:sz="4" w:space="6" w:color="A6A6A6"/></w:pBdr>', `${brown}`) + B.para(paragraphText(rand, 4), '<w:ind w:left="709"/><w:jc w:val="both"/><w:spacing w:after="120"/>') + B.para(paragraphText(rand, 3), '<w:ind w:left="709"/><w:jc w:val="both"/><w:spacing w:after="120"/>'); }
    return { body, styles: styles({ font: 'Calibri', size: 22 }), media: { 'image1.png': B.logo('UNIV BDX', 320, 120, '#0b9ad6') }, docRels: [B.F.IMAGE_REL('rIdImg1', 'image1.png')], footers: { 1: B.p(B.r('Note fonds d’amorçage UB', '<w:i/><w:color w:val="A6A6A6"/><w:sz w:val="16"/>'), '<w:pBdr><w:top w:val="single" w:sz="4" w:space="4" w:color="A6A6A6"/></w:pBdr>') }, sect: SECT({ refs: refs(false, true) }) };
  });
  add('h04-compte-rendu', 'document', 'Compte rendu : titres, ordre du jour en puces, décisions en tableau', () => {
    const B = brick(); const rand = rngOf(104); let body = B.para('Compte rendu de réunion', '<w:pStyle w:val="Title"/>') + B.para('Date : 12 novembre 2026 - Lieu : Talence', '<w:jc w:val="center"/><w:spacing w:after="240"/>', '<w:i/>');
    body += B.para('Ordre du jour', '<w:pStyle w:val="Heading1"/>'); for (let i = 0; i < 5; i++) body += item(B, sentence(rand, 4, 9), 1, 0, '<w:spacing w:after="60"/>');
    body += B.para('Discussion', '<w:pStyle w:val="Heading1"/>') + flow(B, 1041, 4, [3, 5], '<w:jc w:val="both"/><w:spacing w:after="120"/>');
    body += B.para('Décisions', '<w:pStyle w:val="Heading1"/>') + grid(B, 6, 3, rand, { widths: [4000, 2536, 2536], header: true, shade: 'D9E2F3' });
    body += B.para('Actions', '<w:pStyle w:val="Heading1"/>'); for (let i = 0; i < 6; i++) body += item(B, sentence(rand, 5, 12), 2, 0, '<w:spacing w:after="60"/>');
    return { body, styles: styles({ font: 'Calibri', after: 80 }), numbering: LISTS, sect: SECT() };
  });
  add('h05-facture', 'document', 'Facture : coordonnées, tableau des lignes, totaux à droite', () => {
    const B = brick(); const rand = rngOf(105); const w = [4200, 1200, 1700, 1972];
    const rows = [B.tr(['Désignation', 'Quantité', 'Prix unitaire', 'Total HT'].map((t, j) => B.tc(B.para(t, '<w:jc w:val="' + (j ? 'right' : 'left') + '"/>', '<w:b/>'), `<w:tcW w:w="${w[j]}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="D9D9D9"/>`)))];
    for (let i = 0; i < 12; i++) rows.push(B.tr([B.tc(B.para(sentence(rand, 3, 7)), `<w:tcW w:w="${w[0]}" w:type="dxa"/>`), B.tc(B.para(String(1 + (i % 4)), '<w:jc w:val="right"/>'), `<w:tcW w:w="${w[1]}" w:type="dxa"/>`), B.tc(B.para(`${(50 + i * 13).toFixed(2).replace('.', ',')} €`, '<w:jc w:val="right"/>'), `<w:tcW w:w="${w[2]}" w:type="dxa"/>`), B.tc(B.para(`${((1 + (i % 4)) * (50 + i * 13)).toFixed(2).replace('.', ',')} €`, '<w:jc w:val="right"/>'), `<w:tcW w:w="${w[3]}" w:type="dxa"/>`)]));
    return { body: B.para('FACTURE n° 2026-0412', '', '<w:b/><w:sz w:val="32"/>') + B.para('Université de Bordeaux - SIRET 130 018 351 00010', '<w:spacing w:after="240"/>') + B.tbl(rows, { grid: w, style: 'TableGrid', tblPr: '<w:tblW w:w="9072" w:type="dxa"/>' }) + B.para('Total HT : 1 842,00 €', '<w:jc w:val="right"/><w:spacing w:before="240"/>', '<w:b/>') + B.para('TVA 20 % : 368,40 €', '<w:jc w:val="right"/>') + B.para('Total TTC : 2 210,40 €', '<w:jc w:val="right"/>', '<w:b/>'), styles: styles({ font: 'Calibri', after: 60 }), sect: SECT() };
  });
  add('h06-rapport-sommaire-chapitres', 'document', 'Rapport : sommaire à points de conduite, chapitres sur des pages séparées', () => {
    const B = brick(); const rand = rngOf(106); let body = B.para('RAPPORT D’ACTIVITÉ 2026', '<w:pStyle w:val="Title"/><w:spacing w:before="1800" w:after="600"/>') + B.pageBreak + B.para('Sommaire', '<w:pStyle w:val="Heading1"/>');
    for (let i = 1; i <= 5; i++) body += B.p(B.r(`${i}. ${sentence(rand, 2, 4).replace('.', '')}`) + B.tab + B.r(String(i + 2)), '<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9072"/></w:tabs><w:spacing w:after="100"/>');
    for (let i = 1; i <= 5; i++) body += B.para(`${i}. ${sentence(rand, 2, 4).replace('.', '')}`, `<w:pStyle w:val="Heading1"/>${i === 1 ? '<w:pageBreakBefore/>' : ''}`) + flow(B, 1060 + i, 3, [3, 5], '<w:jc w:val="both"/><w:spacing w:after="120"/>');
    return { body, styles: styles({ font: 'Times New Roman', size: 24 }), footers: { 1: B.para('', '<w:jc w:val="center"/>').replace('<w:r><w:t xml:space="preserve"></w:t></w:r>', B.fld('PAGE', '1')) }, sect: SECT({ refs: refs(false, true) }) };
  });
  add('h07-cv-deux-colonnes', 'document', 'CV : colonne étroite grisée et colonne large (tableau sans bordure)', () => {
    const B = brick(); const rand = rngOf(107); const w = [2835, 6237];
    const left = B.para('Léa MARTIN', '', '<w:b/><w:sz w:val="28"/>') + B.para('Chargée de projets') + B.para('lea.martin@exemple.fr') + B.para('06 12 34 56 78') + B.para('Compétences', '<w:spacing w:before="240"/>', '<w:b/>') + B.para('Gestion de projet') + B.para('Montage de budgets') + B.para('Animation de réseaux');
    let right = B.para('Expérience', '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="808080"/></w:pBdr><w:spacing w:after="120"/>', '<w:b/><w:sz w:val="26"/>');
    for (let i = 0; i < 5; i++) right += B.para(`${2026 - i * 2} - ${2024 - i * 2}  ${sentence(rand, 3, 6).replace('.', '')}`, '<w:keepNext/><w:spacing w:before="160"/>', '<w:b/>') + B.para(paragraphText(rand, 2), '<w:jc w:val="both"/>');
    return { body: B.tbl([B.tr([B.tc(left, `<w:tcW w:w="2835" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="EDEDED"/>`), B.tc(right, '<w:tcW w:w="6237" w:type="dxa"/>')])], { grid: w, tblPr: `<w:tblW w:w="9072" w:type="dxa"/>${B.noBorders}` }), styles: styles({ font: 'Calibri' }), sect: SECT() };
  });
  add('h08-ordre-du-jour-formulaire', 'document', 'Formulaire : cases à cocher, champs à points, tableau de saisie', () => {
    const B = brick(); const rand = rngOf(108); const w = [3000, 6072];
    let body = B.para('FORMULAIRE DE DEMANDE', '<w:pStyle w:val="Title"/>');
    const rows = ['Nom', 'Prénom', 'Service', 'Adresse', 'Téléphone', 'Courriel'].map(t => B.tr([B.tc(B.para(t, '', '<w:b/>'), `<w:tcW w:w="3000" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/>`), B.tc(B.para(''), '<w:tcW w:w="6072" w:type="dxa"/>')], '<w:trHeight w:val="454" w:hRule="atLeast"/>'));
    body += B.tbl(rows, { grid: w, style: 'TableGrid', tblPr: '<w:tblW w:w="9072" w:type="dxa"/>' }) + B.para('');
    for (let i = 0; i < 8; i++) body += B.para(`☐ ${sentence(rand, 5, 10)}`, '<w:spacing w:after="80"/>');
    body += B.para('Fait à ........................................ le ........../........../..........', '<w:spacing w:before="360"/>') + B.para('Signature :', '<w:spacing w:before="240"/>');
    return { body, styles: styles({ font: 'Arial', size: 21, after: 60 }), sect: SECT() };
  });

  // ============================================================================================================================================================================================
  // I. Colonnes, notes, champs
  // ============================================================================================================================================================================================
  add('i01-deux-colonnes', 'section', 'Section en deux colonnes (journal)', () => { const B = brick(); const cols = '<w:cols w:num="2" w:space="567"/>'; return { body: B.para('Lettre d’information', '<w:pStyle w:val="Title"/>') + flow(B, 111, 14, [2, 5], '<w:jc w:val="both"/><w:spacing w:after="100"/>'), styles: styles({ font: 'Calibri', size: 21 }), sect: SECT({ cols }) }; });
  add('i02-notes-de-bas-de-page', 'note', 'Notes de bas de page numérotées', () => {
    const B = brick(); const rand = rngOf(112); let body = ''; let notes = '<w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>';
    for (let i = 1; i <= 8; i++) { body += B.p(B.r(paragraphText(rand, 3)) + `<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteReference w:id="${i}"/></w:r>` + B.r(' ' + sentence(rand, 5, 10)), '<w:jc w:val="both"/><w:spacing w:after="120"/>'); notes += `<w:footnote w:id="${i}"><w:p><w:pPr><w:spacing w:after="0"/></w:pPr><w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteRef/></w:r>${B.r(' ' + sentence(rand, 6, 12), '<w:sz w:val="18"/>')}</w:p></w:footnote>`; }
    return { body, styles: styles({ font: 'Times New Roman', size: 22 }), footnotes: notes, sect: SECT() };
  });
  add('i04-notes-sur-plusieurs-pages', 'note', 'Notes de bas de page sur trois pages (une note sur deux paragraphes, certaines longues)', () => {
    const B = brick(); const rand = rngOf(114); let body = ''; let notes = '<w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>'; let id = 0;
    for (let i = 1; i <= 24; i++) {
      let runs = B.r(paragraphText(rand, 4));
      if (i % 2 === 1) { id += 1; runs += `<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteReference w:id="${id}"/></w:r>` + B.r(' ' + sentence(rand, 5, 10)); notes += `<w:footnote w:id="${id}"><w:p><w:pPr><w:spacing w:after="0"/></w:pPr><w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteRef/></w:r>${B.r(' ' + (id % 3 === 0 ? paragraphText(rand, 2) : sentence(rand, 6, 12)), '<w:sz w:val="18"/>')}</w:p></w:footnote>`; }
      body += B.p(runs, '<w:jc w:val="both"/><w:spacing w:after="120"/>');
    }
    return { body, styles: styles({ font: 'Times New Roman', size: 22 }), footnotes: notes, sect: SECT() };
  });
  add('i03-champs-et-liens', 'texte', 'Champs date, liens hypertexte, petites capitales, majuscules, espacement des lettres', () => {
    const B = brick(); const rand = rngOf(113); let body = '';
    for (let i = 0; i < 10; i++) body += B.p(B.r('Le ') + B.fld('DATE \\@ "dd/MM/yyyy"', '10/11/2026') + B.r(' : ') + B.r(sentence(rand, 4, 8) + ' ', '<w:smallCaps/>') + B.r(sentence(rand, 3, 6).replace('.', '') + ' ', '<w:caps/>') + B.r(sentence(rand, 3, 6).replace('.', '') + ' ', '<w:spacing w:val="40"/>') + B.r(sentence(rand, 6, 12)), '<w:spacing w:after="100"/><w:jc w:val="both"/>');
    return { body, styles: styles({ font: 'Calibri' }), sect: SECT() };
  });

  // ============================================================================================================================================================================================
  // K. Le compte rendu d'Antoine, reconstitué d'après ses captures (11/12 : son fichier est confidentiel) : en-tête à deux images ancrées (le logo à gauche, « compte-rendu » à droite), titre blanc sur
  // trame bleue, texte justifié en Times, numéro de page à droite du pied, sommaire limité au niveau 1, une page en paysage. Un trait à la fois, puis tout ensemble.
  // ============================================================================================================================================================================================
  // Une image ancrée (wp:anchor) : `fromH` / `fromV` (page, margin, column, paragraph...), `alignH` (left, center, right) à la place du décalage `x`, `wrap` (wrapNone, wrapSquare, wrapTopAndBottom).
  const anchored = (B, { rid, w, h, fromH = 'margin', alignH = '', x = 0, fromV = 'page', y = 0, wrap = 'wrapNone', behind = false, id = 1 }) => {
    const { F, emu } = B;
    const posH = alignH ? `<wp:positionH relativeFrom="${fromH}"><wp:align>${alignH}</wp:align></wp:positionH>` : `<wp:positionH relativeFrom="${fromH}"><wp:posOffset>${emu(x)}</wp:posOffset></wp:positionH>`;
    const posV = `<wp:positionV relativeFrom="${fromV}"><wp:posOffset>${emu(y)}</wp:posOffset></wp:positionV>`;
    const wrapXml = wrap === 'wrapSquare' ? '<wp:wrapSquare wrapText="bothSides"/>' : wrap === 'wrapTopAndBottom' ? '<wp:wrapTopAndBottom/>' : '<wp:wrapNone/>';
    return F.drawing({ rid, w, h, anchor: true })
      .replace('behindDoc="0"', `distT="0" distB="0" distL="114300" distR="114300" simplePos="0" relativeHeight="251658240" behindDoc="${behind ? 1 : 0}" locked="0" layoutInCell="1" allowOverlap="1"`)
      .replace('<wp:simplePos x="0" y="0"/>', `<wp:simplePos x="0" y="0"/>${posH}${posV}`)
      .replace('<wp:docPr id="1"', `<wp:effectExtent l="0" t="0" r="0" b="0"/>${wrapXml}<wp:docPr id="${id}"`)
      .replace('<wp:effectExtent l="0" t="0" r="0" b="0"/>', '<wp:effectExtent l="0" t="0" r="0" b="0"/>');
  };
  const KMEDIA = (B) => ({ 'logo.png': B.logo('UNIVERSITÉ', 380, 116, '#4a4a4a'), 'cr.png': B.logo('compte-rendu', 330, 60, '#9a9a9a') });
  const KRELS = [{ id: 'rIdLogo', type: 'image', target: 'media/logo.png' }, { id: 'rIdCr', type: 'image', target: 'media/cr.png' }];
  const TIMES = (extra = '') => styles({ font: 'Times New Roman', size: 24, after: 120, line: 240, jc: 'both', extra });
  // Le titre de section : gras, blanc, sur une trame bleue (`w:shd`), portée par le style ou écrite sur le paragraphe.
  const SHADE = '<w:shd w:val="clear" w:color="auto" w:fill="00B0F0"/>';
  const TITLE_STYLE = `<w:style w:type="paragraph" w:customStyle="1" w:styleId="TitreBleu"><w:name w:val="Titre bleu"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/>${SHADE}<w:spacing w:before="240" w:after="240"/><w:jc w:val="left"/></w:pPr><w:rPr><w:b/><w:color w:val="FFFFFF"/></w:rPr></w:style>`;
  const names = ['Étienne DUGUET (UB)', 'Hélène SCHWALM (UB)', 'Olivier LAVIALLE (INRAe)', 'Virginia CRUZ (Inria)', 'Nicolas ROUSSEL (Inria)'];
  const speech = (B, rand, n) => { let out = ''; for (let i = 0; i < n; i++) out += B.p(B.r(names[i % names.length] + ' ', '<w:b/>') + B.r(sentence(rand, 12, 40) + ' ' + sentence(rand, 8, 25)), '<w:jc w:val="both"/>'); return out; };

  add('k01-entete-deux-images-ancrees', 'reconstitution', 'En-tête : logo à gauche et « compte-rendu » à droite, deux images ancrées (rien dans le flux), marge haute de 4 cm', () => {
    const B = brick();
    const header = B.p(anchored(B, { rid: 'rIdLogo', w: 150, h: 46, fromH: 'margin', x: 6, fromV: 'page', y: 20, id: 1 }) + anchored(B, { rid: 'rIdCr', w: 130, h: 24, fromH: 'margin', alignH: 'right', fromV: 'page', y: 36, id: 2 }));
    return { body: flow(B, 111, TEXT_PAGES, [2, 5], '<w:jc w:val="both"/>'), styles: TIMES(), media: KMEDIA(B), headers: { 1: header }, headerRels: KRELS, sect: SECT({ top: 2268, refs: refs(true, false) }) };
  });
  add('k02-entete-images-ancrees-habillage-carre', 'reconstitution', 'En-tête : les deux images ancrées avec habillage carré, marge haute de 3 cm', () => {
    const B = brick();
    const header = B.p(anchored(B, { rid: 'rIdLogo', w: 150, h: 46, fromH: 'margin', x: 0, fromV: 'paragraph', y: 0, wrap: 'wrapSquare', id: 1 }) + anchored(B, { rid: 'rIdCr', w: 130, h: 24, fromH: 'margin', alignH: 'right', fromV: 'paragraph', y: 14, wrap: 'wrapSquare', id: 2 }) + B.r(''));
    return { body: flow(B, 112, TEXT_PAGES, [2, 5], '<w:jc w:val="both"/>'), styles: TIMES(), media: KMEDIA(B), headers: { 1: header }, headerRels: KRELS, sect: SECT({ top: 1701, refs: refs(true, false) }) };
  });
  add('k03-entete-images-en-ligne-et-tabulation', 'reconstitution', 'En-tête : logo et « compte-rendu » en ligne, séparés par une tabulation à droite ; l\'en-tête repousse le corps', () => {
    const B = brick();
    const tabs = '<w:tabs><w:tab w:val="clear" w:pos="4513"/><w:tab w:val="clear" w:pos="9026"/><w:tab w:val="right" w:pos="9072"/></w:tabs>';
    const header = B.p(B.F.drawing({ rid: 'rIdLogo', w: 150, h: 46 }) + B.tab + B.F.drawing({ rid: 'rIdCr', w: 130, h: 24 }), tabs);
    return { body: flow(B, 113, TEXT_PAGES, [2, 5], '<w:jc w:val="both"/>'), styles: TIMES(), media: KMEDIA(B), headers: { 1: header }, headerRels: KRELS, sect: SECT({ top: 1134, refs: refs(true, false) }) };
  });
  add('k04-titre-blanc-sur-trame-du-style', 'reconstitution', 'Titre blanc gras sur trame bleue portée par le style, entre des paragraphes justifiés', () => {
    const B = brick(); const rand = rngOf(114);
    let body = ''; for (let i = 0; i < 4; i++) body += B.para(sentence(rand, 6, 14).replace('.', ''), '<w:pStyle w:val="TitreBleu"/>') + speech(B, rand, 3);
    return { body, styles: TIMES(TITLE_STYLE), sect: SECT() };
  });
  add('k05-titre-blanc-sur-trame-du-paragraphe', 'reconstitution', 'Titre blanc gras sur trame bleue écrite sur le paragraphe (pPr/shd) et le texte (rPr/shd), cadre à droite', () => {
    const B = brick(); const rand = rngOf(115);
    let body = '';
    for (let i = 0; i < 4; i++) body += B.para(sentence(rand, 6, 14).replace('.', ''), `${SHADE}<w:spacing w:before="240" w:after="240"/><w:jc w:val="left"/>`, '<w:b/><w:color w:val="FFFFFF"/>') + speech(B, rand, 3);
    body += B.para('Mot surligné ' + sentence(rand, 3, 5), '', '<w:highlight w:val="yellow"/>') + B.para('Texte à fond gris ' + sentence(rand, 3, 5), '<w:shd w:val="clear" w:color="auto" w:fill="D9D9D9"/>', '<w:shd w:val="clear" w:color="auto" w:fill="FFFF00"/>');
    return { body, styles: TIMES(), sect: SECT() };
  });
  add('k06-pied-texte-a-gauche-numero-a-droite-cadre', 'reconstitution', 'Pied : texte à gauche, numéro de page « n/ » dans un cadre aligné à droite (framePr), corps de 8 pt gris', () => {
    const B = brick();
    const small = '<w:color w:val="A6A6A6"/><w:sz w:val="16"/>';
    const footer = B.p(B.r('Comité Innovation #47 – 8.12.2026', small), '<w:jc w:val="left"/>')
      + B.p(B.fld('PAGE', '1', small) + B.r('/', small), '<w:framePr w:wrap="around" w:vAnchor="text" w:hAnchor="margin" w:xAlign="right" w:y="1"/><w:jc w:val="right"/>');
    return { body: flow(B, 116, TEXT_PAGES, [2, 5], '<w:jc w:val="both"/>'), styles: TIMES(), footers: { 1: footer }, sect: SECT({ refs: refs(false, true), footer: 567 }) };
  });
  add('k07-pied-numero-a-droite-tabulation', 'reconstitution', 'Pied : texte à gauche et « n/ » à droite par tabulation à droite, corps de 8 pt gris', () => {
    const B = brick(); const tabs = '<w:tabs><w:tab w:val="clear" w:pos="4513"/><w:tab w:val="clear" w:pos="9026"/><w:tab w:val="right" w:pos="9072"/></w:tabs>';
    const small = '<w:color w:val="A6A6A6"/><w:sz w:val="16"/>';
    return { body: flow(B, 117, TEXT_PAGES, [2, 5], '<w:jc w:val="both"/>'), styles: TIMES(), footers: { 1: B.p(B.r('Comité Innovation #47 – 8.12.2026', small) + B.tab + B.fld('PAGE', '1', small) + B.r('/', small), tabs) }, sect: SECT({ refs: refs(false, true) }) };
  });
  add('k08-section-paysage-au-milieu', 'reconstitution', 'Une page portrait, une section paysage avec un tableau large, puis le portrait', () => {
    const B = brick(); const rand = rngOf(118);
    const portrait = SECT();
    const land = SECT({ landscape: true });
    const rows = Array.from({ length: 6 }, (_, i) => B.tr(['N°', 'Décision', 'Porteur', 'Échéance'].map((h, c) => B.tc(B.para(c === 0 ? String(i + 1) : sentence(rand, 3, 8), '<w:jc w:val="left"/>', i === 0 ? '<w:b/>' : ''), `<w:tcW w:w="${[800, 7000, 3000, 2800][c]}" w:type="dxa"/>`))));
    const table = B.tbl(rows, { grid: [800, 7000, 3000, 2800], tblPr: '<w:tblW w:w="13600" w:type="dxa"/><w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(x => `<w:${x} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`).join('') + '</w:tblBorders>' });
    const body = flow(B, 1181, 3, [2, 4]) + `<w:p><w:pPr>${portrait}</w:pPr></w:p>` + B.para('Relevé des décisions', '<w:pStyle w:val="Heading1"/>') + table + `<w:p><w:pPr>${land}</w:pPr></w:p>` + flow(B, 1182, 4, [2, 4]);
    return { body, styles: styles(), sect: portrait };
  });
  add('k09-sommaire-limite-au-niveau-1', 'reconstitution', 'Sommaire (champ TOC \\o "1-1") avec ses entrées de niveau 1, sous des titres de trois niveaux', () => {
    const B = brick(); const rand = rngOf(119);
    const tocStyle = ['TOC1', 'TOC2', 'TOC3'].map((id, k) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="toc ${k + 1}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9062"/></w:tabs><w:spacing w:after="60"/><w:ind w:left="${k * 240}"/></w:pPr></w:style>`).join('');
    const entries = ['Relevé des décisions', 'Mi-parcours', 'Événement', 'Fonds d’amorçage', 'Point d’information'];
    const toc = entries.map((t, k) => `<w:p><w:pPr><w:pStyle w:val="TOC1"/></w:pPr>${k === 0 ? '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-1" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>' : ''}${B.r(t)}${B.tab}${B.r(String(k + 2))}${k === entries.length - 1 ? '<w:r><w:fldChar w:fldCharType="end"/></w:r>' : ''}</w:p>`).join('');
    let body = B.para('Ordre du jour', '<w:keepNext/><w:spacing w:before="240" w:after="120"/>', '<w:b/>') + toc;
    entries.forEach((t) => { body += B.para(t, '<w:pStyle w:val="Heading1"/>') + flow(B, 1190 + t.length, 1, [2, 3]) + B.para('Sous-point', '<w:pStyle w:val="Heading2"/>') + flow(B, 1290 + t.length, 1, [2, 3]) + B.para('Détail', '<w:pStyle w:val="Heading3"/>') + flow(B, 1390 + t.length, 1, [1, 2]); });
    return { body, styles: styles({ extra: tocStyle }), sect: SECT() };
  });
  add('k10-compte-rendu-reconstitue', 'reconstitution', 'Le compte rendu entier : en-tête à deux images ancrées, présents en deux colonnes, sommaire niveau 1, page paysage, titre sur trame bleue, texte justifié en Times, pied « n/ » à droite', () => {
    const B = brick(); const rand = rngOf(120);
    const portrait = SECT({ top: 2268, refs: refs(true, true), footer: 567 });
    const land = SECT({ top: 2268, landscape: true, refs: refs(true, true), footer: 567 });
    const tocStyle = `<w:style w:type="paragraph" w:styleId="TOC1"><w:name w:val="toc 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9062"/></w:tabs><w:spacing w:after="40"/><w:jc w:val="left"/></w:pPr><w:rPr><w:sz w:val="20"/></w:rPr></w:style>`;
    const header = B.p(anchored(B, { rid: 'rIdLogo', w: 150, h: 46, fromH: 'margin', x: 6, fromV: 'page', y: 20, id: 1 }) + anchored(B, { rid: 'rIdCr', w: 130, h: 24, fromH: 'margin', alignH: 'right', fromV: 'page', y: 36, id: 2 }));
    const small = '<w:color w:val="A6A6A6"/><w:sz w:val="16"/>';
    const footer = B.p(B.r('Comité Innovation #47 – 8.12.2026', small)) + B.p(B.fld('PAGE', '1', small) + B.r('/', small), '<w:framePr w:wrap="around" w:vAnchor="text" w:hAnchor="margin" w:xAlign="right" w:y="1"/><w:jc w:val="right"/>');
    const present = B.tbl([B.tr([['UB : Étienne DUGUET, Mathieu BÉCUE', 'Bordeaux INP : Sylvie RENAUD', 'ESTIA : Jérémy LEGARDEUR'], ['INRAe : Olivier LAVIALLE', 'Inria : Nicolas ROUSSEL', 'IOGS : Audrey DURAND']].map(col => B.tc(col.map(t => B.para(t, '<w:jc w:val="left"/><w:spacing w:after="0"/>', '<w:b/><w:sz w:val="20"/>')).join(''), '<w:tcW w:w="4536" w:type="dxa"/>'))) ], { grid: [4536, 4536], tblPr: B.noBorders + '<w:tblW w:w="9072" w:type="dxa"/>' });
    const toc = ['Relevé des décisions', 'Mi-Parcours InnovationS : validation de la demande de prolongation InnovationS, retours sur le questionnaire', 'Événement LabComs : format et date', 'Projet Espaces Totem Innovation'].map((t, k, all) => `<w:p><w:pPr><w:pStyle w:val="TOC1"/></w:pPr>${k === 0 ? '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-1" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>' : ''}${B.r(t)}${B.tab}${B.r(String(k + 2))}${k === all.length - 1 ? '<w:r><w:fldChar w:fldCharType="end"/></w:r>' : ''}</w:p>`).join('');
    const rows = Array.from({ length: 5 }, (_, i) => B.tr(['Décision', 'Porteur', 'Échéance'].map((h, c) => B.tc(B.para(i === 0 ? h : sentence(rand, 3, 9), '<w:jc w:val="left"/>', i === 0 ? '<w:b/>' : ''), `<w:tcW w:w="${[8000, 3000, 2600][c]}" w:type="dxa"/>`))));
    const wide = B.tbl(rows, { grid: [8000, 3000, 2600], tblPr: '<w:tblW w:w="13600" w:type="dxa"/><w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(x => `<w:${x} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`).join('') + '</w:tblBorders>' });
    const arrow = B.para('Le comité valide la demande de prolongation du programme.', '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr><w:ind w:left="720" w:hanging="360"/><w:jc w:val="left"/>', '<w:b/><w:sz w:val="26"/>');
    let body = B.para('Comité Innovation #47', '<w:pStyle w:val="Title"/><w:spacing w:before="480" w:after="240"/>', '<w:rFonts w:ascii="Arial" w:hAnsi="Arial"/>')
      + B.para('Date : 8 décembre 2026', '<w:jc w:val="left"/><w:spacing w:after="0"/>', '<w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="20"/>') + B.para('Lieu : Salle des conseils C4 – Domaine du Haut Carré', '<w:jc w:val="left"/><w:spacing w:after="240"/>', '<w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="20"/>')
      + present + B.para('Ordre du jour', '<w:jc w:val="left"/><w:spacing w:before="360" w:after="120"/>', '<w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:b/><w:sz w:val="20"/>') + toc
      + `<w:p><w:pPr>${portrait}</w:pPr></w:p>`
      + B.para('Relevé des décisions', '<w:pStyle w:val="TitreBleu"/>') + wide + `<w:p><w:pPr>${land}</w:pPr></w:p>`
      + B.para('Mi-Parcours InnovationS : validation de la demande de prolongation InnovationS, retours sur le questionnaire', '<w:pStyle w:val="TitreBleu"/>') + B.para('Demande de prolongation InnovationS jusqu’au 31/12/2030', '<w:keepNext/><w:jc w:val="both"/><w:spacing w:after="120"/>', '<w:b/><w:u w:val="single"/>')
      + speech(B, rand, 4) + arrow + B.para('Demande de participation au comité Chaires Innovation', '<w:keepNext/><w:spacing w:before="240"/>', '<w:b/><w:u w:val="single"/>') + speech(B, rand, 8)
      + B.para('Événement LabComs : format et date', '<w:pStyle w:val="TitreBleu"/>') + speech(B, rand, 3) + B.para('Projet Espaces Totem Innovation', '<w:pStyle w:val="TitreBleu"/>') + speech(B, rand, 3);
    // Le titre bleu de Word est un titre du plan (niveau 1) : le sommaire, `\\o "1-1" \\u`, le liste.
    const outlined = TITLE_STYLE.replace('<w:jc w:val="left"/></w:pPr>', '<w:jc w:val="left"/><w:outlineLvl w:val="0"/></w:pPr>');
    return { body, styles: TIMES(outlined + tocStyle), numbering: '<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="➢"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr><w:rPr><w:rFonts w:ascii="Wingdings" w:hAnsi="Wingdings" w:hint="default"/></w:rPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>', media: KMEDIA(B), headers: { 1: header }, footers: { 1: footer }, headerRels: KRELS, sect: portrait };
  });

  add('k11-trames-ecrites-de-toutes-les-facons', 'reconstitution', 'Trames : pleine (solid, fill auto), claire, 25 % et 50 %, rayures, sur le texte, sur une case de tableau', () => {
    const B = brick(); const rand = rngOf(121);
    const white = '<w:b/><w:color w:val="FFFFFF"/>';
    const title = (text, shd, rPr = white) => B.para(text, `${shd}<w:spacing w:before="120" w:after="120"/><w:jc w:val="left"/>`, rPr);
    const cell = (text, shd) => B.tc(B.para(text, '<w:spacing w:after="0"/>', '<w:b/>'), `<w:tcW w:w="3000" w:type="dxa"/>${shd}`);
    let body = title('Trame pleine, fill auto', '<w:shd w:val="solid" w:color="00B0F0" w:fill="auto"/>') + speech(B, rand, 2)
      + title('Trame claire 0070C0', '<w:shd w:val="clear" w:color="auto" w:fill="0070C0"/>') + speech(B, rand, 2)
      + title('Vingt-cinq pour cent de noir', '<w:shd w:val="pct25" w:color="000000" w:fill="FFFFFF"/>', '<w:b/>') + speech(B, rand, 2)
      + title('Cinquante pour cent de bleu sur jaune', '<w:shd w:val="pct50" w:color="0000FF" w:fill="FFFF00"/>', '<w:b/>') + speech(B, rand, 2)
      + title('Rayures horizontales rouges', '<w:shd w:val="horzStripe" w:color="FF0000" w:fill="auto"/>', '<w:b/>') + speech(B, rand, 2)
      + B.para('Texte plein ' + sentence(rand, 3, 5), '', '<w:shd w:val="solid" w:color="FFFF00" w:fill="auto"/>')
      + B.tbl([B.tr([cell('Plein', '<w:shd w:val="solid" w:color="00B0F0" w:fill="auto"/>'), cell('Clair', '<w:shd w:val="clear" w:color="auto" w:fill="FFC000"/>'), cell('Quart', '<w:shd w:val="pct25" w:color="000000" w:fill="auto"/>')])], { grid: [3000, 3000, 3000], style: 'TableGrid', tblPr: '<w:tblW w:w="9000" w:type="dxa"/>' })
      + speech(B, rand, 2);
    return { body, styles: TIMES(), sect: SECT() };
  });

  add('k12-pied-numero-dans-un-cadre-avant-le-texte', 'reconstitution', 'Pied : numéro de page « Plain Number 3 » de Word (cadre xAlign right, sans habillage, sans alignement) AVANT le paragraphe de texte, qui partage sa ligne', () => {
    const B = brick();
    const small = '<w:color w:val="A6A6A6"/><w:sz w:val="16"/>';
    const footer = B.p(B.fld('PAGE', '1', small) + B.r('/', small), '<w:framePr w:wrap="none" w:vAnchor="text" w:hAnchor="margin" w:xAlign="right" w:y="1"/>')
      + B.p(B.r('Comité Innovation #47 – 8.12.2026', small), '<w:ind w:right="360"/>');
    return { body: flow(B, 122, TEXT_PAGES, [2, 5], '<w:jc w:val="both"/>'), styles: TIMES(), footers: { 1: footer }, sect: SECT({ refs: refs(false, true), footer: 567 }) };
  });

  // Le sommaire tel que Word l'écrit : bloc de contrôle (sdt) « Table des matières », titre « Sommaire » (style TOCHeading, hors du plan), entrées de niveaux 1 et 2 en liens avec leur numéro de page (PAGEREF imbriqué), le champ fermé dans un paragraphe à part (une ligne vide, comme Word).
  add('k13-sommaire-ecrit-par-word', 'reconstitution', 'Sommaire de Word (sdt, titre TOCHeading, niveaux 1 et 2, PAGEREF imbriqués, fin de champ dans un paragraphe à part) sous des titres de trois niveaux', () => {
    const B = brick(); const rand = rngOf(123);
    const level = (k) => `<w:style w:type="paragraph" w:styleId="TOC${k}"><w:name w:val="toc ${k}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:autoRedefine/><w:uiPriority w:val="39"/><w:unhideWhenUsed/><w:pPr><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9062"/></w:tabs><w:spacing w:after="100"/><w:ind w:left="${(k - 1) * 220}"/></w:pPr><w:rPr><w:b w:val="${k === 1 ? 'true' : 'false'}"/></w:rPr></w:style>`;
    const heading = `<w:style w:type="paragraph" w:styleId="TOCHeading"><w:name w:val="TOC Heading"/><w:basedOn w:val="Heading1"/><w:next w:val="Normal"/><w:uiPriority w:val="39"/><w:unhideWhenUsed/><w:qFormat/><w:pPr><w:outlineLvl w:val="9"/></w:pPr></w:style>`;
    const tocStyles = level(1) + level(2) + level(3) + heading;
    const items = [[1, 'Relevé des décisions', 2, 1], [2, 'Sous-point', 2, 2], [1, 'Mi-parcours', 3, 4], [2, 'Sous-point', 3, 5], [1, 'Événement', 4, 7], [2, 'Sous-point', 4, 8]];
    const nested = (n) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGEREF _Toc${n} \\h </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>`;
    const entry = ([lv, text, page, n], k) => `<w:p><w:pPr><w:pStyle w:val="TOC${lv}"/></w:pPr>${k === 0 ? '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-2" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>' : ''}<w:hyperlink w:anchor="_Toc${n}" w:history="1">${B.r(text)}${B.tab}${nested(n)}${B.r(String(page))}<w:r><w:fldChar w:fldCharType="end"/></w:r></w:hyperlink></w:p>`;
    const toc = `<w:sdt><w:sdtPr><w:docPartObj><w:docPartGallery w:val="Table of Contents"/><w:docPartUnique/></w:docPartObj></w:sdtPr><w:sdtContent>${B.para('Sommaire', '<w:pStyle w:val="TOCHeading"/>')}${items.map(entry).join('')}<w:p><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:sdtContent></w:sdt>`;
    let body = toc;
    ['Relevé des décisions', 'Mi-parcours', 'Événement'].forEach((t, i) => {
      body += B.para(t, '<w:pStyle w:val="Heading1"/>') + flow(B, 1500 + t.length + i, 1, [2, 3]) + B.para('Sous-point', '<w:pStyle w:val="Heading2"/>') + flow(B, 1600 + t.length, 1, [2, 3]) + B.para('Détail', '<w:pStyle w:val="Heading3"/>') + flow(B, 1700 + t.length, 1, [1, 2]);
    });
    return { body, styles: styles({ extra: tocStyles }), sect: SECT() };
  });

  // ============================================================================================================================================================================================
  // M. OÙ commence le corps de chaque page (11/12, Antoine : « une superposition en début de 3ème page » : le titre bleu posé sur le logo d'en-tête). Le banc ne comparait que depuis la PREMIÈRE LIGNE de chaque
  // page ; il compare maintenant où elle commence sur la feuille (`haut` : écart éditeur - référence, page par page). Trois sections (portrait, paysage, portrait) sous un en-tête à deux images : ancrées sans
  // habillage, haut et bas, habillage carré, en ligne ; le corps de la section 3 s'ouvre sur un titre bleu, comme le compte rendu.
  // ============================================================================================================================================================================================
  const topDoc = (seed, headerOf, { top = 1417, header = 708, extraRefs = '' } = {}) => {
    const B = brick(); const rand = rngOf(seed);
    const portrait = SECT({ top, header, refs: refs(true, false) });
    const land = SECT({ top, header, landscape: true, refs: refs(true, false) });
    const rows = Array.from({ length: 4 }, (_, i) => B.tr(['Décision', 'Porteur', 'Échéance'].map((h, c) => B.tc(B.para(i === 0 ? h : sentence(rand, 3, 8), '<w:jc w:val="left"/>', i === 0 ? '<w:b/>' : ''), `<w:tcW w:w="${[8000, 3000, 2600][c]}" w:type="dxa"/>`))));
    const wide = B.tbl(rows, { grid: [8000, 3000, 2600], tblPr: '<w:tblW w:w="13600" w:type="dxa"/><w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(x => `<w:${x} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`).join('') + '</w:tblBorders>' });
    const body = B.para('Comité Innovation #47', '<w:pStyle w:val="Title"/><w:spacing w:before="480" w:after="240"/>', '<w:rFonts w:ascii="Arial" w:hAnsi="Arial"/>') + speech(B, rand, 3) + `<w:p><w:pPr>${portrait}</w:pPr></w:p>`
      + B.para('Relevé des décisions', '<w:pStyle w:val="TitreBleu"/>') + wide + `<w:p><w:pPr>${land}</w:pPr></w:p>`
      + B.para('Mi-Parcours InnovationS : validation de la demande de prolongation InnovationS, retours sur le questionnaire', '<w:pStyle w:val="TitreBleu"/>') + speech(B, rand, 16);
    return { body, styles: TIMES(TITLE_STYLE), media: KMEDIA(B), headers: { 1: headerOf(B) }, headerRels: KRELS, sect: portrait };
  };
  add('m01-debut-de-page-images-sans-habillage', 'reconstitution', 'Trois sections sous un en-tête à deux images ancrées SANS habillage (marge haute 2 cm) : où commence le corps de chaque page', () => topDoc(131, B => B.p(anchored(B, { rid: 'rIdLogo', w: 195, h: 60, fromH: 'margin', x: 6, fromV: 'page', y: 20, id: 1 }) + anchored(B, { rid: 'rIdCr', w: 130, h: 24, fromH: 'margin', alignH: 'right', fromV: 'page', y: 36, id: 2 })), { top: 1134 }));
  add('m02-debut-de-page-images-haut-et-bas', 'reconstitution', 'Trois sections sous un en-tête à deux images ancrées à habillage « haut et bas » (marge haute 2 cm) : le corps descend sous les images, à chaque page', () => topDoc(132, B => B.p(anchored(B, { rid: 'rIdLogo', w: 195, h: 60, fromH: 'margin', x: 6, fromV: 'page', y: 20, wrap: 'wrapTopAndBottom', id: 1 }) + anchored(B, { rid: 'rIdCr', w: 130, h: 24, fromH: 'margin', alignH: 'right', fromV: 'page', y: 36, wrap: 'wrapTopAndBottom', id: 2 })), { top: 1134 }));
  add('m03-debut-de-page-images-en-ligne', 'reconstitution', 'Trois sections sous un en-tête à deux images EN LIGNE séparées par une tabulation (marge haute 2 cm) : l\'en-tête repousse le corps à chaque page', () => topDoc(133, B => B.p(B.F.drawing({ rid: 'rIdLogo', w: 195, h: 60 }) + B.tab + B.F.drawing({ rid: 'rIdCr', w: 130, h: 24 }), '<w:tabs><w:tab w:val="clear" w:pos="4513"/><w:tab w:val="clear" w:pos="9026"/><w:tab w:val="right" w:pos="9072"/></w:tabs>'), { top: 1134 }));
  add('m04-debut-de-page-images-habillage-carre', 'reconstitution', 'Trois sections sous un en-tête à deux images ancrées à habillage carré (marge haute 2 cm) : le texte du corps les contourne', () => topDoc(134, B => B.p(anchored(B, { rid: 'rIdLogo', w: 195, h: 60, fromH: 'margin', x: 0, fromV: 'page', y: 20, wrap: 'wrapSquare', id: 1 }) + anchored(B, { rid: 'rIdCr', w: 130, h: 24, fromH: 'margin', alignH: 'right', fromV: 'page', y: 36, wrap: 'wrapSquare', id: 2 })), { top: 1134 }));

  // N. OÙ L'IMAGE D'EN-TÊTE SE POSE (11/12, Antoine : « toujours pas » : le logo d'en-tête était peint 34 px plus bas sur les pages que dans Word, avec le corps) : deux images ancrées sans habillage, ancrées sur la
  // page, la marge, le paragraphe ou la ligne, avec des paragraphes vides sous celui qui les porte. Le banc lit le haut de la première image (`WORD_BENCH_PROBE`) et le compare à celui de LibreOffice.
  const headerImagePlace = (seed, fromV, yLogo, yCr, blanks, top) => () => {
    const B = brick();
    const header = B.p(anchored(B, { rid: 'rIdLogo', w: 150, h: 46, fromH: 'margin', x: 6, fromV, y: yLogo, id: 1 }) + anchored(B, { rid: 'rIdCr', w: 130, h: 24, fromH: 'margin', alignH: 'right', fromV, y: yCr, id: 2 }))
      + Array.from({ length: blanks }, () => B.p(B.r(''))).join('');
    return { body: flow(B, seed, 16, [2, 5], '<w:jc w:val="both"/>'), styles: TIMES(), media: KMEDIA(B), headers: { 1: header }, headerRels: KRELS, sect: SECT({ top, header: 708, refs: refs(true, false) }) };
  };
  add('n01-image-d-entete-ancree-sur-la-page', 'reconstitution', 'En-tête : deux images ancrées sur la PAGE (20 pt et 36 pt du bord), trois paragraphes vides dessous, marge haute de 2 cm : où l\'image est posée sur chaque page', headerImagePlace(141, 'page', 20, 36, 3, 1134));
  add('n02-image-d-entete-ancree-sur-la-marge', 'reconstitution', 'En-tête : deux images ancrées sur la MARGE haute (2 pt et 18 pt sous elle), trois paragraphes vides dessous, marge haute de 2 cm', headerImagePlace(142, 'margin', 2, 18, 3, 1134));
  add('n03-image-d-entete-ancree-sur-le-paragraphe', 'reconstitution', 'En-tête : deux images ancrées sur le PARAGRAPHE (0 et 14 pt sous lui), trois paragraphes vides dessous, marge haute de 2 cm', headerImagePlace(143, 'paragraph', 0, 14, 3, 1134));
  add('n04-image-d-entete-sur-la-page-sans-paragraphe-vide', 'reconstitution', 'En-tête : deux images ancrées sur la page, aucun paragraphe vide, marge haute de 4 cm (comme k01 : le corps ne bouge pas)', headerImagePlace(144, 'page', 20, 36, 0, 2268));
  add('n06-image-d-entete-ancree-sur-la-ligne', 'reconstitution', 'En-tête : deux images ancrées sur la LIGNE (0 et 14 pt), trois paragraphes vides dessous, marge haute de 2 cm', headerImagePlace(146, 'line', 0, 14, 3, 1134));
  add('n07-image-d-entete-ancree-sur-la-marge-haute', 'reconstitution', 'En-tête : deux images ancrées sur la MARGE HAUTE (topMargin, 2 pt et 18 pt), trois paragraphes vides dessous, marge haute de 2 cm', headerImagePlace(147, 'topMargin', 2, 18, 3, 1134));
  add('n08-image-d-entete-sur-la-page-et-texte-qui-repousse', 'reconstitution', 'En-tête : deux images ancrées sur la page (20 et 36 pt) et QUATRE LIGNES DE TEXTE dessous, marge haute de 1,5 cm : l\'en-tête repousse le corps, les images ne bougent pas (elles tiennent à la page)', () => {
    const B = brick();
    const header = B.p(anchored(B, { rid: 'rIdLogo', w: 150, h: 46, fromH: 'margin', x: 6, fromV: 'page', y: 20, id: 1 }) + anchored(B, { rid: 'rIdCr', w: 130, h: 24, fromH: 'margin', alignH: 'right', fromV: 'page', y: 36, id: 2 }) + B.r('Direction de la recherche'))
      + ['Service des partenariats', 'Comité d\'orientation', 'Compte rendu de séance'].map(text => B.p(B.r(text))).join('');
    return { body: flow(B, 148, 16, [2, 5], '<w:jc w:val="both"/>'), styles: TIMES(), media: KMEDIA(B), headers: { 1: header }, headerRels: KRELS, sect: SECT({ top: 850, header: 708, refs: refs(true, false) }) };
  });
  add('n09-image-d-entete-premiere-page-differente', 'reconstitution', 'En-tête de première page DIFFÉRENT (quatre lignes de texte) de celui des autres pages (une ligne) : les mêmes deux images ancrées sur la page, marge haute de 1,5 cm : les images sont à la même place de la page 1 et des suivantes', () => {
    const B = brick();
    const logos = () => anchored(B, { rid: 'rIdLogo', w: 150, h: 46, fromH: 'margin', x: 6, fromV: 'page', y: 20, id: 1 }) + anchored(B, { rid: 'rIdCr', w: 130, h: 24, fromH: 'margin', alignH: 'right', fromV: 'page', y: 36, id: 2 });
    const rest = B.p(logos() + B.r('Direction de la recherche'));
    const first = B.p(logos() + B.r('Direction de la recherche')) + ['Service des partenariats', 'Comité d\'orientation', 'Compte rendu de séance'].map(text => B.p(B.r(text))).join('');
    return { body: flow(B, 149, 16, [2, 5], '<w:jc w:val="both"/>'), styles: TIMES(), media: KMEDIA(B), headers: { 1: rest, 2: first }, headerRels: KRELS, sect: SECT({ top: 850, header: 708, refs: '<w:headerReference w:type="default" r:id="rIdH1"/><w:headerReference w:type="first" r:id="rIdH2"/><w:titlePg/>' }) };
  });
  add('n05-image-d-entete-ancree-sur-la-page-et-la-marge-haute-courte', 'reconstitution', 'En-tête : deux images ancrées sur la page (20 et 36 pt), six paragraphes vides dessous, marge haute de 1,5 cm : l\'en-tête repousse le corps de plusieurs lignes', headerImagePlace(145, 'page', 20, 36, 6, 850));

  // Une image sans habillage ancrée au paragraphe d'une page d'après la première (le graphique et les barres de la note de cadrage, page 4) : sa place est celle de sa page, quel que soit l'état de l'éditeur à
  // l'import (Lecture, aperçu éteint : dev-tests/verify-word-import-hidden-editor.mjs, constat d'Antoine du 14/12).
  add('n10-image-ancree-a-un-paragraphe-de-la-page-suivante', 'reconstitution', 'Une image sans habillage ancrée (depuis la colonne et le paragraphe) à un paragraphe de la page 2 : elle est posée sur cette page, pas en haut de la première', () => {
    const B = brick();
    return { body: flow(B, 2101, 46, [2, 3]) + B.p(B.loose({ from: 'column', x: 200, fromV: 'paragraph', y: 10, w: 160, h: 90 }) + B.r(paragraphText(rngOf(2102), 3))) + flow(B, 2103, 6, [2, 3]), styles: styles(), media: { 'image1.png': B.logo('PAGE 2', 320, 180, '#2e75b6') }, docRels: [B.F.IMAGE_REL('rIdImg1', 'image1.png')], sect: SECT() };
  });

  // Les titres de la note de cadrage : un style de titre numéroté (`numPr` du style, niveau 2) qui porte AUSSI un retrait de 8 cm (`w:ind left="4546"`, resté d'une mise en forme) ; le paragraphe retire le numéro (`numId` 0).
  // Word et LibreOffice posent ce titre à la marge (capture d'Antoine, 14/12) ; l'import appliquait le retrait du style : le titre partait 303 px à droite.
  add('n11-titre-sans-numero-dont-le-style-numerote-a-un-retrait', 'reconstitution', 'Un titre dont le style est numéroté et porte un retrait de 8 cm, sans numéro sur le paragraphe (numId 0) : posé à la marge', () => {
    const B = brick();
    const style = '<w:style w:type="paragraph" w:styleId="TitreBleu"><w:name w:val="Titre bleu"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:numPr><w:ilvl w:val="1"/><w:numId w:val="1"/></w:numPr><w:spacing w:before="240" w:after="80"/><w:ind w:left="4546"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:color w:val="009FE3"/></w:rPr></w:style>';
    const numbering = '<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="multilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="432" w:hanging="432"/></w:pPr></w:lvl>'
      + '<w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:pStyle w:val="TitreBleu"/><w:lvlText w:val="%1.%2"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="1001" w:hanging="576"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>';
    let body = flow(B, 2201, 2);
    for (let i = 0; i < 3; i++) body += B.para('Comité ' + (i + 1) + ' (=sans numéro)', '<w:pStyle w:val="TitreBleu"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="0"/></w:numPr>') + flow(B, 2202 + i, 1);
    return { body, styles: styles({ extra: style }), numbering, sect: SECT() };
  });
  // Le cadre d'un paragraphe de Word (traits gauche et droit à 4 pt du texte) : les traits sont HORS de la marge quand le paragraphe n'a pas de retrait (note de cadrage d'Antoine, cadre du titre : 41,3 px pour un texte à 47,3),
  // et le texte reste à son retrait sur toute sa largeur (avant : texte décalé de 3,9 px, f04 dx 3,9).
  add('n12-cadre-hors-de-la-marge-texte-a-son-retrait', 'reconstitution', 'Paragraphes encadrés (4 pt) sans retrait, avec retrait, centré : traits hors de la marge, texte justifié à toute sa largeur', () => {
    const B = brick(); const rand = rngOf(2301); const fr = B.frame();
    let body = flow(B, 2301, 2);
    body += B.para(paragraphText(rand, 4), `${fr}<w:jc w:val="both"/>`) + B.para(paragraphText(rand, 3), `${fr}<w:jc w:val="left"/>`);
    body += flow(B, 2302, 1);
    body += B.para(paragraphText(rand, 3), `${fr}<w:ind w:left="720" w:right="720"/><w:jc w:val="both"/>`);
    body += flow(B, 2303, 1);
    body += B.para('Note de cadrage pour la création d’un fonds d’amorçage pour étudiants entrepreneurs et jeunes alumni', `${B.frame()}<w:spacing w:before="400" w:after="800"/><w:jc w:val="center"/>`, '<w:sz w:val="36"/>');
    body += flow(B, 2304, 2);
    return { body, styles: styles({ after: 120 }), sect: SECT() };
  });

  // ============================================================================================================================================================================================
  // L. L'inventaire : un trait de Word par modèle, ceux que les familles d'avant ne couvraient pas (11/12, Antoine : « relancer des tests sur TOUT les éléments possibles »). Chaque modèle isole une propriété
  // d'OOXML (alignement et retrait de tableau, hauteurs de ligne, tableau imbriqué, largeurs en pourcentage, habillage haut et bas, numéros de page en romains, en-têtes pairs et impairs, sections aux marges
  // différentes, caractères mis en forme, caractères spéciaux, espacement contextuel, listes à redémarrage, marges en miroir, centrage vertical de la page, bordures de page, numéros de ligne, titres numérotés,
  // liens et signets, tabulations décimales, lettrine, en-tête par section) : la référence est LibreOffice, le banc dit ce qui s'écarte.
  // ============================================================================================================================================================================================
  const small = (B, rand, w, tblPr, rows = 3) => B.tbl(Array.from({ length: rows }, () => B.tr(w.map(x => B.tc(B.para(sentence(rand, 2, 4)), `<w:tcW w:w="${x}" w:type="dxa"/>`)))), { grid: w, style: 'TableGrid', tblPr: `<w:tblW w:w="${w.reduce((a, b) => a + b, 0)}" w:type="dxa"/>${tblPr}` });
  add('l01-tableaux-centre-indente-droite', 'inventaire', 'Trois tableaux étroits : centré, indenté de 2 cm, aligné à droite', () => {
    const B = brick(); const rand = rngOf(201); const w = [1800, 1800, 1800];
    return { body: flow(B, 2011, 2) + small(B, rand, w, '<w:jc w:val="center"/>') + flow(B, 2012, 1) + small(B, rand, w, '<w:tblInd w:w="1134" w:type="dxa"/>') + flow(B, 2013, 1) + small(B, rand, w, '<w:jc w:val="right"/>') + flow(B, 2014, 2), styles: styles({ after: 120 }), sect: SECT() };
  });
  add('l02-tableau-hauteurs-de-ligne', 'inventaire', 'Lignes de tableau : hauteur exacte, au moins, ne pas couper, alignement vertical au centre', () => {
    const B = brick(); const rand = rngOf(202); const w = [3024, 3024, 3024];
    // Une ligne à hauteur exacte porte un texte qui tient dans sa hauteur (Word rogne ce qui dépasse : le texte caché n'a pas de sens dans un document modifiable).
    const row = (trPr, text, short) => B.tr(w.map((x, j) => B.tc(B.para(j === 0 ? text : (short ? 'Texte court' : sentence(rand, 2, 5))), `<w:tcW w:w="${x}" w:type="dxa"/><w:vAlign w:val="${j === 1 ? 'center' : 'top'}"/>`)), trPr);
    const rows = [row('<w:trHeight w:val="1200" w:hRule="atLeast"/>', 'Au moins 2,1 cm'), row('<w:trHeight w:val="500" w:hRule="exact"/>', 'Exacte 0,9 cm', true), row('<w:cantSplit/>', sentence(rand, 22, 30)), row('<w:trHeight w:val="1700" w:hRule="exact"/>', 'Exacte 3 cm', true), row('', 'Sans hauteur')];
    return { body: flow(B, 2021, 2) + B.tbl(rows, { grid: w, style: 'TableGrid', tblPr: '<w:tblW w:w="9072" w:type="dxa"/>' }) + flow(B, 2022, 3), styles: styles({ after: 100 }), sect: SECT() };
  });
  add('l03-tableau-imbrique', 'inventaire', 'Un tableau dans la case d’un autre tableau', () => {
    const B = brick(); const rand = rngOf(203); const inner = [1500, 1500];
    const nested = B.tbl([B.tr(inner.map(x => B.tc(B.para(sentence(rand, 2, 3)), `<w:tcW w:w="${x}" w:type="dxa"/>`))), B.tr(inner.map(x => B.tc(B.para(sentence(rand, 2, 3)), `<w:tcW w:w="${x}" w:type="dxa"/>`)))], { grid: inner, style: 'TableGrid', tblPr: '<w:tblW w:w="3000" w:type="dxa"/>' });
    const w = [4536, 4536];
    const rows = [B.tr([B.tc(B.para(sentence(rand, 8, 12)), '<w:tcW w:w="4536" w:type="dxa"/>'), B.tc(B.para('Tableau intérieur :') + nested + B.para(''), '<w:tcW w:w="4536" w:type="dxa"/>')]), B.tr([B.tc(B.para(sentence(rand, 3, 5)), '<w:tcW w:w="4536" w:type="dxa"/>'), B.tc(B.para(sentence(rand, 3, 5)), '<w:tcW w:w="4536" w:type="dxa"/>')])];
    return { body: flow(B, 2031, 2) + B.tbl(rows, { grid: w, style: 'TableGrid', tblPr: '<w:tblW w:w="9072" w:type="dxa"/>' }) + flow(B, 2032, 3), styles: styles({ after: 100 }), sect: SECT() };
  });
  add('l04-tableau-largeurs-en-pourcentage', 'inventaire', 'Tableau à 100 % de la largeur, colonnes à 20 / 30 / 50 %, mise en page fixe', () => {
    const B = brick(); const rand = rngOf(204); const pct = [1000, 1500, 2500]; const w = [1814, 2722, 4536];
    const rows = Array.from({ length: 5 }, () => B.tr(pct.map(x => B.tc(B.para(sentence(rand, 3, 8)), `<w:tcW w:w="${x}" w:type="pct"/>`))));
    return { body: flow(B, 2041, 2) + B.tbl(rows, { grid: w, style: 'TableGrid', tblPr: '<w:tblW w:w="5000" w:type="pct"/><w:tblLayout w:type="fixed"/>' }) + flow(B, 2042, 3), styles: styles({ after: 100 }), sect: SECT() };
  });
  add('l05-image-haut-et-bas', 'inventaire', 'Image à habillage « haut et bas » au milieu du texte', () => {
    const B = brick();
    return { body: flow(B, 2051, 3, [3, 4]) + B.p(B.loose({ from: 'column', x: 100, w: 200, h: 120, wrap: '<wp:wrapTopAndBottom/>' }) + B.r(paragraphText(rngOf(2052), 3))) + flow(B, 2053, 8, [2, 4]), styles: styles({ after: 120 }), media: { 'image1.png': B.logo('HAUT-BAS', 400, 240, '#2e75b6') }, docRels: [B.F.IMAGE_REL('rIdImg1', 'image1.png')], sect: SECT() };
  });
  add('l06-numeros-de-page-romains', 'inventaire', 'Pied « Page n » en chiffres romains, la numérotation commence à 3', () => {
    const B = brick();
    return { body: flow(B, 2061, TEXT_PAGES), styles: styles(), footers: { 1: B.p(B.r('Page ') + B.fld('PAGE', 'iii'), '<w:jc w:val="center"/>') }, sect: SECT({ refs: refs(false, true), extra: '<w:pgNumType w:fmt="lowerRoman" w:start="3"/>' }) };
  });
  add('l07-entetes-pairs-et-impairs', 'inventaire', 'En-têtes différents sur les pages paires et impaires', () => {
    const B = brick();
    const evenRef = '<w:headerReference w:type="even" r:id="rIdH3"/>';
    return { body: flow(B, 2071, TEXT_PAGES), styles: styles(), settings: '<w:evenAndOddHeaders/>', headers: { 1: B.p(B.r('PAGE IMPAIRE – convention'), '<w:jc w:val="right"/>'), 3: B.p(B.r('PAGE PAIRE – direction du développement'), '<w:jc w:val="left"/>') }, sect: SECT({ refs: refs(true, false) + evenRef }) };
  });
  add('l08-sections-aux-marges-differentes', 'inventaire', 'Deux sections : la seconde a des marges plus larges à gauche et plus étroites en haut', () => {
    const B = brick();
    const first = SECT();
    return { body: flow(B, 2081, 6) + `<w:p><w:pPr>${first}</w:pPr></w:p>` + B.para('Seconde section', '<w:pStyle w:val="Heading1"/>') + flow(B, 2082, 8), styles: styles({ after: 100 }), sect: SECT({ left: 2835, right: 1134, top: 850 }) };
  });
  add('l09-caracteres-mis-en-forme', 'inventaire', 'Soulignements variés, barré, petites capitales, capitales, exposant, indice, surlignage, espacement, échelle, position', () => {
    const B = brick(); const rand = rngOf(209);
    const run = (label, rPr) => B.r(label + ' ', rPr) + B.r(sentence(rand, 4, 7) + ' ');
    const lines = [
      run('Double souligné', '<w:u w:val="double"/>'), run('Pointillé', '<w:u w:val="dotted"/>'), run('Vague', '<w:u w:val="wave"/>'), run('Mots seuls', '<w:u w:val="words"/>'), run('Barré', '<w:strike/>'), run('Double barré', '<w:dstrike/>'),
      run('Petites capitales', '<w:smallCaps/>'), run('Capitales', '<w:caps/>'), run('Surligné jaune', '<w:highlight w:val="yellow"/>'), run('Surligné cyan', '<w:highlight w:val="cyan"/>'), run('Couleur rouge', '<w:color w:val="C00000"/>'),
      run('Espacement 2 pt', '<w:spacing w:val="40"/>'), run('Étiré 150 %', '<w:w w:val="150"/>'), run('Resserré 70 %', '<w:w w:val="70"/>'), run('Relevé', '<w:position w:val="8"/>'), run('Abaissé', '<w:position w:val="-8"/>'),
      run('Exposant', '<w:vertAlign w:val="superscript"/>'), run('Indice', '<w:vertAlign w:val="subscript"/>'), run('Gras italique', '<w:b/><w:i/>'), run('Corps 16', '<w:sz w:val="32"/>'), run('Ombré', '<w:shadow/>'), run('Contour', '<w:outline/>'),
    ];
    return { body: lines.map(l => B.p(l, '<w:spacing w:after="160"/>')).join('') + flow(B, 2091, 3), styles: styles({ font: 'Calibri' }), sect: SECT() };
  });
  add('l10-caracteres-speciaux', 'inventaire', 'Espaces insécables, tiret insécable, trait d’union facultatif, saut de ligne, tabulations, symbole Wingdings', () => {
    const B = brick(); const rand = rngOf(210);
    const long = 'Le montant de 12 500 € doit être versé avant le 15 janvier ; ' + paragraphText(rand, 2);
    const body = B.p(B.r(long)) + B.p(B.r('Premier-') + '<w:r><w:noBreakHyphen/></w:r>' + B.r('insécable et ') + B.r('inter') + '<w:r><w:softHyphen/></w:r>' + B.r('nationalisation ' + paragraphText(rand, 2)))
      + B.p(B.r('Ligne un') + '<w:r><w:br/></w:r>' + B.r('ligne deux') + '<w:r><w:br/></w:r>' + B.r('ligne trois ' + sentence(rand, 3, 6)))
      + B.p(B.r('A') + B.tab + B.r('B') + B.tab + B.tab + B.r('C') + B.tab + B.r('fin de ligne'))
      + B.p(B.r('Symbole : ') + '<w:r><w:rPr><w:rFonts w:ascii="Wingdings" w:hAnsi="Wingdings"/></w:rPr><w:sym w:font="Wingdings" w:char="F0FC"/></w:r>' + B.r(' puis du texte'));
    return { body: body + flow(B, 2101, 4), styles: styles({ after: 140 }), sect: SECT() };
  });
  add('l11-espacement-contextuel', 'inventaire', 'Espacement entre paragraphes de même style supprimé (contextualSpacing) et espaces avant/après', () => {
    const B = brick(); const rand = rngOf(211);
    const style = '<w:style w:type="paragraph" w:styleId="SansEspace"><w:name w:val="SansEspace"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="240" w:after="240"/><w:contextualSpacing/></w:pPr></w:style>';
    let body = flow(B, 2111, 1, [2, 3]);
    for (let i = 0; i < 5; i++) body += B.para(sentence(rand, 6, 12), '<w:pStyle w:val="SansEspace"/>');
    body += flow(B, 2112, 2, [2, 3], '<w:spacing w:before="480" w:after="120"/>');
    for (let i = 0; i < 4; i++) body += B.para(sentence(rand, 6, 12), '<w:spacing w:before="300" w:after="300"/><w:contextualSpacing/>');
    return { body: body + flow(B, 2113, 6), styles: styles({ after: 100, extra: style }), sect: SECT() };
  });
  add('l12-listes-redemarrage-et-formats', 'inventaire', 'Listes : numérotation qui reprend à 5, lettres majuscules, romains, texte « Étape n : », redémarrage', () => {
    const B = brick(); const rand = rngOf(212);
    const lv = (i, fmt, text, start = 1, left = 720, hanging = 360) => `<w:lvl w:ilvl="${i}"><w:start w:val="${start}"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${left}" w:hanging="${hanging}"/></w:pPr></w:lvl>`;
    const numbering = `<w:abstractNum w:abstractNumId="0">${lv(0, 'decimal', '%1.', 5)}</w:abstractNum><w:abstractNum w:abstractNumId="1">${lv(0, 'upperLetter', '%1)')}</w:abstractNum>`
      + `<w:abstractNum w:abstractNumId="2">${lv(0, 'upperRoman', '%1.', 1, 900, 540)}</w:abstractNum><w:abstractNum w:abstractNumId="3">${lv(0, 'decimal', 'Étape %1 :', 1, 1134, 1134)}</w:abstractNum>`
      + '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num><w:num w:numId="3"><w:abstractNumId w:val="2"/></w:num><w:num w:numId="4"><w:abstractNumId w:val="3"/></w:num>'
      + '<w:num w:numId="5"><w:abstractNumId w:val="3"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>';
    const item = (id, n) => Array.from({ length: n }, () => B.para(sentence(rand, 5, 12), `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${id}"/></w:numPr>`)).join('');
    return { body: flow(B, 2121, 1, [2, 3]) + item(1, 3) + flow(B, 2122, 1, [1, 2]) + item(2, 3) + item(3, 3) + flow(B, 2123, 1, [1, 2]) + item(4, 3) + flow(B, 2124, 1, [1, 2]) + item(5, 3) + flow(B, 2125, 5), styles: styles({ after: 100 }), numbering, sect: SECT() };
  });
  add('l13-marges-en-miroir-et-reliure', 'inventaire', 'Marges en miroir avec une reliure de 1 cm', () => {
    const B = brick();
    return { body: flow(B, 2131, TEXT_PAGES, [2, 5], '<w:jc w:val="both"/>'), styles: styles(), settings: '<w:mirrorMargins/>', sect: SECT({ left: 1701, right: 1134 }).replace('w:gutter="0"', 'w:gutter="567"') };
  });
  add('l14-page-de-garde-centree-verticalement', 'inventaire', 'Première section centrée verticalement (page de garde) puis texte courant', () => {
    const B = brick();
    const cover = B.para('Rapport annuel', '<w:pStyle w:val="Title"/>') + B.para('Direction du développement', '<w:jc w:val="center"/>');
    const first = SECT({ extra: '<w:vAlign w:val="center"/>' });
    return { body: cover + `<w:p><w:pPr>${first}</w:pPr></w:p>` + flow(B, 2141, 8), styles: styles({ after: 120 }), sect: SECT() };
  });
  add('l15-bordures-de-page', 'inventaire', 'Bordure de page simple de 1,5 pt à 24 pt du bord', () => {
    const B = brick();
    const borders = '<w:pgBorders w:offsetFrom="page">' + ['top', 'left', 'bottom', 'right'].map(s => `<w:${s} w:val="single" w:sz="12" w:space="24" w:color="1F3864"/>`).join('') + '</w:pgBorders>';
    return { body: flow(B, 2151, 12), styles: styles(), sect: SECT().replace(/(<w:pgMar [^>]*\/>)/, '$1' + borders) };
  });
  add('l16-numeros-de-ligne', 'inventaire', 'Numéros de ligne en marge, redémarrés à chaque page', () => {
    const B = brick();
    return { body: flow(B, 2161, 6), styles: styles(), sect: SECT({ extra: '<w:lnNumType w:countBy="1" w:restart="newPage"/>' }) };
  });
  add('l17-titres-numerotes-multiniveaux', 'inventaire', 'Titres 1 et 2 liés à une liste à plusieurs niveaux (1., 1.1, 1.1.1)', () => {
    const B = brick(); const rand = rngOf(217);
    const lv = (i, text) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:pStyle w:val="Heading${i + 1}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${432 + 144 * i}" w:hanging="${432 + 144 * i}"/></w:pPr></w:lvl>`;
    const numbering = `<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="multilevel"/>${lv(0, '%1.')}${lv(1, '%1.%2')}${lv(2, '%1.%2.%3')}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>`;
    const num = (i) => `<w:numPr><w:ilvl w:val="${i}"/><w:numId w:val="1"/></w:numPr>`;
    let body = '';
    ['Contexte', 'Objectifs', 'Moyens'].forEach((t, i) => { body += B.para(t, '<w:pStyle w:val="Heading1"/>' + num(0)) + flow(B, 2171 + i, 1, [2, 3]); [1, 2].forEach((k) => { body += B.para('Point ' + k, '<w:pStyle w:val="Heading2"/>' + num(1)) + flow(B, 2175 + i * 3 + k, 1, [2, 3]); }); body += B.para('Détail', '<w:pStyle w:val="Heading3"/>' + num(2)) + flow(B, 2180 + i, 1, [2, 3]); });
    return { body, styles: styles({ after: 100 }), numbering, sect: SECT() };
  });
  add('l18-liens-et-signets', 'inventaire', 'Lien externe, lien interne vers un signet, renvoi (REF), signet sur un titre', () => {
    const B = brick(); const rand = rngOf(218);
    const link = `<w:hyperlink r:id="rIdLink1"><w:r><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr><w:t>https://www.example.org/page</w:t></w:r></w:hyperlink>`;
    const inner = `<w:hyperlink w:anchor="cible"><w:r><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr><w:t>aller à la cible</w:t></w:r></w:hyperlink>`;
    const body = B.p(B.r('Voir ') + link + B.r(' ou bien ') + inner + B.r('. ' + sentence(rand, 4, 8))) + flow(B, 2181, 3) + '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:bookmarkStart w:id="1" w:name="cible"/><w:r><w:t>La cible</w:t></w:r><w:bookmarkEnd w:id="1"/></w:p>'
      + B.p(B.r('Rappel : voir « ') + B.fld('REF cible \\h', 'La cible') + B.r(' » plus haut.')) + flow(B, 2182, 3);
    return { body, styles: styles({ after: 120 }), docRels: [{ id: 'rIdLink1', type: 'hyperlink', target: 'https://www.example.org/page', external: true }], sect: SECT() };
  });
  add('l22-tabulations-decimales', 'inventaire', 'Tabulations décimales et barre (tableau de montants sans tableau)', () => {
    const B = brick(); const tabs = '<w:tabs><w:tab w:val="decimal" w:pos="5103"/><w:tab w:val="bar" w:pos="9000"/><w:tab w:val="decimal" w:pos="8222"/></w:tabs>';
    const amounts = [['Fournitures', '1250.50', '98.5'], ['Déplacements', '12480.00', '1204.25'], ['Prestations', '3.75', '14000.00'], ['Frais de gestion', '999.99', '7.05']];
    return { body: flow(B, 2221, 2) + B.p(B.r('Poste') + B.tab + B.r('Prévu') + B.tab + B.r('Réalisé'), `${tabs}<w:spacing w:after="60"/>`, '') + amounts.map(([a, b, c]) => B.p(B.r(a) + B.tab + B.r(b) + B.tab + B.r(c), `${tabs}<w:spacing w:after="60"/>`)).join('') + flow(B, 2222, 3), styles: styles({ after: 120 }), sect: SECT() };
  });
  add('l25-lettrine', 'inventaire', 'Lettrine de trois lignes en tête de paragraphe', () => {
    const B = brick(); const rand = rngOf(225);
    const drop = B.p(B.r('L', '<w:sz w:val="72"/>'), '<w:framePr w:dropCap="drop" w:lines="3" w:wrap="around" w:vAnchor="text" w:hAnchor="text"/><w:spacing w:after="0" w:line="720" w:lineRule="exact"/>');
    return { body: flow(B, 2251, 1) + drop + B.p(B.r('a convention précise les modalités de reversement. ' + paragraphText(rand, 4)), '<w:jc w:val="both"/>') + flow(B, 2252, 4), styles: styles({ after: 120 }), sect: SECT() };
  });
  add('l29-en-tete-different-par-section', 'inventaire', 'Deux sections : chacune son en-tête, la seconde avec une première page différente', () => {
    const B = brick();
    const first = SECT({ refs: refs(true, false) });
    const secondRefs = '<w:headerReference w:type="default" r:id="rIdH2"/><w:headerReference w:type="first" r:id="rIdH3"/><w:titlePg/>';
    return { body: flow(B, 2291, 6) + `<w:p><w:pPr>${first}</w:pPr></w:p>` + flow(B, 2292, 12), styles: styles({ after: 100 }), headers: { 1: B.p(B.r('PREMIÈRE PARTIE'), '<w:jc w:val="right"/>'), 2: B.p(B.r('SECONDE PARTIE'), '<w:jc w:val="right"/>'), 3: B.p(B.r('OUVERTURE DE LA SECONDE PARTIE'), '<w:jc w:val="center"/>') }, sect: SECT({ refs: secondRefs }) };
  });

  // ============================================================================================================================================================================================
  // M. Suite de l'inventaire (11/12, lot 31) : ce que les documents de bureau réels font encore et que le banc ne regardait pas - styles de tableau à mise en forme conditionnelle, tableaux ajustés au contenu,
  // longs documents de 8 à 10 pages (la dérive des coupures s'y accumule), zones de texte et formes, contrôles de contenu, colonnes avec filet, bordures de cases mêlées, héritage des styles (basedOn, bascules),
  // images rognées / tournées / dans une case, listes dans des cases de tableau, espacement automatique, petites images dans le fil du texte.
  // ============================================================================================================================================================================================
  const GRID = (sides = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'], color = '4F81BD', sz = 4) => `<w:tblBorders>${sides.map(s => `<w:${s} w:val="single" w:sz="${sz}" w:space="0" w:color="${color}"/>`).join('')}</w:tblBorders>`;
  add('l30-style-de-tableau-conditionnel', 'inventaire', 'Tableau à style de Word : ligne de titre, bandes de lignes, première colonne, ligne de total (tblStylePr)', () => {
    const B = brick(); const rand = rngOf(230);
    const style = '<w:style w:type="table" w:styleId="GrilleBleue"><w:name w:val="Grille bleue"/><w:basedOn w:val="TableNormal"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:tblPr><w:tblStyleRowBandSize w:val="1"/>' + GRID() + '</w:tblPr>'
      + '<w:tblStylePr w:type="firstRow"><w:rPr><w:b/><w:color w:val="FFFFFF"/></w:rPr><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="4F81BD"/></w:tcPr></w:tblStylePr>'
      + '<w:tblStylePr w:type="lastRow"><w:rPr><w:b/></w:rPr><w:tcPr><w:tcBorders><w:top w:val="single" w:sz="8" w:space="0" w:color="4F81BD"/></w:tcBorders></w:tcPr></w:tblStylePr>'
      + '<w:tblStylePr w:type="firstCol"><w:rPr><w:b/></w:rPr></w:tblStylePr>'
      + '<w:tblStylePr w:type="band1Horz"><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="DCE6F1"/></w:tcPr></w:tblStylePr></w:style>';
    const w = [2400, 2200, 2200, 2272];
    const row = (cells) => B.tr(cells.map((t, j) => B.tc(B.para(t, j > 0 ? '<w:jc w:val="right"/>' : ''), `<w:tcW w:w="${w[j]}" w:type="dxa"/>`)));
    const rows = [row(['Poste', '2022', '2023', '2024']), row(['Personnel', '120 000', '128 400', '131 000']), row(['Fonctionnement', '45 300', '47 250', '52 800']), row(['Investissement', '18 000', '22 500', '19 400']), row(['Total', '183 300', '198 150', '203 200'])];
    return { body: flow(B, 2301, 2) + B.tbl(rows, { grid: w, style: 'GrilleBleue', tblPr: '<w:tblW w:w="9072" w:type="dxa"/><w:tblLook w:val="04E0" w:firstRow="1" w:lastRow="1" w:firstColumn="1" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/>' }) + flow(B, 2302, 3), styles: styles({ after: 120, extra: style }), sect: SECT() };
  });
  add('l31-tableau-ajuste-au-contenu', 'inventaire', 'Tableau « ajusté au contenu » (largeur automatique, colonnes selon le texte) à côté d\'un tableau à largeur fixe', () => {
    const B = brick(); const rand = rngOf(231);
    const w = [1100, 4700, 2100, 1172];
    const cell = (t, j, extra = '') => B.tc(B.para(t), `<w:tcW w:w="${w[j]}" w:type="dxa"/>${extra}`);
    const rows = [B.tr(['N°', 'Désignation de l\'opération financée', 'Montant', 'État'].map((t, j) => cell(t, j, '<w:shd w:val="clear" w:color="auto" w:fill="D9D9D9"/>')))]
      .concat(Array.from({ length: 6 }, (_, i) => B.tr([String(i + 1), sentence(rand, 4, 11), String(10000 + i * 3750) + ' €', ['payé', 'engagé', 'prévu'][i % 3]].map((t, j) => cell(t, j)))));
    return { body: flow(B, 2311, 2) + B.tbl(rows, { grid: w, style: 'TableGrid', tblPr: '<w:tblW w:w="0" w:type="auto"/><w:tblLayout w:type="autofit"/>' }) + flow(B, 2312, 2) + B.tbl(rows.slice(0, 4), { grid: w, style: 'TableGrid', tblPr: '<w:tblW w:w="9072" w:type="dxa"/><w:tblLayout w:type="fixed"/>' }) + flow(B, 2313, 2), styles: styles({ after: 100 }), sect: SECT() };
  });
  // Un long document : ce que fait un rapport de huit à dix pages (titres, textes, listes, tableaux) ; les coupures s'y décalent d'une ligne par page quand une mesure est fausse.
  const longDocument = (B, seed, { tables = true, lists = true, jc = '' } = {}) => {
    const rand = rngOf(seed); let body = B.para('Rapport d\'activité annuel', '<w:pStyle w:val="Title"/>');
    for (let i = 1; i <= 6; i++) {
      body += B.para(`${i}. ${sentence(rand, 2, 4).replace(/\.$/, '')}`, '<w:pStyle w:val="Heading1"/>');
      body += flow(B, seed + i * 10, 2, [3, 6], jc);
      body += B.para(`${i}.1 ${sentence(rand, 2, 3).replace(/\.$/, '')}`, '<w:pStyle w:val="Heading2"/>');
      body += flow(B, seed + i * 10 + 1, 2, [2, 5], jc);
      if (lists) for (let k = 0; k < 4; k++) body += item(B, sentence(rand, 6, 14), 1, k === 2 ? 1 : 0, '<w:spacing w:after="60"/>');
      if (tables) {
        const w = [3000, 3036, 3036];
        body += B.para('Tableau ' + i + ' : répartition', '<w:keepNext/><w:spacing w:before="160" w:after="60"/>', '<w:b/>');
        body += B.tbl(Array.from({ length: 4 }, () => B.tr(w.map(x => B.tc(B.para(sentence(rand, 2, 5)), `<w:tcW w:w="${x}" w:type="dxa"/>`)))), { grid: w, style: 'TableGrid', tblPr: '<w:tblW w:w="9072" w:type="dxa"/>' });
      }
      body += flow(B, seed + i * 10 + 2, 2, [3, 5], jc);
    }
    return body;
  };
  add('l32-long-rapport-calibri', 'inventaire', 'Long rapport (8 à 10 pages) : Calibri 11, titres 1 et 2, puces, tableaux, interligne 1,08', () => {
    const B = brick(); return { body: longDocument(B, 2320), styles: styles({ font: 'Calibri', size: 22, after: 160, line: 259 }), numbering: LISTS, sect: SECT() };
  });
  add('l33-long-document-times-justifie', 'inventaire', 'Long document justifié (8 à 10 pages) : Times 12, titres, puces, tableaux', () => {
    const B = brick(); return { body: longDocument(B, 2330, { jc: '<w:jc w:val="both"/>' }), styles: styles({ font: 'Times New Roman', size: 24, after: 120, line: 264 }), numbering: LISTS, sect: SECT({ top: 1134, bottom: 1134, left: 1304, right: 1304 }) };
  });
  add('l42-document-de-quarante-pages', 'inventaire', 'Document de 40 pages et plus : Calibri 11, quatre rapports de suite (titres, puces, tableaux, interligne 1,08), dérive des coupures sur la durée', () => {
    const B = brick();
    const body = [2420, 2421, 2422, 2423].map(seed => longDocument(B, seed)).join('');
    return { body, styles: styles({ font: 'Calibri', size: 22, after: 160, line: 259 }), numbering: LISTS, sect: SECT() };
  });
  add('l34-long-document-arial-sans-tableaux', 'inventaire', 'Long texte (8 pages) : Arial 10, titres, puces, sans tableau, interligne 1,15', () => {
    const B = brick(); return { body: longDocument(B, 2340, { tables: false }), styles: styles({ font: 'Arial', size: 20, after: 140, line: 276 }), numbering: LISTS, sect: SECT({ left: 1701, right: 1134 }) };
  });
  // Une forme DrawingML (`wps:wsp`) ancrée : rectangle, ligne ou zone de texte.
  const wsp = (B, { w, h, x = 0, y = 0, fromH = 'column', fromV = 'paragraph', fill = '', line = '', text = '', prst = 'rect', wrap = '<wp:wrapSquare wrapText="bothSides"/>', id = 1 }) =>
    '<w:r><mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice Requires="wps"><w:drawing><wp:anchor distT="0" distB="0" distL="114300" distR="114300" simplePos="0" relativeHeight="251659264" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/>'
    + `<wp:positionH relativeFrom="${fromH}"><wp:posOffset>${B.emu(x)}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="${fromV}"><wp:posOffset>${B.emu(y)}</wp:posOffset></wp:positionV>`
    + `<wp:extent cx="${B.emu(w)}" cy="${B.emu(h)}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>${wrap}<wp:docPr id="${id}" name="Forme ${id}"/><wp:cNvGraphicFramePr/><a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">`
    + `<wps:wsp xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:cNvSpPr${text ? ' txBox="1"' : ''}/><wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${B.emu(w)}" cy="${B.emu(h)}"/></a:xfrm><a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom>`
    + `${fill ? `<a:solidFill><a:srgbClr val="${fill}"/></a:solidFill>` : '<a:noFill/>'}<a:ln w="${line ? 12700 : 0}">${line ? `<a:solidFill><a:srgbClr val="${line}"/></a:solidFill>` : '<a:noFill/>'}</a:ln></wps:spPr>`
    + `${text ? `<wps:txbx><w:txbxContent>${text}</w:txbxContent></wps:txbx>` : ''}<wps:bodyPr rot="0" vert="horz" wrap="square" lIns="91440" tIns="45720" rIns="91440" bIns="45720" anchor="t"/></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></mc:Choice></mc:AlternateContent></w:r>`;
  add('l35-zone-de-texte-et-formes', 'inventaire', 'Zone de texte à droite (habillage carré), rectangle plein et trait entre deux paragraphes', () => {
    const B = brick();
    const box = wsp(B, { w: 170, h: 90, x: 283.5, y: 0, fill: 'FFF2CC', line: 'BF9000', text: B.para('À retenir', '<w:jc w:val="center"/>', '<w:b/>') + B.para('Date limite de dépôt : 30 septembre.') });
    const rect = wsp(B, { w: 120, h: 40, x: 0, y: 6, fill: '1F4E79', wrap: '<wp:wrapTopAndBottom/>', id: 2 });
    const rule = wsp(B, { w: 400, h: 0, x: 0, y: 0, line: '7F7F7F', prst: 'line', wrap: '<wp:wrapTopAndBottom/>', id: 3 });
    return { body: B.p(box + B.r(sentence(rngOf(235), 40, 50))) + flow(B, 2351, 2) + B.p(rect + B.r('Un rectangle plein bleu précède ce paragraphe.')) + flow(B, 2352, 2) + B.p(rule + B.r('Un trait gris suit ce paragraphe.')) + flow(B, 2353, 3), styles: styles({ after: 120 }), sect: SECT() };
  });
  add('l36-controles-de-contenu', 'inventaire', 'Contrôles de contenu : liste déroulante, date, texte avec indication, case à cocher (sdt) en ligne et en bloc', () => {
    const B = brick(); const W14 = 'http://schemas.microsoft.com/office/word/2010/wordml';
    const ph = (t) => `<w:r><w:rPr><w:color w:val="808080"/></w:rPr><w:t>${t}</w:t></w:r>`;
    const inline = (pr, content) => `<w:sdt><w:sdtPr>${pr}</w:sdtPr><w:sdtContent>${content}</w:sdtContent></w:sdt>`;
    const drop = inline('<w:alias w:val="Service"/><w:dropDownList><w:listItem w:displayText="Direction" w:value="d"/><w:listItem w:displayText="Finances" w:value="f"/></w:dropDownList>', B.r('Finances'));
    const date = inline('<w:alias w:val="Date"/><w:showingPlcHdr/><w:date><w:dateFormat w:val="dd/MM/yyyy"/><w:lid w:val="fr-FR"/><w:storeMappedDataAs w:val="dateTime"/><w:calendar w:val="gregorian"/></w:date>', ph('Cliquez pour choisir une date.'));
    const text = inline('<w:alias w:val="Nom"/><w:showingPlcHdr/><w:text/>', ph('Cliquez pour saisir le nom.'));
    const check = (on) => inline(`<w14:checkbox xmlns:w14="${W14}"><w14:checked w14:val="${on ? 1 : 0}"/><w14:checkedState w14:val="2612" w14:font="MS Gothic"/><w14:uncheckedState w14:val="2610" w14:font="MS Gothic"/></w14:checkbox>`, `<w:r><w:rPr><w:rFonts w:ascii="MS Gothic" w:eastAsia="MS Gothic" w:hAnsi="MS Gothic"/></w:rPr><w:t>${on ? '☒' : '☐'}</w:t></w:r>`);
    const block = `<w:sdt><w:sdtPr><w:alias w:val="Bloc"/></w:sdtPr><w:sdtContent>${B.para('Un paragraphe dans un contrôle de bloc.', '<w:jc w:val="both"/>')}${B.para('Et un second paragraphe dans le même contrôle.')}</w:sdtContent></w:sdt>`;
    return { body: B.p(B.r('Service : ') + drop + B.r('   Date : ') + date + B.r('   Nom : ') + text) + B.p(check(true) + B.r(' accepté   ') + check(false) + B.r(' refusé')) + block + flow(B, 2361, 3), styles: styles({ after: 120 }), sect: SECT() };
  });
  add('l37-colonnes-avec-filet-et-largeurs-inegales', 'inventaire', 'Texte à une colonne, puis trois colonnes avec filet, puis deux colonnes inégales (3 cm / 9 cm), puis une colonne (sections continues)', () => {
    const B = brick(); const rand = rngOf(237);
    const one = SECT();
    const three = SECT({ cols: '<w:cols w:num="3" w:sep="1" w:space="425"/>', extra: '<w:type w:val="continuous"/>' });
    const two = SECT({ cols: '<w:cols w:num="2" w:space="567" w:equalWidth="0"><w:col w:w="2500" w:space="567"/><w:col w:w="6005"/></w:cols>', extra: '<w:type w:val="continuous"/>' });
    return { body: flow(B, 2371, 2) + `<w:p><w:pPr>${one}</w:pPr></w:p>` + flow(B, 2372, 4, [2, 4]) + `<w:p><w:pPr>${three}</w:pPr></w:p>` + flow(B, 2373, 4, [2, 4]) + `<w:p><w:pPr>${two}</w:pPr></w:p>` + flow(B, 2374, 3), styles: styles({ after: 100 }), sect: SECT({ extra: '<w:type w:val="continuous"/>' }) };
  });
  add('l38-bordures-de-cases-melees', 'inventaire', 'Tableau aux bordures de cases mêlées : traits fins, moyens, couleurs, cases sans trait, fonds', () => {
    const B = brick(); const w = [2268, 2268, 2268, 2268];
    const bd = (sides, sz, color) => B.cellBorders(sides, sz, color);
    const c = (t, extra) => B.tc(B.para(t), `<w:tcW w:w="2268" w:type="dxa"/>${extra}`);
    const rows = [
      B.tr([c('Fin noir', bd(['top', 'left', 'bottom', 'right'], 4, 'auto')), c('Moyen rouge', bd(['top', 'left', 'bottom', 'right'], 12, 'C00000')), c('Bleu bas', bd(['bottom'], 8, '0070C0')), c('Sans trait', '')]),
      B.tr([c('Haut vert', bd(['top'], 16, '00B050')), c('Gauche et droite', bd(['left', 'right'], 8, '7030A0')), c('Fond jaune', bd(['top', 'left', 'bottom', 'right'], 4, '7F7F7F') + '<w:shd w:val="clear" w:color="auto" w:fill="FFFF99"/>'), c('Fond gris', '<w:shd w:val="clear" w:color="auto" w:fill="D9D9D9"/>')]),
      B.tr([c(sentence(rngOf(238), 6, 9), bd(['bottom'], 4, 'auto')), c('', bd(['bottom'], 4, 'auto')), c('Orange', bd(['top', 'left', 'bottom', 'right'], 24, 'ED7D31')), c('Fin', bd(['top', 'left', 'bottom', 'right'], 2, 'auto'))]),
    ];
    return { body: flow(B, 2381, 2) + B.tbl(rows, { grid: w, tblPr: '<w:tblW w:w="9072" w:type="dxa"/>' }) + flow(B, 2382, 3), styles: styles({ after: 120 }), sect: SECT() };
  });
  add('l39-heritage-des-styles', 'inventaire', 'Styles hérités (basedOn en chaîne), style de caractère, bascule italique style + style de caractère, mise en forme directe par-dessus', () => {
    const B = brick(); const rand = rngOf(239);
    const extra = '<w:style w:type="paragraph" w:styleId="Corps"><w:name w:val="Corps"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/><w:jc w:val="both"/></w:pPr></w:style>'
      + '<w:style w:type="paragraph" w:styleId="CorpsRetrait"><w:name w:val="Corps retrait"/><w:basedOn w:val="Corps"/><w:pPr><w:ind w:left="567" w:firstLine="284"/></w:pPr></w:style>'
      + '<w:style w:type="paragraph" w:styleId="Citation"><w:name w:val="Citation"/><w:basedOn w:val="CorpsRetrait"/><w:next w:val="Corps"/><w:pPr><w:pBdr><w:left w:val="single" w:sz="12" w:space="8" w:color="7F7F7F"/></w:pBdr><w:ind w:left="851" w:right="567" w:firstLine="0"/></w:pPr><w:rPr><w:i/><w:color w:val="404040"/></w:rPr></w:style>'
      + '<w:style w:type="character" w:styleId="Accent"><w:name w:val="Accent"/><w:rPr><w:b/><w:color w:val="C00000"/></w:rPr></w:style>'
      + '<w:style w:type="character" w:styleId="Emphase"><w:name w:val="Emphase"/><w:rPr><w:i/></w:rPr></w:style>';
    const mixed = (style, t) => B.p(B.r(sentence(rand, 4, 8) + ' ') + `<w:r><w:rPr><w:rStyle w:val="Accent"/></w:rPr><w:t xml:space="preserve">${t}</w:t></w:r>` + B.r(' ' + sentence(rand, 4, 8) + ' ') + `<w:r><w:rPr><w:rStyle w:val="Emphase"/></w:rPr><w:t xml:space="preserve">${t.toLowerCase()}</w:t></w:r>` + B.r(' ' + sentence(rand, 6, 12)), `<w:pStyle w:val="${style}"/>`);
    return { body: B.para('Héritage des styles', '<w:pStyle w:val="Heading1"/>') + mixed('Corps', 'Mot accentué') + mixed('CorpsRetrait', 'Retrait') + mixed('Citation', 'Citation') + B.para(sentence(rand, 14, 20), '<w:pStyle w:val="Citation"/><w:ind w:left="1134"/><w:jc w:val="right"/>', '<w:i w:val="0"/>') + mixed('Corps', 'Fin'), styles: styles({ after: 0, extra }), sect: SECT() };
  });
  add('l40-images-rognee-tournee-en-case', 'inventaire', 'Images : rognée (srcRect), tournée de 15°, retournée, dans la case d\'un tableau, petite image dans le fil du texte', () => {
    const B = brick(); const rand = rngOf(240);
    const crop = '<a:srcRect l="15000" t="20000" r="15000" b="0"/>';
    const cell = (inner, w) => B.tc(inner, `<w:tcW w:w="${w}" w:type="dxa"/>`);
    const table = B.tbl([B.tr([cell(B.p(B.F.drawing({ rid: 'rIdImg1', w: 120, h: 70 })) + B.para('Légende de l\'image en case'), 4536), cell(B.para(sentence(rand, 12, 18)), 4536)])], { grid: [4536, 4536], style: 'TableGrid', tblPr: '<w:tblW w:w="9072" w:type="dxa"/>' });
    return { body: B.p(B.F.drawing({ rid: 'rIdImg1', w: 200, h: 100, crop }), '<w:jc w:val="center"/><w:spacing w:before="120" w:after="120"/>')
      + flow(B, 2401, 1) + B.p(B.F.drawing({ rid: 'rIdImg1', w: 160, h: 80, rot: 900000 }), '<w:jc w:val="center"/><w:spacing w:before="240" w:after="240"/>') + flow(B, 2402, 1)
      + B.p(B.F.drawing({ rid: 'rIdImg1', w: 120, h: 60, flip: ' flipH="1"' }), '<w:spacing w:after="120"/>') + table
      + B.p(B.r('Une petite image ') + B.F.drawing({ rid: 'rIdImg2', w: 14, h: 14 }) + B.r(' dans le fil du texte, comme une icône ') + B.F.drawing({ rid: 'rIdImg2', w: 14, h: 14 }) + B.r(' répétée : ' + sentence(rand, 14, 20)), '<w:spacing w:before="160"/>') + flow(B, 2403, 3),
    styles: styles({ after: 120 }), media: { 'image1.png': B.logo('IMG', 480, 240, '#ED7D31'), 'image2.png': B.logo('i', 56, 56, '#0070C0') }, docRels: [B.F.IMAGE_REL('rIdImg1', 'image1.png'), B.F.IMAGE_REL('rIdImg2', 'image2.png')], sect: SECT() };
  });
  add('l41-listes-dans-un-tableau-et-espacement-automatique', 'inventaire', 'Listes à puces et numérotées dans les cases d\'un tableau ; espaces automatiques (beforeAutospacing) et en lignes (beforeLines)', () => {
    const B = brick(); const rand = rngOf(241); const w = [4536, 4536];
    const cell = (inner) => B.tc(inner, '<w:tcW w:w="4536" w:type="dxa"/>');
    const rows = [B.tr([cell(B.para('Objectifs', '', '<w:b/>') + [0, 1, 2].map(i => item(B, sentence(rand, 4, 9), 1, 0, '<w:spacing w:after="40"/>')).join('')), cell(B.para('Étapes', '', '<w:b/>') + [0, 1, 2, 3].map(i => item(B, sentence(rand, 3, 7), 2, i === 2 ? 1 : 0, '<w:spacing w:after="40"/>')).join(''))])];
    return { body: flow(B, 2411, 1) + B.tbl(rows, { grid: w, style: 'TableGrid', tblPr: '<w:tblW w:w="9072" w:type="dxa"/>' })
      + B.para('Espacement automatique de part et d\'autre', '<w:spacing w:beforeAutospacing="1" w:afterAutospacing="1"/>') + B.para(sentence(rand, 8, 12), '<w:spacing w:beforeAutospacing="1" w:afterAutospacing="1"/>')
      + B.para('Une ligne avant et une ligne après', '<w:spacing w:before="0" w:beforeLines="100" w:after="0" w:afterLines="100"/>') + flow(B, 2412, 3), styles: styles({ after: 80 }), numbering: LISTS, sect: SECT() };
  });

  window.WordBench = {
    models,
    sentence, paragraphText, rngOf,
    // Le paquet du modèle `id`, en base64.
    async write(id) {
      const F = window.DocxFixtures;
      const model = models.find(m => m.id === id);
      const options = model.build(F);
      // Tout fichier que Word écrit depuis 2013 porte le mode de compatibilité 15 (justification qui resserre les espaces, espace entre deux paragraphes = le plus grand des deux, etc.) : sans lui, LibreOffice rend
      // un fichier « d'avant 2013 », que personne n'ouvre, et le ré-export de l'éditeur (qui écrit ce mode) ne se compare à rien. Un modèle peut poser ses propres réglages (`settings`) : le mode est ajouté s'il n'y est pas.
      if (!/compatibilityMode/.test(options.settings || '')) options.settings = (options.settings || '') + '<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat>';
      // Les relations d'une zone (image d'en-tête) : ajoutées au paquet par `parts`.
      const headerRels = options.headerRels; delete options.headerRels;
      const buffer = await F.docx(options);
      // Le paquet de DocxFixtures est le plus court que l'import lise ; LibreOffice (et Word) veulent en plus les types de contenu de chaque partie.
      const zip = await JSZip.loadAsync(buffer);
      if (headerRels && headerRels.length) Object.keys(options.headers || { 1: '' }).forEach(name => zip.file('word/_rels/header' + name + '.xml.rels', F.rels(headerRels)));
      const MAIN = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
      const kind = { document: 'document.main', styles: 'styles', numbering: 'numbering', settings: 'settings', footnotes: 'footnotes', endnotes: 'endnotes', comments: 'comments' };
      const overrides = [];
      zip.forEach((name) => {
        let m = /^word\/(document|styles|numbering|settings|footnotes|endnotes|comments)\.xml$/.exec(name);
        if (m) overrides.push(`<Override PartName="/${name}" ContentType="${MAIN}${kind[m[1]]}+xml"/>`);
        m = /^word\/(header|footer)\d+\.xml$/.exec(name);
        if (m) overrides.push(`<Override PartName="/${name}" ContentType="${MAIN}${m[1]}+xml"/>`);
      });
      zip.file('[Content_Types].xml', `${F.HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>${overrides.join('')}</Types>`);
      const out = await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
      const bytes = new Uint8Array(out);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      return btoa(binary);
    },
  };
})();
