// Aides bas niveau pour piloter l'éditeur comme un vrai utilisateur (clics
// réels sur les boutons de la toolbar, frappe clavier, glisser-déposer de
// poignées) et pour intercepter l'export PDF sans jamais déclencher de vrai
// téléchargement navigateur - PdfExport.getNativePdfBlobForRecord ne
// télécharge jamais, mais lire les positions pdfmake nécessite quand même
// d'intercepter window.pdfMake.createPdf.
window.TestHelpers = (function () {
  function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

  function tiptap() { return document.querySelector('.tiptap'); }

  // --- Étage 2 : mode Lecture (js/reader-mode.js) ---
  // Rend `html` dans #reader-container en appelant directement ReaderMode.render (même contournement
  // que exportPdfContent ci-dessous pour PdfExport : on saute le wrapper main.js:renderReader, qui a
  // besoin d'un vrai `record` Grist introuvable en local, et on passe un `record` factice minimal -
  // suffisant puisqu'on ne teste jamais ici la RÉSOLUTION de #Variable, seulement la FIDÉLITÉ de mise
  // en page HTML/CSS entre l'éditeur et ce second moteur de rendu indépendant). Force les deux
  // conteneurs visibles simultanément (jamais le cas en usage réel, où main.js:switchMode bascule
  // l'un OU l'autre en `display:none`) - sans layout réel des deux côtés, getBoundingClientRect() ne
  // peut rien mesurer sur le conteneur caché.
  async function renderReaderMode(html, headerFooterData) {
    const readerContainer = document.getElementById('reader-container');
    const editorContainer = document.getElementById('editor-container');
    readerContainer.style.display = 'block';
    editorContainer.style.display = 'block';
    const hf = headerFooterData || { enabled: false, differentFirstPage: false, header: { default: '', first: '' }, footer: { default: '', first: '' } };
    await ReaderMode.render(html, null, { id: 1 }, hf);
    return readerContainer.querySelector('.reader-content');
  }

  // Pose/retire la classe a4-preview sur LES DEUX conteneurs à la fois (cf. commentaire
  // renderReaderMode) - main.js:switchMode le fait aussi pour les deux ensemble en usage réel.
  function setA4Preview(on) {
    document.getElementById('editor-container').classList.toggle('a4-preview', !!on);
    document.getElementById('reader-container').classList.toggle('a4-preview', !!on);
  }

  // Cherche, dans un conteneur donné, le premier élément dont le texte contient `text` - même
  // stratégie de repérage "par contenu" que findTextBlocks côté PDF (predicate sur le texte visible),
  // pour comparer un même repère entre éditeur et mode Lecture sans dépendre d'une structure DOM
  // identique entre les deux (ils ne le sont pas : classes, wrappers différents).
  function findByText(container, text, selector) {
    return Array.from(container.querySelectorAll(selector || '*')).find(el => el.children.length === 0 && (el.textContent || '').includes(text));
  }

  // Même principe que compareEditorReaderPosition mais pour une image (pas de texte à chercher) -
  // repérée par son `src` (un data URI de test est déjà unique en pratique) ou, à défaut, la 1ère
  // image trouvée de chaque côté.
  function compareEditorReaderImage(srcContains, tolerancePx) {
    tolerancePx = tolerancePx != null ? tolerancePx : 2;
    const findImg = root => srcContains
      ? Array.from(root.querySelectorAll('img')).find(img => (img.getAttribute('src') || '').includes(srcContains))
      : root.querySelector('img.editor-image, img');
    const editorEl = findImg(tiptap());
    const readerEl = findImg(document.querySelector('.reader-content'));
    if (!editorEl || !readerEl) return { found: false, editorFound: !!editorEl, readerFound: !!readerEl };
    const tiptapRect = tiptap().getBoundingClientRect();
    const readerRect = document.querySelector('.reader-content').getBoundingClientRect();
    const eRect = editorEl.getBoundingClientRect();
    const rRect = readerEl.getBoundingClientRect();
    const editorRel = { left: eRect.left - tiptapRect.left, top: eRect.top - tiptapRect.top, width: eRect.width, height: eRect.height };
    const readerRel = { left: rRect.left - readerRect.left, top: rRect.top - readerRect.top, width: rRect.width, height: rRect.height };
    const deltaLeft = readerRel.left - editorRel.left;
    const deltaTop = readerRel.top - editorRel.top;
    const deltaWidth = readerRel.width - editorRel.width;
    const deltaHeight = readerRel.height - editorRel.height;
    const pass = Math.abs(deltaLeft) <= tolerancePx && Math.abs(deltaTop) <= tolerancePx && Math.abs(deltaWidth) <= tolerancePx && Math.abs(deltaHeight) <= tolerancePx;
    return { found: true, pass, editorRel, readerRel, deltaLeft, deltaTop, deltaWidth, deltaHeight };
  }

  // Compare la position/taille RENDUES d'un même repère (retrouvé par texte) entre l'éditeur et le
  // mode Lecture - la paire de fonctions "vérité terrain" pour l'étage 2, symétrique à
  // extractPdfGroundTruth pour l'étage 3. `tolerancePx` par défaut généreux (2px) : ce sont deux
  // moteurs CSS/DOM distincts avec leurs propres marges d'arrondi, pas une identité bit à bit comme
  // deux mesures du même DOM.
  function compareEditorReaderPosition(text, opts) {
    opts = opts || {};
    const selector = opts.selector || '*';
    const tolerancePx = opts.tolerancePx != null ? opts.tolerancePx : 2;
    const editorEl = findByText(tiptap(), text, selector);
    const readerEl = findByText(document.querySelector('.reader-content'), text, selector);
    if (!editorEl || !readerEl) return { found: false, editorFound: !!editorEl, readerFound: !!readerEl };
    const tiptapRect = tiptap().getBoundingClientRect();
    const readerRect = document.querySelector('.reader-content').getBoundingClientRect();
    const eRect = editorEl.getBoundingClientRect();
    const rRect = readerEl.getBoundingClientRect();
    // Position relative au conteneur de CHAQUE côté (pas au viewport) : les deux conteneurs ne sont
    // pas forcément alignés à l'écran (padding/centrage différents), seule la position RELATIVE à
    // leur propre page compte pour juger la fidélité de mise en page.
    const editorRel = { left: eRect.left - tiptapRect.left, top: eRect.top - tiptapRect.top, width: eRect.width, height: eRect.height };
    const readerRel = { left: rRect.left - readerRect.left, top: rRect.top - readerRect.top, width: rRect.width, height: rRect.height };
    const deltaLeft = readerRel.left - editorRel.left;
    const deltaTop = readerRel.top - editorRel.top;
    const deltaWidth = readerRel.width - editorRel.width;
    const pass = Math.abs(deltaLeft) <= tolerancePx && Math.abs(deltaTop) <= tolerancePx && Math.abs(deltaWidth) <= tolerancePx;
    return { found: true, pass, editorRel, readerRel, deltaLeft, deltaTop, deltaWidth };
  }

  // Repart d'un document vide à chaque scénario - Editor.setHTML() est le
  // VRAI chemin de production (pas une affectation innerHTML directe, cf.
  // mémoire projet sur ce piège précis avec Quill/le MutationObserver -
  // TipTap n'a pas ce piège spécifique mais on garde la même discipline
  // "toujours passer par l'API publique" pour rester fidèle au chemin réel).
  // ASYNC + délai de stabilisation notable (300ms, pas juste 30-40ms comme
  // ailleurs dans ce fichier) - constaté en conditions réelles : un scénario
  // qui sélectionne une image (ouvre sa toolbar flottante) juste AVANT que
  // le scénario SUIVANT ne rappelle resetEditor() peut laisser cette toolbar
  // dans un état transitoire assez longtemps pour fausser le scénario
  // suivant (ex. un clic sur "aligner au centre" n'avait alors aucun effet,
  // alors que EXACTEMENT le même clic, isolé ou précédé d'un délai plus
  // long, fonctionnait very bien - un problème de stabilisation entre deux
  // scénarios consécutifs, pas un bug de l'éditeur lui-même).
  async function resetEditor() {
    // Sort D'ABORD d'un éventuel mode d'édition en-tête/pied laissé actif par
    // le scénario PRÉCÉDENT (ex. hf_enter_via_real_ui_click, qui entre en
    // mode hf mais ne sort jamais explicitement) - sans ça, setHeaderFooterData
    // juste après se combine avec un brouillon hf DÉJÀ actif au lieu de
    // repartir propre, faussant tout scénario hf suivant (constaté : un
    // header.default readonné vide alors qu'on venait de le poser).
    Editor.exitHeaderFooterModeIfActive();
    Editor.setHTML('<p></p>');
    Editor.setHeaderFooterData({ enabled: false, differentFirstPage: false, header: { default: '', first: '' }, footer: { default: '', first: '' } });
    // Le bouton "Aperçu format A4" (v2-toggle-a4-preview) ne réagit pas ici (câblé par main.js:wireA4PreviewToggle, jamais atteint dans ce harnais - cf.
    // mémoire projet_local_testing_scope) - un scénario qui a besoin d'une largeur cohérente avec le PDF (ex. mesures pixel-exactes 2-colonnes) pose donc
    // la classe CSS directement sur #editor-container. Sans ce retrait ici, elle restait collée pour TOUS les scénarios suivants du même run (largeur ~794px
    // au lieu de la largeur large habituelle), cassant des scénarios sans rapport (recherche de zone en-tête/pied, détection de saut de page).
    document.getElementById('editor-container').classList.remove('a4-preview');
    document.getElementById('reader-container').classList.remove('a4-preview');
    await sleep(300);
  }

  // Place le curseur à la toute fin du document (comportement le plus
  // fréquent pour composer un scénario pas à pas) - via la vraie API
  // Selection du navigateur sur le dernier nœud texte, pas une astuce interne
  // à ProseMirror (le clavier/les boutons toolbar passent tous par le focus
  // DOM réel, donc les tests doivent partir d'un état de sélection réel eux
  // aussi).
  // ASYNC + court délai final (même raison que selectAllInEditor ci-dessous :
  // ProseMirror synchronise sa sélection interne de façon asynchrone).
  async function focusAtEnd() {
    const root = tiptap();
    root.focus();
    // Sélectionner le CONTENU DU DERNIER ENFANT (le dernier bloc réel -
    // paragraphe/titre/etc.), jamais celui du conteneur `.tiptap` lui-même :
    // collapse(false) sur .tiptap replierait le curseur APRÈS le dernier
    // bloc (une position de conteneur, hors de tout nœud texte), où
    // execCommand('insertText') n'insère rien de façon fiable (constaté -
    // c'est tiptap.focus() SEUL, sans Range manuel, qui plaçait le curseur
    // correctement dans les tout premiers tests de cette session, en
    // s'appuyant sur le placement de caret par défaut du navigateur pour un
    // contenteditable vide ; ceci reproduit le même résultat explicitement,
    // y compris quand le dernier bloc n'est PAS vide).
    const last = root.lastElementChild || root;
    const range = document.createRange();
    range.selectNodeContents(last);
    range.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    await sleep(30);
  }

  async function focusInElement(el, atStart) {
    el.focus ? el.focus() : tiptap().focus();
    const sel = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(!!atStart);
    sel.removeAllRanges();
    sel.addRange(range);
    await sleep(30);
  }

  // Frappe du texte au point d'insertion courant - execCommand('insertText')
  // est fidèle à la frappe réelle pour ProseMirror (déjà éprouvé de
  // nombreuses fois en séance : déclenche bien les mêmes transactions
  // qu'une vraie frappe clavier, contrairement à une affectation
  // textContent directe qui ne passerait jamais par le schéma ProseMirror).
  // ASYNC et attend un court délai de stabilisation après coup - ProseMirror
  // synchronise sa propre vue avec une mutation DOM "externe" (execCommand,
  // pas une de ses propres transactions) de façon asynchrone (constaté : un
  // Editor.getHTML() lu IMMÉDIATEMENT après l'appel synchrone à execCommand
  // renvoyait encore l'ancien contenu, visible seulement à la lecture
  // SUIVANTE) - déléguer ce délai ici une fois pour toutes évite à chaque
  // scénario de devoir s'en souvenir.
  async function typeText(text) {
    document.execCommand('insertText', false, text);
    await sleep(40);
  }

  // --- Les champs texte à bulles : Objet, À, Cc, Cci du mode email et nom du fichier PDF (js/field-editor.js) ---
  // Chacun est un éditeur d'une ligne dans un <div> qui garde l'identifiant de l'ancien <input>. Ces aides le pilotent par ProseMirror, sans passer par la
  // mise en page : un champ replié (Cci, nom du PDF) ou le bandeau d'un modèle qui n'est pas un email n'a pas de boîte, et execCommand('insertText') n'y
  // écrirait rien. Une transaction fait le même travail qu'une frappe (la liste « # » s'ouvre ou non de la même façon) ; la frappe au vrai clavier, avec le
  // curseur dans un champ visible, est celle des vérifications à la souris (verify-field-editor-mouse.mjs).
  const fieldEditor = id => FieldEditor.of(document.getElementById(id));
  // Écrit `text` dans le champ : à la place du contenu, ou à la suite avec `append`, le curseur derrière ce qui vient d'être posé.
  async function fieldType(id, text, append) {
    const host = document.getElementById(id);
    const editor = FieldEditor.of(host);
    const { TextSelection } = await Editor.loadLibraries();
    if (!append) host.value = '';
    const end = editor.state.doc.content.size - 1;
    const tr = editor.state.tr.insertText(text, end);
    editor.view.dispatch(tr.setSelection(TextSelection.atEnd(tr.doc)));
    await sleep(30);
  }
  // Une touche (Entrée, Échap, flèches...) envoyée à la zone de saisie du champ, comme le fait le navigateur ; vrai si la touche a été prise.
  function fieldKey(id, key, options) {
    const event = new KeyboardEvent('keydown', Object.assign({ key, bubbles: true, cancelable: true }, options));
    FieldEditor.of(document.getElementById(id)).view.dom.dispatchEvent(event);
    return event.defaultPrevented;
  }
  // Le curseur à la position `pos` du document du champ (1 = au début, avant tout texte ; `fieldEnd(id)` = derrière tout).
  async function fieldSelect(id, pos) {
    const editor = fieldEditor(id);
    const { TextSelection } = await Editor.loadLibraries();
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, pos)));
    await sleep(30);
  }
  const fieldEnd = id => fieldEditor(id).state.doc.content.size - 1;

  // ASYNC + court délai - ProseMirror synchronise son PROPRE modèle de
  // sélection interne (editor.state.selection) sur un changement de
  // sélection natif (execCommand('selectAll') ou un Range manuel) via son
  // propre écouteur "selectionchange", de façon asynchrone (même symptôme
  // que execCommand('insertText') ci-dessus : window.getSelection() reflète
  // déjà le bon texte immédiatement, mais un clic de bouton toolbar
  // ENCHAÎNÉ tout de suite après - qui appelle .focus() - peut retomber sur
  // l'ancienne sélection ProseMirror si ce délai n'est pas laissé passer,
  // constaté en conditions réelles : un clic Gras juste après selectAll ne
  // formatait rien).
  async function selectAllInEditor() {
    focusAtEnd();
    document.execCommand('selectAll');
    await sleep(40);
  }

  // Sélectionne tout le texte d'un ÉLÉMENT précis (paragraphe, cellule...)
  // sans étendre à tout le document - nécessaire pour formater UN paragraphe
  // parmi plusieurs sans toucher aux autres. Même délai de stabilisation
  // que selectAllInEditor, même raison.
  async function selectAllInElement(el) {
    const sel = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(el);
    sel.removeAllRanges();
    sel.addRange(range);
    await sleep(40);
  }

  async function clickButton(id) {
    const btn = document.getElementById(id);
    if (!btn) throw new Error('Bouton introuvable : #' + id);
    btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    btn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
    btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await sleep(30);
  }

  // Pose une image dans le document comme le collage d'une image la pose (Editor.insertImageAtDefaultSize). Le bouton « Insérer une image » ne prend plus d'adresse :
  // il est grisé (24/11, plus aucun appel vers un autre site), donc plus de fenêtre d'adresse à répondre pour poser une image dans un essai.
  async function insertImage(src) {
    await Editor.insertImageAtDefaultSize(src);
    await sleep(30);
  }

  // Sélectionne un nœud atome (image, badge...) comme le ferait un VRAI clic
  // souris - ProseMirror résout la position cliquée via posAtCoords(), qui a
  // besoin de VRAIES coordonnées clientX/clientY (un mousedown/click sans
  // coordonnées, comme un simple dispatchEvent(new MouseEvent('click')) sans
  // options de position, résout une position par défaut (0,0) qui ne
  // correspond PAS au nœud cliqué - constaté en conditions réelles : la
  // toolbar flottante d'image ne s'activait jamais avec un clic "nu"). Même
  // classe de piège déjà rencontrée cette session sur le marqueur de note de
  // bas de page.
  async function selectAtomNode(el) {
    const rect = el.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
    await sleep(60);
  }

  // Un survol réel (mouseenter/mouseover) est nécessaire pour révéler un
  // flyout ".v2-hover-group:hover .v2-hover-flyout" (CSS pur, cf.
  // editor-v2.css) - mais en JSDOM/tests automatisés, :hover ne s'active
  // JAMAIS via dispatchEvent seul (ce n'est pas un vrai survol souris pour
  // le moteur CSS) ; on force donc la visibilité en manipulant directement
  // le flyout plutôt que d'espérer un :hover synthétique - plus fiable,
  // et c'est de toute façon ce que verrait un utilisateur qui survole
  // réellement (le flyout devient cliquable, peu importe COMMENT il est
  // devenu visible).
  function openFlyout(groupSelector) {
    const group = document.querySelector(groupSelector);
    if (!group) throw new Error('Groupe flyout introuvable : ' + groupSelector);
    const flyout = group.querySelector('.v2-hover-flyout');
    // display:none à l'état fermé (css/editor-v2.css, `.v2-hover-flyout`) depuis le correctif du
    // débordement de page - forcer juste opacity/visibility ne suffit plus à le rendre réellement
    // cliquable/atteignable par elementFromPoint, il faut aussi lever `display` (le vrai survol CSS le
    // fait via `.v2-hover-group:hover .v2-hover-flyout { display:flex }`, cf.
    // [[project-publipostage-scroll-chaining-popup-fix]]).
    if (flyout) { flyout.style.display = 'flex'; flyout.style.opacity = '1'; flyout.style.visibility = 'visible'; flyout.style.pointerEvents = 'auto'; }
    return flyout;
  }

  async function clickRow(selector) {
    const row = document.querySelector(selector);
    if (!row) throw new Error('Ligne de menu introuvable : ' + selector);
    row.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    await sleep(30);
  }

  // Simule un glisser réel (mousedown -> plusieurs mousemove -> mouseup) sur
  // `document`, exactement comme le code de production écoute (cf.
  // startResize/startMove/grip de redimensionnement 2-colonnes/prosemirror-
  // tables - tous attachent leurs listeners "mousemove"/"mouseup" sur
  // `document`, pas sur l'élément cliqué). Plusieurs pas intermédiaires (pas
  // juste début+fin) car certains gestionnaires lisent des deltas cumulés
  // pas à pas plutôt qu'une seule fois au mouseup.
  async function dragFromTo(handleEl, fromXY, toXY, steps) {
    steps = steps || 5;
    const rect = handleEl.getBoundingClientRect();
    const startX = fromXY ? fromXY[0] : rect.left + rect.width / 2;
    const startY = fromXY ? fromXY[1] : rect.top + rect.height / 2;
    handleEl.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: startX, clientY: startY }));
    for (let i = 1; i <= steps; i++) {
      const x = startX + (toXY[0] - startX) * (i / steps);
      const y = startY + (toXY[1] - startY) * (i / steps);
      document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
      await sleep(5);
    }
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, clientX: toXY[0], clientY: toXY[1] }));
    await sleep(20);
  }

  // --- Export PDF sans jamais déclencher de téléchargement ---
  // Intercepte window.pdfMake.createPdf le temps de l'appel, récupère le
  // dernier docDefinition et force sa mise en page (getBase64) pour peupler
  // `.positions`/`.absolutePosition` sur les blocs - exactement l'effet de
  // bord déjà exploité par js/pdf-export.js:resolveNativePdfContent pour son ancrage d'image/TOC.
  // `marginsPt` (optionnel) : les marges du modèle courant, telles que js/main.js les passe en usage réel (PageLayout.getMarginsPt()). Omis, l'export
  // retombe sur 28pt partout - c'est ce que font tous les scénarios qui ne testent pas les marges, et ça doit le rester.
  // `source` (optionnel) : { tableId, record } pour résoudre les #Variable avec un vrai enregistrement ; omis, l'enregistrement est vide et les bulles restent telles quelles.
  // `gridModel` (optionnel) : le genre du modèle de la ligne, comme un lot « Modèle selon la ligne » le dit à l'export (vrai : une grille, faux : un document) ; omis, c'est le modèle ouvert.
  // `quality` (optionnel) : la ligne du menu Qualité PDF telle que js/main.js la transmet au moteur ('light' : « Léger », les images ramenées à leur définition) ; omis, les images sont reprises telles quelles.
  // Rend aussi `blankPages` : les pages blanches que le moteur a repérées dans la mise en page de ce PDF (leurs numéros, à partir de 1).
  async function exportPdfContent(html, headerFooterData, marginsPt, source, gridModel, quality) {
    await PdfExport.ensurePdfLibsLoaded();
    let lastContent = null;
    const gens = [];
    const orig = window.pdfMake.createPdf;
    window.pdfMake.createPdf = function (docDefinition) {
      lastContent = docDefinition;
      const gen = orig.call(window.pdfMake, docDefinition);
      gen.download = function () {};
      gens.push(gen);
      return gen;
    };
    let error = null;
    let blob = null;
    let blankPages = null;
    try {
      const result = await PdfExport.getNativePdfBlobForRecord(html, source ? source.tableId : null, source ? source.record : {}, '', headerFooterData || null, marginsPt || undefined, gridModel, quality);
      blob = result.blob;
      blankPages = result.blankPages;
    } catch (e) {
      error = e;
    } finally {
      window.pdfMake.createPdf = orig;
    }
    if (error) throw error;
    const finalGen = gens[gens.length - 1];
    const base64 = await new Promise(resolve => finalGen.getBase64(resolve));
    return { docDefinition: lastContent, content: lastContent.content, pageCount: gens.length, base64, blob, blankPages };
  }

  // --- Images de fixture ---
  // Une image qui pèse comme une vraie, rendue par un canvas puis encodée : `options.type` ('image/jpeg' ou 'image/png', défaut PNG), `options.quality` (JPEG, 0 à 1), `options.noise` (l'amplitude du
  // grain, 70 par défaut : c'est lui qui rend une photo lourde à enregistrer), `options.seed` (le grain est déterministe : deux appels égaux rendent les mêmes octets) et `options.logo` : un disque
  // rouge net sur fond transparent, bord adouci sur 2 pixels (un logo). Rend une data URI.
  function makeImage(width, height, options) {
    const opts = options || {};
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    const pixels = context.createImageData(width, height);
    const amplitude = opts.noise === undefined ? 70 : opts.noise;
    let seed = opts.seed || 1;
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const byte = value => Math.max(0, Math.min(255, Math.round(value)));
    const radius = Math.min(width, height) / 2 - 2;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        if (opts.logo) {
          const distance = Math.hypot(x + 0.5 - width / 2, y + 0.5 - height / 2);
          pixels.data[i] = 200; pixels.data[i + 1] = 30; pixels.data[i + 2] = 40;
          pixels.data[i + 3] = distance <= radius - 2 ? 255 : (distance >= radius ? 0 : byte(255 * (radius - distance) / 2));
          continue;
        }
        const wave = 100 * Math.sin(x / 90) * Math.cos(y / 70);
        const noise = (random() - 0.5) * amplitude;
        pixels.data[i] = byte(140 + wave + noise);
        pixels.data[i + 1] = byte(120 + wave * 0.6 - noise * 0.5);
        pixels.data[i + 2] = byte(100 - wave * 0.4 + noise);
        pixels.data[i + 3] = 255;
      }
    }
    context.putImageData(pixels, 0, 0);
    return canvas.toDataURL(opts.type || 'image/png', opts.quality);
  }

  // --- Vérité terrain PDF (pdf.js) ---
  // `.positions[]`/`.absolutePosition` (métadonnées internes pdfmake, lues directement sur les objets docDefinition par exportPdfContent ci-dessus) se
  // sont révélées PEU FIABLES pour du texte multi-lignes aligné centre/droite : `.positions[].left` peut rapporter la même valeur pour TOUTES les lignes
  // d'un même bloc, alors que le rendu réel centre/aligne chaque ligne indépendamment - et un bloc `image` avec `absolutePosition` PEUT quand même être
  // décalé par un `alignment` résiduel que pdfmake applique par-dessus (bug réel trouvé ainsi, cf. mémoire page-grid-positioning). Ces fonctions lisent
  // la POSITION RÉELLEMENT PEINTE en décodant les octets du PDF généré (via pdf.js, chargé depuis un CDN comme pdfmake lui-même) - à utiliser CHAQUE FOIS
  // qu'un test vérifie la position d'un bloc CENTRÉ, ALIGNÉ À DROITE, ou d'une image en calque : ne plus se fier à `.positions[]`/`.absolutePosition` seuls
  // pour ces cas (un alignement/texte multi-ligne peut les rendre trompeurs), même s'ils restent corrects pour du texte aligné à GAUCHE en une seule ligne.
  let pdfJsPromise = null;
  function ensurePdfJsLoaded() {
    if (!pdfJsPromise) {
      pdfJsPromise = new Promise((resolve, reject) => {
        if (window.pdfjsLib) { resolve(); return; }
        const s = document.createElement('script');
        s.src = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js';
        s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js'; resolve(); };
        s.onerror = reject;
        document.head.appendChild(s);
      }).catch(e => { pdfJsPromise = null; throw e; });
    }
    return pdfJsPromise;
  }

  // Décode un PDF (base64, cf. exportPdfContent) et rend, pour chaque page, les positions RÉELLEMENT peintes : `textItems` (un par run de glyphes tel que
  // découpé par pdf.js - PAS forcément un mot entier) et `images` (une par image peinte, position/dimensions du rectangle réel, dans l'ORDRE de peinture -
  // pas d'identifiant fiable au-delà de cet ordre, à croiser avec le nombre d'images attendues dans le scénario). Coordonnées en pt, origine en HAUT-GAUCHE
  // de la page (comme partout ailleurs dans ce projet - PDF natif a l'origine en bas, déjà retourné ici via `viewport.height - y`).
  async function extractPdfGroundTruth(base64) {
    await ensurePdfJsLoaded();
    const binStr = atob(base64);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
    const pdf = await window.pdfjsLib.getDocument({ data: bytes }).promise;
    const pages = [];
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1 });
      const textContent = await page.getTextContent();
      const textItems = textContent.items
        .filter(it => it.str && it.str.trim())
        .map(it => ({ str: it.str, x: it.transform[4], y: viewport.height - it.transform[5], width: it.width }));
      const opList = await page.getOperatorList();
      const OPS = window.pdfjsLib.OPS;
      const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
      let ctm = [1, 0, 0, 1, 0, 0];
      const stack = [];
      const images = [];
      for (let i = 0; i < opList.fnArray.length; i++) {
        const fn = opList.fnArray[i]; const args = opList.argsArray[i];
        if (fn === OPS.save) stack.push(ctm.slice());
        else if (fn === OPS.restore) ctm = stack.pop();
        else if (fn === OPS.transform) ctm = mul(ctm, args);
        else if (fn === OPS.paintImageXObject || fn === OPS.paintJpegXObject) {
          images.push({ x: ctm[4], y: viewport.height - (ctm[5] + ctm[3]), width: ctm[0], height: ctm[3] });
        }
      }
      pages.push({ textItems, images, width: viewport.width, height: viewport.height });
    }
    return { pages };
  }

  // Les liens d'un PDF TELS QUE pdf.js les lit (même philosophie que extractPdfGroundTruth : les octets du fichier, pas les objets pdfmake). `source` : le PDF en base64 (cf. exportPdfContent) ou un Blob.
  // Par page, un lien par annotation : son rectangle (`x`, `y`, `width`, `height`, en pt, origine en HAUT à gauche) ; `url` pour un lien vers une adresse ; sinon `name` (le nom de la destination, null quand le
  // lien porte l'adresse elle-même), `page` (à partir de 1) et `top` (le haut du lieu visé, en pt depuis le haut de la page visée) : la destination d'un nom est lue dans l'arbre de noms du document.
  // `destinations` : les noms que le document déclare.
  async function extractPdfLinks(source) {
    await ensurePdfJsLoaded();
    let bytes;
    if (typeof source === 'string') {
      const binStr = atob(source);
      bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
    } else {
      bytes = new Uint8Array(await source.arrayBuffer());
    }
    const pdf = await window.pdfjsLib.getDocument({ data: bytes }).promise;
    const heights = [];
    for (let n = 1; n <= pdf.numPages; n++) heights.push((await pdf.getPage(n)).getViewport({ scale: 1 }).height);
    const pages = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const annotations = await (await pdf.getPage(n)).getAnnotations();
      const links = [];
      for (const a of annotations) {
        if (a.subtype !== 'Link') continue;
        const link = { x: a.rect[0], y: heights[n - 1] - a.rect[3], width: a.rect[2] - a.rect[0], height: a.rect[3] - a.rect[1] };
        if (a.url) link.url = a.url;
        if (a.dest) {
          link.name = typeof a.dest === 'string' ? a.dest : null;
          const explicit = link.name ? await pdf.getDestination(link.name) : a.dest;
          if (explicit) { link.page = (await pdf.getPageIndex(explicit[0])) + 1; link.top = heights[link.page - 1] - explicit[3]; }
        }
        links.push(link);
      }
      pages.push({ links });
    }
    return { pages, destinations: Object.keys((await pdf.getDestinations()) || {}) };
  }


  // Les traits RÉELLEMENT tracés dans un PDF (pdf.js, même philosophie que extractPdfGroundTruth : on lit les octets du fichier, pas les objets pdfmake - une case fusionnée, un bord caché ou une
  // couleur de trait ne se jugent que sur ce qui est peint). Un trait horizontal ou vertical par entrée : { x1, y1, x2, y2, color: '#rrggbb', width }, en pt, origine en HAUT à gauche de la page ;
  // une page par entrée de `pages`. Un rectangle (`re`) est rendu comme ses quatre côtés.
  async function extractPdfLines(base64) {
    await ensurePdfJsLoaded();
    const binStr = atob(base64);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
    const pdf = await window.pdfjsLib.getDocument({ data: bytes }).promise;
    const OPS = window.pdfjsLib.OPS;
    const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
    const hex = rgb => '#' + Array.from(rgb).map(v => { const n = Math.round((Number(v) <= 1 ? Number(v) * 255 : Number(v))); return Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0'); }).join('');
    const pages = [];
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1 });
      const opList = await page.getOperatorList();
      let ctm = [1, 0, 0, 1, 0, 0];
      const saved = [];
      let stroke = [0, 0, 0];
      let width = 1;
      let path = [];
      let cur = null; // le point courant survit d'une opération `constructPath` à la suivante : pdf.js peut couper un tracé entre `m` et `l`
      const lines = [];
      const at = (x, y) => { const px = ctm[0] * x + ctm[2] * y + ctm[4]; const py = ctm[1] * x + ctm[3] * y + ctm[5]; return [px, viewport.height - py]; };
      const round = n => Math.round(n * 100) / 100;
      for (let i = 0; i < opList.fnArray.length; i++) {
        const fn = opList.fnArray[i]; const args = opList.argsArray[i];
        if (fn === OPS.save) saved.push({ ctm: ctm.slice() });
        else if (fn === OPS.restore) { const top = saved.pop(); if (top) ctm = top.ctm; }
        else if (fn === OPS.transform) ctm = mul(ctm, args);
        else if (fn === OPS.setStrokeRGBColor) stroke = Array.from(args);
        else if (fn === OPS.setLineWidth) width = args[0];
        else if (fn === OPS.constructPath) {
          const ops = args[0]; const co = args[1]; let k = 0;
          ops.forEach((op) => {
            if (op === OPS.moveTo) { cur = [co[k], co[k + 1]]; k += 2; }
            else if (op === OPS.lineTo) { if (cur) path.push([cur, [co[k], co[k + 1]]]); cur = [co[k], co[k + 1]]; k += 2; }
            else if (op === OPS.rectangle) {
              const [x, y, w, hgt] = [co[k], co[k + 1], co[k + 2], co[k + 3]]; k += 4;
              path.push([[x, y], [x + w, y]], [[x + w, y], [x + w, y + hgt]], [[x + w, y + hgt], [x, y + hgt]], [[x, y + hgt], [x, y]]);
            }
          });
        } else if (fn === OPS.stroke || fn === OPS.closeStroke) {
          path.forEach(([a, b]) => { const [x1, y1] = at(a[0], a[1]); const [x2, y2] = at(b[0], b[1]); lines.push({ x1: round(x1), y1: round(y1), x2: round(x2), y2: round(y2), color: hex(stroke), width }); });
          path = []; cur = null;
        } else if (fn === OPS.fill || fn === OPS.eoFill || fn === OPS.endPath || fn === OPS.fillStroke) { path = []; cur = null; }
      }
      pages.push({ lines, width: viewport.width, height: viewport.height });
    }
    return { pages };
  }

  // Les formes RÉELLEMENT peintes dans un PDF (même philosophie que extractPdfLines, qui ne garde que des segments droits : une case aux coins arrondis est faite de courbes). Une forme par
  // opération de peinture : { kind: 'stroke' | 'fill' | 'fillStroke', x1, y1, x2, y2, stroke: '#rrggbb', fill: '#rrggbb', width }, la boîte englobante du tracé (courbes comprises) en pt,
  // origine en HAUT à gauche de la page, `width` la largeur du trait (la forme peinte déborde de la moitié de `width` de chaque côté). Une page par entrée de `pages`.
  async function extractPdfBoxes(base64) {
    await ensurePdfJsLoaded();
    const binStr = atob(base64);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
    const pdf = await window.pdfjsLib.getDocument({ data: bytes }).promise;
    const OPS = window.pdfjsLib.OPS;
    const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
    const hex = rgb => '#' + Array.from(rgb).map(v => { const n = Math.round((Number(v) <= 1 ? Number(v) * 255 : Number(v))); return Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0'); }).join('');
    const round = n => Math.round(n * 100) / 100;
    const pages = [];
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1 });
      const opList = await page.getOperatorList();
      let ctm = [1, 0, 0, 1, 0, 0];
      const saved = [];
      let stroke = [0, 0, 0]; let fill = [0, 0, 0]; let width = 1;
      let path = [];
      const shapes = [];
      const at = (x, y) => [ctm[0] * x + ctm[2] * y + ctm[4], viewport.height - (ctm[1] * x + ctm[3] * y + ctm[5])];
      const paint = kind => {
        if (path.length) {
          const points = path.map(point => at(point[0], point[1]));
          const xs = points.map(point => point[0]); const ys = points.map(point => point[1]);
          shapes.push({ kind, x1: round(Math.min(...xs)), y1: round(Math.min(...ys)), x2: round(Math.max(...xs)), y2: round(Math.max(...ys)), stroke: hex(stroke), fill: hex(fill), width });
        }
        path = [];
      };
      for (let i = 0; i < opList.fnArray.length; i++) {
        const fn = opList.fnArray[i]; const args = opList.argsArray[i];
        if (fn === OPS.save) saved.push({ ctm: ctm.slice() });
        else if (fn === OPS.restore) { const top = saved.pop(); if (top) ctm = top.ctm; }
        else if (fn === OPS.transform) ctm = mul(ctm, args);
        else if (fn === OPS.setStrokeRGBColor) stroke = Array.from(args);
        else if (fn === OPS.setFillRGBColor) fill = Array.from(args);
        else if (fn === OPS.setLineWidth) width = args[0];
        else if (fn === OPS.constructPath) {
          const ops = args[0]; const co = args[1]; let k = 0;
          ops.forEach(op => {
            if (op === OPS.moveTo || op === OPS.lineTo) { path.push([co[k], co[k + 1]]); k += 2; }
            else if (op === OPS.curveTo) { path.push([co[k], co[k + 1]], [co[k + 2], co[k + 3]], [co[k + 4], co[k + 5]]); k += 6; }
            else if (op === OPS.curveTo2 || op === OPS.curveTo3) { path.push([co[k], co[k + 1]], [co[k + 2], co[k + 3]]); k += 4; }
            else if (op === OPS.rectangle) { const [x, y, w, hgt] = [co[k], co[k + 1], co[k + 2], co[k + 3]]; k += 4; path.push([x, y], [x + w, y], [x + w, y + hgt], [x, y + hgt]); }
          });
        } else if (fn === OPS.stroke || fn === OPS.closeStroke) paint('stroke');
        else if (fn === OPS.fill || fn === OPS.eoFill) paint('fill');
        else if (fn === OPS.fillStroke || fn === OPS.eoFillStroke || fn === OPS.closeFillStroke || fn === OPS.closeEOFillStroke) paint('fillStroke');
        else if (fn === OPS.endPath) path = [];
      }
      pages.push({ shapes, width: viewport.width, height: viewport.height });
    }
    return { pages };
  }

  // Les lignes d'une page de PDF qui portent une couleur, telles que pdf.js les PEINT : le rognage d'une image (clip) compte, ce que extractPdfGroundTruth ne voit pas (il lit la place
  // de l'image avant son rognage). `rgb` : [r, g, b] ; `options` : { page (1 par défaut), tolerance (25 par défaut) }. Rend { top, bottom } en pt depuis le HAUT de la page (au demi-point),
  // ou null quand rien n'a cette couleur.
  async function pdfColorRows(base64, rgb, options) {
    await ensurePdfJsLoaded();
    const opts = options || {};
    const binStr = atob(base64);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
    const pdf = await window.pdfjsLib.getDocument({ data: bytes }).promise;
    const page = await pdf.getPage(opts.page || 1);
    const scale = 2;
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: context, viewport }).promise;
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const tolerance = opts.tolerance || 25;
    let top = -1; let bottom = -1;
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x += 2) {
        const i = (y * canvas.width + x) * 4;
        if (Math.abs(data[i] - rgb[0]) < tolerance && Math.abs(data[i + 1] - rgb[1]) < tolerance && Math.abs(data[i + 2] - rgb[2]) < tolerance) { if (top < 0) top = y; bottom = y + 1; break; }
      }
    }
    return top < 0 ? null : { top: top / scale, bottom: bottom / scale };
  }

  // --- Export DOCX : ouverture du .docx GÉNÉRÉ, jamais des objets docx.js intermédiaires ---
  // Même philosophie que extractPdfGroundTruth ci-dessus, et pour la même raison : un objet
  // `docx.ImageRun`/`docx.Paragraph` en mémoire n'est PAS le fichier que Word ouvrira. Entre les deux
  // il y a la sérialisation de docx.js (et ses bugs : le compteur wp:docPr repart à 1 à chaque
  // ImageRun, un `columnWidths` absent retombe sur 100 twips/colonne - deux vrais défauts corrigés
  // dans js/docx-export.js qu'une assertion sur les objets d'entrée n'aurait JAMAIS vus). On
  // dézippe donc le .docx et on lit l'OOXML réel.
  // JSZip se charge seul (ExportCommon.ensureJsZipLoaded, comme js/main.js:onExportBatch) : js/docx-export.js n'en déclare pas de son côté.
  async function exportDocxParts(html, headerFooterData, marginsTwip) {
    await ExportCommon.ensureJsZipLoaded();
    await DocxExport.ensureDocxLibLoaded();
    const { blob, filename } = await DocxExport.getDocxBlobForRecord(html, null, {}, '', headerFooterData || null, marginsTwip || null);
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const parts = {};
    const names = Object.keys(zip.files).filter(n => !zip.files[n].dir);
    for (const name of names) {
      // word/media/* : des octets d'image, jamais du XML - gardés à part (taille seule, cf. mediaSizes).
      if (/\.(xml|rels)$/.test(name)) parts[name] = await zip.file(name).async('string');
    }
    const mediaSizes = {};
    for (const name of names.filter(n => n.startsWith('word/media/'))) {
      mediaSizes[name] = (await zip.file(name).async('uint8array')).length;
    }
    const parse = xml => new DOMParser().parseFromString(xml, 'application/xml');
    return {
      blob, filename, zip, parts, names, mediaSizes,
      doc: parse(parts['word/document.xml'] || '<x/>'),
      part: name => (parts[name] ? parse(parts[name]) : null),
    };
  }

  // --- Export Markdown : le texte du .md GÉNÉRÉ, par le même chemin que le bouton Exporter (variables remplacées, blocs conditionnels tranchés : ExportCommon.resolveRecord) ---
  // `record` et `tableId` valent {} et null quand le document n'a pas de variable. Rend le texte du fichier, son type MIME et son nom.
  async function exportMarkdown(html, headerFooterData, record, tableId, filenameTemplate) {
    const { blob, filename } = await MarkdownExport.getMarkdownBlobForRecord(html, tableId || null, record || {}, filenameTemplate || '', headerFooterData || null);
    return { text: await blob.text(), type: blob.type, filename };
  }

  // --- Export HTML : le texte du .html GÉNÉRÉ, par le même chemin que le bouton Exporter (variables remplacées, blocs conditionnels tranchés : ExportCommon.resolveRecord) ---
  // `options` : { fragment: true } pour le contenu à coller, sans quoi le fichier complet à déposer. Rend le texte du fichier, son type MIME et son nom (sans l'extension, que le téléchargement ajoute).
  async function exportHtml(html, headerFooterData, record, tableId, filenameTemplate, options) {
    const { blob, filename } = await HtmlExport.getHtmlBlobForRecord(html, tableId || null, record || {}, filenameTemplate || '', headerFooterData || null, options);
    return { text: await blob.text(), type: blob.type, filename };
  }

  // 1pt = 12700 EMU (unité native des positions/tailles de dessin OOXML, cf. EMU_PER_PT js/docx-export.js).
  const DOCX_EMU_PER_PT = 12700;
  // Décrit chaque <w:drawing> du XML donné dans l'ORDRE du document : `kind` 'inline' (image dans le
  // flux de texte) ou 'anchor' (image flottante - calque ou habillage). Pour une ancre, la position
  // est rendue en pt depuis l'origine du repère indiqué par `relativeFrom` (page/margin/paragraph...),
  // ou `alignH`/`alignV` quand Word positionne par mot-clé plutôt que par décalage ('left', 'top'...).
  // `x`/`y` valent null dans ce dernier cas : c'est une information volontairement ABSENTE du fichier,
  // pas une position à 0.
  function docxDrawings(xmlDoc) {
    const out = [];
    const drawings = xmlDoc.getElementsByTagName('w:drawing');
    for (let i = 0; i < drawings.length; i++) {
      const d = drawings[i];
      const anchor = d.getElementsByTagName('wp:anchor')[0];
      const inline = d.getElementsByTagName('wp:inline')[0];
      const box = anchor || inline;
      if (!box) continue;
      const extent = box.getElementsByTagName('wp:extent')[0];
      const docPr = box.getElementsByTagName('wp:docPr')[0];
      const entry = {
        kind: anchor ? 'anchor' : 'inline',
        widthPt: extent ? Number(extent.getAttribute('cx')) / DOCX_EMU_PER_PT : null,
        heightPt: extent ? Number(extent.getAttribute('cy')) / DOCX_EMU_PER_PT : null,
        docPrId: docPr ? docPr.getAttribute('id') : null,
      };
      if (anchor) {
        const posOf = tag => {
          const el = anchor.getElementsByTagName(tag)[0];
          if (!el) return { rel: null, pt: null, align: null };
          const offset = el.getElementsByTagName('wp:posOffset')[0];
          const align = el.getElementsByTagName('wp:align')[0];
          return {
            rel: el.getAttribute('relativeFrom'),
            pt: offset ? Number(offset.textContent) / DOCX_EMU_PER_PT : null,
            align: align ? align.textContent : null,
          };
        };
        const h = posOf('wp:positionH'), v = posOf('wp:positionV');
        entry.x = h.pt; entry.y = v.pt;
        entry.alignH = h.align; entry.alignV = v.align;
        entry.relativeFrom = { h: h.rel, v: v.rel };
        entry.behindDoc = anchor.getAttribute('behindDoc') === '1' || anchor.getAttribute('behindDoc') === 'true';
        entry.zIndex = anchor.getAttribute('relativeHeight');
        const square = anchor.getElementsByTagName('wp:wrapSquare')[0];
        entry.wrap = square ? 'square' : (anchor.getElementsByTagName('wp:wrapNone')[0] ? 'none' : null);
        entry.wrapSide = square ? square.getAttribute('wrapText') : null;
      }
      out.push(entry);
    }
    return out;
  }

  // Décrit chaque <w:p> d'un XML OOXML, dans l'ordre du document, y compris ceux imbriqués dans un
  // <w:tbl> (un `index` de paragraphe ne dit donc rien du contexte : croiser avec docxTables au besoin).
  // `text` concatène les <w:t> du paragraphe - pas les images ni les champs (numéro de page), qui ont
  // leurs propres accesseurs.
  function docxParagraphs(xmlDoc) {
    const out = [];
    const ps = xmlDoc.getElementsByTagName('w:p');
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      const pPr = p.getElementsByTagName('w:pPr')[0];
      const val = (parent, tag) => { const el = parent && parent.getElementsByTagName(tag)[0]; return el ? el.getAttribute('w:val') : null; };
      const numPr = pPr && pPr.getElementsByTagName('w:numPr')[0];
      const ts = p.getElementsByTagName('w:t');
      let text = '';
      for (let j = 0; j < ts.length; j++) text += ts[j].textContent;
      const runs = [];
      const rs = p.getElementsByTagName('w:r');
      for (let j = 0; j < rs.length; j++) {
        const r = rs[j];
        const rPr = r.getElementsByTagName('w:rPr')[0];
        const has = tag => !!(rPr && rPr.getElementsByTagName(tag)[0]);
        const t = r.getElementsByTagName('w:t')[0];
        runs.push({
          text: t ? t.textContent : '',
          bold: has('w:b'), italics: has('w:i'), strike: has('w:strike'),
          underline: has('w:u'),
          vertAlign: val(rPr, 'w:vertAlign'),
          sizeHalfPt: val(rPr, 'w:sz') ? Number(val(rPr, 'w:sz')) : null,
          color: val(rPr, 'w:color'),
          highlight: (rPr && rPr.getElementsByTagName('w:shd')[0]) ? rPr.getElementsByTagName('w:shd')[0].getAttribute('w:fill') : null,
          font: (rPr && rPr.getElementsByTagName('w:rFonts')[0]) ? rPr.getElementsByTagName('w:rFonts')[0].getAttribute('w:ascii') : null,
          hasDrawing: !!r.getElementsByTagName('w:drawing').length,
          hasFootnoteRef: !!r.getElementsByTagName('w:footnoteReference').length,
        });
      }
      out.push({
        text,
        runs,
        style: val(pPr, 'w:pStyle'),
        align: val(pPr, 'w:jc'),
        numId: numPr ? val(numPr, 'w:numId') : null,
        ilvl: numPr ? val(numPr, 'w:ilvl') : null,
        indentLeft: (pPr && pPr.getElementsByTagName('w:ind')[0]) ? pPr.getElementsByTagName('w:ind')[0].getAttribute('w:left') : null,
        pageBreakBefore: !!(pPr && pPr.getElementsByTagName('w:pageBreakBefore')[0]),
        drawingCount: p.getElementsByTagName('w:drawing').length,
      });
    }
    return out;
  }

  // Les <w:tbl> de premier niveau du corps (une 2-colonnes comme un vrai tableau : js/docx-export.js
  // émule les colonnes par un tableau sans bordures, cf. twoColumnsBlockFrom), avec le <w:tblGrid>
  // RÉEL - la cohérence tblGrid/tcW est ce que Word vérifie pour accepter le fichier.
  function docxTables(xmlDoc) {
    const body = xmlDoc.getElementsByTagName('w:body')[0];
    if (!body) return [];
    return Array.from(body.children).filter(n => n.nodeName === 'w:tbl').map(tbl => {
      const grid = tbl.getElementsByTagName('w:tblGrid')[0];
      const gridCols = grid ? Array.from(grid.getElementsByTagName('w:gridCol')).map(g => Number(g.getAttribute('w:w'))) : [];
      const rows = Array.from(tbl.children).filter(n => n.nodeName === 'w:tr').map(tr => {
        const cells = Array.from(tr.children).filter(n => n.nodeName === 'w:tc').map(tc => {
          const tcPr = tc.getElementsByTagName('w:tcPr')[0];
          const w = tcPr && tcPr.getElementsByTagName('w:tcW')[0];
          const span = tcPr && tcPr.getElementsByTagName('w:gridSpan')[0];
          const noBorder = tcPr && Array.from(tcPr.getElementsByTagName('w:tcBorders')).length
            ? Array.from(tcPr.getElementsByTagName('w:tcBorders')[0].children).every(b => b.getAttribute('w:val') === 'none')
            : null;
          let text = '';
          const ts = tc.getElementsByTagName('w:t');
          for (let j = 0; j < ts.length; j++) text += ts[j].textContent;
          return { widthTwip: w ? Number(w.getAttribute('w:w')) : null, gridSpan: span ? Number(span.getAttribute('w:val')) : 1, text, borderless: noBorder };
        });
        return { cells };
      });
      return { gridCols, rows };
    });
  }

  // <w:sectPr> : taille de page, marges (w:pgMar, en twips - la valeur que PageLayout.getMarginsTwip a
  // fournie à l'export doit se retrouver ICI telle quelle) et `titlePg` (première page différente).
  function docxSectionProps(xmlDoc) {
    const sect = xmlDoc.getElementsByTagName('w:sectPr')[0];
    if (!sect) return null;
    const pgSz = sect.getElementsByTagName('w:pgSz')[0];
    const pgMar = sect.getElementsByTagName('w:pgMar')[0];
    const num = (el, a) => (el && el.getAttribute(a) !== null ? Number(el.getAttribute(a)) : null);
    return {
      widthTwip: num(pgSz, 'w:w'), heightTwip: num(pgSz, 'w:h'), orient: pgSz ? pgSz.getAttribute('w:orient') : null,
      margins: { top: num(pgMar, 'w:top'), right: num(pgMar, 'w:right'), bottom: num(pgMar, 'w:bottom'), left: num(pgMar, 'w:left'), header: num(pgMar, 'w:header'), footer: num(pgMar, 'w:footer') },
      // CT_OnOff : la PRÉSENCE de la balise vaut `true`, sauf w:val="false" explicite (ce que docx.js écrit quand l'option est désactivée). Tester la
      // seule présence rendrait "première page différente" toujours actif.
      titlePg: (() => { const el = sect.getElementsByTagName('w:titlePg')[0]; return !!el && el.getAttribute('w:val') !== 'false' && el.getAttribute('w:val') !== '0'; })(),
      headerRefs: Array.from(sect.getElementsByTagName('w:headerReference')).map(r => r.getAttribute('w:type')),
      footerRefs: Array.from(sect.getElementsByTagName('w:footerReference')).map(r => r.getAttribute('w:type')),
    };
  }


  // Champs Word (w:instrText) dans l'ordre : 'PAGE', 'NUMPAGES'... Un VRAI champ, pas un nombre figé - c'est toute la différence entre un numéro de page
  // qui suit la pagination du lecteur et un "1" écrit en dur (ce que fait forcément le PDF, lui).
  function docxFields(xmlDoc) {
    return Array.from(xmlDoc.getElementsByTagName('w:instrText')).map(el => el.textContent.trim());
  }

  // numbering.xml : numId -> { format, text, start } du niveau 0. js/docx-export.js donne à CHAQUE <ul>/<ol> sa propre référence (jamais partagée), donc
  // un numId par liste du document - c'est ce qui garantit qu'une liste redémarre bien à 1 (ou à `start`) sans manipuler d'instance.
  function docxNumbering(numberingDoc) {
    if (!numberingDoc) return {};
    const abstracts = {};
    Array.from(numberingDoc.getElementsByTagName('w:abstractNum')).forEach(an => {
      const lvl = Array.from(an.getElementsByTagName('w:lvl')).find(l => l.getAttribute('w:ilvl') === '0');
      const val = (parent, tag) => { const el = parent && parent.getElementsByTagName(tag)[0]; return el ? el.getAttribute('w:val') : null; };
      abstracts[an.getAttribute('w:abstractNumId')] = lvl
        ? { format: val(lvl, 'w:numFmt'), text: val(lvl, 'w:lvlText'), start: val(lvl, 'w:start'), indentLeft: (lvl.getElementsByTagName('w:ind')[0] || { getAttribute: () => null }).getAttribute('w:left'), hanging: (lvl.getElementsByTagName('w:ind')[0] || { getAttribute: () => null }).getAttribute('w:hanging') }
        : null;
    });
    const out = {};
    Array.from(numberingDoc.getElementsByTagName('w:num')).forEach(n => {
      const ref = n.getElementsByTagName('w:abstractNumId')[0];
      const override = n.getElementsByTagName('w:startOverride')[0];
      const base = ref ? abstracts[ref.getAttribute('w:val')] : null;
      out[n.getAttribute('w:numId')] = base ? Object.assign({}, base, override ? { start: override.getAttribute('w:val') } : {}) : null;
    });
    return out;
  }

  // footnotes.xml : id -> texte. Les id -1 (separator) et 0 (continuationSeparator) sont posés d'office par docx.js, jamais par l'export - écartés ici pour
  // que l'appelant ne compte que les VRAIES notes du document.
  function docxFootnotes(footnotesDoc) {
    const out = {};
    if (!footnotesDoc) return out;
    Array.from(footnotesDoc.getElementsByTagName('w:footnote')).forEach(fn => {
      const id = fn.getAttribute('w:id');
      if (id === '-1' || id === '0') return;
      let text = '';
      const ts = fn.getElementsByTagName('w:t');
      for (let i = 0; i < ts.length; i++) text += ts[i].textContent;
      out[id] = text;
    });
    return out;
  }

  // Aplati récursivement un tableau de contenu pdfmake (stack/columns/table
  // body imbriqués) en une liste plate de blocs - pratique pour chercher
  // "y a-t-il un run avec ce texte quelque part" sans connaître la structure
  // exacte à l'avance.
  function flattenPdfContent(node, out) {
    out = out || [];
    if (!node) return out;
    if (Array.isArray(node)) { node.forEach(n => flattenPdfContent(n, out)); return out; }
    if (typeof node !== 'object') return out;
    out.push(node);
    if (node.stack) flattenPdfContent(node.stack, out);
    if (node.columns) flattenPdfContent(node.columns, out);
    if (node.text && Array.isArray(node.text)) flattenPdfContent(node.text, out);
    if (node.table && node.table.body) flattenPdfContent(node.table.body, out);
    return out;
  }

  function findTextBlocks(content, predicate) {
    return flattenPdfContent(content).filter(b => b && (typeof b.text === 'string' || Array.isArray(b.text)) && (!predicate || predicate(b)));
  }
  // Toutes les images du document, où que pdfmake les peigne : celles de `content` puis les images « derrière » des pages suivantes, que js/pdf-export.js met dans le fond
  // de page (`doc.background`, par page : content._backgroundByPage) parce qu'insérées dans `content` elles tomberaient sur la page précédente.
  function findImages(content) {
    const inContent = flattenPdfContent(content).filter(b => b && b.image);
    const background = content && content._backgroundByPage ? [].concat(...Object.values(content._backgroundByPage)) : [];
    return inContent.concat(background);
  }

  // Concatène tous les runs texte d'un bloc (b.text peut être une simple
  // chaîne OU un tableau de runs {text,...}) en une seule chaîne, pour une
  // recherche insensible à la découpe interne en runs.
  function blockPlainText(block) {
    if (!block) return '';
    if (typeof block.text === 'string') return block.text;
    if (Array.isArray(block.text)) return block.text.map(r => (typeof r === 'string' ? r : (r.text || ''))).join('');
    return '';
  }

  // Saisies et confirmations du widget (js/dialogs.js) : remplace Dialogs.prompt / Dialogs.confirm par des réponses toutes faites, comme ces suites remplaçaient
  // window.prompt / window.confirm avant que ces boîtes deviennent des fenêtres du widget (29/09). `answers` : { prompt?, confirm?, confirmWithCheckbox? }, chacune une valeur ou une
  // fonction des options reçues ; sans réponse donnée : saisie annulée (null), confirmation refusée (false ; `confirmWithCheckbox` : { confirmed: false, checked: false }). `asked` liste les demandes reçues ({ kind, ...options }),
  // `restore()` remet les vraies fenêtres. Le clic réel dans la fenêtre a son propre test : dialogsMouse (dev-tests/verify-dialogs-mouse.mjs).
  // `choose` (la question « Enregistrer / Abandonner / Annuler » d'avant un changement de modèle) n'est remplacée que si `answers` en donne une : sinon la réponse
  // par défaut du harnais, plus bas, reste en place.
  function stubDialogs(answers) {
    const orig = { prompt: Dialogs.prompt, confirm: Dialogs.confirm, confirmWithCheckbox: Dialogs.confirmWithCheckbox, choose: Dialogs.choose };
    const asked = [];
    const answerFor = (kind, fallback) => async opts => {
      asked.push(Object.assign({ kind }, opts));
      const a = (answers || {})[kind];
      return typeof a === 'function' ? a(opts) : (a === undefined ? fallback : a);
    };
    Dialogs.prompt = answerFor('prompt', null);
    Dialogs.confirm = answerFor('confirm', false);
    Dialogs.confirmWithCheckbox = answerFor('confirmWithCheckbox', { confirmed: false, checked: false });
    if (answers && answers.choose !== undefined) Dialogs.choose = answerFor('choose', null);
    return { asked, restore() { Dialogs.prompt = orig.prompt; Dialogs.confirm = orig.confirm; Dialogs.confirmWithCheckbox = orig.confirmWithCheckbox; Dialogs.choose = orig.choose; } };
  }

  // Avant de quitter un modèle dont des modifications attendent, main.js (askBeforeLeaving) pose la question « Enregistrer / Abandonner / Annuler » (choix d'Antoine du
  // 01/10, « Toujours demander »). resetEditor() ci-dessus passe par Editor.setHTML, que main.js compte comme une modification en attente : sans réponse toute faite,
  // chaque scénario qui change de modèle ou en crée un derrière lui attendrait une personne. La réponse par défaut est « Abandonner » - ce que le widget faisait avant la
  // question : le contenu en attente disparaissait. `withRealChoose(fn)` rend la vraie fenêtre le temps de `fn` (le scénario clique alors ses boutons, comme la personne) ;
  // `choosePrompts` garde les demandes reçues par la réponse par défaut, pour un scénario qui veut savoir si la question a été posée.
  const realChoose = Dialogs.choose;
  const choosePrompts = [];
  const defaultChoose = async (opts) => { choosePrompts.push(opts); return 'discard'; };
  Dialogs.choose = defaultChoose;
  async function withRealChoose(fn) {
    const before = Dialogs.choose;
    Dialogs.choose = realChoose;
    try { return await fn(); }
    finally { Dialogs.choose = before; }
  }

  return {
    sleep, tiptap, resetEditor, stubDialogs, withRealChoose, choosePrompts, focusAtEnd, focusInElement, typeText, fieldEditor, fieldType, fieldKey, fieldSelect, fieldEnd,
    selectAllInEditor, selectAllInElement, clickButton, insertImage, selectAtomNode, openFlyout, clickRow,
    dragFromTo, exportPdfContent, flattenPdfContent, findTextBlocks, findImages, blockPlainText,
    ensurePdfJsLoaded, extractPdfGroundTruth, extractPdfLinks, extractPdfLines, extractPdfBoxes, pdfColorRows, makeImage,
    exportDocxParts, docxDrawings, docxParagraphs, docxTables, docxSectionProps,
    docxFields, docxNumbering, docxFootnotes, exportMarkdown, exportHtml,
    renderReaderMode, setA4Preview, findByText, compareEditorReaderPosition, compareEditorReaderImage,
  };
})();
