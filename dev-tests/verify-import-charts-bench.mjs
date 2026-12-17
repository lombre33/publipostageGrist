#!/usr/bin/env node
// Le banc des graphiques importés : CHAQUE forme de graphique × CHAQUE format de fichier (Word, PowerPoint, Excel, et leurs équivalents libres OpenDocument), dans le VRAI widget hébergé par GFS (simulé par
// dev-tests/gfs-stub.js) avec l'extension « graphique », puis seul (sans GFS), à 700x400. Retour d'Antoine du 17/12 : « il faut un travail EXHAUSTIF pour vérifier que tous les graphiques importés (Excel, Word,
// PowerPoint et équivalents libres) s'importent proprement ». Ce que le banc tient, pour chaque format :
//  - une forme que le module de Grist BI dessine devient UN graphique (le nœud « image » qui porte sa définition et ses chiffres, `data-chart-spec` / `data-chart-data`), dessiné dans l'éditeur (une image PNG avec de l'encre
//    et plusieurs couleurs), à la taille et à la place du fichier (au fil du texte : le texte d'avant, le graphique, le texte d'après), jamais un tableau, jamais un cadre vide ;
//  - une forme que le module refuse garde le tableau de ses chiffres, au même endroit, et le compte rendu le dit (`chartTables`) ;
//  - SEUL (sans GFS), le tableau de chiffres reste, comme avant : rien ne se perd ;
//  - une partie de graphique illisible est comptée « non reprise » (`charts`), le texte autour arrive.
// Lancé par run-headless.mjs (groupe Node « importChartsBench », cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-import-charts-bench.mjs
// IMPORT_CHARTS_SHOTS=<dossier> : enregistre aussi des captures (à relire à l'œil) ; sans lui, rien n'est écrit.
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { start, seedModels } from './gfs-page.mjs';

const SHOTS = process.env.IMPORT_CHARTS_SHOTS || '';
const ONLY = process.env.IMPORT_CHARTS_ONLY || ''; // un seul format (« excel »), pour travailler vite
if (SHOTS) await mkdir(SHOTS, { recursive: true });
const t = await start({ name: 'verify-import-charts-bench', port: Number(process.env.IMPORT_CHARTS_PORT || 9198) });
const { check } = t;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ACTIVE = ['graphique', 'diapositives'];
const SEED = seedModels();

const READ = String.raw`
  window.ChartProbe = {
    // Les nœuds-graphiques que l'éditeur garde, tels qu'il les écrit.
    nodes: () => Array.from(new DOMParser().parseFromString(Editor.getHTML(), 'text/html').querySelectorAll('img[data-chart-spec]')).map(i => ({
      spec: i.getAttribute('data-chart-spec'), data: i.getAttribute('data-chart-data'), scope: i.getAttribute('data-chart-scope'), src: i.hasAttribute('src'), style: i.getAttribute('style') || '', align: i.getAttribute('data-align') || '',
    })),
    tables: () => document.querySelectorAll('.tiptap table').length,
    // La case qui porte un graphique : sa boîte, ses marges, et celle de l'image.
    host: () => {
      const img = document.querySelector('.tiptap td .editor-image-chart-drawn img.editor-image');
      const td = img && img.closest('td');
      if (!td) return null;
      const box = el => { const r = el.getBoundingClientRect(); return { w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 }; };
      const css = getComputedStyle(td);
      const paragraph = td.querySelector('p');
      const offset = { top: Math.round(img.getBoundingClientRect().top - td.getBoundingClientRect().top), left: Math.round(img.getBoundingClientRect().left - td.getBoundingClientRect().left) };
      return { td: box(td), img: box(img), offset, pad: [css.paddingTop, css.paddingRight, css.paddingBottom, css.paddingLeft].join(' '), line: paragraph ? getComputedStyle(paragraph).lineHeight : '', tdAttrs: { colspan: td.getAttribute('colspan'), rowspan: td.getAttribute('rowspan') } };
    },
    // Le texte des blocs de premier niveau, dans l'ordre, avec le genre de chacun : ce qui est avant et après le graphique.
    order: () => Array.from(new DOMParser().parseFromString(Editor.getHTML(), 'text/html').body.children).map(el => (el.querySelector('img[data-chart-spec]') ? 'GRAPHIQUE' : (el.tagName === 'TABLE' ? 'TABLEAU' : el.textContent.trim().slice(0, 20)))).filter(Boolean),
    // Le dessin d'un graphique de l'éditeur : l'adresse de l'image, ses proportions, la part de pixels qui ne sont pas blancs et le nombre de couleurs.
    drawn: async () => {
      const imgs = Array.from(document.querySelectorAll('.tiptap .editor-image-chart-drawn img.editor-image')).filter(i => /^data:image\/png/.test(i.getAttribute('src') || ''));
      const out = [];
      for (const img of imgs) {
        await img.decode().catch(() => {});
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
        const g = canvas.getContext('2d');
        g.drawImage(img, 0, 0);
        const px = g.getImageData(0, 0, canvas.width, canvas.height).data;
        let ink = 0;
        const colors = new Set();
        for (let i = 0; i < px.length; i += 4) { if (px[i] < 245 || px[i + 1] < 245 || px[i + 2] < 245) { ink++; if (colors.size < 60) colors.add((px[i] >> 4) + ',' + (px[i + 1] >> 4) + ',' + (px[i + 2] >> 4)); } }
        const box = img.getBoundingClientRect();
        out.push({ w: img.naturalWidth, h: img.naturalHeight, ink: ink / (canvas.width * canvas.height), colors: colors.size, boxW: Math.round(box.width), boxH: Math.round(box.height) });
      }
      return out;
    },
  };
`;

// Les fichiers de l'essai, fabriqués DANS la page avec les briques des essais d'import (aucun fichier binaire dans le dépôt).
const WORD = String.raw`
  window.WordCharts = (() => {
    const { docx, p } = window.DocxFixtures;
    const { chartXml } = window.ChartParts;
    const pt = n => Math.round(n * 12700);
    const frame = (rid, w, h, { anchor = '', descr = '' } = {}) => '<w:r><w:drawing>' + (anchor ? '<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="0" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="column"><wp:align>right</wp:align></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV>' : '<wp:inline distT="0" distB="0" distL="0" distR="0">')
      + '<wp:extent cx="' + pt(w) + '" cy="' + pt(h) + '"/>' + (anchor ? '<wp:wrapSquare wrapText="bothSides"/>' : '') + '<wp:docPr id="7" name="Graphique 1" descr="' + descr + '"/>'
      + '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="' + rid + '"/></a:graphicData></a:graphic>' + (anchor ? '</wp:anchor>' : '</wp:inline>') + '</w:drawing></w:r>';
    // Un fichier : « Avant », le graphique (dans son propre paragraphe, ou flottant dans le suivant), « Après ».
    const file = async (spec, { anchor = false, broken = false, descr = '' } = {}) => {
      const parts = broken ? {} : { 'word/charts/chart1.xml': chartXml(spec) };
      const body = p('Avant le graphique') + p(frame('rIdChart1', 420, 200, { anchor, descr }) + (anchor ? '<w:r><w:t>Texte qui habille le graphique flottant.</w:t></w:r>' : '')) + p('Après le graphique');
      return docx({ body, parts, docRels: [{ id: 'rIdChart1', type: 'chart', target: 'charts/chart1.xml' }] });
    };
    return { file };
  })();
`;

