// Panneau Réglages : Langue (rechargement de la page, I18n.storeLang), Thème (js/person-store.js + data-theme sur <html>, les couleurs « Grist Factory » ou « Grist » : data-palette, et le choix « Par défaut » / « Mise en forme » des bulles et des puces de l'éditeur,
// data-bubble-marks sur <html>, et la case « Éditeur hors ligne » : la clé du navigateur que lit le script de index.html pour démarrer l'éditeur depuis vendor/editeur), Touche de déclenchement (js/person-store.js, relue par
// Variables.triggerChar), Email (la messagerie qui ouvre le lien du mode Email, gardée par MailtoExport.setMailClient, et la case de l'avertissement « Email trop long », MailtoExport.setLengthWarning), Marges de page (par modèle, avec quatre préréglages, la chaîne qui lie les quatre marges et la
// mention d'un macro-modèle) et Crédits (statique). Le thème, les bulles et les puces, la touche de déclenchement et la messagerie se défont par Ctrl + Z (js/settings-history.js). Même convention d'ouverture et de fermeture que les autres fenêtres (style.display, pas de fermeture au
// clic sur le fond). Langue et Touche de déclenchement rechargent la page, qui rouvre le modèle où la personne était (reloadKeepingTemplate, takeReopenId). Hébergée par GFS, la langue est celle de GFS
// (consigne 019) : les cases de Réglages sont grisées avec la raison (applyLanguageLock) et la page suit un changement fait dans GFS de la même façon (followGfsLanguage).
const Settings = (function () {
  const TRIGGER_KEY_STORAGE = 'pp_trigger_char';
  const THEME_STORAGE = 'pp_theme';
  const THEMES = ['system', 'light', 'dark'];

  function getTheme() {
    const v = PersonStore.get(THEME_STORAGE);
    return THEMES.indexOf(v) !== -1 ? v : 'system';
  }

  // `system` retire l'attribut plutôt que d'y écrire quoi que ce soit : la palette sombre bascule alors sur la seule requête média
  // `prefers-color-scheme` (cf. css/style.css), sans qu'aucun code n'ait à observer le thème du système.
  function applyTheme(theme) {
    const value = THEMES.indexOf(theme) !== -1 ? theme : 'system';
    if (value === 'system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', value);
  }

  function setTheme(theme) {
    const value = THEMES.indexOf(theme) !== -1 ? theme : 'system';
    PersonStore.set(THEME_STORAGE, value); // non retenu (stockage indisponible) : le choix ne survivra pas au rechargement
    applyTheme(value);
  }

  // Appliqué dès le chargement de ce fichier, pas seulement à l'ouverture des Réglages : sinon l'app s'affiche en clair puis bascule, ce qui se voit. Hébergé par GFS, le thème vient de l'espace de l'app, qui
  // arrive avec le contexte (js/person-store.js) : il est repris à ce moment-là si le contexte n'était pas encore là au chargement de ce fichier.
  applyTheme(getTheme());
  PersonStore.onLoaded(() => applyTheme(getTheme()));

  // Les couleurs de l'app (Thème > Couleurs, demande du 01/12) : « Grist Factory » (`factory`, au départ : nos couleurs) ou « Grist » (`grist` : l'app suit l'instance de Grist au plus près, css/style.css). Un seul
  // attribut sur <html>, `data-palette="grist"`, que « Grist Factory » retire : rien à redessiner, et le choix s'applique à l'instant comme le thème. Dans GFS, l'ambiance choisie chez GFS passe devant (css/gfs-ambiance.css) :
  // la case est alors grisée avec la raison (applyPaletteLock).
  const PALETTE_STORAGE = 'pp_palette';
  const getPalette = () => (PersonStore.get(PALETTE_STORAGE) === 'grist' ? 'grist' : 'factory');

  function applyPalette(value) {
    if (value === 'grist') document.documentElement.setAttribute('data-palette', 'grist');
    else document.documentElement.removeAttribute('data-palette');
  }

  function setPalette(value) {
    const next = value === 'grist' ? 'grist' : 'factory';
    PersonStore.set(PALETTE_STORAGE, next); // non retenu (stockage indisponible) : le choix ne survivra pas au rechargement
    applyPalette(next);
  }

  applyPalette(getPalette());
  PersonStore.onLoaded(() => applyPalette(getPalette()));

  // Les bulles de variable, les bulles « Calcul », les puces (date, heure, email, nom, numéro de ligne) et les fiches « & » de l'éditeur : « Par défaut » elles gardent leur aspect pâle, toujours facile à repérer ;
  // « Mise en forme » elles montrent la couleur, le surlignage, le souligné et le barré qu'on leur a donnés (js/editor-nodes.js:showTextMarks les relève dans la vue, css/variable-actions.css les montre sous
  // l'attribut). Un seul choix pour tous, propre à la personne (demande du 22/10). Comme le thème, il s'applique à l'instant (un attribut sur <html>, rien à redessiner) et dès le chargement de ce fichier ;
  // « Par défaut » retire l'attribut. Il ne touche ni l'enregistrement, ni la Lecture, ni les exports : ils écrivent déjà la mise en forme.
  const BUBBLE_MARKS_STORAGE = 'pp_bubble_marks';

  const getBubbleMarks = () => (PersonStore.get(BUBBLE_MARKS_STORAGE) === 'marks' ? 'marks' : 'default');

  function applyBubbleMarks(value) {
    if (value === 'marks') document.documentElement.setAttribute('data-bubble-marks', 'marks');
    else document.documentElement.removeAttribute('data-bubble-marks');
  }

  function setBubbleMarks(value) {
    const next = value === 'marks' ? 'marks' : 'default';
    PersonStore.set(BUBBLE_MARKS_STORAGE, next); // non retenu (stockage indisponible) : le choix ne survivra pas au rechargement
    applyBubbleMarks(next);
  }

  applyBubbleMarks(getBubbleMarks());
  PersonStore.onLoaded(() => applyBubbleMarks(getBubbleMarks()));

  // Les quatre choix de la personne que Ctrl + Z défait (js/settings-history.js) : `read` est ce qui s'applique à la page (pour le thème et les bulles, l'attribut de <html> : un stockage refusé ne change donc pas ce qu'on voit), `write` ce que le
  // geste écrit, `say` le texte du coin d'état.
  const said = (labelKey, valueText) => value => I18n.t('status.settingSet', { setting: I18n.t(labelKey), value: valueText(value) });
  const THEME_SETTING = {
    read: () => document.documentElement.getAttribute('data-theme') || 'system',
    write: setTheme,
    say: said('settings.tab.theme', value => I18n.t('settings.theme.' + value)),
  };
  const PALETTE_SETTING = {
    read: () => (document.documentElement.getAttribute('data-palette') === 'grist' ? 'grist' : 'factory'),
    write: setPalette,
    say: said('settings.palette.title', value => I18n.t('settings.palette.' + value)),
  };
  const BUBBLE_MARKS_SETTING = {
    read: () => (document.documentElement.getAttribute('data-bubble-marks') === 'marks' ? 'marks' : 'default'),
    write: setBubbleMarks,
    say: said('settings.bubbleMarks.title', value => I18n.t('settings.bubbleMarks.' + value)),
  };
  // Le rappel « images sans texte alternatif » à l'export (js/alt-reminder.js, qui garde la préférence) : une case de l'onglet Thème, défaite par Ctrl + Z comme les autres choix.
  const ALT_REMINDER_SETTING = {
    read: () => (AltReminder.isOn() ? 'on' : 'off'),
    write: value => AltReminder.setOn(value === 'on'),
    say: said('settings.accessibility.title', value => I18n.t('settings.accessibility.' + value)),
  };
  // L'info-bulle de valeur d'une bulle (js/variable-tip.js, qui garde la préférence) : une case de la section « Bulles et puces dans l'éditeur », défaite par Ctrl + Z comme les autres choix.
  const VARIABLE_TIP_SETTING = {
    read: () => (VariableTip.isOn() ? 'on' : 'off'),
    write: value => VariableTip.setOn(value === 'on'),
    say: said('settings.bubbleMarks.title', value => I18n.t('settings.varTip.' + value)),
  };
  // La typographie française à la frappe (js/french-typography.js, qui garde la préférence) : une case de la section « Saisie », défaite par Ctrl + Z comme les autres choix.
  const FRENCH_TYPOGRAPHY_SETTING = {
    read: () => (FrenchTypography.isOn() ? 'on' : 'off'),
    write: value => FrenchTypography.setOn(value === 'on'),
    say: said('settings.typing.title', value => I18n.t('settings.typing.' + value)),
  };
  // Le compteur de mots, de signes et de pages (js/word-count.js, qui garde la préférence) : une case de la section « Saisie », défaite par Ctrl + Z comme les autres choix.
  const WORD_COUNT_SETTING = {
    read: () => (WordCount.isOn() ? 'on' : 'off'),
    write: value => WordCount.setOn(value === 'on'),
    say: said('settings.wordCount.label', value => I18n.t('settings.wordCount.' + value)),
  };
  const TRIGGER_SETTING = {
    read: () => Variables.triggerChar(),
    write: value => PersonStore.set(TRIGGER_KEY_STORAGE, value),
    say: said('settings.triggerKey.name', value => value),
  };
  // La touche des fiches (js/mention.js, consigne 112 de GFS : « & » à défaut, « @ » étant réservé aux personnes) : défaite par Ctrl + Z comme celle des variables. Une touche que la liste n'accepte plus (devenue celle des variables, par exemple) n'est pas remise : c'est un réglage changé depuis.
  const MENTION_CHAR_SETTING = {
    read: () => Mention.storedChar(),
    write: value => { if (Mention.setTriggerChar(value)) throw ActionHistory.conflict(I18n.t('history.settingChanged')); },
    say: said('settings.mention.char', value => value),
  };
  const MAIL_CLIENT_SETTING = {
    read: () => MailtoExport.getMailClient(),
    write: value => MailtoExport.setMailClient(value),
    say: said('settings.tab.mailClient', value => I18n.t('settings.mailClient.' + value)),
  };
  // L'adresse du webmail Zimbra (js/mailto-export.js, qui la garde et la normalise : clé `pp_zimbra_url`) : le champ de l'onglet Email, défait par Ctrl + Z comme les autres choix.
  const ZIMBRA_URL_SETTING = {
    read: () => MailtoExport.getZimbraUrl(),
    // `write` ne sert qu'à défaire et rétablir : le champ reprend alors l'adresse posée (le geste de la personne, lui, laisse le champ tel qu'elle l'a tapé : syncZimbraUrl).
    write: value => { const url = MailtoExport.setZimbraUrl(value); syncZimbraUrl(true); return url; },
    say: said('settings.mailClient.zimbraWebUrl.label', value => value || I18n.t('settings.mailClient.zimbraWebUrl.none')),
  };
  // L'avertissement « Email trop long » (js/mailto-export.js, qui garde la préférence ; la case « Ne plus afficher » de la fenêtre l'éteint) : une case de l'onglet Email, défaite par Ctrl + Z comme les autres choix.
  const EMAIL_LENGTH_SETTING = {
    read: () => (MailtoExport.getLengthWarning() ? 'on' : 'off'),
    write: value => MailtoExport.setLengthWarning(value === 'on'),
    say: said('settings.emailLength.title', value => I18n.t('settings.emailLength.' + value)),
  };

  const byId = id => document.getElementById(id);
  const all = selector => Array.from(document.querySelectorAll(selector));

  // Réglage par modèle (pas global comme langue/touche ci-dessus) : brouillon dans PageLayout, persisté seulement au prochain "Enregistrer" - même
  // philosophie que l'en-tête/pied de page (js/header-footer-preview.js).
  const marginInputsOfPage = () => ({
    top: byId('settings-margin-top'),
    right: byId('settings-margin-right'),
    bottom: byId('settings-margin-bottom'),
    left: byId('settings-margin-left'),
  });

  // Les préréglages de l'onglet Marges (mm) : ceux de Word. « Classiques » est son « Normal » (2,54 cm, aussi le réglage de Google Docs), « Étroites » 1,27 cm, « Larges » 2,54 cm en haut et en bas et 5,08 cm de chaque côté ;
  // « Aucune » n'en laisse pas. PageLayout les borne pour la page (une petite page ne garde pas 50,8 mm de chaque côté) : celui qui est « en place » est celui que PageLayout poserait à l'identique
  // (boundedMarginsMm), pas celui dont les nombres sont écrits ici. Les nombres de l'info-bulle de chacun sont dans js/i18n.js (settings.pageMargins.presetTip.*).
  const MARGIN_SIDES = ['top', 'right', 'bottom', 'left'];
  const MARGIN_PRESETS = [
    { id: 'none', margins: { top: 0, right: 0, bottom: 0, left: 0 } },
    { id: 'narrow', margins: { top: 12.7, right: 12.7, bottom: 12.7, left: 12.7 } },
    { id: 'classic', margins: { top: 25.4, right: 25.4, bottom: 25.4, left: 25.4 } },
    { id: 'wide', margins: { top: 25.4, right: 50.8, bottom: 25.4, left: 50.8 } },
  ];
  // Les champs montrent le dixième de millimètre : deux marges qui s'écrivent pareil sont les mêmes.
  const MARGIN_SAME_MM = 0.05;

  // « Lier les quatre marges » : un réglage de la personne tant que la page est ouverte, pas du modèle (rien n'est enregistré, rien n'est gardé d'un chargement à l'autre). Éteint au départ : les quatre champs
  // restent indépendants, comme avant. Allumé, la valeur saisie dans l'un s'applique aux quatre (wireMarginInputs) ; il ne change rien tant qu'on ne saisit pas.
  let marginsLinked = false;

  const marginPresetButtons = () => all('.settings-margins-presets button');
  const presetOf = button => MARGIN_PRESETS.find(preset => preset.id === button.dataset.marginPreset);

  // Le préréglage est en place quand les marges d'à présent sont celles que PageLayout poserait pour lui.
  function presetInPlace(preset) {
    const margins = PageLayout.getMarginsMm();
    const bounded = PageLayout.boundedMarginsMm(preset.margins);
    return MARGIN_SIDES.every(side => Math.abs(bounded[side] - margins[side]) < MARGIN_SAME_MM);
  }

  // Le préréglage en place est enfoncé (aria-pressed, `.active` du commutateur) ; aucun quand les marges sont à la main.
  function syncMarginPresets() {
    marginPresetButtons().forEach(button => {
      const on = presetInPlace(presetOf(button));
      button.classList.toggle('active', on);
      button.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  // Le bouton à deux états (aria-pressed, `.is-on`) dont l'icône dit l'état : chaîne accrochée quand les marges sont liées, écartée sinon.
  function syncMarginLink() {
    const button = byId('settings-margins-link');
    if (!button) return;
    button.classList.toggle('is-on', marginsLinked);
    button.setAttribute('aria-pressed', marginsLinked ? 'true' : 'false');
    Dom.setMarkup(button, Icons.svg(marginsLinked ? 'marginsLinked' : 'marginsUnlinked'));
  }

  // Recopie l'état réel de PageLayout dans les 4 champs. PageLayout borne les marges (cf. MIN_CONTENT_MM) : sans cette recopie, un champ pouvait
  // afficher 150 alors que la mise en page appliquait 137.4, et l'utilisateur n'avait aucun moyen de le savoir. Un champ dont l'affichage
  // correspond déjà à la valeur retenue n'est pas réécrit - réécrire pendant la frappe déplacerait le curseur.
  function syncMarginInputs(marginInputs) {
    const margins = PageLayout.getMarginsMm();
    // Plafond de chaque champ = dimension de la page dans son sens, moins la surface imprimable minimale (index.html garde les valeurs du portrait
    // : 277 en haut/bas, 190 à gauche/droite). En paysage les deux paires s'échangent - sans cela le sélecteur plafonnait à 190 un côté qui peut
    // aller à 277. Un macro-modèle « Selon chaque modèle » plafonne les quatre sur le côté court du format (PageLayout.getMarginLimitsMm) : ses marges doivent tenir dans la page
    // de chaque modèle, portrait ou paysage.
    const maxBySide = PageLayout.getMarginLimitsMm();
    Object.keys(marginInputs).forEach(side => {
      const input = marginInputs[side];
      if (!input) return;
      input.max = Math.floor(maxBySide[side] - PageLayout.MIN_CONTENT_MM);
      const rounded = Math.round(margins[side] * 10) / 10;
      if (parseFloat(input.value) !== rounded) input.value = rounded;
    });
    syncMarginPresets();
  }

  // Pose ces marges (mm) sur la page : PageLayout les borne, les champs et les préréglages montrent ce qui est retenu, l'éditeur se remet en page et le modèle est marqué modifié. Une saisie et un préréglage passent par là.
  function applyMargins(marginInputs, sides) {
    PageLayout.setMarginsMm(Object.assign({}, PageLayout.getMarginsMm(), sides));
    syncMarginInputs(marginInputs);
    Editor.refreshLayout();
    // Événement DOM plutôt qu'un appel direct : ce module n'a aucune raison de connaître js/main.js (auto-save). main.js écoute cet événement
    // pour marquer le brouillon "modifié" - sans ça, changer uniquement les marges sans toucher au texte ne déclenchait jamais d'auto-save.
    document.dispatchEvent(new CustomEvent('pp:marginsChanged'));
  }

  // Chaque frappe dans un champ de marge pose la marge à l'écran, mais Ctrl + Z ne la défait pas chiffre par chiffre : la saisie entière est un seul geste de l'historique (js/history-markers.js), posé quand le champ est quitté
  // ou validé (`change`, `blur`), ou que Réglages se ferme.
  let marginTyping = null;
  function endMarginTyping() {
    if (!marginTyping) return;
    marginTyping.commit({ alone: true });
    marginTyping = null;
  }

  function wireMarginInputs(marginInputs) {
    Object.keys(marginInputs).forEach(side => {
      const input = marginInputs[side];
      if (!input) return;
      input.addEventListener('input', () => {
        const v = parseFloat(input.value);
        if (!Number.isFinite(v) || v < 0) return;
        if (!marginTyping) marginTyping = HistoryMarkers.begin('page');
        // Liées, les quatre marges prennent la valeur saisie ; PageLayout borne ensuite chaque paire (un grand nombre ne laisse pas le même à la largeur et à la hauteur).
        applyMargins(marginInputs, marginsLinked ? { top: v, right: v, bottom: v, left: v } : { [side]: v });
      });
      input.addEventListener('change', endMarginTyping);
      input.addEventListener('blur', endMarginTyping);
    });
  }

  // Un préréglage pose ses quatre marges d'un clic. Celui qui est déjà en place ne change rien (et ne marque pas le modèle modifié). Quatre marges qui ne sont plus égales (« Larges ») ne sont plus « liées » : la
  // chaîne se relâche, sinon la saisie suivante les écraserait toutes d'un coup.
  function wireMarginPresets(marginInputs) {
    marginPresetButtons().forEach(button => {
      const preset = presetOf(button);
      if (!preset) return;
      button.title = I18n.t('settings.pageMargins.presetTip.' + preset.id);
      button.addEventListener('click', () => {
        if (marginsLinked && MARGIN_SIDES.some(side => preset.margins[side] !== preset.margins.top)) {
          marginsLinked = false;
          syncMarginLink();
        }
        if (!presetInPlace(preset)) HistoryMarkers.track('page', () => applyMargins(marginInputs, preset.margins));
      });
    });
  }

  function wireMarginLink() {
    const button = byId('settings-margins-link');
    if (!button) return;
    button.title = I18n.t('settings.pageMargins.linkTip');
    syncMarginLink();
    button.addEventListener('click', () => {
      marginsLinked = !marginsLinked;
      syncMarginLink();
    });
  }

  // La case cochée est la langue de la page (à l'ouverture de Réglages, et quand « Annuler » laisse la langue d'avant).
  function checkLangRadios() {
    all('input[name="settings-lang"]').forEach(r => { r.checked = (r.value === I18n.getLang()); });
  }

  // Hébergée par une GFS qui donne la langue (consigne 019), le choix de langue est celui de GFS, un seul pour toutes ses apps : les deux cases sont grisées, jamais masquées, et une phrase dit où la choisir.
  // Seule, ou avec une GFS qui ne la donne pas, rien ne change. Posé à chaque ouverture de Réglages, et quand la langue de GFS change pendant qu'ils sont ouverts.
  function applyLanguageLock() {
    const locked = GfsLink.language() !== null;
    all('input[name="settings-lang"]').forEach((radio) => {
      radio.disabled = locked;
      if (locked) radio.setAttribute('aria-describedby', 'settings-language-gfs-note'); else radio.removeAttribute('aria-describedby');
      if (radio.parentElement) radio.parentElement.classList.toggle('is-disabled', locked);
    });
    const note = byId('settings-language-gfs-note');
    if (note) note.hidden = !locked;
    // Le bouton de cette phrase (consigne GFS 129, js/gfs-gestures.js) : la fenêtre « Langue » de GFS s'ouvre par-dessus l'app ; sa ligne se montre et se cache avec la phrase.
    GfsGestures.showSettingsLine('langue', locked);
  }

  // Réglages > Thème > Couleurs : sous une ambiance de GFS (`data-gfs-ambiance` sur <html>, js/gfs-ambiance.js) les couleurs sont celles que la personne a choisies chez GFS, qui passent devant : les cases sont
  // grisées, la phrase dessous dit pourquoi. Relu à chaque ouverture des Réglages (GFS peut changer d'ambiance entre deux).
  function applyPaletteLock() {
    const locked = document.documentElement.hasAttribute('data-gfs-ambiance');
    all('input[name="settings-palette"]').forEach((radio) => {
      radio.disabled = locked;
      if (locked) radio.setAttribute('aria-describedby', 'settings-palette-gfs-note'); else radio.removeAttribute('aria-describedby');
      if (radio.parentElement) radio.parentElement.classList.toggle('is-disabled', locked);
    });
    const note = byId('settings-palette-gfs-note');
    if (note) note.hidden = !locked;
    // Le bouton de cette phrase : la fenêtre « Thème » de GFS s'ouvre par-dessus l'app (js/gfs-gestures.js, consigne GFS 129).
    GfsGestures.showSettingsLine('theme', locked);
  }

  // L'adresse du webmail Zimbra (Réglages > Email) : grisée tant que « Webmail Zimbra » n'est pas choisi (la phrase dessous dit pourquoi), signalée quand il est choisi sans adresse utilisable. `fill` : le champ reprend l'adresse en vigueur
  // (à l'ouverture, après un Ctrl + Z) ; sans lui il garde ce que la personne tape, même une adresse refusée, pour qu'elle la corrige. L'adresse refusée n'est jamais retenue : le champ garde le texte tapé, la phrase le dit.
  function syncZimbraUrl(fill) {
    const input = byId('settings-zimbra-url');
    const state = byId('settings-zimbra-url-state');
    if (!input || !state) return;
    const chosen = MailtoExport.getMailClient() === 'zimbraWeb';
    const url = MailtoExport.getZimbraUrl();
    if (fill) input.value = url;
    input.disabled = !chosen;
    const typed = input.value.trim();
    const refused = !!typed && !url && !MailtoExport.normalizeWebmailUrl(typed);
    let key = '';
    if (!chosen) key = 'settings.mailClient.zimbraWebUrl.disabled';
    else if (refused) key = 'settings.mailClient.zimbraWebUrl.invalid';
    else if (!url) key = 'settings.mailClient.zimbraWebUrl.missing';
    state.textContent = key ? I18n.t(key) : '';
    state.classList.toggle('is-invalid', key === 'settings.mailClient.zimbraWebUrl.invalid');
    state.hidden = !key;
  }

  // Ouverture : les choix affichés sont ceux en vigueur (langue, thème, bulles et puces, touche de déclenchement, messagerie, marges) ; fermeture : un simple masquage.
  function wireOpenAndClose(modal, openBtn, closeBtn, marginInputs) {
    const themeRadios = all('input[name="settings-theme"]');
    const paletteRadios = all('input[name="settings-palette"]');
    const bubbleMarksRadios = all('input[name="settings-bubble-marks"]');
    const altReminderBox = byId('settings-alt-reminder');
    const varTipBox = byId('settings-var-tip');
    const frenchTypographyBox = byId('settings-french-typography');
    const wordCountBox = byId('settings-word-count');
    const mailClientRadios = all('input[name="settings-mail-client"]');
    const emailLengthBox = byId('settings-email-length-warning');
    const pdfManyRadios = all('input[name="settings-pdf-many"]');
    const tablePaddingRadios = all('input[name="settings-table-padding"]');
    const triggerSelect = byId('settings-trigger-char');
    const reloadNotice = byId('settings-trigger-reload-notice');
    openBtn.addEventListener('click', () => {
      checkLangRadios();
      applyLanguageLock();
      themeRadios.forEach(r => { r.checked = (r.value === getTheme()); });
      paletteRadios.forEach(r => { r.checked = (r.value === getPalette()); });
      applyPaletteLock();
      bubbleMarksRadios.forEach(r => { r.checked = (r.value === getBubbleMarks()); });
      if (altReminderBox) altReminderBox.checked = AltReminder.isOn();
      if (varTipBox) varTipBox.checked = VariableTip.isOn();
      if (frenchTypographyBox) frenchTypographyBox.checked = FrenchTypography.isOn();
      if (wordCountBox) wordCountBox.checked = WordCount.isOn();
      StateMode.syncSettings();
      mailClientRadios.forEach(r => { r.checked = (r.value === MailtoExport.getMailClient()); });
      syncZimbraUrl(true);
      if (emailLengthBox) emailLengthBox.checked = MailtoExport.getLengthWarning();
      pdfManyRadios.forEach(r => { r.checked = (r.value === PdfDelivery.manyFiles()); });
      tablePaddingRadios.forEach(r => { r.checked = (r.value === CellPadding.startLevel()); });
      if (triggerSelect) triggerSelect.value = Variables.triggerChar();
      if (reloadNotice) reloadNotice.hidden = true;
      syncMentionChar();
      syncMarginInputs(marginInputs);
      modal.style.display = 'flex';
    });
    closeBtn.addEventListener('click', () => { endMarginTyping(); modal.style.display = 'none'; });
  }

  function wireTabs() {
    const tabs = all('.settings-tab');
    const panels = all('.settings-panel');
    tabs.forEach(tab => {
      tab.addEventListener('click', () => {
        const name = tab.getAttribute('data-settings-tab');
        tabs.forEach(t => t.classList.toggle('active', t === tab));
        panels.forEach(p => { p.hidden = (p.getAttribute('data-settings-panel') !== name); });
      });
    });
  }

  // Un rechargement que l'app veut elle-même (changer de langue, changer la touche de déclenchement) ramène la personne sur le modèle où elle était (demande du 20/10, seule comme dans GFS).
  // L'identifiant passe par le fragment de l'adresse du cadre (`#pp-open=<id>`), jamais par le stockage du navigateur : le cadre isolé de GFS (origine nulle) le refuse, et `history.replaceState` y
  // change le fragment sans changer l'origine ni ajouter une entrée à l'historique. Un modèle pas encore enregistré n'a pas d'identifiant : le rechargement ouvre alors le modèle habituel. Au
  // démarrage, js/main.js lit puis efface ce fragment (takeReopenId) : un rechargement qui ne vient pas d'ici (F5, Grist, GFS) ne le rejoue pas ; tout autre fragment reste tel quel.
  // Suivre un changement de langue fait dans GFS ajoute la langue au fragment (`#pp-open=<id>&pp-lang=fr|en`, ou `#pp-lang=fr|en` sans modèle ouvert) : l'adresse du cadre garde la langue de sa création,
  // GFS ne le recharge jamais, et js/i18n.js (gfsLang) lit ce fragment avant le paramètre `language`.
  const REOPEN_HASH = /^#(?:pp-open=(\d+)(?:&pp-lang=(?:fr|en))?|pp-lang=(?:fr|en))$/;

  // `language` ('fr' | 'en') : la langue que la page rechargée doit prendre ; `openId` : le modèle à rouvrir quand ce n'est pas celui d'à présent (au démarrage, le modèle n'est pas encore ouvert). Rend faux, sans
  // recharger, quand cette langue ne peut pas passer par l'adresse (non modifiable) : la page repartirait dans l'ancienne et s'y reprendrait sans fin. Sans langue donnée (la touche de déclenchement : le
  // clic d'un bouton), hébergée par une GFS qui donne la sienne, la page rechargée garde celle de GFS : l'adresse du cadre porte la langue de sa création, qui peut ne plus être la bonne, et la page
  // se rechargerait deux fois ; avec une adresse non modifiable elle ne retient alors que le modèle, et le rattrapage du démarrage (followGfsLanguage) ne recharge pas.
  function reloadKeepingTemplate(language, openId) {
    const id = openId != null ? openId : Templates.getCurrentId();
    const asked = language === 'fr' || language === 'en';
    const carried = asked ? language : GfsLink.language();
    const parts = [];
    if (id != null) parts.push('pp-open=' + encodeURIComponent(id));
    if (carried) parts.push('pp-lang=' + carried);
    if (parts.length) {
      try { history.replaceState(history.state, '', location.pathname + location.search + '#' + parts.join('&')); } catch (e) { if (asked) return false; }
    }
    location.reload();
    return true;
  }

  // L'identifiant que le rechargement précédent a laissé dans l'adresse, ou null ; le fragment est effacé aussitôt (la langue qu'il portait a déjà été lue par js/i18n.js).
  function takeReopenId() {
    const found = REOPEN_HASH.exec(location.hash);
    if (!found) return null;
    try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) { /* adresse non modifiable : le fragment reste, sans effet */ }
    return found[1] || null;
  }

  // GFS garde un seul choix de langue pour lui et toutes ses apps (consigne 019, contrats 5.2 point 6) : la page prend celle que `contexte.langue` dit (js/i18n.js la lit dans l'adresse du cadre au départ), puis
  // suit chaque événement `langue`. Comme pour un changement fait ici (changeLanguage) : la question « Enregistrer / Abandonner / Annuler » d'abord s'il y a des modifications en attente, puis le rechargement qui
  // rouvre le modèle où la personne était ; « Annuler » laisse la langue d'avant jusqu'au prochain démarrage (GFS ne le voit pas). Au départ, après l'ouverture du modèle, elle rattrape une langue changée
  // pendant le rechargement (GFS n'envoie rien à un cadre qui n'est pas encore là). Rend vrai quand une page se recharge. Seule, ou avec une GFS qui ne donne pas la langue : rien.
  let leaveHooks = null;      // { hasEditsToConfirmBeforeLeaving, askBeforeLeaving } de js/main.js, donnés à wireSettingsModal
  let followAsking = false;   // la question est posée : un second changement de GFS se règle sur ce que sera la langue de GFS à la réponse
  async function followGfsLanguage() {
    const wanted = GfsLink.language();
    if (!wanted || wanted === I18n.getLang() || followAsking) return false;
    followAsking = true;
    try {
      if (leaveHooks && leaveHooks.hasEditsToConfirmBeforeLeaving() && !(await leaveHooks.askBeforeLeaving())) return false;
    } catch (e) {
      console.warn('[Settings] langue de GFS non suivie', e);
      return false;
    } finally { followAsking = false; }
    const next = GfsLink.language();
    return !!next && next !== I18n.getLang() && reloadKeepingTemplate(next);
  }

  // Un groupe de boutons radio : le choix coché s'applique à l'instant.
  function wireRadios(name, apply) {
    all('input[name="' + name + '"]').forEach(radio => {
      radio.addEventListener('change', () => { if (radio.checked) apply(radio.value); });
    });
  }

  // Changer de langue recharge la page, rien d'autre (demande du 14/10) : aucun libellé n'est retraduit à chaud, la langue choisie est relue au démarrage
  // (I18n.storeLang). Ce qui attendait d'être enregistré passe d'abord par la question « Enregistrer / Abandonner / Annuler » de js/main.js, comme pour tout
  // ce qui remplace le contenu de l'éditeur ; « Annuler » laisse la langue d'avant. Stockage refusé (la langue ne survivrait pas au rechargement) : la case
  // revient sur la langue de la page, rien ne change. La page rechargée rouvre le modèle où la personne était (reloadKeepingTemplate, demande du 20/10).
  async function changeLanguage(next, leave) {
    if (leave && leave.hasEditsToConfirmBeforeLeaving() && !(await leave.askBeforeLeaving())) { checkLangRadios(); return; }
    if (!I18n.storeLang(next)) { checkLangRadios(); return; }
    reloadKeepingTemplate();
  }

  // « Recharger maintenant » (la touche de déclenchement, l'éditeur hors ligne) rouvre le modèle où la personne était, après la question « Enregistrer / Abandonner / Annuler » quand une modification attend,
  // comme un changement de langue ; « Annuler » laisse tout en l'état (la page, le texte tapé, l'avis qui propose de recharger).
  async function reloadAfterQuestion(leave) {
    if (leave && leave.hasEditsToConfirmBeforeLeaving() && !(await leave.askBeforeLeaving())) return;
    reloadKeepingTemplate();
  }

  // La touche des fiches affichée est celle en vigueur : le champ, la phrase qui cite un exemple tapé avec elle et, quand la liste des fiches est éteinte parce que la même touche ouvre déjà celle des variables ou celle des
  // abréviations (js/mention.js:triggerChar), la phrase qui le dit.
  function showMentionProblem(problem) {
    const status = byId('settings-mention-char-status');
    if (!status) return;
    status.hidden = !problem;
    status.textContent = problem ? I18n.t('settings.mention.char.' + problem) : '';
  }

  function syncMentionChar() {
    const input = byId('settings-mention-char');
    const intro = byId('settings-mention-intro');
    if (!input || !intro) return;
    const char = Mention.storedChar();
    input.value = char;
    intro.textContent = I18n.t('settings.mention.intro', { example: char + 'Marie' });
    showMentionProblem(Variables.triggerChar() === char ? 'sameAsVariables' : (TextExpansion.triggerChar() === char ? 'sameAsExpansion' : ''));
  }

  // Un caractère tapé est posé à l'instant (la liste relit la touche à chaque frappe : aucun rechargement, contrairement à celle des variables) ; refusé, il reste affiché avec la phrase qui dit pourquoi jusqu'à la sortie du champ, qui
  // le remplace par celui qui est réellement en vigueur.
  function wireMentionChar() {
    const input = byId('settings-mention-char');
    if (!input || !byId('settings-mention-intro')) return;
    // Le champ ne tient qu'un caractère : entré par la souris ou la tabulation, son caractère est déjà sélectionné et le suivant le remplace.
    input.addEventListener('focus', () => input.select());
    input.addEventListener('input', () => {
      const problem = input.value ? SettingsHistory.track(MENTION_CHAR_SETTING, () => Mention.setTriggerChar(input.value)) : 'invalid';
      showMentionProblem(problem);
      if (!problem) syncMentionChar();
    });
    input.addEventListener('blur', () => { if (input.value !== Mention.storedChar()) syncMentionChar(); });
  }

  function wireTriggerChar(leave) {
    const triggerSelect = byId('settings-trigger-char');
    const reloadNotice = byId('settings-trigger-reload-notice');
    const reloadBtn = byId('settings-trigger-reload-btn');
    if (!triggerSelect || !reloadNotice || !reloadBtn) return;
    triggerSelect.addEventListener('change', () => {
      // Stockage indisponible : le choix ne survivra pas au rechargement.
      SettingsHistory.track(TRIGGER_SETTING, () => TRIGGER_SETTING.write(triggerSelect.value));
      // Pas de reconfiguration à chaud du plugin Suggestion (son `char` est un littéral capturé une fois à la construction de l'éditeur) - un
      // rechargement est plus simple pour un réglage qui change rarement.
      reloadNotice.hidden = false;
    });
    reloadBtn.addEventListener('click', () => reloadAfterQuestion(leave));
  }

  function wireSettingsModal(leave) {
    const openBtn = byId('v2-btn-settings');
    const modal = byId('settings-modal');
    const closeBtn = byId('settings-close');
    if (!openBtn || !modal || !closeBtn) return;
    const marginInputs = marginInputsOfPage();

    // Le numéro de version vient de js/version.js, jamais du HTML : une seule définition à tenir à jour.
    const versionCell = byId('settings-credits-version');
    if (versionCell) versionCell.textContent = PP_VERSION;
    // « Nouveautés », sous la version : rouvre la fenêtre des nouveautés (js/whats-new.js), sans rien noter.
    const newsButton = byId('settings-credits-news');
    if (newsButton) newsButton.addEventListener('click', () => WhatsNew.open());

    wireOpenAndClose(modal, openBtn, closeBtn, marginInputs);
    wireMarginInputs(marginInputs);
    wireMarginPresets(marginInputs);
    wireMarginLink();
    wireTabs();
    // Chaque section tient en une ligne, un clic l'ouvre (js/settings-fold.js, audit d'interface du 23/12, n° 7).
    SettingsFold.wire(modal);
    wireRadios('settings-lang', value => changeLanguage(value, leave));
    wireRadios('settings-theme', value => SettingsHistory.track(THEME_SETTING, () => setTheme(value)));
    wireRadios('settings-palette', value => SettingsHistory.track(PALETTE_SETTING, () => setPalette(value)));
    wireRadios('settings-bubble-marks', value => SettingsHistory.track(BUBBLE_MARKS_SETTING, () => setBubbleMarks(value)));
    const altReminderBox = byId('settings-alt-reminder');
    // Stockage refusé (le choix ne serait pas retenu) : la case revient à ce qui est en vigueur, comme les radios de langue.
    if (altReminderBox) altReminderBox.addEventListener('change', () => {
      SettingsHistory.track(ALT_REMINDER_SETTING, () => AltReminder.setOn(altReminderBox.checked));
      altReminderBox.checked = AltReminder.isOn();
    });
    const varTipBox = byId('settings-var-tip');
    if (varTipBox) varTipBox.addEventListener('change', () => {
      SettingsHistory.track(VARIABLE_TIP_SETTING, () => VariableTip.setOn(varTipBox.checked));
      varTipBox.checked = VariableTip.isOn();
    });
    const frenchTypographyBox = byId('settings-french-typography');
    if (frenchTypographyBox) frenchTypographyBox.addEventListener('change', () => {
      SettingsHistory.track(FRENCH_TYPOGRAPHY_SETTING, () => FrenchTypography.setOn(frenchTypographyBox.checked));
      frenchTypographyBox.checked = FrenchTypography.isOn();
    });
    const wordCountBox = byId('settings-word-count');
    if (wordCountBox) wordCountBox.addEventListener('change', () => {
      SettingsHistory.track(WORD_COUNT_SETTING, () => WordCount.setOn(wordCountBox.checked));
      wordCountBox.checked = WordCount.isOn();
    });
    // Les marges internes des cases des tableaux neufs (js/cell-padding.js) : défait par Ctrl + Z comme les autres choix ; stockage refusé, la case revient sur ce qui est en vigueur.
    wireRadios('settings-table-padding', value => {
      SettingsHistory.track(CellPadding.START_SETTING, () => CellPadding.setStartLevel(value));
      all('input[name="settings-table-padding"]').forEach(r => { r.checked = (r.value === CellPadding.startLevel()); });
    });
    // « Normal » est déjà coché tant que rien n'est enregistré : un clic dessus ne lance pas `change`, et ce serait le seul niveau qu'on ne puisse pas choisir (une grille neuve part en « Compact » sans choix, CellPadding.gridStartLevel).
    // Le clic sur le niveau en vigueur, quand rien n'est enregistré, l'enregistre ; un clic sur un autre niveau passe par `change`, ci-dessus.
    all('input[name="settings-table-padding"]').forEach(radio => radio.addEventListener('click', () => {
      if (radio.value === CellPadding.startLevel() && CellPadding.LEVELS.indexOf(PersonStore.get(CellPadding.STORAGE)) === -1) CellPadding.setStartLevel(radio.value);
    }));
    wireRadios('settings-mail-client', value => {
      SettingsHistory.track(MAIL_CLIENT_SETTING, () => MailtoExport.setMailClient(value));
      syncZimbraUrl(false);
      const urlInput = byId('settings-zimbra-url');
      // « Webmail Zimbra » choisi sans adresse : le champ attend la sienne.
      if (value === 'zimbraWeb' && urlInput && !MailtoExport.getZimbraUrl()) urlInput.focus();
    });
    const zimbraUrlInput = byId('settings-zimbra-url');
    if (zimbraUrlInput) zimbraUrlInput.addEventListener('change', () => {
      SettingsHistory.track(ZIMBRA_URL_SETTING, () => MailtoExport.setZimbraUrl(zimbraUrlInput.value));
      // Une adresse retenue s'affiche sous sa forme normalisée (https:// ajouté, requête ôtée) ; une adresse refusée reste telle qu'elle est tapée, avec la phrase qui dit pourquoi.
      if (MailtoExport.getZimbraUrl()) zimbraUrlInput.value = MailtoExport.getZimbraUrl();
      syncZimbraUrl(false);
    });
    // Un Ctrl + Z (ou Ctrl + Y) qui change la messagerie pendant que Réglages est ouvert : les radios et le champ de l'adresse suivent.
    document.addEventListener('pp:mailClientChanged', () => {
      all('input[name="settings-mail-client"]').forEach(r => { r.checked = (r.value === MailtoExport.getMailClient()); });
      syncZimbraUrl(false);
    });
    const mailHelpButton = byId('settings-mail-help');
    if (mailHelpButton) mailHelpButton.addEventListener('click', () => MailHelp.open());
    const emailLengthBox = byId('settings-email-length-warning');
    if (emailLengthBox) emailLengthBox.addEventListener('change', () => {
      SettingsHistory.track(EMAIL_LENGTH_SETTING, () => MailtoExport.setLengthWarning(emailLengthBox.checked));
      emailLengthBox.checked = MailtoExport.getLengthWarning();
    });
    // Stockage refusé (le choix ne serait pas retenu) : les cases reviennent à ce qui est en vigueur, comme celles de la langue.
    wireRadios('settings-pdf-many', value => {
      SettingsHistory.track(PdfDelivery.MANY_SETTING, () => PdfDelivery.chooseMany(value));
      all('input[name="settings-pdf-many"]').forEach(r => { r.checked = (r.value === PdfDelivery.manyFiles()); });
    });
    wireTriggerChar(leave);
    wireMentionChar();
    StateMode.mountSettings();
    GfsGestures.wireSettings();   // « Ouvrir les réglages de GFS » à côté des phrases Langue et Couleurs (consigne GFS 129)
    // Hébergée, un changement de langue fait dans GFS est suivi ici (followGfsLanguage) ; js/main.js le rappelle une fois le modèle de départ ouvert.
    leaveHooks = leave;
    GfsLink.onLanguage(() => { applyLanguageLock(); followGfsLanguage(); });
  }

  // Macro-modèle chargé (demande du 09/10 : « préciser que ça prend le pas sur les marges des modèles assemblés ») : l'onglet Marges le dit. Les marges du macro-modèle valent pour tous les modèles
  // qu'il assemble (Lecture, PDF, Word, impression) ; celles d'un modèle ne servent que lorsqu'on l'ouvre seul. Posée par js/main.js à chaque changement de type de modèle : la mention est cachée, pas
  // retirée, hors macro-modèle.
  function setMacroMode(on) {
    const note = byId('settings-margins-macro-note');
    if (note) note.hidden = !on;
  }

  return { setTheme, setPalette, getPalette, setBubbleMarks, getBubbleMarks, setMacroMode, wireSettingsModal, takeReopenId, followGfsLanguage };
})();
