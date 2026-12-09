#!/usr/bin/env node
// Les exports SANS ligne choisie dans Grist, dans le VRAI widget (demande d'Antoine du 2026-12-09 : « possible de retirer ce blocage ? maintenant que nos outils ne sont plus juste du publipostage
// mais un vrai drive, il y a plein de moments où il n'y a pas de ligne à sélectionner car pas de variable dans le document » - la fenêtre du navigateur « Cette page annonce : Aucune ligne n'est
// sélectionnée. Cliquez sur une ligne dans Grist, puis exportez en PDF. »), à la vraie souris, à 700x400, hébergé par GFS (dev-tests/gfs-stub.js), la table de la page SANS aucune ligne, en français
// clair puis en anglais sombre (js/main-export.js:runRecordExport, onCreateEmail ; js/main.js:currentDocumentHtml) :
//  1) UN DOCUMENT SANS VARIABLE : le vrai clic sur « Exporter » télécharge le PDF (relu : %PDF, le texte du document y est ; hébergé par GFS, le nom du fichier est celui que l'hôte reçoit, pas vérifié ici) - aucune boîte native du navigateur (alert, confirm, prompt), aucune phrase
//     en rouge ; le coin d'état dit « PDF généré. » seul : un document sans champ n'a rien à dire de la ligne ;
//  2) UN DOCUMENT AVEC UN CHAMP DE FUSION : le PDF part aussi, le champ est vide, et le coin d'état dit - sans rouge - que les champs de fusion sont vides faute de ligne ;
//  3) WORD, depuis le menu « Type d'export » : le .docx part, son texte est dans word/document.xml, aucune boîte native ;
//  4) « CRÉER L'EMAIL » d'un modèle email : le lien mailto: s'ouvre (le texte du modèle dans son corps), aucune boîte native ;
//  5) UN MACRO-MODÈLE aux positions fixes : la Lecture et le PDF montrent le document assemblé (plus un document vide) ;
//  6) aucune erreur de page.
// Lancé par run-headless.mjs (groupe Node « exportNoRowMouse », cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-export-no-row-mouse.mjs
import { readFileSync } from 'node:fs';
import { start, seedModels, WIDTH, HEIGHT } from './gfs-page.mjs';

const t = await start({ name: 'verify-export-no-row-mouse', port: Number(process.env.EXPORT_NO_ROW_PORT || 9188) });
const { check } = t;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PLAIN = '<h1>Procédure interne</h1><p>Texte sans aucune variable.</p>';
const FIELD = '<p>Bonjour <span class="var-badge" data-table="PpDepart" data-column="Nom" data-key="PpDepart.Nom"></span> et bienvenue.</p><p>Suite du courrier.</p>';
// Aucune ligne : seedModels({}) ne tire aucune ligne à la table de la page (PpDepart), le faux Grist n'envoie rien à grist.onRecord.
const SEED = seedModels({}) + `
  add(8, 'Procédure', '${PLAIN}', false, 'document');
  add(9, 'Courrier à champ', '${FIELD}', false, 'document');
  stub.state.nextRowId.Publipostage_Modeles = 30;
`;
const LABELS = {
  fr: { generated: 'PDF généré.', hint: 'Aucune ligne n’est sélectionnée dans Grist : les champs de fusion sont vides.' },
  en: { generated: 'PDF generated.', hint: 'No row is selected in Grist: merge fields are empty.' },
};

function toolsOf(page) {
  const rectOf = selector => page.evaluate(sel => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, width: r.width, height: r.height };
  }, selector);
  const reach = async c => { await page.mouse.move(c.x - 10, c.y); await page.mouse.move(c.x, c.y, { steps: 2 }); await sleep(80); };
  const click = async selector => {
    const c = await rectOf(selector);
    if (!c) throw new Error('introuvable : ' + selector);
    await reach(c);
    await page.mouse.click(c.x, c.y);
    await sleep(250);
    return c;
  };
  const leave = async () => { await page.mouse.move(WIDTH - 40, HEIGHT - 60); await sleep(200); };
  return { rectOf, reach, click, leave };
}

