// Réglages de page par modèle : marges, orientation, format, filigrane. Même esprit que HeaderFooterPreview (brouillon en mémoire, persistance
// déléguée à Templates.save). Source de vérité unique pour la largeur de contenu, consommée par l'aperçu A4 (CSS), js/pdf-export.js et
// js/docx-export.js.
//
// Tout voyage dans le même JSON de la colonne Margins de Templates, sans colonne Grist de plus, et un modèle enregistré avant un réglage se recharge
// à l'identique :
// - les quatre marges (mm) ;
// - `orientation` : portrait ou paysage (absente = portrait). Les dimensions de la page courante se lisent par getPageSize*() et getContent*Mm() ;
//   A4_WIDTH_MM / A4_HEIGHT_MM restent celles du A4 portrait ;
// - `orientationAuto` : « Selon chaque modèle », le réglage d'un macro-modèle dont les pages suivent le sens de chaque modèle qu'il assemble (la clé n'existe que posée ;
//   absente = le sens ci-dessus est imposé à tous les modèles, comme avant). `orientation` y reste portrait : le sens de chaque page est dit par le HTML assemblé
//   (js/macro-templates.js, js/page-sections.js), les marges restent celles du macro-modèle et le format aussi, sauf pour une présentation assemblée, qui garde sa page de diapositive ;
// - `format` : A3, A4, A5 ou A6 (absente = A4). FORMATS est la seule table des formats : millimètres (l'écran), points (pdfmake) et twips (Word) y
//   sont écrits côte à côte, dans le sens portrait, avec le nom que pdfmake et jsPDF donnent au format ; un format de plus est une ligne de cette
//   table ;
// - format libre (largeur x hauteur saisies en cm, fenêtre « Format libre… » du menu Page) : `format` porte alors la dimension elle-même,
//   « LARGEURxHAUTEUR » en millimètres, côté court d'abord (le sens portrait, comme FORMATS) et au dixième de millimètre : « 37x70 » est une page de
//   3,7 x 7 cm, que `orientation` tourne en paysage. Chaque moteur qui lit le format par formatOf / pageSize*For (aperçu, Lecture, PDF, Word,
//   assemblage avant impression) le suit sans autre changement. Une dimension égale à celle d'un format de FORMATS (21 x 29,7 cm) redevient ce format
//   : le menu le coche, rien n'est enregistré en double ;
// - `watermark` : un texte en travers de chaque page, propre au modèle (absent = pas de filigrane). Ce module le garde et le borne
//   (normalizeWatermark) ; sa géométrie et son dessin sont à js/page-layer.js ;
// - `wordLayout` : « mise en page comme Word », posée par l'import d'un fichier Word (absente = la mise en page de l'éditeur, comme toujours). Elle dit que ce document se coupe en pages comme Word : l'en-tête et le pied de page
//   logés dans la marge (à `header` et `footer` mm du bord de la feuille), les retours à la ligne et les coupures de page à la ligne près (veuves et orphelines), l'espace de fin de ligne qui dépasse sans compter. Ce module la garde et la borne
//   (normalizeWordLayout) ; js/word-layout.js la lit pour chaque mesure ;
// - `colors` : les couleurs personnalisées du modèle, la rangée « Couleurs du modèle » des menus de couleur (absente = aucune). Ce module les garde
//   et les borne (normalizeCustomColors) ; js/color-store.js les ajoute et les retire, js/color-palette.js les montre ;
// - `textFormats` : les mises en forme gardées du modèle, la rangée « Mises en forme du modèle » du menu du pinceau (absente = aucune). Ce module les
//   garde et en borne la forme (normalizeCustomFormats) ; js/format-slots.js les juge, les ajoute et les retire, js/format-slots-menu.js les montre.
// - `theme` : le thème d'une présentation, ses couleurs et ses polices (absent = pas de thème, la présentation d'avant). Ce module le garde, js/slide-theme.js le borne (SlideTheme.normalize), l'éditeur
//   et les sorties le montrent ; la fenêtre « Thème… » de l'extension « diapositives » le règle.
const PageLayout = (function () {
  // Les nombres de la page : A4, sens, unités (mm, pt, px, twip), marge par défaut, bandes réservées, planchers. Des constantes, sans état.
  const Units = (function () {
    const A4_WIDTH_MM = 210;
    const A4_HEIGHT_MM = 297;
    const PORTRAIT = 'portrait';
    const LANDSCAPE = 'landscape';
    // Largeur de la feuille A4 portrait à l'écran (210 mm à 96 dpi, arrondis au centième vers le haut), la valeur de repli de css/editor-v2.css.
    const PORTRAIT_SHEET_WIDTH_PX = 793.71;
    const MM_TO_PT = 72 / 25.4; // ~2.8346
    const MM_TO_TWIP = 1440 / 25.4; // ~56.6929
    const PT_TO_PX = 96 / 72;
    const MM_TO_PX = MM_TO_PT * PT_TO_PX;
    // La marge par défaut : celle d'un modèle sans réglage de marges, et le repli de js/pdf-export.js et js/docx-export.js quand on les appelle sans
    // marges. 28 pt, que DEFAULT_MARGIN_MM convertit exactement.
    const DEFAULT_MARGIN_PT = 28;
    const DEFAULT_MARGIN_MM = DEFAULT_MARGIN_PT / MM_TO_PT;
    // Gouttière entre les deux colonnes d'une zone twoColumnsZone : `gap: 16px` dans css/editor-v2.css (éditeur et mode Lecture). Exposée ici pour que
    // js/editor-nodes.js (popover mm), js/pdf-export.js et js/docx-export.js partent du même nombre.
    const COLUMN_GAP_PX = 16;
    // La bande qu'un en-tête (sous la marge du haut) ou un pied (au-dessus de la marge du bas) réserve sur chaque page dès que l'une de ses variantes a
    // du contenu : un plafond fixe de 60 px plus un écart de 10 pt, jamais la hauteur rendue du texte. L'éditeur, la Lecture, le PDF et le Word la
    // réservent à l'identique : mesurée sur le texte, elle décalerait tout le corps, images en calque comprises, d'un rendu à l'autre.
    const HEADER_FOOTER_ZONE_PX = 60;
    const HEADER_FOOTER_GAP_PT = 10;
    const HEADER_FOOTER_GAP_PX = HEADER_FOOTER_GAP_PT * PT_TO_PX;
    const HEADER_FOOTER_BAND_PX = HEADER_FOOTER_ZONE_PX + HEADER_FOOTER_GAP_PX;
    // La zone ne grandit jamais : ce que son contenu a de plus que ses 60 px est coupé net, dans l'éditeur, la Lecture, le PDF et le Word, et ne
    // décale rien du corps de la page. Un pixel de tolérance : la hauteur d'un fragment mesurée dans le navigateur et celle qu'un moteur d'export compose
    // ne s'accordent pas au pixel près. `zoneOverflowPx` rend de combien de pixels le contenu dépasse (0 s'il tient).
    const HEADER_FOOTER_OVERFLOW_TOLERANCE_PX = 1;
    // La place qu'un bloc laisse au moins au bas d'une page pour y tenir, dans l'éditeur, la Lecture et ce que le PDF en garde (coupure des blocs de premier niveau, des zones à deux colonnes et des
    // tableaux). Le PDF (pdfmake) compose ses lignes au point près et garde un paragraphe d'une pièce quand il tient EXACTEMENT : à quelques dixièmes de pixel du bas de la page, un navigateur qui
    // le dit juste posé et un PDF qui le passe à la suivante (ou l'inverse) ne s'accordent pas, et tout ce qui suit change de page, ligne à ligne. Un bloc qui tient à moins que cela près passe donc
    // à la page suivante dès l'aperçu, que le PDF le garde ou non (js/pdf-export.js:readerCutRule le lui fait passer) : la Lecture et le PDF coupent alors au même endroit.
    const PAGE_FIT_SLACK_PX = 0.5;
    function zoneOverflowPx(contentHeightPx) {
      const over = contentHeightPx - HEADER_FOOTER_ZONE_PX;
      return over > HEADER_FOOTER_OVERFLOW_TOLERANCE_PX ? Math.ceil(over) : 0;
    }
    // Un fragment d'en-tête ou de pied montre quelque chose s'il a du texte (un numéro de page, une variable ou une puce en portent un), une image, un tableau
    // (même vide, son quadrillage se voit : « Terminer » ne le jette pas) ou une ligne horizontale (le trait se voit seul) ; une zone vide ne réserve rien.
    function hasZoneContent(html) { return !!html && (!!html.replace(/<[^>]*>/g, '').trim() || /<(img|table|hr)[\s>/]/i.test(html)); }
    // Plancher de surface imprimable. Sans lui, deux marges opposées un peu généreuses (150 + 80 par exemple) donnent une largeur de contenu négative :
    // la zone de saisie s'effondre, les colonnes en mm deviennent absurdes et pdfmake reçoit une largeur de page négative. 20 mm, à peu près la largeur
    // d'une étiquette, ne gêne aucun usage réel et laisse le document manipulable.
    const MIN_CONTENT_MM = 20;
    // Les marges d'un modèle neuf (9,9 mm) ne tiennent pas dans une étiquette : 70 x 37 mm n'y garde que 50 x 20 mm de texte, et l'éditeur coupe en 7
    // pages ce que le PDF fait tenir en 5. Quand la saisie d'une page de moins de SMALL_PAGE_MM de côté court trouve les quatre marges encore à leur
    // valeur d'origine, elles passent à SMALL_PAGE_MARGIN_MM ; des marges déjà réglées par la personne ne sont jamais touchées. Une page de moins de
    // HEADER_FOOTER_MIN_HEIGHT_MM de haut ne reçoit plus de nouvel en-tête ni de nouveau pied : leurs bandes réservées (60 px et leur air, chacune) la
    // mangeraient.
    const SMALL_PAGE_MM = 60;
    const SMALL_PAGE_MARGIN_MM = 3;
    const HEADER_FOOTER_MIN_HEIGHT_MM = 80;
    return {
      A4_WIDTH_MM, A4_HEIGHT_MM, PORTRAIT, LANDSCAPE, PORTRAIT_SHEET_WIDTH_PX, MM_TO_PT, MM_TO_TWIP, PT_TO_PX, MM_TO_PX, DEFAULT_MARGIN_PT, DEFAULT_MARGIN_MM,
      COLUMN_GAP_PX, HEADER_FOOTER_ZONE_PX, HEADER_FOOTER_GAP_PT, HEADER_FOOTER_GAP_PX, HEADER_FOOTER_BAND_PX, HEADER_FOOTER_OVERFLOW_TOLERANCE_PX, PAGE_FIT_SLACK_PX, zoneOverflowPx, hasZoneContent, MIN_CONTENT_MM,
      SMALL_PAGE_MM, SMALL_PAGE_MARGIN_MM, HEADER_FOOTER_MIN_HEIGHT_MM,
    };
  })();
  const {
    A4_WIDTH_MM, A4_HEIGHT_MM, PORTRAIT, LANDSCAPE, PORTRAIT_SHEET_WIDTH_PX, MM_TO_PT, MM_TO_TWIP, PT_TO_PX, MM_TO_PX, DEFAULT_MARGIN_PT, DEFAULT_MARGIN_MM,
    COLUMN_GAP_PX, HEADER_FOOTER_ZONE_PX, HEADER_FOOTER_GAP_PT, HEADER_FOOTER_GAP_PX, HEADER_FOOTER_BAND_PX, HEADER_FOOTER_OVERFLOW_TOLERANCE_PX, PAGE_FIT_SLACK_PX, zoneOverflowPx: plainZoneOverflowPx, hasZoneContent, MIN_CONTENT_MM,
    SMALL_PAGE_MM, SMALL_PAGE_MARGIN_MM, HEADER_FOOTER_MIN_HEIGHT_MM,
  } = Units;
  // Un en-tête ou un pied de page qui dépasse sa bande de 60 px est coupé (plafond de la page de l'éditeur) ; dans un document « comme Word » (`wordLayout`) la zone a la hauteur de son contenu, rien ne dépasse.
  function zoneOverflowPx(contentHeightPx) { return marginsDraft.wordLayout ? 0 : plainZoneOverflowPx(contentHeightPx); }

  // Les formats de page : la table des formats proposés, le format libre « LARGEURxHAUTEUR » et la lecture d'un identifiant de format.
  const Formats = (function () {
    // Formats proposés, dans l'ordre du menu de la barre. Dimensions du portrait : mm (écran), pt (pdfmake : standardPageSizes) et twips (Word),
    // écrites telles quelles plutôt que converties les unes des autres (A4 = 595.28 x 841.89 pt et 11906 x 16838 twips, comme pdfmake et Word).
    // `pdfName` : le nom que pdfmake (`pageSize`) et jsPDF (`format`, en minuscules) donnent à ce format.
    const FORMATS = [
      { id: 'A3', pdfName: 'A3', widthMm: 297, heightMm: 420, widthPt: 841.89, heightPt: 1190.55, widthTwip: 16838, heightTwip: 23811 },
      { id: 'A4', pdfName: 'A4', widthMm: 210, heightMm: 297, widthPt: 595.28, heightPt: 841.89, widthTwip: 11906, heightTwip: 16838 },
      { id: 'A5', pdfName: 'A5', widthMm: 148, heightMm: 210, widthPt: 419.53, heightPt: 595.28, widthTwip: 8391, heightTwip: 11906 },
      { id: 'A6', pdfName: 'A6', widthMm: 105, heightMm: 148, widthPt: 297.64, heightPt: 419.53, widthTwip: 5953, heightTwip: 8391 },
    ];
    const DEFAULT_FORMAT = 'A4';
    // Format libre : chaque côté est borné à [CUSTOM_MIN_MM, CUSTOM_MAX_MM]. Le plancher est celui de la surface imprimable (une page plus petite
    // n'aurait plus de zone de saisie) ; le plafond, 22 pouces = 558,8 mm, est la plus grande page que Word accepte (31680 twips) : au-delà, le .docx
    // serait refusé à l'ouverture.
    const CUSTOM_MIN_MM = MIN_CONTENT_MM;
    const CUSTOM_MAX_MM = 558.8;
    const CUSTOM_ID = /^(\d{1,3}(?:\.\d)?)x(\d{1,3}(?:\.\d)?)$/;
    // La page d'une diapositive (une présentation, js/slides-entry.js) : 19,05 x 33,87 cm, le 16:9 « grand écran » de PowerPoint (7,5 x 13,333 pouces), écrite comme un format libre, côté
    // court d'abord : chaque moteur la suit sans autre changement, et une version qui ne connaît pas les présentations la lit à la même taille. Une présentation la pose en paysage ; les phrases
    // de l'interface la nomment « 16:9 » (formatLabel), dans tout modèle qui a cette page.
    const SLIDE_FORMAT = '190.5x338.7';
    // Les rapports que le menu Page d'une présentation propose (js/orientation-toggle.js) : la page en paysage, largeur:hauteur, tous à la hauteur de SLIDE_FORMAT (19,05 cm, 7,5 pouces) pour que le texte garde sa taille d'un rapport
    // à l'autre. 16:9 est SLIDE_FORMAT et 4:3 le « Standard » de PowerPoint (25,4 x 19,05 cm) ; chacun s'écrit comme un format libre, côté court d'abord, donc se lit, s'enregistre et s'exporte comme lui.
    const SLIDE_RATIOS = [
      { id: SLIDE_FORMAT, ratio: '16:9' },
      { id: '190.5x254', ratio: '4:3' },
      { id: '190.5x304.8', ratio: '16:10' },
      { id: '190.5x190.5', ratio: '1:1' },
    ];

    // Un côté de format libre : au dixième de millimètre, borné. `dimText` l'écrit sans zéro inutile (« 37 », « 70.5 ») : c'est ce texte, et lui seul,
    // qui entre dans l'identifiant.
    function clampDim(mm) { return Math.min(CUSTOM_MAX_MM, Math.max(CUSTOM_MIN_MM, Math.round(mm * 10) / 10)); }
    function dimText(mm) { return String(Math.round(mm * 10) / 10); }

    // Tout format inconnu (clé absente, JSON abîmé, format d'une version plus récente) est l'A4. Casse ignorée : 'a5' est A5. Un identifiant « LxH »
    // (format libre) est lu, ses côtés bornés et remis côté court d'abord ; s'il égale un format de FORMATS, c'est ce format. Le format libre n'a pas
    // de nom pour pdfmake (`pdfName` nul : les dimensions en points sont passées telles quelles, cf. pdfPageNameFor).
    function formatOf(value) {
      const raw = typeof value === 'string' ? value.trim() : '';
      const preset = FORMATS.find(f => f.id === raw.toUpperCase());
      if (preset) return preset;
      const match = CUSTOM_ID.exec(raw.toLowerCase());
      if (match) {
        const sideA = clampDim(Number(match[1]));
        const sideB = clampDim(Number(match[2]));
        const widthMm = Math.min(sideA, sideB);
        const heightMm = Math.max(sideA, sideB);
        const same = FORMATS.find(f => f.widthMm === widthMm && f.heightMm === heightMm);
        if (same) return same;
        return {
          id: dimText(widthMm) + 'x' + dimText(heightMm), pdfName: null, custom: true, widthMm, heightMm,
          widthPt: widthMm * MM_TO_PT, heightPt: heightMm * MM_TO_PT, widthTwip: Math.round(widthMm * MM_TO_TWIP), heightTwip: Math.round(heightMm * MM_TO_TWIP),
        };
      }
      return FORMATS.find(f => f.id === DEFAULT_FORMAT);
    }
    function normalizeFormat(value) { return formatOf(value).id; }
    function isCustomFormat(value) { return !!formatOf(value).custom; }
    // Le rapport (« 16:9 ») de la page d'une diapositive, ou '' pour tout autre format ; est-ce la page d'une diapositive ? (js/page-zoom.js et js/reader-mode.js la montrent en entier.)
    function slideRatioOf(value) { const id = formatOf(value).id; const found = SLIDE_RATIOS.find(r => r.id === id); return found ? found.ratio : ''; }
    function isSlideFormat(value) { return slideRatioOf(value) !== ''; }
    function getSlideRatios() { return SLIDE_RATIOS.map(r => ({ id: r.id, ratio: r.ratio })); }

    // Les formats proposés (copie : le menu de la barre les lit ici, il n'en écrit aucun). Dimensions du portrait. Seuls ceux de FORMATS : le format
    // libre n'est pas une ligne de la table, il a sa propre ligne du menu (« Format libre… ») et sa fenêtre.
    function getFormats() { return FORMATS.map(f => ({ id: f.id, widthMm: f.widthMm, heightMm: f.heightMm })); }
    return { DEFAULT_FORMAT, CUSTOM_MIN_MM, CUSTOM_MAX_MM, SLIDE_FORMAT, clampDim, dimText, formatOf, normalizeFormat, isCustomFormat, slideRatioOf, isSlideFormat, getSlideRatios, getFormats };
  })();
  const { DEFAULT_FORMAT, CUSTOM_MIN_MM, CUSTOM_MAX_MM, SLIDE_FORMAT, clampDim, dimText, formatOf, normalizeFormat, isCustomFormat, slideRatioOf, isSlideFormat, getSlideRatios, getFormats } = Formats;

  // La page dans chaque unité des moteurs, sans état, et le format dans les phrases de l'interface.
  const Sizes = (function () {
    // Un côté en centimètres, au centième au plus (« 7 », « 3,7 », « 7,05 ») : la virgule en français, le point en anglais - la langue de la page, que
    // js/i18n.js pose sur <html>.
    function cmText(mm) {
      const text = String(Math.round(mm * 10) / 100);
      return document.documentElement.lang === 'en' ? text : text.replace('.', ',');
    }
    // Le format dans les phrases de l'interface (« Aperçu {format} », « Page {format} en portrait ») : « A4 » pour un format de FORMATS, « 16:9 » (« 9:16 » en portrait) pour la page d'une
    // diapositive - de même « 4:3 », « 16:10 » et « 1:1 », les rapports du menu Page d'une présentation (SLIDE_RATIOS) -, « 7 × 3,7 cm » pour un autre format libre, dans le sens demandé (la page telle
    // qu'on la voit : largeur d'abord).
    function formatLabel(value, orientation) {
      const paperFormat = formatOf(value);
      if (!paperFormat.custom) return paperFormat.id;
      const landscape = orientation === LANDSCAPE;
      const ratio = slideRatioOf(paperFormat.id);
      if (ratio) return landscape ? ratio : ratio.split(':').reverse().join(':');
      return cmText(landscape ? paperFormat.heightMm : paperFormat.widthMm) + ' × ' + cmText(landscape ? paperFormat.widthMm : paperFormat.heightMm) + ' cm';
    }

    // Page en mm dans le sens demandé, sans état : les trois unités des moteurs (mm, pt, twip) se déduisent d'un même couple (sens, format).
    function pageSizeMmFor(orientation, format) {
      const paperFormat = formatOf(format);
      return orientation === LANDSCAPE ? { width: paperFormat.heightMm, height: paperFormat.widthMm } : { width: paperFormat.widthMm, height: paperFormat.heightMm };
    }
    // Dimensions de la page selon une orientation et un format donnés, sans état : les exporteurs reçoivent l'un et l'autre avec leurs marges
    // (getMarginsPt / getMarginsTwip) et en déduisent la page sans connaître l'état courant de ce module. Sans format, l'A4. Les valeurs sont celles de
    // pdfmake (A4 = 595.28 x 841.89 pt) et de Word (11906 x 16838 twips), pas des conversions de 210 x 297 mm : un modèle A4 portrait garde des
    // largeurs de contenu exactes, au centième de point.
    function pageSizePtFor(orientation, format) {
      const paperFormat = formatOf(format);
      return orientation === LANDSCAPE ? { width: paperFormat.heightPt, height: paperFormat.widthPt } : { width: paperFormat.widthPt, height: paperFormat.heightPt };
    }
    function pageSizeTwipFor(orientation, format) {
      const paperFormat = formatOf(format);
      return orientation === LANDSCAPE ? { width: paperFormat.heightTwip, height: paperFormat.widthTwip } : { width: paperFormat.widthTwip, height: paperFormat.heightTwip };
    }
    // Nom du format pour pdfmake (`pageSize`, tel quel) et jsPDF (`format`, en minuscules). Un format libre n'a pas de nom : pdfmake reçoit ses
    // dimensions en points, dans le sens portrait (`pageOrientation` les tourne lui-même, comme pour un nom).
    function pdfPageNameFor(format) {
      const paperFormat = formatOf(format);
      return paperFormat.pdfName || { width: paperFormat.widthPt, height: paperFormat.heightPt };
    }
    return { cmText, formatLabel, pageSizeMmFor, pageSizePtFor, pageSizeTwipFor, pdfPageNameFor };
  })();
  const { cmText, formatLabel, pageSizeMmFor, pageSizePtFor, pageSizeTwipFor, pdfPageNameFor } = Sizes;

  // Le filigrane d'un modèle : ses bornes et sa lecture.
  const Watermark = (function () {
    // Filigrane : { text, angle: 'diagonal' | 'horizontal', color: '#rrggbb', opacity: 0.05 à 1 } ou null. Un texte vide (ou qui n'est pas un texte)
    // n'est pas un filigrane ; les blancs se réduisent à une espace et le texte tient sur une ligne de WATERMARK_MAX_CHARS caractères au plus ; tout
    // autre réglage inconnu (JSON abîmé, version plus récente) retombe sur sa valeur par défaut, jamais sur une erreur - le gris à 20 % que Word donne
    // à ses filigranes « semi-transparents ».
    const WATERMARK_MAX_CHARS = 40;
    const WATERMARK_DEFAULT = { angle: 'diagonal', color: '#808080', opacity: 0.2 };
    const WATERMARK_MIN_OPACITY = 0.05;
    function normalizeWatermark(value) {
      if (!value || typeof value !== 'object' || typeof value.text !== 'string') return null;
      const text = value.text.replace(/\s+/g, ' ').trim().slice(0, WATERMARK_MAX_CHARS).trim();
      if (!text) return null;
      const opacity = Number(value.opacity);
      return {
        text,
        angle: value.angle === 'horizontal' ? 'horizontal' : WATERMARK_DEFAULT.angle,
        color: typeof value.color === 'string' && /^#[0-9a-f]{6}$/i.test(value.color) ? value.color.toLowerCase() : WATERMARK_DEFAULT.color,
        opacity: value.opacity != null && value.opacity !== '' && Number.isFinite(opacity) ? Math.min(1, Math.max(WATERMARK_MIN_OPACITY, Math.round(opacity * 100) / 100)) : WATERMARK_DEFAULT.opacity,
      };
    }
    return { WATERMARK_MAX_CHARS, WATERMARK_DEFAULT, normalizeWatermark };
  })();
  const { WATERMARK_MAX_CHARS, WATERMARK_DEFAULT, normalizeWatermark } = Watermark;

  // Les couleurs personnalisées d'un modèle : leur borne et leur lecture.
  const CustomColors = (function () {
    // Jusqu'à CUSTOM_COLORS_MAX codes #rrggbb, la plus récente d'abord : une rangée de la palette. Tout ce qui n'est pas un code à six chiffres, les
    // doublons et les couleurs de trop (JSON écrit à la main, version plus récente) sont écartés sans erreur.
    const CUSTOM_COLORS_MAX = 10;
    function normalizeCustomColors(value) {
      if (!Array.isArray(value)) return [];
      const colors = value.filter(color => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)).map(color => color.toLowerCase());
      return colors.filter((color, at) => colors.indexOf(color) === at).slice(0, CUSTOM_COLORS_MAX);
    }
    return { CUSTOM_COLORS_MAX, normalizeCustomColors };
  })();
  const { CUSTOM_COLORS_MAX, normalizeCustomColors } = CustomColors;

  // Les mises en forme gardées d'un modèle (js/format-slots.js) : trois emplacements au plus, renommables, rangés dans le JSON de la colonne Margins comme les couleurs
  // personnalisées. Un emplacement est { name, style, block, callout } : le nom que la personne lui donne, la mise en forme du caractère (le style de frappe, js/typing-style.js),
  // celle du paragraphe (type, niveau, alignement, interligne et espaces) et l'aspect de l'encadré qui l'entoure ({ color, icon }) ; le caractère et le paragraphe : l'un des deux peut manquer, pas les deux ; l'encadré peut manquer. Ici ne se vérifie que la FORME - un tableau de trois
  // places au plus, un nom de texte court, deux objets de taille bornée - : ce que les réglages ont le droit de valoir est jugé par FormatSlots, à la lecture et à l'écriture
  // (ce module se charge avant TypingStyle et ParagraphFormat). Une place vide est null ; les places vides de la fin ne s'écrivent pas.
  const CustomFormats = (function () {
    const CUSTOM_FORMATS_MAX = 3;
    const CUSTOM_FORMAT_NAME_MAX = 40;
    const CUSTOM_FORMAT_JSON_MAX = 2000;
    const isPlain = value => !!value && typeof value === 'object' && !Array.isArray(value);
    function normalizeFormatSlot(slot) {
      if (!isPlain(slot) || typeof slot.name !== 'string') return null;
      const name = slot.name.replace(/\s+/g, ' ').trim().slice(0, CUSTOM_FORMAT_NAME_MAX).trim();
      const style = isPlain(slot.style) ? slot.style : null;
      const block = isPlain(slot.block) ? slot.block : null;
      const callout = isPlain(slot.callout) ? slot.callout : null;
      if (!name || (!style && !block)) return null;
      // Les clés d'un côté absent ne sont pas écrites : un emplacement n'a que ce qu'il garde.
      const slim = { name };
      if (style) slim.style = style;
      if (block) slim.block = block;
      if (callout) slim.callout = callout;
      let copy;
      try { copy = JSON.stringify(slim); } catch (error) { return null; }
      return copy.length <= CUSTOM_FORMAT_JSON_MAX ? JSON.parse(copy) : null;
    }
    function normalizeCustomFormats(value) {
      if (!Array.isArray(value)) return [];
      const slots = value.slice(0, CUSTOM_FORMATS_MAX).map(normalizeFormatSlot);
      while (slots.length && !slots[slots.length - 1]) slots.pop();
      return slots;
    }
    return { CUSTOM_FORMATS_MAX, CUSTOM_FORMAT_NAME_MAX, normalizeCustomFormats };
  })();
  const { CUSTOM_FORMATS_MAX, CUSTOM_FORMAT_NAME_MAX, normalizeCustomFormats } = CustomFormats;

  // La mise en page « comme Word » : { header, footer } = la distance de l'en-tête et du pied au bord de la feuille, en mm (la valeur de `w:pgMar` de Word, 12,5 mm par défaut), et si besoin `clear` / `clearFirst` (voir plus bas), ou null (absente, illisible).
  function normalizeWordLayout(value) {
    if (!value || typeof value !== 'object') return null;
    const clamp = (v, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(60, Math.max(0, Math.round(n * 100) / 100)) : d; };
    const out = { header: clamp(value.header, 12.5), footer: clamp(value.footer, 12.5) };
    // `kerning` : le texte du fichier est crénelé (`w:kern`) ou non ; absent (un document importé avant ce réglage), le navigateur crène comme toujours.
    if (typeof value.kerning === 'boolean') out.kerning = value.kerning;
    // `clear` : jusqu'où le corps descend depuis le haut de la feuille, sous les images d'un en-tête que Word habille (haut et bas) ; `clearFirst` : la même chose pour la première page quand elle a son propre en-tête (0 : rien).
    const distance = (v) => { const n = Number(v); return v !== null && v !== undefined && v !== '' && Number.isFinite(n) && n >= 0 ? Math.min(200, Math.round(n * 100) / 100) : null; };
    if (distance(value.clear) > 0) out.clear = distance(value.clear);
    if (distance(value.clearFirst) !== null) out.clearFirst = distance(value.clearFirst);
    return out;
  }

  function emptyMargins() {
    return { top: DEFAULT_MARGIN_MM, right: DEFAULT_MARGIN_MM, bottom: DEFAULT_MARGIN_MM, left: DEFAULT_MARGIN_MM, orientation: PORTRAIT, format: DEFAULT_FORMAT };
  }

  // La page d'un macro-modèle neuf : les marges par défaut et « Selon chaque modèle » (chaque modèle assemblé garde le sens de sa page ; « Portrait » et « Paysage », dans le menu
  // Page, l'imposent à tous). Un macro-modèle déjà enregistré n'est jamais réécrit ainsi : sa page, sans ce réglage, reste son sens imposé.
  function newMacroMarginsMm() { return Object.assign(emptyMargins(), { orientationAuto: true }); }

  let marginsDraft = emptyMargins();

  function getMarginsMm() {
    // Les quatre marges (mm), l'orientation, le format, le filigrane et les couleurs : js/main.js passe cet objet tel quel à Templates.save (colonne Margins) et
    // Templates.loadAll le rend dans `marginsMm`, si bien que le sens et le format voyagent avec les marges sans appel de plus aux trois sites
    // d'enregistrement.
    return marginsDraft;
  }

  function normalizeOrientation(value) {
    // Toute valeur autre que 'landscape' (clé absente, JSON abîmé, ancienne version) est le portrait.
    return value === LANDSCAPE ? LANDSCAPE : PORTRAIT;
  }

  function clampPair(a, b, dimension) {
    // Chaque côté est d'abord ramené dans [0, max], puis la paire est réduite proportionnellement si elle dépasse - un résultat déterministe et
    // indépendant de l'ordre de saisie (contrairement à un rabot du seul dernier côté modifié, qui donnerait deux états différents pour les deux mêmes
    // saisies).
    const max = dimension - MIN_CONTENT_MM;
    let x = Math.max(0, Math.min(max, Number.isFinite(a) ? a : 0));
    let y = Math.max(0, Math.min(max, Number.isFinite(b) ? b : 0));
    const sum = x + y;
    if (sum > max) { const k = max / sum; x *= k; y *= k; }
    return [x, y];
  }

  function pageSizeMm(orientation, format) { return pageSizeMmFor(orientation, format); }

  // Les quatre marges de `sides` bornées pour une page : clampPair sur chaque paire, sur la largeur et la hauteur de `page`, ou sur `limit` quand il est donné (« Selon chaque modèle », cf. setMarginsMm).
  function boundSides(sides, page, limit) {
    const [left, right] = clampPair(sides.left, sides.right, limit || page.width);
    const [top, bottom] = clampPair(sides.top, sides.bottom, limit || page.height);
    return { top, right, bottom, left };
  }

  // Ce que deviendraient ces marges sur la page d'à présent si setMarginsMm les posait (le même rabot), sans rien poser : un préréglage de l'onglet Marges (js/settings.js) sait ainsi s'il est celui en place même
  // sur une page trop petite pour lui, où le plancher de surface imprimable le réduit. Un côté absent garde celui d'à présent.
  function boundedMarginsMm(sides) {
    const page = pageSizeMm(marginsDraft.orientation, marginsDraft.format);
    return boundSides(Object.assign({}, marginsDraft, sides), page, isOrientationAuto() ? Math.min(page.width, page.height) : null);
  }

  function setMarginsMm(data) {
    // data = { top, right, bottom, left, orientation, format } en mm, ou null/undefined (repli sur les marges par défaut, en portrait A4). Toute clé
    // manquante retombe individuellement sur le défaut plutôt que sur 0 : un objet partiel reste sûr à passer (sans `orientation`, c'est le portrait ;
    // sans `format`, l'A4). Les valeurs sont bornées (cf. clampPair, sur les dimensions de la page de ce sens et de ce format) : `getMarginsMm()` peut
    // donc rendre autre chose que ce qui a été passé, et c'est cette valeur bornée qui fait foi partout (aperçu, exports, champs de l'onglet Réglages).
    const merged = data && typeof data === 'object' ? Object.assign(emptyMargins(), data) : emptyMargins();
    // « Selon chaque modèle » (macro-modèle seulement, cf. isOrientationAuto) : la page du macro-modèle n'a pas de sens à elle, son brouillon reste en portrait ; ses marges sont
    // bornées sur le côté COURT du format, pour qu'elles tiennent dans la page de chaque modèle assemblé, portrait ou paysage.
    const auto = merged.orientationAuto === true;
    const orientation = auto ? PORTRAIT : normalizeOrientation(merged.orientation);
    const format = normalizeFormat(merged.format);
    const page = pageSizeMm(orientation, format);
    const { top, right, bottom, left } = boundSides(merged, page, auto ? Math.min(page.width, page.height) : null);
    marginsDraft = { top, right, bottom, left, orientation, format };
    // Comme le filigrane : la clé n'existe que pour un macro-modèle qui a ce réglage, un modèle enregistré avant lui se recharge à l'identique (sens imposé).
    if (auto) marginsDraft.orientationAuto = true;
    // La clé n'existe que pour un modèle qui a un filigrane : l'objet d'un modèle sans filigrane ne porte aucune clé en plus.
    const watermark = normalizeWatermark(merged.watermark);
    if (watermark) marginsDraft.watermark = watermark;
    // Idem pour la mise en page « comme Word » : la clé n'existe que pour un document venu d'un fichier Word.
    const wordLayout = normalizeWordLayout(merged.wordLayout);
    if (wordLayout) marginsDraft.wordLayout = wordLayout;
    // Idem pour les couleurs personnalisées : la clé n'existe que pour un modèle qui en a.
    const colors = normalizeCustomColors(merged.colors);
    if (colors.length) marginsDraft.colors = colors;
    // Et pour les mises en forme gardées du modèle : la clé n'existe que pour un modèle qui en a.
    const textFormats = normalizeCustomFormats(merged.textFormats);
    if (textFormats.length) marginsDraft.textFormats = textFormats;
    // Et pour le thème d'une présentation : la clé n'existe que pour un modèle qui en a un (js/slide-theme.js le borne).
    const theme = typeof SlideTheme !== 'undefined' ? SlideTheme.normalize(merged.theme) : null;
    if (theme) marginsDraft.theme = theme;
    applyToPreviewCss();
  }

  function getOrientation() { return marginsDraft.orientation; }
  function isLandscape() { return marginsDraft.orientation === LANDSCAPE; }
  // « Selon chaque modèle » : le réglage d'un macro-modèle (js/macro-templates.js) dont les pages suivent le sens de chaque modèle assemblé, portrait, paysage ou grille, au lieu d'un sens
  // imposé à tous. Sans ce réglage (un document, une grille, un macro-modèle fait avant lui), le sens de la page est le seul sens de tout le document, comme toujours. Le brouillon d'un macro-modèle
  // dans ce mode reste en portrait (cf. setMarginsMm) : il ne dit rien du sens des pages, ce sont les repères du HTML assemblé qui le disent (js/page-sections.js).
  function isOrientationAuto() { return marginsDraft.orientationAuto === true; }
  // Les plafonds des marges, en mm : la dimension de la page dans son sens (haut et bas sur la hauteur, gauche et droite sur la largeur) ; « Selon chaque modèle » les plafonne sur le côté
  // court du format, pour les deux paires. js/settings.js en fait le `max` de ses champs.
  function getMarginLimitsMm() {
    const page = getPageSizeMm();
    const short = Math.min(page.width, page.height);
    return isOrientationAuto() ? { top: short, bottom: short, left: short, right: short } : { top: page.height, bottom: page.height, left: page.width, right: page.width };
  }
  function getFormat() { return marginsDraft.format; }
  function getFormatLabel() {
    // Le format de la page courante dans les phrases de l'interface (cf. formatLabel) : « A4 », ou « 7 × 3,7 cm » pour un format libre, dans le sens de
    // la page.
    return formatLabel(marginsDraft.format, marginsDraft.orientation);
  }
  function getSheetWidthPx() {
    // Largeur de la feuille à l'écran (px CSS) : celle que `--pp-page-width` donne à la feuille de l'éditeur, à celle de la Lecture et aux espaceurs
    // d'en-tête et de pied (css/editor-v2.css), et que js/main.js lit pour le facteur d'ajustement. L'A4 portrait vaut 793.71
    // (PORTRAIT_SHEET_WIDTH_PX), pas getPageSizePx().width (793.7008) : sa feuille et son facteur d'ajustement ne changent pas d'un centième. Tout
    // autre couple (sens, format) : la largeur de la page en mm, au centième de pixel (A4 paysage 1122.52, A5 portrait 559.37...).
    if (marginsDraft.orientation === PORTRAIT && marginsDraft.format === DEFAULT_FORMAT) return PORTRAIT_SHEET_WIDTH_PX;
    return Math.round(getPageSizePx().width * 100) / 100;
  }

  function announcePageLayoutChanged() {
    // `pp:pageLayoutChanged` : émis seulement quand l'orientation ou le format change réellement (pas à chaque setMarginsMm : charger un modèle
    // l'appelle alors que l'éditeur contient encore le modèle précédent, et js/main.js rafraîchit lui-même juste après avoir posé le nouveau).
    // js/main.js y rafraîchit le facteur d'ajustement, la pagination, la grille des images en calque et la Lecture ; le bouton et le menu
    // (js/orientation-toggle.js) ne rafraîchissent rien eux-mêmes.
    document.dispatchEvent(new CustomEvent('pp:pageLayoutChanged', { detail: { orientation: marginsDraft.orientation, format: marginsDraft.format, orientationAuto: marginsDraft.orientationAuto === true } }));
  }
  function setOrientation(orientation) {
    // Change l'orientation en gardant les 4 marges (re-bornées pour la nouvelle page). Ne touche ni à l'aperçu, ni à la pagination, ni aux exports :
    // l'appelant rafraîchit ce qu'il affiche (Editor.refreshLayout) et marque le brouillon modifié (événement pp:marginsChanged, cf. js/settings.js).
    // Choisir un sens, c'est l'imposer : un macro-modèle « Selon chaque modèle » le quitte (setOrientationAuto le rétablit).
    const next = normalizeOrientation(orientation);
    if (next === marginsDraft.orientation && !isOrientationAuto()) return;
    setMarginsMm(Object.assign({}, marginsDraft, { orientation: next, orientationAuto: false }));
    announcePageLayoutChanged();
  }
  function setOrientationAuto(on) {
    // Pose (ou retire) « Selon chaque modèle » en gardant les marges (re-bornées, cf. setMarginsMm) et le format. Même contrat que setOrientation : ne rafraîchit rien, annonce
    // `pp:pageLayoutChanged` quand le réglage change (la Lecture et les exports assemblent un autre HTML), l'appelant marque le brouillon modifié (pp:marginsChanged). Retirer le réglage
    // laisse la page en portrait : le sens qu'on lui impose ensuite est un choix de la personne (setOrientation). Rend vrai si quelque chose a changé.
    const next = on === true;
    if (next === isOrientationAuto()) return false;
    setMarginsMm(Object.assign({}, marginsDraft, { orientationAuto: next }));
    announcePageLayoutChanged();
    return true;
  }

  function withPage(page, fn) {
    // Le temps d'un calcul synchrone, la page a ce sens et ce format (`page` : `{ orientation, format }`, un format absent ou nul garde celui du brouillon ; mêmes marges, même
    // filigrane) : tout ce qui lit PageLayout - taille de la page, largeur de la feuille, marges en pixels - le voit, sans écrire dans le brouillon, sans toucher à l'aperçu ni
    // annoncer de changement. C'est ce que fait la Lecture d'un macro-modèle aux pages mêlées (js/reader-mode.js) pour mesurer et mettre en page chaque section dans la sienne :
    // une page paysage au milieu de pages portrait, la diapositive 16:9 d'une présentation au milieu de pages A4. Rend ce que rend `fn`, et rend toujours le brouillon tel qu'il
    // était, même si `fn` lève une exception. Les marges ne sont pas rabotées pour la page d'un autre format : ce sont celles du brouillon, pour toutes les pages.
    const saved = marginsDraft;
    marginsDraft = Object.assign({}, saved, { orientation: normalizeOrientation(page && page.orientation), format: page && page.format ? normalizeFormat(page.format) : saved.format });
    try { return fn(); } finally { marginsDraft = saved; }
  }
  function withOrientation(orientation, fn) {
    // La même chose pour le seul sens : le format reste celui du brouillon.
    return withPage({ orientation }, fn);
  }

  function setFormat(format) {
    // Change le format en gardant le sens et les 4 marges en millimètres (re-bornées pour la nouvelle page, comme au changement de sens : une marge de
    // 100 mm à gauche ne tient plus dans une page A6 de 105 mm, et ne revient pas au retour en A4). Même contrat que setOrientation : ne rafraîchit
    // rien, annonce `pp:pageLayoutChanged` si le format change, l'appelant marque le brouillon modifié (pp:marginsChanged).
    const next = normalizeFormat(format);
    if (next === marginsDraft.format) return;
    setMarginsMm(Object.assign({}, marginsDraft, { format: next }));
    announcePageLayoutChanged();
  }

  function setPageSize(widthMm, heightMm) {
    // Pose la page telle qu'on la saisit : largeur et hauteur en millimètres, dans le sens où on la voit (la fenêtre « Format libre… » ne connaît ni
    // portrait ni paysage). Le plus petit côté devient le format (côté court d'abord, borné, au dixième de mm : cf. formatOf), la page est en paysage
    // quand elle est plus large que haute et garde son sens quand elle est carrée. 21 x 29,7 cm redevient l'A4 : le menu le coche. Les quatre marges
    // sont re-bornées pour la nouvelle page (setMarginsMm) ; sur une petite page (SMALL_PAGE_MM) dont les marges sont encore celles d'origine, elles
    // passent à SMALL_PAGE_MARGIN_MM d'abord. Même contrat que setFormat : ne rafraîchit rien, annonce `pp:pageLayoutChanged` si la page change,
    // l'appelant marque le brouillon modifié (pp:marginsChanged). Rend vrai si quelque chose a changé ; faux, sans rien changer, pour une valeur qui
    // n'est pas un nombre.
    const widthNum = Number(widthMm);
    const heightNum = Number(heightMm);
    if (widthMm === null || heightMm === null || widthMm === '' || heightMm === '' || !Number.isFinite(widthNum) || !Number.isFinite(heightNum)) return false;
    const next = formatOf(dimText(clampDim(Math.min(widthNum, heightNum))) + 'x' + dimText(clampDim(Math.max(widthNum, heightNum))));
    const orientation = widthNum > heightNum ? LANDSCAPE : widthNum < heightNum ? PORTRAIT : marginsDraft.orientation;
    if (next.id === marginsDraft.format && orientation === marginsDraft.orientation) return false;
    const margins = Object.assign({}, marginsDraft, { format: next.id, orientation });
    // Une forme saisie qui n'est pas celle de la page en cours impose son sens : « Selon chaque modèle » est quitté (une forme semblable, seul le format change, le garde).
    if (orientation !== marginsDraft.orientation) margins.orientationAuto = false;
    const untouched = ['top', 'right', 'bottom', 'left'].every(side => Math.abs(marginsDraft[side] - DEFAULT_MARGIN_MM) < 0.05);
    if (next.custom && next.widthMm < SMALL_PAGE_MM && untouched) {
      margins.top = margins.right = margins.bottom = margins.left = SMALL_PAGE_MARGIN_MM;
    }
    setMarginsMm(margins);
    announcePageLayoutChanged();
    return true;
  }

  function fitsHeaderFooter() {
    // La page est-elle assez haute pour recevoir un en-tête ou un pied de page ? Faux sous HEADER_FOOTER_MIN_HEIGHT_MM de haut (un format libre de la
    // taille d'une étiquette) : js/header-footer-preview.js grise alors les zones encore vides, sans toucher à celles qui ont déjà un contenu (on doit
    // pouvoir le retirer).
    return getPageSizeMm().height >= HEADER_FOOTER_MIN_HEIGHT_MM;
  }

  function getWatermark() { return marginsDraft.watermark || null; }
  function setWatermark(value) {
    // Pose (ou retire, avec null ou un texte vide) le filigrane en gardant tout le reste. Même contrat que setOrientation : ne rafraîchit rien, annonce
    // `pp:watermarkChanged` si le filigrane change (js/main.js repeint la pagination et la Lecture), l'appelant marque le brouillon modifié
    // (pp:marginsChanged). Rend vrai si quelque chose a changé.
    const next = normalizeWatermark(value);
    if (JSON.stringify(next) === JSON.stringify(getWatermark())) return false;
    const rest = Object.assign({}, marginsDraft);
    delete rest.watermark;
    setMarginsMm(next ? Object.assign(rest, { watermark: next }) : rest);
    document.dispatchEvent(new CustomEvent('pp:watermarkChanged', { detail: { watermark: getWatermark() } }));
    return true;
  }

  function getWordLayout() { return marginsDraft.wordLayout || null; }
  function isWordLayout() { return !!marginsDraft.wordLayout; }
  function setWordLayout(value) {
    // Pose (ou retire, avec null) la mise en page « comme Word » en gardant tout le reste. Même contrat que setWatermark : annonce `pp:wordLayoutChanged` si elle change (js/main.js repeint la pagination et la Lecture),
    // l'appelant marque le brouillon modifié (pp:marginsChanged). Rend vrai si quelque chose a changé.
    const next = normalizeWordLayout(value);
    if (JSON.stringify(next) === JSON.stringify(getWordLayout())) return false;
    const rest = Object.assign({}, marginsDraft);
    delete rest.wordLayout;
    setMarginsMm(next ? Object.assign(rest, { wordLayout: next }) : rest);
    document.dispatchEvent(new CustomEvent('pp:wordLayoutChanged', { detail: { wordLayout: getWordLayout() } }));
    return true;
  }

  function getTheme() { return marginsDraft.theme || null; }
  function setTheme(value) {
    // Pose (ou retire, avec null) le thème de la présentation en gardant tout le reste. Même contrat que setWatermark : ne rafraîchit rien d'autre que les variables de l'écran (applyToPreviewCss), annonce
    // `pp:themeChanged` si le thème change, l'appelant marque le brouillon modifié (pp:marginsChanged) et refait la mise en page (les polices changent les lignes). Rend vrai si quelque chose a changé.
    const next = typeof SlideTheme !== 'undefined' ? SlideTheme.normalize(value) : null;
    if (JSON.stringify(next) === JSON.stringify(getTheme())) return false;
    const rest = Object.assign({}, marginsDraft);
    delete rest.theme;
    setMarginsMm(next ? Object.assign(rest, { theme: next }) : rest);
    document.dispatchEvent(new CustomEvent('pp:themeChanged', { detail: { theme: getTheme() } }));
    return true;
  }

  // Une copie du brouillon de la page (marges, sens, format, filigrane, couleurs et mises en forme gardées du modèle, thème) : l'état que js/history-markers.js garde avant et après un geste de la page, pour que Ctrl + Z le défasse.
  function snapshot() { return JSON.parse(JSON.stringify(marginsDraft)); }
  // Rend à la page ce qu'un geste y a changé, au Ctrl + Z comme au Ctrl + Y : `next` est la page à rendre, `prev` celle d'avant ce retour (la page du geste, ou la page d'avant lui). Seules les clés qui diffèrent
  // entre les deux sont posées : un réglage que le geste n'a pas touché (une couleur du modèle gardée depuis) reste tel quel. Annonce comme les gestes eux-mêmes ce qui a changé (`pp:pageLayoutChanged` pour le
  // sens, le format et « Selon chaque modèle », `pp:watermarkChanged` pour le filigrane) ; l'appelant se charge du reste (Editor.refreshLayout, `pp:marginsChanged`). Rend vrai si la page a changé.
  function restore(next, prev) {
    const was = marginsDraft;
    const merged = Object.assign({}, was);
    Object.keys(Object.assign({}, prev, next)).forEach(key => {
      if (JSON.stringify(prev[key]) === JSON.stringify(next[key])) return;
      if (key in next) merged[key] = next[key]; else delete merged[key];
    });
    setMarginsMm(merged);
    const now = marginsDraft;
    if (JSON.stringify(was) === JSON.stringify(now)) return false;
    if (was.orientation !== now.orientation || was.format !== now.format || (was.orientationAuto === true) !== (now.orientationAuto === true)) announcePageLayoutChanged();
    if (JSON.stringify(was.watermark || null) !== JSON.stringify(now.watermark || null)) document.dispatchEvent(new CustomEvent('pp:watermarkChanged', { detail: { watermark: getWatermark() } }));
    if (JSON.stringify(was.wordLayout || null) !== JSON.stringify(now.wordLayout || null)) document.dispatchEvent(new CustomEvent('pp:wordLayoutChanged', { detail: { wordLayout: getWordLayout() } }));
    if (JSON.stringify(was.theme || null) !== JSON.stringify(now.theme || null)) document.dispatchEvent(new CustomEvent('pp:themeChanged', { detail: { theme: getTheme() } }));
    return true;
  }

  // Remplace la liste gardée sous `key` dans le brouillon des marges en gardant tout le reste ; une liste vide la retire. Aucune page ne change : rien à annoncer ni à repeindre, l'appelant
  // marque seulement le brouillon modifié (pp:marginsChanged). Rend vrai si quelque chose a changé.
  function replaceDraftList(key, next) {
    if (JSON.stringify(next) === JSON.stringify(marginsDraft[key] || [])) return false;
    const rest = Object.assign({}, marginsDraft);
    delete rest[key];
    setMarginsMm(next.length ? Object.assign(rest, { [key]: next }) : rest);
    return true;
  }
  function getCustomColors() { return (marginsDraft.colors || []).slice(); }
  function setCustomColors(value) { return replaceDraftList('colors', normalizeCustomColors(value)); }

  // Les mises en forme gardées du modèle : un tableau de trois places au plus (null : une place vide). Comme les couleurs, elles suivent le modèle d'un export à l'autre.
  function getCustomFormats() { return JSON.parse(JSON.stringify(marginsDraft.textFormats || [])); }
  function setCustomFormats(value) { return replaceDraftList('textFormats', normalizeCustomFormats(value)); }

  // Page courante (sens et format compris) dans chaque unité des moteurs : mm, pt (pdfmake), px CSS (aperçu, pagination), twip (docx).
  function getPageSizeMm() { return pageSizeMm(marginsDraft.orientation, marginsDraft.format); }
  function getPageSizePt() { const s = getPageSizeMm(); return { width: s.width * MM_TO_PT, height: s.height * MM_TO_PT }; }
  function getPageSizePx() { const s = getPageSizeMm(); return { width: s.width * MM_TO_PX, height: s.height * MM_TO_PX }; }
  function getPageSizeTwip() { const s = getPageSizeMm(); return { width: Math.round(s.width * MM_TO_TWIP), height: Math.round(s.height * MM_TO_TWIP) }; }

  function getContentWidthMm() { return getPageSizeMm().width - marginsDraft.left - marginsDraft.right; }
  function getContentHeightMm() { return getPageSizeMm().height - marginsDraft.top - marginsDraft.bottom; }
  function getColumnGapMm() { return COLUMN_GAP_PX / MM_TO_PX; }

  function getMarginsPt() {
    // `orientation` et `format` voyagent avec les marges : c'est l'objet que js/main.js passe tel quel aux exporteurs (exportCurrentRecord, export en
    // lot), qui n'ont donc aucun autre canal pour apprendre que la page est en paysage, ou en A5.
    const m = marginsDraft;
    const out = { top: m.top * MM_TO_PT, right: m.right * MM_TO_PT, bottom: m.bottom * MM_TO_PT, left: m.left * MM_TO_PT, orientation: m.orientation, format: m.format };
    // Le filigrane voyage avec la page, comme le sens et le format : les exporteurs n'ont aucun autre canal pour l'apprendre.
    if (m.watermark) out.watermark = m.watermark;
    // Le thème aussi : le PowerPoint l'écrit dans son thème (js/pptx-export.js).
    if (m.theme) out.theme = m.theme;
    // La mise en page « comme Word » aussi : le PDF et le Word posent l'en-tête et le pied dans la marge comme l'éditeur.
    if (m.wordLayout) out.wordLayout = m.wordLayout;
    return out;
  }

  function getMarginsPx() {
    // Marges en pixels CSS, même conversion que applyToPreviewCss ci-dessous. Consommées par les deux moteurs de pagination à l'écran
    // (js/header-footer-preview.js, js/reader-mode.js).
    const p = getMarginsPt();
    return { top: p.top * PT_TO_PX, right: p.right * PT_TO_PX, bottom: p.bottom * PT_TO_PX, left: p.left * PT_TO_PX };
  }

  function getMarginsTwip() {
    const m = marginsDraft;
    const out = {
      top: Math.round(m.top * MM_TO_TWIP), right: Math.round(m.right * MM_TO_TWIP),
      bottom: Math.round(m.bottom * MM_TO_TWIP), left: Math.round(m.left * MM_TO_TWIP),
      orientation: m.orientation, format: m.format,
    };
    if (m.watermark) out.watermark = m.watermark;
    if (m.theme) out.theme = m.theme;
    if (m.wordLayout) out.wordLayout = m.wordLayout;
    return out;
  }

  function applyToPreviewCss() {
    // Posées sur :root (pas #editor-container) : #editor-container et #reader-container sont deux conteneurs frères (l'aperçu paginé en lecture,
    // .v2-page-band-header/.v2-page-break-line etc., n'est scopé à aucun des deux dans le CSS), et une variable custom ne descend que le long de
    // l'arbre DOM ; seul un ancêtre commun aux deux garantit qu'elle soit vue partout où css/editor-v2.css la consomme. `.a4-preview` garde 37.33px
    // comme repli CSS pour tout contexte où ce module n'aurait pas encore tourné (par exemple avant le premier setMarginsMm au chargement).
    const px = getMarginsPx();
    const root = document.documentElement.style;
    root.setProperty('--pp-margin-top', px.top + 'px');
    root.setProperty('--pp-margin-right', px.right + 'px');
    root.setProperty('--pp-margin-bottom', px.bottom + 'px');
    root.setProperty('--pp-margin-left', px.left + 'px');
    // Largeur de la feuille : 793.71px en A4 portrait (la valeur d'avant l'orientation, que css/editor-v2.css garde aussi en repli avant ce premier
    // appel), 1122.52px en A4 paysage, 559.37px en A5 portrait...
    root.setProperty('--pp-page-width', getSheetWidthPx() + 'px');
    // Sa hauteur : ce que pose sur une page (un cadre de texte libre, css/free-frame.css) est rogné à son bord, jamais montré sur la page d'à côté.
    root.setProperty('--pp-page-height', Math.round(getPageSizePx().height * 100) / 100 + 'px');
    // « Comme Word » : une classe sur la racine, que lisent le CSS (l'espace de fin de ligne qui dépasse) et js/word-layout.js.
    document.documentElement.classList.toggle('pp-word-layout', !!marginsDraft.wordLayout);
    document.documentElement.classList.toggle('pp-word-nokern', !!marginsDraft.wordLayout && marginsDraft.wordLayout.kerning === false);
    // Le thème de la présentation (ses couleurs et ses polices) se pose sur l'écran avec la page : js/slide-theme.js.
    if (typeof SlideTheme !== 'undefined') SlideTheme.refresh();
  }

  function pageNumberText(format, pageNum, totalPages) {
    // Texte d'un numéro de page pour l'un des formats du badge .page-number-badge (data-format : 'n', 'page-n', 'n-slash-total', et 'total' : le nombre de pages seul, que l'import Word
    // pose pour « Page 2 sur 3 » ou « 2 / 3 » avec le texte de Word autour - aucun bouton ne le propose). Pure, et source
    // unique pour l'aperçu paginé (js/header-footer-preview.js), le mode Lecture (js/reader-mode.js) et l'export PDF (js/pdf-export.js) ; l'export DOCX
    // pose de vrais champs PAGE/NUMPAGES (js/docx-export.js).
    if (format === 'total') return String(totalPages);
    if (format === 'page-n') return 'Page ' + pageNum;
    if (format === 'n-slash-total') return pageNum + '/' + totalPages;
    return String(pageNum);
  }
  // Le trait d'un bord de case (`data-border-<côté>`) écrit en `border-<côté>` en ligne, comme le fait l'éditeur en enregistrant (js/grid-editor.js:borderHtml) :
  // un en-tête ou un pied importé d'un fichier Word (filet sous l'en-tête, au-dessus du pied) n'a que la marque `data-border-*` tant qu'on ne l'a pas ouvert, et
  // l'aperçu paginé et la Lecture n'affichent que le trait écrit en ligne. Un trait déjà écrit en ligne reste tel quel.
  const DEFAULT_LINE_COLOR = '#b8c0c9';
  function inlineCellBorders(root) {
    if (typeof TableBorders === 'undefined') return;
    root.querySelectorAll('td, th').forEach((cell) => {
      TableBorders.SIDES.forEach((side) => {
        const value = TableBorders.normalizeValue(cell.getAttribute('data-border-' + side));
        if (!value || cell.style.getPropertyValue('border-' + side)) return;
        cell.style.setProperty('border-' + side, value === TableBorders.NONE ? 'hidden' : '1px solid ' + (value === TableBorders.AUTO ? DEFAULT_LINE_COLOR : value));
      });
    });
  }
  function resolvePageNumberBadges(html, pageNum, totalPages) {
    // Résout chaque badge .page-number-badge d'un fragment HTML en son texte pour cette page ; renvoie le HTML résolu, prêt à s'afficher.
    const host = Dom.inertTemplate(html || ''); // inerte : rien ne charge ni ne s'exécute pendant la lecture
    // Ce HTML va s'afficher (aperçu paginé, Lecture) : une image d'un autre site y prend son cadre (js/external-images.js).
    if (typeof ExternalImages !== 'undefined') ExternalImages.blockIn(host.content);
    inlineCellBorders(host.content);
    host.content.querySelectorAll('.page-number-badge').forEach(badge => {
      badge.textContent = pageNumberText(badge.getAttribute('data-format') || 'n', pageNum, totalPages);
    });
    return host.innerHTML;
  }

  return {
    A4_WIDTH_MM, A4_HEIGHT_MM, MM_TO_PT, MM_TO_TWIP, MM_TO_PX, COLUMN_GAP_PX, MIN_CONTENT_MM, DEFAULT_MARGIN_PT, DEFAULT_MARGIN_MM, PORTRAIT, LANDSCAPE, DEFAULT_FORMAT,
    getWordLayout, isWordLayout, setWordLayout, normalizeWordLayout,
    HEADER_FOOTER_ZONE_PX, HEADER_FOOTER_GAP_PT, HEADER_FOOTER_GAP_PX, HEADER_FOOTER_BAND_PX, HEADER_FOOTER_OVERFLOW_TOLERANCE_PX, PAGE_FIT_SLACK_PX, zoneOverflowPx, hasZoneContent,
    getMarginsMm, setMarginsMm, boundedMarginsMm, newMacroMarginsMm, getContentWidthMm, getContentHeightMm, getColumnGapMm, getMarginsPt, getMarginsPx, getMarginsTwip, applyToPreviewCss,
    getOrientation, isLandscape, isOrientationAuto, setOrientation, setOrientationAuto, withOrientation, withPage, getMarginLimitsMm, getPageSizeMm, getPageSizePt, getPageSizePx, getPageSizeTwip, getSheetWidthPx, pageSizePtFor, pageSizeTwipFor,
    getFormats, getFormat, setFormat, normalizeFormat, pageSizeMmFor, pdfPageNameFor,
    CUSTOM_MIN_MM, CUSTOM_MAX_MM, SLIDE_FORMAT, isCustomFormat, isSlideFormat, getSlideRatios, cmText, formatLabel, getFormatLabel, setPageSize, fitsHeaderFooter,
    WATERMARK_MAX_CHARS, WATERMARK_DEFAULT, normalizeWatermark, getWatermark, setWatermark,
    CUSTOM_COLORS_MAX, normalizeCustomColors, getCustomColors, setCustomColors,
    CUSTOM_FORMATS_MAX, CUSTOM_FORMAT_NAME_MAX, normalizeCustomFormats, getCustomFormats, setCustomFormats,
    getTheme, setTheme,
    snapshot, restore,
    pageNumberText, resolvePageNumberBadges,
  };
})();
