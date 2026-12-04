// Taguer une personne dans un commentaire (consigne 113 de GFS, point 2 ; contrats 11.18, points 5 à 7, et 5.4, point 16). Dans la zone d'un commentaire, taper « @ » EN DÉBUT DE MOT demande à GFS de faire choisir une personne de
// l'annuaire du document (GfsLink.choosePerson, kit 0.32.0 : une fenêtre de GFS par-dessus l'app) et écrit dans le TEXTE du commentaire `@[Nom](adresse)` : c'est ce texte que GFS lit tel quel - sans jamais le rendre - pour
// prévenir la personne dans sa cloche, et que la table des commentaires garde. L'app le MONTRE en pastille avec le nom (`render` : la fenêtre d'un fil, celle d'un PDF) ou en « @Nom » (`plain` : l'extrait du volet des
// commentaires). Elle ne lit jamais l'annuaire et n'en garde aucune liste : GFS donne la personne choisie, l'app en écrit le tag.
//  - La personne annule (ou GFS n'a aucun annuaire à lui lire) : rien ne change, le « @ » tapé reste du texte. GFS qui ne répond pas, ou qui refuse (`GFS_REFUSE`, `GFS_INCONNU`) : le « @ » reste du texte AUSSI, et une phrase sous la zone le dit
//    (consigne GFS 124, « jamais d'impasse » : seule la console le savait).
//  - Une personne sans adresse utilisable (vide, ou avec un espace ou une parenthèse, que le format ne peut pas porter) n'est pas taguée : l'app le dit sous la zone de saisie, n'écrit rien, et le bouton « Choisir une autre personne » refait le choix
//    pour le même « @ » (un second `GfsLink.choosePerson`, consigne GFS 124).
//  - Le nom (80 signes au plus) n'a ni `]` ni retour à la ligne ; l'adresse e-mail le remplace quand l'annuaire n'a pas de nom. Un `[` ou un `]` du nom devient une parenthèse : le tag se relit toujours en entier.
//  - Hors de GFS (l'app seule) « @ » reste du texte : rien n'est appelé, rien n'est grisé. Un commentaire supprimé retire ses tags avec lui : GFS lit l'état de la table, jamais un historique.
//   PersonTag.format(person) -> { text, name, email } | null    le tag d'une personne de l'annuaire ({ nom, email }) ; null quand elle n'a pas d'adresse utilisable
//   PersonTag.parse(text)    -> [{ text } | { name, email }]    le texte découpé : des morceaux de texte et des tags
//   PersonTag.render(text)   -> DocumentFragment                 les morceaux de texte, et chaque tag en pastille (`.pp-person-tag` : le nom, l'adresse en info-bulle ; le « @ » est dessiné par la feuille de style)
//   PersonTag.plain(text)    -> string                           le texte avec « @Nom » à la place de chaque tag
//   PersonTag.startsWord(value, index) -> bool                   vrai quand le signe à `index` commence un mot (début du texte, ou après une espace ou un retour à la ligne)
//   PersonTag.wire(area)                                         « @ » en début de mot, dans cette zone de texte, fait choisir une personne
const PersonTag = (function () {
  const NAME_MAX = 80;   // contrats 11.18, point 6 : le nom d'un tag, 80 signes au plus
  // Le tag tel que GFS le lit : `@[Nom](adresse)`, `Nom` sans `]` ni retour à la ligne, `adresse` sans espace ni parenthèse.
  const TAG_SOURCE = '@\\[([^\\]\\r\\n]{1,' + NAME_MAX + '})\\]\\(([^\\s()]+)\\)';

  // Le nom tel qu'on l'écrit : une seule ligne, sans crochet (le `]` fermerait le nom, le `[` ne s'y lirait pas mieux), des espaces simples, 80 signes au plus - jamais un caractère coupé en deux.
  function cleanName(value) {
    const flat = (typeof value === 'string' ? value : '').replace(/[\r\n\u2028\u2029]+/g, ' ').replace(/\[/g, '(').replace(/\]/g, ')').replace(/\s+/g, ' ').trim();
    const signs = Array.from(flat);
    while (signs.join('').length > NAME_MAX) signs.pop();
    return signs.join('').trim();
  }

  // L'adresse telle qu'on l'écrit : un texte rogné de la forme `x@y`, sans espace ni parenthèse (ce que le format du tag peut porter, et la seule chose que GFS retrouve dans la cloche d'une personne) ; sinon rien : la personne n'est pas taguée.
  function cleanEmail(value) {
    const email = typeof value === 'string' ? value.trim() : '';
    return /^[^\s()@]+@[^\s()@]+$/.test(email) ? email : '';
  }

  function format(person) {
    if (!person || typeof person !== 'object') return null;
    const email = cleanEmail(person.email);
    if (!email) return null;
    const name = cleanName(person.nom) || cleanName(email);
    if (!name) return null;
    const text = '@[' + name + '](' + email + ')';
    // Le tag doit se relire tel qu'il a été écrit : sinon rien n'est écrit.
    const read = parse(text);
    return read.length === 1 && read[0].name === name && read[0].email === email ? { text, name, email } : null;
  }

  function parse(text) {
    const source = String(text == null ? '' : text);
    const pieces = [];
    const pattern = new RegExp(TAG_SOURCE, 'g');
    let last = 0;
    let found;
    while ((found = pattern.exec(source)) !== null) {
      if (found.index > last) pieces.push({ text: source.slice(last, found.index) });
      pieces.push({ name: found[1], email: found[2] });
      last = found.index + found[0].length;
    }
    if (last < source.length) pieces.push({ text: source.slice(last) });
    return pieces;
  }

  function render(text) {
    const fragment = document.createDocumentFragment();
    parse(text).forEach((piece) => {
      if (typeof piece.text === 'string') { fragment.appendChild(document.createTextNode(piece.text)); return; }
      const pill = document.createElement('span');
      pill.className = 'pp-person-tag';
      pill.textContent = piece.name;
      pill.title = piece.email;
      pill.setAttribute('data-person-email', piece.email);
      fragment.appendChild(pill);
    });
    return fragment;
  }

  function plain(text) {
    return parse(text).map(piece => (typeof piece.text === 'string' ? piece.text : '@' + piece.name)).join('');
  }

  function startsWord(value, index) {
    return index === 0 || /\s/.test(String(value).charAt(index - 1));
  }

  // --- La zone de saisie ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------

  let choosing = false;   // un seul choix à la fois : GFS refuse le second pendant que le premier est ouvert

  const canTag = () => typeof GfsLink !== 'undefined' && GfsLink.hosted === true && typeof GfsLink.choosePerson === 'function';

  // La phrase sous la zone de saisie (« n'est pas taguée », « n'a pas abouti ») : elle disparaît à la prochaine frappe, ou avec la fenêtre du fil quand elle est redessinée. `again` : le geste du bouton « Choisir une autre personne »
  // (consigne GFS 124, « jamais d'impasse »), qui refait le choix pour le même « @ » ; sans lui, la phrase seule.
  function say(area, text, again) {
    const parent = area.parentNode;
    if (!parent) return;
    let note = parent.querySelector('.pp-person-tag-note');
    if (!note) {
      note = document.createElement('div');
      note.className = 'pp-person-tag-note';
      note.setAttribute('role', 'status');
      area.insertAdjacentElement('afterend', note);
    }
    note.textContent = '';
    const sentence = document.createElement('span');
    sentence.className = 'pp-person-tag-note-text';
    sentence.textContent = text;
    note.appendChild(sentence);
    if (typeof again === 'function') {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'pp-person-tag-again';
      button.textContent = I18n.t('comments.tagAnother');
      button.addEventListener('click', () => { again(); });
      note.appendChild(document.createTextNode(' '));
      note.appendChild(button);
    }
  }

  function hideNote(area) {
    const note = area.parentNode ? area.parentNode.querySelector('.pp-person-tag-note') : null;
    if (note) note.remove();
  }

  // Remplace le « @ » tapé à `at` par le tag (suivi d'une espace, sauf si une espace suit déjà) : par la commande d'insertion du navigateur quand elle existe, pour que Ctrl + Z défasse le tag d'un coup,
  // sinon par `setRangeText` et un événement `input` (les écouteurs de la zone sont prévenus dans les deux cas).
  function insert(area, at, tag) {
    const next = area.value.charAt(at + 1);
    const piece = tag + (next !== '' && /\s/.test(next) ? '' : ' ');
    area.focus();
    area.setSelectionRange(at, at + 1);
    let done = false;
    try { done = document.execCommand('insertText', false, piece); } catch (e) { done = false; }
    if (done && area.value.slice(at, at + piece.length) === piece) return;
    area.setSelectionRange(at, at + 1);
    area.setRangeText(piece, at, at + 1, 'end');
    area.dispatchEvent(new Event('input', { bubbles: true }));
  }

  async function tagAt(area, at) {
    if (choosing || !canTag()) return;
    choosing = true;
    let person = null;
    let failed = false;
    try {
      person = await GfsLink.choosePerson({ titre: I18n.t('comments.tagTitle') });
    } catch (e) {
      // GFS refuse (son manifeste ne déclare pas encore le choix d'une personne), ne répond pas, ou n'a rien à lire : le « @ » reste du texte, et la phrase sous la zone le dit (consigne GFS 124).
      console.warn('[PersonTag] le choix d\'une personne n\'a pas abouti', e);
      failed = true;
    } finally {
      choosing = false;
    }
    // La fenêtre du fil a pu se fermer, ou le texte changer, pendant que GFS posait sa fenêtre : rien n'est écrit à la place d'un « @ » qui n'y est plus.
    if (!area.isConnected || area.value.charAt(at) !== '@') return;
    if (failed) { say(area, I18n.t('comments.tagFailed')); return; }
    if (!person) return;
    const tag = format(person);
    if (!tag) { say(area, I18n.t('comments.tagNoAddress', { name: cleanName(person.nom) || cleanName(person.email) || '?' }), () => tagAt(area, at)); return; }
    insert(area, at, tag.text);
  }

  function wire(area) {
    if (!area || typeof area.addEventListener !== 'function') return;
    area.addEventListener('input', (event) => {
      hideNote(area);
      if (event.isComposing || event.inputType !== 'insertText' || event.data !== '@') return;
      const at = area.selectionStart - 1;
      if (at < 0 || area.value.charAt(at) !== '@' || !startsWord(area.value, at)) return;
      tagAt(area, at);
    });
  }

  return { format, parse, render, plain, startsWord, wire };
})();
