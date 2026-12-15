// Export DOCX, volontairement plus modeste que l'export PDF vectoriel (js/pdf-export.js) : un .docx se reflow (police, zoom, imprimante du lecteur)
// et se continue d'éditer dans Word ou LibreOffice, la fidélité au pixel d'une page PDF figée n'y aurait pas de sens.
//
// Ce que l'export reprend du modèle : listes en numérotation Word native (numbering.xml : une <ul> ou <ol> se renumérote après l'ajout ou le retrait
// d'un item, ce que ne fait pas un marqueur texte), colonnes de tableau mesurées sur le rendu réel (comme le PDF), notes de bas de page, numéro de
// page et nombre de pages en vrais champs, titres en styles « Titre 1 » à « Titre 6 » (que reprend le volet de navigation de Word), sommaire en vrai
// champ TOC de Word (buildTocBlocks), images en calque (devant ou derrière le texte) et images habillées à gauche ou à droite en ancres flottantes
// natives, graphiques créés (« Créer un graphique… ») en graphiques natifs de Word que l'on modifie dans Word (chartRunFrom), export en lot (un ZIP, une ligne = un .docx : js/main.js:onExportBatch).
//
// Ce qu'il ne fait pas, volontairement :
// - Case à cocher : le caractère ☑ ou ☐ tel quel, pas une case à cocher Word native (un contrôle de contenu `w:sdt`, bien plus lourd que la
//   numérotation des autres listes).
// - Polices : jamais embarquées (le PDF les embarque) ; Word résout « Roboto », « Arial »... sur les polices installées chez le lecteur, avec un
//   repli silencieux si elles manquent, comme pour tout document éditable.
const DocxExport = (function () {
  // Chargement paresseux (comme ensurePdfLibsLoaded) : évite ~1,1 Mo au premier chargement du widget pour une fonctionnalité pas toujours utilisée.
  // jsDelivr sert le fichier de `docx` tel que publié sur npm (dist/index.iife.js, pas ...iife.min.js, que jsDelivr reminifie à la
  // volée : incompatible avec un SRI stable). D'où il vient (la copie figée de GFS ou le CDN, avec son empreinte SRI) : js/native-libs.js, fonction « word ».
  let docxLibPromise = null;
  async function ensureDocxLibLoaded() {
    if (!docxLibPromise) docxLibPromise = NativeLibs.load('docx').catch(e => { docxLibPromise = null; throw e; });
    return docxLibPromise;
  }
  // Les graphiques natifs de Word (docx/charts : `docxCharts.ChartRun`) sont un second fichier de la MÊME version de docx, qui lit le global `docx` du premier : ils se chargent à la demande, au premier
  // graphique créé (« Créer un graphique… ») d'un export, et jamais pour un document sans graphique (215 Ko de plus). Même fonction « word » : la copie de GFS ou le CDN, au choix de la personne au moment de ce second chargement.
  let docxChartsPromise = null;
  async function ensureDocxChartsLoaded() {
    await ensureDocxLibLoaded();
    if (!docxChartsPromise) docxChartsPromise = (window.docxCharts ? Promise.resolve() : NativeLibs.load('docx-charts')).catch(e => { docxChartsPromise = null; throw e; });
    return docxChartsPromise;
  }

  // 1 twip = 1/20 pt = 1/1440 pouce.
  const TWIPS_PER_PT = 20;
  const PX_TO_TWIP = 15; // 1440 twips par pouce ÷ 96 px par pouce
  // La bande que le PDF réserve à un en-tête (sous la marge du haut) ou à un pied (au-dessus de la marge du bas) : PageLayout.HEADER_FOOTER_ZONE_PX
  // plus l'écart HEADER_FOOTER_GAP_PT, soit 55 pt quelle que soit la hauteur du texte. Word reçoit les mêmes marges : ce que l'éditeur, la Lecture et
  // le PDF dessinent à la marge + 55 pt du bord de la feuille, il le dessine aussi. L'en-tête est posé à la moitié de la marge du haut du bord de la
  // feuille (comme le PDF : marginTopPt * 0.5) ; le pied, que Word ancre par son bas, à la distance qui met son haut sous le texte, là où le PDF
  // l'ancre (buildDocxDocument).
  const HF_BAND_TWIP = PageLayout.HEADER_FOOTER_ZONE_PX * PX_TO_TWIP + PageLayout.HEADER_FOOTER_GAP_PT * TWIPS_PER_PT;
  // Ce que le contenu d'une zone peut avoir de hauteur : la zone, rien de plus (PageLayout.zoneOverflowPx). Un contenu qui dépasse est enfermé dans une
  // ligne de tableau à hauteur exacte, que Word coupe au lieu de la laisser grandir : sans elle, l'en-tête s'agrandit et repousse tout le corps de la page.
  const HF_LIMIT_TWIP = PageLayout.HEADER_FOOTER_ZONE_PX * PX_TO_TWIP;
  // Le paragraphe que Word veut après un tableau en fin de zone : 1 pt, il ne change pas la hauteur de la zone.
  const HF_TAIL_TWIP = TWIPS_PER_PT;
  // Marges de page (twip), variables de module réglées par setPageMarginsTwip() une fois par export à partir des marges du modèle courant
  // (js/page-layout.js) ; une marge absente prend le défaut de PageLayout (28 pt, 560 twip).
  const DEFAULT_MARGIN_TWIP = PageLayout.DEFAULT_MARGIN_PT * TWIPS_PER_PT;
  // « Comme Word » (PageLayout `wordLayout`, js/word-layout.js) : { header, footer } = la distance de l'en-tête et du pied au bord de la feuille, en twips, ou null. Le Word écrit alors les marges du document telles quelles et ces distances, sans bande
  // en plus : Word pose le corps sous la marge, ou sous l'en-tête s'il est plus bas, comme à l'ouverture du fichier d'origine.
  let wordDistancesTwip = null;
  // Les images d'en-tête que Word habille repoussent le corps (`wordLayout.clear` / `clearFirst`, mm depuis le haut de la feuille) ; null hors d'une mise en page « comme Word ».
  let wordClearMm = null;
  let marginTopTwip = DEFAULT_MARGIN_TWIP, marginRightTwip = DEFAULT_MARGIN_TWIP, marginBottomTwip = DEFAULT_MARGIN_TWIP, marginLeftTwip = DEFAULT_MARGIN_TWIP;
  // Bande réservée au-dessus du corps par un en-tête (0 sans en-tête), posée par buildDocxDocument avant de construire les blocs : l'ancrage d'une
  // image en calque la compte.
  let topBandTwip = 0;
  // Hors bande fixe, un document « comme Word » repousse le corps de la page 1 (`first`) et celui des suivantes (`rest`) de ce que son en-tête dépasse la marge du haut (WordLayout.bands) : la grille page d'une image en
  // calque est comptée depuis ce haut de corps, donc sa place dans le fichier le compte aussi. Posée par buildDocxDocument avant les blocs ; null hors d'une mise en page « comme Word ».
  let wordPushTwip = null;
  // Page courante : A4 portrait (11906 x 16838 twips) par défaut, sinon le format et le sens que PageLayout.getMarginsTwip() joint aux marges. Les
  // dimensions de PageLayout.pageSizeTwipFor sont toujours rendues dans le sens de la page (largeur 16838 en A4 paysage) : buildDocxDocument les
  // redonne à docx.js en portrait avec un drapeau d'orientation, car docx.js échange lui-même largeur et hauteur dès qu'il voit LANDSCAPE.
  let pageOrientation = 'portrait';
  let pageFormat = 'A4';
  let pageWidthTwip = 11906;
  let CONTENT_WIDTH_TWIP = pageWidthTwip - marginLeftTwip - marginRightTwip;
  // Filigrane du modèle (PageLayout.normalizeWatermark), absent = aucun : il voyage avec les marges comme le sens et le format, et buildDocxDocument
  // le pose dans l'en-tête.
  let pageWatermark = null;
  // Le sens et le format du document tels que ses marges les disent (setPageMarginsTwip) : ceux de la page quand aucun repère de départ ne dit mieux (js/page-sections.js).
  let documentOrientation = 'portrait';
  let documentFormat = 'A4';

  // Le sens et le format de la page, et tout ce qui en dérive : sa largeur et la largeur utile du texte. Réglés pour le document par setPageMarginsTwip, puis par chaque
  // section d'un macro-modèle dont les modèles n'ont pas tous la même page (buildDocxDocument) : les marges ne changent jamais, seuls le sens et le format tournent. Sans `format`,
  // celui du document.
  function applyPage(orientation, format) {
    pageOrientation = orientation === 'landscape' ? 'landscape' : 'portrait';
    pageFormat = format ? PageLayout.normalizeFormat(format) : documentFormat;
    pageWidthTwip = PageLayout.pageSizeTwipFor(pageOrientation, pageFormat).width;
    CONTENT_WIDTH_TWIP = pageWidthTwip - marginLeftTwip - marginRightTwip;
  }

  function setPageMarginsTwip(marginsTwip) {
    const m = marginsTwip || {};
    const marginOf = value => (Number.isFinite(value) ? value : DEFAULT_MARGIN_TWIP);
    marginTopTwip = marginOf(m.top);
    marginRightTwip = marginOf(m.right);
    marginBottomTwip = marginOf(m.bottom);
    marginLeftTwip = marginOf(m.left);
    documentFormat = PageLayout.normalizeFormat(m.format);
    documentOrientation = m.orientation === 'landscape' ? 'landscape' : 'portrait';
    applyPage(documentOrientation);
    pageWatermark = PageLayout.normalizeWatermark(m.watermark);
    const word = PageLayout.normalizeWordLayout(m.wordLayout);
    wordDistancesTwip = word ? { header: Math.round(word.header * PageLayout.MM_TO_TWIP), footer: Math.round(word.footer * PageLayout.MM_TO_TWIP) } : null;
    wordClearMm = word && (word.clear > 0 || word.clearFirst !== undefined) ? { clear: word.clear || 0, first: word.clearFirst !== undefined ? word.clearFirst : (word.clear || 0) } : null;
  }
  const STYLE = ExportCommon.EDITOR_STYLE;
  const { hexOf, cssColorHex } = ExportCommon;
  // Le Word compte les tailles en demi-points. `heading:` (style Word natif) fixe déjà une taille, mais on la resurcharge pour rester identique à
  // l'éditeur et au PDF plutôt que de dépendre du thème Word de la personne.
  const DEFAULT_HALF_PT = STYLE.bodyPt * 2;
  const HEADING_HALF_PT = Object.fromEntries(Object.entries(STYLE.headingPt).map(([tag, pt]) => [tag, pt * 2]));
  const HEADING_LEVEL = { H1: 'HEADING_1', H2: 'HEADING_2', H3: 'HEADING_3', H4: 'HEADING_4', H5: 'HEADING_5', H6: 'HEADING_6' };
  const INDENT_STEP_TWIP = 360; // ~0.25" par niveau de liste imbriquée, valeur par défaut standard Word.
  // vrais glyphes Unicode : contrairement à pdfmake (WinAnsi seul), les polices Word les rendent nativement.
  const BULLET_MARKERS = { disc: '• ', circle: '○ ', square: '▪ ' };
  const EMU_PER_PT = 12700; // 914400 EMU par pouce (unité des positions et tailles de dessin OOXML) / 72 pt
  // w:spacing/@line s'exprime en 240èmes de ligne quand lineRule="auto" (240 = interligne simple) : posé sur chaque paragraphe généré pour que les
  // sauts de ligne à l'intérieur d'un paragraphe qui revient à la ligne correspondent à l'éditeur, au lieu de l'interligne du style Word « Normal ».
  // L'interligne de l'éditeur est une hauteur de ligne en multiples du CORPS (`line-height: 1.42`) ; celui de Word, en multiples de la ligne « simple » de la police (STYLE.naturalLine : 1,172 pour Roboto). Sans cette division, le
  // Word aurait des lignes 17 % plus hautes que l'éditeur et le PDF (qui divise de même, EDITOR_LINE_HEIGHT_RATIO).
  const LINE_SPACING_240THS = Math.round(240 * STYLE.lineHeight / STYLE.naturalLine);
  // L'interligne simple de la police qui fait la ligne du paragraphe de `node` (ou du premier d'un point de liste, d'une citation) : celle de sa marque (`data-mark-font`, que l'import Word écrit), sinon celle de
  // son premier texte, sinon celle de l'éditeur (Roboto). Word compte « 240 » en multiples de CETTE ligne (Arial 1,149, Calibri 1,22), l'éditeur en multiples du corps.
  const textParagraphOf = node => (node && node.tagName && (node.tagName === 'LI' || node.tagName === 'BLOCKQUOTE') ? node.querySelector('p') : node);
  function lineNaturalOf(node) {
    const paragraph = textParagraphOf(node);
    if (!paragraph || !paragraph.getAttribute) return STYLE.naturalLine;
    const fontOf = el => { const m = (el.getAttribute('style') || '').match(/(?:^|;)\s*font-family\s*:\s*([^;]+)/i); return m ? m[1] : ''; };
    const mark = paragraph.getAttribute('data-mark-font');
    if (mark) return WordLayout.naturalLineOf(mark);
    let font = fontOf(paragraph);
    if (!font) { const styled = paragraph.querySelector('[style*="font-family"]'); font = styled ? fontOf(styled) : ''; }
    return font ? WordLayout.naturalLineOf(font) : STYLE.naturalLine;
  }
  // L'interligne (facteur CSS : multiple du CORPS, celui du réglage ou à défaut celui de l'éditeur) en 240èmes de la ligne simple de la police du paragraphe : ce que Word lit de `w:line` en mode `auto`.
  // Sans cette division, un interligne simple d'Arial (1,149 du corps) s'écrivait 276 : Word le lisait 1,32 fois le corps, 15 % trop haut (le ré-export d'un document Word se coupait des lignes plus tôt).
  function lineSpacing240ths(node, css) {
    return Math.round(240 * (css != null ? css : STYLE.lineHeight) / lineNaturalOf(node));
  }
  // Le réglage « Paragraphe… » (js/paragraph-format.js) d'un paragraphe, d'un élément de liste ou d'une citation : l'interligne (le facteur CSS réglé, écrit par lineSpacing240ths),
  // l'espace avant (au premier morceau du paragraphe) et l'espace après (au dernier), en vingtièmes de point. Sans réglage, le w:spacing d'avant (aucun espace, interligne de l'éditeur).
  // L'espace après du bloc de texte qui précède `node` dans la page (celui du paragraphe d'avant, du dernier point de la liste d'avant), en points : 0 sans réglage ou si autre chose (tableau, image, saut) le précède.
  // Le bloc d'un point de liste sans voisin (le premier de sa liste) regarde ce qui précède sa liste.
  function spaceAfterBefore(node) {
    let from = node;
    while (from && !from.previousElementSibling && from.parentElement && /^(LI|UL|OL)$/.test(from.tagName)) from = from.parentElement;
    let prev = from ? from.previousElementSibling : null;
    while (prev && /^(UL|OL)$/.test(prev.tagName)) prev = prev.lastElementChild;
    const format = prev ? ParagraphFormat.readOf(prev) : null;
    return format && format.spaceAfter ? format.spaceAfter : 0;
  }
  function spacingOf(node, isFirst = true, isLast = true) {
    const format = ParagraphFormat.readOf(node);
    const spacing = { after: 0, line: lineSpacing240ths(node, format && format.lineHeight), lineRule: 'auto' };
    // Un interligne « exactement » ou « au moins » de Word (`data-line-rule`, `data-mark-size` : js/word-layout.js) est une hauteur en points : l'éditeur la garde en multiple du corps (hauteur / taille), Word la relit telle quelle.
    const paragraph = format && format.lineHeight != null ? textParagraphOf(node) : null;
    const rule = paragraph && paragraph.getAttribute ? paragraph.getAttribute('data-line-rule') : null;
    const markPt = rule ? parseFloat(paragraph.getAttribute('data-mark-size')) : NaN;
    if ((rule === 'exact' || rule === 'atLeast') && markPt > 0) { spacing.line = Math.round(format.lineHeight * markPt * TWIPS_PER_PT); spacing.lineRule = rule; }
    // L'éditeur additionne l'espace après du paragraphe d'avant et l'espace avant de celui-ci ; Word (mode de compatibilité 15, que le fichier écrit) n'en garde que le plus grand : l'espace avant écrit est donc la SOMME
    // (le plus grand de « après » et de « après + avant » est la somme). Sans cela, un titre qui suit un paragraphe espacé se retrouvait plus près de lui dans Word que dans l'éditeur.
    if (format && format.spaceBefore && isFirst) spacing.before = Math.round((format.spaceBefore + spaceAfterBefore(node)) * TWIPS_PER_PT);
    if (format && format.spaceAfter && isLast) spacing.after = Math.round(format.spaceAfter * TWIPS_PER_PT);
    return spacing;
  }
  // Les retraits du même réglage (w:ind, en vingtièmes de point) d'un paragraphe hors d'une liste et d'une citation : `left` pour le retrait à gauche, `right` pour celui de droite, `firstLine` pour une première ligne
  // plus loin, `hanging` pour une première ligne qui revient en arrière (jamais au-delà de la marge : firstLineWithin). Le retrait de la première ligne n'est écrit que sur le premier
  // morceau d'un paragraphe que des images coupent. Rien (undefined) sans retrait.
  function indentOf(node, isFirst = true) {
    const format = ParagraphFormat.readOf(node);
    if (!format || (!format.indentLeft && !format.indentFirst && !format.indentRight)) return undefined;
    const indent = {};
    if (format.indentLeft) indent.left = Math.round(format.indentLeft * TWIPS_PER_PT);
    if (format.indentRight) indent.right = Math.round(format.indentRight * TWIPS_PER_PT);
    if (isFirst && format.indentFirst > 0) indent.firstLine = Math.round(format.indentFirst * TWIPS_PER_PT);
    if (isFirst && format.indentFirst < 0) indent.hanging = Math.round(-format.indentFirst * TWIPS_PER_PT);
    return Object.keys(indent).length ? indent : undefined;
  }
  // Le cran des tabulations réglé sur un paragraphe (`data-tab-size`, js/paragraph-format.js : celui d'un fichier PowerPoint) : Word n'a qu'un cran par document (`defaultTabStop`), mais un paragraphe peut poser ses
  // propres crans (`w:tabs`) : un cran à gauche tous les `tab-size`, jusqu'au bord de la page (80 au plus). Rien (undefined) sans réglage. Pour un <li>, le réglage de son premier paragraphe.
  const TAB_STOPS_REACH_TWIPS = 12000;
  function tabStopsOf(node) {
    const own = ParagraphFormat.tabSizeOf(node);
    const paragraph = own === null && node.querySelector ? node.querySelector('p[data-tab-size]') : null;
    const size = own !== null ? own : (paragraph ? ParagraphFormat.normalizedTabSize(paragraph.getAttribute('data-tab-size')) : null);
    if (size === null) return undefined;
    const step = Math.max(1, Math.round(size * TWIPS_PER_PT));
    const stops = [];
    for (let position = step; position <= TAB_STOPS_REACH_TWIPS && stops.length < 80; position += step) stops.push({ type: docx.TabStopType.LEFT, position });
    return stops;
  }
  const LINK_COLOR_HEX = hexOf(STYLE.linkColor);
  // Bloc de code : Courier New, que Word trouve partout (Cousine, de même métrique, dans le PDF). Word multiplie la hauteur propre de la police et
  // non la taille du corps : l'interligne est rapporté au rapport naturel de la police.
  const CODE_FONT = 'Courier New';
  // La police d'un texte qui n'en a pas choisi : celle de l'éditeur (css/editor-v2.css), celle aussi du PDF. Écrite dans les valeurs par défaut du document, sans elle le Word laisse le
  // lecteur choisir la sienne et le modèle change d'aspect d'un poste à l'autre. Un poste qui n'a pas Roboto la remplace, comme pour toute police choisie qu'il n'a pas.
  const BODY_FONT = 'Roboto';
  const CODE_HALF_PT = STYLE.codePt * 2;
  const CODE_TEXT_HEX = hexOf(STYLE.codeTextColor);
  const CODE_FILL_HEX = hexOf(STYLE.codeFillColor);
  const CODE_BOX_HEX = hexOf(STYLE.codeBoxColor);
  const CODE_LINE_240THS = Math.round(240 * STYLE.lineHeight / STYLE.codeFontRatio);

  function cssHalfPt(value, fallback) {
    const n = parseFloat(value);
    if (!Number.isFinite(n)) return fallback;
    const pt = value && String(value).endsWith('px') ? n * 72 / 96 : n;
    return Math.round(Math.max(6, Math.min(72, pt)) * 2);
  }

  // Le style des balises qui en posent un : titre, gras, italique, soulignement, lien, code, légende, barré, exposant et indice.
  function applyTagRunStyle(out, node, tag) {
    // 'auto' (pas de couleur explicite dans le HTML) plutôt que de laisser le style Word « Titre N » imposer sa couleur par défaut (accent du thème,
    // souvent bleu) : un titre de l'éditeur n'a pas de couleur particulière, il hérite du noir du corps du texte (`.tiptap { color }`).
    // La couleur d'un <span> posé dedans (applyInlineRunStyle) garde la priorité si la personne a choisi une couleur.
    if (/^H[1-6]$/.test(tag)) { out.bold = true; out.size = HEADING_HALF_PT[tag]; out.color = 'auto'; out.upright = true; }
    if (tag === 'STRONG' || tag === 'B') out.bold = true;
    if (tag === 'EM' || tag === 'I') out.italics = true;
    if (tag === 'U') out.underline = { type: 'single' };
    // Lien : couleur et soulignement de lien ; la couleur d'un <span> posé dedans l'emporte, comme `.tiptap a` face à un texte coloré.
    if (tag === 'A' && (HtmlSanitize.safeLinkHref(node.getAttribute('href')) || anchorTargetOf(node))) { out.color = LINK_COLOR_HEX; out.underline = { type: 'single' }; }
    if (tag === 'PRE') { out.font = CODE_FONT; out.size = CODE_HALF_PT; out.color = CODE_TEXT_HEX; }
    // Légende (js/caption.js) : un paragraphe `data-caption` est en petit, italique, gris, la base de ses runs ; la taille ou la couleur d'un <span>
    // posé dedans l'emportent ensuite, comme dans l'éditeur.
    if (tag === 'P' && node.hasAttribute('data-caption')) { out.italics = true; out.size = Math.round(Caption.SIZE_PT * 2); out.color = Caption.COLOR.replace('#', '').toUpperCase(); }
    if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') out.strike = true;
    // Exposant et indice (js/script-marks.js) : le vrai exposant ou indice de Word (`w:vertAlign`), dont Word règle lui-même la taille et le décalage ;
    // la personne qui ouvre le fichier le retrouve comme mise en forme du texte, qu'elle peut retirer.
    const script = ScriptMarks.kindOf(node);
    if (script) { out.superScript = script === ScriptMarks.SUPERSCRIPT; out.subScript = script === ScriptMarks.SUBSCRIPT; }
  }

  // Le style en ligne (`style="…"`), lu par `css(nom)` : gras, italique, soulignement, barré, taille, police, couleur et fond.
  function applyInlineRunStyle(out, css) {
    if (css('font-weight') && /bold|[6-9]00/i.test(css('font-weight'))) out.bold = true;
    if (css('font-style') === 'italic') out.italics = true;
    if (css('text-decoration')) {
      if (/underline/i.test(css('text-decoration'))) out.underline = { type: 'single' };
      if (/line-through/i.test(css('text-decoration'))) out.strike = true;
    }
    // La sorte de soulignement (js/character-format.js) : `w:u` de la série.
    const line = CharacterFormat.normalizedLine(css('text-decoration-style'));
    if (line && out.underline) out.underline = { type: CharacterFormat.WORD_UNDERLINE[line] };
    if (css('font-size')) out.size = cssHalfPt(css('font-size'), DEFAULT_HALF_PT);
    if (css('font-family')) out.font = css('font-family').split(',')[0].trim().replace(/^["']|["']$/g, '');
    // Une valeur qui n'est pas une couleur (ou transparente) laisse la couleur héritée telle quelle.
    const color = css('color') && cssColorHex(css('color'));
    if (color) out.color = color;
    const fill = css('background-color') && cssColorHex(css('background-color'));
    if (fill) out.shading = { fill, type: docx.ShadingType.CLEAR };
    // Espacement des caractères (en vingtièmes de point dans Word) et petites capitales (js/character-format.js).
    if (css('letter-spacing')) {
      const spacing = CharacterFormat.spacingPt(css('letter-spacing'));
      if (spacing) out.characterSpacing = Math.round(spacing * 20); else delete out.characterSpacing;
    }
    const variant = css('font-variant') || css('font-variant-caps');
    if (variant) {
      if (CharacterFormat.smallCapsOf(variant)) out.smallCaps = true; else delete out.smallCaps;
    }
    // L'ombre et le contour des lettres (js/character-format.js) : Word n'a que des cases (`w:shadow`, `w:outline`), sans réglage de décalage, de flou ni de couleur.
    if (css('text-shadow')) { if (CharacterFormat.normalizedShadow(css('text-shadow'))) out.shadow = true; else delete out.shadow; }
    if (css('-webkit-text-stroke')) { if (CharacterFormat.normalizedStroke(css('-webkit-text-stroke'))) out.outline = true; else delete out.outline; }
  }

  // Même point de passage que inheritedStyle (js/pdf-export.js), adapté à la forme attendue par docx.TextRun. Le sous-ensemble de formats reconnus
  // est volontairement identique (l'exposant et l'indice du texte sont la marque de js/script-marks.js ; la note de bas de page, gérée à part, ne l'est
  // pas).
  function inheritedRunStyle(node, parent) {
    const isElement = node.nodeType === 1;
    const style = isElement ? (node.getAttribute('style') || '') : '';
    const css = name => { const m = style.match(new RegExp('(?:^|;)\\s*' + name + '\\s*:\\s*([^;]+)', 'i')); return m && m[1].trim(); };
    const out = Object.assign({}, parent);
    applyTagRunStyle(out, node, isElement ? node.tagName : '');
    applyInlineRunStyle(out, css);
    return out;
  }
  function runOpts(style) {
    const opts = { size: style.size || DEFAULT_HALF_PT };
    if (style.bold) opts.bold = true;
    // Le style Word « Titre 4 » est en italique : un titre de l'éditeur ne l'est pas, son texte le dit en toutes lettres (sauf si la personne l'a mis en italique).
    if (style.italics) opts.italics = true; else if (style.upright) opts.italics = false;
    if (style.underline) opts.underline = style.underline;
    if (style.strike) opts.strike = true;
    if (style.superScript) opts.superScript = true;
    if (style.subScript) opts.subScript = true;
    if (style.font) opts.font = style.font;
    if (style.color) opts.color = style.color;
    if (style.shading) opts.shading = style.shading;
    if (style.characterSpacing) opts.characterSpacing = style.characterSpacing;
    if (style.smallCaps) opts.smallCaps = true;
    return opts;
  }
  function paragraphAlignment(node) {
    const style = (node.getAttribute && node.getAttribute('style')) || '';
    const m = style.match(/text-align\s*:\s*(left|center|right|justify)/i);
    if (!m) return undefined;
    const map = { left: 'LEFT', center: 'CENTER', right: 'RIGHT', justify: 'JUSTIFIED' };
    return docx.AlignmentType[map[m[1].toLowerCase()]];
  }
  // TipTap (extension-text-align) pose `text-align` sur le PARAGRAPHE, jamais sur le <li> ni sur la citation : l'alignement d'un point de liste est
  // celui de son premier paragraphe (ou de celui de sa zone de texte, dans une liste de tâches), celui d'une citation est celui de son premier
  // paragraphe. Même règle que le PDF (ALIGN_PARAGRAPH_OF, js/pdf-export.js). Un paragraphe, un titre ou un <div> garde le sien.
  const ALIGN_PARAGRAPH_OF = { LI: ':scope > p, :scope > div > p', BLOCKQUOTE: ':scope > p' };
  // Un paragraphe de droite à gauche (js/text-direction.js) est `bidi` dans Word, où « gauche » et « droite » de `w:jc` veulent dire « début » et « fin ». C'est la bibliothèque docx (9.15) qui retourne
  // `AlignmentType.LEFT` et `RIGHT` d'un paragraphe `bidirectional`, pour qu'ils restent du côté de la page qu'ils nomment : on lui donne l'alignement PHYSIQUE de l'éditeur tel quel. Le retourner ici aussi
  // le remettait à l'endroit pour la bibliothèque, donc à l'envers pour Word (un paragraphe aligné à droite dans l'éditeur sortait à gauche, et inversement).
  const isRtlBlock = node => TextDirection.isRtl(node) || (node.tagName === 'LI' && TextDirection.isRtl(node.parentElement));
  function blockAlignment(node) {
    const own = paragraphAlignment(node);
    const selector = ALIGN_PARAGRAPH_OF[node.tagName];
    if (own || !selector) return own;
    const paragraph = node.querySelector(selector);
    return paragraph ? paragraphAlignment(paragraph) : undefined;
  }

  // pdfmake (js/pdf-export.js:inlineEditorImagesAsDataUri) doit rastériser en PNG car il n'accepte que PNG et JPEG ; docx.ImageRun accepte aussi GIF
  // et BMP mais ni WEBP ni SVG : même filet ici, l'image est décodée dans un <canvas> puis réencodée en PNG quand son type n'est pas pris en charge.
  const DOCX_IMAGE_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/bmp': 'bmp' };
  const DEFAULT_IMAGE_RATIO = 0.75;
  const ratioOf = image => (image.naturalWidth && image.naturalHeight ? image.naturalHeight / image.naturalWidth : DEFAULT_IMAGE_RATIO);
  async function docxImageDataFrom(img) {
    const src = img.getAttribute('src') || '';
    if (!src) { ExportCommon.noteImageWithoutSource(img); return null; }
    let blob;
    try { blob = await ImageIo.fetchBlob(src); }
    catch (e) { console.warn('[DocxExport] image ignorée (téléchargement impossible) :', src, e); ExportCommon.noteUnreadImage(img); return null; }
    // Hauteur déduite du ratio intrinsèque : docx exige les deux dimensions, pdfmake sait déduire l'une de l'autre.
    let type = DOCX_IMAGE_TYPES[blob.type];
    let ratio;
    if (type) {
      ratio = await ImageIo.load(blob).then(ratioOf, () => DEFAULT_IMAGE_RATIO);
    } else {
      try {
        const canvas = await ImageIo.draw(blob);
        blob = await ImageIo.pngBlob(canvas);
        type = 'png';
        ratio = canvas.height / canvas.width;
      } catch (e) { console.warn('[DocxExport] image ignorée (rastérisation impossible) :', src, e); ExportCommon.noteUnreadImage(img); return null; }
    }
    const data = await blob.arrayBuffer();
    // Largeur déjà posée par l'éditeur (même convention que pdfImageFromNode, js/pdf-export.js). Une image dans le texte est ramenée à la largeur
    // de ce qui la contient, comme dans l'éditeur (ExportCommon.shownImageWidthPx) ; une image en calque garde sa taille réglée.
    const styleWidthPx = parseFloat(img.style.width) || 320;
    const layer = img.getAttribute('data-layer');
    const widthPx = (layer === 'front' || layer === 'behind') ? styleWidthPx : ExportCommon.shownImageWidthPx(img, styleWidthPx);
    return { data, type, width: Math.round(widthPx), height: Math.max(1, Math.round(widthPx * ratio)) };
  }

  // Marges d'habillage de l'éditeur (`float` : 12 px côté texte, 8 px dessous, css/editor-v2.css), soit 9 pt et 6 pt : docx.js les écrit sur le
  // <wp:anchor> et le <wp:wrapSquare> (en EMU). Sans elles, le texte touchait l'image, 9 pt plus près que dans l'éditeur.
  const WRAP_TEXT_SIDE_EMU = 9 * EMU_PER_PT;
  const WRAP_BELOW_EMU = 6 * EMU_PER_PT;

  // Image alignée à gauche ou à droite (data-align, css/editor-v2.css `.tiptap img.editor-image[data-align="left|right"] { float }`) : un vrai
  // habillage, le texte d'un même paragraphe contourne l'image sur le côté qu'elle laisse libre, ce que ne fait jamais une image en calque. Le
  // centrage n'en a pas besoin : l'image est un bloc centré (splitRunsAtFloatedImages). Aucune position à relever : le jeton `align` suffit à Word
  // pour refaire le même flottement, il reste à dire de quel côté le texte continue (wrap.side, opposé au bord d'alignement).
  //
  // Ancrée à la marge de la page, pas à une colonne : exact pour un paragraphe du corps (le seul cas rencontré) ; dans une zone à deux colonnes ou
  // une cellule, l'image s'ancrerait quand même à la marge de la page entière, limite connue (Word n'ancre pas un flottant sur une cellule de
  // tableau).
  //
  // verticalPosition relative au paragraphe, pas à la ligne : relativeFrom="line" n'est pas respecté par Google Docs (l'image restait plaquée en haut
  // du paragraphe entier), « paragraph » l'est partout. Pour qu'elle tombe à la bonne hauteur quand elle suit plusieurs lignes de texte,
  // paragraphBlockFrom coupe le paragraphe HTML en plusieurs paragraphes Word à l'endroit de l'image (splitRunsAtFloatedImages, __docxSplitBefore) :
  // « haut du paragraphe » tombe là où l'image paraît dans le texte, sans dépendre du support de « line » par le lecteur.
  function docxAlignFloatingOptionsFrom(imgNode, uniqueId) {
    const align = imgNode.getAttribute('data-align');
    if (align !== 'left' && align !== 'right') return null;
    return {
      zIndex: 1000 + uniqueId,
      __isAlignFloat: true,
      margins: { top: 0, bottom: WRAP_BELOW_EMU, left: align === 'right' ? WRAP_TEXT_SIDE_EMU : 0, right: align === 'left' ? WRAP_TEXT_SIDE_EMU : 0 },
      wrap: { type: docx.TextWrappingType.SQUARE, side: align === 'right' ? docx.TextWrappingSide.LEFT : docx.TextWrappingSide.RIGHT },
      horizontalPosition: { relative: docx.HorizontalPositionRelativeFrom.MARGIN, align: align === 'right' ? docx.HorizontalPositionAlign.RIGHT : docx.HorizontalPositionAlign.LEFT },
      verticalPosition: { relative: docx.VerticalPositionRelativeFrom.PARAGRAPH, align: docx.VerticalPositionAlign.TOP },
    };
  }

  // Ancrage flottant natif (wp:anchor) d'une image en calque (devant ou derrière le texte, js/editor-nodes.js), positionné par rapport à la page.
  // Deux sources de position, par ordre de préférence :
  //  1. La position « grille de page » relevée par l'éditeur (Aperçu A4), la même donnée que js/pdf-export.js:_pageGrid, lue sur les attributs DOM :
  //     connue, rien à mesurer.
  //  2. À défaut (image jamais positionnée par l'Aperçu A4 : `left` et `top` posés à la main dans un ancien document), le rendu réel : `imgNode` est
  //     encore attaché à l'hôte de mesure (attachMeasureHost, buildDocxDocument), getBoundingClientRect() donne donc sa position par rapport au coin
  //     du contenu, même dans une colonne ou une cellule. Elle passe par `ctx.measureRoot` (posé une fois par buildDocxDocument), car
  //     `imgNode.style.left|top` n'est juste que pour une image enfant directe de la racine.
  //
  // Limite assumée du second cas : l'image est supposée près du haut de la 1re page (logo, tampon d'en-tête), aucune pagination n'ayant lieu ici ;
  // plus bas, l'ancrage ne suit pas un texte qui reflowe. Jamais pire que le repli en image en ligne, qui perdait la position.
  //
  // La position est relative au contenu (marges et bande d'en-tête comprises), pas au bord de la page : marge + bande + décalage, la formule de
  // p.image.absolutePosition (js/pdf-export.js), avant la conversion en EMU. Rend null si l'image n'est pas en calque ou si aucune des deux sources
  // n'existe (image détachée du DOM) : l'appelant retombe sur l'image en ligne.
  function docxFloatingOptionsFrom(imgNode, uniqueId, ctx) {
    const layer = imgNode.getAttribute('data-layer');
    if (layer !== 'front' && layer !== 'behind') return docxAlignFloatingOptionsFrom(imgNode, uniqueId);
    const pageIndex = imgNode.hasAttribute('data-page-index') ? parseInt(imgNode.getAttribute('data-page-index'), 10) : null;
    const pageLeftPt = imgNode.hasAttribute('data-page-left-pt') ? parseFloat(imgNode.getAttribute('data-page-left-pt')) : null;
    const pageTopPt = imgNode.hasAttribute('data-page-top-pt') ? parseFloat(imgNode.getAttribute('data-page-top-pt')) : null;
    let leftPt, topPt;
    if (Number.isFinite(pageIndex) && Number.isFinite(pageLeftPt) && Number.isFinite(pageTopPt)) {
      leftPt = pageLeftPt;
      topPt = pageTopPt;
    } else if (ctx.measureRoot && imgNode.isConnected) {
      const rootRect = ctx.measureRoot.getBoundingClientRect();
      const imgRect = imgNode.getBoundingClientRect();
      const pxToPt = PX_TO_TWIP / TWIPS_PER_PT;
      leftPt = (imgRect.left - rootRect.left) * pxToPt;
      topPt = (imgRect.top - rootRect.top) * pxToPt;
    } else {
      return null;
    }
    const xEmu = Math.round((marginLeftTwip / TWIPS_PER_PT + leftPt) * EMU_PER_PT);
    const pushTwip = wordPushTwip ? (Number.isFinite(pageIndex) && pageIndex > 0 ? wordPushTwip.rest : wordPushTwip.first) : 0;
    const yEmu = Math.round(((marginTopTwip + topBandTwip + pushTwip) / TWIPS_PER_PT + topPt) * EMU_PER_PT);
    // Une image répétée calée sur le bord droit ou le milieu de sa page (`data-page-anchor`) garde ce repère dans le Word : depuis la marge de droite (son décalage, négatif, compté depuis le début de cette marge, dans la
    // largeur de la page où sa place a été prise) ou centrée sur la marge ; sur la page d'une section plus large, Word la suit comme l'éditeur.
    const anchor = imgNode.getAttribute('data-repeat') === 'true' ? PageLayer.anchorOf(imgNode.getAttribute('data-page-anchor')) : null;
    const refContentPt = (layerRefContentTwip || CONTENT_WIDTH_TWIP) / TWIPS_PER_PT;
    const horizontalPosition = anchor === 'right' ? { relative: docx.HorizontalPositionRelativeFrom.RIGHT_MARGIN, offset: Math.round((leftPt - refContentPt) * EMU_PER_PT) }
      : anchor === 'center' ? { relative: docx.HorizontalPositionRelativeFrom.MARGIN, align: docx.HorizontalPositionAlign.CENTER }
        : { relative: docx.HorizontalPositionRelativeFrom.PAGE, offset: xEmu };
    return {
      behindDocument: layer === 'behind',
      zIndex: 1000 + uniqueId,  // unique par image, comme altText.id : sans lui docx.js prend la hauteur de l'image
      // La place est celle de la PAGE : portée par une cellule (une zone ou un tableau ouvre le document, ou l'image y a été rangée, js/export-common.js:anchorFirstPageImages),
      // l'image ne doit pas se placer dans la cellule - Word lit `layoutInCell="1"` comme « dans la cellule », et docx.js l'écrit par défaut.
      layoutInCell: false,
      horizontalPosition,
      verticalPosition: { relative: docx.VerticalPositionRelativeFrom.PAGE, offset: yEmu },
    };
  }

  // Tabulation (js/tab-indent.js) : une vraie tabulation de Word (`w:tab`) pour chaque U+0009 du texte - un U+0009 écrit dans <w:t> n'est pas une tabulation pour Word. Le cran
  // est celui des tabulations par défaut du document (`defaultTabStop`, buildDocxDocument), 720 twips : le même que le navigateur.
  const tabbed = text => (text.indexOf(TabIndent.TAB) < 0 ? { text } : { children: text.split(TabIndent.TAB).flatMap((piece, i) => (i ? [new docx.Tab()] : []).concat(piece ? [piece] : [])) });
  // docx.js n'a pas d'option pour `w:outline` ni `w:shadow` : les deux éléments sont posés dans les propriétés de la série, à leur place dans le schéma (après le barré, avant le relief et la couleur).
  const AFTER_EFFECTS = new Set(['w:emboss', 'w:imprint', 'w:noProof', 'w:snapToGrid', 'w:vanish', 'w:webHidden', 'w:color', 'w:spacing', 'w:w', 'w:kern', 'w:position', 'w:sz', 'w:szCs', 'w:highlight', 'w:u', 'w:effect', 'w:bdr', 'w:shd', 'w:fitText', 'w:vertAlign']);
  function withEffects(run, style) {
    const names = [style.outline && 'w:outline', style.shadow && 'w:shadow'].filter(Boolean);
    const root = run.properties && run.properties.root;
    if (!names.length || !Array.isArray(root)) return run;
    let at = root.findIndex(child => AFTER_EFFECTS.has(child.rootKey));
    if (at === -1) at = root.length;
    names.forEach((name, i) => root.splice(at + i, 0, new docx.BuilderElement({ name })));
    return run;
  }
  // `lineBreak` : le run commence par un `w:br` (une ligne de plus) ; sans texte, il n'écrit que ce saut de ligne.
  const textRun = (text, style, lineBreak) => withEffects(new docx.TextRun(Object.assign(lineBreak && !text ? {} : tabbed(text), runOpts(style), lineBreak ? { break: 1 } : {})), style);

  // Un retour à la ligne DANS un texte - la valeur d'une colonne Texte à plusieurs lignes, `\n` ou `\r\n` (consigne 091 de GFS) - est une vraie ligne de Word : un `w:br` entre deux séries de texte
  // (un U+000A écrit dans <w:t> n'en est pas un, Word le lit comme une espace). Comme à la Lecture (`white-space: break-spaces`) : le retour qui TERMINE le texte n'ouvre pas de ligne quand
  // il termine aussi son bloc (« Dupont\n » reste « Dupont »), et le blanc entre deux blocs n'est pas du texte. `node` : le nœud du texte (le texte même, ou la valeur qui le porte).
  const LINE_END = /\r\n?|\n/;
  const TEXT_BLOCKS = /^(P|H[1-6]|DIV|BLOCKQUOTE|PRE|LI|UL|OL|TABLE|TD|TH)$/;
  const isTextBlock = n => !!n && n.nodeType === Node.ELEMENT_NODE && TEXT_BLOCKS.test(n.tagName);
  // Rien ne suit ce nœud sur sa ligne : on remonte tant que le parent est en ligne (une valeur, un lien) et on regarde ce qui suit, un bloc ou du blanc n'étant pas du contenu.
  function endsItsBlock(node) {
    for (let cur = node; cur && !isTextBlock(cur); cur = cur.parentNode) {
      for (let next = cur.nextSibling; next; next = next.nextSibling) {
        if (isTextBlock(next)) return true;
        if (next.nodeType === Node.ELEMENT_NODE || (next.nodeType === Node.TEXT_NODE && next.nodeValue.trim() !== '')) return false;
      }
    }
    return true;
  }
  function linedTextRuns(text, style, node) {
    if (!LINE_END.test(text)) return [textRun(text, style)];
    if (text.trim() === '' && (isTextBlock(node.previousSibling) || isTextBlock(node.nextSibling))) return [];
    const pieces = text.split(LINE_END);
    if (!pieces[pieces.length - 1] && endsItsBlock(node)) pieces.pop();
    return pieces.flatMap((piece, i) => (i || piece ? [textRun(piece, style, i > 0)] : []));
  }

  // Case à cocher d'une variable Oui / Non (js/reader-mode.js:checkboxNode) : le caractère ☑ ou ☐ en « Segoe UI Symbol » (Word, Google Docs et
  // LibreOffice en prennent une autre si elle manque), dans la couleur de la case (style en ligne, déjà lu par inheritedRunStyle) et jamais barré :
  // le barré d'une case d'accent cochée vise le texte qui la suit. Seule exception, la case conditionnelle (js/conditional-checkbox.js:resolve) et celle d'une
  // variable Oui / Non (js/reader-mode.js:carryBoxLines), qui portent en `data-checkbox-lines` les traits que la personne a posés sur elles : le barré de sa marque
  // s'écrit (son souligné, lui, vient déjà de `style`).
  function checkboxRuns(node, style) {
    const struck = (node.getAttribute('data-checkbox-lines') || '').split(' ').includes('line-through');
    return [textRun(node.textContent, Object.assign({}, style, { strike: struck, font: 'Segoe UI Symbol' }))];
  }

  // .var-badge et .smart-chip ne devraient jamais arriver ici (ReaderMode.preview les résout déjà en <span class="resolved-var"> ou en texte simple) :
  // gardés par robustesse, comme dans js/pdf-export.js.
  function valueRuns(node, style) {
    // Un retour posé exprès dans la valeur (<br> : le « Avant » / « Après » ou le séparateur d'une liste ou d'une boucle écrit avec Maj+Entrée, js/reader-mode.js:textWithBreaks) est une ligne de plus,
    // comme le « \n » d'une valeur de cellule : la valeur est lue avec ses <br> changés en « \n ».
    let text = node.textContent;
    if (node.querySelector && node.querySelector('br')) {
      const copy = node.cloneNode(true);
      copy.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
      text = copy.textContent;
    }
    return text ? linedTextRuns(text, style, node) : [];
  }

  function pageNumberRuns(node, style) {
    const format = node.getAttribute('data-format') || 'n';
    const opts = runOpts(style);
    // Le numéro d'une diapositive est déjà résolu dans le texte de sortie d'une présentation (js/slides-entry.js:resolveSlideNumbers) : le texte même, non un champ de page (une diapositive peut tenir sur plusieurs pages).
    if (node.hasAttribute('data-slide-number')) return [new docx.TextRun(Object.assign({ text: node.textContent || '' }, opts))];
    const current = new docx.TextRun(Object.assign({ children: [docx.PageNumber.CURRENT] }, opts));
    if (format === 'total') return [new docx.TextRun(Object.assign({ children: [docx.PageNumber.TOTAL_PAGES] }, opts))];
    if (format === 'page-n') return [new docx.TextRun(Object.assign({ text: 'Page ' }, opts)), current];
    if (format === 'n-slash-total') return [current, new docx.TextRun(Object.assign({ text: '/' }, opts)), new docx.TextRun(Object.assign({ children: [docx.PageNumber.TOTAL_PAGES] }, opts))];
    return [current];
  }

  // Le renvoi d'une note de bas de page : le style « Renvoi de note » de Word (exposant), plus ce que la personne a posé sur la note - la couleur, le souligné, le
  // barré et le surlignage, lus sur les marques qui l'entourent comme pour tout texte (`style`). Sans réglage, le renvoi de Word tel quel.
  const NOTE_MARKS = ['color', 'underline', 'strike', 'shading'];
  function footnoteRuns(node, style, ctx) {
    ctx.footnoteCounter += 1;
    const id = ctx.footnoteCounter;
    ctx.footnotes[String(id)] = { children: [new docx.Paragraph({ children: [new docx.TextRun(tabbed(node.getAttribute('data-note-text') || ''))] })] };
    const marks = {};
    NOTE_MARKS.forEach(key => { if (style[key]) marks[key] = style[key]; });
    // Même run que docx.FootnoteReferenceRun (son style et sa référence), avec les réglages d'un run en plus : la classe de la bibliothèque n'en prend aucun.
    return [Object.keys(marks).length
      ? new docx.Run(Object.assign({ style: 'FootnoteReference', children: [new docx.FootnoteReference(id)] }, marks))
      : new docx.FootnoteReferenceRun(id)];
  }

  // Bloc de code au milieu d'un autre bloc (dans une citation, un item de liste) : ses lignes se suivent par des sauts de ligne ; le cadre gris
  // n'existe que pour un bloc de code posé directement dans le document, une cellule, une colonne ou un en-tête (codeBlockFrom).
  function codeRuns(node, style) {
    return ExportCommon.codeLinesOf(node).map((line, i) => new docx.TextRun(Object.assign({ text: line }, runOpts(style), i ? { break: 1 } : {})));
  }

  // Un graphique CRÉÉ (« Créer un graphique… », extensions/graphique/) sort en graphique NATIF de Word, que la personne modifie dans Word (« Modifier les données » ouvre ses données dans Excel), et non en image :
  // ChartBlock.resolveImage pose le modèle d'Office du graphique (extensions/graphique/chart-office.js : les séries, leurs couleurs et leurs types, le titre, les axes) dans l'attribut `data-chart-office` de
  // son image, avec le dessin PNG que la Lecture et le PDF gardent. La ligne que fabrique chartRunFrom est une `ChartRun` de docx (docx/charts, DOCX_CHARTS_LIB). Tout ce que Word ne saurait pas lire - bibliothèque
  // injoignable, modèle illisible, donnée qu'il refuserait (la bibliothèque la refuse à la construction) - laisse l'image PNG, qui sort comme avant.
  const CHART_MARKER = { shape: 'circle', size: 6 };
  const HEX_COLOR = /^#[0-9a-f]{6}$/i;
  const hexOfChart = color => (HEX_COLOR.test(String(color)) ? String(color).slice(1).toUpperCase() : undefined);
  const chartNumber = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);
  const chartNumbers = values => (Array.isArray(values) ? values.map(chartNumber) : []);
  const isWhole = value => value === null || Math.abs(value - Math.round(value)) < 1e-9;
  // Le modèle lu sur l'image : null quand l'image n'en porte pas ou qu'il est illisible.
  function chartModelOf(node) {
    const text = node.getAttribute('data-chart-office');
    if (!text) return null;
    try {
      const model = JSON.parse(text);
      return model && model.v === 1 && typeof model.kind === 'string' && Array.isArray(model.series) && model.series.length ? model : null;
    } catch (e) { return null; }
  }
  // === La cascade (« waterfall ») en graphique d'Office (lot 7) ===============================================================================================================================================
  // Office n'a pas de cascade que docx, LibreOffice ou Google savent écrire ou lire (celle d'Office 2016 est d'un format à part) : la cascade sort en COLONNES EMPILÉES, dont une série « Base », sans remplissage,
  // porte chaque marche à sa hauteur. Les colonnes se calculent d'une seule colonne du classeur embarqué, celle des montants, que la personne modifie : tout le reste est des FORMULES, de sorte que changer un
  // montant redessine la cascade (c'est le piège des cascades faites à la main, dont la « base » reste figée). Les positifs et les négatifs s'empilent chacun de leur côté de zéro : une marche d'un seul côté est
  // une base et une colonne ; une marche qui passe de l'autre côté de zéro n'a pas de base, et ses deux morceaux sont dans la colonne de son rôle (le morceau positif) et dans celle « sous zéro » (le négatif).
  // Le modèle (extensions/graphique/chart-office.js : waterfall) ne dit que les marches : montants (null pour le « Total », la somme des autres), noms, trois couleurs, noms des séries et des colonnes. Le dessin
  // diffère de celui de l'éditeur sur un point : pas de trait d'une marche à la suivante.
  const COLUMN_AFTER_SERIES = 3; // série j dans la colonne j + 2 ; puis une colonne vide, puis celle des montants (série count + 3), le bas et le haut de la marche
  const columnName = (n) => { let name = ''; for (let rest = n; rest > 0; rest = Math.floor((rest - 1) / 26)) name = String.fromCharCode(65 + ((rest - 1) % 26)) + name; return name; };
  const tidy = value => (Math.abs(value) < 1e-9 ? 0 : Number(value.toPrecision(14)));
  const WATERFALL_TAG = /\s?\[pp-wf-(\d+)\]/;
  const WATERFALL_TAGS = /\s?\[pp-wf-\d+\]/g;
  // Les séries, les cellules du classeur (`grid[ligne][colonne]` depuis 0 : { text }, { number } ou { f: formule, v: sa valeur }), les lignes (`rows` : rôle de la marche, passe-t-elle zéro) d'une cascade ;
  // jette une erreur quand le modèle n'est pas lisible (l'appelant garde l'image).
  function waterfallOf(model) {
    const wf = model.waterfall || {};
    const texts = wf.texts || {};
    const text = (key, fallback) => (typeof texts[key] === 'string' && texts[key] ? texts[key] : fallback);
    const names = (Array.isArray(model.categories) ? model.categories : []).map(String);
    const amounts = model.series && model.series[0] && Array.isArray(model.series[0].values) ? model.series[0].values : [];
    const total = !!wf.total;
    const stepCount = names.length - (total ? 1 : 0);
    if (stepCount < 1 || amounts.length !== names.length) throw new Error('cascade : montants illisibles');
    const colors = [0, 1, 2].map(at => hexOfChart((Array.isArray(wf.colors) ? wf.colors : [])[at]));
    // Les marches : d'où elle part (le cumul des précédentes), où elle arrive ; la « Total » va de zéro au cumul.
    let sum = 0;
    const rows = names.map((name, at) => {
      const last = total && at === names.length - 1;
      const amount = last ? sum : amounts[at];
      if (typeof amount !== 'number' || !Number.isFinite(amount)) throw new Error('cascade : montant illisible');
      const from = last ? 0 : sum;
      const to = last ? sum : sum + amount;
      if (!last) sum = to;
      const low = tidy(Math.min(from, to));
      const high = tidy(Math.max(from, to));
      // Ce que le classeur en tire : la base (invisible) et le morceau visible du côté où la marche se trouve, ou le morceau positif d'une marche qui passe zéro avec son morceau négatif à part.
      const base = low >= 0 ? low : (high <= 0 ? high : 0);
      const main = low >= 0 ? tidy(high - low) : (high <= 0 ? tidy(low - high) : high);
      const below = low < 0 && high > 0 ? low : 0;
      return { name, amount: tidy(amount), role: last ? 'total' : (amount < 0 ? 'down' : 'up'), low, high, base, main, below, crosses: low < 0 && high > 0 };
    });
    const defs = [
      { id: 'base', name: text('base', 'Base') },
      { id: 'up', name: text('up', 'Hausse'), color: colors[0] },
      { id: 'down', name: text('down', 'Baisse'), color: colors[1] },
    ].concat(total ? [{ id: 'total', name: text('total', 'Total'), color: colors[2] }] : [], [
      { id: 'upBelow', name: text('upBelow', 'Hausse (sous zéro)'), color: colors[0] },
      { id: 'downBelow', name: text('downBelow', 'Baisse (sous zéro)'), color: colors[1] },
    ]);
    const amountColumn = columnName(defs.length + COLUMN_AFTER_SERIES);
    const lowColumn = columnName(defs.length + COLUMN_AFTER_SERIES + 1);
    const highColumn = columnName(defs.length + COLUMN_AFTER_SERIES + 2);
    const inputName = String(model.series[0].name == null ? '' : model.series[0].name);
    // Les valeurs de chaque série (null : pas de cellule) et la formule de la cellule : `r` est la ligne du classeur (depuis 1).
    const cell = (value, f) => ({ value, f });
    const L = r => lowColumn + r;
    const U = r => highColumn + r;
    const V = r => amountColumn + r;
    const pieceOf = r => `IF(${L(r)}>=0,${U(r)}-${L(r)},IF(${U(r)}<=0,${L(r)}-${U(r)},${U(r)}))`;
    const belowOf = r => `IF(AND(${L(r)}<0,${U(r)}>0),${L(r)},0)`;
    const cellOf = (id, row, r) => {
      const step = row.role !== 'total';
      switch (id) {
        case 'base': return cell(row.base, `IF(${L(r)}>=0,${L(r)},IF(${U(r)}<=0,${U(r)},0))`);
        case 'up': return step ? cell(row.role === 'up' ? row.main : 0, `IF(${V(r)}>=0,${pieceOf(r)},0)`) : cell(null);
        case 'down': return step ? cell(row.role === 'down' ? row.main : 0, `IF(${V(r)}<0,${pieceOf(r)},0)`) : cell(null);
        case 'total': return step ? cell(null) : cell(row.main, pieceOf(r));
        case 'upBelow': return step ? cell(row.role === 'up' ? row.below : 0, `IF(${V(r)}>=0,${belowOf(r)},0)`) : cell(null);
        default: return step ? cell(row.role === 'down' ? row.below : 0, `IF(${V(r)}<0,${belowOf(r)},0)`) : cell(null);
      }
    };
    const series = defs.map(def => Object.assign({}, def, { values: [] }));
    const grid = [[undefined].concat(defs.map(def => ({ text: def.name })), [undefined, { text: inputName }, { text: text('low', 'Bas de la marche') }, { text: text('high', 'Haut de la marche') }])];
    rows.forEach((row, at) => {
      const r = at + 2;
      const line = [{ text: row.name }];
      series.forEach((one) => {
        const made = cellOf(one.id, row, r);
        one.values.push(made.value);
        line.push(made.value === null ? undefined : { f: made.f, v: made.value });
      });
      const last = row.role === 'total';
      line.push(undefined);
      line.push(last ? { f: `SUM(${amountColumn}$2:${amountColumn}${r - 1})`, v: row.amount } : { number: row.amount });
      line.push({ f: last ? `MIN(0,${V(r)})` : `SUM(${amountColumn}$2:${V(r)})-MAX(${V(r)},0)`, v: row.low });
      line.push({ f: last ? `MAX(0,${V(r)})` : `SUM(${amountColumn}$2:${V(r)})-MIN(${V(r)},0)`, v: row.high });
      grid.push(line);
    });
    grid.push([]);
    grid.push([{ text: text('note', '').split('{name}').join(inputName).split('{col}').join(amountColumn) }]);
    return { categories: names, series, grid, rows, amountColumn, inputName };
  }
  const xmlOf = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  // La feuille du classeur embarqué (xl/worksheets/sheet1.xml) d'une cascade : les textes en place (pas de table de chaînes), les formules avec leur valeur en cache (Excel les recalcule dès qu'on modifie un montant).
  function waterfallSheetXml(grid) {
    const width = Math.max(1, ...grid.map(line => line.length));
    const body = grid.map((line, at) => {
      const cells = line.map((one, col) => {
        if (!one) return '';
        const ref = columnName(col + 1) + (at + 1);
        if (typeof one.f === 'string') return `<c r="${ref}"><f>${xmlOf(one.f)}</f><v>${one.v}</v></c>`;
        if (typeof one.number === 'number') return `<c r="${ref}"><v>${one.number}</v></c>`;
        return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlOf(one.text)}</t></is></c>`;
      }).join('');
      return cells ? `<row r="${at + 1}">${cells}</row>` : '';
    }).join('');
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
      + `<dimension ref="A1:${columnName(width)}${grid.length}"/><sheetData>${body}</sheetData></worksheet>`;
  }
  const EMPTY_STRINGS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="0" uniqueCount="0"/>';
  // Ce que la bibliothèque ne sait pas écrire, ajouté aux parties qu'elle a écrites : la série « Base » sans remplissage (la marque posée à son nom par chartOptionsFromModel s'en va) et un classeur dont la feuille
  // porte les formules de waterfallOf. Rend { chartXml, workbook } ; jette une erreur si la partie n'est pas celle attendue (l'appelant garde l'image).
  async function finishWaterfall(chartXml, workbook, model) {
    const made = waterfallOf(model);
    let seen = false;
    const xml = chartXml.replace(WATERFALL_TAGS, '').replace(/<c:ser>[\s\S]*?<\/c:ser>/, (ser) => {
      const bare = ser.replace(/(<c:spPr>)<a:solidFill>[\s\S]*?<\/a:solidFill>/, '$1<a:noFill/>');
      seen = bare !== ser;
      return bare;
    });
    if (!seen) throw new Error('cascade : série de base introuvable');
    // Les noms des marches se posent au bas du dessin, pas sur la ligne de zéro (où des marches sous zéro les couvriraient).
    const placed = xml.replace(/(<c:catAx>[\s\S]*?<c:tickLblPos val=")nextTo("\s*\/>)/, '$1low$2');
    await ExportCommon.ensureJsZipLoaded();
    const zip = await JSZip.loadAsync(workbook);
    if (!zip.file('xl/worksheets/sheet1.xml')) throw new Error('cascade : classeur illisible');
    zip.file('xl/worksheets/sheet1.xml', waterfallSheetXml(made.grid), { createFolders: false });
    zip.file('xl/sharedStrings.xml', EMPTY_STRINGS, { createFolders: false });
    return { chartXml: placed, workbook: await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }) };
  }
  // Le Word : les graphiques sont déjà dans l'archive que la bibliothèque a écrite (elle numérote les parties à l'écriture) ; chaque cascade s'y retrouve à la marque de sa série de base (`[pp-wf-3]` : le rang du modèle
  // dans `models`), et se termine comme finishWaterfall. Une cascade qui ne se termine pas garde sa base blanche : le graphique reste lisible et modifiable, la marque en plus.
  const relationTarget = (rels, id) => {
    const tag = Array.from(String(rels).matchAll(/<Relationship\b[^>]*>/g), found => found[0]).find(one => one.indexOf('Id="' + id + '"') >= 0);
    const found = tag && /\sTarget="([^"]+)"/.exec(tag);
    return found ? found[1] : null;
  };
  async function finishDocxWaterfalls(blob, models) {
    if (!models.length) return blob;
    try {
      await ExportCommon.ensureJsZipLoaded();
      const zip = await JSZip.loadAsync(await blob.arrayBuffer());
      for (const name of Object.keys(zip.files).filter(one => /^word\/charts\/chart\d+\.xml$/.test(one))) {
        const xml = await zip.file(name).async('string');
        const tag = WATERFALL_TAG.exec(xml);
        if (!tag || !models[Number(tag[1])]) continue;
        const rels = await zip.file(name.replace(/charts\/(chart\d+\.xml)$/, 'charts/_rels/$1.rels')).async('string');
        const target = relationTarget(rels, (/<c:externalData[^>]*\sr:id="([^"]+)"/.exec(xml) || [])[1]);
        const workbookName = target && 'word/' + target.replace(/^\.\.\//, '');
        if (!workbookName || !zip.file(workbookName)) throw new Error('cascade : classeur introuvable');
        const done = await finishWaterfall(xml, await zip.file(workbookName).async('uint8array'), models[Number(tag[1])]);
        zip.file(name, done.chartXml, { createFolders: false });
        zip.file(workbookName, done.workbook, { createFolders: false });
      }
      return await zip.generateAsync({ type: 'blob', mimeType: blob.type, compression: 'DEFLATE' });
    } catch (e) {
      console.warn('[DocxExport] cascade : la base invisible et les formules manquent, le graphique reste modifiable :', e);
      return blob;
    }
  }
  // Le champ du sommaire tel que Word l'écrit : son ouverture (`begin`, l'instruction `TOC`, `separate`) DANS le paragraphe de la première entrée, et sa fermeture (`end`) dans celui de la dernière. docx.js
  // les met chacune dans un paragraphe à elle : deux lignes vides, avant et après les entrées, dans tout lecteur qui n'a pas mis le sommaire à jour (LibreOffice, un aperçu, Word avant la mise à jour : le
  // champ est marqué à refaire, Word le refait à l'ouverture et les efface alors). Le sommaire de Word qu'on rouvre garde, lui, son propre paragraphe vide après : une seule ligne vide en tout, comme dans le fichier d'origine.
  const TOC_OPEN_RUN = /<w:p>(<w:r><w:fldChar w:fldCharType="begin"[^>]*\/><w:instrText[^>]*>[^<]*\bTOC\b[^<]*<\/w:instrText><w:fldChar w:fldCharType="separate"\/><\/w:r>)<\/w:p>(<w:p><w:pPr><w:pStyle w:val="TOC\d"\/><\/w:pPr>)/;
  const TOC_CLOSE_RUN = /<\/w:p><w:p>(<w:r><w:fldChar w:fldCharType="end"\/><\/w:r>)<\/w:p>(<\/w:sdtContent>)/;
  const tocFieldInEntries = xml => xml.replace(TOC_OPEN_RUN, '$2$1').replace(TOC_CLOSE_RUN, '$1</w:p>$2');
  async function finishDocxToc(blob, hasToc) {
    if (!hasToc) return blob;
    try {
      await ExportCommon.ensureJsZipLoaded();
      const zip = await JSZip.loadAsync(await blob.arrayBuffer());
      const xml = await zip.file('word/document.xml').async('string');
      const done = tocFieldInEntries(xml);
      if (done === xml) return blob;
      zip.file('word/document.xml', done, { createFolders: false });
      return await zip.generateAsync({ type: 'blob', mimeType: blob.type, compression: 'DEFLATE' });
    } catch (e) {
      console.warn('[DocxExport] sommaire : le champ reste dans ses deux paragraphes à part :', e);
      return blob;
    }
  }
  // La marque « décorative » de Word (la case « Image décorative » de js/alt-text.js) : l'extension de Microsoft dans les propriétés de l'objet (`wp:docPr`) de chaque image au titre DECORATIVE_TITLE,
  // dont le titre est alors retiré (il ne servait que de repère). Dans le corps, les en-têtes et les pieds. Sans la bibliothèque des archives, le fichier reste tel qu'écrit : l'image a alors un
  // titre « pp-decorative » dans Word, sans autre mal.
  const DECORATIVE_EXT = '<a:extLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:ext uri="{C183D7F6-B498-43B3-948B-1728B52AA6E4}"><adec:decorative xmlns:adec="http://schemas.microsoft.com/office/drawing/2017/decorative" val="1"/></a:ext></a:extLst>';
  async function finishDocxDecorative(blob, decorative) {
    if (!decorative) return blob;
    try {
      await ExportCommon.ensureJsZipLoaded();
      const zip = await JSZip.loadAsync(await blob.arrayBuffer());
      const marked = new RegExp('<wp:docPr([^>]*?)\\s+title="' + DECORATIVE_TITLE + '"([^>]*?)\\s*/>', 'g');
      for (const name of Object.keys(zip.files).filter(one => /^word\/(document|header\d*|footer\d*)\.xml$/.test(one))) {
        const xml = await zip.file(name).async('string');
        const done = xml.replace(marked, '<wp:docPr$1$2>' + DECORATIVE_EXT + '</wp:docPr>');
        if (done !== xml) zip.file(name, done, { createFolders: false });
      }
      return await zip.generateAsync({ type: 'blob', mimeType: blob.type, compression: 'DEFLATE' });
    } catch (e) {
      console.warn('[DocxExport] images décoratives : la marque de Word n\'a pas pu être posée :', e);
      return blob;
    }
  }
  // Les options de docx.ChartRun d'un modèle d'Office (fonction pure, vérifiée seule par dev-tests/scenarios-chart-office.js). Les couleurs sont celles du dessin ; les valeurs affichées s'écrivent sans décimale
  // quand toutes sont entières, avec deux sinon ; le titre d'un axe est le nom de sa colonne (celui de l'unique série pour l'axe des valeurs), comme dans le dessin ; la légende est en haut quand il y a
  // plusieurs séries, en bas pour les secteurs et l'anneau, et absente d'une série seule (l'axe porte son nom). Barres couchées : la première étiquette est en haut, comme dans le dessin et dans la table, et
  // l'axe des valeurs reste en bas (Word met la première étiquette en bas, et l'axe des valeurs en haut quand on les retourne, sauf s'il croise au maximum).
  function chartOptionsFromModel(model, tag) {
    const series = model.series;
    const axes = model.axes || {};
    const points = s => (Array.isArray(s.points) ? s.points : []);
    const allValues = chartNumbers(series.reduce((all, s) => all.concat(Array.isArray(s.values) ? s.values : points(s).map(point => point[1])), []));
    const numberFormat = allValues.every(isWhole) ? '#,##0' : '#,##0.00';
    const out = { chartArea: { border: 'none' } };
    if (model.title) out.title = String(model.title);
    const categories = (Array.isArray(model.categories) ? model.categories : []).map(String);
    const nameOf = s => String(s.name == null ? '' : s.name);
    const axisOf = name => (name ? { title: String(name) } : {});

    if (model.kind === 'pie' || model.kind === 'donut') {
      const part = series[0];
      out.type = model.kind === 'donut' ? 'doughnut' : 'pie';
      out.categories = categories;
      const colors = (Array.isArray(part.colors) ? part.colors : []).map(hexOfChart);
      out.series = [{ name: nameOf(part), values: chartNumbers(part.values), colors }];
      out.dataLabels = Object.assign({ percentage: true }, model.labels ? { value: true } : {});
      // Les parts d'un anneau portent leur texte dans l'anneau (Word n'en met pas dehors) : l'encre se règle sur la couleur de chaque part ; celles d'un disque se lisent dehors.
      if (model.kind === 'donut') out.series[0].pointLabels = colors.map(color => (color ? { font: { color: hexOfChart(ColorMath.inkOn('#' + color)) } } : undefined));
      else out.dataLabels.position = 'outsideEnd';
      out.legend = { position: 'bottom' };
      if (model.kind === 'donut') out.holeSize = 60;
      return out;
    }

    // Cascade : des colonnes empilées (voir waterfallOf). `tag` (le rang de la cascade dans le document de Word) marque le nom de la série de base : finishDocxWaterfalls la retrouve à cette marque dans
    // l'archive écrite. Les valeurs affichées disent le signe de la marche (« +120 », « -50 ») et se taisent à zéro ; une marche qui passe zéro n'en a pas (ses morceaux ne sont que des parties de sa valeur).
    if (model.kind === 'waterfall') {
      const made = waterfallOf(model);
      out.type = 'column';
      out.categories = made.categories;
      out.stacking = 'stacked';
      out.gapWidth = 67;
      const whole = made.series.every(one => one.values.every(isWhole));
      const number = whole ? '#,##0' : '#,##0.00';
      const FORMATS = { up: `+${number};+${number};`, down: `-${number};-${number};`, total: `${number};-${number};` };
      const marked = one => (tag !== undefined && one.id === 'base' ? one.name + ' [pp-wf-' + tag + ']' : one.name);
      out.series = made.series.map((one) => {
        const item = { name: marked(one), color: one.id === 'base' ? 'FFFFFF' : one.color, values: one.values };
        if (model.labels && FORMATS[one.id]) {
          item.dataLabels = { value: true, position: 'center', numberFormat: FORMATS[one.id], font: { color: hexOfChart(ColorMath.inkOn(one.color ? '#' + one.color : '#808080')) } };
          if (made.rows.some(row => row.crosses)) item.pointLabels = made.rows.map(row => (row.crosses ? false : undefined));
        }
        return item;
      });
      const shown = ['up', 'down', 'total'].filter(role => made.rows.some(row => row.role === role));
      out.legend = shown.length > 1 ? { position: 'top', hiddenEntries: made.series.filter(one => shown.indexOf(one.id) < 0).map(marked) } : false;
      out.categoryAxis = axisOf(axes.category);
      out.valueAxis = axisOf(axes.value);
      return out;
    }

    out.legend = series.length > 1 ? { position: 'top' } : false;

    if (model.kind === 'scatter') {
      out.type = 'scatter';
      out.markers = CHART_MARKER;
      out.lines = 'none';
      out.series = series.map(s => ({ name: nameOf(s), color: hexOfChart(s.color), points: points(s).map(point => ({ x: Number(point[0]), y: Number(point[1]) })) }));
      out.xAxis = axisOf(axes.category);
      out.yAxis = axisOf(axes.value);
      if (model.xDates) out.xAxis.numberFormat = series.every(s => points(s).every(point => isWhole(chartNumber(point[0])))) ? 'yyyy-mm-dd' : 'yyyy-mm-dd hh:mm';
      if (model.labels) out.dataLabels = { value: true, position: 'above', numberFormat };
      return out;
    }

    if (model.kind === 'radar') {
      out.type = 'radar';
      out.categories = categories;
      out.markers = CHART_MARKER;
      out.filled = false;
      out.series = series.map(s => ({ name: nameOf(s), color: hexOfChart(s.color), values: chartNumbers(s.values) }));
      if (model.scale && Number.isFinite(model.scale.min) && Number.isFinite(model.scale.max)) out.valueAxis = { minimum: model.scale.min, maximum: model.scale.max };
      if (model.labels) out.dataLabels = { value: true, numberFormat };
      return out;
    }

    // Barres, courbe, aire : un type par série (des barres et une courbe sur les mêmes axes), la forme de la définition donnant celui du graphique.
    const horizontal = model.kind === 'bar' && !!model.horizontal;
    out.type = model.kind === 'bar' ? (horizontal ? 'bar' : 'column') : model.kind;
    out.categories = categories;
    out.stacking = model.stacked ? 'stacked' : 'none';
    out.series = series.map((s) => {
      const type = s.type === 'line' || s.type === 'area' ? s.type : 'column';
      const item = { name: nameOf(s), color: hexOfChart(s.color), values: chartNumbers(s.values) };
      if (!horizontal) item.type = type;
      if (type === 'line') item.markers = CHART_MARKER;
      if (model.labels) {
        // Au-dessus des barres, au milieu des barres empilées (dans l'encre qui se lit sur leur couleur), au-dessus des points d'une courbe ; une aire n'a pas de place à donner.
        if (type === 'column') item.dataLabels = model.stacked ? { value: true, position: 'center', numberFormat, font: { color: hexOfChart(ColorMath.inkOn(HEX_COLOR.test(String(s.color)) ? s.color : '#808080')) } } : { value: true, position: 'outsideEnd', numberFormat };
        else item.dataLabels = type === 'line' ? { value: true, position: 'above', numberFormat } : { value: true, numberFormat };
      }
      return item;
    });
    out.categoryAxis = axisOf(axes.category);
    out.valueAxis = axisOf(axes.value);
    if (horizontal) {
      out.categoryAxis.reverseOrder = true;
      out.valueAxis.crossesAt = 'maximum';
    }
    return out;
  }
  // La `ChartRun` d'un modèle d'Office : ses options, la taille du dessin (px), son identifiant et le texte alternatif de l'image `node` (la bibliothèque en écrit un d'elle-même, en anglais, quand l'image n'en a pas).
  function newChartRun(model, node, transformation, id, floating, tag) {
    // Une cascade sans texte alternatif en reçoit un court (« Graphique : Marge », ou « Graphique : Cascade » sans titre) : la description que la bibliothèque tire des séries parlerait de la « Base » et des colonnes de calcul.
    const alt = AltText.ofImage(node).text || (model.kind === 'waterfall' ? I18n.t('chart.alt', { name: model.title || I18n.t('chart.make.kind.waterfall') }) : '');
    const options = Object.assign(chartOptionsFromModel(model, tag), { transformation, altText: Object.assign({ id, name: '', title: '' }, alt ? { description: alt } : {}) });
    if (floating) options.floating = floating;
    return new docxCharts.ChartRun(options);
  }
  // La ligne du graphique natif de `node` (une `ChartRun`, de la taille et de la place de l'image : `runOptions` est celui de l'image), ou null : l'image n'est pas un graphique créé, elle est dans un cadre de diapositive
  // (Word ne met pas de graphique dans une zone de texte), la bibliothèque ne se charge pas, ou Word refuserait ses données.
  async function chartRunFrom(node, runOptions, ctx) {
    const model = chartModelOf(node);
    if (!model || node.closest('.pp-free-frame')) return null;
    try {
      await ensureDocxChartsLoaded();
      // Une cascade est marquée de son rang dans `ctx.waterfalls` (finishDocxWaterfalls) ; elle n'y entre qu'une fois sa ChartRun faite.
      const tag = model.kind === 'waterfall' && ctx && ctx.waterfalls ? ctx.waterfalls.length : undefined;
      const run = newChartRun(model, node, runOptions.transformation, runOptions.altText.id, runOptions.floating, tag);
      if (tag !== undefined) ctx.waterfalls.push(model);
      return run;
    } catch (e) {
      console.warn('[DocxExport] graphique natif impossible, l\'image est gardée :', e);
      return null;
    }
  }
  // Pour PowerPoint (js/pptx-export.js) et Excel (js/xlsx-export.js), qui n'ont pas de bibliothèque de graphiques : les PARTIES d'un graphique natif d'Office pour l'image `node`, de `width` x `height` px, tirées d'un .docx
  // que la bibliothèque écrit pour l'occasion (le `c:chartSpace` est le même dans les trois applications) : { chartXml (le texte de word/charts/chartN.xml), externalId (l'identifiant, dans ce texte, de la relation vers le
  // classeur), workbook (l'.xlsx embarqué, des octets), model } ; null quand l'image n'est pas un graphique créé, ou que la bibliothèque ne se charge pas ou refuse les données (l'appelant garde l'image). Le cadre
  // d'une diapositive n'est pas écarté ici, contrairement à `chartRunFrom` : c'est l'appelant, PowerPoint, qui décide de ce qu'il en fait.
  async function chartPartsOf(node, width, height) {
    const model = chartModelOf(node);
    if (!model) return null;
    try {
      await ensureDocxLibLoaded();
      await ensureDocxChartsLoaded();
      await ExportCommon.ensureJsZipLoaded();
      const run = newChartRun(model, node, { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) }, 1);
      const zip = await JSZip.loadAsync(await (await docx.Packer.toBlob(new docx.Document({ sections: [{ children: [new docx.Paragraph({ children: [run] })] }] }))).arrayBuffer());
      const names = Object.keys(zip.files);
      const chartName = names.find(name => /^word\/charts\/chart\d+\.xml$/.test(name));
      const relsName = names.find(name => /^word\/charts\/_rels\/chart\d+\.xml\.rels$/.test(name));
      const workbookName = names.find(name => /^word\/embeddings\/[^/]+\.xlsx$/.test(name));
      if (!chartName || !relsName || !workbookName) return null;
      const chartXml = await zip.file(chartName).async('string');
      const rels = await zip.file(relsName).async('string');
      const externalId = (/<c:externalData[^>]*\sr:id="([^"]+)"/.exec(chartXml) || [])[1];
      if (!externalId || rels.indexOf('Id="' + externalId + '"') < 0) return null;
      const workbook = await zip.file(workbookName).async('uint8array');
      if (model.kind === 'waterfall') return Object.assign(await finishWaterfall(chartXml, workbook, model), { externalId, model });
      return { chartXml, externalId, workbook, model };
    } catch (e) {
      console.warn('[DocxExport] graphique natif impossible, l\'image est gardée :', e);
      return null;
    }
  }

  // Le texte alternatif d'une image (`altText` de docx.js : id, nom, description, titre) - js/alt-text.js. Une image décorative n'a pas de description ; docx.js ne sait pas écrire la marque
  // « décorative » de Word, que finishDocxDecorative pose après coup sur les images dont le titre est DECORATIVE_TITLE (`ctx.decorative` dit qu'il y en a).
  const DECORATIVE_TITLE = 'pp-decorative';
  function imageAltText(node, id, ctx) {
    return altTextOf(AltText.ofImage(node), id, ctx);
  }
  function altTextOf(alt, id, ctx) {
    if (alt.decorative) ctx.decorative = true;
    return { id, name: '', description: alt.text, title: alt.decorative ? DECORATIVE_TITLE : '' };
  }
  // Celui d'un objet de diapositive (un cadre, une forme, un trait : `attrs` de FreeFrame.normalized).
  const frameAltText = (attrs, id, ctx) => altTextOf({ decorative: !!attrs.decorative, text: attrs.decorative ? '' : attrs.alt || '' }, id, ctx);
  async function imageRunsFrom(node, style, ctx) {
    if (node.hasAttribute('data-pdf-skip')) return [];
    // « Sur toutes les pages » (js/page-layer.js) : ancrée dans l'en-tête de chaque page (buildDocxDocument), pas dans le paragraphe qui la porte.
    if (PageLayer.isRepeatedEl(node)) return [];
    const imgData = await docxImageDataFrom(node);
    if (!imgData) return [];
    // docx.js régénère un compteur wp:docPr/id frais (à partir de 1) à chaque ImageRun au lieu d'en partager un pour tout le document (défaut de la
    // bibliothèque) : sans id explicite, deux images prennent id="1", ce que Word refuse d'ouvrir sans signaler un contenu illisible. altText.id
    // donne un id unique par image du document.
    ctx.imageIdCounter += 1;
    const runOptions = { type: imgData.type, data: imgData.data, transformation: { width: imgData.width, height: imgData.height }, altText: imageAltText(node, ctx.imageIdCounter, ctx) };
    const floatingOptions = docxFloatingOptionsFrom(node, ctx.imageIdCounter, ctx);
    if (floatingOptions) runOptions.floating = floatingOptions;
    const imgRun = (await chartRunFrom(node, runOptions, ctx)) || new docx.ImageRun(runOptions);
    markImageRun(imgRun, node, floatingOptions);
    return [imgRun];
  }

  // Ce que paragraphBlockFrom (splitRunsAtFloatedImages ci-dessous) lit sur le run d'une image pour la ranger dans son propre paragraphe Word.
  function markImageRun(imgRun, node, floatingOptions) {
    // Google Docs ne respecte pas relativeFrom="line", d'où le découpage en paragraphes Word plutôt qu'un ancrage à la ligne.
    if (floatingOptions && floatingOptions.__isAlignFloat) imgRun.__docxSplitBefore = true;
    // data-align="center" : pas un flottant (le texte ne contourne rien), mais l'image doit rester centrée : `.editor-image[data-align="center"]`
    // vaut `display:block; margin:auto` dans l'éditeur et la Lecture (css/style.css), et le PDF pose `alignment:'center'` sur le bloc image
    // (js/pdf-export.js:pdfImageFromNode). L'alignement est une propriété de paragraphe en OOXML (w:jc), pas de run : l'image occupe donc son propre
    // <w:p> centré, ce que splitRunsAtFloatedImages fait ci-dessous.
    if (!floatingOptions && node.getAttribute('data-align') === 'center') imgRun.__docxCenterBlock = true;
    // « Bloc » sans alignement (barre de l'image, « Basculer en ligne / bloc ») : seule sur sa ligne, à gauche :
    // `.editor-image-view[data-wrap="block"] { display: block; width: fit-content }` dans l'éditeur, le texte d'avant finit sa ligne et celui d'après
    // repart dessous. Même raison que le centre : l'alignement est une propriété de paragraphe, l'image prend donc son propre <w:p>, aligné à gauche
    // (un paragraphe centré ou justifié ne la déplace pas : un bloc ne suit pas le text-align de son parent).
    if (!floatingOptions && !node.getAttribute('data-align') && node.getAttribute('data-wrap') === 'block') imgRun.__docxBlock = true;
  }

  // Les runs des nœuds sans enfants à parcourir, par classe ou par balise : [test, runs(node, style, ctx)], le premier qui convient ; un nœud qui n'en
  // a aucun descend dans ses enfants (inlineChildrenFrom). Un sommaire, un saut de page et la numérotation des titres n'écrivent rien ici ; une valeur
  // qui porte une case (« ☑, ☐ » d'une liste de valeurs) passe par ses enfants, case par case.
  const LEAF_RUNS = [
    [node => node.classList.contains('page-break-marker') || node.classList.contains('heading-numbering-config') || node.classList.contains('toc-marker'), () => []],
    [node => node.classList.contains('resolved-checkbox'), checkboxRuns],
    [node => node.classList.contains('var-badge') || (node.classList.contains('resolved-var') && !node.querySelector('.resolved-checkbox')) || node.classList.contains('smart-chip'), valueRuns],
    [node => node.classList.contains('page-number-badge'), pageNumberRuns],
    [node => node.classList.contains('footnote-ref-marker'), footnoteRuns],
    [node => node.tagName === 'IMG', imageRunsFrom],
    [node => node.tagName === 'BR', () => [new docx.TextRun({ break: 1 })]],
    [node => node.tagName === 'PRE', codeRuns],
  ];

  // Équivalent de inlineRuns (js/pdf-export.js), en composants docx (TextRun, ImageRun, FootnoteReferenceRun) au lieu de « runs » pdfmake. Asynchrone
  // (une image se télécharge) : le parcours est séquentiel, largement suffisant pour le nombre d'images d'un courrier.
  async function inlineNodesFrom(node, parentStyle, ctx) {
    const style = inheritedRunStyle(node, parentStyle);
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue ? linedTextRuns(node.nodeValue, style, node) : [];
    if (node.nodeType !== Node.ELEMENT_NODE) return [];
    const leaf = LEAF_RUNS.find(([matches]) => matches(node));
    return leaf ? leaf[1](node, style, ctx) : inlineChildrenFrom(node, style, ctx);
  }

  async function inlineChildrenFrom(node, style, ctx) {
    const out = [];
    let sawLineBlock = false;
    for (const child of Array.from(node.childNodes)) {
      // Comme inlineRuns (js/pdf-export.js) : un paragraphe, un titre ou un bloc de code qui en suit un autre dans le même bloc (citation de deux
      // paragraphes, item de liste suivi d'un bloc de code) commence sa propre ligne.
      const isLineBlock = child.nodeType === Node.ELEMENT_NODE && /^(P|DIV|H[1-6]|PRE)$/.test(child.tagName);
      if (isLineBlock && sawLineBlock) out.push(new docx.TextRun({ break: 1 }));
      if (isLineBlock) sawLineBlock = true;
      for (const run of await inlineNodesFrom(child, style, ctx)) out.push(run);
    }
    const linkHref = node.tagName === 'A' ? HtmlSanitize.safeLinkHref(node.getAttribute('href')) : null;
    if (linkHref) return hyperlinkRuns(out, { link: linkHref });
    const target = node.tagName === 'A' ? anchorTargetOf(node) : null;
    return target ? hyperlinkRuns(out, { anchor: target.anchor }) : out;
  }
  // Un lien Word (w:hyperlink) n'enveloppe que du texte : un autre run dans le lien (image, note de bas de page) reste à côté, hors du lien. `target` : { link } pour une
  // adresse, { anchor } pour un signet du document (anchorTargetOf).
  function hyperlinkRuns(runs, target) {
    const out = [];
    let textRuns = [];
    const flush = () => {
      if (textRuns.length) out.push(target.anchor ? new docx.InternalHyperlink({ children: textRuns, anchor: target.anchor }) : new docx.ExternalHyperlink({ children: textRuns, link: target.link }));
      textRuns = [];
    };
    runs.forEach(run => { if (run instanceof docx.TextRun) textRuns.push(run); else { flush(); out.push(run); } });
    flush();
    return out;
  }
  // Comme inlineNodesFrom, mais sans les <ul> ni <ol> directs : une sous-liste produit ses propres paragraphes (listBlocksFrom) au lieu d'être
  // aplatie dans le texte de son <li> parent. Même rôle que inlineRunsExcludingNestedLists, js/pdf-export.js.
  // `only` : les seuls enfants lus (un morceau d'un item ou d'une citation qu'un tableau coupe, voir ExportCommon.segmentsAroundTables).
  async function inlineNodesExcludingNestedLists(node, parentStyle, ctx, only) {
    const style = inheritedRunStyle(node, parentStyle);
    const out = [];
    let sawLineBlock = false;
    for (const child of Array.from(node.childNodes)) {
      if (only && !only.has(child)) continue;
      if (isListElement(child)) continue;
      const isLineBlock = child.nodeType === Node.ELEMENT_NODE && /^(P|DIV|H[1-6]|PRE)$/.test(child.tagName);
      if (isLineBlock && sawLineBlock) out.push(new docx.TextRun({ break: 1 }));
      if (isLineBlock) sawLineBlock = true;
      // Le contenu d'une case à cocher est enveloppé dans un <div> : ses sous-cases y sont, elles n'entrent pas dans le texte de la case.
      const childRuns = isTaskBody(child) ? await inlineNodesExcludingNestedLists(child, style, ctx) : await inlineNodesFrom(child, style, ctx);
      for (const run of childRuns) out.push(run);
    }
    return out;
  }
  const isListElement = node => node.nodeType === Node.ELEMENT_NODE && /^(UL|OL)$/.test(node.tagName);
  // Le <div> qui enveloppe le contenu d'une case à cocher (TipTap : <li><label>…</label><div>texte et sous-cases</div></li>).
  const isTaskBody = node => node.nodeType === Node.ELEMENT_NODE && node.tagName === 'DIV' && !!node.parentElement && node.parentElement.tagName === 'LI'
    && !!node.parentElement.parentElement && node.parentElement.parentElement.getAttribute('data-type') === 'taskList';
  // Les sous-listes d'un morceau d'item (ses enfants) : celles qu'il porte directement et, pour une case à cocher, celles de son <div>.
  const nestedListsIn = nodes => nodes.flatMap(child => (isListElement(child) ? [child] : (isTaskBody(child) ? Array.from(child.children).filter(isListElement) : [])));

  // Numérotation Word native (numbering.xml) : chaque <ul> ou <ol> du document reçoit sa propre référence (jamais partagée, même entre deux listes du
  // même style), un seul niveau (0) suffit alors, l'indentation des niveaux imbriqués étant posée par `depth` (une sous-liste = une autre référence).
  // Cela évite le redémarrage de compteur par « instance » de numbering.xml : chaque référence démarre à 1 (ou à `start`) puisqu'elle n'est jamais
  // réutilisée.
  function orderedLevelFormat(numberStyle) {
    if (numberStyle === 'alpha') return docx.LevelFormat.LOWER_LETTER;
    if (numberStyle === 'roman') return docx.LevelFormat.LOWER_ROMAN;
    if (numberStyle === 'alpha-upper') return docx.LevelFormat.UPPER_LETTER;
    if (numberStyle === 'roman-upper') return docx.LevelFormat.UPPER_ROMAN;
    return docx.LevelFormat.DECIMAL;
  }
  // La police du signe choisi dans « Puce… » (js/bullet-format.js) : les flèches, coches et formes (à partir de U+2190) sont dans Segoe UI Symbol, le tiret et le tiret long dans la police du texte.
  function bulletRunOf(char) { return char.codePointAt(0) >= 0x2190 ? { font: 'Segoe UI Symbol' } : {}; }
  // Le retrait du texte des points d'une liste et l'avance de leur puce ou de leur numéro, en vingtièmes de point. Une liste venue de Word (js/word-layout.js : `data-list-left`, le retrait de SA liste, qui s'ajoute à celui
  // des listes qui la contiennent ; `data-list-hang`, l'avance du signe) garde les siens : un cran de 360 partout les rapprochait du bord (les sous-listes de Word sont à 720 twips de plus). Sinon, le cran de Word.
  function listIndentOf(listEl, depth) {
    if (!listEl.hasAttribute('data-list-left') && !listEl.hasAttribute('data-list-hang')) return { left: INDENT_STEP_TWIP * (depth + 1), hanging: 260 };
    let left = 0;
    for (let el = listEl; el; el = el.parentElement ? el.parentElement.closest('ul, ol') : null) left += parseFloat(el.getAttribute('data-list-left')) || 0;
    const hang = parseFloat(listEl.getAttribute('data-list-hang'));
    return { left: Math.round(left * TWIPS_PER_PT), hanging: Number.isFinite(hang) ? Math.round(hang * TWIPS_PER_PT) : 260 };
  }
  // Le texte du numéro d'une liste numérotée (Word : `w:lvlText`) : « %1. » sauf quand le document dit autre chose (`data-num-text` : « Article %n », « (%n) », « %*. »). Une liste écrite seule par niveau : « %* » (les numéros
  // de toutes les listes qui contiennent celle-ci, séparés par des points) s'écrit avec ceux des points qui portent ses ancêtres, comptés ici, puis le numéro de sa liste (%1).
  function numberTextOf(listEl) {
    const template = WordLayout.boundedNumText(listEl.getAttribute('data-num-text'));
    const m = template && /^(.*?)(%[n*])(.*)$/.exec(template);
    if (!m) return '%1.';
    const counts = [];
    if (m[2] === '%*') {
      for (let li = listEl.parentElement && listEl.parentElement.closest('li'); li; li = li.parentElement && li.parentElement.closest('li')) {
        const parent = li.parentElement;
        const start = parent.tagName === 'OL' ? parseInt(parent.getAttribute('start') || '1', 10) || 1 : 1;
        counts.unshift(start + Array.from(parent.children).filter(c => c.tagName === 'LI').indexOf(li));
      }
    }
    return m[1] + counts.concat('%1').join('.') + m[3].trimEnd();
  }
  function registerListNumbering(listEl, depth, ctx) {
    ctx.numberingCounter += 1;
    const reference = 'list-' + ctx.numberingCounter;
    const indent = listIndentOf(listEl, depth);
    const paragraphStyle = { paragraph: { indent } };
    const chosen = listEl.tagName === 'OL' ? null : BulletFormat.markerOf(listEl);
    const level = listEl.tagName === 'OL'
      ? { level: 0, format: orderedLevelFormat(listEl.getAttribute('data-number-style')), text: numberTextOf(listEl), start: parseInt(listEl.getAttribute('start') || '1', 10) || 1, style: paragraphStyle }
      : { level: 0, format: docx.LevelFormat.BULLET, text: (chosen || BULLET_MARKERS[listEl.getAttribute('data-bullet-style')] || BULLET_MARKERS.disc).trim(), style: chosen ? Object.assign({ run: bulletRunOf(chosen.trim()) }, paragraphStyle) : paragraphStyle };
    ctx.numberingConfigs.push({ reference, levels: [level] });
    return reference;
  }
  // La couleur et la taille de la puce ou du numéro d'un point : celles du début de son texte (js/list-markers.js), comme à l'écran. Word les prend à la marque de fin du paragraphe (`w:pPr/w:rPr`) quand le niveau de
  // numérotation n'en dit pas ; null quand le point n'a aucun réglage (la puce garde alors le corps et la couleur du document).
  function markerRunOf(li) {
    const style = ListMarkers.styleOfElement(li);
    if (!style) return null;
    const run = {};
    if (style.size) run.size = cssHalfPt(style.size, DEFAULT_HALF_PT);
    const color = style.color && cssColorHex(style.color);
    if (color) run.color = color;
    return Object.keys(run).length ? run : null;
  }
  function taskMarkerText(li) { return li.getAttribute('data-checked') === 'true' ? '☑ ' : '☐ '; }
  // Comme taskListRuns, js/pdf-export.js : un item coché barre son texte (en gris), sauf pour les styles 'classic' et 'accentPlain' (case cochée,
  // texte normal).
  function taskItemBaseStyle(li) {
    const checked = li.getAttribute('data-checked') === 'true';
    const style = (li.parentElement && li.parentElement.getAttribute('data-tasklist-style')) || 'accentStrike';
    if (!checked || style === 'classic' || style === 'accentPlain') return { size: DEFAULT_HALF_PT };
    return { size: DEFAULT_HALF_PT, strike: true, color: '667085' };  // le gris de la Lecture (--paper-text-faint, 4,97:1 sur blanc)
  }

  // Une <li> donne un Paragraph (marqueur natif de Word `numbering:` ou, pour une case à cocher, un marqueur littéral suivi de son contenu en ligne,
  // sans les sous-listes) ; une sous-liste directe donne ses propres paragraphes juste après, indentés d'un cran de plus. Aplati dans l'ordre de
  // l'affichage (comme collectCellLines, js/pdf-export.js), sans vraie imbrication Word, inutile ici (voir la numérotation ci-dessus).
  async function listBlocksFrom(listEl, depth, ctx, pageBreakBefore) {
    const items = Array.from(listEl.children).filter(c => c.tagName === 'LI');
    const isTask = listEl.getAttribute('data-type') === 'taskList';
    const numberingRef = isTask ? null : registerListNumbering(listEl, depth, ctx);
    const textIndentTwip = listIndentOf(listEl, depth).left;
    const blocks = [];
    for (const [i, li] of items.entries()) {
      const baseStyle = isTask ? taskItemBaseStyle(li) : { size: DEFAULT_HALF_PT };
      const rtl = isRtlBlock(li);
      const align = blockAlignment(li);
      // Un item qui porte un tableau (le bouton Tableau le pose dans l'item où se trouve le curseur) : le texte d'avant (qui porte la puce), le
      // tableau, le texte d'après qui continue l'item, dans l'ordre ; un item sans tableau est un seul morceau, lu en entier comme avant.
      const segments = ExportCommon.hasTableChild(li) ? ExportCommon.segmentsAroundTables(li) : [{ nodes: Array.from(li.childNodes) }];
      const cut = segments.length > 1;
      let markerDone = false;
      for (const segment of segments) {
        if (segment.table) {
          for (const block of await tableBlocksFrom(segment.table, ctx, false, false, { indentTwip: textIndentTwip })) blocks.push(block);
          continue;
        }
        if (cut && ExportCommon.isBlankSegment(segment)) continue;
        const only = cut ? new Set(segment.nodes) : null;
        const runs = await inlineNodesExcludingNestedLists(li, baseStyle, ctx, only);
        const nested = nestedListsIn(segment.nodes);
        // Après un tableau, un morceau qui ne porte que des sous-listes : pas de ligne vide avant elles (le PDF ne l'écrit pas non plus).
        if (!(markerDone && !runs.length && nested.length)) {
          const opts = {
            alignment: align,
            // after:0 : `.tiptap li` n'a aucune marge propre (seuls ul et ol sont remis à 0, css/editor-v2.css ; li hérite de ce 0). line et lineRule :
            // même interligne que l'éditeur dans un item qui revient à la ligne (LINE_SPACING_240THS) ; le réglage « Paragraphe… » de l'item (spacingOf) : son espace avant
            // au premier morceau de l'item, son espace après au dernier.
            spacing: spacingOf(li, !markerDone, segment === segments[segments.length - 1]),
            pageBreakBefore: !!(pageBreakBefore && depth === 0 && i === 0 && !markerDone),
          };
          if (markerDone) {
            // Le texte d'après un tableau : la suite de l'item, au retrait de son texte, sans puce ni numéro.
            opts.children = runs.length ? runs : [new docx.TextRun('')];
            opts.indent = { left: textIndentTwip };
          } else if (isTask) {
            opts.children = [new docx.TextRun({ text: taskMarkerText(li) })].concat(runs.length ? runs : [new docx.TextRun('')]);
            opts.indent = { left: textIndentTwip };
          } else {
            opts.children = runs.length ? runs : [new docx.TextRun('')];
            opts.numbering = { reference: numberingRef, level: 0 };
            // « Conserver avec le suivant » du premier paragraphe de l'élément (un titre numéroté « Article 1 ») : Word le garde sur la page de ce qui le suit.
            const firstParagraph = textParagraphOf(li);
            if (firstParagraph && firstParagraph.tagName === 'P' && KeepWithNext.isKeptElement(firstParagraph)) opts.keepNext = true;
            // La puce prend la police de la marque du paragraphe (`data-mark-font`, import Word) : sans elle, elle s'écrit dans la police du document (Roboto) et sa ligne, plus haute que celle d'Arial, grandit chaque point.
            const markFontOf = textParagraphOf(li);
            const markFont = markFontOf && markFontOf.getAttribute ? markFontOf.getAttribute('data-mark-font') : null;
            const markerRun = markFont ? Object.assign({ font: markFont }, markerRunOf(li) || {}) : markerRunOf(li);
            if (markerRun) opts.run = markerRun;
          }
          markerDone = true;
          if (rtl) opts.bidirectional = true;
          const tabStops = tabStopsOf(li);
          if (tabStops) opts.tabStops = tabStops;
          blocks.push(new docx.Paragraph(opts));
        }
        for (const sub of nested) for (const block of await listBlocksFrom(sub, depth + 1, ctx)) blocks.push(block);
      }
    }
    return blocks;
  }

  // Plancher de chaque colonne d'une zone à deux colonnes : 10 mm, comme la saisie en mm de js/editor-nodes.js (commitMm) et le plancher CSS de
  // css/editor-v2.css.
  const MIN_ZONE_COLUMN_TWIP = Math.round(10 * PageLayout.MM_TO_TWIP);
  // Largeurs à parts égales, le repli quand rien ne se mesure.
  function equalColumnWidthsTwip(columnCount, availableTwip) { return new Array(columnCount).fill(Math.floor((availableTwip || CONTENT_WIDTH_TWIP) / columnCount)); }
  // Table réelle du document (pas l'émulation à deux colonnes, twoColumnsBlockFrom). Largeurs mesurées sur le rendu réel (comme le PDF), plus la
  // marge de cellule par défaut de Word (2 × 108 twips, jamais comprise dans une mesure de contenu) pour que la largeur totale demandée à Word colle
  // à la mesure.
  const WORD_DEFAULT_CELL_MARGIN_TWIP = 216;
  // Fond d'une cellule : celui de son style en ligne, comme le PDF (le fond calculé suivrait le thème sombre de l'éditeur). Pas de fond, ou
  // transparent : pas de <w:shd>.
  // Un fond à motif (js/cell-pattern.js) : la trame de Word la plus proche (`w:val`), l'encre en `w:color`, le fond de la case (à défaut blanc) en `w:fill`.
  function cellShadingFrom(cell) {
    const fill = cell.style.backgroundColor && cssColorHex(cell.style.backgroundColor);
    const pattern = CellPattern.parse(cell);
    const shading = pattern && CellPattern.word(pattern.kind);
    if (shading) return { type: shading, fill: fill || 'FFFFFF', color: pattern.ink.slice(1).toUpperCase() };
    return fill ? { type: docx.ShadingType.CLEAR, fill, color: 'auto' } : undefined;
  }
  // `keepWithCaption` : une légende suit le tableau (js/caption.js, « Rester ensemble » : jamais seule en haut de la page suivante). Word garde une
  // ligne avec le paragraphe qui la suit quand les paragraphes de ses cases portent « Conserver avec le suivant » : les lignes du dernier groupe d'un
  // tableau qui se coupe entre deux lignes (js/table-page-cut.js), toutes les lignes sinon, comme l'éditeur et le PDF qui passent alors le tableau
  // entier. Word laisse tomber le lien quand la suite dépasse une page.
  //
  // Les lignes qu'une case fusionnée sur plusieurs lignes lie (TablePageCut.unitsOf) ne se séparent pas non plus : toutes sauf la dernière de chaque
  // groupe gardent leurs paragraphes avec le suivant, y compris la case de continuation que docx.js écrit dans les lignes recouvertes. Word laisse
  // tomber le lien d'un groupe plus haut que la page.
  //
  // Un saut de page avant une ligne (`data-page-break-before`, js/grid-editor.js) : Word n'en a pas pour une ligne, seul un paragraphe ouvre une page.
  // Un tableau du premier niveau est donc rendu en morceaux, un par tranche (ExportCommon.gridRowSegments : jamais au milieu d'une case fusionnée),
  // chacun une table à part que sépare le paragraphe d'un point qui ouvre la page (`pageBreakCarrier`, qui empêche aussi Word de recoller deux tables
  // qui se touchent). Les lignes de titres reviennent en haut de chaque morceau, comme sur les pages où une table se poursuit (`tblHeader`). Dans une
  // case, une colonne ou une zone d'en-tête, une page ne peut pas s'ouvrir : le tableau reste d'une pièce, la marque sans effet. Rend la liste des blocs
  // (une table, ou des tables et leurs paragraphes de saut) ; vide si le tableau n'a aucune ligne.
  //
  // `indentTwip` : le retrait d'un tableau posé dans un item de liste ou une citation (au retrait du texte de l'item ou de la citation), pris sur la
  // largeur de la page.
  // L'espace avant et après un tableau venu de Word (`data-margin-before`, `data-margin-after`, en points : js/word-layout.js ; c'est le cadre d'un paragraphe à filet, dont l'espace est HORS du cadre) : un tableau de Word n'a pas
  // d'espace propre, il le prend à un paragraphe vide de la hauteur voulue (ligne exacte), avant ou après lui. Sans ce paragraphe, le tableau remontait de cet espace et tout le document avec lui.
  async function tableBlocksFrom(tableEl, ctx, keepWithCaption, atTopLevel, options) {
    const blocks = await tableBlocksOnly(tableEl, ctx, keepWithCaption, atTopLevel, options);
    const spaceTwip = side => { const pt = parseFloat(tableEl.getAttribute('data-margin-' + side)); return pt > 0 ? Math.round(pt * TWIPS_PER_PT) : 0; };
    // Le paragraphe d'après garde le suivant quand le cadre le fait (un titre à filet) : sans cela le lien tombait sur lui et le titre restait seul en bas de page.
    const spacer = (line, keepNext) => new docx.Paragraph({ children: [], spacing: { before: 0, after: 0, line, lineRule: 'exact' }, keepNext: !!keepNext });
    const before = spaceTwip('before');
    const after = spaceTwip('after');
    if (blocks.length && before) blocks.unshift(spacer(before, KeepWithNext.isKeptElement(tableEl)));
    if (blocks.length && after) blocks.push(spacer(after, KeepWithNext.isKeptElement(tableEl)));
    return blocks;
  }
  async function tableBlocksOnly(tableEl, ctx, keepWithCaption, atTopLevel, { indentTwip = 0 } = {}) {
    const rows = ExportCommon.tableRows(tableEl);
    if (!rows.length) return [];
    const { keptRows, joinedRows } = rowsKeptWithNext(tableEl, rows, keepWithCaption || KeepWithNext.isKeptElement(tableEl));
    const columnCount = ExportCommon.cellsOf(rows[0]).reduce((sum, c) => sum + ExportCommon.spanOf(c, 'colspan'), 0) || 1;
    // Un tableau d'une colonne de zone à deux colonnes se règle sur le texte de sa colonne, plus étroit que la page.
    const columnPx = ExportCommon.zoneColumnWidthPx(tableEl);
    // La place d'un tableau plus étroit que le texte (`data-table-align`, `data-table-indent`, js/word-layout.js) : centré ou à droite (`w:jc`), ou retiré de la marge de gauche (`w:tblInd`).
    const alignment = ({ center: docx.AlignmentType.CENTER, right: docx.AlignmentType.RIGHT })[tableEl.getAttribute('data-table-align')] || null;
    // Négatif pour le cadre d'un paragraphe de Word (traits hors de la marge) : le tableau commence à gauche de la marge et la dépasse d'autant à droite, sa largeur utile en gagne le double.
    const ownIndentTwip = !alignment && parseFloat(tableEl.getAttribute('data-table-indent')) ? Math.round(parseFloat(tableEl.getAttribute('data-table-indent')) * PX_TO_TWIP) : 0;
    indentTwip += ownIndentTwip;
    const availableTwip = (columnPx > 0 ? Math.min(CONTENT_WIDTH_TWIP, Math.round(columnPx * PX_TO_TWIP)) : CONTENT_WIDTH_TWIP) - indentTwip + (ownIndentTwip < 0 ? -ownIndentTwip : 0);
    // Les marges des cases du tableau (js/cell-padding.js), celles de son niveau - « Normal » compris : 4 px en haut et en bas, 6 px sur les côtés, comme l'éditeur et le PDF (`w:tblCellMar`) -, et la largeur des
    // colonnes compte leur somme à la place des 216 twips de Word : le contenu mesuré garde sa largeur.
    const cellMargins = CellPadding.wordMargins(tableEl);
    const marginTwip = CellPadding.wordSideTwip(tableEl);
    const colWidthsTwip = closeSmallGap(tableColumnWidthsTwip(tableEl, columnCount, availableTwip, marginTwip), CellPadding.levelOf(tableEl) !== CellPadding.NORMAL ? availableTwip : 0);
    // Les lignes de titres (cases <th> en tête) : Word les reprend en haut de chaque page où le tableau se poursuit (`tblHeader`), comme le PDF.
    const headerRowCount = ExportCommon.headerRowCount(rows);
    // Où chaque case commence dans la grille du tableau : une case fusionnée sur plusieurs lignes tient sa place dans les lignes d'après, dont les
    // cases se décalent d'autant (Word n'écrit que les cases de continuation). Sans cela, la case suivante prenait la largeur d'une autre colonne.
    const placement = new Map(ExportCommon.placeCells(rows).placed.map(placed => [placed.el, placed]));
    // Les bords réglés avec la barre de la case (js/table-borders.js) et le quadrillage masqué : null pour un tableau que personne n'a réglé, qui garde
    // les traits de départ de Word.
    const borderSides = ExportCommon.cellBorderSides(tableEl);
    const rowFrom = (tr, isHeader) => wordRowFrom(tr, { ctx, placement, colWidthsTwip, marginTwip, columnCount, keepNext: keptRows.has(tr) || joinedRows.has(tr), borderSides, isHeader });
    const tableRows = [];
    for (const tr of rows) tableRows.push(await rowFrom(tr, tableRows.length < headerRowCount));
    // columnWidths pilote le <w:tblGrid>, la déclaration des colonnes : sans lui docx.js retombe sur son défaut (100 twips par colonne), incohérent
    // avec les largeurs posées sur chaque TableCell.width. Un <w:tblGrid> qui ne correspond pas aux tcW est un tableau non conforme, que Word peut
    // signaler comme contenu à réparer. Avec des bords réglés, chaque case porte ses quatre traits : ceux du tableau, en dessous, sont coupés pour
    // qu'aucun trait de départ ne reste là où la personne n'en veut pas.
    const tableOf = (pieceRows, pieceSources) => {
      const wordTable = new docx.Table(Object.assign(
        { rows: pieceRows, width: { size: tableWidthTwip(colWidthsTwip, availableTwip), type: docx.WidthType.DXA }, columnWidths: colWidthsTwip },
        indentTwip ? { indent: { size: indentTwip, type: docx.WidthType.DXA } } : {},
        alignment ? { alignment } : {},
        borderSides ? { borders: NO_BORDERS } : {},
        cellMargins ? { margins: { marginUnitType: docx.WidthType.DXA, top: cellMargins.top, bottom: cellMargins.bottom, left: cellMargins.left, right: cellMargins.right } } : {},
      ));
      keepContinuationCellsWithNext(pieceRows, pieceSources, joinedRows, keptRows);
      return wordTable;
    };
    const segments = atTopLevel ? ExportCommon.gridRowSegments(rows) : [[0, rows.length]];
    if (segments.length < 2) return [tableOf(tableRows, rows)];
    const blocks = [];
    for (const [index, [from, to]] of segments.entries()) {
      if (index === 0) { blocks.push(tableOf(tableRows.slice(0, to), rows.slice(0, to))); continue; }
      // Les lignes de titres du tableau, écrites de nouveau pour ce morceau (une ligne de Word ne se pose pas dans deux tables) ; jamais celles que
      // le saut ne laisse pas derrière lui (un saut posé entre deux lignes de titres).
      const titleSources = rows.slice(0, Math.min(headerRowCount, from));
      const titles = [];
      for (const tr of titleSources) titles.push(await rowFrom(tr, true));
      blocks.push(pageBreakCarrier(), tableOf(titles.concat(tableRows.slice(from, to)), titleSources.concat(rows.slice(from, to))));
    }
    return blocks;
  }

  // Les lignes gardées avec la suivante : `keptRows` (la dernière ligne ou le dernier groupe de lignes quand une légende suit le tableau),
  // `joinedRows` (toutes sauf la dernière de chaque groupe de lignes qu'une case fusionnée lie).
  function rowsKeptWithNext(tableEl, rows, keepWithCaption) {
    const cutRows = TablePageCut.rowsOf(tableEl);
    const units = cutRows && cutRows.length === rows.length ? TablePageCut.unitsOf(cutRows) : null;
    const keptRows = new Set(keepWithCaption ? (units ? rows.slice(units[units.length - 1].from) : rows) : []);
    const joinedRows = new Set();
    (units || []).forEach((unit) => { for (let r = unit.from; r < unit.to - 1; r += 1) joinedRows.add(rows[r]); });
    return { keptRows, joinedRows };
  }

  // Largeurs à parts égales quand le tableau n'est pas attaché au document (zone d'en-tête ou de pied, hors du périmètre de la mesure :
  // buildDocxDocument) : aucun rendu à mesurer. Un tableau plus large que la page (`availableTwip`) y est ramené, comme dans le PDF : sans cela la
  // grille et les cases gardaient les largeurs de l'éditeur (1 200 px sur une page de 719) alors que le tableau ne se déclare que de la largeur de la page.
  function tableColumnWidthsTwip(tableEl, columnCount, availableTwip, marginTwip = WORD_DEFAULT_CELL_MARGIN_TWIP) {
    const measuredPx = tableEl.isConnected ? ExportCommon.measuredColumnWidthsPx(tableEl, columnCount) : null;
    if (!(measuredPx && measuredPx.every(w => w > 0))) return equalColumnWidthsTwip(columnCount, availableTwip);
    return fitColumnsTwip(measuredPx.map(px => Math.max(200, Math.round(px * PX_TO_TWIP) + marginTwip)), availableTwip, marginTwip);
  }

  // Un tableau aux marges réglées (js/cell-padding.js) dont les colonnes, marges comprises, tombent à moins de 2 % sous la largeur de la page : la page entière, comme `tableWidthTwip` le déclare au tableau - le reste va à
  // la colonne la plus large, pour que la grille et la largeur du tableau disent la même chose. Rien pour un tableau normal (`availableTwip` à 0), qui garde ses largeurs d'avant.
  function closeSmallGap(colWidthsTwip, availableTwip) {
    const total = colWidthsTwip.reduce((sum, w) => sum + w, 0);
    if (!availableTwip || total >= availableTwip || total < availableTwip * NARROW_TABLE_RATIO) return colWidthsTwip;
    // Chaque colonne en prend sa part (au prorata de sa largeur) : l'éditeur arrondit chaque colonne au pixel (3 colonnes de 3024 twips = 201,6 px reviennent à 201 px), et donner tout le reste à la plus large la rendait
    // 27 twips plus large que les autres : une ligne de plus ou de moins dans ses cases, des coupures de page ailleurs que dans le fichier d'origine. Le reste de l'arrondi va à la plus large.
    const widest = colWidthsTwip.indexOf(Math.max(...colWidthsTwip));
    const scaled = colWidthsTwip.map(w => Math.round(w * availableTwip / total));
    scaled[widest] += availableTwip - scaled.reduce((sum, w) => sum + w, 0);
    return scaled;
  }

  // Le plancher du contenu d'une colonne, celui du PDF (12 pt).
  const MIN_COLUMN_CONTENT_TWIP = 240;
  // Les colonnes (marge de cellule de Word comprise) sur la largeur disponible : telles quelles si elles y tiennent, sinon le contenu de chacune est
  // ramené au prorata (la marge de cellule de Word est fixe) par le calcul du PDF. Le reste de l'arrondi va à la colonne la plus large : la grille
  // retombe exactement sur la largeur annoncée au tableau.
  function fitColumnsTwip(colWidthsTwip, availableTwip, marginTwip = WORD_DEFAULT_CELL_MARGIN_TWIP) {
    const total = colWidthsTwip.reduce((sum, w) => sum + w, 0);
    if (total <= availableTwip) return colWidthsTwip;
    const margins = colWidthsTwip.length * marginTwip;
    const usable = Math.max(MIN_COLUMN_CONTENT_TWIP * colWidthsTwip.length, availableTwip - margins);
    const fitted = ExportCommon.fitColumnWidths(colWidthsTwip.map(w => w - marginTwip), usable, MIN_COLUMN_CONTENT_TWIP).map(w => Math.round(w) + marginTwip);
    const drift = Math.min(total, availableTwip) - fitted.reduce((sum, w) => sum + w, 0);
    if (usable === availableTwip - margins && drift) fitted[fitted.indexOf(Math.max(...fitted))] += drift;
    return fitted;
  }

  // Un tableau plus étroit que la page (colonnes réglées en les tirant) garde sa largeur : Word étire sinon les colonnes jusqu'à la largeur demandée
  // au tableau, alors que l'éditeur, la Lecture et le PDF le gardent étroit. En dessous de 2 % d'écart, la page entière : la mesure des colonnes n'est
  // pas exacte à ce point près, et un tableau de la largeur du texte doit rester celui de la page.
  const NARROW_TABLE_RATIO = 0.98;
  function tableWidthTwip(colWidthsTwip, availableTwip) {
    const columnsTwip = colWidthsTwip.reduce((sum, w) => sum + w, 0);
    return columnsTwip < availableTwip * NARROW_TABLE_RATIO ? columnsTwip : availableTwip;
  }

  async function wordRowFrom(tr, t) {
    const cells = [];
    for (const cell of ExportCommon.cellsOf(tr)) cells.push(await wordCellFrom(cell, t));
    // cantSplit : une ligne ne se coupe pas entre deux pages, elle passe en entier à la suivante (comme dans l'éditeur, la Lecture et le PDF :
    // js/table-page-cut.js). Word la coupe quand même si elle est plus haute que la page. Un document venu de Word (mise en page « comme Word ») coupe ses lignes entre deux lignes de texte
    // comme Word : seules celles qui portaient `w:cantSplit` (`data-cant-split`) ne se coupent pas.
    // Hauteur réglée (`data-row-height`, en px) : un minimum (`atLeast`), comme l'éditeur et le PDF, où une ligne que son texte agrandit grandit.
    const heightPx = ExportCommon.rowHeightPx(tr);
    const cantSplit = wordDistancesTwip ? tr.getAttribute('data-cant-split') === 'true' : true;
    return new docx.TableRow(Object.assign(
      { children: cells },
      cantSplit ? { cantSplit: true } : {},
      t.isHeader ? { tableHeader: true } : {},
      heightPx ? { height: { value: Math.round(heightPx * PX_TO_TWIP), rule: docx.HeightRule.ATLEAST } } : {},
    ));
  }

  // Le trait de départ de Word, celui d'un tableau que personne n'a réglé (docx.js : simple, 0,5 pt, couleur automatique).
  const DEFAULT_WORD_BORDER = { style: 'single', size: 4, color: 'auto' };
  // Un bord tel que `ExportCommon.cellBorderSides` le rend : null = le trait de départ, 'none' = rien, '#rrggbb' = un trait fin de cette couleur.
  function wordBorderFrom(value) {
    if (value === TableBorders.NONE) return NO_BORDER;
    if (!value) return DEFAULT_WORD_BORDER;
    return { style: 'single', size: 4, color: value.slice(1).toUpperCase() };
  }

  async function wordCellFrom(cell, t) {
    const { col, colspan: span, rowspan: rowSpan } = t.placement.get(cell);
    const width = t.colWidthsTwip.slice(col, col + span).reduce((a, b) => a + b, 0) || Math.floor(CONTENT_WIDTH_TWIP / t.columnCount);
    const children = await blocksFromContainer(cell, t.ctx, false, Math.max(200, width - (t.marginTwip || WORD_DEFAULT_CELL_MARGIN_TWIP)), t.keepNext);
    // Bords et alignement vertical réglés : seulement quand la case en porte (une case sans réglage garde ce que Word fait d'un tableau ordinaire).
    // Les deux cases d'un trait qu'elles se partagent disent la même chose (js/table-borders.js), donc Word n'a aucun conflit de bords à trancher ;
    // docx.js reporte les bords d'une case fusionnée sur ses cases de continuation.
    const sides = t.borderSides && t.borderSides.get(cell);
    const valign = ExportCommon.cellVerticalAlign(cell);
    const wordValign = { top: docx.VerticalAlign.TOP, middle: docx.VerticalAlign.CENTER, bottom: docx.VerticalAlign.BOTTOM };
    return new docx.TableCell({
      children: children.length ? children : [new docx.Paragraph('')],
      width: { size: width, type: docx.WidthType.DXA },
      columnSpan: span > 1 ? span : undefined,
      rowSpan: rowSpan > 1 ? rowSpan : undefined,
      shading: cellShadingFrom(cell),
      borders: sides ? { top: wordBorderFrom(sides.top), right: wordBorderFrom(sides.right), bottom: wordBorderFrom(sides.bottom), left: wordBorderFrom(sides.left) } : undefined,
      verticalAlign: valign ? wordValign[valign] : undefined,
    });
  }

  // La case de continuation d'une case fusionnée (docx.js la crée dans la ligne recouverte, sans contenu) : un paragraphe vide qui garde, lui aussi,
  // avec le suivant. Word ne tient la ligne avec la suivante que si les paragraphes de toutes ses cases le demandent.
  function keepContinuationCellsWithNext(tableRows, rows, joinedRows, keptRows) {
    tableRows.forEach((tableRow, i) => {
      if (!joinedRows.has(rows[i]) && !keptRows.has(rows[i])) return;
      tableRow.cells.forEach((tableCell) => {
        if (!tableCell.options || tableCell.options.verticalMerge !== docx.VerticalMergeType.CONTINUE) return;
        // docx 9.15.1 met déjà un paragraphe (sans keepNext) dans la case de continuation : on le retire, puis on pose celui qui garde avec le suivant.
        if (Array.isArray(tableCell.root)) tableCell.root = tableCell.root.filter(child => !(child instanceof docx.Paragraph));
        tableCell.addChildElement(new docx.Paragraph({ keepNext: true }));
      });
    });
  }

  const NO_BORDER = { style: 'none', size: 0, color: 'FFFFFF' };
  const NO_BORDERS = { top: NO_BORDER, bottom: NO_BORDER, left: NO_BORDER, right: NO_BORDER, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER };
  // Émulation par un tableau sans bordure d'une ligne et deux cellules (le « table trick » des générateurs DOCX) : Word n'a pas de colonnes locales à
  // un bloc, seulement des colonnes de section. Largeurs lues dans --layout-left (variable CSS posée par TipTap, js/editor-nodes.js), pas mesurées :
  // il n'y a pas de mise en page hors du navigateur. --layout-left-mm, posé seulement quand la colonne a été réglée en mm
  // (js/editor-nodes.js:renderHTML), prime sur le pourcentage : conversion directe, sans repasser par un pourcentage arrondi.
  async function twoColumnsBlockFrom(zoneEl, ctx) {
    const cols = Array.from(zoneEl.querySelectorAll(':scope > .two-columns-column'));
    if (cols.length !== 2) return [];
    const leftMm = parseFloat(zoneEl.style.getPropertyValue('--layout-left-mm'));
    let leftTwip;
    if (Number.isFinite(leftMm)) {
      leftTwip = Math.round(leftMm * PageLayout.MM_TO_TWIP);
    } else {
      const leftPercent = parseFloat(zoneEl.style.getPropertyValue('--layout-left')) || 50;
      leftTwip = Math.round(CONTENT_WIDTH_TWIP * leftPercent / 100);
    }
    // Colonne séparatrice, vide et sans bordure, à la largeur exacte de la gouttière CSS (PageLayout.COLUMN_GAP_PX). Sans elle, la colonne droite
    // récupérait toute la place restante : le Word rendait 90 mm là où l'éditeur et le PDF en rendent 85,8, et les deux colonnes se touchaient.
    // Une zone venue d'une section à colonnes de Word (`data-zone-gap`, js/docx-import.js) n'a ni marge, ni remplissage, ni bordure (css/editor-v2.css) et garde l'intervalle de la section : le fichier d'origine disait
    // 5 103 + 283 + 5 103 twips, l'export 5 103 + 240 + 5 145 avec 5 px de marge de chaque côté du texte, une colonne gauche 10 px trop étroite : « Socio-Economiques » passait à la ligne.
    const fromWord = Number.isFinite(parseFloat(zoneEl.getAttribute('data-zone-gap')));
    const gapTwip = Math.round((fromWord ? parseFloat(zoneEl.getAttribute('data-zone-gap')) : PageLayout.COLUMN_GAP_PX) * PX_TO_TWIP);
    // Une largeur en mm réglée pour une page plus large (paysage, marges plus petites) peut dépasser la page d'aujourd'hui : la colonne droite
    // devenait négative et docx.js refusait l'export entier (« Invalid value '-793' ... Must be a positive integer »). Même plancher que l'écran
    // (css/editor-v2.css) : chaque colonne garde au moins 10 mm.
    const minTwip = Math.min(MIN_ZONE_COLUMN_TWIP, Math.floor((CONTENT_WIDTH_TWIP - gapTwip) / 2));
    leftTwip = Math.max(minTwip, Math.min(CONTENT_WIDTH_TWIP - gapTwip - minTwip, leftTwip));
    const rightTwip = CONTENT_WIDTH_TWIP - leftTwip - gapTwip;
    const widths = [leftTwip, gapTwip, rightTwip];
    const cells = [];
    // Le texte d'une colonne de l'éditeur est à 5 px du bord de sa boîte (4 px de remplissage et 1 px de bordure : ExportCommon.ZONE_PX) : la case a les mêmes marges (la largeur annoncée est celle de la boîte,
    // le chiffre en mm choisi par la personne) et son texte la largeur du texte de l'éditeur, 10 px de moins : sans cela le Word coupait les lignes ailleurs.
    const insetTwip = fromWord ? 0 : Math.round(ExportCommon.ZONE_PX.inset * PX_TO_TWIP);
    for (let i = 0; i < 2; i += 1) {
      const boxTwip = i === 0 ? leftTwip : rightTwip;
      const children = await blocksFromContainer(cols[i], ctx, false, Math.max(200, boxTwip - 2 * insetTwip));
      const cell = new docx.TableCell({
        children: children.length ? children : [new docx.Paragraph('')],
        width: { size: boxTwip, type: docx.WidthType.DXA },
        borders: NO_BORDERS,
        // Word applique sinon ses marges de cellule par défaut (108 twips de chaque côté) : la largeur annoncée ne serait pas celle du texte.
        margins: { top: insetTwip, bottom: insetTwip, left: insetTwip, right: insetTwip },
      });
      cells.push(cell);
      if (i === 0) cells.push(new docx.TableCell({ children: [new docx.Paragraph('')], width: { size: gapTwip, type: docx.WidthType.DXA }, borders: NO_BORDERS, margins: { top: 0, bottom: 0, left: 0, right: 0 } }));
    }
    // Comme tableBlocksFrom : un columnWidths explicite pour que <w:tblGrid> corresponde aux largeurs des cellules.
    const table = new docx.Table({ rows: [new docx.TableRow({ children: cells })], width: { size: CONTENT_WIDTH_TWIP, type: docx.WidthType.DXA }, borders: NO_BORDERS, columnWidths: widths });
    // La zone a aussi sa marge de 6 px au-dessus et au-dessous (css/editor-v2.css) : un paragraphe de cette hauteur avant et après (un tableau n'a pas d'espace avant, et sans paragraphe entre eux Word fusionne
    // deux tableaux qui se suivent), comme l'encadré.
    const spacer = () => new docx.Paragraph({ children: [], spacing: { before: 0, after: 0, line: Math.round(ExportCommon.ZONE_PX.marginY * PX_TO_TWIP), lineRule: 'exact' } });
    return fromWord ? [table] : [spacer(), table, spacer()];
  }

  // Encadré (js/callout.js) : un tableau Word d'une ligne et deux cellules, l'icône (un PNG tracé d'après les mêmes dessins que le CSS) à gauche, les
  // blocs de l'encadré à droite, avec le fond teinté sur toute la ligne et, pour seul filet, une barre épaisse de la couleur d'accent à gauche. Mêmes
  // mesures que css/callout.css (ExportCommon.calloutMetricsPx). Un paragraphe de la hauteur de la marge (`margin: 6px 0`) avant et après : sans
  // paragraphe entre eux Word fusionne deux tableaux qui se suivent, et une cellule ne peut pas finir par un tableau. `widthTwip` : la largeur de la
  // colonne ou de la cellule qui contient l'encadré, la page entière pour le corps du document.
  function dataUrlBytes(dataUrl) {
    const bin = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  async function calloutBlocksFrom(node, ctx, widthTwip, pageBreakBefore) {
    const m = ExportCommon.calloutMetricsPx(node);
    const color = Callout.colorOf(node.getAttribute('data-color'));
    const iconKey = node.getAttribute('data-icon');
    const hex = css => css.replace('#', '').toUpperCase();
    const totalTwip = widthTwip || CONTENT_WIDTH_TWIP;
    const leftTwip = Math.round(m.padLeftPx * PX_TO_TWIP);
    const rightTwip = Math.max(400, totalTwip - leftTwip);
    const marginTwip = px => Math.round(px * PX_TO_TWIP);
    const iconPx = Math.round(m.iconSizePx);
    ctx.imageIdCounter += 1;
    const icon = new docx.ImageRun({
      type: 'png', data: dataUrlBytes(Callout.iconPng(iconKey, color.accent, 96)), transformation: { width: iconPx, height: iconPx },
      altText: { id: ctx.imageIdCounter, name: '', description: I18n.t('callout.icon.' + iconKey), title: '' },
    });
    const shading = { type: docx.ShadingType.CLEAR, fill: hex(color.tint), color: 'auto' };
    // La barre : huitièmes de point (24 = 3pt = les 4px du CSS).
    const bar = { style: 'single', size: Math.max(2, Math.round(m.barPx * 0.75 * 8)), color: hex(color.accent), space: 0 };
    const iconCell = new docx.TableCell({
      children: [new docx.Paragraph({ children: [icon], spacing: { before: marginTwip(Math.max(0, m.iconTopPx - m.padTopPx)), after: 0 } })],
      width: { size: leftTwip, type: docx.WidthType.DXA },
      shading,
      borders: { top: NO_BORDER, bottom: NO_BORDER, right: NO_BORDER, left: bar },
      margins: { top: marginTwip(m.padTopPx), bottom: marginTwip(m.padBottomPx), left: marginTwip(m.iconLeftPx), right: 0 },
    });
    let children = await blocksFromContainer(node, ctx, false, Math.max(200, rightTwip - marginTwip(m.padRightPx)));
    if (!children.length || children[children.length - 1] instanceof docx.Table) children = children.concat([new docx.Paragraph('')]);
    const textCell = new docx.TableCell({
      children,
      width: { size: rightTwip, type: docx.WidthType.DXA },
      shading,
      borders: { top: NO_BORDER, bottom: NO_BORDER, right: NO_BORDER, left: NO_BORDER },
      margins: { top: marginTwip(m.padTopPx), bottom: marginTwip(m.padBottomPx), left: 0, right: marginTwip(m.padRightPx) },
    });
    const table = new docx.Table({
      rows: [new docx.TableRow({ children: [iconCell, textCell] })],
      width: { size: totalTwip, type: docx.WidthType.DXA }, borders: NO_BORDERS, columnWidths: [leftTwip, rightTwip], layout: docx.TableLayoutType.FIXED,
    });
    const spacer = breakBefore => new docx.Paragraph({ children: [], spacing: { before: 0, after: 0, line: marginTwip(m.marginTopPx), lineRule: 'exact' }, pageBreakBefore: !!breakBefore });
    return [spacer(pageBreakBefore), table, spacer(false)];
  }

  // Cadre de texte libre (js/free-frame.js) : une zone de texte Word (DrawingML) posée sur la page à ses mesures - des points depuis le coin de la page, que Word compte en EMU, 12 700 le
  // point -, devant le texte et sans habillage (comme à l'écran, où un cadre ne déplace rien). Un paragraphe d'un point de haut l'ancre au début de la diapositive (il porte aussi le saut de page
  // qui l'ouvre) : les cadres qui se suivent partagent le même (`flow.consumed`). La zone a la hauteur que le cadre montre (le texte ne la dépasse pas : le cadre grandit), les marges intérieures
  // de son CSS et le texte mis en page comme celui d'une colonne. Ailleurs qu'au premier niveau (HTML venu d'ailleurs), le texte du cadre reste dans le flux.
  // Une FORME (js/shape-geometry.js) est la même zone avec la forme prédéfinie de Word qui porte son nom (`rect`, `ellipse`, `star5`, `hexagon`...), son fond et son trait : Word centre le trait sur le contour, la
  // forme rentre donc de la moitié de l'épaisseur pour que son encre tienne dans la boîte, comme à l'écran. Le texte d'une forme est centré dans sa boîte, entre les marges par défaut de Word : le
  // rectangle de texte de la forme prédéfinie (celui de l'ellipse, du losange...) fait le reste.
  const FRAME_CONTENT = ':scope > .pp-free-frame-box > .pp-free-frame-content';
  const isFrameNode = node => !!node && node.nodeType === Node.ELEMENT_NODE && node.classList.contains('pp-free-frame');
  const SHAPE_PROPERTIES_ORDER = { 'a:xfrm': 1, 'a:prstGeom': 2, 'a:custGeom': 2, 'a:noFill': 3, 'a:solidFill': 3, 'a:ln': 4 };
  function findXmlComponent(component, rootKey) {
    if (!component || typeof component !== 'object') return null;
    if (component.rootKey === rootKey) return component;
    const children = Array.isArray(component.root) ? component.root : [];
    for (const child of children) {
      const found = findXmlComponent(child, rootKey);
      if (found) return found;
    }
    return null;
  }
  // La bibliothèque écrit toujours `<a:prstGeom prst="rect">` et pose le remplissage après le trait (le schéma veut l'inverse, et un seul remplissage) : on y met la forme voulue et on range
  // les enfants de `wps:spPr` dans l'ordre du schéma. Une version de la bibliothèque dont l'arbre est autre garde le rectangle qu'elle a écrit.
  // `adj` : les réglages d'une forme de la norme (js/shape-presets.js), écrits en `a:gd` (« val 25000 ») quand ils ne sont pas ceux d'origine.
  function presetShapeProperties(run, kind, adj) {
    const properties = findXmlComponent(run, 'wps:spPr');
    if (!properties || !Array.isArray(properties.root)) return;
    const kept = adj ? ShapePresets.adjOf(kind, adj) : {};
    const guides = Object.keys(ShapePresets.adjDefaults(kind)).filter(key => key in kept)
      .map(key => new docx.BuilderElement({ name: 'a:gd', attributes: { name: { key: 'name', value: key }, fmla: { key: 'fmla', value: 'val ' + kept[key] } } }));
    // Une forme libre s'écrit `a:custGeom` (ses chemins et le rectangle de son texte), toute autre `a:prstGeom` (son nom et ses réglages).
    const treeElement = node => new docx.BuilderElement({
      name: node.n,
      attributes: Object.keys(node.a).reduce((all, key) => Object.assign(all, { [key]: { key, value: node.a[key] } }), {}),
      children: node.c.map(treeElement),
    });
    const tree = ShapePresets.customTree(kind);
    const geometry = tree ? treeElement(tree) : new docx.BuilderElement({
      name: 'a:prstGeom',
      attributes: { prst: { key: 'prst', value: kind } },
      children: [new docx.BuilderElement({ name: 'a:avLst', children: guides })],
    });
    const rank = child => (child && SHAPE_PROPERTIES_ORDER[child.rootKey]) || 0;
    const others = properties.root.filter(child => !(child && (child.rootKey === 'a:prstGeom' || child.rootKey === 'a:custGeom')));
    const filled = others.some(child => child && child.rootKey === 'a:solidFill');
    properties.root = others.filter(child => !(filled && child && child.rootKey === 'a:noFill')).concat(geometry).sort((a, b) => rank(a) - rank(b));
  }
  const rgbHex = color => String(color).replace('#', '').toUpperCase();
  // La TRANSPARENCE d'un fond ou d'un trait (`tr`, en pour cent) : `<a:alpha val>` dans la couleur de son remplissage, l'opacité en millièmes de pour cent (50 % de transparence : 50000). `parent` est
  // l'élément qui porte le remplissage (`wps:spPr` pour le fond, `a:ln` pour le trait) ; sans transparence, ou sans remplissage, rien n'est écrit.
  function fadeFill(parent, tr) {
    if (!tr || !parent || !Array.isArray(parent.root)) return;
    const fill = parent.root.find(child => child && child.rootKey === 'a:solidFill');
    const color = fill && findXmlComponent(fill, 'a:srgbClr');
    if (color && Array.isArray(color.root)) color.root.push(new docx.BuilderElement({ name: 'a:alpha', attributes: { val: { key: 'val', value: String(Math.round((100 - tr) * 1000)) } } }));
  }
  // Le STYLE du trait (`dash`, `cap`, `cmpd` : js/shape-geometry.js). Le bout et le type composé sont des attributs de `a:ln` (`cap` : `rnd` ou `sq`, le bout plat étant celui de Word sans rien écrire ;
  // `cmpd` : `dbl`, `thinThick`, `thickThin`, `tri`) ; le tiret en est un enfant, qui suit le remplissage du trait et précède les pointes : `a:prstDash val` pour un tiret de PowerPoint, `a:custDash` et ses `a:ds d sp` (en millièmes de pour cent de l'épaisseur) pour une liste.
  // docx 9.15.1 ne prend plus la valeur de Word (`rnd`, `dbl`...) mais le NOM de la constante (`LineCap.ROUND`, `CompoundLine.DOUBLE`) et retire sans erreur ce qu'il ne connaît pas : le bout et le trait composé
  // se perdaient dans le Word depuis le passage de 9.7.1 à 9.15.1.
  const LINE_CAPS = { round: 'ROUND', square: 'SQUARE' };
  const COMPOUND_LINES = { dbl: 'DOUBLE', thinThick: 'THIN_THICK', thickThin: 'THICK_THIN', tri: 'TRI' };
  function dashElementOf(dash) {
    const spec = ShapeGeometry.dashDrawingMl(dash);
    if (!spec) return null;
    if (spec.preset) return new docx.BuilderElement({ name: 'a:prstDash', attributes: { val: { key: 'val', value: spec.preset } } });
    return new docx.BuilderElement({
      name: 'a:custDash',
      children: spec.custom.map(({ d, sp }) => new docx.BuilderElement({ name: 'a:ds', attributes: { d: { key: 'd', value: String(d) }, sp: { key: 'sp', value: String(sp) } } })),
    });
  }
  // Les coins du trait d'une forme de la norme : en onglet, à la limite que l'éditeur dessine (ShapePresets.MITER_LIMIT, en cent-millièmes), après le tiret.
  function miterJoin(outline) {
    if (!outline || !Array.isArray(outline.root)) return;
    const at = outline.root.findIndex(child => child && (child.rootKey === 'a:prstDash' || child.rootKey === 'a:custDash'));
    const fill = outline.root.findIndex(child => child && child.rootKey === 'a:solidFill');
    if (Math.max(at, fill) < 0) return;
    outline.root.splice(Math.max(at, fill) + 1, 0, new docx.BuilderElement({ name: 'a:miter', attributes: { lim: { key: 'lim', value: ShapePresets.MITER_LIMIT * 100000 } } }));
  }
  function dashStroke(outline, attrs) {
    const dash = dashElementOf(attrs.dash);
    const at = dash && outline && Array.isArray(outline.root) ? outline.root.findIndex(child => child && child.rootKey === 'a:solidFill') : -1;
    if (at >= 0) outline.root.splice(at + 1, 0, dash);
  }
  // Une ligne (js/free-frame.js : `freeLine`) : la ligne prédéfinie de Word (`line`, qui va du coin haut gauche au coin bas droit de sa boîte) dans la boîte de ses deux bouts, dont la largeur ou la
  // hauteur peut être nulle, retournée comme le dit `flip` (`flipH`, `flipV`) ; `a:headEnd` est la pointe du début, `a:tailEnd` celle de la fin, de la forme (`type` : triangle, arrow, stealth, diamond, oval) et de la largeur et la
  // longueur (`w`, `len` : sm, med, lg) que l'éditeur dessine. Le trait est centré sur la ligne : la boîte n'est pas rentrée de la moitié de l'épaisseur comme celle d'une forme. Une ligne n'a pas de texte, mais la forme veut un paragraphe.
  const lineEndAttributes = (type, w, len) => ({ type: { key: 'type', value: type }, w: { key: 'w', value: w || 'med' }, len: { key: 'len', value: len || 'med' } });
  // La couche d'un cadre, d'une forme ou d'une ligne : devant le texte (le réglage d'origine, zIndex 1000 et plus comme les images), ou « Derrière le texte » (`behindDoc`) : sous le texte et sous les
  // images derrière lui (zIndex de 2 à 999 contre 1000 et plus), au-dessus du fond de la diapositive et du filigrane (1). Dans l'ordre du document : le dernier est au-dessus.
  const frameLayerOf = (attrs, ctx) => (attrs.layer === FreeFrame.LAYER_BEHIND
    ? { behindDocument: true, zIndex: Math.min(999, 1 + ctx.imageIdCounter) }
    : { behindDocument: false, zIndex: 1000 + ctx.imageIdCounter });
  function lineShapeFrom(attrs, ctx) {
    ctx.imageIdCounter += 1;
    const ptPerPx = PX_TO_TWIP / TWIPS_PER_PT;
    const flip = ShapeGeometry.flipOf(attrs.flip);
    const run = new docx.WpsShapeRun({
      type: 'wps',
      transformation: { width: attrs.w / ptPerPx, height: attrs.h / ptPerPx, flip: { horizontal: flip.includes('h') || undefined, vertical: flip.includes('v') || undefined } },
      altText: frameAltText(attrs, ctx.imageIdCounter, ctx),
      nonVisualProperties: {},
      outline: { type: 'solidFill', solidFillType: 'rgb', value: rgbHex(attrs.line), width: Math.round(FreeFrame.lineWidthOf(attrs) * EMU_PER_PT), cap: LINE_CAPS[attrs.cap], compoundLine: COMPOUND_LINES[attrs.cmpd] },
      children: [new docx.Paragraph('')],
      floating: {
        horizontalPosition: { relative: docx.HorizontalPositionRelativeFrom.PAGE, offset: Math.round(attrs.x * EMU_PER_PT) },
        verticalPosition: { relative: docx.VerticalPositionRelativeFrom.PAGE, offset: Math.round(attrs.y * EMU_PER_PT) },
        wrap: { type: docx.TextWrappingType.NONE },
        allowOverlap: true,
        ...frameLayerOf(attrs, ctx),
      },
    });
    presetShapeProperties(run, ShapeGeometry.LINE);
    const outline = findXmlComponent(run, 'a:ln');
    fadeFill(outline, attrs.lineTr);
    dashStroke(outline, attrs);
    if (outline && Array.isArray(outline.root)) {
      [['a:headEnd', attrs.head, attrs.headW, attrs.headLen], ['a:tailEnd', attrs.tail, attrs.tailW, attrs.tailLen]].filter(([, type]) => type)
        .forEach(([name, type, w, len]) => outline.root.push(new docx.BuilderElement({ name, attributes: lineEndAttributes(type, w, len) })));
    }
    return run;
  }
  // Les colonnes de texte d'un cadre (`numCol` et `spcCol`, en EMU) et son texte tourné (`vert`) : des attributs de `wps:bodyPr` que la bibliothèque n'offre pas. Une version dont l'arbre est autre garde une seule colonne.
  function columnsOfBody(run, attrs) {
    if (!attrs.cols && !attrs.vert) return;
    const body = findXmlComponent(run, 'wps:bodyPr');
    const holder = body && Array.isArray(body.root) ? body.root.find(child => child && !Array.isArray(child.root) && child.root && typeof child.root === 'object') : null;
    if (!holder) return;
    if (attrs.cols) {
      holder.root.numCol = { key: 'numCol', value: String(attrs.cols) };
      holder.root.spcCol = { key: 'spcCol', value: String(Math.round(attrs.colGap * EMU_PER_PT)) };
    }
    // Le texte tourné d'un quart de tour (`vert`, `vert270`).
    if (attrs.vert) holder.root.vert = { key: 'vert', value: attrs.vert };
  }
  async function frameShapeFrom(node, ctx) {
    const content = node.querySelector(FRAME_CONTENT);
    if (!content) return null;
    const attrs = FreeFrame.measuresOf(node);
    if (attrs.shape === ShapeGeometry.LINE) return lineShapeFrom(attrs, ctx);
    // Le fond d'une diapositive (SlideProps.forOutput) : la même forme, de la page entière, mais DERRIÈRE le texte et sous les images en calque, et pas une zone de texte.
    const isBackground = node.hasAttribute(FreeFrame.BACKGROUND_ATTR);
    const { x, y, w, h } = attrs;
    const edgePt = FreeFrame.lineWidthOf(attrs);
    const style = getComputedStyle(content);
    const ptPerPx = PX_TO_TWIP / TWIPS_PER_PT;
    const padPt = side => (parseFloat(style['padding' + side]) || 0) * ptPerPx;
    const blocks = await blocksFromContainer(content, ctx, false, Math.max(200, Math.round((w - padPt('Left') - padPt('Right')) * TWIPS_PER_PT)));
    if (!blocks.length || blocks[blocks.length - 1] instanceof docx.Table) blocks.push(new docx.Paragraph(''));
    const shownPt = FreeFrame.straight(content.parentElement, () => content.parentElement.getBoundingClientRect().height) * ptPerPx;
    const heightPt = Math.max(h, shownPt);
    ctx.imageIdCounter += 1;
    const emu = pt => Math.round(pt * EMU_PER_PT);
    const half = edgePt / 2;
    const margins = attrs.shape ? ShapeGeometry.textInsets('rect', w, h, 0) : ['Top', 'Right', 'Bottom', 'Left'].map(side => Math.max(0, padPt(side) - half));
    // La bulle de PowerPoint a pour boîte son corps, sa queue en dépasse : celle de la boîte du cadre, queue comprise, en est la part `BUBBLE_BODY` de haut (la queue est le reste).
    const bodyPt = attrs.shape === 'wedgeRoundRectCallout' ? heightPt * ShapeGeometry.BUBBLE_BODY : heightPt;
    // Un cadre pivoté (`rot`, en degrés) tourne autour du centre de sa boîte, que Word tient pour celui de sa forme, `xfrm rot` : c'est le centre de la boîte même, sauf pour la bulle, dont la forme
    // n'est que le corps (le centre du corps est plus haut que celui de la boîte, queue comprise) : le corps, qui tourne autour du centre de la boîte à l'écran, est posé là où cette rotation le met.
    const turn = attrs.rot * Math.PI / 180;
    const bodyGap = (bodyPt - heightPt) / 2;
    const turnedX = attrs.rot ? -Math.sin(turn) * bodyGap : 0;
    const turnedY = attrs.rot ? (Math.cos(turn) - 1) * bodyGap : 0;
    // La boîte de la forme de Word, en points depuis le coin de la page : celle du cadre rentrée de la moitié du trait ; celle de sa géométrie pour une forme de la norme (le cylindre, le cœur... ;
    // ou l'une des seize à réglages), que le trait, les pointes des coins ou la queue d'une bulle débordent dans le cadre (ShapeGeometry.presetPlace).
    const place = ShapeGeometry.drawnByPresets(attrs.shape, attrs.adj) ? ShapeGeometry.presetPlace(attrs, heightPt, edgePt)
      : { x: x + half + turnedX, y: y + half + turnedY, w: w - edgePt, h: bodyPt - edgePt };
    const run = new docx.WpsShapeRun({
      type: 'wps',
      // En pixels, non arrondis : la bibliothèque en tire des EMU (9 525 par pixel), le cadre garde ainsi sa taille au point près.
      transformation: { width: Math.max(1, place.w / ptPerPx), height: Math.max(1, place.h / ptPerPx), rotation: attrs.rot || undefined },
      altText: frameAltText(attrs, ctx.imageIdCounter, ctx),
      nonVisualProperties: attrs.shape || isBackground ? {} : { txBox: '1' },
      outline: edgePt ? { type: 'solidFill', solidFillType: 'rgb', value: rgbHex(attrs.line), width: emu(edgePt), cap: LINE_CAPS[attrs.cap], compoundLine: COMPOUND_LINES[attrs.cmpd] } : { type: 'noFill' },
      solidFill: attrs.fill ? { type: 'rgb', value: rgbHex(attrs.fill) } : undefined,
      bodyProperties: { margins: { top: emu(margins[0]), right: emu(margins[1]), bottom: emu(margins[2]), left: emu(margins[3]) }, verticalAnchor: attrs.shape ? docx.VerticalAnchor.CENTER : docx.VerticalAnchor.TOP },
      children: blocks,
      floating: {
        horizontalPosition: { relative: docx.HorizontalPositionRelativeFrom.PAGE, offset: emu(place.x) },
        verticalPosition: { relative: docx.VerticalPositionRelativeFrom.PAGE, offset: emu(place.y) },
        wrap: { type: docx.TextWrappingType.NONE },
        allowOverlap: true,
        ...(isBackground ? { behindDocument: true, zIndex: 1 } : frameLayerOf(attrs, ctx)),
      },
    });
    if (attrs.shape || attrs.fill || edgePt) presetShapeProperties(run, attrs.shape || 'rect', attrs.adj);
    columnsOfBody(run, attrs);
    const properties = findXmlComponent(run, 'wps:spPr');
    fadeFill(properties, attrs.fillTr);
    fadeFill(findXmlComponent(properties, 'a:ln'), attrs.lineTr);
    dashStroke(findXmlComponent(properties, 'a:ln'), attrs);
    if (ShapeGeometry.drawnByPresets(attrs.shape, attrs.adj)) miterJoin(findXmlComponent(properties, 'a:ln'));
    return run;
  }
  async function frameBlocksFrom(node, flow) {
    if (!flow.isTopLevel) {
      const content = node.querySelector(FRAME_CONTENT);
      return content ? blocksFromContainer(content, flow.ctx, false, flow.widthTwip) : [];
    }
    // Avant les formes : le texte d'un objet s'écrit en paragraphes, qui prendraient le signet de la diapositive à la place du paragraphe qui porte l'objet.
    const slideEntry = takeSlideAnchor(flow.ctx);
    const shapes = [];
    for (let frame = node; frame; frame = frame.nextElementSibling) {
      if (frame !== node && !isFrameNode(frame)) break;
      const shape = await frameShapeFrom(frame, flow.ctx);
      if (frame !== node) (flow.consumed = flow.consumed || new Set()).add(frame);
      if (shape) shapes.push(shape);
    }
    if (!shapes.length) return [];
    return [new docx.Paragraph({ children: bookmarksAround([slideEntry], shapes), spacing: { before: 0, after: 0, line: PAGE_BREAK_CARRIER_TWIP, lineRule: 'exact' }, pageBreakBefore: !!flow.pendingPageBreak })];
  }

  function isHeadingTag(tag) { return /^H[1-6]$/.test(tag); }
  // Découpe un tableau de runs en groupes, un groupe = un <w:p>. `w:jc` (l'alignement) et `wp:anchor/verticalPosition` s'appliquent au paragraphe,
  // jamais à un run : une image qui a besoin de son propre alignement ou de son propre point d'ancrage vertical a donc besoin de son propre
  // paragraphe. Trois marqueurs, posés par inlineNodesFrom :
  // - __docxSplitBefore (image habillée à gauche ou à droite) : ouvre un groupe, sans couper en tête (une coupure avant le tout premier run ne
  //   servirait à rien) ; le texte qui suit l'image reste avec elle, c'est lui qui doit l'habiller.
  // - __docxCenterBlock (image centrée) : l'image est seule dans son groupe, centrée ; le texte autour garde son alignement, comme dans l'éditeur où
  //   `display:block` la met sur sa propre ligne.
  // - __docxBlock (image « bloc » sans alignement) : de même, seule dans son groupe, alignée à gauche.
  // Chaque groupe porte `alignment: undefined` (garder celui du paragraphe HTML d'origine) ou une valeur qui le remplace.
  function splitRunsAtFloatedImages(runsArr) {
    const groups = [];
    let current = { runs: [], alignment: undefined };
    const flush = () => { if (current.runs.length) groups.push(current); current = { runs: [], alignment: undefined }; };
    for (const run of runsArr) {
      if (run && run.__docxCenterBlock) { flush(); groups.push({ runs: [run], alignment: docx.AlignmentType.CENTER }); continue; }
      if (run && run.__docxBlock) { flush(); groups.push({ runs: [run], alignment: docx.AlignmentType.LEFT }); continue; }
      if (run && run.__docxSplitBefore && current.runs.length) flush();
      current.runs.push(run);
    }
    // `!groups.length` : un paragraphe vide (<p></p>) n'a aucun run et doit quand même produire son <w:p>, qui fait l'espacement vertical (aucune
    // marge automatique : spacing.after à 0 plus bas).
    if (current.runs.length || !groups.length) groups.push(current);
    return groups;
  }
  // Le retrait du texte d'une citation (et du tableau qu'elle porte).
  const QUOTE_INDENT_TWIP = 400;
  // Le style Word « Citation » (`Quote`, le nom que Word, LibreOffice et l'import lisent comme une citation) : en italique et gris comme `.tiptap blockquote`, avec son retrait et son filet.
  const QUOTE_STYLE_ID = 'Quote';
  const QUOTE_TEXT_HEX = '444444';
  function quoteParagraphStyle() {
    return { id: QUOTE_STYLE_ID, name: 'Quote', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { italics: true, color: QUOTE_TEXT_HEX },
      paragraph: { indent: { left: QUOTE_INDENT_TWIP }, border: { left: { style: 'single', size: 16, color: 'CBD5E1', space: 8 } } } };
  }
  // Un titre du corps vu du sommaire : son niveau, son texte (marqueur compris, celui que le PDF et la Lecture écrivent aussi) et l'ancre du signet caché
  // « _Toc… » posé autour de lui, que visent les liens des entrées du sommaire (Word garde ces signets-là quand il met le sommaire à jour). Seul le corps
  // compte : après lui ctx.headingBlocks est nul (buildDocxDocument), un titre posé dans un en-tête ou un pied n'est pas au sommaire.
  const TOC_ANCHOR_BASE = 100000000;
  function tocEntryFor(node, marker, ctx) {
    if (!ctx.headingBlocks) return null;
    const bookmarkId = ctx.headingBlocks.length + 1;
    const entry = {
      level: parseInt(node.tagName.slice(1), 10),
      text: ((marker || '') + (node.textContent || '')).replace(/\s+/g, ' ').trim(),
      anchor: '_Toc' + (TOC_ANCHOR_BASE + bookmarkId),
      bookmarkId,
    };
    ctx.headingBlocks.push(entry);
    return entry;
  }
  // BookmarkStart et BookmarkEnd posés à la main, jamais `new docx.Bookmark` : docx.js 9.7.1 y créait un compteur par instance, donc le même w:id (1) pour
  // tous les signets du fichier, alors que Word apparie le début et la fin d'un signet par cet id ; les identifiants restent donnés ici, appariés signet par signet.
  const bookmarkedRuns = (entry, runs) => [new docx.BookmarkStart(entry.anchor, entry.bookmarkId)].concat(runs, [new docx.BookmarkEnd(entry.bookmarkId)]);
  const bookmarksAround = (entries, runs) => entries.filter(Boolean).reduce((inner, entry) => bookmarkedRuns(entry, inner), runs);

  // Les signets que la personne a posés (js/anchors.js) : adresse -> { element, anchor, bookmarkId }, relevés avant la construction (un lien qui y mène peut précéder sa
  // cible). `anchor` est le nom du signet Word, que la boîte « Insérer > Signet » de Word montre : l'adresse, réduite à ce que Word accepte (lettres, chiffres et
  // « _ », une lettre en premier, 40 signes au plus, sans distinction de casse) et rendue unique ; `bookmarkId` : le w:id, hors de la suite que prennent les titres du
  // sommaire. Nul hors d'une construction ; un lien dont l'adresse n'y est pas reste du texte.
  const ANCHOR_BOOKMARK_BASE = 200000;
  const WORD_BOOKMARK_MAX = 40;
  let anchorBookmarks = null;
  function anchorBookmarksOf(elements) {
    const taken = new Set();
    const map = new Map();
    Anchors.indexElements(elements).forEach((element, id) => {
      let name = id.replace(/[^A-Za-z0-9_]/g, '_');
      if (!/^[A-Za-z]/.test(name)) name = 'S_' + name;
      name = name.slice(0, WORD_BOOKMARK_MAX);
      let candidate = name;
      for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = name.slice(0, WORD_BOOKMARK_MAX - String(n).length - 1) + '_' + n;
      taken.add(candidate.toLowerCase());
      map.set(id, { element, anchor: candidate, bookmarkId: ANCHOR_BOOKMARK_BASE + map.size + 1 });
    });
    return map;
  }
  // Le signet qu'un paragraphe ou un titre du premier niveau porte (le premier d'un doublon seul : anchorBookmarksOf), ou null.
  function anchorEntryFor(node) {
    const id = anchorBookmarks && node.getAttribute && node.getAttribute(Anchors.ATTR_ID);
    const entry = id ? anchorBookmarks.get(id) : null;
    return entry && entry.element === node ? entry : null;
  }
  // Le signet qu'un lien `<a href="#adresse">` vise, ou null.
  function anchorTargetOf(node) {
    const id = anchorBookmarks ? HtmlSanitize.internalAnchorId(node.getAttribute('href')) : null;
    return id ? anchorBookmarks.get(id) || null : null;
  }
  // Le bloc d'adresse d'une diapositive (SlideProps.forOutput, option `anchors`) : vide, de hauteur nulle, il n'écrit pas de paragraphe. Son signet attend (`ctx.slideAnchor`) le premier paragraphe
  // ou objet de la diapositive, qui l'emporte (takeSlideAnchor), ou la page blanche d'une diapositive vide ; le saut de page suivant l'oublie, il ne passe pas à la diapositive d'après.
  const takeSlideAnchor = (ctx) => {
    const entry = ctx.slideAnchor || null;
    ctx.slideAnchor = null;
    return entry;
  };
  // <p>, <div> et <h1-6> donnent un ou plusieurs Paragraph (splitRunsAtFloatedImages). Titre : le marqueur littéral (« 1) »...), identique à celui du
  // PDF et de la Lecture, posé en texte en plus du style Word « Titre N » (que reprennent le volet de navigation et le sommaire), et un signet caché
  // autour de son texte (tocEntryFor) que visent les liens du sommaire. `pageBreakBefore` doit passer par le constructeur (option native,
  // IParagraphPropertiesOptionsBase) : un Paragraph construit n'est pas modifiable de l'extérieur. `keepNext` : « Conserver avec le suivant »
  // (w:keepNext), pour le bloc que sa légende doit suivre sur la même page (keepsWithCaption) et pour un paragraphe que le réglage « Garder avec le
  // suivant » (js/keep-with-next.js) garde avec le bloc qui le suit.
  async function paragraphBlockFrom(node, ctx, headingMarkers, pageBreakBefore, keepNext, only) {
    const runs = await inlineNodesExcludingNestedLists(node, { size: DEFAULT_HALF_PT }, ctx, only);
    const rtl = isRtlBlock(node);
    const align = blockAlignment(node);
    const isHeading = isHeadingTag(node.tagName);
    const marker = isHeading && headingMarkers && headingMarkers.get(node);
    // Ce marqueur (« 1) », « 2) »...) est une série à part : celle du titre (inheritedRunStyle : gras, sa taille, color:'auto' - sans quoi il hériterait du bleu du style Word « Titre N » - et la mise en forme que
    // le titre porte en ligne, son style de niveau, js/heading-styles.js).
    const children = marker ? [textRun(marker, inheritedRunStyle(node, { size: DEFAULT_HALF_PT }))].concat(runs) : runs;
    const tocEntry = isHeading ? tocEntryFor(node, marker, ctx) : null;
    const anchorEntry = anchorEntryFor(node);
    const slideEntry = takeSlideAnchor(ctx);
    const groups = splitRunsAtFloatedImages(children);
    return groups.map((group, i) => {
      const groupChildren = group.runs;
      const content = groupChildren.length ? groupChildren : [new docx.TextRun('')];
      const opts = {
        // Les signets (celui du sommaire, celui que la personne a posé) n'entourent que le premier paragraphe d'un titre que des images coupent en plusieurs : une ancre =
        // un endroit.
        children: i === 0 ? bookmarksAround([tocEntry, anchorEntry, slideEntry], content) : content,
        alignment: group.alignment !== undefined ? group.alignment : align,
        // after:0 : `.tiptap p` et `h1-6` n'ont aucune marge propre (css/editor-v2.css) ; l'espacement vient des paragraphes vides que la personne
        // insère elle-même, jamais d'une marge automatique - ou du réglage « Paragraphe… » (spacingOf : l'espace avant au premier morceau, l'espace après au
        // dernier). line et lineRule : voir LINE_SPACING_240THS.
        spacing: spacingOf(node, i === 0, i === groups.length - 1),
        pageBreakBefore: !!(i === 0 && pageBreakBefore),
      };
      if (keepNext) opts.keepNext = true;
      if (rtl) opts.bidirectional = true;
      const tabStops = tabStopsOf(node);
      if (tabStops) opts.tabStops = tabStops;
      const indent = indentOf(node, i === 0);
      if (indent) opts.indent = indent;
      // outlineLevel : le niveau de plan que le style Word « Titre N » porte déjà pour Word, mais pas pour LibreOffice, dont la mise à jour du
      // sommaire (menu Outils > Mettre à jour) ne retrouve sinon aucun titre et vide le sommaire.
      if (isHeading) { opts.heading = docx.HeadingLevel[HEADING_LEVEL[node.tagName]]; opts.outlineLevel = parseInt(node.tagName.slice(1), 10) - 1; }
      // La trame de fond d'un titre (WordLayout, `shade` : le titre blanc sur bandeau bleu venu de Word) : la trame du paragraphe, que Word couvre le texte et pas les espaces avant et après.
      if (isHeading && /^[0-9a-f]{6}$/i.test(node.getAttribute('data-shade') || '')) opts.shading = { type: docx.ShadingType.CLEAR, fill: node.getAttribute('data-shade').toUpperCase(), color: 'auto' };
      if (node.tagName === 'BLOCKQUOTE') { opts.style = QUOTE_STYLE_ID; ctx.hasQuote = true; opts.indent = { left: QUOTE_INDENT_TWIP }; opts.border = { left: { style: 'single', size: 16, color: 'CBD5E1', space: 8 } }; }
      return new docx.Paragraph(opts);
    });
  }

  // Bloc de code posé directement dans le document, une cellule, une colonne ou un en-tête : un paragraphe par ligne de code, tous avec les mêmes
  // fond, bordures et retraits, que Word et LibreOffice fusionnent alors en un seul cadre gris sans filet entre deux lignes. Retraits de 7,5 pt (150
  // twips) et filet à 7 pt du texte : le cadre s'aligne sur la marge, le texte est en retrait comme dans l'éditeur. Les espaces de tête sont gardés
  // (docx.js écrit xml:space="preserve"), une ligne vide devient une ligne d'un espace.
  function codeBlockFrom(node, pageBreakBefore) {
    const lines = ExportCommon.codeLinesOf(node);
    const edge = { style: 'single', size: 6, color: CODE_BOX_HEX, space: 7 };
    return lines.map((line, i) => new docx.Paragraph({
      children: [new docx.TextRun({ text: line === '' ? ' ' : line, font: CODE_FONT, size: CODE_HALF_PT, color: CODE_TEXT_HEX })],
      shading: { type: docx.ShadingType.CLEAR, fill: CODE_FILL_HEX },
      border: { top: edge, bottom: edge, left: edge, right: edge },
      indent: { left: 150, right: 150 },
      // 3pt (60 twips) avant et après le bloc = `margin: 4px 0` de `.tiptap pre`, hors du cadre.
      spacing: { before: i === 0 ? 60 : 0, after: i === lines.length - 1 ? 60 : 0, line: CODE_LINE_240THS, lineRule: 'auto' },
      pageBreakBefore: !!(i === 0 && pageBreakBefore),
    }));
  }

  // Le sommaire : un vrai champ TOC de Word (`TOC \o "1-6" \h \z \u`, dans le contrôle de contenu que docx.js lui donne), que Word met à jour (clic droit,
  // « Mettre à jour les champs ») en écrivant lui-même les numéros de page. Les entrées posées ici, une par titre avec un lien vers son signet
  // (tocEntryFor), sont le résultat que montre un lecteur qui ne met pas les champs à jour (aperçu, Google Docs, LibreOffice, Word en mode protégé) : le
  // texte et l'indentation de la liste fixe d'avant, sans numéro de page (seul Word sait le calculer ; un nombre deviné serait faux). Avec des titres le
  // champ est marqué à mettre à jour (`w:dirty`) : Word peut proposer de le faire à l'ouverture (pas essayé dans Word lui-même), et Oui donne les numéros
  // de page. Sans titre il n'y a rien à mettre à jour : la phrase « aucun titre » reste et Word ne demande rien. Le titre est un paragraphe à part, hors
  // du champ (une mise à jour ne l'efface pas) et sans style de titre (il ne se liste pas lui-même).
  // `options` : les réglages du sommaire (js/toc-options.js). Les niveaux listés sont ceux du champ (`\o "2-3"`) ET des entrées posées ici ; sans numéros de page, le champ porte `\n` (Word n'écrit
  // alors aucun numéro en le mettant à jour).
  function buildTocBlocks(ctx, pageBreakBefore, options) {
    const titleText = I18n.t('pdf.tocTitle');
    const { from, to, pages, word } = TocOptions.normalize(options);
    const range = from + '-' + to;
    // Un sommaire venu de Word n'a pas de titre : le sien est un paragraphe à part, que l'import a gardé ; le saut de page qui le précède passe alors à la première entrée.
    const title = word ? null : new docx.Paragraph({ children: [new docx.TextRun({ text: titleText, bold: true, size: 32 })], spacing: { after: 160 }, pageBreakBefore: !!pageBreakBefore });
    const entries = ctx.headingBlocks.filter(hb => hb.text && TocOptions.covers(options, hb.level));
    const result = entries.length
      ? entries.map((hb, at) => new docx.Paragraph({ style: 'TOC' + hb.level, pageBreakBefore: !!(word && pageBreakBefore && at === 0), children: [new docx.InternalHyperlink({ anchor: hb.anchor, children: [new docx.TextRun(hb.text)] })] }))
      : [new docx.Paragraph({ pageBreakBefore: !!(word && pageBreakBefore), children: [new docx.TextRun({ text: I18n.t('docx.tocEmpty'), italics: true })] })];
    ctx.hasToc = true;
    if (!ctx.tocOptions) ctx.tocOptions = options;
    const field = new docx.TableOfContents(titleText, Object.assign({
      hyperlink: true, headingStyleRange: range, useAppliedParagraphOutlineLevel: true, hideTabAndPageNumbersInWebView: true,
      beginDirty: entries.length > 0, contentChildren: result,
    }, pages ? {} : { pageNumbersEntryLevelsRange: range }));
    return title ? [title, field] : [field];
  }
  // Les styles de sommaire des niveaux 1 à 6 (nom interne « toc N » : Word le reconnaît et l'affiche sous son propre nom) : l'indentation par niveau
  // et le gras du premier niveau de la liste d'avant. Word les applique aussi aux lignes qu'il réécrit en mettant le sommaire à jour.
  // Un sommaire venu de Word (TocOptions : `word`) reprend les réglages de SES styles : retrait, espaces, interligne, corps, gras, police, et le cran à droite (aux points de conduite) où Word range le numéro de page.
  function tocParagraphStyles(options) {
    const normalized = TocOptions.normalize(options);
    return [1, 2, 3, 4, 5, 6].map((level) => {
      const look = TocOptions.wordLevel(normalized, level);
      if (!look) {
        return {
          id: 'TOC' + level, name: 'toc ' + level, uiPriority: 39, unhideWhenUsed: true,
          paragraph: { spacing: { after: 60 }, indent: { left: (level - 1) * INDENT_STEP_TWIP } },
          run: Object.assign({ size: DEFAULT_HALF_PT }, level === 1 ? { bold: true } : {}),
        };
      }
      const tabs = normalized.pages ? [{ type: docx.TabStopType.RIGHT, position: CONTENT_WIDTH_TWIP, leader: normalized.leader === 'dots' ? docx.LeaderType.DOT : docx.LeaderType.NONE }] : [];
      return {
        id: 'TOC' + level, name: 'toc ' + level, uiPriority: 39, unhideWhenUsed: true,
        paragraph: Object.assign({
          spacing: Object.assign({ before: Math.round(look.before * 20), after: Math.round(look.after * 20) }, look.line ? { line: Math.round(look.line * 240), lineRule: docx.LineRuleType.AUTO } : {}),
          indent: { left: Math.round(look.indent * 20) },
        }, tabs.length ? { tabStops: tabs } : {}),
        run: Object.assign({ size: Math.round((look.size || DEFAULT_HALF_PT / 2) * 2) }, look.bold ? { bold: true } : {}, look.font ? { font: look.font } : {}),
      };
    });
  }

  // Le paragraphe est-il à garder avec le suivant ? L'image que suit une légende, et chaque légende qu'une autre légende suit (« Rester ensemble »,
  // js/caption.js). Un tableau passe par tableBlocksFrom (`keepWithCaption`).
  function keepsWithCaption(node) {
    if (Caption.captionsAfter(node).length) return true;
    if (!Caption.isCaptionElement(node) || !Caption.isCaptionElement(node.nextElementSibling)) return false;
    let owner = node.previousElementSibling;
    while (Caption.isCaptionElement(owner)) owner = owner.previousElementSibling;
    return Caption.carriesCaption(owner);
  }
  // Cœur du module : parcourt les enfants directs d'un conteneur (corps du document, cellule de tableau, colonne à deux colonnes, zone d'en-tête ou
  // de pied : les quatre partagent la même logique ici, alors que le PDF doit distinguer le flux pdfmake de la cellule) et renvoie un tableau de
  // Paragraph et de Table, prêt à poser dans `children` (Document, TableCell, Header et Footer acceptent la même forme). `keepNext` : tous les
  // paragraphes construits ici gardent le suivant (la dernière ligne d'un tableau que suit une légende, voir tableBlocksFrom).
  async function blocksFromContainer(container, ctx, isTopLevel, widthTwip, keepNext) {
    // Un document par sections (buildDocxDocument) numérote ses titres d'un seul tenant (`ctx.headingMarkers`) et ouvre ses sections par un saut de section
    // (`ctx.sectionStart` : la première page de la section est déjà ouverte).
    const flow = { ctx, isTopLevel, widthTwip, keepNext, headingMarkers: isTopLevel ? (ctx.headingMarkers || headingMarkersOf(container)) : null, pendingPageBreak: false, atSectionStart: isTopLevel && !!ctx.sectionStart };
    const blocks = [];
    const nodes = Array.from(container.childNodes);
    for (let i = 0; i < nodes.length; i += 1) {
      // « En bas de la page » (js/bottom-anchor.js) : les blocs calés qui se suivent s'écrivent d'un seul tenant (anchoredRunBlocks).
      const run = isTopLevel ? BottomAnchor.runFrom(nodes, i, nodes.length) : null;
      const written = run ? await anchoredRunBlocks(run.members, nodes.slice(i + run.members.length), flow) : await blocksFromNode(nodes[i], flow);
      for (const block of written) blocks.push(block);
      if (run) i += run.members.length - 1;
    }
    // Un sommaire n'a de sens qu'à la racine du document : il y prend la place de son repère (dans un document par sections, après la dernière : `ctx.deferToc`).
    return isTopLevel && !ctx.deferToc ? withToc(blocks, ctx) : blocks;
  }

  // « En bas de la page » : une suite de blocs calés devient un tableau flottant d'une case (w:tblpPr, ancré à la marge, calé au BAS de la zone de texte : Word le pose au bas de la page où tombe
  // le paragraphe qui le suit), qui porte les blocs de la suite ; ce paragraphe d'un point de haut, juste derrière lui, le tient sur la page où le texte finit. Le bloc qui vient ensuite
  // ouvre la page d'après (comme dans l'éditeur), sauf un saut de page posé à la main, qui la referme lui-même (un second saut ferait une page blanche) et la fin du texte. Une suite
  // plus haute qu'une page, Word la pose comme le reste du texte : un tableau flottant plus haut que la page ne se cale pas.
  async function anchoredRunBlocks(members, followers, flow) {
    const written = await carryingBreak(async (node, f) => floatingRunBlocks(members, f))(members[0], flow);
    const next = followers.find(n => !(n.nodeType === Node.TEXT_NODE && !n.nodeValue.trim()));
    const closedByMarker = !!next && next.nodeType === Node.ELEMENT_NODE && next.classList.contains('page-break-marker');
    if (next && !closedByMarker) flow.pendingPageBreak = true;
    return written;
  }

  async function floatingRunBlocks(members, flow) {
    const cellFlow = { ctx: flow.ctx, isTopLevel: false, widthTwip: CONTENT_WIDTH_TWIP, keepNext: false, headingMarkers: flow.headingMarkers, pendingPageBreak: false, atSectionStart: false };
    let children = [];
    for (const member of members) for (const block of await blocksFromNode(member, cellFlow)) children.push(block);
    if (!children.length) return [];
    // Une case ne finit pas par un tableau.
    if (children[children.length - 1] instanceof docx.Table) children = children.concat([new docx.Paragraph('')]);
    const cell = new docx.TableCell({ children, width: { size: CONTENT_WIDTH_TWIP, type: docx.WidthType.DXA }, borders: NO_BORDERS, margins: { top: 0, bottom: 0, left: 0, right: 0 } });
    const table = new docx.Table({
      rows: [new docx.TableRow({ children: [cell], cantSplit: true })],
      width: { size: CONTENT_WIDTH_TWIP, type: docx.WidthType.DXA }, borders: NO_BORDERS, columnWidths: [CONTENT_WIDTH_TWIP], layout: docx.TableLayoutType.FIXED,
      float: {
        horizontalAnchor: docx.TableAnchorType.MARGIN, relativeHorizontalPosition: docx.RelativeHorizontalPosition.LEFT,
        verticalAnchor: docx.TableAnchorType.MARGIN, relativeVerticalPosition: docx.RelativeVerticalPosition.BOTTOM,
        topFromText: 0, bottomFromText: 0, leftFromText: 0, rightFromText: 0,
        overlap: docx.OverlapType.NEVER,
      },
    });
    return [table, new docx.Paragraph({ children: [], spacing: { before: 0, after: 0, line: PAGE_BREAK_CARRIER_TWIP, lineRule: 'exact' } })];
  }

  const withToc = (blocks, ctx) => blocks.flatMap(b => (b && b.__tocPlaceholder ? buildTocBlocks(ctx, b.pageBreakBefore, b.options) : [b]));

  function headingMarkersOf(container) {
    const config = container.querySelector(':scope > .heading-numbering-config');
    const style = (config && config.dataset.style) || 'none';
    const headingEls = Array.from(container.querySelectorAll(':scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > h5, :scope > h6'));
    const markers = HeadingNumbering.markersFor(headingEls, style);
    return new Map(headingEls.map((el, i) => [el, markers[i]]));
  }

  // Les blocs d'un enfant du conteneur ; `flow.pendingPageBreak` : un saut de page vient d'être lu, le prochain bloc l'ouvre (et le consomme).
  async function blocksFromNode(node, flow) {
    if (node.nodeType === Node.TEXT_NODE) return consumedTextBlocks(node, flow);
    if (node.nodeType !== Node.ELEMENT_NODE) return [];
    if (flow.consumed && flow.consumed.has(node)) return [];
    const handler = CONTAINER_NODE_BLOCKS.find(([matches]) => matches(node));
    if (handler) return handler[1](node, flow);
    // Nœud non reconnu (wrapper générique...) : on continue de creuser dedans plutôt que d'ignorer tout son contenu.
    return blocksFromContainer(node, flow.ctx, false);
  }

  // Un bloc qui ouvre une page quand un saut de page le précède : le saut est consommé, que le bloc existe ou non.
  // `keepsSlideAnchor` : le bloc prend lui-même le signet de la diapositive qui l'attend (un paragraphe, un objet libre : takeSlideAnchor) ; tout autre bloc du premier niveau (une liste, un bloc de
  // code, un trait, une image seule, un tableau) ne peut pas le porter : un paragraphe d'un point de haut devant lui l'emporte, et ouvre la page de la diapositive à sa place (le bloc n'a alors plus de
  // saut devant lui), si bien que le lien y mène quel que soit le premier bloc.
  function consumingBreak(blocksOf, keepsSlideAnchor) {
    return async (node, flow) => {
      const entry = !keepsSlideAnchor && flow.isTopLevel ? takeSlideAnchor(flow.ctx) : null;
      const opensPage = !!entry && !!flow.pendingPageBreak;
      if (opensPage) flow.pendingPageBreak = false;
      const blocks = await blocksOf(node, flow);
      flow.pendingPageBreak = false;
      flow.atSectionStart = false;
      if (!entry) return blocks;
      if (!blocks.length) { flow.ctx.slideAnchor = entry; return blocks; }
      return [opensPage ? pageBreakCarrier(entry) : anchorCarrier(entry), ...blocks];
    };
  }

  // Seul un paragraphe ouvre une page dans Word : un tableau (une zone à deux colonnes en est un) n'a pas de « saut de page avant ». Le saut qui le précède est donc porté par un
  // paragraphe d'un point de haut posé devant lui ; il porte aussi, seul, la page blanche que laisse un second saut de suite.
  const PAGE_BREAK_CARRIER_TWIP = 20;
  const pageBreakCarrier = (entry) => new docx.Paragraph({ children: bookmarksAround([entry], []), spacing: { before: 0, after: 0, line: PAGE_BREAK_CARRIER_TWIP, lineRule: 'exact' }, pageBreakBefore: true });
  // Le même paragraphe sans saut de page : il ne porte que le signet d'une diapositive que son premier bloc ne peut pas porter, quand la page est déjà ouverte.
  const anchorCarrier = (entry) => new docx.Paragraph({ children: bookmarksAround([entry], []), spacing: { before: 0, after: 0, line: PAGE_BREAK_CARRIER_TWIP, lineRule: 'exact' } });
  // La page blanche d'un modèle qui COMMENCE par un saut de page, au début d'une section : la section ouvre déjà sa page (le saut de section), un paragraphe d'un point de haut la
  // remplit, sans saut devant lui (un saut de page tout en haut d'une page n'en ouvre pas une de plus dans Word), et le saut qu'on vient de lire ouvre la page d'après.
  const sectionBlank = () => new docx.Paragraph({ children: [], spacing: { before: 0, after: 0, line: PAGE_BREAK_CARRIER_TWIP, lineRule: 'exact' } });

  // Comme consumingBreak, pour un bloc qui ne sait pas ouvrir une page lui-même : le saut est écrit devant lui (le bloc absent, rien n'est écrit, comme avant ; dans une cellule ou une colonne, un saut ne
  // peut pas ouvrir de page : il reste sans effet, comme avant).
  function carryingBreak(blocksOf) {
    return consumingBreak(async (node, flow) => {
      const blocks = await blocksOf(node, flow);
      return flow.isTopLevel && flow.pendingPageBreak && blocks.length ? [pageBreakCarrier(), ...blocks] : blocks;
    });
  }

  // Un saut de page de plus derrière un saut en attente : le premier ouvre une page que le second referme aussitôt, une page blanche, comme dans l'éditeur et la Lecture.
  function markBreak(node, flow) {
    const slideEntry = takeSlideAnchor(flow.ctx);
    const blank = flow.isTopLevel && flow.pendingPageBreak ? [pageBreakCarrier(slideEntry)] : (flow.atSectionStart ? [sectionBlank()] : []);
    flow.pendingPageBreak = true;
    flow.atSectionStart = false;
    return blank;
  }

  function textBlocks(node, flow) {
    if (!node.nodeValue || !node.nodeValue.trim()) return [];
    return [new docx.Paragraph({ children: [new docx.TextRun(tabbed(node.nodeValue))], pageBreakBefore: flow.pendingPageBreak, keepNext: flow.keepNext ? true : undefined })];
  }

  const consumedTextBlocks = consumingBreak(textBlocks);

  const optionalBlock = block => (block ? [block] : []);

  // <img> directement enfant du conteneur (hors d'un <p> : une image en calque insérée hors flux, js/editor-nodes.js) : sans cette branche, le nœud
  // tombait dans le repli générique, qui recurse sur ses enfants ; une image n'en a aucun, elle disparaissait de l'export.
  async function bareImageBlocks(node, flow) {
    const runs = await inlineNodesFrom(node, { size: DEFAULT_HALF_PT }, flow.ctx);
    if (!runs.length) return [];
    // Même centrage que dans un <p> (splitRunsAtFloatedImages) : ce paragraphe est construit ici, il ne passe pas par paragraphBlockFrom et n'hériterait
    // sinon d'aucun alignement.
    const centered = runs.some(r => r && r.__docxCenterBlock);
    return [new docx.Paragraph({ children: runs, alignment: centered ? docx.AlignmentType.CENTER : undefined, spacing: { after: 0, line: LINE_SPACING_240THS, lineRule: 'auto' }, pageBreakBefore: !!flow.pendingPageBreak })];
  }

  // Le paragraphe garde-t-il le suivant ? Celui d'une suite gardée, ou que sa légende doit suivre.
  const keepsNext = (node, flow) => flow.keepNext || (flow.isTopLevel && (keepsWithCaption(node) || KeepWithNext.isKeptElement(node)));

  // Une citation qui porte un tableau (le bouton Tableau le pose dans la citation où se trouve le curseur) : le texte, le tableau, le texte d'après, dans
  // l'ordre, chacun à sa place. Lu comme du texte, le tableau perdait ses cases. Le tableau prend le retrait de la citation.
  async function quoteBlocksAroundTables(node, flow) {
    const blocks = [];
    for (const segment of ExportCommon.segmentsAroundTables(node)) {
      if (segment.table) {
        for (const block of await tableBlocksFrom(segment.table, flow.ctx, false, false, { indentTwip: QUOTE_INDENT_TWIP })) blocks.push(block);
      } else if (!ExportCommon.isBlankSegment(segment)) {
        const opensPage = !!flow.pendingPageBreak && !blocks.length;
        for (const block of await paragraphBlockFrom(node, flow.ctx, flow.headingMarkers, opensPage, keepsNext(node, flow), new Set(segment.nodes))) blocks.push(block);
      }
    }
    return blocks;
  }

  // Les blocs des enfants d'un conteneur, par classe ou par balise : [test, blocs(node, flow)], le premier qui convient. Les repères (saut de page,
  // numérotation des titres) n'écrivent rien ; un sommaire est ignoré sans bruit hors de la racine, plutôt que de laisser fuiter un objet de réserve non
  // résolu dans un Table ou un TableCell (plantage à la sérialisation).
  const CONTAINER_NODE_BLOCKS = [
    [node => node.classList.contains('page-break-marker'), markBreak],
    [node => node.classList.contains('heading-numbering-config'), () => []],
    [node => node.classList.contains('toc-marker'), consumingBreak((node, flow) => (flow.isTopLevel ? [{ __tocPlaceholder: true, pageBreakBefore: flow.pendingPageBreak, options: TocOptions.ofElement(node) }] : []))],
    [node => node.classList.contains('pp-slide-anchor'), (node, flow) => { const entry = flow.isTopLevel ? anchorEntryFor(node) : null; if (entry) flow.ctx.slideAnchor = entry; return []; }],
    [node => node.classList.contains('two-columns-zone'), carryingBreak((node, flow) => twoColumnsBlockFrom(node, flow.ctx))],
    [node => node.classList.contains('hf-float-row'), consumingBreak(async (node, flow) => optionalBlock(await floatRowBlockFrom(node, flow.ctx)))],
    [node => node.classList.contains('callout'), consumingBreak((node, flow) => calloutBlocksFrom(node, flow.ctx, flow.widthTwip, flow.pendingPageBreak))],
    [isFrameNode, consumingBreak(frameBlocksFrom, true)],
    [node => node.tagName === 'TABLE', carryingBreak((node, flow) => tableBlocksFrom(node, flow.ctx, flow.isTopLevel && Caption.captionsAfter(node).length > 0, flow.isTopLevel))],
    [node => /^(UL|OL)$/.test(node.tagName), consumingBreak((node, flow) => listBlocksFrom(node, 0, flow.ctx, flow.pendingPageBreak))],
    [node => node.tagName === 'PRE', consumingBreak((node, flow) => codeBlockFrom(node, flow.pendingPageBreak))],
    [node => node.tagName === 'BLOCKQUOTE' && ExportCommon.hasTableChild(node), consumingBreak(quoteBlocksAroundTables)],
    [node => /^(P|DIV|H[1-6]|BLOCKQUOTE)$/.test(node.tagName), consumingBreak((node, flow) => paragraphBlockFrom(node, flow.ctx, flow.headingMarkers, flow.pendingPageBreak, keepsNext(node, flow)), true)],
    [node => node.tagName === 'HR', consumingBreak((node, flow) => [new docx.Paragraph({ border: { bottom: { style: 'single', size: 6, color: 'CBD5E1' } }, spacing: { after: 120 }, pageBreakBefore: !!flow.pendingPageBreak })])],
    [node => node.tagName === 'IMG', consumingBreak(bareImageBlocks)],
  ];

  // Hauteur rendue d'un fragment d'en-tête ou de pied à la largeur du contenu, en twips : elle sert à placer le pied (Word l'ancre par son bas).
  // Mesurée comme le fait js/pdf-export.js:resolveZone, images décodées d'abord (sinon elles mesurent 0).
  async function measureZoneHeightTwip(html) {
    if (!PageLayout.hasZoneContent(html)) return 0;
    const root = document.createElement('div'); Dom.setMarkup(root, HtmlSanitize.clean(html));
    // Les lignes vides comptent : Word les écrit, et un en-tête de dix retours à la ligne descendrait le corps de la page s'il passait pour une seule ligne.
    ExportCommon.fillEmptyBlocks(root);
    const detach = ExportCommon.attachMeasureHost(root, Math.round(CONTENT_WIDTH_TWIP / PX_TO_TWIP));
    try {
      await Promise.all(Array.from(root.querySelectorAll('img')).map(img => img.decode().catch(() => {})));
      return Math.round(root.getBoundingClientRect().height * PX_TO_TWIP);
    } finally { detach(); }
  }
  const zoneOverflows = heightTwip => PageLayout.zoneOverflowPx(heightTwip / PX_TO_TWIP) > 0;
  // La hauteur que la zone prend dans le fichier : la sienne, ou, coupée (zoneOverflows), la ligne à hauteur exacte et le paragraphe qui la suit.
  const zoneFileHeightTwip = heightTwip => (zoneOverflows(heightTwip) ? HF_LIMIT_TWIP + HF_TAIL_TWIP : heightTwip);

  // Le filigrane du modèle (js/page-layer.js:watermarkLayout : le corps, l'angle, la couleur et l'opacité que l'éditeur et le PDF dessinent) en image
  // PNG : le texte est rendu par un canevas dans la même police (Roboto gras), tourné, l'opacité cuite dans les pixels, car Word n'applique pas celle
  // d'une image ancrée et un filigrane Word natif (VML) ne s'affiche ni dans Google Docs ni ailleurs. L'image a la taille du rectangle qui contient
  // le texte tourné ; Word la centre sur la page (watermarkRun). Dessiné une fois par réglage : un lot de 200 courriers ne redessine pas 200 fois le
  // même canevas. Rend null quand le navigateur ne sait pas dessiner (l'export continue sans filigrane).
  const WATERMARK_PX_PER_PT = 1.5;
  const WATERMARK_MAX_CANVAS_PX = 4096;
  const watermarkImageCache = new Map();
  async function watermarkImageData(layout) {
    if (!layout) return null;
    const key = JSON.stringify(layout);
    if (watermarkImageCache.has(key)) return watermarkImageCache.get(key);
    try { await document.fonts.load('700 40px Roboto', layout.text); } catch (e) { /* police indisponible : le canevas prend le repli du navigateur */ }
    const k = WATERMARK_PX_PER_PT;
    const fontPx = layout.fontSizePt * k;
    const fontCss = '700 ' + fontPx + 'px Roboto, Helvetica, Arial, sans-serif';
    const canvas = document.createElement('canvas');
    const g = canvas.getContext('2d');
    if (!g) return null;
    g.font = fontCss;
    const textW = g.measureText(layout.text).width;
    const textH = fontPx * 1.2;
    const rad = layout.angleDeg * Math.PI / 180;
    const cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad));
    const pad = Math.ceil(fontPx * 0.1);
    const width = Math.min(WATERMARK_MAX_CANVAS_PX, Math.ceil(textW * cos + textH * sin) + 2 * pad);
    const height = Math.min(WATERMARK_MAX_CANVAS_PX, Math.ceil(textW * sin + textH * cos) + 2 * pad);
    canvas.width = width; canvas.height = height;
    g.translate(width / 2, height / 2);
    g.rotate(rad);
    g.font = fontCss;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.fillStyle = layout.color;
    g.globalAlpha = layout.opacity;
    g.fillText(layout.text, 0, PageLayer.WATERMARK_BASELINE_EM * fontPx);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return null;
    // docx.js compte la taille d'une image en pixels de 96 dpi : points = pixels du canevas / k, pixels = points x 96 / 72.
    const image = { data: new Uint8Array(await blob.arrayBuffer()), widthPx: Math.round(width / k * 96 / 72), heightPx: Math.round(height / k * 96 / 72) };
    if (watermarkImageCache.size >= 8) watermarkImageCache.clear();
    watermarkImageCache.set(key, image);
    return image;
  }

  // Son ancre : centrée sur la page (pas sur les marges) dans les deux sens, derrière le texte, sous toutes les images en calque (zIndex 1 contre
  // 1000 et plus).
  function watermarkRun(image) {
    layerObjectId += 1;
    return new docx.ImageRun({
      type: 'png', data: image.data, transformation: { width: image.widthPx, height: image.heightPx },
      altText: { id: layerObjectId, name: '', description: '', title: '' },
      floating: {
        behindDocument: true, zIndex: 1,
        horizontalPosition: { relative: docx.HorizontalPositionRelativeFrom.PAGE, align: docx.HorizontalPositionAlign.CENTER },
        verticalPosition: { relative: docx.VerticalPositionRelativeFrom.PAGE, align: docx.VerticalPositionAlign.CENTER },
      },
    });
  }

  // « Sur toutes les pages » (js/page-layer.js) : un paragraphe de 1 pt qui porte, en ancres flottantes derrière le texte, chaque image répétée à sa
  // place de la page : le même ancrage que dans le corps (docxFloatingOptionsFrom), mais placé dans l'en-tête, que Word répète sur chaque page. Un
  // paragraphe neuf et des images neuves par en-tête : un en-tête ne partage rien avec un autre. Les numéros d'objet partent de 9000, hors de ceux du
  // contenu de l'en-tête (headerFooterBlocksFrom recompte depuis 1). Le filigrane du modèle (`watermark` : watermarkImageData), s'il y en a un, est
  // la première ancre : le fond de tout le reste.
  async function repeatedLayerParagraph(images, ctx, watermark, clearTwip) {
    const runs = watermark ? [watermarkRun(watermark)] : [];
    for (const img of images) {
      const imgData = await docxImageDataFrom(img);
      if (!imgData) continue;
      layerObjectId += 1;
      const floating = docxFloatingOptionsFrom(img, layerObjectId, ctx);
      if (!floating) continue;
      runs.push(new docx.ImageRun({ type: imgData.type, data: imgData.data, transformation: { width: imgData.width, height: imgData.height }, altText: imageAltText(img, layerObjectId, ctx), floating }));
    }
    // Un en-tête dont les images habillent le texte du corps (`clearTwip` : jusqu'où le corps descend depuis le haut de la feuille) a la hauteur qui y mène : Word repousse le corps sous l'en-tête, comme sous les images.
    const lineTwip = clearTwip > 0 && wordDistancesTwip ? Math.max(20, clearTwip - wordDistancesTwip.header) : 20;
    return runs.length ? new docx.Paragraph({ spacing: { before: 0, after: 0, line: lineTwip, lineRule: 'exact' }, children: runs }) : null;
  }
  let layerObjectId = 9000;
  // La largeur du contenu de la page où les places des images répétées ont été prises (la première section d'un document ordinaire) ; nul : celle de la section qui s'écrit.
  let layerRefContentTwip = null;

  // `clipped` : le contenu dépasse la zone (zoneOverflows), il est enfermé dans la ligne à hauteur exacte de clippedZoneBlocks.
  async function headerFooterBlocksFrom(html, ctx, clipped) {
    if (!html) return [];
    const root = document.createElement('div'); Dom.setMarkup(root, HtmlSanitize.clean(html));
    await groupFloatedImages(root);
    const blocks = await blocksFromContainer(root, ctx, false);
    // Word veut un paragraphe après un tableau placé en fin de zone (le tableau d'un logo et de son texte en est un), comme à la fin du corps (bodyBlocksFrom) :
    // réduit à 1 pt, il ne change pas la hauteur de la zone.
    if (blocks.length && blocks[blocks.length - 1] instanceof docx.Table) blocks.push(tailParagraph());
    return clipped && blocks.length ? clippedZoneBlocks(blocks) : blocks;
  }
  const tailParagraph = () => new docx.Paragraph({ spacing: { before: 0, after: 0, line: HF_TAIL_TWIP, lineRule: 'exact' }, run: { size: 2 } });

  // Le contenu d'une zone qui dépasse la limite (HF_LIMIT_TWIP) : une ligne de tableau sans bordure ni marge de case, à hauteur exacte. Word coupe net ce qu'elle
  // ne contient pas, comme l'éditeur, la Lecture et le PDF ; une zone sans cela grandit avec son contenu et repousse le corps de la page (l'en-tête vers le
  // bas, le pied vers le haut). Le paragraphe de 1 pt qui suit est celui que Word veut après un tableau en fin de zone.
  function clippedZoneBlocks(blocks) {
    const cell = new docx.TableCell({ children: blocks, width: { size: CONTENT_WIDTH_TWIP, type: docx.WidthType.DXA }, margins: { top: 0, bottom: 0, left: 0, right: 0 } });
    const row = new docx.TableRow({ children: [cell], height: { value: HF_LIMIT_TWIP, rule: docx.HeightRule.EXACT }, cantSplit: true });
    return [new docx.Table({ rows: [row], width: { size: CONTENT_WIDTH_TWIP, type: docx.WidthType.DXA }, borders: NO_BORDERS, columnWidths: [CONTENT_WIDTH_TWIP] }), tailParagraph()];
  }

  // Un logo aligné à gauche ou à droite d'un en-tête ou d'un pied, avec son texte à côté. L'image ancrée à la marge (docxAlignFloatingOptionsFrom) habille le
  // texte du corps, pas celui d'une zone : LibreOffice la superpose au texte de l'en-tête. Une ligne de tableau sans bordure, sans marge de case, rend la même
  // mise en page partout (Word, LibreOffice, Google Docs), comme twoColumnsBlockFrom : l'image dans sa case, le texte dans l'autre. Le groupe est le paragraphe
  // qui porte l'image, avec les paragraphes qui le suivent tant qu'ils commencent à côté d'elle (le bas de l'image et sa marge de 8 px, mesurés dans l'hôte
  // comme le navigateur les pose) ; il devient un `div.hf-float-row` de cases `div.hf-float-cell`, que floatRowBlockFrom écrit.
  const FLOAT_ALIGN_SELECTOR = 'img.editor-image[data-align="left"], img.editor-image[data-align="right"]';
  const FLOAT_SIDE_TWIP = WRAP_TEXT_SIDE_EMU / EMU_PER_PT * TWIPS_PER_PT;
  const FLOAT_BELOW_PX = 8;
  const floatedImagesOf = block => Array.from(block.children).filter(child => child.matches(FLOAT_ALIGN_SELECTOR) && !/^(front|behind)$/.test(child.getAttribute('data-layer') || ''));
  async function groupFloatedImages(root) {
    if (!root.querySelector(FLOAT_ALIGN_SELECTOR)) return;
    const rows = [];
    const detach = ExportCommon.attachMeasureHost(root, Math.round(CONTENT_WIDTH_TWIP / PX_TO_TWIP));
    try {
      await Promise.all(Array.from(root.querySelectorAll('img')).map(img => img.decode().catch(() => {})));
      const blocks = Array.from(root.children);
      for (let i = 0; i < blocks.length; i += 1) {
        const lead = blocks[i];
        const floats = /^(P|H[1-6])$/.test(lead.tagName) ? floatedImagesOf(lead) : [];
        if (!floats.length) continue;
        const bottomPx = Math.max(...floats.map(img => img.getBoundingClientRect().bottom)) + FLOAT_BELOW_PX;
        const beside = [];
        while (i + 1 < blocks.length && /^(P|H[1-6]|UL|OL)$/.test(blocks[i + 1].tagName) && !floatedImagesOf(blocks[i + 1]).length && blocks[i + 1].getBoundingClientRect().top < bottomPx - 1) {
          beside.push(blocks[i + 1]);
          i += 1;
        }
        rows.push({ lead, beside, row: floatRowFrom(lead, floats, beside) });
      }
    } finally { detach(); }
    // Les lignes se posent une fois toutes lues : ranger un groupe déplace ce qui le suit.
    rows.forEach(({ lead, beside, row }) => {
      lead.replaceWith(row);
      beside.forEach(block => block.remove());
    });
  }
  function floatRowFrom(lead, floats, beside) {
    const cell = (side, widthTwip) => {
      const el = document.createElement('div');
      el.className = 'hf-float-cell';
      el.setAttribute('data-side', side);
      if (widthTwip) el.setAttribute('data-width-twip', String(widthTwip));
      return el;
    };
    // Les images d'un côté se rangent dans l'unique paragraphe de leur case, en ligne ; la case est large comme elles, plus l'air du côté du texte.
    const sideCell = side => {
      const images = floats.filter(img => img.getAttribute('data-align') === side);
      if (!images.length) return null;
      const el = cell(side, Math.round(images.reduce((sum, img) => sum + img.getBoundingClientRect().width * PX_TO_TWIP, 0)) + FLOAT_SIDE_TWIP);
      const p = document.createElement('p');
      if (side === 'right') p.setAttribute('style', 'text-align: right');
      images.forEach(img => { const copy = img.cloneNode(true); copy.removeAttribute('data-align'); p.appendChild(copy); });
      el.appendChild(p);
      return el;
    };
    const textCell = cell('text');
    const rest = lead.cloneNode(true);
    const restChildren = Array.from(rest.children);
    Array.from(lead.children).forEach((child, index) => { if (floats.includes(child)) restChildren[index].remove(); });
    if (rest.textContent.trim() || rest.querySelector('*')) textCell.appendChild(rest);
    beside.forEach(block => textCell.appendChild(block.cloneNode(true)));
    if (!textCell.children.length) textCell.appendChild(document.createElement('p'));
    const row = document.createElement('div');
    row.className = 'hf-float-row';
    [sideCell('left'), textCell, sideCell('right')].filter(Boolean).forEach(el => row.appendChild(el));
    return row;
  }
  // La ligne de tableau d'un logo et de son texte : les cases des images sont larges comme elles, la case du texte prend le reste de la largeur du contenu.
  async function floatRowBlockFrom(rowEl, ctx) {
    const cells = Array.from(rowEl.querySelectorAll(':scope > .hf-float-cell'));
    if (!cells.length) return null;
    const fixedTwip = cells.reduce((sum, el) => sum + (Number(el.getAttribute('data-width-twip')) || 0), 0);
    const widths = cells.map(el => Number(el.getAttribute('data-width-twip')) || Math.max(MIN_ZONE_COLUMN_TWIP, CONTENT_WIDTH_TWIP - fixedTwip));
    const tableCells = [];
    for (let i = 0; i < cells.length; i += 1) {
      const side = cells[i].getAttribute('data-side');
      const children = await blocksFromContainer(cells[i], ctx, false, widths[i]);
      tableCells.push(new docx.TableCell({
        children: children.length ? children : [new docx.Paragraph('')],
        width: { size: widths[i], type: docx.WidthType.DXA },
        borders: NO_BORDERS,
        // Sans marge de case, la largeur annoncée est celle du texte ; l'air entre l'image et le texte est celui de l'habillage (12 px) : la marge de la case de l'image, du côté du texte.
        margins: { top: 0, bottom: 0, left: side === 'right' ? FLOAT_SIDE_TWIP : 0, right: side === 'left' ? FLOAT_SIDE_TWIP : 0 },
      }));
    }
    return new docx.Table({ rows: [new docx.TableRow({ children: tableCells })], width: { size: CONTENT_WIDTH_TWIP, type: docx.WidthType.DXA }, borders: NO_BORDERS, columnWidths: widths });
  }

  // Les zones d'en-tête et de pied, comme dans le PDF : sur toutes les pages dès qu'une variante a du contenu (la page 1 sans en-tête garde la marge des
  // autres), rien sinon. `bandTwip(zone)` : la bande que la zone prend en haut ou en bas de la page.
  function zonesFrom(headerFooterData) {
    const enabled = !!(headerFooterData && headerFooterData.enabled);
    const differentFirstPage = enabled && !!headerFooterData.differentFirstPage;
    // Un document de Word dont l'en-tête repousse le texte (images « haut et bas ») et dont le premier paragraphe a de l'espace avant : la page 1 est
    // repoussée de moins que les autres (Word prend le plus grand des deux, pas la somme). Sans « première page différente », le fichier écrit alors
    // une variante de première page à l'identique de l'ordinaire, qui ne change que la ligne de poussée.
    const syntheticFirst = !differentFirstPage && !!wordClearMm && wordClearMm.first < wordClearMm.clear;
    const variants = (differentFirstPage || syntheticFirst) ? ['default', 'first'] : ['default'];
    const html = (zone, variant) => {
      const own = (enabled && headerFooterData[zone] && headerFooterData[zone][variant]) || '';
      return own || (syntheticFirst && variant === 'first' && enabled && headerFooterData[zone] && headerFooterData[zone].default) || '';
    };
    const bandTwip = zone => (!wordDistancesTwip && variants.some(v => PageLayout.hasZoneContent(html(zone, v))) ? HF_BAND_TWIP : 0);
    return { enabled, differentFirstPage, syntheticFirst, variants, html, bandTwip };
  }

  // Les blocs du corps. Hôte de mesure hors écran le temps du parcours : measuredColumnWidthsPx a besoin d'un rendu réel, impossible sur un <div>
  // détaché du document. Word veut un paragraphe après un tableau placé en fin de document (un tableau, une zone à deux colonnes et un encadré en sont) :
  // réduit à 1 pt, celui-ci ne rouvre pas une page blanche quand le tableau touche la marge du bas, ce que faisait le paragraphe vide d'une ligne de
  // l'éditeur.
  async function bodyBlocksFrom(root, ctx) {
    const detachMeasureHost = ExportCommon.attachMeasureHost(root, Math.round(CONTENT_WIDTH_TWIP / PX_TO_TWIP));
    let bodyBlocks;
    try {
      await Promise.all(Array.from(root.querySelectorAll('img')).map(img => img.decode().catch(() => {})));
      bodyBlocks = await blocksFromContainer(root, ctx, true);
    } finally { detachMeasureHost(); }
    if (bodyBlocks.length && bodyBlocks[bodyBlocks.length - 1] instanceof docx.Table) {
      bodyBlocks.push(new docx.Paragraph({ spacing: { before: 0, after: 0, line: 20, lineRule: 'exact' }, run: { size: 2 } }));
    }
    return bodyBlocks;
  }

  // Le pied : Word l'ancre par son bas (distance du bord de la feuille au bas du pied), le PDF par son haut, juste sous le texte. La distance qui met le
  // haut du pied le plus haut des deux variantes là où le PDF le met est donc marge du bas + bande - sa hauteur ; une variante plus basse est complétée
  // d'une ligne vide à hauteur fixe pour que la sienne commence aussi au même endroit.
  async function footerLayoutFrom(zones, ctx, bottomBandTwip) {
    const measured = {};
    for (const v of zones.variants) measured[v] = await measureZoneHeightTwip(zones.html('footer', v));
    // Un pied qui dépasse la zone prend celle de la ligne à hauteur exacte (clippedZoneBlocks) : c'est elle que Word ancre.
    const heights = {};
    for (const v of zones.variants) heights[v] = zoneFileHeightTwip(measured[v]);
    const heightTwip = Math.max(0, ...Object.values(heights));
    const distanceTwip = wordDistancesTwip ? wordDistancesTwip.footer : (bottomBandTwip ? Math.max(0, marginBottomTwip + bottomBandTwip - heightTwip) : Math.round(marginBottomTwip / 2));
    async function blocksFor(variant) {
      const blocks = await headerFooterBlocksFrom(zones.html('footer', variant), ctx, zoneOverflows(measured[variant] || 0));
      const pad = wordDistancesTwip ? 0 : heightTwip - (heights[variant] || 0);
      if (blocks.length && pad >= TWIPS_PER_PT) blocks.push(new docx.Paragraph({ spacing: { before: 0, after: 0, line: pad, lineRule: 'exact' } }));
      return blocks;
    }
    return { distanceTwip, blocksFor };
  }

  // `firstSection` : « première page différente » ne vaut que pour la première page du document, donc pour sa première section.
  function sectionPropertiesFrom(zones, bottomBandTwip, footerDistanceTwip, firstSection) {
    return {
      page: {
        // docx.js échange largeur et hauteur de lui-même quand l'orientation vaut LANDSCAPE : lui donner les dimensions déjà échangées les
        // ré-échangerait (page portrait étiquetée paysage). Toujours le portrait du format ici, l'orientation seule dit le sens.
        size: Object.assign(PageLayout.pageSizeTwipFor('portrait', pageFormat), pageOrientation === 'landscape' ? { orientation: docx.PageOrientation.LANDSCAPE } : {}),
        margin: { top: marginTopTwip + topBandTwip, bottom: marginBottomTwip + bottomBandTwip, left: marginLeftTwip, right: marginRightTwip, header: wordDistancesTwip ? wordDistancesTwip.header : Math.round(marginTopTwip / 2), footer: footerDistanceTwip },
      },
      titlePage: (zones.differentFirstPage || zones.syntheticFirst) && firstSection !== false,
    };
  }

  // Les pieds de la section, variante par variante ; rend les blocs d'en-tête de chaque variante, que addHeaders complète.
  async function addHeaderFooterZones(section, zones, ctx, footer, variants) {
    const headerBlocks = {};
    if (!zones.enabled) return headerBlocks;
    for (const variant of (variants || zones.variants)) {
      const headerHtml = zones.html('header', variant);
      headerBlocks[variant] = await headerFooterBlocksFrom(headerHtml, ctx, zoneOverflows(await measureZoneHeightTwip(headerHtml)));
      const footerBlocks = await footer.blocksFor(variant);
      if (footerBlocks.length) section.footers = Object.assign({}, section.footers, { [variant]: new docx.Footer({ children: footerBlocks }) });
    }
    return headerBlocks;
  }

  // Chaque en-tête que Word peut montrer (celui de la première page aussi quand elle diffère) porte les images répétées ; sans en-tête du tout, il est
  // créé pour elles. Le filigrane du modèle rejoint ces images : la même ancre dans chaque en-tête, créé pour lui s'il manque.
  async function addHeaders(section, variants, headerBlocks, layerImages, ctx) {
    const pageSizePt = PageLayout.pageSizePtFor(pageOrientation, pageFormat);
    const watermarkImage = await watermarkImageData(PageLayer.watermarkLayout(pageWatermark, pageSizePt.width, pageSizePt.height));
    for (const variant of variants) {
      const blocks = headerBlocks[variant] || [];
      const clearMm = wordClearMm ? (variant === 'first' ? wordClearMm.first : wordClearMm.clear) : 0;
      const layerParagraph = (layerImages.length || watermarkImage) ? await repeatedLayerParagraph(layerImages, ctx, watermarkImage, clearMm > 0 ? Math.round(clearMm * PageLayout.MM_TO_TWIP) : 0) : null;
      if (layerParagraph) blocks.push(layerParagraph);
      if (blocks.length) section.headers = Object.assign({}, section.headers, { [variant]: new docx.Header({ children: blocks }) });
    }
  }

  // Un macro-modèle dont les modèles n'ont pas tous la même page (js/page-sections.js) : une section Word par suite de modèles de même sens et de même format, chacune bâtie dans la
  // largeur de SA page (les marges ne changent jamais). Le saut de section ouvre la page : le saut de page du modèle qui ouvre la section est retiré. Les titres
  // sont numérotés d'un seul tenant (`ctx.headingMarkers`), comme dans le PDF. Rend les parties { container, orientation, format }, ou null sans repère de sens : le document est
  // alors tel qu'avant, une seule partie.
  function sectionPartsOf(root, ctx) {
    if (!PageSections.hasSenses(root)) return null;
    const sections = PageSections.split(root.childNodes, { orientation: documentOrientation, format: documentFormat });
    if (!sections.length) { PageSections.stripStart(root); return null; }
    ctx.headingMarkers = headingMarkersOf(root);
    PageSections.stripStart(root);
    return sections.map((section, index) => {
      const container = document.createElement('div');
      (index && PageSections.isBreak(section.nodes[0]) ? section.nodes.slice(1) : section.nodes).forEach(node => container.appendChild(node));
      return { container, orientation: section.orientation, format: section.format };
    });
  }

  async function buildDocxDocument(resolvedHtml, headerFooterData) {
    const root = document.createElement('div'); Dom.setMarkup(root, HtmlSanitize.clean(resolvedHtml || ''));
    // Ni ligne vide ni saut de page orphelin en fin de document : quand le texte arrive à la marge du bas, ils ouvrent une page blanche.
    ReaderMode.trimTrailingBlankBlocks(root);
    // Word ancre une image en calque à la page de son paragraphe : celles de la page 1 vont au premier paragraphe (ExportCommon.anchorFirstPageImages).
    ExportCommon.anchorFirstPageImages(root);
    const ctx = { footnotes: {}, footnoteCounter: 0, headingBlocks: [], numberingConfigs: [], numberingCounter: 0, imageIdCounter: 0, measureRoot: root, waterfalls: [] };
    // Un macro-modèle (ses sauts de page `data-macro-slot`) garde les images répétées de chaque modèle dans les sections de ce modèle ; un document ordinaire dont des pages tournent
    // les répète sur toutes ses pages, donc dans l'en-tête de chacune de ses sections.
    const isMacro = !!root.querySelector('.page-break-marker[data-macro-slot]');
    // Une partie par section (sectionPartsOf) ; sans repère de sens, une seule : le document entier, dans le sens de ses marges.
    const parts = sectionPartsOf(root, ctx) || [{ container: root, orientation: documentOrientation, format: documentFormat }];
    ctx.deferToc = parts.length > 1;
    layerObjectId = 9000;
    // Les bandes d'en-tête et de pied sont posées avant les blocs : l'ancrage d'une image en calque compte la bande du haut.
    const zones = zonesFrom(headerFooterData);
    topBandTwip = zones.bandTwip('header');
    const wordBands = wordDistancesTwip ? WordLayout.bands(headerFooterData) : null;
    wordPushTwip = wordBands ? { first: wordBands.first.topExtraPx * PX_TO_TWIP, rest: wordBands.rest.topExtraPx * PX_TO_TWIP } : null;
    const bottomBandTwip = zones.bandTwip('footer');
    const sections = [];
    try {
      anchorBookmarks = anchorBookmarksOf(parts.flatMap(part => Array.from(part.container.children)));
      for (const [index, part] of parts.entries()) {
        applyPage(part.orientation, part.format);
        if (index === 0) layerRefContentTwip = isMacro ? null : CONTENT_WIDTH_TWIP;
        ctx.measureRoot = part.container;
        ctx.sectionStart = index > 0;
        // Les images en calque des pages 2 et suivantes : au paragraphe de leur page (ExportCommon.anchorLaterPageImages). Un document aux pages tournées n'a pas de pagination d'un seul tenant : il n'y touche pas.
        if (parts.length === 1) {
          const pageHeightTwip = PageLayout.pageSizeTwipFor(pageOrientation, pageFormat).height;
          ExportCommon.anchorLaterPageImages(part.container, { widthPx: Math.round(CONTENT_WIDTH_TWIP / PX_TO_TWIP), pageContentHeightPx: Math.max(50, (pageHeightTwip - marginTopTwip - marginBottomTwip - topBandTwip - bottomBandTwip) / PX_TO_TWIP) });
        }
        // « Sur toutes les pages » : les images répétées partent dans l'en-tête, le corps ne les compte plus (inlineNodesFrom).
        part.layerImages = PageLayer.collect(part.container);
        part.blocks = await bodyBlocksFrom(part.container, ctx);
      }
      ctx.sectionStart = false;
      if (!isMacro && parts.length > 1) {
        const everyPage = parts.flatMap(part => part.layerImages);
        parts.forEach(part => { part.layerImages = everyPage; });
      }
      // Un sommaire liste les titres de TOUTES les sections : il se bâtit une fois la dernière construite.
      if (ctx.deferToc) { ctx.deferToc = false; parts.forEach(part => { part.blocks = withToc(part.blocks, ctx); }); }
      // Le corps est construit : un titre posé après lui (en-tête, pied) n'a ni entrée au sommaire ni signet (tocEntryFor).
      ctx.headingBlocks = null;
      const defined = { headers: false, footers: false };
      for (const [index, part] of parts.entries()) {
        applyPage(part.orientation, part.format);
        const footer = await footerLayoutFrom(zones, ctx, bottomBandTwip);
        const section = {
          properties: sectionPropertiesFrom(zones, bottomBandTwip, footer.distanceTwip, index === 0),
          children: part.blocks.length ? part.blocks : [new docx.Paragraph('')],
        };
        // « Première page différente » ne vaut que pour la première page du document : les sections suivantes n'ont que leur variante ordinaire.
        const variants = index === 0 ? zones.variants : ['default'];
        const headerBlocks = await addHeaderFooterZones(section, zones, ctx, footer, variants);
        await addHeaders(section, variants, headerBlocks, part.layerImages, ctx);
        // Sans en-tête (ou pied) à elle, une section reprendrait celui de la précédente, images répétées comprises, bâti pour une autre page : elle en reçoit un vide.
        if (index > 0) {
          if (defined.headers && !(section.headers && section.headers.default)) section.headers = Object.assign({}, section.headers, { default: new docx.Header({ children: [new docx.Paragraph('')] }) });
          if (defined.footers && !(section.footers && section.footers.default)) section.footers = Object.assign({}, section.footers, { default: new docx.Footer({ children: [new docx.Paragraph('')] }) });
        }
        defined.headers = defined.headers || !!section.headers;
        defined.footers = defined.footers || !!section.footers;
        sections.push(section);
      }
    } finally { applyPage(documentOrientation); anchorBookmarks = null; }
    const doc = { sections, footnotes: ctx.footnotes, defaultTabStop: TabIndent.STOP_TWIPS };
    if (ctx.numberingConfigs.length) doc.numbering = { config: ctx.numberingConfigs };
    // La taille du texte de l'éditeur est celle du document : sans elle, Word compte 10 pt pour la marque d'un paragraphe (la hauteur d'une ligne vide, le texte d'un style sans taille) et la réimportation écrit 10 pt sur chaque paragraphe.
    // Les styles « Titre 1 » à « Titre 6 » disent aussi la taille et le gras de l'éditeur (les séries de caractères les redisent) : sans eux, le style de Word garde ses 16 pt et son thème, et la marque d'un titre vide ou le texte d'un titre
    // sans taille en reprendraient les valeurs.
    const headingStyles = {};
    Object.keys(HEADING_HALF_PT).forEach((tag) => { headingStyles['heading' + tag.slice(1)] = { run: { font: BODY_FONT, size: HEADING_HALF_PT[tag], bold: true, color: 'auto' } }; });
    doc.styles = { default: Object.assign({ document: { run: { font: BODY_FONT, size: DEFAULT_HALF_PT } } }, headingStyles) };
    const paragraphStyles = (ctx.hasToc ? tocParagraphStyles(ctx.tocOptions) : []).concat(ctx.hasQuote ? [quoteParagraphStyle()] : []);
    if (paragraphStyles.length) doc.styles.paragraphStyles = paragraphStyles;
    const file = new docx.Document(doc);
    // docx.js écrit numbering.xml AVANT les en-têtes et les pieds : l'instance d'une liste posée dans l'un d'eux n'y serait pas déclarée, le paragraphe
    // pointerait vers un numId inconnu et Word n'afficherait ni puce ni numéro. Chaque instance est donc créée ici, avant la mise en fichier
    // (docx.js ignore un doublon : celles du corps, créées à leur tour à l'écriture du document, ne changent pas).
    ctx.numberingConfigs.forEach(config => file.Numbering.createConcreteNumberingInstance(config.reference, 0));
    file.ppWaterfalls = ctx.waterfalls;
    file.ppDecorative = !!ctx.decorative;
    file.ppToc = !!ctx.hasToc;
    return file;
  }

  async function getDocxBlobForRecord(htmlContent, tableId, record, filenameTemplate, headerFooterData, marginsTwip) {
    // Réglage « Accessibilité » allumé : les images sans texte alternatif, que ce Word écrit, sont signalées une fois (js/alt-reminder.js).
    await AltReminder.confirmExport(htmlContent, headerFooterData);
    setPageMarginsTwip(marginsTwip);
    await ensureDocxLibLoaded();
    const { resolvedHtml, filename, resolvedHeaderFooterData } = await ExportCommon.resolveRecord(htmlContent, tableId, record, filenameTemplate, headerFooterData);
    const doc = await buildDocxDocument(resolvedHtml, resolvedHeaderFooterData);
    const blob = await finishDocxToc(await finishDocxDecorative(await finishDocxWaterfalls(await docx.Packer.toBlob(doc), doc.ppWaterfalls || []), doc.ppDecorative), doc.ppToc);
    return { blob, filename };
  }
  async function exportCurrentRecord(htmlContent, tableId, record, filenameTemplate, headerFooterData, marginsTwip) {
    const { blob, filename } = await getDocxBlobForRecord(htmlContent, tableId, record, filenameTemplate, headerFooterData, marginsTwip);
    ExportCommon.downloadBlob(blob, (filename || 'publipostage') + '.docx');
  }

  return { exportCurrentRecord, getDocxBlobForRecord, ensureDocxLibLoaded, ensureDocxChartsLoaded, chartOptionsFromModel, chartPartsOf, waterfallOf };
})();
