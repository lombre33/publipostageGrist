// Quitter le modèle ouvert : ce qui attend d'être enregistré l'est AVANT de répondre (flushPending), la question « Enregistrer / Ne pas enregistrer / Annuler » ne reste que pour ce que l'app ne décide pas seule ou pour une
// écriture que Grist n'a pas faite (askBeforeLeaving, avec « Réessayer »), et l'enregistrement qui précède le départ vers GFS (saveBeforeGfsLeaves, leaveForGfs). Sorti de js/main.js (refactorisation du 10/11,
// découpe 8) : l'état qu'il partage avec l'enregistrement est l'objet `persist` de main.js (découpe 7), donné par `api` avec ce qu'il tire de js/main-save.js et de js/main-autosave.js.
const MainLeave = (function () {
  function create(api) {
    const {
      AUTOSAVE_TICK_WATCHDOG_MS, changedElsewhere, getCurrentTypeModele, isAutosaveEnabled, isReadOnly, onSave, persist, readRemoteTemplate, refocusEditorIfLost, saveIsRunning,
      showConflictBanner, templateNameInput, whenAutosaveTickDone, whenSaveFinished,
    } = api;

    // Quitter le modèle courant avec des modifications en attente
    // Changer de modèle, créer un document, un email ou une grille, ou en créer un depuis la galerie remplace le contenu de l'éditeur : ce qui attendait d'être enregistré (autosaveDirty : enregistrement automatique
    // coupé, ou allumé mais dans les 2,5 s d'avant le prochain passage) disparaîtrait sans rien demander. Il est donc écrit AVANT de partir (consigne 120 de GFS, guide des apps règle 16 : « quitter écrit d'abord ») ;
    // la fenêtre Enregistrer / Ne pas enregistrer / Annuler ne se pose que quand l'app ne peut pas l'écrire seule (réglage « Enregistrement automatique » coupé par la personne, document changé ailleurs) ou quand Grist
    // n'a pas écrit - elle le dit alors, et propose « Réessayer » : jamais « quitter » sans que la personne sache que son texte n'est pas écrit.
    // Pas de question quand rien n'attend, ni en lecture seule (rien ne s'enregistre pour cette personne), ni pour un macro-modèle (il s'édite dans sa fenêtre). Les appelants gardent leur chemin synchrone quand il n'y
    // a rien à demander : `if (hasEditsToConfirmBeforeLeaving() && !(await askBeforeLeaving())) return;`.
    function hasEditsToConfirmBeforeLeaving() {
      return persist.autosaveDirty && !isReadOnly() && getCurrentTypeModele() !== 'macro';
    }

    const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
    // Un passage de l'enregistrement automatique est en route (sauf s'il traîne au-delà du garde-fou : js/main-autosave.js:autosaveTick le laisse alors repartir).
    const tickRunning = () => persist.autosaveTickPending && Date.now() - persist.autosaveTickStartedAt < AUTOSAVE_TICK_WATCHDOG_MS;

    // Le document a-t-il été réécrit par quelqu'un d'autre depuis ce que ce widget en connaît ? (ce que fait chaque passage de l'enregistrement automatique avant d'écrire) : alors il n'est pas écrasé en silence, le bandeau
    // « modifié ailleurs » le dit et la question reste. Une lecture qui échoue ne prouve rien : l'écriture dira ce qu'elle a à dire (refus, panne).
    async function unchangedElsewhere(id) {
      const epoch = persist.autosaveEpoch;
      let remote = null;
      try { remote = await readRemoteTemplate(id, epoch, 'enregistrement'); } catch (e) { return true; }
      if (epoch !== persist.autosaveEpoch || !remote || !changedElsewhere(remote.remoteTpl)) return true;
      showConflictBanner(remote.remoteTpl);
      return false;
    }

    // Écrit ce qui attend, sans rien demander. Vrai : plus rien n'attend, la sortie est libre. Faux : l'écriture n'a pas abouti (Grist l'a refusée ou n'a pas répondu : `persist.writeFailure` le dit), ou elle ne doit pas partir
    // seule - enregistrement automatique coupé par la personne, document changé ailleurs (l'écraser serait trancher à sa place), restauration d'une version en cours. Un document neuf (sans ligne) s'écrit toujours : le réglage
    // ne coupe jamais sa naissance. `force` : la personne vient de répondre « Réessayer ». `patientMs` : combien de temps attendre l'écriture déjà en route (un passage de l'enregistrement automatique, un Enregistrer à la main,
    // une restauration) avant d'écrire soi-même.
    async function flushPending({ patientMs = AUTOSAVE_TICK_WATCHDOG_MS, force = false } = {}) {
      const giveUpAt = Date.now() + patientMs;
      await whenAutosaveTickDone(patientMs);
      while (persist.restoringVersion && Date.now() < giveUpAt) await pause(40);
      while ((saveIsRunning() || persist.saveWaiting) && Date.now() < giveUpAt) await Promise.race([persist.saveWaiting || whenSaveFinished(), pause(Math.max(0, giveUpAt - Date.now()))]);
      // Ce qui est tapé pendant l'écriture reste « à enregistrer » : quelques passages au plus, jusqu'à ce que plus rien n'attende (la personne peut continuer de taper pendant que la sortie s'attend).
      for (let pass = 0; pass < 3; pass++) {
        if (!hasEditsToConfirmBeforeLeaving()) return true;
        // Une écriture encore en route au bout de la patience (un Grist très lent : un passage qui attend, un Enregistrer à la main, une restauration) : une deuxième ne part pas par-dessus - jamais deux écritures à la fois -,
        // la question de départ le dit.
        if (persist.restoringVersion || saveIsRunning() || persist.saveWaiting || tickRunning()) return false;
        const id = Templates.getCurrentId();
        const mayWrite = id == null || ((force || isAutosaveEnabled()) && !persist.autosaveConflictActive);
        if (!mayWrite) return false;
        // La personne a refusé de créer les tables : la question « Créer les tables » ne se repose pas d'elle-même à la sortie, la question de départ dit que rien n'est écrit et « Réessayer » la repose.
        if (!force && persist.writeFailure && persist.writeFailure.kind === 'declined') return false;
        if (id != null && !(await unchangedElsewhere(id))) return false;
        persist.autosaveRefusedEpoch = -1; // le nouvel essai ne se laisse pas arrêter par le refus d'avant
        await onSave();
        if (persist.writeFailure) return false;
      }
      return !hasEditsToConfirmBeforeLeaving();
    }

    // La question quand quelque chose attend encore : Grist n'a pas écrit (refus, panne, tables refusées), ou l'app ne décide pas seule (réglage coupé, document changé ailleurs).
    function questionFor(name) {
      const failure = persist.autosaveConflictActive ? null : persist.writeFailure;
      if (failure) {
        return {
          title: I18n.t('dialog.unsaved.title'),
          message: I18n.t('dialog.unsaved.failed.' + failure.kind, { name }),
          choices: [{ value: 'leave', label: I18n.t('dialog.unsaved.leave') }, { value: 'retry', label: I18n.t('dialog.unsaved.retry'), primary: true }],
        };
      }
      return {
        title: I18n.t('dialog.unsaved.title'),
        message: I18n.t('dialog.unsaved.message', { name }),
        choices: [{ value: 'discard', label: I18n.t('dialog.unsaved.discard') }, { value: 'save', label: I18n.t('common.save'), primary: true }],
      };
    }

    // true : on peut continuer (tout est écrit, « Ne pas enregistrer » ou « Quitter sans enregistrer », ou « Enregistrer » / « Réessayer » réussi) ; false : la personne reste (« Annuler », Échap : le message d'erreur est alors dans
    // le coin d'état). `options.flushed` : l'écriture d'avant la sortie vient d'être tentée (leaveForGfs) : elle ne se redemande pas avant la question.
    async function askBeforeLeaving(options = {}) {
      persist.leavePromptCount++; // plusieurs demandes peuvent se chevaucher (un deuxième clic pendant l'attente ci-dessous) : le drapeau ne retombe qu'avec la dernière
      persist.leavePromptOpen = true; // plus aucun passage de l'enregistrement automatique ne part : l'écriture d'avant la sortie est celle d'ici, et « Ne pas enregistrer » ne laisse rien d'écrit à la place
      try {
        let skipFlush = options.flushed === true;
        let retry = false;
        for (;;) {
          // L'écriture d'abord : la question ne vient qu'après. Un passage déjà parti finit d'écrire pendant ce temps (LEAVE_PROMPT_TICK_WAIT_MS), pour que « Ne pas enregistrer » ne laisse rien à abandonner.
          if (!skipFlush && await flushPending({ patientMs: LEAVE_PROMPT_TICK_WAIT_MS, force: retry })) return true;
          skipFlush = false;
          if (!hasEditsToConfirmBeforeLeaving()) return true;
          const name = (templateNameInput && templateNameInput.value.trim()) || I18n.t('template.untitled');
          const choice = await Dialogs.choose(questionFor(name));
          if (choice === 'discard' || choice === 'leave') return true;
          if (choice === 'save') {
            await onSave();
            if (!hasEditsToConfirmBeforeLeaving()) return true;
            skipFlush = true; // le coin d'état dit pourquoi (refus, panne) : la question revient, avec « Réessayer »
            continue;
          }
          if (choice === 'retry') { retry = true; continue; }
          // Annuler : la personne reprend où elle en était.
          refocusEditorIfLost();
          return false;
        }
      } finally { if (--persist.leavePromptCount === 0) persist.leavePromptOpen = false; }
    }

    // GFS laisse la place à une autre app ou au fichier d'une autre app (appel `fermer { raison }`, consigne GFS 047), ou donne à l'app un autre de ses fichiers (appel `ouvrir`) : ce qui attend d'être enregistré l'est AVANT de partir,
    // sans question quand l'app peut l'écrire seule (un document neuf toujours, un document déjà enregistré quand l'enregistrement automatique est allumé : la personne a dit, en l'allumant, qu'elle veut que l'app enregistre -
    // « j'enregistre et je pars »). La question « Enregistrer / Ne pas enregistrer / Annuler » (askBeforeLeaving) ne reste que pour ce que l'app ne peut pas décider seule : l'enregistrement automatique coupé, un modèle changé
    // ailleurs (l'enregistrer serait trancher à la place de la personne : seul son « Enregistrer » le fait) et une écriture que Grist n'a pas faite (refus, panne : elle propose alors « Réessayer »). Les sorties de l'app
    // elle-même (changer de modèle dans la liste, « Nouveau »...) écrivent de même avant leur question : ce choix est le leur. Rien n'est dit « fini » pendant qu'une écriture court : le passage de l'enregistrement
    // automatique en route, un enregistrement fait à la main et une restauration de version finissent d'abord, et aucun nouveau passage ne part pendant ce temps (leavePromptOpen, comme pendant la question).
    // Contrairement à la question de départ (LEAVE_PROMPT_TICK_WAIT_MS : la personne attend une fenêtre), l'attente va jusqu'au garde-fou d'un passage : GFS a sa propre fenêtre « ne répond pas » au bout de 10 secondes, et un
    // Grist lent (la première écriture d'un document crée des tables) ne doit pas faire écrire deux fois en même temps.
    async function saveBeforeGfsLeaves() {
      persist.leavePromptCount++;
      persist.leavePromptOpen = true;
      try { await flushPending(); }
      finally { if (--persist.leavePromptCount === 0) persist.leavePromptOpen = false; }
    }

    // L'appel `fermer` de GFS (js/gfs-open.js) : vrai, l'app peut laisser la place - rien n'attendait, tout est enregistré, ou la personne a répondu « Ne pas enregistrer » ; faux, la personne reste (« Annuler », Échap : tout reste en
    // place). GFS ne détruit le cadre qu'après le vrai.
    async function leaveForGfs() {
      await saveBeforeGfsLeaves();
      return !hasEditsToConfirmBeforeLeaving() || askBeforeLeaving({ flushed: true });
    }

    // Le temps que la question « Enregistrer / Ne pas enregistrer / Annuler » laisse à un passage déjà parti pour finir d'écrire (askBeforeLeaving) : un passage normal dure bien moins, Grist lent quelques secondes.
    const LEAVE_PROMPT_TICK_WAIT_MS = 8000;

    return { askBeforeLeaving, hasEditsToConfirmBeforeLeaving, leaveForGfs, saveBeforeGfsLeaves };
  }

  return { create };
})();
