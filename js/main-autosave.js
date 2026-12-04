// L'enregistrement automatique du modèle ouvert : le passage qui revient toutes les 2,5 s (AUTOSAVE_INTERVAL_MS) et celui du repos, la détection d'un conflit avec ce qu'une autre personne a
// enregistré, le bandeau qui le dit, le coin d'état (« Enregistré à… », « Modifications non enregistrées »), le réglage « Enregistrement automatique » et ce qui sert à l'écriture avec
// l'enregistrement manuel (saveScreenAs, linkedSendFor, noteKnownState). Sorti de js/main.js (refactorisation du 10/11, découpe 8) : l'état qu'il partage avec l'enregistrement et la sortie d'un
// modèle est l'objet `persist` de main.js (découpe 7), donné par `api` ; le type du modèle et le nom du titre sont lus par des fonctions. Les corps sont ceux de main.js.
const MainAutosave = (function () {
  function create(api) {
    const {
      adoptTableName, conflictBanner, conflictReloadBtn, followLinkedModels, getCurrentMode, getCurrentTypeModele, getEmailFieldsFromInputs, getPdfFilenameTemplate,
      getTitleNameBase, isExportRunning, isReadOnly, loadTemplateIntoEditor, onSave, persist, refreshTemplateList, saveIsRunning, setStatus, setTitleNameBase,
      statusMsg, templateNameInput,
    } = api;

    // Écrit dans Grist le modèle tel que l'écran le montre : `html` (celui de l'éditeur par défaut), ses en-têtes, sa page, son type et ses champs
    // email. `alsoWrite` : les modèles Grille que les tableaux liés du document ont changé, écrits dans le même lot (js/linked-table.js:prepareSend).
    // Le nom ne part que pour un modèle neuf et quand la personne l'a changé ici (le crayon, « Enregistrer sous… », la galerie) : celui du titre, tel qu'il a été lu dans la table à l'ouverture, ne repart pas, et la table garde
    // le nom que GFS ou une autre personne lui a donné depuis (consigne GFS 029). Ce qui part devient le nom que le titre tient de la table.
    function saveScreenAs(id, nom, suiviModifications, html = Editor.getHTML(), alsoWrite = null) {
      const written = id != null && getTitleNameBase() !== null && nom === getTitleNameBase() ? null : nom;
      const epoch = persist.autosaveEpoch;
      // Les propositions de modification en attente (colonne `Proposals`, consigne 113 de GFS) : comptées dans le même bloc synchrone que le HTML, celles que le volet « Modifications » montre ; aucune pour un macro-modèle (ni suivi ni document).
      const proposals = suiviModifications ? Editor.countPendingProposals() : 0;
      return Templates.save(id, written, html, getPdfFilenameTemplate(), Editor.getHeaderFooterData(), PageLayout.getMarginsMm(), getCurrentTypeModele(), getEmailFieldsFromInputs(), suiviModifications, alsoWrite, null, proposals).then(saved => {
        if (written !== null && epoch === persist.autosaveEpoch) setTitleNameBase(written); // un autre modèle ouvert pendant l'écriture a pris le sien (showTemplateNames)
        return saved;
      });
    }

    // Les tableaux liés que le document a changé et pas leur modèle partent avec son enregistrement (js/linked-table.js:prepareSend, lot 6c-2b) : null quand rien ne part (un macro-modèle n'a rien
    // dans l'éditeur), sinon le HTML à écrire avec la base d'après et ce qui s'écrit dans les modèles. À prendre dans le même bloc synchrone que la lecture du document, après le dernier `await`.
    // Les diapositives liées d'une présentation que seule elle a changées partent de même vers leur source (js/slide-links.js:prepareSend), dans le même lot.
    function linkedSendFor(isMacro) {
      if (isMacro) return null;
      const editor = EditorCore.getEditor();
      const tables = LinkedTable.prepareSend(editor);
      const slides = SlideLinks.prepareSend(editor, tables ? tables.doc : null);
      if (!tables || !slides) return tables || slides;
      return {
        html: slides.html,
        writes: tables.writes.concat(slides.writes),
        commit() { tables.commit(); slides.commit(); },
        announce() { tables.announce(); slides.announce(); },
      };
    }
    // Ce que ce widget vient de lire ou d'écrire du modèle `id` (le cache, à jour après une écriture) : une présentation ouverte ailleurs dont seules des diapositives à repère changent prend
    // l'envoi sans bandeau de conflit (js/slide-links.js:adopt).
    function noteKnownState(id) { SlideLinks.noteKnown(id == null ? null : Templates.byId(id)); }

    // Attend la fin du passage de l'enregistrement automatique en cours (aucun autre ne part tant que restoringVersion ou leavePromptOpen est vrai) : il écrirait sinon l'ancien écran après la
    // restauration, ou le texte que la question de départ demande d'abandonner. `limitMs` : la question de départ n'attend pas plus que cela un Grist qui ne répond pas.
    async function whenAutosaveTickDone(limitMs = AUTOSAVE_TICK_WATCHDOG_MS) {
      const giveUpAt = Date.now() + limitMs;
      while (persist.autosaveTickPending && Date.now() - persist.autosaveTickStartedAt < AUTOSAVE_TICK_WATCHDOG_MS && Date.now() < giveUpAt) await new Promise(resolve => setTimeout(resolve, 40));
    }

    // Enregistrement automatique
    // Enregistre le modèle en cours toutes les AUTOSAVE_INTERVAL_MS, mais seulement s'il y a eu une modification depuis le dernier enregistrement
    // (autosaveDirty). Un document qui n'est pas encore une ligne de la table (« Nouveau » de chaque type) n'attend pas ce passage ni un Enregistrer :
    // sa ligne naît à son premier geste (voir plus bas, « Un document neuf existe dès son premier geste »). Il réduit la fenêtre de perte en cas de
    // fermeture inattendue, sans remplacer Enregistrer, et la fenêtre de collision si quelqu'un modifie le même modèle en même temps.
    // Détection de conflit : à chaque vérification, le DateModif présent dans Grist est comparé à celui que ce widget a écrit en dernier
    // (autosaveLastKnownDateModif). Un écart révèle qu'une autre personne (ou un autre onglet) a enregistré ce modèle entre-temps : l'enregistrement
    // automatique se gèle (il n'écrase plus rien) et un bandeau propose de recharger. Un Enregistrer manuel reste possible pendant ce temps et tranche
    // en faveur de la version locale (cf. onSave) : un choix conscient, jamais fait à la place de la personne.
    const AUTOSAVE_INTERVAL_MS = 2500;
    // Au repos (rien à enregistrer), le passage ne relit la table des modèles que toutes les AUTOSAVE_IDLE_INTERVAL_MS : la relire en entier, contenus
    // compris (816 Ko pour 14 modèles avec images), toutes les 2,5 s pour n'y rien trouver chargerait Grist en continu. Dès qu'il y a quelque chose à
    // enregistrer, chaque passage relit avant d'écrire, comme toujours : la protection contre un écrasement ne change pas, seul un enregistrement fait
    // ailleurs pendant que rien ne bouge est signalé plus tard (15 s au plus, davantage pour une table lourde : voir plus bas).
    const AUTOSAVE_IDLE_INTERVAL_MS = 15000;
    // Une table des modèles lourde ne se relit pas à ce rythme : vingt modèles de 1,6 Mo (images comprises), relus quatre fois par minute,
    // c'étaient 118 Mo par minute pour ne rien trouver. L'attente suit le poids de la dernière lecture (Templates.getLoadedChars), une
    // milliseconde pour AUTOSAVE_IDLE_CHARS_PER_MS caractères (3 Mo : 30 s), sans dépasser AUTOSAVE_IDLE_MAX_INTERVAL_MS ; une table de moins de
    // 1,5 Mo garde ses 15 s.
    const AUTOSAVE_IDLE_MAX_INTERVAL_MS = 180000;
    const AUTOSAVE_IDLE_CHARS_PER_MS = 100;
    function autosaveIdleIntervalMs() {
      const byWeight = Math.ceil(Templates.getLoadedChars() / AUTOSAVE_IDLE_CHARS_PER_MS);
      return Math.min(AUTOSAVE_IDLE_MAX_INTERVAL_MS, Math.max(AUTOSAVE_IDLE_INTERVAL_MS, byWeight));
    }
    // Un modèle LOURD - une présentation de 30 Mo importée, ou un document plein de photos : son texte pèse des dizaines de millions de signes - ne s'enregistre pas toutes les 2,5 s. Chaque passage relit la
    // table des modèles, reconstruit le texte entier, l'écrit et relit sa date : plusieurs secondes de page prise (mesuré sur 150 diapositives de photos : 4 s sur 5), pendant lesquelles la frappe n'arrive plus et que
    // la mémoire de la page gonfle de plusieurs centaines de Mo. Un tel modèle laisse donc une milliseconde par millier de signes entre deux passages (8 s pour 8 millions de signes, 30 s au plus), et attend que la
    // personne ait cessé de taper (AUTOSAVE_QUIET_MS) tant que cela ne dure pas plus de AUTOSAVE_QUIET_MAX_DEFER_MS. Un modèle plus léger ne passe jamais par ici : son rythme (2,5 s) ne change pas.
    // LA PAUSE EST CELLE DE LA PERSONNE, pas seulement celle du texte (11/11, un PowerPoint de 29 Mo : « quand on déplace une diapo c'est full freeze pendant plusieurs secondes ») : le passage partait 1,5 s
    // après la dernière modification, donc au moment où la personne, sa diapositive déplacée, allait chercher la suivante à la souris. Tant que la souris bouge, qu'une touche s'enfonce ou que la molette
    // tourne, il attend (`lastInputAt`), dans la même limite. La relecture d'une table lourde au repos attend de même (heavyIdleReadMustWait) : elle tient la page autant qu'un passage qui écrit.
    const AUTOSAVE_HEAVY_CHARS = 8 * 1000 * 1000;
    const AUTOSAVE_HEAVY_CHARS_PER_MS = 1000;
    const AUTOSAVE_HEAVY_MAX_GAP_MS = 30000;
    const AUTOSAVE_QUIET_MS = 1500;
    const AUTOSAVE_QUIET_MAX_DEFER_MS = 45000;
    let typingDeferredSince = 0;
    let idleReadDeferredSince = 0;
    // Le dernier geste de la personne dans la page (souris, touche, molette), qu'il modifie le texte ou non.
    let lastInputAt = -Infinity;
    const noteInput = () => { lastInputAt = performance.now(); };
    ['pointermove', 'pointerdown', 'keydown', 'wheel'].forEach((type) => { window.addEventListener(type, noteInput, { capture: true, passive: true }); });
    const lastActivityAt = () => Math.max(persist.autosaveLastEditAt || -Infinity, lastInputAt);
    // Le poids du modèle ouvert : le texte que le cache de js/templates.js tient de lui (lu ou écrit par ce widget).
    function openModelChars() {
      const open = Templates.byId(Templates.getCurrentId());
      // Une entrée dont le texte n'est pas lu (lecture légère, js/templates.js : le modèle vient d'être changé ailleurs) pèse ce que la liste en a mesuré.
      if (open && open.chargee === false) return open.poids && open.poids.Content ? open.poids.Content : 0;
      return open && typeof open.contenu === 'string' ? open.contenu.length : 0;
    }
    // Ce passage doit-il attendre ? Seulement pour un modèle lourd à enregistrer : trop tôt après le passage précédent, ou la personne est en plein geste (un passage reporté trop longtemps part quand même).
    function heavyPassMustWait(now) {
      const chars = openModelChars();
      if (chars < AUTOSAVE_HEAVY_CHARS) { typingDeferredSince = 0; return false; }
      const gap = Math.min(AUTOSAVE_HEAVY_MAX_GAP_MS, Math.ceil(chars / AUTOSAVE_HEAVY_CHARS_PER_MS));
      if (now - persist.autosaveLastCheckAt < gap - AUTOSAVE_INTERVAL_MS / 2) return true;
      if (now - lastActivityAt() < AUTOSAVE_QUIET_MS) {
        if (!typingDeferredSince) typingDeferredSince = now;
        if (now - typingDeferredSince < AUTOSAVE_QUIET_MAX_DEFER_MS) return true;
      }
      typingDeferredSince = 0;
      return false;
    }
    // La relecture au repos d'une table lourde doit-elle attendre ? Tant que la personne est en plein geste, dans la même limite : rien n'est à enregistrer, seul un enregistrement fait ailleurs se voit un peu plus tard.
    function heavyIdleReadMustWait(now) {
      if (Templates.getLoadedChars() < AUTOSAVE_HEAVY_CHARS) { idleReadDeferredSince = 0; return false; }
      if (now - lastActivityAt() < AUTOSAVE_QUIET_MS) {
        if (!idleReadDeferredSince) idleReadDeferredSince = now;
        if (now - idleReadDeferredSince < AUTOSAVE_QUIET_MAX_DEFER_MS) return true;
      }
      idleReadDeferredSince = 0;
      return false;
    }
    // Rend la main au navigateur au milieu d'un passage lourd : le temps d'une image quand la page est visible (ce qui attendait - une touche, un clic, l'image elle-même - passe), jamais plus de 100 ms. Un
    // onglet caché ne peint rien et ralentit ses minuteries : le passage y continue sans pause, personne n'attend la page.
    function letPageBreathe() {
      if (document.hidden) return Promise.resolve();
      return new Promise((resolve) => {
        let done = false;
        const go = () => { if (!done) { done = true; resolve(); } };
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(go, 0));
        setTimeout(go, 100);
      });
    }
    const autosaveRefused = () => persist.autosaveRefusedEpoch === persist.autosaveEpoch;
    const AUTOSAVE_TICK_WATCHDOG_MS = 60000;

    // L'enregistrement automatique est coupé DOCUMENT PAR DOCUMENT (js/autosave-cut.js, demande du 04/12) : la coupure vaut pour le document que l'écran montre et pour cette session, un autre document garde
    // l'enregistrement automatique allumé, et au retour sur le document coupé une fenêtre propose de le réactiver (offerToReenable).
    function isAutosaveEnabled() {
      return AutosaveCut.isEnabled(Templates.getCurrentId(), persist.autosaveEpoch);
    }

    // Allume ou coupe l'enregistrement automatique du document de l'écran.
    function setAutosaveEnabled(enabled) {
      if (enabled) AutosaveCut.reenable(Templates.getCurrentId(), persist.autosaveEpoch);
      else AutosaveCut.cut(Templates.getCurrentId(), persist.autosaveEpoch);
    }

    // Aspect du bouton Enregistrer d'après ce réglage pour le document de l'écran : bleu et blanc enregistrement automatique allumé, noir et blanc coupé. Deux classes le disent :
    // celle du bouton, et celle de <html> (pp-autosave-off). Remise à l'heure au début d'init, à chaque clic de la ligne du menu, à chaque document chargé (resetAutosaveState : le
    // réglage change d'un document à l'autre) et quand l'espace de GFS arrive (PersonStore.onLoaded, dans init).
    function syncSaveButtonLook() {
      const off = !isAutosaveEnabled();
      document.documentElement.classList.toggle('pp-autosave-off', off);
      const saveBtn = document.getElementById('btn-save');
      if (saveBtn) saveBtn.classList.toggle('is-autosave-off', off);
      // La coche de la ligne du menu dit la même chose que le bouton, pour le document de l'écran (elle change d'un document à l'autre).
      const row = document.getElementById('v2-btn-autosave');
      if (row) row.setAttribute('aria-checked', off ? 'false' : 'true');
    }

    function markAutosaveDirty() { persist.autosaveEditVersion++; persist.autosaveLastEditAt = performance.now(); persist.autosaveDirty = true; persist.autosaveSettingsDirty = true; updateSaveStatus(); noteEdit(); }
    // Du texte tapé ici, ou reçu d'une autre personne de l'écriture en direct : à enregistrer, sans que ce soit un réglage de cette personne.
    function markTextDirty() { persist.autosaveEditVersion++; persist.autosaveLastEditAt = performance.now(); persist.autosaveDirty = true; updateSaveStatus(); noteEdit(); }
    // Une écriture vient de partir avec l'état de l'éditeur tel qu'il était à la version `editVersion` : ce qui a été tapé depuis reste « à
    // enregistrer » pour le passage suivant.
    function noteSaved(editVersion) { if (editVersion === persist.autosaveEditVersion) { persist.autosaveDirty = false; persist.autosaveSettingsDirty = false; } }

    // ---- Un document neuf existe dès son premier geste (consigne 120 de GFS ; guide des apps, règle 16 « Toujours enregistré »)
    // Un document qui n'est pas encore une ligne de la table (« Nouveau » de chaque type) ne reste jamais dans la seule mémoire de la page : Grist recharge la page quand il veut, et le texte tapé disparaissait avec elle
    // (le porteur en a perdu un, le 03/12). Sa ligne naît donc au PREMIER geste de la personne - un seul caractère tapé suffit, sans attendre le passage de 2,5 s -, sous un nom provisoire (js/main-save.js `provisionalName`),
    // et l'enregistrement automatique ci-dessous prend le relais. Le réglage « Enregistrement automatique » ne coupe jamais cette naissance : sans ligne il n'y a rien à protéger ni à rouvrir. Un document que personne
    // n'a touché ne laisse rien. « Importer » et « Depuis un modèle » arrivent avec leur contenu : leur ligne s'écrit à l'ouverture (js/main-import.js, js/template-gallery-modal.js) ; ce qui suit les réessaie si Grist la refuse.
    // Un GESTE est un évènement de la main de la personne dans cette page (clavier, saisie, collage, dépôt, souris), jamais un évènement fabriqué par un script : un document qui se charge, ou un script qui remplace le texte,
    // change l'éditeur sans que la personne ait rien écrit - cela ne fait pas naître de ligne. Compté depuis l'ouverture du document (persist.documentOpenedAt) : le clic qui l'a ouvert n'en est pas un.
    const GESTURE_EVENTS = ['keydown', 'beforeinput', 'input', 'paste', 'cut', 'drop', 'pointerdown', 'click', 'change'];
    let lastGestureAt = -Infinity;
    const noteGesture = (event) => { if (event.isTrusted) lastGestureAt = performance.now(); };
    GESTURE_EVENTS.forEach((type) => { window.addEventListener(type, noteGesture, { capture: true, passive: true }); });

    // Ce qui suit toute modification du document : un geste sur un document sans ligne en fait naître une ; une écriture qui a échoué se réessaie quand la personne continue.
    function noteEdit() {
      if (Templates.getCurrentId() == null) {
        const declined = persist.writeFailure && persist.writeFailure.kind === 'declined'; // la personne a refusé les tables : pas de question à chaque frappe
        if (!declined && lastGestureAt > persist.documentOpenedAt) persist.birthWanted = true;
        // Une écriture qui vient d'échouer ne repart pas à chaque frappe : ses réessais sont ceux d'`armWriteRetry` (1 s, 3 s, 8 s), la frappe ne fait que les relancer quand ils sont épuisés.
        if (persist.birthWanted && !declined && !persist.writeFailure) queueBirth();
      }
      if (persist.writeFailure) armWriteRetry(true);
    }

    // La naissance part APRÈS le gestionnaire du geste (le texte tapé est dans l'éditeur, le coin d'état dit déjà ce qu'il faut) ; une modification qui vient avec le chargement d'un autre document (sa remise à zéro,
    // resetAutosaveState, change `autosaveEpoch`) ne la déclenche pas.
    let birthQueued = false;
    function queueBirth() {
      if (birthQueued) return;
      birthQueued = true;
      const epoch = persist.autosaveEpoch;
      setTimeout(() => {
        birthQueued = false;
        if (epoch === persist.autosaveEpoch) birthIfNeeded();
      }, 0);
    }
    // Un document sans ligne que la personne a touché (ou dont l'écriture a échoué : elle se réessaie) et que rien n'empêche d'écrire.
    function needsBirth() {
      const declined = persist.writeFailure && persist.writeFailure.kind === 'declined';
      return (persist.birthWanted || !!persist.writeFailure) && !declined && persist.autosaveDirty && Templates.getCurrentId() == null && !isReadOnly()
        && getCurrentTypeModele() !== 'macro' && !PdfReading.isActive() && !ImportPlacing.isFilling() && !persist.restoringVersion;
    }
    // Pas pendant : la question de départ (elle écrit elle-même), un export, une écriture déjà en route (elle s'en charge), l'édition de l'en-tête ou du pied (écrire en sortirait la personne), le nom que la personne tape dans
    // le crayon (validé, il part avec la ligne : écrire à chaque lettre renommerait le champ sous ses doigts).
    function birthMayStart() {
      return needsBirth() && !persist.leavePromptOpen && !isExportRunning() && !saveIsRunning() && !persist.saveWaiting && !Editor.isEditingHeaderFooter()
        && !(templateNameInput && document.activeElement === templateNameInput);
    }
    async function birthIfNeeded() {
      if (!birthMayStart()) return;
      const epoch = persist.autosaveEpoch;
      try { await onSave(); }
      catch (e) {
        console.error('[main] la ligne du document neuf n’a pas pu être écrite', e);
        if (epoch === persist.autosaveEpoch) { setStatus(I18n.t('status.saveError'), true); noteWriteFailed('error', 'status.saveError'); }
      }
    }

    // Une écriture que Grist n'a pas faite (refusée, en panne, tables refusées) : le coin d'état dit « non enregistré » tant que ce qui est tapé n'est écrit nulle part, jamais en silence, et l'écriture se réessaie 1 s, 3 s, puis
    // 8 s après. Passé le troisième essai l'app n'insiste plus d'elle-même (un refus de Grist ne se lève pas en le redemandant toutes les 2,5 s) : la frappe suivante, « Réessayer » à la sortie ou un Enregistrer à la main
    // recommencent. Les tables refusées (`declined`) ne se réessaient pas toutes seules : la personne a dit non, et la question « Créer les tables » ne revient qu'à son prochain geste d'enregistrer.
    const WRITE_RETRY_DELAYS_MS = [1000, 3000, 8000];
    let writeRetryTimer = null;
    let writeRetryStep = 0;
    let writeRetryRunning = false;
    function noteWriteFailed(kind, key) {
      persist.writeFailure = { kind, key };
      // Un document sans ligne dont l'écriture a échoué reste « à enregistrer » même si rien n'a été tapé depuis (un fichier importé, un modèle de la galerie arrivent avec leur texte) : sans cela ni les essais ni
      // la question de départ ne sauraient qu'il n'est écrit nulle part.
      if (Templates.getCurrentId() == null) persist.autosaveDirty = true;
      if (kind !== 'declined') armWriteRetry(false);
    }
    function noteWritten() {
      persist.writeFailure = null;
      persist.birthWanted = false;
      stopWriteRetries();
    }
    function stopWriteRetries() {
      if (writeRetryTimer !== null) clearTimeout(writeRetryTimer);
      writeRetryTimer = null;
      writeRetryStep = 0;
    }
    // `again` : la personne vient de modifier le document alors que les essais étaient épuisés - ils recommencent.
    function armWriteRetry(again) {
      if (writeRetryTimer !== null || writeRetryRunning || !persist.writeFailure || persist.writeFailure.kind === 'declined') return;
      if (writeRetryStep >= WRITE_RETRY_DELAYS_MS.length) {
        if (!again) return;
        writeRetryStep = 0;
      }
      const epoch = persist.autosaveEpoch;
      writeRetryTimer = setTimeout(() => { writeRetryTimer = null; retryWrite(epoch); }, WRITE_RETRY_DELAYS_MS[writeRetryStep++]);
    }
    async function retryWrite(epoch) {
      if (epoch !== persist.autosaveEpoch || !persist.writeFailure || persist.writeFailure.kind === 'declined' || !persist.autosaveDirty) return;
      writeRetryRunning = true;
      try {
        persist.autosaveRefusedEpoch = -1; // le nouvel essai ne se laisse pas arrêter par le refus d'avant
        if (Templates.getCurrentId() == null) await birthIfNeeded();
        else if (isAutosaveEnabled()) await autosaveTick();
        else if (!saveIsRunning() && !persist.saveWaiting) await onSave(); // un Enregistrer à la main qui a échoué, l'enregistrement automatique étant coupé
      } catch (e) { console.error('[main] nouvel essai d’écriture : échec', e); }
      finally { writeRetryRunning = false; }
      // Un essai qui échoue de nouveau arme le suivant ; un essai qui n'a pas pu partir (un passage déjà en cours, un export) laisse les essais restants.
      if (persist.writeFailure && epoch === persist.autosaveEpoch) armWriteRetry(false);
    }

    function resetAutosaveState(tpl) {
      persist.autosaveEpoch++;
      persist.autosaveDirty = false;
      persist.autosaveSettingsDirty = false;
      persist.documentOpenedAt = performance.now();
      persist.birthWanted = false;
      persist.writeFailure = null;
      stopWriteRetries();
      persist.conflictDeferredFor = null;
      persist.autosaveLastKnownDateModif = tpl ? tpl.dateModif : null;
      SlideLinks.noteKnown(tpl);
      persist.autosaveLastCheckAt = performance.now();
      hideConflictBanner();
      noteDocumentOpened(tpl);
      syncSaveButtonLook();
      updateSaveStatus();
    }

    // Le document que l'écran vient de charger a-t-il été coupé « la dernière fois » ? (js/autosave-cut.js : une session d'avant, un F5, ou ce document avant que la personne n'aille ailleurs.) Il reste coupé, rien ne s'écrit
    // derrière la fenêtre, et la fenêtre propose de le réactiver - quand l'écran le permet (offerToReenable). Un document rechargé à la même place (le bandeau « modifié ailleurs », une version restaurée) n'est pas un retour.
    let lastOpenedId = null;
    let reenableAsk = null;               // la question à poser : { id }
    function noteDocumentOpened(tpl) {
      const id = tpl && tpl.id != null ? String(tpl.id) : null;
      const sameAsBefore = id !== null && id === lastOpenedId;
      lastOpenedId = id;
      if (id === null || sameAsBefore) return;
      AutosaveCut.init().then(() => {
        if (String(Templates.getCurrentId()) !== id || !AutosaveCut.wasCut(id)) return;
        AutosaveCut.hold(id);
        reenableAsk = { id };
        syncSaveButtonLook();
        updateSaveStatus();
        offerToReenable();
      }).catch(e => console.warn('[main] enregistrement automatique : mémoire de la coupure illisible', e));
    }
    const REENABLE_RETRY_MS = 600;
    const REENABLE_TRIES = 50;
    const aModalIsOpen = () => Array.from(document.querySelectorAll('.pp-modal')).some(overlay => getComputedStyle(overlay).display !== 'none');
    // « L'enregistrement automatique était coupé la dernière fois : le réactiver ? » Posée en Édition seulement (en Lecture rien ne s'enregistre : la question attend le passage en Édition, js/main.js `switchMode`),
    // pas par-dessus une autre fenêtre (la question de l'accord pour créer les tables, une question de départ : une demande de plus fermerait l'autre), et pas pour un document en lecture seule ni un macro-modèle.
    async function offerToReenable(tries = 0) {
      const ask = reenableAsk;
      if (!ask) return;
      const current = Templates.getCurrentId();
      if (current == null || String(current) !== ask.id || isReadOnly() || getCurrentTypeModele() === 'macro') { reenableAsk = null; return; }
      if (getCurrentMode() !== 'edit' || aModalIsOpen()) {
        if (tries < REENABLE_TRIES) setTimeout(() => offerToReenable(tries + 1), REENABLE_RETRY_MS);
        return;
      }
      reenableAsk = null;
      const name = (Templates.byId(current) || {}).nom || (templateNameInput && templateNameInput.value.trim()) || '';
      let again = false;
      try {
        again = await Dialogs.confirm({
          title: I18n.t('autosaveCut.title'),
          message: I18n.t(name ? 'autosaveCut.message' : 'autosaveCut.messageNoName', { name }),
          confirmLabel: I18n.t('autosaveCut.reenable'),
          cancelLabel: I18n.t('autosaveCut.keepOff'),
        });
      } catch (e) { console.warn('[main] enregistrement automatique : la question du retour a échoué', e); }
      if (String(Templates.getCurrentId()) !== ask.id) return;          // la personne est partie ailleurs pendant la question : rien à dire
      if (again) {
        AutosaveCut.reenable(current, persist.autosaveEpoch);
        setStatus(I18n.t('status.autosaveEnabled'));
      }
      syncSaveButtonLook();
      if (persist.autosaveDirty) updateSaveStatus();
    }
    // Un document qui attendait le passage en Édition pour poser sa question (js/main.js `switchMode`).
    const offerToReenableIfWaiting = () => { if (reenableAsk) offerToReenable(); };

    // Coin d'état de la barre d'outils (#status-msg, setStatus). Sans cette fonction, il garderait le dernier message (« Modèle enregistré. », « PDF
    // généré. », une erreur…) même après de nouvelles frappes jamais enregistrées, sans rien dire que ce message est devenu faux. Appelée après chaque
    // frappe (markAutosaveDirty) et après chaque enregistrement ou rechargement, elle fait dire au coin l'état actuel plutôt que le dernier événement :
    // « Enregistré à HH:MM » seulement quand tout ce qui a été tapé est en base, rien sinon (brouillon jamais enregistré, frappe en attente, conflit
    // non résolu) ; avec l'enregistrement automatique coupé, une frappe en attente le dit.
    function updateSaveStatus() {
      // Un PDF à l'écran (js/pdf-reading.js) n'a ni enregistrement ni modèle sans nom à signaler : le coin d'état dit le PDF.
      if (PdfReading.isActive()) { const pdf = PdfReading.info(); setStatus(I18n.t('pdf.status.opened', { name: pdf.name, n: pdf.pages })); return; }
      // Lecture seule (js/access-rights.js) : rien ne s'enregistre pour cette personne, « Enregistré à… » ou « modèle non enregistré » n'auraient pas
      // de sens.
      if (isReadOnly()) { setStatus(I18n.t('status.readOnly')); return; }
      // Une écriture que Grist n'a pas faite (refusée, en panne, tables refusées) : « non enregistré » tant que ce qui est tapé n'est écrit nulle part (consigne 120 de GFS), au lieu de se vider comme avant une écriture
      // qui va partir. Elle se réessaie (noteWriteFailed) ; le refus d'une règle d'accès s'y lit aussi, avec sa phrase.
      if (persist.autosaveDirty && persist.writeFailure) { setStatus(I18n.t(persist.writeFailure.key), true); return; }
      // Aucune ligne encore : un document neuf que personne n'a touché n'a rien à protéger (sa ligne naît à son premier geste, voir plus haut) : le coin reste vide.
      if (!Templates.getCurrentId()) { setStatus(''); return; }
      // Enregistrement automatique coupé (son réglage ne se voit plus que dans le menu d'Enregistrer) : rien ne partira tout seul, ce qui vient d'être
      // tapé n'est que dans l'éditeur, et le coin d'état le dit jusqu'au prochain Enregistrer. Seulement dans ce cas : avec l'enregistrement
      // automatique actif, le délai avant le passage suivant ne dure que 2,5 s et le coin reste vide. Avant le test de DateModif : un modèle sans date
      // connue doit pourtant le dire.
      if (persist.autosaveDirty && !persist.autosaveConflictActive && !isAutosaveEnabled()) {
        setStatus(I18n.t('status.unsavedChanges'));
        statusMsg.classList.add('is-unsaved');
        return;
      }
      if (!persist.autosaveLastKnownDateModif) { setStatus(''); return; }
      if (persist.autosaveDirty || persist.autosaveConflictActive) { setStatus(''); return; }
      setStatus(I18n.t('status.savedAt', { time: formatSaveTime(persist.autosaveLastKnownDateModif) }));
    }

    // autosaveLastKnownDateModif vient de Templates.save et loadAll, qui relisent DateModif par fetchTable : Grist rend une colonne DateTime en
    // secondes entières depuis l'epoch, jamais en millisecondes (dev-tests/grist-stub.js reproduit ce comportement), et non en chaîne ISO comme celle
    // qu'on envoie. new Date(secondes) les prendrait pour des millisecondes et afficherait une heure quasi figée.
    // Mais readBackDateModif (js/templates.js) retombe sur la chaîne ISO d'origine quand la relecture échoue : multipliée par 1000, elle donne NaN, et
    // new Date(NaN).toLocaleTimeString() renvoie « Invalid Date » sans lever (le catch ci-dessous ne l'attrape pas). Les deux représentations doivent
    // donc être gérées.
    function formatSaveTime(dateModif) {
      try {
        const modified = typeof dateModif === 'number' ? new Date(dateModif * 1000) : new Date(dateModif);
        if (isNaN(modified.getTime())) return '';
        return modified.toLocaleTimeString(I18n.getLang() === 'en' ? 'en-US' : 'fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      } catch (e) { return ''; }
    }

    function showConflictBanner(remoteTpl) {
      persist.autosaveConflictActive = true;
      persist.autosaveConflictTpl = remoteTpl;
      if (conflictBanner) conflictBanner.style.display = '';
    }

    function hideConflictBanner() {
      persist.autosaveConflictActive = false;
      persist.autosaveConflictTpl = null;
      if (conflictBanner) conflictBanner.style.display = 'none';
    }

    // Le modèle a-t-il été réécrit par quelqu'un d'autre ? Sa date dans Grist n'est ni celle que ce widget connaît (autosaveLastKnownDateModif) ni
    // celle de sa dernière écriture (Templates.lastWritten : un enregistrement fait par ce widget dont l'état d'ici n'est pas encore à jour, comme un
    // macro-modèle enregistré par sa fenêtre).
    function changedElsewhere(remoteTpl) {
      const known = persist.autosaveLastKnownDateModif;
      if (!remoteTpl || !known || !remoteTpl.dateModif) return false;
      if (Templates.sameDateModif(remoteTpl.dateModif, known)) return false;
      return !Templates.sameDateModif(remoteTpl.dateModif, Templates.lastWritten(remoteTpl.id));
    }

    // Le rapport de fluidité (js/perf-trace.js) range les lectures d'un passage : « repos » (rien à écrire : il compare seulement la date) ou « enregistrement » (il va écrire : `phaseName`, par défaut, pour qui lit avant
    // d'écrire un commentaire de la Lecture).
    const inPhase = (name, work) => (typeof PerfTrace !== 'undefined' && typeof PerfTrace.phase === 'function' ? PerfTrace.phase(name, work) : work());

    function readRemoteTemplate(id, epoch, phaseName) { return inPhase(phaseName || 'enregistrement', () => readRemoteTemplateNow(id, epoch)); }

    // Relit la ligne du modèle `id` et celles qu'il désigne (Templates.refreshRows : leurs numéros seuls quand la table est lue par la liste légère, la table des modèles entière sinon : une table peu lourde, un SQL refusé) et rend
    // { remoteTpl } (la ligne de `id`, absente si le modèle a été supprimé), ou null quand cette lecture ne prouve
    // rien : elle a croisé une écriture de CE widget (la lecture tombe entre l'écriture et la relecture de sa date, ou revient avec l'état d'avant :
    // Grist lent, cf. Templates.getWriteSeq), ou un autre modèle a été chargé pendant ce temps (la ligne relue n'est plus celle de l'écran). Une
    // lecture abandonnée ne perd rien : le passage suivant relit l'état d'alors. Lève si la lecture échoue.
    async function readRemoteTemplateNow(id, epoch) {
      if (Templates.isWriting()) return null;
      const seq = Templates.getWriteSeq();
      // Consigne 103 de GFS (demande 2) : la vérification de conflit lit la ligne du modèle ouvert et celles qu'il suit, pas la table (ses autres lignes n'ont rien à dire ici).
      const open = Templates.byId(id);
      const fresh = await Templates.refreshRows([id].concat(open ? Templates.referencedIds(open) : []));
      if (epoch !== persist.autosaveEpoch || seq !== Templates.getWriteSeq()) return null;
      let remoteTpl = fresh.find(t => String(t.id) === String(id));
      // Table lourde (liste légère, js/templates.js) : la ligne du modèle ouvert que la liste a rendue sans son texte est celle qui a changé ailleurs (la liste garde l'entrée lue quand la date est la même). Elle seule se lit en entier, par son numéro : le bandeau
      // « modifié ailleurs », « Recharger la dernière version » et l'adoption d'un repère de diapositive ont besoin de son texte. Une lecture qui n'aboutit pas ne prouve rien : le passage suivant relira.
      if (remoteTpl && remoteTpl.chargee === false) {
        if (!(await Templates.ensureLoaded([id], { fresh: true }))) return null;
        if (epoch !== persist.autosaveEpoch || seq !== Templates.getWriteSeq()) return null;
        remoteTpl = Templates.byId(id);
      }
      // Les modèles que ce document suit (le modèle Grille de ses tableaux liés, la source de ses diapositives liées) et qui ont changé ailleurs : lus avec lui, pour que le passage les fasse suivre AVANT d'écrire (followLinkedModels).
      // Sans eux, le document s'écrirait avec l'ancien tableau et le nouveau n'arriverait qu'après, dans un document que cette arrivée ne rend pas « à enregistrer ». Une lecture qui n'aboutit pas n'arrête rien : la synchro les relira.
      const followed = remoteTpl ? Templates.referencedIds(remoteTpl).filter((refId) => { const entry = Templates.byId(refId); return !!entry && entry.chargee === false; }) : [];
      if (followed.length) {
        await Templates.ensureLoaded(followed);
        if (epoch !== persist.autosaveEpoch || seq !== Templates.getWriteSeq()) return null;
      }
      return { remoteTpl };
    }

    // Un seul passage à la fois : avec Grist lent, un passage (relire la table, écrire, relire la date) dure plus que l'intervalle, et chaque passage
    // de plus s'empilerait, relisant la table pendant que le précédent écrit : jusqu'à trois écritures simultanées, et le faux conflit « modifié
    // ailleurs » que ce chevauchement produit chez une personne seule. Le passage suivant est simplement sauté : un passage lit l'état du moment, il
    // n'y a rien à rattraper.
    async function autosaveTick() {
      if (persist.autosaveTickPending && Date.now() - persist.autosaveTickStartedAt < AUTOSAVE_TICK_WATCHDOG_MS) return;
      persist.autosaveTickPending = true;
      persist.autosaveTickStartedAt = Date.now();
      const startedAt = persist.autosaveTickStartedAt;
      try { await runAutosaveTick(); }
      finally { if (persist.autosaveTickStartedAt === startedAt) persist.autosaveTickPending = false; }
    }

    // Les cas où un passage ne fait rien du tout, avant même de lire la table.
    function autosaveTickBlocked() {
      if (persist.leavePromptOpen || persist.restoringVersion) return true;
      if (ImportPlacing.isFilling()) return true; // un gros modèle se remplit par morceaux (js/main.js:fillOpenedPresentation) : l'éditeur n'a pas encore tout son texte, rien ne s'écrit avant la fin
      if (!isAutosaveEnabled()) return true;  // coupé par la personne (cf. wireSaveMenu) : ni vérification de conflit ni écriture en arrière-plan
      if (isExportRunning()) return true; // évite toute contention Grist avec un export en cours
      if (persist.autosaveConflictActive) return true; // gelé tant que l'utilisateur n'a pas choisi (recharger, ou Enregistrer manuellement pour garder sa version)
      // Écriture en direct : UNE personne enregistre le modèle pour tout le monde (js/live-entry.js) ; les autres n'écrivent que ce qui leur est propre (un réglage).
      if (LiveEntry.blocksAutosave(persist.autosaveSettingsDirty)) return true;
      return false;
    }

    // Ce qu'un passage écrit, une fois sûr qu'il y a quelque chose à écrire : le nom saisi et le genre du modèle. null : rien à écrire.
    function autosaveWriteTarget(remoteTpl) {
      // Un nom vidé dans le champ du crayon (pas encore validé) n'arrête pas l'écriture : le texte tapé ne reste pas dans la seule page ; le document garde le nom que son titre tient de la table (rien n'est renommé).
      const nom = (templateNameInput ? templateNameInput.value.trim() : '') || getTitleNameBase() || '';
      if (!nom) return null; // même garde que le bouton Enregistrer manuel
      // Un macro-modèle n'a rien dans l'éditeur (Editor.getHTML() est toujours vide, cf. loadMacroIntoEditor) : son Contenu est sa composition,
      // réécrite telle que Grist vient de la rendre (remoteTpl, relu plus haut). Sans cela, renommer le macro-modèle ou changer son nom de PDF ou ses
      // marges remplacerait sa composition par un paragraphe vide en moins de 3 s. Macro-modèle introuvable dans Grist (supprimé ailleurs) : rien n'est
      // écrit, jamais une composition inventée.
      const isMacro = getCurrentTypeModele() === 'macro';
      if (isMacro && !remoteTpl) return null;
      return { nom, isMacro };
    }

    // L'écriture d'un passage. `epoch` : le modèle choisi quand le passage a commencé ; `editVersion` : l'état de l'édition lu avant de lire quoi que ce
    // soit.
    async function writeAutosave(id, { nom, isMacro }, remoteTpl, epoch, editVersion, synced) {
      try {
        const suiviModifications = isMacro ? null : await Editor.getSuiviModificationsForSave();
        // Un modèle lourd : la table qui vient d'arriver a tenu la page (des dizaines de Mo reçus), écrire le texte et l'envoyer la tiendra encore. Entre les deux, le navigateur reprend la main : la page
        // ne reste jamais prise d'un seul tenant. Ce qui est tapé pendant ce temps part avec ce passage (le texte se lit après) et reste « à enregistrer » pour le suivant (`editVersion` date d'avant).
        if (!isMacro && openModelChars() >= AUTOSAVE_HEAVY_CHARS) await letPageBreathe();
        // un autre modèle a été choisi pendant l'attente de l'identification : l'éditeur n'est plus celui dont `id` est la ligne (cf. onSave)
        if (epoch !== persist.autosaveEpoch) return;
        // La question « Enregistrer / Abandonner / Annuler » s'est ouverte depuis le départ de ce passage (leavePromptOpen n'est regardé qu'au départ) : rien n'est écrit, ce qui attend reste à demander,
        // et le passage suivant l'écrira si la personne reste.
        if (persist.leavePromptOpen) return;
        // Les modèles viennent d'être relus par ce passage : les tableaux liés que le document a changé et pas leur modèle partent dans le même lot que sa ligne.
        const send = linkedSendFor(isMacro);
        const token = isMacro ? null : LiveEntry.saveToken(); // l'état du texte juste avant qu'il soit lu (écriture en direct)
        const contenu = isMacro ? remoteTpl.contenu : (send ? send.html : Editor.getHTML());
        const { dateModif } = await saveScreenAs(id, nom, suiviModifications, contenu, send ? send.writes : null);
        LiveEntry.published(token, dateModif);
        // Un autre modèle chargé pendant l'écriture (autosaveEpoch) a son propre état : rien de ceci ne lui appartient.
        if (epoch === persist.autosaveEpoch) {
          persist.autosaveLastKnownDateModif = dateModif;
          noteSaved(editVersion);
          noteWritten();
          if (send) send.commit();
          noteKnownState(id);
          updateSaveStatus();
          LinkedTable.tell(synced, send); // « Enregistré à… » ne doit pas effacer ce que la synchro et l'envoi viennent de dire
        }
      } catch (e) {
        // Un refus de Grist (règle d'accès) n'est pas une panne : redemander la même écriture ne passe pas tout de suite, mais Grist peut changer d'avis (les droits de la personne, un document rouvert) : le passage de 2,5 s s'arrête
        // pour ce modèle (autosaveRefusedEpoch : il ne relirait la table que pour se faire refuser de nouveau), l'écriture se réessaie 1 s, 3 s puis 8 s après (noteWriteFailed), et le coin d'état dit « non enregistré » jusque-là.
        // Un modèle chargé pendant l'écriture (autosaveEpoch) n'est pas celui qui a été refusé : ni arrêt ni message pour lui.
        if (GristAPI.isAccessRefusal(e)) {
          console.warn('[main] auto-save : Grist refuse l’écriture (règle d’accès)', e);
          if (epoch === persist.autosaveEpoch) {
            persist.autosaveRefusedEpoch = epoch;
            const structure = GristAPI.refusalKind(e) === 'structure';
            const key = structure ? 'status.saveRefusedStructure' : 'status.saveRefused';
            setStatus(I18n.t(key), true);
            noteWriteFailed(structure ? 'structure' : 'refused', key);
          }
          return;
        }
        console.error('[main] auto-save : échec d’enregistrement', e);
        // autosaveDirty reste vrai : retenté au passage suivant (et aux essais à 1 s, 3 s, 8 s). Affiché, pas seulement journalisé : un échec répété doit se voir dans le coin d'état
        // plutôt que de laisser croire que tout est enregistré.
        setStatus(I18n.t('status.autosaveError'), true);
        if (epoch === persist.autosaveEpoch) noteWriteFailed('error', 'status.autosaveError');
      }
    }

    async function runAutosaveTick() {
      // Un document neuf que la personne a touché : sa ligne naît, réglage « Enregistrement automatique » coupé ou non (voir « Un document neuf existe dès son premier geste ») ; jamais touché : rien. Une naissance qui a
      // échoué n'est PAS redemandée par le passage (toutes les 2,5 s) : ses réessais sont ceux de `armWriteRetry` (1 s, 3 s, 8 s, puis la frappe suivante), comme pour un document qui a déjà sa ligne (autosaveRefused).
      if (Templates.getCurrentId() == null) { if (!persist.writeFailure) await birthIfNeeded(); return; }
      if (autosaveTickBlocked()) return;
      const id = Templates.getCurrentId();
      // Au repos, une lecture toutes les autosaveIdleIntervalMs(), à une demi-période près (un passage un peu en avance lit déjà, au lieu de
      // repousser la lecture d'une période de plus).
      const checkStartedAt = performance.now();
      // Un modèle que Grist a refusé d'écrire (autosaveRefused) attend comme un modèle au repos : ce qui est tapé ne peut pas partir, le relire à chaque passage ne servirait qu'à charger Grist.
      if ((!persist.autosaveDirty || autosaveRefused()) && checkStartedAt - persist.autosaveLastCheckAt < autosaveIdleIntervalMs() - AUTOSAVE_INTERVAL_MS / 2) return;
      if (persist.autosaveDirty && !autosaveRefused() && heavyPassMustWait(checkStartedAt)) return; // un modèle lourd : espacé, et pas pendant un geste (voir AUTOSAVE_HEAVY_CHARS)
      if ((!persist.autosaveDirty || autosaveRefused()) && heavyIdleReadMustWait(checkStartedAt)) return; // une table lourde au repos : sa relecture attend aussi la fin du geste
      const epoch = persist.autosaveEpoch;
      let remote;
      // Le passage fait suivre les modèles qu'il lit (followLinkedModels, plus bas) et redit ce que la synchro a appris après l'écriture : leur arrivée ne les fait pas suivre à part (persist.followHeld, js/main.js).
      persist.followHeld++;
      try { remote = await readRemoteTemplate(id, epoch, persist.autosaveDirty && !autosaveRefused() ? 'enregistrement' : 'repos'); }
      catch (e) { console.error('[main] auto-save : vérification de conflit impossible', e); return; }
      finally { persist.followHeld--; }
      if (!remote) return; // lecture sans valeur (cf. readRemoteTemplate) : rien à comparer ce coup-ci, le passage suivant relira
      persist.autosaveLastCheckAt = checkStartedAt;
      adoptTableName(); // un nom donné ailleurs depuis l'ouverture (GFS) : le titre le prend avant que ce passage n'écrive
      TemplateNotice.sync(); // et une notice changée ailleurs : son bandeau reparaît (js/template-notice.js)
      const remoteTpl = remote.remoteTpl;
      if (changedElsewhere(remoteTpl)) {
        // Une personne du direct vient d'enregistrer : sa date est annoncée dans la seconde (adoptLiveSave), le conflit n'est dit qu'au passage d'après, une fois par date inconnue. Le passage suivant relit.
        const seen = String(remoteTpl.dateModif);
        if (LiveEntry.expectsAnnouncement() && persist.conflictDeferredFor !== seen) { persist.conflictDeferredFor = seen; persist.autosaveLastCheckAt = -Infinity; return; }
        // Une présentation dont seules des diapositives à repère ont changé (l'envoi d'une présentation qui les a importées) les prend sans bandeau : sa date devient celle que ce widget connaît, et
        // ce qui était à enregistrer l'est toujours (js/slide-links.js:adopt).
        if (!SlideLinks.adopt(EditorCore.getEditor(), remoteTpl)) { showConflictBanner(remoteTpl); return; }
        persist.autosaveLastKnownDateModif = remoteTpl.dateModif;
      }
      // Les modèles viennent d'être relus : les tableaux liés du document suivent les leurs, document modifié ou non, en lecture seule aussi (rien n'est écrit).
      const synced = followLinkedModels();
      if (!persist.autosaveDirty) return;
      if (autosaveRefused()) return; // Grist a refusé d'écrire dans ce modèle : rien ne repart tout seul (autosaveRefusedEpoch)
      // Lecture seule : la vérification de conflit ci-dessus garde son bandeau (le modèle a changé ailleurs), mais rien n'est écrit. Un commentaire
      // posé en Lecture passe par saveReaderCommentAnchors, jamais par ici.
      if (isReadOnly()) return;
      // getHTML() renverrait le fragment d'en-tête ou de pied chargé, pas le document principal (cf. header-footer-preview.js) : on saute ce passage
      // plutôt que de forcer la sortie de ce mode toutes les 2 à 3 s, bien plus gênant que d'attendre le suivant.
      if (Editor.isEditingHeaderFooter()) return;
      const editVersion = persist.autosaveEditVersion; // Avant de lire quoi que ce soit : ce qui est modifié après reste « à enregistrer » (cf. noteSaved)
      const target = autosaveWriteTarget(remoteTpl);
      if (target) await writeAutosave(id, target, remoteTpl, epoch, editVersion, synced);
    }

    function startAutosaveLoop() {
      if (persist.autosaveTimer) return;
      persist.autosaveTimer = setInterval(autosaveTick, AUTOSAVE_INTERVAL_MS);
    }

    function wireAutosaveConflictBanner() {
      if (!conflictReloadBtn) return;
      conflictReloadBtn.addEventListener('click', () => {
        if (!persist.autosaveConflictTpl) return;
        const tpl = persist.autosaveConflictTpl;
        loadTemplateIntoEditor(tpl);
        refreshTemplateList();
        setStatus(I18n.t('status.autosaveConflictReloaded'));
      });
    }

    return {
      AUTOSAVE_TICK_WATCHDOG_MS, changedElsewhere, hideConflictBanner, isAutosaveEnabled, linkedSendFor, markAutosaveDirty,
      markTextDirty, noteKnownState, noteSaved, noteWriteFailed, noteWritten, offerToReenableIfWaiting, readRemoteTemplate, resetAutosaveState, saveScreenAs, setAutosaveEnabled, showConflictBanner,
      startAutosaveLoop, syncSaveButtonLook, updateSaveStatus, whenAutosaveTickDone, wireAutosaveConflictBanner,
    };
  }

  return { create };
})();
