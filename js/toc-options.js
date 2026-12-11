// Les réglages d'un sommaire : les niveaux de titres qu'il liste (du premier au dernier, de 1 à 6) et le numéro de page de chaque titre, affiché ou non. Ils se posent dans la barre qui
// surmonte le sommaire dans l'éditeur (js/floating-toolbars.js:createTocToolbar), vivent sur le nœud « toc » (js/editor-nodes.js) et s'écrivent dans le HTML du modèle en `data-toc-from`,
// `data-toc-to` et `data-toc-pages="false"` - chacun seulement quand il n'est pas celui d'avant : un sommaire sans réglage s'écrit comme il s'écrivait. Ce module ne connaît que ces règles ;
// chaque sortie (la Lecture, le PDF, le Word, le HTML, le Markdown) les applique à sa façon, avec `covers`.
//
// Un sommaire venu d'un fichier Word garde en plus sa mise en forme (`word` : `data-toc-look="word"`) : pas de titre « Sommaire » (Word n'en écrit pas dans le champ), des lignes en texte courant (ni gras, ni
// corps de titre) avec, par niveau, le retrait, l'espace avant et après, le corps et l'interligne des styles « TM 1 » à « TM 6 » du fichier (`levels` : `data-toc-levels`, un niveau par `;`, six valeurs par `/` :
// retrait, avant, après, corps, interligne, gras, police), et des points de conduite entre le titre et le numéro de page (`leader` : `dots` ou `none`). Un sommaire de l'éditeur n'a rien de tout cela.
const TocOptions = (function () {
  const MIN_LEVEL = 1;
  const MAX_LEVEL = 6;
  // Tous les niveaux, avec les numéros de page : ce que tout sommaire listait avant les réglages.
  const DEFAULTS = Object.freeze({ from: MIN_LEVEL, to: MAX_LEVEL, pages: true });
  const ATTR_FROM = 'data-toc-from';
  const ATTR_TO = 'data-toc-to';
  const ATTR_PAGES = 'data-toc-pages';
  const ATTR_LOOK = 'data-toc-look';
  const ATTR_LEADER = 'data-toc-leader';
  const ATTR_LEVELS = 'data-toc-levels';
  const LOOK_WORD = 'word';
  // Ce que Word donne à une ligne de sommaire quand le fichier ne dit rien d'un niveau : un cran de retrait de 11 pt par niveau, 5 pt après, le corps du texte.
  const WORD_LEVEL = Object.freeze({ indent: 0, before: 0, after: 5, size: 0, line: 0, bold: false, font: '' });
  const WORD_INDENT_STEP_PT = 11;

  const levelOf = (value, fallback) => {
    const level = parseInt(value, 10);
    return level >= MIN_LEVEL && level <= MAX_LEVEL ? level : fallback;
  };

  // Les réglages tels qu'on les lit, de n'importe quelle forme (le nœud, une page ancienne, un collage) : deux niveaux entiers de 1 à 6 rangés du premier au dernier, un booléen. Ce qui manque
  // ou n'a pas de sens prend la valeur d'avant les réglages.
  const num = (value, fallback) => { const n = Number(value); return Number.isFinite(n) && n >= 0 && n < 1000 ? Math.round(n * 100) / 100 : fallback; };
  // Les sept réglages d'un niveau (retrait, avant, après, corps en points ; interligne en multiple de la ligne simple, 0 = celui du texte ; gras ; police, vide = celle du texte), chacun repris du fichier ou celui de Word.
  function levelOfRaw(raw) {
    const source = raw || {};
    return { indent: num(source.indent, WORD_LEVEL.indent), before: num(source.before, WORD_LEVEL.before), after: num(source.after, WORD_LEVEL.after), size: num(source.size, WORD_LEVEL.size), line: num(source.line, WORD_LEVEL.line), bold: source.bold === true || source.bold === 1 || source.bold === '1', font: typeof source.font === 'string' ? source.font.replace(/[/;"<>&]/g, '').trim().slice(0, 60) : '' };
  }
  function normalize(raw) {
    const source = raw || {};
    const first = levelOf(source.from, MIN_LEVEL);
    const last = levelOf(source.to, MAX_LEVEL);
    const out = { from: Math.min(first, last), to: Math.max(first, last), pages: !(source.pages === false || source.pages === 'false') };
    if (source.word === true || source.word === LOOK_WORD) {
      out.word = true;
      out.leader = source.leader === 'none' ? 'none' : 'dots';
      out.levels = (Array.isArray(source.levels) ? source.levels : []).slice(0, MAX_LEVEL).map(levelOfRaw);
    }
    return out;
  }

  const isDefault = options => {
    const o = normalize(options);
    return o.from === DEFAULTS.from && o.to === DEFAULTS.to && o.pages === DEFAULTS.pages && !o.word;
  };

  // La mise en forme du niveau `level` (de 1 à 6) d'un sommaire « comme Word » : celle du fichier, ou à défaut celle que Word donne (retrait par cran de 11 pt). Rend null pour un sommaire de l'éditeur.
  function wordLevel(options, level) {
    const o = normalize(options);
    if (!o.word) return null;
    const given = o.levels[level - 1];
    return given || Object.assign({}, WORD_LEVEL, { indent: Math.max(0, level - 1) * WORD_INDENT_STEP_PT });
  }
  const levelsText = levels => levels.map(l => [l.indent, l.before, l.after, l.size, l.line, l.bold ? 1 : 0, l.font || ''].join('/')).join(';');
  function levelsOfText(text) {
    if (!text) return [];
    return String(text).split(';').slice(0, MAX_LEVEL).map(part => { const v = part.split('/'); return { indent: v[0], before: v[1], after: v[2], size: v[3], line: v[4], bold: v[5] === '1', font: v[6] || '' }; });
  }

  // Ce que le nœud garde : rien (null) tant que les réglages sont ceux d'avant, sinon l'objet rangé. Un retour aux valeurs d'avant efface donc les attributs du HTML.
  const stored = options => (isDefault(options) ? null : normalize(options));

  // Les attributs `data-toc-*` d'un sommaire, un seul par réglage qui n'est pas celui d'avant.
  function domAttrs(options) {
    const o = normalize(options);
    const attrs = {};
    if (o.from !== DEFAULTS.from) attrs[ATTR_FROM] = String(o.from);
    if (o.to !== DEFAULTS.to) attrs[ATTR_TO] = String(o.to);
    if (!o.pages) attrs[ATTR_PAGES] = 'false';
    if (o.word) {
      attrs[ATTR_LOOK] = LOOK_WORD;
      if (o.leader === 'none') attrs[ATTR_LEADER] = 'none';
      if (o.levels.length) attrs[ATTR_LEVELS] = levelsText(o.levels);
    }
    return attrs;
  }

  // Les réglages écrits sur le repère `div.toc-marker` d'un HTML (l'éditeur, une page résolue, un collage).
  function ofElement(el) {
    if (!el || !el.getAttribute) return normalize(null);
    return normalize({
      from: el.getAttribute(ATTR_FROM), to: el.getAttribute(ATTR_TO), pages: el.getAttribute(ATTR_PAGES),
      word: el.getAttribute(ATTR_LOOK) === LOOK_WORD, leader: el.getAttribute(ATTR_LEADER), levels: levelsOfText(el.getAttribute(ATTR_LEVELS)),
    });
  }

  // Les réglages d'après un changement : `patch` ({ from, to, pages }, chaque clé facultative) posé sur `current`. Le niveau qu'on vient de choisir l'emporte sur l'autre bout : monter le
  // premier niveau au-dessus du dernier emmène le dernier avec lui, descendre le dernier sous le premier emmène le premier.
  function change(current, patch) {
    const next = normalize(current);
    const wanted = patch || {};
    const first = levelOf(wanted.from, null);
    const last = levelOf(wanted.to, null);
    if (first !== null) { next.from = first; if (next.to < first) next.to = first; }
    if (last !== null) { next.to = last; if (next.from > last) next.from = last; }
    if (typeof wanted.pages === 'boolean') next.pages = wanted.pages;
    return next;
  }

  // Un titre de ce niveau est-il listé ?
  const covers = (options, level) => {
    const o = normalize(options);
    return level >= o.from && level <= o.to;
  };

  return { MIN_LEVEL, MAX_LEVEL, DEFAULTS, ATTR_FROM, ATTR_TO, ATTR_PAGES, ATTR_LOOK, ATTR_LEADER, ATTR_LEVELS, normalize, change, isDefault, stored, domAttrs, ofElement, covers, wordLevel };
})();
