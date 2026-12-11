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
        cells.push({ cell, line: end, anchor: end > 0 ? lines[end - 1].anchor : measured.cells[cell].startAnchors[0] });
      });
      return { rowIndex, fragment: index + 1, cells, finishing, bottom: cut.bottom };
    });
  }

  return { WIDOWS, ORPHANS, isSplittable, measure, plan, fragmentsOf, blocksOf };
})();