const OPENDOC = String.raw`
  window.OdfCharts = (() => {
    const { odfChartXml } = window.ChartParts;
    const base64 = text => btoa(unescape(encodeURIComponent(text)));
    const object = '<draw:object xlink:href="./Object 1" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/>';
    // Un texte : « Avant », le graphique (dans son paragraphe, en ligne ou ancré au paragraphe), « Après ».
    const odtFile = async (spec, { anchor = false, broken = false } = {}) => {
      const frame = '<draw:frame draw:name="Object1" text:anchor-type="' + (anchor ? 'paragraph' : 'as-char') + '" svg:width="14.82cm" svg:height="7.056cm">' + object + '<svg:title>Graphique</svg:title></draw:frame>';
      const body = '<text:p>Avant le graphique</text:p><text:p>' + frame + '</text:p><text:p>Après le graphique</text:p>';
      return window.OdtFixtures.odt({ body, parts: broken ? {} : { 'Object 1/content.xml': odfChartXml(spec) } });
    };
    // Une présentation : une diapositive, un graphique de 14 x 7 cm.
    const odpFile = async (spec, { broken = false } = {}) => {
      const F = window.OdpFixtures;
      const frame = '<draw:frame ' + F.place({ x: 2, y: 2, w: 14, h: 7 }) + '>' + object + '</draw:frame>';
      return F.odp({ pages: [F.page('Diapositive 1', frame)], files: broken ? {} : { 'Object 1/content.xml': base64(odfChartXml(spec)) } });
    };
    return { odtFile, odpFile };
  })();
`;

