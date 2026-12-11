// Un graphique de la page de Grist vu par le module graphique du kit (consigne 131 de GFS) : chart-source.js lit ce que Grist en dit (le type, les colonnes, le tri et les filtres enregistrés) et ses lignes, déjà
// filtrées et triées comme dans Grist ; ce fichier en fait ce que le module reçoit, une DÉFINITION (celle de Grist BI, version 2) et une source LITTÉRALE `{ lignes, colonnes, reglages }` - une ligne par point, dans l'ordre
// que Grist leur donne, une colonne par série dont l'identifiant est le LIBELLÉ de la colonne dans Grist (le module nomme une série d'après l'identifiant de sa colonne : la légende dit « Montant HT », pas « Montant_HT »).
// Le dessin est celui du module (chart-module.js), jamais celui de Grist : les couleurs sont celles de sa palette, le graphique n'a ni titre ni nom d'axe.
// Les règles de Grist sur les séries (chartUtil.ts de grist-core 1.7.20, Apache-2.0 : voir NOTICE) sont gardées avant la conversion : une courbe suit l'ordre de son axe X, des barres ne gardent qu'une ligne par valeur de X, des
// secteurs suivent l'ordre de leurs étiquettes et additionnent celles qui se répètent, et un point dont aucune valeur Y n'est un nombre ne se trace pas. `aggFn: 'none'` : un point par ligne, jamais additionné.
// Ce que le module ne dessine pas, chart-source.js le dit à la liste (grisé, avec la raison) : axe Y logarithmique ou inversé, plusieurs séries d'un nuage de points, plus de huit séries.
const ChartSection = (function () {
  const { typedCompare } = ViewSource;
  const MAX_SERIES = 8;                 // les séries d'un graphique : le module n'en porte pas plus (definition.js : MAX_MESURES)
  const DOT = '․';                 // un identifiant de colonne n'a jamais de point (c'est la marque d'une colonne dérivée ou d'une jointure chez le module) : le libellé « Total. net » devient « Total․ net »
  const MAX_ID = 190;
  // Le type de la définition du module pour chaque type de Grist : une aire est une courbe pleine, un anneau un secteur troué.
  const TYPES = { bar: 'bar', line: 'line', area: 'line', scatter: 'scatter', pie: 'pie', donut: 'pie' };
  const finite = value => typeof value === 'number' && isFinite(value);

  // Les séries (chartUtil.ts) : { label, values, pureType, … } ; la première est l'axe X, les suivantes les valeurs Y. Toutes ont autant de valeurs.
  // Trie toutes les séries d'après la première (les lignes se tracent dans l'ordre des points : une courbe ne revient pas en arrière).
  function sortByXValues(series) {
    if (!series[0]) return;
    const x = series[0].values;
    const indices = x.map((value, i) => i);
    indices.sort((a, b) => typedCompare(x[a], x[b]));
    series.forEach((s) => { const values = s.values; s.values = indices.map(i => values[i]); });
  }
  // Ne garde qu'une ligne par valeur de X, comme le graphique de Grist (chartUtil.ts : `uniqXValues`) : deux barres de même abscisse ne se superposent pas.
  function uniqXValues(series) {
    if (!series[0]) return;
    const seen = new Set();
    const keep = new Set();
    series[0].values.forEach((value, i) => { if (!seen.has(value)) { seen.add(value); keep.add(i); } });
    series.forEach((s) => { s.values = s.values.filter((value, i) => keep.has(i)); });
  }
  // Retire de toutes les séries les points dont aucune des séries `ys` n'a un nombre (vide, texte, erreur).
  function trimNonNumericData(series, ys) {
    const columns = ys.map(s => s.values);
    const keep = series[0].values.map((value, i) => columns.some(values => finite(values[i])));
    series.forEach((s) => { s.values = s.values.filter((value, i) => keep[i]); });
  }

  // Le genre que le module donne à une colonne de Grist d'après le type de sa colonne d'affichage.
  function genreOf(pureType) {
    if (pureType === 'Numeric' || pureType === 'Int') return 'number';
    if (pureType === 'Date' || pureType === 'DateTime') return 'date';
    if (pureType === 'Bool') return 'bool';
    if (pureType === 'Any') return 'any';
    return 'text';
  }
  // Une valeur lue de Grist (ChartSource.series : une date est déjà un texte ISO avec son fuseau) ramenée à ce que le module trace pour ce genre : une date AAAA-MM-JJ (date et heure : AAAA-MM-JJTHH:MM:SS, l'heure du mur),
  // un nombre fini ou rien, un texte non vide ou rien. Une cellule vide, en erreur ou d'un autre type vaut null, jamais 0.
  function cellOf(value, genre, pureType) {
    if (value === null || value === undefined) return null;
    if (genre === 'date') return typeof value === 'string' && value ? value.slice(0, pureType === 'DateTime' ? 19 : 10) : null;
    if (genre === 'number') return finite(value) ? value : null;
    if (genre === 'bool') return typeof value === 'boolean' ? value : null;
    if (genre === 'text') {
      if (typeof value === 'string') return value === '' ? null : value;
      return typeof value === 'number' || typeof value === 'boolean' ? String(value) : null;
    }
    return typeof value === 'number' || typeof value === 'boolean' || (typeof value === 'string' && value !== '') ? value : null;
  }
  // L'identifiant d'une colonne d'après son libellé : sans point, jamais vide, jamais deux fois le même.
  function columnId(series, taken) {
    const base = String(series.label || series.colId || '').replace(/\./g, DOT).trim().slice(0, MAX_ID) || 'Colonne';
    let id = base;
    for (let n = 2; taken.indexOf(id) !== -1; n += 1) id = base + ' (' + n + ')';
    taken.push(id);
    return id;
  }

  // La définition et la source du graphique `spec` (chart-source.js : `read`) pour ces lignes (`found` : celles de `ChartSource.rows`). { ok: true, definition, source } ; ou { ok: false, raison, reason? } : `type` (un type que le
  // module ne dessine pas), `series` (plus de séries que le module n'en porte) - `reason` est alors la clé de la phrase que dit le cadre -, `vide` (rien à tracer : aucune colonne de valeurs, ou aucune ligne dont une valeur soit un
  // nombre). Ne modifie ni `spec` ni `found`.
  function convert(spec, found) {
    const target = TYPES[spec.type];
    if (!target) return { ok: false, raison: 'type', reason: 'chart.reason.unknownType' };
    const options = spec.options || {};
    const series = ChartSource.series(spec, found).map(s => Object.assign({}, s, { values: s.values.slice() }));
    const isScatter = spec.type === 'scatter';
    const isPie = target === 'pie';
    // Un nuage : la première colonne nomme les points, la deuxième est l'abscisse, la troisième l'ordonnée ; sinon l'axe X puis les séries.
    const needed = isScatter ? 3 : (isPie ? 1 : 2);
    if (series.length < needed) return { ok: false, raison: 'vide' };
    if (isScatter && series.length > 3) return { ok: false, raison: 'series', reason: 'chart.reason.scatterSeries' };
    if (!isScatter && !isPie && series.length - 1 > MAX_SERIES) return { ok: false, raison: 'series', reason: 'chart.reason.tooManySeries' };
    let ys;
    if (spec.type === 'bar') {
      ys = series.slice(1);
      trimNonNumericData(series, ys);
      uniqXValues(series);
    } else if (spec.type === 'line' || spec.type === 'area') {
      sortByXValues(series);
      ys = series.slice(1);
      trimNonNumericData(series, ys);
    } else if (isScatter) {
      ys = series.slice(2);
      trimNonNumericData(series, ys);
    } else {
      // Secteurs : les étiquettes dans l'ordre de Grist (celui de leurs valeurs), la première série de valeurs seule ; sans valeurs, chaque ligne compte pour une.
      sortByXValues(series);
      if (series.length > 1) { series.length = 2; trimNonNumericData(series, series.slice(1)); }
      ys = series.slice(1);
    }
    if (!series[0].values.length) return { ok: false, raison: 'vide' };
    const taken = [];
    const ids = series.map(s => columnId(s, taken));
    const genres = series.map((s, i) => (i === 0 && !isScatter ? genreOf(s.pureType) : (i === 0 ? 'text' : (genreOf(s.pureType) === 'any' ? 'any' : 'number'))));
    // Le nuage : l'abscisse et l'ordonnée sont des nombres (la colonne des noms de points est du texte, quel que soit son type).
    const colonnes = series.map((s, i) => ({ id: ids[i], libelle: s.label || ids[i], type: s.pureType || 'Any', genre: genres[i], format: null }));
    const lignes = series[0].values.map((value, row) => {
      const line = {};
      series.forEach((s, i) => { line[ids[i]] = cellOf(s.values[row], genres[i], s.pureType); });
      return line;
    });
    const definition = { v: 2, type: target, dimension: ids[0], palette: 'grist' };
    if (isScatter) {
      Object.assign(definition, { measure: ids[1], measureY: ids[2], aggFn: 'none' });
    } else if (isPie) {
      if (ys.length) Object.assign(definition, { measure: ids[1], aggFn: 'sum' });
      else Object.assign(definition, { measure: ids[0], aggFn: 'count' });
      if (spec.type === 'donut') definition.donut = true;
    } else {
      definition.aggFn = 'none';
      definition.measure = ids[1];
      definition.measures = ys.map((s, i) => ({ column: ids[i + 1], aggFn: 'none' }));
      if (spec.type === 'bar' && options.orientation === 'h') definition.horizontal = true;
      // Une courbe empilée de Grist est remplie ; une aire ne s'empile jamais.
      if (spec.type === 'bar' && options.stacked) definition.stacked = true;
      if (spec.type === 'line' && options.stacked) { definition.areaFill = true; definition.stacked = true; }
      if (spec.type === 'area') { definition.areaFill = true; definition.lineShape = 'smooth'; }
    }
    return { ok: true, definition, source: { lignes, colonnes, reglages: {} } };
  }

  return { MAX_SERIES, TYPES, convert };
})();
