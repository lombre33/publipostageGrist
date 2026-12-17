// Import PowerPoint : un fichier .pptx devient une NOUVELLE présentation (ligne « Importer un PowerPoint… » du menu « + », js/main.js ; demande du 22/10, carte « Import PowerPoint »), l'inverse de l'export
// (js/pptx-export.js) : les diapositives du fichier deviennent les diapositives du modèle, leurs objets des cadres libres, des formes et des traits (js/free-frame.js), leur fond, leurs notes et leur transition
// le repère de la diapositive (js/slide-props.js). Le moteur ne touche ni à l'éditeur ni à la page : il rend le TEXTE de la présentation (le HTML que l'éditeur écrit), la page qu'elle prend (la taille des
// diapositives du fichier, 16:9 ou 4:3 ou une autre) et le RAPPORT de ce qu'il n'a pas pu reprendre ; c'est js/main.js qui ouvre le modèle, sans nom et pas encore enregistré. Rien ne fait échouer l'import :
// un objet illisible ou d'un genre inconnu est compté dans le rapport et le reste arrive ; seul un fichier qui n'est pas une présentation, ou qui n'a aucune diapositive, est refusé (`code` de l'erreur).
//  - LE FICHIER : un paquet OPC (un zip, JSZip) de parties XML, lu comme le fait PowerPoint : les liens entre parties (`_rels`), l'ordre des diapositives (`sldIdLst`), puis pour chacune sa mise en page
//    (`slideLayout`), son masque (`slideMaster`) et le thème. Les noms XML sont lus sans leur espace de noms (les fichiers « strict » et « transitional » se lisent pareil).
//  - L'HÉRITAGE : un espace réservé (titre, texte, numéro...) qui n'a ni position ni style les prend de la mise en page, puis du masque ; le texte prend sa taille, sa police, sa couleur et ses puces, dans l'ordre
//    des styles par défaut de la présentation, du masque (titre, texte ou autre), de l'espace réservé du masque, de celui de la mise en page, de la liste de l'objet, du paragraphe, puis de la série de caractères.
//    Les couleurs du thème (accent1, tx1...) se résolvent par la correspondance de couleurs du masque (ou celle que la mise en page ou la diapositive impose) et ses retouches (clair, foncé, teinte, ombre).
//  - LES OBJETS : le texte d'un objet, une forme à fond ou à trait, un texte posé : un cadre à sa place au point près (le point de PowerPoint : 12 700 unités), tourné de son angle ; une ligne ou un connecteur :
//    une ligne (ses deux bouts, ses pointes, son épaisseur) ; une image : un cadre qui la porte (rognée, retournée, étirée ou rendue transparente comme dans le fichier) ; un groupe : ses objets, à leur place ; un fond de
//    diapositive uni (héritage compris), en dégradé (sa couleur moyenne) ou en image (une image derrière le texte) ; les notes de l'intervenant ; la transition (fondu, poussé, balayage, couvrir, découvrir, zoom ; les
//    autres effets deviennent un fondu, et le rapport le dit). Les objets du masque et de la mise en page (bandeaux, logo, cartes, textes fixes) sont recopiés DERRIÈRE le texte de chaque diapositive qui les montre.
//  - LE TEXTE : paragraphes, listes à puces et numérotées (niveaux, style de puce, numéro de départ), gras, italique, souligné, barré, exposant, indice, taille, police (la plus proche de celles de l'éditeur),
//    couleur, surlignage, liens (adresse), numéro de diapositive, alignement, interligne et espaces avant et après chaque paragraphe (« Paragraphe… », js/paragraph-format.js ; chantier 2 de « Import PowerPoint sans perte »). Un objet dont le texte est centré ou en bas dans sa boîte devient une forme (le texte d'une forme est centré dans sa boîte).
//  - Les MARGES INTÉRIEURES d'un texte posé (sans fond ni trait) sont compensées : la boîte se décale de l'écart avec celles d'un cadre (7,2 pt à droite et à gauche, 3,6 pt en haut et en bas, celles de
//    PowerPoint) pour que le texte soit au même endroit. Une forme à fond ou à trait garde sa boîte exacte, et ses marges d'origine.
//  - LA HAUTEUR DU TEXTE est MESURÉE, dans un hôte caché qui a les règles de l'éditeur, interligne et espaces du fichier compris (le 100 % de PowerPoint est la ligne simple de l'éditeur, 1,17 fois la taille ; seul un
//    interligne de 119 à 123 % est l'interligne d'origine de l'éditeur, 1,42). Un texte qui ne tient pas dans sa boîte
//    (ou dans ce qui reste de la page sous elle) est réduit, jusqu'à 60 % de sa taille ; un texte posé en bas ou au centre de sa boîte a sa boîte descendue à la hauteur de ce texte. Un tableau a son texte réduit de
//    même à la hauteur qu'il a dans le fichier.
//  - LES TABLEAUX sont ceux de l'éditeur, posés librement : chacun est dans un cadre libre, à sa place exacte sur la diapositive (comme un cadre de texte), à la hauteur qu'il a dans le fichier ; il se déplace, se redimensionne,
//    se masque et s'anime comme les autres objets.
// Ce qu'il ne reprend pas (le rapport le compte, REPORT_KEYS) : les animations autres qu'une entrée ou une sortie d'apparition, de fondu, de volée, de balayage ou de zoom sur un objet entier ou sur un paragraphe (js/frame-anim.js, js/block-anim.js, animationOf), les graphiques, les objets incorporés (Excel, Word...), les vidéos et les sons, les commentaires, les équations, les images d'un
// format que le navigateur ne lit pas (EMF, WMF, TIFF), les formes libres (remplacées par leur rectangle), les connecteurs coudés ou courbes (remplacés par un trait droit), les dégradés (leur couleur moyenne) et le
// décor d'un masque que l'éditeur ne sait pas poser (tableaux, graphiques, trop d'objets, images trop lourdes).
//  - LES LIENS D'OBJET (demande du 02/11, « Lien, puis aperçu animé d'affilée », second niveau) : le lien posé sur une forme, une zone cliquable ou une image devient le lien du CADRE (`data-ff-link`, js/frame-link.js) - une adresse,
//    une autre diapositive du fichier (`#slide-3`, qui reçoit alors son signet) ou une action du diaporama (`hlinkshowjump` : suivante, précédente, première, dernière, dernière vue, fin -> `pp:next`...). Une adresse ou une diapositive
//    lie aussi le texte de la forme (le PDF et le Word, qui n'ont pas de lien d'objet, le gardent) et enveloppe l'image d'un lien ; une action n'est que celle du cadre. Une forme sans fond, sans trait ni texte mais avec un lien est
//    gardée : c'est une zone cliquable posée sur une image ou un texte. Un lien vers un fichier, un programme, une macro ou un diaporama personnalisé n'est pas repris, il est compté (`objectLinks`).
//  - LE RAPPORT DIT TOUT (demande du 22/10, « Import PowerPoint sans perte », chantier 1) : ce que le fichier demande et que l'éditeur ne sait pas encore faire est compté AUSSI, une fois par objet et par genre (un texte,
//    un trait, une image, un tableau) - jamais pour un objet qui n'arrive pas (il est compté pour ce qu'il est), jamais pour un réglage que le fichier laisse à sa valeur d'origine ni pour ce que l'éditeur fait lui-même.
//    Le texte : des tabulations aux crans propres ou alignées à droite, au centre ou sur la virgule (`tabs` ; les autres sont reprises, au cran de `defTabSz` ou du premier cran régulier), des lettres empilées ou une écriture verticale d'Asie (`vertical` ; les textes tournés d'un quart de tour sont repris), la lueur, le reflet, l'ombre intérieure ou le contour en
//    dégradé des lettres (`textEffects`), le dégradé du texte, un souligné épais, à tirets longs ou mêlés, double ondulé ou aux mots seuls (le simple, le double, le pointillé, le tireté et l'ondulé sont repris), une
//    police que l'éditeur n'a pas (une fois par police), une puce dont le signe ou la numérotation est remplacé par le plus proche de l'éditeur, une puce en image (remplacée par le rond). Les formes et les traits : une liste de tirets illisible, ombre, lueur, reflet, bords adoucis, relief, motif, image
//    en fond, bulle ovale, objet du masque masqué, lien d'objet vers une diapositive absente du fichier, vers un fichier, un programme, une macro ou un diaporama personnalisé, ou posé sur un trait (`objectLinks` ; les autres sont repris par le cadre), texte alternatif d'un groupe ou d'un tableau. Les images : rognage en forme, niveaux de gris et autres réglages, bordure ou ombre. Un tableau : un fond en dégradé ou en motif. Une diapositive : un fond
//    en motif, un minutage. Le fichier : ses sections et son thème (couleurs et polices figées ; dit seulement avec d'autres lignes, il ne justifie pas une fenêtre à lui seul). Chaque chantier suivant retire du rapport
//    les lignes de ce qu'il sait reprendre.
const PptxImport = (function () {
  const EMU_PER_PT = 12700;
  const EMU_PER_MM = 36000;
  const PX_PER_PT = 96 / 72;
  // Les plafonds communs aux deux imports (js/export-common.js:Ooxml.LIMITS) ; une partie XML plus grosse que celui-ci est ignorée.
  const { file: MAX_FILE_BYTES, unpacked: MAX_UNPACKED_BYTES, image: MAX_IMAGE_BYTES, images: MAX_IMAGES_BYTES } = ExportCommon.Ooxml.LIMITS;
  const MAX_PART_BYTES = 40 * 1024 * 1024;
  // Le texte de l'éditeur, ses six polices (toute autre est remplacée par la plus proche, `familyOf`, et le rapport la compte une fois) et les types d'image lus (js/export-common.js:Ooxml).
  const { EDITOR_TEXT, EDITOR_FONTS, IMAGE_TYPES } = ExportCommon.Ooxml;
  const MAX_PIXELS = 16000000;                     // une image redessinée (rognée, retournée, étirée) ne dépasse pas 16 millions de points
  const MAX_SLIDES = 500;
  const MAX_OBJECTS = 20000;
  const MAX_DECOR_OBJECTS = 150;                   // le décor d'un masque ou d'une mise en page (recopié sur chaque diapositive) : au delà, il n'est pas repris
  const HEAVY_FILE_BYTES = 15 * 1024 * 1024;       // un fichier de cette taille ou plus est « lourd » : ses images sont ramenées à TARGET_PPI et leur poids total est plafonné (un fichier plus léger est lu comme avant, image pour image)
  const METAFILE_MAX_PX = 1600;                    // le grand côté, en pixels, d'un dessin Windows (EMF, WMF) rendu en image
  const TARGET_PPI = 220;                          // la définition utile d'une image : celle que PowerPoint garde par défaut ; au delà, une image d'un fichier lourd est ramenée à deux fois et demie (220 / 96) la taille de sa boîte
  const MAX_EMBEDDED_CHARS = 64 * 1024 * 1024;     // fichier lourd : le poids de toutes les images écrites dans le texte (une par objet, même quand deux objets montrent la même) ; au delà, les suivantes ne sont pas reprises (le rapport le dit)
  const MAX_DECOR_IMAGE = 400 * 1024;              // une image du décor (en caractères de son adresse de données) : plus lourde, elle est réduite, puis laissée
  const MAX_DECOR_BYTES = 16 * 1024 * 1024;        // le poids de toutes les images du décor, recopiées sur chaque diapositive
  const BACKGROUND_SIDE_PX = 1600;                 // un fond en image est ramené à 1 600 points sur son grand côté
  const FIT_SLACK = 0.06;                          // un texte jusqu'à 6 % plus haut que sa boîte y reste tel quel
  const AVERAGE_SIDE_PX = 8;                      // le côté de la vignette sur laquelle se mesure la couleur moyenne d'une image
  const MIN_FIT_SCALE = 0.6;                       // un texte n'est pas réduit au delà de 60 % de sa taille
  const BLEED_PT = 6;                              // un objet qui dépasse la page de moins de 6 points est ramené à son bord
  const MAX_DEPTH = 12;                            // groupes imbriqués
  // --- Avancer sans figer la page ----------------------------------------------------------------------------------------------------------------------------------------------------------------------
  // La lecture d'un gros fichier (des centaines de diapositives, des formes par milliers, des photos) est un seul long calcul : sans pause, la page ne répond plus à rien pendant des dizaines de secondes. Le
  // travail est donc coupé en tranches de SLICE_MS : entre deux, la page respire (clics, défilement, coin d'état qui se peint). La pause est une tâche ordinaire (scheduler.postTask, au rang des minuteurs et des
  // messages de GFS ; sans lui, un minuteur à 0 ms), jamais `scheduler.yield` : sa reprise passe devant tous les minuteurs, qui attendaient la fin de la lecture (mesuré le 11/11 : 18 s de lecture sans un seul
  // battement de minuteur, le voile et le suivi du lag aveugles) - comme js/import-placing.js et js/work-pacer.js. Toutes les PAINT_MS, la pause attend aussi une image (elle ne dure jamais plus de 60 ms : un onglet caché n'en peint pas).
  const SLICE_MS = 30;
  const PAINT_MS = 250;
  const breathe = () => new Promise((resolve) => {
    if (typeof scheduler !== 'undefined' && scheduler && typeof scheduler.postTask === 'function') scheduler.postTask(resolve, { priority: 'user-visible' });
    else setTimeout(resolve, 0);
  });
  const breatheAndPaint = () => new Promise((resolve) => {
    // Un onglet caché ne peint rien et ses minuteurs sont ralentis (une seconde, puis une minute) : la pause est alors une simple tâche.
    if (typeof document !== 'undefined' && document.hidden) { breathe().then(resolve); return; }
    let done = false;
    const go = () => { if (!done) { done = true; resolve(); } };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(go);
    setTimeout(go, 60);
  });
  // Rend la fonction `pace()` d'un import : à appeler souvent, elle ne fait une pause que si la tranche en cours dure depuis SLICE_MS.
  function pacer() {
    let sliceStart = performance.now();
    let lastPaint = sliceStart;
    return async function pace() {
      const now = performance.now();
      if (now - sliceStart < SLICE_MS) return;
      if (now - lastPaint >= PAINT_MS) { await breatheAndPaint(); lastPaint = performance.now(); } else await breathe();
      sliceStart = performance.now();
    };
  }
  const DEFAULT_SIZE_PT = 18;
  const FRAME_PAD_X_PT = 7.2;                      // les marges d'un cadre de texte (css/free-frame.css), celles par défaut de PowerPoint
  const FRAME_PAD_Y_PT = 3.6;
  const THIN_H_PT = 23;                            // un rectangle sans texte plus bas devient un trait de son épaisseur : un cadre n'est jamais plus bas qu'une ligne de texte avec ses marges (22 pt) ni plus étroit que 24 pt
  const THIN_W_PT = 24;
  const NO_WRAP_SLACK = 0.15;                      // un texte qui ne se replie pas (wrap="none") : sa boîte est élargie de 15 %, la police de l'éditeur est un peu plus large
  const SYSTEM_COLORS = { window: 'ffffff', windowText: '000000', windowFrame: '646464', highlight: '3399ff', highlightText: 'ffffff', btnFace: 'f0f0f0', btnText: '000000', grayText: '808080', menu: 'f0f0f0', menuText: '000000' };
  const PRESET_COLORS = {
    black: '000000', white: 'ffffff', red: 'ff0000', green: '008000', blue: '0000ff', yellow: 'ffff00', cyan: '00ffff', magenta: 'ff00ff', gray: '808080', grey: '808080', ltGray: 'c0c0c0', ltGrey: 'c0c0c0', dkGray: '404040',
    dkGrey: '404040', silver: 'c0c0c0', maroon: '800000', purple: '800080', navy: '000080', teal: '008080', olive: '808000', lime: '00ff00', aqua: '00ffff', fuchsia: 'ff00ff', orange: 'ffa500', brown: 'a52a2a', pink: 'ffc0cb',
    gold: 'ffd700', dkRed: '8b0000', dkGreen: '006400', dkBlue: '00008b', dkCyan: '008b8b', dkMagenta: '8b008b', dkYellow: '808000', ltBlue: 'add8e6', ltGreen: '90ee90', ltYellow: 'ffffe0', ltCyan: 'e0ffff',
  };
  // Les formes prédéfinies de PowerPoint : l'éditeur les dessine toutes telles quelles, réglages compris (js/shape-geometry.js, js/shape-presets.js), sauf les traits et les connecteurs (des lignes), et
  // deux noms hors de la norme qu'on rapporte à leur voisine. Une forme inconnue devient un rectangle (le rapport le compte).
  const PRESET_KINDS = { cross: 'plus', textBox: 'rect' };
  const presetKindOf = prst => (ShapeGeometry.KINDS.indexOf(prst) >= 0 || ShapeGeometry.isPreset(prst) ? prst : PRESET_KINDS[prst] || '');
  const VERTICAL_TEXT = /^(vert|vert270|wordArtVert|eaVert|mongolianVert|wordArtVertRtl)$/;
  // Le texte d'un objet tourné d'un quart de tour (`vert`, `vert270`) est repris ; les lettres empilées et les écritures verticales d'Asie ou de Mongolie, non (le texte est écrit à l'horizontale).
  const TURNED_TEXT = /^(vert|vert270)$/;
  // Les espaces de PowerPoint dits en pour cent (`spcPct`) sont ce pour cent de la hauteur d'une ligne simple, 1,2 fois la taille du texte.
  const POWERPOINT_LINE = 1.2;
  // Où tombe la première ligne de base. PowerPoint (et LibreOffice) posent l'interligne en plus AU-DESSUS de la ligne : la ligne de base est à une ligne simple (1,2 fois la taille, fois le pour cent) moins le bas de la police.
  // Le navigateur partage l'interligne en deux, moitié dessus et moitié dessous, et la ligne ne peut pas être plus basse que celle de la cale du paragraphe (10,5 pt). Sans correction, un texte posé à la boîte du
  // fichier est trop HAUT, et d'autant plus que la taille est grande (un titre de 60 pt : 6 pt). Mesures de la police de l'éditeur dans le cas courant (Arial, Arimo) : boîte des glyphes 1,117, haut 0,905, bas 0,212.
  const GLYPH_BOX = 1.117;
  const GLYPH_ASCENT = 0.905;
  const GLYPH_DESCENT = 0.212;
  const STRUT_PT = 10.5;
  // `lead` : { size (points de la page, la plus grande taille de la première ligne), css (l'interligne que l'éditeur pose, en fois la taille), ppt (celui de PowerPoint, en fois la taille) }.
  // Rend de combien de points descendre le texte pour que sa première ligne de base soit celle de PowerPoint ; `anchor` et `natural` (la hauteur du texte, mesurée) corrigent aussi le texte centré ou en bas, dont la
  // boîte est centrée ou collée en bas sur sa hauteur et non sur celle de PowerPoint.
  function firstLineShift(lead, anchor, natural) {
    if (!lead || !(lead.size > 0)) return 0;
    const above = size => (lead.css * size - GLYPH_BOX * size) / 2 + GLYPH_ASCENT * size;
    const browser = Math.max(above(lead.size), above(STRUT_PT));
    const powerpoint = (lead.ppt - GLYPH_DESCENT) * lead.size;
    const blockGap = natural > 0 && lead.css > 0 ? natural * (1 - lead.ppt / lead.css) : 0;
    return powerpoint - browser + (anchor === 'b' ? blockGap : (anchor === 'ctr' ? blockGap / 2 : 0));
  }
  const LINE_PRESETS = new Set(['line', 'straightConnector1', 'bentConnector2', 'bentConnector3', 'bentConnector4', 'bentConnector5', 'curvedConnector2', 'curvedConnector3', 'curvedConnector4', 'curvedConnector5']);
  const BENT_PRESETS = /^(bent|curved)Connector/;
  // Les puces que l'éditeur dessine de lui-même (css/editor-v2.css) : le rond, le rond creux et le carré plein ; toute autre est un signe choisi (js/bullet-format.js, « Puce… »).
  const BULLET_DISC = /^[•●∙·]$/;
  const BULLET_CIRCLE = /^[o○◦]$/;
  const BULLET_SQUARE = /^[§■▪◼]$/;
  // Les polices de symboles : le caractère d'une puce n'y est pas celui qui s'affiche, mais une position de la police. Les puces courantes de PowerPoint (Wingdings, Symbol) sont traduites en Unicode ; un autre caractère d'une de ces polices est
  // inconnu (la puce garde le rond et le rapport la compte).
  const SYMBOL_FONTS = /^(wingdings(\s*[23])?|webdings|symbol|zapfdingbats|monotype sorts)$/i;
  const WINGDINGS = { l: '●', n: '■', o: '□', q: '❑', v: '❖', u: '◆', '§': '▪', '¨': '◻', 'Ø': '➢', 'è': '➔', 'ü': '✓', 'û': '✗', 'Ï': '☞', '¶': '¶' };
  const SYMBOL = { '·': '•', '¨': '♦', '§': '♣', '¤': '↔', '¾': '⎯' };
  const NUMBERING = { alphaLcPeriod: 'alpha', alphaLcParenR: 'alpha', alphaLcParenBoth: 'alpha', alphaUcPeriod: 'alpha', alphaUcParenR: 'alpha', alphaUcParenBoth: 'alpha', romanLcPeriod: 'roman', romanLcParenR: 'roman', romanLcParenBoth: 'roman', romanUcPeriod: 'roman', romanUcParenR: 'roman', romanUcParenBoth: 'roman' };
  const UNREADABLE_IMAGES = /^(emf|wmf|tif|tiff|wdp|jxr|hdp|pict|ico|cur|emz|wmz)$/;
  const METAFILES = /^(emf|wmf|emz|wmz)$/; // les dessins vectoriels de Windows : dessinés en PNG par js/metafile-render.js (le navigateur ne les lit pas)
  // Le sens d'une transition : l'inverse de la table de l'export (js/pptx-export.js, DIRECTIONS), du côté d'où la diapositive arrive.
  const FROM_SIDE = { l: 'r', r: 'l', d: 't', u: 'b' };
  const TRANSITIONS = { fade: 'fade', push: 'push', wipe: 'wipe', cover: 'cover', pull: 'uncover', zoom: 'zoom', split: 'split', blinds: 'blinds', circle: 'circle', diamond: 'diamond', plus: 'plus' };
  // Le choix de la division (`orient` de la ligne du milieu, `dir`) et des stores (`dir`) : la valeur de `from` qui le dit (js/slide-props.js, OPTIONS) ; un attribut absent vaut sa valeur par défaut du format.
  const SPLIT_FROM = { 'vert/out': 'r', 'vert/in': 'l', 'horz/out': 'b', 'horz/in': 't' };
  const SPEED_MS = { fast: 400, med: 700, slow: 1000 };

  // --- Petites aides ---------------------------------------------------------------------------------------------------------------------------------------------------------------
  const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
  // Les petits outils sur le XML et sur le texte, communs avec js/docx-import.js (js/export-common.js:Ooxml). Les éléments se lisent par leur nom local (`a:solidFill` et `solidFill` y sont le même).
  const { fail, kids, kid, at, descendants, relAttr, round2, fixed, escText, escAttr, spaced } = ExportCommon.Ooxml;
  const bool = value => value === '1' || value === 'true';
  const attr = (el, name) => (el && el.hasAttribute(name) ? el.getAttribute(name) : null);
  const numAttr = ExportCommon.Ooxml.numAttrOf(attr);
  // Un attribut lu par son nom local, quel que soit son préfixe : la durée d'une transition de PowerPoint 2010 s'écrit `p14:dur`.
  const localAttr = ExportCommon.Ooxml.localAttr;

  // --- Le paquet ------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  const resolvePath = ExportCommon.Ooxml.resolvePath;
  async function openPackage(buffer) {
    const pkg = await ExportCommon.Ooxml.openPackage(buffer, {
      limits: { maxUnpacked: MAX_UNPACKED_BYTES, maxPart: MAX_PART_BYTES },
      messages: {
        legacy: 'Fichier PowerPoint ancien ou protégé par un mot de passe.', notPackage: 'Ce fichier n’est pas une présentation PowerPoint.',
        unreadable: 'Ce fichier n’est pas une présentation PowerPoint lisible.', tooBig: 'Cette présentation est trop volumineuse une fois défaite.',
      },
    });
    const base64 = async (path) => {
      const file = pkg.fileOf(path);
      return file ? file.async('base64') : null;
    };
    const sizeOf = (path) => {
      const file = pkg.fileOf(path);
      return file && file._data && Number.isFinite(file._data.uncompressedSize) ? file._data.uncompressedSize : 0;
    };
    const bytes = async (path) => {
      const file = pkg.fileOf(path);
      return file ? file.async('uint8array') : null;
    };
    return { xml: pkg.xml, rels: pkg.rels, base64, bytes, sizeOf, has: pkg.has };
  }

  // --- Les couleurs ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
  const COLOR_NODES = ['srgbClr', 'schemeClr', 'sysClr', 'prstClr', 'hslClr', 'scrgbClr'];
  const hexRgb = hex => (/^[0-9a-f]{6}$/i.test(hex || '') ? [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)] : null);
  const toHex = rgb => rgb.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
  const toLinear = v => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const fromLinear = c => 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
  function rgbToHsl(rgb) {
    const r = rgb[0] / 255; const g = rgb[1] / 255; const b = rgb[2] / 255;
    const max = Math.max(r, g, b); const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h;
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    return [h / 6, s, l];
  }
  function hslToRgb(hsl) {
    const [h, s, l] = hsl;
    if (s === 0) return [l * 255, l * 255, l * 255];
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const channel = (t) => {
      let x = t;
      if (x < 0) x += 1;
      if (x > 1) x -= 1;
      if (x < 1 / 6) return p + (q - p) * 6 * x;
      if (x < 1 / 2) return q;
      if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
      return p;
    };
    return [channel(h + 1 / 3) * 255, channel(h) * 255, channel(h - 1 / 3) * 255];
  }
  // Une couleur de PowerPoint : la couleur de base (RVB direct, du thème, du système, nommée, TSL), puis ses retouches dans l'ordre où le fichier les écrit. Rend { rgb: [r, v, b], alpha } ou null.
  function colorOf(el, env, phColor) {
    if (!el) return null;
    let rgb = null;
    switch (el.localName) {
      case 'srgbClr': rgb = hexRgb(attr(el, 'val')); break;
      case 'sysClr': rgb = hexRgb(attr(el, 'lastClr') || SYSTEM_COLORS[attr(el, 'val')] || '000000'); break;
      case 'prstClr': rgb = hexRgb(PRESET_COLORS[attr(el, 'val')] || '000000'); break;
      case 'hslClr': rgb = hslToRgb([numAttr(el, 'hue', 0) / 21600000, numAttr(el, 'sat', 0) / 100000, numAttr(el, 'lum', 0) / 100000]); break;
      case 'scrgbClr': rgb = [numAttr(el, 'r', 0), numAttr(el, 'g', 0), numAttr(el, 'b', 0)].map(v => fromLinear(clamp(v / 100000, 0, 1))); break;
      case 'schemeClr': {
        const name = attr(el, 'val');
        if (name === 'phClr') { if (!phColor) return null; rgb = phColor.rgb.slice(); break; }
        const scheme = env.clrMap[name] || name;
        rgb = hexRgb(env.theme.colors[scheme]);
        break;
      }
      default: return null;
    }
    if (!rgb) return null;
    let alpha = phColor && el.localName === 'schemeClr' && attr(el, 'val') === 'phClr' ? phColor.alpha : 1;
    kids(el).forEach((mod) => {
      const v = numAttr(mod, 'val', 0) / 100000;
      switch (mod.localName) {
        case 'alpha': alpha = v; break;
        case 'alphaMod': alpha *= v; break;
        case 'alphaOff': alpha += v; break;
        case 'lumMod': case 'lumOff': case 'lum': case 'satMod': case 'satOff': case 'sat': {
          const hsl = rgbToHsl(rgb);
          if (mod.localName === 'lumMod') hsl[2] = clamp(hsl[2] * v, 0, 1);
          else if (mod.localName === 'lumOff') hsl[2] = clamp(hsl[2] + v, 0, 1);
          else if (mod.localName === 'lum') hsl[2] = clamp(v, 0, 1);
          else if (mod.localName === 'satMod') hsl[1] = clamp(hsl[1] * v, 0, 1);
          else if (mod.localName === 'satOff') hsl[1] = clamp(hsl[1] + v, 0, 1);
          else hsl[1] = clamp(v, 0, 1);
          rgb = hslToRgb(hsl);
          break;
        }
        case 'hueMod': case 'hueOff': case 'hue': {
          const hsl = rgbToHsl(rgb);
          const turn = numAttr(mod, 'val', 0) / 21600000;
          hsl[0] = mod.localName === 'hueMod' ? hsl[0] * (numAttr(mod, 'val', 0) / 100000) : (mod.localName === 'hueOff' ? hsl[0] + turn : turn);
          hsl[0] = ((hsl[0] % 1) + 1) % 1;
          rgb = hslToRgb(hsl);
          break;
        }
        case 'tint': rgb = rgb.map(c => fromLinear(toLinear(c) * v + (1 - v))); break;
        case 'shade': rgb = rgb.map(c => fromLinear(toLinear(c) * v)); break;
        case 'comp': { const hsl = rgbToHsl(rgb); hsl[0] = (hsl[0] + 0.5) % 1; rgb = hslToRgb(hsl); break; }
        case 'inv': rgb = rgb.map(c => 255 - c); break;
        case 'gray': { const y = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]; rgb = [y, y, y]; break; }
        case 'red': rgb = [v * 255, rgb[1], rgb[2]]; break;
        case 'green': rgb = [rgb[0], v * 255, rgb[2]]; break;
        case 'blue': rgb = [rgb[0], rgb[1], v * 255]; break;
        case 'redMod': rgb = [rgb[0] * v, rgb[1], rgb[2]]; break;
        case 'greenMod': rgb = [rgb[0], rgb[1] * v, rgb[2]]; break;
        case 'blueMod': rgb = [rgb[0], rgb[1], rgb[2] * v]; break;
        case 'redOff': rgb = [rgb[0] + v * 255, rgb[1], rgb[2]]; break;
        case 'greenOff': rgb = [rgb[0], rgb[1] + v * 255, rgb[2]]; break;
        case 'blueOff': rgb = [rgb[0], rgb[1], rgb[2] + v * 255]; break;
        default: break;
      }
    });
    return { rgb: rgb.map(c => clamp(c, 0, 255)), alpha: clamp(alpha, 0, 1) };
  }
  const colorIn = (parent, env, phColor) => colorOf(kid(parent, COLOR_NODES), env, phColor);
  // Une couleur translucide posée sur un fond (le blanc de la page, ou la couleur de fond connue de la diapositive) : la moyenne d'un dégradé ou d'un motif, que l'éditeur ne sait pas voiler (il voile une couleur unie : inkOf).
  function flatten(color, under) {
    if (!color) return null;
    const base = under || [255, 255, 255];
    const a = color.alpha;
    return toHex(color.rgb.map((c, i) => c * a + base[i] * (1 - a)));
  }

  // La couleur d'un fond ou d'un trait telle que l'éditeur la garde : { hex, tr }. Une couleur unie conserve sa TRANSPARENCE (`a:alpha`, en pour cent de transparence : 0 opaque, 100 invisible) ; la couleur
  // moyenne d'un dégradé ou d'un motif, elle, est mêlée au fond (flatten), l'éditeur n'ayant pas de dégradé ni de motif à voiler.
  function inkOf(color, kind, under) {
    if (!color) return { hex: '', tr: 0 };
    if (kind === 'solid') return { hex: toHex(color.rgb), tr: clamp(Math.round((1 - color.alpha) * 100), 0, 100) };
    return { hex: flatten(color, under), tr: 0 };
  }

  // --- Les fonds et les traits ----------------------------------------------------------------------------------------------------------------------------------------------------------
  const FILL_NODES = ['noFill', 'solidFill', 'gradFill', 'blipFill', 'pattFill', 'grpFill'];
  // Un remplissage lu sur l'élément lui-même : { kind: 'none' } | { kind: 'solid', color } | { kind: 'grad', color } | { kind: 'blip', el } | { kind: 'patt', color, ink, back, preset } | { kind: 'group' }.
  // Un motif (`a:pattFill`) : `color` est sa couleur d'avant-plan (à défaut celle de fond), `ink` et `back` les deux couleurs lues (nulles si elles manquent), `preset` son nom (`prst`).
  function fillOfElement(el, env, phColor) {
    if (!el) return undefined;
    switch (el.localName) {
      case 'noFill': return { kind: 'none' };
      case 'solidFill': { const color = colorIn(el, env, phColor); return color ? { kind: 'solid', color } : { kind: 'none' }; }
      case 'gradFill': {
        const stops = kids(at(el, 'gsLst'), 'gs').map(gs => ({ pos: numAttr(gs, 'pos', 0), color: colorIn(gs, env, phColor) })).filter(stop => stop.color).sort((a, b) => a.pos - b.pos);
        if (!stops.length) return { kind: 'none' };
        // La couleur moyenne du dégradé : chaque arrêt pèse l'étendue qu'il couvre jusqu'à ses voisins.
        let total = 0;
        const sum = [0, 0, 0];
        let alpha = 0;
        stops.forEach((stop, i) => {
          const before = i === 0 ? stop.pos : (stop.pos - stops[i - 1].pos) / 2;
          const after = i === stops.length - 1 ? 100000 - stop.pos : (stops[i + 1].pos - stop.pos) / 2;
          const weight = Math.max(before + after, 1);
          total += weight;
          stop.color.rgb.forEach((c, k) => { sum[k] += c * weight; });
          alpha += stop.color.alpha * weight;
        });
        return { kind: 'grad', color: { rgb: sum.map(c => c / total), alpha: alpha / total } };
      }
      case 'blipFill': return { kind: 'blip', el };
      case 'pattFill': {
        const ink = colorIn(kid(el, 'fgClr'), env, phColor);
        const back = colorIn(kid(el, 'bgClr'), env, phColor);
        const color = ink || back;
        return color ? { kind: 'patt', color, ink, back, preset: attr(el, 'prst') || '' } : { kind: 'none' };
      }
      case 'grpFill': return { kind: 'group' };
      default: return undefined;
    }
  }
  const fillIn = (parent, env, phColor) => fillOfElement(kid(parent, FILL_NODES), env, phColor);
  // Le style d'un objet (`p:style`) : ses références au thème pour le fond (fillRef), le trait (lnRef) et la police (fontRef).
  function styleFill(style, env) {
    const ref = kid(style, 'fillRef');
    if (!ref) return undefined;
    const idx = numAttr(ref, 'idx', 0);
    if (idx <= 0) return { kind: 'none' };
    const list = idx >= 1001 ? env.theme.bgFills : env.theme.fills;
    const themed = list[(idx >= 1001 ? idx - 1001 : idx - 1)];
    const phColor = colorIn(ref, env);
    return themed ? fillOfElement(themed, env, phColor) : (phColor ? { kind: 'solid', color: phColor } : undefined);
  }
  // Le trait d'un objet : { width (pt), color, head, headW, headLen, tail, tailW, tailLen, dash, cap, cmpd } ou null (aucun trait). Les pièces que l'objet ne dit pas viennent du thème par sa référence (lnRef).
  function lineOf(spPr, style, env) {
    const ln = kid(spPr, 'ln');
    const ref = kid(style, 'lnRef');
    const idx = ref ? numAttr(ref, 'idx', 0) : 0;
    const themed = idx > 0 ? env.theme.lines[idx - 1] : null;
    const phColor = ref ? colorIn(ref, env) : null;
    let fill = ln ? fillIn(ln, env, phColor) : undefined;
    if (fill === undefined && themed) fill = fillIn(themed, env, phColor);
    if (fill === undefined && ref && phColor && idx > 0) fill = { kind: 'solid', color: phColor };
    if (!fill || fill.kind === 'none' || fill.kind === 'group' || fill.kind === 'blip' || !fill.color) return null;
    let width = ln ? numAttr(ln, 'w', NaN) : NaN;
    if (!Number.isFinite(width) && themed) width = numAttr(themed, 'w', NaN);
    if (!Number.isFinite(width)) width = 9525;
    const endEl = name => (ln && kid(ln, name)) || (themed && kid(themed, name));
    // Les POINTES (`headEnd` au début, `tailEnd` à la fin), que l'éditeur dessine toutes (js/shape-geometry.js : `endOf`, `endSizeOf`) : leur forme (`type` : triangle, arrow, stealth, diamond, oval) et leur taille (`w`
    // la largeur, `len` la longueur : sm, med, lg ; la moyenne est celle qu'on ne dit pas). Une pointe sans forme n'a pas de taille.
    const end = (name) => {
      const el = endEl(name);
      const type = ShapeGeometry.endOf(attr(el, 'type'));
      return { type, wide: type ? ShapeGeometry.endSizeOf(attr(el, 'w')) : '', long: type ? ShapeGeometry.endSizeOf(attr(el, 'len')) : '' };
    };
    // Le STYLE du trait, que l'éditeur dessine (js/shape-geometry.js : `dash`, `cap`) : le tiret de PowerPoint (`prstDash`) ou sa liste (`custDash` : des `ds` d'un trait et d'un vide, en millièmes de pour cent de
    // l'épaisseur) et le bout (`cap` : `rnd`, `sq`). Une liste qu'il ne sait pas dessiner (plus de huit couples, des mesures absurdes) laisse le trait plein : le rapport le dit (`dashLost`).
    const dashEl = (ln && kid(ln, ['prstDash', 'custDash'])) || (themed && kid(themed, ['prstDash', 'custDash']));
    const unitOf = (ds, name) => {
      const raw = attr(ds, name) || '';
      const n = parseFloat(raw);
      return Number.isFinite(n) ? (raw.endsWith('%') ? n / 100 : n / 100000) : NaN;
    };
    const dashText = !dashEl ? ''
      : dashEl.localName === 'prstDash' ? ((attr(dashEl, 'val') || 'solid') === 'solid' ? '' : attr(dashEl, 'val'))
        : kids(dashEl, 'ds').map(ds => unitOf(ds, 'd') + ':' + unitOf(ds, 'sp')).join(' ');
    const dash = ShapeGeometry.dashOf(dashText);
    const head = end('headEnd');
    const tail = end('tailEnd');
    return {
      width: width / EMU_PER_PT * env.ctx.k, color: fill.color, kind: fill.kind, head: head.type, headW: head.wide, headLen: head.long, tail: tail.type, tailW: tail.wide, tailLen: tail.long,
      dash, dashLost: !!dashText && !dash, cap: ShapeGeometry.capOf((ln && attr(ln, 'cap')) || (themed && attr(themed, 'cap')) || ''),
      cmpd: ShapeGeometry.cmpdOf((ln && attr(ln, 'cmpd')) || (themed && attr(themed, 'cmpd')) || ''),
    };
  }
  // Les effets d'un objet que l'éditeur ne dessine pas : { shadow (ombre portée), glow (lueur, reflet, bords adoucis), relief (3D) }. Ceux de l'objet (`a:effectLst`, `a:sp3d`, `a:scene3d` de sa forme) l'emportent sur ceux
  // du style de thème que son `effectRef` cite.
  function effectsOf(spPr, style, env) {
    const out = { shadow: false, glow: false, relief: false };
    const ref = kid(style, 'effectRef');
    const idx = ref ? numAttr(ref, 'idx', 0) : 0;
    const themed = idx > 0 ? env.theme.effects[idx - 1] : null;
    kids(kid(spPr, 'effectLst') || (themed && kid(themed, 'effectLst'))).forEach((fx) => {
      if (/^(outerShdw|innerShdw|prstShdw)$/.test(fx.localName)) out.shadow = true;
      else if (/^(glow|reflection|softEdge)$/.test(fx.localName)) out.glow = true;
    });
    const solid = kid(spPr, 'sp3d') || (themed && kid(themed, 'sp3d'));
    const turn = kid(kid(kid(spPr, 'scene3d') || (themed && kid(themed, 'scene3d')), 'camera'), 'rot');
    out.relief = (!!solid && (!!kid(solid, ['bevelT', 'bevelB']) || numAttr(solid, 'extrusionH', 0) > 0 || numAttr(solid, 'contourW', 0) > 0))
      || (!!turn && (numAttr(turn, 'lat', 0) !== 0 || numAttr(turn, 'lon', 0) !== 0 || numAttr(turn, 'rev', 0) !== 0));
    return out;
  }
  // La taille à laquelle un texte a été ramené pour tenir (par tranches de 5 points), pour le détail du rapport : « réduit à 70 % ».
  // Le vrai pourcentage, au pour cent près et jamais « 100 % » (un texte réduit de 2 % est « réduit à 98 % », pas « à 100 % »).
  const shrunkLabel = scale => I18n.t('importReport.shrunkTo', { pct: Math.max(MIN_FIT_SCALE * 100, Math.min(99, Math.round(scale * 100))) });
  // Compte, dans le rapport, ce qu'un objet repris n'a pas gardé : une fois par objet et par genre.
  function tally(report, losses) {
    if (losses) losses.forEach((key) => { report[key] += 1; });
  }
  // Un rapport à zéro : celui où les essais de réduction d'un texte comptent leurs liens, leurs polices... sans rien ajouter au vrai. `parent` : le rapport dont il relaie les noms (`note`) - le décor d'un masque se lit
  // dans un rapport à part (il n'est compté qu'une fois), mais ce qu'il nomme doit arriver au détail du vrai.
  // `where` (le décor d'un masque, lu une première fois) : chaque ajout se souvient de l'objet en cours (`trail`), pour que le vrai rapport l'inscrive à son nom quand le décor y est versé.
  function blankReport(parent, where) {
    const out = {};
    const trail = [];
    REPORT_KEYS.forEach((key) => {
      if (!where) { out[key] = 0; return; }
      let value = 0;
      Object.defineProperty(out, key, { enumerable: true, get: () => value, set: (next) => { if (next > value) trail.push([key, next - value, where.object]); value = next; } });
    });
    if (parent && parent.note) Object.defineProperty(out, 'note', { value: parent.note });
    Object.defineProperty(out, 'trail', { value: trail });
    return out;
  }
  // LE DÉTAIL DU RAPPORT (11/11, « un moyen d'itérer pour améliorer la prise en charge » : le compte rendu dit OÙ et QUOI, pas seulement combien). Le vrai rapport est un rapport à zéro dont chaque compteur se souvient de
  // ce qu'on y ajoute : `where` dit où l'import en est (la diapositive, le masque ou la mise en page qui se lit, l'objet en cours) et chaque ajout s'inscrit à cet endroit, sans que les quarante endroits qui comptent
  // aient à le dire ; `note(genre, nom, n, texte)` nomme en plus ce qui n'est pas repris (une police, un format d'image, un effet d'animation, une forme) sans toucher au compte. `detailOf(genre)` rend ce qui a été vu :
  // `places` (les diapositives, puis les masques et mises en page, chacun avec son compte), `objects` (les noms d'objets de PowerPoint) et `labels` (les noms donnés), les plus nombreux d'abord, bornés.
  const DETAIL_NAMES_MAX = 40;
  const NV_NODES = ['nvSpPr', 'nvCxnSpPr', 'nvPicPr', 'nvGrpSpPr', 'nvGraphicFramePr'];
  const objectNameOf = node => String(attr(kid(kid(node, NV_NODES), 'cNvPr'), 'name') || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  function recordingReport() {
    const counts = {};
    const spots = new Map();
    const where = { slide: 0, holder: '', object: '' };
    const report = {};
    const spotOf = (key) => {
      let spot = spots.get(key);
      if (!spot) { spot = { slides: new Map(), holders: new Map(), objects: new Map(), labels: new Map(), moreObjects: 0, moreLabels: 0 }; spots.set(key, spot); }
      return spot;
    };
    const bump = (map, name, n, text) => {
      const seen = map.get(name);
      if (seen) { seen.n += n; return true; }
      if (map.size >= DETAIL_NAMES_MAX) return false;
      map.set(name, { n, text: text || '' });
      return true;
    };
    const see = (key, delta) => {
      const spot = spotOf(key);
      if (where.holder) spot.holders.set(where.holder, (spot.holders.get(where.holder) || 0) + delta);
      else if (where.slide > 0) spot.slides.set(where.slide, (spot.slides.get(where.slide) || 0) + delta);
      if (where.object && !bump(spot.objects, where.object, delta)) spot.moreObjects += delta;
    };
    REPORT_KEYS.forEach((key) => {
      counts[key] = 0;
      Object.defineProperty(report, key, {
        enumerable: true,
        get: () => counts[key],
        set: (value) => { const delta = value - counts[key]; counts[key] = value; if (delta > 0) see(key, delta); },
      });
    });
    const ranked = map => Array.from(map, ([name, entry]) => Object.assign({ name, n: entry.n }, entry.text ? { text: entry.text } : {})).sort((a, b) => b.n - a.n);
    Object.defineProperties(report, {
      where: { value: where },
      note: { value: (key, name, n, text) => { const spot = spotOf(key); const count = n === undefined ? 1 : n; if (!bump(spot.labels, name, count, text)) spot.moreLabels += count; } },
      detailOf: {
        value: (key) => {
          const spot = spots.get(key);
          const out = {};
          if (!spot) return out;
          const places = Array.from(spot.slides, ([slide, n]) => ({ slide, n })).sort((a, b) => a.slide - b.slide).concat(Array.from(spot.holders, ([holder, n]) => ({ holder, n })));
          if (places.length) out.places = places;
          if (spot.objects.size) out.objects = ranked(spot.objects);
          if (spot.moreObjects) out.moreObjects = spot.moreObjects;
          if (spot.labels.size) out.labels = ranked(spot.labels);
          if (spot.moreLabels) out.moreLabels = spot.moreLabels;
          return out;
        },
      },
    });
    return report;
  }
  // Nomme ce qui n'est pas repris dans le détail du rapport (rien dans un rapport d'essai : il ne détaille pas).
  const noteTo = (report, key, name, n, text) => { if (report && report.note && name) report.note(key, name, n, text); };
  // Où en est l'import : le rapport vrai de la lecture porte `where`.
  const whereOf = ctx => ctx.realReport.where;
  // L'objet en cours et son endroit, pour les lignes du détail qui les joignent à ce qu'elles nomment : « Tableau 5 (diapositive 7) », « Bandeau (Masque « Essai ») ».
  function placeOf(ctx) {
    const where = whereOf(ctx);
    const place = where.holder || (where.slide > 0 ? I18n.t('importReport.slideN', { n: where.slide }) : '');
    return (where.object || '?') + (place ? ' (' + place + ')' : '');
  }
  // Ce que les propriétés d'un objet (`cNvPr`) portent que l'éditeur ne garde pas : un lien (sur une image comme sur une forme) que ni l'image (enveloppée d'un lien) ni le texte de la forme (lié en entier) n'ont pris
  // (`linked`). Le texte alternatif (`descr`) est repris (`alt` du cadre, de l'image).
  function noteObject(node, losses, linked, env) {
    const props = kid(kid(node, ['nvSpPr', 'nvCxnSpPr', 'nvPicPr']), 'cNvPr');
    const link = kid(props, 'hlinkClick');
    if (!link || linked) return;
    losses.add('objectLinks');
    if (env) noteTo(env.ctx.report, 'objectLinks', placeOf(env.ctx), 1, lostLinkLabel(link, env));
  }
  // Où mène un lien d'objet que l'éditeur ne reprend pas : le rapport le dit (« vers un fichier : Budget.xlsx »), pour que la personne sache quoi corriger dans son fichier ou ce qui reste à apprendre à l'éditeur.
  // L'ordre : le genre d'action de PowerPoint (diaporama personnalisé, macro, programme, autre présentation, fichier), puis la relation (fichier ou adresse d'un autre genre, diapositive absente ou au-delà de la 500e) ;
  // un lien que l'éditeur sait lire mais que son objet ne peut pas porter (un trait, une forme trop fine) est dit tel quel.
  function lostLinkLabel(link, env) {
    const action = String(attr(link, 'action') || '');
    const rel = env.slideRels.byId.get(relAttr(link, 'id'));
    const fileName = rel && rel.href ? (String(rel.href).split(/[\\/]/).filter(Boolean).pop() || '').slice(0, 60) : '';
    const kindOf = key => I18n.t('importReport.linkLost.' + key + (fileName && /^(program|deck|file)$/.test(key) ? 'Named' : ''), { name: fileName });
    if (/^ppaction:\/\/customshow/i.test(action)) return kindOf('customShow');
    if (/^ppaction:\/\/macro/i.test(action)) return kindOf('macro');
    if (/^ppaction:\/\/program/i.test(action)) return kindOf('program');
    if (/^ppaction:\/\/hlinkpres/i.test(action)) return kindOf('deck');
    if (/^ppaction:\/\/hlinkfile/i.test(action)) return kindOf('file');
    if (rel && rel.external) return /^(https?:|mailto:|tel:)/i.test(String(rel.href || '').trim()) ? kindOf('onLine') : kindOf('file');
    const ctx = env.ctx;
    const jump = /hlinkshowjump\?jump=(\w+)/.exec(action);
    if (jump) return kindOf('onLine');
    if (rel && rel.type === 'slide') {
      const n = ctx.slideNumbers.get(rel.target) || 0;
      if (!n) return kindOf('slideAbsent');
      return n > ctx.slideCount ? kindOf('slideBeyond') : kindOf('onLine');
    }
    return kindOf('other');
  }
  // Le texte alternatif d'un objet tel que le fichier l'écrit. Un générateur de présentation (python-pptx, une exportation) y met le NOM du fichier de l'image (« logo.png ») : ce n'est pas une description, et le
  // garder ferait lire « logo point png » par un lecteur d'écran et passer l'image pour décrite (js/alt-reminder.js). Un texte qui n'est qu'un nom de fichier (il finit par l'extension d'une image) vaut donc « sans texte alternatif ».
  const FILE_NAME_ALT = /^.{1,200}\.(?:png|jpe?g|jpe|gif|bmp|dib|tiff?|svg|webp|emf|wmf|heic|heif|avif|ico)$/i;
  const descriptionOf = raw => { const text = String(raw || '').trim(); return FILE_NAME_ALT.test(text) ? '' : text; };
  const altOfObject = node => descriptionOf(attr(kid(kid(node, ['nvSpPr', 'nvCxnSpPr', 'nvPicPr', 'nvGrpSpPr', 'nvGraphicFramePr']), 'cNvPr'), 'descr'));
  // « Marquer comme décorative » (l'extension `decorative` de Microsoft dans les propriétés de l'objet, `cNvPr/extLst/ext`) : l'objet que PowerPoint dit sans texte à lire.
  const decorativeOfObject = node => {
    const props = kid(kid(node, ['nvSpPr', 'nvCxnSpPr', 'nvPicPr', 'nvGrpSpPr', 'nvGraphicFramePr']), 'cNvPr');
    return kids(kid(props, 'extLst'), 'ext').some(ext => kids(ext, 'decorative').some(mark => attr(mark, 'val') !== '0' && attr(mark, 'val') !== 'false'));
  };
  // Le lien d'un objet vers une adresse (`hlinkClick` de `cNvPr`, adresse web, courrier ou téléphone) ou une autre diapositive : { el, href }, ou null (aucun lien, ou un lien vers un fichier, un programme).
  function objectLinkOf(node, env) {
    const el = kid(kid(kid(node, ['nvSpPr', 'nvCxnSpPr', 'nvPicPr']), 'cNvPr'), 'hlinkClick');
    if (!el) return null;
    const rel = env.slideRels.byId.get(relAttr(el, 'id'));
    if (rel && rel.external) {
      const href = String(rel.href || '').trim();
      return /^(https?:|mailto:|tel:)/i.test(href) ? { el, href } : null;
    }
    const href = slideLinkHref(el, env);
    return href ? { el, href } : null;
  }
  // Les sauts de PowerPoint (`ppaction://hlinkshowjump?jump=...`) et les actions du diaporama de l'éditeur (js/frame-link.js) qui leur répondent.
  const SHOW_ACTIONS = { nextslide: 'next', previousslide: 'prev', firstslide: 'first', lastslide: 'last', lastslideviewed: 'back', endshow: 'end' };
  // Le lien d'un objet tel que le CADRE de l'éditeur le porte (`data-ff-link`, js/frame-link.js) : une adresse, une autre diapositive du fichier (`#slide-3`, qui reçoit alors son signet) ou une action du diaporama
  // (`pp:next`...) ; '' pour tout autre lien (un fichier, un programme, une macro, un diaporama personnalisé). Les sauts « suivante, précédente, première, dernière » restent des actions - ils suivent l'ordre des
  // diapositives, comme dans PowerPoint - au lieu de devenir la diapositive que le fichier visait.
  function frameLinkOf(node, env) {
    const el = kid(kid(kid(node, ['nvSpPr', 'nvCxnSpPr', 'nvPicPr']), 'cNvPr'), 'hlinkClick');
    if (!el) return '';
    const jump = /hlinkshowjump\?jump=(\w+)/.exec(attr(el, 'action') || '');
    if (jump) return SHOW_ACTIONS[jump[1]] ? FrameLink.hrefOfAction(SHOW_ACTIONS[jump[1]]) : '';
    const found = objectLinkOf(node, env);
    return found ? FrameLink.text(found.href) : '';
  }
  function noteEffects(effects, losses, withRelief) {
    if (effects.shadow) losses.add('shadows');
    if (effects.glow) losses.add('effects');
    if (withRelief && effects.relief) losses.add('relief');
  }

  // --- Le thème, le masque, la mise en page ---------------------------------------------------------------------------------------------------------------------------------------------
  function readTheme(doc) {
    const root = doc ? doc.documentElement : null;
    const elements = kid(root, 'themeElements');
    const colors = {};
    kids(at(elements, 'clrScheme')).forEach((el) => {
      const node = kid(el, ['srgbClr', 'sysClr']);
      colors[el.localName] = node ? (attr(node, 'lastClr') || (node.localName === 'srgbClr' ? attr(node, 'val') : SYSTEM_COLORS[attr(node, 'val')])) : null;
    });
    const font = name => attr(at(elements, 'fontScheme/' + name + '/latin'), 'typeface') || '';
    const fmt = at(elements, 'fmtScheme');
    return {
      name: attr(root, 'name') || '', colors, major: font('majorFont'), minor: font('minorFont'),
      fills: kids(kid(fmt, 'fillStyleLst')), lines: kids(kid(fmt, 'lnStyleLst')), effects: kids(kid(fmt, 'effectStyleLst')), bgFills: kids(kid(fmt, 'bgFillStyleLst')),
    };
  }
  const CLR_MAP_DEFAULT = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2', accent1: 'accent1', accent2: 'accent2', accent3: 'accent3', accent4: 'accent4', accent5: 'accent5', accent6: 'accent6', hlink: 'hlink', folHlink: 'folHlink' };
  function clrMapOf(el, fallback) {
    const out = Object.assign({}, fallback);
    if (el) for (let i = 0; i < el.attributes.length; i++) out[el.attributes[i].name] = el.attributes[i].value;
    return out;
  }
  // Le nom d'une police, celle du thème (`+mj-lt`, `+mn-lt`) comprise.
  function faceOf(name, theme) {
    let face = String(name || '').trim();
    if (face.charAt(0) === '+') face = face.indexOf('mj') === 1 ? theme.major : theme.minor;
    return String(face || '').trim();
  }
  // La famille de remplacement la plus proche parmi celles de l'éditeur (Roboto par défaut, Arial, Times New Roman, Georgia, Courier New, Calibri) ; null : celle de l'éditeur.
  // Marianne et les polices libres du catalogue (js/free-fonts.js) gardent leur nom (`keptFamily`) : le PDF sait les écrire (fenêtre « Polices du document »).
  function familyOf(name, theme) {
    const face = faceOf(name, theme);
    const key = face.toLowerCase();
    return key ? ExportCommon.Ooxml.keptFamily(face) || ExportCommon.Ooxml.nearestFamily(key) : null;
  }
  // Le thème du fichier dans la forme du thème d'une présentation (js/slide-theme.js) : son nom, le fond et le texte (par la correspondance de couleurs du masque : « fond 1 » et « texte 1 »), les titres (la couleur du
  // premier niveau du style de titre du masque, le texte à défaut), les six accents et les deux polices (la plus proche parmi celles de l'éditeur, Roboto à défaut). null quand une couleur manque ou que l'éditeur n'a pas
  // de thème.
  function themeOf(master) {
    if (!master || !master.theme || typeof SlideTheme === 'undefined') return null;
    const { theme, clrMap } = master;
    const hexOf = key => { const rgb = hexRgb(theme.colors[clrMap[key] || key]); return rgb ? '#' + toHex(rgb) : ''; };
    const text = hexOf('tx1');
    let title = '';
    try {
      const fill = kid(at(master.txStyles.title, 'lvl1pPr/defRPr'), 'solidFill');
      const hex = fill ? colorHexOf(fill, { theme, clrMap, bgRgb: [255, 255, 255] }) : '';
      title = hex ? '#' + hex : '';
    } catch (e) {
      title = '';
    }
    const family = name => familyOf(name, theme) || 'Roboto';
    const colors = { bg: hexOf('bg1'), text, title: title || text };
    for (let i = 1; i <= 6; i++) colors['accent' + i] = hexOf('accent' + i);
    if (Object.keys(colors).some(key => !colors[key])) return null;
    return SlideTheme.normalize({ v: 1, name: theme.name, colors, fonts: { title: family(theme.major), body: family(theme.minor) } });
  }

  // --- La cascade des styles de texte ---------------------------------------------------------------------------------------------------------------------------------------------------------
  // Les propriétés de paragraphe retenues d'une suite d'éléments `lvlNpPr` / `pPr` (du moins prioritaire au plus prioritaire) : l'alignement et la puce (la première de ces trois qui en dit une : aucune, un caractère, un
  // numéro), avec sa police ; puis l'interligne et les espaces avant et après (`{ pct, val }`) et les retraits (`marL`, `indent`, en EMU), que `spacingOf` met aux réglages de l'éditeur et, pour le rapport seulement
  // (l'éditeur n'en reprend rien), le sens de l'écriture, la couleur et la taille de la puce.
  function foldParagraph(list) {
    const out = { algn: 'l', bullet: null, blip: false, lnSpc: null, spcBef: null, spcAft: null, marL: 0, indent: 0, rtl: false, buClr: null, buSz: null, tabSz: null, tabStops: null };
    list.forEach((el) => {
      if (!el) return;
      if (el.hasAttribute('algn')) out.algn = el.getAttribute('algn');
      if (el.hasAttribute('marL')) out.marL = numAttr(el, 'marL', out.marL);
      if (el.hasAttribute('indent')) out.indent = numAttr(el, 'indent', out.indent);
      if (el.hasAttribute('rtl')) out.rtl = bool(el.getAttribute('rtl'));
      if (el.hasAttribute('defTabSz')) out.tabSz = numAttr(el, 'defTabSz', out.tabSz);
      const tabList = kid(el, 'tabLst');
      if (tabList) out.tabStops = kids(tabList, 'tab').map(tab => ({ pos: numAttr(tab, 'pos', 0), algn: attr(tab, 'algn') || 'l' }));
      ['lnSpc', 'spcBef', 'spcAft'].forEach((name) => {
        const spacing = kid(kid(el, name), ['spcPct', 'spcPts']);
        if (spacing) out[name] = { pct: spacing.localName === 'spcPct', val: numAttr(spacing, 'val', 0) };
      });
      const bulletColor = kid(el, ['buClrTx', 'buClr']);
      if (bulletColor) out.buClr = bulletColor.localName === 'buClr' ? kid(bulletColor, COLOR_NODES) : null;
      const bulletSize = kid(el, ['buSzTx', 'buSzPct', 'buSzPts']);
      if (bulletSize) out.buSz = bulletSize.localName === 'buSzTx' ? null : { pct: bulletSize.localName === 'buSzPct', val: numAttr(bulletSize, 'val', 0) };
      const bullet = kid(el, ['buNone', 'buChar', 'buAutoNum', 'buBlip']);
      if (bullet) {
        out.blip = bullet.localName === 'buBlip';
        // Une puce en image (`buBlip`) devient le rond de l'éditeur, de la couleur du texte (le rapport le dit) : la police d'une puce de caractère ne la touche pas.
        if (bullet.localName === 'buNone') out.bullet = null;
        else if (bullet.localName === 'buBlip') out.bullet = { kind: 'char', char: '•', font: '', picture: true };
        else if (bullet.localName === 'buChar') out.bullet = { kind: 'char', char: attr(bullet, 'char') || '•', font: out.bullet && out.bullet.font };
        else out.bullet = { kind: 'auto', type: attr(bullet, 'type') || 'arabicPeriod', start: numAttr(bullet, 'startAt', 1) };
      }
      const font = attr(kid(el, 'buFont'), 'typeface');
      if (font && out.bullet && !out.bullet.picture) out.bullet.font = font;
    });
    return out;
  }
  // Les propriétés de série de caractères retenues d'une suite de sources (éléments `defRPr` / `rPr`, ou { fillEl } pour la couleur de police d'un objet), du moins prioritaire au plus prioritaire.
  // `uKind` (la sorte de soulignement : double, pointillé, tireté et ondulé sont repris, le reste compté), `fx` (une ombre, une lueur ou un reflet) et `outline` (un contour) ne servent qu'au rapport : l'éditeur n'en reprend rien.
  function foldRun(sources) {
    const out = { sz: null, b: false, i: false, u: false, uKind: '', spc: 0, strike: false, cap: '', baseline: 0, fill: undefined, fx: false, outline: false, shadowEl: null, strokeEl: null, face: '', highlight: null, link: null };
    sources.forEach((src) => {
      if (!src) return;
      if (!src.localName) { if (src.fillEl) out.fill = src.fillEl; if (src.bold) out.b = true; return; }
      if (src.hasAttribute('sz')) out.sz = numAttr(src, 'sz', out.sz);
      if (src.hasAttribute('b')) out.b = bool(src.getAttribute('b'));
      if (src.hasAttribute('i')) out.i = bool(src.getAttribute('i'));
      if (src.hasAttribute('u')) { out.u = src.getAttribute('u') !== 'none'; out.uKind = src.getAttribute('u'); }
      if (src.hasAttribute('spc')) out.spc = numAttr(src, 'spc', out.spc);
      if (src.hasAttribute('strike')) out.strike = src.getAttribute('strike') !== 'noStrike';
      if (src.hasAttribute('cap')) out.cap = src.getAttribute('cap') === 'none' ? '' : src.getAttribute('cap');
      if (src.hasAttribute('baseline')) out.baseline = numAttr(src, 'baseline', 0);
      const fill = kid(src, FILL_NODES);
      if (fill) out.fill = fill;
      // L'ombre portée (`a:outerShdw` avec une couleur) et le contour plein (`a:ln` avec `a:solidFill`) sont repris ; tout autre effet (lueur, reflet, ombre intérieure ou prédéfinie, bords adoucis) et un contour en dégradé, motif ou image sont comptés.
      const effects = kid(src, 'effectLst');
      if (effects) {
        out.shadowEl = null;
        out.fx = false;
        kids(effects).forEach((fx) => { if (fx.localName === 'outerShdw' && !out.shadowEl && kid(fx, COLOR_NODES)) out.shadowEl = fx; else out.fx = true; });
      }
      const outline = kid(src, 'ln');
      if (outline) {
        const solid = kid(outline, 'solidFill');
        out.strokeEl = solid ? outline : null;
        out.outline = !solid && !!kid(outline, ['gradFill', 'pattFill', 'blipFill']);
      }
      const face = attr(kid(src, 'latin'), 'typeface');
      if (face) out.face = face;
      const highlight = kid(kid(src, 'highlight'), COLOR_NODES);
      if (highlight) out.highlight = highlight;
      const link = kid(src, 'hlinkClick');
      if (link) out.link = link;
    });
    return out;
  }

  // --- Le texte d'un objet ---------------------------------------------------------------------------------------------------------------------------------------------------------------
  // `shape` : { env, roots (les conteneurs de styles du moins au plus prioritaire : styles par défaut, masque, espaces réservés, liste de l'objet), fontRef (la couleur de police du style de l'objet), scale (la
  // réduction de taille que PowerPoint a appliquée au texte trop long) }.
  const BADGE = '<span class="page-number-badge" contenteditable="false" data-format="n">#</span>';
  const FIELD_MARK = '%%SLIDENUM%%';   // la place de la pastille dans la série de caractères que runMarkup écrit pour un champ
  function colorHexOf(el, env) {
    if (!el) return '';
    const color = COLOR_NODES.indexOf(el.localName) >= 0 ? colorOf(el, env) : (fillOfElement(el, env) || {}).color;
    return color ? flatten(color, env.bgRgb) : '';
  }
  // L'adresse du signet d'une diapositive, `slide-3` : la même dans toutes les langues ; son nom, celui que la liste « Dans ce document » montre. Une diapositive que vise un lien reçoit l'un et l'autre
  // (slideProps, anchorsOf).
  const slideAnchorId = n => 'slide-' + n;
  // Le lien (`hlinkClick`) vers une autre diapositive du fichier : `#slide-3`, ou '' quand il n'en vise aucune que l'éditeur a reprise (une diapositive au-delà de la 500e, absente du fichier, la fin du
  // diaporama). Le lien « diapositive suivante, précédente, première, dernière » de PowerPoint se compte depuis la diapositive du lien. La diapositive visée est notée (`ctx.linkedSlides`) : elle porte
  // alors son signet.
  function slideLinkHref(el, env) {
    const ctx = env.ctx;
    const jump = /hlinkshowjump\?jump=(\w+)/.exec(attr(el, 'action') || '');
    let n = 0;
    if (jump) {
      n = { nextslide: ctx.slideNumber + 1, previousslide: ctx.slideNumber - 1, firstslide: 1, lastslide: ctx.slideCount }[jump[1]] || 0;
    } else {
      const rel = env.slideRels.byId.get(relAttr(el, 'id'));
      n = rel && !rel.external && rel.type === 'slide' ? ctx.slideNumbers.get(rel.target) || 0 : 0;
    }
    if (n < 1 || n > ctx.slideCount) return '';
    ctx.linkedSlides.add(n);
    return '#' + slideAnchorId(n);
  }
  function linkHref(link, env, report) {
    if (!link) return '';
    const rel = env.slideRels.byId.get(relAttr(link, 'id'));
    if (rel && rel.external) {
      const href = String(rel.href || '').trim();
      return /^(https?:|mailto:|tel:)/i.test(href) ? href : '';
    }
    const href = slideLinkHref(link, env);
    if (!href && ((rel && rel.type === 'slide') || /hlinkshowjump\?jump=(?!endshow)/.test(attr(link, 'action') || ''))) report.slideLinks += 1;
    return href;
  }
  // L'ombre et le contour d'une série de caractères en valeurs de « Caractère… » (js/character-format.js) : { textShadow: « 1.5pt 1.5pt 2pt #00000066 », textStroke: « 0.75pt #ff0000 » } ; vide quand la série n'en a pas.
  function textEffectsMarkup(run, shape) {
    const env = shape.env;
    const scale = shape.scale * env.ctx.k / EMU_PER_PT;
    const hexOf = rgb => '#' + rgb.map(c => ('0' + Math.round(c).toString(16)).slice(-2)).join('');
    const out = {};
    if (run.shadowEl) {
      const color = colorIn(run.shadowEl, env, null);
      if (color && color.alpha > 0) {
        const dist = numAttr(run.shadowEl, 'dist', 0) * scale;
        const dir = numAttr(run.shadowEl, 'dir', 0) / 60000 * Math.PI / 180;
        const alpha = color.alpha < 0.995 ? ('0' + Math.round(color.alpha * 255).toString(16)).slice(-2) : '';
        out.textShadow = fixed(Math.cos(dir) * dist) + 'pt ' + fixed(Math.sin(dir) * dist) + 'pt ' + fixed(numAttr(run.shadowEl, 'blurRad', 0) * scale) + 'pt ' + hexOf(color.rgb) + alpha;
      }
    }
    if (run.strokeEl) {
      const hex = colorHexOf(kid(run.strokeEl, 'solidFill'), env);
      const width = numAttr(run.strokeEl, 'w', 9525) * scale;
      if (hex && width > 0) out.textStroke = fixed(width) + 'pt #' + hex.toLowerCase();
    }
    return out;
  }
  // Une série de caractères : le texte avec les marques de l'éditeur (gras, italique, souligné, barré, exposant, indice, lien) et son style (taille, couleur, police, surlignage).
  function runMarkup(text, run, shape) {
    const env = shape.env;
    const shown = run.cap === 'all' ? text.toLocaleUpperCase() : text;
    const href = linkHref(run.link, env, shape.report || env.ctx.report);
    const style = ['font-size: ' + fixed(Math.max(1, (run.sz ? run.sz / 100 : DEFAULT_SIZE_PT) * shape.scale * env.ctx.k)) + 'pt'];
    const color = href ? '' : colorHexOf(run.fill, env);
    if (color && color !== '000000' && color !== EDITOR_TEXT) style.push('color: #' + color);
    const family = familyOf(run.face, env.theme);
    if (family) style.push('font-family: ' + family);
    const highlight = colorHexOf(run.highlight, env);
    if (highlight) style.push('background-color: #' + highlight);
    // L'espacement des caractères suit la taille du texte posé (la page et la réduction), les petites capitales sont celles de l'éditeur (« Caractère… », js/character-format.js).
    const effects = textEffectsMarkup(run, shape);
    const character = CharacterFormat.declarations(Object.assign({ letterSpacing: (run.spc / 100) * shape.scale * env.ctx.k, smallCaps: run.cap === 'small' }, effects));
    if (character) style.push(character);
    let html = '<span style="' + style.join('; ') + '">' + spaced(shown) + '</span>';
    if (run.b) html = '<strong>' + html + '</strong>';
    if (run.i) html = '<em>' + html + '</em>';
    if (run.u && !href) {
      const line = CharacterFormat.underlineOfPowerPoint(run.uKind).style;
      html = line ? '<u style="text-decoration-style: ' + line + '">' + html + '</u>' : '<u>' + html + '</u>';
    }
    if (run.strike) html = '<s>' + html + '</s>';
    if (run.baseline > 0) html = '<sup>' + html + '</sup>';
    else if (run.baseline < 0) html = '<sub>' + html + '</sub>';
    if (href) html = '<a href="' + escAttr(href) + '">' + html + '</a>';
    return html;
  }
  // Le caractère qu'une puce de caractère affiche : tel quel, ou traduit de sa police de symboles ; null quand cette police est de symboles et que le caractère n'y est pas connu.
  function bulletGlyph(bullet) {
    const font = (bullet.font || '').trim();
    if (!SYMBOL_FONTS.test(font)) return bullet.char;
    const table = /^symbol$/i.test(font) ? SYMBOL : (/^wingdings$/i.test(font) ? WINGDINGS : {});
    return table[bullet.char] || null;
  }
  function bulletOf(bullet) {
    if (!bullet) return null;
    if (bullet.kind === 'auto') return { tag: 'ol', style: NUMBERING[bullet.type] || 'decimal', start: bullet.start };
    if (/^[☐☑☒]$/.test(bullet.char)) return { tag: 'task', style: '', checked: bullet.char !== '☐' };
    const glyph = bulletGlyph(bullet);
    if (glyph === null || BULLET_DISC.test(glyph)) return { tag: 'ul', style: 'disc' };
    if (BULLET_CIRCLE.test(glyph)) return { tag: 'ul', style: 'circle' };
    if (BULLET_SQUARE.test(glyph)) return { tag: 'ul', style: 'square' };
    // Tout autre signe : un signe choisi, quand l'éditeur sait l'écrire (un seul caractère visible).
    const char = BulletFormat.normalized(glyph);
    return { tag: 'ul', style: 'disc', char: char || '' };
  }
  // --- Ce que le fichier demande d'un texte et que l'éditeur ne sait pas faire ------------------------------------------------------------------------------------------------------------------------------
  // Le rapport le compte, une fois par texte (`shape.losses`, un ensemble de genres que l'objet qui porte le texte compte quand il est repris) ; la police, elle, est comptée une fois par police.
  // Une puce que l'éditeur dessine telle que le fichier la veut : le rond, le rond creux, le carré plein, un signe choisi (« Puce… »), les cases, les numéros « 1. », « a. » et « i. ». Les autres numéros sont remplacés par le plus proche ;
  // un caractère d'une police de symboles que l'on ne sait pas traduire, ou qui n'est pas un seul caractère visible, garde le rond.
  function bulletKept(bullet) {
    if (bullet.kind === 'auto') return /^(arabicPeriod|alphaLcPeriod|romanLcPeriod)$/.test(bullet.type);
    const style = bulletOf(bullet);
    if (style.tag === 'task') return true;
    return bulletGlyph(bullet) !== null && style.char !== '';
  }
  // La couleur et la taille d'une puce quand elles ne sont pas celles du début de son texte (les réglages `bulletColor` et `bulletSize` du point, js/list-markers.js) : { color: '#ff0000', size: '21pt' }, chacun
  // à null quand la puce suit son texte. Une taille en pour cent est ce pour cent de la taille du début du texte ; l'éditeur la garde en points, à la taille du texte posé (`shape.scale`, `ctx.k`).
  function bulletLookOf(para, first, env, shape) {
    const run = first || foldRun([]);
    const plain = hex => (!hex || hex === EDITOR_TEXT ? '000000' : hex.toLowerCase());
    const out = { color: null, size: null };
    if (para.buClr) {
      const bullet = colorHexOf(para.buClr, env);
      if (bullet && plain(bullet) !== plain(colorHexOf(run.fill, env))) out.color = '#' + bullet.toLowerCase();
    }
    const size = para.buSz;
    if (size) {
      const text = run.sz || DEFAULT_SIZE_PT * 100;
      const bullet = size.pct ? text * size.val / 100000 : size.val;
      if (Math.abs(bullet - text) > (size.pct ? text * 0.03 : 100)) out.size = fixed(Math.max(1, Math.min(400, bullet / 100 * shape.scale * env.ctx.k))) + 'pt';
    }
    return out.color || out.size ? out : null;
  }
  // Une police que l'éditeur n'a pas exactement : comptée la première fois qu'un texte s'en sert.
  function noteFont(face, env, report) {
    const key = faceOf(face, env.theme).toLowerCase();
    if (!key || EDITOR_FONTS.has(key) || ExportCommon.Ooxml.keptFamily(faceOf(face, env.theme))) return;
    const seen = env.ctx.fontsSeen || (env.ctx.fontsSeen = new Set());
    if (seen.has(key)) return;
    seen.add(key);
    report.fonts += 1;
    noteTo(report, 'fonts', faceOf(face, env.theme), 1, placeOf(env.ctx));
  }
  function noteRun(value, run, found, env, report) {
    if (!value.replace(/\s+/g, '')) return;
    if (run.fx || run.outline) found.add('textEffects');
    if (run.fill && run.fill.localName === 'gradFill') found.add('textGradient');
    if (run.u && !CharacterFormat.underlineOfPowerPoint(run.uKind).exact) found.add('underlines');
    noteFont(run.face, env, report);
  }
  // L'interligne, les espaces et les retraits d'un paragraphe en réglages de l'éditeur (« Paragraphe… », js/paragraph-format.js) : { lineHeight, spaceBefore, spaceAfter, indentLeft, indentFirst }, null pour ce que le fichier ne dit pas
  // (ParagraphFormat.markup écarte de plus ce qui est déjà celui de l'éditeur : 1,42 de la taille, 0 pt, et ramène la première ligne à la marge du paragraphe). `size` : la plus grande taille du paragraphe, en points du fichier. Un interligne en pour cent est ce pour cent de la ligne simple de l'éditeur (le simple de
  // PowerPoint, 100 %, en est la ligne simple), moins la réduction que l'ajustement automatique a imposée au texte (`shape.lineCut`, en points de pour cent) ; un interligne exact est ce nombre de points par ligne, soit autant de
  // fois la plus grande taille de la ligne. Les espaces suivent la taille du texte posé, comme les caractères (`shape.scale`, la réduction ; `ctx.k`, la page) ; les retraits (`marL`, `indent`) suivent la page seule : la
  // réduction rapetisse les caractères, pas la marge. Un paragraphe de liste n'en a pas (`indents` faux) : l'éditeur y met ses propres niveaux. `first`, `last` : le premier et le dernier paragraphe du texte, dont
  // l'espace avant et l'espace après ne sont pas posés (on pense que PowerPoint ne s'en sert pas : à vérifier sur un vrai fichier).
  function spacingOf(para, size, shape, first, last, indents) {
    const grow = shape.scale * shape.env.ctx.k;
    const spaceOf = spacing => (!spacing ? null : (spacing.pct ? (spacing.val / 100000) * size * POWERPOINT_LINE * grow : (spacing.val / 100) * grow));
    const exact = !!(para.lnSpc && !para.lnSpc.pct);
    const percent = (((para.lnSpc ? para.lnSpc.val : 100000) / 1000) - (shape.lineCut || 0)) / 100;
    const ppt = exact ? (para.lnSpc.val / 100) / size : percent * ParagraphFormat.NATURAL_LINE;
    // L'éditeur pose chaque ligne au moins à la hauteur du corps de son paragraphe (14 px, 10,5 pt) fois l'interligne, quelle que soit la taille des séries de caractères : un texte de 9 pt y aurait des lignes de 12,3 pt
    // au lieu de 10,5, un tableau de lignes de 18 pt des lignes de 19 pt dont le texte, réduit en vain jusqu'à 60 %, ne tiendrait toujours pas. L'interligne est donc ramené au rapport de la
    // taille posée au corps de l'éditeur quand elle est plus petite : la ligne mesure alors ce que PowerPoint lui donne.
    const placed = size * grow;
    const line = placed > 0 && placed < STRUT_PT ? ppt * placed / STRUT_PT : ppt;
    const page = shape.env.ctx.k / EMU_PER_PT;
    return {
      pptLine: exact ? ppt : percent * POWERPOINT_LINE,
      lineHeight: line, spaceBefore: first ? null : spaceOf(para.spcBef), spaceAfter: last ? null : spaceOf(para.spcAft),
      indentLeft: indents ? para.marL * page : null, indentFirst: indents ? para.indent * page : null,
    };
  }
  // Le cran des tabulations d'un paragraphe, en EMU : celui de `defTabSz` (1 pouce, 914400, à défaut), ou, quand le paragraphe pose ses propres crans (`tabLst`), l'écart du premier si tous sont alignés à gauche et
  // régulièrement espacés (le premier, puis son double, son triple...). Des crans irréguliers, ou alignés à droite, au centre ou sur la virgule, ne se disent pas par un seul cran : `irregular` (compté au rapport, les
  // tabulations se calent alors sur le cran régulier de `defTabSz`). Le cran se compte depuis le début de la ligne du paragraphe, non depuis le bord du cadre.
  function tabStepOf(para) {
    const fallback = para.tabSz > 0 ? para.tabSz : 914400;
    const stops = para.tabStops;
    if (!stops || !stops.length) return { step: fallback, irregular: false };
    const first = stops[0].pos;
    const regular = first > 0 && stops.every((stop, i) => stop.algn === 'l' && Math.abs(stop.pos - (i + 1) * first) <= first * 0.02);
    return regular ? { step: first, irregular: false } : { step: fallback, irregular: true };
  }
  // Les paragraphes d'un corps de texte : { html (les séries de caractères), align, list ({ tag, style, start, checked, level } ou null), empty, size (pt, d'un paragraphe vide), format (son interligne et ses espaces) }.
  function paragraphsOf(txBody, shape) {
    const env = shape.env;
    const report = shape.report || env.ctx.report;
    const items = [];
    const found = new Set();
    const paragraphs = kids(txBody, 'p');
    let texted = false;
    paragraphs.forEach((p, index) => {
      const pPr = kid(p, 'pPr');
      const level = clamp(numAttr(pPr, 'lvl', 0), 0, 8);
      const levelEls = shape.roots.map(root => kid(root, 'lvl' + (level + 1) + 'pPr'));
      const para = foldParagraph(levelEls.concat([pPr]));
      const defs = levelEls.map(el => kid(el, 'defRPr'));
      if (shape.fontRef || shape.bold) defs.splice(1, 0, { fillEl: shape.fontRef, bold: shape.bold });
      let html = '';
      let text = '';
      let first = null;
      let tallest = 0;
      let hasTab = false;
      kids(p).forEach((node) => {
        if (node.localName === 'br') { html += '<br>'; text += '\n'; return; }
        if (node.localName !== 'r' && node.localName !== 'fld') return;
        if (node.localName === 'fld' && /^slidenum/i.test(attr(node, 'type') || '')) {
          // Le champ de numéro de diapositive est la pastille de numéro de l'éditeur, que la Lecture, le diaporama et les exports résolvent (js/slides-entry.js:resolveSlideNumbers) ; il garde la taille, la couleur, la
          // police et le gras de son champ (`rPr`), qui le posent comme le reste du texte (une diapositive au numéro blanc sur un bandeau sombre ne le perd pas).
          const field = foldRun(defs.concat([kid(node, 'rPr')]));
          html += runMarkup(FIELD_MARK, field, shape).replace(FIELD_MARK, BADGE);
          text += '#';
          tallest = Math.max(tallest, field.sz ? field.sz / 100 : DEFAULT_SIZE_PT);
          if (!first) first = field;
          noteRun('#', field, found, env, report);
          return;
        }
        const value = (kid(node, 't') || { textContent: '' }).textContent;
        if (!value) return;
        const run = foldRun(defs.concat([kid(node, 'rPr')]));
        if (!run.link && shape.objectLink) { run.link = shape.objectLink; shape.objectLinkUsed = true; }
        html += runMarkup(value, run, shape);
        text += value;
        if (value.indexOf('\t') >= 0) hasTab = true;
        tallest = Math.max(tallest, run.sz ? run.sz / 100 : DEFAULT_SIZE_PT);
        if (!first && value.replace(/\s+/g, '')) first = run;
        noteRun(value, run, found, env, report);
      });
      const empty = !text.replace(/\s+/g, '');
      const list = !empty && para.bullet ? Object.assign(bulletOf(para.bullet), { level, look: bulletLookOf(para, first, env, shape) }) : null;
      const endRun = foldRun(defs.concat([kid(p, 'endParaRPr')]));
      const endSize = endRun.sz ? endRun.sz / 100 : DEFAULT_SIZE_PT;
      const format = spacingOf(para, tallest || endSize, shape, index === 0, index === paragraphs.length - 1, !list);
      if (hasTab) {
        const tabs = tabStepOf(para);
        format.tabSize = tabs.step * env.ctx.k / EMU_PER_PT;
        if (tabs.irregular) found.add('tabs');
      }
      items.push({
        html, align: para.algn, rtl: para.rtl, list, empty, text, size: endSize * shape.scale * env.ctx.k,
        format,
        lead: { size: (tallest || endSize) * shape.scale * env.ctx.k, css: format.lineHeight, ppt: format.pptLine },
      });
      if (!empty) {
        texted = true;
        if (para.blip) found.add('bulletImages');
        if (list && !bulletKept(para.bullet)) found.add('bulletChars');
      }
    });
    if (texted && shape.losses) found.forEach((key) => { shape.losses.add(key); });
    return items;
  }
  const ALIGNS = { ctr: 'center', r: 'right', just: 'justify', dist: 'justify', justLow: 'justify' };
  function paragraphTag(item, inList) {
    // L'alignement, l'interligne et les espaces avant et après : les attributs et le style que l'éditeur écrit lui-même.
    // Un paragraphe de droite à gauche (`rtl`) garde son alignement dit en toutes lettres (PowerPoint dit « gauche » ou « droite » sans le retourner) et ses retraits depuis la marge de droite.
    const attrs = TextDirection.markup(item.rtl) + ParagraphFormat.markup(item.format, ALIGNS[item.align] || (item.rtl ? 'left' : undefined), item.rtl);
    // L'animation d'un paragraphe (« un paragraphe à la fois ») est sur le paragraphe lui-même, ou sur son point de liste (assemble) : un point s'anime avec ses sous-points.
    const animated = inList ? '' : (item.anim || '');
    if (!item.empty) return '<p' + attrs + animated + '>' + item.html + '</p>';
    // Un paragraphe vide garde la hauteur de sa ligne : une espace insécable à la taille du paragraphe (au delà de la taille de l'éditeur).
    if (inList || item.size < 12) return '<p' + attrs + animated + '></p>';
    return '<p' + attrs + animated + '><span style="font-size: ' + fixed(item.size) + 'pt"> </span></p>';
  }
  // Les paragraphes en balisage : les listes sont emboîtées selon leur niveau (jamais de saut de niveau : un élément de niveau 3 sous un de niveau 1 est de niveau 2), une liste change quand sa sorte ou son style change.
  function assemble(items) {
    let out = '';
    const stack = [];
    // Les niveaux du fichier des listes ouvertes, du premier au dernier : le rang d'un niveau dans cette pile est sa profondeur. Un texte dont le premier point est de niveau 2 (un schéma SmartArt écrit ses points au niveau 1
    // ou 2, avec les mêmes retraits) et dont les suivants sont de ce même niveau est une liste à plat, non un premier point suivi de sous-points.
    const levels = [];
    const closeTo = (depth) => { while (stack.length > depth) out += '</li></' + (stack.pop().tag === 'ol' ? 'ol' : 'ul') + '>'; };
    items.forEach((item) => {
      if (!item.list) { closeTo(0); levels.length = 0; out += paragraphTag(item, false); return; }
      while (levels.length && levels[levels.length - 1] > item.list.level) levels.pop();
      if (!levels.length || levels[levels.length - 1] < item.list.level) levels.push(item.list.level);
      const level = Math.min(levels.length - 1, stack.length);
      closeTo(level + 1);
      const key = item.list.tag + ':' + item.list.style + ':' + (item.list.char || '') + ':' + (item.rtl ? 'rtl' : '');
      const top = stack[level];
      let open = '';
      if (top && top.key === key) {
        out += '</li>';
      } else {
        if (top) closeTo(level);
        const l = item.list;
        const way = TextDirection.markup(item.rtl);
        if (l.tag === 'ol') open = '<ol' + way + (l.style && l.style !== 'decimal' ? ' data-number-style="' + l.style + '"' : '') + (l.start > 1 ? ' start="' + l.start + '"' : '') + '>';
        else if (l.tag === 'task') open = '<ul' + way + ' data-type="taskList">';
        else open = '<ul' + way + (l.style !== 'disc' ? ' data-bullet-style="' + l.style + '"' : '') + BulletFormat.markup(l.char) + '>';
        out += open;
        stack[level] = { tag: l.tag, key };
        stack.length = level + 1;
      }
      out += item.list.tag === 'task' ? '<li data-type="taskItem" data-checked="' + (item.list.checked ? 'true' : 'false') + '"' + (item.anim || '') + '>' : '<li' + (item.list.look ? ListMarkers.markup(item.list.look.color, item.list.look.size) : '') + (item.anim || '') + '>';
      out += paragraphTag(item, true);
    });
    closeTo(0);
    return out;
  }

  // --- La géométrie : la boîte d'un objet, ses groupes -----------------------------------------------------------------------------------------------------------------------------------------------------------
  function xfrmOf(spPr) {
    const x = kid(spPr, 'xfrm');
    const off = kid(x, 'off');
    const ext = kid(x, 'ext');
    if (!x || !off || !ext) return null;
    return {
      x: numAttr(off, 'x', 0), y: numAttr(off, 'y', 0), w: numAttr(ext, 'cx', 0), h: numAttr(ext, 'cy', 0),
      rot: numAttr(x, 'rot', 0) / 60000, flipH: bool(attr(x, 'flipH')), flipV: bool(attr(x, 'flipV')),
      chOff: kid(x, 'chOff') ? { x: numAttr(kid(x, 'chOff'), 'x', 0), y: numAttr(kid(x, 'chOff'), 'y', 0) } : null,
      chExt: kid(x, 'chExt') ? { w: numAttr(kid(x, 'chExt'), 'cx', 0), h: numAttr(kid(x, 'chExt'), 'cy', 0) } : null,
    };
  }
  // La boîte d'un objet d'un groupe, dans le repère de la diapositive : `groups` va du groupe le plus proche au plus lointain, chacun avec le repère de ses enfants (chOff, chExt), sa boîte, son angle et ses retournements.
  function place(box, groups) {
    const b = Object.assign({}, box);
    groups.forEach((g) => {
      const sx = g.chExt && g.chExt.w ? g.w / g.chExt.w : 1;
      const sy = g.chExt && g.chExt.h ? g.h / g.chExt.h : 1;
      const origin = g.chOff || { x: g.x, y: g.y };
      b.x = g.x + (b.x - origin.x) * sx;
      b.y = g.y + (b.y - origin.y) * sy;
      b.w *= sx;
      b.h *= sy;
      if (g.flipH) { b.x = 2 * g.x + g.w - b.x - b.w; b.flipH = !b.flipH; b.rot = -b.rot; }
      if (g.flipV) { b.y = 2 * g.y + g.h - b.y - b.h; b.flipV = !b.flipV; b.rot = -b.rot; }
      if (g.rot) {
        const gx = g.x + g.w / 2;
        const gy = g.y + g.h / 2;
        const dx = b.x + b.w / 2 - gx;
        const dy = b.y + b.h / 2 - gy;
        const a = g.rot * Math.PI / 180;
        b.x = gx + dx * Math.cos(a) - dy * Math.sin(a) - b.w / 2;
        b.y = gy + dx * Math.sin(a) + dy * Math.cos(a) - b.h / 2;
        b.rot += g.rot;
      }
    });
    return b;
  }
  // La boîte en points sur la page de l'éditeur, l'angle ramené dans [0, 360[.
  function inPoints(box, k) {
    const turn = ((Math.round(box.rot * 100) / 100 % 360) + 360) % 360;
    return { x: box.x / EMU_PER_PT * k, y: box.y / EMU_PER_PT * k, w: box.w / EMU_PER_PT * k, h: box.h / EMU_PER_PT * k, rot: turn, flipH: box.flipH, flipV: box.flipV };
  }
  // Les deux bouts d'un trait dans une boîte (début en haut à gauche, fin en bas à droite, puis retournée et tournée comme l'objet), en points.
  function lineEnds(b) {
    const hw = b.w / 2;
    const hh = b.h / 2;
    const a = b.rot * Math.PI / 180;
    const end = (px, py) => {
      const x = b.flipH ? -px : px;
      const y = b.flipV ? -py : py;
      return [b.x + hw + x * Math.cos(a) - y * Math.sin(a), b.y + hh + x * Math.sin(a) + y * Math.cos(a)];
    };
    return [end(-hw, -hh), end(hw, hh)];
  }
  function lineHtml(start, end, look, layer) {
    const flip = (start[0] > end[0] ? 'h' : '') + (start[1] > end[1] ? 'v' : '');
    return FreeFrame.html({
      x: Math.min(start[0], end[0]), y: Math.min(start[1], end[1]), w: Math.abs(end[0] - start[0]), h: Math.abs(end[1] - start[1]),
      shape: ShapeGeometry.LINE, flip, line: '#' + look.color, lw: look.width, lineTr: look.tr || 0, dash: look.dash || '', cap: look.cap || '', cmpd: look.cmpd || '',
      head: look.head || '', headW: look.headW || '', headLen: look.headLen || '', tail: look.tail || '', tailW: look.tailW || '', tailLen: look.tailLen || '', layer: layer || '', alt: look.alt || '', decorative: look.decorative || '',
    }, '');
  }

  const HOST_WIDTH_PX = 4000;                      // la largeur de l'hôte caché où se mesure un texte (plus large que toute page)
  const ROBOTO_FACES = ['400 14px Roboto', 'italic 400 14px Roboto', '700 14px Roboto', 'italic 700 14px Roboto'];
  // --- Ce que l'éditeur fait du texte ---------------------------------------------------------------------------------------------------------------------------------------------------------------
  // L'éditeur pose le texte avec un interligne de 1,42, PowerPoint avec environ 1,2 : un texte qui tenait dans sa boîte y est plus haut, et la boîte, qui grandit avec lui, peut sortir de la page. La hauteur que
  // l'éditeur donnera à un cadre est donc MESURÉE, dans un hôte caché qui a les règles de l'éditeur (la classe `tiptap`) : le même moteur de texte, les mêmes polices, la même largeur.
  function measureHost(ctx) {
    if (!ctx.host) {
      const host = document.createElement('div');
      host.className = 'tiptap';
      host.setAttribute('aria-hidden', 'true');
      host.style.cssText = 'position: fixed; left: -100000px; top: 0; width: ' + HOST_WIDTH_PX + 'px; min-height: 0; visibility: hidden; pointer-events: none; zoom: 1';
      // Sous le conteneur de l'éditeur, à l'échelle 1 de la page (EditorCore.pageScale, comme toute mesure de l'éditeur) : une partie des règles du texte et des tableaux (interligne, colonnes, réserve des lignes) ne
      // s'applique qu'à ce qu'il contient. Hors de lui, le texte mesuré était plus bas que celui que l'éditeur dessine (de 2 pt par ligne repliée d'un tableau : un tableau de la hauteur de la page sortait de la page).
      const container = document.getElementById('editor-container');
      (container || document.body).appendChild(host);
      ctx.host = host;
      try {
        const editor = container && typeof EditorCore !== 'undefined' && EditorCore.getEditor ? EditorCore.getEditor() : null;
        ctx.pageScale = editor && EditorCore.pageScale ? EditorCore.pageScale(editor) : null;
        if (ctx.pageScale) ctx.pageScale.measure(() => 0);
      } catch (e) {
        ctx.pageScale = null;
      }
    }
    // Le thème du fichier devient celui de la présentation : l'éditeur y écrit le texte dans la police du corps du thème (css/slide-theme.css, `html.pp-themed .tiptap`). Cette police est celle de la ligne autour de chaque
    // série de caractères d'une autre police : leurs écarts de hauteur font la ligne plus haute (près de 2 pt par ligne d'un tableau en Arial sous un thème en Calibri). L'hôte la prend aussi, pour mesurer ce que l'éditeur dessinera.
    if (ctx.theme && typeof SlideTheme !== 'undefined' && SlideTheme.fontCss) ctx.host.style.fontFamily = SlideTheme.fontCss(ctx.theme.fonts.body);
    return ctx.host;
  }
  // La hauteur, en points, d'un cadre qui porte ces paragraphes : celle que son texte lui donne, marges comprises. Un paragraphe vide garde sa ligne dans l'éditeur (ProseMirror y pose un retour à la ligne final) : la mesure
  // lui en donne une aussi.
  function measuredHeight(ctx, frame, items) {
    const host = measureHost(ctx);
    Dom.setMarkup(host, FreeFrame.html(Object.assign({}, frame, { h: 0, rot: 0, layer: '' }), assemble(items)).replace(/<p([^>]*)><\/p>/g, '<p$1><br></p>'));
    const box = host.querySelector('.pp-free-frame-box');
    return box ? box.getBoundingClientRect().height / PX_PER_PT : 0;
  }
  // L'épaisseur, en points, d'un cadre dont le texte est TOURNÉ d'un quart de tour (`vert`, `vert270`) : la place que son texte prend de gauche à droite, marges comprises, ses lignes ayant pour longueur la
  // hauteur du cadre. Le texte est mesuré mis à plat (la boîte reçoit pour largeur sa hauteur), avec les marges tournées avec lui : les 7,2 pt de chaque côté du cadre deviennent ceux du haut et du bas de la boîte à plat.
  const TURN_PAD_PT = 2 * (FRAME_PAD_X_PT - FRAME_PAD_Y_PT);
  function measuredThickness(ctx, frame, items) {
    return measuredHeight(ctx, Object.assign({}, frame, { vert: '', w: frame.h + TURN_PAD_PT }), items) + TURN_PAD_PT;
  }
  // Le texte d'un objet, réduit s'il ne tient pas dans `room` points de haut (jusqu'à 60 % de sa taille : au delà, il dépasse). Rend { items, natural (sa hauteur mesurée), scale }. `measure` : la mesure
  // d'un texte tourné (`measuredThickness`), dont `room` est alors la largeur de la boîte.
  function fitText(ctx, frame, txBody, shape, room, cap, first, measure = measuredHeight) {
    const limit = Math.min(room * (1 + FIT_SLACK), cap);
    const natural = measure(ctx, frame, first);
    if (natural <= limit) return { items: first, natural, scale: shape.scale };
    const trial = (scale) => {
      const items = paragraphsOf(txBody, Object.assign({}, shape, { scale, report: blankReport(), losses: null }));
      return { items, natural: measure(ctx, frame, items), scale };
    };
    let low = shape.scale * MIN_FIT_SCALE;
    let best = trial(low);
    if (best.natural > limit) return best;
    let high = shape.scale;
    for (let i = 0; i < 6; i++) {
      const mid = (low + high) / 2;
      const tried = trial(mid);
      if (tried.natural <= limit) { best = tried; low = mid; } else { high = mid; }
    }
    return best;
  }
  // Le réglage d'ajustement du texte d'une boîte (`spAutoFit` : la boîte s'adapte à son texte, `normAutofit` : le texte se réduit, `noAutofit`), de l'objet puis de sa mise en page et de son masque ; '' : aucun dit.
  function fitKindOf(bodies) {
    for (let i = bodies.length - 1; i >= 0; i--) {
      const el = kid(bodies[i], ['spAutoFit', 'normAutofit', 'noAutofit']);
      if (el) return el.localName;
    }
    return '';
  }
  // Un objet qui dépasse la page de quelques points (un bandeau qui déborde, un cadre posé au ras) est ramené à son bord : l'éditeur signale d'un point rouge la diapositive dont un cadre sort de la page. `limit` : l'écart
  // jusqu'auquel on le ramène.
  function snapToPage(frame, page, limit) {
    if (frame.rot) return;
    const left = frame.x < 0 && frame.x > -limit ? 0 : frame.x;
    const top = frame.y < 0 && frame.y > -limit ? 0 : frame.y;
    const right = frame.x + frame.w > page.w && frame.x + frame.w < page.w + limit ? page.w : frame.x + frame.w;
    const bottom = frame.y + frame.h > page.h && frame.y + frame.h < page.h + limit ? page.h : frame.y + frame.h;
    if (right - left < 1 || bottom - top < 1) return;
    frame.x = left;
    frame.y = top;
    frame.w = right - left;
    frame.h = bottom - top;
  }

  // --- Les objets d'une diapositive -----------------------------------------------------------------------------------------------------------------------------------------------------------------------
  function placeholderOf(sp) {
    const ph = kid(at(sp, 'nvSpPr/nvPr'), 'ph');
    return ph ? { type: attr(ph, 'type') || 'obj', idx: attr(ph, 'idx') } : null;
  }
  const masterTypeOf = type => (/^(title|ctrTitle)$/.test(type) ? 'title' : (/^(dt|ftr|sldNum|hdr)$/.test(type) ? type : 'body'));
  function findPlaceholder(list, ph, byType) {
    const info = sp => placeholderOf(sp) || {};
    let hit = null;
    if (!byType && ph.idx !== null) hit = list.find(sp => info(sp).idx === ph.idx);
    if (!hit && !byType) hit = list.find(sp => info(sp).type === ph.type);
    if (!hit && !byType && /^(ctrTitle|title)$/.test(ph.type)) hit = list.find(sp => /^(ctrTitle|title)$/.test(info(sp).type));
    if (!hit && byType) hit = list.find(sp => masterTypeOf(info(sp).type) === masterTypeOf(ph.type));
    return hit || null;
  }
  const listStyleOf = sp => at(sp, 'txBody/lstStyle');
  // Le contexte d'un objet à texte : ses conteneurs de styles, de l'espace réservé qu'il remplit (mise en page, puis masque) à sa propre liste.
  function shapeContext(sp, env, style) {
    const ph = placeholderOf(sp);
    const layoutSp = ph ? findPlaceholder(env.layout.placeholders, ph) : null;
    const masterSp = ph ? findPlaceholder(env.master.placeholders, layoutSp ? placeholderOf(layoutSp) : ph, true) : null;
    const roots = [env.ctx.defaultText || env.master.txStyles.other];
    if (ph) {
      const kind = masterTypeOf(ph.type);
      roots.push(env.master.txStyles[kind === 'title' ? 'title' : (kind === 'body' ? 'body' : 'other')], listStyleOf(masterSp), listStyleOf(layoutSp));
    }
    roots.push(listStyleOf(sp));
    const fontRef = !ph && style ? kid(kid(style, 'fontRef'), COLOR_NODES) : null;
    return { ph, layoutSp, masterSp, roots: roots.filter(Boolean), fontRef };
  }
  const bodyAttr = (nodes, name) => {
    for (let i = nodes.length - 1; i >= 0; i--) if (nodes[i] && nodes[i].hasAttribute(name)) return nodes[i].getAttribute(name);
    return null;
  };
  // De quoi est fait un décor (le rapport le nomme quand il est trop lourd pour être repris) : des formes libres, des formes, des images, des traits, des textes ; `graphic` : les tableaux et les graphiques, que le
  // décompte (`n`) ne compte pas ; `biggest` : le plus gros groupe, en objets.
  const decorKind = (node) => {
    if (node.localName === 'pic') return 'pic';
    if (node.localName === 'cxnSp') return 'line';
    if (kid(kid(node, 'spPr'), 'custGeom')) return 'free';
    return descendants(kid(node, 'txBody'), 't').some(t => t.textContent.trim()) ? 'text' : 'shape';
  };
  function countTree(tree, deco) {
    kids(tree).forEach((node) => {
      if (/^(sp|pic|cxnSp)$/.test(node.localName)) {
        if (!(node.localName === 'sp' && placeholderOf(node))) {
          deco.n += 1;
          const kind = decorKind(node);
          deco.kinds[kind] = (deco.kinds[kind] || 0) + 1;
        }
      } else if (node.localName === 'grpSp') {
        const before = deco.n;
        countTree(node, deco);
        deco.biggest = Math.max(deco.biggest, deco.n - before);
      } else if (node.localName === 'graphicFrame') {
        deco.kinds.graphic = (deco.kinds.graphic || 0) + 1;
      }
    });
  }

  // Les attributs d'une case à fond de motif : le fond (`backHex`, sans dièse, peut être vide), les deux marques du motif et sa peinture (js/cell-pattern.js), dans l'ordre où l'éditeur les écrit.
  function cellPatternAttrs(pattern, backHex) {
    const marks = CellPattern.attributes(pattern);
    return ' data-fill-pattern="' + marks['data-fill-pattern'] + '" data-fill-ink="' + marks['data-fill-ink'] + '" style="' + (backHex ? 'background-color: #' + backHex + '; ' : '') + escAttr(marks.style) + '"';
  }

  // Une image qui n'est pas reprise, comptée et nommée : son fichier dans le paquet et pourquoi (format que le navigateur ne lit pas, partie absente, trop lourde, plafond du total des images).
  function lostImage(report, path, why, size) {
    report.images += 1;
    noteTo(report, 'images', I18n.t('importReport.image.' + why, { name: (String(path || '').split('/').pop() || '?').slice(0, 60), size: size ? megabytes(size) : '' }));
  }
  // Un dessin vectoriel de Windows (EMF, WMF, EMZ, WMZ) du paquet en image PNG (adresse de données), ou null : le dessinateur ne sait pas le lire, il n'a rien dessiné, il est trop lourd ou le moteur est injoignable.
  async function metafileImage(ctx, path, extension) {
    const size = ctx.pkg.sizeOf(path);
    if (size > MAX_IMAGE_BYTES) return null;
    try {
      if (typeof MetafileRender === 'undefined' && typeof ExportEngines !== 'undefined') await ExportEngines.ensure('metafile');
      if (typeof MetafileRender === 'undefined') return null;
      const bytes = await ctx.pkg.bytes(path);
      const image = bytes && await MetafileRender.toImage(bytes, extension, { maxPx: METAFILE_MAX_PX });
      if (!image || ctx.imageBytes + image.src.length > MAX_IMAGES_BYTES) return null;
      ctx.imageBytes += image.src.length;
      return image.src;
    } catch (e) {
      return null;
    }
  }
  // Une image de la présentation en adresse de données, ou null : son format n'est pas lisible, elle est introuvable ou trop lourde (le rapport le dit).
  async function imageData(path, env) {
    const ctx = env.ctx;
    if (!path) return null;
    if (ctx.images.has(path)) return ctx.images.get(path);
    const extension = (path.split('.').pop() || '').toLowerCase();
    let data = null;
    if (METAFILES.test(extension) && ctx.pkg.has(path)) {
      data = await metafileImage(ctx, path, extension);
      if (!data) lostImage(ctx.report, path, 'format');
    } else if (UNREADABLE_IMAGES.test(extension) || !IMAGE_TYPES[extension]) {
      lostImage(ctx.report, path, 'format');
    } else if (!ctx.pkg.has(path)) {
      lostImage(ctx.report, path, 'missing');
    } else {
      const size = ctx.pkg.sizeOf(path);
      if (size > MAX_IMAGE_BYTES || ctx.imageBytes + size > MAX_IMAGES_BYTES) {
        lostImage(ctx.report, path, size > MAX_IMAGE_BYTES ? 'heavy' : 'budget', size);
      } else {
        ctx.imageBytes += size;
        data = 'data:' + IMAGE_TYPES[extension] + ';base64,' + await ctx.pkg.base64(path);
      }
    }
    ctx.images.set(path, data);
    return data;
  }
  // La plus grande taille utile, en points d'image, d'une image posée dans `box` (en points de la page) : TARGET_PPI points par pouce de la boîte.
  // Rend la taille utile d'une image posée dans `box`, ou null : un fichier léger (ctx.heavy faux) et le décor d'un masque gardent l'image telle quelle.
  const fitFor = (ctx, env, box) => (ctx.heavy && !env.decor ? fitOf(box) : null);
  const fitOf = box => (box && box.w > 0 && box.h > 0 ? { w: Math.max(32, Math.ceil(box.w * TARGET_PPI / 72)), h: Math.max(32, Math.ceil(box.h * TARGET_PPI / 72)) } : null);
  // L'image rognée, retournée et amenée aux proportions de sa boîte comme le fichier le demande (un canvas), ou telle quelle quand il n'y a rien à faire. L'image de l'éditeur ne se règle que par sa largeur et garde
  // ses proportions, alors qu'une image de PowerPoint est étirée dans sa boîte : l'étirement est fait ici, sur les pixels, dans la dimension qui grandit (rien n'est perdu).
  async function cropped(data, crop, flipH, flipV, ratio, fit) {
    try {
      const out = await ImageIo.reshape(data, { crop, flipH, flipV, ratio, fit });
      return out ? out.src : data;
    } catch (e) {
      return data;
    }
  }
  // Un cadre qui porte une image : sa boîte est élargie des marges d'un cadre (le cadre pose l'image à l'intérieur de ses marges) pour que l'image soit à sa place. L'image est celle de l'éditeur (classe `editor-image`), réglée par sa largeur.
  // `href` (facultatif) : l'adresse du lien que l'image porte (`hlinkClick` de l'image) ; l'image est alors enveloppée d'un lien, comme le fait « Lien » de l'éditeur.
  // `decorative` : l'image que PowerPoint marque « décorative » (js/alt-text.js : la case « Image décorative ») ; elle n'a alors pas de texte alternatif.
  function pictureFrame(box, data, alt, opacity, layer, href, link, decorative) {
    const widthPx = fixed(box.w * PX_PER_PT);
    let img = '<img class="editor-image" src="' + escAttr(data) + '" alt="' + escAttr(decorative ? '' : AltText.textOf(alt)) + '"' + (decorative ? ' data-decorative="true"' : '') + ' style="width: ' + widthPx + 'px' + (opacity < 1 ? '; opacity: ' + fixed(opacity) : '') + '">';
    if (href) img = '<a href="' + escAttr(href) + '">' + img + '</a>';
    return FreeFrame.html({ x: box.x - FRAME_PAD_X_PT, y: box.y - FRAME_PAD_Y_PT, w: box.w + 2 * FRAME_PAD_X_PT, h: box.h + 2 * FRAME_PAD_Y_PT, rot: box.rot, layer: layer || '', link: link || '' }, '<p>' + img + '</p>');
  }
  // Une image trop lourde pour être recopiée sur chaque diapositive est réduite une fois pour toutes (1 600 points sur son grand côté ; en JPEG si elle l'était), ou null si elle reste trop lourde.
  async function lightened(ctx, data) {
    if (data.length <= MAX_DECOR_IMAGE || /^data:image\/svg/.test(data)) return data;
    if (!ctx.lightened) ctx.lightened = new Map();
    if (ctx.lightened.has(data)) return ctx.lightened.get(data);
    let out = null;
    try {
      const img = await ImageIo.load(data);
      const side = Math.max(img.naturalWidth, img.naturalHeight);
      if (side > 0) {
        const k = Math.min(1, BACKGROUND_SIDE_PX / side);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.naturalWidth * k));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
        const g = canvas.getContext('2d');
        const jpeg = /^data:image\/jpe?g/.test(data);
        if (jpeg) { g.fillStyle = '#ffffff'; g.fillRect(0, 0, canvas.width, canvas.height); }
        g.drawImage(img, 0, 0, canvas.width, canvas.height);
        out = jpeg ? await ImageIo.canvasDataUri(canvas, 'image/jpeg', 0.82) : await ImageIo.canvasDataUri(canvas, 'image/png');
      }
    } catch (e) {
      out = null;
    }
    if (out && out.length > 2 * MAX_DECOR_IMAGE) out = null;
    ctx.lightened.set(data, out);
    return out;
  }
  // Une image qui se recopie (le décor d'un masque ou d'une mise en page, un fond) : réduite si elle est lourde, et laissée, le rapport la comptant sous `key` (une fois, pas une fois par copie), quand les copies pèseraient trop.
  async function copiedImage(env, data, key) {
    const ctx = env.ctx;
    const light = await lightened(ctx, data);
    if (!light || ctx.decorBytes + light.length > MAX_DECOR_BYTES) {
      if (!ctx.skipped.has(data)) {
        ctx.skipped.add(data);
        ctx.realReport[key] += 1;
        noteTo(ctx.realReport, key, I18n.t(key === 'masterObjects' ? 'importReport.decorImageHeavy' : 'importReport.backgroundHeavy', { size: light ? megabytes(light.length) : '' }));
      }
      return null;
    }
    ctx.decorBytes += light.length;
    return light;
  }
  // Une image amenée aux proportions de la page (un fond qui remplit la diapositive sans garder les siens), une fois pour toutes les diapositives qui la montrent.
  async function stretchedTo(ctx, data, ratio) {
    const key = ratio + '|' + data;
    if (!ctx.stretched) ctx.stretched = new Map();
    if (!ctx.stretched.has(key)) ctx.stretched.set(key, await cropped(data, null, false, false, ratio));
    return ctx.stretched.get(key);
  }
  // La couleur moyenne d'une image (posée sur du blanc), ou null si elle ne se lit pas : les couleurs translucides du décor qui la recouvre se fondent dans cette couleur, comme dans le fond d'un dégradé.
  async function averageColor(ctx, data) {
    if (!ctx.averages) ctx.averages = new Map();
    if (!ctx.averages.has(data)) {
      let rgb = null;
      try {
        const img = await ImageIo.load(data);
        const canvas = document.createElement('canvas');
        canvas.width = AVERAGE_SIDE_PX;
        canvas.height = AVERAGE_SIDE_PX;
        const g = canvas.getContext('2d', { willReadFrequently: true });
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, canvas.width, canvas.height);
        g.drawImage(img, 0, 0, canvas.width, canvas.height);
        const px = g.getImageData(0, 0, canvas.width, canvas.height).data;
        const sum = [0, 0, 0];
        for (let i = 0; i < px.length; i += 4) { sum[0] += px[i]; sum[1] += px[i + 1]; sum[2] += px[i + 2]; }
        rgb = sum.map(v => v / (px.length / 4));
      } catch (e) {
        rgb = null;
      }
      ctx.averages.set(data, rgb);
    }
    return ctx.averages.get(data);
  }
  // L'image d'un objet image, rognée, retournée et amenée aux proportions de sa boîte ; celle du décor d'un masque se prépare une fois pour toutes les diapositives.
  async function pictureData(pic, env, box) {
    const ctx = env.ctx;
    if (env.decor && ctx.prepared.has(pic)) return ctx.prepared.get(pic);
    let data = await blipData(kid(pic, 'blipFill'), env, env.slideRels);
    if (data) {
      const src = at(pic, 'blipFill/srcRect');
      const crop = src ? { l: numAttr(src, 'l', 0) / 100000, t: numAttr(src, 't', 0) / 100000, r: numAttr(src, 'r', 0) / 100000, b: numAttr(src, 'b', 0) / 100000 } : null;
      data = await cropped(data, crop, box.flipH, box.flipV, box.w / box.h, fitFor(ctx, env, box));
    }
    if (env.decor) ctx.prepared.set(pic, data);
    return data;
  }
  // --- Les images : réglages, forme, bordure, ombre (chantier 5) -------------------------------------------------------------------------------------------------------------------------------
  // Ce que PowerPoint fait d'une image sans que l'éditeur ait de réglage pour le faire (niveaux de gris, luminosité et contraste, noir et blanc, recoloration en deux tons, couleur rendue transparente), sa
  // forme (rognage en ellipse, en étoile...), sa bordure, son ombre et sa lueur, est FAIT dans les points de l'image à l'import : l'image redessinée porte le résultat (en PNG quand elle devient
  // transparente), sa boîte s'agrandit de ce que la bordure, l'ombre et la lueur dépassent. Ce que l'éditeur ne sait pas faire d'une autre manière (reflet, bords adoucis, ombre intérieure, effets
  // artistiques, les autres réglages du fichier) reste compté au rapport.
  const LUMA = [0.299, 0.587, 0.114];
  const COLOR_TOLERANCE = 24;                      // l'écart par canal d'une couleur qu'un fichier rend transparente (« Définir la couleur transparente »)
  // Les réglages de `a:blip` que l'import sait faire : { steps, others } - `steps` dans l'ordre du fichier, `others` vrai quand le fichier en demande qui ne sont pas faits.
  function imageAdjustments(blip, env) {
    const steps = [];
    let others = false;
    kids(blip).forEach((effect) => {
      const name = effect.localName;
      if (/^(alphaModFix|extLst)$/.test(name)) return;
      if (name === 'grayscl') steps.push({ type: 'gray' });
      else if (name === 'biLevel') steps.push({ type: 'bilevel', thresh: numAttr(effect, 'thresh', 50000) / 100000 });
      else if (name === 'lum') {
        const bright = numAttr(effect, 'bright', 0) / 100000;
        const contrast = numAttr(effect, 'contrast', 0) / 100000;
        if (bright || contrast) steps.push({ type: 'lum', bright, contrast });
      } else if (name === 'duotone') {
        const colors = kids(effect).filter(el => COLOR_NODES.indexOf(el.localName) >= 0).map(el => colorOf(el, env));
        if (colors.length === 2 && colors.every(Boolean)) steps.push({ type: 'duotone', from: colors[0].rgb, to: colors[1].rgb });
        else others = true;
      } else if (name === 'clrChange') {
        const from = colorIn(kid(effect, 'clrFrom'), env);
        const to = colorIn(kid(effect, 'clrTo'), env);
        if (from && to) steps.push({ type: 'swap', from: from.rgb, to: to.rgb, alpha: to.alpha });
        else others = true;
      } else {
        others = true;
      }
    });
    return { steps, others };
  }
  // Les réglages appliqués aux points `px` (RVBA, 0 à 255) d'une image.
  function adjustPixels(px, steps) {
    steps.forEach((step) => {
      for (let i = 0; i < px.length; i += 4) {
        const r = px[i];
        const g = px[i + 1];
        const b = px[i + 2];
        const luma = r * LUMA[0] + g * LUMA[1] + b * LUMA[2];
        if (step.type === 'gray') { px[i] = px[i + 1] = px[i + 2] = luma; }
        else if (step.type === 'bilevel') { px[i] = px[i + 1] = px[i + 2] = luma / 255 >= step.thresh ? 255 : 0; }
        else if (step.type === 'lum') {
          const scale = step.contrast > 0 ? 1 / (1 - Math.min(step.contrast, 0.99)) : 1 + step.contrast;
          [r, g, b].forEach((v, k) => { px[i + k] = clamp(((v / 255 - 0.5) * scale + 0.5 + step.bright) * 255, 0, 255); });
        } else if (step.type === 'duotone') {
          const t = luma / 255;
          for (let k = 0; k < 3; k++) px[i + k] = step.from[k] * (1 - t) + step.to[k] * t;
        } else if (step.type === 'swap') {
          if (Math.abs(r - step.from[0]) <= COLOR_TOLERANCE && Math.abs(g - step.from[1]) <= COLOR_TOLERANCE && Math.abs(b - step.from[2]) <= COLOR_TOLERANCE) {
            px[i] = step.to[0]; px[i + 1] = step.to[1]; px[i + 2] = step.to[2]; px[i + 3] = px[i + 3] * step.alpha;
          }
        }
      }
    });
  }
  // Le contour de la forme d'une image, en points d'un repère de `w` sur `h` : { d (données de chemin SVG, l'union des chemins pleins), w, h, rect } - `rect` : la forme est le rectangle (rien à
  // découper) ; null quand la forme n'est pas connue (le rapport le dit).
  function pictureOutline(spPr, xf, box) {
    const geom = kid(spPr, ['prstGeom', 'custGeom']);
    if (!geom) return { rect: true };
    if (geom.localName === 'prstGeom') {
      const prst = attr(geom, 'prst') || 'rect';
      if (prst === 'rect') return { rect: true };
      if (!ShapePresets.has(prst)) return null;
      const paths = ShapePresets.paths(prst, box.w, box.h, adjustsOf(geom)).filter(path => path.fill);
      return paths.length ? { w: box.w, h: box.h, paths } : null;
    }
    const def = customDefOf(geom, xf);
    if (!def) return null;
    const paths = ShapePresets.paths(def, xf.w, xf.h, '').filter(path => path.fill);
    return paths.length ? { w: xf.w, h: xf.h, paths } : null;
  }
  // L'ombre portée et la lueur d'une image (`a:effectLst`, ou celle du thème) en points : { shadow: { blur, dx, dy, rgb, alpha } | null, glow: { rad, rgb, alpha } | null, other } ; `other` : un effet
  // que l'import ne dessine pas (reflet, bords adoucis, ombre intérieure ou prédéfinie).
  function pictureEffects(spPr, style, env) {
    const out = { shadow: null, glow: null, other: false };
    const ref = kid(style, 'effectRef');
    const idx = ref ? numAttr(ref, 'idx', 0) : 0;
    const themed = idx > 0 ? env.theme.effects[idx - 1] : null;
    const pt = emu => emu / EMU_PER_PT * env.ctx.k;
    kids(kid(spPr, 'effectLst') || (themed && kid(themed, 'effectLst'))).forEach((fx) => {
      const color = colorIn(fx, env, ref ? colorIn(ref, env) : null);
      if (fx.localName === 'outerShdw' && color) {
        const dist = pt(numAttr(fx, 'dist', 0));
        const dir = numAttr(fx, 'dir', 0) / 60000 * Math.PI / 180;
        out.shadow = { blur: pt(numAttr(fx, 'blurRad', 0)), dx: Math.cos(dir) * dist, dy: Math.sin(dir) * dist, rgb: color.rgb, alpha: color.alpha };
      } else if (fx.localName === 'glow' && color) {
        out.glow = { rad: pt(numAttr(fx, 'rad', 0)), rgb: color.rgb, alpha: color.alpha };
      } else {
        out.other = true;
      }
    });
    return out;
  }
  // L'image `data` (déjà rognée, retournée et à la proportion de sa boîte `box`) de l'objet `pic`, avec ses réglages, sa forme, sa bordure, son ombre et sa lueur : { data, box, done } où `box` est la boîte
  // agrandie de ce qui dépasse et `done` les genres du rapport qui sont faits. null quand il n'y a rien à faire (l'image reste telle quelle).
  async function finishedPicture(data, pic, xf, box, env) {
    const spPr = kid(pic, 'spPr');
    const style = kid(pic, 'style');
    const adjust = imageAdjustments(at(pic, 'blipFill/blip'), env);
    const outline = pictureOutline(spPr, xf, box);
    const look = lineOf(spPr, style, env);
    const effects = pictureEffects(spPr, style, env);
    const hasShape = !!outline && !outline.rect;
    const borderPt = look ? clamp(look.width, 0.25, ShapeGeometry.MAX_LINE_PT) : 0;
    if (!adjust.steps.length && !hasShape && !look && !effects.shadow && !effects.glow) return null;
    let img;
    try { img = await ImageIo.load(data); } catch (e) { return null; }
    const natural = [img.naturalWidth || Math.round(box.w * PX_PER_PT * 2), img.naturalHeight || Math.round(box.h * PX_PER_PT * 2)];
    // Les marges : ce que la bordure (la moitié de son épaisseur), l'ombre et la lueur dépassent de la boîte, de chaque côté, en points ; symétriques quand l'image tourne (elle tourne autour de son centre).
    let margin = [0, 0, 0, 0];
    const widen = (left, top, right, bottom) => { margin = [Math.max(margin[0], left), Math.max(margin[1], top), Math.max(margin[2], right), Math.max(margin[3], bottom)]; };
    if (look) widen(borderPt / 2, borderPt / 2, borderPt / 2, borderPt / 2);
    if (effects.shadow) { const f = effects.shadow; widen(f.blur - f.dx, f.blur - f.dy, f.blur + f.dx, f.blur + f.dy); }
    if (effects.glow) widen(effects.glow.rad, effects.glow.rad, effects.glow.rad, effects.glow.rad);
    margin = margin.map(v => Math.max(0, v));
    if (box.rot) margin = [Math.max(margin[0], margin[2]), Math.max(margin[1], margin[3]), Math.max(margin[0], margin[2]), Math.max(margin[1], margin[3])];
    const grown = (wide, high) => Math.sqrt(MAX_PIXELS / (natural[0] * natural[1] * (wide / box.w) * (high / box.h)));
    // Une image trop petite pour ses marges (une bordure d'un point sur une vignette) est agrandie jusqu'à 96 points par pouce, pour que la boîte ne s'agrandisse pas de plus que la bordure ; trop grosse,
    // elle est réduite comme celle que `cropped` redessine.
    const up = margin.some(v => v > 0) ? Math.max(1, PX_PER_PT * box.w / natural[0]) : 1;
    // Une image cuite pèse en PNG (elle a des points transparents) : une photo de 3000 points de large dans une boîte de 300 points devient 8 Mo. Elle est donc réduite à deux fois la définition de son affichage
    // (192 points par pouce, de quoi imprimer à la taille de la boîte), jamais agrandie pour cela.
    const shown = 2 * PX_PER_PT * box.w / natural[0];
    const scale = Math.min(up, shown, grown(box.w + margin[0] + margin[2], box.h + margin[1] + margin[3]));
    const iw = Math.max(1, Math.round(natural[0] * scale));
    const ih = Math.max(1, Math.round(natural[1] * scale));
    const kx = iw / box.w;                         // les points de l'image par point de la boîte
    const ky = ih / box.h;
    // Les marges en points entiers de l'image, puis la boîte qu'elles font : l'image et sa boîte se recouvrent exactement.
    const px = [Math.ceil(margin[0] * kx - 0.1), Math.ceil(margin[1] * ky - 0.1), Math.ceil(margin[2] * kx - 0.1), Math.ceil(margin[3] * ky - 0.1)].map(v => Math.max(0, v));
    const wide = { x: box.x - px[0] / kx, y: box.y - px[1] / ky, w: box.w + (px[0] + px[2]) / kx, h: box.h + (px[1] + px[3]) / ky, rot: box.rot, flipH: box.flipH, flipV: box.flipV };
    const layer = document.createElement('canvas');
    layer.width = iw;
    layer.height = ih;
    const lg = layer.getContext('2d', { willReadFrequently: true });
    lg.drawImage(img, 0, 0, iw, ih);
    let transparent = /^data:image\/png|^data:image\/svg/.test(data) || !!effects.shadow || !!effects.glow;
    if (adjust.steps.length) {
      const pixels = lg.getImageData(0, 0, iw, ih);
      adjustPixels(pixels.data, adjust.steps);
      lg.putImageData(pixels, 0, 0);
      if (adjust.steps.some(step => step.type === 'swap')) transparent = true;
    }
    // La forme dans l'image : le contour (retourné comme l'image), tel qu'il découpe l'image et qu'il est tracé.
    const shapePath = () => {
      if (!outline || outline.rect) return null;
      const path = new Path2D();
      outline.paths.forEach(part => path.addPath(new Path2D(ShapePresets.pathData(part, 0, 0, iw / outline.w, ih / outline.h))));
      return path;
    };
    const flipped = (g, draw) => {
      g.save();
      g.translate(box.flipH ? iw : 0, box.flipV ? ih : 0);
      g.scale(box.flipH ? -1 : 1, box.flipV ? -1 : 1);
      draw();
      g.restore();
    };
    if (hasShape) {
      const cut = shapePath();
      lg.globalCompositeOperation = 'destination-in';
      flipped(lg, () => { lg.fill(cut); });
      lg.globalCompositeOperation = 'source-over';
      transparent = true;
    }
    const ox = px[0];
    const oy = px[1];
    const canvas = document.createElement('canvas');
    canvas.width = iw + px[0] + px[2];
    canvas.height = ih + px[1] + px[3];
    const g = canvas.getContext('2d');
    const rgba = (rgb, alpha) => 'rgba(' + rgb.map(v => Math.round(v)).join(',') + ',' + alpha + ')';
    if (effects.glow) {
      g.shadowColor = rgba(effects.glow.rgb, effects.glow.alpha);
      g.shadowBlur = effects.glow.rad * kx;
      g.drawImage(layer, ox, oy);
      g.shadowColor = 'rgba(0,0,0,0)';
      g.shadowBlur = 0;
    }
    if (effects.shadow) {
      g.shadowColor = rgba(effects.shadow.rgb, effects.shadow.alpha);
      g.shadowBlur = effects.shadow.blur * kx;
      g.shadowOffsetX = effects.shadow.dx * kx;
      g.shadowOffsetY = effects.shadow.dy * ky;
    }
    g.drawImage(layer, ox, oy);
    g.shadowColor = 'rgba(0,0,0,0)';
    g.shadowBlur = 0;
    g.shadowOffsetX = 0;
    g.shadowOffsetY = 0;
    if (look) {
      const ink = inkOf(look.color, look.kind, env.bgRgb);
      g.save();
      g.translate(ox, oy);
      g.strokeStyle = '#' + (ink.hex || '000000');
      g.globalAlpha = 1 - ink.tr / 100;
      g.lineWidth = borderPt * kx;
      g.lineJoin = 'miter';
      const dashes = look.dash ? ShapeGeometry.dashArray(look.dash, borderPt, look.cap) : null;
      if (dashes) g.setLineDash(dashes.map(v => v * kx));
      flipped(g, () => {
        const path = shapePath();
        if (path) g.stroke(path); else g.strokeRect(0, 0, iw, ih);
      });
      g.restore();
      transparent = true;
    }
    const wasJpeg = /^data:image\/jpe?g/.test(data) && !transparent;
    const out = wasJpeg ? await ImageIo.canvasDataUri(canvas, 'image/jpeg', 0.92) : await ImageIo.canvasDataUri(canvas, 'image/png');
    return { data: out, box: wide, done: { shape: hasShape, adjust: !adjust.others, frame: !effects.other } };
  }
  async function pictureObject(pic, env, groups, out) {
    const ctx = env.ctx;
    const spPr = kid(pic, 'spPr');
    const xf = xfrmOf(spPr);
    if (!xf) return;
    const nvPr = at(pic, 'nvPicPr/nvPr');
    if (env.decor && kid(nvPr, 'ph')) return;
    const blip = at(pic, 'blipFill/blip');
    if (kid(nvPr, ['videoFile', 'audioFile', 'wavAudioFile'])) ctx.report.media += 1;
    const box = inPoints(place(xf, groups), ctx.k);
    let data = await pictureData(pic, env, box);
    if (!data) { if (!env.slideRels.byId.get(relAttr(blip, 'embed'))) lostImage(ctx.report, '', 'orphan'); return; }
    if (env.decor) { data = await copiedImage(env, data, 'masterObjects'); if (!data) return; }
    const alpha = numAttr(kid(blip, 'alphaModFix'), 'amt', 100000) / 100000;
    // Les réglages, la forme, la bordure et l'ombre de l'image sont faits dans ses points (finishedPicture) ; l'image d'un décor de masque reste telle quelle.
    const finished = env.decor ? null : await finishedPicture(data, pic, xf, box, env);
    // Le poids des images écrites dans le texte a un plafond : une présentation faite de photos lourdes remplirait la mémoire de la page (et la case de Grist) bien avant la fin.
    if (ctx.heavy && !env.decor) {
      const written = (finished ? finished.data : data).length;
      if (ctx.embedded + written > MAX_EMBEDDED_CHARS) { lostImage(ctx.report, '', 'embedded'); return; }
      ctx.embedded += written;
    }
    // Une action du diaporama (suivante, précédente...) ne tient pas dans le lien d'une image du texte : seul le cadre la porte. Une adresse ou une diapositive enveloppe l'image d'un lien, comme « Lien » de l'éditeur.
    const frameLink = env.decor ? '' : frameLinkOf(pic, env);
    const showAction = !!FrameLink.actionOf(frameLink);
    const link = env.decor || showAction ? null : objectLinkOf(pic, env);
    out.push(pictureFrame(finished ? finished.box : box, finished ? finished.data : data, descriptionOf(attr(at(pic, 'nvPicPr/cNvPr'), 'descr')), alpha, env.decor, link && link.href, showAction ? frameLink : '', decorativeOfObject(pic)));
    // Ce que l'éditeur ne garde pas de l'image : ce que finishedPicture n'a pas fait (une forme inconnue, un réglage ou un effet qu'il ne dessine pas), son lien.
    const losses = new Set();
    const geometry = kid(spPr, ['prstGeom', 'custGeom']);
    if (geometry && (geometry.localName === 'custGeom' || (attr(geometry, 'prst') || 'rect') !== 'rect') && !(finished && finished.done.shape)) losses.add('imageShapes');
    if (kids(blip).some(effect => !/^(alphaModFix|extLst)$/.test(effect.localName) && !(effect.localName === 'lum' && !numAttr(effect, 'bright', 0) && !numAttr(effect, 'contrast', 0))) && !(finished && finished.done.adjust)) losses.add('imageAdjust');
    const effects = effectsOf(spPr, kid(pic, 'style'), env);
    if ((lineOf(spPr, kid(pic, 'style'), env) || effects.shadow || effects.glow) && !(finished && finished.done.frame && pictureEffects(spPr, kid(pic, 'style'), env).other === false)) losses.add('imageFrames');
    noteObject(pic, losses, !!link || showAction, env);
    tally(ctx.report, losses);
  }

  // Un connecteur coudé ou courbe (`bentConnector2` à `5`, `curvedConnector2` à `5`) repris tel que le fichier le dessine : son parcours (les droites et les courbes que la norme lui donne pour sa boîte et
  // ses poignées), avec ses pointes, devient une forme libre (js/shape-presets.js : `freeze`) dont le corps est un chemin sans fond et les pointes des polygones pleins (de la couleur du trait, sans
  // trait) ; le corps est raccourci de ce que la pointe prend. '' quand la boîte est trop mince pour qu'il y ait un parcours (c'est alors un trait droit, que l'appelant dessine) ou que le nom
  // ne tient pas.
  const ROUTE_MIN_PT = 0.5;
  function routedConnector(prst, geom, box, look, ink, env) {
    if (!(box.w >= ROUTE_MIN_PT && box.h >= ROUTE_MIN_PT) || !ShapePresets.has(prst)) return '';
    const route = ShapePresets.paths(prst, box.w, box.h, adjustsOf(geom))[0];
    if (!route || route.commands.length < 2 || route.commands[0][0] !== 'M') return '';
    const lw = clamp(look.width, 0.25, ShapeGeometry.MAX_LINE_PT);
    const commands = route.commands.map(c => c.slice());
    const last = c => [c[c.length - 2], c[c.length - 1]];
    const minus = (a, b) => [a[0] - b[0], a[1] - b[1]];
    const norm = v => Math.hypot(v[0], v[1]);
    const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    // La direction dont le parcours sort de son bout (`at` : le début ou la fin), et le point.
    const tangent = (atEnd) => {
      const i = atEnd ? commands.length - 1 : 1;
      const prev = atEnd ? last(commands[i - 1]) : last(commands[0]);
      const c = commands[i];
      const here = atEnd ? last(c) : prev;
      const samples = c[0] === 'C' ? (atEnd ? [[c[3], c[4]], [c[1], c[2]], prev] : [[c[1], c[2]], [c[3], c[4]], last(c)]) : [atEnd ? prev : last(c)];
      const near = samples.find(sample => norm(minus(here, sample)) > 1e-6);
      if (!near) return null;
      const v = minus(here, near);
      return { tip: here, out: [v[0] / norm(v), v[1] / norm(v)] };
    };
    // Raccourcit le parcours de `d` points à son bout : la dernière droite ou courbe (coupée en deux par la construction de de Casteljau, au point qui est à `d` du bout).
    const shorten = (atEnd, d) => {
      if (!(d > 1e-6)) return;
      const i = atEnd ? commands.length - 1 : 1;
      const c = commands[i];
      const from = atEnd ? last(commands[i - 1]) : last(commands[0]);
      const far = last(c);
      if (c[0] === 'L') {
        const v = minus(far, from);
        const length = norm(v);
        if (length <= d + 1e-6) return;
        if (atEnd) { c[1] = far[0] - v[0] / length * d; c[2] = far[1] - v[1] / length * d; } else { commands[0][1] = from[0] + v[0] / length * d; commands[0][2] = from[1] + v[1] / length * d; }
        return;
      }
      if (c[0] !== 'C' || norm(minus(far, from)) <= d + 1e-6) return;
      const p = [from, [c[1], c[2]], [c[3], c[4]], far];
      const point = (t) => {
        const a = mix(p[0], p[1], t); const b = mix(p[1], p[2], t); const e = mix(p[2], p[3], t);
        const f = mix(a, b, t); const g = mix(b, e, t);
        return { a, b, e, f, g, h: mix(f, g, t) };
      };
      // Le t où la courbe est à `d` du bout : la distance au bout décroît le long de la courbe.
      const target = atEnd ? far : from;
      let low = 0;
      let high = 1;
      for (let n = 0; n < 40; n++) {
        const t = (low + high) / 2;
        const gap = norm(minus(point(t).h, target));
        if (atEnd ? gap > d : gap < d) low = t; else high = t;
      }
      const t = (low + high) / 2;
      const cut = point(t);
      if (atEnd) { c.splice(1, 6, cut.a[0], cut.a[1], cut.f[0], cut.f[1], cut.h[0], cut.h[1]); } else {
        commands[0][1] = cut.h[0]; commands[0][2] = cut.h[1];
        c.splice(1, 6, cut.g[0], cut.g[1], cut.e[0], cut.e[1], far[0], far[1]);
      }
    };
    const heads = [];
    [['head', false], ['tail', true]].forEach(([name, atEnd]) => {
      const poly = ShapeGeometry.endPolygon(look[name], look[name + 'W'], look[name + 'Len'], lw);
      const t = poly && tangent(atEnd);
      if (!t) return;
      shorten(atEnd, poly.attach);
      heads.push(poly.points.map(([x, y]) => [t.tip[0] - t.out[0] * x - t.out[1] * y, t.tip[1] - t.out[1] * x + t.out[0] * y]));
    });
    const units = v => String(Math.round(v * 100));
    const space = ['W' + Math.round(box.w * 100), 'H' + Math.round(box.h * 100)];
    const body = ['f0'].concat(space);
    commands.forEach((c) => { body.push(c[0]); for (let i = 1; i < c.length; i++) body.push(units(c[i])); });
    const specs = [body.join(' ')].concat(heads.map((points) => ['s0'].concat(space, points.map((p, i) => [i ? 'L' : 'M', units(p[0]), units(p[1])].join(' ')), 'Z').join(' ')));
    const name = ShapePresets.freeze({ a: '', g: '', p: specs, r: '' }, box.w, box.h, { h: box.flipH, v: box.flipV });
    if (!name) return '';
    const frame = { x: box.x, y: box.y, w: box.w, h: box.h, shape: name, fill: heads.length ? '#' + ink.hex : '', line: '#' + ink.hex, lw, fillTr: heads.length ? ink.tr : 0, lineTr: ink.tr,
      dash: look.dash || '', cap: look.cap || '', cmpd: look.cmpd || '', rot: box.rot, layer: env.decor || '', alt: look.alt || '', decorative: look.decorative || '' };
    Object.assign(frame, frameOfShape(name, box, lw, '', frame.cap));
    return FreeFrame.html(frame, '<p></p>');
  }
  function connectorObject(node, env, groups, out) {
    const spPr = kid(node, 'spPr');
    const xf = xfrmOf(spPr);
    if (!xf) return;
    const prst = attr(kid(spPr, 'prstGeom'), 'prst') || 'line';
    const look = lineOf(spPr, kid(node, 'style'), env);
    if (!look) return;
    look.alt = altOfObject(node);
    look.decorative = decorativeOfObject(node) ? '1' : '';
    const box = inPoints(place(xf, groups), env.ctx.k);
    const ink = inkOf(look.color, look.kind, env.bgRgb);
    const routed = BENT_PRESETS.test(prst) ? routedConnector(prst, kid(spPr, 'prstGeom'), box, look, ink, env) : '';
    if (routed) out.push(routed);
    else {
      const [start, end] = lineEnds(box);
      out.push(lineHtml(start, end, { color: ink.hex, tr: ink.tr, width: clamp(look.width, 0.25, ShapeGeometry.MAX_LINE_PT), dash: look.dash, cap: look.cap, cmpd: look.cmpd,
        head: look.head, headW: look.headW, headLen: look.headLen, tail: look.tail, tailW: look.tailW, tailLen: look.tailLen, alt: look.alt, decorative: look.decorative }, env.decor));
    }
    const losses = new Set();
    if (look.dashLost) losses.add('dashes');
    noteEffects(effectsOf(spPr, kid(node, 'style'), env), losses, true);
    noteObject(node, losses, false, env);
    tally(env.ctx.report, losses);
  }

  // Un nombre de la boîte de texte (une marge intérieure, en points) : celui de l'objet, sinon de l'espace réservé de la mise en page, puis du masque.
  function bodyNum(nodes, name, fallback) {
    const value = bodyAttr(nodes, name);
    const n = value === null ? NaN : Number(value);
    return Number.isFinite(n) ? n : fallback;
  }
  // Un objet à texte, à forme ou à trait (`p:sp`) : un cadre, une forme ou un trait. Ce qu'il demande et que l'éditeur ne sait pas faire (`losses`, des genres du rapport) est compté s'il est repris.
  async function shapeObject(sp, env, groups, out) {
    const losses = new Set();
    const before = out.length;
    await shapeBody(sp, env, groups, out, losses);
    if (out.length > before) tally(env.ctx.report, losses);
  }
  async function shapeBody(sp, env, groups, out, losses) {
    const ctx = env.ctx;
    const k = ctx.k;
    const nv = kid(sp, 'nvSpPr');
    const style = kid(sp, 'style');
    const context = shapeContext(sp, env, style);
    if (env.decor && context.ph) return;
    // Un objet masqué (volet Sélection) du décor n'est pas repris : le rapport le dit (celui de la diapositive l'est, masqué : walkTree).
    if (env.decor && bool(attr(kid(nv, 'cNvPr'), 'hidden'))) { ctx.report.hiddenObjects += 1; return; }
    const spPr = kid(sp, 'spPr');
    const holders = [spPr, context.layoutSp && kid(context.layoutSp, 'spPr'), context.masterSp && kid(context.masterSp, 'spPr')].filter(Boolean);
    const xf = holders.map(xfrmOf).find(Boolean);
    // Un objet sans place nulle part (ni lui, ni sa mise en page, ni son masque) n'a pas où se poser : il n'est pas repris, et s'il porte du texte le rapport le compte (masqué ou non).
    if (!xf) { if (descendants(kid(sp, 'txBody'), 't').some(t => t.textContent.trim())) { ctx.report.unreadable += 1; noteTo(ctx.report, 'unreadable', I18n.t('importReport.unreadable.noPlace')); } return; }
    const geom = holders.map(h => kid(h, ['prstGeom', 'custGeom'])).find(Boolean);
    const prst = attr(geom, 'prst') || (geom ? 'cust' : 'rect');
    if (LINE_PRESETS.has(prst)) { connectorObject(sp, env, groups, out); return; }
    const box = inPoints(place(xf, groups), k);

    let fill;
    holders.some((h) => { fill = fillIn(h, env); return fill !== undefined && fill.kind !== 'group'; });
    if (fill === undefined || fill.kind === 'group') fill = styleFill(style, env) || { kind: 'none' };
    const lineHolder = holders.find(h => kid(h, 'ln')) || spPr;
    const look = lineOf(lineHolder, style, env);

    const bodies = [context.masterSp, context.layoutSp, sp].map(node => at(node, 'txBody/bodyPr'));
    const fit = at(sp, 'txBody/bodyPr/normAutofit');
    const txBody = kid(sp, 'txBody');
    // Le lien de la forme (une adresse, une diapositive, une action du diaporama) devient celui du CADRE (`frameLink`, js/frame-link.js) : un clic n'importe où sur la forme le suit, au diaporama et à la Lecture, comme
    // dans PowerPoint. Une adresse ou une diapositive lie aussi tout son texte (`objectLink`, repris par les séries de caractères qui n'ont pas le leur : le PDF et le Word, sans lien d'objet, le gardent) ; une action
    // du diaporama n'est que celle du cadre, un texte ne sait pas la dire.
    const frameLink = frameLinkOf(sp, env);
    const objectLink = FrameLink.actionOf(frameLink) ? null : objectLinkOf(sp, env);
    const shape = { env, roots: context.roots, fontRef: context.fontRef, scale: fit ? numAttr(fit, 'fontScale', 100000) / 100000 : 1, lineCut: fit ? numAttr(fit, 'lnSpcReduction', 0) / 1000 : 0, losses, objectLink: objectLink && objectLink.el };
    let items = txBody ? paragraphsOf(txBody, shape) : [];
    const hasText = items.some(item => !item.empty);

    const plainRect = prst === 'cust' && custGeomIsRect(geom);
    // Une forme libre (un tracé, une forme fusionnée ou dessinée à main levée) reste elle-même : sa géométrie devient le nom de sa forme.
    const customName = prst === 'cust' && !plainRect ? customKindOf(geom, Object.assign({}, xf, { flipH: box.flipH, flipV: box.flipV })) : '';
    // Une forme dont le dessin (son fond et son trait, tels que le fichier les veut) ne passerait plus le nettoyage du HTML à la Lecture disparaîtrait : elle reste un rectangle, compté.
    const freeKind = customName && customArtFits(customName, box, look, fill) ? customName : '';
    const known = !!presetKindOf(prst) || !!freeKind;
    const kind = presetKindOf(prst) || freeKind || 'rect';
    // Les réglages de la forme (les poignées jaunes de PowerPoint : `a:avLst`), ceux qui ne sont pas d'origine.
    const adj = known && geom && geom.localName === 'prstGeom' ? ShapePresets.adjText(kind, adjustsOf(geom)) : '';
    const hasFill = fill.kind === 'solid' || fill.kind === 'grad' || fill.kind === 'patt';
    if (fill.kind === 'grad') ctx.report.gradients += 1;
    // Ce que l'éditeur ne dessine pas de cet objet (compté s'il est repris) : un fond en motif, une liste de tirets illisible, des effets, un lien que le HTML ne garde pas, un texte en colonnes ou vertical.
    if (fill.kind === 'patt') losses.add('patterns');
    if (look && look.dashLost) losses.add('dashes');
    noteEffects(effectsOf(holders.find(h => kid(h, ['effectLst', 'sp3d', 'scene3d'])) || spPr, style, env), losses, true);
    // Un rectangle sans texte plus mince qu'un cadre ne peut l'être devient un trait (plus bas) : un trait n'a pas de lien.
    const thin = !hasText && (hasFill || look) && (kind === 'rect' || kind === 'roundRect') && (box.h < THIN_H_PT || box.w < THIN_W_PT);
    // Le lien de la forme est repris par le cadre, ou par une série de caractères : quand chacune a le sien (et que le cadre n'est pas repris), il est perdu, et compté.
    noteObject(sp, losses, (!!frameLink && !thin) || (hasText && !!objectLink && !!shape.objectLinkUsed), env);
    if (hasText && VERTICAL_TEXT.test(bodyAttr(bodies, 'vert') || '') && !TURNED_TEXT.test(bodyAttr(bodies, 'vert'))) losses.add('vertical');
    // Une forme que l'éditeur ne dessine pas devient un rectangle, compté ; une forme libre sans fond ni texte (un tracé trop détaillé ou illisible) n'est pas reprise du tout - un rectangle vide ne
    // montrerait rien -, et le rapport le dit pour ce qu'il est : un tracé libre non repris, pas un rectangle.
    if (!known && !plainRect) {
      if (prst === 'cust' && !hasFill && !hasText) { ctx.report.freeDrawings += 1; return; }
      ctx.report.shapes += 1;
      noteTo(ctx.report, 'shapes', prst === 'cust' ? I18n.t('importReport.freeform') : prst);
    }
    if (fill.kind === 'blip') {
      let data = env.decor && ctx.prepared.has(fill.el) ? ctx.prepared.get(fill.el) : undefined;
      if (data === undefined) {
        data = await blipData(fill.el, env, env.slideRels);
        if (data) data = await cropped(data, null, false, false, box.w / box.h, fitFor(ctx, env, box));
        if (env.decor) ctx.prepared.set(fill.el, data);
      }
      if (data && env.decor) data = await copiedImage(env, data, 'masterObjects');
      if (data) {
        out.push(pictureFrame(box, data, altOfObject(sp), 1, env.decor, '', env.decor ? '' : frameLink, decorativeOfObject(sp)));
        // L'image garde la boîte du rectangle ; celle d'une autre forme (une ellipse, une étoile) ou en mosaïque est posée en rectangle, étirée.
        if (kind !== 'rect' || kid(fill.el, 'tile')) losses.add('shapePictures');
        if (!hasText && !look) return;
      }
    }
    // Une forme sans fond, sans trait ni texte ne montre rien : elle n'est pas reprise, sauf si elle porte un lien (une zone cliquable posée sur une image ou un texte).
    if (!hasFill && !look && !hasText && !frameLink) return;
    const fillInk = hasFill ? inkOf(fill.color, fill.kind, env.bgRgb) : { hex: '', tr: 0 };
    const lineInk = look ? inkOf(look.color, look.kind, env.bgRgb) : { hex: '', tr: 0 };
    const fillHex = fillInk.hex;
    const edge = look ? clamp(look.width, 0.25, ShapeGeometry.MAX_LINE_PT) : 0;
    const lineHex = lineInk.hex;

    // Un rectangle plein ou cerné, sans texte, plus mince qu'un cadre ne peut l'être (23 pt de haut, 24 pt de large) : un trait de son épaisseur (celle de son contour quand il n'a aucune épaisseur).
    if (thin) {
      const horizontal = box.w >= box.h;
      const thickness = horizontal ? box.h : box.w;
      const half = (horizontal ? box.w : box.h) / 2;
      const turn = box.rot * Math.PI / 180 + (horizontal ? 0 : Math.PI / 2);
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h / 2;
      // Sans fond d'épaisseur, le trait est celui du contour : il en garde le tiret et le bout.
      const outlined = !((hasFill && thickness > 0) || !lineHex);
      out.push(lineHtml([cx - Math.cos(turn) * half, cy - Math.sin(turn) * half], [cx + Math.cos(turn) * half, cy + Math.sin(turn) * half],
        { color: outlined ? lineHex : fillHex, tr: outlined ? lineInk.tr : fillInk.tr, width: clamp(Math.max(thickness, edge), 0.25, ShapeGeometry.MAX_LINE_PT), dash: outlined ? look.dash : '', cap: outlined ? look.cap : '', cmpd: outlined ? look.cmpd : '', head: '', tail: '', alt: altOfObject(sp), decorative: decorativeOfObject(sp) ? '1' : '' }, env.decor));
      return;
    }

    const rectLike = kind === 'rect';
    const plain = rectLike && !fillHex && !lineHex;
    const anchor = bodyAttr(bodies, 'anchor') || 't';
    // Le texte d'une forme est centré dans sa boîte : un objet à fond ou à trait dont le texte est centré ou en bas devient une forme (un rectangle) ; un texte en haut reste un cadre de texte. Un texte posé (sans fond ni trait)
    // reste un cadre de texte : c'est sa boîte qui descend là où le texte est (plus bas), la hauteur du texte étant mesurée. Un objet sans texte est une forme (une forme vide se voit par son dessin, un cadre vide par ses tirets).
    const frame = { x: box.x, y: box.y, w: box.w, h: box.h, shape: rectLike ? (hasText && (anchor === 't' || (plain && !box.rot)) ? '' : 'rect') : kind, fill: fillHex ? '#' + fillHex : '', line: lineHex ? '#' + lineHex : '', lw: edge, fillTr: fillInk.tr, lineTr: lineInk.tr, dash: lineHex && edge > 0 ? look.dash : '', cap: lineHex && edge > 0 ? look.cap : '', cmpd: lineHex && edge > 0 ? look.cmpd : '', rot: box.rot, layer: env.decor || '', alt: altOfObject(sp), decorative: decorativeOfObject(sp) ? '1' : '' };
    Object.assign(frame, frameOfShape(frame.shape, box, lineHex && edge > 0 ? edge : 0, adj, frame.cap));
    if (frameLink) frame.link = frameLink;
    // Un rectangle à fond ou à trait dont les marges du texte sont loin de celles de l'éditeur (une marge haute de 41,7 pt sous le titre d'une case de schéma, par exemple) se pose en DEUX cadres : la forme, sans texte,
    // et le texte, posé comme un texte sans fond (sa place est celle que les marges du fichier lui laissent). Le cadre de l'éditeur n'a qu'une marge par forme : le texte démarrait sinon contre le haut de la case.
    let back = null;
    const insetPt = (name, fallback) => bodyNum(bodies, name, fallback) / EMU_PER_PT * k;
    if (hasText && rectLike && !plain && !box.rot && !ctx.ownExport
      && [insetPt('lIns', 91440) - FRAME_PAD_X_PT, insetPt('rIns', 91440) - FRAME_PAD_X_PT, insetPt('tIns', 45720) - FRAME_PAD_Y_PT, insetPt('bIns', 45720) - FRAME_PAD_Y_PT].some(gap => Math.abs(gap) >= SPLIT_INSET_PT)) {
      back = Object.assign({}, frame, { shape: 'rect' });
      Object.assign(back, frameOfShape('rect', box, lineHex && edge > 0 ? edge : 0, adj, frame.cap));
      Object.assign(frame, { shape: '', fill: '', line: '', lw: 0, fillTr: 0, lineTr: 0, dash: '', cap: '', cmpd: '', alt: '', decorative: '' }, frameOfShape('', box, 0, adj, ''));
    }
    const lone = plain || !!back;   // un texte sans fond ni trait, d'origine ou après séparation de sa forme
    // Les colonnes de texte (`numCol`) et l'écart entre elles (`spcCol`, 0 sans autre mot), à l'échelle du texte posé comme les marges.
    if (hasText && bodyNum(bodies, 'numCol', 1) > 1) Object.assign(frame, { cols: bodyNum(bodies, 'numCol', 1), colGap: bodyNum(bodies, 'spcCol', 0) / EMU_PER_PT * k });
    // Le texte tourné d'un quart de tour (`vert`, `vert270`).
    if (hasText && TURNED_TEXT.test(bodyAttr(bodies, 'vert') || '')) frame.vert = bodyAttr(bodies, 'vert');
    // Un texte posé (sans fond ni trait) : les marges intérieures d'origine sont compensées par la boîte.
    if (lone) {
      const left = bodyNum(bodies, 'lIns', 91440) / EMU_PER_PT * k;
      const right = bodyNum(bodies, 'rIns', 91440) / EMU_PER_PT * k;
      const top = bodyNum(bodies, 'tIns', 45720) / EMU_PER_PT * k;
      const bottom = bodyNum(bodies, 'bIns', 45720) / EMU_PER_PT * k;
      // Le cadre prend la place du texte (la boîte moins ses marges, plus celles du cadre). Le milieu de cette place est décalé du milieu de la boîte dans les axes DE LA BOÎTE : un objet tourné tourne ce décalage avec
      // lui (un texte de bandeau à 270 degrés dont la marge est du côté de son bout descend ou monte le long du bandeau, et ne glisse pas de côté).
      const shiftLeft = left - FRAME_PAD_X_PT;
      const shiftRight = right - FRAME_PAD_X_PT;
      const shiftTop = top - FRAME_PAD_Y_PT;
      const shiftBottom = bottom - FRAME_PAD_Y_PT;
      const ownX = (shiftLeft - shiftRight) / 2;
      const ownY = (shiftTop - shiftBottom) / 2;
      const turn = (frame.rot || 0) * Math.PI / 180;
      const centerX = frame.x + frame.w / 2 + ownX * Math.cos(turn) - ownY * Math.sin(turn);
      const centerY = frame.y + frame.h / 2 + ownX * Math.sin(turn) + ownY * Math.cos(turn);
      frame.w -= shiftLeft + shiftRight;
      frame.h -= shiftTop + shiftBottom;
      frame.x = centerX - frame.w / 2;
      frame.y = centerY - frame.h / 2;
      // La première ligne de base de PowerPoint : le texte en haut est descendu (ou monté) de l'écart d'interligne ; centré ou en bas, c'est plus bas, quand la hauteur du texte est mesurée.
      if (!box.rot && !ctx.ownExport && anchor === 't' && items.length && !frame.vert) frame.y += firstLineShift(items[0].lead, 't', 0);
      const first = items.find(item => !item.empty);
      if (bodyAttr(bodies, 'wrap') === 'none' && first && !box.rot && !frame.vert) {
        // Un peu plus large, du côté où le texte déborde, sans sortir de la page.
        const toLeft = Math.max(0, frame.x);
        const toRight = Math.max(0, env.page.w - frame.x - frame.w);
        const share = first.align === 'ctr' ? 2 * Math.min(toLeft, toRight) : (first.align === 'r' ? toLeft : toRight);
        const grow = Math.min(frame.w * NO_WRAP_SLACK, share);
        frame.w += grow;
        if (first.align === 'ctr') frame.x -= grow / 2;
        else if (first.align === 'r') frame.x -= grow;
      }
    }
    snapToPage(frame, env.page, hasText || kind !== 'rect' ? BLEED_PT : Infinity);
    if (hasText) {
      // Le texte tient dans sa boîte (une boîte qui s'adapte à son texte, dans ce qui reste de la page sous elle), et jamais plus bas que la page ; sinon il est réduit. Un texte tourné d'un quart de tour
      // (`vert`, `vert270`) se mesure en largeur : ses lignes ont pour longueur la hauteur de la boîte.
      const turned = !!frame.vert;
      const auto = fitKindOf(bodies) === 'spAutoFit';
      const room = turned ? (auto ? Math.max(frame.w, env.page.w - frame.x - 1) : frame.w) : (auto ? Math.max(frame.h, env.page.h - frame.y - 1) : frame.h);
      const cap = frame.rot ? Infinity : (turned ? Math.max(env.page.w - frame.x, 12) : Math.max(env.page.h - frame.y, 12));
      const fitted = fitText(ctx, frame, txBody, shape, room, cap, items, turned ? measuredThickness : measuredHeight);
      ctx.lastFit = { natural: fitted.natural, scale: fitted.scale, room, cap };   // DÉBOGAGE TEMPORAIRE
      items = fitted.items;
      if (fitted.scale < shape.scale - 0.001) { ctx.report.shrunk += 1; noteTo(ctx.report, 'shrunk', placeOf(ctx), 1, shrunkLabel(fitted.scale)); }
      if (turned && lone && !box.rot && fitted.natural < frame.w - 1) {
        // Le bloc de lignes d'un texte tourné se pose dans la largeur de la boîte comme celui d'un texte à l'horizontale dans sa hauteur : `t` du côté où ses lignes commencent (à droite pour `vert`, à gauche
        // pour `vert270`), `ctr` au milieu, `b` de l'autre côté. Le cadre prend la largeur du texte et va là où il est : sans cela, le texte colle au bord gauche de sa boîte.
        const spare = frame.w - fitted.natural;
        const startsRight = frame.vert === 'vert';
        frame.x += anchor === 'ctr' ? spare / 2 : ((anchor === 'b') === startsRight ? 0 : spare);
        frame.w = fitted.natural;
      } else if (!turned && lone && !box.rot && fitted.natural < frame.h - 1 && anchor !== 't') {
        frame.y += anchor === 'b' ? frame.h - fitted.natural : (frame.h - fitted.natural) / 2;
        frame.h = fitted.natural;
        if (!ctx.ownExport && items.length) frame.y += firstLineShift(items[0].lead, anchor, fitted.natural);
      }
    }
    if (hasText && PROBE_SLIDES.includes(ctx.slideNumber)) probeText(ctx, sp, bodies, txBody, box, frame, anchor, shape);   // DÉBOGAGE TEMPORAIRE
    if (back) {
      snapToPage(back, env.page, BLEED_PT);
      out.push(FreeFrame.html(back, '<p></p>'));
    }
    out.push(FreeFrame.html(frame, hasText ? assemble(animateParagraphs(items, attr(kid(nv, 'cNvPr'), 'id'), env)) : '<p></p>'));
  }
  // Les réglages d'une forme prédéfinie (`a:avLst`) : { adj: 25000, ... }, ceux écrits en « val N » (les seuls que PowerPoint écrit).
  function adjustsOf(geom) {
    const out = {};
    kids(kid(geom, 'avLst'), 'gd').forEach((gd) => {
      const value = /^val\s+(-?\d+)$/.exec(String(attr(gd, 'fmla') || '').trim());
      if (value && attr(gd, 'name')) out[attr(gd, 'name')] = Number(value[1]);
    });
    return out;
  }
  // Le cadre de l'éditeur pour une forme dont la géométrie est `box` : js/shape-geometry.js:frameOfShape (l'import OpenDocument, js/odp-import.js, le calcule de même).
  const frameOfShape = ShapeGeometry.frameOfShape;
  // Une forme libre (`a:custGeom`) de la boîte `xf` (en EMU) reprise comme forme de l'éditeur : son nom de forme libre (js/shape-presets.js : `freeze`), ou '' quand elle ne tient pas dans un nom
  // (trop de points) ou n'a rien à dessiner. Ses guides sont calculés pour la boîte du fichier, ses chemins (droites, courbes, arcs, remplissages et traits de chacun) deviennent des nombres ; le
  // rectangle du texte (`a:rect`) est gardé. `flipH` et `flipV` : la forme retournée dans sa boîte, que l'éditeur ne sait pas faire d'une autre manière.
  const CUSTOM_OPS = /^(\*\/|\+-|\+\/|\?:|abs|at2|cat2|cos|max|min|mod|pin|sat2|sin|sqrt|tan|val)$/;
  const CUSTOM_TOKEN = /^[A-Za-z0-9_.-]{1,40}$/;
  const CUSTOM_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,40}$/;
  const CUSTOM_FILLS = { none: 'f0', lighten: 'fL', lightenLess: 'fl', darken: 'fD', darkenLess: 'fd' };
  const CUSTOM_COMMANDS = 6000;
  function customDefOf(geom, xf) {
    if (!geom || geom.localName !== 'custGeom' || !xf || !(xf.w > 0 && xf.h > 0)) return null;
    const tokens = (list) => list.every(token => CUSTOM_TOKEN.test(token));
    const adjusts = [];
    const guides = [];
    const guide = (gd, isAdjust) => {
      const name = attr(gd, 'name');
      const parts = String(attr(gd, 'fmla') || '').trim().split(/\s+/);
      if (!name || !CUSTOM_NAME.test(name) || name === '__proto__' || !CUSTOM_OPS.test(parts[0]) || parts.length > 4 || !tokens(parts.slice(1))) return false;
      if (isAdjust && parts[0] === 'val' && parts.length === 2 && /^-?\d+$/.test(parts[1])) adjusts.push(name + ' ' + parts[1]);
      else guides.push([name].concat(parts).join(' '));
      return true;
    };
    if (!kids(kid(geom, 'avLst'), 'gd').every(gd => guide(gd, true)) || !kids(kid(geom, 'gdLst'), 'gd').every(gd => guide(gd, false))) return null;
    const point = (pt) => [attr(pt, 'x'), attr(pt, 'y')];
    const specs = [];
    let commands = 0;
    for (const path of kids(kid(geom, 'pathLst'), 'path')) {
      const fill = attr(path, 'fill') || 'norm';
      const w = numAttr(path, 'w', 0) || xf.w;
      const h = numAttr(path, 'h', 0) || xf.h;
      const spec = [];
      if (CUSTOM_FILLS[fill]) spec.push(CUSTOM_FILLS[fill]);
      if (attr(path, 'stroke') === '0' || attr(path, 'stroke') === 'false') spec.push('s0');
      spec.push('W' + Math.round(w), 'H' + Math.round(h));
      for (const node of Array.from(path.children)) {
        const pts = kids(node, 'pt').map(point);
        if (node.localName === 'moveTo' && pts.length === 1) spec.push('M', ...pts[0]);
        else if (node.localName === 'lnTo' && pts.length === 1) spec.push('L', ...pts[0]);
        else if (node.localName === 'cubicBezTo' && pts.length === 3) spec.push('C', ...pts[0], ...pts[1], ...pts[2]);
        else if (node.localName === 'quadBezTo' && pts.length === 2) spec.push('Q', ...pts[0], ...pts[1]);
        else if (node.localName === 'arcTo') spec.push('A', attr(node, 'wR'), attr(node, 'hR'), attr(node, 'stAng'), attr(node, 'swAng'));
        else if (node.localName === 'close') spec.push('Z');
        else return null;
        commands += 1;
      }
      if (commands > CUSTOM_COMMANDS || !spec.every(token => typeof token === 'string' && CUSTOM_TOKEN.test(token)) || spec.indexOf('M') < 0) return null;
      specs.push(spec.join(' '));
    }
    if (!specs.length) return null;
    const rect = kid(geom, 'rect');
    const edges = rect ? ['l', 't', 'r', 'b'].map(side => attr(rect, side)) : null;
    if (edges && !(tokens(edges.filter(Boolean)) && edges.every(Boolean))) return null;
    const def = { a: adjusts.join(' '), g: guides.join('|'), p: specs, r: edges ? edges.join(' ') : '' };
    return def;
  }
  // Vrai quand le fond et le trait d'une forme libre, dessinés pour la boîte `box` avec le trait `look` (lineOf) et un fond (`fill`), sont des images que HtmlSanitize garde (isSafeArt : au plus 30 000 caractères d'adresse).
  function customArtFits(name, box, look, fill) {
    const solid = fill.kind === 'solid' || fill.kind === 'grad' || fill.kind === 'patt';
    const art = ShapeGeometry.presetArt(name, Math.max(1, box.w), Math.max(1, box.h), {
      fill: solid ? '#000000' : '', line: look ? '#000000' : '', lw: look ? clamp(look.width, 0.25, ShapeGeometry.MAX_LINE_PT) : 0, dash: look ? look.dash : '', cap: look ? look.cap : '', cmpd: look ? look.cmpd : '',
    });
    return [art.fill, art.line].every(url => !url || HtmlSanitize.isSafeArt(url));
  }
  const customKindOf = (geom, xf) => { const def = customDefOf(geom, xf); return def ? ShapePresets.freeze(def, xf.w, xf.h, { h: xf.flipH, v: xf.flipV }) : ''; };
  // Une forme libre qui n'est qu'un rectangle (quatre sommets sur les coins de sa boîte) : le rectangle.
  function custGeomIsRect(geom) {
    if (!geom || geom.localName !== 'custGeom') return false;
    const paths = descendants(geom, 'path');
    if (paths.length !== 1) return false;
    const w = numAttr(paths[0], 'w', 0);
    const h = numAttr(paths[0], 'h', 0);
    const points = descendants(paths[0], 'pt');
    if (points.length < 4 || points.length > 5 || descendants(paths[0], 'arcTo').length || descendants(paths[0], 'cubicBezTo').length || descendants(paths[0], 'quadBezTo').length) return false;
    return points.every((pt) => {
      const x = numAttr(pt, 'x', -1);
      const y = numAttr(pt, 'y', -1);
      return (x === 0 || x === w) && (y === 0 || y === h);
    });
  }
  // L'image d'un remplissage (`a:blipFill`) : son adresse de données, ou null. `rels` : les relations de la partie où le remplissage est écrit (la diapositive, la mise en page, le masque).
  async function blipData(blipFill, env, rels) {
    const rel = rels.byId.get(relAttr(kid(blipFill, 'blip'), 'embed'));
    return rel && rel.target ? imageData(rel.target, env) : null;
  }

  // --- Les tableaux ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  // Un tableau de PowerPoint devient un tableau de l'éditeur dans un cadre libre, à sa place exacte : ses colonnes et ses hauteurs de ligne, ses cases fusionnées, leur fond, leurs bords, leur alignement vertical et leur texte.
  const PAGE_FIT_TOLERANCE_PT = 0.3;                // le bas d'un tableau qui dépasse la page de moins que cela y est tenu (arrondis de la mesure)
  const MIN_ROW_SQUEEZE = 0.5;                     // les lignes d'un tableau se resserrent jusqu'à la moitié de leur hauteur dans le fichier, pour tenir dans la page
  const SPLIT_INSET_PT = 8;                        // un rectangle à fond dont une marge du texte s'écarte de celle de l'éditeur de plus que cela est posé en deux cadres : la forme, puis le texte
  const TABLE_FIT_SLACK = 0.03;                    // un tableau jusqu'à 3 % plus haut que dans le fichier y reste tel quel
  const TABLE_FLAGS = ['firstRow', 'lastRow', 'firstCol', 'lastCol', 'bandRow', 'bandCol'];
  const A_NS = 'http://schemas.openxmlformats.org/drawingml/2006/main';
  // Le style « Moyen 2 » de PowerPoint (celui d'un tableau neuf), que les fichiers citent souvent par son identifiant sans en écrire la définition : un fichier d'une autre origine (python-pptx...) n'en a aucune.
  const MEDIUM_2 = {
    '{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}': 'accent1', '{21E4AEA4-8DFA-4A89-87EB-49C32662AFE0}': 'accent2', '{F5AB1C69-6EDB-4FF4-983F-18BD219EF322}': 'accent3',
    '{00A15C55-8517-42AA-B614-E9B94910E393}': 'accent4', '{7DF18680-E054-41AD-8BC1-D1AEF772440D}': 'accent5', '{93296810-A885-4BE3-A3E7-6D5BEEA58F35}': 'accent6',
  };
  const NO_GRID = new Set(['{2D5ABB26-0587-4C30-8999-92F81FD0307C}']);
  function mediumStyleXml(accent) {
    const clr = (name, tint) => '<a:solidFill><a:schemeClr val="' + name + '">' + (tint ? '<a:tint val="' + tint + '"/>' : '') + '</a:schemeClr></a:solidFill>';
    const edge = (tag, width) => '<a:' + tag + '><a:ln w="' + width + '" cmpd="sng">' + clr('lt1') + '</a:ln></a:' + tag + '>';
    const text = '<a:tcTxStyle b="on"><a:fontRef idx="minor"/><a:schemeClr val="lt1"/></a:tcTxStyle>';
    const solid = '<a:fill>' + clr(accent) + '</a:fill>';
    return '<a:tblStyle xmlns:a="' + A_NS + '"><a:wholeTbl><a:tcTxStyle><a:fontRef idx="minor"/><a:schemeClr val="dk1"/></a:tcTxStyle><a:tcStyle><a:tcBdr>'
      + ['left', 'right', 'top', 'bottom', 'insideH', 'insideV'].map(tag => edge(tag, 12700)).join('') + '</a:tcBdr><a:fill>' + clr(accent, 20000) + '</a:fill></a:tcStyle></a:wholeTbl>'
      + '<a:band1H><a:tcStyle><a:tcBdr/><a:fill>' + clr(accent, 40000) + '</a:fill></a:tcStyle></a:band1H><a:band2H><a:tcStyle><a:tcBdr/></a:tcStyle></a:band2H>'
      + '<a:band1V><a:tcStyle><a:tcBdr/><a:fill>' + clr(accent, 40000) + '</a:fill></a:tcStyle></a:band1V><a:band2V><a:tcStyle><a:tcBdr/></a:tcStyle></a:band2V>'
      + '<a:lastCol>' + text + '<a:tcStyle><a:tcBdr/>' + solid + '</a:tcStyle></a:lastCol><a:firstCol>' + text + '<a:tcStyle><a:tcBdr/>' + solid + '</a:tcStyle></a:firstCol>'
      + '<a:lastRow>' + text + '<a:tcStyle><a:tcBdr>' + edge('top', 38100) + '</a:tcBdr>' + solid + '</a:tcStyle></a:lastRow>'
      + '<a:firstRow>' + text + '<a:tcStyle><a:tcBdr>' + edge('bottom', 38100) + '</a:tcBdr>' + solid + '</a:tcStyle></a:firstRow></a:tblStyle>';
  }
  // Le style d'un tableau : sa définition dans le fichier, sinon « Moyen 2 » ; null (aucun style : ni fond ni bord) pour « Pas de style » ou un style inconnu.
  async function tableStyleOf(id, ctx) {
    if (!id) return null;
    if (ctx.tableStyles === undefined) {
      ctx.tableStyles = new Map();
      const rel = ctx.presentationRels.ofType('tableStyles')[0];
      const doc = rel && rel.target ? await ctx.pkg.xml(rel.target) : null;
      if (doc) kids(doc.documentElement, 'tblStyle').forEach((el) => { ctx.tableStyles.set(attr(el, 'styleId'), el); });
    }
    if (ctx.tableStyles.has(id)) return ctx.tableStyles.get(id);
    if (NO_GRID.has(id) || !MEDIUM_2[id]) return null;
    if (!ctx.mediumStyles) ctx.mediumStyles = new Map();
    if (!ctx.mediumStyles.has(id)) ctx.mediumStyles.set(id, new DOMParser().parseFromString(mediumStyleXml(MEDIUM_2[id]), 'application/xml').documentElement);
    return ctx.mediumStyles.get(id);
  }
  // Les parties du style qui touchent la case (ligne r, colonne c) d'un tableau de `rows` sur `cols`, de la moins à la plus prioritaire.
  function stylePartsFor(style, flags, r, c, rows, cols) {
    const parts = ['wholeTbl'];
    const firstRow = flags.firstRow ? 1 : 0;
    if (flags.bandRow && r >= firstRow && !(flags.lastRow && r === rows - 1)) parts.push((r - firstRow) % 2 === 0 ? 'band1H' : 'band2H');
    if (flags.bandCol && c >= (flags.firstCol ? 1 : 0) && !(flags.lastCol && c === cols - 1)) parts.push((c - (flags.firstCol ? 1 : 0)) % 2 === 0 ? 'band1V' : 'band2V');
    if (flags.lastCol && c === cols - 1) parts.push('lastCol');
    if (flags.firstCol && c === 0) parts.push('firstCol');
    if (flags.lastRow && r === rows - 1) parts.push('lastRow');
    if (flags.firstRow && r === 0) parts.push('firstRow');
    return parts.map(name => kid(style, name)).filter(Boolean);
  }
  // Le trait d'un bord de case : 'none', '#rrggbb', ou null (rien de dit).
  function borderValue(lnHolder, env) {
    const ln = kid(lnHolder, 'ln') || lnHolder;
    const fill = ln ? fillIn(ln, env) : undefined;
    if (!fill) return null;
    if (fill.kind === 'none') return 'none';
    return fill.color ? '#' + flatten(fill.color, env.bgRgb) : null;
  }
  async function tableObject(node, env, groups, out) {
    const ctx = env.ctx;
    const k = ctx.k;
    const losses = new Set();
    const tbl = at(node, 'graphic/graphicData/tbl');
    const xf = xfrmOf(node);
    if (!tbl || !xf) { ctx.report.tables += 1; return; }
    const grid = kids(kid(tbl, 'tblGrid'), 'gridCol').map(el => numAttr(el, 'w', 0));
    const trs = kids(tbl, 'tr');
    if (!grid.length || !trs.length) return;
    const flags = {};
    const pr = kid(tbl, 'tblPr');
    TABLE_FLAGS.forEach((name) => { flags[name] = bool(attr(pr, name)); });
    const style = await tableStyleOf((kid(pr, 'tableStyleId') || { textContent: '' }).textContent.trim(), ctx);
    const box = inPoints(place(xf, groups), k);
    const scaleX = (grid.reduce((a, b) => a + b, 0) ? box.w / (grid.reduce((a, b) => a + b, 0) / EMU_PER_PT * k) : 1) || 1;
    const px = emu => emu / EMU_PER_PT * k * PX_PER_PT * scaleX;
    const heightSum = trs.reduce((a, tr) => a + numAttr(tr, 'h', 0), 0);
    const heights = trs.map(tr => numAttr(tr, 'h', 0) / EMU_PER_PT * k * (heightSum ? box.h / (heightSum / EMU_PER_PT * k) : 1));
    const rows = trs.length;
    const cols = grid.length;
    const rowsData = [];
    for (let r = 0; r < rows; r++) {
      const rowData = { px: heights[r] * PX_PER_PT, cells: [] };
      rowsData.push(rowData);
      let c = 0;
      const cells = kids(trs[r], 'tc');
      for (let i = 0; i < cells.length && c < cols; i++) {
        const tc = cells[i];
        const span = clamp(numAttr(tc, 'gridSpan', 1), 1, cols - c);
        const down = HtmlSanitize.spanValue(numAttr(tc, 'rowSpan', 1));
        const skipped = bool(attr(tc, 'hMerge')) || bool(attr(tc, 'vMerge'));
        const col = c;
        c += 1; // une colonne par `tc` : la case qui s'étend sur `gridSpan` colonnes est suivie, dans le fichier, d'autant de cases `hMerge` moins une, qui comptent aussi
        if (skipped) continue;
        const parts = style ? stylePartsFor(style, flags, r, col, rows, cols) : [];
        const tcPr = kid(tc, 'tcPr');
        // Le fond : celui de la case, sinon celui du style (la partie la plus prioritaire qui en dit un).
        let fill = tcPr ? fillIn(tcPr, env) : undefined;
        if (fill === undefined) parts.forEach((part) => { const f = fillIn(at(part, 'tcStyle/fill') || at(part, 'tcStyle'), env); if (f !== undefined && f.kind !== 'group') fill = f; });
        let fillHex = fill && fill.color && fill.kind !== 'none' ? flatten(fill.color, env.bgRgb) : '';
        // Un motif de PowerPoint est un vrai fond à motif (js/cell-pattern.js) : la couleur d'arrière-plan du motif est le fond de la case, celle d'avant-plan la couleur du motif. Un motif qu'on n'a pas est
        // rapproché du plus proche (compté dans « fonds de cases remplacés » : il n'est pas exact) ; sans couleur d'avant-plan il n'y a rien à tracer : le fond seul.
        let pattern = null;
        let approximate = false;
        if (fill && fill.kind === 'patt') {
          const mapped = fill.ink ? CellPattern.fromPowerPoint(fill.preset) : null;
          if (mapped) {
            const backHex = fill.back ? flatten(fill.back, env.bgRgb) : '';
            fillHex = backHex;
            pattern = { kind: mapped.kind, ink: '#' + flatten(fill.ink, (backHex && hexRgb(backHex)) || env.bgRgb) };
            approximate = !mapped.exact;
          } else {
            approximate = true;
          }
        }
        if (fill && (fill.kind === 'grad' || approximate)) losses.add('cellFills');
        // Le texte : le gras et la couleur du style, puis ceux du texte lui-même.
        let bold = false;
        let textColor = null;
        parts.forEach((part) => {
          const tx = kid(part, 'tcTxStyle');
          if (!tx) return;
          if (attr(tx, 'b') === 'on') bold = true;
          else if (attr(tx, 'b') === 'off') bold = false;
          const color = kid(tx, COLOR_NODES);
          if (color) textColor = color;
        });
        // Les bords : ceux de la case, sinon ceux du style (le bord extérieur ou intérieur de la partie la plus prioritaire qui en dit un).
        const edges = { top: r === 0, bottom: r + down >= rows, left: col === 0, right: col + span >= cols };
        const sideTag = { top: ['top', 'insideH'], bottom: ['bottom', 'insideH'], left: ['left', 'insideV'], right: ['right', 'insideV'] };
        const explicit = { top: 'lnT', bottom: 'lnB', left: 'lnL', right: 'lnR' };
        let borderAttrs = '';
        ['top', 'right', 'bottom', 'left'].forEach((side) => {
          let value = tcPr && kid(tcPr, explicit[side]) ? borderValue(kid(tcPr, explicit[side]), env) : null;
          if (value === null && style) {
            parts.forEach((part) => {
              const holder = at(part, 'tcStyle/tcBdr/' + sideTag[side][edges[side] ? 0 : 1]);
              const v = holder ? borderValue(holder, env) : null;
              if (v !== null) value = v;
            });
            if (value === null) value = 'none';
          }
          if (value) borderAttrs += ' data-border-' + side + '="' + value + '"';
        });
        const anchor = attr(tcPr, 'anchor');
        const valign = anchor === 'ctr' ? 'middle' : (anchor === 'b' ? 'bottom' : (anchor === 't' ? 'top' : ''));
        const widths = grid.slice(col, col + span).map(w => Math.max(1, Math.round(px(w))));
        const shape = { env, roots: [ctx.defaultText || env.master.txStyles.other], fontRef: textColor, scale: 1, bold, losses };
        if (VERTICAL_TEXT.test(attr(tcPr, 'vert') || '') && kids(kid(tc, 'txBody'), 'p').some(p => paragraphText(p).trim())) losses.add('vertical');
        rowData.cells.push({
          open: '<td' + (span > 1 ? ' colspan="' + span + '"' : '') + (down > 1 ? ' rowspan="' + down + '"' : '') + ' colwidth="' + widths.join(',') + '"'
            + (pattern ? cellPatternAttrs(pattern, fillHex) : (fillHex ? ' style="background-color: #' + fillHex + '"' : '')) + (valign ? ' data-valign="' + valign + '"' : '') + borderAttrs + '>',
          txBody: kid(tc, 'txBody'), shape,
        });
      }
    }
    // Le tableau à la taille de texte `scale` ; `report` : où compter les liens (le premier tracé les compte, les essais de réduction ne les recomptent pas).
    // Le tableau à la taille de texte `scale` et aux hauteurs de lignes du fichier multipliées par `squeeze` ; `report` : où compter les liens (le premier tracé les compte, les essais de réduction ne les recomptent pas).
    const render = (scale, report, squeeze = 1) => '<table><tbody>' + rowsData.map(row => '<tr data-row-height="' + Math.max(1, Math.round(row.px * squeeze)) + '">' + row.cells.map(cell => cell.open
      + ((cell.txBody && assemble(paragraphsOf(cell.txBody, Object.assign({}, cell.shape, { scale, report, losses: report ? null : cell.shape.losses })))) || '<p></p>') + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
    const columns = grid.map(w => Math.max(1, Math.round(px(w))));
    let html = render(1);
    let natural = measuredTable(ctx, html, columns);
    let scaled = 1;
    // Les lignes d'un tableau grandissent avec leur texte, et celui de l'éditeur (interligne 1,42) est plus haut que celui de PowerPoint : un tableau plus haut que dans le fichier a son texte réduit (jusqu'à 60 %).
    const limit = box.h * (1 + TABLE_FIT_SLACK) + 1;
    const scratch = blankReport();
    const trial = (scale, squeeze = 1) => { const tried = render(scale, scratch, squeeze); return { html: tried, natural: measuredTable(ctx, tried, columns), scale, squeeze }; };
    // La plus grande taille de texte (au plus `high`, au moins `low`) dont le tableau, à ces hauteurs de lignes, tient dans `room` ; `low` quand aucune ne tient.
    const largestFit = (low, high, squeeze, room) => {
      let best = trial(low, squeeze);
      if (best.natural > room) return best;
      let lower = low;
      let upper = high;
      for (let i = 0; i < 6; i++) {
        const mid = (lower + upper) / 2;
        const tried = trial(mid, squeeze);
        if (tried.natural <= room) { best = tried; lower = mid; } else { upper = mid; }
      }
      return best;
    };
    if (natural > limit) {
      const best = largestFit(MIN_FIT_SCALE, 1, 1, limit);
      html = best.html;
      natural = best.natural;
      scaled = best.scale;
    }
    // Jamais plus bas que la page (comme un texte, fitText) : la tolérance de 3 % ne fait pas sortir de la diapositive un tableau qui, dans le fichier, finit au ras de son bord. Les hauteurs de lignes du fichier se
    // resserrent d'abord (un tableau de la hauteur de la page n'a pas de marge : ses lignes sont celles de PowerPoint, à un point près), puis, si le texte seul les garde trop hautes, le texte se réduit encore.
    const room = Math.max(env.page.h - box.y, 12);
    let squeeze = 1;
    if (natural > room + PAGE_FIT_TOLERANCE_PT) {
      for (let i = 0; i < 4 && natural > room + PAGE_FIT_TOLERANCE_PT && squeeze > MIN_ROW_SQUEEZE; i++) {
        squeeze = Math.max(MIN_ROW_SQUEEZE, squeeze * room / natural);
        const tried = trial(scaled, squeeze);
        html = tried.html;
        natural = tried.natural;
      }
      if (natural > room + PAGE_FIT_TOLERANCE_PT) {
        const best = largestFit(scaled * MIN_FIT_SCALE, scaled, squeeze, room + PAGE_FIT_TOLERANCE_PT);
        html = best.html;
        natural = best.natural;
        scaled = best.scale;
      }
    }
    if (scaled < 1 - 0.001) {
      ctx.report.shrunk += 1;
      noteTo(ctx.report, 'shrunk', placeOf(ctx), 1, shrunkLabel(scaled));
    }
    probe(ctx, 'table "' + objectNameOf(node) + '" slide ' + ctx.slideNumber + ' file=(' + [box.x, box.y, box.w, box.h].map(probeRound).join(',') + ') page=' + probeRound(env.page.w) + 'x' + probeRound(env.page.h) + ' natural=' + probeRound(natural) + ' limit=' + probeRound(limit) + ' room=' + probeRound(room) + ' scale=' + probeRound(scaled) + ' squeeze=' + probeRound(squeeze) + ' bottom=' + probeRound(box.y + Math.max(box.h, natural)) + ' rows=' + rows + ' cols=' + cols);   // DÉBOGAGE TEMPORAIRE
    // Le tableau est un cadre libre à sa place exacte (comme un cadre de texte : ses marges intérieures sont celles de l'éditeur, le tableau est donc reculé d'autant), de la hauteur du tableau tel que l'éditeur le dessinera.
    out.push(FreeFrame.html({ x: box.x - FRAME_PAD_X_PT, y: box.y - FRAME_PAD_Y_PT, w: box.w + 2 * FRAME_PAD_X_PT, h: Math.max(box.h, natural) + 2 * FRAME_PAD_Y_PT, rot: 0, layer: '' }, html));
    // Le texte alternatif d'un tableau n'a pas de place dans l'éditeur : compté.
    if (altOfObject(node)) losses.add('altTexts');
    tally(ctx.report, losses);
  }
  // La hauteur, en points, d'un tableau tel que l'éditeur le dessinera : mesurée dans l'hôte caché, aux largeurs de colonnes du fichier et avec la hauteur minimale de chaque ligne (une ligne que son texte agrandit grandit).
  function measuredTable(ctx, html, columns) {
    const host = measureHost(ctx);
    const total = columns.reduce((a, b) => a + b, 0);
    host.style.width = total + 'px';
    const colgroup = '<colgroup>' + columns.map(w => '<col style="width: ' + w + 'px">').join('') + '</colgroup>';
    Dom.setMarkup(host, html.replace('<table><tbody>', '<table style="min-width: ' + total + 'px">' + colgroup + '<tbody>')
      .replace(/<tr data-row-height="(\d+)">/g, '<tr data-row-height="$1" style="height: $1px">').replace(/<p><\/p>/g, '<p><br></p>'));
    const table = host.querySelector('table');
    const height = table ? table.getBoundingClientRect().height / PX_PER_PT : 0;
    host.style.width = HOST_WIDTH_PX + 'px';
    return height;
  }
  async function graphicObject(node, env, groups, out) {
    const report = env.ctx.report;
    const data = at(node, 'graphic/graphicData');
    const uri = attr(data, 'uri') || '';
    if (env.decor) {
      report.masterObjects += 1;
      noteTo(report, 'masterObjects', I18n.t(/\/table$/.test(uri) ? 'importReport.graphic.table' : (/chart/i.test(uri) ? 'importReport.graphic.chart' : 'importReport.graphic.other')));
      return;
    }
    const ole = kid(data, 'oleObj') || descendants(data, 'oleObj')[0];
    if (/\/table$/.test(uri)) await tableObject(node, env, groups, out);
    else if (/chart/i.test(uri)) await chartObject(node, data, env, groups, out);
    else if (/diagram/i.test(uri)) await diagramObject(node, data, env, groups, out);
    else if (/\/ole$/.test(uri) || ole) { report.embedded += 1; noteTo(report, 'embedded', attr(ole, 'progId')); }
    else { report.unreadable += 1; noteTo(report, 'unreadable', I18n.t('importReport.unreadable.graphic', { name: uri.split('/').pop() || '?' })); }
  }
  // Un schéma SmartArt. PowerPoint garde dans le fichier le DESSIN qu'il a calculé pour chaque schéma (`ppt/diagrams/drawingN.xml`, relation
  // `diagramDrawing`, que le modèle de données `dgm:dataModelExt` désigne) : des formes `dsp:sp` (forme, fond, trait, texte, rectangle du texte `txXfrm`) dans le repère du cadre, en EMU depuis son coin. L'import les
  // reprend comme des formes ordinaires - les mêmes que celles d'un objet de la diapositive - à la place du cadre : le schéma se voit comme dans PowerPoint et chaque texte se corrige, mais il ne se redessine plus tout
  // seul (la disposition `dgm:` n'est pas reprise). Un schéma sans dessin enregistré (un fichier fait par un programme), illisible ou de plus de MAX_DIAGRAM_SHAPES formes reste compté, avec sa raison. Une
  // animation du schéma (une seule cible, le cadre) s'applique à toutes ses formes (walkTree).
  const MAX_DIAGRAM_SHAPES = 150;
  async function diagramDrawingOf(data, env) {
    const ctx = env.ctx;
    const ids = descendants(data, 'relIds')[0];
    const dataRel = ids ? env.slideRels.byId.get(relAttr(ids, 'dm')) : null;
    let drawingRel = null;
    if (dataRel && dataRel.target) {
      const model = await ctx.pkg.xml(dataRel.target);
      const ext = model ? descendants(model.documentElement, 'dataModelExt')[0] : null;
      drawingRel = ext ? env.slideRels.byId.get(attr(ext, 'relId')) : null;
    }
    if (!drawingRel) { const all = env.slideRels.ofType('diagramDrawing'); drawingRel = all.length === 1 ? all[0] : null; }
    if (!drawingRel || !drawingRel.target) return null;
    const doc = await ctx.pkg.xml(drawingRel.target);
    return doc ? { doc, rels: await ctx.pkg.rels(drawingRel.target) } : null;
  }
  // Le texte d'une forme du dessin tient dans son rectangle `txXfrm` (le rectangle inscrit d'un rond, par exemple), pas dans la forme entière : l'écart entre les deux s'ajoute aux marges intérieures du texte, que
  // PowerPoint a comptées depuis ce rectangle.
  function diagramTextInsets(shape) {
    const box = el => {
      const off = kid(el, 'off');
      const ext = kid(el, 'ext');
      return off && ext ? { x: numAttr(off, 'x', 0), y: numAttr(off, 'y', 0), w: numAttr(ext, 'cx', 0), h: numAttr(ext, 'cy', 0) } : null;
    };
    const outer = box(kid(kid(shape, 'spPr'), 'xfrm'));
    const textXf = kid(shape, 'txXfrm');
    const inner = box(textXf);
    const body = kid(kid(shape, 'txBody'), 'bodyPr');
    if (!outer || !inner || !body || numAttr(textXf, 'rot', 0)) return;
    const set = (name, base, extra) => body.setAttribute(name, String(Math.max(0, Math.round(numAttr(body, name, base) + Math.max(0, extra)))));
    set('lIns', 91440, inner.x - outer.x);
    set('tIns', 45720, inner.y - outer.y);
    set('rIns', 91440, outer.x + outer.w - inner.x - inner.w);
    set('bIns', 45720, outer.y + outer.h - inner.y - inner.h);
  }
  // Le texte d'une forme du dessin prend sa couleur de la référence de police du style (`dsp:style/fontRef`) : celle d'une case à fond blanc dont le style dit « blanc » (`lt1`) serait blanc sur blanc, alors que
  // PowerPoint montre le texte de la couleur du trait (cas d'un schéma « contour »). Quand le texte (sans couleur à lui) a moins de CONTRAST_MIN de contraste avec le fond plein de sa forme, il prend la couleur du
  // trait si elle contraste mieux, sinon le noir ou le blanc.
  const CONTRAST_MIN = 2;
  const luminanceOf = ([r, g, b]) => [r, g, b].map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  const contrastOf = (a, b) => { const la = luminanceOf(a); const lb = luminanceOf(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
  function diagramTextColor(shape, env) {
    const fontRef = kid(kid(shape, 'style'), 'fontRef');
    const spPr = kid(shape, 'spPr');
    const txBody = kid(shape, 'txBody');
    if (!fontRef || !spPr || !txBody || descendants(txBody, 'rPr').some(rPr => kid(rPr, 'solidFill'))) return;
    const textNode = kid(fontRef, COLOR_NODES);
    const back = fillIn(spPr, env);
    if (!textNode || !back || !back.color || back.kind === 'none' || back.kind === 'group') return;
    const backRgb = hexRgb(flatten(back.color, env.bgRgb));
    const textRgb = hexRgb(flatten(colorOf(textNode, env), backRgb || env.bgRgb));
    if (!backRgb || !textRgb || contrastOf(backRgb, textRgb) >= CONTRAST_MIN) return;
    const outline = fillIn(kid(spPr, 'ln'), env);
    const outlineHex = outline && outline.color && outline.kind !== 'none' && outline.kind !== 'group' ? flatten(outline.color, backRgb) : '';
    const outlineRgb = hexRgb(outlineHex);
    const hex = outlineRgb && contrastOf(backRgb, outlineRgb) >= CONTRAST_MIN ? outlineHex : (luminanceOf(backRgb) > 0.4 ? '000000' : 'FFFFFF');
    const replacement = textNode.ownerDocument.createElementNS(A_NS, 'a:srgbClr');
    replacement.setAttribute('val', hex);
    fontRef.replaceChild(replacement, textNode);
  }
  async function diagramObject(node, data, env, groups, out) {
    const ctx = env.ctx;
    const report = ctx.report;
    const xf = xfrmOf(node);
    const drawing = xf ? await diagramDrawingOf(data, env) : null;
    const tree = drawing ? kid(drawing.doc.documentElement, 'spTree') : null;
    const shapes = tree ? kids(tree).filter(el => /^(sp|cxnSp|pic|grpSp)$/.test(el.localName)) : [];
    const refuse = (why, extra) => { report.diagrams += 1; noteTo(report, 'diagrams', placeOf(ctx), 1, I18n.t('importReport.diagramWhy.' + why, extra)); };
    if (!tree || !shapes.length) { refuse(drawing ? 'empty' : 'noDrawing'); return; }
    if (shapes.length > MAX_DIAGRAM_SHAPES) { refuse('tooMany', { n: shapes.length, max: MAX_DIAGRAM_SHAPES }); return; }
    shapes.forEach((shape) => { if (shape.localName === 'sp') { diagramTextInsets(shape); diagramTextColor(shape, env); } });
    const frame = Object.assign({}, xf, { chOff: { x: 0, y: 0 }, chExt: { w: xf.w, h: xf.h } });
    if (PROBE_SLIDES.includes(ctx.slideNumber)) probeDiagramXml(ctx, shapes);   // DÉBOGAGE TEMPORAIRE
    const from = out.length;
    await walkTree(tree, Object.assign({}, env, { slideRels: drawing.rels }), [frame].concat(groups), 1, out);
    probeDiagram(ctx, objectNameOf(node), out.slice(from));   // DÉBOGAGE TEMPORAIRE
  }
  // Le genre d'un graphique de PowerPoint (`barChart`, `pieChart`, `lineChart`…, plusieurs liés par « + » pour un graphique combiné), lu dans sa partie : le détail du rapport le nomme, sans rien changer à ce qui est repris.
  async function chartKindOf(data, env) {
    try {
      const rel = env.slideRels.byId.get(relAttr(descendants(data, 'chart')[0], 'id'));
      const doc = rel && rel.target ? await env.ctx.pkg.xml(rel.target) : null;
      const plot = doc ? at(doc.documentElement, 'chart/plotArea') : null;
      return plot ? kids(plot).map(el => el.localName).filter(name => /Chart$/.test(name)).join('+') : '';
    } catch (e) {
      return '';
    }
  }
  // --- Les graphiques ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  // Un graphique de PowerPoint (`ppt/charts/chartN.xml`) n'est pas dessiné par l'import : le dessin est celui du module de Grist BI. Il est repris en deux choses : (1) à sa place et à sa taille, un cadre avec son titre,
  // son genre et le TABLEAU de ses chiffres (ceux que le fichier garde en cache : les séries en colonnes, une ligne par catégorie), qui se lit et se corrige ; (2) son MODÈLE, celui d'extensions/graphique/chart-office.js
  // (`{ v: 1, kind, title, horizontal, stacked, categories, series: [{ name, color, type, values }] }`, plus `slide` et `name`), dans `stats.charts` et au pied du compte rendu : c'est ce que le module de Grist BI reçoit
  // pour tracer le graphique à la place du tableau. Un graphique sans chiffres lisibles reste « non repris ».
  const CHART_KINDS = { barChart: 'bar', bar3DChart: 'bar', lineChart: 'line', line3DChart: 'line', stockChart: 'line', areaChart: 'area', area3DChart: 'area', pieChart: 'pie', pie3DChart: 'pie', ofPieChart: 'pie', doughnutChart: 'donut', scatterChart: 'scatter', bubbleChart: 'scatter', radarChart: 'radar' };
  const CHART_SERIES_TYPES = { bar: 'column', line: 'line', area: 'area', radar: 'line' };
  const CHART_ROWS_MAX = 40;      // lignes du tableau d'un graphique (le modèle garde toutes les catégories)
  const CHART_SERIES_MAX = 8;     // colonnes de chiffres du tableau (le modèle garde toutes les séries, jusqu'à CHART_MODEL_SERIES_MAX)
  const CHART_MODEL_SERIES_MAX = 24;
  const CHART_MODEL_POINTS_MAX = 2000;
  const escapeHtml = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  // Les points d'un cache de graphique (`strCache`, `numCache`, ou le niveau le plus bas d'un `multiLvlStrCache`) : un tableau de textes (null où le point manque) et son code de format.
  function chartCacheOf(holder) {
    if (!holder) return { points: [], format: '' };
    const cache = descendants(holder, 'strCache')[0] || descendants(holder, 'numCache')[0] || descendants(holder, 'lvl')[0];
    const list = cache ? kids(cache, 'pt') : [];
    let count = cache ? numAttr(kid(cache, 'ptCount'), 'val', 0) : 0;
    list.forEach((pt) => { count = Math.max(count, numAttr(pt, 'idx', 0) + 1); });
    const points = new Array(Math.min(count, CHART_MODEL_POINTS_MAX)).fill(null);
    list.forEach((pt) => { const at = numAttr(pt, 'idx', 0); if (at < points.length) points[at] = (kid(pt, 'v') || { textContent: '' }).textContent; });
    const literal = kid(holder, 'v');
    return { points: cache || !literal ? points : [literal.textContent], format: (kid(cache, 'formatCode') || { textContent: '' }).textContent };
  }
  const chartNumber = text => (text === null || text === '' || !isFinite(Number(text)) ? null : Number(text));
  async function chartModelOf(data, env) {
    const rel = env.slideRels.byId.get(relAttr(descendants(data, 'chart')[0], 'id'));
    const doc = rel && rel.target ? await env.ctx.pkg.xml(rel.target) : null;
    const chart = doc ? kid(doc.documentElement, 'chart') : null;
    const plot = chart ? kid(chart, 'plotArea') : null;
    if (!plot) return null;
    const kinds = [];
    const series = [];
    let categories = [];
    let horizontal = false;
    let stacked = '';
    let format = '';
    let showValues = false;
    let showPercent = false;
    kids(plot).filter(el => CHART_KINDS[el.localName]).forEach((group) => {
      const kind = CHART_KINDS[group.localName];
      kinds.push(group.localName);
      if (kid(group, 'barDir') && attr(kid(group, 'barDir'), 'val') === 'bar') horizontal = true;
      const grouping = attr(kid(group, 'grouping'), 'val') || '';
      if (/stacked/i.test(grouping)) stacked = /percent/i.test(grouping) ? 'percent' : 'stacked';
      kids(group, 'ser').forEach((ser) => {
        if (series.length >= CHART_MODEL_SERIES_MAX) return;
        const x = chartCacheOf(kid(ser, 'cat') || kid(ser, 'xVal'));
        const y = chartCacheOf(kid(ser, 'val') || kid(ser, 'yVal'));
        if (!y.points.length) return;
        if (x.points.length > categories.length) categories = x.points.map((text, at) => (text === null || text === '' ? String(at + 1) : text));
        if (!format) format = y.format;
        const fill = fillIn(kid(ser, 'spPr'), env);
        const name = chartCacheOf(kid(ser, 'tx')).points[0];
        const entry = { name: name || (I18n.t('pptx.import.chart.series', { n: series.length + 1 })), values: y.points.map(chartNumber) };
        if (CHART_SERIES_TYPES[kind]) entry.type = CHART_SERIES_TYPES[kind];
        if (fill && fill.color && fill.kind !== 'none' && fill.kind !== 'group') entry.color = '#' + flatten(fill.color, env.bgRgb);
        // La couleur propre à chaque point (`dPt`) : celle de chaque part d'un camembert, de chaque barre qu'on a peinte à part. Gardée sur la série (null où le point suit la série) ; le module de Grist BI n'a que des jeux de
        // couleurs nommés, il ne la lit pas encore : le rapport la dit (`chartColors`).
        const own = kids(ser, 'dPt').map((pt) => {
          const ptFill = fillIn(kid(pt, 'spPr'), env);
          return { at: numAttr(kid(pt, 'idx'), 'val', -1), color: ptFill && ptFill.color && ptFill.kind !== 'none' && ptFill.kind !== 'group' ? '#' + flatten(ptFill.color, env.bgRgb) : null };
        }).filter(item => item.at >= 0 && item.color);
        if (own.length) {
          entry.pointColors = new Array(y.points.length).fill(null);
          own.forEach((item) => { if (item.at < entry.pointColors.length) entry.pointColors[item.at] = item.color; });
        }
        // Les étiquettes de valeur : sur la série, sinon sur le groupe (`dLbls`). « Afficher la valeur » devient les étiquettes de valeur du module, « afficher le pourcentage » (secteurs) son `showPct`.
        const labelsOf = kid(ser, 'dLbls') || kid(group, 'dLbls');
        const flag = (name) => { const on = labelsOf ? attr(kid(labelsOf, name), 'val') : ''; return on === '1' || on === 'true'; };
        if (flag('showVal')) showValues = true;
        if (flag('showPercent')) showPercent = true;
        series.push(entry);
      });
    });
    if (!series.length) return null;
    const titleNode = kid(chart, 'title');
    let title = titleNode ? descendants(titleNode, 't').map(t => t.textContent).join('').trim() : '';
    if (!title && !titleNode && series.length === 1 && attr(kid(chart, 'autoTitleDeleted'), 'val') !== '1' && attr(kid(chart, 'autoTitleDeleted'), 'val') !== 'true') title = series[0].name;
    const longest = Math.max.apply(null, series.map(entry => entry.values.length));
    while (categories.length < longest) categories.push(String(categories.length + 1));
    const model = { v: 1, kind: CHART_KINDS[kinds[0]], title, categories, series };
    if (horizontal) model.horizontal = true;
    if (stacked) model.stacked = stacked;
    if (format && format !== 'General') model.format = format;
    if (showValues) model.labels = true;
    if (showPercent) model.showPct = true;
    return { model, kinds };
  }
  const chartNumberText = value => (value === null ? '' : value.toLocaleString(I18n.getLang() === 'en' ? 'en' : 'fr', { maximumFractionDigits: 4 }));
  // Le cadre qui porte le graphique de `model` dessiné par le module, ou null quand l'import garde le tableau : l'extension absente, la forme refusée par le module, un dessin raté. Compte la perte des couleurs de chaque part.
  async function chartFrame(node, model, box, ctx) {
    if (typeof ChartEntry === 'undefined') return null;
    const widthPx = box.w * PX_PER_PT;
    const heightPx = box.h * PX_PER_PT;
    let made = null;
    try { made = await ChartEntry.importChart(model, widthPx, heightPx); } catch (e) { console.warn('[PptxImport] graphique non repris', e); made = null; }
    if (!made || !made.ok) return null;
    const alt = altOfObject(node);
    const attrs = made.attrs;
    const img = '<img class="editor-image" alt="' + escAttr(alt ? AltText.textOf(alt) : attrs.alt) + '" style="width: ' + fixed(widthPx) + 'px; height: ' + fixed(heightPx) + 'px" data-chart-spec="' + escAttr(attrs.chartSpec) + '" data-chart-data="' + escAttr(attrs.chartData)
      + '" data-chart-scope="' + attrs.chartScope + '" data-chart-name="' + escAttr(attrs.chartName) + '">';
    model.drawn = true;
    ctx.charts.push(model);
    if (model.series.some(entry => entry.pointColors)) { ctx.report.chartColors += 1; noteTo(ctx.report, 'chartColors', I18n.t('pptx.import.chart.kind.' + model.kind)); }
    return FreeFrame.html({ x: box.x - FRAME_PAD_X_PT, y: box.y - FRAME_PAD_Y_PT, w: box.w + 2 * FRAME_PAD_X_PT, h: box.h + 2 * FRAME_PAD_Y_PT, rot: 0, layer: '' }, '<p>' + img + '</p>');
  }
  async function chartObject(node, data, env, groups, out) {
    const ctx = env.ctx;
    const report = ctx.report;
    let read = null;
    try { read = await chartModelOf(data, env); } catch (e) { read = null; }
    const xf = xfrmOf(node);
    if (!read || !xf) { report.charts += 1; noteTo(report, 'charts', await chartKindOf(data, env)); return; }
    const { model, kinds } = read;
    model.slide = ctx.slideNumber;
    model.name = objectNameOf(node);
    const box = inPoints(place(xf, groups), ctx.k);
    // Un VRAI graphique (celui du module de Grist BI, rangé au kit de Grist Factory Suite) à la place, à sa taille, avec ses chiffres dans le nœud : quand l'extension « graphique » est là et que le module dessine cette forme.
    // Sinon (le widget seul, la forme que le module ne dessine pas, un dessin qui échoue) le tableau de chiffres ci-dessous : jamais un graphique perdu.
    const drawn = await chartFrame(node, model, box, ctx);
    if (drawn) { out.push(drawn); return; }
    const shown = model.series.slice(0, CHART_SERIES_MAX);
    const columnWidths = [Math.round(box.w * 0.34 * PX_PER_PT)].concat(shown.map(() => Math.max(20, Math.round(box.w * 0.66 / shown.length * PX_PER_PT))));
    const tableOf = (rows) => {
      const head = '<tr data-row-height="24">' + ['<th colwidth="' + columnWidths[0] + '"><p></p></th>'].concat(shown.map((entry, i) => '<th colwidth="' + columnWidths[i + 1] + '"><p><strong>' + escapeHtml(entry.name) + '</strong></p></th>')).join('') + '</tr>';
      const body = [];
      for (let r = 0; r < rows; r++) {
        body.push('<tr>' + ['<td colwidth="' + columnWidths[0] + '"><p>' + escapeHtml(model.categories[r]) + '</p></td>'].concat(shown.map((entry, i) => '<td colwidth="' + columnWidths[i + 1] + '"><p>' + escapeHtml(chartNumberText(r < entry.values.length ? entry.values[r] : null)) + '</p></td>')).join('') + '</tr>');
      }
      return '<table><tbody>' + head + body.join('') + '</tbody></table>';
    };
    const total = Math.min(model.categories.length, CHART_ROWS_MAX);
    const kindName = I18n.t('pptx.import.chart.kind.' + model.kind);
    const caption = I18n.t('pptx.import.chart.caption', { kind: kindName, series: model.series.length, cats: model.categories.length });
    const head = (model.title ? '<p><strong>' + escapeHtml(model.title) + '</strong></p>' : '') + '<p><em>' + escapeHtml(caption) + '</em></p>';
    const headHeight = (model.title ? 22 : 0) + 22;
    const room = Math.max(Math.min(box.h * (1 + TABLE_FIT_SLACK), env.page.h - box.y) - headHeight, 24);
    let rows = total;
    let html = tableOf(rows);
    let natural = measuredTable(ctx, html, columnWidths);
    if (natural > room && rows > 1) {
      const per = (natural - 24) / rows;
      rows = Math.max(1, Math.min(rows - 1, Math.floor((room - 24) / per)));
      html = tableOf(rows);
      natural = measuredTable(ctx, html, columnWidths);
    }
    const hidden = (model.categories.length - rows) + Math.max(0, model.series.length - shown.length);
    const label = kinds.join('+') + (hidden > 0 ? ' (' + I18n.t('pptx.import.chart.cut', { rows, total: model.categories.length }) + ')' : '');
    report.chartTables += 1;
    noteTo(report, 'chartTables', label);
    ctx.charts.push(model);
    out.push(FreeFrame.html({ x: box.x - FRAME_PAD_X_PT, y: box.y - FRAME_PAD_Y_PT, w: box.w + 2 * FRAME_PAD_X_PT, h: Math.max(box.h, headHeight + natural) + 2 * FRAME_PAD_Y_PT, rot: 0, layer: '' }, head + html));
  }
  async function groupObject(node, env, groups, depth, out) {
    const xf = xfrmOf(kid(node, 'grpSpPr'));
    if (!xf || depth >= MAX_DEPTH) { env.ctx.report.unreadable += 1; noteTo(env.ctx.report, 'unreadable', I18n.t(xf ? 'importReport.unreadable.depth' : 'importReport.unreadable.noPlace', { n: MAX_DEPTH })); return; }
    // Le texte alternatif d'un groupe n'a pas de place dans l'éditeur (ses objets sont repris un à un) : compté.
    if (!env.decor && altOfObject(node)) env.ctx.report.altTexts += 1;
    await walkTree(node, env, [xf].concat(groups), depth + 1, out);
  }
  // Les objets d'un arbre de formes, dans l'ordre de l'empilement (du fond au premier plan). Un objet illisible est compté et passé : le reste arrive.
  async function walkTree(tree, env, groups, depth, out) {
    const ctx = env.ctx;
    const nodes = kids(tree);
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      await ctx.pace();
      whereOf(ctx).object = objectNameOf(node);
      if (ctx.objects >= MAX_OBJECTS) { ctx.report.unreadable += 1; noteTo(ctx.report, 'unreadable', I18n.t('importReport.unreadable.tooMany', { n: MAX_OBJECTS })); return; }
      if (!env.decor && /^(sp|cxnSp|pic|grpSp|graphicFrame)$/.test(node.localName)) ctx.objects += 1;
      const from = out.length;
      // Un objet masqué (volet Sélection) : un objet du décor n'est pas repris (le rapport le dit) ; les autres le sont, masqués (`data-ff-hidden`) - un tableau, qui ne se masque pas, est ôté et compté (hideFrames), un graphique reste compté comme un graphique.
      const hidden = /^(sp|cxnSp|pic|grpSp|graphicFrame)$/.test(node.localName) && bool(attr(kid(kid(node, ['nvSpPr', 'nvCxnSpPr', 'nvPicPr', 'nvGrpSpPr', 'nvGraphicFramePr']), 'cNvPr'), 'hidden'));
      if (hidden && env.decor) { ctx.report.hiddenObjects += 1; continue; }
      try {
        switch (node.localName) {
          case 'sp': await shapeObject(node, env, groups, out); break;
          case 'cxnSp': connectorObject(node, env, groups, out); break;
          case 'pic': await pictureObject(node, env, groups, out); break;
          case 'grpSp': await groupObject(node, env, groups, depth, out); break;
          case 'graphicFrame': await graphicObject(node, env, groups, out); break;
          case 'contentPart': ctx.report.ink += 1; break;
          case 'AlternateContent': {
            // Le repli (`Fallback`) est ce que lit un logiciel qui ne connaît pas le contenu proposé en premier (équation, vidéo...) : une image la plupart du temps.
            if (descendants(kid(node, 'Choice'), 'oMath').length) ctx.report.equations += 1;
            const alternative = kid(node, 'Fallback') || kid(node, 'Choice');
            if (alternative) await walkTree(alternative, env, groups, depth, out);
            break;
          }
          default: break;
        }
      } catch (e) {
        ctx.report.unreadable += 1;
        noteTo(ctx.report, 'unreadable', I18n.t('importReport.unreadable.error', { message: String((e && e.message) || e).replace(/\s+/g, ' ').slice(0, 80) }));
      }
      if (hidden) hideFrames(out, from);
      const animated = env.animations && !env.decor && /^(sp|cxnSp|pic|grpSp|graphicFrame)$/.test(node.localName)
        ? env.animations.byId.get(attr(kid(kid(node, ['nvSpPr', 'nvCxnSpPr', 'nvPicPr', 'nvGrpSpPr', 'nvGraphicFramePr']), 'cNvPr'), 'id')) : null;
      if (animated) animateFrames(out, from, animated);
    }
  }

  // --- Les animations d'objets ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  // Ce que l'éditeur reprend d'une animation de PowerPoint (js/frame-anim.js) : une ENTRÉE ou une SORTIE de la séquence principale - apparition (1), fondu (10), volée (2), balayage (22), zoom (23, 53) -
  // sur un objet entier (une seule par objet, la première), ou sur un PARAGRAPHE de son texte (« un paragraphe à la fois » : une plage `txEl/pRg`, une par premier paragraphe ; js/block-anim.js, animateParagraphs).
  // Le côté vient du sous-type (1 haut, 2 droite, 4 bas, 8 gauche), le départ du type du nœud (au clic, avec ou après la précédente), la durée de la plus
  // longue des durées de l'effet (sans le « 1 ms » qui montre l'objet), le délai de celui de l'effet. Tout le reste (emphase, trajectoire, effets autres, par mot ou par lettre, un objet ou un paragraphe qui en a plusieurs,
  // une séquence déclenchée par un clic sur un objet, une cible qui n'est pas reprise) est compté au rapport.
  const ANIM_PRESETS = { 1: 'appear', 10: 'fade', 2: 'fly', 22: 'wipe', 23: 'zoom', 53: 'zoom' };
  const ANIM_STARTS = { clickEffect: 'click', withEffect: 'with', afterEffect: 'after' };
  function animationOf(effect) {
    const kind = ANIM_PRESETS[numAttr(effect, 'presetID', -1)];
    const exit = attr(effect, 'presetClass') === 'exit';
    if (!kind || (!exit && attr(effect, 'presetClass') !== 'entr')) return null;
    const targets = descendants(effect, 'spTgt');
    if (!targets.length || targets.some(target => attr(target, 'spid') !== attr(targets[0], 'spid'))) return null;
    // Un objet entier, ou UNE plage de paragraphes (`txEl/pRg` : « un paragraphe à la fois ») ; une série de caractères (`charRg` : par mot, par lettre), ou plusieurs plages, ne se disent pas.
    const texts = targets.filter(target => kid(target, 'txEl'));
    if (texts.length && texts.length !== targets.length) return null;
    const ranges = texts.map(target => kid(kid(target, 'txEl'), 'pRg'));
    if (ranges.some(range => !range) || new Set(ranges.map(range => attr(range, 'st') + '-' + attr(range, 'end'))).size > 1) return null;
    const range = ranges.length ? { st: numAttr(ranges[0], 'st', 0), end: numAttr(ranges[0], 'end', numAttr(ranges[0], 'st', 0)) } : null;
    const sub = numAttr(effect, 'presetSubtype', 0);
    const side = sub & 8 ? 'l' : (sub & 2 ? 'r' : (sub & 1 ? 't' : 'b'));
    const lengths = descendants(effect, 'cTn').map(node => numAttr(node, 'dur', 0)).filter(ms => ms > 1);
    const wait = Number(attr(at(effect, 'stCondLst/cond'), 'delay'));
    const anim = FrameAnim.normalized({ effect: kind, side, exit, start: ANIM_STARTS[attr(effect, 'nodeType')], dur: lengths.length ? Math.max(...lengths) : FrameAnim.DURATION.def, delay: Number.isFinite(wait) ? wait : 0 });
    return anim ? { id: attr(targets[0], 'spid'), anim, range, used: false, slots: [] } : null;
  }
  // Le nom d'une animation que l'éditeur ne reprend pas, pour le détail du rapport : sa sorte et son numéro d'effet de PowerPoint (« emphase 6 », « entrée 10 »), et pourquoi quand ce n'est pas l'effet qui manque.
  const ANIM_CLASSES = ['entr', 'exit', 'emph', 'path', 'verb', 'mediacall'];
  function animationLabel(effect, main, duplicate, nameOf) {
    const cls = attr(effect, 'presetClass') || '';
    const id = numAttr(effect, 'presetID', -1);
    let why = '';
    if (!(main && main.contains(effect))) why = 'trigger';
    else if (duplicate) why = 'second';
    else if (descendants(effect, 'spTgt').some(target => kid(target, 'txEl') && !kid(kid(target, 'txEl'), 'pRg'))) why = 'letters';
    const target = descendants(effect, 'spTgt')[0];
    const object = target && nameOf ? nameOf(attr(target, 'spid')) : '';
    return I18n.t('importReport.animKind.' + (ANIM_CLASSES.indexOf(cls) >= 0 ? cls : 'other')) + ' ' + (id >= 0 ? id : '?') + (why ? ', ' + I18n.t('importReport.animWhy.' + why) : '') + (object ? ' (' + object + ')' : '');
  }
  // Les animations de la diapositive `root` : { byId (l'identifiant de l'objet -> son animation d'objet entier), paragraphs (l'identifiant de l'objet -> Map(son premier paragraphe -> l'animation de ce paragraphe
  // et de ses sous-points)), all (toutes celles qu'on reprend), lost (celles qu'on ne reprend pas), lostWhy (leurs noms) }.
  function timingOf(root) {
    const found = { byId: new Map(), paragraphs: new Map(), all: [], lost: 0, lostWhy: [] };
    const timing = kid(root, 'timing');
    if (!timing) return found;
    const nodes = descendants(timing, 'cTn');
    const main = nodes.find(node => attr(node, 'nodeType') === 'mainSeq');
    // Le nom de l'objet qu'une animation vise (par son identifiant), cherché la première fois qu'une animation n'est pas reprise.
    let names = null;
    const nameOf = (id) => {
      if (!names) names = new Map(descendants(root, 'cNvPr').map(el => [attr(el, 'id'), String(attr(el, 'name') || '').replace(/\s+/g, ' ').trim().slice(0, 60)]));
      return names.get(id) || '';
    };
    let rank = 0;
    nodes.filter(node => ANIM_STARTS[attr(node, 'nodeType') || '']).forEach((effect) => {
      const one = main && main.contains(effect) ? animationOf(effect) : null;
      const starts = one && one.range ? (found.paragraphs.get(one.id) || new Map()) : null;
      if (!one || (one.range ? starts.has(one.range.st) : found.byId.has(one.id))) { found.lost += 1; found.lostWhy.push(animationLabel(effect, main, !!one, nameOf)); return; }
      rank += 1;
      one.rank = rank;
      if (one.range) { starts.set(one.range.st, one); found.paragraphs.set(one.id, starts); } else found.byId.set(one.id, one);
      found.all.push(one);
    });
    return found;
  }
  // Pose l'animation de l'objet `id` sur les cadres que son objet vient d'ajouter à `out` (à partir de `from`) : le premier garde le départ de l'animation, les autres (un groupe, ou un objet devenu plusieurs
  // cadres) partent avec lui.
  // Les cadres qu'un objet masqué (volet Sélection) est devenu (`out` de `from` à la fin) le sont aussi.
  function hideFrames(out, from) {
    for (let i = from; i < out.length; i++) {
      const html = out[i];
      if (typeof html === 'string' && html.startsWith('<div class="pp-free-frame"')) out[i] = html.replace('<div class="pp-free-frame"', '<div class="pp-free-frame" data-ff-hidden="1"');
    }
  }
  // Le réglage d'une animation tel qu'il s'écrit sur un élément, suivi de son rang dans la séquence de PowerPoint (`data-pp-rank`, retiré par settleAnimations une fois toute la diapositive posée).
  const RANK_ATTR = 'data-pp-rank';
  const animMarkup = (anim, rank) => ' data-ff-anim="' + FrameAnim.text(anim) + '" ' + RANK_ATTR + '="' + rank + '"';
  function animateFrames(out, from, one) {
    for (let i = from; i < out.length; i++) {
      const html = out[i];
      if (typeof html !== 'string' || !html.startsWith('<div class="pp-free-frame"') || html.slice(0, html.indexOf('>')).includes(' data-ff-anim=')) continue;
      out[i] = html.replace('<div class="pp-free-frame"', '<div class="pp-free-frame"' + animMarkup(one.slots.length ? Object.assign({}, one.anim, { start: 'with' }) : one.anim, one.rank));
      one.slots.push(i);
      one.used = true;
    }
  }
  // « Un paragraphe à la fois » : les animations des paragraphes de l'objet `spid` posées sur ses `items` (paragraphsOf : un par paragraphe du fichier, dans l'ordre). Une plage `st`-`end` est UN élément de
  // l'éditeur quand `st` est un point de liste : son li, qui porte ses sous-points (« par premier niveau ») ; un paragraphe qui n'est pas dans une liste, ou une plage de plusieurs points du même niveau,
  // donne un élément par paragraphe, les suivants partant avec le premier. Un objet de décor, ou sans animation de paragraphe, rend les `items` tels quels.
  function animateParagraphs(items, spid, env) {
    const starts = env.animations && !env.decor ? env.animations.paragraphs.get(spid) : null;
    if (!starts) return items;
    const out = items.slice();
    starts.forEach((one, st) => {
      if (st >= items.length) return;
      one.used = true;
      const level = items[st].list ? items[st].list.level : -1;
      for (let i = st; i <= Math.min(one.range.end, items.length - 1); i++) {
        if (i > st && items[st].list && items[i].list && items[i].list.level > level) continue;   // un sous-point arrive avec son point
        out[i] = Object.assign({}, items[i], { anim: animMarkup(i === st ? one.anim : Object.assign({}, one.anim, { start: 'with' }), one.rank) });
      }
    });
    return out;
  }
  // Une fois les objets de la diapositive posés : ceux dont la cible n'a pas été reprise sont comptés ; quand l'ordre de la séquence n'est pas celui du texte (les cadres, puis leurs paragraphes, dans l'ordre
  // où l'éditeur les lit), chaque élément animé dit sa place (`n`) ; sinon aucune n'est écrite.
  function settleAnimations(out, timing, report) {
    const used = timing.all.filter(one => one.used);
    const unused = timing.all.length - used.length;
    report.animations += timing.lost + unused;
    timing.lostWhy.forEach(label => noteTo(report, 'animations', label));
    if (unused) noteTo(report, 'animations', I18n.t('importReport.animWhy.target'), unused);
    const marked = out.map(html => (typeof html === 'string' && html.includes(' ' + RANK_ATTR + '=') ? html : null));
    const ranks = [];
    marked.forEach((html) => { if (html) for (const found of html.matchAll(new RegExp(' ' + RANK_ATTR + '="(\\d+)"', 'g'))) ranks.push(Number(found[1])); });
    const inOrder = ranks.every((rank, k) => k === 0 || ranks[k - 1] <= rank);
    marked.forEach((html, i) => {
      if (!html) return;
      out[i] = html.replace(new RegExp(' data-ff-anim="([^"]*)" ' + RANK_ATTR + '="(\\d+)"', 'g'), (all, text, rank) => ' data-ff-anim="'
        + (inOrder ? text : FrameAnim.text(Object.assign(FrameAnim.parse(text), { order: Math.min(Number(rank), FrameAnim.ORDER_MAX) }))) + '"');
    });
  }

  // --- Le fond, les notes, la transition d'une diapositive ----------------------------------------------------------------------------------------------------------------------------------------------------------
  // Le fond : le premier qui en dit un, de la diapositive à la mise en page puis au masque. { rgb } (uni, ou la couleur moyenne d'un dégradé), { picture } (une image), ou {}.
  async function backgroundOf(env, holders) {
    for (let i = 0; i < holders.length; i++) {
      const bg = at(holders[i].root, 'cSld/bg');
      if (!bg) continue;
      let fill;
      const pr = kid(bg, 'bgPr');
      if (pr) {
        fill = fillIn(pr, env);
      } else {
        const ref = kid(bg, 'bgRef');
        const idx = numAttr(ref, 'idx', 0);
        const themed = idx >= 1001 ? env.theme.bgFills[idx - 1001] : (idx > 0 ? env.theme.fills[idx - 1] : null);
        const phColor = colorIn(ref, env);
        fill = themed ? fillOfElement(themed, env, phColor) : (phColor ? { kind: 'solid', color: phColor } : undefined);
      }
      if (!fill || fill.kind === 'group') continue;
      if (fill.kind === 'none') return {};
      if (fill.kind === 'blip') {
        const data = await blipData(fill.el, env, holders[i].rels);
        return data ? { picture: data } : {};
      }
      if (fill.kind === 'grad') env.ctx.report.gradients += 1;
      if (fill.kind === 'patt') env.ctx.report.slidePatterns += 1;
      return fill.color ? { rgb: fill.color.rgb.map(c => c * fill.color.alpha + 255 * (1 - fill.color.alpha)) } : {};
    }
    return {};
  }
  const paragraphText = p => kids(p).map(node => (node.localName === 'br' ? '\n' : (/^(r|fld)$/.test(node.localName) ? (kid(node, 't') || { textContent: '' }).textContent : ''))).join('');
  // Les notes de l'intervenant : le texte de l'espace réservé « corps » de la page de notes, un paragraphe par ligne.
  async function notesOf(env) {
    const rel = env.slideRels.ofType('notesSlide')[0];
    const doc = rel && rel.target ? await env.ctx.pkg.xml(rel.target) : null;
    if (!doc) return '';
    const body = kids(at(doc.documentElement, 'cSld/spTree'), 'sp').find((sp) => { const ph = placeholderOf(sp); return ph && ph.type === 'body'; });
    return body ? kids(at(body, 'txBody'), 'p').map(paragraphText).join('\n').replace(/\s+$/, '') : '';
  }
  // Les commentaires de relecture d'une diapositive (anciens `p:cm` et modernes `p188:cm`, leurs réponses comprises) : l'éditeur n'a pas de commentaire posé sur une diapositive, ils se lisent donc à la suite de ses notes
  // de l'intervenant, sous « Commentaires du fichier PowerPoint », un par ligne - l'auteur, la date, le texte -, chaque réponse sous le commentaire qu'elle suit. Les notes ne tiennent qu'en NOTES_MAX caractères
  // (js/slide-props.js) : le commentaire qui n'y tient plus n'est pas écrit à moitié, il est compté (`comments`) ; les suivants sont essayés l'un après l'autre (un plus court peut encore tenir).
  const COMMENT_AUTHOR_TYPES = ['commentAuthors', 'authors'];
  async function commentAuthorsOf(ctx) {
    if (ctx.commentAuthors) return ctx.commentAuthors;
    const names = new Map();
    for (const rel of ctx.presentationRels.list) {
      if (!COMMENT_AUTHOR_TYPES.includes(rel.type) || !rel.target) continue;
      const doc = await ctx.pkg.xml(rel.target);
      if (!doc) continue;
      ['cmAuthor', 'author'].forEach(name => descendants(doc.documentElement, name).forEach((el) => { names.set(attr(el, 'id'), attr(el, 'name') || ''); }));
    }
    ctx.commentAuthors = names;
    return names;
  }
  const oneLine = text => String(text || '').replace(/\s+/g, ' ').trim();
  // Le texte d'un commentaire : l'ancien le porte dans `p:text`, le moderne dans un corps de texte (`txBody`, un paragraphe par ligne).
  const commentText = el => oneLine(kid(el, 'text') ? kid(el, 'text').textContent : kids(kid(el, 'txBody'), 'p').map(paragraphText).join(' '));
  async function commentsOf(env, notes) {
    const ctx = env.ctx;
    const entries = [];
    for (const rel of env.slideRels.list) {
      if ((rel.type !== 'comments' && rel.type !== 'modernComment') || !rel.target) continue;
      const doc = await ctx.pkg.xml(rel.target);
      const authors = await commentAuthorsOf(ctx);
      const lineOf = (el, indent) => {
        const written = localAttr(el, 'dt') || localAttr(el, 'created') || '';
        const date = /^\d{4}-\d\d-\d\d/.test(written) ? written.slice(0, 10) : '';
        const name = oneLine(authors.get(attr(el, 'authorId')) || '') || I18n.t('pptx.import.commentAnonymous');
        return indent + name + (date ? ' (' + date + ')' : '') + ' : ' + commentText(el);
      };
      // Les anciens fichiers (PowerPoint 2013 à 2019) rangent une réponse à la suite, comme un commentaire de plus qui nomme celui qu'elle suit (`p15:parentCm`, par auteur et numéro) : elle se range sous lui, et
      // une réponse à une réponse sous le commentaire de tête. Un parent introuvable laisse la réponse en commentaire de tête, sans rien perdre. Les modernes portent leurs réponses dans le commentaire.
      const all = descendants(doc && doc.documentElement, 'cm');
      const keyOf = el => attr(el, 'authorId') + ':' + attr(el, 'idx');
      const parentOf = (el) => {
        const link = descendants(el, 'parentCm')[0];
        return link ? attr(link, 'authorId') + ':' + attr(link, 'idx') : '';
      };
      const byKey = new Map(all.filter(cm => cm.localName === 'cm' && attr(cm, 'idx') !== null).map(cm => [keyOf(cm), cm]));
      const order = new Map(all.map((cm, rank) => [cm, rank]));
      // Un fichier abîmé peut faire se citer des commentaires en rond (A répond à B, B répond à A, ou à lui-même) : le premier du rond, dans l'ordre du fichier, devient le commentaire de tête des autres.
      const rootOf = (cm) => {
        const seen = [];
        let at = cm;
        while (parentOf(at) && byKey.has(parentOf(at)) && !seen.includes(at)) { seen.push(at); at = byKey.get(parentOf(at)); }
        if (!seen.includes(at)) return at;
        return seen.slice(seen.indexOf(at)).reduce((first, other) => (order.get(other) < order.get(first) ? other : first));
      };
      const tops = all.filter(cm => rootOf(cm) === cm);
      tops.forEach((cm) => {
        const answers = all.filter(other => other !== cm && rootOf(other) === cm);
        const modern = descendants(cm, 'reply');
        entries.push([lineOf(cm, '')].concat(answers.concat(modern).map(reply => lineOf(reply, '    ↳ '))));
      });
    }
    if (!entries.length) return { text: notes, left: 0 };
    let text = notes;
    let left = 0;
    entries.forEach((lines) => {
      const block = lines.join('\n');
      const head = text === notes ? (notes ? notes + '\n\n' : '') + I18n.t('pptx.import.commentsHeading') + '\n' : text + '\n';
      if (head.length + block.length <= SlideProps.NOTES_MAX) text = head + block;
      else left += 1;
    });
    return { text, left };
  }
  // La transition : { transition, from, dur } d'après `p:transition` (dans le contenu de remplacement `mc:AlternateContent` quand le fichier la dit avec la durée précise de PowerPoint 2010).
  function transitionOf(root, report) {
    const all = descendants(root, 'transition').filter(el => el.parentNode === root || (el.parentNode && /^(Choice|Fallback)$/.test(el.parentNode.localName)));
    const el = all.find(node => node.parentNode.localName === 'Choice') || all[0];
    if (!el) return {};
    // Le passage seul à la suivante (`advTm`, en millisecondes) se dit avec ou sans effet.
    const timing = localAttr(el, 'advTm');
    const advance = timing === null || timing === '' ? {} : { advance: Number(timing) };
    // « advClick="0" » : la diapositive ne passe que par le temps, le clic ne la fait pas passer. Le diaporama de l'éditeur la fait aussi passer au clic : le rapport le dit.
    if (/^(0|false)$/.test(localAttr(el, 'advClick') || '')) report.advanceClick += 1;
    const effect = kids(el).find(node => !/^(sndAc|extLst)$/.test(node.localName));
    if (!effect) return advance;
    const name = effect.localName;
    // Le « cut » est un changement sans effet - ce que le diaporama fait sans transition - et ne perd rien ; son passage « par le noir » est un fondu approché.
    if (name === 'cut' && !/^(1|true)$/.test(attr(effect, 'thruBlk') || '')) return advance;
    let kind = TRANSITIONS[name];
    if (!kind) { kind = 'fade'; report.transitions += 1; noteTo(report, 'transitions', name); }
    const written = localAttr(el, 'dur');
    const ms = written === null || written === '' ? NaN : Number(written);
    const dur = Number.isFinite(ms) ? ms : (SPEED_MS[attr(el, 'spd')] || SPEED_MS.med);
    let from = FROM_SIDE[attr(effect, 'dir')] || 'r';
    if (kind === 'split') from = SPLIT_FROM[(attr(effect, 'orient') || 'horz') + '/' + (attr(effect, 'dir') || 'out')] || 'b';
    else if (kind === 'blinds') from = attr(effect, 'dir') === 'vert' ? 'b' : 'r';
    return Object.assign({ transition: kind, from, dur }, advance);
  }

  // --- Le masque et la mise en page ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  async function loadMaster(path, ctx) {
    if (ctx.masters.has(path)) return ctx.masters.get(path);
    const doc = await ctx.pkg.xml(path);
    const root = doc ? doc.documentElement : null;
    const rels = await ctx.pkg.rels(path);
    const themeRel = rels.ofType('theme')[0];
    const tree = at(root, 'cSld/spTree');
    const deco = { n: 0, kinds: {}, biggest: 0 };
    countTree(tree, deco);
    const master = {
      path, root, rels, theme: readTheme(themeRel && themeRel.target ? await ctx.pkg.xml(themeRel.target) : null), clrMap: clrMapOf(kid(root, 'clrMap'), CLR_MAP_DEFAULT),
      txStyles: { title: at(root, 'txStyles/titleStyle'), body: at(root, 'txStyles/bodyStyle'), other: at(root, 'txStyles/otherStyle') },
      placeholders: kids(tree, 'sp').filter(placeholderOf), decorations: deco.n, kinds: deco.kinds, biggest: deco.biggest,
    };
    ctx.masters.set(path, master);
    return master;
  }
  async function loadLayout(path, ctx) {
    if (ctx.layouts.has(path)) return ctx.layouts.get(path);
    const doc = await ctx.pkg.xml(path);
    const root = doc ? doc.documentElement : null;
    const rels = await ctx.pkg.rels(path);
    const masterRel = rels.ofType('slideMaster')[0];
    const master = await loadMaster(masterRel && masterRel.target ? masterRel.target : '', ctx);
    const tree = at(root, 'cSld/spTree');
    const deco = { n: 0, kinds: {}, biggest: 0 };
    countTree(tree, deco);
    const layout = {
      path, root, rels, master, clrOverride: at(root, 'clrMapOvr/overrideClrMapping'),
      placeholders: kids(tree, 'sp').filter(placeholderOf), decorations: deco.n, kinds: deco.kinds, biggest: deco.biggest, showMaster: attr(root, 'showMasterSp') !== '0',
    };
    ctx.layouts.set(path, layout);
    return layout;
  }

  // Le décor d'un masque ou d'une mise en page : ses objets qui ne sont pas des espaces réservés (bandeaux, logo, cartes, textes) sont recopiés DERRIÈRE le texte de chaque diapositive qui les montre, du masque à la mise en page :
  // sans eux une diapositive perd son allure, et un texte clair sur un bandeau devient illisible. Ce que le décor a de non repris (tableaux, graphiques, trop d'objets, images trop lourdes) est compté une seule fois, pas une
  // fois par diapositive.
  // Le détail du rapport dit de quel masque ou de quelle mise en page vient une perte du décor (`where.holder`) : « Masque », ou « Mise en page « Titre et contenu » ».
  function holderLabel(holder) {
    if (!holder.label) {
      const name = holder.master ? String(attr(at(holder.root, 'cSld'), 'name') || '') : String((holder.theme && holder.theme.name) || '');
      const shown = name.replace(/\s+/g, ' ').trim().slice(0, 60);
      holder.label = I18n.t(holder.master ? 'importReport.layout' : 'importReport.master', { name: shown || '?' });
    }
    return holder.label;
  }
  async function decorFrames(holder, env, out) {
    const ctx = env.ctx;
    const tree = at(holder.root, 'cSld/spTree');
    if (!tree) return;
    const first = !ctx.counted.has(holder.path);
    ctx.counted.add(holder.path);
    const seen = ctx.holderUse.get(holder.path);
    if (seen) { seen.uses += 1; seen.slides.push(ctx.slideNumber); } else ctx.holderUse.set(holder.path, { holder, uses: 1, slides: [ctx.slideNumber] });
    const where = whereOf(ctx);
    where.holder = holderLabel(holder);
    where.object = '';
    try {
      if (holder.decorations > MAX_DECOR_OBJECTS) {
        if (first) ctx.report.masterObjects += holder.decorations;
        return;
      }
      const saved = ctx.report;
      const scratch = blankReport(first ? saved : null, first ? where : null);
      ctx.report = scratch;
      try {
        await walkTree(tree, Object.assign({}, env, { slideRels: holder.rels, decor: 'behind' }), [], 0, out);
      } finally {
        ctx.report = saved;
      }
      // Le décor lu une première fois est versé au vrai rapport, objet par objet : le détail dit lequel a perdu quoi.
      if (first) scratch.trail.forEach(([key, delta, object]) => { where.object = object; saved[key] += delta; });
      where.object = '';
    } finally {
      where.holder = '';
      where.object = '';
    }
  }
  // Le décor de chaque masque et mise en page qu'une diapositive a montré, pour le détail du rapport : ses objets par sorte, le plus gros groupe, le poids de ses images, le nombre de diapositives qui le recopient, et si
  // l'import l'a sauté (plus de MAX_DECOR_OBJECTS objets). Les décors lourds sont aussi NOMMÉS dans la ligne « objets du masque » du rapport.
  function decorStats(ctx) {
    const out = [];
    ctx.holderUse.forEach(({ holder, uses, slides }) => {
      const graphic = holder.kinds.graphic || 0;
      if (!holder.decorations && !graphic) return;
      const images = new Set();
      descendants(at(holder.root, 'cSld/spTree'), 'blip').forEach((blip) => {
        const rel = holder.rels.byId.get(relAttr(blip, 'embed'));
        if (rel && rel.target && ctx.pkg.has(rel.target)) images.add(rel.target);
      });
      let imageBytes = 0;
      images.forEach((path) => { imageBytes += ctx.pkg.sizeOf(path); });
      const skipped = holder.decorations > MAX_DECOR_OBJECTS;
      const entry = { label: holderLabel(holder), layout: !!holder.master, objects: holder.decorations, kinds: Object.assign({}, holder.kinds), biggest: holder.biggest, images: images.size, imageBytes, uses, skipped };
      entry.summary = decorSummary(entry);
      entry.debug = decorDebug(holder, ctx, slides);   // DÉBOGAGE TEMPORAIRE
      out.push(entry);
      if (skipped) noteTo(ctx.realReport, 'masterObjects', entry.label, entry.objects, entry.summary);
    });
    return out;
  }
  const DECOR_KINDS = ['free', 'shape', 'pic', 'line', 'text', 'graphic'];
  const megabytes = bytes => (Math.ceil(bytes / 104857.6) / 10).toLocaleString(I18n.getLang());
  function decorSummary(entry) {
    const parts = DECOR_KINDS.filter(kind => entry.kinds[kind]).map(kind => I18n.t('importReport.kind.' + kind, { n: entry.kinds[kind] }));
    const list = [parts.join(', ')];
    if (entry.biggest > 1) list.push(I18n.t('importReport.biggestGroup', { n: entry.biggest }));
    if (entry.imageBytes) list.push(I18n.t('importReport.decorImages', { n: entry.images, size: megabytes(entry.imageBytes) }));
    list.push(I18n.t('importReport.usedBy', { n: entry.uses }));
    return list.filter(Boolean).join(' ; ');
  }

  // --- DÉBOGAGE TEMPORAIRE (23/11 : le fichier n'est pas déposé, son compte rendu porte les mesures) -----------------------------------------------------------------------------------------
  // À RETIRER avec le reste du débogage : ce bloc, les appels `probe(` (tableObject, diagramObject, shapeObject), `ctx.probes`, `stats.probes` et les lignes « probes » de js/main-import.js `pptxReportText`. Ce que l'import
  // a mesuré et décidé pour un tableau (sa boîte du fichier, sa hauteur dans l'éditeur, la page), pour le texte de chaque forme d'un schéma (la couleur du texte et celle du fond, pour trouver un texte invisible) et
  // pour les textes des diapositives de PROBE_SLIDES (la boîte du fichier, celle du cadre, l'ancrage, l'ajustement, les marges, la première ligne).
  const PROBE_SLIDES = [8, 26, 28, 34, 41, 42, 63];
  const MAX_PROBES = 160;
  function probe(ctx, line) { if (ctx.probes && ctx.probes.length < MAX_PROBES) ctx.probes.push(line); }
  const probeRound = value => Math.round(value * 10) / 10;
  function probeDiagram(ctx, name, frames) {
    const rows = [];
    frames.forEach((html) => {
      if (typeof html !== 'string') return;
      const el = new DOMParser().parseFromString('<body>' + html + '</body>', 'text/html').querySelector('.pp-free-frame');
      if (!el || !el.textContent.trim()) return;
      const colors = Array.from(new Set(Array.from(el.querySelectorAll('[style*="color"]')).map(node => node.style.color || '?')));
      rows.push('    fill=' + (el.getAttribute('data-ff-fill') || '-') + ' shape=' + (el.getAttribute('data-ff-shape') || 'text') + ' colors=' + (colors.join('|') || 'none') + ' text="' + el.textContent.trim().replace(/\s+/g, ' ').slice(0, 36) + '"');
    });
    probe(ctx, 'diagram "' + name + '" slide ' + ctx.slideNumber + ' : ' + rows.length + ' shapes with text');
    rows.slice(0, 14).forEach(row => probe(ctx, row));
  }
  // Le XML des deux premières formes à texte d'un schéma des diapositives suivies : leur fond et leur trait (`spPr`), leur style et leur premier paragraphe, de quoi lire d'où vient la couleur d'un texte.
  function probeDiagramXml(ctx, shapes) {
    const plain = el => new XMLSerializer().serializeToString(el).replace(/\s+xmlns(:\w+)?="[^"]*"/g, '').replace(/\s+/g, ' ');
    shapes.filter(shape => shape.localName === 'sp' && descendants(shape, 't').some(t => t.textContent.trim())).slice(0, 2).forEach((shape, i) => {
      [['spPr', kid(shape, 'spPr')], ['style', kid(shape, 'style')], ['p', kid(kid(shape, 'txBody'), 'p')]].forEach(([name, el]) => { if (el) probe(ctx, '    xml' + i + ' ' + name + ' ' + plain(el).slice(0, 900)); });
    });
  }
  function probeText(ctx, sp, bodies, txBody, box, frame, anchor, shape) {
    const fit = kid(bodies[bodies.length - 1], ['spAutoFit', 'normAutofit', 'noAutofit']);
    const first = kids(txBody, 'p')[0];
    const pPr = first ? kid(first, 'pPr') : null;
    const inset = (name, fallback) => probeRound(bodyNum(bodies, name, fallback) / EMU_PER_PT);
    const ph = placeholderOf(sp);
    probe(ctx, 'text "' + objectNameOf(sp) + '" slide ' + ctx.slideNumber + (ph ? ' ph=' + ph.type + '/' + ph.idx : '') + ' file=(' + [box.x, box.y, box.w, box.h].map(probeRound).join(',') + ') frame=(' + [frame.x, frame.y, frame.w, frame.h].map(probeRound).join(',')
      + ') anchor=' + anchor + ' wrap=' + (bodyAttr(bodies, 'wrap') || '-') + ' fit=' + (fit ? fit.localName + (attr(fit, 'fontScale') ? ' fontScale=' + attr(fit, 'fontScale') : '') + (attr(fit, 'lnSpcReduction') ? ' lnSpcReduction=' + attr(fit, 'lnSpcReduction') : '') : '-')
      + ' ins=' + [inset('lIns', 91440), inset('tIns', 45720), inset('rIns', 91440), inset('bIns', 45720)].join('/') + ' scale=' + probeRound(shape.scale) + ' vert=' + (frame.vert || '-') + ' first="' + (first ? paragraphText(first).slice(0, 30) : '') + '"'
      + (pPr ? ' lvl=' + (attr(pPr, 'lvl') || 0) + ' marL=' + (attr(pPr, 'marL') || '-') + ' indent=' + (attr(pPr, 'indent') || '-') : '')
      + (ctx.lastFit ? ' measured=' + probeRound(ctx.lastFit.natural) + ' room=' + probeRound(ctx.lastFit.room) + ' cap=' + probeRound(ctx.lastFit.cap) + ' fitScale=' + probeRound(ctx.lastFit.scale) : '') + ' chars=' + kids(txBody, 'p').map(paragraphText).join('').length + ' paras=' + kids(txBody, 'p').length);
  }
  // --- DÉBOGAGE TEMPORAIRE (11/11 : « améliore le code pour avoir plus de debug, on fera sauter au moment de le sortir ») ------------------------------------------------------------------------------
  // À RETIRER avant la sortie : ce bloc, `decorDebug` dans `decorStats`, `holderUse[].slides`, `ctx.pageEmu`, les lignes « DÉBOGAGE » du texte copié (js/main-import.js `pptxReportText`) et `importReport.debug`.
  // Ce que le décor d'un masque ou d'une mise en page a de concret, pour décider quoi en faire : le fichier, les diapositives qui le montrent, la boîte de chaque groupe (en % de la page), les images, les couleurs
  // des formes, les points de tracé, les formes minuscules, et une CARTE de la page (où sont les formes). Tout vient de l'XML du décor, lu une fois par porteur.
  const DEBUG_MAP = { cols: 48, rows: 10 };
  function decorDebug(holder, ctx, slides) {
    const tree = at(holder.root, 'cSld/spTree');
    const page = ctx.pageEmu || { w: 12192000, h: 6858000 };
    const leaves = [];
    const walk = (node, groups, top) => {
      kids(node).forEach((child) => {
        const name = child.localName;
        if (/^(sp|pic|cxnSp)$/.test(name)) {
          if (name === 'sp' && placeholderOf(child)) return;
          const xf = xfrmOf(kid(child, 'spPr'));
          leaves.push({ node: child, kind: decorKind(child), top, box: xf ? place({ x: xf.x, y: xf.y, w: xf.w, h: xf.h, rot: 0, flipH: false, flipV: false }, groups) : null });
        } else if (name === 'grpSp') {
          const xf = xfrmOf(kid(child, 'grpSpPr'));
          walk(child, xf ? [xf].concat(groups) : groups, top || child);
        }
      });
    };
    walk(tree, [], null);
    const pct = (value, total) => Math.round(value / total * 100);
    const boxOf = (list) => {
      const boxes = list.map(leaf => leaf.box).filter(Boolean);
      if (!boxes.length) return null;
      const x1 = Math.min(...boxes.map(b => b.x));
      const y1 = Math.min(...boxes.map(b => b.y));
      const x2 = Math.max(...boxes.map(b => b.x + b.w));
      const y2 = Math.max(...boxes.map(b => b.y + b.h));
      return { x: pct(x1, page.w), y: pct(y1, page.h), w: pct(x2 - x1, page.w), h: pct(y2 - y1, page.h) };
    };
    const groups = new Map();
    leaves.forEach((leaf) => { if (leaf.top) { if (!groups.has(leaf.top)) groups.set(leaf.top, []); groups.get(leaf.top).push(leaf); } });
    const loose = leaves.filter(leaf => !leaf.top && leaf.kind !== 'pic');
    const colors = new Map();
    let points = 0;
    let mostPoints = 0;
    let tiny = 0;
    leaves.forEach((leaf) => {
      if (leaf.kind === 'pic') return;
      const fill = kid(kid(leaf.node, 'spPr'), ['solidFill', 'gradFill', 'blipFill', 'pattFill', 'noFill']);
      const color = !fill ? '-' : fill.localName === 'solidFill' ? (attr(kid(fill, ['srgbClr', 'schemeClr']), 'val') || '?') : fill.localName.replace('Fill', '');
      colors.set(color, (colors.get(color) || 0) + 1);
      const here = descendants(leaf.node, 'pt').length;
      points += here;
      mostPoints = Math.max(mostPoints, here);
      if (leaf.box && leaf.box.w < page.w / 100 && leaf.box.h < page.h / 100) tiny += 1;
    });
    const cells = Array.from({ length: DEBUG_MAP.rows }, () => new Array(DEBUG_MAP.cols).fill(0));
    let outside = 0;
    leaves.forEach((leaf) => {
      if (!leaf.box) return;
      const col = Math.floor((leaf.box.x + leaf.box.w / 2) / page.w * DEBUG_MAP.cols);
      const row = Math.floor((leaf.box.y + leaf.box.h / 2) / page.h * DEBUG_MAP.rows);
      if (col < 0 || col >= DEBUG_MAP.cols || row < 0 || row >= DEBUG_MAP.rows) outside += 1; else cells[row][col] += 1;
    });
    const glyph = n => (n === 0 ? ' ' : n === 1 ? '.' : n < 4 ? ':' : n < 10 ? '*' : '#');
    return {
      file: String(holder.path || '').split('/').pop(),
      slides: (slides || []).slice(0, 60),
      groups: Array.from(groups, ([node, list]) => Object.assign({ name: objectNameOf(node), shapes: list.length }, boxOf(list))).sort((a, b) => b.shapes - a.shapes).slice(0, 6),
      loose: loose.length ? Object.assign({ shapes: loose.length }, boxOf(loose)) : null,
      pictures: leaves.filter(leaf => leaf.kind === 'pic').slice(0, 6).map(leaf => Object.assign({ name: objectNameOf(leaf.node) }, boxOf([leaf]))),
      colors: Array.from(colors).sort((a, b) => b[1] - a[1]).slice(0, 6),
      points, mostPoints, tiny, outside,
      map: cells.map(row => '|' + row.map(glyph).join('') + '|'),
    };
  }

  // --- Une diapositive -----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  async function slideHtml(path, ctx, pageBox) {
    ctx.slideNumber = ctx.slideNumbers.get(path) || 0;
    const where = whereOf(ctx);
    where.slide = ctx.slideNumber;
    where.holder = '';
    where.object = '';
    const doc = await ctx.pkg.xml(path);
    if (!doc) throw fail('unreadable', 'Une diapositive est illisible.');
    const root = doc.documentElement;
    const slideRels = await ctx.pkg.rels(path);
    const layoutRel = slideRels.ofType('slideLayout')[0];
    const layout = await loadLayout(layoutRel && layoutRel.target ? layoutRel.target : '', ctx);
    const master = layout.master;
    // Le thème du fichier est celui du masque de sa première diapositive : il devient le thème de la présentation (fromBuffer).
    if (!ctx.themeKnown) { ctx.themeKnown = true; ctx.theme = themeOf(master); }
    const override = at(root, 'clrMapOvr/overrideClrMapping');
    const env = {
      ctx, theme: master.theme, layout, master, slideRels, bgRgb: [255, 255, 255], page: pageBox,
      clrMap: clrMapOf(override, clrMapOf(layout.clrOverride, master.clrMap)),
    };
    env.animations = timingOf(root);

    const background = await backgroundOf(env, [{ root, rels: slideRels }, { root: layout.root, rels: layout.rels }, { root: master.root, rels: master.rels }]);
    if (background.rgb) env.bgRgb = background.rgb;
    else if (background.picture) env.bgRgb = (await averageColor(ctx, background.picture)) || env.bgRgb;
    const frames = [];
    const picture = background.picture ? await copiedImage(env, await stretchedTo(ctx, background.picture, pageBox.w / pageBox.h), 'images') : null;
    if (picture) frames.push(pictureFrame({ x: 0, y: 0, w: pageBox.w, h: pageBox.h, rot: 0 }, picture, '', 1, 'behind'));
    // Le décor du masque puis celui de la mise en page, sous le texte de la diapositive (sauf « Masquer les graphiques d'arrière-plan »).
    if (attr(root, 'showMasterSp') !== '0') {
      if (layout.showMaster) await decorFrames(master, env, frames);
      await decorFrames(layout, env, frames);
    }
    await walkTree(at(root, 'cSld/spTree'), env, [], 0, frames);
    where.object = '';
    settleAnimations(frames, env.animations, ctx.report);
    const bgHex = background.rgb ? toHex(background.rgb) : '';
    const spoken = await notesOf(env);
    // Une diapositive qui ouvre une section de PowerPoint (`p14:sectionLst`) en porte le nom : c'est une vraie section de l'éditeur (js/slide-props.js), plus une ligne dans les notes.
    const section = (ctx.sectionHeads && ctx.sectionHeads.get(path)) || '';
    const noted = await commentsOf(env, spoken);
    ctx.report.comments += noted.left;
    // Le fond du thème est celui de la page sous chaque diapositive qui n'écrit pas le sien : une diapositive qui montre ce fond ne l'écrit pas (elle suit le thème, texte et page changent ensemble), une autre l'écrit,
    // le blanc d'une diapositive d'un fichier au thème sombre aussi.
    const paper = ctx.theme ? ctx.theme.colors.bg.slice(1) : 'ffffff';
    const shown = bgHex || 'ffffff';
    const props = Object.assign({ bg: shown === paper ? '' : '#' + shown, notes: noted.text, hidden: attr(root, 'show') === '0', section }, transitionOf(root, ctx.report));
    return { props, frames: frames.join(''), tail: '<p></p>' };
  }

  // --- Le fichier ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  // Les genres du rapport, dans l'ordre où la fenêtre les dit : d'abord ce qui n'arrive pas ou arrive remplacé, puis ce que le fichier demande et que l'éditeur ne sait pas encore faire, famille par famille (le texte, les puces,
  // les formes et les traits, les images, les tableaux, les diapositives, le fichier), enfin les limites (objets du masque, diapositives en trop, objets illisibles).
  const REPORT_KEYS = ['animations', 'charts', 'chartTables', 'chartColors', 'diagrams', 'tables', 'shrunk', 'embedded', 'media', 'ink', 'freeDrawings', 'equations', 'comments', 'images', 'shapes', 'gradients', 'transitions', 'advanceClick', 'slideLinks',
    'tabs', 'vertical',
    'textEffects', 'textGradient', 'underlines', 'fonts',
    'bulletChars', 'bulletImages',
    'dashes', 'shadows', 'effects', 'relief', 'patterns', 'shapePictures', 'hiddenObjects',
    'imageShapes', 'imageAdjust', 'imageFrames', 'objectLinks', 'altTexts',
    'cellFills',
    'slidePatterns', 'sections',
    'masterObjects', 'slidesCut', 'unreadable'];
  // La page de l'éditeur pour des diapositives de `cx` sur `cy` EMU : le format libre (côté court d'abord, au dixième de millimètre, borné) et le sens ; `k` rapporte le fichier à cette page (1, sauf si la page
  // du fichier dépasse la plus grande que l'éditeur accepte).
  function pageFor(cx, cy) {
    const orientation = cx >= cy ? PageLayout.LANDSCAPE : PageLayout.PORTRAIT;
    const short = Math.min(cx, cy) / EMU_PER_MM;
    const long = Math.max(cx, cy) / EMU_PER_MM;
    // Une page plus grande que l'éditeur n'en accepte garde ses proportions : c'est son grand côté qui est ramené au plus grand, l'autre le suit (un côté borné seul en ferait un carré).
    const shrink = Math.min(1, PageLayout.CUSTOM_MAX_MM / long);
    const tenth = mm => String(Math.round(clamp(mm * shrink, PageLayout.CUSTOM_MIN_MM, PageLayout.CUSTOM_MAX_MM) * 10) / 10);
    const format = PageLayout.normalizeFormat(tenth(short) + 'x' + tenth(long));
    const mm = PageLayout.pageSizeMmFor(orientation, format);
    const pt = PageLayout.pageSizePtFor(orientation, format);
    const k = Math.min(mm.width / (orientation === PageLayout.LANDSCAPE ? long : short), mm.height / (orientation === PageLayout.LANDSCAPE ? short : long));
    return { orientation, format, k: Math.abs(k - 1) < 0.002 ? 1 : k, widthPt: pt.width, heightPt: pt.height };
  }
  const PAGE_BREAK = '<div class="page-break-marker"></div>';
  // Le résultat d'un import. `slideTexts` : le texte de chaque diapositive, que js/import-placing.js pose une à une en les libérant (un gros fichier ne se réunit jamais en un seul texte) ; `html` : le texte
  // entier, réuni À LA DEMANDE (un petit fichier, les essais) - il n'a plus rien à rendre une fois les diapositives posées. Construit HORS de `fromBuffer` : un accesseur écrit dans la fonction qui a lu le
  // fichier garderait en vie tout son contexte - le paquet dézippé, les 450 documents XML de ses diapositives, le cache de toutes les images - aussi longtemps que le résultat existe (V8 partage un seul
  // contexte entre les fonctions d'une même portée) : 110 000 nœuds et 85 Mo retenus pendant la mise en place et pendant que la personne lit le rapport.
  function importResult(texts, page, report, stats) {
    const result = {
      get html() { return texts.join(PAGE_BREAK); },
      slideTexts: texts, page, slideCount: texts.length, report,
    };
    // Les mesures ne sont pas énumérables : la durée de la lecture change à chaque fois, et un essai qui compare le résultat d'un même fichier (JSON.stringify : dev-tests/ooxml-import-recorder.js) ne doit pas la voir.
    Object.defineProperty(result, 'stats', { value: stats });
    return result;
  }
  // Le texte d'une présentation d'après le contenu d'un fichier .pptx : { html, slideTexts, page: { orientation, format, theme }, slideCount, report, stats } ; `theme` : celui du fichier (themeOf), absent sans thème lisible.
  // `report` : une ligne par genre non repris, { key, n } et, quand le fichier dit où, `places` (les diapositives, puis les masques et mises en page, chacun avec son compte), `objects` (les noms des objets de PowerPoint),
  // `labels` (ce que l'import nomme : polices, formats d'image, effets d'animation, formes...) et ce qui dépasse leur borne (`moreObjects`, `moreLabels`) : le détail de la fenêtre du compte rendu (js/import-report.js).
  // `stats` : les mesures du fichier (poids, diapositives, objets, images, décor de chaque masque et mise en page, durée de la lecture), pour le texte que la fenêtre copie.
  async function fromBuffer(buffer, options) {
    const startedAt = performance.now();
    if (!buffer || buffer.byteLength > MAX_FILE_BYTES) throw fail('tooBig', 'Ce fichier est trop gros pour être importé.', { size: buffer ? buffer.byteLength : 0, max: MAX_FILE_BYTES });
    const pkg = await openPackage(buffer);
    const rootRels = await pkg.xml('_rels/.rels');
    const office = rootRels ? descendants(rootRels.documentElement, 'Relationship').find(el => /officeDocument$/.test(attr(el, 'Type') || '')) : null;
    const presentationPath = (office && resolvePath('', attr(office, 'Target'))) || 'ppt/presentation.xml';
    const doc = await pkg.xml(presentationPath);
    if (!doc || doc.documentElement.localName !== 'presentation') throw fail('unreadable', 'Ce fichier n’est pas une présentation PowerPoint.');
    const presentation = doc.documentElement;
    const presentationRels = await pkg.rels(presentationPath);
    const paths = kids(kid(presentation, 'sldIdLst'), 'sldId').map(el => presentationRels.byId.get(relAttr(el, 'id'))).filter(rel => rel && rel.target && pkg.has(rel.target)).map(rel => rel.target);
    if (!paths.length) throw fail('empty', 'Cette présentation n’a aucune diapositive.');
    const size = kid(presentation, 'sldSz');
    const pageEmu = { w: Math.max(numAttr(size, 'cx', 12192000), 1), h: Math.max(numAttr(size, 'cy', 6858000), 1) };
    const page = pageFor(pageEmu.w, pageEmu.h);
    const report = recordingReport();
    // Les sections de la bande des diapositives (`p14:sectionLst`) : le nom de chacune devient celui de la section que sa première diapositive ouvre (slideHtml ; SlideProps.SECTION_MAX caractères au plus) ;
    // celle qui n'a aucune diapositive reprise est comptée.
    const idPaths = new Map(kids(kid(presentation, 'sldIdLst'), 'sldId').map(el => [attr(el, 'id'), (presentationRels.byId.get(relAttr(el, 'id')) || {}).target]));
    const sectionHeads = new Map();
    descendants(presentation, 'sectionLst').forEach((list) => {
      kids(list, 'section').forEach((section) => {
        const first = kids(kid(section, 'sldIdLst'), 'sldId').map(el => idPaths.get(attr(el, 'id'))).find(path => path && paths.includes(path));
        const name = oneLine(attr(section, 'name') || '');
        if (first && name && !sectionHeads.has(first)) sectionHeads.set(first, name);
        else report.sections += 1;
      });
    });
    // Un fichier que l'export de l'éditeur a écrit (`docProps/app.xml`, « Grist Factory », ou une balise `Application` vide : en marque blanche l'export ne signe rien, consigne 122 de GFS) garde ses cadres où il les a mis :
    // la hauteur du texte n'y est pas corrigée (firstLineShift), sans quoi chaque aller-retour l'abaisserait d'un cran de plus. Un fichier repris et réenregistré par PowerPoint n'a plus cette marque : son texte est celui que PowerPoint dessine.
    const appProps = await pkg.xml('docProps/app.xml');
    const application = appProps ? descendants(appProps.documentElement, 'Application')[0] : null;
    const writtenBy = application ? (application.textContent || '') : '';
    const ctx = {
      ownExport: /^\s*Grist Factory\s*$/i.test(writtenBy) || (!!application && writtenBy.trim() === ''),
      pkg, k: page.k, pageEmu, charts: [], probes: [], report, realReport: report, images: new Map(), imageBytes: 0, decorBytes: 0, prepared: new Map(), skipped: new Set(), objects: 0, masters: new Map(), layouts: new Map(), counted: new Set(), holderUse: new Map(),
      defaultText: kid(presentation, 'defaultTextStyle'), presentationRels, pace: pacer(), embedded: 0, heavy: buffer.byteLength >= HEAVY_FILE_BYTES,
    };
    const onProgress = options && typeof options.onProgress === 'function' ? options.onProgress : null;
    // `shouldStop()` : vrai quand la personne a annulé l'import (js/main-import.js) ; la lecture s'arrête entre deux diapositives, et rien n'a changé.
    const shouldStop = options && typeof options.shouldStop === 'function' ? options.shouldStop : null;
    if (paths.length > MAX_SLIDES) {
      report.slidesCut = paths.length - MAX_SLIDES;
      paths.length = MAX_SLIDES;
      sectionHeads.forEach((name, path) => { if (!paths.includes(path)) { sectionHeads.delete(path); report.sections += 1; } });
    }
    ctx.sectionHeads = sectionHeads;
    // Les liens vers une autre diapositive : le rang de chaque diapositive, et celles que vise un lien (elles portent leur signet).
    ctx.slideNumbers = new Map(paths.map((path, i) => [path, i + 1]));
    ctx.slideCount = paths.length;
    ctx.linkedSlides = new Set();
    ctx.slideNumber = 0;
    const slides = [];
    // Les polices de l'éditeur sont prêtes avant qu'un texte soit mesuré : Roboto ne se charge qu'au premier texte qui s'en sert, et un document vide n'en a aucun (css/roboto-fonts.css).
    if (document.fonts && document.fonts.load) {
      await Promise.all(ROBOTO_FACES.map(face => document.fonts.load(face).catch(() => null)));
    }
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    try {
      for (let i = 0; i < paths.length; i++) {
        if (shouldStop && shouldStop()) throw fail('cancelled', 'Import annulé.');
        await ctx.pace();
        try {
          slides.push(await slideHtml(paths[i], ctx, { w: page.widthPt, h: page.heightPt }));
        } catch (e) {
          report.unreadable += 1;
          slides.push({ props: {}, frames: '', tail: '<p></p>' });
        }
        if (onProgress) { try { onProgress({ done: i + 1, total: paths.length }); } catch (e) { /* l'affichage de l'avancement ne fait jamais échouer l'import */ } }
      }
    } finally {
      if (ctx.host) ctx.host.remove();
      if (ctx.pageScale) ctx.pageScale.close();
    }
    // Une diapositive après l'autre, et sa version « morceaux » libérée aussitôt : les textes de tout un gros fichier ne coexistent pas deux fois en mémoire.
    const texts = new Array(slides.length);
    for (let i = 0; i < slides.length; i++) {
      const slide = slides[i];
      // Le signet d'une diapositive que vise un lien d'une autre (ou d'elle-même), dans son repère.
      const anchor = ctx.linkedSlides.has(i + 1) ? { anchorId: slideAnchorId(i + 1), anchorName: I18n.t('pptx.import.slideAnchor', { n: i + 1 }) } : {};
      texts[i] = SlideProps.html(Object.assign({}, slide.props, anchor)) + slide.frames + slide.tail;
      slides[i] = null;
    }
    // Le thème du fichier (couleurs, polices, fond) devient celui de la présentation : il se change d'un coup (« Thème… » du menu Page). Les couleurs d'un texte qui sont celles du thème le suivent ; une police posée
    // sur une série de caractères reste celle du fichier. Un fichier sans thème lisible n'en a pas (la présentation d'avant).
    const stats = {
      fileBytes: buffer.byteLength, slides: texts.length, objects: ctx.objects, heavy: ctx.heavy, images: Array.from(ctx.images.values()).filter(Boolean).length, imageBytes: ctx.imageBytes, decorBytes: ctx.decorBytes,
      holders: decorStats(ctx), charts: ctx.charts, probes: ctx.probes, ms: Math.round(performance.now() - startedAt),
    };
    const said = REPORT_KEYS.filter(key => report[key] > 0);
    const imported = { orientation: page.orientation, format: page.format };
    if (ctx.theme) imported.theme = ctx.theme;
    return importResult(texts, imported, said.map(key => Object.assign({ key, n: report[key] }, report.detailOf(key))), stats);
  }
  async function fromFile(file, options) {
    if (!file || file.size > MAX_FILE_BYTES) throw fail('tooBig', 'Ce fichier est trop gros pour être importé.', { size: file ? file.size : 0, max: MAX_FILE_BYTES });
    let buffer;
    try {
      buffer = await file.arrayBuffer();
    } catch (e) {
      throw fail('unreadable', 'Ce fichier n’a pas pu être lu.', { cause: e });
    }
    return fromBuffer(buffer, options);
  }

  return { fromFile, fromBuffer, MAX_FILE_BYTES, MAX_UNPACKED_BYTES, MAX_SLIDES, MAX_DECOR_OBJECTS, HEAVY_FILE_BYTES, REPORT_KEYS };
})();
