// « Coupure à la ligne » : dans un document venu de Word (PageLayout `wordLayout`), la page se coupe ENTRE DEUX LIGNES d'un paragraphe, comme Word, au lieu de renvoyer le paragraphe entier à la
// page suivante. Demande du 09/12 : « les pages ne coupent pas du tout aux mêmes endroits ». Hors d'un tel document, rien ne change : `isCuttable` est faux.
//
// Ce que Word fait, et que ce module décide pour l'éditeur (js/header-footer-preview.js), la Lecture (js/reader-mode.js) et le PDF (js/pdf-export.js) :
//   - les lignes qui tiennent dans la place restante restent sur la page, les autres ouvrent la suivante ;
//   - « contrôle des veuves et des orphelines » (réglage par défaut de Word) : au moins 2 lignes d'un paragraphe en bas de la page où il commence (orpheline) et au moins 2 en haut de celle où il
//     finit (veuve) : sinon, une ou deux lignes passent à la page suivante, ou le paragraphe entier s'il est trop court pour se couper (moins de 4 lignes) ;
//   - « Conserver les lignes ensemble » (w:keepLines) : le paragraphe ne se coupe jamais ;
//   - un titre est gardé avec le suivant (w:keepNext, celui des styles de titre de Word) : il passe à la page suivante quand le début du paragraphe qui le suit (2 lignes, ou tout le paragraphe s'il ne
//     se coupe pas) n'y tient pas.
//
// Mesure : les lignes se lisent sur le DOM mis en page, par les rectangles des mots (un mot qui commence à gauche de la fin du précédent ouvre une ligne). La coupure est une POSITION dans le texte,
// la fin du dernier mot de la ligne qui finit la page ; l'éditeur y pose un espaceur flottant (`.pp-line-cut`, une décoration de ProseMirror, js/word-layout.js) et la Lecture un `<span>` : un
// flottant de toute la largeur passe sous la ligne où il se trouve et repousse les lignes d'après, sans casser la justification de la ligne qui le précède (un bloc au milieu du texte la défait).
const LineCut = (function () {
  const SPACER_CLASS = 'pp-line-cut';
  const ORPHANS = 2;
  // Ce que la dernière ligne d'une page peut laisser déborder dans la marge du bas (l'espace de son interligne) : la place qui reste sous le texte d'une page peut valoir moins que zéro de autant.
  const MAX_OVERSHOOT_PX = 48;
  const WIDOWS = 2;
  const TEXT_BLOCK = /^(P|H[1-6])$/;
  const SKIP = '.' + SPACER_CLASS + ', .ProseMirror-separator, .ProseMirror-trailingBreak';
  const ATOM = 'img, [contenteditable="false"]';

  const isOn = () => typeof PageLayout !== 'undefined' && PageLayout.isWordLayout();
  const flagOn = (el, name) => el.hasAttribute(name) && el.getAttribute(name) !== 'false';

  // Un bloc de premier niveau que la page peut couper entre deux lignes : un paragraphe ou un titre qui n'est ni une légende ni un saut de page.
  function isCuttable(el) {
    if (!isOn() || !el || el.nodeType !== 1 || !TEXT_BLOCK.test(el.tagName)) return false;
    if (el.classList.contains('page-break-marker')) return false;
    return !(typeof Caption !== 'undefined' && Caption.isCaptionElement(el));
  }
  // Les réglages de Word du paragraphe : « conserver les lignes ensemble » (un titre le porte toujours : c'est celui des styles de titre de Word) et le contrôle des veuves et orphelines (actif sauf
  // `data-widow-control="false"`).
  function rulesOf(el) {
    return { keepLines: flagOn(el, 'data-keep-lines') || /^H[1-6]$/.test(el.tagName), widows: el.getAttribute('data-widow-control') !== 'false' };
  }
  // Un titre est gardé avec le paragraphe qui le suit, comme les styles de titre de Word : KeepWithNext.isKeptElement le dit pour les paragraphes qui portent le réglage.
  function keepsWithNext(el) {
    return isOn() && !!el && el.nodeType === 1 && /^H[1-6]$/.test(el.tagName) && el.getAttribute('data-keep-next') !== 'false';
  }

  // Ce que l'interligne ajoute SOUS le texte d'une ligne (« double », « 1,5 », « au moins ») : la ligne de Word est le texte, au haut de sa boîte, puis l'espace en plus. Une ligne tient dans la page quand son
  // TEXTE y tient : l'espace en plus de la dernière peut déborder dans la marge du bas (mesuré sur LibreOffice, qui coupe ces pages comme Word : à 2,0 en Times 11, deux lignes de plus tiennent dans
  // la page que si la boîte entière devait y tenir). Rend cette hauteur en pixels de mise en page (0 pour un interligne simple ou exact, ou hors d'un document « comme Word »).
  function trailingExtraPx(el) {
    if (!isOn() || !el || !TEXT_BLOCK.test(el.tagName) || el.hasAttribute('data-line-rule')) return 0;
    const style = getComputedStyle(el);
    const line = parseFloat(style.lineHeight);
    const size = parseFloat(style.fontSize);
    if (!(line > 0) || !(size > 0)) return 0;
    const natural = WordLayout.naturalLineOf(style.fontFamily) * size;
    return line > natural + 0.3 ? line - natural : 0;
  }

  // Ce qui, sous la dernière ligne d'un bloc, n'a pas besoin de tenir dans la page : l'espace que l'interligne met sous le texte (trailingExtraPx) ET l'espace après le paragraphe, que Word ne demande pas au bas
  // d'une page (un paragraphe dont le texte tient reste sur la page, son espace après passe dans la marge, ou n'est pas compté). Jamais plus de MAX_OVERSHOOT_PX. 0 hors d'un document « comme Word ».
  function trailingEndPx(el) {
    if (!isOn() || !el || !TEXT_BLOCK.test(el.tagName)) return 0;
    const after = Math.max(0, parseFloat(getComputedStyle(el).paddingBottom) || 0);
    return Math.min(MAX_OVERSHOOT_PX, trailingExtraPx(el) + after);
  }

  // Les mots du bloc dans l'ordre du texte : { left, right, top, bottom, br, anchor } (rectangle à l'écran ; `anchor`, la position DOM { node, offset } où poser l'espaceur pour que la ligne finisse ici :
  // la fin du mot, avant un <br>, derrière une image ou une pastille).
  function tokensOf(el) {
    const tokens = [];
    const range = document.createRange();
    const push = (rect, anchor, br) => tokens.push({ left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, br: !!br, anchor });
    const words = (node) => {
      const text = node.data;
      const re = /\S+/g;
      let match;
      while ((match = re.exec(text))) {
        const start = match.index;
        const end = start + match[0].length;
        range.setStart(node, start);
        range.setEnd(node, end);
        const rects = range.getClientRects();
        if (!rects.length) continue;
        if (rects.length === 1) { push(rects[0], { node, offset: end }); continue; }
        // Un mot que le navigateur coupe (un trait d'union) : lettre à lettre.
        for (let i = start; i < end; i++) {
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          const rect = range.getClientRects()[0];
          if (rect && rect.width > 0) push(rect, { node, offset: i + 1 });
        }
      }
    };
    const visit = (parent) => {
      for (let child = parent.firstChild; child; child = child.nextSibling) {
        if (child.nodeType === 3) { words(child); continue; }
        if (child.nodeType !== 1 || child.matches(SKIP)) continue;
        const index = Array.prototype.indexOf.call(parent.childNodes, child);
        if (child.tagName === 'BR') {
          const rect = child.getClientRects()[0];
          if (rect) push(rect, { node: parent, offset: index }, true);
        } else if (child.matches(ATOM)) {
          const rect = child.getClientRects()[0];
          if (rect && rect.width > 0) push(rect, { node: parent, offset: index + 1 });
        } else visit(child);
      }
    };
    visit(el);
    return tokens;
  }

  // Les lignes du bloc : un mot qui commence avant la fin du précédent ouvre une ligne (le texte avance vers la droite dans une ligne), comme celui qui suit un <br>.
  function linesOf(tokens) {
    const lines = [];
    let current = null;
    let previous = null;
    tokens.forEach((token) => {
      if (!current || previous.br || token.left < previous.right - 0.5) { current = { top: token.top, last: token }; lines.push(current); }
      else { current.top = Math.min(current.top, token.top); current.last = token; }
      previous = token;
    });
    return lines;
  }

  // Les lignes du bloc `el` en pixels de mise en page (`zoom` : le facteur de la feuille) : { count, height, bottoms, anchors }. `bottoms[i]` : le bas de la ligne i depuis le haut du bloc (la dernière : le bas
  // du bloc, ses remplissages compris) ; `anchors[i]` : la position DOM où une coupure qui laisse les lignes 0 à i sur la page se pose. Le bas d'une ligne se lit sur le haut de la suivante (l'interligne
  // est la hauteur de la ligne) ; null pour un bloc qui n'a pas deux lignes ou qui n'est pas affiché.
  function measure(el, zoom) {
    const rect = el.getBoundingClientRect();
    if (!el.getClientRects().length) return null;
    const lines = linesOf(tokensOf(el));
    if (lines.length < 2) return null;
    const style = getComputedStyle(el);
    const height = rect.height / zoom;
    const padTop = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.borderTopWidth) || 0);
    const tops = lines.map(line => (line.top - rect.top) / zoom);
    const bottoms = [];
    let boxTop = padTop;
    for (let i = 0; i < lines.length - 1; i++) {
      const bottom = boxTop + (tops[i + 1] - tops[i]);
      bottoms.push(bottom);
      boxTop = bottom;
    }
    bottoms.push(height);
    return { count: lines.length, height, bottoms, anchors: lines.map(line => line.last.anchor), trailing: trailingExtraPx(el), trailingEnd: trailingEndPx(el) };
  }

  // Où couper un bloc de `m.count` lignes : `room` est la place qui reste sur la page (l'écart qui précède le bloc déjà retiré), `pageHeight` celle d'une page entière, `slack` la tolérance de la page
  // (PageLayout.PAGE_FIT_SLACK_PX : une ligne qui dépasse de moins ne compte pas). Rend :
  //   { fits: true }                                  : le bloc tient en entier ;
  //   { whole: true }                                 : pas assez de lignes pour la place restante (moins de 2 en bas de la page, ou « conserver les lignes ») : le bloc ouvre la page suivante,
  //                                                     à replanifier avec `pageHeight` pour place ;
  //   { cuts: [i, ...], consumedAfter }               : les rangs des lignes qui ouvrent une page et la hauteur de ce qui reste sur la dernière page.
  // Les règles des veuves et orphelines ne valent qu'aux bouts du paragraphe : 2 lignes au moins sur la page où il commence et sur celle où il finit, rien au milieu d'un paragraphe de plus d'une page.
  function plan(m, room, pageHeight, slack, rules) {
    const n = m.count;
    const bottomOf = i => m.bottoms[i];
    const trailing = m.trailing || 0;
    const trailingEnd = m.trailingEnd != null ? m.trailingEnd : trailing;
    if (m.height - trailingEnd <= room - slack) return { fits: true };
    const cuts = [];
    let start = 0;
    let top = 0;
    let avail = room;
    for (let guard = 0; guard < n + 2; guard++) {
      let k = 0;
      while (start + k < n && bottomOf(start + k) - (start + k === n - 1 ? trailingEnd : trailing) - top <= avail - slack) k++;
      if (start + k >= n) return { cuts, consumedAfter: m.height - top };
      const remainingAfter = n - (start + k);
      if (rules.keepLines && start === 0) k = 0;
      else if (rules.widows) {
        if (remainingAfter < WIDOWS) k -= WIDOWS - remainingAfter;
        if (start === 0 && k < ORPHANS) k = 0;
        if (start + k < 1) k = 0;
      }
      if (k <= 0) {
        if (start === 0 && avail < pageHeight) return { whole: true };
        k = 1;
      }
      cuts.push(start + k);
      top = bottomOf(start + k - 1);
      start += k;
      avail = pageHeight;
    }
    return { cuts, consumedAfter: m.height - top };
  }

  // Ce qu'un bloc gardé avec le suivant doit emporter de son voisin : la tête du paragraphe qui le suit (ses 2 premières lignes ; tout le paragraphe quand il ne peut pas se couper : moins de 4 lignes,
  // ou « conserver les lignes »). Rend la hauteur de cette tête, ou null quand le voisin ne se coupe pas à la ligne (l'appelant le prend en entier).
  function headPx(el, zoom) {
    if (!isCuttable(el)) return null;
    const rules = rulesOf(el);
    const m = measure(el, zoom);
    if (!m) return null;
    if (rules.keepLines || (rules.widows && m.count < ORPHANS + WIDOWS)) return m.height;
    return m.bottoms[Math.min(ORPHANS, m.count) - 1];
  }

  // Coupe le paragraphe `el` à la position `range` (un Range réduit à un point, celui d'une coupure du plan de la Lecture) pour les exports : `el` garde ce qui précède (la fin d'une page), l'élément rendu,
  // inséré derrière lui, ce qui suit (le haut de la page d'après). L'espace après et le retrait de première ligne ne sont posés qu'une fois : l'espace après sur la fin, l'espace avant et le retrait sur le
  // début du paragraphe ; les deux morceaux portent `data-pp-cut-part` (le PDF ne les garde pas d'une pièce : la coupure est déjà posée entre eux).
  // `lastLineFrom` (facultatif) : un Range au début de la dernière ligne de la tête ; cette ligne est enveloppée dans un <span data-pp-last-line> que le PDF lit pour y raccourcir l'interligne
  // en plus (la dernière ligne d'une page n'a besoin que de son texte, Word la laisse sortir dans la marge : pdfmake, lui, ne la laisse pas).
  function splitAt(el, range, lastLineFrom) {
    const rest = document.createRange();
    rest.setStart(range.startContainer, range.startOffset);
    rest.setEnd(el, el.childNodes.length);
    const tail = el.cloneNode(false);
    tail.appendChild(rest.extractContents());
    tail.removeAttribute('id');
    const first = document.createTreeWalker(tail, NodeFilter.SHOW_TEXT).nextNode();
    if (first) first.data = first.data.replace(/^\s+/, '');
    el.setAttribute('data-pp-cut-part', 'head');
    tail.setAttribute('data-pp-cut-part', 'tail');
    ['data-space-after'].forEach(name => el.removeAttribute(name));
    el.style.paddingBottom = '';
    ['data-space-before', 'data-indent-first'].forEach(name => tail.removeAttribute(name));
    tail.style.paddingTop = '';
    tail.style.textIndent = '';
    el.after(tail);
    if (lastLineFrom && el.contains(lastLineFrom.startContainer)) {
      const last = document.createRange();
      last.setStart(lastLineFrom.startContainer, lastLineFrom.startOffset);
      last.setEnd(el, el.childNodes.length);
      const wrapper = document.createElement('span');
      wrapper.setAttribute('data-pp-last-line', '');
      wrapper.appendChild(last.extractContents());
      // L'espace qui finit la ligne d'avant reste hors de l'enveloppe.
      const lead = document.createTreeWalker(wrapper, NodeFilter.SHOW_TEXT).nextNode();
      const gap = lead ? /^\s+/.exec(lead.data) : null;
      if (gap) { lead.data = lead.data.slice(gap[0].length); el.appendChild(document.createTextNode(gap[0])); }
      if (wrapper.textContent.length) el.appendChild(wrapper);
    }
    return tail;
  }

  function spacerElement() {
    const el = document.createElement('span');
    el.className = SPACER_CLASS;
    el.setAttribute('contenteditable', 'false');
    el.setAttribute('aria-hidden', 'true');
    return el;
  }
  // Les espaceurs d'une feuille, dans l'ordre du texte.
  function spacersIn(root) { return Array.from(root.querySelectorAll('.' + SPACER_CLASS)); }
  // Retire les espaceurs de la mesure : cachés, sans hauteur.
  function hideSpacers(root) {
    spacersIn(root).forEach((el) => { el.style.display = 'none'; el.style.height = '0px'; });
  }

  return { SPACER_CLASS, ORPHANS, WIDOWS, MAX_OVERSHOOT_PX, isOn, isCuttable, rulesOf, keepsWithNext, trailingExtraPx, trailingEndPx, tokensOf, linesOf, measure, plan, headPx, splitAt, spacerElement, spacersIn, hideSpacers };
})();
