// Dernière ligne d'un paragraphe justifié : ses espaces reprennent leur largeur naturelle.
//
// En mise en page « comme Word », une ligne justifiée peut resserrer ses espaces (`word-spacing` négatif, css/editor-v2.css) pour y faire tenir un mot de plus ; la
// justification rend ensuite aux espaces ce qui reste de la ligne, SAUF à la dernière ligne, que le navigateur ne justifie pas : elle gardait donc le resserrement (jusqu'à
// 1 px par espace, des mots 3 à 14 px trop à gauche en bout de ligne, banc LibreOffice : 23 % des mots de une note Word réelle). Word, lui, ne resserre une dernière ligne que
// si elle n'entre pas autrement : une dernière ligne qui tient avec ses espaces entières les garde, un paragraphe d'une seule ligne aussi.
//
// Le navigateur n'a pas de `::last-line` : ce module MESURE (les rectangles des caractères) où commence la dernière ligne et si elle tient avec ses espaces entières, puis
// pose la classe `pp-last-line` (`word-spacing: 0`, css/editor-v2.css) sur ce bout de texte.
//   - L'éditeur : une décoration ProseMirror (`createExtension`), jamais écrite dans le document, refaite après une pause de frappe, un changement de page, de police ou de
//     largeur.
//   - La Lecture : `applyTo(racine)`, au début de chaque mise en page (js/reader-mode.js : layOutSheets), balise le texte avec des <span class="pp-last-line">.
// Le PDF (js/pdf-export.js : buildJustifiedLine) et le Word exporté n'ont pas ce reste : leur dernière ligne est déjà posée au naturel.
const LastLineSpacing = (function () {
  const CLASS = 'pp-last-line';
  const SELECTOR = ':is(p, h1, h2, h3, h4, h5, h6)[style*="text-align: justify"]';
  // Ce qui n'est pas du texte courant : un saut de ligne, une image, une bulle de variable... La dernière ligne d'un tel paragraphe n'est pas mesurée (elle reste comme avant).
  const SKIP = 'br, img, svg, input, button, textarea, select, [contenteditable="false"]';
  // Une dernière ligne qui n'entre qu'à moins de SAFETY_PX près reste resserrée : le navigateur compte au 1/64 de pixel, et une ligne de plus serait pire qu'un resserrement.
  const SAFETY_PX = 0.5;
  const DEBOUNCE_MS = 350;

  const isSpace = ch => ch === ' ' || ch === ' ';

  function textPieces(el) {
    const pieces = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let offset = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.length) continue;
      pieces.push({ node, from: offset, to: offset + node.length });
      offset += node.length;
    }
    return { pieces, length: offset };
  }

  // Le texte et ses positions : `locate(i)` donne le nœud et le décalage du caractère i du paragraphe.
  function locator(pieces) {
    return (i) => {
      let lo = 0; let hi = pieces.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (pieces[m].to <= i) lo = m + 1; else hi = m; }
      const piece = pieces[lo];
      return { node: piece.node, offset: i - piece.from, piece };
    };
  }

  // Un paragraphe justifié resserré dont la dernière ligne tiendrait avec ses espaces entières : { start, length, spaces } (`start` : rang du premier caractère de la dernière
  // ligne, `length` : nombre de caractères du paragraphe, `spaces` : combien d'espaces la dernière ligne compte) ; null sinon (pas resserré, dernière ligne qui n'entre
  // qu'resserrée, contenu qu'on ne mesure pas).
  function analyse(el) {
    const own = getComputedStyle(el);
    const squeeze = parseFloat(own.wordSpacing);
    if (!(squeeze < 0) || own.direction === 'rtl' || el.querySelector(SKIP)) return null;
    const { pieces, length } = textPieces(el);
    if (length < 2) return null;
    const locate = locator(pieces);
    const range = document.createRange();
    const rectOf = (i) => {
      const at = locate(i);
      range.setStart(at.node, at.offset); range.setEnd(at.node, at.offset + 1);
      const rects = range.getClientRects();
      for (let k = 0; k < rects.length; k++) if (rects[k].width > 0 && rects[k].height > 0) return rects[k];
      return null;
    };
    const text = pieces.map(piece => piece.node.data).join('');
    let last = length - 1;
    while (last >= 0 && !rectOf(last)) last--;
    if (last < 1) return null;
    const lastRect = rectOf(last);
    const lastMid = (lastRect.top + lastRect.bottom) / 2;
    const tolerance = (lastRect.bottom - lastRect.top) * 0.5;
    const midFrom = (i) => { for (let j = i; j <= last; j++) { const r = rectOf(j); if (r) return (r.top + r.bottom) / 2; } return lastMid; };
    // Le premier caractère de la dernière ligne : les lignes se suivent de haut en bas, le milieu d'un caractère ne remonte donc jamais d'une ligne à la suivante.
    let lo = 0; let hi = last;
    while (lo < hi) { const m = (lo + hi) >> 1; if (midFrom(m) > lastMid - tolerance) hi = m; else lo = m + 1; }
    let start = lo;
    while (start < last && isSpace(text[start])) start++;
    const startRect = rectOf(start);
    if (!startRect) return null;
    // La place de la ligne : jusqu'au bord droit de la ligne d'avant (justifiée : elle va jusqu'au bord de la colonne), ou, pour une ligne seule, jusqu'à celui du paragraphe.
    let limit;
    if (start === 0 || text.slice(0, start).trim() === '') {
      const box = el.getBoundingClientRect();
      limit = box.right - parseFloat(own.paddingRight) - parseFloat(own.borderRightWidth);
    } else {
      let before = start - 1;
      while (before > 0 && (isSpace(text[before]) || !rectOf(before))) before--;
      const beforeRect = rectOf(before);
      if (!beforeRect) return null;
      limit = beforeRect.right;
    }
    // Sa largeur avec des espaces entières : celle d'aujourd'hui, plus ce que chaque espace encore resserrée y reprend.
    const squeezeOf = new Map();
    let regained = 0; let spaces = 0;
    for (let i = start; i <= last; i++) {
      if (!isSpace(text[i])) continue;
      const parent = locate(i).node.parentElement;
      if (!parent) continue;
      // Déjà reprise (la dernière ligne est décorée) : elle compte, mais n'a plus rien à rendre.
      spaces++;
      if (parent.closest('.' + CLASS)) continue;
      let px = squeezeOf.get(parent);
      if (px === undefined) { px = -parseFloat(getComputedStyle(parent).wordSpacing); squeezeOf.set(parent, px); }
      if (px > 0) regained += px;
    }
    if (!spaces) return null;
    const natural = (lastRect.right - startRect.left) + regained;
    if (natural > limit - startRect.left - SAFETY_PX) return null;
    return { start, length, spaces, locate, pieces };
  }

  // === La Lecture : du texte balisé ===
  function unwrap(span) {
    const parent = span.parentNode;
    if (!parent) return;
    while (span.firstChild) parent.insertBefore(span.firstChild, span);
    parent.removeChild(span);
    parent.normalize();
  }
  function clear(root) {
    root.querySelectorAll('span.' + CLASS).forEach(unwrap);
  }
  // Balise les dernières lignes des paragraphes justifiés de `root` (déjà dans la page, à sa largeur de lecture). Rend le nombre de paragraphes touchés. Un paragraphe qui prendrait une ligne de
  // plus avec ses espaces entières (une mesure trop juste, un habillage d'image) est remis comme avant.
  function applyTo(root) {
    if (!root || !root.querySelectorAll) return 0;
    clear(root);
    let done = 0;
    root.querySelectorAll(SELECTOR).forEach((el) => {
      const plan = analyse(el);
      if (!plan) return;
      const height = el.getBoundingClientRect().height;
      const spans = [];
      plan.pieces.forEach((piece) => {
        if (piece.to <= plan.start) return;
        let node = piece.node;
        if (piece.from < plan.start) node = node.splitText(plan.start - piece.from);
        const span = document.createElement('span');
        span.className = CLASS;
        node.parentNode.insertBefore(span, node);
        span.appendChild(node);
        spans.push(span);
      });
      if (Math.abs(el.getBoundingClientRect().height - height) > 0.5) { spans.forEach(unwrap); return; }
      done++;
    });
    return done;
  }

  // === L'éditeur : une décoration ===
  // `libs` : les classes de ProseMirror que js/editor.js a déjà chargées ({ Plugin, PluginKey, Decoration, DecorationSet }).
  function createExtension(Extension, libs) {
    const { Plugin, PluginKey, Decoration, DecorationSet } = libs;
    const key = new PluginKey('lastLineSpacing');
    return Extension.create({
      name: 'lastLineSpacing',
      addProseMirrorPlugins() {
        return [new Plugin({
          key,
          state: {
            init: () => DecorationSet.empty,
            apply(tr, set) {
              const next = tr.getMeta(key);
              if (next) return next.set;
              return tr.docChanged ? set.map(tr.mapping, tr.doc) : set;
            },
          },
          props: { decorations: state => key.getState(state) },
          view(view) { return watch(view, key, Decoration, DecorationSet); },
        })];
      },
    });
  }

  const wordLayoutOn = () => document.documentElement.classList.contains('pp-word-layout');

  function watch(view, key, Decoration, DecorationSet) {
    let timer = 0; let applied = ''; let destroyed = false; let width = 0; let observer = null;
    // Les paragraphes dont la dernière ligne, décorée, a fait une ligne de plus : ils restent comme avant jusqu'à ce qu'on les modifie (le nœud change alors).
    let rejected = new WeakSet();
    const schedule = () => { if (destroyed) return; clearTimeout(timer); timer = setTimeout(pass, DEBOUNCE_MS); };

    function paragraphNode(el) {
      try { return view.state.doc.resolve(view.posAtDOM(el, 0)).parent; } catch (e) { return null; }
    }
    function pass() {
      if (destroyed || view.isDestroyed) return;
      // Pendant une composition (clavier d'un autre alphabet, accents morts), ne rien toucher au texte affiché : la pause suivante reprendra.
      if (view.composing) { schedule(); return; }
      const found = [];
      const heights = new Map();
      if (wordLayoutOn() && view.dom.getClientRects().length) {
        view.dom.querySelectorAll(SELECTOR).forEach((el) => {
          const node = paragraphNode(el);
          if (!node || rejected.has(node)) return;
          const plan = analyse(el);
          if (!plan) return;
          const last = plan.pieces[plan.pieces.length - 1];
          const at = plan.locate(plan.start);
          try {
            const from = view.posAtDOM(at.node, at.offset);
            const to = view.posAtDOM(last.node, last.node.length);
            if (to > from) { found.push({ from, to }); heights.set(el, { node, height: el.getBoundingClientRect().height }); }
          } catch (e) { /* un nœud que ProseMirror vient de redessiner : la pause suivante */ }
        });
      }
      const fingerprint = found.map(range => range.from + '-' + range.to).join(',');
      if (fingerprint === applied) return;
      applied = fingerprint;
      const set = DecorationSet.create(view.state.doc, found.map(range => Decoration.inline(range.from, range.to, { class: CLASS }, { inclusiveEnd: true })));
      view.dispatch(view.state.tr.setMeta(key, { set }).setMeta('addToHistory', false));
      // Une ligne de plus une fois décorée : la mesure était trop juste, ce paragraphe reste resserré.
      requestAnimationFrame(() => {
        if (destroyed || view.isDestroyed) return;
        let again = false;
        heights.forEach((was, el) => {
          if (el.isConnected && Math.abs(el.getBoundingClientRect().height - was.height) > 0.5) { rejected.add(was.node); again = true; }
        });
        if (again) { applied = ''; schedule(); }
      });
    }

    const onLayout = () => { rejected = new WeakSet(); schedule(); };
    document.addEventListener('pp:pageLayoutChanged', onLayout);
    document.addEventListener('pp:wordLayoutChanged', onLayout);
    if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', onLayout);
    if (typeof ResizeObserver === 'function') {
      observer = new ResizeObserver(() => {
        const now = Math.round(view.dom.getBoundingClientRect().width);
        if (now && now !== width) { width = now; onLayout(); }
      });
      observer.observe(view.dom);
    }
    schedule();
    return {
      update(updated, previous) { if (updated.state.doc !== previous.doc) schedule(); },
      destroy() {
        destroyed = true; clearTimeout(timer);
        document.removeEventListener('pp:pageLayoutChanged', onLayout);
        document.removeEventListener('pp:wordLayoutChanged', onLayout);
        if (document.fonts && document.fonts.removeEventListener) document.fonts.removeEventListener('loadingdone', onLayout);
        if (observer) observer.disconnect();
      },
    };
  }

  return { createExtension, applyTo, analyse, clear, CLASS, SELECTOR, DEBOUNCE_MS };
})();