// Les classeurs : un tableau de chiffres en A1:B4 (comme celui d'Antoine), et le graphique ancré sur des cases vides à côté (de D2 à L14 : 8 colonnes de 64 px, 13 lignes de 20 px).
const SHEETS = String.raw`
  window.SheetCharts = (() => {
    const { buildXlsx } = window.GridFixtures;
    const { chartXml } = window.ChartParts;
    const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const XDR = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing';
    const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
    const DATA = [['Domaine', 'Part'], ['Santé', 50], ['Social', 30], ['Éducation', 20]];
    const point = at => '<xdr:col>' + at.col + '</xdr:col><xdr:colOff>' + (at.colOff || 0) + '</xdr:colOff><xdr:row>' + at.row + '</xdr:row><xdr:rowOff>' + (at.rowOff || 0) + '</xdr:rowOff>';
    const frame = (id, rid, name) => '<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="' + id + '" name="' + name + '" descr="Répartition par domaine"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>'
      + '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="' + rid + '"/></a:graphicData></a:graphic></xdr:graphicFrame>';
    const anchored = (at, inner) => at.to
      ? '<xdr:twoCellAnchor><xdr:from>' + point(at.from) + '</xdr:from><xdr:to>' + point(at.to) + '</xdr:to>' + inner + '<xdr:clientData/></xdr:twoCellAnchor>'
      : '<xdr:oneCellAnchor><xdr:from>' + point(at.from) + '</xdr:from><xdr:ext cx="' + at.cx + '" cy="' + at.cy + '"/>' + inner + '<xdr:clientData/></xdr:oneCellAnchor>';
    const D2_L14 = { from: { col: 3, row: 1 }, to: { col: 11, row: 14 } };
    // Sans cache : le graphique n'a que les plages (openpyxl, pandas) ; ses chiffres sont ceux des cases.
    const bare = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="' + A + '"><c:chart><c:plotArea><c:barChart><c:barDir val="col"/><c:grouping val="clustered"/>'
      + '<c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:strRef><c:f>\'Données\'!$B$1</c:f></c:strRef></c:tx><c:cat><c:strRef><c:f>\'Données\'!$A$2:$A$4</c:f></c:strRef></c:cat><c:val><c:numRef><c:f>\'Données\'!$B$2:$B$4</c:f></c:numRef></c:val></c:ser></c:barChart></c:plotArea></c:chart></c:chartSpace>';
    // Un classeur : charts [{ xml, at }] (at : { from, to } ou { from, cx, cy }), rows, merges, rowMeta, cols.
    const file = async ({ charts, rows = DATA, merges, rowMeta, cols = [{ min: 1, max: 3, width: 14 }], name = 'Données', broken = false }) => {
      await ExportCommon.ensureJsZipLoaded();
      const zip = await JSZip.loadAsync(await buildXlsx({ sheets: [{ name, rows, merges, rowMeta, cols }] }));
      const frames = charts.map((chart, i) => anchored(chart.at, frame(i + 2, 'rId' + (i + 1), 'Graphique ' + (i + 1)))).join('');
      zip.file('xl/drawings/drawing1.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="' + XDR + '" xmlns:a="' + A + '" xmlns:r="' + REL + '">' + frames + '</xdr:wsDr>');
      zip.file('xl/drawings/_rels/drawing1.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        + charts.map((_, i) => '<Relationship Id="rId' + (i + 1) + '" Type="' + REL + '/chart" Target="../charts/chart' + (i + 1) + '.xml"/>').join('') + '</Relationships>');
      if (!broken) charts.forEach((chart, i) => zip.file('xl/charts/chart' + (i + 1) + '.xml', chart.xml));
      else charts.forEach((_, i) => zip.file('xl/charts/chart' + (i + 1) + '.xml', '<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart><c:plotArea><c:layout/></c:plotArea></c:chart></c:chartSpace>'));
      zip.file('xl/worksheets/_rels/sheet1.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + REL + '/drawing" Target="../drawings/drawing1.xml"/></Relationships>');
      const types = (await zip.file('[Content_Types].xml').async('string')).replace('</Types>', '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>'
        + charts.map((_, i) => '<Override PartName="/xl/charts/chart' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>').join('') + '</Types>');
      zip.file('[Content_Types].xml', types);
      const sheet = await zip.file('xl/worksheets/sheet1.xml').async('string');
      zip.file('xl/worksheets/sheet1.xml', sheet.replace('</worksheet>', '<drawing r:id="rId1"/></worksheet>'));
      return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
    };
    const specOf = name => (name === 'PIE' ? window.ChartParts.PIE : [...window.ChartParts.FORMS, ...window.ChartParts.REFUSED].find(item => item.name === name).spec);
    // Les classeurs d'un essai : charts [{ name | bare, at }] ; rend les octets.
    const build = options => file(Object.assign({}, options, { charts: options.charts.map(chart => ({ xml: chart.bare ? bare : chartXml(specOf(chart.name)), at: chart.at || D2_L14 })) }));
    // Le résultat de l'import, sans l'éditeur : ce que la grille en reprend et le compte rendu.
    const read = async (options, lang) => {
      const bytes = await build(options);
      const imported = await GridXlsxImport.fromArrayBuffer(bytes.buffer, { lang: lang || 'fr' });
      const grid = new DOMParser().parseFromString(imported.html, 'text/html');
      const cells = Array.from(grid.querySelectorAll('td')).map(td => ({ text: td.textContent.trim(), colspan: Number(td.getAttribute('colspan') || 1), rowspan: Number(td.getAttribute('rowspan') || 1), chart: !!td.querySelector('img[data-chart-spec]') }));
      return { report: imported.report.map(item => item.key + ':' + item.n), figures: imported.figures, rows: imported.rows, cols: imported.cols, cells, html: imported.html };
    };
    // Le geste de la personne : le fichier déposé sur la page ; la grille est dans l'éditeur, la fenêtre du compte rendu est lue sans s'ouvrir.
    const drop = async (options, name) => {
      const bytes = await build(options);
      const told = [];
      const before = Dialogs.notice;
      Dialogs.notice = async (opts) => { told.push(opts); };
      try {
        const transfer = new DataTransfer();
        transfer.items.add(new File([bytes], name || 'classeur.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
        document.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }));
        const start = Date.now();
        while (!document.querySelector('.tiptap table') && Date.now() - start < 30000) await new Promise(r => setTimeout(r, 100));
        await new Promise(r => setTimeout(r, 1500));
      } finally { Dialogs.notice = before; }
      return told;
    };
    // Calc : le même tableau en A1:B4, le graphique de D2 à K14 (8 colonnes de 85 px, 13 lignes de 20 px), dans une case ('cell') ou parmi les formes de la feuille ('shapes'), avec la case de fin que LibreOffice écrit.
    const odsFile = async ({ charts, holder = 'shapes', crossing = false, broken = false, blockedCell = '' }) => {
      const O = window.OdsFixtures;
      const cm = px => (px / 96 * 2.54).toFixed(3) + 'cm';
      const frames = charts.map((chart, i) => {
        const at = chart.at || { end: 'L15', w: 680, h: 260 };
        return '<draw:frame draw:name="Object ' + (i + 1) + '" draw:style-name="gr1" svg:width="' + cm(at.w) + '" svg:height="' + cm(at.h) + '" svg:x="' + cm(255) + '" svg:y="' + cm(20) + '" table:end-cell-address="Données.' + at.end + '" table:end-x="0cm" table:end-y="0cm">'
          + '<draw:object xlink:href="./Object ' + (i + 1) + '" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame>';
      });
      const cellWithFrames = holder === 'cell' ? '<table:table-cell>' + frames.join('') + '</table:table-cell>' : O.blank();
      // Une fusion que le graphique coupe : K2:M4 (le graphique s'arrête à K).
      const merged = crossing ? [O.blank(6), '<table:table-cell table:number-columns-spanned="3" table:number-rows-spanned="3" office:value-type="string"><text:p>Fusion</text:p></table:table-cell>', O.covered(2)] : [];
      const rows = [
        O.row([O.text('Domaine'), O.text('Part')]),
        O.row([O.text('Santé'), O.num('50', 50), O.blank(), cellWithFrames].concat(merged)),
        O.row([O.text('Social'), O.num('30', 30)].concat(crossing ? [O.blank(8), O.covered(3)] : [])),
        O.row([O.text('Éducation'), O.num('20', 20)].concat(crossing ? [O.blank(8), O.covered(3)] : [])),
      ];
      if (blockedCell) rows.push(O.row([O.blank(), O.blank(), O.blank(), O.blank(), O.text(blockedCell)]));
      const extra = holder === 'shapes' ? '<table:shapes>' + frames.join('') + '</table:shapes>' : '';
      const buffer = await O.ods({ sheets: [O.sheet('Données', rows, { extra })] });
      const zip = await JSZip.loadAsync(buffer);
      charts.forEach((chart, i) => zip.file('Object ' + (i + 1) + '/content.xml', broken ? '<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"><office:body><office:text/></office:body></office:document-content>' : window.ChartParts.odfChartXml(specOf(chart.name))));
      return zip.generateAsync({ type: 'arraybuffer', mimeType: 'application/vnd.oasis.opendocument.spreadsheet' });
    };
    const odsRead = async (options, lang) => {
      await ExportEngines.ensure('odsImport');
      const imported = await OdsImport.fromBuffer(await odsFile(options), { lang: lang || 'fr' });
      const grid = new DOMParser().parseFromString(imported.html, 'text/html');
      const cells = Array.from(grid.querySelectorAll('td')).map(td => ({ text: td.textContent.trim(), colspan: Number(td.getAttribute('colspan') || 1), rowspan: Number(td.getAttribute('rowspan') || 1), chart: !!td.querySelector('img[data-chart-spec]') }));
      return { report: imported.report.map(item => item.key + ':' + item.n), figures: imported.figures, rows: imported.rows, cols: imported.cols, cells };
    };
    const odsDrop = async (options, name) => {
      const bytes = await odsFile(options);
      const told = [];
      const before = Dialogs.notice;
      Dialogs.notice = async (opts) => { told.push(opts); };
      try {
        const transfer = new DataTransfer();
        transfer.items.add(new File([bytes], name || 'tableur.ods', { type: 'application/vnd.oasis.opendocument.spreadsheet' }));
        document.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }));
        const start = Date.now();
        while (!document.querySelector('.tiptap table') && Date.now() - start < 30000) await new Promise(r => setTimeout(r, 100));
        await new Promise(r => setTimeout(r, 1500));
      } finally { Dialogs.notice = before; }
      return told;
    };
    return { file, DATA, D2_L14, bare, chartXml, build, read, drop, odsRead, odsDrop };
  })();
`;

