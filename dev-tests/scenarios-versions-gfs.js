// Suite "versionsGfs" - l'écran « Historique des versions… » d'une personne qui ne fait que LIRE le modèle, sous GFS (consigne 137 de GFS du 23/12, contrats 11.19 point 9 et 5.4 point 18).
// Les versions suivent le fichier en écriture seulement : Grist ne donne aucune version à qui n'a que la lecture du modèle, et une liste vide laisserait croire qu'il n'y en a pas. La fenêtre le dit donc :
// quand elle est vide et que GFS répond « lecture » pour ce modèle (l'appel `origines`, `GfsLink.fileRight`), « Seuls ceux qui modifient ce modèle voient ses versions » prend la place de « Aucune ancienne
// version » et « Nommer… » se grise avec cette phrase. Joué « hébergé » (HOSTED_GROUPS de dev-tests/run-headless.mjs : la page s'ouvre avec `?gfs=0`, dev-tests/gfs-stub.js joue GFS, dont `origines`). Le faux
// Grist ne filtre aucune ligne : « aucune version vue » est un modèle enregistré une seule fois, sans version gardée. Ce que la suite garde :
//  1) lecture : la phrase en français et en anglais, le texte d'avant absent, « Version actuelle » seule, « Nommer… » grisé avec la phrase pour info-bulle, « Restaurer » grisé ; UN appel `origines`, sans argument ;
//  2) écriture et administration : le texte d'avant, « Nommer… » actif avec son info-bulle d'avant ;
//  3) pas de partage chez GFS, GFS qui ne peut pas le dire, un GFS d'avant l'appel, un fichier absent de la liste, un droit que le contrat ne connaît pas : le texte d'avant, rien de grisé ;
//  4) un GFS qui ne répond pas : rien n'est dit pendant l'attente (ni le texte d'avant, qui serait faux pour une lectrice), puis le texte d'avant au bout des 4 secondes de l'app ;
//  5) des versions visibles (le partage n'est pas encore complété : la table est encore ouverte à tous) : la liste les montre, aucune phrase, et GFS n'est pas interrogé pour rien ;
//  6) l'app seule (`GfsLink.hosted` faux) : aucun appel, le texte d'avant ;
//  7) la fenêtre rouverte pour un autre droit reprend le texte et l'info-bulle d'avant (rien ne reste de la fois précédente).
(function () {
  const cases = [];
  const MODELS = 'Publipostage_Modeles';
  const VERSIONS = 'Publipostage_Versions';
  const stub = () => window.__gristStub;
  const gfs = () => window.__gfsStub;
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const SENTENCE_FR = 'Seuls ceux qui modifient ce modèle voient ses versions.';
  const SENTENCE_EN = 'Only people who can edit this template see its versions.';
  const USUAL_FR = 'Aucune ancienne version pour l’instant';
  const USUAL_EN = 'No earlier version yet';
  const NAME_HINT_FR = 'Donne un nom à la version choisie';

  async function waitFor(test, ms) {
    const until = Date.now() + (ms || 4000);
    while (Date.now() < until) {
      if (test()) return true;
      await sleep(40);
    }
    return !!test();
  }

  // --- La fenêtre ---------------------------------------------------------------------------------------------------------------------------------------------------
  const overlay = () => document.getElementById('pp-versions-modal');
  const isOpen = () => !!overlay() && overlay().style.display !== 'none';
  const rows = () => Array.from(document.querySelectorAll('#pp-versions-modal .pp-versions-row'));
  const emptyNode = () => document.querySelector('#pp-versions-modal .pp-versions-empty');
  const emptyText = () => { const node = emptyNode(); return node && !node.hidden ? node.textContent : ''; };
  const nameButton = () => document.querySelector('#pp-versions-modal .pp-versions-name');
  const statusLine = () => { const node = document.querySelector('#pp-versions-modal .pp-versions-status'); return node && !node.hidden ? node.textContent : ''; };
  const restoreButton = () => document.querySelector('#pp-versions-modal .pp-modal-actions .var-modal-primary');
  const closeButton = () => document.querySelector('#pp-versions-modal .pp-modal-actions button:not(.var-modal-primary):not([class*="pp-versions-"])');

  async function openHistory() {
    document.getElementById('v2-btn-history').click();
    await waitFor(() => isOpen(), 4000);
    await waitFor(() => rows().length > 0, 4000);
  }
  async function closeHistory() {
    if (isOpen() && closeButton()) closeButton().click();
    await waitFor(() => !isOpen(), 2000);
  }

  // --- Le document de test ------------------------------------------------------------------------------------------------------------------------------------------
  function resetVersions() {
    VersionsStore.reset();
    if (stub().state.tables.indexOf(VERSIONS) !== -1) stub().dropTable(VERSIONS);
  }
  async function identify() {
    stub().setUserEmail('moi@exemple.fr');
    stub().setUserName('Moi Même');
    await GristAPI.getCurrentUserEmail();
    await GristAPI.getCurrentUserName();
  }
  async function freshDocument(h) {
    Templates.setCurrentId(null);
    await h.resetEditor();
    await h.clickButton('btn-new');
  }
  // Un modèle réellement enregistré par le vrai bouton Enregistrer : le modèle courant de la page, sans version gardée (c'est son premier enregistrement).
  async function savedModel(h, nom, html) {
    await identify();
    await freshDocument(h);
    await h.sleep(250);
    Editor.setHTML(html);
    document.getElementById('template-name').value = nom;
    await h.clickButton('btn-save');
    await h.sleep(500);
    return Templates.getCurrentId();
  }
  const stateOf = html => ({ v: 1, typeModele: 'document', contenu: html, nomFichierPDF: '', headerFooter: null, margins: null });
  async function addVersion(id, html) {
    const token = await Templates.ensureToken(id);
    await GristAPI.ensureTable(VersionsStore.TABLE_NAME, VersionsStore.TABLE_COLUMNS);
    const data = await VersionsStore.pack(VersionsStore.stable(stateOf(html)));
    await grist.docApi.applyUserActions([['AddRecord', VERSIONS, null, { Jeton: token, Date: Math.floor((Date.now() - 30 * 60000) / 1000), Auteur: '', Nom: '', Genre: '', Donnees: data }]]);
  }

  // Ce que GFS dit pour ce modèle : la réponse de l'appel `origines`, ou null (un GFS d'avant l'appel).
  function sayFor(id, droit, extra) {
    return { partage: true, fichiers: [{ id: String(id), type: 'document', origine: 'partage', droit }].concat(extra || []) };
  }
  function gfsSays(answer, more) {
    gfs().origines = answer === null ? null : Object.assign({ reponse: answer }, more || {});
    gfs().origineAppels = [];
  }
  function gfsRefuses(error) {
    gfs().origines = { erreur: error };
    gfs().origineAppels = [];
  }
  async function finish(problems) {
    await closeHistory();
    gfs().origines = null;
    gfs().origineAppels = [];
    I18n.setLang('fr');
    return { pass: problems.length === 0, notes: JSON.stringify(problems) };
  }
  // Rouvre la fenêtre et attend que le texte ait fini de se dire (il attend la réponse de GFS) : `until` dit quand c'est fait.
  async function openAndWait(until, ms) {
    await openHistory();
    await waitFor(until || (() => emptyText() !== ''), ms || 3000);
    await sleep(80);
  }

  // --- 1) lecture ---------------------------------------------------------------------------------------------------------------------------------------------------
  cases.push({
    id: 'versionsgfs_reader_is_told_why_the_list_is_empty',
    description: 'GFS dit « lecture » pour ce modèle et la liste est vide : la phrase qui dit pourquoi remplace « Aucune ancienne version » (français et anglais), « Nommer… » est grisé avec elle pour info-bulle, un seul appel `origines` part, sans argument',
    async run(h) {
      const problems = [];
      resetVersions();
      I18n.setLang('fr');
      const id = await savedModel(h, 'Contrat lu', '<p>Texte</p>');
      gfsSays(sayFor(id, 'lecture'));
      await openAndWait(() => emptyText().startsWith('Seuls'));
      if (!emptyText().startsWith(SENTENCE_FR)) problems.push('phrase : ' + emptyText());
      if (!/demandez le droit de modifier ce modèle/.test(emptyText())) problems.push('la seconde phrase dit quoi faire : ' + emptyText());
      if (emptyText().indexOf(USUAL_FR) !== -1) problems.push('le texte d’avant ne doit plus s’afficher : ' + emptyText());
      if (rows().length !== 1) problems.push('lignes : ' + rows().length);
      const name = nameButton();
      if (!name || !name.disabled) problems.push('« Nommer… » devrait être grisé');
      if (!name || name.title !== SENTENCE_FR) problems.push('info-bulle de « Nommer… » : ' + (name && name.title));
      if (!restoreButton().disabled) problems.push('« Restaurer » devrait être grisé');
      if (gfs().origineAppels.length !== 1 || gfs().origineAppels[0].args !== undefined) problems.push('appels `origines` : ' + JSON.stringify(gfs().origineAppels));
      await closeHistory();
      // En anglais.
      I18n.setLang('en');
      await openAndWait(() => emptyText().startsWith('Only'));
      if (!emptyText().startsWith(SENTENCE_EN)) problems.push('phrase anglaise : ' + emptyText());
      if (!/ask the person who shares it/.test(emptyText())) problems.push('seconde phrase anglaise : ' + emptyText());
      if (!nameButton().disabled || nameButton().title !== SENTENCE_EN) problems.push('« Name… » anglais : ' + nameButton().disabled + ' ' + nameButton().title);
      return finish(problems);
    },
  });

  // --- 2) écriture et administration ----------------------------------------------------------------------------------------------------------------------------------
  cases.push({
    id: 'versionsgfs_writer_and_admin_keep_the_usual_empty_text',
    description: 'GFS dit « ecriture » ou « admin » : le texte d’avant (« Aucune ancienne version pour l’instant »), « Nommer… » actif avec son info-bulle d’avant, aucune phrase de lectrice',
    async run(h) {
      const problems = [];
      resetVersions();
      I18n.setLang('fr');
      const id = await savedModel(h, 'Contrat écrit', '<p>Texte</p>');
      for (const droit of ['ecriture', 'admin']) {
        gfsSays(sayFor(id, droit));
        await openAndWait(() => emptyText() !== '');
        if (!emptyText().startsWith(USUAL_FR)) problems.push(droit + ' : texte ' + emptyText());
        if (emptyText().indexOf('Seuls') !== -1) problems.push(droit + ' : la phrase de lectrice ne doit pas s’afficher : ' + emptyText());
        if (nameButton().disabled) problems.push(droit + ' : « Nommer… » devrait être actif');
        if (nameButton().title.indexOf(NAME_HINT_FR) !== 0) problems.push(droit + ' : info-bulle ' + nameButton().title);
        if (gfs().origineAppels.length !== 1) problems.push(droit + ' : appels ' + gfs().origineAppels.length);
        await closeHistory();
      }
      return finish(problems);
    },
  });

  // --- 3) tout ce que GFS ne dit pas ------------------------------------------------------------------------------------------------------------------------------------
  cases.push({
    id: 'versionsgfs_anything_gfs_does_not_say_keeps_the_usual_text',
    description: 'Pas de partage, GFS qui ne peut pas le dire, un GFS d’avant l’appel, un refus, le modèle absent de la liste, un droit inconnu du contrat, une réponse illisible : le texte d’avant, rien de grisé, jamais une erreur à l’écran',
    async run(h) {
      const problems = [];
      resetVersions();
      I18n.setLang('fr');
      const id = await savedModel(h, 'Contrat muet', '<p>Texte</p>');
      const other = { id: String(id) + '9', type: 'document', origine: 'partage', droit: 'lecture' };
      const variants = [
        ['pas de partage (Grist décide seul)', { partage: false, fichiers: [] }],
        ['pas de partage mais « lecture » dite', { partage: false, fichiers: [{ id: String(id), type: 'document', origine: 'moi', droit: 'lecture' }] }],
        ['GFS ne peut pas le dire', { partage: false, fichiers: null, raison: 'acces' }],
        ['un GFS d’avant l’appel (GFS_INCONNU)', null],
        ['un refus', { __erreur: { code: 'GFS_ACCES', message: 'accès complet requis' } }],
        ['un autre modèle seulement', { partage: true, fichiers: [other] }],
        ['un droit que le contrat ne connaît pas', sayFor(id, 'proprietaire')],
        ['une réponse illisible', 'texte'],
        ['aucune liste', { partage: true }],
      ];
      for (const [label, answer] of variants) {
        if (answer && answer.__erreur) gfsRefuses(answer.__erreur);
        else gfsSays(answer);
        await openAndWait(() => emptyText() !== '');
        if (!emptyText().startsWith(USUAL_FR)) problems.push(label + ' : texte ' + emptyText());
        if (nameButton().disabled) problems.push(label + ' : « Nommer… » devrait être actif');
        if (statusLine().length) problems.push(label + ' : message d’erreur affiché : ' + statusLine());
        await closeHistory();
      }
      return finish(problems);
    },
  });

  // --- 4) un GFS qui ne répond pas ---------------------------------------------------------------------------------------------------------------------------------------
  cases.push({
    id: 'versionsgfs_a_silent_gfs_says_nothing_then_the_usual_text',
    description: 'GFS ne répond pas : pendant l’attente la fenêtre ne dit rien (le texte d’avant serait faux pour une lectrice), puis, au bout des 4 secondes de l’app, le texte d’avant ; la fenêtre reste utilisable',
    async run(h) {
      const problems = [];
      resetVersions();
      I18n.setLang('fr');
      const id = await savedModel(h, 'Contrat sans réponse', '<p>Texte</p>');
      gfsSays(sayFor(id, 'lecture'), { silence: true });
      await openHistory();
      await sleep(1200);
      if (emptyText() !== '') problems.push('après 1,2 s : la fenêtre dit déjà ' + emptyText());
      if (nameButton().disabled !== false) problems.push('« Nommer… » devrait rester actif pendant l’attente');
      const told = await waitFor(() => emptyText() !== '', 4500);
      if (!told || !emptyText().startsWith(USUAL_FR)) problems.push('au bout du délai : ' + emptyText());
      if (gfs().origineAppels.length !== 1) problems.push('appels : ' + gfs().origineAppels.length);
      return finish(problems);
    },
  });

  // --- 5) des versions visibles ---------------------------------------------------------------------------------------------------------------------------------------
  cases.push({
    id: 'versionsgfs_visible_versions_are_listed_and_gfs_is_not_asked',
    description: 'Une liste qui a des versions (le partage n’est pas encore complété) : elles se montrent, aucune phrase de lectrice, GFS n’est pas interrogé pour rien, « Nommer… » reste actif',
    async run(h) {
      const problems = [];
      resetVersions();
      I18n.setLang('fr');
      const id = await savedModel(h, 'Contrat ouvert', '<p>Texte</p>');
      await addVersion(id, '<p>Avant</p>');
      gfsSays(sayFor(id, 'lecture'));
      await openHistory();
      await waitFor(() => rows().length === 2, 3000);
      await sleep(300);
      if (rows().length !== 2) problems.push('lignes : ' + rows().length);
      if (emptyText() !== '') problems.push('aucun texte « vide » avec des versions : ' + emptyText());
      if (gfs().origineAppels.length !== 0) problems.push('GFS interrogé pour rien : ' + gfs().origineAppels.length + ' appel(s)');
      if (nameButton().disabled) problems.push('« Nommer… » devrait être actif');
      return finish(problems);
    },
  });

  // --- 6) l'app seule -------------------------------------------------------------------------------------------------------------------------------------------------------
  cases.push({
    id: 'versionsgfs_alone_nothing_is_asked',
    description: 'L’app seule (`GfsLink.hosted` faux) : aucun appel `origines`, le texte d’avant, « Nommer… » actif',
    async run(h) {
      const problems = [];
      resetVersions();
      I18n.setLang('fr');
      const id = await savedModel(h, 'Contrat seul', '<p>Texte</p>');
      gfsSays(sayFor(id, 'lecture'));
      const real = GfsLink.hosted;
      GfsLink.hosted = false;
      try {
        await openAndWait(() => emptyText() !== '');
        if (!emptyText().startsWith(USUAL_FR)) problems.push('texte : ' + emptyText());
        if (gfs().origineAppels.length !== 0) problems.push('appels : ' + gfs().origineAppels.length);
        if (nameButton().disabled) problems.push('« Nommer… » devrait être actif');
      } finally { GfsLink.hosted = real; }
      return finish(problems);
    },
  });

  // --- 7) rouverte ----------------------------------------------------------------------------------------------------------------------------------------------------------
  cases.push({
    id: 'versionsgfs_reopened_for_another_right_forgets_the_last_one',
    description: 'La fenêtre rouverte : lecture puis écriture reprend le texte et l’info-bulle d’avant ; écriture puis lecture dit la phrase ; une seule fenêtre dans la page',
    async run(h) {
      const problems = [];
      resetVersions();
      I18n.setLang('fr');
      const id = await savedModel(h, 'Contrat rouvert', '<p>Texte</p>');
      gfsSays(sayFor(id, 'lecture'));
      await openAndWait(() => emptyText().startsWith('Seuls'));
      if (!nameButton().disabled) problems.push('lecture : « Nommer… » devrait être grisé');
      await closeHistory();
      gfsSays(sayFor(id, 'ecriture'));
      await openAndWait(() => emptyText().startsWith('Aucune'));
      if (!emptyText().startsWith(USUAL_FR)) problems.push('écriture après lecture : ' + emptyText());
      if (nameButton().disabled || nameButton().title.indexOf(NAME_HINT_FR) !== 0) problems.push('écriture après lecture : « Nommer… » ' + nameButton().disabled + ' ' + nameButton().title);
      await closeHistory();
      gfsSays(sayFor(id, 'lecture'));
      await openAndWait(() => emptyText().startsWith('Seuls'));
      if (!emptyText().startsWith(SENTENCE_FR) || !nameButton().disabled) problems.push('lecture de nouveau : ' + emptyText() + ' / ' + nameButton().disabled);
      if (document.querySelectorAll('#pp-versions-modal').length !== 1) problems.push('fenêtres : ' + document.querySelectorAll('#pp-versions-modal').length);
      return finish(problems);
    },
  });

  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.versionsGfs = cases;
})();
