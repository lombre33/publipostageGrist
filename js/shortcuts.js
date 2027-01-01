// Raccourcis clavier personnalisables : chaque action du widget a une touche d'origine (ou aucune) que chacun change, retire ou rétablit dans
// Réglages > Raccourcis (js/shortcuts-panel.js).
//
// Une action « fait ce que fait son bouton » : elle clique le bouton de la barre d'outils (ou la ligne de menu) et passe donc par les mêmes gardes
// que la souris : droits par personne et mode Lecture (`pp-access-locked`, js/main.js:wireAccessLockGuard), grille (js/grid-editor.js). Un contrôle grisé
// qui dit pourquoi (`data-pp-lock-blocks`, js/lock-reasons.js : e-mail, en-tête, macro-modèle, grille...) a son clic arrêté en capture, qui écrit la raison dans le
// coin d'état ; un grisé sans raison (`v2-hf-locked` d'une barre flottante) n'est que du CSS (`pointer-events: none`) qu'un clic par programme ne voit pas :
// `usable()` relit les deux avant chaque clic, pour qu'une touche n'écrive pas une raison à la place d'un geste.
//
// Les touches qui existent déjà (Ctrl+B, Ctrl+K, Ctrl+S, Ctrl+Z...) restent traitées par l'éditeur ou js/main.js tant qu'on n'y touche pas : ce
// module n'intervient qu'une fois la touche d'une action changée ou retirée. Son écouteur, posé en capture sur le document avant tous les autres
// (script chargé juste après js/i18n.js), arrête alors l'ancienne touche : sans cela « Ctrl+B » mettrait encore en gras après avoir donné « Alt+B »
// au gras.
//
// Une combinaison s'écrit « Mod+Alt+Shift+k » (Mod = Ctrl sous Windows et Linux, ⌘ sous macOS), la même d'une plateforme à l'autre. Les choix sont
// par navigateur (js/person-store.js : le navigateur, ou GFS quand elle héberge le widget), comme le thème, et ne valent que focus dans le widget (un iframe ne reçoit rien d'autre).
// Changer, retirer ou rétablir une touche dans Réglages se défait par Ctrl + Z (js/shortcuts-panel.js, js/settings-history.js) : `chosen` rend les choix tels qu'ils sont, `restore` les remet.
const Shortcuts = (function () {
  const STORAGE = 'pp_shortcuts';

  let platformOverride = null; // 'mac' | 'other' | null : les tests forcent la plateforme
  function isMac() {
    if (platformOverride) return platformOverride === 'mac';
    return /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || '');
  }
  function lang() { return (typeof I18n !== 'undefined' && I18n.getLang()) || 'fr'; }

  // { idAction: combinaison | '' } : seules les actions changées y sont ; '' = « aucune touche ». Une entrée illisible (action disparue, combinaison
  // abîmée) est ignorée.
  let custom = {};
  const listeners = [];

  let recorder = null; // la liste de Réglages écoute une combinaison : elle reçoit toutes les touches, plus aucune action ne part

  const { fromEvent } = (function () {
    // Lire une frappe : la touche seule, puis la combinaison

    const MODIFIER_KEYS = ['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'OS', 'CapsLock', 'NumLock', 'ScrollLock', 'Fn', 'FnLock', 'Hyper', 'Super', 'Symbol', 'SymbolLock'];
    const NAMED_KEYS = { Enter: 'Enter', Tab: 'Tab', Escape: 'Escape', Backspace: 'Backspace', Delete: 'Delete', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown',
      ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight', Insert: 'Insert', ' ': 'Space' };

    // La touche seule, sans modificateurs : une lettre en minuscule, un chiffre (lu sur le code physique - sur un clavier AZERTY il faut Maj pour taper
    // « 1 », et c'est quand même la touche « 1 »), « F1 » à « F12 », une touche nommée, ou un signe de ponctuation ASCII. null : touche seule de
    // modificateur, ou touche qu'on ne sait pas nommer.
    function keyOf(event) {
      const key = event.key;
      if (MODIFIER_KEYS.indexOf(key) !== -1) return null;
      if (NAMED_KEYS[key]) return NAMED_KEYS[key];
      if (/^F([1-9]|1[0-2])$/.test(key)) return key;
      const code = event.code || '';
      let match = /^Digit(\d)$/.exec(code);
      if (match) return match[1];
      if (typeof key === 'string' && key.length === 1) {
        if (/^[a-z]$/i.test(key)) return key.toLowerCase();
        if (key.charCodeAt(0) < 128) return key === '+' ? null : key;
      }
      // macOS : Option+lettre écrit un autre caractère (« ¬ » pour Option+L) ou une touche morte (Option+E) - la lettre se lit alors sur le code
      // physique.
      match = /^Key([A-Z])$/.exec(code);
      if (match) return match[1].toLowerCase();
      // Idem pour la barre oblique (Alt+/ de la palette de commandes) : Option+/ écrit « ÷ » sur un clavier Mac.
      if (code === 'Slash' && isMac()) return '/';
      return null;
    }

    // { combo, altGr } ; combo = null quand l'événement n'est qu'un modificateur ou une touche sans nom. `altGr` : Ctrl+Alt sous Windows et Linux,
    // c'est AltGr, qui écrit des caractères (« @ », « # » sur un clavier AZERTY) : jamais un raccourci (la seule Ctrl+Alt+lettre prise l'est par `isAltGr`, plus bas).
    function fromEvent(event) {
      const key = keyOf(event);
      if (!key) return { combo: null, altGr: false };
      const mac = isMac();
      const parts = [];
      let altGr = false;
      if (mac) {
        if (event.metaKey) parts.push('Mod');
        if (event.ctrlKey) parts.push('Ctrl');
      } else {
        if (event.metaKey) return { combo: null, altGr: false }; // la touche Windows : jamais à la page
        if (event.ctrlKey && event.altKey) altGr = true;
        if (event.ctrlKey) parts.push('Mod');
      }
      if (event.altKey) parts.push('Alt');
      // Maj fait partie de la combinaison pour une lettre, un chiffre ou une touche nommée ; pour un signe (« ? », « / »), Maj a servi à le produire.
      if (event.shiftKey && !(key.length === 1 && !/^[a-z0-9]$/.test(key))) parts.push('Shift');
      parts.push(key);
      return { combo: parts.join('+'), altGr };
    }
    return { fromEvent };
  })();

  const { parse, format, ariaKeys } = (function () {
    // Écrire une combinaison : texte, étiquettes, aria-keyshortcuts

    function parse(combo) {
      if (typeof combo !== 'string' || !combo) return null;
      const tokens = combo.split('+');
      const key = tokens.pop();
      if (!key) return null;
      const result = { mod: false, ctrl: false, alt: false, shift: false, key };
      for (const token of tokens) {
        if (token === 'Mod') result.mod = true;
        else if (token === 'Ctrl') result.ctrl = true;
        else if (token === 'Alt') result.alt = true;
        else if (token === 'Shift') result.shift = true;
        else return null;
      }
      return result;
    }

    const KEY_LABELS = {
      fr: { Enter: 'Entrée', Tab: 'Tab', Escape: 'Échap', Backspace: 'Retour arrière', Delete: 'Suppr', Home: 'Début', End: 'Fin', PageUp: 'Page préc.', PageDown: 'Page suiv.',
        ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Insert: 'Inser', Space: 'Espace', Shift: 'Maj', Alt: 'Alt' },
      en: { Enter: 'Enter', Tab: 'Tab', Escape: 'Esc', Backspace: 'Backspace', Delete: 'Del', Home: 'Home', End: 'End', PageUp: 'Page Up', PageDown: 'Page Down',
        ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Insert: 'Ins', Space: 'Space', Shift: 'Shift', Alt: 'Alt' },
    };
    const MAC_KEYS = { Enter: '↩', Tab: '⇥', Escape: '⎋', Backspace: '⌫', Delete: '⌦', Space: '␣', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };

    function keyLabel(key, mac) {
      if (mac && MAC_KEYS[key]) return MAC_KEYS[key];
      const table = KEY_LABELS[lang()] || KEY_LABELS.fr;
      if (table[key]) return table[key];
      return key.length === 1 ? key.toUpperCase() : key;
    }

    // « Ctrl+Alt+Maj+K » ailleurs, « ⌃⌥⇧⌘K » sur macOS (dans l'ordre de la plateforme : Ctrl, Option, Maj, Commande). '' quand `combo` n'en est pas une
    // (action sans touche).
    function format(combo) {
      const p = parse(combo);
      if (!p) return '';
      const mac = isMac();
      const label = keyLabel(p.key, mac);
      if (mac) return (p.ctrl ? '⌃' : '') + (p.alt ? '⌥' : '') + (p.shift ? '⇧' : '') + (p.mod ? '⌘' : '') + label;
      const table = KEY_LABELS[lang()] || KEY_LABELS.fr;
      const parts = [];
      if (p.mod) parts.push('Ctrl');
      if (p.alt) parts.push(table.Alt);
      if (p.shift) parts.push(table.Shift);
      parts.push(label);
      return parts.join('+');
    }

    // Écriture WAI-ARIA de `aria-keyshortcuts` : « Control+B », « Alt+Shift+H », « Meta+B ».
    function ariaKeys(combo) {
      const p = parse(combo);
      if (!p) return '';
      const parts = [];
      if (p.mod) parts.push(isMac() ? 'Meta' : 'Control');
      if (p.ctrl) parts.push('Control');
      if (p.alt) parts.push('Alt');
      if (p.shift) parts.push('Shift');
      parts.push(p.key.length === 1 ? p.key.toUpperCase() : p.key);
      return parts.join('+');
    }
    return { parse, format, ariaKeys };
  })();

  const { formProblem, RESERVED } = (function () {
    // Ce qu'on ne peut pas prendre pour une touche

    // Ce qu'on ne peut pas prendre pour une touche : '' quand la combinaison convient, sinon le code du problème (clé `settings.keys.problem.<code>`
    // pour le texte).
    function formProblem(combo) {
      const p = parse(combo);
      if (!p) return 'invalid';
      if (!/^F\d+$/.test(p.key) && !p.mod && !p.ctrl && !p.alt) return 'needsModifier'; // une touche seule s'écrirait dans le texte
      if (isMac() && p.ctrl && !p.mod && !p.alt) return 'macCtrl'; // Ctrl+lettre y sert à se déplacer dans le texte
      return '';
    }

    // Touches que l'éditeur ou le navigateur gardent pour eux, hors des actions de la liste : copier-coller, sélection, saut de ligne, texte en code,
    // titres 0 et 4 à 6, retour à la ligne forcé, rechargement, fermeture, nouveaux onglets, retour en arrière. Elles n'arrivent pas toutes à la page
    // (Ctrl+T, Ctrl+N, Ctrl+W jamais) : ce sont celles qu'on refuse de prendre, avec leur raison - une touche déjà liée qui n'a pas de ligne dans la
    // liste ne pourrait plus jamais être rétablie.
    const RESERVED = ['Mod+a', 'Mod+c', 'Mod+x', 'Mod+v', 'Mod+Shift+v', 'Mod+Enter', 'Shift+Enter', 'Mod+Backspace', 'Mod+Delete', 'Mod+e',
      'Mod+Alt+0', 'Mod+Alt+4', 'Mod+Alt+5', 'Mod+Alt+6',
      'Mod+r', 'Mod+Shift+r', 'Mod+l', 'Mod+n', 'Mod+t', 'Mod+w', 'Mod+q', 'Mod+m', 'Mod+Shift+n', 'Mod+Shift+t', 'Mod+Shift+w', 'Mod+Tab', 'Mod+Shift+Tab',
      'Mod+PageUp', 'Mod+PageDown', 'Alt+F4', 'F5', 'F11', 'F12', 'Alt+ArrowLeft', 'Alt+ArrowRight', 'Alt+ArrowUp', 'Alt+ArrowDown'];
    return { formProblem, RESERVED };
  })();

  const { click, mouseDown, headingRow, findPanel, editMode, templatesList, toggleListInCells, insertTodayChip, insertLoopEnd, openKeysList, outlineToggle, foldHeading, foldAll, unfoldAll, usable } = (function () {
    // Les gestes d'une action, et les deux actions qui n'ont pas de bouton

    const byId = id => document.getElementById(id);

    // Un clic de souris pourrait-il atteindre cet élément ? Faux pour un bouton désactivé, grisé (`v2-hf-locked`, `pp-access-locked`, `data-pp-lock-blocks`, ou tout autre
    // `pointer-events: none` hérité) ou masqué. Une ligne de menu au survol (`.v2-hover-flyout`) est toujours fermée, donc sans dimensions : seul le
    // reste compte pour elle. Une ligne grisée dont le clic explique (`data-explains` : la fonction d'une extension de Grist Factory Suite absente, js/main-toolbar.js:syncChartRow) reste
    // utilisable : la touche fait le même geste que la souris et ouvre la même fenêtre.
    function usable(el) {
      if (!el || el.disabled || (el.getAttribute('aria-disabled') === 'true' && !el.hasAttribute('data-explains')) || el.closest('[hidden], .v2-hf-locked, .pp-access-locked, [data-pp-lock-blocks]')) return false;
      if (getComputedStyle(el).pointerEvents === 'none') return false;
      return !!el.closest('.v2-hover-flyout') || el.getClientRects().length > 0;
    }
    // Le contrôle dont une action dépend (`run.element`) : la palette de commandes (js/command-palette.js) s'en sert, par `Shortcuts.state`, pour griser sans le lancer une commande que le geste de la souris ne ferait
    // pas. Une action sans bouton (Rechercher, Appliquer la mise en forme...) n'en a pas : elle reste proposée, et dit au lancement qu'elle n'a rien fait.
    const via = (run, element) => { run.element = element; return run; };
    // Clique le bouton (ou la ligne de menu) : même chemin que la souris, donc mêmes gardes. false quand il n'y en a pas ou qu'il est inutilisable.
    const click = id => via(() => { const el = byId(id); if (!usable(el)) return false; el.click(); return true; }, () => byId(id));
    // Un bouton câblé sur « mousedown » (couleur de police, surlignage, taille de police : js/floating-toolbars.js, js/main-toolbar.js) ne verrait
    // jamais un `click` : on lui fait le même geste que la souris. Mêmes gardes que `click`.
    const mouseDown = id => via(() => {
      const el = byId(id);
      if (!usable(el)) return false;
      el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, composed: true, button: 0, view: window }));
      return true;
    }, () => byId(id));
    // « Titre 1 » : la ligne du menu Titre (même geste que la souris). Une seconde fois sur le même niveau, retour au paragraphe : la touche de TipTap
    // (Ctrl+Alt+1) en fait autant.
    const headingRow = level => via(() => {
      const select = byId('v2-header-select');
      const target = select && select.value === String(level) ? 'p' : String(level);
      const row = document.querySelector('#v2-heading-flyout .v2-hover-row[data-level="' + target + '"]');
      if (!usable(row)) return false;
      row.click();
      return true;
    }, () => document.querySelector('#v2-heading-flyout .v2-hover-row[data-level="' + level + '"]'));
    // « Rechercher » et « Rechercher et remplacer » : ouvrent la barre de js/find-replace.js, le clavier dans son champ - comme Ctrl+F et Ctrl+H, pas
    // comme la loupe, qui referme la barre déjà ouverte (une touche qui la fermerait ne chercherait plus). Faux sans rien ouvrir quand l'éditeur n'est
    // pas à l'écran (Lecture, macro-modèle) : la touche reste alors au navigateur.
    const findPanel = replace => () => typeof FindReplace !== 'undefined' && !!FindReplace.open({ replace });
    // « Mode édition » : le curseur revient dans le document, pour qu'on tape tout de suite - sinon la frappe suivante tomberait sur le bouton (Espace
    // le cliquerait).
    const editMode = via(() => {
      if (!click('btn-mode-edit')()) return false;
      const editor = typeof EditorCore !== 'undefined' && EditorCore.getEditor();
      if (editor && editor.isEditable) editor.commands.focus();
      return true;
    }, () => byId('btn-mode-edit'));
    const templatesListButton = () => document.querySelector('#v2-title-cluster .tts-trigger');
    const templatesList = via(() => { const el = templatesListButton(); if (!usable(el)) return false; el.click(); return true; }, templatesListButton);
    // « Liste numérotée » et « Liste de tâches » : la touche d'origine (Ctrl+Maj+7 et Ctrl+Maj+9, celles de TipTap) bascule - elle pose la liste et la
    // retire au second appui - alors que le bouton pose un style (numérotation, cases à cocher). Sur une sélection de cases, où l'éditeur ne traiterait
    // que la case de tête, elle bascule donc la liste dans chaque case (EditorCore.toggleList), sous les mêmes gardes que le bouton.
    const toggleListInCells = (name, command, buttonId) => via(() => {
      if (typeof EditorCore === 'undefined' || !usable(byId(buttonId))) return false;
      EditorCore.toggleList(name, command);
      return true;
    }, () => byId(buttonId));

    // « Date du jour » : la même bulle que la ligne « Date du jour » du panneau # (résolue à chaque Lecture et à chaque export), pas une date figée
    // dans le modèle. Faite par le bouton « Insérer une variable » : grisée comme lui (lecture seule, Lecture, macro-modèle).
    function insertTodayChip() {
      const editor = typeof EditorCore !== 'undefined' && EditorCore.getEditor();
      if (!editor || !usable(byId('v2-btn-insert-variable'))) return false;
      return editor.chain().focus().insertContent({ type: 'smartChip', attrs: { kind: 'date' } }).run();
    }
    insertTodayChip.element = () => byId('v2-btn-insert-variable');

    // « Fin de la section » : la marque est posée sous le curseur, comme le saut de page. Elle suit la garde du bouton des variables (insertTodayChip) : là où une variable ne se pose pas,
    // une boucle n'a pas lieu d'être, ni sa marque.
    function insertLoopEnd() {
      const editor = typeof EditorCore !== 'undefined' && EditorCore.getEditor();
      if (!editor || !usable(byId('v2-btn-insert-variable'))) return false;
      return editor.chain().focus().insertLoopEnd().run();
    }
    insertLoopEnd.element = () => byId('v2-btn-insert-variable');

    // Ouvre Réglages sur l'onglet Raccourcis, au tableau des touches.
    function openKeysList() {
      const button = byId('v2-btn-settings');
      if (!usable(button)) return false;
      button.click();
      const tab = document.querySelector('.settings-tab[data-settings-tab="shortcuts"]');
      if (tab) tab.click();
      if (typeof ShortcutsPanel !== 'undefined') ShortcutsPanel.showKeys();
      return true;
    }
    openKeysList.element = () => byId('v2-btn-settings');
    // Le plan du document : ouvre ou ferme, comme le clic de la souris sur la languette (ou sur « Fermer » du volet). Faux quand il n'a rien à lister ici (grille, présentation...).
    const outlineToggle = via(() => (typeof DocumentOutline !== 'undefined' && DocumentOutline.isAvailable() ? DocumentOutline.toggle() : false), () => (typeof DocumentOutline !== 'undefined' ? DocumentOutline.controlElement() : null));
    // Les titres repliables (js/heading-fold.js) : replier ou déplier le titre où est le curseur, tout replier, tout déplier. Son contrôle est caché hors du texte en Édition (Lecture, grille, présentation) : la palette grise la ligne et dit pourquoi (LockReasons).
    const foldVia = gesture => via(() => (typeof HeadingFold !== 'undefined' && HeadingFold.available() ? gesture() : false), () => (typeof HeadingFold !== 'undefined' ? HeadingFold.controlElement() : null));
    const foldHeading = foldVia(() => HeadingFold.toggleAtCursor());
    const foldAll = foldVia(() => HeadingFold.foldAll());
    const unfoldAll = foldVia(() => HeadingFold.unfoldAll());
    return { click, mouseDown, headingRow, findPanel, editMode, templatesList, toggleListInCells, insertTodayChip, insertLoopEnd, openKeysList, outlineToggle, foldHeading, foldAll, unfoldAll, usable };
  })();

  const { ACTIONS, GROUPS, BY_ID } = (function () {
    // Les actions

    // { id, group, label (clé i18n du nom), key (touche d'origine, '' = aucune), macKey (celle de macOS quand elle diffère), native (l'éditeur,
    // js/main.js ou js/find-replace.js traitent déjà la touche d'origine), cells (touche d'origine que l'éditeur ne traite que sur la case de tête
    // d'une sélection de cases : elle passe par le bouton quand des cases sont sélectionnées, ou par la fonction que `cells` donne quand le bouton ne
    // bascule pas comme la touche), aliases (autres touches d'origine traitées de même), scope ('editor' : ne vaut pas dans un champ de saisie ; 'app'
    // : vaut partout), repeat (la touche enfoncée se répète), hint (sélecteur de l'élément qui montre la touche : infobulle, ligne ou titre de menu),
    // aria (sélecteur de l'élément qui la dit aux lecteurs d'écran, `hint` par défaut), anywhere (une action native que l'éditeur seul traite quand il a le focus et que ce module traite
    // aussi quand le focus est ailleurs, hors d'un champ où l'on tape : Annuler et Rétablir, après un clic sur un bouton ou une fermeture de fenêtre qui a laissé le focus sur le corps de la page, ou après le réglage
    // d'une liste ou d'une glissière de la barre flottante, dont le focus reste sur le contrôle), ctrlAlt (la touche d'origine est une Ctrl+Alt+lettre que ce module prend lui-même, la touche de Google
    // Docs : sous Windows et Linux c'est de l'AltGr, jamais prise - sauf quand la touche a écrit la lettre elle-même, `plainCtrlAlt`), run }.
    const tip = id => '#' + id;
    const ACTIONS = [
      // Modèles
      { id: 'save', group: 'templates', label: 'toolbar.save', key: 'Mod+s', native: true, scope: 'app', aria: tip('btn-save'), run: click('btn-save') },
      { id: 'new', group: 'templates', label: 'toolbar.new', key: '', scope: 'app', hint: '#v2-new-template-flyout .v2-hover-flyout-label', aria: tip('btn-new'), run: click('btn-new') },
      { id: 'rename', group: 'templates', label: 'shortcuts.action.rename', key: 'F2', scope: 'app', hint: tip('v2-rename-row'), aria: tip('btn-rename-template') + ', ' + tip('v2-rename-row'), run: click('btn-rename-template') },
      { id: 'setDefault', group: 'templates', label: 'shortcuts.action.setDefault', key: '', scope: 'app', hint: tip('btn-set-default-template'), run: click('btn-set-default-template') },
      { id: 'templates', group: 'templates', label: 'shortcuts.action.templates', key: 'Alt+m', scope: 'app', aria: '#v2-title-cluster .tts-trigger', run: templatesList },
      { id: 'delete', group: 'templates', label: 'shortcuts.action.delete', key: '', scope: 'app', hint: tip('btn-delete'), run: click('btn-delete') },
      { id: 'exportPdf', group: 'templates', label: 'toolbar.export', key: 'Alt+p', scope: 'app', hint: '#v2-export-pdf-flyout .v2-hover-flyout-label:not([data-export-for])', aria: tip('btn-export-pdf'), run: click('btn-export-pdf') },
      // Affichage
      { id: 'modeEdit', group: 'view', label: 'toolbar.modeEdit', key: 'Alt+e', scope: 'app', hint: tip('btn-mode-edit'), run: editMode },
      { id: 'modeRead', group: 'view', label: 'toolbar.modeRead', key: 'Alt+l', scope: 'app', hint: '#v2-read-flyout .v2-hover-flyout-label', aria: tip('btn-mode-read'), run: click('btn-mode-read') },
      // Replier ou déplier le panneau du haut (js/bar-fold.js) : Ctrl+Maj+F (⌘⇧F sur Mac), la touche de Google Docs pour masquer les menus. Elle clique la languette, qui n'existe pas dans la Lecture épurée : rien n'y part alors.
      { id: 'barFold', group: 'view', label: 'shortcuts.action.barFold', key: 'Mod+Shift+f', scope: 'app', hint: tip('v2-bar-fold-tab'), run: click('v2-bar-fold-tab') },
      // Le plan du document (js/document-outline.js) : le volet à gauche du texte qui liste les titres. Sans touche d'origine : celle de Google Docs est un enchaînement de deux touches (Ctrl+Alt+A puis Ctrl+Alt+H), que ce module
      // ne prend pas ; la palette (Alt+/ : « plan ») et la languette au bord du texte l'ouvrent, et Réglages > Raccourcis permet d'en choisir une. Elle ouvre ou ferme : sa languette quand il est fermé, le bouton « Fermer » du volet quand il est ouvert.
      // Le contrôle du style de l'État (js/state-check-pane.js) : le volet des constats, à droite du texte. Même chemin que la souris : la ligne du menu « Édition collaborative » ; grisée (mode éteint, extension absente), elle explique.
      { id: 'stateCheck', group: 'view', label: 'state.check.title', key: '', scope: 'app', hint: tip('v2-btn-state-check'), run: click('v2-btn-state-check') },
      { id: 'documentOutline', group: 'view', label: 'shortcuts.action.documentOutline', key: '', scope: 'app', hint: tip('v2-outline-tab'), run: outlineToggle },
      { id: 'foldHeading', group: 'view', label: 'shortcuts.action.foldHeading', key: '', scope: 'app', run: foldHeading },
      { id: 'foldAll', group: 'view', label: 'shortcuts.action.foldAll', key: '', scope: 'app', run: foldAll },
      { id: 'unfoldAll', group: 'view', label: 'shortcuts.action.unfoldAll', key: '', scope: 'app', run: unfoldAll },
      { id: 'settings', group: 'view', label: 'settings.tooltip', key: '', scope: 'app', hint: tip('v2-btn-settings'), run: click('v2-btn-settings') },
      { id: 'keysList', group: 'view', label: 'shortcuts.action.keysList', key: 'Mod+/', scope: 'app', run: openKeysList },
      // Palette de commandes (js/command-palette.js) : chercher une commande par son nom et la lancer, comme « Rechercher dans les menus » de Google Docs - Alt+/ (⌥/ sur Mac). Ctrl+K reste « Lien… » : le lien garde sa touche, la palette prend celle de Google Docs.
      { id: 'commandPalette', group: 'view', label: 'shortcuts.action.commandPalette', key: 'Alt+/', scope: 'app', run: () => typeof CommandPalette !== 'undefined' && CommandPalette.toggle() },
      // La valeur de la bulle sélectionnée (js/variable-tip.js) : aux flèches la bulle se sélectionne, l'info-bulle vient seule après 0,6 s ; cette ligne de la palette la montre tout de suite. Sans touche d'origine.
      { id: 'variableValue', group: 'view', label: 'shortcuts.action.variableValue', key: '', scope: 'editor', run: () => typeof VariableTip !== 'undefined' && VariableTip.showSelected() },
      { id: 'nextReviewVariable', group: 'view', label: 'review.action', key: '', scope: 'editor', run: () => typeof VariableReview !== 'undefined' && VariableReview.next() },
      { id: 'find', group: 'view', label: 'shortcuts.action.find', key: 'Mod+f', native: true, scope: 'app', aria: tip('v2-btn-find'), run: findPanel(false) },
      { id: 'replace', group: 'view', label: 'shortcuts.action.replace', key: 'Mod+h', macKey: 'Mod+Shift+h', aliases: ['Mod+Shift+h'], native: true, scope: 'app', run: findPanel(true) },
      // Mise en forme
      { id: 'bold', group: 'format', label: 'fmt.bold', key: 'Mod+b', native: true, scope: 'editor', hint: tip('v2-btn-bold'), run: click('v2-btn-bold') },
      { id: 'italic', group: 'format', label: 'fmt.italic', key: 'Mod+i', native: true, scope: 'editor', hint: tip('v2-btn-italic'), run: click('v2-btn-italic') },
      { id: 'underline', group: 'format', label: 'fmt.underline', key: 'Mod+u', native: true, scope: 'editor', hint: tip('v2-underline-single'), aria: tip('v2-btn-underline') + ', ' + tip('v2-underline-single'), run: click('v2-btn-underline') },
      { id: 'strike', group: 'format', label: 'fmt.strike', key: 'Mod+Shift+s', native: true, scope: 'editor', hint: tip('v2-btn-strike'), run: click('v2-btn-strike') },
      // Exposant et indice (js/script-marks.js) : les touches de Google Docs, traitées par l'éditeur. Les deux icônes du menu « Aa » les montrent dans leur
      // infobulle. Souligné : la touche est dite par le bouton et par la première ligne de son menu (le soulignement classique).
      { id: 'superscript', group: 'format', label: 'fmt.superscript', key: 'Mod+.', native: true, scope: 'editor', hint: tip('v2-btn-superscript'), run: click('v2-btn-superscript') },
      { id: 'subscript', group: 'format', label: 'fmt.subscript', key: 'Mod+,', native: true, scope: 'editor', hint: tip('v2-btn-subscript'), run: click('v2-btn-subscript') },
      { id: 'alignLeft', group: 'format', label: 'align.left', key: 'Mod+Shift+l', native: true, scope: 'editor', hint: tip('v2-btn-align-left'), run: click('v2-btn-align-left') },
      { id: 'alignCenter', group: 'format', label: 'align.center', key: 'Mod+Shift+e', native: true, scope: 'editor', hint: tip('v2-btn-align-center'), run: click('v2-btn-align-center') },
      { id: 'alignRight', group: 'format', label: 'align.right', key: 'Mod+Shift+r', native: true, scope: 'editor', hint: tip('v2-btn-align-right'), run: click('v2-btn-align-right') },
      { id: 'alignJustify', group: 'format', label: 'align.justify', key: 'Mod+Shift+j', native: true, scope: 'editor', hint: tip('v2-btn-align-justify'), run: click('v2-btn-align-justify') },
      { id: 'bulletList', group: 'format', label: 'shortcuts.action.bulletList', key: 'Mod+Shift+8', native: true, cells: true, scope: 'editor', hint: '#v2-list-flyout .v2-hover-flyout-label', aria: tip('v2-btn-bullet'), run: click('v2-btn-bullet') },
      { id: 'orderedList', group: 'format', label: 'shortcuts.action.orderedList', key: 'Mod+Shift+7', native: true, cells: toggleListInCells('orderedList', 'toggleOrderedList', 'v2-btn-ordered-numeric'), scope: 'editor', hint: tip('v2-btn-ordered-numeric'), run: click('v2-btn-ordered-numeric') },
      { id: 'taskList', group: 'format', label: 'shortcuts.action.taskList', key: 'Mod+Shift+9', native: true, cells: toggleListInCells('taskList', 'toggleTaskList', 'v2-btn-checklist-accent-strike'), scope: 'editor', hint: tip('v2-btn-checklist-accent-strike'), run: click('v2-btn-checklist-accent-strike') },
      { id: 'outdent', group: 'format', label: 'indent.decrease', key: '', scope: 'editor', repeat: true, hint: tip('v2-btn-outdent'), run: click('v2-btn-outdent') },
      { id: 'indent', group: 'format', label: 'indent.increase', key: '', scope: 'editor', repeat: true, hint: tip('v2-btn-indent'), run: click('v2-btn-indent') },
      { id: 'sizeDown', group: 'format', label: 'font.sizeDecrease', key: '', scope: 'editor', repeat: true, aria: tip('v2-size-minus'), run: mouseDown('v2-size-minus') },
      { id: 'sizeUp', group: 'format', label: 'font.sizeIncrease', key: '', scope: 'editor', repeat: true, aria: tip('v2-size-plus'), run: mouseDown('v2-size-plus') },
      { id: 'textColor', group: 'format', label: 'color.text.tip', key: '', scope: 'editor', hint: tip('v2-btn-text-color'), run: mouseDown('v2-btn-text-color') },
      { id: 'highlight', group: 'format', label: 'color.highlight.tip', key: 'Alt+Shift+h', scope: 'editor', hint: tip('v2-btn-highlight'), run: mouseDown('v2-btn-highlight') },
      // Le pinceau (js/format-painter.js) : la touche fait ce que fait son bouton - copie la mise en forme et arme le pinceau, ou l'arrête s'il est
      // armé. « Appliquer » pose ce qui a été copié sur la sélection du moment, faite au clavier ou à la souris ; sans rien de copié, ni sélection de
      // texte, elle ne fait rien. Le bouton ouvre un menu au survol (les mises en forme gardées) : comme Tableau et Image, c'est l'intitulé du menu qui dit le bouton et sa touche.
      { id: 'formatPainter', group: 'format', label: 'fmt.painter.tip', key: 'Alt+Shift+c', scope: 'editor', hint: '#v2-painter-flyout .v2-hover-flyout-label', aria: tip('v2-btn-format-painter'), run: click('v2-btn-format-painter') },
      // « Effacer la mise en forme » : sans touche (Ctrl+Espace de Word se tape mal sur un clavier AZERTY), sans bouton à elle (c'est une ligne du menu du pinceau) : la palette de commandes (Alt+/) la propose et elle efface la sélection sans passer par la ligne cochée.
      { id: 'formatClear', group: 'format', label: 'fmt.clear.row', key: '', scope: 'editor', run: () => typeof FormatPainter !== 'undefined' && FormatPainter.clearSelection() },
      { id: 'formatPaste', group: 'format', label: 'shortcuts.action.formatPaste', key: 'Alt+Shift+v', scope: 'editor', run: () => typeof FormatPainter !== 'undefined' && FormatPainter.apply() },
      { id: 'heading1', group: 'format', label: 'heading.level1', key: 'Alt+Shift+1', aliases: ['Mod+Alt+1'], scope: 'editor', hint: '#v2-heading-flyout .v2-hover-row[data-level="1"]', run: headingRow(1) },
      { id: 'heading2', group: 'format', label: 'heading.level2', key: 'Alt+Shift+2', aliases: ['Mod+Alt+2'], scope: 'editor', hint: '#v2-heading-flyout .v2-hover-row[data-level="2"]', run: headingRow(2) },
      { id: 'heading3', group: 'format', label: 'heading.level3', key: 'Alt+Shift+3', aliases: ['Mod+Alt+3'], scope: 'editor', hint: '#v2-heading-flyout .v2-hover-row[data-level="3"]', run: headingRow(3) },
      // Insertion
      { id: 'table', group: 'insert', label: 'insert.table', key: '', scope: 'editor', hint: '#v2-table-flyout .v2-hover-flyout-label', aria: tip('v2-btn-table'), run: click('v2-btn-table') },
      { id: 'twoColumns', group: 'insert', label: 'insert.twoColumns', key: '', scope: 'editor', hint: tip('v2-btn-two-columns'), run: click('v2-btn-two-columns') },
      { id: 'image', group: 'insert', label: 'shortcuts.action.image', key: '', scope: 'editor', hint: '#v2-image-flyout .v2-hover-flyout-label', aria: tip('v2-btn-image'), run: click('v2-btn-image') },
      // « Animation… » de l'élément du curseur (js/block-anim.js) : la ligne du menu « Objets » (grisée hors d'une présentation, donc la palette de commandes la grise aussi) ; sans touche d'origine.
      { id: 'blockAnimation', group: 'insert', label: 'shortcuts.action.blockAnimation', key: '', scope: 'editor', hint: tip('v2-btn-block-animation'), run: click('v2-btn-block-animation') },
      { id: 'pageBreak', group: 'insert', label: 'insert.pageBreak.tip', key: 'Alt+Enter', scope: 'editor', hint: tip('v2-btn-page-break'), run: click('v2-btn-page-break') },
      { id: 'toc', group: 'insert', label: 'insert.toc.tip', key: '', scope: 'editor', hint: tip('v2-btn-toc'), run: click('v2-btn-toc') },
      // La marque qui arrête la section répétée par un titre en boucle (js/loop-sections.js) : pas de bouton, la palette de commandes (Alt+/) et la fenêtre de la Boucle la proposent.
      { id: 'loopEnd', group: 'insert', label: 'insert.loopEnd.tip', key: '', scope: 'editor', run: insertLoopEnd },
      // Commenter : Ctrl+Alt+M (⌥⌘M sur Mac), la touche de Google Docs, depuis le 03/11, à la place d'Alt+Maj+M. Ce module la prend lui-même (`ctrlAlt`), et non l'éditeur comme Ctrl+Alt+C : Commenter agit aussi dans la
      // Lecture et dans un document en lecture seule, où l'éditeur est caché.
      { id: 'comment', group: 'insert', label: 'insert.comment.tip', key: 'Mod+Alt+m', ctrlAlt: true, scope: 'editor', hint: tip('v2-btn-comment'), run: click('v2-btn-comment') },
      // Texte alternatif de l'image sélectionnée (js/alt-text.js) : Ctrl+Alt+Y (⌥⌘Y sur Mac), la touche de Google Docs. Rien ne se passe sans image sélectionnée. Comme Commenter, ce module prend la touche lui-même (`ctrlAlt`).
      { id: 'altText', group: 'insert', label: 'altText.shortcut', key: 'Mod+Alt+y', ctrlAlt: true, scope: 'editor', aria: '.v2-image-toolbar button[data-action="alt"], .v2-frame-toolbar button[data-action="alt"]', run: () => AltText.open() },
      { id: 'link', group: 'insert', label: 'insert.link.row', key: 'Mod+k', native: true, scope: 'editor', aria: '#v2-btn-link, #v2-row-link', run: click('v2-btn-link') },
      { id: 'citation', group: 'insert', label: 'insert.citation.tip', key: 'Mod+Shift+b', native: true, cells: true, scope: 'editor', hint: tip('v2-btn-citation'), run: click('v2-btn-citation') },
      { id: 'codeBlock', group: 'insert', label: 'insert.codeBlock.tip', key: 'Mod+Alt+c', native: true, scope: 'editor', hint: tip('v2-btn-code-block'), run: click('v2-btn-code-block') },
      { id: 'callout', group: 'insert', label: 'insert.callout.row', key: '', scope: 'editor', hint: tip('v2-btn-callout'), run: click('v2-btn-callout') },
      { id: 'signature', group: 'insert', label: 'insert.signature.tip', key: '', scope: 'editor', hint: tip('v2-btn-signature'), run: click('v2-btn-signature') },
      { id: 'qrCode', group: 'insert', label: 'insert.qr.row', key: '', scope: 'editor', hint: tip('v2-btn-qr'), run: click('v2-btn-qr') },
      { id: 'videoBlock', group: 'insert', label: 'insert.video.row', key: '', scope: 'editor', hint: tip('v2-btn-video'), run: click('v2-btn-video') },
      { id: 'chartBlock', group: 'insert', label: 'insert.chart.row', key: '', scope: 'editor', hint: tip('v2-btn-chart'), run: click('v2-btn-chart') },
      { id: 'chartMake', group: 'insert', label: 'insert.chart.make.row', key: '', scope: 'editor', hint: tip('v2-btn-chart-make'), run: click('v2-btn-chart-make') },
      { id: 'variable', group: 'insert', label: 'insert.variable.tip', key: '', scope: 'editor', hint: '#v2-variable-flyout .v2-hover-flyout-label', aria: tip('v2-btn-insert-variable'), run: click('v2-btn-insert-variable') },
      // « Convertir le texte en variables » (js/variable-convert.js) : la ligne du menu du bouton « Insérer une variable », aussi dans la palette de commandes (Alt+/).
      { id: 'convertVariables', group: 'insert', label: 'varConvert.row', key: '', scope: 'editor', hint: tip('v2-btn-convert-variables'), run: click('v2-btn-convert-variables') },
      { id: 'today', group: 'insert', label: 'chips.date', key: 'Alt+Shift+d', scope: 'editor', run: insertTodayChip },
      // Historique et suivi
      { id: 'undo', group: 'history', label: 'history.undo', key: 'Mod+z', native: true, anywhere: true, scope: 'editor', repeat: true, hint: tip('v2-btn-undo'), run: click('v2-btn-undo') },
      { id: 'redo', group: 'history', label: 'history.redo', key: 'Mod+y', aliases: ['Mod+Shift+z'], native: true, anywhere: true, scope: 'editor', repeat: true, hint: tip('v2-btn-redo'), run: click('v2-btn-redo') },
      { id: 'trackChanges', group: 'history', label: 'trackChanges.toggle.tip', key: '', scope: 'editor', hint: tip('v2-btn-track-changes'), run: click('v2-btn-track-changes') },
      { id: 'acceptAll', group: 'history', label: 'trackChanges.acceptAll.tip', key: '', scope: 'editor', hint: tip('v2-btn-accept-all'), run: click('v2-btn-accept-all') },
      { id: 'rejectAll', group: 'history', label: 'trackChanges.rejectAll.tip', key: '', scope: 'editor', hint: tip('v2-btn-reject-all'), run: click('v2-btn-reject-all') },
    ];
    const GROUPS = ['templates', 'view', 'format', 'insert', 'history'];
    const BY_ID = {};
    return { ACTIONS, GROUPS, BY_ID };
  })();
  ACTIONS.forEach(action => { BY_ID[action.id] = action; });

  const {
    readStorage, validChoices, writeStorage, isCustomized, defaultOf, currentKey, actionOf, keyFor, defaultKeyFor, label, isChanged, ownerOf, freedBy, check,
  } = (function () {
    // Touches choisies (par navigateur)

    // Les choix de `raw` qui valent encore : une action disparue ou une combinaison abîmée est ignorée. Les actions sont rangées par nom : deux états égaux s'écrivent de même.
    function validChoices(raw) {
      const found = {};
      Object.keys(raw || {}).sort().forEach(id => {
        const value = raw[id];
        if (!BY_ID[id] || typeof value !== 'string') return;
        if (value === '' || (parse(value) && formProblem(value) === '')) found[id] = value;
      });
      return found;
    }
    function readStorage() {
      try {
        return validChoices(JSON.parse(PersonStore.get(STORAGE) || '{}'));
      } catch (e) { return {}; /* stockage illisible ou indisponible : les touches d'origine */ }
    }
    function writeStorage() {
      // Non retenu (stockage indisponible) : le choix ne survivra pas au rechargement.
      if (Object.keys(custom).length) PersonStore.set(STORAGE, JSON.stringify(custom));
      else PersonStore.remove(STORAGE);
    }

    const isCustomized = action => Object.prototype.hasOwnProperty.call(custom, action.id);
    // La touche d'origine sur cette plateforme : `macKey` quand elle y diffère (⌘H masque l'application sous macOS : le remplacement y est ⌘⇧H,
    // js/find-replace.js).
    const defaultOf = action => (isMac() && action.macKey !== undefined ? action.macKey : action.key);
    const currentKey = action => (isCustomized(action) ? custom[action.id] : defaultOf(action));
    const nativeKeys = action => (action.native ? [defaultOf(action)] : []).concat(action.aliases || []);

    function actionOf(id) { return BY_ID[id] || null; }
    function keyFor(id) { const action = actionOf(id); return action ? currentKey(action) : ''; }
    function defaultKeyFor(id) { const action = actionOf(id); return action ? defaultOf(action) : ''; }
    function label(id) { return format(keyFor(id)); }
    function isChanged(id) { const action = actionOf(id); return !!action && isCustomized(action); }

    // L'action qui a cette combinaison comme touche actuelle (hors `exceptId`).
    function ownerOf(combo, exceptId) {
      return ACTIONS.find(a => a.id !== exceptId && currentKey(a) === combo) || null;
    }

    // Une touche d'origine « rendue » : l'action dont elle était la touche native a changé (ou perdu) sa touche, et personne ne l'a prise depuis - elle
    // ne fait plus ce qu'elle faisait. Retourne l'action qui l'a rendue.
    function freedBy(combo) {
      if (ownerOf(combo)) return null;
      return ACTIONS.find(a => isCustomized(a) && nativeKeys(a).indexOf(combo) !== -1) || null;
    }

    // Ce que dirait la liste de Réglages si on essayait de donner `combo` à `id` : { problem, other } - problem '' quand c'est bon.
    function check(id, combo) {
      const problem = formProblem(combo);
      if (problem) return { problem };
      const other = ownerOf(combo, id);
      if (other) return { problem: 'duplicate', other };
      if (RESERVED.indexOf(combo) !== -1) return { problem: 'reserved' };
      // Les touches d'origine natives d'une autre action qu'on n'a pas touchée sont à elle aussi : « Ctrl+Maj+8 » reste aux puces tant qu'elles ne
      // l'ont pas rendue.
      const holder = ACTIONS.find(a => a.id !== id && !isCustomized(a) && nativeKeys(a).indexOf(combo) !== -1);
      if (holder) return { problem: 'duplicate', other: holder };
      return { problem: '' };
    }
    return { readStorage, validChoices, writeStorage, isCustomized, defaultOf, currentKey, actionOf, keyFor, defaultKeyFor, label, isChanged, ownerOf, freedBy, check };
  })();
  custom = readStorage(); // lu au stockage une fois ses fonctions rangées (l'état lui-même est déclaré en tête)

  const { decorate, changed, setKey, resetKey, resetAll, chosen, restore } = (function () {
    // Infobulles et lecteurs d'écran, changement de touche, remise à zéro

    // La touche se montre là où le bouton se nomme : `data-keytip` (« (Ctrl+B) ») après le texte de l'infobulle d'un bouton [data-tip], `data-keyhint`
    // (« Ctrl+B ») à droite d'une ligne de menu ou après le titre d'un menu - css/shortcuts.css les lit - et se dit aux lecteurs d'écran
    // (`aria-keyshortcuts`). Des attributs à eux : le texte de l'infobulle (data-tip) n'est jamais touché, css/shortcuts.css y ajoute la touche à l'affichage.
    function setAttr(el, name, value) { if (value) el.setAttribute(name, value); else el.removeAttribute(name); }
    function decorate() {
      ACTIONS.forEach(action => {
        const key = currentKey(action);
        const text = format(key);
        if (action.hint) document.querySelectorAll(action.hint).forEach(el => {
          setAttr(el, 'data-keyhint', text);
          setAttr(el, 'data-keytip', text ? ' (' + text + ')' : '');
        });
        const aria = action.aria || action.hint;
        if (aria) document.querySelectorAll(aria).forEach(el => setAttr(el, 'aria-keyshortcuts', key ? ariaKeys(key) : ''));
      });
    }

    function changed() { decorate(); listeners.slice().forEach(fn => { try { fn(); } catch (e) { console.warn('[shortcuts] un abonné a levé une exception', e); } }); }

    function setKey(id, combo) {
      const action = actionOf(id);
      if (!action) return { problem: 'invalid' };
      if (combo === defaultOf(action)) return resetKey(id);
      if (combo !== '') {
        const result = check(id, combo);
        if (result.problem) return result;
      }
      custom[id] = combo;
      writeStorage();
      changed();
      return { problem: '' };
    }
    function resetKey(id) {
      if (!actionOf(id)) return { problem: 'invalid' };
      delete custom[id];
      writeStorage();
      changed();
      return { problem: '' };
    }
    function resetAll() { custom = {}; writeStorage(); changed(); }
    // Les touches choisies telles qu'elles sont ({ action: combinaison | '' }, les actions changées seulement), et de quoi les rendre : c'est ce que garde Annuler / Rétablir (js/settings-history.js, js/shortcuts-panel.js) pour défaire
    // un changement, un retrait ou une remise à zéro.
    function chosen() { const found = {}; Object.keys(custom).sort().forEach(id => { found[id] = custom[id]; }); return found; }
    function restore(choices) { custom = validChoices(choices); writeStorage(); changed(); }
    return { decorate, changed, setKey, resetKey, resetAll, chosen, restore };
  })();

  // Une action peut-elle partir maintenant ? { available, reason } : faux quand le contrôle dont elle dépend ne recevrait pas le clic de la souris (grisé, masqué, droits, Lecture), `reason` étant alors ce
  // que ce contrôle dit de son grisé (js/lock-reasons.js ; '' sans raison). Vrai pour une action sans contrôle (`run.element`, plus haut) : elle dira elle-même qu'elle n'a rien fait. Ne lance rien.
  function state(id) {
    const action = actionOf(id);
    if (!action) return { available: false, reason: '' };
    const element = typeof action.run.element === 'function' ? action.run.element() : undefined;
    if (element === undefined || usable(element)) return { available: true, reason: '' };
    const holder = element && element.closest && typeof LockReasons !== 'undefined' ? element.closest('[' + LockReasons.REASON + ']') : null;
    return { available: false, reason: holder ? LockReasons.reasonOf(holder) : '' };
  }

  const { onKeydown, isAltGr } = (function () {
    // Le clavier

    function modalOpen() {
      return Array.from(document.querySelectorAll('.pp-modal')).some(m => m.isConnected && getComputedStyle(m).display !== 'none');
    }
    // Un champ de saisie autre que l'éditeur : Alt+Maj+H n'y a rien à surligner, et la touche y sert à écrire.
    function inTextField() {
      const el = document.activeElement;
      if (!el || el === document.body) return false;
      // Un champ texte à bulles (js/field-editor.js) est un éditeur ProseMirror, mais pas celui du document : ces touches n'y ont rien à faire non plus.
      if (el.closest && el.closest('.ProseMirror') && !el.closest('.pp-field-editor')) return false;
      return /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable;
    }
    // Un contrôle où l'on ne tape rien - liste, glissière, case à cocher, bouton radio, couleur, fichier - : Ctrl+Z n'y défait aucune frappe. Une liste ou une glissière de la barre flottante (décimales d'un nombre,
    // heure d'une date, opacité d'une image) garde le focus après son réglage : Annuler et Rétablir (`anywhere`) partent de là comme d'un bouton.
    const NO_TYPING = /^(range|checkbox|radio|button|submit|reset|image|color|file)$/;
    function typesNothing() {
      const el = document.activeElement;
      return !!el && (el.tagName === 'SELECT' || (el.tagName === 'INPUT' && NO_TYPING.test(el.type)));
    }

    function onCellSelection() {
      const editor = typeof EditorCore !== 'undefined' && EditorCore.getEditor();
      return !!editor && EditorCore.isCellSelection(editor.state.selection);
    }

    // L'éditeur du document est à l'écran (pas dans la Lecture, qui le cache) sans avoir le focus : le focus est sur le corps de la page, un bouton, une ligne de menu. Là, une touche native de
    // l'éditeur ne va nulle part (`anywhere`). Le résumé d'un macro-modèle, qui prend la place de l'éditeur, compte comme lui : son historique (la page, la composition) est celui de l'éditeur caché. Un PDF lu dans la
    // Lecture aussi (js/pdf-reading.js) : ses commentaires se défont par l'historique de l'éditeur caché, comme les actions de la bibliothèque (js/action-history.js).
    // Sauf dans un composant qui la traite lui-même et garde le focus sur ses boutons (`data-own-undo` : le panneau Rechercher / Remplacer, où Ctrl + Z sur « Remplacer » défait le remplacement
    // sans quitter le bouton).
    function editorOnScreenWithoutFocus() {
      const editor = typeof EditorCore !== 'undefined' && EditorCore.getEditor();
      if (!editor || editor.isDestroyed) return false;
      const summary = document.getElementById('macro-summary-container');
      const pdf = typeof PdfReading !== 'undefined' && PdfReading.isActive();
      if (!editor.view.dom.getClientRects().length && !(summary && summary.getClientRects().length) && !pdf) return false;
      const active = document.activeElement;
      return !active || !active.closest || !active.closest('.ProseMirror, [data-own-undo]');
    }

    // Une fenêtre est ouverte et le focus n'est pas dans un champ où l'on écrit (un bouton, une case, une liste de la fenêtre) : Annuler et Rétablir (`anywhere`) n'y partent pas - la fenêtre a ses
    // boutons - et le navigateur ne les fait pas non plus. Le Ctrl + Z natif de Chrome défait sinon, derrière la fenêtre et sans qu'on le voie, la dernière frappe du document (et Ctrl + Y la rend). Seule
    // la touche est prise : les écouteurs d'après la voient encore. Dans un champ de la fenêtre elle garde son sens de texte, elle y défait la frappe.
    function holdBehindWindow(event, action) {
      if (action.anywhere && (!inTextField() || typesNothing())) event.preventDefault();
    }

    // La touche est celle d'une action : la fait partir, sauf quand l'éditeur ou une fenêtre la garde.
    function runOwnerKey(event, owner, combo) {
      // À sa touche d'origine, une action native est déjà prise en charge par l'éditeur ou js/main.js : rien à faire ici - sauf sur une sélection de
      // cases pour une action qui le demande (`cells`) : l'éditeur ne traiterait que la case de tête, le bouton les traite toutes (ou la fonction que
      // `cells` donne, quand le bouton ne fait pas comme la touche d'origine) - et pour une action `anywhere` quand l'éditeur n'a pas le focus.
      const originalKey = owner.native && !isCustomized(owner) && (defaultOf(owner) === combo || (owner.aliases || []).indexOf(combo) !== -1);
      if (originalKey && !(owner.cells && onCellSelection()) && !(owner.anywhere && editorOnScreenWithoutFocus())) return;
      if (modalOpen()) { holdBehindWindow(event, owner); return; }
      if (owner.scope === 'editor' && inTextField() && !(owner.anywhere && typesNothing())) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.repeat && !owner.repeat) return;
      const action = originalKey && typeof owner.cells === 'function' ? owner.cells : owner.run;
      try { action(); } catch (e) { console.warn('[shortcuts] l’action « ' + owner.id + ' » a échoué', e); }
    }

    // La touche n'est celle d'aucune action : une touche d'origine rendue ne fait plus ce qu'elle faisait.
    function swallowFreedKey(event, combo) {
      // Mais dans un champ de saisie autre que l'éditeur elle garde son sens de texte (Ctrl+Z y défait la frappe).
      const freed = freedBy(combo);
      if (!freed) return;
      // Sous une fenêtre ouverte elle reste à la page (les écouteurs d'après la voient), sauf la touche d'origine d'Annuler ou de Rétablir : le navigateur ne défait pas derrière la fenêtre.
      if (modalOpen()) { holdBehindWindow(event, freed); return; }
      if (!(freed.scope === 'editor' && inTextField())) { event.preventDefault(); event.stopImmediatePropagation(); }
    }

    // Ctrl+Alt+lettre sous Windows et Linux est de l'AltGr tant que la touche écrit un autre caractère (« µ » pour AltGr+M sur un clavier allemand ou américain international) : jamais un raccourci, la
    // frappe reste au texte. Quand la touche a écrit la lettre elle-même (`event.key`), AltGr n'a rien écrit : c'est bien Ctrl+Alt, la touche de Google Docs. Seule une Ctrl+Alt+lettre qui est la touche
    // d'origine d'une action qui le demande (`ctrlAlt` : Commenter la sélection) est prise ainsi - qu'elle l'ait gardée ou non : toute autre combinaison Ctrl+Alt reste à l'éditeur (Ctrl+Alt+C) ou au texte.
    function plainCtrlAlt(event, combo) {
      return !!combo && ACTIONS.some(action => action.ctrlAlt === true && defaultOf(action) === combo)
        && typeof event.key === 'string' && event.key.toLowerCase() === combo.split('+').pop();
    }
    // Ce que l'écouteur ci-dessous et l'écoute de Réglages (js/shortcuts-panel.js) refusent comme AltGr : `fromEvent(event).altGr`, sauf pour cette Ctrl+Alt+lettre.
    function isAltGr(event) {
      const { combo, altGr } = fromEvent(event);
      return altGr && !plainCtrlAlt(event, combo);
    }

    function onKeydown(event) {
      if (event.isComposing || event.keyCode === 229) return; // une saisie en cours (IME) : ni action, ni enregistrement
      if (recorder) {
        event.preventDefault();
        event.stopImmediatePropagation();
        recorder(event);
        return;
      }
      if (event.defaultPrevented) return;
      const { combo, altGr } = fromEvent(event);
      if (!combo || (altGr && !plainCtrlAlt(event, combo))) return;
      // Une autre touche d'origine d'une action `anywhere` (Ctrl+Maj+Z, qui rétablit) en est la touche tant qu'elle n'a pas changé de touche.
      const owner = ownerOf(combo) || ACTIONS.find(action => action.anywhere && !isCustomized(action) && (action.aliases || []).indexOf(combo) !== -1);
      if (owner) runOwnerKey(event, owner, combo);
      else swallowFreedKey(event, combo);
    }
    return { onKeydown, isAltGr };
  })();
  document.addEventListener('keydown', onKeydown, true);

  window.addEventListener('storage', event => { if (event.key === STORAGE || event.key === null) { custom = readStorage(); changed(); } });
  // Hébergé par GFS, les touches choisies viennent de l'espace de l'app, qui arrive avec le contexte (js/person-store.js) : relues à ce moment-là si le contexte n'était pas encore là au chargement de ce fichier.
  PersonStore.onLoaded(() => { custom = readStorage(); changed(); });
  decorate();

  return {
    GROUPS, ACTIONS,
    action: actionOf, keyFor, defaultKeyFor, label, isChanged, check, setKey, resetKey, resetAll, chosen, restore,
    fromEvent, isAltGr, format, ariaKeys, formProblem,
    setRecorder: fn => { recorder = typeof fn === 'function' ? fn : null; },
    isRecording: () => !!recorder,
    onChange: fn => { if (typeof fn === 'function') listeners.push(fn); },
    setPlatform: value => { platformOverride = value || null; changed(); },
    reload: () => { custom = readStorage(); changed(); },
    run: id => { const action = actionOf(id); return !!action && action.run(); },
    state,
    // Un clic de souris pourrait-il atteindre ce contrôle ? Pour qui veut offrir ailleurs le même geste (les écrans vides) sans offrir un bouton mort.
    usable: el => usable(el),
  };
})();