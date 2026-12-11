// Les marges internes des cases d'un tableau (retour d'un utilisateur du 26/11 : « un espacement assez grand au niveau des bordures, ce qui génère des tableaux trop grands quand on a pas mal de données »).
// Trois niveaux, un réglage PAR TABLEAU (menu « Bordures » de la barre du tableau, GridEditor.setCellPadding) et un niveau DE DÉPART pour les tableaux que la personne insère ensuite (Réglages > Thème > Tableaux,
// PersonStore `pp_table_padding`) :
//   - « Normal » : le rendu d'avant, 4 px en haut et en bas, 6 px sur les côtés. C'est l'absence de marque : un tableau que personne n'a réglé garde le même HTML et le même rendu partout.
//   - « Compact » : 1 px et 3 px ; « Large » : 8 px et 12 px.
// Le réglage est la marque `data-cell-padding="compact|large"` du `<table>` (attribut `cellPadding` du nœud, js/grid-editor.js:withTableAttributes), comme le quadrillage : css/editor-v2.css la lit pour l'éditeur, la
// Lecture et les zones d'en-tête et de pied ; le PDF et le PowerPoint relisent la marge sur la première case mesurée, ils la suivent donc sans rien savoir d'elle ; l'HTML, l'e-mail, l'ODT et le Word la lisent ici.
// Les chiffres de chaque niveau sont écrits ICI, une fois, pour que chaque sortie ait les mêmes (la CSS de css/editor-v2.css, dont les variables `--pp-cell-pad-*` les redisent, les suit à la main : l'essai `table_padding_compact_and_large_change_the_cells_and_the_row_and_normal_gives_it_back` les compare).
const CellPadding = (function () {
  const STORAGE = 'pp_table_padding';
  const ATTR = 'data-cell-padding';
  const COMPACT = 'compact';
  const NORMAL = 'normal';
  const LARGE = 'large';
  // « Sans marge » : 0 partout. Un niveau que la personne ne choisit pas (hors de LEVELS : ni bouton ni réglage de départ) mais que l'import Word pose sur les tableaux qu'il fait d'un paragraphe à tabulations
  // (un en-tête « gauche \t droite » : le texte doit tomber à la marge, comme dans Word, qui n'a pas de case).
  const FLUSH = 'flush';
  // « Marges de Word » : 0 en haut et en bas, 0,19 cm (7,2 px) sur les côtés, celles que Word donne aux cases d'un tableau qui n'en dit rien (108 twips). Posé par l'import Word, pour que chaque ligne ait la hauteur de Word ;
  // lui non plus ne se choisit pas.
  const WORD = 'word';
  const LEVELS = [COMPACT, NORMAL, LARGE];

  // Les marges de chaque niveau, en px d'écran : `y` en haut et en bas, `x` à gauche et à droite. « Normal » est celui de css/editor-v2.css avant ce réglage : ne jamais le changer ici sans changer la CSS.
  const PX = {
    [COMPACT]: { y: 1, x: 3 },
    [NORMAL]: { y: 4, x: 6 },
    [LARGE]: { y: 8, x: 12 },
    [FLUSH]: { y: 0, x: 0 },
    [WORD]: { y: 0, x: 7.2 },
  };
  const PT_PER_PX = 0.75;
  const TWIP_PER_PT = 20;
  const CM_PER_PT = 2.54 / 72;

  // Le niveau qu'une valeur dit, ou null pour « Normal » (et pour tout ce qu'on ne connaît pas : une marque abîmée ne casse rien).
  function normalize(value) {
    const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return text === COMPACT || text === LARGE || text === FLUSH || text === WORD ? text : null;
  }
  // Le niveau d'un tableau (un élément `<table>` ou son attribut), toujours l'un des trois.
  function levelOf(tableOrValue) {
    const value = tableOrValue && typeof tableOrValue === 'object' && tableOrValue.getAttribute ? tableOrValue.getAttribute(ATTR) : tableOrValue;
    return normalize(value) || NORMAL;
  }
  // Les marges EXACTES d'un tableau venu de Word (`w:tblCellMar` : 170 twips = 11,33 px n'est aucun des niveaux) : les attributs `data-pad-x` et `data-pad-y` (px) du `<table>` « marges de Word », posés par l'import ;
  // null quand le tableau n'en a pas (il prend alors les chiffres de son niveau). Hors de 0 à 60 px, une marque abîmée n'est pas suivie.
  const PAD_MAX_PX = 60;
  function exactOf(table) {
    if (!table || typeof table !== 'object' || !table.getAttribute || levelOf(table) !== WORD) return null;
    const x = parseFloat(table.getAttribute('data-pad-x'));
    const y = parseFloat(table.getAttribute('data-pad-y'));
    return x >= 0 && y >= 0 && x <= PAD_MAX_PX && y <= PAD_MAX_PX ? { x, y } : null;
  }
  // Le niveau d'un tableau, suivi de ses marges exactes quand il en a (« word:11.33,11.33 ») : la clé qu'une sortie garde (le style de case de l'ODT) pour que deux tableaux aux mêmes marges aient le même style.
  function keyOf(table) {
    const level = levelOf(table);
    const exact = exactOf(table);
    return exact ? level + ':' + exact.x + ',' + exact.y : level;
  }
  // Les marges d'un tableau en px : celles de ses attributs exacts, ou celles d'un niveau ; `value` est un `<table>`, un niveau, ou une clé de `keyOf`.
  function pxOf(value) {
    if (typeof value === 'string') {
      const match = /^word:([\d.]+),([\d.]+)$/.exec(value);
      if (match && Number(match[1]) <= PAD_MAX_PX && Number(match[2]) <= PAD_MAX_PX) return { x: Number(match[1]), y: Number(match[2]) };
    }
    return exactOf(value) || PX[levelOf(value)];
  }
  // Les attributs HTML du nœud : rien pour « Normal ».
  const markAttrs = value => (normalize(value) ? { [ATTR]: normalize(value) } : {});

  // La marge d'une case de tableau dans le Word : les chiffres du niveau, « Normal » compris (4 px en haut et en bas, 6 px sur les côtés, comme l'éditeur, le PDF et l'ODT). Avant la campagne « Fiabiliser les
  // exports » du 27/11, « Normal » n'écrivait rien et gardait les marges de Word (rien en haut ni en bas, 7,2 px sur les côtés) : chaque ligne était 8 px plus basse que dans l'éditeur et le PDF, et une feuille
  // d'émargement de 14 lignes tenait 9 lignes sur sa première page en Word, 7 dans le PDF (carte du 27/11 : « comme l'éditeur et le PDF »).
  function wordMargins(level) {
    const twip = px => Math.round(px * PT_PER_PX * TWIP_PER_PT);
    const { y, x } = pxOf(level);
    return { top: twip(y), bottom: twip(y), left: twip(x), right: twip(x) };
  }
  // La somme des marges gauche et droite d'une case de ce niveau, en twips : ce que la largeur d'une colonne garde pour son texte.
  function wordSideTwip(level) {
    const margins = wordMargins(level);
    return margins.left + margins.right;
  }

  // Les marges d'une case de l'OpenDocument texte, en centimètres (« 0.106cm ») : celles d'avant pour « Normal ».
  function odtMargins(level) {
    const { y, x } = pxOf(level);
    const cm = px => (Math.round(px * PT_PER_PX * CM_PER_PT * 1000) / 1000) + 'cm';
    return { top: cm(y), bottom: cm(y), left: cm(x), right: cm(x) };
  }
  // La marge d'une case de l'HTML et de l'e-mail : la valeur de `padding` en ligne.
  function cssPadding(level) {
    const { y, x } = pxOf(level);
    return y + 'px ' + x + 'px';
  }

  // Le niveau de départ des tableaux que la personne insère : sa préférence (propre à ce navigateur, ou à l'espace de GFS), « Normal » sans choix.
  const startLevel = () => levelOf(PersonStore.get(STORAGE));
  // Garde le choix (vrai quand le navigateur ou l'espace de GFS l'a retenu) ; une valeur qui n'est pas l'un des trois niveaux n'écrit rien.
  const setStartLevel = level => LEVELS.indexOf(level) !== -1 && PersonStore.set(STORAGE, level);
  // Le libellé de chaque niveau et son info-bulle (clés écrites en entier : l'outil qui cherche les textes sans usage ne lit pas une clé qu'on assemble).
  const LEVEL_KEYS = { [COMPACT]: 'table.paddingCompact', [NORMAL]: 'table.paddingNormal', [LARGE]: 'table.paddingLarge' };
  const LEVEL_TIP_KEYS = { [COMPACT]: 'table.paddingCompactTip', [NORMAL]: 'table.paddingNormalTip', [LARGE]: 'table.paddingLargeTip' };
  // Le réglage de départ tel que SettingsHistory le défait et le rétablit (le coin d'état dit ce qui vient de changer).
  const START_SETTING = {
    read: startLevel,
    write: setStartLevel,
    say: value => I18n.t('status.settingSet', { setting: I18n.t('settings.tablePadding.title'), value: I18n.t(LEVEL_KEYS[levelOf(value)]) }),
  };
  // Les attributs d'un tableau neuf d'après le niveau de départ : rien pour « Normal ».
  const startAttrs = () => ({ cellPadding: normalize(startLevel()) });

  // Le niveau de départ d'une GRILLE neuve (« Nouvelle grille », js/grid-editor.js:buildDefaultTable). Une grille se lit comme un tableur (Sheets, Grist : ~22 px la ligne, 28,9 px avec « Normal », retour d'un utilisateur du 01/12) :
  // tant que la personne n'a rien choisi dans Réglages > Thème > Tableaux (rien d'enregistré sous `pp_table_padding`), elle part en « Compact » ; un choix enregistré, « Normal » compris, est suivi tel quel. Une valeur abîmée
  // n'est pas un choix. Les grilles déjà posées gardent leurs marges et leurs hauteurs (une marque `rowHeight` sur chaque ligne, pas de marque de marge = « Normal »).
  const gridStartLevel = () => {
    const chosen = PersonStore.get(STORAGE);
    return LEVELS.indexOf(chosen) !== -1 ? chosen : COMPACT;
  };

  return { STORAGE, ATTR, COMPACT, NORMAL, LARGE, FLUSH, WORD, LEVELS, LEVEL_KEYS, LEVEL_TIP_KEYS, PX, normalize, levelOf, pxOf, exactOf, keyOf, markAttrs, wordMargins, wordSideTwip, odtMargins, cssPadding, startLevel, setStartLevel, startAttrs, gridStartLevel, START_SETTING };
})();
