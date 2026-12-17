// Import Word : un fichier .docx devient le HTML d'un NOUVEAU document, sans nom et pas encore enregistré (js/main.js:onImportDocx, ligne « Importer un Word… » du menu « + »), sur le
// modèle de l'import PowerPoint (js/pptx-import.js). Le but : reprendre tous les éléments qui correspondent à une fonction déjà développée, dire à la personne, à la fin, ce qui n'a pas pu
// être pris, et rester au plus près du Word, mise en page d'origine respectée.
//
// Le fichier : un paquet OPC (un zip, JSZip) de parties XML, lu comme Word l'écrit : la partie principale (`word/document.xml`), ses relations (`_rels`), les styles (`styles.xml` : valeurs
// par défaut, styles de paragraphe, de caractère et de tableau, avec leur héritage `basedOn`), la numérotation (`numbering.xml`), le thème (couleurs et polices), les notes de bas de page,
// les en-têtes et pieds de page, les images (`media/`). Rien n'est lu au hasard : une valeur qui manque prend celle que Word prendrait (les valeurs par défaut du document, puis le style,
// puis le réglage du paragraphe ou de la série de caractères).
//
// Ce que le texte devient : les paragraphes (alignement, interligne, espaces avant et après, retraits, sens d'écriture), les titres (styles « Titre 1 » à « Titre 6 »), les séries de
// caractères (gras, italique, souligné et sa sorte, barré, exposant, indice, couleur, surlignage, fond, police, taille, espacement, petites capitales, majuscules), les listes à puces et
// numérotées emboîtées, les tableaux (colonnes, fusions, fonds, traits, hauteurs, alignement vertical, styles de tableau et leurs bandes), les images (en ligne, ou flottantes posées en ligne),
// les liens, les sauts de ligne et de page, les tabulations, les notes de bas de page, les champs (numéro de page, champs de fusion devenus variables quand la colonne existe), la page (format,
// sens, marges), les en-têtes et pieds de page (première page différente comprise).
//
// Ce qu'il ne garde pas est COMPTÉ, un genre à la fois, et dit à la personne par la fenêtre du compte rendu (js/main.js:tellDocxImportReport) ; rien n'est perdu en silence. Le moteur ne
// touche ni à l'éditeur ni à la page : il rend le TEXTE du document (le HTML que l'éditeur écrit), la page, les en-têtes et pieds de page, et le compte rendu.
const DocxImport = (function () {
  // Les plafonds communs aux deux imports (js/export-common.js:Ooxml.LIMITS) ; une partie XML plus grosse que celui-ci est ignorée.
  const { file: MAX_FILE_BYTES, unpacked: MAX_UNPACKED_BYTES, image: MAX_IMAGE_BYTES, images: MAX_IMAGES_BYTES } = ExportCommon.Ooxml.LIMITS;
  const MAX_PART_BYTES = 60 * 1024 * 1024;
  const MAX_DEPTH = 24;                            // tableaux, contrôles et champs emboîtés
  const PT_PER_TWIP = 1 / 20;
  const PX_PER_TWIP = 96 / 1440;
  const PX_PER_EMU = 1 / 9525;
  const MM_PER_TWIP = 25.4 / 1440;
  // Un paragraphe vide : sans rien (sa ligne a la taille et la police de sa marque, `markSize` et `markFont`), ou, dans un fichier importé avant, avec un espace insécable à la taille de la marque.
  const EMPTY_LINE = /<p[^>]*>(?:<span style="font-size: [\d.]+pt">\u00a0<\/span>)?<\/p>/g;
  const EDITOR_HEADING_PT = ExportCommon.EDITOR_STYLE.headingPt;
  const { EDITOR_TEXT, EDITOR_FONTS, IMAGE_TYPES } = ExportCommon.Ooxml;
  const SAME_FAMILY = /^(?:calibri|carlito|arial(?! (?:black|narrow|rounded|unicode))|arimo|helvetica|times|tinos|georgia|gelasio|courier|cousine|roboto)/;
  const REPORT_KEYS = [
    'sections', 'columns', 'fonts', 'tabs', 'rightIndent', 'paragraphBorders', 'numbering', 'images', 'floatingImages', 'imageEffects', 'textBoxes', 'shapes', 'charts', 'chartTables', 'chartColors', 'diagrams', 'equations',
    'comments', 'trackedChanges', 'hidden', 'fields', 'toc', 'endnotes', 'nestedTables', 'borderStyles', 'pageBorders', 'pageNumbering', 'evenOddHeaders', 'bindingMargins', 'verticalAlign', 'lineNumbers', 'sectionHeaders', 'links', 'mergeFields', 'symbols', 'watermark', 'textEffects',
  ];

  // --- Petits outils sur le XML (js/export-common.js:Ooxml, communs avec js/pptx-import.js) --------------------------------------------------------------------------------------------------
  const { fail, kids, kid, at, descendants, relAttr, round2, fixed, escText, escAttr, spaced } = ExportCommon.Ooxml;
  // Un attribut lu par son nom local, quel que soit son préfixe (`w:val`, `val`) ; null quand il manque.
  const attr = ExportCommon.Ooxml.localAttr;
  const numAttr = ExportCommon.Ooxml.numAttrOf(attr);
  // Une bascule de Word (`w:b`, `w:i`, `w:strike`...) : sans valeur ou à « 1 », « true », « on » elle est posée ; « 0 », « false », « off » elle est retirée.
  function isOn(prop) {
    if (!prop) return false;
    const v = prop.val;
    return v === undefined || v === null || !/^(0|false|off)$/i.test(String(v));
  }

  // --- Les propriétés : un réglage par nom d'élément, fusionné couche après couche --------------------------------------------------------------------------------------------------
  // Word applique les valeurs par défaut du document, puis le style (et ceux dont il hérite), puis le réglage direct : chaque couche remplace celle d'au-dessous, attribut par attribut
  // (le retrait « à gauche » d'une couche et celui « de première ligne » d'une autre se complètent). `props[nom] = { …attributs, el }`.
  // Les polices : le nom écrit (`ascii`) et le nom du thème (`asciiTheme`) d'un même alphabet vont par paire, la couche la plus proche remplace les DEUX. Sans cela le « Aptos » du style d'une liste restait à côté du
  // « minorHAnsi » de son texte, et le nom écrit l'emportait : la police du thème (Arial) n'arrivait jamais, tout le texte de la liste était dans la police de l'éditeur.
  function fontPairsReplaced(next, fresh) {
    [['ascii', 'asciiTheme'], ['hAnsi', 'hAnsiTheme'], ['eastAsia', 'eastAsiaTheme'], ['cs', 'cstheme']].forEach(([named, themed]) => {
      if (named in fresh || themed in fresh) { delete next[named]; delete next[themed]; }
    });
  }
  function mergeInto(props, container) {
    kids(container).forEach((child) => {
      const tag = child.localName;
      const next = Object.assign({}, props[tag]);
      const fresh = {};
      for (let i = 0; i < child.attributes.length; i++) fresh[child.attributes[i].localName] = child.attributes[i].value;
      // Un retrait de première ligne et un retrait suspendu s'excluent ; la couche qui en dit un efface l'autre.
      if (tag === 'ind') {
        if ('firstLine' in fresh || 'firstLineChars' in fresh) { delete next.hanging; delete next.hangingChars; }
        if ('hanging' in fresh || 'hangingChars' in fresh) { delete next.firstLine; delete next.firstLineChars; }
      }
      if (tag === 'rFonts') fontPairsReplaced(next, fresh);
      props[tag] = Object.assign(next, fresh, { el: child });
    });
    return props;
  }

  // --- Le paquet -------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  const resolvePath = ExportCommon.Ooxml.resolvePath;
  const openPackage = buffer => ExportCommon.Ooxml.openPackage(buffer, {
    limits: { maxUnpacked: MAX_UNPACKED_BYTES, maxPart: MAX_PART_BYTES },
    messages: {
      legacy: 'Fichier Word ancien ou protégé par un mot de passe.', notPackage: 'Ce fichier n’est pas un document Word.',
      unreadable: 'Ce fichier n’est pas un document Word lisible.', tooBig: 'Ce document est trop volumineux une fois défait.',
    },
  });

  // --- Le thème : couleurs et polices que le document cite par leur nom ----------------------------------------------------------------------------------------------------------
  function readTheme(doc) {
    const theme = { colors: {}, major: '', minor: '' };
    if (!doc) return theme;
    const scheme = descendants(doc.documentElement, 'clrScheme')[0];
    kids(scheme).forEach((c) => {
      const holder = kids(c)[0];
      if (!holder) return;
      theme.colors[c.localName] = (holder.localName === 'sysClr' ? attr(holder, 'lastClr') : attr(holder, 'val')) || '';
    });
    const major = descendants(doc.documentElement, 'majorFont')[0];
    const minor = descendants(doc.documentElement, 'minorFont')[0];
    theme.major = attr(kid(major, 'latin'), 'typeface') || '';
    theme.minor = attr(kid(minor, 'latin'), 'typeface') || '';
    return theme;
  }
  // Le nom d'une couleur du thème dans un fichier Word (`w:themeColor`) et celui de la couleur du thème qu'il désigne.
  const THEME_COLOR = {
    text1: 'dk1', dark1: 'dk1', background1: 'lt1', light1: 'lt1', text2: 'dk2', dark2: 'dk2', background2: 'lt2', light2: 'lt2',
    accent1: 'accent1', accent2: 'accent2', accent3: 'accent3', accent4: 'accent4', accent5: 'accent5', accent6: 'accent6', hyperlink: 'hlink', followedHyperlink: 'folHlink',
  };
  const HEX = /^[0-9a-f]{6}$/i;
  // La couleur `rgb` ([r, g, b], 0 à 255) dont la luminance (HSL) devient `change(luminance)` : teinte et saturation gardées.
  function lightnessMapped(rgb, change) {
    const [r, g, b] = rgb.map(c => c / 255);
    const max = Math.max(r, g, b); const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;
    const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    let h = 0;
    if (d !== 0) h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) : (max === g ? (b - r) / d + 2 : (r - g) / d + 4);
    const lightness = Math.min(1, Math.max(0, change(l)));
    const chroma = (1 - Math.abs(2 * lightness - 1)) * s;
    const x = chroma * (1 - Math.abs(h % 2 - 1));
    const m = lightness - chroma / 2;
    const [r1, g1, b1] = h < 1 ? [chroma, x, 0] : h < 2 ? [x, chroma, 0] : h < 3 ? [0, chroma, x] : h < 4 ? [0, x, chroma] : h < 5 ? [x, 0, chroma] : [chroma, 0, x];
    return [r1 + m, g1 + m, b1 + m].map(c => Math.min(255, Math.max(0, Math.round(c * 255))));
  }
  // Une couleur de Word (`w:val` en hexadécimal ou « auto », `w:themeColor`, `w:themeShade`, `w:themeTint`) en hexadécimal minuscule ; null pour « auto » (la couleur du contexte).
  function colorOf(theme, spec) {
    if (!spec) return null;
    const name = spec.themeColor || spec.themeFill;
    if (name && THEME_COLOR[name] && HEX.test(theme.colors[THEME_COLOR[name]] || '')) {
      let rgb = [0, 2, 4].map(i => parseInt(theme.colors[THEME_COLOR[name]].slice(i, i + 2), 16));
      const shade = spec.themeShade || spec.themeFillShade;
      const tint = spec.themeTint || spec.themeFillTint;
      // Word éclaircit (`themeTint`) et fonce (`themeShade`) la couleur du thème sur sa LUMINANCE (teinte et saturation gardées), pas canal par canal : « text2 » 3A1B0B à 80 donne DB7744 (orange) dans
      // Word, que l'interpolation des canaux rendait en 9C8D85 (gris).
      if (shade) rgb = lightnessMapped(rgb, l => l * parseInt(shade, 16) / 255);
      if (tint) rgb = lightnessMapped(rgb, l => l * parseInt(tint, 16) / 255 + 1 - parseInt(tint, 16) / 255);
      return rgb.map(c => ('0' + c.toString(16)).slice(-2)).join('');
    }
    const value = spec.val !== undefined ? spec.val : spec.fill;
    return HEX.test(value || '') ? String(value).toLowerCase() : null;
  }

  // La couleur que dessine une trame de Word (`w:shd`) : `clear` (ou rien) = le fond (`w:fill`, ou `w:themeFill`) ; `solid` = l'encre (`w:color`, noire si « auto ») ; `pctNN` et les rayures = l'encre à NN % sur le
  // fond (blanc si « auto »), les rayures à 33 % (fines : 25 %, croisées : 50 %). Hexadécimal minuscule, ou null quand rien ne se voit (fond « auto » seul). Une trame « solid » écrite avec `fill="auto"` est celle d'un titre bleu
  // d'un ancien fichier Word : lire le seul `fill` la perdait, et son texte blanc disparaissait avec elle.
  const SHADE_PERCENT = { thinHorzStripe: 25, thinVertStripe: 25, thinReverseDiagStripe: 25, thinDiagStripe: 25, thinHorzCross: 25, thinDiagCross: 25, horzStripe: 33, vertStripe: 33, reverseDiagStripe: 33, diagStripe: 33, horzCross: 50, diagCross: 50 };
  function shadeOf(ctx, shd) {
    if (!shd) return null;
    const val = String(shd.val || 'clear');
    const hasFill = (shd.fill !== undefined && !/^auto$/i.test(shd.fill)) || !!shd.themeFill;
    const fill = hasFill ? colorOf(ctx.theme, { fill: shd.fill, themeFill: shd.themeFill, themeFillShade: shd.themeFillShade, themeFillTint: shd.themeFillTint }) : null;
    if (/^(clear|nil)$/i.test(val)) return fill;
    const ink = colorOf(ctx.theme, { val: shd.color, themeColor: shd.themeColor, themeShade: shd.themeShade, themeTint: shd.themeTint }) || '000000';
    if (/^solid$/i.test(val)) return ink;
    const pct = /^pct(\d+)$/i.exec(val);
    const percent = pct ? Number(pct[1]) : SHADE_PERCENT[val];
    if (percent === undefined) return fill;
    const back = fill || 'ffffff';
    return [0, 2, 4].map(i => Math.floor(parseInt(back.slice(i, i + 2), 16) * (1 - percent / 100) + parseInt(ink.slice(i, i + 2), 16) * percent / 100 + 0.0001)).map(c => ('0' + c.toString(16)).slice(-2)).join('');
  }

  // --- Les styles ------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  function readStyles(doc) {
    const out = { defaults: { p: {}, r: {} }, byId: new Map(), defaultParagraph: null, defaultTable: null, chain: new Map() };
    if (!doc) return out;
    const root = doc.documentElement;
    const docDefaults = kid(root, 'docDefaults');
    mergeInto(out.defaults.r, at(docDefaults, 'rPrDefault/rPr'));
    mergeInto(out.defaults.p, at(docDefaults, 'pPrDefault/pPr'));
    kids(root, 'style').forEach((el) => {
      const id = attr(el, 'styleId');
      if (!id) return;
      const style = {
        id, type: attr(el, 'type'), name: attr(kid(el, 'name'), 'val') || id, basedOn: attr(kid(el, 'basedOn'), 'val'),
        p: mergeInto({}, kid(el, 'pPr')), r: mergeInto({}, kid(el, 'rPr')), tblPr: kid(el, 'tblPr'), tcPr: kid(el, 'tcPr'), trPr: kid(el, 'trPr'),
        conditions: kids(el, 'tblStylePr'),
      };
      out.byId.set(id, style);
      if (attr(el, 'default') === '1' || attr(el, 'default') === 'true') {
        if (style.type === 'paragraph') out.defaultParagraph = id;
        if (style.type === 'table') out.defaultTable = id;
      }
    });
    return out;
  }
  // Le style et ceux dont il hérite, du plus lointain au plus proche.
  function styleChain(styles, id) {
    if (!id) return [];
    if (styles.chain.has(id)) return styles.chain.get(id);
    const list = [];
    const seen = new Set();
    for (let cur = styles.byId.get(id); cur && !seen.has(cur.id); cur = cur.basedOn ? styles.byId.get(cur.basedOn) : null) {
      seen.add(cur.id);
      list.unshift(cur);
    }
    styles.chain.set(id, list);
    return list;
  }

  // --- La numérotation -----------------------------------------------------------------------------------------------------------------------------------------------------------------
  // Le retrait gauche (en vingtièmes de point) que le niveau d'une numérotation donne à ses points : `w:ind` de `w:pPr`, ou null.
  const indentOf = pPr => numAttr(kid(pPr, 'ind'), 'left', numAttr(kid(pPr, 'ind'), 'start', null));
  function readNumbering(doc) {
    const out = { abstracts: new Map(), nums: new Map() };
    if (!doc) return out;
    const root = doc.documentElement;
    kids(root, 'abstractNum').forEach((el) => {
      const levels = new Map();
      kids(el, 'lvl').forEach((lvl) => {
        const level = numAttr(lvl, 'ilvl', 0);
        levels.set(level, {
          start: numAttr(kid(lvl, 'start'), 'val', 1), fmt: attr(kid(lvl, 'numFmt'), 'val') || 'decimal', text: attr(kid(lvl, 'lvlText'), 'val') || '',
          font: attr(kid(kid(lvl, 'rPr'), 'rFonts'), 'ascii') || attr(kid(kid(lvl, 'rPr'), 'rFonts'), 'hAnsi') || '', pStyle: attr(kid(lvl, 'pStyle'), 'val'),
          legal: !!kid(lvl, 'isLgl'), left: indentOf(kid(lvl, 'pPr')), hanging: numAttr(kid(kid(lvl, 'pPr'), 'ind'), 'hanging', null),
        });
      });
      out.abstracts.set(attr(el, 'abstractNumId'), levels);
    });
    kids(root, 'num').forEach((el) => {
      const overrides = new Map();
      kids(el, 'lvlOverride').forEach((o) => {
        const start = kid(o, 'startOverride');
        const lvl = kid(o, 'lvl');
        overrides.set(numAttr(o, 'ilvl', 0), {
          start: start ? numAttr(start, 'val', 1) : null,
          level: lvl ? {
            start: numAttr(kid(lvl, 'start'), 'val', 1), fmt: attr(kid(lvl, 'numFmt'), 'val') || 'decimal', text: attr(kid(lvl, 'lvlText'), 'val') || '',
            font: attr(kid(kid(lvl, 'rPr'), 'rFonts'), 'ascii') || '', pStyle: null, legal: !!kid(lvl, 'isLgl'),
          } : null,
        });
      });
      out.nums.set(attr(el, 'numId'), { abstractId: attr(kid(el, 'abstractNumId'), 'val'), overrides });
    });
    return out;
  }

  // --- Les polices et les couleurs -----------------------------------------------------------------------------------------------------------------------------------------------
  // La famille de remplacement la plus proche parmi celles de l'éditeur (Roboto par défaut, Arial, Times New Roman, Georgia, Courier New, Calibri) ; null : celle de l'éditeur.
  // Marianne et les polices libres du catalogue (js/free-fonts.js) gardent leur nom (`keptFamily`) : le PDF sait les écrire (fenêtre « Polices du document »).
  function familyOf(name) {
    const key = String(name || '').trim().toLowerCase();
    return key ? ExportCommon.Ooxml.keptFamily(name) || ExportCommon.Ooxml.nearestFamily(key) : null;
  }
  const HIGHLIGHT = {
    yellow: 'ffff00', green: '00ff00', cyan: '00ffff', magenta: 'ff00ff', blue: '0000ff', red: 'ff0000', darkBlue: '000080', darkCyan: '008080', darkGreen: '008000', darkMagenta: '800080',
    darkRed: '800000', darkYellow: '808000', darkGray: '808080', lightGray: 'c0c0c0', black: '000000', white: 'ffffff',
  };
  // Les noms de ligne de soulignement de Word et la sorte que l'éditeur sait dessiner (js/character-format.js) ; le reste est le soulignement simple.
  function underlineStyle(val) {
    if (/^double/i.test(val)) return 'double';
    if (/^dotted/i.test(val)) return 'dotted';
    if (/^(dash|dot)/i.test(val)) return 'dashed';
    if (/^wav/i.test(val)) return 'wavy';
    return '';
  }
  const SYMBOL_CHARS = {
    symbol: { 'B7': '•', 'A8': '♦', 'A7': '♣', 'AB': '↔', 'AE': '→', 'AC': '←', 'AD': '↑', 'AF': '↓', 'B1': '±', 'B0': '°', 'A3': '≤', 'B3': '≥', 'B9': '≠', 'A5': '∞', 'D6': '√', 'E5': '∑' },
    wingdings: { 'FC': '✓', 'FB': '✗', 'FE': '☑', 'A8': '◻', 'A7': '▪', '6C': '●', '6E': '■', '6F': '□', '71': '❑', '76': '❖', '75': '◆', 'D8': '➢', 'E8': '➔', 'F0': '➔', 'FD': '☒', 'A1': '○', '9F': '•' },
  };

  // --- Les propriétés de paragraphe et de série de caractères, héritage compris -----------------------------------------------------------------------------------------
  // Ajoute les réglages de `from` (propriétés déjà fusionnées) à `into`, attribut par attribut.
  function layer(into, from) {
    if (!from) return into;
    Object.keys(from).forEach((tag) => {
      const next = Object.assign({}, into[tag]);
      const fresh = from[tag];
      if (tag === 'ind') {
        if ('firstLine' in fresh || 'firstLineChars' in fresh) { delete next.hanging; delete next.hangingChars; }
        if ('hanging' in fresh || 'hangingChars' in fresh) { delete next.firstLine; delete next.firstLineChars; }
      }
      if (tag === 'rFonts') fontPairsReplaced(next, fresh);
      into[tag] = Object.assign(next, fresh);
    });
    return into;
  }
  // Ce que Word applique à un paragraphe : { p, r, styleId, chain } - valeurs par défaut, couches du tableau (`layers`), style de paragraphe et ceux dont il hérite, réglage direct.
  function resolveParagraph(ctx, pPr, layers) {
    const styleId = attr(kid(pPr, 'pStyle'), 'val') || ctx.styles.defaultParagraph;
    const chain = styleChain(ctx.styles, styleId);
    const p = layer({}, ctx.styles.defaults.p);
    const r = layer({}, ctx.styles.defaults.r);
    (layers || []).forEach((l) => { layer(p, l.p); layer(r, l.r); });
    // Un paragraphe qui retire la numérotation de son style (`numId` 0) perd aussi le retrait de ce style numéroté : Word et LibreOffice posent « Titre 2 » (retrait de 8 cm, numéroté) à la marge quand le paragraphe n'a
    // pas de numéro (note de cadrage) ; un retrait écrit sur le paragraphe lui-même reste.
    const numberless = !!pPr && attr(kid(kid(pPr, 'numPr'), 'numId'), 'val') === '0';
    chain.forEach((style) => {
      const numbered = !!style.p && !!style.p.ind && !!style.p.numPr && !!style.p.numPr.el && attr(kid(style.p.numPr.el, 'numId'), 'val') !== '0';
      const own = numberless && numbered ? Object.assign({}, style.p) : style.p;
      if (own !== style.p) delete own.ind;
      layer(p, own);
      layer(r, style.r);
    });
    mergeInto(p, pPr);
    return { p, r, styleId, chain };
  }
  // Le crénage du texte courant du document : vrai quand le style par défaut (valeurs par défaut du document, puis style « Normal ») a un `w:kern` supérieur à 0.
  function kerningOf(ctx) {
    const kern = resolveParagraph(ctx, null).r.kern;
    return !!kern && Number(kern.val) > 0;
  }
  // Les propriétés d'une série de caractères : celles du paragraphe, du style de caractère, puis le réglage direct.
  function resolveRun(ctx, base, rPr) {
    const r = layer({}, base);
    if (rPr) {
      const charStyle = attr(kid(rPr, 'rStyle'), 'val');
      styleChain(ctx.styles, charStyle).forEach(style => layer(r, style.r));
      mergeInto(r, rPr);
    }
    return r;
  }
  // La police d'une série de caractères (sa famille dans l'éditeur, ou null pour celle de l'éditeur) ; une police que l'éditeur n'a pas exactement est comptée une fois.
  // Le nom de la police d'une série de caractères (celui du fichier), ou ''.
  function fontNameOf(ctx, r) {
    const f = r.rFonts;
    if (!f) return '';
    let name = f.ascii || f.hAnsi || f.cs || f.eastAsia || '';
    const themed = f.asciiTheme || f.hAnsiTheme || '';
    // Dans une même balise, le thème l'emporte sur le nom écrit.
    if (themed) name = /major/i.test(themed) ? ctx.theme.major : ctx.theme.minor;
    return String(name || '').trim();
  }
  // Une police « noire » (Arial Black, Segoe UI Black, Helvetica Heavy) : l'éditeur n'en a pas, sa plus proche est la police de base en GRAS (un titre en Arial Black ne se lit pas comme un titre léger).
  const HEAVY_FONT = /\b(black|heavy|ultra\s?bold|extra\s?bold)\b/i;
  const isHeavyFont = (ctx, r) => HEAVY_FONT.test(fontNameOf(ctx, r));
  function fontOf(ctx, r) {
    const f = r.rFonts;
    if (!f) return null;
    const name = fontNameOf(ctx, r);
    if (!name) return null;
    const lower = name.toLowerCase();
    // Une variante d'une police que l'éditeur a (« Calibri Light », « Times », « Courier ») prend la sienne sans rien dire ; une autre famille (« Cambria », « Consolas », « Aptos ») est comptée.
    if (!EDITOR_FONTS.has(lower) && !SAME_FAMILY.test(lower) && !ExportCommon.Ooxml.keptFamily(name) && !ctx.fontsSeen.has(lower)) { ctx.fontsSeen.add(lower); count(ctx, 'fonts'); }
    return familyOf(name);
  }
  function count(ctx, key, n) { ctx.report.set(key, (ctx.report.get(key) || 0) + (n === undefined ? 1 : n)); }
  // Un genre de perte compté une fois par paragraphe (`st.losses`), pas une fois par série de caractères.
  function lose(st, key) { if (st.losses) st.losses.add(key); }

  // Ce qu'une série de caractères demande, en marques de l'éditeur : { style (déclarations CSS), b, i, u, uLine, s, sup, sub, caps, hidden }.
  function runLook(ctx, r, baseSize, linked) {
    const look = { style: [], b: isOn(r.b) || isHeavyFont(ctx, r), i: isOn(r.i), u: false, uLine: '', s: isOn(r.strike) || isOn(r.dstrike), sup: false, sub: false, caps: isOn(r.caps), hidden: isOn(r.vanish) };
    const size = r.sz ? Number(r.sz.val) / 2 : 10;
    if (Number.isFinite(size) && size > 0 && Math.abs(size - baseSize) > 0.04) look.style.push('font-size: ' + fixed(Math.max(1, size)) + 'pt');
    const family = fontOf(ctx, r);
    if (family) look.style.push('font-family: ' + family);
    const color = colorOf(ctx.theme, r.color);
    if (!linked && color && color !== '000000' && color !== EDITOR_TEXT) look.style.push('color: #' + color);
    const highlight = r.highlight && HIGHLIGHT[r.highlight.val];
    const back = highlight || shadeOf(ctx, r.shd);
    if (back && back !== 'ffffff') look.style.push('background-color: #' + back);
    const spacing = r.spacing ? Number(r.spacing.val) * PT_PER_TWIP : 0;
    const character = CharacterFormat.declarations({ letterSpacing: spacing, smallCaps: isOn(r.smallCaps) });
    if (character) look.style.push(character);
    const u = r.u && String(r.u.val || 'single');
    if (u && !/^none$/i.test(u) && !linked) { look.u = true; look.uLine = underlineStyle(u); }
    const align = r.vertAlign && r.vertAlign.val;
    // « Position » (texte monté ou descendu, comme LibreOffice écrit un exposant) à défaut de « Exposant / Indice » : monté = exposant, descendu = indice, et la taille réduite qui l'accompagne est celle de l'éditeur.
    const position = r.position ? Number(r.position.val) : 0;
    if (align === 'superscript') look.sup = true; else if (align === 'subscript') look.sub = true;
    else if (!align && Number.isFinite(position) && position > 0) look.sup = true;
    else if (!align && Number.isFinite(position) && position < 0) look.sub = true;
    if ((look.sup || look.sub) && !align) look.style = look.style.filter(rule => !/^font-size:/.test(rule));
    return look;
  }
  function lookKey(look, link, track, comments) { return [look.style.join(';'), look.b, look.i, look.u, look.uLine, look.s, look.sup, look.sub, link || '', track ? track.kind + track.id : '', comments ? comments.map(c => c.id).join(',') : ''].join('|'); }
  // Les marques d'une série de caractères en balisage, communes avec l'import OpenDocument (js/export-common.js:Markup).
  const { wrapRun, trackWrap, itemsHtml, safeHref, mergeFieldHtml: defaultMergeField, pageNumberHtml } = ExportCommon.Markup;

  // --- Le texte d'un paragraphe ---------------------------------------------------------------------------------------------------------------------------------------------------
  // L'état d'un paragraphe en cours de lecture : `r` (propriétés de caractère du paragraphe), `baseSize` (la taille que l'éditeur donne à ce paragraphe sans réglage), `items`, `link`.
  function newState(ctx, part, resolved, baseSize, depth) {
    return { ctx, part, r: resolved.r, baseSize, items: [], link: '', track: null, losses: new Set(), blocks: null, pendingBreaks: 0, depth };
  }
  function pushText(st, r, text, linked) {
    if (text === '') return;
    const look = runLook(st.ctx, r, st.baseSize, !!st.link || linked);
    if (look.hidden) { count(st.ctx, 'hidden'); return; }
    // Un titre de l'éditeur est déjà en gras : le gras du style « Titre » de Word n'ajoute pas de balise.
    if (st.heading && st.headingBold) look.b = false;
    // Une citation de l'éditeur est déjà en italique et grise (#444) : l'italique et le gris du style « Citation » n'ajoutent pas de balise.
    if (st.quote) { look.i = false; look.style = look.style.filter(rule => rule !== 'color: #444444'); }
    const last = st.items[st.items.length - 1];
    const comments = openComments(st.ctx);
    st.items.push({ key: lookKey(look, st.link, st.track, comments) + (look.caps ? '|C' : ''), look, link: st.link, caps: look.caps, text, track: st.track, comments });
    return last;
  }
  function pushRaw(st, html, look) {
    // Une image écrite dans une insertion suivie est suivie comme elle (js/track-changes.js sait marquer une image).
    const item = { raw: st.track && /^<img\b/.test(html) ? trackWrap(html, st.track) : html };
    if (look) item.look = look;
    // Une image « haut et bas » (`blockImageOf`) : son paragraphe à part se coupe là (`paragraphItems`).
    if (st.blockImage) { item.block = st.blockImage; st.blockImage = null; }
    if (st.chartTable) { item.chartTable = st.chartTable; st.chartTable = null; }
    st.items.push(item);
  }

  const FIELD_NAME = /^\s*([A-Za-z=]+)/;
  const FROZEN_FIELDS = new Set(['DATE', 'TIME', 'SAVEDATE', 'PRINTDATE', 'CREATEDATE', 'NUMPAGES', 'SECTIONPAGES', 'NUMWORDS', 'NUMCHARS', 'FILENAME', 'AUTHOR', 'TITLE', 'DOCPROPERTY', 'USERNAME', 'IF', 'FORMULA', '=', 'COMPARE', 'INFO']);
  function fieldKind(instr) {
    const m = FIELD_NAME.exec(instr || '');
    return m ? m[1].toUpperCase() : '';
  }
  // Un champ qui se ferme : ce qu'il devient. Un lien enveloppe son résultat, un champ de fusion devient la variable de la colonne du même nom (quand elle existe), le numéro de page devient celui de
  // l'éditeur ; les autres champs gardent leur résultat tel que Word l'a calculé (les champs qui changeraient d'un jour à l'autre sont comptés).
  function closeField(st, field) {
    const ctx = st.ctx;
    const kind = field.kind;
    if (kind === 'HYPERLINK') {
      const target = /\\l\s+"([^"]*)"/.exec(field.instr);
      const url = /^\s*HYPERLINK\s+(?:\\[a-z]\s+)*"([^"]*)"/i.exec(field.instr);
      const href = !target && url ? safeHref(url[1]) : '';
      if (!href) count(ctx, 'links');
      field.sink.forEach((item) => { if (href && item.raw === undefined) { item.link = href; item.look = Object.assign({}, item.look, { u: false }); item.key += '|a:' + href; } });
    } else if (kind === 'MERGEFIELD') {
      const name = (/MERGEFIELD\s+(?:\\[a-z*]\s+)*"?([^"\\]+?)"?(?:\s+\\|\s*$)/i.exec(field.instr + ' ') || [])[1];
      const html = name ? ctx.mergeField(name.trim()) : '';
      if (html) { st.items = field.parentItems; pushRaw(st, html); return; }
      count(ctx, 'mergeFields');
    } else if (kind === 'PAGE' || kind === 'NUMPAGES') {
      // Le numéro de la page et le nombre de pages : les bulles de l'éditeur (« # » et le format `total`), qui comptent les pages elles-mêmes ; le total que Word avait écrit dans le fichier (celui d'avant la
      // dernière mise en page) ne se fige donc pas. Le texte de Word autour (« Page », « sur », « / ») reste du texte, aux espaces près, et la bulle prend l'aspect de la série de caractères du résultat
      // (le gras d'un « 2 / 3 » de pied de page).
      st.items = field.parentItems;
      const shown = field.sink.find(item => item.look);
      pushRaw(st, kind === 'PAGE' ? pageNumberHtml() : pageNumberHtml().replace('data-format="n"', 'data-format="total"'), shown ? shown.look : null);
      return;
    } else if (kind === 'TOC' || FROZEN_FIELDS.has(kind)) {
      count(ctx, 'fields');
    }
    st.items = field.parentItems.concat(field.sink);
  }
  // Un champ dont le résultat est repris tel quel n'a pas besoin de collecte ; les autres (lien, champ de fusion, numéro de page) la demandent, le temps de leur résultat.
  const COLLECTED = new Set(['HYPERLINK', 'MERGEFIELD', 'PAGE', 'NUMPAGES']);
  function fieldChar(st, type) {
    const stack = st.ctx.fields;
    if (type === 'begin') {
      stack.push({ instr: '', kind: '', phase: 'instr', sink: null, parentItems: null });
    } else if (type === 'separate') {
      const field = stack[stack.length - 1];
      if (!field) return;
      field.phase = 'result';
      field.kind = fieldKind(field.instr);
      if (COLLECTED.has(field.kind)) { field.parentItems = st.items; field.sink = []; st.items = field.sink; }
    } else if (type === 'end') {
      const field = stack.pop();
      if (!field) return;
      if (field.phase === 'instr') field.kind = fieldKind(field.instr);
      if (field.sink) closeField(st, field);
      else if (FROZEN_FIELDS.has(field.kind) || field.kind === 'TOC') count(st.ctx, 'fields');
    }
  }

  // La taille en points de l'image d'un fichier PNG, JPEG, GIF ou BMP, lue dans son en-tête ({ w, h }), ou null (autre format, en-tête illisible) : Word étire l'image dans la boîte du dessin (`a:ext`), même quand les
  // proportions ne sont pas celles du fichier ; l'éditeur, lui, garde celles du fichier tant qu'on ne lui dit pas la forme voulue.
  function naturalSizeOf(bytes) {
    const at = i => bytes[i];
    const be32 = i => ((at(i) * 256 + at(i + 1)) * 256 + at(i + 2)) * 256 + at(i + 3);
    const le32 = i => ((at(i + 3) * 256 + at(i + 2)) * 256 + at(i + 1)) * 256 + at(i);
    const sized = (w, h) => (w > 0 && h > 0 ? { w, h } : null);
    if (bytes.length > 24 && at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47) return sized(be32(16), be32(20));
    if (bytes.length > 10 && at(0) === 0x47 && at(1) === 0x49 && at(2) === 0x46) return sized(at(6) + at(7) * 256, at(8) + at(9) * 256);
    if (bytes.length > 26 && at(0) === 0x42 && at(1) === 0x4d) return sized(le32(18), Math.abs(le32(22) | 0));
    if (bytes.length > 4 && at(0) === 0xff && at(1) === 0xd8) {
      let i = 2;
      while (i + 9 < bytes.length) {
        if (at(i) !== 0xff) { i += 1; continue; }
        const marker = at(i + 1);
        if (marker === 0xff) { i += 1; continue; }
        if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) { i += 2; continue; }
        const length = at(i + 2) * 256 + at(i + 3);
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return sized(at(i + 7) * 256 + at(i + 8), at(i + 5) * 256 + at(i + 6));
        i += 2 + length;
      }
    }
    return null;
  }
  // Les images d'une partie (le document, un en-tête, un pied de page) : lues une fois, en adresse de données, avec le plafond de poids du modèle.
  async function loadImages(ctx, rels) {
    const images = new Map();
    for (const entry of rels.ofType('image')) {
      const ext = String(entry.target || '').split('.').pop().toLowerCase();
      const mime = IMAGE_TYPES[ext];
      const file = entry.target ? ctx.pkg.fileOf(entry.target) : null;
      if (!file || !mime) { images.set(entry.id, { unsupported: true }); continue; }
      let b64 = '';
      try { b64 = await file.async('base64'); } catch (e) { b64 = ''; }
      const bytes = b64.length * 0.75;
      if (!b64 || bytes > MAX_IMAGE_BYTES || ctx.imageBytes + bytes > MAX_IMAGES_BYTES) { images.set(entry.id, { unsupported: true }); continue; }
      ctx.imageBytes += bytes;
      let natural = null;
      if (/^(png|jpe?g|gif|bmp)$/.test(ext)) {
        try { natural = naturalSizeOf(await file.async('uint8array')); } catch (e) { natural = null; }
      }
      images.set(entry.id, { src: 'data:' + mime + ';base64,' + b64, natural });
    }
    return images;
  }
  // Le repère de Word d'une image flottante (sa place : la page, la marge, la colonne, le paragraphe... et un décalage) voyage avec elle : l'éditeur la pose sur sa page à la première mise en page, par le chemin qui
  // ouvre le document (HeaderFooterPreview.settleImportedAnchors) ; un fichier importé en coulisse, inséré dans un document ouvert ou importé quand rien ne se mesure garde ainsi son repère, que `anchors` (la liste du
  // document importé) ne suffisait pas à porter.
  const anchorAttr = spec => ' data-word-anchor="' + escAttr(JSON.stringify(spec)) + '"';
  const GRAPHIC = { picture: /\/picture$/, chart: /\/chart(?:ex)?$/, diagram: /\/diagram$/, shape: /\/wordprocessingShape$/, group: /\/wordprocessingGroup$/, canvas: /\/wordprocessingCanvas$/ };
  // Une image de Word rognée (`a:srcRect`), tournée (`rot`) ou retournée (`flipH`, `flipV`) est REDESSINÉE comme Word la montre (ImageIo.reshape, le même redessin que l'import PowerPoint et que les
  // boutons de la barre de l'image) : le balisage ne porte d'abord qu'un repère à sa place (`REDRAW_MARK` + son rang), les images se redessinent ensemble une fois le paquet lu (`settleRedraws`).
  const REDRAW_MARK = 'pp-redraw:';
  // `straightPx` (avec `reshape`) : la largeur de l'image restée droite, que reprend une image qu'on n'a pas pu redessiner.
  // `placed` (facultatif) : { layer, left, top } d'une image flottante sans habillage posée sur la page (`placementOf`) : calque devant ou derrière le texte, à la place que Word lui donne.
  function imageHtml(st, rId, widthPx, alt, reshape, straightPx, placed, side) {
    const image = st.part.images.get(rId);
    if (!image || image.unsupported) { count(st.ctx, 'images'); return ''; }
    if (placed && placed.spec && !placed.zone) st.ctx.anchors.push(placed.spec);
    const declarations = [];
    if (widthPx > 0) declarations.push('width: ' + fixed(widthPx) + 'px');
    if (placed) declarations.push('left: ' + fixed(placed.left) + 'px', 'top: ' + fixed(placed.top) + 'px');
    const style = declarations.length ? ' style="' + declarations.join('; ') + '"' : '';
    const layer = (placed ? ' data-layer="' + placed.layer + '"' + (placed.zone ? ' data-repeat="true"' : '') : '') + (placed && placed.spec && !placed.zone ? anchorAttr(placed.spec) : '') + (side ? ' data-align="' + side + '"' : '');
    const html = '<img class="editor-image" src="' + (reshape ? redrawMark(st, rId, image.src, reshape, straightPx) : image.src) + '" alt="' + escAttr(alt || '') + '"' + layer + style + '>';
    return placed && placed.zone ? zoneLayerKept(st, html, placed) : html;
  }
  // Les graphiques d'une partie. Chaque `c:chart` du dessin se lit dans sa partie (`word/charts/chartN.xml`) par le lecteur commun (js/office-chart.js), puis le module de Grist BI le dessine (ChartEntry.importChart) à la taille que
  // Word lui donne : tout est prêt avant la lecture du texte, qui se fait d'une traite. Pour chaque lien du graphique : { model, made } (`made` : null sans l'extension « graphique », { ok: false } quand le module ne dessine pas cette
  // forme) ou null quand la partie ne se lit pas. Les en-têtes et les pieds de page n'en ont pas : leur graphique reste compté.
  const DEFAULT_CHART_PX = { w: 480, h: 288 };
  async function loadCharts(ctx, rels, partDoc) {
    const charts = new Map();
    const entries = rels.ofType('chart');
    if (!entries.length) return charts;
    if (typeof OoxmlChart === 'undefined' && typeof ExportEngines !== 'undefined') await ExportEngines.ensure('chartRead');
    for (const entry of entries) {
      let read = null;
      try {
        const chartDoc = entry.target ? await ctx.pkg.xml(entry.target) : null;
        const colorOf = (spPr) => { const hex = dmlColor(ctx, spPr); return hex ? '#' + hex : null; };
        read = chartDoc ? OoxmlChart.read(chartDoc, { colorOf, seriesName: n => I18n.t('pptx.import.chart.series', { n }) }) : null;
      } catch (e) {
        read = null;
      }
      if (!read) { charts.set(entry.id, null); continue; }
      const drawn = descendants(partDoc.documentElement, 'chart').find(el => relAttr(el, 'id') === entry.id);
      let holder = drawn ? drawn.parentElement : null;
      while (holder && !/^(inline|anchor)$/.test(holder.localName)) holder = holder.parentElement;
      const extent = holder ? kid(holder, 'extent') : null;
      const size = { w: numAttr(extent, 'cx', 0) * PX_PER_EMU || DEFAULT_CHART_PX.w, h: numAttr(extent, 'cy', 0) * PX_PER_EMU || DEFAULT_CHART_PX.h };
      let made = null;
      if (typeof ChartEntry !== 'undefined') {
        try { made = await ChartEntry.importChart(read.model, size.w, size.h); } catch (e) { made = null; }
      }
      charts.set(entry.id, { model: read.model, made, size });
    }
    return charts;
  }
  // L'image flottante d'une zone n'est pas posée dans la zone : elle part dans `part.layers`, d'où le document la prendra (`zoneLayersHtml`) ; la zone n'en garde rien.
  function zoneLayerKept(st, html, placed) {
    st.part.layers.push({ html, spec: placed.spec });
    return '';
  }
  // Le repère d'une image à redessiner : une même image redessinée de la même façon (le logo d'un en-tête, repris en première page) ne se redessine qu'une fois.
  function redrawMark(st, rId, src, reshape, straightPx) {
    const ctx = st.ctx;
    // L'image se reconnaît à ses octets, pas à l'endroit où le fichier la range : un rId d'un en-tête et celui de l'en-tête de première page désignent le plus souvent le même logo (le calque commun n'est alors posé qu'une fois).
    if (!ctx.redrawSources) ctx.redrawSources = new Map();
    if (!ctx.redrawSources.has(src)) ctx.redrawSources.set(src, ctx.redrawSources.size);
    const key = ctx.redrawSources.get(src) + '|' + JSON.stringify(reshape) + '|' + straightPx;
    let rank = ctx.redrawKeys.get(key);
    if (rank === undefined) {
      rank = ctx.redraws.length;
      ctx.redrawKeys.set(key, rank);
      ctx.redraws.push({ src, reshape, straightPx, uses: 0 });
    }
    ctx.redraws[rank].uses += 1;
    return REDRAW_MARK + rank;
  }
  // Les images à redessiner, une à une (le canvas d'une grande photo pèse : pas deux à la fois), puis posées à la place de leur repère dans chaque texte. Une image que le navigateur ne sait pas
  // redessiner (vectorielle, illisible) ou qui, redessinée, dépasserait le poids permis reste entière et droite, et le compte rendu le dit (`imageEffects`).
  async function settleRedraws(ctx, texts) {
    if (!ctx.redraws.length) return texts;
    const results = [];
    for (const job of ctx.redraws) {
      let out = null;
      try {
        if (job.textBox) { const drawn = renderTextBox(job.textBox); out = drawn ? { src: drawn } : null; } else out = await ImageIo.reshape(job.src, job.reshape);
      } catch (e) {
        out = null;
      }
      const before = job.src.length * 0.75;
      const after = out ? out.src.length * 0.75 : 0;
      if (!out || after > MAX_IMAGE_BYTES || ctx.imageBytes + Math.max(0, after - before) > MAX_IMAGES_BYTES) {
        if (job.textBox) { if (job.textBox.paragraphs.length) count(ctx, 'textBoxes', -job.uses); count(ctx, 'shapes', job.uses); } else count(ctx, 'imageEffects', job.uses);
        results.push(null);
      } else {
        ctx.imageBytes += Math.max(0, after - before);
        results.push(out.src);
      }
    }
    // Une image redessinée prend la place de son repère ; une image qui ne l'a pas été reprend son adresse, et la largeur de l'image droite.
    const marked = new RegExp('<img class="editor-image" src="' + REDRAW_MARK + '(\\d+)"([^>]*)>', 'g');
    return texts.map(text => text.replace(marked, (found, rank, rest) => {
      const job = ctx.redraws[Number(rank)];
      const done = results[Number(rank)];
      if (done) return '<img class="editor-image" src="' + done + '"' + rest + '>';
      if (job.textBox) return '';
      const straight = job.straightPx > 0 ? 'width: ' + fixed(job.straightPx) + 'px' : '';
      const kept = (/ style="([^"]*)"/.exec(rest) || [])[1] || '';
      const others = kept.split(';').map(rule => rule.trim()).filter(rule => rule && !/^width:/.test(rule));
      const style = straight || others.length ? ' style="' + [straight].concat(others).filter(Boolean).join('; ') + '"' : '';
      return '<img class="editor-image" src="' + job.src + '"' + rest.replace(/ style="[^"]*"/, '') + style + '>';
    }));
  }
  // Ce que Word demande de l'image d'un dessin : les marges rognées (`srcRect`, en cent-millièmes de l'image), le tour (`rot`, en soixantièmes de degré, sens horaire), le miroir, les proportions
  // de la boîte où elle est étirée (`ratio`) et les retouches de couleur (`effects`, voir `effectsOf`) ; null quand l'image est posée telle quelle.
  function reshapeOf(crop, xfrm, widthPx, heightPx, effects) {
    const part = side => Math.max(0, numAttr(crop, side, 0) / 100000);
    const margins = { l: part('l'), t: part('t'), r: part('r'), b: part('b') };
    const cropped = margins.l > 0 || margins.t > 0 || margins.r > 0 || margins.b > 0;
    const turn = ImageIo.turnOf(numAttr(xfrm, 'rot', 0) / 60000);
    const flip = name => /^(1|true|on)$/i.test(String(attr(xfrm, name) || ''));
    const flipH = flip('flipH');
    const flipV = flip('flipV');
    if (!cropped && !turn && !flipH && !flipV && !effects) return null;
    const out = { turn, flipH, flipV };
    if (cropped) out.crop = margins;
    if (widthPx > 0 && heightPx > 0) out.ratio = round2(widthPx / heightPx);
    if (effects) out.effects = effects;
    return out;
  }
  // Une image que Word étire dans sa boîte : les proportions de la boîte (`a:ext`, ou la hauteur du dessin à l'ancienne) ne sont pas celles du fichier (au-delà de 2 %, l'arrondi d'un redimensionnement de Word). L'image est redessinée
  // à la forme de la boîte, comme pour une image rognée ; null quand les proportions sont celles du fichier (ou ne se lisent pas).
  const STRETCH_TOLERANCE = 0.02;
  function stretchOf(st, rId, widthPx, heightPx) {
    const image = st.part.images.get(rId);
    const natural = image && image.natural;
    if (!natural || !(widthPx > 0) || !(heightPx > 0)) return null;
    const asked = widthPx / heightPx;
    if (Math.abs(natural.w / natural.h / asked - 1) <= STRETCH_TOLERANCE) return null;
    return { turn: 0, flipH: false, flipV: false, ratio: round2(asked) };
  }
  // Les retouches de couleur que Word pose sur une image (les enfants de `a:blip`) : `lum` (luminosité et contraste, avec le « Délavé » de Word = +70 % / -70 %, rendu comme LibreOffice le fait : +50 % / -70 %),
  // `alphaModFix` (transparence), `grayscl` (niveaux de gris), `biLevel` (noir et blanc), `duotone` (deux tons), `clrChange` (couleur rendue transparente). Rend { lin, gray, bilevel, duo, clear, alpha } (la forme de
  // `ImageIo.reshape`) ou null ; une retouche que le navigateur ne sait pas poser est comptée (`imageEffects`). La retouche « corrections » de Word 2010 (`a14:imgProps`) est déjà dans l'image du fichier : elle ne
  // se refait pas.
  const BLIP_EFFECTS_LOST = /^(hsl|tint|clrRepl|fillOverlay|blur|alphaBiLevel|alphaCeiling|alphaFloor|alphaInv|alphaMod|alphaRepl)$/;
  function effectsOf(ctx, blip) {
    if (!blip) return null;
    const fx = {};
    let lost = 0;
    kids(blip).forEach((el) => {
      const name = el.localName;
      if (name === 'lum') {
        let bright = Math.max(-100, Math.min(100, numAttr(el, 'bright', 0) / 1000));
        const contrast = Math.max(-100, Math.min(100, numAttr(el, 'contrast', 0) / 1000));
        if (bright === 70 && contrast === -70) bright = 50;
        const slope = contrast >= 0 ? 128 / (128 - 1.27 * contrast) : (128 + 1.27 * contrast) / 128;
        const offset = (bright * 2.55 + 128 - slope * 128) / 255;
        fx.lin = [Math.round(slope * 10000) / 10000, Math.round(offset * 10000) / 10000];
      } else if (name === 'alphaModFix') {
        fx.alpha = Math.max(0, Math.min(1, numAttr(el, 'amt', 100000) / 100000));
      } else if (name === 'grayscl') {
        fx.gray = true;
      } else if (name === 'biLevel') {
        fx.bilevel = Math.max(0, Math.min(1, numAttr(el, 'thresh', 50000) / 100000));
      } else if (name === 'duotone') {
        const tones = kids(el).map(tone => dmlColorOf(ctx, tone)).filter(Boolean).map(hex => [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16)));
        if (tones.length === 2) fx.duo = tones; else lost += 1;
      } else if (name === 'clrChange') {
        const from = dmlColorOf(ctx, kids(kid(el, 'clrFrom') || el)[0] || null);
        const toNode = kids(kid(el, 'clrTo') || el)[0] || null;
        const clear = toNode ? kids(toNode, 'alpha').some(a => numAttr(a, 'val', 100000) === 0) : false;
        if (from && clear) fx.clear = [0, 2, 4].map(i => parseInt(from.slice(i, i + 2), 16)); else lost += 1;
      } else if (BLIP_EFFECTS_LOST.test(name)) {
        lost += 1;
      }
    });
    if (lost) count(ctx, 'imageEffects', lost);
    return ImageIo.effectsOf(fx);
  }
  // La largeur que l'image prend à l'écran une fois tournée : celle de la boîte qui l'enveloppe (Word garde l'étendue de l'image droite et met la place du tour dans `effectExtent`).
  function turnedWidth(widthPx, heightPx, turn) {
    if (!turn || !(widthPx > 0) || !(heightPx > 0)) return widthPx;
    if (turn % 90 === 0) return turn === 90 || turn === 270 ? heightPx : widthPx;
    const radians = turn * Math.PI / 180;
    return Math.abs(widthPx * Math.cos(radians)) + Math.abs(heightPx * Math.sin(radians));
  }
  // Ce qui précède un bloc du corps : 0 (rien), 1 (que des paragraphes vides), -1 (du texte, une image, un tableau, un saut de page ou de section). Sert à savoir si un bloc est tout en haut de la première page.
  function leadOf(container, index) {
    const list = kids(container);
    for (let i = 0; i < index; i++) {
      const el = list[i];
      if (el.localName !== 'p' || descendants(el, 't').some(t => t.textContent.trim()) || ['drawing', 'pict', 'object', 'br', 'sectPr', 'fldChar'].some(name => descendants(el, name).length)) return -1;
    }
    return index === 0 ? 0 : 1;
  }
  // La page de la première section, en pixels de mise en page : largeur, hauteur et marges (celles que l'éditeur écrira : au dixième de millimètre).
  function pageBoxOf(sect) {
    const size = kid(sect, 'pgSz');
    const page = pageOf(sect);
    const mmPx = 96 / 25.4;
    return { width: numAttr(size, 'w', 11906) * PX_PER_TWIP, height: numAttr(size, 'h', 16838) * PX_PER_TWIP, top: page.top * mmPx, right: page.right * mmPx, bottom: page.bottom * mmPx, left: page.left * mmPx };
  }
  function firstPageBox(ctx) {
    if (!ctx.pageBox) ctx.pageBox = pageBoxOf(ctx.firstSect);
    return ctx.pageBox;
  }
  // La place d'une image flottante de Word (`wp:anchor`) quand l'éditeur sait la reproduire : un calque (`data-layer`) posé en `left` / `top` depuis le coin de la feuille, devant le texte ou derrière lui
  // (`behindDoc`). Il faut : une image SANS habillage (`wp:wrapNone` : le texte passe dessous ou dessus, comme un calque), dans le corps du document (pas dans une case ni une zone d'en-tête), et une place connue :
  // « depuis la page », « depuis la marge » (ou la colonne) et « depuis le haut de la page » sont fixes, « depuis le paragraphe » ne l'est que pour le tout premier bloc du document, et la page doit être la première (rien
  // d'autre que des paragraphes vides avant). Sinon null : l'image reste posée dans le texte, et le compte rendu le dit.
  // Le repère et le décalage d'un axe tels que Word les écrit : { rel, align } ou { rel, off } (px) ; null quand le fichier n'en dit rien de lisible.
  const emuPx = el => { const n = Number(el && el.textContent); return Number.isFinite(n) ? n * PX_PER_EMU : null; };
  function anchorSpec(pos) {
    if (!pos) return null;
    const rel = attr(pos, 'relativeFrom');
    const align = kid(pos, 'align') ? kid(pos, 'align').textContent.trim() : '';
    if (align) return { rel, align };
    const off = emuPx(kid(pos, 'posOffset'));
    return off === null ? null : { rel, off: round2(off) };
  }
  // Où commence l'image sur un axe (px depuis le bord de la feuille) : `spans` donne, par repère de Word, d'où il part et sa taille ; null quand le repère n'est pas connu.
  function anchorStart(spec, spans, size) {
    const span = spec && spans[spec.rel];
    if (!span) return null;
    if (spec.align) {
      if (spec.align === 'left' || spec.align === 'top') return span.from;
      if (spec.align === 'center') return span.from + (span.size - size) / 2;
      if (spec.align === 'right' || spec.align === 'bottom') return span.from + span.size - size;
      return null;
    }
    return span.from + spec.off;
  }
  function placementOf(st, holder, widthPx, heightPx) {
    const ctx = st.ctx;
    if (st.part.zone) return zoneLayerOf(st, holder, widthPx, heightPx);
    if (!st.part.body || st.depth > 0 || !ctx.body || !ctx.firstSect || !kid(holder, 'wrapNone') || !(widthPx > 0) || !(heightPx > 0) || !ctx.at) return null;
    const lead = leadOf(ctx.at.container, ctx.at.index);
    const box = firstPageBox(ctx);
    const specOf = anchorSpec;
    const axis = (pos, spans, size) => anchorStart(specOf(pos), spans, size);
    const across = { from: box.left, size: box.width - box.left - box.right };
    const left = axis(kid(holder, 'positionH'), {
      column: across, margin: across, page: { from: 0, size: box.width }, leftMargin: { from: 0, size: box.left }, rightMargin: { from: box.width - box.right, size: box.right },
    }, widthPx);
    const down = { from: box.top, size: box.height - box.top - box.bottom };
    const spansV = { page: { from: 0, size: box.height }, margin: down, topMargin: { from: 0, size: box.top }, bottomMargin: { from: box.height - box.bottom, size: box.bottom } };
    // Depuis le paragraphe ou la ligne : le haut du paragraphe est le haut du texte de la page, seulement pour le tout premier bloc.
    if (lead === 0) { spansV.paragraph = { from: box.top, size: 0 }; spansV.line = spansV.paragraph; }
    const top = axis(kid(holder, 'positionV'), spansV, heightPx);
    const layer = /^(1|true|on)$/i.test(String(attr(holder, 'behindDoc') || '')) ? 'behind' : 'front';
    // Une place connue (le haut de la première page) se pose telle quelle ; sinon (un tampon après du texte, un « depuis le paragraphe » plus bas) l'éditeur la prend sur sa mise en page une fois le document posé
    // (`settleAnchors` : HeaderFooterPreview.settleImportedAnchors), d'après le repère que Word donne, gardé ici dans l'ordre des calques du document.
    const spec = { h: specOf(kid(holder, 'positionH')), v: specOf(kid(holder, 'positionV')), width: round2(widthPx), height: round2(heightPx) };
    if (!spec.h || !spec.v) return null;
    const known = lead >= 0 && left !== null && top !== null;
    return { layer, left: round2(known ? left : (left === null ? box.left : left)), top: round2(known ? top : box.top), spec };
  }
  // Une image flottante de l'en-tête ou du pied (le logo d'un papier à en-tête, « compte-rendu » calé à droite) : Word la pose sur la FEUILLE (depuis la page, la marge ou le haut du paragraphe de l'en-tête), indépendamment
  // du texte. La zone d'en-tête de l'éditeur ne sait que poser dans le texte ; l'image devient donc un calque « derrière le texte » répété sur chaque page (`data-repeat`, js/page-layer.js : le PDF la peint sur chaque
  // page, le Word exporté la remet dans son en-tête), posé dans le premier paragraphe du corps et mis en place par `settleImportedAnchors` d'après le repère de Word (`spec`). Sans habillage (`wrapNone`), ou avec un
  // habillage quand la zone n'a pas de texte à contourner. Null (l'image reste dans la zone, comptée) pour un repère qu'on ne sait pas poser : « depuis le paragraphe » d'un pied, « depuis le caractère », marges intérieures.
  function zoneLayerOf(st, holder, widthPx, heightPx) {
    const part = st.part;
    if (st.depth > 0 || !part.sect || !(widthPx > 0) || !(heightPx > 0)) return null;
    const h = anchorSpec(kid(holder, 'positionH'));
    let v = anchorSpec(kid(holder, 'positionV'));
    const margin = kid(part.sect, 'pgMar');
    // Le haut du paragraphe d'un en-tête est à la distance d'en-tête du bord de la feuille (le premier paragraphe : Word ne dit pas la hauteur de ceux d'avant).
    let verticalKnown = !!v;
    if (v && /^(paragraph|line)$/.test(v.rel)) {
      if (part.footer || v.align) verticalKnown = false;
      else v = { rel: 'page', off: round2(Math.abs(numAttr(margin, 'header', 708)) * PX_PER_TWIP + v.off) };
    } else if (v && !/^(page|margin|topMargin|bottomMargin)$/.test(v.rel)) verticalKnown = false;
    const box = pageBoxOf(part.sect);
    const across = { from: box.left, size: box.width - box.left - box.right };
    const down = { from: box.top, size: box.height - box.top - box.bottom };
    const horizontalKnown = !!h && /^(page|margin|column|leftMargin|rightMargin)$/.test(h.rel);
    const left = horizontalKnown ? anchorStart(h, { column: across, margin: across, page: { from: 0, size: box.width }, leftMargin: { from: 0, size: box.left }, rightMargin: { from: box.width - box.right, size: box.right } }, widthPx) : null;
    const top = verticalKnown ? anchorStart(v, { page: { from: 0, size: box.height }, margin: down, topMargin: { from: 0, size: box.top }, bottomMargin: { from: box.height - box.bottom, size: box.bottom } }, heightPx) : null;
    // Une image d'en-tête à habillage (haut et bas, carré, serré, traversant) : Word y contourne le TEXTE DU CORPS, sur chaque page ; sa boîte (marges d'habillage comprises) est gardée pour `headerClearOf`.
    // Cela vaut que l'en-tête porte du texte ou non, et que l'éditeur sache poser l'image en calque ou non : le corps descend sous elle de toute façon. Seule une place verticale inconnue empêche de le dire ;
    // un habillage « carré » dont la place à l'horizontale est inconnue est pris sur toute la largeur (le texte du corps ne passe pas à côté).
    const wrapKind = kid(holder, 'wrapTopAndBottom') ? 'tb' : kid(holder, ['wrapSquare', 'wrapTight', 'wrapThrough']) ? 'side' : '';
    if (wrapKind && !part.footer && top !== null) {
      const dist = name => Math.max(0, numAttr(holder, name, 0) * PX_PER_EMU);
      const at = left === null ? box.left : left;
      const reach = left === null ? across.size : widthPx;
      part.wraps.push({ kind: wrapKind, left: at - dist('distL'), right: at + reach + dist('distR'), top: top - dist('distT'), bottom: top + heightPx + dist('distB') });
    }
    if (!kid(holder, 'wrapNone') && part.hasText) return null;
    if (!h || !v || !horizontalKnown || !verticalKnown || left === null || top === null) return null;
    // Le bord que Word suit d'une page à l'autre : une image alignée à droite (ou posée depuis la marge de droite) reste au bord droit d'une page plus large, une image centrée au milieu ; les autres gardent leur distance au bord gauche.
    const anchor = h.rel === 'leftMargin' ? null : (h.rel === 'rightMargin' || h.align === 'right') ? 'right' : h.align === 'center' ? 'center' : null;
    return { zone: true, layer: 'behind', left: round2(left), top: round2(top), spec: { h: anchor ? Object.assign({}, h, { anchor }) : h, v, width: round2(widthPx), height: round2(heightPx) } };
  }
  // Jusqu'où le corps de la page doit descendre sous les images d'un en-tête qui l'habillent (distance depuis le haut de la feuille, en px de mise en page ; 0 quand rien ne le repousse). Word écarte le texte du corps des
  // images ancrées dans l'en-tête : « haut et bas » le fait toujours (le corps reprend sous l'image, sur CHAQUE page) ; « carré / serré / traversant » le fait quand l'espace libre à côté des images est trop étroit pour
  // une ligne (au plus FLOW_MIN_PX de large : les lignes passent sous les images). Un espace plus large reste à faire (le texte y coule : l'éditeur ne contourne pas une image de page).
  const FLOW_MIN_PX = 57;
  // La hauteur de paragraphes vides, comme Word la compte dans un en-tête : leur ligne (l'interligne de leur marque de paragraphe) et leurs espaces avant et après.
  function blankLinesPx(items) {
    return items.reduce((sum, item) => {
      const sp = item.spacing;
      if (!sp || sp.chars) return sum;
      const sizePx = (sp.sizePt || 10) * 96 / 72;
      return sum + (sp.format.lineHeight || 1.15) * sizePx + ((sp.format.spaceBefore || 0) + (sp.format.spaceAfter || 0)) * 96 / 72;
    }, 0);
  }
  function headerClearOf(part) {
    const box = pageBoxOf(part.sect);
    const marginTop = box.top;
    const bottoms = part.wraps.filter(w => w.kind === 'tb' && w.bottom > marginTop).map(w => w.bottom);
    if (part.blankBottomPx > marginTop) bottoms.push(part.blankBottomPx);
    const side = part.wraps.filter(w => w.kind === 'side' && w.bottom > marginTop);
    if (side.length) {
      const from = box.left;
      const to = box.width - box.right;
      const taken = side.map(w => [Math.max(from, w.left), Math.min(to, w.right)]).filter(span => span[1] > span[0]).sort((a, b) => a[0] - b[0]);
      let free = 0;
      let at = from;
      taken.forEach((span) => { free = Math.max(free, span[0] - at); at = Math.max(at, span[1]); });
      free = Math.max(free, to - at);
      if (free <= FLOW_MIN_PX) side.forEach(w => bottoms.push(w.bottom));
    }
    return bottoms.length ? round2(Math.max.apply(null, bottoms)) : 0;
  }
  // Une image à habillage « haut et bas » (`wp:wrapTopAndBottom`) : le texte ne passe jamais à côté, il reprend sous l'image. Dans le corps, elle devient un paragraphe à elle (`item.block`), AVANT le texte de son paragraphe d'ancrage,
  // calée comme Word la pose : { align: 'left' | 'center' | 'right', indentPt } (alignée, ou à sa distance du bord de la colonne). null ailleurs (une case, un en-tête) : elle reste dans le texte, comptée.
  function blockImageOf(st, holder, widthPx) {
    const ctx = st.ctx;
    if (!kid(holder, 'wrapTopAndBottom') || !st.part.body || st.depth > 0 || !ctx.firstSect || !(widthPx > 0)) return null;
    const posH = kid(holder, 'positionH');
    const align = posH && kid(posH, 'align') ? kid(posH, 'align').textContent.trim() : '';
    if (align === 'center') return { align: 'center', indentPt: 0 };
    if (align === 'right' || align === 'outside') return { align: 'right', indentPt: 0 };
    if (align === 'left' || align === 'inside' || !posH) return { align: 'left', indentPt: 0 };
    const offset = kid(posH, 'posOffset') ? Number(kid(posH, 'posOffset').textContent) * PX_PER_EMU : NaN;
    if (!Number.isFinite(offset)) return { align: 'left', indentPt: 0 };
    const box = firstPageBox(ctx);
    const rel = attr(posH, 'relativeFrom');
    const fromColumn = rel === 'page' ? offset - box.left : (rel === 'rightMargin' || rel === 'outsideMargin') ? null : offset;
    if (fromColumn === null) return { align: 'right', indentPt: 0 };
    return { align: 'left', indentPt: fromColumn > 6 ? round2(fromColumn * 0.75) : 0 };
  }
  // Une image flottante AVEC habillage du texte (carré, serré, traversant : `wp:wrapSquare|wrapTight|wrapThrough`) posée contre le bord gauche ou droit de la colonne, au niveau de son paragraphe : une image qui flotte dans l'éditeur
  // (`data-align` gauche ou droite : le texte l'entoure, le PDF et le Word exporté aussi). 'left' | 'right', ou null quand la place n'est pas celle-là (au milieu, loin de son paragraphe, dans une case, un en-tête).
  function floatSideOf(st, holder, widthPx) {
    const ctx = st.ctx;
    const wrap = kid(holder, ['wrapSquare', 'wrapTight', 'wrapThrough']);
    if (!wrap || !st.part.body || st.depth > 0 || !ctx.firstSect || !(widthPx > 0)) return null;
    const box = firstPageBox(ctx);
    const emu = el => { const n = Number(el && el.textContent); return Number.isFinite(n) ? n * PX_PER_EMU : null; };
    const posH = kid(holder, 'positionH');
    const posV = kid(holder, 'positionV');
    if (!posH || !posV) return null;
    // En hauteur : le haut du paragraphe ou de la ligne, à une ligne près (pas un repère de page ni de marge).
    const relV = attr(posV, 'relativeFrom');
    const offV = kid(posV, 'posOffset') ? emu(kid(posV, 'posOffset')) : 0;
    if (!/^(paragraph|line)$/.test(relV) || kid(posV, 'align') || offV === null || Math.abs(offV) > 24) return null;
    const text = String(attr(wrap, 'wrapText') || 'bothSides');
    const rel = attr(posH, 'relativeFrom');
    const spans = { column: { from: box.left, size: box.width - box.left - box.right }, margin: { from: box.left, size: box.width - box.left - box.right }, page: { from: 0, size: box.width } };
    const span = spans[rel];
    const align = kid(posH, 'align') ? kid(posH, 'align').textContent.trim() : '';
    let side = null;
    if (align === 'left' || align === 'inside') side = 'left';
    else if (align === 'right' || align === 'outside') side = 'right';
    else if (!align && span && kid(posH, 'posOffset') && emu(kid(posH, 'posOffset')) !== null) {
      // Contre un bord de la colonne : l'image touche (à 12 px près, la marge de l'éditeur) le bord gauche ou le bord droit.
      const x = span.from + emu(kid(posH, 'posOffset'));
      const colLeft = box.left;
      const colRight = box.width - box.right;
      if (Math.abs(x - colLeft) <= 12) side = 'left';
      else if (Math.abs(x + widthPx - colRight) <= 12) side = 'right';
    }
    // Le texte d'un seul côté dit où est l'image (`wrapText="left"` : texte à gauche, image à droite).
    if (text === 'left' && side === 'left') return null;
    if (text === 'right' && side === 'right') return null;
    return side;
  }
  // --- Les zones de texte (DrawingML : `wps:wsp` avec `w:txbxContent`) ------------------------------------------------------------------------------------------------------------
  // L'éditeur n'a pas de zone de texte dans un document : celle de Word est DESSINÉE (fond, trait, texte mis en forme, retournée en PNG) et reprise comme une image, posée à sa place de Word (calque) quand elle flotte sans
  // habillage, dans le texte sinon. Le texte n'y est plus modifiable : le compte rendu le dit (`textBoxes`). Le dessin se fait au moment où les images redessinées se posent (`settleRedraws`).
  const DML_SCHEME = { bg1: 'lt1', lt1: 'lt1', tx1: 'dk1', dk1: 'dk1', bg2: 'lt2', lt2: 'lt2', tx2: 'dk2', dk2: 'dk2', accent1: 'accent1', accent2: 'accent2', accent3: 'accent3', accent4: 'accent4', accent5: 'accent5', accent6: 'accent6', hlink: 'hlink', folHlink: 'folHlink' };
  // Une couleur de DrawingML (`srgbClr`, `schemeClr`, `sysClr`) avec ses retouches (`lumMod`, `lumOff`, `shade`, `tint` : sur la luminance, comme Word) en hexadécimal minuscule ; null sans couleur.
  function dmlColorOf(ctx, color) {
    if (!color) return null;
    let hex = '';
    if (color.localName === 'srgbClr') hex = attr(color, 'val') || '';
    else if (color.localName === 'sysClr') hex = attr(color, 'lastClr') || (attr(color, 'val') === 'window' ? 'ffffff' : '000000');
    else if (color.localName === 'schemeClr') hex = ctx.theme.colors[DML_SCHEME[attr(color, 'val')]] || '';
    else if (color.localName === 'prstClr') hex = VML_COLORS[String(attr(color, 'val') || '').toLowerCase()] || '';
    if (!HEX.test(hex)) return null;
    let rgb = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
    kids(color).forEach((mod) => {
      const v = numAttr(mod, 'val', NaN) / 100000;
      if (!Number.isFinite(v)) return;
      if (mod.localName === 'lumMod') rgb = lightnessMapped(rgb, l => l * v);
      else if (mod.localName === 'lumOff') rgb = lightnessMapped(rgb, l => l + v);
      else if (mod.localName === 'shade') rgb = lightnessMapped(rgb, l => l * v);
      else if (mod.localName === 'tint') rgb = lightnessMapped(rgb, l => l * v + 1 - v);
    });
    return rgb.map(c => ('0' + c.toString(16)).slice(-2)).join('');
  }
  // Une couleur unie de DrawingML (`a:solidFill` : `srgbClr`, `schemeClr`, `sysClr`) en hexadécimal minuscule ; null sans couleur (`noFill`, ou rien).
  function dmlColor(ctx, holder) {
    const fill = kid(holder, 'solidFill');
    return fill ? dmlColorOf(ctx, kids(fill)[0] || null) : null;
  }
  // Un dégradé linéaire de DrawingML (`a:gradFill`) : { angle (degrés, 0 = de gauche à droite), stops: [{ pos 0-1, color }] } ; un dégradé qui n'est pas linéaire se réduit à ses couleurs d'arrêt en travers ; null sans dégradé.
  function dmlGradient(ctx, holder) {
    const grad = kid(holder, 'gradFill');
    const list = grad && kid(grad, 'gsLst');
    if (!list) return null;
    const stops = kids(list, 'gs').map(gs => ({ pos: numAttr(gs, 'pos', 0) / 100000, color: dmlColorOf(ctx, kids(gs)[0] || null) })).filter(stop => stop.color);
    if (stops.length < 2) return stops.length ? { angle: 0, stops: [stops[0], Object.assign({}, stops[0], { pos: 1 })] } : null;
    const lin = kid(grad, 'lin');
    return { angle: lin ? numAttr(lin, 'ang', 0) / 60000 : 90, stops };
  }
  // Les paragraphes du texte d'une zone (ceux d'un contrôle de contenu compris) : chacun { align, before, after, line, runs: [{ text, b, i, u, size, color, family }] }, tailles en points.
  function textBoxParagraphs(st, content) {
    const ctx = st.ctx;
    const out = [];
    const walk = (holder) => kids(holder).forEach((c) => {
      if (c.localName === 'sdt') { walk(kid(c, 'sdtContent') || c); return; }
      if (c.localName !== 'p') return;
      const pPr = kid(c, 'pPr');
      const resolved = resolveParagraph(ctx, pPr, []);
      const spacing = resolved.p.spacing || {};
      const line = Number(spacing.line);
      const runs = [];
      descendants(c, 'r').forEach((run) => {
        const r = resolveRun(ctx, resolved.r, kid(run, 'rPr'));
        let text = '';
        kids(run).forEach((part) => {
          if (part.localName === 't') text += part.textContent;
          else if (part.localName === 'tab') text += '    ';
          else if (part.localName === 'br' || part.localName === 'cr') text += '\n';
          else if (part.localName === 'noBreakHyphen') text += '-';
        });
        if (!text) return;
        if (isOn(r.caps)) text = text.toUpperCase();
        const color = colorOf(ctx.theme, r.color);
        runs.push({ text, b: isOn(r.b) || isHeavyFont(ctx, r), i: isOn(r.i), u: !!(r.u && !/^none$/i.test(String(r.u.val || 'single'))), size: r.sz ? Number(r.sz.val) / 2 : 10, color: color || '000000', family: fontOf(ctx, r) || '' });
      });
      out.push({
        align: alignOf(resolved.p, false) || 'left',
        before: spacing.before !== undefined ? twipsToPt(spacing.before) : 0, after: spacing.after !== undefined ? twipsToPt(spacing.after) : 0,
        lineRatio: spacing.lineRule === undefined || spacing.lineRule === 'auto' ? (Number.isFinite(line) && line > 0 ? line / 240 : 1) : 1,
        runs, markSize: resolved.r.sz ? Number(resolved.r.sz.val) / 2 : 10,
      });
    });
    walk(content);
    return out;
  }
  // Les formes que l'éditeur dessine sans texte : rectangle, rectangle à coins arrondis, ellipse, trait (la forme prédéfinie `a:prstGeom`) ; toute autre (flèche, étoile, bulle...) reste comptée parmi les formes perdues quand elle n'a pas de texte.
  const SHAPE_KINDS = { rect: 'rect', flowChartProcess: 'rect', roundRect: 'roundRect', ellipse: 'ellipse', flowChartConnector: 'ellipse', line: 'line', straightConnector1: 'line' };
  // La couleur et le trait que Word donne à une forme qui n'en écrit pas (`wps:style` : `fillRef`, `lnRef` vers le thème) : le remplissage plein de la couleur d'accent, le trait d'un point foncé.
  function styleRefOf(ctx, wsp, name) {
    const ref = kid(kid(wsp, 'style'), name);
    if (!ref || !(numAttr(ref, 'idx', 0) > 0)) return null;
    return { idx: numAttr(ref, 'idx', 0), color: dmlColorOf(ctx, kids(ref)[0] || null) };
  }
  // Ce qu'il faut pour dessiner une zone de texte ou une forme : { width, height, fill, gradient, line, lineWidth, dash, insets, anchor, paragraphs, shape, flipH, flipV, radius } (px de mise en page), ou null : sans texte et sans forme que
  // l'éditeur dessine (une forme sans texte reste comptée parmi les formes), tournée, ou hors des mesures permises.
  function textBoxOf(st, data, widthPx, heightPx) {
    const wsp = descendants(data, 'wsp')[0];
    if (!wsp) return null;
    const ctx = st.ctx;
    const content = descendants(wsp, 'txbxContent')[0];
    const spPr = kid(wsp, 'spPr');
    const paragraphs = content ? textBoxParagraphs(st, content) : [];
    const hasText = paragraphs.some(p => p.runs.some(run => run.text.trim()));
    const geometry = attr(kid(spPr, 'prstGeom'), 'prst') || 'rect';
    const kind = SHAPE_KINDS[geometry] || null;
    const xfrm = kid(spPr, 'xfrm');
    if (!hasText && (!kind || numAttr(xfrm, 'rot', 0) % 21600000 !== 0)) return null;
    const isLine = kind === 'line';
    const body = kid(wsp, 'bodyPr');
    const inset = (name, fallback) => (body && attr(body, name) !== null && attr(body, name) !== undefined ? Number(attr(body, name)) : fallback) * PX_PER_EMU;
    const ln = kid(spPr, 'ln');
    const flag = name => /^(1|true)$/i.test(String(attr(xfrm, name) || ''));
    // Le trait : celui que la forme écrit (`a:ln`), sinon celui de son style de thème (sauf une zone de texte, que Word pose sans trait quand elle n'en écrit pas).
    const lineStyle = !ln || (!kid(ln, 'solidFill') && !kid(ln, 'noFill')) ? styleRefOf(ctx, wsp, 'lnRef') : null;
    const lineColor = ln && kid(ln, 'solidFill') ? dmlColor(ctx, ln) : (lineStyle && lineStyle.color ? lineStyle.color : null);
    const lineWidth = lineColor ? Math.max(0.75, round2((ln && attr(ln, 'w') !== null ? numAttr(ln, 'w', 9525) : (lineStyle ? 6350 * lineStyle.idx : 9525)) * PX_PER_EMU)) : 0;
    const fillStyle = spPr && !kid(spPr, 'noFill') && !kid(spPr, 'solidFill') && !kid(spPr, 'gradFill') && !kid(spPr, 'blipFill') && !kid(spPr, 'pattFill') ? styleRefOf(ctx, wsp, 'fillRef') : null;
    const gradient = spPr && !kid(spPr, 'noFill') ? dmlGradient(ctx, spPr) : null;
    const dash = ln && kid(ln, 'prstDash') ? attr(kid(ln, 'prstDash'), 'val') : '';
    // Les mesures : un trait peut n'avoir ni largeur ni hauteur (un filet horizontal) ; le dessin garde au moins la largeur du trait.
    const widthOk = isLine ? widthPx >= 0 : widthPx > 4;
    const heightOk = isLine ? heightPx >= 0 : heightPx > 4;
    if (!widthOk || !heightOk || widthPx > 3000 || heightPx > 3000 || (isLine && widthPx < 1 && heightPx < 1)) return null;
    if (!hasText && !isLine && !lineColor && !gradient && !(spPr && kid(spPr, 'solidFill')) && !fillStyle) return null;
    const width = round2(Math.max(widthPx, isLine ? Math.max(1, lineWidth) : 0));
    const height = round2(Math.max(heightPx, isLine ? Math.max(1, lineWidth) : 0));
    const adj = kid(kid(spPr, 'prstGeom'), 'avLst');
    const radiusGuide = adj ? kids(adj, 'gd').find(gd => attr(gd, 'name') === 'adj') : null;
    const radius = radiusGuide ? Math.min(0.5, Math.max(0, Number(String(attr(radiusGuide, 'fmla') || '').replace(/[^\d.-]/g, '')) / 100000 || 0.16667)) : 0.16667;
    return {
      width, height, fill: spPr && !kid(spPr, 'noFill') && !gradient ? (dmlColor(ctx, spPr) || (fillStyle && fillStyle.color) || null) : null, gradient,
      line: lineColor, lineWidth, dash, shape: kind || 'rect', flipH: flag('flipH'), flipV: flag('flipV'), radius,
      insets: { left: inset('lIns', 91440), top: inset('tIns', 45720), right: inset('rIns', 91440), bottom: inset('bIns', 45720) },
      anchor: (body && attr(body, 'anchor')) || 't', paragraphs: hasText ? paragraphs : [],
    };
  }
  // L'image d'une zone de texte : un repère que `settleRedraws` remplace par le dessin ; la zone flottante sans habillage dont la place se sait devient un calque (comme une image flottante).
  function textBoxHtml(st, box, alt, widthPx, placed, side) {
    const ctx = st.ctx;
    if (placed && placed.spec && !placed.zone) ctx.anchors.push(placed.spec);
    const rank = ctx.redraws.length;
    ctx.redraws.push({ src: '', textBox: box, straightPx: widthPx, uses: 1 });
    const declarations = ['width: ' + fixed(widthPx) + 'px'];
    if (placed) declarations.push('left: ' + fixed(placed.left) + 'px', 'top: ' + fixed(placed.top) + 'px');
    const html = '<img class="editor-image" src="' + REDRAW_MARK + rank + '" alt="' + escAttr(alt || '') + '"' + (placed ? ' data-layer="' + placed.layer + '"' + (placed.zone ? ' data-repeat="true"' : '') : '') + (placed && placed.spec && !placed.zone ? anchorAttr(placed.spec) : '') + (side ? ' data-align="' + side + '"' : '') + ' style="' + declarations.join('; ') + '">';
    return placed && placed.zone ? zoneLayerKept(st, html, placed) : html;
  }
  // Le contour de la forme (`box.shape`) sur le canvas, à `inset` du bord : un rectangle, un rectangle à coins arrondis, une ellipse ou un trait (horizontal, vertical, ou en diagonale selon ses retournements).
  function shapePath(g, box, inset) {
    const w = box.width;
    const h = box.height;
    g.beginPath();
    if (box.shape === 'ellipse') g.ellipse(w / 2, h / 2, Math.max(0.5, w / 2 - inset), Math.max(0.5, h / 2 - inset), 0, 0, Math.PI * 2);
    else if (box.shape === 'roundRect') {
      const r = Math.max(0, Math.min(w, h) * box.radius);
      const x0 = inset; const y0 = inset; const x1 = w - inset; const y1 = h - inset;
      g.moveTo(x0 + r, y0); g.lineTo(x1 - r, y0); g.arcTo(x1, y0, x1, y0 + r, r); g.lineTo(x1, y1 - r); g.arcTo(x1, y1, x1 - r, y1, r); g.lineTo(x0 + r, y1); g.arcTo(x0, y1, x0, y1 - r, r); g.lineTo(x0, y0 + r); g.arcTo(x0, y0, x0 + r, y0, r); g.closePath();
    } else if (box.shape === 'line') {
      const flat = h <= Math.max(2, box.lineWidth * 1.01);
      const upright = w <= Math.max(2, box.lineWidth * 1.01);
      const x1 = upright ? w / 2 : (box.flipH ? w : 0); const x2 = upright ? w / 2 : (box.flipH ? 0 : w);
      const y1 = flat ? h / 2 : (box.flipV ? h : 0); const y2 = flat ? h / 2 : (box.flipV ? 0 : h);
      g.moveTo(x1, y1); g.lineTo(x2, y2);
    } else g.rect(inset, inset, Math.max(0, w - 2 * inset), Math.max(0, h - 2 * inset));
  }
  // Le fond (`fill` = true : uni ou dégradé linéaire) ou le trait (tiret compris) de la forme.
  function paintShape(g, box, fill) {
    if (fill) {
      if (box.shape === 'line' || (!box.fill && !box.gradient)) return;
      if (box.gradient) {
        const angle = (box.gradient.angle || 0) * Math.PI / 180;
        const dx = Math.cos(angle); const dy = Math.sin(angle);
        const length = Math.abs(box.width * dx) + Math.abs(box.height * dy);
        const cx = box.width / 2; const cy = box.height / 2;
        const gradient = g.createLinearGradient(cx - dx * length / 2, cy - dy * length / 2, cx + dx * length / 2, cy + dy * length / 2);
        box.gradient.stops.forEach(stop => gradient.addColorStop(Math.min(1, Math.max(0, stop.pos)), '#' + stop.color));
        g.fillStyle = gradient;
      } else g.fillStyle = '#' + box.fill;
      shapePath(g, box, 0);
      g.fill();
      return;
    }
    if (!(box.line && box.lineWidth > 0)) return;
    g.strokeStyle = '#' + box.line;
    g.lineWidth = box.lineWidth;
    const unit = box.lineWidth;
    const dashes = { dash: [4, 3], sysDash: [3, 1], dot: [1, 1], sysDot: [1, 1], lgDash: [8, 3], dashDot: [4, 3, 1, 3], lgDashDot: [8, 3, 1, 3] }[box.dash];
    g.setLineDash(dashes ? dashes.map(n => n * unit) : []);
    shapePath(g, box, box.shape === 'line' ? 0 : box.lineWidth / 2);
    g.stroke();
    g.setLineDash([]);
  }
  // Le dessin d'une zone de texte en PNG (au double de sa taille, pour rester net) : le fond, le trait, puis les lignes du texte, coupées aux mots, alignées et posées en haut, au milieu ou en bas comme Word ; null
  // quand le navigateur ne sait pas dessiner.
  function renderTextBox(box) {
    if (typeof document === 'undefined') return null;
    const SCALE = 2;
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(box.width * SCALE);
    canvas.height = Math.ceil(box.height * SCALE);
    const g = canvas.getContext('2d');
    if (!g) return null;
    g.scale(SCALE, SCALE);
    paintShape(g, box, true);
    const PT = 96 / 72;
    const fontOf1 = run => (run.i ? 'italic ' : '') + (run.b ? 'bold ' : '') + fixed(run.size * PT) + 'px ' + (run.family ? '"' + run.family.replace(/["']/g, '') + '", ' : '') + 'Arial, Helvetica, sans-serif';
    const maxWidth = Math.max(8, box.width - box.insets.left - box.insets.right);
    // Les lignes : { segments: [{ text, run, width }], height, width, align, gapBefore, gapAfter }.
    const lines = [];
    box.paragraphs.forEach((para) => {
      let current = null;
      const open = () => { current = { segments: [], width: 0, size: para.markSize, align: para.align, ratio: para.lineRatio, before: lines.length && !lines.some(l => l.paragraph === para) ? para.before : (lines.some(l => l.paragraph === para) ? 0 : para.before), paragraph: para, after: 0 }; lines.push(current); };
      open();
      if (!para.runs.length) { current.size = para.markSize; }
      para.runs.forEach((run) => {
        run.text.split('\n').forEach((piece, pieceIndex) => {
          if (pieceIndex > 0) open();
          g.font = fontOf1(run);
          (piece.match(/\S+\s*|\s+/g) || []).forEach((word) => {
            const width = g.measureText(word).width;
            const trimmed = g.measureText(word.replace(/\s+$/, '')).width;
            if (current.width + trimmed > maxWidth && current.segments.length) open();
            current.segments.push({ text: word, run, width });
            current.width += width;
            current.size = Math.max(current.size, run.size);
          });
        });
      });
      if (lines.length) lines[lines.length - 1].after = para.after;
    });
    lines.forEach((line) => { line.height = line.size * PT * 1.2 * line.ratio; });
    const total = lines.reduce((sum, line, index) => sum + (index === 0 ? 0 : line.before * PT) + line.height + (index === lines.length - 1 ? 0 : (lines[index + 1].paragraph !== line.paragraph ? line.after * PT : 0)), 0);
    const room = box.height - box.insets.top - box.insets.bottom;
    let y = box.insets.top + (box.anchor === 'ctr' ? Math.max(0, (room - total) / 2) : box.anchor === 'b' ? Math.max(0, room - total) : 0);
    lines.forEach((line, index) => {
      if (index > 0) y += (lines[index - 1].paragraph !== line.paragraph ? lines[index - 1].after * PT : 0) + (lines[index - 1].paragraph !== line.paragraph ? line.before * PT : 0);
      const trailing = line.segments.length ? line.segments[line.segments.length - 1].text.length - line.segments[line.segments.length - 1].text.replace(/\s+$/, '').length : 0;
      const shown = line.width - (trailing && line.segments.length ? g.measureText(' ').width * 0 : 0);
      let x = box.insets.left + (line.align === 'center' ? (maxWidth - shown) / 2 : line.align === 'right' ? maxWidth - shown : 0);
      const baseline = y + (line.height - line.size * PT * 1.117) / 2 + line.size * PT * 0.905;
      line.segments.forEach((segment) => {
        g.font = fontOf1(segment.run);
        g.fillStyle = '#' + segment.run.color;
        g.textBaseline = 'alphabetic';
        g.fillText(segment.text, x, baseline);
        if (segment.run.u) { g.fillRect(x, baseline + 1.5, g.measureText(segment.text.replace(/\s+$/, '')).width, Math.max(1, segment.run.size * PT / 14)); }
        x += segment.width;
      });
      y += line.height;
    });
    paintShape(g, box, false);
    try { return canvas.toDataURL('image/png'); } catch (e) { return null; }
  }
  // Le repère d'un tableau de chiffres au rang d'un paragraphe : il remplace un graphique que le module ne dessine pas (`chartHtml`) ; le paragraphe se coupe là et le tableau prend sa place (`paragraphItems`).
  const CHART_TABLE_MARK = '<!--pp-chart-table-->';
  // Un graphique de Word : le VRAI graphique (le nœud « image » du module de Grist BI, avec ses chiffres), posé dans le texte comme une image (habillage carré : flotte à droite ou à gauche ; haut et bas : son paragraphe) ; quand
  // le module ne le dessine pas (le widget seul, nuage de points, radar...), le tableau de ses chiffres à la même place ; null quand sa partie ne se lit pas (le graphique reste compté « non repris »).
  function chartHtml(st, holder, data, widthPx, heightPx, alt) {
    const ctx = st.ctx;
    const chart = st.part.charts && st.part.charts.get(relAttr(descendants(data, 'chart')[0], 'id'));
    if (!chart) return null;
    const { model, made, size } = chart;
    ctx.charts.push(model);
    if (!(made && made.ok)) {
      st.chartTable = OoxmlChart.figuresTable(model).html;
      return CHART_TABLE_MARK;
    }
    model.drawn = true;
    const width = widthPx > 0 ? widthPx : size.w;
    const height = heightPx > 0 ? heightPx : size.h;
    const side = holder.localName === 'anchor' ? floatSideOf(st, holder, width) : null;
    const block = holder.localName === 'anchor' && !side ? blockImageOf(st, holder, width) : null;
    if (holder.localName === 'anchor' && !side && !block) count(ctx, 'floatingImages');
    if (model.series.some(entry => entry.pointColors)) count(ctx, 'chartColors');
    st.blockImage = block;
    return ChartEntry.importedHtml(made.attrs, width, height, alt, side ? ' data-align="' + side + '"' : '');
  }
  // Un dessin (`w:drawing`) : une image en ligne ou flottante (posée en ligne, comptée), sinon un objet que l'éditeur ne sait pas reprendre, compté.
  function drawingHtml(st, drawing) {
    const holder = kid(drawing, ['inline', 'anchor']);
    if (!holder) return '';
    const ctx = st.ctx;
    const data = descendants(holder, 'graphicData')[0];
    const uri = attr(data, 'uri') || '';
    const extent = kid(holder, 'extent');
    const widthPx = numAttr(extent, 'cx', 0) * PX_PER_EMU;
    const heightPx = numAttr(extent, 'cy', 0) * PX_PER_EMU;
    const docPr = kid(holder, 'docPr');
    if (GRAPHIC.picture.test(uri)) {
      const blip = descendants(data, 'blip')[0];
      const rId = relAttr(blip, 'embed') || relAttr(blip, 'link');
      const reshape = reshapeOf(descendants(data, 'srcRect')[0], descendants(data, 'xfrm')[0], widthPx, heightPx, effectsOf(ctx, blip)) || stretchOf(st, rId, widthPx, heightPx);
      // Une image flottante SANS habillage dont la place se sait (le haut de la première page : un logo d'en-tête de lettre) devient un calque ; une autre est posée dans le texte, et comptée.
      const placed = holder.localName === 'anchor' ? placementOf(st, holder, reshape ? turnedWidth(widthPx, heightPx, reshape.turn) : widthPx, heightPx) : null;
      const side = holder.localName === 'anchor' && !placed ? floatSideOf(st, holder, reshape ? turnedWidth(widthPx, heightPx, reshape.turn) : widthPx) : null;
      const block = holder.localName === 'anchor' && !placed && !side ? blockImageOf(st, holder, reshape ? turnedWidth(widthPx, heightPx, reshape.turn) : widthPx) : null;
      if (holder.localName === 'anchor' && !placed && !side && !block) count(ctx, 'floatingImages');
      const html = imageHtml(st, rId, reshape ? turnedWidth(widthPx, heightPx, reshape.turn) : widthPx, attr(docPr, 'descr') || attr(docPr, 'title') || '', reshape, widthPx, placed, side);
      st.blockImage = html ? block : null;
      return html;
    }
    if (GRAPHIC.shape.test(uri)) {
      const box = textBoxOf(st, data, widthPx, heightPx);
      if (box) {
        const placed = holder.localName === 'anchor' ? placementOf(st, holder, widthPx, heightPx) : null;
        // Comme une image : habillage carré = flotte à droite ou à gauche du texte, haut et bas = son propre paragraphe ; sinon posée dans le texte, et comptée.
        const side = holder.localName === 'anchor' && !placed ? floatSideOf(st, holder, widthPx) : null;
        const block = holder.localName === 'anchor' && !placed && !side ? blockImageOf(st, holder, widthPx) : null;
        if (holder.localName === 'anchor' && !placed && !side && !block) count(ctx, 'floatingImages');
        if (box.paragraphs.length) count(ctx, 'textBoxes');
        const html = textBoxHtml(st, box, attr(docPr, 'descr') || attr(docPr, 'title') || '', widthPx, placed, side);
        st.blockImage = html ? block : null;
        return html;
      }
    }
    if (GRAPHIC.chart.test(uri)) {
      const html = chartHtml(st, holder, data, widthPx, heightPx, attr(docPr, 'descr') || attr(docPr, 'title') || '');
      if (html) return html;
      count(ctx, 'charts');
    } else if (GRAPHIC.diagram.test(uri)) count(ctx, 'diagrams');
    else count(ctx, 'shapes');
    return '';
  }
  // Les retouches d'une image du dessin à l'ancienne (`v:imagedata` : `grayscale`, `bilevel`, et `gain` / `blacklevel` en 16.16 quand ils portent un « f », le contraste et la luminosité de Word 2003) ; null sans retouche.
  function vmlEffectsOf(image) {
    const number = (name, fallback) => {
      const raw = String(image.getAttribute(name) || '').trim();
      if (!raw) return fallback;
      const value = parseFloat(raw);
      return Number.isFinite(value) ? (/f$/i.test(raw) ? value / 65536 : value) : fallback;
    };
    const flag = name => /^(t|true|1|on)$/i.test(String(image.getAttribute(name) || '').trim());
    const fx = {};
    if (flag('grayscale')) fx.gray = true;
    if (flag('bilevel')) fx.bilevel = 0.5;
    const gain = number('gain', 1);
    const black = number('blacklevel', 0);
    if (Math.abs(gain - 1) > 1e-4 || Math.abs(black) > 1e-4) fx.lin = [Math.round(gain * 10000) / 10000, Math.round((0.5 - gain / 2 + black) * 10000) / 10000];
    return ImageIo.effectsOf(fx);
  }
  // Une image ou une forme du dessin à l'ancienne (VML, `w:pict`) : l'image si elle en est une, sinon un filigrane ou une forme, comptés.
  function pictureHtml(st, pict) {
    const ctx = st.ctx;
    const image = descendants(pict, 'imagedata')[0];
    if (image) {
      const rId = relAttr(image, 'id');
      const shape = image.parentNode;
      const style = (shape && shape.getAttribute && shape.getAttribute('style')) || '';
      const w = /(?:^|;)\s*width\s*:\s*([\d.]+)\s*(pt|px|in|cm|mm)?/i.exec(style);
      const tall = /(?:^|;)\s*height\s*:\s*([\d.]+)\s*(pt|px|in|cm|mm)?/i.exec(style);
      const unit = { pt: 96 / 72, px: 1, in: 96, cm: 96 / 2.54, mm: 96 / 25.4 };
      const widthPx = w ? Number(w[1]) * (unit[(w[2] || 'pt').toLowerCase()] || 1) : 0;
      const heightPx = tall ? Number(tall[1]) * (unit[(tall[2] || 'pt').toLowerCase()] || 1) : 0;
      const id = (shape && shape.getAttribute && shape.getAttribute('id')) || '';
      if (/PowerPlusWaterMarkObject/i.test(id)) { count(ctx, 'watermark'); return ''; }
      const vml = vmlEffectsOf(image);
      const stretched = stretchOf(st, rId, widthPx, heightPx);
      const reshape = vml ? Object.assign({ turn: 0, flipH: false, flipV: false }, stretched || {}, { effects: vml }) : stretched || false;
      return imageHtml(st, rId, widthPx, '', reshape, widthPx);
    }
    const marks = descendants(pict, 'shape').filter(shape => /PowerPlusWaterMarkObject/i.test(shape.getAttribute('id') || ''));
    if (marks.length) {
      // Un filigrane texte devient celui de la page de l'éditeur (un seul : le premier lu, les en-têtes de première page et ordinaire le répètent) ; un autre est compté.
      const mark = watermarkOf(marks[0]);
      if (mark && !ctx.watermark) ctx.watermark = mark; else if (!mark) count(ctx, 'watermark');
    } else count(ctx, 'shapes');
    return '';
  }
  // Le filigrane texte de Word (dessin à l'ancienne : `v:shape` « PowerPlusWaterMarkObject » avec un `v:textpath`) : { text, angle, color, opacity } à la forme de PageLayout.normalizeWatermark, ou null (un filigrane image).
  const VML_COLORS = { silver: 'c0c0c0', gray: '808080', grey: '808080', black: '000000', white: 'ffffff', red: 'ff0000', blue: '0000ff', green: '008000', yellow: 'ffff00', lightgray: 'd3d3d3', lightgrey: 'd3d3d3', darkgray: 'a9a9a9', darkgrey: 'a9a9a9', orange: 'ffa500', navy: '000080', maroon: '800000', purple: '800080', teal: '008080' };
  function watermarkOf(shape) {
    const path = descendants(shape, 'textpath')[0];
    const text = path ? String(path.getAttribute('string') || '').replace(/\s+/g, ' ').trim() : '';
    if (!text) return null;
    const fill = String(shape.getAttribute('fillcolor') || '').trim().toLowerCase().replace(/\s*\[.*\]\s*$/, '');
    const hex = /^#?([0-9a-f]{6})$/.exec(fill);
    const color = '#' + (hex ? hex[1] : VML_COLORS[fill] || '808080');
    const rawOpacity = String((descendants(shape, 'fill')[0] || { getAttribute: () => '' }).getAttribute('opacity') || '').trim();
    let opacity = rawOpacity ? parseFloat(rawOpacity) : 1;
    if (/f$/i.test(rawOpacity)) opacity /= 65536;
    if (!Number.isFinite(opacity)) opacity = 1;
    const rotation = /rotation\s*:\s*(-?[\d.]+)/i.exec(shape.getAttribute('style') || '');
    const turned = rotation ? Number(rotation[1]) % 360 !== 0 : false;
    return { text, angle: turned ? 'diagonal' : 'horizontal', color, opacity: Math.min(1, Math.max(0.05, Math.round(opacity * 100) / 100)) };
  }
  function symbolOf(font, char) {
    const code = parseInt(char, 16);
    if (!Number.isFinite(code)) return '';
    const table = SYMBOL_CHARS[String(font || '').toLowerCase().replace(/\s*\d+$/, '')];
    const hex = ('0' + (code & 0xFF).toString(16)).slice(-2).toUpperCase();
    return table && table[hex] ? table[hex] : '';
  }
  const noteMarker = (ctx, text) => {
    ctx.noteCounter += 1;
    return '<sup class="footnote-ref-marker" data-note-id="fn-' + Date.now().toString(36) + 'w' + ctx.noteCounter + '" data-note-text="' + escAttr(text) + '"></sup>';
  };

  // --- Modifications suivies et commentaires ------------------------------------------------------------------------------------------------------------------------------------------------
  // Une insertion ou une suppression suivie de Word (`w:ins`, `w:del`, et leurs déplacements) reste une modification EN ATTENTE de l'éditeur (js/track-changes.js : `<ins data-id>` / `<del data-id>`), avec son
  // auteur et sa date dans les métadonnées du suivi ; une même révision de Word (même numéro) n'est qu'une modification. Les modifications de mise en forme ou de structure, que l'éditeur ne suit pas, sont acceptées
  // et comptées (`countLostRevisions`).
  const MAX_REVISIONS = 5000;
  function trackOf(ctx, el, kind) {
    const wordId = attr(el, 'id');
    const key = kind + ':' + (wordId === null ? 'n' + (ctx.revisionAnon += 1) : wordId);
    let id = ctx.revisions.get(key);
    if (!id) {
      if (ctx.revisions.size >= MAX_REVISIONS) { count(ctx, 'trackedChanges'); return null; }
      id = ctx.revisions.size + 1;
      ctx.revisions.set(key, id);
      const meta = { author: null };
      const name = String(attr(el, 'author') || '').trim();
      if (name) meta.authorName = name.slice(0, 120);
      const time = Date.parse(attr(el, 'date') || '');
      meta.createdAt = Number.isFinite(time) ? new Date(time).toISOString() : null;
      ctx.suivi[id] = meta;
    }
    return { kind, id };
  }
  const LOST_REVISIONS = ['rPrChange', 'pPrChange', 'sectPrChange', 'tblPrChange', 'tcPrChange', 'trPrChange', 'tblGridChange', 'tblPrExChange', 'numberingChange', 'cellIns', 'cellDel', 'cellMerge'];
  function countLostRevisions(ctx, body) {
    let lost = 0;
    LOST_REVISIONS.forEach((name) => { lost += descendants(body, name).length; });
    ['ins', 'del', 'moveFrom', 'moveTo'].forEach((name) => descendants(body, name).forEach((el) => { const parent = el.parentNode && el.parentNode.localName; if (parent === 'rPr' || parent === 'trPr') lost += 1; }));
    if (lost) count(ctx, 'trackedChanges', lost);
  }
  // Un commentaire de Word (`word/comments.xml`) et ses réponses (`commentsExtended.xml` : le parent d'une réponse, l'état « résolu ») : un FIL de l'éditeur (js/comments.js) - la marque `comment-mark` sur le passage,
  // les messages (auteur, texte, date) rangés pour la table des fils quand le document aura un numéro. Les réponses rejoignent le fil du commentaire qu'elles suivent. Un commentaire sans passage de texte n'a rien à marquer :
  // il est compté.
  const MAX_THREADS = 1000;
  const plainText = (paragraph) => {
    let out = '';
    const walk = (el) => kids(el).forEach((c) => {
      if (c.localName === 't') out += c.textContent; else if (c.localName === 'tab') out += '\t'; else if (c.localName === 'br' || c.localName === 'cr') out += '\n'; else walk(c);
    });
    walk(paragraph);
    return out;
  };
  async function readComments(ctx, pkg, commentsPath, extendedPath) {
    const doc = commentsPath ? await pkg.xml(commentsPath) : null;
    if (!doc) return;
    const entries = [];
    kids(doc.documentElement, 'comment').forEach((el) => {
      const paragraphs = descendants(el, 'p');
      const time = Date.parse(attr(el, 'date') || '');
      const last = paragraphs[paragraphs.length - 1];
      entries.push({
        wordId: attr(el, 'id'), auteur: String(attr(el, 'author') || '').trim(), creeLe: new Date(Number.isFinite(time) ? time : Date.now()).toISOString(),
        texte: paragraphs.map(plainText).join('\n').replace(/\s+$/, '').replace(/^\s+/, ''), paraId: last ? attr(last, 'paraId') : null,
      });
    });
    const extended = new Map();
    const ext = extendedPath ? await pkg.xml(extendedPath) : null;
    if (ext) descendants(ext.documentElement, 'commentEx').forEach((x) => extended.set(attr(x, 'paraId'), { parent: attr(x, 'paraIdParent'), done: /^(1|true)$/i.test(String(attr(x, 'done') || '')) }));
    const byPara = new Map(entries.filter(e => e.paraId).map(e => [e.paraId, e]));
    const rootOf = (entry) => {
      let cur = entry;
      for (let guard = 0; guard < 50; guard++) {
        const info = extended.get(cur.paraId);
        const parent = info && info.parent ? byPara.get(info.parent) : null;
        if (!parent || parent === cur) break;
        cur = parent;
      }
      return cur;
    };
    const stamp = Date.now().toString(36);
    const threads = new Map();
    entries.forEach((entry) => {
      if (entry.wordId === null || !entry.texte) return;
      const root = rootOf(entry);
      let thread = threads.get(root);
      if (!thread) {
        if (threads.size >= MAX_THREADS) { count(ctx, 'comments'); return; }
        const info = extended.get(root.paraId);
        thread = { id: 'cm-' + stamp + 'w' + (threads.size + 1), resolved: !!(info && info.done), messages: [], anchored: false };
        threads.set(root, thread);
        ctx.threads.push(thread);
      }
      thread.messages.push({ auteur: entry.auteur, texte: entry.texte, creeLe: entry.creeLe });
      ctx.comments.set(entry.wordId, { thread });
    });
    ctx.threads.forEach(thread => thread.messages.sort((a, b) => String(a.creeLe).localeCompare(String(b.creeLe))));
  }
  // Les fils dont le passage est ouvert à cet endroit du texte (`w:commentRangeStart` lu, `w:commentRangeEnd` pas encore) : [{ id, resolved }] dans l'ordre des numéros, ou null.
  function openComments(ctx) {
    if (!ctx.openComments.size) return null;
    const seen = new Map();
    ctx.openComments.forEach((wordId) => {
      const info = ctx.comments.get(wordId);
      if (info && !seen.has(info.thread.id)) { seen.set(info.thread.id, { id: info.thread.id, resolved: info.thread.resolved }); info.thread.anchored = true; }
    });
    return seen.size ? Array.from(seen.values()).sort((a, b) => (a.id < b.id ? -1 : 1)) : null;
  }
  function commentRange(ctx, el) {
    const id = attr(el, 'id');
    if (id === null) return;
    if (el.localName === 'commentRangeStart') { if (ctx.comments.has(id)) ctx.openComments.add(id); } else ctx.openComments.delete(id);
  }

  // Une série de caractères (`w:r`).
  const DELETED_PARTS = new Set(['delText', 't', 'tab', 'br', 'cr', 'noBreakHyphen', 'softHyphen']);
  function readRun(st, run) {
    const ctx = st.ctx;
    const rPr = kid(run, 'rPr');
    const r = resolveRun(ctx, st.r, rPr);
    if (['shadow', 'emboss', 'imprint', 'outline'].some(k => isOn(r[k])) && kids(run).some(c => c.localName === 't' && c.textContent.trim())) lose(st, 'textEffects');
    let buffer = '';
    const flush = () => { if (buffer) { pushText(st, r, buffer, false); buffer = ''; } };
    const openField = () => ctx.fields[ctx.fields.length - 1];
    const deleted = !!st.track && st.track.kind === 'del';
    kids(run).forEach((c) => {
      // Une série supprimée (suivi des modifications) ne garde que son texte, ses tabulations et ses retours à la ligne.
      if (deleted && !DELETED_PARTS.has(c.localName)) return;
      switch (c.localName) {
        case 'delText': buffer += c.textContent; break;
        case 't': { const open = openField(); if (!(open && open.phase === 'instr')) buffer += c.textContent; break; }
        case 'instrText': { flush(); const open = openField(); if (open) open.instr += c.textContent; break; }
        case 'tab': case 'ptab': buffer += '\t'; break;
        case 'cr': buffer += '\n'; break;
        case 'br': {
          const type = attr(c, 'type');
          if (type === 'page') { flush(); st.items.push({ pageBreak: true }); } else if (type === 'column') { flush(); st.items.push({ pageBreak: true }); count(ctx, 'columns'); } else buffer += '\n';
          break;
        }
        case 'noBreakHyphen': buffer += '\u2011'; break;
        case 'softHyphen': buffer += '\u00ad'; break;
        case 'sym': {
          const sign = symbolOf(attr(c, 'font'), attr(c, 'char'));
          if (sign) buffer += sign; else count(ctx, 'symbols');
          break;
        }
        case 'fldChar': flush(); fieldChar(st, attr(c, 'fldCharType')); break;
        case 'drawing': { flush(); const html = drawingHtml(st, c); if (html) pushRaw(st, html); break; }
        case 'pict': { flush(); const html = pictureHtml(st, c); if (html) pushRaw(st, html); break; }
        case 'object': { flush(); const html = pictureHtml(st, c); if (html) pushRaw(st, html); else count(ctx, 'shapes'); break; }
        case 'footnoteReference': case 'endnoteReference': {
          flush();
          const id = attr(c, 'id');
          const endnote = c.localName === 'endnoteReference';
          const text = (endnote ? ctx.endnotes : ctx.footnotes).get(id);
          if (endnote) count(ctx, 'endnotes');
          pushRaw(st, noteMarker(ctx, text || ''));
          break;
        }
        case 'AlternateContent': {
          flush();
          const choice = kid(c, 'Choice') || kid(c, 'Fallback');
          if (choice) kids(choice).forEach((d) => { if (d.localName === 'drawing') { const html = drawingHtml(st, d); if (html) pushRaw(st, html); } else if (d.localName === 'pict') { const html = pictureHtml(st, d); if (html) pushRaw(st, html); } });
          break;
        }
        default: break;
      }
    });
    flush();
  }

  // Le contenu d'un paragraphe ou d'un conteneur en ligne (lien, révision, balise, contrôle de contenu) : les séries de caractères et ce qui les entoure.
  function readInline(st, parent, depth) {
    if (depth > MAX_DEPTH) return;
    const ctx = st.ctx;
    kids(parent).forEach((c) => {
      switch (c.localName) {
        case 'r': readRun(st, c); break;
        case 'hyperlink': {
          const rId = relAttr(c, 'id');
          const entry = rId ? st.part.rels.byId.get(rId) : null;
          const href = entry && entry.external ? safeHref(entry.href) : '';
          if (!href) { if (rId || attr(c, 'anchor')) count(ctx, 'links'); }
          const kept = st.link;
          st.link = href;
          readInline(st, c, depth + 1);
          st.link = kept;
          break;
        }
        case 'fldSimple': {
          const field = { instr: attr(c, 'instr') || '', kind: '', phase: 'result', sink: null, parentItems: null };
          field.kind = fieldKind(field.instr);
          ctx.fields.push(field);
          if (COLLECTED.has(field.kind)) { field.parentItems = st.items; field.sink = []; st.items = field.sink; }
          readInline(st, c, depth + 1);
          ctx.fields.pop();
          if (field.sink) closeField(st, field); else if (FROZEN_FIELDS.has(field.kind)) count(ctx, 'fields');
          break;
        }
        case 'ins': case 'moveTo': case 'del': case 'moveFrom': {
          const kind = c.localName === 'ins' || c.localName === 'moveTo' ? 'ins' : 'del';
          const track = trackOf(ctx, c, kind);
          if (!track && kind === 'del') break; // trop de révisions : la suppression est acceptée
          const kept = st.track;
          st.track = track;
          readInline(st, c, depth + 1);
          st.track = kept;
          break;
        }
        case 'commentRangeStart': case 'commentRangeEnd': commentRange(ctx, c); break;
        case 'smartTag': case 'customXml': case 'bdo': case 'dir': case 'sdtContent': case 'subDoc': readInline(st, c, depth + 1); break;
        case 'sdt': readInline(st, kid(c, 'sdtContent'), depth + 1); break;
        case 'oMath': case 'oMathPara': {
          const text = descendants(c, 't').map(t => t.textContent).join('');
          count(ctx, 'equations');
          if (text) pushText(st, st.r, text, false);
          break;
        }
        case 'AlternateContent': {
          const choice = kid(c, 'Choice') || kid(c, 'Fallback');
          if (choice) readInline(st, choice, depth + 1);
          break;
        }
        default: break;
      }
    });
  }

  // --- Les paragraphes en blocs ----------------------------------------------------------------------------------------------------------------------------------------------------
  const ALIGN_JUSTIFY = /^(both|distribute|thaiDistribute|highKashida|mediumKashida|lowKashida)$/;
  // L'alignement que l'éditeur écrit (undefined : celui du début de ligne). Dans un paragraphe de droite à gauche Word lit « gauche » et « droite » comme « début » et « fin » ; l'éditeur,
  // lui, garde l'alignement en toutes lettres.
  function alignOf(p, rtl) {
    const jc = p.jc && p.jc.val;
    if (!jc) return undefined;
    if (jc === 'center') return 'center';
    if (ALIGN_JUSTIFY.test(jc)) return 'justify';
    const end = jc === 'right' || jc === 'end';
    if (rtl) return end ? 'left' : undefined;
    return end ? 'right' : undefined;
  }
  // Le niveau de titre (1 à 6) d'un paragraphe d'après son style : « Titre 1 » (nommé `heading 1` dans le fichier, quelle que soit la langue de Word) à « Titre 6 ».
  function headingLevel(resolved) {
    const outline = resolved.p.outlineLvl ? Number(resolved.p.outlineLvl.val) : NaN;
    // Un style fondé sur « Titre 1 » mais en niveau hiérarchique 9 (corps de texte : le titre de la table des matières, `TOCHeading`) n'est pas un titre : Word ne le liste pas.
    if (outline >= 9) return 0;
    for (let i = resolved.chain.length - 1; i >= 0; i--) {
      const style = resolved.chain[i];
      const m = /^heading\s*([1-6])$/i.exec(style.name) || /^(?:heading|titre)([1-6])$/i.exec(style.id);
      if (m) return Number(m[1]);
    }
    // Un paragraphe du plan de Word (niveau hiérarchique 1 à 6, posé par son style - un « Titre bleu » de la maison - ou à la main) est un titre : le volet de navigation, le sommaire (`\u`) et ses numéros de page le
    // comptent comme tel. Sans cela, un sommaire de titres personnalisés restait vide.
    if (outline >= 0 && outline <= 5) return outline + 1;
    return 0;
  }
  const isQuote = resolved => resolved.chain.some(style => /^(quote|intense quote)$/i.test(style.name));
  const twipsToPt = value => Number(value) * PT_PER_TWIP;
  const autoOn = value => value === '1' || value === 'true';
  // Les réglages de « Paragraphe… » (js/paragraph-format.js) d'un paragraphe de Word : interligne (multiple de la ligne simple, ou hauteur fixée en points ramenée à la taille du texte), espaces
  // avant et après, retraits.
  // `attrs` (le texte que rend ParagraphFormat.markup : ` data-... style="..."`) avec, en plus, ces déclarations de style.
  function withStyle(attrs, declarations) {
    if (!declarations.length) return attrs;
    const extra = declarations.join('; ');
    return /\sstyle="/.test(attrs) ? attrs.replace(/\sstyle="([^"]*)"/, (m, css) => ' style="' + (css ? css + '; ' : '') + extra + '"') : attrs + ' style="' + extra + '"';
  }
  function formatOf(p, sizePt, inList, st, natural) {
    const out = {};
    // `natural` : l'interligne simple de la police de la marque (Arial 1,149, Calibri 1,22) : ce que Word compte pour « 240 », pas celui de Roboto.
    const spacing = p.spacing;
    if (spacing) {
      const auto = value => (value === '1' || value === 'true' ? 280 : null);
      const before = auto(spacing.beforeAutospacing) !== null ? 280 : (spacing.before !== undefined ? Number(spacing.before) : null);
      const after = auto(spacing.afterAutospacing) !== null ? 280 : (spacing.after !== undefined ? Number(spacing.after) : null);
      if (before !== null && Number.isFinite(before)) out.spaceBefore = twipsToPt(before);
      if (after !== null && Number.isFinite(after)) out.spaceAfter = twipsToPt(after);
      const line = spacing.line !== undefined ? Number(spacing.line) : NaN;
      if (Number.isFinite(line) && line > 0) {
        if (!spacing.lineRule || spacing.lineRule === 'auto') out.lineHeight = (line / 240) * natural;
        else if (spacing.lineRule === 'atLeast') out.lineHeight = Math.max(twipsToPt(line) / Math.max(1, sizePt), natural);
        else out.lineHeight = twipsToPt(line) / Math.max(1, sizePt);
      }
    }
    // Aucun interligne dans les valeurs par défaut, le style ni le paragraphe (un fichier dont `w:pPrDefault` est vide : les vieux documents, ceux que LibreOffice écrit) : Word prend la ligne SIMPLE (240),
    // pas l'interligne d'origine de l'éditeur (1,42, plus lâche d'un cinquième) ; sans cela chaque paragraphe grandit et la page se coupe bien plus tôt qu'à l'ouverture dans Word.
    if (out.lineHeight === undefined) out.lineHeight = natural;
    const ind = p.ind;
    if (ind && !inList) {
      const left = ind.left !== undefined ? ind.left : ind.start;
      if (left !== undefined && Number(left) > 0) out.indentLeft = twipsToPt(left);
      if (ind.firstLine !== undefined && Number(ind.firstLine) > 0) out.indentFirst = twipsToPt(ind.firstLine);
      if (ind.hanging !== undefined && Number(ind.hanging) > 0) out.indentFirst = -twipsToPt(ind.hanging);
    }
    if (ind) {
      const right = ind.right !== undefined ? ind.right : ind.end;
      // Le retrait à droite (`w:ind w:right`) est repris hors d'une liste et d'un paragraphe de droite à gauche (Word y compte le retrait de DÉBUT) ; ailleurs il reste compté.
      if (right !== undefined && Number(right) > 0) {
        if (inList || isOn(p.bidi)) lose(st, 'rightIndent');
        else out.indentRight = twipsToPt(right);
      }
    }
    return out;
  }
  const NO_BORDER = /^(nil|none)$/i;
  // Le paragraphe a-t-il au moins un trait (`w:pBdr`) ?
  function hasBorderLines(p) {
    const box = p.pBdr && p.pBdr.el;
    return box ? kids(box).some(side => !NO_BORDER.test(attr(side, 'val') || 'none')) : false;
  }
  function hasBorders(ctx, p) {
    return hasBorderLines(p) || !!shadeOf(ctx, p.shd);
  }
  // Le paragraphe n'a qu'un filet au bas et rien d'autre (ni autre côté, ni fond).
  function isRuleParagraph(ctx, p) {
    const box = p.pBdr && p.pBdr.el;
    if (!box || shadeOf(ctx, p.shd)) return false;
    const shown = side => { const el = kid(box, side); return !!el && !NO_BORDER.test(attr(el, 'val') || 'none'); };
    return shown('bottom') && !shown('top') && !shown('left') && !shown('right');
  }
  // Le cadre d'un paragraphe : ses quatre traits (`w:pBdr`) et son fond (`w:shd`) en valeurs de case de tableau ({ sides: { top, right, bottom, left } : 'none' ou '#rrggbb', fill, key }), ou null sans trait ni fond.
  // `key` : deux paragraphes qui se suivent avec la même clé ne font qu'un cadre, comme dans Word (qui ne dessine le trait du haut qu'au premier et celui du bas qu'au dernier).
  function boxOf(ctx, p, losses) {
    if (!hasBorders(ctx, p)) return null;
    const holder = p.pBdr && p.pBdr.el;
    const sides = {};
    ['top', 'right', 'bottom', 'left'].forEach((name) => {
      const el = holder ? kid(holder, name === 'left' ? ['left', 'start'] : name === 'right' ? ['right', 'end'] : name) : null;
      sides[name] = el ? borderValue(ctx, el, losses) || 'none' : 'none';
    });
    // L'écart entre le trait et le texte (`w:space`, en points) de chaque côté.
    const space = {};
    ['top', 'right', 'bottom', 'left'].forEach((name) => {
      const el = holder ? kid(holder, name === 'left' ? ['left', 'start'] : name === 'right' ? ['right', 'end'] : name) : null;
      const n = el ? Number(attr(el, 'space')) : 0;
      space[name] = Number.isFinite(n) && n > 0 ? Math.min(n, 31) : 0;
    });
    const fill = shadeOf(ctx, p.shd);
    if (!fill && Object.keys(sides).every(name => sides[name] === 'none')) return null;
    return { sides, fill, space, key: JSON.stringify([sides, fill, space]) };
  }
  // Le cadre n'a de trait ni à gauche ni à droite (un fond seul, un filet au-dessus ou au-dessous).
  const boxSideless = box => box.sides.left === 'none' && box.sides.right === 'none';
  // Les cadres que l'export de l'éditeur écrit lui-même : la citation (trait gris `cbd5e1` à gauche seulement) et le bloc de code (fond `f6f8fa`, quatre traits `d0d7de`) : ils reviennent en citation et en bloc de code, pas en tableau.
  const isEditorQuoteBox = box => !box.fill && box.sides.left.toLowerCase() === '#cbd5e1' && box.sides.top === 'none' && box.sides.right === 'none' && box.sides.bottom === 'none';
  const isEditorCodeBox = box => !!box.fill && box.fill.toLowerCase() === 'f6f8fa' && ['top', 'right', 'bottom', 'left'].every(side => box.sides[side].toLowerCase() === '#d0d7de');
  // Les paragraphes d'un même cadre : un tableau d'une case, à la largeur du texte, dont la case porte les traits et le fond (l'éditeur n'a pas d'autre cadre autour de paragraphes ordinaires).
  // Le trait d'un cadre de Word (0,5 pt) et le rattrapage des marges de case « Word » de l'éditeur (le trait y est compté dans la case) : mesurés sur le vrai éditeur (voir l'essai `docxImport_a_framed_paragraph...`).
  const BOX_RULE_PX = 0.67;
  const BOX_PAD_OFFSET_PX = -0.5;
  function boxTable(ctx, box, items) {
    // Les lignes de code de l'export de l'éditeur : le bloc de code, sans second cadre autour.
    if (isEditorCodeBox(box) && items.length && items.every(item => item.html && ExportCommon.codeEntryOf(item.html) !== null)) return ExportCommon.groupedBlocks(items.map(item => item.html));
    const page = ctx.firstSect ? firstPageBox(ctx) : null;
    const textWidth = page ? Math.max(40, Math.round(page.width - page.left - page.right)) : 600;
    // Le tableau d'une case suit les retraits du paragraphe : le texte reste au retrait, le trait (et le fond) l'entourent de la marge de la case (1 px de trait et 3 px de marge sans trait de ce côté : 3,9 et 3 px de l'éditeur, 0 sans trait ni marge).
    const lead = box.lead || { left: 0, right: 0 };
    // Un cadre à traits gauche ET droit aux écarts égaux (le cadre de titre d'une note, d'un encadré) : comme dans Word, les traits sont HORS du texte, à `w:space` + le trait (4 pt = 6 px) de chaque côté, donc hors
    // de la marge quand le paragraphe n'a pas de retrait (LibreOffice : trait à 41,3 px pour un texte à 47,3). Le tableau d'une case dépasse alors la marge (retrait négatif) et ses marges de case sont ces 6 px exactement :
    // le texte reste à son retrait, sur toute sa largeur (le cadre de 4 pt gardait avant 3,9 px de plus de chaque côté : texte décalé de 3,9 px, lignes d'un paragraphe justifié plus courtes de 7,8 px).
    const exact = !boxSideless(box) && box.sides.left !== 'none' && box.sides.right !== 'none' && Math.abs((box.space.left || 0) - (box.space.right || 0)) < 0.01;
    const outset = exact ? round2((box.space.left || 0) * 4 / 3 + BOX_RULE_PX) : 0;
    const gap = side => (exact ? outset : boxSideless(box) ? 0 : (box.sides[side] !== 'none' ? 3.9 : 3));
    const tableLeft = exact ? round2(lead.left - outset) : Math.max(0, round2(lead.left - gap('left')));
    const tableRight = exact ? round2(lead.right - outset) : Math.max(0, round2(lead.right - gap('right')));
    // Le trait de la case compte 1 px de plus que la largeur écrite (traits fusionnés) : le cadre exact en retranche 1 pour que ses deux traits soient à la même distance de la marge.
    const width = Math.max(40, Math.round(textWidth - tableLeft - tableRight) - (exact ? 1 : 0));
    const indented = Math.abs(tableLeft) > 0.01 ? ' data-table-indent="' + tableLeft + '"' : '';
    const borders = ['top', 'right', 'bottom', 'left'].map(side => ' data-border-' + side + '="' + box.sides[side] + '"').join('');
    const style = box.fill ? ' style="background-color: #' + box.fill + '"' : '';
    // Les espaces avant et après le cadre sont HORS du cadre (`data-margin-before`/`data-margin-after`, en points) ; l'écart du trait au texte est dans le cadre (voir `finishBlocks`).
    const outer = (box.outer && box.outer.before ? ' data-margin-before="' + box.outer.before + '"' : '') + (box.outer && box.outer.after ? ' data-margin-after="' + box.outer.after + '"' : '');
    // Marges de case « Compact » (js/cell-padding.js : 1 px en haut et en bas, 3 px sur les côtés) : le texte d'un paragraphe encadré de Word n'est qu'à 1 pt du trait en haut et en bas.
    // Le cadre reste avec le bloc qui le suit quand son dernier paragraphe le demande (`w:keepNext` : le style des titres de Word).
    const lastItem = items[items.length - 1];
    const keepNext = lastItem && /^<p\b[^>]*\sdata-keep-next="true"/.test(lastItem.html || '') ? ' data-keep-next="true"' : '';
    const padding = exact ? 'word" data-pad-x="' + round2(outset + BOX_PAD_OFFSET_PX) + '" data-pad-y="1' : boxSideless(box) ? 'flush' : 'compact';
    return '<table data-cell-padding="' + padding + '"' + keepNext + indented + outer + ' style="width: ' + width + 'px' + (box.outer && box.outer.before ? '; margin-top: ' + box.outer.before + 'pt' : '') + (box.outer && box.outer.after ? '; margin-bottom: ' + box.outer.after + 'pt' : '') + '"><colgroup><col style="width: ' + width + 'px"></colgroup><tbody><tr><td colwidth="' + width + '"' + style + borders + '>' + (assemble(items) || '<p></p>') + '</td></tr></tbody></table>';
  }
  function hasCustomTabs(p) {
    const box = p.tabs && p.tabs.el;
    return box ? kids(box, 'tab').some(t => attr(t, 'val') !== 'clear') : false;
  }

  // Le retrait gauche (en vingtièmes de point) du texte d'un point de liste : celui que le paragraphe règle lui-même (`w:ind` du paragraphe), sinon celui du niveau de la numérotation, sinon celui du style ; null : aucun.
  function leftOf(p, lvl) {
    const own = p.ind;
    const fromParagraph = own ? (own.left !== undefined ? Number(own.left) : (own.start !== undefined ? Number(own.start) : null)) : null;
    if (lvl && Number.isFinite(lvl.left)) return Number.isFinite(fromParagraph) && p.numPr && p.numPr.el && !isFromStyleOnly(p) ? fromParagraph : lvl.left;
    return Number.isFinite(fromParagraph) ? fromParagraph : null;
  }
  // Vrai quand le retrait du paragraphe vient de son style sans que le paragraphe en dise un (Word garde alors celui de la numérotation).
  function isFromStyleOnly(p) { return !!(p.ind && p.ind.el && p.ind.el.parentNode && p.ind.el.parentNode.parentNode && p.ind.el.parentNode.parentNode.localName === 'style'); }
  // La suspension (en vingtièmes de point) du retrait d'un point de liste : celle que le paragraphe règle lui-même (`w:ind` du paragraphe : suspendu ou première ligne), sinon celle du niveau de la numérotation. Le numéro ou la puce est à
  // `retrait − suspension` du bord, le texte au retrait.
  function hangOf(p, lvl) {
    const own = p.ind;
    if (own && p.numPr && p.numPr.el && !isFromStyleOnly(p) && (own.hanging !== undefined || own.firstLine !== undefined)) return own.hanging !== undefined && Number.isFinite(Number(own.hanging)) ? Number(own.hanging) : 0;
    return lvl && Number.isFinite(lvl.hanging) ? lvl.hanging : 0;
  }
  // Le texte du numéro d'un niveau (`w:lvlText`, « %1. », « (%2) », « Article %1 », « %1.%2 ») dans l'écriture de l'éditeur (`numText`, js/word-layout.js) : « %n » le numéro du niveau, « %* » les numéros de tous les niveaux séparés par des points.
  // null : une forme que l'éditeur ne sait pas écrire (un numéro d'un autre niveau en plein texte, des chiffres autres que 1 2 3, le niveau en majuscules...).
  function numTextOf(lvl, ilvl) {
    const template = String(lvl.text || '');
    if (!/^(decimal|lowerLetter|upperLetter|lowerRoman|upperRoman)$/.test(lvl.fmt)) return null;
    const own = '%' + (ilvl + 1);
    const chain = Array.from({ length: ilvl + 1 }, (_, i) => '%' + (i + 1)).join('.');
    let text = null;
    if (ilvl > 0 && lvl.fmt === 'decimal' && template.indexOf(chain) >= 0) text = template.replace(chain, '%*');
    else if (template.indexOf(own) >= 0) text = template.replace(own, '%n');
    if (!text || /%[0-9]/.test(text)) return null;
    return WordLayout.boundedNumText(text);
  }
  // La numérotation d'un titre de Word : 'legal' quand son niveau écrit « 1 », « 1.1 », « 1.1.1 »... en chiffres (ce que fait la numérotation « légale » des titres de l'éditeur, `data-heading-style="legal"`) ; 'none' sans numéro ;
  // 'other' pour une autre forme (lettres, « Article 1 », point après le numéro...), que l'éditeur ne sait pas écrire.
  function headingNumberKind(ctx, p, resolved, level) {
    const holder = p.numPr && p.numPr.el;
    if (!holder) return 'none';
    const numId = attr(kid(holder, 'numId'), 'val');
    if (numId === null || numId === '0') return 'none';
    const num = ctx.numbering.nums.get(numId);
    const levels = num && ctx.numbering.abstracts.get(num.abstractId);
    if (!levels) return 'none';
    const given = attr(kid(holder, 'ilvl'), 'val');
    let ilvl = given !== null && Number.isFinite(Number(given)) ? Number(given) : -1;
    if (ilvl < 0) levels.forEach((lvl, index) => { if (ilvl < 0 && lvl.pStyle && lvl.pStyle === resolved.styleId) ilvl = index; });
    if (ilvl < 0) ilvl = level - 1;
    const override = num.overrides.get(ilvl);
    const lvl = (override && override.level) || levels.get(ilvl);
    if (!lvl) return 'none';
    const wanted = Array.from({ length: ilvl + 1 }, (_, i) => '%' + (i + 1)).join('.');
    ctx.headingLevel = lvl;
    // « 1. », « 1.1. » ou « 1) » (le point ou la parenthèse après le numéro) comptent comme « 1 » et « 1.1 » : la suite des compteurs est la même, seul le signe final manque à l'éditeur. Un niveau sans numéro écrit (texte sans « %n ») n'en a pas.
    const text = String(lvl.text || '').replace(/[.)]$/, '');
    if (!/%[1-9]/.test(String(lvl.text || '')) || lvl.fmt === 'none' || lvl.fmt === 'bullet') return 'none';
    return lvl.fmt === 'decimal' && text === wanted && ilvl === level - 1 ? 'legal' : 'other';
  }
  // La liste d'un paragraphe : { tag, style, char, start, level, id }, ou null. `ordinal` compte les éléments de chaque niveau comme Word (un niveau repart quand un niveau au-dessus avance).
  function listOf(ctx, p) {
    const holder = p.numPr && p.numPr.el;
    if (!holder) return null;
    const numId = attr(kid(holder, 'numId'), 'val');
    if (numId === null || numId === '0') return null;
    const num = ctx.numbering.nums.get(numId);
    if (!num) return null;
    const levels = ctx.numbering.abstracts.get(num.abstractId);
    if (!levels) return null;
    const ilvl = Math.min(8, Math.max(0, Number(attr(kid(holder, 'ilvl'), 'val') || 0)));
    const override = num.overrides.get(ilvl);
    const lvl = (override && override.level) || levels.get(ilvl) || levels.get(0);
    if (!lvl) return null;
    // Le compte : par liste abstraite (deux listes du même modèle se suivent, sauf si l'une recommence), un compte par niveau.
    const key = num.abstractId;
    const counters = ctx.counters.get(key) || (ctx.counters.set(key, []), ctx.counters.get(key));
    const startedKey = numId + ':' + ilvl;
    if (override && override.start !== null && !ctx.started.has(startedKey)) counters[ilvl] = override.start - 1;
    ctx.started.add(startedKey);
    counters[ilvl] = (counters[ilvl] === undefined ? lvl.start - 1 : counters[ilvl]) + 1;
    for (let l = ilvl + 1; l < counters.length; l++) counters[l] = undefined;
    const ordinal = counters[ilvl];
    if (lvl.fmt === 'bullet' || lvl.fmt === 'none') {
      const raw = Array.from(lvl.text || '')[0] || '';
      const code = raw ? raw.codePointAt(0) : 0;
      const sign = (code >= 0xF000 && code <= 0xF0FF) ? symbolOf(lvl.font || 'symbol', (code & 0xFF).toString(16)) || ((code & 0xFF) === 0xB7 || (code & 0xFF) === 0x6C ? '•' : '') : raw;
      let style = 'disc';
      let char = '';
      if (/^[•●·∙]$/.test(sign) || !sign) style = 'disc';
      else char = BulletFormat.normalized(sign) || '';
      return { tag: 'ul', style, char, start: 1, level: ilvl, id: numId, indent: lvl.left, left: leftOf(p, lvl), hang: hangOf(p, lvl) };
    }
    const numberFormats = { decimal: 'decimal', lowerLetter: 'alpha', upperLetter: 'alpha-upper', lowerRoman: 'roman', upperRoman: 'roman-upper' };
    const style = numberFormats[lvl.fmt] || 'decimal';
    // Ce que l'éditeur ne sait pas écrire d'une numérotation (un numéro d'un autre niveau dans le texte, chiffres arabes avec zéro, une autre numération) : compté une fois par liste et par niveau.
    const numText = numTextOf(lvl, ilvl);
    const noted = 'num:' + numId + ':' + ilvl;
    if ((!numberFormats[lvl.fmt] || !numText) && !ctx.fontsSeen.has(noted)) { ctx.fontsSeen.add(noted); count(ctx, 'numbering'); }
    let left = leftOf(p, lvl);
    let hang = hangOf(p, lvl);
    // Un numéro sans suspension (« Article 1 » à 0 de retrait) est suivi d'une tabulation : le texte commence au cran suivant (par défaut tous les 36 pt depuis la marge), le numéro reste où il est.
    if (!(hang > 0) && numText) {
      const at = (Number.isFinite(left) ? left : 0) * PT_PER_TWIP;
      const width = guessWidthPt(numText.replace('%n', '8').replace('%*', '8.8'), 11);
      const tab = ctx.tabStop > 0 ? ctx.tabStop : 36;
      const text = Math.ceil((at + width) / tab - 1e-6) * tab;
      left = Math.round(text / PT_PER_TWIP);
      hang = Math.round((text - at) / PT_PER_TWIP);
    }
    return { tag: 'ol', style, char: '', start: ordinal, level: ilvl, id: numId, indent: lvl.left, left, hang, numText };
  }

  // Un paragraphe de la table des matières de Word (styles « TM 1 » à « TM 9 », « En-tête TM », ou leurs noms d'origine « TOC 1 », « TOC Heading ») : l'éditeur refait son sommaire lui-même à partir des titres.
  // La consigne du champ TOC du document (« TOC \o "1-1" \h \z \u »), que Word écrit en plusieurs morceaux `instrText` entre `begin` et `separate` : elle dit les niveaux de titres que le sommaire liste. Cherchée une
  // fois dans le corps, avant les paragraphes de la table des matières (le premier, « Table des matières », n'en porte pas : la consigne est sur la première entrée).
  function tocInstruction(ctx) {
    if (ctx.tocInstr !== undefined) return ctx.tocInstr;
    ctx.tocInstr = '';
    const open = [];
    const all = ctx.body.getElementsByTagName('*');
    for (let i = 0; i < all.length; i++) {
      const el = all[i];
      const name = el.localName;
      if (name === 'fldChar') {
        const type = attr(el, 'fldCharType');
        if (type === 'begin') open.push({ instr: '', typed: false });
        else if ((type === 'separate' || type === 'end') && open.length) {
          const field = open[open.length - 1];
          if (/^\s*TOC\b/i.test(field.instr)) { ctx.tocInstr = field.instr; return ctx.tocInstr; }
          if (type === 'end') open.pop(); else field.typed = true;
        }
      } else if (name === 'instrText' && open.length && !open[open.length - 1].typed) {
        open[open.length - 1].instr += el.textContent;
      } else if (name === 'fldSimple' && /^\s*TOC\b/i.test(attr(el, 'instr') || '')) {
        ctx.tocInstr = attr(el, 'instr');
        return ctx.tocInstr;
      }
    }
    return ctx.tocInstr;
  }
  // Les réglages du sommaire que dit sa consigne : `\o "1-3"` (les titres de niveau 1 à 3), `\t "Style,2"` (des styles ajoutés, avec leur niveau), `\n` (sans numéros de page). Rien d'écrit pour ce que l'éditeur
  // fait déjà par défaut (tous les niveaux, avec les numéros) : le repère reste `<div class="toc-marker">`.
  function tocAttrsOf(ctx, instr) {
    const levels = [];
    const range = instr ? /\\o\s+["\u201c\u201d]?\s*(\d)\s*-\s*(\d)/i.exec(instr) : null;
    if (range) levels.push(Number(range[1]), Number(range[2]));
    const styles = instr ? /\\t\s+["\u201c\u201d]([^"\u201c\u201d]*)["\u201c\u201d]/i.exec(instr) : null;
    if (styles) styles[1].split(/[;,]/).forEach((part, k) => { if (k % 2 === 1 && /^\s*[1-9]\s*$/.test(part)) levels.push(Number(part)); });
    // Un sommaire de Word garde la mise en forme de ses lignes (js/toc-options.js : `word`) : celle des styles « TM 1 » à « TM 6 » du fichier.
    const options = { pages: !(instr && /\\n(?![a-z])(?!\s+["\u201c\u201d]?\d)/i.test(instr)), word: true, leader: tocLeaderOf(ctx), levels: tocLevelStyles(ctx) };
    if (levels.length) { options.from = Math.min(...levels); options.to = Math.max(...levels); }
    const attrs = TocOptions.domAttrs(options);
    return Object.keys(attrs).map(key => ' ' + key + '="' + attrs[key] + '"').join('');
  }
  // Ce que Word applique à un style (de paragraphe) : { p, r, styleId, chain } comme `resolveParagraph`, sans réglage direct.
  function resolveStyleId(ctx, styleId) {
    const chain = styleChain(ctx.styles, styleId);
    const p = layer({}, ctx.styles.defaults.p);
    const r = layer({}, ctx.styles.defaults.r);
    chain.forEach((style) => { layer(p, style.p); layer(r, style.r); });
    return { p, r, styleId, chain };
  }
  // Le style des entrées du niveau `level` du sommaire (« TM 1 » : id `TOC1`, nom `toc 1`, `Table des matières 1`), ou null.
  function tocStyleOf(ctx, level) {
    const wanted = new RegExp('^(?:toc|tm|table of contents|table des mati[eè]res|sommaire)\\s*' + level + '$', 'i');
    for (const style of ctx.styles.byId.values()) if (wanted.test(style.id) || wanted.test(style.name || '')) return style;
    return null;
  }
  // Les sept réglages de chaque niveau (js/toc-options.js : retrait, avant, après, corps, interligne, gras, police) : ceux des styles du fichier jusqu'au dernier niveau qui en a un ; rien (liste vide) sans style de sommaire.
  function tocLevelStyles(ctx) {
    const found = [];
    for (let level = 1; level <= 6; level++) {
      const style = tocStyleOf(ctx, level);
      if (!style) { found.push(null); continue; }
      const resolved = resolveStyleId(ctx, style.id);
      const spacing = resolved.p.spacing || {};
      const ind = resolved.p.ind || {};
      const left = ind.left !== undefined ? ind.left : ind.start;
      const auto = (value, key) => (value === '1' || value === 'true' ? 280 : (key !== undefined ? Number(key) : 0));
      const line = spacing.line !== undefined && (!spacing.lineRule || spacing.lineRule === 'auto') ? Number(spacing.line) / 240 : 0;
      found.push({
        indent: Math.max(0, twipsToPt(Number(left) || 0) - twipsToPt(Number(ind.hanging) || 0)),
        before: twipsToPt(auto(spacing.beforeAutospacing, spacing.before)),
        after: twipsToPt(auto(spacing.afterAutospacing, spacing.after)),
        size: resolved.r.sz ? Number(resolved.r.sz.val) / 2 : 0,
        line: Number.isFinite(line) ? Math.round(line * 1000) / 1000 : 0,
        bold: isOn(resolved.r.b),
        font: familyOf(fontNameOf(ctx, resolved.r)) || '',
      });
    }
    let last = found.length;
    while (last > 0 && !found[last - 1]) last--;
    return found.slice(0, last).map((entry, at) => entry || { indent: at * 11, before: 0, after: 5, size: 0, line: 0, bold: false, font: '' });
  }
  // Les points de conduite du sommaire : ceux du cran à droite du premier niveau (`dot` : des points) ; sans style de sommaire, des points comme Word en pose.
  function tocLeaderOf(ctx) {
    const style = tocStyleOf(ctx, 1);
    if (!style) return 'dots';
    const stops = tabStopsOf(ctx, resolveStyleId(ctx, style.id), null, null).filter(stop => stop.type === 'right');
    return stops.length && !stops.some(stop => stop.leader && stop.leader !== 'none') ? 'none' : 'dots';
  }
  // Les lignes du sommaire (« TM 1 » à « TM 9 ») : elles ne font qu'un repère. Le titre qui le précède (« En-tête de table des matières », `TOCHeading`) reste un paragraphe : Word l'écrit hors du champ, avec sa mise en forme.
  const TOC_STYLE = /^(?:toc|tm|table of contents|table des mati[eè]res|sommaire)\s*\d$/i;
  const isTocParagraph = resolved => resolved.chain.some(style => TOC_STYLE.test(style.name) || /^TOC\d$/i.test(style.id));

  // --- Tabulations en colonnes ---------------------------------------------------------------------------------------------------------------------------------------------------------
  // L'éditeur n'a pas de taquets de tabulation : un paragraphe « gauche \t droite » (l'en-tête et le pied de Word, une ligne de signature) ne s'y aligne que sur des crans réguliers. Quand les crans de Word
  // sont à droite ou centrés (et sans points de conduite), le paragraphe devient un tableau sans trait d'une ligne, sans marge (`flush`) : une colonne par morceau de texte, alignée comme le cran le dit.
  // Les crans d'un paragraphe : ceux des valeurs par défaut, du tableau, du style et ses parents, puis les siens (Word les ajoute les uns aux autres, `clear` en retire un) : [{ pos (pt), type, leader }], par position.
  function tabStopsOf(ctx, resolved, pPr, layers) {
    const stops = new Map();
    const holders = [ctx.styles.defaults.p].concat((layers || []).map(l => l.p), resolved.chain.map(style => style.p), [null]);
    holders.forEach((holder, at) => {
      const box = at === holders.length - 1 ? kid(pPr, 'tabs') : holder && holder.tabs && holder.tabs.el;
      kids(box, 'tab').forEach((tab) => {
        const pos = Number(attr(tab, 'pos'));
        if (!Number.isFinite(pos)) return;
        // Un cran « barre » (un trait vertical) et un cran de liste ne sont pas des crans où la touche Tabulation s'arrête : le texte saute au suivant.
        if (attr(tab, 'val') === 'clear') stops.delete(pos);
        else if (/^(bar|num)$/.test(attr(tab, 'val') || '')) stops.delete(pos);
        else stops.set(pos, { pos: twipsToPt(pos), type: attr(tab, 'val') || 'left', leader: attr(tab, 'leader') || 'none' });
      });
    });
    return Array.from(stops.values()).sort((a, b) => a.pos - b.pos);
  }
  // La largeur approchée d'un texte, en points (rien n'est mesuré à l'import : une chasse moyenne par sorte de caractère, un peu large). Elle ne sert qu'à garder la place du texte dans sa colonne : un texte à droite
  // ou centré tombe où le cran le dit, quelle que soit la largeur réelle.
  function guessWidthPt(text, sizePt) {
    let em = 0;
    for (const ch of String(text)) {
      if (ch === ' ') em += 0.25;
      else if (/[iIljtf.,;:!|'’]/.test(ch)) em += 0.31;
      else if (/[mwMW@]/.test(ch)) em += 0.84;
      else if (/[A-ZÀ-ÖØ-Þ]/.test(ch)) em += 0.64;
      else if (/[0-9]/.test(ch)) em += 0.54;
      else em += 0.52;
    }
    return em * sizePt * 1.18 + 2;
  }
  // Les points de conduite d'un cran (`w:leader`) : le caractère que Word répète entre la fin du texte et le cran ; sa largeur approchée (en corps) quand rien ne se mesure, un peu large pour ne jamais faire passer la rangée à la ligne.
  const MIN_COLUMN_PT = 19;
  const LEADER_CHARS = { dot: '.', middleDot: '\u00b7', hyphen: '-', underscore: '_', heavy: '_' };
  const LEADER_EM = { '.': 0.3, '\u00b7': 0.3, '-': 0.36, '_': 0.58 };
  // La largeur MESURÉE d'une suite de séries de caractères (la police du navigateur, comme le fera l'éditeur), en points ; null quand le navigateur ne mesure pas ou qu'une série n'est pas du texte (image, champ).
  let meterContext;
  function measuredWidthPt(items, sizePt, family) {
    if (meterContext === undefined) {
      try { meterContext = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null; } catch (error) { meterContext = null; }
    }
    if (!meterContext) return null;
    let total = 0;
    for (const item of items) {
      if (item.raw !== undefined || typeof item.text !== 'string') return null;
      const declared = item.look ? item.look.style.join(';') : '';
      const size = Number((/font-size:\s*([\d.]+)pt/.exec(declared) || [])[1]) || sizePt;
      const name = ((/font-family:\s*([^;]+)/.exec(declared) || [])[1] || family || '').replace(/["']/g, '').trim();
      meterContext.font = (item.look && item.look.i ? 'italic ' : '') + (item.look && item.look.b ? 'bold ' : '') + fixed(size * 96 / 72) + 'px ' + (name ? '"' + name + '", ' : '') + 'serif';
      total += meterContext.measureText(item.look && item.look.caps ? item.text.toUpperCase() : item.text).width * 0.75;
    }
    return total;
  }
  // La suite de points de conduite qui comble la place de la colonne de gauche derrière son texte : `widthPt` (la largeur de la colonne), `items` (son texte), `tabItem` (la série de caractères de la tabulation : sa taille et sa
  // police). Elle s'écrit DANS la colonne, derrière le texte : modifier le texte la laisse en place. Mesurée, elle laisse 3 pt de jeu ; sinon la largeur du texte et celle des points sont estimées larges (jamais de passage à la
  // ligne). Vide quand il n'en tient pas trois.
  function leaderRun(char, widthPt, items, tabItem, estimatedTextPt, sizePt, family) {
    const measuredText = measuredWidthPt(items, sizePt, family);
    const measuredChar = measuredText === null ? null : measuredWidthPt([Object.assign({}, tabItem, { text: char.repeat(20) })], sizePt, family);
    const mono = /courier|consolas|mono|lucida console/i.test(family || '');
    const textPt = measuredText === null || measuredChar === null ? estimatedTextPt : measuredText;
    const charPt = measuredText === null || measuredChar === null ? sizePt * (mono ? 0.6 : LEADER_EM[char]) : measuredChar / 20;
    const margin = measuredText === null || measuredChar === null ? 2 : 3 + widthPt * 0.01;
    const count = Math.floor((widthPt - textPt - margin) / charPt);
    return count >= 3 ? char.repeat(count) : '';
  }
  // La largeur, en points, du texte d'une colonne à partir de son séparateur décimal (« , » ou « . » suivi d'un chiffre), le séparateur compris ; 0 sans séparateur (le texte finit alors au cran, comme dans Word).
  function decimalTailPt(items, sizePt, family) {
    const whole = items.map(item => (typeof item.text === 'string' ? item.text : '')).join('');
    const found = /[.,](?=\d)/.exec(whole);
    if (!found) return 0;
    const tail = [];
    let seen = 0;
    items.forEach((item) => {
      const text = typeof item.text === 'string' ? item.text : '';
      if (seen + text.length > found.index) tail.push(Object.assign({}, item, { text: text.slice(Math.max(0, found.index - seen)) }));
      seen += text.length;
    });
    const measured = measuredWidthPt(tail, sizePt, family);
    return measured !== null ? measured : tail.reduce((sum, item) => sum + guessWidthPt(item.text, sizePt), 0);
  }
  // Les colonnes d'une ligne « texte \t texte … » : [{ start, end (pt), align, need, leader }] ou null quand les crans ne s'y prêtent pas (plus de tabulations que de crans, textes qui se chevauchent,
  // ligne plus large que la page). `leader` : le caractère de conduite du cran où la colonne commence (voir `leaderRun`), ou null. Les crans à gauche comptent aussi : un texte placé à `2268` y est dans une case qui commence à 113,4 pt, comme dans Word (le cran par défaut de
  // l'éditeur, tous les 36 pt, ne tomberait pas là).
  // `tails` : pour un cran décimal, la largeur du texte de la colonne à partir de son séparateur décimal (le séparateur compris) : le séparateur tombe sur le cran, le texte est calé à droite à `cran + tails[k]`.
  function tabColumns(stops, widths, textWidthPt, tails) {
    const tabs = widths.length - 1;
    const tailOf = k => (tails && tails[k]) || 0;
    const used = [];
    let at = 0;
    let x = widths[0];
    for (let k = 1; k <= tabs; k++) {
      while (at < stops.length && stops[at].pos <= x + 0.5) at++;
      const stop = stops[at];
      if (!stop || !/^(left|start|right|end|center|decimal)$/.test(stop.type)) return null;
      used.push(stop);
      at++;
      x = /^(right|end)$/.test(stop.type) ? stop.pos : /^decimal$/.test(stop.type) ? stop.pos + tailOf(k) : /^center$/.test(stop.type) ? stop.pos + widths[k] / 2 : stop.pos + widths[k];
    }
    const cols = [{ start: 0, end: null, align: 'left', need: widths[0], leader: null }];
    for (let k = 1; k <= tabs; k++) {
      const stop = used[k - 1];
      const need = widths[k];
      const prev = cols[k - 1];
      let start;
      let end;
      let align;
      if (/^(left|start)$/.test(stop.type)) { align = 'left'; start = stop.pos; end = start + need; } else if (/^(right|end)$/.test(stop.type)) { align = 'right'; end = stop.pos; start = end - need; } else if (stop.type === 'decimal') { align = 'right'; end = stop.pos + tailOf(k); start = end - need; } else { align = 'center'; start = stop.pos - need / 2; end = stop.pos + need / 2; }
      if (prev.end === null || prev.align === 'left') {
        // Le texte qui précède, à gauche, prend toute la place jusqu'à celui-ci.
        prev.end = start;
      } else if (align === 'left') {
        if (Math.abs(start - prev.end) > 0.5) return null;
      } else if (align === 'right') {
        start = prev.end;
      } else {
        const half = stop.pos - prev.end;
        if (half < need / 2 - 0.01) return null;
        start = prev.end;
        end = stop.pos + half;
      }
      cols.push({ start, end, align, need, leader: LEADER_CHARS[stop.leader] || null });
    }
    // Le dernier texte, à gauche, va jusqu'au bord de la ligne : la largeur estimée n'est qu'une approche (un peu large), une case aussi étroite que le texte le ferait passer à la ligne sur une lettre de trop, et un
    // texte qui passe vraiment à la ligne le fait dans Word aussi. Il lui suffit que son cran soit dans la page.
    const last = cols[cols.length - 1];
    if (last.align === 'left' && last.need === 0 && last.leader) {
      // Rien derrière la dernière tabulation : ses points de conduite vont jusqu'au cran (« Signature : ........ »). La colonne n'a pas de texte : l'appelant la retire, la colonne de gauche va jusqu'au cran.
      last.end = last.start;
    } else if (last.align === 'left') {
      if (!(last.start < textWidthPt - 20)) return null;
      last.end = Math.max(last.start + 1, textWidthPt);
      last.need = Math.min(last.need, last.end - last.start);
    }
    // Chaque texte doit tenir dans sa colonne, et la ligne dans la page.
    for (const col of cols) if (!(col.end - col.start >= col.need - 0.01) || col.start < -0.01) return null;
    if (cols[cols.length - 1].end > textWidthPt + 0.5) return null;
    return cols;
  }

  // Les blocs d'un paragraphe (un ou plusieurs : un saut de page au milieu le coupe), chacun { html, list?, quote?, raw? }.
  function paragraphItems(ctx, part, p, layers, depth, lead) {
    const pPr = kid(p, 'pPr');
    const resolved = resolveParagraph(ctx, pPr, layers);
    if (depth === 0 && part.body && isTocParagraph(resolved)) {
      const sectPr = kid(pPr, 'sectPr');
      if (sectPr) ctx.sections.push(sectPr);
      return [{ raw: '<div class="toc-marker"' + tocAttrsOf(ctx, tocInstruction(ctx)) + '></div>', toc: true }];
    }
    const level = headingLevel(resolved);
    // La marque du paragraphe : sa taille et sa police sont celles de la ligne que Word compte (une ligne vide a la hauteur de sa marque ; un texte plus petit que la marque tient dans la ligne de la marque) : le paragraphe de l'éditeur les prend
    // (js/word-layout.js, `markSize` et `markFont`), le texte qui ne dit rien d'autre aussi.
    const markRun = resolveRun(ctx, resolved.r, kid(pPr, 'rPr'));
    const sizePt = markRun.sz ? Number(markRun.sz.val) / 2 : 10;
    const markFont = fontOf(ctx, markRun);
    // La ligne simple que Word compte est celle de la police ÉCRITE dans le fichier (Arial Black : 1,41 de la taille), pas celle de la police de remplacement que l'éditeur dessine (Arial : 1,15) : sans cela un titre
    // en Arial Black tenait dans une ligne plus basse que celle de Word et la page se coupait plus bas.
    const writtenName = fontNameOf(ctx, markRun).toLowerCase();
    const markNatural = WordLayout.NATURAL_LINE[writtenName] || WordLayout.naturalLineOf(markFont);
    // Un titre venu de Word porte, comme un paragraphe, la taille, la police et l'interligne de son style (et ses espaces avant et après) : un document « comme Word » (js/word-layout.js) doit avoir la hauteur de Word, titres
    // compris. Il n'est en gras que si le style de Word l'y met (le gras des titres de l'éditeur est celui de la feuille de style, retiré à `font-weight: 400` sinon).
    const baseSize = sizePt;
    const st = newState(ctx, part, resolved, baseSize, depth);
    st.heading = !!level;
    st.headingBold = !!level && (isOn(markRun.b) || isHeavyFont(ctx, markRun));
    st.quote = !level && isQuote(resolved);
    readInline(st, p, 0);
    // La lettrine du paragraphe d'avant (`dropCapOf`) ouvre son texte.
    if (lead) { const kept = st.items; st.items = []; pushText(st, lead.r, lead.text, false); st.items = st.items.concat(kept); }
    const sectPr = kid(pPr, 'sectPr');
    if (sectPr) ctx.sections.push(sectPr);
    const out = [];
    const props = resolved.p;
    const rtl = isOn(props.bidi);
    ctx.headingLevel = null;
    const headKind = level && depth === 0 && part.body ? headingNumberKind(ctx, props, resolved, level) : 'legal';
    const headLevel = headKind === 'legal' ? ctx.headingLevel : null;
    if (level && depth === 0 && part.body) ctx.headingKinds.push(headKind);
    const list = level ? null : listOf(ctx, props);
    const format = formatOf(props, sizePt, !!list, st, markNatural);
    // Un titre numéroté de Word : le numéro est à `retrait − suspension` du bord et le texte au retrait (la suspension vient du niveau de la numérotation quand le paragraphe n'en dit pas) ; le numéro de l'éditeur prend la place de la suspension (`data-num-hang`).
    let numHang = 0;
    if (headLevel && headLevel.hanging > 0 && !(props.ind && (props.ind.hanging !== undefined || props.ind.firstLine !== undefined))) {
      numHang = twipsToPt(headLevel.hanging);
      if (format.indentLeft === undefined && headLevel.left > 0) format.indentLeft = twipsToPt(headLevel.left);
      format.indentFirst = -numHang;
    } else if (headLevel && props.ind && props.ind.hanging !== undefined && Number(props.ind.hanging) > 0) numHang = twipsToPt(props.ind.hanging);
    // Le retrait d'une citation (celui de l'export de l'éditeur, 20 pt) est celui de `blockquote` : il n'est pas posé en plus.
    if (st.quote) { delete format.indentLeft; delete format.indentRight; }
    // Les tabulations ne comptent que dans un paragraphe qui en contient une : un style qui en déclare sans qu'on s'en serve ne change rien à ce qu'on voit.
    const hasTab = st.items.some(item => item.text && item.text.indexOf('\t') >= 0);
    if (ctx.tabStop && hasTab) format.tabSize = ctx.tabStop;
    // Un paragraphe vide qui n'est qu'un filet en dessous (ce que l'export de l'éditeur écrit pour un trait horizontal) : le trait horizontal de l'éditeur.
    const rule = !level && !list && !st.items.some(item => item.text) && isRuleParagraph(ctx, props);
    // Hors d'une case (l'éditeur n'a pas de tableau dans un tableau), un cadre devient un tableau d'une case (`blocksOf` regroupe les paragraphes qui le partagent) ; ailleurs il reste compté.
    const framed = depth === 0 && !rule && !level ? boxOf(ctx, props, st.losses) : null;
    // La citation de l'éditeur (trait gris à gauche, que l'export écrit en bordure) revient en citation, pas en cadre : le trait est celui de `blockquote`.
    const ownQuote = !!framed && st.quote && isEditorQuoteBox(framed);
    const box = ownQuote ? null : framed;
    // Un titre garde sa trame (`data-shade`) : seuls ses traits sont perdus.
    if ((level ? hasBorderLines(props) : hasBorders(ctx, props)) && !rule && !box && !ownQuote) lose(st, 'paragraphBorders');
    const align = alignOf(props, rtl);
    const direction = TextDirection.markup(rtl);
    const keep = isOn(props.keepNext) && !level ? ' data-keep-next="true"' : '';
    // Un paragraphe à tabulations dont les crans sont à droite ou centrés : un tableau sans trait, une colonne par morceau de texte (voir `tabColumns`). Le cadre du paragraphe (trait au bas d'un en-tête) passe sur les cases.
    let tabTable = null;
    if (hasTab && depth === 0 && !level && !list && !rule && !st.quote && !st.items.some(item => item.pageBreak || item.block) && !format.indentLeft && !format.indentFirst && !format.indentRight && ctx.firstSect) {
      const stops = tabStopsOf(ctx, resolved, pPr, layers);
      const pieces = [[]];
      const tabItems = [];
      st.items.forEach((item) => {
        if (typeof item.text !== 'string' || item.text.indexOf('\t') < 0) { pieces[pieces.length - 1].push(item); return; }
        item.text.split('\t').forEach((text, at) => { if (at > 0) { pieces.push([]); tabItems.push(item); } if (text) pieces[pieces.length - 1].push(Object.assign({}, item, { text })); });
      });
      // Une image en ligne (le logo d'un en-tête, calé à droite par une tabulation) se range dans sa colonne à sa largeur ; un autre objet n'a pas de largeur connue.
      const rawWidthPt = item => { const m = /^<img\b[^>]*style="[^"]*width: ([\d.]+)px/.exec(item.raw || ''); return m ? Number(m[1]) * 0.75 : null; };
      const unknown = st.items.some(item => item.raw !== undefined && rawWidthPt(item) === null);
      if (stops.length && !unknown && pieces.length >= 2 && pieces.length <= 6) {
        // Une ligne à points de conduite se mesure : les points doivent aller jusqu'au texte suivant, une estimation large laisserait un grand trou avant lui.
        const withLeader = stops.some(stop => stop.leader && LEADER_CHARS[stop.leader]);
        // Une case n'est jamais plus étroite que 25 px (la colonne la plus étroite que dessine l'éditeur) : un chiffre seul à droite garde cette place, sinon la ligne dépasserait de la page.
        const widths = pieces.map((list, at) => {
          const measured = withLeader && list.length ? measuredWidthPt(list, sizePt, markFont) : null;
          const width = measured !== null ? measured + 2 : list.reduce((sum, item) => sum + (item.raw !== undefined ? rawWidthPt(item) : guessWidthPt(item.text, sizePt)), 0);
          return at === pieces.length - 1 && !list.length ? width : Math.max(MIN_COLUMN_PT, width);
        });
        const page = firstPageBox(ctx);
        // Un cran décimal cale le séparateur décimal du texte sur le cran : la largeur du texte à partir de ce séparateur (mesurée, sinon estimée) décide où la colonne finit.
        const tails = stops.some(stop => stop.type === 'decimal') ? pieces.map(list => decimalTailPt(list, sizePt, markFont)) : null;
        const cols = tabColumns(stops, widths, (page.width - page.left - page.right) * 0.75, tails);
        if (cols) {
          // Les points de conduite d'un cran : derrière le texte de la colonne de gauche (une colonne à droite ou centrée n'a pas de place à combler).
          const leaders = cols.map((col, at) => {
            const left = at > 0 ? cols[at - 1] : null;
            if (!col.leader || !left || left.align !== 'left') return '';
            return leaderRun(col.leader, col.start - left.start, pieces[at - 1], tabItems[at - 1], widths[at - 1], sizePt, markFont);
          });
          leaders.forEach((run, at) => { if (run) pieces[at - 1].push(Object.assign({}, tabItems[at - 1], { text: run })); });
          // Une dernière colonne sans texte (la ligne finit par la tabulation) n'est que le cran où les points s'arrêtent : pas de case pour elle.
          if (cols.length > 1 && cols[cols.length - 1].end === cols[cols.length - 1].start) { cols.pop(); pieces.pop(); }
          const toPx = pt => pt * 96 / 72;
          let used = 0;
          const px = cols.map((col) => { const end = Math.round(toPx(col.end)); const width = Math.max(1, end - used); used += width; return width; });
          const inner = box ? { spaceBefore: Math.max(0, (box.space.top || 0) - 0.75), spaceAfter: Math.max(0, (box.space.bottom || 0) - 0.75) } : {};
          const fmt = Object.assign({}, format, inner);
          delete fmt.tabSize;
          const spacing = props.spacing || {};
          const mark = WordLayout.markup(sizePt, markFont, { lineRule: spacing.lineRule, keepLines: isOn(props.keepLines), widowControl: props.widowControl === undefined ? true : isOn(props.widowControl), markBold: null });
          const outer = box ? { before: format.spaceBefore || 0, after: format.spaceAfter || 0 } : { before: 0, after: 0 };
          const withImage = st.items.some(item => item.raw !== undefined && rawWidthPt(item) !== null);
          const cells = cols.map((col, at) => {
            const sides = { top: box ? box.sides.top : 'none', bottom: box ? box.sides.bottom : 'none', left: at === 0 && box ? box.sides.left : 'none', right: at === cols.length - 1 && box ? box.sides.right : 'none' };
            const borders = ['top', 'right', 'bottom', 'left'].map(side => ' data-border-' + side + '="' + sides[side] + '"').join('');
            const style = box && box.fill ? ' style="background-color: #' + box.fill + '"' : '';
            const attrs = direction + withStyle(ParagraphFormat.markup(fmt, col.align === 'left' ? align : col.align, rtl), mark.style) + mark.attrs + keep;
            // Une image sur la ligne s'assoit sur la ligne de base du texte : la case se cale en bas, comme la ligne de Word (un logo grand à gauche, un petit à droite : leurs bas se touchent).
            return '<td colwidth="' + px[at] + '"' + style + (withImage ? ' data-valign="bottom"' : '') + borders + '><p' + attrs + '>' + itemsHtml(pieces[at]) + '</p></td>';
          });
          tabTable = '<table data-cell-padding="flush"' + (outer.before ? ' data-margin-before="' + outer.before + '"' : '') + (outer.after ? ' data-margin-after="' + outer.after + '"' : '')
            + ' style="width: ' + used + 'px' + (outer.before ? '; margin-top: ' + outer.before + 'pt' : '') + (outer.after ? '; margin-bottom: ' + outer.after + 'pt' : '') + '"><colgroup>' + px.map(width => '<col style="width: ' + width + 'px">').join('')
            + '</colgroup><tbody><tr>' + cells.join('') + '</tr></tbody></table>';
        }
      }
    }
    if (hasTab && !tabTable && hasCustomTabs(props)) lose(st, 'tabs');
    if (isOn(props.pageBreakBefore)) out.push({ raw: '<div class="page-break-marker"></div>' });
    // Les segments entre les sauts de page.
    const segments = [[]];
    st.items.forEach((item) => { if (item.pageBreak) segments.push([]); else segments[segments.length - 1].push(item); });
    // Une image « haut et bas » (`blockImageOf`) a son paragraphe, avant le texte qui la suit ; dans un titre, une liste ou un trait elle reste dans le texte, comptée.
    const splittable = !level && !list && !rule;
    if (!splittable && st.items.some(item => item.block)) count(ctx, 'floatingImages');
    // Le tableau de chiffres d'un graphique a son bloc, entre le texte d'avant et celui d'après ; dans un titre, une liste ou un trait, il ne peut pas : le graphique reste compté « non repris ».
    if (!splittable) st.items.filter(item => item.chartTable).forEach(() => count(ctx, 'charts'));
    segments.forEach((segmentItems, index) => {
      if (index > 0) out.push({ raw: '<div class="page-break-marker"></div>' });
      const parts = [];
      let current = [];
      segmentItems.forEach((item) => {
        if (splittable && item.block) { if (current.length) parts.push({ items: current }); parts.push({ items: [item], block: item.block }); current = []; }
        else if (splittable && item.chartTable) { if (current.length) parts.push({ items: current }); parts.push({ chartTable: item.chartTable }); current = []; }
        else current.push(item);
      });
      if (current.length || !parts.length || parts[parts.length - 1].block || parts[parts.length - 1].chartTable) parts.push({ items: current });
      parts.forEach((part, at) => {
        if (part.chartTable) { count(ctx, 'chartTables'); out.push({ raw: part.chartTable }); return; }
        const items = part.items;
        const html = itemsHtml(items).replace(CHART_TABLE_MARK, '');
        const empty = !html;
        if (empty && segments.length > 1 && parts.length === 1) return;
        if (tabTable) { out.push({ raw: tabTable }); return; }
        // Le format du morceau : l'espace avant reste au premier, l'espace après au dernier ; l'image garde son retrait depuis la colonne.
        const partFormat = Object.assign({}, format);
        if (at > 0) partFormat.spaceBefore = 0;
        if (at < parts.length - 1) partFormat.spaceAfter = 0;
        if (part.block) {
          delete partFormat.indentFirst;
          if (part.block.indentPt) partFormat.indentLeft = (format.indentLeft || 0) + part.block.indentPt;
        }
        const partAlign = part.block ? part.block.align : align;
        // Le bloc en balisage pour une mise en forme donnée : `blocksOf` le refait avec d'autres espaces avant et après (`spacingOf`) quand le voisin le demande.
        const render = (fmt) => {
          if (rule) return '<hr>';
          const spacing = props.spacing || {};
          // Le paragraphe d'une image « haut et bas » n'est que cette image : sa marque de paragraphe est d'un point, la ligne n'a pas la hauteur d'une ligne de texte (un trait de 2 px ne pèse pas 17 px).
          const mark = WordLayout.markup(part.block ? 1 : sizePt, markFont, { lineRule: spacing.lineRule, keepLines: isOn(props.keepLines), widowControl: props.widowControl === undefined ? true : isOn(props.widowControl), markBold: level && !st.headingBold ? false : null });
          // La trame de fond d'un titre (le titre blanc sur bandeau bleu de Word) : l'éditeur n'a pas de cadre autour d'un titre (le tableau d'une case des paragraphes sortirait le titre du plan), elle est un réglage du titre.
          const shade = level ? shadeOf(ctx, props.shd) : null;
          const attrs = direction + withStyle(ParagraphFormat.markup(fmt, partAlign, rtl), mark.style.concat(shade && shade !== 'ffffff' ? ['background-color: #' + shade, 'background-clip: content-box'] : [])) + mark.attrs + (level ? (headKind === 'none' ? ' data-unnumbered-candidate="true"' : '') + (numHang > 0 ? ' data-num-hang="' + fixed(numHang) + '"' : '') + (shade && shade !== 'ffffff' ? ' data-shade="' + shade + '"' : '') : keep);
          return level ? '<h' + level + attrs + '>' + html + '</h' + level + '>' : '<p' + attrs + '>' + html + '</p>';
        };
        const entry = { html: render(partFormat) };
        if (!rule && !part.block) entry.spacing = { render, format: partFormat, chars: html.replace(/<[^>]*>/g, '').length, sizePt, style: resolved.styleId, contextual: isOn(props.contextualSpacing), autoBefore: autoOn(props.spacing && props.spacing.beforeAutospacing), autoAfter: autoOn(props.spacing && props.spacing.afterAutospacing), list: !!(list && index === 0 && at === 0) };
        if (box) entry.box = box;
        if (list && index === 0 && at === 0) { entry.list = list; entry.rtl = rtl; }
        else if (isQuote(resolved) && !level) entry.quote = true;
        out.push(entry);
      });
    });
    st.losses.forEach(key => count(ctx, key));
    // Un paragraphe de fin de section : la page suivante commence (sauf section continue, que le saut de page coupe quand même).
    if (sectPr && !(attr(kid(sectPr, 'type'), 'val') === 'continuous')) out.push({ raw: '<div class="page-break-marker"></div>' });
    return out;
  }
  const NESTED_MIN_TWIP = 200;   // l'écart de retrait à partir duquel une liste d'une autre numérotation est une sous-liste
  // Les blocs en balisage : les listes sont emboîtées selon leur niveau (jamais de saut de niveau), une liste change quand sa sorte ou son style change (js/pptx-import.js:assemble).
  function assemble(items, ctx) {
    let out = '';
    const stack = [];
    const closeTo = (depth) => { while (stack.length > depth) out += '</li></' + (stack.pop().tag === 'ol' ? 'ol' : 'ul') + '>'; };
    // Des paragraphes consécutifs qui commencent par une case (☐ ☑ ☒) ou dont tout le texte est à chasse fixe (le bloc de code d'un export) : la liste de cases et le bloc de code de l'éditeur.
    let plain = [];
    // Ces deux regroupements sont ceux des fichiers que l'éditeur a écrits (leur aller-retour) : le ☐ d'un Word d'un autre auteur reste un caractère du texte et son texte en Courier du texte, avec les retraits et les retours à la ligne de Word
    // (une liste de cases retire chaque ligne de 28 px et revient sous le texte, pas sous la case).
    const groups = !ctx || ctx.ownFile;
    const flushPlain = () => { if (plain.length) { out += groups ? ExportCommon.groupedBlocks(plain) : plain.join(''); plain = []; } };
    items.forEach((item) => {
      if (!item.list) {
        closeTo(0);
        if (item.quote || item.raw !== undefined) { flushPlain(); out += item.quote ? '<blockquote>' + item.html + '</blockquote>' : item.raw; } else plain.push(item.html);
        return;
      }
      flushPlain();
      const l = item.list;
      let level = Math.min(l.level, stack.length);
      // Une sous-liste que d'autres programmes (et l'export Word de l'éditeur) écrivent comme une AUTRE numérotation de niveau 0 plus en retrait que la liste qui la précède : elle s'emboîte dans celle-ci.
      if (l.level === 0 && stack.length && Number.isFinite(l.indent)) {
        const open = stack.findIndex(entry => entry.id === l.id);
        if (open >= 0) {
          level = open;
        } else {
          let parent = -1;
          stack.forEach((entry, at) => { if (Number.isFinite(entry.indent) && entry.indent + NESTED_MIN_TWIP <= l.indent) parent = at; });
          level = parent + 1;
        }
      }
      closeTo(level + 1);
      const key = l.tag + ':' + l.style + ':' + l.char + ':' + l.id + ':' + (item.rtl ? 'rtl' : '');
      const top = stack[level];
      if (top && top.key === key) {
        out += '</li>';
      } else {
        if (top) closeTo(level);
        const way = TextDirection.markup(item.rtl);
        // Le retrait du texte de ses points (`listLeft`, js/word-layout.js) : depuis le bord de la page, ou depuis le texte du point qui porte la sous-liste.
        const outer = level > 0 && stack[level - 1] && Number.isFinite(stack[level - 1].left) ? stack[level - 1].left : 0;
        const indent = Number.isFinite(l.left) && Math.abs(l.left - outer) <= 400 * 20 ? ' data-list-left="' + round2(twipsToPt(l.left - outer)) + '"' : '';
        const hang = l.hang > 0 ? ' data-list-hang="' + round2(twipsToPt(l.hang)) + '"' : '';
        if (l.tag === 'ol') out += '<ol' + way + (l.style !== 'decimal' ? ' data-number-style="' + l.style + '"' : '') + (l.start > 1 ? ' start="' + l.start + '"' : '') + indent + hang + (hang && l.numText ? ' data-num-text="' + l.numText + '"' : '') + '>';
        else out += '<ul' + way + (l.style !== 'disc' ? ' data-bullet-style="' + l.style + '"' : '') + BulletFormat.markup(l.char) + indent + hang + '>';
        stack[level] = { tag: l.tag, key, id: l.id, indent: l.indent, left: l.left };
        stack.length = level + 1;
      }
      out += '<li>' + item.html;
    });
    closeTo(0);
    flushPlain();
    return out;
  }
  // Les blocs d'un conteneur (le corps, une case de tableau, un en-tête) : paragraphes, tableaux, contrôles de contenu.
  // Un cadre de paragraphe (`w:framePr`) calé contre un bord du texte, qui flotte à la hauteur du paragraphe qui le suit : le numéro de page « Plain Number 3 » de Word, `xAlign="right"`, qui partage la ligne du texte
  // de gauche d'un pied de page. Rend 'right' | 'center' | 'left' | null (pas un cadre de ce genre : lettrine, position sur la page, décalage en points).
  function frameSide(p) {
    const pPr = kid(p, 'pPr');
    const frame = pPr ? kid(pPr, 'framePr') : null;
    if (!frame || attr(frame, 'dropCap') || /^(page)$/.test(attr(frame, 'vAnchor') || '')) return null;
    const x = attr(frame, 'xAlign');
    return x === 'right' || x === 'outside' ? 'right' : x === 'center' ? 'center' : x === 'left' || x === 'inside' ? 'left' : null;
  }
  // Le paragraphe du cadre et celui qui l'ancre, en une ligne de deux cases sans trait : le texte à gauche (toute la largeur moins le cadre), le cadre à son bord. Null quand l'un des deux n'est pas un paragraphe simple
  // (un titre, un saut de page, plusieurs blocs) : le cadre reste alors un paragraphe de plus, aligné de son côté.
  function frameRow(ctx, part, framed, anchor, side, layers, depth) {
    const a = anchor ? paragraphItems(ctx, part, anchor, layers, depth) : [];
    const f = paragraphItems(ctx, part, framed, layers, depth);
    const simple = list => list.length === 1 && typeof list[0].html === 'string' && /^<p\b/.test(list[0].html) && !list[0].sect;
    const aligned = (html) => {
      const open = /^<p\b[^>]*>/.exec(html)[0];
      let tag;
      if (/ style="/.test(open)) tag = /text-align:/.test(open) ? open.replace(/text-align: [a-z]+/, 'text-align: ' + side) : open.replace(/ style="([^"]*)"/, (m, style) => ' style="' + style.replace(/;?\s*$/, '; ') + 'text-align: ' + side + '"');
      else tag = open.replace(/>$/, ' style="text-align: ' + side + '">');
      return tag + html.slice(open.length);
    };
    // Sans paragraphe après lui, le cadre est seul sur sa ligne, à son bord.
    if (!anchor) return { items: simple(f) ? [Object.assign({}, f[0], { html: aligned(f[0].html) })] : f };
    if (depth > 0 || !simple(a) || !simple(f)) return { items: f.concat(a) };
    const box = pageBoxOf(part.sect || ctx.firstSect);
    const whole = Math.round(box.width - box.left - box.right);
    const text = f[0].html.replace(/<[^>]*>/g, '');
    const size = Number((/font-size: ([\d.]+)pt/.exec(f[0].html) || [])[1]) || 11;
    const frameWidth = numAttr(kid(kid(framed, 'pPr'), 'framePr'), 'w', 0);
    const wanted = frameWidth > 0 ? frameWidth * PX_PER_TWIP : (guessWidthPt(text, size) * 1.25 + 6) * 96 / 72;
    const right = Math.min(whole - 40, Math.max(25, Math.round(wanted)));
    const widths = [whole - right, right];
    const none = ['top', 'right', 'bottom', 'left'].map(name => ' data-border-' + name + '="none"').join('');
    const cell = (html, at) => '<td colwidth="' + widths[at] + '"' + none + '>' + html + '</td>';
    const table = '<table data-cell-padding="flush" style="width: ' + whole + 'px"><colgroup><col style="width: ' + widths[0] + 'px"><col style="width: ' + widths[1] + 'px"></colgroup><tbody><tr>'
      + (side === 'left' ? cell(aligned(f[0].html), 0) + cell(a[0].html, 1) : cell(a[0].html, 0) + cell(aligned(f[0].html), 1)) + '</tr></tbody></table>';
    return { items: [{ raw: table }] };
  }
  // Une lettrine (`w:framePr w:dropCap`, la grande première lettre d'un paragraphe) : l'éditeur n'a ni habillage de lettre ni cadre de texte ; sa lettre (une à trois) rejoint le paragraphe qui la suit, en grand, au lieu de
  // rester un paragraphe de trois lignes à elle (écart de 157 px sur le banc). { text, r (ses propriétés de caractère) } ou null.
  function dropCapOf(ctx, c, layers) {
    const pPr = kid(c, 'pPr');
    const frame = pPr && kid(pPr, 'framePr');
    if (!frame || !/^(drop|margin)$/.test(attr(frame, 'dropCap') || '')) return null;
    const resolved = resolveParagraph(ctx, pPr, layers);
    let text = '';
    let rPr = null;
    descendants(c, 'r').forEach((run) => {
      const t = descendants(run, 't').map(node => node.textContent).join('');
      if (t) { text += t; if (!rPr) rPr = kid(run, 'rPr'); }
    });
    text = text.trim();
    if (!text || text.length > 3) return null;
    return { text, r: resolveRun(ctx, resolved.r, rPr) };
  }
  function blocksOf(ctx, part, container, layers, depth) {
    const out = [];
    if (!container || depth > MAX_DEPTH) return out;
    const sectionOf = container === ctx.body && depth === 0 ? sectionsOfBody(container) : null;
    const list = kids(container);
    let framedNext = -1;
    list.forEach((c, index) => {
      if (index === framedNext) return;
      ctx.at = container === ctx.body ? { container, index } : null;
      const before = out.length;
      switch (c.localName) {
        case 'p': {
          // Le cadre calé à un bord et le paragraphe qui le suit ne font qu'une ligne.
          const drop = dropCapOf(ctx, c, layers);
          const dropNext = drop && list[index + 1] && list[index + 1].localName === 'p' && !kid(kid(list[index + 1], 'pPr') || list[index + 1], 'framePr') ? list[index + 1] : null;
          if (dropNext) { framedNext = index + 1; paragraphItems(ctx, part, dropNext, layers, depth, drop).forEach(item => out.push(item)); break; }
          const side = frameSide(c);
          const next = side && list[index + 1] && list[index + 1].localName === 'p' && !kid(kid(list[index + 1], 'pPr') || list[index + 1], 'framePr') ? list[index + 1] : null;
          if (side) { if (next) framedNext = index + 1; frameRow(ctx, part, c, next, side, layers, depth).items.forEach(item => out.push(item)); break; }
          paragraphItems(ctx, part, c, layers, depth).forEach(item => out.push(item));
          break;
        }
        case 'tbl':
          if (depth > 0) { count(ctx, 'nestedTables'); out.push(...flattenTable(ctx, part, c, layers, depth)); } else out.push({ raw: tableHtml(ctx, part, c, layers, depth) });
          break;
        case 'sdt': blocksOf(ctx, part, kid(c, 'sdtContent'), layers, depth).forEach(item => out.push(item)); break;
        case 'sdtContent': case 'customXml': case 'smartTag': blocksOf(ctx, part, c, layers, depth).forEach(item => out.push(item)); break;
        case 'commentRangeStart': case 'commentRangeEnd': commentRange(ctx, c); break;
        case 'ins': case 'moveTo': count(ctx, 'trackedChanges'); blocksOf(ctx, part, c, layers, depth).forEach(item => out.push(item)); break;
        case 'del': case 'moveFrom': count(ctx, 'trackedChanges'); break;
        default: break;
      }
      if (sectionOf) for (let k = before; k < out.length; k++) out[k].sect = sectionOf[index];
    });
    // Les paragraphes qui se suivent d'une table des matières ne font qu'un repère de sommaire, compté une fois.
    const merged = [];
    out.forEach((item) => {
      if (item.toc && merged.length && merged[merged.length - 1].toc) return;
      if (item.toc) count(ctx, 'toc');
      merged.push(item);
    });
    spacingPass(ctx, merged);
    return sectionZones(ctx, finishBlocks(ctx, merged));
  }
  // Les paragraphes qui se suivent avec le même cadre n'en font qu'un (un tableau d'une case).
  function finishBlocks(ctx, merged) {
    const boxed = [];
    merged.forEach((item) => {
      const last = boxed[boxed.length - 1];
      // Word ne joint les traits de deux paragraphes que s'ils ont les mêmes retraits : un autre retrait ouvre un autre cadre.
      if (item.box && last && last.box && last.box.key === item.box.key && boxIndentKey(last.items[0]) === boxIndentKey(item)) last.items.push(item);
      else boxed.push(item.box ? { box: item.box, items: [item], sect: item.sect } : item);
    });
    return boxed.map((entry) => {
      if (!entry.items) return entry;
      // Word met l'espace avant le premier paragraphe et l'espace après le dernier HORS du cadre ; l'éditeur les fait payer dans la case. Ils passent à la marge du tableau, et l'écart du trait au texte (`w:space`) devient l'espace dans la case.
      const first = entry.items[0];
      const last = entry.items[entry.items.length - 1];
      const outer = { before: 0, after: 0 };
      const retune = (item, changes) => { if (item.spacing) { item.spacing.format = Object.assign({}, item.spacing.format, changes); item.html = item.spacing.render(item.spacing.format); } };
      // Sans trait à gauche ni à droite (un fond seul, un filet dessous) le texte de Word est exactement à la largeur de la ligne : la case n'a aucune marge sur les côtés (« sans marge », rien en haut ni en bas non plus : l'écart du trait
      // au texte est tout entier dans l'espace du paragraphe) ; avec un trait de côté, la marge « compact » de la case (1 px en haut et en bas, 3 px sur les côtés) laisse le texte à l'écart du trait, le px du haut et du bas se retranche.
      const trim = boxSideless(entry.box) ? 0 : 0.75;
      if (first.spacing) { outer.before = first.spacing.format.spaceBefore || 0; retune(first, { spaceBefore: Math.max(0, (entry.box.space.top || 0) - trim) }); }
      if (last.spacing) { outer.after = last.spacing.format.spaceAfter || 0; retune(last, { spaceAfter: Math.max(0, (entry.box.space.bottom || 0) - trim) }); }
      // Le retrait du cadre (de Word : le trait suit le retrait gauche et droit du paragraphe) passe au tableau d'une case ; le texte garde sa place, au retrait.
      const lead = boxLeadOf(entry);
      if (lead) entry.items.forEach(item => retune(item, { indentLeft: 0, indentRight: 0 }));
      return { raw: boxTable(ctx, Object.assign({}, entry.box, { outer, lead }), entry.items), sect: entry.sect };
    });
  }
  // Les retraits gauche et droit (pt) de l'élément d'un cadre : ce qui l'écarte de la marge ; la clé qui sépare deux cadres de retraits différents.
  const boxIndentsOf = item => (item && item.spacing && !item.list ? { left: item.spacing.format.indentLeft || 0, right: item.spacing.format.indentRight || 0, first: item.spacing.format.indentFirst || 0 } : { left: 0, right: 0, first: 0 });
  const boxIndentKey = item => { const x = boxIndentsOf(item); return x.left + '|' + x.right; };
  // Le retrait que le cadre prend sur lui ({ left, right } en px), ou null : sans retrait, avec une suspension (le premier retrait sort de la case) ou avec des points de liste, le texte garde son retrait dans la case.
  function boxLeadOf(entry) {
    if (entry.items.some(item => item.list || !item.spacing)) return null;
    const first = boxIndentsOf(entry.items[0]);
    if ((!first.left && !first.right) || entry.items.some(item => boxIndentsOf(item).first < 0)) return null;
    return { left: first.left * 96 / 72, right: first.right * 96 / 72 };
  }
  // La section (`w:sectPr`) de chaque enfant du corps : celle du paragraphe qui la termine, la dernière du corps pour ce qui suit.
  function sectionsOfBody(container) {
    const list = kids(container);
    const out = new Array(list.length);
    let start = 0;
    list.forEach((c, i) => {
      const own = c.localName === 'p' ? kid(kid(c, 'pPr'), 'sectPr') : null;
      if (own) { for (let k = start; k <= i; k++) out[k] = own; start = i + 1; }
    });
    const last = kid(container, 'sectPr');
    for (let k = start; k < list.length; k++) out[k] = last;
    return out;
  }
  // Les colonnes d'une section : { left, gap, width } en pixels de mise en page (colonne de gauche, intervalle, largeur du texte) pour DEUX colonnes, null sinon (une colonne, ou trois et plus : comptées).
  function columnsOf(sectPr) {
    const cols = sectPr ? kid(sectPr, 'cols') : null;
    if (!cols || numAttr(cols, 'num', 1) !== 2) return null;
    const size = kid(sectPr, 'pgSz');
    const margin = kid(sectPr, 'pgMar');
    const width = numAttr(size, 'w', 11906) - numAttr(margin, 'left', 1440) - numAttr(margin, 'right', 1440);
    const own = kids(cols, 'col');
    const unequal = /^(0|false|off)$/i.test(String(attr(cols, 'equalWidth') || '')) && own.length >= 2;
    const gap = unequal ? numAttr(own[0], 'space', 708) : numAttr(cols, 'space', 708);
    const left = unequal ? numAttr(own[0], 'w', (width - gap) / 2) : (width - gap) / 2;
    if (!(width > 0) || !(left > 0) || left + gap >= width) return null;
    return { left: left * PX_PER_TWIP, gap: gap * PX_PER_TWIP, width: width * PX_PER_TWIP };
  }
  // La hauteur estimée d'un bloc dans une colonne de `colPx` (le nombre de lignes d'après la longueur du texte, un caractère ~ 0,52 de la taille du corps) : sert à équilibrer les deux colonnes.
  function estimatedHeightPx(item, colPx) {
    const sp = item.spacing;
    if (!sp) return 0;
    const sizePx = (sp.sizePt || 10) * 96 / 72;
    const lines = Math.max(1, Math.ceil(sp.chars * 0.52 * sizePx / Math.max(60, colPx)));
    // Un paragraphe vide n'a que sa ligne : ses espaces ne comptent pas (Word et LibreOffice les rangent à la suite du texte).
    return lines * (sp.format.lineHeight || 1.15) * sizePx + (sp.chars ? ((sp.format.spaceBefore || 0) + (sp.format.spaceAfter || 0)) * 96 / 72 : 0);
  }
  // Les sections à deux colonnes de Word : une zone « 2 colonnes » de l'éditeur (le texte de la section, réparti entre les deux colonnes comme Word équilibre une section continue). Une zone est UN bloc de la page : seule
  // une section courte (moins d'un tiers de page) devient une zone ; une plus longue reste sur une colonne, et le compte rendu le dit.
  function sectionZones(ctx, items) {
    if (!ctx.body || !items.some(item => item.sect)) return items;
    const out = [];
    let i = 0;
    while (i < items.length) {
      const sect = items[i].sect;
      let j = i + 1;
      while (j < items.length && items[j].sect === sect) j++;
      const run = items.slice(i, j);
      i = j;
      const spec = sect ? columnsOf(sect) : null;
      if (!spec || !run.length) { out.push(...run); continue; }
      const page = firstPageBox(ctx);
      const colPx = spec.left;
      const heights = run.map(item => estimatedHeightPx(item, colPx));
      const total = heights.reduce((a, b) => a + b, 0);
      const weighed = run.length;
      const counted = total;
      if (total > (page.height - page.top - page.bottom) / 3) { out.push(...run); continue; }
      let best = 0;
      let bestMax = Infinity;
      let acc = 0;
      // À hauteur presque égale (3 px), la coupure la plus tôt : le texte qui ne tient pas dans la colonne de gauche passe à droite (le bloc « Service » d'une note, à droite de l'adresse).
      // La colonne de gauche n'est jamais vide quand la section a du texte : un seul paragraphe reste à gauche.
      for (let k = 0; k <= weighed; k++) {
        const mx = Math.max(acc, counted - acc);
        if (k >= 1 && mx < bestMax - 3) { bestMax = mx; best = k; }
        if (k < weighed) acc += heights[k];
      }
      // Un trait de fin de section qui rompt la colonne (saut de page) ne se range pas dans une zone.
      const column = list => (list.length ? assemble(list, ctx) : '') || '<p></p>';
      const mm = round2(spec.left * 25.4 / 96);
      ctx.columnsDone.add(sect);
      out.push({ raw: '<div class="two-columns-zone" style="--layout-left: ' + mm + 'mm; --layout-left-mm: ' + mm + 'mm" data-zone-gap="' + round2(spec.gap) + '"><div class="two-columns-column">' + column(run.slice(0, best)) + '</div><div class="two-columns-column">' + column(run.slice(best)) + '</div></div>', sect });
    }
    return out;
  }
  // Les espaces entre deux paragraphes qui se suivent, comme Word les compte (l'éditeur les pose en remplissage de chaque paragraphe : ils s'additionnent, rien ne s'y annule seul) :
  //  - « Ne pas ajouter d'espace entre les paragraphes de même style » (`w:contextualSpacing`) : l'espace après un paragraphe qui l'a, avant un voisin du même style, tombe ; de même l'espace avant ;
  //  - l'espace automatique (`beforeAutospacing`, `afterAutospacing`, celui du HTML : 14 pt) ne s'additionne à rien : entre deux éléments d'une liste il est nul, ailleurs il se confond avec l'espace
  //    de l'autre paragraphe (le plus grand des deux compte, pas leur somme).
  // `items` : les blocs du conteneur dans l'ordre ; seuls ceux qui portent `spacing` (un paragraphe ou un titre) y prennent part, tout autre bloc (tableau, saut de page) rompt la suite.
  function spacingPass(ctx, items) {
    const need = [];
    for (let i = 1; i < items.length; i++) {
      const a = items[i - 1].spacing;
      const b = items[i].spacing;
      if (!a || !b) continue;
      const over = (entry) => { const at = need.find(n => n.entry === entry); if (at) return at; const created = { entry, over: {} }; need.push(created); return created; };
      const after = () => (over(items[i - 1]).over.spaceAfter !== undefined ? over(items[i - 1]).over.spaceAfter : (a.format.spaceAfter || 0));
      if (b.contextual && a.style === b.style) over(items[i]).over.spaceBefore = 0;
      if (a.contextual && a.style === b.style) over(items[i - 1]).over.spaceAfter = 0;
      if (ctx.spaceMax && !(a.autoAfter || b.autoBefore) && !(b.contextual && a.style === b.style)) {
        const gapAfter = after();
        const wanted = over(items[i]).over.spaceBefore !== undefined ? over(items[i]).over.spaceBefore : (b.format.spaceBefore || 0);
        over(items[i]).over.spaceBefore = Math.max(0, Math.max(gapAfter, wanted) - gapAfter);
      }
      if (a.autoAfter || b.autoBefore) {
        if (a.list && b.list) {
          if (a.autoAfter) over(items[i - 1]).over.spaceAfter = 0;
          if (b.autoBefore) over(items[i]).over.spaceBefore = 0;
        } else {
          const gapAfter = after();
          const wanted = over(items[i]).over.spaceBefore !== undefined ? over(items[i]).over.spaceBefore : (b.format.spaceBefore || 0);
          over(items[i]).over.spaceBefore = Math.max(0, Math.max(gapAfter, wanted) - gapAfter);
        }
      }
    }
    need.forEach(({ entry, over }) => {
      const spacing = entry.spacing;
      if (over.spaceBefore !== undefined) spacing.format = Object.assign({}, spacing.format, { spaceBefore: over.spaceBefore });
      if (over.spaceAfter !== undefined) spacing.format = Object.assign({}, spacing.format, { spaceAfter: over.spaceAfter });
      entry.html = spacing.render(spacing.format);
    });
  }
  // Un tableau dans une case : l'éditeur n'a pas de tableau dans un tableau, ses cases sont reprises l'une après l'autre.
  function flattenTable(ctx, part, tbl, layers, depth) {
    const out = [];
    kids(tbl, 'tr').forEach(tr => kids(tr, 'tc').forEach(tc => blocksOf(ctx, part, tc, layers, depth + 1).forEach(item => out.push(item))));
    return out;
  }

  // --- Les tableaux ----------------------------------------------------------------------------------------------------------------------------------------------------------------
  // Ce que le style de tableau demande d'une région (première ligne, bandes, première colonne...) : ses propriétés de paragraphe et de caractère, de case et de tableau.
  function conditionOf(chain, type) {
    const out = { p: {}, r: {}, tc: {}, tbl: {} };
    chain.forEach(style => style.conditions.forEach((cond) => {
      if (attr(cond, 'type') !== type) return;
      mergeInto(out.p, kid(cond, 'pPr'));
      mergeInto(out.r, kid(cond, 'rPr'));
      mergeInto(out.tc, kid(cond, 'tcPr'));
      mergeInto(out.tbl, kid(cond, 'tblPr'));
    }));
    return out;
  }
  // Les traits d'un jeu de propriétés (`tblBorders` ou `tcBorders`) : { top, bottom, left, right, insideH, insideV } -> élément.
  function bordersOf(props, tag) {
    const box = props && props[tag] && props[tag].el;
    const out = {};
    kids(box).forEach((side) => {
      const name = side.localName === 'start' ? 'left' : (side.localName === 'end' ? 'right' : side.localName);
      out[name] = side;
    });
    return out;
  }
  // Un trait de Word en valeur de l'éditeur : 'none', ou '#rrggbb' (le trait fin de cette couleur). Épaisseur et sorte (pointillé, double...) ne se gardent pas : la sorte qui n'est pas unie est comptée.
  function borderValue(ctx, side, losses) {
    if (!side) return null;
    const val = attr(side, 'val') || 'single';
    if (NO_BORDER.test(val)) return 'none';
    if (!/^single$/i.test(val) && losses) losses.add('borderStyles');
    const color = colorOf(ctx.theme, { val: attr(side, 'color'), themeColor: attr(side, 'themeColor'), themeShade: attr(side, 'themeShade'), themeTint: attr(side, 'themeTint') });
    return '#' + (color || '000000');
  }
  const LOOK_BITS = { firstRow: 0x20, lastRow: 0x40, firstColumn: 0x80, lastColumn: 0x100, noHBand: 0x200, noVBand: 0x400 };
  function tableLook(direct) {
    const look = direct.tblLook;
    const out = {};
    if (!look) return out;
    const mask = look.val !== undefined ? parseInt(look.val, 16) || 0 : 0;
    Object.keys(LOOK_BITS).forEach((key) => {
      out[key] = look[key] !== undefined ? /^(1|true|on)$/i.test(look[key]) : (mask & LOOK_BITS[key]) !== 0;
    });
    return out;
  }

  // Les marges des cases (`w:tblCellMar`) d'un tableau : celles du tableau, sinon de son style, sinon celles que Word donne sans rien dire (0 en haut et en bas, 108 twips sur les côtés). Rend { level, exact } : le
  // niveau de marges de l'éditeur (js/cell-padding.js) quand les marges sont exactement les siennes (compact, normal, large, sans marge, ou « marges de Word » sans rien d'écrit) ; sinon « marges de Word » avec les
  // marges EXACTES en px (`exact` : { x, y }), pour que chaque ligne ait la hauteur de Word (170 twips = 11,33 px en haut et en bas, pas les 8 px du niveau « large » : 3 px de moins par ligne, cumulés sur tout le
  // tableau). Des marges haute et basse (ou gauche et droite) qui diffèrent se partagent : la hauteur d'une ligne et la largeur du texte restent celles de Word.
  function cellPaddingOf(direct, whole) {
    const sides = { top: 0, left: 108, bottom: 0, right: 108 };
    [whole.tbl && whole.tbl.tblCellMar, direct.tblCellMar].forEach((holder) => {
      const box = holder && holder.el;
      if (!box) return;
      Object.keys(sides).forEach((side) => {
        const el = kid(box, side === 'left' ? ['left', 'start'] : side === 'right' ? ['right', 'end'] : side);
        const width = el ? numAttr(el, 'w', NaN) : NaN;
        if (Number.isFinite(width) && width >= 0) sides[side] = width;
      });
    });
    const y = (sides.top + sides.bottom) / 2 * PX_PER_TWIP;
    const x = (sides.left + sides.right) / 2 * PX_PER_TWIP;
    let best = null;
    Object.keys(CellPadding.PX).forEach((level) => {
      const gap = Math.abs(CellPadding.PX[level].y - y) + Math.abs(CellPadding.PX[level].x - x);
      if (!best || gap < best.gap - 1e-9) best = { level, gap };
    });
    if (best.gap <= 0.05 || x > 60 || y > 60) return { level: best.level, exact: null };
    return { level: CellPadding.WORD, exact: { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 } };
  }
  function tableHtml(ctx, part, tbl, layers, depth) {
    const tblPr = kid(tbl, 'tblPr');
    const styleId = attr(kid(tblPr, 'tblStyle'), 'val') || ctx.styles.defaultTable;
    const chain = styleChain(ctx.styles, styleId);
    const direct = mergeInto({}, tblPr);
    const look = tableLook(direct);
    const whole = { p: {}, r: {}, tc: {}, tbl: {} };
    chain.forEach((style) => { layer(whole.p, style.p); layer(whole.r, style.r); mergeInto(whole.tc, style.tcPr); mergeInto(whole.tbl, style.tblPr); });
    const losses = new Set();
    // Les lignes et leurs cases, chacune avec sa colonne de départ (la grille compte les colonnes avant les fusions).
    const rows = kids(tbl, 'tr').map((tr) => {
      const trPr = kid(tr, 'trPr');
      let col = Math.min(HtmlSanitize.MAX_SPAN, Math.max(0, Number(attr(kid(trPr, 'gridBefore'), 'val')) || 0));
      const cells = [];
      const take = (tc) => {
        const tcPr = kid(tc, 'tcPr');
        const span = HtmlSanitize.spanValue(attr(kid(tcPr, 'gridSpan'), 'val')); // 1 à 1 000 : un gridSpan de 9999999 bâtissait une grille de cette largeur
        const merge = kid(tcPr, 'vMerge');
        cells.push({ tc, tcPr, col, span, vmerge: merge ? (attr(merge, 'val') === 'restart' ? 'restart' : 'continue') : null, down: 1, skip: false });
        col += span;
      };
      kids(tr).forEach((c) => { if (c.localName === 'tc') take(c); else if (c.localName === 'sdt') kids(kid(c, 'sdtContent'), 'tc').forEach(take); });
      return { tr, trPr, cells, height: numAttr(kid(trPr, 'trHeight'), 'val', 0), cantSplit: ((el) => !!el && !/^(0|false|off)$/i.test(String(attr(el, 'val') == null ? '' : attr(el, 'val'))))(kid(trPr, 'cantSplit')) };
    });
    let grid = kids(kid(tbl, 'tblGrid'), 'gridCol').map(g => numAttr(g, 'w', 0));
    const columns = Math.max(grid.length, ...rows.map(row => row.cells.reduce((n, c) => Math.max(n, c.col + c.span), 0)), 1);
    if (grid.length < columns) {
      const known = grid.slice();
      grid = [];
      for (let i = 0; i < columns; i++) grid.push(known[i] || 1440);
    }
    // Les fusions verticales : la case de départ compte les cases qui la continuent dessous.
    rows.forEach((row, r) => row.cells.forEach((cell) => {
      if (cell.vmerge !== 'restart') return;
      for (let rr = r + 1; rr < rows.length; rr++) {
        const below = rows[rr].cells.find(c => c.col === cell.col && c.vmerge === 'continue');
        if (!below) break;
        below.skip = true;
        cell.down += 1;
      }
    }));
    rows.forEach(row => row.cells.forEach((cell) => { if (cell.vmerge === 'continue' && !cell.skip) cell.skip = true; }));
    // Les lignes de titres (`w:tblHeader`) : Word les reprend en haut de chaque page où le tableau se poursuit. Ce sont les lignes du début qui la portent, de suite ; leurs cases sont des <th> (ExportCommon.headerRowCount : le PDF, le Word,
    // l'ODT les reprennent de même). Rien ne se répète quand toutes les lignes en sont, ni au-delà d'une case fusionnée sur plusieurs lignes qui déborde sous elles.
    let headerRows = 0;
    const flagged = (trPr) => { const el = kid(trPr, 'tblHeader'); return !!el && !/^(0|false|off)$/i.test(String(attr(el, 'val') == null ? '' : attr(el, 'val'))); };
    while (headerRows < rows.length && flagged(rows[headerRows].trPr)) headerRows += 1;
    if (headerRows === rows.length) headerRows = 0;
    while (headerRows > 0 && rows.slice(0, headerRows).some((row, r) => row.cells.some(cell => !cell.skip && r + cell.down > headerRows))) headerRows -= 1;
    const widthsPx = grid.map(w => Math.max(1, Math.round(w * PX_PER_TWIP)));
    const directBorders = bordersOf(direct, 'tblBorders');
    const wholeBorders = bordersOf(whole.tbl, 'tblBorders');
    const wholeCellBorders = bordersOf(whole.tc, 'tcBorders');
    const lastRow = rows.length - 1;
    const dataFirst = look.firstRow ? 1 : 0;
    const dataLast = look.lastRow ? lastRow - 1 : lastRow;
    const dataColFirst = look.firstColumn ? 1 : 0;
    const dataColLast = look.lastColumn ? columns - 2 : columns - 1;
    const padding = cellPaddingOf(direct, whole);
    // La place d'un tableau plus étroit que le texte : centré ou à droite (`w:jc`), ou retiré de la marge de gauche (`w:tblInd`, twips), du tableau ou de son style ; au niveau du texte seulement (la case d'un autre tableau, une
    // liste, ne le dit pas : js/word-layout.js, `tableAlign`, `tableIndent`).
    const placeOf = (name) => { const found = direct[name] || whole.tbl[name]; return found || null; };
    const jc = String((placeOf('jc') || {}).val || '').toLowerCase();
    const alignment = depth === 0 ? (jc === 'center' ? 'center' : jc === 'right' || jc === 'end' ? 'right' : null) : null;
    const indentTwip = depth === 0 && !alignment && placeOf('tblInd') && /^(dxa)?$/i.test(String(placeOf('tblInd').type || '')) ? Number(placeOf('tblInd').w) : 0;
    // Un retrait négatif n'est repris que d'un fichier que l'éditeur a écrit (le cadre d'un paragraphe de Word, traits hors de la marge : aller-retour) ; celui d'un Word d'un autre auteur compte la marge de case selon la
    // version de Word et reste à la marge.
    const outsetTwip = ctx.ownFile && indentTwip < 0 ? Math.max(indentTwip, -WordLayout.MAX_TABLE_OUTSET_PX / PX_PER_TWIP) : 0;
    const indentPx = indentTwip > 0 ? Math.round(indentTwip * PX_PER_TWIP * 100) / 100 : Math.round(outsetTwip * PX_PER_TWIP * 100) / 100;
    const place = (alignment ? ' data-table-align="' + alignment + '"' : '') + (Math.abs(indentPx) > 0.5 ? ' data-table-indent="' + indentPx + '"' : '');
    let html = '<table' + place + (padding.level === CellPadding.NORMAL ? '' : ' ' + CellPadding.ATTR + '="' + padding.level + '"' + (padding.exact ? ' data-pad-x="' + padding.exact.x + '" data-pad-y="' + padding.exact.y + '"' : '')) + ' style="width: ' + widthsPx.reduce((a, b) => a + b, 0) + 'px"><colgroup>' + widthsPx.map(w => '<col style="width: ' + w + 'px">').join('') + '</colgroup><tbody>';
    rows.forEach((row, r) => {
      const height = row.height > 0 ? Math.round(row.height * PX_PER_TWIP) : 0;
      html += '<tr' + (height ? ' data-row-height="' + height + '" style="height: ' + height + 'px"' : '') + (row.cantSplit ? ' data-cant-split="true"' : '') + '>';
      row.cells.forEach((cell) => {
        if (cell.skip) return;
        const c = cell.col;
        // Les régions du style de tableau qui touchent cette case, de la moins à la plus prioritaire.
        const types = [];
        if (!look.noHBand && r >= dataFirst && r <= dataLast) types.push(((r - dataFirst) % 2 === 0) ? 'band1Horz' : 'band2Horz');
        if (!look.noVBand && c >= dataColFirst && c <= dataColLast) types.push(((c - dataColFirst) % 2 === 0) ? 'band1Vert' : 'band2Vert');
        if (look.firstColumn && c === 0) types.push('firstCol');
        if (look.lastColumn && c + cell.span >= columns) types.push('lastCol');
        if (look.firstRow && r === 0) types.push('firstRow');
        if (look.lastRow && r + cell.down - 1 >= lastRow && lastRow > 0) types.push('lastRow');
        if (look.firstRow && look.firstColumn && r === 0 && c === 0) types.push('nwCell');
        const conds = types.map(type => conditionOf(chain, type));
        const own = mergeInto({}, cell.tcPr);
        const textLayers = (layers || []).concat([{ p: whole.p, r: whole.r }], conds.map(k => ({ p: k.p, r: k.r })));
        // Le fond : la case, puis les régions (la plus prioritaire d'abord), puis le style.
        const fillOf = (props) => {
          const shd = props.shd;
          // Un motif (`pct25`, rayures) est celui de l'éditeur (`patternOf`, ci-dessous) sur le fond `w:fill` ; la trame pleine (`solid`) est l'encre.
          if (shd && shd.val !== undefined && !/^(?:clear|nil|solid)$/i.test(shd.val)) return shd.fill !== undefined && !/^auto$/i.test(shd.fill) ? shadeOf(ctx, { fill: shd.fill, themeFill: shd.themeFill, themeFillShade: shd.themeFillShade, themeFillTint: shd.themeFillTint }) : null;
          return shadeOf(ctx, shd);
        };
        let fill = fillOf(own);
        for (let i = conds.length - 1; i >= 0 && !fill; i--) fill = fillOf(conds[i].tc);
        if (!fill) fill = fillOf(whole.tc);
        // Une trame de Word (`w:shd w:val` autre que « clear » et « solid ») : le motif de l'éditeur (js/cell-pattern.js), l'encre en `w:color`, le fond de la case en `w:fill`.
        const patternOf = () => {
          const layers = [own].concat(conds.map(k => k.tc), [whole.tc]);
          const found = layers.find(props => props.shd && props.shd.val !== undefined && !/^(?:clear|nil|solid)$/i.test(props.shd.val));
          const kind = found && CellPattern.fromWord(found.shd.val);
          const ink = found && /^[0-9a-f]{6}$/i.test(found.shd.color || '') ? '#' + found.shd.color.toLowerCase() : null;
          return kind && ink ? { kind, ink } : null;
        };
        const pattern = patternOf();
        // Les traits : la case, les régions, le tableau, le style ; la face intérieure ou extérieure selon la place de la case.
        const ownBorders = bordersOf(own, 'tcBorders');
        const edges = { top: r === 0, bottom: r + cell.down - 1 >= lastRow, left: c === 0, right: c + cell.span >= columns };
        const outer = { top: 'top', bottom: 'bottom', left: 'left', right: 'right' };
        const inner = { top: 'insideH', bottom: 'insideH', left: 'insideV', right: 'insideV' };
        let borderAttrs = '';
        ['top', 'right', 'bottom', 'left'].forEach((side) => {
          const tableName = edges[side] ? outer[side] : inner[side];
          let found = ownBorders[side];
          for (let i = conds.length - 1; i >= 0 && !found; i--) {
            const cb = bordersOf(conds[i].tc, 'tcBorders');
            const tb = bordersOf(conds[i].tbl, 'tblBorders');
            found = cb[side] || tb[tableName];
          }
          if (!found) found = directBorders[tableName] || wholeCellBorders[side] || wholeBorders[tableName];
          const value = borderValue(ctx, found, losses) || 'none';
          borderAttrs += ' data-border-' + side + '="' + value + '"';
        });
        const valign = attr(kid(cell.tcPr, 'vAlign'), 'val');
        const span = widthsPx.slice(c, c + cell.span);
        const content = assemble(blocksOf(ctx, part, cell.tc, textLayers, depth + 1), ctx);
        const tag = r < headerRows ? 'th' : 'td';
        html += '<' + tag + (cell.span > 1 ? ' colspan="' + cell.span + '"' : '') + (cell.down > 1 ? ' rowspan="' + cell.down + '"' : '') + ' colwidth="' + span.join(',') + '"'
          + (pattern ? ' data-fill-pattern="' + pattern.kind + '" data-fill-ink="' + pattern.ink + '" style="' + (fill ? 'background-color: #' + fill + '; ' : '') + escAttr(CellPattern.attributes(pattern).style) + '"'
            : (fill ? ' style="background-color: #' + fill + '"' : '')) + (valign === 'center' ? ' data-valign="middle"' : (valign === 'bottom' ? ' data-valign="bottom"' : '')) + borderAttrs + '>'
          + (content || '<p></p>') + '</' + tag + '>';
      });
      html += '</tr>';
    });
    html += '</tbody></table>';
    losses.forEach(key => count(ctx, key));
    return html;
  }

  // --- La page, les en-têtes et pieds de page, les notes --------------------------------------------------------------------------------------------------------------------
  // Les formats que l'éditeur nomme (côté court, côté long, en millimètres) ; tout autre est un format libre « LARGEURxHAUTEUR ».
  const NAMED_FORMATS = [['A3', 297, 420], ['A4', 210, 297], ['A5', 148, 210], ['A6', 105, 148]];
  function pageOf(sectPr) {
    const size = kid(sectPr, 'pgSz');
    const margin = kid(sectPr, 'pgMar');
    let w = numAttr(size, 'w', 11906);
    let h = numAttr(size, 'h', 16838);
    const landscape = w > h;
    const short = Math.min(w, h) * MM_PER_TWIP;
    const long = Math.max(w, h) * MM_PER_TWIP;
    const named = NAMED_FORMATS.find(f => Math.abs(f[1] - short) < 1.5 && Math.abs(f[2] - long) < 1.5);
    const tenthText = value => String(Math.round(value * 10) / 10);
    const tenth = value => Math.round(value * 10) / 10;
    const format = PageLayout.normalizeFormat(named ? named[0] : tenthText(short) + 'x' + tenthText(long));
    const mm = (name, fallback) => Math.max(0, Math.abs(numAttr(margin, name, fallback)) * MM_PER_TWIP);
    return {
      top: tenth(mm('top', 1440)), right: tenth(mm('right', 1440)), bottom: tenth(mm('bottom', 1440)), left: tenth(mm('left', 1440)),
      orientation: landscape ? PageLayout.LANDSCAPE : PageLayout.PORTRAIT, format,
      // Le document se met en page comme Word (js/word-layout.js) ; l'en-tête et le pied sont à `w:header` et `w:footer` du bord de la feuille (708 twips = 12,5 mm par défaut).
      wordLayout: { header: Math.abs(numAttr(margin, 'header', 708)) * MM_PER_TWIP, footer: Math.abs(numAttr(margin, 'footer', 708)) * MM_PER_TWIP },
    };
  }
  const samePage = (a, b) => ['top', 'right', 'bottom', 'left'].every(k => Math.abs(a[k] - b[k]) < 0.6) && a.orientation === b.orientation && a.format === b.format;
  // Le sens de la page ne compte pas : une page tournée est reprise (turnedPages), seuls les marges et le format d'une autre section se perdent.
  const sameSheet = (a, b) => samePage(Object.assign({}, a, { orientation: b.orientation }), b);
  // Les sections qui tournent la page (une page 2 en paysage) : le saut de page qui ouvre la section porte son sens (`data-page-orientation`, js/page-sections.js), l'éditeur, la Lecture, le PDF et le Word le lisent ;
  // le sens de la première section est celui des marges du document (`pageOf`). Un saut de page qui finissait la section d'avant (paragraphe de fin de section) devient ce saut tourné ; une section continue, que Word
  // ouvre aussi sur une page neuve quand elle tourne la page, en reçoit un.
  function turnedPages(items) {
    const senses = new Map();
    const senseOf = (sect) => { if (!senses.has(sect)) senses.set(sect, pageOf(sect).orientation); return senses.get(sect); };
    const PLAIN = '<div class="page-break-marker"></div>';
    const out = [];
    let sect = null;
    items.forEach((item) => {
      if (item.sect && sect && item.sect !== sect && senseOf(item.sect) !== senseOf(sect)) {
        const marker = '<div class="page-break-marker"' + PageSections.attrsFor(senseOf(item.sect)) + '></div>';
        const last = out[out.length - 1];
        if (last && last.raw === PLAIN) out[out.length - 1] = Object.assign({}, last, { raw: marker });
        else out.push({ raw: marker, sect: item.sect });
      }
      if (item.sect) sect = item.sect;
      out.push(item);
    });
    return out;
  }

  // Le texte brut d'une note de bas de page (l'éditeur la garde en texte, sur une ligne).
  function plainNote(note) {
    const parts = [];
    kids(note, 'p').forEach((p) => {
      let text = '';
      descendants(p, 'r').forEach((run) => {
        if (kid(run, 'footnoteRef') || kid(run, 'endnoteRef')) return;
        kids(run).forEach((c) => { if (c.localName === 't') text += c.textContent; else if (c.localName === 'tab' || c.localName === 'br' || c.localName === 'cr') text += ' '; });
      });
      if (text.trim()) parts.push(text.replace(/\s+/g, ' ').trim());
    });
    return parts.join(' ');
  }
  async function readNotes(pkg, path, tag) {
    const out = new Map();
    const doc = await pkg.xml(path);
    if (!doc) return out;
    kids(doc.documentElement, tag).forEach((note) => {
      const type = attr(note, 'type');
      if (type && type !== 'normal') return;
      out.set(attr(note, 'id'), plainNote(note));
    });
    return out;
  }

  // La section qui porte le plus de texte (le corps du document) : son rang dans `sections` (la première en cas d'égalité). Les sections se comptent comme `blocksOf` les range : une qui se ferme dans un paragraphe du corps, la dernière
  // dans `w:body`. Un compte qui ne tombe pas juste (une section dans un contrôle de contenu) laisse la première section avec des en-têtes, à défaut la première.
  function mainSectionOf(body, sections) {
    const weights = [0];
    kids(body).forEach((block) => {
      if (block.localName === 'sectPr') return;
      const paragraphs = (block.localName === 'p' ? 1 : 0) + descendants(block, 'p').length;
      const texts = descendants(block, 't').reduce((sum, t) => sum + t.textContent.length, 0);
      weights[weights.length - 1] += texts + paragraphs * 40 + descendants(block, 'drawing').length * 300;
      const props = block.localName === 'p' ? kid(block, 'pPr') : null;
      if (props && kid(props, 'sectPr')) weights.push(0);
    });
    while (weights.length > sections.length && weights[weights.length - 1] === 0) weights.pop();
    if (weights.length !== sections.length) {
      const own = sections.findIndex(s => kids(s, ['headerReference', 'footerReference']).length);
      return own < 0 ? 0 : own;
    }
    return weights.reduce((best, weight, at) => (weight > weights[best] ? at : best), 0);
  }
  // La zone d'en-tête ou de pied de page d'un type (`default`, `first`) d'une section : son HTML ('' quand elle n'a rien). `slot` : la place qu'elle prend dans l'éditeur (`default` : les pages d'après la première, `first` : la première),
  // qui n'est pas toujours son type (la zone « default » de la première section sert à la première page quand les autres pages prennent celle d'une autre section).
  async function zoneHtml(ctx, docRels, sectPr, refName, type, slot = type) {
    const ref = kids(sectPr, refName).find(el => attr(el, 'type') === type);
    const entry = ref ? docRels.byId.get(relAttr(ref, 'id')) : null;
    const doc = entry && entry.target ? await ctx.pkg.xml(entry.target) : null;
    if (!doc) return '';
    const rels = await ctx.pkg.rels(entry.target);
    // `sect` (ses marges et ses distances), `footer`, `hasText` (du texte ou un champ à contourner) et `layers` (les images flottantes que la zone ne garde pas : `zoneLayerOf`) ne servent qu'aux zones.
    const hasText = descendants(doc.documentElement, 't').some(t => t.textContent.trim()) || descendants(doc.documentElement, 'instrText').length > 0;
    const part = { path: entry.target, rels, images: await loadImages(ctx, rels), charts: new Map(), zone: true, sect: sectPr, footer: refName === 'footerReference', hasText, layers: [], wraps: [] };
    const items = blocksOf(ctx, part, doc.documentElement, [], 0);
    const html = assemble(items, ctx);
    // Un en-tête fait de logos ancrés et de lignes vides n'a plus rien à montrer une fois ses logos posés sur la feuille : l'éditeur ne lui donne alors aucune hauteur. Word, lui, compte chaque ligne vide et commence le
    // corps sous l'en-tête quand il descend plus bas que la marge du haut : cette hauteur-là est gardée comme une poussée (`headerClearOf`), au même titre que l'habillage d'une image.
    if (!part.footer && !PageLayout.hasZoneContent(html)) part.blankBottomPx = numAttr(kid(sectPr, 'pgMar'), 'header', 708) * PX_PER_TWIP + blankLinesPx(items);
    ctx.zoneLayers.push({ type: slot, layers: part.layers, clear: part.footer ? 0 : headerClearOf(part) });
    return html;
  }
  // Les images flottantes des en-têtes et pieds, posées sur la feuille : celles de la zone de toutes les pages sont répétées (`data-repeat`), celles de la première page seule (`titlePg`, zone `first`) ne le sont pas,
  // et une image que les deux zones portent n'est posée qu'une fois (répétée). Rend [{ html, spec }] dans l'ordre du document, à poser avant tout le reste du corps (leurs repères passent avant ceux du corps).
  function zoneLayersHtml(ctx, firstApplies) {
    const out = [];
    const seen = new Set();
    const keyOf = layer => layer.html.replace(' data-repeat="true"', '') + JSON.stringify(layer.spec);
    ctx.zoneLayers.filter(zone => zone.type === 'default').forEach(zone => zone.layers.forEach((layer) => {
      if (seen.has(keyOf(layer))) return;
      seen.add(keyOf(layer));
      out.push(layer);
    }));
    if (firstApplies) {
      ctx.zoneLayers.filter(zone => zone.type === 'first').forEach(zone => zone.layers.forEach((layer) => {
        if (seen.has(keyOf(layer))) return;
        seen.add(keyOf(layer));
        out.push({ html: layer.html.replace(' data-repeat="true"', ''), spec: layer.spec });
      }));
    }
    return out;
  }
  // Pose ces images au début du premier paragraphe du corps (un calque ne pèse pas dans la ligne) ; sans paragraphe, dans un paragraphe qui les porte.
  function withZoneLayers(html, layers) {
    if (!layers.length) return html;
    const imgs = layers.map(layer => layer.html.replace(/>$/, anchorAttr(layer.spec) + '>')).join('');
    const open = /<(p|h[1-6])\b[^>]*>/.exec(html);
    if (open) return html.slice(0, open.index + open[0].length) + imgs + html.slice(open.index + open[0].length);
    return '<p>' + imgs + '</p>' + html;
  }

  // L'auteur que les exports de l'éditeur écrivent dans docProps/core.xml : « Un-named » (celui que la bibliothèque `docx` donne sans rien dire : tous les fichiers écrits avant ce changement) ou le nom du produit. Un fichier d'un autre
  // auteur (Word, LibreOffice, Google Docs...) n'est pas un fichier de l'éditeur.
  const OWN_CREATORS = /^(Un-named|Grist Factory)$/;
  // --- Le document -----------------------------------------------------------------------------------------------------------------------------------------------------------------------
  // Le document d'un paquet Word : { html, page, headerFooter (ou null), report: [{ key, n }], paragraphs }.
  async function fromBuffer(buffer, options) {
    const pkg = await openPackage(buffer);
    const mainTarget = await (async () => {
      const doc = await pkg.xml('_rels/.rels');
      const list = doc ? descendants(doc.documentElement, 'Relationship') : [];
      const main = list.find(el => /\/officeDocument$/.test(attr(el, 'Type') || ''));
      return main ? resolvePath('', attr(main, 'Target') || '') : null;
    })();
    const mainPath = mainTarget && pkg.has(mainTarget) ? mainTarget : (pkg.has('word/document.xml') ? 'word/document.xml' : null);
    if (!mainPath) throw fail('unreadable', 'Ce fichier n’est pas un document Word.');
    const doc = await pkg.xml(mainPath);
    if (!doc) throw fail('unreadable', 'Ce document Word n’a pas pu être lu.');
    const docRels = await pkg.rels(mainPath);
    const byType = type => (docRels.ofType(type)[0] || {}).target || null;
    const theme = readTheme(await pkg.xml(byType('theme') || 'word/theme/theme1.xml'));
    const styles = readStyles(await pkg.xml(byType('styles') || 'word/styles.xml'));
    const numbering = readNumbering(await pkg.xml(byType('numbering') || 'word/numbering.xml'));
    const settings = await pkg.xml(byType('settings') || 'word/settings.xml');
    const core = await pkg.xml('docProps/core.xml');
    const creator = core ? (descendants(core.documentElement, 'creator')[0] || {}).textContent || '' : '';
    const ctx = {
      ownFile: OWN_CREATORS.test(creator.trim()), pkg, theme, styles, numbering, report: new Map(), anchors: [], headingKinds: [], columnsDone: new Set(), fontsSeen: new Set(), imageBytes: 0, fields: [], sections: [], counters: new Map(), started: new Set(), noteCounter: 0,
      footnotes: await readNotes(pkg, byType('footnotes') || 'word/footnotes.xml', 'footnote'),
      endnotes: await readNotes(pkg, byType('endnotes') || 'word/endnotes.xml', 'endnote'),
      tabStop: null, revisions: new Map(), revisionAnon: 0, suivi: {}, comments: new Map(), threads: [], openComments: new Set(),
      mergeField: (options && options.mergeField) || defaultMergeField,
      redraws: [], redrawKeys: new Map(), zoneLayers: [], charts: [],
    };
    const tab = settings ? numAttr(descendants(settings.documentElement, 'defaultTabStop')[0], 'val', 0) : 0;
    if (tab > 0) ctx.tabStop = round2(tab * PT_PER_TWIP);
    // Le mode de compatibilité du document (`compatibilityMode`) : à partir de 15 (Word 2013 et après, tous les fichiers récents), l'espace entre deux paragraphes est le PLUS GRAND de l'espace après le premier et de l'espace avant le second
    // (Word 2010 et avant, et un fichier sans ce réglage : leur somme). Mesuré avec LibreOffice, qui suit Word : 24 pt entre un paragraphe à 8 pt après et un titre à 24 pt avant en mode 15, 32 pt sinon.
    const compat = settings ? descendants(settings.documentElement, 'compatSetting').find(el => attr(el, 'name') === 'compatibilityMode') : null;
    ctx.spaceMax = !!compat && Number(attr(compat, 'val')) >= 15;
    await readComments(ctx, pkg, byType('comments'), byType('commentsExtended'));
    const body = kid(doc.documentElement, 'body');
    if (!body) throw fail('empty', 'Ce document Word est vide.');
    ctx.body = body;
    ctx.firstSect = descendants(body, 'sectPr')[0] || null;
    const part = { path: mainPath, rels: docRels, images: await loadImages(ctx, docRels), charts: await loadCharts(ctx, docRels, doc), body: true };
    const items = turnedPages(blocksOf(ctx, part, body, [], 0));
    ctx.openComments.clear();
    countLostRevisions(ctx, body);
    const finalSect = kid(body, 'sectPr');
    const sections = ctx.sections.concat(finalSect ? [finalSect] : []);
    if (finalSect) ctx.sections.length = 0;
    // Un saut de page de fin de section en fin de document n'ouvre pas de page vide.
    while (items.length && items[items.length - 1].raw === '<div class="page-break-marker"></div>') items.pop();
    let html = assemble(items, ctx);
    const first = sections[0] || finalSect;
    const page = first ? pageOf(first) : null;
    // Word ne crène le texte que si son style le demande (`w:kern`, le plus petit corps crénelé, en demi-points) : sans lui, les lettres gardent leur chasse brute, et le texte est de 0,3 à 0,5 % plus large que celui du navigateur, qui crène toujours.
    if (page && page.wordLayout) page.wordLayout.kerning = kerningOf(ctx);
    let different = 0;
    sections.slice(1).forEach((s) => { if (!sameSheet(pageOf(s), page)) different += 1; if (numAttr(kid(s, 'cols'), 'num', 1) > 1 && !ctx.columnsDone.has(s)) count(ctx, 'columns'); });
    if (first && numAttr(kid(first, 'cols'), 'num', 1) > 1 && !ctx.columnsDone.has(first)) count(ctx, 'columns');
    if (different) count(ctx, 'sections', different);
    sections.forEach((s) => { if (kid(s, 'pgBorders')) count(ctx, 'pageBorders'); });
    // Les réglages de page que l'éditeur n'a pas, comptés (une fois par genre et par section qui les porte) pour que le compte rendu les dise : numérotation de page en lettres, romain ou qui recommence, en-têtes pairs et impairs,
    // marges en miroir ou reliure, alignement vertical de la page, numéros de ligne, en-tête ou pied de page propre à une section.
    sections.forEach((s, at) => {
      const numbering = kid(s, 'pgNumType');
      const fmt = numbering ? attr(numbering, 'fmt') : null;
      if (numbering && ((fmt && fmt !== 'decimal') || (attr(numbering, 'start') !== null && (at > 0 || Number(attr(numbering, 'start')) !== 1)))) count(ctx, 'pageNumbering');
      if (numAttr(kid(s, 'pgMar'), 'gutter', 0) > 0) count(ctx, 'bindingMargins');
      const vAlign = attr(kid(s, 'vAlign'), 'val');
      if (vAlign && vAlign !== 'top') count(ctx, 'verticalAlign');
      if (kid(s, 'lnNumType')) count(ctx, 'lineNumbers');
    });
    if (settings && descendants(settings.documentElement, 'mirrorMargins')[0]) count(ctx, 'bindingMargins');
    if (settings && descendants(settings.documentElement, 'evenAndOddHeaders')[0] && sections.some(s => kids(s, ['headerReference', 'footerReference']).some(ref => attr(ref, 'type') === 'even'))) count(ctx, 'evenOddHeaders');
    // Les en-têtes et pieds de page : Word donne à chaque page ceux de la SECTION où elle commence (une section qui n'en dit rien reprend ceux de la précédente ; `titlePg` : ceux de « première page » pour la première page de la section).
    // L'éditeur n'a qu'un jeu pour la première page et un pour les autres : la première page prend ceux de la première section, les autres ceux de la section qui porte le plus de texte, le corps du document (une page de garde,
    // un titre ou une annexe d'une autre section ne change pas l'en-tête du corps). Les autres sections aux en-têtes propres sont comptées au compte rendu.
    const main = mainSectionOf(body, sections);
    const zoneSource = (from, refName, type) => { for (let at = from; at >= 0; at--) if (kids(sections[at], refName).some(el => attr(el, 'type') === type)) return sections[at]; return null; };
    const zoneOf = async (from, refName, type, slot) => { const source = zoneSource(from, refName, type); return source ? zoneHtml(ctx, docRels, source, refName, type, slot) : ''; };
    const firstType = first && kid(first, 'titlePg') ? 'first' : 'default';
    // La première page a son jeu quand sa section la veut (`titlePg`) ou que les autres pages prennent celui d'une autre section.
    const sameZones = ['headerReference', 'footerReference'].every(refName => zoneSource(main, refName, 'default') === zoneSource(0, refName, 'default'));
    const firstApplies = !!first && (firstType === 'first' || !sameZones);
    const zones = { header: { default: '', first: '' }, footer: { default: '', first: '' } };
    if (first) {
      zones.header.default = await zoneOf(main, 'headerReference', 'default', 'default');
      zones.footer.default = await zoneOf(main, 'footerReference', 'default', 'default');
      if (firstApplies) {
        zones.header.first = await zoneOf(0, 'headerReference', firstType, 'first');
        zones.footer.first = await zoneOf(0, 'footerReference', firstType, 'first');
      }
    }
    {
      const refsOf = s => kids(s, ['headerReference', 'footerReference']).map(ref => ref.localName + ':' + attr(ref, 'type') + ':' + (relAttr(ref, 'id') || '')).sort().join('|');
      const lost = sections.filter((s, at) => at !== 0 && at !== main && kids(s, ['headerReference', 'footerReference']).length && refsOf(s) !== refsOf(sections[main])).length;
      if (lost) count(ctx, 'sectionHeaders', lost);
    }
    // Les images flottantes de ces zones (logo posé sur la feuille) deviennent des calques répétés, posés dans le premier paragraphe du corps : leur repère passe avant celui des images du corps.
    const zoneLayers = first ? zoneLayersHtml(ctx, firstApplies) : [];
    if (zoneLayers.length) { html = withZoneLayers(html, zoneLayers); ctx.anchors.unshift(...zoneLayers.map(layer => layer.spec)); }
    // Les images d'en-tête qui habillent le texte (haut et bas, carré...) repoussent le corps sous elles, sur chaque page : `clear` (pages d'après la première) et `clearFirst` (première page quand elle a son en-tête, `titlePg`) de la
    // mise en page « comme Word », en mm depuis le haut de la feuille.
    if (page && page.wordLayout && first) {
      const clearPx = type => Math.max(0, ...ctx.zoneLayers.filter(zone => zone.type === type).map(zone => zone.clear || 0));
      const toMm = px => round2(px * 25.4 / 96);
      const restPx = clearPx('default');
      if (restPx > 0) page.wordLayout.clear = toMm(restPx);
      // Le premier paragraphe de la première page garde son espace avant (les autres pages le perdent à la coupure) : Word pose sa première ligne au plus bas de « marge + espace avant » et du bas des images, l'éditeur ajoute les
      // deux ; la première page demande donc d'autant moins.
      const lead = items.find(item => item.spacing);
      const beforePx = lead ? (lead.spacing.format.spaceBefore || 0) * 96 / 72 : 0;
      const marginPx = page.top * 96 / 25.4;
      const firstPx = firstApplies ? clearPx('first') : restPx;
      const firstAsked = firstPx > 0 ? Math.max(marginPx, firstPx - beforePx) : 0;
      if (firstApplies || (restPx > 0 && Math.abs(firstAsked - restPx) > 0.5)) page.wordLayout.clearFirst = toMm(firstAsked);
    }
    // Les images rognées, tournées ou retournées se redessinent ici, dans le document et dans chaque zone, avant que le compte rendu soit établi.
    [html, zones.header.default, zones.header.first, zones.footer.default, zones.footer.first] = await settleRedraws(ctx, [html, zones.header.default, zones.header.first, zones.footer.default, zones.footer.first]);
    // Une première page « différente » sans en-tête ni pied propres est une première page SANS en-tête ni pied (comme Word : `titlePg` sans zone « first »), pas une page qui reprend ceux des autres.
    const filled = [zones.header.default, zones.header.first, zones.footer.default, zones.footer.first].some(PageLayout.hasZoneContent);
    const different1 = firstApplies && filled;
    if (!different1) { zones.header.first = ''; zones.footer.first = ''; }
    const headerFooter = filled ? { enabled: true, differentFirstPage: different1, header: zones.header, footer: zones.footer } : null;
    if (ctx.watermark) { if (page) page.watermark = ctx.watermark; else count(ctx, 'watermark'); }
    // La numérotation des titres : réglage du DOCUMENT (le nœud `heading-numbering-config`), comme l'éditeur ; reprise quand la plupart des titres de Word portent un numéro « 1 », « 1.1 », les autres (sans numéro ou d'une autre forme) sont comptés.
    {
      const kinds = ctx.headingKinds;
      const legal = kinds.filter(kind => kind === 'legal').length;
      const on = legal > 0 && legal * 2 >= kinds.length;
      // Les titres que Word ne numérote pas (`w:numId` à 0 : « 5.1 Comité » sans numéro) se marquent `data-unnumbered` : ni numéro, ni compte (js/word-layout.js) ; sans la numérotation du document, la marque d'essai disparaît.
      const mark = text => text.replace(/ data-unnumbered-candidate="true"/g, on ? ' data-unnumbered="true"' : '');
      html = mark(html);
      if (on) {
        html = '<div class="heading-numbering-config" data-style="legal"></div>' + html;
        const other = kinds.filter(kind => kind === 'other').length;
        if (other) count(ctx, 'numbering', other);
      } else if (kinds.some(kind => kind === 'other')) count(ctx, 'numbering', kinds.filter(kind => kind === 'other').length);
    }
    // Un paragraphe vide, avec ou sans la ligne de sa marque (`EMPTY_LINE`), ne compte pas : un fichier qui n'en a que est vide.
    if (!html.replace(EMPTY_LINE, '').trim() && !filled) throw fail('empty', 'Ce document Word est vide.');
    // Les fils dont aucun passage de texte n'a été marqué n'ont rien à quoi s'accrocher : comptés, non repris.
    const unanchored = ctx.threads.filter(thread => !thread.anchored).length;
    if (unanchored) count(ctx, 'comments', unanchored);
    const comments = ctx.threads.filter(thread => thread.anchored).map(thread => ({ id: thread.id, resolved: thread.resolved, messages: thread.messages }));
    const report = REPORT_KEYS.filter(key => ctx.report.get(key)).map(key => ({ key, n: ctx.report.get(key) }));
    return { html, page, headerFooter, report, suiviModifications: ctx.revisions.size ? ctx.suivi : null, comments, anchors: ctx.anchors, charts: ctx.charts };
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

  return { fromFile, fromBuffer, MAX_FILE_BYTES, MAX_UNPACKED_BYTES, REPORT_KEYS };
})();
