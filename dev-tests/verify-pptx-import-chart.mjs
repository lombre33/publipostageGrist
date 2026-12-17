#!/usr/bin/env node
// L'import d'un graphique de PowerPoint (js/pptx-import.js : `chartObject`, `chartFrame` ; js/chart-entry.js : `importChart` ; extensions/graphique/chart-block.js : `importedChart`, et la lecture de ses chiffres littéraux
// `chartData`) dans le VRAI widget, hébergé par GFS (simulé par dev-tests/gfs-stub.js) avec les extensions « graphique » et « diapositives » actives, puis seul (sans GFS), à 700x400.
// Retour d'Antoine du 17/12 : « j'ouvre un ppt avec un graphique camembert simple et j'ai un pauvre tableau au lieu du graphique ». Ce que cet essai tient :
//  - hébergé, un camembert (trois parts, une couleur par part, étiquettes de nom) devient UN graphique du module de Grist BI : une image `editor-image` qui porte sa définition (`data-chart-spec`, version 2) et ses chiffres
//    (`data-chart-data`), jamais un tableau ; il est dessiné dans l'éditeur (une image PNG avec de l'encre, aux dimensions de la boîte du fichier), à sa place, et reste le même après un aller-retour de l'éditeur ;
//  - les autres formes que le module dessine (barres groupées, empilées, horizontales, courbe, aire, anneau, barres + courbe) deviennent aussi un graphique ; celles qu'il refuse (nuage, radar, empilé à 100 %, plus de
//    huit séries) gardent leur tableau de chiffres, jamais un cadre vide ; le rapport dit les couleurs de part non reprises (`chartColors`) et ne dit plus « remplacé par un cadre » pour un graphique dessiné ;
//  - la Lecture montre la même image ; le graphique importé se change dans la fenêtre « Créer un graphique » (qui dit d'où il vient) ;
//  - SEUL (adresse sans `gfs=`), rien n'est dessiné (le module est à GFS) : le tableau de chiffres reste, comme avant.
// Lancé par run-headless.mjs (groupe Node « pptxImportChart », cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-pptx-import-chart.mjs
// PPTX_IMPORT_CHART_SHOTS=<dossier> : enregistre aussi des captures (à relire à l'œil) ; sans lui, rien n'est écrit.
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { start, seedModels } from './gfs-page.mjs';

const SHOTS = process.env.PPTX_IMPORT_CHART_SHOTS || '';
if (SHOTS) await mkdir(SHOTS, { recursive: true });
const t = await start({ name: 'verify-pptx-import-chart', port: Number(process.env.PPTX_IMPORT_CHART_PORT || 9197) });
const { check } = t;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ACTIVE = ['graphique', 'diapositives'];
const SEED = seedModels();

// Les graphiques de l'essai : fabriqués DANS la page (les briques de dev-tests/scenarios-pptx-import.js, aucun fichier binaire dans le dépôt). `spec` : { kind, title?, cats, series: [{ name, values, color?, points? }], … }.
const FIXTURES = String.raw`
  window.ChartDecks = (() => {
    const F = window.PptxFixtures;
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
    const frame = (id, rid, x, y, w, h, name) => '<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="' + id + '" name="' + (name || 'Graphique ' + id) + '"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>' + F.xfrm(x, y, w, h, '', 'p:xfrm')
      + '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="' + rid + '"/></a:graphicData></a:graphic></p:graphicFrame>';
    // Un fichier : une diapositive, un graphique par spec (celui d'Antoine : un camembert, ses trois parts de couleurs différentes, le nom de chaque part en étiquette).
    const deck = async (specs) => {
      const parts = {};
      const rels = [];
      let shapes = '';
      specs.forEach((spec, n) => {
        parts['ppt/charts/chart' + (n + 1) + '.xml'] = chartXml(spec);
        rels.push({ id: 'rId' + (10 + n), type: 'chart', target: '../charts/chart' + (n + 1) + '.xml' });
        shapes += frame(30 + n, 'rId' + (10 + n), 60, 60 + n * 220, 420, 200);
      });
      return F.pptx({ parts, slides: [{ rels, shapes }] });
    };
    const PIE = { kind: 'pieChart', cats: ['Life Sciences', 'Physical Sciences and Engineering', 'Social Sciences and Humanities'], series: [{ name: 'Domaine ERC', values: [20, 9, 6], points: ['998F72', 'BFAE8A', 'D9CFBF'] }], labels: { } };
    return { deck, chartXml, PIE };
  })();
`;

