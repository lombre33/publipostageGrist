// Les icônes de l'explorateur de Grist Factory Suite, reprises telles quelles pour la fenêtre « Organiser mes documents » (js/template-organize-modal.js) : au trait, une icône = une fonction, jamais un
// emoji ni une police d'icônes. Le tracé est celui de `prototype/js/ui/icons.js` de GFS (la maquette du 12/10 de la charte), pour que la fenêtre de l'app seule et l'explorateur de GFS aient les mêmes
// dessins. Le dessin est dans la page une seule fois (une feuille de symboles posée à la première icône) ; chaque icône est un `<svg class="ic"><use href="#i-nom"></use></svg>` : pas de style en ligne.
// Les trois feuilles du macro-modèle portent chacune sa couleur par une variable (`--mc-1`, `--mc-2`, `--mc-3`, avec `currentColor` pour repli) : css/template-organize-modal.css les pose du bleu du document, du vert de la grille
// et de l'orange de la présentation (décision du 24/11), ou ne les pose pas sur une ligne grisée (trait d'une seule couleur). La couleur est écrite sur le tracé d'origine, dans la feuille : une règle de feuille de style y est comparée à
// l'élément d'origine et pas à sa copie sous `<use>`, alors qu'un attribut `style` suit la copie, et les variables passent par l'héritage jusqu'à elle (essayé : la règle de feuille de style ne peint pas).
const ExplorerIcons = (function () {
  const NS = 'http://www.w3.org/2000/svg';

  const ICONS = {
    doc: '<path d="M7 2h7l4 4v16H7z"/><path d="M14 2v4h4"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M3 6l9 7 9-7"/>',
    // Un macro-modèle : trois feuilles empilées, celles d'un document, d'une grille et d'une présentation.
    macro: '<rect style="stroke:var(--mc-1,currentColor)" x="2" y="10" width="12" height="12" rx="1.5"/><path style="stroke:var(--mc-2,currentColor)" d="M6 6.5h9.5A1.5 1.5 0 0 1 17 8v11"/><path style="stroke:var(--mc-3,currentColor)" d="M10 3h9a1.5 1.5 0 0 1 1.5 1.5V15"/>',
    grid: '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M3 9.3h18M3 14.6h18M9 4v16M15 4v16"/>',
    slides: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v4M8 20h8"/>',
    folder: '<path d="M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z"/>',
    'folder-plus': '<path d="M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z"/><path d="M12 10.5v6M9 13.5h6"/>',
    move: '<path d="M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z"/><path d="M9 14h6M13 11l3 3-3 3"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    pin: '<path d="M9 3h6l-1 6 3 3H7l3-3z"/><path d="M12 12v9"/>',
    'chev-right': '<path d="M9 6l6 6-6 6"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.8" cy="6" r="1"/><circle cx="3.8" cy="12" r="1"/><circle cx="3.8" cy="18" r="1"/>',
    tiles: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
    user: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.1"/>',
  };

  // Les types de modèle du widget (TemplateType) et le dessin que l'explorateur de GFS leur donne ; un type sans dessin à lui prend celui du document (jamais un trou).
  const KIND_ICON = { document: 'doc', grille: 'grid', email: 'mail', macro: 'macro', presentation: 'slides' };

  // La feuille de symboles, posée dans la page une seule fois, au premier appel de `icon`.
  function installSprite() {
    if (document.getElementById('pp-explorer-sprite')) return;
    const symbols = Object.keys(ICONS).map(name => '<symbol id="i-' + name + '" viewBox="0 0 24 24">' + ICONS[name] + '</symbol>').join('');
    const xml = '<svg xmlns="' + NS + '" id="pp-explorer-sprite" class="pp-sprite" aria-hidden="true" focusable="false"><defs>' + symbols + '</defs></svg>';
    const parsed = new DOMParser().parseFromString(xml, 'image/svg+xml');
    document.body.prepend(document.importNode(parsed.documentElement, true));
  }

  // Une icône : un `<svg class="ic">` qui renvoie au symbole `name`. Un nom inconnu donne l'icône de document.
  function icon(name, extraClass) {
    installSprite();
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', extraClass ? 'ic ' + extraClass : 'ic');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(NS, 'use');
    use.setAttribute('href', '#i-' + (Object.prototype.hasOwnProperty.call(ICONS, name) ? name : 'doc'));
    svg.appendChild(use);
    return svg;
  }

  // Le dessin d'un type de modèle (`kind` : la valeur de TemplateType).
  function kindIcon(kind, extraClass) {
    return icon(Object.prototype.hasOwnProperty.call(KIND_ICON, kind) ? KIND_ICON[kind] : 'doc', extraClass);
  }

  return { icon, kindIcon, names: () => Object.keys(ICONS) };
})();