async function openApp(hosted, lang = 'fr', colorScheme = 'light') {
  const opened = await t.openPage({ hosted, stub: hosted ? { extensions: ACTIVE } : null, seed: SEED, lang, colorScheme, storage: { pp_autosave_enabled: 'false' } });
  for (const url of ['/dev-tests/scenarios-pptx-import.js', '/dev-tests/scenarios-docx-import.js', '/dev-tests/scenarios-odt-import.js', '/dev-tests/scenarios-odp-import.js', '/dev-tests/scenarios-grid-import.js', '/dev-tests/scenarios-ods-import.js', '/dev-tests/chart-fixtures.js']) await opened.page.addScriptTag({ url });
  await opened.page.evaluate(READ);
  await opened.page.evaluate(WORD);
  await opened.page.evaluate(OPENDOC);
  await opened.page.evaluate(SHEETS);
  if (hosted) await opened.page.evaluate(async () => { await GfsLink.ready; await Extensions.loadAll(); });
  return opened;
}
async function waitDrawn(page, n) {
  await page.waitForFunction(count => document.querySelectorAll('.tiptap .editor-image-chart-drawn img.editor-image[src^="data:image/png"]').length >= count, n, { timeout: 30000 }).catch(() => {});
  await sleep(400);
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
// Les formats de texte (Word, OpenDocument texte) : le graphique est posé au fil du texte, entre « Avant » et « Après ». Les présentations (OpenDocument présentation) : le graphique est un cadre de la diapositive.
const TEXT_FORMATS = {
  Word: { build: 'WordCharts.file', engine: 'docxImport', module: 'DocxImport', floatingAlign: true },
  'OpenDocument texte': { build: 'OdfCharts.odtFile', engine: 'odtImport', module: 'OdtImport', floatingAlign: false },
};
async function importText(page, format, specSource, options) {
  const def = TEXT_FORMATS[format];
  return page.evaluate(async ({ source, opts, build, engine, module }) => {
    const spec = new Function('P', 'return (' + source + ')(P)')(window.ChartParts);
    const buffer = await build.split('.').reduce((holder, key) => holder[key], window)(spec, opts);
    await ExportEngines.ensure(engine);
    const imported = await (0, eval)(module).fromBuffer(buffer);
    await Editor.setHTML(imported.html, null);
    return { report: Array.from(imported.report).map(item => (Array.isArray(item) ? item[0] + ':' + item[1] : item.key + ':' + item.n)), charts: (imported.charts || []).length, drawn: (imported.charts || []).filter(model => model.drawn).length, html: imported.html };
  }, { source: specSource, opts: options || {}, build: def.build, engine: def.engine, module: def.module });
}
const SPEC_OF = name => `P => [...P.FORMS, ...P.REFUSED].find(item => item.name === ${JSON.stringify(name)}).spec`;
const PIE = 'P => P.PIE';
const FLOATING = 'barres groupées';
const BEFORE_AFTER = ['Avant le graphique', 'GRAPHIQUE', 'Après le graphique'];

async function textHosted(format, lang, colorScheme) {
  const tag = `[${format} ${lang} ${colorScheme}] `;
  const def = TEXT_FORMATS[format];
  console.log(`\n=== ${format} : graphiques importés, hébergé par GFS, ${lang === 'fr' ? 'français clair' : 'anglais sombre'} ===`);
  const { page, natives } = await openApp(true, lang, colorScheme);
  try {
    // 1) Le camembert d'Antoine, au fil du texte.
    const first = await importText(page, format, PIE, { descr: 'Répartition par domaine' });
    check(tag + 'le camembert est repris comme UN graphique dessiné par le module (aucun tableau), les couleurs de chaque part non reprises sont dites (`chartColors`), le graphique n\'est plus « non repris »',
      first.charts === 1 && first.drawn === 1 && !/<table/.test(first.html) && first.report.includes('chartColors:1') && !first.report.some(line => /^(charts|chartTables):/.test(line)), first);
    await waitDrawn(page, 1);
    const order = await page.evaluate(() => window.ChartProbe.order());
    check(tag + 'le graphique est à sa place, entre le texte d\'avant et le texte d\'après', JSON.stringify(order) === JSON.stringify(BEFORE_AFTER), order);
    const nodes = await page.evaluate(() => window.ChartProbe.nodes());
    check(tag + 'l\'éditeur garde UN nœud-graphique : définition version 2 (secteurs), chiffres littéraux (3 lignes), portée « toute la table », sans image dans le modèle, à la taille du fichier (560 x 267 px)',
      nodes.length === 1 && !nodes[0].src && nodes[0].scope === 'all' && (() => { const spec = JSON.parse(nodes[0].spec); const figures = JSON.parse(nodes[0].data); return spec.v === 2 && spec.type === 'pie' && figures.lignes.length === 3; })() && /width: 560(\.\d+)?px; height: 26[67](\.\d+)?px/.test(nodes[0].style), nodes);
    const drawn = await page.evaluate(() => window.ChartProbe.drawn());
    check(tag + 'le dessin est dans le cadre : une image PNG avec de l\'encre et plusieurs couleurs, aux proportions de la boîte du fichier',
      drawn.length === 1 && drawn[0].ink > 0.08 && drawn[0].colors >= 4 && Math.abs(drawn[0].boxW / drawn[0].boxH - 560 / 266.67) < 0.05, drawn);
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `${format.replace(/ /g, '-')}-${lang}-${colorScheme}-camembert.png`) });
    // Un aller-retour de l'éditeur ne change rien.
    const again = await page.evaluate(async () => { const before = window.ChartProbe.nodes(); Editor.setHTML(Editor.getHTML(), null); await new Promise(r => setTimeout(r, 300)); return { before, after: window.ChartProbe.nodes() }; });
    check(tag + 'réécrit puis relu, le nœud est identique', JSON.stringify(again.before) === JSON.stringify(again.after) && again.after.length === 1, again);
    // La Lecture et les exports dessinent le même graphique.
    const reading = await page.evaluate(async () => {
      const doc = new DOMParser().parseFromString(Editor.getHTML(), 'text/html');
      const img = doc.querySelector('img[data-chart-spec]');
      await ChartEntry.resolveImage(img, 'PpDepart', { id: 1 });
      return { src: (img.getAttribute('src') || '').slice(0, 22), office: img.hasAttribute('data-chart-office') };
    });
    check(tag + 'la Lecture et les exports : le graphique se dessine (image PNG) et porte son modèle d\'Office', reading.src === 'data:image/png;base64,' && reading.office, reading);

    // 2) Chaque forme que le module dessine devient un graphique ; chaque forme qu'il refuse garde son tableau, au même endroit.
    const forms = await page.evaluate(() => ({ drawn: window.ChartParts.FORMS.map(item => item.name), refused: window.ChartParts.REFUSED.map(item => item.name) }));
    for (const name of forms.drawn) {
      const result = await importText(page, format, SPEC_OF(name));
      await waitDrawn(page, 1);
      const shown = await page.evaluate(() => window.ChartProbe.drawn());
      const orderNow = await page.evaluate(() => window.ChartProbe.order());
      check(tag + `forme « ${name} » : un graphique dessiné (encre, plusieurs couleurs), pas de tableau, entre les deux textes`,
        result.drawn === 1 && !/<table/.test(result.html) && shown.length === 1 && shown[0].ink > 0.01 && shown[0].colors >= 2 && orderNow.join('|') === BEFORE_AFTER.join('|'), { result: result.report, shown, orderNow });
    }
    for (const name of forms.refused) {
      const result = await importText(page, format, SPEC_OF(name));
      await sleep(300);
      const nodesNow = await page.evaluate(() => window.ChartProbe.nodes());
      const orderNow = await page.evaluate(() => window.ChartProbe.order());
      check(tag + `forme « ${name} » : le module ne la dessine pas, le tableau de chiffres prend sa place entre les deux textes et le compte rendu le dit`,
        result.drawn === 0 && nodesNow.length === 0 && /<table/.test(result.html) && result.report.includes('chartTables:1') && orderNow[0] === 'Avant le graphique' && orderNow.includes('TABLEAU') && orderNow[orderNow.length - 1] === 'Après le graphique', { report: result.report, orderNow });
    }

    // 3) Un graphique ancré hors du fil du texte : il reste un graphique ; chez Word, l'habillage carré le fait flotter à droite, comme une image.
    const floating = await importText(page, format, SPEC_OF(FLOATING), { anchor: true });
    await waitDrawn(page, 1);
    const floatNodes = await page.evaluate(() => window.ChartProbe.nodes());
    check(tag + (def.floatingAlign ? 'un graphique flottant (habillage carré, à droite) reste un graphique, flotte à droite du texte qui l\'habille' : 'un graphique ancré au paragraphe reste un graphique, posé dans le texte et compté (`floatingImages`)'),
      floating.drawn === 1 && floatNodes.length === 1 && (def.floatingAlign ? floatNodes[0].align === 'right' : floating.report.includes('floatingImages:1')), { floating: floating.report, floatNodes });

    // 4) Une partie de graphique absente du fichier : le texte arrive, le graphique n'est pas inventé.
    const broken = await importText(page, format, SPEC_OF(FLOATING), { broken: true });
    const brokenOrder = await page.evaluate(() => window.ChartProbe.order());
    check(tag + 'un graphique dont la partie manque dans le fichier n\'est pas repris (compté), le texte autour arrive', broken.drawn === 0 && !/<table/.test(broken.html) && broken.report.some(line => /^(charts|shapes):1$/.test(line)) && brokenOrder.includes('Avant le graphique') && brokenOrder.includes('Après le graphique'), { report: broken.report, brokenOrder });
    check(tag + 'aucune boîte native du navigateur', natives.length === 0, natives);
  } finally {
    await page.context().close();
  }
}

