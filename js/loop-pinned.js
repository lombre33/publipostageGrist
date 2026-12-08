// Les sections ÉPINGLÉES d'une boucle, dans l'éditeur (étape 2 de « écrire entre les points d'un ordre du jour » : « Dérouler » de la fenêtre Boucle, js/variable-loop.js, remplace la section d'un
// titre répété par une section par ligne - un titre qui vient de Grist, un texte dessous qui est à soi -, chacune liée à SA ligne par son identifiant : `loop.row`, js/loop-rules.js).
// Ce module dit à l'éditeur où en sont ces sections par rapport à Grist, dans le document seulement (jamais écrit dans le texte) :
//  - le nom de la ligne, en gris à droite de la bulle du titre (ce que la Lecture écrira à la place de la bulle) ;
//  - ROUGE : la ligne n'existe plus parmi celles que la boucle retient (point supprimé dans Grist, retiré par le filtre, autre instance affichée) - la section garde son texte, la Lecture et les exports
//    ne l'écrivent plus ;
//  - AMBRE : une ligne que la boucle retient n'a pas sa section (point ajouté dans Grist) - une bande sous la dernière section de la famille la dit, avec « Ajouter sa section » (un titre épinglé sur
//    la ligne et une ligne vide ; la Lecture n'écrit rien pour ce point tant que la section n'est pas ajoutée).
// Une FAMILLE : les sections épinglées qui parcourent les mêmes lignes (même table, même source, même filtre et même tri, dans la même section épinglée du dessus pour un sous-point).
// Les lignes d'une famille se lisent dans les tables du document (LoopRules.iterate, comme la Lecture) : une fois à la pose du document, à chaque fois que ce qui est épinglé change, quand la ligne de la
// page change, quand le widget reprend le focus (des points ajoutés dans Grist entre-temps) - jamais à chaque frappe. Pendant la lecture, les repères restent ceux d'avant ; la fin de la lecture
// refait les décorations (LoopPinned.EVENT, js/loop-sections.js).
const LoopPinned = (function () {
  const EVENT = 'pp:loopPinned';
  // famille -> { ids : les lignes que la boucle retient, dans son ordre, names : { id : le texte de la bulle du titre pour cette ligne }, error : la source ne se lit pas }
  let families = new Map();
  let signature = null;
  let current = null;
  let timer = null;
  let run = 0;
  let wired = false;

  // La famille d'une section épinglée : ce qui fait qu'elles parcourent les mêmes lignes. `enclosing` : la ligne de la section épinglée du dessus ({ table, row }) ou null.
  function keyOf(loop, enclosing) {
    return JSON.stringify([loop.table, loop.via, loop.within, loop.by, loop.all, loop.filter, loop.sort, enclosing ? enclosing.table + '#' + enclosing.row : null]);
  }
  // Ce que la lecture sait d'une section épinglée : { known: false } tant que sa famille n'est pas lue (ou ne se lit pas), { known: true, lost, name } sinon.
  function statusOf(loop, enclosing) {
    if (!loop || !loop.row || enclosing === undefined) return { known: false };
    const family = families.get(keyOf(loop, enclosing));
    if (!family || family.error) return { known: false };
    if (family.ids.indexOf(loop.row) === -1) return { known: true, lost: true, name: '' };
    return { known: true, lost: false, name: family.names[loop.row] || '' };
  }

  // Les lignes d'une famille, lues comme la Lecture les lit. `sample` : une de ses sections (LoopSections.pinnedIn).
  async function readFamily(sample, ctx) {
    const loop = LoopRules.unpinned(sample.loop);
    const failed = { ids: [], names: {}, error: true };
    let tableId = GristAPI.getCurrentTableId();
    let record = GristAPI.getCurrentRecord();
    if (sample.enclosing) {
      // Un sous-point : la ligne du point épinglé du dessus est celle dont la boucle lit ses lignes ; si ce point n'existe plus, rien ne s'y rattache.
      tableId = LoopRules.parentTable(loop);
      if (tableId !== sample.enclosing.table) return failed;
      record = (await ctx.fetchRows(tableId)).find(row => row.id === sample.enclosing.row) || null;
      if (!record) return { ids: [], names: {}, error: false };
    }
    if (!tableId || !record) return failed;
    const result = await LoopRules.iterate(loop, tableId, record, ctx);
    if (result.error) return failed;
    const family = { ids: [], names: {}, error: false };
    const attrs = sample.node.attrs;
    for (const item of result.items) {
      family.ids.push(item.row.id);
      try {
        if (GristAPI.getColumnType(attrs.table, attrs.column) !== 'Attachments') {
          family.names[item.row.id] = String(await Variables.resolveVariable(attrs.table, attrs.column, tableId, record, attrs.format, { loop: LoopRules.itemBinding(loop, item, null) }) || '').trim();
        }
      } catch (e) { family.names[item.row.id] = ''; }
    }
    return family;
  }
  const signatureOf = pinned => { const record = GristAPI.getCurrentRecord(); return (record ? record.id : '') + '|' + pinned.map(entry => (entry.enclosing === undefined ? '?' : keyOf(entry.loop, entry.enclosing)) + '#' + entry.loop.row).join(';'); };

  async function analyse(doc, token) {
    const pinned = LoopSections.pinnedIn(doc);
    const samples = new Map();
    pinned.forEach(entry => {
      if (entry.enclosing === undefined) return;
      const key = keyOf(entry.loop, entry.enclosing);
      if (!samples.has(key)) samples.set(key, entry);
    });
    const ctx = LoopRules.createContext();
    const next = new Map();
    for (const [key, sample] of samples) {
      try { next.set(key, await readFamily(sample, ctx)); } catch (e) { console.warn('[LoopPinned] famille illisible', e); next.set(key, { ids: [], names: {}, error: true }); }
      if (token !== run) return;
    }
    families = next;
    document.dispatchEvent(new Event(EVENT));
  }

  // Relit les familles du document : `force` pour une raison autre qu'un changement du document (ligne de la page, retour du focus). Sans changement de ce qui est épinglé, rien n'est relu.
  function schedule(force) {
    if (!current || !LoopMarks.hasSections()) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const view = current;
      if (!view || view.isDestroyed) return;
      const doc = view.state.doc;
      const pinned = LoopSections.pinnedIn(doc);
      const sig = signatureOf(pinned);
      if (!force && sig === signature) return;
      signature = sig;
      const token = ++run;
      if (!pinned.length) {
        if (families.size) { families = new Map(); document.dispatchEvent(new Event(EVENT)); }
        return;
      }
      analyse(doc, token);
    }, force ? 50 : 350);
  }

  function attach(view) {
    current = view;
    signature = null;
    if (wired) { schedule(true); return; }
    wired = true;
    GristAPI.onRecord(() => schedule(true));
    // Des points ajoutés ou supprimés dans Grist pendant que le widget était à l'arrière-plan : relus quand il reprend le focus.
    window.addEventListener('focus', () => schedule(true));
    schedule(true);
  }
  function detach(view) { if (current === view) { current = null; clearTimeout(timer); } }

  // === Les repères dans le document ===
  const el = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text != null) node.textContent = text; return node; };

  function nameTag(status) {
    const tag = el('span', 'pp-loop-pin-name' + (status.lost ? ' is-lost' : ''), status.lost ? I18n.t('loopPin.lost') : status.name);
    tag.contentEditable = 'false';
    if (!status.lost && !status.name) tag.hidden = true;
    return tag;
  }

  // La bande ambre sous la dernière section d'une famille : les lignes qui n'ont pas la leur, chacune avec « Ajouter sa section », et « Tout ajouter » quand il y en a plusieurs.
  const MAX_ROWS = 5;
  function newBar(view, key, missing) {
    const band = el('div', 'pp-loop-pin-new');
    band.contentEditable = 'false';
    band.setAttribute('role', 'status');
    // Un clic sur un bouton de la bande ne déplace pas la sélection de l'éditeur.
    band.addEventListener('mousedown', event => event.preventDefault());
    band.appendChild(el('div', 'pp-loop-pin-new-title', I18n.t('loopPin.newTitle', { count: missing.length })));
    missing.slice(0, MAX_ROWS).forEach(item => {
      const row = el('div', 'pp-loop-pin-new-row');
      row.appendChild(el('span', 'pp-loop-pin-new-name', item.name || I18n.t('loopPin.unnamed', { id: item.id })));
      const add = el('button', 'pp-loop-pin-new-add', I18n.t('loopPin.add'));
      add.type = 'button';
      add.addEventListener('click', () => addSections(view, key, [item.id]));
      row.appendChild(add);
      band.appendChild(row);
    });
    if (missing.length > MAX_ROWS) band.appendChild(el('div', 'pp-loop-pin-new-more', I18n.t('loopPin.more', { count: missing.length - MAX_ROWS })));
    if (missing.length > 1) {
      const all = el('button', 'pp-loop-pin-new-add pp-loop-pin-new-all', I18n.t('loopPin.addAll', { count: missing.length }));
      all.type = 'button';
      all.addEventListener('click', () => addSections(view, key, missing.map(item => item.id)));
      band.appendChild(all);
    }
    return band;
  }

  // Les décorations de tous les repères des sections épinglées de `pinned` (LoopSections.pinnedIn) : le nom de la ligne à droite de la bulle, la bande ambre sous la dernière section de chaque famille.
  function decorations(pinned, Decoration) {
    const out = [];
    const groups = new Map();
    pinned.forEach(entry => {
      const status = statusOf(entry.loop, entry.enclosing);
      if (!status.known) return;
      const key = keyOf(entry.loop, entry.enclosing);
      const group = groups.get(key) || { rows: new Set(), last: null };
      group.rows.add(entry.loop.row);
      group.last = entry;
      groups.set(key, group);
      out.push(Decoration.widget(entry.bubblePos + entry.node.nodeSize, () => nameTag(status), { side: 1, key: 'pin:' + entry.pos + ':' + (status.lost ? '!' : status.name) }));
    });
    groups.forEach((group, key) => {
      const family = families.get(key);
      const missing = family.ids.filter(id => !group.rows.has(id)).map(id => ({ id, name: family.names[id] || '' }));
      if (!missing.length) return;
      out.push(Decoration.widget(group.last.blocksEnd, view => newBar(view, key, missing), { side: -1, key: 'pin-new:' + group.last.pos + ':' + missing.map(item => item.id + item.name).join('|') }));
    });
    return out;
  }

  // « Ajouter sa section » : les lignes `ids` de la famille `key` reçoivent leur section (LoopSections.addSectionsTransaction), un seul pas d'Annuler.
  function addSections(view, key, ids) {
    const family = families.get(key);
    if (!view || view.isDestroyed || !family) return;
    const entries = LoopSections.pinnedIn(view.state.doc).filter(entry => entry.enclosing !== undefined && keyOf(entry.loop, entry.enclosing) === key);
    const tr = LoopSections.addSectionsTransaction(view.state, entries, family.ids, ids);
    if (!tr) return;
    view.dispatch(tr.scrollIntoView());
    view.focus();
    schedule(true);
  }

  return { EVENT, keyOf, statusOf, decorations, attach, detach, schedule, addSections };
})();
