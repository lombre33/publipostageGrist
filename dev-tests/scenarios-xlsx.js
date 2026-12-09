// Suite "xlsx" - export Excel d'une grille (js/xlsx-export.js, planning/feature-mode-grille-excel.md, lot D : un enregistrement -> un classeur d'une feuille).
//
// Même principe que les suites docx : on DÉZIPPE le .xlsx produit et on lit son OOXML réel (xl/worksheets/sheet1.xml, sharedStrings.xml, styles.xml, drawings), jamais les
// objets ExcelJS d'entrée - un objet correct en mémoire ne prouve rien sur le fichier qu'Excel ouvrira. Le fichier a aussi été relu par openpyxl hors de cette suite (une
// fois, à l'écriture du lot) ; LibreOffice n'est pas utilisable dans ce bac à sable (pas de module Calc).
(function () {
  const cases = [];
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const near = (a, b, tolerance) => Math.abs(a - b) <= (tolerance === undefined ? 0.05 : tolerance);
  const DATA_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

  // --- Lecture d'un .xlsx --------------------------------------------------------------------------------------------------------------------------------------------
  const parseXml = xml => new DOMParser().parseFromString(xml, 'application/xml');
  const childrenNamed = (el, name) => Array.from(el.children).filter(c => c.localName === name);
  const attr = (el, name) => (el ? el.getAttribute(name) : null);
  const colIndexOf = letters => letters.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
  const splitRef = ref => { const m = /^([A-Z]+)(\d+)$/.exec(ref); return { col: colIndexOf(m[1]), row: Number(m[2]) }; };

  const colorOf = el => (el ? (el.getAttribute('rgb') || el.getAttribute('argb')) : null);
  const BUILTIN_FORMATS = { 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%' };
  function fontOf(el) {
    if (!el) return null;
    const has = name => childrenNamed(el, name).some(c => c.getAttribute('val') !== '0' && c.getAttribute('val') !== 'false');
    const one = name => childrenNamed(el, name)[0];
    return {
      bold: has('b'), italic: has('i'), underline: !!one('u'), strike: has('strike'),
      size: one('sz') ? Number(attr(one('sz'), 'val')) : null,
      name: one('rFont') ? attr(one('rFont'), 'val') : (one('name') ? attr(one('name'), 'val') : null),
      color: one('color') ? colorOf(one('color')) : null,
      vertAlign: one('vertAlign') ? attr(one('vertAlign'), 'val') : null,
    };
  }

  // Le contenu du classeur : feuilles (nom, cellules, colonnes, lignes, fusions, mise en page), styles résolus (format, police, fond, bordure, alignement), chaînes
  // partagées (avec leurs passages de texte riche), dessins.
  async function openXlsx(blob) {
    await ExportCommon.ensureJsZipLoaded();
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const text = async name => (zip.file(name) ? zip.file(name).async('string') : null);
    const names = Object.keys(zip.files).filter(n => !zip.files[n].dir);
    const workbook = parseXml(await text('xl/workbook.xml'));
    const wbRels = parseXml(await text('xl/_rels/workbook.xml.rels'));
    const targetOf = id => { const rel = Array.from(wbRels.getElementsByTagName('Relationship')).find(r => r.getAttribute('Id') === id); return rel ? 'xl/' + rel.getAttribute('Target').replace(/^\//, '').replace(/^xl\//, '') : null; };

    // chaînes partagées
    const shared = [];
    const sst = await text('xl/sharedStrings.xml');
    if (sst) {
      Array.from(parseXml(sst).getElementsByTagName('si')).forEach(si => {
        const runEls = childrenNamed(si, 'r');
        const plain = childrenNamed(si, 't')[0];
        const runs = runEls.map(r => ({ text: (childrenNamed(r, 't')[0] || { textContent: '' }).textContent, font: fontOf(childrenNamed(r, 'rPr')[0]) }));
        shared.push({ text: runEls.length ? runs.map(r => r.text).join('') : (plain ? plain.textContent : ''), runs: runEls.length ? runs : null });
      });
    }
    // styles
    const styles = parseXml(await text('xl/styles.xml'));
    const numFmts = {};
    Array.from(styles.getElementsByTagName('numFmt')).forEach(n => { numFmts[n.getAttribute('numFmtId')] = n.getAttribute('formatCode'); });
    const fonts = childrenNamed(styles.getElementsByTagName('fonts')[0], 'font').map(fontOf);
    const fills = childrenNamed(styles.getElementsByTagName('fills')[0], 'fill').map(f => {
      const pattern = f.getElementsByTagName('patternFill')[0];
      const fg = f.getElementsByTagName('fgColor')[0];
      const type = attr(pattern, 'patternType');
      if (pattern && type === 'solid') return { argb: colorOf(fg) };
      // Une trame (hachures, points) : son type et ses deux couleurs ; « none » et la trame grise réservée d'Excel restent « pas de fond ».
      if (pattern && type && type !== 'none' && type !== 'gray125') return { pattern: type, argb: colorOf(fg), back: colorOf(f.getElementsByTagName('bgColor')[0]) };
      return null;
    });
    const borders = childrenNamed(styles.getElementsByTagName('borders')[0], 'border').map(b => {
      const side = n => { const el = childrenNamed(b, n)[0]; return el && el.getAttribute('style') ? { style: el.getAttribute('style'), color: colorOf(el.getElementsByTagName('color')[0]) } : null; };
      return { left: side('left'), right: side('right'), top: side('top'), bottom: side('bottom') };
    });
    const xfs = childrenNamed(styles.getElementsByTagName('cellXfs')[0], 'xf').map(xf => {
      const al = childrenNamed(xf, 'alignment')[0];
      const numFmtId = xf.getAttribute('numFmtId');
      return {
        numFmt: numFmtId === '0' ? 'General' : (numFmts[numFmtId] || BUILTIN_FORMATS[numFmtId] || 'builtin:' + numFmtId),
        font: fonts[Number(xf.getAttribute('fontId'))], fill: fills[Number(xf.getAttribute('fillId'))], border: borders[Number(xf.getAttribute('borderId'))],
        horizontal: attr(al, 'horizontal'), vertical: attr(al, 'vertical'), wrap: attr(al, 'wrapText') === '1' || attr(al, 'wrapText') === 'true',
      };
    });

    const sheets = [];
    for (const sheetEl of Array.from(workbook.getElementsByTagName('sheet'))) {
      const path = targetOf(sheetEl.getAttribute('r:id'));
      const xml = await text(path);
      const doc = parseXml(xml);
      const relsPath = path.replace('worksheets/', 'worksheets/_rels/') + '.rels';
      const relsXml = await text(relsPath);
      const rels = relsXml ? Array.from(parseXml(relsXml).getElementsByTagName('Relationship')).map(r => ({ id: r.getAttribute('Id'), type: r.getAttribute('Type'), target: r.getAttribute('Target'), mode: r.getAttribute('TargetMode') })) : [];
      const cells = new Map();
      const rows = new Map();
      Array.from(doc.getElementsByTagName('row')).forEach(rowEl => {
        rows.set(Number(rowEl.getAttribute('r')), { height: rowEl.getAttribute('ht') === null ? null : Number(rowEl.getAttribute('ht')), custom: rowEl.getAttribute('customHeight') === '1' });
        Array.from(rowEl.getElementsByTagName('c')).forEach(c => {
          const ref = c.getAttribute('r');
          const t = c.getAttribute('t');
          const v = childrenNamed(c, 'v')[0];
          const style = xfs[Number(c.getAttribute('s') || 0)] || {};
          let value = null; let rich = null;
          if (t === 's' && v) { const s = shared[Number(v.textContent)]; value = s.text; rich = s.runs; }
          else if (t === 'inlineStr') value = c.textContent;
          else if (v) value = t === 'str' || t === 'b' || t === 'e' ? v.textContent : Number(v.textContent);
          cells.set(ref, { ref, kind: value === null ? 'empty' : (typeof value === 'number' ? 'number' : 'text'), value, rich, hasFormula: childrenNamed(c, 'f').length > 0, style });
        });
      });
      const cols = Array.from(doc.getElementsByTagName('col')).map(c => ({ min: Number(c.getAttribute('min')), max: Number(c.getAttribute('max')), width: Number(c.getAttribute('width')) }));
      const merges = Array.from(doc.getElementsByTagName('mergeCell')).map(m => m.getAttribute('ref'));
      const pageSetup = doc.getElementsByTagName('pageSetup')[0];
      const margins = doc.getElementsByTagName('pageMargins')[0];
      const fitToPage = doc.getElementsByTagName('pageSetUpPr')[0];
      const view = doc.getElementsByTagName('sheetView')[0];
      const hyperlinks = Array.from(doc.getElementsByTagName('hyperlink')).map(hl => ({ ref: hl.getAttribute('ref'), target: (rels.find(r => r.id === hl.getAttribute('r:id')) || {}).target || null }));
      const drawingRel = doc.getElementsByTagName('drawing')[0];
      const drawingPath = drawingRel ? 'xl/drawings/' + (rels.find(r => r.id === drawingRel.getAttribute('r:id')).target.split('/').pop()) : null;
      const anchors = [];
      if (drawingPath) {
        const dxml = parseXml(await text(drawingPath));
        Array.from(dxml.getElementsByTagName('*')).filter(e => /^(oneCellAnchor|twoCellAnchor)$/.test(e.localName)).forEach(a => {
          const from = a.getElementsByTagName('xdr:from')[0] || Array.from(a.children).find(c => c.localName === 'from');
          const ext = Array.from(a.getElementsByTagName('*')).find(e => e.localName === 'ext');
          const num = (el, name) => Number(((Array.from(el.children).find(c => c.localName === name) || {}).textContent) || 0);
          anchors.push({ col: num(from, 'col'), row: num(from, 'row'), widthPx: ext ? Number(ext.getAttribute('cx')) / 9525 : null, heightPx: ext ? Number(ext.getAttribute('cy')) / 9525 : null });
        });
      }
      sheets.push({
        name: sheetEl.getAttribute('name'), xml, cols, rows, cells, merges, hyperlinks, anchors,
        gridLines: attr(view, 'showGridLines') !== '0',
        pageSetup: pageSetup ? { paperSize: attr(pageSetup, 'paperSize'), orientation: attr(pageSetup, 'orientation'), fitToWidth: attr(pageSetup, 'fitToWidth'), fitToHeight: attr(pageSetup, 'fitToHeight') } : null,
        fitToPage: !!fitToPage && attr(fitToPage, 'fitToPage') === '1',
        margins: margins ? { left: Number(attr(margins, 'left')), right: Number(attr(margins, 'right')), top: Number(attr(margins, 'top')), bottom: Number(attr(margins, 'bottom')) } : null,
        cell: ref => cells.get(ref) || { ref, kind: 'empty', value: null, style: {} },
        colWidth: n => { const c = cols.find(col => col.min <= n && n <= col.max); return c ? c.width : null; },
        rowHeight: r => (rows.get(r) || {}).height,
        text: () => Array.from(cells.values()).map(c => (c.value === null ? '' : String(c.value))).join('|'),
      });
    }
    return { zip, names, sheets, sheet: sheets[0], creator: ((parseXml((await text('docProps/core.xml')) || '<x/>').getElementsByTagName('dc:creator')[0]) || {}).textContent || null };
  }
  // Numéro de série Excel d'un jour (1900, sans le jour fantôme du 29 février 1900 : valable dès le 1er mars 1900).
  const serial = (y, m, d) => (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000;

  // --- Jeu d'essai ---------------------------------------------------------------------------------------------------------------------------------------------------
  const TABLE = 'GrilleExcel';
  const RECORD = { id: 1, Nom: 'Alpha Durand', Montant: 1234.5, Quantite: 12, Date: Date.UTC(2026, 8, 12) / 1000, Zero: 0, Gros: 1234567890123456, Ancienne: Date.UTC(1850, 0, 1) / 1000, Mots: 'Mots' };
  const badge = (col, extra) => `<span class="var-badge" data-table="${TABLE}" data-column="${col}" data-key="${TABLE}.${col}"${extra || ''}></span>`;
  const withFormat = format => ` data-format='${JSON.stringify(format)}'`;
  const withCondition = condition => ` data-condition="${JSON.stringify(condition).replace(/"/g, '&quot;')}"`;
  // Une bulle « Calcul » (js/variable-calc.js) : sa formule enregistrée, neutre (`{Table.Colonne}`, décimales au point, `;` entre les valeurs), et son format.
  const calc = (formula, format) => `<span class="calc-badge" data-formula="${formula.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"${format ? withFormat(format) : ''}></span>`;
  async function seed(h) {
    await h.resetEditor();
    const stub = window.__gristStub;
    stub.setVariables(TABLE, { Nom: 'Text', Montant: 'Numeric', Quantite: 'Int', Date: 'Date', Zero: 'Numeric', Gros: 'Int', Ancienne: 'Date', Mots: 'Text' });
    stub.setRows(TABLE, [RECORD]);
    await GristAPI.refreshSchema();
    stub.fireRecord(Object.assign({}, RECORD), TABLE);
    await sleep(100);
  }
  // Une grille aux dimensions connues : `rows` = le HTML de chaque ligne de cases (des <td> déjà écrits ou du texte), chargée comme un modèle enregistré.
  const td = (html, attrs) => `<td${attrs || ''}><p>${html}</p></td>`;
  // `breaks` : les rangs des lignes qui portent un saut de page (`data-page-break-before`).
  function gridHtml(widths, heights, rows, breaks) {
    const total = widths.reduce((sum, w) => sum + w, 0);
    let k = 0;
    const fix = cell => (cell.startsWith('<td') ? cell.replace('<td', `<td colwidth="${widths[k++ % widths.length]}"`) : `<td colwidth="${widths[k++ % widths.length]}"><p>${cell}</p></td>`);
    return `<table style="width: ${total}px;"><colgroup>${widths.map(w => `<col style="width: ${w}px;">`).join('')}</colgroup><tbody>`
      + rows.map((row, r) => { k = 0; return `<tr data-row-height="${heights[r]}" style="height: ${heights[r]}px"${breaks && breaks.includes(r) ? ' data-page-break-before="true"' : ''}>${row.map(fix).join('')}</tr>`; }).join('') + '</tbody></table>';
  }
  async function loadGrid(html) {
    GridEditor.setActive(false);
    Editor.setHTML(html);
    GridEditor.setActive(true);
    await sleep(250);
  }
  // Charge la grille, l'enregistre comme le modèle le serait (Editor.getHTML), l'exporte et ouvre le fichier.
  async function exportGrid(widths, heights, rows, options) {
    const o = options || {};
    const html = gridHtml(widths, heights, rows, o.breaks);
    // `tableAttrs` : des attributs du <table> (le quadrillage masqué, `data-grid-lines="off"`), relus par l'éditeur comme à l'ouverture d'un modèle.
    await loadGrid(o.tableAttrs ? html.replace('<table ', `<table ${o.tableAttrs} `) : html);
    const { blob, filename } = await XlsxExport.getXlsxBlobForRecord(Editor.getHTML(), o.tableId || TABLE, o.record || RECORD, o.template || '', o.options);
    return Object.assign(await openXlsx(blob), { filename, blob });
  }
  const inLang = async (lang, fn) => { const before = I18n.getLang(); I18n.setLang(lang); try { return await fn(); } finally { I18n.setLang(before); } };

  // --- 1) La feuille reprend les colonnes, les lignes et les textes de la grille --------------------------------------------------------------------------------------
  cases.push({
    id: 'xlsx_grid_becomes_one_sheet_with_the_same_columns_rows_and_text',
    description: 'Une grille devient une feuille : largeur des colonnes ((px − 5) / 7 caractères), hauteur des lignes (px × 0,75 pt, plus haute si le texte passe à la ligne), un texte par case, sans quadrillage Excel ; classeur au nom du produit',
    run: async (h) => {
      await seed(h);
      const x = await exportGrid([120, 90, 160], [40, 30, 200, 20], [
        ['Nom', 'Montant', 'Remarque'],
        [badge('Nom'), 'deux', 'trois'],
        ['milieu', '', ''],
        ['Un texte assez long pour passer sur plusieurs lignes dans cette case étroite et la rendre plus haute', '', ''],
      ]);
      const s = x.sheet;
      const widths = [1, 2, 3].map(n => s.colWidth(n));
      const heights = [1, 2, 3, 4].map(r => s.rowHeight(r));
      const expectedWidths = [120, 90, 160].map(px => (px - 5) / 7);
      const bad = [];
      if (x.sheets.length !== 1) bad.push('feuilles=' + x.sheets.length);
      if (!widths.every((w, i) => near(w, expectedWidths[i], 0.01))) bad.push('largeurs=' + widths.map(w => w && w.toFixed(2)) + ' (attendu ' + expectedWidths.map(w => w.toFixed(2)) + ')');
      // 40, 30 et 200 px = 30, 22,5 et 150 pt ; la dernière ligne (20 px demandés) grandit pour son texte sur plusieurs lignes.
      if (!near(heights[0], 30, 0.3) || !near(heights[1], 22.5, 0.3) || !near(heights[2], 150, 0.3) || !(heights[3] > 60)) bad.push('hauteurs=' + heights);
      if (s.cell('A1').value !== 'Nom' || s.cell('C1').value !== 'Remarque' || s.cell('A2').value !== 'Alpha Durand' || s.cell('B2').value !== 'deux') bad.push('textes=' + s.text());
      if (!s.cell('A4').value.startsWith('Un texte assez long')) bad.push('A4=' + s.cell('A4').value);
      if (s.gridLines) bad.push('quadrillage Excel gardé');
      if (x.creator !== 'Grist Factory') bad.push('créateur=' + x.creator);
      if (!s.cell('A1').style.wrap) bad.push('retour à la ligne absent');
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : JSON.stringify({ widths, heights, name: s.name }) };
    },
  });

  // --- 2) Vrais nombres et vraies dates, seulement quand la case ne contient que cela ---------------------------------------------------------------------------------
  cases.push({
    id: 'xlsx_only_a_cell_holding_just_a_number_or_a_date_is_a_real_value',
    description: 'Une case qui ne contient qu\'une bulle nombre ou date est un vrai nombre / une vraie date, au format d\'affichage de la bulle ; avec du texte autour, deux bulles, un nombre en lettres, une date amputée, un zéro masqué, un nombre de plus de 15 chiffres, une date avant 1900 ou une condition fausse, c\'est du texte (ou rien)',
    run: async (h) => {
      await seed(h);
      const x = await exportGrid([100, 100, 100, 100], [30, 30, 30, 30, 30, 30], [
        [badge('Montant'), badge('Quantite'), badge('Date'), badge('Montant', withFormat({ type: 'number', decimals: 2, currency: '€' }))],
        ['Total : ' + badge('Montant'), badge('Montant') + ' ' + badge('Quantite'), badge('Montant', withFormat({ type: 'number', words: true })), badge('Date', withFormat({ type: 'date', preset: 'dmy_slash_full', day: false }))],
        [badge('Zero'), badge('Gros'), badge('Ancienne'), badge('Montant', withCondition({ mode: 'all', rules: [{ column: 'Nom', operator: '=', value: 'personne' }] }))],
        [badge('Date', withFormat({ type: 'date', preset: 'd_mmmm_yyyy' })), badge('Montant', withFormat({ type: 'number', style: 'none', decimals: 1 })), badge('Montant', withFormat({ type: 'number', style: 'us', currency: '$' })), badge('Nom')],
        [badge('Date', withFormat({ type: 'date', preset: 'iso' })), badge('Date', withFormat({ type: 'date', preset: 'dddd_d_mmmm_yyyy' })), badge('Quantite', withFormat({ type: 'number', decimals: 2 })), badge('Zero', withFormat({ type: 'number', zero: 'show' }))],
        [badge('Montant', withCondition({ mode: 'all', rules: [{ column: 'Nom', operator: '=', value: 'Alpha Durand' }] })), '', '', ''],
      ]);
      const s = x.sheet;
      const c = ref => s.cell(ref);
      const bad = [];
      const expect = (ref, kind, value, fmt) => {
        const cell = c(ref);
        if (cell.kind !== kind) bad.push(ref + ' type=' + cell.kind + ' (attendu ' + kind + ', valeur ' + JSON.stringify(cell.value) + ')');
        else if (value !== undefined && cell.value !== value) bad.push(ref + ' valeur=' + JSON.stringify(cell.value) + ' (attendu ' + JSON.stringify(value) + ')');
        if (fmt !== undefined && cell.style.numFmt !== fmt) bad.push(ref + ' format=' + cell.style.numFmt + ' (attendu ' + fmt + ')');
      };
      expect('A1', 'number', 1234.5, '#,##0.###');
      expect('B1', 'number', 12, '#,##0');
      expect('C1', 'number', serial(2026, 9, 12), 'dd/mm/yyyy');
      expect('D1', 'number', 1234.5, '#,##0.00 "€"');
      expect('A2', 'text'); if (!/^Total : /.test(String(c('A2').value))) bad.push('A2=' + c('A2').value);
      expect('B2', 'text'); expect('C2', 'text'); expect('D2', 'text');
      if (!/mille/.test(String(c('C2').value))) bad.push('C2 (en lettres)=' + c('C2').value);
      expect('A3', 'empty'); // zéro masqué par défaut : la case est vide, comme en Lecture et dans le PDF
      expect('B3', 'text'); // 1 234 567 890 123 456 : plus de 15 chiffres
      expect('C3', 'text'); // 1850
      expect('D3', 'empty'); // condition fausse : la bulle disparaît
      expect('A4', 'number', serial(2026, 9, 12), 'd mmmm yyyy');
      expect('B4', 'number', 1234.5, '0.0');
      expect('C4', 'number', 1234.5, '"$"#,##0.###');
      expect('D4', 'text', 'Alpha Durand');
      expect('A5', 'number', serial(2026, 9, 12), 'yyyy-mm-dd');
      expect('B5', 'number', serial(2026, 9, 12), 'dddd d mmmm yyyy');
      expect('C5', 'number', 12, '#,##0.00');
      expect('D5', 'number', 0, '#,##0'); // « Afficher le zéro » : le 0 est un vrai nombre
      expect('A6', 'number', 1234.5, '#,##0.###'); // condition vraie : la bulle reste, et reste un nombre
      // Les cellules à nombre se lisent à gauche, comme dans la grille et le PDF.
      if (c('A1').style.horizontal !== 'left' || c('C1').style.horizontal !== 'left') bad.push('alignement des nombres=' + c('A1').style.horizontal);
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  // Antoine, 08/10 : le texte « Avant » / « Après » d'une bulle (une virgule, une parenthèse) ne tient pas dans un nombre : une case qui l'a n'est plus un vrai nombre, c'est le texte tel que la
  // Lecture et le PDF l'écrivent. Sans valeur à montrer (condition fausse, zéro masqué), rien n'est écrit, pas même le texte.
  const withAffix = (before, after) => (before ? ` data-before="${before}"` : '') + (after ? ` data-after="${after}"` : '');
  cases.push({
    id: 'xlsx_a_number_with_text_before_or_after_is_written_as_text',
    description: 'Une case qui ne contient qu\'une bulle nombre ou date reste un vrai nombre, sauf si la bulle a du texte « Avant » / « Après » : la case devient du texte, avec ce texte ; une valeur masquée (condition fausse, zéro) n\'écrit rien',
    run: async (h) => {
      await seed(h);
      const never = withCondition({ mode: 'all', rules: [{ column: 'Nom', operator: '=', value: 'personne' }] });
      const x = await exportGrid([100, 100, 100], [30, 30], [
        [badge('Montant', withAffix('', ' €')), badge('Date', withAffix('(', ')')), badge('Montant', withAffix('', ',') + never)],
        [badge('Montant'), badge('Zero', withAffix('(', ')')), badge('Nom', withAffix('', ','))],
      ]);
      const c = ref => x.sheet.cell(ref);
      const bad = [];
      const a1 = c('A1');
      if (a1.kind !== 'text' || !/^1\s234,5 €$/.test(String(a1.value))) bad.push('A1=' + a1.kind + ' ' + JSON.stringify(a1.value));
      const b1 = c('B1');
      if (b1.kind !== 'text' || !/^\(.+\)$/.test(String(b1.value)) || !/2026/.test(String(b1.value))) bad.push('B1=' + b1.kind + ' ' + JSON.stringify(b1.value));
      if (c('C1').kind !== 'empty') bad.push('C1=' + c('C1').kind + ' ' + JSON.stringify(c('C1').value));
      if (c('A2').kind !== 'number' || c('A2').value !== 1234.5) bad.push('A2=' + c('A2').kind + ' ' + JSON.stringify(c('A2').value));
      if (c('B2').kind !== 'empty') bad.push('B2=' + c('B2').kind + ' ' + JSON.stringify(c('B2').value));
      if (c('C2').kind !== 'text' || c('C2').value !== 'Alpha Durand,') bad.push('C2=' + c('C2').kind + ' ' + JSON.stringify(c('C2').value));
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  // Antoine, 08/10 : « Sinon afficher » dans la condition d'une bulle (js/variable-otherwise.js, résolu avant les bulles par js/reader-mode.js) : la case est celle de la variable que la bulle
  // écrit pour cette ligne - un vrai nombre (ou une vraie date) quand c'est le sinon qui s'écrit et qu'il est seul dans sa case, du texte sinon.
  const withOtherwise = (column, extra) => ` data-otherwise-table="${TABLE}" data-otherwise-column="${column}" data-otherwise-key="${TABLE}.${column}"${extra || ''}`;
  cases.push({
    id: 'xlsx_a_bubble_with_an_otherwise_is_the_cell_of_the_variable_it_writes',
    description: 'Une bulle à sinon seule dans sa case : condition remplie, c\'est la case de la bulle ; condition non remplie, c\'est celle de la variable du sinon - un vrai nombre ou une vraie date au bon format (celui de la bulle quand la colonne du sinon est du même genre), du texte pour une colonne texte ou avec le texte « Avant » du sinon',
    run: async (h) => {
      await seed(h);
      const never = withCondition({ mode: 'all', rules: [{ column: 'Nom', operator: '=', value: 'personne' }] });
      const holds = withCondition({ mode: 'all', rules: [{ column: 'Nom', operator: '=', value: 'Alpha Durand' }] });
      const x = await exportGrid([100, 100, 100, 100], [30, 30], [
        [badge('Nom', never + withOtherwise('Montant')), badge('Nom', never + withOtherwise('Quantite')), badge('Montant', holds + withOtherwise('Quantite')), badge('Montant', withFormat({ type: 'number', decimals: 2, currency: '€' }) + never + withOtherwise('Quantite'))],
        [badge('Montant', never + withOtherwise('Nom')), badge('Nom', never + withOtherwise('Date')), badge('Nom', never + withOtherwise('Montant', ' data-otherwise-before="~"')), badge('Quantite', never)],
      ]);
      const c = ref => x.sheet.cell(ref);
      const bad = [];
      const expect = (ref, kind, value, fmt) => {
        const cell = c(ref);
        if (cell.kind !== kind) bad.push(ref + ' type=' + cell.kind + ' (attendu ' + kind + ', valeur ' + JSON.stringify(cell.value) + ')');
        else if (value !== undefined && cell.value !== value) bad.push(ref + ' valeur=' + JSON.stringify(cell.value) + ' (attendu ' + JSON.stringify(value) + ')');
        if (fmt !== undefined && cell.style.numFmt !== fmt) bad.push(ref + ' format=' + cell.style.numFmt + ' (attendu ' + fmt + ')');
      };
      expect('A1', 'number', 1234.5, '#,##0.###'); // le sinon est un nombre : la case en est un, au format d'un nombre
      expect('B1', 'number', 12, '#,##0');
      expect('C1', 'number', 1234.5, '#,##0.###'); // condition remplie : la bulle, pas son sinon
      expect('D1', 'number', 12, '#,##0.00 "€"'); // le format de la bulle passe au sinon du même genre
      expect('A2', 'text', 'Alpha Durand'); // le sinon est du texte : la case est du texte
      expect('B2', 'number', serial(2026, 9, 12), 'dd/mm/yyyy');
      expect('C2', 'text'); if (!/^~1\s234,5$/.test(String(c('C2').value))) bad.push('C2=' + JSON.stringify(c('C2').value)); // « Avant » du sinon : du texte
      expect('D2', 'empty'); // sans sinon, la condition fausse masque la bulle comme avant
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  // Antoine, 02/10 : « Écrire en nombre, dans l'Excel, un calcul seul dans une case de grille ? » - « Oui, en nombre ». Même règle que la bulle d'une colonne : seul dans sa case, le
  // résultat est un VRAI nombre au format de la bulle ; avec du texte autour, avec une autre bulle, en erreur, en toutes lettres, caché (zéro) ou trop long, du texte (ou rien).
  cases.push({
    id: 'xlsx_a_calculation_alone_in_a_cell_is_a_real_number',
    description: 'Une case qui ne contient qu\'une bulle « Calcul » est un vrai nombre au format de la bulle (entier, décimales, devise, à l\'américaine, zéro affiché) ; avec du texte autour, une autre bulle, une erreur de calcul, un nombre en lettres, un zéro masqué ou plus de 15 chiffres, c\'est du texte (ou rien)',
    run: async (h) => {
      await seed(h);
      const x = await exportGrid([100, 100, 100, 100], [30, 30, 30, 30], [
        [calc('{GrilleExcel.Montant} * 2'), calc('{GrilleExcel.Montant} + {GrilleExcel.Quantite}'), calc('{GrilleExcel.Montant} * 2', { type: 'number', decimals: 2, currency: '€' }), calc('{GrilleExcel.Montant} * 2', { type: 'number', style: 'us', currency: '$' })],
        ['Total : ' + calc('{GrilleExcel.Montant} * 2'), calc('{GrilleExcel.Montant} * 2') + ' ' + badge('Quantite'), calc('{GrilleExcel.Montant} * 2', { type: 'number', words: true }), calc('{GrilleExcel.Montant} / {GrilleExcel.Zero}')],
        [calc('{GrilleExcel.Zero} * 5'), calc('{GrilleExcel.Zero} * 5', { type: 'number', zero: 'show' }), calc('{GrilleExcel.Gros} * 1'), calc('{GrilleExcel.Date} + 1')],
        [calc('ROUND({GrilleExcel.Montant} / 7; 2)'), calc('{GrilleExcel.Montant} * 2', { type: 'number', style: 'none', decimals: 1 }), calc('{GrilleExcel.Absente} * 2'), calc('SUM({GrilleExcel.Montant}; {GrilleExcel.Quantite})')],
      ]);
      const s = x.sheet;
      const c = ref => s.cell(ref);
      const bad = [];
      const expect = (ref, kind, value, fmt) => {
        const cell = c(ref);
        if (cell.kind !== kind) bad.push(ref + ' type=' + cell.kind + ' (attendu ' + kind + ', valeur ' + JSON.stringify(cell.value) + ')');
        else if (value !== undefined && cell.value !== value) bad.push(ref + ' valeur=' + JSON.stringify(cell.value) + ' (attendu ' + JSON.stringify(value) + ')');
        if (fmt !== undefined && cell.style.numFmt !== fmt) bad.push(ref + ' format=' + cell.style.numFmt + ' (attendu ' + fmt + ')');
      };
      expect('A1', 'number', 2469, '#,##0');
      expect('B1', 'number', 1246.5, '#,##0.###');
      expect('C1', 'number', 2469, '#,##0.00 "€"');
      expect('D1', 'number', 2469, '"$"#,##0');
      expect('A2', 'text'); if (!/^Total : 2.469$/.test(String(c('A2').value))) bad.push('A2=' + JSON.stringify(c('A2').value));
      expect('B2', 'text'); // une autre bulle dans la case : du texte
      expect('C2', 'text'); if (!/mille/.test(String(c('C2').value))) bad.push('C2 (en lettres)=' + JSON.stringify(c('C2').value));
      expect('D2', 'text'); if (!/^\[/.test(String(c('D2').value))) bad.push('D2 (division par zéro)=' + JSON.stringify(c('D2').value));
      expect('A3', 'empty'); // zéro masqué par défaut : la case est vide, comme en Lecture et dans le PDF
      expect('B3', 'number', 0, '#,##0'); // « Afficher le zéro » : le 0 est un vrai nombre
      expect('C3', 'text'); // 1 234 567 890 123 456 : plus de 15 chiffres
      expect('D3', 'text'); if (!/^\[/.test(String(c('D3').value))) bad.push('D3 (une date n\'est pas un nombre)=' + JSON.stringify(c('D3').value));
      expect('A4', 'number', 176.36, '#,##0.###');
      expect('B4', 'number', 2469, '0.0');
      expect('C4', 'text'); if (!/^\[/.test(String(c('C4').value))) bad.push('C4 (colonne disparue)=' + JSON.stringify(c('C4').value));
      expect('D4', 'number', 1246.5, '#,##0.###');
      // Les cases à nombre se lisent à gauche, comme dans la grille et le PDF.
      if (c('A1').style.horizontal !== 'left') bad.push('alignement=' + c('A1').style.horizontal);
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  // Antoine, 17/11 : la condition d'affichage d'un calcul (js/reader-mode.js:badgeConditionHolds). Un calcul que sa condition cache n'écrit rien en Lecture et dans le PDF : sa case Excel est vide,
  // pas le nombre que la Lecture n'écrit pas (la bulle est remplacée par rien avant que la case soit écrite : js/xlsx-export.js:writeCellValue ne garde le nombre que d'une case qui écrit du texte).
  cases.push({
    id: 'xlsx_a_calculation_hidden_by_its_condition_is_an_empty_cell_and_one_that_holds_stays_a_number',
    description: 'Une case qui ne contient qu\'une bulle « Calcul » dont la condition d\'affichage n\'est pas remplie est vide (jamais le nombre du calcul) ; remplie, c\'est le vrai nombre au format de la bulle ; sans condition, comme avant',
    run: async (h) => {
      await seed(h);
      const calcWhen = (formula, condition, format) => `<span class="calc-badge" data-formula="${formula}"${withCondition(condition)}${format ? withFormat(format) : ''}></span>`;
      const never = { mode: 'all', rules: [{ column: 'Nom', operator: '=', value: 'personne' }] };
      const holds = { mode: 'all', rules: [{ column: 'Nom', operator: '=', value: 'Alpha Durand' }] };
      const x = await exportGrid([100, 100, 100, 100], [30], [
        [calcWhen('{GrilleExcel.Montant} * 2', never), calcWhen('{GrilleExcel.Montant} * 2', holds), calcWhen('{GrilleExcel.Montant} * 2', holds, { type: 'number', decimals: 2, currency: '€' }), calc('{GrilleExcel.Montant} * 2')],
      ]);
      const c = ref => x.sheet.cell(ref);
      const bad = [];
      const expect = (ref, kind, value, fmt) => {
        const cell = c(ref);
        if (cell.kind !== kind) bad.push(ref + ' type=' + cell.kind + ' (attendu ' + kind + ', valeur ' + JSON.stringify(cell.value) + ')');
        else if (value !== undefined && cell.value !== value) bad.push(ref + ' valeur=' + JSON.stringify(cell.value) + ' (attendu ' + JSON.stringify(value) + ')');
        if (fmt !== undefined && cell.style.numFmt !== fmt) bad.push(ref + ' format=' + cell.style.numFmt + ' (attendu ' + fmt + ')');
      };
      expect('A1', 'empty'); // condition non remplie : la Lecture n'écrit rien, la case non plus
      expect('B1', 'number', 2469, '#,##0'); // condition remplie : le vrai nombre
      expect('C1', 'number', 2469, '#,##0.00 "€"');
      expect('D1', 'number', 2469, '#,##0'); // sans condition : comme avant
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'xlsx_number_and_date_formats_follow_the_interface_language',
    description: 'En interface anglaise, le format d\'une date par défaut est mm/dd/yyyy, celui d\'une date « 12 sept. 2026 » est « mmm d, yyyy », et la devise d\'un nombre à l\'américaine passe devant ; en français, jour avant mois et devise après',
    run: async (h) => {
      await seed(h);
      const html = [[badge('Date'), badge('Date', withFormat({ type: 'date', preset: 'd_mmm_yyyy' })), badge('Montant', withFormat({ type: 'number', decimals: 2, currency: '€' }))]];
      const fr = await inLang('fr', () => exportGrid([100, 100, 100], [30], html));
      const en = await inLang('en', () => exportGrid([100, 100, 100], [30], html));
      const f = ref => fr.sheet.cell(ref).style.numFmt; const e = ref => en.sheet.cell(ref).style.numFmt;
      const pass = f('A1') === 'dd/mm/yyyy' && f('B1') === 'd mmm yyyy' && f('C1') === '#,##0.00 "€"'
        && e('A1') === 'mm/dd/yyyy' && e('B1') === 'mmm d, yyyy' && e('C1') === '"€"#,##0.00';
      return { pass, notes: JSON.stringify({ fr: [f('A1'), f('B1'), f('C1')], en: [e('A1'), e('B1'), e('C1')] }) };
    },
  });

  // Le format régional du DOCUMENT (js/format-locale.js), pas la langue de l'interface de qui exporte : l'ordre du jour et du mois, la devise devant ou derrière, le « % » collé ou non. Excel met lui-même ses
  // séparateurs (« / », « , » et « . » d'un code de format sont ceux de SON réglage régional) : le fichier ne code que ce qu'Excel ne devine pas.
  cases.push({
    id: 'xlsx_number_and_date_formats_follow_the_format_of_the_document_not_the_interface',
    description: 'Un document réglé sur la France exporte « dd/mm/yyyy » et la devise après, un document réglé sur le Royaume-Uni « dd/mm/yyyy », « d mmm yyyy », la devise devant et « % » collé, un document réglé sur les États-Unis « mm/dd/yyyy », que l\'interface de qui exporte soit en français ou en anglais',
    run: async (h) => {
      await seed(h);
      const html = [[badge('Date'), badge('Date', withFormat({ type: 'date', preset: 'd_mmm_yyyy' })), badge('Montant', withFormat({ type: 'number', decimals: 2, currency: '€' })), badge('Montant', withFormat({ type: 'number', percent: true, decimals: 1 }))]];
      const want = {
        'fr-FR': ['dd/mm/yyyy', 'd mmm yyyy', '#,##0.00 "€"', '#,##0.0 %'],
        'en-GB': ['dd/mm/yyyy', 'd mmm yyyy', '"€"#,##0.00', '#,##0.0%'],
        'en-US': ['mm/dd/yyyy', 'mmm d, yyyy', '"€"#,##0.00', '#,##0.0%'],
      };
      const got = {};
      const bad = [];
      try {
        for (const [locale, expected] of Object.entries(want)) {
          await Templates.updateDocumentSettings({ formatLocale: locale });
          for (const lang of ['fr', 'en']) {
            const x = await inLang(lang, () => exportGrid([100, 100, 100, 100], [30], html));
            const seen = ['A1', 'B1', 'C1', 'D1'].map(ref => x.sheet.cell(ref).style.numFmt);
            got[locale + '/' + lang] = seen;
            if (JSON.stringify(seen) !== JSON.stringify(expected)) bad.push({ locale, lang, seen, expected });
          }
        }
      } finally { await Templates.updateDocumentSettings({ formatLocale: null }); }
      return { pass: bad.length === 0, notes: JSON.stringify({ bad, got }) };
    },
  });

  // Une bulle qui a gardé son format régional à son ajout (data-locale, js/variables.js:insertVariable) écrit SES codes de format dans Excel, quel que soit le réglage du document.
  cases.push({
    id: 'xlsx_a_bubble_keeps_its_own_region_in_the_excel_formats',
    description: 'Dans un document réglé sur la France, une bulle gardée « en-GB » écrit « dd/mm/yyyy », la devise devant et « % » collé, une bulle gardée « en-US » « mm/dd/yyyy » et « mmm d, yyyy », une bulle sans région gardée suit le document (« #,##0.00 "€" ») ; le réglage du document ne les change pas',
    run: async (h) => {
      await seed(h);
      const kept = (locale, column, format) => badge(column, withFormat(format)).replace('data-key=', `data-locale="${locale}" data-key=`);
      const money = { type: 'number', decimals: 2, currency: '€' };
      const html = [[
        kept('en-GB', 'Date'), kept('en-GB', 'Montant', money), kept('en-GB', 'Montant', { type: 'number', percent: true, decimals: 1 }),
        kept('en-US', 'Date', { type: 'date', preset: 'd_mmm_yyyy' }), badge('Montant', withFormat(money)),
      ]];
      const got = {};
      const bad = [];
      try {
        for (const locale of ['fr-FR', 'en-US', 'de-DE']) {
          await Templates.updateDocumentSettings({ formatLocale: locale });
          const x = await exportGrid([100, 100, 100, 100, 100], [30], html);
          const seen = ['A1', 'B1', 'C1', 'D1', 'E1'].map(ref => x.sheet.cell(ref).style.numFmt);
          got[locale] = seen;
          const document = { 'fr-FR': '#,##0.00 "€"', 'en-US': '"€"#,##0.00', 'de-DE': '#,##0.00 "€"' }[locale];
          const expected = ['dd/mm/yyyy', '"€"#,##0.00', '#,##0.0%', 'mmm d, yyyy', document];
          if (JSON.stringify(seen) !== JSON.stringify(expected)) bad.push({ locale, seen, expected });
        }
      } finally { await Templates.updateDocumentSettings({ formatLocale: null }); }
      return { pass: bad.length === 0, notes: JSON.stringify({ bad, got }) };
    },
  });

  cases.push({
    id: 'xlsx_english_currency_in_letters_keeps_the_space_the_reader_writes',
    description: 'Une devise en lettres s\'écrit en anglais avec la même espace dans la case Excel que dans la Lecture (« CHF 1,234.57 ») : « "CHF "#,##0.00 », « "kr "#,##0 » ; une devise qui finit par un symbole reste collée (« "$"#,##0.00 », « "R$"#,##0 ») et le français garde « #,##0.00 "CHF" » (la devise après le nombre)',
    run: async (h) => {
      await seed(h);
      const money = (currency, decimals) => badge('Montant', withFormat({ type: 'number', decimals, currency }));
      const html = [[money('CHF', 2), money('kr', 0), money('$', 2), money('R$', 0)]];
      const fr = await inLang('fr', () => exportGrid([100, 100, 100, 100], [30], html));
      const en = await inLang('en', () => exportGrid([100, 100, 100, 100], [30], html));
      const refs = ['A1', 'B1', 'C1', 'D1'];
      const got = { fr: refs.map(ref => fr.sheet.cell(ref).style.numFmt), en: refs.map(ref => en.sheet.cell(ref).style.numFmt) };
      const pass = JSON.stringify(got.fr) === JSON.stringify(['#,##0.00 "CHF"', '#,##0 "kr"', '#,##0.00 "$"', '#,##0 "R$"'])
        && JSON.stringify(got.en) === JSON.stringify(['"CHF "#,##0.00', '"kr "#,##0', '"$"#,##0.00', '"R$"#,##0']);
      return { pass, notes: JSON.stringify(got) };
    },
  });

  // « Comme dans Grist » (js/floating-toolbars.js) pose des pourcentages et des décimales « de x à y » : la case Excel garde la vraie valeur (0,256) et son format écrit le reste.
  cases.push({
    id: 'xlsx_percent_and_decimal_ranges_become_excel_number_formats',
    description: 'Un pourcentage est un vrai nombre au format « #,##0.0 % » (Excel écrit 25,6 % pour la valeur 0,256 ; « % » collé en anglais) ; les décimales « de x à y » sont « #,##0.00## » ; sans décimale à écrire - un entier, ou un pourcentage entier - il n\'y a pas de point (Excel écrit « 1 235. » pour « #,##0.### ») ; le pourcentage l\'emporte sur la devise',
    run: async (h) => {
      await seed(h);
      const percentOne = { type: 'number', percent: true, decimals: 1 };
      const rows = [[
        badge('Montant', withFormat(percentOne)), badge('Montant', withFormat({ type: 'number', decimals: 2, maxDecimals: 4 })), badge('Montant', withFormat({ type: 'number', decimals: 0, maxDecimals: 2 })),
        badge('Quantite', withFormat({ type: 'number', decimals: 0, maxDecimals: 2 })),
      ], [
        badge('Quantite', withFormat({ type: 'number', percent: true })), badge('Montant', withFormat({ type: 'number', style: 'none', decimals: 0, maxDecimals: 10 })),
        badge('Montant', withFormat({ type: 'number', percent: true, currency: '€' })), badge('Quantite', withFormat({ type: 'number', percent: true, decimals: 2, maxDecimals: 2 })),
      ]];
      const fr = await exportGrid([100, 100, 100, 100], [30, 30], rows);
      const en = await inLang('en', () => exportGrid([100, 100, 100, 100], [30, 30], rows));
      const bad = [];
      const expect = (label, sheet, ref, value, fmt) => {
        const cell = sheet.cell(ref);
        if (cell.kind !== 'number' || cell.value !== value || cell.style.numFmt !== fmt) bad.push(label + ' ' + ref + ' ' + JSON.stringify([cell.kind, cell.value, cell.style.numFmt]) + ' (attendu ' + JSON.stringify(['number', value, fmt]) + ')');
      };
      expect('fr', fr.sheet, 'A1', 1234.5, '#,##0.0 %');
      expect('fr', fr.sheet, 'B1', 1234.5, '#,##0.00##');
      expect('fr', fr.sheet, 'C1', 1234.5, '#,##0.##');
      expect('fr', fr.sheet, 'D1', 12, '#,##0');
      expect('fr', fr.sheet, 'A2', 12, '#,##0 %');
      expect('fr', fr.sheet, 'B2', 1234.5, '0.##########');
      expect('fr', fr.sheet, 'C2', 1234.5, '#,##0 %');
      expect('fr', fr.sheet, 'D2', 12, '#,##0.00 %');
      expect('en', en.sheet, 'A1', 1234.5, '#,##0.0%');
      expect('en', en.sheet, 'A2', 12, '#,##0%');
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  // Une colonne « Date et heure » (DateTime:<fuseau>, jamais « DateTime » nu dans un vrai Grist) : sa case est une vraie date, au jour du fuseau de la colonne, avec l'heure du mur quand la bulle
  // l'écrit - Excel garde la date et l'heure telles qu'on les lit, sans fuseau (21 h 30 UTC un soir d'été est 23 h 30 à Paris, 00 h 30 le lendemain pour 22 h 30 UTC).
  cases.push({
    id: 'xlsx_a_date_and_time_cell_is_a_real_date_at_the_day_and_hour_of_the_column_zone',
    description: 'Une case qui ne contient qu\'une bulle sur une colonne « Date et heure » est une vraie date : le jour du fuseau de la colonne (00 h 30 à Paris le 13/09 est le 13, pas le 12 UTC), format « dd/mm/yyyy » sans réglage ; avec « 23:30 », « 23 h 30 » ou « 11:30 PM » (format « h:mm AM/PM »), la date ET l\'heure du mur (22:15 à New York), format « dd/mm/yyyy hh:mm » ou « d mmmm yyyy "à" h "h" mm » (« mm/dd/yyyy, hh:mm » et « "at" … AM/PM » en anglais) ; « Lettres » reste du texte ; la ligne affichée (objets Date de grist.onRecord) écrit le jour et l\'heure du fuseau, jamais le texte ISO',
    run: async (h) => {
      await seed(h);
      const instant = (y, m, d, hh, mm) => Date.UTC(y, m - 1, d, hh, mm) / 1000;
      window.__gristStub.setVariables(TABLE, { Nom: 'Text', Quand: 'DateTime:Europe/Paris', Nuit: 'DateTime:Europe/Paris', Ny: 'DateTime:America/New_York' });
      await GristAPI.refreshSchema();
      const record = { id: 1, Nom: 'Alpha Durand', Quand: instant(2026, 9, 12, 21, 30), Nuit: instant(2026, 9, 12, 22, 30), Ny: instant(2026, 9, 13, 2, 15) };
      const time = { type: 'date', time: 'colon' };
      const rows = [[
        badge('Quand'), badge('Nuit'), badge('Quand', withFormat(time)), badge('Nuit', withFormat({ type: 'date', preset: 'd_mmmm_yyyy', time: 'natural' })),
        badge('Ny', withFormat(time)), badge('Quand', withFormat({ type: 'date', words: true, time: 'colon' })), badge('Quand', withFormat({ type: 'date', preset: 'iso', time: 'natural' })),
        // Heure à 12 heures (« 11:30 PM »), puis un réglage de chaque écriture connue (VariableFormat.TIME_STYLES) : aucune ne reste sans code de format.
        badge('Quand', withFormat({ type: 'date', time: 'ampm' })), badge('Nuit', withFormat({ type: 'date', preset: 'd_mmmm_yyyy', time: 'ampm' })),
        ...VariableFormat.TIME_STYLES.map(style => badge('Quand', withFormat({ type: 'date', time: style.key }))),
      ]];
      const widths = rows[0].map(() => 90);
      const fr = await exportGrid(widths, [30], rows, { record });
      const en = await inLang('en', () => exportGrid(widths, [30], rows, { record }));
      const bad = [];
      const expect = (label, sheet, ref, kind, value, fmt) => {
        const cell = sheet.cell(ref);
        if (cell.kind !== kind) { bad.push(label + ' ' + ref + ' type=' + cell.kind + ' (attendu ' + kind + ', valeur ' + JSON.stringify(cell.value) + ')'); return; }
        if (value !== undefined && !near(cell.value, value, 1e-6)) bad.push(label + ' ' + ref + ' valeur=' + cell.value + ' (attendu ' + value + ')');
        if (fmt !== undefined && cell.style.numFmt !== fmt) bad.push(label + ' ' + ref + ' format=' + cell.style.numFmt + ' (attendu ' + fmt + ')');
      };
      const minutes = (hh, mm) => (hh * 60 + mm) / 1440;
      expect('fr', fr.sheet, 'A1', 'number', serial(2026, 9, 12), 'dd/mm/yyyy');
      expect('fr', fr.sheet, 'B1', 'number', serial(2026, 9, 13), 'dd/mm/yyyy');
      expect('fr', fr.sheet, 'C1', 'number', serial(2026, 9, 12) + minutes(23, 30), 'dd/mm/yyyy hh:mm');
      expect('fr', fr.sheet, 'D1', 'number', serial(2026, 9, 13) + minutes(0, 30), 'd mmmm yyyy "à" h "h" mm');
      expect('fr', fr.sheet, 'E1', 'number', serial(2026, 9, 12) + minutes(22, 15), 'dd/mm/yyyy hh:mm');
      expect('fr', fr.sheet, 'F1', 'text');
      expect('fr', fr.sheet, 'G1', 'number', serial(2026, 9, 12) + minutes(23, 30), 'yyyy-mm-dd h "h" mm');
      expect('en', en.sheet, 'C1', 'number', serial(2026, 9, 12) + minutes(23, 30), 'mm/dd/yyyy, hh:mm');
      expect('en', en.sheet, 'D1', 'number', serial(2026, 9, 13) + minutes(0, 30), 'mmmm d, yyyy "at" h:mm AM/PM');
      expect('en', en.sheet, 'G1', 'number', serial(2026, 9, 12) + minutes(23, 30), 'yyyy-mm-dd h:mm AM/PM');
      expect('fr', fr.sheet, 'H1', 'number', serial(2026, 9, 12) + minutes(23, 30), 'dd/mm/yyyy h:mm AM/PM');
      expect('fr', fr.sheet, 'I1', 'number', serial(2026, 9, 13) + minutes(0, 30), 'd mmmm yyyy "à" h:mm AM/PM');
      expect('en', en.sheet, 'H1', 'number', serial(2026, 9, 12) + minutes(23, 30), 'mm/dd/yyyy, h:mm AM/PM');
      expect('en', en.sheet, 'I1', 'number', serial(2026, 9, 13) + minutes(0, 30), 'mmmm d, yyyy "at" h:mm AM/PM');
      // Une cellule par écriture connue (J1, K1, L1...) : chacune est une vraie date avec son heure, dans les deux langues, sans qu'un réglage sans code de format fasse échouer l'export.
      VariableFormat.TIME_STYLES.forEach((style, i) => {
        const ref = String.fromCharCode('J'.charCodeAt(0) + i) + '1';
        expect('fr', fr.sheet, ref, 'number', serial(2026, 9, 12) + minutes(23, 30));
        expect('en', en.sheet, ref, 'number', serial(2026, 9, 12) + minutes(23, 30));
      });
      // « 11:30pm » (ampmlower) : am / pm en minuscules, collés aux minutes - Excel écrit la casse du code.
      const lowerRef = String.fromCharCode('J'.charCodeAt(0) + VariableFormat.TIME_STYLES.findIndex(style => style.key === 'ampmlower')) + '1';
      expect('fr', fr.sheet, lowerRef, 'number', serial(2026, 9, 12) + minutes(23, 30), 'dd/mm/yyyy h:mmam/pm');
      expect('en', en.sheet, lowerRef, 'number', serial(2026, 9, 12) + minutes(23, 30), 'mm/dd/yyyy, h:mmam/pm');
      // La ligne affichée (grist.onRecord) livre des objets Date, pas les secondes de fetchTable : la case n'y porte ni le texte ISO « 2026-09-12T21:30:00.000Z » ni les secondes brutes, mais
      // le texte de la bulle - ou une vraie date, quand l'Excel d'une ligne type aussi cette forme.
      const shown = { id: 1, Nom: 'Alpha Durand', Quand: new Date(instant(2026, 9, 12, 21, 30) * 1000), Nuit: new Date(instant(2026, 9, 12, 22, 30) * 1000), Ny: new Date(instant(2026, 9, 13, 2, 15) * 1000) };
      const fromShown = await exportGrid(widths, [30], rows, { record: shown });
      const textOrDate = (ref, text, value) => {
        const cell = fromShown.sheet.cell(ref);
        const ok = cell.kind === 'text' ? cell.value === text : cell.kind === 'number' && near(cell.value, value, 1e-6);
        if (!ok) bad.push('ligne affichée ' + ref + ' type=' + cell.kind + ' valeur=' + JSON.stringify(cell.value) + ' (attendu ' + JSON.stringify(text) + ' ou la date)');
      };
      textOrDate('A1', '12/09/2026', serial(2026, 9, 12));
      textOrDate('B1', '13/09/2026', serial(2026, 9, 13));
      textOrDate('C1', '12/09/2026 23:30', serial(2026, 9, 12) + minutes(23, 30));
      textOrDate('E1', '12/09/2026 22:15', serial(2026, 9, 12) + minutes(22, 15));
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  // --- 3) Mise en forme : texte riche, couleurs, fond, alignements ---------------------------------------------------------------------------------------------------
  cases.push({
    id: 'xlsx_text_formats_colors_alignment_and_fill_follow_the_cell',
    description: 'Gras, italique, souligné, barré, couleur, taille et police de passages de texte deviennent du texte riche de la case (ou la police de toute la case si tout est pareil) ; le fond posé sur la case, l\'alignement vertical (haut / milieu / bas) et horizontal sont repris ; un titre est en gras à sa taille',
    run: async (h) => {
      await seed(h);
      const x = await exportGrid([200, 100, 100, 100], [40, 30, 30, 30], [
        [td('<strong>Gras</strong> puis <em>italique</em> et <u>souligné</u> <s>barré</s> <span style="color: #ff0000">rouge</span> <span style="font-size: 20px">grand</span>'), td('<strong>tout gras</strong>', ' data-valign="top"'), td('fond', ' style="background-color: #ffff00"'), td('bas', ' data-valign="bottom"')],
        ['<td><p style="text-align: center">centré</p></td>', '<td><p style="text-align: right">droite</p></td>', '<td><h2>Titre</h2></td>', 'vide'],
        [td('<span style="font-family: Georgia, serif">Georgia</span>'), td('<span style="font-family: monospace">mono</span>'), '', ''],
        [td('<span style="background-color: #00ff00">surligné</span> tout'), td('<span style="background-color: #00ff00">tout surligné</span>'), '', ''],
      ]);
      const s = x.sheet; const c = ref => s.cell(ref);
      const bad = [];
      const runs = c('A1').rich || [];
      const run = t => runs.find(r => r.text.trim() === t) || { font: {} };
      if (!runs.length) bad.push('A1 sans texte riche');
      if (!run('Gras').font.bold) bad.push('gras');
      if (!run('italique').font.italic) bad.push('italique');
      if (!run('souligné').font.underline) bad.push('souligné');
      if (!run('barré').font.strike) bad.push('barré');
      if (run('rouge').font.color !== 'FFFF0000') bad.push('couleur=' + run('rouge').font.color);
      if (run('grand').font.size !== 15) bad.push('taille=' + run('grand').font.size + ' (20px = 15pt)');
      if (run('puis').font.bold || run('puis').font.italic) bad.push('« puis » ne devrait avoir aucun format');
      // Tout gras dans la case : la police de la case, pas du texte riche.
      if (c('B1').rich || !c('B1').style.font.bold || c('B1').value !== 'tout gras') bad.push('B1 tout gras: ' + JSON.stringify({ rich: !!c('B1').rich, bold: c('B1').style.font.bold }));
      if (!c('C1').style.fill || c('C1').style.fill.argb !== 'FFFFFF00') bad.push('fond=' + JSON.stringify(c('C1').style.fill));
      if (c('A2').style.fill) bad.push('A2 a un fond sans en avoir');
      if (c('B1').style.vertical !== 'top' || c('D1').style.vertical !== 'bottom' || c('A1').style.vertical !== 'center') bad.push('vertical=' + [c('B1').style.vertical, c('D1').style.vertical, c('A1').style.vertical]);
      if (c('A2').style.horizontal !== 'center' || c('B2').style.horizontal !== 'right') bad.push('horizontal=' + [c('A2').style.horizontal, c('B2').style.horizontal]);
      if (!c('C2').style.font.bold || c('C2').style.font.size !== 20) bad.push('titre=' + JSON.stringify(c('C2').style.font) + ' (gras, 20 pt)');
      if (c('A3').style.font.name !== 'Georgia' || !/Courier/.test(c('B3').style.font.name || '')) bad.push('polices=' + [c('A3').style.font.name, c('B3').style.font.name]);
      // Un surlignage de toute la case devient son fond ; sur une partie du texte, Excel ne sait pas le dessiner.
      if (c('B4').style.fill ? c('B4').style.fill.argb !== 'FF00FF00' : true) bad.push('B4 surligné en entier sans fond=' + JSON.stringify(c('B4').style.fill));
      if (c('A4').style.fill) bad.push('A4 partiellement surligné : pas de fond attendu');
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'xlsx_superscript_and_subscript_are_the_real_excel_vertical_alignment',
    description: 'Un exposant et un indice du texte (js/script-marks.js) deviennent le vrai exposant / indice d\'Excel (`vertAlign` de la police) : un passage de texte riche dans une case mêlée, la police de la case quand tout son texte en est un ; le texte autour n\'en a pas',
    run: async (h) => {
      await seed(h);
      const x = await exportGrid([220, 140], [40, 30], [
        [td('m<sup>3</sup> et H<sub>2</sub>O fin'), td('<sup>tout en exposant</sup>')],
        [td('<sub>tout en indice</sub>'), td('ordinaire')],
      ]);
      const s = x.sheet; const c = ref => s.cell(ref);
      const bad = [];
      const runs = c('A1').rich || [];
      const run = t => runs.find(r => r.text === t) || { font: {} };
      if (!runs.length) bad.push('A1 sans texte riche');
      if (run('3').font.vertAlign !== 'superscript') bad.push('« 3 » : vertAlign=' + run('3').font.vertAlign);
      if (run('2').font.vertAlign !== 'subscript') bad.push('« 2 » : vertAlign=' + run('2').font.vertAlign);
      runs.filter(r => r.text !== '3' && r.text !== '2').forEach(r => { if (r.font.vertAlign) bad.push('« ' + r.text + ' » ne devrait avoir aucun exposant : ' + r.font.vertAlign); });
      if (c('A1').value !== 'm3 et H2O fin') bad.push('A1 texte=' + c('A1').value);
      // Tout le texte de la case dans la marque : la police de la case, pas du texte riche.
      if (c('B1').rich || c('B1').style.font.vertAlign !== 'superscript' || c('B1').value !== 'tout en exposant') bad.push('B1 : ' + JSON.stringify({ rich: !!c('B1').rich, vertAlign: c('B1').style.font.vertAlign, value: c('B1').value }));
      if (c('A2').rich || c('A2').style.font.vertAlign !== 'subscript' || c('A2').value !== 'tout en indice') bad.push('A2 : ' + JSON.stringify({ rich: !!c('A2').rich, vertAlign: c('A2').style.font.vertAlign, value: c('A2').value }));
      if (c('B2').style.font.vertAlign) bad.push('B2 ordinaire : vertAlign=' + c('B2').style.font.vertAlign);
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'xlsx_pending_suggestions_come_out_as_accepted_without_strike_or_tint',
    description: "Une grille dont le texte porte des suggestions du suivi en attente (<ins>, <del>) sort comme si elles étaient acceptées (choix d'Antoine, 04/10) : le texte supprimé n'est plus dans la case (il y sortait barré), le texte ajouté s'écrit comme le reste, aucune police n'est barrée, aucun fond de teinte (E5F6EE) n'est posé, et la case dont tout le texte est supprimé est vide.",
    run: async (h) => {
      await seed(h);
      const html = gridHtml([300, 120, 120], [30, 30], [
        [td('Début <ins data-id="1">ajouté</ins> milieu <del data-id="2">retiré</del> fin.'), td('<del data-id="3">Tout</del>'), td('A<ins data-id="4"><strong>B</strong></ins>')],
        ['x', 'y', 'z'],
      ]);
      const { blob } = await XlsxExport.getXlsxBlobForRecord(html, TABLE, RECORD, '');
      const x = await openXlsx(blob);
      const c = ref => x.sheet.cell(ref);
      const part = async name => (x.zip.file(name) ? x.zip.file(name).async('string') : '');
      const written = (await part('xl/styles.xml')) + (await part('xl/sharedStrings.xml')) + x.sheet.xml;
      const bad = [];
      if (c('A1').value !== 'Début ajouté milieu fin.' || c('A1').rich) bad.push('A1=' + JSON.stringify({ value: c('A1').value, rich: !!c('A1').rich }));
      if (c('B1').value) bad.push('B1 devrait être vide : ' + JSON.stringify(c('B1').value));
      if (c('C1').value !== 'AB') bad.push('C1=' + JSON.stringify(c('C1').value));
      if (/retiré|Tout/.test(written)) bad.push('le texte supprimé est resté dans le fichier');
      if (/<strike\b/.test(written)) bad.push('une police barrée');
      if (/E5F6EE/i.test(written)) bad.push('un fond de teinte');
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'xlsx_colors_come_only_from_what_the_person_set',
    description: 'Les couleurs du fichier viennent de ce que la personne a posé (couleur du texte, fond de case) et d\'un filet gris fixe : une case sans format n\'a ni couleur de texte ni fond, thème sombre réglé compris (jamais de blanc sur blanc ni de case noire). Le garde-fou de fond est dans codeHygiene : aucune lecture du style calculé',
    run: async (h) => {
      await seed(h);
      const root = document.documentElement;
      const before = root.getAttribute('data-theme');
      root.setAttribute('data-theme', 'dark');
      await sleep(100);
      let x;
      try { x = await exportGrid([120, 120], [30, 30], [['Texte', td('<span style="color: #ff0000">rouge</span>', ' style="background-color: #ffff00"')], ['bas', 'x']]); }
      finally { if (before === null) root.removeAttribute('data-theme'); else root.setAttribute('data-theme', before); }
      const c = ref => x.sheet.cell(ref);
      const bad = [];
      if (c('A1').style.font.color) bad.push('A1 couleur de texte=' + c('A1').style.font.color);
      if (c('A1').style.fill || c('A2').style.fill || c('B2').style.fill) bad.push('fond lu du thème=' + JSON.stringify([c('A1').style.fill, c('A2').style.fill, c('B2').style.fill]));
      if (!c('B1').style.fill || c('B1').style.fill.argb !== 'FFFFFF00') bad.push('B1 fond posé perdu=' + JSON.stringify(c('B1').style.fill));
      if (c('B1').style.font.color !== 'FFFF0000') bad.push('B1 couleur posée perdue=' + c('B1').style.font.color);
      const bords = ['left', 'right', 'top', 'bottom'].map(side => c('A1').style.border[side] && c('A1').style.border[side].color);
      if (!bords.every(color => color === 'FF777777')) bad.push('bordures=' + bords);
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'xlsx_a_patterned_cell_fill_comes_out_as_the_nearest_excel_pattern',
    description: "Un fond de case à motif (hachures, points, quadrillage) sort en trame d'Excel, la plus proche : l'encre du motif en avant-plan, le fond de la case en arrière-plan (blanc à défaut) ; une case au fond uni reste unie ; un damier, que la trame d'Excel n'a pas, prend la trame la plus proche",
    run: async (h) => {
      await seed(h);
      const x = await exportGrid([120, 120, 120], [30, 30], [
        [td('hachure', ' data-fill-pattern="dnDiag" data-fill-ink="#c00000" style="background-color: #ffff00"'), td('sans fond', ' data-fill-pattern="ltVert" data-fill-ink="#000000"'), td('uni', ' style="background-color: #ffff00"')],
        [td('damier', ' data-fill-pattern="lgCheck" data-fill-ink="#1f4e79"'), td('encre illisible', ' data-fill-pattern="dnDiag" data-fill-ink="rouge" style="background-color: #00ff00"'), td('nu')],
      ]);
      const c = ref => x.sheet.cell(ref);
      const bad = [];
      const a = c('A1').style.fill;
      if (!a || a.pattern !== 'darkDown' || a.argb !== 'FFC00000' || a.back !== 'FFFFFF00') bad.push('A1=' + JSON.stringify(a));
      const b = c('B1').style.fill;
      if (!b || b.pattern !== 'lightVertical' || b.argb !== 'FF000000' || b.back !== 'FFFFFFFF') bad.push('B1=' + JSON.stringify(b));
      const u = c('C1').style.fill;
      if (!u || u.pattern || u.argb !== 'FFFFFF00') bad.push('C1 uni=' + JSON.stringify(u));
      const d = c('A2').style.fill;
      if (!d || d.pattern !== 'darkTrellis' || d.argb !== 'FF1F4E79') bad.push('A2 damier=' + JSON.stringify(d));
      const e = c('B2').style.fill;
      if (!e || e.pattern || e.argb !== 'FF00FF00') bad.push('B2 encre illisible : le fond uni reste=' + JSON.stringify(e));
      if (c('C2').style.fill) bad.push('C2 nu=' + JSON.stringify(c('C2').style.fill));
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  // --- 4) Fusions et bordures ------------------------------------------------------------------------------------------------------------------------------------------
  cases.push({
    id: 'xlsx_merged_cells_keep_their_range_and_every_cell_its_borders',
    description: 'colspan et rowspan deviennent des cellules fusionnées (A1:B2, C1:C2…) ; la valeur est dans la case d\'angle, et toutes les cases du bloc ont le filet fin gris (comme le PDF)',
    run: async (h) => {
      await seed(h);
      const x = await exportGrid([80, 80, 80], [30, 30, 30], [
        ['<td colspan="2" rowspan="2"><p>Bloc</p></td>', 'C1'],
        ['C2'],
        ['A3', '<td colspan="2"><p>Large</p></td>'],
      ]);
      const s = x.sheet;
      const merges = s.merges.slice().sort();
      const edges = ref => ['left', 'right', 'top', 'bottom'].every(side => s.cell(ref).style.border && s.cell(ref).style.border[side] && s.cell(ref).style.border[side].style === 'thin');
      const bad = [];
      if (JSON.stringify(merges) !== JSON.stringify(['A1:B2', 'B3:C3'])) bad.push('fusions=' + merges);
      if (s.cell('A1').value !== 'Bloc' || s.cell('C1').value !== 'C1' || s.cell('C2').value !== 'C2' || s.cell('A3').value !== 'A3' || s.cell('B3').value !== 'Large') bad.push('valeurs=' + s.text());
      ['A1', 'B1', 'A2', 'B2', 'C1', 'C2', 'A3', 'B3', 'C3'].forEach(ref => { if (!edges(ref)) bad.push(ref + ' bordures=' + JSON.stringify(s.cell(ref).style.border)); });
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : JSON.stringify(merges) };
    },
  });

  // --- 5) Lignes d'une case --------------------------------------------------------------------------------------------------------------------------------------------
  cases.push({
    id: 'xlsx_paragraphs_lists_and_line_breaks_become_lines_of_the_cell',
    description: 'Dans une case, chaque paragraphe, saut de ligne et élément de liste est une ligne (« • », « 1. », « ☐ » devant les listes, un niveau de plus = un retrait), un paragraphe vide garde sa ligne, les lignes vides de la fin sont retirées',
    run: async (h) => {
      await seed(h);
      const x = await exportGrid([200, 200], [90, 90], [
        ['<td><p>un</p><p>deux</p><p></p><p>quatre</p><p></p></td>', '<td><p>haut<br>bas</p></td>'],
        ['<td><ul><li><p>pomme</p></li><li><p>poire</p><ul><li><p>conférence</p></li></ul></li></ul></td>', '<td><ol><li><p>un</p></li><li><p>deux</p></li></ol><ul data-type="taskList"><li data-checked="true" data-type="taskItem"><label><input type="checkbox" checked="checked"><span></span></label><div><p>fait</p></div></li><li data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>à faire</p></div></li></ul></td>'],
      ]);
      const s = x.sheet;
      const bad = [];
      if (s.cell('A1').value !== 'un\ndeux\n\nquatre') bad.push('A1=' + JSON.stringify(s.cell('A1').value));
      if (s.cell('B1').value !== 'haut\nbas') bad.push('B1=' + JSON.stringify(s.cell('B1').value));
      if (s.cell('A2').value !== '• pomme\n• poire\n  • conférence') bad.push('A2=' + JSON.stringify(s.cell('A2').value));
      if (s.cell('B2').value !== '1. un\n2. deux\n☑ fait\n☐ à faire') bad.push('B2=' + JSON.stringify(s.cell('B2').value));
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'xlsx_subtasks_take_a_level_of_indent_in_the_cell',
    description: 'Dans une case, une sous-case à cocher (rangée dans le <div> de sa case, comme l\'éditeur l\'écrit) prend un retrait de plus que la case qui la porte, comme une sous-liste de puces',
    run: async (h) => {
      await seed(h);
      const task = (checked, inner) => '<li data-checked="' + checked + '" data-type="taskItem"><label><input type="checkbox"><span></span></label><div>' + inner + '</div></li>';
      const x = await exportGrid([200], [90], [[
        '<td><ul data-type="taskList">' + task(true, '<p>fait</p><ul data-type="taskList">' + task(false, '<p>sous-case</p>') + '</ul>') + task(false, '<p>à faire</p>') + '</ul></td>',
      ]]);
      const value = x.sheet.cell('A1').value;
      return { pass: value === '☑ fait\n  ☐ sous-case\n☐ à faire', notes: JSON.stringify(value) };
    },
  });

  // --- 6) Liens, formules, images --------------------------------------------------------------------------------------------------------------------------------------
  cases.push({
    id: 'xlsx_links_are_clickable_only_when_they_cover_the_cell_and_text_never_becomes_a_formula',
    description: 'Un lien qui couvre toute la case est un vrai lien Excel ; au milieu d\'un texte il garde sa couleur et son soulignement, sans cible ; un lien javascript: est retiré ; un texte qui commence par = reste du texte (aucune formule dans le fichier)',
    run: async (h) => {
      await seed(h);
      const x = await exportGrid([200, 200, 200], [30, 30], [
        [td('<a href="https://exemple.fr/page">Le site</a>'), td('Voir <a href="mailto:a@b.fr">ce courriel</a> ici'), td('<a href="javascript:alert(1)">piégé</a>')],
        [td('=SUM(A1:A2)'), td('+1+1'), td('@SUM(1)')],
      ]);
      const s = x.sheet;
      const bad = [];
      const links = s.hyperlinks;
      if (links.length !== 1 || links[0].ref !== 'A1' || links[0].target !== 'https://exemple.fr/page') bad.push('liens=' + JSON.stringify(links));
      const partial = (s.cell('B1').rich || []).find(r => r.text === 'ce courriel');
      if (!partial || !partial.font.underline || partial.font.color !== 'FF0563C1') bad.push('lien partiel sans couleur / soulignement=' + JSON.stringify(partial));
      if (s.cell('C1').value !== 'piégé' || s.cell('C1').style.font.underline) bad.push('lien dangereux=' + JSON.stringify(s.cell('C1').value));
      if (!s.cell('A1').style.font.underline) bad.push('lien de toute la case non souligné');
      ['A2', 'B2', 'C2'].forEach(ref => { if (s.cell(ref).kind !== 'text' || s.cell(ref).hasFormula) bad.push(ref + ' devenu ' + s.cell(ref).kind + (s.cell(ref).hasFormula ? ' avec formule' : '')); });
      if (s.cell('A2').value !== '=SUM(A1:A2)') bad.push('A2=' + s.cell('A2').value);
      if (/<f[ >]/.test(s.xml)) bad.push('une formule (<f>) dans la feuille');
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'xlsx_a_value_of_a_row_that_looks_like_a_formula_or_a_link_stays_text',
    description: 'Une VALEUR de ligne (pas un texte du modèle) qui commence par =, + , - ou @, ou qui est une adresse « javascript: », reste du texte dans le fichier : une chaîne partagée, jamais une formule (<f>), jamais un lien (consigne GFS 046 : une ligne reçue par un lien public est du texte non fiable)',
    run: async (h) => {
      await seed(h);
      const bad = [];
      const values = ['=HYPERLINK("https://exemple.invalid","x")', '+1+1', '-2+3', '@SUM(1)', '=1+1 =2', 'javascript:alert(1)'];
      for (const value of values) {
        const x = await exportGrid([200], [30], [[td(badge('Nom'))]], { record: Object.assign({}, RECORD, { Nom: value }) });
        const cell = x.sheet.cell('A1');
        if (cell.kind !== 'text' || cell.hasFormula || cell.value !== value) bad.push(JSON.stringify(value) + ' -> ' + cell.kind + (cell.hasFormula ? ' avec formule' : '') + ' ' + JSON.stringify(cell.value));
        if (/<f[ >]/.test(x.sheet.xml)) bad.push(JSON.stringify(value) + ' : une formule (<f>) dans la feuille');
        if (x.sheet.hyperlinks.length) bad.push(JSON.stringify(value) + ' : un lien ' + JSON.stringify(x.sheet.hyperlinks));
      }
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'xlsx_images_sit_on_their_cell_at_their_size',
    description: 'Une image d\'une case est posée sur cette case (angle haut gauche), à sa taille, et son fichier est dans le classeur',
    run: async (h) => {
      await seed(h);
      const x = await exportGrid([120, 120], [30, 80], [
        ['A1', 'B1'],
        ['A2', `<td><p><img class="editor-image" src="${DATA_PNG}" style="width: 40px" data-layer="normal" data-wrap="inline"></p></td>`],
      ]);
      const s = x.sheet;
      const media = x.names.filter(n => n.startsWith('xl/media/'));
      const a = s.anchors[0];
      const bad = [];
      if (media.length !== 1) bad.push('médias=' + media);
      if (s.anchors.length !== 1) bad.push('ancres=' + s.anchors.length);
      else if (a.col !== 1 || a.row !== 1 || !near(a.widthPx, 40, 1) || !near(a.heightPx, 40, 1)) bad.push('ancre=' + JSON.stringify(a)); // image carrée de 1 × 1 : 40 px de large, 40 de haut
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : JSON.stringify(a) };
    },
  });

  // --- 7) Nom de feuille, mise en page ---------------------------------------------------------------------------------------------------------------------------------
  cases.push({
    id: 'xlsx_sheet_name_is_valid_and_page_is_a4_fitted_to_one_page_wide',
    description: 'La feuille porte le nom du fichier, débarrassé de \\ / ? * [ ] : et coupé à 31 caractères ; deux feuilles du même nom restent distinctes ; la page est A4, ajustée à une page de large, orientation et marges de la page du modèle',
    run: async (h) => {
      await seed(h);
      const x = await exportGrid([100], [30], [['x']], { template: 'Facture: Dupont/Jean?*[nov] 2026 - une très longue référence qui dépasse' });
      const used = new Set();
      const names = [XlsxExport.sheetNameFrom('Rapport', used), XlsxExport.sheetNameFrom('rapport', used), XlsxExport.sheetNameFrom("'" + 'a'.repeat(40) + "'", used), XlsxExport.sheetNameFrom('', used)];
      const bad = [];
      if (!/^[^\\/?*[\]:]{1,31}$/.test(x.sheet.name) || x.sheet.name !== 'Facture_ Dupont_Jean___nov_ 2026'.slice(0, 31)) bad.push('nom=' + JSON.stringify(x.sheet.name));
      if (new Set(names.map(n => n.toLowerCase())).size !== 4 || names.some(n => n.length > 31 || n.startsWith("'") || !n)) bad.push('noms=' + JSON.stringify(names));
      const p = x.sheet.pageSetup;
      if (!p || p.paperSize !== '9' || p.orientation !== 'portrait' || p.fitToWidth !== '1' || p.fitToHeight !== '0' || !x.sheet.fitToPage) bad.push('page=' + JSON.stringify([p, x.sheet.fitToPage]));
      const m = PageLayout.getMarginsMm();
      const inch = mm => Math.round(mm / 25.4 * 100) / 100;
      if (!x.sheet.margins || !near(x.sheet.margins.left, inch(m.left), 0.011) || !near(x.sheet.margins.top, inch(m.top), 0.011)) bad.push('marges=' + JSON.stringify(x.sheet.margins) + ' pour ' + JSON.stringify(m));
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : JSON.stringify({ name: x.sheet.name, names }) };
    },
  });

  cases.push({
    id: 'xlsx_page_follows_the_landscape_setting_of_the_model',
    description: 'Si la page du modèle est en paysage, la feuille Excel l\'est aussi',
    run: async (h) => {
      await seed(h);
      const before = PageLayout.getOrientation();
      PageLayout.setOrientation('landscape');
      let x;
      try { x = await exportGrid([100], [30], [['x']]); } finally { PageLayout.setOrientation(before); }
      const o = x.sheet.pageSetup && x.sheet.pageSetup.orientation;
      return { pass: o === 'landscape', notes: 'orientation=' + o };
    },
  });

  // --- 8) Zones répétées (une ligne de la grille par ligne liée) -------------------------------------------------------------------------------------------------------
  cases.push({
    id: 'xlsx_a_repeated_row_keeps_the_typed_value_of_each_of_its_rows',
    description: 'Une ligne de grille répétée pour chaque ligne liée (zone « ligne ») : chaque copie a SON nombre (vrai nombre) et son texte, lus dans la ligne du tour, et pas ceux de la première ligne ni de la ligne de la page',
    run: async (h) => {
      await h.resetEditor();
      const stub = window.__gristStub;
      stub.setVariables('XlFactures', { Numero: 'Text' });
      stub.setVariables('XlLignes', { Facture: 'Ref:XlFactures', Designation: 'Text', Qte: 'Numeric', manualSort: 'ManualSortPos' });
      stub.setRows('XlFactures', [{ id: 1, Numero: 'F-1' }]);
      stub.setRows('XlLignes', [
        { id: 1, Facture: 1, Designation: 'Journée', Qte: 1.5, manualSort: 2 },
        { id: 2, Facture: 1, Designation: 'Livret', Qte: 12, manualSort: 1 },
        { id: 3, Facture: 1, Designation: 'Déplacement', Qte: 3, manualSort: 3 },
      ]);
      await GristAPI.refreshSchema();
      await GristAPI.deleteLinkRule('XlLignes');
      await GristAPI.saveLinkRule('XlLignes', { mode: 'match', colonneTarget: undefined, colonneCible: 'Facture', colonneSource: 'id' });
      await GristAPI.refreshSchema();
      const record = { id: 1, Numero: 'F-1' };
      stub.fireRecord(Object.assign({}, record), 'XlFactures');
      await sleep(80);
      const loop = JSON.stringify({ repeat: 'row', table: 'XlLignes', empty: 'header' }).replace(/"/g, '&quot;');
      const b = (table, col, loopAttr) => `<span class="var-badge" data-table="${table}" data-column="${col}" data-key="${table}.${col}"${loopAttr ? ` data-loop="${loop}" data-loop-repeat="row"` : ''}></span>`;
      await loadGrid(gridHtml([160, 80], [30, 30], [['Désignation', 'Qté'], [b('XlLignes', 'Designation', true), b('XlLignes', 'Qte')]]));
      const { blob } = await XlsxExport.getXlsxBlobForRecord(Editor.getHTML(), 'XlFactures', record, '');
      const x = await openXlsx(blob);
      const s = x.sheet;
      const got = [2, 3, 4].map(r => [s.cell('A' + r).value, s.cell('B' + r).kind, s.cell('B' + r).value]);
      const expected = [['Livret', 'number', 12], ['Journée', 'number', 1.5], ['Déplacement', 'number', 3]];
      return { pass: JSON.stringify(got) === JSON.stringify(expected) && !s.rows.has(5), notes: JSON.stringify({ got, expected, rows: s.rows.size }) };
    },
  });

  cases.push({
    id: 'xlsx_a_calculation_alone_in_a_repeated_row_is_the_number_of_each_of_its_rows',
    description: 'Un calcul seul dans une ligne de grille répétée (zone « ligne ») est le vrai nombre de CHAQUE copie, calculé dans la ligne du tour (quantité × 10 : 120, 15, 30), et le total sous la grille (SOMME) est un vrai nombre qui additionne toutes les lignes liées (16,5)',
    run: async (h) => {
      await h.resetEditor();
      const stub = window.__gristStub;
      stub.setVariables('XlFactures', { Numero: 'Text' });
      stub.setVariables('XlLignes', { Facture: 'Ref:XlFactures', Designation: 'Text', Qte: 'Numeric', manualSort: 'ManualSortPos' });
      stub.setRows('XlFactures', [{ id: 1, Numero: 'F-1' }]);
      stub.setRows('XlLignes', [
        { id: 1, Facture: 1, Designation: 'Journée', Qte: 1.5, manualSort: 2 },
        { id: 2, Facture: 1, Designation: 'Livret', Qte: 12, manualSort: 1 },
        { id: 3, Facture: 1, Designation: 'Déplacement', Qte: 3, manualSort: 3 },
      ]);
      await GristAPI.refreshSchema();
      await GristAPI.deleteLinkRule('XlLignes');
      await GristAPI.saveLinkRule('XlLignes', { mode: 'match', colonneTarget: undefined, colonneCible: 'Facture', colonneSource: 'id' });
      await GristAPI.refreshSchema();
      const record = { id: 1, Numero: 'F-1' };
      stub.fireRecord(Object.assign({}, record), 'XlFactures');
      await sleep(80);
      const loop = JSON.stringify({ repeat: 'row', table: 'XlLignes', empty: 'header' }).replace(/"/g, '&quot;');
      const designation = `<span class="var-badge" data-table="XlLignes" data-column="Designation" data-key="XlLignes.Designation" data-loop="${loop}" data-loop-repeat="row"></span>`;
      await loadGrid(gridHtml([160, 80], [30, 30, 30], [['Désignation', 'Qté × 10'], [designation, calc('{XlLignes.Qte} * 10')], ['Total', calc('SUM({XlLignes.Qte})')]]));
      const { blob } = await XlsxExport.getXlsxBlobForRecord(Editor.getHTML(), 'XlFactures', record, '');
      const x = await openXlsx(blob);
      const s = x.sheet;
      const got = [2, 3, 4, 5].map(r => [s.cell('A' + r).value, s.cell('B' + r).kind, s.cell('B' + r).value, s.cell('B' + r).style.numFmt]);
      const expected = [['Livret', 'number', 120, '#,##0'], ['Journée', 'number', 15, '#,##0'], ['Déplacement', 'number', 30, '#,##0'], ['Total', 'number', 16.5, '#,##0.###']];
      return { pass: JSON.stringify(got) === JSON.stringify(expected) && !s.rows.has(6), notes: JSON.stringify({ got, expected, rows: s.rows.size }) };
    },
  });

  // --- 9) Hors grille ---------------------------------------------------------------------------------------------------------------------------------------------------
  cases.push({
    id: 'xlsx_a_document_without_table_gives_a_one_cell_sheet',
    description: 'Un contenu sans tableau (le menu grise l\'export Excel hors grille, mais un appel direct ne casse rien) donne une feuille d\'une case avec le texte, jamais une erreur',
    run: async (h) => {
      await seed(h);
      GridEditor.setActive(false);
      const { blob } = await XlsxExport.getXlsxBlobForRecord('<p>Bonjour ' + badge('Nom') + '</p><p>fin</p>', TABLE, RECORD, '');
      const x = await openXlsx(blob);
      return { pass: x.sheets.length === 1 && /^Bonjour Alpha Durand/.test(String(x.sheet.cell('A1').value)) && /fin/.test(String(x.sheet.cell('A1').value)), notes: JSON.stringify(x.sheet.cell('A1').value) };
    },
  });

  // --- 10) Menu --------------------------------------------------------------------------------------------------------------------------------------------------------
  const ROWS = { docx: 'v2-btn-export-docx', docxBatch: 'v2-btn-export-docx-batch', xlsx: 'v2-btn-export-xlsx', xlsxBatch: 'v2-btn-export-xlsx-batch', xlsxSingle: 'v2-btn-export-xlsx-single' };
  const rowState = id => { const el = document.getElementById(id); return el ? { greyed: el.classList.contains('v2-hover-row-disabled'), aria: el.getAttribute('aria-disabled') } : null; };
  async function enterGrid(h) {
    await h.resetEditor();
    h.openFlyout('#v2-new-template-group');
    await h.clickButton('v2-btn-new-grid');
    await sleep(250);
  }
  async function leaveGrid(h) {
    h.openFlyout('#v2-new-template-group');
    await h.clickButton('v2-btn-new-document');
    await sleep(250);
  }
  cases.push({
    id: 'xlsx_menu_rows_are_greyed_by_model_type_never_removed',
    description: 'Dans le menu d\'export, les trois lignes Excel (une valeur, ZIP, classeur unique) sont grisées hors grille et les deux lignes Word le sont dans une grille : aucune ne disparaît ; le clic d\'une ligne grisée ne lance aucun export et n\'ouvre aucune confirmation',
    run: async (h) => {
      await seed(h);
      const calls = { xlsx: 0, docx: 0 };
      const orig = { xlsx: XlsxExport.exportCurrentRecord, docx: DocxExport.exportCurrentRecord };
      XlsxExport.exportCurrentRecord = async () => { calls.xlsx++; };
      DocxExport.exportCurrentRecord = async () => { calls.docx++; };
      const dialogs = h.stubDialogs({ confirm: false });
      const excelRows = [ROWS.xlsx, ROWS.xlsxBatch, ROWS.xlsxSingle];
      const bad = [];
      try {
        await leaveGrid(h);
        const doc = { docx: rowState(ROWS.docx), docxBatch: rowState(ROWS.docxBatch) };
        excelRows.forEach(id => { const st = rowState(id); if (st === null || !st.greyed || st.aria !== 'true') bad.push('document : ' + id + '=' + JSON.stringify(st)); });
        if (!doc.docx || doc.docx.greyed || !doc.docxBatch || doc.docxBatch.greyed) bad.push('document : Word=' + JSON.stringify([doc.docx, doc.docxBatch]));
        excelRows.forEach(id => document.getElementById(id).click());
        await sleep(250);
        if (calls.xlsx) bad.push('clic sur Excel grisé a lancé l\'export');
        if (dialogs.asked.length) bad.push('clic sur un Excel grisé a ouvert une confirmation : ' + JSON.stringify(dialogs.asked.map(a => a.message)));
        document.getElementById(ROWS.docx).click(); await sleep(250);
        if (!calls.docx) bad.push('clic sur Word d\'un document n\'a rien lancé');
        calls.docx = 0;
        await enterGrid(h);
        excelRows.forEach(id => { const st = rowState(id); if (!st || st.greyed || st.aria !== null) bad.push('grille : ' + id + '=' + JSON.stringify(st)); });
        const grid = { docx: rowState(ROWS.docx), docxBatch: rowState(ROWS.docxBatch) };
        if (!grid.docx || !grid.docx.greyed || grid.docx.aria !== 'true' || !grid.docxBatch || !grid.docxBatch.greyed || grid.docxBatch.aria !== 'true') bad.push('grille : Word=' + JSON.stringify([grid.docx, grid.docxBatch]));
        document.getElementById(ROWS.docx).click(); await sleep(150);
        document.getElementById(ROWS.docxBatch).click(); await sleep(150);
        if (calls.docx) bad.push('clic sur Word grisé (grille) a lancé l\'export');
        if (dialogs.asked.length) bad.push('clic sur un Word grisé (grille) a ouvert une confirmation');
        await leaveGrid(h);
      } finally {
        dialogs.restore();
        XlsxExport.exportCurrentRecord = orig.xlsx; DocxExport.exportCurrentRecord = orig.docx;
        GridEditor.setActive(false);
      }
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'xlsx_menu_row_downloads_the_workbook_of_the_current_row',
    description: 'Dans une grille, « Exporter en Excel… » télécharge le classeur de la ligne courante, nommé comme le PDF (modèle de nom de fichier) avec l\'extension .xlsx, et le dit dans le coin d\'état ; les boutons d\'export sont reprenables ensuite',
    run: async (h) => {
      await seed(h);
      await enterGrid(h);
      GridEditor.setActive(false);
      Editor.setHTML(gridHtml([140, 100], [30, 30], [['Nom', 'Montant'], [badge('Nom'), badge('Montant')]]));
      GridEditor.setActive(true);
      await sleep(250);
      const nameInput = document.getElementById('pdf-filename-template');
      const savedName = nameInput.value;
      nameInput.value = 'Fiche ' + '#' + TABLE + '.Nom';
      const downloads = [];
      const origDownload = ExportCommon.downloadBlob;
      ExportCommon.downloadBlob = (blob, filename) => { downloads.push({ blob, filename }); };
      const bad = [];
      let x = null;
      try {
        document.getElementById(ROWS.xlsx).click();
        for (let i = 0; i < 60 && !downloads.length; i++) await sleep(100);
        await sleep(100);
        if (downloads.length !== 1) bad.push('téléchargements=' + downloads.length);
        else {
          if (downloads[0].filename !== 'Fiche Alpha Durand.xlsx') bad.push('nom=' + downloads[0].filename);
          if (downloads[0].blob.type !== XlsxExport.XLSX_MIME) bad.push('type=' + downloads[0].blob.type);
          x = await openXlsx(downloads[0].blob);
          if (x.sheet.cell('A2').value !== 'Alpha Durand' || x.sheet.cell('B2').value !== 1234.5) bad.push('contenu=' + x.sheet.text());
        }
        const status = document.getElementById('status-msg').textContent;
        if (status !== I18n.t('status.xlsxGenerated')) bad.push('état=' + JSON.stringify(status));
        const rowOpacity = document.getElementById(ROWS.xlsx).style.opacity;
        if (rowOpacity !== '') bad.push('ligne restée verrouillée (opacité ' + rowOpacity + ')');
      } finally {
        ExportCommon.downloadBlob = origDownload;
        nameInput.value = savedName;
        await leaveGrid(h);
        GridEditor.setActive(false);
      }
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  // Sans ligne choisie dans Grist (demande d'Antoine du 09/12) : l'export se fait quand même, jamais d'alerte native. Le détail (tous les formats, le coin d'état, l'email) est dans la suite « exportNoRow ».
  cases.push({
    id: 'xlsx_menu_row_without_a_selected_row_exports_the_workbook_without_an_alert',
    description: '« Exporter en Excel… » sans ligne sélectionnée dans Grist exporte quand même le classeur (un seul fichier « .xlsx »), dans les deux langues, sans aucune alerte native',
    run: async (h) => {
      await seed(h);
      await enterGrid(h);
      const messages = [];
      const downloads = [];
      const origAlert = window.alert;
      const origDownload = ExportCommon.downloadBlob;
      window.alert = message => { messages.push(String(message)); };
      ExportCommon.downloadBlob = (blob, filename) => { downloads.push(filename); };
      const bad = [];
      try {
        window.__gristStub.fireRecord(null, TABLE);
        await sleep(80);
        for (const lang of ['fr', 'en']) {
          await inLang(lang, async () => {
            messages.length = 0;
            downloads.length = 0;
            document.getElementById(ROWS.xlsx).click();
            await sleep(600);
            if (messages.length) bad.push(lang + ' : alertes=' + JSON.stringify(messages));
            if (downloads.length !== 1 || !/\.xlsx$/.test(downloads[0])) bad.push(lang + ' : téléchargements=' + JSON.stringify(downloads));
          });
        }
      } finally {
        window.alert = origAlert;
        ExportCommon.downloadBlob = origDownload;
        window.__gristStub.fireRecord(Object.assign({}, RECORD), TABLE);
        await sleep(80);
        await leaveGrid(h);
        GridEditor.setActive(false);
      }
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'xlsx_menu_word_row_without_a_selected_row_exports_the_document_without_an_alert',
    description: '« Exporter en Word… » sans ligne sélectionnée dans Grist exporte quand même le document (un fichier « .docx »), dans les deux langues, sans aucune alerte native ; l\'appel direct de DocxExport.exportCurrentRecord sans ligne en fait autant',
    run: async (h) => {
      await seed(h);
      await leaveGrid(h);
      const messages = [];
      const downloads = [];
      const origAlert = window.alert;
      const origDownload = ExportCommon.downloadBlob;
      window.alert = message => { messages.push(String(message)); };
      ExportCommon.downloadBlob = (blob, filename) => { downloads.push(filename); };
      const bad = [];
      try {
        window.__gristStub.fireRecord(null, TABLE);
        await sleep(80);
        for (const lang of ['fr', 'en']) {
          await inLang(lang, async () => {
            messages.length = 0;
            downloads.length = 0;
            document.getElementById(ROWS.docx).click();
            await sleep(600);
            await DocxExport.exportCurrentRecord('<p>x</p>', TABLE, null, '', null, 0);
            if (messages.length) bad.push(lang + ' : alertes=' + JSON.stringify(messages));
            if (downloads.length !== 2 || downloads.some(name => !/\.docx$/.test(name))) bad.push(lang + ' : téléchargements=' + JSON.stringify(downloads));
          });
        }
      } finally {
        window.alert = origAlert;
        ExportCommon.downloadBlob = origDownload;
        window.__gristStub.fireRecord(Object.assign({}, RECORD), TABLE);
        await sleep(80);
      }
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  // --- 11) Toutes les valeurs de la table : archive ZIP de classeurs et classeur unique -------------------------------------------------------------------------------
  const VALUES = [
    { id: 1, Nom: 'Alpha Durand', Montant: 1234.5 },
    { id: 2, Nom: 'Bravo Martin', Montant: 99 },
    { id: 3, Nom: 'Charlie Petit', Montant: 0.5 },
  ];
  // Trois valeurs dans la table, la première affichée, et la grille [Nom | Montant] / [bulle Nom | bulle Montant] chargée comme un modèle enregistré.
  async function seedValues(h, values) {
    await h.resetEditor();
    const stub = window.__gristStub;
    stub.setVariables(TABLE, { Nom: 'Text', Montant: 'Numeric', Quantite: 'Int', Date: 'Date', Zero: 'Numeric', Gros: 'Int', Ancienne: 'Date', Mots: 'Text' });
    stub.setRows(TABLE, values);
    await GristAPI.refreshSchema();
    stub.fireRecord(Object.assign({}, values[0] || RECORD), TABLE);
    await sleep(100);
    await enterGrid(h);
    await loadGrid(gridHtml([140, 100], [30, 30], [['Nom', 'Montant'], [badge('Nom'), badge('Montant')]]));
  }
  // Clique la ligne du menu et attend le téléchargement (ou la fin de l'export quand la confirmation est refusée) : la confirmation notée et acceptée ou non, le <a download>
  // intercepté, chaque message d'état affiché. Même principe que dev-tests/scenarios-pdf-batch.js.
  async function clickExportRow(h, rowId, accept) {
    const downloads = [];
    const confirms = [];
    const blobsByUrl = new Map();
    const origCreate = URL.createObjectURL;
    const origClick = HTMLAnchorElement.prototype.click;
    const dialogs = h.stubDialogs({ confirm: opts => { confirms.push({ title: opts.title, message: opts.message }); return accept !== false; } });
    URL.createObjectURL = obj => { const url = origCreate.call(URL, obj); blobsByUrl.set(url, obj); return url; };
    HTMLAnchorElement.prototype.click = function () {
      if (this.download) { downloads.push({ name: this.download, blob: blobsByUrl.get(this.href) }); return; }
      return origClick.call(this);
    };
    const statusEl = document.getElementById('status-msg');
    const statuses = [];
    const statusObserver = new MutationObserver(() => { if (statuses[statuses.length - 1] !== statusEl.textContent) statuses.push(statusEl.textContent); });
    statusObserver.observe(statusEl, { childList: true, characterData: true, subtree: true });
    try {
      document.getElementById(rowId).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      const startedAt = Date.now();
      while (accept !== false && !downloads.length && Date.now() - startedAt < 60000) await sleep(100);
      await sleep(accept === false ? 400 : 80);
    } finally {
      statusObserver.disconnect();
      dialogs.restore();
      URL.createObjectURL = origCreate;
      HTMLAnchorElement.prototype.click = origClick;
    }
    return { downloads, confirms, statuses, status: statusEl.textContent };
  }
  const withTemplate = async (value, fn) => {
    const input = document.getElementById('pdf-filename-template');
    const saved = input.value;
    input.value = value;
    try { return await fn(); } finally { input.value = saved; }
  };
  const FILE_TEMPLATE = 'Fiche #' + TABLE + '.Nom';

  cases.push({
    id: 'xlsx_batch_zip_has_one_workbook_per_value_named_like_the_pdf_files',
    description: '« Exporter les valeurs de la table en Excel (ZIP)… » télécharge une archive « <table>-export-xlsx.zip » avec un classeur par valeur (nommé par le modèle de nom de fichier), chacun d\'une feuille avec SES valeurs (vrais nombres) ; la confirmation, la progression et la fin parlent d\'Excel, jamais de PDF ni de lignes',
    run: async (h) => {
      await seedValues(h, VALUES);
      const bad = [];
      try {
        const res = await withTemplate(FILE_TEMPLATE, () => clickExportRow(h, ROWS.xlsxBatch));
        const dl = res.downloads[0];
        if (res.downloads.length !== 1 || !dl) return { pass: false, notes: 'téléchargements=' + res.downloads.length + ' états=' + JSON.stringify(res.statuses) };
        if (dl.name !== TABLE + '-export-xlsx.zip') bad.push('nom de l\'archive=' + dl.name);
        const zip = await JSZip.loadAsync(await dl.blob.arrayBuffer());
        const files = Object.keys(zip.files).sort();
        const expected = VALUES.map(v => 'Fiche ' + v.Nom + '.xlsx').sort();
        if (JSON.stringify(files) !== JSON.stringify(expected)) bad.push('fichiers=' + JSON.stringify(files));
        for (const v of VALUES) {
          const entry = zip.file('Fiche ' + v.Nom + '.xlsx');
          if (!entry) continue;
          const x = await openXlsx(await entry.async('blob'));
          if (x.sheets.length !== 1) bad.push(v.Nom + ' : ' + x.sheets.length + ' feuilles');
          else if (x.sheet.cell('A2').value !== v.Nom || x.sheet.cell('B2').value !== v.Montant) bad.push(v.Nom + ' : contenu=' + x.sheet.text());
          else if (x.sheet.name !== 'Fiche ' + v.Nom) bad.push(v.Nom + ' : feuille=' + x.sheet.name);
        }
        const messages = [...res.confirms.map(c => c.title + ' ' + c.message), ...res.statuses];
        if (res.confirms.length !== 1 || !/Excel/.test(res.confirms[0].message) || !/3/.test(res.confirms[0].message)) bad.push('confirmation=' + JSON.stringify(res.confirms));
        if (messages.some(m => /pdf|docx|ligne/i.test(m))) bad.push('un message parle de PDF, DOCX ou de lignes : ' + JSON.stringify(messages.filter(m => /pdf|docx|ligne/i.test(m))));
        if (!res.statuses.some(m => /Excel/.test(m) && /1\/3/.test(m))) bad.push('progression=' + JSON.stringify(res.statuses));
        if (res.status !== I18n.t('status.batchExportDoneXlsx', { ok: 3 })) bad.push('fin=' + res.status);
        const locked = [ROWS.xlsx, ROWS.xlsxBatch, ROWS.xlsxSingle, 'btn-export-pdf'].filter(id => document.getElementById(id).style.opacity !== '');
        if (locked.length) bad.push('contrôles restés verrouillés : ' + locked.join(', '));
      } finally {
        await leaveGrid(h);
        GridEditor.setActive(false);
      }
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'xlsx_single_workbook_has_one_sheet_per_value_named_like_the_files',
    description: '« Exporter les valeurs de la table dans un seul classeur… » télécharge « <table>-export.xlsx » : une feuille par valeur, nommée comme son fichier (31 caractères au plus, « nom (2) » si deux feuilles s\'appellent pareil), avec SES valeurs ; la confirmation, la progression et la fin parlent d\'Excel',
    run: async (h) => {
      await seedValues(h, VALUES);
      const bad = [];
      try {
        const res = await withTemplate(FILE_TEMPLATE, () => clickExportRow(h, ROWS.xlsxSingle));
        const dl = res.downloads[0];
        if (res.downloads.length !== 1 || !dl) return { pass: false, notes: 'téléchargements=' + res.downloads.length + ' états=' + JSON.stringify(res.statuses) };
        if (dl.name !== TABLE + '-export.xlsx') bad.push('nom=' + dl.name);
        if (dl.blob.type !== XlsxExport.XLSX_MIME) bad.push('type=' + dl.blob.type);
        const x = await openXlsx(dl.blob);
        if (x.sheets.length !== 3) bad.push('feuilles=' + x.sheets.map(sh => sh.name).join(','));
        VALUES.forEach((v, i) => {
          const sheet = x.sheets[i];
          if (!sheet) return;
          if (sheet.name !== 'Fiche ' + v.Nom) bad.push('feuille ' + (i + 1) + '=' + sheet.name);
          if (sheet.cell('A2').value !== v.Nom || sheet.cell('B2').value !== v.Montant) bad.push(v.Nom + ' : contenu=' + sheet.text());
          if (sheet.colWidth(1) === null || sheet.rowHeight(2) !== 22.5) bad.push(v.Nom + ' : largeur ou hauteur absentes (' + sheet.colWidth(1) + ', ' + sheet.rowHeight(2) + ')');
        });
        const messages = [...res.confirms.map(c => c.title + ' ' + c.message), ...res.statuses];
        if (res.confirms.length !== 1 || !/Excel/.test(res.confirms[0].message) || !/une feuille|sheet/i.test(res.confirms[0].message)) bad.push('confirmation=' + JSON.stringify(res.confirms));
        if (messages.some(m => /pdf|docx|ligne/i.test(m))) bad.push('un message parle de PDF, DOCX ou de lignes : ' + JSON.stringify(messages.filter(m => /pdf|docx|ligne/i.test(m))));
        if (!res.statuses.some(m => /Excel/.test(m) && /1\/3/.test(m))) bad.push('progression=' + JSON.stringify(res.statuses));
        if (res.status !== I18n.t('status.singleWorkbookDone', { ok: 3 })) bad.push('fin=' + res.status);
        // Sans modèle de nom de fichier, les trois valeurs auraient le même nom : « publipostage », « publipostage (2) », « publipostage (3) » - comme dans l'archive ZIP.
        const same = await withTemplate('', () => clickExportRow(h, ROWS.xlsxSingle));
        const sameNames = same.downloads[0] ? (await openXlsx(same.downloads[0].blob)).sheets.map(sh => sh.name) : null;
        if (JSON.stringify(sameNames) !== JSON.stringify(['publipostage', 'publipostage (2)', 'publipostage (3)'])) bad.push('noms sans modèle=' + JSON.stringify(sameNames));
        // Un nom plus long que les 31 caractères d'Excel, avec des caractères interdits : coupé, nettoyé, et chaque feuille garde un nom à elle.
        const longName = await withTemplate('Facture [très] longue : numéro de ' + '#' + TABLE + '.Nom', () => clickExportRow(h, ROWS.xlsxSingle));
        const longNames = longName.downloads[0] ? (await openXlsx(longName.downloads[0].blob)).sheets.map(sh => sh.name) : null;
        if (!longNames || longNames.length !== 3 || longNames.some(n => n.length > 31 || /[\\\/?*\[\]:]/.test(n)) || new Set(longNames.map(n => n.toLowerCase())).size !== 3) bad.push('noms longs=' + JSON.stringify(longNames));
      } finally {
        await leaveGrid(h);
        GridEditor.setActive(false);
      }
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'xlsx_single_workbook_keeps_no_half_written_sheet_when_a_value_fails',
    description: 'Dans le classeur unique, une valeur qui échoue en cours de feuille ne laisse ni feuille à moitié écrite ni nom pris : les autres valeurs sont là, et la suivante du même nom reprend le nom sans « (2) »',
    run: async (h) => {
      await seed(h);
      await loadGrid(gridHtml([140, 100], [30, 30], [[td('Nom', ' colspan="2"')], [badge('Nom'), badge('Montant')]].map(r => r)));
      const html = Editor.getHTML();
      const book = await XlsxExport.createSingleWorkbook();
      // La deuxième feuille créée échoue à sa première fusion : la feuille existe déjà dans le classeur quand l'exception tombe.
      const origAdd = ExcelJS.Workbook.prototype.addWorksheet;
      let created = 0;
      ExcelJS.Workbook.prototype.addWorksheet = function (...args) {
        const sheet = origAdd.apply(this, args);
        if (++created === 2) sheet.mergeCells = () => { throw new Error('échec voulu'); };
        return sheet;
      };
      const bad = [];
      let names = null;
      try {
        const outcomes = [];
        for (const v of [VALUES[0], VALUES[1], VALUES[2], VALUES[1]]) {
          try { await book.appendRecord(html, TABLE, v, FILE_TEMPLATE); outcomes.push('ok'); } catch (e) { outcomes.push('échec'); }
        }
        if (outcomes.join() !== 'ok,échec,ok,ok') bad.push('résultats=' + outcomes.join());
        names = (await openXlsx(await book.toBlob())).sheets.map(sh => sh.name);
        if (JSON.stringify(names) !== JSON.stringify(['Fiche Alpha Durand', 'Fiche Charlie Petit', 'Fiche Bravo Martin'])) bad.push('feuilles=' + JSON.stringify(names));
      } finally {
        ExcelJS.Workbook.prototype.addWorksheet = origAdd;
      }
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  // --- 12) Dans une grille, « lignes » devient « valeurs de la table » (les autres modèles gardent leurs mots) --------------------------------------------------------------
  const BATCH_LABEL_IDS = ['v2-btn-export-pdf-batch', 'v2-btn-export-pdf-merged', 'v2-btn-export-xlsx-batch', 'v2-btn-export-xlsx-single'];
  const labelsNow = () => Object.fromEntries(BATCH_LABEL_IDS.map(id => [id, document.getElementById(id).textContent.trim()]));
  // Le cas « en » se joue dans une page qui démarre en anglais : les lignes du menu sont écrites dans la langue de la page quand le modèle (grille ou document) s'ouvre.
  ['fr', 'en'].forEach(lang => cases.push(Object.assign({
    id: 'xlsx_grid_wording_says_values_of_the_table_not_rows_' + lang,
    description: 'Dans une grille (' + lang + '), les quatre lignes « valeurs de la table » du menu, la confirmation du ZIP de PDF et le message d\'une table vide parlent de « valeurs de la table », jamais de lignes ; dans un document les lignes PDF gardent « lignes »',
    run: async (h) => {
      await seedValues(h, VALUES);
      const bad = [];
      try {
        if (I18n.getLang() !== lang) bad.push('la page ne démarre pas en ' + lang);
        const words = lang === 'fr' ? /valeurs? de la table/ : /table values?/;
        const rowWord = lang === 'fr' ? /lignes?/i : /\brows?\b/i;
        const inGrid = labelsNow();
        BATCH_LABEL_IDS.forEach(id => { if (!words.test(inGrid[id]) || rowWord.test(inGrid[id])) bad.push('grille : ' + id + '=' + inGrid[id]); });
        // Confirmation du ZIP de PDF, refusée : rien n'est généré, seul le texte compte.
        const zipRes = await clickExportRow(h, 'v2-btn-export-pdf-batch', false);
        const confirm = zipRes.confirms[0];
        if (!confirm || rowWord.test(confirm.title + ' ' + confirm.message) || !/PDF/.test(confirm.message) || !/3/.test(confirm.message)) bad.push('confirmation du ZIP de PDF=' + JSON.stringify(confirm));
        if (zipRes.downloads.length) bad.push('téléchargement malgré le refus');
        const mergedRes = await clickExportRow(h, 'v2-btn-export-pdf-merged', false);
        const mergedConfirm = mergedRes.confirms[0];
        if (!mergedConfirm || rowWord.test(mergedConfirm.title + ' ' + mergedConfirm.message)) bad.push('confirmation du PDF unique=' + JSON.stringify(mergedConfirm));
        // Table vide.
        window.__gristStub.setRows(TABLE, []);
        const emptyRes = await clickExportRow(h, 'v2-btn-export-pdf-batch', false);
        if (rowWord.test(emptyRes.status) || !/values?|valeurs?/i.test(emptyRes.status) || emptyRes.confirms.length) bad.push('table vide=' + JSON.stringify(emptyRes.status));
        window.__gristStub.setRows(TABLE, VALUES);
        // Lecture de la table impossible.
        const realFetch = GristAPI.fetchTableRows;
        GristAPI.fetchTableRows = async () => { throw new Error('lecture refusée'); };
        const unreadable = await (async () => { try { return await clickExportRow(h, 'v2-btn-export-xlsx-batch', false); } finally { GristAPI.fetchTableRows = realFetch; } })();
        if (rowWord.test(unreadable.status) || !/values?|valeurs?/i.test(unreadable.status)) bad.push('table illisible=' + JSON.stringify(unreadable.status));
        // Dans un document : les mots d'avant, et le changement de langue réécrit chaque ligne dans le bon vocabulaire.
        await leaveGrid(h);
        const inDoc = labelsNow();
        const classic = lang === 'fr'
          ? { 'v2-btn-export-pdf-batch': 'Exporter les lignes (ZIP)…', 'v2-btn-export-pdf-merged': 'Exporter les lignes en un seul PDF…' }
          : { 'v2-btn-export-pdf-batch': 'Export rows (ZIP)…', 'v2-btn-export-pdf-merged': 'Export rows as a single PDF…' };
        Object.keys(classic).forEach(id => { if (inDoc[id] !== classic[id]) bad.push('document : ' + id + '=' + inDoc[id]); });
        const emptyDoc = await (async () => { window.__gristStub.setRows(TABLE, []); const r = await clickExportRow(h, 'v2-btn-export-pdf-batch', false); window.__gristStub.setRows(TABLE, VALUES); return r; })();
        if (!rowWord.test(emptyDoc.status)) bad.push('document, table vide=' + JSON.stringify(emptyDoc.status));
        await enterGrid(h);
        const backInGrid = labelsNow();
        BATCH_LABEL_IDS.forEach(id => { if (!words.test(backInGrid[id])) bad.push('retour dans la grille : ' + id + '=' + backInGrid[id]); });
      } finally {
        window.__gristStub.setRows(TABLE, VALUES);
        await leaveGrid(h);
        GridEditor.setActive(false);
      }
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  }, lang === 'en' ? { lang: 'en' } : {})));

  cases.push({
    id: 'xlsx_grid_merged_pdf_says_values_when_done',
    description: 'Dans une grille, « Exporter les valeurs de la table en un seul PDF… » génère bien un PDF unique et le dit en « valeurs réunies », pas en lignes',
    run: async (h) => {
      await seedValues(h, VALUES);
      const bad = [];
      try {
        const res = await clickExportRow(h, 'v2-btn-export-pdf-merged');
        if (res.downloads.length !== 1 || res.downloads[0].name !== TABLE + '-export.pdf') bad.push('téléchargements=' + JSON.stringify(res.downloads.map(d => d.name)));
        if (res.status !== I18n.t('status.mergedExportDoneGrid', { ok: 3 }) || /ligne/i.test(res.status)) bad.push('fin=' + res.status);
        if (!res.confirms[0] || /ligne/i.test(res.confirms[0].message)) bad.push('confirmation=' + JSON.stringify(res.confirms));
      } finally {
        await leaveGrid(h);
        GridEditor.setActive(false);
      }
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  // --- 13) Bloc de texte conditionnel (menu des variables, onglet Chips) dans une case -------------------------------------------------------------------------------
  cases.push({
    id: 'xlsx_a_conditional_text_block_in_a_cell_is_resolved_like_in_reading',
    description: 'Un bloc de texte conditionnel dans une case de grille est résolu comme à la Lecture, avant la lecture de la case : condition remplie, le cadre disparaît et son contenu reste (une bulle seule dans le bloc reste un vrai nombre) ; sinon le bloc disparaît et la case reste vide, avec son filet ; sans condition, le bloc est toujours là ; aucun cadre ni étiquette ne passe dans le classeur',
    run: async (h) => {
      await seed(h);
      const yes = withCondition({ mode: 'all', rules: [{ column: 'Nom', operator: '=', value: 'Alpha Durand' }] });
      const no = withCondition({ mode: 'all', rules: [{ column: 'Nom', operator: '=', value: 'personne' }] });
      // Une case dont le contenu est le bloc lui-même (un <td> déjà écrit : gridHtml n'enveloppe pas un <td> dans un paragraphe, ce qui sortirait le <div> du <p>).
      const frame = (inner, condition) => `<div class="conditional-text"${condition}>${inner}</div>`;
      const block = (inner, condition) => `<td>${frame(inner, condition)}</td>`;
      const x = await exportGrid([100, 180], [30, 40, 30, 30, 30], [
        ['Nombre', block(`<p>${badge('Montant')}</p>`, yes)],
        ['Texte', block(`<p>Gros</p><p>${badge('Nom')}</p>`, yes)],
        ['Faux', block('<p>Jamais</p>', no)],
        ['Libre', block('<p>Sans condition</p>', '')],
        ['Emboîté', block(`<p>Dehors</p>${frame('<p>Dedans</p>', yes)}${frame('<p>Caché</p>', no)}`, yes)],
      ]);
      const cell = ref => x.sheet.cell(ref);
      const bad = [];
      if (cell('B1').kind !== 'number' || cell('B1').value !== 1234.5) bad.push('bulle seule dans un bloc : ' + JSON.stringify(cell('B1').value));
      if (cell('B2').value !== 'Gros\nAlpha Durand') bad.push('deux paragraphes : ' + JSON.stringify(cell('B2').value));
      if (cell('B3').kind !== 'empty') bad.push('bloc faux : ' + JSON.stringify(cell('B3').value));
      if (cell('B4').value !== 'Sans condition') bad.push('sans condition : ' + JSON.stringify(cell('B4').value));
      if (cell('B5').value !== 'Dehors\nDedans') bad.push('blocs emboîtés : ' + JSON.stringify(cell('B5').value));
      const border = cell('B3').style.border;
      if (!border || !border.left || !border.top) bad.push('la case vide n\'a plus son filet : ' + JSON.stringify(border));
      if (/Jamais|Caché|conditionnel|Si /.test(x.sheet.text())) bad.push('du contenu d\'un bloc retiré ou une étiquette est passé dans le classeur : ' + x.sheet.text());
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  // Un texte collé de Word ou d'une page web garde ses couleurs NOMMÉES (« red », « black » : le navigateur ne les réécrit pas en rgb()). L'Excel ne lisait que rgb() et #hexa : la couleur de ces textes, de ces
  // surlignages et de ces fonds disparaissait sans un mot (carte d'Antoine du 01/10, « Corriger », après l'« Erreur génération DOCX. » de sa Fiche mission).
  cases.push({
    id: 'xlsx_named_css_colors_keep_their_color',
    description: 'Une couleur de texte, un surlignage ou un fond de case écrits avec un NOM (red, black, yellow, lime ; majuscules comprises) sortent comme leur écriture en rgb() ou en #hexa ; transparent ou illisible : aucune couleur, jamais d\'erreur',
    run: async (h) => {
      await seed(h);
      const x = await exportGrid([150, 110, 110, 110], [30, 30], [
        [td('<span style="color: red">rouge</span> et <span style="color: BLUE">bleu</span>'), td('<span style="color: black">tout noir</span>'), td('fond nommé', ' style="background-color: yellow"'), td('<span style="background-color: lime">tout surligné</span>')],
        [td('<span style="color: transparent">transparent</span>'), td('<span style="color: nope">illisible</span>'), td('fond transparent', ' style="background-color: transparent"'), td('fond illisible', ' style="background-color: nope"')],
      ]);
      const c = ref => x.sheet.cell(ref);
      const bad = [];
      const runs = c('A1').rich || [];
      const run = t => runs.find(r => r.text.trim() === t) || { font: {} };
      if (run('rouge').font.color !== 'FFFF0000') bad.push('« rouge » : couleur=' + run('rouge').font.color);
      if (run('bleu').font.color !== 'FF0000FF') bad.push('« BLUE » : couleur=' + run('bleu').font.color);
      if (c('B1').style.font.color !== 'FF000000') bad.push('« black » sur toute la case : couleur=' + c('B1').style.font.color);
      if (!c('C1').style.fill || c('C1').style.fill.argb !== 'FFFFFF00') bad.push('fond « yellow » : ' + JSON.stringify(c('C1').style.fill));
      if (!c('D1').style.fill || c('D1').style.fill.argb !== 'FF00FF00') bad.push('surlignage « lime » de toute la case : ' + JSON.stringify(c('D1').style.fill));
      ['A2', 'B2'].forEach(ref => { if (c(ref).style.font.color) bad.push(ref + ' (transparent ou illisible) : couleur de texte=' + c(ref).style.font.color); });
      ['C2', 'D2'].forEach(ref => { if (c(ref).style.fill) bad.push(ref + ' (transparent ou illisible) : fond=' + JSON.stringify(c(ref).style.fill)); });
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  // --- 13) Bordures choisies dans la grille (lot B2) -------------------------------------------------------------------------------------------------------------------
  // `sides('B1')` = « haut,droite,bas,gauche » : la couleur (sans « FF ») d'un trait fin, « - » pour un côté sans trait.
  const RED = '#c0392b';
  const GREY = '777777';
  const withSide = (name, value) => ` data-border-${name}="${value}"`;
  const sidesOf = (sheet, ref) => {
    const border = sheet.cell(ref).style.border || {};
    return ['top', 'right', 'bottom', 'left'].map(name => (border[name] ? (border[name].style === 'thin' ? String(border[name].color).slice(2) : border[name].style + ':' + border[name].color) : '-')).join(',');
  };

  cases.push({
    id: 'xlsx_borders_chosen_in_the_grid_are_the_borders_of_the_sheet',
    description: 'Le trait choisi (couleur) devient le bord fin de cette couleur des DEUX cases qui se le partagent, « pas de trait » ne laisse aucun bord des deux côtés, les autres cases gardent le filet gris de départ',
    run: async (h) => {
      await seed(h);
      const x = await exportGrid([80, 80, 80], [30, 30, 30], [
        [td('A1', withSide('right', RED) + withSide('bottom', RED)), td('B1', withSide('left', RED) + withSide('right', 'none')), td('C1', withSide('left', 'none'))],
        [td('A2', withSide('top', RED)), 'B2', 'C2'],
        ['A3', 'B3', 'C3'],
      ]);
      const s = x.sheet;
      const want = {
        A1: `${GREY},C0392B,C0392B,${GREY}`,
        B1: `${GREY},-,${GREY},C0392B`,
        C1: `${GREY},${GREY},${GREY},-`,
        A2: `C0392B,${GREY},${GREY},${GREY}`,
        B2: `${GREY},${GREY},${GREY},${GREY}`,
        C3: `${GREY},${GREY},${GREY},${GREY}`,
      };
      const bad = Object.keys(want).filter(ref => sidesOf(s, ref) !== want[ref]).map(ref => `${ref} = ${sidesOf(s, ref)} (attendu ${want[ref]})`);
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : JSON.stringify(Object.keys(want).map(ref => sidesOf(s, ref))) };
    },
  });

  cases.push({
    id: 'xlsx_borders_that_the_two_cells_of_an_edge_disagree_on_are_settled_like_the_editor_does',
    description: 'Un HTML qui n\'a pas été relu par l\'éditeur (deux cases voisines en désaccord sur leur trait commun) donne le même bord que dans l\'éditeur : « pas de trait » devant une couleur, une couleur devant le trait de départ',
    run: async (h) => {
      await seed(h);
      // Le HTML part tel quel à l'export, sans passer par loadGrid : seule la règle commune (js/table-borders.js) peut le mettre d'accord.
      const html = gridHtml([80, 80], [30, 30], [
        [td('A1', withSide('right', RED)), 'B1'],
        [td('A2', withSide('right', 'none')), td('B2', withSide('left', RED))],
      ]);
      const { blob } = await XlsxExport.getXlsxBlobForRecord(html, TABLE, RECORD, '');
      const s = (await openXlsx(blob)).sheet;
      const want = {
        A1: `${GREY},C0392B,${GREY},${GREY}`,
        B1: `${GREY},${GREY},${GREY},C0392B`,
        A2: `${GREY},-,${GREY},${GREY}`,
        B2: `${GREY},${GREY},${GREY},-`,
      };
      const bad = Object.keys(want).filter(ref => sidesOf(s, ref) !== want[ref]).map(ref => `${ref} = ${sidesOf(s, ref)} (attendu ${want[ref]})`);
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'xlsx_a_merged_block_has_one_outline_on_every_cell_of_its_range',
    description: 'Un bloc fusionné garde UN trait par côté (couleur ou pas de trait), porté par toutes les cases de sa plage ; les cases autour reprennent le trait qu\'elles partagent avec lui',
    run: async (h) => {
      await seed(h);
      const x = await exportGrid([80, 80, 80], [30, 30, 30], [
        [td('Bloc', ' colspan="2" rowspan="2"' + withSide('top', RED) + withSide('right', RED) + withSide('bottom', RED) + withSide('left', 'none')), 'C1'],
        ['C2'],
        ['A3', 'B3', 'C3'],
      ]);
      const s = x.sheet;
      const block = `C0392B,C0392B,C0392B,-`;
      const want = {
        A1: block, B1: block, A2: block, B2: block,
        C1: `${GREY},${GREY},${GREY},C0392B`,
        C2: `${GREY},${GREY},${GREY},C0392B`,
        A3: `C0392B,${GREY},${GREY},${GREY}`,
        B3: `C0392B,${GREY},${GREY},${GREY}`,
      };
      const bad = Object.keys(want).filter(ref => sidesOf(s, ref) !== want[ref]).map(ref => `${ref} = ${sidesOf(s, ref)} (attendu ${want[ref]})`);
      if (JSON.stringify(s.merges) !== JSON.stringify(['A1:B2'])) bad.push('fusions=' + s.merges);
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'xlsx_gridlines_hidden_leaves_only_the_borders_the_person_placed',
    description: 'Excel d\'une grille au quadrillage masqué (`data-grid-lines="off"` sur le tableau) : une case sans bord posé n\'a plus aucun filet ; un bord en couleur, un bord posé en « Par défaut » (« auto », le gris de départ) restent des deux côtés d\'un trait partagé ; le même tableau au quadrillage montré garde ses filets gris partout ; une case fusionnée bordée en « auto » ne garde que son pourtour, sur toutes les cases de sa plage',
    run: async (h) => {
      await seed(h);
      const rows = [
        [td('A1', withSide('right', RED) + withSide('bottom', 'auto')), td('B1', withSide('left', RED)), 'C1'],
        [td('A2', withSide('top', 'auto')), 'B2', 'C2'],
        ['A3', 'B3', 'C3'],
      ];
      const hidden = (await exportGrid([80, 80, 80], [30, 30, 30], rows, { tableAttrs: 'data-grid-lines="off"' })).sheet;
      const shown = (await exportGrid([80, 80, 80], [30, 30, 30], rows)).sheet;
      const outline = td('Bloc', ' colspan="2" rowspan="2"' + ['top', 'right', 'bottom', 'left'].map(side => withSide(side, 'auto')).join(''));
      const merged = (await exportGrid([80, 80, 80], [30, 30, 30], [[outline, 'C1'], ['C2'], ['A3', 'B3', 'C3']], { tableAttrs: 'data-grid-lines="off"' })).sheet;
      const ring = `${GREY},${GREY},${GREY},${GREY}`;
      const want = {
        hidden: {
          A1: `-,C0392B,${GREY},-`, B1: '-,-,-,C0392B', C1: '-,-,-,-',
          A2: `${GREY},-,-,-`, B2: '-,-,-,-', C2: '-,-,-,-', A3: '-,-,-,-', B3: '-,-,-,-', C3: '-,-,-,-',
        },
        shown: { A1: `${GREY},C0392B,${GREY},${GREY}`, B1: `${GREY},${GREY},${GREY},C0392B`, C3: ring, B2: ring },
        merged: { A1: ring, B1: ring, A2: ring, B2: ring, C1: `-,-,-,${GREY}`, C2: `-,-,-,${GREY}`, A3: `${GREY},-,-,-`, B3: `${GREY},-,-,-`, C3: '-,-,-,-' },
      };
      const got = {
        hidden: Object.fromEntries(Object.keys(want.hidden).map(ref => [ref, sidesOf(hidden, ref)])),
        shown: Object.fromEntries(Object.keys(want.shown).map(ref => [ref, sidesOf(shown, ref)])),
        merged: Object.fromEntries(Object.keys(want.merged).map(ref => [ref, sidesOf(merged, ref)])),
      };
      const bad = [];
      Object.keys(want).forEach(kind => Object.keys(want[kind]).forEach((ref) => { if (got[kind][ref] !== want[kind][ref]) bad.push(`${kind} ${ref} = ${got[kind][ref]} (attendu ${want[kind][ref]})`); }));
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  // --- 14) Lot C : un saut de page ouvre une feuille ; la page de la feuille suit le sens et le format du modèle ----------------------------------------------------------------
  const BREAK_ROWS = [
    ['Titre', 'a', 'b'],
    ['Client', 'c', 'd'],
    ['x1', 'x2', 'x3'],
    ['Observations', 'o2', 'o3'],
    [td('fusionnée', ' rowspan="2"'), 'y2', 'y3'],
    ['z2', 'z3'],
  ];
  const BREAK_HEIGHTS = [40, 30, 36, 50, 36, 32]; // toutes au-dessus de la hauteur d'une ligne de texte (29 px)

  cases.push({
    id: 'xlsx_a_page_break_starts_a_new_sheet_with_the_same_columns_and_its_own_row_numbers',
    description: 'Une grille dont une ligne porte un saut de page donne deux feuilles, « nom » puis « nom (2) » : les mêmes colonnes (largeur), les lignes recomptées depuis 1 avec leur hauteur, les cases fusionnées à leur place dans la nouvelle feuille, la même mise en page (A4, une page de large) et le trait de départ sur chaque case ; sans saut, une seule feuille',
    run: async (h) => {
      await seed(h);
      const widths = [120, 90, 160];
      const x = await exportGrid(widths, BREAK_HEIGHTS, BREAK_ROWS, { breaks: [3] });
      const [first, second] = x.sheets;
      const bad = [];
      if (x.sheets.length !== 2) bad.push('feuilles=' + x.sheets.length);
      else {
        if (first.name !== 'publipostage' || second.name !== 'publipostage (2)') bad.push('noms=' + [first.name, second.name]);
        const expectedWidths = widths.map(px => (px - 5) / 7);
        [first, second].forEach((sheet, i) => { if (![1, 2, 3].every(n => near(sheet.colWidth(n), expectedWidths[n - 1], 0.01))) bad.push('largeurs feuille ' + (i + 1) + '=' + [1, 2, 3].map(n => sheet.colWidth(n))); });
        if (first.cell('A1').value !== 'Titre' || first.cell('A3').value !== 'x1' || first.cell('A4').kind !== 'empty') bad.push('feuille 1 : A1=' + first.cell('A1').value + ' A3=' + first.cell('A3').value + ' A4=' + first.cell('A4').value);
        if (second.cell('A1').value !== 'Observations' || second.cell('C1').value !== 'o3') bad.push('feuille 2 : A1=' + second.cell('A1').value + ' C1=' + second.cell('C1').value);
        if (second.cell('A2').value !== 'fusionnée' || second.cell('B2').value !== 'y2' || second.cell('B3').value !== 'z2' || second.cell('C3').value !== 'z3') bad.push('feuille 2 : ' + second.text());
        if (JSON.stringify(first.merges) !== '[]' || JSON.stringify(second.merges) !== JSON.stringify(['A2:A3'])) bad.push('fusions=' + JSON.stringify([first.merges, second.merges]));
        const firstHeights = [1, 2, 3].map(r => first.rowHeight(r));
        const secondHeights = [1, 2, 3].map(r => second.rowHeight(r));
        const want = BREAK_HEIGHTS.map(px => px * 0.75);
        if (!firstHeights.every((v, i) => near(v, want[i], 0.3)) || !secondHeights.every((v, i) => near(v, want[i + 3], 0.3))) bad.push('hauteurs=' + JSON.stringify([firstHeights, secondHeights]));
        [first, second].forEach((sheet, i) => {
          const p = sheet.pageSetup;
          if (!p || p.paperSize !== '9' || p.orientation !== 'portrait' || p.fitToWidth !== '1' || !sheet.fitToPage || sheet.gridLines) bad.push('page feuille ' + (i + 1) + '=' + JSON.stringify([p, sheet.fitToPage, sheet.gridLines]));
        });
        const grey = ref => sidesOf(second, ref) === `${GREY},${GREY},${GREY},${GREY}`;
        if (!grey('A1') || !grey('C1') || !grey('B3')) bad.push('traits de la feuille 2=' + [sidesOf(second, 'A1'), sidesOf(second, 'C1'), sidesOf(second, 'B3')]);
      }
      const flat = await exportGrid(widths, BREAK_HEIGHTS, BREAK_ROWS);
      if (flat.sheets.length !== 1) bad.push('sans saut : feuilles=' + flat.sheets.length);
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : JSON.stringify({ names: x.sheets.map(sh => sh.name), merges: [first.merges, second.merges] }) };
    },
  });

  cases.push({
    id: 'xlsx_page_break_at_a_row_that_a_merged_cell_crosses_or_at_the_first_row_opens_no_sheet',
    description: 'Un HTML qui n\'est pas passé par l\'éditeur : un saut avant la première ligne n\'ouvre pas de feuille vide, un saut au milieu d\'une case fusionnée sur plusieurs lignes n\'est pas suivi (la case reste entière dans sa feuille) ; un saut valable, lui, coupe',
    run: async (h) => {
      await seed(h);
      const html = (rows, breaks) => gridHtml([100, 100], [30, 30, 30, 30], rows, breaks);
      const sheetsOf = async (markup) => (await openXlsx((await XlsxExport.getXlsxBlobForRecord(markup, TABLE, RECORD, '')).blob)).sheets;
      const onFirst = await sheetsOf(html([['a', 'b'], ['c', 'd']], [0]));
      const across = await sheetsOf(html([['a', 'b'], [td('fusionnée', ' rowspan="2"'), 'c'], ['d'], ['e', 'f']], [2]));
      const valid = await sheetsOf(html([['a', 'b'], [td('fusionnée', ' rowspan="2"'), 'c'], ['d'], ['e', 'f']], [3]));
      const bad = [];
      if (onFirst.length !== 1) bad.push('saut avant la première ligne : feuilles=' + onFirst.length);
      if (across.length !== 1 || JSON.stringify(across[0].merges) !== JSON.stringify(['A2:A3'])) bad.push('saut dans la case fusionnée : feuilles=' + across.length + ' fusions=' + (across[0] && across[0].merges));
      if (valid.length !== 2 || JSON.stringify(valid[0].merges) !== JSON.stringify(['A2:A3']) || valid[1].cell('A1').value !== 'e') bad.push('saut valable : feuilles=' + valid.length + ' ' + valid.map(sh => sh.merges));
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'xlsx_single_workbook_names_the_page_break_sheets_after_each_value',
    description: 'Dans le classeur unique, chaque valeur de la table a sa feuille puis une feuille de plus par saut de page : « Fiche Alpha Durand », « Fiche Alpha Durand (2) », « Fiche Bravo Martin »... dans l\'ordre des valeurs, chaque feuille avec les valeurs de SA ligne de la table ; sans « (2) » de trop ni nom répété',
    run: async (h) => {
      await seed(h);
      await loadGrid(gridHtml([140, 100], [30, 30, 30], [[td('Nom', ' colspan="2"')], [badge('Nom'), 'x'], [badge('Montant'), 'y']], [2]));
      const html = Editor.getHTML();
      const book = await XlsxExport.createSingleWorkbook();
      for (const v of VALUES) await book.appendRecord(html, TABLE, v, FILE_TEMPLATE);
      const sheets = (await openXlsx(await book.toBlob())).sheets;
      const names = sheets.map(sh => sh.name);
      const want = ['Fiche Alpha Durand', 'Fiche Alpha Durand (2)', 'Fiche Bravo Martin', 'Fiche Bravo Martin (2)', 'Fiche Charlie Petit', 'Fiche Charlie Petit (2)'];
      const bad = [];
      if (JSON.stringify(names) !== JSON.stringify(want)) bad.push('feuilles=' + JSON.stringify(names));
      else VALUES.forEach((v, i) => {
        if (sheets[2 * i].cell('A2').value !== v.Nom || sheets[2 * i + 1].cell('A1').value !== v.Montant) bad.push('valeurs de ' + v.Nom + ' : ' + sheets[2 * i].cell('A2').value + ' / ' + sheets[2 * i + 1].cell('A1').value);
      });
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : JSON.stringify(names) };
    },
  });

  cases.push({
    id: 'xlsx_single_workbook_takes_back_every_sheet_of_a_value_that_fails_midway',
    description: 'Dans le classeur unique, une valeur dont la deuxième feuille (celle du saut de page) échoue ne laisse AUCUNE de ses feuilles ni aucun de ses noms : les autres valeurs sont là, et la même valeur reprise après reprend « nom » puis « nom (2) »',
    run: async (h) => {
      await seed(h);
      await loadGrid(gridHtml([140, 100], [30, 30, 30], [['a', 'b'], [td('fusion', ' rowspan="2"'), 'c'], ['d']], [1]));
      const html = Editor.getHTML();
      const book = await XlsxExport.createSingleWorkbook();
      const origAdd = ExcelJS.Workbook.prototype.addWorksheet;
      let created = 0;
      ExcelJS.Workbook.prototype.addWorksheet = function (...args) {
        const sheet = origAdd.apply(this, args);
        if (++created === 2) sheet.getCell = () => { throw new Error('échec voulu'); }; // la feuille du saut de la 1re valeur échoue en cours d'écriture
        return sheet;
      };
      const bad = [];
      try {
        const outcomes = [];
        for (const v of [VALUES[0], VALUES[1], VALUES[0]]) {
          try { await book.appendRecord(html, TABLE, v, FILE_TEMPLATE); outcomes.push('ok'); } catch (e) { outcomes.push('échec'); }
        }
        if (outcomes.join() !== 'échec,ok,ok') bad.push('résultats=' + outcomes.join());
        const names = (await openXlsx(await book.toBlob())).sheets.map(sh => sh.name);
        const want = ['Fiche Bravo Martin', 'Fiche Bravo Martin (2)', 'Fiche Alpha Durand', 'Fiche Alpha Durand (2)'];
        if (JSON.stringify(names) !== JSON.stringify(want)) bad.push('feuilles=' + JSON.stringify(names));
      } finally {
        ExcelJS.Workbook.prototype.addWorksheet = origAdd;
      }
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'xlsx_page_follows_the_orientation_and_the_format_of_the_model_on_every_sheet',
    description: 'Le sens et le format de la page du modèle (A3, A4, A5, A6 ; portrait, paysage) sont ceux de CHAQUE feuille de la grille : le papier d\'Excel (8, 9, 11 et 70), le sens, et une page de large ; le format du modèle revient à l\'A4 ensuite',
    run: async (h) => {
      await seed(h);
      const beforeOrientation = PageLayout.getOrientation();
      const beforeFormat = PageLayout.getFormat();
      const got = {};
      try {
        for (const format of ['A3', 'A4', 'A5', 'A6']) {
          PageLayout.setFormat(format);
          PageLayout.setOrientation(format === 'A5' ? 'landscape' : 'portrait');
          const x = await exportGrid([100, 100], [30, 30], [['a', 'b'], ['c', 'd']], { breaks: [1] });
          got[format] = x.sheets.map(sh => (sh.pageSetup ? sh.pageSetup.paperSize + ':' + sh.pageSetup.orientation + ':' + sh.pageSetup.fitToWidth : null));
        }
      } finally { PageLayout.setFormat(beforeFormat); PageLayout.setOrientation(beforeOrientation); }
      const want = { A3: ['8:portrait:1', '8:portrait:1'], A4: ['9:portrait:1', '9:portrait:1'], A5: ['11:landscape:1', '11:landscape:1'], A6: ['70:portrait:1', '70:portrait:1'] };
      return { pass: JSON.stringify(got) === JSON.stringify(want), notes: JSON.stringify(got) };
    },
  });

  // --- « Modèle selon la ligne » (js/row-template.js) : les lots Excel donnent à chaque ligne la grille de SON modèle - ses cases, le nom de son fichier et la page de SA feuille (sens, papier, marges) -, pas celle de
  // la grille ouverte (essais d'Antoine du 04/10, défaut B4). Deux grilles enregistrées (une fiche en A4 portrait, une grande en A3 paysage) et, à l'écran, un brouillon en A4 portrait que la ligne « Autre » garde. ---
  const RT_KEY = 'modeleSelonLigne';
  const RT_ROWS = [
    { id: 1, Nom: 'Alpha Durand', Genre: 'Fiche' },
    { id: 2, Nom: 'Bravo Martin', Genre: 'Large' },
    { id: 3, Nom: 'Charlie Petit', Genre: 'Autre' },
  ];
  async function seedRowGrids(h) {
    const stub = window.__gristStub;
    await h.resetEditor();
    stub.setVariables(TABLE, { Nom: 'Text', Genre: 'Text' });
    stub.setRows(TABLE, RT_ROWS);
    await GristAPI.refreshSchema();
    stub.fireRecord(Object.assign({}, RT_ROWS[2]), TABLE);
    await sleep(100);
    const grid = word => gridHtml([140, 100], [30, 30], [[word, 'Montant'], [badge('Nom'), '']]);
    const saved = {};
    const save = async (key, nom, word, filename, page) => { saved[key] = (await Templates.save(null, nom, grid(word), filename, null, page, GridEditor.TYPE, null)).id; };
    await save('fiche', 'RT Fiche', 'FICHE', 'Fiche #' + TABLE + '.Nom', { top: 20, right: 20, bottom: 20, left: 20, orientation: 'portrait', format: 'A4' });
    await save('large', 'RT Large', 'LARGE', 'Large #' + TABLE + '.Nom', { top: 15, right: 15, bottom: 15, left: 15, orientation: 'landscape', format: 'A3' });
    await Templates.loadAll();
    Templates.setCurrentId(null);
    const rule = (value, modeleId) => ({ column: 'Genre', operator: '=', value, modeleId: String(modeleId) });
    stub.setWidgetOptions({ [RT_KEY]: { enabled: true, rules: [rule('Fiche', saved.fiche), rule('Large', saved.large)], otherwise: 'keep' } });
    await sleep(150);
    await enterGrid(h);
    await loadGrid(grid('BROUILLON'));
    return saved;
  }
  async function releaseRowGrids(h, saved) {
    window.__gristStub.setWidgetOptions(null);
    await sleep(150);
    for (const id of Object.values(saved || {})) await Templates.remove(id);
    await Templates.loadAll();
    Templates.setCurrentId(null);
    await leaveGrid(h);
    GridEditor.setActive(false);
  }
  // Ce que doit montrer la feuille de chaque ligne : le mot de sa grille, le nom de la ligne, la page (papier d'Excel : 9 = A4, 8 = A3), les marges (pouces).
  const RT_SHEETS = {
    fiche: { word: 'FICHE', nom: 'Alpha Durand', orientation: 'portrait', paper: '9', margin: 0.79 },
    large: { word: 'LARGE', nom: 'Bravo Martin', orientation: 'landscape', paper: '8', margin: 0.59 },
    brouillon: { word: 'BROUILLON', nom: 'Charlie Petit', orientation: 'portrait', paper: '9', margin: 0.39 }, // les marges d'un document neuf : 28 pt
  };
  function sheetProblems(label, sheet, expect) {
    if (!sheet) return [label + ' : absente'];
    const problems = [];
    const text = sheet.text();
    if (!text.includes(expect.word) || !text.includes(expect.nom)) problems.push(label + ' : texte=' + text);
    Object.values(RT_SHEETS).filter(other => other !== expect).forEach(other => { if (text.includes(other.word)) problems.push(label + ' : contient « ' + other.word + ' »'); });
    const p = sheet.pageSetup;
    if (!p || p.orientation !== expect.orientation || p.paperSize !== expect.paper) problems.push(label + ' : page=' + JSON.stringify(p));
    if (!sheet.margins || !near(sheet.margins.left, expect.margin, 0.011)) problems.push(label + ' : marges=' + JSON.stringify(sheet.margins));
    return problems;
  }

  cases.push({
    id: 'xlsx_batch_zip_row_template_each_row_comes_from_the_grid_and_the_page_of_its_template',
    description: 'Lot Excel (ZIP) avec « Modèle selon la ligne » : chaque classeur reprend la grille du modèle de SA ligne, nommé comme son modèle le veut, avec la page de sa feuille (la grande grille en A3 paysage) ; la ligne que le réglage laisse au modèle ouvert garde le brouillon de l\'écran',
    run: async (h) => {
      const saved = await seedRowGrids(h);
      try {
        const res = await clickExportRow(h, ROWS.xlsxBatch);
        const dl = res.downloads[0];
        if (res.downloads.length !== 1 || !dl) return { pass: false, notes: 'téléchargements=' + res.downloads.length + ' états=' + JSON.stringify(res.statuses) };
        const zip = await JSZip.loadAsync(await dl.blob.arrayBuffer());
        const files = Object.keys(zip.files).filter(n => !zip.files[n].dir).sort();
        const byFile = { 'Fiche Alpha Durand.xlsx': RT_SHEETS.fiche, 'Large Bravo Martin.xlsx': RT_SHEETS.large, 'publipostage.xlsx': RT_SHEETS.brouillon };
        const bad = [];
        if (JSON.stringify(files) !== JSON.stringify(Object.keys(byFile).sort())) bad.push('fichiers=' + JSON.stringify(files));
        for (const name of Object.keys(byFile)) bad.push(...sheetProblems(name, zip.file(name) ? (await openXlsx(await zip.file(name).async('blob'))).sheet : null, byFile[name]));
        if (res.status !== I18n.t('status.batchExportDoneXlsx', { ok: RT_ROWS.length })) bad.push('fin=' + res.status);
        return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
      } finally { await releaseRowGrids(h, saved); }
    },
  });

  cases.push({
    id: 'xlsx_single_workbook_row_template_each_sheet_comes_from_the_grid_and_the_page_of_its_template',
    description: 'Classeur unique avec « Modèle selon la ligne » : une feuille par ligne, de la grille du modèle de SA ligne, nommée comme son fichier et avec sa propre page (sens, papier, marges) ; la ligne que le réglage laisse au modèle ouvert garde le brouillon',
    run: async (h) => {
      const saved = await seedRowGrids(h);
      try {
        const res = await clickExportRow(h, ROWS.xlsxSingle);
        const dl = res.downloads[0];
        if (res.downloads.length !== 1 || !dl) return { pass: false, notes: 'téléchargements=' + res.downloads.length + ' états=' + JSON.stringify(res.statuses) };
        const x = await openXlsx(dl.blob);
        const expected = [['Fiche Alpha Durand', RT_SHEETS.fiche], ['Large Bravo Martin', RT_SHEETS.large], ['publipostage', RT_SHEETS.brouillon]];
        const bad = [];
        if (JSON.stringify(x.sheets.map(sh => sh.name)) !== JSON.stringify(expected.map(([name]) => name))) bad.push('feuilles=' + JSON.stringify(x.sheets.map(sh => sh.name)));
        expected.forEach(([name, expect], i) => bad.push(...sheetProblems(name, x.sheets[i], expect)));
        return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
      } finally { await releaseRowGrids(h, saved); }
    },
  });

  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.xlsx = cases;
})();
