// La lecture d'un graphique de fichier Office (`c:chartSpace` : `ppt/charts/chartN.xml`, `word/charts/chartN.xml`, `xl/charts/chartN.xml`), commune aux imports PowerPoint, Word et Excel (`OoxmlChart`), et de son équivalent libre
// (`OdfChart` : l'objet incorporé `Object N/content.xml` d'un fichier OpenDocument, `office:chart`), commune aux imports ODT, ODP et ODS. Le dessin n'est PAS ici : il est celui du
// module de Grist BI (rangé au kit de Grist Factory Suite, extensions/graphique/) ; cette lecture ne fait que rendre le MODÈLE du graphique, celui d'extensions/graphique/chart-office.js :
//   { v: 1, kind, title, horizontal?, stacked?, format?, labels?, showPct?, categories: [texte], series: [{ name, color?, type?, values: [nombre | null], pointColors?: [couleur | null] }] }
// que l'import donne à ChartEntry.importChart pour poser un vrai graphique, ou garde en tableau de chiffres (`figuresTable`) quand le module ne le dessine pas.
// Les chiffres sont ceux que le fichier garde en cache dans le graphique (`strCache`, `numCache`) ; un graphique sans cache (écrit par une bibliothèque qui n'en met pas) se lit dans le classeur : `options.cellsOf`.
//
//   OoxmlChart.read(document, { colorOf, seriesName, cellsOf }) -> { model, kinds } | null   (null : aucun chiffre lisible)
//   OoxmlChart.kindsOf(document)                                -> « barChart+lineChart » (le genre que le fichier déclare, pour le compte rendu)
//   OoxmlChart.figuresTable(model, { maxRows, maxSeries })      -> { html, cut } : le HTML d'un tableau de chiffres (rien n'est perdu quand le module ne dessine pas) et ce qu'il laisse de côté (lignes et colonnes en trop)
//
// `colorOf(spPr)` : la couleur unie (« #rrggbb ») d'un `c:spPr` ou null ; chaque import la sait lire selon son thème. `seriesName(n)` : le nom d'une série que le fichier ne nomme pas. `cellsOf(formule)` : les cellules d'une
// plage (`Feuille1!$B$2:$B$7`) quand le graphique n'a pas de cache : un tableau de valeurs, ou null.
const OoxmlChart = (function () {
  const { kids, kid, descendants } = ExportCommon.Ooxml;
  const attr = (el, name) => (el && el.hasAttribute(name) ? el.getAttribute(name) : null);
  const numAttr = ExportCommon.Ooxml.numAttrOf(attr);
  // Les genres que le module sait tracer ou que le modèle nomme ; les autres (`surfaceChart`, `chartex`...) ne sont pas lus (le graphique est compté « non repris »).
  const KINDS = { barChart: 'bar', bar3DChart: 'bar', lineChart: 'line', line3DChart: 'line', stockChart: 'line', areaChart: 'area', area3DChart: 'area', pieChart: 'pie', pie3DChart: 'pie', ofPieChart: 'pie', doughnutChart: 'donut', scatterChart: 'scatter', bubbleChart: 'scatter', radarChart: 'radar' };
  const SERIES_TYPES = { bar: 'column', line: 'line', area: 'area', radar: 'line' };
  const MAX_SERIES = 24;
  const MAX_POINTS = 2000;
  const TABLE_ROWS = 40;
  const TABLE_SERIES = 8;
  const escapeHtml = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const bool = value => value === '1' || value === 'true';

  // Les points d'un cache de graphique (`strCache`, `numCache`, ou le niveau le plus bas d'un `multiLvlStrCache`) : un tableau de textes (null où le point manque) et son code de format.
  function cacheOf(holder) {
    if (!holder) return { points: [], format: '', cached: false };
    const cache = descendants(holder, 'strCache')[0] || descendants(holder, 'numCache')[0] || descendants(holder, 'lvl')[0];
    const list = cache ? kids(cache, 'pt') : [];
    let count = cache ? numAttr(kid(cache, 'ptCount'), 'val', 0) : 0;
    list.forEach((pt) => { count = Math.max(count, numAttr(pt, 'idx', 0) + 1); });
    const points = new Array(Math.min(count, MAX_POINTS)).fill(null);
    list.forEach((pt) => { const place = numAttr(pt, 'idx', 0); if (place < points.length) points[place] = (kid(pt, 'v') || { textContent: '' }).textContent; });
    const literal = kid(holder, 'v');
    return { points: cache || !literal ? points : [literal.textContent], format: (kid(cache, 'formatCode') || { textContent: '' }).textContent, cached: !!cache || !!literal };
  }
  // La formule d'une référence (`c:f` : `Feuille1!$B$2:$B$7`), pour lire la plage dans le classeur quand le graphique n'a pas de cache.
  const formulaOf = holder => { const formula = holder ? descendants(holder, 'f')[0] : null; return formula ? formula.textContent.trim() : ''; };
  const numberOf = text => (text === null || text === '' || !isFinite(Number(text)) ? null : Number(text));
  // Une date d'Excel (nombre de jours depuis le 30/12/1899) écrite jj/mm/aaaa ; une catégorie à format de date, lue en nombre, ne s'affiche pas comme « 45292 ».
  const DATE_FORMAT = /[dmy]{1,4}.*[dmy]/i;
  function dateText(serial) {
    const stamp = Date.UTC(1899, 11, 30) + Math.round(Number(serial)) * 86400000;
    const day = new Date(stamp);
    const two = value => ('0' + value).slice(-2);
    return two(day.getUTCDate()) + '/' + two(day.getUTCMonth() + 1) + '/' + day.getUTCFullYear();
  }
  const categoryTexts = (cache) => {
    const dated = cache.format && cache.format !== 'General' && DATE_FORMAT.test(cache.format.replace(/"[^"]*"/g, ''));
    return cache.points.map((text, place) => {
      if (text === null || text === '') return String(place + 1);
      return dated && isFinite(Number(text)) && Number(text) > 59 ? dateText(text) : text;
    });
  };

  function kindsOf(doc) {
    const chart = doc && doc.documentElement ? kid(doc.documentElement, 'chart') : null;
    const plot = chart ? kid(chart, 'plotArea') : null;
    return plot ? kids(plot).map(el => el.localName).filter(name => /Chart$/.test(name)).join('+') : '';
  }

  // Le titre : le texte riche (`c:tx/c:rich`), sinon la cellule que le titre désigne (`c:tx/c:strRef`) ; sans titre, un graphique d'une seule série prend son nom (comme Office), sauf titre supprimé.
  function titleOf(chart, series) {
    const node = kid(chart, 'title');
    let title = node ? descendants(node, 't').map(t => t.textContent).join('').trim() : '';
    if (node && !title) title = (cacheOf(kid(node, 'tx')).points[0] || '').trim();
    if (!title && !node && series.length === 1 && !bool(attr(kid(chart, 'autoTitleDeleted'), 'val'))) title = series[0].name;
    return title;
  }

  function read(doc, options) {
    const opts = options || {};
    const chart = doc && doc.documentElement ? kid(doc.documentElement, 'chart') : null;
    const plot = chart ? kid(chart, 'plotArea') : null;
    if (!plot) return null;
    const colorOf = opts.colorOf || (() => null);
    const seriesName = opts.seriesName || (n => 'Series ' + n);
    const kinds = [];
    const series = [];
    let categories = [];
    let horizontal = false;
    let stacked = '';
    let format = '';
    let showValues = false;
    let showPercent = false;
    // Une plage que le fichier n'a pas mise en cache : ses cellules, dans le classeur (Excel) ou dans le classeur incorporé que l'import sait lire (`cellsOf`).
    const pointsOf = (holder) => {
      const cached = cacheOf(holder);
      if (cached.cached || !opts.cellsOf) return cached;
      const cells = opts.cellsOf(formulaOf(holder));
      return cells ? { points: cells.slice(0, MAX_POINTS).map(cell => (cell === null || cell === undefined ? null : String(cell))), format: '', cached: true } : cached;
    };
    kids(plot).filter(el => KINDS[el.localName]).forEach((group) => {
      const kind = KINDS[group.localName];
      kinds.push(group.localName);
      if (attr(kid(group, 'barDir'), 'val') === 'bar') horizontal = true;
      const grouping = attr(kid(group, 'grouping'), 'val') || '';
      if (/stacked/i.test(grouping)) stacked = /percent/i.test(grouping) ? 'percent' : 'stacked';
      kids(group, 'ser').forEach((ser) => {
        if (series.length >= MAX_SERIES) return;
        const x = pointsOf(kid(ser, 'cat') || kid(ser, 'xVal'));
        const y = pointsOf(kid(ser, 'val') || kid(ser, 'yVal'));
        if (!y.points.length) return;
        if (x.points.length > categories.length) categories = categoryTexts(x);
        if (!format) format = y.format;
        const name = cacheOf(kid(ser, 'tx')).points[0];
        const entry = { name: name || seriesName(series.length + 1), values: y.points.map(numberOf) };
        if (SERIES_TYPES[kind]) entry.type = SERIES_TYPES[kind];
        const color = colorOf(kid(ser, 'spPr'));
        if (color) entry.color = color;
        // La couleur propre à chaque point (`dPt`) : celle de chaque part d'un camembert, de chaque barre peinte à part. Gardée sur la série (null où le point suit la série) ; le module n'a que des jeux de couleurs nommés.
        const own = kids(ser, 'dPt').map(pt => ({ at: numAttr(kid(pt, 'idx'), 'val', -1), color: colorOf(kid(pt, 'spPr')) })).filter(item => item.at >= 0 && item.color);
        if (own.length) {
          entry.pointColors = new Array(y.points.length).fill(null);
          own.forEach((item) => { if (item.at < entry.pointColors.length) entry.pointColors[item.at] = item.color; });
        }
        // Les étiquettes de valeur : sur la série, sinon sur le groupe (`dLbls`).
        const labels = kid(ser, 'dLbls') || kid(group, 'dLbls');
        const flag = name2 => !!labels && bool(attr(kid(labels, name2), 'val'));
        if (flag('showVal')) showValues = true;
        if (flag('showPercent')) showPercent = true;
        series.push(entry);
      });
    });
    if (!series.length) return null;
    const longest = Math.max.apply(null, series.map(entry => entry.values.length));
    while (categories.length < longest) categories.push(String(categories.length + 1));
    const model = { v: 1, kind: KINDS[kinds[0]], title: titleOf(chart, series), categories, series };
    if (horizontal) model.horizontal = true;
    if (stacked) model.stacked = stacked;
    if (format && format !== 'General') model.format = format;
    if (showValues) model.labels = true;
    if (showPercent) model.showPct = true;
    return { model, kinds };
  }

  const numberText = value => (value === null ? '' : value.toLocaleString(typeof I18n !== 'undefined' && I18n.getLang() === 'en' ? 'en' : 'fr', { maximumFractionDigits: 4 }));
  // Le tableau des chiffres d'un graphique que le module ne dessine pas (la forme, le widget seul) : une colonne par série, une ligne par catégorie, son titre et sa légende au-dessus. Rien ne se perd : l'import le pose
  // à la place du graphique et le compte rendu le dit.
  function figuresTable(model, options) {
    const opts = options || {};
    const shown = model.series.slice(0, opts.maxSeries || TABLE_SERIES);
    const rows = Math.min(model.categories.length, opts.maxRows || TABLE_ROWS);
    const head = '<tr>' + ['<th><p></p></th>'].concat(shown.map(entry => '<th><p><strong>' + escapeHtml(entry.name) + '</strong></p></th>')).join('') + '</tr>';
    const body = [];
    for (let row = 0; row < rows; row++) {
      body.push('<tr>' + ['<td><p>' + escapeHtml(model.categories[row]) + '</p></td>'].concat(shown.map(entry => '<td><p>' + escapeHtml(numberText(row < entry.values.length ? entry.values[row] : null)) + '</p></td>')).join('') + '</tr>');
    }
    const kindName = typeof I18n !== 'undefined' ? I18n.t('pptx.import.chart.kind.' + model.kind) : model.kind;
    const caption = typeof I18n !== 'undefined' ? I18n.t('pptx.import.chart.caption', { kind: kindName, series: model.series.length, cats: model.categories.length }) : '';
    const lead = (model.title ? '<p><strong>' + escapeHtml(model.title) + '</strong></p>' : '') + (caption ? '<p><em>' + escapeHtml(caption) + '</em></p>' : '');
    return { html: lead + '<table><tbody>' + head + body.join('') + '</tbody></table>', cut: Math.max(0, model.categories.length - rows) + Math.max(0, model.series.length - shown.length) };
  }

  return { read, kindsOf, figuresTable, KINDS, cacheOf, formulaOf, escapeHtml };
})();

// --- Les graphiques OpenDocument ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------
// Un graphique d'un fichier OpenDocument est un OBJET INCORPORÉ : le cadre (`draw:frame > draw:object xlink:href="./Object 1"`) renvoie à une partie `Object 1/content.xml` dont le corps est un `office:chart` (`chart:chart`) :
// le genre (`chart:class`), le titre, la zone de tracé (`chart:plot-area`) avec ses séries (`chart:series`) et leurs plages, et le tableau local (`table:table table:name="local-table"`) qui garde les chiffres (LibreOffice en écrit un
// toujours, même quand le graphique se nourrit d'une feuille). Les plages (`local-table.B2:B5`) disent où lire ; sinon, ou quand elles visent une feuille, la lecture suit l'ordre du tableau local : première colonne =
// catégories, une colonne par série.
//
//   OdfChart.read(document, { seriesName }) -> { model, kinds } | null  (même modèle que OoxmlChart.read : categories, series, kind, title, horizontal, stacked, labels, showPct)
//   OdfChart.isChart(document)              -> vrai pour un `office:chart`
const OdfChart = (function () {
  const CLASSES = { 'chart:bar': 'bar', 'chart:line': 'line', 'chart:area': 'area', 'chart:circle': 'pie', 'chart:ring': 'donut', 'chart:scatter': 'scatter', 'chart:bubble': 'scatter', 'chart:radar': 'radar', 'chart:filled-radar': 'radar', 'chart:stock': 'line' };
  const SERIES_TYPES = { bar: 'column', line: 'line', area: 'area', radar: 'line' };
  const MAX_SERIES = 24;
  const MAX_POINTS = 2000;
  const MAX_CELLS = 200000;
  const children = (el, name) => (el ? Array.from(el.children).filter(node => node.tagName === name) : []);
  const child = (el, name) => children(el, name)[0] || null;
  const descend = (el, name) => (el ? Array.from(el.getElementsByTagName(name)) : []);
  const attr = (el, name) => (el && el.hasAttribute(name) ? el.getAttribute(name) : null);
  const bool = value => value === 'true' || value === '1';
  const isChart = doc => !!(doc && doc.documentElement && descend(doc.documentElement, 'office:chart').length);

  // Le tableau local : { rows: [[texte de cellule | null]], numbers: [[nombre | null]] }, les répétitions de lignes et de colonnes dépliées (avec un plafond).
  function tableOf(chart) {
    const table = descend(chart, 'table:table').find(node => attr(node, 'table:name') === 'local-table') || descend(chart, 'table:table')[0];
    const rows = [];
    const numbers = [];
    if (!table) return { rows, numbers };
    let total = 0;
    for (const row of Array.from(table.getElementsByTagName('table:table-row'))) {
      const repeat = Math.min(Number(attr(row, 'table:number-rows-repeated')) || 1, 50);
      const texts = [];
      const values = [];
      for (const cell of children(row, 'table:table-cell')) {
        const times = Math.min(Number(attr(cell, 'table:number-columns-repeated')) || 1, 200);
        const kind = attr(cell, 'office:value-type');
        const shown = children(cell, 'text:p').map(p => p.textContent).join('\n');
        const raw = attr(cell, 'office:value');
        const text = kind ? (shown !== '' ? shown : (raw !== null ? raw : (attr(cell, 'office:date-value') || attr(cell, 'office:string-value') || ''))) : null;
        const value = raw !== null && isFinite(Number(raw)) ? Number(raw) : null;
        for (let at = 0; at < times; at++) { texts.push(text); values.push(value); }
      }
      for (let n = 0; n < repeat; n++) { rows.push(texts); numbers.push(values); total += texts.length; }
      if (total > MAX_CELLS) break;
    }
    return { rows, numbers };
  }
  // Une plage du tableau local (`local-table.B2:B5`, `local-table.$B$2:.$B$5`) : { col1, row1, col2, row2 } (positions depuis 0), ou null quand elle vise une autre feuille.
  const columnIndex = letters => letters.split('').reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;
  function rangeOf(address) {
    const text = String(address || '').trim();
    if (!text) return null;
    const sheet = /^'?([^'.]*)'?\./.exec(text);
    if (!sheet || sheet[1] !== 'local-table') return null;
    const cells = [...text.replace(/\$/g, '').matchAll(/([A-Z]+)(\d+)/g)];
    if (!cells.length) return null;
    const first = cells[0];
    const last = cells[cells.length - 1];
    return { col1: columnIndex(first[1]), row1: Number(first[2]) - 1, col2: columnIndex(last[1]), row2: Number(last[2]) - 1 };
  }
  // Les cellules d'une plage, en liste (une colonne de haut en bas, ou une ligne de gauche à droite).
  function cellsOf(grid, range, field) {
    const out = [];
    for (let row = range.row1; row <= range.row2; row++) for (let col = range.col1; col <= range.col2; col++) out.push(grid[field][row] ? (grid[field][row][col] === undefined ? null : grid[field][row][col]) : null);
    return out.slice(0, MAX_POINTS);
  }

  // Les styles de graphique (`style:style style:family="chart"`) : { fill, stroke, labels } par nom ; la couleur d'une barre ou d'une part est son fond, celle d'une courbe son trait.
  function stylesOf(doc) {
    const styles = new Map();
    descend(doc.documentElement, 'style:style').forEach((style) => {
      if (attr(style, 'style:family') !== 'chart') return;
      const graphic = child(style, 'style:graphic-properties');
      const chartProps = child(style, 'style:chart-properties');
      const fill = graphic && attr(graphic, 'draw:fill') !== 'none' ? attr(graphic, 'draw:fill-color') : null;
      const stroke = graphic ? attr(graphic, 'svg:stroke-color') : null;
      styles.set(attr(style, 'style:name'), {
        fill: /^#[0-9a-fA-F]{6}$/.test(fill || '') ? fill.toLowerCase() : null,
        stroke: /^#[0-9a-fA-F]{6}$/.test(stroke || '') ? stroke.toLowerCase() : null,
        stacked: chartProps ? bool(attr(chartProps, 'chart:stacked')) : false,
        percentage: chartProps ? bool(attr(chartProps, 'chart:percentage')) : false,
        vertical: chartProps ? bool(attr(chartProps, 'chart:vertical')) : false,
        label: chartProps ? attr(chartProps, 'chart:data-label-number') : null,
      });
    });
    return styles;
  }

  function read(doc, options) {
    const opts = options || {};
    if (!isChart(doc)) return null;
    const chart = descend(doc.documentElement, 'chart:chart')[0];
    const plot = child(chart, 'chart:plot-area');
    if (!plot) return null;
    const baseClass = attr(chart, 'chart:class') || '';
    const baseKind = CLASSES[baseClass];
    if (!baseKind) return null;
    const styles = stylesOf(doc);
    const styleOf = el => (el ? styles.get(attr(el, 'chart:style-name')) || {} : {});
    const grid = tableOf(chart);
    const plotStyle = styleOf(plot);
    const chartStyle = styleOf(chart);
    const seriesName = opts.seriesName || (n => 'Series ' + n);
    // Les plages : « local-table » se lit à l'adresse dite ; une plage d'une feuille laisse l'ordre du tableau local (première colonne = catégories, puis une colonne par série).
    const axis = children(plot, 'chart:axis').find(node => attr(node, 'chart:dimension') === 'x') || null;
    const categoriesAt = child(axis, 'chart:categories') || child(plot, 'chart:categories');
    const categoryRange = rangeOf(attr(categoriesAt, 'table:cell-range-address'));
    let categories = [];
    const seriesNodes = children(plot, 'chart:series').slice(0, MAX_SERIES);
    const series = [];
    const kinds = [];
    let showValues = false;
    let showPercent = false;
    seriesNodes.forEach((node, place) => {
      const kind = CLASSES[attr(node, 'chart:class') || baseClass] || baseKind;
      kinds.push(attr(node, 'chart:class') || baseClass);
      let values = null;
      let name = '';
      const valueRange = rangeOf(attr(node, 'chart:values-cell-range-address'));
      if (valueRange) {
        values = cellsOf(grid, valueRange, 'numbers');
        const nameRange = rangeOf(attr(node, 'chart:label-cell-address'));
        name = nameRange ? String(cellsOf(grid, nameRange, 'rows')[0] || '') : '';
      } else if (grid.rows.length) {
        const column = place + 1;
        values = grid.numbers.slice(1, 1 + MAX_POINTS).map(row => (row[column] === undefined ? null : row[column]));
        name = String((grid.rows[0] || [])[column] || '');
      }
      if (!values || !values.length || values.every(value => value === null)) return;
      if (baseKind === 'scatter' || kind === 'scatter') {
        // Les abscisses d'un nuage : le domaine de la série (`chart:domain`), à défaut la première colonne du tableau local.
        const domain = rangeOf(attr(child(node, 'chart:domain'), 'table:cell-range-address'));
        const xs = domain ? cellsOf(grid, domain, 'numbers') : grid.numbers.slice(1, 1 + MAX_POINTS).map(row => (row[0] === undefined ? null : row[0]));
        if (xs.length > categories.length) categories = xs.map((x, at) => (x === null ? String(at + 1) : String(x)));
      }
      const style = styleOf(node);
      const entry = { name: name || seriesName(series.length + 1), values };
      if (SERIES_TYPES[kind]) entry.type = SERIES_TYPES[kind];
      const color = kind === 'line' || kind === 'radar' ? (style.stroke || style.fill) : (style.fill || style.stroke);
      if (color) entry.color = color;
      const points = [];
      children(node, 'chart:data-point').forEach((point) => {
        const times = Math.min(Number(attr(point, 'chart:repeated')) || 1, MAX_POINTS);
        const own = styleOf(point);
        for (let n = 0; n < times; n++) points.push(own.fill || null);
      });
      if (points.some(Boolean) && (kind === 'pie' || kind === 'donut' || points.some(point => point && point !== color))) entry.pointColors = values.map((_, at) => points[at] || null);
      if (style.label === 'value') showValues = true;
      if (style.label === 'percentage') showPercent = true;
      series.push(entry);
    });
    if (!series.length) return null;
    if (!categories.length) {
      if (categoryRange) categories = cellsOf(grid, categoryRange, 'rows').map((text, at) => (text === null || text === '' ? String(at + 1) : text));
      else if (grid.rows.length > 1) categories = grid.rows.slice(1, 1 + MAX_POINTS).map((row, at) => (row[0] === null || row[0] === undefined || row[0] === '' ? String(at + 1) : row[0]));
    }
    const longest = Math.max.apply(null, series.map(entry => entry.values.length));
    categories = categories.slice(0, MAX_POINTS);
    while (categories.length < longest) categories.push(String(categories.length + 1));
    const titleNode = child(chart, 'chart:title');
    let title = titleNode ? children(titleNode, 'text:p').map(p => p.textContent).join(' ').trim() : '';
    const model = { v: 1, kind: baseKind, title, categories, series };
    if (plotStyle.vertical || chartStyle.vertical) model.horizontal = true;
    if (plotStyle.stacked || chartStyle.stacked) model.stacked = plotStyle.percentage || chartStyle.percentage ? 'percent' : 'stacked';
    if (showValues) model.labels = true;
    if (showPercent) model.showPct = true;
    return { model, kinds };
  }

  // L'objet incorporé d'un cadre (`draw:object xlink:href="./Object 1"`) lu dans le fichier, puis dessiné par le module de Grist BI à la taille `size` ({ w, h } en pixels de mise en page) : { model, kinds, made } ou null quand
  // l'objet n'est pas un graphique lisible (une formule, un dessin, une partie absente). `made` : null sans l'extension « graphique », { ok: false } quand le module ne dessine pas cette forme (ChartEntry.importChart).
  async function fromObject(odf, object, size, options) {
    const href = String(attr(object, 'xlink:href') || '').replace(/^\.\//, '').replace(/\/$/, '');
    if (!href || /^[a-z][a-z0-9+.-]*:/i.test(href) || /^\.\.|^\//.test(href)) return null;
    const file = odf.fileOf(href + '/content.xml');
    if (!file) return null;
    let doc = null;
    try { doc = new DOMParser().parseFromString(await file.async('string'), 'application/xml'); } catch (e) { return null; }
    if (!doc.documentElement || doc.getElementsByTagName('parsererror').length) return null;
    const found = read(doc, options);
    if (!found) return null;
    let made = null;
    if (typeof ChartEntry !== 'undefined') {
      try { made = await ChartEntry.importChart(found.model, size.w, size.h); } catch (e) { made = null; }
    }
    return { model: found.model, kinds: found.kinds, made };
  }

  return { read, isChart, fromObject, figuresTable: OoxmlChart.figuresTable };
})();

// Les graphiques d'une feuille de tableur (Excel, Calc) posés dans la Grille (`SheetChart`) : la Grille n'a pas de couche d'objets, mais une case peut porter une image ; un graphique est donc posé « sur les cases qu'il recouvre » :
// quand toutes sont vides, elles fusionnent en une seule qui porte le graphique, à sa place et à sa taille ; sinon (une case a une valeur, une fusion le coupe, un autre graphique y est déjà, la grille deviendrait trop grande) il n'est pas posé
// et ses chiffres vont au compte rendu. Le calcul est celui-ci, commun à l'import Excel et à l'import OpenDocument ; les chiffres, eux, sont lus par OoxmlChart et OdfChart.
//
//   SheetChart.drawingCharts(document)                 -> [{ id, name, descr, anchor }] : les graphiques d'un dessin de feuille Excel (`xdr:wsDr`), avec leur ancrage (`two` : de la case `from` à `to` ; `one` : de `from`, de taille `ext` ; `abs` : à `pos`, de taille `ext`)
//   SheetChart.edgesOf(count, sizeOf)                  -> les bords cumulés (px) de `count` colonnes ou lignes : le bord gauche (haut) de la case n est `edges[n - 1]`, sa taille est `sizeOf(n)`
//   SheetChart.boxOf(anchor, { colEdges, rowEdges })   -> { x, y, w, h } en px depuis le coin haut gauche de la feuille
//   SheetChart.rectOf(box, { colEdges, rowEdges })     -> { r1, c1, r2, c2, w, h, outside } : les cases (rangs depuis 1) dont les bords sont les plus proches de ceux du graphique ; `w`, `h` : la taille de cette plage en px ; `outside` : le graphique sort des bords connus
//   SheetChart.plan(items, sheet)                      -> { placed, loose, extent } : `items` [{ rect, ... }] ; `sheet` { extent: { rows, cols }, filled(r, c), merges: [{ r1, c1, r2, c2 }], limits: { rows, cols, cells } } ; `placed` (dans l'ordre de la feuille) et `loose` (non
//                                                          posés : une case a une valeur, une fusion coupe la plage, un autre graphique y est, la grille deviendrait trop grande) rendent les `items` tels quels ; une fusion qu'un graphique recouvre en entier s'efface devant lui
//   SheetChart.figuresText(model, { kindLabel, maxRows })  -> les chiffres d'un graphique en texte, pour le compte rendu
const SheetChart = (function () {
  const { kids, kid, descendants, relAttr } = ExportCommon.Ooxml;
  const EMU_PER_PX = 9525;
  const CHART_NS = /\/drawingml\/2006\/chart$/;
  const ANCHORS = /^(?:twoCellAnchor|oneCellAnchor|absoluteAnchor)$/;
  const numberOf = (el, name) => { const holder = kid(el, name); const value = holder ? Number(holder.textContent) : 0; return Number.isFinite(value) ? value : 0; };
  const pointOf = holder => ({ col: numberOf(holder, 'col'), colOff: numberOf(holder, 'colOff'), row: numberOf(holder, 'row'), rowOff: numberOf(holder, 'rowOff') });
  const sizeAttr = (holder, name) => { const value = holder && holder.hasAttribute(name) ? Number(holder.getAttribute(name)) : 0; return Number.isFinite(value) ? value : 0; };

  function drawingCharts(doc) {
    const found = [];
    kids(doc && doc.documentElement).forEach((holder) => {
      if (!ANCHORS.test(holder.localName)) return;
      const frame = kid(holder, 'graphicFrame');
      const chart = frame ? descendants(frame, 'chart').find(el => CHART_NS.test(el.namespaceURI || '') && relAttr(el, 'id')) : null;
      if (!chart) return;
      const props = kid(kid(frame, 'nvGraphicFramePr'), 'cNvPr');
      const extent = kid(holder, 'ext');
      const ext = { cx: sizeAttr(extent, 'cx'), cy: sizeAttr(extent, 'cy') };
      let anchor;
      if (holder.localName === 'twoCellAnchor') anchor = { kind: 'two', from: pointOf(kid(holder, 'from')), to: pointOf(kid(holder, 'to')) };
      else if (holder.localName === 'oneCellAnchor') anchor = { kind: 'one', from: pointOf(kid(holder, 'from')), ext };
      else { const pos = kid(holder, 'pos'); anchor = { kind: 'abs', pos: { x: sizeAttr(pos, 'x'), y: sizeAttr(pos, 'y') }, ext }; }
      found.push({ id: relAttr(chart, 'id'), name: (props && props.getAttribute('name')) || '', descr: (props && (props.getAttribute('descr') || props.getAttribute('title'))) || '', anchor });
    });
    return found;
  }

  function edgesOf(count, sizeOf) {
    const edges = [0];
    for (let n = 1; n <= count; n++) edges.push(edges[n - 1] + Math.max(0, sizeOf(n)));
    return edges;
  }
  const edgeAt = (edges, index) => edges[Math.max(0, Math.min(index, edges.length - 1))];

  function boxOf(anchor, axes) {
    const { colEdges, rowEdges } = axes;
    let x;
    let y;
    let w;
    let h;
    if (anchor.kind === 'two') {
      x = edgeAt(colEdges, anchor.from.col) + anchor.from.colOff / EMU_PER_PX;
      y = edgeAt(rowEdges, anchor.from.row) + anchor.from.rowOff / EMU_PER_PX;
      w = edgeAt(colEdges, anchor.to.col) + anchor.to.colOff / EMU_PER_PX - x;
      h = edgeAt(rowEdges, anchor.to.row) + anchor.to.rowOff / EMU_PER_PX - y;
    } else if (anchor.kind === 'one') {
      x = edgeAt(colEdges, anchor.from.col) + anchor.from.colOff / EMU_PER_PX;
      y = edgeAt(rowEdges, anchor.from.row) + anchor.from.rowOff / EMU_PER_PX;
      w = anchor.ext.cx / EMU_PER_PX;
      h = anchor.ext.cy / EMU_PER_PX;
    } else {
      x = anchor.pos.x / EMU_PER_PX;
      y = anchor.pos.y / EMU_PER_PX;
      w = anchor.ext.cx / EMU_PER_PX;
      h = anchor.ext.cy / EMU_PER_PX;
    }
    return { x, y, w: Math.max(0, w), h: Math.max(0, h) };
  }

  // Le bord de case le plus proche d'une position : un graphique qui déborde d'un peu sur la case voisine ne l'entraîne pas (il s'arrête au bord le plus proche), mais il couvre toujours au moins une case.
  function nearest(edges, position) {
    let best = 0;
    let gap = Infinity;
    edges.forEach((edge, index) => { const distance = Math.abs(edge - position); if (distance < gap - 1e-9) { gap = distance; best = index; } });
    return best;
  }
  function rectOf(box, axes) {
    const { colEdges, rowEdges } = axes;
    const c1 = nearest(colEdges, box.x);
    const r1 = nearest(rowEdges, box.y);
    const c2 = Math.max(c1 + 1, nearest(colEdges, box.x + box.w));
    const r2 = Math.max(r1 + 1, nearest(rowEdges, box.y + box.h));
    const outside = box.x + box.w > colEdges[colEdges.length - 1] + 1 || box.y + box.h > rowEdges[rowEdges.length - 1] + 1;
    const width = edgeAt(colEdges, c2) - edgeAt(colEdges, c1);
    const height = edgeAt(rowEdges, r2) - edgeAt(rowEdges, r1);
    return { r1: r1 + 1, c1: c1 + 1, r2, c2, w: Math.round(width), h: Math.round(height), outside };
  }

  const overlaps = (a, b) => a.r1 <= b.r2 && b.r1 <= a.r2 && a.c1 <= b.c2 && b.c1 <= a.c2;
  const contains = (outer, inner) => inner.r1 >= outer.r1 && inner.r2 <= outer.r2 && inner.c1 >= outer.c1 && inner.c2 <= outer.c2;
  function plan(items, sheet) {
    const { limits } = sheet;
    const placed = [];
    const loose = [];
    const taken = [];
    let rows = sheet.extent.rows;
    let cols = sheet.extent.cols;
    items.slice().sort((a, b) => a.rect.r1 - b.rect.r1 || a.rect.c1 - b.rect.c1).forEach((item) => {
      const rect = item.rect;
      const wholeRows = Math.max(rows, rect.r2);
      const wholeCols = Math.max(cols, rect.c2);
      const tooBig = rect.outside || !(rect.w > 0 && rect.h > 0) || wholeRows > limits.rows || wholeCols > limits.cols || wholeRows * wholeCols > limits.cells;
      if (tooBig || taken.some(other => overlaps(other, rect))) { loose.push(item); return; }
      // Une fusion que le graphique coupe (elle dépasse de sa plage) l'empêche ; celles qu'il recouvre en entier sont absorbées.
      const crossing = sheet.merges.some(merge => overlaps(merge, rect) && !contains(rect, merge));
      let busy = crossing;
      for (let row = rect.r1; row <= rect.r2 && !busy; row++) for (let col = rect.c1; col <= rect.c2 && !busy; col++) if (sheet.filled(row, col)) busy = true;
      if (busy) { loose.push(item); return; }
      rows = wholeRows;
      cols = wholeCols;
      taken.push(rect);
      placed.push(item);
    });
    return { placed, loose, extent: { rows, cols } };
  }

  // Les chiffres d'un graphique en lignes de texte (le compte rendu d'un graphique qui n'est pas posé) : son titre et son genre, puis une ligne par catégorie.
  function figuresText(model, options) {
    const opts = options || {};
    const max = opts.maxRows || 20;
    const series = model.series || [];
    const head = (model.title ? '« ' + model.title + ' »' : '') + (opts.kindLabel ? (model.title ? ' · ' : '') + opts.kindLabel : '');
    const lines = [head || '—', '  ' + [''].concat(series.map(entry => entry.name)).join(' | ')];
    const shown = (model.categories || []).slice(0, max);
    shown.forEach((category, at) => lines.push('  ' + [category].concat(series.map(entry => (entry.values[at] === null || entry.values[at] === undefined ? '' : String(entry.values[at])))).join(' | ')));
    if ((model.categories || []).length > shown.length) lines.push('  … (+' + (model.categories.length - shown.length) + ')');
    return lines.join('\n');
  }

  return { drawingCharts, edgesOf, boxOf, rectOf, plan, figuresText };
})();
