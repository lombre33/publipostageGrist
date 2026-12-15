// « Mise en page comme Word » : ce qu'un document venu d'un fichier Word garde pour se couper en lignes et en pages là où Word le coupe (PageLayout `wordLayout`, classe `pp-word-layout` sur la racine).
// Demande du 09/12 : « les pages ne coupent pas du tout aux mêmes endroits », mesuré par le banc de dev-tests/word-bench (61 fichiers Word, rendus par LibreOffice puis relus mot à mot).
//
// Ce que le réglage change, dans l'éditeur, la Lecture, le PDF et le Word écrit :
// - l'espace qui finit une ligne dépasse sans compter (css/editor-v2.css), comme dans Word ;
// - l'interligne « simple » d'une police est le sien (Arial et Times 1,149 de la taille, Calibri 1,22 ; l'éditeur compte 1,172 pour Roboto) : `naturalLineOf` ;
// - la ligne d'un paragraphe prend la police et la taille de sa MARQUE de paragraphe (Word : la ligne est au moins aussi haute que la marque) : sans cela, le texte plus petit que le corps de l'éditeur (10,5 pt) ou d'une autre
//   police tient dans une ligne plus haute que celle de Word, d'où ces deux attributs du paragraphe, `markSize` (pt) et `markFont` (famille), posés par l'import et écrits en `font-size` et `font-family` du paragraphe ;
// - l'en-tête et le pied de page sont logés dans la marge de la feuille, la page se coupe à la ligne (veuves et orphelines) : js/header-footer-preview.js, js/reader-mode.js, js/pdf-export.js (voir PageLayout.getWordLayout).
// Un document qui n'a pas ce réglage ne change en rien.
const WordLayout = (function () {
  // La hauteur de la ligne simple de Word, en fraction de la taille du texte : (ascendante + descendante + interligne externe) / unités par em de la police (tables hhea de la police).
  // Arial Black : ascendante 2254 + descendante 634 sur 2048 (sa ligne est d'un quart plus haute que celle d'Arial : un titre en Arial Black descend d'autant, la page de Word se coupe plus tôt que celle d'une police de 1,15).
  const NATURAL_LINE = {
    'arial': 1.1499, 'helvetica': 1.1499, 'liberation sans': 1.1499, 'arimo': 1.1499, 'arial narrow': 1.1499, 'arial black': 1.4102,
    'times new roman': 1.1499, 'times': 1.1499, 'liberation serif': 1.1499, 'tinos': 1.1499,
    'courier new': 1.1328, 'courier': 1.1328, 'liberation mono': 1.1328, 'cousine': 1.1328,
    'calibri': 1.2207, 'carlito': 1.2207, 'calibri light': 1.2207,
    'cambria': 1.1724, 'caladea': 1.1724, 'georgia': 1.1362, 'verdana': 1.2153, 'tahoma': 1.207, 'trebuchet ms': 1.16, 'segoe ui': 1.33,
    'consolas': 1.1699, 'garamond': 1.12, 'book antiqua': 1.2, 'palatino linotype': 1.2, 'century gothic': 1.2, 'comic sans ms': 1.39,
    'roboto': 1.172,
  };
  // La ligne simple de la police nommée (une liste de familles CSS ou un nom : la première police connue) ; 1,172 (Roboto, celle de l'éditeur) pour une police inconnue.
  const DEFAULT_NATURAL = 1.172;
  // Le tableau d'une case d'un paragraphe encadré de Word dépasse la marge du côté de ses traits (le trait est à l'écart `w:space` du texte, hors de la marge) : un retrait NÉGATIF, jusqu'à 31 pt d'écart.
  const MAX_TABLE_OUTSET_PX = 60;
  function naturalLineOf(font) {
    const names = String(font || '').split(',').map(n => n.replace(/["']/g, '').trim().toLowerCase()).filter(Boolean);
    for (const name of names) if (NATURAL_LINE[name]) return NATURAL_LINE[name];
    return DEFAULT_NATURAL;
  }

  const isOn = () => typeof PageLayout !== 'undefined' && PageLayout.isWordLayout();

  const LINE_RULES = new Set(['atLeast', 'exact']);
  const MARK_SIZE = { data: 'data-mark-size', min: 1, max: 400 };
  const MARK_FONT = { data: 'data-mark-font' };
  function boundedSize(raw) {
    const n = parseFloat(raw);
    return Number.isFinite(n) && n >= MARK_SIZE.min && n <= MARK_SIZE.max ? Math.round(n * 100) / 100 : null;
  }
  function boundedFont(raw) {
    const text = raw == null ? '' : String(raw).trim();
    return text && text.length <= 120 && !/[;{}<>]/.test(text) ? text : null;
  }

  // Le texte du numéro d'un niveau de liste numérotée (`numText`) : un modèle « avant %n après » (le numéro du niveau, « Article %n », « (%n) », « %n) ») ou « avant %* après » (les numéros de tous les niveaux, séparés par des points : « %*. » donne
  // « 1.2. »). Des lettres, des chiffres, des espaces et de la ponctuation, jamais de guillemet, de barre oblique inverse, de point-virgule, d'accolade ni de chevron : le modèle passe dans une variable CSS (`--pp-num-content`).
  const NUM_TEXT = /^([^%'"\\<>&;{}\u0000-\u001f\u007f]{0,24})(%[n*])([^%'"\\<>&;{}\u0000-\u001f\u007f]{0,24})$/;
  const boundedNumText = raw => (typeof raw === 'string' && NUM_TEXT.test(raw) ? raw : null);
  const COUNTER_TYPES = { decimal: 'decimal', alpha: 'lower-alpha', roman: 'lower-roman', 'alpha-upper': 'upper-alpha', 'roman-upper': 'upper-roman' };
  // Le `content` CSS du numéro : « 'Article ' counter(list-item, decimal) ' ' », le compteur des points de la liste (`list-item`) ; « %* » prend les compteurs de toutes les listes qui contiennent celle-ci. null : un modèle refusé.
  function numContentCss(template, numberStyle) {
    const m = NUM_TEXT.exec(template || '');
    if (!m) return null;
    const type = COUNTER_TYPES[numberStyle] || 'decimal';
    const literal = text => (text ? "'" + text + "'" : '');
    const counter = m[2] === '%*' ? "counters(list-item, '.', decimal)" : 'counter(list-item, ' + type + ')';
    return [literal(m[1]), counter, literal(m[3] + ' ')].filter(Boolean).join(' ');
  }
  // Le numéro écrit, pour les exports (le PDF) : `counts` les numéros des listes qui contiennent le point, du plus haut au sien ; `format(n, 'lower-alpha' | 'lower-roman' | 'upper-alpha' | 'upper-roman' | 'decimal')` écrit un numéro.
  function numberText(template, counts, numberStyle, format) {
    const m = NUM_TEXT.exec(template || '');
    if (!m || !counts.length) return null;
    const own = counts[counts.length - 1];
    const body = m[2] === '%*' ? counts.map(n => String(n)).join('.') : format(own, COUNTER_TYPES[numberStyle] || 'decimal');
    return m[1] + body + m[3] + ' ';
  }

  // Les attributs `markSize` et `markFont` du paragraphe : la taille et la police de sa marque. Rendus en `font-size` et `font-family` du paragraphe lui-même (la « ligne de base » de sa première ligne) ; le texte qui
  // ne dit rien d'autre les prend, celui qui a sa taille ou sa police les garde.
  function createExtension(Extension, libs) {
    return Extension.create({
      name: 'ppWordLayout',
      addGlobalAttributes() {
        return [{
          // Le retrait d'une liste de Word (le texte de ses points commence à tant de points du bord, `w:ind w:left` du niveau de numérotation) : `listLeft` (pt) d'une liste à puces ou numérotée, rendu en
          // `padding-left` de la liste elle-même (la Lecture, l'impression et le PDF, qui mesure le DOM, le lisent tel quel). `null` : le retrait de l'éditeur.
          types: ['bulletList', 'orderedList'],
          attributes: {
            listLeft: {
              default: null,
              parseHTML: node => { const n = parseFloat(node.getAttribute('data-list-left')); return Number.isFinite(n) && n >= -400 && n <= 400 ? Math.round(n * 100) / 100 : null; },
              // Une sous-liste dont le texte commence plus à gauche que celui du point qui la porte (le niveau 2 d'un « Article 1 » à 72 pt, à 28 pt du bord) recule d'une marge négative.
              renderHTML: attrs => (attrs.listLeft == null ? {} : { 'data-list-left': String(attrs.listLeft), style: attrs.listLeft >= 0 ? 'padding-left: ' + attrs.listLeft + 'pt' : 'padding-left: 0; margin-left: ' + attrs.listLeft + 'pt' }),
            },
          },
        }, {
          // Où Word met la puce ou le numéro d'une liste : à `retrait − suspension` du bord, le texte au retrait. `listHang` (pt) d'une liste à puces ou numérotée, lu par `--pp-list-hang` (css/editor-v2.css : le signe est posé devant le premier
          // paragraphe du point, à gauche du texte) et par le PDF. `null` : la puce collée au texte, comme l'éditeur. `numText` : le texte du numéro d'une liste numérotée (voir plus haut), sans suspension il ne sert à rien.
          types: ['bulletList', 'orderedList'],
          attributes: {
            listHang: {
              default: null,
              parseHTML: node => { const n = parseFloat(node.getAttribute('data-list-hang')); return Number.isFinite(n) && n > 0 && n <= 400 ? Math.round(n * 100) / 100 : null; },
              renderHTML: attrs => (attrs.listHang == null ? {} : { 'data-list-hang': String(attrs.listHang), style: '--pp-list-hang: ' + attrs.listHang + 'pt' }),
            },
          },
        }, {
          types: ['orderedList'],
          attributes: {
            numText: {
              default: null,
              parseHTML: node => boundedNumText(node.getAttribute('data-num-text')),
              renderHTML: attrs => {
                const content = attrs.listHang != null && attrs.numText != null ? numContentCss(attrs.numText, attrs.numberStyle) : null;
                return content ? { 'data-num-text': attrs.numText, style: '--pp-num-content: ' + content } : (attrs.numText != null ? { 'data-num-text': attrs.numText } : {});
              },
            },
          },
        }, {
          // L'intervalle entre les deux colonnes d'une section de Word (`zoneGap`, px) : `--pp-zone-gap` de la zone, que lisent ses règles (css/editor-v2.css) ; `null` : l'intervalle de l'éditeur.
          types: ['twoColumnsZone'],
          attributes: {
            zoneGap: {
              default: null,
              parseHTML: node => { const n = parseFloat(node.getAttribute('data-zone-gap')); return Number.isFinite(n) && n >= 0 && n <= 400 ? Math.round(n * 100) / 100 : null; },
              renderHTML: attrs => (attrs.zoneGap == null ? {} : { 'data-zone-gap': String(attrs.zoneGap), style: '--pp-zone-gap: ' + attrs.zoneGap + 'px' }),
            },
          },
        }, {
          // L'espace avant et après un tableau (`marginBefore`, `marginAfter`, pt) : celui d'un paragraphe encadré de Word, dont l'espace avant et après est HORS du cadre ; rendu en `margin-top` et `margin-bottom` du tableau,
          // que les exports lisent sur le tableau mesuré. `null` : la marge du tableau de l'éditeur (nulle dans un document Word).
          types: ['table'],
          attributes: {
            marginBefore: {
              default: null,
              parseHTML: node => { const n = parseFloat(node.getAttribute('data-margin-before')); return Number.isFinite(n) && n > 0 && n <= 400 ? Math.round(n * 100) / 100 : null; },
              renderHTML: attrs => (attrs.marginBefore == null ? {} : { 'data-margin-before': String(attrs.marginBefore), style: 'margin-top: ' + attrs.marginBefore + 'pt' }),
            },
            marginAfter: {
              default: null,
              parseHTML: node => { const n = parseFloat(node.getAttribute('data-margin-after')); return Number.isFinite(n) && n > 0 && n <= 400 ? Math.round(n * 100) / 100 : null; },
              renderHTML: attrs => (attrs.marginAfter == null ? {} : { 'data-margin-after': String(attrs.marginAfter), style: 'margin-bottom: ' + attrs.marginAfter + 'pt' }),
            },
            // La place d'un tableau plus étroit que le texte (`w:jc` et `w:tblInd` de Word) : centré ou calé à droite (`tableAlign`, `data-table-align`), ou retiré de la marge de gauche (`tableIndent`, px,
            // `data-table-indent`). Rendu en `margin-left` et `margin-right` du tableau, que les exports lisent sur le tableau mesuré ; `null` : contre la marge de gauche, comme avant.
            tableAlign: {
              default: null,
              parseHTML: node => { const v = node.getAttribute('data-table-align'); return v === 'center' || v === 'right' ? v : null; },
              renderHTML: attrs => (attrs.tableAlign ? { 'data-table-align': attrs.tableAlign, style: attrs.tableAlign === 'center' ? 'margin-left: auto; margin-right: auto' : 'margin-left: auto; margin-right: 0' } : {}),
            },
            tableIndent: {
              default: null,
              parseHTML: node => { const n = parseFloat(node.getAttribute('data-table-indent')); return Number.isFinite(n) && n !== 0 && n >= -MAX_TABLE_OUTSET_PX && n <= 1500 ? Math.round(n * 100) / 100 : null; },
              renderHTML: attrs => (attrs.tableIndent == null ? {} : { 'data-table-indent': String(attrs.tableIndent), style: 'margin-left: ' + attrs.tableIndent + 'px' }),
            },
            // Les marges EXACTES des cases d'un tableau de Word (`w:tblCellMar`, px : `cellPadX` sur les côtés, `cellPadY` en haut et en bas), `data-pad-x` et `data-pad-y` : 170 twips font 11,33 px, qu'aucun niveau de
            // marges de l'éditeur (js/cell-padding.js) ne donne ; chaque ligne du tableau en gardait 3 px de moins (cumulés sur toutes les lignes). Posées avec le niveau « marges de Word » ; rendues en variables
            // `--pp-cell-pad-*` que css/editor-v2.css lit pour les cases. `null` : les marges du niveau.
            cellPadX: {
              default: null,
              parseHTML: node => { const n = parseFloat(node.getAttribute('data-pad-x')); return Number.isFinite(n) && n >= 0 && n <= 60 ? Math.round(n * 100) / 100 : null; },
              renderHTML: attrs => (attrs.cellPadX == null ? {} : { 'data-pad-x': String(attrs.cellPadX), style: '--pp-cell-pad-x: ' + attrs.cellPadX + 'px' }),
            },
            cellPadY: {
              default: null,
              parseHTML: node => { const n = parseFloat(node.getAttribute('data-pad-y')); return Number.isFinite(n) && n >= 0 && n <= 60 ? Math.round(n * 100) / 100 : null; },
              renderHTML: attrs => (attrs.cellPadY == null ? {} : { 'data-pad-y': String(attrs.cellPadY), style: '--pp-cell-pad-y: ' + attrs.cellPadY + 'px' }),
            },
            // « Garder avec le suivant » d'un paragraphe encadré de Word (un titre à filet : son cadre est un tableau d'une case) : le tableau reste sur la page du bloc qui le suit (js/keep-with-next.js).
            keepNext: {
              default: false,
              parseHTML: node => node.getAttribute('data-keep-next') === 'true',
              renderHTML: attrs => (attrs.keepNext ? { 'data-keep-next': 'true' } : {}),
            },
          },
        }, {
          // Un titre que la numérotation des titres du document (js/heading-numbering.js) ne numérote pas : celui d'un Word dont le paragraphe a ôté le numéro (`w:numId` à 0). Ni numéro, ni compte (css/editor-v2.css).
          types: ['heading'],
          attributes: {
            // La place que Word garde au numéro d'un titre (la suspension du retrait, pt) : le texte du titre commence au retrait, le numéro est à sa gauche (`--pp-num-hang`, css/editor-v2.css).
            numHang: {
              default: null,
              parseHTML: node => { const n = parseFloat(node.getAttribute('data-num-hang')); return Number.isFinite(n) && n > 0 && n <= 400 ? Math.round(n * 100) / 100 : null; },
              renderHTML: attrs => (attrs.numHang == null ? {} : { 'data-num-hang': String(attrs.numHang), style: '--pp-num-hang: ' + attrs.numHang + 'pt' }),
            },
            unnumbered: {
              default: false,
              parseHTML: node => node.getAttribute('data-unnumbered') === 'true',
              renderHTML: attrs => (attrs.unnumbered ? { 'data-unnumbered': 'true' } : {}),
            },
            // La trame de fond d'un titre de Word (`w:shd` du paragraphe : le titre blanc sur bandeau bleu), en hexadécimal minuscule. Le fond couvre la boîte du texte, pas l'espace avant et après le titre (le retrait et
            // les espaces sont du remplissage : `background-clip`). Les exports la reprennent : une trame de paragraphe dans le Word, un bandeau dans le PDF.
            shade: {
              default: null,
              parseHTML: node => (/^[0-9a-f]{6}$/i.test(node.getAttribute('data-shade') || '') ? node.getAttribute('data-shade').toLowerCase() : null),
              renderHTML: attrs => (attrs.shade ? { 'data-shade': attrs.shade, style: 'background-color: #' + attrs.shade + '; background-clip: content-box' } : {}),
            },
          },
        }, {
          types: ['paragraph', 'heading'],
          attributes: {
            markSize: {
              default: null,
              parseHTML: node => boundedSize(node.getAttribute(MARK_SIZE.data)),
              renderHTML: attrs => (attrs.markSize == null ? {} : { [MARK_SIZE.data]: String(attrs.markSize), style: 'font-size: ' + attrs.markSize + 'pt' }),
            },
            markFont: {
              default: null,
              parseHTML: node => boundedFont(node.getAttribute(MARK_FONT.data)),
              renderHTML: attrs => (attrs.markFont == null ? {} : { [MARK_FONT.data]: String(attrs.markFont), style: 'font-family: ' + attrs.markFont }),
            },
            // Un titre de Word qui n'est pas en gras (`false`) : les titres de l'éditeur le sont par la feuille de style ; `null` laisse faire la feuille.
            markBold: {
              default: null,
              parseHTML: node => (node.getAttribute('data-mark-bold') === 'false' ? false : null),
              renderHTML: attrs => (attrs.markBold === false ? { 'data-mark-bold': 'false', style: 'font-weight: 400' } : {}),
            },
            // Le sens de l'interligne « au moins » et « exactement » de Word (`atLeast`, `exact`) : l'espace en plus se met AU-DESSUS du texte, au lieu de dessous pour l'interligne multiple (`null`) ; la page ne
            // laisse alors rien déborder sous la dernière ligne (js/line-cut.js).
            lineRule: {
              default: null,
              parseHTML: node => (LINE_RULES.has(node.getAttribute('data-line-rule')) ? node.getAttribute('data-line-rule') : null),
              renderHTML: attrs => (attrs.lineRule ? { 'data-line-rule': attrs.lineRule } : {}),
            },
            // « Conserver les lignes ensemble » (w:keepLines) et le contrôle des veuves et des orphelines de Word (w:widowControl, actif par défaut) : ce que la coupure de page à la ligne respecte (js/line-cut.js).
            keepLines: {
              default: false,
              parseHTML: node => node.getAttribute('data-keep-lines') === 'true',
              renderHTML: attrs => (attrs.keepLines ? { 'data-keep-lines': 'true' } : {}),
            },
            widowControl: {
              default: true,
              parseHTML: node => node.getAttribute('data-widow-control') !== 'false',
              renderHTML: attrs => (attrs.widowControl === false ? { 'data-widow-control': 'false' } : {}),
            },
          },
        }];
      },
      // Les espaceurs de coupure à la ligne (js/line-cut.js) : une décoration, jamais dans le document ni dans les exports. La pagination (js/header-footer-preview.js) dit où ils vont (`setLineCuts`).
      addProseMirrorPlugins() {
        const { Plugin, PluginKey, Decoration, DecorationSet } = libs;
        const key = lineCutKeyOf(PluginKey);
        return [new Plugin({
          key,
          state: {
            init: () => ({ positions: [], set: DecorationSet.empty }),
            apply(tr, value) {
              const meta = tr.getMeta(key);
              if (meta) {
                // Deux espaceurs à la même position (la case d'une ligne de tableau qui n'a rien gardé sur une page) ne partagent pas leur clé : chacun garde son élément.
                const seen = new Map();
                const widgets = meta.positions.map((pos) => {
                  const again = seen.get(pos) || 0;
                  seen.set(pos, again + 1);
                  return Decoration.widget(pos, () => LineCut.spacerElement(), { side: 1, ignoreSelection: true, key: 'pp-line-cut:' + pos + (again ? ':' + again : '') });
                });
                return { positions: meta.positions.slice(), set: widgets.length ? DecorationSet.create(tr.doc, widgets) : DecorationSet.empty };
              }
              if (!tr.docChanged || !value.positions.length) return value;
              return { positions: value.positions.map(pos => tr.mapping.map(pos, 1)), set: value.set.map(tr.mapping, tr.doc) };
            },
          },
          props: { decorations: state => key.getState(state).set },
        })];
      },
    });
  }

  // Les positions des espaceurs de coupure à la ligne que porte l'éditeur, et leur remplacement : une transaction hors historique et hors document, seulement quand les positions changent (une frappe qui
  // ne déplace aucune coupure n'en pose aucune).
  let lineCutKey = null;
  const lineCutKeyOf = PluginKey => lineCutKey || (lineCutKey = new PluginKey('ppLineCut'));
  function lineCutPositions(editor) {
    const state = editor && editor.state && lineCutKey ? lineCutKey.getState(editor.state) : null;
    return state ? state.positions : [];
  }
  function setLineCuts(editor, positions) {
    const now = lineCutPositions(editor);
    if (now.length === positions.length && now.every((pos, i) => pos === positions[i])) return false;
    if (!now.length && !positions.length) return false;
    editor.view.dispatch(editor.state.tr.setMeta(lineCutKey, { positions }).setMeta('addToHistory', false));
    return true;
  }

  // Les attributs écrits à la main (l'import Word) : ` data-mark-size="11" data-mark-font="Arial" style="font-size: 11pt; font-family: Arial"` (vide sans taille ni police). Le style n'est pas ici : l'appelant le joint à celui du reste.
  // `rules` (facultatif) : { lineRule ('atLeast' | 'exact'), keepLines, widowControl (faux pour le désactiver) } : les réglages de coupure de page du paragraphe.
  function markup(sizePt, font, rules) {
    const size = boundedSize(sizePt);
    const family = boundedFont(font);
    const extra = rules ? (rules.markBold === false ? ' data-mark-bold="false"' : '') + (LINE_RULES.has(rules.lineRule) ? ' data-line-rule="' + rules.lineRule + '"' : '') + (rules.keepLines ? ' data-keep-lines="true"' : '') + (rules.widowControl === false ? ' data-widow-control="false"' : '') : '';
    return { attrs: (size === null ? '' : ' ' + MARK_SIZE.data + '="' + size + '"') + (family === null ? '' : ' ' + MARK_FONT.data + '="' + family.replace(/"/g, '&quot;') + '"') + extra, style: [].concat(size === null ? [] : ['font-size: ' + size + 'pt'], family === null ? [] : ['font-family: ' + family], rules && rules.markBold === false ? ['font-weight: 400'] : []) };
  }

  // ---- L'en-tête et le pied de page dans la marge ---------------------------------------------------------------------------------------------------------------------------------------------
  // Word pose l'en-tête à `header` mm du haut de la feuille et le pied à `footer` mm du bas ; le corps commence sous la marge du haut, ou sous l'en-tête s'il est plus bas (pour le pied, de même). L'éditeur
  // ajoutait à la marge une bande fixe de 73 px (60 px et un écart) par zone : quatre à huit lignes de moins par page qu'à l'ouverture dans Word. Ici la bande est ce qui dépasse de la marge, et la zone
  // a la hauteur de son contenu (mesurée ici, une seule fois pour l'éditeur, la Lecture, le PDF et le Word écrit).
  const MM_TO_PX = 96 / 25.4;
  const heights = new Map();
  // La hauteur de ce que `html` écrit dans une zone, à la largeur du corps de la page, en px de mise en page (0 pour une zone vide). Mesurée dans une boîte hors écran qui a le style de la zone (`.v2-hf-zone-body`).
  // Les images pas encore décodées pèsent leur hauteur finale : la mesure n'est gardée que quand elles le sont toutes ; sinon la pagination est refaite à leur arrivée (`onLate`).
  function zoneHeightPx(html, onLate) {
    if (!html || !PageLayout.hasZoneContent(html)) return 0;
    const width = Math.round(PageLayout.getContentWidthMm() * MM_TO_PX * 100) / 100;
    const key = width + '|' + html;
    if (heights.has(key)) return heights.get(key);
    const host = document.createElement('div');
    host.className = 'v2-hf-zone-body';
    host.style.cssText = 'position:absolute; left:-99999px; top:0; visibility:hidden; max-height:none; overflow:visible; width:' + width + 'px;';
    Dom.setMarkup(host, PageLayout.resolvePageNumberBadges(html, 1, 1));
    document.body.appendChild(host);
    const px = host.getBoundingClientRect().height;
    const pending = Array.from(host.querySelectorAll('img')).filter(img => !img.complete);
    host.remove();
    if (pending.length) {
      if (onLate) pending.forEach(img => img.addEventListener('load', onLate, { once: true }));
      return px;
    }
    heights.set(key, px);
    if (heights.size > 200) heights.delete(heights.keys().next().value);
    return px;
  }

  // Les bandes d'un document « comme Word » : null quand il ne l'est pas. `data` : les fragments d'en-tête et de pied ({ enabled, differentFirstPage, header: { default, first }, footer: { ... } }).
  // Word donne à chaque page SA place : la première page, quand « première page différente » est cochée, a son propre en-tête et son propre pied (plus hauts ou plus bas que ceux des autres : le corps de
  // la page s'en trouve plus court ou plus long), les suivantes ont ceux par défaut. Le résultat est donc la bande des pages d'après la première (ses champs sont ceux du niveau haut) et, dans `first`, celle de la
  // première page (la même quand elle n'est pas différente) ; `rest` est un autre nom de la bande des pages d'après la première. Une bande :
  // - `headerTopPx` : le haut du contenu de l'en-tête depuis le haut de la feuille ; `footerBottomPx` : le bas du contenu du pied depuis le bas de la feuille ;
  // - `topExtraPx` et `bottomExtraPx` : de combien l'en-tête et le pied dépassent la marge, ce que le corps de la page perd en haut et en bas (zéro quand ils tiennent dans la marge) ;
  // - `headerHeightPx` et `footerHeightPx` : la hauteur de leur fragment.
  function bandFor(data, enabled, variant, word, margins, onLate) {
    const headerHeightPx = enabled ? zoneHeightPx(data.header && data.header[variant], onLate) : 0;
    const footerHeightPx = enabled ? zoneHeightPx(data.footer && data.footer[variant], onLate) : 0;
    const headerTopPx = word.header * MM_TO_PX;
    const footerBottomPx = word.footer * MM_TO_PX;
    // Les images ancrées dans l'en-tête que Word habille (haut et bas) repoussent le corps sous elles, quel que soit le texte de l'en-tête (`wordLayout.clear`, mm depuis le haut de la feuille) : la bande est le plus grand des deux.
    const clearMm = variant === 'first' && word.clearFirst !== undefined ? word.clearFirst : word.clear;
    const clearExtraPx = clearMm > 0 ? Math.max(0, clearMm * MM_TO_PX - margins.top) : 0;
    const zoneExtraPx = headerHeightPx ? Math.max(0, headerTopPx + headerHeightPx - margins.top) : 0;
    return {
      headerHeightPx, footerHeightPx, headerTopPx, footerBottomPx, zoneExtraPx,
      topExtraPx: Math.max(clearExtraPx, zoneExtraPx),
      bottomExtraPx: footerHeightPx ? Math.max(0, footerBottomPx + footerHeightPx - margins.bottom) : 0,
    };
  }
  function bands(data, onLate) {
    const word = typeof PageLayout !== 'undefined' ? PageLayout.getWordLayout() : null;
    if (!word) return null;
    const enabled = !!(data && data.enabled);
    const margins = PageLayout.getMarginsPx();
    const rest = bandFor(data, enabled, 'default', word, margins, onLate);
    let first = rest;
    if (enabled && data.differentFirstPage) first = bandFor(data, enabled, 'first', word, margins, onLate);
    else if (word.clearFirst !== undefined) first = Object.assign({}, rest, { topExtraPx: Math.max(rest.zoneExtraPx, word.clearFirst > 0 ? Math.max(0, word.clearFirst * MM_TO_PX - margins.top) : 0) });
    return Object.assign({}, rest, { rest, first });
  }
  // La bande de la page `n` (à partir de 1) : celle de la première page pour la page 1, la même ailleurs.
  function bandOfPage(band, n) { return band ? (n === 1 ? band.first : band.rest) : band; }
  // Où le contenu du pied commence, sous le bas du corps de la page : la marge du bas et la bande moins la distance du pied au bord et sa hauteur (jamais négatif).
  function footerOffsetPx(band) {
    const margins = PageLayout.getMarginsPx();
    return Math.max(0, margins.bottom + band.bottomExtraPx - band.footerBottomPx - band.footerHeightPx);
  }

  return { NATURAL_LINE, DEFAULT_NATURAL, MAX_TABLE_OUTSET_PX, naturalLineOf, isOn, createExtension, boundedNumText, numContentCss, numberText, lineCutPositions, setLineCuts, markup, boundedSize, boundedFont, zoneHeightPx, bands, bandOfPage, footerOffsetPx, MM_TO_PX };
})();
