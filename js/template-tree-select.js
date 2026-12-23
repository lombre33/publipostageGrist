// Remplace visuellement #template-select (natif) par un arbre « épinglés + dossiers » (planning/feature-rangement-tri-modeles.md §7). Le <select>
// réel reste l'unique source de vérité (.value, .options, .selectedIndex, évènement 'change') : les appels de js/main.js fonctionnent sans
// modification ; ce module ajoute une couche visuelle synchronisée dans les deux sens (voir attach() pour les quatre pièges évités).
// Périmètre : parcourir, choisir, épingler (par js/template-arrangement.js, qui le pose aussi dans l'historique d'Annuler / Rétablir), poser le ★ du document (le modèle par défaut, ouvert au démarrage du widget). Créer un dossier et y
// ranger un modèle se fait dans js/template-organize-modal.js ; son déclencheur, #btn-organize-templates, est créé ici une seule fois (en-tête du
// panneau, en haut à droite) et js/main.js passe `onOrganize`, `onToggleDefault` et `isLocked` à attach().
// Les briques de ligne (rowShell, makeGroup, pinButton, defaultMarks, appendSections) sont aussi celles de cette fenêtre : une seule structure pour
// css/template-tree-select.css.
const TemplateTreeSelect = (function () {
  const { el, button } = Dom;

  let realSelect = null;
  let wrap, trigger, triggerIcon, triggerLabel, popup;
  // En-tête fixe du panneau (champ de recherche + « Organiser ») : créé une fois par attachInner(), render() ne redessine que les lignes en dessous.
  let head, searchInput, organizeBtn, organizeLabel;
  // Ce qui est tapé dans le champ de recherche (vidé à chaque ouverture, openPopup) : render() ne garde que les documents dont le nom correspond.
  let searchTerm = '';
  let onOrganize = null;
  // ★ du document (js/main.js) : `onToggleDefault(id)` le pose sur ce modèle ou le retire, `isLocked()` dit si la lecture seule l'interdit.
  let onToggleDefault = null;
  let isLocked = null;
  let mo = null;
  let outsideClickHandler = null;
  // Dossiers dépliés ou repliés à la main pendant que le panneau est ouvert (chemin -> ouvert ?), pour qu'un redessin (clic sur une épingle...) ne
  // les remette pas à leur état par défaut ; vidée à chaque ouverture (openPopup). Map, pas {} : un dossier peut s'appeler « __proto__ ».
  const folderOverrides = new Map();

  const iconSpan = typeModele => el('span', 'tts-icon tts-icon-' + (typeModele || 'document'));

  // Le libellé du déclencheur quand son <option> manque : le nom, suivi de ★ pour le modèle par défaut (même convention que refreshTemplateList,
  // js/main.js). Les lignes de la liste et d'« Organiser » ne l'écrivent plus : leur étoile est un bouton (defaultMarks).
  function labelFor(tpl) {
    return Templates.isDefault(tpl.id) ? (tpl.nom + ' ★') : tpl.nom;
  }

  function rowShell(kind, depth, typeModele, text) {
    // Une ligne de l'arbre, `kind` « folder » ou « leaf » : chevron (dossier seulement), icône, libellé. css/template-tree-select.css en dépend, dans
    // cet ordre.
    const row = el('div', 'tts-row tts-row-' + kind);
    row.style.setProperty('--tts-depth', String(depth));
    if (kind === 'folder') row.appendChild(el('span', 'tts-folder-caret'));
    // Un modèle d'un type que le widget ne sait pas ouvrir (js/templates.js, isOpenableType) : la ligne reste, grisée, et dit pourquoi sous son nom. Les deux listes (celle-ci et
    // « Organiser mes modèles ») la posent par cette brique, donc la même ligne. Une présentation dont l'extension est éteinte garde son icône ; un type que ce widget ne connaît pas n'en a
    // pas à lui (une classe sans tracé serait un carré plein) : celle du document.
    const reason = kind === 'leaf' ? Templates.unavailableText(typeModele) : '';
    row.append(iconSpan(kind === 'folder' ? 'folder' : (Templates.isKnownType(typeModele) ? typeModele : 'document')), el('span', 'tts-row-label', text));
    if (reason) {
      row.classList.add('is-unavailable');
      row.setAttribute('aria-disabled', 'true');
      row.appendChild(el('span', 'tts-row-reason', reason));
    }
    return row;
  }

  function makeGroup(depth, children, makeChild) {
    // Le groupe des enfants d'un dossier : `makeChild(enfant, profondeur)` pour chacun.
    const group = el('div', 'tts-group');
    // Profondeur du dossier (pas celle de ses enfants) : css/template-tree-select.css cale le trait guide du groupe sur le caret de CE dossier ;
    // posée explicitement, sinon le groupe hériterait de celle du groupe parent.
    group.style.setProperty('--tts-depth', String(depth));
    children.forEach(child => group.appendChild(makeChild(child, depth + 1)));
    return group;
  }

  function pinButton(pinned) {
    // Le bouton épingle d'une ligne de modèle. Info-bulle native (le panneau et la fenêtre « Organiser » vivent hors de #toolbar-top : le [data-tip] de
    // la barre ne s'y applique pas) : elle dit ce que fait le clic dans l'état courant, pour ne pas le confondre avec l'étoile « modèle par défaut »
    // de la barre.
    const pin = button('tts-pin-btn');
    pin.classList.toggle('is-pinned', pinned);
    pin.setAttribute('aria-pressed', String(pinned));
    pin.setAttribute('aria-label', I18n.t('templateTree.pin.aria'));
    pin.title = I18n.t(pinned ? 'templateTree.unpin.tip' : 'templateTree.pin.tip');
    return pin;
  }

  function defaultMarks(tpl, { afterToggle, tabbable = true, focusScope = '' } = {}) {
    // L'étoile d'une ligne de modèle : le modèle par défaut du document, celui qui s'ouvre au démarrage du widget. Elle vaut pour toutes les personnes
    // qui utilisent le document (la punaise est un favori personnel) et il n'y en a qu'une : celle d'un autre modèle prend sa place. Le bouton est grisé,
    // jamais retiré, pour un email, un macro-modèle, un modèle d'un type inconnu (Templates.canBeDocumentDefault) et en lecture seule. La ligne qui la porte dit aussi « au
    // démarrage » en toutes lettres : l'état se lit sans survol ni couleur. Rend les éléments à poser sur la ligne, avant la punaise.
    // `afterToggle` : ce que la fenêtre qui montre la ligne refait une fois le ★ écrit (la liste déroulante se redessine seule, par l'observateur du
    // <select>) ; `tabbable: false` pour la liste, dont les lignes tiennent le focus roulant ; `focusScope` : la section de la fenêtre où la ligne est posée
    // (un modèle épinglé figure dans « Épinglés » et dans « Tous les modèles » : sans cette part, le focus rendu après le redessin irait toujours au premier).
    const isDefault = Templates.isDefault(tpl.id);
    const eligible = Templates.canBeDocumentDefault(tpl.typeModele);
    const blocked = !eligible || !!(isLocked && isLocked());
    const star = button('tts-star-btn');
    star.classList.toggle('is-default', isDefault);
    star.classList.toggle('is-disabled', blocked);
    star.setAttribute('aria-pressed', String(isDefault));
    star.setAttribute('aria-label', I18n.t('templateTree.default.aria'));
    const tipKey = !Templates.isOpenableType(tpl.typeModele) ? 'templateTree.default.unopenableTip'
      : (!eligible ? 'templateTree.default.unavailableTip' : (isDefault ? 'templateTree.default.clearTip' : 'templateTree.default.setTip'));
    star.title = I18n.t(tipKey);
    if (blocked) star.setAttribute('aria-disabled', 'true');
    if (!tabbable) star.tabIndex = -1;
    // « Organiser » retrouve le bouton après son redessin par cette clé (data-focus-key, js/template-organize-modal.js).
    star.dataset.focusKey = 'default:' + (focusScope ? focusScope + ':' : '') + tpl.id;
    star.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (blocked || !onToggleDefault) return;
      try {
        await onToggleDefault(tpl.id);
        if (afterToggle) afterToggle();
      } catch (err) {
        console.error('[template-tree-select] échec du modèle par défaut', err);
      }
    });
    return isDefault ? [el('span', 'tts-default-note', I18n.t('templateTree.default.note')), star] : [star];
  }

  function appendSections(container, view, makePinnedRow, makeTreeRow) {
    // Les deux sections de la liste : « Épinglés » (à plat), puis « Tous les modèles » (l'arbre), chacune seulement si elle a des lignes.
    const section = (titleKey, nodes, makeRow) => {
      if (!nodes.length) return;
      container.appendChild(el('div', 'tts-section-label', I18n.t(titleKey)));
      nodes.forEach(node => container.appendChild(makeRow(node)));
    };
    section('templateTree.pinnedSection', view.pinned, makePinnedRow);
    section('templateTree.allSection', view.tree, makeTreeRow);
  }

  function makeRow(node, depth) {
    return node.type === 'dossier' ? makeFolderRow(node, depth) : makeLeafRow(node, depth);
  }

  // Vrai quand la saisie du champ de recherche porte au moins une lettre ou un chiffre (comme partout : js/search-select.js, searchWords) ; sinon rien n'est filtré.
  function isSearching() {
    return SearchSelect.searchWords(searchTerm).length > 0;
  }

  function isFolderOpen(chemin) {
    // Un dossier s'ouvre déplié, sauf si cette personne l'a réglé « replié par défaut » (TemplatePreferences.isFolderCollapsed, posé depuis « Organiser
    // mes modèles ») ou l'a basculé à la main depuis l'ouverture du panneau. Pendant une recherche, tous les dossiers sont dépliés : un document trouvé
    // dans un dossier replié resterait caché.
    if (isSearching()) return true;
    if (folderOverrides.has(chemin)) return folderOverrides.get(chemin);
    return !TemplatePreferences.isFolderCollapsed(chemin);
  }

  function makeFolderRow(node, depth) {
    const open = isFolderOpen(node.chemin);
    const row = rowShell('folder', depth, null, node.nom);
    row.setAttribute('role', 'treeitem');
    row.setAttribute('aria-expanded', String(open));
    row.dataset.folderPath = node.chemin;
    row.tabIndex = -1;
    const group = makeGroup(depth, node.enfants, makeRow);
    group.setAttribute('role', 'group');
    group.classList.toggle('is-collapsed', !open);
    row.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleFolder(row, group);
    });

    // Fragment plutôt qu'un <div> englobant : `group` doit rester le frère direct de la ligne (toggleFolder et la navigation clavier ArrowRight/Left
    // lisent row.nextElementSibling).
    const fragment = document.createDocumentFragment();
    fragment.append(row, group);
    return fragment;
  }

  function toggleFolder(row, group) {
    const expanded = row.getAttribute('aria-expanded') !== 'false';
    row.setAttribute('aria-expanded', String(!expanded));
    group.classList.toggle('is-collapsed', expanded);
    // Pendant une recherche, le geste vaut pour l'écran en cours seulement : il ne doit pas rester une fois la recherche effacée.
    if (row.dataset.folderPath && !isSearching()) folderOverrides.set(row.dataset.folderPath, !expanded);
  }

  function makeLeafRow(node, depth) {
    const row = rowShell('leaf', depth, node.typeModele, node.nom);
    row.setAttribute('role', 'treeitem');
    row.tabIndex = -1;
    row.dataset.templateId = String(node.id);
    if (String(realSelect.value) === String(node.id)) row.setAttribute('aria-selected', 'true');

    const pinned = TemplatePreferences.isPinned(node.id);
    const pinBtn = pinButton(pinned);
    // -1 : un <button> est un arrêt de tabulation natif, ce qui casserait le focus roulant de l'arbre (Tab sortirait de la ligne vers ce bouton au
    // lieu de sortir du widget). Pas de raccourci clavier pour épingler ni pour l'étoile : seule la souris y accède (la barre a le bouton « modèle
    // par défaut » et son raccourci, la fenêtre « Organiser » ses boutons dans l'ordre de Tab).
    pinBtn.tabIndex = -1;
    pinBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      try {
        // setPinned() ne lève pas pour une identification indisponible (repli anonyme) ; seule une vraie panne d'écriture Grist atterrit ici.
        await TemplateArrangement.pin(node.id, !pinned);
        render();
      } catch (err) {
        console.error('[template-tree-select] échec épinglage', err);
      }
    });
    row.append(...defaultMarks(node, { tabbable: false }), pinBtn);

    row.addEventListener('click', () => selectValue(node.id));
    return row;
  }

  // La liste sans rien à montrer dit quoi faire : effacer la recherche qui ne trouve rien, ou créer un document (« Nouveau document » du menu « + », absent
  // quand ce geste n'est pas possible).
  function emptyList(searching) {
    const newDocument = document.getElementById('v2-btn-new-document');
    const state = searching
      ? { title: 'templateTree.noMatchTitle', text: 'templateTree.noMatch', action: 'templateTree.clearSearch', icon: 'search', run: () => { setSearch(''); searchInput.focus({ preventScroll: true }); } }
      : { title: 'templateTree.empty', text: 'templateTree.emptyText', action: Shortcuts.usable(newDocument) ? 'toolbar.newDocument' : null, icon: 'doc', run: () => { closePopup(); newDocument.click(); } };
    return Dom.emptyState({
      className: 'tts-empty', icon: ExplorerIcons.icon(state.icon), title: I18n.t(state.title), text: I18n.t(state.text),
      actionLabel: state.action ? I18n.t(state.action) : null, onAction: state.run,
    });
  }

  function render() {
    // Un ré-affichage pendant que le popup est ouvert (clic sur une épingle) reconstruit tout popup.innerHTML : sans ceci, la ligne qui avait le
    // focus clavier roulant disparaîtrait et le focus retomberait sur <body>, cassant la navigation clavier.
    // La ligne qui avait le focus : un modèle (data-template-id) ou un dossier (data-folder-path). Un redessin que personne n'a demandé - la relecture du
    // rangement à l'ouverture (reread) - tombe aussi sur un dossier.
    let focusedRowSelector = null;
    if (popup.contains(document.activeElement)) {
      const focusedRow = document.activeElement.closest('.tts-row');
      if (focusedRow && focusedRow.dataset.templateId !== undefined) focusedRowSelector = '.tts-row[data-template-id="' + CSS.escape(focusedRow.dataset.templateId) + '"]';
      else if (focusedRow && focusedRow.dataset.folderPath !== undefined) focusedRowSelector = '.tts-row[data-folder-path="' + CSS.escape(focusedRow.dataset.folderPath) + '"]';
    }
    // Seules les lignes sont redessinées : l'en-tête (titre et « Organiser ») reste en place, avec son id et son focus.
    Array.from(popup.children).forEach((child) => { if (child !== head) popup.removeChild(child); });

    // Pas de ligne « — Nouveau modèle — » (value '') : le bouton « + » de la barre sert à ça. La 1re <option> du <select> réel reste : c'est l'état «
    // modèle pas encore enregistré », que le déclencheur affiche. L'arbre vient des mêmes données que ce <select> (Templates.getCached(),
    // TemplatePreferences.getCached()), pas de ses <option> : elles ne portent ni typeModele ni le statut « par défaut » en donnée structurée,
    // seulement un texte déjà mis en forme par refreshTemplateList (js/main.js).
    // Les dossiers qui n'ont que leur ligne d'état (créés vides dans GFS, ModeleId = 0) figurent dans l'arbre : TemplatePreferences.listStateFolders().
    // Une recherche (le champ de l'en-tête) ne garde que les documents dont le NOM correspond, par la même règle que « Organiser » (SearchSelect.nameMatcher : mots
    // dans n'importe quel ordre, accents et ponctuation ignorés), avec les dossiers qui les portent ; les dossiers vides n'ont rien à y montrer.
    const searching = isSearching();
    const matchesName = SearchSelect.nameMatcher(searchTerm);
    const templates = searching ? Templates.getCached().filter((t) => matchesName(String(t.nom ?? ''))) : Templates.getCached();
    const view = TemplateOrganizer.buildView(templates, TemplatePreferences.getCached(), searching ? [] : TemplatePreferences.listStateFolders());

    const listLoading = !Templates.isComplete();
    if (!view.pinned.length && !view.tree.length && !listLoading) popup.appendChild(emptyList(searching));
    appendSections(popup, view, p => makeLeafRow(p, 0), n => makeRow(n, 0));
    // Le document ouvert s'affiche avant que la liste des autres soit lue (js/early-open.js) : l'arbre le dit, et se redessine à son arrivée.
    if (listLoading) { const waiting = el('div', 'tts-empty tts-loading', I18n.t('templateTree.loading')); waiting.setAttribute('role', 'status'); popup.appendChild(waiting); }

    syncTriggerLabel();
    syncDisabledState();

    if (focusedRowSelector) {
      const toRefocus = popup.querySelector(focusedRowSelector);
      if (toRefocus) setRovingFocus(toRefocus);
    }
  }

  function syncTriggerLabel() {
    // Synchronisation du déclencheur avec le <select> réel
    const id = realSelect.value;
    const tpl = Templates.byId(id);
    // Un modèle ouvert dont le type ne s'ouvre plus ici (une présentation dont GFS vient d'éteindre l'extension) n'a pas la couleur de sa sorte, comme sa ligne grisée de la liste.
    triggerIcon.className = 'tts-icon tts-icon-' + (tpl ? (tpl.typeModele || 'document') : 'new') + (tpl && !Templates.isOpenableType(tpl.typeModele) ? ' is-unavailable' : '');
    // Le libellé suit l'<option> choisie, pas seulement le cache : « Renommer » (js/main.js) ne change que le texte de l'option tant que le modèle
    // n'est pas enregistré, et le nouveau nom doit se voir tout de suite. Un modèle pas encore enregistré (l'option vide) montre le nom que « Renommer »
    // vient de valider, sinon l'invite « — Nouveau modèle — » que js/main.js remet à chaque modèle chargé : sans cela, Entrée sur un nom le laissait
    // sans effet à l'écran.
    const opt = realSelect.options[realSelect.selectedIndex];
    triggerLabel.textContent = tpl ? ((opt && opt.value !== '' && opt.textContent) || labelFor(tpl)) : ((opt && opt.value === '' && opt.textContent.trim()) || I18n.t('template.newOption'));
    popup.querySelectorAll('.tts-row[aria-selected]').forEach((r) => r.removeAttribute('aria-selected'));
    const row = popup.querySelector('.tts-row-leaf[data-template-id="' + CSS.escape(String(id)) + '"]');
    if (row) row.setAttribute('aria-selected', 'true');
  }

  function syncDisabledState() {
    trigger.disabled = !!realSelect.disabled;
    // « Renommer » (js/main.js) pose hidden sur le <select> réel pour faire apparaître le champ du nom à sa place. Son display:none permanent le rend
    // déjà invisible : c'est donc le déclencheur qui doit suivre, sinon le champ s'ouvrirait à côté de la liste.
    wrap.hidden = !!realSelect.hidden;
    if (realSelect.hidden) closePopup();
  }

  function interceptValueWrites(el, onChange) {
    // Redéfinit l'accesseur `value` sur cette instance de <select> : seule façon fiable de détecter les écritures directes `templateSelect.value = ...`
    // de js/main.js sans modifier ce code. Ces écritures ne déclenchent pas d'évènement 'change' natif (réservé aux interactions de la personne) : les
    // écouter laisserait l'arbre désynchronisé du <select>.
    let proto = Object.getPrototypeOf(el);
    let desc;
    while (proto && !desc) {
      desc = Object.getOwnPropertyDescriptor(proto, 'value');
      proto = Object.getPrototypeOf(proto);
    }
    if (!desc || !desc.set) return;  // ne doit jamais lever à l'attache
    Object.defineProperty(el, 'value', {
      configurable: true,
      enumerable: desc.enumerable,
      get() { return desc.get.call(el); },
      set(v) { desc.set.call(el, v); onChange(); },
    });
  }

  function selectValue(id) {
    // Un modèle d'un type que le widget ne sait pas ouvrir se liste mais ne se choisit pas (clic, Entrée, Espace) : le panneau reste ouvert, sa raison est sous son nom.
    const tpl = Templates.byId(id);
    if (tpl && !Templates.isOpenableType(tpl.typeModele)) return;
    if (String(realSelect.value) === String(id)) { closePopup(); trigger.focus({ preventScroll: true }); return; }
    realSelect.value = id; // passe par interceptValueWrites -> syncTriggerLabel() immédiat
    realSelect.dispatchEvent(new Event('change', { bubbles: true }));
    closePopup();
    trigger.focus({ preventScroll: true });
  }

  function visibleRows() {
    // Ouverture, fermeture et navigation clavier (patron WAI-ARIA « Tree View »)
    // Une ligne est visible si aucun de ses groupes ancêtres n'est replié.
    return Array.from(popup.querySelectorAll('.tts-row')).filter(row => !row.closest('.tts-group.is-collapsed'));
  }

  function setRovingFocus(row) {
    popup.querySelectorAll('.tts-row[tabindex="0"]').forEach((r) => r.setAttribute('tabindex', '-1'));
    if (!row) return;
    row.setAttribute('tabindex', '0');
    // preventScroll : le focus automatique à l'ouverture ne doit pas faire défiler un ancêtre pour « révéler » la ligne (il masquait le déclencheur
    // derrière #v2-title-cluster avant que le panneau soit détaché en position: fixed).
    row.focus({ preventScroll: true });
  }

  function positionPopup() {
    // Calé sur le rect réel du déclencheur (le panneau vit dans document.body, voir .tts-popup dans le CSS). Mesuré après classList.add('is-open')
    // (display:none n'a pas de taille) pour pouvoir caler `left` en cas de débordement à droite.
    ViewportFit.releaseBar(popup);
    const rect = trigger.getBoundingClientRect();
    popup.style.top = (rect.bottom + 4) + 'px';
    popup.style.left = rect.left + 'px';
    // Même correction sur l'axe vertical : un panneau Grist descend vers 700x400, et le max-height:360px fixe du CSS dépassait le bas de la fenêtre,
    // rognant la dernière ligne sans défilement possible. Borné sur la place réellement disponible sous le déclencheur, jamais plus que le max-height
    // CSS. -10 : max-height vise la boîte de contenu (pas de box-sizing:border-box sur .tts-popup), la bordure et le padding (1px + 4px de chaque
    // côté) s'ajoutent par-dessus.
    popup.style.maxHeight = Math.max(80, Math.min(360, window.innerHeight - rect.bottom - 12 - 10)) + 'px';
    const popupRect = popup.getBoundingClientRect();
    const overflowRight = popupRect.right - (window.innerWidth - 8);
    if (overflowRight > 0) popup.style.left = Math.max(8, rect.left - overflowRight) + 'px';
    // La barre de GFS (js/gfs-bar.js) : le panneau glisse hors de sa zone, ou se plafonne et défile sous une barre en bas.
    ViewportFit.avoidBar(popup, rect);
  }
  // Ouvert quand la barre de GFS bouge ou que le cadre change de taille : il se recale d'après la nouvelle zone. `popup &&` : le contexte de GFS rappelle ses
  // abonnés dès le démarrage, parfois avant qu'attach() ait créé le panneau (ou après detach()) ; sans cette garde l'abonné levait « popup is undefined »
  // (consigne 072, point c).
  GfsBar.onChange(() => { if (popup && popup.classList.contains('is-open')) positionPopup(); });

  let outsideScrollHandler = null;
  function openPopup() {
    if (popup.classList.contains('is-open')) return;
    folderOverrides.clear();  // chaque ouverture repart de l'état par défaut de la personne (voir folderOverrides)
    searchTerm = '';          // ... et d'une liste entière : la recherche de la fois d'avant ne reste pas
    if (searchInput) searchInput.value = '';
    render();
    // GFS range aussi dans la table du rangement : ce que ce widget a chargé au démarrage peut être dépassé. Le panneau s'ouvre tout de suite sur ce qu'on sait ; la
    // table est relue à chaque ouverture et le panneau se redessine seulement si le rangement a changé (js/template-arrangement.js:reread).
    TemplateArrangement.reread();
    popup.classList.add('is-open');
    positionPopup();
    Layers.raise(popup); // au-dessus d'une barre flottante de tableau ou d'image et des menus déjà ouverts (js/layers.js)
    trigger.setAttribute('aria-expanded', 'true');
    const rows = visibleRows();
    const selected = rows.find((r) => r.getAttribute('aria-selected') === 'true') || rows[0];
    // Aucun modèle : le focus va sur « Organiser », sinon Échap ne serait plus capté par le panneau (le focus resterait sur le déclencheur).
    if (selected) setRovingFocus(selected);
    else if (organizeBtn) organizeBtn.focus({ preventScroll: true });
    // Le navigateur garde le scrollTop de .tts-popup d'une fermeture à l'autre (overflow-y:auto) : sans repositionnement explicite, rouvrir après
    // avoir défilé montrait d'autres lignes que celles attendues en haut, et un clic retombait sur le déclencheur. scrollIntoView() est évité : il
    // peut faire défiler un ancêtre (page Grist) et pas seulement .tts-popup.
    if (selected) {
      const desired = selected.offsetTop - (popup.clientHeight - selected.offsetHeight) / 2;
      popup.scrollTop = Math.max(0, Math.min(desired, popup.scrollHeight - popup.clientHeight));
    } else {
      popup.scrollTop = 0;
    }
    outsideClickHandler = (e) => { if (!wrap.contains(e.target) && !popup.contains(e.target)) closePopup(); };
    document.addEventListener('mousedown', outsideClickHandler, true);
    // Un panneau en position: fixed ne suit pas un ancêtre qui défile (page Grist, panneau latéral) : on le referme plutôt que de le laisser flotter
    // ailleurs que son déclencheur (capture: true pour attraper le scroll de n'importe quel ancêtre). .tts-popup a lui-même overflow-y:auto : son
    // propre défilement est aussi capté en phase de capture, d'où le garde ci-dessous ; sans lui, faire défiler la liste (molette, barre, PageDown)
    // la refermait aussitôt et rendait inaccessibles les modèles hors de la hauteur visible.
    outsideScrollHandler = (e) => { if (popup.contains(e.target)) return; closePopup(); };
    window.addEventListener('scroll', outsideScrollHandler, true);
  }

  function closePopup() {
    if (!popup.classList.contains('is-open')) return;
    popup.classList.remove('is-open');
    trigger.setAttribute('aria-expanded', 'false');
    if (outsideClickHandler) { document.removeEventListener('mousedown', outsideClickHandler, true); outsideClickHandler = null; }
    if (outsideScrollHandler) { window.removeEventListener('scroll', outsideScrollHandler, true); outsideScrollHandler = null; }
  }

  const leaveForTrigger = () => { closePopup(); trigger.focus({ preventScroll: true }); };
  const isFolderRow = row => row.classList.contains('tts-row-folder');
  const toggleFolderRow = row => toggleFolder(row, row.nextElementSibling);
  function activateRow(e, { current }) {
    // Entrée et Espace : un dossier se replie ou se déplie, une ligne de modèle se choisit.
    if (!current) return;
    e.preventDefault();
    if (isFolderRow(current)) toggleFolderRow(current);
    else selectValue(current.dataset.templateId);
  }

  // Les touches du panneau, une fonction chacune : elle reçoit l'évènement et { rows (lignes visibles), current (la ligne au focus, à défaut la
  // première), idx } et appelle preventDefault quand elle prend la touche (sinon la touche reste au navigateur). Droite et Gauche suivent le patron
  // WAI-ARIA « Tree View » : Droite ouvre un dossier fermé ou entre dans un dossier ouvert, Gauche referme un dossier ouvert ou remonte au parent.
  const ROW_KEYS = {
    Escape: e => { e.preventDefault(); leaveForTrigger(); },
    // Tab : le panneau vit dans document.body, loin du déclencheur : laissé ouvert, l'ordre du DOM atterrirait n'importe où. Pas de preventDefault :
    // on referme et on redonne le focus au déclencheur avant que le navigateur poursuive son Tab, qui part de sa place dans la barre.
    Tab: leaveForTrigger,
    ArrowDown: (e, { rows, idx }) => { e.preventDefault(); setRovingFocus(rows[Math.min(idx + 1, rows.length - 1)]); },
    ArrowUp: (e, { rows, idx }) => {
      e.preventDefault();
      if (idx <= 0 && searchInput) searchInput.focus({ preventScroll: true });
      else setRovingFocus(rows[Math.max(idx - 1, 0)]);
    },
    Home: (e, { rows }) => { e.preventDefault(); setRovingFocus(rows[0]); },
    End: (e, { rows }) => { e.preventDefault(); setRovingFocus(rows[rows.length - 1]); },
    ArrowRight: (e, { current }) => {
      if (!current || !isFolderRow(current)) return;
      e.preventDefault();
      if (current.getAttribute('aria-expanded') === 'false') { toggleFolderRow(current); return; }
      const firstChild = current.nextElementSibling && current.nextElementSibling.querySelector('.tts-row');
      if (firstChild) setRovingFocus(firstChild);
    },
    ArrowLeft: (e, { current }) => {
      if (!current) return;
      e.preventDefault();
      if (isFolderRow(current) && current.getAttribute('aria-expanded') !== 'false') { toggleFolderRow(current); return; }
      const parentGroup = current.closest('.tts-group');
      const parentRow = parentGroup && parentGroup.previousElementSibling;
      if (parentRow && parentRow.classList.contains('tts-row')) setRovingFocus(parentRow);
    },
    Enter: activateRow,
    ' ': activateRow,
  };
  // L'en-tête est dans le parcours, dans l'ordre où il se lit : le champ de recherche, puis « Organiser ». Flèche haut depuis la première ligne atteint le champ ;
  // du champ, Tab passe à « Organiser » (Maj + Tab en sort) et Flèche bas rejoint la première ligne. Depuis « Organiser » : Flèche gauche et Maj + Tab reviennent au champ,
  // Flèche bas le quitte pour la première ligne, Fin pour la dernière ; les autres flèches et Début restent à la liste, Entrée et Espace au clic natif du bouton,
  // Échap et Tab comme depuis une ligne.
  const keepKey = e => e.preventDefault();
  const leaveKey = () => {};
  const toSearch = e => { e.preventDefault(); searchInput.focus({ preventScroll: true }); };
  const emptyAction = () => popup.querySelector('.pp-empty-action');
  const ORGANIZE_KEYS = {
    ArrowDown: ROW_KEYS.Home, End: ROW_KEYS.End,
    ArrowUp: keepKey, Home: keepKey, ArrowLeft: toSearch, ArrowRight: keepKey,
    Tab: e => { if (e.shiftKey) toSearch(e); else if (!emptyAction()) leaveForTrigger(); },
    Enter: leaveKey, ' ': leaveKey,
  };
  // Le bouton de l'écran vide vient après « Organiser » dans le parcours : Tab y mène (ordre du document), Maj + Tab en revient, Flèche haut remonte au champ ;
  // Entrée et Espace au clic natif du bouton, Échap referme comme depuis une ligne.
  const EMPTY_KEYS = {
    Escape: ROW_KEYS.Escape, ArrowUp: toSearch, ArrowDown: keepKey,
    Tab: e => { if (e.shiftKey) { e.preventDefault(); organizeBtn.focus({ preventScroll: true }); } else leaveForTrigger(); },
    Enter: leaveKey, ' ': leaveKey,
  };

  // Le champ de recherche : il garde les touches d'un champ (flèches gauche et droite, Début, Fin, Espace...) ; ne sont prises que celles-ci. Échap efface la saisie, et
  // referme le panneau quand il n'y en a plus. Entrée choisit le document quand un seul correspond, sinon passe à la première ligne ; Flèche bas aussi.
  function setSearch(value) {
    searchTerm = value;
    if (searchInput.value !== value) searchInput.value = value;
    render();
    popup.scrollTop = 0;
  }
  function openedByEnter() {
    const ids = new Set(Array.from(popup.querySelectorAll('.tts-row-leaf')).map(r => r.dataset.templateId));
    if (ids.size === 1) { selectValue(ids.values().next().value); return; }
    const first = visibleRows()[0];
    if (first) setRovingFocus(first);
  }
  const SEARCH_KEYS = {
    Escape: (e) => { if (searchInput.value) { e.preventDefault(); setSearch(''); } else { ROW_KEYS.Escape(e); } },
    Tab: (e) => { if (e.shiftKey) leaveForTrigger(); else { e.preventDefault(); organizeBtn.focus({ preventScroll: true }); } },
    ArrowDown: (e) => { e.preventDefault(); const first = visibleRows()[0]; if (first) setRovingFocus(first); else { const action = emptyAction(); if (action) action.focus({ preventScroll: true }); } },
    Enter: (e) => { e.preventDefault(); openedByEnter(); },
  };
  // Une lettre tapée alors qu'une ligne a le focus (le panneau s'ouvre sur le document ouvert) part dans le champ : « ouvrir la liste puis taper » suffit. Les touches
  // de commande, Espace (il choisit la ligne) et les touches qui ne sont pas un caractère (flèches, Entrée...) restent aux lignes.
  const isTypedCharacter = e => e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey;

  function onPopupKeydown(e) {
    const active = document.activeElement;
    if (searchInput && active === searchInput) {
      const searchAction = SEARCH_KEYS[e.key];
      if (searchAction) searchAction(e);
      return;
    }
    if (searchInput && isTypedCharacter(e) && active && active.classList.contains('tts-row')) {
      e.preventDefault();
      setSearch(searchInput.value + e.key);
      searchInput.focus({ preventScroll: true });
      searchInput.setSelectionRange(searchInput.value.length, searchInput.value.length);
      return;
    }
    if (active && active.classList.contains('pp-empty-action')) {
      const emptyKey = EMPTY_KEYS[e.key];
      if (emptyKey) emptyKey(e);
      return;
    }
    const action = (organizeBtn && document.activeElement === organizeBtn && ORGANIZE_KEYS[e.key]) || ROW_KEYS[e.key];
    if (!action) return;
    const rows = visibleRows();
    const current = document.activeElement && document.activeElement.classList.contains('tts-row') ? document.activeElement : rows[0];
    action(e, { rows, current, idx: rows.indexOf(current) });
  }

  function attach(select, options) {
    // Attache et détache
    if (realSelect) detach();
    realSelect = select;
    // Gardé d'un attach() à l'autre quand on n'en repasse pas : la même vue rattachée sans options (après un échec, dev-tests) continue d'ouvrir
    // « Organiser ».
    if (options && typeof options.onOrganize === 'function') onOrganize = options.onOrganize;
    if (options && typeof options.onToggleDefault === 'function') onToggleDefault = options.onToggleDefault;
    if (options && typeof options.isLocked === 'function') isLocked = options.isLocked;

    // Piège 4 : le <select> réel est masqué (classe, tabIndex, aria-hidden ci-dessous) avant que le reste d'attach() (construction de l'arbre,
    // render() qui lit Grist et peut lever sur une donnée inattendue) ait fini. Le try/catch de js/main.js empêche l'exception de casser init(), mais
    // sans repli ici le <select> resterait masqué sans arbre à sa place : plus aucun moyen de choisir un modèle. En cas d'échec, detach() annule ce
    // qu'attach() a fait et rend le <select> natif utilisable, puis l'exception est relayée.
    try {
      attachInner();
    } catch (err) {
      detach();
      throw err;
    }
  }

  function attachInner() {
    // Piège 1 : `hidden` seul peut être vaincu par une règle CSS `display` plus spécifique (bandeau email resté affiché). Le <select> réel passe donc
    // en display:none permanent par une classe dédiée avec !important (css/template-tree-select.css), jamais par l'attribut hidden.
    realSelect.classList.add('tts-native-select');
    // Piège 2 : un élément seulement masqué visuellement reste focusable et annoncé par un lecteur d'écran. display:none règle déjà ce point ;
    // tabIndex -1 est une seconde barrière si une règle CSS affaiblissait display:none.
    realSelect.tabIndex = -1;
    realSelect.setAttribute('aria-hidden', 'true');

    wrap = el('span', 'tts-wrap');
    realSelect.parentNode.insertBefore(wrap, realSelect.nextSibling);

    trigger = button('tts-trigger');
    trigger.setAttribute('aria-haspopup', 'tree');
    trigger.setAttribute('aria-expanded', 'false');
    triggerIcon = iconSpan('new');
    triggerLabel = el('span', 'tts-trigger-label');
    trigger.append(triggerIcon, triggerLabel, el('span', 'tts-caret'));
    // e.detail (nombre de clics du geste : 2 pour un vrai double-clic) distingue un double-clic natif d'un second clic délibéré (rouvrir puis
    // refermer, ce que font les tests avec deux clics synthétiques à detail=0). Sans ce garde, le réflexe du <select> natif (double-clic pour
    // choisir) ouvrait puis refermait aussitôt le panneau. Une minuterie fixe (ignorer un clic dans les 250 ms) avait été écartée : elle cassait
    // aussi une fermeture délibérée rapide.
    trigger.addEventListener('click', (e) => {
      if (popup.classList.contains('is-open')) {
        if (e.detail >= 2) return;
        closePopup();
      } else {
        openPopup();
      }
    });
    trigger.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPopup(); }
    });

    popup = el('div', 'tts-popup');
    popup.setAttribute('role', 'tree');
    popup.setAttribute('aria-label', I18n.t('template.select'));
    popup.addEventListener('keydown', onPopupKeydown);

    // En-tête fixe : le champ de recherche à gauche (il tient la place du titre « Documents » ; css/template-tree-select.css), « Organiser mes modèles » en haut à
    // droite. tabIndex -1 sur « Organiser » : on y arrive par le champ (onPopupKeydown), pas par Tab depuis une ligne, qui referme le panneau. Le clic referme le panneau
    // et rend le focus au déclencheur avant d'ouvrir la fenêtre : celle-ci le rendra à la fermeture, et le bouton, masqué avec le panneau, ne peut pas le recevoir.
    head = el('div', 'tts-head');
    searchInput = el('input', 'tts-search');
    searchInput.type = 'search';
    searchInput.autocomplete = 'off';
    searchInput.spellcheck = false;
    searchInput.addEventListener('input', () => setSearch(searchInput.value));
    organizeBtn = button('tts-organize-btn');
    organizeBtn.id = 'btn-organize-templates';
    organizeBtn.tabIndex = -1;
    organizeLabel = el('span', 'tts-organize-label');
    organizeBtn.append(iconSpan('organize'), organizeLabel);
    organizeBtn.addEventListener('click', () => {
      closePopup();
      trigger.focus({ preventScroll: true });
      if (onOrganize) onOrganize();
    });
    head.append(searchInput, organizeBtn);
    popup.appendChild(head);
    syncHeadTexts();

    wrap.appendChild(trigger);
    // popup rattaché à document.body, pas à wrap (rognage par #v2-title-cluster { overflow: hidden }, voir .tts-popup dans
    // css/template-tree-select.css). Repositionné à chaque ouverture (openPopup()).
    document.body.appendChild(popup);

    interceptValueWrites(realSelect, () => { syncTriggerLabel(); });

    // Piège 3 : refreshTemplateList() (js/main.js) reconstruit tout le innerHTML du <select> sans toujours réécrire `.value` ensuite :
    // childList/subtree capte cette reconstruction, que l'interception de `.value` ne voit pas.
    mo = new MutationObserver((mutations) => {
      const structural = mutations.some((m) => m.type === 'childList');
      const attrChanged = mutations.some((m) => m.type === 'attributes');
      if (structural) render();
      else if (attrChanged) syncDisabledState();
    });
    mo.observe(realSelect, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'hidden'] });

    render();
  }

  function detach() {
    if (!realSelect) return;
    if (mo) { mo.disconnect(); mo = null; }
    if (outsideClickHandler) { document.removeEventListener('mousedown', outsideClickHandler, true); outsideClickHandler = null; }
    if (outsideScrollHandler) { window.removeEventListener('scroll', outsideScrollHandler, true); outsideScrollHandler = null; }
    if (wrap) wrap.remove();
    // popup n'est plus un enfant de wrap (il est dans document.body) : le retirer explicitement, sinon un futur attach() en recréerait un second en
    // laissant l'ancien orphelin.
    if (popup) popup.remove();
    realSelect.classList.remove('tts-native-select');
    realSelect.removeAttribute('aria-hidden');
    realSelect.tabIndex = 0;
    realSelect = wrap = trigger = triggerIcon = triggerLabel = popup = head = searchInput = organizeBtn = organizeLabel = null;
    searchTerm = '';
  }

  function syncHeadTexts() {
    if (!head) return;
    searchInput.placeholder = I18n.t('templateTree.search');
    searchInput.setAttribute('aria-label', I18n.t('templateTree.search'));
    organizeLabel.textContent = I18n.t('templateTree.organize');
    organizeBtn.title = I18n.t('toolbar.organizeTemplates');
    organizeBtn.setAttribute('aria-label', I18n.t('toolbar.organizeTemplates'));
  }

  // Nouveau rendu depuis les données actuelles, après TemplatePreferences.loadForCurrentUser() (identification asynchrone).
  function refresh() { if (realSelect) render(); }

  return { attach, refresh, iconSpan, rowShell, makeGroup, pinButton, defaultMarks, appendSections };
})();
