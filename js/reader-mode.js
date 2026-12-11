// Mode Lecture : le document tel qu'il se lit et s'exporte (zones répétées déroulées, conditions évaluées, variables résolues pour la ligne
// affichée), paginé en feuilles comme l'Aperçu A4 de l'éditeur. Les exports passent par preview(), qui fait la même résolution sans la mise en page.
const ReaderMode = (function () {
  let lastCurrentTableId = null;
  function parseBadgeFormat(badge) {
    // Format nombre/date choisi via la barre flottante d'une bulle #Variable, sérialisé en JSON dans data-format ; transmis à
    // Variables.resolveVariable.
    // Le format régional que la bulle a gardé à son ajout (data-locale, VariableFormat.withRegion) s'y joint : la valeur s'écrit dans SA région, quel que soit le réglage du document.
    const raw = badge.getAttribute('data-format');
    let format = null;
    if (raw) { try { format = JSON.parse(raw); } catch (e) { format = null; } }
    const locale = badge.getAttribute('data-locale');
    return VariableFormat.isRegion(locale) ? Object.assign({}, format, { locale }) : format;
  }
  // Options de résolution d'un élément copié par une zone répétée (js/loop-rules.js) : sa valeur est lue dans la ligne du tour.
  function loopOpts(binding) { return binding ? { loop: binding } : undefined; }
  // Les bulles à résoudre : celles d'une variable et celles d'un calcul (js/variable-calc.js).
  const BADGE_SELECTOR = '.var-badge, .calc-badge';
  const isCalcBadge = badge => badge.classList.contains('calc-badge');
  async function badgeConditionHolds(badge, tableId, record, binding) {
    // Condition d'affichage d'une bulle #Variable ou d'un calcul (data-condition, js/variable-condition.js) : faux = la bulle disparaît de la lecture et de
    // l'export, le texte autour reste. Une condition illisible masque la bulle, comme une règle illisible de macro-modèle
    // (js/condition-rules.js:matches). `binding` : ligne du tour d'une zone répétée (js/loop-rules.js:bindingOf) - une règle sur une colonne de la
    // table de la boucle lit alors cette ligne.
    const raw = badge.getAttribute('data-condition');
    if (!raw) return true;
    let condition = null;
    try { condition = JSON.parse(raw); } catch (e) { console.error('[ReaderMode] condition de variable illisible', e); return false; }
    try { return await ConditionRules.conditionHolds(condition, tableId, record, loopOpts(binding)); }
    catch (e) { console.error('[ReaderMode] échec de l\'évaluation d\'une condition de variable', e); return false; }
  }
  // Le texte « Avant » / « Après » d'une bulle #Variable (data-before / data-after, fenêtre de js/variable-condition.js), écrit tout contre sa valeur
  // résolue `node` et dans le même élément : le style de la valeur (gras, couleur, taille) est aussi le sien dans la Lecture comme dans tous les
  // exports. Seulement quand il y a quelque chose à lire, du texte ou une image : la virgule d'une variable masquée, vide, sans valeur ou en erreur
  // (`isError`) ne s'écrit pas. Rend `node`.
  function withAffixes(badge, node, isError) {
    const around = VariableFormat.affixes(badge.getAttribute('data-before'), badge.getAttribute('data-after'));
    if (!around || isError || node.nodeType === Node.TEXT_NODE) return node;
    if (node.textContent.trim() === '' && !node.querySelector('img')) return node;
    if (around.before) node.prepend(textWithBreaks(around.before));
    if (around.after) node.append(textWithBreaks(around.after));
    return node;
  }
  // Un texte où la personne a posé des retours à la ligne (Maj+Entrée dans « Avant » / « Après » ou dans un séparateur, `\n` ou VariableFormat.LINE_BREAK) : ses lignes, un <br> entre chacune -
  // un vrai retour à la ligne pour la Lecture et tous les exports (le « \n » d'un nœud de texte, lui, est lu à sa façon par chacun). Un texte sans retour reste UN nœud de texte, comme avant.
  function textWithBreaks(text) {
    const lines = String(text).split(/\r\n?|\n|\u2028/);
    const out = document.createDocumentFragment();
    lines.forEach((line, i) => {
      if (i) out.appendChild(document.createElement('br'));
      if (line !== '' || lines.length === 1) out.appendChild(document.createTextNode(line));
    });
    return out;
  }
  // Le texte lu d'un nœud résolu, pour un champ (Objet, nom du PDF…) ou une info-bulle : un retour posé exprès (<br>) y est une espace, jamais deux mots collés.
  function plainText(node) {
    if (!node.querySelector || !node.querySelector('br')) return node.textContent || '';
    const copy = node.cloneNode(true);
    copy.querySelectorAll('br').forEach(br => br.replaceWith(' '));
    return copy.textContent || '';
  }
  // Les traits (souligné, barré) que la personne a posés sur une bulle réglée sur un style de case (variable Oui / Non) s'écrivent sur chaque case de sa valeur, comme sur la case
  // conditionnelle (js/conditional-checkbox.js:resolve) : `data-checkbox-lines`, lu par la Lecture (css/editor-v2.css), le PDF, le Word et le HTML. Une case est une boîte en ligne que le
  // trait d'une marque parente n'atteint pas ; ceux d'un style de liste (une tâche faite, barrée par sa feuille de style) ne sont pas des marques et n'y passent pas.
  function carryBoxLines(badge, node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) return;
    const boxes = node.querySelectorAll('.resolved-checkbox');
    if (!boxes.length) return;
    const { lines } = textMarksOf(badge);
    if (lines.length) boxes.forEach(box => box.setAttribute('data-checkbox-lines', lines.join(' ')));
  }
  // La valeur `node` prend la place de `badge`. Si elle n'écrit rien (bulle masquée par sa condition, vide, à zéro masqué, boucle sans ligne), les espaces tapés
  // autour d'elle ne s'additionnent pas (js/space-gap.js) : « Bonjour #Prénom #Nom » sans prénom ne laisse pas deux espaces.
  function putValue(badge, node) {
    carryBoxLines(badge, node);
    // La mise en forme selon la ligne (js/conditional-style.js) enveloppe la valeur écrite ; une valeur qui n'écrit rien reste telle quelle.
    const shown = ConditionalStyle.carry(badge, node);
    badge.replaceWith(shown);
    return SpaceGap.settle(shown);
  }
  // Les nœuds à condition du modèle, défaits ou retirés avant que les bulles soient remplacées par leur valeur : les blocs de texte (js/conditional-text.js)
  // - les bulles d'un bloc retiré n'ont rien à résoudre -, les valeurs, les cases, puis le sinon des bulles (js/variable-otherwise.js : une bulle dont la
  // condition n'est pas remplie devient la variable de son sinon, sa seule valeur à lire ensuite). Une seule fois, pour la Lecture comme pour tous les exports.
  async function resolveConditionalNodes(wrapper, tableId, record) {
    // La mise en forme selon la ligne d'abord : les blocs et les valeurs conditionnels ont encore leur cadre (js/conditional-style.js:prepare).
    await ConditionalStyle.prepare(wrapper, tableId, record);
    await ConditionalText.resolve(wrapper, tableId, record);
    await ConditionalValue.resolve(wrapper, tableId, record);
    await ConditionalCheckbox.resolve(wrapper, tableId, record);
    await VariableOtherwise.resolve(wrapper, tableId, record);
    await resolveImageConditions(wrapper, tableId, record);
  }
  // La condition d'affichage d'une image de colonne Pièces jointes (data-condition de son <img>, fenêtre de js/variable-condition.js) : l'image dont la condition n'est pas remplie
  // pour la ligne affichée - ou celle du tour d'une zone répétée - disparaît de la Lecture et des exports, le texte autour reste ; sans condition, ou sans règle complète, elle reste.
  // Avant resolveVariableImages : une image retirée ne lit pas ses pièces jointes.
  function resolveImageConditions(wrapper, tableId, record) {
    return ConditionRules.resolveElements(wrapper, 'img.editor-image[data-var-table][data-condition]', tableId, record, true, (img, holds) => { if (!holds) img.remove(); });
  }
  // === Aperçu paginé réel - mode Lecture ===
  // Parallèle à l'aperçu de l'éditeur (js/header-footer-preview.js:computePageBreaks, renderPaginationOverlay), sur du contenu statique déjà résolu :
  // pas de débounce nécessaire. Les deux sont à tenir d'accord, mais lisent un DOM différent : l'éditeur mesure les enfants de `.tiptap` (avec les
  // enveloppes de tableau, de zone à deux colonnes et de texte conditionnel), la Lecture ceux du HTML sérialisé de `.reader-content`.

  function isSplittableByExport(el) {
    // Blocs que l'export coupe en cours de route (pdfmake, au pixel : entre deux lignes d'une colonne, deux lignes d'un tableau, deux éléments d'une
    // liste) mais que cet aperçu, qui ne coupe pas le DOM, traite d'une pièce. Même règle que js/header-footer-preview.js:isSplittableByExport, sur
    // le HTML sérialisé de la Lecture (zone `two-columns-zone` et tableau sans l'enveloppe de l'éditeur).
    return el.classList.contains('two-columns-zone') || el.tagName === 'TABLE' || el.tagName === 'UL' || el.tagName === 'OL';
  }
  // Les coupures de page de la Lecture : accumule la hauteur des blocs de premier niveau de `.reader-content`, un `.page-break-marker` étant une
  // coupure forcée. Rend, pour chaque coupure, le décalage `{ top, afterIndex, remainingPx }` (`afterIndex` : le rang du bloc après lequel elle
  // tombe). Le grain est le bloc, jamais coupé en deux (le PDF coupe au pixel). Un bloc qui ne tient pas passe entier à la page suivante, sauf s'il
  // est de ceux que l'export coupe (isSplittableByExport) et que sa plus grande partie tient dans la place restante : il reste alors sur sa page et
  // le repère tombe derrière lui. Le déplacer en entier reviendrait à se tromper de tout ce qui tenait dans la page (un tableau ou une zone à deux
  // colonnes qui déborde de ~30 px, envoyé en page 2, page 1 presque vide) au lieu de se tromper de ce qui déborde. Une zone à deux colonnes fait
  // exception, comme le tableau : elle se coupe où la page finit, chaque colonne à son bloc (js/zone-page-cut.js, comme l'éditeur et le PDF) ; le décalage
  // porte alors `zone` (pour chaque colonne le rang du bloc qui ouvre la page suivante et celui du dernier qu'elle garde sur la page qui finit) et
  // `afterIndex` est celui de la zone.
  function computePageBreakOffsets(rootEl, pageContentHeightPx, firstPageHeightPx) {
    const rootRect = rootEl.getBoundingClientRect();
    const zoom = EditorCore.layoutZoom(rootEl);
    const heightOf = el => el.getBoundingClientRect().height / zoom;
    const children = Array.from(rootEl.children);
    const offsets = [];
    // La première page peut avoir une autre place que les suivantes (« première page différente » d'un document « comme Word ») : sa hauteur sert jusqu'à la première coupure, celle des autres ensuite.
    if (firstPageHeightPx != null && Math.abs(firstPageHeightPx - pageContentHeightPx) > 0.01) {
      const restHeightPx = pageContentHeightPx;
      pageContentHeightPx = firstPageHeightPx;
      offsets.push = (...cuts) => { delete offsets.push; pageContentHeightPx = restHeightPx; return offsets.push(...cuts); };
    }
    let consumed = 0;
    let counted = 0;
    let placedAny = false;
    // « En bas de la page » (js/bottom-anchor.js) : la suite de blocs calés dont la page n'est pas encore refermée (`{ first, last }`) ; la coupure qui la referme, forcée ou non, la porte (`anchor`) et
    // layoutSeams la pose au bas de la page (anchorShiftOf). Une suite qu'aucune coupure ne referme est sur la dernière page : `offsets.tailAnchor`.
    let pendingAnchor = null;
    const takeAnchor = () => { const anchor = pendingAnchor; pendingAnchor = null; return anchor ? { anchor } : {}; };
    const cutBefore = (top, index) => offsets.push(Object.assign({ top, afterIndex: index - 1, remainingPx: 0 }, takeAnchor()));
    // L'écart qui sépare un bloc de celui d'avant (EditorCore.gapAbove : la marge de 6 px d'un tableau, de 4 px d'une citation ou d'un bloc de code, que la hauteur
    // d'aucun des deux ne porte) compte dans la place que la page prend, comme dans l'éditeur (js/header-footer-preview.js:computePageBreaks) ; pas en haut d'une page
    // ouverte par une coupure, dont la réserve de la page qui finit absorbe cette marge (en haut de la première page, elle est dans le remplissage de la feuille et
    // compte), ni pour le bloc qui suit une zone à deux colonnes (`gapCountedFor` : la zone a déjà compté l'écart qui la suit). Les marges de tableau comptent comme les
    // autres, sur un tableau de toute longueur (une ligne de tableau du PDF a la hauteur de celle de l'écran : js/pdf-export.js, `rowHeightsPt`).
    let gapCountedFor = null;
    const leadGap = el => (el === gapCountedFor || !(consumed > 0 || offsets.length === 0) ? 0 : EditorCore.gapAbove(el, rootEl, zoom));
    // Hauteur de ce qui suit le bloc `el`, jusqu'au bas de `last` : les écarts entre eux compris (la légende d'un tableau est séparée de lui par sa marge).
    const heightBelow = (el, last) => (last.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom) / zoom;
    // La légende d'une image ou d'un tableau reste avec son bloc (js/caption.js, « Rester ensemble », comme dans
    // js/header-footer-preview.js:computePageBreaks) : le bloc et ses légendes comptent pour un seul bloc ; pour un tableau coupé entre deux lignes,
    // la dernière ligne et la légende. Hauteur d'une suite « Garder avec le suivant » d'un seul tenant : ses paragraphes et le bloc qui la suit, avec
    // sa légende ou, pour un tableau, sa première tranche, les écarts entre eux compris.
    const keptRunPx = run => {
      const first = run.members[0];
      const lastMember = run.members[run.members.length - 1];
      const membersPx = leadGap(first) + (lastMember.getBoundingClientRect().bottom - first.getBoundingClientRect().top) / zoom;
      if (!run.target) return membersPx;
      const captions = Caption.captionsAfter(run.target);
      const targetPx = heightOf(run.target);
      const withCaptionPx = captions.length > 0 ? targetPx + heightBelow(run.target, captions[captions.length - 1]) : targetPx;
      const toTargetPx = Math.max(0, (run.target.getBoundingClientRect().top - lastMember.getBoundingClientRect().bottom) / zoom);
      const table = run.target.tagName === 'TABLE' ? TablePageCut.measure(run.target, run.target, zoom, pageContentHeightPx, null, 0) : null;
      if (table) return membersPx + toTargetPx + table.segs[0];
      // « Comme Word » : le bloc gardé n'emporte que la tête du paragraphe qui le suit (ses deux premières lignes, LineCut.headPx), comme l'éditeur.
      const head = captions.length === 0 ? LineCut.headPx(run.target, zoom) : null;
      if (head !== null) return membersPx + toTargetPx + head;
      return membersPx + toTargetPx + (captions.length > 0 && Caption.fitsWithCaption(withCaptionPx, pageContentHeightPx) ? withCaptionPx : targetPx);
    };
    // « Garder avec le suivant » (js/keep-with-next.js) : les paragraphes gardés qui se suivent et le bloc qui les suit passent ensemble à la page
    // suivante s'ils ne tiennent pas dans la place restante, sauf au-delà de 90 % d'une page.
    const keepRunTogether = (index, top) => {
      const run = KeepWithNext.runFrom(children, index, children.length);
      if (!(consumed > 0 && run)) return;
      const unit = keptRunPx(run);
      if (unit > pageContentHeightPx - PageLayout.PAGE_FIT_SLACK_PX - consumed && KeepWithNext.fits(unit, pageContentHeightPx)) { cutBefore(top, index); consumed = 0; }
    };
    // Un tableau de premier niveau fait exception : il se coupe entre deux lignes (js/table-page-cut.js, comme l'éditeur, le PDF et le Word), les
    // lignes qui ne tiennent pas ouvrent la page suivante. Le décalage porte alors `rowIndex` (rang de la première ligne de la page qui commence) et
    // `afterIndex` est celui du tableau. Les lignes qu'une case fusionnée sur plusieurs lignes lie passent ensemble. Un tableau qu'on ne sait pas
    // couper ainsi (ligne ou groupe de lignes plus haut que la page...) suit la règle des autres blocs.
    const placeCutTable = (block, cuttable) => {
      const { child, index, top } = block;
      const tablePlan = TablePageCut.plan(consumed, cuttable.segs, pageContentHeightPx, cuttable.starts, cuttable.forced, leadGap(child), null, cuttable.titleUnits, cuttable.titlePx, cuttable.splits, cuttable.lead);
      placedAny = true;
      if (tablePlan.blockBreakBefore) cutBefore(top, index);
      const rowTop = rank => top + cuttable.segs.slice(0, rank).reduce((sum, seg) => sum + seg, 0);
      tablePlan.events.forEach((event) => {
        if (event.type === 'row') { offsets.push({ top: rowTop(event.rank), afterIndex: index, rowIndex: event.rowIndex, remainingPx: 0 }); return; }
        // Une ligne coupée entre deux lignes de texte (js/row-cut.js) : une coupure par page que la ligne quitte ; pour chaque case qui continue, `range` est la position du texte où son espaceur se pose (un Range
        // qui suit le texte quand un espaceur d'avant le coupe), comme pour une coupure à la ligne.
        RowCut.fragmentsOf(event.rowIndex, event.cuts, cuttable.rowMeasures[event.rank]()).forEach((fragment) => {
          fragment.cells.forEach((entry) => {
            entry.range = document.createRange();
            entry.range.setStart(entry.anchor.node, entry.anchor.offset);
            entry.range.collapse(true);
            if (entry.start) {
              entry.startRange = document.createRange();
              entry.startRange.setStart(entry.start.node, entry.start.offset);
              entry.startRange.collapse(true);
            }
            delete entry.anchor;
            delete entry.start;
          });
          offsets.push({ top: rowTop(event.rank) + fragment.bottom, afterIndex: index, rowCut: fragment, remainingPx: 0 });
        });
      });
      consumed = tablePlan.consumedAfter;
      if (cuttable.keepsTail) counted = index + 1 + block.captions.length;
    };
    // Une liste de premier niveau se coupe entre deux éléments (TablePageCut.measureList), comme l'éditeur, le PDF et le Word : le décalage porte `itemIndex` (rang du premier élément de la page qui
    // commence) et `afterIndex` est celui de la liste. Un élément ne se coupe jamais en deux ; une liste qu'on ne sait pas couper ainsi suit la règle des autres blocs.
    const placeCutList = (block, cuttable) => {
      const { child, index, top } = block;
      const listPlan = TablePageCut.plan(consumed, cuttable.segs, pageContentHeightPx, cuttable.starts, null, leadGap(child), cuttable.trails);
      placedAny = true;
      if (listPlan.blockBreakBefore) cutBefore(top, index);
      listPlan.cuts.forEach((itemIndex, k) => offsets.push({ top: top + cuttable.segs.slice(0, listPlan.ranks[k]).reduce((sum, seg) => sum + seg, 0), afterIndex: index, itemIndex, remainingPx: 0 }));
      consumed = listPlan.consumedAfter;
    };
    // Une zone à deux colonnes se coupe entre deux blocs de chaque colonne (js/zone-page-cut.js), comme dans l'éditeur : l'écart avec ce qui la précède (sa
    // marge) compte dans la place prise, sauf en haut d'une page ouverte par une coupure, dont la réserve absorbe cette marge. Le HTML de la Lecture a
    // déjà perdu les lignes vides au bas des colonnes de sa dernière zone (trimTrailingBlankBlocks).
    const renderedSibling = (el, step) => {
      for (let sibling = el[step]; sibling; sibling = sibling[step]) if (sibling.getBoundingClientRect().height > 0 || sibling.tagName !== 'STYLE') return sibling;
      return null;
    };
    const cuttableZone = el => (el.classList.contains('two-columns-zone') ? ZonePageCut.measure(el, zoom, false) : null);
    const placeCutZone = (block, cuttable) => {
      const { child, index, top } = block;
      const previous = renderedSibling(child, 'previousElementSibling');
      const edge = previous ? previous.getBoundingClientRect().bottom : rootRect.top + (parseFloat(getComputedStyle(rootEl).paddingTop) || 0) * zoom;
      const naturalGapAbove = Math.max(0, (child.getBoundingClientRect().top - edge) / zoom);
      const next = renderedSibling(child, 'nextElementSibling');
      const gapBelow = next ? Math.max(0, (next.getBoundingClientRect().top - child.getBoundingClientRect().bottom) / zoom) : 0;
      let zonePlan = ZonePageCut.plan(consumed, consumed > 0 || !placedAny ? naturalGapAbove : 0, cuttable, pageContentHeightPx, gapBelow);
      if (zonePlan.blockBreakBefore) {
        cutBefore(top, index);
        zonePlan = ZonePageCut.plan(0, 0, cuttable, pageContentHeightPx, gapBelow);
      }
      zonePlan.cuts.forEach(cut => offsets.push({ top, afterIndex: index, zone: Object.assign({ blocks: cuttable.columns.map(column => column.blocks) }, cut), remainingPx: 0 }));
      consumed = zonePlan.consumedAfter;
      placedAny = true;
      gapCountedFor = next;
    };
    // « En bas de la page » : la suite de blocs calés qui commence au bloc `index` tient d'un seul tenant dans la place restante de la page, ou ouvre la page suivante, et finit sa page (ce qui la suit repart
    // en haut de la page d'après), sauf devant un saut de page posé à la main, qui la referme lui-même, et en fin de texte. Faux (rien n'est posé) quand la suite est plus haute qu'une page.
    const placeAnchorRun = (run, index, top) => {
      const { members } = run;
      const first = members[0];
      const last = members[members.length - 1];
      const gap = leadGap(first);
      const lastRect = last.getBoundingClientRect();
      const runPx = (lastRect.bottom - first.getBoundingClientRect().top) / zoom;
      if (!BottomAnchor.fits(gap + runPx, pageContentHeightPx)) return false;
      placedAny = true;
      if (consumed > 0 && gap + runPx > pageContentHeightPx - consumed) { cutBefore(top, index); consumed = runPx; }
      else { consumed += gap + runPx; }
      counted = index + members.length;
      pendingAnchor = { first, last };
      let next = counted;
      while (next < children.length && rootShown && !children[next].getClientRects().length) next++;
      if (next < children.length && !children[next].classList.contains('page-break-marker')) {
        offsets.push(Object.assign({ top: (lastRect.bottom - rootRect.top) / zoom, afterIndex: counted - 1, remainingPx: 0 }, takeAnchor()));
        consumed = 0;
      }
      return true;
    };
    // Un document « comme Word » (js/line-cut.js) : un paragraphe qui ne tient pas dans la place restante se coupe ENTRE DEUX LIGNES, comme l'éditeur (js/header-footer-preview.js:placeCutText) : le décalage porte
    // `lineCut` (`range`, la position dans le texte où l'espaceur se pose, un Range qui suit le texte quand un espaceur d'avant le coupe) et `afterIndex` est celui du paragraphe.
    const placeCutText = (block) => {
      const { child, index, top, height } = block;
      const gap = leadGap(child);
      const room = pageContentHeightPx - consumed - gap;
      if (height - LineCut.trailingEndPx(child) <= room - PageLayout.PAGE_FIT_SLACK_PX || !LineCut.isCuttable(child)) return false;
      const measured = LineCut.measure(child, zoom);
      if (!measured) return false;
      const rules = LineCut.rulesOf(child);
      let result = LineCut.plan(measured, room, pageContentHeightPx, PageLayout.PAGE_FIT_SLACK_PX, rules);
      if (result.fits) return false;
      if (result.whole) {
        if (consumed > 0) { cutBefore(top, index); consumed = 0; }
        result = LineCut.plan(measured, pageContentHeightPx, pageContentHeightPx, PageLayout.PAGE_FIT_SLACK_PX, rules);
        if (result.fits) { consumed = height; return true; }
      }
      result.cuts.forEach((line) => {
        const anchor = measured.anchors[line - 1];
        const range = document.createRange();
        range.setStart(anchor.node, anchor.offset);
        range.collapse(true);
        // Le début de la dernière ligne de la page (le PDF y raccourcit l'interligne en plus : LineCut.splitAt).
        const before = line >= 2 ? measured.anchors[line - 2] : null;
        let startRange = null;
        if (before) {
          startRange = document.createRange();
          startRange.setStart(before.node, before.offset);
          startRange.collapse(true);
        }
        offsets.push({ top: top + measured.bottoms[line - 1], afterIndex: index, lineCut: { line, range, startRange }, remainingPx: 0 });
      });
      consumed = result.consumedAfter;
      return true;
    };
    const placeBlock = block => {
      const { child, index, top, height, captions, captionPx } = block;
      if (captions.length === 0 && placeCutText(block)) { placedAny = true; return; }
      const gap = leadGap(child);
      placedAny = true;
      const keeps = captions.length > 0 && Caption.fitsWithCaption(height + captionPx, pageContentHeightPx);
      const unitHeight = keeps ? height + captionPx : height;
      const staysOnPage = !keeps && isSplittableByExport(child) && pageContentHeightPx - consumed - gap > height / 2;
      // « Comme Word » : l'espace que l'interligne met sous la dernière ligne et l'espace après le paragraphe peuvent passer dans la marge du bas (LineCut.trailingEndPx).
      const overshootPx = captions.length === 0 ? LineCut.trailingEndPx(child) : 0;
      if (consumed > 0 && consumed + gap + unitHeight - overshootPx > pageContentHeightPx - PageLayout.PAGE_FIT_SLACK_PX && !staysOnPage) { cutBefore(top, index); consumed = unitHeight; }
      else { consumed += gap + unitHeight; }
      if (keeps) counted = index + 1 + captions.length;
    };
    // Feuille entière non affichée (aucun bloc n'a de rectangle) : on ne triche pas, rien ne change.
    const rootShown = rootEl.getClientRects().length > 0;
    children.forEach((child, index) => {
      if (index < counted) return;
      // Un bloc non rendu (`display: none` : le réglage de numérotation des titres, `heading-numbering-config`) ne prend ni place ni page, et son rectangle est nul à l'origine de l'ÉCRAN : l'écart
      // qu'EditorCore.gapAbove lui trouvait avec le bloc d'avant grandissait avec le défilement du conteneur, et une mesure refaite plus bas que le haut de la feuille (taille d'une image ou d'une
      // police qui change) ouvrait un blanc de plusieurs pages. Il ne compte pas, comme dans l'éditeur (js/header-footer-preview.js:computePageBreaks).
      if (rootShown && !child.getClientRects().length) return;
      const rect = child.getBoundingClientRect();
      const top = (rect.top - rootRect.top) / zoom;
      const height = rect.height / zoom;
      if (child.classList.contains('page-break-marker')) {
        offsets.push(Object.assign({ top: top + height, afterIndex: index, remainingPx: Math.max(0, pageContentHeightPx - consumed) }, takeAnchor()));
        consumed = 0;
        placedAny = true;
        return;
      }
      const anchorRun = BottomAnchor.runFrom(children, index, children.length);
      if (anchorRun && placeAnchorRun(anchorRun, index, top)) return;
      keepRunTogether(index, top);
      const captions = Caption.captionsAfter(child);
      const captionPx = captions.length > 0 ? heightBelow(child, captions[captions.length - 1]) : 0;
      const block = { child, index, top, height, captions, captionPx };
      const cuttable = child.tagName === 'TABLE' ? TablePageCut.measure(child, child, zoom, pageContentHeightPx, null, captionPx) : null;
      const cuttableL = cuttable || captions.length > 0 ? null : TablePageCut.measureList(child, child, zoom, pageContentHeightPx, null);
      const cuttableZ = cuttable || cuttableL ? null : cuttableZone(child);
      if (cuttable) placeCutTable(block, cuttable);
      else if (cuttableL) placeCutList(block, cuttableL);
      else if (cuttableZ) placeCutZone(block, cuttableZ);
      else placeBlock(block);
    });
    if (pendingAnchor) offsets.tailAnchor = pendingAnchor;
    return offsets;
  }
  // Ligne vide (Entrée deux fois) : Editor.getHTML() la sérialise en <p></p>. Dans l'éditeur, ProseMirror ne lui garde sa ligne que par un <br
  // class="ProseMirror-trailingBreak"> absent de ce HTML, et les paragraphes n'ont ici aucune marge (margin: 0) : sans hauteur propre, l'espacement
  // entre deux blocs disparaîtrait en Lecture alors que l'éditeur et les exports le gardent. Appelée après la résolution des bulles : un paragraphe
  // qui ne contenait qu'une bulle vide ou masquée par sa condition garde lui aussi sa ligne, comme dans l'export. Un <br> saisi (Maj+Entrée) au MILIEU d'un
  // texte compte comme du contenu et n'est jamais doublé ; celui qui TERMINE le bloc (consigne 092 de GFS) reçoit sa ligne, comme dans l'éditeur, où ProseMirror
  // pose derrière lui son <br> de fin : n retours de fin montrent n + 1 lignes (le navigateur, lui, n'en ouvre aucune après un <br> qui finit un bloc).
  const BLANK_LINE_BLOCKS = 'p, h1, h2, h3, h4, h5, h6';
  // Les retours saisis (Maj+Entrée) qui TERMINENT un bloc, du premier au dernier (liste vide : le bloc ne finit pas par un retour) : les <br> consécutifs qui sont ce que le bloc contient en dernier, à travers
  // les balises en ligne qui les enveloppent (`<strong>texte<br></strong>`). Ni le <br> de fin de ProseMirror, ni celui que la Lecture pose (`pp-blank-line`), ni ceux que les exports posent pour leurs mesures
  // (`data-measure-filler`, `data-pdf-measure-filler`) ne sont des retours saisis. Un blanc ou un retour qui SÉPARE deux blocs (un élément de liste dont le dernier paragraphe est vide) n'en est pas un non plus : seul un
  // <br> en est un. Sert à la Lecture (keepBlankLines), aux hôtes de mesure d'Excel et du PDF (ExportCommon.fillTrailingBreaks) et au texte des paragraphes du PDF (js/pdf-export.js:ordinaryBlocks).
  const REPLACED_TAGS = /^(IMG|BR|SVG|CANVAS|VIDEO|AUDIO|IFRAME|OBJECT|EMBED|INPUT|HR)$/;
  const isFillerBreak = node => node.nodeType === Node.ELEMENT_NODE && node.tagName === 'BR'
    && (node.classList.contains('ProseMirror-trailingBreak') || node.classList.contains('pp-blank-line')
      || node.hasAttribute('data-measure-filler') || node.hasAttribute('data-pdf-measure-filler'));
  const isTypedBreak = node => node.nodeType === Node.ELEMENT_NODE && node.tagName === 'BR' && !isFillerBreak(node);
  const isEmptyNode = node => (node.nodeType === Node.TEXT_NODE ? node.nodeValue === '' : node.nodeType === Node.ELEMENT_NODE && !REPLACED_TAGS.test(node.tagName) && !node.firstChild);
  function lastLeaf(node) {
    // Le dernier contenu de `node` : on descend par le dernier enfant qui n'est ni un texte vide ni une balise vide.
    while (node.nodeType === Node.ELEMENT_NODE && !REPLACED_TAGS.test(node.tagName)) {
      let child = node.lastChild;
      while (child && isEmptyNode(child)) child = child.previousSibling;
      if (!child) return node;
      node = child;
    }
    return node;
  }
  function leafBefore(node, root) {
    // Le contenu qui précède `node` dans `root` : le dernier contenu du frère d'avant, ou, sans frère, celui d'avant son parent.
    for (let current = node; current && current !== root; current = current.parentNode) {
      let before = current.previousSibling;
      while (before && isEmptyNode(before)) before = before.previousSibling;
      if (before) return lastLeaf(before);
    }
    return null;
  }
  // `throughFillers` : on compte aussi les retours que leur <br> de remplissage suit déjà (celui des exports, posé par ExportCommon.fillTrailingBreaks) ; sans lui, un bloc déjà rempli n'a plus de retour à remplir
  // (rien n'est ajouté deux fois).
  function trailingTypedBreaks(block, throughFillers) {
    const found = [];
    let leaf = lastLeaf(block);
    while (throughFillers && leaf && leaf !== block && isFillerBreak(leaf)) leaf = leafBefore(leaf, block);
    while (leaf && leaf !== block && isTypedBreak(leaf)) {
      found.unshift(leaf);
      leaf = leafBefore(leaf, block);
    }
    return found;
  }
  // Ce qui occupe une ligne sans porter de texte : le marqueur de note de bas de page n'a que le numéro de son compteur CSS.
  const NON_TEXT_CONTENT = 'img, br, svg, canvas, video, audio, iframe, object, embed, input, .footnote-ref-marker';
  // Une image en calque (devant ou derrière le texte) est hors du flux : elle ne remplit pas la ligne de son paragraphe. Celui qui n'en porte que
  // garde donc sa ligne, comme dans l'éditeur, où ProseMirror la lui laisse (sans cela, la Lecture était d'une ligne plus haute que l'éditeur quand
  // le calque « Sur toutes les pages » est posé dans une ligne vide en haut du modèle), et comme le PDF et le Word. Il en va de même d'une image
  // alignée à gauche ou à droite : elle flotte (css/style.css, comme dans l'éditeur), le texte l'habille, et le paragraphe où elle est seule garde sa
  // ligne.
  const FLOAT_IMAGE_SELECTOR = 'img.editor-image[data-align="left"], img.editor-image[data-align="right"]';
  function holdsInFlowContent(block) {
    return Array.from(block.querySelectorAll(NON_TEXT_CONTENT)).some(el => !el.matches(LAYER_IMAGE_SELECTOR) && !el.matches(FLOAT_IMAGE_SELECTOR));
  }
  function keepBlankLines(root) {
    root.querySelectorAll(BLANK_LINE_BLOCKS).forEach(block => {
      const endingReturns = trailingTypedBreaks(block);
      if (!endingReturns.length && (block.textContent !== '' || holdsInFlowContent(block))) return;
      const filler = document.createElement('br');
      filler.className = 'pp-blank-line';
      if (endingReturns.length) endingReturns[endingReturns.length - 1].after(filler);
      else block.appendChild(filler);
    });
  }
  // Fin de document sans rien à montrer : quand il n'y a pas de contenu, les marges ne créent pas de nouvelle page. Une dernière ligne vide (Entrée
  // de trop, ou le paragraphe que l'éditeur laisse toujours derrière un tableau ou une zone à deux colonnes) ne s'imprime pas, mais quand le texte
  // arrive à la marge du bas elle n'y tient plus et ouvre une page blanche : en Lecture, dans le PDF et dans le Word. Ces blocs sont donc retirés de
  // la fin du document (ceux du milieu gardent leur ligne, cf. keepBlankLines), ainsi que les lignes vides au bas des colonnes d'une dernière zone à
  // deux colonnes : sans cadre ni fond à l'impression, elles ne font que la rallonger. Appelée sur le HTML déjà résolu (une bulle vide ou masquée ne
  // laisse que son paragraphe).
  //
  // « Rien à montrer » : un paragraphe, une zone à deux colonnes ou un saut de page sans texte, image, tableau, liste, citation, encadré, note ni
  // numéro de page ; un titre n'en est jamais un (sa numérotation s'écrit même sans texte). Le premier bloc reste toujours : un modèle vide garde sa
  // ligne.
  const VISIBLE_CONTENT = 'img, svg, canvas, video, audio, iframe, object, embed, input, table, hr, ul, ol, pre, blockquote, .callout, .toc-marker, .footnote-ref-marker, .page-number-badge';
  // Le saut de page d'une présentation (js/slides-entry.js:outputHtml) : il ouvre toujours sa page, même vide en fin de présentation (carte du 19/10, « Tout de suite »), là où celui
  // qui termine un document ne s'imprime pas.
  function isSlideBreak(node) {
    return node.nodeType === Node.ELEMENT_NODE && node.classList.contains('page-break-marker') && node.hasAttribute('data-slide-break');
  }
  function hasNothingToShow(el) {
    if (el.classList.contains('page-break-marker')) return !isSlideBreak(el);
    if (el.tagName !== 'P' && !el.classList.contains('two-columns-zone')) return false;
    return !el.textContent.replace(/[\s\u00a0\u200b]/g, '') && !el.querySelector(VISIBLE_CONTENT);
  }
  function isDocumentFurniture(node) {
    // Ce qui ne compte pas comme bloc en fin de document : espaces entre deux balises, commentaires, <style>, réglage de la numérotation des
    // titres et repère de départ des sens de page d'un macro-modèle (js/page-sections.js : il dit le sens de la première page, il n'a rien à montrer).
    if (node.nodeType === Node.ELEMENT_NODE) return node.tagName === 'STYLE' || node.classList.contains('heading-numbering-config') || PageSections.isStart(node);
    return node.nodeType === Node.COMMENT_NODE || (node.nodeType === Node.TEXT_NODE && !node.nodeValue.trim());
  }
  function isFirstPageLayerImage(el) {
    // Une ligne de fin qui ne porte que des images en calque posées sur la page 1 : dans un petit format, une image flottante sur la première page
    // « crée une deuxième page ». L'image est placée par sa grille de page, pas par la ligne qui la porte, et cette ligne n'a rien à montrer dans le
    // flux : quand le texte arrive à la marge du bas elle n'y tient plus et ouvre une page blanche, comme une ligne vide. La page 1 existe toujours :
    // seules ces images-là sont dispensées, une image d'une page 2 ou plus a pu demander la page que sa ligne ouvre. Il faut la grille entière
    // (`data-page-index` et les deux décalages, ce que lit pdf-export.js:pdfImageFromNode) : sans elle l'image n'est placée que par son paragraphe,
    // et la ligne reste. Même règle, sur le DOM de l'éditeur, dans js/header-footer-preview.js:isTailAnchorParagraph.
    return el.matches(LAYER_IMAGE_SELECTOR) && parseInt(el.getAttribute('data-page-index'), 10) === 0
      && Number.isFinite(parseFloat(el.getAttribute('data-page-left-pt'))) && Number.isFinite(parseFloat(el.getAttribute('data-page-top-pt')));
  }
  function isTailAnchor(el) {
    if (el.tagName !== 'P' || el.textContent.replace(/[\s ​]/g, '')) return false;
    const children = Array.from(el.children);
    return children.length > 0 && children.every(isFirstPageLayerImage);
  }
  function carryTailAnchors(root, blocks) {
    // Ces lignes de fin (et les lignes vides qui les séparent) quittent le flux : le dernier paragraphe de texte qui les précède reprend leurs
    // images, posées par leur grille quel que soit le paragraphe qui les porte, et elles sont retirées. Sans paragraphe de texte avant elles (un
    // tableau, une liste, un titre, un saut de page, ou le début du document) la ligne reste : l'image n'aurait pas d'hôte, et c'est la même
    // condition dans l'éditeur (js/header-footer-preview.js:trailingBlankStart).
    let from = blocks.length;
    while (from > 1 && blocks[from - 1].nodeType === Node.ELEMENT_NODE && blocks[from - 1].tagName === 'P' && (isTailAnchor(blocks[from - 1]) || hasNothingToShow(blocks[from - 1]))) from--;
    const tail = blocks.slice(from);
    const host = blocks[from - 1];
    if (!tail.some(isTailAnchor) || !host || host.nodeType !== Node.ELEMENT_NODE || host.tagName !== 'P' || host.hasAttribute('data-caption') || hasNothingToShow(host) || isTailAnchor(host)) return;
    tail.forEach(block => {
      Array.from(block.children).filter(isFirstPageLayerImage).forEach(img => host.appendChild(img));
      root.removeChild(block);
    });
    blocks.length = from;
  }
  // La fin d'une suite de blocs de `root` (`blocks`, du premier au dernier) : ses lignes vides, ses lignes de calque et les lignes vides au bas des colonnes
  // de sa dernière zone.
  function trimTail(root, blocks) {
    // La première ligne de la page qu'ouvre le saut d'une présentation reste, vide ou non : la page de sa dernière diapositive s'ouvre avec elle.
    const opensSlide = () => blocks.length > 1 && isSlideBreak(blocks[blocks.length - 2]);
    while (blocks.length > 1 && blocks[blocks.length - 1].nodeType === Node.ELEMENT_NODE && hasNothingToShow(blocks[blocks.length - 1]) && !opensSlide()) root.removeChild(blocks.pop());
    carryTailAnchors(root, blocks);
    const last = blocks[blocks.length - 1];
    if (!last || last.nodeType !== Node.ELEMENT_NODE || !last.classList.contains('two-columns-zone')) return;
    last.querySelectorAll(':scope > .two-columns-column').forEach(column => {
      while (column.children.length > 1 && column.lastElementChild.tagName === 'P' && hasNothingToShow(column.lastElementChild)) column.removeChild(column.lastElementChild);
    });
  }
  // Un macro-modèle met ses modèles bout à bout, chacun derrière un saut de page `data-macro-slot` (js/macro-templates.js) : la fin de chaque modèle est une
  // fin de document pour sa dernière page. La ligne vide que l'éditeur laisse derrière sa dernière zone ou son dernier tableau, ou une Entrée de trop,
  // n'imprime rien ; quand le texte arrive à la marge du bas elle n'y tient plus et ouvre, entre deux modèles, une page blanche que la Lecture, elle, peut
  // ne pas montrer (elle ignore les marges de certains blocs et tient plus de lignes que le PDF). Le saut de page du modèle suivant reste : il sépare les modèles.
  function trimSlotTails(root, blocks) {
    let start = 0;
    blocks.forEach((block, index) => {
      if (block.nodeType !== Node.ELEMENT_NODE || !block.classList.contains('page-break-marker') || !block.hasAttribute('data-macro-slot')) return;
      trimTail(root, blocks.slice(start, index));
      start = index + 1;
    });
  }
  // Des lignes vides juste avant un saut de page posé à la main (le saut d'un modèle de macro-modèle a déjà dégagé les siennes, trimSlotTails) : elles ne
  // s'impriment pas, mais quand le texte arrive à la marge du bas elles n'y tiennent plus et ouvrent une page que le saut referme aussitôt, une page blanche
  // au milieu du document comme en fin de document. Le saut sépare de toute façon ce qui précède de ce qui suit : ces lignes ne sont que de la place sous le
  // texte, elles sont retirées aussi (celles du milieu d'une page, sans saut derrière, gardent leur hauteur). Seules les lignes vides partent, jamais un saut :
  // deux sauts de suite laissent leur page blanche, voulue. Le premier bloc de chaque page reste toujours (celui du document, ou celui qui suit un saut) : une
  // page qui n'a que des lignes vides, un modèle vide d'un macro-modèle, garde sa ligne.
  function isPageBreak(node) {
    return node.nodeType === Node.ELEMENT_NODE && node.classList.contains('page-break-marker');
  }
  function isBlankBlock(node) {
    return node.nodeType === Node.ELEMENT_NODE && !isPageBreak(node) && hasNothingToShow(node);
  }
  function trimBlanksBeforeBreaks(root) {
    const blocks = Array.from(root.childNodes).filter(node => !isDocumentFurniture(node));
    blocks.forEach((block, index) => {
      if (!isPageBreak(block)) return;
      for (let i = index - 1; i > 0 && isBlankBlock(blocks[i]) && !isPageBreak(blocks[i - 1]); i--) root.removeChild(blocks[i]);
    });
  }
  function trimTrailingBlankBlocks(root) {
    trimSlotTails(root, Array.from(root.childNodes).filter(node => !isDocumentFurniture(node)));
    trimTail(root, Array.from(root.childNodes).filter(node => !isDocumentFurniture(node)));
    trimBlanksBeforeBreaks(root);
  }
  function applyAcceptedView(wrapper, source, options) {
    // Les suggestions du suivi des modifications encore en attente (js/track-changes.js) : le document s'écrit comme si elles étaient toutes
    // acceptées. Si la vue échoue, il reste tel qu'il est écrit (suggestions visibles) plutôt qu'à moitié transformé ou vide, et l'erreur va à la
    // console. `options.tint: false` : sans teinte.
    try { TrackChanges.acceptedView(wrapper, options); } catch (e) {
      console.error('[reader-mode] vue « comme acceptée » impossible, les suggestions restent affichées', e);
      Dom.setMarkup(wrapper, source);
    }
  }
  async function resolveHeaderFooterZone(html, tableId, record, acceptedOptions) {
    // Les #Variable d'un fragment d'en-tête ou de pied, résolues comme celles du corps (bulles remplacées par leur valeur) avec l'enregistrement
    // Grist affiché en Lecture. `acceptedOptions` : celles de la vue « comme acceptée » (applyAcceptedView).
    if (!html) return html;
    // Cette zone s'affiche (aperçu paginé de la Lecture) : ses images d'un autre site prennent leur cadre avant la lecture du HTML.
    html = ExternalImages.block(html);
    const wrapper = document.createElement('div'); Dom.setMarkup(wrapper, html);
    // Comme le corps : les suggestions du suivi acceptées, avec la teinte légère.
    applyAcceptedView(wrapper, html, acceptedOptions);
    const loopCtx = LoopRules.createContext();
    await LoopRules.expandZones(wrapper, tableId, record, loopCtx);
    // Blocs de texte, valeurs et cases conditionnels, sinon des bulles : défaits ou retirés ici, avant les bulles - celles d'un bloc retiré n'ont rien à
    // résoudre.
    await resolveConditionalNodes(wrapper, tableId, record);
    const badges = wrapper.querySelectorAll(BADGE_SELECTOR);
    await Promise.all(Array.from(badges).map(async badge => {
      const table = badge.getAttribute('data-table'); const column = badge.getAttribute('data-column');
      const format = parseBadgeFormat(badge);
      const binding = LoopRules.bindingOf(badge);
      if (!(await badgeConditionHolds(badge, tableId, record, binding))) { putValue(badge, document.createTextNode('')); return; }
      if (isCalcBadge(badge)) { const span = document.createElement('span'); span.textContent = await Variables.resolveCalc(badge.getAttribute('data-formula') || '', tableId, record, format, loopOpts(binding)); putValue(badge, span); return; }
      const inline = await resolveInlineLoop(badge, table, column, tableId, record, format, loopCtx);
      if (inline) { putValue(badge, withAffixes(badge, inline.node, inline.isError)); return; }
      try { const value = await Variables.resolveVariable(table, column, tableId, record, format, loopOpts(binding)); putValue(badge, withAffixes(badge, valueNode(value, format, ''))); }
      catch (e) { console.warn('[reader-mode] variable d\'en-tête ou de pied illisible, sa bulle reste telle quelle', e); }
    }));
    LoopRules.removeHiddenBlocks(wrapper);
    // Un QR code dont le texte contient une colonne : dessiné pour la ligne affichée, comme dans le corps.
    await resolveQrCodes(wrapper, tableId, record);
    await resolveAltTexts(wrapper, tableId, record);
    // La note de bas de page n'est volontairement pas insérable en en-tête ni en pied (aucun repère de page dans une zone répétée sur chaque page) :
    // resolveSmartChips ne trouve donc jamais de .footnote-ref-marker ici.
    await resolveSmartChips(wrapper);
    keepBlankLines(wrapper);
    return wrapper.innerHTML;
  }
  // Le contenu d'un en-tête ou d'un pied dans une boîte qui le coupe à la hauteur de la zone (`.v2-hf-clip`, css/editor-v2.css) : ce qui dépasse ne recouvre pas le
  // corps de la page, comme dans l'éditeur, le PDF et le Word.
  const clippedZone = html => '<div class="v2-hf-clip">' + html + '</div>';
  function buildSeam(opts) {
    // Une couture rejoue ce qui sépare deux feuilles physiques, à leur vraie taille : le bas de la page qui finit (sa marge du bas, la bande de son
    // pied : `foot`, avec le pied tout en haut, juste sous le texte), la gouttière du plan de travail, puis le haut de la page qui commence (la bande
    // de son en-tête, sa marge du haut : `head`, avec l'en-tête à la moitié de la marge, comme dans le PDF). Même structure que l'éditeur
    // (js/header-footer-preview.js:buildSeam), sans zones cliquables : la Lecture n'ouvre rien. Bas et haut de page transparents, la feuille blanche
    // est derrière (`.v2-reader-paper`).
    const { footerText, headerText, pageEnding, pageStarting, totalPages, footAreaPx, headAreaPx, topMarginPx, word } = opts;
    const seam = document.createElement('div');
    seam.className = 'v2-page-band ' + ((!footerText && !headerText) ? 'v2-page-break-line' : 'v2-page-seam');
    const foot = document.createElement('div');
    foot.className = 'v2-page-seam-foot';
    foot.style.height = footAreaPx + 'px';
    if (footerText) {
      const footer = document.createElement('div');
      footer.className = 'v2-page-band-footer';
      Dom.setMarkup(footer, clippedZone(PageLayout.resolvePageNumberBadges(footerText, pageEnding, totalPages)));
      footer.style.paddingTop = (word ? WordLayout.footerOffsetPx(word) : 0) + 'px';
      footer.style.maxHeight = footAreaPx + 'px';
      foot.appendChild(footer);
    }
    const divider = document.createElement('div');
    divider.className = 'v2-page-seam-divider';
    if (!footerText && !headerText) {
      const label = document.createElement('span'); label.className = 'v2-page-break-label'; label.textContent = SlidesEntry.seamLabel(pageStarting);
      divider.appendChild(label);
    }
    const head = document.createElement('div');
    head.className = 'v2-page-seam-head';
    head.style.height = headAreaPx + 'px';
    if (headerText) {
      const h = document.createElement('div');
      h.className = 'v2-page-band-header';
      Dom.setMarkup(h, clippedZone(PageLayout.resolvePageNumberBadges(headerText, pageStarting, totalPages)));
      h.style.paddingTop = (word ? word.headerTopPx : topMarginPx / 2) + 'px';
      h.style.maxHeight = headAreaPx + 'px';
      head.appendChild(h);
    }
    seam.appendChild(foot); seam.appendChild(divider); seam.appendChild(head);
    return { seam, divider };
  }
  async function resolvePaginationZones(headerFooterData, tableId, record, acceptedOptions) {
    // Les quatre fragments d'en-tête et de pied, résolus : leurs #Variable relisent des tables, d'où une résolution par rendu et non à chaque mise en
    // page (renderPaginationPreview se refait quand une image finit de charger, cf. watchGeometry).
    //
    // Sans en-tête ni pied configuré, les quatre restent null : la Lecture montre quand même chaque frontière de page, comme l'éditeur avec son
    // repère « Page N » ; le document garde ses gouttières, mais pas d'espaceur de bord (rien à y afficher : une bande blanche vide flotterait
    // au-dessus et en dessous de la feuille).
    const hfEnabled = !!(headerFooterData && headerFooterData.enabled);
    const differentFirstPage = hfEnabled && !!headerFooterData.differentFirstPage;
    const headerDefault = hfEnabled ? await resolveHeaderFooterZone(headerFooterData.header && headerFooterData.header.default, tableId, record, acceptedOptions) : null;
    const headerFirst = differentFirstPage ? await resolveHeaderFooterZone(headerFooterData.header && headerFooterData.header.first, tableId, record, acceptedOptions) : null;
    const footerDefault = hfEnabled ? await resolveHeaderFooterZone(headerFooterData.footer && headerFooterData.footer.default, tableId, record, acceptedOptions) : null;
    const footerFirst = differentFirstPage ? await resolveHeaderFooterZone(headerFooterData.footer && headerFooterData.footer.first, tableId, record, acceptedOptions) : null;
    return { differentFirstPage, headerDefault, headerFirst, footerDefault, footerFirst };
  }
  // Le sélecteur de la feuille de lecture dont `wrapper` est le contenu : `#reader-container .reader-content`, et pour une section d'un macro-modèle aux sens
  // mêlés (plusieurs `.reader-content` frères, cf. splitIntoSections) celle de rang `data-pp-sheet`, que les règles de marge et de rognage posées par la
  // pagination ne doivent pas étendre aux autres sections.
  function sheetSelector(wrapper) {
    const rank = wrapper.getAttribute('data-pp-sheet');
    return '#reader-container .reader-content' + (rank === null ? '' : '[data-pp-sheet="' + rank + '"]');
  }
  // La même feuille, pour la règle de son plancher : le même élément, le même poids dans la cascade, écrit sans combinateur d'ancêtre (EditorCore.reserveRule : de
  // `#reader-container .reader-content { … }`, Firefox retient l'id et refait le style de toute la Lecture à chaque feuille posée).
  function sheetItself(wrapper) {
    const rank = wrapper.getAttribute('data-pp-sheet');
    return '.reader-content' + (rank === null ? '' : '[data-pp-sheet="' + rank + '"]') + ':is(#reader-container *)';
  }
  function zoneForPage(zones, kind, n) {
    // La variante d'en-tête ou de pied de la page `n` (`kind` : 'header' ou 'footer') : celle de la première page quand elle a la sienne.
    return (n === 1 && zones.differentFirstPage) ? zones[kind + 'First'] : zones[kind + 'Default'];
  }
  function paginationGeometry(zones) {
    // Bandes et hauteur utile d'une page : une bande n'est réservée que si une de ses variantes a du contenu. Les marges du modèle, lues à chaud
    // (js/page-layout.js) : le padding de `.reader-content` en Aperçu A4 (css/editor-v2.css) en prend les valeurs.
    const { hasZoneContent, HEADER_FOOTER_BAND_PX } = PageLayout;
    // Un document « comme Word » (js/word-layout.js) : l'en-tête et le pied dans la marge, la bande n'est que ce qui en dépasse ; mêmes mesures que l'éditeur.
    const word = WordLayout.bands({ enabled: true, differentFirstPage: !!zones.differentFirstPage, header: { default: zones.headerDefault, first: zones.headerFirst }, footer: { default: zones.footerDefault, first: zones.footerFirst } });
    const topBandPx = word ? word.topExtraPx : ((hasZoneContent(zones.headerDefault) || hasZoneContent(zones.headerFirst)) ? HEADER_FOOTER_BAND_PX : 0);
    const bottomBandPx = word ? word.bottomExtraPx : ((hasZoneContent(zones.footerDefault) || hasZoneContent(zones.footerFirst)) ? HEADER_FOOTER_BAND_PX : 0);
    const mPx = PageLayout.getMarginsPx();
    const pageContentHeightPx = Math.max(50, PageLayout.getPageSizePx().height - mPx.top - mPx.bottom - topBandPx - bottomBandPx);
    // La première page a ses propres bandes quand elle a son propre en-tête et son propre pied (« comme Word », js/word-layout.js:bands) : même calcul que l'éditeur (js/header-footer-preview.js:currentPageGeometry).
    const firstTopBandPx = word ? word.first.topExtraPx : topBandPx;
    const firstBottomBandPx = word ? word.first.bottomExtraPx : bottomBandPx;
    const firstPageContentHeightPx = Math.max(50, PageLayout.getPageSizePx().height - mPx.top - mPx.bottom - firstTopBandPx - firstBottomBandPx);
    return { topBandPx, bottomBandPx, firstTopBandPx, firstBottomBandPx, mPx, pageContentHeightPx, firstPageContentHeightPx, word };
  }
  function edgeSpacer(side, zoneHtml, page, totalPages) {
    const el = document.createElement('div');
    el.className = 'v2-page-edge-spacer v2-page-edge-' + side;
    Dom.setMarkup(el, zoneHtml ? clippedZone(PageLayout.resolvePageNumberBadges(zoneHtml, page, totalPages)) : '');
    return el;
  }
  function addEdgeSpacers(container, wrapper, zones, geometry, pageNumbers) {
    // Les bandes du PDF, sur la première et la dernière page : un espaceur par bande réservée, vide quand la variante de cette page n'a rien (page 1
    // sans en-tête alors que les autres en ont un). Collés à la feuille, dont ils prolongent la page : le haut de la page est le haut de l'espaceur,
    // le contenu de l'en-tête à la moitié de la marge du haut comme dans le PDF ; le pied recouvre la marge du bas de la feuille et commence juste
    // sous le texte, là où le PDF le peint. `pageNumbers` : le rang de la première et de la dernière page de cette feuille de lecture, et le total des
    // pages du document (`{ first, last, total }` : 1 et le total pour un document ordinaire, ceux de la section dans un macro-modèle aux sens mêlés).
    // Le pied suit son `wrapper` (il n'est plus forcément le dernier enfant du conteneur), et prend la largeur de feuille de sa section.
    const { mPx } = geometry;
    // La bande et la zone de la page qui ouvre cette feuille (le haut) et de celle qui la ferme (le bas) : celles de la première page quand c'est elle.
    const topBandPx = pageNumbers.first === 1 ? geometry.firstTopBandPx : geometry.topBandPx;
    const bottomBandPx = pageNumbers.last === 1 ? geometry.firstBottomBandPx : geometry.bottomBandPx;
    const topWord = geometry.word ? WordLayout.bandOfPage(geometry.word, pageNumbers.first) : null;
    const bottomWord = geometry.word ? WordLayout.bandOfPage(geometry.word, pageNumbers.last) : null;
    const sectionWidth = wrapper.style.getPropertyValue('--pp-page-width');
    let edgeTopEl = null; let edgeBottomEl = null;
    if (topWord ? topWord.headerHeightPx > 0 : topBandPx) {
      edgeTopEl = edgeSpacer('top', zoneForPage(zones, 'header', pageNumbers.first), pageNumbers.first, pageNumbers.total);
      // « Comme Word » : le contenu de l'en-tête commence à sa distance du bord de la feuille ; la boîte, qui peut tenir dans la marge, ne pèse que de la bande.
      const boxPx = topWord ? topWord.headerTopPx + topWord.headerHeightPx : topBandPx;
      edgeTopEl.style.height = boxPx + 'px';
      if (topWord) edgeTopEl.style.marginBottom = (topBandPx - boxPx) + 'px';
      edgeTopEl.style.paddingTop = (topWord ? topWord.headerTopPx : mPx.top / 2) + 'px';
      if (sectionWidth) edgeTopEl.style.setProperty('--pp-page-width', sectionWidth);
      container.insertBefore(edgeTopEl, wrapper);
    }
    if (bottomWord ? bottomWord.footerHeightPx > 0 : bottomBandPx) {
      edgeBottomEl = edgeSpacer('bottom', zoneForPage(zones, 'footer', pageNumbers.last), pageNumbers.last, pageNumbers.total);
      edgeBottomEl.style.height = (bottomBandPx + mPx.bottom) + 'px';
      if (bottomWord) edgeBottomEl.style.paddingTop = WordLayout.footerOffsetPx(bottomWord) + 'px';
      edgeBottomEl.style.marginTop = (-mPx.bottom) + 'px';
      if (sectionWidth) edgeBottomEl.style.setProperty('--pp-page-width', sectionWidth);
      container.insertBefore(edgeBottomEl, wrapper.nextSibling);
    }
    return { edgeTopEl, edgeBottomEl };
  }
  // « En bas de la page » (js/bottom-anchor.js) : de combien la suite de blocs calés `anchor` ({ first, last }) descend pour que son bas soit celui du corps de la page (pixels de mise en page, lu sur le DOM déjà
  // mis en page, les réserves d'avant posées). Le décalage est VISUEL (`transform`, posé par layoutSeams une fois toutes les coupures placées) : il n'ajoute rien à la hauteur de la page, que la réserve de la
  // coupure garde exacte, et traverse le vide du bas de la page. `endEl` est le dernier bloc de la page : un repère de saut de page qui la finit descend avec la suite, au lieu de la recouvrir.
  function anchorShiftOf(pass, anchor, endEl, page) {
    const bottomRel = (anchor.last.getBoundingClientRect().bottom - pass.wrapperRect.top) / pass.zoom;
    return { first: anchor.first, end: endEl || anchor.last, px: Math.max(0, pass.bodyTopRel + pass.capacityOfPage(page) - bottomRel) };
  }
  function anchorShiftRules(pass) {
    const rules = [];
    pass.anchorShifts.forEach((shift) => {
      const lo = pass.wrapperChildren.indexOf(shift.first) + 1;
      const hi = pass.wrapperChildren.indexOf(shift.end) + 1;
      if (lo > 0 && hi >= lo && shift.px > 0.01) rules.push(pass.sheetSel + ' > *:nth-child(n+' + lo + '):nth-child(-n+' + hi + ') { transform: translateY(' + Math.round(shift.px * 100) / 100 + 'px); }');
    });
    return rules;
  }
  // « En bas de la page » DANS une colonne d'une zone à deux colonnes (BottomAnchor.columnShifts) : les blocs calés d'une colonne descendent par un `transform` VISUEL, posé comme celui des blocs de premier
  // niveau, une fois les coupures de la zone placées. Une zone déjà calée en entier ne se double pas. Rend les règles.
  function columnAnchorRules(pass) {
    const rules = [];
    const { wrapperChildren, wrapperRect, zoom, geometry } = pass;
    const topRel = el => (el.getBoundingClientRect().top - wrapperRect.top) / zoom;
    const bottomRel = el => (el.getBoundingClientRect().bottom - wrapperRect.top) / zoom;
    const wrapperTopLayout = pass.toLayoutY(wrapperRect.top);
    const bodies = pass.pages.map(page => page.bodyTop - wrapperTopLayout);
    const pageOf = (rel) => { let found = 0; bodies.forEach((top, index) => { if (top <= rel + 1) found = index; }); return found; };
    wrapperChildren.forEach((zone, zoneIndex) => {
      if (!zone.classList || !zone.classList.contains('two-columns-zone') || BottomAnchor.isAnchoredElement(zone)) return;
      const columns = ZonePageCut.columnsOf(zone);
      if (!columns) return;
      let below = null;
      for (let next = zone.nextElementSibling; next; next = next.nextElementSibling) { if (next.getBoundingClientRect().height > 0) { below = next; break; } }
      BottomAnchor.columnShifts({ columns, below, topRel, bottomRel, pageOf, bodyBottomOf: page => bodies[page] + pass.capacityOfPage(page) }).forEach((shift) => {
        rules.push(pass.sheetSel + ' > *:nth-child(' + (zoneIndex + 1) + ') > .two-columns-column:nth-child(' + (shift.column + 1) + ') > *:nth-child(n+' + shift.lo + '):nth-child(-n+' + shift.hi + ') { transform: translateY(' + shift.px + 'px); }');
      });
    });
    return rules;
  }
  function placeSeam(pass, offset, i) {
    // Pose la couture qui sépare la page `i + 1` de la suivante : sa bande, la réserve sous le dernier bloc de la page qui finit, et la page qui
    // commence. `pass` porte les mesures de la pagination et son état courant (haut du corps de page, règles de marge, rognages, pages).
    const { zones, geometry, totalPages, wrapperChildren, wrapperRect, wrapperLeft, wrapperWidth, zoom, toLayoutY, overlay, steps, marginRules, tableStrips, pages, headAreaPx, sheetSel } = pass;
    const footAreaPx = pass.footAreaOf(i);
    const pageContentHeightPx = pass.capacityOfPage(i);
    // Les pages se numérotent de bout en bout : la première page de cette feuille de lecture est la `pageBase + 1`-ième du document.
    const pageEnding = pass.pageBase + i + 1; const pageStarting = pass.pageBase + i + 2;
    const footerText = zoneForPage(zones, 'footer', pageEnding);
    const headerText = zoneForPage(zones, 'header', pageStarting);
    const { seam, divider } = buildSeam({ footerText, headerText, pageEnding, pageStarting, totalPages, footAreaPx, headAreaPx, topMarginPx: geometry.mPx.top, word: pass.footBandOf(i) });
    overlay.appendChild(seam);
    seam.style.left = wrapperLeft + 'px';
    seam.style.width = wrapperWidth + 'px';
    const seamHeight = seam.getBoundingClientRect().height / zoom;
    const el = wrapperChildren[offset.afterIndex];
    // Bas du contenu de la page qui finit, lu après les réserves déjà posées : la frontière suivante doit voir leur effet avant de mesurer sa
    // propre position. getBoundingClientRect() ne compte jamais la marge propre de l'élément (margin-bottom pousse le frère suivant, pas sa propre
    // boîte) : `remaining` se rajoute à la main pour retrouver la vraie frontière. Coupure entre deux lignes d'un tableau (même principe que
    // l'éditeur, js/header-footer-preview.js) : le bas de la page qui finit est celui de la ligne qui précède celle qui ouvre la page, non celui du
    // tableau entier.
    const tableRows = offset.rowIndex != null ? (TablePageCut.rowsOf(el) || []) : [];
    const rowAbove = tableRows[offset.rowIndex - 1] || null;
    const rowOpening = rowAbove ? tableRows[offset.rowIndex] : null;
    // Coupure entre deux éléments d'une liste (offset.itemIndex, TablePageCut.measureList) : même principe, le bas de la page qui finit est celui de l'élément qui précède celui qui ouvre la page.
    const listItems = offset.itemIndex != null ? (TablePageCut.listItemsOf(el) || []) : [];
    const itemAbove = listItems[offset.itemIndex - 1] || null;
    const itemOpening = itemAbove ? listItems[offset.itemIndex] : null;
    // Coupure dans une zone à deux colonnes (offset.zone, js/zone-page-cut.js) : le bas de la page qui finit est le plus bas des derniers blocs que les
    // deux colonnes y gardent, et c'est le bloc qui ouvre la page suivante, dans chaque colonne qui continue, qui descend sous la couture.
    const zoneCut = offset.zone && el ? ZonePageCut.place(offset.zone, el, offset.zone.blocks, {
      rootTop: wrapperRect.top, zoom, bodyTopRel: pass.bodyTopRel, pageContentHeightPx, seamHeight, selector: sheetSel + ' > *:nth-child(' + (offset.afterIndex + 1) + ')',
    }) : null;
    // Coupure entre deux lignes d'un paragraphe (offset.lineCut, js/line-cut.js) : l'espaceur se pose à la fin de la ligne qui finit la page (le Range suit le texte quand un espaceur d'avant le coupe), sans
    // hauteur d'abord : son haut est le bas de cette ligne, les réserves d'avant comprises.
    let lineSpacer = null;
    if (offset.lineCut && el) {
      lineSpacer = LineCut.spacerElement();
      offset.lineCut.range.insertNode(lineSpacer);
      lineSpacer.style.display = 'block';
      lineSpacer.style.height = '0px';
    }
    // Coupure dans une ligne de tableau, entre deux lignes de texte (offset.rowCut, js/row-cut.js) : un espaceur par case qui continue, posé à la fin de sa dernière ligne qui reste (comme celui d'un paragraphe),
    // montré sans hauteur d'abord ; le bas de la page qui finit est le plus bas de leur texte et de celui des cases qui y finissent.
    let rowSeam = null;
    if (offset.rowCut && el) {
      const row = (TablePageCut.rowsOf(el) || [])[offset.rowCut.rowIndex];
      const entries = offset.rowCut.cells.map((entry) => {
        const spacerEl = LineCut.spacerElement();
        entry.range.insertNode(spacerEl);
        return { cell: entry.cell, el: spacerEl };
      });
      rowSeam = row ? RowCut.openSeam(row, entries, offset.rowCut.finishing, zoom) : null;
    }
    const afterBottomScreen = zoneCut ? zoneCut.afterBottomScreen : (rowSeam ? rowSeam.bottomScreen : lineSpacer ? lineSpacer.getBoundingClientRect().top : (rowAbove ? rowAbove.getBoundingClientRect().bottom : (itemAbove ? TablePageCut.itemBottom(itemAbove) : (el ? el.getBoundingClientRect().bottom : wrapperRect.top + offset.top * zoom))));
    const afterBottomRel = (afterBottomScreen - wrapperRect.top) / zoom;
    const remaining = Math.max(PageLayout.isWordLayout() ? -LineCut.MAX_OVERSHOOT_PX : 0, pageContentHeightPx - (afterBottomRel - pass.bodyTopRel));
    if (offset.anchor) pass.anchorShifts.push(anchorShiftOf(pass, offset.anchor, el, i));
    if (zoneCut) {
      zoneCut.rules.forEach(rule => { marginRules.push(rule); steps.add(rule); });
    } else if (rowSeam) {
      // La ligne coupée : chaque espaceur descend le texte qui le suit sous la couture (haut de la page suivante, sous les lignes de titres reprises, avec le remplissage du haut de sa case) ; la ligne est rognée entre
      // le bas de ce qu'elle porte sur la page qui finit et le haut de ce qu'elle porte sur la suivante, et les traits de ses cases se redessinent des deux côtés (RowCut.addCaps).
      const nextBodyTopRel = afterBottomRel + remaining + seamHeight;
      const titleRows = TablePageCut.titleRowsOf(TablePageCut.rowsOf(el) || [], offset.rowCut.rowIndex);
      const titlePx = titleRows ? TablePageCut.titleHeightPx(titleRows, zoom) : 0;
      RowCut.setSpacerHeights(rowSeam.spacers, wrapperRect.top, zoom, nextBodyTopRel, titlePx);
      if (!tableStrips.has(offset.afterIndex)) tableStrips.set(offset.afterIndex, []);
      tableStrips.get(offset.afterIndex).push({ top: (afterBottomScreen - el.getBoundingClientRect().top) / zoom, bottom: nextBodyTopRel + titlePx - (el.getBoundingClientRect().top - wrapperRect.top) / zoom });
      RowCut.addCaps(seam, rowSeam.cells, wrapperRect.left, zoom, width => -remaining - width, titleRows ? null : width => seamHeight - width);
      if (titleRows) {
        const tableRect = el.getBoundingClientRect();
        const copy = TablePageCut.titleCopy(el, titleRows);
        copy.style.left = ((tableRect.left - wrapperRect.left) / zoom) + 'px';
        copy.style.top = seamHeight + 'px';
        copy.style.width = (tableRect.width / zoom) + 'px';
        copy.style.height = titlePx + 'px';
        seam.appendChild(copy);
      }
    } else if (rowOpening) {
      // La ligne qui ouvre la page descend de la réserve de la page qui finit, puis de la couture (rembourrage haut de ses cases) ; le tableau est
      // rogné sur cette hauteur (TablePageCut.clipRule, plus bas) : la réserve et les marges de la couture, transparentes, ne montrent ni le fond
      // ni les traits verticaux des cases. Le trait du haut de la ligne, rogné avec le reste, est redessiné au bord bas de la bande
      // (css/editor-v2.css).
      // Les lignes de titres du tableau reviennent en haut de la page qui s'ouvre (TablePageCut.titleRowsOf, comme l'éditeur, le PDF et Word) : la ligne descend d'autant, la copie est posée sous la bande
      // et le rognage la couvre aussi ; elle dessine elle-même le trait du haut de la ligne.
      const titleRows = TablePageCut.titleRowsOf(tableRows, offset.rowIndex);
      const titlePx = titleRows ? TablePageCut.titleHeightPx(titleRows, zoom) : 0;
      const restingPad = TablePageCut.restingPadTop(rowOpening);
      marginRules.push(TablePageCut.padRule(sheetSel + ' > *:nth-child(' + (offset.afterIndex + 1) + ')', offset.rowIndex, restingPad + seamHeight + remaining + titlePx, TablePageCut.fixedHeightPx(rowOpening), seamHeight + remaining + titlePx));
      const stripTop = (afterBottomScreen - el.getBoundingClientRect().top) / zoom;
      if (!tableStrips.has(offset.afterIndex)) tableStrips.set(offset.afterIndex, []);
      tableStrips.get(offset.afterIndex).push({ top: stripTop + 1, bottom: stripTop + remaining + seamHeight + titlePx });
      const tableRect = el.getBoundingClientRect();
      if (titleRows) {
        const copy = TablePageCut.titleCopy(el, titleRows);
        copy.style.left = ((tableRect.left - wrapperRect.left) / zoom) + 'px';
        copy.style.top = seamHeight + 'px';
        copy.style.width = (tableRect.width / zoom) + 'px';
        copy.style.height = titlePx + 'px';
        seam.appendChild(copy);
      } else {
        const cap = document.createElement('div');
        cap.className = 'v2-page-seam-cap';
        cap.style.left = ((tableRect.left - wrapperRect.left) / zoom) + 'px';
        cap.style.width = (tableRect.width / zoom) + 'px';
        seam.appendChild(cap);
      }
    } else if (itemOpening) {
      // L'élément qui ouvre la page descend de la réserve de la page qui finit, puis de la couture (sa marge haute) : la liste est le bloc des deux pages, rien d'autre ne bouge.
      marginRules.push(TablePageCut.listPadRule(sheetSel + ' > *:nth-child(' + (offset.afterIndex + 1) + ')', el, itemOpening, seamHeight + remaining));
    } else if (lineSpacer) {
      // Les lignes d'après descendent de la place qui reste sous la page puis de la couture : l'espaceur a cette hauteur (un flottant de toute la largeur, sous la ligne qui précède).
      lineSpacer.style.height = (seamHeight + remaining) + 'px';
    } else if (el) {
      // Sélecteur préfixé de #reader-container : `#reader-container p { margin: 0 }` (css/editor-v2.css) est plus spécifique qu'un simple
      // `.reader-content > *:nth-child(N)` et écraserait la réserve dès que le dernier bloc d'une page est un paragraphe : la gouttière
      // recouvrirait alors une ligne de texte. Les sauts de page forcés, seuls à poser cette règle jusque-là, ont pour bloc un <div
      // class="page-break-marker">, jamais un <p>.
      // Posée tout de suite, puis vérifiée et corrigée sur le bloc qui ouvre la page suivante (EditorCore.fitReserve, comme l'éditeur) ; une réserve qui tient va dans
      // `pass.reserves`, que watchGeometry relit.
      const ruleFor = px => EditorCore.reserveRule(sheetSel, el, offset.afterIndex + 1, px);
      const sheet = steps.add(ruleFor(seamHeight + remaining));
      const next = EditorCore.nextInFlow(el);
      const bodyTopRel = afterBottomRel + remaining + seamHeight;
      if (next && EditorCore.fitReserve(sheet, ruleFor, seamHeight + remaining, () => (next.getBoundingClientRect().top - wrapperRect.top) / zoom, bodyTopRel)) pass.reserves.push({ next, bodyTopRel });
      marginRules.push(sheet.textContent);
    }
    // Posée tout de suite : la frontière suivante doit voir l'effet des marges déjà posées avant de mesurer sa propre position.
    if (rowOpening || itemOpening) steps.add(marginRules[marginRules.length - 1]);
    const seamTop = toLayoutY(afterBottomScreen) + remaining;
    seam.style.top = seamTop + 'px';
    pass.bodyTopRel = afterBottomRel + remaining + seamHeight;
    // `bottom` : où finit la page qui s'arrête à cette couture (le bas de son pied), avant la gouttière.
    pages[pages.length - 1].bottom = seamTop + footAreaPx;
    pages.push({ top: seamTop + footAreaPx + divider.getBoundingClientRect().height / zoom, bodyTop: seamTop + seamHeight });
  }
  // MESURE TEMPORAIRE, avec le suivi du lag (js/perf-trace.js : à retirer avec lui) - 20/11 : un diaporama de 79 diapositives met 27 s à se mettre en page sous Firefox (1 à 2 s sous Chromium), en cinq suites de
  // coupures de 2 à 3 s chacune, entre lesquelles la page attend encore 1 s. `paginationTrace` n'existe que le temps d'une mise en page du rendu d'impression et du diaporama (renderInto) : chaque suite y laisse
  // une ligne du rapport (combien de coupures, combien tenues, où elle s'est arrêtée, ce qu'ont coûté les lectures avant et après chaque écriture de feuille).
  let paginationTrace = null;
  const TRACED_BATCHES_MAX = 8;
  const traceMark = (label) => { if (typeof PerfTrace !== 'undefined') PerfTrace.mark(label); };
  // LES RÉSERVES D'UNE MISE EN PAGE DU RENDU D'IMPRESSION ET DU DIAPORAMA SE MESURENT EN LIGNE (20/11, rapport du 20/11 13:50 sous Firefox 153, 79 diapositives) : poser, réécrire ou retirer une feuille de style dans l'arbre
  // ombre de l'impression fait refaire à Firefox le style et la mise en page de TOUT l'arbre (1,5 s à chaque lecture qui suit, 100 000 nœuds) ; une marge posée sur le style du bloc, un attribut, un bloc
  // ajouté coûtent 2 ms. Chaque suite de coupures posait pourtant trois feuilles (la prévue, la relue, la rognée) et lisait après deux d'entre elles : 3 s par suite, cinq suites, 25 s. La marge se pose donc sur
  // le style du bloc (`margin-bottom`, le même nombre de pixels : un style en ligne l'emporte sur toute règle, comme la règle de réserve, que sa forme fait gagner), pour la seule durée de la mise en page ;
  // layoutSeams les retire toutes et écrit la feuille des règles d'un coup, une seule fois. Un bloc qui a déjà une marge en ligne reste à la feuille (la règle ne l'aurait pas emporté, la suite le saurait au
  // contrôle d'après). Un contrôle de renderInto relit ensuite les réserves tenues (reservesHold) : si l'une manque, la mise en page se refait à la feuille, comme avant.
  let paginationInline = false;
  let inlineMargins = true;
  // Pour les essais : rend la mise en page des coutures à la feuille (false) ou en ligne (true) ; rend l'état d'avant.
  function useInlineMargins(on) { const before = inlineMargins; if (on !== undefined) inlineMargins = !!on; return before; }
  function createInlineMargins() {
    const originals = new Map();
    const restore = (el) => {
      const was = originals.get(el);
      if (!was) return;
      originals.delete(el);
      el.style.marginBottom = was.margin;
      if (!was.hadStyle && !el.getAttribute('style')) el.removeAttribute('style');
    };
    return {
      accepts: el => !!el.style && (originals.has(el) || !el.style.marginBottom),
      set(el, px) {
        if (!originals.has(el)) originals.set(el, { hadStyle: el.hasAttribute('style'), margin: el.style.marginBottom });
        el.style.marginBottom = px + 'px';
      },
      unset: restore,
      restoreAll() { Array.from(originals.keys()).forEach(restore); },
    };
  }
  function placeSimpleSeamsAtOnce(pass, offsets, start) {
    // Les coutures d'une suite de coupures simples (ni entre deux lignes d'un tableau, ni dans une zone à deux colonnes) qui commence à la coupure `start`, posées d'un coup, chaque
    // coupure vérifiée, la première qui n'est pas au rendez-vous et toutes celles d'après laissées à placeSeam (carte du 21/10, « Accélérer ») : même calcul que l'éditeur
    // (js/header-footer-preview.js:placeSimpleSeamsAtOnce ; EditorCore.placeReservesAtOnce le dit en entier). Rend le nombre de coupures posées : 0 pour une suite d'une seule coupure
    // (placeSeam la pose, la suite d'après sera tentée) ou quand aucune n'a tenu (`pass.atOnce` tombe : plus aucun lot dans ce calcul ; il tombe aussi quand le moteur n'arrondit
    // comme aucun de ceux que le calcul connaît, deux suites de rang). Les coupures déjà posées avant `start` (une coupure dans un tableau ou une zone, posée une à une) sont dans le
    // document : la lecture les voit.
    const { zones, geometry, totalPages, wrapperChildren, wrapperRect, wrapperLeft, wrapperWidth, zoom, toLayoutY, overlay, steps, marginRules, pages, headAreaPx, sheetSel } = pass;
    let count = 0;
    while (start + count < offsets.length && offsets[start + count].rowIndex == null && offsets[start + count].itemIndex == null && !offsets[start + count].lineCut && !offsets[start + count].rowCut && !offsets[start + count].zone && !offsets[start + count].anchor && wrapperChildren[offsets[start + count].afterIndex]) count++;
    if (count < 2) return 0;
    const built = [];
    for (let i = 0; i < count; i++) {
      const pageEnding = pass.pageBase + start + i + 1; const pageStarting = pass.pageBase + start + i + 2;
      const { seam, divider } = buildSeam({
        footerText: zoneForPage(zones, 'footer', pageEnding), headerText: zoneForPage(zones, 'header', pageStarting), pageEnding, pageStarting, totalPages, footAreaPx: pass.footAreaOf(start + i), headAreaPx,
        topMarginPx: geometry.mPx.top, word: pass.footBandOf(start + i),
      });
      overlay.appendChild(seam);
      seam.style.left = wrapperLeft + 'px';
      seam.style.width = wrapperWidth + 'px';
      built.push({ seam, divider });
    }
    // Le bloc qui ouvre la page d'après chaque coupure se cherche une fois (EditorCore.nextInFlow relit le style calculé de ses frères).
    const cuts = built.map(({ seam, divider }, i) => {
      const el = wrapperChildren[offsets[start + i].afterIndex];
      return { el, next: EditorCore.nextInFlow(el), nth: offsets[start + i].afterIndex + 1, seamHeight: seam.getBoundingClientRect().height / zoom, dividerHeight: divider.getBoundingClientRect().height / zoom };
    });
    const ruleOf = (i, margin) => EditorCore.reserveRule(sheetSel, cuts[i].el, cuts[i].nth, margin);
    let sheet = null;
    const trace = paginationTrace;
    const inline = pass.inline && cuts.every(cut => pass.inline.accepts(cut.el)) ? pass.inline : null;
    const reads = [0, 0, 0, 0];   // ms de lecture avant la première écriture, après la première, après la deuxième, après les suivantes
    let writes = 0; let writeMs = 0;
    const startedAt = trace ? performance.now() : 0;
    const read = (i, top) => {
      const from = trace ? performance.now() : 0;
      const el = top ? cuts[i].next : cuts[i].el;
      const value = el ? el.getBoundingClientRect()[top ? 'top' : 'bottom'] : null;
      if (trace) reads[Math.min(writes, 3)] += performance.now() - from;
      return value;
    };
    const { steps: placed, missed, held, exact, rounding } = EditorCore.placeReservesAtOnce(count, {
      zoom, rootTop: wrapperRect.top, bodyTopRel: pass.bodyTopRel, capacityOf: i => pass.capacityOfPage(start + i), seamHeightOf: i => cuts[i].seamHeight, minRemaining: PageLayout.isWordLayout() ? -LineCut.MAX_OVERSHOOT_PX : 0,
    }, {
      bottom: i => read(i, false),
      nextTop: i => read(i, true),
      write(margins) {
        const from = trace ? performance.now() : 0;
        if (inline) {
          // Les marges de la suite, sur le style de leurs blocs : une coupure qui n'est plus dans la liste (la suite rognée) retrouve le style qu'elle avait.
          cuts.forEach((cut, i) => { if (i < margins.length) inline.set(cut.el, margins[i]); else inline.unset(cut.el); });
        } else {
          const text = margins.map((margin, i) => ruleOf(i, margin)).join('\n');
          if (sheet) sheet.textContent = text; else sheet = steps.add(text);
        }
        writes++;
        if (trace) writeMs += performance.now() - from;
      },
    });
    if (trace) {
      trace.batches++;
      if (inline) trace.inlineBatches++;
      if (trace.batches <= TRACED_BATCHES_MAX) {
        traceMark('pagination : suite de ' + count + ' coupures dès la ' + (start + 1) + 'e, ' + placed.length + ' posées (tenues ' + held + ', exactes ' + exact + ', arrondi ' + rounding + (missed ? ', NON RECONNU' : '') + ') ; '
          + writes + ' écriture(s) ' + (inline ? 'en ligne' : 'de feuille') + ' ' + Math.round(writeMs) + ' ms ; lectures avant/après 1/2/3+ : ' + reads.map(ms => Math.round(ms)).join('/') + ' ms ; suite entière ' + Math.round(performance.now() - startedAt) + ' ms');
      }
    }
    built.slice(placed.length).forEach(({ seam }) => seam.remove());
    // Les hauteurs de toutes les coutures se lisent AVANT d'écrire la première : `toLayoutY` lit `clientTop` et `scrollTop` du conteneur, ce qui demande la mise en page, et chaque `seam.style.top`
    // écrit la rendait de nouveau à refaire - une mise en page par coupure (77 pour une présentation de 79 diapositives : 0,6 ms chacune sous Chromium, mais Firefox refait le calcul de tout
    // l'arbre à chaque fois). Les écritures ne touchent que des coutures en position absolue : les lectures rendent les mêmes nombres.
    const seamTops = placed.map(step => toLayoutY(step.afterBottomScreen) + step.remaining);
    placed.forEach((step, i) => {
      const seamTop = seamTops[i];
      if (cuts[i].next) pass.reserves.push({ next: cuts[i].next, bodyTopRel: step.bodyTopRel });
      marginRules.push(ruleOf(i, step.margin));
      built[i].seam.style.top = seamTop + 'px';
      const footAreaPx = pass.footAreaOf(start + i);
      pages[pages.length - 1].bottom = seamTop + footAreaPx;
      pages.push({ top: seamTop + footAreaPx + cuts[i].dividerHeight, bodyTop: seamTop + cuts[i].seamHeight });
    });
    if (placed.length > 0) pass.bodyTopRel = placed[placed.length - 1].bodyTopRel;
    if (missed) pass.atOnceMisses = (pass.atOnceMisses || 0) + 1;
    if (placed.length === 0 || pass.atOnceMisses >= 2) pass.atOnce = false;
    return placed.length;
  }
  function layoutSeams(ctx) {
    // Les coutures de toutes les frontières de page et les règles de marge qui réservent leur place. Rend les mesures dont la suite a besoin.
    const { container, wrapper, geometry, offsets, edges } = ctx;
    const { mPx, topBandPx, bottomBandPx, firstBottomBandPx } = geometry;
    const overlay = document.createElement('div');
    overlay.className = 'v2-pagination-overlay';
    container.appendChild(overlay);
    // <style> en display:none, donc sans effet de mise en page propre, et dernier enfant de .reader-content : il ne décale aucun `nth-child` déjà
    // calculé.
    const styleEl = document.createElement('style');
    styleEl.className = 'v2-pagination-style';
    wrapper.appendChild(styleEl);
    const steps = EditorCore.createStepSheets(styleEl, 'v2-pagination-style');
    const marginRules = [];
    const zoom = EditorCore.layoutZoom(wrapper);
    // Positions lues sur les rectangles, jamais sur offsetTop/offsetLeft/offsetWidth (arrondis à l'entier : une page posée à 0,4 px près n'est plus
    // au même endroit que le PDF à quelques dixièmes de point). Les rectangles sont en pixels écran, déjà multipliés par le zoom d'ajustement ; la
    // bande, enfant du conteneur et zoomée comme la feuille, se place en pixels de mise en page depuis le coin du contenu défilant du conteneur.
    const containerRect = container.getBoundingClientRect();
    const toLayoutX = x => (x - containerRect.left - container.clientLeft + container.scrollLeft) / zoom;
    const toLayoutY = y => (y - containerRect.top - container.clientTop + container.scrollTop) / zoom;
    const wrapperRect = wrapper.getBoundingClientRect();
    const wrapperLeft = toLayoutX(wrapperRect.left);
    const wrapperWidth = wrapperRect.width / zoom;
    // Feuilles entières, même modèle que l'aperçu de l'éditeur (js/header-footer-preview.js:renderPaginationOverlay) : chaque page a sa hauteur
    // réelle. Une bande est créée pour chaque frontière de page (repère « Page N » quand il n'y a ni en-tête ni pied) ; elle rejoue le bas de la page
    // qui finit, la gouttière, le haut de la page qui commence. L'espace qu'elle occupe est réellement réservé par un margin-bottom sur le dernier
    // bloc de la page, avec, en plus, la place qui reste sous ce bloc jusqu'au bas du corps de la page (`remaining`, lu sur le DOM déjà mis en page :
    // la page vaut alors exactement la hauteur utile). Sans cette réserve, la gouttière recouvrirait les dernières lignes de la page qui finit.
    const footAreaPx = mPx.bottom + bottomBandPx;
    const headAreaPx = mPx.top + topBandPx;
    const firstFootAreaPx = mPx.bottom + firstBottomBandPx;
    const pageBase = ctx.pageBase || 0;
    const wrapperPaddingTop = parseFloat(getComputedStyle(wrapper).paddingTop) || 0;
    const pages = [{ top: toLayoutY((edges.edgeTopEl || wrapper).getBoundingClientRect().top), bodyTop: toLayoutY(wrapperRect.top) + wrapperPaddingTop }];
    // `bodyTopRel` : haut du corps de la page courante depuis le haut de `.reader-content`, en pixels de mise en page (la première page : sa marge du
    // haut). `tableStrips` : pour chaque tableau coupé entre deux lignes (rang de son bloc), les bandes de sa hauteur à rogner (cf.
    // TablePageCut.clipRule).
    const pass = {
      zones: ctx.zones, geometry, totalPages: ctx.totalPages, pageBase: ctx.pageBase || 0, sheetSel: sheetSelector(wrapper), wrapperChildren: ctx.wrapperChildren, wrapperRect, wrapperLeft, wrapperWidth, zoom,
      toLayoutY, overlay, steps, marginRules, tableStrips: new Map(), pages, footAreaPx, headAreaPx, bodyTopRel: wrapperPaddingTop, reserves: [], anchorShifts: [],
      // Ce qui change d'une page à l'autre quand la première a ses propres bandes : la place de son corps, le bas de son pied (la marge et la bande) et la bande du pied (le rang `k` part de 0 dans cette feuille).
      capacityOfPage: k => (pageBase + k === 0 ? geometry.firstPageContentHeightPx : geometry.pageContentHeightPx),
      footAreaOf: k => (pageBase + k === 0 ? firstFootAreaPx : footAreaPx),
      footBandOf: k => (geometry.word ? WordLayout.bandOfPage(geometry.word, pageBase + k + 1) : null),
      inline: paginationInline ? createInlineMargins() : null,
    };
    // Les coupures simples d'une suite d'un coup, chaque coupure dans un tableau ou une zone une à une, puis la suite simple d'après d'un coup : un long texte coupe un tableau toutes les
    // trois ou quatre pages, et la première coupure de ce genre renvoyait toutes les suivantes au calcul une à une (une mise en page par coupure), comme dans l'éditeur.
    pass.atOnce = true;
    try {
      for (let i = 0; i < offsets.length;) {
        const placed = pass.atOnce ? placeSimpleSeamsAtOnce(pass, offsets, i) : 0;
        if (placed > 0) { i += placed; continue; }
        const from = paginationTrace ? performance.now() : 0;
        placeSeam(pass, offsets[i], i);
        if (paginationTrace) { paginationTrace.singles++; paginationTrace.singleMs += performance.now() - from; }
        i++;
      }
    } catch (e) {
      if (pass.inline) pass.inline.restoreAll();
      throw e;
    }
    // La dernière page, jusqu'à sa hauteur réelle : la feuille ne descend jamais sous le haut du corps de cette page, plus la hauteur utile d'une
    // page, plus sa marge du bas (le plancher ne gêne pas un contenu plus long).
    marginRules.push(sheetItself(wrapper) + ' { min-height: ' + (pass.bodyTopRel + pass.capacityOfPage(offsets.length) + mPx.bottom) + 'px; }');
    // « En bas de la page » : la suite de la dernière page descend aussi (jusqu'au dernier bloc du texte), puis toutes les suites se décalent d'un coup, une fois les coupures placées.
    if (offsets.tailAnchor && ctx.wrapperChildren.length) pass.anchorShifts.push(anchorShiftOf(pass, offsets.tailAnchor, ctx.wrapperChildren[ctx.wrapperChildren.length - 1], offsets.length));
    anchorShiftRules(pass).forEach(rule => marginRules.push(rule));
    columnAnchorRules(pass).forEach(rule => marginRules.push(rule));
    pass.tableStrips.forEach((strips, index) => marginRules.push(TablePageCut.clipRule(pass.sheetSel + ' > *:nth-child(' + (index + 1) + ')', strips)));
    // Les marges posées en ligne le temps du calcul s'en vont, et la feuille des mêmes règles les remplace : une seule écriture de feuille, une seule relecture.
    if (pass.inline) pass.inline.restoreAll();
    styleEl.textContent = marginRules.join('\n');
    steps.clear();
    reservesOf.set(wrapper, pass.reserves);
    return { pages, zoom, toLayoutY, wrapperLeft, wrapperWidth };
  }
  function addBackdrop(container, wrapper, edges, sheet) {
    // Le fond de la feuille : une seule page blanche pour toute la pile, bandes d'en-tête et de pied comprises, derrière le corps (z-index -1 dans le
    // conteneur, qui est un contexte d'empilement). Le corps, les espaceurs de bord et la feuille elle-même sont transparents : une image « derrière
    // le texte » posée dans la bande de l'en-tête n'est ainsi pas cachée par le fond blanc de l'espaceur. C'est aussi là que se peignent les copies
    // de « Sur toutes les pages » (js/page-layer.js). Rend la couche de ces copies.
    const { toLayoutY, wrapperLeft, wrapperWidth, zoom } = sheet;
    const backdrop = document.createElement('div');
    backdrop.className = 'v2-reader-backdrop';
    const paper = document.createElement('div');
    paper.className = 'v2-reader-paper';
    const paperTopScreen = (edges.edgeTopEl || wrapper).getBoundingClientRect().top;
    const paperBottomScreen = (edges.edgeBottomEl || wrapper).getBoundingClientRect().bottom;
    paper.style.left = wrapperLeft + 'px';
    paper.style.width = wrapperWidth + 'px';
    paper.style.top = toLayoutY(paperTopScreen) + 'px';
    paper.style.height = ((paperBottomScreen - paperTopScreen) / zoom) + 'px';
    backdrop.appendChild(paper);
    // Les copies de « Sur toutes les pages » : la même couche que l'éditeur, posée sur la feuille (paintRepeatedCopies la remplit, une fois les
    // images décalées par slot).
    const layer = document.createElement('div');
    layer.className = 'v2-page-layer';
    layer.setAttribute('aria-hidden', 'true');
    backdrop.appendChild(layer);
    container.appendChild(backdrop);
    wrapper.classList.add('v2-paper-backed');
    return layer;
  }
  // Le numéro des pastilles de numéro de page posées dans le TEXTE (un en-tête ou un pied, eux, les résolvent page par page : addEdgeSpacers, layoutSeams) : celui de la page où elles tombent, lu sur
  // la mise en page qui vient d'être faite (le haut de chaque page, `sheet.pages`), dans le format de la pastille (« 3 », « Page 3 », « 3/12 »), comme l'aperçu paginé de l'éditeur. Sans cela, la Lecture
  // et l'impression écrivaient « # » (Word, lui, pose un vrai champ de page). Celle d'une présentation est déjà résolue (`data-slide-number`, js/slides-entry.js:resolveSlideNumbers). `pageBase` : le nombre
  // de pages qui précèdent cette feuille de lecture, `totalPages` celui du document.
  function resolveBodyPageNumbers(wrapper, sheet, pageBase, totalPages) {
    const badges = wrapper.querySelectorAll('.page-number-badge:not([data-slide-number])');
    if (!badges.length) return;
    badges.forEach((badge) => {
      const rect = badge.getBoundingClientRect();
      const y = sheet.toLayoutY(rect.top + rect.height / 2);
      let index = 0;
      for (let k = 1; k < sheet.pages.length && sheet.pages[k].top <= y; k++) index = k;
      const text = PageLayout.pageNumberText(badge.getAttribute('data-format') || 'n', pageBase + index + 1, totalPages);
      if (badge.textContent !== text) badge.textContent = text;
    });
  }
  function renderPaginationPreview(container, wrapper, zones, plan) {
    // Insère les espaceurs de bord (vrais frères DOM de `wrapper`, en flux normal) et les bandes "couture" aux limites intermédiaires
    // (position:absolute, peuvent recouvrir un peu de texte pile à la limite - résidu assumé). Synchrone et refaisable : clearPagination retire tout
    // ce qu'elle pose. `plan` (facultatif) : les coupures déjà mesurées de cette feuille de lecture, le nombre de pages qui la précèdent dans le document
    // et son total (`{ offsets, pageBase, totalPages }`, cf. paginateSections) ; sans lui, la feuille est tout le document.
    const geometry = paginationGeometry(zones);
    // La bande du haut de cette feuille, déposée sur elle (le diaporama et l'impression la reprennent avec la Lecture) : ce qui se place depuis le COIN de la page (un cadre de texte libre,
    // css/free-frame.css) retranche la marge ET cette bande de son ancre, qui est au haut du corps de la page.
    const pageBase = plan ? plan.pageBase : 0;
    wrapper.style.setProperty('--pp-top-band', (pageBase === 0 ? geometry.firstTopBandPx : geometry.topBandPx) + 'px');
    const offsets = plan ? plan.offsets : computePageBreakOffsets(wrapper, geometry.pageContentHeightPx, geometry.firstPageContentHeightPx);
    const totalPages = plan ? plan.totalPages : offsets.length + 1;
    const wrapperChildren = Array.from(wrapper.children);

    // Un rendu plus récent peut avoir déjà repeint `container` : `wrapper` ne serait alors plus attaché et insertBefore lèverait une exception.
    if (!wrapper.isConnected) return null;

    const edges = addEdgeSpacers(container, wrapper, zones, geometry, { first: pageBase + 1, last: pageBase + offsets.length + 1, total: totalPages });
    const sheet = layoutSeams({ container, wrapper, zones, geometry, offsets, totalPages, pageBase, wrapperChildren, edges });
    resolveBodyPageNumbers(wrapper, sheet, pageBase, totalPages);
    const layer = addBackdrop(container, wrapper, edges, sheet);
    // Le bas de la dernière page : le bas de la feuille, bande du pied comprise (celui des autres pages vient de leur couture, cf. placeSeam).
    sheet.pages[sheet.pages.length - 1].bottom = sheet.toLayoutY((edges.edgeBottomEl || wrapper).getBoundingClientRect().bottom);
    return { offsets, pages: sheet.pages, layer, zoom: sheet.zoom, toLayoutY: sheet.toLayoutY, sheetLeft: sheet.wrapperLeft, sheetWidth: sheet.wrapperWidth, contentLeftPx: geometry.mPx.left };
  }

  function setLayerTop(img, px) {
    // `top` d'une image en calque avant que la Lecture le décale (par slot, par page), gardé à la première écriture : la mise en page refaite
    // (clearPagination) repart du `top` d'origine, jamais d'un décalage déjà appliqué.
    if (img.dataset.ppTop0 === undefined) img.dataset.ppTop0 = img.style.top;
    img.style.top = px + 'px';
  }
  // Les réserves de la dernière mise en page de chaque feuille (`.reader-content`) qui tenaient quand elle les a posées : { next, bodyTopRel } (layoutSeams). watchGeometry les
  // relit : chaque bloc qui ouvre une page commence-t-il toujours au haut du corps de sa page ?
  const reservesOf = new WeakMap();
  function reservesHold(wrapper) {
    const reserves = reservesOf.get(wrapper);
    if (!reserves || !reserves.length) return true;
    const zoom = EditorCore.layoutZoom(wrapper);
    const top = wrapper.getBoundingClientRect().top;
    return reserves.every(r => !r.next.isConnected || Math.abs((r.next.getBoundingClientRect().top - top) / zoom - r.bodyTopRel) < 1);
  }
  function clearPagination(container, wrappers) {
    // Retire tout ce que renderPaginationPreview et les décalages d'images ont posé - espaceurs de bord, couture, gouttière entre deux sections, fond de
    // la feuille, réserves de bas de page, `top` des images en calque - : le contenu retrouve sa mise en page naturelle, mesurable de nouveau. `wrappers` :
    // le `.reader-content` du document, ou ceux de toutes les sections d'un macro-modèle aux sens mêlés.
    container.querySelectorAll(':scope > .v2-page-edge-spacer, :scope > .v2-pagination-overlay, :scope > .v2-reader-backdrop, :scope > .v2-reader-gutter').forEach(el => el.remove());
    [].concat(wrappers).forEach(wrapper => {
      wrapper.querySelectorAll(':scope > style.v2-pagination-style').forEach(el => el.remove());
      // Les espaceurs de coupure à la ligne (js/line-cut.js) : le texte retrouve ses lignes d'avant.
      wrapper.querySelectorAll('.' + LineCut.SPACER_CLASS).forEach(el => el.remove());
      reservesOf.delete(wrapper);
      wrapper.classList.remove('v2-paper-backed');
      wrapper.querySelectorAll('img[data-pp-top0]').forEach(img => { img.style.top = img.dataset.ppTop0; delete img.dataset.ppTop0; });
    });
  }
  // Plancher d'une colonne ramenée dans la page : celui de l'éditeur (DEFAULT_COL_PX de js/editor.js).
  const MIN_TABLE_COLUMN_PX = 25;
  function fitTablesToPage(wrapper) {
    // Un tableau dont les colonnes dépassent la page (posé sans Aperçu A4, repris d'un modèle Grille, assemblé dans un macro-modèle aux marges plus
    // larges) y est ramené comme l'éditeur le fait en Aperçu A4 (js/editor.js:clampOverflowingTables) : colonne par colonne au prorata, avec le calcul du
    // PDF et du Word (ExportCommon.fitColumnWidths). Avant la pagination, qui mesure le rendu. Le modèle n'est pas touché, seul l'affichage l'est. Un
    // tableau qui garde une colonne sans largeur la reçoit de la page : il n'a rien à ramener. Les tableaux d'une case se règlent sur leur case, ceux d'une
    // colonne de zone à deux colonnes sur le texte de leur colonne, plus étroit que la page.
    const margins = PageLayout.getMarginsPx();
    const usablePx = PageLayout.getPageSizePx().width - margins.left - margins.right;
    if (!(usablePx > 0)) return;
    wrapper.querySelectorAll('table').forEach(table => {
      if (table.parentElement.closest('table')) return;
      const cols = Array.from(table.querySelectorAll(':scope > colgroup > col'));
      const widths = cols.map(col => parseFloat(col.style.width));
      const columnPx = ExportCommon.zoneColumnWidthPx(table);
      const limitPx = columnPx > 0 ? Math.min(usablePx, columnPx) : usablePx;
      if (!widths.length || widths.some(w => !(w > 0)) || widths.reduce((sum, w) => sum + w, 0) <= limitPx) return;
      const fitted = ExportCommon.fitColumnWidths(widths, limitPx, MIN_TABLE_COLUMN_PX);
      cols.forEach((col, index) => { col.style.width = fitted[index] + 'px'; });
      table.style.width = fitted.reduce((sum, w) => sum + w, 0) + 'px';
    });
  }
  function paginate(container, wrapper, zones) {
    // Mise en page complète de la Lecture, dans l'ordre : tableaux ramenés dans la page, feuilles et coutures, images en calque décalées par slot
    // puis posées sur leur page (grille), copies de « Sur toutes les pages ». `zones` nul : pas d'Aperçu A4, donc ni page ni pagination, seuls les
    // `top` par slot s'appliquent.
    if (zones) fitTablesToPage(wrapper);
    const paged = zones ? renderPaginationPreview(container, wrapper, zones) : null;
    rebaseLayerImagesBySlot(wrapper);
    if (paged) { placeGridImagesOnPages(wrapper, paged); paintRepeatedCopies(wrapper, paged); }
    return paged;
  }

  // === Un macro-modèle aux pages mêlées ===
  // Le HTML assemblé d'un macro-modèle « Selon chaque modèle » porte les repères de page de js/page-sections.js (le sens de chaque modèle et, pour une présentation, son format de diapositive).
  // La Lecture range alors le document résolu en une feuille de lecture par SECTION (suite de modèles de même sens et de même format) : un `.reader-content` à part, frère des autres dans
  // #reader-container, de la largeur de SA page et paginé dans SA page (PageLayout.withPage). Les pages se numérotent de bout en bout (« Page N », « n/total », première page différente),
  // une gouttière sépare deux sections, les titres et les notes de bas de page continuent leur numérotation (compteurs CSS posés en ligne : un compteur ne passe
  // que d'un frère à l'autre, et une section n'est pas dans la portée du compteur des titres de la précédente). Sans repère, ou si toutes les sections ont la
  // page des marges, rien de tout cela : un seul `.reader-content`, exactement comme avant.
  const WIDEST_SHEET_ATTR = 'data-pp-widest-sheet';
  const SLIDE_SHEET_ATTR = 'data-pp-slide-sheet';
  const HEADING_COUNTERS = ['h1c', 'h2c', 'h3c', 'h4c', 'h5c', 'h6c'];
  function splitIntoSections(wrapper) {
    // Les sections `[{ wrapper, orientation, format }]` du document résolu `wrapper`, qu'elles remplacent dans son conteneur, ou null quand rien ne change de page (le repère
    // de départ, inutile alors, est retiré). Le saut de page qui ouvre une section est retiré : la section est une pile de feuilles, elle commence sur la sienne.
    if (!PageSections.hasSenses(wrapper)) return null;
    const base = { orientation: PageLayout.getOrientation(), format: PageLayout.getFormat() };
    const parts = PageSections.split(wrapper.childNodes, base);
    if (!parts.length || parts.every(part => part.orientation === base.orientation && part.format === base.format)) { PageSections.stripStart(wrapper); return null; }
    const levels = HEADING_COUNTERS.map(() => 0);
    let notes = 0;
    // Un macro-modèle (ses sauts de page `data-macro-slot`) ou un document ordinaire dont des pages tournent : pour le premier, la page d'une image se compte depuis celle de son modèle et ses
    // images répétées restent dans ce modèle ; pour le second, depuis la première page du document, et ses images répétées valent pour toutes ses pages.
    const macro = parts.some(part => part.nodes.some(node => PageSections.isBreak(node) && node.hasAttribute('data-macro-slot')));
    const sections = parts.map((part, index) => {
      const el = document.createElement('div');
      el.className = 'reader-content';
      el.setAttribute('data-pp-sheet', String(index));
      el.dataset.headingStyle = wrapper.dataset.headingStyle;
      if (index) el.style.counterReset = HEADING_COUNTERS.map((name, level) => name + ' ' + levels[level]).join(' ') + ' footnote-ref ' + notes;
      (index && PageSections.isBreak(part.nodes[0]) ? part.nodes.slice(1) : part.nodes).forEach(node => el.appendChild(node));
      Array.from(el.children).forEach(child => {
        const heading = /^H([1-6])$/.exec(child.tagName);
        if (!heading) return;
        levels[heading[1] - 1]++;
        for (let level = +heading[1]; level < levels.length; level++) levels[level] = 0;
      });
      notes += el.querySelectorAll('.footnote-ref-marker').length;
      return { wrapper: el, orientation: part.orientation, format: part.format };
    });
    wrapper.replaceWith(...sections.map(section => section.wrapper));
    sections.macro = macro;
    return sections;
  }
  function widestSheetPx(sections) {
    // La largeur de la feuille la plus large de ces sections (chacune dans sa page), 0 sans section.
    return sections ? Math.max.apply(null, sections.map(section => PageLayout.withPage(section, () => PageLayout.getSheetWidthPx()))) : 0;
  }
  function syncWidestSheet(container, sections) {
    // La feuille la plus large de ce rendu, que js/page-zoom.js:factorFor lit sur le conteneur pour que toutes les sections tiennent dans la largeur
    // (une section paysage est plus large que le portrait des marges). Le facteur se recalcule tout de suite quand elle change : la pagination se mesure à
    // ce facteur, et un facteur changé après elle la rendrait caduque.
    const widest = widestSheetPx(sections);
    const next = widest ? String(widest) : '';
    // Une section au format d'une diapositive (une présentation assemblée) : l'ajustement la montre en entier, comme celle d'une présentation (js/page-zoom.js:factorFor).
    const slide = !!sections && sections.some(section => PageLayout.isSlideFormat(section.format));
    if ((container.getAttribute(WIDEST_SHEET_ATTR) || '') === next && container.hasAttribute(SLIDE_SHEET_ATTR) === slide) return;
    if (next) container.setAttribute(WIDEST_SHEET_ATTR, next); else container.removeAttribute(WIDEST_SHEET_ATTR);
    container.toggleAttribute(SLIDE_SHEET_ATTR, slide);
    // Sans aperçu de la page, il n'y a pas de feuille à ajuster (js/main.js:applyPageFitZoom retire alors le facteur).
    if (!container.classList.contains('a4-preview')) return;
    const zoom = PageZoom.factorFor(container);
    if (zoom == null) return;
    const fit = Math.round(zoom * 1000) / 1000;
    container.style.setProperty('--pp-fit-zoom', String(fit));
    PageZoom.syncRowGrow(container, fit);
  }
  function refitToContent(container) {
    // Le facteur d'ajustement de la page, relu une fois la Lecture mise en page : le contenu qui vient d'entrer fait apparaître la barre de défilement verticale (chez qui l'a classique), qui
    // retire sa largeur au conteneur, donc change le facteur (js/page-zoom.js:factorFor). L'observateur de taille de js/main.js:wirePageFitZoom le voyait ensuite changé et redessinait toute
    // la Lecture, ses lectures de Grist comprises, alors que le contenu résolu n'a pas bougé : seule la mise en page dépend du facteur. Rend vrai quand le facteur a changé (la mise en
    // page se refait alors, avec lui), faux quand il n'y a rien à faire - presque toujours, et la mesure ne coûte rien : la mise en page vient d'être faite.
    if (!container.classList.contains('a4-preview')) return false;
    const zoom = PageZoom.factorFor(container);
    if (zoom == null) return false;
    const fit = String(Math.round(zoom * 1000) / 1000);
    // Lire avant d'écrire, comme js/main.js:planPageFitZoom : l'écart de hauteur des lignes de tableau sous ce facteur se mesure (une fois par facteur) par une sonde qui, la variable déjà posée, obligerait
    // à refaire le style de toute la Lecture pour la lire.
    if (Number(fit) > 0 && Number(fit) !== 1) PageZoom.rowGrow(Number(fit));
    const changed = container.style.getPropertyValue('--pp-fit-zoom') !== fit;
    if (changed) container.style.setProperty('--pp-fit-zoom', fit);
    return PageZoom.syncRowGrow(container, Number(fit)) || changed;
  }
  function sectionGutter(zones, pageBase) {
    // La gouttière entre la dernière page d'une section et la première de la suivante (la `pageBase + 1`-ième) : celle d'une couture (css/editor-v2.css), avec le
    // repère « Page N » quand ni le pied de la page qui finit ni l'en-tête de celle qui commence n'ont de contenu - sinon ils sont dans les espaceurs de bord
    // de chaque section.
    const gutter = document.createElement('div');
    gutter.className = 'v2-page-seam-divider v2-reader-gutter';
    if (!zoneForPage(zones, 'footer', pageBase) && !zoneForPage(zones, 'header', pageBase + 1)) {
      const label = document.createElement('span');
      label.className = 'v2-page-break-label';
      label.textContent = 'Page ' + (pageBase + 1);
      gutter.appendChild(label);
    }
    return gutter;
  }
  function paginateSections(container, sections, zones) {
    // La mise en page de toutes les sections, en deux temps : les coupures de chacune d'abord (le total des pages, que « n/total » et le pied de la dernière page
    // lisent, n'est connu qu'ensuite), puis sa mise en page, section après section dans l'ordre du document (la position d'une section dépend de celles qui la
    // précèdent). Chaque temps se passe dans la page de la section. Rend ce que rend `paginate`, avec les pages de toutes les sections (chacune dit son sens et son format, la
    // place de sa feuille et sa largeur) et `sections` : le détail de chacune ; null si un rendu plus récent a repeint le conteneur entre-temps.
    const plans = [];
    let pageBase = 0;
    sections.forEach(section => PageLayout.withPage(section, () => {
      // La largeur de la feuille de cette section : css/editor-v2.css la lit sur --pp-page-width, ici posée sur le `.reader-content` (et, par
      // addEdgeSpacers, sur ses espaceurs de bord) plutôt que sur la racine, qui garde celle des marges.
      section.wrapper.style.setProperty('--pp-page-width', PageLayout.getSheetWidthPx() + 'px');
      fitTablesToPage(section.wrapper);
      const sectionGeometry = paginationGeometry(zones);
      const offsets = computePageBreakOffsets(section.wrapper, sectionGeometry.pageContentHeightPx, pageBase === 0 ? sectionGeometry.firstPageContentHeightPx : undefined);
      plans.push({ offsets, pageBase });
      pageBase += offsets.length + 1;
    }));
    plans.forEach(plan => { plan.totalPages = pageBase; });
    const pagedSections = sections.map((section, index) => PageLayout.withPage(section, () => {
      if (index > 0 && section.wrapper.isConnected) container.insertBefore(sectionGutter(zones, plans[index].pageBase), section.wrapper);
      const paged = renderPaginationPreview(container, section.wrapper, zones, plans[index]);
      if (!paged) return null;
      rebaseLayerImagesBySlot(section.wrapper);
      placeGridImagesOnPages(section.wrapper, paged, sections.macro ? 0 : plans[index].pageBase);
      paged.pages.forEach(page => { page.orientation = section.orientation; page.format = section.format; page.sheetLeft = paged.sheetLeft; page.sheetWidth = paged.sheetWidth; });
      return paged;
    }));
    if (pagedSections.some(paged => !paged)) return null;
    // Les copies de « Sur toutes les pages » se peignent une fois toutes les sections en place : l'image répétée d'un document ordinaire vaut pour toutes ses pages, d'une section à l'autre
    // (celle d'un macro-modèle reste dans son modèle).
    const repeated = sections.map((section, index) => repeatedItemsOf(section.wrapper, pagedSections[index]));
    sections.forEach((section, index) => PageLayout.withPage(section, () => {
      const others = sections.macro ? [] : [].concat(...repeated.filter((_, other) => other !== index)).map(item => Object.assign({}, item, { skipPage: -1 }));
      paintRepeatedCopies(section.wrapper, pagedSections[index], others);
    }));
    return Object.assign({}, pagedSections[0], { pages: [].concat(...pagedSections.map(paged => paged.pages)), sections: pagedSections });
  }
  // La mise en page de la feuille (ou des sections) sans ancrage de défilement. Les positions de page se lisent sur des rectangles pris à des instants différents du calcul (la feuille des marges est
  // retirée, les réserves sont reposées une à une), et le navigateur, qui garde en place le bloc qu'il tient pour ancre, décale le défilement entre deux lectures : une Lecture mesurée de nouveau
  // défilée (une image ou une police qui change de taille, watchGeometry) trouvait une réserve plus grande d'une centaine de pixels, un blanc au milieu d'une page. L'éditeur n'a jamais d'ancrage
  // (css/editor-v2.css, `#editor-container`) ; la Lecture ne s'en prive que pendant le calcul : le reste du temps, ce qui se charge au-dessus de ce qu'on lit ne fait toujours pas sauter la page.
  function layOutSheets(container, sections, wrapper, zones) {
    const anchoring = container.style.overflowAnchor;
    container.style.overflowAnchor = 'none';
    // La dernière ligne d'un paragraphe justifié reprend ses espaces entières quand elle tient ainsi (js/last-line-spacing.js) : balisée avant la mise en page, qui ne change aucune coupure de ligne, seulement leur place.
    (sections ? sections.map(section => section.wrapper) : [wrapper]).forEach(sheet => LastLineSpacing.applyTo(sheet));
    try { return sections ? paginateSections(container, sections, zones) : paginate(container, wrapper, zones); }
    finally { container.style.overflowAnchor = anchoring; }
  }

  // Page d'un bloc de premier niveau : une frontière (`afterIndex`) renvoie à la page d'après tous les blocs qui la suivent.
  function pageOfChildIndex(offsets, index) { return offsets.filter(o => o.afterIndex < index).length; }

  function placeGridImagesOnPages(wrapper, paged, pageBase) {
    // Les feuilles ont leur taille réelle (« Pages entières ») : le haut du corps d'une page 2, 3... n'est donc plus là où l'ancienne mise en page
    // compacte le posait. Une image en calque d'un ancien modèle, posée sur l'une de ces pages, garde son `top` d'alors, alors que sa grille de page
    // (lue par le PDF et le Word) dit « tant de points depuis le haut du corps de sa page » : la Lecture se cale sur la grille, comme l'export. Rien
    // ne change pour un modèle enregistré depuis (les deux s'accordent) ni pour la première page de chaque courrier ; dans un macro-modèle, la page
    // se compte depuis la première page du courrier de l'image. `pageBase` : dans un document ordinaire aux pages tournées (une feuille de lecture par suite de pages de même sens),
    // le nombre de pages des feuilles qui précèdent celle-ci : la page d'une image se compte depuis la première page du document, et son `top` d'origine, compté depuis le haut du
    // document, ne vaut rien dans une feuille qui n'en est pas la première - la grille de page seule la place.
    const base = pageBase || 0;
    const children = Array.from(wrapper.children);
    const wrapperTop = paged.toLayoutY(wrapper.getBoundingClientRect().top);
    let slotFirstPage = -base;
    children.forEach((child, index) => {
      if (child.matches('.page-break-marker[data-macro-slot]')) { slotFirstPage = pageOfChildIndex(paged.offsets, index + 1); return; }
      const layered = child.matches(LAYER_IMAGE_SELECTOR) ? [child] : Array.from(child.querySelectorAll(LAYER_IMAGE_SELECTOR));
      layered.forEach(img => {
        const grid = PageLayer.gridOfEl(img);
        if (!grid || (!base && grid.pageIndex < 1) || img.style.position !== 'absolute' || img.offsetParent !== wrapper) return;
        const page = paged.pages[slotFirstPage + grid.pageIndex];
        if (page) setLayerTop(img, page.bodyTop - wrapperTop + grid.topPt * PageLayer.PT_TO_PX);
      });
    });
  }

  function repeatedItemsOf(wrapper, paged) {
    // Les images « Sur toutes les pages » de cette feuille de lecture, prêtes à se peindre (PageLayer.paintCopies) : l'image d'origine reste à sa place (dans le corps), ses copies se
    // peignent sur les autres feuilles à la même place de page. Un macro-modèle (js/macro-templates.js) assemble plusieurs courriers : une image n'est répétée que sur les pages de son
    // courrier (js/pdf-export.js:slotPageRange), du saut de page qui l'ouvre à celui qui suit. Appelée une fois les images décalées par slot (rebaseLayerImagesBySlot) : l'original est
    // alors à sa vraie place, d'où se lit sa page.
    // Une image d'un autre site (son cadre, js/external-images.js) n'est pas répétée : ses copies peindraient le cadre sur chaque feuille.
    const images = PageLayer.collect(wrapper).filter(img => img.getAttribute('src') && !img.hasAttribute('data-blocked-src'));
    const children = Array.from(wrapper.children);
    const markers = [];
    children.forEach((child, index) => { if (child.matches('.page-break-marker[data-macro-slot]')) markers.push(index); });
    const lastPage = paged.pages.length - 1;
    return images.map(img => {
      const grid = PageLayer.gridOfEl(img);
      let fromPage = 0; let toPage = null;
      if (markers.length) {
        let host = img;
        while (host && host.parentElement !== wrapper) host = host.parentElement;
        const index = host ? children.indexOf(host) : -1;
        if (index >= 0) {
          const slot = markers.filter(m => m < index).length;
          fromPage = slot === 0 ? 0 : pageOfChildIndex(paged.offsets, markers[slot - 1] + 1);
          toPage = slot < markers.length ? pageOfChildIndex(paged.offsets, markers[slot]) : lastPage;
        }
      }
      const rect = img.getBoundingClientRect();
      return {
        src: img.currentSrc || img.src, width: rect.width / paged.zoom, height: rect.height / paged.zoom, leftPt: grid.leftPt, topPt: grid.topPt,
        // Calée sur le bord droit ou le milieu de sa page (PageLayer.anchorShift) : la largeur de la feuille où elle est posée sert de repère aux copies des feuilles d'une autre largeur.
        anchor: grid.anchor, refWidth: paged.sheetWidth,
        opacity: img.style.opacity !== '' ? parseFloat(img.style.opacity) : 1, fromPage, toPage,
        skipPage: PageLayer.pageIndexAt(paged.pages, paged.toLayoutY(rect.top + rect.height / 2)),
      };
    });
  }

  function paintRepeatedCopies(wrapper, paged, others) {
    // « Sur toutes les pages » en Lecture : les copies des images de cette feuille de lecture (repeatedItemsOf) et, dans un document ordinaire aux pages tournées, celles des autres feuilles
    // (`others`, sans page à passer : leur original n'est pas ici).
    const items = repeatedItemsOf(wrapper, paged).concat(others || []);
    // Le filigrane du modèle (PageLayout.getWatermark) se peint dans la même couche, sur chaque feuille, sous les copies d'images.
    const pageSize = PageLayout.getPageSizePt();
    const watermark = PageLayer.watermarkLayout(PageLayout.getWatermark(), pageSize.width, pageSize.height);
    if (!items.length && !watermark) { paged.layer.textContent = ''; return; }
    PageLayer.paintCopies(paged.layer, {
      left: paged.sheetLeft, width: paged.sheetWidth, pageHeight: PageLayout.getPageSizePx().height, contentLeft: paged.contentLeftPx, pages: paged.pages, items, watermark,
    });
  }

  // Image en calque (flottante) : celles que l'éditeur pose en position:absolute, à `left`/`top` du bloc de contenu
  // (js/pdf-export.js:pdfImageFromNode, même définition).
  const LAYER_IMAGE_SELECTOR = 'img.editor-image[data-layer="front"], img.editor-image[data-layer="behind"]';
  function rebaseLayerImagesBySlot(wrapper) {
    // Macro-modèle (js/macro-templates.js:buildConcatenatedHtml) : chaque slot garde les `top` de son modèle, comptés depuis le haut de sa première
    // page, alors que les slots suivants commencent plus bas, après le saut de page qui les ouvre (data-macro-slot) : sans ce décalage, toutes les
    // images en calque s'empileraient en haut du premier slot. Le décalage est la distance entre le haut de la première page (le padding de la
    // feuille) et l'endroit où le slot commence, saut de page et réserve de pagination compris : à calculer une fois la pagination posée. Une image
    // dans un conteneur positionné (cellule...) suit ce conteneur, elle n'est pas touchée.
    if (!wrapper.isConnected || !wrapper.querySelector(':scope > .page-break-marker[data-macro-slot]')) return;
    const zoom = EditorCore.layoutZoom(wrapper);
    const wrapperTop = wrapper.getBoundingClientRect().top;
    const firstPageTopPx = parseFloat(getComputedStyle(wrapper).paddingTop) || 0;
    let shiftPx = 0;
    Array.from(wrapper.children).forEach(child => {
      if (child.matches('.page-break-marker[data-macro-slot]')) {
        const markerBottomPx = (child.getBoundingClientRect().bottom - wrapperTop) / zoom - wrapper.clientTop;
        shiftPx = markerBottomPx + (parseFloat(getComputedStyle(child).marginBottom) || 0) - firstPageTopPx;
        return;
      }
      if (!shiftPx) return;
      const layered = child.matches(LAYER_IMAGE_SELECTOR) ? [child] : Array.from(child.querySelectorAll(LAYER_IMAGE_SELECTOR));
      layered.forEach(img => {
        if (img.style.position !== 'absolute' || img.offsetParent !== wrapper) return;
        setLayerTop(img, (parseFloat(img.style.top) || 0) + shiftPx);
      });
    });
  }

  // === La mise en page de la Lecture suit ce qui bouge après le rendu ===
  // La pagination se mesure une fois, mais l'écran continue de changer : une image finit de charger (pièce jointe, adresse externe, image d'une
  // variable), une police web arrive, la feuille change de largeur. Une coupure posée sur une mesure périmée couperait une ligne en deux et
  // laisserait un décalage vers le bas. Comme l'éditeur (js/header-footer-preview.js:watchPaginationGeometry), la Lecture surveille donc sa feuille
  // et chaque image, et refait la mise en page seule : les variables ne sont pas relues, les en-têtes et pieds restent ceux du rendu.
  let geometryWatch = null;
  const GEOMETRY_RECOMPUTES_MAX = 8; // par fenêtre de 3 s, comme l'éditeur : une mise en page qui ne se stabilise pas ne tourne pas en boucle
  const GEOMETRY_DEBOUNCE_MS = 40;
  const GEOMETRY_CHECKS_MS = [300, 1500];
  const GEOMETRY_DRIFT_MS = 400;
  // Les clics de la Lecture (liens du document, objets à lien, vidéos), pris une fois pour toutes à la première Lecture.
  let clicksHooked = false;
  function hookClicks() {
    if (clicksHooked) return;
    clicksHooked = true;
    document.addEventListener('click', followInternalLink);
    document.addEventListener('click', followFrameLink);
    document.addEventListener('click', followVideoImage);
    document.addEventListener('keydown', followVideoImage);
  }
  // La vidéo d'un document (js/video-frame.js : une image `data-video` dont la Lecture a posé la vignette) se lit au clic, ou à Entrée et Espace quand elle a le focus : le lecteur de GFS à sa place, sinon la vidéo
  // sur son site. Un clic dans un lien (<a>) du texte passe avant.
  function followVideoImage(event) {
    const container = document.getElementById('reader-container');
    const target = event.target;
    if (!container || !target || !target.closest || !container.contains(target)) return;
    if (event.type === 'keydown' ? (event.key !== 'Enter' && event.key !== ' ') : event.button !== 0) return;
    const img = target.closest('img[data-video][data-pp-video-ready]');
    if (!img || img.closest('a[href]')) return;
    event.preventDefault();
    VideoFrame.activate(img);
  }
  // Un objet de diapositive à lien (js/frame-link.js : un bouton, une forme, une image) suit son lien au clic, comme au diaporama : un titre, un signet ou une diapositive du document amène sa cible en haut de la zone
  // qui défile, une adresse web, de courrier ou de téléphone s'ouvre (dans un nouvel onglet). Les actions du diaporama (suivante, précédente...) n'ont pas de sens ici. Un lien du texte de l'objet passe avant
  // (il a le sien) ; un clic qui ne tombe pas dans le document (une barre, une fenêtre par-dessus) n'est pas pour l'objet qu'elle recouvre.
  function followFrameLink(event) {
    const container = document.getElementById('reader-container');
    const target = event.target;
    if (event.button !== 0 || !container || !target || !target.closest || !container.contains(target) || target.closest('a[href]')) return;
    const framed = FrameLink.frameAt(document, event.clientX, event.clientY);
    if (!framed || !container.contains(framed.el) || framed.link.kind === 'action') return;
    event.preventDefault();
    // Une vidéo (js/video-frame.js) se lit sur place quand GFS sait jouer son lecteur ; sinon son lien s'ouvre comme tout autre.
    if (framed.link.kind === 'url' && VideoFrame.play(framed.el)) return;
    if (framed.link.kind === 'url') { FrameLink.openUrl(framed.link.url); return; }
    const mark = container.querySelector('[data-anchor="' + framed.link.id + '"]');
    if (mark) TocLinks.reveal(mark);
  }
  // Un lien vers un titre ou un signet du document (`#adresse`, js/anchors.js) amène sa cible en haut de la zone qui défile, sans quitter la page du widget : suivre `#adresse`
  // dans le cadre en changerait l'adresse. Un seul écouteur sur la page, posé au premier rendu : la Lecture refait son contenu à chaque rendu, ses liens n'ont pas à être câblés un à un.
  // Au clavier, Entrée sur le lien (focalisable, un <a href>) donne le même clic.
  function followInternalLink(event) {
    const link = event.target && event.target.closest ? event.target.closest('a[href^="#"]') : null;
    const container = document.getElementById('reader-container');
    if (!link || !container || !container.contains(link)) return;
    event.preventDefault();
    const id = HtmlSanitize.internalAnchorId(link.getAttribute('href'));
    const target = id ? container.querySelector('[data-anchor="' + id + '"]') : null;
    if (target) TocLinks.reveal(target);
  }
  function stopGeometryWatch() {
    const w = geometryWatch;
    if (!w) return;
    geometryWatch = null;
    clearTimeout(w.timer); clearTimeout(w.windowTimer);
    w.checks.forEach(clearTimeout);
    if (w.observer) w.observer.disconnect();
    if (w.onDrift) ['scroll', 'pointermove'].forEach(type => w.container.removeEventListener(type, w.onDrift));
    if (w.onFonts && document.fonts && document.fonts.removeEventListener) document.fonts.removeEventListener('loadingdone', w.onFonts);
  }
  function watchGeometry(container, wrappers, layOut) {
    // `wrappers` : le `.reader-content` du document, ou ceux de toutes ses sections ; `layOut` refait leur mise en page (paginate, ou paginateSections).
    stopGeometryWatch();
    if (typeof ResizeObserver !== 'function') return;
    // Les blocs de premier niveau aussi : le plancher de la feuille (la hauteur de sa dernière page) la garde quand un bloc raccourcit ou grandit sans changer le nombre de
    // pages, et les blocs d'après glisseraient sous la couture de leur page ; d'où aussi les réserves relues (reservesHold), deux vérifications après chaque mise en page
    // (GEOMETRY_CHECKS_MS) et au défilement ou à la souris (onDrift), pour un style arrivé après coup qui ne change la taille d'aucun bloc (comme l'éditeur,
    // js/header-footer-preview.js:recomputeIfMoved).
    const targets = wrappers.concat(...wrappers.map(wrapper => Array.from(wrapper.querySelectorAll(':scope > :not(style), img'))));
    // La feuille d'une page lue est centrée dans le conteneur, plus étroit ou plus large dès qu'un volet lui prend de la place (le plan du document à gauche) : elle glisse alors de moitié sans
    // changer de taille, et les bandes de couture, posées à une distance du coin du conteneur (wrapperLeft), restaient là où elles avaient été lues. Le bord gauche de chaque feuille se lit donc
    // avec sa taille, dans le même repère que les bandes (rectangles, défilement horizontal compris), et le conteneur est observé aussi.
    const sizeOf = (el) => {
      const r = el.getBoundingClientRect();
      const size = Math.round(r.width) + 'x' + Math.round(r.height);
      if (!wrappers.includes(el)) return size;
      return size + '@' + Math.round((r.left - container.getBoundingClientRect().left - container.clientLeft + container.scrollLeft) * 10) / 10;
    };
    const w = { container, sizes: new Map(), timer: 0, windowTimer: 0, checks: [], recomputes: 0, observer: null, onFonts: null, onDrift: null, driftAt: 0 };
    const remember = () => {
      w.sizes.clear(); targets.forEach(el => w.sizes.set(el, sizeOf(el)));
      w.checks.forEach(clearTimeout);
      w.checks = GEOMETRY_CHECKS_MS.map(ms => setTimeout(() => { if (geometryWatch === w && changed()) schedule(); }, ms));
    };
    const changed = () => targets.some(el => w.sizes.get(el) !== sizeOf(el)) || !wrappers.every(reservesHold);
    const recompute = () => {
      if (geometryWatch !== w) return;
      if (!wrappers[0].isConnected) { stopGeometryWatch(); return; }
      // Masquée (autre mode) : rien à mesurer. Elle se mesure de nouveau à son retour, la taille de la feuille passant de zéro à sa vraie valeur.
      if (!wrappers[0].getClientRects().length) return;
      w.recomputes++;
      clearTimeout(w.windowTimer);
      w.windowTimer = setTimeout(() => { w.recomputes = 0; if (geometryWatch === w && changed()) schedule(); }, 3000);
      // Sans la mise en page, la feuille est plus courte : le navigateur ramènerait le défilement en arrière, et le lecteur ne retrouverait pas sa
      // page.
      const { scrollTop, scrollLeft } = container;
      clearPagination(container, wrappers);
      layOut();
      container.scrollTop = scrollTop; container.scrollLeft = scrollLeft;
      remember();
    };
    function schedule() {
      if (geometryWatch !== w || w.recomputes >= GEOMETRY_RECOMPUTES_MAX) return;
      clearTimeout(w.timer);
      w.timer = setTimeout(recompute, GEOMETRY_DEBOUNCE_MS);
    }
    w.schedule = schedule;
    geometryWatch = w;
    remember();
    w.observer = new ResizeObserver(() => { if (changed()) schedule(); });
    targets.forEach(el => w.observer.observe(el, { box: 'border-box' }));
    w.observer.observe(container);
    // Une police qui arrive refait les lignes sans forcément changer la taille de la feuille : la mise en page est toujours refaite.
    if (document.fonts && document.fonts.addEventListener) { w.onFonts = schedule; document.fonts.addEventListener('loadingdone', w.onFonts); }
    // Un bloc qui glisse sans qu'aucune taille ne change : les réserves se relisent au défilement et à la souris, une fois toutes les GEOMETRY_DRIFT_MS au plus.
    w.onDrift = () => { const now = Date.now(); if (now - w.driftAt < GEOMETRY_DRIFT_MS) return; w.driftAt = now; if (!wrappers.every(reservesHold)) schedule(); };
    ['scroll', 'pointermove'].forEach(type => container.addEventListener(type, w.onDrift, { passive: true }));
  }
  // Attend que les images du rendu aient fini de charger (ou d'échouer), au plus `maxMs` : leur hauteur décide des coupures de page, la première mise
  // en page se mesure donc une fois qu'elles l'ont. Celles qui arrivent plus tard sont reprises par watchGeometry.
  const IMAGE_SETTLE_MS = 1500;
  function settleImages(root, maxMs) {
    const pending = Array.from(root.querySelectorAll('img')).filter(img => !img.complete);
    if (!pending.length) return Promise.resolve();
    return new Promise(resolve => {
      let left = pending.length;
      const timer = setTimeout(resolve, maxMs);
      const one = () => { if (--left === 0) { clearTimeout(timer); resolve(); } };
      pending.forEach(img => { img.addEventListener('load', one, { once: true }); img.addEventListener('error', one, { once: true }); });
    });
  }

  let renderGeneration = 0;
  // Vrai quand la Lecture affichée porte une boucle sur toutes les lignes (LoopRules.createContext : `readsAll`) : ses lignes ne suivent pas la ligne choisie,
  // js/main.js la redessine quand les lignes de la vue de Grist changent (BatchScope.onViewChange).
  let displayedReadsAll = false;
  // Vrai quand la Lecture affichée (ou en train de s'afficher) est celle d'un document SANS ligne (render(..., record=null)) : js/reading-line.js en tire sa pastille « Aucune ligne
  // sélectionnée ». Faux dès qu'une ligne la remplace, quand la carte de l'accès prend la place du document, et pendant un prêt à un PDF.
  let noRowShown = false;
  // La Lecture prêtée à autre chose que le modèle (un PDF, js/pdf-reading.js) : tant que c'est le cas, `render` ne dessine rien - ni le rendu commencé avant le prêt (il écrirait par-dessus : le document vierge sous un PDF ouvert
  // depuis la Lecture), ni celui qu'on demande pendant (la ligne de la table change, un commentaire se pose) - et la mise en page suivie du modèle s'arrête. `lend(false)` rend la Lecture : le modèle qui s'ouvre s'y dessine.
  let lent = false;
  function lend(on) {
    lent = on === true;
    if (!lent) return;
    renderGeneration++;
    stopGeometryWatch();
    displayedReadsAll = false;
    noRowShown = false;
  }
  // `options.fill` : la Lecture à l'écran, où les bulles marquées « à remplir » deviennent des champs (js/fill-entry.js, extension « Champs à remplir ») ; absent ailleurs (l'e-mail, l'aperçu d'un autre mode).
  async function render(htmlContent, tableId, record, headerFooterData, options) {
    if (lent) return;
    // `htmlContent` : le HTML du document, ou une fonction qui le donne (js/main.js : un macro-modèle assemble ses modèles contre la ligne courante,
    // ce qui relit des tables : l'appel se fait donc dans les lectures partagées de ce rendu, cf. GristAPI.withReadPass).
    const renderId = ++renderGeneration;
    const container = document.getElementById('reader-container'); if (!container) return;
    hookClicks();
    // Le contenu affiché est sur le point d'être remplacé : sa mise en page n'a plus à être suivie.
    stopGeometryWatch();
    // Sans ligne (js/main-reader.js:renderReader appelle render() avec record=null quand aucune ligne n'est choisie) : la Lecture montre le document tout de même - un document ou des
    // diapositives n'ont pas besoin d'une ligne, et une table sans ligne (un GFS neuf) n'est pas une erreur. Les champs de fusion se lisent alors comme pour une ligne qui
    // n'existe pas (Variables.resolveRawValue : vides), et la pastille de js/reading-line.js dit, discrètement, qu'aucune ligne n'est sélectionnée (`showsNoRow`).
    // Seule exception : un widget SANS l'accès complet (js/reader-guide.js:editorLacksAccess). Grist ne lui envoie aucune ligne et lui refuse la lecture des modèles : il n'y a pas de
    // document à montrer, la carte de l'accès (ou le guide) reste à sa place.
    if (!record && ReaderGuide.editorLacksAccess()) {
      displayedReadsAll = false;
      noRowShown = false;
      ReaderGuide.render(container);
      return;
    }
    noRowShown = !record;
    return GristAPI.withReadPass(() => renderRecord(renderId, container, htmlContent, tableId, record, headerFooterData, options));
  }
  // ---- La diapositive où l'on est (demande du 11/11 : passer de l'Édition à la Lecture d'une présentation, et en revenir, sans retomber sur la première) ----
  // Le haut de chaque diapositive de la Lecture affichée, en pixels d'ÉCRAN (le défilement compris), dans l'ordre : le haut de la feuille pour la première ; pour les suivantes, le haut de la page que leur saut de diapositive
  // ouvre (la tête de la première couture qui le suit), ou, sans Aperçu A4 (ni page ni couture), le bas de ce saut. Vide quand la Lecture n'a aucun saut de diapositive (un document, un modèle sans ligne, un PDF).
  function slideTops(container) {
    const wrapper = container.querySelector(':scope > .reader-content');
    const marks = wrapper ? Array.from(wrapper.querySelectorAll(':scope > .page-break-marker[data-slide-break]')) : [];
    if (!marks.length) return [];
    const seams = Array.from(container.querySelectorAll(':scope > .v2-pagination-overlay > .v2-page-band'))
      .map(band => ({ top: band.getBoundingClientRect().top, head: band.querySelector('.v2-page-seam-head') }))
      .filter(seam => seam.head)
      .map(seam => ({ top: seam.top, headTop: seam.head.getBoundingClientRect().top }))
      .sort((a, b) => a.top - b.top);
    const paper = container.querySelector(':scope > .v2-reader-backdrop .v2-reader-paper');
    const tops = [(paper || wrapper).getBoundingClientRect().top];
    marks.forEach((mark) => {
      const bottom = mark.getBoundingClientRect().bottom;
      const next = seams.find(seam => seam.top >= bottom - 2);
      tops.push(next ? next.headTop : bottom);
    });
    return tops;
  }
  // Le rang (depuis 0) de la diapositive que la Lecture montre : celle qui tient le milieu de la zone qui défile ; -1 quand la Lecture est masquée ou n'a pas de diapositives.
  function slideShown() {
    const container = document.getElementById('reader-container');
    if (!container || !container.getClientRects().length) return -1;
    const tops = slideTops(container);
    if (!tops.length) return -1;
    const middle = container.getBoundingClientRect().top + container.clientTop + container.clientHeight / 2;
    let found = 0;
    tops.forEach((top, index) => { if (top <= middle) found = index; });
    return found;
  }
  // Fait défiler la Lecture jusqu'à la diapositive `index`, sa page en haut de la zone, à la même distance du bord que la première quand la Lecture s'ouvre en haut (la différence des deux hauts à l'écran est le
  // défilement, quelle que soit la place de départ). Vrai si elle a défilé jusqu'à elle ; faux quand il n'y a pas de telle diapositive.
  function showSlide(index) {
    const container = document.getElementById('reader-container');
    if (!container || !container.getClientRects().length || !(index >= 0)) return false;
    const tops = slideTops(container);
    if (index >= tops.length) return false;
    container.scrollTop = Math.max(0, tops[index] - tops[0]);
    return true;
  }
  function readerWrapperFrom(htmlContent, acceptedOptions) {
    // Le <div class="reader-content"> du document, pas encore résolu : HTML nettoyé, suggestions du suivi acceptées, liens ouverts dans un nouvel
    // onglet, style de numérotation des titres.
    // .reader-content : le parent direct des titres de premier niveau, celui qui porte data-heading-style (#reader-container ne peut pas jouer ce
    // rôle, ce <div> s'intercale toujours entre les deux).
    const wrapper = document.createElement('div'); wrapper.className = 'reader-content';
    // Ce HTML s'affiche : une image d'un autre site y prend son cadre (js/external-images.js) avant d'entrer dans la page, sans quoi le navigateur la télécharge
    // dès que le HTML y est lu. Les exports (expandedWrapper) rangent l'adresse de ces images à part (ExternalImages.setAside) : ils ne la téléchargent pas non plus.
    const cleanHtml = ExternalImages.block(HtmlSanitize.clean(htmlContent));
    Dom.setMarkup(wrapper, cleanHtml);
    // La Lecture montre le document comme si les suggestions du suivi en attente étaient toutes acceptées, avec une légère teinte là où quelque
    // chose a changé. Avant tout le reste : les boucles, les blocs conditionnels et les bulles ne voient plus ni <ins> ni <del>.
    applyAcceptedView(wrapper, cleanHtml, acceptedOptions);
    // Un lien de la Lecture s'ouvre dans un nouvel onglet : le suivre dans le cadre du widget le remplacerait (et la plupart des sites refusent d'y
    // être affichés).
    wrapper.querySelectorAll('a[href^="http"]').forEach(a => { a.target = '_blank'; a.rel = 'noopener noreferrer'; });
    // Un lien vers un signet du document reste dans la page : le `target="_blank"` que l'éditeur écrit sur tout lien l'ouvrirait dans un onglet vide (la page s'y rouvrirait au signet).
    wrapper.querySelectorAll('a[href^="#"]').forEach(a => { a.removeAttribute('target'); a.removeAttribute('rel'); });
    // Dans le cadre isolé de GFS, un lien mailto: ou tel: suivi dans le cadre le ferait mourir : lui aussi s'ouvre dans un nouvel onglet (consigne GFS 011), sauf s'il y est déjà (le lien
    // que l'éditeur écrit porte `target="_blank"`, un lien venu d'ailleurs - modèle importé, colonne - n'en porte pas). Seule, rien ne change.
    wrapper.querySelectorAll('a[href]').forEach(a => { if (a.target !== '_blank' && GfsLink.opensInNewTab(a.getAttribute('href'))) { a.target = '_blank'; a.rel = 'noopener noreferrer'; } });
    const configEl = wrapper.querySelector(':scope > .heading-numbering-config');
    wrapper.dataset.headingStyle = (configEl && configEl.dataset.style) || 'none';
    return wrapper;
  }
  async function resolveReaderBody(wrapper, tableId, record, stale, columnTypes, options) {
    // Résout le contenu de `wrapper` pour `record` (boucles, blocs conditionnels, bulles, images, codes QR, puces, sommaire). Rend `{ hasError }`
    // (une bulle n'a pas pu être résolue), ou `null` dès qu'un rendu plus récent a démarré (`stale`) : le reste de ses lectures serait inutile.
    // Rafraîchit les types de colonnes avant de résoudre les bulles : resolveBadgeNode a besoin de GristAPI.getColumnType à jour pour détecter une
    // colonne Attachments récemment ajoutée. Pas refreshSchema : il relirait chaque table du document en entier, à chaque rendu, pour une liste de
    // colonnes que la Lecture n'utilise pas. `columnTypes` : cette lecture déjà lancée par l'appelant (renderRecord la lance avant de construire le HTML, qui n'en
    // dépend pas : les deux avancent ensemble) ; sans elle, elle part d'ici.
    await (columnTypes || GristAPI.refreshColumnTypes().catch(() => {}));
    if (stale()) return null;
    // Zones répétées d'une boucle (js/loop-rules.js) déroulées avant la résolution : chaque copie porte la ligne de son tour, lue par
    // resolveBadgeNode.
    const loopCtx = LoopRules.createContext();
    await LoopRules.expandZones(wrapper, tableId, record, loopCtx);
    // Les lignes de tableau croisé de la grille (js/pivot-zones.js) : chacune devient son tableau, déjà écrit en texte.
    await PivotZones.expand(wrapper, tableId, record, loopCtx);
    if (stale()) return null;
    // Blocs de texte, valeurs et cases conditionnels, sinon des bulles : défaits ou retirés ici, avant les bulles - celles d'un bloc retiré n'ont rien à
    // résoudre.
    await resolveConditionalNodes(wrapper, tableId, record);
    if (stale()) return null;
    const badges = wrapper.querySelectorAll(BADGE_SELECTOR); let hasError = false;
    const results = await Promise.all(Array.from(badges).map(async badge => {
      const format = parseBadgeFormat(badge);
      const { node, isError } = await resolveBadgeNode(badge, tableId, record, format, loopCtx);
      return { badge, node, isError };
    }));
    if (stale()) return null;
    for (const r of results) {
      if (r.isError) hasError = true;
      else if (options && options.fill) FillEntry.mark(r.badge, r.node);
      carryReaderAtom(r.badge, r.node);
      putValue(r.badge, r.node);
    }
    LoopRules.removeHiddenBlocks(wrapper);
    // Ensemble : ces cinq résolutions touchent chacune ses propres éléments (images de variable, codes QR, textes alternatifs, graphiques, puces) et lisent le document par la même lecture partagée du rendu
    // (GristAPI.withReadPass) ; l'une après l'autre, chaque série de lectures de Grist attendait la fin de la précédente, quatre allers-retours de suite avant la première image.
    await Promise.all([
      resolveVariableImages(wrapper, tableId, record),
      resolveQrCodes(wrapper, tableId, record),
      resolveAltTexts(wrapper, tableId, record),
      resolveCharts(wrapper, tableId, record),
      resolveSmartChips(wrapper),
      resolveSlideBlocks(wrapper, tableId, record, stale),
    ]);
    carryNoteColors(wrapper);
    if (stale()) return null;
    trimTrailingBlankBlocks(wrapper);
    keepBlankLines(wrapper);
    await GristAPI.hydrateAttachmentImages(wrapper);
    await settleImages(wrapper, IMAGE_SETTLE_MS);
    // Variables déjà résolues (texte des titres définitif) : le sommaire se construit maintenant, avant que `renderRecord` remplace le contenu
    // affiché.
    resolveTocMarkers(wrapper);
    // Les renvois (js/cross-refs.js) : chacun écrit le nom ou le numéro du titre qu'il vise, tel que ce document résolu le montre (un titre à variable y porte la valeur de la ligne) ; sans ce titre, le renvoi n'est que du texte.
    CrossRefs.resolveIn(wrapper);
    // Le rond ou le numéro de chaque point de liste prend la couleur et la taille du début de son texte, la valeur d'une bulle comprise : les variables que lit `li::marker` (js/list-markers.js).
    ListMarkers.apply(wrapper);
    // Le style de chaque niveau de titre, gardé dans le modèle (js/heading-styles.js) : posé en ligne sur les <h1> à <h6>, que l'impression et le diaporama relisent comme la Lecture.
    HeadingStyles.apply(wrapper);
    // Les vues de diapositive (js/slide-view.js) : le calque de chaque cadre à vue reçoit une copie de la diapositive montrée, prise dans ce texte résolu, avant la mise en page de la Lecture, de l'impression et du diaporama.
    SlideView.fill(wrapper);
    // Les vidéos (js/video-frame.js) : la vignette de chaque cadre vidéo, par-dessus son texte de repli ; le lecteur de GFS la remplace au clic.
    VideoFrame.fill(wrapper);
    if (stale()) return null;
    return { hasError, readsAll: loopCtx.readsAll };
  }
  async function renderRecord(renderId, container, htmlContent, tableId, record, headerFooterData, options) {
    // Un rendu plus récent a démarré : celui-ci sera écarté au remplacement final, inutile de poursuivre ses lectures et ses résolutions.
    const stale = () => renderId !== renderGeneration;
    // Les types de colonnes se lisent dans Grist pendant que le HTML se construit (resolveReaderBody les attend ensuite) : le HTML d'un macro-modèle lit lui aussi des tables, les deux
    // attentes se recouvrent au lieu de s'ajouter.
    const columnTypes = GristAPI.refreshColumnTypes().catch(() => {});
    if (typeof htmlContent === 'function') htmlContent = await htmlContent();
    // Les en-têtes et pieds de page peuvent eux aussi être donnés par une fonction, lue APRÈS le HTML : « Un document par valeur » à la Lecture (js/reading-value.js) choisit la valeur lue en regardant le
    // HTML, et ses en-têtes et pieds prennent la même valeur.
    if (typeof headerFooterData === 'function') headerFooterData = headerFooterData();
    if (stale()) return;
    const wrapper = readerWrapperFrom(htmlContent);
    const resolved = await resolveReaderBody(wrapper, tableId, record, stale, columnTypes, options);
    if (!resolved) return;
    displayedReadsAll = resolved.readsAll;
    container.innerHTML = '';
    if (resolved.hasError) { const warn = document.createElement('p'); warn.className = 'error-msg'; warn.textContent = I18n.t('reader.unresolvedVariables'); container.appendChild(warn); }
    container.appendChild(wrapper);
    // Les champs à remplir (js/fill-entry.js) : branchés avant la mise en page, un champ vide a sa place. Sans extension ou sans champ, rien ne change.
    if (options && options.fill) await FillEntry.attach(container, wrapper, tableId, record);
    // Les diapositives posées en bloc : leurs mots, en texte invisible sur la photo (js/slide-words.js), se sélectionnent et se copient. Avant la mise en page : le cadre de la photo en fait partie.
    SlideWords.readIn(wrapper);
    const zones = container.classList.contains('a4-preview') ? await resolvePaginationZones(headerFooterData, tableId, record) : null;
    // Les résolutions ci-dessus sont asynchrones : un rendu plus récent peut avoir déjà repeint `container`, `wrapper` ne serait alors plus attaché.
    if (!wrapper.isConnected) return;
    // Un macro-modèle aux sens mêlés : une feuille de lecture par section (splitIntoSections), sinon l'unique `.reader-content` d'avant.
    const sections = zones ? splitIntoSections(wrapper) : null;
    syncWidestSheet(container, sections);
    const wrappers = sections ? sections.map(section => section.wrapper) : [wrapper];
    const layOut = () => layOutSheets(container, sections, wrapper, zones);
    layOut();
    if (!stale() && refitToContent(container)) { clearPagination(container, wrappers); layOut(); }
    if (!stale()) watchGeometry(container, wrappers, layOut);
  }
  // === Le même rendu, dans un autre document : l'impression par le navigateur (js/print-export.js) ===
  // `container` est le #reader-container du conteneur caché de l'impression (l'arbre ombre de #pp-print-host). Le document y est résolu, mis en page et paginé comme render() le fait pour la Lecture (mêmes
  // fonctions, mêmes mesures, mêmes coutures), sans rien suivre ensuite - le conteneur est jetable, rien n'est à rafraîchir - et sans ce que la Lecture ne
  // montre que pour la personne qui lit : ni teinte du suivi des modifications, ni phrase d'avertissement sur les variables non résolues. Une image d'un autre site y garde son cadre, comme à la Lecture
  // (elle ne se télécharge nulle part : js/external-images.js).
  // Rend `{ paged, hasError }` : `paged` est ce que renderPaginationPreview mesure (les pages, la place de la feuille), `null` sans pagination.
  const PRINT_VIEW = { tint: false };
  const PRINT_SETTLE_MS = 8000;
  const PRINT_RELAYOUTS_MAX = 3;
  // `checkpoint` (facultatif, js/print-export.js:checkpointOf) : appelé aux endroits où le rendu peut s'abandonner sans rien laisser derrière lui (il rejette quand plus personne n'attend le rendu).
  async function renderInto(container, htmlContent, tableId, record, headerFooterData, checkpoint) {
    return GristAPI.withReadPass(async () => {
      const phases = { from: performance.now() };
      if (typeof htmlContent === 'function') htmlContent = await htmlContent();
      const wrapper = readerWrapperFrom(htmlContent, PRINT_VIEW);
      const resolved = await resolveReaderBody(wrapper, tableId, record, () => false);
      if (checkpoint) await checkpoint();
      phases.resolved = performance.now();
      container.innerHTML = '';
      container.appendChild(wrapper);
      // Dans l'arbre ombre de l'impression, un lien `#adresse` ne trouverait pas sa cible (le navigateur la cherche dans le document, pas dans l'arbre ombre) et sortirait en lien mort :
      // le texte du lien reste, sans adresse (que le diaporama relit dans `data-link-anchor` pour mener à la diapositive visée). Le PDF du widget (js/pdf-export.js), lui, garde ses liens.
      container.querySelectorAll('a[href^="#"]').forEach((a) => {
        const id = HtmlSanitize.internalAnchorId(a.getAttribute('href'));
        if (id) a.setAttribute('data-link-anchor', id);
        a.removeAttribute('href');
      });
      const zones = await resolvePaginationZones(headerFooterData, tableId, record, PRINT_VIEW);
      // Un macro-modèle aux sens mêlés : une feuille de lecture par section, comme à l'écran (splitIntoSections). La pile est aussi large que sa feuille la plus large
      // (css/print.css lit la largeur du conteneur sur --pp-page-width) : une section plus étroite s'y centre, et sa page dit où est son bord gauche (`sheetLeft`).
      const sections = splitIntoSections(wrapper);
      const widest = widestSheetPx(sections);
      if (widest) container.style.setProperty('--pp-page-width', widest + 'px');
      const wrappers = sections ? sections.map(section => section.wrapper) : [wrapper];
      let layOutMs = 0; let layOuts = 0; let inlineOn = inlineMargins; let usedInline = false;
      const layOut = () => {
        const from = performance.now();
        paginationTrace = { batches: 0, inlineBatches: 0, singles: 0, singleMs: 0 };
        paginationInline = inlineOn;
        try { return layOutSheets(container, sections, wrapper, zones); } finally {
          paginationInline = false;
          const elapsed = performance.now() - from;
          layOutMs += elapsed; layOuts++;
          const trace = paginationTrace;
          paginationTrace = null;
          usedInline = trace.inlineBatches > 0;
          traceMark('pagination : ' + (trace.batches + trace.singles) + ' suites ou coupures seules, ' + trace.batches + ' suites d\u2019un coup (' + trace.inlineBatches + ' mesurées en ligne), ' + trace.singles + ' coupures une à une (' + Math.round(trace.singleMs) + ' ms) ; mise en page entière ' + Math.round(elapsed) + ' ms');
        }
      };
      // Des marges mesurées en ligne : la feuille qui les remplace doit donner les mêmes places. Une réserve qui ne tient pas (une règle de la page plus forte que celle de la feuille, que le style en
      // ligne battait) refait la mise en page à la feuille, comme avant.
      const layOutChecked = () => {
        const result = layOut();
        if (!usedInline || wrappers.every(reservesHold)) return result;
        traceMark('pagination : une réserve ne tient pas une fois la feuille posée, mise en page refaite à la feuille');
        clearPagination(container, wrappers);
        inlineOn = false;
        return layOut();
      };
      const fonts = container.ownerDocument.fonts;
      const settle = async () => { await settleImages(container, PRINT_SETTLE_MS); if (fonts) await fonts.ready; };
      phases.placed = performance.now();
      await settle();
      if (checkpoint) await checkpoint();
      phases.settled = performance.now();
      // Les tailles qui décident des coupures : la feuille et chaque image. Une image ou une police qui arrive après la première mesure les change ; la mise
      // en page se refait alors (comme watchGeometry à l'écran) jusqu'à ce qu'elles ne bougent plus.
      const sizes = () => wrappers.concat(Array.from(container.querySelectorAll('img'))).map(el => { const r = el.getBoundingClientRect(); return Math.round(r.width) + 'x' + Math.round(r.height); }).join('|');
      let paged = layOutChecked();
      for (let round = 0; round < PRINT_RELAYOUTS_MAX; round++) {
        const before = sizes();
        await settle();
        if (checkpoint) await checkpoint();
        if (sizes() === before) break;
        clearPagination(container, wrappers);
        paged = layOutChecked();
      }
      const ms = (from, to) => Math.round(to - from);
      traceMark('rendu d\u2019impression : résolution ' + ms(phases.from, phases.resolved) + ' ms, pose dans la page ' + ms(phases.resolved, phases.placed) + ' ms, images et polices ' + ms(phases.placed, phases.settled) + ' ms, mise en page ' + Math.round(layOutMs) + ' ms (' + layOuts + ' fois), le reste (tailles relues, images en attente) '
        + Math.round(performance.now() - phases.settled - layOutMs) + ' ms');
      return { paged, hasError: resolved.hasError };
    });
  }
  // === Le document d'une ligne RÉSOLU, sans page ni mise en page : le texte d'un brouillon d'email par ligne (js/main-email.js:describeMailForRecord) ===
  // Les mêmes boucles, blocs conditionnels, bulles et puces que la Lecture (resolveReaderBody), rendus en HTML dans un nœud qui n'entre jamais dans la page : rien n'est écrit dans #reader-container et le compteur de rendus
  // (`renderGeneration`) ne bouge pas - un rendu de la Lecture ou la jauge de l'email, qui tournent pendant ce temps, ne l'écartent pas, et il ne les écarte pas. Pas de withReadPass ici : chacun en rouvrirait un neuf (le cache est remis
  // à zéro à chaque appel) ; c'est l'appelant qui en tient un pour toute une série de lignes (EmailDrafts.prepare). Rend { html, hasError }.
  async function resolvedHtml(htmlContent, tableId, record) {
    if (typeof htmlContent === 'function') htmlContent = await htmlContent();
    const wrapper = readerWrapperFrom(htmlContent, PRINT_VIEW);
    const resolved = await resolveReaderBody(wrapper, tableId, record, () => false);
    return { html: wrapper.innerHTML, hasError: !!(resolved && resolved.hasError) };
  }
  function resolveTocMarkers(wrapper, scopes) {
    // Remplace .toc-marker par la vraie liste de titres, sans numéro de page (non paginé ici). Numérotation de HeadingNumbering, jamais lue par
    // getComputedStyle('::before').content (qui ne rend que « counter(h1c) », counter() n'étant résolu qu'à la peinture).
    // `scopes` : les éléments dont les enfants forment le document, dans l'ordre (le PDF d'un document aux pages mêlées les range en une enveloppe par section) ; sans eux, `wrapper` lui-même.
    const roots = scopes && scopes.length ? scopes : [wrapper];
    const tocMarkers = roots.flatMap(root => Array.from(root.querySelectorAll(':scope > .toc-marker')));
    if (!tocMarkers.length) return;
    const headings = roots.flatMap(root => Array.from(root.querySelectorAll(':scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > h5, :scope > h6')));
    const numberingStyle = wrapper.dataset.headingStyle || 'none';
    const entries = HeadingNumbering.entriesFor(headings, numberingStyle);
    tocMarkers.forEach(marker => {
      // Les niveaux que ce sommaire liste (js/toc-options.js) ; le numéro de page, lui, n'a pas de sens ici (pas de pages). Lus avant que le repère ne soit vidé.
      const options = TocOptions.ofElement(marker);
      const listed = entries.map((entry, index) => ({ entry, index })).filter(({ entry }) => TocOptions.covers(options, entry.level));
      marker.innerHTML = '';
      marker.classList.add('toc-resolved');
      // Un sommaire venu de Word (TocOptions : `word`) n'a pas de titre « Sommaire » : celui de Word est un paragraphe à part, que l'import a gardé.
      if (!options.word) { const title = document.createElement('div'); title.className = 'toc-title'; title.textContent = I18n.t('pdf.tocTitle'); marker.appendChild(title); }
      if (options.word) marker.setAttribute(TocOptions.ATTR_LOOK, 'word');
      if (!listed.length) { const empty = document.createElement('div'); empty.className = 'toc-empty'; empty.textContent = I18n.t('pdf.tocEmpty'); marker.appendChild(empty); return; }
      // Chaque ligne est un lien (js/toc-links.js) : un clic, ou Entrée sur la ligne atteinte au clavier, amène le titre en haut de la zone de lecture. Le titre est celui de
      // ce rang parmi les titres de ce document : `headings` garde les éléments eux-mêmes, que la mise en page de la Lecture déplace (feuilles, sections) sans les copier.
      listed.forEach(({ entry, index }) => {
        const line = document.createElement('div'); line.className = 'toc-entry toc-level-' + entry.level;
        // La mise en forme du style de Word (retrait, espaces, corps, interligne, gras) : les mêmes points que dans l'éditeur et le PDF (TocOptions.wordLevel).
        const look = TocOptions.wordLevel(options, entry.level);
        if (look) {
          const px = 96 / 72;
          line.style.cssText = 'margin-left:' + (look.indent * px) + 'px;padding:0;margin-top:' + (look.before * px) + 'px;margin-bottom:' + (look.after * px) + 'px;'
            + (look.size ? 'font-size:' + look.size + 'pt;' : '') + (look.bold ? 'font-weight:700;' : '') + (look.font ? 'font-family:' + look.font + ';' : '')
            + 'line-height:' + (Math.round((look.line || 1) * WordLayout.naturalLineOf(look.font || getComputedStyle(marker).fontFamily) * 1000) / 1000) + ';';
        }
        line.appendChild(TocLinks.link(entry.text, () => headings[index], { focusable: true }));
        marker.appendChild(line);
      });
    });
  }
  // Une pièce jointe se dessine quand Grist ne dit pas qu'elle n'est pas une image (info inconnue : comme avant, tenue pour une image).
  const isDrawable = info => !info || info.isImage;
  // Le message qui prend la place d'une pièce jointe qui n'est pas une image (PDF, Word…) à la Lecture et dans tous les exports : en italique, le nom du fichier. Rien d'autre ne change.
  function attachmentNotice(info, id) {
    const notice = document.createElement('em');
    notice.className = 'attachment-notice';
    notice.textContent = I18n.t('reader.attachmentNotImage', { name: (info && info.fileName) || '#' + id });
    return notice;
  }
  async function resolveVariableImages(wrapper, tableId, record) {
    // Rattache le placeholder <img.editor-image> à la bonne pièce jointe pour que hydrateAttachmentImages lui pose un vrai src ; le retire s'il n'y
    // en a aucune.
    const nodes = Array.from(wrapper.querySelectorAll('img.editor-image[data-var-table]'));
    await Promise.all(nodes.map(async img => {
      const table = img.getAttribute('data-var-table');
      const column = img.getAttribute('data-var-column');
      let ids = [];
      try { ids = await Variables.resolveAttachmentIds(table, column, tableId, record, loopOpts(LoopRules.bindingOf(img))); }
      catch (e) { ids = []; }
      if (!ids.length) { img.remove(); return; }
      // La première pièce jointe qui est une image : un PDF ou un Word n'en est pas une, le cadre est alors remplacé par un petit message qui dit le nom du fichier.
      const infos = await GristAPI.getAttachmentInfos(ids);
      const shown = ids.find(id => isDrawable(infos.get(Number(id))));
      if (shown === undefined) { img.replaceWith(attachmentNotice(infos.get(Number(ids[0])), ids[0])); return; }
      // data-var-table/-column/-key restent posés : c'est le marqueur que pdf-export.js:pdfImageFromNode lit pour choisir `fit` (boîte fixe, image
      // mise à l'échelle sans déformation) plutôt que `width` seul.
      img.dataset.source = 'attachment';
      img.dataset.attachmentId = String(shown);
      img.style.objectFit = 'contain';
    }));
  }
  async function resolveQrCodes(wrapper, tableId, record) {
    // QR codes dont le texte contient une colonne (js/qr-code.js) : dessinés ici pour la ligne affichée, avec la ligne du tour dans une zone
    // répétée ; sans valeur, le QR code disparaît comme une image sans pièce jointe. Celui d'un texte seul est déjà une image du modèle.
    const nodes = Array.from(wrapper.querySelectorAll('img.editor-image[data-qr-text]')).filter(QrCode.needsImage);
    await Promise.all(nodes.map(img => QrCode.resolveImage(img, tableId, record, loopOpts(LoopRules.bindingOf(img)))));
  }
  async function resolveAltTexts(wrapper, tableId, record) {
    // Les textes alternatifs qui nomment une colonne (js/alt-text.js : « Photo de #Prénom ») : rendus pour la ligne affichée, avec la ligne du tour dans une zone répétée. Une image ou un objet
    // sans colonne dans son texte n'est pas touché.
    const nodes = Array.from(wrapper.querySelectorAll('img.editor-image[alt], .pp-free-frame[data-ff-alt]')).filter(AltText.hasColumnsIn);
    await Promise.all(nodes.map(el => AltText.resolveElement(el, tableId, record, loopOpts(LoopRules.bindingOf(el)))));
  }
  async function resolveCharts(wrapper, tableId, record) {
    // Graphiques de la page (js/chart-entry.js, extensions/graphique/chart-block.js) : dessinés ici pour la ligne affichée (dans une zone répétée, le même à chaque tour) ; sans ligne à
    // tracer, le graphique disparaît comme une image sans pièce jointe, supprimé dans Grist - ou sans l'extension qui les dessine - il laisse une note. Ils n'ont jamais d'image dans le modèle.
    const nodes = Array.from(wrapper.querySelectorAll('img.editor-image[data-chart-section], img.editor-image[data-chart-spec]')).filter(ChartEntry.needsImage);
    await Promise.all(nodes.map(img => ChartEntry.resolveImage(img, tableId, record)));
  }
  async function resolveSlideBlocks(wrapper, tableId, record, stale) {
    // Les diapositives posées en bloc qui parlent d'une ligne (une variable, une puce, une condition : js/slide-copies.js, `slideSource`) : redessinées pour la ligne affichée, leurs valeurs comprises - dans une
    // zone répétée, la même à chaque tour, comme un graphique. Le HTML de la diapositive est résolu comme celui d'un export (preview), puis dessiné par l'extension « diapositives » ; sans elle, le bloc garde la photo de l'éditeur.
    if (!wrapper.querySelector('img.editor-image[data-slide-source]')) return;
    await SlideCopies.fillBlocks(wrapper, html => preview(html, tableId, record), stale);
  }
  function formatTodayDate(setting) {
    // Chips intelligents : date du jour, heure actuelle, email et nom de la personne connectée. Des valeurs calculées, jamais liées à une colonne
    // Grist : résolues à chaque rendu, sans recherche de ligne ni de table liée. `.footnote-ref-marker` n'a pas besoin de l'être ici : son numéro
    // vient du compteur CSS, déjà juste à l'écran.
    // Le jour de l'appareil, dans le réglage de la puce (`data-chip-date`, VariableFormat.chipDateFormat : préréglage, jour / mois / année, « Lettres », comme une bulle sur une colonne Date) ; sans réglage - ou
    // avec un réglage que ce widget ne lit pas - « 12/09/2026 », comme avant ce réglage.
    return VariableFormat.chipDateText(new Date(), setting);
  }
  function formatNowTime(style) {
    // L'heure de l'appareil, dans l'écriture de la puce (`data-chip-time`, une clé de VariableFormat.TIME_STYLES : « 14:30 », « 2:30 PM », « 2:30pm »...) ; sans réglage - ou avec un
    // réglage que ce widget ne connaît pas - sur 24 heures, comme avant ce réglage.
    const now = new Date();
    const clock = { hour: now.getHours(), minute: now.getMinutes() };
    return VariableFormat.timeText(clock, style) || VariableFormat.timeText(clock, 'colon');
  }
  async function userChipText(read, unavailableKey) {
    // Le texte d'un chip qui lit la personne connectée (email, nom) : la valeur lue ou, si elle ne se lit pas (réseau, portée du jeton insuffisante,
    // lecteur Grist) ou que Grist n'en donne aucune, le repli visuel d'une #Variable cassée - jamais un blocage du reste du rendu.
    try {
      const text = await read();
      if (text) return { text, isError: false };
    } catch (e) { /* repli ci-dessous */ }
    return { text: I18n.t(unavailableKey), isError: true };
  }
  // Les réglages d'une puce lus sur son élément : `time` (`data-chip-time`), `date` (`data-chip-date`), `emoji` (`data-chip-emoji`), `appName` (`data-chip-app`) et `appFallback` (`data-chip-fallback`) ; chacun n'a de sens que pour sa puce (smartChipValue).
  const chipSettingsOf = chip => ({
    time: chip.getAttribute('data-chip-time'), date: chip.getAttribute('data-chip-date'), emoji: chip.getAttribute('data-chip-emoji'),
    appName: chip.getAttribute('data-chip-app'), appFallback: chip.getAttribute('data-chip-fallback'),
  });
  async function smartChipValue(kind, settings) {
    // La valeur d'une puce d'après son genre (date, heure, email, nom, smiley) : { text, isError }. Partagée par le document (resolveSmartChips) et par les
    // champs texte à bulles (fieldText). `settings` : ses réglages (chipSettingsOf). `time` : l'écriture de l'heure d'une puce « Heure actuelle » (`data-chip-time`). `date` : celle de la date d'une puce
    // « Date du jour » (`data-chip-date`). `emoji` : le smiley d'une puce « Smiley » (`data-chip-emoji`, js/emoji-chip.js), écrit tel quel comme un emoji tapé ; un smiley illisible donne le smiley d'origine.
    // `appName`, `appFallback` : le nom et le texte sans l'app d'une puce « Valeur d'une app » (js/app-values.js) : la valeur que l'app qui demande ce rendu a envoyée sous ce nom, sinon le texte sans l'app (vide : rien).
    const { time, date, emoji, appName, appFallback } = settings || {};
    if (kind === 'date') return { text: formatTodayDate(date), isError: false };
    if (kind === EmojiChip.KIND) return { text: EmojiChip.normalize(emoji), isError: false };
    if (kind === AppValues.KIND) return { text: AppValues.textOf(appName, appFallback), isError: false };
    if (kind === 'time') return { text: formatNowTime(time), isError: false };
    if (kind === 'email') return userChipText(() => GristAPI.getCurrentUserEmail(), 'reader.emailUnavailable');
    if (kind === 'name') return userChipText(() => GristAPI.getCurrentUserName(), 'reader.nameUnavailable');
    return { text: '', isError: false };
  }
  // Le rang du tour que la zone répétée a donné à la puce « N° de ligne » (js/loop-rules.js:itemBinding) ; hors de toute zone, ou dans une zone dont la
  // boucle ne trouve plus sa source et qui reste affichée une fois : 1.
  function rowNumberValue(chip) {
    const binding = LoopRules.bindingOf(chip);
    return { text: String(binding && binding.turn ? binding.turn : 1), isError: false };
  }
  // Le texte d'une puce du document : une puce intelligente d'après son genre, une pastille « @ » d'après la fiche qu'elle désigne (js/mention.js).
  async function chipValue(chip) {
    if (chip.classList.contains('mention-chip')) return Mention.resolve(Mention.attrsOf(chip));
    const kind = chip.getAttribute('data-chip-kind');
    return kind === 'rowNumber' ? rowNumberValue(chip) : smartChipValue(kind, chipSettingsOf(chip));
  }
  async function resolveSmartChips(wrapper) {
    const chips = Array.from(wrapper.querySelectorAll('.smart-chip, .mention-chip'));
    await Promise.all(chips.map(async chip => {
      const { text, isError } = await chipValue(chip);
      const span = document.createElement('span');
      span.textContent = text;
      span.className = 'resolved-var' + (isError ? ' error-msg' : '');
      carryReaderAtom(chip, span);
      // La mise en forme selon la ligne d'une puce (js/conditional-style.js), calculée avant par `prepare` (la pastille « @ » aussi : la mise en forme lit la ligne de la page, pas la fiche qu'elle cite).
      chip.replaceWith(ConditionalStyle.carry(chip, span));
    }));
  }
  function carryReaderAtom(from, to) {
    // Repère de position posé par js/comments.js:buildReaderHtml (commentaires en mode Lecture, lecture seule) : reporté sur la valeur qui remplace
    // la bulle/le chip, pour qu'une sélection qui commence ou finit sur cette valeur retrouve sa place dans le modèle. Absent partout ailleurs
    // (exports).
    if (to && to.nodeType === 1 && from.hasAttribute('data-pp-atom')) to.setAttribute('data-pp-atom', from.getAttribute('data-pp-atom'));
  }
  // La couleur et les traits que la personne a posés sur une puce (la note de bas de page, la case conditionnelle, la bulle d'une variable Oui / Non), lus sur les éléments qui l'enveloppent dans
  // le HTML résolu - le <span style> de la couleur et du surlignage, <u>, <s> : ce que l'éditeur relève sur les marques du nœud (js/editor-nodes.js:showTextMarks).
  // Les enveloppes se remontent jusqu'au premier bloc ; un lien se traverse sans rien donner (son soulignement est celui de la feuille de style, pas une
  // marque). Rend { color, lines } : `color` celle de l'enveloppe la plus proche qui en pose une (null sinon), `lines` parmi « underline » et « line-through ».
  const MARK_WRAPPERS = new Set(['SPAN', 'U', 'S', 'STRIKE', 'DEL', 'STRONG', 'B', 'EM', 'I', 'MARK', 'A', 'SUB', 'SUP']);
  const NO_OWN_COLOR = /^(inherit|initial|unset|revert|currentcolor)$/i;
  function textMarksOf(el) {
    let color = null;
    const lines = new Set();
    for (let up = el.parentElement; up && MARK_WRAPPERS.has(up.tagName); up = up.parentElement) {
      if (!color && up.style.color && !NO_OWN_COLOR.test(up.style.color)) color = up.style.color;
      const decoration = up.style.textDecorationLine || up.style.textDecoration || '';
      if (up.tagName === 'U' || /underline/.test(decoration)) lines.add('underline');
      if (/^(S|STRIKE|DEL)$/.test(up.tagName) || /line-through/.test(decoration)) lines.add('line-through');
    }
    return { color, lines: ['underline', 'line-through'].filter(line => lines.has(line)) };
  }
  // La Lecture garde le vert du renvoi d'une note de bas de page (css/editor-v2.css, `.footnote-ref-marker`), sauf quand la personne a posé une couleur sur lui : la feuille
  // de style la relit sur `--pp-note-color`. Son souligné, son barré et son surlignage se dessinent déjà : le renvoi est un <sup> en ligne, qui reçoit ceux des marques qui
  // l'entourent. Le PDF et le Word lisent la couleur sur ces mêmes enveloppes.
  function carryNoteColors(wrapper) {
    wrapper.querySelectorAll('.footnote-ref-marker').forEach(note => {
      const { color } = textMarksOf(note);
      if (color) note.style.setProperty('--pp-note-color', color);
    });
  }
  function checkboxNode(checked, style) {
    // Case à cocher d'une variable Oui / Non (format { type: 'bool', style } d'un style de case, VariableFormat) : un <span
    // class="resolved-checkbox"> qui garde le caractère ☑ / ☐ comme texte (copier-coller, lecteur d'écran, et le Word ou l'Excel qui n'ont rien
    // d'autre à lire), dessiné par css/editor-v2.css dans la couleur de la case. Cette couleur est posée en ligne, comme celle d'un texte coloré :
    // c'est elle que lisent le PDF (js/pdf-export.js:inlineRuns), le Word et l'Excel, jamais la feuille de style. L'e-mail écrit « [x] » / « [ ] »
    // (js/mailto-export.js).
    const box = document.createElement('span');
    box.className = 'resolved-checkbox';
    box.setAttribute('data-checked', checked ? 'true' : 'false');
    box.setAttribute('data-checkbox-style', style);
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', I18n.t(checked ? 'varFmt.boolChecked' : 'varFmt.boolUnchecked'));
    box.style.color = VariableFormat.checkboxColor(checked, style);
    box.textContent = checked ? VariableFormat.CHECKED_BOX : VariableFormat.UNCHECKED_BOX;
    return box;
  }
  function valueNode(text, format, className) {
    // Le nœud d'une valeur résolue : un <span> de texte ; pour une bulle réglée sur un style de case, chaque ☑ / ☐ du texte (une liste de valeurs en
    // a plusieurs : « ☑, ☐ ») devient une vraie case. `className` : celle du <span> (« resolved-var », avec « error-msg » pour une erreur) ; les
    // en-têtes et pieds n'en portaient aucune et n'en prennent pas.
    const span = document.createElement('span');
    if (className) span.className = className;
    const style = VariableFormat.boolStyle(format);
    if (style !== 'text' && !(className && className.indexOf('error-msg') !== -1)) {
      const { CHECKED_BOX, UNCHECKED_BOX } = VariableFormat;
      const split = new RegExp('([' + CHECKED_BOX + UNCHECKED_BOX + '])');
      if (split.test(text)) {
        String(text).split(split).forEach(part => {
          if (part === CHECKED_BOX || part === UNCHECKED_BOX) span.appendChild(checkboxNode(part === CHECKED_BOX, style));
          else if (part) span.appendChild(textWithBreaks(part));
        });
        return span;
      }
    }
    // Un séparateur à retour à la ligne (VariableFormat.LINE_BREAK, posé par LoopRules.joinValues et VariableFormat.listText) : un <br> à sa place ; une valeur sans lui ne change pas.
    if (String(text).indexOf(VariableFormat.LINE_BREAK) !== -1) span.appendChild(textWithBreaks(text));
    else span.textContent = text;
    return span;
  }
  async function attachmentImages(ids) {
    // Résout un badge #Variable en texte, ou en <img> si la colonne est de type Attachments ; les <img> produites réutilisent les classes/attributs
    // déjà lus par GristAPI.hydrateAttachmentImages, appelé juste après. Une pièce jointe qui n'est pas une image devient le message qui dit son nom (attachmentNotice).
    const frag = document.createDocumentFragment();
    const infos = await GristAPI.getAttachmentInfos(ids);
    ids.forEach(id => {
      if (!isDrawable(infos.get(Number(id)))) { frag.appendChild(attachmentNotice(infos.get(Number(id)), id)); return; }
      const img = document.createElement('img');
      img.className = 'editor-image';
      img.dataset.source = 'attachment';
      img.dataset.attachmentId = String(id);
      // Largeur par défaut explicite (même valeur que l'insertion normale) : cette image n'existe qu'au moment de la résolution, donc sans elle une
      // photo haute résolution s'afficherait à sa pleine largeur intrinsèque, plus grande qu'un logo n'a besoin de l'être.
      img.style.width = '320px';
      frag.appendChild(img);
    });
    return frag;
  }
  // Le texte « Si aucune ligne » d'une boucle dans la phrase (js/loop-rules.js:emptyInlineNode) est un champ à variables : ses bulles sont lues ici, pour la ligne de la bulle
  // en boucle, comme celles du corps - leur sinon d'abord, puis leur condition, leur boucle dans la phrase et leur format. Dans un champ texte (`textOpts`, cf. fieldText) les
  // puces s'écrivent aussi : le tour de ses puces est déjà fait, celui-ci n'y était pas. Hors d'un champ, resolveSmartChips les lit avec le reste du document.
  async function resolveEmptyLoopText(node, tableId, record, loopCtx, textOpts) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE || !node.querySelector(BADGE_SELECTOR + ', .smart-chip')) return;
    await VariableOtherwise.resolve(node, tableId, record);
    await Promise.all(Array.from(node.querySelectorAll(BADGE_SELECTOR)).map(async inner => {
      const { node: value } = await resolveBadgeNode(inner, tableId, record, parseBadgeFormat(inner), loopCtx, textOpts);
      putValue(inner, value);
    }));
    if (!textOpts) return;
    for (const chip of Array.from(node.querySelectorAll('.smart-chip'))) {
      let text = '';
      try { text = (await smartChipValue(chip.getAttribute('data-chip-kind'), chipSettingsOf(chip))).text; } catch (e) { /* une puce illisible donne un texte vide */ }
      chip.replaceWith(document.createTextNode(text));
    }
  }
  async function resolveInlineLoop(badge, table, column, tableId, record, format, loopCtx, textOpts) {
    // Bulle en boucle « dans la phrase » (js/loop-rules.js) : ses valeurs pour chaque ligne retenue, jointes par les séparateurs de la boucle (les
    // images d'une colonne Pièces jointes, à la suite). Null sans boucle, ou si la boucle ne trouve plus sa source : résolution ordinaire. `textOpts` :
    // les options de lecture d'un champ texte (Variables.formatValue : `rawNumbers`), cf. fieldText.
    const loop = LoopRules.inlineLoopOf(badge);
    if (!loop) return null;
    try {
      if (GristAPI.getColumnType(table, column) === 'Attachments') {
        const ids = [];
        const res = await LoopRules.resolveInline(badge, loop, tableId, record, loopCtx, async binding => {
          const found = await Variables.resolveAttachmentIds(table, column, tableId, record, loopOpts(binding));
          ids.push(...found);
          return found.length ? 'x' : '';
        });
        if (!res) return null;
        if (res.node) await resolveEmptyLoopText(res.node, tableId, record, loopCtx, textOpts);
        return { node: res.node || await attachmentImages(ids), isError: false };
      }
      const res = await LoopRules.resolveInline(badge, loop, tableId, record, loopCtx,
        binding => Variables.resolveVariable(table, column, tableId, record, format, Object.assign({}, textOpts, loopOpts(binding))));
      if (!res) return null;
      if (res.node) {
        await resolveEmptyLoopText(res.node, tableId, record, loopCtx, textOpts);
        return { node: res.node, isError: false };
      }
      return { node: valueNode(res.text, format, 'resolved-var'), isError: false };
    } catch (e) {
      console.error('[ReaderMode] échec de la boucle d\'une variable', e);
      return null;
    }
  }
  async function resolveBadgeNode(badge, tableId, record, format, loopCtx, textOpts) {
    // La valeur de la bulle, puis son texte « Avant » / « Après » : une seule porte pour la Lecture et pour tous les exports (un calcul n'en a pas).
    // `textOpts` : les options de lecture d'un champ texte (fieldText), rien pour le corps d'un modèle.
    const resolved = await resolveBadgeValue(badge, tableId, record, format, loopCtx, textOpts);
    if (!isCalcBadge(badge)) withAffixes(badge, resolved.node, resolved.isError);
    return resolved;
  }
  async function resolveBadgeValue(badge, tableId, record, format, loopCtx, textOpts) {
    const binding = LoopRules.bindingOf(badge);
    // La condition d'abord, pour une variable comme pour un calcul : un calcul caché n'est pas évalué, son erreur éventuelle ne remonte nulle part (le contrôle d'avant lot).
    if (!(await badgeConditionHolds(badge, tableId, record, binding))) return { node: document.createTextNode(''), isError: false };
    // Bulle « Calcul » (js/variable-calc.js) : le résultat de sa formule, avec la ligne du tour quand elle est dans une zone répétée - comme une
    // bulle de variable de cette table.
    if (isCalcBadge(badge)) {
      const { text, isError } = await Variables.resolveCalcResult(badge.getAttribute('data-formula') || '', tableId, record, format, loopOpts(binding));
      const span = document.createElement('span'); span.textContent = text; span.className = 'resolved-var' + (isError ? ' error-msg' : '');
      return { node: span, isError };
    }
    const table = badge.getAttribute('data-table');
    const column = badge.getAttribute('data-column');
    const inline = await resolveInlineLoop(badge, table, column, tableId, record, format, loopCtx, textOpts);
    if (inline) return inline;
    const isAttachments = GristAPI.getColumnType(table, column) === 'Attachments';
    if (isAttachments) {
      let ids = [];
      try { ids = await Variables.resolveAttachmentIds(table, column, tableId, record, loopOpts(binding)); }
      catch (e) { return { node: document.createTextNode(''), isError: true }; }
      if (!ids.length) return { node: document.createTextNode(''), isError: false };
      return { node: await attachmentImages(ids), isError: false };
    }
    try {
      // isError vient de Variables.resolveVariableResult, jamais des premiers mots du texte : le message d'erreur suit la langue de l'interface.
      const { text, isError } = await Variables.resolveVariableResult(table, column, tableId, record, format, Object.assign({}, textOpts, loopOpts(binding)));
      return { node: valueNode(text, format, 'resolved-var' + (isError ? ' error-msg' : '')), isError };
    } catch (e) {
      const span = document.createElement('span'); span.textContent = I18n.t('variables.error.generic', { message: e.message }); span.className = 'resolved-var error-msg';
      return { node: span, isError: true };
    }
  }
  // Ce que dit une bulle de l'ÉDITEUR pour la ligne `record` de la table `tableId`, sans rien dérouler ni rien écrire dans le document (l'info-bulle de valeur au survol, js/variable-tip.js) :
  // une copie de la bulle, posée dans un nœud à part, suit la même porte que la Lecture (le sinon, la condition, la boucle dans la phrase, le format, les « Avant » / « Après » : resolveBadgeNode).
  // Dans une zone répétée (`opts.root` : le document de l'éditeur, d'où on remonte aux zones qui entourent la bulle - LoopRules.zoneChainOf), elle est lue pour les `opts.max` premiers tours de la zone
  // la plus proche, et pour le premier tour de chaque zone qui l'entoure. Rend { turns, total, zone } - `turns` : une entrée par tour (une seule hors zone), { text } | { empty } | { hidden } (sa
  // condition n'est pas remplie, sans sinon) | { error: texte } | { files: n } (pièces jointes), avec `otherwise` quand le sinon a pris la place ; `total` : les tours de la zone ; `zone` :
  // { repeat, nested } ou null hors zone (ou quand la boucle ne trouve plus sa source : la Lecture écrit alors la bulle comme une bulle ordinaire) ; `turns` vide (zone sans aucune ligne, `empty` : le choix
  // « Si aucune ligne » de la boucle) quand la Lecture n'écrirait pas la bulle du tout. Les tables se lisent dans une passe partagée de 10 s (GristAPI.withSharedReadPass).
  const PEEK_FRESH_MS = 10000;
  async function peek(badge, tableId, record, opts) {
    const root = opts && opts.root;
    const max = (opts && opts.max) || 5;
    const chain = root ? LoopRules.zoneChainOf(badge, root) : [];
    return GristAPI.withSharedReadPass(async () => {
      const loopCtx = LoopRules.createContext();
      let binding = null;
      let bindings = [null];
      let total = 1;
      let zone = null;
      for (let i = 0; i < chain.length; i++) {
        const { loop } = chain[i];
        const scope = LoopRules.scopeFor(loop, binding && binding.rows, tableId, record);
        let found;
        try { found = await LoopRules.iterate(loop, scope.tableId, scope.record, loopCtx); } catch (e) { found = { error: 'read' }; }
        if (found.error) { zone = null; break; }
        const last = i === chain.length - 1;
        zone = last ? { repeat: loop.repeat, nested: chain.length > 1 } : null;
        if (!found.items.length) return { turns: [], total: 0, zone: { repeat: loop.repeat, nested: i > 0, outer: !last }, empty: loop.empty };
        if (!last) { binding = LoopRules.itemBinding(loop, found.items[0], binding, 1); bindings = [binding]; continue; }
        bindings = found.items.slice(0, max).map((item, k) => LoopRules.itemBinding(loop, item, binding, k + 1));
        total = found.items.length;
      }
      const turns = await Promise.all(bindings.map(turn => peekTurn(badge, tableId, record, turn, loopCtx)));
      return { turns, total, zone };
    }, PEEK_FRESH_MS);
  }
  async function peekTurn(badge, tableId, record, binding, loopCtx) {
    const holder = document.createElement('span');
    const copy = badge.cloneNode(false);
    holder.appendChild(copy);
    LoopRules.bindElement(copy, binding);
    const calc = isCalcBadge(copy);
    const hasOtherwise = !calc && (copy.hasAttribute('data-otherwise-key') || copy.hasAttribute('data-otherwise'));
    const before = copy.getAttribute('data-table') + '.' + copy.getAttribute('data-column');
    if (!hasOtherwise && copy.hasAttribute('data-condition') && !(await badgeConditionHolds(copy, tableId, record, binding))) return { hidden: true };
    try {
      if (hasOtherwise) await VariableOtherwise.resolve(holder, tableId, record);
      let failed = null;
      await Promise.all(Array.from(holder.querySelectorAll(BADGE_SELECTOR)).map(async inner => {
        const { node, isError } = await resolveBadgeNode(inner, tableId, record, parseBadgeFormat(inner), loopCtx);
        if (isError && !failed) failed = node.textContent;
        inner.replaceWith(node);
      }));
      if (failed) return { error: failed };
      const via = hasOtherwise && (!holder.contains(copy) || copy.getAttribute('data-table') + '.' + copy.getAttribute('data-column') !== before);
      const text = plainText(holder).trim();
      const files = holder.querySelectorAll('img').length;
      const turn = !text && files ? { files } : text ? { text } : { empty: true };
      if (via) turn.otherwise = true;
      return turn;
    } catch (e) {
      return { error: I18n.t('variables.error.generic', { message: e.message }) };
    }
  }
  async function expandedWrapper(htmlContent, tableId, record, onPivot) {
    // Le document tel que preview() le déroule avant de remplacer les bulles : les zones répétées (leurs copies comprises) et les conditions de bloc,
    // de valeur et de case résolues, le sinon des bulles basculé. Partagé avec splitBadges.
    // Une image d'un autre site perd son `src` avant d'entrer dans la page (js/external-images.js:setAside) : un nœud qui y entre charge son image, même détaché, et aucun export ne télécharge plus ces images.
    const cleanHtml = await ExternalImages.setAside(HtmlSanitize.clean(htmlContent));
    const wrapper = document.createElement('div'); Dom.setMarkup(wrapper, cleanHtml);
    // Le PDF, le Word et l'Excel sortent le document comme la Lecture, suggestions du suivi acceptées, mais sans teinte : le texte supprimé n'y est
    // plus, le texte ajouté s'y écrit comme le reste. Le modèle garde ses suggestions en attente.
    applyAcceptedView(wrapper, cleanHtml, { tint: false });
    // Cf. commentaire équivalent dans render() : les types de colonnes à jour, nécessaires pour que resolveBadgeNode détecte correctement une colonne
    // Attachments. Pas refreshSchema : il relisait chaque table du document en entier pour chaque ligne exportée (1,4 million de cases pour un PDF
    // d'une seule ligne dans un document de 40 tables de 2 000 lignes, autant pour chaque ligne d'un lot), pour une liste de colonnes que l'export
    // n'utilise pas.
    await GristAPI.refreshColumnTypes().catch(() => {});
    // Mêmes zones répétées que le mode Lecture (cf. render()), avant de lister les bulles : les copies en font partie.
    const loopCtx = LoopRules.createContext();
    await LoopRules.expandZones(wrapper, tableId || lastCurrentTableId, record, loopCtx);
    await PivotZones.expand(wrapper, tableId || lastCurrentTableId, record, loopCtx, onPivot);
    await resolveConditionalNodes(wrapper, tableId || lastCurrentTableId, record);
    return { wrapper, loopCtx };
  }
  async function splitBadges(parts, tableId, record) {
    // Les bulles réglées « Un document par valeur » (format.list.perValue, js/variable-list.js) que l'export de cette ligne trouvera dans ces
    // morceaux de HTML (le corps, les quatre zones d'en-tête et de pied) : celles qui restent après les zones répétées et les conditions de bloc, de
    // valeur et de case, que leur propre condition laisse écrire, et qui ne sont ni dans une zone répétée ni en boucle « dans la phrase » (le tour y
    // donne déjà la valeur). Un morceau sans le mot « perValue » n'est même pas lu. Retourne [{ table, column, format }], dans l'ordre du document.
    const found = [];
    for (const part of parts) {
      if (!part || part.indexOf('perValue') === -1) continue;
      const { wrapper } = await expandedWrapper(part, tableId, record);
      for (const badge of wrapper.querySelectorAll('.var-badge')) {
        const format = parseBadgeFormat(badge);
        if (!format || !format.list || format.list.perValue !== true) continue;
        const binding = LoopRules.bindingOf(badge);
        if (binding || badge.hasAttribute('data-loop')) continue;
        if (!(await badgeConditionHolds(badge, tableId || lastCurrentTableId, record, binding))) continue;
        found.push({ table: badge.getAttribute('data-table'), column: badge.getAttribute('data-column'), format });
      }
    }
    return found;
  }
  async function preview(htmlContent, tableId, record, onBadge) {
    // `onBadge(badge, binding)` (facultatif, js/xlsx-export.js) : appelé pour chaque bulle après le déroulé des zones répétées et avant qu'elle soit
    // remplacée par sa valeur, avec la ligne du tour qu'elle suit (null hors zone) ; le fichier Excel y repère les cases qui ne contiennent qu'un
    // nombre ou qu'une date. Il s'exécute d'un trait jusqu'à son premier `await` pendant que le parcours démarre : toutes les bulles sont alors
    // encore en place. `onBadge.onPivot(info)` (facultatif, la même fonction porte les deux) : appelé pour chaque tableau croisé que le document écrit (PivotZones.nativeInfo), pour le vrai tableau croisé du fichier Excel.
    const { wrapper, loopCtx } = await expandedWrapper(htmlContent, tableId, record, onBadge && onBadge.onPivot);
    const badges = wrapper.querySelectorAll(BADGE_SELECTOR);
    await Promise.all(Array.from(badges).map(async badge => {
      const format = parseBadgeFormat(badge);
      if (onBadge) await onBadge(badge, LoopRules.bindingOf(badge));
      const { node } = await resolveBadgeNode(badge, tableId || lastCurrentTableId, record, format, loopCtx);
      putValue(badge, node);
    }));
    LoopRules.removeHiddenBlocks(wrapper);
    await resolveVariableImages(wrapper, tableId || lastCurrentTableId, record);
    await resolveQrCodes(wrapper, tableId || lastCurrentTableId, record);
    await resolveAltTexts(wrapper, tableId || lastCurrentTableId, record);
    await resolveCharts(wrapper, tableId || lastCurrentTableId, record);
    await resolveSmartChips(wrapper);
    await resolveSlideBlocks(wrapper, tableId || lastCurrentTableId, record);
    await GristAPI.hydrateAttachmentImages(wrapper);
    // Une vidéo de document (js/video-frame.js) devient un rectangle gris 16/9 qui porte son titre, cliquable : un tableau d'une case, que tous les formats savent écrire.
    VideoFrame.forExport(wrapper);
    // Le style de chaque niveau de titre (js/heading-styles.js) : en ligne sur les <h1> à <h6>, que le PDF, le Word, le HTML et le PowerPoint lisent comme celui d'un texte.
    HeadingStyles.apply(wrapper);
    return wrapper.innerHTML;
  }
  async function inspect(htmlContent, tableId, record) {
    // Ce qui serait faux dans le document de cette ligne (le contrôle d'avant lot, js/batch-precheck.js) : les mêmes bulles que preview(), lues une à une, mais ni images, ni codes QR, ni graphiques
    // ni mise en page - de quoi parcourir toutes les lignes d'un lot sans fabriquer un seul PDF. Rend { errors, broken, images, seen, known } :
    //  - errors : les bulles dont la valeur serait un message d'erreur dans le document (ligne introuvable, calcul faux) : [{ key, text, calc? }] - `key` est le nom de la variable, ou la formule d'un calcul (`calc` vrai) ;
    //  - broken : les variables cassées - colonne, table ou chemin disparus (Variables.badgeProblem, le rouge de l'éditeur) : le document les écrit vides, sans un mot - : [{ key, reason }], une fois par variable ;
    //  - images : les pièces jointes de colonne ou d'image de variable que le document ne dessinerait pas : [{ key, id, name, reason }], reason `notImage` (la pièce n'est pas une image : une note à
    //    sa place, avec son nom) ou `unknown` (aucune fiche de cette pièce dans la table des pièces jointes de Grist : supprimée... ou table illisible, ce que seul le total dit - cf. seen et known) ;
    //  - seen / known : combien de pièces jointes la ligne appelle, et combien ont une fiche. Aucune fiche pour aucune pièce dans tout le lot : la table est illisible, `unknown` ne prouve rien.
    // Une bulle que sa condition cache, un champ vide ou une colonne sans image ne sont pas des problèmes : le document les écrit sans rien (ce que la personne a voulu). Tant que le schéma n'est pas lu
    // (aucune table connue), rien n'est dit « cassé ».
    const { wrapper, loopCtx } = await expandedWrapper(htmlContent, tableId, record);
    const table = tableId || lastCurrentTableId;
    // Un tableau croisé qui ne se lit pas (table disparue, plus de ligne liée à la page) ou dont une case dit son erreur : le document l'écrit comme à la Lecture, le contrôle le dit une fois par tableau (js/pivot-zones.js:noteProblem).
    const errors = (loopCtx.pivotProblems || []).map(problem => ({ key: problem.name, text: problem.text, pivot: true }));
    const broken = [];
    const images = [];
    let seen = 0;
    let known = 0;
    const noteBroken = (varTable, varColumn) => {
      if (!GristAPI.getTables().length) return false;
      const reason = Variables.badgeProblem(varTable, varColumn);
      if (!reason) return false;
      const key = varTable + '.' + varColumn;
      if (!broken.some(b => b.key === key)) broken.push({ key, reason });
      return true;
    };
    const noteAttachments = async (key, ids) => {
      const infos = await GristAPI.getAttachmentInfos(ids);
      ids.forEach(id => {
        seen++;
        const info = infos.get(Number(id));
        if (!info) { images.push({ key, id, name: '#' + id, reason: 'unknown' }); return; }
        known++;
        if (!info.isImage) images.push({ key, id, name: info.fileName || '#' + id, reason: 'notImage' });
      });
    };
    await Promise.all(Array.from(wrapper.querySelectorAll(BADGE_SELECTOR)).map(async badge => {
      const varTable = badge.getAttribute('data-table');
      const varColumn = badge.getAttribute('data-column');
      const key = varTable + '.' + varColumn;
      const binding = LoopRules.bindingOf(badge);
      if (isCalcBadge(badge)) {
        const { node, isError } = await resolveBadgeNode(badge, table, record, parseBadgeFormat(badge), loopCtx);
        if (isError) errors.push({ key: badge.getAttribute('data-formula') || key, text: node.textContent, calc: true });
        return;
      }
      if (!(await badgeConditionHolds(badge, table, record, binding))) return;
      if (noteBroken(varTable, varColumn)) return;
      if (GristAPI.getColumnType(varTable, varColumn) === 'Attachments') {
        let ids = [];
        try { ids = await Variables.resolveAttachmentIds(varTable, varColumn, table, record, loopOpts(binding)); }
        catch (e) { errors.push({ key, text: I18n.t('variables.error.failed', { table: varTable, column: varColumn }) }); return; }
        if (ids.length) await noteAttachments(key, ids);
        return;
      }
      const { node, isError } = await resolveBadgeNode(badge, table, record, parseBadgeFormat(badge), loopCtx);
      if (isError) errors.push({ key, text: node.textContent });
    }));
    await Promise.all(Array.from(wrapper.querySelectorAll('img.editor-image[data-var-table]')).map(async img => {
      const varTable = img.getAttribute('data-var-table');
      const varColumn = img.getAttribute('data-var-column');
      const key = varTable + '.' + varColumn;
      if (noteBroken(varTable, varColumn)) return;
      let ids = [];
      try { ids = await Variables.resolveAttachmentIds(varTable, varColumn, table, record, loopOpts(LoopRules.bindingOf(img))); }
      catch (e) { errors.push({ key, text: I18n.t('variables.error.failed', { table: varTable, column: varColumn }) }); return; }
      if (ids.length) await noteAttachments(key, ids);
    }));
    return { errors, broken, images, seen, known };
  }
  // Un champ texte (Objet, À, Cc, Cci, nom du PDF) dont une bulle porte un réglage ou qui a une puce, enregistré en HTML (js/field-codec.js) : chaque
  // bulle devient son texte pour la ligne `record` - condition, autres attributs, boucle dans la phrase, liste, format de nombre ou de date comme dans le
  // corps d'un modèle (resolveBadgeNode) -, chaque puce sa valeur du moment (smartChipValue), chaque pastille « @ » le nom de sa fiche (Mention.resolve), le texte autour reste tel quel. Les champs gardent leurs
  // règles d'avant : un nombre, un zéro et un Oui / Non s'écrivent tels que Grist les stocke (`rawNumbers`, Variables.formatValue), sauf si la bulle
  // choisit son format. `valueText` (facultatif) : ce qui se fait de la valeur de chaque bulle ou puce avant de la poser (les caractères interdits d'un
  // nom de fichier). Une image (colonne Pièces jointes) ne s'écrit pas : rien.
  async function fieldText(html, tableId, record, valueText) {
    const wrapper = document.createElement('div');
    Dom.setMarkup(wrapper, HtmlSanitize.clean(html));
    const loopCtx = LoopRules.createContext();
    // Une bulle à sinon : celle de sa condition remplie, ou la variable de son sinon (js/variable-otherwise.js), avant de lire les bulles.
    await VariableOtherwise.resolve(wrapper, tableId || lastCurrentTableId, record);
    const atoms = wrapper.querySelectorAll(BADGE_SELECTOR + ', .smart-chip, .mention-chip');
    await Promise.all(Array.from(atoms).map(async atom => {
      let text = '';
      try {
        // Une pastille « @ » : le nom d'aujourd'hui de la fiche qu'elle cite (« [Fiche introuvable] » quand sa ligne n'existe plus), jamais la ligne de la page.
        if (atom.matches('.mention-chip')) {
          text = (await Mention.resolve(Mention.fieldAttrsOf(atom))).text;
        } else if (atom.matches('.smart-chip')) {
          text = (await smartChipValue(atom.getAttribute('data-chip-kind'), chipSettingsOf(atom))).text;
        } else {
          const { node } = await resolveBadgeNode(atom, tableId || lastCurrentTableId, record, parseBadgeFormat(atom), loopCtx, { rawNumbers: true });
          text = plainText(node);
        }
      } catch (e) { /* une valeur illisible donne un texte vide, jamais un export en échec */ }
      putValue(atom, document.createTextNode(valueText ? valueText(text) : text));
    }));
    return wrapper.textContent;
  }
  // Les caractères qu'un nom de fichier ne peut pas porter, dans la valeur d'une variable.
  const fileSafe = text => String(text || '').replace(/[\\/:*?"<>|]/g, '_');
  // Le nom d'un fichier quand le modèle n'en règle aucun (le champ « Nom du fichier PDF » est vide) : le nom du modèle, puis celui de la ligne - la colonne qui
  // nomme les fiches du « @ » (Mention.labelColumnOf), à défaut le n° de la ligne : « Facture - Dupont ». Il voyage dans `filenameTemplate`, partout où ce
  // gabarit passe (PDF, Word, Excel, ZIP d'un lot...) : le marqueur AUTO_NAME en tête, puis le nom du modèle. Un gabarit réglé par la personne ne commence
  // jamais par lui (caractère invisible, jamais saisi, jamais enregistré).
  const AUTO_NAME = '⁣';
  const autoName = templateName => {
    const name = String(templateName == null ? '' : templateName).replace(/\s+/g, ' ').trim();
    return name ? AUTO_NAME + name : '';
  };
  const isAutoName = filenameTemplate => typeof filenameTemplate === 'string' && filenameTemplate.charAt(0) === AUTO_NAME;
  async function autoFilename(templateName, tableId, record) {
    let label = '';
    try {
      const column = typeof Mention !== 'undefined' ? Mention.labelColumnOf(tableId) : null;
      if (column) label = fileSafe(String(await Variables.resolveVariable(tableId, column, tableId, record, null, { rawNumbers: true })).replace(/\s+/g, ' ').trim()).slice(0, 80).trim();
    } catch (e) { label = ''; }
    return [fileSafe(templateName), label || (record && record.id != null ? String(record.id) : '')].filter(Boolean).join(' - ');
  }
  async function resolveFilename(filenameTemplate, tableId, record) {
    // Le nom d'un fichier : les variables de son modèle remplacées par leur valeur (Variables.replaceTextVariables, comme les champs de l'email), les
    // caractères interdits d'un nom de fichier remplacés par « _ » dans chaque valeur. Une valeur illisible donne un texte vide, jamais un export en
    // échec.
    if (!filenameTemplate) return 'publipostage';
    if (isAutoName(filenameTemplate)) return autoFilename(filenameTemplate.slice(1), tableId, record);
    if (FieldCodec.isRich(filenameTemplate)) return fieldText(filenameTemplate, tableId, record, fileSafe);
    return Variables.replaceTextVariables(filenameTemplate, async m => {
      try { return fileSafe(await Variables.resolveVariable(m.table, m.column, tableId, record, null, { rawNumbers: true })); }
      catch (e) { return ''; }
    });
  }
  return { render, lend, renderInto, useInlineMargins, resolvedHtml, preview, peek, inspect, resolveFilename, autoName, isAutoName, fieldText, splitBadges, computePageBreakOffsets, resolveTocMarkers, trimTrailingBlankBlocks, trailingTypedBreaks, checkboxNode, textMarksOf, readsAllRows: () => displayedReadsAll, showsNoRow: () => noRowShown, slideShown, showSlide };
})();