const READ = String.raw`
  window.ChartProbe = {
    // Les cadres d'une diapositive importée, tels que l'éditeur les écrit.
    nodes: () => Array.from(new DOMParser().parseFromString(Editor.getHTML(), 'text/html').querySelectorAll('img[data-chart-spec]')).map(i => ({
      spec: i.getAttribute('data-chart-spec'), data: i.getAttribute('data-chart-data'), scope: i.getAttribute('data-chart-scope'), name: i.getAttribute('data-chart-name'), src: i.hasAttribute('src'), style: i.getAttribute('style'),
    })),
    tables: () => document.querySelectorAll('.tiptap .pp-free-frame table').length,
    // Le dessin d'un cadre de l'éditeur : l'adresse de l'image, ses proportions et la part de pixels qui ne sont pas blancs.
    drawn: async () => {
      const imgs = Array.from(document.querySelectorAll('.tiptap .editor-image-chart-drawn img.editor-image')).filter(i => /^data:image\/png/.test(i.getAttribute('src') || ''));
      const out = [];
      for (const img of imgs) {
        await img.decode().catch(() => {});
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let ink = 0;
        const colors = new Set();
        for (let i = 0; i < px.length; i += 4) { if (px[i] < 245 || px[i + 1] < 245 || px[i + 2] < 245) { ink++; if (colors.size < 60) colors.add((px[i] >> 4) + ',' + (px[i + 1] >> 4) + ',' + (px[i + 2] >> 4)); } }
        const r = img.getBoundingClientRect();
        out.push({ w: img.naturalWidth, h: img.naturalHeight, ink: ink / (canvas.width * canvas.height), colors: colors.size, boxW: Math.round(r.width), boxH: Math.round(r.height) });
      }
      return out;
    },
  };
`;

// Importe `specs` dans la page ouverte (comme le fait le menu « + ») : { html, report, stats }, posé dans l'éditeur.
async function importDeck(page, specsSource) {
  const result = await page.evaluate(async (source) => {
    const specs = new Function('D', 'return (' + source + ')(D)')(window.ChartDecks);
    const buffer = await window.ChartDecks.deck(specs);
    await ExportEngines.ensure('pptxImport');
    const imported = await PptxImport.fromBuffer(buffer);
    await Editor.setHTML(imported.html, null);
    return { report: imported.report.map(item => item.key + ':' + item.n), charts: imported.stats.charts.length, drawn: imported.stats.charts.filter(model => model.drawn).length, htmlHasTable: /<table/.test(imported.html) };
  }, specsSource);
  return result;
}
async function waitDrawn(page, n) {
  await page.waitForFunction(count => document.querySelectorAll('.tiptap .editor-image-chart-drawn img.editor-image[src^="data:image/png"]').length >= count, n, { timeout: 30000 }).catch(() => {});
  await sleep(400);
}

async function openApp(hosted, lang = 'fr', colorScheme = 'light') {
  const opened = await t.openPage({ hosted, stub: hosted ? { extensions: ACTIVE } : null, seed: SEED, lang, colorScheme, storage: { pp_autosave_enabled: 'false' } });
  await opened.page.addScriptTag({ url: '/dev-tests/scenarios-pptx-import.js' });
  await opened.page.evaluate(FIXTURES);
  await opened.page.evaluate(READ);
  if (hosted) await opened.page.evaluate(async () => { await GfsLink.ready; await Extensions.loadAll(); });
  return opened;
}

