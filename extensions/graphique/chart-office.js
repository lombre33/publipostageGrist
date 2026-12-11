// Le MODÈLE D'OFFICE d'un graphique (extensions/graphique/chart-module.js) : ce que Word, PowerPoint et Excel ont besoin de savoir pour refaire le graphique en graphique NATIF, que la personne modifie dans l'application
// (ses données s'ouvrent dans Excel), au lieu de l'image PNG que la Lecture, le PDF et l'éditeur montrent. Ce fichier ne sait que traduire le modèle NEUTRE que le module graphique du kit rend (`modeleOffice` : les
// catégories, les séries et leur couleur, sorti du même plan que le dessin, donc le même ordre et les mêmes valeurs) dans celui que les exports de Publipostage+ lisent (js/docx-export.js, js/pptx-export.js,
// js/xlsx-export.js, js/odp-export.js). Aucune bibliothèque : une fonction pure.
// Le module ne dit un modèle que pour les barres, les courbes, les aires, les secteurs, les anneaux et l'histogramme (une barre par classe) ; le nuage de points, le radar, la cascade, l'entonnoir et le graphique
// mixte (barres et courbe sur deux axes) n'en ont pas (`image-seule`) : ils sortent en image dans les exports. Le modèle des exports garde pourtant la place d'un nuage (`points`, `xDates`), d'un radar (`scale`) et
// d'une cascade (`waterfall`) : js/docx-export.js les sait refaire, dès que le module les dira.
//
// Le modèle voyage de la Lecture à l'export dans l'attribut `data-chart-office` de l'image (ChartBlock.resolveImage le pose avec le dessin, pour la ligne exportée), en JSON :
//   { v: 1, kind, title?, horizontal?, stacked?, labels?, axes?: { category?, value? }, categories: [texte], series: [...], scale?: { min, max }, xDates?, waterfall? }
//  - `kind` : la forme (bar, line, area, pie, donut) ; `categories` : les étiquettes (barres, courbe, aire) ou le nom de chaque part (secteurs, anneau) ;
//  - `series` : { name, color: '#rrggbb', type, values } - `type` : 'column', 'line' ou 'area' (une série d'un graphique mixte a le sien), `values` : un nombre ou null par catégorie ; secteurs et anneau une seule
//    série dont `colors` donne la couleur de chaque part ;
//  - `labels` : les valeurs sont écrites sur le graphique ; `stacked` : barres ou aires empilées ; `horizontal` : barres couchées ; `axes` : le nom des deux axes (la colonne des catégories, et la série quand il n'y en a qu'une).
const ChartOffice = (function () {
  const VERSION = 1;
  const MAX_CATEGORIES = 2000;    // au-delà, un graphique n'est plus lisible ni modifiable : l'image seule
  const KINDS = ['bar', 'line', 'area', 'pie', 'donut'];
  const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
  const finite = value => typeof value === 'number' && isFinite(value);
  const numberOrNull = value => (finite(value) ? value : null);
  const labelOf = value => (value == null || value === '' ? '-' : String(value));
  // Le type de série d'Office : les barres sont des « colonnes », la courbe d'une aire est une aire ; une série d'un graphique mixte (`trace` du module : l'autre type que celui de la forme) a le sien.
  function seriesType(kind, trace) {
    if (trace === 'line') return 'line';
    if (trace === 'bar') return 'column';
    if (kind === 'line') return 'line';
    return kind === 'area' ? 'area' : 'column';
  }
  // Le libellé de la colonne `id` de la source : son libellé dans Grist, à défaut son identifiant.
  function labelOfColumn(source, id) {
    const found = source && Array.isArray(source.colonnes) ? source.colonnes.find(column => column && column.id === id) : null;
    return found && found.libelle ? String(found.libelle) : String(id || '');
  }

  // Le modèle des exports pour `modele` (celui du module : { type, categories, series: [{ nom, valeurs, couleur, trace?, couleurs? }], titre?, empile?, horizontal? }), `definition` (celle du graphique : le nom de la
  // colonne des catégories, les valeurs affichées) et `source` : un objet simple, prêt à s'écrire en JSON ; null quand la forme n'a pas d'équivalent modifiable. Ne modifie rien.
  function fromModule(modele, definition, source) {
    if (!modele || KINDS.indexOf(modele.type) === -1 || !Array.isArray(modele.series) || !modele.series.length || !Array.isArray(modele.categories)) return null;
    if (!modele.categories.length || modele.categories.length > MAX_CATEGORIES) return null;
    const kind = modele.type;
    const parts = kind === 'pie' || kind === 'donut';
    const out = { v: VERSION, kind };
    if (modele.titre) out.title = String(modele.titre);
    else if (definition && definition.title) out.title = String(definition.title);
    if (definition && definition.valueLabels) out.labels = true;
    if (modele.horizontal) out.horizontal = true;
    if (modele.empile && !parts) out.stacked = true;
    out.categories = modele.categories.map(labelOf);
    out.series = modele.series.map((serie) => {
      const made = {
        name: String(serie.nom == null ? '' : serie.nom),
        color: HEX_COLOR.test(String(serie.couleur)) ? String(serie.couleur).toLowerCase() : '#2a78d6',
        type: seriesType(kind, serie.trace),
        values: (Array.isArray(serie.valeurs) ? serie.valeurs : []).map(numberOrNull),
      };
      if (parts) {
        made.colors = (Array.isArray(serie.couleurs) ? serie.couleurs : []).map(color => (HEX_COLOR.test(String(color)) ? String(color).toLowerCase() : made.color));
        if (made.colors.length !== made.values.length) made.colors = made.values.map((value, at) => made.colors[at] || made.color);
      }
      return made;
    });
    if (!parts) {
      out.axes = { category: labelOfColumn(source, definition && definition.dimension), value: out.series.length === 1 ? out.series[0].name : '' };
      if (!out.axes.category && !out.axes.value) delete out.axes;
    }
    return out;
  }

  return { VERSION, MAX_CATEGORIES, KINDS, fromModule };
})();
