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
//  - À FROID, le moteur de graphiques (ECharts, que GFS donne) peut arriver après la première demande : un fichier de deux graphiques en gardait le premier en tableau et dessinait le second (retour d'Antoine du 18/12 : « 1/2 est tj
//    en tableau »). Un échec du moteur est réessayé (js/chart-entry.js : `importChart`) : les deux sont dessinés ; moteur absent pour de bon, les tableaux restent, l'attente est bornée et le rapport DIT pourquoi.
//  - à la vraie souris, un graphique importé se prend et se reprend (retour d'Antoine du 18/12 : « je ne peux pas clicker du tout sur le graphique ») : un clic le sélectionne, un deuxième clic le garde sélectionné (il
//    devenait un curseur de texte devant lui, `enterFrameText` de js/free-frame.js), même quand c'est le cadre qui était pris (le groupe `freeFrame` tient, lui, le curseur posé par un clic sur du texte de cadre quand un objet est pris).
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
    const { chartXml, PIE } = window.ChartParts;
    const frame = (id, rid, x, y, w, h, name) => '<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="' + id + '" name="' + (name || 'Graphique ' + id) + '"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>' + F.xfrm(x, y, w, h, '', 'p:xfrm')
      + '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="' + rid + '"/></a:graphicData></a:graphic></p:graphicFrame>';
    // Un fichier : une diapositive, un graphique par spec (celui d'Antoine : un camembert, ses trois parts de couleurs différentes, le nom de chaque part en étiquette).
    const deck = async (specs, extraShapes = '') => {
      const parts = {};
      const rels = [];
      let shapes = '';
      specs.forEach((spec, n) => {
        parts['ppt/charts/chart' + (n + 1) + '.xml'] = chartXml(spec);
        rels.push({ id: 'rId' + (10 + n), type: 'chart', target: '../charts/chart' + (n + 1) + '.xml' });
        shapes += frame(30 + n, 'rId' + (10 + n), 60, 60 + n * 220, 420, 200);
      });
      return F.pptx({ parts, slides: [{ rels, shapes: shapes + extraShapes }] });
    };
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
  await opened.page.addScriptTag({ url: '/dev-tests/chart-fixtures.js' });
  await opened.page.evaluate(FIXTURES);
  await opened.page.evaluate(READ);
  if (hosted) await opened.page.evaluate(async () => { await GfsLink.ready; await Extensions.loadAll(); });
  return opened;
}

const PIE = 'D => [D.PIE]';
// Les formes de dev-tests/chart-fixtures.js : celles que le module dessine (FORMS) et celles qu'il refuse (REFUSED).
const formSource = (list, name) => `D => [window.ChartParts.${list}.find(item => item.name === ${JSON.stringify(name)}).spec]`;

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

    // 1 bis) À la vraie souris : le graphique se prend, se reprend, et se prend encore quand son cadre était pris (avant : le deuxième clic le changeait en curseur de texte, devant lui).
    const where = await page.evaluate(() => { const img = document.querySelector('.tiptap .editor-image-chart-drawn img.editor-image'); const r = img.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; });
    const selection = () => page.evaluate(() => { const s = EditorCore.getEditor().state.selection; return s.node ? s.node.type.name : (s.empty ? 'caret' : 'range'); });
    await page.mouse.click(where.x, where.y); await sleep(250);
    const firstClick = await selection();
    await page.mouse.click(where.x, where.y); await sleep(250);
    const secondClick = await selection();
    await page.mouse.click(where.x + where.w / 4, where.y - where.h / 5); await sleep(250);
    const otherPoint = await selection();
    check(tag + 'à la souris, un clic sur le graphique le sélectionne, un deuxième clic (même point, puis un autre point du dessin) le garde sélectionné : jamais un curseur de texte devant lui',
      firstClick === 'editorImage' && secondClick === 'editorImage' && otherPoint === 'editorImage', { firstClick, secondClick, otherPoint });
    await page.evaluate(() => {
      const ed = EditorCore.getEditor();
      let at = -1;
      ed.state.doc.descendants((node, pos) => { if (node.type.name === 'freeFrame' && at < 0) at = pos; });
      ed.view.dispatch(ed.state.tr.setSelection(ed.view.state.selection.constructor.create(ed.state.doc, at)));
    });
    const frameTaken = await selection();
    await page.mouse.click(where.x, where.y); await sleep(250);
    const afterFrame = await selection();
    check(tag + 'le cadre pris (un objet sélectionné), un clic sur le graphique prend le graphique, pas un curseur de texte', frameTaken === 'freeFrame' && afterFrame === 'editorImage', { frameTaken, afterFrame });
    await page.mouse.click(where.x, where.y - where.h / 2 - 40); await sleep(150);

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
    const lists = await page.evaluate(() => ({ forms: window.ChartParts.FORMS.map(item => item.name), refused: window.ChartParts.REFUSED.map(item => item.name) }));
    for (const name of lists.forms) {
      const r = await importDeck(page, formSource('FORMS', name));
      await waitDrawn(page, 1);
      const shown = await page.evaluate(() => window.ChartProbe.drawn());
      check(tag + `forme « ${name} » : un graphique dessiné (encre, ${'>'} 1 couleur), pas de tableau`, r.drawn === 1 && !r.htmlHasTable && shown.length === 1 && shown[0].ink > 0.01 && shown[0].colors >= 2, { r, shown });
    }
    for (const name of lists.refused) {
      const r = await importDeck(page, formSource('REFUSED', name));
      await sleep(300);
      const nodesNow = await page.evaluate(() => window.ChartProbe.nodes());
      check(tag + `forme « ${name} » : le module ne la dessine pas, le tableau de chiffres reste (jamais un cadre vide)`, r.drawn === 0 && r.htmlHasTable && nodesNow.length === 0 && r.report.some(line => line.startsWith('chartTables:1')), { r, nodesNow });
    }
    check(tag + 'aucune boîte native du navigateur', natives.length === 0, natives);
  } finally { await page.context().close(); }
}

