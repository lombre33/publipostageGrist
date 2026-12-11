// « Coupure d'une ligne de tableau entre deux lignes de texte » : dans un document venu de Word (PageLayout `wordLayout`), une ligne de tableau qui ne tient pas dans la place restante de la page se COUPE, comme
// Word (« Autoriser la ligne à se couper sur deux pages », le réglage de départ) : chaque case garde ses lignes de texte qui tiennent et passe le reste à la page suivante, la ligne continue en haut de la page
// d'après (le haut de ses cases, leur fond et leur trait s'y redessinent). Demande d'Antoine du 11/12 : « Oui, comme Word ». Avant, la ligne passait en entier à la page suivante (js/table-page-cut.js) : un
// tableau de mise en page à deux grandes colonnes de texte (le compte rendu) perdait des dizaines de lignes en bas de chaque page. Hors d'un document « comme Word », rien ne change : `isSplittable` est faux.
//
// Ce que Word fait, et que ce module décide pour l'éditeur (js/header-footer-preview.js), la Lecture (js/reader-mode.js) et le PDF (js/pdf-export.js) :
//   - chaque case est coupée à SA ligne : celles qui tiennent dans la place restante (le bas de la ligne, le remplissage bas de la case compris) restent, les autres ouvrent la page suivante ;
//   - « contrôle des veuves et des orphelines » dans la case, comme js/line-cut.js : au moins 2 lignes d'un paragraphe en bas de la page où il commence et 2 en haut de celle où il finit ; « conserver les
//     lignes ensemble » (`data-keep-lines`) : un paragraphe qui ne se coupe pas ;
//   - rien ne tient dans aucune case : la ligne ouvre la page suivante en entier, comme une ligne qui ne se coupe pas ;
//   - la page suivante reprend chaque case à son remplissage du haut (la case est redessinée), après les lignes de titres du tableau quand il en a (`titlePx`) ;
//   - une ligne marquée « ne pas couper » (`data-cant-split`, `w:cantSplit` de Word), ou liée à d'autres par une case fusionnée, ne se coupe pas ; ni une case qui porte autre chose que des
//     paragraphes (un tableau, une liste, une image seule) ou dont le texte est centré ou calé en bas.
//
// Le module a deux parties : `measure` lit les lignes de texte de chaque case sur le DOM mis en page (comme LineCut.measure, avec les mêmes mots pour repères), `plan` décide où couper (une fonction pure,
// qui ne lit que ces mesures : elle se vérifie sur des chiffres, sans navigateur). Les trois affichages posent la coupure de la même façon : un espaceur flottant de toute la largeur de la case, sous la
// dernière ligne qui reste (LineCut.spacerElement) ; le PDF coupe la ligne du tableau en deux lignes (LineCut.splitAt, case par case).
const RowCut = (function () {
  const WIDOWS = 2;
  const ORPHANS = 2;
  const TEXT_BLOCK = /^(P|H[1-6])$/;
  // Une ligne ne se compte pas plus de fois que ça : une garde contre une boucle sans fin (une case de plusieurs centaines de pages n'existe pas).
  const MAX_FRAGMENTS = 400;
  // La place d'une page entière et celle qui reste ne se distinguent pas à moins de ça (des arrondis de mise en page).
  const ROOM_EPSILON_PX = 0.5;

  const flagOn = (el, name) => el.hasAttribute(name) && el.getAttribute(name) !== 'false';

  // Les blocs de texte d'une case, dans l'ordre, quand elle ne porte QUE des paragraphes et des titres (un à un, sans légende ni espaceur de coupure) ; null sinon.
  function blocksOf(cell) {
    const blocks = [];
    for (let child = cell.firstElementChild; child; child = child.nextElementSibling) {
      if (child.classList.contains(LineCut.SPACER_CLASS)) continue;
      if (!TEXT_BLOCK.test(child.tagName) || child.classList.contains('page-break-marker')) return null;
      if (typeof Caption !== 'undefined' && Caption.isCaptionElement(child)) return null;
      blocks.push(child);
    }
    return blocks.length ? blocks : null;
  }

  // La ligne `row` (un <tr>) peut-elle se couper entre deux lignes de texte ? `LineCut.isOn()` : un document « comme Word » seulement.
  function isSplittable(row) {
    if (!LineCut.isOn() || !row || row.tagName !== 'TR') return false;
    // Une hauteur réglée (`data-row-height`, le `w:trHeight` de Word) est un minimum : la ligne se coupe comme une autre (ses morceaux ont la hauteur de leur texte).
    if (flagOn(row, 'data-cant-split')) return false;
    const cells = Array.from(row.children).filter(child => /^(TD|TH)$/.test(child.tagName));
    if (!cells.length) return false;
    return cells.every((cell) => {
      if ((parseInt(cell.getAttribute('rowspan') || '1', 10) || 1) > 1) return false;
      if (!blocksOf(cell)) return false;
      const align = getComputedStyle(cell).verticalAlign;
      return !/^(middle|bottom|center)$/.test(align);
    });
  }

  // Les lignes de texte d'un bloc, avec ce que `plan` doit en savoir : { top, bottom, trail, anchor } en pixels de mise en page depuis le haut de la ligne de tableau (`rowTop`, en pixels écran ; `zoom` : le facteur
  // de la feuille). `bottom` : le bas de la ligne ; la dernière du bloc va jusqu'au bas du bloc (son espace après compris). `trail` : ce qui, sous le texte de la ligne, n'a pas besoin de tenir dans la page (l'espace
  // en plus de l'interligne ; pour la dernière du bloc, l'espace après le paragraphe aussi : LineCut.trailingEndPx). `anchor` : la position du DOM où une coupure qui laisse cette ligne sur la page se pose, la fin
  // de son dernier mot (LineCut.tokensOf).
  function linesOfBlock(block, rowTop, zoom, lift) {
    const rect = block.getBoundingClientRect();
    const style = getComputedStyle(block);
    const padTop = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.borderTopWidth) || 0);
    const blockTop = (rect.top - rowTop) / zoom - lift;
    const height = rect.height / zoom;
    const lines = LineCut.linesOf(LineCut.tokensOf(block));
    const extra = LineCut.trailingExtraPx(block);
    const end = LineCut.trailingEndPx(block);
    if (!lines.length) {
      // Un paragraphe vide, ou qui ne porte qu'une saut de ligne final : une seule ligne, tout le bloc.
      return [{ top: blockTop + padTop, bottom: blockTop + height, trail: end, anchor: { node: block, offset: 0 } }];
    }
    const tops = lines.map(line => (line.top - rect.top) / zoom);
    const out = [];
    let boxTop = padTop;
    lines.forEach((line, index) => {
      const last = index === lines.length - 1;
      const bottom = last ? height : boxTop + (tops[index + 1] - tops[index]);
      out.push({ top: blockTop + boxTop, bottom: blockTop + bottom, trail: last ? end : extra, anchor: line.last.anchor });
      boxTop = bottom;
    });
    return out;
  }

  // Mesure la ligne `row` pour `plan` : { height, cells: [{ lines, paragraphs, contentTop, padBottom, startAnchors }] } ou null (elle ne se coupe pas : `isSplittable`). Chaque case : ses lignes de texte à plat
  // (tous ses paragraphes bout à bout), `paragraphs` : pour chacun, ses rangs de lignes { from, to } et ses règles (`keepLines`, `widows`, celles de LineCut.rulesOf) ; `contentTop` : où commence le texte de la
  // case (son remplissage du haut), `padBottom` : son remplissage du bas ; `startAnchors[i]` : où poser un espaceur qui laisse AVANT la ligne i (au début du paragraphe qui la porte).
  // `liftPx` : ce que la pagination a déjà ajouté au haut des cases de la ligne pour la descendre sous une couture (TablePageCut.padRule) : la mesure le retranche, le texte est à sa place de repos.
  function measure(row, zoom, liftPx) {
    if (!isSplittable(row)) return null;
    const lift = liftPx || 0;
    const rowRect = row.getBoundingClientRect();
    if (!row.getClientRects().length) return null;
    const cells = Array.from(row.children).filter(child => /^(TD|TH)$/.test(child.tagName)).map((cell) => {
      const blocks = blocksOf(cell);
      const lines = [];
      const paragraphs = [];
      const startAnchors = [];
      blocks.forEach((block) => {
        const rules = LineCut.rulesOf(block);
        const from = lines.length;
        linesOfBlock(block, rowRect.top, zoom, lift).forEach((line, index) => {
          lines.push(line);
          startAnchors.push(index === 0 ? { node: block, offset: 0 } : null);
        });
        paragraphs.push({ from, to: lines.length, keepLines: rules.keepLines, widows: rules.widows });
      });
      const style = getComputedStyle(cell);
      return {
        lines, paragraphs, startAnchors,
        contentTop: lines.length ? (blocks[0].getBoundingClientRect().top - rowRect.top) / zoom - lift : 0,
        padBottom: (parseFloat(style.paddingBottom) || 0) + (parseFloat(style.borderBottomWidth) || 0) / 2,
      };
    });
    return { height: rowRect.height / zoom - lift, cells };
  }

  // Où couper la ligne mesurée `measured` (`measure`, ou des chiffres à la main) : `room` est la place qui reste sur la page sous le haut de la ligne, `fullRoom` celle qu'elle aurait en haut d'une page
  // (la page entière moins ce que le tableau y porte au-dessus de la ligne), `slack` la tolérance de la page (PageLayout.PAGE_FIT_SLACK_PX : une ligne qui dépasse de moins ne compte pas). `options` :
  // `titlePx` (les lignes de titres du tableau, reprises en haut de chaque page où la ligne continue : elles s'ajoutent à ce que porte le dernier morceau) et `nextRoom` (la place d'une page où la ligne
  // continue, les lignes de titres déduites ; `fullRoom` par défaut). Rend
  //   { fits: true }                       : chaque ligne de texte de chaque case tient : la ligne ne se coupe pas (l'appelant la range comme une autre : entière, ou à la page suivante) ;
  //   { whole: true }                      : aucune case ne peut poser une ligne de texte dans la place restante : la ligne ouvre la page suivante en entier (à replanifier avec `fullRoom` pour place) ;
  //   { cuts: [{ cells, bottom }, ...], consumedAfter } : une coupure par page que la ligne quitte. `cells[c]` : le rang (parmi les lignes à plat de la case c) de la première ligne qui passe à la page d'après,
  //                                        null quand la case finit sur cette page (ou avant) ; `bottom` : le bas de ce morceau de la ligne depuis son haut (le trait qui le ferme) ; `consumedAfter` : la
  //                                        hauteur du dernier morceau sur sa page, lignes de titres reprises comprises.
  // Même règle que LineCut.plan, case par case et paragraphe par paragraphe : les veuves et les orphelines ne valent qu'aux bouts d'un paragraphe.
  function plan(measured, room, fullRoom, slack, options) {
    const titlePx = (options && options.titlePx) || 0;
    const nextRoom = options && options.nextRoom != null ? options.nextRoom : fullRoom;
    const cells = measured.cells;
    const counts = cells.map(cell => cell.lines.length);
    const starts = cells.map(() => 0);
    const cuts = [];
    let avail = room;
    for (let guard = 0; guard < MAX_FRAGMENTS; guard++) {
      const first = cuts.length === 0;
      const shifts = cells.map((cell, index) => (starts[index] > 0 && starts[index] < counts[index] ? cell.lines[starts[index]].top - cell.contentTop : 0));
      const ends = cells.map((cell, index) => placedEnd(cell, starts[index], shifts[index], avail, slack));
      const done = cells.every((cell, index) => ends[index] >= counts[index]);
      if (done && first) return { fits: true };
      if (done) return { cuts, consumedAfter: titlePx + lastBottom(cells, starts, shifts) };
      const stuck = cells.every((cell, index) => starts[index] >= counts[index] || ends[index] <= starts[index]);
      if (stuck) {
        if (first && avail < fullRoom - ROOM_EPSILON_PX) return { whole: true };
        // Rien ne tient, même en haut d'une page : la première ligne de la première case qui continue y reste quand même (la page ne peut rien de mieux).
        const open = cells.findIndex((cell, index) => starts[index] < counts[index]);
        ends[open] = Math.min(counts[open], starts[open] + 1);
      }
      cuts.push({ cells: ends.map((end, index) => (end >= counts[index] ? null : end)), bottom: Math.min(avail, fragmentBottom(cells, starts, ends, shifts)) });
      ends.forEach((end, index) => { starts[index] = Math.max(starts[index], end); });
      avail = nextRoom;
    }
    return { cuts, consumedAfter: titlePx };
  }

  // Le rang de la première ligne de la case qui ne reste PAS sur la page : celles qui tiennent (le bas de la ligne, son remplissage du bas, moins ce que la page ne demande pas), puis les veuves et les orphelines.
  function placedEnd(cell, start, shift, avail, slack) {
    const total = cell.lines.length;
    if (start >= total) return total;
    let end = start;
    while (end < total && cell.lines[end].bottom - shift - cell.lines[end].trail + cell.padBottom <= avail - slack) end++;
    if (end >= total) return total;
    const paragraph = cell.paragraphs.find(item => end >= item.from && end < item.to);
    if (!paragraph || end === paragraph.from) return end;
    const began = paragraph.from >= start;
    if (paragraph.keepLines && began) return paragraph.from;
    if (paragraph.widows) {
      const after = paragraph.to - end;
      if (after < WIDOWS) end -= WIDOWS - after;
      if (began && end - paragraph.from < ORPHANS) end = paragraph.from;
      if (end < start) end = start;
    }
    return end;
  }

  // Le bas du morceau de ligne qui finit la page : le plus bas des textes qui y restent (sans l'espace que la page ne demande pas) avec le remplissage du bas de leur case ; une case qui n'y garde rien n'a que son remplissage.
  function fragmentBottom(cells, starts, ends, shifts) {
    let bottom = 0;
    cells.forEach((cell, index) => {
      if (starts[index] >= cell.lines.length) return;
      const kept = ends[index];
      const line = kept > starts[index] ? cell.lines[kept - 1] : null;
      bottom = Math.max(bottom, (line ? line.bottom - shifts[index] - line.trail : cell.contentTop) + cell.padBottom);
    });
    return bottom;
  }

  // Le bas du dernier morceau : le plus bas de la fin des cases qui y finissent, leur remplissage du bas compris (le bas de leur dernière ligne : l'espace après le dernier paragraphe est dans la case).
  function lastBottom(cells, starts, shifts) {
    let bottom = 0;
    cells.forEach((cell, index) => {
      if (starts[index] >= cell.lines.length) return;
      bottom = Math.max(bottom, cell.lines[cell.lines.length - 1].bottom - shifts[index] + cell.padBottom);
    });
    return bottom;
  }

  // Les coupures d'une ligne coupée (`cuts` : celles de `plan`, `measured` : ses mesures), une par page que la ligne quitte : { rowIndex, fragment, cells, finishing, bottom }. `cells` : pour chaque case qui continue
  // sur la page suivante, { cell, line, anchor } : son rang, le rang de sa première ligne de texte sur la page suivante et la position du DOM où son espaceur se pose (la fin de sa dernière ligne qui reste, ou
  // le début de la case quand rien n'y reste) ; `finishing` : les rangs des cases qui finissent sur cette page, `bottom` : le bas de ce morceau depuis son haut.
  function fragmentsOf(rowIndex, cuts, measured) {
    return cuts.map((cut, index) => {
      const cells = [];
      const finishing = [];
      cut.cells.forEach((end, cell) => {
        const before = index === 0 ? 0 : cuts[index - 1].cells[cell];
        if (before === null) return;
        if (end === null) { finishing.push(cell); return; }
        const lines = measured.cells[cell].lines;
        // `start` : la fin de l'avant-dernière ligne, où commence la dernière ligne qui reste sur la page (le PDF y raccourcit l'interligne : LineCut.splitAt) ; null quand il n'y en a pas.
        cells.push({ cell, line: end, anchor: end > 0 ? lines[end - 1].anchor : measured.cells[cell].startAnchors[0], start: end > 1 ? lines[end - 2].anchor : null });
      });
      return { rowIndex, fragment: index + 1, cells, finishing, bottom: cut.bottom };
    });
  }

  // --- LA COUTURE D'UNE LIGNE COUPÉE (l'éditeur et la Lecture la posent de la même façon) ---
  // Les cases d'une ligne (ses <td> et <th>, dans l'ordre).
  const cellsOf = row => Array.from(row.children).filter(child => /^(TD|TH)$/.test(child.tagName));
  // Ce qu'une case garde sous son texte : son remplissage du bas et la moitié de son trait (le trait est à cheval sur le bord des cases quand les traits sont fusionnés).
  const padBottomOf = (style) => (parseFloat(style.paddingBottom) || 0) + (parseFloat(style.borderBottomWidth) || 0) / 2;

  // Montre les espaceurs des cases qui continuent (`entries` : [{ cell, el }], l'élément posé dans la case de rang `cell` par la pagination) à hauteur nulle, et lit où finit le texte de la page qui finit : le plus bas de
  // la fin de la dernière ligne que chaque case qui continue y garde (le haut de son espaceur) et du bas du texte des cases qui y finissent (`finishing` : leurs rangs), chacun avec le remplissage du bas de sa case.
  // `zoom` : le facteur de la feuille (les rectangles sont en pixels écran). Rend { cells, spacers: [{ el, topScreen, contentTop }], bottomScreen } (pixels écran ; `contentTop` : où commence le texte de la case, depuis
  // le haut de la ligne, en pixels de mise en page), ou null quand rien n'est posé.
  function openSeam(row, entries, finishing, zoom) {
    const cells = cellsOf(row);
    const rowTop = row.getBoundingClientRect().top;
    const spacers = [];
    let bottomScreen = -Infinity;
    entries.forEach((entry) => {
      const cell = cells[entry.cell];
      if (!entry.el || !cell) return;
      entry.el.style.display = 'block';
      entry.el.style.height = '0px';
      const topScreen = entry.el.getBoundingClientRect().top;
      const first = cell.firstElementChild;
      spacers.push({ el: entry.el, topScreen, contentTop: first ? (first.getBoundingClientRect().top - rowTop) / zoom : 0 });
      bottomScreen = Math.max(bottomScreen, topScreen + padBottomOf(getComputedStyle(cell)) * zoom);
    });
    finishing.forEach((index) => {
      const cell = cells[index];
      const last = cell && cell.lastElementChild;
      if (!last) return;
      bottomScreen = Math.max(bottomScreen, last.getBoundingClientRect().bottom + (padBottomOf(getComputedStyle(cell)) - LineCut.trailingEndPx(last)) * zoom);
    });
    return bottomScreen > -Infinity ? { cells, spacers, bottomScreen } : null;
  }
  // La hauteur de chaque espaceur : le texte qui le suit commence en haut de la page suivante (`nextBodyTopRel`, depuis le haut de la feuille `rootTop`, en pixels de mise en page), sous les lignes de titres reprises
  // (`titlePx`) et avec le remplissage du haut de sa case.
  function setSpacerHeights(spacers, rootTop, zoom, nextBodyTopRel, titlePx) {
    spacers.forEach((spacer) => {
      const topRel = (spacer.topScreen - rootTop) / zoom;
      spacer.el.style.height = Math.max(0, nextBodyTopRel + titlePx + spacer.contentTop - topRel) + 'px';
    });
  }
  // Les traits que la coupure dessine dans la bande de couture `seam` : la ligne est rognée sur la couture (les bords de ses cases n'y passent pas), le trait du bas de chaque case qui finit la page se pose là où son
  // texte finit (`closingTop(épaisseur)` : sa place depuis le haut de la bande), celui du haut des cases se redessine en bas de la bande (`openingTop(épaisseur)`, null sous des lignes de titres reprises : leur copie le
  // porte). Un trait par case, de sa couleur et de son épaisseur ; une case sans trait n'en reçoit pas. `sheetLeft` : le bord gauche de la bande, en pixels écran.
  function addCaps(seam, cells, sheetLeft, zoom, closingTop, openingTop) {
    cells.forEach((cell) => {
      const style = getComputedStyle(cell);
      const rect = cell.getBoundingClientRect();
      const side = (edge, topOf) => {
        const width = parseFloat(style['border' + edge + 'Width']) || 0;
        const kind = style['border' + edge + 'Style'];
        if (!(width > 0) || kind === 'none' || kind === 'hidden') return;
        const cap = document.createElement('div');
        cap.className = 'v2-page-seam-cap v2-page-seam-cell-cap';
        cap.style.left = ((rect.left - sheetLeft) / zoom) + 'px';
        cap.style.width = (rect.width / zoom) + 'px';
        cap.style.height = width + 'px';
        cap.style.top = topOf(width) + 'px';
        cap.style.bottom = 'auto';
        cap.style.background = style['border' + edge + 'Color'];
        seam.appendChild(cap);
      };
      if (closingTop) side('Bottom', closingTop);
      if (openingTop) side('Top', openingTop);
    });
  }

  // --- LE PDF : LA LIGNE COUPÉE EN DEUX LIGNES, UNE PAR PAGE ---
  // Une case sans rien : un paragraphe vide (la ligne d'une page où cette case n'a plus de texte).
  function emptyCellLike(cell) {
    const empty = cell.cloneNode(false);
    empty.removeAttribute('id');
    empty.appendChild(document.createElement('p'));
    return empty;
  }
  // Le reste d'une case à partir de la position `range` (un Range réduit à un point, dans un de ses blocs de texte) passe dans une nouvelle case ; la case garde ce qui précède. Un paragraphe que la position coupe
  // est coupé en deux (LineCut.splitAt) ; une position au début d'un bloc, ou à la fin de son texte, le laisse entier. `startRange` : le début de la dernière ligne qui reste (LineCut.splitAt).
  function splitCell(cell, range, startRange) {
    let block = range.startContainer;
    while (block && block.parentNode !== cell && block !== cell) block = block.parentNode;
    let first = null;
    if (block === cell) {
      first = cell.childNodes[range.startOffset] || null;
    } else if (block) {
      const rest = document.createRange();
      rest.setStart(range.startContainer, range.startOffset);
      rest.setEnd(block, block.childNodes.length);
      const left = rest.cloneContents();
      const hasText = /\S/.test(left.textContent) || !!left.querySelector('img, svg, [contenteditable="false"]:not(.' + LineCut.SPACER_CLASS + ')');
      const atStart = range.startContainer === block && range.startOffset === 0;
      if (atStart) first = block;
      else if (!hasText) first = block.nextSibling;
      else first = LineCut.splitAt(block, range, startRange);
    }
    while (first && first.nodeType === 1 && first.classList.contains(LineCut.SPACER_CLASS)) first = first.nextSibling;
    const tail = cell.cloneNode(false);
    tail.removeAttribute('id');
    while (first) { const next = first.nextSibling; tail.appendChild(first); first = next; }
    // Le saut de ligne qui terminait la dernière ligne de la page ne s'ouvre pas en ligne vide sur la page d'après.
    const lead = tail.firstElementChild;
    if (lead && /^(P|H[1-6])$/.test(lead.tagName) && lead.firstChild && lead.firstChild.nodeType === 1 && lead.firstChild.tagName === 'BR' && lead.childNodes.length > 1) lead.removeChild(lead.firstChild);
    if (!tail.firstElementChild) tail.appendChild(document.createElement('p'));
    if (!cell.firstElementChild) cell.appendChild(document.createElement('p'));
    // L'espace après le dernier paragraphe de ce qui reste sur la page n'a pas besoin d'y tenir (Word, la Lecture : `trail` de `plan`) ; pdfmake le compterait dans la hauteur de la ligne.
    const last = cell.lastElementChild;
    if (last && TEXT_BLOCK.test(last.tagName)) { last.removeAttribute('data-space-after'); last.style.paddingBottom = ''; }
    return tail;
  }
  // Coupe la ligne `row` (un <tr> du DOM du PDF) en une ligne par page : la ligne elle-même (la première page) puis, après elle, une ligne par coupure de `fragments` (ceux de `fragmentsOf`, leurs `cells` portant
  // `range` et `startRange`, les positions du DOM de la Lecture). Chaque ligne de page porte `data-page-break-before` : le PDF coupe son tableau en morceaux avant elle (tableBlocksFrom), reprend les lignes de
  // titres et peint le haut des cases. Une hauteur réglée (`data-row-height`, un minimum pour la ligne entière) n'a plus de sens pour ses morceaux. Rend les lignes, dans l'ordre.
  function splitRow(row, fragments) {
    const cells = cellsOf(row);
    const pieces = fragments.map(() => cells.map(() => null));
    for (let k = fragments.length - 1; k >= 0; k--) {
      fragments[k].cells.forEach((entry) => {
        if (cells[entry.cell] && entry.range) pieces[k][entry.cell] = splitCell(cells[entry.cell], entry.range, entry.startRange);
      });
    }
    const rows = [row];
    fragments.forEach((fragment, k) => {
      const next = row.cloneNode(false);
      next.removeAttribute('id');
      next.setAttribute('data-page-break-before', '');
      cells.forEach(cell => next.appendChild(pieces[k][cells.indexOf(cell)] || emptyCellLike(cell)));
      rows[rows.length - 1].after(next);
      rows.push(next);
    });
    rows.forEach(item => item.removeAttribute('data-row-height'));
    return rows;
  }

  return { WIDOWS, ORPHANS, isSplittable, measure, plan, fragmentsOf, blocksOf, cellsOf, openSeam, setSpacerHeights, addCaps, splitRow };
})();
