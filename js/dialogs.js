// Saisies et confirmations du widget : deux fenêtres à la place de window.prompt et window.confirm, sur la base commune (js/modal-base.js : titre et
// boutons fixes, Tab et Échap tenus, thème).
//  Dialogs.prompt({ title, label?, message?, value?, placeholder?, confirmLabel?, secret? }) -> Promise<string | null> (null : annulé ; '' : champ laissé
//  vide ; `secret` : le champ masque ce qui s'y tape, un mot de passe)
//  Dialogs.confirm({ title, message, details?, detailsLabel?, confirmLabel?, danger?, signal? }) -> Promise<boolean> (`details` : un texte replié sous le message, derrière « Détails ») ;
//  Dialogs.confirm({ title, message, confirmLabel?, danger?, signal? }) -> Promise<boolean> (`signal` : un AbortSignal ; qu'il soit interrompu et CETTE fenêtre se ferme comme sous un clic sur Annuler - la question est retirée par celui qui la posait
//    (js/table-consent.js, quand GFS pose lui-même la sienne pour un import en coulisse) ; sans effet sur une autre fenêtre ouverte depuis)
//  Dialogs.confirmWithCheckbox({ title, message, confirmLabel?, danger?, checkboxLabel, helpLabel?, onHelp? }) -> Promise<{ confirmed, checked }> (la même confirmation, avec une case sous le message - « Ne plus afficher » - décochée à
//    l'ouverture ; `checked` n'est vrai que si la personne a coché la case ET confirmé : « Annuler » et Échap n'en retiennent rien. `helpLabel` et `onHelp` (facultatifs, ensemble) : un lien sous le message qui ouvre une aide par-dessus la fenêtre,
//    sans la fermer - la question reste posée derrière l'aide)
//  Dialogs.choose({ title, message, choices, cancelLabel? }) -> Promise<string | null> (`value` du choix cliqué ; null : annulé, Échap compris)
//    choices : [{ value, label, primary?, unavailable? }] dans l'ordre d'affichage, à droite de « Annuler » (qui reste le premier bouton) ; le focus arrive sur le
//    choix `primary`, à défaut sur « Annuler ». `unavailable` : la raison (un texte) d'un choix qui ne peut pas se faire ici : le bouton est grisé (`aria-disabled`, jamais retiré), la raison est son `title`, son clic ne choisit rien et le focus ne lui arrive jamais.
//  Dialogs.notice({ title, message, closeLabel? }) -> Promise<void> (une information, un seul bouton qui ferme ; Échap aussi ; le focus arrive sur lui)
// Ne s'appelle qu'avec `await` : la fenêtre n'arrête pas le script comme la boîte du navigateur. Une seule fenêtre, réutilisée : une demande qui
// arrive pendant qu'une autre est ouverte annule la première (résolue comme un clic sur Annuler). Aucun texte ici sauf « Annuler », « Valider » et « Fermer » par
// défaut ; titre, libellé et verbe du bouton viennent de l'appelant.
// Clavier : Entrée valide depuis le champ (pas pendant une composition de texte), Échap annule, Tab tourne entre le champ et les deux boutons. Le
// focus arrive sur le champ (texte sélectionné) ou sur « Valider » ; pour une confirmation destructrice (`danger`), sur « Annuler », pour qu'un
// Entrée distrait ne supprime rien. À la fermeture, le focus revient à l'élément qui l'avait à l'ouverture.
const Dialogs = (function () {
  const el = Dom.el;

  let win = null;
  let refs = null;
  let current = null; // demande en cours : { finish(value), cancelValue }

  function ensure() {
    if (win) return;
    win = ModalBase.create({
      id: 'pp-dialog-modal', titleId: 'pp-dialog-title', size: 'sm', boxClass: 'pp-dialog-box', actionsClass: 'var-modal-actions',
      onEscape: () => { if (current) current.finish(current.cancelValue); },
    });
    const message = el('p', 'pp-dialog-message');
    message.id = 'pp-dialog-message';
    const label = el('label', 'pp-dialog-label');
    label.id = 'pp-dialog-input-label';
    label.htmlFor = 'pp-dialog-input';
    const input = el('input', 'pp-dialog-input');
    input.id = 'pp-dialog-input';
    input.type = 'text';
    input.autocomplete = 'off';
    input.spellcheck = false;
    // La case d'une confirmation `confirmWithCheckbox` ; cachée (et donc hors de Tab) pour toutes les autres demandes.
    const checkRow = el('label', 'pp-dialog-check');
    checkRow.hidden = true;
    const checkBox = el('input');
    checkBox.type = 'checkbox';
    checkBox.id = 'pp-dialog-check';
    const checkText = el('span');
    checkRow.append(checkBox, checkText);
    // Le lien d'aide d'une confirmation `confirmWithCheckbox` qui en donne un (`helpLabel`, `onHelp`) : sous le message, avant la case ; caché pour toutes les autres demandes.
    const help = Dom.button('pp-dialog-help');
    help.id = 'pp-dialog-help';
    help.hidden = true;
    // Le détail d'une demande (`details`, facultatif) : replié sous le message, derrière « Détails » (`detailsLabel`). Une demande d'accord tient en trois phrases ; ce qui sert à retrouver une
    // table ou à comprendre ce qu'elle garde reste à un clic (audit d'interface du 23/12, n° 6). Caché pour toutes les autres demandes ; refermé à chaque ouverture.
    const details = el('details', 'pp-dialog-details');
    details.id = 'pp-dialog-details';
    const detailsSummary = el('summary', 'pp-dialog-details-summary');
    const detailsText = el('p', 'pp-dialog-details-text');
    details.append(detailsSummary, detailsText);
    details.hidden = true;
    win.body.append(message, details, label, input, help, checkRow);
    const { cancel, ok } = win.addButtons();
    refs = { message, details: { box: details, summary: detailsSummary, text: detailsText }, label, input, help, cancel, ok, choices: [], check: { row: checkRow, box: checkBox, text: checkText } };
  }

  // Les boutons d'une demande `choose` n'existent que le temps de la fenêtre : retirés à la fermeture, « Valider » reprend sa place pour la demande
  // suivante.
  function clearChoices() {
    refs.choices.forEach(button => button.remove());
    refs.choices = [];
  }

  // Ce que la fenêtre montre pour cette demande : titre, message, champ (saisie seulement) et libellés des deux boutons de base.
  function fill(opts, isPrompt, hasChoices, withCheckbox) {
    const { message, details, label, input, help, cancel, ok, check } = refs;
    details.box.hidden = !opts.details;
    details.box.open = false;
    details.summary.textContent = opts.details ? (opts.detailsLabel || I18n.t('common.details')) : '';
    details.text.textContent = opts.details || '';
    help.hidden = !(withCheckbox && opts.helpLabel && typeof opts.onHelp === 'function');
    help.textContent = help.hidden ? '' : opts.helpLabel;
    check.row.hidden = !withCheckbox;
    check.box.checked = false;
    check.text.textContent = withCheckbox ? (opts.checkboxLabel || '') : '';
    win.title.textContent = opts.title || '';
    message.textContent = opts.message || '';
    message.hidden = !opts.message;
    label.textContent = opts.label || '';
    label.hidden = !isPrompt || !opts.label;
    input.hidden = !isPrompt;
    input.value = isPrompt && opts.value != null ? String(opts.value) : '';
    input.type = opts.secret ? 'password' : 'text';
    input.placeholder = opts.placeholder || '';
    // Le champ est nommé par son libellé, sinon par le titre ; la fenêtre est décrite par le message quand il y en a un.
    input.setAttribute('aria-labelledby', opts.label ? 'pp-dialog-input-label' : 'pp-dialog-title');
    if (opts.message) win.box.setAttribute('aria-describedby', 'pp-dialog-message');
    else win.box.removeAttribute('aria-describedby');
    cancel.textContent = opts.cancelLabel || I18n.t('common.cancel');
    ok.textContent = opts.confirmLabel || I18n.t('common.confirm');
    ok.hidden = hasChoices;
  }

  // Les boutons d'une demande `choose`, à droite d'« Annuler ». Rend celui qui prend le focus : le dernier `primary`, à défaut « Annuler ».
  function addChoices(choices, finish) {
    let first = refs.cancel;
    choices.forEach(choice => {
      const button = el('button', choice.primary && !choice.unavailable ? 'var-modal-primary' : '', choice.label);
      button.type = 'button';
      if (choice.unavailable) { button.setAttribute('aria-disabled', 'true'); button.title = choice.unavailable; } else button.onclick = () => finish(choice.value);
      win.actions.append(button);
      refs.choices.push(button);
      if (choice.primary && !choice.unavailable) first = button;
    });
    return first;
  }

  function ask(opts, kind) {
    ensure();
    if (current) current.finish(current.cancelValue);
    return new Promise(resolve => {
      const { input, cancel, ok } = refs;
      const isPrompt = kind === 'prompt';
      const isNotice = kind === 'notice';
      const withCheckbox = kind === 'confirmWithCheckbox';
      const choices = kind === 'choose' ? (opts.choices || []) : null;
      const cancelValue = isPrompt || choices ? null : (isNotice ? undefined : (withCheckbox ? { confirmed: false, checked: false } : false));
      let done = false;
      const finish = value => {
        if (done) return;
        done = true;
        current = null;
        win.hide();
        clearChoices();
        resolve(value);
      };
      current = { finish, cancelValue };
      // Une question retirée avant même d'être montrée, ou pendant qu'elle l'est : elle se ferme comme sous « Annuler » ; `finish` est sans effet quand une autre demande l'a déjà remplacée.
      if (opts.signal) {
        if (opts.signal.aborted) { finish(cancelValue); return; }
        opts.signal.addEventListener('abort', () => finish(cancelValue), { once: true });
      }
      // Une information n'a qu'un bouton, « Fermer » : celui d'« Annuler », sous son nom ; « Valider » est caché comme pour un choix.
      fill(isNotice ? Object.assign({}, opts, { cancelLabel: opts.closeLabel || I18n.t('common.close') }) : opts, isPrompt, !!choices || isNotice, withCheckbox);
      cancel.onclick = () => finish(cancelValue);
      refs.help.onclick = () => { if (typeof opts.onHelp === 'function') opts.onHelp(); };
      ok.onclick = () => finish(isPrompt ? input.value : (withCheckbox ? { confirmed: true, checked: refs.check.box.checked } : true));
      const firstFocus = choices ? addChoices(choices, finish) : (isPrompt ? input : (isNotice || opts.danger ? cancel : ok));
      input.onkeydown = event => {
        if (event.key !== 'Enter' || event.isComposing) return;
        event.preventDefault();
        ok.click();
      };
      win.show(firstFocus);
      if (isPrompt) input.select();
    });
  }

  return {
    prompt: opts => ask(opts || {}, 'prompt'),
    confirm: opts => ask(opts || {}, 'confirm'),
    confirmWithCheckbox: opts => ask(opts || {}, 'confirmWithCheckbox'),
    choose: opts => ask(opts || {}, 'choose'),
    notice: opts => ask(opts || {}, 'notice'),
  };
})();