const PIE = 'D => [D.PIE]';
const KINDS = {
  'barres groupées': 'D => [{ kind: "barChart", title: "Ventes", cats: ["T1","T2","T3"], series: [{ name: "A", values: [12, 18, 9], color: "0070C0" }, { name: "B", values: [7, 10, 4], color: "ED7D31" }] }]',
  'barres empilées': 'D => [{ kind: "barChart", grouping: "stacked", cats: ["T1","T2","T3"], series: [{ name: "A", values: [12, 18, 9] }, { name: "B", values: [7, 10, 4] }] }]',
  'barres horizontales': 'D => [{ kind: "barChart", horizontal: true, cats: ["T1","T2","T3"], series: [{ name: "A", values: [12, 18, 9] }] }]',
  'courbe': 'D => [{ kind: "lineChart", cats: ["T1","T2","T3","T4"], series: [{ name: "A", values: [12, 18, 9, 14] }, { name: "B", values: [7, 10, 4, 6] }] }]',
  'aire': 'D => [{ kind: "areaChart", cats: ["T1","T2","T3"], series: [{ name: "A", values: [12, 18, 9] }] }]',
  'anneau': 'D => [{ kind: "doughnutChart", cats: ["a","b","c"], series: [{ name: "S", values: [5, 3, 2] }] }]',
  'barres + courbe': 'D => [{ groups: [{ kind: "barChart", cats: ["T1","T2","T3"], series: [{ name: "Barres", values: [12, 18, 9] }] }, { kind: "lineChart", cats: ["T1","T2","T3"], series: [{ name: "Courbe", values: [7, 10, 4] }] }], cats: ["T1","T2","T3"] }]',
};
const REFUSED = {
  'nuage de points': 'D => [{ kind: "scatterChart", cats: ["1","2","3"], series: [{ name: "Y", values: [3, 5, 4] }] }]',
  'radar': 'D => [{ kind: "radarChart", cats: ["a","b","c"], series: [{ name: "R", values: [3, 5, 4] }] }]',
  'empilé à 100 %': 'D => [{ kind: "barChart", grouping: "percentStacked", cats: ["T1","T2"], series: [{ name: "A", values: [1, 2] }, { name: "B", values: [2, 1] }] }]',
  'neuf séries': 'D => [{ kind: "barChart", cats: ["T1","T2"], series: [1,2,3,4,5,6,7,8,9].map(n => ({ name: "S" + n, values: [n, n + 1] })) }]',
};

