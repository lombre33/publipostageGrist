// Coupure d'un tableau entre deux lignes, au saut de page (et, en fin de fichier, d'une liste entre deux éléments). Une ligne de tableau ne se coupe jamais en deux : le PDF (dontBreakRows de pdfmake) et le
// Word (cantSplit) la passent en entier à la page suivante quand elle ne tient pas, et l'aperçu de l'éditeur (js/header-footer-preview.js) comme la
// Lecture (js/reader-mode.js) posent la couture à cet endroit, entre deux lignes, au lieu de la laisser recouvrir une ligne ou de laisser le tableau
// déborder en bas de sa page. Une case fusionnée sur plusieurs lignes lie les siennes : elles forment un groupe (`unitsOf`) que la page ne sépare
// jamais, et c'est entre deux groupes que le tableau se coupe. Ce module ne contient que ce que les quatre ont en commun : retrouver les lignes d'un
// tableau qu'on sait couper et leurs groupes, décider lesquels ouvrent une page (`plan`), écrire la règle CSS qui descend une ligne sous la couture
// (`padRule`) et celle qui rogne le tableau sur la place libre de la page qui finit et sur les marges de la couture (`clipRule`). Les aperçus ne
// touchent jamais au DOM de ProseMirror : la ligne est descendue par une feuille de style (comme les marges de coupure des autres blocs), le document
// enregistré n'en sait rien. Une ligne peut aussi porter un saut de page avant elle (`data-page-break-before`, js/grid-editor.js) : la page change là,
// que la place restante suffise ou non (`forcedOf`) - le PDF et le Word coupent le tableau au même endroit.
const TablePageCut = (function () {
  // Une ligne (ou un groupe de lignes) plus haute que cette part de la page ne se range plus : avec dontBreakRows, pdfmake fait disparaître la ligne
  // du PDF (mesuré : ligne de 80 lignes de texte sur une page de 60, ni sur la page 1 ni sur la page 2). Le tableau n'est alors pas coupé entre ses
  // lignes : un bloc d'une pièce dans l'aperçu, des lignes coupées entre deux lignes de texte dans le PDF. 90 % et non 100 : la ligne se mesure dans
  // le navigateur, pdfmake l'écrit un peu plus haute ou plus basse.
  const MAX_ROW_RATIO = 0.9;

  // Les lignes d'un tableau qu'on sait couper entre deux lignes (ou deux groupes de lignes, cf. unitsOf), dans l'ordre ; null sinon (le tableau reste
  // alors un bloc d'une pièce) :
  //  - un seul <tbody>, sans <thead> ni <tfoot> : ce que l'éditeur et getHTML() produisent ;
  //  - toutes ses lignes sont des <tr> (une ligne proposée en suivi des modifications est enveloppée dans un <ins> ou un <del>) ;
  //  - au moins deux lignes : un tableau d'une ligne n'a aucun endroit où se couper (sauf si la ligne elle-même se coupe entre deux lignes de texte, un document « comme Word »).
  // Une ligne à hauteur réglée (`data-row-height`, js/grid-editor.js) se coupe comme une autre : sa hauteur est un minimum que `measure` lit sur le
  // rendu. La grille ouverte n'a pas de feuille A4 : ni l'aperçu ni la Lecture ne la découpent, et le PDF la range lui-même (js/pdf-export.js).
  function rowsOf(table) {
    if (!table || table.tagName !== 'TABLE') return null;
    const sections = Array.from(table.children).filter(child => /^(THEAD|TBODY|TFOOT)$/.test(child.tagName));
    if (sections.length !== 1 || sections[0].tagName !== 'TBODY') return null;
    const rows = Array.from(sections[0].children);
    if (rows.some(row => row.tagName !== 'TR')) return null;
    // Un tableau d'une seule ligne n'a aucun endroit où se couper entre deux lignes, sauf quand cette ligne se coupe entre deux lignes de texte (js/row-cut.js).
    if (rows.length < 2 && !(rows.length === 1 && RowCut.isSplittable(rows[0]))) return null;
    return rows;
  }

  // Les groupes de lignes qu'une page ne sépare pas : une case fusionnée sur plusieurs lignes (rowspan) lie les lignes qu'elle recouvre, la page ne
  // change qu'entre deux groupes (une coupure au milieu couperait la case, et dontBreakRows de pdfmake s'y emmêle). [{ from, to }] : la première
  // ligne du groupe et celle qui suit sa dernière, dans l'ordre ; sans case fusionnée, un groupe par ligne. `rows` : celles de rowsOf. Même règle que
  // ExportCommon.gridRowSegments, sur les cases lues à travers les enveloppes du suivi.
  function unitsOf(rows) {
    const units = [];
    let reach = 0; // la première ligne que les cases des lignes déjà vues ne recouvrent plus
    rows.forEach((row, r) => {
      if (reach <= r) units.push({ from: r, to: r + 1 }); else units[units.length - 1].to = r + 1;
      reach = Math.max(reach, r + 1);
      row.querySelectorAll('td, th').forEach((cell) => {
        if (cell.closest('tr') === row) reach = Math.max(reach, r + Math.min(rows.length - r, Math.max(1, parseInt(cell.getAttribute('rowspan') || '1', 10) || 1)));
      });
    });
    return units;
  }

  // Les groupes qui s'ouvrent sur une page neuve : ceux dont la première ligne porte un saut de page avant elle (`data-page-break-before`), dans l'ordre
  // des groupes d'`unitsOf`. Jamais le premier (il n'y a rien à quitter : pas de page vide) ni un saut posé au milieu d'un groupe de lignes qu'une case
  // fusionnée lie (une case ne se coupe pas en deux : ce saut-là n'est pas suivi, comme ExportCommon.gridRowSegments).
  function forcedOf(rows, units) {
    return units.map((unit, i) => i > 0 && rows[unit.from].hasAttribute('data-page-break-before'));
  }

  // Toutes les lignes tiennent-elles dans la page ? `heights` et `pageHeight` dans la même unité (px dans les aperçus, pt dans le PDF).
  function rowsFit(heights, pageHeight) {
    return heights.every(h => h <= MAX_ROW_RATIO * pageHeight);
  }

  // Mesure un tableau pour `plan`. `blockEl` est le bloc de premier niveau qui le porte (l'enveloppe .tableWrapper de l'éditeur, le <table> lui-même
  // en Lecture), `zoom` le facteur de la feuille (les rectangles sont en pixels écran, la page en pixels de mise en page), `pageHeightPx` la hauteur
  // utile d'une page, `padOf(ligne)` le rembourrage que l'aperçu a déjà ajouté à une ligne pour la descendre sous une couture (0 s'il n'y en a pas) :
  // une mesure faite après la pose des coupures ne doit pas le compter. Rend { rows, units, starts, forced, segs, heights, keepsTail } (`forced` : cf.
  // forcedOf) ou null si le tableau ne se coupe pas entre deux lignes, ni entre deux groupes de lignes (un groupe plus haut que la page, auquel cas
  // un saut de page avant une ligne n'est pas suivi non plus : le tableau reste un bloc d'une pièce). Les tranches sont celles des groupes
  // (unitsOf : une ligne chacun sans case fusionnée, un seul groupe quand une case fusionnée lie tout le tableau : c'est lui qui passe alors en
  // entier à la page suivante) ; `starts[i]` : le rang de la première ligne du groupe i. `segs` découpe la hauteur du bloc : la tranche de chaque
  // groupe, du haut de sa première ligne au haut du groupe suivant (la première reprend ce qui est au-dessus d'elle, la dernière ce qui est
  // au-dessous), donc leur somme est la hauteur du bloc. `captionPx` : la hauteur des légendes qui suivent le tableau (js/caption.js, « Rester
  // ensemble »). Si le dernier groupe et elles tiennent ensemble dans une page, elles s'ajoutent à la dernière tranche (`keepsTail`) : la dernière
  // ligne ne quitte jamais sa légende, c'est le groupe et sa légende que `plan` passe à la page suivante. Sinon (`keepsTail` faux), les légendes
  // restent des paragraphes à part.
  function measure(blockEl, table, zoom, pageHeightPx, padOf, captionPx) {
    const rows = rowsOf(table);
    if (!rows) return null;
    const units = unitsOf(rows);
    const blockRect = blockEl.getBoundingClientRect();
    const rects = rows.map(row => row.getBoundingClientRect());
    const pads = rows.map(row => (padOf && padOf(row)) || 0);
    const padOfUnit = unit => pads.slice(unit.from, unit.to).reduce((sum, pad) => sum + pad, 0);
    const heights = units.map(unit => (rects[unit.to - 1].bottom - rects[unit.from].top) / zoom - padOfUnit(unit));
    // Les lignes de titres, reprises en haut de chaque page où le tableau se poursuit (cf. titleRowsOf) : combien de groupes elles font et leur hauteur.
    const titleCount = titleCountOf(rows);
    const titleUnits = titleCount ? units.filter(unit => unit.to <= titleCount).length : 0;
    const titlePx = titleCount ? (rects[titleCount - 1].bottom - rects[0].top) / zoom : 0;
    // Les lignes qui se coupent entre deux lignes de texte (js/row-cut.js, un document « comme Word ») : un groupe d'une seule ligne, hors des lignes de titres. Elles sortent de la règle des 90 % : une ligne plus haute
    // que la page se coupe sur ses pages au lieu de rester un bloc d'une pièce. Hors d'un document « comme Word » : aucune.
    const splittable = (unit, i) => unit.to - unit.from === 1 && i >= titleUnits && RowCut.isSplittable(rows[unit.from]);
    if (!heights.every((height, i) => rowsFit([height], pageHeightPx) || splittable(units[i], i))) return null;
    const tops = units.map(unit => (rects[unit.from].top - blockRect.top) / zoom);
    const total = blockRect.height / zoom;
    const segs = tops.map((top, i) => ((i + 1 < tops.length ? tops[i + 1] : total) - top) - padOfUnit(units[i]));
    segs[0] += tops[0];
    const keepsTail = captionPx > 0 && heights[heights.length - 1] + captionPx <= MAX_ROW_RATIO * pageHeightPx;
    if (keepsTail) segs[segs.length - 1] += captionPx;
    // Le plan de coupure d'une ligne, mesuré à la demande (`plan` n'y recourt que pour une ligne qui ne tient pas) : `rowMeasures[i]()` rend les mesures de RowCut (les mêmes à chaque appel), null pour
    // une ligne qui ne se coupe pas.
    const mayCut = LineCut.isOn();
    const rowMeasures = units.map((unit, i) => {
      if (!mayCut || unit.to - unit.from !== 1 || i < titleUnits || (keepsTail && i === units.length - 1)) return null;
      let measured;
      return () => (measured === undefined ? (measured = RowCut.measure(rows[unit.from], zoom, pads[unit.from])) : measured);
    });
    const splits = rowMeasures.map(measureRow => (measureRow ? (room, fullRoom, nextRoom, titleHeightPx) => {
      const measured = measureRow();
      return measured ? RowCut.plan(measured, room, fullRoom, PageLayout.PAGE_FIT_SLACK_PX, { nextRoom, titlePx: titleHeightPx }) : null;
    } : null));
    return { rows, units, starts: units.map(unit => unit.from), forced: forcedOf(rows, units), segs, heights, keepsTail, titleUnits, titlePx, splits, rowMeasures, lead: tops[0] };
  }

  // --- LES LIGNES DE TITRES (w:tblHeader de Word, <th> du début du tableau) ---
  // Le PDF (headerRows de pdfmake) et Word les reprennent en haut de CHAQUE page où le tableau se poursuit : cette reprise prend de la place sur la page (une page qui se poursuit porte
  // moins de lignes de données), donc les coupures suivantes tombent plus tôt. L'aperçu de l'éditeur et la Lecture en tiennent compte (`plan`) et la dessinent (`titleCopy`).
  const titleCountOf = rows => (typeof ExportCommon !== 'undefined' ? ExportCommon.headerRowCount(rows) : 0);

  // Les lignes de titres qu'une coupure reprend en haut de la page qui s'ouvre : celles du début du tableau, quand la ligne qui ouvre la page (de rang `openingIndex`) vient après elles ; null sinon.
  function titleRowsOf(rows, openingIndex) {
    const count = rows ? titleCountOf(rows) : 0;
    return count > 0 && openingIndex >= count ? rows.slice(0, count) : null;
  }

  // La hauteur des lignes de titres, en pixels de mise en page (`zoom` : le facteur de la feuille).
  function titleHeightPx(titleRows, zoom) {
    return (titleRows[titleRows.length - 1].getBoundingClientRect().bottom - titleRows[0].getBoundingClientRect().top) / zoom;
  }

  // Les propriétés qu'une copie de style ne reprend pas : elles ne servent pas à la peinture de la copie, (la boîte de la copie pose elle-même sa place).
  const COPY_SKIPPED_STYLE = /^(transition|animation|will-change|pointer-events|cursor|user-select|-webkit-user-modify|clip-path|transform|zoom)/;

  // La copie des lignes de titres, à poser en haut de la page qui s'ouvre. Les aperçus la mettent dans leur couche de couture, hors de `.tiptap` et de `.reader-content`, là où les règles de CSS du
  // tableau ne portent pas : chaque élément reprend donc les styles CALCULÉS de l'original (`table` : le tableau, ses lignes de titres sont les seules qu'il garde). Une boîte à `left`, `top` et
  // `width` (pixels de mise en page) que l'appelant règle ; sans souris, sans classe (un `selectedCell` ou un `contenteditable` n'a rien à y faire).
  function titleCopy(table, titleRows) {
    const pairs = [];
    const copy = table.cloneNode(false);
    pairs.push([table, copy]);
    Array.from(table.children).filter(child => child.tagName === 'COLGROUP').forEach((group) => {
      const groupCopy = group.cloneNode(true);
      copy.appendChild(groupCopy);
      pairs.push([group, groupCopy]);
      const cols = Array.from(group.children);
      Array.from(groupCopy.children).forEach((col, i) => pairs.push([cols[i], col]));
    });
    const body = document.createElement('tbody');
    copy.appendChild(body);
    pairs.push([titleRows[0].parentNode, body]);
    titleRows.forEach((row) => {
      const rowCopy = row.cloneNode(true);
      body.appendChild(rowCopy);
      pairs.push([row, rowCopy]);
      const inner = Array.from(row.querySelectorAll('*'));
      Array.from(rowCopy.querySelectorAll('*')).forEach((el, i) => pairs.push([inner[i], el]));
    });
    pairs.forEach(([source, target]) => {
      ['class', 'id', 'contenteditable', 'style'].forEach(name => target.removeAttribute(name));
      const computed = getComputedStyle(source);
      for (let i = 0; i < computed.length; i++) {
        const name = computed[i];
        if (!COPY_SKIPPED_STYLE.test(name)) target.style.setProperty(name, computed.getPropertyValue(name));
      }
    });
    // La hauteur calculée du tableau et de son corps est celle du tableau ENTIER : la copie n'a que ses lignes de titres, à leur hauteur.
    [copy, body].forEach((el) => { el.style.removeProperty('height'); el.style.removeProperty('block-size'); });
    copy.style.margin = '0';
    const box = document.createElement('div');
    box.className = 'v2-title-copy';
    box.setAttribute('aria-hidden', 'true');
    // Pas de `overflow: hidden` : le trait du bas des cases est à cheval sur le bord de la copie (traits fusionnés), sa moitié basse en sortirait.
    box.style.cssText = 'position: absolute; pointer-events: none; user-select: none;';
    box.appendChild(copy);
    return box;
  }

  // Où le tableau change de page. `consumedBefore` : ce que la page en cours porte déjà avant lui (0 : il est en haut de page) ; `segs` : les
  // tranches de `measure` ; `capacity` : la hauteur utile d'une page ; `starts` : les rangs de lignes que `measure` rend (omis, une tranche est une
  // ligne) ; `forced` : les tranches qui ouvrent une page quoi qu'il reste de place (omis, aucune) ; `gapAbove` : l'écart qui sépare le tableau de ce
  // qui le précède (sa marge, que le bloc ne porte pas : EditorCore.gapAbove), compté dans la place prise tant que le tableau reste sur cette page, perdu
  // s'il passe à la suivante (omis : 0) ; `trails` : pour chaque tranche, l'espace vide qui la termine, que le test de place ne compte pas (omis : 0, un tableau n'en a pas ; cf. measureList). Une ligne (un groupe de lignes) qui ne tient pas dans la place restante ouvre la page suivante, avec tout ce
  // qui la suit. Rend
  //  - blockBreakBefore : même la première ligne ne tient pas, le tableau entier passe à la page suivante (coupure avant le tableau, comme pour tout
  //    autre bloc) ;
  //  - cuts : les rangs de lignes (à partir de 1) qui ouvrent une page ;
  //  - ranks : les rangs des tranches qui les portent (les mêmes sans case fusionnée), pour retrouver la hauteur de ce qui précède ;
  //  - forcedCuts : pour chaque coupure de `cuts`, vrai quand un saut de page avant la ligne l'a voulue (faux : la place manquait) ;
  //  - consumedAfter : ce que la dernière page du tableau porte, pour le bloc suivant ;
  //  - events : les changements de page dans l'ordre, des lignes qui ouvrent une page ({ type: 'row', rank, rowIndex, forced }) et des lignes COUPÉES entre deux lignes de texte ({ type: 'split', rank,
  //    rowIndex, cuts }, `cuts` : celles de RowCut.plan, une par page que la ligne quitte). Sans `splits`, ils sont ceux de `cuts`.
  // `splits` (facultatif, ceux de `measure`) : pour la tranche i, de quoi couper sa ligne (js/row-cut.js) `(room, fullRoom, nextRoom, titlePx)` ou null ; `lead` : la hauteur du tableau au-dessus de sa première ligne.
  // Une ligne qui se coupe ne passe à la page suivante que si aucune de ses cases n'y garde une ligne de texte (`whole`), et une ligne plus haute que la page se coupe en haut de page. Une ligne seule en haut de page qui dépasse la page
  // et ne se coupe pas reste là et déborde : il n'y a rien de mieux à faire (rowsFit l'écarte déjà du plan).
  function plan(consumedBefore, segs, capacity, starts, forced, gapAbove, trails, titleUnits, titlePx, splits, lead) {
    const ranks = [];
    const forcedCuts = [];
    const events = [];
    let blockBreakBefore = false;
    let acc = consumedBefore + (gapAbove || 0);
    const slack = PageLayout.PAGE_FIT_SLACK_PX;
    // La page que la coupure ouvre commence par les lignes de titres du tableau (cf. titleRowsOf) : elles prennent leur place avant la tranche qui l'ouvre.
    const reopened = i => (titlePx > 0 && i >= (titleUnits || 0) ? titlePx : 0);
    const rowIndexOf = i => (starts ? starts[i] : i);
    const cutBefore = (i, wanted) => {
      if (i === 0) { blockBreakBefore = true; return; }
      ranks.push(i);
      forcedCuts.push(wanted);
      events.push({ type: 'row', rank: i, rowIndex: rowIndexOf(i), forced: wanted });
    };
    segs.forEach((seg, i) => {
      const trail = (trails && trails[i]) || 0;
      const split = (splits && splits[i]) || null;
      const title = i === 0 ? 0 : reopened(i);
      const leadPx = i === 0 ? (lead || 0) : 0;
      const used = i > 0 ? acc : consumedBefore;
      // Une ligne qui se coupe : où elle finit sur chaque page ; null quand elle tient (ou ne se coupe pas), ou que rien d'elle ne tient dans `room`.
      const splitInto = (room) => {
        if (!split) return null;
        const result = split(room, capacity - title - leadPx, capacity - title, title);
        return result && result.cuts ? result : null;
      };
      const keepSplit = (result) => { events.push({ type: 'split', rank: i, rowIndex: rowIndexOf(i), cuts: result.cuts }); acc = result.consumedAfter; };
      if (i > 0 && forced && forced[i]) {
        cutBefore(i, true);
        acc = seg + title;
        const result = seg - trail > capacity - title - slack ? splitInto(capacity - title) : null;
        if (result) keepSplit(result);
      } else if (used > 0 && acc + seg - trail > capacity - slack) {
        const result = splitInto(capacity - acc - leadPx);
        if (result) { keepSplit(result); return; }
        cutBefore(i, false);
        acc = seg + title;
        const reopenedResult = seg - trail > capacity - title - slack ? splitInto(capacity - title - leadPx) : null;
        if (reopenedResult) keepSplit(reopenedResult);
      } else if (split && acc + seg - trail > capacity - slack) {
        // La ligne est en haut de page et plus haute qu'elle.
        const result = splitInto(capacity - acc - leadPx);
        if (result) keepSplit(result); else acc += seg;
      } else {
        acc += seg;
      }
    });
    return { blockBreakBefore, cuts: ranks.map(rank => (starts ? starts[rank] : rank)), ranks, forcedCuts, events, consumedAfter: acc };
  }

  // Règle CSS qui descend la ligne `rowIndex` (0 = la première) de `padPx` en rembourrant le haut de ses cases ; la bande de couture, posée sur le
  // haut de la ligne, recouvre exactement ce rembourrage. `tableSelector` désigne le <table> (il est à une profondeur connue de chaque aperçu). Les
  // cases d'une colonne proposée en suivi sont enveloppées dans un <ins>/<del>/<span> (css/track-changes.css) : elles sont visées aussi.
  // `!important` : un style en ligne sur une case ne doit pas l'annuler.
  //
  // Une ligne à hauteur réglée (`fixedHeightPx`, cf. fixedHeightPx : un minimum que son <tr> porte en ligne) ne grandit du rembourrage que s'il dépasse
  // la place que sa hauteur lui laisse : elle ne descendrait pas ce qui la suit de toute la descente. Sa hauteur réglée grandit donc elle aussi de
  // `extraPx`, la descente (le rembourrage moins celui de la ligne au repos).
  function padRule(tableSelector, rowIndex, padPx, fixedHeightPx, extraPx) {
    const row = tableSelector + ' > tbody > tr:nth-child(' + (rowIndex + 1) + ')';
    const cells = row + ' > :is(td, th), ' + row + ' > :is(ins, del, span) > :is(td, th) { padding-top: ' + padPx + 'px !important; }';
    return fixedHeightPx > 0 ? cells + ' ' + row + ' { height: ' + (fixedHeightPx + (extraPx || 0)) + 'px !important; }' : cells;
  }

  // La hauteur réglée d'une ligne (`data-row-height`, en px), null quand personne n'en a réglé : elle a la hauteur de son texte.
  function fixedHeightPx(row) {
    const px = row ? parseFloat(row.getAttribute('data-row-height')) : NaN;
    return px > 0 ? px : null;
  }

  // Règle CSS qui rogne un tableau sur les bandes `strips` ([{ top, bottom }], pixels de mise en page depuis le haut du bloc que vise
  // `blockSelector`) : tout ce qu'il peint dans une bande disparaît, fond et traits des cases compris (aucun trait ne se pose depuis le DOM,
  // ProseMirror le défait). Une ligne descendue par `padRule` laisse sous la couture une réserve et deux marges de page transparentes (c'est la
  // feuille qui est blanche, et l'image d'un coin répétée sur chaque page y passe) : sans le rognage, les traits verticaux des cases la
  // traverseraient. Un `path()` à deux sous-tracés et la règle `evenodd` : le grand rectangle, moins les bandes.
  function clipRule(blockSelector, strips) {
    const far = 100000;
    let path = 'M' + (-far) + ' ' + (-far) + 'H' + far + 'V' + far + 'H' + (-far) + 'Z';
    strips.forEach(strip => { path += 'M' + (-far) + ' ' + strip.top + 'H' + far + 'V' + strip.bottom + 'H' + (-far) + 'Z'; });
    return blockSelector + ' { clip-path: path(evenodd, "' + path + '"); }';
  }

  // Rembourrage haut d'une ligne au repos (avant toute règle de coupure) : celui de sa première case.
  function restingPadTop(row) {
    const cell = row.querySelector('td, th');
    const pad = cell ? parseFloat(getComputedStyle(cell).paddingTop) : NaN;
    return isFinite(pad) ? pad : 4;
  }

  // --- LES LISTES (27/11 : « aucune différence entre l'éditeur, la Lecture et le PDF ») ---
  // Une liste à puces, numérotée ou de tâches se coupe entre deux éléments, comme un tableau entre deux lignes : le PDF (pdfmake) et Word le font déjà, au pixel, là où l'élément suivant ne tient plus ;
  // l'éditeur et la Lecture la gardaient d'une pièce (elle dépassait dans la marge du bas dès que plus de la moitié y tenait). Le grain est le TEXTE d'un élément, à toute profondeur : tout ce que l'élément
  // porte avant sa première sous-liste (ses paragraphes, ses lignes) passe d'une pièce, jamais coupé en deux - un paragraphe n'est coupé nulle part -, et chaque élément d'une sous-liste est un grain à son tour,
  // dans l'ordre du document. Rien n'exige plusieurs éléments de chaque côté (le PDF, Word et les tableaux n'en exigent pas).
  const isListEl = el => !!el && (el.tagName === 'UL' || el.tagName === 'OL');

  // Les sous-listes d'un élément : ses enfants directs, ou ceux du corps d'une tâche (<li data-type="taskItem"><label>…</label><div>…</div></li>).
  function ownListsOf(item) {
    const lists = [];
    Array.from(item.children).forEach(child => {
      if (isListEl(child)) lists.push(child);
      else if (child.tagName === 'DIV') Array.from(child.children).filter(isListEl).forEach(list => lists.push(list));
    });
    return lists;
  }

  // Les éléments d'une liste qu'on sait couper, dans l'ordre du document (un élément, puis ceux de ses sous-listes) ; null sinon (la liste reste alors un bloc d'une pièce, que l'export coupe au pixel) : au
  // moins deux éléments, tous des <li> (un élément proposé en suivi des modifications est enveloppé dans un <ins> ou un <del>).
  function listItemsOf(list) {
    if (!isListEl(list)) return null;
    const items = [];
    let sound = true;
    const walk = ul => Array.from(ul.children).forEach(child => {
      if (child.tagName !== 'LI') { sound = false; return; }
      items.push(child);
      ownListsOf(child).forEach(walk);
    });
    walk(list);
    return sound && items.length >= 2 ? items : null;
  }

  // Le bas du texte d'un élément (pixels écran) : le haut de sa première sous-liste, sinon le bas de sa boîte. C'est là que finit la page qui se coupe devant l'élément suivant.
  function itemBottom(item) {
    const own = ownListsOf(item)[0];
    return (own || item).getBoundingClientRect()[own ? 'top' : 'bottom'];
  }

  // L'espacement après le dernier paragraphe du texte d'un élément (son `padding-bottom`, pixels de mise en page : ParagraphFormat l'écrit ainsi) : de la place vide, que le PDF et Word ne demandent pas
  // pour garder l'élément sur la page (un paragraphe tient quand ses lignes tiennent).
  function trailingPadOf(item) {
    const paragraphs = Array.from(item.querySelectorAll('p')).filter(p => p.closest('li') === item);
    const last = paragraphs[paragraphs.length - 1];
    return last ? (parseFloat(getComputedStyle(last).paddingBottom) || 0) : 0;
  }

  // Mesure une liste pour `plan` (mêmes unités et même forme que `measure`) : { items, starts, forced, segs, heights, trails } ou null si la liste ne se coupe pas entre deux éléments (le texte d'un élément plus
  // haut que MAX_ROW_RATIO d'une page : il se coupe alors entre deux lignes de texte dans le PDF, la liste reste un bloc d'une pièce). `segs[i]` : du haut de l'élément i au haut du suivant (l'écart entre les
  // deux compris), la première reprend ce qui est au-dessus d'elle, la dernière ce qui est au-dessous. `trails[i]` : l'espace vide qui termine l'élément i (l'espacement après son dernier paragraphe, l'écart avec le
  // suivant) : la page le passe sous silence quand l'élément suivant ne tient pas, le PDF (pdfmake) et Word ne le comptent pas dans la place qu'il faut à l'élément. `padOf(élément)` : ce que la pagination a
  // ajouté AU-DESSUS de l'élément pour le descendre sous une couture (sa marge haute, `listPadRule` ; 0 s'il n'y en a pas) - il fait partie de la tranche de l'élément d'avant, et une mesure faite après la pose
  // des coupures ne doit pas le compter.
  function measureList(blockEl, list, zoom, pageHeightPx, padOf) {
    const items = listItemsOf(list);
    if (!items) return null;
    // Un élément « gardé avec le suivant » (le réglage des paragraphes de Word, un titre numéroté « Article 1 » : js/keep-with-next.js) ne finit jamais une page : il forme une tranche avec celui qui le suit (et ainsi de
    // suite), comme les lignes que lie une case fusionnée dans un tableau. `groups[g]` : { from, to } rangs des éléments de la tranche g.
    const keepsWithNext = item => {
      const paragraph = Array.from(item.children).find(child => child.tagName === 'P');
      return !!paragraph && typeof KeepWithNext !== 'undefined' && KeepWithNext.isKeptElement(paragraph);
    };
    const groups = [];
    items.forEach((item, i) => {
      if (i > 0 && keepsWithNext(items[i - 1])) groups[groups.length - 1].to = i + 1; else groups.push({ from: i, to: i + 1 });
    });
    const blockRect = blockEl.getBoundingClientRect();
    const rects = items.map(item => item.getBoundingClientRect());
    const pads = groups.map(group => (padOf && padOf(items[group.from])) || 0);
    const heights = groups.map(group => (itemBottom(items[group.to - 1]) - rects[group.from].top) / zoom);
    if (!rowsFit(heights, pageHeightPx)) return null;
    const tops = groups.map(group => (rects[group.from].top - blockRect.top) / zoom);
    const total = blockRect.height / zoom;
    const segs = tops.map((top, i) => ((i + 1 < tops.length ? tops[i + 1] : total) - top) - (i + 1 < tops.length ? pads[i + 1] : 0));
    segs[0] += tops[0] - pads[0];
    const trails = segs.map((seg, i) => (i + 1 < segs.length ? Math.max(0, seg - heights[i] - (i === 0 ? tops[0] - pads[0] : 0)) : 0) + trailingPadOf(items[groups[i].to - 1]));
    return { items, starts: groups.map(group => group.from), forced: null, segs, heights, trails };
  }

  // Règle CSS qui descend l'élément `item` de la liste `list` de `padPx` : sa marge haute. Elle s'ajoute à celle que l'élément et les paragraphes qu'il contient ont déjà (les marges de frères se fondent : c'est la
  // plus grande qui compte, et `padPx` - la réserve de la page qui finit et la couture - dépasse tout écart entre éléments), donc l'élément commence exactement `padPx` sous le bas du texte de l'élément d'avant.
  // `listSelector` désigne le <ul> ou l'<ol>, l'élément est visé par son chemin (le rang de chaque nœud parmi les enfants de son parent : une sous-liste, le corps d'une tâche). `!important` : un style en
  // ligne ne doit pas l'annuler.
  function listPadRule(listSelector, list, item, padPx) {
    const path = [];
    for (let node = item; node && node !== list; node = node.parentElement) path.unshift(':nth-child(' + (Array.prototype.indexOf.call(node.parentElement.children, node) + 1) + ')');
    return listSelector + ' > ' + path.join(' > ') + ' { margin-top: ' + padPx + 'px !important; }';
  }

  return { MAX_ROW_RATIO, rowsOf, unitsOf, forcedOf, rowsFit, measure, plan, titleRowsOf, titleHeightPx, titleCopy, padRule, fixedHeightPx, clipRule, restingPadTop, listItemsOf, itemBottom, measureList, listPadRule };
})();
