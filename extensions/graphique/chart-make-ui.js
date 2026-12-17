// La fenêtre « Créer un graphique » (ligne du menu « Ajouter une image », index.html, js/main-toolbar.js ; ouverte par js/chart-entry.js) : le panneau « Ajouter une visualisation » du module graphique du kit
// (kit/js/graphique/panneau.js, celui que Grist BI écrit : consigne 131 de GFS), posé dans une fenêtre de Publipostage+. Le panneau choisit la forme, la table, les colonnes et les réglages, dessine son aperçu sur
// les vraies lignes de la table et porte ses boutons « Ajouter » et « Annuler » ; cette fenêtre ne garde que ce qui est à Publipostage+ : son titre (celui du panneau est masqué), le lot de lignes (celles qui sont
// liées à la ligne du document, ou toute la table : deux cases d'option à droite du titre), les tables et leurs lignes qu'elle lui donne (chart-host.js), la liaison réglée à la validation quand elle manque,
// la pose du graphique à la place du curseur (ou le changement de celui qui est sélectionné : il garde sa taille, sa place et son habillage) et la reprise d'un graphique déjà posé. La définition d'un graphique
// est celle du module (chart-module.js) ; elle est gardée sur l'image, dans le modèle (`chartSpec`), jamais dans Grist.
// Elle est la sœur de la fenêtre « Graphique de la page » (chart-block.js) : mêmes lignes du graphique (liées ou toute la table), même liaison, mêmes textes pour ce qui manque. Quand le lot choisi ne peut pas
// donner de lignes (la liaison n'est pas encore réglée, aucune ligne n'est sélectionnée dans Grist, aucune ligne n'est liée à celle qui l'est), le panneau reçoit toute la table et la fenêtre dit pourquoi : il a
// toujours des lignes à tracer, et le graphique posé se dessinera pour chaque ligne du document.
const ChartMakeUi = (function () {
  const el = Dom.el;

  const DEFAULT_WIDTH_PX = ChartEntry.DEFAULT_WIDTH_PX;
  const DEFAULT_HEIGHT_PX = ChartEntry.DEFAULT_HEIGHT_PX;

  let win = null;
  let refs = null;
  // La fenêtre ouverte : { token, editing, pos (le graphique que l'on change), table (celle que le panneau a lue en dernier), scope (le lot choisi), scopes (le choix de chaque table), why (pourquoi le lot choisi
  // n'a pas pu servir), notice, last (la définition que le panneau a dessinée en dernier), panel, kit, focused (le focus est déjà allé dans le panneau) }. Une ouverture de plus (ou une fermeture) change `session` : ce que l'ancienne attendait ne fait plus rien.
  let state = null;
  let session = 0;

  // Les tables et les lignes que Grist a rendues au widget (GristAPI : sans les tables internes du widget ni les colonnes d'aide de Grist).
  const currentTable = () => GristAPI.getCurrentTableId();
  const hasTable = table => ChartHostSource.tablesOf().indexOf(table) !== -1;
  const sameTable = table => !!table && table === currentTable();
  const needsLink = table => !!table && !sameTable(table) && !GristAPI.getLinkRule(table);
  // Le lot d'une table que la personne n'a pas encore choisi : « liées » dès qu'une règle de liaison existe entre cette table et celle du document, sinon toute la table (comme la fenêtre « Graphique de la page »).
  const defaultScope = table => (table && !sameTable(table) && GristAPI.getLinkRule(table) ? 'linked' : 'all');
  const isCurrent = token => !!state && token === session && !!win && win.isOpen();

  function ensure() {
    if (win) return;
    // restoreFocus: false : le focus revient à l'éditeur (closeWindow), pas à la ligne du menu - la sélection y est restée.
    win = ModalBase.create({ id: 'pp-chartmake-modal', titleId: 'pp-chartmake-title', size: 'lg', boxClass: 'pp-chart-box pp-chartmake-box', onEscape: closeWindow, restoreFocus: false });
    // Le lot de lignes, à droite du titre (la fenêtre n'a pas de hauteur à perdre) : deux vraies cases d'option, flèches et Tab.
    const rows = el('div', 'pp-chartmake-rows');
    rows.setAttribute('role', 'radiogroup');
    const rowsLabel = el('span', 'pp-dialog-label');
    rowsLabel.id = 'pp-chartmake-rows-label';
    rows.setAttribute('aria-labelledby', rowsLabel.id);
    const linked = rowChoice('linked');
    const all = rowChoice('all');
    rows.append(rowsLabel, linked.label, all.label);
    win.box.querySelector('.pp-modal-header').appendChild(rows);
    // Ce que la fenêtre dit sous son titre quand il y a quelque chose à dire : le lot de lignes qui n'a pas pu servir, un graphique qui ne se reprend pas.
    const note = el('p', 'pp-chart-note pp-chartmake-note');
    note.setAttribute('role', 'status');
    note.hidden = true;
    // La zone du panneau : de hauteur fixe (celle de la fenêtre), le panneau y défile seul.
    const host = el('div', 'pp-chartmake-host');
    win.body.append(note, host);
    refs = { rowsLabel, linked, all, note, host };
  }

  function rowChoice(value) {
    const label = el('label', 'pp-chart-option');
    const input = el('input');
    input.type = 'radio';
    input.name = 'pp-chartmake-rows';
    input.value = value;
    input.addEventListener('change', () => { if (input.checked) pickScope(value); });
    const text = el('span', 'pp-chart-option-name');
    label.append(input, text);
    return { label, input, text };
  }

  // Le lot de lignes
  // Les deux cases d'option et la note sous le titre. La table du graphique est celle du document : « liées » ne donnerait que la ligne affichée, un seul point ; seule « toute la table » a un sens.
  function renderScope() {
    const { linked, all, note } = refs;
    const off = sameTable(state.table);
    if (off && state.scope === 'linked') state.scope = 'all';
    linked.input.checked = state.scope === 'linked';
    all.input.checked = state.scope === 'all';
    // Les cases ne servent qu'une fois le panneau monté : avant, il n'y a encore rien à relire.
    all.input.disabled = !state.panel;
    linked.input.disabled = off || !state.panel;
    linked.label.classList.toggle('is-off', off);
    // Une case grisée dit sa raison au survol (la fenêtre n'a pas de ligne à perdre pour la répéter) ; ce qui change ce que montre l'aperçu, lui, est écrit.
    linked.label.title = I18n.t(off ? 'chart.make.rows.sameTable' : 'chart.rows.linked.detail');
    const lines = [];
    if (state.notice) lines.push(state.notice);
    if (!off && state.scope === 'linked' && state.why) lines.push(I18n.t('chart.make.rows.' + state.why, { table: state.table }));
    note.textContent = lines.join(' ');
    note.hidden = !lines.length;
  }
  // Un autre lot : le panneau relit les lignes de sa table sans perdre les réglages (il se rouvre sur la définition qu'il avait dessinée en dernier, quand c'est celle de sa table : sur une table sans ligne,
  // rien n'a été dessiné et le panneau repart des réglages de départ de la table).
  function pickScope(value) {
    if (!state || state.scope === value) return;
    state.scope = value;
    state.scopes[state.table] = value;
    state.why = '';
    renderScope();
    reopen(state, state.last && state.last.table === state.table ? state.last : null);
  }

  // Ce que le panneau lit : les colonnes et les lignes de la table `id` pour le lot choisi. Un lot qui ne peut pas donner de lignes (liaison à régler, aucune ligne sélectionnée, aucune ligne liée, lignes illisibles)
  // laisse place à toute la table, avec sa raison sous le titre. Une table qui ne se lit pas lève l'erreur : le panneau le dit.
  async function load(st, id) {
    if (!isCurrent(st.token)) return { lignes: [] };
    st.table = id;
    st.scope = st.scopes[id] || defaultScope(id);
    let scope = st.scope;
    let why = '';
    const record = GristAPI.getCurrentRecord();
    if (sameTable(id)) scope = 'all';
    else if (scope === 'linked' && needsLink(id)) { scope = 'all'; why = 'needsLink'; } else if (scope === 'linked' && !record) { scope = 'all'; why = 'noRecord'; }
    let made = null;
    if (scope === 'linked') {
      try {
        made = await GristAPI.withReadPass(() => ChartHostSource.sourceOf({ scope: 'linked', table: id, tableId: currentTable(), record }));
        if (!made.source.lignes.length) { made = null; why = 'noRows'; }
      } catch (e) {
        console.warn('[ChartMakeUi] lignes liées illisibles', e);
        made = null;
        why = 'unresolved';
      }
    }
    if (!made) made = await GristAPI.withReadPass(() => ChartHostSource.sourceOf({ scope: 'all', table: id }));
    if (!isCurrent(st.token) || st.table !== id) return { lignes: [] };
    st.why = why;
    renderScope();
    // Le focus va dans le panneau (sa forme choisie) dès que la table est lue et que le panneau s'est dessiné : il redessine ses formes à ce moment-là, un focus pris avant serait perdu.
    if (!st.focused) { st.focused = true; setTimeout(() => { if (isCurrent(st.token) && st.panel) st.panel.focaliser(); }, 0); }
    return { colonnes: made.source.colonnes, lignes: made.source.lignes };
  }

  // Le panneau voit passer, par `monter` puis par `mettre`, chaque dessin qu'il fait : le dernier (hors celui, vide, qui efface l'aperçu) est celui à rouvrir quand le lot de lignes change.
  function watching(graphique, st) {
    const keep = (params) => {
      const definition = params && params.definition;
      if (definition && typeof definition === 'object' && definition.type && definition.type !== 'none') st.last = definition;
    };
    return Object.assign({}, graphique, {
      monter(element, params) {
        keep(params);
        const answer = graphique.monter(element, params);
        if (!answer || !answer.ok || !answer.vue) return answer;
        const view = answer.vue;
        return Object.assign({}, answer, { vue: Object.assign({}, view, { mettre(changes) { keep(changes); return view.mettre(changes); } }) });
      },
    });
  }

  // (Re)donne au panneau ses tables, ce qu'il faut pour les lire, la langue, le thème et, pour reprendre un graphique, sa définition. Le thème est celui du document (clair, police du système) : l'aperçu montre ce qui sera posé.
  function reopen(st, definition) {
    const names = ChartHostSource.tablesOf();
    const initial = currentTable() && names.indexOf(currentTable()) !== -1 ? currentTable() : '';
    st.panel.definir({
      source: { tables: names.map(id => ({ id, nom: id })), charger: id => load(st, id), tableInitiale: st.table || initial },
      langue: I18n.getLang(),
      theme: ChartModule.documentTheme(st.kit),
      definition: definition || undefined,
    });
  }

  // Ce que la fenêtre montre à la place du panneau : une phrase, et pour une panne un bouton qui ferme.
  function showMessage(key, failed) {
    const text = el('p', 'pp-chart-note' + (failed ? ' pp-chart-error' : ''));
    text.setAttribute('role', failed ? 'alert' : 'status');
    text.textContent = I18n.t(key);
    if (!failed) { refs.host.replaceChildren(text); return; }
    const close = Dom.button('var-modal-primary');
    close.textContent = I18n.t('common.close');
    close.addEventListener('click', closeWindow);
    refs.host.replaceChildren(text, close);
    close.focus();
  }

  // Le panneau monté dans la fenêtre : le module et sa feuille se chargent à la première ouverture. Un graphique que l'on change se rouvre sur sa définition ; celle que le module ne lit pas (l'ancien format, une
  // définition abîmée) ne se reprend pas : la fenêtre le dit, et valider pose un nouveau graphique à sa place.
  async function begin(st, found, raw) {
    let loaded;
    let definition = null;
    try {
      loaded = await ChartModule.loadPanel();
      if (found && found.node.attrs.chartData) {
        // Un graphique importé d'un fichier : ses chiffres sont dans le nœud, pas dans une table de Grist, le panneau n'a rien à reprendre. Choisir une table le remplace (`add` retire les chiffres du fichier).
        st.notice = I18n.t('chart.make.imported');
      } else if (found) {
        const read = raw ? await ChartModule.readDefinition(raw) : { ok: false, raison: 'invalide' };
        if (read.ok) definition = read.definition;
        else st.notice = ChartModule.refusalText(read) + ' ' + I18n.t('chart.make.replace');
      }
    } catch (e) {
      if (isCurrent(st.token)) { console.warn('[ChartMakeUi] module des graphiques indisponible', e); showMessage('chart.make.unavailable', true); }
      return;
    }
    if (!isCurrent(st.token)) return;
    st.kit = loaded.kit;
    st.panel = loaded.creerPanneau({ graphique: watching(loaded.graphique, st), onAjouter: made => add(st, made), onAnnuler: closeWindow });
    refs.host.replaceChildren(st.panel.element);
    if (definition) {
      st.last = definition;
      st.scopes[definition.table] = found.node.attrs.chartScope === 'all' ? 'all' : 'linked';
      st.table = definition.table;
      if (!hasTable(definition.table)) st.notice = I18n.t('chart.make.gone');
    }
    renderScope();
    reopen(st, definition);
  }

  function closeWindow() {
    if (!win || !win.isOpen()) return;
    session += 1;
    const panel = state && state.panel;
    if (state) state.panel = null;
    if (panel) panel.detruire();
    refs.host.replaceChildren();
    win.hide();
    EditorCore.focusEditor();
  }

  // Ouvre la fenêtre : pour changer le graphique créé qui est sélectionné s'il y en a un, sinon pour en insérer un à la place du curseur. Faux quand l'éditeur n'est pas modifiable.
  function open() {
    const ed = EditorCore.getEditor();
    if (!ed || !ed.isEditable) return false;
    ensure();
    const found = ChartEntry.selectedNode(ed, 'made');
    const raw = found ? ChartModule.parse(found.node.attrs.chartSpec) : null;
    session += 1;
    state = { token: session, editing: !!found, pos: found ? found.pos : null, table: '', scope: 'all', scopes: {}, why: '', notice: '', last: null, panel: null, kit: null, focused: false };
    const { rowsLabel, linked, all } = refs;
    win.title.textContent = I18n.t(found ? 'chart.title.edit' : 'chart.make.title.new');
    rowsLabel.textContent = I18n.t('chart.rows.label');
    linked.text.textContent = I18n.t('chart.make.rows.linked');
    all.text.textContent = I18n.t('chart.make.rows.all');
    all.label.title = I18n.t('chart.rows.all.detail');
    renderScope();
    showMessage('chart.make.loading');
    win.show();
    begin(state, found, raw);
    return true;
  }

  // « Ajouter » (ou « Enregistrer ») du panneau : pose le graphique à la place du curseur (jamais à celle de ce qui est sélectionné : il s'ajoute derrière) ou change celui qui est sélectionné, qui garde sa taille, sa
  // place et son habillage. Faux quand rien n'a été posé : le panneau le dit et reste ouvert.
  async function add(st, definition) {
    const ed = EditorCore.getEditor();
    if (!ed || !definition || !isCurrent(st.token)) return false;
    const scope = st.scope;
    // Les lignes liées demandent la liaison entre la table du graphique et celle du document : réglée ici si elle ne l'est pas encore, comme à l'insertion d'une bulle d'une autre table ;
    // refusée, la fenêtre reste ouverte.
    if (scope === 'linked' && needsLink(definition.table) && !(await Variables.ensureLinkConfigured({ table: definition.table }))) return false;
    const text = await ChartModule.writeDefinition(definition);
    if (!text || text.length > ChartModule.MAX_SPEC_CHARS || !isCurrent(st.token)) return false;
    const name = ChartModule.nameOf(definition);
    const attrs = { src: null, alt: I18n.t('chart.alt', { name }), chartSection: null, chartSpec: text, chartData: null, chartScope: scope, chartName: name };
    const current = st.editing ? ed.state.doc.nodeAt(st.pos) : null;
    if (current && current.type.name === 'editorImage') {
      EditorCore.patchNodeAndReselect(ed, st.pos, Object.assign({}, current.attrs, attrs));
    } else {
      const selection = ed.state.selection;
      const chain = ed.chain().focus();
      if (!selection.empty) chain.setTextSelection(selection.to);
      chain.insertImage(Object.assign({ width: DEFAULT_WIDTH_PX + 'px', height: DEFAULT_HEIGHT_PX + 'px' }, attrs)).run();
    }
    closeWindow();
    return true;
  }

  return { open };
})();
