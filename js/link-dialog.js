// Liens de l'éditeur. La marque `link` vient de StarterKit (js/editor.js la configure) ; ce module apporte le reste :
//  - la fenêtre « Insérer / Modifier le lien » (bouton de la barre, ligne « Lien… », Ctrl+K / ⌘K) : une adresse, plus le texte à afficher quand rien
//    n'est sélectionné ; Entrée valide, Échap annule, « Retirer le lien » quand le curseur est dans un lien ;
//  - la normalisation de l'adresse (normalizeUrl) : web, e-mail ou téléphone, rien d'autre (jamais `javascript:` ni `data:`) ;
//  - le raccourci (createExtension) et, dans l'éditeur, Ctrl/⌘+clic pour ouvrir un lien avec une info-bulle qui montre l'adresse (wireEditor) : un
//    clic simple place le curseur, sinon on ne pourrait plus corriger le lien.
// Le rendu (Lecture, PDF, Word, email) est dans leurs modules ; styles de la fenêtre : css/link-dialog.css, du lien : css/editor-v2.css.
const LinkDialog = (function () {
  const el = Dom.el;

  const isMac = () => /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || '');
  const modKey = () => (isMac() ? '⌘' : 'Ctrl');
  // Même écriture que l'infobulle de Enregistrer (decorateSaveButtonShortcut dans js/main.js) : ⌘K sur macOS, Ctrl+K ailleurs, ou la touche choisie
  // dans Réglages > Raccourcis (js/shortcuts.js ; '' quand elle a été retirée).
  const shortcutLabel = () => (typeof Shortcuts !== 'undefined' ? Shortcuts.label('link') : (isMac() ? '⌘K' : 'Ctrl+K'));

  // Normalisation de l'adresse : trois familles seulement (https/http, mailto, tel), car l'adresse finit dans un href qui s'ouvre d'un clic en
  // Lecture et dans les exports. La personne n'écrit pas le schéma : « exemple.fr » devient https://exemple.fr, « nom@exemple.fr » mailto:, « 01 23
  // 45 67 89 » tel:. Retourne { href, text } (`text` : l'affichage quand aucun texte n'est donné) ou { error: 'empty' | 'invalid' }.
  const HOST = /^(?:localhost|(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?)(?::\d{1,5})?(?:[/?#]\S*)?$/iu;
  const EMAIL = /^[^\s@/:?#]+@[^\s@/:?#]+\.[^\s@/:?#]{2,}$/;
  const PHONE = /^\+?\(?\d[\d\s().-]{4,}$/;
  const SCHEME = /^([a-z][a-z0-9+.-]*):/i;

  const digitsOf = value => value.replace(/\D/g, '');
  const telHref = value => 'tel:' + (value.trim().startsWith('+') ? '+' : '') + digitsOf(value);
  const isPhone = value => PHONE.test(value) && digitsOf(value).length >= 6 && digitsOf(value).length <= 15;

  function webHref(candidate) {
    let url;
    try { url = new URL(candidate); } catch (e) { return null; }
    if (!/^https?:$/.test(url.protocol) || !url.hostname) return null;
    // Une adresse sans caractère à encoder reste telle que saisie (le navigateur ajouterait une barre finale à « https://exemple.fr ») ; sinon la
    // forme encodée.
    return /[\s"<>]/.test(candidate) ? url.href : candidate;
  }

  // { href, text } d'une adresse web que le navigateur accepte, sinon { error: 'invalid' }.
  function webResult(candidate, text) {
    const href = webHref(candidate);
    return href ? { href, text } : { error: 'invalid' };
  }

  // Une adresse qui commence par un schéma : seuls http(s), mailto et tel passent, les autres (javascript:, data:, file:...) sont refusés.
  function schemeResult(scheme, rest, value) {
    if (scheme === 'http' || scheme === 'https') return rest.startsWith('//') ? webResult(scheme + ':' + rest, value) : { error: 'invalid' };
    if (scheme === 'mailto') {
      return /^[^\s?#]+@[^\s?#]+(?:\?\S*)?$/.test(rest) ? { href: 'mailto:' + rest, text: rest.replace(/\?.*$/, '') } : { error: 'invalid' };
    }
    if (scheme === 'tel') return isPhone(rest) ? { href: telHref(rest), text: rest.trim() } : { error: 'invalid' };
    return { error: 'invalid' };
  }

  function normalizeUrl(raw) {
    const value = String(raw == null ? '' : raw).trim();
    if (!value) return { error: 'empty' };
    const schemeMatch = value.match(SCHEME);
    const rest = schemeMatch ? value.slice(schemeMatch[0].length) : '';
    // « localhost:3000 » et « exemple.fr:8080/x » ressemblent à un schéma : un numéro de port derrière les deux-points dit que c'est une machine.
    // « tel: » fait exception, son adresse est un numéro (« tel:0612345678 »).
    const looksLikePort = schemeMatch && schemeMatch[1].toLowerCase() !== 'tel' && /^\d+(?:[/?#]|$)/.test(rest);
    if (schemeMatch && !looksLikePort) return schemeResult(schemeMatch[1].toLowerCase(), rest, value);
    if (EMAIL.test(value)) return { href: 'mailto:' + value, text: value };
    if (isPhone(value)) return { href: telHref(value), text: value };
    if (value.startsWith('//')) return webResult('https:' + value, value);
    if (HOST.test(value)) return webResult('https://' + value, value);
    return { error: 'invalid' };
  }

  // Ouvre une adresse déjà normalisée par un <a> synthétique cliqué, comme partout dans le widget (window.open se comporte moins bien dans l'iframe
  // d'un widget Grist). Un lien web s'ouvre dans un nouvel onglet ; mailto: et tel: passent la main à l'application du système (dans le cadre isolé de GFS, eux aussi s'ouvrent dans un
  // nouvel onglet : GfsLink.opensInNewTab). Le geste est celui de js/frame-link.js (openUrl), que l'objet à lien et le diaporama partagent.
  const openExternal = href => FrameLink.openUrl(href);

  // Ce que la sélection permet : un bloc de code n'accepte aucune marque (donc aucun lien) ; ailleurs, `can().setLink` dit si la marque passe sur la
  // sélection (une image seule, un saut de page, une sélection sans texte : non). Sans sélection, le texte du lien s'insère : il suffit que le
  // curseur soit dans un bloc de texte.
  function canLinkHere(ed) {
    if (!ed || !ed.isEditable || ed.isActive('codeBlock')) return false;
    const { selection } = ed.state;
    if (selection.empty) return selection.$from.parent.inlineContent;
    return ed.can().setLink({ href: 'https://exemple.fr' });
  }

  // La fenêtre : où le lien mène (une adresse, ou un titre ou un signet du document : « Dans ce document », js/anchors.js), puis le texte à afficher quand rien n'est
  // sélectionné.
  let win = null;
  let refs = null;
  let ctx = null; // { from, to, empty, href, withText, object } : la sélection à l'ouverture ; `object` : { apply(href, claim, trans), remove(), trans } quand la fenêtre sert à un objet de diapositive (js/frame-link.js)
  let mode = 'web'; // 'web' ou 'document' : ce que la fenêtre montre
  let slideTargets = false; // la liste « Dans ce document » commence par les diapositives de la présentation

  // Un en-tête, un pied de page et un modèle d'e-mail n'ont pas de signet où mener (la Lecture et les exports ne le résolvent que dans le texte) : la clé de la raison, ou null.
  const documentLock = () => (HeaderFooterPreview.getHfMode() || MainToolbar.isEmailMode() ? 'hyperlink.mode.documentLocked' : null);

  // Liste avec recherche (js/search-select.js) : un titre ou un signet se cherche comme une colonne. Le <select> reste la source de la valeur, et la liste native si le composant est
  // indisponible (rend alors null).
  function searchableTargets(select) {
    try { return SearchSelect.attachTargets(select, { labelledBy: 'pp-link-target-label' }); }
    catch (e) { console.warn('[LinkDialog] recherche de titre indisponible, liste native conservée', e); return null; }
  }

  function ensure() {
    if (win) return;
    // restoreFocus: false : le focus revient à l'éditeur (closeWindow), pas au bouton de la barre : la sélection y est restée.
    win = ModalBase.create({ id: 'pp-link-modal', titleId: 'pp-link-title', size: 'sm', boxClass: 'pp-link-box', actionsClass: 'var-modal-actions', onEscape: () => closeWindow(), restoreFocus: false });
    // Deux vraies cases d'option (les flèches, Tab et le grisage sont ceux du navigateur) : une adresse, ou un endroit du document.
    const modes = el('div', 'pp-link-modes');
    modes.setAttribute('role', 'radiogroup');
    const modeBoxes = {};
    ['web', 'document'].forEach(value => {
      const label = el('label', 'pp-link-mode');
      const input = el('input');
      input.type = 'radio';
      input.name = 'pp-link-mode';
      input.value = value;
      input.addEventListener('change', () => { if (input.checked) setMode(value, true); });
      const text = el('span');
      label.append(input, text);
      modes.appendChild(label);
      modeBoxes[value] = { label, input, text };
    });
    const webField = el('div', 'pp-link-field');
    const urlLabel = el('label', 'pp-dialog-label');
    urlLabel.htmlFor = 'pp-link-url';
    const url = el('input', 'pp-dialog-input');
    url.id = 'pp-link-url';
    url.type = 'text';
    url.inputMode = 'url';
    url.autocomplete = 'off';
    url.spellcheck = false;
    url.setAttribute('aria-describedby', 'pp-link-hint pp-link-error');
    // L'indication et l'erreur commencent sous le champ, pas sous son libellé.
    const hint = el('p', 'pp-link-note');
    hint.id = 'pp-link-hint';
    const error = el('p', 'pp-link-note pp-link-error');
    error.id = 'pp-link-error';
    error.setAttribute('role', 'alert');
    error.hidden = true;
    webField.append(urlLabel, url, hint, error);
    const docField = el('div', 'pp-link-field');
    const targetLabel = el('label', 'pp-dialog-label');
    targetLabel.id = 'pp-link-target-label';
    targetLabel.htmlFor = 'pp-link-target';
    const target = el('select', 'pp-dialog-input');
    target.id = 'pp-link-target';
    target.setAttribute('aria-describedby', 'pp-link-target-hint pp-link-target-error');
    const targetHint = el('p', 'pp-link-note');
    targetHint.id = 'pp-link-target-hint';
    const targetError = el('p', 'pp-link-note pp-link-error');
    targetError.id = 'pp-link-target-error';
    targetError.setAttribute('role', 'alert');
    targetError.hidden = true;
    docField.append(targetLabel, target, targetHint, targetError);
    const textField = el('div', 'pp-link-text-field');
    const textLabel = el('label', 'pp-dialog-label');
    textLabel.htmlFor = 'pp-link-text';
    const text = el('input', 'pp-dialog-input');
    text.id = 'pp-link-text';
    text.type = 'text';
    text.autocomplete = 'off';
    textField.append(textLabel, text);
    // L'ANIMATION AU CLIC d'un objet dont le lien mène à une diapositive (js/frame-link.js:transText) : l'effet (celui de la diapositive visée, aucun, ou l'un de ceux d'une transition), son côté et sa durée. Les
    // listes tiennent sur deux lignes (l'effet, dont le nom est long, a la sienne ; le côté et la durée se partagent l'autre) ; le côté et la durée restent là, grisés, quand l'effet n'en a pas.
    const transField = el('fieldset', 'pp-link-trans');
    transField.hidden = true;
    const transLegend = el('legend', 'pp-dialog-label');
    const transRow = el('div', 'pp-link-trans-row');
    const transRowMore = el('div', 'pp-link-trans-row');
    const transSelect = id => { const select = el('select', 'pp-dialog-input'); select.id = id; return select; };
    const trans = { field: transField, legend: transLegend, effect: transSelect('pp-link-trans-effect'), side: transSelect('pp-link-trans-side'), dur: transSelect('pp-link-trans-dur') };
    transRow.append(trans.effect);
    transRowMore.append(trans.side, trans.dur);
    transField.append(transLegend, transRow, transRowMore);
    win.body.append(modes, webField, docField, transField, textField);
    const { first: remove, cancel, ok } = win.addButtons('var-modal-danger');
    refs = { modes, modeBoxes, webField, docField, urlLabel, url, hint, error, targetLabel, target, targetHint, targetError, targetList: searchableTargets(target), trans, textField, textLabel, text, remove, cancel, ok };

    // Le texte de l'erreur est vidé avec elle : un élément caché que aria-describedby désigne serait encore lu.
    url.addEventListener('input', () => { error.hidden = true; error.textContent = ''; url.removeAttribute('aria-invalid'); });
    target.addEventListener('change', () => { targetError.hidden = true; targetError.textContent = ''; target.removeAttribute('aria-invalid'); syncTrans(); });
    trans.effect.addEventListener('change', () => { fillTransSides(trans.effect.value, trans.side.value); syncTrans(); });
    const submitOnEnter = event => {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      ok.click();
    };
    url.addEventListener('keydown', submitOnEnter);
    text.addEventListener('keydown', submitOnEnter);
    modes.addEventListener('keydown', submitOnEnter);
    cancel.addEventListener('click', () => closeWindow());
    ok.addEventListener('click', applyLink);
    remove.addEventListener('click', removeLink);
  }

  function closeWindow() {
    if (win) win.hide();
    EditorCore.focusEditor();
  }

  // L'animation au clic d'un objet à lien
  const optionOf = (value, text) => { const option = el('option'); option.value = value; option.textContent = text; return option; };
  // L'effet : « celle de la diapositive visée » (le choix par défaut), aucun, puis les effets d'une transition, dans l'ordre où la fenêtre « Transition… » les propose.
  function fillTransEffects(current) {
    const { effect } = refs.trans;
    effect.replaceChildren(optionOf('', I18n.t('hyperlink.trans.target')), optionOf('none', I18n.t('slides.transition.none')), ...SlideProps.KINDS.map(kind => optionOf(kind, I18n.t('slides.transition.' + kind))));
    effect.value = current;
  }
  // Le côté : ceux que l'effet offre (js/slide-props.js:choicesOf), nommés par le sens du mouvement ; `current` reste choisi quand l'effet l'offre.
  function fillTransSides(kind, current) {
    const { side } = refs.trans;
    side.replaceChildren(...SlideProps.choicesOf(kind).map(item => optionOf(item.side, item.glyph + '  ' + I18n.t(item.key))));
    side.value = Array.from(side.options).some(option => option.value === current) ? current : side.options[0].value;
  }
  // La durée : la liste de la fenêtre « Transition… », et celle du lien quand elle n'y est pas (un fichier, une valeur écrite à la main), à sa place.
  function fillTransDurations(current) {
    const { dur } = refs.trans;
    const list = SlideProps.DURATION_CHOICES.indexOf(current) === -1 ? SlideProps.DURATION_CHOICES.concat(current).sort((a, b) => a - b) : SlideProps.DURATION_CHOICES;
    dur.replaceChildren(...list.map(ms => optionOf(String(ms), I18n.t('slides.transition.seconds', { n: String(ms / 1000).replace('.', I18n.getLang() === 'fr' ? ',' : '.') }))));
    dur.value = String(current);
  }
  // Le lien choisi mène-t-il à une diapositive, de sorte qu'un effet puisse l'accompagner ? Une diapositive, un titre, un signet, ou une action qui change de diapositive.
  function targetAnimates() {
    const value = refs.target.value;
    if (!value) return false;
    return value.indexOf('x:') === 0 ? FrameLink.canAnimate(FrameLink.hrefOfAction(value.slice(2))) : true;
  }
  // Le champ de l'animation n'est là que pour un objet dont le lien mène à une diapositive ; le côté et la durée sont grisés quand l'effet n'en a pas (rien ne disparaît : leur raison en info-bulle).
  function syncTrans() {
    if (!refs) return;
    const { field, effect, side, dur } = refs.trans;
    field.hidden = !(ctx && ctx.object && mode === 'document' && targetAnimates());
    const kind = effect.value;
    const real = SlideProps.KINDS.indexOf(kind) !== -1;
    side.disabled = !(real && SlideProps.SIDED.indexOf(kind) !== -1);
    dur.disabled = !real;
    const why = key => (key ? I18n.t(key) : '');
    side.title = side.disabled ? why(real ? 'slides.transition.noDirection' : 'hyperlink.trans.noEffect') : '';
    dur.title = dur.disabled ? why('hyperlink.trans.noEffect') : '';
  }
  // Ce que la personne a choisi, tel que l'objet le garde (js/frame-link.js:transText) : '' pour l'effet de la diapositive visée.
  function transValue() {
    const { field, effect, side, dur } = refs.trans;
    if (field.hidden || !effect.value) return '';
    if (effect.value === 'none') return 'none';
    return FrameLink.transText(effect.value + ' ' + side.value + ' ' + dur.value);
  }
  // Les trois listes d'après l'animation `text` que l'objet a aujourd'hui.
  function presentTrans(text) {
    const part = String(text || '').split(' ');
    const kind = part[0] === 'none' || SlideProps.KINDS.indexOf(part[0]) !== -1 ? part[0] : '';
    const { legend, effect, side, dur } = refs.trans;
    legend.textContent = I18n.t('hyperlink.trans.label');
    effect.setAttribute('aria-label', I18n.t('slides.transition.effect'));
    side.setAttribute('aria-label', I18n.t('slides.transition.direction'));
    dur.setAttribute('aria-label', I18n.t('slides.transition.duration'));
    fillTransEffects(kind);
    fillTransSides(kind, part[1]);
    fillTransDurations(Number(part[2]) || SlideProps.DEFAULTS.dur);
  }

  // Ce que la fenêtre montre : le champ de l'adresse ou la liste des titres et signets, et l'indication du texte à afficher qui va avec.
  function setMode(next, focus) {
    mode = next;
    const { modeBoxes, webField, docField, url, target, targetList, text } = refs;
    modeBoxes[next].input.checked = true;
    webField.hidden = next !== 'web';
    docField.hidden = next !== 'document';
    text.placeholder = I18n.t(next === 'document' ? (slideTargets ? 'hyperlink.text.placeholderSlide' : 'hyperlink.text.placeholderDocument') : 'hyperlink.text.placeholder');
    if (focus) {
      if (next === 'document') { target.focus(); } else { url.focus(); url.select(); }
    }
    if (targetList) targetList.sync();
    syncTrans();
  }

  // Les titres et les signets du document dans la liste, les groupes étant « Titres » et « Signets » ; `selectedId` : l'adresse du lien qu'on modifie. Rend vrai quand
  // le document a au moins un titre ou un signet.
  function fillTargets(ed, selectedId, selectedAction) {
    const { target, targetLabel, targetHint, targetList } = refs;
    const { headings, bookmarks, slides } = Anchors.targets(ed);
    // Dans une présentation, la liste commence par les diapositives : le libellé, l'invite, l'indication et le texte d'un lien neuf le disent.
    const slideMode = slides.length > 0;
    slideTargets = slideMode;
    targetLabel.textContent = I18n.t(slideMode ? 'hyperlink.target.labelSlide' : 'hyperlink.target.label');
    target.textContent = '';
    const placeholder = Dom.option('', I18n.t(slideMode ? 'hyperlink.target.placeholderSlide' : 'hyperlink.target.placeholder'));
    placeholder.disabled = true;
    target.appendChild(placeholder);
    const group = (labelKey, entries, valueOf, hintOf) => {
      if (!entries.length) return;
      const optgroup = el('optgroup');
      optgroup.label = I18n.t(labelKey);
      entries.forEach((entry, index) => {
        const opt = Dom.option(valueOf(entry, index), entry.text || entry.name);
        opt.dataset.name = entry.text || entry.name;
        const hint = hintOf(entry);
        if (hint) opt.dataset.hint = hint;
        optgroup.appendChild(opt);
      });
      target.appendChild(optgroup);
    };
    group('hyperlink.target.slides', slides, entry => 's:' + entry.index, () => '');
    group('hyperlink.target.headings', headings, (entry, index) => 'h:' + index, entry => I18n.t('hyperlink.target.level', { n: entry.level }));
    group('hyperlink.target.bookmarks', bookmarks, entry => 'a:' + entry.id, entry => entry.snippet);
    // Pour un objet de diapositive, la liste finit par les actions du diaporama (la suivante, la précédente... : js/frame-link.js).
    if (ctx.object && slideMode) group('hyperlink.target.actions', FrameLink.ACTIONS.map(name => ({ name, text: I18n.t('hyperlink.action.' + name) })), entry => 'x:' + entry.name, () => '');
    // Le choix d'un lien qu'on modifie : son signet, sinon le titre qui porte cette adresse.
    let selected = '';
    if (selectedAction) selected = 'x:' + selectedAction;
    else if (selectedId) {
      const slide = slides.find(entry => entry.id === selectedId);
      if (slide) selected = 's:' + slide.index;
      else if (bookmarks.some(entry => entry.id === selectedId)) selected = 'a:' + selectedId;
      else { const rank = headings.findIndex(entry => entry.id === selectedId); if (rank >= 0) selected = 'h:' + rank; }
    }
    target.value = selected;
    const any = headings.length + bookmarks.length + slides.length > 0;
    target.disabled = !any;
    const hint = ctx.object && slideMode ? 'hyperlink.target.hintObject' : slideMode ? 'hyperlink.target.hintSlide' : 'hyperlink.target.hint';
    targetHint.textContent = I18n.t(!any ? 'hyperlink.target.none' : selectedId && !selected ? (slideMode ? 'hyperlink.target.missingSlide' : 'hyperlink.target.missing') : hint);
    if (targetList) targetList.sync();
    return any;
  }

  // Ouvre la fenêtre sur la sélection de l'éditeur ; faux (sans rien ouvrir) quand un lien n'a pas de sens ici : le raccourci avale alors quand même
  // la frappe, pour que Ctrl+K ne tombe pas sur le navigateur.
  function open() {
    const ed = EditorCore.getEditor();
    if (!canLinkHere(ed)) return false;
    ensure();
    const { from, to, empty } = ed.state.selection;
    const href = (ed.getAttributes('link') || {}).href || '';
    // Texte à afficher : seulement quand il n'y a rien de sélectionné ni de lien sous le curseur - sinon c'est le texte qui est déjà là, qu'on garde
    // tel quel.
    ctx = { from, to, empty, href, withText: empty && !href, object: null };
    present(ed, href);
    return true;
  }

  // La même fenêtre pour un objet de diapositive (le bouton « Lien… » de sa barre, js/free-frame.js) : `href` est son lien d'aujourd'hui ('' sans), `apply(href, claim)` pose le lien choisi (et le signet d'une
  // diapositive qui n'en avait pas : claimInto), `remove()` le retire. Pas de texte à afficher ; la liste « Dans ce document » finit par les actions du diaporama (js/frame-link.js).
  function openForObject(options) {
    ensure();
    const href = FrameLink.text(options.href);
    ctx = { from: 0, to: 0, empty: true, href, withText: false, object: { apply: options.apply, remove: options.remove, trans: options.trans || '' } };
    present(EditorCore.getEditor(), href);
  }

  // Ce qu'un signet demandé pour une diapositive ou un titre (`claim`, rendu par pickedTarget) ajoute à la transaction `tr` du lien : la diapositive prend son repère (SlideProps.CLAIM_META), le titre son adresse.
  function claimInto(tr, claim) {
    if (!claim) return tr;
    if (claim.slide != null) tr.setMeta(SlideProps.CLAIM_META, { index: claim.slide, id: claim.id });
    else tr.setNodeAttribute(claim.pos, 'anchorId', claim.id);
    return tr;
  }

  // Remplit la fenêtre d'après `ctx` et le lien `href` de la sélection (ou de l'objet), puis l'ouvre.
  function present(ed, href) {
    const anchorId = Anchors.idOfHref(href);
    const action = ctx.object ? FrameLink.actionOf(href) : '';
    const { modes, modeBoxes, urlLabel, url, hint, error, targetLabel, target, targetError, textField, textLabel, text, remove, cancel, ok } = refs;
    win.title.textContent = I18n.t(ctx.object ? 'hyperlink.title.object' : href ? 'hyperlink.title.edit' : 'hyperlink.title.new');
    modes.setAttribute('aria-label', I18n.t('hyperlink.mode.label'));
    modeBoxes.web.text.textContent = I18n.t('hyperlink.mode.web');
    modeBoxes.document.text.textContent = I18n.t('hyperlink.mode.document');
    // Grisée avec sa raison en info-bulle, jamais retirée.
    const lock = documentLock();
    modeBoxes.document.input.disabled = !!lock;
    modeBoxes.document.label.classList.toggle('pp-link-mode-off', !!lock);
    if (lock) modeBoxes.document.label.title = I18n.t(lock); else modeBoxes.document.label.removeAttribute('title');
    urlLabel.textContent = I18n.t('hyperlink.url.label');
    url.placeholder = I18n.t('hyperlink.url.placeholder');
    url.value = anchorId || action ? '' : href;
    url.removeAttribute('aria-invalid');
    hint.textContent = I18n.t('hyperlink.url.hint');
    error.hidden = true;
    error.textContent = '';
    targetLabel.textContent = I18n.t('hyperlink.target.label');
    targetError.hidden = true;
    targetError.textContent = '';
    target.removeAttribute('aria-invalid');
    fillTargets(ed, anchorId, action);
    textField.hidden = !ctx.withText;
    textLabel.textContent = I18n.t('hyperlink.text.label');
    text.value = '';
    remove.textContent = I18n.t('hyperlink.remove');
    remove.hidden = !href;
    cancel.textContent = I18n.t('common.cancel');
    ok.textContent = I18n.t(href || ctx.object ? 'common.confirm' : 'common.insert');
    if (ctx.object) presentTrans(ctx.object.trans);
    setMode((anchorId || action) && !lock ? 'document' : 'web', false);
    win.show(mode === 'document' ? target : url);
    if (mode === 'web') url.select();
  }

  function showError(kind) {
    const { url, error } = refs;
    error.textContent = I18n.t(kind === 'empty' ? 'hyperlink.error.empty' : 'hyperlink.error.invalid');
    error.hidden = false;
    url.setAttribute('aria-invalid', 'true');
    url.focus();
  }

  function showTargetError(key) {
    const { target, targetError } = refs;
    targetError.textContent = I18n.t(key);
    targetError.hidden = false;
    target.setAttribute('aria-invalid', 'true');
    target.focus();
  }

  // La diapositive, le titre ou le signet choisi : { id, label (le texte qu'un lien neuf affiche), claim ({ pos, id } : l'adresse qu'un titre sans signet reçoit en même temps que le lien ; { slide, id } :
  // celle d'une diapositive qui n'en a pas) }, ou { error }. Relu dans le document au moment de valider : il a pu changer depuis l'ouverture (écriture en direct).
  function pickedTarget(ed) {
    const value = refs.target.value;
    if (!value) return { error: 'hyperlink.error.noTarget' };
    if (value.indexOf('x:') === 0) {
      const name = value.slice(2);
      return FrameLink.hrefOfAction(name) ? { action: name, label: I18n.t('hyperlink.action.' + name), claim: null } : { error: 'hyperlink.target.missing' };
    }
    if (value.indexOf('s:') === 0) {
      const slide = Anchors.targets(ed).slides[parseInt(value.slice(2), 10)];
      if (!slide) return { error: 'hyperlink.target.missingSlide' };
      const label = slide.title || Anchors.slideLabel(slide.index, '');
      if (slide.id) return { id: slide.id, label, claim: null };
      const id = Anchors.slideIdFor(ed, slide.index);
      return { id, label, claim: { slide: slide.index, id } };
    }
    if (value.indexOf('a:') === 0) {
      const id = value.slice(2);
      const label = Anchors.labelOf(ed, id);
      return label ? { id, label, claim: null } : { error: 'hyperlink.target.missing' };
    }
    const heading = Anchors.targets(ed).headings[parseInt(value.slice(2), 10)];
    if (!heading) return { error: 'hyperlink.target.missing' };
    if (heading.id) return { id: heading.id, label: heading.plain, claim: null };
    const id = Anchors.idFor(ed, heading.pos);
    return { id, label: heading.plain, claim: { pos: heading.pos, id } };
  }

  function applyLink() {
    const ed = EditorCore.getEditor();
    let href;
    let label;
    let claim = null;
    if (mode === 'document') {
      const picked = pickedTarget(ed);
      if (picked.error) { showTargetError(picked.error); return; }
      href = picked.action ? FrameLink.hrefOfAction(picked.action) : Anchors.hrefOf(picked.id);
      label = picked.label;
      claim = picked.claim;
    } else {
      const result = normalizeUrl(refs.url.value);
      if (result.error) { showError(result.error); return; }
      href = result.href;
      label = result.text;
    }
    // Un objet de diapositive : c'est lui qui pose le lien (js/free-frame.js), le texte n'y est pour rien.
    if (ctx.object) {
      const object = ctx.object;
      const trans = FrameLink.canAnimate(href) ? transValue() : '';
      closeWindow();
      object.apply(FrameLink.text(href), claim, trans);
      return;
    }
    // La sélection de l'éditeur n'a pas bougé pendant que la fenêtre était ouverte (le focus est parti, pas la sélection) : les commandes s'y
    // appliquent. Un titre sans signet reçoit son adresse dans la même transaction que le lien : un seul Annuler défait les deux ; une diapositive sans signet en reçoit un dans l'événement du lien
    // (SlideProps.CLAIM_META : le rangement de son repère le pose après la transaction, avec elle dans l'historique).
    const chain = ed.chain().focus();
    if (claim) chain.command(({ tr }) => { claimInto(tr, claim); return true; });
    if (ctx.withText) {
      // Le curseur sort du lien après l'insertion : ce qui se tape ensuite ne s'ajoute pas à son texte (la marque de TipTap s'étend sinon, autolink
      // actif).
      chain.insertContentAt(ctx.from, { type: 'text', text: refs.text.value.trim() || label, marks: [{ type: 'link', attrs: { href } }] }).unsetMark('link').run();
    } else if (ctx.empty) {
      // Curseur dans un lien : l'adresse change pour tout le lien, le curseur reste où il était (extendMarkRange sélectionne le lien entier).
      chain.extendMarkRange('link').setLink({ href }).setTextSelection(ctx.from).run();
    } else {
      chain.setLink({ href }).run();
    }
    closeWindow();
  }

  function removeLink() {
    if (ctx.object) {
      const object = ctx.object;
      closeWindow();
      object.remove();
      return;
    }
    EditorCore.getEditor().chain().focus().unsetLink().run();
    closeWindow();
  }

  // Sortir du lien après un collage (« je colle un lien, je tape une espace, et l'espace reste dans le lien »). La marque `link` de TipTap est « inclusive » (la frappe au bout d'un
  // lien l'allonge : de quoi corriger une adresse tapée), et la règle de collage de TipTap ne lui retire la marque en attente que si le texte collé ne finit pas sur le lien ; une
  // adresse collée seule, ou un lien copié d'une page web, laissait donc le curseur « dans » le lien. Comme dans Word et Docs, ce qui se tape juste après un collage qui finit sur un
  // lien n'en fait plus partie : le plugin retire la marque aux marques en attente du curseur, dans la transaction du collage (un seul Annuler), et seulement quand le lien s'arrête
  // là (un collage au milieu d'un lien, ou devant une suite du même lien, reste dans le lien). Les autres marques (gras, couleur…) suivent comme avant.
  function exitLinkAfterPaste({ Plugin, PluginKey }) {
    const key = new PluginKey('linkExitAfterPaste');
    return new Plugin({
      key,
      // Vrai pour toute la série de transactions d'un collage (la règle de collage de TipTap pose le lien dans une transaction ajoutée après la sienne) ; la frappe suivante le remet à faux.
      state: {
        init: () => false,
        apply: (tr, pasted) => (tr.getMeta('uiEvent') === 'paste' ? true : (tr.getMeta('appendedTransaction') ? pasted : false)),
      },
      appendTransaction(transactions, oldState, newState) {
        if (!key.getState(newState) || !newState.selection.empty) return null;
        const type = newState.schema.marks.link;
        if (!type) return null;
        const { $from } = newState.selection;
        const marks = newState.storedMarks || $from.marks();
        const link = type.isInSet(marks);
        if (!link) return null;
        // Le même lien continue après le curseur : le collage est dans le lien, la frappe y reste.
        const after = $from.nodeAfter;
        if (after && link.isInSet(after.marks)) return null;
        return newState.tr.setStoredMarks(type.removeFromSet(marks)).setMeta('addToHistory', false);
      },
    });
  }

  // Raccourci, ouverture au Ctrl/⌘+clic, info-bulle ; la sortie du lien après un collage.
  function createExtension(Extension, { Plugin, PluginKey }) {
    return Extension.create({
      name: 'linkShortcut',
      addKeyboardShortcuts() {
        // Toujours consommé quand l'éditeur a le focus : même là où un lien n'a pas de sens (bloc de code), Ctrl+K ne doit pas aller au navigateur.
        return { 'Mod-k': () => { open(); return true; } };
      },
      addProseMirrorPlugins() {
        return [exitLinkAfterPaste({ Plugin, PluginKey })];
      },
    });
  }

  let tip = null;
  let tipTimer = null;
  function hideTip() {
    clearTimeout(tipTimer);
    tipTimer = null;
    if (tip) tip.hidden = true;
  }
  function showTip(anchor) {
    if (!anchor.isConnected) return;
    if (!tip) tip = EditorTip.create('pp-link-tip');
    tip.textContent = '';
    const href = anchor.getAttribute('href') || '';
    const anchorId = Anchors.idOfHref(href);
    if (anchorId) {
      // Un lien vers un titre ou un signet du document : son nom, ou « introuvable » quand il n'existe plus (il n'y a alors rien où aller).
      const label = Anchors.labelOf(EditorCore.getEditor(), anchorId);
      tip.append(el('span', 'pp-link-tip-url', I18n.t(label ? 'hyperlink.tip.internal' : SlidesEntry.presentationShown() ? 'hyperlink.tip.missingSlide' : 'hyperlink.tip.missing', { name: label })));
      if (label) tip.append(el('span', 'pp-link-tip-hint', I18n.t('hyperlink.openHint.internal', { key: modKey() })));
    } else {
      tip.append(el('span', 'pp-link-tip-url', href), el('span', 'pp-link-tip-hint', I18n.t('hyperlink.openHint', { key: modKey() })));
    }
    EditorTip.place(tip, anchor);
  }

  function wireEditor(ed) {
    const dom = ed.view.dom;
    const linkAt = event => (event.target && event.target.closest ? event.target.closest('a[href]') : null);
    dom.addEventListener('click', event => {
      const anchor = linkAt(event);
      if (!anchor || !(event.ctrlKey || event.metaKey) || !dom.contains(anchor)) return;
      event.preventDefault();
      event.stopPropagation();
      hideTip();
      const anchorId = Anchors.idOfHref(anchor.getAttribute('href'));
      if (anchorId) Anchors.goTo(ed, anchorId); else openExternal(anchor.getAttribute('href'));
    }, true);
    dom.addEventListener('mouseover', event => {
      const anchor = linkAt(event);
      if (!anchor || !dom.contains(anchor)) return;
      clearTimeout(tipTimer);
      tipTimer = setTimeout(() => showTip(anchor), 350);
    });
    dom.addEventListener('mouseout', event => {
      const anchor = linkAt(event);
      if (anchor && !(event.relatedTarget && anchor.contains(event.relatedTarget))) hideTip();
    });
    // Une frappe, un clic ou un défilement ferment l'info-bulle : elle ne doit jamais rester collée à un texte qui a bougé.
    document.addEventListener('mousedown', hideTip, true);
    document.addEventListener('keydown', hideTip, true);
    document.addEventListener('scroll', hideTip, true);
  }

  return { normalizeUrl, canLinkHere, open, openForObject, claimInto, createExtension, wireEditor, shortcutLabel, modKey };
})();