async function run(lang, colorScheme) {
  const tag = `[${lang} ${colorScheme}] `;
  const L = LABELS[lang];
  // Les liens mailto: ouverts (un clic d'ancre ou une fenêtre) sont gardés : le navigateur d'essai n'a pas de messagerie.
  const init = `window.__opened = [];
    const anchorClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (/^mailto:/i.test(this.href)) { window.__opened.push(this.href); return; } return anchorClick.apply(this, arguments); };
    const realOpen = window.open;
    window.open = function (url) { if (/^mailto:/i.test(String(url))) { window.__opened.push(String(url)); return null; } return realOpen.apply(this, arguments); };`;
  const { page, natives } = await t.openPage({ hosted: true, seed: SEED, lang, colorScheme, init });
  const { rectOf, reach, click, leave } = toolsOf(page);
  const open = async id => {
    await Promise.race([
      page.evaluate(n => window.__gfsStub.ouvrir({ fichier: { id: String(n), type: 'modele' }, type: '', dossier: '', raison: 'explorateur' }), id),
      sleep(20000),
    ]);
    await page.waitForFunction(n => String(Templates.getCurrentId()) === String(n), id, { timeout: 8000 }).catch(() => {});
    await sleep(900);
  };
  const status = () => page.evaluate(() => { const el = document.getElementById('status-msg'); return { text: el.textContent, error: el.classList.contains('error-msg') }; });
  const noRow = () => page.evaluate(() => !GristAPI.getCurrentRecord());
  const exportClick = async () => {
    await leave();
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 90000 }).catch(() => null),
      click('#btn-export-pdf'),
    ]);
    await sleep(700);
    return download;
  };
  const chooseType = async type => {
    await leave();
    const button = await rectOf('#v2-btn-quality');
    await reach(button);
    await sleep(500);
    const row = await rectOf('#v2-quality-flyout .v2-hover-row[data-export-type="' + type + '"]');
    await page.mouse.move(row.x, row.y, { steps: 8 });
    await sleep(120);
    await page.mouse.click(row.x, row.y);
    await sleep(300);
  };
  // Le texte d'un PDF téléchargé, relu par pdf.js (les positions RÉELLEMENT peintes, pas la définition pdfmake).
  const pdfText = async download => page.evaluate(async b64 => {
    const truth = await TestHelpers.extractPdfGroundTruth(b64);
    return truth.pages.flatMap(p => p.textItems.map(item => item.str)).join(' ');
  }, readFileSync(await download.path()).toString('base64'));
  await page.addScriptTag({ path: new URL('./helpers.js', import.meta.url).pathname });
  check(tag + 'la table de la page n\'a aucune ligne choisie', await noRow());

  // 1) Un document sans variable.
  console.log('\n' + tag + '1) Un document sans variable, aucune ligne');
  await open(8);
  let before = natives.length;
  let download = await exportClick();
  check(tag + 'le vrai clic sur « Exporter » télécharge un fichier', !!download, download && download.suggestedFilename());
  check(tag + 'aucune boîte native du navigateur (« Cette page annonce… ») : ' + JSON.stringify(natives.slice(before)), natives.length === before);
  if (download) {
    const bytes = readFileSync(await download.path());
    check(tag + 'le fichier est un PDF (%PDF-)', bytes.subarray(0, 5).toString('latin1') === '%PDF-', bytes.subarray(0, 8).toString('latin1'));
    const text = await pdfText(download);
    check(tag + 'le texte du document est dans le PDF', text.includes('Texte sans aucune variable') && text.includes('Proc'), text.slice(0, 200));
  }
  let s = await status();
  check(tag + 'le coin d\'état dit « ' + L.generated + ' » seul, sans rouge', s.text.trim() === L.generated && !s.error, s);

  // 2) Un document avec un champ de fusion.
  console.log('\n' + tag + '2) Un document avec un champ de fusion, aucune ligne');
  await open(9);
  before = natives.length;
  download = await exportClick();
  check(tag + 'le PDF part aussi, sans boîte native', !!download && natives.length === before, { file: download && download.suggestedFilename(), natives: natives.slice(before) });
  if (download) {
    const text = await pdfText(download);
    check(tag + 'le texte autour du champ est dans le PDF, le champ est vide (aucun texte d\'erreur)', text.includes('Bonjour') && text.includes('bienvenue') && text.includes('Suite du courrier') && !/ERREUR|ERROR|undefined|null/.test(text), text.slice(0, 240));
  }
  s = await status();
  check(tag + 'le coin d\'état dit que les champs de fusion sont vides faute de ligne - sans rouge', s.text.trim() === L.generated + ' ' + L.hint && !s.error, s);

  // 3) Word.
  console.log('\n' + tag + '3) Word depuis le menu « Type d\'export »');
  await chooseType('docx');
  before = natives.length;
  const [docx] = await Promise.all([
    page.waitForEvent('download', { timeout: 90000 }).catch(() => null),
    (async () => { await leave(); await click('#btn-export-pdf'); })(),
  ]);
  await sleep(700);
  check(tag + 'le bouton « Exporter », type Word, télécharge un fichier sans boîte native', !!docx && natives.length === before, { file: docx && docx.suggestedFilename(), natives: natives.slice(before) });
  if (docx) {
    const xml = await page.evaluate(async b64 => {
      await ExportCommon.ensureJsZipLoaded();
      const zip = await JSZip.loadAsync(Uint8Array.from(atob(b64), c => c.charCodeAt(0)));
      return zip.file('word/document.xml').async('string');
    }, readFileSync(await docx.path()).toString('base64'));
    check(tag + 'le texte du document est dans word/document.xml', xml.includes('Bonjour') && xml.includes('Suite du courrier') && !/ERREUR|ERROR/.test(xml), xml.replace(/<[^>]+>/g, ' ').slice(0, 200));
  }
  await chooseType('pdf');

  // 4) Créer l'email.
  console.log('\n' + tag + '4) « Créer l\'email » d\'un modèle email, aucune ligne');
  await open(4);
  before = natives.length;
  await leave();
  const visible = await rectOf('#btn-create-email');
  check(tag + 'le bouton « Créer l\'email » est à l\'écran', !!visible && visible.width > 0, visible);
  if (visible && visible.width > 0) {
    await click('#btn-create-email');
    await sleep(1500);
    const opened = await page.evaluate(() => window.__opened.slice());
    check(tag + 'le brouillon s\'ouvre (un lien mailto: avec le texte du modèle) sans boîte native', opened.length === 1 && /^mailto:/.test(opened[0]) && decodeURIComponent(opened[0]).includes('Contenu E') && natives.length === before, { opened: opened.map(u => u.slice(0, 120)), natives: natives.slice(before) });
    s = await status();
    check(tag + 'le coin d\'état n\'est pas rouge', !s.error, s);
  }

  // 5) Un macro-modèle aux positions fixes.
  console.log('\n' + tag + '5) Un macro-modèle aux positions fixes, aucune ligne');
  await open(5);
  await leave();
  await click('#btn-mode-read');
  await sleep(1800);
  await leave();
  const reading = await page.evaluate(() => Array.from(document.querySelectorAll('#reader-container .reader-content')).map(c => c.innerText).join(' '));
  check(tag + 'la Lecture montre le document que le macro-modèle assemble (« Contenu B »), plus un document vide', reading.includes('Contenu B'), reading.slice(0, 120));
  await leave();
  await click('#btn-mode-edit');
  await sleep(900);
  before = natives.length;
  download = await exportClick();
  check(tag + 'le PDF du macro-modèle part sans boîte native', !!download && natives.length === before, { file: download && download.suggestedFilename(), natives: natives.slice(before) });
  if (download) {
    const text = await pdfText(download);
    check(tag + 'le document assemblé est dans le PDF', text.includes('Contenu B'), text.slice(0, 200));
  }
  check(tag + 'à la fin du parcours, toujours aucune ligne choisie et aucune boîte native', (await noRow()) && natives.length === 0, natives);
  await page.context().close();
}

await run('fr', 'light');
await run('en', 'dark');
await t.finish();
