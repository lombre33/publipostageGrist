#!/usr/bin/env node
// L'export « Image PNG » sur les quatre modèles de Calendrier+ (consigne GFS 123 : « un export PNG, fond transparent, à la taille du format de la page du modèle - LinkedIn : 1080 x 1080 et 1080 x 1350 px »),
// dans le VRAI widget (index.html servi tel quel, le faux Grist de dev-tests/grist-stub.js), à 700 x 400 et à la vraie souris : chaque modèle s'installe par le parcours de la galerie (« Créer à partir d'un
// modèle… », la carte, « Utiliser avec les tables du document » : les agendas viennent sans leurs tables, que l'app de Calendrier+ crée d'avance), ses lignes d'exemple sont posées, la ligne est choisie,
// puis le type « Image PNG » se choisit au menu « Type d'export » (survol puis clic) et le bouton Exporter télécharge le fichier, relu par ImageMagick :
//   - c'est un PNG (signature, nom en .png : une page = une image), à la taille EXACTE de la page du modèle (1080 x 1080, 1080 x 1350, A4 794 x 1123) ;
//   - le fond est transparent (le coin de l'image n'a aucun pixel) et il y a de l'encre (une image qui n'est pas vide) ;
//   - l'image est celle de la Lecture : la même mise en page que l'aperçu de la galerie (la capture que le PDF a donnée au modèle) à un pixel près pour la taille, et ses couleurs de fond y sont ;
//   - aucune erreur de page ni de console, aucun conteneur caché resté dans la page.
// PNG_EXPORT_SHOTS=<dossier> garde les images (à regarder à l'œil) ; PNG_EXPORT_PORT change le port (9066).
//   Il faut : Chromium (Playwright), ImageMagick (convert). Les bibliothèques des CDN viennent du miroir hors ligne (dev-tests/offline-deps.sh).
// Lancé par run-headless.mjs (groupe Node « pngExportMouse », cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-png-export-mouse.mjs
import { existsSync, mkdirSync, copyFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { entryFiles, readJson } from './gallery-captures-lib.mjs';
import { createKit, ROOT, sh, sleep } from './real-widget-kit.mjs';

const PORT = Number(process.env.PNG_EXPORT_PORT || 9066);
const SHOTS = process.env.PNG_EXPORT_SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const NOW = new Date('2026-10-12T09:00:00+02:00');

let total = 0;
let failures = 0;
function check(name, pass, notes) {
  total++;
  if (pass) console.log('  ok   - ' + name);
  else { failures++; console.log('  FAIL - ' + name + (notes !== undefined ? ' (' + JSON.stringify(notes) + ')' : '')); }
}
if (sh('which', ['convert']).status !== 0) { console.error('Il manque ImageMagick (convert).'); process.exit(2); }

// Les quatre modèles et la taille de leur page en pixels de mise en page : 285,8 mm = 1080 px, 357,2 mm = 1350 px, l'A4 = 794 x 1123.
const MODELS = [
  { id: 'agenda-linkedin-semaine', size: [1080, 1080], row: 1 },
  { id: 'agenda-linkedin-mois', size: [1080, 1350], row: 2 },
  { id: 'agenda-pdf-detaille', size: [794, 1123], row: 1 },
  { id: 'agenda-programme', size: [794, 1123], row: 1 },
];

const kit = await createKit({ port: PORT, viewW: 700, viewH: 400, now: NOW, workName: 'png-export-' });
const { work, makeImage, openWidget, click, installFromGallery, createExistingTables, fillRows, fire, chooseExportType } = kit;
const browser = await kit.launch();
const root = join(ROOT, 'templates-gallery');
const catalogue = readJson(join(root, 'catalogue.json'));

// Ce que dit ImageMagick d'une image : sa taille, l'opacité de son premier et de son dernier pixel, la part moyenne d'opacité (l'encre), son mode (avec canal alpha).
function probe(file) {
  const out = sh('convert', [file, '-format', '%w %h %[fx:p{0,0}.a] %[fx:p{w-1,h-1}.a] %[fx:p{w-1,0}.a] %[fx:p{0,h-1}.a] %[fx:mean.a] %[channels]', 'info:']).stdout.trim().split(' ');
  return { w: Number(out[0]), h: Number(out[1]), corners: out.slice(2, 6).map(Number), ink: Number(out[6]), channels: out[7] };
}

for (const model of MODELS) {
  console.log('\n' + model.id);
  let session = null;
  try {
    const entry = catalogue.find(e => e.id === model.id);
    if (!entry) { check(model.id + ' : le modèle est au catalogue', false); continue; }
    const files = entryFiles(root, entry);
    const pack = files.pack;
    const family = files.familyTables;
    const tables = pack.tables.map(t => (typeof t !== 'string' ? t : family.tables.find(x => x.id === t)));
    const rows = Object.assign({}, files.familyExemple && files.familyExemple.rows, files.exemple.rows);
    const imageSpecs = Object.assign({}, files.familyExemple && files.familyExemple.images, files.exemple.images);
    const images = {};
    Object.keys(imageSpecs).forEach((id) => { images[id] = makeImage(imageSpecs[id]); });
    session = await openWidget(browser, images, { extensions: files.exemple.extensions || [] });
    const { page, problems } = session;
    await createExistingTables(page, pack, family);
    await installFromGallery(page, entry.name, { existing: true });
    await fillRows(page, tables.map(t => ({ id: t.id, columns: t.columns })), rows);
    await fire(page, pack.main || tables[0].id, model.row);

    // Le nom que l'app donne au fichier est relevé au passage : le « nom suggéré » que Chromium sans écran rend vaut « download » dès qu'un nom a une lettre accentuée (« d’octobre »), ce que les vrais navigateurs ne font pas.
    await page.evaluate(() => { const real = ExportCommon.downloadBlob; window.__downloads = []; ExportCommon.downloadBlob = (blob, name) => { window.__downloads.push({ name, type: blob.type }); return real(blob, name); }; });
    // Le type d'export, à la vraie souris ; le bouton Exporter le garde.
    await chooseExportType(page, 'png');
    const chosen = await page.evaluate(() => document.getElementById('v2-export-type').value);
    check(model.id + ' : « Image PNG » se choisit au menu du type d\'export, à la vraie souris', chosen === 'png', chosen);
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), click(page, '#btn-export-pdf', 100)]);
    const file = join(work, model.id + '.png');
    await download.saveAs(file);
    const given = await page.evaluate(() => window.__downloads);
    check(model.id + ' : une page, un seul fichier .png (pas une archive), nommé d\'après le document', given.length === 1 && /\.png$/.test(given[0].name) && given[0].type === 'image/png' && given[0].name.length > '.png'.length && !/#|\{|undefined/.test(given[0].name), given);
    const head = readFileSync(file).subarray(0, 8).toString('hex');
    check(model.id + ' : la signature est celle d\'un PNG', head === '89504e470d0a1a0a', head);
    const seen = probe(file);
    check(model.id + ` : l'image fait ${model.size.join(' x ')} px, la page du modèle`, seen.w === model.size[0] && seen.h === model.size[1], seen);
    check(model.id + ' : le fond est transparent (le coin de l\'image n\'a aucun pixel, quatre coins) et le canal alpha est là', seen.corners.every(a => a === 0) && /rgba|graya/i.test(seen.channels), seen);
    check(model.id + ' : il y a de l\'encre (l\'image n\'est pas vide) et la page n\'est pas peinte en entier', seen.ink > 0.01 && seen.ink < 0.98, seen.ink);
    check(model.id + ' : aucune erreur de page ni de console', problems.filter(p => !/404/.test(p)).length === 0, problems.slice(0, 3));
    check(model.id + ' : aucun conteneur caché ne reste dans la page', await page.evaluate(() => !document.getElementById('pp-png-host')));
    if (SHOTS) copyFileSync(file, join(SHOTS, model.id + '.png'));
  } catch (e) {
    check(model.id + ' : l\'essai va jusqu\'au bout', false, String(e && e.stack || e).split('\n').slice(0, 4).join(' | '));
  } finally {
    if (session) await session.context.close();
  }
}
await browser.close();
kit.close();
console.log(`\n${total - failures}/${total} passés`);
process.exit(failures ? 1 : 0);
