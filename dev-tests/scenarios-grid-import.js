// Suite "gridImport" - importer un classeur Excel dans une grille (js/grid-xlsx-import.js, js/xlsx-number-format.js, planning/feature-mode-grille-excel.md, sujet 18 du 02/10 : « Prévoir un Import
// Excel pour le modèle Grille »). Le contraire de l'export (js/xlsx-export.js) : la première feuille visible d'un .xlsx devient une NOUVELLE grille, case par case. Les classeurs ci-dessous sont
// fabriqués ICI, octet par octet, « comme Excel les écrit » (feuilles, chaînes partagées, styles, thème, fusions, liens : un .xlsx est un zip d'OOXML) : le sandbox n'a pas d'Excel, et ExcelJS
// n'écrit pas un trait que d'un côté ni un style par case comme le fait Excel. Les cas lisent le résultat dans le VRAI éditeur (une grille chargée), pas seulement le modèle, et le geste complet
// passe par la vraie ligne du menu « + » : le sélecteur de fichier du navigateur n'existe pas ici, le scénario répond comme lui (fichier choisi + évènement `change`, ou `cancel`) ; et, pour un
// classeur qui a plusieurs feuilles visibles, la VRAIE liste avec recherche des feuilles (js/search-select.js) : le scénario y fait ce que fait la personne (taper, cliquer une ligne, Entrée, Échap).
(function () {
  const cases = [];
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const ed = () => EditorCore.getEditor();
  const doc = () => ed().state.doc;
  const tableNode = () => doc().child(0);
  const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  // --- Fabriquer un .xlsx ---------------------------------------------------------------------------------------------------------------------------------------------------------
  // spec : { sheets: [{ name, state?, rows: [[cell]], cols?: [{ min, max, width?, hidden? }], rowMeta?: { n: { ht?, hidden? } }, merges?: ['A1:C1'], links?: [{ ref, url }], defaultColWidth?, defaultRowHeight? }],
  //          fonts?, fills?, borders?: [xml], numFmts?: { id: code }, xfs?: [{ numFmtId?, fontId?, fillId?, borderId?, align? }] }
  // cell : null | texte | nombre | booléen | { v, s? (style), f? (formule), t? ('e' : erreur), rich?: [{ t, rPr? }] }
  function colName(n) { let s = ''; let k = n; while (k > 0) { const m = (k - 1) % 26; s = String.fromCharCode(65 + m) + s; k = Math.floor((k - 1) / 26); } return s; }
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  async function buildXlsx(spec) {
    await ExportCommon.ensureJsZipLoaded();
    const zip = new JSZip();
    const strings = [];
    const stringIndex = (cell) => {
      const xml = cell.rich ? cell.rich.map(r => `<r>${r.rPr ? `<rPr>${r.rPr}</rPr>` : ''}<t xml:space="preserve">${esc(r.t)}</t></r>`).join('') : `<t xml:space="preserve">${esc(cell.v)}</t>`;
      let at = strings.indexOf(xml);
      if (at < 0) { strings.push(xml); at = strings.length - 1; }
      return at;
    };
    const sheets = spec.sheets;
    const n = sheets.length;
    const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>`);
    zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
    zip.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}"${s.state && s.state !== 'visible' ? ` state="${s.state}"` : ''} r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`);
    zip.file('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${n + 1}" Type="${REL}/theme" Target="theme/theme1.xml"/><Relationship Id="rId${n + 2}" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId${n + 3}" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`);
    const fonts = spec.fonts || ['<font><sz val="11"/><color theme="1"/><name val="Calibri"/><family val="2"/><scheme val="minor"/></font>'];
    const fills = spec.fills || ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
    const borders = spec.borders || ['<border><left/><right/><top/><bottom/><diagonal/></border>'];
    const numFmts = spec.numFmts || {};
    const xfs = spec.xfs || [{}];
    zip.file('xl/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${Object.keys(numFmts).length ? `<numFmts count="${Object.keys(numFmts).length}">${Object.entries(numFmts).map(([id, code]) => `<numFmt numFmtId="${id}" formatCode="${esc(code)}"/>`).join('')}</numFmts>` : ''}<fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="${borders.length}">${borders.join('')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.map(x => `<xf numFmtId="${x.numFmtId || 0}" fontId="${x.fontId || 0}" fillId="${x.fillId || 0}" borderId="${x.borderId || 0}" xfId="0"${x.numFmtId ? ' applyNumberFormat="1"' : ''}${x.fontId ? ' applyFont="1"' : ''}${x.fillId ? ' applyFill="1"' : ''}${x.borderId ? ' applyBorder="1"' : ''}${x.align ? ' applyAlignment="1"' : ''}>${x.align ? `<alignment ${x.align}/>` : ''}</xf>`).join('')}</cellXfs></styleSheet>`);
    zip.file('xl/theme/theme1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Office"><a:themeElements><a:clrScheme name="Office"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="44546A"/></a:dk2><a:lt2><a:srgbClr val="E7E6E6"/></a:lt2><a:accent1><a:srgbClr val="4472C4"/></a:accent1><a:accent2><a:srgbClr val="ED7D31"/></a:accent2><a:accent3><a:srgbClr val="A5A5A5"/></a:accent3><a:accent4><a:srgbClr val="FFC000"/></a:accent4><a:accent5><a:srgbClr val="5B9BD5"/></a:accent5><a:accent6><a:srgbClr val="70AD47"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme></a:themeElements></a:theme>`);
    sheets.forEach((sheet, i) => {
      const rows = sheet.rows.map((cells, r) => {
        const meta = (sheet.rowMeta || {})[r + 1] || {};
        const cs = cells.map((raw, c) => {
          if (raw === null || raw === undefined) return '';
          const cell = typeof raw === 'object' ? raw : { v: raw };
          const ref = colName(c + 1) + (r + 1);
          const s = cell.s ? ` s="${cell.s}"` : '';
          if (cell.f !== undefined) return `<c r="${ref}"${s}${typeof cell.v === 'string' ? ' t="str"' : typeof cell.v === 'boolean' ? ' t="b"' : ''}><f>${esc(cell.f)}</f><v>${typeof cell.v === 'boolean' ? (cell.v ? 1 : 0) : esc(cell.v)}</v></c>`;
          if (cell.t === 'e') return `<c r="${ref}"${s} t="e"><v>${esc(cell.v)}</v></c>`;
          if (cell.rich || typeof cell.v === 'string') return `<c r="${ref}"${s} t="s"><v>${stringIndex(cell)}</v></c>`;
          if (typeof cell.v === 'boolean') return `<c r="${ref}"${s} t="b"><v>${cell.v ? 1 : 0}</v></c>`;
          if (cell.v === undefined) return `<c r="${ref}"${s}/>`;
          return `<c r="${ref}"${s}><v>${cell.v}</v></c>`;
        }).join('');
        return `<row r="${r + 1}"${meta.ht ? ` ht="${meta.ht}" customHeight="1"` : ''}${meta.hidden ? ' hidden="1"' : ''}>${cs}</row>`;
      }).join('');
      const cols = (sheet.cols || []).length ? `<cols>${sheet.cols.map(c => `<col min="${c.min}" max="${c.max || c.min}"${c.width !== undefined ? ` width="${c.width}" customWidth="1"` : ''}${c.hidden ? ' hidden="1"' : ''}/>`).join('')}</cols>` : '';
      const merges = (sheet.merges || []).length ? `<mergeCells count="${sheet.merges.length}">${sheet.merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '';
      const links = (sheet.links || []).length ? `<hyperlinks>${sheet.links.map((l, k) => `<hyperlink ref="${l.ref}" r:id="rId${k + 1}"/>`).join('')}</hyperlinks>` : '';
      if (links) zip.file(`xl/worksheets/_rels/sheet${i + 1}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheet.links.map((l, k) => `<Relationship Id="rId${k + 1}" Type="${REL}/hyperlink" Target="${esc(l.url)}" TargetMode="External"/>`).join('')}</Relationships>`);
      zip.file(`xl/worksheets/sheet${i + 1}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL}"><sheetFormatPr${sheet.defaultColWidth ? ` defaultColWidth="${sheet.defaultColWidth}"` : ''} defaultRowHeight="${sheet.defaultRowHeight || 15}"/>${cols}<sheetData>${rows}</sheetData>${merges}${links}</worksheet>`);
    });
    zip.file('xl/sharedStrings.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strings.length}" uniqueCount="${strings.length}">${strings.map(x => `<si>${x}</si>`).join('')}</sst>`);
    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  }

  // --- Les classeurs d'essai ------------------------------------------------------------------------------------------------------------------------------------------------------
  const AUTO = '<color auto="1"/>';
  const THIN = side => `<${side} style="thin">${AUTO}</${side}>`;
  // Une facture « comme Excel l'écrit » : titre sur quatre colonnes (orange du thème, gras 14 pt, centré, traits écrits case par case : la case d'angle, celles du haut, celle de droite), titres
  // de colonnes gras soulignés d'un trait, texte rouge italique centré, une case fusionnée sur deux lignes en haut avec un retour à la ligne et une partie en gras souligné bleu (texte riche),
  // montants en euros, une ligne encadrée blanc sur bleu foncé du thème (accent 1, plus foncé de 25 %), une date, un total vert pâle sur trois colonnes dont le résultat d'une formule. Une colonne
  // (E) et une ligne (7) masquées portent chacune un texte qui ne doit pas venir.
  const INVOICE = () => ({
    fonts: [
      '<font><sz val="11"/><color theme="1"/><name val="Calibri"/><family val="2"/><scheme val="minor"/></font>',
      '<font><b/><sz val="14"/><color theme="1"/><name val="Calibri"/><family val="2"/><scheme val="minor"/></font>',
      '<font><b/><sz val="11"/><color theme="1"/><name val="Calibri"/><family val="2"/><scheme val="minor"/></font>',
      '<font><i/><sz val="11"/><color rgb="FFC00000"/><name val="Calibri"/><family val="2"/><scheme val="minor"/></font>',
      '<font><b/><sz val="11"/><color theme="0"/><name val="Calibri"/><family val="2"/><scheme val="minor"/></font>',
    ],
    fills: ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>',
      '<fill><patternFill patternType="solid"><fgColor theme="7"/><bgColor indexed="64"/></patternFill></fill>',
      '<fill><patternFill patternType="solid"><fgColor theme="4" tint="-0.249977111117893"/><bgColor indexed="64"/></patternFill></fill>',
      '<fill><patternFill patternType="solid"><fgColor rgb="FFE2EFDA"/><bgColor indexed="64"/></patternFill></fill>'],
    borders: ['<border><left/><right/><top/><bottom/><diagonal/></border>',
      `<border>${THIN('left')}<right/>${THIN('top')}<bottom/><diagonal/></border>`,
      `<border><left/><right/>${THIN('top')}<bottom/><diagonal/></border>`,
      `<border><left/>${THIN('right')}${THIN('top')}<bottom/><diagonal/></border>`,
      `<border><left/><right/><top/>${THIN('bottom')}<diagonal/></border>`,
      `<border>${THIN('left')}${THIN('right')}${THIN('top')}${THIN('bottom')}<diagonal/></border>`],
    numFmts: { 164: '#,##0.00\\ "€"' },
    xfs: [
      {},
      { fontId: 1, fillId: 2, borderId: 1, align: 'horizontal="center" vertical="center"' },
      { fillId: 2, borderId: 2, align: 'horizontal="center" vertical="center"' },
      { fillId: 2, borderId: 3, align: 'horizontal="center" vertical="center"' },
      { fontId: 2, borderId: 4 },
      { fontId: 2, borderId: 4, align: 'horizontal="right"' },
      { fontId: 3, align: 'horizontal="center"' },
      { numFmtId: 164 },
      { align: 'vertical="top" wrapText="1"' },
      { fontId: 2, fillId: 4, align: 'horizontal="right"' },
      { fontId: 2, fillId: 4, numFmtId: 164 },
      { fontId: 4, fillId: 3, borderId: 5 },
      { numFmtId: 14 },
    ],
    sheets: [{
      name: 'Facture',
      cols: [{ min: 1, max: 1, width: 10.7 }, { min: 2, max: 2, width: 30 }, { min: 3, max: 3, width: 8 }, { min: 4, max: 4, width: 14 }, { min: 5, max: 5, hidden: true, width: 9 }],
      rowMeta: { 1: { ht: 28 }, 3: { ht: 45 }, 7: { hidden: true } },
      merges: ['A1:D1', 'B3:B4', 'A6:C6'],
      rows: [
        [{ v: 'Facture Alpha', s: 1 }, { s: 2 }, { s: 2 }, { s: 3 }],
        [{ v: 'Réf', s: 4 }, { v: 'Désignation', s: 4 }, { v: 'Qté', s: 5 }, { v: 'Prix', s: 5 }, { v: 'caché' }],
        [{ v: 'A-1', s: 6 }, { rich: [{ t: 'Vis à bois\nzinguée ' }, { t: '4x40', rPr: '<b/><u/><sz val="11"/><color rgb="FF0070C0"/><rFont val="Calibri"/>' }], s: 8 }, 2, { v: 12.5, s: 7 }],
        [{ v: 'A-2', s: 6 }, { s: 8 }, 1, { v: 8, s: 7 }],
        [{ v: 'Visible ?', s: 11 }, { v: 'oui', s: 11 }, { v: 'non', s: 11 }, { v: 46298, s: 12 }],
        [{ v: 'Total', s: 9 }, { s: 9 }, { s: 9 }, { v: 20.5, f: 'SUM(D3:D4)', s: 10 }],
        [{ v: 'ligne cachée' }],
      ],
    }],
  });

  // Une ligne de cases de toutes sortes : nombre, texte, booléen, erreur, alignements écrits à gauche / à droite / au centre, formules (texte et nombre), date, alignements verticaux.
  const KINDS = () => ({
    numFmts: {},
    xfs: [{}, { align: 'horizontal="left"' }, { align: 'horizontal="right"' }, { numFmtId: 14 }, { align: 'vertical="top" wrapText="1"' }, { align: 'vertical="bottom"' }, { align: 'vertical="center"' }, { align: 'horizontal="center"' }],
    sheets: [{
      name: 'Types',
      rows: [[
        { v: 1234.5 }, { v: 'Texte' }, { v: true }, { v: '#DIV/0!', t: 'e' }, { v: 1234.5, s: 1 }, { v: 'droite', s: 2 }, { v: '1234,5Texte', f: 'A1&B1' }, { v: 2469, f: 'A1*2' }, { v: 46298, s: 3 },
        { v: 'haut', s: 4 }, { v: 'bas', s: 5 }, { v: 'milieu', s: 6 }, { v: 'défaut' }, { v: 'centre', s: 7 },
      ]],
    }],
  });

  // --- Lire une grille chargée dans l'éditeur --------------------------------------------------------------------------------------------------------------------------------------
  // Comme dans scenarios-grid-table.js : le tableau lu par EMPLACEMENT (ligne, colonne de la grille, fusions comprises).
  function slots() {
    const out = {};
    const taken = {};
    tableNode().forEach((rowNode, _o, r) => {
      let c = 0;
      rowNode.forEach((cell) => {
        while (taken[r + ',' + c]) c++;
        const colspan = cell.attrs.colspan || 1, rowspan = cell.attrs.rowspan || 1;
        for (let rr = r; rr < r + rowspan; rr++) for (let cc = c; cc < c + colspan; cc++) taken[rr + ',' + cc] = true;
        out[r + ',' + c] = { node: cell, row: r, col: c };
        c += colspan;
      });
    });
    return out;
  }
  const hexOf = css => {
    const m = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(css || '');
    return m ? '#' + [m[1], m[2], m[3]].map(n => Number(n).toString(16).padStart(2, '0')).join('') : css || null;
  };
  // Ce que la case (ligne, colonne) porte : texte (retours à la ligne = « | »), fusion, fond, alignements, traits, marques du texte, adresse d'un lien.
  function cellAt(row, col) {
    const slot = slots()[row + ',' + col];
    if (!slot) return null;
    const cell = slot.node;
    const marks = new Set();
    let href = null;
    let text = '';
    cell.descendants((node) => {
      if (node.type.name === 'hardBreak') text += '|';
      if (node.isText) text += node.text;
      (node.marks || []).forEach((mark) => {
        const name = mark.type.name;
        if (name === 'link') href = mark.attrs.href;
        marks.add(name === 'textStyle' ? 'textStyle' + (mark.attrs.color ? ':' + hexOf(mark.attrs.color) : '') + (mark.attrs.fontSize ? ':' + mark.attrs.fontSize : '') : name);
      });
    });
    return {
      text, colspan: cell.attrs.colspan, rowspan: cell.attrs.rowspan, fill: hexOf(cell.attrs.backgroundColor), valign: cell.attrs.verticalAlign,
      borders: [cell.attrs.borderTop, cell.attrs.borderRight, cell.attrs.borderBottom, cell.attrs.borderLeft].map(b => b || '.').join(','),
      align: cell.firstChild.attrs.textAlign || null, marks: Array.from(marks).sort().join(' '), href,
    };
  }
  const shape = () => { const rows = []; tableNode().forEach(row => rows.push(row.childCount)); return rows.join(','); };
  const colWidths = () => { const out = []; tableNode().firstChild.forEach(cell => (cell.attrs.colwidth || []).forEach(w => out.push(w))); return out.join(','); };
  const rowHeights = () => { const out = []; tableNode().forEach(row => out.push(row.attrs.rowHeight)); return out.join(','); };

  // Le nombre de pas de chaque transaction que l'éditeur voit passer pendant `fn` (une grille chargée en pose une ou deux, jamais une par case).
  async function recordSteps(fn) {
    const steps = [];
    const on = ({ transaction, appendedTransactions }) => [transaction].concat(appendedTransactions || []).forEach(tr => steps.push(tr.steps.length));
    ed().on('transaction', on);
    try { await fn(); } finally { ed().off('transaction', on); }
    return steps;
  }
  // Charge le HTML d'un import dans une vraie grille (celle du modèle chargé : GridEditor posé comme loadTemplateIntoEditor le fait).
  async function loadGrid(html) {
    GridEditor.setActive(false);
    Editor.setHTML(html);
    GridEditor.setActive(true);
    await sleep(250);
  }
  async function enterGrid(h) { await h.resetEditor(); h.openFlyout('#v2-new-template-group'); await h.clickButton('v2-btn-new-grid'); await sleep(250); }
  async function leaveGrid(h) { h.openFlyout('#v2-new-template-group'); await h.clickButton('v2-btn-new-document'); await sleep(150); }
  const statusText = () => document.getElementById('status-msg').textContent;
  // Le coin d'état commence par « Enregistré dans Grist sous « nom » » : l'import écrit le document dans Grist avant de l'afficher (le nom du fichier, « (2) » s'il existait déjà). `rest` rend la suite, le compte rendu de l'import ;
  // `savedLine` dit si cette première phrase y est.
  const rest = (text) => String(text || '').replace(/^(Enregistré dans Grist sous « [^»]*»|Saved to Grist as “[^”]*”)( \([^)]*\))?\. /, '');
  const savedLine = (text) => /^(Enregistré dans Grist sous « [^»]*»|Saved to Grist as “[^”]*”)/.test(String(text || ''));
  async function until(test, ms) {
    const end = Date.now() + (ms || 20000);
    while (Date.now() < end) { if (test()) return true; await sleep(50); }
    return false;
  }

  // La liste avec recherche des feuilles (js/grid-xlsx-import.js:chooseSheet), telle que la personne la voit : ses lignes dans l'ordre, la zone de recherche, ce qu'elle dit quand rien ne correspond.
  const sheetPanel = () => { const panel = document.querySelector('#v2-xlsx-sheet-search .ss-panel'); return panel && !panel.hidden ? panel : null; };
  const sheetList = () => {
    const panel = sheetPanel();
    if (!panel) return null;
    const input = panel.querySelector('.ss-input');
    const rect = panel.getBoundingClientRect();
    const empty = panel.querySelector('.ss-empty');
    return {
      rows: Array.from(panel.querySelectorAll('.ss-option')).map(row => row.querySelector('.ss-name').textContent),
      placeholder: input.placeholder, focused: document.activeElement === input, search: input.value, emptyShown: empty && !empty.hidden ? empty.textContent : '',
      inPanel: rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight && rect.width > 0,
    };
  };
  const typeInList = (text) => { const input = sheetPanel().querySelector('.ss-input'); input.value = text; input.dispatchEvent(new Event('input', { bubbles: true })); };
  const keyInList = (key) => sheetPanel().querySelector('.ss-input').dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  const clickSheet = (name) => { const row = Array.from(sheetPanel().querySelectorAll('.ss-option')).find(r => r.querySelector('.ss-name').textContent === name); row.click(); };

  // Le geste complet par la vraie ligne du menu « + » : un clic crée un <input type=file> et le clique ; ici le sélecteur du navigateur n'existe pas, le scénario répond comme lui. `bytes` null :
  // « Annuler ». Rend ce que la personne voit : le sélecteur s'est-il ouvert (et que demandait-il), le texte du coin d'état à la fin, s'il est en erreur.
  // `onList(list)` : ce que fait la personne de la liste des feuilles quand le classeur en a plusieurs (rien : la liste n'est pas attendue ; si elle s'ouvre, le geste s'arrête là) ; elle rend
  // ce qu'elle a vu (`out.seen`), avec `cancel: true` quand elle referme la liste sans choisir.
  async function importThroughMenu(h, bytes, name, onList) {
    const original = HTMLInputElement.prototype.click;
    let input = null;
    HTMLInputElement.prototype.click = function () { if (this.type === 'file') { input = this; return undefined; } return original.apply(this, arguments); };
    document.getElementById('status-msg').textContent = ''; // deux erreurs peuvent dire la même chose : on attend un message, pas un message différent du précédent
    try {
      h.openFlyout('#v2-new-template-group');
      await h.clickButton('v2-btn-import-xlsx');
      if (!input) return { opened: false, status: statusText() };
      const asked = { accept: input.accept, multiple: input.multiple, attached: input.isConnected };
      let list = null;
      let seen = null;
      if (bytes) {
        const dt = new DataTransfer();
        dt.items.add(new File([bytes], name || 'classeur.xlsx', { type: XLSX_MIME }));
        input.files = dt.files;
        input.dispatchEvent(new Event('change'));
        // « Lecture du classeur Excel… » puis la liste des feuilles ou le résultat : un message nouveau qui n'est plus celui de la lecture.
        const readDone = () => { const t = statusText(); return t !== '' && !/^(Lecture du classeur|Reading the Excel|Enregistrement du document dans Grist|Saving the document to Grist)/.test(t); };
        await until(() => !!sheetPanel() || readDone(), 30000);
        if (sheetPanel()) {
          list = sheetList();
          if (onList) {
            seen = await onList(list);
            await until(() => !document.getElementById('v2-xlsx-sheet-search'), 5000); // la liste se défait après la fin de l'évènement en cours
            if (!(seen && seen.cancel)) await until(readDone, 30000);
          }
        }
        await sleep(200);
      } else {
        input.dispatchEvent(new Event('cancel'));
        await sleep(100);
      }
      return Object.assign(asked, { opened: true, list, seen, status: statusText(), error: document.getElementById('status-msg').classList.contains('error-msg'), removed: !input.isConnected });
    } finally { HTMLInputElement.prototype.click = original; }
  }
  // Remplace la réponse de la fenêtre « Enregistrer / Abandonner / Annuler » le temps de `fn` ; rend les demandes reçues.
  async function withChoose(answer, fn) {
    const before = Dialogs.choose;
    const asked = [];
    Dialogs.choose = async (opts) => { asked.push(opts); return typeof answer === 'function' ? answer(opts) : answer; };
    try { await fn(); } finally { Dialogs.choose = before; }
    return asked;
  }
  // Une grille encore active (le cas d'avant) ne se quitte pas par resetEditor() : son garde-fou refuserait le paragraphe ; « Nouveau document » la quitte comme la personne.
  async function settle(h) { if (GridEditor.isActive()) await leaveGrid(h); }
  // Une modification qui attend d'être enregistrée, depuis la consigne 120 de GFS (03/12) : l'app écrit seule ce qui attend (la ligne naît au premier geste, l'enregistrement automatique prend le relais, quitter écrit d'abord),
  // donc une modification ne reste « à enregistrer » que si la PERSONNE a coupé l'enregistrement automatique (son réglage) sur un document déjà écrit : la question « Enregistrer / Ne pas enregistrer / Annuler » reste alors
  // posée à la sortie, et c'est elle que les cas ci-dessous gardent. `autosaveSwitch(true)` rend le réglage (à faire dans un `finally`).
  const autosaveSwitch = (on) => { try { if (on) localStorage.removeItem('pp_autosave_enabled'); else localStorage.setItem('pp_autosave_enabled', 'false'); } catch (e) { /* pas de stockage : l'enregistrement automatique reste allumé */ } };
  async function startWithPendingEdit(h) {
    await settle(h);
    await h.resetEditor();
    autosaveSwitch(true);
    Editor.setHTML('<p>Mon document</p>');
    document.getElementById('template-name').value = 'Document de départ (essai d\'import)';
    await h.clickButton('btn-save'); // le document existe dans Grist : sa ligne est écrite
    await sleep(400);
    autosaveSwitch(false); // la personne coupe l'enregistrement automatique : la modification qui suit n'est écrite par personne
    ed().chain().focus('end').insertContent(' modifié').run(); // une vraie frappe : c'est elle qui met une modification en attente
    await sleep(150);
  }
  // La grille importée par le geste complet : un scénario qui veut seulement lire son résultat (il appelle `settle(h)` en sortant). `onList` : voir importThroughMenu.
  async function importAndRead(h, spec, lang, onList) {
    const bytes = await buildXlsx(spec);
    await settle(h);
    await h.resetEditor();
    const before = I18n.getLang();
    if (lang) I18n.setLang(lang);
    try {
      const out = await importThroughMenu(h, bytes, null, onList);
      return Object.assign(out, { grid: GridEditor.isActive() });
    } finally { if (lang) I18n.setLang(before); }
  }

  const asBuffer = bytes => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);

  // Un zip dont le répertoire central annonce `claimed` octets pour sa première entrée : un fichier forgé, ou une « bombe » de compression qui dit vrai (quelques Ko qui se défont en
  // Go). On trouve le répertoire par l'enregistrement de fin (signature 06054b50, décalage du répertoire à +16), puis on écrit la taille défaite (+24) de son premier enregistrement.
  function claimUnpacked(bytes, claimed) {
    const copy = new Uint8Array(bytes);
    const view = new DataView(copy.buffer);
    let end = copy.length - 22;
    while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
    const directory = view.getUint32(end + 16, true);
    if (end < 0 || view.getUint32(directory, true) !== 0x02014b50) throw new Error('zip sans répertoire central');
    view.setUint32(directory + 24, claimed, true);
    return copy;
  }

  // --- 1) Le menu --------------------------------------------------------------------------------------------------------------------------------------------------------------

  // Le libellé de la ligne est écrit dans la langue de la page : le cas se joue en français, puis dans une seconde page qui démarre en anglais (la copie `lang: 'en'`).
  const menuRowCase = {
    id: 'gridImport_menu_row_sits_in_the_import_column_and_opens_a_chooser_for_xlsx_files_only',
    description: 'Le menu « + » a une ligne « Un Excel… » dans sa colonne « Importer », juste après « Un Word… » (deux colonnes depuis l\'audit d\'interface du 23/12, n° 8) ; un clic ouvre le sélecteur de fichier réduit aux classeurs .xlsx / .xlsm (un seul fichier) ; « Annuler » dans le sélecteur ne change rien et ne laisse aucun champ caché dans la page.',
    run: async (h) => {
      await h.resetEditor();
      const rows = Array.from(document.querySelectorAll('#v2-new-template-flyout .v2-hover-row')).map(r => r.id);
      const at = rows.indexOf('v2-btn-import-xlsx');
      const row = document.getElementById('v2-btn-import-xlsx');
      const label = row.textContent;
      const htmlBefore = Editor.getHTML();
      const inputsBefore = document.querySelectorAll('input[type=file]').length;
      const cancelled = await importThroughMenu(h, null);
      const inputsAfter = document.querySelectorAll('input[type=file]').length;
      const checks = {
        placed: at > 0 && rows[at - 1] === 'v2-btn-import-docx' && row.parentElement.id === 'v2-new-col-import',
        labels: label === (I18n.getLang() === 'en' ? 'From Excel…' : 'Un Excel…'),
        chooser: cancelled.opened && /\.xlsx/.test(cancelled.accept) && /\.xlsm/.test(cancelled.accept) && cancelled.accept.includes(XLSX_MIME) && cancelled.multiple === false && cancelled.attached,
        cancelledLeavesNothing: cancelled.removed && inputsAfter === inputsBefore && Editor.getHTML() === htmlBefore && !GridEditor.isActive(),
      };
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, rows, label, cancelled }) };
    },
  };
  cases.push(menuRowCase);
  cases.push(Object.assign({}, menuRowCase, {
    id: 'gridImport_menu_row_sits_in_the_import_column_and_opens_a_chooser_for_xlsx_files_only_in_english',
    lang: 'en',
    description: 'Page qui démarre en anglais : la ligne « From Excel… » du menu « + » est dans la colonne « Import », juste après « From Word… », et ouvre le même sélecteur de fichier',
  }));

  // --- 2) La lecture -----------------------------------------------------------------------------------------------------------------------------------------------------------

  cases.push({
    id: 'gridImport_reads_a_styled_invoice_cell_by_cell',
    description: 'Une facture comme Excel l\'écrit, importée par le menu : une nouvelle grille de six lignes (1, 4, 4, 3, 4 et 2 cases : les fusions couvrent les autres) ; le titre sur quatre colonnes (orange du thème, gras 14 pt, centré au milieu, traits des cases d\'angle réunis sur la case fusionnée), les titres gras soulignés d\'un trait (le même trait au-dessus de la ligne d\'après), le rouge italique centré, la case sur deux lignes en haut avec son retour à la ligne et sa partie en gras souligné bleu, les montants à droite en euros, la ligne encadrée blanc sur le bleu foncé du thème, la date, le total vert pâle sur trois colonnes avec le résultat de sa formule ; la colonne et la ligne masquées ne viennent pas.',
    run: async (h) => {
      const out = await importAndRead(h, INVOICE());
      try {
      const c = (r, k) => cellAt(r, k);
      const title = c(0, 0), ref = c(1, 0), qty = c(1, 2), code = c(2, 0), vis = c(2, 1), n1 = c(2, 2), price = c(2, 3), second = c(3, 0), boxed = c(4, 0), box3 = c(4, 2), date = c(4, 3), total = c(5, 0), sum = c(5, 3);
      const text = doc().textContent;
      const checks = {
        imported: out.opened && out.grid && !out.error && /6 lignes, 4 colonnes/.test(out.status),
        shape: shape() === '1,4,4,3,4,2' && doc().childCount >= 1,
        title: title.text === 'Facture Alpha' && title.colspan === 4 && title.fill === '#ffc000' && title.align === 'center' && title.valign === 'middle' && title.marks.includes('bold') && title.marks.includes('14pt') && title.borders === '#000000,#000000,.,#000000',
        heads: ref.text === 'Réf' && ref.marks === 'bold' && ref.borders === '.,.,#000000,.' && qty.align === 'right' && qty.text === 'Qté',
        sharedEdge: code.borders.split(',')[0] === '#000000' && code.text === 'A-1' && code.align === 'center' && code.marks.includes('italic') && code.marks.includes('textStyle:#c00000'),
        multiline: vis.text === 'Vis à bois|zinguée 4x40' && vis.rowspan === 2 && vis.valign === 'top' && vis.marks.includes('bold') && vis.marks.includes('underline') && vis.marks.includes('textStyle:#0070c0'),
        numbers: n1.text === '2' && n1.align === 'right' && price.text === '12,50 €' && price.align === 'right' && second.text === 'A-2',
        boxed: boxed.text === 'Visible ?' && boxed.fill === '#2f5597' && boxed.marks.includes('bold') && boxed.marks.includes('textStyle:#ffffff') && boxed.borders === '#000000,#000000,#000000,#000000' && box3.fill === '#2f5597',
        date: date.text === '03/10/2026' && date.align === 'right' && date.borders === '.,.,.,#000000',
        total: total.text === 'Total' && total.colspan === 3 && total.fill === '#e2efda' && total.align === 'right' && total.marks === 'bold' && sum.text === '20,50 €' && sum.fill === '#e2efda',
        hiddenLeftOut: !/caché|cachée/.test(text),
        sizes: colWidths() === '80,215,61,103' && rowHeights() === '37,20,60,20,20,20',
      };
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, out: { status: out.status, error: out.error }, title, ref, code, vis, boxed, date, total, widths: colWidths(), heights: rowHeights() }) };
      } finally { await settle(h); }
    },
  });

  cases.push({
    id: 'gridImport_writes_the_text_excel_shows_in_the_language_of_the_widget',
    description: 'Excel ne garde que 12,5 et 46298 : le texte vient du format de la case et de la langue du widget. En français : « 12,50 € », « 03/10/2026 », « 1234,5 », « VRAI » ; en anglais : « 12.50 € », « 10/3/2026 », « 1234.5 », « TRUE » ; le texte d\'une formule est son résultat enregistré, jamais la formule.',
    run: async (h) => {
      try {
        const cellsOf = () => [0, 2, 4, 6, 7, 8].map(i => cellAt(0, i).text);
        await importAndRead(h, KINDS(), 'fr');
        const frCells = cellsOf();
        const frInvoice = await importAndRead(h, INVOICE(), 'fr');
        const frPrice = cellAt(2, 3).text;
        await importAndRead(h, KINDS(), 'en');
        const enCells = cellsOf();
        const enInvoice = await importAndRead(h, INVOICE(), 'en');
        const enPrice = cellAt(2, 3).text;
        const enDate = cellAt(4, 3).text;
        const checks = {
          fr: frCells.join('|') === '1234,5|VRAI|1234,5|1234,5Texte|2469|03/10/2026' && frPrice === '12,50 €',
          en: enCells.join('|') === '1234.5|TRUE|1234.5|1234,5Texte|2469|10/3/2026' && enPrice === '12.50 €' && enDate === '10/3/2026', // le texte d'une formule est son résultat enregistré, tel quel
          statusInLanguage: /^Excel imported: 6 rows, 4 columns\./.test(rest(enInvoice.status)) && /^Excel importé : 6 lignes, 4 colonnes\./.test(rest(frInvoice.status)) && savedLine(enInvoice.status) && savedLine(frInvoice.status),
        };
        return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, frCells, enCells, frPrice, enPrice, enStatus: enInvoice.status }) };
      } finally { await settle(h); }
    },
  });

  cases.push({
    id: 'gridImport_alignments_follow_what_excel_writes_and_its_standard_rules',
    description: 'Sans alignement écrit, Excel met les nombres et les dates à droite, les booléens et les erreurs au centre, le texte à gauche ; un alignement écrit (à gauche, à droite, au centre) l\'emporte, même sur un nombre. En hauteur : en haut et en bas quand le classeur les écrit, au milieu sinon (celui de la grille : toujours écrit sur chaque case).',
    run: async (h) => {
      try {
        await importAndRead(h, KINDS());
        const aligns = Array.from({ length: 14 }, (_, i) => cellAt(0, i).align || 'left').join(',');
        const valigns = Array.from({ length: 14 }, (_, i) => cellAt(0, i).valign).join(',');
        const checks = {
          aligns: aligns === 'right,left,center,center,left,right,left,right,right,left,left,left,left,center',
          valigns: valigns === 'middle,middle,middle,middle,middle,middle,middle,middle,middle,top,bottom,middle,middle,middle',
          error: cellAt(0, 3).text === '#DIV/0!',
        };
        return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, aligns, valigns }) };
      } finally { await settle(h); }
    },
  });

  cases.push({
    id: 'gridImport_hidden_sheets_rows_and_columns_are_left_out_and_the_status_names_the_sheet',
    description: 'Une feuille masquée n\'est pas proposée (la liste ne montre que « Toutes les feuilles », « Devis » et « Autre ») ; la feuille choisie est lue : une ligne et une colonne masquées ne viennent pas, une fusion qui les enjambe se réduit aux cases visibles ; avec plusieurs feuilles le coin d\'état donne le nom de la feuille lue, son rang parmi les feuilles proposées et dit que les autres ne le sont pas.',
    run: async (h) => {
      const spec = {
        sheets: [
          { name: 'Brouillon', state: 'hidden', rows: [['secret']] },
          { name: 'Devis', rows: [['a', 'b', 'c', 'd'], ['e', 'f', 'g', 'h'], ['i', 'j', 'k', 'l']], cols: [{ min: 2, max: 2, hidden: true }], rowMeta: { 2: { hidden: true } }, merges: ['A1:C1'] },
          { name: 'Autre', rows: [['z']] },
        ],
      };
      try {
        const out = await importAndRead(h, spec, null, async () => { clickSheet('Devis'); return {}; });
        const text = doc().textContent;
        const checks = {
          offered: out.list && out.list.rows.join('|') === 'Toutes les feuilles (onglets)|Devis|Autre',
          sheet: out.opened && out.grid && !out.error && /Devis/.test(out.status) && /1 sur 2/.test(out.status) && /Les autres ne le sont pas/.test(out.status),
          shape: shape() === '2,3',
          merged: cellAt(0, 0).text === 'a' && cellAt(0, 0).colspan === 2 && cellAt(0, 2).text === 'd',
          row3: [cellAt(1, 0).text, cellAt(1, 1).text, cellAt(1, 2).text].join('') === 'ikl',
          onlyVisible: text.replace(/\s/g, '') === 'adikl',
        };
        return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, status: out.status, list: out.list, text, shape: shape() }) };
      } finally { await settle(h); }
    },
  });

  cases.push({
    id: 'gridImport_column_widths_and_row_heights_follow_the_workbook',
    description: 'Largeur d\'une colonne d\'Excel (en caractères) × 7 + 5 pixels, hauteur d\'une ligne en points ÷ 0,75 ; une colonne sans largeur écrite prend la largeur par défaut de la feuille (10 caractères : 75 px), une ligne celle de la feuille (30 pt : 40 px) ; une colonne plus étroite qu\'une colonne de grille (24 px) s\'arrête là.',
    run: async (h) => {
      const spec = { sheets: [{ name: 'Tailles', defaultColWidth: 10, defaultRowHeight: 30, cols: [{ min: 2, max: 2, width: 20 }, { min: 3, max: 3, width: 1 }], rowMeta: { 2: { ht: 12 } }, rows: [['a', 'b', 'c'], ['d', 'e', 'f'], ['g', 'h', 'i']] }] };
      try {
        await importAndRead(h, spec);
        const checks = { widths: colWidths() === '75,145,24', heights: rowHeights() === '40,16,40' };
        return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, widths: colWidths(), heights: rowHeights() }) };
      } finally { await settle(h); }
    },
  });

  cases.push({
    id: 'gridImport_links_keep_safe_addresses_only',
    description: 'Une case avec un lien Excel garde son lien (https, mailto) ; un lien qui n\'est pas une adresse sûre (`javascript:`) garde son texte sans lien.',
    run: async (h) => {
      const spec = { sheets: [{ name: 'Liens', rows: [['Site'], ['Mail'], ['Piège'], ['Texte seul']], links: [{ ref: 'A1', url: 'https://example.org/page' }, { ref: 'A2', url: 'mailto:antoine@example.org' }, { ref: 'A3', url: 'javascript:alert(1)' }] }] };
      try {
      await importAndRead(h, spec);
      const cells = [0, 1, 2, 3].map(r => cellAt(r, 0));
      // Le HTML que l'import remet à l'éditeur : l'éditeur refuse de toute façon un lien `javascript:`, l'import ne doit pas le lui transmettre (deux garde-fous, un seul visible dans l'éditeur).
      const html = (await GridXlsxImport.fromArrayBuffer(asBuffer(await buildXlsx(spec)), { lang: 'fr' })).html;
      const checks = {
        site: cells[0].text === 'Site' && cells[0].href === 'https://example.org/page',
        mail: cells[1].text === 'Mail' && cells[1].href === 'mailto:antoine@example.org',
        unsafe: cells[2].text === 'Piège' && cells[2].href === null,
        plain: cells[3].text === 'Texte seul' && cells[3].href === null,
        htmlKeepsSafeLinks: html.includes('href="https://example.org/page"') && html.includes('href="mailto:antoine@example.org"'),
        htmlDropsUnsafeLink: !/javascript:/i.test(html) && html.includes('Piège'),
      };
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, cells }) };
      } finally { await settle(h); }
    },
  });

  cases.push({
    id: 'gridImport_rows_covered_by_merges_stay_and_keep_their_height',
    description: 'Deux fusions verticales qui couvrent trois lignes entières : la grille garde les trois lignes (les deux dernières sans case), leurs hauteurs (20, 40 et 20 px) et reste une grille valable, comme quand on fusionne à la main.',
    run: async (h) => {
      const spec = { sheets: [{ name: 'Couvert', merges: ['A1:A3', 'B1:B3'], rowMeta: { 2: { ht: 30 } }, rows: [['gauche', 'droite'], [null, null], ['x', 'y']] }] };
      try {
      const out = await importAndRead(h, spec);
      const checks = { imported: out.opened && out.grid && !out.error, shape: shape() === '2,0,0', heights: rowHeights() === '20,40,20', merged: cellAt(0, 0).rowspan === 3 && cellAt(0, 1).rowspan === 3 && cellAt(0, 0).text === 'gauche' && cellAt(0, 1).text === 'droite', stillGrid: GridEditor.isActive() && doc().childCount >= 1 };
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, shape: shape(), heights: rowHeights() }) };
      } finally { await settle(h); }
    },
  });

  // --- 3) Une grille qui arrive prête -------------------------------------------------------------------------------------------------------------------------------------------

  cases.push({
    id: 'gridImport_cells_arrive_ready_so_the_editor_corrects_nothing_one_cell_at_a_time',
    description: 'Sans alignement vertical écrit, ou avec un trait d\'un seul côté (Excel n\'écrit souvent que le droit et le bas), l\'éditeur corrigeait chaque case par une transaction à part : 1 200 cases = 1 200 pas et des minutes pour un gros classeur (20 000 cases : 120 s). L\'import écrit l\'alignement du milieu sur chaque case et met les traits partagés d\'accord : l\'éditeur ne pose qu\'une ou deux transactions d\'un seul pas, et la case voisine d\'un trait écrit d\'un seul côté porte déjà ce trait.',
    run: async (h) => {
      const body = Array.from({ length: 119 }, (_, r) => Array.from({ length: 10 }, (_, c) => ({ v: 'L' + r + 'C' + c, s: 1 })));
      const spec = {
        borders: ['<border><left/><right/><top/><bottom/><diagonal/></border>', `<border><left/>${THIN('right')}<top/>${THIN('bottom')}<diagonal/></border>`],
        xfs: [{}, { borderId: 1 }],
        sheets: [{ name: 'Gros', rows: [Array.from({ length: 10 }, (_, c) => ({ v: 'T' + c, s: 1 })), ...body] }],
      };
      const bytes = await buildXlsx(spec);
      await settle(h);
      const imported = await GridXlsxImport.fromArrayBuffer(asBuffer(bytes), { lang: 'fr' });
      const cell = (r, k) => imported.model.rows[r].cells[k];
      const modelResolved = cell(1, 1).borders.left === '#000000' && cell(1, 1).borders.top === '#000000' && cell(1, 1).valign === 'middle';
      await h.resetEditor();
      GridEditor.setActive(false);
      let steps;
      try {
        steps = await recordSteps(async () => { Editor.setHTML(imported.html); GridEditor.setActive(true); await sleep(400); });
      } finally { GridEditor.setActive(false); Editor.setHTML('<p></p>'); }
      const biggest = Math.max.apply(null, steps);
      const checks = { modelResolved, fewTransactions: steps.length <= 6 && biggest <= 2, shape: imported.rows === 120 && imported.cols === 10 };
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, steps: steps.slice(0, 12), biggest }) };
    },
  });

  cases.push({
    id: 'gridImport_a_wide_sheet_keeps_its_column_widths_coming_from_a_document_and_when_reopened',
    description: 'Un classeur de 20 colonnes de 64 px (1 280 px) importé depuis un document en Aperçu A4 : les colonnes gardent leur largeur (elles arrivaient à 36 px : la grille était rognée à la largeur d\'une page avant que la classe `a4-preview` ne sorte, une transaction par case en prime) ; enregistrée puis rouverte depuis un document, la grille garde encore ses largeurs.',
    run: async (h) => {
      const rows = Array.from({ length: 10 }, (_, r) => Array.from({ length: 20 }, (_, c) => 'R' + r + 'C' + c));
      const bytes = await buildXlsx({ sheets: [{ name: 'Large', rows }] });
      const editorBox = document.getElementById('editor-container');
      const readerBox = document.getElementById('reader-container');
      const a4 = on => { editorBox.classList.toggle('a4-preview', on); readerBox.classList.toggle('a4-preview', on); };
      await h.resetEditor();
      a4(true);
      let imported = null;
      let steps = [];
      let saved = null;
      let reopened = null;
      try {
        steps = await recordSteps(async () => { imported = await importThroughMenu(h, bytes); });
        const widths = colWidths();
        const keptOnImport = widths === Array(20).fill(64).join(',');
        const a4AfterImport = editorBox.classList.contains('a4-preview');
        document.getElementById('template-name').value = 'Grille large (test d\'import)';
        await h.clickButton('btn-save');
        await sleep(600);
        saved = Templates.getCurrentId();
        await leaveGrid(h);
        a4(true);
        const select = document.getElementById('template-select');
        select.value = String(saved);
        select.dispatchEvent(new Event('change', { bubbles: true }));
        await sleep(600);
        reopened = { active: GridEditor.isActive(), widths: colWidths(), a4: editorBox.classList.contains('a4-preview') };
        const biggest = Math.max.apply(null, steps);
        const checks = {
          imported: imported.opened && !imported.error && /10 lignes, 20 colonnes/.test(imported.status),
          keptOnImport, noMassTransaction: biggest <= 2, noA4Class: !a4AfterImport,
          reopenedKeepsWidths: !!saved && reopened.active && reopened.widths === widths && !reopened.a4,
        };
        return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, widths, biggest, reopened }) };
      } finally { await leaveGrid(h); a4(false); }
    },
  });

  // --- 4) Les erreurs ----------------------------------------------------------------------------------------------------------------------------------------------------------

  cases.push({
    id: 'gridImport_errors_say_why_in_french_and_english_and_change_nothing',
    description: 'Un .xls (ou un classeur protégé par un mot de passe), un fichier qui n\'est pas un classeur, un classeur sans aucune case, une feuille de 2 001 lignes, de 1 001 colonnes ou de plus de 20 000 cases (les plafonds mesurés de la consigne 142 de GFS, dev-tests/measure-grid-size.mjs) : chaque cas dit pourquoi dans le coin d\'état (en rouge, avec les chiffres et les limites, groupés par milliers), dans la langue du widget, sans ouvrir de question et sans toucher au document ; une feuille de 2 000 lignes et 10 colonnes (20 000 cases) passe.',
    run: async (h) => {
      const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]);
      await ExportCommon.ensureJsZipLoaded();
      const notAWorkbook = await (async () => { const z = new JSZip(); z.file('bonjour.txt', 'pas un classeur'); return z.generateAsync({ type: 'uint8array' }); })();
      const rows = (n, cols) => Array.from({ length: n }, (_, r) => Array.from({ length: cols }, (_, c) => 'x' + r + c));
      const cases2 = {
        old: ole,
        garbage: new Uint8Array([1, 2, 3, 4, 5, 6]),
        zip: notAWorkbook,
        empty: await buildXlsx({ sheets: [{ name: 'Vide', rows: [] }] }),
        tooManyRows: await buildXlsx({ sheets: [{ name: 'Long', rows: rows(2001, 1) }] }),
        tooManyCols: await buildXlsx({ sheets: [{ name: 'Large', rows: rows(1, 1001) }] }),
        tooManyCells: await buildXlsx({ sheets: [{ name: 'Dense', rows: rows(1000, 21) }] }),
      };
      const results = {};
      await settle(h);
      await h.resetEditor();
      Editor.setHTML('<p>Mon document</p>');
      await sleep(150);
      ed().chain().focus('end').insertContent(' modifié').run(); // une modification attend : si un fichier illisible posait la question, elle serait comptée
      await sleep(150);
      const htmlBefore = Editor.getHTML();
      const prompts = await withChoose('discard', async () => {
        for (const key of Object.keys(cases2)) { results[key] = await importThroughMenu(h, cases2[key]); }
        const before = I18n.getLang();
        I18n.setLang('en');
        try { results.oldEn = await importThroughMenu(h, ole); results.tooManyRowsEn = await importThroughMenu(h, cases2.tooManyRows); } finally { I18n.setLang(before); }
      });
      const unchanged = Editor.getHTML() === htmlBefore && !GridEditor.isActive();
      // la limite passe : 2 000 lignes de 10 cases (20 000), lues sans les charger dans l'éditeur
      const edge = await GridXlsxImport.fromArrayBuffer(asBuffer(await buildXlsx({ sheets: [{ name: 'Limite', rows: rows(2000, 10) }] })), { lang: 'fr' });
      const r = results;
      const checks = {
        old: r.old.error && /\.xls/.test(r.old.status) && /mot de passe/.test(r.old.status),
        garbage: r.garbage.error && /n’est pas un classeur Excel/.test(r.garbage.status),
        zip: r.zip.error && /n’est pas un classeur Excel/.test(r.zip.status),
        empty: r.empty.error && /aucune case/.test(r.empty.status),
        rows: r.tooManyRows.error && /2\s001 lignes et 1 colonne/.test(r.tooManyRows.status) && /au plus 2\s000 lignes, 1\s000 colonnes et 20\s000 cases/.test(r.tooManyRows.status),
        cols: r.tooManyCols.error && /1 ligne et 1\s001 colonnes/.test(r.tooManyCols.status),
        cells: r.tooManyCells.error && /1\s000 lignes et 21 colonnes/.test(r.tooManyCells.status),
        english: r.oldEn.error && /password-protected/.test(r.oldEn.status) && r.tooManyRowsEn.error && /2,001 rows and 1 column/.test(r.tooManyRowsEn.status) && /at most 2,000 rows, 1,000 columns and 20,000 cells/.test(r.tooManyRowsEn.status),
        noQuestion: prompts.length === 0,
        unchanged,
        edge: edge.rows === 2000 && edge.cols === 10,
      };
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, statuses: Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.status])), prompts: prompts.length }) };
    },
  });

  // --- 5) Le geste complet ------------------------------------------------------------------------------------------------------------------------------------------------------

  cases.push({
    id: 'gridImport_asks_before_leaving_unsaved_work_but_only_once_the_file_is_read',
    description: 'Un document dont une modification attend d\'être enregistrée (l\'enregistrement automatique est coupé par la personne : sinon l\'app l\'écrit seule, consigne 120 de GFS) : la question « Enregistrer / Ne pas enregistrer / Annuler » n\'est posée qu\'APRÈS la lecture du classeur (un fichier illisible ne coûte rien) ; « Annuler » garde le document, « Ne pas enregistrer » le remplace par la grille importée.',
    run: async (h) => {
      const good = await buildXlsx(INVOICE());
      try {
        await startWithPendingEdit(h);
        const results = {};
        const askedUnreadable = await withChoose(null, async () => { results.unreadable = await importThroughMenu(h, new Uint8Array([1, 2, 3])); });
        const textAfterUnreadable = doc().textContent;
        const askedCancel = await withChoose(null, async () => { results.cancel = await importThroughMenu(h, good); });
        const textAfterCancel = doc().textContent;
        const gridAfterCancel = GridEditor.isActive();
        const askedDiscard = await withChoose('discard', async () => { results.discard = await importThroughMenu(h, good); });
        const checks = {
          unreadableAsksNothing: askedUnreadable.length === 0 && results.unreadable.error && textAfterUnreadable === 'Mon document modifié',
          cancelAsksOnce: askedCancel.length === 1 && textAfterCancel === 'Mon document modifié' && !gridAfterCancel,
          discardImports: askedDiscard.length === 1 && GridEditor.isActive() && /6 lignes, 4 colonnes/.test(rest(results.discard.status)) && cellAt(0, 0).text === 'Facture Alpha',
        };
        await leaveGrid(h);
        return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, asked: [askedUnreadable.length, askedCancel.length, askedDiscard.length], status: results.discard.status }) };
      } finally { autosaveSwitch(true); }
    },
  });

  cases.push({
    id: 'gridImport_with_autosave_on_the_pending_edit_is_written_first_and_the_import_asks_nothing',
    description: 'Consigne 120 de GFS : avec l\'enregistrement automatique allumé (le réglage de départ), la modification qui attend est ÉCRITE avant que le classeur remplace le document - aucune question « Enregistrer / Ne pas enregistrer / Annuler » -, et le texte modifié est dans la table des documents, pas seulement dans la page.',
    run: async (h) => {
      const good = await buildXlsx(INVOICE());
      await settle(h);
      await h.resetEditor();
      autosaveSwitch(true);
      Editor.setHTML('<p>Mon document</p>');
      document.getElementById('template-name').value = 'Document écrit avant l\'import (essai)';
      await h.clickButton('btn-save');
      await sleep(400);
      const id = Templates.getCurrentId();
      ed().chain().focus('end').insertContent(' modifié avant l\'import').run();
      await sleep(150);
      const results = {};
      const asked = await withChoose(null, async () => { results.import = await importThroughMenu(h, good); });
      const row = Templates.getCached().find(t => String(t.id) === String(id));
      const checks = {
        noQuestion: asked.length === 0,
        imported: GridEditor.isActive() && /6 lignes, 4 colonnes/.test(rest(results.import.status)) && cellAt(0, 0).text === 'Facture Alpha',
        writtenFirst: !!row && /Mon document modifié avant l.import/.test(row.contenu),
        startedAFreshRow: String(Templates.getCurrentId()) !== String(id),
      };
      await leaveGrid(h);
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, asked: asked.length, id, current: Templates.getCurrentId(), contenu: row && String(row.contenu).slice(0, 80) }) };
    },
  });

  cases.push({
    id: 'gridImport_result_is_a_new_grid_document_saved_in_grist_under_the_file_name',
    description: 'Le classeur lu est écrit dans Grist tout de suite : un NOUVEAU document de type grille, au nom du fichier (sans « .xlsx »), relu dans Grist avant que le coin d\'état le dise (« Enregistré dans Grist sous « nom » ») ; aucun document déjà là n\'est touché ; il n\'y a plus rien à enregistrer (quitter ne pose pas la question) tant qu\'on n\'a rien changé ; une modification, elle, la pose quand la personne a coupé l\'enregistrement automatique (sinon l\'app l\'écrit seule : consigne 120 de GFS) ; Enregistrer l\'écrit avec son contenu et son type.',
    run: async (h) => {
      const bytes = await buildXlsx(INVOICE());
      await h.resetEditor();
      const before = Templates.getCached().map(t => ({ id: String(t.id), nom: t.nom, contenu: t.contenu }));
      const out = await importThroughMenu(h, bytes, 'Facture avril 2026.xlsx');
      const select = document.getElementById('template-select');
      const state = { selected: select.value, name: document.getElementById('template-name').value, id: Templates.getCurrentId(), grid: GridEditor.isActive() };
      const found = Templates.getCached().find(t => String(t.id) === String(state.id));
      const record = found && { nom: found.nom, typeModele: found.typeModele, contenu: found.contenu }; // une copie : l'enregistrement du cache change quand on renomme plus bas
      const untouched = before.every(b => { const now = Templates.getCached().find(t => String(t.id) === b.id); return !!now && now.nom === b.nom && now.contenu === b.contenu; });
      const added = Templates.getCached().length - before.length;
      // rien n'a changé depuis l'écriture : quitter ne pose aucune question
      const askedClean = await withChoose(null, async () => { h.openFlyout('#v2-new-template-group'); await h.clickButton('v2-btn-new-document'); await sleep(250); });
      const leftWithoutAsking = askedClean.length === 0 && !GridEditor.isActive();
      // la même grille rouverte depuis la liste, puis une modification (elle, attend d'être enregistrée) : quitter pose la question
      await h.resetEditor();
      select.value = String(state.id);
      select.dispatchEvent(new Event('change', { bubbles: true }));
      await until(() => GridEditor.isActive(), 5000);
      await sleep(250);
      const cell = cellAt(0, 0);
      const reopened = GridEditor.isActive() && !!cell && cell.text === 'Facture Alpha';
      autosaveSwitch(false); // la personne a coupé l'enregistrement automatique : sans cela l'app écrirait seule la modification qui suit (consigne 120 de GFS) et ne poserait aucune question
      let askedDirty;
      let stillThere;
      try {
        document.getElementById('template-name').value = 'Facture importée (test d\'import)';
        document.getElementById('template-name').dispatchEvent(new Event('input', { bubbles: true }));
        await sleep(250);
        askedDirty = await withChoose(null, async () => { h.openFlyout('#v2-new-template-group'); await h.clickButton('v2-btn-new-document'); await sleep(250); });
        stillThere = GridEditor.isActive() && cellAt(0, 0) && cellAt(0, 0).text === 'Facture Alpha';
        await h.clickButton('btn-save');
        await sleep(700);
      } finally { autosaveSwitch(true); }
      const saved = Templates.getCached().find(t => String(t.id) === String(state.id));
      const checks = {
        imported: out.opened && !out.error && savedLine(out.status),
        savedUnderTheFileName: state.selected === String(state.id) && state.name === 'Facture avril 2026' && state.id !== null && state.grid && /Facture avril 2026/.test(out.status),
        isGridRecord: !!record && record.typeModele === 'grille' && /Facture Alpha/.test(record.contenu) && /colspan="4"/.test(record.contenu) && record.nom === 'Facture avril 2026',
        addedOneAndTouchedNothing: added === 1 && untouched,
        nothingToAskWhenUnchanged: leftWithoutAsking,
        asksAfterAChange: reopened && askedDirty.length === 1 && stillThere,
        renamedAndSaved: !!saved && saved.typeModele === 'grille' && saved.nom === 'Facture importée (test d\'import)' && /Facture Alpha/.test(saved.contenu),
      };
      await leaveGrid(h);
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, state, status: out.status, asked: [askedClean.length, askedDirty.length], type: record && record.typeModele }) };
    },
  });

  cases.push({
    id: 'gridImport_read_only_does_nothing',
    description: 'En lecture seule (droits par personne) la ligne du menu n\'ouvre aucun sélecteur et ne change rien.',
    run: async (h) => {
      await h.resetEditor();
      const real = AccessRights.get;
      AccessRights.get = () => ({ readOnly: true, canExport: false, canComment: false });
      let out;
      try { out = await importThroughMenu(h, await buildXlsx(INVOICE())); } finally { AccessRights.get = real; }
      return { pass: out.opened === false && !GridEditor.isActive(), notes: JSON.stringify(out) };
    },
  });

  // --- 6) Aller-retour avec l'export ----------------------------------------------------------------------------------------------------------------------------------------------

  cases.push({
    id: 'gridImport_round_trip_with_the_excel_export_keeps_the_grid',
    description: 'Une grille exportée par js/xlsx-export.js puis importée donne la même grille : mêmes textes, cases fusionnées, largeurs de colonnes et hauteurs de lignes, fonds, traits, alignements, gras.',
    run: async (h) => {
      const TABLE = 'GrilleAllerRetour';
      const RECORD = { id: 1 };
      await h.resetEditor();
      window.__gristStub.setVariables(TABLE, { Nom: 'Text' });
      window.__gristStub.setRows(TABLE, [RECORD]);
      await GristAPI.refreshSchema();
      const html = '<table style="width: 450px;"><colgroup><col style="width: 120px;"><col style="width: 90px;"><col style="width: 160px;"><col style="width: 80px;"></colgroup><tbody>'
        + '<tr data-row-height="40" style="height: 40px"><td colspan="2" colwidth="120,90" data-valign="middle" data-border-top="#000000" data-border-left="#000000" data-border-bottom="#000000" style="background-color: #ffc000"><p style="text-align: center"><strong>Titre</strong></p></td>'
        + '<td colwidth="160" data-valign="top"><p>Texte à gauche</p></td><td colwidth="80" data-valign="bottom" data-border-right="#ff0000"><p style="text-align: right">1 234,50</p></td></tr>'
        + '<tr data-row-height="30" style="height: 30px"><td colwidth="120" data-valign="middle" style="background-color: #e2efda"><p>Réf</p></td><td rowspan="2" colwidth="90" data-valign="middle"><p>Fusion verticale</p></td><td colwidth="160" data-valign="middle"><p style="text-align: center">centré</p></td><td colwidth="80" data-valign="middle"><p>fin</p></td></tr>'
        + '<tr data-row-height="50" style="height: 50px"><td colwidth="120" data-valign="middle"><p>A-2</p></td><td colwidth="160" data-valign="middle"><p>suite</p></td><td colwidth="80" data-valign="middle"><p>.</p></td></tr>'
        + '</tbody></table>';
      await loadGrid(html);
      const before = { shape: shape(), widths: colWidths(), heights: rowHeights() };
      const keys = [[0, 0], [0, 2], [0, 3], [1, 0], [1, 1], [1, 2], [1, 3], [2, 0], [2, 2], [2, 3]];
      const read = () => keys.map(([r, c]) => { const x = cellAt(r, c); return [x.text, x.colspan, x.rowspan, x.fill, x.valign, x.borders, x.align, x.marks].join('/'); });
      const original = read();
      const { blob } = await XlsxExport.getXlsxBlobForRecord(Editor.getHTML(), TABLE, RECORD, '');
      const imported = await GridXlsxImport.fromArrayBuffer(await blob.arrayBuffer(), { lang: 'fr' });
      await loadGrid(imported.html);
      const after = { shape: shape(), widths: colWidths(), heights: rowHeights() };
      const again = read();
      const diffs = original.map((x, i) => (x === again[i] ? null : { key: keys[i].join(','), before: x, after: again[i] })).filter(Boolean);
      GridEditor.setActive(false);
      Editor.setHTML('<p></p>');
      const checks = { shape: before.shape === after.shape, widths: before.widths === after.widths, heights: before.heights === after.heights, cells: diffs.length === 0 };
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, before, after, diffs }) };
    },
  });

  // --- 7) Plusieurs feuilles : la liste des feuilles --------------------------------------------------------------------------------------------------------------------------------
  // Choix d'Antoine du 02/10 (« Choisir la feuille à importer quand un classeur Excel en a plusieurs ? » - « Oui, une liste ») : un classeur qui a plusieurs feuilles VISIBLES demande laquelle
  // devient la grille, par la liste avec recherche de toutes les listes du widget ; une seule feuille visible s'importe sans rien demander, comme avant.

  // Trois feuilles visibles (une masquée au milieu), chacune avec son texte : la liste propose les visibles, dans l'ordre d'Excel.
  const THREE = () => ({
    sheets: [
      { name: 'Devis', rows: [['Devis Alpha', 'HT'], ['Vis', 12]] },
      { name: 'Brouillon', state: 'hidden', rows: [['secret']] },
      { name: 'Détails des lignes', rows: [['Détails'], ['ligne 1'], ['ligne 2']] },
      { name: 'Récapitulatif annuel', rows: [['Récap']] },
    ],
  });

  cases.push({
    id: 'gridImport_several_visible_sheets_open_a_searchable_list_and_the_chosen_one_becomes_the_grid',
    description: 'Un classeur qui a plusieurs feuilles visibles ouvre, une fois lu, la liste avec recherche des feuilles : leurs noms dans l\'ordre d\'Excel, sans la feuille masquée, la zone de recherche prête sous le focus (« Rechercher une feuille… », « Search for a sheet… » en anglais), dans le panneau ; rien n\'est encore importé et le coin d\'état n\'annonce plus une lecture (elle est finie) ; « detail » ne garde que « Détails des lignes » (accents et casse ignorés), « zzz » dit « Aucune feuille ne correspond. » ; un clic sur une ligne (ou la recherche puis Entrée, en anglais) en fait la grille, et le coin d\'état dit laquelle et son rang parmi les feuilles proposées ; la liste ne laisse rien dans la page.',
    run: async (h) => {
      const bytes = await buildXlsx(THREE());
      await settle(h);
      await h.resetEditor();
      Editor.setHTML('<p>Mon document</p>');
      await sleep(150);
      const seen = {};
      await withChoose('discard', async () => {
        seen.fr = await importThroughMenu(h, bytes, null, async (first) => {
          const out = { first, statusWhileOpen: statusText(), gridWhileOpen: GridEditor.isActive(), textWhileOpen: doc().textContent };
          typeInList('DETAIL');
          await sleep(100);
          out.detail = sheetList();
          typeInList('zzz');
          await sleep(100);
          out.zzz = sheetList();
          typeInList('');
          await sleep(100);
          out.cleared = sheetList();
          clickSheet('Détails des lignes');
          return out;
        });
      });
      const frGrid = { active: GridEditor.isActive(), shape: shape(), first: GridEditor.isActive() && cellAt(0, 0).text, last: GridEditor.isActive() && cellAt(2, 0).text };
      const leftFr = !!document.getElementById('v2-xlsx-sheet-search');
      await settle(h);
      await h.resetEditor();
      const before = I18n.getLang();
      I18n.setLang('en');
      try {
        seen.en = await importThroughMenu(h, bytes, null, async (first) => {
          const out = { first };
          typeInList('recap');
          await sleep(100);
          out.recap = sheetList();
          typeInList('zzz');
          await sleep(100);
          out.zzz = sheetList();
          typeInList('recap');
          await sleep(100);
          keyInList('Enter');
          return out;
        });
      } finally { I18n.setLang(before); }
      const enGrid = { active: GridEditor.isActive(), text: GridEditor.isActive() && cellAt(0, 0).text };
      const leftEn = !!document.getElementById('v2-xlsx-sheet-search');
      await settle(h);
      const fr = seen.fr, en = seen.en;
      const checks = {
        namesInOrder: fr.list.rows.join('|') === 'Toutes les feuilles (onglets)|Devis|Détails des lignes|Récapitulatif annuel',
        searchReady: fr.list.focused && fr.list.placeholder === 'Rechercher une feuille…' && fr.list.search === '' && fr.list.inPanel,
        nothingYet: fr.seen.gridWhileOpen === false && fr.seen.textWhileOpen === 'Mon document',
        statusWhileOpen: fr.seen.statusWhileOpen === '',
        accentsAndCaseIgnored: fr.seen.detail.rows.join('|') === 'Détails des lignes' && fr.seen.detail.search === 'DETAIL',
        noMatch: fr.seen.zzz.rows.length === 0 && fr.seen.zzz.emptyShown === 'Aucune feuille ne correspond.',
        clearedAgain: fr.seen.cleared.rows.length === 4,
        chosenBecomesTheGrid: frGrid.active && frGrid.shape === '1,1,1' && frGrid.first === 'Détails' && frGrid.last === 'ligne 2',
        statusNamesIt: !fr.error && /^Feuille « Détails des lignes » \(2 sur 3\) importée : 3 lignes, 1 colonne\. Les autres ne le sont pas\.$/.test(rest(fr.status)) && savedLine(fr.status),
        leftNothing: !leftFr && !leftEn,
        english: en.list.placeholder === 'Search for a sheet…' && en.seen.recap.rows.join('|') === 'Récapitulatif annuel' && en.seen.zzz.emptyShown === 'No sheet matches.',
        enterPicks: enGrid.active && enGrid.text === 'Récap' && !en.error && /^Sheet “Récapitulatif annuel” \(3 of 3\) imported: 1 row, 1 column\. The others are not\.$/.test(rest(en.status)) && savedLine(en.status),
      };
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, fr: { list: fr.list, seen: fr.seen, status: fr.status }, en: { list: en.list, status: en.status }, frGrid, enGrid }) };
    },
  });

  // Choix d'Antoine du 18/11 (« Onglets seulement après un import Excel ») : la première ligne de la liste, « Toutes les feuilles », importe chaque feuille visible en un onglet (js/grid-sheets.js).
  cases.push({
    id: 'gridImport_all_sheets_line_imports_every_visible_sheet_as_a_tab_and_the_excel_export_gives_them_back',
    description: 'La ligne « Toutes les feuilles (onglets) » de la liste des feuilles importe chaque feuille visible : la grille s\'ouvre sur la première, la barre d\'onglets porte les trois noms (la feuille masquée est laissée de côté), le coin d\'état le dit en français et en anglais, et l\'Excel exporté rend les mêmes feuilles, dans le même ordre',
    run: async (h) => {
      const bytes = await buildXlsx(THREE());
      await settle(h);
      await h.resetEditor();
      const seen = {};
      await withChoose('discard', async () => {
        seen.fr = await importThroughMenu(h, bytes, null, async (first) => {
          const out = { first, firstRow: sheetList().rows[0] };
          clickSheet('Toutes les feuilles (onglets)');
          return out;
        });
      });
      const names = Array.from(document.querySelectorAll('#v2-sheet-tabs [role="tab"]')).map(tab => tab.textContent);
      const html = Editor.getHTML();
      const fr = { active: GridEditor.isActive(), first: cellAt(0, 0).text, names, barShown: getComputedStyle(document.getElementById('v2-sheet-tabs')).display !== 'none', tables: (html.match(/<table\b/g) || []).length, status: seen.fr.status, error: seen.fr.error };
      await ExportCommon.ensureJsZipLoaded();
      const { blob } = await XlsxExport.getXlsxBlobForRecord(html, 'Tbl', { id: 1 }, '');
      const zip = await JSZip.loadAsync(await blob.arrayBuffer());
      const exported = Array.from(new DOMParser().parseFromString(await zip.file('xl/workbook.xml').async('string'), 'application/xml').getElementsByTagName('sheet')).map(sheet => sheet.getAttribute('name'));
      await settle(h);
      await h.resetEditor();
      const before = I18n.getLang();
      I18n.setLang('en');
      try {
        seen.en = await importThroughMenu(h, bytes, null, async (first) => { const out = { firstRow: sheetList().rows[0] }; clickSheet('All sheets (tabs)'); return out; });
      } finally { I18n.setLang(before); }
      const en = { status: seen.en.status, tabs: document.querySelectorAll('#v2-sheet-tabs [role="tab"]').length };
      await settle(h);
      const checks = {
        firstLine: seen.fr.seen.firstRow === 'Toutes les feuilles (onglets)' && seen.en.seen.firstRow === 'All sheets (tabs)',
        gridOnFirstSheet: fr.active && fr.first === 'Devis Alpha',
        tabs: fr.names.join('|') === 'Devis|Détails des lignes|Récapitulatif annuel' && fr.barShown,
        allTablesSaved: fr.tables === 3,
        statusFr: !fr.error && rest(fr.status) === 'Excel importé : 3 feuilles, en onglets sous la grille.' && savedLine(fr.status),
        statusEn: !seen.en.error && rest(en.status) === 'Excel imported: 3 sheets, as tabs under the grid.' && savedLine(en.status) && en.tabs === 3,
        excelGivesThemBack: exported.join('|') === 'Devis|Détails des lignes|Récapitulatif annuel',
      };
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, fr, en, exported }) };
    },
  });

  cases.push({
    id: 'gridImport_closing_the_sheet_list_without_choosing_changes_nothing_and_asks_nothing',
    description: 'Échap, ou un clic ailleurs, referme la liste des feuilles sans rien importer : le document (même modifié et pas enregistré) reste tel quel, aucune grille, aucune question « Enregistrer / Ne pas enregistrer / Annuler », le coin d\'état redit l\'état du modèle (ni « Lecture du classeur… » ni une erreur d\'import), la liste ne laisse rien dans la page ; après Échap le focus est dans le texte du document, après un clic ailleurs il reste où la personne a cliqué.',
    run: async (h) => {
      const bytes = await buildXlsx(THREE());
      await startWithPendingEdit(h); // une modification attend (l'enregistrement automatique est coupé par la personne) : fermer la liste ne doit pas poser la question
      await sleep(150);
      try {
        const baseline = { text: statusText(), error: document.getElementById('status-msg').classList.contains('error-msg') };
        const htmlBefore = Editor.getHTML();
        const probe = document.createElement('button'); // « ailleurs » : un champ où la personne vient de cliquer
        probe.textContent = 'ailleurs';
        document.body.appendChild(probe);
        const results = {};
        let asked;
        try {
          asked = await withChoose('discard', async () => {
            results.escape = await importThroughMenu(h, bytes, null, async () => { keyInList('Escape'); return { cancel: true }; });
            results.escapeFocus = !!document.activeElement && !!document.activeElement.closest('.tiptap');
            results.escapeStatus = { text: statusText(), error: document.getElementById('status-msg').classList.contains('error-msg') };
            results.outside = await importThroughMenu(h, bytes, null, async () => { probe.focus(); return { cancel: true }; });
            results.outsideFocus = document.activeElement === probe;
            results.outsideStatus = { text: statusText(), error: document.getElementById('status-msg').classList.contains('error-msg') };
          });
        } finally { probe.remove(); }
        const sameAsBaseline = st => st.text === baseline.text && st.error === baseline.error;
        const checks = {
          baselineSaysSomething: baseline.text !== '', // sinon « le coin d'état redit l'état » ne se distinguerait pas du coin vidé pendant la liste
          listOpened: !!results.escape.list && !!results.outside.list,
          noQuestion: asked.length === 0,
          documentKept: Editor.getHTML() === htmlBefore && !GridEditor.isActive(),
          statusRestored: sameAsBaseline(results.escapeStatus) && sameAsBaseline(results.outsideStatus),
          leftNothing: !document.getElementById('v2-xlsx-sheet-search') && !sheetPanel(),
          escapeFocusInText: results.escapeFocus,
          outsideFocusKept: results.outsideFocus,
        };
        return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, baseline, escapeStatus: results.escapeStatus, outsideStatus: results.outsideStatus, asked: asked.length }) };
      } finally { autosaveSwitch(true); }
    },
  });

  cases.push({
    id: 'gridImport_one_visible_sheet_imports_straight_away_without_a_list',
    description: 'Un classeur dont une seule feuille est visible (les autres masquées), ou dont toutes sont masquées (la première est prise), s\'importe tout de suite : aucune liste, le message de fin est celui d\'une feuille unique (« Excel importé… ») ; un classeur d\'une seule feuille aussi.',
    run: async (h) => {
      const specs = {
        oneVisible: { sheets: [{ name: 'Brouillon', state: 'hidden', rows: [['secret']] }, { name: 'Seule', rows: [['visible', 'ici']] }] },
        allHidden: { sheets: [{ name: 'Premier', state: 'hidden', rows: [['un']] }, { name: 'Second', state: 'hidden', rows: [['deux']] }] },
        single: { sheets: [{ name: 'Unique', rows: [['solo']] }] },
      };
      const out = {};
      try {
        for (const key of Object.keys(specs)) {
          out[key] = await importAndRead(h, specs[key]);
          out[key].text = doc().textContent;
        }
      } finally { await settle(h); }
      const checks = {
        oneVisible: out.oneVisible.list === null && out.oneVisible.grid && !out.oneVisible.error && out.oneVisible.text === 'visibleici' && /^Excel importé : 1 ligne, 2 colonnes\./.test(rest(out.oneVisible.status)),
        allHiddenTakesTheFirst: out.allHidden.list === null && out.allHidden.grid && out.allHidden.text === 'un' && /^Excel importé : 1 ligne, 1 colonne\./.test(rest(out.allHidden.status)),
        single: out.single.list === null && out.single.grid && out.single.text === 'solo' && /^Excel importé/.test(rest(out.single.status)),
      };
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, statuses: Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.status])) }) };
    },
  });

  cases.push({
    id: 'gridImport_the_unsaved_work_question_comes_after_the_sheet_is_chosen',
    description: 'Un document dont une modification attend d\'être enregistrée et un classeur à plusieurs feuilles : la liste des feuilles s\'ouvre d\'abord, la question « Enregistrer / Ne pas enregistrer / Annuler » n\'est posée qu\'APRÈS le choix de la feuille ; « Annuler » garde le document, « Ne pas enregistrer » le remplace par la grille de la feuille choisie.',
    run: async (h) => {
      const bytes = await buildXlsx(THREE());
      try {
        await startWithPendingEdit(h); // l'enregistrement automatique est coupé par la personne : la modification attend, la question reste
        let questions = 0;
        const results = {};
        const answers = ['cancel', 'discard'];
        await withChoose(() => { questions++; return answers.shift(); }, async () => {
          results.cancel = await importThroughMenu(h, bytes, null, async () => { const out = { questionsBefore: questions }; clickSheet('Devis'); return out; });
          results.textAfterCancel = doc().textContent;
          results.gridAfterCancel = GridEditor.isActive();
          results.questionsAfterCancel = questions;
          results.discard = await importThroughMenu(h, bytes, null, async () => { const out = { questionsBefore: questions }; clickSheet('Détails des lignes'); return out; });
        });
        const checks = {
          listFirst: results.cancel.seen.questionsBefore === 0 && results.discard.seen.questionsBefore === 1,
          cancelKeeps: results.questionsAfterCancel === 1 && results.textAfterCancel === 'Mon document modifié' && results.gridAfterCancel === false,
          discardImports: questions === 2 && GridEditor.isActive() && cellAt(0, 0).text === 'Détails' && /^Feuille « Détails des lignes » \(2 sur 3\) importée/.test(rest(results.discard.status)),
        };
        await settle(h);
        return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, questions, statuses: [results.cancel.status, results.discard.status] }) };
      } finally { autosaveSwitch(true); }
    },
  });

  cases.push({
    id: 'gridImport_a_chosen_sheet_that_is_empty_or_too_big_says_so_by_its_name_and_changes_nothing',
    description: 'Dans un classeur à plusieurs feuilles, une feuille vide ou trop grande qu\'on vient de choisir le dit en rouge dans le coin d\'état (« La feuille « Vide » ne contient aucune case à importer. », en anglais aussi) sans rien changer ni rien demander ; un classeur d\'une seule feuille vide garde « Ce classeur ne contient aucune case à importer. ».',
    run: async (h) => {
      const rows = (n, cols) => Array.from({ length: n }, (_, r) => Array.from({ length: cols }, (_, c) => 'x' + r + c));
      const two = await buildXlsx({ sheets: [{ name: 'Devis', rows: [['a']] }, { name: 'Vide', rows: [] }, { name: 'Long', rows: rows(2001, 1) }] });
      const solo = await buildXlsx({ sheets: [{ name: 'Vide', rows: [] }] });
      await settle(h);
      await h.resetEditor();
      Editor.setHTML('<p>Mon document</p>');
      await sleep(150);
      ed().chain().focus('end').insertContent(' modifié').run();
      await sleep(150);
      const htmlBefore = Editor.getHTML();
      const results = {};
      const asked = await withChoose('discard', async () => {
        results.empty = await importThroughMenu(h, two, null, async () => { clickSheet('Vide'); return {}; });
        results.big = await importThroughMenu(h, two, null, async () => { clickSheet('Long'); return {}; });
        results.solo = await importThroughMenu(h, solo);
        const before = I18n.getLang();
        I18n.setLang('en');
        try { results.emptyEn = await importThroughMenu(h, two, null, async () => { clickSheet('Vide'); return {}; }); } finally { I18n.setLang(before); }
      });
      const checks = {
        emptyNamesTheSheet: results.empty.error && results.empty.status === 'La feuille « Vide » ne contient aucune case à importer.',
        tooBigKeepsItsNumbers: results.big.error && /^Cette feuille est trop grande pour une grille : 2\s001 lignes et 1 colonne/.test(results.big.status),
        singleKeepsTheWorkbookText: results.solo.error && results.solo.status === 'Ce classeur ne contient aucune case à importer.',
        english: results.emptyEn.error && results.emptyEn.status === 'The sheet “Vide” has no cells to import.',
        nothingChanged: asked.length === 0 && Editor.getHTML() === htmlBefore && !GridEditor.isActive(),
      };
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, statuses: Object.fromEntries(Object.entries(results).map(([k, v]) => [k, v.status])), asked: asked.length }) };
    },
  });

  cases.push({
    id: 'gridImport_openFile_gives_the_visible_sheets_and_builds_the_one_asked_for',
    description: 'GridXlsxImport.openFile lit le classeur une fois : `sheets` donne les feuilles visibles dans l\'ordre d\'Excel avec leur rang (la masquée n\'y est pas), `build(rang)` rend la grille de celle-là (nom, rang, nombre de feuilles proposées, lignes, colonnes), la même chaque fois ; un classeur dont toutes les feuilles sont masquées n\'en propose qu\'une, la première.',
    run: async (h) => {
      const file = new File([await buildXlsx(THREE())], 'trois.xlsx', { type: XLSX_MIME });
      const book = await GridXlsxImport.openFile(file);
      const a = book.build(0, { lang: 'fr' });
      const b = book.build(1, { lang: 'fr' });
      const c = book.build(2, { lang: 'fr' });
      const again = book.build(0, { lang: 'fr' });
      const hidden = await GridXlsxImport.openFile(new File([await buildXlsx({ sheets: [{ name: 'Premier', state: 'hidden', rows: [['un']] }, { name: 'Second', state: 'hidden', rows: [['deux']] }] })], 'caches.xlsx'));
      const hiddenBuilt = hidden.build(0, { lang: 'fr' });
      const viaImport = await GridXlsxImport.importFile(file, { lang: 'fr', sheetIndex: 2 });
      const checks = {
        sheets: book.sheets.map(x => x.index + ':' + x.name).join('|') === '0:Devis|1:Détails des lignes|2:Récapitulatif annuel',
        first: a.sheetName === 'Devis' && a.sheetIndex === 0 && a.sheetCount === 3 && a.rows === 2 && a.cols === 2,
        second: b.sheetName === 'Détails des lignes' && b.sheetIndex === 1 && b.rows === 3 && b.cols === 1,
        third: c.sheetName === 'Récapitulatif annuel' && c.sheetIndex === 2 && c.rows === 1,
        sameEachTime: again.html === a.html && again.html !== b.html,
        allHidden: hidden.sheets.length === 1 && hidden.sheets[0].name === 'Premier' && hiddenBuilt.sheetName === 'Premier' && hiddenBuilt.sheetCount === 1,
        importFileStillTakesAnIndex: viaImport.sheetName === 'Récapitulatif annuel',
      };
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, sheets: book.sheets }) };
    },
  });

  cases.push({
    id: 'gridImport_when_the_sheet_list_cannot_open_the_first_sheet_is_imported_and_named',
    description: 'Si la liste des feuilles ne peut pas s\'ouvrir (composant en panne), la première feuille est importée comme avant la liste et le coin d\'état dit laquelle (« Feuille « Devis » (1 sur 3) importée… ») : la personne n\'est jamais bloquée ; rien ne reste dans la page.',
    run: async (h) => {
      const bytes = await buildXlsx(THREE());
      await settle(h);
      await h.resetEditor();
      const real = SearchSelect.attachSheets;
      const warn = console.warn;
      console.warn = () => {}; // l'échec est voulu : le message d'avertissement du module n'est pas une erreur du scénario
      let out;
      try {
        SearchSelect.attachSheets = () => { throw new Error('liste en panne'); };
        out = await importThroughMenu(h, bytes);
      } finally { SearchSelect.attachSheets = real; console.warn = warn; }
      const checks = {
        imported: out.opened && !out.error && GridEditor.isActive() && cellAt(0, 0).text === 'Devis Alpha',
        named: /^Feuille « Devis » \(1 sur 3\) importée : 2 lignes, 2 colonnes\. Les autres ne le sont pas\.$/.test(rest(out.status)) && savedLine(out.status),
        leftNothing: !document.getElementById('v2-xlsx-sheet-search'),
      };
      await settle(h);
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, status: out.status }) };
    },
  });

  // --- 10) Ce que le découpage de js/grid-xlsx-import.js déplace -------------------------------------------------------------------------------------------------------------------
  // Les couleurs (thème, teintes, palette indexée, rgb), le contenu d'une case selon sa sorte (liens, texte riche, formules, erreurs, cases vides mises en forme) et les erreurs de lecture d'une feuille.
  // Les attendus ont été relevés sur le code d'AVANT le découpage : un classeur lu de la même façon donne la même grille.
  const digestOf = model => model.rows.map(row => row.cells.map(cell => [cell.col, cell.colspan + 'x' + cell.rowspan, cell.fill || '-', cell.align || '-', cell.valign,
    ['top', 'left', 'bottom', 'right'].map(side => (cell.borders && cell.borders[side]) || '.').join(' '), cell.html].join(' ')).join(' | '));
  const importModel = async (spec, options, theme) => {
    let bytes = await buildXlsx(spec);
    if (theme !== undefined) bytes = await withTheme(bytes, theme);
    return GridXlsxImport.fromArrayBuffer(asBuffer(bytes), Object.assign({ lang: 'fr' }, options));
  };
  const importError = async (spec, options) => { try { await importModel(spec, options); return null; } catch (e) { return e.code + ' : ' + e.message; } };
  // Le même classeur avec un autre thème (la palette que `themePalette` lit dans le XML du thème), ou sans aucun (`scheme` faux).
  async function withTheme(bytes, scheme) {
    const zip = await JSZip.loadAsync(bytes);
    if (!scheme) zip.remove('xl/theme/theme1.xml');
    else zip.file('xl/theme/theme1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Essai"><a:themeElements><a:clrScheme name="Essai">${scheme}</a:clrScheme></a:themeElements></a:theme>`);
    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  }
  const FONT = (color, flags, size) => `<font>${flags || ''}<sz val="${size || 11}"/>${color || ''}<name val="Calibri"/><family val="2"/></font>`;
  const SOLID = color => `<fill><patternFill patternType="solid"><fgColor ${color}/><bgColor indexed="64"/></patternFill></fill>`;
  // Des lignes de cases d'essai, une case par mise en forme : `styleRows` donne, pour chaque case, { font, fill, border } (le XML) ; rend la spec, avec ses `xfs` posés dans l'ordre.
  function lookSpec(styleRows, text) {
    const fonts = [FONT('<color theme="1"/>')];
    const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
    const borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'];
    const xfs = [{}];
    const rows = styleRows.map(styles => styles.map((style) => {
      const xf = {};
      if (style.font) { fonts.push(style.font); xf.fontId = fonts.length - 1; }
      if (style.fill) { fills.push(style.fill); xf.fillId = fills.length - 1; }
      if (style.border) { borders.push(style.border); xf.borderId = borders.length - 1; }
      xfs.push(xf);
      return { v: text === undefined ? 'x' : text, s: xfs.length - 1 };
    }));
    return { fonts, fills, borders, xfs, sheets: [{ name: 'Couleurs', rows }] };
  }

  cases.push({
    id: 'gridImport_theme_colours_and_their_tints_come_from_the_workbook_theme',
    description: 'Le fond d\'une case qui cite une couleur du thème (de 0 à 11, avec une nuance de -25 % ou +60 % ou sans) prend la couleur du thème PROPRE au classeur (ici un thème maison), assombrie ou éclaircie dans l\'espace teinte / luminosité / saturation ; un rang hors thème n\'a pas de couleur ; un thème qui n\'écrit pas toutes ses couleurs garde celles d\'Office pour les autres',
    run: async () => {
      const own = '<a:dk1><a:sysClr val="windowText" lastClr="101820"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FAFAFA"/></a:lt1><a:dk2><a:srgbClr val="1F3864"/></a:dk2><a:lt2><a:srgbClr val="F2E6D9"/></a:lt2>'
        + '<a:accent1><a:srgbClr val="C0507F"/></a:accent1><a:accent2><a:srgbClr val="2E9C8F"/></a:accent2><a:accent3><a:srgbClr val="808080"/></a:accent3><a:accent4><a:srgbClr val="E6B800"/></a:accent4>'
        + '<a:accent5><a:srgbClr val="4B7BEC"/></a:accent5><a:accent6><a:srgbClr val="99CC33"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink>';
      const partial = '<a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:accent1><a:srgbClr val="336699"/></a:accent1>';
      const grid = (scheme) => {
        const rows = [];
        for (let theme = 0; theme <= 12; theme++) rows.push([0, -0.25, 0.6].map(tint => ({ fill: SOLID(`theme="${theme}"${tint ? ` tint="${tint}"` : ''}`) })));
        return importModel(lookSpec(rows), null, scheme);
      };
      const fillsOf = out => out.model.rows.map(row => row.cells.map(cell => cell.fill || '-').join(' '));
      const withOwn = fillsOf(await grid(own));
      const withPartial = fillsOf(await grid(partial));
      const withOffice = fillsOf(await grid());
      const withoutTheme = fillsOf(await grid(false));
      // Une ligne par rang de thème (0 à 12), trois nuances par ligne : sans, -25 %, +60 %. Le thème d'Office : 4472C4 assombri de 25 % donne 2F5597 et éclairci de 60 % B4C7E7, comme Excel.
      const EXPECTED = {
        own: [
          "#fafafa #bbbbbb #fdfdfd",
          "#101820 #0c1218 #84a3c1",
          "#f2e6d9 #d5ae84 #faf5f0",
          "#1f3864 #172a4b #8ba8db",
          "#c0507f #96365e #e6b9cc",
          "#2e9c8f #23756b #a0e3db",
          "#808080 #606060 #cccccc",
          "#e6b800 #ad8a00 #ffe98f",
          "#4b7bec #164fd3 #b7caf7",
          "#99cc33 #739926 #d6ebad",
          "#0563c1 #044a91 #85c1fc",
          "#954f72 #703b56 #d8b5c7",
          "- - -"
        ],
        partial: [
          "#ffffff #bfbfbf #ffffff",
          "#000000 #000000 #999999",
          "#e7e6e6 #afabab #f5f5f5",
          "#44546a #333f50 #adb9ca",
          "#336699 #264c73 #a3c2e0",
          "#ed7d31 #c55a11 #f8cbad",
          "#a5a5a5 #7c7c7c #dbdbdb",
          "#ffc000 #bf9000 #ffe699",
          "#5b9bd5 #2e75b6 #bdd7ee",
          "#70ad47 #548235 #c5e0b4",
          "#0563c1 #044a91 #85c1fc",
          "#954f72 #703b56 #d8b5c7",
          "- - -"
        ],
        office: [
          "#ffffff #bfbfbf #ffffff",
          "#000000 #000000 #999999",
          "#e7e6e6 #afabab #f5f5f5",
          "#44546a #333f50 #adb9ca",
          "#4472c4 #2f5597 #b4c7e7",
          "#ed7d31 #c55a11 #f8cbad",
          "#a5a5a5 #7c7c7c #dbdbdb",
          "#ffc000 #bf9000 #ffe699",
          "#5b9bd5 #2e75b6 #bdd7ee",
          "#70ad47 #548235 #c5e0b4",
          "#0563c1 #044a91 #85c1fc",
          "#954f72 #703b56 #d8b5c7",
          "- - -"
        ],
      };
      const pass = JSON.stringify(withOwn) === JSON.stringify(EXPECTED.own) && JSON.stringify(withPartial) === JSON.stringify(EXPECTED.partial) && JSON.stringify(withOffice) === JSON.stringify(EXPECTED.office) && JSON.stringify(withoutTheme) === JSON.stringify(EXPECTED.office);
      return { pass, notes: JSON.stringify({ withOwn, withPartial, withOffice, withoutTheme }) };
    },
  });

  cases.push({
    id: 'gridImport_indexed_rgb_gradient_and_automatic_colours_of_fills_texts_and_lines',
    description: 'Les autres façons d\'écrire une couleur : indexée (palette de base, 64 et 65 = texte et fond du système, hors palette = aucune), rgb (le canal alpha est ignoré), « automatique » (aucune), dégradé (sa première couleur), motif non plein (aucun fond) ; pour le texte (noir = pas de couleur) et pour les traits (le gris de départ #777777 = pas de couleur choisie)',
    run: async () => {
      const fills = [
        SOLID('indexed="2"'), SOLID('indexed="22"'), SOLID('indexed="63"'), SOLID('indexed="64"'), SOLID('indexed="65"'), SOLID('indexed="66"'), SOLID('indexed="99"'),
        SOLID('rgb="FF336699"'), SOLID('rgb="80123456"'), SOLID('auto="1"'),
        '<fill><gradientFill degree="90"><stop position="0"><color rgb="FF00FF00"/></stop><stop position="1"><color rgb="FF0000FF"/></stop></gradientFill></fill>',
        '<fill><patternFill patternType="lightGray"><fgColor rgb="FFFF0000"/><bgColor indexed="64"/></patternFill></fill>',
        '<fill><patternFill patternType="solid"/></fill>',
      ].map(fill => ({ fill }));
      const fonts = [
        FONT('<color theme="4" tint="0.39997558519241921"/>'), FONT('<color indexed="10"/>'), FONT('<color rgb="FF00B050"/>'), FONT('<color indexed="64"/>'), FONT('<color auto="1"/>'),
        FONT('<color indexed="99"/>'), FONT('<color theme="12"/>'), FONT('<color rgb="FF000000"/>'), FONT('<color rgb="FFC00000"/>', '<b/><i/><strike/><u/>', 18), FONT('', '<u val="none"/>'),
      ].map(font => ({ font }));
      const line = (side, style, color) => `<${side} style="${style}">${color}</${side}>`;
      const borders = [
        `<border>${line('left', 'thin', '<color rgb="FF777777"/>')}${line('right', 'medium', '<color indexed="10"/>')}${line('top', 'thin', '<color theme="4" tint="-0.249977111117893"/>')}${line('bottom', 'none', '<color rgb="FFFF0000"/>')}<diagonal/></border>`,
        `<border>${line('left', 'thin', '<color auto="1"/>')}<right/>${line('top', 'dashed', '<color rgb="FF00FF00"/>')}${line('bottom', 'thin', '')}<diagonal/></border>`,
      ].map(border => ({ border }));
      const out = await importModel(lookSpec([fills, fonts, borders]));
      const digest = digestOf(out.model);
      // Colonne, étendue, fond, alignement, alignement vertical, traits (haut gauche bas droite), contenu : trois lignes (fonds, textes, traits).
      const EXPECTED = [
        "0 1x1 #ff0000 - middle . . . . x | 1 1x1 #c0c0c0 - middle . . . . x | 2 1x1 #333333 - middle . . . . x | 3 1x1 #000000 - middle . . . . x | 4 1x1 #ffffff - middle . . . . x | 5 1x1 - - middle . . . . x | 6 1x1 - - middle . . . . x | 7 1x1 #336699 - middle . . . . x | 8 1x1 #123456 - middle . . . . x | 9 1x1 - - middle . . . . x | 10 1x1 #00ff00 - middle . . . . x | 11 1x1 - - middle . . . . x | 12 1x1 - - middle . . . . x",
        "0 1x1 - - middle . . #2f5597 . <span style=\"color: #8faadc\">x</span> | 1 1x1 - - middle . . #00ff00 . <span style=\"color: #ff0000\">x</span> | 2 1x1 - - middle . . . . <span style=\"color: #00b050\">x</span> | 3 1x1 - - middle . . . . x | 4 1x1 - - middle . . . . x | 5 1x1 - - middle . . . . x | 6 1x1 - - middle . . . . x | 7 1x1 - - middle . . . . x | 8 1x1 - - middle . . . . <span style=\"color: #c00000; font-size: 18pt\"><strong><em><u><s>x</s></u></em></strong></span> | 9 1x1 - - middle . . . . x | 10 1x1 - - middle . . . .  | 11 1x1 - - middle . . . .  | 12 1x1 - - middle . . . . ",
        "0 1x1 - - middle #2f5597 . . #ff0000 x | 1 1x1 - - middle #00ff00 #ff0000 #000000 . x | 2 1x1 - - middle . . . .  | 3 1x1 - - middle . . . .  | 4 1x1 - - middle . . . .  | 5 1x1 - - middle . . . .  | 6 1x1 - - middle . . . .  | 7 1x1 - - middle . . . .  | 8 1x1 - - middle . . . .  | 9 1x1 - - middle . . . .  | 10 1x1 - - middle . . . .  | 11 1x1 - - middle . . . .  | 12 1x1 - - middle . . . . "
      ];
      return { pass: JSON.stringify(digest) === JSON.stringify(EXPECTED), notes: JSON.stringify({ digest }) };
    },
  });

  cases.push({
    id: 'gridImport_cell_contents_by_kind_links_rich_text_formulas_errors_and_styled_empty_cells',
    description: 'Le contenu d\'une case selon sa sorte : pourcentage et date au format de la case, booléen, erreur, formule (son résultat), lien simple, lien sur du texte riche, adresse refusée, texte riche (barré, italique, souligné, taille), alignements justifié / réparti / centré sur la sélection / répété ; une case vide mais mise en forme compte dans l\'étendue (pas une case vide sans fond ni trait)',
    run: async () => {
      const spec = {
        numFmts: { 165: '0.00%', 166: 'd mmm yyyy' },
        fills: ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>', SOLID('rgb="FFFFCC00"')],
        borders: ['<border><left/><right/><top/><bottom/><diagonal/></border>', `<border><left/><right/><top/><bottom style="thin"><color rgb="FF0000FF"/></bottom><diagonal/></border>`],
        xfs: [{}, { numFmtId: 165 }, { numFmtId: 166 }, { align: 'horizontal="justify"' }, { align: 'horizontal="distributed"' }, { align: 'horizontal="centerContinuous"' }, { align: 'horizontal="fill"' }, { fillId: 2 }, { numFmtId: 165, align: 'horizontal="right"' }, { borderId: 1 }],
        sheets: [{
          name: 'Contenus',
          links: [{ ref: 'G1', url: 'https://example.org/page' }, { ref: 'H1', url: 'https://example.org/riche' }, { ref: 'I1', url: 'javascript:alert(1)' }],
          rows: [
            [{ v: 0.256, s: 1 }, { v: 46298, s: 2 }, true, { v: '#N/A', t: 'e' }, { v: 'ABC', f: 'UPPER("abc")' }, { v: 7, f: '3+4' }, 'lien simple',
              { rich: [{ t: 'lien ' }, { t: 'riche', rPr: '<b/><strike/>' }] }, 'dangereux', { rich: [{ t: 'a ', rPr: '<i/>' }, { t: 'b ', rPr: '<u/><sz val="16"/><color rgb="FFFF0000"/>' }, { t: 'c', rPr: '<strike/><color theme="4"/>' }] }],
            [{ v: 'justifié', s: 3 }, { v: 'réparti', s: 4 }, { v: 'centré', s: 5 }, { v: 'répété', s: 6 }, null, null, null, null, null, { v: 'fin', s: 8 }],
            [null, null, null, null, { s: 7 }, { s: 9 }, null, null, null, null, { s: 1 }],
            [{ v: 'fin de feuille' }],
          ],
        }],
      };
      const out = await importModel(spec);
      const digest = digestOf(out.model);
      const EXPECTED = [
        "0 1x1 - right middle . . . . 25,60% | 1 1x1 - right middle . . . . 3 oct. 2026 | 2 1x1 - center middle . . . . VRAI | 3 1x1 - center middle . . . . #N/A | 4 1x1 - - middle . . . . ABC | 5 1x1 - right middle . . . . 7 | 6 1x1 - - middle . . . . <a href=\"https://example.org/page\">lien simple</a> | 7 1x1 - - middle . . . . <a href=\"https://example.org/riche\">lien </a><a href=\"https://example.org/riche\"><strong><s>riche</s></strong></a> | 8 1x1 - - middle . . . . dangereux | 9 1x1 - - middle . . . . <em>a </em><span style=\"color: #ff0000; font-size: 16pt\"><u>b </u></span><span style=\"color: #4472c4\"><s>c</s></span>",
        "0 1x1 - justify middle . . . . justifié | 1 1x1 - justify middle . . . . réparti | 2 1x1 - center middle . . . . centré | 3 1x1 - - middle . . . . répété | 4 1x1 - - middle . . . .  | 5 1x1 - - middle . . . .  | 6 1x1 - - middle . . . .  | 7 1x1 - - middle . . . .  | 8 1x1 - - middle . . . .  | 9 1x1 - right middle . . . . fin",
        "0 1x1 - - middle . . . .  | 1 1x1 - - middle . . . .  | 2 1x1 - - middle . . . .  | 3 1x1 - - middle . . . .  | 4 1x1 #ffcc00 - middle . . . .  | 5 1x1 - - middle . . #0000ff .  | 6 1x1 - - middle . . . .  | 7 1x1 - - middle . . . .  | 8 1x1 - - middle . . . .  | 9 1x1 - - middle . . . . ",
        "0 1x1 - - middle . . . . fin de feuille | 1 1x1 - - middle . . . .  | 2 1x1 - - middle . . . .  | 3 1x1 - - middle . . . .  | 4 1x1 - - middle . . . .  | 5 1x1 - - middle #0000ff . . .  | 6 1x1 - - middle . . . .  | 7 1x1 - - middle . . . .  | 8 1x1 - - middle . . . .  | 9 1x1 - - middle . . . . "
      ];
      return { pass: JSON.stringify(digest) === JSON.stringify(EXPECTED) && out.rows === 4 && out.cols === 10, notes: JSON.stringify({ digest, rows: out.rows, cols: out.cols }) };
    },
  });

  cases.push({
    id: 'gridImport_sheet_choice_defaults_sizes_and_the_errors_that_say_why',
    description: 'Le rang de feuille demandé est ramené dans les feuilles visibles (trop grand : la dernière ; négatif ou absent : la première), la langue inconnue vaut le français, les largeurs et hauteurs par défaut de la feuille servent aux colonnes et lignes sans mesure, et les erreurs disent pourquoi (aucune feuille, aucune case, aucune case visible, trop grande avec ses mesures)',
    run: async () => {
      const book = { sheets: [{ name: 'Un', rows: [['a', 'b']] }, { name: 'Deux', state: 'hidden', rows: [['caché']] }, { name: 'Trois', rows: [['c'], ['d'], ['e']] }] };
      const names = [];
      for (const sheetIndex of [undefined, -3, 0, 1, 2, 99, Number.NaN]) names.push(sheetIndex + ' -> ' + (await importModel(book, { sheetIndex })).sheetName);
      const english = await importModel({ sheets: [{ name: 'Un', rows: [[1234.5, true]] }] }, { lang: 'en' });
      const other = await importModel({ sheets: [{ name: 'Un', rows: [[1234.5, true]] }] }, { lang: 'de' });
      const sized = await importModel({ sheets: [{ name: 'Un', defaultColWidth: 20, defaultRowHeight: 30, rows: [['a', 'b'], ['c', 'd']], cols: [{ min: 2, max: 2, width: 3 }], rowMeta: { 2: { ht: 60 } } }] });
      let tooBig = null;
      try { await importModel({ sheets: [{ name: 'Large', rows: [Array.from({ length: 1001 }, () => 'x')] }] }); } catch (e) { tooBig = [e.code, e.rows, e.cols, e.maxRows, e.maxCols, e.maxCells].join(','); }
      const errors = {
        noSheet: await importError({ sheets: [] }),
        noCell: await importError({ sheets: [{ name: 'Vide', rows: [[null]] }] }),
        nothingShown: await importError({ sheets: [{ name: 'Masquée', rows: [['x']], rowMeta: { 1: { hidden: true } } }] }),
        columnHidden: await importError({ sheets: [{ name: 'Masquée', rows: [['x']], cols: [{ min: 1, max: 1, hidden: true }] }] }),
      };
      const got = {
        names, english: digestOf(english.model), other: digestOf(other.model),
        sized: [sized.model.cols.join(','), sized.model.rows.map(row => row.height).join(',')].join(' / '), tooBig, errors,
      };
      const EXPECTED = {
        "names": [
          "undefined -> Un",
          "-3 -> Un",
          "0 -> Un",
          "1 -> Trois",
          "2 -> Trois",
          "99 -> Trois",
          "NaN -> Un"
        ],
        "english": [
          "0 1x1 - right middle . . . . 1234.5 | 1 1x1 - center middle . . . . TRUE"
        ],
        "other": [
          "0 1x1 - right middle . . . . 1234,5 | 1 1x1 - center middle . . . . VRAI"
        ],
        "sized": "145,26 / 40,80",
        "tooBig": "tooBig,1,1001,2000,1000,20000",
        "errors": {
          "noSheet": "unreadable : Le classeur ne contient aucune feuille.",
          "noCell": "empty : La feuille ne contient aucune case.",
          "nothingShown": "empty : La feuille ne contient aucune case visible.",
          "columnHidden": "empty : La feuille ne contient aucune case visible."
        }
      };
      return { pass: JSON.stringify(got) === JSON.stringify(EXPECTED), notes: JSON.stringify(got) };
    },
  });

  // Les lignes sans valeur mais mises en forme (fond, trait), collées sous la dernière ligne de valeurs : un tableau dessiné jusqu'en bas. ExcelJS ne rend (eachRow) que les lignes qui ont une valeur : sans
  // elles l'import s'arrêtait à la dernière valeur et perdait le bas du tableau.
  const FORMATTED_ROWS = {
    fills: ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>', SOLID('rgb="FFFFCC00"')],
    borders: ['<border><left/><right/><top/><bottom/><diagonal/></border>', '<border><left/><right/><top/><bottom style="thin"><color rgb="FF0000FF"/></bottom><diagonal/></border>'],
    xfs: [{}, { fillId: 2 }, { borderId: 1 }, { numFmtId: 14 }],
  };
  cases.push({
    id: 'gridImport_empty_formatted_rows_right_under_the_last_value_are_imported',
    description: 'Une ligne sans valeur mais colorée ou bordée, collée sous la dernière ligne de valeurs, est importée avec son fond ou son trait (et la suite de lignes de ce genre aussi, avec ses colonnes en plus) ; la première ligne sans fond ni trait (même avec un format de date) l\'arrête, une ligne mise en forme plus bas ne vient pas',
    run: async () => {
      const spec = Object.assign({}, FORMATTED_ROWS, {
        sheets: [{
          name: 'Bas',
          rows: [
            ['Nom', 'Montant'],
            ['Alpha', 12],
            [{ s: 1 }, { s: 1 }, { s: 1 }, { s: 1 }],
            [{ s: 2 }, { s: 2 }],
            [{ s: 3 }],
            [{ s: 1 }, { s: 1 }],
          ],
        }],
      });
      const out = await importModel(spec);
      const digest = digestOf(out.model);
      // Quatre lignes : les deux de valeurs, la ligne de quatre cases jaunes (elle porte la grille à quatre colonnes), la ligne de deux cases soulignées de bleu ; la ligne dont la seule case a un format de date, sans fond ni trait, l'arrête, la ligne jaune d'après ne vient pas.
      const EXPECTED = [
        "0 1x1 - - middle . . . . Nom | 1 1x1 - - middle . . . . Montant | 2 1x1 - - middle . . . .  | 3 1x1 - - middle . . . . ",
        "0 1x1 - - middle . . . . Alpha | 1 1x1 - right middle . . . . 12 | 2 1x1 - - middle . . . .  | 3 1x1 - - middle . . . . ",
        "0 1x1 #ffcc00 - middle . . . .  | 1 1x1 #ffcc00 - middle . . . .  | 2 1x1 #ffcc00 - middle . . . .  | 3 1x1 #ffcc00 - middle . . . . ",
        "0 1x1 - - middle . . #0000ff .  | 1 1x1 - - middle . . #0000ff .  | 2 1x1 - - middle . . . .  | 3 1x1 - - middle . . . . "
      ];
      return { pass: JSON.stringify(digest) === JSON.stringify(EXPECTED) && out.rows === 4 && out.cols === 4, notes: JSON.stringify({ digest, rows: out.rows, cols: out.cols }) };
    },
  });

  cases.push({
    id: 'gridImport_formatted_rows_never_make_a_sheet_too_big_and_a_valueless_sheet_stays_empty',
    description: 'Une suite de lignes mises en forme qui ferait dépasser les limites d\'une grille (plus de 2 000 lignes, ou plus de 20 000 cases) est laissée de côté : la feuille s\'importe comme avant, sans erreur « trop grande » ; une feuille sans aucune valeur reste « sans case », même mise en forme',
    run: async () => {
      const book = rows => Object.assign({}, FORMATTED_ROWS, { sheets: [{ name: 'Bas', rows }] });
      const head = [['Nom', 'Montant'], ['Alpha', 12]];
      const tall = await importModel(book(head.concat(Array.from({ length: 2100 }, () => [{ s: 1 }, { s: 1 }]))));
      const wide = await importModel(book(head.concat(Array.from({ length: 1900 }, () => Array.from({ length: 11 }, () => ({ s: 1 }))))));
      const got = {
        tall: [tall.rows, tall.cols].join('x'),
        wide: [wide.rows, wide.cols].join('x'),
        valueless: await importError(book(Array.from({ length: 300 }, () => [{ s: 1 }, { s: 2 }]))),
      };
      const EXPECTED = { tall: '2x2', wide: '2x2', valueless: 'empty : La feuille ne contient aucune case.' };
      return { pass: JSON.stringify(got) === JSON.stringify(EXPECTED), notes: JSON.stringify(got) };
    },
  });

  // Point sécurité du 06/11 : un classeur qui se défait en bombe de compression est refusé AVANT qu'ExcelJS ne le lise (il remplirait la mémoire de l'onglet).
  cases.push({
    id: 'gridImport_a_workbook_too_heavy_or_unpacking_to_a_bomb_is_refused_before_it_is_read',
    description: 'Un classeur de plus de 100 Mo, ou dont le répertoire zip annonce plus de 600 Mo une fois défait, est refusé avec le code `fileTooBig` avant toute lecture, et le coin d\'état le dit en rouge (français et anglais) sans rien changer au document ; un classeur ordinaire s\'importe toujours',
    run: async (h) => {
      const good = await buildXlsx({ sheets: [{ name: 'Devis', rows: [['a', 'b']] }] });
      const bomb = claimUnpacked(good, GridXlsxImport.MAX_UNPACKED_BYTES + 1);
      const refused = async (buffer) => { try { await GridXlsxImport.fromArrayBuffer(buffer, { lang: 'fr' }); return null; } catch (e) { return e; } };
      const bombError = await refused(asBuffer(bomb));
      const heavyError = await refused(new ArrayBuffer(GridXlsxImport.MAX_FILE_BYTES + 1));
      const still = await GridXlsxImport.fromArrayBuffer(asBuffer(good), { lang: 'fr' });
      await settle(h);
      await h.resetEditor();
      Editor.setHTML('<p>Mon document</p>');
      await sleep(150);
      const htmlBefore = Editor.getHTML();
      const viaMenu = await importThroughMenu(h, bomb, 'bombe.xlsx');
      const before = I18n.getLang();
      I18n.setLang('en');
      let viaMenuEn;
      try { viaMenuEn = await importThroughMenu(h, bomb, 'bombe.xlsx'); } finally { I18n.setLang(before); }
      const checks = {
        bombCode: !!bombError && bombError.code === 'fileTooBig' && bombError.size > bombError.max && bombError.max === GridXlsxImport.MAX_UNPACKED_BYTES,
        heavyCode: !!heavyError && heavyError.code === 'fileTooBig' && heavyError.size === GridXlsxImport.MAX_FILE_BYTES + 1 && heavyError.max === GridXlsxImport.MAX_FILE_BYTES,
        ordinaryStillImports: still.rows === 1 && still.cols === 2,
        redInFrench: viaMenu.error && /^Ce classeur est trop volumineux pour être importé : 600,\d Mo \(au plus 600 Mo\)\.$/.test(viaMenu.status),
        redInEnglish: viaMenuEn.error && /^This workbook is too big to import: 600\.\d MB \(at most 600 MB\)\.$/.test(viaMenuEn.status),
        nothingChanged: Editor.getHTML() === htmlBefore && !GridEditor.isActive(),
      };
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, fr: viaMenu.status, en: viaMenuEn.status, bomb: bombError && { code: bombError.code, size: bombError.size }, heavy: heavyError && heavyError.code }) };
    },
  });

  // Chantier du 06/11 (fiabiliser les imports Office) : une formule dont le résultat est 0, FAUX ou vide perdait son résultat (ExcelJS le tait dans `cell.value`, seul `cell.result` le garde).
  cases.push({
    id: 'gridImport_a_formula_whose_result_is_zero_or_false_keeps_that_result',
    description: 'Une formule dont le résultat enregistré vaut 0, FAUX ou 0,00 € s\'importe avec ce résultat (et non une case vide), en français comme en anglais ; une formule au résultat texte vide reste vide, une formule au résultat non nul est inchangée',
    run: async () => {
      const spec = { xfs: [{}, { numFmtId: 4 }], sheets: [{ name: 'Zéros', rows: [[5, 5, { v: 0, f: 'A1-B1' }, { v: false, f: 'A1>B1' }, { v: '', f: '""' }, { v: 0, f: 'A1*0', s: 1 }, { v: 2, f: 'A1-B1+2' }, { v: true, f: 'A1=B1' }]] }] };
      const textsOf = out => out.model.rows[0].cells.map(cell => cell.html.replace(/<[^>]+>/g, ''));
      const fr = textsOf(await importModel(spec));
      const en = textsOf(await importModel(spec, { lang: 'en' }));
      const FR = ['5', '5', '0', 'FAUX', '', '0,00', '2', 'VRAI'];
      const EN = ['5', '5', '0', 'FALSE', '', '0.00', '2', 'TRUE'];
      return { pass: JSON.stringify(fr) === JSON.stringify(FR) && JSON.stringify(en) === JSON.stringify(EN), notes: JSON.stringify({ fr, en }) };
    },
  });

  // Les classeurs d'openpyxl, de pandas et de leurs semblables écrivent leurs dessins, commentaires et tableaux autrement qu'Excel (espace de noms sans préfixe, cibles absolues « /xl/... ») : ExcelJS les
  // refuse comme illisibles alors qu\'ils sont valides. `objects` : ceux qu'on ajoute au classeur de base, parmi 'image', 'comment', 'table'.
  async function withOpenpyxlObjects(bytes, objects) {
    await ExportCommon.ensureJsZipLoaded();
    const zip = await JSZip.loadAsync(bytes);
    const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const rels = [];
    let tags = '';
    const type = name => `${REL}/${name}`;
    const addRel = (name, target) => { rels.push(`<Relationship Type="${type(name)}" Target="${target}" Id="rId${rels.length + 1}"/>`); return `rId${rels.length}`; };
    let types = (await zip.file('[Content_Types].xml').async('string')).replace('</Types>', '<Default Extension="png" ContentType="image/png"/></Types>');
    if (objects.includes('image')) {
      const id = addRel('drawing', '/xl/drawings/drawing1.xml');
      tags += `<drawing xmlns:r="${REL}" r:id="${id}"/>`;
      zip.file('xl/drawings/drawing1.xml', `<wsDr xmlns="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing"><oneCellAnchor><from><col>4</col><colOff>0</colOff><row>1</row><rowOff>0</rowOff></from><ext cx="1143000" cy="571500"/><pic><nvPicPr><cNvPr id="1" name="Image 1" descr="Picture"/><cNvPicPr/></nvPicPr><blipFill><a:blip xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${REL}" cstate="print" r:embed="rId1"/><a:stretch xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:fillRect/></a:stretch></blipFill><spPr><a:prstGeom xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" prst="rect"/></spPr></pic><clientData/></oneCellAnchor></wsDr>`);
      zip.file('xl/drawings/_rels/drawing1.xml.rels', `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Type="${type('image')}" Target="/xl/media/image1.png" Id="rId1"/></Relationships>`);
      zip.file('xl/media/image1.png', PNG, { base64: true });
      types = types.replace('</Types>', '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>');
    }
    if (objects.includes('comment')) {
      addRel('comments', '/xl/comments/comment1.xml');
      const vml = addRel('vmlDrawing', '/xl/drawings/commentsDrawing1.vml');
      tags += `<legacyDrawing xmlns:r="${REL}" r:id="${vml}"/>`;
      zip.file('xl/comments/comment1.xml', '<comments xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><authors><author>moi</author></authors><commentList><comment ref="B1" authorId="0" shapeId="0"><text><t>note</t></text></comment></commentList></comments>');
      zip.file('xl/drawings/commentsDrawing1.vml', '<xml xmlns:v="urn:schemas-microsoft-com:vml"><v:shape id="s1" type="#_x0000_t202"/></xml>');
      types = types.replace('</Types>', '<Override PartName="/xl/comments/comment1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.comments+xml"/></Types>');
    }
    if (objects.includes('table')) {
      const id = addRel('table', '/xl/tables/table1.xml');
      tags += `<tableParts xmlns:r="${REL}" count="1"><tablePart r:id="${id}"/></tableParts>`;
      zip.file('xl/tables/table1.xml', '<table xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" id="1" name="Tableau1" displayName="Tableau1" ref="A1:B2"><autoFilter ref="A1:B2"/><tableColumns count="2"><tableColumn id="1" name="a"/><tableColumn id="2" name="b"/></tableColumns><tableStyleInfo name="TableStyleMedium9" showRowStripes="1"/></table>');
      types = types.replace('</Types>', '<Override PartName="/xl/tables/table1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml"/></Types>');
    }
    zip.file('[Content_Types].xml', types);
    zip.file('xl/worksheets/_rels/sheet1.xml.rels', `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`);
    const sheet = await zip.file('xl/worksheets/sheet1.xml').async('string');
    zip.file('xl/worksheets/sheet1.xml', sheet.replace('</worksheet>', tags + '</worksheet>'));
    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  }

  cases.push({
    id: 'gridImport_a_valid_workbook_with_pictures_comments_or_tables_written_by_openpyxl_is_read_not_refused',
    description: 'Un classeur valide dont les dessins, commentaires et tableaux sont écrits à la façon d\'openpyxl (espace de noms sans préfixe, cibles absolues) s\'importe avec les mêmes cases que le classeur sans eux, que ce soit une image, un commentaire, un tableau Excel ou les trois ensemble ; un fichier qui n\'est pas un classeur reste « illisible »',
    run: async () => {
      const spec = { sheets: [{ name: 'Données', rows: [['a', 'b'], ['c', { v: 12.5 }]] }] };
      const base = await buildXlsx(spec);
      const textsOf = out => out.model.rows.map(row => row.cells.map(cell => cell.html.replace(/<[^>]+>/g, '')).join('|')).join(' / ');
      const read = async (objects) => {
        try { return textsOf(await GridXlsxImport.fromArrayBuffer(asBuffer(await withOpenpyxlObjects(base, objects)), { lang: 'fr' })); } catch (e) { return 'ERREUR ' + e.code; }
      };
      const WANT = 'a|b / c|12.5';
      const got = { plain: await read([]), image: await read(['image']), comment: await read(['comment']), table: await read(['table']), all: await read(['image', 'comment', 'table']) };
      const notAWorkbook = await (async () => { const z = new JSZip(); z.file('bonjour.txt', 'pas un classeur'); return z.generateAsync({ type: 'uint8array' }); })();
      let garbage = null;
      try { await GridXlsxImport.fromArrayBuffer(asBuffer(notAWorkbook), { lang: 'fr' }); } catch (e) { garbage = e.code; }
      const bad = Object.keys(got).filter(k => got[k] !== WANT.replace('12.5', '12,5'));
      return { pass: !bad.length && garbage === 'unreadable', notes: JSON.stringify({ got, bad, garbage }) };
    },
  });

  // Le compte rendu de l'import (choix d'Antoine du 06/11, « Oui, comme pour PowerPoint ») : ce que le classeur avait et que la grille n'a pas repris tel quel. Un classeur « comme Excel l'écrit »
  // (dessin et commentaires préfixés, cibles relatives) avec de tout : 2 formules, 1 règle conditionnelle, 2 images, 1 graphique, 1 forme, 2 commentaires, 1 ligne et 1 colonne masquées,
  // 1 motif et 1 dégradé de fond.
  async function withExcelObjects(bytes) {
    await ExportCommon.ensureJsZipLoaded();
    const zip = await JSZip.loadAsync(bytes);
    const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const XDR = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing';
    const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
    const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const anchor = inner => `<xdr:oneCellAnchor><xdr:from><xdr:col>5</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>1</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="100000" cy="100000"/>${inner}<xdr:clientData/></xdr:oneCellAnchor>`;
    const pic = id => anchor(`<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${id}" name="Image ${id}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic>`);
    const chart = anchor(`<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="5" name="Graphique 1"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rId2"/></a:graphicData></a:graphic></xdr:graphicFrame>`);
    const shape = anchor(`<xdr:sp macro="" textlink=""><xdr:nvSpPr><xdr:cNvPr id="6" name="Zone de texte 1"/><xdr:cNvSpPr txBox="1"/></xdr:nvSpPr><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr><xdr:txBody><a:bodyPr/><a:p><a:r><a:t>note</a:t></a:r></a:p></xdr:txBody></xdr:sp>`);
    zip.file('xl/drawings/drawing1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="${XDR}" xmlns:a="${A}" xmlns:r="${REL}">${pic(2)}${pic(3)}${chart}${shape}</xdr:wsDr>`);
    zip.file('xl/drawings/_rels/drawing1.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/image" Target="../media/image1.png"/><Relationship Id="rId2" Type="${REL}/chart" Target="../charts/chart1.xml"/></Relationships>`);
    zip.file('xl/media/image1.png', PNG, { base64: true });
    zip.file('xl/charts/chart1.xml', '<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart><c:plotArea><c:layout/></c:plotArea></c:chart></c:chartSpace>');
    zip.file('xl/comments1.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><comments xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><authors><author>moi</author></authors><commentList><comment ref="A1" authorId="0"><text><r><t>un</t></r></text></comment><comment ref="B1" authorId="0"><text><r><t>deux</t></r></text></comment></commentList></comments>');
    zip.file('xl/drawings/vmlDrawing1.vml', '<xml xmlns:v="urn:schemas-microsoft-com:vml"><v:shape id="s1" type="#_x0000_t202"/></xml>');
    zip.file('xl/worksheets/_rels/sheet1.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/drawing" Target="../drawings/drawing1.xml"/><Relationship Id="rId2" Type="${REL}/comments" Target="../comments1.xml"/><Relationship Id="rId3" Type="${REL}/vmlDrawing" Target="../drawings/vmlDrawing1.vml"/></Relationships>`);
    const types = (await zip.file('[Content_Types].xml').async('string')).replace('</Types>', '<Default Extension="png" ContentType="image/png"/><Default Extension="vml" ContentType="application/vnd.openxmlformats-officedocument.vmlDrawing"/><Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/><Override PartName="/xl/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/><Override PartName="/xl/comments1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.comments+xml"/></Types>');
    zip.file('[Content_Types].xml', types);
    const sheet = await zip.file('xl/worksheets/sheet1.xml').async('string');
    const cf = '<conditionalFormatting sqref="B2:B3"><cfRule type="cellIs" priority="1" operator="greaterThan"><formula>1</formula></cfRule></conditionalFormatting>';
    zip.file('xl/worksheets/sheet1.xml', sheet.replace('</sheetData>', '</sheetData>' + cf).replace('</worksheet>', `<drawing r:id="rId1"/><legacyDrawing r:id="rId3"/></worksheet>`));
    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  }
  async function withNotice(fn) {
    const before = Dialogs.notice;
    const told = [];
    Dialogs.notice = async (opts) => { told.push(opts); };
    try { await fn(); } finally { Dialogs.notice = before; }
    return told;
  }

  cases.push({
    id: 'gridImport_the_report_says_what_the_workbook_had_that_the_grid_did_not_take',
    description: 'Un classeur qui a de tout (2 formules, 1 règle conditionnelle, 2 images, 1 graphique, 1 forme, 2 commentaires, 1 ligne et 1 colonne masquées, 1 motif et 1 dégradé de fond) rend un compte rendu à dix genres, dans l\'ordre, que la fenêtre dit en français puis en anglais avec les bons pluriels ; un classeur ordinaire n\'ouvre aucune fenêtre ; le classeur refusé comme illisible par ExcelJS est compté pareil (les objets sont comptés dans le fichier)',
    run: async (h) => {
      const spec = {
        fills: ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>', '<fill><patternFill patternType="lightGrid"><fgColor rgb="FF0000FF"/></patternFill></fill>',
          '<fill><gradientFill degree="90"><stop position="0"><color rgb="FFFF0000"/></stop><stop position="1"><color rgb="FF0000FF"/></stop></gradientFill></fill>'],
        xfs: [{}, { fillId: 2 }, { fillId: 3 }],
        sheets: [{
          name: 'Tout',
          cols: [{ min: 4, max: 4, hidden: true }],
          rowMeta: { 5: { hidden: true } },
          rows: [['a', { v: 3, f: '1+2' }, { v: 'x', s: 1 }, 'caché', { v: 'y', s: 2 }], ['b', { v: 'ab', f: 'A1&A2' }, 'z'], ['c', 5, 'w'], ['d', 6, 'v'], ['masquée', 1, 1]],
        }],
      };
      const bytes = await withExcelObjects(await buildXlsx(spec));
      const out = await GridXlsxImport.fromArrayBuffer(asBuffer(bytes), { lang: 'fr' });
      const KEYS = [['formulas', 2], ['conditional', 1], ['images', 2], ['charts', 1], ['shapes', 1], ['comments', 2], ['hiddenRows', 1], ['hiddenCols', 1], ['patterns', 1], ['gradients', 1]];
      const modelOk = JSON.stringify(out.report.map(item => [item.key, item.n])) === JSON.stringify(KEYS);
      const plain = await GridXlsxImport.fromArrayBuffer(asBuffer(await buildXlsx({ sheets: [{ name: 'Simple', rows: [['a', 1]] }] })), { lang: 'fr' });
      // Les traits et le texte tourné : trois cases au trait épais, pointillé ou double (la quatrième à trait fin n'est pas comptée), deux au texte tourné.
      const styled = await importModel({
        borders: ['<border><left/><right/><top/><bottom/><diagonal/></border>', '<border><left/><right/><top/><bottom style="thick"><color rgb="FF000000"/></bottom><diagonal/></border>', '<border><left style="dotted"><color rgb="FF000000"/></left><right/><top/><bottom/><diagonal/></border>',
          '<border><left/><right/><top style="double"><color rgb="FF000000"/></top><bottom/><diagonal/></border>', '<border><left/><right/><top/><bottom style="thin"><color rgb="FF000000"/></bottom><diagonal/></border>'],
        xfs: [{}, { borderId: 1 }, { borderId: 2 }, { borderId: 3 }, { borderId: 4 }, { align: 'textRotation="90"' }, { align: 'textRotation="255"' }],
        sheets: [{ name: 'Traits', rows: [[{ v: 'a', s: 1 }, { v: 'b', s: 2 }, { v: 'c', s: 3 }, { v: 'd', s: 4 }, { v: 'e', s: 5 }, { v: 'f', s: 6 }]] }],
      });
      const styledReport = JSON.stringify(styled.report.map(item => [item.key, item.n]));
      // Le même classeur avec des dessins à la façon d'openpyxl : ExcelJS le refuse, la lecture de repli compte pourtant les mêmes objets.
      const refused = await GridXlsxImport.fromArrayBuffer(asBuffer(await withOpenpyxlObjects(await buildXlsx({ sheets: [{ name: 'Simple', rows: [['a', 1]] }] }), ['image', 'comment'])), { lang: 'fr' });
      await settle(h);
      await h.resetEditor();
      const fr = await withNotice(() => importThroughMenu(h, bytes, 'tout.xlsx'));
      const none = await withNotice(() => importThroughMenu(h, null, 'rien.xlsx'));
      await settle(h);
      await h.resetEditor();
      const before = I18n.getLang();
      I18n.setLang('en');
      let en;
      try { en = await withNotice(() => importThroughMenu(h, bytes, 'tout.xlsx')); } finally { I18n.setLang(before); }
      const FR = [
        'Ce que l’import n’a pas repris tel quel',
        'Le classeur est importé. Il avait ceci, que la grille n’a pas pu reprendre tel quel :\n• 2 formules remplacées par leur résultat\n• 1 règle de mise en forme conditionnelle non reprise\n• 2 images non reprises\n• 1 graphique non repris\n• 1 forme ou zone de texte non reprise\n• 2 commentaires non repris\n• 1 ligne masquée non reprise\n• 1 colonne masquée non reprise\n• 1 case dont le motif de fond n’est pas repris\n• 1 case dont le dégradé de fond est remplacé par sa première couleur',
      ];
      const EN = [
        'What the import did not carry over as is',
        'The workbook is imported. It had the following, which the grid could not carry over as is:\n• 2 formulas replaced by their results\n• 1 conditional formatting rule not imported\n• 2 pictures not imported\n• 1 chart not imported\n• 1 shape or text box not imported\n• 2 comments not imported\n• 1 hidden row not imported\n• 1 hidden column not imported\n• 1 cell whose background pattern is not imported\n• 1 cell whose background gradient is replaced by its first color',
      ];
      const checks = {
        modelOk,
        plainSaysNothing: plain.report.length === 0,
        stylesCounted: styledReport === JSON.stringify([['borderStyles', 3], ['rotated', 2]]),
        refusedStillCounted: JSON.stringify(refused.report.map(item => [item.key, item.n])) === JSON.stringify([['images', 1], ['comments', 1]]),
        oneWindowInFrench: fr.length === 1 && JSON.stringify([fr[0].title, fr[0].message]) === JSON.stringify(FR),
        oneWindowInEnglish: en.length === 1 && JSON.stringify([en[0].title, en[0].message]) === JSON.stringify(EN),
        noWindowWithoutFile: none.length === 0,
      };
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, report: out.report, fr: fr[0] && fr[0].message, en: en[0] && en[0].message }) };
    },
  });

  // Choix d'Antoine du 06/11 (« Police, exposant, retrait, trait ») : la police des cases (sauf celle de départ du classeur, qui est la plus courante), l'exposant et l'indice, le retrait.
  cases.push({
    id: 'gridImport_font_superscript_subscript_and_indent_of_the_workbook_come_with_it',
    description: 'La police d\'une case ou d\'une plage de texte riche qui n\'est pas celle de départ du classeur (la plus courante) s\'écrit en font-family, celle de départ jamais ; un nom de police qui ouvrirait une valeur CSS est laissé ; l\'exposant et l\'indice deviennent <sup> et <sub> ; le retrait d\'une case alignée à gauche (7,5 pt le cran) s\'écrit en data-indent-left et padding-left, celui d\'une case alignée à droite ou au centre n\'est pas repris ; et la grille ouverte dans l\'éditeur garde tout',
    run: async (h) => {
      const font = (name, extra) => `<font>${extra || ''}<sz val="11"/><color theme="1"/><name val="${name}"/><family val="2"/></font>`;
      const spec = {
        fonts: [font('Calibri'), font('Times New Roman'), font('Evil\';x'), font('Calibri', '<vertAlign val="superscript"/>'), font('Calibri', '<vertAlign val="subscript"/>')],
        xfs: [{}, { fontId: 1 }, { fontId: 2 }, { fontId: 3 }, { fontId: 4 }, { align: 'horizontal="left" indent="2"' }, { align: 'horizontal="right" indent="1"' }, { align: 'horizontal="center" indent="1"' }, { align: 'indent="1"' }],
        sheets: [{
          name: 'Polices',
          rows: [
            [{ v: 'Calibri' }, { v: 'Times', s: 1 }, { v: 'Piège', s: 2 }, { v: 'm2', s: 3 }, { v: 'H2O', s: 4 }],
            [{ rich: [{ t: 'a ' }, { t: 'rouge', rPr: '<b/><sz val="11"/><color rgb="FFFF0000"/><rFont val="Courier New"/>' }, { t: ' b' }] }, { v: 'gauche', s: 5 }, { v: 'droite', s: 6 }, { v: 'centre', s: 7 }, { v: 'standard', s: 8 }],
            [{ v: 'Un autre Calibri' }, { v: 'et un autre' }, { v: 'et encore' }],
          ],
        }],
      };
      const out = await importModel(spec);
      const htmls = out.model.rows.map(row => row.cells.map(cell => cell.html));
      const cellOf = (r, c) => out.model.rows[r].cells[c];
      const html = out.html;
      const checks = {
        startFontNotWritten: htmls[0][0] === 'Calibri' && htmls[2].every(t => !/font-family/.test(t)),
        otherFontWritten: /font-family: 'Times New Roman'/.test(htmls[0][1]),
        unsafeNameLeft: !/Evil/.test(html),
        superAndSub: htmls[0][3] === '<sup>m2</sup>' && htmls[0][4] === '<sub>H2O</sub>',
        richRunKeepsItsFont: /a <span style="color: #ff0000; font-family: 'Courier New'"><strong>rouge<\/strong><\/span> b/.test(htmls[1][0]),
        indentLeft: cellOf(1, 1).indent === 15 && /<p data-indent-left="15" style="padding-left: 15pt">gauche/.test(html),
        indentRightOrCenterIgnored: !cellOf(1, 2).indent && !cellOf(1, 3).indent,
        indentStandardText: cellOf(1, 4).indent === 7.5 && /<p data-indent-left="7.5" style="padding-left: 7.5pt">standard/.test(html),
      };
      // Dans l'éditeur : la police, l'exposant, l'indice et le retrait sont encore là après le chargement.
      await settle(h);
      await h.resetEditor();
      const bytes = await buildXlsx(spec);
      await importThroughMenu(h, bytes, 'polices.xlsx');
      await sleep(300);
      const editorHtml = Editor.getHTML();
      checks.editorKeepsIt = /font-family: (?:'|&quot;)Times New Roman/.test(editorHtml) && /<sup>m2<\/sup>/.test(editorHtml) && /<sub>H2O<\/sub>/.test(editorHtml) && /data-indent-left="15"/.test(editorHtml) && !/Evil/.test(editorHtml);
      await settle(h);
      return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, htmls, indents: out.model.rows[1].cells.map(c => c.indent), editor: editorHtml.slice(editorHtml.indexOf('gauche') - 160, editorHtml.indexOf('gauche') + 20) }) };
    },
  });

  // Un classeur fabriqué ici, pour les essais qui l'enrichissent d'objets (le banc des graphiques importés, dev-tests/verify-import-charts-bench.mjs).
  window.GridFixtures = { buildXlsx };
  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.gridImport = cases;
})();
