// Les graphiques des essais d'import (Word, PowerPoint, Excel), fabriqués DANS la page : aucun fichier binaire dans le dépôt. Ce fichier se charge dans la page d'essai (`page.addScriptTag`) et pose `window.ChartParts` :
//   chartXml(spec) : le `c:chartSpace` d'un graphique d'Office ; spec = { kind, title?, cats, series: [{ name, values, color?, points? }], horizontal?, grouping?, labels?: { val?, pct? }, groups?: [spec...] (un graphique mixte) }
//   FORMS : les formes que le module de Grist BI dessine (barres groupées, empilées, horizontales, courbe, aire, anneau, barres + courbe), chacune { name, spec } ; REFUSED : celles qu'il refuse (nuage, radar, empilé à 100 %,
//   neuf séries) ; PIE : le camembert d'Antoine (trois parts, une couleur par part).
(() => {
  const C = 'xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';
  const str = (list, tag) => '<c:' + tag + '><c:strRef><c:f>Feuil1!A1</c:f><c:strCache><c:ptCount val="' + list.length + '"/>' + list.map((v, i) => '<c:pt idx="' + i + '"><c:v>' + v + '</c:v></c:pt>').join('') + '</c:strCache></c:strRef></c:' + tag + '>';
  const num = (list, tag) => '<c:' + tag + '><c:numRef><c:f>Feuil1!B2</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="' + list.length + '"/>' + list.map((v, i) => v === null ? '' : '<c:pt idx="' + i + '"><c:v>' + v + '</c:v></c:pt>').join('') + '</c:numCache></c:numRef></c:' + tag + '>';
  const fill = hex => '<c:spPr><a:solidFill><a:srgbClr val="' + hex + '"/></a:solidFill></c:spPr>';
  const ser = (spec, s, i, xy) => '<c:ser><c:idx val="' + i + '"/><c:order val="' + i + '"/>' + str([s.name], 'tx') + (s.color ? fill(s.color) : '')
    + (s.points || []).map((hex, at) => '<c:dPt><c:idx val="' + at + '"/><c:bubble3D val="0"/>' + fill(hex) + '</c:dPt>').join('')
    + (spec.labels ? '<c:dLbls>' + (spec.labels.val ? '<c:showVal val="1"/>' : '') + (spec.labels.pct ? '<c:showPercent val="1"/>' : '') + '</c:dLbls>' : '')
    + (xy ? num(spec.cats.map((_, k) => k + 1), 'xVal') + num(s.values, 'yVal') : str(spec.cats, 'cat') + num(s.values, 'val')) + '</c:ser>';
  const group = (spec) => {
    const sers = spec.series.map((s, i) => ser(spec, s, i, spec.kind === 'scatterChart')).join('');
    switch (spec.kind) {
      case 'barChart': return '<c:barChart><c:barDir val="' + (spec.horizontal ? 'bar' : 'col') + '"/><c:grouping val="' + (spec.grouping || 'clustered') + '"/>' + sers + '</c:barChart>';
      case 'lineChart': return '<c:lineChart><c:grouping val="standard"/>' + sers + '</c:lineChart>';
      case 'areaChart': return '<c:areaChart><c:grouping val="' + (spec.grouping || 'standard') + '"/>' + sers + '</c:areaChart>';
      case 'pieChart': return '<c:pieChart><c:varyColors val="1"/>' + sers + '</c:pieChart>';
      case 'doughnutChart': return '<c:doughnutChart><c:varyColors val="1"/>' + sers + '<c:holeSize val="50"/></c:doughnutChart>';
      case 'radarChart': return '<c:radarChart><c:radarStyle val="marker"/>' + sers + '</c:radarChart>';
      case 'scatterChart': return '<c:scatterChart><c:scatterStyle val="lineMarker"/>' + sers + '</c:scatterChart>';
      default: throw new Error(spec.kind);
    }
  };
  const chartXml = spec => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace ' + C + '><c:chart>' + (spec.title ? '<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:r><a:t>' + spec.title + '</a:t></a:r></a:p></c:rich></c:tx></c:title>' : '')
    + '<c:autoTitleDeleted val="' + (spec.title ? 0 : 1) + '"/><c:plotArea>' + [].concat(spec.groups || [spec]).map(group).join('') + '</c:plotArea></c:chart></c:chartSpace>';

  const FORMS = [
    { name: 'barres groupées', spec: { kind: 'barChart', title: 'Ventes', cats: ['T1', 'T2', 'T3'], series: [{ name: 'A', values: [12, 18, 9], color: '0070C0' }, { name: 'B', values: [7, 10, 4], color: 'ED7D31' }] } },
    { name: 'barres empilées', spec: { kind: 'barChart', grouping: 'stacked', cats: ['T1', 'T2', 'T3'], series: [{ name: 'A', values: [12, 18, 9] }, { name: 'B', values: [7, 10, 4] }] } },
    { name: 'barres horizontales', spec: { kind: 'barChart', horizontal: true, cats: ['T1', 'T2', 'T3'], series: [{ name: 'A', values: [12, 18, 9] }] } },
    { name: 'courbe', spec: { kind: 'lineChart', cats: ['T1', 'T2', 'T3', 'T4'], series: [{ name: 'A', values: [12, 18, 9, 14] }, { name: 'B', values: [7, 10, 4, 6] }] } },
    { name: 'aire', spec: { kind: 'areaChart', cats: ['T1', 'T2', 'T3'], series: [{ name: 'A', values: [12, 18, 9] }] } },
    { name: 'anneau', spec: { kind: 'doughnutChart', cats: ['a', 'b', 'c'], series: [{ name: 'S', values: [5, 3, 2] }] } },
    { name: 'barres + courbe', spec: { groups: [{ kind: 'barChart', cats: ['T1', 'T2', 'T3'], series: [{ name: 'Barres', values: [12, 18, 9] }] }, { kind: 'lineChart', cats: ['T1', 'T2', 'T3'], series: [{ name: 'Courbe', values: [7, 10, 4] }] }], cats: ['T1', 'T2', 'T3'] } },
    { name: 'nuage de points', spec: { kind: 'scatterChart', cats: ['1.5', '2.5', '4', '5.5'], series: [{ name: 'Y', values: [3, 5, 4, 8], color: '2E75B6' }] } },
    { name: 'nuage de deux séries', spec: { kind: 'scatterChart', cats: ['1', '2', '3', '4'], series: [{ name: 'Y1', values: [3, 5, 4, 8] }, { name: 'Y2', values: [6, 2, 7, 1] }] } },
    { name: 'radar', spec: { kind: 'radarChart', cats: ['Vitesse', 'Force', 'Agilité', 'Endurance', 'Précision'], series: [{ name: 'Profil', values: [3, 5, 4, 2, 5] }] } },
  ];
  // Ce que le module refuse (la forme que son dessin ne sait pas dire, ou plus de huit séries) : le tableau de chiffres reste.
  const REFUSED = [
    { name: 'radar de deux séries', spec: { kind: 'radarChart', cats: ['a', 'b', 'c'], series: [{ name: 'R1', values: [3, 5, 4] }, { name: 'R2', values: [4, 2, 5] }] } },
    { name: 'empilé à 100 %', spec: { kind: 'barChart', grouping: 'percentStacked', cats: ['T1', 'T2'], series: [{ name: 'A', values: [1, 2] }, { name: 'B', values: [2, 1] }] } },
    { name: 'neuf séries', spec: { kind: 'barChart', cats: ['T1', 'T2'], series: [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => ({ name: 'S' + n, values: [n, n + 1] })) } },
  ];
  const PIE = { kind: 'pieChart', cats: ['Life Sciences', 'Physical Sciences and Engineering', 'Social Sciences and Humanities'], series: [{ name: 'Domaine ERC', values: [20, 9, 6], points: ['998F72', 'BFAE8A', 'D9CFBF'] }], labels: {} };
  // Le même graphique écrit comme LibreOffice l'écrit dans un fichier OpenDocument : la partie `Object 1/content.xml` d'un objet incorporé (`office:chart`), son tableau local, ses styles de série et de points.
  const ODF_CLASSES = { barChart: 'chart:bar', lineChart: 'chart:line', areaChart: 'chart:area', pieChart: 'chart:circle', doughnutChart: 'chart:ring', scatterChart: 'chart:scatter', radarChart: 'chart:radar' };
  const odfChartXml = (spec) => {
    const O = 'urn:oasis:names:tc:opendocument:xmlns:';
    const NS = 'xmlns:office="' + O + 'office:1.0" xmlns:style="' + O + 'style:1.0" xmlns:text="' + O + 'text:1.0" xmlns:table="' + O + 'table:1.0" xmlns:draw="' + O + 'drawing:1.0" xmlns:fo="' + O + 'xsl-fo-compatible:1.0" xmlns:svg="' + O + 'svg-compatible:1.0" xmlns:chart="' + O + 'chart:1.0" xmlns:xlink="http://www.w3.org/1999/xlink"';
    const groups = [].concat(spec.groups || [spec]);
    const first = groups[0];
    const scatter = first.kind === 'scatterChart';
    const styles = [];
    const style = (inner) => { const name = 'ch' + (styles.length + 1); styles.push('<style:style style:name="' + name + '" style:family="chart">' + inner + '</style:style>'); return name; };
    const colorProps = hex => '<style:graphic-properties draw:fill-color="#' + hex + '" svg:stroke-color="#' + hex + '"/>';
    const plotStyle = style('<style:chart-properties' + (first.grouping && /stacked/i.test(first.grouping) ? ' chart:stacked="true"' : '') + (first.grouping === 'percentStacked' ? ' chart:percentage="true"' : '') + (first.horizontal ? ' chart:vertical="true"' : '') + '/>');
    const cats = first.cats;
    const all = [];
    groups.forEach(group => group.series.forEach(serie => all.push({ group, serie })));
    const column = n => String.fromCharCode(65 + n);
    const rows = cats.length + 1;
    const seriesXml = all.map(({ group, serie }, i) => {
      const labelProps = group.labels ? '<style:chart-properties chart:data-label-number="' + (group.labels.pct ? 'percentage' : 'value') + '"/>' : '';
      const own = (serie.color ? colorProps(serie.color) : '') + labelProps;
      const name = own ? style(own) : '';
      const pointStyles = (serie.points || []).map(hex => '<chart:data-point chart:style-name="' + style(colorProps(hex)) + '" chart:repeated="1"/>').join('');
      const valuesColumn = i + 1;
      return '<chart:series chart:values-cell-range-address="local-table.' + column(valuesColumn) + '2:.' + column(valuesColumn) + rows + '" chart:label-cell-address="local-table.' + column(valuesColumn) + '1" chart:class="' + ODF_CLASSES[group.kind] + '"' + (name ? ' chart:style-name="' + name + '"' : '') + '>'
        + (scatter ? '<chart:domain table:cell-range-address="local-table.A2:.A' + rows + '"/>' : '') + pointStyles + '</chart:series>';
    }).join('');
    const cell = (value, number) => number ? '<table:table-cell office:value-type="float" office:value="' + value + '"><text:p>' + value + '</text:p></table:table-cell>' : '<table:table-cell office:value-type="string"><text:p>' + value + '</text:p></table:table-cell>';
    const header = '<table:table-row><table:table-cell><text:p/></table:table-cell>' + all.map(({ serie }) => cell(serie.name, false)).join('') + '</table:table-row>';
    const body = cats.map((cat, r) => '<table:table-row>' + (scatter ? cell(cat, true) : cell(cat, false)) + all.map(({ serie }) => (serie.values[r] === null || serie.values[r] === undefined ? '<table:table-cell/>' : cell(serie.values[r], true))).join('') + '</table:table-row>').join('');
    return '<?xml version="1.0" encoding="UTF-8"?><office:document-content ' + NS + ' office:version="1.3"><office:automatic-styles>' + styles.join('') + '</office:automatic-styles><office:body><office:chart>'
      + '<chart:chart svg:width="12cm" svg:height="7cm" chart:class="' + ODF_CLASSES[first.kind] + '">' + (spec.title ? '<chart:title><text:p>' + spec.title + '</text:p></chart:title>' : '')
      + '<chart:plot-area chart:style-name="' + plotStyle + '" table:cell-range-address="local-table.A1:.' + column(all.length) + rows + '">'
      + '<chart:axis chart:dimension="x" chart:name="primary-x">' + (scatter ? '' : '<chart:categories table:cell-range-address="local-table.A2:.A' + rows + '"/>') + '</chart:axis><chart:axis chart:dimension="y" chart:name="primary-y"/>' + seriesXml + '</chart:plot-area>'
      + '<table:table table:name="local-table"><table:table-header-columns><table:table-column/></table:table-header-columns><table:table-columns><table:table-column table:number-columns-repeated="' + all.length + '"/></table:table-columns><table:table-header-rows>' + header + '</table:table-header-rows><table:table-rows>' + body + '</table:table-rows></table:table>'
      + '</chart:chart></office:chart></office:body></office:document-content>';
  };
  window.ChartParts = { chartXml, odfChartXml, FORMS, REFUSED, PIE };
})();
