// La fenêtre « Champ à remplir » d'une bulle de variable (extension « Champs à remplir », ouverte par js/fill-entry.js depuis le bouton de la barre flottante de la bulle) : une case « À remplir dans la Lecture »
// et le texte d'aide du champ vide. « Enregistrer » pose (ou retire) l'attribut `fill` du nœud, en un seul pas d'historique : Annuler le défait. Rien n'est écrit dans le nœud avant « Enregistrer ».
const FillWindow = (function () {
  const HINT_MAX = 80;
  let win = null;
  let refs = null;
  let state = null;   // { editor, pos, node } : la bulle sur laquelle la fenêtre est ouverte

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  function ensureWindow() {
    if (win) return;
    win = ModalBase.create({ id: 'fill-window-modal', titleId: 'fill-window-title', boxClass: 'pp-fill-window', size: 'sm', actionsClass: 'var-modal-actions', onEscape: close, restoreFocus: false });
    const intro = el('p', 'pp-fill-intro');
    const checkRow = el('label', 'pp-fill-check');
    const check = el('input');
    check.type = 'checkbox';
    const checkText = el('span');
    checkRow.append(check, checkText);
    const hintLabel = el('label', 'pp-fill-field-label');
    const hint = el('input');
    hint.type = 'text';
    hint.maxLength = HINT_MAX;
    hint.id = 'fill-window-hint';
    hintLabel.htmlFor = hint.id;
    const hintNote = el('p', 'pp-fill-field-note');
    const why = el('p', 'pp-fill-why');
    why.hidden = true;
    win.body.append(intro, checkRow, hintLabel, hint, hintNote, why);
    const buttons = win.addButtons();
    buttons.cancel.addEventListener('click', close);
    buttons.ok.addEventListener('click', save);
    win.box.addEventListener('keydown', (event) => { if (event.key === 'Enter' && event.target === hint) { event.preventDefault(); save(); } });
    check.addEventListener('change', syncHint);
    refs = { intro, check, checkText, hintLabel, hint, hintNote, why, buttons };
  }

  // Le texte d'aide ne sert qu'à un champ : sans la case cochée, il est grisé.
  function syncHint() { refs.hint.disabled = !refs.check.checked; }

  // La fenêtre sur la bulle posée en `pos` ; sans bulle à cette place, ou pour une colonne qui ne se remplit pas et qui n'est pas déjà un champ, rien (le bouton de la barre est alors grisé).
  function openAt(editor, pos) {
    const node = editor.state.doc.nodeAt(pos);
    if (!node || node.type.name !== 'varBadge') return;
    const marked = FillEntry.normalize(node.attrs.fill);
    const reason = FillEntry.whyNot(node.attrs);
    if (!marked && reason) return;
    ensureWindow();
    state = { editor, pos, node };
    const column = GristAPI.getColumnLabel(node.attrs.table, node.attrs.column) || node.attrs.column;
    win.title.textContent = I18n.t('fill.window.title');
    refs.intro.textContent = I18n.t('fill.window.intro', { column });
    refs.checkText.textContent = I18n.t('fill.window.enable');
    refs.check.checked = !!marked;
    refs.hintLabel.textContent = I18n.t('fill.window.hint');
    refs.hint.placeholder = I18n.t('fill.window.hintPlaceholder');
    refs.hint.value = marked && marked.hint ? marked.hint : '';
    refs.hintNote.textContent = I18n.t('fill.window.hintNote');
    refs.why.hidden = !reason;
    refs.why.textContent = reason ? I18n.t('fill.window.cantNow', { reason: I18n.t(reason) }) : '';
    refs.buttons.cancel.textContent = I18n.t('common.cancel');
    refs.buttons.ok.textContent = I18n.t('common.save');
    syncHint();
    win.show(refs.check);
  }

  function close() {
    if (!win) return;
    const opened = state;
    state = null;
    win.hide();
    // Le focus revient dans le document, sur la bulle choisie.
    if (opened && opened.editor && opened.editor.view) opened.editor.view.focus();
  }

  function save() {
    if (!state) return;
    const { editor, pos, node } = state;
    const current = editor.state.doc.nodeAt(pos);
    // La bulle a changé de place pendant que la fenêtre était ouverte : rien n'est écrit à la mauvaise place.
    if (!current || current.type.name !== 'varBadge' || current.attrs.key !== node.attrs.key) { close(); return; }
    const hint = refs.hint.value.trim().slice(0, HINT_MAX);
    const fill = refs.check.checked ? (hint ? { hint } : {}) : null;
    const before = FillEntry.normalize(current.attrs.fill);
    const changed = JSON.stringify(fill) !== JSON.stringify(before);
    close();
    if (changed) EditorCore.patchNodeAndReselect(editor, pos, Object.assign({}, current.attrs, { fill }));
  }

  return { openAt };
})();