// Le clic d'un cadre de texte reste ce qu'il était : cadre pris, un clic dans son texte y pose le curseur là où l'on clique (js/free-frame.js : `enterFrameText`), à côté d'un graphique que ce même clic ne doit plus défaire.
async function textClickRun() {
  const tag = '[clic dans le texte] ';
  console.log('\n=== Import d\'un graphique PowerPoint, le clic dans le texte d\'un cadre voisin ===');
  const { page } = await openApp(true, 'fr', 'light');
  try {
    await page.evaluate(async () => {
      const F = window.PptxFixtures;
      const text = F.textBox(60, 300, 360, 60, F.para(F.run('Bonjour tout le monde, un texte assez long pour y cliquer', 'sz="2000"')));
      await ExportEngines.ensure('pptxImport');
      const imported = await PptxImport.fromBuffer(await window.ChartDecks.deck([window.ChartDecks.PIE], text));
      await Editor.setHTML(imported.html, null);
    });
    await waitDrawn(page, 1);
    const where = await page.evaluate(() => { const frames = Array.from(document.querySelectorAll('.tiptap .pp-free-frame')); const frame = frames.find(item => /Bonjour tout/.test(item.textContent)); const p = frame.querySelector('p'); p.scrollIntoView({ block: 'center' }); const r = p.getBoundingClientRect(); return { x: r.left + 80, y: r.top + r.height / 2 }; });
    const selection = () => page.evaluate(() => { const s = EditorCore.getEditor().state.selection; return s.node ? s.node.type.name : (s.empty ? 'caret' : 'range'); });
    await page.evaluate(() => {
      const ed = EditorCore.getEditor();
      let at = -1;
      ed.state.doc.descendants((node, pos) => { if (node.type.name === 'freeFrame' && /Bonjour tout/.test(node.textContent) && at < 0) at = pos; });
      ed.commands.setNodeSelection(at);
    });
    const taken = await selection();
    await page.mouse.click(where.x, where.y); await sleep(250);
    const after = await page.evaluate(() => { const s = EditorCore.getEditor().state.selection; return { kind: s.node ? s.node.type.name : (s.empty ? 'caret' : 'range'), text: s.$from.parent.textContent.slice(0, 12) }; });
    check(tag + 'le cadre de texte pris, un clic dans son texte y pose le curseur (pas une sélection d\'objet, pas le texte d\'en dessous)', taken === 'freeFrame' && after.kind === 'caret' && after.text === 'Bonjour tout', { taken, after });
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

// Le moteur de graphiques que GFS donne arrive en retard : `Extensions.library` ne rend rien aux `lost` premiers appels (`Infinity` : jamais). Un fichier de deux graphiques.
async function coldRun(lost, label) {
  const tag = '[à froid] ';
  console.log('\n=== Import d\'un graphique PowerPoint, ' + label + ' ===');
  const { page, natives } = await openApp(true, 'fr', 'light');
  try {
    await page.evaluate((count) => {
      const real = Extensions.library;
      let calls = 0;
      window.__libraryCalls = () => calls;
      Extensions.library = (id) => { calls += 1; return calls <= count ? null : real(id); };
    }, lost);
    const started = Date.now();
    const result = await page.evaluate(async (source) => {
      const specs = new Function('D', 'return (' + source + ')(D)')(window.ChartDecks);
      await ExportEngines.ensure('pptxImport');
      const imported = await PptxImport.fromBuffer(await window.ChartDecks.deck(specs));
      const tables = imported.report.find(item => item.key === 'chartTables');
      return { drawn: imported.stats.charts.map(model => !!model.drawn), why: imported.stats.charts.map(model => model.tableWhy || ''), tables: tables ? tables.n : 0, said: tables && tables.labels ? tables.labels.map(item => item.text || '') : [], html: /<table/.test(imported.html) };
    }, 'D => [D.PIE, D.PIE]');
    const took = Date.now() - started;
    const calls = await page.evaluate(() => window.__libraryCalls());
    if (Number.isFinite(lost)) {
      check(tag + 'le moteur arrive après la première demande : les DEUX graphiques sont dessinés (le premier ne reste plus en tableau), aucune ligne « remplacé par un cadre » au rapport, le moteur a été redemandé',
        result.drawn.length === 2 && result.drawn.every(Boolean) && result.tables === 0 && !result.html && calls >= 2, { result, calls });
    } else {
      check(tag + 'moteur absent pour de bon : les deux graphiques gardent leur tableau de chiffres (jamais perdus), et le détail du rapport dit pourquoi (la phrase du moteur absent) pour chacun',
        result.drawn.every(model => !model) && result.tables === 2 && result.html && result.why.every(why => why === 'moteur') && result.said.length === 1 && /moteur de graphiques|chart engine/.test(result.said[0]), { result, calls });
      check(tag + 'l\'attente reste bornée : trois essais pour le premier graphique, un seul pour le suivant (moins de 8 secondes en tout)', took < 8000 && calls <= 5, { took, calls });
    }
    check(tag + 'aucune boîte native du navigateur', natives.length === 0, natives);
  } finally { await page.context().close(); }
}

await hostedRun('fr', 'light');
await hostedRun('en', 'dark');
await aloneRun();
await textClickRun();
await coldRun(1, 'le moteur de graphiques arrive en retard (le premier appel ne le trouve pas)');
await coldRun(Infinity, 'le moteur de graphiques absent pour de bon');
await t.finish();
