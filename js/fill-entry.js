// Les champs à remplir vus du socle du widget. Leur code est l'extension « Champs à remplir » (extensions/champs-a-remplir/ : fill-field.js, fill-window.js, fill.css), que Grist Factory Suite active
// ou non (js/extensions.js, js/gfs-link.js). Ce fichier garde ce qui reste quand l'extension est absente et le SEUL point d'entrée par lequel le reste du widget (js/editor-nodes.js, js/floating-toolbars.js,
// js/reader-mode.js, js/main-reader.js, js/main.js) atteint les champs :
//  - la FORME : l'attribut `fill` d'une bulle de variable (`data-fill` dans le HTML enregistré, { hint? } : le texte d'aide du champ vide) est gardé tel quel à l'ouverture, à l'enregistrement et dans les
//    exports (js/editor-nodes.js). Un modèle qui porte des champs s'ouvre et se réenregistre à l'identique avec ou sans l'extension ;
//  - SANS l'extension, RIEN : on ne peut même pas créer un champ (le bouton de la barre de la bulle n'est pas là), la Lecture écrit la valeur comme avant, le PDF, le Word et l'e-mail aussi. Aucune ligne
//    grisée, aucune fenêtre d'installation : il n'y a rien qui existe et qu'on perdrait (décision du 01/12) ;
//  - l'ACTIVATION : le code de l'extension ne se charge qu'au premier usage (un champ dans la Lecture, ou le bouton de la barre), et seulement si GFS la dit active ; l'événement `extensions` de GFS fait
//    apparaître ou disparaître les champs sans recharger la page (`init`).
// Les champs ne vivent que dans la Lecture affichée à l'écran : ni l'impression (ReaderMode.renderInto), ni l'e-mail (ReaderMode.resolvedHtml), ni les exports ne les voient.
const FillEntry = (function () {
  const ID = 'champs-a-remplir';
  // Les types de colonne de Grist qu'un champ sait écrire. Une Référence, une Date et heure, des Pièces jointes : lot suivant (ou jamais, pour les pièces jointes : un jeton d'écriture que GFS ne donne pas).
  const TYPES = ['Text', 'Int', 'Numeric', 'Date', 'Bool', 'Choice', 'ChoiceList'];
  const HINT_MAX = 80;

  // Posé par js/main.js : `rerender()` redessine la Lecture (quand l'extension s'active ou se retire, ou qu'une écriture n'est pas revenue de Grist).
  let hooks = { rerender: () => {} };
  const isActive = () => Extensions.isActive(ID);
  const isLoaded = () => Extensions.isLoaded(ID);

  // La marque d'une bulle telle que le HTML la porte : { hint } ou {} quand elle existe, null sinon (absente, illisible, pas un objet).
  function normalize(fill) {
    if (!fill || typeof fill !== 'object' || Array.isArray(fill)) return null;
    const hint = typeof fill.hint === 'string' ? fill.hint.trim().slice(0, HINT_MAX) : '';
    return hint ? { hint } : {};
  }
  function parse(text) {
    if (!text) return null;
    try { return normalize(JSON.parse(text)); } catch (e) { return null; }
  }

  // Pourquoi la bulle ne peut pas être un champ à remplir : la clé du texte de la raison, ou null quand elle le peut. `attrs` : ceux du nœud (table, column, loop).
  // Seule une colonne de la table de la page se remplit : le chemin de références, la colonne à formule (Grist la calcule), une table liée, une bulle en boucle ou un type que le champ ne sait pas
  // écrire restent en lecture seule.
  function whyNot(attrs) {
    if (!attrs || attrs.loop) return 'fill.why.loop';
    const table = attrs.table;
    const column = attrs.column;
    const page = GristAPI.getCurrentTableId();
    if (!table || !column || (page && table !== page)) return 'fill.why.otherTable';
    if (String(column).indexOf('.') !== -1) return 'fill.why.path';
    const type = GristAPI.getColumnType(table, column);
    if (!type) return 'fill.why.missing';
    if (GristAPI.isFormulaColumn(table, column)) return 'fill.why.formula';
    if (TYPES.indexOf(String(type).split(':')[0]) === -1) return 'fill.why.type';
    return null;
  }

  // === La Lecture ===
  // La Lecture à l'écran demande les champs seulement quand l'extension est active : un seul test, rien d'autre ne change pour le reste (js/main-reader.js).
  const wanted = () => isActive();
  // `node` : ce qui remplace la bulle `badge` dans la Lecture (js/reader-mode.js:resolveReaderBody). Posé seulement pour une bulle marquée, hors boucle : le champ retrouve par là sa table, sa colonne et son
  // texte d'aide. Les attributs sont la seule trace dans le document ; l'extension s'en sert quand elle est chargée.
  function mark(badge, node) {
    if (!node || node.nodeType !== 1 || !badge.hasAttribute('data-fill') || LoopRules.bindingOf(badge)) return;
    const fill = parse(badge.getAttribute('data-fill'));
    if (!fill) return;
    node.setAttribute('data-pp-fill', JSON.stringify(fill));
    node.setAttribute('data-pp-fill-table', badge.getAttribute('data-table') || '');
    node.setAttribute('data-pp-fill-column', badge.getAttribute('data-column') || '');
  }
  // La Lecture vient d'être posée dans `container` (avant sa mise en page : un champ vide a une place) : charge l'extension s'il y a des champs et les branche. Sans champ, ce qui reste d'un rendu d'avant
  // (la bande, la fenêtre de saisie) est retiré. Rejette jamais : une extension qui ne charge pas laisse la Lecture comme avant.
  async function attach(container, wrapper, tableId, record) {
    if (!wrapper.querySelector('[data-pp-fill]')) { if (isLoaded()) FillField.clear(); return; }
    try { await Extensions.ensure(ID); }
    catch (e) { console.warn('[FillEntry] extension indisponible', e); return; }
    FillField.attach(container, wrapper, tableId, record, { rerender: hooks.rerender });
  }
  // La ligne que Grist envoie est celle que la Lecture montre déjà, valeur pour valeur (l'écho d'une écriture dans une autre ligne, ou de la même valeur réécrite) : rien à redessiner, et la saisie en cours
  // reste où elle est. Faux tant que la Lecture ne montre aucun champ.
  function sameAsShown(record, tableId) { return isLoaded() && FillField.sameAsShown(record, tableId); }

  // === La barre de la bulle et sa fenêtre ===
  // Le bouton « Champ à remplir » de la barre flottante d'une bulle (js/floating-toolbars.js:syncVariableActions) : là seulement quand l'extension est active, jamais dans un champ texte ni pour un calcul. Grisé,
  // avec sa raison, pour une colonne qui ne peut pas se remplir (sauf une bulle déjà marquée : on peut toujours la défaire) ; allumé quand la bulle est un champ.
  function syncButton(ui, node, inField) {
    const btn = ui.button('var-fill');
    if (!btn) return;
    const show = isActive() && !inField && node.type.name === 'varBadge';
    btn.hidden = !show;
    if (!show) return;
    const marked = !!normalize(node.attrs.fill);
    const reason = marked ? null : whyNot(node.attrs);
    const title = I18n.t(reason || 'fill.toolbar.title');
    ui.setDisabled('var-fill', !!reason, title);
    btn.setAttribute('aria-label', title);
    ui.setActive('var-fill', marked);
  }
  async function openAt(editor, pos) {
    if (!isActive()) return;
    try { await Extensions.ensure(ID); }
    catch (e) { console.warn('[FillEntry] extension indisponible', e); await Extensions.tellLoadFailed(ID); return; }
    FillWindow.openAt(editor, pos);
  }

  // `api.rerender` : redessine la Lecture ; `api.onActivation` : appelé quand GFS active ou retire l'extension (les champs apparaissent ou disparaissent sans recharger).
  function init(api) {
    hooks = Object.assign(hooks, api || {});
    // Rappelé à chaque changement des extensions ou de leurs sources, et à l'arrivée du contexte : seule l'activation ou le retrait de CETTE extension redessine la Lecture.
    let seen = isActive();
    Extensions.onChange(() => {
      const now = isActive();
      if (now === seen) return;
      seen = now;
      if (api && api.onActivation) api.onActivation();
    });
  }

  return { ID, isActive, isLoaded, normalize, whyNot, wanted, mark, attach, sameAsShown, syncButton, openAt, init };
})();
