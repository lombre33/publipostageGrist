// Réglages > Raccourcis > Touches (js/shortcuts.js) : la liste de toutes les actions, rangées par groupe, avec leur touche actuelle. Un clic sur la
// touche écoute la combinaison suivante ; Échap abandonne, Retour arrière retire la touche, « Par défaut » rend celle d'origine. Une combinaison
// refusée dit pourquoi, sous la touche concernée, et la liste continue d'écouter. Pendant l'écoute, Shortcuts envoie toutes les touches ici : aucune
// action ne part et Échap ne ferme pas la fenêtre. Changer, retirer ou rétablir une touche (une seule, ou toutes d'un coup) est un pas d'Annuler : Ctrl + Z la rend, une fois la fenêtre refermée (js/settings-history.js).
//
// L'onglet réunit deux choses, qu'un commutateur montre l'une après l'autre : « Touches » (ici) et « Abréviations » (js/text-expansion.js). Le choix
// est gardé par navigateur.
const ShortcutsPanel = (function () {
  const VIEW_STORAGE = 'pp_shortcuts_view';
  const VIEWS = ['keys', 'expansion'];

  const byId = id => document.getElementById(id);
  const t = (key, vars) => I18n.t(key, vars);

  // Les touches choisies dans l'historique d'Annuler (js/settings-history.js) : l'état est tout le choix de la personne, un pas rend celui d'avant. Le coin d'état nomme l'action dont la touche a changé, ou dit combien de touches l'ont fait.
  const KEYS_SETTING = {
    read: () => Shortcuts.chosen(),
    write: choices => Shortcuts.restore(choices),
    say: (choices, was) => {
      const ids = Shortcuts.ACTIONS.map(action => action.id).filter(id => choices[id] !== was[id]);
      if (ids.length !== 1) return t('status.keysChanged', { count: ids.length });
      const name = t(Shortcuts.action(ids[0]).label);
      const key = Shortcuts.label(ids[0]);
      return key ? t('status.keySet', { action: name, key }) : t('status.keyNone', { action: name });
    },
  };

  let listEl = null;
  let resetAllButton = null;
  let rows = {};           // id d'action -> { id, li, nameEl, keyButton, resetButton, errorEl }
  let recordingId = null;

  function storedView() {
    const v = PersonStore.get(VIEW_STORAGE);
    return VIEWS.indexOf(v) !== -1 ? v : 'keys';
  }

  // `remember` faux : la vue se montre sans être gardée (le démarrage, l'arrivée de l'espace de GFS) ; lire ne doit jamais écrire (js/person-store.js).
  function showView(view, remember = true) {
    if (VIEWS.indexOf(view) === -1) view = 'keys';
    if (remember) PersonStore.set(VIEW_STORAGE, view); // non retenu (stockage indisponible) : le choix ne survivra pas au rechargement
    VIEWS.forEach(name => {
      const tab = byId('settings-switch-' + name);
      const section = byId('settings-' + name + '-section');
      const on = name === view;
      if (tab) { tab.classList.toggle('active', on); tab.setAttribute('aria-selected', on ? 'true' : 'false'); tab.tabIndex = on ? 0 : -1; }
      if (section) section.hidden = !on;
    });
    if (view !== 'keys') stopRecording();
  }

  function showKeys() {
    showView('keys');
    const first = listEl && listEl.querySelector('.settings-key-btn');
    // Les groupes de touches sont repliés (js/settings-fold.js) : celui de la première touche s'ouvre pour qu'elle reçoive le focus.
    if (first) SettingsFold.reveal(first);
    if (first) first.focus();
  }

  // Écoute d'une combinaison

  function showError(id, message) {
    const row = rows[id];
    if (!row) return;
    row.errorEl.hidden = !message;
    row.errorEl.textContent = message || '';
    row.keyButton.setAttribute('aria-invalid', message ? 'true' : 'false');
  }

  function problemText(combo, result) {
    return t('settings.keys.problem.' + result.problem, { key: Shortcuts.format(combo), action: result.other ? t(result.other.label) : '' });
  }

  function stopRecording() {
    if (recordingId == null) return;
    const row = rows[recordingId];
    recordingId = null;
    Shortcuts.setRecorder(null);
    if (row) { row.keyButton.classList.remove('is-recording'); showError(row.id, ''); renderRow(row.id); }
  }

  function startRecording(id) {
    if (recordingId === id) return;
    stopRecording();
    recordingId = id;
    Shortcuts.setRecorder(onRecordedKey);
    const row = rows[id];
    row.keyButton.focus();
    row.keyButton.classList.add('is-recording');
    row.keyButton.textContent = t('settings.keys.recording');
    row.keyButton.setAttribute('aria-label', t('settings.keys.recordingAria', { action: t(Shortcuts.action(id).label) }));
    showError(id, '');
  }

  // Une touche pressée pendant l'écoute (Shortcuts a déjà arrêté l'événement : ni la fenêtre ni l'éditeur n'en voient rien).
  function onRecordedKey(event) {
    const id = recordingId;
    if (id == null || event.repeat) return;
    const plain = !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey;
    if (plain && event.key === 'Escape') { stopRecording(); return; }
    if (plain && (event.key === 'Backspace' || event.key === 'Delete')) { SettingsHistory.track(KEYS_SETTING, () => Shortcuts.setKey(id, '')); stopRecording(); return; }
    const { combo } = Shortcuts.fromEvent(event);
    if (!combo) return; // un modificateur seul : on attend la suite
    if (Shortcuts.isAltGr(event)) { showError(id, t('settings.keys.problem.altGr')); return; } // sauf Ctrl+Alt+M, la touche de départ de « Commenter la sélection »
    const result = SettingsHistory.track(KEYS_SETTING, () => Shortcuts.setKey(id, combo));
    if (result.problem) { showError(id, problemText(combo, result)); return; }
    stopRecording();
  }

  // Lignes

  function renderRow(id) {
    const row = rows[id];
    if (!row || recordingId === id) return;
    const action = Shortcuts.action(id);
    const key = Shortcuts.label(id);
    const name = t(action.label);
    row.nameEl.textContent = name;
    row.keyButton.textContent = key || t('settings.keys.none');
    row.keyButton.classList.toggle('is-none', !key);
    row.keyButton.setAttribute('aria-label', key ? t('settings.keys.keyAria', { action: name, key }) : t('settings.keys.keyAriaNone', { action: name }));
    const changed = Shortcuts.isChanged(id);
    row.resetButton.disabled = !changed;
    row.resetButton.setAttribute('aria-label', t('settings.keys.resetAria', { action: name }));
    // Grisé, « Par défaut » dit pourquoi en info-bulle (js/lock-reasons.js, cause « state » : un bouton `disabled` ne reçoit pas le clic).
    LockReasons.set(row.resetButton, 'state', changed ? '' : t('lock.keyDefault'), 'lock.keyDefault');
  }

  function build() {
    listEl.textContent = '';
    rows = {};
    Shortcuts.GROUPS.forEach(group => {
      const actions = Shortcuts.ACTIONS.filter(a => a.group === group);
      if (!actions.length) return;
      const heading = document.createElement('h5');
      heading.className = 'settings-keys-group';
      heading.id = 'settings-keys-group-' + group;
      heading.textContent = t('settings.keys.group.' + group);
      const ul = document.createElement('ul');
      ul.className = 'settings-keys-rows';
      ul.setAttribute('aria-labelledby', heading.id);
      actions.forEach(action => {
        const li = document.createElement('li');
        li.className = 'settings-key-row';
        li.dataset.action = action.id;
        const nameEl = document.createElement('span');
        nameEl.className = 'settings-key-name';
        const keyButton = document.createElement('button');
        keyButton.type = 'button';
        keyButton.className = 'settings-key-btn';
        keyButton.addEventListener('click', () => startRecording(action.id));
        keyButton.addEventListener('blur', () => { if (recordingId === action.id) stopRecording(); });
        const resetButton = document.createElement('button');
        resetButton.type = 'button';
        resetButton.className = 'settings-key-reset';
        resetButton.textContent = t('settings.keys.reset');
        resetButton.addEventListener('click', () => { SettingsHistory.track(KEYS_SETTING, () => Shortcuts.resetKey(action.id)); showError(action.id, ''); });
        const errorEl = document.createElement('p');
        errorEl.className = 'settings-key-error';
        errorEl.setAttribute('role', 'alert');
        errorEl.hidden = true;
        li.append(nameEl, keyButton, resetButton, errorEl);
        ul.appendChild(li);
        rows[action.id] = { id: action.id, li, nameEl, keyButton, resetButton, errorEl };
      });
      listEl.append(heading, ul);
    });
    renderAll();
  }

  function renderAll() {
    Object.keys(rows).forEach(renderRow);
    if (resetAllButton) {
      const anyChanged = Shortcuts.ACTIONS.some(a => Shortcuts.isChanged(a.id));
      resetAllButton.disabled = !anyChanged;
      LockReasons.set(resetAllButton, 'state', anyChanged ? '' : t('lock.keysAllDefault'), 'lock.keysAllDefault');
    }
  }

  function wire() {
    listEl = byId('settings-keys-list');
    resetAllButton = byId('settings-keys-reset-all');
    if (!listEl) return;
    build();
    Shortcuts.onChange(renderAll);
    VIEWS.forEach(name => { const tab = byId('settings-switch-' + name); if (tab) tab.addEventListener('click', () => showView(name)); });
    if (resetAllButton) {
      resetAllButton.addEventListener('click', async () => {
        if (!(await Dialogs.confirm({ title: t('settings.keys.confirmResetAll'), confirmLabel: t('settings.keys.resetAll'), danger: true }))) return;
        SettingsHistory.track(KEYS_SETTING, () => Shortcuts.resetAll());
        Object.keys(rows).forEach(id => showError(id, ''));
        resetAllButton.focus();
      });
    }
    // Changer d'onglet ou fermer la fenêtre arrête l'écoute en cours.
    document.querySelectorAll('.settings-tab').forEach(tab => tab.addEventListener('click', stopRecording));
    const close = byId('settings-close');
    if (close) close.addEventListener('click', stopRecording);
    showView(storedView(), false);
    // Hébergé par GFS, la vue gardée vient de l'espace de l'app, qui arrive avec le contexte, après ce chargement.
    PersonStore.onLoaded(() => showView(storedView(), false));
  }

  wire();

  return { showKeys, showView, stopRecording };
})();
