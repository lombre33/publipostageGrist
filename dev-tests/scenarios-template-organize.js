// Suite "templateOrganize" - js/template-organize-modal.js ("Organiser mes documents", créer des dossiers
// et y ranger des modèles ; depuis le 08/12 la fenêtre est l'explorateur de GFS : volet des dossiers, liste à colonnes ou vignettes, fil d'Ariane, barre d'information). Complète dev-tests/scenarios-template-tree.js plutôt que de la dupliquer :
// ici seulement ce que ce nouveau module ajoute (bouton toolbar dédié, recherche, "Déplacer vers…",
// glisser-déposer, boutons "+", créer et supprimer un dossier vide, synchronisation bidirectionnelle avec l'arbre de la barre).
// js/template-organizer.js et js/template-preferences.js, réutilisés tels quels par cette modale, gardent
// leurs propres suites (dev-tests/unit-template-organizer.mjs, dev-tests/unit-template-preferences.mjs).
(function () {
  const cases = [];
  const TABLE = 'Publipostage_PreferencesModeles';
  const stub = () => window.__gristStub;

  function trigger() { return document.querySelector('.tts-trigger'); }
  function popup() { return document.querySelector('.tts-popup'); }
  function popupOpen() { return !!popup() && popup().classList.contains('is-open'); }
  function modal() { return document.getElementById('template-organize-modal'); }
  function modalOpen() { return !!modal() && getComputedStyle(modal()).display !== 'none'; }
  function list() { return document.getElementById('template-organize-list'); }
  // La liste montre le dossier OUVERT (la racine à l'ouverture), ligne par ligne ou en vignettes : la ligne d'un document porte data-template-id, celle d'un dossier data-folder-path.
  function rowFor(id) { return list() && list().querySelector('[data-template-id="' + id + '"]'); }
  function labelOf(row) { const label = row && row.querySelector('.t, .tn'); return label ? label.textContent : ''; }
  function rowByName(nom) {
    return Array.from(list().querySelectorAll('[data-template-id]')).find((r) => labelOf(r) === nom) || null;
  }
  // Trouve une ligne dossier de la liste par son libellé (le dernier segment du chemin : « Nouveau » pour « Repli/Nouveau »).
  function folderRowByLabel(texte) {
    return Array.from(list().querySelectorAll('[data-folder-path]')).find((r) => labelOf(r) === texte) || null;
  }
  // Le volet des dossiers : une ligne par dossier (data-path), « Tous les documents » ('') et « Épinglés » en tête.
  function treeRowFor(path) { return document.querySelector('#template-organize-tree .tr-row[data-path="' + path + '"]'); }
  const treeLabels = () => Array.from(document.querySelectorAll('#template-organize-tree .tr-folder .lbl')).map((l) => l.textContent);
  const crumbsText = () => document.getElementById('template-organize-crumbs').textContent.replace(/\s+/g, ' ').trim();
  const infoText = () => document.getElementById('template-organize-info').textContent.replace(/\s+/g, ' ').trim();
  // Ouvre un dossier au clic dans le volet ('' : tous les documents).
  async function openFolderInTree(h, path) { await clickEl(h, treeRowFor(path)); await h.sleep(30); }

  async function clickEl(h, el) {
    if (!el) throw new Error('Élément introuvable pour un clic simulé');
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await h.sleep(30);
  }

  // Glisser-déposer HTML5 réel (pas juste dispatchEvent d'un clic) : un DataTransfer explicite, réutilisé
  // entre dragstart/dragover/drop exactement comme le ferait un vrai geste souris - dispatchEvent ne le
  // fait pas tout seul. Chromium réel (Playwright, cf. dev-tests/run-headless.mjs) supporte DataTransfer/
  // DragEvent en page, contrairement à un DOM simulé.
  async function simulateDragDrop(h, sourceEl, targetEl) {
    if (!sourceEl) throw new Error('Source de glisser-déposer introuvable');
    if (!targetEl) throw new Error('Cible de glisser-déposer introuvable');
    const dataTransfer = new DataTransfer();
    sourceEl.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer }));
    targetEl.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer }));
    targetEl.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
    sourceEl.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer }));
    await h.sleep(30);
  }

  async function openTreePopup(h) {
    if (!popupOpen()) await clickEl(h, trigger());
  }

  // Même patron que dev-tests/scenarios-template-tree.js:createTemplate - toujours par le vrai flux UI.
  async function createTemplate(h, nom, typeModele) {
    await h.resetEditor();
    h.openFlyout('#v2-new-template-group');
    await h.clickButton(typeModele === 'email' ? 'v2-btn-new-email' : 'v2-btn-new-document');
    await h.sleep(50);
    Editor.setHTML('<p>Contenu de ' + nom + '</p>');
    document.getElementById('template-name').value = nom;
    await h.clickButton('btn-save');
    await h.sleep(400);
    return Templates.getCurrentId();
  }

  // Réponse toute faite à la saisie du widget (Dialogs.prompt) le temps de `fn` : `null` = saisie annulée. Le vrai clic dans la fenêtre : dialogsMouse.
  function withPrompt(returnValue, fn) {
    const dialogs = TestHelpers.stubDialogs({ prompt: returnValue });
    return Promise.resolve(fn()).finally(() => dialogs.restore());
  }

  cases.push({
    id: 'organize_button_in_the_list_header_opens_modal',
    description: '#btn-organize-templates est dans l’en-tête de la liste des modèles (en haut à droite), plus dans la barre : il ouvre la modale - d’abord déplacé hors du panneau (2026-09-28, « mettre ailleurs que tout en bas »), puis ramené en haut à droite du panneau (Antoine, 2026-10-01)',
    run: async (h) => {
      await openTreePopup(h);
      const btn = document.getElementById('btn-organize-templates');
      const hasIcon = !!(btn && btn.querySelector('.tts-icon.tts-icon-organize'));
      const inHeader = !!btn && !!btn.closest('.tts-popup .tts-head');
      const inBar = !!document.querySelector('#toolbar-top #btn-organize-templates');
      await clickEl(h, btn);
      const pass = hasIcon && inHeader && !inBar && modalOpen() && !popupOpen();
      TemplateOrganizeModal.close();
      return { pass, notes: JSON.stringify({ hasIcon, inHeader, inBar, modalOpen: modalOpen(), popupOpen: popupOpen() }) };
    },
  });

  cases.push({
    id: 'organize_button_has_no_phantom_before_square',
    description: 'Régression connue (2026-09-19/28) : le bouton Organiser porte son icône via un <span class="tts-icon"> enfant, pas via ::before - jamais le carré plein générique de #toolbar-top button::before (il n’est plus dans la barre, mais ne doit pas y revenir)',
    run: () => {
      const btn = document.getElementById('btn-organize-templates');
      const before = getComputedStyle(btn, '::before');
      const pass = before.content === 'none' && !btn.closest('#toolbar-top');
      return { pass, notes: JSON.stringify({ content: before.content, inBar: !!btn.closest('#toolbar-top') }) };
    },
  });

  cases.push({
    id: 'organize_tree_no_longer_has_organize_row',
    description: 'Le panneau de l’arbre ne contient pas de LIGNE "Organiser mes documents" (c’est le bouton de son en-tête, qui n’est pas une ligne de l’arbre)',
    run: async (h) => {
      await openTreePopup(h);
      const pass = !popup().querySelector('.tts-row-organize');
      return { pass, notes: JSON.stringify({ pass }) };
    },
  });

  cases.push({
    id: 'organize_lists_templates_with_pin_and_move_buttons',
    description: 'La modale liste les modèles avec un bouton épingle et un bouton "Déplacer vers…" sur chaque ligne',
    run: async (h) => {
      const id = await createTemplate(h, 'Organiser - Ligne complète');
      TemplateOrganizeModal.open();
      await h.sleep(30);
      const row = rowByName('Organiser - Ligne complète');
      const pass = !!row && !!row.querySelector('.tts-pin-btn') && !!row.querySelector('.tom-move-btn');
      TemplateOrganizeModal.close();
      return { pass, notes: JSON.stringify({ found: !!row, hasPin: !!(row && row.querySelector('.tts-pin-btn')), hasMove: !!(row && row.querySelector('.tom-move-btn')) }) };
    },
  });

  // Retour d'Antoine (2026-09-29) : dossiers et modèles doivent se distinguer par autre chose que l'icône. Dans l'explorateur de GFS (08/12) : le nom d'un dossier en gras, sa pastille « Dossier » en tirets, le nom d'un
  // document en graisse normale avec la pastille pleine de son type ; la cible de glisser-déposer se détache d'une ligne ordinaire.
  cases.push({
    id: 'organize_folder_rows_are_bold_and_dashed_and_drop_target_stands_out',
    description: 'Dans la fenêtre, le nom d’un dossier est en gras et sa pastille « Dossier » en tirets, le nom d’un document en graisse normale avec une pastille pleine, et la cible de glisser-déposer se détache d’une ligne ordinaire',
    run: async (h) => {
      const id = await createTemplate(h, 'Organiser - Modèle rangé gras');
      await TemplatePreferences.setFolder(id, 'Organiser - Dossier gras');
      const other = await createTemplate(h, 'Organiser - Modèle à la racine');
      TemplateOrganizeModal.open();
      await h.sleep(30);
      const folder = folderRowByLabel('Organiser - Dossier gras');
      const leaf = rowFor(other);
      const weight = (row) => Number(getComputedStyle(row.querySelector('.t')).fontWeight);
      const bg = (row) => getComputedStyle(row).backgroundColor;
      const shadow = (row) => getComputedStyle(row).boxShadow;
      const plainBg = bg(folder), plainShadow = shadow(folder);
      folder.classList.add('tom-drop-target');
      const dropBg = bg(folder), dropShadow = shadow(folder);
      folder.classList.remove('tom-drop-target');
      const pillStyle = (row) => getComputedStyle(row.querySelector('.pill')).borderTopStyle;
      const pass = weight(folder) >= 700 && weight(leaf) <= 600 && pillStyle(folder) === 'dashed' && pillStyle(leaf) === 'solid'
        && dropBg !== plainBg && dropShadow !== plainShadow && dropBg !== 'rgba(0, 0, 0, 0)';
      const notes = JSON.stringify({ weights: [weight(folder), weight(leaf)], pills: [pillStyle(folder), pillStyle(leaf)], plainBg, dropBg, plainShadow, dropShadow });
      await TemplatePreferences.setFolder(id, '');
      TemplateOrganizeModal.close();
      return { pass, notes };
    },
  });

  cases.push({
    id: 'organize_move_writes_folder_and_nests_template_under_it',
    description: 'Cliquer "Déplacer vers…" avec un chemin tapé écrit Dossier dans Publipostage_PreferencesModeles et range le modèle dans l’arborescence affichée',
    run: async (h) => {
      const id = await createTemplate(h, 'Organiser - À ranger');
      TemplateOrganizeModal.open();
      await h.sleep(30);
      await withPrompt('Factures/Clients A', async () => {
        await clickEl(h, rowByName('Organiser - À ranger').querySelector('.tom-move-btn'));
      });
      const row = stub().state.rows[TABLE];
      const idx = row.ModeleId.map(String).lastIndexOf(String(id));
      const wroteFolder = idx !== -1 && row.Dossier[idx] === 'Factures/Clients A';
      // Rangé DEUX niveaux (Factures > Clients A > modèle), pas seulement listé à plat quelque part : le volet montre les deux dossiers (le second un cran plus à droite), il a quitté la racine, et il est dans « Clients A » au fil d'Ariane.
      const folderNames = treeLabels();
      const nestedUnderBoth = folderNames.includes('Factures') && folderNames.includes('Clients A');
      const indent = (path) => treeRowFor(path) && treeRowFor(path).style.getPropertyValue('--d');
      const leftRoot = !rowByName('Organiser - À ranger');
      await openFolderInTree(h, 'Factures/Clients A');
      const leaf = rowByName('Organiser - À ranger');
      const crumbs = crumbsText();
      TemplateOrganizeModal.close();
      const pass = wroteFolder && nestedUnderBoth && indent('Factures') === '0' && indent('Factures/Clients A') === '1' && leftRoot && !!leaf && crumbs.endsWith('FacturesClients A');
      return { pass, notes: JSON.stringify({ wroteFolder, folderNames, depths: [indent('Factures'), indent('Factures/Clients A')], leftRoot, found: !!leaf, crumbs }) };
    },
  });

  cases.push({
    id: 'organize_move_cancelled_writes_nothing',
    description: 'Annuler la fenêtre "Déplacer vers…" (Annuler, pas champ vidé) n’écrit aucune ligne Grist',
    run: async (h) => {
      const id = await createTemplate(h, 'Organiser - Annulé');
      TemplateOrganizeModal.open();
      await h.sleep(30);
      const before = stub().countActions('AddRecord', TABLE) + stub().countActions('UpdateRecord', TABLE);
      await withPrompt(null, async () => {
        await clickEl(h, rowByName('Organiser - Annulé').querySelector('.tom-move-btn'));
      });
      const after = stub().countActions('AddRecord', TABLE) + stub().countActions('UpdateRecord', TABLE);
      TemplateOrganizeModal.close();
      const pass = after === before;
      return { pass, notes: JSON.stringify({ before, after }) };
    },
  });

  cases.push({
    id: 'organize_pin_button_tooltip_says_what_the_click_does',
    description: 'Dans la modale aussi, l’info-bulle du bouton épingle passe de « Épingler… » à « Retirer des épinglés » une fois le modèle épinglé',
    run: async (h) => {
      await createTemplate(h, 'Organiser - Info-bulle épingle');
      TemplateOrganizeModal.open();
      await h.sleep(30);
      const before = rowByName('Organiser - Info-bulle épingle').querySelector('.tts-pin-btn').title;
      await clickEl(h, rowByName('Organiser - Info-bulle épingle').querySelector('.tts-pin-btn'));
      const afterPin = rowByName('Organiser - Info-bulle épingle').querySelector('.tts-pin-btn').title;
      TemplateOrganizeModal.close();
      const pass = before === I18n.t('templateTree.pin.tip') && afterPin === I18n.t('templateTree.unpin.tip') && before !== afterPin && before.length > 0;
      return { pass, notes: JSON.stringify({ before, afterPin }) };
    },
  });

  cases.push({
    id: 'organize_pin_toggle_syncs_back_to_toolbar_tree',
    description: 'Épingler depuis la modale fait apparaître le modèle dans la section Épinglés du panneau de l’arbre, sans le rouvrir manuellement',
    run: async (h) => {
      const id = await createTemplate(h, 'Organiser - Épinglé depuis la modale');
      TemplateOrganizeModal.open();
      await h.sleep(30);
      await clickEl(h, rowByName('Organiser - Épinglé depuis la modale').querySelector('.tts-pin-btn'));
      TemplateOrganizeModal.close();
      await openTreePopup(h);
      const pinnedSection = Array.from(popup().querySelectorAll('.tts-section-label')).find((s) => s.textContent.includes('Épinglés'));
      const nowInPinned = !!(pinnedSection && pinnedSection.nextElementSibling && pinnedSection.nextElementSibling.dataset.templateId === String(id));
      const pass = nowInPinned;
      return { pass, notes: JSON.stringify({ nowInPinned }) };
    },
  });

  cases.push({
    id: 'organize_search_filters_and_shows_no_match_message',
    description: 'La recherche filtre par nom et affiche un message dédié quand rien ne correspond',
    run: async (h) => {
      await createTemplate(h, 'Organiser - Alpha');
      await createTemplate(h, 'Organiser - Bravo');
      TemplateOrganizeModal.open();
      await h.sleep(30);
      const searchInput = document.getElementById('template-organize-search');
      searchInput.value = 'Alpha';
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));
      await h.sleep(30);
      const onlyAlpha = !!rowByName('Organiser - Alpha') && !rowByName('Organiser - Bravo');
      searchInput.value = 'Zzz-aucun-modele-ne-correspond';
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));
      await h.sleep(30);
      const emptyMessage = list().querySelector('.tom-empty-state');
      TemplateOrganizeModal.close();
      const pass = onlyAlpha && !!emptyMessage;
      return { pass, notes: JSON.stringify({ onlyAlpha, hasEmptyMessage: !!emptyMessage }) };
    },
  });

  cases.push({
    id: 'organize_search_finds_words_in_any_order_ignoring_accents_case_and_separators',
    description: 'La recherche suit la recherche par nom du widget (SearchSelect.nameMatcher) : « validé budget » (autre ordre), « VALIDE   budget » (sans accent, en capitales, espaces en trop) et « facture client 2 » (pour Facture_client-2) retrouvent leur modèle ; deux mots de deux modèles différents ne retrouvent rien ; vider la recherche rend la liste',
    run: async (h) => {
      await createTemplate(h, 'Organiser - Budget validé');
      await createTemplate(h, 'Organiser - Facture_client-2');
      TemplateOrganizeModal.open();
      await h.sleep(30);
      const searchInput = document.getElementById('template-organize-search');
      const search = async (text) => {
        searchInput.value = text;
        searchInput.dispatchEvent(new Event('input', { bubbles: true }));
        await h.sleep(30);
        return { budget: !!rowByName('Organiser - Budget validé'), facture: !!rowByName('Organiser - Facture_client-2'), emptyMessage: !!list().querySelector('.tom-empty-state') };
      };
      const otherOrder = await search('validé budget');
      const plain = await search('  VALIDE   budget ');
      const separators = await search('facture client 2');
      const mixed = await search('budget facture');
      const cleared = await search('');
      TemplateOrganizeModal.close();
      const pass = otherOrder.budget && !otherOrder.facture && plain.budget && !plain.facture && separators.facture && !separators.budget
        && !mixed.budget && !mixed.facture && mixed.emptyMessage && cleared.budget && cleared.facture && !cleared.emptyMessage;
      return { pass, notes: JSON.stringify({ otherOrder, plain, separators, mixed, cleared }) };
    },
  });

  cases.push({
    id: 'organize_escape_closes_modal_via_shared_accessibility_wiring',
    description: 'Échap referme la modale - confirme qu\'elle est bien reprise par la base commune des fenêtres (ModalBase.adopt, js/main.js:wirePageModals), pas seulement dessinée',
    run: async (h) => {
      TemplateOrganizeModal.open();
      await h.sleep(30);
      modal().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await h.sleep(30);
      const pass = !modalOpen();
      return { pass, notes: JSON.stringify({ modalOpen: modalOpen() }) };
    },
  });

  // --- Glisser-déposer et boutons "+" (28/09, second retour d'Antoine après le premier essai) --------
  cases.push({
    id: 'organize_dragdrop_moves_template_into_existing_folder',
    description: 'Glisser un document sur un dossier du VOLET écrit son Dossier dans Publipostage_PreferencesModeles et le range là (il quitte la liste du dossier ouvert), sans passer par "Déplacer vers…" ; déposé là où il est déjà, rien n’est écrit',
    run: async (h) => {
      await createTemplate(h, 'Glisser - Dossier créateur');
      const secondId = await createTemplate(h, 'Glisser - Modèle déplacé');
      TemplateOrganizeModal.open();
      await h.sleep(30);
      await withPrompt('Glisser/Cible', async () => {
        await clickEl(h, rowByName('Glisser - Dossier créateur').querySelector('.tom-move-btn'));
      });
      const source = rowFor(secondId);
      const target = treeRowFor('Glisser/Cible');
      const before = writes();
      await simulateDragDrop(h, source, treeRowFor(''));
      const sameSpot = writes() === before;
      await simulateDragDrop(h, rowFor(secondId), target);
      const rows = stub().state.rows[TABLE];
      const idx = rows.ModeleId.map(String).lastIndexOf(String(secondId));
      const wroteFolder = idx !== -1 && rows.Dossier[idx] === 'Glisser/Cible';
      const leftRoot = !rowFor(secondId);
      await openFolderInTree(h, 'Glisser/Cible');
      const arrived = !!rowFor(secondId);
      TemplateOrganizeModal.close();
      const pass = sameSpot && wroteFolder && leftRoot && arrived;
      return { pass, notes: JSON.stringify({ sameSpot, wroteFolder, leftRoot, arrived }) };
    },
  });

  cases.push({
    id: 'organize_dragdrop_onto_a_folder_row_of_the_list_and_onto_the_crumbs_and_the_root_row',
    description: 'Glisser un document sur une LIGNE dossier de la liste le range dans ce dossier ; sur un dossier du FIL D’ARIANE il remonte à ce niveau ; sur « Tous les documents » du volet il sort de tout dossier',
    run: async (h) => {
      const idA = await createTemplate(h, 'Glisser liste - Un');
      const idB = await createTemplate(h, 'Glisser liste - Deux');
      TemplateOrganizeModal.open();
      await h.sleep(30);
      await withPrompt('Glisser-Liste/Profond', async () => { await clickEl(h, rowByName('Glisser liste - Un').querySelector('.tom-move-btn')); });
      await withPrompt('Glisser-Liste', async () => { await clickEl(h, rowByName('Glisser liste - Deux').querySelector('.tom-move-btn')); });
      await openFolderInTree(h, '');
      const folderOf = (id) => TemplatePreferences.getFolder(id) || '';
      // 1. sur une ligne dossier de la liste : « Glisser-Liste » est une ligne de la racine ; le document « Un » est dans « Glisser-Liste/Profond ».
      await openFolderInTree(h, 'Glisser-Liste');
      await simulateDragDrop(h, rowFor(idB), folderRowByLabel('Profond'));
      const onRow = folderOf(idB) === 'Glisser-Liste/Profond';
      // 2. sur le fil d'Ariane : le dossier ouvert est « Glisser-Liste/Profond », le document « Un » glisse sur « Glisser-Liste ».
      await openFolderInTree(h, 'Glisser-Liste/Profond');
      const crumb = Array.from(document.querySelectorAll('#template-organize-crumbs button')).find((b) => b.textContent === 'Glisser-Liste');
      await simulateDragDrop(h, rowFor(idA), crumb);
      const onCrumb = folderOf(idA) === 'Glisser-Liste' && !rowFor(idA);
      // 3. sur « Tous les documents » : le document « Deux » sort de tout dossier.
      await simulateDragDrop(h, rowFor(idB), treeRowFor(''));
      const onRoot = folderOf(idB) === '';
      TemplateOrganizeModal.close();
      await tidy([], [idA, idB]);
      const pass = onRow && onCrumb && onRoot;
      return { pass, notes: JSON.stringify({ onRow, onCrumb, onRoot }) };
    },
  });

  // Réponse d'Antoine du 17/11 à la consigne 072 de GFS : « Nouveau dossier » GARDE le dossier vide (sa ligne d'état, celle que GFS écrit pour le sien), et un dossier vide se supprime.
  // L'ancien dossier « en attente » (une ligne à part, jamais écrite) n'existe plus : le dossier créé est une ligne ordinaire de la liste.
  cases.push({
    id: 'organize_new_root_folder_button_keeps_an_empty_folder_written_like_gfs_writes_it',
    description: 'Le bouton « Nouveau dossier » en haut de la fenêtre garde le dossier vide : sa ligne d’état est écrite comme GFS écrit la sienne (une seule, ModeleId 0, Epingle faux, le chemin, sans Replie), le dossier est une ligne ordinaire de la liste, et la liste déroulante de la barre le montre aussi',
    run: async (h) => {
      await createTemplate(h, 'Racine - Pas encore rangé');
      TemplateOrganizeModal.open();
      await h.sleep(30);
      await withPrompt('Nouveau dossier racine', async () => {
        await clickEl(h, document.getElementById('template-organize-new-folder'));
      });
      await h.sleep(80);
      const row = folderRowByLabel('Nouveau dossier racine');
      const states = stateRows('Nouveau dossier racine');
      const table = stub().state.rows[TABLE];
      const at = table.Dossier.indexOf('Nouveau dossier racine');
      const written = states.length === 1 && states[0].u === '' && states[0].m === 0 && at !== -1 && table.Epingle[at] === false && !(table.Replie && table.Replie[at]);
      const ordinary = !!row && row.dataset.folderPath === 'Nouveau dossier racine' && row.classList.contains('folder') && !row.classList.contains('tom-pending-folder');
      TemplateOrganizeModal.close();
      await openTreePopup(h);
      const inTree = !!treeFolder('Nouveau dossier racine');
      await closeTree(h);
      await dropStateRows();
      const pass = written && ordinary && inTree;
      return { pass, notes: JSON.stringify({ written, ordinary, inTree, states }) };
    },
  });

  cases.push({
    id: 'organize_new_root_folder_cancelled_creates_no_folder_and_writes_nothing',
    description: 'Annuler le prompt du "+" (Annuler, pas nom vide) ne crée aucun dossier ni écriture',
    run: async (h) => {
      TemplateOrganizeModal.open();
      await h.sleep(30);
      const foldersBefore = list().querySelectorAll('[data-folder-path]').length;
      const before = writes();
      await withPrompt(null, async () => {
        await clickEl(h, document.getElementById('template-organize-new-folder'));
      });
      await h.sleep(40);
      const same = list().querySelectorAll('[data-folder-path]').length === foldersBefore && writes() === before && !list().querySelector('.tom-place-hint') && !list().querySelector('.tom-place-here-btn');
      TemplateOrganizeModal.close();
      return { pass: same, notes: JSON.stringify({ same, foldersBefore, before, after: writes() }) };
    },
  });

  cases.push({
    id: 'organize_place_here_button_files_a_model_into_the_new_empty_folder',
    description: 'Le bouton de repli "Ranger ici", visible tant que le dossier tout juste créé est vide, écrit Dossier pour le modèle cliqué - sans glisser-déposer (repli clavier/tactile) ; le dossier porte alors un modèle : plus de « Ranger ici », plus de « Supprimer », sa ligne d’état reste',
    run: async (h) => {
      const id = await createTemplate(h, 'Repli - Ranger ici');
      TemplateOrganizeModal.open();
      await h.sleep(30);
      await withPrompt('Repli-Nouveau', async () => {
        await clickEl(h, document.getElementById('template-organize-new-folder'));
      });
      await h.sleep(60);
      const hintShown = !!(folderRowByLabel('Repli-Nouveau') && folderRowByLabel('Repli-Nouveau').querySelector('.tom-place-hint'));
      const placeBtn = rowByName('Repli - Ranger ici').querySelector('.tom-place-here-btn');
      await clickEl(h, placeBtn);
      const rows = stub().state.rows[TABLE];
      const idx = rows.ModeleId.map(String).lastIndexOf(String(id));
      const wroteFolder = idx !== -1 && rows.Dossier[idx] === 'Repli-Nouveau';
      const after = folderRowByLabel('Repli-Nouveau');
      const settled = !!after && !after.querySelector('.tom-place-hint') && !after.querySelector('.tom-folder-delete-btn') && !list().querySelector('.tom-place-here-btn');
      const stateKept = stateRows('Repli-Nouveau').length === 1;
      await tidy([], [id]);
      const pass = hintShown && !!placeBtn && wroteFolder && settled && stateKept;
      return { pass, notes: JSON.stringify({ hintShown, hasPlaceBtn: !!placeBtn, wroteFolder, settled, stateKept }) };
    },
  });

  cases.push({
    id: 'organize_subfolder_plus_button_prefixes_parent_path_and_keeps_the_empty_subfolder',
    description: 'Le bouton « sous-dossier » d’une ligne dossier préfixe automatiquement le chemin du parent - l’utilisateur ne tape que le nom du sous-dossier ; le sous-dossier vide est gardé (sa ligne d’état) et la fenêtre ouvre son parent pour le montrer, choisi, avec son indication',
    run: async (h) => {
      const id = await createTemplate(h, 'Sous-dossier - Parent créateur');
      TemplateOrganizeModal.open();
      await h.sleep(30);
      await withPrompt('Parent', async () => {
        await clickEl(h, rowByName('Sous-dossier - Parent créateur').querySelector('.tom-move-btn'));
      });
      let message = null;
      const dialogs = TestHelpers.stubDialogs({ prompt: (options) => { message = options && options.message; return 'Enfant'; } });
      try { await clickEl(h, folderRowByLabel('Parent').querySelector('.tom-add-subfolder-btn')); } finally { dialogs.restore(); }
      await h.sleep(60);
      const child = folderRowByLabel('Enfant');
      const shown = !!child && child.dataset.folderPath === 'Parent/Enfant' && child.getAttribute('aria-selected') === 'true' && !!child.querySelector('.tom-place-hint') && crumbsText().endsWith('Parent');
      const written = stateRows('Parent/Enfant').length === 1 && stateRows('Parent').length === 0;
      const deletable = { child: !!(child && child.querySelector('.tom-folder-delete-btn')) };
      await openFolderInTree(h, '');
      deletable.parent = !!folderRowByLabel('Parent').querySelector('.tom-folder-delete-btn');
      const pass = shown && written && !deletable.parent && deletable.child && /Parent/.test(String(message));
      await tidy([], [id]);
      return { pass, notes: JSON.stringify({ shown, written, deletable, message }) };
    },
  });

  // Un nom tapé avec une barre oblique crée aussi les dossiers au-dessus ; la fenêtre ouvre le parent du nouveau dossier (celui qu'on voit) et le volet dit où il est.
  cases.push({
    id: 'organize_new_folder_with_a_slash_in_its_name_opens_the_parent_that_shows_it',
    description: '« Nouveau dossier » avec « Chemin/Neuf » : la fenêtre ouvre « Chemin » (le fil d’Ariane le dit), où « Neuf » est une ligne choisie, vide, avec son indication ; le volet montre les deux niveaux',
    run: async (h) => {
      TemplateOrganizeModal.open();
      await h.sleep(30);
      await withPrompt('Chemin-Barre/Neuf', async () => { await clickEl(h, document.getElementById('template-organize-new-folder')); });
      await h.sleep(60);
      const row = folderRowByLabel('Neuf');
      const shown = !!row && row.dataset.folderPath === 'Chemin-Barre/Neuf' && row.getAttribute('aria-selected') === 'true' && crumbsText().endsWith('Chemin-Barre');
      const tree = treeLabels();
      const pass = shown && tree.includes('Chemin-Barre') && tree.includes('Neuf') && treeRowFor('Chemin-Barre/Neuf').getAttribute('aria-current') !== 'true' && treeRowFor('Chemin-Barre').getAttribute('aria-current') === 'true';
      await tidy([], []);
      return { pass, notes: JSON.stringify({ shown, tree, crumbs: crumbsText() }) };
    },
  });

  // Dans un dossier ouvert, « Nouveau dossier » crée dedans (le préfixe du parent est posé par la fenêtre), comme dans l'explorateur de GFS.
  cases.push({
    id: 'organize_new_folder_button_creates_inside_the_opened_folder',
    description: 'Dans un dossier ouvert, « Nouveau dossier » crée le dossier DANS celui-là (chemin préfixé, un seul nouveau segment tapé) ; la boîte de saisie dit dans quel dossier ; à la racine ou dans « Épinglés », il se crée à la racine',
    run: async (h) => {
      const id = await fileInto(h, 'Dans le dossier - Modèle', 'Ouvert-Parent');
      TemplateOrganizeModal.open();
      await h.sleep(30);
      await openFolderInTree(h, 'Ouvert-Parent');
      let message = null;
      const dialogs = TestHelpers.stubDialogs({ prompt: (options) => { message = options && options.message; return 'Dedans'; } });
      try { await clickEl(h, document.getElementById('template-organize-new-folder')); } finally { dialogs.restore(); }
      await h.sleep(60);
      const inside = stateRows('Ouvert-Parent/Dedans').length === 1 && !!folderRowByLabel('Dedans') && crumbsText().endsWith('Ouvert-Parent') && /Ouvert-Parent/.test(String(message));
      await clickEl(h, document.querySelector('#template-organize-tree [data-view="pinned"]'));
      await h.sleep(30);
      await withPrompt('Racine-Épinglés', async () => { await clickEl(h, document.getElementById('template-organize-new-folder')); });
      await h.sleep(60);
      const atRoot = stateRows('Racine-Épinglés').length === 1 && !!folderRowByLabel('Racine-Épinglés') && crumbsText() === 'Tous les documents';
      await tidy([], [id]);
      const pass = inside && atRoot;
      return { pass, notes: JSON.stringify({ inside, atRoot, message, crumbs: crumbsText() }) };
    },
  });

  cases.push({
    id: 'organize_closing_and_reopening_keeps_the_new_empty_folder_but_drops_the_place_here_buttons',
    description: 'Fermer puis rouvrir la fenêtre garde le dossier vide créé (sa ligne d’état est écrite) ; seuls les boutons « Ranger ici » qui le visaient et son indication disparaissent',
    run: async (h) => {
      const id = await createTemplate(h, 'Fermer - Un modèle');
      TemplateOrganizeModal.open();
      await h.sleep(30);
      await withPrompt('Gardé vide', async () => {
        await clickEl(h, document.getElementById('template-organize-new-folder'));
      });
      await h.sleep(60);
      const during = { button: !!rowByName('Fermer - Un modèle').querySelector('.tom-place-here-btn'), hint: !!folderRowByLabel('Gardé vide').querySelector('.tom-place-hint') };
      TemplateOrganizeModal.close();
      TemplateOrganizeModal.open();
      await h.sleep(60);
      const row = folderRowByLabel('Gardé vide');
      const kept = !!row && stateRows('Gardé vide').length === 1;
      const noTarget = !list().querySelector('.tom-place-here-btn') && !list().querySelector('.tom-place-hint');
      const deletable = !!(row && row.querySelector('.tom-folder-delete-btn'));
      await tidy([], [id]);
      const pass = during.button && during.hint && kept && noTarget && deletable;
      return { pass, notes: JSON.stringify({ during, kept, noTarget, deletable }) };
    },
  });

  // --- « Supprimer » un dossier vide (réponse d'Antoine du 17/11) : un dossier sans modèle ni sous-dossier - sa ligne d'état est alors la seule chose qui le fait exister - porte un bouton qui la retire. ---
  const gfsFolder = (dossier, extra, who) => ['AddRecord', TABLE, null, Object.assign({ Utilisateur: who === undefined ? '' : who, ModeleId: 0, Epingle: false, Dossier: dossier }, extra || {})];
  const deleteBtnOf = (label) => { const r = folderRowByLabel(label); return r && r.querySelector('.tom-folder-delete-btn'); };
  async function silenced(fn) { const quiet = console.error; console.error = () => {}; try { return await fn(); } finally { console.error = quiet; } }

  cases.push({
    id: 'organize_delete_button_is_on_empty_folders_only_and_removes_the_state_row_of_the_person',
    description: 'Un dossier vide (sa ligne d’état seule, celle que GFS écrit) porte un bouton « Supprimer », un dossier qui porte un modèle n’en a pas ; le clic retire la ligne d’état de la personne (celle d’une autre personne reste), le dossier disparaît de la fenêtre et de la liste déroulante, le modèle reste',
    run: async (h) => {
      const id = await fileInto(h, 'Supprimer - Modèle', 'Supprimer-Plein');
      await stub().applyUserActions([gfsFolder('Supprimer-Vide', { Replie: true }), gfsFolder('Supprimer-Vide', {}, 'autre@exemple.fr')]);
      await TemplatePreferences.loadForCurrentUser();
      TemplateOrganizeModal.open();
      await h.sleep(40);
      const buttons = { full: !!deleteBtnOf('Supprimer-Plein'), empty: !!deleteBtnOf('Supprimer-Vide') };
      const btn = deleteBtnOf('Supprimer-Vide');
      const label = btn && { text: btn.title, aria: btn.getAttribute('aria-label'), tag: btn.tagName, iconOnly: btn.textContent.trim() === '' && !!btn.querySelector('svg.ic') };
      await clickEl(h, btn);
      await h.sleep(150);
      const gone = !folderRowByLabel('Supprimer-Vide');
      const left = stateRows('Supprimer-Vide');
      const modelKept = TemplatePreferences.getFolder(id) === 'Supprimer-Plein' && !!folderRowByLabel('Supprimer-Plein');
      TemplateOrganizeModal.close();
      await openTreePopup(h);
      const goneInTree = !treeFolder('Supprimer-Vide') && !!treeFolder('Supprimer-Plein');
      await closeTree(h);
      await tidy([], [id]);
      const pass = !buttons.full && buttons.empty && !!label && label.text === 'Supprimer' && label.iconOnly && label.tag === 'BUTTON' && /^Supprimer .*Supprimer-Vide/.test(label.aria)
        && gone && left.length === 1 && left[0].u === 'autre@exemple.fr' && modelKept && goneInTree;
      return { pass, notes: JSON.stringify({ buttons, label, gone, left, modelKept, goneInTree }) };
    },
  });

  cases.push({
    id: 'organize_delete_refused_by_grist_keeps_the_folder_and_leaves_no_step',
    description: 'Si Grist refuse de retirer la ligne d’état, le dossier reste dans la liste, sa ligne aussi, sans pas à défaire ; la suppression suivante, acceptée, la retire',
    run: async (h) => {
      await stub().applyUserActions([gfsFolder('Refus-Supprimer')]);
      await TemplatePreferences.loadForCurrentUser();
      TemplateOrganizeModal.open();
      await h.sleep(40);
      const steps = ActionHistory.count();
      const api = grist.docApi, original = api.applyUserActions;
      api.applyUserActions = async (actions) => {
        if (actions.some((a) => a[0] === 'BulkRemoveRecord' && a[1] === TABLE)) throw new Error('refus simulé');
        return original.call(api, actions);
      };
      let refused;
      try {
        await silenced(async () => { await clickEl(h, deleteBtnOf('Refus-Supprimer')); await h.sleep(150); });
        refused = { row: !!folderRowByLabel('Refus-Supprimer'), states: stateRows('Refus-Supprimer').length, steps: ActionHistory.count() - steps };
      } finally { api.applyUserActions = original; }
      await clickEl(h, deleteBtnOf('Refus-Supprimer'));
      await h.sleep(150);
      const after = { row: !!folderRowByLabel('Refus-Supprimer'), states: stateRows('Refus-Supprimer').length, steps: ActionHistory.count() - steps };
      await tidy([], []);
      const pass = refused.row && refused.states === 1 && refused.steps === 0 && !after.row && after.states === 0 && after.steps === 1;
      return { pass, notes: JSON.stringify({ refused, after }) };
    },
  });

  cases.push({
    id: 'organize_new_folder_refused_by_grist_shows_no_folder_and_leaves_no_step',
    description: 'Si Grist refuse d’écrire la ligne d’état d’un nouveau dossier, aucun dossier n’apparaît, ni indication ni bouton « Ranger ici », et il n’y a aucun pas à défaire',
    run: async (h) => {
      const id = await createTemplate(h, 'Refus - Créer');
      TemplateOrganizeModal.open();
      await h.sleep(40);
      const steps = ActionHistory.count(), folders = list().querySelectorAll('[data-folder-path]').length;
      const api = grist.docApi, original = api.applyUserActions;
      api.applyUserActions = async (actions) => {
        if (actions.some((a) => a[0] === 'AddRecord' && a[1] === TABLE && a[3] && a[3].ModeleId === 0)) throw new Error('refus simulé');
        return original.call(api, actions);
      };
      let result;
      try {
        await silenced(async () => { await withPrompt('Refus-Créer', async () => { await clickEl(h, document.getElementById('template-organize-new-folder')); }); await h.sleep(150); });
        result = { folders: list().querySelectorAll('[data-folder-path]').length - folders, hint: !!list().querySelector('.tom-place-hint'), place: !!list().querySelector('.tom-place-here-btn'), states: stateRows('Refus-Créer').length, steps: ActionHistory.count() - steps };
      } finally { api.applyUserActions = original; }
      await tidy([], [id]);
      const pass = result.folders === 0 && !result.hint && !result.place && result.states === 0 && result.steps === 0;
      return { pass, notes: JSON.stringify(result) };
    },
  });

  cases.push({
    id: 'organize_new_folder_with_the_name_of_a_listed_folder_writes_nothing',
    description: '« Nouveau dossier » avec le nom d’un dossier que la liste montre déjà (espaces autour compris) n’écrit rien et ne laisse aucun pas à défaire ; un dossier vide déjà là devient la cible de « Ranger ici », un dossier qui porte un modèle n’en devient pas une',
    run: async (h) => {
      const id = await fileInto(h, 'Déjà - Modèle', 'Déjà-Plein');
      await stub().applyUserActions([gfsFolder('Déjà-Vide')]);
      await TemplatePreferences.loadForCurrentUser();
      TemplateOrganizeModal.open();
      await h.sleep(40);
      const before = writes(), steps = ActionHistory.count();
      await withPrompt('Déjà-Plein', async () => { await clickEl(h, document.getElementById('template-organize-new-folder')); });
      await h.sleep(60);
      const full = { writes: writes() - before, hint: !!folderRowByLabel('Déjà-Plein').querySelector('.tom-place-hint'), place: !!list().querySelector('.tom-place-here-btn') };
      await withPrompt('  Déjà-Vide ', async () => { await clickEl(h, document.getElementById('template-organize-new-folder')); });
      await h.sleep(60);
      const empty = { writes: writes() - before, hint: !!folderRowByLabel('Déjà-Vide').querySelector('.tom-place-hint'), place: !!list().querySelector('.tom-place-here-btn'), states: stateRows('Déjà-Vide').length, steps: ActionHistory.count() - steps };
      await tidy([], [id]);
      const pass = full.writes === 0 && !full.hint && !full.place && empty.writes === 0 && empty.hint && empty.place && empty.states === 1 && empty.steps === 0;
      return { pass, notes: JSON.stringify({ full, empty }) };
    },
  });

  cases.push({
    id: 'organize_folder_holding_an_empty_subfolder_gets_its_delete_button_only_after_the_subfolder_goes',
    description: 'Un dossier dont le seul contenu est un sous-dossier vide n’est pas vide : pas de « Supprimer » sur lui, un sur le sous-dossier ; une fois le sous-dossier supprimé, le parent (qui a sa propre ligne d’état) devient supprimable',
    run: async (h) => {
      await stub().applyUserActions([gfsFolder('Imbriqué-Parent'), gfsFolder('Imbriqué-Parent/Enfant')]);
      await TemplatePreferences.loadForCurrentUser();
      TemplateOrganizeModal.open();
      await h.sleep(40);
      const parentAtStart = !!deleteBtnOf('Imbriqué-Parent');
      await openFolderInTree(h, 'Imbriqué-Parent');
      const start = { parent: parentAtStart, child: !!deleteBtnOf('Enfant') };
      await clickEl(h, deleteBtnOf('Enfant'));
      await h.sleep(150);
      const childRow = !!folderRowByLabel('Enfant');
      await openFolderInTree(h, '');
      const mid = { parent: !!deleteBtnOf('Imbriqué-Parent'), childRow, childRows: stateRows('Imbriqué-Parent/Enfant').length, parentRows: stateRows('Imbriqué-Parent').length };
      await clickEl(h, deleteBtnOf('Imbriqué-Parent'));
      await h.sleep(150);
      const end = { parentRow: !!folderRowByLabel('Imbriqué-Parent'), parentRows: stateRows('Imbriqué-Parent').length };
      await tidy([], []);
      const pass = !start.parent && start.child && mid.parent && !mid.childRow && mid.childRows === 0 && mid.parentRows === 1 && !end.parentRow && end.parentRows === 0;
      return { pass, notes: JSON.stringify({ start, mid, end }) };
    },
  });

  cases.push({
    id: 'organize_delete_button_is_a_real_button_that_names_its_folder_and_focus_stays_in_the_list',
    description: 'Accessibilité : « Supprimer » est un vrai bouton atteignable au clavier (icône seule : son info-bulle dit « Supprimer »), son nom accessible dit quel dossier et commence par ce mot ; après la suppression le focus reste dans la liste de la fenêtre (pas sur <body>) et Échap la ferme encore',
    run: async (h) => {
      await stub().applyUserActions([gfsFolder('Clavier-Vide')]);
      await TemplatePreferences.loadForCurrentUser();
      TemplateOrganizeModal.open();
      await h.sleep(40);
      const btn = deleteBtnOf('Clavier-Vide');
      btn.focus();
      const reachable = document.activeElement === btn && btn.tabIndex >= 0 && !btn.disabled && btn.tagName === 'BUTTON';
      const name = btn.getAttribute('aria-label');
      btn.click();
      await h.sleep(150);
      const active = document.activeElement;
      const focusKept = modal().contains(active) && !!active && active !== document.body;
      active.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await h.sleep(30);
      const closed = !modalOpen();
      await tidy([], []);
      const pass = reachable && /^Supprimer/.test(name) && name.includes('Clavier-Vide') && name.startsWith(btn.title) && focusKept && closed;
      return { pass, notes: JSON.stringify({ reachable, name, focusKept, closed }) };
    },
  });

  cases.push({
    id: 'organize_place_here_target_survives_a_search_and_goes_with_its_folder',
    description: 'La cible de « Ranger ici » est le dossier tout juste créé : elle reste quand une recherche en cache la ligne (les boutons restent sur les modèles trouvés), revient avec sa ligne et son indication à la fin de la recherche, et s’efface avec le dossier supprimé',
    run: async (h) => {
      const id = await createTemplate(h, 'Cible - Un modèle');
      TemplateOrganizeModal.open();
      await h.sleep(30);
      await withPrompt('Cible-Recherche', async () => { await clickEl(h, document.getElementById('template-organize-new-folder')); });
      await h.sleep(60);
      const search = document.getElementById('template-organize-search');
      const type = async (text) => { search.value = text; search.dispatchEvent(new Event('input', { bubbles: true })); await h.sleep(60); };
      await type('Cible - Un');
      const during = { place: !!(rowByName('Cible - Un modèle') && rowByName('Cible - Un modèle').querySelector('.tom-place-here-btn')), folderRow: !!folderRowByLabel('Cible-Recherche') };
      await type('');
      const back = { hint: !!(folderRowByLabel('Cible-Recherche') && folderRowByLabel('Cible-Recherche').querySelector('.tom-place-hint')), place: !!list().querySelector('.tom-place-here-btn') };
      await clickEl(h, deleteBtnOf('Cible-Recherche'));
      await h.sleep(150);
      const after = { place: !!list().querySelector('.tom-place-here-btn'), hint: !!list().querySelector('.tom-place-hint'), row: !!folderRowByLabel('Cible-Recherche') };
      await tidy([], [id]);
      const pass = during.place && !during.folderRow && back.hint && back.place && !after.place && !after.hint && !after.row;
      return { pass, notes: JSON.stringify({ during, back, after }) };
    },
  });

  // --- Dossier déplié / replié par défaut dans la liste déroulante (29/09, demande d'Antoine) : interrupteur .tom-folder-default-btn par ligne
  // dossier, réglage PAR UTILISATEUR (js/template-preferences.js, ligne d'état ModeleId 0 + colonne Replie). La lecture côté liste déroulante a ses
  // propres cas dans dev-tests/scenarios-template-tree.js. ---
  function defaultBtn(label) { const r = folderRowByLabel(label); return r && r.querySelector('.tom-folder-default-btn'); }
  function stateRows(dossier) {
    const t = stub().state.rows[TABLE];
    return t.id.map((id, i) => ({ id, u: t.Utilisateur[i], m: t.ModeleId[i], d: t.Dossier[i], r: t.Replie ? t.Replie[i] : undefined }))
      .filter((r) => r.m === 0 && (dossier === undefined || r.d === dossier));
  }
  const writes = () => stub().countActions('AddRecord', TABLE) + stub().countActions('UpdateRecord', TABLE) + stub().countActions('AddVisibleColumn', TABLE);
  async function fileInto(h, nom, dossier) {
    const id = await createTemplate(h, nom);
    await TemplatePreferences.setFolder(id, dossier);
    return id;
  }
  // Depuis la consigne 072 une ligne d'état (ModeleId 0) fait exister son dossier, même sans modèle dedans : un scénario qui en a écrit une la retire à la fin (GFS le fait en
  // supprimant un dossier vide), sinon le dossier resterait dans la liste de tous les scénarios suivants (même page, même table). Le rangement est relu ensuite.
  async function dropStateRows() {
    const t = stub().state.rows[TABLE];
    const rowIds = t.id.filter((id, i) => t.ModeleId[i] === 0);
    if (rowIds.length) await stub().applyUserActions([['BulkRemoveRecord', TABLE, rowIds]]);
    await TemplatePreferences.loadForCurrentUser();
  }
  async function tidy(paths, ids) {
    TemplateOrganizeModal.close();
    for (const path of paths) await TemplatePreferences.setFolderCollapsed(path, false);
    for (const id of ids) { await TemplatePreferences.setFolder(id, ''); await TemplatePreferences.setPinned(id, false); }
    await dropStateRows();
  }
  function treeFolder(path) { return popup() && popup().querySelector('.tts-row-folder[data-folder-path="' + path + '"]'); }
  async function closeTree(h) { if (popupOpen()) { popup().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await h.sleep(30); } }

  cases.push({
    id: 'organize_folder_default_toggle_persists_per_folder_and_tree_follows',
    description: 'Le clic sur l’interrupteur d’un dossier le règle « replié par défaut » (une ligne d’état écrite, mise à jour sur place au second clic), sans replier la ligne de la modale, et la liste déroulante l’ouvre replié puis déplié',
    run: async (h) => {
      const id = await fileInto(h, 'Interrupteur - Modèle 1', 'Interrupteur-D1');
      TemplateOrganizeModal.open();
      await h.sleep(30);
      const first = defaultBtn('Interrupteur-D1');
      const initial = { exists: !!first, pressed: first && first.getAttribute('aria-pressed'), tip: first && first.title, rows: stateRows('Interrupteur-D1').length };
      await clickEl(h, first);
      await h.sleep(60);
      const on = defaultBtn('Interrupteur-D1');
      const collapsedState = { pressed: on.getAttribute('aria-pressed'), cls: on.classList.contains('is-collapsed'), tip: on.title, rows: stateRows('Interrupteur-D1'), modalRowKept: !!folderRowByLabel('Interrupteur-D1'), modalTreeFolded: treeRowFor('Interrupteur-D1').getAttribute('aria-expanded') === 'false', modalOpen: modalOpen() };
      TemplateOrganizeModal.close();
      await openTreePopup(h);
      const treeCollapsed = { expanded: treeFolder('Interrupteur-D1').getAttribute('aria-expanded'), groupDisplay: getComputedStyle(treeFolder('Interrupteur-D1').nextElementSibling).display };
      await closeTree(h);
      TemplateOrganizeModal.open();
      await h.sleep(30);
      await clickEl(h, defaultBtn('Interrupteur-D1'));
      await h.sleep(60);
      const off = defaultBtn('Interrupteur-D1');
      const expandedState = { pressed: off.getAttribute('aria-pressed'), rows: stateRows('Interrupteur-D1') };
      TemplateOrganizeModal.close();
      await openTreePopup(h);
      const treeExpanded = treeFolder('Interrupteur-D1').getAttribute('aria-expanded');
      await closeTree(h);
      await tidy(['Interrupteur-D1'], [id]);
      const pass = initial.exists && initial.pressed === 'false' && /déplié/.test(initial.tip) && initial.rows === 0
        && collapsedState.pressed === 'true' && collapsedState.cls && /replié/.test(collapsedState.tip)
        && collapsedState.rows.length === 1 && collapsedState.rows[0].r === true && collapsedState.rows[0].u === ''
        && collapsedState.modalRowKept && !collapsedState.modalTreeFolded && collapsedState.modalOpen
        && treeCollapsed.expanded === 'false' && treeCollapsed.groupDisplay === 'none'
        && expandedState.pressed === 'false' && expandedState.rows.length === 1 && expandedState.rows[0].r === false
        && treeExpanded === 'true';
      return { pass, notes: JSON.stringify({ initial, collapsedState, treeCollapsed, expandedState, treeExpanded }) };
    },
  });

  cases.push({
    id: 'organize_folder_default_toggle_keeps_focus_and_list_scroll_and_escape_still_closes',
    description: 'Après un clic sur l’interrupteur (la liste est redessinée), le focus reste sur lui, la liste garde son défilement et Échap ferme encore la modale - à 700x400 le bouton « Fermer » est hors de la fenêtre',
    run: async (h) => {
      const id = await fileInto(h, 'Interrupteur - Focus', 'Interrupteur-Focus');
      TemplateOrganizeModal.open();
      await h.sleep(30);
      list().style.maxHeight = '70px';
      const btn = defaultBtn('Interrupteur-Focus');
      btn.focus(); // amène le bouton dans la fenêtre de 70 px : c'est CE défilement-là qui doit survivre au redessin
      const scrollBefore = list().scrollTop;
      await clickEl(h, btn);
      await h.sleep(60);
      const active = document.activeElement;
      const result = {
        scrollBefore, scrollAfter: list().scrollTop,
        focusKey: active && active.dataset.focusKey, focusInModal: modal().contains(active),
      };
      active.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await h.sleep(30);
      result.closedByEscape = !modalOpen();
      list().style.maxHeight = '';
      await tidy(['Interrupteur-Focus'], [id]);
      const pass = scrollBefore > 0 && result.scrollAfter === scrollBefore && result.focusKey === 'folder-default:Interrupteur-Focus' && result.focusInModal && result.closedByEscape;
      return { pass, notes: JSON.stringify(result) };
    },
  });

  cases.push({
    id: 'organize_new_folder_default_switch_updates_its_own_state_row_and_the_tree_follows',
    description: 'L’interrupteur d’un dossier tout juste créé règle « replié par défaut » sur SA ligne d’état (la même, mise à jour sur place, jamais une seconde) ; la liste déroulante l’ouvre replié, puis déplié',
    run: async (h) => {
      TemplateOrganizeModal.open();
      await h.sleep(30);
      await withPrompt('Neuf-Replie', async () => { await clickEl(h, document.getElementById('template-organize-new-folder')); });
      await h.sleep(80);
      const first = stateRows('Neuf-Replie');
      const pressedAtStart = defaultBtn('Neuf-Replie').getAttribute('aria-pressed');
      await clickEl(h, defaultBtn('Neuf-Replie'));
      await h.sleep(120);
      const collapsed = stateRows('Neuf-Replie');
      const pressedAfter = defaultBtn('Neuf-Replie').getAttribute('aria-pressed');
      TemplateOrganizeModal.close();
      await openTreePopup(h);
      const treeCollapsed = treeFolder('Neuf-Replie').getAttribute('aria-expanded');
      await closeTree(h);
      TemplateOrganizeModal.open();
      await h.sleep(30);
      await clickEl(h, defaultBtn('Neuf-Replie'));
      await h.sleep(120);
      const expanded = stateRows('Neuf-Replie');
      TemplateOrganizeModal.close();
      await openTreePopup(h);
      const treeExpanded = treeFolder('Neuf-Replie').getAttribute('aria-expanded');
      await closeTree(h);
      await dropStateRows();
      const pass = first.length === 1 && !first[0].r && pressedAtStart === 'false'
        && collapsed.length === 1 && collapsed[0].id === first[0].id && collapsed[0].r === true && pressedAfter === 'true' && treeCollapsed === 'false'
        && expanded.length === 1 && expanded[0].id === first[0].id && expanded[0].r === false && treeExpanded === 'true';
      return { pass, notes: JSON.stringify({ first, pressedAtStart, collapsed, pressedAfter, treeCollapsed, expanded, treeExpanded }) };
    },
  });

  cases.push({
    id: 'organize_folder_default_toggle_adds_missing_column_once_before_writing',
    description: 'Document créé avant cette fonction (colonne Replie absente) : le premier clic ajoute la colonne UNE fois, AVANT d’écrire la ligne d’état (sinon Grist annule tout) ; les clics suivants ne la rajoutent pas',
    run: async (h) => {
      const id = await fileInto(h, 'Interrupteur - Migration', 'Interrupteur-Migration');
      stub().dropColumn(TABLE, 'Replie');
      await TemplatePreferences.loadForCurrentUser(); // relit le schéma : la colonne manque
      const addColumnBefore = stub().countActions('AddVisibleColumn', TABLE);
      const logStart = stub().getActionLog().length;
      TemplateOrganizeModal.open();
      await h.sleep(30);
      await clickEl(h, defaultBtn('Interrupteur-Migration'));
      await h.sleep(200);
      const log = stub().getActionLog().slice(logStart).filter((a) => a[1] === TABLE);
      const idxColumn = log.findIndex((a) => a[0] === 'AddVisibleColumn' && a[2] === 'Replie');
      const idxRecord = log.findIndex((a) => a[0] === 'AddRecord' && a[3] && a[3].ModeleId === 0);
      await clickEl(h, defaultBtn('Interrupteur-Migration'));
      await h.sleep(200);
      const columnAddsTotal = stub().countActions('AddVisibleColumn', TABLE) - addColumnBefore;
      const columnPresent = 'Replie' in stub().state.rows[TABLE];
      const rows = stateRows('Interrupteur-Migration');
      await tidy(['Interrupteur-Migration'], [id]);
      const pass = idxColumn !== -1 && idxRecord !== -1 && idxColumn < idxRecord && columnAddsTotal === 1 && columnPresent && rows.length === 1;
      return { pass, notes: JSON.stringify({ idxColumn, idxRecord, columnAddsTotal, columnPresent, rows }) };
    },
  });

  cases.push({
    id: 'organize_folder_default_rapid_clicks_write_one_row_and_end_on_the_last_state',
    description: 'Trois clics rapides sur le même interrupteur (avant la réponse de Grist) n’écrivent qu’UNE ligne d’état pour ce dossier et finissent sur le dernier état',
    run: async (h) => {
      const id = await fileInto(h, 'Interrupteur - Rafale', 'Interrupteur-Rafale');
      TemplateOrganizeModal.open();
      await h.sleep(30);
      for (let i = 0; i < 3; i++) defaultBtn('Interrupteur-Rafale').click(); // bouton redessiné entre deux clics, comme un vrai double-clic
      await h.sleep(300);
      const rows = stateRows('Interrupteur-Rafale');
      const pressed = defaultBtn('Interrupteur-Rafale').getAttribute('aria-pressed');
      const cached = TemplatePreferences.isFolderCollapsed('Interrupteur-Rafale');
      await tidy(['Interrupteur-Rafale'], [id]);
      const pass = rows.length === 1 && rows[0].r === true && pressed === 'true' && cached === true;
      return { pass, notes: JSON.stringify({ rows, pressed, cached }) };
    },
  });

  cases.push({
    id: 'organize_folder_default_toggle_reverts_when_grist_refuses_the_write',
    description: 'Si Grist refuse l’écriture, l’interrupteur revient à l’état confirmé (pas d’état affiché qui ne serait jamais enregistré) et aucune ligne n’est créée',
    run: async (h) => {
      const id = await fileInto(h, 'Interrupteur - Refus', 'Interrupteur-Refus');
      TemplateOrganizeModal.open();
      await h.sleep(30);
      const api = grist.docApi, original = api.applyUserActions;
      const quiet = console.error; console.error = () => {};
      api.applyUserActions = async (actions) => {
        if (actions.some((a) => a[1] === TABLE && a[3] && a[3].ModeleId === 0)) throw new Error('refus simulé');
        return original.call(api, actions);
      };
      let result;
      try {
        await clickEl(h, defaultBtn('Interrupteur-Refus'));
        await h.sleep(150);
        result = { pressed: defaultBtn('Interrupteur-Refus').getAttribute('aria-pressed'), cached: TemplatePreferences.isFolderCollapsed('Interrupteur-Refus'), rows: stateRows('Interrupteur-Refus').length };
      } finally {
        api.applyUserActions = original;
        console.error = quiet;
      }
      await tidy(['Interrupteur-Refus'], [id]);
      const pass = result.pressed === 'false' && result.cached === false && result.rows === 0;
      return { pass, notes: JSON.stringify(result) };
    },
  });

  cases.push({
    id: 'organize_folder_default_toggle_glyphs_differ_by_state_and_from_pin_and_caret_and_are_not_squeezed',
    description: 'Une icône = une fonction : les deux états de l’interrupteur ont chacun un tracé propre, différent de la punaise et de l’étoile ; glyphe rendu à 16 px, sans le padding natif du <button> qui l’écraserait',
    run: async (h) => {
      const id = await fileInto(h, 'Interrupteur - Tracés', 'Interrupteur-Traces');
      TemplateOrganizeModal.open();
      await h.sleep(30);
      const maskOf = (el, pseudo) => { const cs = getComputedStyle(el, pseudo); return cs.maskImage && cs.maskImage !== 'none' ? cs.maskImage : cs.webkitMaskImage; };
      const btnA = defaultBtn('Interrupteur-Traces');
      const expandedMask = maskOf(btnA, '::before');
      const size = { w: getComputedStyle(btnA, '::before').width, h: getComputedStyle(btnA, '::before').height, padding: getComputedStyle(btnA).paddingLeft };
      await clickEl(h, btnA);
      await h.sleep(60);
      const collapsedMask = maskOf(defaultBtn('Interrupteur-Traces'), '::before');
      await openFolderInTree(h, 'Interrupteur-Traces');
      const pinMask = maskOf(rowByName('Interrupteur - Tracés').querySelector('.tts-pin-btn'), '::before');
      const starMask = maskOf(rowByName('Interrupteur - Tracés').querySelector('.tts-star-btn'), '::before');
      const masks = [expandedMask, collapsedMask, pinMask, starMask];
      const allDefined = masks.every((m) => !!m && m !== 'none');
      const allDistinct = new Set(masks).size === masks.length;
      await tidy(['Interrupteur-Traces'], [id]);
      const pass = allDefined && allDistinct && size.w === '16px' && size.h === '16px' && size.padding === '0px';
      return { pass, notes: JSON.stringify({ allDefined, allDistinct, size }) };
    },
  });

  // --- Fenêtre basse (29/09, Antoine : « la fenêtre se cale sur l'écran ») : à 700x400 la fenêtre faisait 568 px de haut et débordait de 84 px en haut (titre
  // coupé) et en bas (« Fermer » hors de l'écran). Le harnais tourne à 1400x1000 : on ramène l'overlay (position: fixed) à 300 px de haut, ce qui est exactement
  // ce que fait un panneau bas pour la fenêtre, et on mesure la géométrie réelle (getBoundingClientRect, elementFromPoint), pas un attribut CSS. ---
  cases.push({
    id: 'organize_modal_fits_a_short_window_title_and_close_reachable_and_new_folder_row_in_view',
    description: 'Dans une fenêtre basse (overlay de 300 px), la fenêtre « Organiser mes documents » tient entièrement (titre et « Fermer » atteignables au clic), seule la liste défile, et un dossier tout juste créé est ramené en vue',
    run: async (h) => {
      const ids = [await fileInto(h, 'Fenêtre basse - Modèle 1', 'Fenetre-Basse'), await fileInto(h, 'Fenêtre basse - Modèle 2', 'Fenetre-Basse')];
      const overlay = modal();
      overlay.style.bottom = 'auto';
      overlay.style.height = '300px';
      const restore = () => { overlay.style.bottom = ''; overlay.style.height = ''; };
      try {
        TemplateOrganizeModal.open();
        await h.sleep(40);
        const box = (el) => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom) }; };
        const content = box(overlay.querySelector('.template-organize-modal-content'));
        const title = box(overlay.querySelector('h3'));
        const closeBtn = document.getElementById('template-organize-close');
        const cr = closeBtn.getBoundingClientRect();
        const closeHit = document.elementFromPoint(cr.left + cr.width / 2, cr.top + cr.height / 2) === closeBtn;
        const listEl = list();
        const listState = { client: listEl.clientHeight, scroll: listEl.scrollHeight };
        await withPrompt('Fenetre-Basse-Nouveau', async () => { await clickEl(h, document.getElementById('template-organize-new-folder')); });
        const created = folderRowByLabel('Fenetre-Basse-Nouveau');
        const pr = created && created.getBoundingClientRect(), lr = list().getBoundingClientRect();
        const createdInView = !!pr && pr.top >= lr.top - 1 && pr.bottom <= lr.bottom + 1;
        await clickEl(h, closeBtn);
        const closed = !modalOpen();
        const result = { content, title, closeHit, listState, createdInView, closed };
        await tidy([], ids);
        const pass = content.top >= 0 && content.bottom <= 300 && title.top >= 0 && closeHit
          && listState.client >= 72 && listState.scroll > listState.client && createdInView && closed;
        return { pass, notes: JSON.stringify(result) };
      } finally {
        restore();
        TemplateOrganizeModal.close();
      }
    },
  });

  // --- L'étoile « modèle par défaut au démarrage du widget » sur chaque ligne de la fenêtre (demande du 2026-10-12 : « dans la dropdown et dans le menu d'organisation des modèles,
  // en essayant de préciser son rôle pour que ça soit clair »). Même bouton que dans la liste déroulante (TemplateTreeSelect.defaultMarks), mêmes règles : dev-tests/scenarios-template-tree.js. ---
  const starIn = (row) => row && row.querySelector('.tts-star-btn');
  const flaggedIds = () => { const rows = stub().state.rows.Publipostage_Modeles; return rows.id.filter((_, i) => rows.EstParDefaut[i]).map(String); };
  const toolbarStarOn = () => document.getElementById('btn-set-default-template').classList.contains('is-default');
  const optionText = (id) => { const o = Array.from(document.getElementById('template-select').options).find((x) => String(x.value) === String(id)); return o ? o.textContent : null; };
  // Les UpdateRecord envoyés à la table des modèles pendant `fn`.
  async function countModelWrites(fn) {
    const original = grist.docApi.applyUserActions;
    let n = 0;
    grist.docApi.applyUserActions = function (actions) { n += actions.filter((a) => a[0] === 'UpdateRecord' && a[1] === 'Publipostage_Modeles').length; return original.apply(this, arguments); };
    try { await fn(); } finally { grist.docApi.applyUserActions = original; }
    return n;
  }

  cases.push({
    id: 'organize_row_star_sets_moves_and_clears_the_default_keeping_window_toolbar_and_dropdown_in_step',
    description: 'L’étoile d’une ligne de « Organiser mes documents » pose, déplace puis retire le modèle par défaut du document : la fenêtre reste ouverte, la ligne qui le porte dit « au démarrage », le bouton réel de la liste et l’étoile de la barre suivent, le modèle ouvert ne change pas',
    run: async (h) => {
      const idA = await createTemplate(h, 'Organiser étoile - A');
      const idB = await createTemplate(h, 'Organiser étoile - B'); // B reste le modèle ouvert
      await Templates.setDefault(null);
      // La barre d'abord : son étoile pose B, la fenêtre doit le montrer.
      await h.clickButton('btn-set-default-template');
      await h.sleep(150);
      TemplateOrganizeModal.open();
      await h.sleep(40);
      const read = () => ({
        open: modalOpen(), selected: String(document.getElementById('template-select').value),
        noteA: !!rowFor(idA).querySelector('.tts-default-note'), noteB: !!rowFor(idB).querySelector('.tts-default-note'),
        pressedA: starIn(rowFor(idA)).getAttribute('aria-pressed'), pressedB: starIn(rowFor(idB)).getAttribute('aria-pressed'),
        flags: flaggedIds(), toolbarStar: toolbarStarOn(), optionA: optionText(idA), optionB: optionText(idB),
      });
      const fromToolbar = read();
      await clickEl(h, starIn(rowFor(idA))); await h.sleep(300);
      const afterA = read();
      await clickEl(h, starIn(rowFor(idB))); await h.sleep(300);
      const afterB = read();
      await clickEl(h, starIn(rowFor(idB))); await h.sleep(300);
      const cleared = read();
      TemplateOrganizeModal.close();
      const pass = fromToolbar.flags.join() === String(idB) && fromToolbar.noteB && !fromToolbar.noteA && fromToolbar.pressedB === 'true' && fromToolbar.toolbarStar
        && afterA.flags.join() === String(idA) && afterA.noteA && !afterA.noteB && afterA.pressedA === 'true' && afterA.pressedB === 'false' && afterA.open && !afterA.toolbarStar
        && afterA.optionA === 'Organiser étoile - A ★' && afterA.optionB === 'Organiser étoile - B' && afterA.selected === String(idB)
        && afterB.flags.join() === String(idB) && afterB.noteB && !afterB.noteA && afterB.toolbarStar && afterB.open && afterB.optionB === 'Organiser étoile - B ★'
        && cleared.flags.length === 0 && !cleared.noteA && !cleared.noteB && !cleared.toolbarStar && cleared.open && cleared.selected === String(idB);
      return { pass, notes: JSON.stringify({ fromToolbar, afterA, afterB, cleared }) };
    },
  });

  cases.push({
    id: 'organize_row_star_writes_one_batch_and_the_row_keeps_its_place_in_the_row',
    description: 'Le ★ d’une ligne passe par UN lot (l’ancien est repassé à faux avec le nouveau), et sur la ligne l’ordre est : nom, « au démarrage » (seulement sur le défaut), étoile, punaise, « Déplacer vers… »',
    run: async (h) => {
      const idA = await createTemplate(h, 'Organiser lot - A');
      const idB = await createTemplate(h, 'Organiser lot - B');
      await Templates.setDefault(idA);
      TemplateOrganizeModal.open();
      await h.sleep(40);
      const order = (row) => ['.t', '.tts-default-note', '.tts-star-btn', '.tts-pin-btn', '.tom-move-btn']
        .map((sel) => { const e = row.querySelector(sel); return e ? Array.from(row.querySelectorAll('*')).indexOf(e) : -1; });
      const increasing = (list) => list.filter((i) => i >= 0).every((v, i, all) => i === 0 || v > all[i - 1]);
      const orderA = order(rowFor(idA)), orderB = order(rowFor(idB));
      const batches = [];
      const original = grist.docApi.applyUserActions;
      grist.docApi.applyUserActions = function (actions) { batches.push(actions.filter((a) => a[0] === 'UpdateRecord' && a[1] === 'Publipostage_Modeles').length); return original.apply(this, arguments); };
      try { await clickEl(h, starIn(rowFor(idB))); await h.sleep(300); } finally { grist.docApi.applyUserActions = original; }
      const flagsAfter = flaggedIds();
      await clickEl(h, starIn(rowFor(idB))); await h.sleep(300);
      TemplateOrganizeModal.close();
      const pass = orderA[1] >= 0 && orderB[1] === -1 && increasing(orderA) && increasing(orderB) && orderA[2] >= 0 && orderB[2] >= 0 && orderA[3] >= 0 && orderA[4] >= 0
        && batches.join() === '2' && flagsAfter.join() === String(idB) && flaggedIds().length === 0;
      return { pass, notes: JSON.stringify({ orderA, orderB, batches, flagsAfter }) };
    },
  });

  cases.push({
    id: 'organize_row_star_is_greyed_for_an_email_and_a_click_writes_nothing',
    description: 'Un email porte l’étoile grisée (jamais retirée) avec l’info-bulle qui dit pourquoi ; un clic ne marque rien, la fenêtre reste ouverte et l’étoile d’un modèle document, elle, est active',
    run: async (h) => {
      const idMail = await createTemplate(h, 'Organiser étoile - Email', 'email');
      const idDoc = await createTemplate(h, 'Organiser étoile - Document');
      await Templates.setDefault(null);
      TemplateOrganizeModal.open();
      await h.sleep(40);
      const mailStar = starIn(rowFor(idMail)), docStar = starIn(rowFor(idDoc));
      const seen = {
        there: !!mailStar, disabled: mailStar.classList.contains('is-disabled'), aria: mailStar.getAttribute('aria-disabled'), pressed: mailStar.getAttribute('aria-pressed'), title: mailStar.title,
        docUsable: !docStar.classList.contains('is-disabled') && !docStar.hasAttribute('aria-disabled'),
      };
      const writes = await countModelWrites(async () => { await clickEl(h, mailStar); await h.sleep(250); });
      const after = { open: modalOpen(), flags: flaggedIds(), note: !!rowFor(idMail).querySelector('.tts-default-note') };
      TemplateOrganizeModal.close();
      const pass = seen.there && seen.disabled && seen.aria === 'true' && seen.pressed === 'false' && seen.title === I18n.t('templateTree.default.unavailableTip') && seen.docUsable
        && writes === 0 && after.open && after.flags.length === 0 && !after.note;
      return { pass, notes: JSON.stringify({ seen, writes, after }) };
    },
  });

  cases.push({
    id: 'organize_row_star_locks_when_rights_turn_read_only_after_the_window_drew',
    description: 'Les droits passent en lecture seule fenêtre ouverte : un clic sur l’étoile n’écrit rien, et la ligne se redessine avec l’étoile grisée ; avec les droits revenus elle fonctionne de nouveau',
    run: async (h) => {
      const id = await createTemplate(h, 'Organiser étoile - Droits');
      await Templates.setDefault(null);
      TemplateOrganizeModal.open();
      await h.sleep(40);
      const savedRights = AccessRights.get;
      let writes, locked, again;
      try {
        AccessRights.get = () => ({ readOnly: true, canExport: false, canComment: false });
        writes = await countModelWrites(async () => { await clickEl(h, starIn(rowFor(id))); await h.sleep(300); });
        locked = { disabled: starIn(rowFor(id)).classList.contains('is-disabled'), aria: starIn(rowFor(id)).getAttribute('aria-disabled'), flags: flaggedIds().length };
      } finally { AccessRights.get = savedRights; }
      TemplateOrganizeModal.close();
      TemplateOrganizeModal.open();
      await h.sleep(40);
      await clickEl(h, starIn(rowFor(id))); await h.sleep(300);
      again = { flags: flaggedIds().join(), disabled: starIn(rowFor(id)).classList.contains('is-disabled') };
      await clickEl(h, starIn(rowFor(id))); await h.sleep(300);
      TemplateOrganizeModal.close();
      const pass = writes === 0 && locked.disabled && locked.aria === 'true' && locked.flags === 0 && again.flags === String(id) && !again.disabled && flaggedIds().length === 0;
      return { pass, notes: JSON.stringify({ writes, locked, again }) };
    },
  });

  cases.push({
    id: 'organize_row_star_keeps_the_keyboard_focus_on_its_row_after_the_redraw_in_every_view',
    description: 'Étoile activée au clavier : après le redessin de la fenêtre le focus revient sur CETTE étoile - dans le dossier ouvert comme dans « Épinglés », où le même document se retrouve',
    run: async (h) => {
      const id = await createTemplate(h, 'Organiser étoile - Focus');
      await Templates.setDefault(null);
      await TemplatePreferences.setPinned(id, true);
      TemplateOrganizeModal.open();
      await h.sleep(40);
      const rows = Array.from(list().querySelectorAll('[data-template-id="' + id + '"]'));
      const key = rows.length === 1 && starIn(rows[0]).dataset.focusKey;
      starIn(rows[0]).focus();
      await clickEl(h, starIn(rows[0]));
      await h.sleep(300);
      const inList = list().contains(document.activeElement);
      const sameStar = document.activeElement === starIn(rowFor(id)) && document.activeElement.dataset.focusKey === key;
      await clickEl(h, document.querySelector('#template-organize-tree [data-view="pinned"]'));
      await h.sleep(30);
      const pinnedStar = starIn(rowFor(id));
      pinnedStar.focus();
      await clickEl(h, pinnedStar);
      await h.sleep(300);
      const sameInPinned = document.activeElement === starIn(rowFor(id)) && modal().contains(document.activeElement);
      TemplateOrganizeModal.close();
      await TemplatePreferences.setPinned(id, false);
      const pass = rows.length === 1 && !!key && inList && sameStar && sameInPinned && flaggedIds().length === 0;
      return { pass, notes: JSON.stringify({ rows: rows.length, key, inList, sameStar, sameInPinned, flags: flaggedIds() }) };
    },
  });

  // La légende est écrite dans la langue de la page : le cas se joue en français, puis dans une seconde page qui démarre en anglais (la copie `lang: 'en'`).
  // Depuis le 08/12 elle est la seconde ligne de la barre d'information du bas (celle qui dit aussi ce qui est choisi), et son texte est plus court pour tenir sur 700 px.
  const legendCase = {
    id: 'organize_legend_explains_the_default_star_in_both_languages_and_clears_the_close_button',
    description: 'La barre du bas dit le rôle de l’étoile (« s’ouvre au démarrage, pour tout ce document Grist. Un seul à la fois. »), avec la même icône que les lignes, dans la langue de la page, avec ou sans ligne choisie ; elle reste dans la fenêtre et ne recouvre pas « Fermer »',
    run: async (h) => {
      TemplateOrganizeModal.open();
      await h.sleep(40);
      const legendOf = () => document.querySelector('#template-organize-info .l2');
      const legend = legendOf();
      const glyph = legend && legend.querySelector('.tts-star-glyph');
      const closeBtn = document.getElementById('template-organize-close');
      const content = modal().querySelector('.template-organize-modal-content');
      const geometry = () => {
        const l = legendOf().getBoundingClientRect(), c = closeBtn.getBoundingClientRect(), box = content.getBoundingClientRect();
        return { inside: l.left >= box.left - 1 && l.right <= box.right + 1 && l.bottom <= box.bottom + 1 && l.top >= box.top - 1, clear: l.right <= c.left + 1, shown: l.width > 40 && l.height > 8 };
      };
      const mask = glyph && getComputedStyle(glyph).maskImage && getComputedStyle(glyph).maskImage !== 'none' ? getComputedStyle(glyph).maskImage : (glyph && getComputedStyle(glyph).webkitMaskImage);
      const rowMask = (() => { const s = document.querySelector('#template-organize-list .tts-star-btn'); if (!s) return null; const cs = getComputedStyle(s, '::before'); return cs.maskImage && cs.maskImage !== 'none' ? cs.maskImage : cs.webkitMaskImage; })();
      const lang = I18n.getLang();
      const here = { text: legend.textContent.trim(), geo: geometry() };
      // Une ligne choisie change la première ligne de la barre, pas la légende.
      const firstRow = list().querySelector('[data-key]');
      if (firstRow) { await clickEl(h, firstRow); await h.sleep(30); }
      const chosen = { text: legendOf().textContent.trim(), geo: geometry() };
      TemplateOrganizeModal.close();
      const ok = (x) => x.geo.inside && x.geo.clear && x.geo.shown;
      const wording = lang === 'en'
        ? /at startup/.test(here.text) && /whole Grist document/.test(here.text)
        : /au démarrage/.test(here.text) && /tout ce document Grist/.test(here.text) && /Un seul/.test(here.text);
      const pass = !!legend && !!glyph && !!mask && mask !== 'none' && (!rowMask || mask === rowMask)
        && here.text === I18n.t('organize.modal.defaultLegend') && chosen.text === here.text && wording && ok(here) && ok(chosen);
      return { pass, notes: JSON.stringify({ lang, here, chosen, hasMask: !!mask, sameAsRows: !rowMask || mask === rowMask }) };
    },
  };
  cases.push(legendCase);
  cases.push(Object.assign({}, legendCase, {
    id: 'organize_legend_explains_the_default_star_in_english_on_a_page_that_starts_in_english',
    lang: 'en',
    description: 'Page qui démarre en anglais : la légende de l’étoile dit « at startup », « whole Grist document », avec la même icône que les lignes, et ne recouvre pas « Fermer »',
  }));

  // Demande d'Antoine du 21/10 (« dans la drop down de choix des modèles, coloré l'icone comme dans gfs »), reprise le 08/12 pour « Organiser mes documents » (« avec leur couleur et icône comme GFS ») : la fenêtre est
  // l'explorateur de GFS, l'icône ET la pastille d'un document prennent la couleur de sa sorte (jetons de css/style.css : --t-doc, --t-grid, --t-slides, --t-email avec leur encre, leur fond et leur trait) ; le mot de
  // la sorte est dans la pastille (la couleur ne dit jamais seule) ; un dossier, un type grisé, restent neutres. Les couleurs attendues sont écrites ici et non lues dans la feuille.
  cases.push({
    id: 'organize_kind_icons_and_pills_take_the_colour_gfs_gives_them_and_greyed_rows_have_none',
    description: 'Dans « Organiser mes documents », l’icône et la pastille d’un document bleu, d’un e-mail violet, d’un macro-modèle neutre aux trois feuilles bleue, verte et orange prennent leur couleur (clair et sombre), la pastille dit le mot de la sorte ; le dossier reste neutre, une ligne grisée n’a aucune couleur ; la liste déroulante garde la sienne',
    run: async (h) => {
      const WANT = {
        light: { document: 'rgb(47, 111, 237)', documentInk: 'rgb(37, 88, 196)', documentSoft: 'rgb(232, 240, 254)', email: 'rgb(122, 63, 196)', emailInk: 'rgb(114, 67, 165)', emailSoft: 'rgb(243, 237, 254)', sheets: ['rgb(47, 111, 237)', 'rgb(46, 125, 50)', 'rgb(199, 96, 10)'] },
        dark: { document: 'rgb(91, 145, 245)', documentInk: 'rgb(116, 163, 247)', documentSoft: 'rgb(36, 50, 75)', email: 'rgb(183, 148, 246)', emailInk: 'rgb(200, 165, 251)', emailSoft: 'rgb(49, 39, 65)', sheets: ['rgb(91, 145, 245)', 'rgb(108, 197, 122)', 'rgb(240, 147, 62)'] },
      };
      const html = document.documentElement;
      const previousTheme = html.getAttribute('data-theme');
      const colourOf = (el) => getComputedStyle(el).color;
      const idDoc = await createTemplate(h, 'Organiser - Icône document');
      const idMail = await createTemplate(h, 'Organiser - Icône email', 'email');
      const folderId = await createTemplate(h, 'Organiser - Dans un dossier');
      await TemplatePreferences.setFolder(folderId, 'Organiser-Couleurs');
      TemplateOrganizeModal.open();
      await h.sleep(40);
      const seen = {};
      const probes = [];
      // Les sortes qu'un faux Grist neuf ne porte pas (grille, présentation) : une ligne posée dans la liste le temps de la mesure, avec l'attribut que la fenêtre leur donne.
      const probe = (fam) => { const row = document.createElement('div'); row.className = 'ls-row'; row.dataset.fam = fam; row.innerHTML = '<div class="nm"><span class="ic-probe"></span></div><div class="ty"><span class="pill">x</span></div>'; list().appendChild(row); probes.push(row); return row; };
      const grid = probe('grid'), slides = probe('slides'), macro = probe('macro');
      try {
        for (const theme of ['light', 'dark']) {
          html.setAttribute('data-theme', theme);
          const doc = rowFor(idDoc), mail = rowFor(idMail), folder = folderRowByLabel('Organiser-Couleurs');
          const pill = (row) => { const cs = getComputedStyle(row.querySelector('.pill')); return { ink: cs.color, soft: cs.backgroundColor, line: cs.borderTopColor }; };
          seen[theme] = {
            docIcon: colourOf(doc.querySelector('.nm .ic')), docPill: pill(doc), docWord: doc.querySelector('.pill').textContent,
            mailIcon: colourOf(mail.querySelector('.nm .ic')), mailPill: pill(mail), mailWord: mail.querySelector('.pill').textContent,
            folderIcon: colourOf(folder.querySelector('.nm .ic')), folderPillSoft: getComputedStyle(folder.querySelector('.pill')).backgroundColor,
            folderKept: !folder.dataset.fam,
            gridInk: pill(grid).ink, slidesInk: pill(slides).ink,
            macroSheets: ['--mc-1', '--mc-2', '--mc-3'].map((v) => { const sw = document.createElement('span'); sw.style.color = getComputedStyle(macro).getPropertyValue(v).trim(); document.body.appendChild(sw); const c = getComputedStyle(sw).color; sw.remove(); return c; }),
            macroPillSoft: pill(macro).soft,
          };
        }
      } finally {
        html.setAttribute('data-theme', 'light');
        probes.forEach((row) => row.remove());
        if (previousTheme === null) html.removeAttribute('data-theme'); else html.setAttribute('data-theme', previousTheme);
      }
      const dropdownBlue = await (async () => {
        TemplateOrganizeModal.close();
        await openTreePopup(h);
        const c = colourOf(popup().querySelector('.tts-row-leaf[data-template-id="' + idDoc + '"] .tts-icon'));
        popup().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        return c;
      })();
      const tokens = { light: { grid: 'rgb(31, 106, 36)', slides: 'rgb(154, 74, 5)' }, dark: { grid: 'rgb(143, 214, 148)', slides: 'rgb(255, 176, 107)' } };
      const right = (theme) => {
        const x = seen[theme], w = WANT[theme];
        return x.docIcon === w.document && x.docPill.ink === w.documentInk && x.docPill.soft === w.documentSoft && x.docWord === I18n.t('organize.modal.kind.document')
          && x.mailIcon === w.email && x.mailPill.ink === w.emailInk && x.mailPill.soft === w.emailSoft && x.mailWord === I18n.t('organize.modal.kind.email')
          && x.folderKept && x.folderIcon !== w.document && x.folderIcon !== w.email && x.gridInk === tokens[theme].grid && x.slidesInk === tokens[theme].slides
          && x.macroSheets.join() === w.sheets.join();
      };
      await TemplatePreferences.setFolder(folderId, '');
      await tidy([], [idDoc, idMail, folderId]);
      const pass = right('light') && right('dark') && dropdownBlue === WANT.light.document;
      return { pass, notes: JSON.stringify({ seen, dropdownBlue }) };
    },
  });

  // Une ligne d'un type que le widget n'ouvre pas : grisée, jamais retirée, sans couleur, avec sa raison, un cadenas et ses gestes de rangement ; elle ne devient jamais le document par défaut.
  cases.push({
    id: 'organize_a_row_of_a_type_the_widget_cannot_open_is_greyed_with_its_reason_and_keeps_its_arrangement_gestures',
    description: 'Un document d’un type que le widget ne sait pas ouvrir reste dans la liste, grisé : sans couleur de sorte, avec un cadenas et sa raison à côté du nom (et dans l’info-bulle de la ligne), l’étoile grisée, l’épingle et « Déplacer vers… » présents ; la présentation d’une extension éteinte garde son icône',
    run: async (h) => {
      const id = await createTemplate(h, 'Organiser - Type inconnu');
      const stored = Templates.byId(id);
      const savedType = stored.typeModele;
      stored.typeModele = 'type-futur';
      TemplateOrganizeModal.refresh();
      TemplateOrganizeModal.open();
      await h.sleep(40);
      const row = rowFor(id);
      const seen = row && {
        grey: row.classList.contains('lk') && row.getAttribute('aria-disabled') === 'true' && !row.dataset.fam,
        reason: row.querySelector('.why') && row.querySelector('.why').textContent, lock: !!row.querySelector('.nm .lk-ic'), title: row.title,
        pill: row.querySelector('.pill').textContent, pillSoft: getComputedStyle(row.querySelector('.pill')).backgroundColor, rowSoft: getComputedStyle(row).backgroundColor,
        star: starIn(row).classList.contains('is-disabled'), pin: !!row.querySelector('.tts-pin-btn'), move: !!row.querySelector('.tom-move-btn'),
      };
      const mutedColour = (() => { const sw = document.createElement('span'); sw.style.color = 'var(--text-muted)'; document.body.appendChild(sw); const c = getComputedStyle(sw).color; sw.remove(); return c; })();
      const nameMuted = row && getComputedStyle(row.querySelector('.t')).color === mutedColour;
      stored.typeModele = savedType;
      TemplateOrganizeModal.close();
      await tidy([], [id]);
      const pass = !!seen && seen.grey && seen.reason === Templates.unavailableText('type-futur') && seen.reason.length > 0 && seen.lock && seen.title === seen.reason
        && seen.pill === I18n.t('organize.modal.kind.other') && seen.pillSoft !== 'rgb(232, 240, 254)' && seen.star && seen.pin && seen.move && nameMuted;
      return { pass, notes: JSON.stringify({ seen, nameMuted }) };
    },
  });

  // --- Consigne 072 (17/11) : GFS range aussi dans la table des préférences. « Organiser mes documents » montre un dossier qui n'a que sa ligne d'état (ModeleId 0, ce que GFS
  // écrit pour « Nouveau dossier ») comme un dossier vide, relit la table à chaque ouverture (une ligne écrite par une autre connexion pendant que le widget est ouvert), et un
  // modèle s'y range comme dans les autres. « Une autre connexion » = des lignes écrites directement dans la table du stub, sans passer par le widget. ---
  cases.push({
    id: 'organize_shows_a_folder_with_only_its_state_row_rereads_at_opening_and_models_move_into_it',
    description: 'La fenêtre montre à l’ouverture un dossier créé vide par une autre connexion (sa seule ligne d’état), sans modèle dedans, avec son interrupteur « replié par défaut » qui met la MÊME ligne à jour ; il figure dans les dossiers proposés par « Déplacer vers… » ; un modèle s’y range (la ligne d’état reste seule) ; une recherche en cours ne montre que les modèles qui correspondent ; le widget n’écrit rien pour la relecture',
    run: async (h) => {
      const id = await createTemplate(h, 'Organiser vide - Modèle');
      await TemplatePreferences.loadForCurrentUser();
      if (!('Replie' in stub().state.rows[TABLE])) await stub().applyUserActions([['AddVisibleColumn', TABLE, 'Replie', { type: 'Bool', isFormula: false }]]);
      await stub().applyUserActions([['AddRecord', TABLE, null, { Utilisateur: '', ModeleId: 0, Epingle: false, Dossier: 'Organiser-Vide', Replie: false }]]);
      const writesBefore = stub().countActions('AddRecord', TABLE) + stub().countActions('UpdateRecord', TABLE);
      TemplateOrganizeModal.open();
      await h.sleep(150);
      const empty = folderRowByLabel('Organiser-Vide');
      const seen = {
        row: !!empty && empty.classList.contains('folder'),
        noModelInside: !!empty && !!empty.querySelector('.tom-folder-delete-btn') && treeRowFor('Organiser-Vide').querySelector('.cnt').textContent === '0',
        hasSwitch: !!defaultBtn('Organiser-Vide') && !!empty.querySelector('.tom-add-subfolder-btn'),
        proposed: TemplatePreferences.listFolders().includes('Organiser-Vide'),
        widgetWrote: stub().countActions('AddRecord', TABLE) + stub().countActions('UpdateRecord', TABLE) - writesBefore,
      };
      // Une recherche ne garde que les modèles qui correspondent : le dossier vide s'efface, puis revient.
      const search = document.getElementById('template-organize-search');
      search.value = 'Organiser vide';
      search.dispatchEvent(new Event('input', { bubbles: true }));
      await h.sleep(30);
      const duringSearch = !!folderRowByLabel('Organiser-Vide') ? 'montré' : 'caché';
      search.value = '';
      search.dispatchEvent(new Event('input', { bubbles: true }));
      await h.sleep(30);
      const afterSearch = !!folderRowByLabel('Organiser-Vide');
      // L'interrupteur met la ligne d'état de GFS à jour sur place, il n'en ajoute pas une seconde.
      await clickEl(h, defaultBtn('Organiser-Vide'));
      await h.sleep(60);
      const rowsAfterSwitch = stateRows('Organiser-Vide');
      // Un modèle se range dans le dossier vide ; la ligne d'état reste la seule pour ce dossier.
      await TemplateArrangement.moveTo(id, 'Organiser-Vide');
      TemplateOrganizeModal.refresh();
      await h.sleep(30);
      await openFolderInTree(h, 'Organiser-Vide');
      const moved = { inside: !!rowFor(id), folder: TemplatePreferences.getFolder(id), stateRows: stateRows('Organiser-Vide').length };
      await tidy(['Organiser-Vide'], [id]);
      const pass = seen.row && seen.noModelInside && seen.hasSwitch && seen.proposed && seen.widgetWrote === 0
        && duringSearch === 'caché' && afterSearch
        && rowsAfterSwitch.length === 1 && rowsAfterSwitch[0].r === true
        && moved.inside && moved.folder === 'Organiser-Vide' && moved.stateRows === 1;
      return { pass, notes: JSON.stringify({ seen, duringSearch, afterSearch, rowsAfterSwitch, moved }) };
    },
  });

  // --- L'explorateur de GFS (08/12, demande d'Antoine : « reprendre l'UI et l'UX de celle de GFS, même servie seule ») : volet des dossiers, fil d'Ariane, liste triable, vignettes, barre d'information. ---
  const rowsOf = () => Array.from(list().querySelectorAll('[data-key]'));
  const namesOf = () => rowsOf().map(labelOf);
  const search = async (h, text) => { const input = document.getElementById('template-organize-search'); input.value = text; input.dispatchEvent(new Event('input', { bubbles: true })); await h.sleep(40); };
  const key = (target, k, extra) => target.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, extra || {})));

  cases.push({
    id: 'organize_explorer_opens_on_all_documents_and_a_tree_click_a_double_click_and_the_crumbs_navigate',
    description: 'La fenêtre s’ouvre sur « Tous les documents » (la racine) ; un clic sur un dossier du volet montre son contenu (le fil d’Ariane le dit, le volet le marque), un double clic sur une ligne dossier l’ouvre, un clic sur le fil d’Ariane et Retour arrière remontent ; chaque dossier du volet dit combien de documents il contient',
    run: async (h) => {
      const id = await fileInto(h, 'Navigation - Un', 'Nav-Parent/Nav-Enfant');
      const idRoot = await createTemplate(h, 'Navigation - À la racine');
      TemplateOrganizeModal.open();
      await h.sleep(40);
      const opening = { crumbs: crumbsText(), current: treeRowFor('').getAttribute('aria-current') === 'true', rootHas: !!rowByName('Navigation - À la racine') && !!folderRowByLabel('Nav-Parent') && !rowByName('Navigation - Un') };
      const counts = { parent: treeRowFor('Nav-Parent').querySelector('.cnt').textContent, child: treeRowFor('Nav-Parent/Nav-Enfant').querySelector('.cnt').textContent };
      await openFolderInTree(h, 'Nav-Parent');
      const inParent = { crumbs: crumbsText(), current: treeRowFor('Nav-Parent').getAttribute('aria-current') === 'true', rootNotCurrent: treeRowFor('').getAttribute('aria-current') !== 'true', onlyChild: namesOf().join() === 'Nav-Enfant' };
      await clickEl(h, folderRowByLabel('Nav-Enfant'));
      const stillHere = crumbsText().endsWith('Nav-Parent') && folderRowByLabel('Nav-Enfant').getAttribute('aria-selected') === 'true';
      folderRowByLabel('Nav-Enfant').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
      await h.sleep(40);
      const inChild = { crumbs: crumbsText(), has: !!rowFor(id) };
      key(rowFor(id), 'Backspace');
      await h.sleep(40);
      const afterBackspace = crumbsText().endsWith('Nav-Parent') && !!folderRowByLabel('Nav-Enfant');
      await clickEl(h, document.querySelector('#template-organize-crumbs button'));
      await h.sleep(40);
      const atRoot = crumbsText() === 'Tous les documents' && !!rowFor(idRoot);
      TemplateOrganizeModal.close();
      await tidy([], [id, idRoot]);
      const pass = opening.crumbs === 'Tous les documents' && opening.current && opening.rootHas && counts.parent === '1' && counts.child === '1'
        && inParent.crumbs.endsWith('Nav-Parent') && inParent.crumbs.startsWith('Tous les documents') && inParent.current && inParent.rootNotCurrent && inParent.onlyChild
        && stillHere && inChild.crumbs.endsWith('Nav-Enfant') && inChild.has && afterBackspace && atRoot;
      return { pass, notes: JSON.stringify({ opening, counts, inParent, stillHere, inChild, afterBackspace, atRoot }) };
    },
  });

  cases.push({
    id: 'organize_list_sorts_by_each_column_and_folders_stay_first',
    description: 'Les trois titres de colonne trient la liste (Nom croissant puis décroissant, Type, Modifié le plus récent d’abord) en le disant (aria-sort) ; les dossiers restent en tête, triés par nom',
    run: async (h) => {
      const idA = await createTemplate(h, 'Tri - Alpha');
      const idZ = await createTemplate(h, 'Tri - Zèbre', 'email');
      const idM = await createTemplate(h, 'Tri - Milieu');
      await stub().applyUserActions([['AddRecord', TABLE, null, { Utilisateur: '', ModeleId: 0, Epingle: false, Dossier: 'Tri-Dossier' }]]);
      await TemplatePreferences.loadForCurrentUser();
      const dates = { [idA]: 1000, [idM]: 3000, [idZ]: 2000 };
      Object.entries(dates).forEach(([id, d]) => { Templates.byId(id).dateModif = d; });
      TemplateOrganizeModal.open();
      await h.sleep(40);
      const mine = () => namesOf().filter((n) => n.startsWith('Tri'));
      const header = (k) => list().querySelector('.ls-head .hd[data-sort="' + k + '"]');
      const sortState = () => ['nom', 'type', 'mod'].map((k) => header(k).getAttribute('aria-sort') || '-').join();
      const byName = { order: mine(), state: sortState() };
      await clickEl(h, header('nom')); await h.sleep(40);
      const byNameDesc = { order: mine(), state: sortState() };
      await clickEl(h, header('type')); await h.sleep(40);
      const byType = { order: mine(), state: sortState() };
      await clickEl(h, header('mod')); await h.sleep(40);
      const byDate = { order: mine(), state: sortState() };
      const foldersFirst = rowsOf().findIndex((r) => r.dataset.templateId) > rowsOf().findIndex((r) => r.dataset.folderPath === 'Tri-Dossier') && rowsOf()[0].dataset.folderPath !== undefined;
      await clickEl(h, header('mod')); await h.sleep(40);
      const byDateAsc = { order: mine() };
      TemplateOrganizeModal.close();
      await tidy([], [idA, idZ, idM]);
      const pass = byName.order.join() === 'Tri-Dossier,Tri - Alpha,Tri - Milieu,Tri - Zèbre' && byName.state === 'ascending,-,-'
        && byNameDesc.order.join() === 'Tri-Dossier,Tri - Zèbre,Tri - Milieu,Tri - Alpha' && byNameDesc.state === 'descending,-,-'
        && byType.order.join() === 'Tri-Dossier,Tri - Alpha,Tri - Milieu,Tri - Zèbre' && byType.state === '-,ascending,-'
        && byDate.order.join() === 'Tri-Dossier,Tri - Milieu,Tri - Zèbre,Tri - Alpha' && byDate.state === '-,-,descending'
        && foldersFirst && byDateAsc.order.join() === 'Tri-Dossier,Tri - Alpha,Tri - Zèbre,Tri - Milieu';
      return { pass, notes: JSON.stringify({ byName, byNameDesc, byType, byDate, foldersFirst, byDateAsc }) };
    },
  });

  cases.push({
    id: 'organize_tiles_view_shows_the_same_documents_with_the_same_gestures',
    description: 'Le bouton « Vignettes » montre les mêmes dossiers et documents en vignettes (nom, mot de la sorte, couleur), avec l’étoile, l’épingle, « Déplacer vers… » et le glisser-déposer ; « Liste » revient ; le choix est dit (aria-pressed) et tient quand on ouvre un dossier',
    run: async (h) => {
      const id = await createTemplate(h, 'Vignettes - Document');
      const idIn = await fileInto(h, 'Vignettes - Rangé', 'Vignettes-Dossier');
      TemplateOrganizeModal.open();
      await h.sleep(40);
      const tilesBtn = document.getElementById('template-organize-display-tiles'), listBtn = document.getElementById('template-organize-display-list');
      await clickEl(h, tilesBtn);
      const tile = rowFor(id);
      const seen = {
        grid: !!list().querySelector('.th-grid'), noHead: !list().querySelector('.ls-head'), pressed: [tilesBtn.getAttribute('aria-pressed'), listBtn.getAttribute('aria-pressed')].join(),
        tile: !!tile && tile.classList.contains('th') && labelOf(tile) === 'Vignettes - Document' && tile.querySelector('.tt').textContent.includes(I18n.t('organize.modal.kind.document')),
        gestures: !!tile && !!tile.querySelector('.tts-star-btn') && !!tile.querySelector('.tts-pin-btn') && !!tile.querySelector('.tom-move-btn'),
        folderTile: !!folderRowByLabel('Vignettes-Dossier') && folderRowByLabel('Vignettes-Dossier').classList.contains('th'),
      };
      await simulateDragDrop(h, tile, folderRowByLabel('Vignettes-Dossier'));
      const dropped = TemplatePreferences.getFolder(id) === 'Vignettes-Dossier';
      await openFolderInTree(h, 'Vignettes-Dossier');
      const keptInFolder = !!list().querySelector('.th-grid') && !!rowFor(id) && !!rowFor(idIn);
      await clickEl(h, listBtn);
      const back = { rows: !!list().querySelector('.ls-head') && !list().querySelector('.th-grid'), pressed: [tilesBtn.getAttribute('aria-pressed'), listBtn.getAttribute('aria-pressed')].join() };
      TemplateOrganizeModal.close();
      await tidy([], [id, idIn]);
      const pass = seen.grid && seen.noHead && seen.pressed === 'true,false' && seen.tile && seen.gestures && seen.folderTile && dropped && keptInFolder && back.rows && back.pressed === 'false,true';
      return { pass, notes: JSON.stringify({ seen, dropped, keptInFolder, back }) };
    },
  });

  cases.push({
    id: 'organize_search_lists_matches_flat_from_every_folder_naming_the_folder_and_leaves_with_the_tree',
    description: 'Une recherche liste à plat les documents dont le nom correspond, dans tous les dossiers (le dossier de chacun est dit à côté du nom, le fil d’Ariane dit « Résultats », la barre du bas compte les résultats) ; un clic sur un dossier du volet efface la recherche',
    run: async (h) => {
      const idIn = await fileInto(h, 'Recherche plate - Rangé', 'Plate-Dossier/Plate-Sous');
      const idOut = await createTemplate(h, 'Recherche plate - Racine');
      TemplateOrganizeModal.open();
      await h.sleep(40);
      await search(h, 'recherche plate');
      const flat = { names: namesOf().sort().join(), hint: rowFor(idIn).querySelector('.hint') && rowFor(idIn).querySelector('.hint').textContent, rootHint: !rowFor(idOut).querySelector('.hint'), crumbs: crumbsText(), info: infoText().includes(I18n.t('organize.modal.resultsCount', { n: 2 })), noFolderRow: !list().querySelector('[data-folder-path]') };
      await clickEl(h, treeRowFor('Plate-Dossier'));
      await h.sleep(40);
      const left = { input: document.getElementById('template-organize-search').value, crumbs: crumbsText().endsWith('Plate-Dossier'), folderRow: !!folderRowByLabel('Plate-Sous') };
      TemplateOrganizeModal.close();
      await tidy([], [idIn, idOut]);
      const pass = flat.names === 'Recherche plate - Racine,Recherche plate - Rangé' && flat.hint === 'Plate-Dossier/Plate-Sous' && flat.rootHint && flat.crumbs.endsWith(I18n.t('organize.modal.results')) && flat.info && flat.noFolderRow
        && left.input === '' && left.crumbs && left.folderRow;
      return { pass, notes: JSON.stringify({ flat, left }) };
    },
  });

  cases.push({
    id: 'organize_pinned_row_of_the_tree_lists_the_pinned_documents_flat_with_their_folder',
    description: 'L’entrée « Épinglés » du volet compte et liste à plat les documents épinglés de tous les dossiers (le dossier dit à côté du nom) ; épingler ou retirer l’épingle depuis cette liste la met à jour, et elle dit quand il n’y en a aucun',
    run: async (h) => {
      const idIn = await fileInto(h, 'Épinglés - Rangé', 'Epingles-Dossier');
      const idOut = await createTemplate(h, 'Épinglés - Racine');
      await TemplatePreferences.setPinned(idIn, true);
      TemplateOrganizeModal.open();
      await h.sleep(40);
      const pinnedRow = document.querySelector('#template-organize-tree [data-view="pinned"]');
      const count = pinnedRow.querySelector('.cnt').textContent;
      await clickEl(h, pinnedRow);
      const view = { names: namesOf().filter((n) => n.startsWith('Épinglés')).join(), hint: rowFor(idIn).querySelector('.hint').textContent, crumbs: crumbsText(), current: document.querySelector('#template-organize-tree [data-view="pinned"]').getAttribute('aria-current') === 'true' };
      await clickEl(h, rowFor(idIn).querySelector('.tts-pin-btn'));
      await h.sleep(60);
      const unpinned = { gone: !rowFor(idIn), count: document.querySelector('#template-organize-tree [data-view="pinned"] .cnt').textContent };
      const emptyOrOthers = namesOf().filter((n) => n.startsWith('Épinglés')).length === 0;
      TemplateOrganizeModal.close();
      await tidy([], [idIn, idOut]);
      const pass = Number(count) >= 1 && view.names === 'Épinglés - Rangé' && view.hint === 'Epingles-Dossier' && view.crumbs === I18n.t('templateTree.pinnedSection') && view.current && unpinned.gone && Number(unpinned.count) === Number(count) - 1 && emptyOrOthers;
      return { pass, notes: JSON.stringify({ count, view, unpinned }) };
    },
  });

  cases.push({
    id: 'organize_info_bar_tells_what_is_chosen_and_keeps_the_default_star_legend',
    description: 'La barre du bas dit ce qui est choisi (nom, mot de la sorte, date de modification, dossier ; pour un dossier combien de documents, ou « Dossier vide ») et, sans ligne choisie, le nombre de documents ; la légende de l’étoile reste dessous ; Fermer ne bouge pas',
    run: async (h) => {
      const id = await fileInto(h, 'Barre - Document', 'Barre-Dossier');
      await stub().applyUserActions([['AddRecord', TABLE, null, { Utilisateur: '', ModeleId: 0, Epingle: false, Dossier: 'Barre-Vide' }]]);
      await TemplatePreferences.loadForCurrentUser();
      Templates.byId(id).dateModif = Math.floor(new Date(2026, 8, 21, 14, 13).getTime() / 1000);
      TemplateOrganizeModal.open();
      await h.sleep(40);
      const closeBefore = document.getElementById('template-organize-close').getBoundingClientRect().left;
      const none = infoText();
      await clickEl(h, folderRowByLabel('Barre-Vide'));
      const emptyFolder = infoText();
      await clickEl(h, folderRowByLabel('Barre-Dossier'));
      const folder = infoText();
      await openFolderInTree(h, 'Barre-Dossier');
      await clickEl(h, rowFor(id));
      const model = infoText();
      const closeAfter = document.getElementById('template-organize-close').getBoundingClientRect().left;
      const legend = document.querySelector('#template-organize-info .l2').textContent.trim() === I18n.t('organize.modal.defaultLegend');
      TemplateOrganizeModal.close();
      await tidy([], [id]);
      const pass = /\d+ documents?/.test(none) && emptyFolder.includes('Barre-Vide') && emptyFolder.includes(I18n.t('organize.modal.info.emptyFolder'))
        && folder.includes('Barre-Dossier') && folder.includes('1 document') && model.includes('Barre - Document') && model.includes(I18n.t('organize.modal.kind.document'))
        && model.includes(I18n.t('organize.modal.info.in', { folder: 'Barre-Dossier' })) && /2026/.test(model) && legend && Math.abs(closeBefore - closeAfter) < 1;
      return { pass, notes: JSON.stringify({ none, emptyFolder, folder, model, legend }) };
    },
  });

  cases.push({
    id: 'organize_keyboard_one_tab_stop_per_zone_arrows_move_and_choose_enter_opens_a_folder',
    description: 'Au clavier : un seul arrêt de Tab par zone (la ligne qui tient le focus avec ses boutons), flèches haut et bas de ligne en ligne (la ligne est choisie), Début et Fin, Entrée ouvre un dossier ; dans le volet, flèches, droite et gauche déplient et replient',
    run: async (h) => {
      const idIn = await fileInto(h, 'Clavier - Rangé', 'Clavier-Dossier/Clavier-Sous');
      TemplateOrganizeModal.open();
      await h.sleep(40);
      const tabbable = Array.from(list().querySelectorAll('[tabindex="0"]'));
      const rows = rowsOf();
      const stops = { rows: rows.filter((r) => r.tabIndex === 0).length, buttonsOnOtherRows: rows.filter((r) => r.tabIndex !== 0).some((r) => Array.from(r.querySelectorAll('button')).some((b) => b.tabIndex >= 0)), treeStops: Array.from(document.querySelectorAll('#template-organize-tree .tr-row')).filter((r) => r.tabIndex === 0).length };
      rows[0].focus();
      key(rows[0], 'ArrowDown');
      await h.sleep(20);
      const second = rowsOf()[1];
      const moved = document.activeElement === second && second.getAttribute('aria-selected') === 'true' && second.tabIndex === 0 && rowsOf()[0].tabIndex === -1;
      key(second, 'End');
      const last = rowsOf()[rowsOf().length - 1];
      const end = document.activeElement === last;
      key(last, 'Home');
      const home = document.activeElement === rowsOf()[0];
      const folderRow = folderRowByLabel('Clavier-Dossier');
      folderRow.focus();
      key(folderRow, 'Enter');
      await h.sleep(40);
      const entered = crumbsText().endsWith('Clavier-Dossier') && !!folderRowByLabel('Clavier-Sous');
      // Le volet : « Clavier-Dossier » a un sous-dossier, la flèche gauche le replie dans le volet, la droite le déplie.
      const parentRow = treeRowFor('Clavier-Dossier');
      parentRow.focus();
      key(parentRow, 'ArrowLeft');
      await h.sleep(30);
      const folded = !treeRowFor('Clavier-Dossier/Clavier-Sous') && treeRowFor('Clavier-Dossier').getAttribute('aria-expanded') === 'false';
      key(treeRowFor('Clavier-Dossier'), 'ArrowRight');
      await h.sleep(30);
      const unfolded = !!treeRowFor('Clavier-Dossier/Clavier-Sous');
      key(treeRowFor('Clavier-Dossier'), 'ArrowDown');
      const down = document.activeElement === treeRowFor('Clavier-Dossier/Clavier-Sous');
      TemplateOrganizeModal.close();
      await tidy([], [idIn]);
      const pass = tabbable.length > 0 && stops.rows === 1 && !stops.buttonsOnOtherRows && stops.treeStops === 1 && moved && end && home && entered && folded && unfolded && down;
      return { pass, notes: JSON.stringify({ stops, moved, end, home, entered, folded, unfolded, down }) };
    },
  });

  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.templateOrganize = cases;
})();