async function textAlone(format) {
  console.log(`\n=== ${format} : graphiques importés, widget seul (sans GFS) ===`);
  const { page } = await openApp(false);
  try {
    const result = await importText(page, format, PIE, {});
    const order = await page.evaluate(() => window.ChartProbe.order());
    check(`[${format} seul] sans GFS le module n'existe pas : le camembert reste un tableau de chiffres entre les deux textes, compté « remplacé par un tableau », aucun nœud-graphique`,
      result.drawn === 0 && /<table/.test(result.html) && result.report.includes('chartTables:1') && !result.report.some(line => line.startsWith('charts:')) && order[0] === 'Avant le graphique' && order.includes('TABLEAU') && order[order.length - 1] === 'Après le graphique', { result: result.report, order });
  } finally {
    await page.context().close();
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
// OpenDocument présentation : le graphique est un cadre de la diapositive, à sa place et à sa taille.
async function importSlide(page, specSource, options) {
  return page.evaluate(async ({ source, opts }) => {
    const spec = new Function('P', 'return (' + source + ')(P)')(window.ChartParts);
    const buffer = await window.OdfCharts.odpFile(spec, opts);
    await ExportEngines.ensure('odpImport');
    const imported = await OdpImport.fromBuffer(buffer);
    await Editor.setHTML(imported.html, null);
    return { report: Array.from(imported.report).map(item => (Array.isArray(item) ? item[0] + ':' + item[1] : item.key + ':' + item.n)), charts: (imported.stats.charts || []).length, drawn: (imported.stats.charts || []).filter(model => model.drawn).length, html: imported.html };
  }, { source: specSource, opts: options || {} });
}
async function slideHosted(lang, colorScheme) {
  const tag = `[OpenDocument présentation ${lang} ${colorScheme}] `;
  console.log(`\n=== OpenDocument présentation : graphiques importés, hébergé par GFS, ${lang === 'fr' ? 'français clair' : 'anglais sombre'} ===`);
  const { page, natives } = await openApp(true, lang, colorScheme);
  try {
    const first = await importSlide(page, PIE);
    check(tag + 'le camembert est repris comme UN graphique dessiné par le module (aucun tableau), les couleurs de chaque part non reprises sont dites',
      first.charts === 1 && first.drawn === 1 && !/<table/.test(first.html) && first.report.includes('chartColors:1') && !first.report.some(line => /^(charts|chartTables):/.test(line)), first);
    await waitDrawn(page, 1);
    const nodes = await page.evaluate(() => window.ChartProbe.nodes());
    check(tag + 'l\'éditeur garde UN nœud-graphique (définition version 2, secteurs, trois lignes de chiffres, portée « toute la table »)',
      nodes.length === 1 && !nodes[0].src && nodes[0].scope === 'all' && (() => { const spec = JSON.parse(nodes[0].spec); const figures = JSON.parse(nodes[0].data); return spec.v === 2 && spec.type === 'pie' && figures.lignes.length === 3; })(), nodes);
    const drawn = await page.evaluate(() => window.ChartProbe.drawn());
    check(tag + 'le dessin est dans la diapositive : une image PNG avec de l\'encre et plusieurs couleurs, aux proportions du cadre (14 x 7 cm)', drawn.length === 1 && drawn[0].ink > 0.08 && drawn[0].colors >= 4 && Math.abs(drawn[0].boxW / drawn[0].boxH - 2) < 0.1, drawn);
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `odp-${lang}-${colorScheme}-camembert.png`) });
    const forms = await page.evaluate(() => ({ drawn: window.ChartParts.FORMS.map(item => item.name), refused: window.ChartParts.REFUSED.map(item => item.name) }));
    for (const name of forms.drawn) {
      const result = await importSlide(page, SPEC_OF(name));
      await waitDrawn(page, 1);
      const shown = await page.evaluate(() => window.ChartProbe.drawn());
      check(tag + `forme « ${name} » : un graphique dessiné (encre, plusieurs couleurs), pas de tableau`, result.drawn === 1 && !/<table/.test(result.html) && shown.length === 1 && shown[0].ink > 0.01 && shown[0].colors >= 2, { result: result.report, shown });
    }
    for (const name of forms.refused) {
      const result = await importSlide(page, SPEC_OF(name));
      await sleep(300);
      const nodesNow = await page.evaluate(() => window.ChartProbe.nodes());
      check(tag + `forme « ${name} » : le module ne la dessine pas, le tableau de chiffres reste dans un cadre et le compte rendu le dit`, result.drawn === 0 && nodesNow.length === 0 && /<table/.test(result.html) && result.report.includes('chartTables:1'), { report: result.report });
    }
    const broken = await importSlide(page, SPEC_OF(FLOATING), { broken: true });
    check(tag + 'un graphique dont la partie manque dans le fichier est compté comme un objet incorporé non repris, rien d\'inventé', broken.drawn === 0 && !/<table/.test(broken.html) && broken.report.includes('embedded:1'), broken.report);
    check(tag + 'aucune boîte native du navigateur', natives.length === 0, natives);
  } finally {
    await page.context().close();
  }
}
async function slideAlone() {
  console.log('\n=== OpenDocument présentation : graphiques importés, widget seul (sans GFS) ===');
  const { page } = await openApp(false);
  try {
    const result = await importSlide(page, PIE);
    check('[OpenDocument présentation seul] sans GFS le module n\'existe pas : le camembert reste un tableau de chiffres dans un cadre, compté, aucun nœud-graphique', result.drawn === 0 && /<table/.test(result.html) && result.report.includes('chartTables:1') && !result.report.some(line => line.startsWith('charts:')), result.report);
  } finally {
    await page.context().close();
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
// Excel : la Grille n'a pas de couche d'objets ; un graphique est posé SUR LES CASES QU'IL RECOUVRE (choix d'Antoine du 17/12) : vides, elles fusionnent en une case qui porte le graphique, à sa place et à sa taille ;
// sinon ses chiffres vont au compte rendu.
const readSheet = (page, options, lang) => page.evaluate(({ options: opts, lang: language }) => window.SheetCharts.read(opts, language), { options, lang });
const FIGURES = /Santé \| 50/;
async function excelHosted(lang, colorScheme) {
  const tag = `[Excel ${lang} ${colorScheme}] `;
  console.log(`\n=== Excel : graphiques importés dans la Grille, hébergé par GFS, ${lang === 'fr' ? 'français clair' : 'anglais sombre'} ===`);
  const { page, natives } = await openApp(true, lang, colorScheme);
  try {
    // 1) Le camembert, sur les cases vides à côté du tableau.
    const pie = await readSheet(page, { charts: [{ name: 'PIE' }] }, lang);
    const host = pie.cells.find(cell => cell.chart);
    check(tag + 'le camembert est posé sur les cases qu\'il recouvre (D2 à K14) : UNE case fusionnée de 8 colonnes et 13 lignes qui porte le graphique, le tableau A1:B4 est intact, rien dans le compte rendu sauf les couleurs de parts',
      !!host && host.colspan === 8 && host.rowspan === 13 && pie.cells.filter(cell => cell.chart).length === 1 && pie.cells.some(cell => cell.text === 'Santé') && pie.cells.some(cell => cell.text === 'Éducation')
      && JSON.stringify(pie.report) === JSON.stringify(['chartColors:1']) && !pie.figures.length, { cells: pie.cells.filter(cell => cell.chart || cell.text), report: pie.report });
    const told = await page.evaluate(() => window.SheetCharts.drop({ charts: [{ name: 'PIE' }] }, 'camembert.xlsx'));
    await waitDrawn(page, 1);
    const nodes = await page.evaluate(() => window.ChartProbe.nodes());
    const drawn = await page.evaluate(() => window.ChartProbe.drawn());
    check(tag + 'déposé sur la page, le classeur ouvre une grille dont la case fusionnée porte UN nœud-graphique (définition version 2, secteurs, trois lignes de chiffres, portée « toute la table »)',
      nodes.length === 1 && !nodes[0].src && nodes[0].scope === 'all' && (() => { const spec = JSON.parse(nodes[0].spec); const figures = JSON.parse(nodes[0].data); return spec.v === 2 && spec.type === 'pie' && figures.lignes.length === 3; })(), nodes);
    const hostBox = await page.evaluate(() => window.ChartProbe.host());
    check(tag + 'le dessin est dans la case : une image PNG avec de l\'encre et plusieurs couleurs, à la taille du graphique du fichier (512 x 260 px, ramené à la largeur de la case : mêmes proportions), en haut à gauche de la case fusionnée',
      drawn.length === 1 && drawn[0].ink > 0.05 && drawn[0].colors >= 4 && drawn[0].boxW >= 494 && drawn[0].boxW <= 512 && Math.abs(drawn[0].boxW / drawn[0].boxH - 512 / 260) < 0.03 && !!hostBox && hostBox.offset.top <= 8 && hostBox.offset.left <= 8, { drawn, hostBox });
    check(tag + 'le compte rendu ne dit que les couleurs de parts (une seule fenêtre, aucun chiffre à redire)', told.length === 1 && /couleurs du module|module’s colors/.test(told[0].message) && !FIGURES.test(told[0].message), told.map(item => item.message));
    // 2) Chaque forme que le module dessine est posée de la même façon ; chaque forme qu'il refuse n'est pas posée et ses chiffres vont au compte rendu.
    const forms = await page.evaluate(() => ({ drawn: window.ChartParts.FORMS.map(item => item.name), refused: window.ChartParts.REFUSED.map(item => item.name) }));
    for (const name of forms.drawn) {
      await page.evaluate(options => window.SheetCharts.drop(options, 'forme.xlsx'), { charts: [{ name }] });
      await waitDrawn(page, 1);
      const shown = await page.evaluate(() => window.ChartProbe.drawn());
      const hostNow = await page.evaluate(() => window.ChartProbe.host());
      check(tag + `forme « ${name} » : un graphique dessiné (encre, plusieurs couleurs) dans la case fusionnée de 8 colonnes et 13 lignes`,
        shown.length === 1 && shown[0].ink > 0.01 && shown[0].colors >= 2 && !!hostNow && hostNow.tdAttrs.colspan === '8' && hostNow.tdAttrs.rowspan === '13', { shown, hostNow });
    }
    for (const name of forms.refused) {
      const read = await readSheet(page, { charts: [{ name }] }, lang);
      check(tag + `forme « ${name} » : le module ne la dessine pas, elle n'est pas posée (aucune case fusionnée, le tableau est intact), le compte rendu le dit et redit ses chiffres`,
        !read.cells.some(cell => cell.chart) && read.cells.every(cell => cell.colspan === 1 && cell.rowspan === 1) && read.report.includes('chartTables:1') && read.figures.length === 1 && read.figures[0].sheet === 'Données' && /\|/.test(read.figures[0].text), { report: read.report, figures: read.figures });
    }
    const refusedTold = await page.evaluate(options => window.SheetCharts.drop(options, 'refuse.xlsx'), { charts: [{ name: forms.refused[0] }] });
    check(tag + 'la fenêtre du compte rendu dit le graphique non posé et redit ses chiffres (le nom de la feuille, les séries et les valeurs)', refusedTold.length === 1 && /chartTables|non posé|not placed/.test(refusedTold[0].message) && /Données/.test(refusedTold[0].message) && /\d/.test(refusedTold[0].message), refusedTold.map(item => item.message));

    // 3) Des cases qui ne sont pas vides, une fusion coupée, un autre graphique : rien ne disparaît, le graphique n'est pas posé et ses chiffres vont au compte rendu.
    const occupied = await readSheet(page, { charts: [{ name: 'PIE', at: { from: { col: 0, row: 1 }, to: { col: 5, row: 6 } } }] }, lang);
    check(tag + 'un graphique posé sur des cases qui ont une valeur (A2:E6, le tableau y est) n\'est pas posé : le tableau reste tel quel, ses chiffres vont au compte rendu',
      !occupied.cells.some(cell => cell.chart) && occupied.cells.some(cell => cell.text === 'Santé') && occupied.report.includes('chartTables:1') && occupied.figures.length === 1, { report: occupied.report, cells: occupied.cells.filter(cell => cell.text) });
    const crossing = await readSheet(page, { charts: [{ name: 'PIE' }], merges: ['K2:M4'] }, lang);
    check(tag + 'une fusion que le graphique coupe (K2:M4, il s\'arrête à K) l\'empêche : il n\'est pas posé, la fusion reste, ses chiffres vont au compte rendu',
      !crossing.cells.some(cell => cell.chart) && crossing.cells.some(cell => cell.colspan === 3 && cell.rowspan === 3) && crossing.report.includes('chartTables:1'), { report: crossing.report });
    const inside = await readSheet(page, { charts: [{ name: 'PIE' }], merges: ['E3:F4'] }, lang);
    const insideHost = inside.cells.find(cell => cell.chart);
    check(tag + 'une fusion vide que le graphique recouvre en entier (E3:F4) s\'efface devant lui : une seule case fusionnée, celle du graphique',
      !!insideHost && insideHost.colspan === 8 && insideHost.rowspan === 13 && !inside.cells.some(cell => !cell.chart && (cell.colspan > 1 || cell.rowspan > 1)), { cells: inside.cells.filter(cell => cell.colspan > 1 || cell.rowspan > 1) });
    const overlap = await readSheet(page, { charts: [{ name: 'PIE' }, { name: forms.drawn[0], at: { from: { col: 6, row: 5 }, to: { col: 12, row: 16 } } }] }, lang);
    check(tag + 'deux graphiques qui se recouvrent : le premier (dans l\'ordre de la feuille) est posé, le second n\'est pas posé et ses chiffres vont au compte rendu',
      overlap.cells.filter(cell => cell.chart).length === 1 && overlap.report.includes('chartTables:1') && overlap.figures.length === 1, { report: overlap.report });
    const two = await readSheet(page, { charts: [{ name: 'PIE' }, { name: forms.drawn[0], at: { from: { col: 3, row: 16 }, to: { col: 11, row: 28 } } }] }, lang);
    check(tag + 'deux graphiques l\'un sous l\'autre : chacun a sa case fusionnée (la feuille s\'agrandit jusqu\'à la ligne 28)', two.cells.filter(cell => cell.chart).length === 2 && two.rows === 28 && !two.report.includes('chartTables:1'), { rows: two.rows, report: two.report });

    // 4) Un classeur qui n'a que le graphique : une grille, pas « classeur vide » ; un graphique ancré par sa taille (oneCellAnchor) ; sans cache (openpyxl) : les chiffres sont ceux des cases.
    const alone = await readSheet(page, { charts: [{ name: 'PIE' }], rows: [[]] }, lang);
    check(tag + 'un classeur sans une seule valeur, avec un graphique : la grille s\'ouvre (aucune erreur « vide »), D2 à K14 fusionnées', alone.cells.filter(cell => cell.chart).length === 1 && alone.rows >= 14, { rows: alone.rows, cols: alone.cols });
    const one = await readSheet(page, { charts: [{ name: 'PIE', at: { from: { col: 3, row: 1 }, cx: 512 * 9525, cy: 260 * 9525 } }] }, lang);
    const oneHost = one.cells.find(cell => cell.chart);
    check(tag + 'un graphique ancré à une case et à une taille (oneCellAnchor, 512 x 260 px) recouvre les mêmes cases', !!oneHost && oneHost.colspan === 8 && oneHost.rowspan === 13, { oneHost });
    const bare = await readSheet(page, { charts: [{ bare: true, at: { from: { col: 3, row: 1 }, to: { col: 11, row: 14 } } }] }, lang);
    check(tag + 'un graphique sans chiffres en cache (écrit par openpyxl ou pandas) est lu dans les cases du classeur (nom de feuille avec accent et apostrophes) et posé', bare.cells.filter(cell => cell.chart).length === 1 && !bare.report.includes('charts:1'), { report: bare.report });
    await page.evaluate(options => window.SheetCharts.drop(options, 'sans-cache.xlsx'), { charts: [{ bare: true }] });
    await waitDrawn(page, 1);
    const bareNodes = await page.evaluate(() => window.ChartProbe.nodes());
    const bareFigures = bareNodes.length === 1 ? JSON.parse(bareNodes[0].data).lignes : [];
    check(tag + 'les chiffres du graphique sans cache sont ceux des cases (Santé 50, Social 30, Éducation 20)', bareFigures.length === 3 && JSON.stringify(bareFigures).includes('50') && JSON.stringify(bareFigures).includes('Santé'), bareFigures);
    const broken = await readSheet(page, { charts: [{ name: 'PIE' }], broken: true }, lang);
    check(tag + 'un graphique dont la partie n\'a aucun chiffre lisible est compté « non repris » (charts), la feuille arrive', !broken.cells.some(cell => cell.chart) && broken.report.includes('charts:1') && broken.cells.some(cell => cell.text === 'Santé'), broken.report);
    const hidden = await readSheet(page, { charts: [{ name: 'PIE' }], rows: [['Domaine', 'Part'], ['Santé', 50], ['Social', 30], ['Éducation', 20], [], []], rowMeta: { 5: { hidden: true }, 6: { hidden: true } } }, lang);
    const hiddenHost = hidden.cells.find(cell => cell.chart);
    check(tag + 'deux lignes masquées sous le graphique : il est posé sur les onze lignes qui restent visibles', !!hiddenHost && hiddenHost.colspan === 8 && hiddenHost.rowspan === 11, { hiddenHost });

    // 5) La Lecture et les exports dessinent le même graphique.
    await page.evaluate(options => window.SheetCharts.drop(options, 'lecture.xlsx'), { charts: [{ name: 'PIE' }] });
    await waitDrawn(page, 1);
    const reading = await page.evaluate(async () => {
      const doc = new DOMParser().parseFromString(Editor.getHTML(), 'text/html');
      const img = doc.querySelector('img[data-chart-spec]');
      await ChartEntry.resolveImage(img, 'PpDepart', { id: 1 });
      return { src: (img.getAttribute('src') || '').slice(0, 22), office: img.hasAttribute('data-chart-office') };
    });
    check(tag + 'la Lecture et les exports : le graphique de la case se dessine (image PNG) et porte son modèle d\'Office', reading.src === 'data:image/png;base64,' && reading.office, reading);
    check(tag + 'aucune boîte native du navigateur', natives.length === 0, natives);
    if (SHOTS) {
      await page.setViewportSize({ width: 1100, height: 760 });
      await sleep(600);
      await page.screenshot({ path: join(SHOTS, `excel-${lang}-${colorScheme}-camembert.png`) });
      await page.setViewportSize({ width: 700, height: 400 });
    }
  } finally {
    await page.context().close();
  }
}

const readCalc = (page, options, lang) => page.evaluate(({ options: opts, lang: language }) => window.SheetCharts.odsRead(opts, language), { options, lang });
async function calcHosted(lang, colorScheme) {
  const tag = `[Calc ${lang} ${colorScheme}] `;
  console.log(`\n=== OpenDocument tableur (Calc) : graphiques importés dans la Grille, hébergé par GFS, ${lang === 'fr' ? 'français clair' : 'anglais sombre'} ===`);
  const { page, natives } = await openApp(true, lang, colorScheme);
  try {
    for (const holder of ['shapes', 'cell']) {
      const pie = await readCalc(page, { charts: [{ name: 'PIE' }], holder }, lang);
      const host = pie.cells.find(cell => cell.chart);
      check(tag + `le camembert (cadre ${holder === 'cell' ? 'dans la case D2' : 'parmi les formes de la feuille'}) est posé sur les cases qu'il recouvre (D2 à K14) : UNE case fusionnée de 8 colonnes et 13 lignes qui porte le graphique, le tableau est intact, le compte rendu ne dit que les couleurs de parts`,
        !!host && host.colspan === 8 && host.rowspan === 13 && pie.cells.filter(cell => cell.chart).length === 1 && pie.cells.some(cell => cell.text === 'Santé') && JSON.stringify(pie.report) === JSON.stringify(['chartColors:1']) && !pie.figures.length, { cells: pie.cells.filter(cell => cell.chart || cell.text), report: pie.report });
    }
    const told = await page.evaluate(() => window.SheetCharts.odsDrop({ charts: [{ name: 'PIE' }] }, 'camembert.ods'));
    await waitDrawn(page, 1);
    const nodes = await page.evaluate(() => window.ChartProbe.nodes());
    const drawn = await page.evaluate(() => window.ChartProbe.drawn());
    const hostBox = await page.evaluate(() => window.ChartProbe.host());
    check(tag + 'déposé sur la page, le tableur ouvre une grille dont la case fusionnée porte UN nœud-graphique (secteurs, trois lignes de chiffres), dessiné (encre, plusieurs couleurs), en haut à gauche de la case',
      nodes.length === 1 && !nodes[0].src && (() => { const spec = JSON.parse(nodes[0].spec); return spec.v === 2 && spec.type === 'pie' && JSON.parse(nodes[0].data).lignes.length === 3; })()
      && drawn.length === 1 && drawn[0].ink > 0.05 && drawn[0].colors >= 4 && Math.abs(drawn[0].boxW / drawn[0].boxH - 680 / 260) < 0.05 && !!hostBox && hostBox.offset.top <= 8 && hostBox.offset.left <= 8, { nodes: nodes.length, drawn, hostBox });
    check(tag + 'une seule fenêtre de compte rendu, qui ne dit que les couleurs de parts', told.length === 1 && /couleurs du module|module’s colors/.test(told[0].message), told.map(item => item.message));
    if (SHOTS) {
      await page.setViewportSize({ width: 1100, height: 760 });
      await sleep(600);
      await page.screenshot({ path: join(SHOTS, `calc-${lang}-${colorScheme}-camembert.png`) });
      await page.setViewportSize({ width: 700, height: 400 });
    }
    const forms = await page.evaluate(() => ({ drawn: window.ChartParts.FORMS.map(item => item.name), refused: window.ChartParts.REFUSED.map(item => item.name) }));
    for (const name of forms.drawn) {
      await page.evaluate(options => window.SheetCharts.odsDrop(options, 'forme.ods'), { charts: [{ name }] });
      await waitDrawn(page, 1);
      const shown = await page.evaluate(() => window.ChartProbe.drawn());
      const hostNow = await page.evaluate(() => window.ChartProbe.host());
      check(tag + `forme « ${name} » : un graphique dessiné (encre, plusieurs couleurs) dans la case fusionnée de 8 colonnes et 13 lignes`, shown.length === 1 && shown[0].ink > 0.01 && shown[0].colors >= 2 && !!hostNow && hostNow.tdAttrs.colspan === '8' && hostNow.tdAttrs.rowspan === '13', { shown, hostNow });
    }
    for (const name of forms.refused) {
      const read = await readCalc(page, { charts: [{ name }] }, lang);
      check(tag + `forme « ${name} » : le module ne la dessine pas, elle n'est pas posée (aucune fusion), le compte rendu le dit et redit ses chiffres`,
        !read.cells.some(cell => cell.chart) && read.cells.every(cell => cell.colspan === 1 && cell.rowspan === 1) && read.report.includes('chartTables:1') && read.figures.length === 1 && read.figures[0].sheet === 'Données' && /\|/.test(read.figures[0].text), { report: read.report, figures: read.figures });
    }
    const occupied = await readCalc(page, { charts: [{ name: 'PIE' }], blockedCell: 'Gêneur' }, lang);
    check(tag + 'une case qui a une valeur sous le graphique (E5) l\'empêche : il n\'est pas posé, la valeur reste, ses chiffres vont au compte rendu', !occupied.cells.some(cell => cell.chart) && occupied.cells.some(cell => cell.text === 'Gêneur') && occupied.report.includes('chartTables:1') && occupied.figures.length === 1, { report: occupied.report });
    const crossing = await readCalc(page, { charts: [{ name: 'PIE' }], crossing: true }, lang);
    check(tag + 'une fusion que le graphique coupe (K2:M4, il s\'arrête à K) l\'empêche : il n\'est pas posé, la fusion reste, ses chiffres vont au compte rendu',
      !crossing.cells.some(cell => cell.chart) && crossing.cells.some(cell => cell.colspan === 3 && cell.rowspan === 3) && crossing.report.includes('chartTables:1') && crossing.figures.length === 1, { report: crossing.report });
    const broken = await readCalc(page, { charts: [{ name: 'PIE' }], broken: true }, lang);
    check(tag + 'un objet dont le contenu n\'est pas un graphique lisible est compté « non repris » (charts), la feuille arrive', !broken.cells.some(cell => cell.chart) && broken.report.includes('charts:1') && broken.cells.some(cell => cell.text === 'Santé'), broken.report);
    check(tag + 'aucune boîte native du navigateur', natives.length === 0, natives);
  } finally {
    await page.context().close();
  }
}
async function calcAlone() {
  console.log('\n=== OpenDocument tableur (Calc) : graphiques importés dans la Grille, widget seul (sans GFS) ===');
  const { page } = await openApp(false);
  try {
    const read = await readCalc(page, { charts: [{ name: 'PIE' }] }, 'fr');
    check('[Calc seul] sans GFS le module n\'existe pas : le camembert n\'est pas posé, le tableau est intact, le compte rendu le dit et redit ses chiffres', !read.cells.some(cell => cell.chart) && read.cells.some(cell => cell.text === 'Santé') && read.report.includes('chartTables:1') && !read.report.some(line => line.startsWith('charts:')) && read.figures.length === 1, { report: read.report, figures: read.figures });
  } finally {
    await page.context().close();
  }
}

async function excelAlone() {
  console.log('\n=== Excel : graphiques importés dans la Grille, widget seul (sans GFS) ===');
  const { page } = await openApp(false);
  try {
    const read = await readSheet(page, { charts: [{ name: 'PIE' }] }, 'fr');
    check('[Excel seul] sans GFS le module n\'existe pas : le camembert n\'est pas posé, le tableau A1:B4 est intact, le compte rendu le dit et redit ses chiffres', !read.cells.some(cell => cell.chart) && read.cells.some(cell => cell.text === 'Santé') && read.report.includes('chartTables:1') && !read.report.some(line => line.startsWith('charts:')) && read.figures.length === 1, { report: read.report, figures: read.figures });
  } finally {
    await page.context().close();
  }
}

if (!ONLY || ONLY === 'excel') {
  await excelHosted('fr', 'light');
  await excelHosted('en', 'dark');
  await excelAlone();
}
if (!ONLY || ONLY === 'calc') {
  await calcHosted('fr', 'light');
  await calcHosted('en', 'dark');
  await calcAlone();
}
for (const format of ONLY ? [] : Object.keys(TEXT_FORMATS)) {
  await textHosted(format, 'fr', 'light');
  await textHosted(format, 'en', 'dark');
  await textAlone(format);
}
if (!ONLY) {
  await slideHosted('fr', 'light');
  await slideHosted('en', 'dark');
  await slideAlone();
}
await t.finish();
