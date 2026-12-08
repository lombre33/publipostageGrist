// Les SECTIONS répétées d'une boucle, dans l'éditeur (demande du 12/11 : un ordre du jour, une ligne par point, de vrais titres avec de la place pour écrire entre eux). Le choix « Le titre et ce
// qui le suit » de la fenêtre Boucle (js/variable-loop.js) répète le titre qui porte la bulle ET les blocs qui le suivent, pour chaque ligne ; le moteur de la Lecture et de l'export est
// js/loop-rules.js (sectionRanges, attachSections, expandZone). Ce module en est l'autre moitié côté éditeur, sur le document ProseMirror :
//  - `rangesOf(parent)` : les sections des enfants d'un même parent, avec la même règle que le moteur (LoopRules.sectionRanges - la section d'un titre va jusqu'au prochain titre de même
//    niveau ou plus haut, ou jusqu'à la marque « Fin de la section », nœud `loopEnd`, ou jusqu'à la fin du parent) ;
//  - `zonesAt(parent, contentStart, index)` : celles qui contiennent l'enfant `index`, de la plus proche à la plus large, au format des zones de VariableLoop.zonesAt - une variable écrite sous
//    un titre répété lit donc la ligne du tour, son autocomplétion et sa couleur le savent, et une boucle posée sous un titre se range dedans (les sous-points) ;
//  - l'extension : une décoration de classe sur le titre et sur chaque bloc de la section (la teinte et le trait de la marge, css/loop-marks.css), rien d'écrit dans le document. Elle ne
//    parcourt le document que s'il porte une section (LoopMarks.hasSections) ; les nœuds de ProseMirror ne changent pas d'identité tant qu'ils ne sont pas modifiés, si bien que les sections de
//    chaque parent se rangent par parent (WeakMap) et ne se recalculent que là où le texte a bougé ;
//  - la SORTIE (retour du 08/12 : « impossible de sortir de la zone, Entrée l'agrandit ») : une section qui n'a ni titre suivant ni marque va jusqu'à la fin de son parent, et chaque Entrée
//    posait donc un bloc de plus DANS la zone. Entrée sur la ligne vide qui la termine fait comme dans une liste : la ligne vide devient la marque « Fin de la section » et le curseur passe sur une
//    ligne libre dessous (`exitAt`). Cette ligne vide porte, dans l'éditeur seulement, un rappel écrit en gris (`pp-loop-section-exit`, attribut `data-exit-hint`).
//    Retour du 08/12 après « Dérouler » : la sortie vaut aussi pour une section que le titre suivant ferme (le dernier point suivi d'une annexe, un point suivi d'un autre) - sans elle, on ne peut
//    pas écrire entre le dernier point et la suite. Le rappel de celle-ci ne s'écrit que sous le curseur.
const LoopSections = (function () {
  const LOOP_NODES = ['varBadge', 'editorImage'];
  const END_NODE = 'loopEnd';
  // Les classes des décorations (css/loop-marks.css) : `pp-loop-section` sur chaque bloc de la section, `-first` sur le titre, `-last` sur son dernier bloc, `-d1` à `-d3` selon la profondeur
  // d'emboîtement (un titre 2 dans la section d'un titre 1 : d2).
  const CLASS = 'pp-loop-section';
  const MAX_DEPTH = 3;

  // La bulle d'un titre qui répète sa section : { rel, node, loop } - `rel` : sa place dans le contenu du titre (position du titre + 1 + rel), comme VariableLoop.zoneOwner. Null sans.
  const owners = new WeakMap();
  function ownerIn(heading) {
    if (owners.has(heading)) return owners.get(heading);
    let found = null;
    heading.descendants((child, rel) => {
      if (found) return false;
      if (LOOP_NODES.indexOf(child.type.name) === -1) return true;
      const loop = LoopRules.normalizeLoop(child.attrs.loop);
      if (loop && loop.repeat === 'section') found = { rel, node: child, loop };
      return false;
    });
    owners.set(heading, found);
    return found;
  }

  const levelOf = node => (node.type.name === 'heading' ? Number(node.attrs.level) || 0 : 0);

  // Les sections des enfants de `parent`, dans l'ordre des départs : [{ start, end, marker, offset, owner, depth }] - `start` / `end` : rangs des enfants (fin exclue), `marker` : le rang de la
  // marque qui la ferme (-1 sinon), `offset` : la place du titre dans le contenu du parent, `owner` : sa bulle (ownerIn), `depth` : 1 pour une section, 2 pour celle d'un titre qu'elle contient, `enclosing` : le rang de la section qui l'entoure (-1 sinon).
  const ranges = new WeakMap();
  function rangesOf(parent) {
    const cached = ranges.get(parent);
    if (cached) return cached;
    const blocks = [];
    const offsets = [];
    const found = [];
    let any = false;
    let offset = 0;
    parent.forEach(child => {
      const owner = child.type.name === 'heading' ? ownerIn(child) : null;
      if (owner) any = true;
      blocks.push({ level: levelOf(child), marker: child.type.name === END_NODE, owns: !!owner });
      offsets.push(offset);
      found.push(owner);
      offset += child.nodeSize;
    });
    const list = any ? LoopRules.sectionRanges(blocks).map(range => ({ start: range.start, end: range.end, marker: range.marker, offset: offsets[range.start], owner: found[range.start], depth: 1 })) : [];
    // L'emboîtement : une section est dans celle dont elle part pendant que celle-ci dure (elles sont triées par départ). `enclosing` : le rang, dans la liste, de celle qui l'entoure (-1 sinon).
    const open = [];
    list.forEach((range, index) => {
      while (open.length && list[open[open.length - 1]].end <= range.start) open.pop();
      range.depth = open.length + 1;
      range.enclosing = open.length ? open[open.length - 1] : -1;
      open.push(index);
    });
    ranges.set(parent, list);
    return list;
  }

  // Les sections de `parent` qui contiennent son enfant de rang `index`, de la plus proche à la plus large, au format de VariableLoop.zonesAt : { repeat: 'section', start (position du titre),
  // owner: { pos, node, loop } }. `contentStart` : la position du premier enfant de `parent`.
  function zonesAt(parent, contentStart, index) {
    const zones = [];
    rangesOf(parent).forEach(range => {
      if (range.start > index || range.end <= index) return;
      const start = contentStart + range.offset;
      zones.push({ repeat: 'section', start, owner: { pos: start + 1 + range.owner.rel, node: range.owner.node, loop: range.owner.loop } });
    });
    return zones.reverse();
  }

  // La section que ferait la sortie depuis l'enfant de rang `index` de `parent` : la plus proche (la dernière à partir) parmi celles dont il est le dernier bloc, sans marque pour les fermer - qu'elles aillent
  // jusqu'à la fin du parent ou que le titre suivant les ferme (le dernier point d'un déroulé, suivi d'une annexe ; un point suivi d'un autre) -, quand cet enfant est un paragraphe vide. Null sinon - une ligne
  // vide au milieu d'une section, ou sous une marque qui la ferme déjà, reste une ligne vide.
  function exitRange(parent, index) {
    const child = parent.child(index);
    if (child.type.name !== 'paragraph' || child.content.size) return null;
    let found = null;
    rangesOf(parent).forEach(range => {
      if (range.marker === -1 && range.end - 1 === index && range.start < index) found = range;
    });
    return found;
  }

  // La ligne vide où le curseur attend la sortie : { container, index, $from } (le paragraphe vide qui termine une section, exitRange), null ailleurs.
  function exitLineAt(state) {
    const { selection, schema } = state;
    if (!selection.empty || !schema.nodes[END_NODE]) return null;
    const { $from } = selection;
    if ($from.depth < 1 || $from.parent.type.name !== 'paragraph' || $from.parent.content.size) return null;
    const container = $from.node($from.depth - 1);
    const index = $from.index($from.depth - 1);
    return exitRange(container, index) ? { container, index, $from } : null;
  }

  // Entrée sur la ligne vide qui termine une section : la ligne devient la marque « Fin de la section », une ligne libre la suit et reçoit le curseur. Vrai si la touche est prise.
  function exitAt(state, dispatch) {
    if (!LoopMarks.hasSections()) return false;
    const line = exitLineAt(state);
    if (!line) return false;
    if (dispatch) {
      const { $from } = line;
      const marker = state.schema.nodes[END_NODE].create();
      const tr = state.tr.replaceWith($from.before(), $from.after(), [marker, state.schema.nodes.paragraph.create()]);
      tr.setSelection(EditorCore.getTextSelectionClass().create(tr.doc, $from.before() + marker.nodeSize + 1));
      dispatch(tr.scrollIntoView());
    }
    return true;
  }

  // Parcourt les sections de tout le document : `visit(range, { parent, positions, children, list, root })` - `positions` et `children` : ceux des enfants de `parent` (position de chacun, nœud), `list` : les
  // sections de `parent`, `root` : vrai pour le document lui-même. On descend dans les nœuds qui contiennent des blocs (cases, listes, colonnes, encadrés), pas dans les textes.
  function eachSection(doc, visit) {
    const walk = (parent, contentStart) => {
      const positions = [];
      const children = [];
      parent.forEach((child, offset) => { positions.push(contentStart + offset); children.push(child); });
      const list = rangesOf(parent);
      list.forEach(range => visit(range, { parent, positions, children, list, root: parent === doc }));
      children.forEach((child, i) => {
        if (child.isTextblock || child.isAtom || !child.childCount) return;
        walk(child, positions[i] + 1);
      });
    };
    walk(doc, 0);
  }

  // Les sections ÉPINGLÉES sur une ligne (« Dérouler », loop.row), dans l'ordre du document : [{ pos (le titre), bubblePos, node (la bulle), loop, enclosing, blocksEnd (juste après le dernier bloc de la
  // section), parent, start, end (rangs des blocs dans le parent), marker }]. `enclosing` : la ligne de la section épinglée qui entoure celle-ci ({ table, row }), null quand aucune ne l'entoure, undefined
  // quand la zone qui l'entoure est une autre sorte de zone (section non épinglée, autre bloc que le document) : sa ligne n'est alors pas connue d'ici. Rangées par document (WeakMap).
  const pinnedCache = new WeakMap();
  function pinnedIn(doc) {
    const cached = pinnedCache.get(doc);
    if (cached) return cached;
    const found = [];
    eachSection(doc, (range, ctx) => {
      const loop = range.owner.loop;
      if (!loop.row) return;
      const outer = range.enclosing === -1 ? null : ctx.list[range.enclosing];
      let enclosing;
      if (!ctx.root) enclosing = undefined;
      else if (!outer) enclosing = null;
      else enclosing = outer.owner.loop.row ? { table: outer.owner.loop.table, row: outer.owner.loop.row } : undefined;
      const pos = ctx.positions[range.start];
      found.push({
        pos, bubblePos: pos + 1 + range.owner.rel, node: range.owner.node, loop, enclosing,
        blocksEnd: ctx.positions[range.end - 1] + ctx.children[range.end - 1].nodeSize,
        parent: ctx.parent, start: range.start, end: range.end, marker: range.marker,
      });
    });
    pinnedCache.set(doc, found);
    return found;
  }

  // Le titre `heading` avec la bulle de sa section portant la boucle `loop` (le reste du titre - un numéro, un mot tapé devant - est gardé tel quel).
  function headingWithLoop(heading, loop) {
    const owner = ownerIn(heading);
    if (!owner) return heading;
    const index = heading.content.findIndex(owner.rel).index;
    const bubble = owner.node.type.create(Object.assign({}, owner.node.attrs, { loop }), null, owner.node.marks);
    return heading.copy(heading.content.replaceChild(index, bubble));
  }

  // « Dérouler » : le titre de la bulle en `pos` et les blocs de sa section (la section dit où elle s'arrête : le prochain titre, la marque) sont remplacés par une copie par ligne d'`ids`, chacune
  // épinglée sur SA ligne ; le texte déjà écrit sous le titre est repris dans chaque copie. `loop` : la boucle de la bulle (choix de la fenêtre, sans épingle). Une seule transaction : un seul pas d'Annuler.
  // Rend la transaction, ou null si la bulle n'est pas dans un titre ou ne porte pas de section.
  function unrollTransaction(state, pos, loop, ids) {
    const node = state.doc.nodeAt(pos);
    if (!node || !ids.length) return null;
    const tr = state.tr.setNodeMarkup(pos, null, Object.assign({}, node.attrs, { loop }));
    const $pos = tr.doc.resolve(pos);
    let depth = $pos.depth;
    while (depth > 0 && $pos.node(depth).type.name !== 'heading') depth--;
    if (depth < 1) return null;
    const parent = $pos.node(depth - 1);
    const range = rangesOf(parent).find(r => r.start === $pos.index(depth - 1));
    if (!range) return null;
    const from = $pos.before(depth);
    const blocks = [];
    let to = from;
    for (let i = range.start; i < range.end; i++) { blocks.push(parent.child(i)); to += parent.child(i).nodeSize; }
    const copies = [];
    ids.forEach(id => {
      blocks.forEach((block, i) => copies.push(i === 0 ? headingWithLoop(block, Object.assign({}, loop, { row: id })) : block));
    });
    tr.replaceWith(from, to, copies);
    // Le curseur sous le premier titre déroulé : c'est là qu'on écrit.
    tr.setSelection(EditorCore.getTextSelectionClass().near(tr.doc.resolve(Math.min(from + blocks[0].nodeSize + 1, tr.doc.content.size)), 1));
    return tr;
  }

  // « Ajouter sa section » : une section de plus par ligne d'`ids` (celles d'une famille de sections épinglées - `entries` - qui n'ont pas la leur), chacune posée derrière la section de la ligne qui la
  // précède dans `order` (la liste des lignes de la famille, dans l'ordre que Grist donne), ou devant la première s'il n'y en a pas. Son titre est celui de la section voisine (même bulle, même texte
  // tapé devant), épinglé sur la nouvelle ligne, suivi d'une ligne vide : le texte des autres points n'est pas repris. Une seule transaction. Null s'il n'y a rien à poser.
  function addSectionsTransaction(state, entries, order, ids) {
    if (!entries.length || !ids.length) return null;
    const { schema } = state;
    const byRow = new Map(entries.map(entry => [entry.loop.row, entry]));
    const at = new Map(); // position d'insertion -> les sections neuves, dans l'ordre de la famille
    order.filter(id => ids.indexOf(id) !== -1 && !byRow.has(id)).forEach(id => {
      let anchor = null;
      for (let i = order.indexOf(id) - 1; i >= 0 && !anchor; i--) anchor = byRow.get(order[i]) || null;
      const pos = anchor ? anchor.blocksEnd : entries[0].pos;
      const model = anchor || entries[0];
      const heading = state.doc.nodeAt(model.pos);
      if (!heading) return;
      const list = at.get(pos) || [];
      list.push(headingWithLoop(heading, Object.assign({}, LoopRules.unpinned(model.loop), { row: id })), schema.nodes.paragraph.create());
      at.set(pos, list);
    });
    if (!at.size) return null;
    const tr = state.tr;
    const positions = Array.from(at.keys()).sort((a, b) => b - a);
    positions.forEach(pos => tr.insert(pos, at.get(pos)));
    const first = positions[positions.length - 1];
    tr.setSelection(EditorCore.getTextSelectionClass().near(tr.doc.resolve(first + at.get(first)[0].nodeSize + 1), 1));
    return tr;
  }

  // Les décorations de tout le document : les blocs de chaque section, et ce que dit LoopPinned des sections épinglées (leur ligne, la ligne supprimée, les lignes sans section).
  function decorate(doc, Decoration, DecorationSet) {
    const found = [];
    const pinned = pinnedIn(doc);
    const lost = new Set();
    pinned.forEach(entry => { const status = LoopPinned.statusOf(entry.loop, entry.enclosing); if (status.known && status.lost) lost.add(entry.pos); });
    // Le rappel de la sortie : sur la ligne vide qui termine la section ouverte jusqu'au bout du document (exitRange), une fois par ligne même si plusieurs sections s'y terminent. Celle d'une section que le titre suivant ferme
    // ne s'écrit que sous le curseur (le plugin) : des lignes vides au bout de chaque point n'afficheraient pas un rappel chacune.
    const hinted = new Set();
    eachSection(doc, (range, ctx) => {
      const { parent, positions, children } = ctx;
      const red = lost.has(positions[range.start]);
      for (let i = range.start; i < range.end; i++) {
        const classes = [CLASS, CLASS + '-d' + Math.min(range.depth, MAX_DEPTH)];
        if (i === range.start) classes.push(CLASS + '-first');
        if (red) classes.push(CLASS + '-lost');
        const attrs = {};
        if (i === range.end - 1) {
          classes.push(CLASS + '-last');
          if (i === parent.childCount - 1 && !hinted.has(positions[i]) && exitRange(parent, i)) { hinted.add(positions[i]); classes.push(CLASS + '-exit'); attrs['data-exit-hint'] = I18n.t('loopEnd.exitHint'); }
        }
        attrs.class = classes.join(' ');
        found.push(Decoration.node(positions[i], positions[i] + children[i].nodeSize, attrs));
      }
    });
    if (pinned.length) LoopPinned.decorations(pinned, Decoration).forEach(decoration => found.push(decoration));
    return found.length ? DecorationSet.create(doc, found) : DecorationSet.empty;
  }

  function createExtension(Extension, libs) {
    const { Plugin, PluginKey, Decoration, DecorationSet } = libs;
    return Extension.create({
      name: 'loopSections',
      // Priorité haute, sous celle des listes ouvertes (« # », « § », « & » : 1000) : la sortie passe avant la touche Entrée de base (même précédent : calcBadgeKeys, js/editor-nodes.js).
      priority: 500,
      addKeyboardShortcuts() {
        return { Enter: ({ editor }) => editor.isEditable && exitAt(editor.state, editor.view.dispatch) };
      },
      addProseMirrorPlugins() {
        let cached = { doc: null, set: DecorationSet.empty };
        return [new Plugin({
          key: new PluginKey('loopSections'),
          props: {
            decorations: state => {
              if (!LoopMarks.hasSections()) return DecorationSet.empty;
              if (cached.doc !== state.doc) cached = { doc: state.doc, set: decorate(state.doc, Decoration, DecorationSet) };
              const line = exitLineAt(state);
              if (!line || line.index === line.container.childCount - 1) return cached.set;
              const attrs = { class: CLASS + '-exit', 'data-exit-hint': I18n.t('loopEnd.exitHint') };
              return cached.set.add(state.doc, [Decoration.node(line.$from.before(), line.$from.after(), attrs)]);
            },
          },
          // La première section du document s'annonce pendant que le document se pose (LoopMarks.needSections) : les décorations calculées avant elle étaient vides, elles se relisent
          // juste après, sans transaction (rien dans l'historique, rien à enregistrer).
          view(view) {
            const refresh = () => Promise.resolve().then(() => { if (!view.isDestroyed) { cached = { doc: null, set: DecorationSet.empty }; view.setProps({}); } });
            document.addEventListener(LoopMarks.SECTIONS_EVENT, refresh);
            // Les sections épinglées se relisent dans les tables de Grist (LoopPinned) : à la pose du document, à chaque changement de ce qui est épinglé, quand la ligne de la page change ; les décorations
            // se refont quand la lecture est prête.
            document.addEventListener(LoopPinned.EVENT, refresh);
            LoopPinned.attach(view);
            return {
              update(updated, previous) { if (updated.state.doc !== previous.doc) LoopPinned.schedule(false); },
              destroy() { document.removeEventListener(LoopMarks.SECTIONS_EVENT, refresh); document.removeEventListener(LoopPinned.EVENT, refresh); LoopPinned.detach(view); },
            };
          },
        })];
      },
    });
  }

  return { CLASS, END_NODE, ownerIn, rangesOf, zonesAt, exitRange, exitAt, eachSection, pinnedIn, headingWithLoop, unrollTransaction, addSectionsTransaction, createExtension };
})();
