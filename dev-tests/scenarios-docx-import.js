// Suite "docxImport" - l'IMPORT Word (js/docx-import.js) : un fichier .docx devient le HTML d'un NOUVEAU document (demande du 07/11 : « tous les éléments possibles qui peuvent correspondre aux fonctions déjà
// développées, dire à la personne à la fin ce qui n'a pas pu être pris, au plus près du Word, mise en page originale respectée »), lu ici dans le VRAI éditeur quand le cas le demande (Editor.setHTML puis
// Editor.getHTML : ce qu'il garde est ce que la personne voit).
//
// Les fichiers de l'essai sont ÉCRITS ICI, partie par partie (un paquet OPC : JSZip, du XML comme Word l'écrit : document, styles, numérotation, relations, notes, en-têtes, images) : chaque cas dit ce que son
// fichier contient et ce que l'import doit en faire, sans fichier binaire dans le dépôt. Ce que les cas vérifient :
//  - le fichier : un fichier refusé (pas un zip, un ancien .doc, un zip sans document, un document vide) avec son code d'erreur ; la page (A4, Lettre en paysage, format libre, marges) ;
//  - le texte : gras, italique, souligné et sa sorte, barré, exposant, indice, couleur, surlignage, taille, police (remplacée par la plus proche et comptée), espacement, petites capitales, majuscules ; les séries
//    de caractères voisines de même aspect ne font qu'une ; l'héritage (valeurs par défaut, style, style de caractère, réglage direct) ;
//  - les paragraphes : alignement (et sens de droite à gauche), interligne, espaces avant et après, retraits, titres « Titre 1 » à « Titre 6 », citation, saut de page, tabulation, retour à la ligne ;
//  - les listes : puces (rond, rond creux, carré, signe choisi) et numéros (chiffres, lettres, romains) emboîtés, recommencées, continuées ; les numérotations que l'éditeur n'a pas sont comptées ;
//  - les tableaux : colonnes, fusions horizontales et verticales, fonds, traits (cases, tableau, style de tableau et ses bandes), hauteurs, alignement vertical, tableau dans un tableau mis à plat ;
//  - les images (en ligne, flottante posée dans le texte et comptée, format illisible compté), les liens (sûrs seulement), les notes de bas de page et de fin, les champs (numéro de page, champ de fusion devenu
//    variable, champs figés comptés), les en-têtes et pieds de page (première page différente) ;
//  - le rapport : chaque genre de perte compté une fois à sa place, « rien à dire » quand tout arrive, l'ordre de DocxImport.REPORT_KEYS, les lignes dans les deux langues ;
//  - l'aller-retour : un Word écrit par l'export de l'éditeur (js/docx-export.js) puis importé redonne le même texte et la même structure.
(function () {
  const cases = [];
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const result = bad => ({ pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' });
  const add = (id, description, run) => cases.push({ id, description, run });
  const near = (a, b, tolerance = 0.6) => typeof a === 'number' && Math.abs(a - b) <= tolerance;
  // Une série de contrôles : `expect(label, condition, detail)`, les écarts sont dits un par un.
  const checker = () => {
    const bad = [];
    return { bad, expect: (label, condition, detail) => { if (!condition) bad.push(label + (detail === undefined ? '' : ' : ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)))); } };
  };
  const failure = async (fn) => { try { await fn(); return null; } catch (e) { return e; } };
  const ready = () => ExportEngines.ensure('docxImport');
  const dom = html => new DOMParser().parseFromString('<body>' + html, 'text/html').body;

  // --- Le paquet : ce que Word écrit, en plus court ---------------------------------------------------------------------------------------------------------------------------
  const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const WP_NS = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
  const A_NS = 'http://schemas.openxmlformats.org/drawingml/2006/main';
  const PIC_NS = 'http://schemas.openxmlformats.org/drawingml/2006/picture';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  const NS = `xmlns:w="${W_NS}" xmlns:r="${R_NS}" xmlns:wp="${WP_NS}" xmlns:a="${A_NS}" xmlns:pic="${PIC_NS}" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"`;
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const esc = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const rels = list => `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(r => `<Relationship Id="${r.id}" Type="${REL}${r.type}" Target="${esc(r.target)}"${r.external ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`;
  // Les styles d'un document ordinaire : Calibri 11 pt, 8 pt après chaque paragraphe, interligne 1,08 ; « Titre 1 » à « Titre 3 », « Titre », « Citation », « Paragraphe de liste », « Grille du tableau ».
  const STYLES = ({ extra = '', defaults = '' } = {}) => `${HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="fr-FR"/></w:rPr></w:rPrDefault>`
    + `<w:pPrDefault><w:pPr>${defaults || '<w:spacing w:after="160" w:line="259" w:lineRule="auto"/>'}</w:pPr></w:pPrDefault></w:docDefaults>`
    + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>'
    + '<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/></w:style>'
    + '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>'
    + '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="0"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:rFonts w:ascii="Calibri Light" w:hAnsi="Calibri Light"/><w:color w:val="2F5496"/><w:sz w:val="32"/></w:rPr></w:style>'
    + '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style>'
    + '<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:sz w:val="24"/></w:rPr></w:style>'
    + '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:jc w:val="center"/></w:pPr><w:rPr><w:sz w:val="56"/></w:rPr></w:style>'
    + '<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:rPr><w:i/></w:rPr></w:style>'
    + '<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="720"/></w:pPr></w:style>'
    + '<w:style w:type="character" w:styleId="Strong"><w:name w:val="Strong"/><w:rPr><w:b/></w:rPr></w:style>'
    + '<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style>'
    + '<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:tblPr><w:tblBorders>'
    + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`).join('') + '</w:tblBorders></w:tblPr></w:style>'
    + `${extra}</w:styles>`;
  const SECT_A4 = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>';
  // Le fichier : `body` (le XML du corps), `sect` (la dernière section), `styles`, `numbering` (le XML de numbering.xml), `settings`, `footnotes` et `endnotes` (le XML des notes), `headers` et `footers`
  // ({ nom: XML }), `media` ({ nom: base64 }), `docRels` (relations du document en plus), `parts` (d'autres parties), `comments`.
  async function docx({ body = '<w:p><w:r><w:t>Bonjour</w:t></w:r></w:p>', sect = SECT_A4, styles = STYLES(), numbering = '', settings = '', footnotes = '', endnotes = '', headers = {}, footers = {}, media = {}, docRels = [], parts = {}, comments = '' } = {}) {
    await ExportCommon.ensureJsZipLoaded();
    const zip = new JSZip();
    const put = (name, text) => zip.file(name, text);
    put('[Content_Types].xml', `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/></Types>`);
    put('_rels/.rels', rels([{ id: 'rId1', type: 'officeDocument', target: 'word/document.xml' }]));
    put('word/document.xml', `${HEAD}<w:document ${NS}><w:body>${body}${sect}</w:body></w:document>`);
    const list = [{ id: 'rId1', type: 'styles', target: 'styles.xml' }];
    put('word/styles.xml', styles);
    if (numbering) { list.push({ id: 'rId2', type: 'numbering', target: 'numbering.xml' }); put('word/numbering.xml', `${HEAD}<w:numbering ${NS}>${numbering}</w:numbering>`); }
    if (settings) { list.push({ id: 'rId3', type: 'settings', target: 'settings.xml' }); put('word/settings.xml', `${HEAD}<w:settings ${NS}>${settings}</w:settings>`); }
    if (footnotes) { list.push({ id: 'rId4', type: 'footnotes', target: 'footnotes.xml' }); put('word/footnotes.xml', `${HEAD}<w:footnotes ${NS}>${footnotes}</w:footnotes>`); }
    if (endnotes) { list.push({ id: 'rId5', type: 'endnotes', target: 'endnotes.xml' }); put('word/endnotes.xml', `${HEAD}<w:endnotes ${NS}>${endnotes}</w:endnotes>`); }
    if (comments) { list.push({ id: 'rId6', type: 'comments', target: 'comments.xml' }); put('word/comments.xml', `${HEAD}<w:comments ${NS}>${comments}</w:comments>`); }
    Object.keys(headers).forEach((name) => { list.push({ id: 'rIdH' + name, type: 'header', target: `header${name}.xml` }); put(`word/header${name}.xml`, `${HEAD}<w:hdr ${NS}>${headers[name]}</w:hdr>`); });
    Object.keys(footers).forEach((name) => { list.push({ id: 'rIdF' + name, type: 'footer', target: `footer${name}.xml` }); put(`word/footer${name}.xml`, `${HEAD}<w:ftr ${NS}>${footers[name]}</w:ftr>`); });
    Object.keys(media).forEach(name => zip.file('word/media/' + name, media[name], { base64: true }));
    put('word/_rels/document.xml.rels', rels(list.concat(docRels)));
    Object.keys(parts).forEach(name => put(name, parts[name]));
    return zip.generateAsync({ type: 'arraybuffer' });
  }
  // Les briques d'un corps.
  const t = text => `<w:t xml:space="preserve">${esc(text)}</w:t>`;
  const r = (text, rPr = '') => `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}${t(text)}</w:r>`;
  const p = (content, pPr = '') => `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${typeof content === 'string' && !/^</.test(content) ? r(content) : content}</w:p>`;
  const pStyle = id => `<w:pStyle w:val="${id}"/>`;
  const numPr = (id, level = 0) => `<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${id}"/></w:numPr>`;
  const tc = (content, tcPr = '') => `<w:tc>${tcPr ? `<w:tcPr>${tcPr}</w:tcPr>` : ''}${content}</w:tc>`;
  const tr = (cells, trPr = '') => `<w:tr>${trPr ? `<w:trPr>${trPr}</w:trPr>` : ''}${cells.join('')}</w:tr>`;
  const tbl = (rows, { grid = [2000, 2000], style = '', tblPr = '' } = {}) => `<w:tbl><w:tblPr>${style ? `<w:tblStyle w:val="${style}"/>` : ''}${tblPr}</w:tblPr><w:tblGrid>${grid.map(g => `<w:gridCol w:w="${g}"/>`).join('')}</w:tblGrid>${rows.join('')}</w:tbl>`;
  // Une liste de Word : `abstract` { niveaux }, `num`.
  const lvl = (level, fmt, text, extra = '') => `<w:lvl w:ilvl="${level}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${esc(text)}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (level + 1)}" w:hanging="360"/></w:pPr>${extra}</w:lvl>`;
  const BULLETS = '<w:abstractNum w:abstractNumId="0">' + [lvl(0, 'bullet', '', '<w:rPr><w:rFonts w:ascii="Symbol" w:hAnsi="Symbol" w:hint="default"/></w:rPr>'), lvl(1, 'bullet', 'o', '<w:rPr><w:rFonts w:ascii="Courier New" w:hAnsi="Courier New"/></w:rPr>'), lvl(2, 'bullet', '', '<w:rPr><w:rFonts w:ascii="Wingdings" w:hAnsi="Wingdings"/></w:rPr>')].join('') + '</w:abstractNum>';
  const DECIMALS = '<w:abstractNum w:abstractNumId="1">' + [lvl(0, 'decimal', '%1.'), lvl(1, 'lowerLetter', '%2)'), lvl(2, 'lowerRoman', '%3.')].join('') + '</w:abstractNum>';
  const NUMBERING = BULLETS + DECIMALS + '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>';

  // Une image de l'essai : `w` x `h` points, peinte par `paint(g)` (canvas), en base64.
  const png = (w, h, paint) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    paint(canvas.getContext('2d'));
    return canvas.toDataURL('image/png').split(',')[1];
  };
  const RED_BLUE = () => png(20, 10, (g) => { g.fillStyle = '#ff0000'; g.fillRect(0, 0, 10, 10); g.fillStyle = '#0000ff'; g.fillRect(10, 0, 10, 10); });
  const emu = pt => Math.round(pt * 12700);
  const drawing = ({ rid = 'rIdImg1', w = 100, h = 50, anchor = false, descr = '', crop = '', rot = 0, flip = '', fx = '' } = {}) =>
    `<w:r><w:drawing><wp:${anchor ? 'anchor behindDoc="0"' : 'inline distT="0" distB="0" distL="0" distR="0"'}>${anchor ? '<wp:simplePos x="0" y="0"/>' : ''}<wp:extent cx="${emu(w)}" cy="${emu(h)}"/><wp:docPr id="1" name="Image" descr="${esc(descr)}"/><a:graphic><a:graphicData uri="${PIC_NS}">`
    + `<pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="i"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}">${fx}</a:blip>${crop}<a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm${rot ? ` rot="${rot}"` : ''}${flip}><a:off x="0" y="0"/><a:ext cx="${emu(w)}" cy="${emu(h)}"/></a:xfrm></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:${anchor ? 'anchor' : 'inline'}></w:drawing></w:r>`;
  const IMAGE_REL = (id, name) => ({ id, type: 'image', target: `media/${name}` });

  // Le fichier importé : `{ html, page, headerFooter, report }`.
  async function imported(options, importOptions) {
    await ready();
    return DocxImport.fromBuffer(await docx(options), importOptions);
  }
  const sectionOf = h => dom(h.html);
  const keysOf = report => report.map(item => item.key);
  const countOf = (report, key) => (report.find(item => item.key === key) || {}).n || 0;
  // L'éditeur réel : le HTML importé y est posé puis relu, ce que la personne voit.
  const inEditor = async (html) => {
    Editor.setHTML(html);
    await sleep(250);
    return Editor.getHTML();
  };

  // ============================================================================================================================================================================================
  // 1. Le fichier
  // ============================================================================================================================================================================================
  add('docxImport_a_refused_file_says_why', 'un fichier qui n\'est pas un Word est refusé avec son code : pas un zip (unreadable), un ancien .doc ou protégé (legacy), un zip sans document (unreadable), un document vide (empty), un fichier trop gros (tooBig)', async () => {
    await ready();
    const { bad, expect } = checker();
    const text = await failure(() => DocxImport.fromBuffer(new TextEncoder().encode('bonjour').buffer));
    expect('un texte n\'est pas un document Word : unreadable', text && text.code === 'unreadable', text && text.code);
    const old = new Uint8Array(16);
    old.set([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]);
    const legacy = await failure(() => DocxImport.fromBuffer(old.buffer));
    expect('un fichier .doc d\'avant 2007 (ou protégé par un mot de passe) : legacy', legacy && legacy.code === 'legacy', legacy && legacy.code);
    await ExportCommon.ensureJsZipLoaded();
    const empty = new JSZip();
    empty.file('hello.txt', 'x');
    const noDoc = await failure(async () => DocxImport.fromBuffer(await empty.generateAsync({ type: 'arraybuffer' })));
    expect('un zip sans document Word : unreadable', noDoc && noDoc.code === 'unreadable', noDoc && noDoc.code);
    const blank = await failure(async () => DocxImport.fromBuffer(await docx({ body: '' })));
    expect('un document sans aucun paragraphe : empty', blank && blank.code === 'empty', blank && blank.code);
    // Des paragraphes vides dont la marque est plus grande que le corps (14 pt : l'import leur garde une ligne à cette taille) ne font pas un document : toujours « vide ».
    const bigBlank = await failure(async () => DocxImport.fromBuffer(await docx({ body: '<w:p><w:pPr><w:rPr><w:sz w:val="28"/></w:rPr></w:pPr></w:p><w:p><w:pPr><w:rPr><w:sz w:val="36"/></w:rPr></w:pPr></w:p>' })));
    expect('des paragraphes vides à marque de 14 et 18 pt : empty', bigBlank && bigBlank.code === 'empty', bigBlank && bigBlank.code);
    const big = await failure(() => DocxImport.fromFile({ size: DocxImport.MAX_FILE_BYTES + 1, arrayBuffer: async () => new ArrayBuffer(0) }));
    expect('un fichier au delà du plafond : tooBig avec sa taille et son plafond', big && big.code === 'tooBig' && big.max === DocxImport.MAX_FILE_BYTES && big.size === DocxImport.MAX_FILE_BYTES + 1, big && [big.code, big.size, big.max]);
    return result(bad);
  });

  add('docxImport_the_page_of_the_file_is_the_page_of_the_editor', 'la page du fichier devient celle de l\'éditeur : A4 portrait et ses marges, Lettre en paysage (format libre), A3', async () => {
    const { bad, expect } = checker();
    const a4 = await imported({});
    expect('A4 portrait, marges de 2,5 cm (1417 twips = 24,99 mm)', a4.page.format === 'A4' && a4.page.orientation === 'portrait' && near(a4.page.top, 25, 0.1) && near(a4.page.left, 25, 0.1), a4.page);
    const letter = await imported({ sect: '<w:sectPr><w:pgSz w:w="15840" w:h="12240" w:orient="landscape"/><w:pgMar w:top="720" w:right="1080" w:bottom="720" w:left="1080"/></w:sectPr>' });
    expect('Lettre en paysage : sens paysage, format libre 215,9 x 279,4 mm (côté court d\'abord)', letter.page.orientation === 'landscape' && /^215\.9x279\.4$/.test(letter.page.format), letter.page);
    expect('marges de Lettre : 12,7 mm en haut et en bas, 19,05 à gauche et à droite', near(letter.page.top, 12.7, 0.1) && near(letter.page.right, 19.05, 0.1), letter.page);
    const a3 = await imported({ sect: '<w:sectPr><w:pgSz w:w="16838" w:h="23811"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>' });
    expect('A3 portrait', a3.page.format === 'A3' && a3.page.orientation === 'portrait', a3.page);
    return result(bad);
  });

  // ============================================================================================================================================================================================
  // 2. Le texte
  // ============================================================================================================================================================================================
  add('docxImport_character_marks_and_style_of_a_run', 'gras, italique, souligné (simple et double), barré, exposant, indice, couleur, surlignage, taille, police, espacement, petites capitales, majuscules : repris sur la série de caractères', async () => {
    const { bad, expect } = checker();
    const body = p(r('Gras', '<w:b/>') + r('Italique', '<w:i/>') + r('Sous', '<w:u w:val="single"/>') + r('Double', '<w:u w:val="double"/>') + r('Barre', '<w:strike/>') + r('Exp', '<w:vertAlign w:val="superscript"/>')
      + r('Ind', '<w:vertAlign w:val="subscript"/>') + r('Rouge', '<w:color w:val="FF0000"/>') + r('Jaune', '<w:highlight w:val="yellow"/>') + r('Grand', '<w:sz w:val="40"/>') + r('Georgia', '<w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/>')
      + r('Large', '<w:spacing w:val="40"/>') + r('Petites', '<w:smallCaps/>') + r('haut', '<w:caps/>') + r('Cache', '<w:vanish/>'));
    const out = await imported({ body });
    const root = sectionOf(out);
    const html = out.html;
    expect('gras : <strong>', /<strong>[^<]*(<span[^>]*>)?Gras/.test(html), html);
    expect('italique : <em>', /<em>(<span[^>]*>)?Italique/.test(html), html);
    expect('souligné simple : <u> sans style', /<u>(<span[^>]*>)?Sous/.test(html), html);
    expect('souligné double : <u style="text-decoration-style: double">', /<u style="text-decoration-style: double">(<span[^>]*>)?Double/.test(html), html);
    expect('barré : <s>', /<s>(<span[^>]*>)?Barre/.test(html), html);
    expect('exposant et indice : <sup> et <sub>', /<sup>(<span[^>]*>)?Exp/.test(html) && /<sub>(<span[^>]*>)?Ind/.test(html), html);
    expect('couleur rouge : color: #ff0000', /color: #ff0000[^>]*>Rouge/.test(html), html);
    expect('surlignage jaune : background-color: #ffff00', /background-color: #ffff00[^>]*>Jaune/.test(html), html);
    expect('taille 20 pt : font-size: 20pt', /font-size: 20pt[^>]*>Grand/.test(html), html);
    expect('police Georgia : font-family: Georgia', /font-family: Georgia[^>]*>Georgia/.test(html), html);
    expect('espacement de 2 pt', /letter-spacing: 2pt/.test(html), html);
    expect('petites capitales : font-variant: small-caps', /font-variant: small-caps[^>]*>Petites/.test(html), html);
    expect('majuscules : le texte est écrit en capitales', /HAUT/.test(html) && !/>haut</.test(html), html);
    expect('texte masqué : retiré et compté', !/Cache/.test(html) && countOf(out.report, 'hidden') === 1, out.report);
    expect('le texte courant est à la taille de Word (11 pt, pas celle de l\'éditeur 10,5) et en Calibri', /font-size: 11pt; font-family: Calibri/.test(html), html);
    return result(bad);
  });

  add('docxImport_a_variant_of_an_editor_font_is_not_reported', 'une variante d\'une police de l\'éditeur (Calibri Light, Times, Courier) prend la sienne sans rien dire ; une autre famille (Cambria, Aptos) est comptée une fois', async () => {
    const { bad, expect } = checker();
    const font = name => `<w:rFonts w:ascii="${name}" w:hAnsi="${name}"/>`;
    const quiet = await imported({ body: p(r('a', font('Calibri Light')) + r('b', font('Times')) + r('c', font('Courier')) + r('d', font('Helvetica'))) });
    expect('quatre variantes : aucune ligne au rapport', countOf(quiet.report, 'fonts') === 0, quiet.report);
    expect('Calibri Light devient Calibri, Times devient Times New Roman', /font-family: Calibri/.test(quiet.html) && /font-family: Times New Roman/.test(quiet.html), quiet.html);
    const loud = await imported({ body: p(r('a', font('Cambria')) + r('b', font('Aptos')) + r('c', font('Aptos'))) });
    expect('Cambria et Aptos : deux polices comptées (Aptos une seule fois)', countOf(loud.report, 'fonts') === 2, loud.report);
    return result(bad);
  });

  add('docxImport_marianne_and_the_free_fonts_keep_their_name', 'Marianne et les polices libres du catalogue (Open Sans, Lato...) gardent leur nom à l\'import Word (le PDF sait les écrire : fenêtre « Polices du document »), sans être comptées comme perdues, quelle que soit la casse du fichier ; Cambria et Aptos restent remplacées et comptées', async () => {
    const { bad, expect } = checker();
    const font = name => `<w:rFonts w:ascii="${name}" w:hAnsi="${name}"/>`;
    const kept = await imported({ body: p(r('Marianne', font('Marianne')) + r('Sans', font('open sans')) + r('Lato', font('Lato')) + r('Code', font('Fira Code'))) });
    expect('quatre polices gardées : aucune ligne au rapport', countOf(kept.report, 'fonts') === 0, kept.report);
    expect('Marianne garde son nom', /font-family: Marianne[^>]*>Marianne/.test(kept.html), kept.html);
    expect('« open sans » du fichier devient « Open Sans », comme dans la liste', /font-family: Open Sans[^>]*>Sans/.test(kept.html), kept.html);
    expect('Lato et Fira Code gardent leur nom (Fira Code : avant Courier New)', /font-family: Lato[^>]*>Lato/.test(kept.html) && /font-family: Fira Code[^>]*>Code/.test(kept.html) && !/Courier New/.test(kept.html), kept.html);
    const mixed = await imported({ body: p(r('a', font('Open Sans')) + r('b', font('Cambria')) + r('c', font('Aptos'))) });
    expect('une police de la liste gardée, Cambria et Aptos comptées : deux polices au rapport', countOf(mixed.report, 'fonts') === 2 && /font-family: Open Sans/.test(mixed.html) && /font-family: Times New Roman[^>]*>b/.test(mixed.html), { report: mixed.report, html: mixed.html });
    return result(bad);
  });

  add('docxImport_adjacent_runs_with_the_same_look_are_one', 'des séries de caractères voisines de même aspect ne font qu\'une (Word en coupe à chaque correction) ; un aspect différent les sépare', async () => {
    const { bad, expect } = checker();
    const out = await imported({ body: p(r('Bon') + r('jour ') + r('à ', '<w:b/>') + r('tous', '<w:b/>') + r('.')) });
    const spans = (out.html.match(/<span/g) || []).length;
    expect('trois séries (« Bonjour », « à tous » en gras, « . ») : trois <span>', spans === 3, out.html);
    expect('« Bonjour » d\'un seul tenant', /Bonjour </.test(out.html), out.html);
    expect('« à tous » d\'un seul tenant dans un seul <strong>', (out.html.match(/<strong>/g) || []).length === 1 && /à tous/.test(out.html), out.html);
    return result(bad);
  });

  add('docxImport_inheritance_defaults_style_character_style_direct', 'l\'héritage de Word : valeurs par défaut du document, style de paragraphe (et celui dont il hérite), style de caractère, réglage direct, chacun remplaçant celui d\'au-dessous', async () => {
    const { bad, expect } = checker();
    const styles = STYLES({
      extra: '<w:style w:type="paragraph" w:styleId="Base"><w:name w:val="Base"/><w:basedOn w:val="Normal"/><w:rPr><w:color w:val="00AA00"/><w:sz w:val="28"/></w:rPr></w:style>'
        + '<w:style w:type="paragraph" w:styleId="Child"><w:name w:val="Child"/><w:basedOn w:val="Base"/><w:rPr><w:sz w:val="36"/></w:rPr></w:style>',
    });
    const body = p(r('Enfant') + r('Fort', '<w:rStyle w:val="Strong"/>') + r('Direct', '<w:color w:val="0000FF"/><w:sz w:val="20"/>'), pStyle('Child'));
    const out = await imported({ body, styles });
    // Le texte à la taille de la marque du paragraphe la tient du paragraphe (`data-mark-size`, js/word-layout.js) : le style ne se répète pas sur lui.
    expect('taille 18 pt du style enfant (36 demi-points) portée par le paragraphe, couleur verte du style de base', /<p[^>]*data-mark-size="18"[^>]*><span[^>]*color: #00aa00[^>]*>Enfant/.test(out.html), out.html);
    expect('le style de caractère Strong ajoute le gras', /<strong>[^]*Fort/.test(out.html), out.html);
    expect('le réglage direct remplace couleur et taille : bleu, 10 pt', /font-size: 10pt[^>]*color: #0000ff[^>]*>Direct|color: #0000ff[^>]*font-size: 10pt[^>]*>Direct/.test(out.html), out.html);
    return result(bad);
  });

  add('docxImport_paragraph_alignment_spacing_and_indents', 'alignement (centré, droite, justifié), interligne, espaces avant et après, retrait à gauche, première ligne, retrait suspendu : repris comme « Paragraphe… » les règle', async () => {
    const { bad, expect } = checker();
    const body = p('Centré', '<w:jc w:val="center"/>') + p('Droite', '<w:jc w:val="right"/>') + p('Justifié', '<w:jc w:val="both"/>')
      + p('Réglé', '<w:spacing w:before="240" w:after="120" w:line="360" w:lineRule="auto"/><w:ind w:left="720" w:firstLine="360"/>')
      + p('Suspendu', '<w:ind w:left="720" w:hanging="360"/>') + p('Fixe', '<w:spacing w:line="480" w:lineRule="exact"/>');
    const out = await imported({ body });
    const ps = Array.from(sectionOf(out).querySelectorAll('p'));
    const style = n => ps[n].getAttribute('style') || '';
    expect('centré', /text-align: center/.test(style(0)), style(0));
    expect('à droite', /text-align: right/.test(style(1)), style(1));
    expect('justifié', /text-align: justify/.test(style(2)), style(2));
    expect('espace avant 12 pt, après 6 pt', ps[3].getAttribute('data-space-before') === '12' && ps[3].getAttribute('data-space-after') === '6', ps[3].outerHTML);
    // La ligne simple est celle de la police du paragraphe (Calibri dans ce fichier : 1,22 de la taille, js/word-layout.js), pas celle de Roboto.
    expect('interligne 1,5 : 1,5 fois la ligne simple de la police (Calibri 1,2207)', near(Number(ps[3].getAttribute('data-line-height')), 1.5 * WordLayout.naturalLineOf('Calibri'), 0.01), ps[3].outerHTML);
    expect('retrait à gauche de 36 pt, première ligne de 18 pt', ps[3].getAttribute('data-indent-left') === '36' && ps[3].getAttribute('data-indent-first') === '18', ps[3].outerHTML);
    expect('retrait suspendu : -18 pt', ps[4].getAttribute('data-indent-left') === '36' && ps[4].getAttribute('data-indent-first') === '-18', ps[4].outerHTML);
    expect('interligne exact de 24 pt sur du 11 pt : facteur 2,18', near(Number(ps[5].getAttribute('data-line-height')), 24 / 11, 0.02), ps[5].outerHTML);
    return result(bad);
  });

  add('docxImport_headings_quote_tab_break_and_page_break', 'titres 1 à 3 (taille de l\'éditeur oubliée quand elle est celle de Word), citation, tabulation, retour à la ligne, saut de page au milieu d\'un paragraphe', async () => {
    const { bad, expect } = checker();
    const body = p('Titre un', pStyle('Heading1')) + p('Titre deux', pStyle('Heading2')) + p('Titre trois', pStyle('Heading3')) + p('Citée', pStyle('Quote'))
      + p(r('Avant') + '<w:r><w:tab/></w:r>' + r('Après') + '<w:r><w:br/></w:r>' + r('Ligne') + '<w:r><w:br w:type="page"/></w:r>' + r('Page suivante'));
    const out = await imported({ body });
    const root = sectionOf(out);
    expect('trois titres h1, h2, h3', root.querySelectorAll('h1').length === 1 && root.querySelectorAll('h2').length === 1 && root.querySelectorAll('h3').length === 1, out.html);
    expect('le titre 1 garde la couleur de son style (2F5496) et sa taille de 16 pt (celle de l\'éditeur est 24)', /<h1[^>]*font-size: 16pt[^]*color: #2f5496/.test(out.html), out.html);
    expect('la citation est dans <blockquote>', !!root.querySelector('blockquote p'), out.html);
    expect('une tabulation (nœud-tabulation de l\'éditeur) et un retour à la ligne', !!root.querySelector('span.pp-tab') && /<br>/.test(out.html), out.html);
    expect('un saut de page entre « Ligne » et « Page suivante »', root.querySelectorAll('.page-break-marker').length === 1 && /Ligne[^]*page-break-marker[^]*Page suivante/.test(out.html), out.html);
    return result(bad);
  });

  // La puce de taille de la barre d'outils sous le curseur d'un fichier Word importé (retour du 14/12 : « la taille de police ne change pas selon le curseur », 10,5 pt sous un titre de plusieurs fois le corps) :
  // chaque bloc dit la taille qu'il a à l'écran. Le titre importé garde la taille de son style Word (`markSize`, 16 pt pour « Titre 1 » : ce que le texte ne dit pas lui-même), le paragraphe de la taille du corps
  // du fichier (11 pt) la sienne aussi, et un mot que Word a mis à 20 pt la sienne (une marque). Le DOM de l'éditeur est la mesure : la puce dit ce qu'il dessine.
  add('docxImport_the_toolbar_size_chip_follows_the_caret_in_a_word_file', 'un fichier Word importé (Titre 1 à 16 pt, Titre 2 à 13 pt en gras, corps à 11 pt, un mot à 20 pt) : la puce de taille de la barre dit, sous le curseur, la taille que le DOM de l\'éditeur dessine - titre, corps, mot plus grand - et change quand le curseur change de bloc', async () => {
    const { bad, expect } = checker();
    const body = p('Gouvernance et pilotage', pStyle('Heading1')) + p('Comité', pStyle('Heading2')) + p('Texte du corps') + p(r('Un ') + r('gros', '<w:sz w:val="40"/>') + r(' mot'));
    const out = await imported({ body });
    Editor.setHTML(out.html);
    await sleep(300);
    const ed = EditorCore.getEditor();
    const chip = () => document.getElementById('v2-size-chip-val').textContent;
    const seen = [];
    for (const [needle, shown] of [['Gouvernance', '16pt'], ['Comité', '13pt'], ['Texte du corps', '11pt'], ['gros', '20pt'], [' mot', '11pt']]) {
      let at = -1;
      ed.state.doc.descendants((node, pos) => { if (at < 0 && node.isText && node.text.includes(needle)) at = pos + node.text.indexOf(needle) + 1; });
      if (at < 0) { bad.push('texte introuvable : ' + needle); continue; }
      ed.commands.setTextSelection(at);
      MainToolbar.syncToolbarState();
      await sleep(60);
      const node = ed.view.domAtPos(at).node;
      const el = node.nodeType === 3 ? node.parentElement : node;
      const drawn = parseFloat(getComputedStyle(el).fontSize) * 72 / 96;
      seen.push(needle + ' ' + chip());
      expect('« ' + needle + ' » : la puce dit ' + shown, chip() === shown, chip() + ' | html : ' + out.html.slice(0, 400));
      expect('« ' + needle + ' » : la puce dit ce que le DOM dessine (' + drawn.toFixed(2) + ' pt)', near(parseFloat(chip()), drawn, 0.1), chip());
    }
    expect('la puce a changé d\'un bloc à l\'autre (jamais la même valeur partout)', new Set(seen.map(item => item.split(' ').pop())).size >= 3, seen);
    return result(bad);
  });

  // ============================================================================================================================================================================================
  // 3. Les listes
  // ============================================================================================================================================================================================
  add('docxImport_bullets_and_numbers_nested', 'puces (rond, rond creux, carré) et numéros (chiffres, lettres, romains) emboîtés par niveau ; une liste interrompue puis reprise continue sa numérotation', async () => {
    const { bad, expect } = checker();
    const body = p('Un', pStyle('ListParagraph') + numPr(1, 0)) + p('Deux', pStyle('ListParagraph') + numPr(1, 0)) + p('Sous', pStyle('ListParagraph') + numPr(1, 1)) + p('Carré', pStyle('ListParagraph') + numPr(1, 2))
      + p('Texte entre les listes')
      + p('Premier', pStyle('ListParagraph') + numPr(2, 0)) + p('Alpha', pStyle('ListParagraph') + numPr(2, 1)) + p('Romain', pStyle('ListParagraph') + numPr(2, 2)) + p('Second', pStyle('ListParagraph') + numPr(2, 0))
      + p('Interruption') + p('Troisième', pStyle('ListParagraph') + numPr(2, 0));
    const out = await imported({ body, numbering: NUMBERING });
    const root = sectionOf(out);
    expect('une liste à puces d\'abord : rond, puis le « o » de Word (son signe), puis le carré « ▪ » (son signe : plus de « * »)', !!root.querySelector('ul > li > ul[data-bullet-char="o"] > li > ul[data-bullet-char="▪"]') && !/data-bullet-style/.test(out.html), out.html);
    const ols = Array.from(root.querySelectorAll(':scope > ol'));
    expect('deux listes numérotées séparées par un paragraphe', ols.length === 2, ols.length);
    expect('lettres puis romains aux niveaux 2 et 3', !!ols[0].querySelector('ol[data-number-style="alpha"] ol[data-number-style="roman"]'), out.html);
    expect('la seconde liste reprend à 3 (« Troisième » est le troisième numéro de niveau 1)', ols[1] && ols[1].getAttribute('start') === '3', ols[1] && ols[1].outerHTML);
    expect('les puces et numéros des paragraphes de liste ne gardent pas le retrait de Word (le niveau de la liste le dit)', !/data-indent-left/.test(root.querySelector('ul').outerHTML), root.querySelector('ul').outerHTML);
    expect('aucune ligne de rapport pour des listes simples', countOf(out.report, 'numbering') === 0, out.report);
    return result(bad);
  });

  add('docxImport_numbering_the_editor_cannot_write_is_counted', 'une numérotation en chiffres avec zéro (« 01 ») ou qui cite un autre niveau en plein texte (« %1/%2 ») est remplacée par la plus proche et comptée une fois par liste et niveau ; « 1.1 » est écrit tel quel ; les majuscules (A, B, I, II) sont écrites telles quelles et ne sont plus comptées', async () => {
    const { bad, expect } = checker();
    const numbering = '<w:abstractNum w:abstractNumId="3">' + [lvl(0, 'decimalZero', '%1.'), lvl(1, 'decimal', '%1/%2')].join('') + '</w:abstractNum><w:num w:numId="5"><w:abstractNumId w:val="3"/></w:num>';
    const body = p('A', numPr(5, 0)) + p('B', numPr(5, 0)) + p('A.1', numPr(5, 1)) + p('A.2', numPr(5, 1));
    const out = await imported({ body, numbering });
    expect('deux niveaux remplacés : « 01 » (zéro) et « 1/2 » : 2 au rapport', countOf(out.report, 'numbering') === 2, out.report);
    expect('la liste est quand même là, en chiffres', /<ol[^>]*data-number-style="decimal"/.test(out.html) || /<ol(?![^>]*data-number-style)/.test(out.html), out.html);
    return result(bad);
  });

  add('docxImport_raised_and_lowered_text_is_a_superscript_and_a_subscript', 'un texte monté ou descendu (« position », comme LibreOffice écrit un exposant) devient exposant ou indice, sans la taille réduite qui l\'accompagne ; un exposant de Word (vertAlign) reste inchangé', async () => {
    const { bad, expect } = checker();
    const body = p(r('x') + r('2', '<w:position w:val="9"/><w:sz w:val="22"/>') + r(' et H') + r('2', '<w:position w:val="-2"/><w:sz w:val="22"/>') + r(' puis ') + r('3', '<w:vertAlign w:val="superscript"/>'));
    const out = await imported({ body });
    const root = sectionOf(out);
    const sups = Array.from(root.querySelectorAll('sup'));
    expect('deux exposants (position montée, vertAlign) et un indice', sups.length === 2 && root.querySelectorAll('sub').length === 1, out.html);
    expect('la taille réduite de « position » n\'est pas gardée en plus de celle de l\'exposant', !/font-size/.test(sups[0].outerHTML) && !/font-size/.test(root.querySelector('sub').outerHTML), out.html);
    return result(bad);
  });

  add('docxImport_margins_are_rounded_to_a_tenth_of_a_millimetre', 'des marges de 1417 twips (2,5 cm que Word affiche) arrivent à 25 mm, pas 24,99', async () => {
    const { bad, expect } = checker();
    const sect = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1134" w:left="1417"/></w:sectPr>';
    const out = await imported({ body: p('x'), sect });
    expect('25, 25, 20, 25', out.page.top === 25 && out.page.right === 25 && out.page.bottom === 20 && out.page.left === 25, out.page);
    return result(bad);
  });

  add('docxImport_the_tab_size_is_only_set_where_a_tab_is_written', 'le pas des tabulations du document n\'est écrit que sur un paragraphe qui contient une tabulation', async () => {
    const { bad, expect } = checker();
    const out = await imported({ body: p('Sans tabulation') + `<w:p>${r('Avant')}<w:r><w:tab/></w:r>${r('après')}</w:p>`, settings: '<w:defaultTabStop w:val="1134"/>' });
    const paragraphs = Array.from(sectionOf(out).querySelectorAll('p'));
    expect('le premier paragraphe n\'a pas de pas', !paragraphs[0].hasAttribute('data-tab-size'), paragraphs[0].outerHTML);
    expect('le second a celui du document : 56,7 pt', paragraphs[1].getAttribute('data-tab-size') === '56.7', paragraphs[1].outerHTML);
    return result(bad);
  });

  // ============================================================================================================================================================================================
  // 4. Les tableaux
  // ============================================================================================================================================================================================
  add('docxImport_table_title_rows_become_th_cells_that_repeat_on_every_page', 'les lignes marquées « répéter en haut de chaque page » (`w:tblHeader`) en tête de tableau sont écrites en cases de titre (<th>) : c\'est ce que l\'éditeur, la Lecture, le PDF et le Word reprennent en haut des pages suivantes ; une ligne marquée plus bas, un tableau fait de seules lignes de titres ou une case fusionnée qui déborde sous les titres ne répètent rien', async () => {
    const { bad, expect } = checker();
    const head = '<w:tblHeader/>';
    const cells = (a, b) => [tc(p(a)), tc(p(b))];
    const rowsOf = out => Array.from(sectionOf(out).querySelectorAll('tr')).map(tr => Array.from(tr.children).map(c => c.tagName).join(''));
    const one = await imported({ body: tbl([tr(cells('T1', 'T2'), head), tr(cells('a', 'b')), tr(cells('c', 'd'))]) });
    expect('une ligne de titres : <th><th> puis <td><td>', JSON.stringify(rowsOf(one)) === '["THTH","TDTD","TDTD"]', rowsOf(one));
    const two = await imported({ body: tbl([tr(cells('T1', 'T2'), head), tr(cells('U1', 'U2'), head), tr(cells('a', 'b'))]) });
    expect('deux lignes de titres de suite : deux lignes de <th>', JSON.stringify(rowsOf(two)) === '["THTH","THTH","TDTD"]', rowsOf(two));
    const lower = await imported({ body: tbl([tr(cells('a', 'b')), tr(cells('T1', 'T2'), head), tr(cells('c', 'd'))]) });
    expect('une ligne marquée qui ne commence pas le tableau : rien ne se répète (que des <td>)', JSON.stringify(rowsOf(lower)) === '["TDTD","TDTD","TDTD"]', rowsOf(lower));
    const all = await imported({ body: tbl([tr(cells('T1', 'T2'), head), tr(cells('U1', 'U2'), head)]) });
    expect('un tableau fait de seules lignes de titres : des <td> (rien à répéter)', JSON.stringify(rowsOf(all)) === '["TDTD","TDTD"]', rowsOf(all));
    const spanning = await imported({ body: tbl([tr([tc(p('T1'), '<w:vMerge w:val="restart"/>'), tc(p('T2'))], head), tr([tc(p(''), '<w:vMerge/>'), tc(p('x'))]), tr(cells('a', 'b'))]) });
    expect('une case de titre fusionnée sur une ligne qui n\'est pas marquée : le tableau garde ses <td> (la reprise couperait la case)', rowsOf(spanning).join('|').indexOf('TH') === -1, rowsOf(spanning));
    const table = sectionOf(one).querySelector('table');
    const rows = Array.from(table.querySelectorAll('tr'));
    expect('ExportCommon.headerRowCount lit une ligne de titres (le PDF et le Word la reprennent)', ExportCommon.headerRowCount(rows) === 1 && ExportCommon.headerRowCount(Array.from(sectionOf(two).querySelectorAll('tr'))) === 2, ExportCommon.headerRowCount(rows));
    return result(bad);
  });

  add('docxImport_table_grid_merges_fills_and_borders', 'un tableau : colonnes de la grille, fusion horizontale et verticale, fond de case, traits du style « Grille du tableau », hauteur de ligne, alignement vertical', async () => {
    const { bad, expect } = checker();
    const body = tbl([
      tr([tc(p('A1'), '<w:gridSpan w:val="2"/><w:shd w:val="clear" w:color="auto" w:fill="FFF2CC"/>')], '<w:trHeight w:val="600" w:hRule="atLeast"/>'),
      tr([tc(p('A2'), '<w:vMerge w:val="restart"/><w:vAlign w:val="center"/>'), tc(p('B2'))]),
      tr([tc(p(''), '<w:vMerge/>'), tc(p('B3'))]),
    ], { grid: [1500, 3000], style: 'TableGrid' });
    const out = await imported({ body });
    const root = sectionOf(out);
    const rows = Array.from(root.querySelectorAll('tr'));
    expect('trois lignes', rows.length === 3, out.html);
    const a1 = rows[0].children[0];
    expect('A1 couvre deux colonnes, fond jaune pâle', a1.getAttribute('colspan') === '2' && /background-color: #fff2cc/.test(a1.getAttribute('style')), a1.outerHTML);
    expect('largeur des colonnes : 1500 et 3000 twips = 100 px et 200 px (le colwidth d\'une case fusionnée les additionne)', a1.getAttribute('colwidth') === '100,200', a1.outerHTML);
    expect('la ligne 1 a la hauteur minimale de 600 twips = 40 px', rows[0].getAttribute('data-row-height') === '40', rows[0].outerHTML);
    expect('A2 couvre deux lignes, centrée verticalement ; la case qui la continue n\'est pas écrite', rows[1].children[0].getAttribute('rowspan') === '2' && rows[1].children[0].getAttribute('data-valign') === 'middle' && rows[2].children.length === 1, out.html);
    expect('le style « Grille du tableau » trace les quatre côtés de A2 en noir (auto) et ses côtés intérieurs', ['top', 'right', 'bottom', 'left'].every(side => rows[1].children[0].getAttribute('data-border-' + side) === '#000000'), rows[1].children[0].outerHTML);
    expect('le texte des cases ne garde pas les 8 pt après du document : le style de tableau dit 0', /data-space-after/.test(rows[1].children[1].innerHTML) ? false : true, rows[1].children[1].innerHTML);
    return result(bad);
  });

  add('docxImport_table_without_style_has_no_borders_and_style_bands_apply', 'un tableau sans style n\'a aucun trait (le quadrillage gris de l\'éditeur est éteint) ; un style de tableau donne à la première ligne et aux bandes leur fond, leur gras et leurs traits', async () => {
    const { bad, expect } = checker();
    const plain = await imported({ body: tbl([tr([tc(p('x')), tc(p('y'))])]) });
    const cell = sectionOf(plain).querySelector('td');
    expect('sans style : « none » sur les quatre côtés', ['top', 'right', 'bottom', 'left'].every(side => cell.getAttribute('data-border-' + side) === 'none'), cell.outerHTML);
    const banded = '<w:style w:type="table" w:styleId="Bande"><w:name w:val="Bande"/><w:basedOn w:val="TableNormal"/><w:tblStylePr w:type="firstRow"><w:rPr><w:b/><w:color w:val="FFFFFF"/></w:rPr><w:tcPr><w:shd w:val="clear" w:fill="4472C4"/></w:tcPr></w:tblStylePr>'
      + '<w:tblStylePr w:type="band1Horz"><w:tcPr><w:shd w:val="clear" w:fill="D9E2F3"/></w:tcPr></w:tblStylePr></w:style>';
    const body = tbl([tr([tc(p('Titre'))]), tr([tc(p('Un'))]), tr([tc(p('Deux'))]), tr([tc(p('Trois'))])], { grid: [3000], style: 'Bande', tblPr: '<w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="1" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/>' });
    const out = await imported({ body, styles: STYLES({ extra: banded }) });
    const tds = Array.from(sectionOf(out).querySelectorAll('td'));
    expect('première ligne : fond bleu, texte blanc en gras', /background-color: #4472c4/.test(tds[0].getAttribute('style')) && /<strong>[^]*color: #ffffff|color: #ffffff[^]*<strong>/.test(tds[0].innerHTML), tds[0].outerHTML);
    expect('première ligne de données : bande 1 (fond bleu pâle) ; deuxième : sans fond ; troisième : bande 1', /#d9e2f3/.test(tds[1].getAttribute('style')) && !tds[2].getAttribute('style') && /#d9e2f3/.test(tds[3].getAttribute('style')), tds.map(td => td.getAttribute('style')));
    return result(bad);
  });

  add('docxImport_table_borders_of_cells_and_unusual_lines_are_counted', 'les traits d\'une case l\'emportent sur ceux du tableau ; un trait en pointillé, double ou épais est repris en trait fin uni de sa couleur et compté une fois par tableau', async () => {
    const { bad, expect } = checker();
    const body = tbl([tr([tc(p('a'), '<w:tcBorders><w:top w:val="dashed" w:sz="8" w:color="FF0000"/><w:bottom w:val="double" w:sz="4" w:color="0000FF"/></w:tcBorders>'), tc(p('b'))])], {
      style: '', tblPr: '<w:tblBorders><w:left w:val="single" w:sz="4" w:color="00AA00"/><w:right w:val="nil"/></w:tblBorders>',
    });
    const out = await imported({ body });
    const a = sectionOf(out).querySelector('td');
    expect('haut rouge, bas bleu (leur sorte est perdue), gauche vert du tableau', a.getAttribute('data-border-top') === '#ff0000' && a.getAttribute('data-border-bottom') === '#0000ff' && a.getAttribute('data-border-left') === '#00aa00', a.outerHTML);
    expect('« nil » est pas de trait', sectionOf(out).querySelectorAll('td')[1].getAttribute('data-border-right') === 'none', out.html);
    expect('un seul tableau concerné : 1 au rapport', countOf(out.report, 'borderStyles') === 1, out.report);
    return result(bad);
  });

  add('docxImport_table_inside_a_table_is_flattened_and_counted', 'un tableau dans une case est mis à plat (ses cases l\'une après l\'autre) et compté', async () => {
    const { bad, expect } = checker();
    const inner = tbl([tr([tc(p('i1')), tc(p('i2'))])]);
    const out = await imported({ body: tbl([tr([tc(p('dehors') + inner + p('fin'))])], { grid: [4000] }) });
    const root = sectionOf(out);
    expect('un seul tableau', root.querySelectorAll('table').length === 1, out.html);
    expect('les textes du tableau intérieur sont dans la case, dans l\'ordre', /dehors[^]*i1[^]*i2[^]*fin/.test(root.querySelector('td').textContent), root.querySelector('td').textContent);
    expect('compté : 1', countOf(out.report, 'nestedTables') === 1, out.report);
    return result(bad);
  });

  // ============================================================================================================================================================================================
  // 5. Images, liens, notes, champs
  // ============================================================================================================================================================================================
  add('docxImport_images_inline_floating_and_unreadable', 'une image en ligne est reprise à sa largeur (px) avec son texte alternatif ; une image flottante est posée dans le texte et comptée ; un format illisible (EMF) est compté ; rognée ou tournée, reprise entière et comptée', async () => {
    const { bad, expect } = checker();
    const media = { 'image1.png': RED_BLUE(), 'image2.png': RED_BLUE(), 'image3.png': RED_BLUE(), 'image4.emf': 'AAAA' };
    const docRels = [IMAGE_REL('rIdImg1', 'image1.png'), IMAGE_REL('rIdImg2', 'image2.png'), IMAGE_REL('rIdImg3', 'image3.png'), IMAGE_REL('rIdImg4', 'image4.emf')];
    const body = p(drawing({ rid: 'rIdImg1', w: 150, h: 75, descr: 'Logo rouge et bleu' })) + p(drawing({ rid: 'rIdImg2', anchor: true })) + p(drawing({ rid: 'rIdImg4' }))
      + p(drawing({ rid: 'rIdImg3', crop: '<a:srcRect l="10000"/>' }));
    const out = await imported({ body, media, docRels });
    const imgs = Array.from(sectionOf(out).querySelectorAll('img.editor-image'));
    expect('trois images posées (la quatrième, EMF, ne l\'est pas)', imgs.length === 3, out.html.slice(0, 600));
    expect('la première : 150 px de large (150 pt = 200 px à 96 dpi), texte alternatif repris', /width: 266\.67px|width: 200px/.test(imgs[0].getAttribute('style')) && imgs[0].getAttribute('alt') === 'Logo rouge et bleu', imgs[0].outerHTML.slice(0, 160));
    expect('adresse de données PNG', /^data:image\/png;base64,/.test(imgs[0].getAttribute('src')), imgs[0].getAttribute('src').slice(0, 40));
    expect('rapport : une flottante, une illisible ; la rognée est redessinée, plus comptée', countOf(out.report, 'floatingImages') === 1 && countOf(out.report, 'images') === 1 && countOf(out.report, 'imageEffects') === 0, out.report);
    return result(bad);
  });

  // Une image flottante de Word SANS habillage (`wp:wrapNone`) : `from` / `x` (points) : d'où et de combien en travers, `fromV` / `y` : en hauteur ; `behind` : derrière le texte.
  const loose = ({ rid = 'rIdImg1', w = 100, h = 50, from = 'column', x = 0, fromV = 'paragraph', y = 0, wrap = '<wp:wrapNone/>', behind = false, fx = '' } = {}) => drawing({ rid, w, h, anchor: true, fx })
    .replace('behindDoc="0"', `behindDoc="${behind ? 1 : 0}"`)
    .replace('<wp:simplePos x="0" y="0"/>', `<wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="${from}"><wp:posOffset>${emu(x)}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="${fromV}"><wp:posOffset>${emu(y)}</wp:posOffset></wp:positionV>`)
    .replace('<wp:docPr', `${wrap}<wp:docPr`);

  add('docxImport_unwrapped_floating_logos_become_layers_at_their_place', 'les logos flottants sans habillage tout en haut de la première page (lettre à en-tête dans le corps) deviennent des calques posés à la place de Word, devant ou derrière le texte, sans être comptés ; ailleurs ils restent dans le texte et comptés', async () => {
    const { bad, expect } = checker();
    const media = { 'image1.png': RED_BLUE(), 'image2.png': RED_BLUE() };
    const docRels = [IMAGE_REL('rIdImg1', 'image1.png'), IMAGE_REL('rIdImg2', 'image2.png')];
    const imgsOf = out => Array.from(sectionOf(out).querySelectorAll('img.editor-image'));
    const px = pt => pt * 96 / 72;
    // Le tout premier paragraphe : un logo « depuis la colonne, depuis le paragraphe » (18 pt, -2 pt) et un autre en ligne, comme sur une lettre à en-tête.
    const lead = await imported({ body: p(loose({ x: 18, y: -2, w: 200, h: 80 }) + drawing({ rid: 'rIdImg2', w: 120, h: 70 })) + p('Texte'), media, docRels });
    const first = imgsOf(lead);
    const style = el => el.getAttribute('style') || '';
    const left = Number((/left: (-?[\d.]+)px/.exec(style(first[0])) || [])[1]);
    const top = Number((/top: (-?[\d.]+)px/.exec(style(first[0])) || [])[1]);
    const mm = 96 / 25.4;
    expect('deux images reprises', first.length === 2, lead.html.slice(0, 500));
    expect('la flottante est un calque DEVANT le texte', first[0].getAttribute('data-layer') === 'front', first[0].outerHTML.slice(0, 200));
    expect('à la place de Word : marge gauche de la page + 18 pt, marge du haut - 2 pt', near(left, lead.page.left * mm + px(18), 0.8) && near(top, lead.page.top * mm + px(-2), 0.8), { left, top, page: lead.page });
    expect('sa largeur est celle de Word (200 pt)', /width: 266\.67px/.test(style(first[0])), style(first[0]));
    expect('l\'image en ligne reste dans le texte, sans calque', !first[1].hasAttribute('data-layer') && !/left:/.test(style(first[1])), first[1].outerHTML.slice(0, 160));
    expect('la flottante placée n\'est plus comptée', countOf(lead.report, 'floatingImages') === 0, lead.report);
    // « Depuis la page » : le coin de la feuille ; « derrière le texte » : calque derrière.
    const page = await imported({ body: p(loose({ from: 'page', x: 30, fromV: 'page', y: 20, behind: true })) + p('Texte'), media, docRels });
    const behind = imgsOf(page)[0];
    expect('depuis la page : à 30 pt et 20 pt du coin de la feuille', near(Number((/left: (-?[\d.]+)px/.exec(style(behind)) || [])[1]), px(30), 0.8) && near(Number((/top: (-?[\d.]+)px/.exec(style(behind)) || [])[1]), px(20), 0.8), style(behind));
    expect('derrière le texte : calque derrière', behind.getAttribute('data-layer') === 'behind', behind.outerHTML.slice(0, 200));
    // Des paragraphes vides avant restent « le haut de la première page » ; du texte avant, un habillage, une case : l'image reste dans le texte et comptée.
    const afterEmpty = await imported({ body: '<w:p/>' + p(loose({ x: 5, fromV: 'page', y: 20 })), media, docRels });
    expect('après un paragraphe vide, « depuis la page » : toujours le haut de la première page', imgsOf(afterEmpty)[0].getAttribute('data-layer') === 'front' && countOf(afterEmpty.report, 'floatingImages') === 0, afterEmpty.html.slice(0, 300));
    // Après un paragraphe vide ou du texte, « depuis le paragraphe » : la place dépend de la page où tombe le paragraphe, que seule la mise en page de l'éditeur sait : l'image est un calque (posé provisoirement)
    // et son repère part dans `anchors` pour que l'éditeur le pose sur sa page (HeaderFooterPreview.settleImportedAnchors) ; plus rien n'est compté.
    const lowered = await imported({ body: '<w:p/>' + p(loose({ x: 5, y: 0 })), media, docRels });
    expect('après un paragraphe vide, « depuis le paragraphe » : un calque, son repère gardé pour l\'éditeur, rien de compté', imgsOf(lowered)[0].getAttribute('data-layer') === 'front' && countOf(lowered.report, 'floatingImages') === 0 && lowered.anchors.length === 1 && lowered.anchors[0].v.rel === 'paragraph' && near(lowered.anchors[0].h.off, px(5), 0.8), [lowered.anchors, lowered.report]);
    const afterText = await imported({ body: p('Avant') + p(loose({ x: 5, y: 0 })), media, docRels });
    expect('après du texte : un calque aussi, son repère « depuis le paragraphe » gardé', imgsOf(afterText)[0].getAttribute('data-layer') === 'front' && countOf(afterText.report, 'floatingImages') === 0 && afterText.anchors.length === 1 && afterText.anchors[0].v.rel === 'paragraph', [afterText.anchors, afterText.report]);
    const wrapped = await imported({ body: p(loose({ wrap: '<wp:wrapSquare wrapText="bothSides"/>' })), media, docRels });
    // Avec habillage, contre le bord gauche de la colonne : une image qui flotte à gauche (voir « docxImport_a_wrapped_floating_image_at_the_column_edge_floats_and_the_text_goes_around_it »), plus comptée ; au milieu de la
    // colonne, elle n'a pas de place dans l'éditeur : posée dans le texte et comptée.
    expect('avec habillage, contre le bord gauche : flotte à gauche, rien de compté', imgsOf(wrapped)[0].getAttribute('data-align') === 'left' && !imgsOf(wrapped)[0].hasAttribute('data-layer') && countOf(wrapped.report, 'floatingImages') === 0, wrapped.html.slice(0, 300));
    const wrappedMiddle = await imported({ body: p(loose({ x: 150, wrap: '<wp:wrapSquare wrapText="bothSides"/>' })), media, docRels });
    expect('avec habillage, au milieu de la colonne : posée dans le texte et comptée', !imgsOf(wrappedMiddle)[0].hasAttribute('data-align') && !imgsOf(wrappedMiddle)[0].hasAttribute('data-layer') && countOf(wrappedMiddle.report, 'floatingImages') === 1, wrappedMiddle.html.slice(0, 300));
    const inCell = await imported({ body: tbl([tr([tc(p(loose({ x: 5, y: 0 })))])], { grid: [4000] }), media, docRels });
    expect('dans une case : posée dans le texte et comptée', !imgsOf(inCell)[0].hasAttribute('data-layer') && countOf(inCell.report, 'floatingImages') === 1, inCell.html.slice(0, 300));
    // L'éditeur réel garde le calque et sa place.
    const kept = dom(await inEditor(lead.html)).querySelector('img.editor-image[data-layer="front"]');
    expect('l\'éditeur réel garde le calque et sa place', kept && /left: [\d.]+px/.test(style(kept)) && /top: [\d.]+px/.test(style(kept)), kept && kept.outerHTML.slice(0, 200));
    return result(bad);
  });

  add('docxImport_bordered_paragraphs_become_one_box', 'les paragraphes qui se suivent avec les mêmes traits (et un fond) ne font qu\'un cadre : un tableau d\'une case aux marges de Word (des traits de côté à des écarts égaux : le cadre dépasse la marge du texte de l\'écart et du trait, 6 px de chaque côté ; sans marge pour un fond seul), traits et fond repris, plus compté au rapport ; des traits différents font deux cadres ; dans une case, le cadre reste compté', async () => {
    const { bad, expect } = checker();
    const frame = color => `<w:pBdr><w:top w:val="single" w:sz="4" w:space="1" w:color="${color}"/><w:left w:val="single" w:sz="4" w:space="4" w:color="${color}"/><w:bottom w:val="single" w:sz="4" w:space="1" w:color="${color}"/><w:right w:val="single" w:sz="4" w:space="4" w:color="${color}"/></w:pBdr>`;
    const body = p('Avant') + p('Premier', frame('auto')) + p('Deuxième', frame('auto')) + `<w:p><w:pPr>${frame('auto')}</w:pPr></w:p>` + p('Après') + p('Autre cadre', frame('FF0000'))
      + p('Fond seul', '<w:shd w:val="clear" w:color="auto" w:fill="D9E2F3"/>');
    const out = await imported({ body });
    const root = sectionOf(out);
    const tables = Array.from(root.querySelectorAll('table'));
    const order = Array.from(root.children).map(el => el.localName);
    expect('trois tableaux d\'une case : le cadre noir (trois paragraphes), le rouge, le fond seul', tables.length === 3 && tables.every(t => t.querySelectorAll('td').length === 1), out.html);
    expect('dans l\'ordre du document, entre les paragraphes ordinaires', JSON.stringify(order) === JSON.stringify(['p', 'table', 'p', 'table', 'table']), order);
    const cell = tables[0].querySelector('td');
    expect('les trois paragraphes sont dans la même case (le dernier, vide)', Array.from(cell.querySelectorAll('p')).map(el => el.textContent.trim()).join('|') === 'Premier|Deuxième|', cell.innerHTML);
    expect('traits noirs sur les quatre côtés', ['top', 'right', 'bottom', 'left'].every(side => cell.getAttribute('data-border-' + side) === '#000000'), cell.outerHTML.slice(0, 260));
    // Des traits gauche et droit aux écarts égaux (ici 4 pt) sont HORS du texte, comme dans Word : marges de case « Word » exactes (le trait et l\'écart, moins le trait compté dans la case : 5,5 px sur les côtés, 1 px en haut et en bas).
    expect('marges de case « Word » avec des traits de côté aux écarts égaux (5,5 px sur les côtés, 1 px en haut et en bas) ; sans marge pour un fond seul (le texte est à la largeur de la ligne)', tables[0].getAttribute('data-cell-padding') === 'word' && tables[1].getAttribute('data-cell-padding') === 'word' && [0, 1].every(i => tables[i].getAttribute('data-pad-x') === '5.5' && tables[i].getAttribute('data-pad-y') === '1') && tables[2].getAttribute('data-cell-padding') === 'flush' && !tables[2].hasAttribute('data-pad-x'), tables.map(t => t.outerHTML.slice(0, 120)));
    // Le texte garde sa largeur (A4 de 794 px moins deux marges de 25 mm : 605 px) ; le cadre le dépasse de 6 px de chaque côté (retrait négatif du tableau), moins 1 px de trait fusionné : 605 + 12 - 1 = 616 px.
    expect('largeur du cadre : 616 px à 2 px près (le texte de 605 px et 6 px de chaque côté, moins le trait fusionné), le tableau en retrait de -6 px ; le fond seul garde la largeur du texte', near(Number(cell.getAttribute('colwidth')), 616, 2) && tables[0].getAttribute('data-table-indent') === '-6' && near(Number(tables[2].querySelector('td').getAttribute('colwidth')), 605, 2) && !tables[2].hasAttribute('data-table-indent'), [cell.getAttribute('colwidth'), tables[0].getAttribute('data-table-indent'), tables[2].querySelector('td').getAttribute('colwidth')]);
    expect('des traits d\'une autre couleur : un autre cadre', tables[1].querySelector('td').getAttribute('data-border-top') === '#ff0000', tables[1].outerHTML.slice(0, 260));
    const shaded = tables[2].querySelector('td');
    expect('un fond sans trait : case colorée, sans trait', /background-color: #d9e2f3/i.test(shaded.getAttribute('style') || '') && shaded.getAttribute('data-border-top') === 'none', shaded.outerHTML.slice(0, 260));
    expect('plus rien au rapport : le cadre est repris', countOf(out.report, 'paragraphBorders') === 0, out.report);
    const inCell = await imported({ body: tbl([tr([tc(p('Dans une case', frame('auto')))])], { grid: [4000] }) });
    expect('dans une case : pas de tableau dans un tableau, le cadre reste compté', sectionOf(inCell).querySelectorAll('table table').length === 0 && countOf(inCell.report, 'paragraphBorders') === 1, inCell.report);
    const kept = dom(await inEditor(out.html));
    const keptCell = kept.querySelector('table td');
    expect('l\'éditeur réel garde le cadre : ses traits et ses trois paragraphes', keptCell && keptCell.getAttribute('data-border-top') === '#000000' && keptCell.querySelectorAll('p').length >= 2 && kept.querySelectorAll('table').length === 3, kept.innerHTML.slice(0, 500));
    return result(bad);
  });

  add('docxImport_missing_line_spacing_means_single_line_and_empty_lines_keep_their_size', 'sans interligne nulle part Word prend la ligne simple (pas l\'interligne de l\'éditeur, plus lâche d\'un cinquième) ; une ligne vide garde la hauteur de sa marque de paragraphe, aussi dans l\'éditeur réel', async () => {
    const { bad, expect } = checker();
    const calm = STYLES({ defaults: '<w:jc w:val="left"/>' });
    const out = await imported({ body: p('Sans interligne') + p('Interligne double', '<w:spacing w:line="480" w:lineRule="auto"/>') + p('Réglé par le style', pStyle('Quote')), styles: calm });
    const ps = Array.from(sectionOf(out).querySelectorAll('p'));
    const calibri = WordLayout.naturalLineOf('Calibri');
    expect('sans interligne : la ligne simple de la police (Calibri 1,2207), pas 1,42', near(Number(ps[0].getAttribute('data-line-height')), calibri, 0.005), ps[0].outerHTML.slice(0, 160));
    expect('un interligne écrit reste lui-même (double : 2 lignes simples de la police)', near(Number(ps[1].getAttribute('data-line-height')), 2 * calibri, 0.01), ps[1].outerHTML.slice(0, 160));
    const set = await imported({ body: p('Réglé par défaut') });
    expect('un interligne par défaut du fichier (259/240) reste celui du fichier', near(Number(sectionOf(set).querySelector('p').getAttribute('data-line-height')), 259 / 240 * calibri, 0.01), set.html.slice(0, 200));
    // Une ligne vide dont la marque est en 14 pt : un espace insécable à 14 pt tient la ligne (un espace simple est retiré à la lecture du HTML) ; en 10,5 pt (le corps) rien n'est ajouté.
    const empties = await imported({ body: p('Haut') + '<w:p><w:pPr><w:rPr><w:sz w:val="28"/></w:rPr></w:pPr></w:p>' + '<w:p><w:pPr><w:rPr><w:sz w:val="21"/></w:rPr></w:pPr></w:p>' + p('Bas') });
    const rows = Array.from(sectionOf(empties).querySelectorAll('p'));
    // La ligne vide a la hauteur de sa marque : c'est le paragraphe qui porte la taille (`data-mark-size`), sans texte de remplissage.
    expect('ligne vide en 14 pt : le paragraphe porte la taille 14 pt de sa marque', rows[1].getAttribute('data-mark-size') === '14' && /font-size: 14pt/.test(rows[1].getAttribute('style')) && rows[1].innerHTML === '', rows[1].outerHTML);
    expect('ligne vide au corps de l\'éditeur (10,5 pt) : sa marque en 10,5 pt', rows[2].getAttribute('data-mark-size') === '10.5' && rows[2].innerHTML === '', rows[2].outerHTML);
    const kept = Array.from(dom(await inEditor(empties.html)).querySelectorAll('p'));
    expect('l\'éditeur réel garde la taille de la ligne vide de 14 pt', kept.some(el => /font-size: 14pt/.test(el.getAttribute('style') || '') && el.getAttribute('data-mark-size') === '14'), kept.map(el => el.outerHTML.slice(0, 160)));
    return result(bad);
  });

  // Un style de paragraphe en Arial 11 (le « Normal » du fichier est en Calibri) : la ligne simple d'Arial n'est pas celle de Calibri ni celle de Roboto.
  const ARIAL_STYLE = '<w:style w:type="paragraph" w:styleId="ArialP"><w:name w:val="ArialP"/><w:basedOn w:val="Normal"/><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="22"/></w:rPr></w:style>'
    + '<w:style w:type="paragraph" w:styleId="TimesP"><w:name w:val="TimesP"/><w:basedOn w:val="Normal"/><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="20"/></w:rPr></w:style>';

  add('docxImport_word_layout_the_page_and_the_paragraph_mark_follow_word', 'un Word importé se met en page comme Word (PageLayout `wordLayout`) : en-tête et pied à la distance du bord de `w:pgMar`, chaque paragraphe prend la taille et la police de sa marque (la ligne a la hauteur de Word), la ligne simple est celle de la police (Arial 1,149, Calibri 1,22, Times 1,149) et « au moins » ne descend jamais sous elle', async () => {
    const { bad, expect } = checker();
    const sect = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417" w:header="567" w:footer="850"/></w:sectPr>';
    const body = p('Arial simple', pStyle('ArialP') + '<w:spacing w:line="240" w:lineRule="auto"/>')
      + p('Arial interligne 1,5', pStyle('ArialP') + '<w:spacing w:line="360" w:lineRule="auto"/>')
      + p('Times 10', pStyle('TimesP') + '<w:spacing w:line="240" w:lineRule="auto"/>')
      + p('Au moins 20 pt', pStyle('ArialP') + '<w:spacing w:line="400" w:lineRule="atLeast"/>')
      + p('Au moins 5 pt', pStyle('ArialP') + '<w:spacing w:line="100" w:lineRule="atLeast"/>');
    const out = await imported({ body, sect, styles: STYLES({ extra: ARIAL_STYLE }) });
    expect('la page porte `wordLayout` : 567 twips = 10 mm, 850 twips = 15 mm', out.page && out.page.wordLayout && near(out.page.wordLayout.header, 10, 0.05) && near(out.page.wordLayout.footer, 15, 0.05), out.page);
    const ps = Array.from(sectionOf(out).querySelectorAll('p'));
    const line = n => Number(ps[n].getAttribute('data-line-height'));
    expect('Arial, ligne simple : 1,149 de la taille (pas 1,172 de Roboto)', near(line(0), 1.149, 0.004), ps[0].outerHTML.slice(0, 200));
    expect('Arial, interligne 1,5 : 1,5 fois 1,149', near(line(1), 1.5 * 1.149, 0.01), ps[1].outerHTML.slice(0, 200));
    expect('Times New Roman, ligne simple : 1,149', near(line(2), 1.149, 0.004), ps[2].outerHTML.slice(0, 200));
    expect('« au moins » 20 pt sur 11 pt : 20 / 11 de la taille', near(line(3), 20 / 11, 0.01), ps[3].outerHTML.slice(0, 200));
    expect('« au moins » 5 pt : jamais sous la ligne simple de la police', near(line(4), 1.149, 0.004), ps[4].outerHTML.slice(0, 200));
    expect('le paragraphe porte la taille et la police de sa marque', ps[0].getAttribute('data-mark-size') === '11' && ps[0].getAttribute('data-mark-font') === 'Arial' && /font-size: 11pt/.test(ps[0].getAttribute('style')) && /font-family: Arial/.test(ps[0].getAttribute('style')), ps[0].outerHTML.slice(0, 260));
    expect('Times à 10 pt : sa marque en 10 pt', ps[2].getAttribute('data-mark-size') === '10' && ps[2].getAttribute('data-mark-font') === 'Times New Roman', ps[2].outerHTML.slice(0, 260));
    expect('le texte à la taille de la marque ne répète pas sa taille', !/<span[^>]*font-size/.test(ps[0].innerHTML), ps[0].innerHTML);
    return result(bad);
  });

  add('docxImport_word_layout_in_the_editor_spaces_hang_and_the_mark_is_kept', 'dans l\'éditeur réel, un document en `wordLayout` laisse dépasser l\'espace qui finit la ligne (`white-space: pre-wrap`, comme Word : un mot de plus tient) et un autre non (`break-spaces`, comme avant) ; la taille et la police de la marque d\'un paragraphe survivent à l\'éditeur et la ligne vide a la hauteur de sa marque', async () => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    try {
      const out = await imported({ body: p('Arial', pStyle('ArialP')) + '<w:p><w:pPr><w:pStyle w:val="ArialP"/><w:rPr><w:sz w:val="40"/></w:rPr></w:pPr></w:p>' + p('Fin'), styles: STYLES({ extra: ARIAL_STYLE }) });
      PageLayout.setWordLayout(out.page.wordLayout);
      expect('la classe de la racine suit le réglage', document.documentElement.classList.contains('pp-word-layout'), document.documentElement.className);
      const html = await inEditor(out.html);
      const rows = Array.from(document.querySelectorAll('#editor-container .tiptap p'));
      const first = rows.find(el => el.textContent === 'Arial');
      expect('l\'éditeur garde la taille et la police de la marque', first && first.getAttribute('data-mark-size') === '11' && first.getAttribute('data-mark-font') === 'Arial' && getComputedStyle(first).fontSize === '14.6667px' && /Arial/.test(getComputedStyle(first).fontFamily), html.slice(0, 300));
      expect('l\'espace de fin de ligne dépasse sans compter (pre-wrap)', first && getComputedStyle(first).whiteSpace === 'pre-wrap', first && getComputedStyle(first).whiteSpace);
      const empty = rows.find(el => el.getAttribute('data-mark-size') === '20');
      expect('la ligne vide de 20 pt a la hauteur de sa marque (20 pt de police, ligne de Arial), sans texte de remplissage', empty && empty.textContent === '' && empty.getBoundingClientRect().height > 20 * 4 / 3 * 1.1, empty && empty.getBoundingClientRect().height);
      PageLayout.setWordLayout(null);
      expect('sans le réglage : break-spaces, comme toujours', !document.documentElement.classList.contains('pp-word-layout') && getComputedStyle(document.querySelector('#editor-container .tiptap p')).whiteSpace === 'break-spaces', document.documentElement.className);
    } finally { PageLayout.setWordLayout(was); }
    return result(bad);
  });

  // Le crénage : Word ne crène le texte que si le style le demande (`w:kern`) ; le navigateur crène toujours, et chaque ligne était 0,3 à 0,5 % plus étroite que celle de Word (un mot de plus par ligne de temps en temps).
  add('docxImport_word_layout_kerning_follows_the_file_and_the_editor_obeys', 'sans `w:kern` dans le style par défaut du fichier, `wordLayout.kerning` vaut faux et l\'éditeur ne crène pas (`font-kerning: none`, classe `pp-word-nokern`) ; avec `w:kern`, il crène ; un document d\'avant ce réglage (sans la clé) garde le crénage du navigateur', async () => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    try {
      const plain = await imported({ body: p('Texte non crénelé') });
      expect('sans `w:kern` : `kerning` est faux', plain.page && plain.page.wordLayout && plain.page.wordLayout.kerning === false, plain.page);
      const kerned = await imported({ body: p('Texte crénelé'), styles: STYLES().replace('<w:szCs w:val="22"/>', '<w:szCs w:val="22"/><w:kern w:val="2"/>') });
      expect('`w:kern` 2 dans les valeurs par défaut : `kerning` est vrai', kerned.page && kerned.page.wordLayout && kerned.page.wordLayout.kerning === true, kerned.page);
      const zero = await imported({ body: p('Texte'), styles: STYLES().replace('<w:szCs w:val="22"/>', '<w:szCs w:val="22"/><w:kern w:val="0"/>') });
      expect('`w:kern` 0 : pas de crénage', zero.page && zero.page.wordLayout && zero.page.wordLayout.kerning === false, zero.page);
      const normalised = PageLayout.normalizeWordLayout({ header: 10, footer: 12, kerning: 'oui' });
      expect('une valeur qui n\'est pas un booléen n\'est pas gardée', normalised && !('kerning' in normalised), normalised);
      await inEditor(plain.html);
      const para = () => document.querySelector('#editor-container .tiptap p');
      PageLayout.setWordLayout(plain.page.wordLayout);
      expect('classe `pp-word-nokern` sur la racine', document.documentElement.classList.contains('pp-word-nokern'), document.documentElement.className);
      expect('le paragraphe de l\'éditeur ne crène pas', getComputedStyle(para()).fontKerning === 'none', getComputedStyle(para()).fontKerning);
      PageLayout.setWordLayout(kerned.page.wordLayout);
      expect('avec crénage : pas de classe, le navigateur crène', !document.documentElement.classList.contains('pp-word-nokern') && getComputedStyle(para()).fontKerning !== 'none', document.documentElement.className);
      PageLayout.setWordLayout({ header: 12.5, footer: 12.5 });
      expect('un document sans la clé (importé avant ce réglage) garde le crénage', !document.documentElement.classList.contains('pp-word-nokern') && getComputedStyle(para()).fontKerning !== 'none', document.documentElement.className);
      PageLayout.setWordLayout(null);
      expect('sans mise en page Word : ni classe ni changement', !document.documentElement.classList.contains('pp-word-nokern') && !document.documentElement.classList.contains('pp-word-layout'), document.documentElement.className);
    } finally { PageLayout.setWordLayout(was); }
    return result(bad);
  });

  // La justification de Word (2013 et après, mode de compatibilité 15) : une ligne justifiée resserre ses espaces jusqu'à ~24 % pour y faire tenir un mot de plus. Le navigateur coupait avec des espaces entières : une ligne
  // de plus dans un paragraphe justifié sur vingt, des mots coupés ailleurs et des pages coupées ailleurs (le banc LibreOffice : ext-convention-avenant, a02, a06, a14, a17, d04, h01, h02).
  add('docxImport_word_layout_justified_lines_shrink_their_spaces_like_word', 'en `wordLayout`, un paragraphe justifié a un `word-spacing` négatif (24 % de l\'espace de sa police, `data-mark-font`) : il tient en moins de lignes qu\'avec des espaces entières, un paragraphe à gauche ne change pas, et sans `wordLayout` rien ne change', async () => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    try {
      const words = ['projet', 'avenant', 'comité', 'financement', 'convention', 'subvention', 'recherche', 'université', 'dotation', 'et', 'de', 'la', 'des', 'mission'];
      let seed = 7;
      const text = Array.from({ length: 900 }, () => { seed = (seed * 1103515245 + 12345) % 2147483648; return words[seed % words.length]; }).join(' ');
      const out = await imported({ body: p(text, pStyle('ArialP') + '<w:jc w:val="both"/>') + p(text, pStyle('ArialP')) + p(text, pStyle('TimesP') + '<w:jc w:val="both"/>'), styles: STYLES({ extra: ARIAL_STYLE }) });
      PageLayout.setWordLayout(out.page.wordLayout);
      await inEditor(out.html);
      const [arial, left, times] = Array.from(document.querySelectorAll('#editor-container .tiptap p'));
      const spacing = el => parseFloat(getComputedStyle(el).wordSpacing);
      const em = (el, ratio) => ratio * parseFloat(getComputedStyle(el).fontSize);
      expect('Arial justifié : 24 % de l\'espace d\'Arial (0,278 em)', Math.abs(spacing(arial) + 0.24 * em(arial, 0.278)) < 0.02, getComputedStyle(arial).wordSpacing);
      expect('Times justifié : 24 % de l\'espace de Times (0,25 em)', Math.abs(spacing(times) + 0.24 * em(times, 0.25)) < 0.02, getComputedStyle(times).wordSpacing);
      expect('un paragraphe à gauche garde ses espaces entières', spacing(left) === 0, getComputedStyle(left).wordSpacing);
      const lines = el => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
      const shrunk = lines(arial);
      arial.style.wordSpacing = '0px';
      const whole = lines(arial);
      arial.style.wordSpacing = '';
      expect('resserré, le paragraphe a moins de lignes qu\'avec des espaces entières (Word : ' + shrunk + ' contre ' + whole + ')', shrunk < whole, shrunk + ' contre ' + whole);
      PageLayout.setWordLayout(null);
      expect('sans la mise en page Word : espaces entières', spacing(arial) === 0, getComputedStyle(arial).wordSpacing);
    } finally { PageLayout.setWordLayout(was); }
    return result(bad);
  });

  // Les titres : importés avec la mise en forme de Word (espaces, interligne, gras du style), les règles de coupure des paragraphes (conserver les lignes, veuves et orphelines, interligne « au moins » / « exact »).
  add('docxImport_word_layout_headings_and_the_cut_rules_are_kept', 'un titre importé garde l\'espace avant, l\'interligne et la taille de sa marque (Word), le gras d\'un titre qui n\'en a pas dans le style est retiré ; « conserver les lignes », l\'arrêt des veuves et orphelines et l\'interligne « au moins » ou « exact » sont gardés en attributs du paragraphe', async () => {
    const { bad, expect } = checker();
    const out = await imported({
      body: p('Titre un', pStyle('Heading1')) + p('Titre gras', pStyle('Heading2'))
        + p('Lignes gardées', '<w:keepLines/>') + p('Sans veuves', '<w:widowControl w:val="0"/>')
        + p('Au moins', '<w:spacing w:line="400" w:lineRule="atLeast"/>') + p('Exact', '<w:spacing w:line="300" w:lineRule="exact"/>') + p('Ordinaire'),
    });
    const root = sectionOf(out);
    const h1 = root.querySelector('h1');
    expect('le titre 1 porte l\'espace avant de son style (12 pt) et un interligne', h1 && h1.getAttribute('data-space-before') === '12' && Number(h1.getAttribute('data-line-height')) > 1, h1 && h1.outerHTML.slice(0, 260));
    expect('le titre porte la taille de sa marque', h1 && /^\d+(\.\d+)?$/.test(h1.getAttribute('data-mark-size') || ''), h1 && h1.outerHTML.slice(0, 260));
    const bold = root.querySelector('h2');
    expect('un titre dont le style n\'est pas en gras (Titre 1 : ni `w:b`) : le gras de l\'éditeur est retiré (`data-mark-bold="false"`)', h1 && h1.getAttribute('data-mark-bold') === 'false' && /font-weight: 400/.test(h1.getAttribute('style')), h1 && h1.outerHTML.slice(0, 260));
    expect('un titre en gras dans son style (Titre 2) n\'a pas cet attribut', bold && !bold.hasAttribute('data-mark-bold') && !/font-weight: 400/.test(bold.getAttribute('style') || ''), bold && bold.outerHTML.slice(0, 260));
    const para = text => Array.from(root.querySelectorAll('p')).find(el => el.textContent === text);
    expect('« conserver les lignes » : `data-keep-lines`', para('Lignes gardées') && para('Lignes gardées').getAttribute('data-keep-lines') === 'true', para('Lignes gardées') && para('Lignes gardées').outerHTML.slice(0, 220));
    expect('les veuves et orphelines coupées : `data-widow-control="false"`', para('Sans veuves') && para('Sans veuves').getAttribute('data-widow-control') === 'false', para('Sans veuves') && para('Sans veuves').outerHTML.slice(0, 220));
    expect('l\'interligne « au moins » : `data-line-rule="atLeast"`', para('Au moins') && para('Au moins').getAttribute('data-line-rule') === 'atLeast', para('Au moins') && para('Au moins').outerHTML.slice(0, 220));
    expect('l\'interligne « exact » : `data-line-rule="exact"`', para('Exact') && para('Exact').getAttribute('data-line-rule') === 'exact', para('Exact') && para('Exact').outerHTML.slice(0, 220));
    expect('un paragraphe ordinaire n\'en porte aucun', para('Ordinaire') && !para('Ordinaire').hasAttribute('data-keep-lines') && !para('Ordinaire').hasAttribute('data-widow-control') && !para('Ordinaire').hasAttribute('data-line-rule'), para('Ordinaire') && para('Ordinaire').outerHTML.slice(0, 220));
    // L'éditeur réel les garde (extensions du paragraphe ET du titre).
    const html = await inEditor(out.html);
    const back = dom(html);
    expect('l\'éditeur réel garde « conserver les lignes », l\'arrêt des veuves et la règle d\'interligne', back.querySelector('p[data-keep-lines]') && back.querySelector('p[data-widow-control="false"]') && back.querySelector('p[data-line-rule="atLeast"]') && back.querySelector('p[data-line-rule="exact"]'), html.slice(0, 400));
    expect('et l\'espace avant du titre', back.querySelector('h1[data-space-before="12"]'), html.slice(0, 400));
    return result(bad);
  });

  // La règle des lignes : le plan de coupure d'un paragraphe de `count` lignes de 20 px (js/line-cut.js : `LineCut.plan`), sans navigateur.
  add('docxImport_word_layout_line_cut_plan_follows_the_widow_and_orphan_rules', 'le plan de coupure à la ligne : le paragraphe qui tient reste entier ; les lignes qui tiennent restent sur la page ; deux lignes au moins de chaque côté (veuves et orphelines) ; « conserver les lignes » ne coupe pas ; sans veuves ni orphelines une ligne suffit ; l\'interligne en plus de la dernière ligne peut sortir dans la marge (interligne multiple)', async () => {
    const { bad, expect } = checker();
    const para = (count, trailing = 0) => ({ count, height: count * 20, bottoms: Array.from({ length: count }, (_, i) => (i + 1) * 20), anchors: [], trailing });
    const rules = { keepLines: false, widows: true };
    const planOf = (m, room, pageHeight = 400, r = rules) => LineCut.plan(m, room, pageHeight, 0, r);
    expect('il tient : entier', planOf(para(10), 200).fits === true, planOf(para(10), 200));
    const cut = planOf(para(10), 100);
    expect('cinq lignes tiennent sur la page : la coupure est à la 5e, il en reste 100 px sur la suivante', cut.cuts && cut.cuts.join() === '5' && cut.consumedAfter === 100, cut);
    expect('une seule ligne resterait en bas de la page suivante (veuve) : la page en garde une de moins', (planOf(para(10), 190).cuts || []).join() === '8', planOf(para(10), 190));
    expect('une seule ligne tiendrait sur la page (orpheline) : le paragraphe entier passe à la page suivante', planOf(para(10), 30).whole === true, planOf(para(10), 30));
    expect('deux lignes tiennent : elles restent (le minimum)', (planOf(para(10), 45).cuts || []).join() === '2', planOf(para(10), 45));
    expect('« conserver les lignes » : jamais coupé, il passe entier', planOf(para(10), 100, 400, { keepLines: true, widows: true }).whole === true, planOf(para(10), 100, 400, { keepLines: true, widows: true }));
    expect('sans veuves ni orphelines : une ligne en bas de page suffit', (planOf(para(10), 30, 400, { keepLines: false, widows: false }).cuts || []).join() === '1', planOf(para(10), 30, 400, { keepLines: false, widows: false }));
    expect('sans veuves ni orphelines : une seule ligne peut finir sur la page suivante', (planOf(para(10), 190, 400, { keepLines: false, widows: false }).cuts || []).join() === '9', planOf(para(10), 190, 400, { keepLines: false, widows: false }));
    const long = planOf(para(50), 100, 400);
    expect('un paragraphe de plus d\'une page : les coupures suivantes sont toutes les 20 lignes (400 px)', long.cuts && long.cuts.join() === '5,25,45', long);
    // L'interligne « multiple » : 8 px d'espace sous la dernière ligne ; la 5e ligne finit à 100 px, son texte à 92 px.
    const spaced = (count, trailing) => Object.assign(para(count, trailing), { bottoms: Array.from({ length: count }, (_, i) => (i + 1) * 20) });
    expect('le texte de la dernière ligne seul doit tenir : 92 px sur 95 px de place, la 5e ligne reste', (planOf(spaced(10, 8), 95).cuts || []).join() === '5', planOf(spaced(10, 8), 95));
    expect('sans l\'interligne en plus (au moins / exact), la ligne entière doit tenir : 95 px sur 100, la 4e seulement', (planOf(spaced(10, 0), 95).cuts || []).join() === '4', planOf(spaced(10, 0), 95));
    return result(bad);
  });

  // L'espace après le dernier paragraphe d'une page n'a pas besoin de tenir (Word, LibreOffice) : seul le texte compte ; `trailingEnd` (js/line-cut.js : trailingEndPx) le dit au plan de coupure.
  add('docxImport_word_layout_the_space_after_the_last_line_of_a_page_is_not_needed', 'la dernière ligne d\'une page n\'a besoin que de son texte : l\'espace après le paragraphe (et l\'interligne en plus) peut passer dans la marge ; `trailingEndPx` le mesure sur un paragraphe réel, 0 hors d\'un document Word', async () => {
    const { bad, expect } = checker();
    const para = (count, trailing, trailingEnd) => ({ count, height: count * 20 + 10, bottoms: Array.from({ length: count }, (_, i) => (i + 1) * 20).map((v, i, all) => (i === all.length - 1 ? v + 10 : v)), anchors: [], trailing, trailingEnd });
    const rules = { keepLines: false, widows: true };
    // 3 lignes de 20 px et 10 px d'espace après : 70 px. Sur 62 px de place, le texte (60 px) tient, l'espace après dépasse.
    expect('sans règle de l\'espace après, le paragraphe de 70 px ne tient pas dans 62 px (il se coupe ou passe)', LineCut.plan(para(3, 0, 0), 62, 400, 0, rules).fits !== true, LineCut.plan(para(3, 0, 0), 62, 400, 0, rules));
    expect('l\'espace après de 10 px peut passer dans la marge : le paragraphe tient dans 62 px (texte 60 px)', LineCut.plan(para(3, 0, 10), 62, 400, 0, rules).fits === true, LineCut.plan(para(3, 0, 10), 62, 400, 0, rules));
    expect('mais pas son texte : 55 px de place ne suffisent pas', LineCut.plan(para(3, 0, 10), 55, 400, 0, rules).fits !== true, LineCut.plan(para(3, 0, 10), 55, 400, 0, rules));
    const was = PageLayout.getWordLayout();
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute;left:-9999px;top:0;width:300px;';
    host.innerHTML = '<p style="margin:0;padding-bottom:12px;font-size:16px;line-height:20px">Texte</p><h2 style="margin:0;padding-bottom:100px">Titre</h2><ul><li>Item</li></ul>';
    document.body.appendChild(host);
    try {
      PageLayout.setWordLayout({ header: 12.5, footer: 12.5 });
      expect('un paragraphe de Word : l\'espace après (12 px) est sous la dernière ligne, avec l\'interligne en plus', near(LineCut.trailingEndPx(host.firstChild) - LineCut.trailingExtraPx(host.firstChild), 12, 0.3), LineCut.trailingEndPx(host.firstChild));
      expect('jamais plus que le débordement permis (48 px)', LineCut.trailingEndPx(host.children[1]) === LineCut.MAX_OVERSHOOT_PX, LineCut.trailingEndPx(host.children[1]));
      expect('une liste n\'est pas un paragraphe : 0', LineCut.trailingEndPx(host.children[2]) === 0, LineCut.trailingEndPx(host.children[2]));
      PageLayout.setWordLayout(null);
      expect('hors d\'un document Word : 0, la pagination des autres documents ne change pas', LineCut.trailingEndPx(host.firstChild) === 0, LineCut.trailingEndPx(host.firstChild));
    } finally {
      PageLayout.setWordLayout(was);
      host.remove();
    }
    return result(bad);
  });

  // Une couleur de thème éclaircie ou foncée : Word le fait sur la luminance (HSL), pas canal par canal ; l'en-tête orange de la note de cadrage (text2 3A1B0B à 80 : DB7744 dans le fichier) sortait gris (9C8D85).
  add('docxImport_a_theme_color_with_a_tint_or_a_shade_is_lightened_on_its_luminance', 'la couleur de thème avec `themeTint` ou `themeShade` suit Word (luminance HSL) : 3A1B0B à 80 devient l\'orange DB7744 du fichier, non un gris ; un gris ou le blanc donnent le même résultat qu\'avant', async () => {
    const { bad, expect } = checker();
    const theme = '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:themeElements><a:clrScheme name="t"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="3A1B0B"/></a:dk2><a:lt2><a:srgbClr val="E7E6E6"/></a:lt2><a:accent1><a:srgbClr val="009FE3"/></a:accent1></a:clrScheme><a:fontScheme name="f"><a:majorFont><a:latin typeface="Calibri"/></a:majorFont><a:minorFont><a:latin typeface="Arial"/></a:minorFont></a:fontScheme></a:themeElements></a:theme>';
    const body = [
      p(r('Orange', '<w:color w:val="DB7744" w:themeColor="text2" w:themeTint="80"/>')),
      p(r('Gris', '<w:color w:val="7F7F7F" w:themeColor="text1" w:themeTint="80"/>')),
      p(r('Bleu foncé', '<w:color w:val="004E71" w:themeColor="accent1" w:themeShade="7F"/>')),
    ].join('');
    const out = await imported({ body, parts: { 'word/theme/theme1.xml': theme }, docRels: [{ id: 'rIdTheme', type: 'theme', target: 'theme/theme1.xml' }] });
    const html = out.html;
    const colorOf = (word) => { const m = new RegExp('color: #([0-9a-f]{6})">' + word).exec(html); return m ? m[1] : null; };
    const near = (hex, ref) => hex && [0, 2, 4].every(i => Math.abs(parseInt(hex.slice(i, i + 2), 16) - parseInt(ref.slice(i, i + 2), 16)) <= 2);
    expect('3A1B0B éclairci à 80 est l\'orange du fichier (DB7744, à deux unités près), non le gris 9C8D85', near(colorOf('Orange'), 'db7744'), { got: colorOf('Orange'), html: html.slice(0, 400) });
    expect('le noir éclairci à 80 reste 7F7F7F', near(colorOf('Gris'), '7f7f7f'), colorOf('Gris'));
    expect('le bleu foncé de 7F : 004E71 (à deux unités près)', near(colorOf('Bleu foncé'), '004e71'), colorOf('Bleu foncé'));
    return result(bad);
  });

  // La police d'une série de caractères : le nom écrit (`w:ascii`) et le nom du thème (`w:asciiTheme`) vont par paire, la couche la plus proche (réglage direct, puis style) remplace les deux. Les listes de la note de cadrage : le style de liste dit « Aptos »,
  // le texte dit « police du thème » (Arial) : tout le texte des listes sortait dans la police de l'éditeur (Roboto), dans l'éditeur, le PDF et le Word ré-exporté.
  add('docxImport_a_theme_font_on_the_text_beats_the_named_font_of_its_style_and_a_named_font_beats_an_inherited_theme_font', 'le texte en police du thème (minorHAnsi = Arial) sous un style qui nomme « Aptos » sort en Arial ; un texte qui nomme « Georgia » sous un style en police du thème sort en Georgia ; un style en police du thème seul (Arial) donne Arial', async () => {
    const { bad, expect } = checker();
    const theme = '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:themeElements><a:fontScheme name="t"><a:majorFont><a:latin typeface="Calibri"/></a:majorFont><a:minorFont><a:latin typeface="Arial"/></a:minorFont></a:fontScheme></a:themeElements></a:theme>';
    const styles = STYLES({ extra: '<w:style w:type="paragraph" w:styleId="Named"><w:name w:val="Named"/><w:basedOn w:val="Normal"/><w:rPr><w:rFonts w:ascii="Aptos" w:hAnsi="Aptos"/><w:sz w:val="18"/></w:rPr></w:style>'
      + '<w:style w:type="paragraph" w:styleId="Themed"><w:name w:val="Themed"/><w:basedOn w:val="Normal"/><w:rPr><w:rFonts w:asciiTheme="minorHAnsi" w:hAnsiTheme="minorHAnsi"/></w:rPr></w:style>' });
    const body = [
      p(r('Theme sous nom', '<w:rFonts w:asciiTheme="minorHAnsi" w:hAnsiTheme="minorHAnsi"/>'), pStyle('Named')),
      p(r('Nom sous theme', '<w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/>'), pStyle('Themed')),
      p(r('Theme du style'), pStyle('Themed')),
    ].join('');
    const out = await imported({ body, styles, parts: { 'word/theme/theme1.xml': theme }, docRels: [{ id: 'rIdTheme', type: 'theme', target: 'theme/theme1.xml' }] });
    const fontOf = word => { const m = new RegExp('font-family:\\s*([^;"]+)[^>]*>' + word).exec(out.html); return m ? m[1].replace(/["']/g, '').trim() : null; };
    expect('le texte en police du thème sous un style « Aptos » est en Arial', fontOf('Theme sous nom') === 'Arial', { got: fontOf('Theme sous nom'), html: out.html.slice(0, 500) });
    expect('le texte en Georgia sous un style en police du thème est en Georgia', fontOf('Nom sous theme') === 'Georgia', fontOf('Nom sous theme'));
    expect('le texte sans réglage sous un style en police du thème est en Arial', fontOf('Theme du style') === 'Arial', fontOf('Theme du style'));
    return result(bad);
  });

  // Les tabulations à droite ou centrées : un paragraphe « gauche \t droite » (en-tête, pied, ligne de signature) devient un tableau sans trait d'une ligne, sans marge (`flush`), une colonne par texte, aligné comme le cran de Word.
  // Avant : la tabulation restait un caractère, le texte de droite collé à celui de gauche (l'éditeur n'a que des crans réguliers à gauche).
  const TAB = '<w:r><w:tab/></w:r>';
  const HEADER_STYLE = (extra = '', tabs = '<w:tabs><w:tab w:val="right" w:pos="9071"/></w:tabs>') => `<w:style w:type="paragraph" w:styleId="Header"><w:name w:val="header"/><w:basedOn w:val="Normal"/><w:pPr>${extra}${tabs}<w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:style>`;
  const headerSect = '<w:sectPr><w:headerReference w:type="default" r:id="rIdH1"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417" w:header="708" w:footer="708"/></w:sectPr>';
  const colsOf = html => Array.from(dom(html).querySelectorAll('td')).map(td => ({ width: Number(td.getAttribute('colwidth')), align: (td.querySelector('p').style.textAlign || 'left'), text: td.textContent }));
  add('docxImport_a_right_tab_in_a_header_becomes_a_borderless_table_aligned_like_word', 'l\'en-tête « Gauche [tab droite à 9071] Droite » devient un tableau sans trait de deux cases (marge « sans marge »), la seconde à droite, la ligne à la largeur du texte ; plus de tabulation dans le texte, rien de perdu au rapport', async () => {
    const { bad, expect } = checker();
    const out = await imported({ body: p('Corps'), sect: headerSect, styles: STYLES({ extra: HEADER_STYLE() }), headers: { 1: p(r('Gauche') + TAB + r('Droite'), pStyle('Header')) } });
    const html = out.headerFooter ? out.headerFooter.header.default : '';
    const cols = colsOf(html);
    expect('un tableau sans marge de deux cases', /<table[^>]*data-cell-padding="flush"/.test(html) && cols.length === 2, html);
    expect('le texte de gauche à gauche, celui de droite à droite', cols.length === 2 && cols[0].text === 'Gauche' && cols[0].align === 'left' && cols[1].text === 'Droite' && cols[1].align === 'right', cols);
    expect('la ligne a la largeur du cran (9071 twips = 604,7 px, à 1 px près)', cols.length === 2 && Math.abs(cols[0].width + cols[1].width - 9071 / 15) <= 1.01, cols);
    expect('aucun trait', !/data-border-(top|right|bottom|left)="(?!none)/.test(html), html);
    expect('plus de tabulation dans le texte', html.indexOf('\t') === -1, html);
    expect('rien de perdu au rapport (tabulations)', countOf(out.report, 'tabs') === 0, out.report);
    return result(bad);
  });
  add('docxImport_decimal_tabs_put_the_decimal_separator_on_the_stop_and_a_bar_tab_is_not_a_stop', 'un cran décimal : le séparateur décimal du texte tombe sur le cran (colonne calée à droite, finissant au cran plus la largeur du texte après le séparateur) ; un cran « barre » n\'est pas un cran de tabulation : la tabulation saute au suivant ; rien n\'est compté perdu', async () => {
    const { bad, expect } = checker();
    const tabs = '<w:tabs><w:tab w:val="decimal" w:pos="5103"/><w:tab w:val="bar" w:pos="5670"/><w:tab w:val="decimal" w:pos="8222"/></w:tabs>';
    const lines = [['Fournitures', '1250.50', '98.5'], ['Frais', '3.75', '14000.00'], ['Sans séparateur', '12', '7']];
    const out = await imported({ body: lines.map(([a, b, c]) => p(r(a) + TAB + r(b) + TAB + r(c), tabs)).join('') });
    expect('rien n\'est compté perdu', countOf(out.report, 'tabs') === 0, out.report);
    const tables = Array.from(dom(out.html).querySelectorAll('table'));
    const all = tables.map(t => colsOf(t.outerHTML));
    expect('une table sans trait par ligne, de trois cases : gauche, droite, droite', all.length === 3 && all.every(cols => cols.map(c => c.align).join() === 'left,right,right'), all);
    const [first, second, none] = all.map(cols => cols.map(c => c.width));
    const end = (widths, n) => widths.slice(0, n).reduce((sum, w) => sum + w, 0);
    // Les crans : 5103 twips = 340,2 px et 8222 twips = 548,1 px ; le séparateur y tombe, la colonne finit donc plus loin de la largeur du texte après lui (« .50 », « .00 », « .5 »).
    expect('« 1250.50 » : la case finit au cran plus la largeur de « .50 » (de 10 à 40 px au-delà)', first && end(first, 2) > 340.2 + 10 && end(first, 2) < 340.2 + 40, first);
    expect('« 3.75 » : même cran, même fin de case (« .75 » et « .50 » ont la même largeur, à 1,5 px près)', first && second && Math.abs(end(first, 2) - end(second, 2)) <= 1.5, { first, second });
    expect('« 12 » sans séparateur : le texte finit au cran, 340,2 px', none && Math.abs(end(none, 2) - 340.2) <= 1.5, none);
    expect('« 14000.00 » : la dernière case finit au cran de droite plus « .00 » (de 10 à 40 px au-delà)', second && end(second, 3) > 548.1 + 10 && end(second, 3) < 548.1 + 40, second);
    return result(bad);
  });
  add('docxImport_a_center_and_a_right_tab_make_three_aligned_cells', 'un paragraphe du corps « A [centre 4536] B [droite 9071] C » : trois cases (gauche, centre, droite), le texte du centre centré sur le cran à 1 px près ; un cran au-delà de la page laisse le paragraphe tel quel (tabulations comptées perdues)', async () => {
    const { bad, expect } = checker();
    const tabs = '<w:tabs><w:tab w:val="center" w:pos="4536"/><w:tab w:val="right" w:pos="9071"/></w:tabs>';
    const out = await imported({ body: p(r('Début') + TAB + r('Milieu') + TAB + r('Fin'), tabs) });
    const cols = colsOf(out.html);
    expect('trois cases : gauche, centre, droite', cols.length === 3 && cols.map(c => c.align).join() === 'left,center,right' && cols.map(c => c.text).join() === 'Début,Milieu,Fin', cols);
    expect('la case du centre est centrée sur le cran (302,4 px à 1,5 px près)', cols.length === 3 && Math.abs(cols[0].width + cols[1].width / 2 - 4536 / 15) <= 1.5, cols);
    expect('la ligne finit au cran de droite', cols.length === 3 && Math.abs(cols[0].width + cols[1].width + cols[2].width - 9071 / 15) <= 1.5, cols);
    const beyond = await imported({ body: p(r('Chapitre') + TAB + r('3'), '<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="12000"/></w:tabs>') });
    expect('un cran au-delà de la page : pas de tableau, la tabulation reste, comptée perdue', !/<table/.test(beyond.html) && beyond.html.indexOf('\t') !== -1 && countOf(beyond.report, 'tabs') === 1, { html: beyond.html.slice(0, 300), report: beyond.report });
    const left = await imported({ body: p(r('Nom') + TAB + r('Valeur'), '<w:tabs><w:tab w:val="left" w:pos="2835"/></w:tabs>') });
    expect('un seul cran à gauche : un tableau de deux cases, la seconde à 189 px (2835 twips), rien de perdu', /<table/.test(left.html) && (left.html.match(/<td /g) || []).length === 2 && /colwidth="189"/.test(left.html) && countOf(left.report, 'tabs') === 0, { html: left.html.slice(0, 300), report: left.report });
    const inCell = await imported({ body: tbl([tr([tc(p(r('A') + TAB + r('B'), tabs), '<w:tcW w:w="4000" w:type="dxa"/>'), tc(p('C'), '<w:tcW w:w="4000" w:type="dxa"/>')])], { grid: [4000, 4000] }) });
    expect('dans une case de tableau : pas de tableau dans le tableau', (dom(inCell.html).querySelectorAll('table').length === 1), inCell.html.slice(0, 400));
    return result(bad);
  });
  add('docxImport_a_bordered_paragraph_with_a_right_tab_keeps_its_rule_under_every_cell', 'l\'en-tête du style de Word (trait au bas, cran à droite, espace après) : le trait passe sous chaque case, aucun trait entre les cases, l\'espace après est HORS du trait', async () => {
    const { bad, expect } = checker();
    const border = '<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="1" w:color="7F7F7F"/></w:pBdr>';
    const style = `<w:style w:type="paragraph" w:styleId="Header"><w:name w:val="header"/><w:basedOn w:val="Normal"/><w:pPr>${border}<w:tabs><w:tab w:val="right" w:pos="9071"/></w:tabs><w:spacing w:after="120" w:line="240" w:lineRule="auto"/></w:pPr></w:style>`;
    const out = await imported({ body: p('Corps'), sect: headerSect, styles: STYLES({ extra: style }), headers: { 1: p(r('Université') + TAB + r('Direction'), pStyle('Header')) } });
    const html = out.headerFooter ? out.headerFooter.header.default : '';
    const cells = Array.from(dom(html).querySelectorAll('td'));
    expect('deux cases, un trait au bas de chacune', cells.length === 2 && cells.every(td => /^#7f7f7f$/i.test(td.getAttribute('data-border-bottom') || '')), html);
    expect('aucun trait en haut, ni entre les cases, ni sur les bords', cells.length === 2 && cells.every(td => td.getAttribute('data-border-top') === 'none') && cells[0].getAttribute('data-border-right') === 'none' && cells[1].getAttribute('data-border-left') === 'none' && cells[0].getAttribute('data-border-left') === 'none' && cells[1].getAttribute('data-border-right') === 'none', html);
    expect('l\'espace après (6 pt) est hors du trait : marge du tableau', /data-margin-after="6"/.test(html), html);
    return result(bad);
  });
  add('docxImport_a_right_tab_table_puts_the_right_text_on_the_right_margin_in_the_real_editor', 'dans l\'éditeur réel, le texte de droite d\'une ligne à cran droit finit au bord droit de la ligne (à 1,5 px près), celui de gauche commence au bord gauche : plus de marge de case', async () => {
    const { bad, expect } = checker();
    const out = await imported({ body: p(r('Gauche') + TAB + r('Droite'), '<w:tabs><w:tab w:val="right" w:pos="9071"/></w:tabs>') });
    await inEditor(out.html);
    const table = document.querySelector('.tiptap table');
    const cells = table ? table.querySelectorAll('td') : [];
    const edge = (td) => { const range = document.createRange(); range.selectNodeContents(td.querySelector('p')); const rects = range.getClientRects(); return rects.length ? { left: rects[0].left, right: rects[rects.length - 1].right } : null; };
    const first = cells[0] && edge(cells[0]);
    const last = cells[1] && edge(cells[1]);
    const box = table && table.getBoundingClientRect();
    expect('un tableau de deux cases dans l\'éditeur', !!table && cells.length === 2, out.html.slice(0, 300));
    expect('le texte de gauche commence au bord gauche du tableau', !!first && !!box && Math.abs(first.left - box.left) <= 1.5, { first, box: box && { left: box.left, right: box.right } });
    expect('le texte de droite finit au bord droit du tableau', !!last && !!box && Math.abs(last.right - box.right) <= 1.5, { last, box: box && { left: box.left, right: box.right } });
    expect('le tableau fait la largeur du cran (604,7 px)', !!box && Math.abs(box.width - 9071 / 15) <= 1.5, box && box.width);
    return result(bad);
  });

  // Les points de conduite (sommaire, prix, ligne de signature) : « Chapitre \t 3 » avec un cran à droite à points restait du texte brut (le chiffre collé au texte, tabulations « perdues »). Maintenant : le chiffre au cran
  // (case à droite) ET les points écrits dans la case du texte, derrière lui, sur une seule ligne ; une ligne qui finit par la tabulation (« Signature : ____ ») n'a que sa case de texte, remplie jusqu'au cran.
  const dotTabs = (leader, type = 'right', pos = 9071) => `<w:tabs><w:tab w:val="${type}" w:leader="${leader}" w:pos="${pos}"/></w:tabs>`;
  add('docxImport_a_dot_leader_tab_aligns_the_number_at_the_stop_and_writes_the_dots_behind_the_text', 'un cran à droite à points de conduite : un tableau sans trait de deux cases, le chiffre à droite, les points écrits derrière le texte dans la première case, plus de tabulation, rien de perdu ; le cran à tirets/soulignés écrit ses caractères', async () => {
    const { bad, expect } = checker();
    const out = await imported({ body: p(r('Introduction') + TAB + r('5'), dotTabs('dot')) });
    const cols = colsOf(out.html);
    expect('deux cases : le texte puis le chiffre à droite', cols.length === 2 && cols[1].text === '5' && cols[1].align === 'right', cols);
    expect('les points suivent le texte, plus de 40 (la place est large)', cols.length === 2 && /^Introduction\.{40,}$/.test(cols[0].text), cols);
    expect('plus de tabulation, rien de perdu', out.html.indexOf('\t') === -1 && countOf(out.report, 'tabs') === 0, { html: out.html.slice(0, 300), report: out.report });
    const dash = await imported({ body: p(r('Prix') + TAB + r('12 €'), dotTabs('hyphen')) });
    expect('le cran à tirets écrit des tirets', /^Prix-{20,}$/.test((colsOf(dash.html)[0] || {}).text || ''), colsOf(dash.html));
    const line = await imported({ body: p(r('Signature :') + TAB, dotTabs('underscore', 'left')) });
    const lineCols = colsOf(line.html);
    expect('une ligne qui finit par la tabulation : une seule case, soulignés jusqu\'au cran', lineCols.length === 1 && /^Signature :_{30,}$/.test(lineCols[0].text) && Math.abs(lineCols[0].width - 9071 / 15) <= 1.5, lineCols);
    const none = await imported({ body: p(r('Chapitre') + TAB + r('3'), dotTabs('none')) });
    expect('sans point de conduite : aucun point écrit', colsOf(none.html).length === 2 && !/\./.test((colsOf(none.html)[0] || {}).text || ''), colsOf(none.html));
    return result(bad);
  });
  add('docxImport_a_dot_leader_row_stays_on_one_line_and_ends_before_the_number_in_the_real_editor', 'dans l\'éditeur réel, une ligne « texte ........ 5 » tient sur UNE ligne (points compris), le chiffre finit au bord droit, les points ne le touchent pas ; ligne de soulignés sur une ligne aussi', async () => {
    const { bad, expect } = checker();
    const sizeRun = text => `<w:r><w:rPr><w:sz w:val="24"/></w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`;
    const out = await imported({ body: p(sizeRun('Les modalités de versement de la subvention') + TAB + sizeRun('12'), dotTabs('dot')) + p(r('Signature :') + TAB, dotTabs('underscore', 'left')) });
    await inEditor(out.html);
    const tables = Array.from(document.querySelectorAll('.tiptap table'));
    const lines = tables.map((table) => {
      const cells = Array.from(table.querySelectorAll('td'));
      const rects = cells.map((td) => { const range = document.createRange(); range.selectNodeContents(td.querySelector('p')); const list = Array.from(range.getClientRects()); const sorted = list.slice().sort((a, b) => a.top - b.top); let rows = 0; let bottom = -Infinity; sorted.forEach((rect) => { if (rect.top >= bottom - 1) rows++; bottom = Math.max(bottom, rect.bottom); }); return { tops: rows, left: Math.min(...list.map(rect => rect.left)), right: Math.max(...list.map(rect => rect.right)) }; });
      return { box: table.getBoundingClientRect(), rects };
    });
    expect('deux tableaux (la ligne à points, la ligne de signature)', tables.length === 2, out.html.slice(0, 300));
    expect('chaque case tient sur une seule ligne', lines.every(line => line.rects.every(rect => rect.tops === 1)), lines.map(line => line.rects.map(rect => rect.tops)));
    const first = lines[0];
    expect('le chiffre finit au bord droit de la ligne (1,5 px)', !!first && first.rects.length === 2 && Math.abs(first.rects[1].right - first.box.right) <= 1.5, first && { numberRight: first.rects[1].right, boxRight: first.box.right });
    expect('la ligne ne dépasse pas la largeur du texte (604,7 px à 1,5 px près : un chiffre seul garde ses 25 px)', !!first && Math.abs(first.box.width - 9071 / 15) <= 1.5, first && first.box.width);
    expect('les points finissent avant le chiffre, sans le toucher', !!first && first.rects.length === 2 && first.rects[0].right <= first.rects[1].left + 0.5, first && first.rects);
    expect('les points couvrent presque toute la place (plus de 95 % de la ligne)', !!first && first.rects.length === 2 && (first.rects[0].right - first.box.left) / (first.box.width - (first.rects[1].right - first.rects[1].left)) > 0.95, first && first.rects);
    const sign = lines[1];
    expect('les soulignés de la signature tiennent sur la ligne et en couvrent plus de 95 %', !!sign && sign.rects.length === 1 && sign.rects[0].tops === 1 && (sign.rects[0].right - sign.box.left) / sign.box.width > 0.95, sign && sign.rects);
    return result(bad);
  });

  // Les crans À GAUCHE : « Nom [tab 2268] Prénom [tab 4536] Ville » met le deuxième texte à 113,4 pt du bord et le troisième à 226,8 pt, comme dans Word ; l'éditeur n'avait que ses crans réguliers de 36 pt (le texte de
  // la deuxième colonne à 190 px au lieu de 246 : une colonne de formulaire décalée de 56 px). Tableau sans trait, une case par texte, comme pour un cran à droite.
  const LEFT_STOPS = '<w:tabs><w:tab w:val="left" w:pos="2268"/><w:tab w:val="left" w:pos="4536"/></w:tabs>';
  add('docxImport_left_tab_stops_make_cells_that_start_at_the_stops', 'un paragraphe « A [cran gauche 2268] B [cran gauche 4536] C » devient un tableau sans trait de trois cases larges de 151, 151 px et du reste ; un paragraphe dont les tabulations dépassent ses crans reste en tabulations (compté)', async () => {
    const { bad, expect } = checker();
    const out = await imported({
      body: p(r('Nom') + TAB + r('Dupont') + TAB + r('Paris'), LEFT_STOPS)
        + p(r('Un') + TAB + r('Deux') + TAB + r('Trois') + TAB + r('Quatre'), LEFT_STOPS)
        + p(r('Sans cran') + TAB + r('simple')),
    });
    const html = out.html;
    const tables = html.match(/<table[\s\S]*?<\/table>/g) || [];
    expect('un seul tableau : celui des trois cases', tables.length === 1 && (tables[0].match(/<td /g) || []).length === 3, html.slice(0, 600));
    const widths = (tables[0] || '').match(/colwidth="(\d+)"/g) || [];
    expect('les deux premières cases font 151 px (2268 twips), la dernière va jusqu\'au bord de la ligne', widths.length === 3 && widths[0] === 'colwidth="151"' && widths[1] === 'colwidth="151"' && Number(widths[2].replace(/\D/g, '')) > 300, widths);
    expect('les textes sont dans leurs cases', /<td[^>]*><p[^>]*>(<span[^>]*>)?Nom/.test(tables[0] || '') && /Dupont/.test(tables[0] || '') && /Paris/.test(tables[0] || ''), tables[0]);
    expect('le paragraphe à trois tabulations pour deux crans reste en tabulations', /Un[\s\S]*pp-tab[\s\S]*Quatre/.test(html) && countOf(out.report, 'tabs') === 1, out.report);
    expect('le paragraphe sans cran propre reste en tabulation', /Sans cran[\s\S]*pp-tab[\s\S]*simple/.test(html), html);
    return result(bad);
  });

  add('docxImport_left_tab_stops_put_the_second_text_at_the_stop_in_the_real_editor', 'dans l\'éditeur réel, le texte après un cran à gauche de 2268 twips commence à 151 px du bord gauche de la ligne (et celui du second cran à 302 px), à 1,5 px près', async () => {
    const { bad, expect } = checker();
    const out = await imported({ body: p(r('Nom') + TAB + r('Dupont') + TAB + r('Paris'), LEFT_STOPS) });
    await inEditor(out.html);
    const table = document.querySelector('.tiptap table');
    const cells = table ? Array.from(table.querySelectorAll('td')) : [];
    const textLeft = (td) => { const range = document.createRange(); range.selectNodeContents(td.querySelector('p')); const rects = range.getClientRects(); return rects.length ? rects[0].left : null; };
    const box = table && table.getBoundingClientRect();
    expect('un tableau de trois cases dans l\'éditeur', !!table && cells.length === 3, out.html.slice(0, 300));
    const lefts = cells.map(textLeft);
    expect('le premier texte commence au bord gauche', !!box && lefts[0] !== null && Math.abs(lefts[0] - box.left) <= 1.5, { lefts, box: box && box.left });
    expect('le deuxième texte commence 151 px plus loin', !!box && lefts[1] !== null && Math.abs(lefts[1] - box.left - 151) <= 1.5, { lefts, box: box && box.left });
    expect('le troisième texte commence 302 px plus loin', !!box && lefts[2] !== null && Math.abs(lefts[2] - box.left - 302) <= 1.5, { lefts, box: box && box.left });
    return result(bad);
  });

  // Le PDF d'un tableau sans trait : pdfmake réserve la largeur de chaque trait (0,5 pt) même quand il ne le dessine pas, donc chaque ligne de tabulation (un tableau d'une ligne) était plus haute de 1,3 pt dans le
  // PDF que dans l'éditeur, 23 px de dérive sur une page de formulaire.
  add('docxImport_word_layout_the_pdf_tab_lines_keep_the_line_pitch_of_the_editor', 'dans le PDF, des lignes à crans (tableaux sans trait d\'une ligne) gardent le pas de l\'éditeur : le pas moyen des lignes ne diffère pas de plus de 0,1 pt de celui de l\'éditeur', async (h) => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    try {
      const rows = Array.from({ length: 10 }, (_, i) => p(r('Ligne' + (i + 1)) + TAB + r('milieu') + TAB + r('fin'), LEFT_STOPS + '<w:spacing w:after="60"/>')).join('');
      const out = await imported({ body: rows });
      PageLayout.setMarginsMm(Object.assign({}, out.page, { wordLayout: out.page.wordLayout }));
      await inEditor(out.html);
      await sleep(300);
      const tables = Array.from(document.querySelectorAll('#editor-container .tiptap table'));
      expect('dix tableaux de tabulation', tables.length === 10, tables.length);
      const editorPitchPt = tables.length === 10 ? (tables[9].getBoundingClientRect().top - tables[0].getBoundingClientRect().top) * 0.75 / 9 : 0;
      const pdf = await h.exportPdfContent(Editor.getHTML(), Editor.getHeaderFooterData(), PageLayout.getMarginsPt());
      const gt = await h.extractPdfGroundTruth(pdf.base64);
      const items = gt.pages[0].textItems;
      const first = items.find(item => item.str.indexOf('Ligne1') === 0);
      const last = items.find(item => item.str.indexOf('Ligne10') === 0);
      expect('la première et la dixième ligne sont dans le PDF', !!first && !!last, items.map(i => i.str).slice(0, 8));
      const pdfPitchPt = first && last ? (last.y - first.y) / 9 : 0;
      expect('le pas des lignes du PDF est celui de l\'éditeur (0,1 pt près)', !!first && !!last && Math.abs(pdfPitchPt - editorPitchPt) <= 0.1, { editor: editorPitchPt, pdf: pdfPitchPt });
    } finally {
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
    }
    return result(bad);
  });

  // Un tableau plus étroit que le texte que Word centre (`w:jc`), cale à droite ou retire de la marge (`w:tblInd`) : la place suit dans l'éditeur, le HTML enregistré (qui garde aussi sa largeur : un `style` posé
  // par un réglage effaçait celle que la bibliothèque écrit, et le tableau s'étirait dans la Lecture, le PDF et le Word), le PDF et le Word exporté.
  add('docxImport_a_table_centred_right_or_indented_keeps_its_place_in_the_editor_the_pdf_and_the_word_export', 'trois tableaux de 360 px : centré, retiré de 2 cm, à droite ; leur place est reprise (data-table-align, data-table-indent), l\'éditeur les pose à ces places, le HTML enregistré garde leur largeur, le PDF et le Word exporté les placent de même', async (h) => {
    const { bad, expect } = checker();
    const w = [1800, 1800, 1800];
    const table = (tag, tblPr) => tbl([tr(w.map((x, j) => tc(p(tag + j), `<w:tcW w:w="${x}" w:type="dxa"/>`)))], { grid: w, tblPr: `<w:tblW w:w="5400" w:type="dxa"/>${tblPr}` });
    const out = await imported({ body: p('Avant') + table('Centre', '<w:jc w:val="center"/>') + p('Milieu') + table('Retrait', '<w:tblInd w:w="1134" w:type="dxa"/>') + p('Suite') + table('Droite', '<w:jc w:val="right"/>') + p('Fin') });
    const tables = Array.from(dom(out.html).querySelectorAll('table'));
    expect('trois tableaux', tables.length === 3, tables.length);
    expect('le premier est centré', tables[0] && tables[0].getAttribute('data-table-align') === 'center', out.html.slice(0, 200));
    expect('le deuxième est retiré de 1 134 twips (75,6 px), non centré', tables[1] && !tables[1].hasAttribute('data-table-align') && near(parseFloat(tables[1].getAttribute('data-table-indent')), 75.6, 0.1), tables[1] && tables[1].outerHTML.slice(0, 120));
    expect('le troisième est à droite', tables[2] && tables[2].getAttribute('data-table-align') === 'right', tables[2] && tables[2].outerHTML.slice(0, 120));
    const saved = await inEditor(out.html);
    const savedTables = Array.from(dom(saved).querySelectorAll('table'));
    expect('le HTML enregistré garde la largeur de chaque tableau (360 px)', savedTables.length === 3 && savedTables.every(t => /(^|;)\s*width:\s*360px/.test(t.getAttribute('style') || '')), savedTables.map(t => t.getAttribute('style')));
    const shown = Array.from(document.querySelectorAll('.tiptap table'));
    const column = document.querySelector('.tiptap p').getBoundingClientRect();
    if (shown.length === 3) {
      const [a, b, c] = shown.map(t => t.getBoundingClientRect());
      expect('éditeur : le tableau centré est au milieu de la colonne', near(a.left - column.left, (column.width - 360) / 2, 1.5) && near(a.width, 360, 1.5), { left: a.left - column.left, width: a.width, column: column.width });
      expect('éditeur : le tableau retiré est à 75,6 px de la marge', near(b.left - column.left, 75.6, 1.5), b.left - column.left);
      expect('éditeur : le tableau à droite finit au bord droit de la colonne', near(column.right - c.right, 0, 1.5), column.right - c.right);
    } else expect('trois tableaux dans l\'éditeur', false, shown.length);
    // Le PDF : le texte de la première case de chaque tableau, l'écart de l'un à l'autre est celui des places.
    const pdf = await h.exportPdfContent(Editor.getHTML(), Editor.getHeaderFooterData(), PageLayout.getMarginsPt());
    const gt = await h.extractPdfGroundTruth(pdf.base64);
    const items = gt.pages.flatMap(page => page.textItems);
    const at = tag => (items.find(item => item.str.indexOf(tag + '0') === 0) || {}).x;
    const [xc, xi, xd] = [at('Centre'), at('Retrait'), at('Droite')];
    const contentPt = column.width * 0.75;
    expect('PDF : le tableau retiré commence 56,7 pt plus à droite que le premier de la page (retrait de 1 134 twips)', typeof xi === 'number' && typeof xc === 'number' && near(xc - xi, (contentPt - 270) / 2 - 56.7, 2.5), { xc, xi });
    expect('PDF : le tableau à droite commence 270 pt avant le bord droit du texte', typeof xd === 'number' && typeof xi === 'number' && near(xd - xi, contentPt - 270 - 56.7, 2.5), { xd, xi });
    // La Lecture : les mêmes places, les tableaux gardent leur largeur de 360 px.
    await h.renderReaderMode(Editor.getHTML(), Editor.getHeaderFooterData());
    await sleep(250);
    const readerTables = Array.from(document.querySelectorAll('#reader-container .reader-content table'));
    const readerColumn = document.querySelector('#reader-container .reader-content p');
    if (readerTables.length === 3 && readerColumn) {
      const [ra, rb, rc] = readerTables.map(t => t.getBoundingClientRect());
      const col = readerColumn.getBoundingClientRect();
      expect('Lecture : trois tableaux de 360 px, centré, retiré de 75,6 px, à droite', near(ra.width, 360, 1.5) && near(ra.left - col.left, (col.width - 360) / 2, 1.5) && near(rb.left - col.left, 75.6, 1.5) && near(col.right - rc.right, 0, 1.5), { widths: [ra.width, rb.width, rc.width], a: ra.left - col.left, b: rb.left - col.left, c: col.right - rc.right });
    } else expect('Lecture : trois tableaux', false, readerTables.length);
    // Le Word exporté : `w:jc` des deux tableaux calés, `w:tblInd` du retiré.
    const parts = await h.exportDocxParts(Editor.getHTML(), Editor.getHeaderFooterData(), PageLayout.getMarginsTwip());
    const wordTables = Array.from(parts.doc.getElementsByTagName('w:tbl'));
    const prop = (t, name) => { const el = t.getElementsByTagName('w:tblPr')[0] && t.getElementsByTagName('w:tblPr')[0].getElementsByTagName(name)[0]; return el || null; };
    expect('Word : trois tableaux', wordTables.length === 3, wordTables.length);
    if (wordTables.length === 3) {
      expect('Word : le premier est centré', prop(wordTables[0], 'w:jc') && prop(wordTables[0], 'w:jc').getAttribute('w:val') === 'center', null);
      expect('Word : le deuxième est retiré de 1 134 twips (50 près)', prop(wordTables[1], 'w:tblInd') && near(Number(prop(wordTables[1], 'w:tblInd').getAttribute('w:w')), 1134, 50), prop(wordTables[1], 'w:tblInd') && prop(wordTables[1], 'w:tblInd').getAttribute('w:w'));
      expect('Word : le troisième est à droite', prop(wordTables[2], 'w:jc') && prop(wordTables[2], 'w:jc').getAttribute('w:val') === 'right', null);
      const grid = wordTables[0].getElementsByTagName('w:tblGrid')[0];
      const total = Array.from(grid.getElementsByTagName('w:gridCol')).reduce((sum, col) => sum + Number(col.getAttribute('w:w')), 0);
      expect('Word : le tableau garde sa largeur de 5 400 twips (60 près)', near(total, 5400, 60), total);
    }
    return result(bad);
  });

  // docProps/core.xml d'un fichier que l'éditeur a écrit : l'auteur « Un-named » (celui de la bibliothèque `docx`). Sans lui, un fichier est celui d'un autre auteur (Word, LibreOffice...).
  const OWN_CORE = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>Un-named</dc:creator></cp:coreProperties>';
  const WORD_CORE = OWN_CORE.replace('Un-named', 'Marie Dupont');
  add('docxImport_ballot_boxes_and_courier_lines_stay_text_in_a_file_another_program_wrote', 'un Word d\'un autre auteur garde ses ☐ en caractères du texte et ses lignes en Courier en paragraphes (retraits et retours à la ligne de Word : ni liste de cases décalée de 28 px, ni bloc de code gris) ; le fichier que l\'éditeur a écrit les regroupe comme avant (aller-retour)', async () => {
    const { bad, expect } = checker();
    const body = p(r('☐ Premier point')) + p(r('☐ Second point')) + p(r('let a = 1;', '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New"/>')) + p(r('let b = 2;', '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New"/>'));
    const foreign = await imported({ body, parts: { 'docProps/core.xml': WORD_CORE } });
    expect('Word d\'un autre auteur : pas de liste de cases ni de bloc de code', !/data-type="taskList"|<pre/.test(foreign.html), foreign.html.slice(0, 400));
    expect('les quatre paragraphes sont gardés, la case en tête du texte', Array.from(sectionOf(foreign).querySelectorAll('p')).map(el => el.textContent).join('|') === '☐ Premier point|☐ Second point|let a = 1;|let b = 2;', foreign.html.slice(0, 400));
    const noCore = await imported({ body });
    expect('sans propriétés de document : de même (pas un fichier de l\'éditeur)', !/data-type="taskList"|<pre/.test(noCore.html), noCore.html.slice(0, 300));
    const own = await imported({ body, parts: { 'docProps/core.xml': OWN_CORE } });
    expect('fichier de l\'éditeur : la liste de cases et le bloc de code reviennent', /data-type="taskList"/.test(own.html) && /<pre><code>let a = 1;\nlet b = 2;<\/code><\/pre>/.test(own.html), own.html.slice(0, 500));
    return result(bad);
  });

  add('docxImport_a_checked_box_of_a_word_form_is_not_a_finished_task_struck_through', 'un paragraphe de formulaire de Word qui commence par une case cochée (☒ ou ☑) reste lisible : sa liste de cases est en « accent sans barre » (le texte d\'un point coché n\'est ni barré ni grisé, ce n\'est pas un point terminé) ; un point coché que l\'export de l\'éditeur a écrit (texte barré et grisé) garde le style de l\'éditeur', async () => {
    const { bad, expect } = checker();
    const out = await imported({ body: p(r('☒ accepté')) + p(r('☐ refusé')), parts: { 'docProps/core.xml': OWN_CORE } });
    const lists = Array.from(sectionOf(out).querySelectorAll('ul[data-type="taskList"]'));
    expect('une liste de cases', lists.length === 1, out.html);
    expect('sans la barre des points terminés (accentPlain)', lists[0] && lists[0].getAttribute('data-tasklist-style') === 'accentPlain', lists[0] && lists[0].outerHTML.slice(0, 160));
    expect('le point coché est coché, l\'autre non', lists[0] && lists[0].querySelectorAll('li[data-checked="true"]').length === 1 && lists[0].querySelectorAll('li[data-checked="false"]').length === 1, lists[0] && lists[0].outerHTML);
    const own = dom(ExportCommon.groupedBlocks(['<p>☑ <s><span style="color: #667085">fait</span></s></p>']));
    const ownList = own.querySelector('ul[data-type="taskList"]');
    expect('le point coché de l\'éditeur (barré, grisé) garde le style de l\'éditeur', ownList && !ownList.hasAttribute('data-tasklist-style') && ownList.querySelector('li[data-checked="true"]'), own.innerHTML);
    return result(bad);
  });

  add('docxImport_a_framed_paragraph_keeps_its_text_at_its_indent_and_the_frame_follows_the_indents', 'un paragraphe encadré et en retrait (trait à gauche, retrait gauche 1,5 cm et droit 1 cm) a son texte au retrait, comme Word (pas 3,9 px plus loin) : le tableau d\'une case qui le porte est retiré de la marge du retrait moins la marge de la case, son texte garde sa place ; deux paragraphes encadrés de mêmes traits mais de retraits différents font deux cadres', async () => {
    const { bad, expect } = checker();
    const border = '<w:pBdr><w:left w:val="single" w:sz="12" w:space="8" w:color="7F7F7F"/></w:pBdr>';
    const out = await imported({ body: p(r('Citation en retrait'), border + '<w:ind w:left="851" w:right="567"/>') + p(r('Autre retrait'), border + '<w:ind w:left="1134" w:right="567"/>') });
    const tables = Array.from(sectionOf(out).querySelectorAll('table'));
    expect('deux cadres (retraits différents)', tables.length === 2, out.html);
    expect('le premier est retiré de la marge de 1,5 cm moins la marge de la case', tables[0] && near(parseFloat(tables[0].getAttribute('data-table-indent')), 851 / 15 - 3.9, 0.2), tables[0] && tables[0].outerHTML.slice(0, 200));
    expect('le paragraphe n\'a plus de retrait dans la case', tables[0] && !/data-indent-left|padding-left|margin-left/.test(tables[0].querySelector('p').outerHTML), tables[0] && tables[0].querySelector('p').outerHTML);
    await inEditor(out.html);
    const tiptap = document.querySelector('#editor-container .tiptap');
    const first = Array.from(tiptap.querySelectorAll('td p')).find(el => /Citation/.test(el.textContent));
    if (first) {
      const range = document.createRange();
      range.selectNodeContents(first);
      const edge = tiptap.getBoundingClientRect().left + parseFloat(getComputedStyle(tiptap).paddingLeft);
      const x = range.getClientRects()[0].left - edge;
      expect('le texte commence au retrait de 851 twips (56,7 px), à 0,6 px près', near(x, 851 / 15, 0.6), x);
    } else expect('le paragraphe est dans l\'éditeur', false, tiptap.innerHTML.slice(0, 300));
    return result(bad);
  });

  add('docxImport_table_rows_are_as_high_as_in_word_a_half_point_line_weighs_067_px', 'les lignes d\'un tableau de Word (trait de 0,5 pt, 0,67 px) ont dans l\'éditeur la hauteur de leur texte plus 0,67 px, pas 1 px (le navigateur arrondit tout trait au pixel entier : chaque ligne serait 0,33 px plus haute que dans Word et un long tableau couperait une ligne plus tôt) ; la dernière ligne retranche en plus l\'excédent du trait du bas du tableau', async () => {
    const { bad, expect } = checker();
    const w = [4000, 4000];
    const row = i => tr(w.map(x => tc(p('Ligne ' + i), `<w:tcW w:w="${x}" w:type="dxa"/>`)));
    const out = await imported({ body: tbl([0, 1, 2, 3, 4, 5].map(row), { grid: w, style: 'TableGrid', tblPr: '<w:tblW w:w="8000" w:type="dxa"/>' }) });
    await inEditor(out.html);
    const table = document.querySelector('#editor-container .tiptap table');
    const rows = table ? Array.from(table.querySelectorAll('tr')) : [];
    expect('six lignes', rows.length === 6, rows.length);
    if (rows.length === 6) {
      const textHeight = rows[2].querySelector('p').getBoundingClientRect().height;
      const heights = rows.map(el => el.getBoundingClientRect().height);
      expect('une ligne du milieu : la hauteur du paragraphe plus 0,67 px', near(heights[2], textHeight + 0.67, 0.06) && near(heights[3], textHeight + 0.67, 0.06), [textHeight, heights]);
      expect('la dernière ligne : la hauteur du paragraphe plus 0,34 px (le trait du bas du tableau pèse 0,33 px de trop pour le navigateur)', near(heights[5], textHeight + 0.34, 0.06), [textHeight, heights]);
    }
    return result(bad);
  });

  // Une image à habillage « haut et bas » : le texte reprend SOUS elle, jamais à côté. Elle restait dans la ligne de son paragraphe (le texte à sa droite : 266 px d'écart, l39 du banc), comptée perdue ; elle a maintenant son
  // paragraphe, avant le texte, alignée ou retirée du bord de la colonne comme dans Word, dans l'éditeur, le PDF et le Word exporté.
  add('docxImport_a_top_and_bottom_image_has_its_own_paragraph_above_the_text_it_was_anchored_to', 'image « haut et bas » à 100 pt de la colonne : un paragraphe pour elle (retrait 100 pt), puis le texte du paragraphe d\'ancrage sans image ; alignée au centre : paragraphe centré ; dans une case ou un titre : laissée dans le texte et comptée ; l\'éditeur et le PDF la placent à 100 pt du bord de la colonne', async (h) => {
    const { bad, expect } = checker();
    const media = { 'image1.png': RED_BLUE() };
    const docRels = [IMAGE_REL('rIdImg1', 'image1.png')];
    const topBottom = '<wp:wrapTopAndBottom/>';
    const out = await imported({ body: p('Avant') + p(loose({ x: 100, w: 200, h: 120, wrap: topBottom }) + r('Texte sous l\'image')) + p('Après'), media, docRels });
    const blocks = Array.from(sectionOf(out).children);
    expect('quatre blocs : Avant, l\'image seule, le texte, Après', blocks.length === 4 && blocks[1].querySelector('img') && !blocks[1].textContent.trim() && !blocks[2].querySelector('img') && /Texte sous l'image/.test(blocks[2].textContent), out.html.slice(0, 700));
    expect('le paragraphe de l\'image est retiré de 100 pt de la colonne', blocks[1] && blocks[1].getAttribute('data-indent-left') === '100', blocks[1] && blocks[1].outerHTML.slice(0, 300));
    expect('la marque de ce paragraphe fait un point : sa ligne n\'a pas la hauteur d\'une ligne de texte (l\'image seule la remplit)', blocks[1] && blocks[1].getAttribute('data-mark-size') === '1' && blocks[2].getAttribute('data-mark-size') !== '1', blocks[1] && blocks[1].outerHTML.slice(0, 300));
    expect('rien n\'est compté perdu', countOf(out.report, 'floatingImages') === 0, out.report);
    const centred = loose({ x: 0, w: 200, h: 120, wrap: topBottom }).replace(/<wp:positionH[^>]*>[\s\S]*?<\/wp:positionH>/, '<wp:positionH relativeFrom="column"><wp:align>center</wp:align></wp:positionH>');
    const mid = await imported({ body: p(centred + r('Texte')), media, docRels });
    const midBlocks = Array.from(sectionOf(mid).children);
    expect('alignée au centre : son paragraphe est centré', midBlocks.length === 2 && /text-align:\s*center/.test(midBlocks[0].getAttribute('style') || '') && !midBlocks[0].getAttribute('data-indent-left'), mid.html.slice(0, 500));
    const inCell = await imported({ body: tbl([tr([tc(p(loose({ x: 5, w: 100, h: 50, wrap: topBottom }) + r('Dans la case')))])], { grid: [4000] }), media, docRels });
    expect('dans une case : laissée dans le texte et comptée', dom(inCell.html).querySelectorAll('td p > img').length === 1 && countOf(inCell.report, 'floatingImages') === 1, inCell.html.slice(0, 400));
    // Dans l'éditeur réel puis le PDF : l'image à 100 pt (133 px) du bord de la colonne, le texte sous elle.
    await inEditor(out.html);
    await h.sleep(300);
    const img = document.querySelector('#editor-container .tiptap img.editor-image');
    const column = document.querySelector('#editor-container .tiptap p');
    const text = Array.from(document.querySelectorAll('#editor-container .tiptap p')).find(el => /Texte sous/.test(el.textContent));
    expect('éditeur : l\'image est à 133 px du bord de la colonne et le texte commence sous elle', img && column && text && near(img.getBoundingClientRect().left - column.getBoundingClientRect().left, 133.3, 1.5) && text.getBoundingClientRect().top >= img.getBoundingClientRect().bottom - 1, img && column && { dx: img.getBoundingClientRect().left - column.getBoundingClientRect().left });
    const pdf = await h.exportPdfContent(Editor.getHTML(), Editor.getHeaderFooterData(), PageLayout.getMarginsPt());
    const images = [];
    const walk = node => { if (!node || typeof node !== 'object') return; if (Array.isArray(node)) { node.forEach(walk); return; } if (node.image) images.push(node); Object.keys(node).forEach(key => { if (key !== 'image' && typeof node[key] === 'object') walk(node[key]); }); };
    walk(pdf.content);
    const marginLeft = images[0] && Array.isArray(images[0].margin) ? images[0].margin[0] : null;
    expect('PDF : l\'image est à 100 pt du bord de la colonne (pas deux fois)', images.length === 1 && marginLeft !== null && near(marginLeft, 100, 1.5), { images: images.length, margin: images[0] && images[0].margin });
    return result(bad);
  });

  // Une lettrine (la grande première lettre d'un paragraphe, `w:framePr w:dropCap`) restait un paragraphe de trois lignes à elle, la suite du texte dessous : 157 px d'écart sur le banc (l25). Sa lettre ouvre maintenant le
  // paragraphe qui la suit, en grand.
  add('docxImport_a_drop_cap_opens_the_paragraph_after_it_instead_of_being_a_paragraph_of_its_own', 'une lettrine « L » de 36 pt suivie de « a convention… » : un seul paragraphe « La convention… » dont la première lettre est en 36 pt ; une lettrine sans paragraphe après elle, ou de plus de trois lettres, reste un paragraphe', async () => {
    const { bad, expect } = checker();
    const drop = text => p(r(text, '<w:sz w:val="72"/>'), '<w:framePr w:dropCap="drop" w:lines="3" w:wrap="around" w:vAnchor="text" w:hAnchor="text"/><w:spacing w:after="0" w:line="720" w:lineRule="exact"/>');
    const out = await imported({ body: p('Avant') + drop('L') + p('a convention précise les modalités.') + p('Après') });
    const blocks = Array.from(sectionOf(out).children);
    expect('trois paragraphes : Avant, « La convention… », Après', blocks.length === 3 && blocks[1].textContent === 'La convention précise les modalités.', blocks.map(b => b.textContent));
    const big = blocks[1] && blocks[1].querySelector('span[style*="font-size: 36pt"]');
    expect('la lettre est en 36 pt, le reste du texte non', big && big.textContent === 'L' && !/font-size: 36pt/.test(blocks[1].textContent), blocks[1] && blocks[1].outerHTML.slice(0, 400));
    const last = await imported({ body: p('Avant') + drop('L') });
    expect('sans paragraphe après elle : elle reste un paragraphe', Array.from(sectionOf(last).children).length === 2, last.html.slice(0, 300));
    const long = await imported({ body: drop('Lettrine') + p('suite du texte') });
    expect('plus de trois lettres : ce n\'est pas une lettrine, deux paragraphes', Array.from(sectionOf(long).children).length === 2, long.html.slice(0, 300));
    return result(bad);
  });

  // Les listes en lettres et en chiffres romains MAJUSCULES (« A) », « I. » : le plan d'un texte juridique) étaient remplacées par les minuscules (« a. », « i. ») et comptées perdues.
  const UPPER_LISTS = '<w:abstractNum w:abstractNumId="9"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="upperLetter"/><w:lvlText w:val="%1)"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>'
    + '<w:abstractNum w:abstractNumId="10"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="upperRoman"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>'
    + '<w:num w:numId="9"><w:abstractNumId w:val="9"/></w:num><w:num w:numId="10"><w:abstractNumId w:val="10"/></w:num>';
  add('docxImport_upper_case_letter_and_roman_lists_keep_their_capitals_in_the_editor_the_pdf_and_the_word_export', 'listes « A) B) » et « I. II. » : `data-number-style` alpha-upper / roman-upper, rien de compté perdu ; l\'éditeur écrit « A) », « B) », « II. » ; le PDF aussi ; le Word exporté garde upperLetter et upperRoman', async (h) => {
    const { bad, expect } = checker();
    const item = (id, text) => p(text, numPr(id, 0));
    const out = await imported({ body: item(9, 'Alpha') + item(9, 'Beta') + p('Entre') + item(10, 'Premier') + item(10, 'Second'), numbering: UPPER_LISTS });
    const lists = Array.from(sectionOf(out).querySelectorAll('ol'));
    expect('deux listes numérotées : majuscules lettres, majuscules romaines', lists.length === 2 && lists[0].getAttribute('data-number-style') === 'alpha-upper' && lists[1].getAttribute('data-number-style') === 'roman-upper', out.html.slice(0, 600));
    expect('rien n\'est compté perdu', !countOf(out.report, 'numbering'), out.report);
    await inEditor(out.html);
    await h.sleep(300);
    const markers = Array.from(document.querySelectorAll('#editor-container .tiptap ol > li > p:first-child')).map(el => getComputedStyle(el, '::before').content.replace(/["']/g, ''));
    // `content` rend la déclaration (le compteur et son texte), pas le texte peint.
    expect('l\'éditeur compte en lettres majuscules (« ) » derrière) puis en romains majuscules (« . » derrière)', markers.length === 4 && /upper-alpha\) \)/.test(markers[0]) && /upper-alpha\) \)/.test(markers[1]) && /upper-roman\) \./.test(markers[2]) && /upper-roman\) \./.test(markers[3]), markers);
    const pdf = await h.exportPdfContent(Editor.getHTML(), Editor.getHeaderFooterData(), PageLayout.getMarginsPt());
    const gt = await h.extractPdfGroundTruth(pdf.base64);
    const written = gt.pages[0].textItems.map(item => item.str.trim()).filter(Boolean);
    expect('le PDF écrit A) B) I. II.', ['A)', 'B)', 'I.', 'II.'].every(mark => written.some(str => str === mark || str.indexOf(mark) === 0)), written.slice(0, 14));
    const parts = await h.exportDocxParts(Editor.getHTML(), Editor.getHeaderFooterData(), PageLayout.getMarginsTwip());
    const numbering = parts.parts['word/numbering.xml'] || '';
    expect('le Word exporté écrit upperLetter et upperRoman', /upperLetter/.test(numbering) && /upperRoman/.test(numbering), numbering.slice(0, 300));
    return result(bad);
  });

  // Les réglages de page que l'éditeur n'a pas (numérotation en romain ou qui recommence, en-têtes pairs et impairs, marges en miroir ou reliure, alignement vertical, numéros de ligne, en-tête propre à une section) se perdaient
  // en silence (aucune ligne au compte rendu) : le banc d'inventaire (l06, l07, l13, l14, l16, l29) les a trouvés. Chacun est compté, dans l'ordre du compte rendu, avec son texte FR et EN.
  add('docxImport_page_settings_the_editor_has_not_are_counted_in_the_report', 'pgNumType en romain, evenAndOddHeaders avec un en-tête pair, mirrorMargins, vAlign au centre, lnNumType, deux sections aux en-têtes différents : une ligne de compte rendu chacun, dans l\'ordre, avec ses textes FR et EN ; un document sans ces réglages n\'en compte aucun', async () => {
    const { bad, expect } = checker();
    const sect = (extra, refs = '<w:headerReference w:type="default" r:id="rIdH1"/>') => `<w:sectPr>${refs}<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417" w:header="708" w:footer="708" w:gutter="0"/>${extra}</w:sectPr>`;
    const headers = { 1: p('Premier'), 2: p('Second'), 3: p('Pair') };
    const calm = await imported({ body: p('Corps'), sect: sect(''), headers });
    expect('sans ces réglages : rien de compté', ['pageNumbering', 'evenOddHeaders', 'bindingMargins', 'verticalAlign', 'lineNumbers', 'sectionHeaders'].every(key => !countOf(calm.report, key)), calm.report);
    const starts = await imported({ body: p('Corps'), sect: sect('<w:pgNumType w:start="1"/>'), headers });
    expect('une numérotation qui commence à 1 dans la première section : rien de perdu', !countOf(starts.report, 'pageNumbering'), starts.report);
    const roman = await imported({ body: p('Corps'), sect: sect('<w:pgNumType w:fmt="lowerRoman" w:start="3"/>'), headers });
    expect('romain, début à 3 : compté', countOf(roman.report, 'pageNumbering') === 1, roman.report);
    const evenOdd = await imported({ body: p('Corps'), sect: sect('', '<w:headerReference w:type="default" r:id="rIdH1"/><w:headerReference w:type="even" r:id="rIdH3"/>'), headers, settings: '<w:evenAndOddHeaders/>' });
    expect('en-têtes pairs et impairs : compté', countOf(evenOdd.report, 'evenOddHeaders') === 1, evenOdd.report);
    const evenOff = await imported({ body: p('Corps'), sect: sect('', '<w:headerReference w:type="default" r:id="rIdH1"/><w:headerReference w:type="even" r:id="rIdH3"/>'), headers });
    expect('un en-tête pair que Word n\'utilise pas (réglage absent) : rien de compté', !countOf(evenOff.report, 'evenOddHeaders'), evenOff.report);
    const mirror = await imported({ body: p('Corps'), sect: sect(''), headers, settings: '<w:mirrorMargins/>' });
    expect('marges en miroir : compté', countOf(mirror.report, 'bindingMargins') === 1, mirror.report);
    const gutter = await imported({ body: p('Corps'), sect: sect('').replace('w:gutter="0"', 'w:gutter="567"'), headers });
    expect('reliure de 1 cm : compté', countOf(gutter.report, 'bindingMargins') === 1, gutter.report);
    const centred = await imported({ body: p('Corps'), sect: sect('<w:vAlign w:val="center"/>'), headers });
    expect('page centrée verticalement : compté', countOf(centred.report, 'verticalAlign') === 1, centred.report);
    const lines = await imported({ body: p('Corps'), sect: sect('<w:lnNumType w:countBy="1" w:restart="newPage"/>'), headers });
    expect('numéros de ligne : compté', countOf(lines.report, 'lineNumbers') === 1, lines.report);
    const two = await imported({ body: p('Un') + `<w:p><w:pPr>${sect('', '<w:headerReference w:type="default" r:id="rIdH1"/>')}</w:pPr></w:p>` + p('Deux'), sect: sect('', '<w:headerReference w:type="default" r:id="rIdH2"/>'), headers });
    expect('deux sections aux en-têtes différents : compté une fois', countOf(two.report, 'sectionHeaders') === 1, two.report);
    const same = await imported({ body: p('Un') + `<w:p><w:pPr>${sect('', '<w:headerReference w:type="default" r:id="rIdH1"/>')}</w:pPr></w:p>` + p('Deux'), sect: sect('', '<w:headerReference w:type="default" r:id="rIdH1"/>'), headers });
    expect('deux sections au même en-tête : rien de compté', !countOf(same.report, 'sectionHeaders'), same.report);
    const keys = ['pageNumbering', 'evenOddHeaders', 'bindingMargins', 'verticalAlign', 'lineNumbers', 'sectionHeaders'];
    expect('les six genres sont dans REPORT_KEYS, dans cet ordre, après les bordures de page', JSON.stringify(DocxImport.REPORT_KEYS.filter(key => keys.indexOf(key) >= 0)) === JSON.stringify(keys) && DocxImport.REPORT_KEYS.indexOf('pageBorders') < DocxImport.REPORT_KEYS.indexOf('pageNumbering'), DocxImport.REPORT_KEYS);
    keys.forEach((key) => {
      const one = I18n.t('docx.import.report.' + key, { n: 1 });
      expect('texte FR de « ' + key + ' » écrit', one && one.indexOf('docx.import.report') < 0, one);
    });
    return result(bad);
  });

  // Une image flottante AVEC habillage (carré, serré, traversant) contre le bord gauche ou droit de la colonne, au niveau de son paragraphe, restait posée dans le texte (comptée perdue) : le texte passait sous elle, en
  // dessous de son bas, la page se décalait (g04 du banc : 2 pages au lieu de 1). Elle flotte maintenant (`data-align`) et le texte l'entoure, comme dans Word.
  add('docxImport_a_wrapped_floating_image_at_the_column_edge_floats_and_the_text_goes_around_it', 'habillage carré, image alignée à droite (ou contre le bord droit) : `data-align="right"`, rien de compté ; dans l\'éditeur réel les lignes à côté d\'elle finissent avant elle et le texte reprend toute la largeur sous elle ; loin de son paragraphe (depuis la page) : posée dans le texte et comptée', async () => {
    const { bad, expect } = checker();
    const media = { 'image1.png': RED_BLUE() };
    const docRels = [IMAGE_REL('rIdImg1', 'image1.png')];
    const sq = '<wp:wrapSquare wrapText="bothSides"/>';
    const right = loose({ w: 150, h: 100, wrap: sq }).replace('<wp:positionH relativeFrom="column"><wp:posOffset>0</wp:posOffset>', '<wp:positionH relativeFrom="column"><wp:align>right</wp:align>');
    const words = Array.from({ length: 120 }, (_, i) => 'mot' + i).join(' ');
    const out = await imported({ body: p(right + r(words)) + p('Suite'), media, docRels });
    const img = dom(out.html).querySelector('img.editor-image');
    expect('l\'image flotte à droite, sans calque', !!img && img.getAttribute('data-align') === 'right' && !img.hasAttribute('data-layer'), out.html.slice(0, 300));
    expect('rien de compté', countOf(out.report, 'floatingImages') === 0, out.report);
    const byEdge = await imported({ body: p(loose({ w: 150, h: 100, wrap: '<wp:wrapTight wrapText="bothSides"/>', x: 453.6 - 150 }) + r(words)), media, docRels });
    expect('« serré » et décalage jusqu\'au bord droit : flotte à droite aussi', (dom(byEdge.html).querySelector('img.editor-image') || { getAttribute: () => '' }).getAttribute('data-align') === 'right', byEdge.html.slice(0, 300));
    const farAway = await imported({ body: p(loose({ w: 150, h: 100, wrap: sq, from: 'page', x: 20, fromV: 'page', y: 300 }) + r(words)), media, docRels });
    const far = dom(farAway.html).querySelector('img.editor-image');
    expect('« depuis la page » loin du haut : dans le texte et comptée', !!far && !far.hasAttribute('data-align') && countOf(farAway.report, 'floatingImages') === 1, farAway.html.slice(0, 300));
    await inEditor(out.html);
    const view = document.querySelector('.tiptap .editor-image-view[data-align="right"], .tiptap img.editor-image[data-align="right"]');
    const paragraph = document.querySelector('.tiptap p');
    expect('l\'éditeur réel pose l\'image à droite', !!view && !!paragraph, out.html.slice(0, 200));
    if (view && paragraph) {
      const box = view.getBoundingClientRect();
      const column = paragraph.getBoundingClientRect();
      expect('le bord droit de l\'image est celui de la colonne (1,5 px)', Math.abs(box.right - column.right) <= 1.5, { image: box.right, column: column.right });
      const range = document.createRange();
      range.selectNodeContents(paragraph);
      const lines = Array.from(range.getClientRects()).filter(rect => rect.width > 4 && rect.height > 4 && !(Math.abs(rect.left - box.left) <= 1 && Math.abs(rect.right - box.right) <= 1));
      const beside = lines.filter(rect => rect.bottom > box.top + 2 && rect.top < box.bottom - 2);
      const below = lines.filter(rect => rect.top >= box.bottom - 1);
      expect('les lignes à côté de l\'image finissent avant elle', beside.length > 0 && beside.every(rect => rect.right <= box.left + 1), { box: { left: box.left, top: box.top, bottom: box.bottom }, beside: beside.slice(0, 4).map(rect => [Math.round(rect.left), Math.round(rect.right), Math.round(rect.top)]) });
      expect('le texte reprend toute la largeur sous l\'image', below.length > 0 && below.some(rect => rect.right > box.left + 20), below.slice(0, 3).map(rect => [Math.round(rect.left), Math.round(rect.right)]));
    }
    return result(bad);
  });

  // Les cadres que l'export de l'éditeur écrit lui-même : une citation (trait gris à gauche) et un bloc de code (fond gris, quatre traits) revenaient en tableau d'une case (le « cadre » des paragraphes encadrés de Word),
  // la citation et le code DANS la case : un second cadre autour du bloc de code. Ils reviennent en citation et en bloc de code ; un cadre de Word (autre couleur) reste un tableau.
  add('docxImport_the_editor_own_quote_and_code_block_come_back_as_a_quote_and_a_code_block', 'l\'aller-retour d\'une citation et d\'un bloc de code de l\'éditeur rend <blockquote> et <pre>, sans tableau ; un paragraphe à trait gris à gauche d\'une autre couleur reste un cadre', async () => {
    const { bad, expect } = checker();
    await ExportEngines.ensure(['docx', 'docxImport']);
    await ExportCommon.ensureJsZipLoaded();
    await DocxExport.ensureDocxLibLoaded();
    const back = async html => (await DocxImport.fromBuffer(await (await DocxExport.getDocxBlobForRecord(html, null, {}, '', null, null)).blob.arrayBuffer())).html;
    const quote = await back('<blockquote><p>Citation</p></blockquote><p>Suite</p>');
    expect('la citation revient en <blockquote>, sans tableau', /<blockquote>/.test(quote) && !/<table/.test(quote), quote);
    const code = await back('<pre><code>let a = 1;\nlet b = 2;</code></pre><p>Suite</p>');
    expect('le code revient en <pre>, sans tableau', /<pre><code>let a = 1;\nlet b = 2;<\/code><\/pre>/.test(code) && !/<table/.test(code), code);
    const frame = await imported({ body: p('Cadre bleu', '<w:pBdr><w:left w:val="single" w:sz="16" w:space="8" w:color="2E74B5"/></w:pBdr>') });
    expect('un trait à gauche d\'une autre couleur reste un cadre', /<table/.test(frame.html), frame.html.slice(0, 300));
    return result(bad);
  });

  // Le PDF d'une ligne à points de conduite : le texte et ses points sont UN mot dans la première case ; la case est un peu moins large que ce que le navigateur de l'éditeur a mesuré quand un chiffre seul est plus étroit que les 25 px
  // minimum d'une colonne (le texte passait alors à la ligne, les points seuls sur la ligne suivante).
  add('docxImport_the_pdf_of_a_dot_leader_row_stays_on_one_line_with_the_number_at_the_right_margin', 'dans le PDF, « texte ........ 5 » reste sur UNE ligne : les points suivent le texte, le chiffre est sur la même ligne, contre la marge de droite', async (h) => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    try {
      const texts = ['Introduction', 'Les modalités de versement de la subvention', 'Annexe technique', 'Les engagements réciproques des parties signataires et leurs conséquences'];
      const rows = texts.map((text, at) => p(`<w:r><w:rPr><w:sz w:val="24"/></w:rPr><w:t>${text}</w:t></w:r>` + TAB + r(String(3 + at * 8)), dotTabs('dot') + '<w:spacing w:after="80"/>')).join('');
      const out = await imported({ body: rows });
      PageLayout.setMarginsMm(Object.assign({}, out.page, { wordLayout: out.page.wordLayout }));
      await inEditor(out.html);
      await sleep(300);
      const pdf = await h.exportPdfContent(Editor.getHTML(), Editor.getHeaderFooterData(), PageLayout.getMarginsPt());
      const gt = await h.extractPdfGroundTruth(pdf.base64);
      // Les lignes du PDF : les morceaux à la même hauteur (1 pt près), de gauche à droite.
      const lines = [];
      gt.pages[0].textItems.slice().sort((x, y) => x.y - y.y).forEach((item) => {
        const line = lines[lines.length - 1];
        if (line && Math.abs(line.y - item.y) <= 1) line.items.push(item); else lines.push({ y: item.y, items: [item] });
      });
      lines.forEach(line => line.items.sort((x, y) => x.x - y.x));
      const rowsText = lines.map(line => line.items.map(item => item.str).join(''));
      expect('une ligne du PDF par ligne du document (les points ne passent pas à la suivante)', lines.length === texts.length, rowsText.map(text => text.slice(0, 40) + '…' + text.slice(-6)));
      texts.forEach((text, at) => {
        const line = lines[at];
        const row = rowsText[at] || '';
        expect('« ' + text + ' » : le texte, au moins vingt points, puis le chiffre, sur la même ligne', row.indexOf(text.replace(/ /g, '')) === 0 && /\.{20,}/.test(row) && row.slice(-String(3 + at * 8).length) === String(3 + at * 8), row.slice(0, 40) + '…' + row.slice(-6));
        const last = line && line.items[line.items.length - 1];
        expect('le chiffre finit contre la marge de droite (à 3 pt près)', !!last && Math.abs(last.x + last.width - (gt.pages[0].width - PageLayout.getMarginsPt().right)) <= 3, { right: last && last.x + last.width, margin: gt.pages[0].width - PageLayout.getMarginsPt().right });
      });
    } finally {
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
    }
    return result(bad);
  });

  // Le PDF d'un paragraphe VIDE de petite taille (la marque du paragraphe, `w:pPr/w:rPr/w:sz` : 4 pt dans un contrat, entre deux blocs) : son bloc de repli `text: ' '` n'avait pas de taille et prenait celle du texte courant, si bien que
  // chaque paragraphe de 4 pt faisait la ligne de 10,5 pt (12 pt au lieu de 4,6 pt : 10 px de dérive pour une seule de ces lignes dans un contrat).
  add('docxImport_word_layout_the_pdf_keeps_the_height_of_a_small_empty_paragraph', 'dans le PDF, des paragraphes vides dont la marque est de 4 pt ont la hauteur de l\'éditeur : l\'écart entre le texte avant et le texte après ne diffère pas de plus de 0,5 pt', async (h) => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    try {
      const small = '<w:p><w:pPr><w:rPr><w:sz w:val="8"/></w:rPr></w:pPr></w:p>';
      const out = await imported({ body: p('Avant') + small.repeat(8) + p('Apres') });
      PageLayout.setMarginsMm(Object.assign({}, out.page, { wordLayout: out.page.wordLayout }));
      await inEditor(out.html);
      await sleep(300);
      const paragraphs = Array.from(document.querySelectorAll('#editor-container .tiptap > p'));
      const before = paragraphs.find(el => el.textContent === 'Avant');
      const after = paragraphs.find(el => el.textContent === 'Apres');
      expect('les deux textes sont dans l\'éditeur', !!before && !!after, paragraphs.length);
      const editorGapPt = before && after ? (after.getBoundingClientRect().top - before.getBoundingClientRect().top) * 0.75 : 0;
      const pdf = await h.exportPdfContent(Editor.getHTML(), Editor.getHeaderFooterData(), PageLayout.getMarginsPt());
      const gt = await h.extractPdfGroundTruth(pdf.base64);
      const items = gt.pages[0].textItems;
      const first = items.find(item => item.str.indexOf('Avant') === 0);
      const last = items.find(item => item.str.indexOf('Apres') === 0);
      expect('les deux textes sont dans le PDF', !!first && !!last, items.map(i => i.str).slice(0, 8));
      const pdfGapPt = first && last ? last.y - first.y : 0;
      expect('l\'écart du PDF est celui de l\'éditeur (0,5 pt près)', !!first && !!last && Math.abs(pdfGapPt - editorGapPt) <= 0.5, { editor: editorGapPt, pdf: pdfGapPt });
    } finally {
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
    }
    return result(bad);
  });

  // Les marges des cases d'un tableau de Word (`w:tblCellMar`, sinon 0 en haut et en bas et 108 twips sur les côtés) deviennent le niveau de marges le plus proche de l'éditeur : « marges de Word » (0 et 7,2 px) sans rien d'écrit,
  // chaque ligne gardait 8 px de trop (4 px de marge en haut et en bas contre 0 dans Word).
  add('docxImport_table_cell_margins_become_the_closest_padding_level', 'un tableau sans `w:tblCellMar` prend « marges de Word » (0 / 7,2 px) ; 15/45 twips = compact ; 60/90 = normal (rien d\'écrit) ; 0/0 = sans marge ; dans l\'éditeur réel les cases ont les marges du niveau', async () => {
    const { bad, expect } = checker();
    const table = mar => tbl([tr([tc(p('A'), '<w:tcW w:w="4000" w:type="dxa"/>'), tc(p('B'), '<w:tcW w:w="4000" w:type="dxa"/>')])], { grid: [4000, 4000], tblPr: mar ? `<w:tblCellMar><w:top w:w="${mar[0]}" w:type="dxa"/><w:left w:w="${mar[1]}" w:type="dxa"/><w:bottom w:w="${mar[0]}" w:type="dxa"/><w:right w:w="${mar[1]}" w:type="dxa"/></w:tblCellMar>` : '' });
    const levelOf = async (mar) => { const out = await imported({ body: table(mar) }); const m = /<table[^>]*data-cell-padding="([a-z]+)"/.exec(out.html); return { level: m ? m[1] : null, html: out.html.slice(0, 200) }; };
    const none = await levelOf(null);
    expect('sans marge dite : « marges de Word » (word)', none.level === 'word', none);
    expect('15 et 45 twips : compact', (await levelOf([15, 45])).level === 'compact', await levelOf([15, 45]));
    expect('60 et 90 twips : normal, rien d\'écrit', (await levelOf([60, 90])).level === null, await levelOf([60, 90]));
    expect('0 et 0 : sans marge (flush)', (await levelOf([0, 0])).level === 'flush', await levelOf([0, 0]));
    expect('120 et 180 twips : large', (await levelOf([120, 180])).level === 'large', await levelOf([120, 180]));
    const out = await imported({ body: table(null) });
    await inEditor(out.html);
    const td = document.querySelector('.tiptap table td');
    const cs = td && getComputedStyle(td);
    // Le trait d'une case mord de la moitié de sa largeur sur le texte (tableau aux traits fusionnés) : Word ne retire rien au texte, la marge de l'éditeur est donc 7,2 px MOINS la moitié du trait (7,2 sans trait).
    const half = side => (cs ? parseFloat(cs['border' + side + 'Width']) || 0 : 0) / 2;
    expect('l\'éditeur réel : 0 px en haut, 7,2 px moins la moitié du trait sur les côtés', !!cs && Math.abs(parseFloat(cs.paddingTop)) < 0.05 && Math.abs(parseFloat(cs.paddingLeft) - (7.2 - half('Left'))) < 0.05 && Math.abs(parseFloat(cs.paddingRight) - (7.2 - half('Right'))) < 0.05, cs && { top: cs.paddingTop, left: cs.paddingLeft, border: cs.borderLeftWidth });
    return result(bad);
  });

  // « Première page différente » : Word donne à la première page SA bande (en-tête et pied de la première page), aux autres celle de l'en-tête et du pied par défaut ; l'éditeur, la Lecture et le PDF prenaient la plus haute pour toutes (js/word-layout.js : bands).
  add('docxImport_word_layout_the_first_page_has_its_own_header_and_footer_band', 'avec « première page différente », la bande de la première page est celle de SON pied, celle des suivantes celle du pied par défaut (`bands().first` et `.rest`) ; sans première page différente, la même pour toutes', async () => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    try {
      PageLayout.setWordLayout({ header: 12.5, footer: 12.5 });
      const tall = '<p>Pied</p><p>de la</p><p>première</p><p>page</p><p>en</p><p>six</p><p>lignes</p><p>ici</p><p>et là</p>';
      const different = WordLayout.bands({ enabled: true, differentFirstPage: true, header: { default: '', first: '' }, footer: { default: '', first: tall } });
      expect('la première page a un pied plus haut que la marge : sa bande du bas dépasse', different && different.first.bottomExtraPx > 20, different && different.first);
      expect('les pages d\'après n\'ont pas de pied : aucune bande du bas', different && different.rest.bottomExtraPx === 0 && different.bottomExtraPx === 0, different && different.rest);
      expect('la bande de la page 1 est la première, celle des autres la leur', WordLayout.bandOfPage(different, 1) === different.first && WordLayout.bandOfPage(different, 2) === different.rest && WordLayout.bandOfPage(different, 9) === different.rest, '');
      const same = WordLayout.bands({ enabled: true, differentFirstPage: false, header: { default: '', first: '' }, footer: { default: tall, first: '' } });
      expect('sans première page différente : la même bande pour toutes les pages', same && same.first === same.rest && same.bottomExtraPx > 20, same && same.first);
      expect('hors d\'un document Word : pas de bande', (PageLayout.setWordLayout(null), WordLayout.bands({ enabled: true, differentFirstPage: true, header: {}, footer: {} })) === null, '');
    } finally {
      PageLayout.setWordLayout(was);
    }
    return result(bad);
  });

  // Le corps de la première page se règle sur SON pied : dans l'éditeur réel, avec un pied de première page de neuf lignes et aucun pied par défaut, la page 1 loge moins de lignes que la page 2 (avant : la bande la plus haute valait pour toutes, les deux pages en logeaient autant).
  add('docxImport_word_layout_the_editor_gives_the_first_page_its_own_body_height', 'dans l\'éditeur réel, avec un pied de première page haut et pas de pied par défaut, la page 1 loge moins de lignes que la page 2 ; la Lecture, de même (`computePageBreakOffsets`)', async () => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    const hfBefore = HeaderFooterPreview.getHeaderFooterData();
    try {
      const lines = Array.from({ length: 110 }, (_, i) => p('Ligne ' + (i + 1), '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/>')).join('');
      const sect = '<w:sectPr><w:footerReference w:type="first" r:id="rIdF1"/><w:titlePg/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>';
      const footer = Array.from({ length: 9 }, (_, i) => p('Pied de première page ' + (i + 1))).join('');
      const out = await imported({ body: lines, sect, footers: { 1: footer } });
      expect('le pied de première page est repris et la première page est différente', out.headerFooter && out.headerFooter.differentFirstPage && /Pied de première page 9/.test(out.headerFooter.footer.first) && !out.headerFooter.footer.default, out.headerFooter);
      PageLayout.setMarginsMm(Object.assign({}, out.page, { wordLayout: undefined }));
      PageLayout.setWordLayout(out.page.wordLayout);
      HeaderFooterPreview.setHeaderFooterData(out.headerFooter);
      await inEditor(out.html);
      await sleep(1200);
      const tiptap = document.querySelector('#editor-container .tiptap');
      const seams = Array.from(document.querySelectorAll('#editor-container .v2-page-band')).map(el => el.getBoundingClientRect().top).sort((a, b) => a - b);
      const paragraphs = Array.from(tiptap.querySelectorAll(':scope > p')).filter(el => /^Ligne \d+$/.test(el.textContent));
      const onPage = (from, to) => paragraphs.filter((el) => { const top = el.getBoundingClientRect().top; return top > from && top < to; }).length;
      expect('au moins deux coutures : trois pages ou plus', seams.length >= 2, seams.length);
      const first = onPage(-Infinity, seams[0]);
      const second = onPage(seams[0], seams[1]);
      expect('la page 1 loge moins de lignes que la page 2 (son pied est plus haut : environ cinq lignes de moins)', second - first >= 4, { first, second });
      const geometry = HeaderFooterPreview.breaksOf(tiptap);
      expect('le calcul des coupures (breaksOf) donne la même place à la première page', geometry.length >= 2, geometry.length);
      // La Lecture : mêmes hauteurs, deux hauteurs de page.
      const host = document.createElement('div');
      host.className = 'reader-content';
      host.style.cssText = 'position:absolute;left:-9999px;top:0;width:300px;';
      host.innerHTML = Array.from({ length: 60 }, () => '<div style="height:20px;margin:0;padding:0">x</div>').join('');
      document.body.appendChild(host);
      try {
        const cuts = ReaderMode.computePageBreakOffsets(host, 400, 300).map(o => o.afterIndex + 1);
        expect('la Lecture : la première page (300 px) loge 5 blocs de 20 px de moins que les suivantes (400 px)', cuts.length >= 3 && (cuts[1] - cuts[0]) - cuts[0] === 5 && cuts[2] - cuts[1] === cuts[1] - cuts[0], cuts);
        const same = ReaderMode.computePageBreakOffsets(host, 400).map(o => o.afterIndex + 1);
        expect('sans hauteur de première page : autant de blocs sur chaque page, comme avant', same.length >= 3 && same[0] === same[1] - same[0] && same[2] - same[1] === same[0], same);
      } finally { host.remove(); }
    } finally {
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
      HeaderFooterPreview.setHeaderFooterData(hfBefore);
      await sleep(300);
    }
    return result(bad);
  });

  // La coupure vue dans l'éditeur réel : un paragraphe qui chevauche le bas de la page se coupe entre deux lignes (avec au moins deux lignes de chaque côté) ; un document qui n'est pas venu de Word reste coupé au paragraphe.
  add('docxImport_word_layout_the_editor_cuts_a_paragraph_between_two_lines', 'dans l\'éditeur réel, un document `wordLayout` coupe le paragraphe qui chevauche le bas de la page ENTRE DEUX LIGNES (deux lignes au moins de chaque côté) et le texte reste d\'une pièce ; sans `wordLayout`, aucune coupure dans le paragraphe', async () => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    try {
      const words = 'la convention précise les engagements des partenaires pour la durée du projet et le suivi des indicateurs'.split(' ');
      const text = n => Array.from({ length: n }, (_, i) => words[i % words.length]).join(' ');
      const long = Array.from({ length: 12 }, (_, i) => p(text(70 + i), '<w:spacing w:after="160"/>')).join('');
      const out = await imported({ body: long });
      PageLayout.setMarginsMm(Object.assign({}, out.page, { wordLayout: undefined }));
      PageLayout.setWordLayout(out.page.wordLayout);
      await inEditor(out.html);
      await sleep(900);
      const spacers = Array.from(document.querySelectorAll('#editor-container .tiptap .pp-line-cut')).filter(el => getComputedStyle(el).display !== 'none');
      expect('une coupure à la ligne est posée dans un paragraphe', spacers.length >= 1, spacers.length);
      const linesOf = (from, to) => {
        const range = document.createRange();
        range.setStart(from.node, from.offset);
        range.setEnd(to.node, to.offset);
        return new Set(Array.from(range.getClientRects()).filter(r => r.width > 0).map(r => Math.round(r.top / 3))).size;
      };
      const spacer = spacers[0];
      if (spacer) {
        const paragraph = spacer.closest('p');
        const before = linesOf({ node: paragraph, offset: 0 }, { node: spacer.parentNode, offset: Array.prototype.indexOf.call(spacer.parentNode.childNodes, spacer) });
        const after = linesOf({ node: spacer.parentNode, offset: Array.prototype.indexOf.call(spacer.parentNode.childNodes, spacer) + 1 }, { node: paragraph, offset: paragraph.childNodes.length });
        expect('au moins deux lignes avant la coupure (orphelines)', before >= 2, before);
        expect('au moins deux lignes après la coupure (veuves)', after >= 2, after);
        expect('la coupure n\'ajoute aucun texte au paragraphe', paragraph.textContent.replace(/\s+/g, ' ').trim().split(' ').length >= 70, paragraph.textContent.length);
        expect('le texte du document reste d\'une pièce (le paragraphe garde son texte entier)', Editor.getHTML().indexOf(text(70)) >= 0, '');
      }
      PageLayout.setWordLayout(null);
      await sleep(900);
      const plain = Array.from(document.querySelectorAll('#editor-container .tiptap .pp-line-cut')).filter(el => getComputedStyle(el).display !== 'none');
      expect('sans mise en page Word, aucune coupure dans un paragraphe', plain.length === 0, plain.length);
    } finally {
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
    }
    return result(bad);
  });

  // Le PDF coupe la page à la ligne où l'éditeur la coupe : un seul long paragraphe en interligne double (l'interligne en plus de la dernière ligne sort dans la marge, comme dans Word : le texte de la ligne seul doit tenir).
  add('docxImport_word_layout_the_pdf_cuts_the_page_on_the_same_line_as_the_editor', 'un long paragraphe en interligne double se coupe sur la même ligne dans l\'éditeur et dans le PDF (lu par pdf.js) : la dernière ligne de la page n\'a besoin que de son texte, le PDF ne la renvoie pas à la page suivante', async (h) => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    try {
      const words = 'la convention précise les engagements des partenaires pour la durée du projet et le suivi des indicateurs'.split(' ');
      const text = Array.from({ length: 700 }, (_, i) => words[i % words.length]).join(' ');
      const out = await imported({ body: p(text, '<w:spacing w:after="0" w:line="480" w:lineRule="auto"/>') });
      // La hauteur utile règle 26 lignes pleines (35,8 px) et une demie (26 px) : la 27e ligne n'a que son texte (17,9 px) dans la place, pas son interligne en plus.
      PageLayout.setMarginsMm(Object.assign({}, out.page, { top: 21.9, bottom: 21.9, wordLayout: out.page.wordLayout }));
      await inEditor(out.html);
      await sleep(900);
      const spacer = Array.from(document.querySelectorAll('#editor-container .tiptap .pp-line-cut')).find(el => getComputedStyle(el).display !== 'none');
      expect('l\'éditeur coupe le paragraphe à la ligne', !!spacer, '');
      if (spacer) {
        const paragraph = spacer.closest('p');
        const range = document.createRange();
        range.setStart(paragraph, 0);
        range.setEndBefore(spacer);
        const tops = new Set(Array.from(range.getClientRects()).filter(r => r.width > 0).map(r => Math.round(r.top / 3)));
        const editorLines = tops.size;
        const pdf = await h.exportPdfContent(Editor.getHTML(), Editor.getHeaderFooterData(), PageLayout.getMarginsPt());
        const gt = await h.extractPdfGroundTruth(pdf.base64);
        const pdfLines = new Set(gt.pages[0].textItems.filter(i => i.str.trim()).map(i => Math.round(i.y / 2))).size;
        expect('le PDF a deux pages au moins', gt.pages.length >= 2, gt.pages.length);
        expect('l\'éditeur garde 27 lignes sur la première page (26 pleines et le texte de la 27e)', editorLines === 27, editorLines);
        expect('autant de lignes sur la première page du PDF que dans l\'éditeur', pdfLines === editorLines, { editorLines, pdfLines });
      }
    } finally {
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
    }
    return result(bad);
  });

  // « Comme Word » (js/row-cut.js) : une ligne de tableau plus haute que la place restante se COUPE entre deux lignes de texte, chaque case à sa ligne (avant : elle passait entière à la page suivante et laissait un grand blanc
  // en bas de la page). Le document : de quoi mettre le tableau au milieu de la première page, une ligne de titres et UNE ligne de deux cases (A : 240 mots numérotés en quatre paragraphes, B : 100 mots en deux).
  const rowCutDocument = () => {
    const numbered = (prefix, from, count) => Array.from({ length: count }, (_, i) => prefix + (from + i)).join(' ');
    const para = text => p(text, '<w:spacing w:before="0" w:after="120"/>');
    const filler = [1, 2, 3, 4, 5, 6].map(n => para('Remplissage ' + n + ' ' + 'mot texte '.repeat(40))).join('');
    const cellA = [0, 60, 120, 180].map(from => para(numbered('a', from, 60))).join('');
    const cellB = [0, 90, 180].map(from => para(numbered('b', from, 90))).join('');
    const title = tr([tc(p('Titre A', '<w:spacing w:after="0"/>'), '<w:tcW w:w="4536" w:type="dxa"/>'), tc(p('Titre B', '<w:spacing w:after="0"/>'), '<w:tcW w:w="4536" w:type="dxa"/>')], '<w:tblHeader/>');
    const row = tr([tc(cellA, '<w:tcW w:w="4536" w:type="dxa"/>'), tc(cellB, '<w:tcW w:w="4536" w:type="dxa"/>')]);
    return filler + tbl([title, row], { grid: [4536, 4536], style: 'TableGrid', tblPr: '<w:tblW w:w="9072" w:type="dxa"/>' });
  };
  const visibleCellSpacers = () => Array.from(document.querySelectorAll('#editor-container .tiptap td .pp-line-cut')).filter(el => getComputedStyle(el).display !== 'none');
  add('docxImport_word_layout_the_editor_cuts_a_table_row_between_two_lines', 'dans l\'éditeur réel, un document `wordLayout` coupe la ligne de tableau qui chevauche le bas de la page ENTRE DEUX LIGNES DE TEXTE (un espaceur par case qui continue, tout le texte conservé) ; sans `wordLayout`, la ligne passe entière à la page suivante', async () => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    try {
      const out = await imported({ body: rowCutDocument() });
      PageLayout.setMarginsMm(Object.assign({}, out.page, { wordLayout: undefined }));
      PageLayout.setWordLayout(out.page.wordLayout);
      await inEditor(out.html);
      await sleep(1200);
      const spacers = visibleCellSpacers();
      expect('un espaceur de coupure est posé dans chaque case qui continue sur la page suivante (les deux cases)', spacers.length === 2, spacers.length);
      const cells = Array.from(document.querySelectorAll('#editor-container .tiptap tbody tr:last-child td'));
      // Les mots sont numérotés (a0, a1... b0, b1...) : les paragraphes se touchent dans le texte brut (« a59a60 »).
      const wordsOf = text => text.match(/[ab]\d+/g) || [];
      expect('la case A garde ses 240 mots, la case B ses 270 (aucun texte perdu ni doublé)', wordsOf(cells[0].textContent).length === 240 && wordsOf(cells[1].textContent).length === 270, [wordsOf(cells[0].textContent).length, wordsOf(cells[1].textContent).length]);
      const keptBefore = (cell) => {
        const spacer = cell.querySelector('.pp-line-cut');
        if (!spacer) return 0;
        const range = document.createRange();
        range.setStart(cell, 0);
        range.setEndBefore(spacer);
        return wordsOf(range.toString()).length;
      };
      const keptA = keptBefore(cells[0]);
      expect('la page porte une partie de la case A, pas la case entière ni rien', keptA > 14 && keptA < 240, keptA);
      expect('et de la case B', keptBefore(cells[1]) > 14 && keptBefore(cells[1]) < 270, keptBefore(cells[1]));
      expect('le tableau ouvre sa page 2 avec la ligne de titres reprise (au moins deux pages)', HeaderFooterPreview.pageBreaks().length >= 1, HeaderFooterPreview.pageBreaks().length);
      PageLayout.setWordLayout(null);
      await sleep(1200);
      expect('sans mise en page Word, aucune coupure dans une case : la ligne passe entière', visibleCellSpacers().length === 0, visibleCellSpacers().length);
    } finally {
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
    }
    return result(bad);
  });

  // Le PDF ne compte pas les traits du tableau comme le navigateur : à un trait près, la tête d'une ligne coupée tient sur la page pour la Lecture et pas pour pdfmake, qui la passe à la page suivante. Le morceau qui suit
  // (ouvert d'office sur une page) tombait alors sur une troisième page : le PDF avait une page de plus que l'éditeur. Le fichier est le modèle l01 du banc (trois tableaux étroits : centré, retiré, à droite), texte de
  // remplissage inventé ; le troisième tableau est coupé par la Lecture à quelques traits du bas de la page 1.
  const L01_DOCX = 'UEsDBAoAAAAIAJaBi133nVzmGAEAABUDAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbLWSu1LDMBBFf0WjlollKBiGiZ2CRwkU4QM08toW6DXaTUj+nrXzKDI2NFBq7569VystVzvvxBYy2hgqeV2UUkAwsbGhq+T7+nlxJwWSDo12MUAl94ByVS/X+wQomA1YyZ4o3SuFpgevsYgJAittzF4TH3OnkjafugN1U5a3ysRAEGhBwwxZLx+h1RtH4mnH5UOODA6leDg0Dl6V1Ck5azSxrrahuXBZHB0KJsce7G3CK26QatJhUOYN5rkUugvO+uFmQ32a+EgwjYwCM6+8/mwbEG8604v23KC+Ym5UE83GM1T8HHZiG7FtrYEzP0xLORpA5Hf1rjgrXttw2tJsDqS9A/z7FIe5v9sDEQP/EeA4+RRBjd+6/gZQSwMECgAAAAAAloGLXQAAAAAAAAAAAAAAAAYAAABfcmVscy9QSwMECgAAAAgAloGLXZv9N+qtAAAAKQEAAAsAAABfcmVscy8ucmVsc43POw7CMAwG4KtE3mlaBoRQ0y4IqSsqB7ASN61oHkrCo7cnAwNFDIy2f3+W6/ZpZnanECdnBVRFCYysdGqyWsClP232wGJCq3B2lgQsFKFt6jPNmPJKHCcfWTZsFDCm5A+cRzmSwVg4TzZPBhcMplwGzT3KK2ri27Lc8fBpwNpknRIQOlUB6xdP/9huGCZJRydvhmz6ceIrkWUMmpKAhwuKq3e7yCzwpuarF5sXUEsDBAoAAAAAAJaBi10AAAAAAAAAAAAAAAAFAAAAd29yZC9QSwMECgAAAAgAloGLXT7aTMNhBgAA+B8AABEAAAB3b3JkL2RvY3VtZW50LnhtbN1Z3XLUNhR+Fc3es04KhXSHDQMEGDqlzRBarrWy1lFGlowk7yZ9A56ks/fc9dIv1iNLso4XAikDmPZivf6Rjr7zo/On+w8ua0k23Fih1XJ2OD+YEa6YLoWqlrPfXz29dTQj1lFVUqkVX86uuJ09OL6/XZSatTVXjgABZRfb5ezcuWZRFJad85rauW64gm9rbWrq4NFUxVabsjGacWuBfi2LHw4O7hY1FWoWyZibkNHrtWD8JAIIRAyX1AEP9lw0NlHbNjchVxq6RXDGIE/Cx0SRfgZBzF8j2GdQgFmuNTwR2SxnrVGLOP9WLZjRVq/dLabrxaaWaZz+2LggxPg38xpd6fLK/zf+YvylV+7CNpSB5hvDLTcbGPtCK7AIR2oNViFct7Ok222obHsNEH7JDQOiJHDkXzVCakcrTky3q+AFlWQFYua0vSSOGyOcFobPyWOtNqBSP0XyPATw+mXIWiiqGO/NLlMCZTXain5WCUC41E0TBg1Q4MFw4EDx1tj0JCws+ZKDeAz8iDNU2TU3DkEaMVa2sCgnlPWG5hFmDrmqgL9+UaqUH5ZG19p0f3neG2ocVxSoenk5upLC2jCl0i3swZ65LCuhWLuiDhDP7xegjGN/Nf21uZGeTpFg9hZEqis1GDo4AC/RVvmx3h2EYVZUinrTQ8IBPLoBzhTxy3jhNt07LIs5eWT4hruRukrRyO5d7ReM8sm0Gawc7aSnlNfKSKLwjKAYFaOSq9IA/H3lACe9VwMW5+SsXSWzWgVohjPuHChCqFKwXsgW0UWziQQWVW9CFxxsEUuu2zHhHSfiAITfwPoga/5hrbmVjH+nJt6cuSvgersAS1vOXvmpz4woZ0X8/Bo+gXv98c4BOGd4c9WAlstLGgZcsDQTYILh+rfFmL6n5m8r+H+sZSB3eATkin/7uhgRdGEFFq5xPfYaTdnHW+SBnzTfh1GV2IyAUQ37NtjZB+RbZDhfB9TPvFVgNtnwJkHx0DjB/E4B56W01JXg0bI/AqcYFPZV1fYcrFBKDhHL/xHlt7WWVz1U8ablpAYvNJX6sEtkWjHZTgblpNtB4LdgTKWwAdQ6O5Lp9fgE/LxN/nQSCb1MTnpii6kMrWsIWDmKoGhmu5039huprBjc/yeXPRvI7oduC+HR+eSnz6ZsKx1kjaPkIkYqsG8/lOjVhae0tigX2U8HgoBxcONB/cAxpHpz8ttAZK1VaVGM9m4nRWkx3vsNfGj8tA2gQuJDy2Q6e3PHj3Pyq58XYY79yXVJ3pCnBFZydB8m4OBf5u0YMonr/emXD+Iw4Lkqo8Ue3r7zQYv970f0EzBPFjdQukMJ08heJtnsv9Ch6Jhk/We4DgDzNQI2KuSgqD6YPjD4nUih8LqyowR8JSSdyEWP3AHT3d+ocpgmP4vioTFPU99DQEchJVVJ2fuWUHNOF+kf5iJ5ahdwirYdKjq/aHBHbQ6hrBOudUOPI5WbQxsApx1JSWm075h4ax9Kd0ObRoM6c6TPnjaH6RRHM70hJGJ3rN5PPhK6nFOg8D/q3+QeCw73eV6iFKOt6oFQOWCDhdtSQO7hl0gtmrC3x5i+dZltRHXu/j8x+VFqsoW2zDTbP7mj3AqcAkb3Nvf6cGqI2oGrtqy+hyK7e/umFQ3f73dKOlXaNG28PRGyDVXGx5um3zjgDhUHZQyCb7czPTKcNeW+8SSCexG9baoVcSN6DHoSeI98TjnqcpVJ0180IL/KOxxt9r2KNNbC5CK0APGxw7jyxELc26CIeuqeoy7y0JBKPfJ9BNFPhoIWAFyALyIn4yVy6EftAdy1Hi09Ajdkg2mhjC01zOfkD9SCRacwiDN05PH+uY9QSm/C5ARjSD5SToAPXRKJOXnaNx4GkrjjEfIC3LXH1dNYOzlXSje4wYy2Ju41pzQl5VfdLvjfoIl8DFTHo7Fri6GbGOOgBpQD5RMGLMDsYIK9YMGlEq0/U5mTJzkfQ6oaZJD9JsoThwO4wOaeNSJzzejy/oz6GikFqQy10Ab9B4tGxoL7UfmADZOJ5zm5CxdEj0+ORtUhkh5uXKH5mPon6u7twsKk6Muqsz9TA+eng7ve7Z3D/d2j20ch02uqF9R4Z6gbeH/n8J4f0ieT+XGlndN1fpZ8jb6ec1pys5zdOzjyj2utHXqsWtc/pgwyQSvSyW6RD+2P/wFQSwMECgAAAAgAloGLXV5ZkcgMAwAAcAwAAA8AAAB3b3JkL3N0eWxlcy54bWzFVl9P2zAQ/yqR30vSFHWoIiAG6kBiDCG2d9dxGm+OndlOA3z62Y6dpk0bqrJpT8n9v/v5zufzy5eCBissJOEsAeOTCASYIZ4StkzA9+f56AwEUkGWQsoZTsArluDy4ryeSfVKsQy0OZOzOgG5UuUsDCXKcQHlCS8x07KMiwIqTYplWHORloIjLKX2XtAwjqJpWEDCgHMjDnHDs4wgfMNRVWCmGicCU6h0BTInpfTe6vIQd6mAdSedzSRvGqH3CI9w2K2vJOgID9pKVQJ7J6sEVILNnP2oIEhwyTM1QryYrQrq9fiQXgOi+wBznilHNziDFVXSkOJRONJR9jPnTMmgnkGJCEnAlSBQx6tn+RWTXRpDqa4kgR0Wkp4Ibfu8ad4K0gTEsedcy20ehWzpeZkYzZ8MO3T5hNtZltuUdVtCRKyXBdYg6xaOTDowU1i32zi2FCWmt+PTlniqqGbASnEXsXQRuzHCHmp2KLQL9Vpq8xIKuBSwzI3XtFHTIQ1lFe/SBDyYc6f2BBgssC/WsS0Iv+e2N5o8rGE/FMp1LKRLGgjlEn30WZnD7AV2SkGrFVi1weAKLigeCPxs5IOFBlalKVctaHNy+ueOpVqxdmfWREtfYKt4jSn9ChttXu5XpThTjXQcne2QL7hSvNhvL8gyH3AQbiYTtkXsx2yjN1qkbjE0N++4B1PeCIKxyxdKnH5ju7qF4Rc13EXtaPzCuHzQ6qEn7nXny3D31Eym23NjFXmlzLzcr6gPGnUnpr06FltTP4m3RvkYnOK9OMX/DSd3iTiczvbCND4Ipnj6F2Ca7IVp8s9g2gFM1AVmuheYeAAYsg3P6UfgeSaK4h42Dfc9XHbUvy7Z1WhawSr8RN4F0k8WfUkfNCEfOvp7Itc3fa9GI11f8e8W6xIl9jY2d2kCPsUbc37ActhcB18ESfvQG0lgRbtS6u6R3qr4rB9u+hm7XgXWxDziXPi3BJzaH31M/hWAOOVivefbRXGUbbtEjrL2K+YoY6KfXym+/Zj5j+PMw034dy0//ycv/gBQSwMECgAAAAgAloGLXacgIDATAQAAlAIAABEAAAB3b3JkL3NldHRpbmdzLnhtbJ2SzU7EIBDHX6Xh3lJNNIa0u5eNN0/qAyClWxJgCDMt7tvL2tauMTGbPQEz8//NF83+09li0hEN+JbdVTUrtFfQGX9s2fvbc/nECiTpO2nB65adNLL9rkkCNVEOwiIDPIrUsoEoCM5RDdpJrCBon309RCcpP+ORJ4hdiKA0YpY6y+/r+pE7aTxbMPEaDPS9UfoAanTa0wyJ2krKPeBgAq60FK7BdVGmi3J+F3mYnStR3gC87C8YdQMhq2iMeoVMLRujF4u+dEZFQOipVODE5OwaB//FzUNcDnbeaLYGSdvtdd5wkYSXLq9+tpoPYw2dXqDL9SQxRvOnoZ9EVZYs2/oe61kwSZv/2QPju4ZvOfn2oXZfUEsDBAoAAAAAAJaBi10AAAAAAAAAAAAAAAALAAAAd29yZC9fcmVscy9QSwMECgAAAAgAloGLXYT/wOm7AAAAnQEAABwAAAB3b3JkL19yZWxzL2RvY3VtZW50LnhtbC5yZWxzrZDNCsIwEIRfJezdplUQkaZeRPAq9QFCuv3BNgnZVezbG1ChhR48eJxd5pth8sNz6MUDA3XOKsiSFARa46rONgqu5Wm1A0GsbaV7Z1HBiASHIr9grzlaqO08iciwpKBl9nspybQ4aEqcRxs/tQuD5ihDI702N92gXKfpVoYpA+ZMca4UhHOVgShHj7+wXV13Bo/O3Ae0vBAhicc+1helDg2ygrdOIgfkcvzmr/HIHGedFvhcvhXkbNbiBVBLAQIUAAoAAAAIAJaBi133nVzmGAEAABUDAAATAAAAAAAAAAAAAAAAAAAAAABbQ29udGVudF9UeXBlc10ueG1sUEsBAhQACgAAAAAAloGLXQAAAAAAAAAAAAAAAAYAAAAAAAAAAAAQAAAASQEAAF9yZWxzL1BLAQIUAAoAAAAIAJaBi12b/TfqrQAAACkBAAALAAAAAAAAAAAAAAAAAG0BAABfcmVscy8ucmVsc1BLAQIUAAoAAAAAAJaBi10AAAAAAAAAAAAAAAAFAAAAAAAAAAAAEAAAAEMCAAB3b3JkL1BLAQIUAAoAAAAIAJaBi10+2kzDYQYAAPgfAAARAAAAAAAAAAAAAAAAAGYCAAB3b3JkL2RvY3VtZW50LnhtbFBLAQIUAAoAAAAIAJaBi11eWZHIDAMAAHAMAAAPAAAAAAAAAAAAAAAAAPYIAAB3b3JkL3N0eWxlcy54bWxQSwECFAAKAAAACACWgYtdpyAgMBMBAACUAgAAEQAAAAAAAAAAAAAAAAAvDAAAd29yZC9zZXR0aW5ncy54bWxQSwECFAAKAAAAAACWgYtdAAAAAAAAAAAAAAAACwAAAAAAAAAAABAAAABxDQAAd29yZC9fcmVscy9QSwECFAAKAAAACACWgYtdhP/A6bsAAACdAQAAHAAAAAAAAAAAAAAAAACaDQAAd29yZC9fcmVscy9kb2N1bWVudC54bWwucmVsc1BLBQYAAAAACQAJAB8CAACPDgAAAAA=';
  add('docxImport_word_layout_the_pdf_never_has_more_pages_than_the_editor_when_a_cut_row_head_is_pushed', 'le modèle l01 du banc (trois tableaux étroits dont le dernier est coupé par la Lecture en bas de la page 1) : le PDF a le même nombre de pages que l\'éditeur (2), pas une page de plus', async (h) => {
    await ready();
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    try {
      const bytes = Uint8Array.from(atob(L01_DOCX), ch => ch.charCodeAt(0));
      const out = await DocxImport.fromBuffer(bytes.buffer);
      PageLayout.setMarginsMm(Object.assign({}, out.page, { wordLayout: undefined }));
      PageLayout.setWordLayout(out.page.wordLayout);
      await inEditor(out.html);
      Editor.setHeaderFooterData(out.headerFooter || { enabled: false, differentFirstPage: false, header: { default: '', first: '' }, footer: { default: '', first: '' } });
      await sleep(1200);
      const editorPages = HeaderFooterPreview.pageBreaks().length + 1;
      const pdf = await h.exportPdfContent(Editor.getHTML(), Editor.getHeaderFooterData(), PageLayout.getMarginsPt());
      const gt = await h.extractPdfGroundTruth(pdf.base64);
      expect('l\'éditeur a deux pages', editorPages === 2, editorPages);
      expect('le PDF n\'a pas de page de plus que l\'éditeur', gt.pages.length <= editorPages, { editorPages, pdfPages: gt.pages.length });
    } finally {
      Editor.setHeaderFooterData({ enabled: false, differentFirstPage: false, header: { default: '', first: '' }, footer: { default: '', first: '' } });
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
    }
    return result(bad);
  });

  // La Lecture coupe la ligne au même endroit que l'éditeur : mêmes mots de la case A sur la première page, un espaceur par case qui continue, tout le texte conservé.
  add('docxImport_word_layout_the_reader_cuts_a_table_row_where_the_editor_cuts_it', 'la Lecture d\'un document `wordLayout` coupe la ligne de tableau entre les mêmes lignes de texte que l\'éditeur (mêmes mots de la case A avant l\'espaceur, une coupure par case qui continue)', async (h) => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    try {
      const out = await imported({ body: rowCutDocument() });
      PageLayout.setMarginsMm(Object.assign({}, out.page, { wordLayout: undefined }));
      PageLayout.setWordLayout(out.page.wordLayout);
      await inEditor(out.html);
      await sleep(1200);
      const wordsOf = text => text.match(/[ab]\d+/g) || [];
      const keptBefore = (cell) => {
        const spacer = cell && cell.querySelector('.pp-line-cut');
        if (!spacer) return -1;
        const range = document.createRange();
        range.setStart(cell, 0);
        range.setEndBefore(spacer);
        return wordsOf(range.toString()).length;
      };
      const editorCells = Array.from(document.querySelectorAll('#editor-container .tiptap tbody tr:last-child td'));
      const editorKept = editorCells.map(keptBefore);
      expect('l\'éditeur coupe les deux cases', editorKept.every(count => count > 0), editorKept);
      await h.renderReaderMode(Editor.getHTML(), null);
      await sleep(600);
      const readerCells = Array.from(document.querySelectorAll('#reader-container .reader-content tbody tr:last-child td'));
      const readerKept = readerCells.map(keptBefore);
      expect('la Lecture pose un espaceur dans chacune des deux cases', readerKept.length === 2 && readerKept.every(count => count > 0), readerKept);
      expect('autant de mots avant la coupure dans la Lecture que dans l\'éditeur, case par case', JSON.stringify(readerKept) === JSON.stringify(editorKept), { editorKept, readerKept });
      expect('aucun texte perdu : 240 mots dans la case A, 270 dans la case B', readerCells.length === 2 && wordsOf(readerCells[0].textContent).length === 240 && wordsOf(readerCells[1].textContent).length === 270, readerCells.map(cell => wordsOf(cell.textContent).length));
      const seam = document.querySelector('#reader-container .v2-page-seam-cap, #reader-container .v2-page-band');
      expect('la couture de la page est posée', !!seam, '');
    } finally {
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
      const reader = document.getElementById('reader-container');
      if (reader) reader.style.display = 'none';
    }
    return result(bad);
  });

  // Le PDF coupe la ligne à la ligne de texte où l'éditeur la coupe, case par case (lu par pdf.js) : autant de mots de la case A sur la première page, et la page suivante reprend à son mot suivant.
  add('docxImport_word_layout_the_pdf_cuts_a_table_row_where_the_editor_cuts_it', 'le PDF d\'un document `wordLayout` coupe la ligne de tableau entre les mêmes lignes de texte que l\'éditeur : mêmes mots de la case A sur la page 1, la page 2 reprend au mot suivant, aucun texte perdu', async (h) => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    try {
      const out = await imported({ body: rowCutDocument() });
      PageLayout.setMarginsMm(Object.assign({}, out.page, { wordLayout: out.page.wordLayout }));
      PageLayout.setWordLayout(out.page.wordLayout);
      await inEditor(out.html);
      await sleep(1200);
      const cellA = document.querySelector('#editor-container .tiptap tbody tr:last-child td');
      const spacer = cellA && cellA.querySelector('.pp-line-cut');
      expect('l\'éditeur coupe la case A', !!spacer, '');
      if (spacer) {
        const range = document.createRange();
        range.setStart(cellA, 0);
        range.setEndBefore(spacer);
        const editorWords = range.toString().match(/a\d+/g) || [];
        const pdf = await h.exportPdfContent(Editor.getHTML(), Editor.getHeaderFooterData(), PageLayout.getMarginsPt());
        const gt = await h.extractPdfGroundTruth(pdf.base64);
        const wordsOnPage = (page, prefix) => gt.pages[page].textItems.flatMap(item => item.str.split(/\s+/)).filter(word => new RegExp('^' + prefix + '\\d+$').test(word));
        const pageOneA = wordsOnPage(0, 'a');
        expect('le PDF a deux pages au moins', gt.pages.length >= 2, gt.pages.length);
        expect('autant de mots de la case A sur la première page du PDF que dans l\'éditeur', pageOneA.length === editorWords.length, { editor: editorWords.length, pdf: pageOneA.length });
        const pageTwoA = wordsOnPage(1, 'a');
        expect('la page 2 reprend la case A au mot suivant', pageTwoA[0] === 'a' + editorWords.length, pageTwoA.slice(0, 3));
        expect('les 240 mots de la case A sont dans le PDF, une fois chacun', gt.pages.reduce((sum, page, index) => sum + wordsOnPage(index, 'a').length, 0) === 240, '');
        expect('les 270 mots de la case B aussi', gt.pages.reduce((sum, page, index) => sum + wordsOnPage(index, 'b').length, 0) === 270, '');
        const titles = gt.pages.map(page => (page.textItems.map(item => item.str).join(' ').match(/Titre\s*A/g) || []).length);
        expect('la ligne de titres est reprise en haut de la page 2', titles[0] === 1 && titles[1] === 1, titles);
      }
    } finally {
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
    }
    return result(bad);
  });

  // Sans ligatures comme l'éditeur : la Lecture et l'hôte de mesure du PDF mesuraient le texte AVEC (« fi », « fl » plus étroits) : un paragraphe à la limite de la ligne y avait une ligne de moins que dans l'éditeur, Word
  // et pdfmake, et la coupure d'une ligne de tableau tombait une ligne plus bas dans le PDF (banc c07).
  add('docxImport_word_layout_the_reader_and_the_pdf_measure_host_have_no_ligatures_like_the_editor', 'la Lecture (`.reader-content`) et l\'hôte de mesure du PDF (`.pdf-measure-host`) coupent les ligatures comme l\'éditeur : mêmes largeurs de texte, mêmes coupures de ligne', async () => {
    const { bad, expect } = checker();
    const editorStyle = getComputedStyle(document.querySelector('#editor-container .tiptap'));
    expect('l\'éditeur n\'a pas de ligatures (la référence)', editorStyle.fontVariantLigatures === 'none', editorStyle.fontVariantLigatures);
    ['reader-content', 'pdf-measure-host'].forEach((name) => {
      const host = document.createElement('div');
      host.className = name;
      host.style.cssText = 'position:absolute;left:-9999px;top:0;width:300px;';
      host.textContent = 'fi fl office';
      document.body.appendChild(host);
      try {
        const style = getComputedStyle(host);
        expect('.' + name + ' : font-variant-ligatures: none', style.fontVariantLigatures === 'none', style.fontVariantLigatures);
        expect('.' + name + ' : font-feature-settings "liga" 0', /"liga"\s*0/.test(style.fontFeatureSettings), style.fontFeatureSettings);
      } finally { host.remove(); }
    });
    return result(bad);
  });

  // Une image qui finit de charger juste après la dernière pagination (taille de la feuille déjà celle d'après, aucun observateur ne bouge) : les coupures restaient celles d'avant (un paragraphe finissait dans la
  // marge basse de la page, la coupure tombait quatre lignes plus loin que dans Word et le PDF, vu sur « image en ligne »). L'éditeur repagine à l'arrivée de l'image.
  add('docxImport_word_layout_the_editor_repaginates_when_an_image_finishes_loading', 'dans l\'éditeur réel, une image qui finit de charger fait refaire la pagination même si la feuille garde sa taille, et aucune ligne de texte ne reste dans la bande de la couture', async () => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    try {
      const para = n => p('Paragraphe ' + n + ' ' + 'mot texte '.repeat(45), '<w:spacing w:before="0" w:after="120"/>');
      const body = [1, 2, 3].map(para).join('') + p(drawing({ rid: 'rIdImg1', w: 240, h: 100 }), '<w:jc w:val="center"/><w:spacing w:before="120" w:after="120"/>') + [4, 5, 6, 7, 8, 9, 10, 11, 12].map(para).join('');
      const out = await imported({ body, media: { 'image1.png': RED_BLUE() }, docRels: [IMAGE_REL('rIdImg1', 'image1.png')] });
      PageLayout.setMarginsMm(Object.assign({}, out.page, { wordLayout: out.page.wordLayout }));
      await inEditor(out.html);
      await sleep(1800);
      const overlay = document.querySelector('#editor-container .v2-pagination-overlay');
      const img = document.querySelector('#editor-container .tiptap img');
      expect('une image et le calque de pagination', !!(overlay && img), '');
      if (overlay && img) {
        // Chaque pagination vide le calque : un repère qu'on y pose disparaît quand elle a eu lieu.
        const mark = document.createElement('i');
        mark.className = 'test-paginated-mark';
        overlay.appendChild(mark);
        img.dispatchEvent(new Event('load'));
        await sleep(900);
        expect('la pagination est refaite quand l\'image finit de charger', !overlay.contains(mark), '');
      }
      const band = document.querySelector('#editor-container .v2-page-band');
      expect('une couture entre deux pages', !!band, '');
      if (band) {
        const box = band.getBoundingClientRect();
        const inside = [];
        document.querySelectorAll('#editor-container .tiptap > p').forEach((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          Array.from(range.getClientRects()).filter(r => r.width > 0 && r.height > 4).forEach((r) => { if (r.bottom > box.top + 2 && r.top < box.bottom - 2) inside.push({ text: el.textContent.slice(0, 14), top: Math.round(r.top), bottom: Math.round(r.bottom) }); });
        });
        expect('aucune ligne de texte dans la bande de la couture', inside.length === 0, { band: [Math.round(box.top), Math.round(box.bottom)], inside: inside.slice(0, 4) });
      }
    } finally {
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
    }
    return result(bad);
  });

  // Un paragraphe qui porte un exposant ou un indice : le PDF règle sa hauteur de ligne comme celle des autres (avant, il gardait celle d'un texte de l'éditeur : trois lignes de dérive sur une page).
  add('docxImport_word_layout_the_pdf_keeps_the_line_height_of_a_paragraph_with_a_superscript', 'un paragraphe Word à exposants et à indices garde dans le PDF la hauteur de ligne de l\'éditeur : l\'écart entre le texte avant et le texte après (lu par pdf.js) est celui de l\'éditeur', async (h) => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    try {
      const sup = '<w:vertAlign w:val="superscript"/>';
      const line = 'Texte courant du paragraphe avec un exposant ';
      const body = p('Avant', '<w:spacing w:after="0"/>')
        + p(r(line) + r('2', sup) + r(' et un indice ') + r('i', '<w:vertAlign w:val="subscript"/>') + r(' dans une ligne assez longue pour revenir à la ligne une fois, puis une deuxième fois, jusqu\'à la fin du paragraphe de l\'essai.'), '<w:spacing w:after="0"/>')
        + p('Après', '<w:spacing w:after="0"/>');
      const out = await imported({ body });
      PageLayout.setMarginsMm(Object.assign({}, out.page, { wordLayout: out.page.wordLayout }));
      await inEditor(out.html);
      await sleep(600);
      const ps = Array.from(document.querySelectorAll('#editor-container .tiptap p'));
      const top = (text) => { const range = document.createRange(); range.selectNodeContents(ps.find(el => el.textContent.indexOf(text) === 0)); return range.getClientRects()[0].top * 0.75; };
      const editor = top('Après') - top('Avant');
      const pdf = await h.exportPdfContent(Editor.getHTML(), Editor.getHeaderFooterData(), PageLayout.getMarginsPt());
      const gt = await h.extractPdfGroundTruth(pdf.base64);
      const items = gt.pages[0].textItems;
      const y = text => (items.find(i => i.str.trim() === text) || {}).y;
      const inPdf = y('Après') - y('Avant');
      expect('les deux textes sont dans le PDF', Number.isFinite(inPdf), { avant: y('Avant'), apres: y('Après') });
      expect('l\'écart du PDF est celui de l\'éditeur, à 1 pt près', near(inPdf, editor, 1), { editor, pdf: inPdf });
    } finally {
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
    }
    return result(bad);
  });

  // Où Word met la puce ou le numéro : à `retrait − suspension` du bord, le texte au retrait (avant, collés au texte), avec le texte du numéro du niveau (« Article 1 », « 1.1 », « a) ») et le vrai signe de la puce (« ▪ », « o »).
  const lvlAt = (level, fmt, text, left, hanging) => `<w:lvl w:ilvl="${level}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${esc(text)}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${left}" w:hanging="${hanging}"/></w:pPr></w:lvl>`;
  const ARTICLES = '<w:abstractNum w:abstractNumId="7">' + [lvlAt(0, 'decimal', 'Article %1', 0, 0), lvlAt(1, 'decimal', '%1.%2', 567, 567), lvlAt(2, 'lowerLetter', '(%3)', 1134, 567)].join('') + '</w:abstractNum><w:num w:numId="8"><w:abstractNumId w:val="7"/></w:num>';
  add('docxImport_list_markers_keep_their_hang_text_and_sign_from_word', 'la suspension de chaque liste (`data-list-hang`), le texte du numéro (« Article %n », « %* », « (%n) »), le signe réel de la puce (« o », « ▪ »), le retrait négatif d\'une sous-liste et le cran de tabulation d\'un numéro sans suspension sont repris ; rien n\'est compté au rapport', async () => {
    const { bad, expect } = checker();
    const bullets = await imported({ body: p('Un', pStyle('ListParagraph') + numPr(1, 0)) + p('Sous', pStyle('ListParagraph') + numPr(1, 1)) + p('Carré', pStyle('ListParagraph') + numPr(1, 2)), numbering: NUMBERING });
    const outer = sectionOf(bullets).querySelector('ul');
    expect('la puce du niveau 1 est à 18 pt à gauche du texte (suspension 360 vingtièmes)', !!outer && outer.getAttribute('data-list-hang') === '18' && outer.getAttribute('data-list-left') === '36', outer && outer.outerHTML.slice(0, 160));
    expect('le niveau 2 garde le « o » de Word et le niveau 3 le carré « ▪ »', !!sectionOf(bullets).querySelector('ul[data-bullet-char="o"][data-list-hang="18"] ul[data-bullet-char="▪"][data-list-hang="18"]'), bullets.html);
    const articles = await imported({ body: p('Coût', numPr(8, 0)) + p('Premier', numPr(8, 1)) + p('Alinéa', numPr(8, 2)) + p('Second', numPr(8, 1)), numbering: ARTICLES });
    const top = sectionOf(articles).querySelector('ol');
    expect('« Article %1 » sans suspension : le texte au cran de tabulation suivant (72 pt), le numéro à 0', !!top && top.getAttribute('data-num-text') === 'Article %n' && top.getAttribute('data-list-left') === '72' && top.getAttribute('data-list-hang') === '72', top && top.outerHTML.slice(0, 200));
    const second = top && top.querySelector('ol');
    expect('« %1.%2 » : les numéros de tous les niveaux (%*), le texte à 28,35 pt du bord du document : 43,65 pt à gauche du point qui porte la liste', !!second && second.getAttribute('data-num-text') === '%*' && second.getAttribute('data-list-hang') === '28.35' && second.getAttribute('data-list-left') === '-43.65', second && second.outerHTML.slice(0, 200));
    const third = second && second.querySelector('ol');
    expect('« (%3) » : lettres entre parenthèses', !!third && third.getAttribute('data-num-text') === '(%n)' && third.getAttribute('data-number-style') === 'alpha', third && third.outerHTML.slice(0, 200));
    expect('rien au rapport : ces numérotations sont écrites telles quelles', countOf(articles.report, 'numbering') === 0, articles.report);
    return result(bad);
  });

  add('docxImport_word_layout_list_markers_sit_left_of_the_text_in_the_editor', 'dans l\'éditeur réel, le signe d\'une liste de Word est une boîte large comme la suspension qui sort à gauche du texte (le `::marker` du navigateur est vide), avec le numéro écrit comme Word : « • », « Article 1 », « 1.2 », « a) »', async () => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    try {
      const out = await imported({ body: p('Un', pStyle('ListParagraph') + numPr(1, 0)) + p('Coût', numPr(8, 0)) + p('Premier', numPr(8, 1)) + p('Second', numPr(8, 1)) + p('Alinéa', numPr(8, 2)), numbering: NUMBERING + ARTICLES });
      PageLayout.setMarginsMm(Object.assign({}, out.page, { wordLayout: out.page.wordLayout }));
      await inEditor(out.html);
      await sleep(300);
      const tip = el => getComputedStyle(el, '::before');
      const first = document.querySelector('#editor-container .tiptap ul[data-list-hang] > li > p');
      expect('une puce : « • », boîte de 24 px (18 pt) qui sort de 24 px à gauche du texte', !!first && /^"•\s?"$/.test(tip(first).content) && Math.abs(parseFloat(tip(first).minWidth) - 24) < 0.1 && Math.abs(parseFloat(tip(first).marginLeft) + 24) < 0.1, first && { content: tip(first).content, min: tip(first).minWidth, margin: tip(first).marginLeft });
      expect('le « ::marker » du navigateur est vide (pas de puce en double)', !!first && getComputedStyle(first.parentElement, '::marker').content === 'none', first && getComputedStyle(first.parentElement, '::marker').content);
      // Le navigateur rend le contenu avec ses compteurs non calculés : ce sont eux qu'on lit (leur valeur, « Article 1 », « 1.1 », « (a) », est celle du PDF, essai suivant).
      const texts = Array.from(document.querySelectorAll('#editor-container .tiptap ol[data-list-hang] > li > p:first-child')).map(el => tip(el).content);
      expect('les numéros écrits comme Word : « Article » et le compteur, « 1.1 » (tous les niveaux), « (a) » en lettres', texts.length === 4 && /^"Article " counter\(list-item\)/.test(texts[0]) && /^counters\(list-item, "\."\)/.test(texts[1]) && /^counters\(list-item, "\."\)/.test(texts[2]) && /^"\(" counter\(list-item, lower-alpha\) "\) "/.test(texts[3]), texts);
    } finally {
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
    }
    return result(bad);
  });

  add('docxImport_word_layout_the_pdf_list_markers_sit_at_the_hang', 'dans le PDF, la puce et le numéro d\'une liste de Word sont à la suspension à gauche du texte (18 pt pour une puce, 28,35 pt pour « 1.1 »), pas collés à lui', async (h) => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    try {
      const out = await imported({ body: p('Puce un', pStyle('ListParagraph') + numPr(1, 0)) + p('Coût', numPr(8, 0)) + p('Premier alinéa', numPr(8, 1)), numbering: NUMBERING + ARTICLES });
      PageLayout.setMarginsMm(Object.assign({}, out.page, { wordLayout: out.page.wordLayout }));
      await inEditor(out.html);
      await sleep(300);
      const pdf = await h.exportPdfContent(Editor.getHTML(), Editor.getHeaderFooterData(), PageLayout.getMarginsPt());
      const gt = await h.extractPdfGroundTruth(pdf.base64);
      const items = gt.pages[0].textItems;
      const at = test => items.find(item => test(item.str));
      const bullet = at(str => str.trim() === '•');
      const text = at(str => str.indexOf('Puce') === 0);
      expect('la puce et le texte sont dans le PDF', !!bullet && !!text, items.map(i => i.str));
      expect('la puce est 18 pt à gauche du texte', !!bullet && !!text && Math.abs((text.x - bullet.x) - 18) < 0.8, bullet && text && { puce: bullet.x, texte: text.x });
      const number = at(str => str.trim() === '1.1');
      const second = at(str => str.indexOf('Premier') === 0);
      expect('« 1.1 » est 28,35 pt à gauche du texte du point', !!number && !!second && Math.abs((second.x - number.x) - 28.35) < 0.8, number && second && { numero: number.x, texte: second.x });
    } finally {
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
    }
    return result(bad);
  });

  // Le retrait à DROITE d'un paragraphe de Word (`w:ind w:right`) : repris (`data-indent-right`, `padding-right`) hors d'une liste et d'un paragraphe de droite à gauche, et suivi par l'éditeur et le PDF (le
  // texte y revient à la ligne `retrait` plus tôt : sans lui, la note de cadrage et toute citation en retrait se coupaient autrement que dans Word, 100 px d'écart sur une page).
  const LONG_RIGHT = 'mot texte '.repeat(60);
  add('docxImport_the_right_indent_of_a_free_paragraph_is_kept', 'le retrait à droite d\'un paragraphe (titre, case de tableau) de Word est repris (data-indent-right en points, padding-right) et n\'est plus compté perdu ; celui d\'un point de liste ou d\'un paragraphe de droite à gauche reste compté', async () => {
    const { bad, expect } = checker();
    const out = await imported({
      body: p('Texte à droite', '<w:ind w:right="2880"/>')
        + p('Titre à droite', pStyle('Heading1') + '<w:ind w:right="720"/>')
        + tbl([tr([tc(p('En case', '<w:ind w:right="360"/>'))])], { grid: [4000] })
        + p('Point de liste', pStyle('ListParagraph') + numPr(1, 0) + '<w:ind w:right="720"/>')
        + p('Droite à gauche', '<w:bidi/><w:ind w:right="720"/>')
        + p('Sans retrait'),
      numbering: NUMBERING,
    });
    const paragraph = text => (out.html.match(new RegExp('<(?:p|h[1-6])[^>]*>(?:<span[^>]*>)?' + text)) || [''])[0];
    expect('144 pt (2880 vingtièmes) à droite du premier paragraphe', /data-indent-right="144"/.test(paragraph('Texte à droite')) && /padding-right: 144pt/.test(paragraph('Texte à droite')), out.html);
    expect('36 pt à droite du titre', /data-indent-right="36"/.test(paragraph('Titre à droite')), paragraph('Titre à droite'));
    expect('18 pt à droite dans une case', /data-indent-right="18"/.test(paragraph('En case')), paragraph('En case'));
    expect('le point de liste n\'en porte pas', !/data-indent-right/.test(paragraph('Point de liste')) && out.html.indexOf('Point de liste') > 0, out.html);
    expect('le paragraphe de droite à gauche n\'en porte pas', !/data-indent-right/.test(paragraph('Droite à gauche')), paragraph('Droite à gauche'));
    expect('un paragraphe sans retrait n\'en porte pas', !/data-indent-right/.test(paragraph('Sans retrait')), paragraph('Sans retrait'));
    expect('seuls le point de liste et le paragraphe de droite à gauche sont comptés', countOf(out.report, 'rightIndent') === 2, out.report);
    return result(bad);
  });

  add('docxImport_word_layout_the_editor_wraps_the_text_at_the_right_indent', 'dans l\'éditeur réel, le texte d\'un paragraphe de Word à retrait droit de 144 pt revient à la ligne 192 px avant le bord droit de la feuille (et le texte d\'un paragraphe sans retrait va jusqu\'au bord)', async () => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    try {
      const out = await imported({ body: p(r(LONG_RIGHT), '<w:ind w:right="2880"/>') + p(r(LONG_RIGHT)) });
      PageLayout.setMarginsMm(Object.assign({}, out.page, { wordLayout: out.page.wordLayout }));
      await inEditor(out.html);
      await sleep(300);
      const [narrow, wide] = Array.from(document.querySelectorAll('#editor-container .tiptap > p'));
      expect('deux paragraphes', !!narrow && !!wide, document.querySelector('#editor-container .tiptap') && document.querySelector('#editor-container .tiptap').innerHTML);
      const inkRight = node => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return Math.max(...Array.from(range.getClientRects()).map(rect => rect.right));
      };
      const boxRight = node => node.getBoundingClientRect().right;
      const style = narrow && getComputedStyle(narrow);
      expect('le remplissage droit du paragraphe est de 144 pt (192 px)', !!style && Math.abs(parseFloat(style.paddingRight) - 192) < 0.1, style && style.paddingRight);
      expect('le texte du premier ne dépasse pas le retrait', !!narrow && inkRight(narrow) <= boxRight(narrow) - 192 + 0.5, narrow && { encre: inkRight(narrow), bord: boxRight(narrow) });
      expect('le texte du second va jusqu\'au bord', !!wide && inkRight(wide) > boxRight(wide) - 40, wide && { encre: inkRight(wide), bord: boxRight(wide) });
    } finally {
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
    }
    return result(bad);
  });

  add('docxImport_word_layout_the_pdf_wraps_the_text_at_the_right_indent', 'dans le PDF, le texte d\'un paragraphe de Word à retrait droit de 144 pt s\'arrête 144 pt avant la marge droite (celui d\'un paragraphe sans retrait va jusqu\'à la marge)', async (h) => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    try {
      const out = await imported({ body: p(r('Etroit ' + LONG_RIGHT), '<w:ind w:right="2880"/>') + p(r('Large ' + LONG_RIGHT)) });
      PageLayout.setMarginsMm(Object.assign({}, out.page, { wordLayout: out.page.wordLayout }));
      await inEditor(out.html);
      await sleep(300);
      const pdf = await h.exportPdfContent(Editor.getHTML(), Editor.getHeaderFooterData(), PageLayout.getMarginsPt());
      const gt = await h.extractPdfGroundTruth(pdf.base64);
      const page = gt.pages[0];
      const rightMargin = PageLayout.getMarginsPt().right;
      const limit = page.width - rightMargin;
      const items = page.textItems;
      // Les lignes du premier paragraphe sont celles d'avant la ligne qui commence par « Large » ; la dernière ligne de chacun est courte, on prend la plus longue.
      const cut = items.findIndex(item => item.str.indexOf('Large') === 0);
      expect('les deux paragraphes sont dans le PDF', cut > 0, items.map(i => i.str).slice(0, 12));
      const rightOf = list => Math.max(...list.map(item => item.x + item.width));
      const narrow = items.slice(0, cut);
      const wide = items.slice(cut);
      expect('le texte du premier s\'arrête 144 pt avant la marge', rightOf(narrow) <= limit - 144 + 1.5 && rightOf(narrow) > limit - 144 - 60, { droite: rightOf(narrow), limite: limit - 144 });
      expect('le texte du second va jusqu\'à la marge', rightOf(wide) > limit - 60 && rightOf(wide) <= limit + 1.5, { droite: rightOf(wide), limite: limit });
    } finally {
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
    }
    return result(bad);
  });

  // Les points d'une liste de Word : chacun est aussi haut que son paragraphe dans l'éditeur (la ligne de la puce, plus haute que celle du texte, ajoutait 1 px à chaque point : 20 px de dérive sur une page de puces, les pages coupées plus haut
  // qu'ailleurs), et le PDF garde le pas des lignes (l'interligne d'un point de liste se calculait sur la hauteur naturelle de Roboto, pas sur celle de la police du texte : 0,5 pt de trop par point en Calibri).
  const listItems = (n, text) => Array.from({ length: n }, (_, i) => p(r('Point' + (i + 1) + ' ') + r(text), pStyle('ListParagraph') + numPr(1, 0) + '<w:spacing w:after="60"/>')).join('');
  add('docxImport_word_layout_a_list_item_is_as_tall_as_its_paragraph_in_the_editor', 'dans l\'éditeur réel, chaque point d\'une liste à puces ou numérotée d\'un Word a la hauteur de son paragraphe (ni la ligne de la puce ni celle du numéro n\'ajoute de hauteur)', async () => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    let tall = null;
    try {
      const out = await imported({ body: listItems(5, 'mot texte '.repeat(26)) + p('Fin') + p('Premier', pStyle('ListParagraph') + numPr(2, 0)) + p('Second ' + 'mot texte '.repeat(26), pStyle('ListParagraph') + numPr(2, 0)), numbering: NUMBERING });
      PageLayout.setMarginsMm(Object.assign({}, out.page, { wordLayout: out.page.wordLayout }));
      await inEditor(out.html);
      await sleep(400);
      // L'interligne du point (celui que la puce hérite) est ici exagéré : la ligne de la puce, qui n'est pas celle du texte, ne doit rien ajouter à la hauteur du point, quelle que soit la police de l'éditeur.
      tall = document.createElement('style');
      tall.textContent = 'html.pp-word-layout .tiptap li { line-height: 3; }';
      document.head.appendChild(tall);
      await sleep(100);
      const items = Array.from(document.querySelectorAll('#editor-container .tiptap li'));
      expect('sept points de liste', items.length === 7, items.length);
      const heights = items.map(li => ({ li: Math.round(li.getBoundingClientRect().height * 100) / 100, p: Math.round(li.querySelector('p').getBoundingClientRect().height * 100) / 100 }));
      const taller = heights.filter(h => Math.abs(h.li - h.p) > 0.2);
      expect('chaque point a la hauteur de son paragraphe', taller.length === 0, taller);
    } finally {
      if (tall) tall.remove();
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
    }
    return result(bad);
  });

  add('docxImport_word_layout_the_pdf_list_items_keep_the_line_pitch_of_the_editor', 'les points d\'une liste de Word en Calibri gardent dans le PDF le pas de l\'éditeur : de la première ligne du premier point à celle du sixième, l\'écart du PDF est celui de l\'éditeur, à 1 pt près', async (h) => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    try {
      const out = await imported({ body: listItems(6, 'mot texte '.repeat(26)), numbering: NUMBERING });
      PageLayout.setMarginsMm(Object.assign({}, out.page, { wordLayout: out.page.wordLayout }));
      await inEditor(out.html);
      await sleep(400);
      const lis = Array.from(document.querySelectorAll('#editor-container .tiptap li'));
      const top = (li) => { const range = document.createRange(); range.selectNodeContents(li.querySelector('p')); return range.getClientRects()[0].top * 0.75; };
      const editor = top(lis[5]) - top(lis[0]);
      const pdf = await h.exportPdfContent(Editor.getHTML(), Editor.getHeaderFooterData(), PageLayout.getMarginsPt());
      const gt = await h.extractPdfGroundTruth(pdf.base64);
      const items = gt.pages[0].textItems;
      const y = text => (items.find(i => i.str.trim().indexOf(text) === 0) || {}).y;
      const inPdf = y('Point6') - y('Point1');
      expect('les deux points sont dans le PDF', Number.isFinite(inPdf), { un: y('Point1'), six: y('Point6') });
      expect('l\'écart du PDF est celui de l\'éditeur, à 1 pt près', near(inPdf, editor, 1), { editor, pdf: inPdf });
    } finally {
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
    }
    return result(bad);
  });

  add('docxImport_page_count_field_follows_the_editor_count', 'dans un pied de page, PAGE et NUMPAGES deviennent les bulles « n » et « total » de l\'éditeur, le texte de Word autour (« Page », « sur », « / ») et son gras gardés ; le total d\'avant la dernière mise en page de Word ne se fige pas ; rien n\'est compté perdu', async () => {
    const { bad, expect } = checker();
    const fld = (instr, shown, rPr = '') => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${instr} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${r(shown, rPr)}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
    const sect = '<w:sectPr><w:footerReference w:type="default" r:id="rIdF1"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417"/></w:sectPr>';
    const footerOf = async (para) => { const out = await imported({ body: p('Corps'), sect, footers: { 1: para } }); return { footer: out.headerFooter && out.headerFooter.footer.default, report: out.report }; };
    const slash = await footerOf(p(r('Avenant ') + fld('PAGE', '1', '<w:b/>') + r(' / ') + fld('NUMPAGES', '2', '<w:b/>'), '<w:jc w:val="right"/>'));
    expect('deux bulles : le numéro de la page et le nombre de pages', slash.footer && /data-format="n"/.test(slash.footer) && /data-format="total"/.test(slash.footer) && (slash.footer.match(/page-number-badge/g) || []).length === 2, slash.footer);
    const plain = html => (html || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ');
    expect('le texte « / » reste avec ses espaces, entre les deux bulles', plain(slash.footer) === 'Avenant # / #', plain(slash.footer));
    expect('les bulles prennent le gras du résultat du champ, pas le texte autour', slash.footer && (slash.footer.match(/<strong>(?:<span[^>]*>)*<span class="page-number-badge"/g) || []).length === 2 && (slash.footer.match(/<strong>/g) || []).length === 2, slash.footer);
    expect('le total figé de Word (2) ne reste pas', slash.footer && !/>2</.test(slash.footer), slash.footer);
    expect('rien au rapport : le pied de page arrive en entier', countOf(slash.report, 'fields') === 0, slash.report);
    const words = await footerOf(p(r('Page ') + fld('PAGE', '1') + r(' sur ') + fld('NUMPAGES', '7')));
    expect('« Page n sur N » : le mot, la bulle du numéro, « sur », la bulle du nombre de pages', plain(words.footer) === 'Page # sur #' && /data-format="n"[\s\S]*sur[\s\S]*data-format="total"/.test(words.footer), words.footer);
    const alone = await footerOf(p(r('Sur ') + fld('NUMPAGES', '7')));
    expect('un NUMPAGES seul est aussi la bulle du nombre de pages, sans rien compter perdu', alone.footer && /data-format="total"/.test(alone.footer) && !/\d/.test(plain(alone.footer)) && countOf(alone.report, 'fields') === 0, alone);
    expect('le texte d\'une bulle « total » est le nombre de pages, celui de « n » le numéro', PageLayout.pageNumberText('total', 2, 5) === '5' && PageLayout.pageNumberText('n', 2, 5) === '2', [PageLayout.pageNumberText('total', 2, 5), PageLayout.pageNumberText('n', 2, 5)]);
    return result(bad);
  });

  // Le pied « Page 1 sur 2 » de Word : dans le PDF, chaque page porte SON numéro et le vrai nombre de pages (avant : le total était le texte figé du fichier, « 7 » sur un document de deux pages).
  add('docxImport_page_count_field_is_the_real_count_in_the_pdf', 'le PDF d\'un Word dont le pied dit « Page PAGE sur NUMPAGES » (total figé à 7 dans le fichier) écrit « Page 1 sur 2 » puis « Page 2 sur 2 »', async (h) => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    const hfBefore = HeaderFooterPreview.getHeaderFooterData();
    try {
      const fld = (instr, shown) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${instr} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${r(shown)}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
      const sect = '<w:sectPr><w:footerReference w:type="default" r:id="rIdF1"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>';
      const out = await imported({ body: p('Premiere') + '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' + p('Seconde'), sect, footers: { 1: p(r('Page ') + fld('PAGE', '1') + r(' sur ') + fld('NUMPAGES', '7')) } });
      PageLayout.setMarginsMm(Object.assign({}, out.page, { wordLayout: undefined }));
      PageLayout.setWordLayout(out.page.wordLayout);
      HeaderFooterPreview.setHeaderFooterData(out.headerFooter);
      await inEditor(out.html);
      await sleep(600);
      const pdf = await h.exportPdfContent(Editor.getHTML(), Editor.getHeaderFooterData(), PageLayout.getMarginsPt());
      const gt = await h.extractPdfGroundTruth(pdf.base64);
      const footerOf = (page) => gt.pages[page] ? gt.pages[page].textItems.map(i => i.str).join(' ').replace(/\s+/g, ' ') : '';
      expect('le PDF a deux pages', gt.pages.length === 2, gt.pages.length);
      expect('page 1 : « Page 1 sur 2 »', /Page 1 sur 2/.test(footerOf(0)), footerOf(0));
      expect('page 2 : « Page 2 sur 2 »', /Page 2 sur 2/.test(footerOf(1)), footerOf(1));
    } finally {
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
      HeaderFooterPreview.setHeaderFooterData(hfBefore);
      await sleep(300);
    }
    return result(bad);
  });

  // Un paragraphe encadré de Word (un titre à filet dessous) devient un tableau d'une case ; son « Conserver avec le suivant » (`w:keepNext`, celui des styles de titre) passait à la trappe : le titre restait seul au bas de la page
  // quand le paragraphe d'après passait à la suivante (mesuré sur LibreOffice : la coupure de la page 1 avait 4 mots de plus que la référence).
  const BOXED_HEADING = (keep) => p(r('Titre encadré', '<w:b/><w:sz w:val="28"/>'), (keep ? '<w:keepNext/>' : '') + '<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="2" w:color="1F4E79"/></w:pBdr><w:spacing w:before="240" w:after="120"/>');
  add('docxImport_a_boxed_paragraph_that_keeps_with_next_marks_its_table', 'un paragraphe encadré qui garde avec le suivant donne un tableau `data-keep-next="true"` ; sans `w:keepNext`, rien ; l\'attribut survit à l\'éditeur (enregistré et relu)', async () => {
    const { bad, expect } = checker();
    const kept = await imported({ body: BOXED_HEADING(true) + p('Suite') });
    const free = await imported({ body: BOXED_HEADING(false) + p('Suite') });
    expect('avec w:keepNext : le tableau porte data-keep-next', /<table[^>]*data-keep-next="true"/.test(kept.html), kept.html.slice(0, 300));
    expect('sans w:keepNext : aucun data-keep-next', !/data-keep-next/.test(free.html.replace(/<p\b[^>]*data-keep-next[^>]*>/g, '')), free.html.slice(0, 300));
    const back = await inEditor(kept.html);
    expect('l\'éditeur garde l\'attribut sur le tableau', /<table[^>]*data-keep-next="true"/.test(back), back.slice(0, 300));
    return result(bad);
  });

  // L'espace avant (12 pt) et après (6 pt) d'un paragraphe encadré passe en marge du tableau d'une case : le PDF les ignorait (18 pt, 24 px de moins par titre à filet, 46 px sur une page de trois titres).
  add('docxImport_word_layout_the_pdf_keeps_the_space_around_a_boxed_paragraph', 'dans le PDF, l\'écart entre le texte avant et le texte après un titre encadré (espace avant 12 pt, après 6 pt) est celui de l\'éditeur, à 0,6 pt près', async (h) => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    try {
      const out = await imported({ body: p('Avant') + BOXED_HEADING(false) + p('Apres') });
      PageLayout.setMarginsMm(Object.assign({}, out.page, { wordLayout: undefined }));
      PageLayout.setWordLayout(out.page.wordLayout);
      await inEditor(out.html);
      await sleep(400);
      const paragraphs = Array.from(document.querySelectorAll('#editor-container .tiptap > p'));
      const before = paragraphs.find(el => el.textContent === 'Avant');
      const after = paragraphs.find(el => el.textContent === 'Apres');
      expect('les deux textes sont dans l\'éditeur', !!before && !!after, paragraphs.length);
      const editorGapPt = before && after ? (after.getBoundingClientRect().top - before.getBoundingClientRect().top) * 0.75 : 0;
      const pdf = await h.exportPdfContent(Editor.getHTML(), Editor.getHeaderFooterData(), PageLayout.getMarginsPt());
      const gt = await h.extractPdfGroundTruth(pdf.base64);
      const items = gt.pages[0].textItems;
      const first = items.find(item => item.str.indexOf('Avant') === 0);
      const last = items.find(item => item.str.indexOf('Apres') === 0);
      expect('les deux textes sont dans le PDF', !!first && !!last, items.map(i => i.str).slice(0, 8));
      const pdfGapPt = first && last ? last.y - first.y : 0;
      expect('l\'écart du PDF est celui de l\'éditeur (0,6 pt près)', !!first && !!last && Math.abs(pdfGapPt - editorGapPt) <= 0.6, { editor: editorGapPt, pdf: pdfGapPt });
    } finally {
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
    }
    return result(bad);
  });

  // Un paragraphe teinté sans trait de côté : son texte est EXACTEMENT à la largeur de la ligne (Word ne l'en écarte pas) ; la case de l'éditeur lui laissait 3 px sur chaque côté (la ligne se coupait plus tôt : une ligne de plus sur trois dans la note d'un contrat).
  add('docxImport_word_layout_a_shaded_paragraph_has_the_text_width_of_a_plain_one', 'dans l\'éditeur réel et le PDF, un paragraphe teinté (sans trait de côté) commence à la même abscisse que le paragraphe ordinaire qui le suit et se coupe aux mêmes mots', async (h) => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    try {
      const text = 'mot '.repeat(120);
      const out = await imported({ body: p('Debut ' + text, '<w:shd w:val="clear" w:color="auto" w:fill="E7E6E6"/>') + p('Debut ' + text) });
      PageLayout.setMarginsMm(Object.assign({}, out.page, { wordLayout: undefined }));
      PageLayout.setWordLayout(out.page.wordLayout);
      await inEditor(out.html);
      await sleep(400);
      const firstLeft = (el) => { const range = document.createRange(); range.selectNodeContents(el); return range.getClientRects()[0].left; };
      const lineCount = (el) => { const range = document.createRange(); range.selectNodeContents(el); return new Set(Array.from(range.getClientRects()).map(r => Math.round(r.top))).size; };
      const shaded = document.querySelector('#editor-container .tiptap table td p');
      const plain = Array.from(document.querySelectorAll('#editor-container .tiptap > p')).find(el => /^Debut/.test(el.textContent));
      expect('un tableau teinté et un paragraphe ordinaire dans l\'éditeur', !!shaded && !!plain, out.html.slice(0, 200));
      expect('le texte teinté commence à l\'abscisse du texte ordinaire (0,6 px près)', !!shaded && !!plain && Math.abs(firstLeft(shaded) - firstLeft(plain)) <= 0.6, shaded && plain && { shaded: firstLeft(shaded), plain: firstLeft(plain) });
      expect('les deux paragraphes ont le même nombre de lignes', !!shaded && !!plain && lineCount(shaded) === lineCount(plain), shaded && plain && { shaded: lineCount(shaded), plain: lineCount(plain) });
      const pdf = await h.exportPdfContent(Editor.getHTML(), Editor.getHeaderFooterData(), PageLayout.getMarginsPt());
      const gt = await h.extractPdfGroundTruth(pdf.base64);
      const starts = gt.pages[0].textItems.filter(item => item.str.indexOf('Debut') === 0).map(item => item.x);
      expect('le PDF : les deux textes commencent à la même abscisse (0,6 pt près)', starts.length === 2 && Math.abs(starts[0] - starts[1]) <= 0.6, starts);
    } finally {
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
    }
    return result(bad);
  });

  add('docxImport_word_layout_a_boxed_heading_that_keeps_with_next_never_ends_a_page_in_the_editor', 'dans l\'éditeur réel, un titre encadré qui garde avec le suivant n\'est jamais seul au bas d\'une page : pour sept longueurs de texte autour du bas de page, aucune couture ne tombe entre lui et son paragraphe ; sans la garde, au moins un cas le laisse seul', async () => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    const lines = n => Array.from({ length: n }, (_, i) => p('Ligne ' + (i + 1), '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/>')).join('');
    // Retourne, pour chaque longueur, si une couture sépare le titre de son paragraphe.
    const splits = async (keep) => {
      const out = [];
      for (let n = 49; n <= 56; n += 1) {
        const imp = await imported({ body: lines(n) + BOXED_HEADING(keep) + p('mot '.repeat(120)) });
        PageLayout.setMarginsMm(Object.assign({}, imp.page, { wordLayout: undefined }));
        PageLayout.setWordLayout(imp.page.wordLayout);
        await inEditor(imp.html);
        await sleep(500);
        const wrapper = document.querySelector('#editor-container .tiptap > .tableWrapper');
        const after = wrapper && wrapper.nextElementSibling;
        const seams = Array.from(document.querySelectorAll('#editor-container .v2-page-band')).map(el => el.getBoundingClientRect().top);
        if (!wrapper || !after) { out.push(null); continue; }
        const top = wrapper.getBoundingClientRect().top, next = after.getBoundingClientRect().top;
        out.push(seams.some(y => y > top && y <= next + 1));
      }
      return out;
    };
    try {
      const kept = await splits(true);
      expect('avec la garde, jamais de couture entre le titre et son paragraphe', kept.every(v => v === false), kept);
      const free = await splits(false);
      expect('sans la garde, au moins une longueur laisse le titre seul au bas de la page (le contrôle mesure bien)', free.some(v => v === true), free);
    } finally {
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
    }
    return result(bad);
  });

  // Les points d'une image de l'import : sa taille et la couleur d'un point (r, g, b, alpha).
  const pixelsOf = async (src) => {
    const img = await ImageIo.load(src);
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const g = canvas.getContext('2d');
    g.drawImage(img, 0, 0);
    return { w: canvas.width, h: canvas.height, at: (x, y) => Array.from(g.getImageData(x, y, 1, 1).data) };
  };
  const RED = [255, 0, 0], BLUE = [0, 0, 255], GREEN = [0, 255, 0], YELLOW = [255, 255, 0];
  const isColor = (pixel, rgb) => pixel[3] === 255 && rgb.every((v, i) => Math.abs(pixel[i] - v) < 40);
  // Quatre quarts de couleurs différentes, 20 x 10 : en haut rouge puis bleu, en bas vert puis jaune.
  const QUADS = () => png(20, 10, (g) => { g.fillStyle = '#ff0000'; g.fillRect(0, 0, 10, 5); g.fillStyle = '#0000ff'; g.fillRect(10, 0, 10, 5); g.fillStyle = '#00ff00'; g.fillRect(0, 5, 10, 5); g.fillStyle = '#ffff00'; g.fillRect(10, 5, 10, 5); });
  const quadrants = async (src) => {
    const px = await pixelsOf(src);
    return { px, tl: px.at(Math.floor(px.w / 4), Math.floor(px.h / 4)), tr: px.at(Math.floor(px.w * 3 / 4), Math.floor(px.h / 4)), bl: px.at(Math.floor(px.w / 4), Math.floor(px.h * 3 / 4)), br: px.at(Math.floor(px.w * 3 / 4), Math.floor(px.h * 3 / 4)) };
  };
  const importedImage = async ({ crop = '', rot = 0, flip = '', w = 100, h = 50, name = 'image1.png', data = QUADS() } = {}) => {
    const out = await imported({ body: p(drawing({ rid: 'rIdImg1', w, h, crop, rot, flip })), media: { [name]: data }, docRels: [IMAGE_REL('rIdImg1', name)] });
    const img = sectionOf(out).querySelector('img.editor-image');
    return { out, img, width: img ? parseFloat((/width:\s*([\d.]+)px/.exec(img.getAttribute('style')) || [])[1]) : NaN };
  };

  add('docxImport_a_cropped_image_is_redrawn_as_word_shows_it', 'une image rognée dans Word (`a:srcRect`) est redessinée sans la partie rognée, à la largeur que Word lui donne, sans rien compter au compte rendu ; sans rognage, l\'image reste celle du fichier', async () => {
    const { bad, expect } = checker();
    const kept = await importedImage({ crop: '<a:srcRect r="50000"/>', w: 50, h: 50 });
    const q = await quadrants(kept.img.getAttribute('src'));
    expect('la moitié droite est ôtée : 10 x 10 points', q.px.w === 10 && q.px.h === 10, [q.px.w, q.px.h]);
    expect('en haut le rouge, en bas le vert', isColor(q.tl, RED) && isColor(q.bl, GREEN) && isColor(q.tr, RED) && isColor(q.br, GREEN), q);
    expect('50 pt de large (66,67 px)', near(kept.width, 66.67, 0.05), kept.width);
    expect('rien n\'est compté', !countOf(kept.out.report, 'imageEffects') && !countOf(kept.out.report, 'images'), kept.out.report);
    const plain = await importedImage({ crop: '<a:srcRect l="0" t="0" r="0" b="0"/>' });
    expect('un rognage à zéro ne redessine rien : l\'image du fichier, telle quelle', plain.img.getAttribute('src') === 'data:image/png;base64,' + QUADS(), plain.img.getAttribute('src').slice(0, 60));
    const trimmed = await importedImage({ crop: '<a:srcRect t="50000" b="0"/>', w: 100, h: 25 });
    const half = await quadrants(trimmed.img.getAttribute('src'));
    expect('le haut ôté : il reste le bas, 20 x 5', half.px.w === 20 && half.px.h === 5 && isColor(half.tl, GREEN) && isColor(half.tr, YELLOW), [half.px.w, half.px.h, half.tl, half.tr]);
    const stretched = await importedImage({ crop: '<a:srcRect r="50000"/>', w: 100, h: 50 });
    const wide = await pixelsOf(stretched.img.getAttribute('src'));
    expect('la partie gardée, étirée aux proportions de la boîte de Word (2 pour 1), reste entière : 20 x 10', wide.w === 20 && wide.h === 10, [wide.w, wide.h]);
    const back = await inEditor(kept.out.html);
    expect('posée dans l\'éditeur réel, l\'image redessinée est relue telle quelle', back.indexOf(kept.img.getAttribute('src').slice(0, 80)) >= 0, back.slice(0, 200));
    return result(bad);
  });

  add('docxImport_a_turned_or_flipped_image_is_redrawn_as_word_shows_it', 'une image tournée (`rot`) d\'un quart de tour est redessinée sur le côté, à la largeur de sa boîte tournée ; un miroir (`flipH`, `flipV`) la retourne avant le tour ; un tour de 45 degrés laisse des coins vides', async () => {
    const { bad, expect } = checker();
    const quarter = await importedImage({ rot: 5400000 });
    const q = await quadrants(quarter.img.getAttribute('src'));
    expect('90 degrés dans le sens horaire : 10 x 20, le vert en haut à gauche, le rouge à sa droite, le jaune en dessous', q.px.w === 10 && q.px.h === 20 && isColor(q.tl, GREEN) && isColor(q.tr, RED) && isColor(q.bl, YELLOW) && isColor(q.br, BLUE), q);
    expect('la boîte tournée prend la hauteur de l\'image droite : 50 pt (66,67 px)', near(quarter.width, 66.67, 0.05), quarter.width);
    const half = await quadrants((await importedImage({ rot: 10800000 })).img.getAttribute('src'));
    expect('180 degrés : le jaune en haut à gauche, le vert à sa droite', half.px.w === 20 && half.px.h === 10 && isColor(half.tl, YELLOW) && isColor(half.tr, GREEN) && isColor(half.bl, BLUE) && isColor(half.br, RED), half);
    const back = await quadrants((await importedImage({ rot: 16200000 })).img.getAttribute('src'));
    expect('270 degrés : le bleu en haut à gauche, le jaune en dessous', back.px.w === 10 && back.px.h === 20 && isColor(back.tl, BLUE) && isColor(back.bl, RED), back);
    const mirror = await quadrants((await importedImage({ flip: ' flipH="1"' })).img.getAttribute('src'));
    expect('miroir gauche-droite : le bleu et le rouge échangés, le jaune et le vert aussi', isColor(mirror.tl, BLUE) && isColor(mirror.tr, RED) && isColor(mirror.bl, YELLOW) && isColor(mirror.br, GREEN), mirror);
    const upside = await quadrants((await importedImage({ flip: ' flipV="1"' })).img.getAttribute('src'));
    expect('miroir haut-bas : le vert au-dessus du rouge', isColor(upside.tl, GREEN) && isColor(upside.tr, YELLOW) && isColor(upside.bl, RED) && isColor(upside.br, BLUE), upside);
    const both = await quadrants((await importedImage({ flip: ' flipH="1"', rot: 5400000 })).img.getAttribute('src'));
    expect('miroir PUIS quart de tour (l\'ordre de Word) : le jaune en haut à gauche, le bleu à sa droite', both.px.w === 10 && both.px.h === 20 && isColor(both.tl, YELLOW) && isColor(both.tr, BLUE) && isColor(both.bl, GREEN) && isColor(both.br, RED), both);
    const slanted = await importedImage({ rot: 2700000 });
    const px = await pixelsOf(slanted.img.getAttribute('src'));
    expect('45 degrés : une boîte de 22 x 22 qui enveloppe l\'image', px.w === 22 && px.h === 22, [px.w, px.h]);
    expect('les coins sont vides (transparents), le centre est plein', px.at(0, 0)[3] === 0 && px.at(21, 21)[3] === 0 && px.at(11, 11)[3] === 255, [px.at(0, 0), px.at(11, 11)]);
    expect('sortie PNG (les coins vides demandent la transparence)', /^data:image\/png/.test(slanted.img.getAttribute('src')));
    expect('la largeur est celle de la boîte qui l\'enveloppe : 106,07 pt (141,42 px)', near(slanted.width, 141.42, 0.05), slanted.width);
    return result(bad);
  });

  // Les retouches de couleur de Word sur une image (`a:blip` : luminosité / contraste, « Délavé », transparence, gris, noir et blanc, couleur transparente) : l'image du fichier reste en couleurs pleines, Word
  // l'affiche autrement (le logo d'un en-tête délavé, en gris clair) ; l'import la redessine comme Word la montre, et les exports (PDF, Word) reprennent l'image redessinée.
  // Quatre bandes de 5 points : noir, gris moyen, blanc, rouge.
  const BANDS = () => png(20, 10, (g) => { g.fillStyle = '#000000'; g.fillRect(0, 0, 5, 10); g.fillStyle = '#808080'; g.fillRect(5, 0, 5, 10); g.fillStyle = '#ffffff'; g.fillRect(10, 0, 5, 10); g.fillStyle = '#ff0000'; g.fillRect(15, 0, 5, 10); });
  const bands = async (src) => {
    const px = await pixelsOf(src);
    return { px, black: px.at(2, 5), grey: px.at(7, 5), white: px.at(12, 5), red: px.at(17, 5) };
  };
  const importedFx = async (fx, extra = {}) => {
    const out = await imported({ body: p(drawing({ rid: 'rIdImg1', w: 100, h: 50, fx })), media: { 'image1.png': BANDS() }, docRels: [IMAGE_REL('rIdImg1', 'image1.png')], ...extra });
    const img = sectionOf(out).querySelector('img.editor-image');
    return { out, img, src: img ? img.getAttribute('src') : '' };
  };
  add('docxImport_an_image_with_word_colour_effects_is_redrawn_as_word_shows_it', 'une image retouchée dans Word (`a:lum` luminosité et contraste, « Délavé » +70 % / -70 %, `a:alphaModFix` transparence, `a:grayscl`, `a:biLevel`, `a:clrChange`, `a:duotone`) est redessinée comme Word la montre, sans rien compter au compte rendu ; sans retouche (zéro), l\'image reste celle du fichier', async () => {
    const { bad, expect } = checker();
    const wash = await bands((await importedFx('<a:lum bright="70000" contrast="-70000"/>')).src);
    expect('délavé : le noir devient un gris clair (≈ 216)', wash.black[3] === 255 && near(wash.black[0], 216, 8) && wash.black[0] === wash.black[1], wash.black);
    expect('délavé : le gris moyen et le blanc deviennent blancs, le rouge rose pâle', near(wash.white[0], 255, 2) && near(wash.grey[0], 255, 4) && near(wash.red[0], 255, 2) && near(wash.red[1], 216, 8), [wash.grey, wash.white, wash.red]);
    const half = await importedFx('<a:alphaModFix amt="50000"/>');
    const alpha = await bands(half.src);
    expect('transparence 50 % : le noir reste noir, à moitié transparent ; le blanc à moitié transparent aussi', near(alpha.black[3], 128, 3) && alpha.black[0] === 0 && near(alpha.white[3], 128, 3), [alpha.black, alpha.white]);
    expect('transparence : sortie PNG', /^data:image\/png/.test(half.src));
    const gray = await bands((await importedFx('<a:grayscl/>')).src);
    expect('niveaux de gris : le rouge devient un gris de luminance (≈ 76), le blanc reste blanc', near(gray.red[0], 76, 6) && gray.red[0] === gray.red[1] && gray.red[1] === gray.red[2] && near(gray.white[0], 255, 2), [gray.red, gray.white]);
    const bright = await bands((await importedFx('<a:lum bright="30000"/>')).src);
    expect('luminosité +30 % : le noir passe à ≈ 77, le blanc reste blanc', near(bright.black[0], 77, 4) && near(bright.white[0], 255, 2), [bright.black, bright.white]);
    const soft = await bands((await importedFx('<a:lum contrast="-40000"/>')).src);
    expect('contraste -40 % : le noir passe à ≈ 51, le blanc à ≈ 205, le gris moyen ne bouge pas', near(soft.black[0], 51, 4) && near(soft.white[0], 205, 4) && near(soft.grey[0], 128, 3), [soft.black, soft.white, soft.grey]);
    const hard = await bands((await importedFx('<a:lum contrast="40000"/>')).src);
    expect('contraste +40 % : le noir reste noir, le blanc reste blanc, le gris moyen ne bouge pas', near(hard.black[0], 0, 2) && near(hard.white[0], 255, 2) && near(hard.grey[0], 128, 3), [hard.black, hard.white, hard.grey]);
    const bilevel = await bands((await importedFx('<a:biLevel thresh="50000"/>')).src);
    expect('noir et blanc : le gris moyen passe au blanc, le rouge (luminance 76) au noir', near(bilevel.grey[0], 255, 2) && near(bilevel.red[0], 0, 2) && near(bilevel.black[0], 0, 2), [bilevel.grey, bilevel.red]);
    const clear = await bands((await importedFx('<a:clrChange><a:clrFrom><a:srgbClr val="FFFFFF"/></a:clrFrom><a:clrTo><a:srgbClr val="FFFFFF"><a:alpha val="0"/></a:srgbClr></a:clrTo></a:clrChange>')).src);
    expect('couleur transparente : le blanc devient transparent, le noir et le rouge restent pleins', clear.white[3] === 0 && clear.black[3] === 255 && clear.red[3] === 255, [clear.white, clear.black, clear.red]);
    const duo = await bands((await importedFx('<a:duotone><a:srgbClr val="000080"/><a:srgbClr val="FFFF80"/></a:duotone>')).src);
    expect('deux tons : le noir prend le premier ton, le blanc le second', near(duo.black[0], 0, 3) && near(duo.black[2], 128, 3) && near(duo.white[0], 255, 3) && near(duo.white[1], 255, 3) && near(duo.white[2], 128, 3), [duo.black, duo.white]);
    const plain = await importedFx('<a:lum bright="0" contrast="0"/>');
    expect('luminosité et contraste à zéro : l\'image du fichier, telle quelle', plain.src === 'data:image/png;base64,' + BANDS(), plain.src.slice(0, 60));
    expect('rien n\'est compté pour une retouche posée', !countOf(half.out.report, 'imageEffects') && !countOf(plain.out.report, 'imageEffects'), [half.out.report, plain.out.report]);
    const lostFx = await importedFx('<a:hsl hue="0" sat="50000" lum="0"/>');
    expect('une retouche que le navigateur ne sait pas poser (teinte, saturation) est comptée, l\'image reste celle du fichier', countOf(lostFx.out.report, 'imageEffects') === 1 && lostFx.src === 'data:image/png;base64,' + BANDS(), [lostFx.out.report, lostFx.src.slice(0, 40)]);
    const twice = await imported({ body: p(drawing({ rid: 'rIdImg1', fx: '<a:grayscl/>' }) + drawing({ rid: 'rIdImg1', fx: '<a:grayscl/>' })), media: { 'image1.png': BANDS() }, docRels: [IMAGE_REL('rIdImg1', 'image1.png')] });
    const imgs = Array.from(sectionOf(twice).querySelectorAll('img.editor-image'));
    expect('la même image retouchée deux fois de la même façon : deux images, une seule redessinée', imgs.length === 2 && imgs[0].getAttribute('src') === imgs[1].getAttribute('src') && imgs[0].getAttribute('src') !== 'data:image/png;base64,' + BANDS(), imgs.length);
    return result(bad);
  });

  add('docxImport_a_washed_out_header_logo_stays_a_repeated_layer_drawn_as_word_shows_it', 'le logo d\'un en-tête délavé dans Word (`a:lum` +70 % / -70 %) reste un calque répété sur chaque page ET est redessiné en gris clair (le noir plein de l\'image du fichier n\'est pas ce que Word affiche) ; le logo non retouché garde ses couleurs', async () => {
    const { bad, expect } = checker();
    const hdrRels = { 'word/_rels/header1.xml.rels': rels([IMAGE_REL('rIdImg1', 'image1.png'), IMAGE_REL('rIdImg2', 'image1.png')]) };
    const sect = `<w:sectPr><w:headerReference w:type="default" r:id="rIdH1"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="2268" w:right="1417" w:bottom="1417" w:left="1417" w:header="708" w:footer="708"/></w:sectPr>`;
    const header = p(loose({ rid: 'rIdImg1', from: 'page', x: 30, fromV: 'page', y: 20, w: 150, h: 46, fx: '<a:lum bright="70000" contrast="-70000"/>' }) + loose({ rid: 'rIdImg2', from: 'page', x: 300, fromV: 'page', y: 20, w: 130, h: 24 }));
    const out = await imported({ body: p(r('Corps')), sect, headers: { 1: header }, media: { 'image1.png': BANDS() }, parts: hdrRels });
    const layers = Array.from(sectionOf(out).querySelectorAll('img.editor-image[data-repeat="true"]'));
    expect('deux calques répétés', layers.length === 2, layers.map(img => img.outerHTML.slice(0, 100)));
    const washed = await bands(layers[0].getAttribute('src'));
    const kept = await bands(layers[1].getAttribute('src'));
    expect('le premier est délavé (noir ≈ 216), le second garde son noir plein', near(washed.black[0], 216, 8) && kept.black[0] === 0, [washed.black, kept.black]);
    return result(bad);
  });

  // Un dessin à l'ancienne (VML, `w:pict`) retouché : `grayscale` et `bilevel` de `v:imagedata` passent par le même redessin que les retouches du dessin moderne.
  add('docxImport_a_vml_picture_with_grayscale_or_bilevel_is_redrawn_as_word_shows_it', 'une image du dessin à l\'ancienne (`v:imagedata grayscale="t"`, `bilevel="t"`) est redessinée en niveaux de gris, en noir et blanc ; sans retouche, l\'image du fichier reste telle quelle', async () => {
    const { bad, expect } = checker();
    const picture = attrs => p(`<w:r><w:pict><v:shape id="Image1" style="width:100pt;height:50pt"><v:imagedata r:id="rIdImg1"${attrs}/></v:shape></w:pict></w:r>`);
    const shown = async attrs => {
      const out = await imported({ body: picture(attrs), media: { 'image1.png': BANDS() }, docRels: [IMAGE_REL('rIdImg1', 'image1.png')] });
      const img = sectionOf(out).querySelector('img.editor-image');
      return img ? img.getAttribute('src') : '';
    };
    const gray = await bands(await shown(' grayscale="t"'));
    expect('grayscale : le rouge devient un gris (≈ 76), le blanc reste blanc', near(gray.red[0], 76, 6) && gray.red[0] === gray.red[1] && gray.red[1] === gray.red[2] && near(gray.white[0], 255, 2), [gray.red, gray.white]);
    const bilevel = await bands(await shown(' bilevel="t"'));
    expect('bilevel : noir ou blanc seulement (le gris moyen et le rouge passent d\'un côté ou de l\'autre)', [bilevel.black, bilevel.grey, bilevel.white, bilevel.red].every(c => (c[0] === 0 || c[0] === 255) && c[0] === c[1] && c[1] === c[2]), [bilevel.black, bilevel.grey, bilevel.white, bilevel.red]);
    const plain = await shown('');
    expect('sans retouche : l\'image du fichier', plain === 'data:image/png;base64,' + BANDS(), plain.slice(0, 60));
    return result(bad);
  });

  // Une image ancrée dans l'en-tête que Word habille repousse le corps sous elle sur CHAQUE page (rendez-vous de la page 3 d'Antoine : le titre bleu passait sous le logo). `wordLayout.clear` (mm depuis le haut de la feuille).
  const CLEAR_SECT = '<w:sectPr><w:headerReference w:type="default" r:id="rIdH1"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="2268" w:right="1417" w:bottom="1417" w:left="1417" w:header="708" w:footer="708"/></w:sectPr>';
  const CLEAR_RELS = { 'word/_rels/header1.xml.rels': rels([IMAGE_REL('rIdImg1', 'image1.png')]) };
  const WRAPS = { tb: '<wp:wrapTopAndBottom/>', none: '<wp:wrapNone/>', square: '<wp:wrapSquare wrapText="bothSides"/>' };
  // Une image de 120 pt posée à 20 pt du haut de la feuille : son bas est à 140 pt (49,39 mm), sous la marge du haut (40 mm).
  const clearImported = (wrap, { w = 100, body = p(r('Corps')) } = {}) => imported({ body, sect: CLEAR_SECT, headers: { 1: p(loose({ rid: 'rIdImg1', from: 'page', x: 30, fromV: 'page', y: 20, w, h: 120, wrap: WRAPS[wrap] })) }, media: { 'image1.png': BANDS() }, parts: CLEAR_RELS });
  const clearOf = out => (out.page.wordLayout || {}).clear;

  add('docxImport_header_images_that_wrap_the_text_set_how_far_the_body_goes_down', 'une image d\'en-tête à habillage « haut et bas » (ou « carré » quand il ne reste pas de quoi poser une ligne à côté) fixe `wordLayout.clear` au bas de l\'image (49,4 mm) ; sans habillage, ou avec la place d\'une ligne à côté, rien ; le premier paragraphe à espace avant de 24 pt demande 8,5 mm de moins à la première page (`clearFirst`)', async () => {
    const { bad, expect } = checker();
    const tb = await clearImported('tb');
    expect('haut et bas : le corps descend à 49,4 mm', near(clearOf(tb), 49.39, 0.15) && tb.page.wordLayout.clearFirst === undefined, tb.page.wordLayout);
    expect('haut et bas : le calque de l\'image reste répété sur chaque page', sectionOf(tb).querySelectorAll('img.editor-image[data-repeat="true"]').length === 1, sectionOf(tb).innerHTML.slice(0, 300));
    const none = await clearImported('none');
    expect('sans habillage : rien ne repousse le corps', clearOf(none) === undefined, none.page.wordLayout);
    const roomy = await clearImported('square', { w: 100 });
    expect('carré, mais 7 cm libres à côté : le texte coule à côté, rien ne repousse', clearOf(roomy) === undefined, roomy.page.wordLayout);
    const tight = await clearImported('square', { w: 460 });
    expect('carré, sans la place d\'une ligne à côté : le corps descend sous l\'image', near(clearOf(tight), 49.39, 0.15), tight.page.wordLayout);
    const spaced = await clearImported('tb', { body: p(r('Corps'), '<w:spacing w:before="480"/>') });
    expect('premier paragraphe à 24 pt d\'espace avant : la première page est repoussée de 8,5 mm de moins (40,9 mm)', near(clearOf(spaced), 49.39, 0.15) && near(spaced.page.wordLayout.clearFirst, 40.92, 0.15), spaced.page.wordLayout);
    const roomyFirst = await clearImported('tb', { body: p(r('Corps'), '<w:spacing w:before="1200"/>') });
    expect('espace avant plus grand que l\'écart : la première page garde la marge du haut (40 mm)', near(roomyFirst.page.wordLayout.clearFirst, 40, 0.15), roomyFirst.page.wordLayout);
    return result(bad);
  });

  // Le même habillage dans un en-tête qui porte aussi du texte (un nom de service, un numéro de page) : Word y contourne le texte du corps de la même façon, l'image reste dans l'en-tête et le corps descend sous elle.
  add('docxImport_header_images_that_wrap_push_the_body_even_when_the_header_has_text', 'une image d\'en-tête à habillage « haut et bas » (ou « carré » sans place à côté) repousse le corps (49,4 mm) quand l\'en-tête porte aussi du texte ou un champ, et quand son repère est « depuis le paragraphe » (58,3 mm : distance d\'en-tête + 10 pt + 120 pt) ; la place d\'une ligne à côté : rien', async () => {
    const { bad, expect } = checker();
    const withText = (wrap, { w = 100, fromV = 'page', y = 20 } = {}) => imported({ body: p(r('Corps')), sect: CLEAR_SECT, headers: { 1: p(r('Direction des services') + loose({ rid: 'rIdImg1', from: 'page', x: 30, fromV, y, w, h: 120, wrap: WRAPS[wrap] })) }, media: { 'image1.png': BANDS() }, parts: CLEAR_RELS });
    const tb = await withText('tb');
    expect('haut et bas, en-tête avec texte : le corps descend à 49,4 mm', near(clearOf(tb), 49.39, 0.15), tb.page.wordLayout);
    const tight = await withText('square', { w: 460 });
    expect('carré sans place à côté, en-tête avec texte : le corps descend à 49,4 mm', near(clearOf(tight), 49.39, 0.15), tight.page.wordLayout);
    const roomy = await withText('square', { w: 100 });
    expect('carré avec la place d\'une ligne à côté : rien ne repousse', clearOf(roomy) === undefined, roomy.page.wordLayout);
    const none = await withText('none');
    expect('sans habillage : rien ne repousse', clearOf(none) === undefined, none.page.wordLayout);
    const fromParagraph = await withText('tb', { fromV: 'paragraph', y: 10 });
    expect('depuis le paragraphe de l\'en-tête : 58,3 mm', near(clearOf(fromParagraph), 58.3, 0.3), fromParagraph.page.wordLayout);
    const fromCharacter = await imported({ body: p(r('Corps')), sect: CLEAR_SECT, headers: { 1: p(r('Direction') + loose({ rid: 'rIdImg1', from: 'character', x: 0, fromV: 'page', y: 20, w: 100, h: 120, wrap: WRAPS.tb })) }, media: { 'image1.png': BANDS() }, parts: CLEAR_RELS });
    expect('repère horizontal « depuis le caractère » : la place verticale suffit, le corps descend à 49,4 mm', near(clearOf(fromCharacter), 49.39, 0.15), fromCharacter.page.wordLayout);
    return result(bad);
  });

  // Un en-tête de modèle d'institution : des logos ancrés (devant le texte, sans habillage) puis des lignes vides qui font de la place. Word compte chaque ligne vide dans la hauteur de l'en-tête et commence le corps SOUS
  // l'en-tête quand celui-ci descend plus bas que la marge du haut : sans les lignes vides, le texte du corps passait sur les logos (rendez-vous d'Antoine : début de la page 3).
  add('docxImport_empty_lines_of_a_header_push_the_body_down_like_word', 'un en-tête de logos sans habillage suivis de lignes vides descend le corps sous lui (la bande des pages d\'après porte ce qui dépasse de la marge), comme Word ; un en-tête dont la ligne tient dans la marge ne change rien', async () => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    const mmPx = 96 / 25.4;
    try {
      const sect = '<w:sectPr><w:headerReference w:type="default" r:id="rIdH1"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417" w:header="708" w:footer="708"/></w:sectPr>';
      const header = empties => p(loose({ rid: 'rIdImg1', from: 'page', x: 30, fromV: 'page', y: 20, w: 150, h: 46, wrap: WRAPS.none })) + Array.from({ length: empties }, () => p('')).join('');
      const measure = async (empties) => {
        const out = await imported({ body: p(r('Corps')), sect, headers: { 1: header(empties) }, media: { 'image1.png': BANDS() }, parts: CLEAR_RELS });
        PageLayout.setMarginsMm(Object.assign({}, out.page, { wordLayout: undefined }));
        PageLayout.setWordLayout(out.page.wordLayout);
        const band = WordLayout.bands(out.headerFooter);
        return { band, wordLayout: out.page.wordLayout, zone: out.headerFooter && out.headerFooter.header ? out.headerFooter.header.default : '' };
      };
      const five = await measure(5);
      const one = await measure(0);
      expect('en-tête de 6 lignes (logo + 5 vides) : le bas dépasse la marge de 25 mm, la bande des pages d\'après le dit (au moins 10 mm)', five.band && five.band.rest.topExtraPx > 10 * mmPx, { band: five.band && five.band.rest, zone: five.zone.slice(0, 200), wordLayout: five.wordLayout });
      expect('en-tête d\'une ligne (le logo seul) : il tient dans la marge, aucune bande', one.band && one.band.rest.topExtraPx === 0, { band: one.band && one.band.rest, zone: one.zone.slice(0, 200) });
    } finally {
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
    }
    return result(bad);
  });

  add('docxImport_header_clearance_is_kept_bounded_and_read_by_the_page_bands', 'la mise en page « comme Word » garde `clear` (> 0) et `clearFirst` (≥ 0) en mm, rejette le négatif, le texte, plus de 200 mm ; les bandes (`WordLayout.bands`) en tirent le haut de la bande de la page 1 et des suivantes, rien sans', async () => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    try {
      const kept = PageLayout.normalizeWordLayout({ header: 12.5, footer: 12.5, clear: 49.4, clearFirst: 40.9 });
      expect('clear et clearFirst gardés', kept && kept.clear === 49.4 && kept.clearFirst === 40.9, kept);
      const zero = PageLayout.normalizeWordLayout({ header: 12.5, footer: 12.5, clear: 0, clearFirst: 0 });
      expect('clear à 0 : absent ; clearFirst à 0 : gardé (première page sans poussée)', zero && zero.clear === undefined && zero.clearFirst === 0, zero);
      const junk = PageLayout.normalizeWordLayout({ header: 12.5, footer: 12.5, clear: -3, clearFirst: 'x' });
      expect('négatif et texte : absents', junk && junk.clear === undefined && junk.clearFirst === undefined, junk);
      const huge = PageLayout.normalizeWordLayout({ header: 12.5, footer: 12.5, clear: 900 });
      expect('plus de 200 mm : ramené à 200', huge && huge.clear === 200, huge);
      const out = await clearImported('tb', { body: p(r('Corps'), '<w:spacing w:before="480"/>') });
      PageLayout.setMarginsMm(Object.assign({}, out.page, { wordLayout: undefined }));
      PageLayout.setWordLayout(out.page.wordLayout);
      const bands = WordLayout.bands(null);
      const mmPx = 96 / 25.4;
      expect('la bande des pages d\'après : 9,4 mm de plus que la marge (35,5 px)', bands && near(bands.rest.topExtraPx, (49.39 - 40) * mmPx, 0.8), bands && bands.rest);
      expect('la bande de la première page : 0,9 mm de plus que la marge (3,5 px)', bands && near(bands.first.topExtraPx, (40.92 - 40) * mmPx, 0.8), bands && bands.first);
      expect('la page 1 prend la bande de la première page', bands && WordLayout.bandOfPage(bands, 1) === bands.first && WordLayout.bandOfPage(bands, 2) === bands.rest, '');
      const plain = await clearImported('none');
      PageLayout.setMarginsMm(Object.assign({}, plain.page, { wordLayout: undefined }));
      PageLayout.setWordLayout(plain.page.wordLayout);
      const flat = WordLayout.bands(null);
      expect('sans poussée : aucune bande', flat && flat.rest.topExtraPx === 0 && flat.first.topExtraPx === 0, flat);
    } finally {
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
    }
    return result(bad);
  });

  add('docxImport_header_clearance_moves_the_body_in_the_editor_the_pdf_and_the_word_export', 'un en-tête dont une image habille le texte descend le corps sous elle dans l\'éditeur réel (pages d\'après : 35,5 px de plus), dans le PDF (26,6 pt de plus sur la page 2), dans le Word exporté (ligne de poussée de l\'en-tête, première page à part quand son espace avant en retire)', async (h) => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    const lines = n => Array.from({ length: n }, (_, i) => p(r('Ligne ' + (i + 1)), '<w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/>')).join('');
    try {
      const place = async (out) => {
        PageLayout.setMarginsMm(Object.assign({}, out.page, { wordLayout: undefined }));
        PageLayout.setWordLayout(out.page.wordLayout);
        await inEditor(out.html);
        Editor.setHeaderFooterData(out.headerFooter || { enabled: false, differentFirstPage: false, header: { default: '', first: '' }, footer: { default: '', first: '' } });
        await sleep(500);
      };
      // L'éditeur : la première ligne de la page 1 est plus bas de 35,5 px avec l'image qui habille.
      const pushed = await clearImported('tb', { body: lines(70) });
      await place(pushed);
      const firstPushed = document.querySelector('#editor-container .tiptap > p').getBoundingClientRect().top;
      const plain = await clearImported('none', { body: lines(70) });
      await place(plain);
      const firstPlain = document.querySelector('#editor-container .tiptap > p').getBoundingClientRect().top;
      expect('éditeur : la première ligne de la page 1 est plus bas de 35,5 px quand l\'image habille le texte', near(firstPushed - firstPlain, (49.39 - 40) * 96 / 25.4, 1.2), { pousse: firstPushed, sans: firstPlain });
      // Le PDF : la première ligne descend de 26,6 pt.
      const pdfOf = async (out) => {
        await place(out);
        const pdf = await h.exportPdfContent(Editor.getHTML(), Editor.getHeaderFooterData(), PageLayout.getMarginsPt());
        const gt = await h.extractPdfGroundTruth(pdf.base64);
        const item = gt.pages[0].textItems.find(it => it.str.indexOf('Corps') === 0);
        return item && item.y;
      };
      const pdfPlain = await pdfOf(await clearImported('none'));
      const pdfPushed = await pdfOf(await clearImported('tb'));
      expect('PDF : la première ligne descend de 26,6 pt', typeof pdfPlain === 'number' && typeof pdfPushed === 'number' && near(pdfPushed - pdfPlain, (49.39 - 40) * 72 / 25.4, 1.5), { sans: pdfPlain, pousse: pdfPushed });
      // Le Word exporté : une ligne exacte dans l'en-tête qui descend jusqu'au bas de l'image ; avec 24 pt d'espace avant, une première page à elle (`w:titlePg`) plus courte de 8,5 mm.
      const headerLines = async (out) => {
        await place(out);
        const parts = await h.exportDocxParts(Editor.getHTML(), Editor.getHeaderFooterData(), PageLayout.getMarginsTwip());
        const names = Object.keys(parts.parts).filter(name => /^word\/header\d+\.xml$/.test(name));
        const lineTwips = names.map(name => Math.max(0, ...Array.from(parts.part(name).getElementsByTagName('w:spacing')).map(el => (el.getAttribute('w:lineRule') === 'exact' ? Number(el.getAttribute('w:line')) : 0)))).sort((a, b) => b - a);
        return { lineTwips, titlePg: Array.from(parts.doc.getElementsByTagName('w:titlePg')).filter(el => !/^(0|false|off)$/i.test(el.getAttribute('w:val') || '')).length };
      };
      const mmTwip = 1440 / 25.4;
      const rest = await headerLines(await clearImported('tb'));
      const header = 12.5 * mmTwip;
      expect('Word : une en-tête, sa ligne de poussée va du bord de la feuille au bas de l\'image (49,4 mm moins la distance de l\'en-tête)', rest.lineTwips.length === 1 && near(rest.lineTwips[0], 49.39 * mmTwip - header, 60) && rest.titlePg === 0, rest);
      const spaced = await headerLines(await clearImported('tb', { body: p(r('Corps'), '<w:spacing w:before="480"/>') }));
      expect('Word : avec 24 pt d\'espace avant, une première page à part (w:titlePg) dont la ligne est plus courte de 8,5 mm', spaced.lineTwips.length === 2 && spaced.titlePg === 1 && near(spaced.lineTwips[0] - spaced.lineTwips[1], 8.47 * mmTwip, 60), spaced);
      const flat = await headerLines(await clearImported('none'));
      expect('Word : sans habillage, aucune ligne de poussée', flat.lineTwips.every(line => line <= 20) && flat.titlePg === 0, flat);
    } finally {
      Editor.setHeaderFooterData({ enabled: false, differentFirstPage: false, header: { default: '', first: '' }, footer: { default: '', first: '' } });
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
    }
    return result(bad);
  });

  // Word étire l'image dans la boîte de son dessin (`a:ext`) même quand les proportions ne sont pas celles du fichier (un logo « écrasé » en tirant une poignée de côté) : l'éditeur gardait celles du fichier.
  add('docxImport_a_picture_stretched_in_its_box_is_redrawn_to_the_shape_of_the_box', 'une image que Word étire dans sa boîte (proportions de `a:ext` ≠ celles du fichier, PNG ou JPEG, dessin moderne ou à l\'ancienne) est redessinée à la forme de la boîte ; à 2 % près (arrondi d\'un redimensionnement) ou à proportions égales, l\'image du fichier reste telle quelle', async () => {
    const { bad, expect } = checker();
    const shown = async (box, media, name = 'image1.png', draw = drawing) => {
      const out = await imported({ body: p(draw({ rid: 'rIdImg1', ...box })), media: { [name]: media }, docRels: [IMAGE_REL('rIdImg1', name)] });
      const img = sectionOf(out).querySelector('img.editor-image');
      return { out, src: img ? img.getAttribute('src') : '', width: img && parseFloat((img.getAttribute('style') || '').replace(/.*width:\s*([\d.]+)px.*/, '$1')) };
    };
    const whole = 'data:image/png;base64,' + BANDS();
    const squeezed = await shown({ w: 100, h: 100 }, BANDS());
    const squeezedPixels = await pixelsOf(squeezed.src);
    expect('PNG 20×10 dans une boîte carrée : redessiné carré (20×20), la bande noire reste à gauche et la rouge à droite', squeezedPixels.w === squeezedPixels.h && near(squeezedPixels.at(2, 10)[0], 0, 2) && near(squeezedPixels.at(squeezedPixels.w - 3, 10)[0], 255, 2) && near(squeezedPixels.at(squeezedPixels.w - 3, 10)[1], 0, 2), [squeezedPixels.w, squeezedPixels.h]);
    expect('la largeur de l\'image reste celle de la boîte (133,33 px)', near(squeezed.width, 133.33, 0.05), squeezed.width);
    const tall = await shown({ w: 50, h: 100 }, BANDS());
    const tallPixels = await pixelsOf(tall.src);
    expect('boîte en hauteur (1 pour 2) : redessinée à ces proportions', near(tallPixels.w / tallPixels.h, 0.5, 0.02), [tallPixels.w, tallPixels.h]);
    const same = await shown({ w: 100, h: 50 }, BANDS());
    expect('proportions du fichier (2 pour 1) : l\'image du fichier, telle quelle', same.src === whole, same.src.slice(0, 50));
    const rounded = await shown({ w: 100, h: 51 }, BANDS());
    expect('à 2 % près (100 × 51 pour un fichier 2 pour 1) : l\'image du fichier, telle quelle', rounded.src === whole, rounded.src.slice(0, 50));
    const canvas = document.createElement('canvas');
    canvas.width = 20; canvas.height = 10;
    canvas.getContext('2d').fillRect(0, 0, 20, 10);
    const jpeg = canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
    const jpeged = await shown({ w: 40, h: 80 }, jpeg, 'image1.jpeg');
    const jpegedPixels = await pixelsOf(jpeged.src);
    expect('JPEG 20×10 dans une boîte en hauteur : redessiné à ces proportions (1 pour 2)', near(jpegedPixels.w / jpegedPixels.h, 0.5, 0.02), [jpegedPixels.w, jpegedPixels.h]);
    const picture = (box) => p(`<w:r><w:pict><v:shape id="Image1" style="width:${box.w}pt;height:${box.h}pt"><v:imagedata r:id="rIdImg1"/></v:shape></w:pict></w:r>`);
    const oldWay = await imported({ body: picture({ w: 100, h: 100 }), media: { 'image1.png': BANDS() }, docRels: [IMAGE_REL('rIdImg1', 'image1.png')] });
    const oldImg = sectionOf(oldWay).querySelector('img.editor-image');
    const oldPixels = oldImg && await pixelsOf(oldImg.getAttribute('src'));
    expect('dessin à l\'ancienne (largeur et hauteur du style) : redessiné carré', !!oldPixels && oldPixels.w === oldPixels.h, oldPixels && [oldPixels.w, oldPixels.h]);
    const header = p(loose({ rid: 'rIdImg1', from: 'page', x: 30, fromV: 'page', y: 20, w: 100, h: 100 }));
    const layered = await imported({ body: p(r('Corps')), sect: CLEAR_SECT, headers: { 1: header }, media: { 'image1.png': BANDS() }, parts: CLEAR_RELS });
    const layer = sectionOf(layered).querySelector('img.editor-image[data-repeat="true"]');
    const layerPixels = layer && await pixelsOf(layer.getAttribute('src'));
    expect('logo d\'en-tête étiré (calque répété) : redessiné carré', !!layerPixels && layerPixels.w === layerPixels.h, layerPixels && [layerPixels.w, layerPixels.h]);
    return result(bad);
  });

  // Word coupe une ligne de tableau entre deux lignes de texte, sauf celle qui porte `w:cantSplit` : la marque suit l'import, l'éditeur et le Word exporté (qui, dans un document venu de Word, ne l'écrit que sur ces lignes).
  add('docxImport_a_row_that_cannot_split_keeps_its_mark_to_the_editor_and_the_word_export', 'une ligne `w:cantSplit` donne `data-cant-split="true"` (elle seule), l\'éditeur garde la marque, le Word exporté d\'un document venu de Word n\'écrit cantSplit que sur elle, celui d\'un document ordinaire sur toutes les lignes', async (h) => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    try {
      const rows = [tr([tc(p('Une')), tc(p('Deux'))], '<w:cantSplit/>'), tr([tc(p('Trois')), tc(p('Quatre'))]), tr([tc(p('Cinq')), tc(p('Six'))], '<w:cantSplit w:val="0"/>')];
      const out = await imported({ body: tbl(rows), sect: '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417" w:header="708" w:footer="708"/></w:sectPr>' });
      const marks = Array.from(dom(out.html).querySelectorAll('tr')).map(row => row.getAttribute('data-cant-split'));
      expect('la première ligne seule porte data-cant-split (w:val absent = vrai, 0 = faux)', JSON.stringify(marks) === '["true",null,null]', marks);
      const saved = await inEditor(out.html);
      const kept = Array.from(dom(saved).querySelectorAll('tr')).map(row => row.getAttribute('data-cant-split'));
      expect('l\'éditeur garde la marque de la première ligne seule', JSON.stringify(kept) === '["true",null,null]', kept);
      PageLayout.setMarginsMm(Object.assign({}, out.page, { wordLayout: undefined }));
      PageLayout.setWordLayout(out.page.wordLayout);
      const word = await h.exportDocxParts(Editor.getHTML(), Editor.getHeaderFooterData(), PageLayout.getMarginsTwip());
      const flags = parts => Array.from(parts.doc.getElementsByTagName('w:tr')).map(row => row.getElementsByTagName('w:cantSplit').length);
      expect('Word, document venu de Word : cantSplit sur la première ligne seulement', JSON.stringify(flags(word)) === '[1,0,0]', flags(word));
      PageLayout.setWordLayout(null);
      const plain = await h.exportDocxParts(Editor.getHTML(), Editor.getHeaderFooterData(), PageLayout.getMarginsTwip());
      expect('Word, document ordinaire : cantSplit sur chaque ligne, comme avant', JSON.stringify(flags(plain)) === '[1,1,1]', flags(plain));
    } finally {
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
    }
    return result(bad);
  });

  add('docxImport_an_image_that_cannot_be_redrawn_stays_whole_and_is_counted', 'une image rognée que le navigateur ne sait pas redessiner (SVG, octets illisibles) reste entière et droite et est comptée une fois par emploi ; la même image rognée deux fois n\'est redessinée qu\'une fois', async () => {
    const { bad, expect } = checker();
    const svg = btoa('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"><rect width="20" height="10" fill="red"/></svg>');
    const vector = await importedImage({ crop: '<a:srcRect l="10000"/>', rot: 5400000, name: 'image1.svg', data: svg });
    expect('SVG : l\'image du fichier, telle quelle', vector.img.getAttribute('src') === 'data:image/svg+xml;base64,' + svg, vector.img.getAttribute('src').slice(0, 60));
    expect('SVG : une image rognée ou tournée comptée', countOf(vector.out.report, 'imageEffects') === 1, vector.out.report);
    expect('SVG : la largeur de l\'image droite (100 pt, 133,33 px), pas celle d\'une boîte tournée', near(vector.width, 133.33, 0.05), vector.width);
    const broken = await importedImage({ crop: '<a:srcRect l="10000"/>', name: 'image1.png', data: 'AAAA' });
    expect('octets illisibles : l\'image du fichier, comptée', broken.img.getAttribute('src') === 'data:image/png;base64,AAAA' && countOf(broken.out.report, 'imageEffects') === 1, [broken.img.getAttribute('src'), broken.out.report]);
    const calls = [];
    const reshape = ImageIo.reshape;
    ImageIo.reshape = function (...args) { calls.push(args[1]); return reshape.apply(this, args); };
    try {
      const twice = await imported({ body: p(drawing({ rid: 'rIdImg1', crop: '<a:srcRect r="50000"/>' }) + drawing({ rid: 'rIdImg1', crop: '<a:srcRect r="50000"/>' })), media: { 'image1.png': QUADS() }, docRels: [IMAGE_REL('rIdImg1', 'image1.png')] });
      const imgs = Array.from(sectionOf(twice).querySelectorAll('img.editor-image'));
      expect('la même image rognée deux fois : deux images posées, une seule redessinée', imgs.length === 2 && calls.length === 1 && imgs[0].getAttribute('src') === imgs[1].getAttribute('src'), [imgs.length, calls.length]);
    } finally { ImageIo.reshape = reshape; }
    return result(bad);
  });

  // L'appel de note de Word est un exposant qui ne grandit pas sa ligne : le navigateur ajoutait 3,8 px à chaque ligne qui en porte un.
  add('docxImport_word_layout_a_footnote_mark_does_not_make_its_line_taller_in_the_editor', 'dans l\'éditeur réel, un paragraphe d\'une ligne qui porte un appel de note a la hauteur du même paragraphe sans appel (l\'exposant est à 58 % de la taille et ne compte pas dans la ligne)', async () => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    try {
      const footnotes = '<w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:id="2"><w:p><w:r><w:footnoteRef/></w:r>' + r(' Une note.') + '</w:p></w:footnote>';
      const out = await imported({ body: p(r('Sans appel de note')) + p(r('Avec appel de note') + '<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteReference w:id="2"/></w:r>') + p(r('Fin')), footnotes });
      PageLayout.setMarginsMm(Object.assign({}, out.page, { wordLayout: out.page.wordLayout }));
      await inEditor(out.html);
      await sleep(300);
      const paragraphs = Array.from(document.querySelectorAll('#editor-container .tiptap > p'));
      expect('trois paragraphes', paragraphs.length === 3, document.querySelector('#editor-container .tiptap').innerHTML.slice(0, 400));
      const marker = document.querySelector('#editor-container .tiptap .footnote-ref-marker');
      expect('l\'appel de note est dans l\'éditeur', !!marker, document.querySelector('#editor-container .tiptap').innerHTML.slice(0, 400));
      const plain = paragraphs[0].getBoundingClientRect().height;
      const noted = paragraphs[1].getBoundingClientRect().height;
      expect('le paragraphe à appel de note a la hauteur de l\'autre', Math.abs(plain - noted) < 0.5, { sans: plain, avec: noted });
      const style = marker && getComputedStyle(marker);
      const parent = marker && getComputedStyle(marker.parentElement);
      expect('l\'exposant est à 58 % de la taille du texte', !!style && Math.abs(parseFloat(style.fontSize) / parseFloat(parent.fontSize) - 0.58) < 0.02, style && { exposant: style.fontSize, texte: parent.fontSize });
    } finally {
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
    }
    return result(bad);
  });

  add('docxImport_links_notes_and_fields', 'lien extérieur (sûr) repris, lien dangereux (javascript:) repris comme texte et compté ; note de bas de page et de fin ; numéro de page ; champ de fusion sans colonne et champs figés comptés', async () => {
    const { bad, expect } = checker();
    const link = (id, text) => `<w:hyperlink r:id="${id}">${r(text, '<w:rStyle w:val="Hyperlink"/>')}</w:hyperlink>`;
    const fld = (instr, shown) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${instr} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${r(shown)}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
    const body = p(r('Voir ') + link('rIdL1', 'le site') + r(' et ') + link('rIdL2', 'piège') + r('.'))
      + p(r('Note') + '<w:r><w:footnoteReference w:id="2"/></w:r>' + r(' fin') + '<w:r><w:endnoteReference w:id="3"/></w:r>')
      + p(fld('MERGEFIELD Nom_inconnu \\* MERGEFORMAT', '«Nom_inconnu»') + r(' ') + fld('DATE \\@ "dd/MM/yyyy"', '07/11/2026') + r(' ') + fld('PAGE', '1'));
    const footnotes = '<w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:id="2"><w:p><w:r><w:footnoteRef/></w:r>' + r(' Voici la note de bas de page.') + '</w:p></w:footnote>';
    const endnotes = '<w:endnote w:id="3"><w:p><w:r><w:endnoteRef/></w:r>' + r(' Voici la note de fin.') + '</w:p></w:endnote>';
    const docRels = [{ id: 'rIdL1', type: 'hyperlink', target: 'https://exemple.org/page?a=1&b=2', external: true }, { id: 'rIdL2', type: 'hyperlink', target: 'javascript:alert(1)', external: true }];
    const out = await imported({ body, footnotes, endnotes, docRels });
    const root = sectionOf(out);
    const links = Array.from(root.querySelectorAll('a'));
    expect('un seul lien : celui du site, adresse intacte', links.length === 1 && links[0].getAttribute('href') === 'https://exemple.org/page?a=1&b=2' && links[0].textContent === 'le site', out.html);
    expect('« piège » reste du texte', /piège/.test(root.textContent), root.textContent);
    expect('le lien dangereux est compté', countOf(out.report, 'links') === 1, out.report);
    const notes = Array.from(root.querySelectorAll('sup.footnote-ref-marker'));
    expect('deux appels de note : bas de page et fin (texte brut, sans le numéro)', notes.length === 2 && notes[0].getAttribute('data-note-text') === 'Voici la note de bas de page.' && notes[1].getAttribute('data-note-text') === 'Voici la note de fin.', notes.map(n => n.outerHTML));
    expect('la note de fin est comptée', countOf(out.report, 'endnotes') === 1, out.report);
    expect('le numéro de page est celui de l\'éditeur', root.querySelectorAll('.page-number-badge').length === 1, out.html);
    expect('le champ de fusion sans colonne garde son texte et se compte ; la date, figée, se compte', /«Nom_inconnu»/.test(root.textContent) && countOf(out.report, 'mergeFields') === 1 && countOf(out.report, 'fields') === 1, out.report);
    return result(bad);
  });

  add('docxImport_a_merge_field_with_a_column_becomes_the_variable', 'un champ de fusion dont la colonne existe dans la table courante devient la variable de cette colonne (majuscules, accents et blancs ignorés)', async () => {
    const { bad, expect } = checker();
    const fld = (instr, shown) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${instr} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${r(shown)}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
    const body = p(r('Bonjour ') + fld('MERGEFIELD Nom', '«Nom»') + r(' et ') + fld('MERGEFIELD prenom', '«prenom»') + r(' ') + fld('MERGEFIELD Inconnu', '«Inconnu»'));
    const out = await imported({ body }, { mergeField: name => (/^nom$/i.test(name) ? '<span class="var-badge" data-key="T.Nom">#T.Nom</span>' : '') });
    expect('« Nom » devient la variable ; « prenom » et « Inconnu » restent du texte', /var-badge/.test(out.html) && /«prenom»/.test(out.html) && /«Inconnu»/.test(out.html), out.html);
    expect('deux champs sans colonne comptés', countOf(out.report, 'mergeFields') === 2, out.report);
    // La résolution par défaut lit la table courante du faux Grist.
    await ready();
    const table = GristAPI.getCurrentTableId();
    const vars = GristAPI.getAllVariables().filter(v => v.table === table);
    if (vars.length) {
      const name = vars[0].column.toUpperCase();
      const real = await imported({ body: p(fld('MERGEFIELD ' + name, '«' + name + '»')) });
      expect('par défaut : le champ « ' + name + ' » devient la variable de la table courante', /var-badge/.test(real.html), real.html);
    }
    return result(bad);
  });

  add('docxImport_a_table_of_contents_becomes_the_editor_table_of_contents', 'les lignes d\'une table des matières de Word (TM 1 à TM 3, champ TOC) ne font qu\'un repère de sommaire de l\'éditeur, compté une fois ; son titre (style « TOC Heading ») reste un paragraphe ; les titres restent', async () => {
    const { bad, expect } = checker();
    const tocStyles = ['TOCHeading', 'TOC1', 'TOC2'].map(id => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${id === 'TOCHeading' ? 'TOC Heading' : id.replace('TOC', 'toc ')}"/><w:basedOn w:val="Normal"/></w:style>`).join('');
    const entry = (style, text, page, first, last) => `<w:p><w:pPr><w:pStyle w:val="${style}"/></w:pPr>${first ? '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-3" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>' : ''}${r(text)}<w:r><w:tab/></w:r>${r(page)}${last ? '<w:r><w:fldChar w:fldCharType="end"/></w:r>' : ''}</w:p>`;
    const body = p('Table des matières', pStyle('TOCHeading')) + entry('TOC1', 'Introduction', '1', true, false) + entry('TOC2', 'Contexte', '2', false, false) + entry('TOC1', 'Conclusion', '3', false, true)
      + p('Introduction', pStyle('Heading1')) + p('Texte') + p('Conclusion', pStyle('Heading1'));
    const out = await imported({ body, styles: STYLES({ extra: tocStyles }) });
    const root = sectionOf(out);
    expect('un seul repère de sommaire', root.querySelectorAll('.toc-marker').length === 1, out.html.slice(0, 500));
    expect('les lignes de la table des matières (leur texte et leurs numéros de page) ne sont pas reprises', !/Contexte/.test(root.textContent), root.textContent);
    expect('son titre (hors du champ, style « TOC Heading ») reste un paragraphe, avant le repère', /^Table des matières$/.test((root.querySelector('p') || {}).textContent || '') && !!root.querySelector('p + .toc-marker'), out.html.slice(0, 400));
    expect('les deux titres sont gardés', root.querySelectorAll('h1').length === 2, out.html);
    expect('compté une fois, aucun champ figé en plus', countOf(out.report, 'toc') === 1 && !countOf(out.report, 'fields'), out.report);
    const kept = await inEditor(out.html);
    expect('l\'éditeur garde le repère', /toc-marker/.test(kept), kept.slice(0, 300));
    return result(bad);
  });

  // ============================================================================================================================================================================================
  // 6. En-têtes, pieds de page, sections, rapport
  // ============================================================================================================================================================================================
  add('docxImport_headers_and_footers_with_a_different_first_page', 'en-tête et pied de page (par défaut et de première page) repris dans la forme de l\'éditeur, le numéro de page devenu celui de l\'éditeur ; la première page différente est gardée seulement si Word la demande', async () => {
    const { bad, expect } = checker();
    const fld = `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${r('1')}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
    const sect = '<w:sectPr><w:headerReference w:type="default" r:id="rIdH1"/><w:headerReference w:type="first" r:id="rIdH2"/><w:footerReference w:type="default" r:id="rIdF1"/><w:titlePg/>'
      + '<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417"/></w:sectPr>';
    const out = await imported({ body: p('Corps'), sect, headers: { 1: p('En-tête courant', '<w:jc w:val="right"/>'), 2: p('Première page') }, footers: { 1: p(r('Page ') + fld, '<w:jc w:val="center"/>') } });
    const hf = out.headerFooter;
    expect('l\'en-tête et le pied de page existent et sont activés, première page différente', hf && hf.enabled && hf.differentFirstPage, hf);
    expect('en-tête courant à droite', hf && /En-tête courant/.test(hf.header.default) && /text-align: right/.test(hf.header.default), hf && hf.header);
    expect('en-tête de première page', hf && /Première page/.test(hf.header.first), hf && hf.header);
    expect('pied de page : « Page » puis le numéro de page de l\'éditeur', hf && /Page[^]*page-number-badge/.test(hf.footer.default), hf && hf.footer);
    const noTitle = await imported({ body: p('Corps'), sect: sect.replace('<w:titlePg/>', ''), headers: { 1: p('Courant'), 2: p('Première') }, footers: { 1: p('Pied') } });
    expect('sans « première page différente » Word n\'affiche pas l\'en-tête de première page : l\'éditeur non plus', noTitle.headerFooter && !noTitle.headerFooter.differentFirstPage && noTitle.headerFooter.header.first === '', noTitle.headerFooter);
    const none = await imported({ body: p('Corps') });
    expect('sans en-tête ni pied de page : null', none.headerFooter === null, none.headerFooter);
    return result(bad);
  });

  // Word donne à chaque page l'en-tête et le pied de la SECTION où elle commence (une section qui n'en dit rien reprend ceux d'avant). L'import prenait ceux de la première section qui en portait pour TOUTES les pages :
  // la note de cadrage d'Antoine (section 1 : en-tête « Université de Bordeaux » + pied de première page ; section 4, tout le corps : en-têtes vides) montrait cet en-tête sur chaque page, Word aucun.
  const SECT_COMMON = '<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417" w:header="708" w:footer="708"/>';
  const sectOf = (refs, extra = '') => `<w:sectPr>${refs}${extra}${SECT_COMMON}</w:sectPr>`;
  const sectBreak = sect => `<w:p><w:pPr>${sect}</w:pPr></w:p>`;
  const LONG_TEXT = p('Un long corps de texte. '.repeat(60));
  const hasZone = html => PageLayout.hasZoneContent(html || '');
  add('docxImport_each_page_takes_the_headers_of_the_section_where_it_begins', 'une première section courte (en-tête courant, pied de première page, « première page différente ») suivie d\'une section de corps aux en-têtes vides : la première page garde le pied de la première section, les autres pages n\'ont ni en-tête ni pied (comme Word) ; une page de garde sans en-tête devant un corps à en-tête : première page vide, autres pages avec ; une annexe courte ne change pas l\'en-tête du corps (et se compte) ; « première page différente » sans zone propre = première page vide', async () => {
    const { bad, expect } = checker();
    const notes = await imported({
      body: p('Titre') + sectBreak(sectOf('<w:headerReference w:type="default" r:id="rIdH1"/><w:footerReference w:type="first" r:id="rIdF1"/>', '<w:type w:val="continuous"/><w:titlePg/>')) + LONG_TEXT,
      sect: sectOf('<w:headerReference w:type="default" r:id="rIdH2"/><w:headerReference w:type="first" r:id="rIdH3"/><w:footerReference w:type="first" r:id="rIdF2"/>', '<w:type w:val="continuous"/><w:titlePg/>'),
      headers: { 1: p('Université de Bordeaux'), 2: p(''), 3: p('') }, footers: { 1: p('Note fonds d\'amorçage'), 2: p('') },
    });
    const hf = notes.headerFooter;
    expect('première page différente, gardée', !!hf && hf.differentFirstPage === true, hf);
    expect('les autres pages : l\'en-tête de la section du corps (vide), pas « Université de Bordeaux »', !!hf && !hasZone(hf.header.default) && !/Université/.test(hf.header.default), hf && hf.header);
    expect('les autres pages : aucun pied de page (la section du corps n\'en a pas de courant)', !!hf && !hasZone(hf.footer.default), hf && hf.footer);
    expect('la première page : le pied de la première section, aucun en-tête', !!hf && /Note fonds/.test(hf.footer.first) && !hasZone(hf.header.first), hf && [hf.header.first, hf.footer.first]);
    const cover = await imported({
      body: p('Page de garde') + sectBreak(sectOf('')) + LONG_TEXT,
      sect: sectOf('<w:headerReference w:type="default" r:id="rIdH1"/><w:footerReference w:type="default" r:id="rIdF1"/>'),
      headers: { 1: p('En-tête du corps') }, footers: { 1: p('Pied du corps') },
    });
    const covered = cover.headerFooter;
    expect('page de garde sans réglage devant un corps à en-tête : première page différente, vide', !!covered && covered.differentFirstPage === true && !hasZone(covered.header.first) && !hasZone(covered.footer.first), covered);
    expect('… et les autres pages ont l\'en-tête et le pied du corps', !!covered && /En-tête du corps/.test(covered.header.default) && /Pied du corps/.test(covered.footer.default), covered);
    const annex = await imported({
      body: LONG_TEXT + sectBreak(sectOf('<w:headerReference w:type="default" r:id="rIdH1"/>')) + p('Annexe'),
      sect: sectOf('<w:headerReference w:type="default" r:id="rIdH2"/>'),
      headers: { 1: p('En-tête du corps'), 2: p('En-tête de l\'annexe') },
    });
    expect('une annexe courte d\'une autre section : l\'en-tête du corps reste', !!annex.headerFooter && /En-tête du corps/.test(annex.headerFooter.header.default) && !/annexe/.test(annex.headerFooter.header.default) && !annex.headerFooter.differentFirstPage, annex.headerFooter);
    expect('… et sa section aux en-têtes propres est comptée au compte rendu', countOf(annex.report, 'sectionHeaders') === 1, annex.report);
    const bare = await imported({
      body: p('Corps'),
      sect: sectOf('<w:headerReference w:type="default" r:id="rIdH1"/>', '<w:titlePg/>'),
      headers: { 1: p('En-tête courant') },
    });
    expect('« première page différente » sans zone de première page : la première page est SANS en-tête', !!bare.headerFooter && bare.headerFooter.differentFirstPage === true && !hasZone(bare.headerFooter.header.first) && /En-tête courant/.test(bare.headerFooter.header.default), bare.headerFooter);
    return result(bad);
  });

  // Un titre dont le style est numéroté ET porte un retrait de 8 cm (reste d'une mise en forme), sans numéro sur le paragraphe (`numId` 0) : Word et LibreOffice le posent à la marge (capture d'Antoine, « CTO (=Comité
  // d'attribution) » : l'import le décalait de 303 px). Le retrait du style reste pour un titre numéroté, et un retrait écrit sur le paragraphe reste.
  add('docxImport_a_heading_without_its_number_drops_the_indent_of_its_numbered_style', 'style numéroté à retrait de 8 cm : le titre sans numéro (numId 0) est à la marge ; le même titre numéroté et le titre au retrait écrit sur le paragraphe gardent leur retrait ; un style non numéroté garde le sien', async () => {
    const { bad, expect } = checker();
    const style = (id, numbered) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${id}"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr>${numbered ? '<w:numPr><w:ilvl w:val="1"/><w:numId w:val="1"/></w:numPr>' : ''}<w:ind w:left="4546"/></w:pPr></w:style>`;
    const numbering = '<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="multilevel"/><w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1.%2"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="1001" w:hanging="576"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>';
    const none = '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="0"/></w:numPr>';
    const out = await imported({
      body: p('Sans numéro', '<w:pStyle w:val="Numerote"/>' + none) + p('Retrait écrit', '<w:pStyle w:val="Numerote"/>' + none + '<w:ind w:left="720"/>') + p('Style simple', '<w:pStyle w:val="Simple"/>' + none),
      styles: STYLES({ extra: style('Numerote', true) + style('Simple', false) }), numbering,
    });
    const margin = text => { const el = Array.from(dom(out.html).querySelectorAll('p')).find(node => node.textContent.trim() === text); const left = el ? el.style.marginLeft || el.style.paddingLeft || '' : null; return left === null ? null : parseFloat(left) || 0; };
    expect('le titre sans numéro, au style numéroté à retrait : à la marge (0)', margin('Sans numéro') === 0, margin('Sans numéro'));
    expect('le retrait écrit sur le paragraphe reste (720 twips = 36 pt)', Math.abs(margin('Retrait écrit') - 36) < 1, margin('Retrait écrit'));
    expect('un style qui n\'est pas numéroté garde son retrait de 8 cm (4546 twips = 227,3 pt)', Math.abs(margin('Style simple') - 227.3) < 1, margin('Style simple'));
    return result(bad);
  });

  // Un titre en Arial Black : sa ligne simple est celle de la police ÉCRITE (1,41 fois la taille ; Arial n'a que 1,15), pas celle de la police de remplacement que l'éditeur dessine. Avec 1,15 le titre de la note de cadrage tenait
  // dans une ligne 3,4 pt trop basse et la page se coupait plus bas que celle de Word (capture d'Antoine : « CTO (=Comité d'attribution) » en haut de la page suivante chez Word).
  add('docxImport_a_heading_in_arial_black_keeps_the_line_height_of_that_font', 'un titre en Arial Black : interligne simple = 1,41 fois la taille (la ligne de la police écrite) ; Arial, Calibri et un interligne écrit gardent leur calcul', async () => {
    const { bad, expect } = checker();
    const style = (id, font) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${id}"/><w:basedOn w:val="Normal"/><w:qFormat/><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}"/><w:sz w:val="26"/></w:rPr></w:style>`;
    const calm = STYLES({ defaults: '<w:jc w:val="left"/>', extra: style('Noir', 'Arial Black') + style('Gris', 'Arial') });
    const out = await imported({ body: p('Titre noir', pStyle('Noir')) + p('Titre arial', pStyle('Gris')) + p('Titre noir double', pStyle('Noir') + '<w:spacing w:line="480" w:lineRule="auto"/>'), styles: calm });
    const ps = Array.from(sectionOf(out).querySelectorAll('p'));
    const line = n => Number(ps[n].getAttribute('data-line-height'));
    expect('Arial Black : la ligne simple de cette police (1,41)', near(line(0), 1.4102, 0.005), ps[0].outerHTML.slice(0, 200));
    expect('Arial : sa ligne simple (1,15), inchangée', near(line(1), WordLayout.naturalLineOf('Arial'), 0.005), ps[1].outerHTML.slice(0, 200));
    expect('Arial Black en interligne double : deux lignes simples de la police (2,82)', near(line(2), 2 * 1.4102, 0.01), ps[2].outerHTML.slice(0, 200));
    expect('la table des lignes connaît Arial Black', near(WordLayout.NATURAL_LINE['arial black'], 1.4102, 0.001), WordLayout.NATURAL_LINE['arial black']);
    return result(bad);
  });

  // Le cadre d'un paragraphe de Word (traits gauche et droit à 4 pt du texte, le cadre du titre de la note de cadrage d'Antoine) : les traits sont HORS de la marge quand le paragraphe n'a pas de retrait (LibreOffice : trait à
  // 41,3 px pour un texte à 47,3) et le texte garde son retrait sur toute sa largeur. Avant : le cadre à la marge, le texte décalé de 3,9 px (lignes justifiées plus courtes de 7,8 px), au retrait comme au PDF et au Word.
  add('docxImport_a_framed_paragraph_has_its_rules_outside_the_margin_and_its_text_on_it', 'paragraphe encadré de 4 pt sans retrait : le tableau d\'une case dépasse la marge de 6 px de chaque côté (retrait négatif), le texte est à la marge sur toute la largeur, dans l\'éditeur, la Lecture, le PDF et le Word exporté', async (h) => {
    const { bad, expect } = checker();
    const frame = '<w:pBdr><w:top w:val="single" w:sz="4" w:space="1" w:color="auto"/><w:left w:val="single" w:sz="4" w:space="4" w:color="auto"/><w:bottom w:val="single" w:sz="4" w:space="1" w:color="auto"/><w:right w:val="single" w:sz="4" w:space="4" w:color="auto"/></w:pBdr>';
    const long = 'Texte encadré qui court sur plusieurs lignes pour que la justification compte : '.repeat(6);
    const out = await imported({ body: p('Avant le cadre') + p(long, frame + '<w:jc w:val="both"/>') + p('Après le cadre') });
    const table = dom(out.html).querySelector('table');
    expect('le tableau d\'une case porte un retrait négatif de 6 px (4 pt + le trait) et des marges de case de 5,5 px', table && near(parseFloat(table.getAttribute('data-table-indent')), -6, 0.1) && table.getAttribute('data-cell-padding') === 'word' && near(parseFloat(table.getAttribute('data-pad-x')), 5.5, 0.1), table && table.outerHTML.slice(0, 200));
    const saved = await inEditor(out.html);
    const shown = document.querySelector('.tiptap table');
    const column = document.querySelector('.tiptap p').getBoundingClientRect();
    const framed = shown && shown.querySelector('td p');
    if (shown && framed) {
      const box = shown.getBoundingClientRect();
      const text = framed.getBoundingClientRect();
      expect('éditeur : le trait de gauche est à 6 px de la marge', near(box.left - column.left, -6, 0.8), box.left - column.left);
      expect('éditeur : le trait de droite est à 6 px du bord droit du texte encadré (largeur de la case : le texte + 12 px)', near(box.right - text.right, 6.3, 1.2) && near(box.width - text.width, 12.3, 1.5), { right: box.right - text.right, extra: box.width - text.width });
      expect('éditeur : le texte encadré est à la marge (le texte à 6 px du trait de gauche)', near(text.left - column.left, 0, 0.8) && near(text.left - box.left, 6, 0.8), { left: text.left - column.left, inset: text.left - box.left });
      expect('le HTML enregistré garde le retrait négatif', /data-table-indent="-6"/.test(saved), saved.slice(0, 200));
    } else expect('un tableau encadré dans l\'éditeur', false, !!shown);
    // La Lecture : mêmes places.
    await h.renderReaderMode(Editor.getHTML(), Editor.getHeaderFooterData());
    await sleep(250);
    const readerTable = document.querySelector('#reader-container .reader-content table');
    const readerFirst = document.querySelector('#reader-container .reader-content p');
    const readerText = readerTable && readerTable.querySelector('td p');
    if (readerTable && readerFirst && readerText) {
      const col = readerFirst.getBoundingClientRect();
      const box = readerTable.getBoundingClientRect();
      const text = readerText.getBoundingClientRect();
      expect('Lecture : trait à 6 px de la marge à gauche, à 6 px du texte à droite, texte à la marge', near(box.left - col.left, -6, 0.8) && near(box.right - text.right, 6.3, 1.2) && near(text.left - col.left, 0, 0.8), { left: box.left - col.left, right: box.right - text.right, text: text.left - col.left });
    } else expect('Lecture : le tableau encadré', false, null);
    // Le PDF : la première ligne du texte encadré commence là où commence « Avant le cadre » (la marge).
    const pdf = await h.exportPdfContent(Editor.getHTML(), Editor.getHeaderFooterData(), PageLayout.getMarginsPt());
    const gt = await h.extractPdfGroundTruth(pdf.base64);
    const items = gt.pages.flatMap(page => page.textItems);
    const before = items.find(item => item.str.indexOf('Avant') === 0);
    const inside = items.find(item => item.str.indexOf('Texte') === 0);
    expect('PDF : le texte encadré commence à la marge (1,5 pt près)', before && inside && near(inside.x, before.x, 1.5), { before: before && before.x, inside: inside && inside.x });
    // Le Word exporté : le tableau commence à gauche de la marge (retrait négatif, 4,5 pt = 90 twips) et en dépasse à droite d'autant.
    const parts = await h.exportDocxParts(Editor.getHTML(), Editor.getHeaderFooterData(), PageLayout.getMarginsTwip());
    const wordTable = parts.doc.getElementsByTagName('w:tbl')[0];
    const tblInd = wordTable && wordTable.getElementsByTagName('w:tblPr')[0].getElementsByTagName('w:tblInd')[0];
    const grid = wordTable && Array.from(wordTable.getElementsByTagName('w:gridCol')).reduce((sum, col) => sum + Number(col.getAttribute('w:w')), 0);
    expect('Word : retrait négatif d\'environ 90 twips', tblInd && Number(tblInd.getAttribute('w:w')) < 0 && near(Number(tblInd.getAttribute('w:w')), -90, 25), tblInd && tblInd.getAttribute('w:w'));
    expect('Word : le tableau est plus large que le texte du double du dépassement (la largeur du texte encadré + 180 twips, 80 près)', grid && framed && near(grid, Math.round(framed.getBoundingClientRect().width * 15) + 180, 80), { grid, text: framed && Math.round(framed.getBoundingClientRect().width * 15) });
    // L'aller-retour : le fichier que l'éditeur vient d'écrire garde le retrait négatif du cadre (celui d'un Word d'un autre auteur reste à la marge).
    const written = (await DocxExport.getDocxBlobForRecord(Editor.getHTML(), null, {}, '', Editor.getHeaderFooterData() || null, PageLayout.getMarginsTwip() || null)).blob;
    const again = await DocxImport.fromFile(new File([written], 'cadre.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
    const againTable = dom(again.html).querySelector('table');
    expect('aller-retour : le cadre garde son retrait négatif (6 px à 1,5 près)', againTable && near(parseFloat(againTable.getAttribute('data-table-indent')), -6, 1.5), againTable && againTable.outerHTML.slice(0, 200));
    return result(bad);
  });

  add('docxImport_a_text_watermark_becomes_the_page_watermark', 'le filigrane texte de Word (CONFIDENTIEL en argent, à moitié transparent, incliné) devient le filigrane de la page de l\'éditeur ; un filigrane en image est compté', async () => {
    const { bad, expect } = checker();
    const mark = (id, inner, style = 'position:absolute;width:527pt;height:131pt;rotation:315;z-index:-251658752') => `<w:r><w:pict><v:shape id="${id}" o:spid="_x0000_s2049" style="${style}" fillcolor="silver" stroked="f">${inner}</v:shape></w:pict></w:r>`;
    const sect = '<w:sectPr><w:headerReference w:type="default" r:id="rIdH1"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417"/></w:sectPr>';
    const text = await imported({ body: p('Corps'), sect, headers: { 1: `<w:p>${mark('PowerPlusWaterMarkObject357476642', '<v:fill opacity=".5"/><v:textpath style="font-family:&quot;Calibri&quot;;font-size:1pt" string="CONFIDENTIEL"/>')}</w:p>` } });
    expect('texte, couleur argent, opacité 0,5, en diagonale', text.page.watermark && text.page.watermark.text === 'CONFIDENTIEL' && text.page.watermark.color === '#c0c0c0' && text.page.watermark.opacity === 0.5 && text.page.watermark.angle === 'diagonal', text.page);
    expect('un filigrane repris n\'est pas compté, et n\'ajoute ni en-tête ni pied de page vide', !countOf(text.report, 'watermark') && text.headerFooter === null, [text.report, text.headerFooter]);
    const flat = await imported({ body: p('Corps'), sect, headers: { 1: `<w:p>${mark('PowerPlusWaterMarkObject1', '<v:textpath string="BROUILLON"/>', 'position:absolute;rotation:0')}</w:p>` } });
    expect('à plat : horizontal, opaque (aucun réglage de transparence)', flat.page.watermark && flat.page.watermark.angle === 'horizontal' && flat.page.watermark.opacity === 1, flat.page);
    const image = await imported({ body: p('Corps'), sect, headers: { 1: `<w:p>${mark('PowerPlusWaterMarkObject2', '<v:imagedata r:id="rIdImg1"/>')}</w:p>` } });
    expect('un filigrane image : compté, la page n\'en reçoit pas', countOf(image.report, 'watermark') === 1 && !image.page.watermark, [image.report, image.page]);
    const none = await imported({ body: p('Corps') });
    expect('sans filigrane : rien', !none.page.watermark, none.page);
    return result(bad);
  });

  // ============================================================================================================================================================================================
  // 6 bis. Les modifications suivies et les commentaires : repris, avec leur auteur et leur date
  // ============================================================================================================================================================================================
  const ins = (id, author, date, inner) => `<w:ins w:id="${id}" w:author="${author}" w:date="${date}">${inner}</w:ins>`;
  const del = (id, author, date, text) => `<w:del w:id="${id}" w:author="${author}" w:date="${date}"><w:r><w:delText xml:space="preserve">${esc(text)}</w:delText></w:r></w:del>`;

  add('docxImport_tracked_changes_stay_pending_with_author_and_date', 'une insertion et une suppression suivies de Word restent des modifications EN ATTENTE de l\'éditeur (<ins> et <del> numérotés), avec l\'auteur et la date du fichier ; deux séries d\'une même révision n\'en font qu\'une ; la mise en forme suivie est acceptée et comptée', async () => {
    const { bad, expect } = checker();
    const body = p(r('Début ') + ins(1, 'Marie Dupont', '2026-11-05T09:30:00Z', r('ajout ', '<w:b/>') + r('simple')) + r(' milieu ') + del(2, 'Paul Martin', '2026-11-06T14:00:00Z', 'supprimé') + r(' fin'))
      + p(r('Ici ') + `<w:moveFrom w:id="3" w:author="Marie Dupont" w:date="2026-11-07T08:00:00Z"><w:r><w:delText>déplacé</w:delText></w:r></w:moveFrom>`, '')
      + p(r('Forme', '<w:rPrChange w:id="4" w:author="A"><w:rPr/></w:rPrChange>'));
    const out = await imported({ body });
    const root = sectionOf(out);
    const adds = Array.from(root.querySelectorAll('ins'));
    const gone = Array.from(root.querySelectorAll('del'));
    expect('l\'insertion : deux séries (gras, puis simple) du même numéro 1', adds.length === 2 && adds.every(el => el.getAttribute('data-id') === '1') && adds.map(el => el.textContent).join('') === 'ajout simple', adds.map(el => el.outerHTML));
    expect('la suppression garde son texte, sous le numéro 2, et le déplacement est une suppression de plus (numéro 3)', gone.length === 2 && gone[0].getAttribute('data-id') === '2' && gone[0].textContent === 'supprimé' && gone[1].getAttribute('data-id') === '3' && gone[1].textContent === 'déplacé', gone.map(el => el.outerHTML));
    const meta = out.suiviModifications || {};
    expect('l\'auteur et la date de chaque révision', meta['1'] && meta['1'].authorName === 'Marie Dupont' && meta['1'].createdAt === '2026-11-05T09:30:00.000Z' && meta['1'].author === null && meta['2'].authorName === 'Paul Martin' && meta['2'].createdAt === '2026-11-06T14:00:00.000Z' && meta['3'].authorName === 'Marie Dupont', meta);
    expect('seule la mise en forme suivie est comptée (acceptée telle quelle), ni les ajouts ni les suppressions', countOf(out.report, 'trackedChanges') === 1, out.report);
    const plainDoc = await imported({ body: p('Rien de suivi') });
    expect('un fichier sans modification suivie : aucune métadonnée', plainDoc.suiviModifications === null, plainDoc.suiviModifications);
    // Dans le VRAI éditeur : les modifications sont en attente, avec leur auteur.
    Editor.setHTML(out.html, out.suiviModifications);
    await sleep(250);
    const kept = Editor.getHTML();
    expect('l\'éditeur garde les insertions et les suppressions numérotées', /<ins data-id="1">/.test(kept) && /<del data-id="2">/.test(kept) && /<del data-id="3">/.test(kept), kept.slice(0, 500));
    let saved = null;
    try { saved = await Editor.getSuiviModificationsForSave(); } catch (e) { saved = { error: String(e) }; }
    const savedText = JSON.stringify(saved);
    expect('à l\'enregistrement, les auteurs du fichier sont gardés', /Marie Dupont/.test(savedText) && /Paul Martin/.test(savedText), savedText.slice(0, 300));
    return result(bad);
  });

  const COMMENT_NS = 'xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml"';
  const commentXml = (id, author, date, paraId, paragraphs) => `<w:comment ${COMMENT_NS} w:id="${id}" w:author="${author}" w:date="${date}" w:initials="X">${paragraphs.map((text, i) => `<w:p w14:paraId="${paraId}${i === paragraphs.length - 1 ? '' : '0'}"><w:r><w:t>${esc(text)}</w:t></w:r></w:p>`).join('')}</w:comment>`;
  const COMMENT_PARTS = () => ({
    comments: [
      commentXml(0, 'Marie Dupont', '2026-11-05T09:30:00Z', '0000000A', ['Premier paragraphe', 'Second paragraphe']),
      commentXml(1, 'Paul Martin', '2026-11-05T10:00:00Z', '0000000C', ['Je réponds']),
      commentXml(2, 'Marie Dupont', '2026-11-05T11:00:00Z', '0000000D', ['À revoir']),
      commentXml(3, 'Marie Dupont', '2026-11-05T12:00:00Z', '0000000E', ['Sans passage']),
    ].join(''),
    docRels: [{ id: 'rIdExt', type: 'commentsExtended', target: 'commentsExtended.xml' }],
    parts: { 'word/commentsExtended.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w15:commentsEx ${COMMENT_NS}><w15:commentEx w15:paraId="0000000A" w15:done="0"/><w15:commentEx w15:paraId="0000000C" w15:paraIdParent="0000000A" w15:done="0"/><w15:commentEx w15:paraId="0000000D" w15:done="1"/><w15:commentEx w15:paraId="0000000E" w15:done="0"/></w15:commentsEx>` },
  });
  const COMMENT_BODY = () => {
    const ref = id => `<w:r><w:commentReference w:id="${id}"/></w:r>`;
    return p(r('Avant ') + '<w:commentRangeStart w:id="0"/><w:commentRangeStart w:id="1"/>' + r('passage commenté') + '<w:commentRangeEnd w:id="0"/>' + ref(0) + '<w:commentRangeEnd w:id="1"/>' + ref(1) + r(' puis ') + '<w:commentRangeStart w:id="2"/>' + r('début d\'un passage'))
      + p(r('suite du passage') + '<w:commentRangeEnd w:id="2"/>' + ref(2) + r(' et ') + '<w:commentRangeStart w:id="3"/><w:commentRangeEnd w:id="3"/>' + ref(3));
  };

  add('docxImport_comments_become_threads_with_author_date_replies_and_resolved', 'les commentaires de Word deviennent des fils de l\'éditeur : la marque sur le passage (aussi sur deux paragraphes), les messages (auteur, texte sur plusieurs paragraphes, date), la réponse dans le fil de son commentaire, l\'état résolu ; un commentaire sans passage est compté', async () => {
    const { bad, expect } = checker();
    const out = await imported(Object.assign({ body: COMMENT_BODY() }, COMMENT_PARTS()));
    const root = sectionOf(out);
    const marks = Array.from(root.querySelectorAll('span.comment-mark'));
    const ids = Array.from(new Set(marks.map(el => el.getAttribute('data-comment-id'))));
    expect('deux fils marqués (le commentaire et sa réponse n\'en font qu\'un)', ids.length === 2 && out.comments.length === 2, [ids, out.comments.map(t => t.id)]);
    const [first, second] = out.comments;
    expect('le premier fil : deux messages dans l\'ordre des dates, le commentaire sur deux paragraphes puis la réponse', first.messages.length === 2 && first.messages[0].auteur === 'Marie Dupont' && first.messages[0].texte === 'Premier paragraphe\nSecond paragraphe'
      && first.messages[0].creeLe === '2026-11-05T09:30:00.000Z' && first.messages[1].auteur === 'Paul Martin' && first.messages[1].texte === 'Je réponds' && first.resolved === false, first);
    expect('sa marque couvre « passage commenté »', marks.filter(el => el.getAttribute('data-comment-id') === first.id).map(el => el.textContent).join('') === 'passage commenté', marks.map(el => el.outerHTML));
    expect('le second fil est résolu (marque data-resolved) et sa marque court sur les deux paragraphes', second.resolved === true && marks.filter(el => el.getAttribute('data-comment-id') === second.id).length === 2 && marks.filter(el => el.getAttribute('data-comment-id') === second.id).every(el => el.getAttribute('data-resolved') === 'true'), marks.map(el => el.outerHTML));
    expect('le commentaire sans passage de texte est compté, non repris', countOf(out.report, 'comments') === 1, out.report);
    const kept = await inEditor(out.html);
    expect('l\'éditeur garde les marques des deux fils', ids.every(id => kept.indexOf('data-comment-id="' + id + '"') >= 0), kept.slice(0, 400));
    const none = await imported({ body: p('Rien à commenter') });
    expect('sans commentaire : aucun fil', none.comments.length === 0, none.comments);
    return result(bad);
  });

  add('docxImport_imported_threads_enter_the_comments_table_at_the_first_save', 'les fils d\'un Word importé s\'ouvrent au clic sur leur marque avant l\'enregistrement ; au premier enregistrement leurs messages entrent dans la table des fils, au numéro du modèle', async (h) => {
    const { bad, expect } = checker();
    const TABLE = 'Publipostage_Commentaires';
    const out = await imported(Object.assign({ body: COMMENT_BODY() }, COMMENT_PARTS()));
    await h.resetEditor();
    Editor.setHTML(out.html, out.suiviModifications);
    Comments.stageImported(out.comments);
    await sleep(250);
    const rowsOf = (modeleId) => {
      const t = window.__gristStub.state.rows[TABLE];
      const rows = [];
      if (t) for (let i = 0; i < t.id.length; i++) if (Number(t.ModeleId[i]) === Number(modeleId)) rows.push({ cid: t.CommentId[i], auteur: t.Auteur[i], texte: t.Texte[i] });
      return rows;
    };
    const mark = document.querySelector('.tiptap .comment-mark[data-comment-id="' + out.comments[0].id + '"]');
    mark.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    await sleep(300);
    const popup = document.getElementById('v2-comment-popup');
    expect('avant l\'enregistrement, un clic sur la marque ouvre le fil et montre ses deux messages', !!popup && popup.style.display !== 'none' && popup.querySelectorAll('.v2-comment-popup-message').length === 2, popup && popup.textContent.slice(0, 200));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(150);
    document.getElementById('template-name').value = 'Word avec commentaires';
    await h.clickButton('btn-save');
    await sleep(900);
    const modeleId = Templates.getCurrentId();
    const rows = rowsOf(modeleId);
    expect('le modèle est enregistré et la table des fils a les trois messages, au numéro du modèle', !!modeleId && rows.length === 3, { modeleId, rows });
    expect('les auteurs et textes du fichier', rows.some(r => r.auteur === 'Marie Dupont' && r.texte === 'Premier paragraphe\nSecond paragraphe') && rows.some(r => r.auteur === 'Paul Martin' && r.texte === 'Je réponds') && rows.some(r => r.texte === 'À revoir'), rows);
    expect('chaque fil de la table a sa marque dans le texte', Array.from(new Set(rows.map(r => r.cid))).every(cid => Editor.getHTML().indexOf('data-comment-id="' + cid + '"') >= 0), rows.map(r => r.cid));
    return result(bad);
  });

  add('docxImport_threads_refused_by_grist_are_said_kept_and_retried_at_the_next_save', 'Grist refuse d\'écrire dans la table des commentaires au premier enregistrement d\'un Word importé : une fenêtre le dit (le modèle, lui, est enregistré), les fils restent ouverts au clic, rien n\'est perdu ; l\'enregistrement suivant, une fois l\'écriture permise, les écrit', async (h) => {
    const { bad, expect } = checker();
    const TABLE = 'Publipostage_Commentaires';
    const out = await imported(Object.assign({ body: COMMENT_BODY() }, COMMENT_PARTS()));
    await h.resetEditor();
    Editor.setHTML(out.html, out.suiviModifications);
    Comments.stageImported(out.comments);
    await sleep(250);
    const rowsOf = (modeleId) => {
      const t = window.__gristStub.state.rows[TABLE];
      const rows = [];
      if (t) for (let i = 0; i < t.id.length; i++) if (Number(t.ModeleId[i]) === Number(modeleId)) rows.push({ cid: t.CommentId[i], auteur: t.Auteur[i], texte: t.Texte[i] });
      return rows;
    };
    const dialog = () => { const el = document.getElementById('pp-dialog-modal'); return el && el.style.display !== 'none' && el.getBoundingClientRect().width > 0 ? el : null; };
    const closeDialog = async () => { const b = document.querySelector('#pp-dialog-modal .var-modal-actions button'); if (b) b.click(); await sleep(250); };
    // Les numéros de modèle repartent à chaque cas : une table des fils laissée pleine par un cas d'avant donnerait des messages à ce numéro-ci.
    const filled = window.__gristStub.state.rows[TABLE];
    if (filled) Object.keys(filled).forEach(column => { filled[column] = []; });
    window.__gristStub.denyTable(TABLE, true);
    document.getElementById('template-name').value = 'Word refusé';
    await h.clickButton('btn-save');
    await sleep(900);
    const modeleId = Templates.getCurrentId();
    expect('le modèle est enregistré malgré le refus des fils', !!modeleId, modeleId);
    expect('aucun message n\'est entré dans la table des fils', rowsOf(modeleId).length === 0, rowsOf(modeleId));
    const told = dialog();
    expect('une fenêtre dit que les discussions du Word n\'ont pas été enregistrées, et pourquoi (Grist refuse, règle d\'accès)', !!told && /Discussions du Word non enregistrées|Word discussions not saved/.test(told.textContent) && /refuse|refuses/.test(told.textContent), told && told.textContent);
    await closeDialog();
    expect('« Fermer » ferme la fenêtre', !dialog(), dialog() && dialog().textContent);
    const mark = document.querySelector('.tiptap .comment-mark[data-comment-id="' + out.comments[0].id + '"]');
    mark.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    await sleep(300);
    const popup = document.getElementById('v2-comment-popup');
    expect('le fil s\'ouvre toujours au clic sur sa marque, avec ses deux messages : rien n\'a été perdu', !!popup && popup.style.display !== 'none' && popup.querySelectorAll('.v2-comment-popup-message').length === 2, popup && popup.textContent);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(150);
    window.__gristStub.denyTable(TABLE, false);
    await h.clickButton('btn-save');
    await sleep(900);
    expect('l\'enregistrement suivant, l\'écriture permise, écrit les trois messages au numéro du modèle', rowsOf(modeleId).length === 3, rowsOf(modeleId));
    expect('plus aucune fenêtre', !dialog(), dialog() && dialog().textContent);
    await h.clickButton('btn-save');
    await sleep(700);
    expect('un enregistrement de plus n\'écrit pas deux fois les mêmes messages', rowsOf(modeleId).length === 3, rowsOf(modeleId));
    return result(bad);
  });

  add('docxImport_sections_page_breaks_columns_and_page_borders', 'une section de plus se termine par un saut de page ; une autre mise en page, des colonnes et une bordure de page sont comptées ; le texte reste lisible', async () => {
    const { bad, expect } = checker();
    const first = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417"/></w:sectPr>';
    const last = '<w:sectPr><w:type w:val="nextPage"/><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="1000" w:right="1000" w:bottom="1000" w:left="1000"/><w:cols w:num="2" w:space="708"/><w:pgBorders><w:top w:val="single" w:sz="4"/></w:pgBorders></w:sectPr>';
    const body = p('Section un') + `<w:p><w:pPr>${first}</w:pPr>${r('Fin de la section un')}</w:p>` + p('Section deux');
    const out = await imported({ body, sect: last });
    // La deuxième section est en paysage : le saut de page qui l'ouvre le dit (js/page-sections.js), l'éditeur, la Lecture, le PDF et le Word tournent la page.
    expect('un saut de page tourné en paysage sépare les sections', /Fin de la section un<\/span><\/p><div class="page-break-marker" data-page-orientation="landscape"><\/div>.*Section deux/.test(out.html.replace(/\n/g, '')), out.html);
    // Les deux colonnes de la dernière section sont celles de l'éditeur (une zone « 2 colonnes » : le paragraphe reste dans la colonne de gauche, l'intervalle est celui de Word : 708 twips = 47,2 px).
    expect('la section à deux colonnes devient une zone 2 colonnes, son texte dans la colonne de gauche', /two-columns-zone[^>]*data-zone-gap="47\.2"><div class="two-columns-column"><p[^>]*>.*Section deux.*<\/p><\/div><div class="two-columns-column"><p><\/p><\/div>/.test(out.html.replace(/\n/g, '')), out.html);
    expect('la page est celle de la première section (A4 portrait) : la dernière, en paysage, est annoncée', out.page && out.page.orientation === 'portrait' && out.page.format === 'A4', out.page);
    expect('la deuxième section est comptée, avec sa bordure : ses colonnes sont reprises (rien de compté)', countOf(out.report, 'sections') === 1 && countOf(out.report, 'columns') === 0 && countOf(out.report, 'pageBorders') === 1, out.report);
    return result(bad);
  });

  // Une page 2 en paysage (demande du 11/12, le compte rendu du comité) : le saut de page qui ouvre la section porte son sens, l'éditeur le garde (page tournée dans l'aperçu des pages), et la section qui revient au portrait le dit aussi.
  add('docxImport_a_landscape_section_turns_its_pages_and_the_next_one_turns_them_back', 'une section en paysage au milieu du document : le saut de page qui l\'ouvre porte `data-page-orientation="landscape"`, celui de la section suivante `portrait` ; la première section donne le sens des marges ; une section continue qui tourne la page reçoit son saut ; deux sections de même sens ne posent rien de plus ; le sens seul n\'est pas compté comme une mise en page perdue', async () => {
    const { bad, expect } = checker();
    const portrait = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417"/></w:sectPr>';
    const landscape = (type) => '<w:sectPr>' + (type ? '<w:type w:val="' + type + '"/>' : '') + '<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417"/></w:sectPr>';
    const ends = (sect, text) => `<w:p><w:pPr>${sect}</w:pPr>${r(text)}</w:p>`;
    const body = p('Page un') + ends(portrait, 'Fin un') + p('Page deux') + ends(landscape(), 'Fin deux') + p('Page trois');
    const out = await imported({ body, sect: portrait });
    const flat = out.html.replace(/\n/g, '');
    expect('la première section (portrait) donne le sens des marges', out.page && out.page.orientation === 'portrait', out.page);
    expect('le saut qui ouvre la page 2 la tourne en paysage (le paragraphe de fin de section n\'ajoute pas un second saut)', /Fin un<\/span><\/p><div class="page-break-marker" data-page-orientation="portrait"><\/div>/.test(flat) === false && (flat.match(/class="page-break-marker"/g) || []).length === 2, flat);
    expect('Page deux suit un saut paysage', /<div class="page-break-marker" data-page-orientation="landscape"><\/div>(?:(?!page-break-marker).)*Page deux/.test(flat), flat);
    expect('Page trois suit un saut qui remet le portrait', /<div class="page-break-marker" data-page-orientation="portrait"><\/div>(?:(?!page-break-marker).)*Page trois/.test(flat), flat);
    expect('le sens seul n\'est pas une mise en page perdue (mêmes marges)', !countOf(out.report, 'sections'), out.report);
    // L'éditeur garde les deux sens (le saut de page de l'éditeur les porte), aller-retour compris.
    const kept = await inEditor(out.html);
    expect('l\'éditeur garde les deux sauts tournés', /data-page-orientation="landscape"/.test(kept) && /data-page-orientation="portrait"/.test(kept), kept.slice(0, 600));
    const again = await inEditor(kept);
    expect('recharger le document ne change rien', again === kept, again.slice(0, 300));
    // Une section « continue » qui tourne la page : Word ouvre quand même une page neuve, le saut manque dans le fichier.
    const continuous = await imported({ body: p('Avant') + ends(portrait, 'Fin avant') + p('Après'), sect: landscape('continuous') });
    expect('une section continue en paysage reçoit son saut tourné', /<div class="page-break-marker" data-page-orientation="landscape"><\/div>(?:(?!page-break-marker).)*Après/.test(continuous.html.replace(/\n/g, '')), continuous.html);
    // Deux sections de même sens : un saut de page ordinaire, sans sens.
    const same = await imported({ body: p('Un') + ends(portrait, 'Fin') + p('Deux'), sect: portrait });
    expect('deux sections portrait : un saut de page ordinaire', !/data-page-orientation/.test(same.html), same.html);
    // Un document qui commence en paysage : le sens des marges, pas de saut tourné à poser avant la première page.
    const firstLandscape = await imported({ body: p('Seule'), sect: landscape() });
    expect('un document tout en paysage : sens des marges paysage, aucun saut tourné', firstLandscape.page.orientation === 'landscape' && !/data-page-orientation/.test(firstLandscape.html), [firstLandscape.page, firstLandscape.html]);
    return result(bad);
  });

  // Le sommaire de Word liste les niveaux que son champ dit (`TOC \o "1-1"` : les titres 1) ; l'éditeur listait tous les niveaux et le sommaire s'allongeait d'une page (demande du 11/12).
  add('docxImport_the_table_of_contents_keeps_the_levels_and_the_page_numbers_its_field_asks_for', 'le champ `TOC \\o "1-1"` limite le repère de sommaire au niveau 1 (`data-toc-to`), `\\o "2-3"` à 2-3, `\\n` retire les numéros de page, `\\t` ajoute le niveau de ses styles, une consigne coupée en plusieurs morceaux se lit entière, `\\o "1-3"` reste 1-3, sans réglage rien d\'écrit ; le sommaire de l\'éditeur ne liste plus les titres des autres niveaux', async () => {
    const { bad, expect } = checker();
    const tocStyles = ['TOCHeading', 'TOC1'].map(id => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${id === 'TOCHeading' ? 'TOC Heading' : 'toc 1'}"/><w:basedOn w:val="Normal"/></w:style>`).join('');
    // `pieces` : la consigne telle que Word l'écrit, en plusieurs `instrText` ; `simple` : un champ simple (`fldSimple`).
    const toc = (pieces, simple) => (simple
      ? `<w:p><w:pPr><w:pStyle w:val="TOC1"/></w:pPr><w:fldSimple w:instr="${simple.replace(/"/g, '&quot;')}">${r('Introduction')}</w:fldSimple></w:p>`
      : p('Sommaire', pStyle('TOCHeading')) + `<w:p><w:pPr><w:pStyle w:val="TOC1"/></w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r>${pieces.map(t => `<w:r><w:instrText xml:space="preserve">${t}</w:instrText></w:r>`).join('')}<w:r><w:fldChar w:fldCharType="separate"/></w:r>${r('Introduction')}<w:r><w:tab/></w:r>${r('1')}<w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>`);
    const titles = p('Introduction', pStyle('Heading1')) + p('Contexte', pStyle('Heading2')) + p('Détail', pStyle('Heading3')) + p('Conclusion', pStyle('Heading1'));
    const markerOf = async (pieces, simple) => {
      const out = await imported({ body: toc(pieces, simple) + titles, styles: STYLES({ extra: tocStyles }) });
      const tag = /<div class="toc-marker"[^>]*>/.exec(out.html);
      return { tag: tag ? tag[0] : '', html: out.html };
    };
    const only1 = await markerOf([' TOC \\o "1-1" \\h \\z \\u ']);
    expect('\\o "1-1" : jusqu\'au niveau 1', /data-toc-to="1"/.test(only1.tag) && !/data-toc-from/.test(only1.tag) && !/data-toc-pages/.test(only1.tag), only1.tag);
    const split = await markerOf([' TOC ', '\\o "1-', '2" ', '\\h \\z']);
    expect('une consigne en morceaux se lit entière : 1-2', /data-toc-to="2"/.test(split.tag), split.tag);
    const range = await markerOf([' TOC \\o "2-3" \\h ']);
    expect('\\o "2-3" : niveaux 2 à 3', /data-toc-from="2"/.test(range.tag) && /data-toc-to="3"/.test(range.tag), range.tag);
    const word = await markerOf([' TOC \\o "1-3" \\h \\z \\u ']);
    expect('\\o "1-3" (la valeur de Word) : niveaux 1 à 3, pas tous', /data-toc-to="3"/.test(word.tag), word.tag);
    const noPages = await markerOf([' TOC \\o "1-6" \\n \\h ']);
    expect('\\n : sans numéros de page, tous les niveaux', /data-toc-pages="false"/.test(noPages.tag) && !/data-toc-to/.test(noPages.tag), noPages.tag);
    const styles = await markerOf([' TOC \\o "1-1" \\t "Titre 2,2,Titre 3,3" ']);
    expect('\\t ajoute le niveau de ses styles : 1 à 3', /data-toc-to="3"/.test(styles.tag), styles.tag);
    const simple = await markerOf(null, ' TOC \\o "1-1" \\h ');
    expect('un champ simple (fldSimple) se lit de même', /data-toc-to="1"/.test(simple.tag), simple.tag);
    const plain = await markerOf([' TOC ']);
    expect('un TOC sans réglage : tous les niveaux, avec les numéros (seule la mise en forme de Word est écrite)', !/data-toc-(from|to|pages)/.test(plain.tag) && /data-toc-look="word"/.test(plain.tag), plain.tag);
    // Dans l'éditeur : le sommaire ne liste que les titres de niveau 1, et le réglage survit à l'enregistrement.
    const kept = await inEditor(only1.html);
    const marker = document.querySelector('#editor-container .tiptap .toc-marker');
    const listed = marker ? marker.textContent : '';
    expect('le HTML de l\'éditeur garde le réglage', /data-toc-to="1"/.test(kept), kept.slice(0, 300));
    expect('le sommaire de l\'éditeur liste les titres 1 et pas les autres', /Introduction/.test(listed) && /Conclusion/.test(listed) && !/Contexte/.test(listed) && !/Détail/.test(listed), listed.slice(0, 300));
    return result(bad);
  });

  // La mise en forme du sommaire de Word (demande du 11/12 : « rendre le sommaire aussi proche que possible ») : le repère garde les réglages des styles « TM 1 » à « TM n » du fichier.
  add('docxImport_the_table_of_contents_keeps_the_look_of_its_word_styles', 'le repère de sommaire garde la mise en forme de Word : `data-toc-look="word"` (ni titre « Sommaire », ni gras de l\'éditeur), `data-toc-levels` (retrait, avant, après, corps, interligne, gras de chaque style TM 1 à TM 3, tels que le fichier les dit, avec ceux des valeurs par défaut du document), `data-toc-leader="none"` quand le cran à droite n\'a pas de points de conduite ; le HTML de l\'éditeur les garde ; un titre « TOC Heading » fondé sur « Titre 1 » (niveau hiérarchique 9) n\'est pas un titre de l\'éditeur', async () => {
    const { bad, expect } = checker();
    const style = (id, name, pPr, rPr, based) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="${based || 'Normal'}"/>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}</w:style>`;
    const dots = '<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9350"/></w:tabs>';
    const plainTab = '<w:tabs><w:tab w:val="right" w:pos="9350"/></w:tabs>';
    const stylesOf = tab => STYLES({ extra: style('TOC1', 'toc 1', tab + '<w:spacing w:after="100"/>')
      + style('TOC2', 'toc 2', '<w:spacing w:after="100"/><w:ind w:left="220"/>', '<w:sz w:val="20"/>')
      + style('TOC3', 'toc 3', '<w:spacing w:before="40" w:after="100"/><w:ind w:left="440"/>', '<w:b/>')
      + style('TOCHeading', 'TOC Heading', '<w:outlineLvl w:val="9"/>', '', 'Heading1') });
    const entry = (id, text, first) => `<w:p><w:pPr><w:pStyle w:val="${id}"/></w:pPr>${first ? '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-3" \\h </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>' : ''}${r(text)}<w:r><w:tab/></w:r>${r('1')}</w:p>`;
    const body = p('Table des matières', pStyle('TOCHeading')) + entry('TOC1', 'Un', true) + entry('TOC2', 'Deux') + entry('TOC3', 'Trois') + '<w:p><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>' + p('Un', pStyle('Heading1')) + p('Deux', pStyle('Heading2'));
    const out = await imported({ body, styles: stylesOf(dots) });
    const tag = (/<div class="toc-marker"[^>]*>/.exec(out.html) || [''])[0];
    const levels = (/data-toc-levels="([^"]*)"/.exec(tag) || [])[1];
    expect('le repère porte la mise en forme de Word', /data-toc-look="word"/.test(tag), tag);
    expect('les trois niveaux : retrait 0, 11 et 22 pt ; avant 0, 0 et 2 pt ; après 5 pt ; corps 11, 10 et 11 pt ; interligne 1,079 ; gras au troisième', levels === '0/0/5/11/1.08/0/Calibri;11/0/5/10/1.08/0/Calibri;22/2/5/11/1.08/1/Calibri', levels);
    expect('des points de conduite (le cran à droite en a)', !/data-toc-leader/.test(tag), tag);
    const root = sectionOf(out);
    expect('le titre « Table des matières » est un paragraphe, pas un titre : le sommaire ne se liste pas lui-même', !!root.querySelector('p') && root.querySelectorAll('h1').length === 1 && root.querySelectorAll('h1')[0].textContent === 'Un', out.html.slice(0, 400));
    const noLeader = await imported({ body, styles: stylesOf(plainTab) });
    expect('un cran à droite sans points de conduite : `data-toc-leader="none"`', /data-toc-leader="none"/.test((/<div class="toc-marker"[^>]*>/.exec(noLeader.html) || [''])[0]), noLeader.html.slice(0, 300));
    const kept = await inEditor(out.html);
    expect('l\'éditeur garde la mise en forme', /data-toc-look="word"/.test(kept) && kept.indexOf('data-toc-levels="0/0/5/11/1.08/0/Calibri;11/0/5/10/1.08/0/Calibri;22/2/5/11/1.08/1/Calibri"') > 0, kept.slice(0, 400));
    return result(bad);
  });

  // Un « Titre bleu » de la maison (style sans nom de titre, mais au niveau hiérarchique 1) est un titre du plan de Word : le sommaire `\u` le liste, le volet de navigation aussi. Ignoré, il restait un paragraphe
  // et le sommaire de l'éditeur, qui se refait des titres, restait vide (« Aucun titre trouvé »).
  add('docxImport_a_paragraph_of_the_word_outline_is_a_heading_even_when_its_style_is_not_called_heading', 'un paragraphe au niveau hiérarchique 1 à 6 de Word (par son style personnalisé, ou posé à la main) devient un titre de ce niveau (h1 à h6) ; le niveau 9 (corps de texte), lui, reste un paragraphe ; un style « Titre 2 » garde son niveau', async () => {
    const { bad, expect } = checker();
    const style = (id, name, pPr, based) => `<w:style w:type="paragraph" w:customStyle="1" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="${based || 'Normal'}"/><w:pPr>${pPr}</w:pPr></w:style>`;
    const styles = STYLES({ extra: style('TitreBleu', 'Titre bleu', '<w:keepNext/><w:outlineLvl w:val="0"/>') + style('SousTitreBleu', 'Sous-titre bleu', '<w:outlineLvl w:val="1"/>', 'TitreBleu') + style('Corps9', 'Corps neuf', '<w:outlineLvl w:val="9"/>', 'TitreBleu') });
    const body = p('Premier', pStyle('TitreBleu')) + p('Texte') + p('Second', pStyle('SousTitreBleu')) + p('A la main', '<w:outlineLvl w:val="2"/>') + p('Corps', pStyle('Corps9')) + p('Deux', pStyle('Heading2'));
    const out = await imported({ body, styles });
    const root = sectionOf(out);
    const tags = Array.from(root.children).map(el => el.tagName + ':' + el.textContent);
    expect('le titre bleu est un h1, le sous-titre un h2, le niveau posé à la main un h3', tags.join('|') === 'H1:Premier|P:Texte|H2:Second|H3:A la main|P:Corps|H2:Deux', tags.join('|'));
    return result(bad);
  });

  // Le titre blanc sur bandeau bleu : un titre (Titre 1, ou un titre du plan) dont le paragraphe ou le style porte une trame. L'éditeur n'a pas de cadre autour d'un titre (le tableau d'une case des paragraphes
  // le sortirait du plan, du sommaire et des signets) : la trame est un réglage du titre (`data-shade`, WordLayout). Ignorée, son texte blanc disparaissait sur le blanc de la page.
  add('docxImport_a_heading_keeps_the_shading_of_its_paragraph_or_its_style', 'un titre (style de titre ou titre du plan) dont le paragraphe ou le style a une trame garde son fond : `data-shade` (hexadécimal minuscule) et `background-color` ; il reste un titre de premier niveau (sommaire) ; sans trame, ou « auto », rien ; l\'éditeur le garde', async () => {
    const { bad, expect } = checker();
    const style = (id, name, pPr, rPr, based) => `<w:style w:type="paragraph" w:customStyle="1" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="${based || 'Normal'}"/><w:pPr>${pPr}</w:pPr><w:rPr>${rPr}</w:rPr></w:style>`;
    const blue = '<w:shd w:val="clear" w:color="auto" w:fill="00B0F0"/>';
    const styles = STYLES({ extra: style('TitreBleu', 'Titre bleu', '<w:keepNext/>' + blue + '<w:outlineLvl w:val="0"/>', '<w:b/><w:color w:val="FFFFFF"/>')
      + style('TitreAuto', 'Titre auto', '<w:shd w:val="clear" w:color="auto" w:fill="auto"/><w:outlineLvl w:val="0"/>', '') });
    const body = p('Du style', pStyle('TitreBleu')) + p('Texte') + p('Du paragraphe', pStyle('Heading2') + '<w:shd w:val="clear" w:color="auto" w:fill="FFC000"/>') + p('Sans trame', pStyle('Heading1')) + p('Auto', pStyle('TitreAuto'));
    const out = await imported({ body, styles });
    const root = sectionOf(out);
    const tags = Array.from(root.children).map(el => el.tagName + ':' + (el.getAttribute('data-shade') || '-'));
    expect('titre bleu du style : h1 à 00b0f0 ; titre du paragraphe : h2 à ffc000 ; sans trame et « auto » : rien', tags.join('|') === 'H1:00b0f0|P:-|H2:ffc000|H1:-|H1:-', tags.join('|') + ' ' + out.html.slice(0, 300));
    expect('le fond est aussi écrit en style', /<h1[^>]*style="[^"]*background-color: #00b0f0/.test(out.html), out.html.slice(0, 400));
    expect('aucun titre n\'est enfermé dans un tableau (le sommaire ne le verrait plus)', !/<table/.test(out.html), out.html.slice(0, 200));
    const kept = await inEditor(out.html);
    expect('l\'éditeur garde la trame des deux titres', (kept.match(/data-shade="00b0f0"/g) || []).length === 1 && (kept.match(/data-shade="ffc000"/g) || []).length === 1 && /<h1[^>]*background-color: (#00b0f0|rgb\(0, 176, 240\))/.test(kept), kept.slice(0, 500));
    return result(bad);
  });

  // Le numéro de page « Plain Number 3 » de Word : un cadre (`w:framePr xAlign="right"`) devant le paragraphe de texte du pied ; il partage la ligne du texte, à droite. Ignoré, il se posait seul, à gauche, sous le texte.
  add('docxImport_a_frame_at_the_right_edge_shares_the_line_of_the_paragraph_that_follows_it', 'un paragraphe en cadre calé à droite (`framePr xAlign="right"`) devant un autre paragraphe ne fait qu\'une ligne de deux cases avec lui : le texte à gauche, le cadre à droite, aligné à droite ; seul (sans paragraphe après), il est aligné à son bord ; un cadre en lettrine ou posé sur la page n\'est pas touché', async () => {
    const { bad, expect } = checker();
    const sect = '<w:sectPr><w:footerReference w:type="default" r:id="rIdF1"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417" w:header="708" w:footer="708"/></w:sectPr>';
    const frame = '<w:framePr w:wrap="none" w:vAnchor="text" w:hAnchor="margin" w:xAlign="right" w:y="1"/>';
    const fld = '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>';
    const before = await imported({ body: p('Corps'), sect, footers: { 1: p(fld + r('/'), frame) + p('Comité Innovation', '<w:ind w:right="360"/>') } });
    const zone = dom(before.headerFooter.footer.default);
    const cells = Array.from(zone.querySelectorAll('table td'));
    expect('une seule ligne de deux cases', zone.querySelectorAll('table').length === 1 && cells.length === 2 && zone.querySelectorAll('tr').length === 1, before.headerFooter.footer.default.slice(0, 400));
    expect('le texte est dans la case de gauche, le numéro dans celle de droite', cells.length === 2 && /Comité Innovation/.test(cells[0].textContent) && /\//.test(cells[1].textContent) && !/Comité/.test(cells[1].textContent), cells.map(c => c.textContent));
    expect('le numéro est aligné à droite, la case de droite est étroite', cells.length === 2 && /text-align: right/.test(cells[1].innerHTML) && Number(cells[1].getAttribute('colwidth')) < 120 && Number(cells[0].getAttribute('colwidth')) > 400, cells.map(c => c.getAttribute('colwidth')));
    expect('sans trait', cells.every(c => c.getAttribute('data-border-top') === 'none' && c.getAttribute('data-border-left') === 'none'), cells.map(c => c.outerHTML.slice(0, 120)));
    const alone = await imported({ body: p('Corps'), sect, footers: { 1: p('Comité') + p(fld, frame) } });
    expect('un cadre sans paragraphe après lui : seul, aligné à droite', !/<table/.test(alone.headerFooter.footer.default) && /text-align: right/.test(alone.headerFooter.footer.default.split('</p>')[1] || ''), alone.headerFooter.footer.default.slice(0, 500));
    const center = await imported({ body: p('Corps'), sect, footers: { 1: p(fld, frame.replace('xAlign="right"', 'xAlign="center"')) + p('Texte') } });
    expect('cadre au centre : aligné au centre', /text-align: center/.test(center.headerFooter.footer.default), center.headerFooter.footer.default.slice(0, 500));
    const drop = await imported({ body: p('Corps'), sect, footers: { 1: p('L', '<w:framePr w:dropCap="drop" w:lines="3" w:xAlign="right"/>') + p('Texte') } });
    expect('une lettrine n\'est pas un cadre calé : aucun tableau', !/<table/.test(drop.headerFooter.footer.default), drop.headerFooter.footer.default.slice(0, 300));
    return result(bad);
  });

  // La trame d'un titre bleu : écrite `solid` avec le bleu en `w:color` et `fill="auto"`, ou en couleur de thème seule, ou à 50 %, ou sur le texte : Word la dessine, son texte blanc se lit dessus. Lire le seul `w:fill` la perdait,
  // et le titre blanc disparaissait avec elle.
  add('docxImport_every_way_word_writes_a_shading_gives_the_colour_it_draws', 'une trame de paragraphe, de case ou de texte se lit comme Word la dessine : `clear` = `fill`, `solid` = `color` (avec `fill="auto"`), `pct50` = l\'encre à moitié sur le fond, un fond de thème sans `fill`, des rayures à 33 % ; `clear` avec `auto` partout ne pose rien', async () => {
    const { bad, expect } = checker();
    const theme = '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:themeElements><a:clrScheme name="t"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="44546A"/></a:dk2><a:lt2><a:srgbClr val="E7E6E6"/></a:lt2><a:accent1><a:srgbClr val="4472C4"/></a:accent1><a:accent2><a:srgbClr val="ED7D31"/></a:accent2><a:accent3><a:srgbClr val="A5A5A5"/></a:accent3><a:accent4><a:srgbClr val="FFC000"/></a:accent4><a:accent5><a:srgbClr val="5B9BD5"/></a:accent5><a:accent6><a:srgbClr val="70AD47"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme></a:themeElements></a:theme>';
    const white = '<w:b/><w:color w:val="FFFFFF"/>';
    const body = [
      p(r('Plein', white), '<w:shd w:val="solid" w:color="00B0F0" w:fill="auto"/>'),
      p(r('Theme', white), '<w:shd w:val="clear" w:color="auto" w:fill="auto" w:themeFill="accent2"/>'),
      p(r('Moitie', white), '<w:shd w:val="pct50" w:color="000000" w:fill="FFFFFF"/>'),
      p(r('Rayures', white), '<w:shd w:val="horzStripe" w:color="FF0000" w:fill="auto"/>'),
      p(r('Rien', '<w:b/>'), '<w:shd w:val="clear" w:color="auto" w:fill="auto"/>'),
      p(r('Classique', white), '<w:shd w:val="clear" w:color="auto" w:fill="0070C0"/>'),
      p(r('Texte plein', '<w:shd w:val="solid" w:color="FFFF00" w:fill="auto"/>') + r(' suite')),
    ].join('');
    const out = await imported({ body, parts: { 'word/theme/theme1.xml': theme }, docRels: [{ id: 'rIdTheme', type: 'theme', target: 'theme/theme1.xml' }] });
    const fillBefore = word => { const i = out.html.indexOf(word); const head = out.html.slice(Math.max(0, i - 700), i); const all = head.match(/background-color: #([0-9a-f]{6})/g) || []; return all.length ? all[all.length - 1].slice(-6) : null; };
    expect('trame pleine : l\'encre (00B0F0) et non rien', fillBefore('Plein') === '00b0f0', fillBefore('Plein'));
    expect('fond de thème sans `fill` : accent2 (ED7D31)', fillBefore('Theme') === 'ed7d31', fillBefore('Theme'));
    expect('50 % de noir sur blanc : 7F7F7F', fillBefore('Moitie') === '7f7f7f', fillBefore('Moitie'));
    expect('rayures à 33 % de rouge sur blanc : FFAAAA', fillBefore('Rayures') === 'ffaaaa', fillBefore('Rayures'));
    expect('« auto » partout : pas de fond sur ce paragraphe', fillBefore('Rien') === fillBefore('Rayures') || fillBefore('Rien') === null, fillBefore('Rien'));
    expect('trame claire ordinaire : 0070C0', fillBefore('Classique') === '0070c0', fillBefore('Classique'));
    expect('texte à trame pleine : surlignage jaune FFFF00', /background-color: #ffff00[^>]*>Texte plein|Texte plein/.test(out.html) && /background-color: #ffff00/.test(out.html), out.html.slice(-400));
    return result(bad);
  });

  // Les images flottantes d'un en-tête ou d'un pied : posées sur la FEUILLE par Word, elles deviennent des calques répétés (`data-repeat`) du premier paragraphe du corps, pas des images collées dans la ligne de l'en-tête.
  add('docxImport_a_floating_header_logo_is_a_repeated_layer_at_the_place_word_gives_it', 'un logo flottant d\'en-tête (depuis la page, depuis la marge à droite, depuis son paragraphe) devient un calque derrière le texte répété sur chaque page, posé dans le premier paragraphe du corps à la place de Word (page de 595,3 pt, marges de 70,85 pt) ; la zone n\'en garde rien ; une image en ligne reste dans la zone ; une image d\'un pied posée depuis son paragraphe, ou habillée avec du texte autour, reste dans la zone et compte ; la zone de la première page ne répète pas son calque ; les repères du corps suivent ceux de l\'en-tête', async () => {
    const { bad, expect } = checker();
    const media = { 'image1.png': RED_BLUE(), 'image2.png': RED_BLUE() };
    const hdrRels = { 'word/_rels/header1.xml.rels': rels([IMAGE_REL('rIdImg1', 'image1.png'), IMAGE_REL('rIdImg2', 'image2.png')]), 'word/_rels/header2.xml.rels': rels([IMAGE_REL('rIdImg1', 'image1.png')]), 'word/_rels/footer1.xml.rels': rels([IMAGE_REL('rIdImg1', 'image1.png')]) };
    const docRels = [IMAGE_REL('rIdImg9', 'image1.png')];
    const sect = refs => `<w:sectPr>${refs}<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="2268" w:right="1417" w:bottom="1417" w:left="1417" w:header="708" w:footer="708"/></w:sectPr>`;
    const style = el => el.getAttribute('style') || '';
    const num = (el, name) => Number((new RegExp(name + ': (-?[\\d.]+)px').exec(style(el)) || [])[1]);
    const px = pt => pt * 96 / 72;
    const right = x => x.replace('<wp:positionH relativeFrom="margin"><wp:posOffset>0</wp:posOffset>', '<wp:positionH relativeFrom="margin"><wp:align>right</wp:align>');
    const header = p(loose({ rid: 'rIdImg1', from: 'page', x: 30, fromV: 'page', y: 20, w: 150, h: 46 }) + right(loose({ rid: 'rIdImg2', from: 'margin', x: 0, fromV: 'paragraph', y: 5, w: 130, h: 24 })) + drawing({ rid: 'rIdImg1', w: 40, h: 20 }));
    const out = await imported({ body: p(drawing({ rid: 'rIdImg9', w: 60, h: 30 }) + r('Corps')), sect: sect('<w:headerReference w:type="default" r:id="rIdH1"/>'), headers: { 1: header }, media, docRels, parts: hdrRels });
    const bodyImgs = Array.from(sectionOf(out).querySelectorAll('img.editor-image'));
    const layers = bodyImgs.filter(img => img.getAttribute('data-layer') === 'behind');
    expect('deux calques répétés derrière le texte dans le corps', layers.length === 2 && layers.every(img => img.getAttribute('data-repeat') === 'true'), bodyImgs.map(img => img.outerHTML.slice(0, 120)));
    expect('ils ouvrent le premier paragraphe, avant l\'image du corps', bodyImgs.length === 3 && bodyImgs[2].getAttribute('data-layer') === null, bodyImgs.length);
    expect('le premier : à 30 pt du bord gauche et 20 pt du haut de la feuille', near(num(layers[0], 'left'), px(30), 0.8) && near(num(layers[0], 'top'), px(20), 0.8), style(layers[0]));
    expect('le second : calé à droite de la marge (595,3 - 70,85 - 130 pt) et à 35,4 + 5 pt du haut (distance d\'en-tête + décalage du paragraphe)', near(num(layers[1], 'left'), px(595.3 - 70.85 - 130), 0.8) && near(num(layers[1], 'top'), px(35.4 + 5), 0.8), style(layers[1]));
    const zone = out.headerFooter ? out.headerFooter.header.default : '';
    expect('l\'en-tête garde l\'image en ligne seule', (zone.match(/<img/g) || []).length === 1 && !/data-layer/.test(zone), zone.slice(0, 300));
    expect('rien n\'est compté parmi les images flottantes restées dans le texte', countOf(out.report, 'floatingImages') === 0, out.report);
    expect('un repère par calque, d\'abord ceux de l\'en-tête : depuis la page, depuis la marge', out.anchors.length === 2 && out.anchors[0].h.rel === 'page' && out.anchors[1].h.align === 'right' && out.anchors[1].v.rel === 'page', out.anchors);
    // Un pied : « depuis son paragraphe » n'a pas de place connue (la hauteur du pied manque) ; depuis la page, oui.
    const footer = p(loose({ rid: 'rIdImg1', from: 'margin', x: 10, fromV: 'paragraph', y: 0 }) + loose({ rid: 'rIdImg1', from: 'page', x: 10, fromV: 'bottomMargin', y: 5 }));
    const foot = await imported({ body: p('Corps'), sect: sect('<w:footerReference w:type="default" r:id="rIdF1"/>'), footers: { 1: footer }, media, parts: hdrRels });
    const footImgs = Array.from(sectionOf(foot).querySelectorAll('img.editor-image'));
    expect('pied : le calque posé depuis la marge du bas est repris', footImgs.length === 1 && near(num(footImgs[0], 'top'), px(841.9 - 70.85 + 5), 0.8), footImgs.map(img => img.outerHTML.slice(0, 140)));
    expect('pied : l\'image « depuis le paragraphe » reste dans la zone et compte', (foot.headerFooter.footer.default.match(/<img/g) || []).length === 1 && countOf(foot.report, 'floatingImages') === 1, { zone: foot.headerFooter && foot.headerFooter.footer.default.slice(0, 200), report: foot.report });
    // Habillé : un en-tête sans texte laisse l'image à la feuille, un en-tête avec du texte la garde dans la zone.
    const square = loose({ rid: 'rIdImg1', from: 'page', x: 30, fromV: 'page', y: 20, wrap: '<wp:wrapSquare wrapText="bothSides"/>' });
    const bare = await imported({ body: p('Corps'), sect: sect('<w:headerReference w:type="default" r:id="rIdH1"/>'), headers: { 1: p(square) }, media, parts: hdrRels });
    const texted = await imported({ body: p('Corps'), sect: sect('<w:headerReference w:type="default" r:id="rIdH1"/>'), headers: { 1: p(square + r('Direction')) }, media, parts: hdrRels });
    expect('habillage carré sans texte : calque', sectionOf(bare).querySelectorAll('img[data-layer="behind"]').length === 1, bare.html.slice(0, 300));
    expect('habillage carré avec du texte à contourner : reste dans la zone, compté', sectionOf(texted).querySelectorAll('img[data-layer]').length === 0 && texted.headerFooter.header.default.includes('<img') && countOf(texted.report, 'floatingImages') === 1, { html: texted.html.slice(0, 200), report: texted.report });
    // Première page différente : le calque de la zone « première page » n'est pas répété ; celui que les deux zones portent l'est, une seule fois.
    const first = loose({ rid: 'rIdImg1', from: 'page', x: 300, fromV: 'page', y: 20, w: 80, h: 30 });
    const both = loose({ rid: 'rIdImg1', from: 'page', x: 30, fromV: 'page', y: 20, w: 150, h: 46 });
    const different = await imported({ body: p('Corps'), sect: sect('<w:headerReference w:type="default" r:id="rIdH1"/><w:headerReference w:type="first" r:id="rIdH2"/><w:titlePg/>'), headers: { 1: p(both), 2: p(both + first) }, media, parts: hdrRels });
    const kinds = Array.from(sectionOf(different).querySelectorAll('img.editor-image')).map(img => img.getAttribute('data-repeat') === 'true' ? 'répété' : 'page 1');
    expect('une image commune (répétée) et une de la première page seule', kinds.length === 2 && kinds[0] === 'répété' && kinds[1] === 'page 1', kinds);
    return result(bad);
  });

  add('docxImport_a_header_image_aligned_to_the_right_or_centre_keeps_the_page_edge_it_follows', 'une image d\'en-tête que Word aligne à droite (ou pose depuis la marge de droite) suit le bord droit d\'une page plus large, une image centrée le milieu (`anchor` du repère, puis `data-page-anchor` sur le calque une fois posé dans l\'éditeur) ; une image posée depuis le bord gauche, ou alignée à droite dans la marge de gauche, n\'en suit aucun ; la personne qui la déplace l\'en détache', async () => {
    const { bad, expect } = checker();
    const media = { 'image1.png': RED_BLUE() };
    const hdrRels = { 'word/_rels/header1.xml.rels': rels([IMAGE_REL('rIdImg1', 'image1.png')]) };
    const sect = '<w:sectPr><w:headerReference w:type="default" r:id="rIdH1"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="2268" w:right="1417" w:bottom="1417" w:left="1417" w:header="708" w:footer="708"/></w:sectPr>';
    const aligned = (x, value) => x.replace(/<wp:posOffset>-?\d+<\/wp:posOffset><\/wp:positionH>/, '<wp:align>' + value + '</wp:align></wp:positionH>');
    const kinds = {
      droite: aligned(loose({ from: 'margin', w: 130, h: 24, fromV: 'page', y: 20 }), 'right'),
      'marge de droite': loose({ from: 'rightMargin', x: -140, w: 130, h: 24, fromV: 'page', y: 20 }),
      centre: aligned(loose({ from: 'margin', w: 130, h: 24, fromV: 'page', y: 20 }), 'center'),
      'depuis la page': loose({ from: 'page', x: 300, w: 130, h: 24, fromV: 'page', y: 20 }),
      'à droite dans la marge de gauche': aligned(loose({ from: 'leftMargin', w: 20, h: 24, fromV: 'page', y: 20 }), 'right'),
    };
    const want = { droite: 'right', 'marge de droite': 'right', centre: 'center', 'depuis la page': undefined, 'à droite dans la marge de gauche': undefined };
    let outputs = {};
    for (const name of Object.keys(kinds)) {
      outputs[name] = await imported({ body: p('Corps'), sect, headers: { 1: p(kinds[name]) }, media, parts: hdrRels });
      const spec = outputs[name].anchors && outputs[name].anchors[0];
      expect(name + ' : le repère dit le bord suivi (' + want[name] + ')', !!spec && spec.h.anchor === want[name], spec && spec.h);
    }
    // Dans l'éditeur réel : le calque posé porte le bord (`data-page-anchor`), la grille ne change pas ; un déplacement le détache.
    // L'aperçu A4 allumé dans un éditeur visible (ce que `settleImportedAnchors` demande pour mesurer les pages), quel que soit l'état laissé par les cas d'avant.
    const container = document.getElementById('editor-container');
    const wasA4 = container.classList.contains('a4-preview');
    const wasDisplay = container.style.display;
    container.classList.add('a4-preview');
    container.style.display = '';
    const both = await imported({ body: p('Corps'), sect, headers: { 1: p(kinds.droite) }, media, parts: hdrRels });
    const savedMargins = PageLayout.getMarginsMm();
    PageLayout.setMarginsMm(Object.assign({}, savedMargins, both.page));
    Editor.setHTML(both.html);
    await sleep(400);
    HeaderFooterPreview.settleImportedAnchors();
    await sleep(300);
    const images = () => { const found = []; EditorCore.getEditor().state.doc.descendants((node, pos) => { if (node.type.name === 'editorImage') found.push({ pos, attrs: node.attrs }); }); return found; };
    const placed = images();
    expect('le calque répété garde le bord droit', placed.length === 1 && placed[0].attrs.repeat === true && placed[0].attrs.pageAnchor === 'right', placed.map(i => i.attrs));
    expect('et la grille de page que Word donne (595,3 - 70,85 - 130 pt depuis le bord du contenu)', placed.length === 1 && near(placed[0].attrs.pageLeftPt, 595.3 - 70.85 - 70.85 - 130, 1.2), placed.map(i => i.attrs.pageLeftPt));
    expect('le bord écrit dans le HTML', /data-page-anchor="right"/.test(Editor.getHTML()), Editor.getHTML().slice(0, 300));
    if (placed.length === 1) {
      EditorNodes.moveImageNode(EditorCore.getEditor(), placed[0].pos, { left: 10, top: 10, pageIndex: 0, pageLeftPt: 40, pageTopPt: 25 });
      const moved = images();
      expect('déplacée à la main, elle ne suit plus aucun bord', moved.length === 1 && moved[0].attrs.pageAnchor === null && moved[0].attrs.pageLeftPt === 40, moved.map(i => i.attrs));
    }
    container.classList.toggle('a4-preview', wasA4);
    container.style.display = wasDisplay;
    PageLayout.setMarginsMm(savedMargins);
    Editor.setHTML('<p></p>');
    return result(bad);
  });

  // Un Word importé quand l'éditeur ne peut pas se mesurer (Lecture : éditeur caché ; aperçu A4 éteint) ou sans être affiché (importé en coulisse par GFS) : constat d'Antoine du 14/12 (« de mal en pis »), la note de cadrage
  // montrait son graphique et ses barres (page 4) en haut de la page 1, et le retour à l'éditeur les y fixait pour de bon (`migrateLegacyImagePositions` prenait leur `left` / `top` bruts du fichier pour la grille de page).
  // Chaque image flottante porte son repère de Word (`data-word-anchor`) jusqu'à sa première mise en page.
  const lateAnchorDocument = async () => {
    const media = { 'image1.png': RED_BLUE() };
    const docRels = [IMAGE_REL('rIdImg1', 'image1.png')];
    const lines = Array.from({ length: 64 }, (_, i) => p('Ligne ' + (i + 1) + ' du corps, assez courte pour ne tenir que sur une ligne de la page.')).join('');
    return imported({ body: lines + p(r('Ancre ') + loose({ x: 10, y: 12, w: 100, h: 60 })) + p('Fin'), media, docRels });
  };
  const briefOf = list => list.map(({ attrs }) => ({ pageIndex: attrs.pageIndex, top: attrs.top, pageTopPt: attrs.pageTopPt, wordAnchor: !!attrs.wordAnchor }));
  const layerImages = () => { const found = []; EditorCore.getEditor().state.doc.descendants((node, pos) => { if (node.type.name === 'editorImage' && node.attrs.layer !== 'normal') found.push({ pos, attrs: node.attrs }); }); return found; };
  // Le document dans l'éditeur, comme `loadTemplateIntoEditor` le pose : marges de la page du fichier, puis le texte (la pagination et la pose des images viennent après).
  const openLateAnchorDocument = (doc) => {
    PageLayout.setMarginsMm(Object.assign({}, PageLayout.getMarginsMm(), doc.page));
    Editor.setHTML(doc.html);
  };
  const lateAnchorScene = () => {
    const container = document.getElementById('editor-container');
    const saved = { a4: container.classList.contains('a4-preview'), display: container.style.display, margins: PageLayout.getMarginsMm() };
    return {
      container,
      restore() {
        container.classList.toggle('a4-preview', saved.a4);
        container.style.display = saved.display;
        PageLayout.setMarginsMm(saved.margins);
        Editor.setHTML('<p></p>');
      },
    };
  };

  add('docxImport_a_floating_image_carries_its_word_anchor_until_it_is_placed_on_its_page', 'le HTML importé porte, sur chaque image flottante posée en calque, son repère de Word (`data-word-anchor`, JSON : la page, la marge, la colonne ou le paragraphe d\'où il part, et le décalage) ; l\'éditeur le garde (même après un aller-retour par le HTML) puis l\'efface une fois l\'image sur sa page ; une image en ligne n\'en a pas', async () => {
    const { bad, expect } = checker();
    const scene = lateAnchorScene();
    try {
      scene.container.classList.add('a4-preview');
      scene.container.style.display = '';
      const doc = await lateAnchorDocument();
      const anchored = Array.from(sectionOf(doc).querySelectorAll('img.editor-image[data-word-anchor]'));
      expect('une image porte le repère', anchored.length === 1, doc.html.slice(0, 300));
      const spec = anchored.length ? JSON.parse(anchored[0].getAttribute('data-word-anchor')) : null;
      expect('le repère dit d\'où l\'image part (colonne, paragraphe) et sa taille', !!spec && spec.h.rel === 'column' && spec.v.rel === 'paragraph' && spec.width > 100 && spec.height > 50, spec);
      expect('le repère est aussi dans `anchors`', doc.anchors.length === 1 && JSON.stringify(doc.anchors[0]) === JSON.stringify(spec), doc.anchors);
      const inline = await imported({ body: p(drawing({ rid: 'rIdImg1', w: 120, h: 70 })), media: { 'image1.png': RED_BLUE() }, docRels: [IMAGE_REL('rIdImg1', 'image1.png')] });
      expect('une image en ligne n\'a pas de repère', !/data-word-anchor/.test(inline.html), inline.html.slice(0, 200));
      // Le texte, repris tel quel (un document gardé puis rouvert) : le nœud garde le repère.
      PageLayout.setMarginsMm(Object.assign({}, PageLayout.getMarginsMm(), doc.page));
      scene.container.style.display = 'none';
      Editor.setHTML(doc.html);
      expect('le nœud de l\'éditeur garde le repère et le HTML le réécrit', layerImages().length === 1 && !!layerImages()[0].attrs.wordAnchor && /data-word-anchor=/.test(Editor.getHTML()), briefOf(layerImages()));
      scene.container.style.display = '';
      expect('une image en attente reste calque derrière ou devant le texte', layerImages().length === 1, briefOf(layerImages()));
      await sleep(500);
      const placed = layerImages();
      expect('posée sur sa page (grille de page), le repère effacé', placed.length === 1 && placed[0].attrs.pageIndex >= 1 && !placed[0].attrs.wordAnchor && !/data-word-anchor/.test(Editor.getHTML()), briefOf(placed));
    } finally {
      scene.restore();
    }
    return result(bad);
  });

  add('docxImport_a_word_imported_while_the_editor_is_hidden_places_its_floating_images_on_their_page', 'importé pendant la Lecture (éditeur caché), un Word dont une image flottante est ancrée à un paragraphe de la page 2 : l\'image est posée sur SA page (grille de page, pas les `left` / `top` bruts du fichier), l\'éditeur reste caché après la mesure, et son retour ne déplace plus l\'image', async () => {
    const { bad, expect } = checker();
    const scene = lateAnchorScene();
    try {
      scene.container.classList.add('a4-preview');
      scene.container.style.display = 'none';
      const doc = await lateAnchorDocument();
      openLateAnchorDocument(doc);
      // L'appel de `openImportedDocx`, juste après le chargement.
      const done = HeaderFooterPreview.settleImportedAnchors();
      expect('la pose réussit malgré l\'éditeur caché', done === true, done);
      expect('l\'éditeur est resté caché', scene.container.style.display === 'none', scene.container.style.display);
      const placed = layerImages();
      expect('l\'image est sur une page d\'après la première (grille de page)', placed.length === 1 && placed[0].attrs.pageIndex >= 1, briefOf(placed));
      expect('et son `top` est celui de cette page, loin de la marge du haut', placed.length === 1 && placed[0].attrs.top > 1000, briefOf(placed));
      scene.container.style.display = '';
      Editor.refreshLayout();
      await sleep(350);
      const back = layerImages();
      expect('au retour de l\'éditeur, la page de l\'image n\'a pas bougé', back.length === 1 && placed.length === 1 && back[0].attrs.pageIndex === placed[0].attrs.pageIndex && near(back[0].attrs.pageTopPt, placed[0].attrs.pageTopPt, 1.5), { placed: briefOf(placed), back: briefOf(back) });
    } finally {
      scene.restore();
    }
    return result(bad);
  });

  add('docxImport_a_word_imported_with_the_page_preview_off_places_its_images_when_the_preview_comes_back', 'importé « Aperçu A4 » décoché (rien à mesurer), un Word dont une image est ancrée à la page 2 : la pose attend, puis se fait à la place de Word au retour de l\'aperçu (par le retour de l\'éditeur, ou par la pagination qui suit) AVANT la migration des anciennes images, qui sinon fixait les positions brutes en page 1 ; un autre texte chargé entre-temps n\'est pas touché', async () => {
    const { bad, expect } = checker();
    const scene = lateAnchorScene();
    const importOff = async () => {
      scene.container.style.display = '';
      scene.container.classList.remove('a4-preview');
      const doc = await lateAnchorDocument();
      openLateAnchorDocument(doc);
      return HeaderFooterPreview.settleImportedAnchors();
    };
    try {
      // Retour de l'éditeur (Editor.refreshLayout : la migration des anciennes images y passe).
      let done = await importOff();
      expect('aperçu éteint : rien à mesurer, la pose attend', done === false && layerImages().length === 1 && layerImages()[0].attrs.pageIndex == null && !!layerImages()[0].attrs.wordAnchor, briefOf(layerImages()));
      scene.container.classList.add('a4-preview');
      Editor.refreshLayout();
      await sleep(400);
      let placed = layerImages();
      expect('l\'aperçu revient avec l\'éditeur : l\'image est sur sa page 2 ou plus, pas fixée en page 1', placed.length === 1 && placed[0].attrs.pageIndex >= 1 && placed[0].attrs.top > 1000, briefOf(placed));
      // Retour de l'aperçu par la pagination seule.
      done = await importOff();
      scene.container.classList.add('a4-preview');
      Editor.refreshPaginationPreview();
      await sleep(500);
      placed = layerImages();
      expect('par la pagination qui suit le retour de l\'aperçu : posée aussi', placed.length === 1 && placed[0].attrs.pageIndex >= 1 && placed[0].attrs.top > 1000, briefOf(placed));
      // Un autre texte chargé pendant l'attente : rien ne se pose sur lui.
      done = await importOff();
      Editor.setHTML('<p>Un autre document</p>');
      await sleep(250);
      scene.container.classList.add('a4-preview');
      Editor.refreshLayout();
      Editor.refreshPaginationPreview();
      await sleep(400);
      expect('un autre texte chargé : aucune image à poser, aucune erreur', layerImages().length === 0 && /Un autre document/.test(Editor.getHTML()), Editor.getHTML().slice(0, 200));
    } finally {
      scene.restore();
    }
    return result(bad);
  });

  add('docxImport_a_word_stored_without_being_shown_places_its_images_when_it_is_first_opened', 'un Word importé en coulisse (consigne GFS 111 : le HTML est rangé sans passer par l\'éditeur, aucun appel de pose) : à sa première ouverture, l\'éditeur visible OU caché par la Lecture, l\'image est posée sur sa page 2 sans que personne le demande (pagination qui suit le chargement, en-tête et marges déjà posés), la Lecture est prévenue, et rien n\'est fixé en page 1', async () => {
    const { bad, expect } = checker();
    const scene = lateAnchorScene();
    let heard = 0;
    const stopListening = HeaderFooterPreview.onAnchorsPlaced(() => { heard += 1; });
    try {
      scene.container.classList.add('a4-preview');
      const doc = await lateAnchorDocument();
      // Ouvert dans l'éditeur visible : posé sans appel explicite.
      scene.container.style.display = '';
      openLateAnchorDocument(doc);
      await sleep(600);
      let placed = layerImages();
      expect('éditeur visible : l\'image est sur sa page 2 ou plus', placed.length === 1 && placed[0].attrs.pageIndex >= 1 && placed[0].attrs.top > 1000 && !placed[0].attrs.wordAnchor, briefOf(placed));
      expect('et la Lecture est prévenue', heard >= 1, heard);
      // Ouvert pendant la Lecture : posé aussi, l'éditeur reste caché.
      heard = 0;
      scene.container.style.display = 'none';
      openLateAnchorDocument(doc);
      await sleep(600);
      placed = layerImages();
      expect('éditeur caché par la Lecture : posée aussi, l\'éditeur reste caché', placed.length === 1 && placed[0].attrs.pageIndex >= 1 && placed[0].attrs.top > 1000 && scene.container.style.display === 'none', briefOf(placed));
      expect('et la Lecture est prévenue', heard >= 1, heard);
      scene.container.style.display = '';
      Editor.refreshLayout();
      await sleep(300);
      const back = layerImages();
      expect('au retour de l\'éditeur elle n\'a pas bougé', back.length === 1 && back[0].attrs.pageIndex === placed[0].attrs.pageIndex && near(back[0].attrs.pageTopPt, placed[0].attrs.pageTopPt, 1.5), briefOf(back));
    } finally {
      stopListening();
      scene.restore();
    }
    return result(bad);
  });

  // ============================================================================================================================================================================================
  // 8bis. La fidélité de la mise en page (demande du 09/12 : « fidèle à 100 % » ; mesures du banc dev-tests/word-bench, référence LibreOffice)
  // ============================================================================================================================================================================================
  const COMPAT = mode => `<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="${mode}"/></w:compat>`;
  const paragraphOf = (root, text) => Array.from(root.querySelectorAll('p, h1, h2, h3')).find(el => el.textContent === text);

  add('docxImport_in_word_2013_mode_the_space_between_paragraphs_is_the_larger_of_the_two', 'les Word récents (mode de compatibilité 15) mettent entre deux paragraphes le PLUS GRAND de l\'espace après le premier et de l\'espace avant le second (l\'éditeur les additionne : l\'espace avant est réduit de ce que le paragraphe d\'avant garde déjà) ; sans ce mode, ou avant Word 2013, c\'est leur somme', async () => {
    const { bad, expect } = checker();
    const body = p('Un', '<w:spacing w:after="160"/>') + p('Deux', '<w:spacing w:before="480"/>') + p('Trois', '<w:spacing w:after="480"/>') + p('Quatre', '<w:spacing w:before="160"/>');
    const recent = sectionOf(await imported({ body, settings: COMPAT(15) }));
    const before = (root, text) => Number(paragraphOf(root, text).getAttribute('data-space-before') || 0);
    expect('mode 15 : 8 pt après « Un », 24 pt avant « Deux » : 24 pt entre eux, donc 16 pt avant « Deux » (8 + 16)', near(before(recent, 'Deux'), 16, 0.05), paragraphOf(recent, 'Deux').outerHTML);
    expect('mode 15 : 24 pt après « Trois », 8 pt avant « Quatre » : 24 pt entre eux, rien en plus avant « Quatre »', near(before(recent, 'Quatre'), 0, 0.05), paragraphOf(recent, 'Quatre').outerHTML);
    const old = sectionOf(await imported({ body, settings: COMPAT(14) }));
    expect('mode 14 (Word 2010) : la somme, 24 pt avant « Deux »', near(before(old, 'Deux'), 24, 0.05), paragraphOf(old, 'Deux').outerHTML);
    expect('et 8 pt avant « Quatre »', near(before(old, 'Quatre'), 8, 0.05), paragraphOf(old, 'Quatre').outerHTML);
    const none = sectionOf(await imported({ body }));
    expect('sans réglage de compatibilité : la somme aussi', near(before(none, 'Deux'), 24, 0.05), paragraphOf(none, 'Deux').outerHTML);
    return result(bad);
  });

  add('docxImport_the_space_around_a_framed_paragraph_is_outside_the_frame', 'l\'espace avant et après un paragraphe encadré de Word est HORS du cadre (marge du tableau d\'une case : `data-margin-before` et `data-margin-after`, en points) ; l\'écart du trait au texte (`w:space`) est dans la case ; l\'éditeur réel garde ces marges', async () => {
    const { bad, expect } = checker();
    const border = ['top', 'left', 'bottom', 'right'].map(side => `<w:${side} w:val="single" w:sz="4" w:space="${side === 'top' || side === 'bottom' ? 30 : 4}" w:color="auto"/>`).join('');
    const out = await imported({ body: p('Titre cadré', `<w:pBdr>${border}</w:pBdr><w:spacing w:before="400" w:after="800"/><w:jc w:val="center"/>`) + p('Suite') });
    const root = sectionOf(out);
    const table = root.querySelector('table');
    expect('le cadre est un tableau d\'une case', !!table, out.html);
    expect('l\'espace avant (400 twips = 20 pt) est la marge du haut du tableau', table && table.getAttribute('data-margin-before') === '20' && /margin-top:\s*20pt/.test(table.getAttribute('style') || ''), table && table.outerHTML.slice(0, 260));
    expect('l\'espace après (800 twips = 40 pt) est la marge du bas', table && table.getAttribute('data-margin-after') === '40' && /margin-bottom:\s*40pt/.test(table.getAttribute('style') || ''), table && table.outerHTML.slice(0, 260));
    const inner = table && table.querySelector('p');
    expect('dans la case : 30 pt du trait au texte (moins le pt de marge de la case), non les 20 et 40 pt de l\'espace', inner && near(Number(inner.getAttribute('data-space-before')), 29.25, 0.05) && near(Number(inner.getAttribute('data-space-after')), 29.25, 0.05), inner && inner.outerHTML.slice(0, 260));
    const back = dom(await inEditor(out.html));
    const kept = back.querySelector('table');
    expect('l\'éditeur réel garde les deux marges du tableau', kept && kept.getAttribute('data-margin-before') === '20' && kept.getAttribute('data-margin-after') === '40', kept && kept.outerHTML.slice(0, 300));
    return result(bad);
  });

  // La numérotation des titres de Word : le niveau 1 écrit « 1 », le niveau 2 « 1.1 », le numéro est suspendu dans le retrait.
  const HEADING_NUMBERS = '<w:abstractNum w:abstractNumId="7">'
    + '<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="432" w:hanging="432"/></w:pPr></w:lvl>'
    + '<w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1.%2"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="576" w:hanging="576"/></w:pPr></w:lvl></w:abstractNum>'
    + '<w:num w:numId="7"><w:abstractNumId w:val="7"/></w:num>';
  add('docxImport_numbered_headings_keep_their_numbers_and_unnumbered_ones_do_not', 'les titres numérotés « 1 », « 1.1 » de Word donnent la numérotation « légale » du document (`heading-numbering-config`), le numéro occupe la suspension du retrait (`data-num-hang`) ; un titre dont le paragraphe ôte la numérotation (`w:numId` 0) est marqué `data-unnumbered` : sans numéro ni compte, dans l\'éditeur comme dans les marqueurs du PDF et du Word', async () => {
    const { bad, expect } = checker();
    const body = p('Premier', pStyle('Heading1') + numPr(7, 0)) + p('Sous-titre', pStyle('Heading2') + numPr(7, 1)) + p('Sans numéro', pStyle('Heading2') + numPr(0, 1)) + p('Deuxième', pStyle('Heading1') + numPr(7, 0));
    const out = await imported({ body, numbering: HEADING_NUMBERS });
    expect('le document porte la numérotation « légale »', /^<div class="heading-numbering-config" data-style="legal"><\/div>/.test(out.html), out.html.slice(0, 200));
    const root = sectionOf(out);
    const first = root.querySelector('h1');
    expect('le titre 1 garde 21,6 pt (432 twips) de place pour son numéro', first && first.getAttribute('data-num-hang') === '21.6' && first.getAttribute('data-indent-first') === '-21.6' && first.getAttribute('data-indent-left') === '21.6', first && first.outerHTML.slice(0, 300));
    const plain = paragraphOf(root, 'Sans numéro');
    expect('le titre dont le numéro est ôté est marqué sans numéro', plain && plain.getAttribute('data-unnumbered') === 'true' && !plain.hasAttribute('data-unnumbered-candidate'), plain && plain.outerHTML.slice(0, 300));
    expect('un titre numéroté ne l\'est pas', !paragraphOf(root, 'Sous-titre').hasAttribute('data-unnumbered'), paragraphOf(root, 'Sous-titre').outerHTML.slice(0, 200));
    expect('rien n\'est compté pour une numérotation que l\'éditeur écrit', !countOf(out.report, 'numbering'), out.report);
    const markers = HeadingNumbering.markersFor(Array.from(root.querySelectorAll('h1, h2')), 'legal');
    expect('les marqueurs : 1, 1.1, aucun, puis 2 (le titre sans numéro ne fait avancer aucun compteur)', JSON.stringify(markers) === JSON.stringify(['1 ', '1.1 ', '', '2 ']), markers);
    const html = await inEditor(out.html);
    const back = dom(html);
    expect('l\'éditeur réel garde la numérotation, la place du numéro et le titre sans numéro', /data-style="legal"/.test(html) && back.querySelector('h1[data-num-hang="21.6"]') && back.querySelector('h2[data-unnumbered="true"]'), html.slice(0, 500));
    expect('et la racine de l\'éditeur écrit « légale »', document.querySelector('#editor-container .tiptap').dataset.headingStyle === 'legal', document.querySelector('#editor-container .tiptap').dataset.headingStyle);
    return result(bad);
  });

  // Le point après le numéro (« 1. », « 1.1. ») est le plus courant des Word : le titre garde son numéro, son retrait et le compte des niveaux dessous (le niveau 1 « 1. » était pris pour « autre forme », marqué sans numéro : les « 1.1 » dessous devenaient « 0.1 »).
  const DOTTED_NUMBERS = '<w:abstractNum w:abstractNumId="8">'
    + '<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="432" w:hanging="432"/></w:pPr></w:lvl>'
    + '<w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1.%2"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="576" w:hanging="576"/></w:pPr></w:lvl>'
    + '<w:lvl w:ilvl="2"><w:start w:val="1"/><w:numFmt w:val="none"/><w:lvlText w:val=""/><w:lvlJc w:val="left"/></w:lvl></w:abstractNum>'
    + '<w:num w:numId="8"><w:abstractNumId w:val="8"/></w:num>';
  add('docxImport_a_numbered_heading_with_a_dot_after_its_number_keeps_the_count_of_the_levels_under_it', 'un titre 1 dont le numéro s\'écrit « 1. » (point après le numéro) est numéroté comme « 1 » : il compte, il garde sa place de numéro, et les « 1.1 » dessous ne repartent pas de 0 ; un niveau dont le texte n\'a pas de « %n » reste sans numéro', async () => {
    const { bad, expect } = checker();
    const body = p('Contexte', pStyle('Heading1') + numPr(8, 0)) + p('Point', pStyle('Heading2') + numPr(8, 1)) + p('Autre point', pStyle('Heading2') + numPr(8, 1)) + p('Sans texte', pStyle('Heading3') + numPr(8, 2)) + p('Objectifs', pStyle('Heading1') + numPr(8, 0)) + p('Suite', pStyle('Heading2') + numPr(8, 1));
    const out = await imported({ body, numbering: DOTTED_NUMBERS });
    expect('le document porte la numérotation « légale »', /^<div class="heading-numbering-config" data-style="legal"><\/div>/.test(out.html), out.html.slice(0, 200));
    const root = sectionOf(out);
    const first = root.querySelector('h1');
    expect('le titre 1 « 1. » n\'est pas marqué sans numéro et garde 21,6 pt de place pour son numéro', first && !first.hasAttribute('data-unnumbered') && first.getAttribute('data-num-hang') === '21.6', first && first.outerHTML.slice(0, 300));
    const markers = HeadingNumbering.markersFor(Array.from(root.querySelectorAll('h1, h2, h3')), 'legal');
    expect('les marqueurs : 1, 1.1, 1.2, aucun (niveau sans numéro écrit), 2, 2.1', JSON.stringify(markers) === JSON.stringify(['1 ', '1.1 ', '1.2 ', '', '2 ', '2.1 ']), markers);
    expect('rien n\'est compté pour une numérotation que l\'éditeur écrit', !countOf(out.report, 'numbering'), out.report);
    return result(bad);
  });

  // Le numéro d'un titre de Word (suspendu dans le retrait) : dans l'éditeur, il est au bord du titre (la suspension négative de la première ligne, héritée par la boîte du numéro, le tirait de sa propre
  // largeur hors de la marge : 29 px à gauche de la page) ; dans le PDF, le texte du titre commence au retrait (le numéro était suivi de son seul espace : 11 px trop à gauche).
  add('docxImport_word_layout_a_numbered_heading_keeps_its_number_at_the_margin_in_the_editor', 'dans l\'éditeur réel, le numéro d\'un titre de Word (retrait suspendu de 21,6 pt) ne reprend pas la suspension de la première ligne : sa boîte (28,8 px) est au bord du titre, le texte du titre à 28,8 px de lui', async () => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    try {
      const out = await imported({ body: p('Premier titre', pStyle('Heading1') + numPr(7, 0)) + p('Un paragraphe'), numbering: HEADING_NUMBERS });
      PageLayout.setMarginsMm(Object.assign({}, out.page, { wordLayout: out.page.wordLayout }));
      await inEditor(out.html);
      await sleep(300);
      const heading = document.querySelector('#editor-container .tiptap h1');
      const body = document.querySelector('#editor-container .tiptap p');
      expect('un titre et un paragraphe', !!heading && !!body, document.querySelector('#editor-container .tiptap').innerHTML);
      const before = getComputedStyle(heading, '::before');
      expect('le numéro n\'hérite pas du retrait négatif de la première ligne', before.textIndent === '0px', before.textIndent);
      const range = document.createRange();
      range.selectNodeContents(heading);
      const textLeft = range.getClientRects()[0].left;
      expect('le texte du titre est à 28,8 px du bord (la suspension du numéro)', Math.abs(textLeft - heading.getBoundingClientRect().left - 28.8) < 0.5, { texte: textLeft, bord: heading.getBoundingClientRect().left });
      expect('le bord du titre est celui du paragraphe', Math.abs(heading.getBoundingClientRect().left - body.getBoundingClientRect().left) < 0.5, { titre: heading.getBoundingClientRect().left, paragraphe: body.getBoundingClientRect().left });
    } finally {
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
    }
    return result(bad);
  });

  add('docxImport_word_layout_the_pdf_numbered_heading_text_starts_at_the_indent', 'dans le PDF, le texte d\'un titre numéroté de Word commence à son retrait (21,6 pt du numéro pour le niveau 1, 28,8 pt pour « 1.1 »), pas juste après le numéro', async (h) => {
    const { bad, expect } = checker();
    const was = PageLayout.getWordLayout();
    const margins = PageLayout.getMarginsMm();
    try {
      const out = await imported({ body: p('Premier titre', pStyle('Heading1') + numPr(7, 0)) + p('Sous titre', pStyle('Heading2') + numPr(7, 1)), numbering: HEADING_NUMBERS });
      PageLayout.setMarginsMm(Object.assign({}, out.page, { wordLayout: out.page.wordLayout }));
      await inEditor(out.html);
      await sleep(300);
      const pdf = await h.exportPdfContent(Editor.getHTML(), Editor.getHeaderFooterData(), PageLayout.getMarginsPt());
      const gt = await h.extractPdfGroundTruth(pdf.base64);
      const items = gt.pages[0].textItems;
      const number = items.find(item => item.str.trim() === '1');
      const first = items.find(item => item.str.indexOf('Premier') === 0 || item.str.trim().indexOf('Premier') === 0);
      expect('le numéro et le texte du titre sont des éléments du PDF', !!number && !!first, items.map(i => i.str));
      expect('le texte du titre 1 est 21,6 pt à droite du numéro', !!number && !!first && Math.abs((first.x - number.x) - 21.6) < 0.8, number && first && { numero: number.x, texte: first.x });
      const second = items.find(item => item.str.trim() === '1.1');
      const sub = items.find(item => item.str.trim().indexOf('Sous') === 0);
      expect('le texte du titre 2 est 28,8 pt à droite de « 1.1 »', !!second && !!sub && Math.abs((sub.x - second.x) - 28.8) < 0.8, second && sub && { numero: second.x, texte: sub.x });
    } finally {
      PageLayout.setWordLayout(was);
      PageLayout.setMarginsMm(Object.assign({}, margins, was ? { wordLayout: was } : {}));
    }
    return result(bad);
  });

  add('docxImport_a_black_font_is_bold_and_a_heading_in_it_is_a_bold_heading', 'une police « noire » de Word (Arial Black) n\'existe pas dans l\'éditeur : sa plus proche est la police de base en GRAS (un titre ne devient pas un titre léger : pas de `data-mark-bold="false"`)', async () => {
    const { bad, expect } = checker();
    const black = '<w:rFonts w:ascii="Arial Black" w:hAnsi="Arial Black"/>';
    const out = await imported({ body: p(r('Texte noir', black)) + p(r('Titre noir', black), pStyle('Heading1') + `<w:rPr>${black}</w:rPr>`) + p(r('Titre léger'), pStyle('Heading1')) });
    const root = sectionOf(out);
    expect('le texte en Arial Black est en gras', !!paragraphOf(root, 'Texte noir').querySelector('strong, b'), paragraphOf(root, 'Texte noir').outerHTML);
    const heading = paragraphOf(root, 'Titre noir');
    expect('un titre en Arial Black reste gras (la feuille de l\'éditeur) sans balise en plus', heading && !heading.hasAttribute('data-mark-bold') && !heading.querySelector('strong, b'), heading && heading.outerHTML);
    expect('un titre qui n\'est pas en gras dans Word garde son poids normal', paragraphOf(root, 'Titre léger').getAttribute('data-mark-bold') === 'false', paragraphOf(root, 'Titre léger').outerHTML.slice(0, 200));
    return result(bad);
  });

  // Une zone de texte (`wps:wsp` dans `mc:AlternateContent`) : un fond jaune, un trait bleu, un texte rouge centré.
  const textBoxRun = ({ w = 120, h = 30, x = 100, y = 50, content = '<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="FF0000"/><w:sz w:val="28"/></w:rPr><w:t>Date</w:t></w:r></w:p>', wrap = '<wp:wrapNone/>' } = {}) =>
    '<w:r><mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice Requires="wps"><w:drawing><wp:anchor behindDoc="0"><wp:simplePos x="0" y="0"/>'
    + `<wp:positionH relativeFrom="page"><wp:posOffset>${emu(x)}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>${emu(y)}</wp:posOffset></wp:positionV>`
    + `<wp:extent cx="${emu(w)}" cy="${emu(h)}"/>${wrap}<wp:docPr id="1" name="Zone de texte"/><a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">`
    + '<wps:wsp xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:cNvSpPr txBox="1"/><wps:spPr><a:solidFill><a:srgbClr val="FFFF00"/></a:solidFill><a:ln w="25400"><a:solidFill><a:srgbClr val="0000FF"/></a:solidFill></a:ln></wps:spPr>'
    + `<wps:txbx><w:txbxContent>${content}</w:txbxContent></wps:txbx><wps:bodyPr/></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></mc:Choice></mc:AlternateContent></w:r>`;
  const pixelsOfImage = src => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const g = canvas.getContext('2d');
      g.drawImage(img, 0, 0);
      resolve({ w: img.width, h: img.height, at: (x, y) => Array.from(g.getImageData(x, y, 1, 1).data), data: g.getImageData(0, 0, img.width, img.height).data });
    };
    img.onerror = () => reject(new Error('image illisible'));
    img.src = src;
  });
  add('docxImport_a_text_box_is_drawn_as_an_image_at_its_place', 'une zone de texte de Word (`wps:wsp` avec du texte) est dessinée (fond, trait, texte mis en forme) et reprise comme une image posée à sa place de Word (calque, `anchors` pour la mise en page) ; le compte rendu la dit (`textBoxes`), sans la compter parmi les formes perdues ; une forme sans texte reste comptée parmi les formes', async () => {
    const { bad, expect } = checker();
    const out = await imported({ body: p(textBoxRun()) + p('Le texte') });
    const img = sectionOf(out).querySelector('img.editor-image');
    expect('la zone devient une image', !!img && /^data:image\/png;base64,/.test(img.getAttribute('src') || ''), out.html.slice(0, 300));
    expect('posée en calque devant le texte, à sa place de la page (100 pt, 50 pt)', img && img.getAttribute('data-layer') === 'front' && /left:\s*133\.33px/.test(img.getAttribute('style')) && /top:\s*66\.67px/.test(img.getAttribute('style')) && /width:\s*160px/.test(img.getAttribute('style')), img && img.getAttribute('style'));
    expect('son repère de page est gardé pour la mise en page', out.anchors && out.anchors.length === 1 && out.anchors[0].width === 160, out.anchors);
    expect('le compte rendu la dit, sans la compter parmi les formes', countOf(out.report, 'textBoxes') === 1 && !countOf(out.report, 'shapes'), out.report);
    const pixels = img && await pixelsOfImage(img.getAttribute('src'));
    expect('l\'image fait le double de la zone (320 x 80), pour rester nette', pixels && pixels.w === 320 && pixels.h === 80, pixels && [pixels.w, pixels.h]);
    const is = (px, rgb, slack = 40) => px && px.length && px.slice(0, 3).every((v, i) => Math.abs(v - rgb[i]) <= slack) && px[3] > 200;
    expect('le fond est jaune', pixels && is(pixels.at(40, 40), [255, 255, 0]), pixels && pixels.at(40, 40));
    expect('le trait (2 pt) est bleu au bord', pixels && is(pixels.at(1, 40), [0, 0, 255]), pixels && pixels.at(1, 40));
    let red = 0;
    if (pixels) for (let i = 0; i < pixels.data.length; i += 4) if (pixels.data[i] > 200 && pixels.data[i + 1] < 60 && pixels.data[i + 2] < 60 && pixels.data[i + 3] > 200) red += 1;
    expect('le texte rouge est dessiné', red > 40, red);
    const plain = await imported({ body: p(`<w:r><w:drawing><wp:inline><wp:extent cx="100" cy="100"/><wp:docPr id="1" name="Forme"/><a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"/></a:graphic></wp:inline></w:drawing></w:r>`) + p('Du texte') });
    expect('une forme sans texte reste comptée parmi les formes perdues', countOf(plain.report, 'shapes') === 1 && !countOf(plain.report, 'textBoxes'), plain.report);
    return result(bad);
  });

  // Une forme (`wps:wsp` sans texte) : la géométrie, le fond, le trait et le placement s'écrivent à la demande.
  const shapeRun = ({ w = 100, h = 40, x = 100, y = 50, geom = 'rect', fill = '<a:solidFill><a:srgbClr val="00FF00"/></a:solidFill>', ln = '<a:ln w="25400"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></a:ln>', xfrm = '', wrap = '<wp:wrapNone/>', from = 'page', horizontal = null, content = '' } = {}) =>
    '<w:r><mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice Requires="wps"><w:drawing><wp:anchor behindDoc="0"><wp:simplePos x="0" y="0"/>'
    + (horizontal || `<wp:positionH relativeFrom="${from}"><wp:posOffset>${emu(x)}</wp:posOffset></wp:positionH>`) + `<wp:positionV relativeFrom="${from === 'page' ? 'page' : 'paragraph'}"><wp:posOffset>${emu(y)}</wp:posOffset></wp:positionV>`
    + `<wp:extent cx="${emu(w)}" cy="${emu(h)}"/>${wrap}<wp:docPr id="1" name="Forme"/><a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">`
    + `<wps:wsp xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:cNvSpPr/><wps:spPr><a:xfrm${xfrm}/><a:prstGeom prst="${geom}"><a:avLst/></a:prstGeom>${fill}${ln}</wps:spPr>`
    + (content ? `<wps:txbx><w:txbxContent>${content}</w:txbxContent></wps:txbx>` : '') + '<wps:bodyPr/></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></mc:Choice></mc:AlternateContent></w:r>';
  add('docxImport_a_plain_shape_is_drawn_and_not_counted_lost', 'un rectangle, une ellipse, un trait ou un dégradé de Word sans texte (`wps:wsp`) est dessiné (fond, trait, retouches de luminance) et repris comme une image posée à sa place ; le compte rendu ne le dit pas perdu ; une forme que l\'éditeur ne sait pas dessiner (étoile) reste comptée parmi les formes', async () => {
    const { bad, expect } = checker();
    const is = (px, rgb, slack = 40) => px && px.slice(0, 3).every((v, i) => Math.abs(v - rgb[i]) <= slack) && px[3] > 200;
    const rect = await imported({ body: p(shapeRun()) + p('Le texte') });
    const rectImg = sectionOf(rect).querySelector('img.editor-image');
    const rectPx = rectImg && await pixelsOfImage(rectImg.getAttribute('src'));
    expect('le rectangle devient une image posée en calque à sa place (100 pt, 50 pt)', !!rectImg && rectImg.getAttribute('data-layer') && /left:\s*133\.33px/.test(rectImg.getAttribute('style')) && /top:\s*66\.67px/.test(rectImg.getAttribute('style')), rect.html.slice(0, 400));
    expect('rien de perdu : ni forme ni zone de texte comptée', !countOf(rect.report, 'shapes') && !countOf(rect.report, 'textBoxes'), rect.report);
    expect('son fond est vert et son trait de 2 pt rouge', rectPx && is(rectPx.at(100, 40), [0, 255, 0]) && is(rectPx.at(1, 40), [255, 0, 0]), rectPx && [rectPx.at(100, 40), rectPx.at(1, 40)]);
    const ellipse = await imported({ body: p(shapeRun({ geom: 'ellipse' })) + p('Le texte') });
    const ellipsePx = await pixelsOfImage(sectionOf(ellipse).querySelector('img.editor-image').getAttribute('src'));
    expect('une ellipse : le coin reste transparent, le centre est plein', ellipsePx.at(2, 2)[3] < 30 && is(ellipsePx.at(100, 40), [0, 255, 0]), [ellipsePx.at(2, 2), ellipsePx.at(100, 40)]);
    const line = await imported({ body: p(shapeRun({ geom: 'line', h: 0, w: 200, fill: '', ln: '<a:ln w="38100"><a:solidFill><a:srgbClr val="0000FF"/></a:solidFill></a:ln>' })) + p('Le texte') });
    const linePx = await pixelsOfImage(sectionOf(line).querySelector('img.editor-image').getAttribute('src'));
    expect('un trait horizontal sans hauteur : une image du poids du trait, bleue au milieu', linePx.w >= 500 && linePx.h >= 2 && linePx.h <= 12 && is(linePx.at(200, Math.floor(linePx.h / 2)), [0, 0, 255]), [linePx.w, linePx.h]);
    expect('le trait n\'est pas compté perdu', !countOf(line.report, 'shapes'), line.report);
    const dark = await imported({ body: p(shapeRun({ ln: '', fill: '<a:solidFill><a:srgbClr val="FF0000"><a:lumMod val="50000"/></a:srgbClr></a:solidFill>' })) + p('Le texte') });
    const darkPx = await pixelsOfImage(sectionOf(dark).querySelector('img.editor-image').getAttribute('src'));
    const middle = darkPx.at(100, 40);
    expect('une couleur à luminance réduite de moitié est un rouge foncé (128, 0, 0)', middle[0] > 100 && middle[0] < 156 && middle[1] < 30 && middle[2] < 30, middle);
    const gradient = await imported({ body: p(shapeRun({ ln: '', fill: '<a:gradFill><a:gsLst><a:gs pos="0"><a:srgbClr val="FF0000"/></a:gs><a:gs pos="100000"><a:srgbClr val="0000FF"/></a:gs></a:gsLst><a:lin ang="0"/></a:gradFill>' })) + p('Le texte') });
    const gradientPx = await pixelsOfImage(sectionOf(gradient).querySelector('img.editor-image').getAttribute('src'));
    expect('un dégradé de gauche à droite : rouge à gauche, bleu à droite', is(gradientPx.at(4, 40), [255, 0, 0], 50) && is(gradientPx.at(gradientPx.w - 5, 40), [0, 0, 255], 50), [gradientPx.w, gradientPx.at(4, 40), gradientPx.at(gradientPx.w - 5, 40)]);
    const star = await imported({ body: p(shapeRun({ geom: 'star5' })) + p('Le texte') });
    expect('une étoile sans texte reste comptée parmi les formes, sans image', countOf(star.report, 'shapes') === 1 && !sectionOf(star).querySelector('img'), star.report);
    const invisible = await imported({ body: p(shapeRun({ fill: '<a:noFill/>', ln: '<a:ln><a:noFill/></a:ln>' })) + p('Le texte') });
    expect('un rectangle sans fond ni trait ne dessine rien : pas d\'image', !sectionOf(invisible).querySelector('img'), invisible.html.slice(0, 300));
    return result(bad);
  });

  add('docxImport_a_text_box_at_the_right_edge_with_square_wrap_floats_right_like_a_picture', 'une zone de texte à habillage carré alignée sur la marge droite flotte à droite (`data-align="right"`, sans calque, rien de compté perdu) et le texte l\'entoure dans l\'éditeur réel ; loin du bord elle reste en calque', async () => {
    const { bad, expect } = checker();
    const sq = '<wp:wrapSquare wrapText="bothSides"/>';
    const right = '<wp:positionH relativeFrom="margin"><wp:align>right</wp:align></wp:positionH>';
    const words = Array.from({ length: 120 }, (_, i) => 'mot' + i).join(' ');
    const out = await imported({ body: p(shapeRun({ w: 150, h: 60, from: 'column', y: 0, wrap: sq, horizontal: right, content: '<w:p><w:r><w:t>Date</w:t></w:r></w:p>', fill: '<a:solidFill><a:srgbClr val="FFFF00"/></a:solidFill>' }) + r(words)) + p('Suite') });
    const img = sectionOf(out).querySelector('img.editor-image');
    expect('la zone flotte à droite, sans calque', !!img && img.getAttribute('data-align') === 'right' && !img.hasAttribute('data-layer'), out.html.slice(0, 400));
    expect('elle est dite zone de texte, rien de plus perdu', countOf(out.report, 'textBoxes') === 1 && !countOf(out.report, 'floatingImages') && !countOf(out.report, 'shapes'), out.report);
    await inEditor(out.html);
    const view = document.querySelector('.tiptap .editor-image-view[data-align="right"], .tiptap img.editor-image[data-align="right"]');
    const paragraph = document.querySelector('.tiptap p');
    expect('l\'éditeur réel pose la zone à droite', !!view && !!paragraph, out.html.slice(0, 200));
    if (view && paragraph) {
      const box = view.getBoundingClientRect();
      const column = paragraph.getBoundingClientRect();
      expect('son bord droit est celui de la colonne (1,5 px)', Math.abs(box.right - column.right) <= 1.5, { zone: box.right, column: column.right });
    }
    const middle = await imported({ body: p(shapeRun({ w: 150, h: 60, from: 'column', x: 100, y: 0, wrap: sq, content: '<w:p><w:r><w:t>Date</w:t></w:r></w:p>' }) + r(words)) });
    const inside = sectionOf(middle).querySelector('img.editor-image');
    expect('au milieu de la colonne, l\'habillage carré ne flotte pas', !!inside && !inside.hasAttribute('data-align'), middle.html.slice(0, 300));
    return result(bad);
  });

  // Des marges de cases qui ne sont aucun niveau de l'éditeur (170 twips = 11,33 px) : le niveau « marges de Word » avec les marges EXACTES (data-pad-x, data-pad-y), reprises par l'éditeur, la Lecture et les exports.
  add('docxImport_table_cell_margins_that_are_no_editor_level_keep_their_exact_size', 'des marges de case de 170 twips (0,3 cm) ou qui diffèrent en haut et en bas : « marges de Word » et `data-pad-x`/`data-pad-y` exacts (px) ; l\'éditeur réel donne 11,33 px de marge haute et basse à ses cases, le Word, l\'ODT et l\'HTML exportés écrivent les mêmes marges ; un niveau choisi à la main les remplace', async () => {
    const { bad, expect } = checker();
    const table = (top, left, bottom = top, right = left) => tbl([tr([tc(p('A'), '<w:tcW w:w="4000" w:type="dxa"/>'), tc(p('B'), '<w:tcW w:w="4000" w:type="dxa"/>')])], { grid: [4000, 4000], tblPr: `<w:tblCellMar><w:top w:w="${top}" w:type="dxa"/><w:left w:w="${left}" w:type="dxa"/><w:bottom w:w="${bottom}" w:type="dxa"/><w:right w:w="${right}" w:type="dxa"/></w:tblCellMar>` });
    const out = await imported({ body: table(170, 170) });
    const mark = /<table[^>]*data-cell-padding="word"[^>]*data-pad-x="11\.33"[^>]*data-pad-y="11\.33"/.test(out.html);
    expect('170 twips partout : « marges de Word » avec 11,33 px exacts', mark, out.html.slice(0, 300));
    const split = await imported({ body: table(100, 108, 300, 108) });
    expect('100 en haut et 300 en bas : la hauteur d\'une ligne est gardée (200 twips = 13,33 px en moyenne)', /data-pad-y="13\.33"/.test(split.html) && /data-pad-x="7\.2"/.test(split.html), split.html.slice(0, 300));
    const exactLevel = await imported({ body: table(60, 90) });
    expect('60 et 90 twips sont ceux du niveau normal : pas de marge exacte en plus', !/data-pad-/.test(exactLevel.html), exactLevel.html.slice(0, 300));
    await inEditor(out.html);
    const cell = document.querySelector('.tiptap table td');
    const cs = cell && getComputedStyle(cell);
    expect('l\'éditeur réel : 11,33 px en haut et en bas', cs && Math.abs(parseFloat(cs.paddingTop) - 11.33) < 0.05 && Math.abs(parseFloat(cs.paddingBottom) - 11.33) < 0.6, cs && [cs.paddingTop, cs.paddingBottom]);
    expect('11,33 px sur les côtés (une case sans trait n\'en retire rien)', cs && Math.abs(parseFloat(cs.paddingLeft) - 11.33) < 0.05 && Math.abs(parseFloat(cs.paddingRight) - 11.33) < 0.05, cs && [cs.paddingLeft, cs.paddingRight]);
    const saved = Editor.getHTML();
    expect('l\'enregistrement garde les marges exactes', /data-pad-x="11\.33"/.test(saved) && /data-pad-y="11\.33"/.test(saved), saved.slice(0, 300));
    const holder = document.createElement('div');
    Dom.setMarkup(holder, saved);
    const savedTable = holder.querySelector('table');
    const words = CellPadding.wordMargins(savedTable);
    expect('le Word exporté écrit 170 twips partout', words.top === 170 && words.bottom === 170 && words.left === 170 && words.right === 170, words);
    expect('l\'ODT exporté : 0,3 cm', CellPadding.odtMargins(savedTable).top === '0.3cm' && CellPadding.odtMargins(CellPadding.keyOf(savedTable)).left === '0.3cm', [CellPadding.odtMargins(savedTable), CellPadding.keyOf(savedTable)]);
    expect('l\'HTML exporté : 11.33px 11.33px', CellPadding.cssPadding(savedTable) === '11.33px 11.33px', CellPadding.cssPadding(savedTable));
    // Un niveau choisi dans le menu « Bordures » remplace les marges exactes.
    EditorCore.getEditor().commands.focus();
    EditorCore.getEditor().commands.setTextSelection(4);
    GridEditor.setCellPadding(EditorCore.getEditor(), 'large');
    await new Promise(resolve => setTimeout(resolve, 80));
    const after = Editor.getHTML();
    const csAfter = getComputedStyle(document.querySelector('.tiptap table td'));
    expect('« Large » remplace les marges exactes (8 px)', !/data-pad-/.test(after) && /data-cell-padding="large"/.test(after) && Math.abs(parseFloat(csAfter.paddingTop) - 8) < 0.05, [after.slice(0, 200), csAfter.paddingTop]);
    return result(bad);
  });

  add('docxImport_a_list_keeps_the_indent_word_gives_its_levels', 'le retrait d\'une liste de Word (`w:ind w:left` de son niveau de numérotation) est celui de la liste de l\'éditeur (`data-list-left`, en points, depuis la liste qui l\'enveloppe pour un sous-niveau), et l\'éditeur réel le garde', async () => {
    const { bad, expect } = checker();
    const out = await imported({ body: p('Un', pStyle('ListParagraph') + numPr(2, 0)) + p('Deux', pStyle('ListParagraph') + numPr(2, 1)), numbering: NUMBERING });
    const root = sectionOf(out);
    const outer = root.querySelector('ol');
    const inner = outer && outer.querySelector('ol');
    expect('la liste de premier niveau : 720 twips = 36 pt', outer && outer.getAttribute('data-list-left') === '36', outer && outer.outerHTML.slice(0, 200));
    expect('la sous-liste : 1 440 - 720 twips = 36 pt de plus que sa liste', inner && inner.getAttribute('data-list-left') === '36', inner && inner.outerHTML.slice(0, 200));
    const html = await inEditor(out.html);
    expect('l\'éditeur réel garde le retrait de chaque liste', (html.match(/data-list-left="36"/g) || []).length === 2, html.slice(0, 400));
    return result(bad);
  });

  add('docxImport_two_columns_become_a_balanced_zone_with_the_word_gap', 'une section à deux colonnes de Word devient une zone 2 colonnes de l\'éditeur : les paragraphes se partagent pour que les colonnes aient à peu près la même hauteur (jamais la colonne de gauche vide), l\'intervalle de Word est gardé (`data-zone-gap`) et l\'éditeur réel le garde', async () => {
    const { bad, expect } = checker();
    const cols = '<w:sectPr><w:type w:val="continuous"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417"/><w:cols w:num="2" w:space="567"/></w:sectPr>';
    // Une section se termine au paragraphe qui porte sa mise en page : « Avant » est seul dans la première, les quatre suivants dans celle à deux colonnes.
    const one = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417"/></w:sectPr>';
    const body = `<w:p><w:pPr>${one}</w:pPr>${r('Avant')}</w:p>` + p('Un') + p('Deux') + p('Trois') + `<w:p><w:pPr>${cols}</w:pPr>${r('Quatre')}</w:p>` + p('Après');
    const out = await imported({ body, sect: SECT_A4 });
    const zone = sectionOf(out).querySelector('.two-columns-zone');
    expect('une zone 2 colonnes, avec l\'intervalle de Word (567 twips = 37,8 px)', zone && zone.getAttribute('data-zone-gap') === '37.8', out.html.slice(0, 500));
    const columns = zone ? Array.from(zone.querySelectorAll(':scope > .two-columns-column')) : [];
    const texts = columns.map(c => Array.from(c.querySelectorAll('p')).map(el => el.textContent));
    expect('quatre paragraphes de même hauteur : deux de chaque côté', texts.length === 2 && texts[0].length === 2 && texts[1].length === 2 && texts[0][0] === 'Un' && texts[1][1] === 'Quatre', texts);
    expect('« Avant » et « Après » restent hors de la zone', paragraphOf(sectionOf(out), 'Avant') && !zone.contains(paragraphOf(sectionOf(out), 'Avant')) && !zone.contains(paragraphOf(sectionOf(out), 'Après')), out.html.slice(0, 300));
    const html = await inEditor(out.html);
    expect('l\'éditeur réel garde l\'intervalle', /data-zone-gap="37\.8"/.test(html), html.slice(0, 500));
    return result(bad);
  });

  add('docxImport_every_loss_is_counted_once_and_in_order', 'forme, graphique, schéma, équation, commentaire, révision, tabulation personnalisée, retrait à droite, bordure de paragraphe, police absente : chaque genre est compté à sa place, dans l\'ordre de DocxImport.REPORT_KEYS ; rien à dire quand tout arrive', async () => {
    const { bad, expect } = checker();
    const shape = `<w:r><w:drawing><wp:inline><wp:extent cx="100" cy="100"/><wp:docPr id="1" name="Forme"/><a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"/></a:graphic></wp:inline></w:drawing></w:r>`;
    const chart = `<w:r><w:drawing><wp:inline><wp:extent cx="100" cy="100"/><wp:docPr id="2" name="Graphique"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"/></a:graphic></wp:inline></w:drawing></w:r>`;
    const diagram = `<w:r><w:drawing><wp:inline><wp:extent cx="100" cy="100"/><wp:docPr id="3" name="Schéma"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/diagram"/></a:graphic></wp:inline></w:drawing></w:r>`;
    const body = p(shape + chart + diagram) + p('<m:oMath xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><m:r><m:t>x=1</m:t></m:r></m:oMath>')
      // Une mise en forme suivie et une marque de paragraphe supprimée : l'éditeur ne suit pas ces genres de modification, elles sont acceptées et comptées.
      + p(r('Mise en forme', '<w:b/><w:rPrChange w:id="7" w:author="A"><w:rPr/></w:rPrChange>'), '<w:rPr><w:del w:id="6" w:author="A"/></w:rPr>')
      + `<w:p><w:pPr><w:tabs><w:tab w:val="right" w:pos="12000"/></w:tabs></w:pPr>${r('Tabulée')}<w:r><w:tab/></w:r>${r('suite')}</w:p>`
      + p('Tabulations déclarées mais jamais utilisées', '<w:tabs><w:tab w:val="right" w:pos="9000"/></w:tabs>') + p('Retrait droit', '<w:bidi/><w:ind w:right="720"/>')
      // Hors d'une case un paragraphe encadré devient un cadre (essai « docxImport_bordered_paragraphs_become_one_box ») ; dans une case, l'éditeur n'a pas de tableau dans un tableau : le cadre y reste compté.
      + tbl([tr([tc(p('Encadré', '<w:pBdr><w:top w:val="single" w:sz="4" w:color="000000"/></w:pBdr>'))])], { grid: [4000] })
      + p(r('Police rare', '<w:rFonts w:ascii="Segoe Script" w:hAnsi="Segoe Script"/>')) + p(r('Ombre', '<w:shadow/>'));
    const comments = '<w:comment w:id="0" w:author="A"><w:p><w:r><w:t>Un commentaire</w:t></w:r></w:p></w:comment>';
    const out = await imported({ body, comments });
    const expected = { shapes: 1, charts: 1, diagrams: 1, equations: 1, comments: 1, trackedChanges: 2, tabs: 1, rightIndent: 1, paragraphBorders: 1, fonts: 1, textEffects: 1 };
    Object.keys(expected).forEach(key => expect('« ' + key + ' » compté ' + expected[key], countOf(out.report, key) === expected[key], out.report));
    expect('la mise en forme suivie est acceptée telle quelle (le texte reste, en gras)', /Mise en forme/.test(out.html) && !/<ins|<del/.test(out.html), out.html);
    expect('l\'équation est reprise comme texte', /x=1/.test(out.html), out.html);
    expect('le rapport suit l\'ordre de DocxImport.REPORT_KEYS', JSON.stringify(keysOf(out.report)) === JSON.stringify(DocxImport.REPORT_KEYS.filter(key => expected[key])), keysOf(out.report));
    const calm = await imported({ body: p('Rien à dire') + p(r('Du gras', '<w:b/>')) });
    expect('un document simple : rapport vide (aucune fenêtre)', calm.report.length === 0, calm.report);
    return result(bad);
  });

  add('docxImport_every_report_key_has_its_text_in_both_languages', 'chaque genre du rapport a sa ligne en français et en anglais, avec le pluriel, et l\'anglais est américain', async () => {
    await ready();
    const { bad, expect } = checker();
    const lang = I18n.getLang();
    ['fr', 'en'].forEach((l) => {
      I18n.setLang && I18n.setLang(l);
      DocxImport.REPORT_KEYS.forEach((key) => {
        const one = I18n.t('docx.import.report.' + key, { n: 1 });
        const many = I18n.t('docx.import.report.' + key, { n: 4 });
        expect(l + ' : « ' + key + ' » a un texte avec le nombre', one && !/^docx\.import/.test(one) && /1/.test(one) && /4/.test(many), [one, many]);
      });
    });
    I18n.setLang && I18n.setLang(lang);
    return result(bad);
  });

  // ============================================================================================================================================================================================
  // 7. L'aller-retour : un Word écrit par l'export de l'éditeur
  // ============================================================================================================================================================================================
  const ROUND_TRIP_HTML = '<h1>Titre un</h1>'
    + '<p style="text-align: center"><strong>Gras</strong>, <em>italique</em>, <u>souligné</u>, <span style="color: #c00000">rouge</span> et <span style="font-size: 16pt">grand</span>.</p>'
    + '<p data-indent-left="36" data-space-after="12">Retrait de 36 pt</p>'
    + '<ul><li><p>Premier</p></li><li><p>Deuxième</p><ul><li><p>Sous-point</p></li></ul></li></ul>'
    + '<ol><li><p>Un</p></li><li><p>Deux</p></li></ol>'
    + '<table style="width: 400px"><colgroup><col style="width: 100px"><col style="width: 300px"></colgroup><tbody>'
    + '<tr><td colspan="1" rowspan="1" colwidth="100" style="background-color: #ffe699"><p>Gauche</p></td><td colspan="1" rowspan="1" colwidth="300"><p>Droite</p></td></tr>'
    + '<tr><td colspan="2" rowspan="1" colwidth="100,300"><p>Fusion</p></td></tr></tbody></table>'
    + '<p>Fin avec note<sup class="footnote-ref-marker" data-note-id="n1" data-note-text="Texte de la note"></sup>.</p>';

  add('docxImport_round_trip_with_the_editor_export', 'un Word écrit par l\'export de l\'éditeur puis importé redonne les mêmes titres, mises en forme, listes, tableau (colonnes, fusion, fond), note de bas de page, alignement et retrait', async () => {
    await ready();
    await ExportCommon.ensureJsZipLoaded();
    await DocxExport.ensureDocxLibLoaded();
    const { bad, expect } = checker();
    const { blob } = await DocxExport.getDocxBlobForRecord(ROUND_TRIP_HTML, null, {}, '', null, null);
    const out = await DocxImport.fromBuffer(await blob.arrayBuffer());
    const root = sectionOf(out);
    expect('titre 1', /^Titre un$/.test((root.querySelector('h1') || {}).textContent || ''), out.html.slice(0, 300));
    expect('gras, italique, souligné, rouge', root.querySelector('strong') && root.querySelector('em') && root.querySelector('u') && /color: #c00000/i.test(out.html), out.html.slice(0, 700));
    expect('le grand texte garde sa taille de 16 pt', /font-size: 16pt/.test(out.html), out.html.slice(0, 700));
    expect('le paragraphe centré', /text-align: center/.test(out.html), out.html.slice(0, 500));
    expect('le retrait de 36 pt et l\'espace après de 12 pt', /data-indent-left="36"/.test(out.html) && /data-space-after="12"/.test(out.html), out.html);
    // L'export de l'éditeur écrit la liste emboîtée comme une liste à part (numId 3, niveau 0) : le fichier dit deux listes à puces, l'import en pose deux.
    expect('trois puces et deux numéros', root.querySelectorAll('ul li').length === 3 && root.querySelectorAll('ol li').length === 2, out.html);
    const cells = Array.from(root.querySelectorAll('td'));
    expect('le tableau : trois cases, la dernière sur deux colonnes, fond jaune pâle à gauche', cells.length === 3 && cells[2].getAttribute('colspan') === '2' && /#ffe699/i.test(cells[0].getAttribute('style') || ''), cells.map(c => c.outerHTML.slice(0, 160)));
    // L'export écrit 1521 et 4521 twips (le tableau mesure 6042 : les traits s'ajoutent) : 101 et 301 px.
    expect('colonnes de 100 et 300 px à 2 px près', near(Number(cells[0].getAttribute('colwidth')), 100, 2) && near(Number(cells[1].getAttribute('colwidth')), 300, 2), cells.map(c => c.getAttribute('colwidth')));
    expect('les traits noirs de l\'export sont repris', ['top', 'right', 'bottom', 'left'].every(side => cells[0].getAttribute('data-border-' + side) === '#000000'), cells[0].outerHTML.slice(0, 260));
    expect('l\'interligne par défaut de l\'export (291/240, soit 1,42 fois le corps) est celui de l\'éditeur : aucun interligne réglé n\'est posé', !/data-line-height/.test(out.html), out.html.slice(0, 300));
    const note = root.querySelector('sup.footnote-ref-marker');
    expect('la note de bas de page', note && note.getAttribute('data-note-text') === 'Texte de la note', out.html.slice(-400));
    expect('rien d\'important perdu : la note et la mise en page ne figurent pas au rapport', !countOf(out.report, 'columns') && !countOf(out.report, 'images') && !countOf(out.report, 'fonts'), out.report);
    return result(bad);
  });

  add('docxImport_round_trip_text_survives_the_editor_and_a_second_export', 'le HTML importé posé dans l\'éditeur réel puis relu garde son texte ; exporté une seconde fois en Word puis réimporté, il redonne le même texte', async () => {
    await ready();
    await ExportCommon.ensureJsZipLoaded();
    await DocxExport.ensureDocxLibLoaded();
    const { bad, expect } = checker();
    const first = await DocxExport.getDocxBlobForRecord(ROUND_TRIP_HTML, null, {}, '', null, null);
    const out = await DocxImport.fromBuffer(await first.blob.arrayBuffer());
    const kept = await inEditor(out.html);
    const plain = html => dom(html).textContent.replace(/\s+/g, ' ').trim();
    expect('l\'éditeur garde tout le texte importé', plain(kept) === plain(out.html), [plain(kept).slice(0, 160), plain(out.html).slice(0, 160)]);
    const second = await DocxExport.getDocxBlobForRecord(kept, null, {}, '', null, null);
    const again = await DocxImport.fromBuffer(await second.blob.arrayBuffer());
    expect('le second aller-retour redonne le même texte', plain(again.html) === plain(out.html), [plain(again.html).slice(0, 160), plain(out.html).slice(0, 160)]);
    expect('et le même nombre de cases de tableau et d\'éléments de liste', dom(again.html).querySelectorAll('td').length === dom(out.html).querySelectorAll('td').length && dom(again.html).querySelectorAll('li').length === dom(out.html).querySelectorAll('li').length, [dom(again.html).querySelectorAll('li').length, dom(out.html).querySelectorAll('li').length]);
    return result(bad);
  });

  window.DocxFixtures = { docx, p, r, t, tbl, tr, tc, pStyle, numPr, lvl, STYLES, SECT_A4, NUMBERING, BULLETS, DECIMALS, RED_BLUE, drawing, IMAGE_REL, png, esc, emu, rels, HEAD, NS };
  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.docxImport = cases;
})();
