// La puce « Valeur d'une app » : une valeur que L'APP QUI DEMANDE le document envoie avec sa demande, sans qu'elle vienne d'une colonne de Grist (demande du porteur du 04/12, à propos de la période de Calendrier+ :
// « permettre aux app de t'envoyer des valeurs indépendamment des colonnes, pas que sur la période »). C'est une puce intelligente (js/editor-nodes.js:createSmartChipNode, genre `appValue`) qui porte DEUX réglages :
//  - son NOM (`data-chip-app`) : celui que l'app envoie (« periode », « lieu »...) ; la casse et les espaces autour ne comptent pas ;
//  - son TEXTE SANS L'APP (`data-chip-fallback`) : ce qu'elle écrit quand personne ne lui donne cette valeur - le modèle ouvert à l'écran, ouvert dans la Lecture, exporté à la main, ou une app qui n'envoie pas ce nom.
// Elle se pose par le menu « # » (onglet « Puces » > « Valeur d'une app ») : elle arrive sélectionnée avec sa barre, où l'on tape le nom et le texte de repli. Dans l'éditeur elle montre son nom (jamais la valeur : comme
// toute puce, elle ne se résout qu'à la Lecture et à l'export, js/reader-mode.js:smartChipValue) ; la Lecture et tous les exports l'écrivent comme du texte, sans erreur ni couleur d'erreur - un texte de repli vide donne
// une puce qui n'écrit rien.
//
// Les valeurs viennent de l'appel `fabriquer` de GFS (js/gfs-fabricate.js, consigne GFS 123) : `valeurs` (un objet { nom: valeur }) et `periode` ({ du, au, libelle }), que cette page range sous les noms `periode`, `periode.libelle`,
// `periode.du` et `periode.au` ; ce que `valeurs` dit gagne sur ce que `periode` en tire. Elles ne valent que PENDANT le rendu demandé (`run`) : une seule fabrication à la fois tient le verrou des exports, personne d'autre ne
// rend rien pendant ce temps, et rien n'en reste ensuite - ni dans la page, ni dans le stockage, ni dans le document.
//
//   AppValues.KIND                         le genre de la puce (`appValue`)
//   AppValues.cleanName(value), cleanFallback(value)   le nom (100 caractères au plus) et le texte de repli (200) d'une puce, sur une ligne, sans espace autour : lus sur un modèle enregistré ou un HTML collé, jamais crus tels quels
//   AppValues.readSent(raw)                les valeurs qu'une app envoie, nettoyées : { nom: texte } - texte, nombre ou booléen d'au plus 2 000 caractères, 200 valeurs au plus ; le reste est laissé
//   AppValues.periodValues(period)         ce qu'une période de l'appel donne : { periode, 'periode.libelle', 'periode.du', 'periode.au' }
//   AppValues.fromCall(call)               toutes les valeurs d'un appel (`readCall` de js/gfs-fabricate.js) : celles de la période, puis celles que l'app a envoyées
//   AppValues.run(values, fn)              rend ce que `fn` rend, les valeurs données étant celles des puces le temps de son exécution (retirées ensuite, même en cas d'échec)
//   AppValues.textOf(name, fallback)       ce qu'une puce écrit : la valeur de ce nom si l'app l'a envoyée, sinon le texte de repli
//   AppValues.isActive()                   vrai tant qu'un rendu demandé par une app est en cours
//   AppValues.insertFromPanel(editor, range), AppValues.createKeysExtension(Extension)   la pose par le menu « # » (la puce sélectionnée, sa barre ouverte) et Entrée sur la puce, qui met le clavier dans la barre
const AppValues = (function () {
  const KIND = 'appValue';
  const NAME_MAX = 100;
  const FALLBACK_MAX = 200;
  const VALUE_MAX = 2000;
  const COUNT_MAX = 200;
  const INPUT_ROLE = 'app-name';

  // Les valeurs de la fabrication en cours, par nom comparé (keyOf) ; null le reste du temps.
  let current = null;

  // Une ligne, sans espace autour ni plus de `max` caractères : un retour à la ligne ou une tabulation n'a pas de sens dans un nom ni dans un texte de repli, que la barre écrit dans un champ d'une ligne, et une suite d'espaces
  // n'en fait qu'une (un nom tapé avec deux espaces retrouve le nom que l'app envoie avec une). L'espace insécable (U+00A0) et l'insécable fine (U+202F) de la typographie française, elles, sont gardées : « 12 000 € », « 10 h 30 ».
  const oneLine = (value, max) => (typeof value === 'string' ? value : '').replace(/[ \r\n\t\f\v\u2028\u2029]+/g, ' ').trim().slice(0, max).trim();
  const cleanName = value => oneLine(value, NAME_MAX);
  const cleanFallback = value => oneLine(value, FALLBACK_MAX);
  // Le nom tel qu'on le compare : la casse et les espaces autour ne comptent pas, ni la forme sous laquelle un accent est écrit.
  const keyOf = name => cleanName(name).normalize('NFC').toLowerCase();

  // Le texte d'une valeur envoyée : un texte (sur une ligne : un retour à la ligne devient une espace, comme dans une page web), un nombre ou un booléen ; une date, une liste, un objet ou rien (null, undefined) n'en est pas un, ni un texte de plus
  // de VALUE_MAX caractères (il n'est pas coupé : il serait faux). Rend null pour ce qui est laissé.
  function textOfSent(value) {
    if (typeof value === 'string') return value.length <= VALUE_MAX ? oneLine(value, VALUE_MAX) : null;
    if (typeof value === 'number') return Number.isFinite(value) ? String(value) : null;
    if (typeof value === 'boolean') return String(value);
    return null;
  }

  // Les valeurs qu'une app envoie (`valeurs` de l'appel), nettoyées : jamais une exception, une valeur qui n'est pas utilisable est laissée (la puce écrira son texte de repli). Deux noms qui se comparent pareil : le dernier gagne.
  function readSent(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    const named = new Map();    // le nom comparé -> le nom tel qu'il est gardé
    Object.keys(raw).forEach((name) => {
      const clean = cleanName(name);
      const text = textOfSent(raw[name]);
      if (!clean || text === null) return;
      const key = keyOf(clean);
      if (!named.has(key) && named.size >= COUNT_MAX) return;
      if (named.has(key)) delete out[named.get(key)];
      named.set(key, clean);
      out[clean] = text;
    });
    return out;
  }

  // Ce qu'une période de l'appel donne aux puces : son libellé (sous `periode` et sous `periode.libelle`), son début et sa fin (`periode.du`, `periode.au`) quand elle les dit. Sans libellé, rien : une période sans mot n'a rien à écrire.
  function periodValues(period) {
    const out = {};
    if (!period || typeof period !== 'object') return out;
    const textOfPeriod = value => (typeof value === 'string' ? oneLine(value, VALUE_MAX) : '');
    const label = textOfPeriod(period.libelle);
    if (!label) return out;
    out.periode = label;
    out['periode.libelle'] = label;
    if (textOfPeriod(period.du)) out['periode.du'] = textOfPeriod(period.du);
    if (textOfPeriod(period.au)) out['periode.au'] = textOfPeriod(period.au);
    return out;
  }

  const fromCall = call => Object.assign({}, periodValues(call && call.periode), readSent(call && call.valeurs));

  // Exécute `fn` avec ces valeurs pour les puces ; elles sont retirées à la fin, que `fn` réussisse ou non (celles d'avant sont remises : un appel dans un autre).
  async function run(values, fn) {
    const before = current;
    const next = new Map();
    Object.keys(values || {}).forEach((name) => {
      const key = keyOf(name);
      const text = textOfSent(values[name]);
      if (key && text !== null) next.set(key, text);
    });
    current = next;
    try { return await fn(); } finally { current = before; }
  }

  function textOf(name, fallback) {
    const key = keyOf(name);
    if (current && key && current.has(key)) return current.get(key);
    return cleanFallback(fallback);
  }

  const isActive = () => current !== null;

  // Posé par le menu « # » à la place de « #requête » : la puce sans nom, sélectionnée pour que sa barre s'ouvre (le nom et le texte de repli s'y tapent). Un clic sur une ligne de la liste referme les barres flottantes à la fin
  // de son « mousedown » (js/editor-core.js : un clic hors de l'éditeur et de toute barre) : la barre que cette sélection vient d'ouvrir se refermerait aussitôt. La sélection est donc reposée juste après, quand le clic est fini
  // (même précédent : js/emoji-chip.js:insertFromPanel).
  function insertFromPanel(editor, range) {
    const done = editor.chain().focus().insertContentAt(range, { type: 'smartChip', attrs: { kind: KIND, appName: '', appFallback: '' } }).setNodeSelection(range.from).run();
    if (!done) return false;
    const from = range.from;
    setTimeout(() => {
      if (editor.isDestroyed) return;
      const node = editor.state.doc.nodeAt(from);
      if (node && node.type.name === 'smartChip' && node.attrs.kind === KIND) editor.commands.setNodeSelection(from);
    }, 0);
    return true;
  }

  // Entrée sur la puce sélectionnée met le clavier dans le champ du nom de sa barre (sans elle, TipTap couperait le paragraphe devant la puce). Dans une extension à part, de priorité haute, pour passer avant les touches de
  // base (même précédent : js/emoji-chip.js:createKeysExtension). Faux - la touche suit son chemin - quand aucune barre n'est ouverte.
  function createKeysExtension(Extension) {
    return Extension.create({
      name: 'appValueKeys',
      priority: 1000,
      addKeyboardShortcuts() {
        return {
          Enter: ({ editor }) => {
            const picked = editor.state.selection.node;
            if (!picked || picked.type.name !== 'smartChip' || picked.attrs.kind !== KIND || !editor.isEditable) return false;
            const input = document.querySelector('.v2-timechip-toolbar.visible input[data-role="' + INPUT_ROLE + '"]');
            if (!input) return false;
            input.focus();
            input.select();
            return true;
          },
        };
      },
    });
  }

  return { KIND, INPUT_ROLE, NAME_MAX, FALLBACK_MAX, cleanName, cleanFallback, readSent, periodValues, fromCall, run, textOf, isActive, insertFromPanel, createKeysExtension };
})();
