// Suite "autosave" - enregistrement automatique + détection de conflit (js/main.js, section "Auto-save (V1)").
//
// Ce que cette suite vérifie vraiment, et pourquoi elle est construite comme ça :
//
// 1. La promesse de l'auto-save n'est pas "le contenu finit par être enregistré" (n'importe quelle boucle qui écrit en permanence tiendrait cette
//    promesse) mais "RIEN n'est écrit tant que rien n'a changé". Cette seconde moitié ne se vérifie pas en relisant l'état final - il est identique
//    dans les deux cas. Il faut compter les ÉCRITURES réelles, d'où `window.__gristStub.getActionLog()`/`countActions()` (dev-tests/grist-stub.js).
// 2. La détection de conflit suppose un SECOND utilisateur qui enregistre le même modèle entre deux ticks. `window.__gristStub.remoteWrite()` écrit
//    directement dans l'état du stub, sans passer par applyUserActions ni par le journal - exactement ce que ce client verrait d'une écriture faite
//    ailleurs. C'est le seul moyen honnête de tester ce chemin sans piloter un second navigateur.
// 3. La boucle d'auto-save est un `setInterval` global démarré par main.js:init() (AUTOSAVE_INTERVAL_MS = 2500). Aucun scénario ne peut la déclencher
//    à la demande : ils ATTENDENT un vrai tick. D'où `waitTicks()` plutôt qu'un sleep arbitraire, et un groupe volontairement plus lent que les autres
//    (~1 min) - c'est le prix d'un test qui exerce le vrai minuteur plutôt qu'une fonction interne appelée à la main.
(function () {
  const cases = [];
  const TABLE = 'Publipostage_Modeles';
  const TICK_MS = 2500; // = AUTOSAVE_INTERVAL_MS (js/main.js). À garder synchronisé si cette constante change.

  // Attend n intervalles d'auto-save + une marge (l'écriture elle-même est asynchrone : fetchTable de vérification de conflit PUIS applyUserActions).
  const waitTicks = (h, n) => h.sleep(TICK_MS * n + 900);

  const stub = () => window.__gristStub;

  // Crée un modèle RÉELLEMENT enregistré (une ligne Grist existante), par le vrai bouton Enregistrer - jamais par un appel direct à Templates.save() :
  // l'auto-save dépend d'un état interne à main.js (autosaveLastKnownDateModif, autosaveDirty) que seul le vrai chemin onSave() met à jour.
  async function saveTemplate(h, nom, html) {
    await h.resetEditor();
    if (html) Editor.setHTML(html);
    const nameInput = document.getElementById('template-name');
    nameInput.value = nom;
    await h.clickButton('btn-save');
    await h.sleep(400);
    return Templates.getCurrentId();
  }

  // Remet le widget sur "-- Nouveau modèle -- " : aucun modèle courant, donc aucune ligne que l'auto-save pourrait mettre à jour.
  async function newTemplate(h) {
    await h.clickButton('btn-new');
    await h.sleep(300);
  }

  const banner = () => document.getElementById('autosave-conflict-banner');
  const bannerVisible = () => { const b = banner(); return !!b && b.style.display !== 'none'; };

  // Toute suite laissant un conflit actif gèlerait l'auto-save pour les scénarios suivants (le gel est PERSISTANT à dessein). Un Enregistrer manuel est
  // la sortie prévue par le code lui-même, donc la remise à zéro correcte ici.
  async function clearConflictIfAny(h) {
    if (!bannerVisible()) return;
    await h.clickButton('btn-save');
    await h.sleep(400);
  }

  // Régression du 2026-09-28 (Antoine : "l'enregistrement d'un modèle ne fonctionne pas") : hypothèse de départ, la colonne SuiviModifications (ajoutée par
  // le suivi des modifications, js/templates.js:ensureTrackChangesColumn) manquerait sa migration sur un document créé AVANT son existence, faisant échouer
  // le bouton Enregistrer en bloc (les 11 colonnes partent dans le MÊME UpdateRecord, cf. mémoire d'équipe project-publipostage-templates-save-columns).
  // Ligne injectée DIRECTEMENT dans le stub (state.rows), pas via Templates.save()/le bouton "Nouveau" : ces deux derniers chemins passeraient par
  // ensureXColumn() dès la création et ne distingueraient donc jamais "colonne jamais migrée sur ce document" de "a toujours fait partie du schéma" - or
  // c'est précisément cette distinction que ce scénario doit couvrir. L'état par défaut du stub (dev-tests/grist-stub.js) ne déclare déjà QUE Nom/Contenu/
  // NomFichierPDF/HeaderFooter/DateModif/Margins/EstParDefaut - TypeModele/Destinataires/Cc/Cci/Objet/SuiviModifications y sont donc naturellement absents,
  // exactement comme sur un document d'Antoine jamais rouvert depuis l'ajout du mode email puis du suivi des modifications.
  cases.push({
    id: 'autosave_manual_save_migrates_missing_columns_on_preexisting_row',
    description: "Un modèle DÉJÀ enregistré AVANT l'ajout des colonnes email/suivi des modifications se ré-enregistre correctement via le vrai bouton Enregistrer (migration ensureEmailColumns/ensureTrackChangesColumn, pas seulement sur un modèle tout neuf)",
    run: async (h) => {
      await clearConflictIfAny(h);
      await newTemplate(h); // repart d'un état propre (currentTypeModele='document', aucun id courant) via le vrai bouton "Nouveau"
      const rows = stub().state.rows[TABLE];
      const rowId = (stub().state.nextRowId[TABLE] = (stub().state.nextRowId[TABLE] || 1));
      stub().state.nextRowId[TABLE]++;
      rows.id.push(rowId);
      rows.Nom.push('Modèle pré-existant'); rows.Contenu.push('<p>Avant les nouvelles colonnes</p>'); rows.NomFichierPDF.push('');
      rows.HeaderFooter.push(''); rows.DateModif.push(null); rows.Margins.push(''); rows.EstParDefaut.push(false);
      Templates.setCurrentId(rowId);
      document.getElementById('template-name').value = 'Modèle pré-existant';
      Editor.setHTML('<p>Contenu ré-enregistré</p>');
      await h.clickButton('btn-save');
      await h.sleep(400);
      const row = stub().getRow(TABLE, rowId);
      const statusMsg = document.getElementById('status-msg').textContent || '';
      // Migration déjà déclenchée par Templates.loadAll() au chargement du widget (main.js:init -> refreshTemplateList), AVANT que cette ligne ne soit
      // injectée : compter les AddVisibleColumn du clic sur Enregistrer isolément donnerait donc 0 par construction, pas une absence de migration. On
      // vérifie plutôt que chacune des 6 colonnes qui n'existaient pas à l'origine du stub a bien été migrée à un moment de la session (log complet,
      // jamais vidé), ET que la ligne pré-existante s'enregistre malgré tout sans erreur avec ces colonnes correctement renseignées.
      const migratedCols = ['TypeModele', 'Destinataires', 'Cc', 'Cci', 'Objet', 'SuiviModifications'];
      const log = stub().getActionLog();
      const migratedAll = migratedCols.every(col => log.some(a => a[0] === 'AddVisibleColumn' && a[1] === TABLE && a[2] === col));
      const pass = !!row && migratedAll && row.TypeModele === 'document' && row.SuiviModifications === '{}'
        && String(row.Contenu).indexOf('ré-enregistré') !== -1 && !/erreur/i.test(statusMsg);
      return {
        pass,
        notes: JSON.stringify({ statusMsg, migratedAll, row }),
      };
    },
  });

  cases.push({
    id: 'autosave_no_write_when_idle',
    description: "Aucune écriture tant que rien n'a changé (la moitié de la promesse qu'un enregistrement permanent tiendrait aussi)",
    run: async (h) => {
      await clearConflictIfAny(h);
      const id = await saveTemplate(h, 'AutoSave modèle inactif', '<p>Contenu initial</p>');
      if (!id) return { pass: false, notes: 'aucun modèle créé par le bouton Enregistrer' };
      stub().clearActionLog();
      await waitTicks(h, 2); // deux tours complets, aucune frappe entre-temps
      const writes = stub().countActions('UpdateRecord', TABLE) + stub().countActions('AddRecord', TABLE);
      return { pass: writes === 0, notes: 'écritures sur ' + TABLE + ' pendant 2 ticks sans modification = ' + writes };
    },
  });

  cases.push({
    id: 'autosave_writes_once_after_edit',
    description: 'Une vraie frappe déclenche exactement UNE écriture, puis plus rien tant que rien ne rechange',
    run: async (h) => {
      await clearConflictIfAny(h);
      const id = await saveTemplate(h, 'AutoSave une écriture', '<p>Avant</p>');
      if (!id) return { pass: false, notes: 'aucun modèle créé' };
      stub().clearActionLog();
      await h.focusAtEnd();
      await h.typeText(' modifié');
      await waitTicks(h, 1);
      const afterEdit = stub().countActions('UpdateRecord', TABLE);
      await waitTicks(h, 1); // le tick SUIVANT ne doit plus rien écrire : autosaveDirty a été remis à false
      const afterIdle = stub().countActions('UpdateRecord', TABLE);
      const row = stub().getRow(TABLE, id);
      const contenuOk = !!row && String(row.Contenu).indexOf('modifié') !== -1;
      return {
        pass: afterEdit === 1 && afterIdle === 1 && contenuOk,
        notes: 'écritures après frappe=' + afterEdit + ', après tick suivant=' + afterIdle + ', contenu enregistré=' + (row ? String(row.Contenu) : 'ligne introuvable'),
      };
    },
  });

  // Avant le 03/12, l'enregistrement automatique ne créait JAMAIS de modèle (« sinon chaque brouillon jetable polluerait la table ») : un document neuf attendait un Enregistrer et un nom, et tout ce qui était
  // tapé avant se perdait avec un onglet fermé. Demande d'Antoine du 03/12 (« dès le premier caractère tapé dans un document, tu l'as sauvé ») : il est créé à son premier changement, UNE fois, sous le nom que
  // la personne lui a donné ; les cas « premier caractère » plus bas couvrent le nom par défaut, le nom pris, l'email, l'enregistrement automatique coupé et les tables refusées.
  cases.push({
    id: 'autosave_creates_a_never_saved_draft_exactly_once_under_the_name_of_the_title',
    description: "Un brouillon jamais enregistré dont le titre porte un nom est créé par l'enregistrement automatique à sa première frappe, UNE seule fois (une ligne AddRecord, jamais deux, malgré les passages qui suivent) ; la suite de la frappe met à jour cette ligne",
    run: async (h) => {
      await clearConflictIfAny(h);
      await saveTemplate(h, 'AutoSave création du brouillon', '<p>Peu importe</p>');
      await newTemplate(h);
      const nameInput = document.getElementById('template-name');
      nameInput.value = 'Brouillon jamais enregistré';
      stub().clearActionLog();
      await h.focusAtEnd();
      await h.typeText('Du texte dans un brouillon');
      await waitTicks(h, 2);
      const created = stub().countActions('AddRecord', TABLE);
      const id = Templates.getCurrentId();
      const row = id ? stub().getRow(TABLE, id) : null;
      await h.typeText(' puis la suite');
      await waitTicks(h, 1);
      const updated = String(stub().getRow(TABLE, id).Contenu);
      const createdAfter = stub().countActions('AddRecord', TABLE);
      return { pass: created === 1 && createdAfter === 1 && !!row && row.Nom === 'Brouillon jamais enregistré' && /Du texte dans un brouillon/.test(String(row.Contenu)) && /puis la suite/.test(updated),
        notes: JSON.stringify({ created, createdAfter, name: row && row.Nom, updated }) };
    },
  });

  cases.push({
    id: 'autosave_preserves_page_margins',
    description: "L'auto-save réenregistre les marges de page du modèle au lieu de les réécrire aux valeurs par défaut",
    // Régression de FUSION, pas de code : `Templates.save()` a pris un 6e paramètre (marges) sur main pendant que la branche auto-save changeait sa
    // valeur de retour. Les deux changements fusionnent sans conflit textuel, et un autosaveTick qui oublie ce 6e paramètre remet silencieusement les
    // marges du modèle à leur valeur par défaut à chaque tick - sans erreur, sans trace, et invisible pour tout test qui ne regarde que le contenu.
    run: async (h) => {
      await clearConflictIfAny(h);
      const id = await saveTemplate(h, 'AutoSave marges', '<p>Avec marges personnalisées</p>');
      if (!id) return { pass: false, notes: 'aucun modèle créé' };
      PageLayout.setMarginsMm({ top: 33, right: 22, bottom: 11, left: 44 });
      await h.clickButton('btn-save'); // enregistrement manuel : les marges partent bien en base
      await h.sleep(400);
      const afterManual = JSON.parse(stub().getRow(TABLE, id).Margins || '{}');
      stub().clearActionLog();
      await h.focusAtEnd();
      await h.typeText(' puis une frappe');
      await waitTicks(h, 1);
      const afterAuto = JSON.parse(stub().getRow(TABLE, id).Margins || '{}');
      const pass = afterManual.top === 33 && afterAuto.top === 33 && afterAuto.left === 44 && afterAuto.right === 22 && afterAuto.bottom === 11;
      return { pass, notes: 'marges après Enregistrer=' + JSON.stringify(afterManual) + ', après auto-save=' + JSON.stringify(afterAuto) };
    },
  });

  cases.push({
    id: 'autosave_saves_an_orientation_change_alone',
    description: "Basculer seulement l'orientation de la page (rien d'autre ne change) marque le brouillon modifié : l'auto-save l'enregistre, avec les marges intactes",
    // Même piège que les marges de l'onglet Réglages : sans le signal pp:marginsChanged, le brouillon ne se marque pas « modifié » et l'auto-save n'écrit jamais.
    run: async (h) => {
      await clearConflictIfAny(h);
      const typesBefore = OrientationToggle.TYPES.slice();
      OrientationToggle.TYPES.splice(0, OrientationToggle.TYPES.length, 'document');
      try {
        const id = await saveTemplate(h, 'AutoSave orientation', '<p>Page en paysage</p>');
        if (!id) return { pass: false, notes: 'aucun modèle créé' };
        PageLayout.setMarginsMm({ top: 14, right: 16, bottom: 18, left: 20 });
        await h.clickButton('btn-save');
        await h.sleep(400);
        const afterManual = JSON.parse(stub().getRow(TABLE, id).Margins || '{}');
        stub().clearActionLog();
        await h.clickButton('btn-page-orientation');
        await waitTicks(h, 1);
        const afterAuto = JSON.parse(stub().getRow(TABLE, id).Margins || '{}');
        const writes = stub().countActions('UpdateRecord', TABLE);
        const pass = afterManual.orientation === 'portrait' && afterAuto.orientation === 'landscape' && writes === 1
          && afterAuto.top === 14 && afterAuto.right === 16 && afterAuto.bottom === 18 && afterAuto.left === 20;
        return { pass, notes: 'après Enregistrer=' + JSON.stringify(afterManual) + ', après auto-save=' + JSON.stringify(afterAuto) + ', écritures=' + writes };
      } finally {
        OrientationToggle.TYPES.splice(0, OrientationToggle.TYPES.length, ...typesBefore);
        PageLayout.setOrientation('portrait');
        OrientationToggle.sync();
      }
    },
  });

  cases.push({
    id: 'autosave_conflict_detected_and_frozen',
    description: "Un enregistrement fait par quelqu'un d'autre gèle l'auto-save et affiche le bandeau, au lieu d'écraser en silence",
    run: async (h) => {
      await clearConflictIfAny(h);
      const id = await saveTemplate(h, 'AutoSave conflit', '<p>Version locale</p>');
      if (!id) return { pass: false, notes: 'aucun modèle créé' };
      // Quelqu'un d'autre enregistre ce même modèle : DateModif change sans que ce client l'ait écrit.
      stub().remoteWrite(TABLE, id, { Contenu: '<p>Version de quelqu\'un d\'autre</p>', DateModif: new Date(Date.now() + 60000).toISOString() });
      stub().clearActionLog();
      await h.focusAtEnd();
      await h.typeText(' frappe locale pendant le conflit');
      await waitTicks(h, 2);
      const writes = stub().countActions('UpdateRecord', TABLE);
      const visible = bannerVisible();
      const remoteIntact = String(stub().getRow(TABLE, id).Contenu).indexOf("quelqu'un d'autre") !== -1;
      await clearConflictIfAny(h);
      return {
        pass: visible && writes === 0 && remoteIntact,
        notes: 'bandeau=' + visible + ', écritures pendant le gel=' + writes + ', version distante intacte=' + remoteIntact,
      };
    },
  });

  cases.push({
    id: 'autosave_manual_save_resolves_conflict',
    description: 'Un Enregistrer manuel pendant un conflit tranche en faveur de la version locale, masque le bandeau et redémarre l\'auto-save',
    run: async (h) => {
      await clearConflictIfAny(h);
      const id = await saveTemplate(h, 'AutoSave conflit résolu manuellement', '<p>Base</p>');
      if (!id) return { pass: false, notes: 'aucun modèle créé' };
      await h.focusAtEnd();
      await h.typeText(' texte local à garder');
      stub().remoteWrite(TABLE, id, { Contenu: '<p>Version distante</p>', DateModif: new Date(Date.now() + 60000).toISOString() });
      await waitTicks(h, 1);
      if (!bannerVisible()) return { pass: false, notes: 'le bandeau de conflit ne s\'est pas affiché, rien à résoudre' };

      await h.clickButton('btn-save');
      await h.sleep(400);
      const bannerGone = !bannerVisible();
      const localWon = String(stub().getRow(TABLE, id).Contenu).indexOf('texte local à garder') !== -1;

      // L'auto-save doit être RE-débloqué, pas seulement le bandeau masqué : une nouvelle frappe doit repartir en écriture normale.
      stub().clearActionLog();
      await h.focusAtEnd();
      await h.typeText(' et la suite');
      await waitTicks(h, 1);
      const resumed = stub().countActions('UpdateRecord', TABLE) === 1;
      return { pass: bannerGone && localWon && resumed, notes: 'bandeau masqué=' + bannerGone + ', version locale conservée=' + localWon + ', auto-save redémarré=' + resumed };
    },
  });

  cases.push({
    id: 'autosave_conflict_reload_takes_remote_version',
    description: '"Recharger la dernière version" remplace bien l\'éditeur par la version distante et lève le gel',
    run: async (h) => {
      await clearConflictIfAny(h);
      const id = await saveTemplate(h, 'AutoSave conflit rechargé', '<p>Version locale à abandonner</p>');
      if (!id) return { pass: false, notes: 'aucun modèle créé' };
      stub().remoteWrite(TABLE, id, { Contenu: '<p>Version distante rechargée</p>', DateModif: new Date(Date.now() + 60000).toISOString() });
      await h.focusAtEnd();
      await h.typeText(' modif locale');
      await waitTicks(h, 1);
      if (!bannerVisible()) return { pass: false, notes: 'le bandeau de conflit ne s\'est pas affiché' };

      await h.clickButton('autosave-conflict-reload');
      await h.sleep(600);
      const html = Editor.getHTML();
      const tookRemote = html.indexOf('Version distante rechargée') !== -1;
      const bannerGone = !bannerVisible();
      await clearConflictIfAny(h);
      return { pass: tookRemote && bannerGone, notes: 'contenu après rechargement=' + html + ', bandeau masqué=' + bannerGone };
    },
  });

  cases.push({
    id: 'autosave_skips_tick_while_editing_header_footer',
    description: "En édition d'en-tête/pied, le tick est SAUTÉ (et non forcé), pour ne pas éjecter l'utilisateur de ce mode toutes les 2-3 secondes",
    // getHTML() renverrait alors le fragment d'en-tête/pied à la place du document : écrire ce tick-là remplacerait le modèle par son propre en-tête.
    run: async (h) => {
      await clearConflictIfAny(h);
      const id = await saveTemplate(h, 'AutoSave en-tête', '<p>Corps du document</p>');
      if (!id) return { pass: false, notes: 'aucun modèle créé' };
      // Les zones de marge (.v2-hf-zone) ne sont rendues que sous a4-preview, que resetEditor() retire entre deux scénarios - cf. le même préalable dans
      // scenarios-headerfooter.js:hf_enter_via_real_ui_click.
      document.getElementById('editor-container').classList.add('a4-preview');
      Editor.setHeaderFooterData({ enabled: true, differentFirstPage: false, header: { default: '<p>Mon en-tête</p>', first: '' }, footer: { default: '', first: '' } });
      await h.sleep(300);
      const zone = document.querySelector('.v2-hf-zone');
      if (!zone) return { pass: false, notes: 'zone en-tête/pied introuvable (cf. piège .a4-preview, dev-tests/README.md)' };
      zone.click();
      await h.sleep(400);
      if (!Editor.isEditingHeaderFooter()) {
        Editor.exitHeaderFooterModeIfActive();
        return { pass: false, notes: 'impossible d\'entrer en mode édition en-tête/pied depuis ce harnais' };
      }
      stub().clearActionLog();
      await h.typeText(' texte tapé dans l\'en-tête');
      await waitTicks(h, 1);
      const writes = stub().countActions('UpdateRecord', TABLE);
      const stillEditing = Editor.isEditingHeaderFooter();
      Editor.exitHeaderFooterModeIfActive();
      await h.sleep(300);
      const bodyIntact = Editor.getHTML().indexOf('Corps du document') !== -1;
      await clearConflictIfAny(h);
      return {
        pass: writes === 0 && stillEditing && bodyIntact,
        notes: 'écritures pendant l\'édition en-tête=' + writes + ', toujours en mode en-tête=' + stillEditing + ', corps intact après sortie=' + bodyIntact,
      };
    },
  });

  cases.push({
    id: 'autosave_no_false_conflict_for_lone_editor',
    // Régression réelle signalée par Antoine : Templates.save() renvoyait la chaîne ISO brute qu'il venait lui-même d'écrire (new Date().toISOString()),
    // alors que Templates.loadAll() relit ce même DateModif via grist.docApi.fetchTable() - si Grist ne redonne pas cette chaîne à l'identique (un
    // DateTime réel se représente en interne comme un timestamp numérique), autosaveTick() comparait deux représentations différentes d'un seul et même
    // instant avec `!==` et affichait le bandeau, sans que personne d'autre n'ait jamais touché au modèle. Différence-clé avec tous les scénarios de
    // conflit ci-dessus (qui simulent un second utilisateur via remoteWrite) : ici AUCUN remoteWrite n'est appelé, le client est seul du début à la fin.
    description: "Un client seul (aucun remoteWrite) ne doit jamais voir le bandeau « modifié ailleurs » apparaître après ses propres enregistrements, manuels ou automatiques",
    run: async (h) => {
      await clearConflictIfAny(h);
      const id = await saveTemplate(h, 'AutoSave sans faux conflit solo', '<p>Version initiale</p>');
      if (!id) return { pass: false, notes: 'aucun modèle créé' };
      if (bannerVisible()) return { pass: false, notes: 'bandeau déjà affiché juste après le tout premier enregistrement manuel' };

      // Un tick de vérification de conflit sans la moindre modification entre-temps : déjà suffisant pour révéler un mismatch de représentation, puisque
      // autosaveLastKnownDateModif vient d'être réécrit avec la valeur renvoyée par ce premier save().
      await waitTicks(h, 1);
      const bannerAfterFirstTick = bannerVisible();

      // Second enregistrement MANUEL (le cas exact rapporté : Enregistrer, continuer à taper, Enregistrer encore) - exercise onSave(), qui réécrit
      // autosaveLastKnownDateModif une seconde fois.
      await h.focusAtEnd();
      await h.typeText(' puis une frappe locale');
      await h.clickButton('btn-save');
      await h.sleep(400);
      const bannerAfterSecondManualSave = bannerVisible();

      // Puis un vrai tick d'auto-save après une nouvelle frappe, pour couvrir aussi le chemin autosaveTick() (pas seulement onSave()) - deux
      // enregistrements réels consécutifs par le MÊME client, sans jamais qu'un autre utilisateur n'intervienne.
      await h.focusAtEnd();
      await h.typeText(' puis encore une frappe');
      await waitTicks(h, 1);
      const bannerAfterAutosaveTick = bannerVisible();

      const pass = !bannerAfterFirstTick && !bannerAfterSecondManualSave && !bannerAfterAutosaveTick;
      return {
        pass,
        notes: 'bandeau après 1er tick=' + bannerAfterFirstTick + ', après 2e Enregistrer manuel=' + bannerAfterSecondManualSave
          + ', après tick auto-save suivant=' + bannerAfterAutosaveTick,
      };
    },
  });

  // Bascule de l'enregistrement automatique (retours d'Antoine du 01/10, point 6) : la bascule de la barre est devenue la ligne cochée « Enregistrement automatique » du
  // menu du bouton Enregistrer (js/main.js:wireSaveMenu). Aucun scénario ne touchait la bascule jusque-là : ni son état au départ, ni qu'éteinte elle n'écrive plus
  // rien. Les deux cas ci-dessous passent par la vraie ligne (clic, Entrée, Espace) et comptent les ÉCRITURES réelles, et laissent l'enregistrement automatique
  // allumé en sortant - le choix est gardé dans localStorage, une bascule oubliée éteindrait tous les cas suivants.
  const autoRow = () => document.getElementById('v2-btn-autosave');
  const autoStored = () => { try { return localStorage.getItem('pp_autosave_enabled'); } catch (e) { return 'indisponible'; } };
  async function ensureAutosave(h, on) {
    if ((autoRow().getAttribute('aria-checked') === 'true') !== on) await h.clickButton('v2-btn-autosave');
  }

  cases.push({
    id: 'autosave_row_is_checked_by_default_and_flips_with_click_enter_and_space',
    description: "La ligne « Enregistrement automatique » est cochée au départ (activé par défaut) ; un clic, Entrée ou Espace la décochent puis la recochent, le choix est écrit dans localStorage et dit dans le coin d'état, une autre touche ne fait rien",
    run: async (h) => {
      const startedChecked = autoRow().getAttribute('aria-checked') === 'true' && autoStored() !== 'false';
      await h.clickButton('v2-btn-autosave');
      const afterClick = { checked: autoRow().getAttribute('aria-checked'), stored: autoStored(), status: document.getElementById('status-msg').textContent };
      const key = (k) => { const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }); autoRow().dispatchEvent(e); return e; };
      const enter = key('Enter');
      const afterEnter = { checked: autoRow().getAttribute('aria-checked'), stored: autoStored() };
      key('a');
      const afterOther = autoRow().getAttribute('aria-checked');
      const space = key(' ');
      const afterSpace = { checked: autoRow().getAttribute('aria-checked'), stored: autoStored() };
      key(' ');
      const afterSecondSpace = { checked: autoRow().getAttribute('aria-checked'), stored: autoStored() };
      await ensureAutosave(h, true);
      const pass = startedChecked && afterClick.checked === 'false' && afterClick.stored === 'false' && /désactivé|turned off/.test(afterClick.status)
        && afterEnter.checked === 'true' && afterEnter.stored === 'true' && enter.defaultPrevented
        && afterOther === 'true' && afterSpace.checked === 'false' && afterSpace.stored === 'false' && space.defaultPrevented
        && afterSecondSpace.checked === 'true' && afterSecondSpace.stored === 'true';
      return { pass, notes: JSON.stringify({ startedChecked, afterClick, afterEnter, afterOther, afterSpace, afterSecondSpace }) };
    },
  });

  cases.push({
    id: 'autosave_row_off_writes_nothing_until_checked_again_but_manual_save_still_works',
    description: "Décochée, la ligne « Enregistrement automatique » arrête vraiment les écritures (deux ticks sans une seule) tandis qu'Enregistrer enregistre toujours en un clic ; recochée, la modification en attente part dans les ticks qui suivent",
    run: async (h) => {
      await clearConflictIfAny(h);
      const id = await saveTemplate(h, 'AutoSave éteint', '<p>Départ</p>');
      if (!id) return { pass: false, notes: 'aucun modèle créé' };
      const writes = () => stub().countActions('UpdateRecord', TABLE) + stub().countActions('AddRecord', TABLE);
      const stored = () => String(stub().getRow(TABLE, id).Contenu);
      try {
        await h.clickButton('v2-btn-autosave'); // éteint
        stub().clearActionLog();
        await h.focusAtEnd();
        await h.typeText(' éteint 1');
        await waitTicks(h, 2);
        const offWrites = writes();
        const offStored = stored().includes('éteint 1');
        await h.clickButton('btn-save'); // le geste manuel reste intact
        await h.sleep(400);
        const manualStored = stored().includes('éteint 1');
        await h.focusAtEnd();
        await h.typeText(' éteint 2');
        await h.clickButton('v2-btn-autosave'); // rallumé avec une modification en attente
        stub().clearActionLog();
        await waitTicks(h, 2);
        const onWrites = writes();
        const onStored = stored().includes('éteint 2');
        const pass = offWrites === 0 && !offStored && manualStored && onWrites >= 1 && onStored;
        return { pass, notes: JSON.stringify({ offWrites, offStored, manualStored, onWrites, onStored }) };
      } finally {
        await ensureAutosave(h, true);
      }
    },
  });

  // Indicateur « Modifications non enregistrées » (choix d'Antoine du 01/10, carte « Les deux ») : la bascule barrée a quitté la barre, rien ne montrait plus que
  // l'enregistrement automatique était coupé. Le coin d'état (#status-msg, js/main.js:updateSaveStatus) le dit désormais, et seulement alors : enregistrement automatique
  // actif, il reste vide entre une frappe et le passage suivant, comme avant. Ces cas passent par la vraie ligne de menu, de vraies frappes et de vrais ticks.
  const statusEl = () => document.getElementById('status-msg');
  const statusNow = () => ({ text: statusEl().textContent, unsaved: statusEl().classList.contains('is-unsaved'), error: statusEl().classList.contains('error-msg') });
  const UNSAVED_RE = /^(Modifications non enregistrées\.|Unsaved changes\.)$/;
  const SAVED_RE = /^(Enregistré à |Saved at )/;

  cases.push({
    id: 'autosave_status_says_unsaved_changes_only_while_autosave_is_off_and_manual_save_clears_it',
    description: "Enregistrement automatique actif, une frappe laisse le coin d'état vide puis « Enregistré à… » revient seul ; coupé, la frappe y écrit « Modifications non enregistrées. » (en couleur de texte courant), le message tient après un tick sans qu'une écriture parte, et Enregistrer le remplace par « Enregistré à… »",
    run: async (h) => {
      await clearConflictIfAny(h);
      const id = await saveTemplate(h, 'AutoSave indicateur', '<p>Départ</p>');
      if (!id) return { pass: false, notes: 'aucun modèle créé' };
      const writes = () => stub().countActions('UpdateRecord', TABLE) + stub().countActions('AddRecord', TABLE);
      try {
        await ensureAutosave(h, true);
        const afterSave = statusNow();
        await h.focusAtEnd();
        await h.typeText(' actif');
        await h.sleep(60);
        const typedOn = statusNow(); // enregistrement automatique actif : vide, jamais l'indicateur
        await waitTicks(h, 1);
        const savedOn = statusNow();
        await h.clickButton('v2-btn-autosave'); // coupé
        const afterOff = statusNow();
        stub().clearActionLog();
        await h.focusAtEnd();
        await h.typeText(' coupé');
        await h.sleep(60);
        const typedOff = statusNow();
        await waitTicks(h, 1);
        const afterTick = statusNow();
        const offWrites = writes();
        await h.clickButton('btn-save');
        await h.sleep(400);
        const afterManual = statusNow();
        const pass = SAVED_RE.test(afterSave.text) && !afterSave.unsaved
          && typedOn.text === '' && !typedOn.unsaved && SAVED_RE.test(savedOn.text) && !savedOn.unsaved
          && /désactivé|turned off/.test(afterOff.text) && !afterOff.unsaved
          && UNSAVED_RE.test(typedOff.text) && typedOff.unsaved && !typedOff.error
          && UNSAVED_RE.test(afterTick.text) && afterTick.unsaved && offWrites === 0
          && SAVED_RE.test(afterManual.text) && !afterManual.unsaved;
        return { pass, notes: JSON.stringify({ afterSave, typedOn, savedOn, afterOff, typedOff, afterTick, offWrites, afterManual }) };
      } finally {
        await ensureAutosave(h, true);
      }
    },
  });

  cases.push({
    id: 'autosave_status_unsaved_changes_wins_when_switched_off_with_a_pending_edit_and_yields_to_the_never_saved_warning',
    description: "Coupé avec une modification déjà en attente, l'indicateur passe tout de suite devant « Enregistrement automatique désactivé. » ; rallumé, la modification part et il s'efface ; un brouillon jamais enregistré garde son avertissement rouge",
    run: async (h) => {
      await clearConflictIfAny(h);
      const id = await saveTemplate(h, 'AutoSave indicateur 2', '<p>Départ</p>');
      if (!id) return { pass: false, notes: 'aucun modèle créé' };
      try {
        await ensureAutosave(h, true);
        await h.focusAtEnd();
        await h.typeText(' en attente');
        await h.clickButton('v2-btn-autosave'); // coupé avant le passage de l'enregistrement automatique
        const offPending = statusNow();
        await h.clickButton('v2-btn-autosave'); // rallumé : la modification en attente part
        await waitTicks(h, 2);
        const afterOn = statusNow();
        const stored = String(stub().getRow(TABLE, id).Contenu).includes('en attente');
        // Brouillon jamais enregistré, enregistrement automatique coupé et frappe : l'avertissement du brouillon passe avant l'indicateur.
        await newTemplate(h);
        await h.clickButton('v2-btn-autosave');
        await h.focusAtEnd();
        await h.typeText('brouillon');
        await h.sleep(60);
        const draft = statusNow();
        const pass = UNSAVED_RE.test(offPending.text) && offPending.unsaved && offPending.text === 'Modifications non enregistrées.'
          && SAVED_RE.test(afterOn.text) && !afterOn.unsaved && stored
          && /^(Document non enregistré|Document not saved)/.test(draft.text) && draft.error && !draft.unsaved;
        return { pass, notes: JSON.stringify({ offPending, afterOn, stored, draft }) };
      } finally {
        I18n.setLang('fr');
        await ensureAutosave(h, true);
      }
    },
  });

  // Quitter un modèle dont des modifications attendent (choix d'Antoine du 01/10, « Toujours demander » : une fenêtre Enregistrer / Abandonner / Annuler, que l'enregistrement
  // automatique soit allumé ou non ; js/main.js:askBeforeLeaving). Ces cas rendent la VRAIE fenêtre (h.withRealChoose : le harnais répond « Abandonner » aux autres scénarios,
  // dont resetEditor laisse un état « modifié ») et cliquent ses boutons ; le survol réel de la liste, le focus rendu et la mise en page à 700x400 sont dans leaveUnsavedMouse.
  const selectEl = () => document.getElementById('template-select');
  // Même geste que la liste (js/template-tree-select.js:selectValue) : l'option choisie, puis l'évènement 'change'.
  function chooseTemplate(id) {
    selectEl().value = id;
    selectEl().dispatchEvent(new Event('change', { bubbles: true }));
  }
  const dialogEl = () => document.getElementById('pp-dialog-modal');
  const dialogOpen = () => !!dialogEl() && getComputedStyle(dialogEl()).display !== 'none';
  const dialogButtons = () => Array.from(document.querySelectorAll('#pp-dialog-modal .pp-modal-actions button')).filter(b => !b.hidden);
  const dialogLabels = () => dialogButtons().map(b => b.textContent);
  const dialogInfo = () => ({
    open: dialogOpen(), title: dialogOpen() ? document.getElementById('pp-dialog-title').textContent : '', message: dialogOpen() ? document.getElementById('pp-dialog-message').textContent : '',
    labels: dialogOpen() ? dialogLabels() : [], focused: dialogOpen() && document.activeElement ? document.activeElement.textContent : null,
  });
  async function answerDialog(h, label) {
    const button = dialogButtons().find(b => b.textContent === label);
    if (!button) throw new Error('bouton « ' + label + ' » absent de la fenêtre : ' + JSON.stringify(dialogInfo()));
    button.click();
    await h.sleep(500);
  }
  const editorText = () => document.querySelector('.ProseMirror').textContent;
  // Une assertion qui échoue ne doit pas laisser la fenêtre ouverte pour les scénarios suivants.
  async function closeDialogIfOpen(h) {
    if (!dialogOpen()) return;
    const cancel = dialogButtons().find(b => b.textContent === 'Annuler');
    if (cancel) cancel.click();
    await h.sleep(300);
  }
  const writesNow = () => stub().countActions('UpdateRecord', TABLE) + stub().countActions('AddRecord', TABLE);

  cases.push({
    id: 'leave_template_asks_save_discard_cancel_only_when_an_edit_is_pending_and_cancel_or_escape_keep_the_template',
    description: "Changer de modèle sans rien en attente charge aussitôt, sans fenêtre ; avec une modification en attente (enregistrement automatique coupé) la fenêtre « Modifications non enregistrées » propose Annuler / Ne pas enregistrer / Enregistrer (focus sur Enregistrer, nom du modèle dans le message) et rien n'a bougé tant qu'on n'a pas répondu ; Annuler et Échap gardent le modèle, le texte et la liste ; Ne pas enregistrer charge l'autre modèle sans écrire",
    run: async (h) => h.withRealChoose(async () => {
      await clearConflictIfAny(h);
      const idA = await saveTemplate(h, 'Quitter A', '<p>Contenu A</p>');
      await newTemplate(h); // saveTemplate ne change pas de ligne seule : sans « + », le second Enregistrer écraserait le premier modèle
      const idB = await saveTemplate(h, 'Quitter B', '<p>Contenu B</p>');
      if (!idA || !idB || idA === idB) return { pass: false, notes: 'deux modèles distincts attendus : ' + idA + ' / ' + idB };
      try {
        await ensureAutosave(h, false);
        chooseTemplate(idA);
        await h.sleep(300);
        const silent = { open: dialogOpen(), current: Templates.getCurrentId(), text: editorText() };
        await h.focusAtEnd();
        await h.typeText(' modifié');
        stub().clearActionLog();
        chooseTemplate(idB);
        await h.sleep(300);
        const asked = dialogInfo();
        const heldBack = { current: Templates.getCurrentId(), text: editorText(), writes: writesNow() };
        await answerDialog(h, 'Annuler');
        const afterCancel = { open: dialogOpen(), current: Templates.getCurrentId(), list: selectEl().value, text: editorText(), status: statusNow(), writes: writesNow() };
        chooseTemplate(idB);
        await h.sleep(300);
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        await h.sleep(300);
        const afterEscape = { open: dialogOpen(), current: Templates.getCurrentId(), list: selectEl().value, text: editorText(), writes: writesNow() };
        chooseTemplate(idB);
        await h.sleep(300);
        await answerDialog(h, 'Ne pas enregistrer');
        const afterDiscard = { open: dialogOpen(), current: Templates.getCurrentId(), list: selectEl().value, text: editorText(), status: statusNow(), writes: writesNow(), storedA: String(stub().getRow(TABLE, idA).Contenu) };
        const pass = !silent.open && String(silent.current) === String(idA) && silent.text === 'Contenu A'
          && asked.open && asked.title === 'Modifications non enregistrées' && asked.message.includes('Quitter A')
          && JSON.stringify(asked.labels) === JSON.stringify(['Annuler', 'Ne pas enregistrer', 'Enregistrer']) && asked.focused === 'Enregistrer'
          && String(heldBack.current) === String(idA) && heldBack.text === 'Contenu A modifié' && heldBack.writes === 0
          && !afterCancel.open && String(afterCancel.current) === String(idA) && String(afterCancel.list) === String(idA) && afterCancel.text === 'Contenu A modifié'
          && UNSAVED_RE.test(afterCancel.status.text) && afterCancel.writes === 0
          && !afterEscape.open && String(afterEscape.current) === String(idA) && String(afterEscape.list) === String(idA) && afterEscape.text === 'Contenu A modifié' && afterEscape.writes === 0
          && !afterDiscard.open && String(afterDiscard.current) === String(idB) && String(afterDiscard.list) === String(idB) && afterDiscard.text === 'Contenu B'
          && !UNSAVED_RE.test(afterDiscard.status.text) && afterDiscard.writes === 0 && !afterDiscard.storedA.includes('modifié');
        return { pass, notes: JSON.stringify({ silent, asked, heldBack, afterCancel, afterEscape, afterDiscard }) };
      } finally {
        await closeDialogIfOpen(h);
        await ensureAutosave(h, true);
      }
    }),
  });

  // Une frappe, puis tout de suite un autre modèle. Enregistrement automatique allumé, le passage suivant (toutes les 2,5 s) peut tomber entre les deux : la frappe est alors déjà en base
  // et rien n'attend plus, la question n'a plus lieu d'être. Le scénario recommence (quatre essais au plus, un texte différent à chaque fois) au lieu de dépendre du hasard.
  async function typeThenLeave(h, from, to, token) {
    for (let attempt = 1; attempt <= 4; attempt++) {
      chooseTemplate(from);
      await h.sleep(300);
      await h.focusAtEnd();
      await h.typeText(' ' + token + attempt);
      stub().clearActionLog();
      chooseTemplate(to);
      await h.sleep(250);
      if (dialogOpen()) return { attempt, token: token + attempt };
    }
    return { attempt: 0, token: null };
  }

  cases.push({
    id: 'leave_template_save_writes_the_pending_edit_first_and_the_autosave_tick_waits_for_the_answer',
    description: "Enregistrement automatique allumé, une modification encore dans les 2,5 s d'avant le passage suivant pose la même question ; pendant qu'elle est ouverte l'enregistrement automatique n'écrit rien (« Ne pas enregistrer » laisse vraiment quelque chose à abandonner) ; Enregistrer écrit la modification une seule fois puis charge le modèle choisi, la liste le montre",
    run: async (h) => h.withRealChoose(async () => {
      await clearConflictIfAny(h);
      const idA = await saveTemplate(h, 'Quitter C', '<p>Contenu C</p>');
      await newTemplate(h);
      const idB = await saveTemplate(h, 'Quitter D', '<p>Contenu D</p>');
      if (!idA || !idB || idA === idB) return { pass: false, notes: 'deux modèles distincts attendus : ' + idA + ' / ' + idB };
      try {
        await ensureAutosave(h, true);
        const first = await typeThenLeave(h, idA, idB, 'enroute');
        if (!first.token) return { pass: false, notes: 'la question ne s’est jamais ouverte en quatre essais' };
        const asked = dialogInfo();
        await waitTicks(h, 1); // un passage de l'enregistrement automatique pendant que la question attend
        const duringQuestion = { open: dialogOpen(), writes: writesNow(), stored: String(stub().getRow(TABLE, idA).Contenu).includes(first.token), current: Templates.getCurrentId() };
        await answerDialog(h, 'Enregistrer');
        const afterSave = { open: dialogOpen(), current: Templates.getCurrentId(), list: selectEl().value, text: editorText(), writes: writesNow(), stored: String(stub().getRow(TABLE, idA).Contenu).includes(first.token), status: statusNow() };
        // Question « Abandonner » avec l'enregistrement automatique allumé : rien n'est écrit, ni avant ni après.
        const second = await typeThenLeave(h, idB, idA, 'perdu');
        if (!second.token) return { pass: false, notes: 'la seconde question ne s’est jamais ouverte en quatre essais : ' + JSON.stringify({ first, afterSave }) };
        await waitTicks(h, 1);
        const stillOpen = dialogOpen();
        await answerDialog(h, 'Ne pas enregistrer');
        await waitTicks(h, 1);
        const afterDiscard = { current: Templates.getCurrentId(), text: editorText(), writes: writesNow(), storedD: String(stub().getRow(TABLE, idB).Contenu).includes(second.token) };
        const pass = asked.open && asked.labels.length === 3
          && duringQuestion.open && duringQuestion.writes === 0 && !duringQuestion.stored && String(duringQuestion.current) === String(idA)
          && !afterSave.open && String(afterSave.current) === String(idB) && String(afterSave.list) === String(idB) && afterSave.text.startsWith('Contenu D') && afterSave.stored && afterSave.writes === 1
          && stillOpen && String(afterDiscard.current) === String(idA) && afterDiscard.text.includes(first.token) && afterDiscard.writes === 0 && !afterDiscard.storedD;
        return { pass, notes: JSON.stringify({ first, asked, duringQuestion, afterSave, second, stillOpen, afterDiscard }) };
      } finally {
        await closeDialogIfOpen(h);
        await ensureAutosave(h, true);
      }
    }),
  });

  cases.push({
    id: 'leave_template_asks_before_new_document_and_new_email_not_after_a_delete_and_a_nameless_draft_has_no_save_button',
    description: "« + » (nouveau document) et « Nouvel email » posent la même question quand une modification attend et n'ouvrent rien d'autre quand elle n'attend pas ; supprimer le modèle courant ne la pose pas (le modèle n'existe plus) ; un nouveau modèle sans nom n'a pas d'Enregistrer (Annuler / Ne pas enregistrer), son message le dit, Annuler garde le brouillon",
    run: async (h) => h.withRealChoose(async () => {
      await clearConflictIfAny(h);
      const idA = await saveTemplate(h, 'Quitter E', '<p>Contenu E</p>');
      if (!idA) return { pass: false, notes: 'modèle non créé' };
      try {
        await ensureAutosave(h, false);
        // Rien n'attend : « + » ouvre un nouveau document sans fenêtre.
        await h.clickButton('btn-new');
        await h.sleep(300);
        const blank = { open: dialogOpen(), current: Templates.getCurrentId(), text: editorText() };
        chooseTemplate(idA);
        await h.sleep(300);
        await h.focusAtEnd();
        await h.typeText(' vers un nouveau');
        await h.clickButton('btn-new');
        await h.sleep(300);
        const askedNew = dialogInfo();
        await answerDialog(h, 'Annuler');
        const keptNew = { current: Templates.getCurrentId(), text: editorText() };
        document.getElementById('v2-btn-new-email').click();
        await h.sleep(300);
        const askedEmail = dialogOpen();
        await answerDialog(h, 'Ne pas enregistrer');
        const email = { open: dialogOpen(), current: Templates.getCurrentId(), text: editorText(), name: document.getElementById('template-name').value, emailRow: !document.getElementById('v2-email-fields-row').hidden };
        // Brouillon sans nom, avec du texte : pas d'Enregistrer.
        await h.focusAtEnd();
        await h.typeText('brouillon sans nom');
        chooseTemplate(idA);
        await h.sleep(300);
        const draft = dialogInfo();
        await answerDialog(h, 'Annuler');
        const draftKept = { current: Templates.getCurrentId(), list: selectEl().value, text: editorText() };
        // Supprimer le modèle courant avec une modification en attente : aucune question.
        chooseTemplate(idA);
        await h.sleep(300);
        await answerDialog(h, 'Ne pas enregistrer');
        await h.focusAtEnd();
        await h.typeText(' puis supprimé');
        const stubbed = h.stubDialogs({ confirm: true });
        let afterDelete;
        try {
          await h.clickButton('btn-delete');
          await h.sleep(600);
          afterDelete = { open: dialogOpen(), current: Templates.getCurrentId(), text: editorText(), rows: stub().state.rows[TABLE].id.length };
        } finally { stubbed.restore(); }
        const pass = !blank.open && blank.current == null && blank.text === ''
          && askedNew.open && JSON.stringify(askedNew.labels) === JSON.stringify(['Annuler', 'Ne pas enregistrer', 'Enregistrer'])
          && String(keptNew.current) === String(idA) && keptNew.text === 'Contenu E vers un nouveau'
          && askedEmail && !email.open && email.current == null && email.text === '' && email.name === '' && email.emailRow
          && draft.open && JSON.stringify(draft.labels) === JSON.stringify(['Annuler', 'Ne pas enregistrer']) && /pas de nom|has no name/.test(draft.message) && draft.focused === 'Annuler'
          && draftKept.current == null && draftKept.list === '' && draftKept.text === 'brouillon sans nom'
          && !afterDelete.open && afterDelete.current == null && afterDelete.text === '';
        return { pass, notes: JSON.stringify({ blank, askedNew, keptNew, askedEmail, email, draft, draftKept, afterDelete }) };
      } finally {
        await closeDialogIfOpen(h);
        await ensureAutosave(h, true);
      }
    }),
  });

  // Aspect du bouton Enregistrer (retour d'Antoine du 01/10) : bleu et blanc enregistrement automatique allumé, noir et blanc classique coupé (js/main.js:wireSaveMenu pose la classe
  // `is-autosave-off`, css/style.css les couleurs). Le choix est par navigateur : un AUTRE onglet qui le change (évènement `storage`, jamais envoyé à la page qui écrit) se voit ici
  // aussi, sans rechargement. Les couleurs attendues se lisent sur les jetons du thème en cours, clair puis sombre ; les transitions du bouton sont coupées le temps de la mesure.
  cases.push({
    id: 'autosave_save_button_is_blue_and_white_with_autosave_on_black_and_white_with_it_off_in_both_themes_and_follows_another_tab',
    description: "Le bouton Enregistrer est bleu et blanc (fond --accent-solid, glyphe blanc) enregistrement automatique allumé, noir et blanc classique (fond --solid-neutral, glyphe blanc) coupé, sans changer de taille, en clair et en sombre ; un autre onglet qui change le choix (évènement storage) le fait suivre à la ligne du menu, au bouton et au coin d'état, une autre clé du stockage ne fait rien",
    run: async (h) => {
      await clearConflictIfAny(h);
      const id = await saveTemplate(h, 'Bouton noir', '<p>Contenu</p>');
      if (!id) return { pass: false, notes: 'modèle non créé' };
      const html = document.documentElement;
      const themeBefore = html.getAttribute('data-theme');
      const noMotion = document.createElement('style');
      noMotion.textContent = '*, *::before, *::after { transition: none !important; animation: none !important; }';
      document.head.appendChild(noMotion);
      const btn = document.getElementById('btn-save');
      const token = (v) => { const p = document.createElement('i'); p.style.background = v; document.body.appendChild(p); const c = getComputedStyle(p).backgroundColor; p.remove(); return c; };
      const look = () => { const cs = getComputedStyle(btn), r = btn.getBoundingClientRect(); return { off: btn.classList.contains('is-autosave-off'), bg: cs.backgroundColor, color: cs.color, glyph: getComputedStyle(btn, '::before').backgroundColor, w: Math.round(r.width), h: Math.round(r.height) }; };
      const WHITE = 'rgb(255, 255, 255)';
      const otherTab = (value, key) => { try { localStorage.setItem('pp_autosave_enabled', value); } catch (e) { /* stockage indisponible */ } window.dispatchEvent(new StorageEvent('storage', { key: key === undefined ? 'pp_autosave_enabled' : key, newValue: value })); };
      try {
        const themes = {};
        for (const theme of ['light', 'dark']) {
          html.setAttribute('data-theme', theme);
          await ensureAutosave(h, true);
          const on = look(), blue = token('var(--accent-solid)');
          await ensureAutosave(h, false);
          const off = look(), neutral = token('var(--solid-neutral)');
          themes[theme] = {
            on, off, blue, neutral,
            ok: !on.off && on.bg === blue && on.glyph === WHITE && on.color === WHITE && off.off && off.bg === neutral && off.bg !== blue && off.glyph === WHITE && off.color === WHITE && off.w === on.w && off.h === on.h,
          };
          await ensureAutosave(h, true);
        }
        if (themeBefore === null) html.removeAttribute('data-theme'); else html.setAttribute('data-theme', themeBefore);
        // Un autre onglet éteint puis rallume : la ligne du menu, le bouton, le coin d'état. Une autre clé du stockage est ignorée.
        otherTab('false');
        const offFromOther = { off: btn.classList.contains('is-autosave-off'), checked: autoRow().getAttribute('aria-checked') };
        otherTab('true');
        const onFromOther = { off: btn.classList.contains('is-autosave-off'), checked: autoRow().getAttribute('aria-checked') };
        try { localStorage.setItem('pp_autosave_enabled', 'false'); } catch (e) { /* idem */ }
        window.dispatchEvent(new StorageEvent('storage', { key: 'une_autre_cle', newValue: 'x' }));
        const otherKey = { off: btn.classList.contains('is-autosave-off'), checked: autoRow().getAttribute('aria-checked') };
        window.dispatchEvent(new StorageEvent('storage', { key: null }));
        const cleared = { off: btn.classList.contains('is-autosave-off'), checked: autoRow().getAttribute('aria-checked') };
        otherTab('true');
        // Une modification en attente quand l'autre onglet éteint : le coin d'état le dit tout de suite. Si le passage de l'enregistrement automatique (2,5 s) tombe entre la frappe
        // et l'évènement, la frappe est déjà en base : on recommence (trois essais au plus).
        let pending = null;
        for (let attempt = 1; attempt <= 3 && !pending; attempt++) {
          await ensureAutosave(h, true);
          await h.focusAtEnd();
          await h.typeText(' x' + attempt);
          otherTab('false');
          const status = statusNow();
          if (UNSAVED_RE.test(status.text)) pending = { attempt, status };
        }
        const pass = themes.light.ok && themes.dark.ok
          && offFromOther.off && offFromOther.checked === 'false' && !onFromOther.off && onFromOther.checked === 'true'
          && !otherKey.off && otherKey.checked === 'true' && cleared.off && cleared.checked === 'false' && !!pending;
        return { pass, notes: JSON.stringify({ themes, offFromOther, onFromOther, otherKey, cleared, pending }) };
      } finally {
        if (themeBefore === null) html.removeAttribute('data-theme'); else html.setAttribute('data-theme', themeBefore);
        noMotion.remove();
        await ensureAutosave(h, true);
      }
    },
  });

  // Un document NEUF, jamais enregistré, s'enregistre dès son premier changement (demande d'Antoine du 03/12 : « dès le premier caractère tapé dans un document, tu l'as sauvé ») : sans fenêtre du nom,
  // sans Enregistrer, sans attendre le rythme de 2,5 s (js/main-autosave.js:createUnsavedDocument, js/main-save.js:saveNewDocumentQuietly). Avant, rien ne partait tant que la personne n'avait pas
  // cliqué Enregistrer et donné un nom : un onglet fermé, un plantage ou un « Nouveau » de trop perdait tout. Ces cas rendent la VRAIE chaîne (la frappe du harnais, le minuteur du widget) et
  // comptent les lignes réellement écrites dans le faux Grist.
  const UNTITLED_RE = /^(Document sans titre|Untitled document)( \(\d+\))?$/;
  const rowsCount = () => stub().state.rows[TABLE].id.length;
  const HINT_RE = /^(Prêt : le document s’enregistre dès le premier caractère\.|Ready: the document saves as soon as you type\.)$/;
  const WARNING_RE = /^(Document non enregistré|Document not saved)/;
  // Revient sur un document neuf propre, sans rien laisser derrière (le harnais répond « Abandonner » à la question de départ).
  async function backToBlank(h) {
    await newTemplate(h);
    await h.sleep(100);
  }

  cases.push({
    id: 'autosave_creates_a_never_saved_document_at_its_first_typed_character_then_keeps_writing_the_same_row',
    description: "Un document neuf (« Nouveau »), enregistrement automatique allumé : avant toute frappe le coin d'état le dit (« Prêt : le document s'enregistre dès le premier caractère »), AVANT le premier passage de 2,5 s la ligne existe dans Grist sous « Document sans titre » avec le premier caractère, le titre et le coin d'état (« Enregistré à… ») le montrent ; la suite de la frappe va dans la MÊME ligne (aucune seconde ligne) ; quitter ensuite ne pose aucune question",
    run: async (h) => {
      await clearConflictIfAny(h);
      await ensureAutosave(h, true);
      await backToBlank(h);
      const before = rowsCount();
      const hint = statusNow();
      const blank = { current: Templates.getCurrentId(), dirty: false };
      await h.focusAtEnd();
      await h.typeText('A');
      await h.sleep(1300); // moins que l'intervalle de 2,5 s : seul le passage du premier changement a pu écrire
      const id = Templates.getCurrentId();
      const row = id ? stub().getRow(TABLE, id) : null;
      const first = { id, rows: rowsCount() - before, name: row && row.Nom, content: row && String(row.Contenu), title: document.getElementById('template-name').value, status: statusNow(), list: selectEl().value };
      await h.typeText('BC');
      await waitTicks(h, 1);
      const later = { sameId: String(Templates.getCurrentId()) === String(id), rows: rowsCount() - before, content: String(stub().getRow(TABLE, id).Contenu), status: statusNow() };
      const promptsBefore = h.choosePrompts.length;
      await h.clickButton('btn-new');
      await h.sleep(300);
      const left = { asked: h.choosePrompts.length - promptsBefore, current: Templates.getCurrentId() };
      const pass = HINT_RE.test(hint.text) && !hint.error && blank.current == null
        && !!id && first.rows === 1 && UNTITLED_RE.test(first.name || '') && /A/.test(first.content) && first.title === first.name && first.list === String(id) && SAVED_RE.test(first.status.text) && !first.status.error
        && later.sameId && later.rows === 1 && /ABC/.test(later.content.replace(/<[^>]+>/g, '')) && SAVED_RE.test(later.status.text)
        && left.asked === 0 && left.current == null;
      return { pass, notes: JSON.stringify({ hint, blank, first, later, left }) };
    },
  });

  cases.push({
    id: 'autosave_new_document_takes_the_name_of_the_title_and_numbers_the_untitled_name_already_taken',
    description: "Le premier enregistrement d'un document neuf prend le nom du titre quand la personne l'a validé au crayon (créé dès la validation, sans frappe de plus, jamais pendant que le champ est ouvert) ; sans nom il prend « Document sans titre », « (2) » quand ce nom est pris ; un nouvel email prend « Email sans titre »",
    run: async (h) => {
      await clearConflictIfAny(h);
      await ensureAutosave(h, true);
      // Un document porte déjà « Document sans titre » : le suivant est « (2) » (ou le premier libre).
      if (!Templates.uniqueName('Document sans titre').endsWith(')')) await saveTemplate(h, 'Document sans titre', '<p>déjà là</p>');
      await backToBlank(h);
      const expectedUntitled = Templates.uniqueName('Document sans titre');
      await h.focusAtEnd();
      await h.typeText('x');
      await h.sleep(1300);
      const untitled = { expected: expectedUntitled, name: (stub().getRow(TABLE, Templates.getCurrentId()) || {}).Nom };
      // Le nom tapé au crayon : le champ ouvert ne fait rien créer, la validation crée le document sous ce nom.
      await backToBlank(h);
      const before = rowsCount();
      await h.clickButton('btn-rename-template');
      const input = document.getElementById('template-name');
      input.value = 'Contrat de prêt';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await h.sleep(900);
      const whileOpen = { rows: rowsCount() - before, current: Templates.getCurrentId(), hidden: input.hidden };
      input.blur();
      await h.sleep(1300);
      const renamedId = Templates.getCurrentId();
      const renamed = { rows: rowsCount() - before, name: renamedId ? stub().getRow(TABLE, renamedId).Nom : null };
      // Un nouvel email : « Email sans titre », créé par ce qu'on tape dans l'Objet.
      await backToBlank(h);
      document.getElementById('v2-btn-new-email').click();
      await h.sleep(400);
      await h.fieldType('v2-email-subject', 'Bonjour');
      await h.sleep(1300);
      const emailId = Templates.getCurrentId();
      const emailRow = emailId ? stub().getRow(TABLE, emailId) : null;
      const email = { name: emailRow && emailRow.Nom, type: emailRow && emailRow.TypeModele, subject: emailRow && emailRow.Objet };
      await backToBlank(h);
      const pass = untitled.name === untitled.expected && /\(\d+\)$/.test(untitled.name)
        && whileOpen.rows === 0 && whileOpen.current == null && whileOpen.hidden === false
        && renamed.rows === 1 && renamed.name === 'Contrat de prêt'
        && /^(Email sans titre|Untitled email)( \(\d+\))?$/.test(email.name || '') && email.type === 'email' && email.subject === 'Bonjour';
      return { pass, notes: JSON.stringify({ untitled, whileOpen, renamed, email }) };
    },
  });

  cases.push({
    id: 'autosave_off_creates_no_document_and_keeps_the_red_warning_with_a_first_save_that_still_asks_for_a_name',
    description: "Enregistrement automatique COUPÉ par la personne : rien ne crée le document neuf (aucune ligne écrite pendant deux passages), l'alerte rouge « Document non enregistré : cliquez sur Enregistrer pour le garder. » reste dans le coin d'état, et le premier Enregistrer ouvre toujours la fenêtre du nom",
    run: async (h) => {
      await clearConflictIfAny(h);
      await ensureAutosave(h, false);
      try {
        await backToBlank(h);
        const before = rowsCount();
        const pristine = statusNow();
        await h.focusAtEnd();
        await h.typeText('brouillon');
        await waitTicks(h, 2);
        const typed = statusNow();
        const result = { rows: rowsCount() - before, current: Templates.getCurrentId() };
        const prompts = [];
        const stubbed = h.stubDialogs({ prompt: (opts) => { prompts.push(opts); return null; } });
        try { await h.clickButton('btn-save'); await h.sleep(300); } finally { stubbed.restore(); }
        const pass = WARNING_RE.test(pristine.text) && pristine.error && WARNING_RE.test(typed.text) && typed.error
          && result.rows === 0 && result.current == null && prompts.length === 1;
        return { pass, notes: JSON.stringify({ pristine, typed, result, prompts: prompts.length }) };
      } finally {
        await backToBlank(h);
        await ensureAutosave(h, true);
      }
    },
  });

  cases.push({
    id: 'autosave_new_document_stops_after_a_refusal_to_create_the_tables_and_a_manual_save_asks_again',
    description: "La personne a refusé de créer les tables du widget : la frappe du document neuf ne repose pas la question (UN seul essai d'écriture malgré trois frappes et deux passages), le coin d'état dit en rouge que rien n'est enregistré, et un Enregistrer à la main retente (la ligne est écrite, le nom que la personne a tapé)",
    run: async (h) => {
      await clearConflictIfAny(h);
      await ensureAutosave(h, true);
      await backToBlank(h);
      const originalSave = Templates.save;
      let attempts = 0;
      Templates.save = async () => { attempts++; const refusal = new Error('Création des tables du widget refusée par la personne.'); refusal.tablesDeclined = true; throw refusal; };
      let afterTyping, afterMore, manual;
      try {
        await h.focusAtEnd();
        await h.typeText('a');
        await h.sleep(1300);
        afterTyping = { attempts, status: statusNow(), current: Templates.getCurrentId() };
        await h.typeText('b');
        await h.sleep(200);
        await h.typeText('c');
        await waitTicks(h, 2);
        afterMore = { attempts, status: statusNow() };
      } finally { Templates.save = originalSave; }
      const before = rowsCount();
      document.getElementById('template-name').value = 'Après le refus';
      await h.clickButton('btn-save');
      await h.sleep(600);
      manual = { rows: rowsCount() - before, name: Templates.getCurrentId() ? stub().getRow(TABLE, Templates.getCurrentId()).Nom : null, status: statusNow() };
      const pass = afterTyping.attempts === 1 && afterTyping.current == null && afterTyping.status.error && /tables|widget/.test(afterTyping.status.text)
        && afterMore.attempts === 1 && afterMore.status.error
        && manual.rows === 1 && manual.name === 'Après le refus' && SAVED_RE.test(manual.status.text);
      return { pass, notes: JSON.stringify({ afterTyping, afterMore, manual }) };
    },
  });

  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.autosave = cases;
})();
