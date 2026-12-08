// Commentaires : sélectionner du texte et l'entourer d'un fil de discussion (façon Google Docs), le résoudre, le supprimer, y répondre. Un
// commentaire s'ajoute par-dessus le texte sans jamais le modifier (une simple marque ProseMirror, comme le gras), là où le suivi des modifications
// doit intercepter chaque frappe de l'éditeur : poser, résoudre ou retirer la marque d'un fil passe donc hors suivi (TrackChanges.skipTracking), sinon le passage commenté ressortirait en texte supprimé puis réinséré.
//
// L'ancrage (quelle portée de texte est commentée, son état résolu ou actif) vit dans le document lui-même, par la marque `commentMark`
// (js/editor-nodes.js:createCommentMark) : ProseMirror la déplace, l'étend et la découpe au fil des modifications, sans code de suivi. Le contenu du
// fil (qui a écrit quoi, quand) vit dans une table Grist compagnon (Publipostage_Comments, comme Publipostage_TableLinks), partagée entre toutes
// les personnes du document, contrairement à un stockage local.
//
// Les fils d'un PDF lu dans la Lecture (consigne GFS 045) vivent dans la même table : un PDF n'a pas de document où poser une marque, l'ancre du passage (page, positions dans le texte de la page, citation) et l'état « résolu » sont donc
// des colonnes, sur la ligne du premier message du fil, et la clé du PDF (`lecture.id`, que GFS donne) remplace le `ModeleId`. Leur code est dans l'extension (extensions/lecture-pdf/pdf-comments.js) ; ce fichier lui prête le cadre et les
// morceaux de la fenêtre d'un fil (`kit`), pour qu'elle soit la même, et lui passe le geste « Commenter » quand un PDF est à l'écran.
//
// Taguer une personne (consigne 113 de GFS) : taper « @ » en début de mot dans la zone d'un fil fait choisir une personne de l'annuaire du document, et le texte du message garde `@[Nom](adresse)` (js/person-tag.js, qui écrit le tag, le
// lit et le montre en pastille) : GFS lit ce texte tel quel dans la table pour prévenir la personne. La fenêtre d'un fil montre le tag en pastille ; sa zone de saisie, `popupReplyArea`, est celle que le module écoute.
const Comments = (function () {
  const element = Dom.el;

  const TABLE_NAME = 'Publipostage_Comments';
  // Les colonnes d'un fil de modèle : celles que la table a toujours eues, et seules créées avec elle par un commentaire de modèle.
  const MODEL_COLUMNS = [
    { id: 'TemplateId', type: 'Int' },
    { id: 'CommentId', type: 'Text' },
    { id: 'Author', type: 'Text' },
    { id: 'Text', type: 'Text' },
    { id: 'CreatedAt', type: 'DateTime' },
  ];
  // Celles de plus d'un fil de PDF : la clé du PDF, puis - sur la ligne du PREMIER message seulement - la page, le début et la fin du passage dans le texte de la page, la citation, un peu de texte avant et après, et l'état résolu.
  const PDF_COLUMNS = [
    { id: 'PdfId', type: 'Text' },
    { id: 'Page', type: 'Int' },
    { id: 'Start', type: 'Int' },
    { id: 'End', type: 'Int' },
    { id: 'Quote', type: 'Text' },
    { id: 'Before', type: 'Text' },
    { id: 'After', type: 'Text' },
    { id: 'Resolved', type: 'Bool' },
  ];
  // Toutes : la table qu'un fil de PDF crée dans un document qui n'en a pas ; dans une table d'avant, il n'ajoute que celles qui manquent.
  const TABLE_COLUMNS = MODEL_COLUMNS.concat(PDF_COLUMNS);
  let editor = null;
  function setEditor(ed) {
    editor = ed;
    if (!ed) return;
    ed.on('transaction', ({ transaction, appendedTransactions }) => {
      // Un pas de plus dans le texte depuis la marque d'un fil neuf : cette marque n'est plus le dernier pas de l'historique (cf. `composer`).
      if (composer && (transaction.steps.length || (appendedTransactions || []).some(t => t.steps.length))) composer.clean = false;
      // Annuler ou Rétablir vient de rendre ou de retirer une marque, un état résolu ou des messages : le popup ouvert s'y met à jour.
      if (transaction.getMeta('history$')) syncPopup();
    });
  }

  let currentModeleId = null;
  // Ce qui écoute les changements des fils (le volet « Commentaires » de js/track-changes-pane.js) : un message posté, un fil supprimé, un historique défait, les fils d'un autre modèle chargés. Un fil résolu ou
  // posé, lui, change une marque du texte : ce sont les transactions de l'éditeur qui le disent.
  const changeListeners = [];
  function onChange(listener) { if (typeof listener === 'function') changeListeners.push(listener); }
  function notifyChange() {
    changeListeners.forEach((listener) => { try { listener(); } catch (e) { console.error('[Comments] un écouteur de changement a échoué', e); } });
  }
  // { [commentId]: [{id, uid, auteur, texte, creeLe}, ...] } trié par creeLe croissant. `id` : la ligne Grist, qui change quand Annuler supprime un message
  // puis Rétablir le recrée ; `uid` : l'identité du message pour l'historique, qui ne change jamais.
  let threadsByCommentId = {};

  let canComment = true;
  let readerMode = false;
  let readerHooks = { save: null, refresh: null };
  let readerRoot = null; // #reader-container, retenu par wireReader

  function setPermissions(next) {
    // Droits par personne (js/access-rights.js), posés par js/main.js:applyCommentsPermissions. `readerMode` : le mode Lecture est affiché avec les
    // commentaires autorisés, qu'il soit imposé par la lecture seule ou choisi ; ils y sont visibles et utilisables, et Commenter y agit sur le texte
    // sélectionné dans la Lecture, plus sur l'éditeur masqué. En Édition, false.
    const nextCanComment = !!(next && next.canComment);
    const nextReaderMode = !!(next && next.readerMode);
    if (nextCanComment === canComment && nextReaderMode === readerMode) return;
    closePopup();
    canComment = nextCanComment;
    readerMode = nextReaderMode;
    readerRange = null;
    notifyChange();   // le volet des commentaires grise ou rend ses boutons « Résoudre »
  }
  function isReaderMode() { return readerMode; }
  function setReaderHooks(hooks) {
    // Fournis par js/main.js : `save` enregistre le modèle après un changement de marque fait depuis le mode Lecture (l'auto-save n'écrit rien en
    // lecture seule) et renvoie true une fois enregistré, false si le modèle a changé ailleurs entre-temps ou si l'écriture échoue ; `refresh`
    // redessine le mode Lecture pour montrer la marque ajoutée, résolue ou retirée.
    readerHooks = Object.assign({ save: null, refresh: null }, hooks);
  }
  async function saveReaderAnchors() {
    // Hors mode Lecture, rien à faire ici : l'auto-save (ou Enregistrer) emporte la marque avec le reste du document, comme avant.
    if (!readerMode || !readerHooks.save) return true;
    try { return !!(await readerHooks.save()); } catch (e) { console.error('[Comments] enregistrement du modèle impossible', e); return false; }
  }
  function refreshReader() {
    if (!readerMode || !readerHooks.refresh) return Promise.resolve();
    return Promise.resolve(readerHooks.refresh()).catch(e => console.error('[Comments] rafraîchissement du mode Lecture impossible', e));
  }
  function markElement(commentId) {
    // Marque affichée d'un fil : en readerMode, celle du mode Lecture - l'éditeur y est masqué, ses marques n'ont aucune position (un popup placé
    // contre elles partait dans le coin haut gauche).
    const root = readerMode && readerRoot ? readerRoot : editor.view.dom;
    return root.querySelector('.comment-mark[data-comment-id="' + commentId + '"]');
  }

  // Faux quand la personne refuse de créer la table : l'appelant s'arrête, sans journal d'erreur (une autre panne est journalisée et la suite la rencontre).
  async function ensureTableExists() {
    try { await GristAPI.ensureTable(TABLE_NAME, MODEL_COLUMNS); }
    catch (e) {
      if (GristAPI.isTablesDeclined(e)) return false;
      console.error('[Comments] Erreur création table commentaires', e);
    }
    return true;
  }

  function carriesCommentMarks(tpl) {
    // Un modèle sans la moindre marque de commentaire - ni dans son texte, ni dans son en-tête ou son pied - n'a aucun fil à relire. `tpl` est sa
    // ligne (js/templates.js) ; sans elle on ne sait pas, et la table est lue comme avant.
    if (!tpl || tpl.chargee === false) return true;
    const hasMark = html => typeof html === 'string' && html.indexOf('data-comment-id') !== -1;
    const headerFooter = tpl.headerFooter || {};
    return hasMark(tpl.contenu) || [headerFooter.header, headerFooter.footer].some(zone => !!zone && (hasMark(zone.default) || hasMark(zone.first)));
  }

  const byDate = (a, b) => String(a.creeLe).localeCompare(String(b.creeLe));
  // L'identité d'un message pour l'historique (`uid`) : posé pendant cette séance, il garde celle qu'il a reçue, même relu dans la table après une écriture refusée (qui, quand, quoi le reconnaît) ; lu pour la première
  // fois, il prend celle de sa ligne.
  let messageCount = 0;
  const knownUids = new Map();
  const contentKey = m => [m.creeLe, m.auteur, m.texte].join('\u0001');
  function newMessageUid() { return 'n' + Date.now().toString(36) + (++messageCount); }

  async function readThreads(modeleId) {
    // Les messages de ce modèle, relus dans la table de tout le document.
    const threads = {};
    const tableData = await SchemaColumns.docApi.fetchTable(TABLE_NAME);
    for (let i = 0; i < tableData.id.length; i++) {
      if (Number(tableData.TemplateId[i]) !== Number(modeleId)) continue;
      const cid = tableData.CommentId[i];
      const message = { id: tableData.id[i], auteur: tableData.Author[i] || '', texte: tableData.Text[i] || '', creeLe: tableData.CreatedAt[i] || '' };
      message.uid = knownUids.get(contentKey(message)) || 'g' + message.id;
      (threads[cid] = threads[cid] || []).push(message);
    }
    Object.keys(threads).forEach(cid => threads[cid].sort(byDate));
    return threads;
  }

  // Les fils d'un fichier importé (Word) : leurs marques sont déjà dans le texte, leurs messages (auteur, texte, date) attendent que le modèle ait un numéro pour entrer dans la table. En attendant, le fil s'ouvre
  // au clic sur sa marque comme n'importe quel fil ; répondre demande d'abord d'enregistrer le modèle. `loadForTemplate` oublie ce qui attend (un autre modèle est affiché), `adoptStaged` l'écrit.
  let staged = [];
  function stageImported(threads) {
    staged = (Array.isArray(threads) ? threads : []).filter(thread => thread && thread.id && Array.isArray(thread.messages) && thread.messages.length);
    staged.forEach((thread) => {
      threadsByCommentId[thread.id] = thread.messages.map(m => ({ id: null, uid: newMessageUid(), auteur: m.auteur || '', texte: m.texte || '', creeLe: m.creeLe || '' }));
    });
    notifyChange();
  }
  // Vrai : les messages sont dans la table. Nul : rien n'attendait. Faux : l'écriture est refusée ou a échoué : la personne en est avertie, les fils restent ouverts au clic et attendent encore (un
  // enregistrement de plus les réessaie : `hasStaged`). Deux appels en même temps (Enregistrer deux fois de suite) partagent la même écriture.
  let adopting = null;
  function hasStaged() { return staged.length > 0; }
  function adoptStaged(modeleId) {
    if (adopting) return adopting;
    if (!staged.length || !modeleId) return Promise.resolve(null);
    adopting = writeStaged(modeleId).finally(() => { adopting = null; });
    return adopting;
  }
  function tellAdoptFailed(reason) {
    Dialogs.notice({ title: I18n.t('comments.adoptFailed.title'), message: I18n.t('comments.adoptFailed.' + reason), closeLabel: I18n.t('common.close') });
  }
  async function writeStaged(modeleId) {
    const threads = staged;
    // Le modèle a son numéro : « Commenter » marche dès maintenant, même si l'écriture des fils d'abord échoue.
    currentModeleId = modeleId;
    if (!(await ensureTableExists())) { tellAdoptFailed('declined'); return false; }
    const actions = [];
    threads.forEach(thread => thread.messages.forEach(m => actions.push(['AddRecord', TABLE_NAME, null, { TemplateId: modeleId, CommentId: thread.id, Author: m.auteur || '', Text: m.texte || '', CreatedAt: m.creeLe || '' }])));
    try {
      await SchemaColumns.docApi.applyUserActions(actions);
      if (staged === threads) staged = [];
      return true;
    } catch (e) {
      console.error('[Comments] Erreur enregistrement des fils importés', e);
      tellAdoptFailed(GristAPI.isAccessRefusal(e) ? 'refused' : 'error');
      return false;
    }
  }

  // Les fils d'un Word importé EN COULISSE (js/main-import.js `importQuietly`, consigne GFS 111) : ceux qui ont un identifiant et au moins un message.
  const threadsToWrite = threads => (Array.isArray(threads) ? threads : []).filter(thread => thread && thread.id && Array.isArray(thread.messages) && thread.messages.length);

  // La table des fils est là (créée au besoin) quand le Word importé en coulisse en porte : vrai (ou rien à écrire) ; faux quand la personne refuse de la créer (la fenêtre de GFS). L'import en coulisse l'appelle AVANT d'écrire la ligne du modèle
  // (js/main-import.js `importQuietly`) : GFS demande à la personne devant le premier lot qui crée une table, et un refus qui viendrait après la ligne laisserait un modèle écrit que GFS dit « pas importé ».
  async function prepareForNewTemplate(threads) {
    if (!threadsToWrite(threads).length) return true;
    return ensureTableExists();
  }

  // Les fils d'un Word importé EN COULISSE (js/main-import.js `importQuietly`, consigne GFS 111) : écrits tout de suite dans la table, au numéro du modèle neuf qui vient d'être enregistré. Contrairement à `adoptStaged`, rien n'attend ni ne change dans ce que le widget montre
  // (le modèle des commentaires, les fils du modèle à l'écran) et rien n'est dit : en coulisse aucune fenêtre ne s'ouvre, même pour un refus. Vrai : écrits ; faux : refusés ou en échec (le modèle, lui, est enregistré, ses marques restent dans le texte) ; null : rien à écrire.
  async function writeForNewTemplate(modeleId, threads) {
    const list = threadsToWrite(threads);
    if (!list.length || !modeleId) return null;
    try {
      if (!(await ensureTableExists())) return false;
      const actions = [];
      list.forEach(thread => thread.messages.forEach(m => actions.push(['AddRecord', TABLE_NAME, null, { TemplateId: modeleId, CommentId: thread.id, Author: m.auteur || '', Text: m.texte || '', CreatedAt: m.creeLe || '' }])));
      await SchemaColumns.docApi.applyUserActions(actions);
      return true;
    } catch (e) {
      console.warn('[Comments] fils du Word importé en coulisse non écrits', e);
      return false;
    }
  }

  async function loadForTemplate(modeleId, tpl) {
    // Appelé par js/main.js à chaque changement de modèle (chargement, nouveau, suppression), sans rafraîchissement continu : un commentaire est bien
    // moins sensible à la latence que le contenu du document, pas besoin d'un deuxième polling par-dessus l'enregistrement automatique.
    // La table des fils est celle de tout le document (60 000 cases pour 10 000 commentaires) : un modèle qui ne porte aucune marque ne la lit pas,
    // et ne la crée pas non plus - postMessage la crée au premier message.
    currentModeleId = modeleId || null;
    staged = [];
    threadsByCommentId = {};
    knownUids.clear();
    closePopup();
    notifyChange();
    if (!modeleId) return;
    if (!carriesCommentMarks(tpl)) return;
    if (!(await ensureTableExists())) return;
    try {
      const threads = await readThreads(modeleId);
      // Un autre modèle s'est affiché pendant la lecture : ses fils ne sont pas ceux de celui-ci.
      if (modeleId === currentModeleId) threadsByCommentId = threads;
    } catch (e) {
      console.error('[Comments] Erreur chargement commentaires', e);
      threadsByCommentId = {};
    }
    notifyChange();
  }

  async function postMessage(commentId, texte) {
    const trimmed = (texte || '').trim();
    if (!trimmed) return false;
    if (!currentModeleId) return false;
    if (!(await ensureTableExists())) return false;
    let auteur = '';
    try { auteur = await GristAPI.getCurrentUserEmail(); } catch (e) { /* repli anonyme silencieux, cohérent avec le reste de l'app (chip #Email) */ }
    const creeLe = new Date().toISOString();
    let newId = null;
    try {
      const result = await SchemaColumns.docApi.applyUserActions([
        ['AddRecord', TABLE_NAME, null, { TemplateId: currentModeleId, CommentId: commentId, Author: auteur, Text: trimmed, CreatedAt: creeLe }]
      ]);
      newId = (result && result.retValues) ? result.retValues[0] : null;
    } catch (e) { console.error('[Comments] Erreur enregistrement du message', e); return false; }
    // `id` (la ligne Grist réelle) est capturé ici : sans lui, deleteThreadRecords() ne retrouve pas un message posté pendant cette session (jamais
    // rechargé depuis Grist), et « Supprimer » retirerait la marque en laissant le message orphelin dans la table.
    const message = { id: newId, uid: newMessageUid(), auteur, texte: trimmed, creeLe };
    knownUids.set(contentKey(message), message.uid);
    (threadsByCommentId[commentId] = threadsByCommentId[commentId] || []).push(message);
    notifyChange();
    return true;
  }

  async function deleteThreadRecords(commentId) {
    // Un seul niveau : tous les messages d'un même fil partagent le même CommentId, triés par date (fil linéaire façon Google Docs, pas de réponses
    // imbriquées).
    const all = threadsByCommentId[commentId] || [];
    const rows = all.filter(r => r.id != null);
    delete threadsByCommentId[commentId];
    notifyChange();
    if (!rows.length) return;
    try { await SchemaColumns.docApi.applyUserActions(rows.map(r => ['RemoveRecord', TABLE_NAME, r.id])); }
    catch (e) {
      console.error('[Comments] Erreur suppression du fil', e);
      // Les lignes sont restées dans la table : le fil les garde, pour que l'historique n'en recrée pas un double (Ctrl + Z rend la marque, et ces lignes sont toujours là).
      threadsByCommentId[commentId] = all;
      notifyChange();
    }
  }

  // Annuler et Rétablir (js/history-markers.js, domaine « comments »). Les marques des fils sont dans le texte et suivent son historique ; les messages sont des lignes de la table Grist. Un geste qui les écrit - publier
  // le premier message, répondre, supprimer le fil - laisse donc un repère dans l'historique : Annuler retire les lignes que le geste a posées et remet celles qu'il a retirées, Rétablir fait l'inverse. Seuls les messages que le
  // geste a touchés sont écrits : ceux que d'autres personnes ont posés dans le même fil depuis ne bougent jamais.
  function snapshot(commentId) {
    // L'état d'un fil pour l'historique : ses messages, sans le numéro de ligne Grist (la ligne que Annuler supprime et que Rétablir recrée en change).
    return { id: commentId || null, messages: (threadsByCommentId[commentId] || []).map(m => ({ uid: m.uid, auteur: m.auteur, texte: m.texte, creeLe: m.creeLe })) };
  }

  // Les écritures dans la table se font l'une après l'autre : un Ctrl + Z suivi tout de suite d'un Ctrl + Y retrouve la ligne que le premier vient de supprimer (son numéro est connu quand son tour vient).
  let writes = Promise.resolve();
  function queueWrites(task) {
    writes = writes.then(task).catch(async e => {
      console.error('[Comments] Annuler / Rétablir : la table des fils n’a pas pu être mise à jour', e);
      // La table a gardé son état d'avant : les fils sont relus pour que le popup dise la même chose qu'elle.
      const modeleId = currentModeleId;
      try {
        const threads = await readThreads(modeleId);
        if (modeleId === currentModeleId) { threadsByCommentId = threads; syncPopup(); }
      } catch (readError) { /* la même panne : déjà journalisée */ }
      Dialogs.notice({ title: I18n.t('comments.updateFailed.title'), message: I18n.t('comments.updateFailed.message'), closeLabel: I18n.t('common.close') });
    });
    return writes;
  }
  // Rendu quand toutes les écritures d'Annuler / Rétablir sont faites (les essais l'attendent).
  function whenIdle() { return writes; }

  function restore(next, prev) {
    // Rend le fil `next.id` à l'état `next` : `prev` est celui d'où il vient, seule la différence entre les deux s'écrit.
    if (!next || !prev || !next.id || !canComment || !currentModeleId) return;
    const commentId = next.id;
    const modeleId = currentModeleId;
    const uids = state => new Set(state.messages.map(m => m.uid));
    const wanted = uids(next);
    const was = uids(prev);
    const list = threadsByCommentId[commentId] || [];
    const dropped = list.filter(m => was.has(m.uid) && !wanted.has(m.uid));
    const present = new Set(list.map(m => m.uid));
    const returned = next.messages.filter(m => !was.has(m.uid) && !present.has(m.uid)).map(m => ({ id: null, uid: m.uid, auteur: m.auteur, texte: m.texte, creeLe: m.creeLe }));
    if (!dropped.length && !returned.length) return;
    const merged = list.filter(m => dropped.indexOf(m) === -1).concat(returned).sort(byDate);
    if (merged.length) threadsByCommentId[commentId] = merged; else delete threadsByCommentId[commentId];
    queueWrites(async () => {
      // Le numéro de ligne se lit ici, pas plus haut : un message que la file vient de recréer ne l'avait pas encore.
      const rows = dropped.filter(m => m.id != null);
      if (rows.length) await SchemaColumns.docApi.applyUserActions(rows.map(m => ['RemoveRecord', TABLE_NAME, m.id]));
      if (!returned.length) return;
      if (!(await ensureTableExists())) throw new Error('la table des fils n’a pas pu être créée');
      const result = await SchemaColumns.docApi.applyUserActions(returned.map(m => ['AddRecord', TABLE_NAME, null, { TemplateId: modeleId, CommentId: commentId, Author: m.auteur, Text: m.texte, CreatedAt: m.creeLe }]));
      returned.forEach((m, i) => { m.id = result && result.retValues && result.retValues[i] != null ? result.retValues[i] : null; });
    });
    syncPopup();
    notifyChange();
  }

  // Un geste qui écrit dans la table des fils, avec son repère d'historique posé à la fin. `publishes` : le geste publie le premier message d'un fil dont la marque vient d'être posée et dont c'est le dernier pas de
  // l'historique (cf. `composer`) : son repère rejoint alors celui de la marque, et un seul Ctrl + Z retire le commentaire entier.
  async function recorded(commentId, work, publishes) {
    const gesture = HistoryMarkers.begin('comments', undefined, commentId);
    try { return await work(); }
    finally { gesture.commit({ join: !!publishes && composerIsClean(commentId) }); }
  }

  function findMarkRanges(commentId) {
    // Toutes les portées de texte marquées `commentId`, les portions adjacentes fusionnées en une plage. Plusieurs plages plutôt qu'une seule
    // supposée : reste correct si une frappe a fragmenté la marque en morceaux non adjacents. Une bulle #Variable ou un chip (nœud en ligne sans
    // texte) compte aussi : commenter la seule valeur d'une variable en mode Lecture ne marque que lui.
    const ranges = [];
    let current = null;
    editor.state.doc.descendants((node, pos) => {
      if (!node.isInline) { current = null; return; }
      const mark = node.marks.find(m => m.type.name === 'commentMark' && m.attrs.id === commentId);
      if (!mark) { current = null; return; }
      if (current && current.end === pos) current.end = pos + node.nodeSize;
      else { current = { start: pos, end: pos + node.nodeSize, mark }; ranges.push(current); }
    });
    return ranges;
  }
  function setResolved(commentId, resolved) {
    // Retire ou pose une marque par instance exacte (type et attributs, via Mark.eq()), jamais par type seul : deux fils indépendants peuvent se
    // chevaucher sur une même portion de texte (cf. `excludes: ''`), et un removeMark par type aurait aussi arraché l'autre fil.
    const ranges = findMarkRanges(commentId);
    if (!ranges.length) return;
    const tr = editor.state.tr;
    ranges.forEach(r => {
      tr.removeMark(r.start, r.end, r.mark);
      tr.addMark(r.start, r.end, r.mark.type.create(Object.assign({}, r.mark.attrs, { resolved })));
    });
    editor.view.dispatch(TrackChanges.skipTracking(tr));
  }
  function removeMarkFromDoc(commentId) {
    const ranges = findMarkRanges(commentId);
    if (!ranges.length) return false;
    const tr = editor.state.tr;
    ranges.forEach(r => tr.removeMark(r.start, r.end, r.mark));
    editor.view.dispatch(TrackChanges.skipTracking(tr));
    return true;
  }
  function restoreMarkRanges(ranges) {
    // Remet des plages relevées par findMarkRanges juste avant un removeMarkFromDoc - seules des marques ont changé entre-temps, les positions
    // tiennent.
    if (!ranges.length) return;
    const tr = editor.state.tr;
    ranges.forEach(r => tr.addMark(r.start, r.end, r.mark));
    editor.view.dispatch(TrackChanges.skipTracking(tr));
  }

  // La liste des fils du modèle ouvert, dans l'ordre du texte (js/comments-list.js) : le volet « Commentaires » la montre. Vide sans éditeur.
  function listThreads() {
    return editor ? CommentsList.collect(editor.state.doc, threadsByCommentId) : [];
  }
  // Amène au passage commenté par le fil `commentId` : le curseur à son début, le texte défilé jusque-là, puis la fenêtre du fil, ancrée sur sa marque. Vrai quand le fil a une marque dans le texte.
  function revealThread(commentId) {
    if (!editor) return false;
    const thread = listThreads().find(entry => entry.id === commentId);
    if (!thread) return false;
    const { doc } = editor.state;
    const selection = EditorCore.getTextSelectionClass().near(doc.resolve(Math.max(0, Math.min(thread.from, doc.content.size))), 1);
    editor.view.dispatch(editor.state.tr.setSelection(selection).scrollIntoView());
    EditorCore.scrollToPosition(editor.view, selection.from);
    // La fenêtre se place une fois le texte défilé : ancrée avant, elle partirait de l'ancienne place de la marque. Un fil tout neuf qui attend son premier message, ou une saisie commencée, ne se laissent
    // pas fermer par un autre fil (comme au clic en dehors, outsideMouseDown) : la fenêtre reste, le texte seul se déplace. Celle du même fil, déjà ouverte, suit le passage.
    requestAnimationFrame(() => {
      const anchor = markElement(commentId);
      if (!anchor) return;
      const shown = !!popupBox && popupBox.style.display !== 'none';
      const typing = shown ? popupBox.querySelector('.v2-comment-popup-reply') : null;
      const busy = shown && !!popupCommentId && (popupIsNewThread || !!(typing && typing.value.trim()));
      if (shown && popupCommentId === commentId) positionPopup(popupBox, anchor);
      else if (!busy) openThreadView(commentId, anchor, thread.resolved);
    });
    return true;
  }
  // Résout ou rouvre le fil (le geste du bouton de sa fenêtre : la marque change d'état, l'historique du texte le suit). `resolved` : l'état voulu.
  async function setThreadResolved(commentId, resolved) {
    const thread = listThreads().find(entry => entry.id === commentId);
    if (!thread || thread.resolved === !!resolved || !canComment) return false;
    await toggleResolved(commentId, thread.resolved);
    return true;
  }

  // ---- Commenter une modification proposée du suivi ----
  // Un commentaire sur une modification est un fil ordinaire, posé sur toute la portée de la modification (ce qu'elle ajoute ET ce qu'elle retire) : accepter un ajout ou refuser une suppression laisse
  // le texte, donc le fil ; refuser un remplacement ou l'accepter garde un des deux textes, donc le fil aussi ; seuls un ajout refusé et une suppression acceptée emportent leur texte, et le fil avec
  // lui, comme un commentaire sur un passage supprimé. Rien n'est stocké de plus : le lien entre une modification et ses fils est leur recouvrement dans le texte.
  // Les modifications du suivi (js/track-changes-list.js, par Editor.getSuggestionEntries) que la portée [from, to] touche.
  function suggestionsIn(from, to) {
    if (!editor || typeof Editor === 'undefined') return [];
    return Editor.getSuggestionEntries().filter(entry => entry.from < to && entry.to > from);
  }
  // Les fils dont le passage touche la portée [from, to] : ceux d'une modification (ou de ce que la sélection couvre).
  // `all` : les fils déjà relevés par l'appelant (listThreads), pour ne pas relire le texte à chaque ligne d'une liste.
  function threadsIn(from, to, all) {
    return (all || listThreads()).filter(thread => thread.from < to && thread.to > from);
  }
  // Du texte (ou un objet en ligne) à commenter dans la portée : ni les espaces de largeur nulle que les sauts de paragraphe suivis laissent, ni un bloc vide, ni les cases d'une colonne ou d'une ligne ajoutée.
  function hasCommentableContent(from, to) {
    let found = false;
    editor.state.doc.nodesBetween(Math.max(0, from), Math.min(to, editor.state.doc.content.size), (node) => {
      if (node.isInline && ((node.isText && node.text.replace(/\u200b/g, '').trim() !== '') || (!node.isText && node.isLeaf))) found = true;
      return !found;
    });
    return found;
  }
  // Ce que « Commenter » peut faire sur la portée { from, to, subject }, qu'une barre ou une ligne du volet le demande : `threads` ceux qui y sont déjà (le geste les ouvre, il n'en ajoute pas un deuxième),
  // `reason` la clé du texte qui dit pourquoi il est grisé quand on ne peut pas commencer un fil ici (ni droit de commenter, ni texte à commenter), sinon null. Voir les fils d'une modification reste permis sans
  // le droit de commenter : la fenêtre du fil est lisible, ses actions sont grisées.
  function suggestionCommentState(range, threadList) {
    if (!editor || !range) return { threads: [], reason: 'comments.suggestion.noText' };
    const threads = threadsIn(range.from, range.to, threadList);
    let reason = null;
    if (!threads.length) {
      if (!canComment) reason = 'lock.noComment';
      else if (range.subject === 'column' || range.subject === 'row' || !hasCommentableContent(range.from, range.to)) reason = 'comments.suggestion.noText';
    }
    return { threads, reason };
  }
  // Le geste « Commenter » d'une modification : le fil déjà posé sur elle s'ouvre (le premier encore ouvert), sinon le texte de la modification est sélectionné et un fil neuf attend son premier message.
  // Vrai quand une fenêtre s'est ouverte.
  function commentOnRange(range) {
    const state = suggestionCommentState(range);
    if (state.threads.length) {
      const thread = state.threads.find(entry => !entry.resolved) || state.threads[0];
      return revealThread(thread.id);
    }
    if (state.reason) return false;
    const { doc } = editor.state;
    const Selection = EditorCore.getTextSelectionClass();
    const selection = Selection.between(doc.resolve(Math.max(0, Math.min(range.from, doc.content.size))), doc.resolve(Math.max(0, Math.min(range.to, doc.content.size))));
    editor.view.dispatch(editor.state.tr.setSelection(selection));
    insertCommentAtSelection();
    return true;
  }
  // La ligne en tête de la fenêtre d'un fil posé sur une modification : qui l'a proposée et ce qu'elle change. Null quand le passage du fil ne touche aucune modification.
  function popupSuggestionContext(commentId) {
    const thread = listThreads().find(entry => entry.id === commentId);
    const entry = thread ? suggestionsIn(thread.from, thread.to)[0] : null;
    if (!entry) return null;
    const name = entry.author ? (entry.author.name || entry.author.email) : '';
    const quote = text => (I18n.getLang() === 'en' ? '\u201c' + text + '\u201d' : '\u00ab\u00a0' + text + '\u00a0\u00bb');
    const change = entry.deleted && entry.inserted ? quote(entry.deleted) + ' \u2192 ' + quote(entry.inserted)
      : entry.inserted ? '+ ' + quote(entry.inserted) : entry.deleted ? '\u2212 ' + quote(entry.deleted) : '';
    const box = element('div', 'v2-comment-popup-suggestion');
    // Le nom en dernier paramètre : le texte d'un nom n'est jamais relu comme une variable (I18n.t).
    box.append(element('span', 'v2-comment-popup-suggestion-who', I18n.t(name ? 'comments.suggestion.by' : 'comments.suggestion.anon', { name })));
    if (change) {
      const changeLine = element('span', 'v2-comment-popup-suggestion-change', change);
      changeLine.title = change;   // sur une ligne, coupée par des points de suspension : le texte entier est dans l'info-bulle
      box.append(changeLine);
    }
    return box;
  }

  // Popup : mêmes mécaniques d'ouverture et de positionnement que #v2-footnote-popup (js/editor.js). Il se ferme par la croix, Échap, ou un clic en dehors de lui quand le fil est publié
  // et qu'aucune réponse n'y est en train d'être tapée (outsideMouseDown) ; un fil neuf qui attend son premier message, ou une saisie commencée, ne se ferme jamais au clic extérieur.
  let popupBox = null;
  let popupCommentId = null;
  // Vrai tant qu'un tout nouveau fil n'a pas reçu son premier message : Annuler retire alors la marque posée à sa création.
  let popupIsNewThread = false;
  // Ce que le popup montre (résolu ou non, messages) : Annuler et Rétablir ne le redessinent que si cela a changé, pour ne pas perdre la réponse qu'on y tape.
  let popupSignature = null;
  const threadSignature = (commentId, resolved) => JSON.stringify([!!resolved, (threadsByCommentId[commentId] || []).map(m => m.uid)]);

  // Le fil qui vient de recevoir sa marque et attend son premier message. `kept` : l'historique d'avant la marque, pour défaire ce fil sans trace s'il est abandonné (discardNewThread). `clean` : aucun pas de plus dans
  // le texte depuis la marque - elle est le dernier pas de l'historique, et le repère du premier message peut s'y ranger (recorded).
  let composer = null;
  const composerIsClean = commentId => !!composer && composer.id === commentId && composer.clean;

  function startComposer(commentId, addMark) {
    // Le popup d'un fil neuf resté ouvert se referme d'abord : sa marque s'en va avant que la nouvelle ne soit posée.
    if (popupCommentId) closePopup();
    const kept = HistoryMarkers.keep();
    addMark();
    composer = { id: commentId, kept, clean: true };
  }

  function discardNewThread(commentId) {
    // Fil jamais publié qu'on referme : sa marque s'en va. Quand elle était le dernier pas de l'historique, l'historique redevient celui d'avant elle : ni la marque ni son retrait ne restent à défaire (sinon deux
    // Ctrl + Z pour rien, entre eux une marque sans fil). Sinon, le retrait reste un pas de l'historique, comme avant.
    const traceless = composerIsClean(commentId) && composer.kept;
    composer = null;
    const removed = removeMarkFromDoc(commentId);
    if (removed && traceless) HistoryMarkers.resume(traceless);
    return removed;
  }

  function syncPopup() {
    // Annuler ou Rétablir vient de changer le texte ou les messages : le popup ouvert dit la même chose qu'eux. Une marque retirée ferme son popup ; un popup dont rien n'a changé n'est pas redessiné.
    if (!popupCommentId || !popupBox || popupBox.style.display === 'none' || !editor) return;
    const ranges = findMarkRanges(popupCommentId);
    if (!ranges.length) { hidePopup(); return; }
    const resolved = ranges[0].mark.attrs.resolved === true;
    if (threadSignature(popupCommentId, resolved) === popupSignature) return;
    const typing = popupBox.querySelector('.v2-comment-popup-reply');
    const draft = typing ? typing.value : '';
    renderPopup(popupCommentId, resolved).replyArea.value = draft;
  }

  // Un clic en dehors de la fenêtre d'un fil déjà publié la referme, comme dans un éditeur de documents : plus besoin de viser la croix. Ce qui garde la fenêtre ouverte, parce qu'il y aurait quelque chose à
  // perdre : le fil tout neuf qui attend son premier message (le fermer retire sa marque), et toute saisie commencée - un premier message ou une réponse pas encore publiés. Ce qui ne compte pas pour
  // « en dehors » : le clic dans une fenêtre du widget (la confirmation de « Supprimer »), sur une marque de commentaire (elle ouvre son fil), sur « Annuler » ou « Rétablir » de la barre (la fenêtre ouverte
  // montre alors le fil défait ou rétabli, syncPopup), un clic droit ou du milieu. Posé en phase de capture, avant le geste qui suit.
  const OUTSIDE_KEEPS = '.pp-modal, [data-comment-id], #v2-btn-undo, #v2-btn-redo';
  // Le module des fils d'un PDF, qui tient le même cadre : `canClose()` dit si son fil est publié, `close()` le referme.
  let externalOutside = null;
  function outsideMouseDown(event) {
    if (event.button !== 0 || !popupBox || popupBox.style.display === 'none') return;
    const target = event.target;
    if (!target || (popupBox.contains(target)) || (target.closest && target.closest(OUTSIDE_KEEPS))) return;
    const typing = popupBox.querySelector('.v2-comment-popup-reply');
    if (typing && typing.value.trim()) return;
    if (popupCommentId) {
      if (popupIsNewThread || !(threadsByCommentId[popupCommentId] || []).length) return;
      closePopup();
    } else if (externalOutside && externalOutside.canClose()) externalOutside.close();
  }

  function ensurePopupBox() {
    if (popupBox) return popupBox;
    popupBox = document.createElement('div');
    popupBox.id = 'v2-comment-popup';
    popupBox.style.display = 'none';
    document.body.appendChild(popupBox);
    document.addEventListener('mousedown', outsideMouseDown, true);
    return popupBox;
  }

  // Le module des fils d'un PDF, qui se sert du même cadre : prévenu quand le cadre est refermé par ici (droits qui changent, modèle chargé), pour défaire ce qu'il montrait.
  let externalHide = null;
  function hidePopup() {
    popupCommentId = null;
    popupIsNewThread = false;
    if (popupBox) popupBox.style.display = 'none';
    if (externalHide) externalHide();
  }

  function closePopup() {
    let removed = false;
    if (popupIsNewThread && popupCommentId && !(threadsByCommentId[popupCommentId] || []).length) removed = discardNewThread(popupCommentId);
    hidePopup();
    // Fil abandonné avant son premier message : sa marque n'a jamais été enregistrée, il suffit de redessiner le mode Lecture sans elle.
    if (removed) refreshReader();
  }

  function formatWhen(iso) {
    if (!iso) return '';
    const date = new Date(iso);
    return isNaN(date.getTime()) ? '' : date.toLocaleString(I18n.getLang() === 'en' ? 'en-US' : 'fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  function popupButton(className, label, onPress) {
    // Un bouton d'action du popup : il réagit au mousedown (pas au click, comme celui des notes de bas de page) et se grise pour qui ne peut pas
    // commenter.
    const btn = element('button', className, label);
    btn.type = 'button';
    btn.disabled = !canComment;
    btn.addEventListener('mousedown', async event => {
      event.preventDefault();
      if (canComment) await onPress();
    });
    return btn;
  }

  // `onClose` : ce que fait la croix ; la fenêtre d'un fil de modèle la referme (closePopup), celle d'un fil de PDF lui substitue la sienne.
  function popupHeader(resolved, onClose) {
    const badge = element('span', 'v2-comment-popup-badge' + (resolved ? ' is-resolved' : ''));
    badge.textContent = I18n.t(resolved ? 'comments.resolvedBadge' : 'comments.activeBadge');
    const closeBtn = element('button', 'v2-comment-popup-close', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', I18n.t('comments.close'));
    closeBtn.addEventListener('mousedown', event => { event.preventDefault(); (onClose || closePopup)(); });
    const header = element('div', 'v2-comment-popup-header');
    header.append(badge, closeBtn);
    return header;
  }

  function popupThreadList(messages) {
    const list = element('div', 'v2-comment-popup-list');
    messages.forEach(m => {
      const item = element('div', 'v2-comment-popup-message');
      const meta = element('div', 'v2-comment-popup-meta', (m.auteur || I18n.t('comments.anonymous')) + ' · ' + formatWhen(m.creeLe));
      // Le texte est écrit tel quel (jamais en HTML) ; un tag `@[Nom](adresse)` y devient une pastille avec le nom (js/person-tag.js:render).
      const text = element('div', 'v2-comment-popup-text');
      text.appendChild(PersonTag.render(m.texte));
      item.append(meta, text);
      list.appendChild(item);
    });
    return list;
  }

  // `onEscape` : ce que fait Échap dans la saisie (même règle que `onClose` de popupHeader).
  function popupReplyArea(hasMessages, onEscape) {
    const replyArea = element('textarea', 'v2-comment-popup-reply');
    replyArea.rows = 2;
    replyArea.placeholder = I18n.t(hasMessages ? 'comments.replyPlaceholder' : 'comments.firstMessagePlaceholder');
    // Commentaires non autorisés pour cette personne : le fil reste lisible, la saisie et les actions sont grisées (jamais retirées).
    replyArea.disabled = !canComment;
    replyArea.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); (onEscape || closePopup)(); }
    });
    // « @ » en début de mot : choisir une personne de l'annuaire de GFS et taguer (consigne 113) ; hors de GFS, « @ » reste du texte.
    PersonTag.wire(replyArea);
    return replyArea;
  }

  async function publishFirstMessage(commentId, resolved, replyArea) {
    if (!replyArea.value.trim()) return;
    // Mode Lecture : la marque posée par insertCommentFromReader n'existe encore que dans l'éditeur ; elle est enregistrée avant le message, pour
    // qu'un échec (modèle changé ailleurs entre-temps) n'écrive rien du tout.
    if (!(await saveReaderAnchors())) { alert(I18n.t('comments.saveError')); return; }
    const ok = await recorded(commentId, () => postMessage(commentId, replyArea.value), true);
    if (ok) { popupIsNewThread = false; composer = null; renderPopup(commentId, resolved); return; }
    if (readerMode) {
      // Message refusé alors que la marque vient d'être enregistrée : on la retire pour ne pas laisser un fil vide surligné dans le modèle.
      removeMarkFromDoc(commentId);
      await saveReaderAnchors();
      hidePopup();
      refreshReader();
      alert(I18n.t('comments.saveError'));
    }
  }

  async function toggleResolved(commentId, resolved) {
    setResolved(commentId, !resolved);
    if (!(await saveReaderAnchors())) { setResolved(commentId, resolved); alert(I18n.t('comments.saveError')); return; }
    renderPopup(commentId, !resolved);
    refreshReader();
  }

  async function deleteThread(commentId) {
    if (!(await Dialogs.confirm({ title: I18n.t('comments.confirmDelete'), confirmLabel: I18n.t('common.delete'), danger: true }))) return;
    // Le repère des lignes rejoint le pas de la marque retirée : un Ctrl + Z rend la marque ET les messages (le repère n'est posé que si les lignes sont parties).
    const gesture = HistoryMarkers.begin('comments', undefined, commentId);
    try {
      // Mode Lecture : la marque retirée est d'abord enregistrée dans le modèle, les lignes du fil ne partent qu'ensuite - un échec remet la
      // marque, jamais un fil supprimé dont la marque resterait surlignée.
      const ranges = readerMode ? findMarkRanges(commentId) : [];
      if (readerMode) {
        removeMarkFromDoc(commentId);
        if (!(await saveReaderAnchors())) { restoreMarkRanges(ranges); alert(I18n.t('comments.saveError')); return; }
      }
      await deleteThreadRecords(commentId);
      if (!readerMode) removeMarkFromDoc(commentId);
    } finally { gesture.commit(); }
    hidePopup();
    refreshReader();
  }

  function popupActions(commentId, resolved, hasMessages, replyArea) {
    const actions = element('div', 'v2-comment-popup-actions');
    if (!hasMessages) {
      // Fil tout juste créé, jamais publié - seule action possible : publier le 1er message (ou fermer/Échap, qui retire la marque via closePopup()).
      actions.appendChild(popupButton('v2-comment-popup-post', I18n.t('comments.post'), () => publishFirstMessage(commentId, resolved, replyArea)));
    } else {
      actions.append(
        popupButton('v2-comment-popup-post', I18n.t('comments.reply'), async () => {
          if (await recorded(commentId, () => postMessage(commentId, replyArea.value))) renderPopup(commentId, resolved);
        }),
        popupButton('v2-comment-popup-resolve', I18n.t(resolved ? 'comments.reopen' : 'comments.resolve'), () => toggleResolved(commentId, resolved)),
        popupButton('v2-comment-popup-delete', I18n.t('comments.deleteThread'), () => deleteThread(commentId)),
      );
    }
    return actions;
  }

  function renderPopup(commentId, resolved) {
    const box = ensurePopupBox();
    const messages = threadsByCommentId[commentId] || [];
    popupSignature = threadSignature(commentId, resolved);
    box.innerHTML = '';
    const replyArea = popupReplyArea(messages.length > 0);
    box.append(popupHeader(resolved), ...[popupSuggestionContext(commentId)].filter(Boolean), popupThreadList(messages), replyArea, popupActions(commentId, resolved, messages.length > 0, replyArea));
    // Popup déjà ouvert dont le contenu change de hauteur (message publié, réponse, fil résolu) : replacé pour rester dans la fenêtre. Ancre relue
    // par son id - ProseMirror re-rend la marque à chaque transaction (setResolved), l'élément d'origine peut ne plus être dans le document.
    if (box.style.display !== 'none' && editor) {
      const anchor = markElement(commentId);
      if (anchor) positionPopup(box, anchor);
    }
    return { box, replyArea };
  }

  function positionPopup(box, anchorEl) {
    // Popup déjà affiché : sa hauteur réelle est mesurée (ViewportFit.placePopup), car une estimation fixe laisserait un fil de quelques réponses
    // sortir sous le bas du panneau.
    try {
      ViewportFit.placePopup(box, anchorEl.getBoundingClientRect(), { gap: 6 });
    } catch (e) {
      box.style.position = 'fixed';
      box.style.left = '40%';
      box.style.top = '30%';
    }
  }

  function openPopup(commentId, anchorEl, resolved, isNewThread) {
    if (popupCommentId && popupCommentId !== commentId) closePopup();
    popupCommentId = commentId;
    popupIsNewThread = isNewThread;
    const { box, replyArea } = renderPopup(commentId, resolved);
    box.style.display = 'block';
    positionPopup(box, anchorEl);
    // cf. footnote popup : focus différé, sinon écrasé par le refocus de .tiptap juste après le mousedown déclencheur
    if (isNewThread) setTimeout(() => { replyArea.focus(); }, 0);
  }
  function openThreadView(commentId, anchorEl, resolved) { openPopup(commentId, anchorEl, resolved, false); }
  function openComposer(commentId, anchorEl) { openPopup(commentId, anchorEl, false, true); }

  function openMarkThread(el) {
    // La marque cliquée (dans l'éditeur ou dans la Lecture) ouvre son fil.
    const id = el.getAttribute('data-comment-id');
    if (id) openThreadView(id, el, el.getAttribute('data-resolved') === 'true');
  }

  function newCommentId() { return 'cm-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  function insertCommentAtSelection() {
    // Un PDF à l'écran (js/pdf-reading.js) : le geste vise son texte, pas l'éditeur masqué ni le modèle de la Lecture.
    if (typeof PdfReading !== 'undefined' && PdfReading.isActive()) { if (canComment) PdfReading.comment(); return; }
    if (!editor || !canComment) return;
    if (readerMode) { insertCommentFromReader(); return; }
    if (editor.state.selection.empty) { alert(I18n.t('comments.selectTextFirst')); return; }
    if (!currentModeleId) { alert(I18n.t('comments.saveTemplateFirst')); return; }
    const id = newCommentId();
    startComposer(id, () => editor.chain().focus().command(({ tr }) => { TrackChanges.skipTracking(tr); return true; }).setMark('commentMark', { id, resolved: false }).run());
    openComposer(id, markElement(id) || editor.view.dom);
  }

  let pmModel = null;
  let readerRenderVersion = 0;
  const readerDocs = new Map(); // numéro de rendu -> document ProseMirror sérialisé pour ce rendu (les derniers seulement)
  // Dernière sélection non vide faite dans le mode Lecture : le clic sur le bouton Commenter peut la faire perdre au navigateur.
  let readerRange = null;

  let AnnotatingSerializer = null;
  let annotatingBase = null;
  // Même document, même HTML : la Lecture s'ouvre à chaque entrée, et parfois deux fois de suite (rendu de la bascule, puis rendu à la taille réelle de la page) ; sérialiser une
  // présentation de dix-huit diapositives coûte plusieurs dizaines de millisecondes à chaque fois. Un seul résultat est gardé, pour un objet document ProseMirror (immuable : toute
  // modification en fait un autre), un éditeur, une langue (le sommaire écrit son texte) et un état de la grille (GridEditor.serialize en dépend). Le numéro de rendu reste celui du
  // premier calcul : readerDocs le relie toujours à ce même document, une sélection faite sur ce rendu n'est donc « périmée » que si le document a vraiment changé.
  let readerHtmlCache = null;
  function buildReaderHtml() {
    if (!editor) return Promise.resolve('');
    const doc = editor.state.doc;
    const grid = GridEditor.isActive();
    const lang = I18n.getLang();
    const hit = readerHtmlCache;
    if (hit && hit.editor === editor && hit.doc === doc && hit.grid === grid && hit.lang === lang) return hit.promise;
    const promise = serializeReaderHtml(doc);
    const entry = { editor, doc, grid, lang, promise };
    readerHtmlCache = entry;
    promise.catch(() => { if (readerHtmlCache === entry) readerHtmlCache = null; });
    return promise;
  }
  async function serializeReaderHtml(doc) {
    // Même sortie qu'editor.getHTML() (DOMSerializer du schéma, cf. @tiptap/core getHTMLFromFragment), repères de position en plus. Sous-classe
    // plutôt que la table `nodes` du sérialiseur : prosemirror-model 1.25 écrit les textes sans jamais la consulter (serializeNodeInner). Sous-classe
    // du sérialiseur du schéma (js/track-changes.js, installSerializer), pas de la classe de la bibliothèque : une colonne ou une ligne suivie s'y
    // écrit en attribut de la case (data-tc-*), sinon l'analyseur HTML de la Lecture sort la case de son tableau et sa suppression ne se voit plus.
    // Commentaires en mode Lecture (readerMode). Le mode Lecture montre du HTML résolu (valeurs à la place des #Variable), jamais l'éditeur : pour
    // poser une marque au bon endroit du modèle, chaque texte y porte sa position ProseMirror (data-pp-pos, début du texte) et chaque bulle ou chip
    // la sienne (data-pp-atom), que js/reader-mode.js recopie sur la valeur qui la remplace. Les deux sont préfixées d'un numéro de rendu : une
    // sélection faite sur un rendu dont le document a changé depuis est refusée plutôt que posée au mauvais endroit.
    if (!editor) return '';
    if (!pmModel) pmModel = await import('prosemirror-model');
    const { DOMSerializer } = pmModel;
    const base = DOMSerializer.fromSchema(editor.schema);
    if (!AnnotatingSerializer || annotatingBase !== base.constructor) {
      annotatingBase = base.constructor;
      AnnotatingSerializer = class extends annotatingBase {
        serializeNodeInner(node, options) {
          if (node.isText) {
            const span = ((options && options.document) || document).createElement('span');
            const tag = this.takeTag(node);
            if (tag) span.setAttribute('data-pp-pos', tag);
            span.textContent = node.text;
            return span;
          }
          const dom = super.serializeNodeInner(node, options);
          if (node.isInline && node.isLeaf && dom.nodeType === 1) {
            const tag = this.takeTag(node);
            if (tag) dom.setAttribute('data-pp-atom', tag);
          }
          return dom;
        }
      };
    }
    const version = ++readerRenderVersion;
    readerDocs.set(version, doc);
    readerDocs.forEach((d, v) => { if (v < version - 4) readerDocs.delete(v); });
    // Par objet nœud (un même nœud peut figurer plusieurs fois, ex. un collage répété) : le sérialiseur parcourt le document dans le même ordre que
    // descendants(), chaque occurrence reprend donc la position suivante de sa file.
    const positions = new Map();
    doc.descendants((node, pos) => {
      if (!node.isInline || !node.isLeaf) return;
      const list = positions.get(node);
      if (list) list.push(pos); else positions.set(node, [pos]);
    });
    const serializer = new AnnotatingSerializer(base.nodes, base.marks);
    serializer.takeTag = node => { const list = positions.get(node); return list && list.length ? version + ':' + list.shift() : null; };
    // Dans un document inerte : une <img> créée dans celui de la page charge son adresse dès que son src est écrit, même détachée, et la Lecture
    // préviendrait ainsi un site que la personne n'a pas encore affiché (js/external-images.js). editor.getHTML() en fait autant (document à part).
    const inert = document.implementation.createHTMLDocument('');
    const host = inert.createElement('div');
    host.appendChild(serializer.serializeFragment(doc.content, { document: inert }));
    // Même retouche que Editor.getHTML() : la grille n'a pas la ligne vide cachée qui suit son tableau dans l'éditeur, sinon la Lecture lui ajoutait
    // une ligne de blanc.
    return GridEditor.serialize(host.innerHTML);
  }

  function parseReaderTag(value) {
    const i = value ? value.indexOf(':') : -1;
    if (i < 0) return null;
    const version = Number(value.slice(0, i));
    const pos = Number(value.slice(i + 1));
    return (isFinite(version) && isFinite(pos)) ? { version, pos } : null;
  }
  function markerEdge(marker, side) {
    // Bord d'un repère : une bulle/chip compte pour 1 position (nœud atome), un texte pour sa longueur.
    const isAtom = marker.hasAttribute('data-pp-atom');
    const tag = parseReaderTag(marker.getAttribute(isAtom ? 'data-pp-atom' : 'data-pp-pos'));
    if (!tag) return null;
    const size = isAtom ? 1 : marker.textContent.length;
    return { version: tag.version, pos: side === 'start' ? tag.pos : tag.pos + size };
  }
  function readerPointToPos(content, node, offset, side) {
    // Extrémité d'une sélection du mode Lecture -> position dans le document : exacte dans un texte, bord de la valeur pour une bulle/chip résolue,
    // sinon le repère le plus proche vers l'intérieur de la sélection (début : premier repère qui suit, fin : dernier qui précède) - une sélection
    // qui commence dans un sommaire ou une marge ne déborde donc jamais au-delà de ce qui a été sélectionné.
    const el = node.nodeType === 3 ? node.parentElement : node;
    const atom = el && el.closest('[data-pp-atom]');
    if (atom && content.contains(atom)) return markerEdge(atom, side);
    const textEl = el && el.closest('[data-pp-pos]');
    if (textEl && content.contains(textEl)) {
      const tag = parseReaderTag(textEl.getAttribute('data-pp-pos'));
      const length = textEl.textContent.length;
      if (tag) return { version: tag.version, pos: tag.pos + (node.nodeType === 3 ? Math.min(offset, length) : (offset > 0 ? length : 0)) };
    }
    const probe = document.createRange();
    probe.setStart(node, offset);
    const markers = Array.from(content.querySelectorAll('[data-pp-pos], [data-pp-atom]'));
    if (side === 'start') {
      const next = markers.find(m => probe.comparePoint(m, 0) >= 0);
      return next ? markerEdge(next, 'start') : null;
    }
    for (let i = markers.length - 1; i >= 0; i--) {
      if (probe.comparePoint(markers[i], markers[i].childNodes.length) <= 0) return markerEdge(markers[i], 'end');
    }
    return null;
  }
  function readerSelectedRange(root) {
    const sel = window.getSelection();
    if (sel && sel.rangeCount && !sel.isCollapsed) {
      const range = sel.getRangeAt(0);
      if (root.contains(range.commonAncestorContainer)) return range;
    }
    if (readerRange && readerRange.startContainer.isConnected && readerRange.endContainer.isConnected && root.contains(readerRange.commonAncestorContainer)) return readerRange;
    return null;
  }
  function readerSelectionToDocRange() {
    // { from, to, rect } dans le document de l'éditeur, { stale: true } si le rendu affiché ne correspond plus au document, null sans texte
    // sélectionné.
    const root = document.getElementById('reader-container');
    const content = root && root.querySelector('.reader-content');
    if (!content) return null;
    const range = readerSelectedRange(root);
    if (!range) return null;
    const start = readerPointToPos(content, range.startContainer, range.startOffset, 'start');
    const end = readerPointToPos(content, range.endContainer, range.endOffset, 'end');
    if (!start || !end || end.pos <= start.pos) return null;
    if (start.version !== end.version || readerDocs.get(start.version) !== editor.state.doc) return { stale: true };
    return { from: start.pos, to: end.pos, rect: range.getBoundingClientRect() };
  }
  // Ancre de repli du popup (la marque n'est pas encore redessinée, ou introuvable) : un simple objet qui répond à getBoundingClientRect.
  function rectAnchor(rect) { return { getBoundingClientRect: () => rect }; }

  async function insertCommentFromReader() {
    const target = readerSelectionToDocRange();
    if (!target) { alert(I18n.t('comments.selectTextFirst')); return; }
    if (target.stale) { readerRange = null; await refreshReader(); alert(I18n.t('comments.readerChanged')); return; }
    if (!currentModeleId) { alert(I18n.t('comments.saveTemplateFirst')); return; }
    if (popupCommentId) closePopup();
    const id = newCommentId();
    startComposer(id, () => editor.view.dispatch(TrackChanges.skipTracking(editor.state.tr.addMark(target.from, target.to, editor.schema.marks.commentMark.create({ id, resolved: false })))));
    readerRange = null;
    const sel = window.getSelection();
    if (sel) sel.removeAllRanges();
    await refreshReader();
    openComposer(id, markElement(id) || rectAnchor(target.rect));
  }

  function wireReader(container) {
    // Branché une seule fois par js/main.js sur #reader-container : ouvre le fil d'une marque cliquée, retient la dernière sélection. Rien ne se
    // passe hors readerMode (les marques n'y sont d'ailleurs pas surlignées, cf. css/access-rights.css).
    if (!container) return;
    readerRoot = container;
    document.addEventListener('selectionchange', () => {
      if (!readerMode) return;
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount || sel.isCollapsed) return;
      const range = sel.getRangeAt(0);
      if (container.contains(range.commonAncestorContainer)) readerRange = range.cloneRange();
    });
    container.addEventListener('mouseup', () => {
      if (!readerMode) return;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) readerRange = null;
    });
    // `click` plutôt que le mousedown de l'éditeur : une sélection qui commence sur un texte déjà commenté ne doit pas ouvrir son fil.
    container.addEventListener('click', event => {
      // pp-reader-comments : posée par js/main.js:renderReader quand ce rendu porte vraiment les commentaires (jamais pour un macro-modèle).
      if (!readerMode || !container.classList.contains('pp-reader-comments')) return;
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed) return;
      const el = event.target.closest && event.target.closest('.comment-mark');
      if (el && container.contains(el)) openMarkThread(el);
    });
  }

  function wireClickToOpen() {
    // Délégué sur editor.view.dom (pas un listener par marque : une marque n'a pas de NodeView comme un nœud atome, cf. footnoteRef). Pas de
    // preventDefault() : contrairement à un nœud atome non éditable, le texte commenté reste éditable, et le clic doit aussi positionner le curseur ;
    // l'ouverture du popup n'est qu'un effet en plus.
    if (!editor) return;
    editor.view.dom.addEventListener('mousedown', event => {
      const el = event.target.closest('.comment-mark');
      // Un commentaire posé sur une modification proposée s'ouvre par le bouton « Commenter » de la barre de la modification (js/floating-toolbars.js) : le clic sur son texte ouvre cette barre, que la
      // fenêtre du fil recouvrirait au même endroit.
      if (el && !el.closest('ins, del')) openMarkThread(el);
    });
  }

  // La fenêtre d'un fil, pour les fils d'un PDF (extensions/lecture-pdf/pdf-comments.js) : le même cadre (un seul à la fois à l'écran), les mêmes morceaux, la même pose. `closeModelPopup` ferme celle d'un modèle avant qu'un fil de PDF
  // s'ouvre ; `onHide(fn)` prévient le module quand ce fichier referme le cadre ; `onOutside({ canClose, close })` lui laisse refermer son fil au clic en dehors (outsideMouseDown).
  const kit = {
    box: ensurePopupBox,
    header: popupHeader,
    list: popupThreadList,
    replyArea: popupReplyArea,
    plain: PersonTag.plain,   // le texte d'un message en une ligne lisible : « @Nom » à la place d'un tag
    button: popupButton,
    place: positionPopup,
    closeModelPopup: closePopup,
    onHide(fn) { externalHide = typeof fn === 'function' ? fn : null; },
    onOutside(handlers) { externalOutside = handlers && typeof handlers.canClose === 'function' && typeof handlers.close === 'function' ? handlers : null; },
    canComment: () => canComment,
    newId: newCommentId,
  };

  return {
    setEditor, loadForTemplate, stageImported, adoptStaged, writeForNewTemplate, prepareForNewTemplate, hasStaged, insertCommentAtSelection, wireClickToOpen,
    setPermissions, isReaderMode, setReaderHooks, buildReaderHtml, wireReader,
    snapshot, restore, whenIdle, listThreads, revealThread, setThreadResolved, onChange, suggestionCommentState, commentOnRange,
    TABLE_NAME, TABLE_COLUMNS, PDF_COLUMNS, kit,
  };
})();
