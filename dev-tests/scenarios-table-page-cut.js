// Suite "tablePageCut" - un tableau se coupe ENTRE deux lignes au saut de page, jamais au milieu d'une ligne : aperçu de l'éditeur, Lecture, PDF et Word
// (demande d'Antoine, 2026-10-01 : « bug d'affichage cf screen un tableau ne se coupe pas au moment du saut de page », modèle « Annexe 7 : Fiche mission »).
//
// Ce que montrait la capture : la bande de saut de page de l'éditeur recouvrait trois lignes du tableau. L'aperçu ne savait couper qu'ENTRE deux blocs, et un tableau en est un :
// il restait sur la page où sa plus grande partie tient et la couture tombait derrière lui ; celle d'avant (calculée avant qu'une police, une bulle de variable ou une image ne
// change la taille du contenu) ne suivait pas non plus. Le PDF coupait une ligne en deux (pdfmake coupe au pixel) et le Word aussi (une ligne peut s'étendre sur deux pages).
//
// La règle (js/table-page-cut.js), la même partout : la ligne qui ne tient pas dans la place restante ouvre la page suivante avec tout ce qui la suit. L'éditeur et la Lecture posent
// la couture sur le haut de cette ligne et la descendent d'autant (rembourrage haut de ses cases, par une feuille de style : le document enregistré n'en sait rien) ; le PDF passe
// dontBreakRows à pdfmake ; le Word met cantSplit sur chaque ligne. Hors règle, le tableau garde son ancien comportement : une ligne plus haute que 90 % de la page (pdfmake la ferait
// DISPARAÎTRE avec dontBreakRows), un tableau dans une colonne, une grille.
//
// Cases fusionnées sur plusieurs lignes (Antoine, 04/10, « Complète » : « une case fusionnée en hauteur reste sur une page, ses lignes passent ensemble ») : les lignes qu'une case lie forment un
// GROUPE que la page ne sépare jamais, il ouvre la page suivante en entier quand il ne tient pas. L'éditeur et la Lecture le comptent comme une seule ligne (TablePageCut.unitsOf) ; le PDF en fait
// UNE ligne de son tableau, dont un tableau imbriqué porte les cases fusionnées (pdfmake perd le texte d'une case fusionnée avec dontBreakRows) ; le Word garde chaque ligne du groupe, sauf la
// dernière, avec la suivante (keepNext). Un groupe plus haut que 90 % de la page garde l'ancien comportement.
//
// Pour que les verdicts ne dépendent pas des polices de la machine, la coupure est CALIBRÉE sur des mesures : la hauteur de la page est réglée pour que la coupure tombe à la moitié de
// la tranche d'une ligne choisie (à une demi-ligne de toute arête, ni l'arrondi ni une police un peu différente ne la déplacent d'une ligne). Le PDF, lui, se juge à ce que pdf.js
// y lit : chaque ligne de texte porte un jeton « R07L1 » (ligne 07, ligne de texte 1) et une ligne de tableau coupée en deux a des jetons sur deux pages.
(function () {
  const cases = [];

  // --- Fixtures ---
  const token = (row, line) => 'R' + String(row).padStart(2, '0') + 'L' + line;
  // Une ligne : `lines` paragraphes « R07L0 », « R07L1 »... dans la première case, une valeur dans la seconde.
  function rowHtml(i, lines) {
    const first = Array.from({ length: lines }, (_, l) => '<p>' + token(i, l) + '</p>').join('');
    return '<tr><td>' + first + '</td><td><p>Valeur ' + i + '</p></td></tr>';
  }
  const rowsHtml = (from, to, lines) => Array.from({ length: to - from }, (_, i) => rowHtml(from + i, lines || 1)).join('');
  const tableHtml = (rows, lines) => '<table><tbody>' + rowsHtml(0, rows, lines) + '</tbody></table>';
  // Le même tableau précédé de `titles` lignes de titres (cases <th>) : « TITREA0 », « TITREB0 »... (B2 du rapport du 04/10 : les titres de colonnes ne revenaient pas sur les pages suivantes).
  const titleRowsHtml = titles => Array.from({ length: titles }, (_, i) => '<tr><th><p>TITREA' + i + '</p></th><th><p>TITREB' + i + '</p></th></tr>').join('');
  const titledTableHtml = (rows, lines, titles) => '<table><tbody>' + titleRowsHtml(titles === undefined ? 1 : titles) + rowsHtml(0, rows, lines) + '</tbody></table>';
  const intro = n => Array.from({ length: n }, (_, i) => '<p>Introduction ' + i + '</p>').join('');
  // Des lignes liées par une case fusionnée : une ligne sur `every` (la première hors celle de rang 0) ouvre un groupe de `span` lignes, dont la première case, fusionnée, porte les jetons de
  // la ligne qui l'ouvre ; dans les lignes qu'elle recouvre, la case d'à côté porte ceux de sa ligne. Chaque ligne a `lines` paragraphes à jeton : la hauteur d'une ligne ne change guère.
  const tokenParas = (row, lines) => Array.from({ length: lines }, (_, l) => '<p>' + token(row, l) + '</p>').join('');
  const groupOpeners = (total, every, span) => { const opens = []; for (let r = 1; r + span <= total; r += every) opens.push(r); return opens; };
  function mergedRowsHtml(total, every, span, lines) {
    const opens = groupOpeners(total, every, span);
    return Array.from({ length: total }, (_, i) => {
      const open = opens.find(o => i >= o && i < o + span);
      if (open === i) return '<tr><td rowspan="' + span + '">' + tokenParas(i, lines) + '</td><td><p>Valeur ' + i + '</p></td></tr>';
      if (open !== undefined) return '<tr><td>' + tokenParas(i, lines) + '</td></tr>';
      return rowHtml(i, lines);
    }).join('');
  }
  const mergedTableHtml = (total, every, span, lines) => '<table><tbody>' + mergedRowsHtml(total, every, span, lines) + '</tbody></table>';
  // Des lignes à hauteur réglée (`data-row-height`, la barre de la case ou la grille) : un minimum, plus haut que le texte (deux lignes de texte font ~50 px, la ligne en prend 70 : le reste de la
  // ligne est de la place libre sous son texte).
  const SET_ROW_PX = 70;
  const setRowHtml = (i, lines) => '<tr data-row-height="' + SET_ROW_PX + '" style="height: ' + SET_ROW_PX + 'px">' + rowHtml(i, lines).replace(/^<tr>/, '').replace(/<\/tr>$/, '') + '</tr>';
  const setHeightTableHtml = (rows, lines) => '<table><tbody>' + Array.from({ length: rows }, (_, i) => setRowHtml(i, lines)).join('') + '</tbody></table>';
  // Des lignes dont certaines portent un saut de page avant elles (`data-page-break-before`, posé par « Saut de page » dans la ligne : js/grid-editor.js) : la page change là, que la
  // place restante suffise ou non.
  const MARK = ' data-page-break-before="true"';
  const markedRowHtml = (i, lines, marked) => (marked ? rowHtml(i, lines).replace(/^<tr>/, '<tr' + MARK + '>') : rowHtml(i, lines));
  const markedTableHtml = (rows, marks, lines) => '<table><tbody>' + Array.from({ length: rows }, (_, i) => markedRowHtml(i, lines || 1, marks.includes(i))).join('') + '</tbody></table>';
  const HEADER_FOOTER = { enabled: true, differentFirstPage: false, header: { default: '<p>EN-TETE</p>', first: '' }, footer: { default: '<p>PIED DE PAGE</p>', first: '' } };
  const NO_HEADER_FOOTER = { enabled: false, differentFirstPage: false, header: { default: '', first: '' }, footer: { default: '', first: '' } };

  // --- Mesures ---
  const pageHeightPx = () => PageLayout.getPageSizePx().height;
  // Règle la hauteur utile d'une page (marges haut/bas seulement : la largeur des blocs, donc leur hauteur, ne bouge pas).
  function setPageContentHeight(contentPx) {
    const halfMm = (pageHeightPx() - contentPx) / 2 / PageLayout.MM_TO_PX;
    PageLayout.setMarginsMm({ top: halfMm, bottom: halfMm, left: PageLayout.DEFAULT_MARGIN_MM, right: PageLayout.DEFAULT_MARGIN_MM });
  }
  const zoomOf = el => {
    const sheet = el.closest('.v2-page-sheet, .reader-content');
    const z = sheet ? parseFloat(getComputedStyle(sheet).zoom) : NaN;
    return (isFinite(z) && z > 0) ? z : 1;
  };
  const layoutHeight = el => el.getBoundingClientRect().height / zoomOf(el);
  // Le haut du contenu de `root` (sous son remplissage : la marge du haut de la page 1), en pixels d'écran : la distance qui sépare de lui le bas d'un bloc est ce que la page porte jusque-là, les écarts
  // entre blocs compris (la marge de 6 px d'un tableau, que la hauteur d'aucun bloc ne porte).
  const contentTopOf = (root, zoom) => root.getBoundingClientRect().top + (parseFloat(getComputedStyle(root).paddingTop) || 0) * zoom;
  const topLevel = root => Array.from(root.children).filter(k => k.tagName !== 'STYLE');
  // Les tranches de hauteur du tableau (cf. TablePageCut.measure) SANS l'effet des coupures déjà posées : le rembourrage que la couture a ajouté au haut d'une ligne est retranché.
  function slicesOf(blockEl, table) {
    const rows = TablePageCut.rowsOf(table);
    const padTop = row => parseFloat(getComputedStyle(row.querySelector('td, th')).paddingTop) || 0;
    const resting = padTop(rows[0]);
    return TablePageCut.measure(blockEl, table, zoomOf(blockEl), 1e6, row => Math.max(0, padTop(row) - resting));
  }
  // Hauteur de page pour que la ligne `k` du tableau soit la première de la page 2 : `before` (ce qui précède le tableau) + les lignes 0 à k-1 + la moitié de la tranche de k.
  const pageHeightForCutBefore = (beforePx, segs, k) => beforePx + segs.slice(0, k).reduce((s, v) => s + v, 0) + segs[k] / 2;

  // Ce que la personne voit d'une page coupée : les bandes de saut de page, et pour chaque ligne le haut de son texte et le bas. Chaque page est une feuille entière (« Pages entières »)
  // : la page qui finit garde une RÉSERVE sous sa dernière ligne, puis la bande (marge du bas, gouttière, marge du haut), puis la ligne qui ouvre la page. `aligned[i]` : rang de la
  // première ligne dont le texte est sous la bande i (-1 : aucune) ; `overlaps` : lignes dont le texte est recouvert par une bande ; `textBelow` : le texte de la ligne qui ouvre la
  // page commence juste sous sa bande (à moins de 14 px : le rembourrage de la case) et la ligne d'avant finit au-dessus ; `reserve[i]` : la place libre entre le bas de cette
  // ligne d'avant et la bande ; `caps[i]` : le liseré qui redessine le trait du haut de la ligne qui ouvre la page (un par bande).
  function seamReport(containerSelector, rowEls) {
    const bands = Array.from(document.querySelectorAll(containerSelector + ' .v2-page-band'));
    const rects = bands.map(b => b.getBoundingClientRect());
    const rows = rowEls.map(row => {
      const paras = Array.from(row.querySelectorAll('p'));
      return { top: row.getBoundingClientRect().top, textTop: paras[0].getBoundingClientRect().top, textBottom: paras[paras.length - 1].getBoundingClientRect().bottom, label: paras[0].textContent };
    });
    const aligned = rects.map(r => rows.findIndex(row => row.textTop >= r.bottom - 1));
    const overlaps = rects.reduce((n, r) => n + rows.filter(row => row.textTop < r.bottom - 0.5 && row.textBottom > r.top + 0.5).length, 0);
    const textBelow = rects.every((r, i) => aligned[i] > 0 && rows[aligned[i]].textTop - r.bottom < 14 && rows[aligned[i] - 1].textBottom <= r.top + 0.5);
    const reserve = rects.map((r, i) => aligned[i] > 0 ? Math.round((r.top - rows[aligned[i] - 1].textBottom) * 10) / 10 : null);
    const caps = bands.map(b => b.querySelectorAll('.v2-page-seam-cap').length);
    return { bands: bands.length, aligned, overlaps, textBelow, reserve, caps, firstOfPage2: aligned.length && aligned[0] >= 0 ? rows[aligned[0]].label : null };
  }
  const editorRows = () => Array.from(document.querySelectorAll('#editor-container .tiptap > .tableWrapper > table > tbody > tr'));
  const readerRows = () => Array.from(document.querySelectorAll('#reader-container .reader-content > table > tbody > tr'));
  const editorReport = () => seamReport('#editor-container', editorRows());
  const readerReport = () => seamReport('#reader-container', readerRows());
  const paginationStyle = () => { const s = document.getElementById('v2-pagination-margins-style'); return s ? s.textContent : ''; };
  // La feuille de la Lecture : une balise <style> posée en dernier enfant de `.reader-content` (js/reader-mode.js:renderPaginationPreview).
  const paginationReaderStyle = () => Array.from(document.querySelectorAll('#reader-container .reader-content > style')).map(el => el.textContent).join('\n');
  const hasRowRule = () => /> tbody > tr:nth-child/.test(paginationStyle());

  async function loadEditor(h, html, opts) {
    opts = opts || {};
    await h.resetEditor();
    h.setA4Preview(true);
    PageLayout.setMarginsMm(null);
    if (opts.headerFooter) Editor.setHeaderFooterData(HEADER_FOOTER);
    Editor.setHTML(html);
    await h.sleep(500);
  }
  const restoreEditor = () => {
    PageLayout.setMarginsMm(null);
    Editor.setHeaderFooterData(NO_HEADER_FOOTER);
    ['editor-container', 'reader-container'].forEach((id) => {
      const box = document.getElementById(id);
      ['--pp-fit-zoom', '--pp-row-grow', 'max-width'].forEach(name => box.style.removeProperty(name));
    });
    document.getElementById('reader-container').style.display = '';
    document.getElementById('editor-container').style.display = '';
  };
  // Charge `html` (un tableau précédé de `introLines` paragraphes) dans l'éditeur et règle la page pour que la ligne `k` ouvre la page 2.
  async function editorCutBefore(h, html, k, wrapperIndex) {
    await loadEditor(h, html);
    const kids = Array.from(h.tiptap().children);
    const wrappers = kids.filter(el => el.classList.contains('tableWrapper'));
    const wrapper = wrappers[wrapperIndex || 0];
    // Ce qui précède le tableau, écarts entre blocs compris (la marge de 6 px d'un tableau, celle du tableau d'avant) : la pagination les compte, la page est réglée sur la mise en page réelle.
    const tip = h.tiptap();
    const before = (wrapper.getBoundingClientRect().top - contentTopOf(tip, zoomOf(tip))) / zoomOf(tip);
    const m = slicesOf(wrapper, wrapper.querySelector('table'));
    const savedHtml = Editor.getHTML();
    setPageContentHeight(pageHeightForCutBefore(before, m.segs, k));
    Editor.refreshPaginationPreview();
    await h.sleep(400);
    return { before, segs: m.segs, savedHtml };
  }
  async function readerCutBefore(h, html, k, pageContentPx) {
    // Mesure d'abord à marges par défaut, comme l'éditeur ; `pageContentPx` (la hauteur réglée pour l'éditeur) est repris tel quel s'il est donné.
    await h.resetEditor();
    h.setA4Preview(true);
    PageLayout.setMarginsMm(null);
    let wrapper = await h.renderReaderMode(html);
    await h.sleep(250);
    const table = wrapper.querySelector(':scope > table');
    // Comme pour l'éditeur : la distance réelle du haut du corps au haut du tableau, écarts entre blocs compris.
    const before = (table.getBoundingClientRect().top - contentTopOf(wrapper, zoomOf(wrapper))) / zoomOf(wrapper);
    const m = slicesOf(table, table);
    setPageContentHeight(pageContentPx != null ? pageContentPx : pageHeightForCutBefore(before, m.segs, k));
    await h.renderReaderMode(html);
    await h.sleep(400);
    return { before, segs: m.segs };
  }

  // --- Module : TablePageCut (pur, sans page) ---
  cases.push({
    id: 'table_page_cut_plan_cuts_before_the_first_row_that_does_not_fit',
    description: 'plan() : les lignes tiennent tant que la page a de la place, la première qui ne tient pas ouvre la page suivante (et le total de la page recommence à elle)',
    run: async () => {
      const allFit = TablePageCut.plan(0, [20, 20, 20], 100);
      const oneCut = TablePageCut.plan(0, [40, 40, 40, 40], 100);
      const afterContent = TablePageCut.plan(30, [40, 40, 40], 100);
      const pass = allFit.cuts.length === 0 && !allFit.blockBreakBefore && allFit.consumedAfter === 60
        && JSON.stringify(oneCut.cuts) === '[2]' && oneCut.consumedAfter === 80
        && JSON.stringify(afterContent.cuts) === '[1]' && afterContent.consumedAfter === 80;
      return { pass, notes: JSON.stringify({ allFit, oneCut, afterContent }) };
    },
  });

  cases.push({
    id: 'table_page_cut_plan_first_row_that_does_not_fit_moves_the_whole_table',
    description: 'plan() : si même la première ligne ne tient pas dans la place restante, tout le tableau passe à la page suivante ; en haut de page, une ligne trop haute reste là',
    run: async () => {
      const moved = TablePageCut.plan(80, [40, 40], 100);
      const atTop = TablePageCut.plan(0, [150, 40], 100);
      const pass = moved.blockBreakBefore && moved.cuts.length === 0 && moved.consumedAfter === 80
        && !atTop.blockBreakBefore && JSON.stringify(atTop.cuts) === '[1]' && atTop.consumedAfter === 40;
      return { pass, notes: JSON.stringify({ moved, atTop }) };
    },
  });

  cases.push({
    id: 'table_page_cut_plan_many_pages',
    description: 'plan() : un tableau de plusieurs pages se coupe à chaque page pleine, et le reste de la dernière page est rendu pour le bloc suivant',
    run: async () => {
      const r = TablePageCut.plan(0, Array.from({ length: 10 }, () => 30), 100);
      return { pass: JSON.stringify(r.cuts) === '[3,6,9]' && r.consumedAfter === 30 && !r.blockBreakBefore, notes: JSON.stringify(r) };
    },
  });

  // --- Module : RowCut (pur, sans page) : une ligne de tableau qui se coupe entre deux lignes de texte, comme Word (js/row-cut.js) ---
  // Des mesures à la main : une case de `lines` lignes de 20 px, son texte commence à 4 px du haut de la ligne et son remplissage du bas est de 4 px.
  const rowCell = (lines, options) => {
    const opts = options || {};
    const top = opts.contentTop != null ? opts.contentTop : 4;
    return {
      lines: Array.from({ length: lines }, (_, i) => ({ top: top + i * 20, bottom: top + (i + 1) * 20, trail: opts.trail || 0, anchor: null })),
      paragraphs: opts.paragraphs || [{ from: 0, to: lines, keepLines: false, widows: true }],
      contentTop: top,
      padBottom: opts.padBottom != null ? opts.padBottom : 4,
    };
  };
  const rowMeasured = (...cells) => ({ height: 0, cells });

  cases.push({
    id: 'row_cut_plan_cells_keep_their_lines_that_fit_and_pass_the_rest_to_the_next_page',
    description: 'RowCut.plan : une ligne dont le texte tient reste entière ; sinon chaque case garde ses lignes qui tiennent (le remplissage du bas compris), la case courte finit sur la première page, la longue continue en haut des suivantes',
    run: async () => {
      const fits = RowCut.plan(rowMeasured(rowCell(10)), 300, 300, 0, {});
      const cut = RowCut.plan(rowMeasured(rowCell(40), rowCell(5)), 200, 300, 0, {});
      const cutFirst = cut.cuts && cut.cuts[0];
      const pass = fits.fits === true
        && !!cut.cuts && cut.cuts.length === 3
        // 9 lignes de 20 px et 4 px de remplissage haut et bas : 188 px ≤ 200 px ; la 10e (208 px) ne tient plus.
        && cutFirst.cells[0] === 9 && cutFirst.cells[1] === null && cutFirst.bottom === 188
        && cut.cuts[1].cells[0] === 23 && cut.cuts[2].cells[0] === 37
        // La dernière page garde les 3 lignes qui restent : 4 + 60 + 4 px.
        && cut.consumedAfter === 68;
      return { pass, notes: JSON.stringify({ fits, cut }) };
    },
  });

  cases.push({
    id: 'row_cut_plan_moves_the_whole_row_when_no_cell_can_keep_a_line',
    description: 'RowCut.plan : rien ne tient dans la place restante (même pas une ligne de texte avec le remplissage de sa case) : la ligne entière ouvre la page suivante ; en haut de page elle se coupe quand même',
    run: async () => {
      const whole = RowCut.plan(rowMeasured(rowCell(40), rowCell(5)), 20, 300, 0, {});
      const atTop = RowCut.plan(rowMeasured(rowCell(40), rowCell(5)), 300, 300, 0, {});
      const pass = whole.whole === true && !!atTop.cuts && atTop.cuts[0].cells[0] > 0;
      return { pass, notes: JSON.stringify({ whole, atTop }) };
    },
  });

  cases.push({
    id: 'row_cut_plan_widows_and_orphans_inside_a_cell',
    description: 'RowCut.plan : dans une case, au moins 2 lignes d\'un paragraphe en bas de la page où il commence et 2 en haut de celle où il finit (comme Word) ; « conserver les lignes » ne coupe pas un paragraphe ; sans contrôle, une ligne suffit',
    run: async () => {
      // Une case de deux paragraphes : 4 lignes (0 à 3) puis 6 lignes (4 à 9). Neuf lignes tiennent (4 + 180 + 4 = 188 ≤ 190).
      const twoParas = (rules) => rowCell(10, { paragraphs: [{ from: 0, to: 4, keepLines: false, widows: true }, Object.assign({ from: 4, to: 10, keepLines: false, widows: true }, rules || {})] });
      // 9 lignes tiennent : il en resterait 1 sur la page suivante (veuve) : la page en garde 8.
      const widow = RowCut.plan(rowMeasured(twoParas()), 190, 400, 0, {});
      // 5 lignes tiennent (4 + 100 + 4 = 108 ≤ 110) : une seule ligne du 2e paragraphe en bas de la page (orpheline) : il passe en entier.
      const orphan = RowCut.plan(rowMeasured(twoParas()), 110, 400, 0, {});
      // « Conserver les lignes » : le 2e paragraphe ne se coupe pas, il passe en entier.
      const keep = RowCut.plan(rowMeasured(twoParas({ keepLines: true })), 190, 400, 0, {});
      // Sans contrôle des veuves et des orphelines : 9 lignes sur la page, une seule sur la suivante.
      const free = RowCut.plan(rowMeasured(twoParas({ widows: false })), 190, 400, 0, {});
      const pass = widow.cuts[0].cells[0] === 8
        && orphan.cuts[0].cells[0] === 4
        && keep.cuts[0].cells[0] === 4
        && free.cuts[0].cells[0] === 9;
      return { pass, notes: JSON.stringify({ widow: widow.cuts, orphan: orphan.cuts, keep: keep.cuts, free: free.cuts }) };
    },
  });

  cases.push({
    id: 'row_cut_plan_title_rows_and_following_pages_room',
    description: 'RowCut.plan : les pages où la ligne continue ont la place `nextRoom` (la page moins les lignes de titres reprises) et le dernier morceau porte les lignes de titres en plus',
    run: async () => {
      // 40 lignes ; 188 px sur la première page (9 lignes) ; les pages suivantes ont 150 px : 7 lignes (4 + 140 + 4 = 148).
      const withTitles = RowCut.plan(rowMeasured(rowCell(40)), 200, 200, 0, { nextRoom: 150, titlePx: 50 });
      const cells = withTitles.cuts.map(cut => cut.cells[0]);
      const last = withTitles.consumedAfter;
      // 9 puis 7 par page : 9, 16, 23, 30, 37 ; reste 3 lignes (4 + 60 + 4 = 68) + 50 px de titres.
      const pass = cells.join() === '9,16,23,30,37' && last === 118;
      return { pass, notes: JSON.stringify({ cells, last }) };
    },
  });

  cases.push({
    id: 'row_cut_plan_the_slack_of_the_page',
    description: 'RowCut.plan : la tolérance de la page (PAGE_FIT_SLACK_PX) compte comme pour un paragraphe : une ligne qui dépasse de moins ne fait pas passer le texte',
    run: async () => {
      // Dix lignes : 4 + 200 + 4 = 208 px. Dans 207 px (tolérance 0), la 10e ligne passe ; avec 2 px de tolérance, elle reste et la ligne tient en entier.
      const strict = RowCut.plan(rowMeasured(rowCell(10, { paragraphs: [{ from: 0, to: 10, keepLines: false, widows: false }] })), 207, 400, 0, {});
      const loose = RowCut.plan(rowMeasured(rowCell(10, { paragraphs: [{ from: 0, to: 10, keepLines: false, widows: false }] })), 207, 400, -2, {});
      const pass = !!strict.cuts && strict.cuts[0].cells[0] === 9 && loose.fits === true;
      return { pass, notes: JSON.stringify({ strict, loose }) };
    },
  });

  // Un tableau de lignes de `heights` px dont chaque ligne `splitRows` se coupe : le plan de coupure de chacune vient de mesures à la main (une case de `lines` lignes de 20 px).
  const planOfRows = (consumedBefore, heights, capacity, cuttableLines, options) => {
    const opts = options || {};
    const splits = heights.map((height, i) => (cuttableLines[i] ? (room, fullRoom, nextRoom, titlePx) => RowCut.plan(rowMeasured(rowCell(cuttableLines[i])), room, fullRoom, 0, { nextRoom, titlePx }) : null));
    return TablePageCut.plan(consumedBefore, heights, capacity, undefined, undefined, 0, null, opts.titleUnits || 0, opts.titlePx || 0, splits, opts.lead || 0);
  };

  cases.push({
    id: 'table_page_cut_plan_splits_a_row_that_does_not_fit_between_two_lines_of_text',
    description: 'plan() avec des lignes qui se coupent : la ligne qui ne tient pas dans la place restante se coupe entre deux lignes de texte au lieu de passer en entier (les lignes d\'avant restent), le changement de page est un événement « split » à son rang',
    run: async () => {
      // Page de 300 px : une ligne de 100 px, puis une de 408 px (20 lignes de texte) ; il reste 200 px : la ligne se coupe (9 lignes sur la première page).
      const r = planOfRows(0, [100, 408], 300, [0, 20]);
      const split = r.events.find(event => event.type === 'split');
      const pass = r.cuts.length === 0 && !r.blockBreakBefore && r.events.length === 1 && !!split && split.rank === 1 && split.rowIndex === 1
        && split.cuts.length >= 1 && split.cuts[0].cells[0] === 9;
      return { pass, notes: JSON.stringify(r) };
    },
  });

  cases.push({
    id: 'table_page_cut_plan_a_row_with_no_room_for_a_line_still_moves_whole',
    description: 'plan() : une ligne qui se coupe mais dont aucune case ne peut garder une ligne dans la place restante passe en entier à la page suivante, comme une autre ; elle ne se coupe que si elle est plus haute que la page',
    run: async () => {
      // Il reste 10 px : aucune ligne de texte ne tient. La ligne de 108 px (5 lignes) passe en entier ; elle tient dans la page suivante.
      const moved = planOfRows(0, [290, 108], 300, [0, 5]);
      const pass = JSON.stringify(moved.cuts) === '[1]' && moved.events.length === 1 && moved.events[0].type === 'row' && moved.consumedAfter === 108;
      return { pass, notes: JSON.stringify(moved) };
    },
  });

  cases.push({
    id: 'table_page_cut_plan_a_row_taller_than_a_page_splits_on_its_pages',
    description: 'plan() : une ligne qui se coupe et dépasse une page entière se coupe en haut de page, à chaque page, et le reste de la dernière page est rendu pour le bloc suivant ; sans coupe elle déborde comme avant',
    run: async () => {
      // Une seule ligne de 40 lignes de texte (808 px) sur des pages de 300 px : en haut de la première page, 14 lignes tiennent.
      const tall = planOfRows(0, [808], 300, [40]);
      const splitEvent = tall.events[0];
      const legacy = TablePageCut.plan(0, [808], 300);
      const pass = tall.events.length === 1 && splitEvent.type === 'split' && splitEvent.cuts.length >= 2 && splitEvent.cuts[0].cells[0] === 14
        && legacy.events.length === 0 && legacy.consumedAfter === 808;
      return { pass, notes: JSON.stringify({ tall, legacy }) };
    },
  });

  cases.push({
    id: 'table_page_cut_plan_split_row_after_a_moved_row_and_title_rows',
    description: 'plan() : les événements suivent l\'ordre des pages : une ligne entière qui passe, puis une ligne qui se coupe sous les lignes de titres reprises (leur hauteur compte dans la place des pages suivantes)',
    run: async () => {
      // Titres de 40 px (un groupe), puis une ligne de 150 px, puis une ligne de 20 lignes de texte (408 px). Page de 300 px.
      const r = planOfRows(0, [40, 150, 408], 300, [0, 0, 20], { titleUnits: 1, titlePx: 40 });
      const kinds = r.events.map(event => event.type + ':' + event.rank);
      const split = r.events.find(event => event.type === 'split');
      // La ligne coupée commence à 190 px : il reste 110 px, 5 lignes (4 + 100 + 4 = 108). La page suivante : 300 - 40 = 260 px, 12 lignes.
      const pass = kinds.join() === 'split:2' && split.cuts[0].cells[0] === 5 && split.cuts[1].cells[0] === 17;
      return { pass, notes: JSON.stringify(r) };
    },
  });

  cases.push({
    id: 'table_page_cut_rows_that_fit_guard',
    description: 'rowsFit() : une ligne qui dépasse 90 % de la page sort de la règle (pdfmake, avec dontBreakRows, la ferait disparaître du PDF) ; 90 % tout juste, non',
    run: async () => {
      const pass = TablePageCut.rowsFit([50, 60], 100) && TablePageCut.rowsFit([90], 100) && !TablePageCut.rowsFit([50, 95], 100) && !TablePageCut.rowsFit([101], 100);
      return { pass, notes: 'MAX_ROW_RATIO=' + TablePageCut.MAX_ROW_RATIO };
    },
  });

  cases.push({
    id: 'table_page_cut_rows_of_only_tables_that_can_be_cut',
    description: 'rowsOf() : un tableau simple, ou dont des cases occupent plusieurs lignes, ou dont des lignes ont une hauteur réglée (grille), donne ses lignes ; une ligne seule, un en-tête ou aucun tableau donnent null',
    run: async () => {
      const make = html => { const host = document.createElement('div'); host.innerHTML = html; return host.querySelector('table'); };
      const cells = n => '<td>a</td>'.repeat(n);
      const plain = make('<table><tbody><tr>' + cells(2) + '</tr><tr>' + cells(2) + '</tr><tr>' + cells(2) + '</tr></tbody></table>');
      const oneRow = make('<table><tbody><tr>' + cells(2) + '</tr></tbody></table>');
      const withHead = make('<table><thead><tr><th>t</th></tr></thead><tbody><tr>' + cells(1) + '</tr><tr>' + cells(1) + '</tr></tbody></table>');
      const merged = make('<table><tbody><tr><td rowspan="2">a</td><td>b</td></tr><tr><td>c</td></tr><tr>' + cells(2) + '</tr></tbody></table>');
      const grid = make('<table><tbody><tr data-row-height="30">' + cells(2) + '</tr><tr data-row-height="30">' + cells(2) + '</tr></tbody></table>');
      const suggested = make('<table><tbody><tr>' + cells(2) + '</tr><ins><tr>' + cells(2) + '</tr></ins><tr>' + cells(2) + '</tr></tbody></table>');
      const got = { plain: (TablePageCut.rowsOf(plain) || []).length, oneRow: TablePageCut.rowsOf(oneRow), withHead: TablePageCut.rowsOf(withHead), merged: TablePageCut.rowsOf(merged), grid: TablePageCut.rowsOf(grid), none: TablePageCut.rowsOf(null) };
      // Les lignes à hauteur réglée se coupent comme les autres (leur hauteur est gardée par padRule) : elles ne sortent plus de la règle.
      const pass = got.plain === 3 && got.oneRow === null && got.withHead === null && got.merged.length === 3 && got.grid.length === 2 && got.none === null;
      return { pass, notes: JSON.stringify(Object.assign(got, { merged: (got.merged || []).length, grid: (got.grid || []).length, suggestedRows: (TablePageCut.rowsOf(suggested) || []).length })) };
    },
  });

  cases.push({
    id: 'table_page_cut_units_group_the_rows_a_merged_cell_links',
    description: 'unitsOf() : une ligne par groupe sans case fusionnée ; une case qui occupe plusieurs lignes lie les siennes ; deux fusions qui se chevauchent n\'en font qu\'un ; un rowspan qui dépasse le bas est ramené au tableau ; une case d\'un tableau imbriqué ou une case en suggestion (<ins>) ne se confondent pas',
    run: async () => {
      const make = html => { const host = document.createElement('div'); host.innerHTML = html; return host.querySelector('table'); };
      const describe = tableEl => TablePageCut.unitsOf(TablePageCut.rowsOf(tableEl)).map(u => u.from + '-' + u.to).join(' ');
      const unitsOf = html => describe(make(html));
      const cell = (extra) => '<td' + (extra || '') + '>a</td>';
      const row = (...cells) => '<tr>' + cells.join('') + '</tr>';
      const table = (...rows) => '<table><tbody>' + rows.join('') + '</tbody></table>';
      const got = {
        plain: unitsOf(table(row(cell(), cell()), row(cell(), cell()), row(cell(), cell()))),
        top: unitsOf(table(row(cell(' rowspan="2"'), cell()), row(cell()), row(cell(), cell()))),
        middle: unitsOf(table(row(cell(), cell()), row(cell(' rowspan="3"'), cell()), row(cell()), row(cell()), row(cell(), cell()))),
        chained: unitsOf(table(row(cell(' rowspan="2"'), cell()), row(cell(' rowspan="2"')), row(cell()), row(cell(), cell()))),
        pastTheBottom: unitsOf(table(row(cell(), cell()), row(cell(' rowspan="9"'), cell()), row(cell()))),
        wholeTable: unitsOf(table(row(cell(' rowspan="3"'), cell(' rowspan="3"')), row(), row())),
        nested: unitsOf(table(row('<td><table><tbody><tr><td rowspan="2">x</td></tr><tr><td>y</td></tr></tbody></table></td>'), row(cell()), row(cell()))),
      };
      // Une colonne proposée en suivi des modifications enveloppe ses cases dans un <ins> (le DOM de l'éditeur ; le HTML écrit à la main le sortirait du tableau).
      const suggestedTable = make(table(row(cell(), cell()), row(cell(' rowspan="2"'), cell()), row(cell()), row(cell(), cell())));
      const spanning = suggestedTable.querySelector('td[rowspan]');
      const wrapper = document.createElement('ins');
      spanning.replaceWith(wrapper);
      wrapper.appendChild(spanning);
      got.suggested = describe(suggestedTable);
      const pass = got.plain === '0-1 1-2 2-3' && got.top === '0-2 2-3' && got.middle === '0-1 1-4 4-5' && got.chained === '0-3 3-4' && got.pastTheBottom === '0-1 1-3'
        && got.wholeTable === '0-3' && got.nested === '0-1 1-2 2-3' && got.suggested === '0-1 1-3 3-4';
      return { pass, notes: JSON.stringify(got) };
    },
  });

  cases.push({
    id: 'table_page_cut_plan_maps_the_cuts_to_the_rows_that_open_a_page',
    description: 'plan() avec `starts` : une coupure devant une tranche qui groupe plusieurs lignes ouvre la page sur la première ligne du groupe (`cuts` en rangs de ligne, `ranks` en rangs de tranche) ; sans `starts`, une tranche est une ligne',
    run: async () => {
      // Six lignes, les lignes 2 à 4 liées : quatre tranches, de 40 + 40 + 60 + 50.
      const starts = [0, 1, 2, 5];
      const withGroup = TablePageCut.plan(0, [40, 40, 60, 50], 100, starts);
      const alone = TablePageCut.plan(0, [40, 40, 60, 50], 100);
      const pass = JSON.stringify(withGroup.cuts) === '[2,5]' && JSON.stringify(withGroup.ranks) === '[2,3]' && withGroup.consumedAfter === 50 && !withGroup.blockBreakBefore
        && JSON.stringify(alone.cuts) === '[2,3]' && JSON.stringify(alone.ranks) === '[2,3]';
      return { pass, notes: JSON.stringify({ withGroup, alone }) };
    },
  });

  cases.push({
    id: 'table_page_cut_plan_a_marked_slice_opens_a_page_even_when_the_room_is_enough',
    description: 'plan() avec `forced` : une tranche marquée ouvre la page suivante même quand elle tient dans la place restante, la page recommence à elle, et la coupure est notée voulue (forcedCuts) ; sans `forced`, rien ne change',
    run: async () => {
      const marked = TablePageCut.plan(0, [20, 20, 20, 20], 100, undefined, [false, false, true, false]);
      const without = TablePageCut.plan(0, [20, 20, 20, 20], 100);
      const pass = JSON.stringify(marked.cuts) === '[2]' && JSON.stringify(marked.forcedCuts) === '[true]' && marked.consumedAfter === 40 && !marked.blockBreakBefore
        && without.cuts.length === 0 && without.forcedCuts.length === 0 && without.consumedAfter === 80;
      return { pass, notes: JSON.stringify({ marked, without }) };
    },
  });

  cases.push({
    id: 'table_page_cut_plan_marked_slices_and_full_pages_both_cut',
    description: 'plan() : une coupure voulue et une coupure faute de place se suivent chacune à leur tranche (forcedCuts dit laquelle) ; une tranche marquée qui est aussi celle où la place manque ne fait qu\'une coupure, voulue ; avec `starts`, la coupure est le rang de la ligne qui ouvre le groupe',
    run: async () => {
      // 5 tranches de 40 : la 3e ne tient plus (80 + 40 > 100), la 4e est marquée.
      const both = TablePageCut.plan(0, [40, 40, 40, 40, 40], 100, undefined, [false, false, false, true, false]);
      // La tranche marquée est aussi celle où la place manque : une seule coupure.
      const same = TablePageCut.plan(0, [40, 40, 60], 100, undefined, [false, false, true]);
      // Des groupes de lignes : la coupure voulue donne le rang de la première ligne du groupe marqué.
      const grouped = TablePageCut.plan(0, [40, 40, 60, 50], 100, [0, 1, 2, 5], [false, false, true, false]);
      const pass = JSON.stringify(both.cuts) === '[2,3]' && JSON.stringify(both.forcedCuts) === '[false,true]' && both.consumedAfter === 80
        && JSON.stringify(same.cuts) === '[2]' && JSON.stringify(same.forcedCuts) === '[true]' && same.consumedAfter === 60
        && JSON.stringify(grouped.cuts) === '[2,5]' && JSON.stringify(grouped.ranks) === '[2,3]' && JSON.stringify(grouped.forcedCuts) === '[true,false]';
      return { pass, notes: JSON.stringify({ both, same, grouped }) };
    },
  });

  cases.push({
    id: 'table_page_cut_plan_a_mark_on_the_first_slice_opens_no_empty_page',
    description: 'plan() : un saut voulu sur la première tranche n\'ouvre aucune page vide (il n\'y a rien à quitter), ni en haut de page ni après du contenu ; et il ne remplace pas le renvoi du tableau entier quand sa première ligne ne tient pas',
    run: async () => {
      const top = TablePageCut.plan(0, [20, 20], 100, undefined, [true, false]);
      const after = TablePageCut.plan(30, [20, 20], 100, undefined, [true, false]);
      const moved = TablePageCut.plan(90, [40, 40], 100, undefined, [true, false]);
      const pass = top.cuts.length === 0 && !top.blockBreakBefore && top.consumedAfter === 40
        && after.cuts.length === 0 && !after.blockBreakBefore && after.consumedAfter === 70
        && moved.cuts.length === 0 && moved.blockBreakBefore && moved.consumedAfter === 80;
      return { pass, notes: JSON.stringify({ top, after, moved }) };
    },
  });

  cases.push({
    id: 'table_page_cut_forced_of_reads_the_marked_rows_that_open_a_group',
    description: 'forcedOf() : une ligne marquée ouvre une page quand elle ouvre un groupe ; jamais la première ligne, ni une ligne qu\'une case fusionnée sur plusieurs lignes recouvre ; la valeur de l\'attribut ne compte pas (comme ExportCommon.gridRowSegments)',
    run: async () => {
      const make = html => { const host = document.createElement('div'); host.innerHTML = html; return host.querySelector('table'); };
      const row = (marked, ...cells) => '<tr' + (marked ? MARK : '') + '>' + cells.join('') + '</tr>';
      const td = (extra) => '<td' + (extra || '') + '>a</td>';
      // Rangs : 0 marquée (la première), 1 simple, 2 marquée et ouvre un groupe de deux lignes, 3 marquée mais recouverte, 4 simple, 5 marquée.
      const table = make('<table><tbody>' + row(true, td(), td()) + row(false, td(), td()) + row(true, td(' rowspan="2"'), td()) + row(true, td()) + row(false, td(), td()) + row(true, td(), td()) + '</tbody></table>');
      const rows = TablePageCut.rowsOf(table);
      const units = TablePageCut.unitsOf(rows);
      const got = TablePageCut.forcedOf(rows, units);
      const none = TablePageCut.forcedOf(TablePageCut.rowsOf(make('<table><tbody>' + row(false, td()) + row(false, td()) + '</tbody></table>')), [{ from: 0, to: 1 }, { from: 1, to: 2 }]);
      const pass = units.length === 5 && JSON.stringify(got) === '[false,false,true,false,true]' && JSON.stringify(none) === '[false,false]';
      return { pass, notes: JSON.stringify({ units: units.map(u => u.from + '-' + u.to).join(' '), got, none }) };
    },
  });

  cases.push({
    id: 'table_page_cut_pad_rule_reaches_cells_wrapped_for_suggestions',
    description: 'padRule() : la règle descend la ligne visée, qu\'elle porte ses cases directement ou dans un <ins>/<del>/<span> (colonne proposée en suivi), et laisse les autres lignes',
    run: async () => {
      const host = document.createElement('div');
      host.id = 'pcut-pad-host';
      host.innerHTML = '<table><tbody><tr><td>a</td><td>b</td></tr><tr><td>c</td><ins><td>d</td></ins></tr><tr><td>e</td><td>f</td></tr></tbody></table>';
      const style = document.createElement('style');
      style.textContent = TablePageCut.padRule('#pcut-pad-host table', 1, 33);
      document.body.append(host, style);
      try {
        const pad = el => Math.round(parseFloat(getComputedStyle(el).paddingTop));
        const cells = Array.from(host.querySelectorAll('td'));
        const got = cells.map(pad);
        // Les cases de la ligne 2 (rang 1) : c et d ; les autres gardent leur rembourrage au repos (même valeur que a).
        const pass = got[2] === 33 && got[3] === 33 && got[0] === got[4] && got[1] === got[5] && got[0] !== 33;
        return { pass, notes: JSON.stringify(got) };
      } finally { host.remove(); style.remove(); }
    },
  });

  cases.push({
    id: 'table_page_cut_pad_rule_grows_a_row_of_a_set_height_by_the_same_amount',
    description: 'padRule() avec la hauteur réglée de la ligne : la ligne grandit de la descente (sa hauteur réglée en plus du rembourrage), sinon le reste de sa hauteur absorbe le rembourrage et ce qui la suit ne descend pas ; sans hauteur réglée la règle ne touche pas à la hauteur ; fixedHeightPx() lit `data-row-height` (rien si la marque manque, vaut 0 ou n\'est pas un nombre)',
    run: async () => {
      const host = document.createElement('div');
      host.id = 'pcut-height-host';
      host.innerHTML = '<table><tbody><tr><td>a</td></tr><tr data-row-height="80" style="height: 80px"><td>b</td></tr><tr><td>c</td></tr></tbody></table>';
      const style = document.createElement('style');
      document.body.append(host, style);
      try {
        const rows = Array.from(host.querySelectorAll('tr'));
        // La place que prennent les deux premières lignes : le bas de la page, où le champ de test est posé, ne tient pas le haut du tableau en place.
        const nextTop = () => rows[2].getBoundingClientRect().top - rows[0].getBoundingClientRect().top;
        const rest = { height: rows[1].getBoundingClientRect().height, nextTop: nextTop() };
        const fixed = TablePageCut.fixedHeightPx(rows[1]);
        // Avant : le rembourrage de 60 px tient dans les 80 px de la ligne, qui ne grandit pas (c'est la défaillance que la hauteur réglée corrige).
        style.textContent = TablePageCut.padRule('#pcut-height-host table', 1, 60);
        const padded = { height: rows[1].getBoundingClientRect().height, nextTop: nextTop() };
        style.textContent = TablePageCut.padRule('#pcut-height-host table', 1, 60, fixed, 40);
        const grown = { height: rows[1].getBoundingClientRect().height, nextTop: nextTop() };
        const marks = [null, '0', 'abc', '45'].map((value) => {
          const tr = document.createElement('tr');
          if (value !== null) tr.setAttribute('data-row-height', value);
          return TablePageCut.fixedHeightPx(tr);
        });
        const pass = fixed === 80 && Math.abs(rest.height - 80) <= 1.5
          && Math.abs(padded.nextTop - rest.nextTop) <= 1.5
          && Math.abs(grown.height - (rest.height + 40)) <= 1.5 && Math.abs(grown.nextTop - (rest.nextTop + 40)) <= 1.5
          && JSON.stringify(marks) === '[null,null,null,45]' && TablePageCut.fixedHeightPx(null) === null;
        return { pass, notes: JSON.stringify({ fixed, rest, padded, grown, marks }) };
      } finally { host.remove(); style.remove(); }
    },
  });

  cases.push({
    id: 'table_page_cut_clip_rule_leaves_a_hole_per_strip',
    description: 'clipRule() : un grand rectangle moins une bande par coupure (path evenodd), la règle vise le bloc donné',
    run: async () => {
      const none = TablePageCut.clipRule('.x', []);
      const two = TablePageCut.clipRule('#a > *:nth-child(3)', [{ top: 10.5, bottom: 20 }, { top: 40, bottom: 52.25 }]);
      const holes = (two.match(/M-100000 /g) || []).length;
      const pass = /^\.x \{ clip-path: path\(evenodd, "M-100000 -100000H100000V100000H-100000Z"\); \}$/.test(none)
        && two.indexOf('#a > *:nth-child(3) { clip-path: path(evenodd, "') === 0 && holes === 3
        && two.includes('M-100000 10.5H100000V20H-100000Z') && two.includes('M-100000 40H100000V52.25H-100000Z');
      return { pass, notes: JSON.stringify({ none, two }) };
    },
  });

  // --- Éditeur : la couture tombe ENTRE deux lignes ---
  cases.push({
    id: 'table_page_cut_editor_seam_falls_between_two_rows',
    description: 'Éditeur : un tableau qui chevauche le saut de page se coupe entre deux lignes - la bande est posée sur le haut de la ligne qui ouvre la page 2, aucun texte de ligne dessous, deux liserés de tableau, document enregistré inchangé',
    run: async (h) => {
      try {
        const k = 12;
        const cut = await editorCutBefore(h, intro(2) + tableHtml(24, 2), k);
        const rep = editorReport();
        const html = Editor.getHTML();
        const pass = rep.bands === 1 && rep.aligned[0] === k && rep.overlaps === 0 && rep.textBelow && rep.caps[0] === 1 && hasRowRule()
          && html === cut.savedHtml && !/padding-top/.test(html);
        return { pass, notes: JSON.stringify(Object.assign({ k, htmlUnchanged: html === cut.savedHtml, rowRule: hasRowRule() }, rep)) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_editor_each_page_of_a_long_table_is_cut_between_rows',
    description: 'Éditeur : un tableau de trois pages a deux coupures, chacune entre deux lignes et sans texte recouvert',
    run: async (h) => {
      try {
        await editorCutBefore(h, intro(1) + tableHtml(60, 1), 20);
        const rep = editorReport();
        const pass = rep.bands === 2 && rep.aligned[0] === 20 && rep.aligned[1] > 20 && rep.overlaps === 0 && rep.textBelow;
        return { pass, notes: JSON.stringify(rep) };
      } finally { restoreEditor(); }
    },
  });

  // Feuilles entières (« Pages entières ») : la page qui finit garde une réserve sous sa dernière LIGNE (non sous le tableau), pour que chaque page vaille exactement la hauteur
  // utile B. Lue à la bande : de la bande 1 au haut du corps de la page 1, B ; entre la bande 1 (son bas, le haut du corps de la page 2) et la bande 2, B encore.
  cases.push({
    id: 'table_page_cut_editor_each_page_is_a_whole_sheet',
    description: 'Éditeur : chaque page d\'un tableau coupé vaut exactement la hauteur utile - la bande vient une page après le haut du corps, la réserve sous la dernière ligne comprise, et la ligne qui ouvre la page recommence juste sous la bande',
    run: async (h) => {
      try {
        await editorCutBefore(h, intro(1) + tableHtml(60, 1), 20);
        const tip = h.tiptap();
        const z = zoomOf(tip);
        const padTop = parseFloat(getComputedStyle(tip).paddingTop) || 0;
        const margins = PageLayout.getMarginsPx();
        const bodyPx = PageLayout.getPageSizePx().height - margins.top - margins.bottom;
        const rects = Array.from(document.querySelectorAll('#editor-container .v2-page-band')).map(b => b.getBoundingClientRect());
        const rep = editorReport();
        const firstPage = rects.length ? (rects[0].top - tip.getBoundingClientRect().top) / z - padTop : NaN;
        const secondPage = rects.length > 1 ? (rects[1].top - rects[0].bottom) / z : NaN;
        const pass = rects.length === 2 && Math.abs(firstPage - bodyPx) <= 1.5 && Math.abs(secondPage - bodyPx) <= 1.5 && rep.reserve.every(r => r != null && r >= 0) && rep.textBelow && rep.overlaps === 0;
        return { pass, notes: JSON.stringify({ bodyPx: Math.round(bodyPx * 10) / 10, firstPage: Math.round(firstPage * 10) / 10, secondPage: Math.round(secondPage * 10) / 10, reserve: rep.reserve }) };
      } finally { restoreEditor(); }
    },
  });

  // Une ligne à hauteur réglée (barre de la case, grille) a de la place libre sous son texte : le rembourrage de la couture y tiendrait sans descendre la ligne suivante, et la page d'après
  // commencerait trop haut. La ligne grandit donc de la descente (padRule, `fixedHeightPx`), et le tableau se coupe comme un autre.
  cases.push({
    id: 'table_page_cut_editor_rows_of_a_set_height_are_cut_between_rows_and_each_page_is_a_whole_sheet',
    description: 'Éditeur : un tableau dont les lignes ont une hauteur réglée se coupe entre deux lignes comme un autre - la bande est sur le haut de la ligne qui ouvre la page, le texte juste dessous, rien de recouvert - et chaque page vaut la hauteur utile (la ligne descendue grandit de la descente, sa hauteur réglée comprise) ; document enregistré inchangé',
    run: async (h) => {
      try {
        const k = 12;
        const cut = await editorCutBefore(h, intro(1) + setHeightTableHtml(30, 2), k);
        const tip = h.tiptap();
        const z = zoomOf(tip);
        const padTop = parseFloat(getComputedStyle(tip).paddingTop) || 0;
        const margins = PageLayout.getMarginsPx();
        const bodyPx = PageLayout.getPageSizePx().height - margins.top - margins.bottom;
        const rects = Array.from(document.querySelectorAll('#editor-container .v2-page-band')).map(b => b.getBoundingClientRect());
        const rep = editorReport();
        const firstPage = rects.length ? (rects[0].top - tip.getBoundingClientRect().top) / z - padTop : NaN;
        const secondPage = rects.length > 1 ? (rects[1].top - rects[0].bottom) / z : NaN;
        const html = Editor.getHTML();
        const heightRule = /tr:nth-child\(\d+\) \{ height: [\d.]+px !important; \}/.test(paginationStyle());
        const pass = rects.length === 2 && rep.aligned[0] === k && rep.aligned[1] > k && rep.overlaps === 0 && rep.textBelow && rep.caps.every(n => n === 1) && hasRowRule() && heightRule
          && Math.abs(firstPage - bodyPx) <= 1.5 && Math.abs(secondPage - bodyPx) <= 1.5 && rep.reserve.every(r => r != null && r >= 0)
          && html === cut.savedHtml && !/padding-top/.test(html);
        return { pass, notes: JSON.stringify({ bodyPx: Math.round(bodyPx * 10) / 10, firstPage: Math.round(firstPage * 10) / 10, secondPage: Math.round(secondPage * 10) / 10, heightRule, htmlUnchanged: html === cut.savedHtml, rep }) };
      } finally { restoreEditor(); }
    },
  });

  // La ligne descendue sous la couture est peinte avec son rembourrage (fond et traits verticaux des cases) : sans rognage, ces traits traverseraient la réserve et les marges de la
  // couture, qui sont transparentes (c'est la feuille qui est blanche). Le tableau est rogné de juste sous le trait du bas de la dernière ligne de la page jusqu'au bas de la bande.
  cases.push({
    id: 'table_page_cut_editor_table_is_clipped_between_the_last_row_and_the_band_bottom',
    description: 'Éditeur : le tableau est rogné (clip-path) du dessous de la dernière ligne de la page qui finit jusqu\'au bas de la bande de saut de page, et pas plus',
    run: async (h) => {
      try {
        const k = 12;
        await editorCutBefore(h, intro(2) + tableHtml(24, 2), k);
        const wrapper = h.tiptap().querySelector(':scope > .tableWrapper');
        const rows = editorRows();
        const band = document.querySelector('#editor-container .v2-page-band').getBoundingClientRect();
        const z = zoomOf(wrapper);
        const wrapperTop = wrapper.getBoundingClientRect().top;
        const m = /clip-path: path\(evenodd, "M-100000 -100000H100000V100000H-100000ZM-100000 (-?[\d.]+)H100000V(-?[\d.]+)H-100000Z"\)/.exec(paginationStyle());
        const stripTop = m ? parseFloat(m[1]) : NaN;
        const stripBottom = m ? parseFloat(m[2]) : NaN;
        const expectedTop = (rows[k - 1].getBoundingClientRect().bottom - wrapperTop) / z + 1;
        const expectedBottom = (band.bottom - wrapperTop) / z;
        const pass = !!m && getComputedStyle(wrapper).clipPath !== 'none' && Math.abs(stripTop - expectedTop) <= 1 && Math.abs(stripBottom - expectedBottom) <= 1 && stripBottom > stripTop;
        return { pass, notes: JSON.stringify({ stripTop, expectedTop, stripBottom, expectedBottom, clipPath: getComputedStyle(wrapper).clipPath.slice(0, 40) }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_editor_second_table_after_text_and_a_first_table',
    description: 'Éditeur : ce que la page porte déjà (un texte, un premier tableau) est compté avant la coupure d\'un second tableau',
    run: async (h) => {
      try {
        // 15 lignes dans le premier tableau, la coupure au rang 5 du second : rang 20 parmi les lignes des deux tableaux.
        await editorCutBefore(h, intro(1) + tableHtml(15, 1) + '<p>Entre les deux tableaux</p>' + tableHtml(15, 1), 5, 1);
        const rep = editorReport();
        const pass = rep.bands === 1 && rep.aligned[0] === 20 && rep.overlaps === 0 && rep.textBelow;
        return { pass, notes: JSON.stringify(rep) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_editor_first_row_that_does_not_fit_moves_the_table',
    description: 'Éditeur : quand même la première ligne ne tient pas dans la place restante, le tableau entier passe à la page suivante (la bande est avant lui, aucune ligne n\'est descendue)',
    run: async (h) => {
      try {
        await loadEditor(h, intro(30) + tableHtml(6, 1));
        const kids = Array.from(h.tiptap().children);
        const wrapper = kids.find(el => el.classList.contains('tableWrapper'));
        const before = kids.slice(0, kids.indexOf(wrapper)).reduce((sum, el) => sum + layoutHeight(el), 0);
        const m = slicesOf(wrapper, wrapper.querySelector('table'));
        setPageContentHeight(before + m.segs[0] / 2);
        Editor.refreshPaginationPreview();
        await h.sleep(400);
        const band = document.querySelector('#editor-container .v2-page-band');
        const rows = editorRows();
        const bandRect = band && band.getBoundingClientRect();
        const firstText = rows[0].querySelector('p').getBoundingClientRect();
        const pass = document.querySelectorAll('#editor-container .v2-page-band').length === 1 && !!bandRect && !hasRowRule()
          && bandRect.bottom <= wrapper.getBoundingClientRect().top + 1.5 && firstText.top >= bandRect.bottom - 1;
        return { pass, notes: JSON.stringify({ bandBottom: bandRect && Math.round(bandRect.bottom), tableTop: Math.round(wrapper.getBoundingClientRect().top), rowRule: hasRowRule() }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_editor_page_grid_follows_the_cut',
    description: 'Éditeur : la grille de page (computePageGridPosition, qui place les images en calque) met une ligne d\'avant la coupure en page 1 et une ligne d\'après en page 2, à la hauteur de sa ligne',
    run: async (h) => {
      try {
        const k = 12;
        await editorCutBefore(h, intro(2) + tableHtml(24, 2), k);
        const rows = editorRows();
        const para = (i, l) => rows[i].querySelectorAll('p')[l];
        const above = HeaderFooterPreview.computePageGridPosition(para(k - 1, 1));
        const first = HeaderFooterPreview.computePageGridPosition(para(k, 0));
        const second = HeaderFooterPreview.computePageGridPosition(para(k + 1, 0));
        const lastRowAfter = HeaderFooterPreview.computePageGridPosition(para(23, 1));
        // Le premier paragraphe de la page 2 est tout en haut : un rembourrage de case (3 pt) et quelques points, jamais la hauteur d'une couture (28 px d'espace + les zones).
        const pass = above.pageIndex === 0 && first.pageIndex === 1 && second.pageIndex === 1 && lastRowAfter.pageIndex === 1
          && first.pageTopPt >= 0 && first.pageTopPt < 12 && second.pageTopPt > first.pageTopPt;
        return { pass, notes: JSON.stringify({ above, first, second, lastRowAfter }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_editor_with_header_and_footer',
    description: 'Éditeur : avec un en-tête et un pied de page (la couture est alors la grande bande à deux zones), chaque coupure de tableau tombe entre deux lignes, sans texte recouvert',
    run: async (h) => {
      try {
        await loadEditor(h, tableHtml(48, 1), { headerFooter: true });
        Editor.refreshPaginationPreview();
        await h.sleep(400);
        const rep = editorReport();
        const seamWithZones = !!document.querySelector('#editor-container .v2-page-seam');
        const pass = seamWithZones && rep.bands >= 1 && rep.aligned.every(i => i > 0) && rep.overlaps === 0 && rep.textBelow && rep.caps.every(n => n === 1);
        return { pass, notes: JSON.stringify(Object.assign({ seamWithZones }, rep)) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_editor_sheet_reduced_by_the_fit_zoom',
    description: 'Éditeur : la feuille réduite pour tenir dans le panneau (facteur d\'ajustement) coupe au même rang, la bande toujours entre deux lignes',
    run: async (h) => {
      try {
        const k = 12;
        document.getElementById('editor-container').style.setProperty('--pp-fit-zoom', '0.8');
        await editorCutBefore(h, intro(2) + tableHtml(24, 2), k);
        const rep = editorReport();
        const zoom = zoomOf(h.tiptap());
        const pass = Math.abs(zoom - 0.8) < 0.001 && rep.bands === 1 && rep.aligned[0] === k && rep.overlaps === 0 && rep.textBelow;
        return { pass, notes: JSON.stringify(Object.assign({ zoom }, rep)) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_editor_seam_follows_content_that_grows_without_a_keystroke',
    description: 'Éditeur : le contenu qui grossit sans qu\'une touche soit frappée (police qui finit de charger, bulle de variable, image) fait recalculer la couture, qui reste entre deux lignes au lieu de rester à son ancienne place',
    run: async (h) => {
      const style = document.createElement('style');
      style.id = 'pcut-test-grow';
      try {
        await editorCutBefore(h, intro(2) + tableHtml(24, 1), 12);
        const before = editorReport();
        style.textContent = '#editor-container .tiptap td p { font-size: 15pt !important; }';
        document.head.appendChild(style);
        await h.sleep(1300);
        const after = editorReport();
        const pass = before.bands === 1 && before.aligned[0] === 12 && after.bands >= 1 && after.aligned.every(i => i > 0) && after.aligned[0] < 12 && after.overlaps === 0 && after.textBelow;
        return { pass, notes: JSON.stringify({ before, after }) };
      } finally { style.remove(); restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_editor_row_taller_than_the_page_keeps_the_old_rule',
    description: 'Éditeur : une ligne plus haute que 90 % de la page sort de la règle - aucune ligne n\'est descendue, le tableau garde son comportement d\'avant (comme le PDF, qui ne peut pas la ranger sans la perdre)',
    run: async (h) => {
      try {
        await loadEditor(h, intro(1) + '<table><tbody>' + rowsHtml(0, 2, 1) + rowHtml(2, 22) + rowsHtml(3, 6, 1) + '</tbody></table>');
        setPageContentHeight(300);
        Editor.refreshPaginationPreview();
        await h.sleep(400);
        const table = h.tiptap().querySelector('table');
        const row = TablePageCut.rowsOf(table)[2];
        const tall = row.getBoundingClientRect().height / zoomOf(row);
        const pass = tall > 0.9 * 300 && !hasRowRule();
        return { pass, notes: JSON.stringify({ tallRowPx: Math.round(tall), pageContentPx: 300, rowRule: hasRowRule() }) };
      } finally { restoreEditor(); }
    },
  });

  // Cases fusionnées sur plusieurs lignes : les lignes liées forment un groupe, il passe en entier à la page suivante. Les groupes de ces tableaux : une ligne sur 7 (à partir de la ligne 1)
  // en ouvre un de 4 lignes - lignes 1 à 4, 8 à 11, 15 à 18 (mergedRowsHtml). Une coupure se vise par le rang de la tranche (un groupe est une tranche : editorCutBefore), la ligne
  // d'ouverture se lit à la bande.
  const MERGED_EVERY = 7;
  const MERGED_SPAN = 4;
  // Rang de tranche (groupe ou ligne) d'une ligne, et ligne qui ouvre la tranche de rang `rank` : pour viser une coupure par son rang de tranche et la lire à son rang de ligne.
  const sliceRankOfRow = (rows, row) => TablePageCut.unitsOf(rows).findIndex(unit => row >= unit.from && row < unit.to);
  // La bande de saut de page et les lignes du groupe de lignes `from` à `to - 1`, telles que la personne les voit : le groupe est-il tout entier sous la bande ou tout entier au-dessus ?
  function groupSide(containerSelector, rowEls, from, to) {
    const band = document.querySelector(containerSelector + ' .v2-page-band').getBoundingClientRect();
    const texts = rowEls.slice(from, to).flatMap(row => Array.from(row.querySelectorAll('p')).map(p => p.getBoundingClientRect()));
    return { below: texts.every(t => t.top >= band.bottom - 1), above: texts.every(t => t.bottom <= band.top + 0.5) };
  }

  cases.push({
    id: 'table_page_cut_editor_merged_rows_pass_together_to_the_next_page',
    description: 'Éditeur : quand la coupure tomberait au milieu des lignes qu\'une case fusionnée lie, ces lignes passent toutes à la page suivante - la bande est posée sur la première ligne du groupe, aucune de ses lignes au-dessus, aucun texte recouvert, document enregistré inchangé',
    run: async (h) => {
      try {
        const html = intro(2) + mergedTableHtml(24, MERGED_EVERY, MERGED_SPAN, 2);
        // Le groupe des lignes 8 à 11 : la page est réglée pour que la coupure tombe à la moitié de sa tranche.
        await loadEditor(h, html);
        const rows0 = TablePageCut.rowsOf(h.tiptap().querySelector('table'));
        const rank = sliceRankOfRow(rows0, 1 + MERGED_EVERY);
        const cut = await editorCutBefore(h, html, rank);
        const rep = editorReport();
        const saved = Editor.getHTML();
        const group = groupSide('#editor-container', editorRows(), 1 + MERGED_EVERY, 1 + MERGED_EVERY + MERGED_SPAN);
        const pass = rep.bands >= 1 && rep.aligned[0] === 1 + MERGED_EVERY && rep.overlaps === 0 && rep.textBelow && rep.caps.every(n => n === 1) && hasRowRule() && group.below
          && saved === cut.savedHtml && !/padding-top/.test(saved);
        return { pass, notes: JSON.stringify(Object.assign({ rank, group, htmlUnchanged: saved === cut.savedHtml }, rep)) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_editor_merged_rows_that_fit_stay_on_their_page',
    description: 'Éditeur : un groupe de lignes liées qui tient dans la page reste sur sa page - la coupure d\'après tombe juste après lui, sur la ligne qui le suit, et tout le groupe est au-dessus de la bande',
    run: async (h) => {
      try {
        const html = intro(2) + mergedTableHtml(24, MERGED_EVERY, MERGED_SPAN, 2);
        await loadEditor(h, html);
        const rows0 = TablePageCut.rowsOf(h.tiptap().querySelector('table'));
        // La coupure à la moitié de la tranche qui suit le groupe des lignes 8 à 11 : le groupe tient, la ligne 12 ouvre la page.
        const rank = sliceRankOfRow(rows0, 1 + MERGED_EVERY + MERGED_SPAN);
        await editorCutBefore(h, html, rank);
        const rep = editorReport();
        const group = groupSide('#editor-container', editorRows(), 1 + MERGED_EVERY, 1 + MERGED_EVERY + MERGED_SPAN);
        const pass = rep.bands === 1 && rep.aligned[0] === 1 + MERGED_EVERY + MERGED_SPAN && rep.overlaps === 0 && rep.textBelow && group.above;
        return { pass, notes: JSON.stringify(Object.assign({ rank, group }, rep)) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_editor_each_page_of_a_merged_table_is_cut_between_groups',
    description: 'Éditeur : un tableau à cases fusionnées de plusieurs pages a plusieurs coupures, chacune entre deux groupes de lignes - jamais au milieu d\'un groupe, aucun texte recouvert',
    run: async (h) => {
      try {
        await editorCutBefore(h, intro(1) + mergedTableHtml(60, MERGED_EVERY, MERGED_SPAN, 1), 8);
        const rep = editorReport();
        const rows = editorRows();
        const units = TablePageCut.unitsOf(TablePageCut.rowsOf(h.tiptap().querySelector('table')));
        const startsAGroup = row => units.some(unit => unit.from === row);
        const pass = rep.bands >= 2 && rep.aligned.every(startsAGroup) && rep.overlaps === 0 && rep.textBelow && rows.length === 60;
        return { pass, notes: JSON.stringify(Object.assign({ groups: units.filter(u => u.to - u.from > 1).map(u => u.from + '-' + u.to).join(' ') }, rep)) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_editor_table_made_of_one_merged_group_moves_whole',
    description: 'Éditeur : un tableau dont une case fusionnée lie toutes les lignes passe en entier à la page suivante quand il ne tient pas dans la place restante, même si plus de la moitié tient (la bande est avant lui, aucune ligne n\'est descendue)',
    run: async (h) => {
      try {
        const whole = '<table><tbody><tr><td rowspan="3"><p>R00L0</p><p>R00L1</p></td><td><p>Valeur 0</p></td></tr><tr><td><p>R01L0</p></td></tr><tr><td><p>R02L0</p></td></tr></tbody></table>';
        await loadEditor(h, intro(30) + whole);
        const kids = Array.from(h.tiptap().children);
        const wrapper = kids.find(el => el.classList.contains('tableWrapper'));
        const before = kids.slice(0, kids.indexOf(wrapper)).reduce((sum, el) => sum + layoutHeight(el), 0);
        const m = slicesOf(wrapper, wrapper.querySelector('table'));
        // 70 % du tableau tient dans la place restante : l'ancienne règle (un bloc que l'export coupe reste où sa plus grande partie tient) le laissait là.
        setPageContentHeight(before + 0.7 * m.segs[0]);
        Editor.refreshPaginationPreview();
        await h.sleep(400);
        const bandRect = document.querySelector('#editor-container .v2-page-band').getBoundingClientRect();
        const firstText = editorRows()[0].querySelector('p').getBoundingClientRect();
        const pass = m.segs.length === 1 && document.querySelectorAll('#editor-container .v2-page-band').length === 1 && !hasRowRule()
          && bandRect.bottom <= wrapper.getBoundingClientRect().top + 1.5 && firstText.top >= bandRect.bottom - 1;
        return { pass, notes: JSON.stringify({ slices: m.segs.length, bandBottom: Math.round(bandRect.bottom), tableTop: Math.round(wrapper.getBoundingClientRect().top), rowRule: hasRowRule() }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_editor_merged_rows_taller_than_the_page_keep_the_old_rule',
    description: 'Éditeur : des lignes liées plus hautes que 90 % de la page ne se rangent pas (pdfmake les ferait DISPARAÎTRE) - aucune ligne n\'est descendue, le tableau garde son comportement d\'avant',
    run: async (h) => {
      try {
        const tall = '<table><tbody>' + rowsHtml(0, 2, 1) + '<tr><td rowspan="4"><p>R02L0</p></td><td><p>Valeur 2</p></td></tr>' + [3, 4, 5].map(i => '<tr><td>' + tokenParas(i, 8) + '</td></tr>').join('') + rowsHtml(6, 9, 1) + '</tbody></table>';
        await loadEditor(h, intro(1) + tall);
        setPageContentHeight(300);
        Editor.refreshPaginationPreview();
        await h.sleep(400);
        const rows = TablePageCut.rowsOf(h.tiptap().querySelector('table'));
        const group = TablePageCut.unitsOf(rows)[2];
        const groupPx = (rows[group.to - 1].getBoundingClientRect().bottom - rows[group.from].getBoundingClientRect().top) / zoomOf(rows[0]);
        const pass = group.to - group.from === 4 && groupPx > 0.9 * 300 && !hasRowRule();
        return { pass, notes: JSON.stringify({ groupRows: group.to - group.from, groupPx: Math.round(groupPx), pageContentPx: 300, rowRule: hasRowRule() }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_editor_without_a4_preview_no_cut',
    description: 'Éditeur : sans l\'aperçu A4 il n\'y a pas de pages, donc ni bande ni ligne descendue',
    run: async (h) => {
      try {
        await loadEditor(h, intro(2) + tableHtml(60, 1));
        h.setA4Preview(false);
        Editor.refreshPaginationPreview();
        await h.sleep(400);
        const pass = document.querySelectorAll('#editor-container .v2-page-band').length === 0 && !hasRowRule();
        return { pass, notes: JSON.stringify({ bands: document.querySelectorAll('#editor-container .v2-page-band').length, rowRule: hasRowRule() }) };
      } finally { restoreEditor(); }
    },
  });

  // --- Éditeur : un saut de page avant une ligne (`data-page-break-before`) ---
  // Un tableau de 12 lignes tient dans la page : sans marque il n'a aucune bande. `markedTableHtml(rows, marks, lines)` marque les lignes données.
  async function editorFits(h, html) {
    await loadEditor(h, html);
    Editor.refreshPaginationPreview();
    await h.sleep(400);
  }
  // Un tableau dont les lignes 1 et 2 sont liées par une case fusionnée (rowspan 2) ; `marks` : les lignes qui portent la marque.
  const mergedPairHtml = marks => '<table><tbody>' + [0, 1, 2, 3, 4, 5].map((i) => {
    const open = i === 1 ? ' rowspan="2"' : '';
    const cells = i === 2 ? '<td><p>' + token(2, 0) + '</p></td>' : '<td' + open + '><p>' + token(i, 0) + '</p></td><td><p>Valeur ' + i + '</p></td>';
    return '<tr' + (marks.includes(i) ? MARK : '') + '>' + cells + '</tr>';
  }).join('') + '</tbody></table>';

  cases.push({
    id: 'table_page_cut_editor_a_marked_row_opens_the_page_even_when_everything_fits',
    description: 'Éditeur : une ligne qui porte un saut de page avant elle ouvre la page 2 alors que tout le tableau tient dans la première - la bande est posée sur le haut de cette ligne, aucun texte recouvert, deux liserés de tableau, document enregistré inchangé ; le même tableau sans la marque n\'a aucune bande',
    run: async (h) => {
      try {
        const k = 5;
        await editorFits(h, intro(2) + markedTableHtml(12, [], 1));
        const plain = editorReport();
        await loadEditor(h, intro(2) + markedTableHtml(12, [k], 1));
        const saved = Editor.getHTML();
        Editor.refreshPaginationPreview();
        await h.sleep(400);
        const rep = editorReport();
        const html = Editor.getHTML();
        const pass = plain.bands === 0 && rep.bands === 1 && rep.aligned[0] === k && rep.overlaps === 0 && rep.textBelow && rep.caps[0] === 1 && hasRowRule()
          && html === saved && !/padding-top/.test(html) && (html.match(/data-page-break-before="true"/g) || []).length === 1;
        return { pass, notes: JSON.stringify(Object.assign({ plainBands: plain.bands, htmlUnchanged: html === saved }, rep)) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_editor_two_marked_rows_make_three_pages',
    description: 'Éditeur : deux lignes marquées font trois pages, chaque bande sur sa ligne, aucun texte recouvert ; une page peut ne porter qu\'une ligne',
    run: async (h) => {
      try {
        await editorFits(h, intro(1) + markedTableHtml(12, [4, 5], 1));
        const rep = editorReport();
        const pass = rep.bands === 2 && rep.aligned[0] === 4 && rep.aligned[1] === 5 && rep.overlaps === 0 && rep.textBelow && rep.caps.every(n => n === 1);
        return { pass, notes: JSON.stringify(rep) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_editor_a_marked_row_and_the_end_of_the_page_both_cut',
    description: 'Éditeur : un saut voulu et le bas de la page coupent chacun là où ils tombent - la page qui suit le saut recommence à la ligne marquée (non plus à la ligne où la page se serait remplie) et se coupe à son tour quand elle est pleine, chaque bande sur une ligne, aucun texte recouvert',
    run: async (h) => {
      try {
        const marked = 6;
        // La page est réglée pour que, sans marque, la coupure tombe devant la ligne 18.
        await editorCutBefore(h, intro(2) + markedTableHtml(34, [marked], 2), 18);
        const rep = editorReport();
        const pass = rep.bands === 2 && rep.aligned[0] === marked && rep.aligned[1] > marked + 12 && rep.aligned[1] < 34 && rep.overlaps === 0 && rep.textBelow;
        return { pass, notes: JSON.stringify(rep) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_editor_a_marked_row_where_the_page_is_full_makes_one_cut',
    description: 'Éditeur : une ligne marquée qui est aussi celle où la page serait pleine ne fait qu\'une coupure (pas de page vide entre les deux)',
    run: async (h) => {
      try {
        const k = 12;
        await editorCutBefore(h, intro(2) + markedTableHtml(24, [k], 2), k);
        const rep = editorReport();
        const pass = rep.bands === 1 && rep.aligned[0] === k && rep.overlaps === 0 && rep.textBelow;
        return { pass, notes: JSON.stringify(rep) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_editor_a_mark_on_the_first_row_or_inside_a_merged_group_is_ignored',
    description: 'Éditeur : une marque sur la première ligne n\'ouvre pas de page vide ni une marque sur une ligne qu\'une case fusionnée recouvre (la case ne se coupe pas en deux) ; posée sur la ligne qui suit le groupe, elle coupe',
    run: async (h) => {
      try {
        await editorFits(h, intro(2) + mergedPairHtml([0, 2]));
        const ignored = editorReport();
        await editorFits(h, intro(2) + mergedPairHtml([0, 2, 3]));
        const after = editorReport();
        const pass = ignored.bands === 0 && after.bands === 1 && after.aligned[0] === 3 && after.overlaps === 0 && after.textBelow;
        return { pass, notes: JSON.stringify({ ignored: ignored.bands, after }) };
      } finally { restoreEditor(); }
    },
  });

  // --- Lecture ---
  cases.push({
    id: 'table_page_cut_reader_seam_falls_between_two_rows',
    description: 'Lecture : même règle que l\'éditeur - la bande est posée sur le haut de la ligne qui ouvre la page 2, aucun texte de ligne dessous, deux liserés de tableau',
    run: async (h) => {
      try {
        const k = 12;
        await readerCutBefore(h, intro(2) + tableHtml(24, 2), k);
        const rep = readerReport();
        const pass = rep.bands === 1 && rep.aligned[0] === k && rep.overlaps === 0 && rep.textBelow && rep.caps[0] === 1;
        return { pass, notes: JSON.stringify(rep) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_reader_each_page_of_a_long_table_is_cut_between_rows',
    description: 'Lecture : un tableau de trois pages a deux coupures, chacune entre deux lignes et sans texte recouvert',
    run: async (h) => {
      try {
        await readerCutBefore(h, intro(1) + tableHtml(60, 1), 20);
        const rep = readerReport();
        const pass = rep.bands === 2 && rep.aligned[0] === 20 && rep.aligned[1] > 20 && rep.overlaps === 0 && rep.textBelow;
        return { pass, notes: JSON.stringify(rep) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_reader_each_page_is_a_whole_sheet_and_the_table_is_clipped',
    description: 'Lecture : chaque page d\'un tableau coupé vaut exactement la hauteur utile, et le tableau est rogné du dessous de la dernière ligne de la page jusqu\'au bas de la bande',
    run: async (h) => {
      try {
        await readerCutBefore(h, intro(1) + tableHtml(60, 1), 20);
        const content = document.querySelector('#reader-container .reader-content');
        const table = content.querySelector(':scope > table');
        const z = zoomOf(content);
        const padTop = parseFloat(getComputedStyle(content).paddingTop) || 0;
        const margins = PageLayout.getMarginsPx();
        const bodyPx = PageLayout.getPageSizePx().height - margins.top - margins.bottom;
        const rects = Array.from(document.querySelectorAll('#reader-container .v2-page-band')).map(b => b.getBoundingClientRect());
        const rep = readerReport();
        const rows = readerRows();
        const firstPage = rects.length ? (rects[0].top - content.getBoundingClientRect().top) / z - padTop : NaN;
        const secondPage = rects.length > 1 ? (rects[1].top - rects[0].bottom) / z : NaN;
        const strips = Array.from(paginationReaderStyle().matchAll(/M-100000 (-?[\d.]+)H100000V(-?[\d.]+)H-100000Z/g)).map(m => ({ top: parseFloat(m[1]), bottom: parseFloat(m[2]) })).filter(t => t.bottom - t.top < 1e5 - 1);
        const tableTop = table.getBoundingClientRect().top;
        const expected = rects.map((r, i) => ({ top: (rows[rep.aligned[i] - 1].getBoundingClientRect().bottom - tableTop) / z + 1, bottom: (r.bottom - tableTop) / z }));
        const clipped = strips.length === 2 && strips.every((t, i) => Math.abs(t.top - expected[i].top) <= 1 && Math.abs(t.bottom - expected[i].bottom) <= 1) && getComputedStyle(table).clipPath !== 'none';
        const pass = rects.length === 2 && Math.abs(firstPage - bodyPx) <= 1.5 && Math.abs(secondPage - bodyPx) <= 1.5 && rep.reserve.every(r => r != null && r >= 0) && rep.textBelow && clipped;
        return { pass, notes: JSON.stringify({ bodyPx: Math.round(bodyPx * 10) / 10, firstPage: Math.round(firstPage * 10) / 10, secondPage: Math.round(secondPage * 10) / 10, reserve: rep.reserve, strips, expected }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_reader_rows_of_a_set_height_are_cut_between_rows_and_each_page_is_a_whole_sheet',
    description: 'Lecture : même règle que l\'éditeur pour un tableau dont les lignes ont une hauteur réglée - coupé entre deux lignes, le texte juste sous la bande, rien de recouvert, chaque page vaut la hauteur utile (la ligne descendue grandit de la descente, sa hauteur réglée comprise)',
    run: async (h) => {
      try {
        const k = 12;
        await readerCutBefore(h, intro(1) + setHeightTableHtml(30, 2), k);
        const content = document.querySelector('#reader-container .reader-content');
        const z = zoomOf(content);
        const padTop = parseFloat(getComputedStyle(content).paddingTop) || 0;
        const margins = PageLayout.getMarginsPx();
        const bodyPx = PageLayout.getPageSizePx().height - margins.top - margins.bottom;
        const rects = Array.from(document.querySelectorAll('#reader-container .v2-page-band')).map(b => b.getBoundingClientRect());
        const rep = readerReport();
        const firstPage = rects.length ? (rects[0].top - content.getBoundingClientRect().top) / z - padTop : NaN;
        const secondPage = rects.length > 1 ? (rects[1].top - rects[0].bottom) / z : NaN;
        const heightRule = /tr:nth-child\(\d+\) \{ height: [\d.]+px !important; \}/.test(paginationReaderStyle());
        const pass = rects.length === 2 && rep.aligned[0] === k && rep.aligned[1] > k && rep.overlaps === 0 && rep.textBelow && rep.caps.every(n => n === 1) && heightRule
          && Math.abs(firstPage - bodyPx) <= 1.5 && Math.abs(secondPage - bodyPx) <= 1.5 && rep.reserve.every(r => r != null && r >= 0);
        return { pass, notes: JSON.stringify({ bodyPx: Math.round(bodyPx * 10) / 10, firstPage: Math.round(firstPage * 10) / 10, secondPage: Math.round(secondPage * 10) / 10, heightRule, rep }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_reader_with_header_and_footer',
    description: 'Lecture : avec un en-tête et un pied de page, chaque coupure de tableau tombe entre deux lignes, sans texte recouvert',
    run: async (h) => {
      try {
        await h.resetEditor();
        h.setA4Preview(true);
        PageLayout.setMarginsMm(null);
        await h.renderReaderMode(tableHtml(48, 1), HEADER_FOOTER);
        await h.sleep(400);
        const rep = readerReport();
        const seamWithZones = !!document.querySelector('#reader-container .v2-page-seam');
        const pass = seamWithZones && rep.bands >= 1 && rep.aligned.every(i => i > 0) && rep.overlaps === 0 && rep.textBelow && rep.caps.every(n => n === 1);
        return { pass, notes: JSON.stringify(Object.assign({ seamWithZones }, rep)) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_reader_row_taller_than_the_page_keeps_the_old_rule',
    description: 'Lecture : une ligne plus haute que 90 % de la page sort de la règle, aucune ligne n\'est descendue',
    run: async (h) => {
      try {
        await h.resetEditor();
        h.setA4Preview(true);
        setPageContentHeight(300);
        const wrapper = await h.renderReaderMode(intro(1) + '<table><tbody>' + rowsHtml(0, 2, 1) + rowHtml(2, 22) + rowsHtml(3, 6, 1) + '</tbody></table>');
        await h.sleep(400);
        const rows = readerRows();
        const tall = rows[2].getBoundingClientRect().height / zoomOf(rows[2]);
        const style = wrapper.querySelector(':scope > style');
        const pass = tall > 0.9 * 300 && !(style && /> tbody > tr:nth-child/.test(style.textContent));
        return { pass, notes: JSON.stringify({ tallRowPx: Math.round(tall), styleHasRowRule: !!(style && /> tbody > tr:nth-child/.test(style.textContent)) }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_editor_and_reader_cut_at_the_same_row',
    description: 'L\'éditeur et la Lecture (même texte, même CSS) ouvrent la page 2 sur la même ligne du tableau',
    run: async (h) => {
      try {
        const k = 12;
        const html = intro(2) + tableHtml(24, 2);
        await editorCutBefore(h, html, k);
        const editor = editorReport();
        // La même page dans la Lecture : les marges réglées pour l'éditeur sont gardées telles quelles.
        await h.renderReaderMode(html);
        await h.sleep(500);
        const reader = readerReport();
        const pass = editor.bands === 1 && reader.bands === 1 && editor.aligned[0] === k && reader.aligned[0] === k && editor.firstOfPage2 === reader.firstOfPage2;
        return { pass, notes: JSON.stringify({ editor, reader }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_reader_merged_rows_pass_together_to_the_next_page',
    description: 'Lecture : même règle que l\'éditeur pour des lignes qu\'une case fusionnée lie - elles passent toutes à la page suivante, la bande est posée sur la première ligne du groupe, aucun texte recouvert',
    run: async (h) => {
      try {
        const html = intro(2) + mergedTableHtml(24, MERGED_EVERY, MERGED_SPAN, 2);
        await h.resetEditor();
        h.setA4Preview(true);
        PageLayout.setMarginsMm(null);
        const wrapper = await h.renderReaderMode(html);
        const rank = sliceRankOfRow(TablePageCut.rowsOf(wrapper.querySelector(':scope > table')), 1 + MERGED_EVERY);
        await readerCutBefore(h, html, rank);
        const rep = readerReport();
        const group = groupSide('#reader-container', readerRows(), 1 + MERGED_EVERY, 1 + MERGED_EVERY + MERGED_SPAN);
        const pass = rep.bands >= 1 && rep.aligned[0] === 1 + MERGED_EVERY && rep.overlaps === 0 && rep.textBelow && rep.caps.every(n => n === 1) && group.below;
        return { pass, notes: JSON.stringify(Object.assign({ rank, group }, rep)) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_editor_and_reader_cut_at_the_same_row_with_merged_cells',
    description: 'L\'éditeur et la Lecture (même texte, même CSS) ouvrent la page 2 sur la même ligne d\'un tableau à cases fusionnées, la première du groupe qu\'une coupure aurait traversé',
    run: async (h) => {
      try {
        const html = intro(2) + mergedTableHtml(24, MERGED_EVERY, MERGED_SPAN, 2);
        await loadEditor(h, html);
        const rank = sliceRankOfRow(TablePageCut.rowsOf(h.tiptap().querySelector('table')), 1 + MERGED_EVERY);
        await editorCutBefore(h, html, rank);
        const editor = editorReport();
        await h.renderReaderMode(html);
        await h.sleep(500);
        const reader = readerReport();
        const pass = editor.bands >= 1 && editor.bands === reader.bands && editor.aligned[0] === 1 + MERGED_EVERY && JSON.stringify(editor.aligned) === JSON.stringify(reader.aligned) && editor.firstOfPage2 === reader.firstOfPage2;
        return { pass, notes: JSON.stringify({ editor, reader }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_reader_merged_rows_taller_than_the_page_keep_the_old_rule',
    description: 'Lecture : des lignes liées plus hautes que 90 % de la page ne se rangent pas - aucune ligne n\'est descendue',
    run: async (h) => {
      try {
        await h.resetEditor();
        h.setA4Preview(true);
        setPageContentHeight(300);
        const tall = '<table><tbody>' + rowsHtml(0, 2, 1) + '<tr><td rowspan="4"><p>R02L0</p></td><td><p>Valeur 2</p></td></tr>' + [3, 4, 5].map(i => '<tr><td>' + tokenParas(i, 8) + '</td></tr>').join('') + rowsHtml(6, 9, 1) + '</tbody></table>';
        const wrapper = await h.renderReaderMode(intro(1) + tall);
        await h.sleep(400);
        const rows = readerRows();
        const group = TablePageCut.unitsOf(TablePageCut.rowsOf(wrapper.querySelector(':scope > table')))[2];
        const groupPx = (rows[group.to - 1].getBoundingClientRect().bottom - rows[group.from].getBoundingClientRect().top) / zoomOf(rows[0]);
        const style = wrapper.querySelector(':scope > style');
        const pass = group.to - group.from === 4 && groupPx > 0.9 * 300 && !(style && /> tbody > tr:nth-child/.test(style.textContent));
        return { pass, notes: JSON.stringify({ groupPx: Math.round(groupPx), styleHasRowRule: !!(style && /> tbody > tr:nth-child/.test(style.textContent)) }) };
      } finally { restoreEditor(); }
    },
  });

  // --- Lecture : un saut de page avant une ligne ---
  async function readerFits(h, html) {
    await h.resetEditor();
    h.setA4Preview(true);
    PageLayout.setMarginsMm(null);
    await h.renderReaderMode(html);
    await h.sleep(400);
  }

  cases.push({
    id: 'table_page_cut_reader_a_marked_row_opens_the_page_even_when_everything_fits',
    description: 'Lecture : même règle que l\'éditeur - une ligne qui porte un saut de page avant elle ouvre la page 2 alors que tout le tableau tient dans la première ; sans la marque, aucune bande',
    run: async (h) => {
      try {
        const k = 5;
        await readerFits(h, intro(2) + markedTableHtml(12, [], 1));
        const plain = readerReport();
        await readerFits(h, intro(2) + markedTableHtml(12, [k], 1));
        const rep = readerReport();
        const pass = plain.bands === 0 && rep.bands === 1 && rep.aligned[0] === k && rep.overlaps === 0 && rep.textBelow && rep.caps[0] === 1;
        return { pass, notes: JSON.stringify(Object.assign({ plainBands: plain.bands }, rep)) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_reader_a_marked_row_and_the_end_of_the_page_both_cut',
    description: 'Lecture : un saut voulu et le bas de la page coupent chacun là où ils tombent, la page qui suit le saut recommence à la ligne marquée',
    run: async (h) => {
      try {
        const marked = 6;
        await readerCutBefore(h, intro(2) + markedTableHtml(34, [marked], 2), 18);
        const rep = readerReport();
        const pass = rep.bands === 2 && rep.aligned[0] === marked && rep.aligned[1] > marked + 12 && rep.aligned[1] < 34 && rep.overlaps === 0 && rep.textBelow;
        return { pass, notes: JSON.stringify(rep) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_reader_a_mark_on_the_first_row_or_inside_a_merged_group_is_ignored',
    description: 'Lecture : une marque sur la première ligne ou sur une ligne qu\'une case fusionnée recouvre ne coupe pas ; posée sur la ligne qui suit le groupe, elle coupe',
    run: async (h) => {
      try {
        await readerFits(h, intro(2) + mergedPairHtml([0, 2]));
        const ignored = readerReport();
        await readerFits(h, intro(2) + mergedPairHtml([0, 2, 3]));
        const after = readerReport();
        const pass = ignored.bands === 0 && after.bands === 1 && after.aligned[0] === 3 && after.overlaps === 0 && after.textBelow;
        return { pass, notes: JSON.stringify({ ignored: ignored.bands, after }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_editor_and_reader_cut_at_the_same_marked_rows',
    description: 'L\'éditeur et la Lecture ouvrent leurs pages sur les mêmes lignes quand le tableau porte des sauts voulus et des coupures de place',
    run: async (h) => {
      try {
        const html = intro(2) + markedTableHtml(34, [6], 2);
        await editorCutBefore(h, html, 18);
        const editor = editorReport();
        await h.renderReaderMode(html);
        await h.sleep(500);
        const reader = readerReport();
        const pass = editor.bands === 2 && JSON.stringify(editor.aligned) === JSON.stringify(reader.aligned) && editor.firstOfPage2 === reader.firstOfPage2;
        return { pass, notes: JSON.stringify({ editor, reader }) };
      } finally { restoreEditor(); }
    },
  });

  // --- PDF ---
  // Les tableaux d'un docDefinition pdfmake (le nœud qui porte `table`), à n'importe quelle profondeur.
  function findTables(node, out) {
    out = out || [];
    if (!node || typeof node !== 'object') return out;
    if (node.table && typeof node.table === 'object') out.push(node);
    ['content', 'stack', 'columns', 'ul', 'ol'].forEach(key => { if (node[key]) findTables(node[key], out); });
    if (Array.isArray(node)) node.forEach(child => findTables(child, out));
    if (node.table && Array.isArray(node.table.body)) node.table.body.forEach(row => row.forEach(cell => findTables(cell, out)));
    return out;
  }
  // Les tableaux du document, sans les tableaux imbriqués que tableFrom pose à la place des lignes d'un groupe lié par une case fusionnée (`_unitTable`), et ces derniers seuls.
  const outerTablesOf = content => findTables(content).filter(t => !t._unitTable);
  const unitTablesOf = content => findTables(content).filter(t => t._unitTable);
  // Les jetons « R07L1 » que pdf.js lit sur chaque page : { page, row, line }.
  function pdfTokens(gt) {
    const found = [];
    gt.pages.forEach((page, p) => page.textItems.forEach(item => {
      const re = /R(\d+)L(\d+)/g;
      let m;
      while ((m = re.exec(item.str))) found.push({ page: p, row: Number(m[1]), line: Number(m[2]) });
    }));
    return found;
  }
  // Rangs des lignes dont le texte est sur deux pages (ou plus).
  function splitRows(tokens) {
    const pagesOf = {};
    tokens.forEach(t => { (pagesOf[t.row] = pagesOf[t.row] || new Set()).add(t.page); });
    return Object.keys(pagesOf).filter(r => pagesOf[r].size > 1).map(Number);
  }
  async function pdfOf(h, html) {
    const result = await h.exportPdfContent(html, null, PageLayout.getMarginsPt());
    const gt = await h.extractPdfGroundTruth(result.base64);
    return { result, gt, tokens: pdfTokens(gt) };
  }

  cases.push({
    id: 'table_page_cut_pdf_no_row_is_split_across_two_pages',
    description: 'PDF (relu par pdf.js) : aucune ligne de tableau n\'a son texte sur deux pages, quel que soit l\'endroit où tombe le saut - le texte d\'introduction est allongé d\'une ligne à la fois pour faire passer le saut par tous les endroits d\'une ligne',
    run: async (h) => {
      try {
        await h.resetEditor();
        PageLayout.setMarginsMm(null);
        const runs = [];
        let somePageHasRoomLeft = false;
        for (let lines = 0; lines <= 4; lines++) {
          const { gt, tokens } = await pdfOf(h, intro(lines) + tableHtml(40, 3));
          const rowsOnPages = {};
          tokens.forEach(t => { rowsOnPages[t.row] = t.page; });
          const rowsPerPage = gt.pages.map((_, p) => Object.keys(rowsOnPages).filter(r => rowsOnPages[r] === p).length);
          // Une page sans son dernier ligne de tableau complète : le saut est tombé dans une ligne, que la règle a passée en entier à la page suivante.
          const lastOnFirst = Math.max(...tokens.filter(t => t.page === 0).map(t => t.row));
          const lowest = Math.max(...gt.pages[0].textItems.map(it => it.y));
          if (gt.pages[0].height - lowest > 60) somePageHasRoomLeft = true;
          runs.push({ introLines: lines, pages: gt.pages.length, rowsPerPage, split: splitRows(tokens), tokens: tokens.length, lastOnFirst });
        }
        const pass = runs.every(r => r.split.length === 0 && r.pages >= 2 && r.tokens === 40 * 3) && somePageHasRoomLeft;
        return { pass, notes: JSON.stringify({ somePageHasRoomLeft, runs }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_pdf_rows_of_a_set_height_are_kept_whole_and_keep_their_height',
    description: 'PDF (relu par pdf.js) : un tableau de document dont les lignes ont une hauteur réglée se range comme un autre - dontBreakRows posé, aucune ligne n\'a son texte sur deux pages quel que soit l\'endroit du saut (le texte d\'introduction est allongé d\'une ligne à la fois), tout le texte est là - et chaque ligne garde sa hauteur réglée (`heights`)',
    run: async (h) => {
      try {
        await h.resetEditor();
        PageLayout.setMarginsMm(null);
        const total = 30;
        const runs = [];
        for (let introLines = 0; introLines <= 4; introLines++) {
          const { result, gt, tokens } = await pdfOf(h, intro(introLines) + setHeightTableHtml(total, 2));
          const outer = outerTablesOf(result.content)[0];
          const heights = outer.table.heights || [];
          runs.push({ introLines, pages: gt.pages.length, seen: new Set(tokens.map(t => t.row + ':' + t.line)).size, split: splitRows(tokens), dontBreakRows: !!outer.table.dontBreakRows, heights: heights.length, numeric: heights.every(v => typeof v === 'number') });
        }
        const pass = runs.every(r => r.pages >= 2 && r.seen === total * 2 && r.split.length === 0 && r.dontBreakRows && r.heights === total && r.numeric);
        return { pass, notes: JSON.stringify({ runs }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_pdf_keeps_every_row_whole_flag_only_on_tables_that_can_take_it',
    description: 'PDF : dontBreakRows est posé sur le tableau du flux principal - des cases fusionnées sur plusieurs lignes comprises : leurs lignes sont alors UNE ligne du tableau, qui porte un tableau imbriqué - et seulement là : pas sur une ligne trop haute pour une page, ni un tableau dans une colonne',
    run: async (h) => {
      try {
        await h.resetEditor();
        PageLayout.setMarginsMm(null);
        const flagOf = async html => {
          const { result } = await pdfOf(h, html);
          const tables = outerTablesOf(result.content);
          return tables.length ? tables.map(t => !!t.table.dontBreakRows) : null;
        };
        const merged = '<table><tbody><tr><td rowspan="2"><p>A</p></td><td><p>B</p></td></tr><tr><td><p>C</p></td></tr>' + rowsHtml(2, 8, 1) + '</tbody></table>';
        const tall = '<table><tbody>' + rowsHtml(0, 2, 1) + rowHtml(2, 90) + rowsHtml(3, 5, 1) + '</tbody></table>';
        const inColumn = '<div class="two-columns-zone" style="--layout-left: 50%"><div class="two-columns-column">' + tableHtml(6, 1) + '</div><div class="two-columns-column"><p>Texte à côté</p></div></div>';
        const got = { plain: await flagOf(tableHtml(8, 1)), merged: await flagOf(merged), tall: await flagOf(tall), inColumn: await flagOf(inColumn) };
        const mergedPdf = await pdfOf(h, merged);
        const mergedBody = outerTablesOf(mergedPdf.result.content)[0].table.body;
        const groups = unitTablesOf(mergedPdf.result.content);
        const pass = JSON.stringify(got.plain) === '[true]' && JSON.stringify(got.merged) === '[true]' && JSON.stringify(got.tall) === '[false]' && !!got.inColumn && got.inColumn.every(f => f === false)
          && mergedBody.length === 7 && groups.length === 1 && groups[0].table.body.length === 2 && !groups[0].table.dontBreakRows;
        return { pass, notes: JSON.stringify(Object.assign(got, { mergedRows: mergedBody.length, groupTables: groups.length })) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_pdf_row_taller_than_a_page_is_never_lost',
    description: 'PDF : une ligne plus haute que la page ne disparaît pas (pdfmake avec dontBreakRows la ferait disparaître : ni sur la page 1, ni sur la page 2) - tout son texte est dans le PDF',
    run: async (h) => {
      try {
        await h.resetEditor();
        PageLayout.setMarginsMm(null);
        const html = '<table><tbody>' + rowsHtml(0, 2, 1) + rowHtml(2, 90) + rowsHtml(3, 5, 1) + '</tbody></table>';
        const { tokens, gt } = await pdfOf(h, html);
        const expected = 2 * 1 + 90 + 2 * 1;
        const seen = new Set(tokens.map(t => t.row + ':' + t.line));
        const pass = seen.size === expected;
        return { pass, notes: JSON.stringify({ expected, found: seen.size, pages: gt.pages.length }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_pdf_table_with_a_layered_image_keeps_the_old_rule',
    description: 'PDF : un tableau qui porte une image en calque (ancienne, sans grille de page) garde l\'ancien rangement des lignes - avec dontBreakRows, pdfmake note le texte de ses cases sans le décalage de la colonne et l\'image partait à gauche de la page',
    run: async (h) => {
      try {
        await h.resetEditor();
        h.setA4Preview(true);
        PageLayout.setMarginsMm(null);
        const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
        const img = '<img class="editor-image" src="' + png + '" alt="Image" style="width: 60px; position: absolute; left: 40px; top: 6px; z-index: 5;" data-layer="front" data-wrap="inline">';
        const cell = t => '<td><p>' + t + '</p></td>';
        const html = '<p>Avant</p><table><tbody><tr>' + cell('A1') + cell('B1') + cell('C1') + '</tr><tr>' + cell('A2') + cell('B2') + '<td><p>C2 ancre ' + img + '</p></td></tr></tbody></table><p>Après</p>';
        const { result, gt } = await pdfOf(h, html);
        const flags = findTables(result.content).map(t => !!t.table.dontBreakRows);
        const anchor = gt.pages[0].textItems.find(item => item.str.startsWith('C2'));
        const image = gt.pages[0].images[0];
        // L'image est dans la troisième colonne, à côté du texte de sa case (mesuré : 409 pt pour un texte à 384 pt ; partie à 81 pt avec dontBreakRows).
        const pass = JSON.stringify(flags) === '[false]' && !!anchor && !!image && Math.abs(image.x - anchor.x) < 60;
        return { pass, notes: JSON.stringify({ flags, anchorX: anchor && Math.round(anchor.x), imageX: image && Math.round(image.x) }) };
      } finally { restoreEditor(); }
    },
  });

  // --- PDF : des cases fusionnées sur plusieurs lignes ---
  // Les lignes d'un groupe lié par une case fusionnée, les jetons de leurs lignes, sur quelle(s) page(s) pdf.js les lit : `groups` = les rangs de la première ligne de chaque groupe, `span` leur taille.
  const groupPages = (tokens, groups, span) => groups.map((open) => {
    const pages = new Set();
    tokens.forEach(t => { if (t.row >= open && t.row < open + span) pages.add(t.page); });
    return pages.size;
  });

  cases.push({
    id: 'table_page_cut_pdf_merged_rows_stay_on_one_page',
    description: 'PDF (relu par pdf.js) : les lignes qu\'une case fusionnée lie ne sont jamais sur deux pages, quel que soit l\'endroit où tombe le saut - le texte d\'introduction est allongé d\'une ligne à la fois pour le faire passer par tous les endroits d\'un groupe ; tout le texte est là (pdfmake, avec dontBreakRows, perd le texte d\'une case fusionnée)',
    run: async (h) => {
      try {
        await h.resetEditor();
        PageLayout.setMarginsMm(null);
        const total = 40;
        const lines = 3;
        const opens = groupOpeners(total, MERGED_EVERY, MERGED_SPAN);
        const runs = [];
        let somePageHasRoomLeft = false;
        for (let introLines = 0; introLines <= 4; introLines++) {
          const { result, gt, tokens } = await pdfOf(h, intro(introLines) + mergedTableHtml(total, MERGED_EVERY, MERGED_SPAN, lines));
          const lowest = Math.max(...gt.pages[0].textItems.map(it => it.y));
          if (gt.pages[0].height - lowest > 60) somePageHasRoomLeft = true;
          const seen = new Set(tokens.map(t => t.row + ':' + t.line));
          runs.push({ introLines, pages: gt.pages.length, seen: seen.size, split: splitRows(tokens), groupPages: groupPages(tokens, opens, MERGED_SPAN), groupTables: unitTablesOf(result.content).length });
        }
        const pass = somePageHasRoomLeft && runs.every(r => r.pages >= 2 && r.seen === total * lines && r.split.length === 0 && r.groupPages.every(n => n === 1) && r.groupTables === opens.length);
        return { pass, notes: JSON.stringify({ somePageHasRoomLeft, groups: opens.length, runs }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_pdf_merged_title_cell_comes_back_with_its_rows_on_every_page',
    description: 'PDF (relu par pdf.js) : un titre fusionné sur les deux lignes de titres revient avec elles, une fois, tout en haut de chaque page où le tableau se poursuit ; les lignes de données, groupes de lignes liées compris, restent entières',
    run: async (h) => {
      try {
        await h.resetEditor();
        PageLayout.setMarginsMm(null);
        const total = 40;
        const titles = '<tr><th rowspan="2"><p>TITREA0</p></th><th><p>TITREB0</p></th></tr><tr><th><p>TITREB1</p></th></tr>';
        const { result, gt, tokens } = await pdfOf(h, '<table><tbody>' + titles + mergedRowsHtml(total, MERGED_EVERY, MERGED_SPAN, 3) + '</tbody></table>');
        const perPage = gt.pages.map(page => {
          const top = Math.min(...page.textItems.map(it => it.y));
          const at = name => page.textItems.filter(it => it.str.includes(name));
          const a = at('TITREA0'), b = at('TITREB0'), c = at('TITREB1');
          return { a: a.length, b: b.length, c: c.length, atTop: a.length === 1 && b.length === 1 && Math.abs(a[0].y - top) < 1 && Math.abs(b[0].y - top) < 1 && c.length === 1 && c[0].y > a[0].y };
        });
        const outer = outerTablesOf(result.content)[0];
        const groups = groupPages(tokens, groupOpeners(total, MERGED_EVERY, MERGED_SPAN), MERGED_SPAN);
        const pass = gt.pages.length >= 3 && perPage.every(p => p.a === 1 && p.b === 1 && p.c === 1 && p.atTop) && outer.table.headerRows === 1 && tokens.length === total * 3 && splitRows(tokens).length === 0 && groups.every(n => n === 1);
        return { pass, notes: JSON.stringify({ pages: gt.pages.length, perPage, headerRows: outer.table.headerRows, tokens: tokens.length, groups }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_pdf_merged_rows_taller_than_the_page_keep_the_old_rule',
    description: 'PDF : des lignes liées plus hautes que 90 % de la page gardent l\'ancien rangement (pdfmake perdrait leur texte avec dontBreakRows) - pas de dontBreakRows, pas de tableau imbriqué, et tout le texte est dans le PDF',
    run: async (h) => {
      try {
        await h.resetEditor();
        PageLayout.setMarginsMm(null);
        const tall = '<table><tbody>' + rowsHtml(0, 2, 1) + '<tr><td rowspan="4"><p>R02L0</p></td><td><p>Valeur 2</p></td></tr>' + [3, 4, 5].map(i => '<tr><td>' + tokenParas(i, 20) + '</td></tr>').join('') + rowsHtml(6, 9, 1) + '</tbody></table>';
        const { result, tokens, gt } = await pdfOf(h, tall);
        const expected = 2 + 1 + 3 * 20 + 3;
        const seen = new Set(tokens.map(t => t.row + ':' + t.line));
        const outer = outerTablesOf(result.content);
        const pass = outer.length === 1 && !outer[0].table.dontBreakRows && unitTablesOf(result.content).length === 0 && seen.size === expected;
        return { pass, notes: JSON.stringify({ expected, found: seen.size, pages: gt.pages.length, dontBreakRows: outer.length ? !!outer[0].table.dontBreakRows : null, groupTables: unitTablesOf(result.content).length }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_pdf_table_made_of_one_merged_group_moves_whole',
    description: 'PDF (relu par pdf.js) : un tableau dont une case fusionnée lie toutes les lignes ne se coupe jamais - il passe en entier à la page suivante quand il ne tient pas dans la place restante, le texte d\'introduction étant allongé d\'un paragraphe à la fois',
    run: async (h) => {
      try {
        await h.resetEditor();
        PageLayout.setMarginsMm(null);
        const whole = '<table><tbody><tr><td rowspan="3"><p>R00L0</p><p>R00L1</p></td><td><p>Valeur 0</p></td></tr><tr><td><p>R01L0</p><p>R01L1</p></td></tr><tr><td><p>R02L0</p><p>R02L1</p></td></tr></tbody></table>';
        const runs = [];
        // Un paragraphe d'introduction fait 14,9 pt, une page 786 pt utiles, le tableau (trois lignes de deux lignes de texte) une centaine : il change de page entre 46 et 53 paragraphes.
        for (let introLines = 44; introLines <= 54; introLines++) {
          const { result, gt, tokens } = await pdfOf(h, intro(introLines) + whole);
          const introPages = new Set();
          gt.pages.forEach((page, p) => page.textItems.forEach(it => { if (it.str.includes('Introduction')) introPages.add(p); }));
          runs.push({ introLines, tablePages: Array.from(new Set(tokens.map(t => t.page))), introPages: Array.from(introPages), found: tokens.length, groupTables: unitTablesOf(result.content).length, dont: !!outerTablesOf(result.content)[0].table.dontBreakRows });
        }
        // Dans tous les cas le tableau est sur une seule page, tout son texte est là ; et pour certains il est passé à la page 2 alors que l'introduction tient en entier sur la page 1.
        const oneSidedOnly = runs.every(r => r.tablePages.length === 1 && r.found === 6 && r.groupTables === 1 && r.dont);
        const moved = runs.some(r => r.tablePages[0] === 1 && r.introPages.length === 1 && r.introPages[0] === 0);
        return { pass: oneSidedOnly && moved, notes: JSON.stringify({ moved, runs: runs.map(r => r.introLines + ':table p' + r.tablePages.join('+') + ', intro p' + r.introPages.join('+')) }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_pdf_caption_follows_the_last_group_of_merged_rows',
    description: 'PDF : un tableau dont les dernières lignes sont liées, suivi d\'une légende (« Rester ensemble »), est rendu en deux morceaux - tout sauf le dernier groupe, puis ce groupe seul, une ligne du tableau qui porte un tableau imbriqué',
    run: async (h) => {
      try {
        await h.resetEditor();
        PageLayout.setMarginsMm(null);
        const html = '<table><tbody>' + rowsHtml(0, 5, 1) + '<tr><td rowspan="2"><p>R05L0</p></td><td><p>Valeur 5</p></td></tr><tr><td><p>R06L0</p></td></tr></tbody></table><p data-caption="true">Tableau un</p>';
        const { result } = await pdfOf(h, html);
        const tables = outerTablesOf(result.content);
        const tail = tables[1];
        const pass = tables.length === 2 && tables[0].table.body.length === 5 && tail.table.body.length === 1 && !!tail._keepTail && !!tail.table.body[0][0]._unitTable && unitTablesOf(result.content).length === 1;
        return { pass, notes: JSON.stringify({ tables: tables.map(t => t.table.body.length), keepTail: tail ? !!tail._keepTail : null, groupTables: unitTablesOf(result.content).length }) };
      } finally { restoreEditor(); }
    },
  });

  // Le tableau imbriqué d'un groupe reprend exactement les colonnes, les traits et les marges du tableau à plat (marges négatives = le rembourrage de la ligne qui le porte ; traits du contour à
  // zéro) : le même document, à plat (les lignes du groupe dans le tableau, comme avant) et en groupes, se lit pareil dans pdf.js. Sans fond de case : le fond d'une ligne rangée par dontBreakRows est
  // peint après les traits qui le touchent, avec ou sans groupe (ce n'est pas ce qui se mesure ici).
  cases.push({
    id: 'table_page_cut_pdf_merged_group_is_drawn_like_the_flat_table',
    description: 'PDF (relu par pdf.js) : le tableau imbriqué d\'un groupe de lignes liées est peint comme le même tableau à plat - les textes aux mêmes positions (0,05 pt près), et à peine un pixel de trait qui diffère (les jonctions de deux traits qui se touchent)',
    run: async (h) => {
      try {
        await h.resetEditor();
        PageLayout.setMarginsMm(null);
        const html = '<p>Avant</p><table><tbody><tr><td rowspan="2"><p>A1</p><p>A2</p><p>A3</p></td><td><p>B0</p></td><td><p>C0</p></td></tr><tr><td><p>B1</p><p>B1b</p></td><td><p>C1</p></td></tr>'
          + '<tr><td><p>A-solo</p></td><td><p>B-solo</p></td><td><p>C-solo</p></td></tr><tr><td><p>A3</p></td><td rowspan="2"><p>B3x</p><p>B3y</p><p>B3z</p></td><td rowspan="2"><p>C3</p></td></tr><tr><td><p>A4</p></td></tr></tbody></table><p>Après</p>';
        const grouped = await h.exportPdfContent(html, null, PageLayout.getMarginsPt());
        const flat = await h.exportPdfContent(html, null, PageLayout.getMarginsPt());
        const flatTable = outerTablesOf(flat.content)[0];
        const groupTables = unitTablesOf(grouped.content).length;
        // Les lignes d'un groupe passent du tableau imbriqué au tableau à plat, avec leurs hauteurs (`heights` : un nombre par ligne, 'auto' pour la ligne qui porte le groupe).
        const outerHeights = flatTable.table.heights;
        const flatBody = [];
        const flatHeights = [];
        flatTable.table.body.forEach((row, i) => {
          if (row[0] && row[0]._unitTable) {
            const inner = row[0].table;
            inner.body.forEach((innerRow, j) => { flatBody.push(innerRow); flatHeights.push(Array.isArray(inner.heights) ? inner.heights[j] : 'auto'); });
          } else {
            flatBody.push(row);
            flatHeights.push(Array.isArray(outerHeights) ? outerHeights[i] : 'auto');
          }
        });
        flatTable.table.body = flatBody;
        if (Array.isArray(outerHeights)) flatTable.table.heights = flatHeights;
        flatTable.table.dontBreakRows = false;
        const flatBase64 = await new Promise(resolve => window.pdfMake.createPdf(flat.docDefinition).getBase64(resolve));
        const [truthGrouped, truthFlat] = await Promise.all([h.extractPdfGroundTruth(grouped.base64), h.extractPdfGroundTruth(flatBase64)]);
        const items = truth => truth.pages.flatMap((page, p) => page.textItems.map(it => ({ str: it.str, p, x: it.x, y: it.y })));
        const [a, b] = [items(truthGrouped), items(truthFlat)];
        const sameText = a.length === b.length && a.every((it, i) => it.str === b[i].str && it.p === b[i].p && Math.abs(it.x - b[i].x) < 0.05 && Math.abs(it.y - b[i].y) < 0.05);
        // Les deux fichiers peints sur un canevas, pixel contre pixel (trois fois leur taille).
        await h.ensurePdfJsLoaded();
        const raster = async (base64) => {
          const bin = atob(base64);
          const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
          const pdf = await window.pdfjsLib.getDocument({ data: bytes }).promise;
          const pages = [];
          for (let n = 1; n <= pdf.numPages; n++) {
            const page = await pdf.getPage(n);
            const viewport = page.getViewport({ scale: 3 });
            const canvas = document.createElement('canvas');
            canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
            await page.render({ canvasContext: ctx, viewport }).promise;
            pages.push(ctx.getImageData(0, 0, canvas.width, canvas.height).data);
          }
          return pages;
        };
        const [pixelsGrouped, pixelsFlat] = [await raster(grouped.base64), await raster(flatBase64)];
        let strong = 0;
        pixelsGrouped.forEach((data, p) => { for (let k = 0; k < data.length; k += 4) { if (Math.abs(data[k] - pixelsFlat[p][k]) + Math.abs(data[k + 1] - pixelsFlat[p][k + 1]) + Math.abs(data[k + 2] - pixelsFlat[p][k + 2]) > 60) strong++; } });
        const pass = groupTables === 2 && sameText && pixelsGrouped.length === pixelsFlat.length && strong <= 40;
        return { pass, notes: JSON.stringify({ groupTables, sameText, items: a.length, strongPixels: strong }) };
      } finally { restoreEditor(); }
    },
  });

  // --- PDF : un saut de page avant une ligne (`data-page-break-before`) ---
  // La page (à partir de 0) où chaque ligne a son premier jeton.
  const pageOfRows = tokens => { const pages = {}; tokens.forEach((t) => { if (!(t.row in pages)) pages[t.row] = t.page; }); return pages; };

  cases.push({
    id: 'table_page_cut_pdf_a_marked_row_opens_a_page',
    description: 'PDF (relu par pdf.js) : une ligne qui porte un saut de page avant elle ouvre une page, que la place restante suffise ou non - deux lignes marquées d\'un tableau qui tiendrait sur une page font trois pages de dix lignes, chaque ligne une fois, entière',
    run: async (h) => {
      try {
        await h.resetEditor();
        PageLayout.setMarginsMm(null);
        const { gt, tokens } = await pdfOf(h, markedTableHtml(30, [10, 20], 1));
        const pages = pageOfRows(tokens);
        const perPage = [0, 1, 2].map(p => Object.keys(pages).filter(r => pages[r] === p).map(Number));
        const ok = gt.pages.length === 3 && perPage.every((rows, p) => rows.length === 10 && rows.every(r => r >= p * 10 && r < p * 10 + 10)) && tokens.length === 30 && splitRows(tokens).length === 0;
        return { pass: ok, notes: JSON.stringify({ pages: gt.pages.length, perPage: perPage.map(rows => rows.length), tokens: tokens.length }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_pdf_the_pieces_of_a_marked_table_keep_every_row_whole',
    description: 'PDF (relu par pdf.js) : chaque morceau d\'un tableau à ligne marquée se range comme un tableau (dontBreakRows) - quel que soit l\'endroit où tombe le bas de la page dans un morceau (le texte d\'introduction est allongé d\'une ligne à la fois), aucune ligne n\'a son texte sur deux pages, tout le texte est là, et la ligne marquée est toujours sur une page plus tard que la ligne qui la précède',
    run: async (h) => {
      try {
        await h.resetEditor();
        PageLayout.setMarginsMm(null);
        const runs = [];
        for (let lines = 0; lines <= 4; lines++) {
          const { result, tokens } = await pdfOf(h, intro(lines) + markedTableHtml(40, [14], 3));
          const pages = pageOfRows(tokens);
          const tables = outerTablesOf(result.content);
          runs.push({ introLines: lines, split: splitRows(tokens), tokens: tokens.length, opens: pages[14] > pages[13], pieces: tables.length, whole: tables.every(t => t.table.dontBreakRows === true), breaks: tables.map(t => t.pageBreak || '') });
        }
        const pass = runs.every(r => r.split.length === 0 && r.tokens === 40 * 3 && r.opens && r.pieces === 2 && r.whole && r.breaks.join('|') === '|before');
        return { pass, notes: JSON.stringify(runs) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_pdf_title_rows_come_back_at_the_top_of_every_piece',
    description: 'PDF (relu par pdf.js) : les lignes de titres reviennent en haut de la page que le saut ouvre, comme sur celles où le tableau se poursuit - une fois par page, tout en haut ; chaque ligne de données reste une fois',
    run: async (h) => {
      try {
        await h.resetEditor();
        PageLayout.setMarginsMm(null);
        const html = '<table><tbody>' + titleRowsHtml(1) + Array.from({ length: 40 }, (_, i) => markedRowHtml(i, 1, i === 10 || i === 25)).join('') + '</tbody></table>';
        const { gt, tokens, result } = await pdfOf(h, html);
        const perPage = gt.pages.map((page) => {
          const titles = page.textItems.filter(it => it.str.includes('TITREA0'));
          const topY = Math.min(...page.textItems.map(it => it.y));
          return { titles: titles.length, atTop: titles.length === 1 && Math.abs(titles[0].y - topY) < 1 };
        });
        const pages = pageOfRows(tokens);
        const flags = outerTablesOf(result.content).map(t => t.table.headerRows);
        const pass = gt.pages.length === 3 && perPage.every(p => p.titles === 1 && p.atTop) && pages[10] === 1 && pages[25] === 2 && tokens.length === 40 && flags.join(',') === '1,1,1';
        return { pass, notes: JSON.stringify({ pages: gt.pages.length, perPage, pageOf10: pages[10], pageOf25: pages[25], flags }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_pdf_a_mark_inside_a_merged_group_is_not_followed',
    description: 'PDF : une marque sur une ligne qu\'une case fusionnée recouvre n\'est pas suivie ; celle de la ligne qui suit le groupe l\'est - deux morceaux, le groupe d\'une seule ligne du plan (ses trois lignes de texte ensemble) sur la première page, la ligne marquée en tête de la seconde',
    run: async (h) => {
      try {
        await h.resetEditor();
        PageLayout.setMarginsMm(null);
        const { gt, tokens, result } = await pdfOf(h, mergedPairHtml([0, 2, 3]));
        const tables = outerTablesOf(result.content);
        const pages = pageOfRows(tokens);
        const lengths = tables.map(t => t.table.body.length);
        const pass = tables.length === 2 && lengths.join(',') === '2,3' && gt.pages.length === 2 && [0, 1, 2].every(r => pages[r] === 0) && [3, 4, 5].every(r => pages[r] === 1);
        return { pass, notes: JSON.stringify({ lengths, pages: gt.pages.length, rowPages: pages }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_pdf_marks_are_ignored_where_a_page_cannot_open',
    description: 'PDF : un tableau dans une case de tableau, ou dans une colonne, reste d\'une pièce - la marque n\'y ouvre pas de page ; le tableau du premier niveau qui le porte est inchangé',
    run: async (h) => {
      try {
        await h.resetEditor();
        PageLayout.setMarginsMm(null);
        const inner = markedTableHtml(6, [3], 1);
        const inCell = '<table><tbody><tr><td>' + inner + '</td><td><p>Valeur</p></td></tr><tr><td><p>suite</p></td><td><p>x</p></td></tr></tbody></table>';
        const inColumn = '<div class="two-columns-zone" style="--layout-left: 50%"><div class="two-columns-column">' + inner + '</div><div class="two-columns-column"><p>Texte à côté</p></div></div>';
        const got = {};
        for (const [name, html] of [['cell', inCell], ['column', inColumn]]) {
          const { gt, result } = await pdfOf(h, html);
          const tables = findTables(result.content);
          got[name] = { pages: gt.pages.length, tables: tables.length, breaks: tables.filter(t => t.pageBreak).length, bodies: tables.map(t => t.table.body.length) };
        }
        const pass = got.cell.pages === 1 && got.cell.breaks === 0 && got.column.pages === 1 && got.column.breaks === 0 && got.column.bodies.join(',') === '6';
        return { pass, notes: JSON.stringify(got) };
      } finally { restoreEditor(); }
    },
  });

  // --- Word ---
  cases.push({
    id: 'table_page_cut_docx_every_row_cannot_split',
    description: 'Word : chaque ligne de tableau porte cantSplit (lu dans le .docx généré) - Word passe la ligne entière à la page suivante au lieu de la couper',
    run: async (h) => {
      try {
        await h.resetEditor();
        const parts = await h.exportDocxParts(intro(1) + tableHtml(9, 2), null, null);
        const rows = Array.from(parts.doc.getElementsByTagName('w:tr'));
        const flagged = rows.filter(tr => tr.getElementsByTagName('w:cantSplit').length === 1);
        return { pass: rows.length === 9 && flagged.length === 9, notes: JSON.stringify({ rows: rows.length, flagged: flagged.length }) };
      } finally { restoreEditor(); }
    },
  });

  // Une ligne de la table Word dont CHAQUE paragraphe (celui de la case de continuation d'une case fusionnée compris) garde avec le suivant (<w:keepNext/>), ou aucun.
  const keepsWithNext = tr => { const paras = Array.from(tr.getElementsByTagName('w:p')); return paras.length > 0 && paras.every(p => p.getElementsByTagName('w:keepNext').length === 1); };
  const keepsNothing = tr => Array.from(tr.getElementsByTagName('w:p')).every(p => p.getElementsByTagName('w:keepNext').length === 0);
  const mergeOf = tr => Array.from(tr.getElementsByTagName('w:vMerge')).map(el => el.getAttribute('w:val') || 'continue').join(',');

  cases.push({
    id: 'table_page_cut_docx_merged_rows_keep_with_the_next_row',
    description: 'Word : toutes les lignes qu\'une case fusionnée lie, sauf la dernière, gardent leurs paragraphes avec le suivant (keepNext, case de continuation comprise) - Word ne les sépare pas ; les autres lignes n\'en portent pas, et chaque ligne garde cantSplit',
    run: async (h) => {
      try {
        await h.resetEditor();
        // Six lignes, les lignes 1 à 3 liées.
        const parts = await h.exportDocxParts(mergedTableHtml(6, 4, 3, 1), null, null);
        const rows = Array.from(parts.doc.getElementsByTagName('w:tr'));
        const kept = rows.map(tr => (keepsWithNext(tr) ? 'K' : keepsNothing(tr) ? '-' : '?')).join('');
        const merges = rows.map(mergeOf);
        const cantSplit = rows.every(tr => tr.getElementsByTagName('w:cantSplit').length === 1);
        const pass = rows.length === 6 && kept === '-KK---' && merges.join('|') === '|restart|continue|continue||' && cantSplit;
        return { pass, notes: JSON.stringify({ kept, merges, cantSplit }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_docx_caption_keeps_with_the_last_group_of_merged_rows',
    description: 'Word : une légende qui suit un tableau (« Rester ensemble ») garde avec elle toutes les lignes du dernier groupe de lignes liées - et seulement elles, comme la dernière ligne d\'un tableau sans case fusionnée',
    run: async (h) => {
      try {
        await h.resetEditor();
        const html = '<table><tbody>' + rowsHtml(0, 4, 1) + '<tr><td rowspan="2"><p>R04L0</p></td><td><p>Valeur 4</p></td></tr><tr><td><p>R05L0</p></td></tr></tbody></table><p data-caption="true">Tableau un</p>';
        const parts = await h.exportDocxParts(html, null, null);
        const rows = Array.from(parts.doc.getElementsByTagName('w:tr'));
        const kept = rows.map(tr => (keepsWithNext(tr) ? 'K' : keepsNothing(tr) ? '-' : '?')).join('');
        const plain = await h.exportDocxParts('<table><tbody>' + rowsHtml(0, 6, 1) + '</tbody></table><p data-caption="true">Tableau un</p>', null, null);
        const plainKept = Array.from(plain.doc.getElementsByTagName('w:tr')).map(tr => (keepsWithNext(tr) ? 'K' : keepsNothing(tr) ? '-' : '?')).join('');
        return { pass: rows.length === 6 && kept === '----KK' && plainKept === '-----K', notes: JSON.stringify({ kept, plainKept }) };
      } finally { restoreEditor(); }
    },
  });

  // --- Word : un saut de page avant une ligne coupe le tableau en morceaux ---
  // La forme du corps du document : « p » un paragraphe, « B » un paragraphe qui ouvre une page (pageBreakBefore), « T3 » une table de 3 lignes.
  // Le paragraphe vide que Word veut après un tableau final n'est pas compté.
  function bodyShape(doc) {
    const body = doc.getElementsByTagName('w:body')[0];
    const blocks = Array.from(body.children).filter(el => el.tagName === 'w:p' || el.tagName === 'w:tbl');
    const last = blocks[blocks.length - 1];
    if (last && last.tagName === 'w:p' && !last.getElementsByTagName('w:t').length && !last.getElementsByTagName('w:pageBreakBefore').length) blocks.pop();
    return blocks.map((el) => {
      if (el.tagName === 'w:tbl') return 'T' + Array.from(el.children).filter(k => k.tagName === 'w:tr').length;
      return el.getElementsByTagName('w:pageBreakBefore').length ? 'B' : 'p';
    }).join(' ');
  }
  const rowTexts = tbl => Array.from(tbl.getElementsByTagName('w:tr')).map(tr => Array.from(tr.getElementsByTagName('w:t')).map(t => t.textContent).join(''));
  const tablesOf = doc => Array.from(doc.getElementsByTagName('w:tbl'));

  cases.push({
    id: 'table_page_cut_docx_a_marked_row_opens_a_new_table_on_a_new_page',
    description: 'Word : une ligne qui porte un saut de page avant elle ouvre une nouvelle table que précède un paragraphe de saut de page (Word n\'a pas de saut avant une ligne) - deux tables de 3 et 5 lignes, chaque ligne garde cantSplit, et les lignes sont celles du tableau, dans l\'ordre, une fois chacune',
    run: async (h) => {
      try {
        await h.resetEditor();
        const parts = await h.exportDocxParts(intro(1) + markedTableHtml(8, [3], 1), null, null);
        const shape = bodyShape(parts.doc);
        const tables = tablesOf(parts.doc);
        const texts = tables.map(rowTexts);
        const all = texts.flat().map(t => (t.match(/R(\d+)L0/) || [])[1]).join(',');
        const cantSplit = Array.from(parts.doc.getElementsByTagName('w:tr')).every(tr => tr.getElementsByTagName('w:cantSplit').length === 1);
        const pass = shape === 'p T3 B T5' && all === '00,01,02,03,04,05,06,07' && cantSplit;
        return { pass, notes: JSON.stringify({ shape, all, cantSplit }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_docx_two_marked_rows_make_three_tables',
    description: 'Word : deux lignes marquées font trois tables séparées chacune par un paragraphe de saut de page ; un tableau sans marque reste une seule table, sans paragraphe de saut',
    run: async (h) => {
      try {
        await h.resetEditor();
        const marked = await h.exportDocxParts(markedTableHtml(9, [2, 6], 1), null, null);
        const plain = await h.exportDocxParts(tableHtml(9, 1), null, null);
        const pass = bodyShape(marked.doc) === 'T2 B T4 B T3' && bodyShape(plain.doc) === 'T9';
        return { pass, notes: JSON.stringify({ marked: bodyShape(marked.doc), plain: bodyShape(plain.doc) }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_docx_title_rows_come_back_on_every_piece',
    description: 'Word : les lignes de titres reviennent en haut de chaque morceau, marquées comme lignes de titres (tblHeader), une fois de plus par morceau ; une ligne marquée qui suit tout juste les titres laisse les titres seuls sur le premier morceau',
    run: async (h) => {
      try {
        await h.resetEditor();
        const html = '<table><tbody>' + titleRowsHtml(1) + markedRowHtml(0, 1, false) + markedRowHtml(1, 1, false) + markedRowHtml(2, 1, true) + markedRowHtml(3, 1, false) + markedRowHtml(4, 1, true) + markedRowHtml(5, 1, false) + '</tbody></table>';
        const parts = await h.exportDocxParts(html, null, null);
        const tables = tablesOf(parts.doc);
        const firsts = tables.map(tbl => rowTexts(tbl)[0]);
        const flags = tables.map(tbl => Array.from(tbl.getElementsByTagName('w:tr')).map(tr => (isTitleRow(tr) ? 'H' : '-')).join(''));
        const pass = bodyShape(parts.doc) === 'T3 B T3 B T3' && firsts.every(t => t.startsWith('TITREA0')) && flags.join('|') === 'H--|H--|H--';
        // Un saut juste après le titre : le premier morceau ne garde que le titre.
        const early = await h.exportDocxParts('<table><tbody>' + titleRowsHtml(1) + markedRowHtml(0, 1, true) + markedRowHtml(1, 1, false) + '</tbody></table>', null, null);
        return { pass: pass && bodyShape(early.doc) === 'T1 B T3', notes: JSON.stringify({ shape: bodyShape(parts.doc), firsts, flags, early: bodyShape(early.doc) }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_docx_a_mark_inside_a_merged_group_does_not_cut_it',
    description: 'Word : une marque sur une ligne qu\'une case fusionnée recouvre n\'est pas suivie (la case ne se coupe pas en deux), celle de la ligne qui suit le groupe l\'est ; la table du morceau garde sa fusion (vMerge restart puis continue)',
    run: async (h) => {
      try {
        await h.resetEditor();
        const parts = await h.exportDocxParts(mergedPairHtml([0, 2, 3]), null, null);
        const tables = tablesOf(parts.doc);
        const merges = tables.map(tbl => Array.from(tbl.getElementsByTagName('w:tr')).map(mergeOf).join('|'));
        const pass = bodyShape(parts.doc) === 'T3 B T3' && merges[0] === '|restart|continue' && merges[1] === '||';
        return { pass, notes: JSON.stringify({ shape: bodyShape(parts.doc), merges }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_docx_marks_are_ignored_where_a_page_cannot_open',
    description: 'Word : un tableau dans une case de tableau, ou dans une colonne, reste d\'une pièce - la marque n\'y ouvre pas de page (aucun paragraphe de saut) ; le tableau du premier niveau qui le porte est inchangé',
    run: async (h) => {
      try {
        await h.resetEditor();
        const inner = markedTableHtml(6, [3], 1);
        const inCell = '<table><tbody><tr><td>' + inner + '</td><td><p>Valeur</p></td></tr><tr><td><p>suite</p></td><td><p>x</p></td></tr></tbody></table>';
        const parts = await h.exportDocxParts(inCell, null, null);
        const breakParagraphs = Array.from(parts.doc.getElementsByTagName('w:pageBreakBefore')).length;
        const pass = bodyShape(parts.doc) === 'T2' && tablesOf(parts.doc).length === 2 && breakParagraphs === 0;
        return { pass, notes: JSON.stringify({ shape: bodyShape(parts.doc), tables: tablesOf(parts.doc).length, breakParagraphs }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_docx_a_page_break_before_a_marked_table_still_opens_the_page',
    description: 'Word : un saut de page posé avant un tableau à lignes marquées ouvre bien la page du premier morceau (un seul paragraphe de saut devant, puis un par marque)',
    run: async (h) => {
      try {
        await h.resetEditor();
        const parts = await h.exportDocxParts('<p>Avant</p><div class="page-break-marker"></div>' + markedTableHtml(6, [3], 1), null, null);
        const shape = bodyShape(parts.doc);
        return { pass: shape === 'p B T3 B T3', notes: JSON.stringify({ shape }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_docx_a_caption_keeps_with_the_last_row_of_the_last_piece',
    description: 'Word : la légende qui suit un tableau coupé en morceaux reste avec la dernière ligne du dernier morceau (keepNext), et seulement elle',
    run: async (h) => {
      try {
        await h.resetEditor();
        const parts = await h.exportDocxParts(markedTableHtml(6, [3], 1) + '<p data-caption="true">Tableau un</p>', null, null);
        const tables = tablesOf(parts.doc);
        const kept = tables.map(tbl => Array.from(tbl.getElementsByTagName('w:tr')).map(tr => (keepsWithNext(tr) ? 'K' : keepsNothing(tr) ? '-' : '?')).join(''));
        const pass = bodyShape(parts.doc) === 'T3 B T3 p' && kept.join('|') === '---|--K';
        return { pass, notes: JSON.stringify({ shape: bodyShape(parts.doc), kept }) };
      } finally { restoreEditor(); }
    },
  });

  // --- Lignes de titres, côté aperçu : l'éditeur et la Lecture les reprennent comme le PDF et Word (la reprise prend de la place : les pages suivantes portent moins de lignes de données, donc
  // le tableau se coupe plus tôt) et les dessinent en haut de chaque page où le tableau se poursuit. ---
  cases.push({
    id: 'table_page_cut_plan_keeps_room_for_the_title_rows_on_every_page_that_follows',
    description: 'plan() : une page qui s\'ouvre dans le tableau commence par ses lignes de titres (titleUnits, titlePx) : elle porte moins de lignes de données, donc la coupure suivante tombe plus tôt ; pas de reprise quand la coupure est dans les titres eux-mêmes ni avant le tableau',
    run: async () => {
      const segs = Array.from({ length: 10 }, () => 20);
      const without = TablePageCut.plan(0, segs, 105);
      const withTitles = TablePageCut.plan(0, segs, 105, null, null, 0, null, 1, 20);
      const forced = TablePageCut.plan(0, segs, 105, null, segs.map((_, i) => i === 3), 0, null, 1, 20);
      const inTitles = TablePageCut.plan(0, [60, 60, 20, 20], 105, null, null, 0, null, 2, 80);
      const moved = TablePageCut.plan(90, [40, 40], 100, null, null, 0, null, 1, 20);
      const pass = JSON.stringify(without.cuts) === '[5]' && without.consumedAfter === 100
        && JSON.stringify(withTitles.cuts) === '[5,9]' && withTitles.consumedAfter === 40
        && JSON.stringify(forced.cuts) === '[3,7]' && forced.consumedAfter === 80
        && JSON.stringify(inTitles.cuts) === '[1]' && inTitles.consumedAfter === 100
        && moved.blockBreakBefore && moved.cuts.length === 0 && moved.consumedAfter === 80;
      return { pass, notes: JSON.stringify({ without, withTitles, forced, inTitles, moved }) };
    },
  });

  // Pour chaque bande de couture : la copie des titres qu'elle porte, et la première ligne de données (numéro de « R07L0 ») dont le texte est sous la bande et la copie. Les rangs de lignes sont
  // ceux du jeton, pas ceux du tableau (la ligne de titres compte pour une ligne de plus dans le tableau).
  function titleSeamReport(containerSelector, rowEls) {
    const bands = Array.from(document.querySelectorAll(containerSelector + ' .v2-page-band'));
    const dataRows = rowEls.map(row => ({ label: (row.querySelector('p') || {}).textContent || '', top: (row.querySelector('p') || row).getBoundingClientRect().top }));
    const firstTitle = rowEls.find(row => row.querySelector('th'));
    const titleCell = firstTitle ? firstTitle.querySelector('th') : null;
    return bands.map((band) => {
      const bandRect = band.getBoundingClientRect();
      const copy = band.querySelector('.v2-title-copy');
      const copyRect = copy ? copy.getBoundingClientRect() : null;
      const below = copyRect ? copyRect.bottom : bandRect.bottom;
      const opening = dataRows.find(r => /^R\d+L0$/.test(r.label) && r.top >= below - 1);
      const copyCell = copy ? copy.querySelector('th') : null;
      return {
        hasCopy: !!copy,
        text: copy ? copy.textContent.replace(/\s+/g, '') : null,
        gap: copyRect ? Math.round((copyRect.top - bandRect.bottom) * 10) / 10 : null,
        height: copyRect ? Math.round(copyRect.height * 10) / 10 : null,
        belowGap: opening && copyRect ? Math.round((opening.top - copyRect.bottom) * 10) / 10 : null,
        opening: opening ? Number(opening.label.slice(1, opening.label.indexOf('L'))) : null,
        sameBorder: !!(copyCell && titleCell) && getComputedStyle(copyCell).borderTopWidth === getComputedStyle(titleCell).borderTopWidth && getComputedStyle(copyCell).borderTopStyle === getComputedStyle(titleCell).borderTopStyle,
        sameFont: !!(copyCell && titleCell) && getComputedStyle(copyCell).fontWeight === getComputedStyle(titleCell).fontWeight && getComputedStyle(copyCell).fontSize === getComputedStyle(titleCell).fontSize,
        sameWidth: !!(copyCell && titleCell) && Math.abs(copyCell.getBoundingClientRect().width - titleCell.getBoundingClientRect().width) < 1,
        tableHeight: copy ? Math.round(copy.querySelector('table').getBoundingClientRect().height * 10) / 10 : null,
        titleHeight: titleCell ? Math.round(titleCell.closest('tr').getBoundingClientRect().height * 10) / 10 : null,
      };
    });
  }
  const firstRowsOnPdfPages = tokens => {
    const pages = {};
    tokens.forEach((t) => { pages[t.page] = Math.min(t.row, pages[t.page] === undefined ? Infinity : pages[t.page]); });
    return Object.keys(pages).map(Number).sort((a, b) => a - b).map(page => pages[page]);
  };
  const titleHtml = titledTableHtml(70, 3, 1);

  cases.push({
    id: 'table_page_cut_editor_title_rows_come_back_on_each_page_and_cut_where_the_pdf_cuts',
    description: 'Éditeur : un tableau à ligne de titres (<th>) la reprend en haut de CHAQUE page où il se poursuit (une copie sous la bande de couture, de la hauteur et de la mise en forme de l\'original, la ligne de données commence juste dessous) et se coupe là où le PDF le coupe : mêmes premières lignes sur chaque page',
    run: async (h) => {
      try {
        await loadEditor(h, titleHtml);
        const report = titleSeamReport('#editor-container', editorRows());
        const labels = report.map(r => r.opening);
        const { tokens } = await pdfOf(h, titleHtml);
        const pdfFirsts = firstRowsOnPdfPages(tokens).slice(1);
        const pass = report.length >= 2 && report.every(r => r.hasCopy && r.text === 'TITREA0TITREB0' && Math.abs(r.gap) < 1.5 && Math.abs(r.height - r.titleHeight) < 1.5 && r.belowGap !== null && r.belowGap >= -1 && r.belowGap < 14 && r.sameBorder && r.sameFont && r.sameWidth && Math.abs(r.tableHeight - r.titleHeight) < 3)
          && JSON.stringify(labels) === JSON.stringify(pdfFirsts.slice(0, labels.length)) && pdfFirsts.length >= labels.length;
        return { pass, notes: JSON.stringify({ report, labels, pdfFirsts }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_reader_title_rows_come_back_on_each_page_and_cut_where_the_pdf_cuts',
    description: 'Lecture : même chose que l\'éditeur - la ligne de titres revient sous chaque bande de couture où le tableau se poursuit et le tableau se coupe là où le PDF le coupe',
    run: async (h) => {
      try {
        await h.resetEditor();
        h.setA4Preview(true);
        PageLayout.setMarginsMm(null);
        await h.renderReaderMode(titleHtml);
        await h.sleep(400);
        const report = titleSeamReport('#reader-container', readerRows());
        const labels = report.map(r => r.opening);
        const { tokens } = await pdfOf(h, titleHtml);
        const pdfFirsts = firstRowsOnPdfPages(tokens).slice(1);
        const pass = report.length >= 2 && report.every(r => r.hasCopy && r.text === 'TITREA0TITREB0' && Math.abs(r.gap) < 1.5 && Math.abs(r.height - r.titleHeight) < 1.5 && r.belowGap !== null && r.belowGap >= -1 && r.belowGap < 14 && r.sameBorder && r.sameFont && r.sameWidth && Math.abs(r.tableHeight - r.titleHeight) < 3)
          && JSON.stringify(labels) === JSON.stringify(pdfFirsts.slice(0, labels.length)) && pdfFirsts.length >= labels.length;
        return { pass, notes: JSON.stringify({ report, labels, pdfFirsts }) };
      } finally { restoreEditor(); }
    },
  });

  // --- Lignes de titres : elles reviennent en haut de chaque page où le tableau se poursuit (PDF : headerRows de pdfmake ; Word : tblHeader). L'aperçu de l'éditeur et la Lecture font de même (cas
  // plus haut). ---
  cases.push({
    id: 'table_page_cut_pdf_title_rows_come_back_at_the_top_of_every_page',
    description: 'PDF (relu par pdf.js) : un tableau dont la première ligne est faite de cases de titre (<th>) répète ces titres en haut de CHAQUE page où il se poursuit, tout en haut de la page ; chaque ligne de données reste une fois, entière',
    run: async (h) => {
      try {
        await h.resetEditor();
        PageLayout.setMarginsMm(null);
        const { gt, tokens } = await pdfOf(h, titledTableHtml(40, 3, 1));
        const perPage = gt.pages.map(page => {
          const titles = page.textItems.filter(it => it.str.includes('TITREA0'));
          const topY = Math.min(...page.textItems.map(it => it.y));
          return { titles: titles.length, atTop: titles.length === 1 && Math.abs(titles[0].y - topY) < 1 };
        });
        const pass = gt.pages.length >= 3 && perPage.every(p => p.titles === 1 && p.atTop) && tokens.length === 40 * 3 && splitRows(tokens).length === 0;
        return { pass, notes: JSON.stringify({ pages: gt.pages.length, perPage, tokens: tokens.length, split: splitRows(tokens) }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_pdf_two_title_rows_both_come_back',
    description: 'PDF : deux lignes de titres en tête reviennent toutes les deux, dans l\'ordre, en haut de chaque page',
    run: async (h) => {
      try {
        await h.resetEditor();
        PageLayout.setMarginsMm(null);
        const { gt } = await pdfOf(h, titledTableHtml(40, 3, 2));
        const perPage = gt.pages.map(page => {
          const sorted = page.textItems.slice().sort((a, b) => a.y - b.y || a.x - b.x).map(it => it.str.trim()).filter(Boolean);
          return sorted.slice(0, 4).join('|');
        });
        const expected = 'TITREA0|TITREB0|TITREA1|TITREB1';
        const pass = gt.pages.length >= 3 && perPage.every(top => top === expected);
        return { pass, notes: JSON.stringify({ pages: gt.pages.length, perPage }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_pdf_title_rows_flag_follows_the_cells',
    description: 'PDF : headerRows vaut le nombre de lignes du début dont TOUTES les cases sont des cases de titre (un titre fusionné sur deux lignes de titres : un seul groupe, donc une ligne du tableau) ; zéro sans cases de titre, avec une ligne mêlant titres et données, quand une case de titre fusionnée déborde sur une ligne de données, quand tout le tableau est fait de titres, dans une colonne, dans un tableau de document dont les lignes ont une hauteur réglée (même règle que les autres) et dans le modèle Grille (aucune ligne de titres)',
    run: async (h) => {
      const realActive = GridEditor.isActive;
      try {
        await h.resetEditor();
        PageLayout.setMarginsMm(null);
        const flagOf = async html => {
          const { result } = await pdfOf(h, html);
          const tables = outerTablesOf(result.content);
          return tables.length ? tables.map(t => t.table.headerRows) : null;
        };
        const mixed = '<table><tbody><tr><th><p>T</p></th><td><p>D</p></td></tr>' + rowsHtml(0, 5, 1) + '</tbody></table>';
        const spanning = '<table><tbody><tr><th rowspan="2"><p>T</p></th><th><p>U</p></th></tr><tr><td><p>D</p></td></tr>' + rowsHtml(0, 5, 1) + '</tbody></table>';
        const spanningTitles = '<table><tbody><tr><th rowspan="2"><p>T</p></th><th><p>U</p></th></tr><tr><th><p>V</p></th></tr>' + rowsHtml(0, 5, 1) + '</tbody></table>';
        const allTitles = '<table><tbody>' + titleRowsHtml(4) + '</tbody></table>';
        const inColumn = '<div class="two-columns-zone" style="--layout-left: 50%"><div class="two-columns-column">' + titledTableHtml(6, 1, 1) + '</div><div class="two-columns-column"><p>Texte à côté</p></div></div>';
        const grid = '<table><tbody><tr data-row-height="30"><th><p>T</p></th><th><p>U</p></th></tr><tr data-row-height="30"><td><p>1</p></td><td><p>2</p></td></tr><tr data-row-height="30"><td><p>3</p></td><td><p>4</p></td></tr></tbody></table>';
        const got = {
          plain: await flagOf(tableHtml(8, 1)), one: await flagOf(titledTableHtml(8, 1, 1)), two: await flagOf(titledTableHtml(8, 1, 2)),
          mixed: await flagOf(mixed), spanning: await flagOf(spanning), spanningTitles: await flagOf(spanningTitles), allTitles: await flagOf(allTitles), inColumn: await flagOf(inColumn),
          heights: await flagOf(grid),
        };
        // Le même HTML dans le modèle Grille : la grille n'a pas de ligne de titres (ses lignes ne se répètent pas), la discipline est celle du modèle ouvert.
        GridEditor.isActive = () => true;
        try { got.grid = await flagOf(grid); } finally { GridEditor.isActive = realActive; }
        // Un titre fusionné sur les deux lignes de titres : les deux lignes sont un seul groupe, donc UNE ligne du tableau.
        const pass = JSON.stringify(got.plain) === '[0]' && JSON.stringify(got.one) === '[1]' && JSON.stringify(got.two) === '[2]' && JSON.stringify(got.mixed) === '[0]'
          && JSON.stringify(got.spanning) === '[0]' && JSON.stringify(got.spanningTitles) === '[1]' && JSON.stringify(got.allTitles) === '[0]' && !!got.inColumn && got.inColumn.every(n => n === 0)
          && JSON.stringify(got.heights) === '[1]' && JSON.stringify(got.grid) === '[0]';
        return { pass, notes: JSON.stringify(got) };
      } finally { GridEditor.isActive = realActive; restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_pdf_title_rows_stay_with_the_first_piece_when_a_caption_follows',
    description: 'PDF : un tableau suivi d\'une légende (« Rester ensemble ») est rendu en deux morceaux ; les lignes de titres restent au premier, la dernière ligne seule n\'en reprend pas',
    run: async (h) => {
      try {
        await h.resetEditor();
        PageLayout.setMarginsMm(null);
        const { result } = await pdfOf(h, titledTableHtml(6, 1, 1) + '<p data-caption="true">Tableau un</p>');
        const tables = findTables(result.content);
        const pass = tables.length === 2 && tables[0].table.headerRows === 1 && tables[1].table.headerRows === 0 && tables[0].table.body.length === 6 && tables[1].table.body.length === 1;
        return { pass, notes: JSON.stringify({ tables: tables.map(t => ({ headerRows: t.table.headerRows, rows: t.table.body.length })) }) };
      } finally { restoreEditor(); }
    },
  });

  // Une ligne que Word reprend en haut de chaque page : <w:tblHeader/> dans ses propriétés, sauf valeur « false » ou « 0 ».
  const isTitleRow = tr => Array.from(tr.getElementsByTagName('w:tblHeader')).some(el => !/^(false|0|off)$/i.test(el.getAttribute('w:val') || 'true'));
  cases.push({
    id: 'table_page_cut_docx_title_rows_repeat_on_every_page',
    description: 'Word : la ligne de cases de titre porte tblHeader (lu dans le .docx généré) - Word la reprend en haut de chaque page - et elle seule ; chaque ligne garde cantSplit',
    run: async (h) => {
      try {
        await h.resetEditor();
        const parts = await h.exportDocxParts(intro(1) + titledTableHtml(9, 2, 1), null, null);
        const rows = Array.from(parts.doc.getElementsByTagName('w:tr'));
        const headed = rows.map(tr => isTitleRow(tr));
        const cantSplit = rows.every(tr => tr.getElementsByTagName('w:cantSplit').length === 1);
        const pass = rows.length === 10 && headed[0] === true && headed.slice(1).every(f => f === false) && cantSplit;
        return { pass, notes: JSON.stringify({ rows: rows.length, headed, cantSplit }) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_docx_title_rows_flag_follows_the_cells',
    description: 'Word : tblHeader sur les lignes du début dont TOUTES les cases sont des cases de titre (deux lignes : les deux) ; aucune sans cases de titre, avec une ligne mêlant titres et données, quand une case de titre fusionnée déborde sur une ligne de données, ni quand tout le tableau est fait de titres',
    run: async (h) => {
      try {
        await h.resetEditor();
        const headedOf = async html => {
          const parts = await h.exportDocxParts(html, null, null);
          return Array.from(parts.doc.getElementsByTagName('w:tr')).map(tr => (isTitleRow(tr) ? 1 : 0)).join('');
        };
        const mixed = '<table><tbody><tr><th><p>T</p></th><td><p>D</p></td></tr>' + rowsHtml(0, 3, 1) + '</tbody></table>';
        const spanning = '<table><tbody><tr><th rowspan="2"><p>T</p></th><th><p>U</p></th></tr><tr><td><p>D</p></td></tr>' + rowsHtml(0, 3, 1) + '</tbody></table>';
        const got = {
          plain: await headedOf(tableHtml(4, 1)), one: await headedOf(titledTableHtml(4, 1, 1)), two: await headedOf(titledTableHtml(4, 1, 2)),
          mixed: await headedOf(mixed), spanning: await headedOf(spanning), allTitles: await headedOf('<table><tbody>' + titleRowsHtml(3) + '</tbody></table>'),
        };
        const pass = got.plain === '0000' && got.one === '10000' && got.two === '110000' && got.mixed === '0000' && got.spanning === '00000' && got.allTitles === '000';
        return { pass, notes: JSON.stringify(got) };
      } finally { restoreEditor(); }
    },
  });

  // --- Les marges entre blocs : une page qui porte un tableau ne grandit plus ---
  // Un tableau a une marge de 6 px (une citation et un bloc de code, de 4 px) que la hauteur d'aucun bloc ne porte : en Aperçu A4 l'enveloppe du tableau n'est plus un contexte de mise en page
  // (`overflow-x: visible`), la marge sort de sa boîte et se confond avec celle de son voisin. La pagination additionnait des hauteurs sans elle - jusqu'à 12 px de moins pour un tableau et le
  // paragraphe qui le suit - et la dernière ligne d'une page qui portait un tableau dépassait le corps de la page : la page grandissait d'autant, et la coupure tombait une ligne plus bas
  // que dans le PDF (carte d'Antoine du 28/10, « Vérifier puis corriger » : reproduit sur un devis, la page 1 dépassait de 0 à 12 px selon le texte qui précède). Les cas mesurent la page 1
  // d'un document calibré : la hauteur utile est réglée à `d` pixels SOUS le bas du bloc `k`, qui ne tient donc pas ; l'ancien calcul, qui ne voyait pas les marges, le gardait sur la
  // page 1 et elle dépassait de `d`. Les cas des marges de 4 px (citation, bloc de code) et de la suite « Garder avec le suivant » (l'écart entre le paragraphe gardé et le tableau) suivent la
  // même règle. Elle vaut pour un tableau de toute longueur depuis que les lignes de tableau du PDF ont la hauteur de celles de l'écran (carte « Aligner les lignes de tableau du PDF sur celles de l'écran ? »,
  // réponse « Oui » du 02/11) : une ligne de tableau était ~0,33 px plus basse au PDF qu'à l'écran (trait de 0,5 pt contre 1 px), l'écart se cumulait sur la page, et la marge ne comptait que jusqu'à 7 lignes
  // du tableau par marge (60 lignes : 7 positions sur 23 au lieu de 2 quand elle comptait partout). Les derniers cas pinglent ce décompte sur des tableaux de 10, 24 et 40 lignes, puis les lignes du PDF : leur
  // hauteur et le texte qui les entoure comparés à l'hôte de mesure (l'écran à 100 %), et la ligne où le PDF coupe un long tableau comparée à celle de l'éditeur et de la Lecture à l'échelle 1.
  const gapFiller = (n, label) => Array.from({ length: n }, (_, i) => '<p>' + (label || 'Ligne') + ' ' + i + ' du texte qui suit.</p>').join('');
  const GAP_QUOTE = '<blockquote><p>Une citation, pour que son bloc ait de la hauteur.</p></blockquote>';
  const GAP_CODE = '<pre><code>un bloc de code</code></pre>';
  const gapDoc = block => intro(3) + block + gapFiller(40);
  // Le bloc `k` est la neuvième ligne de texte après le bloc à marge (le rang 3, après trois paragraphes d'introduction).
  const GAP_K = 3 + 1 + 8;

  // Charge `html` à marges par défaut (la page 1 est loin de finir : aucune coupure n'a déplacé les blocs) et mesure le bas du bloc `k`, depuis le haut du corps ; règle ensuite la hauteur
  // utile à `d` px de moins. Rend ce que la page 1 prend vraiment : le rang du dernier bloc qu'elle garde et son bas.
  async function editorPageOne(h, html, k, d) {
    await loadEditor(h, html);
    let tiptap = h.tiptap();
    let zoom = zoomOf(tiptap);
    const bottomK = (Array.from(tiptap.children)[k].getBoundingClientRect().bottom - contentTopOf(tiptap, zoom)) / zoom;
    const contentPx = bottomK - d;
    setPageContentHeight(contentPx);
    Editor.refreshPaginationPreview();
    await h.sleep(400);
    tiptap = h.tiptap();
    zoom = zoomOf(tiptap);
    const kids = Array.from(tiptap.children);
    const last = HeaderFooterPreview.pageBreaks()[0].afterEl;
    return { d, contentPx: Math.round(contentPx * 100) / 100, lastIndex: kids.indexOf(last), used: Math.round((last.getBoundingClientRect().bottom - contentTopOf(tiptap, zoom)) / zoom * 100) / 100 };
  }
  async function readerPageOne(h, html, k, d) {
    await h.resetEditor();
    h.setA4Preview(true);
    PageLayout.setMarginsMm(null);
    let wrapper = await h.renderReaderMode(html);
    await h.sleep(250);
    let zoom = zoomOf(wrapper);
    const bottomK = (topLevel(wrapper)[k].getBoundingClientRect().bottom - contentTopOf(wrapper, zoom)) / zoom;
    const contentPx = bottomK - d;
    setPageContentHeight(contentPx);
    wrapper = await h.renderReaderMode(html);
    await h.sleep(400);
    zoom = zoomOf(wrapper);
    // Le dernier bloc au-dessus de la première bande de saut de page est celui qui finit la page 1.
    const bandTop = document.querySelector('#reader-container .v2-page-band').getBoundingClientRect().top;
    const kids = topLevel(wrapper);
    let lastIndex = -1;
    kids.forEach((el, i) => { if (el.getBoundingClientRect().bottom <= bandTop + 0.5) lastIndex = i; });
    return { d, contentPx: Math.round(contentPx * 100) / 100, lastIndex, used: Math.round((kids[lastIndex].getBoundingClientRect().bottom - contentTopOf(wrapper, zoom)) / zoom * 100) / 100 };
  }
  // La page 1 finit au bloc d'avant `k` et ne dépasse pas la hauteur utile (le dixième de pixel de l'arrondi du moteur près).
  const keepsItsBody = (k, got) => got.lastIndex === k - 1 && got.used <= got.contentPx + 0.5;

  cases.push({
    id: 'table_page_cut_gap_plan_counts_the_gap_above_the_table_while_it_stays_on_the_page',
    description: 'plan() : l\'écart qui sépare le tableau de ce qui le précède compte dans la place prise tant que le tableau reste sur la page, se perd quand il passe à la suivante, et ne fait jamais couper avant le premier bloc du document',
    run: async () => {
      // 50 déjà pris, trois lignes de 20, 20 et 9 sur une page de 100 : tout tient sans l'écart (99, la tolérance d'un demi-pixel de PageLayout.PAGE_FIT_SLACK_PX laissée au bas de la page), la dernière
      // ligne ne tient plus avec 6 px d'écart (105).
      const without = TablePageCut.plan(50, [20, 20, 9], 100);
      const withGap = TablePageCut.plan(50, [20, 20, 9], 100, undefined, undefined, 6);
      // Le tableau tout entier passe à la page suivante : l'écart ne le suit pas (la réserve de la page qui finit l'absorbe).
      const moved = TablePageCut.plan(80, [40, 40], 100, undefined, undefined, 6);
      // Premier bloc du document, plus haut que la page : son écart (dans le remplissage de la page) compte, mais rien ne coupe AVANT lui.
      const first = TablePageCut.plan(0, [150, 40], 100, undefined, undefined, 6);
      const pass = without.cuts.length === 0 && without.consumedAfter === 99
        && JSON.stringify(withGap.cuts) === '[2]' && !withGap.blockBreakBefore && withGap.consumedAfter === 9
        && moved.blockBreakBefore && moved.cuts.length === 0 && moved.consumedAfter === 80
        && !first.blockBreakBefore && JSON.stringify(first.cuts) === '[1]' && first.consumedAfter === 40;
      return { pass, notes: JSON.stringify({ without, withGap, moved, first }) };
    },
  });

  cases.push({
    id: 'table_page_cut_gap_editor_page_with_a_table_keeps_the_height_of_its_body',
    description: 'Éditeur : la marge de 6 px d\'un tableau compte dans la place que la page prend - le bloc qui ne tient que sans elle ouvre la page 2, et la page 1 ne dépasse pas son corps (avant : jusqu\'à 12 px de trop)',
    run: async (h) => {
      try {
        const got = [];
        for (const d of [2, 6, 10]) got.push(await editorPageOne(h, gapDoc(tableHtml(6, 1)), GAP_K, d));
        return { pass: got.every(g => keepsItsBody(GAP_K, g)), notes: JSON.stringify(got) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_gap_reader_page_with_a_table_keeps_the_height_of_its_body',
    description: 'Lecture : même règle que l\'éditeur - la marge d\'un tableau compte, la page 1 finit au bloc d\'avant celui qui ne tient que sans elle et ne dépasse pas son corps',
    run: async (h) => {
      try {
        const got = [];
        for (const d of [2, 6, 10]) got.push(await readerPageOne(h, gapDoc(tableHtml(6, 1)), GAP_K, d));
        return { pass: got.every(g => keepsItsBody(GAP_K, g)), notes: JSON.stringify(got) };
      } finally { restoreEditor(); }
    },
  });

  cases.push({
    id: 'table_page_cut_gap_quote_and_code_block_margins_count_too',
    description: 'Éditeur et Lecture : la marge de 4 px d\'une citation et d\'un bloc de code compte comme celle d\'un tableau - la page 1 ne dépasse pas son corps',
    run: async (h) => {
      try {
        const got = { editor: {}, reader: {} };
        for (const [name, block] of [['quote', GAP_QUOTE], ['code', GAP_CODE]]) {
          got.editor[name] = await editorPageOne(h, gapDoc(block), GAP_K, 3);
          got.reader[name] = await readerPageOne(h, gapDoc(block), GAP_K, 3);
        }
        const pass = [got.editor.quote, got.editor.code, got.reader.quote, got.reader.code].every(g => keepsItsBody(GAP_K, g));
        return { pass, notes: JSON.stringify(got) };
      } finally { restoreEditor(); }
    },
  });

  // « Garder avec le suivant » : le paragraphe gardé et la première tranche du tableau qui le suit doivent tenir ENSEMBLE, l'écart de 6 px entre eux compris. Page réglée à 3 px sous le bas de
  // cette tranche : la suite ne tient pas, elle ouvre la page 2 en entier (avant, sans l'écart, elle tenait « de justesse » et le tableau dépassait de 3 px sous le paragraphe resté en page 1).
  const KEPT_DOC = intro(3) + gapFiller(8, 'Avant') + '<p data-keep-next="true">Titre gardé avec le tableau</p>' + tableHtml(6, 1) + gapFiller(40);
  const KEPT_AT = 3 + 8; // le rang du paragraphe gardé
  cases.push({
    id: 'table_page_cut_gap_kept_paragraph_and_the_table_after_it_count_the_gap_between_them',
    description: 'Éditeur et Lecture : un paragraphe gardé avec le suivant et la première tranche du tableau qui le suit passent ensemble à la page 2 quand ils ne tiennent qu\'en oubliant l\'écart qui les sépare',
    run: async (h) => {
      try {
        const report = async (engine) => {
          const open = engine === 'editor' ? () => loadEditor(h, KEPT_DOC) : async () => {
            await h.resetEditor();
            h.setA4Preview(true);
            PageLayout.setMarginsMm(null);
            await h.renderReaderMode(KEPT_DOC);
            await h.sleep(250);
          };
          await open();
          const root = engine === 'editor' ? h.tiptap() : document.querySelector('#reader-container .reader-content');
          const zoom = zoomOf(root);
          const kids = topLevel(root);
          const block = kids[KEPT_AT + 1];
          const table = block.tagName === 'TABLE' ? block : block.querySelector('table');
          const firstSliceEnd = (block.getBoundingClientRect().top - contentTopOf(root, zoom)) / zoom + slicesOf(block, table).segs[0];
          const contentPx = firstSliceEnd - 3;
          setPageContentHeight(contentPx);
          if (engine === 'editor') { Editor.refreshPaginationPreview(); await h.sleep(400); } else { await h.renderReaderMode(KEPT_DOC); await h.sleep(400); }
          const after = engine === 'editor' ? h.tiptap() : document.querySelector('#reader-container .reader-content');
          const zoomAfter = zoomOf(after);
          const kidsAfter = topLevel(after);
          let lastIndex;
          if (engine === 'editor') lastIndex = kidsAfter.indexOf(HeaderFooterPreview.pageBreaks()[0].afterEl);
          else {
            const bandTop = document.querySelector('#reader-container .v2-page-band').getBoundingClientRect().top;
            lastIndex = -1;
            kidsAfter.forEach((el, i) => { if (el.getBoundingClientRect().bottom <= bandTop + 0.5) lastIndex = i; });
          }
          return { engine, contentPx: Math.round(contentPx * 100) / 100, lastIndex, used: Math.round((kidsAfter[lastIndex].getBoundingClientRect().bottom - contentTopOf(after, zoomAfter)) / zoomAfter * 100) / 100 };
        };
        const got = [await report('editor'), await report('reader')];
        return { pass: got.every(g => g.lastIndex === KEPT_AT - 1 && g.used <= g.contentPx + 0.5), notes: JSON.stringify(got) };
      } finally { restoreEditor(); }
    },
  });

  // Un tableau coupé par le saut de page : la ligne `k` tient avec 2 px de reste quand on ne compte pas la marge de 6 px du tableau (ce que la page porte avant lui + ses lignes 0 à `k`). La marge compte, quel que soit
  // le nombre de lignes que la page porte : la ligne passe à la page 2, après 6 lignes comme après 10 et 24.
  const cutTableFirstOfPageTwo = async (h, introLines, rows, k, linesPerRow) => {
    const SLACK = 2;
    const html = intro(introLines) + tableHtml(rows, linesPerRow || 2);
    await loadEditor(h, html);
    const kids = Array.from(h.tiptap().children);
    const wrapper = kids.find(el => el.classList.contains('tableWrapper'));
    const before = kids.slice(0, kids.indexOf(wrapper)).reduce((sum, el) => sum + layoutHeight(el), 0);
    const m = slicesOf(wrapper, wrapper.querySelector('table'));
    const contentPx = before + m.segs.slice(0, k + 1).reduce((sum, seg) => sum + seg, 0) + SLACK;
    setPageContentHeight(contentPx);
    Editor.refreshPaginationPreview();
    await h.sleep(400);
    const editor = editorReport();
    await readerCutBefore(h, html, k, contentPx);
    const reader = readerReport();
    return { k, contentPx: Math.round(contentPx * 100) / 100, editor: editor.aligned, reader: reader.aligned };
  };
  cases.push({
    id: 'table_page_cut_gap_a_table_cut_after_few_rows_counts_its_top_margin',
    description: 'Éditeur et Lecture : la ligne d\'un tableau coupé par le saut de page, après 6 lignes sur la page 1, qui ne tient qu\'en oubliant la marge de 6 px du tableau passe à la page 2 - la page 1 ne dépasse plus son corps',
    run: async (h) => {
      try {
        const got = await cutTableFirstOfPageTwo(h, 30, 12, 5);
        return { pass: got.editor[0] === got.k && got.reader[0] === got.k, notes: JSON.stringify(got) };
      } finally { restoreEditor(); }
    },
  });
  cases.push({
    id: 'table_page_cut_gap_a_table_cut_after_many_rows_counts_its_top_margin_too',
    description: 'Éditeur et Lecture : la marge de 6 px du tableau compte aussi après 10 et après 24 lignes sur la page 1 (avant le 02/11, au-delà de 7 lignes la ligne qui ne tenait qu\'en l\'oubliant restait sur la page 1, et la page grandissait de 6 px)',
    run: async (h) => {
      try {
        const tenRows = await cutTableFirstOfPageTwo(h, 20, 24, 9);
        const manyRows = await cutTableFirstOfPageTwo(h, 8, 40, 23, 1);
        const pass = [tenRows, manyRows].every(got => got.editor[0] === got.k && got.reader[0] === got.k);
        return { pass, notes: JSON.stringify({ tenRows, manyRows }) };
      } finally { restoreEditor(); }
    },
  });

  // Un tableau entier suivi d'un paragraphe : la page est réglée à 2 px au-dessus de ce que prennent les blocs mis bout à bout (sans les marges). Le tableau compte ses deux marges (12 px), quelle que soit
  // sa longueur : le paragraphe ne tient plus et ouvre la page 2.
  const wholeTableThenParagraph = async (h, rows) => {
    const html = intro(3) + tableHtml(rows, 1) + '<p>Paragraphe après le tableau.</p>';
    await loadEditor(h, html);
    const kids = Array.from(h.tiptap().children).filter(el => !(el.tagName === 'P' && !el.textContent.trim()));
    const contentPx = kids.reduce((sum, el) => sum + layoutHeight(el), 0) + 2;
    setPageContentHeight(contentPx);
    Editor.refreshPaginationPreview();
    await h.sleep(400);
    const editorBands = document.querySelectorAll('#editor-container .v2-page-band').length;
    await h.resetEditor();
    h.setA4Preview(true);
    PageLayout.setMarginsMm(null);
    await h.renderReaderMode(html);
    await h.sleep(250);
    setPageContentHeight(contentPx);
    await h.renderReaderMode(html);
    await h.sleep(400);
    const readerBands = document.querySelectorAll('#reader-container .v2-page-band').length;
    return { rows, contentPx: Math.round(contentPx * 100) / 100, editorBands, readerBands };
  };
  cases.push({
    id: 'table_page_cut_gap_a_whole_table_counts_its_margins_whatever_its_length',
    description: 'Éditeur et Lecture : un tableau entier compte ses deux marges, de 12 comme de 24 lignes (le paragraphe qui le suit ne tient plus) - avant le 02/11, au-delà de 14 lignes le tableau gardait l\'ancien décompte et le paragraphe restait sur la page 1',
    run: async (h) => {
      try {
        const short = await wholeTableThenParagraph(h, 12);
        const long = await wholeTableThenParagraph(h, 24);
        const pass = [short, long].every(got => got.editorBands === 1 && got.readerBands === 1);
        return { pass, notes: JSON.stringify({ short, long }) };
      } finally { restoreEditor(); }
    },
  });

  // --- Les lignes de tableau du PDF ont la hauteur de celles de l'écran ---
  // L'écran dessine le trait d'un tableau sur 1 px (0,75 pt), le PDF sur 0,5 pt : une ligne du PDF restait ~0,33 px plus basse que celle de l'écran (28,55 px contre 28,88 pour une ligne de texte) et l'écart se cumulait sur la
  // page (carte « Aligner les lignes de tableau du PDF sur celles de l'écran ? », réponse « Oui » du 02/11). Chaque ligne du PDF a maintenant la hauteur de la sienne dans l'hôte de mesure (`heights` de pdfmake, un minimum), et la
  // marge du haut du tableau rend ce que son trait a de moins qu'à l'écran. La référence est l'hôte de mesure (l'écran à 100 %), jamais la feuille de l'éditeur : celle-ci est réduite pour tenir dans le panneau, et le navigateur
  // y dessine le trait sur un nombre entier de pixels d'écran (1,18 px de mise en page à 700 px de panneau) ; le résultat de l'éditeur dépend de la fenêtre, le PDF jamais.
  const hostTextTops = (html, needles) => {
    const root = document.createElement('div');
    root.innerHTML = html;
    const detach = ExportCommon.attachMeasureHost(root, 700);
    try {
      const tops = {};
      needles.forEach((needle) => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          if (walker.currentNode.textContent.trim() !== needle) continue;
          const range = document.createRange();
          range.selectNodeContents(walker.currentNode);
          tops[needle] = range.getBoundingClientRect().top;
          break;
        }
      });
      return tops;
    } finally { detach(); }
  };

  cases.push({
    id: 'table_page_cut_gap_pdf_table_rows_have_the_height_they_have_on_screen',
    description: 'PDF (relu par pdf.js) : un tableau de 20 lignes de texte, entre deux paragraphes, a les écarts de l\'hôte de mesure (l\'écran à 100 %) - le texte d\'avant jusqu\'à la première ligne, de la première à la dernière (une ligne : 28,88 px, et non 28,55), de la dernière au texte d\'après - au dixième de pixel près',
    run: async (h) => {
      try {
        await h.resetEditor();
        PageLayout.setMarginsMm(null);
        const N = 20;
        const row = i => '<tr>' + [0, 1, 2, 3].map(c => '<td><p>' + (c === 0 ? 'T' + String(i).padStart(2, '0') : 'x') + '</p></td>').join('') + '</tr>';
        const html = '<p>Avant</p><table><tbody>' + Array.from({ length: N }, (_, i) => row(i)).join('') + '</tbody></table><p>Apres</p>';
        const first = 'T00';
        const last = 'T' + String(N - 1).padStart(2, '0');
        const screen = hostTextTops(html, ['Avant', first, last, 'Apres']);
        const { gt } = await pdfOf(h, html);
        const pdf = {};
        gt.pages.forEach(page => page.textItems.forEach((item) => { if (!(item.str in pdf)) pdf[item.str] = item.y * 4 / 3; }));
        const gapsOf = tops => [tops[first] - tops.Avant, tops[last] - tops[first], tops.Apres - tops[last]].map(g => Math.round(g * 100) / 100);
        const onScreen = gapsOf(screen);
        const inPdf = gapsOf(pdf);
        const rowPitch = { screen: Math.round(onScreen[1] / (N - 1) * 1000) / 1000, pdf: Math.round(inPdf[1] / (N - 1) * 1000) / 1000 };
        const pass = gt.pages.length === 1 && onScreen.every(g => g > 0) && inPdf.every((g, i) => Math.abs(g - onScreen[i]) <= 0.15) && Math.abs(rowPitch.pdf - rowPitch.screen) <= 0.01;
        return { pass, notes: JSON.stringify({ pages: gt.pages.length, onScreen, inPdf, rowPitch }) };
      } finally { restoreEditor(); }
    },
  });

  // --- Les lignes de tableau de l'écran ont la hauteur de celles du PDF, dans un panneau étroit comme dans un large ---
  // Sous le `zoom` de la feuille (réduite pour tenir dans le panneau, ou agrandie par la pastille), le navigateur dessine le trait de 1 px des tableaux sur un nombre entier de pixels d'écran : 1,18 px de mise en page à 700 px de
  // panneau (zoom 0,847), 1,68 px à 500 px, 0,8 px à 125 %. Une ligne de l'éditeur et de la Lecture avait donc +0,15 px (+0,65 px à 500 px) de plus que celle de l'hôte de mesure, d'où le PDF tient ses hauteurs, et un long tableau se
  // coupait une ligne avant le PDF (carte « Faire couper l'écran comme le PDF, même dans un panneau étroit ? », réponse « Oui, aligner l'écran » du 02/11). js/page-zoom.js:rowGrow mesure l'écart sur une sonde (un tableau dans un `.tiptap`
  // hors écran, sous le même zoom) et css/editor-v2.css le retranche du remplissage bas des cases (`--pp-row-grow`) : la ligne a la hauteur de celle du PDF, à toute largeur de panneau.
  // Le panneau se rétrécit comme dans les scénarios de la pastille de zoom : la largeur maximale du conteneur, puis l'attente de l'observateur de taille (js/main.js:wirePageFitZoom).
  const narrowPanel = async (h, px) => {
    ['editor-container', 'reader-container'].forEach((id) => {
      const box = document.getElementById(id);
      if (px) box.style.maxWidth = px + 'px'; else box.style.removeProperty('max-width');
    });
    await h.sleep(650);
  };
  // Le pas des lignes d'un tableau : du haut de la première au haut de la dernière, ramené à la mise en page de la feuille (les rectangles sont en pixels d'écran, sous le zoom).
  const rowPitchOf = (rows) => {
    const zoom = zoomOf(rows[0]);
    return { zoom, pitch: (rows[rows.length - 1].getBoundingClientRect().top - rows[0].getBoundingClientRect().top) / (rows.length - 1) / zoom };
  };
  // Le même tableau dans l'hôte de mesure du PDF (sans zoom, hors des conteneurs : aucune variable de la feuille ne l'atteint).
  const hostRowPitch = (html) => {
    const root = document.createElement('div');
    root.innerHTML = html;
    const detach = ExportCommon.attachMeasureHost(root, 700);
    try {
      const rows = Array.from(root.querySelectorAll('tr'));
      return (rows[rows.length - 1].getBoundingClientRect().top - rows[0].getBoundingClientRect().top) / (rows.length - 1);
    } finally { detach(); }
  };
  const thousandth = value => Math.round(value * 1000) / 1000;
  cases.push({
    id: 'table_page_cut_gap_screen_table_rows_have_the_height_of_the_pdf_rows_whatever_the_panel',
    description: 'Éditeur et Lecture : les lignes d\'un tableau de 20 lignes ont la hauteur de celles de l\'hôte de mesure d\'où le PDF les tient (28,875 px pour une ligne de texte) à 0,03 px près, dans un panneau large, puis étroit (700, 600 et 500 px) et après deux crans de plus sur la pastille de zoom ; la variable --pp-row-grow n\'existe que là où la feuille n\'est pas à 100 % (avant le 02/11 : +0,15, +0,37 et +0,65 px par ligne, et -0,2 px à 125 %)',
    run: async (h) => {
      const pill = id => document.getElementById('pp-page-zoom-' + id);
      try {
        const html = tableHtml(20, 1);
        const host = hostRowPitch(html);
        const seen = [];
        const measure = async (label) => {
          const editor = rowPitchOf(editorRows());
          await h.renderReaderMode(html);
          await h.sleep(500);
          const reader = rowPitchOf(readerRows());
          const grow = ['editor-container', 'reader-container'].map(id => document.getElementById(id).style.getPropertyValue('--pp-row-grow'));
          seen.push({ label, zoom: thousandth(editor.zoom), readerZoom: thousandth(reader.zoom), editor: thousandth(editor.pitch - host), reader: thousandth(reader.pitch - host), grow });
        };
        for (const px of [null, 700, 600, 500]) {
          await narrowPanel(h, null);
          await loadEditor(h, html);
          await narrowPanel(h, px);
          await measure(px ? px + ' px' : 'large');
        }
        // La pastille : deux crans de plus agrandissent la feuille (le trait de 1 px y est dessiné plus fin qu'à 100 %).
        await narrowPanel(h, null);
        await loadEditor(h, html);
        const more = pill('in');
        if (more) { more.click(); await h.sleep(200); more.click(); await h.sleep(700); }
        await measure('pastille +');
        const flat = seen[0];
        const narrowed = seen.filter(s => s.zoom < 0.95 && s.readerZoom < 0.95);
        const enlarged = seen.filter(s => s.zoom > 1.05 && s.readerZoom > 1.05);
        const pass = !!more && narrowed.length === 3 && enlarged.length === 1 && flat.grow.every(value => value === '')
          && seen.every(s => Math.abs(s.editor) <= 0.03 && Math.abs(s.reader) <= 0.03);
        return { pass, notes: JSON.stringify({ host: thousandth(host), seen }) };
      } finally {
        const level = pill('value');
        if (level) level.click();
        if (typeof PersonStore !== 'undefined') PersonStore.remove('pp_page_zoom');
        await narrowPanel(h, null);
        restoreEditor();
      }
    },
  });

  // La ligne `k` d'un tableau de 40 lignes tient ou non dans la page 1 : la hauteur utile est réglée pour qu'il reste `slackPx` une fois la ligne posée, la marge de 6 px du tableau non comptée. Elle compte : avec 2 px de reste la
  // ligne ouvre la page 2, avec 10 px elle reste sur la page 1. L'éditeur et la Lecture, la feuille à l'échelle 1 (le trait de l'écran y fait 1 px, comme dans l'hôte de mesure), et le PDF posent la ligne du même côté de la coupure.
  const cutTableAtScaleOne = async (h, introLines, rows, k, slackPx, panelPx) => {
    // Sans largeur de panneau, la feuille est forcée à l'échelle 1 ; avec elle, le panneau est rétréci pour de bon et la feuille y prend son zoom d'ajustement.
    if (!panelPx) ['editor-container', 'reader-container'].forEach(id => document.getElementById(id).style.setProperty('--pp-fit-zoom', '1'));
    const html = intro(introLines) + tableHtml(rows, 1);
    await loadEditor(h, html);
    if (panelPx) await narrowPanel(h, panelPx);
    const kids = Array.from(h.tiptap().children);
    const wrapper = kids.find(el => el.classList.contains('tableWrapper'));
    const before = kids.slice(0, kids.indexOf(wrapper)).reduce((sum, el) => sum + layoutHeight(el), 0);
    const m = slicesOf(wrapper, wrapper.querySelector('table'));
    const contentPx = before + m.segs.slice(0, k + 1).reduce((sum, seg) => sum + seg, 0) + slackPx;
    setPageContentHeight(contentPx);
    Editor.refreshPaginationPreview();
    await h.sleep(400);
    const editor = editorReport();
    const zoom = thousandth(zoomOf(editorRows()[0]));
    await readerCutBefore(h, html, k, contentPx);
    const reader = readerReport();
    const readerZoom = thousandth(zoomOf(readerRows()[0]));
    const { tokens } = await pdfOf(h, html);
    const onPageTwo = tokens.filter(t => t.page === 1 && t.line === 0).map(t => t.row);
    return { k, slackPx, contentPx: Math.round(contentPx * 100) / 100, editor: editor.aligned[0], reader: reader.aligned[0], pdf: onPageTwo.length ? Math.min(...onPageTwo) : null, zoom, readerZoom };
  };
  cases.push({
    id: 'table_page_cut_gap_pdf_cuts_a_long_table_where_the_screen_cuts_it',
    description: 'Éditeur et Lecture (feuille à l\'échelle 1), et PDF : la ligne 23 d\'un tableau de 40 lignes, qui ne tient qu\'en oubliant la marge du tableau (2 px de reste), ouvre la page 2 des trois ; avec 10 px de reste elle reste sur la page 1 des trois (avant le 02/11, le PDF gardait une ligne de plus : ses lignes étaient plus basses de 0,33 px, 8 px sur 24 lignes)',
    run: async (h) => {
      try {
        const k = 23;
        const doesNotFit = await cutTableAtScaleOne(h, 8, 40, k, 2);
        const fits = await cutTableAtScaleOne(h, 8, 40, k, 10);
        const pass = [doesNotFit.editor, doesNotFit.reader, doesNotFit.pdf].every(rank => rank === k)
          && [fits.editor, fits.reader, fits.pdf].every(rank => rank === k + 1);
        return { pass, notes: JSON.stringify({ doesNotFit, fits }) };
      } finally { restoreEditor(); }
    },
  });

  // La correction ne touche que ce que la personne voit : la mesure « à l'échelle 1 » (EditorCore.atPageScale : les largeurs et les hauteurs écrites dans le document, lues comme l'export les voit) retrouve le remplissage de 4 px, l'hôte de
  // mesure du PDF n'a jamais la variable (il est hors des conteneurs), et les tableaux des zones d'en-tête et de pied de la page suivent la même règle que ceux du corps.
  cases.push({
    id: 'table_page_cut_gap_row_correction_is_only_what_the_screen_shows_not_the_page_scale_nor_the_measure_host',
    description: 'Dans un panneau de 500 px : la case d\'un tableau du corps a un remplissage bas de 4 px moins l\'écart (3,47 px), celle d\'un tableau d\'en-tête aussi, mais EditorCore.atPageScale y mesure 4 px et rend la variable --pp-row-grow telle qu\'elle était, et l\'hôte de mesure du PDF garde le pas de 28,875 px qu\'il a à 100 %',
    run: async (h) => {
      try {
        const html = tableHtml(6, 1);
        const headerTable = '<table><tbody><tr><td><p>H1</p></td><td><p>H2</p></td></tr></tbody></table>';
        const hostWide = hostRowPitch(html);
        await loadEditor(h, html);
        Editor.setHeaderFooterData({ enabled: true, differentFirstPage: false, header: { default: headerTable, first: '' }, footer: { default: '', first: '' } });
        await h.sleep(400);
        const padOf = cell => parseFloat(getComputedStyle(cell).paddingBottom);
        const bodyCell = () => editorRows()[1].cells[0];
        const headerCell = () => document.querySelector('#editor-container .v2-hf-zone-body td');
        const wide = { body: padOf(bodyCell()), header: headerCell() ? padOf(headerCell()) : null };
        await narrowPanel(h, 500);
        const box = document.getElementById('editor-container');
        const growBefore = box.style.getPropertyValue('--pp-row-grow');
        const narrow = { body: padOf(bodyCell()), header: headerCell() ? padOf(headerCell()) : null, zoom: thousandth(zoomOf(bodyCell())) };
        const cell = bodyCell();
        const atScaleOne = EditorCore.atPageScale(EditorCore.getEditor(), () => padOf(cell));
        const growAfter = box.style.getPropertyValue('--pp-row-grow');
        const hostNarrow = hostRowPitch(html);
        const pass = narrow.zoom < 0.95 && wide.body === 4 && wide.header === 4
          && narrow.body < 3.99 && narrow.body > 3 && narrow.header !== null && Math.abs(narrow.header - narrow.body) < 0.001
          && Math.abs(atScaleOne - 4) < 0.001 && !!growBefore && growAfter === growBefore
          && Math.abs(hostNarrow - hostWide) < 0.001;
        return { pass, notes: JSON.stringify({ wide, narrow, atScaleOne, growBefore, growAfter, hostWide: thousandth(hostWide), hostNarrow: thousandth(hostNarrow) }) };
      } finally {
        await narrowPanel(h, null);
        restoreEditor();
      }
    },
  });

  // Le même tableau dans le panneau d'Antoine (700 px) et dans un plus étroit (500 px) : la feuille y est réduite, et la ligne 23 doit ouvrir la page 2 du même côté des trois. Les restes (3 et 9 px, de part et d'autre des 6 px
  // de la marge du tableau) sont plus serrés que ceux de l'échelle 1 (2 et 10 px) : l'écart de l'ancien code, de 4 px à 700 px sur 24 lignes (16 px à 500 px), ne passe plus entre eux.
  cases.push({
    id: 'table_page_cut_gap_pdf_cuts_a_long_table_where_the_screen_cuts_it_in_a_narrow_panel',
    description: 'Éditeur et Lecture dans un panneau de 700 puis de 500 px (la feuille réduite), et PDF : la ligne 23 d\'un tableau de 40 lignes, avec 3 px de reste (6 px de marge à retrancher), ouvre la page 2 des trois ; avec 9 px de reste elle reste sur la page 1 des trois (avant le 02/11, les lignes de l\'écran étaient plus hautes que celles du PDF : il gardait une ligne de plus)',
    run: async (h) => {
      try {
        const k = 23;
        const seen = [];
        for (const px of [700, 500]) {
          const doesNotFit = await cutTableAtScaleOne(h, 8, 40, k, 3, px);
          const fits = await cutTableAtScaleOne(h, 8, 40, k, 9, px);
          seen.push({ px, doesNotFit, fits });
        }
        const pass = seen.every(o => [o.doesNotFit, o.fits].every(r => r.zoom < 0.95 && r.readerZoom < 0.95)
          && [o.doesNotFit.editor, o.doesNotFit.reader, o.doesNotFit.pdf].every(rank => rank === k)
          && [o.fits.editor, o.fits.reader, o.fits.pdf].every(rank => rank === k + 1));
        return { pass, notes: JSON.stringify(seen) };
      } finally {
        await narrowPanel(h, null);
        restoreEditor();
      }
    },
  });

  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.tablePageCut = cases;
})();
