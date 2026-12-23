// « Organiser mes documents » (planning/feature-rangement-tri-modeles.md §4/§8.3) : fenêtre pour créer des dossiers et y ranger des documents. Elle reprend l'explorateur de Grist Factory Suite (demande
// du 08/12 : « l'UI et l'UX de celle de GFS, même servie seule ; tu n'affiches que les fichiers que tu gères ») : fil d'Ariane, recherche et « Nouveau dossier » en haut, le volet des dossiers
// à gauche, la liste à colonnes (Nom, Type, Modifié) ou les vignettes, la barre d'information en bas. Seuls les types que le widget gère y figurent (document, grille, email, macro-modèle, et la
// présentation grisée quand son extension est éteinte), chacun avec sa couleur et son icône comme dans GFS (css/template-organize-modal.css, js/explorer-icons.js). Réutilise
// TemplateOrganizer.buildView et TemplatePreferences tels quels.
// Un dossier existe tant qu'une ligne le nomme (pas de table de dossiers) : le champ Dossier de la préférence d'un document, ou une ligne d'état sans document
// (ModeleId = 0, js/template-preferences.js : celle que GFS écrit pour un dossier créé vide, listStateFolders ; buildView la montre comme un dossier vide). « Nouveau dossier » et le « nouveau
// sous-dossier » d'une ligne dossier écrivent cette même ligne (TemplateArrangement.createFolder) : le dossier vide est gardé, GFS le voit aussi, et un dossier vide porte un
// bouton « Supprimer » (TemplateArrangement.deleteFolder) qui retire la ligne ; l'un et l'autre se défont et se rétablissent (Ctrl + Z, Ctrl + Y). Le dossier tout juste créé et resté vide est
// celui que « Ranger ici » vise (placeTarget, état local, jamais écrit) : un bouton sur chaque document de la liste, repli du glisser-déposer qui n'a pas d'équivalent clavier ni tactile fiable ;
// il s'efface dès qu'un document y est rangé. « Déplacer vers… » (chemin tapé) reste utilisable partout, y compris pour créer un dossier.
// Dossier déplié ou replié par défaut dans la liste déroulante : chaque ligne dossier porte un interrupteur (.tom-folder-default-btn), enregistré par
// personne (TemplatePreferences.setFolderCollapsed) et lu par js/template-tree-select.js à chaque ouverture. Le volet de cette fenêtre garde ses dossiers dépliés
// (il faut tout voir pour ranger) : l'interrupteur ne règle que la liste déroulante.
// Chaque ligne de document porte aussi l'étoile du document par défaut du document Grist (TemplateTreeSelect.defaultMarks, la même brique que la liste déroulante) :
// ce réglage-là n'est pas personnel, c'est celui de tout le document, et la barre du bas le dit à côté du rangement personnel.
// Les gestes de rangement (épingle, dossier, dossier replié par défaut, dossier vide créé ou supprimé) s'écrivent par js/template-arrangement.js, qui les pose aussi dans l'historique d'Annuler / Rétablir.
// Plusieurs documents à la fois (demande du 08/12, « Ctrl+clic et Maj+clic partout ») : Ctrl+clic (⌘+clic) sur une ligne ou une vignette l'ajoute au choix ou l'en retire (la ligne choisie d'abord en fait partie), Maj+clic choisit de la dernière
// atteinte à celle-ci dans l'ordre de la liste ; au clavier, Ctrl+Espace, Maj+Espace, Maj+↑↓ et Ctrl+A. À partir de deux documents, la barre du bas devient la rangée du choix (« N choisis », « Épingler », « Déplacer vers… », « Vider le
// choix ») ; glisser l'un d'eux emporte tout le choix sur un dossier. Chaque geste est UN pas d'Annuler (TemplateArrangement.pinMany, moveMany). Un clic simple, un autre dossier, une recherche, la fermeture vident le choix.
// Où l'on est (état local, jamais écrit) : `place` = « Épinglés » ou un dossier (la racine : tous les documents) ; une recherche en cours montre à plat les documents dont le nom correspond, dans tous les dossiers.
const TemplateOrganizeModal = (function () {
  const { el, button } = Dom;
  let modal, searchInput, list, tree, crumbs, info, newFolderBtn, listBtn, tilesBtn;
  let searchTerm = '';
  let placeTarget = null; // le dossier vide tout juste créé : « Ranger ici » y range un document (null : aucun) ; local, jamais écrit
  let place = { view: 'folder', path: '' }; // view : 'folder' (path '' = la racine) ou 'pinned'
  let sel = null;         // la ligne choisie : 'm:<id>' (document) ou 'f:<chemin>' (dossier de la liste)
  let chosen = new Set(); // les documents choisis ensemble (leur numéro), à partir de deux : Ctrl+clic, Maj+clic ; `sel` en est le dernier touché
  let chosenAt = '';      // d'où part un Maj+clic : la ligne ('m:<id>') du dernier document ajouté au choix
  let activeKey = null;   // la ligne qui tient le focus roulant (un seul arrêt de Tab dans la liste)
  let sort = { key: 'nom', dir: 1 };
  let display = 'list';   // 'list' ou 'tiles'
  const treeFolded = new Set(); // dossiers repliés dans le volet (local, sans lien avec « replié par défaut » de la liste déroulante)
  let ctx = { tree: [], pinned: [], entries: [], byKey: new Map() };

  // Les types que le widget gère, avec la famille de couleur de GFS (data-fam) et le mot de la pastille. Un type que le widget ne sait pas ouvrir est grisé : sans famille, donc sans couleur.
  const KINDS = {
    document: { fam: 'doc', label: 'organize.modal.kind.document' },
    grille: { fam: 'grid', label: 'organize.modal.kind.grille' },
    email: { fam: 'email', label: 'organize.modal.kind.email' },
    macro: { fam: 'macro', label: 'organize.modal.kind.macro' },
    presentation: { fam: 'slides', label: 'organize.modal.kind.presentation' }
  };
  const kindOf = (typeModele) => KINDS[typeModele || 'document'] || { fam: '', label: 'organize.modal.kind.other' };
  const isSearching = () => SearchSelect.searchWords(searchTerm).length > 0;
  const parentOf = (path) => { const parts = TemplateOrganizer.splitPath(path); parts.pop(); return parts.join('/'); };

  // Après toute écriture (épingle, dossier), la liste et l'arbre de la barre d'outils se mettent à jour sans fermeture ni réouverture
  // (TemplateTreeSelect.refresh() est aussi appelé au chargement asynchrone des préférences).
  function redraw() {
    render();
    TemplateTreeSelect.refresh();
  }

  // L'arbre entier, sans le filtre de la recherche : ce que les dossiers contiennent vraiment (un dossier est vide ou non, quoi que la recherche en montre).
  function buildFullView() {
    return TemplateOrganizer.buildView(Templates.getCached(), TemplatePreferences.getCached(), TemplatePreferences.listStateFolders());
  }
  function fullTree() { return buildFullView().tree; }

  // Le dossier à remplir ne l'est plus quand un document y est rangé (par n'importe quel geste) ou qu'il a disparu (supprimé, défait).
  function syncPlaceTarget(tr) {
    if (!placeTarget) return;
    const node = TemplateOrganizer.findFolder(tr, placeTarget);
    if (!node || node.enfants.some((child) => child.type === 'modele')) placeTarget = null;
  }

  // ---------------------------------------------------------------- les dates et les mots
  const seconds = (value) => (typeof value === 'number' ? value : Date.parse(value) / 1000);
  const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  // « Auj. 07:59 », « Hier », « 03/12 » (avec l'année d'une autre année) : la colonne Modifié de GFS. Vide quand le document n'a pas de date.
  function shortDate(value) {
    const s = seconds(value);
    if (!Number.isFinite(s) || value == null) return '';
    const day = new Date(s * 1000), now = new Date(), yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const lang = I18n.getLang();
    if (sameDay(day, now)) return I18n.t('organize.modal.today', { time: day.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) });
    if (sameDay(day, yesterday)) return I18n.t('organize.modal.yesterday');
    return day.toLocaleDateString(lang, day.getFullYear() === now.getFullYear() ? { day: '2-digit', month: '2-digit' } : { day: '2-digit', month: '2-digit', year: '2-digit' });
  }
  function longDate(value) {
    const s = seconds(value);
    if (!Number.isFinite(s) || value == null) return '';
    return new Date(s * 1000).toLocaleString(I18n.getLang(), { dateStyle: 'medium', timeStyle: 'short' });
  }
  const countText = (n) => I18n.t('organize.modal.count', { n });

  // ---------------------------------------------------------------- les lignes à montrer
  function modelEntry(node, dossier) {
    const stored = Templates.byId(node.id);
    const typeModele = node.typeModele || 'document';
    const reason = Templates.unavailableText(typeModele);
    const kind = kindOf(typeModele);
    return {
      type: 'model', key: 'm:' + node.id, id: node.id, nom: String(node.nom ?? ''), typeModele, dossier: dossier || '',
      fam: reason ? '' : kind.fam, kindLabel: I18n.t(kind.label), reason,
      iconKind: Templates.isKnownType(typeModele) ? typeModele : 'document',
      modRaw: stored ? stored.dateModif : null, mod: stored && stored.dateModif != null && Number.isFinite(seconds(stored.dateModif)) ? seconds(stored.dateModif) : 0
    };
  }
  function folderEntry(node) {
    return { type: 'folder', key: 'f:' + node.chemin, nom: node.nom, chemin: node.chemin, count: TemplateOrganizer.countModels(node.enfants), empty: !node.enfants.length, kindLabel: I18n.t('organize.modal.kind.folder') };
  }

  const byName = (a, b) => a.nom.localeCompare(b.nom, 'fr');
  // Dossiers d'abord (par nom), puis les documents selon la colonne choisie ; à égalité, par nom.
  function sorted(entries) {
    const folders = entries.filter((e) => e.type === 'folder').sort((a, b) => byName(a, b) * (sort.key === 'nom' ? sort.dir : 1));
    const models = entries.filter((e) => e.type === 'model').sort((a, b) => {
      let diff = 0;
      if (sort.key === 'type') diff = a.kindLabel.localeCompare(b.kindLabel, 'fr');
      else if (sort.key === 'mod') diff = a.mod - b.mod;
      else diff = byName(a, b);
      return (diff || byName(a, b)) * sort.dir;
    });
    return folders.concat(models);
  }

  // Tout ce qu'un dessin de la fenêtre lit, en une fois : l'arbre, les épinglés et les lignes de la liste (celles du dossier ouvert, des épinglés ou de la recherche).
  function computeContext() {
    const view = buildFullView();
    syncPlaceTarget(view.tree);
    while (place.view === 'folder' && place.path && !TemplateOrganizer.findFolder(view.tree, place.path)) place.path = parentOf(place.path); // un dossier supprimé ou défait : on remonte
    let entries;
    if (isSearching()) {
      const matches = SearchSelect.nameMatcher(searchTerm);
      entries = TemplateOrganizer.flatModels(view.tree).filter((m) => matches(String(m.nom ?? ''))).map((m) => modelEntry(m, m.dossier));
    } else if (place.view === 'pinned') {
      entries = view.pinned.map((m) => modelEntry(m, m.dossier));
    } else {
      entries = TemplateOrganizer.childrenOf(view.tree, place.path).map((node) => (node.type === 'dossier' ? folderEntry(node) : modelEntry(node, place.path)));
    }
    entries = sorted(entries);
    ctx = { tree: view.tree, pinned: view.pinned, entries, byKey: new Map(entries.map((e) => [e.key, e])) };
    if (sel && !ctx.byKey.has(sel)) sel = null;
    pruneChoice();
  }
  // Le choix ne garde que les documents que la liste montre encore (un autre dossier, une recherche) ; il n'a de sens qu'à partir de deux.
  function pruneChoice() {
    if (chosenAt && !ctx.byKey.has(chosenAt)) chosenAt = '';
    if (!chosen.size) return;
    chosen = new Set(Array.from(chosen).filter((id) => ctx.byKey.has('m:' + id)));
    if (chosen.size < 2) {
      if (chosen.size === 1) sel = 'm:' + Array.from(chosen)[0];
      chosen = new Set();
    }
  }

  // ---------------------------------------------------------------- les gestes
  // Ramène la ligne `key` dans la fenêtre de la liste (elle défile : le dossier tout juste créé se classe à sa place alphabétique, peut-être hors de vue).
  function revealRow(key) {
    const row = list.querySelector('[data-key="' + CSS.escape(key) + '"]');
    if (row) row.scrollIntoView({ block: 'nearest' });
  }

  // Ouvre un dossier de la liste, du volet ou du fil d'Ariane : la recherche s'efface (on a choisi où aller), les dossiers parents se déplient dans le volet.
  function openFolder(path) {
    clearSearch();
    clearChoice(true);
    place = { view: 'folder', path: path || '' };
    sel = null;
    activeKey = null;
    for (let p = parentOf(path); p; p = parentOf(p)) treeFolded.delete(p);
    render();
    list.scrollTop = 0;
  }
  function goPinned() {
    clearSearch();
    clearChoice(true);
    place = { view: 'pinned', path: '' };
    sel = null;
    activeKey = null;
    render();
    list.scrollTop = 0;
  }
  function clearSearch() {
    searchTerm = '';
    if (searchInput) searchInput.value = '';
  }

  // « Nouveau dossier » : demande le nom du seul nouveau segment (le préfixe du parent est géré ici), puis écrit le dossier vide (TemplateArrangement.createFolder : sa ligne d'état, un pas à
  // défaire). Un dossier que la liste montre déjà n'est pas réécrit. Le dossier reste là, vide, jusqu'à ce que la personne le remplisse ou le supprime ; il devient la cible de « Ranger ici ».
  // Le dossier est créé dans celui qui est ouvert (la racine pour « Épinglés » et pour une recherche) ; on ouvre son parent pour qu'on le voie.
  async function addFolder(parentPath) {
    const prompt = { title: I18n.t('dialog.newFolder.title'), label: I18n.t('organize.modal.newFolderPrompt'), confirmLabel: I18n.t('common.create') };
    if (parentPath) prompt.message = I18n.t('organize.modal.newFolderIn', { folder: parentPath });
    const value = await Dialogs.prompt(prompt);
    if (value === null) return;
    const path = TemplatePreferences.normalizeFolderPath(parentPath ? parentPath + '/' + value : value);
    if (!path) return;
    try {
      await TemplateArrangement.createFolder(path);
    } catch (e) {
      console.error('[template-organize-modal] échec de la création du dossier', e);
      return;
    }
    const node = TemplateOrganizer.findFolder(fullTree(), path);
    placeTarget = node && !node.enfants.length ? path : null;
    clearSearch();
    place = { view: 'folder', path: parentOf(path) };
    for (let p = parentOf(path); p; p = parentOf(p)) treeFolded.delete(p);
    sel = 'f:' + path;
    activeKey = sel;
    redraw();
    revealRow(sel);
  }
  const folderToCreateIn = () => (place.view === 'folder' && !isSearching() ? place.path : '');

  // « Supprimer » sur un dossier vide : sa ligne d'état est retirée (un pas à défaire). Si Grist refuse, le dossier reste et la liste est redessinée telle qu'elle est.
  async function removeFolder(path) {
    try {
      await TemplateArrangement.deleteFolder(path);
    } catch (e) {
      console.error('[template-organize-modal] échec de la suppression du dossier', e);
    }
    redraw();
  }

  // `ids` : un numéro ou une liste (le choix tout entier glissé sur un dossier : UN pas d'Annuler).
  async function dropOnFolder(ids, path) {
    const todo = [].concat(ids).filter((id) => (TemplatePreferences.getFolder(id) || '') !== (path || '')); // déjà là : rien à écrire, rien à défaire
    if (!todo.length) return;
    try {
      if (todo.length > 1) { await TemplateArrangement.moveMany(todo, path); clearChoice(true); } else await TemplateArrangement.moveTo(todo[0], path);
      redraw();
    } catch (e) {
      console.error('[template-organize-modal] échec du glisser-déposer', e);
    }
  }

  async function moveTemplate(id, currentFolder) {
    const folders = TemplatePreferences.listFolders();
    const hint = folders.length
      ? I18n.t('organize.modal.moveHint', { folders: folders.join(', ') })
      : I18n.t('organize.modal.moveHintEmpty');
    const value = await Dialogs.prompt({ title: I18n.t('dialog.moveFolder.title'), message: hint, value: currentFolder || '', confirmLabel: I18n.t('common.move') });
    if (value === null) return;  // Annulé : rien à écrire (une chaîne vide, elle, vide le dossier).
    try {
      await TemplateArrangement.moveTo(id, value);
      redraw();
    } catch (e) {
      console.error('[template-organize-modal] échec du déplacement', e);
    }
  }

  async function togglePin(id, pinned) {
    try {
      // setPinned() ne lève pas pour une identification indisponible (repli anonyme, js/template-preferences.js).
      await TemplateArrangement.pin(id, !pinned);
      redraw();
    } catch (e) {
      console.error('[template-organize-modal] échec épinglage', e);
    }
  }

  // Bascule « déplié / replié » d'un dossier. Le nouvel état est lu au clic (deux clics rapides doivent revenir à l'état de départ) et
  // l'interface suit tout de suite ; si Grist refuse l'écriture, retour au dernier état confirmé et redessin.
  async function toggleFolderDefault(path) {
    const pending = TemplateArrangement.foldByDefault(path, !TemplatePreferences.isFolderCollapsed(path));
    redraw();
    try {
      await pending;
    } catch (e) {
      console.error('[template-organize-modal] échec de l’état du dossier', e);
      redraw();
    }
  }

  // ---------------------------------------------------------------- les briques d'une ligne
  // Un geste d'une ligne (carré de 24 px, icône seule) : son nom est dans l'info-bulle et l'étiquette ; `focusKey` le retrouve après le redessin.
  function actionButton(className, iconName, label, focusKey, onClick) {
    const btn = button('rb ' + className);
    btn.appendChild(ExplorerIcons.icon(iconName));
    btn.setAttribute('aria-label', label);
    btn.title = label;
    btn.dataset.focusKey = focusKey;
    btn.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
    return btn;
  }

  // Interrupteur d'une ligne dossier. Deux tracés distincts (déplié : le contenu sous l'en-tête ; replié : l'en-tête seul et
  // trois points), ni la punaise, ni l'étoile, ni un chevron (une icône = une fonction). L'info-bulle dit l'état courant et ce que fait le clic.
  function makeFolderDefaultButton(collapsed, focusKey, onToggle) {
    const btn = button('rb tom-folder-default-btn');
    btn.dataset.focusKey = focusKey; // cf. render() : le bouton retrouve le focus après le redessin
    btn.classList.toggle('is-collapsed', collapsed);
    btn.setAttribute('aria-pressed', String(collapsed));
    btn.setAttribute('aria-label', I18n.t('organize.modal.folderDefault.aria'));
    btn.title = I18n.t(collapsed ? 'organize.modal.folderDefault.collapsedTip' : 'organize.modal.folderDefault.expandedTip');
    btn.addEventListener('click', (e) => { e.stopPropagation(); onToggle(); });
    return btn;
  }

  // Cible de glisser-déposer pour le dossier `path` ('' : la racine) : preventDefault() sur dragover est obligatoire (règle HTML5 DnD), sinon 'drop' ne se déclenche
  // jamais.
  function acceptDrops(target, path) {
    target.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; target.classList.add('tom-drop-target'); });
    target.addEventListener('dragleave', () => target.classList.remove('tom-drop-target'));
    target.addEventListener('drop', (e) => {
      e.preventDefault();
      target.classList.remove('tom-drop-target');
      const raw = e.dataTransfer.getData('text/plain');
      if (raw) dropOnFolder(raw.split(',').filter(Boolean), path);
    });
  }

  // Glisser-déposer : seuls les documents sont draggable (un dossier n'a pas d'identité propre à déplacer). dragend se déclenche toujours (drop
  // réussi, annulé ou hors cible) : sans lui une ligne resterait « figée » en cours de glissement.
  function makeDraggable(row, entry) {
    row.draggable = true;
    row.addEventListener('dragstart', (e) => {
      // Une ligne du choix emporte tout le choix ; une ligne qui n'y est pas part seule.
      e.dataTransfer.setData('text/plain', chosen.has(entry.id) && chosen.size > 1 ? Array.from(chosen).join(',') : String(entry.id));
      e.dataTransfer.effectAllowed = 'move';
      row.classList.add('tom-dragging');
    });
    row.addEventListener('dragend', () => {
      row.classList.remove('tom-dragging');
      modal.querySelectorAll('.tom-drop-target').forEach((node) => node.classList.remove('tom-drop-target'));
    });
  }

  // Les gestes d'une ligne de document : l'étoile du document par défaut (commune à toutes les personnes du document : la barre du bas le dit), l'épingle, « Déplacer vers… ». L'étoile est
  // posée par la même brique que celle de la liste déroulante ; la liste de cette fenêtre se redessine une fois le ★ écrit (celle de la barre le fait seule). Rend { note, actions } : le mot
  // « au démarrage » d'un document par défaut va à côté du nom, les boutons dans la colonne des gestes.
  function modelActions(entry) {
    const marks = TemplateTreeSelect.defaultMarks({ id: entry.id, typeModele: entry.typeModele }, { afterToggle: redraw });
    const star = marks[marks.length - 1];
    star.classList.add('rb');
    const note = marks.length > 1 ? marks[0] : null;
    const pinned = TemplatePreferences.isPinned(entry.id);
    const pinBtn = TemplateTreeSelect.pinButton(pinned);
    pinBtn.classList.add('rb');
    pinBtn.dataset.focusKey = 'pin:' + entry.id;
    pinBtn.addEventListener('click', (e) => { e.stopPropagation(); togglePin(entry.id, pinned); });
    const moveBtn = actionButton('tom-move-btn', 'move', I18n.t('organize.modal.moveButton'), 'move:' + entry.id, () => moveTemplate(entry.id, TemplatePreferences.getFolder(entry.id) || ''));
    return { note, actions: [star, pinBtn, moveBtn] };
  }

  // Les gestes d'une ligne dossier : replié par défaut dans la liste déroulante, nouveau sous-dossier, et « Supprimer » quand il est vide (sa ligne d'état est la seule chose qui le fait exister).
  function folderActions(entry) {
    const actions = [makeFolderDefaultButton(TemplatePreferences.isFolderCollapsed(entry.chemin), 'folder-default:' + entry.chemin, () => toggleFolderDefault(entry.chemin))];
    actions.push(actionButton('tom-add-subfolder-btn', 'folder-plus', I18n.t('organize.modal.newSubfolderAria'), 'folder-add:' + entry.chemin, () => addFolder(entry.chemin)));
    if (entry.empty) {
      const deleteBtn = actionButton('tom-folder-delete-btn', 'trash', I18n.t('organize.modal.deleteFolder'), 'folder-delete:' + entry.chemin, () => removeFolder(entry.chemin));
      deleteBtn.setAttribute('aria-label', I18n.t('organize.modal.deleteFolderAria', { folder: entry.chemin }));
      actions.push(deleteBtn);
    }
    return actions;
  }

  // Repli sans souris ni tactile tant qu'un dossier tout juste créé est vide (le glisser-déposer n'a pas d'équivalent clavier) : un bouton sur chaque
  // document de la liste.
  function placeHereButton(entry) {
    const target = placeTarget;
    const placeBtn = button('tom-place-here-btn', I18n.t('organize.modal.placeHereButton'));
    placeBtn.dataset.focusKey = 'place:' + entry.id;
    placeBtn.addEventListener('click', (e) => { e.stopPropagation(); dropOnFolder(entry.id, target); });
    return placeBtn;
  }

  // La ligne (ou la vignette) est choisie : sa couleur de sélection, et la barre du bas en dit plus. Rien n'est redessiné (un double clic ne doit pas perdre sa cible).
  const isPicked = (key) => key === sel || (key.startsWith('m:') && chosen.has(Number(key.slice(2))));
  function paintSelection() {
    list.querySelectorAll('[data-key]').forEach((node) => {
      node.setAttribute('aria-selected', String(isPicked(node.dataset.key)));
      node.classList.toggle('tom-chosen', node.dataset.key.startsWith('m:') && chosen.has(Number(node.dataset.key.slice(2))));
    });
  }
  function setSel(key) {
    sel = key;
    activeKey = key;
    paintSelection();
    applyRoving();
    renderInfo();
  }

  // ---- Le choix de plusieurs documents
  // Vide le choix ; `quiet` : sans rien redessiner (l'appelant le fait).
  function clearChoice(quiet) {
    if (!chosen.size && !chosenAt) return;
    chosen = new Set();
    chosenAt = '';
    if (quiet) return;
    paintSelection();
    renderInfo();
  }
  // `how` : 'toggle' (Ctrl+clic : le document entre ou sort du choix, la ligne déjà choisie en fait partie), 'range' (Maj+clic : le choix devient de la dernière ligne atteinte à celle-ci, dans l'ordre de la liste)
  // ou 'rangeadd' (Ctrl+Maj+clic : cette plage s'ajoute à ce qui était choisi, comme dans l'explorateur de GFS).
  function chooseEntry(entry, how) {
    if (entry.type !== 'model') { clearChoice(true); setSel(entry.key); return; }
    const models = ctx.entries.filter((e) => e.type === 'model');
    const anchor = chosenAt || (sel && sel.startsWith('m:') ? sel : '');
    if (Dom.isRange(how)) {
      const from = models.findIndex((e) => e.key === anchor);
      const at = models.findIndex((e) => e.key === entry.key);
      if (from >= 0 && at >= 0) {
        const span = models.slice(Math.min(from, at), Math.max(from, at) + 1).map((e) => e.id);
        // Ajoutée : le choix d'avant (les lignes choisies, ou la seule ligne choisie) reste, la plage vient en plus ; la liste les range dans son ordre.
        const kept = how !== 'rangeadd' ? new Set() : (chosen.size ? new Set(chosen) : new Set(sel && sel.startsWith('m:') ? [Number(sel.slice(2))] : []));
        for (const id of span) kept.add(id);
        chosen = new Set(models.filter((e) => kept.has(e.id)).map((e) => e.id));
        chosenAt = anchor;
        if (chosen.size < 2) { chosen = new Set(); chosenAt = ''; }
        setSel(entry.key);
        return;
      }
    }
    const next = new Set(chosen);
    if (!next.size && sel && sel.startsWith('m:')) next.add(Number(sel.slice(2)));
    if (next.has(entry.id)) next.delete(entry.id); else next.add(entry.id);
    chosen = next.size > 1 ? next : new Set();
    chosenAt = entry.key;
    // Un seul document : c'est la ligne choisie, comme au clic simple.
    setSel(next.size === 1 ? 'm:' + Array.from(next)[0] : entry.key);
  }
  async function pinChosen() {
    const ids = Array.from(chosen);
    const unpin = ids.every((id) => TemplatePreferences.isPinned(id));
    try {
      await TemplateArrangement.pinMany(ids, !unpin);
    } catch (e) {
      console.error('[template-organize-modal] échec de l’épinglage du choix', e);
    }
    clearChoice(true);
    redraw();
  }
  async function moveChosen() {
    const ids = Array.from(chosen);
    const folders = TemplatePreferences.listFolders();
    const hint = folders.length
      ? I18n.t('organize.modal.moveHint', { folders: folders.join(', ') })
      : I18n.t('organize.modal.moveHintEmpty');
    const shared = new Set(ids.map((id) => TemplatePreferences.getFolder(id) || ''));
    const value = await Dialogs.prompt({ title: I18n.t('dialog.moveFolder.title'), message: hint, value: shared.size === 1 ? Array.from(shared)[0] : '', confirmLabel: I18n.t('common.move') });
    if (value === null) return;  // Annulé : rien à écrire (une chaîne vide, elle, vide le dossier).
    try {
      await TemplateArrangement.moveMany(ids, value);
    } catch (e) {
      console.error('[template-organize-modal] échec du déplacement du choix', e);
    }
    clearChoice(true);
    redraw();
  }
  // La rangée du choix : prend la place de la barre du bas tant que deux documents au moins sont choisis.
  function choiceBar() {
    const ids = Array.from(chosen);
    const allPinned = ids.every((id) => TemplatePreferences.isPinned(id));
    const row = el('div', 'tom-choice-bar');
    const count = el('span', 'tom-choice-count', I18n.t('organize.modal.choice.count', { n: ids.length }));
    count.setAttribute('role', 'status');
    const pin = button('tom-choice-btn', I18n.t(allPinned ? 'organize.modal.choice.unpin' : 'organize.modal.choice.pin'));
    pin.dataset.unpin = allPinned ? 'true' : 'false';
    pin.addEventListener('click', () => { pinChosen(); });
    const move = button('tom-choice-btn', I18n.t('organize.modal.moveButton'));
    move.addEventListener('click', () => { moveChosen(); });
    const clear = button('tom-choice-clear', '×');
    clear.title = I18n.t('organize.modal.choice.clear');
    clear.setAttribute('aria-label', I18n.t('organize.modal.choice.clear'));
    clear.addEventListener('click', () => { clearChoice(); const row0 = list.querySelector('[data-key][aria-selected="true"]') || list.querySelector('[data-key]'); if (row0) row0.focus(); });
    row.append(count, pin, move, clear);
    return row;
  }

  function decorate(node, entry) {
    node.dataset.key = entry.key;
    node.dataset.focusKey = 'row:' + entry.key;
    node.setAttribute('aria-selected', String(isPicked(entry.key)));
    node.classList.toggle('tom-chosen', entry.type === 'model' && chosen.has(entry.id));
    if (entry.type === 'folder') node.dataset.folderPath = entry.chemin;
    else {
      node.dataset.templateId = String(entry.id);
      if (entry.fam) node.dataset.fam = entry.fam;
      if (entry.reason) { node.classList.add('lk'); node.setAttribute('aria-disabled', 'true'); node.title = entry.reason; }
    }
    // Ctrl+clic et Maj+clic (sur la ligne, pas sur ses boutons) choisissent plusieurs documents ; un clic simple vide le choix et choisit la ligne.
    node.addEventListener('click', (e) => {
      const how = entry.type === 'model' ? Dom.choiceGesture(e) : null;
      if (how && !e.target.closest('button, input, a')) { chooseEntry(entry, how); return; }
      if (!e.target.closest('button')) clearChoice(true);
      setSel(entry.key);
    });
    if (entry.type === 'folder') {
      node.addEventListener('dblclick', () => openFolder(entry.chemin));
      acceptDrops(node, entry.chemin);
    } else {
      makeDraggable(node, entry);
    }
  }

  function entryIcon(entry) {
    return entry.type === 'folder' ? ExplorerIcons.icon('folder', 'fld') : ExplorerIcons.kindIcon(entry.iconKind);
  }

  // ---------------------------------------------------------------- le dessin : liste
  function makeRow(entry) {
    const row = el('div', 'ls-row' + (entry.type === 'folder' ? ' folder' : ''));
    row.setAttribute('role', 'row');
    decorate(row, entry);

    const nm = el('div', 'nm');
    nm.setAttribute('role', 'gridcell');
    nm.append(entryIcon(entry), el('span', 't', entry.nom));
    const ty = el('div', 'ty');
    ty.setAttribute('role', 'gridcell');
    ty.appendChild(el('span', 'pill', entry.kindLabel));
    const md = el('div', 'md', entry.type === 'model' ? shortDate(entry.modRaw) : '');
    md.setAttribute('role', 'gridcell');
    const acts = el('div', 'acts');
    acts.setAttribute('role', 'gridcell');

    if (entry.type === 'folder') {
      if (entry.chemin === placeTarget) nm.appendChild(el('span', 'tom-place-hint', I18n.t('organize.modal.newFolderHint')));
      acts.append(...folderActions(entry));
    } else {
      const { note, actions } = modelActions(entry);
      if (note) nm.appendChild(note);
      // « Épinglés » et une recherche montrent des documents de dossiers différents : le dossier de chacun est dit à côté du nom.
      if (entry.dossier && (place.view === 'pinned' || isSearching())) nm.appendChild(el('span', 'hint', entry.dossier));
      if (entry.reason) nm.append(ExplorerIcons.icon('lock', 'lk-ic'), el('span', 'why', entry.reason));
      if (placeTarget) nm.appendChild(placeHereButton(entry));
      acts.append(...actions);
    }
    row.append(nm, ty, md, acts);
    return row;
  }

  const SORT_COLUMNS = [['nom', 'organize.modal.col.name'], ['type', 'organize.modal.col.type'], ['mod', 'organize.modal.col.modified']];
  function makeHead() {
    const head = el('div', 'ls-head');
    head.setAttribute('role', 'row');
    SORT_COLUMNS.forEach(([key, labelKey]) => {
      const btn = button('hd', I18n.t(labelKey));
      btn.dataset.sort = key;
      btn.dataset.focusKey = 'sort:' + key;
      btn.setAttribute('role', 'columnheader');
      if (sort.key === key) btn.setAttribute('aria-sort', sort.dir > 0 ? 'ascending' : 'descending');
      btn.addEventListener('click', () => {
        if (sort.key === key) sort = { key, dir: -sort.dir };
        else sort = { key, dir: key === 'mod' ? -1 : 1 }; // les dates : le plus récent d'abord
        render();
      });
      head.appendChild(btn);
    });
    head.appendChild(el('span'));
    return head;
  }

  // ---------------------------------------------------------------- le dessin : vignettes
  function makeTile(entry) {
    const tile = el('div', 'th' + (entry.type === 'folder' ? ' folder' : ''));
    tile.setAttribute('role', 'option');
    decorate(tile, entry);
    const pv = el('div', 'th-pv');
    pv.appendChild(entryIcon(entry));
    const kindLine = el('div', 'tt');
    kindLine.append(entry.type === 'folder' ? ExplorerIcons.icon('folder') : ExplorerIcons.kindIcon(entry.iconKind), el('span', null, entry.kindLabel));
    const acts = el('div', 'acts');
    tile.append(pv, el('div', 'tn', entry.nom), kindLine);
    if (entry.type === 'folder') {
      acts.append(...folderActions(entry));
      tile.appendChild(el('div', 'tw', entry.chemin === placeTarget ? I18n.t('organize.modal.newFolderHint') : (entry.empty ? I18n.t('organize.modal.info.emptyFolder') : countText(entry.count))));
    } else {
      const { note, actions } = modelActions(entry);
      acts.append(...actions);
      const detail = entry.reason || (note ? note.textContent : shortDate(entry.modRaw));
      if (detail) tile.appendChild(el('div', 'tw', detail));
      if (placeTarget) tile.appendChild(placeHereButton(entry));
    }
    tile.appendChild(acts);
    return tile;
  }

  // La liste sans rien à montrer : une recherche qui ne trouve rien et une liste sans document offrent le geste qui répond ; un dossier vide et « Épinglés »
  // sans épingle gardent leur phrase, qui dit le geste (glisser, épingler).
  function emptyPlace() {
    if (!isSearching() && (place.view === 'pinned' || place.path)) {
      return el('div', 'tom-empty-state', I18n.t(place.view === 'pinned' ? 'organize.modal.noPinned' : 'organize.modal.emptyFolder'));
    }
    const newDocument = document.getElementById('v2-btn-new-document');
    const state = isSearching()
      ? { title: 'templateTree.noMatchTitle', text: 'organize.modal.noMatch', action: 'templateTree.clearSearch', icon: 'search', run: () => { searchInput.value = ''; searchInput.dispatchEvent(new Event('input', { bubbles: true })); searchInput.focus(); } }
      : { title: 'templateTree.empty', text: 'templateTree.emptyText', action: Shortcuts.usable(newDocument) ? 'toolbar.newDocument' : null, icon: 'doc', run: () => { close(); newDocument.click(); } };
    return Dom.emptyState({
      className: 'tom-empty-state', icon: ExplorerIcons.icon(state.icon), title: I18n.t(state.title), text: I18n.t(state.text),
      actionLabel: state.action ? I18n.t(state.action) : null, onAction: state.run,
    });
  }

  function renderList() {
    list.textContent = '';
    list.setAttribute('role', display === 'list' ? 'grid' : 'listbox');
    list.setAttribute('aria-label', I18n.t('organize.modal.listAria'));
    list.setAttribute('aria-multiselectable', 'true');
    if (!ctx.entries.length) {
      list.setAttribute('role', 'group');          // ni liste à choisir ni grille : un message et son bouton
      list.removeAttribute('aria-multiselectable');
      list.appendChild(emptyPlace());
      return;
    }
    if (display === 'list') {
      list.appendChild(makeHead());
      ctx.entries.forEach((entry) => list.appendChild(makeRow(entry)));
    } else {
      const grid = el('div', 'th-grid');
      ctx.entries.forEach((entry) => grid.appendChild(makeTile(entry)));
      list.appendChild(grid);
    }
  }

  // ---------------------------------------------------------------- le dessin : fil d'Ariane et volet des dossiers
  function crumbButton(label, path, iconName) {
    const btn = button('', null);
    if (iconName) btn.appendChild(ExplorerIcons.icon(iconName));
    btn.appendChild(document.createTextNode(label));
    btn.dataset.focusKey = 'crumb:' + path;
    btn.addEventListener('click', () => openFolder(path));
    acceptDrops(btn, path);
    return btn;
  }
  function renderCrumbs() {
    crumbs.textContent = '';
    const root = I18n.t('templateTree.allSection');
    const here = (label, iconName) => { const node = el('span', 'here'); node.appendChild(ExplorerIcons.icon(iconName)); node.appendChild(document.createTextNode(label)); node.setAttribute('aria-current', 'location'); return node; };
    const sep = () => { const s = el('span', 'sp'); s.appendChild(ExplorerIcons.icon('chev-right')); return s; };
    if (isSearching()) { crumbs.append(crumbButton(root, ''), sep(), here(I18n.t('organize.modal.results'), 'search')); return; }
    if (place.view === 'pinned') { crumbs.appendChild(here(I18n.t('templateTree.pinnedSection'), 'pin')); return; }
    const parts = TemplateOrganizer.crumbParts(place.path);
    if (!parts.length) { crumbs.appendChild(here(root, 'list')); return; }
    crumbs.appendChild(crumbButton(root, ''));
    parts.forEach((part, i) => {
      crumbs.appendChild(sep());
      crumbs.appendChild(i === parts.length - 1 ? here(part.nom, 'folder') : crumbButton(part.nom, part.chemin));
    });
  }

  function treeRow({ focusKey, icon, label, count, depth, current, onClick, dropPath, folded, hasChildren, path, extraClass, view }) {
    const row = button('tr-row' + (extraClass ? ' ' + extraClass : ''));
    row.setAttribute('role', 'treeitem');
    row.style.setProperty('--d', String(depth || 0));
    row.dataset.focusKey = focusKey;
    if (path != null) row.dataset.path = path;
    if (view) row.dataset.view = view;
    if (current) { row.setAttribute('aria-current', 'true'); row.setAttribute('aria-selected', 'true'); } else row.setAttribute('aria-selected', 'false');
    if (hasChildren) row.setAttribute('aria-expanded', String(!folded));
    // Les deux entrées du haut (« Épinglés », « Tous les documents ») n'ont pas de dossiers en dessous d'elles dans le volet : pas de place pour un chevron, le libellé garde la sienne.
    const parts = [ExplorerIcons.icon(icon, icon === 'folder' ? 'fld' : ''), el('span', 'lbl', label), el('span', 'cnt', String(count))];
    if (icon === 'folder') {
      const slot = el('span', 'car-slot');
      if (hasChildren) slot.appendChild(ExplorerIcons.icon('chev-right', folded ? '' : 'open'));
      parts.unshift(slot);
    }
    row.append(...parts);
    row.addEventListener('click', (e) => {
      if (hasChildren && e.target.closest('.car-slot')) { toggleTreeFold(path); return; }
      onClick();
    });
    if (dropPath != null) acceptDrops(row, dropPath);
    return row;
  }
  function toggleTreeFold(path) {
    if (treeFolded.has(path)) treeFolded.delete(path); else treeFolded.add(path);
    render();
  }
  function renderTree() {
    tree.textContent = '';
    const searching = isSearching();
    const atFolder = (path) => !searching && place.view === 'folder' && place.path === path;
    const pin = el('div', 'tr-pin');
    pin.append(
      treeRow({ focusKey: 'tree:pinned', icon: 'pin', label: I18n.t('templateTree.pinnedSection'), count: ctx.pinned.length, current: !searching && place.view === 'pinned', onClick: goPinned, view: 'pinned' }),
      treeRow({ focusKey: 'tree:', icon: 'list', label: I18n.t('templateTree.allSection'), count: TemplateOrganizer.countModels(ctx.tree), current: atFolder(''), onClick: () => openFolder(''), dropPath: '', path: '' })
    );
    tree.append(pin, el('hr', 'tr-sep'));
    const add = (nodes, depth) => nodes.forEach((node) => {
      if (node.type !== 'dossier') return;
      const hasChildren = node.enfants.some((child) => child.type === 'dossier');
      const folded = hasChildren && treeFolded.has(node.chemin);
      tree.appendChild(treeRow({ focusKey: 'tree:' + node.chemin, icon: 'folder', label: node.nom, count: TemplateOrganizer.countModels(node.enfants), depth, current: atFolder(node.chemin), onClick: () => openFolder(node.chemin), dropPath: node.chemin, folded, hasChildren, path: node.chemin, extraClass: 'tr-folder' }));
      if (!folded) add(node.enfants, depth + 1);
    });
    add(ctx.tree, 0);
  }

  // ---------------------------------------------------------------- le dessin : barre d'information
  function renderInfo() {
    info.textContent = '';
    if (chosen.size > 1) { info.appendChild(choiceBar()); return; }
    const entry = sel ? ctx.byKey.get(sel) : null;
    const box = el('div', 'inf');
    if (entry && entry.fam) box.dataset.fam = entry.fam;
    const l1 = el('div', 'l1');
    if (entry) {
      l1.append(entryIcon(entry), el('b', null, entry.nom));
      const details = entry.type === 'folder'
        ? [entry.kindLabel, entry.empty ? I18n.t('organize.modal.info.emptyFolder') : countText(entry.count)]
        : [entry.kindLabel, entry.modRaw != null && longDate(entry.modRaw) ? I18n.t('organize.modal.info.modified', { date: longDate(entry.modRaw) }) : '', entry.dossier ? I18n.t('organize.modal.info.in', { folder: entry.dossier }) : ''];
      l1.appendChild(el('span', 'mu', details.filter(Boolean).join(' · ')));
    } else {
      // Dans un dossier : tous les documents qu'il contient, ceux de ses sous-dossiers compris (le nombre du volet) ; « Épinglés » et une recherche : les lignes montrées.
      const total = place.view === 'folder' && !isSearching() ? TemplateOrganizer.countModels(TemplateOrganizer.childrenOf(ctx.tree, place.path)) : ctx.entries.length;
      l1.append(ExplorerIcons.icon('info'), el('span', 'mu', isSearching() ? I18n.t('organize.modal.resultsCount', { n: total }) : countText(total)));
    }
    const legend = I18n.t('organize.modal.defaultLegend');
    const l2 = el('div', 'l2');
    const star = el('span', 'tts-star-glyph');
    star.setAttribute('aria-hidden', 'true');
    const text = el('span', 'lt', legend);
    text.title = legend;
    l2.append(star, text);
    box.append(l1, l2);
    info.appendChild(box);
  }

  // ---------------------------------------------------------------- le dessin : l'ensemble
  // Un seul arrêt de Tab par zone : la ligne de la liste qui tient le focus (avec ses boutons) et la ligne du volet où l'on est ; les flèches font le reste.
  function applyRoving() {
    const rows = Array.from(list.querySelectorAll('[data-key]'));
    const active = rows.find((row) => row.dataset.key === activeKey) || rows.find((row) => row.dataset.key === sel) || rows[0];
    rows.forEach((row) => {
      const on = row === active;
      row.tabIndex = on ? 0 : -1;
      row.querySelectorAll('button').forEach((btn) => { btn.tabIndex = on ? 0 : -1; });
    });
    const treeRows = Array.from(tree.querySelectorAll('.tr-row'));
    const current = treeRows.find((row) => row.getAttribute('aria-current') === 'true') || treeRows[0];
    treeRows.forEach((row) => { row.tabIndex = row === current ? 0 : -1; });
  }

  // Redessine la fenêtre en gardant le focus et le défilement. Vider une zone détruit le bouton cliqué : le focus retomberait sur <body> et le
  // clavier repartirait du début de la fenêtre. Le bouton est retrouvé par data-focus-key ; à défaut (il a disparu avec le redessin, ex. « Ranger ici
  // »), le focus va à la première ligne de la liste, ou à la liste (tabindex -1, hors piège de Tab).
  function render() {
    if (!modal || !list) return;
    const active = document.activeElement;
    const focusInside = !!(active && (list.contains(active) || tree.contains(active) || crumbs.contains(active)));
    const focusKey = focusInside ? (active.dataset.focusKey || null) : null;
    const listScroll = list.scrollTop, treeScroll = tree.scrollTop;
    computeContext();
    renderCrumbs();
    renderTree();
    renderList();
    renderInfo();
    applyRoving();
    list.scrollTop = listScroll;
    tree.scrollTop = treeScroll;
    listBtn.classList.toggle('on', display === 'list');
    listBtn.setAttribute('aria-pressed', String(display === 'list'));
    tilesBtn.classList.toggle('on', display === 'tiles');
    tilesBtn.setAttribute('aria-pressed', String(display === 'tiles'));
    if (!focusInside) return;
    const again = focusKey && modal.querySelector('[data-focus-key="' + CSS.escape(focusKey) + '"]');
    (again || list.querySelector('[data-key]') || list).focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------- le clavier
  // La liste : flèches de ligne en ligne (de vignette en vignette), Début et Fin, Entrée ouvre un dossier, Retour arrière remonte d'un niveau. Choisir au clavier = choisir à la souris.
  function onListKey(e) {
    const target = e.target;
    const row = target.closest && target.closest('[data-key]');
    if (!row || (target !== row && e.key !== 'Backspace')) return; // les touches d'un bouton de la ligne restent au bouton
    const rows = Array.from(list.querySelectorAll('[data-key]'));
    const i = rows.indexOf(row);
    let next = -1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const step = e.key === 'ArrowDown' ? 1 : -1;
      if (display === 'tiles') {
        const columns = rows.filter((r) => r.offsetTop === rows[0].offsetTop).length || 1;
        next = i + step * columns;
        if (next < 0 || next >= rows.length) next = -1;
      } else next = Math.max(0, Math.min(rows.length - 1, i + step));
    } else if (display === 'tiles' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      next = Math.max(0, Math.min(rows.length - 1, i + (e.key === 'ArrowRight' ? 1 : -1)));
    } else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = rows.length - 1;
    else if (e.key === 'Enter' && row.classList.contains('folder')) { e.preventDefault(); openFolder(row.dataset.folderPath); return; }
    else if (e.key === ' ' && target === row) {
      e.preventDefault();
      // Ctrl+Espace ajoute ou retire la ligne du choix, Maj+Espace choisit jusqu'à elle ; Espace seul la choisit comme un clic.
      const how = Dom.choiceGesture(e);
      const entry = ctx.byKey.get(row.dataset.key);
      if (how && entry) chooseEntry(entry, how); else { clearChoice(true); setSel(row.dataset.key); }
      return;
    }
    else if ((e.key === 'a' || e.key === 'A') && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && target === row) {
      // Ctrl+A : tous les documents que la liste montre.
      e.preventDefault();
      const models = ctx.entries.filter((entry) => entry.type === 'model');
      if (models.length < 2) return;
      chosen = new Set(models.map((entry) => entry.id));
      chosenAt = models[0].key;
      setSel(row.dataset.key);
      return;
    }
    else if (e.key === 'Backspace' && place.view === 'folder' && place.path && !isSearching() && !(target instanceof HTMLInputElement)) { e.preventDefault(); openFolder(parentOf(place.path)); return; }
    else return;
    e.preventDefault();
    if (next < 0 || !rows[next]) return;
    const nextEntry = ctx.byKey.get(rows[next].dataset.key);
    // Maj + flèche prolonge le choix d'une ligne ; une flèche seule le vide et se déplace.
    if (e.shiftKey && nextEntry && nextEntry.type === 'model' && (sel && sel.startsWith('m:'))) chooseEntry(nextEntry, 'range');
    else { clearChoice(true); setSel(rows[next].dataset.key); }
    rows[next].focus();
    rows[next].scrollIntoView({ block: 'nearest' });
  }

  // Le volet : flèches haut et bas d'une ligne à l'autre, droite déplie, gauche replie (ou remonte au dossier parent).
  function onTreeKey(e) {
    const row = e.target.closest && e.target.closest('.tr-row');
    if (!row) return;
    const rows = Array.from(tree.querySelectorAll('.tr-row'));
    const i = rows.indexOf(row);
    const path = row.dataset.path;
    const focusAt = (n) => { if (rows[n]) { rows[n].focus(); rows[n].scrollIntoView({ block: 'nearest' }); } };
    if (e.key === 'ArrowDown') { e.preventDefault(); focusAt(Math.min(rows.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); focusAt(Math.max(0, i - 1)); }
    else if (e.key === 'Home') { e.preventDefault(); focusAt(0); }
    else if (e.key === 'End') { e.preventDefault(); focusAt(rows.length - 1); }
    else if (e.key === 'ArrowRight' && row.getAttribute('aria-expanded') === 'false') { e.preventDefault(); toggleTreeFold(path); }
    else if (e.key === 'ArrowRight' && row.getAttribute('aria-expanded') === 'true') { e.preventDefault(); focusAt(i + 1); }
    else if (e.key === 'ArrowLeft' && row.getAttribute('aria-expanded') === 'true') { e.preventDefault(); toggleTreeFold(path); }
    else if (e.key === 'ArrowLeft' && path) { e.preventDefault(); focusAt(rows.findIndex((r) => r.dataset.path === parentOf(path))); }
  }

  function setDisplay(next) {
    if (display === next) return;
    display = next;
    render();
  }

  function open() {
    if (!modal) return;
    modal.style.display = 'flex';
    clearSearch();
    placeTarget = null;
    place = { view: 'folder', path: '' };
    sel = null;
    activeKey = null;
    clearChoice(true);
    render();
    list.scrollTop = 0;
    // GFS range aussi dans la table du rangement : la liste s'ouvre sur ce qu'on sait, puis se redessine seulement si la relecture a trouvé du neuf.
    TemplateArrangement.reread();
    if (searchInput) searchInput.focus();
  }

  function close() {
    if (modal) modal.style.display = 'none';
    clearChoice(true);
    // Le dossier vide créé reste (sa ligne est écrite) ; seul le bouton « Ranger ici » qui le visait s'efface.
    placeTarget = null;
  }

  // Le rangement vient de changer sans passer par la fenêtre (Ctrl + Z, Ctrl + Y : js/template-arrangement.js) : la fenêtre se redessine si elle est ouverte.
  function refresh() {
    if (modal && modal.style.display !== 'none') render();
  }

  // Branché une seule fois à l'init (js/main.js), comme MacroEditor.wire(). ModalBase.adopt (js/main.js:wirePageModals) gère Échap, le piège de focus
  // et sa restauration.
  function wire() {
    modal = document.getElementById('template-organize-modal');
    searchInput = document.getElementById('template-organize-search');
    list = document.getElementById('template-organize-list');
    tree = document.getElementById('template-organize-tree');
    crumbs = document.getElementById('template-organize-crumbs');
    info = document.getElementById('template-organize-info');
    newFolderBtn = document.getElementById('template-organize-new-folder');
    listBtn = document.getElementById('template-organize-display-list');
    tilesBtn = document.getElementById('template-organize-display-tiles');
    const closeBtn = document.getElementById('template-organize-close');
    if (!modal || !searchInput || !list || !tree || !crumbs || !info || !newFolderBtn || !listBtn || !tilesBtn || !closeBtn) return;
    list.tabIndex = -1; // focusable par programme seulement (cf. render), jamais dans l'ordre de Tab
    searchInput.parentNode.insertBefore(ExplorerIcons.icon('search'), searchInput);
    newFolderBtn.insertBefore(ExplorerIcons.icon('folder-plus'), newFolderBtn.firstChild);
    listBtn.appendChild(ExplorerIcons.icon('list'));
    tilesBtn.appendChild(ExplorerIcons.icon('tiles'));
    listBtn.title = I18n.t('organize.modal.display.list');
    tilesBtn.title = I18n.t('organize.modal.display.tiles');
    document.getElementById('template-organize-intro').title = I18n.t('organize.modal.intro');
    closeBtn.addEventListener('click', close);
    newFolderBtn.addEventListener('click', () => addFolder(folderToCreateIn()));
    listBtn.addEventListener('click', () => setDisplay('list'));
    tilesBtn.addEventListener('click', () => setDisplay('tiles'));
    searchInput.addEventListener('input', () => { searchTerm = searchInput.value || ''; clearChoice(true); render(); });
    list.addEventListener('keydown', onListKey);
    tree.addEventListener('keydown', onTreeKey);
    list.addEventListener('focusin', (e) => {
      const row = e.target.closest && e.target.closest('[data-key]');
      if (row && row.dataset.key !== activeKey) { activeKey = row.dataset.key; applyRoving(); }
    });
    // Cliquer à côté d'une ligne ne choisit rien de nouveau : la barre du bas garde ce qui est choisi.
  }

  return { wire, open, close, refresh };
})();
