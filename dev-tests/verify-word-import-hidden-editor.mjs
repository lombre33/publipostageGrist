// Un Word importé quand l'éditeur ne peut pas se mesurer (constat d'Antoine du 14/12 : la note de cadrage, son graphique et ses barres de la page 4 en haut de la page 1, « de mal en pis »).
// Le vrai widget (700x400 puis 1300x900), le vrai menu « Importer un Word… » et un vrai sélecteur de fichier, le modèle n10 du banc (dev-tests/word-bench/models.js : une image sans habillage ancrée à un
// paragraphe de la page 2). Trois états au moment de l'import : l'édition (le témoin), la LECTURE (l'éditeur est caché, rien ne se mesure) et l'aperçu A4 ÉTEINT. Dans chacun, l'image doit être sur SA page
// (grille de page : pageIndex >= 1) : dans l'éditeur, dans la Lecture, après le retour à l'éditeur ou à l'aperçu, et la même (à 1,5 pt près) dans les trois états. Avant le correctif : l'image gardait
// les `left` / `top` bruts du fichier (page 1 en Lecture) et le retour à l'éditeur les fixait pour de bon en page 1 (`migrateLegacyImagePositions`).
// Usage : node dev-tests/verify-word-import-hidden-editor.mjs (port WORD_IMPORT_HIDDEN_PORT, 9057 par défaut).
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start, seedModels } from './gfs-page.mjs';
import { clickHoverRow } from './load-lib.mjs';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const MODEL = 'n10-image-ancree-a-un-paragraphe-de-la-page-suivante';
const t = await start({ name: 'word-import-hidden-editor', port: Number(process.env.WORD_IMPORT_HIDDEN_PORT || 9057) });

const imageAttrs = page => page.evaluate(() => {
  const found = [];
  EditorCore.getEditor().state.doc.descendants((node, pos) => {
    if (node.type.name !== 'editorImage' || node.attrs.layer === 'normal') return;
    const dom = EditorCore.getEditor().view.nodeDOM(pos);
    const sheet = document.querySelector('#editor-container .v2-page-sheet');
    found.push({ pageIndex: node.attrs.pageIndex, pageTopPt: node.attrs.pageTopPt, top: node.attrs.top, y: dom && sheet && dom.getClientRects().length ? Math.round(dom.getBoundingClientRect().top - sheet.getBoundingClientRect().top) : null });
  });
  return found;
});
// Le haut de l'image dans la Lecture, depuis le haut de sa première feuille (null : pas d'image calque dans la Lecture).
const readerImageY = page => page.evaluate(() => {
  const img = Array.from(document.querySelectorAll('#reader-container img.editor-image')).find(el => el.getAttribute('data-layer'));
  const paper = document.querySelector('#reader-container .v2-reader-paper, #reader-container .reader-sheet, #reader-container .reader-content');
  return img && paper && img.getClientRects().length ? Math.round(img.getBoundingClientRect().top - paper.getBoundingClientRect().top) : null;
});

async function importModel(page, file) {
  const waiting = page.waitForEvent('filechooser', { timeout: 20000 });
  await clickHoverRow(page, '#btn-new', '#v2-btn-import-docx');
  const chooser = await waiting;
  await chooser.setFiles(file);
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    if (await page.evaluate(() => /Word importé/.test(document.getElementById('status-msg').textContent))) break;
  }
  await sleep(1500);
  await page.evaluate(() => { const ov = document.getElementById('pp-dialog-modal'); if (ov && getComputedStyle(ov).display !== 'none') { const b = ov.querySelector('.pp-modal-actions button, .var-modal-actions button'); if (b) b.click(); } });
  await sleep(500);
}

