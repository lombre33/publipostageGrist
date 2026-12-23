// Suite "templateTree" - js/template-tree-select.js (arbre "épinglés + dossiers" qui enveloppe
// #template-select, Piste B validée par Antoine, planning/feature-rangement-tri-modeles.md §7-8) et
// js/template-preferences.js (table Publipostage_PreferencesModeles, épingle/dossier par utilisateur).
//
// js/template-organizer.js (logique pure de regroupement) a déjà sa propre suite sans navigateur
// (dev-tests/unit-template-organizer.mjs) : ici on vérifie seulement ce qu'un navigateur réel apporte -
// le <select> natif réellement cliqué/enveloppé, l'accesseur `value` intercepté contre le VRAI
// js/main.js (pas un stub), le MutationObserver contre refreshTemplateList(), et l'écriture réelle dans
// la table Grist via le stub.
(function () {
  const cases = [];
  const TABLE = 'Publipostage_PreferencesModeles';
  const stub = () => window.__gristStub;

  function realSelect() { return document.getElementById('template-select'); }
  function trigger() { return document.querySelector('.tts-trigger'); }
  function popup() { return document.querySelector('.tts-popup'); }
  function popupOpen() { return !!popup() && popup().classList.contains('is-open'); }
  function rowFor(id) { return popup() && popup().querySelector('.tts-row-leaf[data-template-id="' + id + '"]'); }

  async function clickEl(h, el) {
    if (!el) throw new Error('Élément introuvable pour un clic simulé');
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await h.sleep(30);
  }

  async function openPopup(h) {
    if (!popupOpen()) await clickEl(h, trigger());
  }

  // Crée un modèle par le VRAI flux UI (flyout "Nouveau" -> type -> Enregistrer), même patron que
  // dev-tests/scenarios-comments.js:savedTemplateWithText et scenarios-macro-modeles.js - jamais une
  // insertion Grist directe, pour exercer aussi loadTemplateIntoEditor/currentTypeModele au passage.
  // Repart TOUJOURS du flyout (même pour 'document') : currentTypeModele est un état interne à
  // js/main.js qui ne se remet pas à zéro tout seul entre deux scénarios (resetEditor() ne touche que
  // l'éditeur), un scénario email/macro précédent le laisserait sinon coincé sur le mauvais type.
  async function createTemplate(h, typeModele, nom) {
    await h.resetEditor();
    if (typeModele === 'macro') {
      h.openFlyout('#v2-new-template-group');
      await h.clickButton('v2-btn-new-macro');
      await h.sleep(150);
      const nameInput = document.getElementById('macro-editor-name');
      if (!nameInput) throw new Error('modale macro introuvable');
      nameInput.value = nom;
      document.getElementById('macro-editor-save').click();
      await h.sleep(250);
      return Templates.getCurrentId();
    }
    h.openFlyout('#v2-new-template-group');
    await h.clickButton(typeModele === 'email' ? 'v2-btn-new-email' : 'v2-btn-new-document');
    await h.sleep(50);
    Editor.setHTML('<p>Contenu de ' + nom + '</p>');
    document.getElementById('template-name').value = nom;
    await h.clickButton('btn-save');
    await h.sleep(400);
    return Templates.getCurrentId();
  }

  // --- Structure/accessibilité : vrai dès le chargement de la page, sans modèle nécessaire. ---
  cases.push({
    id: 'tree_native_select_hidden_and_out_of_tab_order',
    description: 'Le <select> réel passe en display:none CALCULÉ (pas seulement [hidden]) et sort de l’ordre de tabulation - piège du 2026-09-19 (bandeau email resté affiché malgré [hidden])',
    run: async () => {
      const sel = realSelect();
      const display = getComputedStyle(sel).display;
      const pass = display === 'none' && sel.tabIndex === -1 && sel.getAttribute('aria-hidden') === 'true' && !!trigger();
      return { pass, notes: JSON.stringify({ display, tabIndex: sel.tabIndex, ariaHidden: sel.getAttribute('aria-hidden'), triggerPresent: !!trigger() }) };
    },
  });

  // Régression du 2026-09-28 (Antoine : "un carré noir est présent dans l'ui") : .tts-trigger est un <button> dans #toolbar-top, qui hérite donc du
  // ::before générique #toolbar-top button (css/style.css - content:"", 14x14, background-color:currentColor, SANS mask-image, faute de quoi il se
  // peint en carré plein) sauf s'il définit son propre ::before ou le supprime explicitement (même piège que #toolbar-top #v2-btn-toggle-cci::before).
  // .tts-trigger n'avait ni l'un ni l'autre. Vérifier le ::before RÉELLEMENT calculé, pas la présence d'une règle CSS dans le fichier source : c'est
  // exactement le type de piège (test d'attribut plutôt que de rendu) qu'Antoine a demandé d'éviter après les régressions du 2026-09-19.
  cases.push({
    id: 'tree_trigger_has_no_phantom_before_square',
    description: 'Le bouton du sélecteur (.tts-trigger) supprime bien le ::before générique #toolbar-top button (sinon : carré 14x14 plein, sans mask-image, visible avant l’icône réelle)',
    run: async () => {
      const before = getComputedStyle(trigger(), '::before');
      const pass = before.content === 'none';
      return { pass, notes: JSON.stringify({ content: before.content, display: before.display }) };
    },
  });

  cases.push({
    id: 'tree_migration_creates_preferences_table_lazily',
    description: 'Publipostage_PreferencesModeles est créée à la volée au premier chargement (document "créé avant la fonctionnalité"), une seule fois',
    run: async () => {
      const tables = await grist.docApi.listTables();
      const addTableCalls = stub().countActions('AddTable', TABLE);
      const pass = tables.includes(TABLE) && addTableCalls === 1;
      return { pass, notes: JSON.stringify({ tables, addTableCalls }) };
    },
  });

  // --- Lister + distinguer les 3 types de modèle (document/email/macro, planning §8.1). ---
  cases.push({
    id: 'tree_lists_all_three_template_types_with_distinct_icons',
    description: 'L’arbre liste un modèle document/email/macro chacun avec son icône de type propre, sans jamais planter sur le JSON d’un macro-modèle',
    run: async (h) => {
      const docId = await createTemplate(h, 'document', 'Arbre - Document');
      const emailId = await createTemplate(h, 'email', 'Arbre - Email');
      const macroId = await createTemplate(h, 'macro', 'Arbre - Macro');
      await openPopup(h);
      const docRow = rowFor(docId), emailRow = rowFor(emailId), macroRow = rowFor(macroId);
      const pass = !!docRow && !!emailRow && !!macroRow
        && !!docRow.querySelector('.tts-icon-document') && !!emailRow.querySelector('.tts-icon-email') && !!macroRow.querySelector('.tts-icon-macro');
      return {
        pass,
        notes: JSON.stringify({
          docIcon: docRow && docRow.querySelector('.tts-icon') && docRow.querySelector('.tts-icon').className,
          emailIcon: emailRow && emailRow.querySelector('.tts-icon') && emailRow.querySelector('.tts-icon').className,
          macroIcon: macroRow && macroRow.querySelector('.tts-icon') && macroRow.querySelector('.tts-icon').className,
        }),
      };
    },
  });

  cases.push({
    id: 'tree_click_row_selects_template_through_real_change_event',
    description: 'Cliquer une ligne de l’arbre met à jour .value du <select> réel ET déclenche le VRAI flux de chargement (js/main.js:onTemplateSelectChange), pas juste l’apparence',
    run: async (h) => {
      const id = await createTemplate(h, 'document', 'Arbre - Cible du clic');
      await createTemplate(h, 'document', 'Arbre - Autre modèle');
      await openPopup(h);
      await clickEl(h, rowFor(id));
      const pass = realSelect().value === String(id)
        && document.getElementById('template-name').value === 'Arbre - Cible du clic'
        && !popupOpen();
      return { pass, notes: JSON.stringify({ value: realSelect().value, nameInput: document.getElementById('template-name').value, popupOpen: popupOpen() }) };
    },
  });

  cases.push({
    id: 'tree_pin_button_writes_grist_row_and_moves_to_pinned_section',
    description: 'Cliquer l’épingle d’une ligne écrit une ligne Publipostage_PreferencesModeles (Epingle=true) pour l’utilisateur courant et fait apparaître le modèle dans la section Épinglés',
    run: async (h) => {
      const id = await createTemplate(h, 'document', 'Arbre - À épingler');
      await openPopup(h);
      const before = stub().countActions('AddRecord', TABLE) + stub().countActions('UpdateRecord', TABLE);
      await clickEl(h, rowFor(id).querySelector('.tts-pin-btn'));
      const after = stub().countActions('AddRecord', TABLE) + stub().countActions('UpdateRecord', TABLE);
      const table = stub().state.rows[TABLE];
      const idx = table.ModeleId.map(String).lastIndexOf(String(id));
      const wroteEpingle = idx !== -1 && table.Epingle[idx] === true;
      const pinnedSection = Array.from(popup().querySelectorAll('.tts-section-label')).find((s) => s.textContent.includes('Épinglés'));
      const stillOpen = popupOpen();
      const nowInPinned = pinnedSection && pinnedSection.nextElementSibling && pinnedSection.nextElementSibling.dataset.templateId === String(id);
      const pass = after > before && wroteEpingle && stillOpen && !!nowInPinned;
      return { pass, notes: JSON.stringify({ before, after, wroteEpingle, stillOpen, nowInPinned: !!nowInPinned }) };
    },
  });

  // Retour d'Antoine (2026-09-29) : « le nom des dossiers et sous-dossiers doit être différencié plus fortement des documents, pas juste une icône ». On mesure le RENDU
  // (graisse, fond, trait guide du groupe), pas le texte du CSS.
  cases.push({
    id: 'tree_folder_rows_are_bold_on_a_band_unlike_template_rows',
    description: 'Un dossier et un sous-dossier ont un nom en demi-gras sur une bande de fond, un modèle une graisse normale sans fond, et chaque groupe déplié a son trait guide calé sur le caret de son dossier',
    run: async (h) => {
      const idA = await createTemplate(h, 'document', 'Arbre - Modèle rangé');
      await createTemplate(h, 'document', 'Arbre - Modèle à la racine');
      await TemplatePreferences.setFolder(idA, 'Arbre - Dossier test/Arbre - Sous-dossier test');
      TemplateTreeSelect.refresh();
      await openPopup(h);
      const folderRow = (nom) => Array.from(popup().querySelectorAll('.tts-row-folder')).find((r) => r.querySelector('.tts-row-label').textContent === nom);
      const top = folderRow('Arbre - Dossier test');
      const sub = folderRow('Arbre - Sous-dossier test');
      const leaf = rowFor(idA);
      const weight = (row) => Number(getComputedStyle(row.querySelector('.tts-row-label')).fontWeight);
      const bg = (row) => getComputedStyle(row).backgroundColor;
      const guide = (row) => {
        const group = row.nextElementSibling;
        const cs = getComputedStyle(group, '::before');
        return { isGroup: group.classList.contains('tts-group'), width: cs.width, left: cs.left, position: cs.position, depthVar: group.style.getPropertyValue('--tts-depth') };
      };
      const g0 = guide(top), g1 = guide(sub);
      const pass = !!top && !!sub && !!leaf
        && weight(top) >= 600 && weight(top) < 700 && weight(sub) >= 600 && weight(sub) < 700 && weight(leaf) <= 500
        && bg(top) !== 'rgba(0, 0, 0, 0)' && bg(sub) !== 'rgba(0, 0, 0, 0)' && bg(top) !== bg(leaf) && bg(sub) !== bg(leaf)
        && g0.isGroup && g0.position === 'absolute' && g0.width === '1px' && g0.left === '13px' && g0.depthVar === '0'
        && g1.isGroup && g1.left === '29px' && g1.depthVar === '1';
      popup().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await TemplatePreferences.setFolder(idA, '');
      TemplateTreeSelect.refresh();
      return { pass, notes: JSON.stringify({ found: [!!top, !!sub, !!leaf], weights: top && [weight(top), weight(sub), weight(leaf)], bgs: top && [bg(top), bg(sub), bg(leaf)], g0, g1 }) };
    },
  });

  // Régression constatée le 2026-09-29 en vérifiant les dossiers en thème sombre : le panneau vit dans <body>, qui ne fixe aucune couleur de texte - son texte héritait du noir du
  // navigateur sur son fond sombre.
  cases.push({
    id: 'tree_popup_text_follows_theme_text_color_in_dark_theme',
    description: 'En thème sombre, le texte du panneau des modèles prend la couleur de texte du thème (--text), pas le noir par défaut du navigateur sur fond sombre',
    run: async (h) => {
      const previous = document.documentElement.getAttribute('data-theme');
      document.documentElement.setAttribute('data-theme', 'dark');
      try {
        await createTemplate(h, 'document', 'Arbre - Texte thème sombre');
        await openPopup(h);
        const probe = document.createElement('div');
        probe.style.color = 'var(--text)';
        document.body.appendChild(probe);
        const themeText = getComputedStyle(probe).color;
        probe.remove();
        const leafColor = getComputedStyle(popup().querySelector('.tts-row-leaf .tts-row-label')).color;
        const popupBg = getComputedStyle(popup()).backgroundColor;
        popup().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        const pass = leafColor === themeText && leafColor !== 'rgb(0, 0, 0)' && popupBg !== 'rgb(255, 255, 255)';
        return { pass, notes: JSON.stringify({ leafColor, themeText, popupBg }) };
      } finally {
        if (previous === null) document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', previous);
      }
    },
  });

  // Retour d'Antoine (2026-09-29, « la même icône ») : l'épingle d'une ligne et le bouton « modèle par défaut » de la barre partageaient le même tracé d'étoile, il
  // épinglait en croyant définir le modèle qui s'ouvre au démarrage. On compare le masque RÉELLEMENT calculé des deux ::before, pas le texte du CSS.
  cases.push({
    id: 'tree_pin_icon_is_not_the_default_template_star',
    description: 'L’épingle d’une ligne de l’arbre n’a plus le même tracé que le bouton « modèle par défaut » de la barre (Antoine, 2026-09-29 : deux étoiles identiques, confusion)',
    run: async (h) => {
      const id = await createTemplate(h, 'document', 'Arbre - Punaise distincte');
      await openPopup(h);
      const pin = rowFor(id).querySelector('.tts-pin-btn');
      const maskOf = (el) => {
        const cs = getComputedStyle(el, '::before');
        return cs.maskImage && cs.maskImage !== 'none' ? cs.maskImage : cs.webkitMaskImage;
      };
      const pinMask = maskOf(pin);
      const starMask = maskOf(document.getElementById('btn-set-default-template'));
      const size = getComputedStyle(pin, '::before').width;
      const pass = !!pinMask && pinMask !== 'none' && !!starMask && starMask !== 'none' && pinMask !== starMask && parseFloat(size) > 0;
      popup().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return { pass, notes: JSON.stringify({ sameMask: pinMask === starMask, pinHasMask: !!pinMask && pinMask !== 'none', starHasMask: !!starMask && starMask !== 'none', size }) };
    },
  });

  // Demande d'Antoine du 21/10 (« dans la drop down de choix des modèles, coloré l'icone comme dans gfs ») : dans la liste déroulante, l'icône de la sorte de modèle prend la teinte de l'explorateur de
  // GFS (css/gfs.css de GFS : --t-doc, --t-grid, --t-slides) - document bleu, grille verte, présentation orange ; les dossiers gardent la couleur du texte, une ligne grisée n'a aucune couleur.
  // Demande du 24/11 (« icône macro modèle colorée avec chaque segment de la couleur de l'une des autres ; mail aussi prendre l'une des couleurs non utilisées », version B de la carte) : l'e-mail est
  // violet (--t-email, que rien d'autre ne porte) ; le macro-modèle a trois feuilles, celle de devant du bleu du document, celle du milieu du vert de la grille, celle de derrière de l'orange de la
  // présentation (un seul masque, trois zones d'un fond : quatre aplats, dont deux pour la feuille de derrière, en L). Les valeurs attendues sont écrites ici et non lues dans la feuille : un jeton changé par erreur ferait mentir un test qui se relirait lui-même. Le thème se change comme js/settings.js.
  cases.push({
    id: 'tree_kind_icons_take_the_colour_gfs_gives_them_in_light_and_dark',
    description: 'Dans la liste déroulante, l’icône de chaque sorte de modèle prend sa couleur (document bleu, grille verte, présentation orange comme dans l’explorateur de GFS, e-mail violet, macro-modèle à trois feuilles bleue, verte et orange, clair et sombre) ; le dossier garde la couleur du texte, une ligne grisée n’a aucune couleur ; l’icône du déclencheur suit le modèle ouvert',
    run: async (h) => {
      const COLOURS = {
        light: { document: 'rgb(47, 111, 237)', grille: 'rgb(46, 125, 50)', presentation: 'rgb(199, 96, 10)', email: 'rgb(122, 63, 196)' },
        dark: { document: 'rgb(91, 145, 245)', grille: 'rgb(108, 197, 122)', presentation: 'rgb(240, 147, 62)', email: 'rgb(183, 148, 246)' },
      };
      const html = document.documentElement;
      const previousTheme = html.getAttribute('data-theme');
      const triggerIcon = () => trigger().querySelector('.tts-icon');
      const colourOf = el => getComputedStyle(el).color;
      const kept = row => colourOf(row.querySelector('.tts-icon')) === colourOf(row);   // l'icône garde la couleur de sa ligne : aucune teinte de sorte
      // Les trois feuilles du macro-modèle sont les aplats du fond de l'icône (un masque peint son fond) : le calculé en liste les couleurs, dans l'ordre des couches (derrière : haut puis droite ; devant ; milieu).
      const sheets = icon => { const cs = getComputedStyle(icon); return { layers: cs.backgroundImage.split('linear-gradient(').slice(1).map(g => (g.match(/rgb\([^)]*\)/) || [''])[0]), image: cs.backgroundImage }; };
      const sheetColours = want => [want.presentation, want.presentation, want.document, want.grille];
      const probes = [];
      const byTheme = {};
      const triggerBy = { macro: {}, email: {} };
      const declare = active => Templates.declareExtensionType('presentation', Extensions.nameOf('diapositives'), active);
      // Le déclencheur suit le modèle ouvert : on le lit dans les deux thèmes, tel qu'il est au moment où ce modèle est ouvert.
      const readTrigger = kind => {
        for (const theme of ['light', 'dark']) {
          html.setAttribute('data-theme', theme);
          triggerBy[kind][theme] = kind === 'macro' ? sheets(triggerIcon()).layers : { colour: colourOf(triggerIcon()) };
        }
        html.setAttribute('data-theme', 'light');
      };
      html.setAttribute('data-theme', 'light');
      try {
        const docId = await createTemplate(h, 'document', 'Arbre - Icône document');
        const emailId = await createTemplate(h, 'email', 'Arbre - Icône email');
        const macroId = await createTemplate(h, 'macro', 'Arbre - Icône macro');
        // Le macro-modèle, le dernier créé, est ouvert : le déclencheur porte ses trois feuilles ; puis l'e-mail, puis le document (relevé plus bas, dans les deux thèmes).
        readTrigger('macro');
        await openPopup(h);
        await clickEl(h, rowFor(emailId));
        await h.sleep(150);
        readTrigger('email');
        await openPopup(h);
        await clickEl(h, rowFor(docId));
        await h.sleep(150);
        await openPopup(h);
        // Les sortes qu'un faux Grist neuf ne porte pas : des lignes de la même brique que celles de la liste (rowShell), posées dans le panneau le temps de la mesure. La présentation une fois grisée
        // (l'extension « diapositives » est éteinte dans ce faux Grist), une fois active (le type est redéclaré actif, puis remis comme js/slides-entry.js le déclare). Un macro-modèle grisé à la main
        // (la classe que pose un type inconnu) : ses trois feuilles perdent leur teinte et reprennent la couleur de la ligne (plus aucun aplat, le fond est currentColor).
        const probe = (kind, typeModele) => { const row = TemplateTreeSelect.rowShell(kind, 0, typeModele, 'Sonde ' + (typeModele || 'dossier')); popup().appendChild(row); probes.push(row); return row; };
        const grille = probe('leaf', 'grille');
        const folder = probe('folder', null);
        const slidesOff = probe('leaf', 'presentation');
        const macroGreyed = probe('leaf', 'macro');
        macroGreyed.classList.add('is-unavailable');
        declare(() => true);
        const slidesOn = probe('leaf', 'presentation');
        for (const theme of ['light', 'dark']) {
          html.setAttribute('data-theme', theme);
          const greyedIcon = macroGreyed.querySelector('.tts-icon');
          byTheme[theme] = {
            document: colourOf(rowFor(docId).querySelector('.tts-icon')), grille: colourOf(grille.querySelector('.tts-icon')), presentation: colourOf(slidesOn.querySelector('.tts-icon')), trigger: colourOf(triggerIcon()),
            email: colourOf(rowFor(emailId).querySelector('.tts-icon')), macro: sheets(rowFor(macroId).querySelector('.tts-icon')).layers,
            folder: kept(folder), greyedSlides: kept(slidesOff), greyedIsMuted: colourOf(slidesOff) !== colourOf(rowFor(docId)),
            greyedMacro: getComputedStyle(greyedIcon).backgroundImage === 'none' && getComputedStyle(greyedIcon).backgroundColor === colourOf(macroGreyed),
          };
        }
      } finally {
        declare(() => Extensions.isActive('diapositives'));
        probes.forEach(row => row.remove());
        if (previousTheme === null) html.removeAttribute('data-theme'); else html.setAttribute('data-theme', previousTheme);
        if (popup()) popup().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      }
      const right = theme => {
        const seen = byTheme[theme], want = COLOURS[theme];
        return !!seen && seen.document === want.document && seen.trigger === want.document && seen.grille === want.grille && seen.presentation === want.presentation
          && seen.email === want.email && JSON.stringify(seen.macro) === JSON.stringify(sheetColours(want))
          && JSON.stringify(triggerBy.macro[theme]) === JSON.stringify(sheetColours(want)) && triggerBy.email[theme].colour === want.email
          && seen.folder && seen.greyedSlides && seen.greyedIsMuted && seen.greyedMacro;
      };
      const pass = right('light') && right('dark');
      return { pass, notes: JSON.stringify({ byTheme, triggerBy }) };
    },
  });

  // .tts-pin-btn est un <button> de 20 px : son padding natif (1px 6px) ne laissait que 8 px de large au ::before flex, quel que soit le width déclaré (12 px avant, 16 px
  // maintenant) - le glyphe (étoile puis punaise) s'affichait écrasé. Mesuré sur le rendu, pas sur le CSS.
  cases.push({
    id: 'tree_pin_glyph_renders_at_full_size_not_squeezed_by_button_padding',
    description: 'Le glyphe de l’épingle est rendu à sa taille réelle (16 px) dans son bouton de 20 px, sans que le padding natif du <button> ne l’écrase',
    run: async (h) => {
      const id = await createTemplate(h, 'document', 'Arbre - Glyphe épingle');
      await openPopup(h);
      const pin = rowFor(id).querySelector('.tts-pin-btn');
      const glyph = getComputedStyle(pin, '::before');
      const padding = getComputedStyle(pin).padding;
      const btnRect = pin.getBoundingClientRect();
      const pass = parseFloat(glyph.width) === 16 && parseFloat(glyph.height) === 16 && parseFloat(padding) === 0 && btnRect.width === 20 && btnRect.height === 20;
      popup().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return { pass, notes: JSON.stringify({ glyphWidth: glyph.width, glyphHeight: glyph.height, padding, btn: [btnRect.width, btnRect.height] }) };
    },
  });

  cases.push({
    id: 'tree_pin_button_tooltip_says_what_the_click_does',
    description: 'L’info-bulle du bouton épingle dit ce que fait le clic dans l’état courant (« Épingler… » puis « Retirer des épinglés »), pour ne pas le confondre avec « modèle par défaut »',
    run: async (h) => {
      const id = await createTemplate(h, 'document', 'Arbre - Info-bulle épingle');
      await openPopup(h);
      const before = rowFor(id).querySelector('.tts-pin-btn').title;
      await clickEl(h, rowFor(id).querySelector('.tts-pin-btn'));
      const afterPin = rowFor(id).querySelector('.tts-pin-btn').title;
      await clickEl(h, rowFor(id).querySelector('.tts-pin-btn'));
      const afterUnpin = rowFor(id).querySelector('.tts-pin-btn').title;
      popup().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const pass = before === I18n.t('templateTree.pin.tip') && afterPin === I18n.t('templateTree.unpin.tip') && afterUnpin === before && before !== afterPin && before.length > 0;
      return { pass, notes: JSON.stringify({ before, afterPin, afterUnpin }) };
    },
  });

  cases.push({
    id: 'tree_default_template_star_matches_toolbar_button',
    description: 'Marquer un modèle "par défaut" via le vrai bouton de la barre fait apparaître, sur sa ligne de l’arbre, la mention « au démarrage » et l’étoile appuyée (le libellé de la ligne reste le nom ; l’option réelle et le bouton fermé gardent « ★ », convention de refreshTemplateList)',
    run: async (h) => {
      const id = await createTemplate(h, 'document', 'Arbre - Modèle par défaut');
      await h.clickButton('btn-set-default-template');
      await h.sleep(100);
      await openPopup(h);
      // Depuis le 2026-10-12 la ligne n'écrit plus « ★ » dans son libellé : l'étoile est un vrai bouton (appuyé) et la ligne dit « au démarrage ». Le libellé de l'option réelle et celui du bouton fermé gardent « ★ ».
      const label = rowFor(id) && rowFor(id).querySelector('.tts-row-label').textContent;
      const star = rowFor(id) && rowFor(id).querySelector('.tts-star-btn');
      const note = rowFor(id) && rowFor(id).querySelector('.tts-default-note');
      const pass = label === 'Arbre - Modèle par défaut' && !!star && star.getAttribute('aria-pressed') === 'true' && !!note && note.textContent === I18n.t('templateTree.default.note');
      return { pass, notes: JSON.stringify({ label, pressed: star && star.getAttribute('aria-pressed'), note: note && note.textContent }) };
    },
  });

  // Document ancien (semaines d'historique) : plusieurs lignes EstParDefaut=true, dont un ancien modèle email. Un faux Grist neuf n'en a qu'une, ce qui a masqué
  // ce cas - getDefaultId() renvoyait la PREMIÈRE ligne marquée, l'email, que js/main.js ignore au démarrage : le widget s'ouvrait sur « Nouveau modèle » alors que
  // deux modèles document portaient aussi la marque.
  function setDefaultFlags(ids) {
    const rows = stub().state.rows.Publipostage_Modeles;
    rows.id.forEach((rowId, i) => { rows.EstParDefaut[i] = ids.some((id) => String(id) === String(rowId)); });
  }

  // Noms en « Arbre - » : la liste est triée par nom, et tree_internal_list_scroll_does_not_close_popup suppose que ses propres lignes finissent en bas.
  cases.push({
    id: 'default_template_ignores_flagged_email_and_macro_and_tree_star_follows',
    description: 'Plusieurs lignes EstParDefaut=true dont un modèle email en tête de table : getDefaultId() renvoie le premier modèle DOCUMENT marqué, jamais l’email, et l’arbre porte la mention « au démarrage » et l’étoile appuyée sur ce modèle seulement',
    run: async (h) => {
      const idMail = await createTemplate(h, 'email', 'Arbre - Défaut ancien email');
      const idB = await createTemplate(h, 'document', 'Arbre - Défaut Doc B');
      const idC = await createTemplate(h, 'document', 'Arbre - Défaut Doc C');
      setDefaultFlags([idMail, idB, idC]);
      await Templates.loadAll();
      const got = Templates.getDefaultId();
      TemplateTreeSelect.refresh();
      await openPopup(h);
      // La ligne du défaut est reconnue à son étoile appuyée et à sa mention « au démarrage » (plus à un « ★ » en fin de libellé, cf. le cas précédent).
      const label = (id) => rowFor(id) && rowFor(id).querySelector('.tts-row-label').textContent;
      const marked = (id) => !!rowFor(id) && !!rowFor(id).querySelector('.tts-default-note') && rowFor(id).querySelector('.tts-star-btn').getAttribute('aria-pressed') === 'true';
      const labels = { mail: label(idMail), b: label(idB), c: label(idC), markedMail: marked(idMail), markedB: marked(idB), markedC: marked(idC) };
      popup().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      setDefaultFlags([]);
      await Templates.loadAll();
      const pass = String(got) === String(idB)
        && labels.mail === 'Arbre - Défaut ancien email' && labels.b === 'Arbre - Défaut Doc B' && labels.c === 'Arbre - Défaut Doc C'
        && !labels.markedMail && labels.markedB && !labels.markedC;
      return { pass, notes: JSON.stringify({ got, idMail, idB, idC, labels }) };
    },
  });

  // Question de suivi : l'étoile remet à faux TOUTES les autres lignes marquées (email et macro compris, que l'arbre ne montre pas comme défaut) dans le même lot.
  cases.push({
    id: 'default_template_star_click_clears_every_other_flag_in_one_batch',
    description: 'Cliquer l’étoile sur un modèle document alors que d’autres lignes (dont un email) sont marquées EstParDefaut remet toutes les autres à faux, dans un seul applyUserActions',
    run: async (h) => {
      const idMail = await createTemplate(h, 'email', 'Arbre - Lot ancien email');
      const idB = await createTemplate(h, 'document', 'Arbre - Lot Doc B');
      const idC = await createTemplate(h, 'document', 'Arbre - Lot Doc C');
      setDefaultFlags([idMail, idB]);
      await Templates.loadAll();
      realSelect().value = idC;
      realSelect().dispatchEvent(new Event('change', { bubbles: true }));
      await h.sleep(100);
      stub().clearActionLog();
      const sent = [];
      const origApply = grist.docApi.applyUserActions;
      grist.docApi.applyUserActions = function (actions) { sent.push(actions.length); return origApply.apply(this, arguments); };
      try {
        await h.clickButton('btn-set-default-template');
        await h.sleep(150);
      } finally { grist.docApi.applyUserActions = origApply; }
      const rows = stub().state.rows.Publipostage_Modeles;
      const flags = {};
      rows.id.forEach((rowId, i) => { flags[rowId] = rows.EstParDefaut[i]; });
      const onlyC = String(idC) in flags && flags[idC] === true && flags[idMail] === false && flags[idB] === false;
      const otherTrue = Object.keys(flags).filter((k) => String(k) !== String(idC) && flags[k]);
      setDefaultFlags([]);
      await Templates.loadAll();
      const pass = onlyC && otherTrue.length === 0 && sent.length === 1 && sent[0] === 3;
      return { pass, notes: JSON.stringify({ flags, otherTrue, batches: sent }) };
    },
  });

  // --- L'étoile « modèle par défaut au démarrage du widget » sur chaque ligne de la liste (demande du 2026-10-12 : « l'étoile pour le modèle par défaut au démarrage du widget dans la
  // dropdown et dans le menu d'organisation des modèles, en essayant de préciser son rôle pour que ça soit clair »). Même bouton, mêmes règles dans « Organiser » (dev-tests/scenarios-template-organize.js). ---
  const starOf = (root, id) => root.querySelector('.tts-row-leaf[data-template-id="' + id + '"] .tts-star-btn');
  const flaggedNow = () => { const rows = stub().state.rows.Publipostage_Modeles; return rows.id.filter((_, i) => rows.EstParDefaut[i]).map(String); };
  // Les lots envoyés à Grist pour la table des modèles : une entrée par applyUserActions, le nombre d'actions qu'il porte.
  function recordBatches() {
    const sent = [];
    const original = grist.docApi.applyUserActions;
    grist.docApi.applyUserActions = function (actions) { sent.push(actions.filter((a) => a[0] === 'UpdateRecord' && a[1] === 'Publipostage_Modeles').length); return original.apply(this, arguments); };
    return { sent, stop: () => { grist.docApi.applyUserActions = original; } };
  }
  async function noDefaultYet() {
    setDefaultFlags([]);
    await Templates.loadAll();
    TemplateTreeSelect.refresh();
  }
  const toolbarStarOn = () => document.getElementById('btn-set-default-template').classList.contains('is-default');
  const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

  cases.push({
    id: 'tree_row_star_sets_moves_and_clears_the_document_default',
    description: 'L’étoile d’une ligne de la liste pose le modèle par défaut du document sur CE modèle (ouvert ou non), l’ôte de l’autre dans le même lot, puis le retire à un second clic ; la liste reste ouverte, le modèle ouvert ne change pas, la barre suit, et la ligne qui la porte dit « au démarrage »',
    run: async (h) => {
      const idA = await createTemplate(h, 'document', 'Arbre - Étoile A');
      const idB = await createTemplate(h, 'document', 'Arbre - Étoile B'); // B reste le modèle ouvert
      await noDefaultYet();
      await openPopup(h);
      const rec = recordBatches();
      const read = () => ({
        open: popupOpen(), selected: String(realSelect().value),
        noteA: !!rowFor(idA).querySelector('.tts-default-note'), noteB: !!rowFor(idB).querySelector('.tts-default-note'),
        pressedA: starOf(popup(), idA).getAttribute('aria-pressed'), pressedB: starOf(popup(), idB).getAttribute('aria-pressed'),
        labelA: rowFor(idA).querySelector('.tts-row-label').textContent, toolbarStar: toolbarStarOn(),
        flags: flaggedNow(), defaultId: String(Templates.getDefaultId()),
      });
      let afterA, afterB, afterClear, optionA, status;
      try {
        await clickEl(h, starOf(popup(), idA)); await h.sleep(300);
        afterA = read();
        optionA = Array.from(realSelect().options).find((o) => String(o.value) === String(idA)).textContent;
        status = document.getElementById('status-msg').textContent;
        await clickEl(h, starOf(popup(), idB)); await h.sleep(300);
        afterB = read();
        await clickEl(h, starOf(popup(), idB)); await h.sleep(300);
        afterClear = read();
      } finally { rec.stop(); popup().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); }
      const onA = afterA.flags.join() === String(idA) && afterA.defaultId === String(idA) && afterA.noteA && !afterA.noteB && afterA.pressedA === 'true' && afterA.pressedB === 'false'
        && afterA.open && afterA.selected === String(idB) && !afterA.toolbarStar && afterA.labelA === 'Arbre - Étoile A'
        && optionA === 'Arbre - Étoile A ★' && status === I18n.t('status.defaultTemplateSet', { name: 'Arbre - Étoile A' });
      const onB = afterB.flags.join() === String(idB) && afterB.noteB && !afterB.noteA && afterB.toolbarStar && afterB.open && afterB.selected === String(idB);
      const none = afterClear.flags.length === 0 && afterClear.defaultId === 'null' && !afterClear.noteA && !afterClear.noteB && !afterClear.toolbarStar && afterClear.open;
      const pass = onA && onB && none && rec.sent.join() === '1,2,1';
      return { pass, notes: JSON.stringify({ afterA, afterB, afterClear, optionA, status, batches: rec.sent }) };
    },
  });

  cases.push({
    id: 'tree_row_star_does_not_open_the_row_it_sits_on',
    description: 'Cliquer l’étoile d’une ligne ne choisit pas le modèle de la ligne (le modèle ouvert reste le même) et ne ferme pas la liste',
    run: async (h) => {
      const idA = await createTemplate(h, 'document', 'Arbre - Étoile ligne non ouverte');
      const idB = await createTemplate(h, 'document', 'Arbre - Étoile ligne ouverte');
      await noDefaultYet();
      await openPopup(h);
      await clickEl(h, starOf(popup(), idA)); await h.sleep(300);
      const result = { selected: String(realSelect().value), current: String(Templates.getCurrentId()), open: popupOpen(), triggerLabel: document.querySelector('.tts-trigger-label').textContent };
      await clickEl(h, starOf(popup(), idA)); await h.sleep(300);
      popup().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const pass = result.selected === String(idB) && result.current === String(idB) && result.open && result.triggerLabel === 'Arbre - Étoile ligne ouverte' && flaggedNow().length === 0;
      return { pass, notes: JSON.stringify(result) };
    },
  });

  cases.push({
    id: 'tree_row_star_is_greyed_for_email_and_macro_and_does_nothing',
    description: 'Sur la ligne d’un email ou d’un macro-modèle l’étoile est grisée (jamais retirée), son info-bulle dit pourquoi ; un clic ne marque rien, ne choisit pas la ligne et laisse la liste ouverte',
    run: async (h) => {
      const idMail = await createTemplate(h, 'email', 'Arbre - Étoile email');
      const idMacro = await createTemplate(h, 'macro', 'Arbre - Étoile macro');
      const idDoc = await createTemplate(h, 'document', 'Arbre - Étoile document ouvert');
      await noDefaultYet();
      await openPopup(h);
      const rec = recordBatches();
      const seen = {};
      try {
        for (const [key, id] of [['mail', idMail], ['macro', idMacro]]) {
          const star = starOf(popup(), id);
          seen[key] = { there: !!star, disabled: !!star && star.classList.contains('is-disabled'), aria: star && star.getAttribute('aria-disabled'), pressed: star && star.getAttribute('aria-pressed'), title: star && star.title };
          if (star) await clickEl(h, star);
          await h.sleep(200);
        }
      } finally { rec.stop(); }
      const docStar = starOf(popup(), idDoc);
      const docUsable = !docStar.classList.contains('is-disabled') && !docStar.hasAttribute('aria-disabled');
      const state = { selected: String(realSelect().value), open: popupOpen(), flags: flaggedNow(), batches: rec.sent };
      popup().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const grey = (x) => x.there && x.disabled && x.aria === 'true' && x.pressed === 'false' && x.title === I18n.t('templateTree.default.unavailableTip');
      const pass = grey(seen.mail) && grey(seen.macro) && docUsable && state.selected === String(idDoc) && state.open && state.flags.length === 0 && state.batches.length === 0;
      return { pass, notes: JSON.stringify({ seen, docUsable, state }) };
    },
  });

  cases.push({
    id: 'tree_row_star_is_locked_for_a_read_only_person',
    description: 'En lecture seule l’étoile des lignes est grisée et un clic n’écrit rien ; elle redevient active avec les droits',
    run: async (h) => {
      const idA = await createTemplate(h, 'document', 'Arbre - Étoile lecture seule');
      await noDefaultYet();
      const savedRights = AccessRights.get;
      const rec = recordBatches();
      let locked, unlocked;
      try {
        AccessRights.get = () => ({ readOnly: true, canExport: false, canComment: false });
        TemplateTreeSelect.refresh();
        await openPopup(h);
        const star = starOf(popup(), idA);
        locked = { disabled: star.classList.contains('is-disabled'), aria: star.getAttribute('aria-disabled') };
        await clickEl(h, star); await h.sleep(250);
        locked.written = flaggedNow().length + rec.sent.length;
        AccessRights.get = savedRights;
        TemplateTreeSelect.refresh();
        const again = starOf(popup(), idA);
        unlocked = { disabled: again.classList.contains('is-disabled'), aria: again.getAttribute('aria-disabled') };
      } finally { AccessRights.get = savedRights; rec.stop(); TemplateTreeSelect.refresh(); popup().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); }
      const pass = locked.disabled && locked.aria === 'true' && locked.written === 0 && !unlocked.disabled && unlocked.aria === null;
      return { pass, notes: JSON.stringify({ locked, unlocked }) };
    },
  });

  cases.push({
    id: 'tree_row_star_tooltip_says_what_the_click_does_and_has_the_toolbar_glyph',
    description: 'L’info-bulle de l’étoile d’une ligne dit ce que fait le clic (« Définir comme modèle par défaut… » puis « … Cliquer pour le retirer ») et porte le rôle (« au démarrage du widget », « pour tout le document ») ; son tracé est celui du bouton de la barre, jamais celui de la punaise (une icône = une fonction)',
    run: async (h) => {
      const id = await createTemplate(h, 'document', 'Arbre - Info-bulle étoile');
      await noDefaultYet();
      await openPopup(h);
      const maskOf = (el) => { const cs = getComputedStyle(el, '::before'); return cs.maskImage && cs.maskImage !== 'none' ? cs.maskImage : cs.webkitMaskImage; };
      const star = () => starOf(popup(), id);
      const before = { title: star().title, pressed: star().getAttribute('aria-pressed'), aria: star().getAttribute('aria-label') };
      const glyph = maskOf(star());
      const pinGlyph = maskOf(rowFor(id).querySelector('.tts-pin-btn'));
      const toolbarGlyph = maskOf(document.getElementById('btn-set-default-template'));
      await clickEl(h, star()); await h.sleep(300);
      const after = { title: star().title, pressed: star().getAttribute('aria-pressed') };
      await clickEl(h, star()); await h.sleep(300);
      popup().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const role = (text) => /démarrage/.test(text) && /document/.test(text);
      const pass = before.title === I18n.t('templateTree.default.setTip') && after.title === I18n.t('templateTree.default.clearTip') && before.title !== after.title
        && role(before.title) && role(after.title) && before.pressed === 'false' && after.pressed === 'true' && before.aria === I18n.t('templateTree.default.aria')
        && !!glyph && glyph !== 'none' && glyph === toolbarGlyph && glyph !== pinGlyph;
      return { pass, notes: JSON.stringify({ before, after, sameAsToolbar: glyph === toolbarGlyph, sameAsPin: glyph === pinGlyph }) };
    },
  });

  cases.push({
    id: 'tree_row_star_ignores_a_second_click_while_the_first_is_being_written',
    description: 'Deux étoiles cliquées dans le même instant : seule la première part (le second lot partirait d’un cache qui ne porte pas encore le premier et laisserait deux modèles marqués dans Grist)',
    run: async (h) => {
      const idA = await createTemplate(h, 'document', 'Arbre - Étoile double clic A');
      const idB = await createTemplate(h, 'document', 'Arbre - Étoile double clic B');
      await noDefaultYet();
      await openPopup(h);
      const rec = recordBatches();
      try {
        const starA = starOf(popup(), idA), starB = starOf(popup(), idB);
        click(starA); click(starB);
        await h.sleep(400);
      } finally { rec.stop(); }
      const flags = flaggedNow();
      const defaultId = String(Templates.getDefaultId());
      await clickEl(h, starOf(popup(), idA)); await h.sleep(300);
      popup().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const pass = flags.join() === String(idA) && defaultId === String(idA) && rec.sent.join() === '1' && flaggedNow().length === 0;
      return { pass, notes: JSON.stringify({ flags, defaultId, batches: rec.sent }) };
    },
  });

  cases.push({
    id: 'tree_row_star_texts_follow_the_interface_language',
    description: 'La liste se bâtit à chaque ouverture dans la langue de la page : en anglais, la mention de la ligne du modèle par défaut et les info-bulles de l’étoile sont celles de l’anglais, en français celles du français',
    run: async (h) => {
      const id = await createTemplate(h, 'document', 'Arbre - Étoile en anglais');
      await noDefaultYet();
      await openPopup(h);
      await clickEl(h, starOf(popup(), id)); await h.sleep(300);
      const lang = I18n.getLang();
      let fr, en;
      try {
        fr = { note: rowFor(id).querySelector('.tts-default-note').textContent, title: starOf(popup(), id).title };
        popup().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await h.sleep(150);
        I18n.setLang('en');
        await openPopup(h); await h.sleep(150);
        en = { note: rowFor(id).querySelector('.tts-default-note').textContent, title: starOf(popup(), id).title, aria: starOf(popup(), id).getAttribute('aria-label') };
      } finally { I18n.setLang(lang); await h.sleep(100); }
      await clickEl(h, starOf(popup(), id)); await h.sleep(300);
      popup().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const pass = fr.note === 'au démarrage' && en.note === 'at startup' && /when the widget starts/.test(en.title) && /whole Grist document/.test(en.title) && /widget starts/.test(en.aria) && fr.title !== en.title && /démarrage du widget/.test(fr.title);
      return { pass, notes: JSON.stringify({ fr, en }) };
    },
  });

  cases.push({
    id: 'tree_programmatic_value_write_without_change_event_still_syncs_trigger',
    description: 'Une écriture DIRECTE de .value (comme plusieurs endroits réels de js/main.js, ex. templateSelect.value = savedId) sans dispatch de change met quand même à jour le libellé du déclencheur - accesseur intercepté',
    run: async (h) => {
      const idA = await createTemplate(h, 'document', 'Arbre - Cible A');
      const idB = await createTemplate(h, 'document', 'Arbre - Cible B');
      realSelect().value = idA; // écriture nue, sans dispatchEvent - ce que ferait onNew()/onSave()/etc.
      const labelA = document.querySelector('.tts-trigger-label').textContent;
      realSelect().value = idB;
      const labelB = document.querySelector('.tts-trigger-label').textContent;
      const pass = labelA === 'Arbre - Cible A' && labelB === 'Arbre - Cible B';
      return { pass, notes: JSON.stringify({ labelA, labelB }) };
    },
  });

  cases.push({
    id: 'tree_refresh_template_list_rebuild_reflected_without_manual_refresh',
    description: 'Une reconstruction complète des <option> par refreshTemplateList() (nouveau modèle enregistré) apparaît dans l’arbre sans appel explicite - MutationObserver childList/subtree',
    run: async (h) => {
      await openPopup(h);
      const countBefore = popup().querySelectorAll('.tts-row-leaf[data-template-id]').length;
      const newId = await createTemplate(h, 'document', 'Arbre - Apparu après coup');
      await openPopup(h);
      const found = rowFor(newId);
      const countAfter = popup().querySelectorAll('.tts-row-leaf[data-template-id]').length;
      const pass = !!found && countAfter > countBefore;
      return { pass, notes: JSON.stringify({ countBefore, countAfter, found: !!found }) };
    },
  });

  cases.push({
    id: 'tree_escape_closes_popup_and_returns_focus_to_trigger',
    description: 'Échap referme le popup et rend le focus clavier au déclencheur',
    run: async (h) => {
      await createTemplate(h, 'document', 'Arbre - Pour clavier');
      await openPopup(h);
      popup().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await h.sleep(30);
      const pass = !popupOpen() && document.activeElement === trigger();
      return { pass, notes: JSON.stringify({ popupOpen: popupOpen(), activeIsTrigger: document.activeElement === trigger() }) };
    },
  });

  // Régression du 2026-09-28 (Antoine : "quand on clic sur le nom du modèle ça devient un fond bleu, du
  // coup le dropdown est broken et on ne peut pas changer de modèle") - un double-clic sur le déclencheur
  // (réflexe hérité du <select> natif) ouvrait puis refermait aussitôt le panneau au 2e clic, laissant
  // seulement le fond de survol du bouton visible. Vérifie la visibilité RÉELLE du panneau après un vrai
  // double-clic (display calculé + elementFromPoint sur une ligne), pas seulement la classe is-open -
  // exigence d'Antoine après les régressions du 2026-09-19/28 (tests d'attribut qui ne prouvent rien).
  cases.push({
    id: 'tree_double_click_trigger_keeps_popup_visible',
    description: 'Un double-clic rapide sur le déclencheur (réflexe "ancien <select>") laisse le panneau réellement ouvert et cliquable, pas juste refermé avec le fond de survol du bouton',
    run: async (h) => {
      const id = await createTemplate(h, 'document', 'Arbre - Double-clic');
      if (popupOpen()) await clickEl(h, trigger());
      const t = trigger();
      // detail: 2 sur le 2e clic reproduit ce que le navigateur pose RÉELLEMENT sur le 2e clic d'un
      // authentique double-clic (un MouseEvent scripté sans detail explicite vaut 0, comme un simple clic
      // isolé - cf. le garde correspondant dans js/template-tree-select.js) : sans ce detail, ce scénario
      // ne testerait pas la même chose qu'un vrai double-clic souris.
      t.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, detail: 1 }));
      t.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, detail: 1 }));
      t.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
      t.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, detail: 2 }));
      t.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, detail: 2 }));
      t.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 2 }));
      await h.sleep(30);
      const display = getComputedStyle(popup()).display;
      const row = rowFor(id);
      let elAtRow = null;
      if (row) {
        const rect = row.getBoundingClientRect();
        elAtRow = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      }
      const rowReachable = !!row && (elAtRow === row || row.contains(elAtRow));
      const pass = popupOpen() && display !== 'none' && rowReachable;
      return { pass, notes: JSON.stringify({ popupOpen: popupOpen(), display, rowFound: !!row, rowReachable }) };
    },
  });

  // Régression du 2026-09-28, cause réelle (Antoine : "fond bleu au clic, dropdown broken") : #v2-title-cluster
  // (css/toolbar-v2.css) a `overflow: hidden` - conçu pour l'ancien <select> natif, dont le menu s'ouvre au
  // niveau du système et n'est donc JAMAIS affecté par l'overflow d'un ancêtre. Le panneau de l'arbre, lui,
  // vivait dans ce même bloc : à l'ouverture, le focus posé sur la ligne sélectionnée faisait défiler ce
  // bloc de 28px de haut (mesuré : scrollTop passait à 38), poussant le déclencheur hors du cadre visible -
  // ne laissant apparaître que le fond bleu clair de la ligne sélectionnée. `.is-open`/`aria-expanded` valent
  // pourtant `true` tout du long, donc un test qui ne vérifie que ces attributs (comme les scénarios
  // existants ci-dessus, écrits avant que ce panneau n'existe dans un `#v2-title-cluster`) ne l'aurait
  // jamais détecté - seul un test de rendu RÉEL (rect + elementFromPoint + scrollTop de l'ancêtre) le peut.
  cases.push({
    id: 'tree_trigger_stays_visible_when_popup_opens',
    description: '#v2-title-cluster (overflow:hidden) ne doit plus jamais faire défiler/disparaître le déclencheur quand le panneau de l\'arbre s\'ouvre - le déclencheur reste dans la fenêtre et réellement cliquable',
    run: async (h) => {
      await createTemplate(h, 'document', 'Arbre - Visibilité déclencheur');
      const cluster = document.getElementById('v2-title-cluster');
      const scrollBefore = cluster.scrollTop;
      await openPopup(h);
      const t = trigger();
      const rect = t.getBoundingClientRect();
      const elAtTrigger = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      const triggerReachable = elAtTrigger === t || t.contains(elAtTrigger);
      const triggerFullyInViewport = rect.top >= 0 && rect.bottom <= window.innerHeight && rect.width > 0 && rect.height > 0;
      const scrollAfter = cluster.scrollTop;
      // Le panneau lui-même doit être réellement atteignable là où il s'affiche, pas seulement `is-open`.
      const popupRect = popup().getBoundingClientRect();
      const elAtPopup = document.elementFromPoint(popupRect.left + 10, popupRect.top + 10);
      const popupReachable = popup().contains(elAtPopup);
      const pass = triggerReachable && triggerFullyInViewport && scrollAfter === scrollBefore && popupReachable;
      return { pass, notes: JSON.stringify({ scrollBefore, scrollAfter, triggerReachable, triggerFullyInViewport, popupReachable, rect: rect.toJSON() }) };
    },
  });

  // Bug suivant signalé par Antoine (2026-09-28, après le correctif ci-dessus) : "dès que je fais la
  // moindre action la liste disparait... que ca soit une tentative de scroll ou un clic". `.tts-popup` a
  // overflow-y:auto (liste longue, cf. CSS) - un scroll de la liste elle-même ne bubble pas mais reste
  // intercepté en phase de capture par l'écouteur scroll posé sur `window` (fermeture sur scroll d'un
  // ANCÊTRE qui déplacerait le panneau). Sans garde, la moindre molette au-dessus de la liste la refermait
  // aussitôt et remettait son scrollTop à 0 - tout modèle au-delà de la hauteur visible (~360px) devenait
  // impossible à atteindre.
  cases.push({
    id: 'tree_internal_list_scroll_does_not_close_popup',
    description: 'Faire défiler la liste elle-même (molette au-dessus du panneau, overflow-y:auto) ne doit jamais la refermer - seul un scroll hors du panneau doit le faire',
    run: async (h) => {
      const ids = [];
      for (let i = 0; i < 15; i++) ids.push(await createTemplate(h, 'document', 'Arbre-scroll ' + i));
      await openPopup(h);
      const p = popup();
      const scrollable = p.scrollHeight > p.clientHeight;
      const targetScrollTop = p.scrollHeight - p.clientHeight;
      p.scrollTop = targetScrollTop;
      p.dispatchEvent(new Event('scroll', { bubbles: false }));
      await h.sleep(30);
      const stillOpenAfterInternalScroll = popupOpen();
      const scrollTopKept = p.scrollTop === targetScrollTop;
      // Une sélection tout en bas de la liste doit rester atteignable après ce scroll.
      const lastRow = rowFor(ids[ids.length - 1]);
      const lastRowRect = lastRow.getBoundingClientRect();
      const elAtLastRow = document.elementFromPoint(lastRowRect.left + 5, lastRowRect.top + 5);
      const lastRowReachable = lastRow.contains(elAtLastRow) || elAtLastRow === lastRow;
      // Un scroll qui vient d'ailleurs (page/ancêtre) doit toujours fermer le panneau - pas de régression inverse.
      document.scrollingElement.dispatchEvent(new Event('scroll', { bubbles: false }));
      await h.sleep(30);
      const closedByOuterScroll = !popupOpen();
      const pass = scrollable && stillOpenAfterInternalScroll && scrollTopKept && lastRowReachable && closedByOuterScroll;
      return { pass, notes: JSON.stringify({ scrollable, stillOpenAfterInternalScroll, scrollTopKept, lastRowReachable, closedByOuterScroll }) };
    },
  });

  // Complément mesuré par le coordinateur (2026-09-28) : Chromium garde le scrollTop de .tts-popup d'une
  // fermeture à l'autre. Sans remise à zéro à l'ouverture, rouvrir après avoir défilé montrait une liste
  // toujours scrollée à un endroit qui ne correspondait plus à la sélection courante.
  cases.push({
    id: 'tree_reopen_scrolls_selected_row_into_view_not_stale_position',
    description: 'Rouvrir le panneau après avoir choisi un modèle tout en bas de la liste doit le montrer directement visible - jamais la position de défilement de la fermeture précédente',
    run: async (h) => {
      // Zéro-paddé (00..14) : le tri est alphabétique (byName, js/template-organizer.js), donc "14" non
      // paddé trierait AVANT "2".."9" (comparaison de chaînes) et ne serait pas en bas de la liste - piège
      // relevé par le coordinateur (mesure indépendante 2026-09-28), le nom d'origine "Arbre-reouverture 14"
      // se retrouvait vers le HAUT, rendant le test vrai par accident (rien à faire défiler pour l'atteindre).
      const ids = [];
      for (let i = 0; i < 15; i++) ids.push(await createTemplate(h, 'document', 'Arbre-reouverture ' + String(i).padStart(2, '0')));
      const lastId = ids[ids.length - 1];
      await openPopup(h);
      const p = popup();
      // Défilement RÉEL vers le bas (pas juste le clic, qui ne scrolle pas tout seul) pour révéler la
      // dernière ligne, puis la sélectionner - .tts-popup garde ensuite ce scrollTop en mémoire à la
      // fermeture (Chromium, cf. js/template-tree-select.js:openPopup) : c'est CE scrollTop périmé que la
      // réouverture doit écraser, pas un scrollTop resté à 0 faute d'avoir jamais bougé.
      p.scrollTop = p.scrollHeight - p.clientHeight;
      p.dispatchEvent(new Event('scroll'));
      await h.sleep(30);
      await clickEl(h, rowFor(lastId));
      await h.sleep(200);
      await openPopup(h);
      const selectedRow = p.querySelector('.tts-row[aria-selected="true"]');
      const found = !!selectedRow;
      let visible = false;
      if (selectedRow) {
        const r = selectedRow.getBoundingClientRect();
        const pr = p.getBoundingClientRect();
        visible = r.top >= pr.top && r.bottom <= pr.bottom;
      }
      const pass = found && visible;
      return { pass, notes: JSON.stringify({ found, visible, scrollTop: p.scrollTop }) };
    },
  });

  // --- Repli et clavier (défauts relevés le 2026-09-28, choisis par Antoine pour correction) ---------
  cases.push({
    id: 'tree_attach_failure_falls_back_to_native_select',
    description: 'Si la construction de l’arbre échoue à l’attache, le <select> natif redevient visible/utilisable plutôt que rester masqué sans remplacement',
    run: async () => {
      const sel = realSelect();
      const orig = TemplateOrganizer.buildView;
      TemplateOrganizer.buildView = () => { throw new Error('panne simulée pour le test'); };
      let threw = false;
      try {
        TemplateTreeSelect.attach(sel);
      } catch (e) {
        threw = true;
      } finally {
        TemplateOrganizer.buildView = orig;
      }
      const display = getComputedStyle(sel).display;
      const tabIndex = sel.tabIndex;
      const stillNative = display !== 'none' && tabIndex !== -1 && !sel.hasAttribute('aria-hidden') && !trigger();
      // Ré-attache pour de bon avant de rendre la main à la suite du fichier - sinon toutes les cases
      // suivantes tourneraient sans arbre du tout.
      TemplateTreeSelect.attach(sel);
      const recovered = !!trigger() && getComputedStyle(sel).display === 'none';
      const pass = threw && stillNative && recovered;
      return { pass, notes: JSON.stringify({ threw, display, tabIndex, stillNative, recovered }) };
    },
  });

  cases.push({
    id: 'tree_end_key_focuses_last_visible_row',
    description: 'La touche Fin (End) déplace le focus clavier roulant sur la dernière ligne visible du panneau',
    run: async (h) => {
      await openPopup(h);
      const rows = Array.from(popup().querySelectorAll('.tts-row'));
      const last = rows[rows.length - 1];
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
      await h.sleep(30);
      const pass = document.activeElement === last;
      popup().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await h.sleep(30);
      return { pass, notes: JSON.stringify({ pass, lastIsOrganizeRow: last.classList.contains('tts-row-organize') }) };
    },
  });

  cases.push({
    id: 'tree_tab_closes_popup_and_returns_focus_to_trigger',
    description: 'Tab dans le panneau referme le panneau et rend le focus au déclencheur, plutôt que de laisser le panneau ouvert avec le focus parti ailleurs (le panneau vit dans document.body, hors de l’ordre naturel du DOM)',
    run: async (h) => {
      await openPopup(h);
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
      await h.sleep(30);
      const pass = !popupOpen() && document.activeElement === trigger();
      return { pass, notes: JSON.stringify({ popupOpen: popupOpen(), focusIsTrigger: document.activeElement === trigger() }) };
    },
  });

  // --- Dossier déplié / replié par défaut (29/09, demande d'Antoine) : réglage PAR UTILISATEUR, écrit depuis « Organiser mes documents »
  // (dev-tests/scenarios-template-organize.js), lu ici à chaque ouverture de la liste. Ligne d'état = une ligne de la table de préférences avec
  // ModeleId 0 et le chemin du dossier (cf. js/template-preferences.js). ---
  function folderRowByPath(path) { return popup() && popup().querySelector('.tts-row-folder[data-folder-path="' + path + '"]'); }
  function groupOf(folderRow) { return folderRow && folderRow.nextElementSibling; }
  function isLaidOut(el) { const r = el && el.getBoundingClientRect(); return !!r && r.width > 0 && r.height > 0; }
  async function closeTree(h) { if (popupOpen()) { popup().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await h.sleep(30); } }
  // Retire de la table les lignes que `keep` ne garde pas, puis relit le rangement. Aucune écriture de ce widget ne retire une ligne : c'est ce que fait GFS en supprimant un
  // dossier vide, ou quelqu'un qui nettoie la table.
  async function dropRows(drop) {
    const t = stub().state.rows[TABLE];
    const rowIds = t.id.filter((id, i) => drop({ id, u: t.Utilisateur[i], m: t.ModeleId[i], d: t.Dossier[i] }));
    if (rowIds.length) await stub().applyUserActions([['BulkRemoveRecord', TABLE, rowIds]]);
    await TemplatePreferences.loadForCurrentUser();
  }
  // Depuis la consigne 072 une ligne d'état (ModeleId 0) fait exister son dossier, même sans modèle dedans : un scénario qui en a écrit une la retire à la fin, sinon le dossier
  // resterait dans la liste de tous les scénarios suivants (même page, même table).
  const dropStateRows = () => dropRows((r) => r.m === 0);
  async function tidyFolders(paths, ids) {
    for (const path of paths) await TemplatePreferences.setFolderCollapsed(path, false);
    for (const id of ids) { await TemplatePreferences.setFolder(id, ''); await TemplatePreferences.setPinned(id, false); }
    await dropStateRows();
  }

  cases.push({
    id: 'tree_folder_set_collapsed_by_default_opens_collapsed_and_other_folders_stay_expanded',
    description: 'Un dossier réglé « replié par défaut » par cette personne s’ouvre replié dans la liste (contenu masqué, caret fermé), un autre dossier reste déplié - le comportement historique (tout déplié) ne change pas sans réglage',
    run: async (h) => {
      const idA = await createTemplate(h, 'document', 'Arbre - Repli A');
      const idB = await createTemplate(h, 'document', 'Arbre - Repli B');
      await TemplatePreferences.setFolder(idA, 'Arbre-Repli-1');
      await TemplatePreferences.setFolder(idB, 'Arbre-Repli-2');
      await openPopup(h);
      const before = { one: folderRowByPath('Arbre-Repli-1').getAttribute('aria-expanded'), two: folderRowByPath('Arbre-Repli-2').getAttribute('aria-expanded') };
      await closeTree(h);
      await TemplatePreferences.setFolderCollapsed('Arbre-Repli-2', true);
      await openPopup(h);
      const one = folderRowByPath('Arbre-Repli-1'), two = folderRowByPath('Arbre-Repli-2');
      const result = {
        before,
        oneExpanded: one.getAttribute('aria-expanded'), oneLeafShown: isLaidOut(rowFor(idA)),
        twoExpanded: two.getAttribute('aria-expanded'), twoGroupDisplay: getComputedStyle(groupOf(two)).display, twoLeafShown: isLaidOut(rowFor(idB)),
      };
      await closeTree(h);
      await tidyFolders(['Arbre-Repli-2'], [idA, idB]);
      const pass = before.one === 'true' && before.two === 'true' && result.oneExpanded === 'true' && result.oneLeafShown
        && result.twoExpanded === 'false' && result.twoGroupDisplay === 'none' && !result.twoLeafShown;
      return { pass, notes: JSON.stringify(result) };
    },
  });

  cases.push({
    id: 'tree_folder_opened_by_hand_stays_open_while_panel_redraws_and_defaults_again_on_reopen',
    description: 'Un dossier replié par défaut, déplié à la main, reste déplié quand le panneau se redessine (clic sur une épingle) ; fermé puis rouvert, il redevient replié',
    run: async (h) => {
      const idA = await createTemplate(h, 'document', 'Arbre - Repli main A');
      const idB = await createTemplate(h, 'document', 'Arbre - Repli main B');
      await TemplatePreferences.setFolder(idA, 'Arbre-Main-1');
      await TemplatePreferences.setFolder(idB, 'Arbre-Main-2');
      await TemplatePreferences.setFolderCollapsed('Arbre-Main-2', true);
      await openPopup(h);
      await clickEl(h, folderRowByPath('Arbre-Main-2'));
      const opened = { expanded: folderRowByPath('Arbre-Main-2').getAttribute('aria-expanded'), shown: isLaidOut(rowFor(idB)) };
      await clickEl(h, rowFor(idA).querySelector('.tts-pin-btn')); // écriture -> render() pendant que le panneau est ouvert
      await h.sleep(60);
      const afterRedraw = { open: popupOpen(), expanded: folderRowByPath('Arbre-Main-2').getAttribute('aria-expanded'), shown: isLaidOut(rowFor(idB)) };
      await closeTree(h);
      await openPopup(h);
      const reopened = { expanded: folderRowByPath('Arbre-Main-2').getAttribute('aria-expanded'), shown: isLaidOut(rowFor(idB)) };
      await closeTree(h);
      await tidyFolders(['Arbre-Main-2'], [idA, idB]);
      const pass = opened.expanded === 'true' && opened.shown && afterRedraw.open && afterRedraw.expanded === 'true' && afterRedraw.shown
        && reopened.expanded === 'false' && !reopened.shown;
      return { pass, notes: JSON.stringify({ opened, afterRedraw, reopened }) };
    },
  });

  cases.push({
    id: 'tree_folder_default_is_per_user_and_state_rows_do_not_leak_into_pins_and_folders',
    description: 'L’état d’un dossier posé par UNE AUTRE personne est ignoré ; celui de la personne courante survit à un rechargement des préférences ; les lignes d’état (ModeleId 0) ne se retrouvent pas dans getCached() (ce ne sont pas des modèles) mais, depuis la consigne 072 (17/11), font exister leur dossier : il figure dans les dossiers proposés, même sans modèle',
    run: async (h) => {
      const id = await createTemplate(h, 'document', 'Arbre - Repli perso');
      await TemplatePreferences.setFolder(id, 'Arbre-Perso-1');
      await TemplatePreferences.setFolderCollapsed('Arbre-Perso-2', true); // dossier sans modèle : l'état existe quand même
      await stub().applyUserActions([['AddRecord', TABLE, null, { Utilisateur: 'autre@exemple.fr', ModeleId: 0, Epingle: false, Dossier: 'Arbre-Perso-1', Replie: true }]]);
      await TemplatePreferences.loadForCurrentUser();
      const result = {
        otherUserIgnored: TemplatePreferences.isFolderCollapsed('Arbre-Perso-1') === false,
        ownStateSurvivesReload: TemplatePreferences.isFolderCollapsed('Arbre-Perso-2') === true,
        noZeroKeyInCache: !('0' in TemplatePreferences.getCached()),
        foldersListed: TemplatePreferences.listFolders(),
      };
      await TemplatePreferences.setFolderCollapsed('Arbre-Perso-2', false);
      await tidyFolders([], [id]);
      const pass = result.otherUserIgnored && result.ownStateSurvivesReload && result.noZeroKeyInCache
        && result.foldersListed.includes('Arbre-Perso-1') && result.foldersListed.includes('Arbre-Perso-2');
      return { pass, notes: JSON.stringify(result) };
    },
  });


  // --- Retours d'Antoine du 2026-10-01 sur la liste des modèles : noms plus sobres, « Organiser » dans le panneau, plus de ligne « Nouveau modèle », renommage sur place.
  // Les mesures à la vraie souris et à 700x400 : dev-tests/verify-template-menu-mouse.mjs (groupe Node `templateMenuMouse`). ---
  cases.push({
    id: 'tree_rows_are_sober_same_size_as_the_toolbar_menus',
    description: 'Les noms de la liste des modèles font la taille des menus au survol de la barre (12,5 px), pas les 16 px hérités de <body> : modèle en graisse normale, dossier en demi-gras (600), jamais en gras plein',
    run: async (h) => {
      const idA = await createTemplate(h, 'document', 'Sobre - Modèle rangé');
      await TemplatePreferences.setFolder(idA, 'Sobre - Dossier');
      TemplateTreeSelect.refresh();
      await openPopup(h);
      const cs = (el) => { const c = getComputedStyle(el.querySelector('.tts-row-label')); return { size: parseFloat(c.fontSize), weight: Number(c.fontWeight) }; };
      const leaf = cs(rowFor(idA));
      const folder = cs(folderRowByPath('Sobre - Dossier'));
      const flyoutRow = parseFloat(getComputedStyle(document.querySelector('.v2-hover-row')).fontSize);
      await closeTree(h);
      await tidyFolders([], [idA]);
      const pass = leaf.size === flyoutRow && folder.size === flyoutRow && leaf.size <= 13 && leaf.weight <= 500 && folder.weight === 600;
      return { pass, notes: JSON.stringify({ leaf, folder, flyoutRow }) };
    },
  });

  cases.push({
    id: 'tree_has_no_new_template_row_the_plus_button_does_that',
    description: 'La liste ne propose plus de ligne « — Nouveau modèle — » en tête (le bouton « + » de la barre sert à ça) ; l’état « pas encore enregistré » reste affiché par le déclencheur',
    run: async (h) => {
      await createTemplate(h, 'document', 'Sans ligne nouveau');
      await openPopup(h);
      const rows = Array.from(popup().querySelectorAll('.tts-row'));
      const newOptionText = I18n.t('template.newOption');
      const emptyIdRow = rows.some((r) => r.dataset.templateId === '');
      const newLabelRow = rows.some((r) => r.textContent.trim() === newOptionText);
      const firstIsATemplate = !!rows[0] && (rows[0].classList.contains('tts-row-folder') || rows[0].dataset.templateId !== '');
      await closeTree(h);
      await h.clickButton('btn-new');
      await h.sleep(60);
      const triggerLabel = trigger().querySelector('.tts-trigger-label').textContent;
      const pass = rows.length > 0 && !emptyIdRow && !newLabelRow && firstIsATemplate && triggerLabel === newOptionText;
      return { pass, notes: JSON.stringify({ rows: rows.length, emptyIdRow, newLabelRow, firstIsATemplate, triggerLabel }) };
    },
  });

  cases.push({
    id: 'tree_header_holds_organize_button_top_right_and_opens_the_window',
    description: '« Organiser mes documents » est en haut à droite du panneau (plus dans la barre), reste visible quand la liste défile, referme le panneau et ouvre la fenêtre ; à sa fermeture le focus revient au déclencheur',
    run: async (h) => {
      await createTemplate(h, 'document', 'Entête - Un');
      await openPopup(h);
      const btn = document.getElementById('btn-organize-templates');
      const head = popup().firstElementChild;
      const inBar = !!document.querySelector('#toolbar-top #btn-organize-templates');
      const pr = popup().getBoundingClientRect();
      const br = btn.getBoundingClientRect();
      const topRight = head.classList.contains('tts-head') && head.contains(btn) && br.right <= pr.right - 1 && pr.right - br.right < 16 && br.top >= pr.top && br.bottom <= pr.top + 40;
      // La liste défile, l'en-tête reste en haut du panneau (sticky) : le bouton reste atteignable.
      popup().scrollTop = popup().scrollHeight;
      await h.sleep(30);
      const br2 = btn.getBoundingClientRect();
      const stillVisible = Math.abs(br2.top - br.top) <= 1 && popup().scrollTop >= 0;
      const hasLabel = btn.textContent.trim() === I18n.t('templateTree.organize') && btn.title === I18n.t('toolbar.organizeTemplates') && btn.getAttribute('aria-label') === I18n.t('toolbar.organizeTemplates');
      popup().scrollTop = 0;
      await clickEl(h, btn);
      await h.sleep(120);
      const modalIsOpen = getComputedStyle(document.getElementById('template-organize-modal')).display !== 'none';
      const popupClosed = !popupOpen();
      document.getElementById('template-organize-close').click();
      await h.sleep(150);
      const focusBack = document.activeElement === trigger();
      const pass = !inBar && topRight && stillVisible && hasLabel && modalIsOpen && popupClosed && focusBack;
      return { pass, notes: JSON.stringify({ inBar, topRight, stillVisible, hasLabel, modalIsOpen, popupClosed, focusBack, pr: [pr.left, pr.right, pr.top], br: [br.left, br.right, br.top, br.bottom] }) };
    },
  });

  // Audit UI/UX du 04/11 (carte « Corriger l'en-tête qui laisse voir le texte de la liste des modèles ? », réponse « Oui, le corriger »). Le panneau a 4 px de marge intérieure et l'en-
  // tête (sticky) les couvre par une marge négative ; collé avec `top: 0`, il se posait pourtant 4 px SOUS le bord du panneau, là où le texte qui défile (« ÉPINGLÉS », le trait du
  // modèle épinglé) passait au-dessus de lui. Le cas force le défilement (le panneau est ramené à une hauteur plus petite que sa liste), puis mesure : le haut de l'en-tête est
  // au bord du panneau, et le point juste sous ce bord appartient à l'en-tête, pas à une ligne de la liste.
  cases.push({
    id: 'tree_sticky_header_sits_flush_at_the_panel_edge_so_no_list_text_shows_above_it',
    description: 'Quand la liste des modèles défile, l\'en-tête (« Modèles », « Organiser ») reste collé au bord haut du panneau : aucune bande de 4 px au-dessus où le texte de la liste passerait (audit UI/UX du 04/11)',
    run: async (h) => {
      await createTemplate(h, 'document', 'Collé - Un');
      await createTemplate(h, 'document', 'Collé - Deux');
      await openPopup(h);
      const pop = popup();
      const head = pop.querySelector('.tts-head');
      const savedMax = pop.style.maxHeight;
      let measured;
      try {
        pop.style.maxHeight = (head.offsetHeight + 30) + 'px';
        await h.sleep(30);
        const overflow = pop.scrollHeight - pop.clientHeight;
        pop.scrollTop = Math.min(pop.scrollHeight - pop.clientHeight, 40);
        await h.sleep(60);
        const pr = pop.getBoundingClientRect();
        const edge = pr.top + pop.clientTop; // bord haut de la zone qui défile
        const hr = head.getBoundingClientRect();
        const probe = document.elementFromPoint(pr.left + 40, edge + 1);
        const probeInHead = !!probe && !!probe.closest('.tts-head');
        const probeLow = document.elementFromPoint(pr.left + 40, edge + 3);
        const lowInHead = !!probeLow && !!probeLow.closest('.tts-head');
        measured = { overflow, scrollTop: pop.scrollTop, gap: Math.round((hr.top - edge) * 10) / 10, probeInHead, lowInHead, probe: probe && (probe.className || probe.tagName) };
      } finally {
        pop.style.maxHeight = savedMax;
        pop.scrollTop = 0;
        await closeTree(h);
      }
      const pass = measured.overflow > 8 && measured.scrollTop > 0 && Math.abs(measured.gap) <= 0.5 && measured.probeInHead && measured.lowInHead;
      return { pass, notes: JSON.stringify(measured) };
    },
  });

  cases.push({
    id: 'tree_arrow_up_from_first_row_reaches_search_then_tab_organize_and_arrow_down_comes_back',
    description: 'Au clavier : Flèche haut depuis la première ligne atteint le champ de recherche de l’en-tête, Tab de là passe à « Organiser » (qui n’est plus dans l’ordre de tabulation de la barre), Flèche bas revient à la première ligne, Échap referme',
    run: async (h) => {
      await createTemplate(h, 'document', 'Clavier - Un');
      await openPopup(h);
      const rows = Array.from(popup().querySelectorAll('.tts-row'));
      rows[0].focus();
      const key = (el, k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
      key(document.activeElement, 'ArrowUp');
      await h.sleep(20);
      const onSearch = document.activeElement === searchField();
      key(document.activeElement, 'Tab');
      await h.sleep(20);
      const onOrganize = document.activeElement === document.getElementById('btn-organize-templates');
      key(document.activeElement, 'ArrowDown');
      await h.sleep(20);
      const backOnFirst = document.activeElement === rows[0];
      key(document.activeElement, 'ArrowUp');
      key(document.activeElement, 'Escape');
      await h.sleep(30);
      const pass = onSearch && onOrganize && backOnFirst && !popupOpen() && document.activeElement === trigger();
      return { pass, notes: JSON.stringify({ onSearch, onOrganize, backOnFirst, popupOpen: popupOpen(), focusIsTrigger: document.activeElement === trigger() }) };
    },
  });

  cases.push({
    id: 'tree_without_any_template_says_so_and_keeps_organize_reachable',
    description: 'Sans aucun modèle enregistré, la liste dit « Aucun document enregistré. » (plus de ligne « Nouveau modèle » pour la remplir) et « Organiser » reste là, avec le focus pour qu’Échap marche',
    run: async (h) => {
      await h.resetEditor();
      const original = Templates.getCached;
      Templates.getCached = () => [];
      let result;
      try {
        TemplateTreeSelect.refresh();
        await openPopup(h);
        const empty = popup().querySelector('.tts-empty');
        const rows = popup().querySelectorAll('.tts-row').length;
        const focusOnOrganize = document.activeElement === document.getElementById('btn-organize-templates');
        popup().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        await h.sleep(30);
        result = { empty: !!empty && empty.querySelector('.pp-empty-title').textContent === I18n.t('templateTree.empty') && !!empty.querySelector('.pp-empty-action'), rows, focusOnOrganize, closed: !popupOpen() };
      } finally {
        Templates.getCached = original;
        TemplateTreeSelect.refresh();
      }
      const pass = result.empty && result.rows === 0 && result.focusOnOrganize && result.closed;
      return { pass, notes: JSON.stringify(result) };
    },
  });

  cases.push({
    id: 'tree_rename_field_replaces_the_trigger_in_place_and_new_name_shows',
    description: 'Le crayon « Renommer » fait apparaître le champ du nom À LA PLACE du déclencheur (pas à côté), à sa largeur ; Entrée le referme et le déclencheur montre le nouveau nom (étoile gardée) avant même l’enregistrement',
    run: async (h) => {
      const id = await createTemplate(h, 'document', 'Renommer - Avant');
      await Templates.setDefault(id);
      await TemplateTreeSelect.refresh();
      const wrap = document.querySelector('#v2-title-cluster .tts-wrap');
      const input = document.getElementById('template-name');
      const before = wrap.getBoundingClientRect();
      const clusterBefore = document.getElementById('v2-title-cluster').getBoundingClientRect();
      await clickEl(h, document.getElementById('btn-rename-template'));
      await h.sleep(50);
      const wrapDisplay = getComputedStyle(wrap).display;
      const triggerVisible = isLaidOut(trigger());
      const ir = input.getBoundingClientRect();
      const clusterOpen = document.getElementById('v2-title-cluster').getBoundingClientRect();
      const inPlace = !input.hidden && Math.abs(ir.left - before.left) <= 2 && Math.abs(ir.width - before.width) <= 2;
      const barDidNotMove = Math.abs(clusterOpen.width - clusterBefore.width) <= 2;
      const focused = document.activeElement === input;
      input.value = 'Renommer - Après';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      await h.sleep(60);
      const label = trigger().querySelector('.tts-trigger-label').textContent;
      const backToTrigger = getComputedStyle(wrap).display !== 'none' && input.hidden;
      await h.clickButton('btn-save');
      await h.sleep(400);
      const savedName = (Templates.getCached().find((t) => String(t.id) === String(id)) || {}).nom;
      const labelAfterSave = trigger().querySelector('.tts-trigger-label').textContent;
      await Templates.setDefault(null);
      await TemplateTreeSelect.refresh();
      const pass = wrapDisplay === 'none' && !triggerVisible && inPlace && barDidNotMove && focused && label === 'Renommer - Après ★' && backToTrigger && savedName === 'Renommer - Après' && labelAfterSave === 'Renommer - Après ★';
      return { pass, notes: JSON.stringify({ wrapDisplay, triggerVisible, inPlace, barDidNotMove, focused, label, backToTrigger, savedName, labelAfterSave, before: [before.left, before.width], input: [ir.left, ir.width] }) };
    },
  });

  // Toutes les touches du panneau, depuis une ligne, un dossier, une ligne de dossier et « Organiser » : où va le focus, ce qui s'ouvre ou se ferme, et si le navigateur garde la touche
  // (defaultPrevented faux : Tab et Entrée sur « Organiser » lui restent).
  cases.push({
    id: 'tree_keyboard_map_from_rows_folders_and_organize',
    description: 'Au clavier, le panneau suit le patron « arbre » : flèches, Début, Fin, Droite et Gauche sur un dossier ou une ligne de dossier, Entrée et Espace, Échap et Tab, depuis une ligne comme depuis « Organiser » (touche gardée par le navigateur quand elle ne sert pas)',
    run: async (h) => {
      const idA = await createTemplate(h, 'document', 'Clavier carte - A');
      const idB = await createTemplate(h, 'document', 'Clavier carte - B');
      await TemplatePreferences.setFolder(idA, 'Clavier-Carte');
      const checks = {};
      const press = (k, shiftKey) => { const ev = new KeyboardEvent('keydown', { key: k, shiftKey: !!shiftKey, bubbles: true, cancelable: true }); document.activeElement.dispatchEvent(ev); return ev.defaultPrevented; };
      const rowsNow = () => Array.from(popup().querySelectorAll('.tts-row')).filter(r => !r.closest('.tts-group.is-collapsed'));
      const organize = () => document.getElementById('btn-organize-templates');
      const search = () => popup().querySelector('.tts-head .tts-search');
      const reopen = async () => { await closeTree(h); await openPopup(h); };
      try {
        await openPopup(h);
        let rows = rowsNow();
        const last = rows[rows.length - 1];
        rows[1].focus();
        checks.down = press('ArrowDown') === true && document.activeElement === rows[2];
        checks.up = press('ArrowUp') === true && document.activeElement === rows[1];
        checks.home = press('Home') === true && document.activeElement === rows[0];
        checks.end = press('End') === true && document.activeElement === last;
        checks.downOnLast = press('ArrowDown') === true && document.activeElement === last;
        rows[0].focus();
        // L'en-tête se parcourt dans l'ordre où il se lit : le champ de recherche (Flèche haut depuis la première ligne ; Flèche bas le quitte pour la première ligne), puis « Organiser » (Tab).
        checks.upOnFirstReachesSearch = press('ArrowUp') === true && document.activeElement === search();
        checks.searchDown = press('ArrowDown') === true && document.activeElement === rows[0];
        search().focus();
        checks.searchTabGoesToOrganize = press('Tab') === true && document.activeElement === organize() && popupOpen();
        // Depuis « Organiser » : le parcours continue dans les lignes, Gauche et Maj + Tab reviennent au champ, les autres flèches sont gardées sans rien faire, Entrée et Espace restent au clic du bouton.
        checks.organizeDown = press('ArrowDown') === true && document.activeElement === rows[0];
        organize().focus();
        checks.organizeEnd = press('End') === true && document.activeElement === last;
        organize().focus();
        checks.organizeKeptKeys = ['ArrowUp', 'Home', 'ArrowRight'].every(k => press(k) === true && document.activeElement === organize());
        checks.organizeLeftGoesToSearch = press('ArrowLeft') === true && document.activeElement === search();
        organize().focus();
        checks.organizeShiftTabGoesToSearch = press('Tab', true) === true && document.activeElement === search() && popupOpen();
        organize().focus();
        checks.organizeNativeKeys = ['Enter', ' '].every(k => press(k) === false && document.activeElement === organize() && popupOpen());
        checks.organizeOtherKey = press('a') === false && document.activeElement === organize();
        checks.organizeEscape = press('Escape') === true && !popupOpen() && document.activeElement === trigger();
        await openPopup(h);
        organize().focus();
        checks.organizeTab = press('Tab') === false && !popupOpen() && document.activeElement === trigger();
        // Un dossier : Gauche le referme, Droite l'ouvre puis entre dedans, Entrée et Espace le replient et le déplient.
        await openPopup(h);
        const folder = folderRowByPath('Clavier-Carte');
        const group = groupOf(folder);
        const expanded = () => folder.getAttribute('aria-expanded');
        folder.focus();
        checks.folderLeftCloses = expanded() === 'true' && press('ArrowLeft') === true && expanded() === 'false' && group.classList.contains('is-collapsed') && document.activeElement === folder;
        checks.folderRightOpens = press('ArrowRight') === true && expanded() === 'true' && !group.classList.contains('is-collapsed') && document.activeElement === folder;
        checks.folderRightEnters = press('ArrowRight') === true && document.activeElement === rowFor(idA);
        folder.focus();
        checks.folderEnterToggles = press('Enter') === true && expanded() === 'false';
        checks.folderSpaceToggles = press(' ') === true && expanded() === 'true';
        // Une ligne dans un dossier : Gauche remonte au dossier ; Droite ne sert pas. Une ligne à la racine : Gauche est gardée sans rien faire.
        rowFor(idA).focus();
        checks.leafRightUnused = press('ArrowRight') === false && document.activeElement === rowFor(idA);
        checks.leafLeftGoesUp = press('ArrowLeft') === true && document.activeElement === folder;
        rowFor(idB).focus();
        checks.rootLeafLeftKept = press('ArrowLeft') === true && document.activeElement === rowFor(idB);
        checks.otherKeyKept = press('Insert') === false && document.activeElement === rowFor(idB);
        // Entrée et Espace choisissent le modèle, referment le panneau et rendent le focus au déclencheur.
        rowFor(idA).focus();
        checks.enterSelects = press('Enter') === true && String(realSelect().value) === String(idA) && !popupOpen() && document.activeElement === trigger();
        await h.sleep(300);
        await openPopup(h);
        rowFor(idB).focus();
        checks.spaceSelects = press(' ') === true && String(realSelect().value) === String(idB) && !popupOpen() && document.activeElement === trigger();
        await h.sleep(300);
        // Sans aucun modèle : les touches de parcours ne font rien (et ne lèvent rien) depuis « Organiser ».
        const original = Templates.getCached;
        Templates.getCached = () => [];
        try {
          TemplateTreeSelect.refresh();
          await reopen();
          organize().focus();
          checks.emptyKeys = ['ArrowDown', 'End', 'ArrowUp', 'Home'].every(k => press(k) === true && document.activeElement === organize() && popupOpen());
        } finally {
          Templates.getCached = original;
          TemplateTreeSelect.refresh();
        }
        await closeTree(h);
      } finally {
        await closeTree(h);
        await tidyFolders(['Clavier-Carte'], [idA, idB]);
      }
      const failed = Object.keys(checks).filter(k => !checks[k]);
      return { pass: Object.keys(checks).length === 29 && failed.length === 0, notes: JSON.stringify({ failed, count: Object.keys(checks).length }) };
    },
  });

  // --- Consigne 072 (17/11, décision du porteur : « le rangement de Publipostage+ fait foi ») : GFS range aussi dans la table des préférences, pour la même personne. Ce que le
  // widget a chargé au démarrage peut donc être dépassé pendant qu'il est ouvert : la table est relue à chaque ouverture de la liste (a) ; un dossier qui n'a que sa ligne d'état
  // (ModeleId 0, celle de « Nouveau dossier » dans GFS) se montre comme un dossier vide (b). « Une autre connexion » = des lignes écrites directement dans la table du stub, sans
  // passer par le widget (Utilisateur vide : sans identification, c'est la personne courante). ---
  const modelRowCount = (id) => { const t = stub().state.rows[TABLE]; return t.id.filter((r, i) => t.ModeleId[i] === id).length; };
  const widgetWrites = () => stub().countActions('AddRecord', TABLE) + stub().countActions('UpdateRecord', TABLE);
  async function otherConnectionWrites(rows) {
    // La colonne Replie manque tant que personne n'a réglé un dossier : une autre connexion (GFS) ne l'écrit pas, elle se lit vide.
    if (rows.some((r) => r.Replie !== undefined) && !('Replie' in stub().state.rows[TABLE])) {
      await stub().applyUserActions([['AddVisibleColumn', TABLE, 'Replie', { type: 'Bool', isFormula: false }]]);
    }
    await stub().applyUserActions(rows.map((r) => ['AddRecord', TABLE, null, Object.assign({ Utilisateur: '', Epingle: false, Dossier: '' }, r)]));
  }

  cases.push({
    id: 'tree_reread_at_each_opening_picks_up_a_row_written_by_another_connection_without_duplicate',
    description: 'GFS range aussi dans la table du rangement : une ligne qu’une autre connexion écrit pendant que le widget est ouvert est lue à l’ouverture suivante de la liste (le modèle apparaît dans son dossier et dans « Épinglés », une fois chacun ; deux lignes pour un même modèle : la dernière fait foi, un seul dossier), le widget n’écrit rien pour cela, et épingler ensuite ce modèle met la ligne de GFS à jour au lieu d’en ajouter une seconde',
    run: async (h) => {
      const idA = await createTemplate(h, 'document', 'Relecture - A');
      const idB = await createTemplate(h, 'document', 'Relecture - B');
      await TemplatePreferences.loadForCurrentUser();
      TemplateTreeSelect.refresh();
      const known = { folder: TemplatePreferences.getFolder(idA), pinned: TemplatePreferences.isPinned(idA) };
      await otherConnectionWrites([
        { ModeleId: idA, Epingle: true, Dossier: 'Relecture-GFS' },
        { ModeleId: idB, Dossier: 'Relecture-Premier' },
        { ModeleId: idB, Dossier: 'Relecture-Dernier' },
      ]);
      const writesBefore = widgetWrites();
      await openPopup(h);
      await h.sleep(150);
      const leaves = (id) => popup().querySelectorAll('.tts-row-leaf[data-template-id="' + id + '"]').length;
      const folderA = folderRowByPath('Relecture-GFS');
      const folderB = folderRowByPath('Relecture-Dernier');
      const seen = {
        aFolder: !!folderA,
        aInFolder: !!folderA && !!groupOf(folderA).querySelector('.tts-row-leaf[data-template-id="' + idA + '"]'),
        aRows: leaves(idA),
        bInLastFolder: !!folderB && !!groupOf(folderB).querySelector('.tts-row-leaf[data-template-id="' + idB + '"]'),
        bNotInFirstFolder: !folderRowByPath('Relecture-Premier'),
        bRows: leaves(idB),
      };
      const widgetWrote = widgetWrites() - writesBefore;
      await closeTree(h);
      await TemplateArrangement.pin(idA, false);
      const t = stub().state.rows[TABLE];
      const rowOfA = t.id.map((id, i) => ({ m: t.ModeleId[i], e: t.Epingle[i], d: t.Dossier[i] })).filter((r) => r.m === idA);
      const afterPin = { rows: rowOfA.length, epingle: rowOfA[0] && rowOfA[0].e, dossier: rowOfA[0] && rowOfA[0].d };
      await tidyFolders([], [idA, idB]);
      await dropRows((r) => r.m === idA || r.m === idB);
      TemplateTreeSelect.refresh();
      const pass = known.folder === null && known.pinned === false
        && seen.aFolder && seen.aInFolder && seen.aRows === 2 && seen.bInLastFolder && seen.bNotInFirstFolder && seen.bRows === 1
        && widgetWrote === 0 && afterPin.rows === 1 && afterPin.epingle === false && afterPin.dossier === 'Relecture-GFS' && modelRowCount(idA) === 0;
      return { pass, notes: JSON.stringify({ known, seen, widgetWrote, afterPin }) };
    },
  });

  cases.push({
    id: 'tree_folder_with_only_its_state_row_shows_as_an_empty_folder_collapsed_or_not_by_Replie',
    description: 'Un dossier qui n’a que sa ligne d’état (ModeleId 0, ce que GFS écrit pour « Nouveau dossier ») figure dans la liste comme un dossier vide, déplié ou replié d’après Replie, au même rang que les autres dossiers ; un dossier imbriqué fait exister ses parents ; la ligne d’état d’une autre personne n’en fait pas un dossier ; la liste garde ses lignes et sa navigation au clavier',
    run: async (h) => {
      const id = await createTemplate(h, 'document', 'Vide - Modèle voisin');
      await TemplatePreferences.setFolder(id, 'Vide-Plein');
      await otherConnectionWrites([
        { ModeleId: 0, Dossier: 'Vide-Deplie', Replie: false },
        { ModeleId: 0, Dossier: 'Vide-Parent/Vide-Enfant', Replie: true },
        { Utilisateur: 'autre@exemple.fr', ModeleId: 0, Dossier: 'Vide-Chez-Un-Autre', Replie: false },
      ]);
      await openPopup(h);
      await h.sleep(150);
      const rowsIn = (folder) => groupOf(folder) ? groupOf(folder).querySelectorAll('.tts-row').length : -1;
      const plein = folderRowByPath('Vide-Plein');
      const deplie = folderRowByPath('Vide-Deplie');
      const parent = folderRowByPath('Vide-Parent');
      const enfant = folderRowByPath('Vide-Parent/Vide-Enfant');
      const seen = {
        deplie: !!deplie && deplie.getAttribute('aria-expanded') === 'true' && rowsIn(deplie) === 0 && isLaidOut(deplie),
        parent: !!parent && parent.getAttribute('aria-expanded') === 'true' && !!enfant && groupOf(parent).contains(enfant),
        enfantReplie: !!enfant && enfant.getAttribute('aria-expanded') === 'false' && rowsIn(enfant) === 0,
        pleinKeepsItsModel: !!plein && rowsIn(plein) === 1 && !!rowFor(id),
        autreAbsent: !folderRowByPath('Vide-Chez-Un-Autre'),
        sameRowAsOthers: !!deplie && !!plein && deplie.className === plein.className && deplie.querySelector('.tts-folder-caret') !== null && deplie.querySelector('.tts-icon-folder') !== null,
      };
      const order = Array.from(popup().querySelectorAll('.tts-row-folder')).map((r) => r.dataset.folderPath).filter((p) => p.startsWith('Vide-') && !p.includes('/'));
      // Au clavier : une ligne de dossier vide se parcourt comme les autres, Droite sur un dossier vide déplié ne casse rien, Entrée le replie.
      deplie.focus();
      const key = (k) => { const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }); document.activeElement.dispatchEvent(e); return e.defaultPrevented; };
      const keyboard = { right: key('ArrowRight') === true && document.activeElement === deplie, enter: key('Enter') === true && deplie.getAttribute('aria-expanded') === 'false', enterAgain: key('Enter') === true && deplie.getAttribute('aria-expanded') === 'true' };
      await closeTree(h);
      await tidyFolders([], [id]);
      const pass = seen.deplie && seen.parent && seen.enfantReplie && seen.pleinKeepsItsModel && seen.autreAbsent && seen.sameRowAsOthers
        && JSON.stringify(order) === JSON.stringify(['Vide-Deplie', 'Vide-Parent', 'Vide-Plein']) && keyboard.right && keyboard.enter && keyboard.enterAgain;
      return { pass, notes: JSON.stringify({ seen, order, keyboard }) };
    },
  });

  cases.push({
    id: 'tree_reread_redraw_keeps_the_keyboard_focus_on_a_folder_row',
    description: 'La relecture du rangement redessine la liste seulement quand il a changé, et le focus clavier qui était sur une ligne de DOSSIER y reste (avant, seule une ligne de modèle gardait le focus : il retombait sur <body>) ; un dossier venu d’une autre connexion apparaît sans que la liste se referme ; une relecture qui ne trouve rien de neuf ne redessine pas',
    run: async (h) => {
      const id = await createTemplate(h, 'document', 'Focus - Modèle');
      await TemplatePreferences.setFolder(id, 'Focus-Z');
      await openPopup(h);
      await h.sleep(100);
      const folder = folderRowByPath('Focus-Z');
      folder.focus();
      const before = { focusPath: document.activeElement.dataset.folderPath, aRowBefore: !!folderRowByPath('Focus-A') };
      // Rien de neuf : la relecture ne redessine pas (la même ligne de DOM reste en place).
      await TemplateArrangement.reread();
      const sameNode = folderRowByPath('Focus-Z') === folder && document.activeElement === folder;
      await otherConnectionWrites([{ ModeleId: 0, Dossier: 'Focus-A', Replie: false }]);
      await TemplateArrangement.reread();
      await h.sleep(30);
      const after = {
        open: popupOpen(),
        newFolder: !!folderRowByPath('Focus-A'),
        redrawn: folderRowByPath('Focus-Z') !== folder,
        focusPath: document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.folderPath : null,
        notBody: document.activeElement !== document.body,
      };
      await closeTree(h);
      await tidyFolders([], [id]);
      const pass = before.focusPath === 'Focus-Z' && !before.aRowBefore && sameNode && after.open && after.newFolder && after.redrawn && after.focusPath === 'Focus-Z' && after.notBody;
      return { pass, notes: JSON.stringify({ before, sameNode, after }) };
    },
  });

  // --- Recherche par nom dans la liste du haut (23/11, demande d'Antoine : « dans la fenêtre des dossiers en haut j'aimerais pouvoir rechercher par nom », champ « à la place du mot Documents »).
  // Avant, le mot « Documents » n'était qu'un titre : rien ne se filtrait. Le champ se règle comme celui d'« Organiser mes documents » (SearchSelect.nameMatcher : mots dans n'importe quel
  // ordre, accents et ponctuation ignorés, le NOM du document seul). « Zorg » : un mot qu'aucun autre scénario n'emploie, pour que la recherche ne retombe que sur ces documents. ---
  const searchField = () => popup() && popup().querySelector('.tts-head .tts-search');
  // Ce qu'une personne fait en tapant : la valeur change, le champ émet « input ».
  function typeInSearch(text) {
    const input = searchField();
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  const leafNames = () => Array.from(popup().querySelectorAll('.tts-row-leaf .tts-row-label')).map((l) => l.textContent);
  const folderNames = () => Array.from(popup().querySelectorAll('.tts-row-folder .tts-row-label')).map((l) => l.textContent);
  const sectionLabels = () => Array.from(popup().querySelectorAll('.tts-section-label')).map((l) => l.textContent);

  cases.push({
    id: 'tree_search_field_takes_the_title_place_and_filters_documents_by_name_keeping_their_folders',
    description: 'Le champ « Rechercher un document… » tient la place du titre « Documents » (même ligne qu’« Organiser ») ; taper des mots du nom ne garde que les documents qui correspondent, avec leur dossier déplié, dans n’importe quel ordre, sans accents ni ponctuation ; « Aucun document ne correspond » quand rien ne va ; une saisie sans lettre ni chiffre ne filtre rien',
    run: async (h) => {
      const idVisa = await createTemplate(h, 'document', 'Zorg Demande de visa');
      const idBudget = await createTemplate(h, 'document', 'Zorg Budget valide');
      const idRegles = await createTemplate(h, 'document', 'Zorg Règles de publication');
      await TemplatePreferences.setFolder(idVisa, 'Zorg-Conventions');
      await TemplatePreferences.setFolder(idRegles, 'Zorg-Notifications');
      const checks = {};
      try {
        await openPopup(h);
        const input = searchField();
        const head = popup().querySelector('.tts-head');
        const organize = document.getElementById('btn-organize-templates');
        // Le champ est dans l'en-tête, avant « Organiser », sur la même ligne ; le titre « Documents » n'existe plus.
        const ir = input && input.getBoundingClientRect(), or = organize.getBoundingClientRect();
        checks.fieldInHeadBeforeOrganize = !!input && input.parentElement === head && input.type === 'search' && !head.querySelector('.tts-head-title') && head.firstElementChild === input
          && ir.right <= or.left && Math.abs((ir.top + ir.bottom) / 2 - (or.top + or.bottom) / 2) < 3;
        checks.placeholderAndLabel = !!input && input.placeholder === 'Rechercher un document…' && input.getAttribute('aria-label') === 'Rechercher un document…';
        checks.noFilterAtStart = input.value === '' && leafNames().includes('Zorg Demande de visa') && leafNames().includes('Zorg Budget valide') && leafNames().includes('Zorg Règles de publication');
        // Un mot du nom : le document, son dossier déplié ; les autres documents et dossiers disparaissent.
        typeInSearch('visa');
        const visaLeaves = leafNames().filter((n) => n.startsWith('Zorg'));
        const visaRow = rowFor(idVisa);
        checks.oneWordKeepsMatchAndItsFolder = visaLeaves.length === 1 && visaLeaves[0] === 'Zorg Demande de visa' && folderNames().includes('Zorg-Conventions') && !folderNames().includes('Zorg-Notifications')
          && !!visaRow && !visaRow.closest('.tts-group.is-collapsed') && !rowFor(idBudget) && !rowFor(idRegles);
        checks.sectionKept = sectionLabels().includes('Tous les documents');
        // Des mots dans n'importe quel ordre, sans casse, sans accents, ponctuation ignorée, le mot dans un nom de dossier ne compte pas (le nom du document seul).
        typeInSearch('VALIDE zorg budget');
        checks.anyOrderAnyCase = !!rowFor(idBudget) && !rowFor(idVisa) && !rowFor(idRegles);
        typeInSearch('regles publication');
        checks.accentsIgnored = !!rowFor(idRegles) && !rowFor(idVisa) && !rowFor(idBudget);
        typeInSearch('zorg-budget');
        checks.punctuationIgnored = !!rowFor(idBudget) && !rowFor(idVisa);
        typeInSearch('conventions');
        checks.folderNameNotSearched = !rowFor(idVisa) && !folderNames().includes('Zorg-Conventions');
        // Plusieurs documents : tous restent, chacun sous son dossier.
        typeInSearch('zorg');
        checks.severalMatches = !!rowFor(idVisa) && !!rowFor(idBudget) && !!rowFor(idRegles) && folderNames().includes('Zorg-Conventions') && folderNames().includes('Zorg-Notifications');
        // Rien ne correspond : la phrase, aucune ligne de document.
        typeInSearch('zorgzorgzorg');
        const empty = popup().querySelector('.tts-empty');
        checks.noMatchSentence = !!empty && empty.querySelector('.pp-empty-text').textContent === 'Aucun document ne correspond à cette recherche.' && !popup().querySelector('.tts-row') && !popup().querySelector('.tts-section-label');
        // Sans lettre ni chiffre : aucun filtre (comme partout, SearchSelect.searchWords).
        typeInSearch('  - _ . ');
        checks.noLetterNoFilter = !!rowFor(idVisa) && !!rowFor(idBudget) && !!rowFor(idRegles) && !popup().querySelector('.tts-empty');
        // Effacer la saisie rend toute la liste.
        typeInSearch('visa');
        typeInSearch('');
        checks.clearedRestoresAll = !!rowFor(idVisa) && !!rowFor(idBudget) && !!rowFor(idRegles);
        await closeTree(h);
      } finally {
        await closeTree(h);
        await tidyFolders(['Zorg-Conventions', 'Zorg-Notifications'], [idVisa, idBudget, idRegles]);
      }
      const failed = Object.keys(checks).filter((k) => !checks[k]);
      return { pass: Object.keys(checks).length === 13 && failed.length === 0, notes: JSON.stringify({ failed, count: Object.keys(checks).length }) };
    },
  });

  cases.push({
    id: 'tree_search_opens_collapsed_folders_pins_and_starts_empty_on_each_opening',
    description: 'Pendant une recherche, un dossier « replié par défaut » est déplié (le document trouvé ne reste pas caché) et se replie de nouveau une fois la saisie effacée ; un document épinglé qui ne correspond pas quitte « Épinglés », un qui correspond y reste ; replier un dossier à la main pendant la recherche ne laisse rien après elle ; chaque ouverture repart d’un champ vide et de toute la liste',
    run: async (h) => {
      const idA = await createTemplate(h, 'document', 'Zorg Replie A');
      const idB = await createTemplate(h, 'document', 'Zorg Replie B');
      await TemplatePreferences.setFolder(idA, 'Zorg-Replie');
      await TemplatePreferences.setFolderCollapsed('Zorg-Replie', true);
      await TemplatePreferences.setPinned(idB, true);
      const checks = {};
      const pinnedNames = () => {
        const label = Array.from(popup().querySelectorAll('.tts-section-label')).find((l) => l.textContent === 'Épinglés');
        const names = [];
        for (let n = label && label.nextElementSibling; n && !n.classList.contains('tts-section-label'); n = n.nextElementSibling) {
          if (n.classList.contains('tts-row-leaf')) names.push(n.querySelector('.tts-row-label').textContent);
        }
        return names;
      };
      try {
        await openPopup(h);
        const folder = () => folderRowByPath('Zorg-Replie');
        checks.collapsedWithoutSearch = folder().getAttribute('aria-expanded') === 'false' && groupOf(folder()).classList.contains('is-collapsed');
        checks.pinnedWithoutSearch = pinnedNames().includes('Zorg Replie B');
        typeInSearch('replie a');
        checks.collapsedFolderOpenedBySearch = folder().getAttribute('aria-expanded') === 'true' && !groupOf(folder()).classList.contains('is-collapsed') && isLaidOut(rowFor(idA));
        checks.pinnedLeavesWhenNotMatching = !pinnedNames().includes('Zorg Replie B') && !rowFor(idB);
        typeInSearch('replie b');
        checks.pinnedStaysWhenMatching = pinnedNames().includes('Zorg Replie B') && !rowFor(idA);
        // Un geste à la main pendant la recherche : il ne laisse aucune trace une fois la saisie effacée.
        typeInSearch('replie a');
        folder().click();
        typeInSearch('');
        checks.handToggleDuringSearchLeavesNothing = folder().getAttribute('aria-expanded') === 'false' && groupOf(folder()).classList.contains('is-collapsed');
        // Chaque ouverture repart d'un champ vide et de toute la liste.
        typeInSearch('replie b');
        await closeTree(h);
        await openPopup(h);
        checks.reopenStartsEmpty = searchField().value === '' && !!rowFor(idA) && !!rowFor(idB) && folderRowByPath('Zorg-Replie').getAttribute('aria-expanded') === 'false';
        await closeTree(h);
      } finally {
        await closeTree(h);
        await tidyFolders(['Zorg-Replie'], [idA, idB]);
      }
      const failed = Object.keys(checks).filter((k) => !checks[k]);
      return { pass: Object.keys(checks).length === 7 && failed.length === 0, notes: JSON.stringify({ failed, count: Object.keys(checks).length }) };
    },
  });

  cases.push({
    id: 'tree_search_keyboard_typeahead_enter_escape_and_clicks',
    description: 'Au clavier : une lettre tapée sur une ligne part dans le champ (Ctrl + lettre, Espace et les touches qui ne sont pas un caractère restent aux lignes) ; le champ garde ses touches de texte (gauche, droite, Début, Fin) ; Entrée choisit le document quand un seul correspond, sinon passe à la première ligne ; Échap efface la saisie puis, le champ vide, referme la liste ; un clic dans le champ ne referme pas la liste ; un clic sur un résultat l’ouvre',
    run: async (h) => {
      const idA = await createTemplate(h, 'document', 'Zorg Clavier A');
      const idB = await createTemplate(h, 'document', 'Zorg Clavier B');
      const idC = await createTemplate(h, 'document', 'Zorg Clavier Unique');
      const checks = {};
      const press = (k, init) => { const ev = new KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, init || {})); document.activeElement.dispatchEvent(ev); return ev.defaultPrevented; };
      try {
        await openPopup(h);
        // Une lettre sur une ligne : elle arrive dans le champ, qui prend le focus et filtre ; plusieurs lettres de suite se cumulent.
        rowFor(idA).focus();
        checks.letterGoesToSearch = press('z') === true && document.activeElement === searchField() && searchField().value === 'z';
        checks.letterInFieldLeftToBrowser = press('o') === false && searchField().value === 'z';  // le champ a le focus : la lettre est celle du navigateur, pas un second détournement
        typeInSearch('zorg clavier');
        // Ce qui n'est pas une lettre reste aux lignes.
        rowFor(idA).focus();
        checks.ctrlLetterKept = press('a', { ctrlKey: true }) === false && document.activeElement === rowFor(idA);
        checks.arrowKept = press('ArrowRight') === false && document.activeElement === rowFor(idA);
        // Le champ garde ses touches de texte : le navigateur les traite (rien n'est pris).
        searchField().focus();
        checks.textKeysLeftToTheField = ['ArrowLeft', 'ArrowRight', 'Home', 'End', 'a'].every((k) => press(k) === false && document.activeElement === searchField());
        // Entrée avec plusieurs correspondances : le focus passe à la première ligne, rien ne s'ouvre.
        const before = String(realSelect().value);
        checks.enterWithSeveralGoesToFirstRow = press('Enter') === true && document.activeElement === Array.from(popup().querySelectorAll('.tts-row')).filter((r) => !r.closest('.tts-group.is-collapsed'))[0] && popupOpen() && String(realSelect().value) === before;
        // Entrée avec une seule correspondance : ce document s'ouvre, la liste se referme, le focus revient au déclencheur.
        searchField().focus();
        typeInSearch('zorg unique');
        checks.enterWithOneOpensIt = press('Enter') === true && String(realSelect().value) === String(idC) && !popupOpen() && document.activeElement === trigger();
        await h.sleep(300);
        // Échap : d'abord la saisie, puis la liste.
        await openPopup(h);
        searchField().focus();
        typeInSearch('zorg clavier a');
        checks.escapeClearsFirst = press('Escape') === true && popupOpen() && searchField().value === '' && document.activeElement === searchField() && !!rowFor(idB) && !!rowFor(idA);
        checks.escapeThenCloses = press('Escape') === true && !popupOpen() && document.activeElement === trigger();
        // Un clic dans le champ ne referme pas la liste (le clic hors du panneau la referme).
        await openPopup(h);
        await clickEl(h, searchField());
        checks.clickInFieldKeepsOpen = popupOpen();
        // Un clic sur un résultat l'ouvre.
        typeInSearch('zorg clavier b');
        await clickEl(h, rowFor(idB));
        await h.sleep(300);
        checks.clickOnResultOpensIt = String(realSelect().value) === String(idB) && !popupOpen();
        await TemplateTreeSelect.refresh();
        // Tab depuis le champ va à « Organiser » ; Maj + Tab referme (rien ne reste ouvert hors de son déclencheur).
        await openPopup(h);
        searchField().focus();
        checks.shiftTabLeaves = press('Tab', { shiftKey: true }) === false && !popupOpen() && document.activeElement === trigger();
      } finally {
        await closeTree(h);
        await tidyFolders([], [idA, idB, idC]);
      }
      const failed = Object.keys(checks).filter((k) => !checks[k]);
      return { pass: Object.keys(checks).length === 12 && failed.length === 0, notes: JSON.stringify({ failed, count: Object.keys(checks).length }) };
    },
  });

  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.templateTree = cases;
})();
