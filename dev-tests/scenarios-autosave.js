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

  cases.push({
    id: 'autosave_new_document_is_born_at_the_first_gesture_once_and_an_untouched_one_leaves_nothing',
    description: "Un document neuf que personne n'a touché ne laisse aucune ligne dans la table (aucune écriture en deux passages de 2,5 s) ; dès le premier caractère tapé, sans attendre un passage, la ligne naît - une seule - sous le nom du champ, avec ce caractère ; les passages suivants la mettent à jour sans en créer d'autre (consigne 120 de GFS, points a, b et d : « un fichier neuf existe dès le premier geste »).",
    run: async (h) => {
      await clearConflictIfAny(h);
      await saveTemplate(h, 'AutoSave garde-fou création', '<p>Peu importe</p>');
      await newTemplate(h);
      stub().clearActionLog();
      // Rien n'est touché : aucune ligne, ni au bout de deux passages.
      await waitTicks(h, 2);
      const untouched = { adds: stub().countActions('AddRecord', TABLE), id: Templates.getCurrentId() };
      const nameInput = document.getElementById('template-name');
      nameInput.value = 'Brouillon né au premier caractère';
      await h.focusAtEnd();
      await h.typeText('D'); // UN caractère
      await h.sleep(900); // bien moins que les 2,5 s d'un passage
      const born = { adds: stub().countActions('AddRecord', TABLE), id: Templates.getCurrentId() };
      const row = born.id == null ? null : stub().getRow(TABLE, born.id);
      const bornRow = { nom: row ? row.Nom : null, text: row ? String(row.Contenu) : '' };
      await h.typeText('u texte dans un brouillon');
      await waitTicks(h, 2);
      const finalRow = born.id == null ? null : stub().getRow(TABLE, Templates.getCurrentId());
      const later = { adds: stub().countActions('AddRecord', TABLE), updates: stub().countActions('UpdateRecord', TABLE), same: String(Templates.getCurrentId()) === String(born.id), stored: finalRow ? String(finalRow.Contenu) : '' };
      const pass = untouched.adds === 0 && untouched.id == null
        && born.adds === 1 && born.id != null && bornRow.nom === 'Brouillon né au premier caractère' && bornRow.text.includes('D')
        && later.adds === 1 && later.same && later.updates >= 1 && later.stored.includes('Du texte dans un brouillon');
      return { pass, notes: JSON.stringify({ untouched, born, bornRow, later }) };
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
  // allumé en sortant - la coupure est celle du DOCUMENT de l'écran (js/autosave-cut.js, demande du 04/12), gardée par personne : une coupure oubliée ferait poser la question « le réactiver ? » au retour sur ce document.
  const autoRow = () => document.getElementById('v2-btn-autosave');
  // La liste des documents coupés que la personne garde (`pp_autosave_cut`) : null tant qu'aucun ne l'est.
  const autoStored = () => { try { return localStorage.getItem('pp_autosave_cut'); } catch (e) { return 'indisponible'; } };
  async function ensureAutosave(h, on) {
    if ((autoRow().getAttribute('aria-checked') === 'true') !== on) await h.clickButton('v2-btn-autosave');
  }
  // Le document coupé, puis quitté, est coupé « la dernière fois » : à son retour la fenêtre « Enregistrement automatique coupé » s'ouvre. Ce que le scénario en fait : répondre (« Le laisser coupé » ou « Le réactiver »).
  async function answerReturnWindow(h, label) {
    for (let waited = 0; waited < 2500; waited += 100) {
      const open = !!document.getElementById('pp-dialog-modal') && getComputedStyle(document.getElementById('pp-dialog-modal')).display !== 'none';
      if (open && document.getElementById('pp-dialog-title').textContent === 'Enregistrement automatique coupé') {
        const button = Array.from(document.querySelectorAll('#pp-dialog-modal .pp-modal-actions button')).find(b => b.textContent === label);
        if (!button) throw new Error('bouton « ' + label + ' » absent de la fenêtre du retour');
        button.click();
        await h.sleep(400);
        return true;
      }
      await h.sleep(100);
    }
    return false;
  }
  // Un scénario qui a coupé l'enregistrement automatique d'un document le rallume en sortant, sans repasser par la fenêtre du retour (une liste qui garde un document coupé le ferait redemander aux scénarios suivants).
  const forgetCut = (...ids) => ids.forEach(id => { if (id != null) AutosaveCut.reenable(id, 0); });

  cases.push({
    id: 'autosave_row_is_checked_by_default_and_flips_with_click_enter_and_space',
    description: "La ligne « Enregistrement automatique » est cochée au départ (activé par défaut) ; un clic, Entrée ou Espace la décochent puis la recochent, le choix est écrit dans localStorage et dit dans le coin d'état, une autre touche ne fait rien",
    run: async (h) => {
      const startedChecked = autoRow().getAttribute('aria-checked') === 'true' && autoStored() === null;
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
      const pass = startedChecked && afterClick.checked === 'false' && afterClick.stored !== null && /désactivé|turned off/.test(afterClick.status)
        && afterEnter.checked === 'true' && afterEnter.stored === null && enter.defaultPrevented
        && afterOther === 'true' && afterSpace.checked === 'false' && afterSpace.stored !== null && space.defaultPrevented
        && afterSecondSpace.checked === 'true' && afterSecondSpace.stored === null;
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
    id: 'autosave_status_unsaved_changes_wins_when_switched_off_with_a_pending_edit_and_a_new_document_is_born_even_when_it_is_off',
    description: "Coupé avec une modification déjà en attente, l'indicateur passe tout de suite devant « Enregistrement automatique désactivé. » ; rallumé, la modification part et il s'efface ; un document neuf tapé enregistrement automatique COUPÉ naît quand même à son premier geste (« Enregistré à… »), puis une frappe de plus dit « Modifications non enregistrées. » et rien ne part tout seul (consigne 120 de GFS : le réglage ne coupe jamais la création du fichier neuf)",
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
        // Document neuf, enregistrement automatique coupé : le premier geste fait naître la ligne (« Sans titre »), le réglage n'y change rien.
        await newTemplate(h);
        await h.clickButton('v2-btn-autosave');
        await h.focusAtEnd();
        await h.typeText('brouillon');
        await h.sleep(900);
        const bornId = Templates.getCurrentId();
        const bornRow = bornId == null ? null : stub().getRow(TABLE, bornId);
        const born = statusNow();
        // Puis, le réglage restant coupé, une frappe de plus attend le prochain Enregistrer : le coin d'état le dit, rien ne part.
        await h.typeText(' suite');
        await h.sleep(60);
        const more = statusNow();
        await waitTicks(h, 1);
        const stillOff = { status: statusNow(), stored: bornId == null ? '' : String(stub().getRow(TABLE, bornId).Contenu) };
        const pass = UNSAVED_RE.test(offPending.text) && offPending.unsaved && offPending.text === 'Modifications non enregistrées.'
          && SAVED_RE.test(afterOn.text) && !afterOn.unsaved && stored
          && bornId != null && !!bornRow && /brouillon/.test(String(bornRow.Contenu)) && /^(Sans titre|Untitled)/.test(String(bornRow.Nom)) && SAVED_RE.test(born.text) && !born.unsaved
          && UNSAVED_RE.test(more.text) && more.unsaved && UNSAVED_RE.test(stillOff.status.text) && !stillOff.stored.includes('suite');
        return { pass, notes: JSON.stringify({ offPending, afterOn, stored, bornId, bornName: bornRow && bornRow.Nom, born, more, stillOff }) };
      } finally {
        I18n.setLang('fr');
        await ensureAutosave(h, true);
      }
    },
  });

  // Quitter un document dont des modifications attendent (choix d'Antoine du 01/10, « Toujours demander », puis consigne 120 de GFS du 03/12 : « quitter écrit d'abord ») : ce qui attend est ÉCRIT avant
  // de répondre, sans question, quand l'application peut l'écrire seule - enregistrement automatique allumé, ou document neuf (sa naissance n'attend jamais le réglage). La fenêtre Enregistrer / Ne pas
  // enregistrer / Annuler ne reste que pour ce que l'application ne décide pas seule (enregistrement automatique COUPÉ sur un document déjà enregistré, document changé ailleurs) et, avec « Réessayer »,
  // pour une écriture que Grist n'a pas faite (dev-tests/scenarios-first-gesture.js). Ces cas rendent la VRAIE fenêtre (h.withRealChoose : le harnais répond « Abandonner » aux autres scénarios) et
  // cliquent ses boutons ; le survol réel de la liste, le focus rendu et la mise en page à 700x400 sont dans leaveUnsavedMouse.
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
        chooseTemplate(idA);
        await h.sleep(300);
        await ensureAutosave(h, false); // coupé pour « Quitter A » seulement : c'est le document dont on part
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
        forgetCut(idA, idB);
        await ensureAutosave(h, true);
      }
    }),
  });

  // Une frappe, puis tout de suite un autre modèle. Enregistrement automatique allumé, le passage suivant (toutes les 2,5 s) peut tomber entre les deux : la frappe est alors déjà en base et il n'y a rien
  // à écrire en partant. Le scénario recommence (quatre essais au plus, un texte différent à chaque fois) jusqu'à voir le départ écrire lui-même, au lieu de dépendre du hasard.
  async function typeThenLeave(h, from, to, token) {
    for (let attempt = 1; attempt <= 4; attempt++) {
      chooseTemplate(from);
      await h.sleep(300);
      await h.focusAtEnd();
      await h.typeText(' ' + token + attempt);
      stub().clearActionLog();
      chooseTemplate(to);
      await h.sleep(900);
      const writes = writesNow();
      if (writes > 0) return { attempt, token: token + attempt, writes };
    }
    return { attempt: 0, token: null, writes: 0 };
  }

  cases.push({
    id: 'leave_template_writes_the_pending_edit_before_leaving_and_asks_nothing_when_autosave_is_on',
    description: "Enregistrement automatique allumé, une modification encore dans les 2,5 s d'avant le passage suivant est ÉCRITE avant de quitter, sans fenêtre : le document choisi s'ouvre aussitôt, la liste le montre, la frappe est en base une seule fois et le document quitté la garde quand on y revient (consigne 120 de GFS, point e : « quitter écrit d'abord »)",
    run: async (h) => h.withRealChoose(async () => {
      await clearConflictIfAny(h);
      const idA = await saveTemplate(h, 'Quitter C', '<p>Contenu C</p>');
      await newTemplate(h);
      const idB = await saveTemplate(h, 'Quitter D', '<p>Contenu D</p>');
      if (!idA || !idB || idA === idB) return { pass: false, notes: 'deux modèles distincts attendus : ' + idA + ' / ' + idB };
      try {
        await ensureAutosave(h, true);
        const first = await typeThenLeave(h, idA, idB, 'enroute');
        if (!first.token) return { pass: false, notes: 'le départ n’a jamais écrit lui-même en quatre essais (un passage de l’enregistrement automatique passait chaque fois entre la frappe et le départ)' };
        const afterLeave = { open: dialogOpen(), current: Templates.getCurrentId(), list: selectEl().value, text: editorText(), writes: first.writes, stored: String(stub().getRow(TABLE, idA).Contenu).includes(first.token) };
        // Le document quitté garde la frappe : on y revient.
        chooseTemplate(idA);
        await h.sleep(500);
        const back = { open: dialogOpen(), current: Templates.getCurrentId(), text: editorText() };
        const pass = !afterLeave.open && String(afterLeave.current) === String(idB) && String(afterLeave.list) === String(idB) && afterLeave.text.startsWith('Contenu D')
          && afterLeave.writes === 1 && afterLeave.stored
          && !back.open && String(back.current) === String(idA) && back.text.includes(first.token);
        return { pass, notes: JSON.stringify({ first, afterLeave, back }) };
      } finally {
        await closeDialogIfOpen(h);
        await ensureAutosave(h, true);
      }
    }),
  });

  cases.push({
    id: 'leave_template_asks_before_new_document_and_new_email_only_when_autosave_is_off_and_a_typed_draft_is_born_instead_of_asking',
    description: "« + » (nouveau document) et « Nouvel email » posent la question quand une modification attend sur un document enregistré dont l'enregistrement automatique est coupé, et n'ouvrent rien d'autre quand rien n'attend ; un brouillon tapé NAÎT à son premier geste (« Sans titre », réglage coupé ou non) : il n'attend plus rien, on le quitte sans question, et la liste le garde ; supprimer le document courant ne pose pas la question (consigne 120 de GFS)",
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
        await answerReturnWindow(h, 'Le laisser coupé'); // le retour sur le document coupé : la fenêtre propose de le réactiver, il reste coupé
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
        // Brouillon tapé : sa ligne naît au premier geste, sous « Sans titre », même enregistrement automatique coupé ; rien n'attend plus, on le quitte sans fenêtre.
        await h.focusAtEnd();
        await h.typeText('brouillon sans nom');
        await h.sleep(900);
        const draftId = Templates.getCurrentId();
        const draftRow = draftId == null ? null : stub().getRow(TABLE, draftId);
        const draftName = document.getElementById('template-name').value;
        chooseTemplate(idA);
        await h.sleep(500);
        await answerReturnWindow(h, 'Le laisser coupé'); // de nouveau le retour sur le document coupé (la question de la coupure, pas celle des modifications en attente)
        const draftLeft = { open: dialogOpen(), current: Templates.getCurrentId(), list: selectEl().value, text: editorText() };
        const draftKept = draftRow ? stub().getRow(TABLE, draftId) : null;
        // Supprimer le modèle courant avec une modification en attente : aucune question.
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
          && draftId != null && !!draftRow && /^(Sans titre|Untitled)/.test(String(draftRow.Nom)) && String(draftRow.Contenu).includes('brouillon sans nom') && /^(Sans titre|Untitled)/.test(draftName)
          && !draftLeft.open && String(draftLeft.current) === String(idA) && String(draftLeft.list) === String(idA) && draftLeft.text.startsWith('Contenu E')
          && !!draftKept && String(draftKept.Contenu).includes('brouillon sans nom')
          && !afterDelete.open && afterDelete.current == null && afterDelete.text === '';
        return { pass, notes: JSON.stringify({ blank, askedNew, keptNew, askedEmail, email, draftId, draftName, draftLeft, draftKept: !!draftKept, afterDelete }) };
      } finally {
        await closeDialogIfOpen(h);
        forgetCut(idA);
        await ensureAutosave(h, true);
      }
    }),
  });

  // Aspect du bouton Enregistrer (choix du porteur du 23/12, qui remplace celui du 01/10 « bleu = automatique allumé ») : un bouton d'icône comme ses voisins, jamais bleu plein ; une coche bleue
  // posée sur le coin de l'icône dit « enregistrement automatique allumé » (`.save-auto-tick`, css/style.css), et s'en va quand il est coupé (js/main.js:wireSaveMenu pose la classe
  // `is-autosave-off`). Le choix est celui du DOCUMENT de l'écran (js/autosave-cut.js, demande du 04/12) : un autre document est allumé, le retour sur le document coupé le tient coupé
  // derrière la fenêtre qui propose de le réactiver. Les couleurs attendues se lisent sur les jetons du thème en cours, clair puis sombre ; les transitions du bouton sont coupées le temps de la mesure.
  cases.push({
    id: 'autosave_save_button_wears_a_blue_tick_with_autosave_on_and_none_with_it_off_in_both_themes_and_follows_the_document',
    description: "Le bouton Enregistrer est un bouton d'icône comme « Nouveau » (jamais bleu plein) ; enregistrement automatique allumé, une coche blanche sur une pastille bleue (fond --accent-solid) est posée sur son coin ; coupé, la coche s'en va, sans changer la taille du bouton, en clair et en sombre ; le choix suit le document : un autre document est allumé (ligne cochée, coche bleue), le retour sur le document coupé le tient coupé derrière la fenêtre qui propose de le réactiver, « Le réactiver » le rallume ; une modification en attente au moment de couper se dit dans le coin d'état",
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
      const tick = btn.querySelector('.save-auto-tick');
      const plain = document.getElementById('btn-new');
      const look = () => {
        const cs = getComputedStyle(btn), r = btn.getBoundingClientRect(), ts = tick ? getComputedStyle(tick) : null, tr = tick ? tick.getBoundingClientRect() : null;
        return {
          off: btn.classList.contains('is-autosave-off'), bg: cs.backgroundColor, color: cs.color, glyph: getComputedStyle(btn, '::before').backgroundColor, w: Math.round(r.width), h: Math.round(r.height),
          plainBg: getComputedStyle(plain).backgroundColor, plainColor: getComputedStyle(plain).color,
          tickShown: !!tick && ts.display !== 'none' && tr.width > 0, tickBg: ts ? ts.backgroundColor : null, tickMark: tick ? getComputedStyle(tick, '::before').backgroundColor : null,
          tickInside: !!tr && tr.left >= r.left && tr.right <= r.right && tr.top >= r.top && tr.bottom <= r.bottom,
        };
      };
      const idsToForget = [id];
      try {
        const themes = {};
        for (const theme of ['light', 'dark']) {
          html.setAttribute('data-theme', theme);
          await ensureAutosave(h, true);
          const on = look(), blue = token('var(--accent-solid)'), white = token('var(--on-accent)');
          await ensureAutosave(h, false);
          const off = look();
          themes[theme] = {
            on, off, blue, white,
            // Allumé : un bouton d'icône comme « Nouveau » (même fond, même encre, glyphe de la couleur du texte), la coche blanche sur sa pastille bleue, dans le bouton. Coupé : le même bouton, sans la coche.
            ok: !on.off && on.bg === on.plainBg && on.bg !== blue && on.color === on.plainColor && on.glyph === on.color && on.tickShown && on.tickBg === blue && on.tickMark === white && on.tickInside
              && off.off && off.bg === off.plainBg && off.bg !== blue && off.color === off.plainColor && off.glyph === off.color && !off.tickShown && off.w === on.w && off.h === on.h,
          };
          await ensureAutosave(h, true);
        }
        if (themeBefore === null) html.removeAttribute('data-theme'); else html.setAttribute('data-theme', themeBefore);
        // Le réglage suit le DOCUMENT : coupé ici, un autre document est allumé ; au retour sur le document coupé, la fenêtre le tient coupé le temps de la réponse, « Le réactiver » le rallume.
        const here = () => ({ off: btn.classList.contains('is-autosave-off'), checked: autoRow().getAttribute('aria-checked') });
        await newTemplate(h);
        const id2 = await saveTemplate(h, 'Bouton noir 2', '<p>Contenu 2</p>');
        if (!id2) return { pass: false, notes: 'second modèle non créé' };
        idsToForget.push(id2);
        chooseTemplate(id);
        await h.sleep(400);
        await ensureAutosave(h, false);
        const cutHere = here();
        chooseTemplate(id2);
        await h.sleep(500);
        const otherDoc = { ...here(), asked: dialogOpen() };
        chooseTemplate(id);
        await h.sleep(700);
        const returned = { ...here(), asked: dialogOpen() && document.getElementById('pp-dialog-title').textContent === 'Enregistrement automatique coupé' };
        await answerReturnWindow(h, 'Le réactiver');
        const reenabled = { ...here(), open: dialogOpen() };
        // Une modification en attente quand on coupe : le coin d'état le dit tout de suite. Si le passage de l'enregistrement automatique (2,5 s) tombe entre la frappe et la coupure, la frappe est déjà
        // en base : on recommence (trois essais au plus).
        let pending = null;
        for (let attempt = 1; attempt <= 3 && !pending; attempt++) {
          await ensureAutosave(h, true);
          await h.focusAtEnd();
          await h.typeText(' x' + attempt);
          await ensureAutosave(h, false);
          const status = statusNow();
          if (UNSAVED_RE.test(status.text)) pending = { attempt, status };
        }
        const pass = themes.light.ok && themes.dark.ok
          && cutHere.off && cutHere.checked === 'false'
          && !otherDoc.off && otherDoc.checked === 'true' && !otherDoc.asked
          && returned.asked && returned.off && returned.checked === 'false'
          && !reenabled.off && reenabled.checked === 'true' && !reenabled.open && !!pending;
        return { pass, notes: JSON.stringify({ themes, cutHere, otherDoc, returned, reenabled, pending }) };
      } finally {
        if (themeBefore === null) html.removeAttribute('data-theme'); else html.setAttribute('data-theme', themeBefore);
        noMotion.remove();
        await closeDialogIfOpen(h);
        forgetCut(...idsToForget);
        await ensureAutosave(h, true);
      }
    },
  });

  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.autosave = cases;
})();
