// Les titres repliables (demande du 11/12 : « que les titres soient repliables, le texte est replié jusqu'au titre de niveau équivalent suivant »), comme dans Word.
//  - Replier un titre masque, À L'ÉCRAN DE L'ÉDITEUR SEULEMENT, tout ce qui le suit jusqu'au prochain titre de même niveau ou de niveau supérieur (un titre 2 replié garde ses titres 3 cachés avec lui ; un titre 3
//    replié ne cache pas le titre 3 suivant). Rien n'est écrit dans le document : ni Annuler, ni « à enregistrer », et la Lecture, le PDF, le Word, l'ODT, l'e-mail et l'impression montrent toujours le document
//    entier (ils lisent le modèle, jamais l'écran de l'éditeur). Le repli ne vaut que pour les titres de PREMIER niveau du texte : pas ceux d'une colonne, d'une case de tableau ou d'un encadré.
//  - Une décoration ProseMirror (comme js/last-line-spacing.js) : les blocs repliés reçoivent `pp-fold-hidden` (`display: none`, css/heading-fold.css), le titre une classe, un triangle dans la marge (un petit
//    élément posé à droite du titre, dessiné à gauche de la page : pas un pseudo-élément, que la numérotation des titres et les repères d'une section répétée occupent déjà) et, replié, une pastille « ⋯ 35 blocs ».
//    Poser des classes à la main sur le DOM de l'éditeur ne tient pas : ProseMirror les efface à l'instant. La pagination ignore déjà un bloc sans rectangle (js/header-footer-preview.js : `display: none`) : les
//    pages se resserrent toutes seules sur ce qu'on voit, les numéros de page de l'éditeur avec elles.
//  - On ne modifie jamais ce qu'on ne voit pas : dès qu'une sélection touche un passage replié (un clic de plan, Ctrl+A, Entrée en fin de titre, une recherche qui y tombe, Annuler qui y ramène le curseur), il se
//    déplie avant tout autre effet, dans la même transaction. Replier ramène le curseur sur le titre quand il était dans le passage.
//  - Retenu pour la personne, DOCUMENT PAR DOCUMENT (choix du 11/12 : « Oui, retenu pour moi, par document »), jamais dans le document : PersonStore `pp_heading_fold`, une courte liste « document de Grist
//    + numéro de ligne » -> signatures de titres (niveau, empreinte du texte, rang parmi les titres identiques : jamais un titre en clair). Chez GFS, l'espace de l'app. Écrit après une pause (un geste de
//    la personne, un dépli automatique), jamais à la frappe ni au chargement. Rouvert par `loaded()` à la fin de `Editor.setHTML` ; un titre qui a changé de texte ou disparu n'est pas retrouvé (rien n'est replié à
//    sa place). Un document sans numéro de ligne (neuf) ne retient rien tant qu'il n'en a pas.
//  - Le plan du document (js/document-outline.js) montre l'état (triangle, titres cachés grisés) et le change ; la palette (Alt+/) offre « Replier ou déplier le titre », « Tout replier », « Tout déplier » ; la
//    pastille « N repliés » sous celle du zoom rappelle qu'un texte est masqué et déplie tout d'un clic. Grisé, jamais retiré : hors du texte en Édition (Lecture, grille, présentation, Lecture épurée, PDF), la
//    ligne de la palette dit pourquoi (LockReasons). La barre d'outils ne change pas.
//   HeadingFold.createExtension(Extension, libs)  l'extension de l'éditeur (js/editor.js) ; `libs` : { Plugin, PluginKey, Decoration, DecorationSet }.
//   HeadingFold.wire(editor)                      câble la pastille, le contrôle de la palette et les observateurs (js/main-live.js) ; HeadingFold.sync() les remet d'accord avec l'écran (js/main.js).
//   HeadingFold.forDocument(id) / loaded()        js/main.js dit quel document va se charger ; js/editor.js dit qu'il l'est (rouvre les titres repliés de ce document).
//   HeadingFold.leaveBody() / backToBody()        js/header-footer-preview.js : l'éditeur passe au texte d'un en-tête ou d'un pied, puis revient au corps.
//   HeadingFold.toggleAt(pos, want) / toggleAtCursor() / foldAll() / unfoldAll() / reveal(view, pos)   les gestes ; `pos` : le début du titre dans le document.
//   HeadingFold.statuses() / count() / onChange(fn) / available() / controlElement() / placeChip() / chevron()   ce que lisent le plan, la palette et la pastille (js/page-zoom.js dit quand la sienne bouge).
// Script classique (pas type="module"), même convention de portée globale que DocumentOutline. Styles : css/heading-fold.css.
const HeadingFold = (function () {
  const STORAGE = 'pp_heading_fold';
  const DOCS_MAX = 24;               // les documents dont on retient le repli : les plus récents (PersonStore garde des textes, et GFS borne ce qu'elle range pour l'app)
  const HEADINGS_MAX = 120;          // les titres repliés retenus par document
  const CHIP_GAP = 4;                // entre la pastille « N repliés » et celle du zoom
  const SAVE_MS = 1200;              // l'écriture attend la fin d'une rafale de gestes
  const EDIT_ID = 'editor-container';
  const CHIP_ID = 'pp-fold-chip';
  const CONTROL_ID = 'pp-fold-control';
  const ABLE = 'pp-fold-able';       // un titre qui a du texte à replier
  const FOLDED = 'pp-fold-folded';
  const HIDDEN = 'pp-fold-hidden';
  const HANDLE = 'pp-fold-handle';
  const PILL = 'pp-fold-pill';
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const IGNORED = { headingNumberingConfig: true };   // un bloc de réglage que rien n'affiche : il ne compte pas dans « N blocs »

  const t = (key, params) => I18n.t(key, params);
  const byId = id => document.getElementById(id);

  let pluginKey = null;
  let wired = false;
  let chip = null;
  let control = null;
  let pendingId;                     // le document que js/main.js va charger (undefined : celui de l'écran)
  let restoreSeq = 0;
  let saveTimer = 0;
  let saveFor = null;                // le document dont la liste attend d'être écrite
  const listeners = [];

  const viewOf = () => { const ed = typeof EditorCore !== 'undefined' ? EditorCore.getEditor() : null; return ed && ed.view && !ed.view.isDestroyed ? ed.view : null; };
  const sameList = (left, right) => left.length === right.length && left.every((value, index) => value === right[index]);

  // ---- Les sections : un titre de premier niveau et tout ce qui le suit jusqu'au prochain titre de niveau égal ou supérieur ----
  // { pos : début du titre, level, size : sa taille, end : la fin de la section (début du titre suivant de niveau égal ou supérieur, sinon la fin du texte), blocks : les blocs de premier niveau qu'elle contient }.
  // Rendu dans l'ordre du document, avec `byPos` (le début du titre -> la section). Mis en cache par document (un document ProseMirror ne change jamais).
  const sectionCache = new WeakMap();
  function sectionsOf(doc) {
    let list = sectionCache.get(doc);
    if (list) return list;
    list = [];
    const open = [];
    // Les paragraphes vides qui terminent le texte (celui que l'éditeur garde toujours en dernier) ne comptent pas : un titre qu'ils seuls suivent n'a rien à replier.
    let counted = doc.childCount;
    while (counted > 0 && doc.child(counted - 1).type.name === 'paragraph' && !doc.child(counted - 1).content.size) counted--;
    doc.forEach((node, offset, index) => {
      const isHeading = node.type.name === 'heading';
      const level = isHeading ? (node.attrs.level || 1) : 0;
      while (isHeading && open.length && open[open.length - 1].level >= level) open.pop().end = offset;
      if (!IGNORED[node.type.name] && index < counted) open.forEach(section => { section.blocks++; });
      if (isHeading) {
        const section = { pos: offset, level, size: node.nodeSize, end: doc.content.size, blocks: 0 };
        list.push(section);
        open.push(section);
      }
    });
    list.byPos = new Map(list.map(section => [section.pos, section]));
    sectionCache.set(doc, list);
    return list;
  }
  const hiddenFrom = section => section.pos + section.size;

  // La plage cachée de chaque titre replié, fusionnées (un titre replié dans un titre replié n'ajoute rien), dans l'ordre du document.
  function hiddenRanges(folded, sections) {
    const ranges = folded.map(pos => sections.byPos.get(pos)).filter(Boolean).map(section => [hiddenFrom(section), section.end]).sort((one, two) => one[0] - two[0]);
    const merged = [];
    ranges.forEach(range => {
      const last = merged[merged.length - 1];
      if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]); else merged.push(range.slice());
    });
    return merged;
  }

  // Les titres repliés qu'on voit : ceux qu'aucun autre titre replié ne cache.
  function outermost(folded, sections) {
    const ranges = hiddenRanges(folded, sections);
    return folded.filter(pos => !ranges.some(range => pos >= range[0] && pos < range[1]));
  }

  // ---- Le plugin ----
  // État : { folded : les débuts de titre repliés (suivis par la frappe), version : change quand l'ENSEMBLE des titres repliés change, cause : 'user' | 'auto' | 'restore' | 'map', deco }.
  const touches = (section, selection) => selection.from < section.end && selection.to > hiddenFrom(section);

  function nextState(prev, tr, newState, decorate) {
    const meta = tr.getMeta(pluginKey);
    const sections = sectionsOf(newState.doc);
    let folded = prev.folded;
    let version = prev.version;
    let cause = prev.cause;
    if (tr.docChanged && folded.length) {
      const mapped = [];
      folded.forEach(pos => { const where = tr.mapping.mapResult(pos, 1); if (!where.deletedAfter) mapped.push(where.pos); });
      if (mapped.length !== folded.length) { version++; cause = 'map'; }
      folded = mapped;
    }
    if (meta) {
      let wanted = folded;
      if (meta.set) wanted = meta.set.slice();
      else if (meta.fold) wanted = folded.concat(meta.fold.filter(pos => folded.indexOf(pos) === -1));
      else if (meta.unfold) wanted = meta.unfold === 'all' ? [] : folded.filter(pos => meta.unfold.indexOf(pos) === -1);
      wanted = wanted.filter(pos => { const section = sections.byPos.get(pos); return !!section && section.blocks > 0; }).sort((one, two) => one - two);
      if (!sameList(wanted, folded)) {
        folded = wanted;
        version++;
        cause = meta.set ? 'restore' : (meta.cause || 'user');
      }
    }
    if (folded.length) {
      // Ce qui n'a plus de texte à cacher se retire ; ce que la sélection touche se déplie (replier a déjà mis le curseur à l'abri, dans la même transaction).
      const kept = [];
      let reached = false;
      folded.forEach(pos => {
        const section = sections.byPos.get(pos);
        if (!section || !section.blocks) return;
        if (touches(section, newState.selection)) { reached = true; return; }
        kept.push(pos);
      });
      if (kept.length !== folded.length) {
        folded = kept;
        version++;
        cause = reached ? 'auto' : 'map';
      }
    }
    const rebuild = tr.docChanged || !!meta || version !== prev.version;
    return { folded, version, cause, deco: rebuild ? decorate(newState.doc, folded, sections) : prev.deco };
  }

  // La poignée (triangle) et la pastille sont de vrais petits éléments posés dans le titre (rien dans le texte) ; PM ignore leurs évènements (`stopEvent`) : un clic y replie, il ne place pas le curseur.
  function chevron() {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 12 12');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', 'M2 4l4 4 4-4z');
    svg.appendChild(path);
    return svg;
  }
  const headingStart = (view, getPos) => view.state.doc.resolve(getPos()).before(1);
  function guard(node, onClick) {
    node.contentEditable = 'false';
    node.addEventListener('mousedown', event => { event.preventDefault(); });
    node.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); onClick(); });
  }
  function handleFactory(isFolded) {
    return (view, getPos) => {
      const node = document.createElement('span');
      node.className = HANDLE + (isFolded ? ' is-folded' : '');
      node.setAttribute('role', 'button');
      node.setAttribute('aria-expanded', isFolded ? 'false' : 'true');
      const label = t(isFolded ? 'fold.unfold' : 'fold.fold');
      node.setAttribute('aria-label', label);
      node.title = label;
      node.appendChild(chevron());
      guard(node, () => toggleAt(headingStart(view, getPos)));
      return node;
    };
  }
  function pillFactory(blocks) {
    return (view, getPos) => {
      const node = document.createElement('span');
      node.className = PILL;
      node.setAttribute('role', 'button');
      node.dataset.text = t('fold.pill', { n: blocks });
      const label = t('fold.unfold') + ' (' + t('fold.pill.count', { n: blocks }) + ')';
      node.setAttribute('aria-label', label);
      node.title = label;
      guard(node, () => toggleAt(headingStart(view, getPos), false));
      return node;
    };
  }

  function createExtension(Extension, libs) {
    const { Plugin, PluginKey, Decoration, DecorationSet } = libs;
    pluginKey = new PluginKey('headingFold');
    const widgetSpec = key => ({ side: 1, key, stopEvent: () => true, ignoreSelection: true });
    function decorate(doc, folded, sections) {
      if (!sections.length) return DecorationSet.empty;
      const decorations = [];
      const foldedSet = new Set(folded);
      sections.forEach(section => {
        if (!section.blocks) return;
        const isFolded = foldedSet.has(section.pos);
        const end = section.pos + section.size;
        decorations.push(Decoration.node(section.pos, end, isFolded ? { class: ABLE + ' ' + FOLDED, 'aria-expanded': 'false' } : { class: ABLE }));
        decorations.push(Decoration.widget(end - 1, handleFactory(isFolded), widgetSpec('h' + (isFolded ? 1 : 0))));
        if (isFolded) decorations.push(Decoration.widget(end - 1, pillFactory(section.blocks), Object.assign(widgetSpec('p' + section.blocks), { side: 2 })));
      });
      const ranges = hiddenRanges(folded, sections);
      if (ranges.length) {
        let rank = 0;
        doc.forEach((node, offset) => {
          while (rank < ranges.length && offset >= ranges[rank][1]) rank++;
          if (rank < ranges.length && offset >= ranges[rank][0]) decorations.push(Decoration.node(offset, offset + node.nodeSize, { class: HIDDEN }));
        });
      }
      return decorations.length ? DecorationSet.create(doc, decorations) : DecorationSet.empty;
    }
    return Extension.create({
      name: 'headingFold',
      addProseMirrorPlugins() {
        return [new Plugin({
          key: pluginKey,
          state: {
            init: (config, state) => ({ folded: [], version: 0, cause: 'map', deco: decorate(state.doc, [], sectionsOf(state.doc)) }),
            apply: (tr, prev, oldState, newState) => nextState(prev, tr, newState, decorate),
          },
          props: { decorations: state => pluginKey.getState(state).deco },
          view: () => ({
            update: (view, prevState) => {
              const before = pluginKey.getState(prevState);
              const now = pluginKey.getState(view.state);
              if (before.version !== now.version) changed(now.cause);
            },
          }),
        })];
      },
    });
  }

  // ---- Les gestes ----
  const stateOf = view => pluginKey.getState(view.state);

  // Replier / déplier le titre qui commence en `pos` (`want` : vrai replie, faux déplie, absent bascule). Replié, le curseur qui était dans le passage va en fin de titre. Rend vrai quand le titre a un état voulu.
  function toggleAt(pos, want) {
    const view = viewOf();
    if (!view || !pluginKey || !available()) return false;
    const sections = sectionsOf(view.state.doc);
    const section = sections.byPos.get(pos);
    if (!section || !section.blocks) return false;
    const isFolded = stateOf(view).folded.indexOf(pos) !== -1;
    const fold = want === undefined ? !isFolded : !!want;
    if (fold === isFolded) return true;
    let tr = view.state.tr.setMeta(pluginKey, fold ? { fold: [pos] } : { unfold: [pos] }).setMeta('addToHistory', false).setMeta('preventUpdate', true);
    if (fold) tr = keepCursorVisible(tr, view.state.selection, hiddenRanges([pos], sections));
    view.dispatch(tr);
    return true;
  }

  // La sélection qui serait dans un passage qu'on cache va en fin du titre qui le cache (le plus haut des titres repliés qui se suivent).
  function keepCursorVisible(tr, selection, ranges) {
    const at = ranges.find(range => selection.from < range[1] && selection.to > range[0]);
    if (!at) return tr;
    const heading = sectionsOf(tr.doc).find(section => hiddenFrom(section) === at[0]);
    return heading ? tr.setSelection(EditorCore.getTextSelectionClass().near(tr.doc.resolve(hiddenFrom(heading) - 1), -1)) : tr;
  }

  // La section où est le curseur : la plus profonde qui a du texte (un titre sans rien dessous passe la main à celui qui le contient).
  function sectionAtCursor(state) {
    const head = state.selection.head;
    let found = null;
    sectionsOf(state.doc).forEach(section => { if (section.blocks && section.pos <= head && head < section.end) found = section; });
    return found;
  }
  function toggleAtCursor() {
    const view = viewOf();
    if (!view || !pluginKey || !available()) return false;
    const section = sectionAtCursor(view.state);
    return section ? toggleAt(section.pos) : false;
  }

  function foldAll() {
    const view = viewOf();
    if (!view || !pluginKey || !available()) return false;
    const sections = sectionsOf(view.state.doc);
    const wanted = sections.filter(section => section.blocks > 0).slice(0, HEADINGS_MAX).map(section => section.pos);
    if (!wanted.length) return false;
    const tr = view.state.tr.setMeta(pluginKey, { fold: wanted }).setMeta('addToHistory', false).setMeta('preventUpdate', true);
    view.dispatch(keepCursorVisible(tr, view.state.selection, hiddenRanges(wanted, sections)));
    return true;
  }
  function unfoldAll() {
    const view = viewOf();
    if (!view || !pluginKey || !stateOf(view).folded.length) return false;
    view.dispatch(view.state.tr.setMeta(pluginKey, { unfold: 'all' }).setMeta('addToHistory', false).setMeta('preventUpdate', true));
    return true;
  }

  // Dévoile la position `pos` : les titres repliés qui la cachent se déplient. Appelé par ce qui amène une position à la vue sans la sélectionner (EditorCore.scrollToPosition).
  function reveal(view, pos) {
    if (!view || !pluginKey) return false;
    const folded = stateOf(view).folded;
    if (!folded.length) return false;
    const sections = sectionsOf(view.state.doc);
    const hiding = folded.filter(start => { const section = sections.byPos.get(start); return !!section && pos >= hiddenFrom(section) && pos <= section.end; });
    if (!hiding.length) return false;
    view.dispatch(view.state.tr.setMeta(pluginKey, { unfold: hiding, cause: 'auto' }).setMeta('addToHistory', false).setMeta('preventUpdate', true));
    return true;
  }

  // ---- Ce que lisent le plan, la palette et la pastille ----
  // Le début de chaque titre de premier niveau -> { foldable : il a du texte dessous, folded : il est replié, hidden : un autre titre replié le cache }.
  function statuses() {
    const found = new Map();
    const view = viewOf();
    if (!view || !pluginKey) return found;
    const sections = sectionsOf(view.state.doc);
    const folded = stateOf(view).folded;
    const ranges = hiddenRanges(folded, sections);
    sections.forEach(section => {
      found.set(section.pos, { foldable: section.blocks > 0, folded: folded.indexOf(section.pos) !== -1, hidden: ranges.some(range => section.pos >= range[0] && section.pos < range[1]) });
    });
    return found;
  }
  function count() {
    const view = viewOf();
    if (!view || !pluginKey) return 0;
    return outermost(stateOf(view).folded, sectionsOf(view.state.doc)).length;
  }
  function onChange(fn) { if (typeof fn === 'function') listeners.push(fn); }

  function changed(cause) {
    // Les pages se refont sur ce qu'on voit. L'observateur de taille de la pagination le verrait aussi, mais il se limite à huit calculs de suite en trois secondes : une rafale de gestes (tout replier,
    // un clic de plan, tout déplier) laisserait les coutures là où elles étaient. Une demande explicite, regroupée avec les autres (une minuterie), n'a pas cette limite.
    if (typeof HeaderFooterPreview !== 'undefined') HeaderFooterPreview.schedulePaginationRecompute();
    syncChip();
    listeners.forEach(fn => { try { fn(cause); } catch (error) { console.error('[HeadingFold] un abonné a échoué', error); } });
    if (cause === 'user' || cause === 'auto') scheduleSave();
  }

  // ---- Où l'on est ----
  // Le repli vaut dans le texte en Édition : pas dans la Lecture, une grille, une présentation, la Lecture épurée, un PDF ni l'écriture d'un en-tête ou d'un pied (leur éditeur n'a de toute façon pas de titre de premier niveau, ou n'est pas à l'écran).
  function available() {
    const box = byId(EDIT_ID);
    if (!box || !pluginKey || !box.getClientRects().length) return false;
    const body = document.body.classList;
    if (body.contains('pp-grid-mode') || body.contains('pp-clean-reading') || box.classList.contains('hf-editing')) return false;
    if (typeof SlidesEntry !== 'undefined' && SlidesEntry.presentationShown()) return false;
    if (typeof PdfReading !== 'undefined' && PdfReading.isActive()) return false;
    return true;
  }

  // ---- La mémoire, document par document ----
  function normalize(text) { return text.replace(/\s+/g, ' ').trim().toLowerCase(); }
  function hashOf(text) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 0x01000193); }
    return (hash >>> 0).toString(36);
  }
  // La signature de chaque titre de premier niveau : « niveau.empreinte.rang » (le rang parmi les titres de même niveau et de même texte). Jamais le texte du titre.
  function signaturesOf(doc, sections) {
    const seen = new Map();
    return sections.map(section => {
      const base = section.level + '.' + hashOf(normalize(doc.nodeAt(section.pos).textContent));
      const rank = seen.get(base) || 0;
      seen.set(base, rank + 1);
      return { pos: section.pos, sign: base + '.' + rank, foldable: section.blocks > 0 };
    });
  }

  const currentId = () => (typeof Templates !== 'undefined' ? Templates.getCurrentId() : null);
  const docKey = () => (typeof AutosaveCut !== 'undefined' ? AutosaveCut.knownKey() : '');
  const entryOf = id => docKey() + '|' + String(id);
  function readMap() {
    if (typeof PersonStore === 'undefined') return {};
    try {
      const map = JSON.parse(PersonStore.get(STORAGE) || '{}');
      return map && typeof map === 'object' && !Array.isArray(map) ? map : {};
    } catch (error) { return {}; }
  }
  function writeMap(map) {
    if (typeof PersonStore === 'undefined') return;
    const names = Object.keys(map);
    while (names.length > DOCS_MAX) delete map[names.shift()];
    if (Object.keys(map).length) PersonStore.set(STORAGE, JSON.stringify(map)); else PersonStore.remove(STORAGE);
  }

  function scheduleSave() {
    const id = currentId();
    if (id == null) return;
    saveFor = id;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, SAVE_MS);
  }
  function flushSave() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = 0; }
    const id = saveFor;
    saveFor = null;
    const view = viewOf();
    if (id == null || !view || !pluginKey || id !== currentId()) return;
    const sections = sectionsOf(view.state.doc);
    const folded = new Set(stateOf(view).folded);
    const signs = signaturesOf(view.state.doc, sections).filter(item => folded.has(item.pos)).slice(0, HEADINGS_MAX).map(item => item.sign);
    const map = readMap();
    const entry = entryOf(id);
    const before = JSON.stringify(map[entry] || []);
    if (before === JSON.stringify(signs)) return;
    delete map[entry];
    if (signs.length) map[entry] = signs;
    writeMap(map);
  }

  // js/main.js dit quel document va se charger (avant Editor.setHTML) ; js/editor.js dit qu'il l'est (à la fin de Editor.setHTML) : ses titres repliés d'avant reviennent.
  function forDocument(id) {
    if (saveTimer) flushSave();      // l'éditeur montre encore l'ancien document : son repli s'écrit sous son nom avant qu'on le quitte
    pendingId = id;
  }
  function loaded() {
    const id = pendingId !== undefined ? pendingId : currentId();
    pendingId = undefined;
    const seq = ++restoreSeq;
    if (id == null || !pluginKey) return;
    const restore = () => { if (seq === restoreSeq) restoreFor(id); };
    // Le document de Grist se connaît une fois Grist prêt (au premier document ouvert) : la liste est rangée sous lui.
    if (typeof AutosaveCut !== 'undefined' && !AutosaveCut.knownKey()) Promise.resolve(AutosaveCut.documentKey()).then(restore, restore); else restore();
  }
  function restoreFor(id) {
    const view = viewOf();
    if (!view || !pluginKey || id == null) return;
    restoreSigns(readMap()[entryOf(id)]);
  }
  // Replie les titres que désignent ces signatures (ceux qu'on ne retrouve pas sont laissés).
  function restoreSigns(wanted) {
    const view = viewOf();
    if (!view || !pluginKey || !Array.isArray(wanted) || !wanted.length) return;
    const sections = sectionsOf(view.state.doc);
    const known = new Map(signaturesOf(view.state.doc, sections).filter(item => item.foldable).map(item => [item.sign, item.pos]));
    const positions = wanted.map(sign => known.get(sign)).filter(pos => pos !== undefined);
    if (!positions.length) return;
    const tr = view.state.tr.setMeta(pluginKey, { set: positions }).setMeta('addToHistory', false).setMeta('preventUpdate', true);
    view.dispatch(keepCursorVisible(tr, view.state.selection, hiddenRanges(positions, sections)));
  }

  // Le temps d'écrire dans un en-tête ou un pied (js/header-footer-preview.js : l'éditeur échange son texte contre celui de la zone, et les positions du corps s'effacent) : `leaveBody` met les titres repliés
  // de côté, `backToBody` les rend au corps quand il revient.
  let stashed = null;
  function leaveBody() {
    const view = viewOf();
    if (!view || !pluginKey) return;
    const folded = new Set(stateOf(view).folded);
    stashed = folded.size ? signaturesOf(view.state.doc, sectionsOf(view.state.doc)).filter(item => folded.has(item.pos)).map(item => item.sign) : null;
  }
  function backToBody() {
    const wanted = stashed;
    stashed = null;
    restoreSigns(wanted);
  }

  // ---- La pastille « N repliés » et le contrôle de la palette ----
  function ensureChip() {
    if (chip) return;
    chip = document.createElement('button');
    chip.type = 'button';
    chip.id = CHIP_ID;
    chip.className = 'pp-fold-chip';
    chip.hidden = true;
    chip.addEventListener('mousedown', event => event.preventDefault());
    chip.addEventListener('click', () => { unfoldAll(); });
    document.body.append(chip);
  }
  function ensureControl() {
    if (control) return;
    control = document.createElement('button');
    control.type = 'button';
    control.id = CONTROL_ID;
    control.className = 'pp-fold-control';
    control.tabIndex = -1;
    control.setAttribute('aria-hidden', 'true');
    control.hidden = true;
    document.body.append(control);
  }
  function syncChip() {
    if (!chip) return;
    const how = wired && available() ? count() : 0;
    chip.hidden = how === 0;
    if (!how) return;
    chip.textContent = t('fold.chip', { n: how });
    const title = t('fold.chip.title', { n: how });
    chip.title = title;
    chip.setAttribute('aria-label', title);
    placeChip();
  }
  // Juste sous la pastille de zoom (coin haut droit du document, js/page-zoom.js), calée sur son bord droit ; js/page-zoom.js rappelle cette fonction chaque fois qu'il repose la sienne.
  function placeChip() {
    if (!chip || chip.hidden) return;
    const zoom = document.getElementById('pp-page-zoom');
    const rect = zoom ? zoom.getBoundingClientRect() : null;
    const found = !!rect && rect.width > 0;
    chip.style.right = Math.max(0, Math.round(found ? document.documentElement.clientWidth - rect.right : 8)) + 'px';
    chip.style.top = Math.max(0, Math.round(found ? rect.bottom + CHIP_GAP : 32)) + 'px';
  }
  // Le contrôle dont dépendent les lignes de la palette (`run.element` de js/shortcuts.js) : utilisable quand le repli vaut ici ; sinon caché, avec la raison (LockReasons) que la palette dit.
  function controlElement() { return control; }

  function sync() {
    if (!wired) return;
    const on = available();
    const box = byId(EDIT_ID);
    if (box) box.classList.toggle('pp-fold-off', !on);
    if (control) {
      control.hidden = !on;
      if (typeof LockReasons !== 'undefined') LockReasons.set(control, 'explain', on ? '' : t('fold.unavailable'));
    }
    syncChip();
  }

  // Câble le module : la pastille, le contrôle de la palette, l'écran qui change (les deux conteneurs, les classes de <body>) et le document qui change de numéro (un document neuf qui reçoit sa ligne garde ses titres repliés).
  function wire() {
    if (wired) return;
    wired = true;
    ensureChip();
    ensureControl();
    [EDIT_ID, 'reader-container'].forEach(id => {
      const box = byId(id);
      if (box && typeof MutationObserver === 'function') new MutationObserver(sync).observe(box, { attributes: true, attributeFilter: ['style'] });
    });
    if (typeof MutationObserver === 'function') new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    if (typeof Templates !== 'undefined' && Templates.onCurrentChange) Templates.onCurrentChange(id => { if (id != null && count() > 0) { saveFor = id; scheduleSave(); } });
    window.addEventListener('pagehide', () => { if (saveFor != null) flushSave(); });
    window.addEventListener('resize', placeChip);
    sync();
  }

  return { createExtension, wire, sync, forDocument, loaded, leaveBody, backToBody, toggleAt, toggleAtCursor, foldAll, unfoldAll, reveal, statuses, count, onChange, available, controlElement, placeChip, chevron };
})();
