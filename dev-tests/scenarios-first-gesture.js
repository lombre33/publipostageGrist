// Suite "firstGesture" - un document neuf existe dès son premier geste (consigne 120 de GFS, 03/12 ; guide des apps, règle 16 « Toujours enregistré »).
//
// Avant, un document neuf (« Nouveau » de chaque type) restait dans la seule page jusqu'à un « Enregistrer » à la main : Grist recharge la page quand il veut, et le texte tapé disparaissait avec elle (le porteur en a perdu un,
// le 03/12). Désormais :
//   1. Un seul caractère tapé fait naître la ligne, sans attendre le passage de 2,5 s et que l'enregistrement automatique soit allumé ou non (le réglage ne coupe jamais la naissance), sous le nom provisoire « Sans titre »
//      (numéroté s'il est pris) ; un document que personne n'a touché ne laisse rien, ni ligne ni question à la sortie.
//   2. « Importer » et « Depuis un modèle » arrivent avec leur texte : leur ligne s'écrit à l'ouverture, sous le nom du fichier ou de la galerie.
//   3. Une écriture que Grist refuse (règle d'accès, lecture seule) ou qui échoue SE DIT (coin d'état en rouge : « Non enregistré »), se réessaie 1 s, 3 s puis 8 s après, et n'est jamais donnée pour faite : quitter pose la
//      question « Quitter sans enregistrer / Réessayer » (jamais « Ne pas enregistrer » sans que la personne sache que son texte n'est pas écrit) ; une écriture qui réussit retire la phrase.
//   4. Les tables que la personne refuse de créer ne se réessaient pas toutes seules (la question « Créer les tables » ne revient qu'à son prochain geste d'enregistrer) ; la sortie le dit.
// Un GESTE est un évènement de la main de la personne : document.execCommand('insertText') produit les évènements de confiance d'une vraie frappe ; un script qui remplace le texte (Editor.setHTML) n'en est pas un.
// Chaque cas laisse la page propre : écritures rendues à Grist, enregistrement automatique rallumé, un document vierge à l'écran.
(function () {
  const cases = [];
  const TABLE = 'Publipostage_Modeles';
  const TICK_MS = 2500; // = AUTOSAVE_INTERVAL_MS (js/main.js). À garder synchronisé si cette constante change.
  const REFUSAL = 'Blocked by row update access rules';

  const stub = () => window.__gristStub;
  const tableNow = () => stub().state.rows[TABLE] || { id: [] };
  const rowOf = (id) => stub().getRow(TABLE, id);
  const contentOf = (id) => { const row = rowOf(id); return row ? String(row.Contenu || '') : ''; };
  const nameOf = (id) => { const row = rowOf(id); return row ? String(row.Nom || '') : ''; };
  const typeOf = (id) => { const row = rowOf(id); return row ? String(row.TypeModele || '') : ''; };
  // Les documents de la table : sans la ligne réservée aux réglages du document (type « reglages », créée à la première écriture du document, js/templates.js `updateDocumentSettings`), qui n'est le texte de personne.
  const rowIds = () => tableNow().id.filter(id => typeOf(id) !== 'reglages');
  const newIdsSince = (before) => rowIds().filter(id => before.indexOf(id) === -1);
  const statusEl = () => document.getElementById('status-msg');
  const statusNow = () => ({ text: statusEl().textContent || '', error: statusEl().classList.contains('error-msg') });
  const selectEl = () => document.getElementById('template-select');
  const nameInput = () => document.getElementById('template-name');
  const untitled = () => I18n.t('template.untitled');
  const editorBlank = () => Editor.getHTML().replace(/<[^>]*>/g, '').trim() === '';

  function autosaveSwitch(on) {
    try { if (on) localStorage.removeItem('pp_autosave_enabled'); else localStorage.setItem('pp_autosave_enabled', 'false'); } catch (e) { /* pas de stockage : l'enregistrement automatique reste allumé */ }
  }
  // Attend qu'une condition devienne vraie ; rend true/false (jamais ne lève), pour que le verdict dise ce qui manquait plutôt qu'une exception.
  async function waitUntil(h, condition, timeoutMs, stepMs) {
    const started = performance.now();
    while (performance.now() - started < timeoutMs) {
      if (condition()) return true;
      await h.sleep(stepMs || 40);
    }
    return condition();
  }
  // Grist échoue pour les écritures de la table des modèles : `makeError()` donne l'erreur (le refus d'une règle d'accès, une panne, ou le refus de créer les tables) ; chaque appel est compté. `restore()` rend la vraie fonction.
  function failModelWrites(makeError) {
    const real = grist.docApi.applyUserActions;
    const failing = { calls: 0, restore() { grist.docApi.applyUserActions = real; } };
    grist.docApi.applyUserActions = async function (actions) {
      if (Array.isArray(actions) && actions.some(a => a[1] === TABLE)) {
        failing.calls++;
        throw makeError();
      }
      return real.apply(this, arguments);
    };
    return failing;
  }
  const refusal = () => new Error(REFUSAL);
  const declined = () => Object.assign(new Error('Création des tables du widget refusée par la personne.'), { tablesDeclined: true });

  // Un document vierge du type demandé : le bouton « + » ou une ligne de son menu.
  async function newDocument(h, buttonId) {
    await h.clickButton(buttonId || 'btn-new');
    await h.sleep(350);
  }
  // Tout remettre en état : écritures rendues, enregistrement automatique rallumé, un document vierge (la réponse toute faite du harnais à la question de départ est « Ne pas enregistrer »).
  async function finish(h, failing) {
    if (failing) failing.restore();
    autosaveSwitch(true);
    await h.sleep(300);
    await newDocument(h);
  }
  async function prepare(h) {
    stub().setUserEmail('premier-geste@example.org');
    autosaveSwitch(true);
    await h.resetEditor();
  }
  // 1. Un seul caractère --------------------------------------------------------------------------------------------------------------------------------------------------------------------
  cases.push({
    id: 'first_gesture_one_typed_character_in_a_new_document_makes_a_row_within_three_seconds',
    description: "Un seul caractère tapé dans un document neuf (« + ») en fait une ligne de la table en moins de 3 secondes, sans attendre le passage de l'enregistrement automatique : sous le nom « Sans titre », avec ce caractère, devenue le document courant et celui de la liste ; la frappe suivante écrit dans la même ligne - jamais dans une deuxième - et le coin d'état ne dit aucune erreur",
    run: async (h) => {
      await prepare(h);
      await newDocument(h);
      const before = rowIds();
      const expectedName = Templates.uniqueName(untitled());
      await h.focusAtEnd();
      const startedAt = performance.now();
      await h.typeText('é');
      const born = await waitUntil(h, () => newIdsSince(before).length >= 1, 3000, 20);
      const delay = Math.round(performance.now() - startedAt);
      const id = newIdsSince(before)[0];
      const firstContent = id != null ? contentOf(id) : '';
      await h.typeText('t');
      await h.sleep(TICK_MS + 1300); // un passage de l'enregistrement automatique écrit la suite : dans la même ligne
      const ids = newIdsSince(before);
      const pass = born && delay <= 3000 && ids.length === 1 && nameOf(id) === expectedName && firstContent.indexOf('é') !== -1 && contentOf(id).indexOf('ét') !== -1
        && Templates.getCurrentId() === id && selectEl().value === String(id) && nameInput().value === expectedName && !statusNow().error;
      return { pass, notes: 'ligne née=' + born + ' en ' + delay + ' ms, lignes neuves=' + JSON.stringify(ids) + ', nom=' + (id != null ? nameOf(id) : '') + ' (attendu ' + expectedName + '), contenu au premier geste=' + firstContent + ', contenu après la suite=' + (id != null ? contentOf(id) : '') + ', document courant=' + Templates.getCurrentId() + ', liste=' + selectEl().value + ', coin d\'état=' + JSON.stringify(statusNow()) };
    },
  });

  cases.push({
    id: 'first_gesture_a_second_new_document_takes_the_next_untitled_number',
    description: "Un deuxième document neuf, touché à son tour, prend « Sans titre (2) » (le premier nom libre) : un nom provisoire n'en écrase jamais un autre ; un nom que la personne a déjà mis dans le champ du nom avant de taper est gardé tel quel",
    run: async (h) => {
      await prepare(h);
      await newDocument(h);
      const before = rowIds();
      const first = Templates.uniqueName(untitled());
      await h.focusAtEnd();
      await h.typeText('un');
      await waitUntil(h, () => newIdsSince(before).length >= 1, 3000, 20);
      await newDocument(h);
      const second = Templates.uniqueName(untitled());
      await h.focusAtEnd();
      await h.typeText('deux');
      await waitUntil(h, () => newIdsSince(before).length >= 2, 3000, 20);
      await newDocument(h);
      nameInput().value = 'Mon contrat premier geste';
      await h.focusAtEnd();
      await h.typeText('trois');
      await waitUntil(h, () => newIdsSince(before).length >= 3, 3000, 20);
      const ids = newIdsSince(before);
      const names = ids.map(nameOf);
      const pass = ids.length === 3 && names[0] === first && names[1] === second && second !== first && names[2] === 'Mon contrat premier geste';
      return { pass, notes: 'noms attendus=' + JSON.stringify([first, second, 'Mon contrat premier geste']) + ', noms écrits=' + JSON.stringify(names) };
    },
  });

  // 2. Le réglage ne coupe pas la naissance ------------------------------------------------------------------------------------------------------------------------------------------------
  cases.push({
    id: 'first_gesture_a_new_document_is_born_even_when_autosave_is_off_and_the_rest_keeps_the_classic_question',
    description: "Avec l'enregistrement automatique COUPÉ par la personne, le premier caractère tapé fait quand même naître la ligne (sans ligne il n'y a rien à protéger ni à rouvrir) ; la suite de la frappe n'est pas écrite toute seule, et quitter pose la question habituelle « Enregistrer / Ne pas enregistrer » (l'app ne décide pas seule : le réglage est celui de la personne)",
    run: async (h) => {
      await prepare(h);
      autosaveSwitch(false);
      try {
        await newDocument(h);
        const before = rowIds();
        const expectedName = Templates.uniqueName(untitled()); // le premier nom libre (les cas d'avant ont pu en prendre)
        await h.focusAtEnd();
        await h.typeText('un');
        const born = await waitUntil(h, () => newIdsSince(before).length >= 1, 3000, 20);
        const id = newIdsSince(before)[0];
        await h.typeText(' deux');
        await h.sleep(TICK_MS + 900); // un passage aurait écrit la suite : il ne part pas, le réglage est coupé
        const notWritten = id != null && contentOf(id).indexOf('deux') === -1;
        const questionsBefore = h.choosePrompts.length;
        await newDocument(h); // quitter : la question habituelle (réponse toute faite : « Ne pas enregistrer »)
        const question = h.choosePrompts[questionsBefore];
        const values = question && question.choices ? question.choices.map(c => c.value) : [];
        const classic = !!question && question.message === I18n.t('dialog.unsaved.message', { name: expectedName }) && values.join() === 'discard,save';
        const stillNotWritten = id != null && contentOf(id).indexOf('deux') === -1;
        const pass = born && newIdsSince(before).length === 1 && notWritten && classic && stillNotWritten;
        return { pass, notes: 'ligne née=' + born + ', lignes neuves=' + newIdsSince(before).length + ', suite non écrite par un passage=' + notWritten + ', questions posées à la sortie=' + (h.choosePrompts.length - questionsBefore) + ', question habituelle=' + classic + ' (' + JSON.stringify(question && { message: question.message, choices: values }) + '), contenu final=' + (id != null ? contentOf(id) : '') };
      } finally { autosaveSwitch(true); }
    },
  });

  // 3. Rien touché, rien d'écrit -----------------------------------------------------------------------------------------------------------------------------------------------------------
  cases.push({
    id: 'first_gesture_a_document_nobody_touched_leaves_no_row_and_no_question',
    description: "Un « Nouveau » que personne n'a touché (document, email, grille) ne laisse rien : après plusieurs passages de l'enregistrement automatique la table n'a aucune ligne de plus, aucun document n'est le courant, et le quitter ne pose aucune question",
    run: async (h) => {
      await prepare(h);
      const before = rowIds();
      const questionsBefore = h.choosePrompts.length;
      const kinds = [['document', 'btn-new'], ['email', 'v2-btn-new-email'], ['grille', 'v2-btn-new-grid']];
      const seen = {};
      for (const [label, buttonId] of kinds) {
        await newDocument(h, buttonId);
        await h.sleep(TICK_MS + 700);
        seen[label] = { lignesNeuves: newIdsSince(before).length, courant: Templates.getCurrentId() };
      }
      await newDocument(h, 'btn-new'); // quitter la grille jamais touchée
      const questions = h.choosePrompts.length - questionsBefore;
      const pass = kinds.every(([label]) => seen[label].lignesNeuves === 0 && seen[label].courant == null) && questions === 0 && newIdsSince(before).length === 0;
      return { pass, notes: 'par type=' + JSON.stringify(seen) + ', questions posées=' + questions + ', lignes neuves à la fin=' + newIdsSince(before).length };
    },
  });

  cases.push({
    id: 'first_gesture_typing_in_a_new_email_makes_a_row_of_the_email_type',
    description: "Le premier caractère tapé dans un email neuf en fait une ligne de type email (le genre du document est écrit avec elle), sous « Sans titre »",
    run: async (h) => {
      await prepare(h);
      await newDocument(h, 'v2-btn-new-email');
      const before = rowIds();
      await h.focusAtEnd();
      await h.typeText('Bonjour');
      const born = await waitUntil(h, () => newIdsSince(before).length >= 1, 3000, 20);
      const ids = newIdsSince(before);
      const id = ids[0];
      const pass = born && ids.length === 1 && typeOf(id) === 'email' && contentOf(id).indexOf('Bonjour') !== -1 && nameOf(id).indexOf(untitled()) === 0;
      return { pass, notes: 'lignes neuves=' + JSON.stringify(ids) + ', type=' + (id != null ? typeOf(id) : '') + ', nom=' + (id != null ? nameOf(id) : '') + ', contenu=' + (id != null ? contentOf(id) : '') };
    },
  });

  // 4. « Importer » : sa ligne s'écrit à l'ouverture ---------------------------------------------------------------------------------------------------------------------------------------
  // Un fichier déposé sur la page, comme la personne le ferait (js/drop-import.js) : un document vierge à l'écran, le dépôt en fait un nouveau document au nom du fichier (js/main-import.js : saveImportedDocument).
  function dropMarkdown(name, text) {
    const transfer = new DataTransfer();
    transfer.items.add(new File([text], name, { type: 'text/markdown' }));
    document.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }));
  }

  cases.push({
    id: 'first_gesture_an_imported_file_is_written_at_opening_under_its_own_name',
    description: "Un fichier importé comme nouveau document (déposé sur la page) est écrit dès l'ouverture, sous le nom du fichier sans son extension, avec son texte : la ligne existe en moins de 3 secondes, devient le document courant, sans que personne n'ait tapé ni cliqué sur Enregistrer",
    run: async (h) => {
      await prepare(h);
      await newDocument(h);
      const before = rowIds();
      const expectedName = Templates.uniqueName('note premier geste');
      dropMarkdown('note premier geste.md', '# Titre importé\n\nBonjour le monde');
      const born = await waitUntil(h, () => newIdsSince(before).length >= 1, 3000, 20);
      const ids = newIdsSince(before);
      const id = ids[0];
      await h.sleep(600);
      const pass = born && ids.length === 1 && nameOf(id) === expectedName && contentOf(id).indexOf('Bonjour le monde') !== -1 && Templates.getCurrentId() === id && nameInput().value === expectedName && !statusNow().error;
      return { pass, notes: 'ligne née=' + born + ', lignes neuves=' + JSON.stringify(ids) + ', nom=' + (id != null ? nameOf(id) : '') + ' (attendu ' + expectedName + '), contenu=' + (id != null ? contentOf(id).slice(0, 80) : '') + ', document courant=' + Templates.getCurrentId() + ', coin d\'état=' + JSON.stringify(statusNow()) };
    },
  });

  cases.push({
    id: 'first_gesture_an_imported_file_that_grist_refuses_is_told_retried_and_written_once_grist_allows',
    description: "Un fichier importé que Grist refuse d'écrire : le coin d'état dit « Non enregistré » (en rouge, avec la phrase du refus), le document reste à l'écran sous le nom du fichier, l'écriture est réessayée toute seule ; dès que Grist laisse écrire, la ligne naît avec le texte et la phrase s'efface - sans que personne n'ait rien à refaire",
    run: async (h) => {
      await prepare(h);
      await newDocument(h);
      const before = rowIds();
      const failing = failModelWrites(refusal);
      try {
        dropMarkdown('note refusée premier geste.md', '# Refusé\n\nTexte à garder');
        await h.sleep(900);
        const told = { calls: failing.calls, status: statusNow(), rows: newIdsSince(before).length, name: nameInput().value, text: Editor.getHTML().indexOf('Texte à garder') !== -1 };
        await h.sleep(1500); // le premier réessai part 1 s après le refus
        const retried = failing.calls;
        failing.restore();
        const born = await waitUntil(h, () => newIdsSince(before).length >= 1, 6000, 50);
        await h.sleep(500);
        const ids = newIdsSince(before);
        const id = ids[0];
        const wanted = I18n.t('status.saveRefused');
        const pass = told.calls >= 1 && told.status.error && told.status.text === wanted && told.rows === 0 && told.name === 'note refusée premier geste' && told.text
          && retried >= 2 && born && ids.length === 1 && contentOf(id).indexOf('Texte à garder') !== -1 && nameOf(id) === 'note refusée premier geste' && !statusNow().error && Templates.getCurrentId() === id;
        return { pass, notes: 'au refus=' + JSON.stringify(told) + ', appels refusés après 2,4 s=' + retried + ', ligne née après le retour de Grist=' + born + ', lignes neuves=' + JSON.stringify(ids) + ', coin d\'état à la fin=' + JSON.stringify(statusNow()) };
      } finally { await finish(h, failing); }
    },
  });

  // 5. « Depuis un modèle » (la galerie de l'app, et celle de GFS) : sa ligne s'écrit à l'ouverture ----------------------------------------------------------------------------------------------
  async function openGalleryPreview(h) {
    document.getElementById('v2-btn-new-from-template').click();
    if (!await waitUntil(h, () => !!document.querySelector('#tpl-gallery-grid .tpl-gallery-card'), 8000, 50)) return null;
    const card = document.querySelector('#tpl-gallery-grid .tpl-gallery-card');
    card.click();
    const shown = await waitUntil(h, () => {
      const preview = document.getElementById('template-preview-modal');
      return !!preview && preview.style.display !== 'none' && (document.getElementById('tpl-preview-tiptap').innerHTML.length > 20 || !document.getElementById('tpl-preview-captures').hidden);
    }, 8000, 50);
    return shown ? document.getElementById('tpl-preview-name').textContent.trim() : null;
  }
  function closeGallery() {
    ['template-preview-modal', 'template-gallery-modal'].forEach(id => { const modal = document.getElementById(id); if (modal) modal.style.display = 'none'; });
  }

  cases.push({
    id: 'first_gesture_a_template_made_from_the_gallery_that_grist_refuses_is_told_and_written_once_grist_allows',
    description: "« Utiliser ce modèle » de la galerie quand Grist refuse d'écrire : le coin d'état dit « Non enregistré » (jamais « Document enregistré » par-dessus), le document reste à l'écran sous le nom de la galerie, l'écriture se réessaie ; dès que Grist laisse écrire la ligne naît, sous ce nom, et la phrase s'efface",
    run: async (h) => {
      await prepare(h);
      await newDocument(h);
      const failing = failModelWrites(refusal);
      try {
        const entryName = await openGalleryPreview(h);
        if (!entryName) return { pass: false, notes: "l'aperçu de la galerie ne s'ouvre pas, rien à vérifier" };
        const before = rowIds();
        const expectedName = Templates.uniqueName(entryName);
        document.getElementById('tpl-preview-use-empty').click();
        await waitUntil(h, () => failing.calls >= 1, 6000, 40);
        await h.sleep(500);
        const told = { calls: failing.calls, status: statusNow(), rows: newIdsSince(before).length, name: nameInput().value };
        failing.restore();
        const born = await waitUntil(h, () => newIdsSince(before).length >= 1, 6000, 50);
        await h.sleep(500);
        const ids = newIdsSince(before);
        const id = ids[0];
        const pass = told.calls >= 1 && told.status.error && told.status.text === I18n.t('status.saveRefused') && told.rows === 0 && told.name === expectedName
          && born && ids.length === 1 && nameOf(id) === expectedName && Templates.getCurrentId() === id && !statusNow().error;
        return { pass, notes: 'au refus=' + JSON.stringify(told) + ', nom attendu=' + expectedName + ', ligne née après le retour de Grist=' + born + ', lignes neuves=' + JSON.stringify(ids.map(nameOf)) + ', coin d\'état à la fin=' + JSON.stringify(statusNow()) };
      } finally { closeGallery(); await finish(h, failing); }
    },
  });

  cases.push({
    id: 'first_gesture_a_template_opened_from_gfs_is_written_at_opening_under_the_gallery_name',
    description: "« Nouveau > Depuis un modèle » de GFS : le modèle de départ est écrit dès l'ouverture, sous le nom de la galerie (numéroté s'il est pris), avec son texte ; la ligne existe quand GFS reçoit la réponse, devient le document courant",
    run: async (h) => {
      await prepare(h);
      await newDocument(h);
      const manifest = await TemplateGallery.loadManifest();
      const entry = manifest[0];
      if (!entry) return { pass: false, notes: 'aucun modèle dans le catalogue' };
      const before = rowIds();
      const expectedName = Templates.uniqueName(entry.name);
      const dialogs = h.stubDialogs({ confirm: true }); // l'accord de la galerie avant de créer les tables du modèle
      let opened;
      try { opened = await TemplateGalleryModal.openFromGfs(entry.id); } finally { dialogs.restore(); }
      const ids = newIdsSince(before);
      const id = ids[0];
      const pass = opened === true && ids.length === 1 && nameOf(id) === expectedName && Templates.getCurrentId() === id && contentOf(id).length > 20 && nameInput().value === expectedName;
      return { pass, notes: 'réponse à GFS=' + opened + ', lignes neuves=' + JSON.stringify(ids.map(nameOf)) + ' (nom de la galerie ' + expectedName + '), contenu=' + (id != null ? contentOf(id).slice(0, 60) : '') + ', document courant=' + Templates.getCurrentId() };
    },
  });

  // 6. Une écriture refusée se dit, se réessaie, et la sortie le sait -----------------------------------------------------------------------------------------------------------------------------
  cases.push({
    id: 'first_gesture_a_refused_first_write_is_told_in_the_corner_and_retried_one_three_eight_seconds_then_waits_for_typing',
    description: "Le premier caractère tapé quand Grist refuse d'écrire : le coin d'état dit « Non enregistré » (en rouge, avec la phrase du refus) tant que c'est vrai, l'écriture est réessayée 1 s, 3 s puis 8 s après (quatre appels en tout), puis l'app n'insiste plus d'elle-même ; une frappe de plus relance les essais ; dès que Grist laisse écrire, la ligne naît avec tout le texte et la phrase s'efface",
    run: async (h) => {
      await prepare(h);
      await newDocument(h);
      const before = rowIds();
      const failing = failModelWrites(refusal);
      const wanted = I18n.t('status.saveRefused');
      try {
        await h.focusAtEnd();
        await h.typeText('Mon texte');
        await h.sleep(600);
        const first = { calls: failing.calls, status: statusNow(), rows: newIdsSince(before).length };
        const base = first.calls; // le premier essai fait aussi la vérification de la colonne Proposals de la table (un appel de plus, une seule fois) : les réessais, eux, ne font qu'écrire la ligne
        await h.sleep(1600); // 1 s après le refus : le premier réessai
        const afterOne = failing.calls;
        await h.sleep(3400); // 3 s de plus : le deuxième
        const afterTwo = failing.calls;
        await h.sleep(8400); // 8 s de plus : le troisième, le dernier
        const afterThree = { calls: failing.calls, status: statusNow() };
        await h.sleep(3000); // l'app n'insiste plus
        const idle = failing.calls;
        await h.typeText(' encore'); // une frappe de plus relance les essais
        await h.sleep(1700);
        const afterTyping = failing.calls;
        failing.restore();
        const born = await waitUntil(h, () => newIdsSince(before).length >= 1, 6000, 50);
        await h.sleep(500);
        const ids = newIdsSince(before);
        const id = ids[0];
        const pass = base >= 1 && first.status.error && first.status.text === wanted && first.rows === 0
          && afterOne === base + 1 && afterTwo === base + 2 && afterThree.calls === base + 3 && afterThree.status.error && afterThree.status.text === wanted && idle === base + 3
          && afterTyping === base + 4 && born && ids.length === 1 && contentOf(id).indexOf('Mon texte encore') !== -1 && !statusNow().error;
        return { pass, notes: 'au premier refus=' + JSON.stringify(first) + ', appels après 2,2 s=' + afterOne + ', après 5,6 s=' + afterTwo + ', après 14 s=' + JSON.stringify(afterThree) + ', après 17 s=' + idle + ', après une frappe de plus=' + afterTyping + ', ligne née=' + born + ', contenu=' + (id != null ? contentOf(id) : '') + ', coin d\'état à la fin=' + JSON.stringify(statusNow()) };
      } finally { await finish(h, failing); }
    },
  });

  // La sortie : quitter un document dont rien n'est écrit pose la question « Quitter sans enregistrer / Réessayer ». `answers` : les réponses données dans l'ordre, la dernière se répète.
  async function leaveWithFailure(h, failing, answers, mend) {
    const before = rowIds();
    const expectedName = Templates.uniqueName(untitled()); // le nom provisoire que prendra le document : le premier libre
    await h.focusAtEnd();
    await h.typeText('Mon texte à garder');
    await h.sleep(500);
    const seen = [];
    const stub = h.stubDialogs({ choose: (options) => { seen.push(options); if (mend && seen.length >= mend) failing.restore(); return answers[Math.min(seen.length - 1, answers.length - 1)]; } });
    try {
      await h.clickButton('btn-new');
      await h.sleep(1500);
    } finally { stub.restore(); }
    return { before, seen, expectedName };
  }

  cases.push({
    id: 'first_gesture_leaving_a_document_grist_refused_asks_to_try_again_and_writes_it_when_the_person_does',
    description: "Quitter (« + ») un document dont Grist a refusé l'écriture : la question dit que le texte n'est pas enregistré (la phrase du refus) et ne propose que « Quitter sans enregistrer » et « Réessayer » ; « Réessayer », une fois Grist d'accord, écrit la ligne avec le texte AVANT de partir - le nouveau document vierge est à l'écran, le texte est dans la table",
    run: async (h) => {
      await prepare(h);
      await newDocument(h);
      const failing = failModelWrites(refusal);
      try {
        const { before, seen, expectedName } = await leaveWithFailure(h, failing, ['retry'], 1);
        const question = seen[0];
        const values = question && question.choices ? question.choices.map(c => c.value) : [];
        const ids = newIdsSince(before);
        const id = ids[0];
        const pass = seen.length === 1 && question.message === I18n.t('dialog.unsaved.failed.refused', { name: expectedName }) && values.join() === 'leave,retry'
          && ids.length === 1 && contentOf(id).indexOf('Mon texte à garder') !== -1 && Templates.getCurrentId() == null && editorBlank();
        return { pass, notes: 'questions=' + seen.length + ', message=' + (question && question.message) + ', choix=' + values.join() + ', lignes neuves=' + JSON.stringify(ids.map(contentOf)) + ', document courant=' + Templates.getCurrentId() + ', écran vierge=' + editorBlank() };
      } finally { await finish(h, failing); }
    },
  });

  cases.push({
    id: 'first_gesture_leaving_without_saving_a_document_grist_refused_is_a_choice_the_person_knows_about',
    description: "« Quitter sans enregistrer » à la question posée après un refus de Grist : le document vierge est à l'écran et le texte refusé n'est écrit nulle part - la personne a répondu en sachant qu'il n'était pas enregistré ; « Annuler » (Échap) la laisse devant son texte, toujours dit « Non enregistré »",
    run: async (h) => {
      await prepare(h);
      await newDocument(h);
      const failing = failModelWrites(refusal);
      try {
        const left = await leaveWithFailure(h, failing, ['leave'], 0);
        const rowsAfterLeaving = newIdsSince(left.before).length;
        const leftBlank = Templates.getCurrentId() == null && editorBlank();
        await h.focusAtEnd();
        await h.typeText('Autre texte');
        await h.sleep(500);
        const stayed = await leaveWithFailure(h, failing, [null], 0); // « Annuler »
        const stillThere = Editor.getHTML().indexOf('Autre texte') !== -1;
        const stillTold = statusNow();
        const pass = left.seen.length === 1 && rowsAfterLeaving === 0 && leftBlank && stayed.seen.length >= 1 && stillThere && stillTold.error && stillTold.text === I18n.t('status.saveRefused');
        return { pass, notes: 'questions au premier départ=' + left.seen.length + ', lignes écrites=' + rowsAfterLeaving + ', vierge à l\'écran=' + leftBlank + ', « Annuler » : le texte est resté=' + stillThere + ', coin d\'état=' + JSON.stringify(stillTold) };
      } finally { await finish(h, failing); }
    },
  });

  // 7. Les tables refusées ne se réessaient pas toutes seules ------------------------------------------------------------------------------------------------------------------------------
  cases.push({
    id: 'first_gesture_tables_the_person_declined_are_not_asked_again_by_themselves_and_leaving_says_so',
    description: "La personne refuse de créer les tables du widget quand le premier caractère fait naître la ligne : rien n'est réessayé toute seule (la question « Créer les tables » ne revient pas à chaque frappe ni à chaque passage), le coin d'état dit que le texte n'est pas enregistré, quitter le dit (« les tables n'ont pas été créées ») et « Réessayer » repose la question ; une fois les tables acceptées, la ligne naît",
    run: async (h) => {
      await prepare(h);
      await newDocument(h);
      const before = rowIds();
      const expectedName = Templates.uniqueName(untitled());
      const failing = failModelWrites(declined);
      try {
        await h.focusAtEnd();
        await h.typeText('Texte sans tables');
        await h.sleep(900);
        const first = { calls: failing.calls, status: statusNow() };
        await h.typeText(' et la suite');
        await h.sleep(TICK_MS * 2 + 1500); // des passages, des frappes : aucun nouvel appel
        const later = failing.calls;
        const seen = [];
        const stub = h.stubDialogs({ choose: (options) => { seen.push(options); failing.restore(); return 'retry'; } });
        try { await h.clickButton('btn-new'); await h.sleep(1500); } finally { stub.restore(); }
        const question = seen[0];
        const ids = newIdsSince(before);
        const pass = first.calls >= 1 && first.status.error && first.status.text === I18n.t('status.saveDeclined') && later === first.calls
          && seen.length === 1 && question.message === I18n.t('dialog.unsaved.failed.declined', { name: expectedName }) && question.choices.map(c => c.value).join() === 'leave,retry'
          && ids.length === 1 && contentOf(ids[0]).indexOf('et la suite') !== -1 && Templates.getCurrentId() == null && editorBlank();
        return { pass, notes: 'premier refus=' + JSON.stringify(first) + ', appels après des passages et une frappe=' + later + ', questions=' + seen.length + ', message=' + (question && question.message) + ', lignes neuves=' + JSON.stringify(ids.map(contentOf)) + ', vierge à l\'écran=' + editorBlank() };
      } finally { await finish(h, failing); }
    },
  });

  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.firstGesture = cases;
})();
