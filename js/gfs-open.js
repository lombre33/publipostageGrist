// Ce que l'app fait d'une ouverture que GFS (Grist Factory Suite) lui demande - consigne GFS 010 : le modèle que GFS désigne s'ouvre, et le coin d'état dit pourquoi ; consigne 014 : « Nouveau » ouvre un modèle
// vierge du type demandé ; consigne 035 : « Nouveau > Importer » donne à l'app le fichier que GFS a fait choisir, et l'app l'importe ; consigne 075 : « Nouveau > Depuis un modèle » donne l'identifiant d'un modèle de départ, et l'app l'ouvre. L'ouverture n'écrit ni le modèle de la vue (`modeleDeLaVue`), ni le ★, ni
// aucun réglage, ni aucune ligne de `Publipostage_Templates` pour une ouverture ordinaire (consigne 120 : un « Nouveau » vierge naît au premier geste de la personne, js/main-autosave.js `birthIfNeeded`, et tant qu'elle n'y touche pas il ne laisse rien ; un fichier importé et un modèle de départ sont écrits dès l'ouverture) - la personne n'a pas d'« Enregistrer » à faire dans Grist.
//  - Au démarrage, l'`ouverture` du contexte (GfsLink.opening) passe avant l'ordre habituel de js/main.js (la ligne, le modèle de la vue, le ★). Sans modèle qui s'ouvre - rien demandé, introuvable, ou d'un type que la
//    garde « type inconnu » ne laisse pas ouvrir - l'ordre habituel reste, sans message d'erreur. « Nouveau » (pas de fichier, un `type`) ouvre à la place de cet ordre un modèle vierge de ce type : document, grille, email,
//    présentation (si GFS dit l'extension « diapositives » active) ; le macro-modèle n'a rien à charger, il ouvre son écran de composition, vide, par-dessus le modèle habituel, comme son bouton. Un `type` absent, que la garde
//    refuse, ou un document en lecture seule : l'ordre habituel. `dossier` (« Mes fichiers » de GFS : le dossier où la personne a cliqué « Nouveau », 20/11) est lu : le document y est rangé quand sa ligne naît, à son premier geste (le rangement de l'app est dans `Publipostage_TemplatePreferences`, la ligne de la personne s'écrit avec celle du document, js/templates.js `onCreated`) ;
//    rien n'est écrit à l'ouverture, un document que personne n'a touché ne laisse rien, et le dossier ne vaut que pour ce document (js/main.js `loadTemplateIntoEditor` l'oublie). Un fichier importé, déjà enregistré, y est rangé à la fin de l'import. Un `dossier` vide ou fait d'espaces : la racine.
//    Une ouverture de raison `importer` porte `importation: { valeur: 'excel' | 'markdown' | 'html' | 'powerpoint' | 'word' | 'opendocument', fichier: File }` (GFS a ouvert le sélecteur de fichier lui-même, le cadre isolé de l'app n'a pas le geste de la
//    personne, et ne donne le fichier qu'une fois) : ce n'est jamais un « Nouveau » du type, ni un modèle à ouvrir. La valeur désigne l'import du menu « + » (js/main.js `importFileFromGfs` : un classeur Excel, un
//    Markdown, une page HTML ou son archive ZIP, un PowerPoint, un Word, un OpenDocument), qui lit le fichier reçu à la place de celui du sélecteur, avec les mêmes refus, les mêmes phrases du coin d'état et la même question « Enregistrer / Abandonner / Annuler » après une lecture
//    réussie ; le résultat est un document ENREGISTRÉ dans Grist sous le nom du fichier (js/main-import.js `saveImportedDocument`, 20/11 : une ligne de `Publipostage_Templates` est écrite à l'import, « nom (2) » si le nom est pris). Une valeur inconnue, une importation illisible (js/gfs-link.js ne la garde que bien formée), un fichier refusé, une personne qui annule ou
//    un document en lecture seule : rien n'est ouvert, et jamais un modèle vierge à la place (il ferait perdre le fichier sans un mot). Au démarrage, l'ordre habituel ouvre d'abord son modèle et « Widget prêt. » se
//    dit, puis l'import suit (avant les appels `ouvrir` qui attendaient) : ses phrases du coin d'état ne sont pas recouvertes par celle du démarrage et les erreurs de lecture restent à l'écran.
//    Une ouverture de raison `importer-en-coulisse` (consigne 111, un fichier déposé dans l'explorateur de GFS ; même `importation`) est un import SANS RIEN MONTRER : l'app, cachée derrière l'explorateur, lit le fichier par les lectures du menu « + » et
//    ENREGISTRE le modèle (js/main-import.js `importQuietly`, sous le nom du fichier sans sa terminaison, « nom (2) » si le nom est pris), sans fenêtre, sans phrase du coin d'état, sans focus, SANS TOUCHER au modèle ouvert (même modifié : aucune question « Enregistrer / Abandonner / Annuler »,
//    ni `saveBeforeLeaving`, ni changement de modèle courant : il reste ouvert et intact). `{ ouvert: true }` quand la ligne du modèle est écrite (GFS reconnaît le premier ajout à la table des documents ; le dossier de la personne s'écrit après, par `fileQuietly`), `{ ouvert: false, raison }` quand le
//    fichier est refusé - rien n'est alors écrit, et la `raison` est la phrase que l'écran aurait dite (consigne 142 de GFS : fichier vide, illisible, protégé, trop lourd, feuille trop grande...), dans la langue de l'interface, en texte, sur une ligne de 240 signes au plus (js/gfs-link.js). Ce n'est jamais un « Nouveau » du type (`fichier: null` et un `type` : un vierge s'ouvrirait et GFS entendrait « ouvert »), ni le modèle d'un fichier, ni un « Importer » qui pose la question d'enregistrement ; une `importation` illisible ne donne rien, `false`. Même demandée au démarrage.
//    Les tables du widget qu'un document neuf n'a pas encore : l'app ne pose pas SA question (personne ne la verrait), c'est GFS qui demande (« Créer des tables pour importer ce fichier ? », contrats 5.4, point 1) devant le premier lot qui crée une table, et la personne qui refuse reçoit de lui
//    `GFS_ANNULE` : rien n'est écrit, la réponse est `{ ouvert: false }` (js/grist-api.js `delegateTableConsent`, `isHostDeclined`). Les tables des fils d'un Word et du rangement en dossier sont créées AVANT la ligne du modèle (js/main-import.js) : un refus ne laisse jamais un modèle écrit sans elles.
//    La fenêtre « Mise à jour des noms de vos tables » (js/names-update.js, kit) ne s'ouvre JAMAIS derrière l'explorateur (consigne 117, contrats 5.4 point 1 : une app en coulisse ne montre ni fenêtre ni message) : dès qu'un import en coulisse est annoncé - par l'appel, par le
//    contexte - et jusqu'à ce que GFS montre l'app (la page reprend le clavier : l'événement `focus`), elle reste fermée (js/gfs-link.js `behind`, js/schema-columns.js) et rien ne se renomme sans elle. Un document dont une table du widget porte son nom d'avant et dont la personne peut en demander la mise
//    à jour n'a donc pas ses noms à jour : l'import répond `{ ouvert: false, raison }` tout de suite, sans rien écrire (`SchemaColumns.namesUpdateDue`) ; la fenêtre s'offre à la personne dès qu'elle montre l'app. Pour qui ne peut pas la faire (pas propriétaire, lecture seule), l'import suit les noms que le document a, comme « Importer ».
//    Une ouverture de raison `lire` porte `lecture: { id, fichier: File }` (consigne 040 : GFS garde le PDF, le télécharge lui-même et le donne, une seule fois) : ce n'est jamais un « Nouveau » du type, ni un
//    modèle à ouvrir, ni l'ordre habituel qui prend sa place (le PDF serait perdu sans un mot). Le PDF se lit par js/pdf-reading.js (hook `readPdf` de js/main.js, extension « lecture-pdf ») dans le mode Lecture ;
//    la question « Enregistrer / Abandonner / Annuler » d'un modèle modifié se pose avant de le quitter, après la lecture du PDF (un PDF illisible ne coûte rien). Une ouverture `lire` sans `lecture` bien formée
//    (js/gfs-link.js ne la garde que bien formée) n'ouvre rien, et jamais un modèle vierge à la place. Au démarrage (30/11) : l'extension et le PDF se préparent PENDANT que l'éditeur se charge (js/pdf-reading.js `prefetch`) ; seuls les réglages du document se lisent (js/early-open.js, plan « pdf »), aucun modèle ne s'ouvre avant le PDF - un document vierge est dessous -,
//    « Widget prêt. » se dit, puis le PDF s'ouvre (avant les appels `ouvrir` qui attendaient) et la table entière se lit après lui. Un PDF qui ne s'ouvre pas laisse le modèle habituel (celui de la ligne, de la vue, le ★), ouvert après coup, et le coin d'état dit pourquoi ; au moindre doute
//    (réglages illisibles...), l'ordre d'avant : le modèle habituel d'abord, puis le PDF qui le remplace.
//    Une ouverture de raison `modele` porte `modele: { id }` (consigne 075, « Nouveau > Depuis un modèle » : la personne a choisi un modèle de départ dans la fenêtre de GFS, parmi le catalogue `modeles/modeles.json` de l'app) : c'est
//    un document NEUF fait d'après la galerie de l'app (js/template-gallery-modal.js `openFromGfs`), comme un « Nouveau » vierge qui aurait déjà son texte, ÉCRIT dès l'ouverture sous le nom de la galerie (consigne GFS 120 :
//    plus aucun texte qui n'existe que dans la page) - ni le modèle d'un fichier, ni un « Nouveau » du type, ni l'ordre habituel qui prend sa place, même quand `modele` est illisible (js/gfs-link.js ne le garde que bien formé).
//    Une écriture que Grist refuse se dit dans le coin d'état et se réessaie (js/main-autosave.js) ; un modèle qui vient avec ses tables ne les crée qu'après la demande d'accord habituelle de la galerie, et un refus ou « Annuler »
//    laisse tout en place. Un `id` que la galerie ne connaît pas, un `type` que la garde « type inconnu » refuse, une présentation
//    sans l'extension « diapositives », un modèle illisible, une personne qui annule ou un document en lecture seule : rien n'est ouvert, jamais un modèle vierge à la place. Au démarrage, comme l'import : l'ordre habituel
//    ouvre son modèle, « Widget prêt. » se dit, puis le modèle de départ le remplace (avant les appels `ouvrir` qui attendaient).
//    Dans l'app DÉJÀ OUVERTE, « Importer » et « Depuis un modèle » RÉPONDENT D'ABORD et écrivent ensuite (consigne 120, rejeu du laboratoire de GFS, 03/12) : GFS ne retient comme « le fichier ouvert » - et ne range dans le dossier de la personne - que la première ligne
//    que l'app écrit APRÈS avoir reçu la réponse à `ouvrir` ; une ligne écrite avant elle est pour lui un fichier de plus, et la page rechargée rouvrirait l'explorateur au lieu de ce document. Le document neuf est donc à l'écran, la réponse `{ ouvert: true }` part,
//    puis sa ligne s'écrit (`documentShown`, appelé juste avant l'écriture par js/main-import.js `saveImportedDocument` et js/template-gallery-modal.js `openFromGfs`) ; l'ouverture n'est finie, et l'appel suivant ne commence, qu'après cette écriture et les comptes rendus
//    que l'import peut poser. Au démarrage (aucun appel n'attend) rien ne change : l'ouverture voyage dans le contexte, GFS la connaît avant que l'app écrive. Le dossier du modèle de départ se range une fois sa ligne écrite (ou avec elle, si Grist l'a d'abord refusée).
//  - L'app déjà ouverte reçoit l'appel `ouvrir` (GfsLink.onOpen) : un à la fois, après la fin du démarrage, par le chemin du sélecteur de modèles - donc avec sa question « Enregistrer / Abandonner /
//    Annuler » quand des modifications attendent encore (voir plus bas ce que l'enregistrement automatique allumé en a déjà enregistré). Pour « Nouveau », par celui du bouton « Nouveau » du même type (js/main.js `openBlankOfType`), question comprise. GFS reçoit `{ ouvert }` : vrai quand le modèle
//    demandé (ou importé) est ouvert à la fin (c'était déjà lui : rien ne change, rien n'est dit ; un modèle vierge : à l'écran, sans phrase dans le coin d'état, et sans ligne tant que la personne n'y touche pas ; un macro-modèle : son écran de composition est
//    ouvert), faux si la personne annule, si le modèle est introuvable ou refusé par la garde, si le type demandé est refusé, si le fichier à importer est refusé, ou si le document est en lecture seule. Pas de délai : la personne peut prendre son temps.
//    Avant de quitter le modèle à l'écran pour celui-là (un modèle, un vierge, un import, un PDF), ce qui attend d'être enregistré l'est (consigne GFS 047, hook `saveBeforeLeaving`) : sans question quand l'enregistrement
//    automatique est allumé, la personne ayant dit en l'allumant qu'elle veut que l'app enregistre ; la question ci-dessus ne reste que pour ce que l'app ne peut pas décider seule (js/main.js `saveBeforeGfsLeaves` :
//    enregistrement automatique coupé sur un document déjà écrit, modèle changé ailleurs, écriture que Grist refuse : un document neuf, lui, est toujours écrit). Un appel qui n'ouvre rien (déjà ouvert, introuvable, refusé) n'enregistre rien de plus que ne le ferait l'enregistrement automatique.
//  - L'app reçoit aussi l'appel `fermer { raison }` (GfsLink.onClose, consigne 047) : GFS va détruire son cadre pour laisser la place à une autre app ou au fichier d'une autre app, et attend `{ ferme }`. L'app répond d'après
//    l'état de ses données (js/main.js `leaveForGfs`) : rien n'attend, ou tout a été enregistré (l'app écrit d'abord ce qui attend et attend l'écriture déjà en route, consigne 120) : vrai, sans question ; sinon sa question
//    (« Enregistrer / Ne pas enregistrer / Annuler » quand l'app ne décide pas seule ; « Quitter sans enregistrer / Réessayer » quand Grist n'a pas écrit) : « Annuler » ou Échap : faux, tout reste en place. Elle ne se ferme pas d'elle-même et ne répond jamais vrai avant d'avoir fini d'écrire. La réponse ne dépend ni de la raison ni du démarrage : un `fermer` reçu avant
//    l'inscription attend `init`, un autre pendant que le démarrage s'achève trouve un modèle sans rien à enregistrer.
// Seule (adresse sans `gfs=`), GfsLink ne rend aucune ouverture et n'appelle jamais : l'ordre d'arrivée est celui d'avant. Ce fichier n'écrit ni n'écoute aucun message : tout passe par js/gfs-link.js.
//   GfsOpen.init({ openTemplate(id) -> Promise<bool>, ensureRow?(id, type) -> Promise<bool> (la ligne d'un autre document est dans le cache sans la liste entière), openBlank(type) -> Promise<bool>, importFile(valeur, fichier) -> Promise<bool>, importQuietly(valeur, fichier, dossier, refused(phrase)) -> Promise<id | null>, readPdf(lecture) -> Promise<bool>, readPdfAtStartup?(lecture) -> Promise<bool>,
//                  openModel(id) -> Promise<bool>, say(text), saveBeforeLeaving() -> Promise, hasUnsavedEdits?() -> bool, leave(raison) -> Promise<bool>, file(id, dossier) -> Promise, fileQuietly(id, dossier) -> Promise })  s'inscrit aux appels `ouvrir` et `fermer` ;
//                                                                                                       `openTemplate` rend vrai si le modèle est ouvert à la fin, `openBlank` si le modèle vierge de ce type l'est,
//                                                                                                       `importFile` si le modèle importé de ce fichier l'est, `importQuietly` l'identifiant du modèle que l'import en coulisse a enregistré (null : refusé, rien d'écrit, après avoir dit la phrase du refus à `refused`),
//                                                                                                       `readPdf` si le PDF (`lecture`) est lu à l'écran,
//                                                                                                       `openModel` si le modèle de départ de ce catalogue (`modele.id`) est à l'écran et sa ligne écrite,
//                                                                                                       `say` écrit dans le coin d'état, `saveBeforeLeaving` enregistre ce qui attend avant qu'un autre fichier
//                                                                                                       s'ouvre (sans rien poser comme question), `hasUnsavedEdits` dit si des modifications attendent encore (« Nouveau » : l'écran d'attente se retire alors avant la question), `leave` répond à `fermer` : vrai si l'app peut laisser la place
//   GfsOpen.startupTemplateId() -> Promise<id | null>               à attendre avant de choisir le modèle de départ
//   GfsOpen.startupBlankType() -> Promise<type | null>              le type du modèle vierge que « Nouveau » demande au démarrage, ou null : à attendre de même
//   GfsOpen.startupReading() -> lecture | null                      le PDF que l'ouverture du démarrage demande de lire (après GfsLink.ready), pour le préparer pendant que l'éditeur se charge
//   GfsOpen.takeFolder() -> dossier ('' : aucun)                    le dossier que GFS a donné à la création en attente, une seule fois : js/main.js l'appelle à la naissance de la ligne du modèle (Templates.onCreated)
//   GfsOpen.forgetFolder()                                          l'oublie : un autre document s'ouvre, le dossier ne vaut que pour celui que GFS a demandé
//   GfsOpen.documentShown() -> Promise                              le document neuf d'un « Importer » ou d'un « Depuis un modèle » est à l'écran : répond à l'appel `ouvrir` qui l'attend (`{ ouvert: true }`), et rend la main une fois la réponse partie, juste avant la
//                                                                   première écriture de sa ligne ; rend aussitôt quand aucun appel n'attend (démarrage, import du menu « + », dépôt)
//   GfsOpen.startupDone() / startupFailed()                         la fin du démarrage : dit pourquoi le modèle s'est ouvert, lance l'import que l'ouverture demandait ; libère (ou refuse) les appels `ouvrir` qui attendaient
//   GfsOpen.whenStarted() -> Promise<bool>                          la fin du démarrage (vrai : fini, faux : échoué) : l'appel `fabriquer` (js/gfs-fabricate.js) l'attend comme l'appel `ouvrir`
const GfsOpen = (function () {
  // La raison de l'ouverture (contrats 5.2, point 3) -> la clé de sa phrase (js/i18n.js). Une raison que l'app ne connaît pas n'affiche rien ; « nouveau » non plus : le coin d'état d'un modèle vierge reste vide
  // (l'avertissement « modèle non enregistré » n'existe plus depuis la consigne 120 : la ligne naît au premier geste).
  const REASON_TEXT = new Map([['explorateur', 'status.openedFromExplorer']]);

  let hooks = null;
  // Le dossier que GFS a donné à la création en attente (« Nouveau », « Nouveau > Depuis un modèle »), normalisé : '' sans dossier. Pris par js/main.js à la naissance de la ligne du modèle (takeFolder), oublié dès qu'un
  // autre document s'ouvre (forgetFolder). Un chemin d'ESPACE (« Espaces/… », consigne 096 de GFS) n'est jamais gardé : le rangement de la personne n'en reçoit pas, le document reste à la racine et rien n'est écrit
  // (TemplatePreferences.isSpacePath).
  let pendingFolder = '';
  const folderOf = opening => {
    const folder = (opening && typeof TemplatePreferences !== 'undefined' ? TemplatePreferences.normalizeFolderPath(opening.dossier) : '') || '';
    return folder && !TemplatePreferences.isSpacePath(folder) ? folder : '';
  };
  function takeFolder() { const folder = pendingFolder; pendingFolder = ''; return folder; }
  function forgetFolder() { pendingFolder = ''; }
  let startupReason = '';    // la raison de l'ouverture du démarrage, dite quand le coin d'état a fini de dire « Widget prêt. »
  let queue = Promise.resolve();
  let startupTask = Promise.resolve();   // l'import ou la lecture de PDF que l'ouverture du démarrage demande, lancé par startupDone : les appels `ouvrir` qui attendaient passent après lui
  let settleStarted;
  // Vraie quand le démarrage est fini, fausse quand il a échoué : un appel `ouvrir` reçu avant attend cette fin.
  const started = new Promise((resolve) => { settleStarted = resolve; });

  // « Répondre d'abord, écrire ensuite » : de quoi répondre `{ ouvert: true }` à l'appel `ouvrir` d'un fichier neuf (« Importer », « Depuis un modèle ») avant la fin de son ouverture ; null quand aucun appel de ce genre n'attend la réponse (ou qu'elle est partie).
  let earlyAnswer = null;

  // Le document neuf est à l'écran et sa ligne va s'écrire : la réponse à GFS part d'abord (GfsLink la poste dans les tours de promesse qui suivent, le délai de zéro la laisse partir), puis celui qui écrit continue. Aucun appel n'attend : rien ne change, rien n'attend.
  function documentShown() {
    const answer = earlyAnswer;
    earlyAnswer = null;
    if (!answer) return Promise.resolve();
    answer(true);
    return new Promise(resolve => setTimeout(resolve, 0));
  }

  // L'ouverture d'un fichier neuf, avec de quoi répondre avant qu'elle soit finie. Un seul appel à la fois passe ici (handleCall les met à la suite) ; ce que `work` ne dit pas avant sa fin, la réponse normale le dit.
  async function answeringEarly(answer, work) {
    earlyAnswer = answer;
    try { return await work(); } finally { earlyAnswer = null; }
  }

  // Une ouverture de raison `importer` (consigne 035) : GFS donne le fichier à importer. Elle n'est ni le modèle d'un fichier ni un « Nouveau » du type, même quand son importation est illisible.
  const isImport = opening => !!opening && opening.raison === 'importer';

  // Une ouverture de raison `importer-en-coulisse` (consigne 111) : GFS donne un fichier que l'app enregistre en modèle sans rien montrer. Elle n'est ni le modèle d'un fichier ni un « Nouveau » du type (`fichier: null` et un `type` : un modèle vierge
  // s'ouvrirait et GFS entendrait « ouvert » sans qu'aucun modèle soit écrit), même quand son importation est illisible (js/gfs-link.js ne la garde que bien formée).
  const isQuiet = opening => !!opening && opening.raison === 'importer-en-coulisse';

  // Une ouverture de raison `lire` (consigne 040) : GFS donne un PDF à lire. Elle n'est ni le modèle d'un fichier ni un « Nouveau » du type, même quand sa `lecture` est illisible (js/gfs-link.js ne la garde que bien formée).
  const isReading = opening => !!opening && opening.raison === 'lire';

  // Une ouverture de raison `modele` (consigne 075) : GFS demande un modèle de départ du catalogue de l'app. Elle n'est ni le modèle d'un fichier ni un « Nouveau » du type, même quand son `modele` est illisible (js/gfs-link.js ne le
  // garde que bien formé) : le modèle vierge qui prendrait sa place ferait ouvrir autre chose que ce que la personne a choisi.
  const isModel = opening => !!opening && opening.raison === 'modele';

  // L'identifiant du modèle de départ que cette ouverture demande, ou null : pas de `modele` bien formé, ou un `type` que la garde « type inconnu » refuse (GFS donne le type de l'entrée du catalogue ; l'absent n'est pas refusé,
  // c'est la galerie qui sait de quel type est son modèle).
  function requestedModel(opening) {
    if (!isModel(opening) || !opening.modele) return null;
    if (opening.type && !Templates.isOpenableType(opening.type)) return null;
    return opening.modele.id;
  }

  // L'identifiant du modèle que cette ouverture désigne, ou null : pas de fichier, modèle introuvable, ou d'un type que la garde « type inconnu » (Templates.openableById) n'ouvre pas.
  function designated(opening) {
    const tpl = opening && opening.fichier && !isImport(opening) && !isQuiet(opening) && !isReading(opening) && !isModel(opening) ? Templates.openableById(opening.fichier.id) : undefined;
    return tpl ? tpl.id : null;
  }

  // Le type du modèle vierge que cette ouverture demande (« Nouveau » : pas de fichier et un type que la garde « type inconnu » laisse ouvrir), ou null. Un type absent n'en est pas un : la garde l'accepte pour un
  // ancien modèle, qui n'en a pas, mais ici c'est une ouverture mal formée.
  function requestedBlank(opening) {
    if (!opening || opening.fichier || !opening.type || isImport(opening) || isQuiet(opening) || isReading(opening) || isModel(opening)) return null;
    return Templates.isOpenableType(opening.type) ? opening.type : null;
  }

  // Cet appel va remplacer le document à l'écran : un modèle vierge, ou un autre fichier du modèle (ni un import, ni un PDF à lire, ni un modèle de départ : leur document neuf se pose à son rythme ; ni le document déjà ouvert,
  // où rien ne change). Pendant ce temps le document d'avant reste visible : l'écran d'attente le recouvre (handleCall).
  function replacesDocument(opening) {
    if (requestedBlank(opening) !== null) return true;
    if (!opening || !opening.fichier || isImport(opening) || isQuiet(opening) || isReading(opening) || isModel(opening)) return false;
    return !Templates.isCurrent(opening.fichier.id);
  }

  function say(reason) {
    const key = REASON_TEXT.get(reason);
    if (key && hooks) hooks.say(I18n.t(key));
  }

  async function startupTemplateId() {
    await GfsLink.ready;
    const opening = GfsLink.opening();
    const id = designated(opening);
    startupReason = id === null ? '' : opening.raison;
    return id;
  }

  async function startupBlankType() {
    await GfsLink.ready;
    return requestedBlank(GfsLink.opening());
  }

  // Écrite après « Widget prêt. » : js/main.js l'appelle juste après ce message, avant les vérifications d'après ouverture, dont les avertissements passent après elle. L'import que l'ouverture demande
  // (consigne 035) ne commence qu'à la fin de ce tour, quand ces vérifications ont fini d'écrire dans le coin d'état : ses phrases (« Lecture… », le refus, « importé ») ne sont pas recouvertes.
  function startupDone() {
    say(startupReason);
    const opening = GfsLink.opening();
    if (isImport(opening)) {
      startupTask = Promise.resolve().then(() => importFrom(opening)).catch((e) => { console.warn('[GfsOpen] import demandé au démarrage en échec', e); return false; });
    } else if (isQuiet(opening)) {
      startupTask = Promise.resolve().then(() => quietFrom(opening)).catch((e) => { console.warn('[GfsOpen] import en coulisse demandé au démarrage en échec', e); return false; });
    } else if (isReading(opening)) {
      startupTask = Promise.resolve().then(() => readFrom(opening, true)).catch((e) => { console.warn('[GfsOpen] lecture de PDF demandée au démarrage en échec', e); return false; });
    } else if (isModel(opening)) {
      startupTask = Promise.resolve().then(() => modelFrom(opening)).catch((e) => { console.warn('[GfsOpen] modèle de départ demandé au démarrage en échec', e); return false; });
    } else if (requestedBlank(opening) !== null) {
      pendingFolder = folderOf(opening);   // le vierge est déjà à l'écran (startupBlankType) : son dossier attend son premier enregistrement
    }
    settleStarted(true);
  }

  function startupFailed() { settleStarted(false); }

  // L'import que cette ouverture demande : vrai quand le modèle importé est ouvert à la fin ; faux sans importation lisible, pour une valeur que l'app ne connaît pas, un fichier refusé, une personne qui annule
  // ou un document en lecture seule (js/main.js `importFileFromGfs`).
  async function importFrom(opening) {
    const wanted = opening.importation;
    if (!wanted) return false;
    pendingFolder = '';   // un « Nouveau » d'avant, jamais enregistré, ne range pas le document importé
    const done = (await hooks.importFile(wanted.valeur, wanted.fichier)) === true;
    // Le document importé s'enregistre de lui-même (js/main-import.js) : il est dans Grist, il est le document courant ; son dossier ne s'écrit qu'à ce moment-là (une question d'enregistrement du document
    // d'avant, posée pendant l'import, ne doit pas ranger CELUI-là).
    const folder = folderOf(opening);
    const id = Templates.getCurrentId();
    if (done && folder && id != null && hooks.file) {
      try { await hooks.file(id, folder); } catch (e) { console.warn('[GfsOpen] rangement du document importé impossible', e); }
    }
    return done;
  }

  // Un refus qui dit pourquoi (consigne 142 de GFS) : `{ raison }`, la phrase que l'écran aurait dite. GfsLink répond alors `{ ouvert: false, raison }` ; faux tout seul reste permis (`{ ouvert: false }`), mais l'import en coulisse n'en rend plus.
  const refusal = text => ({ raison: String(text || '') });

  // L'import en coulisse que cette ouverture demande (consigne 111) : vrai quand le modèle est ENREGISTRÉ - sa ligne est écrite dans la table des documents - ; sinon un refus (`refusal`, qui porte sa raison) sans importation lisible, pour une valeur que l'app ne connaît pas, un fichier refusé, un document en lecture seule :
  // rien n'est alors écrit. Rien ne se montre, et le modèle ouvert n'est pas touché : ni `settle()` (rien n'est quitté, aucun enregistrement n'est demandé), ni `pendingFolder` (le dossier d'un « Nouveau » en attente reste à lui : il n'est pas pour ce modèle-ci),
  // ni coin d'état (js/main.js `fileQuietly` ne dit rien non plus). Le dossier que GFS donne (une indication : GFS range lui-même, comme pour « Nouveau ») est écrit APRÈS la ligne du modèle, pour que la liste de l'app le montre au même endroit que l'explorateur ; un refus d'écrire ce rangement
  // ne défait pas le modèle, qui est enregistré : la réponse reste vraie.
  async function quietFrom(opening) {
    const wanted = opening.importation;
    if (!wanted || typeof hooks.importQuietly !== 'function') return refusal(I18n.t('gfs.quiet.noFile'));   // (le crochet est toujours donné : seule une importation illisible arrive ici)
    // Un document aux noms d'avant dont la fenêtre des noms attend la personne (retenue, ou déjà à l'écran dans le cadre caché) : rien ne s'écrit avant qu'elle l'ait vue (consigne 117), la réponse est non, tout de suite - et dit quoi faire.
    if (await namesUpdateDue()) return refusal(I18n.t('gfs.quiet.namesFirst'));
    delegateTables(opening, true);
    try {
      const folder = folderOf(opening);
      let why = '';   // la phrase du refus, que `importQuietly` dit avant de rendre null (js/main-import.js)
      const id = await hooks.importQuietly(wanted.valeur, wanted.fichier, folder, (text) => { why = text; });
      if (id == null) return refusal(why);
      if (folder && hooks.fileQuietly) {
        try { await hooks.fileQuietly(id, folder); } catch (e) { console.warn('[GfsOpen] rangement du modèle importé en coulisse impossible', e); }
      }
      return true;
    } finally {
      delegateTables(opening, false);
    }
  }

  // Le PDF que cette ouverture demande de lire : vrai quand il est lu à l'écran à la fin ; faux sans `lecture` bien formée, quand le PDF est illisible, vide ou refusé, ou quand la personne annule (js/main.js `readPdfFromGfs`).
  // `atStartup` : la lecture du démarrage passe par le hook `readPdfAtStartup` quand js/main.js en donne un (30/11 : le PDF s'ouvre alors sans modèle devant lui, et le modèle habituel s'ouvre s'il ne s'ouvre pas).
  async function readFrom(opening, atStartup) {
    const wanted = opening.lecture;
    if (!wanted) return false;
    const read = atStartup && hooks.readPdfAtStartup ? hooks.readPdfAtStartup : hooks.readPdf;
    return (await read(wanted)) === true;
  }

  // Le PDF que l'ouverture du démarrage demande de lire (`lecture`), ou null : js/main.js le fait préparer (js/pdf-reading.js `prefetch`) pendant que l'éditeur se charge. À appeler après GfsLink.ready.
  function startupReading() {
    const opening = GfsLink.opening();
    return isReading(opening) && opening.lecture ? opening.lecture : null;
  }

  // Le modèle de départ que cette ouverture demande : vrai quand il est à l'écran à la fin, sa ligne écrite (consigne 120) ; faux sans `modele` bien formé, pour un `id` inconnu de la galerie, un `type` refusé, un modèle illisible, une présentation sans
  // l'extension, une personne qui annule (la question d'enregistrement ou celle des tables) ou un document en lecture seule (js/template-gallery-modal.js `openFromGfs`).
  async function modelFrom(opening) {
    const id = requestedModel(opening);
    if (id === null) return false;
    const opened = (await hooks.openModel(id)) === true;
    if (!opened) return false;
    // Le modèle de départ est écrit à l'ouverture (consigne 120) : son dossier se range une fois sa ligne écrite, comme celui d'un fichier importé ; la ligne que Grist a refusée n'a pas encore d'identifiant, le dossier part alors avec elle
    // quand l'écriture se réessaie (`takeFolder`, js/main.js `Templates.onCreated`) - il ne vaut que pour ce document, un autre qui s'ouvre l'oublie (`forgetFolder`).
    const folder = folderOf(opening);
    const created = Templates.getCurrentId();
    if (!folder) return true;
    if (created != null && hooks.file) {
      try { await hooks.file(created, folder); } catch (e) { console.warn('[GfsOpen] rangement du modèle de départ impossible', e); }
    } else pendingFolder = folder;
    return true;
  }

  // Ce qui attend d'être enregistré l'est avant de quitter le modèle à l'écran pour celui-ci (consigne 047) : js/main.js `saveBeforeGfsLeaves`, qui ne pose aucune question.
  const settle = () => hooks.saveBeforeLeaving();

  // `answer` : de quoi répondre à l'appel avant la fin de l'ouverture (`documentShown`), pour « Importer » et « Depuis un modèle » seulement.
  // `lift` : rend l'écran d'attente avant la question d'enregistrement de l'app (voir handleCall).
  async function open(opening, answer, lift) {
    // En coulisse : ni `settle()` ni quoi que ce soit d'autre - le modèle ouvert n'est ni quitté, ni enregistré de plus que ne le fait l'enregistrement automatique, ni interrogé.
    if (isQuiet(opening)) return quietFrom(opening);
    if (isImport(opening)) {
      if (opening.importation) await settle();
      return answeringEarly(answer, () => importFrom(opening));
    }
    if (isReading(opening)) {
      if (opening.lecture) await settle();
      return readFrom(opening);
    }
    if (isModel(opening)) {
      if (requestedModel(opening) !== null) await settle();
      return answeringEarly(answer, () => modelFrom(opening));
    }
    const blank = requestedBlank(opening);
    if (blank !== null) {
      await settle();
      // Des modifications que l'app n'a pas pu écrire seule (enregistrement automatique coupé...) : la question « Enregistrer / Abandonner / Annuler » se pose, et la personne la lit devant son document, pas devant l'écran d'attente.
      if (lift && typeof hooks.hasUnsavedEdits === 'function' && hooks.hasUnsavedEdits()) lift();
      const opened = (await hooks.openBlank(blank)) === true;
      if (opened) pendingFolder = folderOf(opening);
      return opened;
    }
    // Un autre document que celui ouvert avant la fin de la lecture de la liste (js/early-open.js) n'est pas encore dans le cache : sa ligne seule se lit (15/12 : l'appel n'attend plus la table entière, 10 à 20 s chez la personne) ;
    // la liste entière seulement quand la ligne ne suffit pas (hook `ensureRow`, js/main.js).
    if (opening && opening.fichier && !Templates.isComplete() && !Templates.isCurrent(opening.fichier.id)) {
      const kind = typeof opening.fichier.type === 'string' ? opening.fichier.type : undefined;
      const found = typeof hooks.ensureRow === 'function' ? await hooks.ensureRow(opening.fichier.id, kind) : false;
      if (!found) await Templates.whenComplete();
    }
    const id = designated(opening);
    if (id === null) return false;
    if (Templates.isCurrent(id)) return true;
    await settle();
    if (lift && typeof hooks.hasUnsavedEdits === 'function' && hooks.hasUnsavedEdits()) lift();
    const opened = await hooks.openTemplate(id);
    if (opened) say(opening.raison);
    return opened === true;
  }

  // Un import en coulisse (consigne 111) ne pose pas la question de l'app « Créer les tables du widget dans ce document ? » : l'app est cachée derrière l'explorateur, personne ne la verrait (et le démarrage d'un document sans table, qui la pose avant même
  // l'inscription de `GfsOpen.init`, resterait suspendu jusqu'au délai de GFS). GFS demande lui-même à la personne, devant le premier lot qui crée une table (contrats 5.4, point 1) ; l'accord est donc donné d'avance le temps de l'import et un refus
  // de GFS se lit comme celui de la personne (js/grist-api.js `delegateTableConsent`). Le jeton est l'ouverture elle-même : celle que GfsLink annonce avant l'inscription (onEarlyQuiet) est celle que `handleCall` reçoit ensuite.
  function delegateTables(token, on) {
    if (typeof GristAPI !== 'undefined' && typeof GristAPI.delegateTableConsent === 'function') GristAPI.delegateTableConsent(token, on);
  }
  // La fenêtre des noms (consigne 117) : elle ne s'ouvre pas tant que l'app est cachée derrière l'explorateur (js/gfs-link.js `behind`, js/schema-columns.js) ; une fenêtre DÉJÀ à l'écran dans le cadre caché (elle est arrivée avant l'appel) retient
  // le démarrage et personne ne la verra : l'import ne l'attend pas, la réponse est `{ ouvert: false }` tout de suite.
  const namesWindowOpen = () => typeof NamesUpdateBridge !== 'undefined' && !!NamesUpdateBridge && typeof NamesUpdateBridge.isWindowOpen === 'function' && NamesUpdateBridge.isWindowOpen();
  function namesUpdateDue() {
    return typeof SchemaColumns !== 'undefined' && typeof SchemaColumns.namesUpdateDue === 'function' ? SchemaColumns.namesUpdateDue() : Promise.resolve(false);
  }
  // Un import en coulisse reçu avant l'inscription de `onOpen` (js/gfs-link.js l'annonce aussi à celui qui s'inscrit après l'appel) : la question des tables de l'app est retirée ; un refus (réponse `{ ouvert: false, raison }` tout de suite) quand la fenêtre des noms
  // est déjà là.
  GfsLink.onEarlyQuiet(opening => {
    if (namesWindowOpen()) return refusal(I18n.t('gfs.quiet.namesFirst'));
    delegateTables(opening, true);
    return true;
  });

  // L'appel `ouvrir` : à la suite des précédents (la question d'enregistrement de l'un ne se pose pas par-dessus celle d'un autre) et après la fin du démarrage. La réponse part à la fin de l'ouverture, ou plus tôt quand un fichier neuf est déjà à l'écran et que sa
  // ligne va s'écrire (`documentShown`) ; l'appel suivant, lui, attend toujours la fin de l'ouverture.
  function handleCall(opening) {
    const quiet = isQuiet(opening);
    // Une fenêtre des noms déjà à l'écran dans le cadre caché retient le démarrage : l'appel ne l'attend pas (consigne 117), il ne passe pas par la file.
    if (quiet && namesWindowOpen()) { delegateTables(opening, false); return Promise.resolve(refusal(I18n.t('gfs.quiet.namesFirst'))); }
    let answerNow;
    const sooner = new Promise((resolve) => { answerNow = resolve; });
    let answered = false;
    // « Nouveau » ou un autre fichier : GFS a déjà montré le cadre quand l'appel arrive, et le document d'avant y reste jusqu'à ce que l'app l'ait enregistré et ait ouvert le suivant (14/12 : « on arrive toujours sur le dernier
    // document ouvert avant la page blanche », puis « le temps d'ouvrir le doc souhaité »). L'écran d'attente de js/first-contact.js le recouvre dès la réception, avant même la fin d'un démarrage qui court encore, et ne se
    // retire qu'à l'ouverture du suivant.
    const holding = !quiet && replacesDocument(opening) && typeof FirstContact !== 'undefined' && typeof FirstContact.holdOpeningScreen === 'function';
    const lift = holding ? FirstContact.holdOpeningScreen() : null;
    const run = queue.then(async () => {
      if (quiet) delegateTables(opening, true);
      try {
        return await started.then(ok => (ok ? startupTask.then(() => open(opening, (value) => { answered = true; answerNow(value); }, lift)) : (quiet ? refusal(I18n.t('gfs.quiet.notStarted')) : false)));
      } finally {
        if (quiet) delegateTables(opening, false);
        if (lift) lift();
      }
    });
    queue = run.catch((e) => { if (answered) console.warn('[GfsOpen] ouverture demandée par GFS en échec après sa réponse', e); });
    const outcome = Promise.race([run, sooner]);
    // Un import en coulisse qui échoue sans l'avoir prévu dit quand même pourquoi : GFS n'a pas d'autre moyen de le savoir.
    return quiet ? outcome.catch((e) => { console.warn('[GfsOpen] import en coulisse en échec', e); return refusal(I18n.t('gfs.quiet.writeFailed')); }) : outcome;
  }

  // L'appel `fermer` (consigne 047) : l'app répond d'après l'état de ses données, tout de suite - GFS n'attend pas la fin d'une ouverture qu'une question retient, et sa propre fenêtre « ne répond pas » vient au bout de 10 secondes.
  function handleClose(reason) {
    return hooks.leave(reason);
  }

  function init(given) {
    hooks = given;
    GfsLink.onOpen(handleCall);
    GfsLink.onClose(handleClose);
  }

  // La fin du démarrage, pour qui ne passe pas par `ouvrir` (js/gfs-fabricate.js : l'appel `fabriquer` attend lui aussi que l'app soit prête) : vraie quand il est fini, fausse quand il a échoué.
  const whenStarted = () => started;

  return { init, startupTemplateId, startupBlankType, startupReading, startupDone, startupFailed, takeFolder, forgetFolder, documentShown, whenStarted };
})();