const dir = mkdtempSync(join(tmpdir(), 'word-hidden-'));
const places = {};
for (const [width, height] of [[700, 400], [1300, 900]]) {
  const label = width + 'x' + height;
  const states = {
    'édition': async () => {},
    'Lecture': async page => { await page.evaluate(() => document.getElementById('btn-mode-read').click()); await sleep(1500); },
    'aperçu A4 éteint': async page => { await page.evaluate(() => { const box = document.getElementById('v2-toggle-a4-preview'); box.checked = false; box.dispatchEvent(new Event('change', { bubbles: true })); }); await sleep(1200); },
  };
  for (const [state, prepare] of Object.entries(states)) {
    const { page } = await t.openPage({ hosted: true, stub: { extensions: [] }, seed: seedModels(), lang: 'fr', colorScheme: 'light', width, height, storage: { pp_autosave_enabled: 'false' } });
    await page.addScriptTag({ url: '/dev-tests/scenarios-docx-import.js' });
    await page.addScriptTag({ url: '/dev-tests/word-bench/models.js' });
    const file = join(dir, 'n10.docx');
    writeFileSync(file, Buffer.from(await page.evaluate(id => window.WordBench.write(id), MODEL), 'base64'));
    await prepare(page);
    await importModel(page, file);
    const name = label + ' · importé en ' + state;
    let images = await imageAttrs(page);
    // Sans aperçu, aucune page à mesurer : la pose attend (pageIndex nul), elle se fait au retour de l'aperçu (plus bas).
    t.check(name + (state === 'aperçu A4 éteint' ? ' : une image calque, sa pose en attente (rien à mesurer sans page)' : ' : une image calque, sur une page d\'après la première (grille de page)'), images.length === 1 && (state === 'aperçu A4 éteint' ? images[0].pageIndex == null : images[0].pageIndex >= 1), images);
    if (state === 'Lecture') {
      const y = await readerImageY(page);
      t.check(name + ' : la Lecture la montre sur sa page (loin du haut de la page 1)', y !== null && y > 1000, y);
      await page.evaluate(() => document.getElementById('btn-mode-edit').click());
      await sleep(2500);
    } else if (state === 'aperçu A4 éteint') {
      await page.evaluate(() => { const box = document.getElementById('v2-toggle-a4-preview'); box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); });
      await sleep(2500);
    }
    images = await imageAttrs(page);
    t.check(name + ' : de retour dans l\'éditeur à l\'aperçu A4, l\'image est sur sa page (pageIndex >= 1) et se voit loin du haut de la feuille', images.length === 1 && images[0].pageIndex >= 1 && images[0].y > 1000, images);
    places[label + '/' + state] = images[0];
    await page.context().close();
  }
  const refs = Object.keys(places).filter(key => key.startsWith(label)).map(key => places[key]);
  t.check(label + ' : la même place de page dans les trois états (1,5 pt près)', refs.length === 3 && refs.every(ref => ref && refs[0] && ref.pageIndex === refs[0].pageIndex && Math.abs(ref.pageTopPt - refs[0].pageTopPt) <= 1.5), refs);
}
// Le même fichier rangé SANS être affiché (l'import « en coulisse » de GFS, consigne 111 : `contenu`, `page` et `headerFooter` tels que l'import les donne, jamais passés par l'éditeur), puis ouvert par la liste des modèles :
// édition, puis Lecture. Rien n'appelle la pose des images : le repère de Word voyage avec elles et se pose à la première mise en page.
const stored = await (async () => {
  const { page, context } = await t.openPage({ hosted: true, stub: { extensions: [] }, seed: seedModels(), lang: 'fr', colorScheme: 'light', width: 1300, height: 900, storage: { pp_autosave_enabled: 'false' } });
  await page.addScriptTag({ url: '/dev-tests/scenarios-docx-import.js' });
  await page.addScriptTag({ url: '/dev-tests/word-bench/models.js' });
  const base64 = await page.evaluate(id => window.WordBench.write(id), MODEL);
  const out = await page.evaluate(async (data) => {
    await ExportEngines.ensure('docxImport');
    const file = new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], 'n10.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    const imported = await DocxImport.fromFile(file);
    return { html: imported.html, page: imported.page, headerFooter: imported.headerFooter };
  }, base64);
  await context.close();
  return out;
})();
const storedSeed = seedModels() + `
  m.id.push(7); m.Nom.push('Rangé en coulisse'); m.Contenu.push(${JSON.stringify(stored.html)}); m.NomFichierPDF.push(''); m.HeaderFooter.push(${JSON.stringify(JSON.stringify(stored.headerFooter || ''))});
  m.DateModif.push(1790000000); m.Margins.push(${JSON.stringify(JSON.stringify(stored.page || ''))}); m.EstParDefaut.push(false); m.TypeModele.push('document'); stub.state.nextRowId.Publipostage_Modeles = 8;`;
t.check('le document rangé porte le repère de Word de son image (pas de pose à l\'import)', /data-word-anchor=/.test(stored.html), stored.html.slice(0, 200));
for (const [width, height] of [[700, 400], [1300, 900]]) {
  for (const state of ['édition', 'Lecture']) {
    const { page, context } = await t.openPage({ hosted: true, stub: { extensions: [] }, seed: storedSeed, lang: 'fr', colorScheme: 'light', width, height, storage: { pp_autosave_enabled: 'false' } });
    if (state === 'Lecture') { await page.evaluate(() => document.getElementById('btn-mode-read').click()); await sleep(1200); }
    await page.evaluate(() => { const select = document.getElementById('template-select'); select.value = '7'; select.dispatchEvent(new Event('change', { bubbles: true })); });
    await sleep(2500);
    const name = width + 'x' + height + ' · rangé en coulisse, ouvert en ' + state;
    let images = await imageAttrs(page);
    t.check(name + ' : l\'image est sur sa page (pageIndex >= 1), sans que personne ait demandé la pose', images.length === 1 && images[0].pageIndex >= 1, images);
    if (state === 'Lecture') {
      const y = await readerImageY(page);
      t.check(name + ' : la Lecture la montre sur sa page (redessinée après la pose)', y !== null && y > 1000, y);
      await page.evaluate(() => document.getElementById('btn-mode-edit').click());
      await sleep(2000);
      images = await imageAttrs(page);
    }
    t.check(name + ' : dans l\'éditeur elle est loin du haut de la feuille, à la place de l\'import visible', images.length === 1 && images[0].pageIndex >= 1 && images[0].y > 1000 && Math.abs(images[0].pageTopPt - (places[width + 'x' + height + '/édition'] || images[0]).pageTopPt) <= 1.5, images);
    await context.close();
  }
}
await t.finish();