async function hostedRun(lang, colorScheme) {
  const tag = `[${lang} ${colorScheme}] `;
  console.log(`\n=== Import d'un graphique PowerPoint, hébergé par GFS, ${lang === 'fr' ? 'français clair' : 'anglais sombre'} ===`);
  const { page, natives } = await openApp(true, lang, colorScheme);
  try {
    // 1) Le camembert d'Antoine : un graphique, pas un tableau.
    const first = await importDeck(page, PIE);
    check(tag + 'le camembert est repris comme UN graphique dessiné par le module : aucun tableau, un modèle « drawn », le rapport dit les couleurs de part non reprises et plus « remplacé par un cadre »',
      first.charts === 1 && first.drawn === 1 && !first.htmlHasTable && first.report.includes('chartColors:1') && !first.report.some(line => line.startsWith('chartTables')), first);
    await waitDrawn(page, 1);
    const nodes = await page.evaluate(() => window.ChartProbe.nodes());
    check(tag + 'l\'éditeur garde UN nœud-graphique : sa définition (version 2, secteurs, la colonne des catégories et celle des nombres), ses chiffres (3 lignes) et la portée « toute la table », sans image dans le modèle',
      nodes.length === 1 && !nodes[0].src && nodes[0].scope === 'all' && (() => { const spec = JSON.parse(nodes[0].spec); const data = JSON.parse(nodes[0].data); return spec.v === 2 && spec.type === 'pie' && spec.aggFn === 'none' && data.lignes.length === 3 && data.colonnes.length === 2 && data.lignes[0]['Domaine ERC'] === 20; })(), nodes);
    check(tag + 'aucune table n\'est restée dans la diapositive', (await page.evaluate(() => window.ChartProbe.tables())) === 0);
    const drawn = await page.evaluate(() => window.ChartProbe.drawn());
    check(tag + 'le dessin est dans le cadre : une image PNG avec de l\'encre et plusieurs couleurs (les trois parts), aux proportions de la boîte du fichier (420 x 200 points : 560 x 267 px à trois pixels par pixel, à l’échelle de la page de l’éditeur)',
      drawn.length === 1 && drawn[0].ink > 0.08 && drawn[0].colors >= 4 && Math.abs(drawn[0].w - 1680) <= 3 && Math.abs(drawn[0].h - 800) <= 3 && Math.abs(drawn[0].boxW / drawn[0].boxH - 560 / 266.67) < 0.03, drawn);
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `${lang}-${colorScheme}-camembert.png`) });

    // 2) Un aller-retour de l'éditeur ne change rien : mêmes attributs, même dessin.
    const again = await page.evaluate(async () => { const before = window.ChartProbe.nodes(); Editor.setHTML(Editor.getHTML(), null); await new Promise(r => setTimeout(r, 300)); return { before, after: window.ChartProbe.nodes() }; });
    await waitDrawn(page, 1);
    check(tag + 'réécrit puis relu, le nœud est identique (définition, chiffres, portée, nom)', JSON.stringify(again.before) === JSON.stringify(again.after) && again.after.length === 1, again);

    // 2 bis) La Lecture et les exports dessinent le même graphique pour la ligne affichée (resolveImage) : une image PNG, et le modèle d'Office (Word le refait en graphique natif).
    const reading = await page.evaluate(async () => {
      const doc = new DOMParser().parseFromString(Editor.getHTML(), 'text/html');
      const img = doc.querySelector('img[data-chart-spec]');
      await ChartEntry.resolveImage(img, 'PpDepart', { id: 1 });
      return { src: (img.getAttribute('src') || '').slice(0, 22), office: img.hasAttribute('data-chart-office'), type: img.hasAttribute('data-chart-office') ? JSON.parse(img.getAttribute('data-chart-office')).kind : '', note: doc.querySelector('.error-msg') ? doc.querySelector('.error-msg').textContent : '' };
    });
    check(tag + 'la Lecture et les exports : le graphique importé se dessine (image PNG, sans note « indisponible ») et porte son modèle d\'Office (secteurs) pour Word', reading.src === 'data:image/png;base64,' && reading.office && reading.type === 'pie' && reading.note === '', reading);

    // 2 ter) Le graphique importé se change dans la fenêtre « Créer un graphique » : elle dit d'où il vient (ses chiffres ne sont pas dans une table de Grist), sans rien reprendre d'une table absente.
    await page.evaluate(() => {
      const ed = EditorCore.getEditor();
      let at = -1;
      ed.state.doc.descendants((node, pos) => { if (node.type.name === 'editorImage' && node.attrs.chartSpec) at = pos; });
      ed.commands.setNodeSelection(at);
    });
    await page.evaluate(() => ChartEntry.openMake());
    await page.waitForFunction(() => { const note = document.querySelector('#pp-chartmake-modal .pp-chartmake-note'); return !!note && !note.hidden && note.textContent.trim() !== ''; }, null, { timeout: 30000 }).catch(() => {});
    const edit = await page.evaluate(() => ({ note: (document.querySelector('#pp-chartmake-modal .pp-chartmake-note') || {}).textContent || '', expected: I18n.t('chart.make.imported') }));
    check(tag + 'la fenêtre « Modifier le graphique » dit que ce graphique vient d\'un fichier importé (ses chiffres sont dans le graphique) : le texte de la fenêtre, pas une clé', edit.note.trim() === edit.expected && !/chart\.make/.test(edit.note) && /import|fichier|file/i.test(edit.note), edit);
    await page.keyboard.press('Escape');
    await sleep(300);

    // 3) Chaque forme que le module dessine devient un graphique ; chaque forme qu'il refuse garde son tableau.
    for (const [name, source] of Object.entries(KINDS)) {
      const r = await importDeck(page, source);
      await waitDrawn(page, 1);
      const shown = await page.evaluate(() => window.ChartProbe.drawn());
      check(tag + `forme « ${name} » : un graphique dessiné (encre, ${'>'} 1 couleur), pas de tableau`, r.drawn === 1 && !r.htmlHasTable && shown.length === 1 && shown[0].ink > 0.01 && shown[0].colors >= 2, { r, shown });
    }
    for (const [name, source] of Object.entries(REFUSED)) {
      const r = await importDeck(page, source);
      await sleep(300);
      const nodesNow = await page.evaluate(() => window.ChartProbe.nodes());
      check(tag + `forme « ${name} » : le module ne la dessine pas, le tableau de chiffres reste (jamais un cadre vide)`, r.drawn === 0 && r.htmlHasTable && nodesNow.length === 0 && r.report.some(line => line.startsWith('chartTables:1')), { r, nodesNow });
    }
    check(tag + 'aucune boîte native du navigateur', natives.length === 0, natives);
  } finally { await page.context().close(); }
}

async function aloneRun() {
  const tag = '[seul] ';
  console.log('\n=== Import d\'un graphique PowerPoint, widget seul (sans GFS) ===');
  const { page } = await openApp(false);
  try {
    const r = await importDeck(page, PIE);
    await sleep(300);
    const nodes = await page.evaluate(() => window.ChartProbe.nodes());
    check(tag + 'sans GFS le module n\'existe pas : le camembert reste un tableau de chiffres (comme avant), compté « remplacé par un cadre », aucun nœud-graphique', r.drawn === 0 && r.htmlHasTable && nodes.length === 0 && r.report.some(line => line.startsWith('chartTables:1')) && !r.report.some(line => line.startsWith('chartColors')), { r, nodes });
  } finally { await page.context().close(); }
}

await hostedRun('fr', 'light');
await hostedRun('en', 'dark');
await aloneRun();
await t.finish();
