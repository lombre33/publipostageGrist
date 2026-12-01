// Les champs à remplir dans la Lecture (extension « Champs à remplir », posée par js/fill-entry.js). Une bulle marquée « à remplir » (attribut `fill`, js/editor-nodes.js) devient un champ que la personne remplit DEPUIS le
// document : un clic ouvre une petite saisie sous le champ, et la valeur s'écrit dans UNE cellule de la ligne affichée (UpdateRecord, comme js/export-date.js), quand elle valide ou quitte la saisie.
// Ce que fait ce fichier :
//  - `attach` : la Lecture vient d'être posée (js/reader-mode.js:renderRecord) ; chaque valeur marquée prend son fond, son texte d'aide quand elle est vide, et la bande du haut dit « 5 sur 8 » et l'état de l'écriture.
//    Une colonne qui ne se remplit pas (formule, lecture seule) garde sa valeur, verrouillée, avec sa raison en info-bulle ;
//  - la saisie suit le type de la colonne : texte (une ligne, ou plusieurs si la valeur en a déjà), nombre, date (le calendrier du navigateur), liste de choix, plusieurs choix, case à cocher (un clic) ;
//  - une saisie ne change rien tant qu'elle n'est pas validée, et valider une valeur inchangée n'écrit rien ;
//  - la saisie vit HORS de la Lecture (dans <body>) : l'écho de Grist, qui redessine la Lecture, ne la détruit jamais ; à chaque rendu elle se rattache au nouveau champ, et si la valeur a changé dans Grist pendant
//    qu'on écrivait, une ligne le dit (la dernière écriture gagne, comme dans Grist - rien n'est fusionné lettre par lettre) ;
//  - `sameAsShown` : une ligne identique à celle déjà montrée ne redessine rien.
// La valeur écrite revient de Grist (onRecord) et redessine la Lecture ; si Grist ne la renvoie pas (colonne hors de la vue), la Lecture est redessinée avec la valeur écrite après un court délai.
const FillField = (function () {
  const ECHO_WAIT_MS = 1500;
  const SELECTOR = '[data-pp-fill]';

  let shown = null;    // la Lecture montrée : { container, tableId, record, json, fields, strip }
  let editor = null;   // la saisie ouverte : { field, rowId, baseline, pop, control, note, error }
  let status = { kind: 'idle', at: null };
  let hooks = { rerender: () => {} };
  let wiredContainer = null;
  const writes = GristAPI.createWriteQueue();

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };
  const baseType = type => String(type || '').split(':')[0];
  const labelOf = field => GristAPI.getColumnLabel(field.table, field.column) || field.column;
  const locale = () => (I18n.getLang() === 'en' ? 'en-US' : 'fr-FR');

  // Une cellule vide : rien, texte vide, liste sans élément. Un zéro, un faux ne le sont pas.
  const isBlank = value => value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0);
  // Deux valeurs de cellule pour la même chose : deux vides se valent, sinon la même écriture JSON.
  const sameValue = (a, b) => (isBlank(a) && isBlank(b)) || JSON.stringify(a) === JSON.stringify(b);
  // Un champ « rempli » pour la bande : une valeur, ou une case cochée.
  const isFilled = (field, record) => (field.type === 'Bool' ? record[field.column] === true : !isBlank(record[field.column]));

  // Le jour d'une cellule Date (en secondes, à minuit UTC), en « AAAA-MM-JJ », ou ''.
  function isoOf(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return new Date(value * 1000).toISOString().slice(0, 10);
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : '';
  }
  // Ce qu'une valeur dit à la personne (la ligne « a changé dans Grist »).
  function textOf(field, value) {
    if (Array.isArray(value)) return value.join(', ');
    if (field.type === 'Date') { const iso = isoOf(value); return iso ? new Date(iso + 'T00:00:00Z').toLocaleDateString(locale(), { timeZone: 'UTC' }) : ''; }
    if (field.type === 'Bool') return I18n.t(value === true ? 'varFmt.boolChecked' : 'varFmt.boolUnchecked');
    return value == null ? '' : String(value);
  }

  // === La Lecture ===
  function readFields(wrapper) {
    return Array.from(wrapper.querySelectorAll(SELECTOR)).map((span) => {
      const table = span.getAttribute('data-pp-fill-table') || '';
      const column = span.getAttribute('data-pp-fill-column') || '';
      let hint = '';
      try { hint = String((JSON.parse(span.getAttribute('data-pp-fill')) || {}).hint || ''); } catch (e) { hint = ''; }
      // Pourquoi il ne se remplit pas : un document ouvert en lecture seule (rien ne s'écrirait), ou une colonne que le champ ne sait pas écrire (js/fill-entry.js:whyNot).
      const reason = GristAPI.isDocumentReadOnly() ? 'fill.why.readOnly' : FillEntry.whyNot({ table, column });
      return { span, table, column, type: baseType(GristAPI.getColumnType(table, column)), hint, reason };
    });
  }

  function decorate(field, record) {
    const span = field.span;
    span.classList.add('pp-fill');
    // Un champ verrouillé n'a rien « à remplir » : vide, il ne montre pas de texte d'aide.
    const empty = !field.reason && field.type !== 'Bool' && isBlank(record[field.column]);
    if (field.reason) {
      span.classList.add('pp-fill-locked');
      span.title = I18n.t('fill.field.locked', { reason: I18n.t(field.reason) });
    } else {
      span.setAttribute('tabindex', '0');
      span.setAttribute('role', 'button');
      span.setAttribute('aria-haspopup', field.type === 'Bool' ? 'false' : 'dialog');
    }
    if (empty) {
      span.classList.add('pp-fill-empty');
      span.setAttribute('data-fill-hint', field.hint || I18n.t('fill.field.empty'));
    }
    span.setAttribute('aria-label', I18n.t('fill.field.aria', { name: labelOf(field), value: empty ? I18n.t('fill.field.valueEmpty') : span.textContent.trim() }));
  }

  // La bande du haut : « Champs à remplir : 5 sur 8 » à gauche, l'état de la dernière écriture à droite.
  function buildBar() {
    const strip = el('div', 'pp-fill-bar');
    strip.setAttribute('role', 'status');
    const progress = el('span', 'pp-fill-progress');
    const state = el('span', 'pp-fill-state');
    strip.append(progress, state);
    return { strip, progress, state };
  }
  function paintBar() {
    if (!shown || !shown.strip) return;
    // Seuls les champs que la personne peut remplir comptent (une colonne à formule, un document en lecture seule : rien à faire) ; sans aucun, la bande n'a rien à dire.
    const fillable = shown.fields.filter(field => !field.reason);
    const done = fillable.filter(field => isFilled(field, shown.record)).length;
    shown.strip.strip.hidden = fillable.length === 0;
    shown.strip.progress.textContent = I18n.t('fill.bar.progress', { done, total: fillable.length });
    const state = shown.strip.state;
    state.className = 'pp-fill-state' + (status.kind === 'saved' ? ' is-saved' : status.kind === 'failed' ? ' is-failed' : '');
    if (status.kind === 'saving') state.textContent = I18n.t('fill.bar.saving');
    else if (status.kind === 'saved') state.textContent = I18n.t('fill.bar.saved', { time: status.at.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) });
    else if (status.kind === 'failed') state.textContent = I18n.t('fill.bar.failed');
    else state.textContent = '';
  }

  function wire(container) {
    if (wiredContainer === container) return;
    wiredContainer = container;
    container.addEventListener('click', (event) => {
      const field = fieldAt(event.target);
      if (field) { event.preventDefault(); activate(field); }
    });
    container.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const field = fieldAt(event.target);
      if (field && event.target === field.span) { event.preventDefault(); activate(field); }
    });
  }
  // Le champ (qui se remplit) sous `target`, ou null.
  function fieldAt(target) {
    const span = target && target.closest ? target.closest('.pp-fill') : null;
    const field = shown && span ? shown.fields.find(candidate => candidate.span === span) : null;
    return field && !field.reason ? field : null;
  }

  // La Lecture vient d'être posée dans `container`, avec `wrapper` (son contenu) pour la ligne `record` de `tableId`. Appelée avant la mise en page : un champ vide a sa place.
  function attach(container, wrapper, tableId, record, options) {
    hooks = Object.assign(hooks, options || {});
    const fields = readFields(wrapper);
    shown = { container, tableId, record, json: JSON.stringify(record), fields, strip: null };
    fields.forEach(field => decorate(field, record));
    shown.strip = buildBar();
    container.insertBefore(shown.strip.strip, container.firstChild);
    wire(container);
    paintBar();
    relink();
  }
  // La Lecture ne montre plus de champ (un document sans champ, l'extension retirée) : la saisie se ferme.
  function clear() {
    closeEditor({ focus: false });
    shown = null;
  }
  const sameAsShown = (record, tableId) => !!shown && shown.container.isConnected && tableId === shown.tableId && JSON.stringify(record) === shown.json;

  // === La saisie ===
  // Un contrôle : { node, focus(), read() -> { value } | { error: clé }, set(valeur), instant }. `instant` : choisir une valeur la valide (liste de choix).
  function textControl(field, baseline) {
    const multiline = typeof baseline === 'string' && baseline.indexOf('\n') !== -1;
    const input = el(multiline ? 'textarea' : 'input');
    if (!multiline) input.type = 'text';
    input.setAttribute('aria-label', labelOf(field));
    const set = value => { input.value = value == null ? '' : String(value); };
    set(baseline);
    return { node: input, focus: () => { input.focus(); input.select(); }, read: () => ({ value: input.value }), set, multiline };
  }
  function numberControl(field, baseline) {
    const input = el('input');
    input.type = 'text';
    input.inputMode = 'decimal';
    input.setAttribute('aria-label', labelOf(field));
    const set = value => { input.value = typeof value === 'number' ? String(value).replace('.', I18n.getLang() === 'en' ? '.' : ',') : ''; };
    set(baseline);
    function read() {
      const raw = input.value.trim();
      if (raw === '') return { value: null };
      const number = Number(raw.replace(/[\s  ]/g, '').replace(',', '.'));
      if (!Number.isFinite(number)) return { error: 'fill.edit.badNumber' };
      if (field.type === 'Int' && !Number.isInteger(number)) return { error: 'fill.edit.badInteger' };
      return { value: number };
    }
    return { node: input, focus: () => { input.focus(); input.select(); }, read, set };
  }
  function dateControl(field, baseline) {
    const input = el('input');
    input.type = 'date';
    input.setAttribute('aria-label', labelOf(field));
    const set = value => { input.value = isoOf(value); };
    set(baseline);
    function read() {
      if (!input.value) return { value: null };
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.value);
      return match ? { value: Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / 1000 } : { error: 'fill.edit.badDate' };
    }
    return { node: input, focus: () => input.focus(), read, set };
  }
  // Les choix de la colonne, plus la valeur déjà écrite quand elle n'en fait pas partie (Grist l'accepte).
  function choicesOf(field, baseline) {
    const choices = (GristAPI.getColumnChoices(field.table, field.column) || []).slice();
    (Array.isArray(baseline) ? baseline : [baseline]).forEach((value) => { if (typeof value === 'string' && value && choices.indexOf(value) === -1) choices.unshift(value); });
    return choices;
  }
  function choiceControl(field, baseline, pick) {
    let current = typeof baseline === 'string' ? baseline : '';
    const list = el('div', 'pp-fill-list');
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', labelOf(field));
    const options = [{ value: '', text: I18n.t('fill.edit.none') }].concat(choicesOf(field, baseline).map(value => ({ value, text: value })));
    const buttons = options.map((option) => {
      const button = el('button', 'pp-fill-option', option.text);
      button.type = 'button';
      button.setAttribute('role', 'option');
      button.addEventListener('click', () => { current = option.value; mark(); pick(); });
      list.appendChild(button);
      return { button, option };
    });
    const mark = () => buttons.forEach(({ button, option }) => button.setAttribute('aria-selected', option.value === current ? 'true' : 'false'));
    mark();
    const focus = () => { const selected = buttons.find(({ option }) => option.value === current) || buttons[0]; selected.button.focus(); };
    return { node: list, focus, read: () => ({ value: current }), set: (value) => { current = typeof value === 'string' ? value : ''; mark(); }, instant: true };
  }
  function choiceListControl(field, baseline) {
    const chosen = new Set(Array.isArray(baseline) ? baseline : []);
    const list = el('div', 'pp-fill-list');
    list.setAttribute('role', 'group');
    list.setAttribute('aria-label', labelOf(field));
    const boxes = choicesOf(field, baseline).map((value) => {
      const row = el('label', 'pp-fill-option');
      const box = el('input');
      box.type = 'checkbox';
      box.value = value;
      box.checked = chosen.has(value);
      row.append(box, el('span', '', value));
      list.appendChild(row);
      return box;
    });
    const focus = () => { if (boxes[0]) boxes[0].focus(); };
    return {
      node: list, focus,
      read: () => ({ value: boxes.filter(box => box.checked).map(box => box.value) }),
      set: (value) => { const next = new Set(Array.isArray(value) ? value : []); boxes.forEach((box) => { box.checked = next.has(box.value); }); },
    };
  }
  function buildControl(field, baseline, pick) {
    if (field.type === 'Int' || field.type === 'Numeric') return numberControl(field, baseline);
    if (field.type === 'Date') return dateControl(field, baseline);
    if (field.type === 'Choice') return choiceControl(field, baseline, pick);
    if (field.type === 'ChoiceList') return choiceListControl(field, baseline);
    return textControl(field, baseline);
  }

  function button(text, className, onClick) {
    const node = el('button', className || '', text);
    node.type = 'button';
    node.addEventListener('click', onClick);
    return node;
  }

  function activate(field) {
    if (field.type === 'Bool') { write(field, shown.record[field.column] !== true, shown.record.id); return; }
    openEditor(field);
  }

  function openEditor(field) {
    closeEditor({ focus: false });
    const rowId = shown.record.id;
    const baseline = shown.record[field.column];
    const pop = el('div', 'pp-fill-pop');
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', labelOf(field));
    pop.appendChild(el('p', 'pp-fill-label', labelOf(field)));
    const state = { field, rowId, baseline, pop, control: null, note: null, error: null };
    state.control = buildControl(field, baseline, () => commit());
    pop.appendChild(state.control.node);
    if (!state.control.instant) {
      const actions = el('div', 'pp-fill-actions');
      actions.append(
        button(I18n.t('fill.edit.clear'), '', () => { state.control.set(null); commit(); }),
        el('span', 'pp-fill-spacer'),
        button(I18n.t('fill.edit.cancel'), '', () => closeEditor({ focus: true })),
        button(I18n.t('fill.edit.ok'), 'pp-fill-primary', () => commit()),
      );
      pop.appendChild(actions);
    }
    state.onKey = onKey;
    state.onOutside = onOutside;
    state.onMove = place;
    pop.addEventListener('keydown', onKey);
    pop.addEventListener('focusout', onFocusOut);
    document.addEventListener('pointerdown', onOutside, true);
    window.addEventListener('resize', place);
    document.addEventListener('scroll', place, true);
    editor = state;
    document.body.appendChild(pop);
    Layers.raise(pop);
    field.span.classList.add('pp-fill-open');
    place();
    state.control.focus();
  }

  function closeEditor(options) {
    if (!editor) return;
    const state = editor;
    editor = null;
    state.pop.removeEventListener('keydown', onKey);
    state.pop.removeEventListener('focusout', onFocusOut);
    document.removeEventListener('pointerdown', onOutside, true);
    window.removeEventListener('resize', place);
    document.removeEventListener('scroll', place, true);
    state.field.span.classList.remove('pp-fill-open');
    const back = !options || options.focus !== false;
    const hadFocus = state.pop.contains(document.activeElement);
    state.pop.remove();
    Layers.release(state.pop);
    if (back && hadFocus && state.field.span.isConnected) state.field.span.focus();
  }

  // Valide la saisie : une valeur illisible reste ouverte avec sa raison ; une valeur inchangée n'écrit rien.
  function commit() {
    if (!editor) return false;
    const result = editor.control.read();
    if (result.error) { showError(result.error); return false; }
    const { field, rowId, baseline } = editor;
    closeEditor({ focus: true });
    if (!sameValue(result.value, baseline)) write(field, result.value, rowId);
    return true;
  }
  function showError(key) {
    if (!editor) return;
    if (!editor.error) { editor.error = el('p', 'pp-fill-error'); editor.error.setAttribute('role', 'alert'); editor.pop.appendChild(editor.error); }
    editor.error.textContent = I18n.t(key);
    place();
  }
  // « Cette valeur a changé dans Grist pendant que vous écriviez » : la dernière écriture gagne, mais la personne le sait et peut garder la valeur de Grist.
  function showChanged(current) {
    if (!editor) return;
    if (editor.note) editor.note.remove();
    const note = el('div', 'pp-fill-note');
    note.setAttribute('role', 'status');
    note.appendChild(el('span', '', I18n.t('fill.edit.changed', { value: textOf(editor.field, current) })));
    note.appendChild(button(I18n.t('fill.edit.keepTheirs'), '', () => { editor.control.set(current); editor.baseline = current; clearChanged(); editor.control.focus(); }));
    editor.pop.appendChild(note);
    editor.note = note;
    place();
  }
  function clearChanged() {
    if (!editor || !editor.note) return;
    editor.note.remove();
    editor.note = null;
    place();
  }
  // Le rendu qui vient d'avoir lieu a remplacé les champs : la saisie ouverte se rattache au nouveau champ de la même colonne, et dit si la valeur de Grist a changé pendant ce temps.
  function relink() {
    if (!editor || !shown) return;
    const old = editor.field;
    const field = shown.fields.find(candidate => candidate.table === old.table && candidate.column === old.column);
    if (!field || field.reason || shown.record.id !== editor.rowId) { closeEditor({ focus: false }); return; }
    editor.field = field;
    field.span.classList.add('pp-fill-open');
    const current = shown.record[field.column];
    const mine = editor.control.read();
    if (!sameValue(current, editor.baseline) && !(mine.error === undefined && sameValue(mine.value, current))) showChanged(current);
    else clearChanged();
    place();
  }

  function place() {
    if (!editor) return;
    const margin = 8;
    const rect = editor.field.span.getBoundingClientRect();
    const pop = editor.pop;
    const width = pop.offsetWidth;
    const height = pop.offsetHeight;
    const left = Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin));
    let top = rect.bottom + 6;
    if (top + height > window.innerHeight - margin && rect.top - height - 6 >= margin) top = rect.top - height - 6;
    top = Math.max(margin, Math.min(top, window.innerHeight - height - margin));
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
  }

  function onKey(event) {
    if (!editor) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeEditor({ focus: true }); return; }
    if (event.key !== 'Enter') return;
    const target = event.target;
    // Une ligne de texte se valide par Entrée, un texte de plusieurs lignes par Ctrl + Entrée ; Entrée sur un bouton ou un choix fait ce que le bouton fait.
    if (target.tagName === 'BUTTON' || target.tagName === 'INPUT' && target.type === 'checkbox') return;
    if (target.tagName === 'TEXTAREA' && !event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    commit();
  }
  // Le focus quitte la saisie (Tab au-delà du dernier bouton, clic ailleurs dans la page) : la saisie est validée, comme en quittant un champ de formulaire.
  function onFocusOut(event) {
    if (!editor || !event.relatedTarget || editor.pop.contains(event.relatedTarget)) return;
    commit();
  }
  function onOutside(event) {
    if (!editor || editor.pop.contains(event.target)) return;
    commit();
  }

  // === L'écriture ===
  // Une cellule, par UpdateRecord : la valeur d'un ChoiceList s'écrit encodée (['L', ...]), le reste tel quel. Les écritures passent l'une après l'autre.
  function write(field, value, rowId) {
    const { table, column } = field;
    const encoded = field.type === 'ChoiceList' ? (Array.isArray(value) && value.length ? ['L'].concat(value) : null) : value;
    status = { kind: 'saving', at: null };
    paintBar();
    return writes.enqueue(() => grist.docApi.applyUserActions([['UpdateRecord', table, rowId, { [column]: encoded }]])).then(() => {
      status = { kind: 'saved', at: new Date() };
      paintBar();
      expectEcho(table, rowId, column, value);
    }, (error) => {
      console.error('[FillField] écriture refusée', error);
      status = { kind: 'failed', at: null };
      paintBar();
    });
  }
  // Grist renvoie la ligne écrite (onRecord), qui redessine la Lecture. Une colonne hors de la vue n'en renvoie rien : la Lecture est alors redessinée avec la valeur écrite.
  function expectEcho(table, rowId, column, value) {
    setTimeout(() => {
      if (!shown || shown.tableId !== table || shown.record.id !== rowId || sameValue(shown.record[column], value)) return;
      hooks.rerender(Object.assign({}, shown.record, { [column]: value }));
    }, ECHO_WAIT_MS);
  }

  return { attach, clear, sameAsShown };
})();
