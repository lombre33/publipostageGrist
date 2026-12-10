#!/usr/bin/env node
// Plusieurs miniatures à la fois dans le volet « Importer » (extensions/diapositives/slide-import.js : chooseAt, chooseAll, importChosen, la rangée « N choisies · Importer · × » ; demande du 08/12, « Ctrl+clic et
// Maj+clic partout »), à la vraie souris et au vrai clavier, 700x400, français clair puis anglais sombre, hébergé par GFS comme pour de vrai : l'app dans le cadre isolé de GFS, l'extension « diapositives »
// active. « Source » : cinq diapositives (Un à Cinq) ; « Cible » : deux ; « Dossier » : un document de trois pages.
//  CHOISIR : Ctrl+clic ajoute une miniature au choix (et un second Ctrl+clic l'en retire) sans rien importer ; Maj+clic choisit de la dernière atteinte à celle-ci ; Ctrl+Maj+clic ajoute cette plage à ce qui était choisi
//   au lieu de le remplacer (comme l'explorateur de GFS, consigne 127) ; la rangée dit combien sont choisies ;
//   × vide le choix ; Ctrl+A (clavier dans la liste) prend toute la source ; Maj+↓ étend ; Échap vide le choix d'abord, puis ferme le volet.
//  UN CLIC SIMPLE garde son sens : il n'importe que cette diapositive et vide le choix.
//  IMPORTER LE CHOIX : « Importer » (ou Entrée) pose les diapositives dans l'ordre de la source après celle du curseur ; sans lien, en UN collage (un Ctrl+Z les défait toutes) ; « Garder liée » : une à
//   une, chacune avec son lien ; depuis un document, les pages choisies arrivent en diapositives ; dans un document, « En texte », les diapositives choisies arrivent dans l'ordre.
// Lancé par run-headless.mjs (groupe Node "slidesImportChoice", cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-slides-import-choice.mjs
import { start, seedModels } from './gfs-page.mjs';

const t = await start({ name: 'verify-slides-import-choice', port: Number(process.env.SLIDES_IMPORT_CHOICE_PORT || 9800) });
const { check } = t;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ACTIVE = ['graphique', 'diapositives'];

const BR = '<div class="page-break-marker" contenteditable="false">Saut de page</div>';
const WORDS = ['Un', 'Deux', 'Trois', 'Quatre', 'Cinq'];
const SOURCE = WORDS.map(w => `<h2>${w}</h2>`).join(BR);
const SEED = seedModels() + `
  add(7, 'Source', '${SOURCE}', false, 'presentation');
  add(8, 'Cible', '<p>Cible un</p>${BR}<p>Cible deux</p>', false, 'presentation');
  add(9, 'Dossier', '<p>Page A</p>${BR}<p>Page B</p>${BR}<p>Page C</p>', false, 'document');
  stub.state.nextRowId.Publipostage_Modeles = 11;
`;
const TEXTS = {
  fr: { count: n => `${n} ${n < 2 ? 'diapositive choisie' : 'diapositives choisies'}`, pages: n => `${n} ${n < 2 ? 'page choisie' : 'pages choisies'}`, go: 'Importer', clear: 'Vider le choix', done: n => `${n} diapositives de « Source » importées.` },
  en: { count: n => `${n} ${n < 2 ? 'slide' : 'slides'} chosen`, pages: n => `${n} ${n < 2 ? 'page' : 'pages'} chosen`, go: 'Import', clear: 'Clear the choice', done: n => `${n} slides from “Source” imported.` },
};

function toolsOf(tab) {
  const { page, app } = tab;
  let shift = null;
  const offset = async () => {
    if (!shift) {
      const frame = app === page ? null : await app.frameElement();
      const box = frame ? await frame.boundingBox() : null;
      shift = box ? { x: box.x, y: box.y } : { x: 0, y: 0 };
    }
    return shift;
  };
  const inPage = async (c) => { if (!c) return c; const o = await offset(); return { x: c.x + o.x, y: c.y + o.y }; };
  const centerOf = (selector, index = 0) => app.evaluate(([sel, i]) => {
    const el = document.querySelectorAll(sel)[i];
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, [selector, index]);
  const reach = async (c) => { await page.mouse.move(c.x - 10, c.y); await page.mouse.move(c.x, c.y, { steps: 2 }); await sleep(80); };
  const click = async (selector, index = 0, settle = 250, modifier = null) => {
    const c = await inPage(await centerOf(selector, index));
    if (!c) throw new Error('introuvable : ' + selector + ' #' + index);
    await reach(c);
    // `modifier` : une touche tenue pendant le clic ('Control'), ou plusieurs (['Control', 'Shift'] : Ctrl+Maj+clic).
    const keys = [].concat(modifier || []);
    for (const key of keys) await page.keyboard.down(key);
    await page.mouse.click(c.x, c.y);
    for (const key of keys.slice().reverse()) await page.keyboard.up(key);
    await sleep(settle);
  };
  // Une miniature du volet amenée dans la partie visible de sa liste par la molette de la souris.
  const showThumb = async (index) => {
    for (let i = 0; i < 12; i++) {
      const at = await app.evaluate((k) => {
        const list = document.querySelector('.pp-slide-import-list');
        const thumb = document.querySelectorAll('.pp-slide-import .pp-slide-thumb')[k];
        if (!list || !thumb) return null;
        const l = list.getBoundingClientRect();
        const r = thumb.getBoundingClientRect();
        return { list: { x: l.left + l.width / 2, y: l.top + l.height / 2 }, dy: r.top < l.top ? r.top - l.top - 8 : r.bottom > l.bottom ? r.bottom - l.bottom + 8 : 0 };
      }, index);
      if (!at || !at.dy) return;
      const c = await inPage(at.list);
      await reach(c);
      await page.mouse.wheel(0, at.dy);
      await sleep(250);
    }
  };
  const clickThumb = async (index, modifier = null, settle = 300) => { await showThumb(index); await click('.pp-slide-import .pp-slide-thumb', index, settle, modifier); };
  const press = async (key, settle = 250) => { await page.keyboard.press(key); await sleep(settle); };
  const focusThumb = async (index) => { await showThumb(index); await app.evaluate(k => document.querySelectorAll('.pp-slide-import .pp-slide-item')[k].focus(), index); await sleep(150); };
  const clickText = async (text) => {
    const c = await inPage(await app.evaluate((whole) => {
      const block = Array.from(document.querySelectorAll('#editor-container .tiptap > *')).find(el => el.textContent === whole);
      if (!block) return null;
      block.scrollIntoView({ block: 'center' });
      const node = document.createTreeWalker(block, NodeFilter.SHOW_TEXT).nextNode();
      const range = document.createRange();
      range.setStart(node, 0);
      range.setEnd(node, node.textContent.length);
      const r = range.getBoundingClientRect();
      return { x: r.right - 1, y: r.top + r.height / 2 };
    }, text));
    if (!c) throw new Error('texte introuvable : ' + text);
    await sleep(200);
    await reach(c);
    await page.mouse.click(c.x, c.y);
    await sleep(250);
  };
  return { click, clickThumb, showThumb, press, focusThumb, clickText };
}

// Le volet : les miniatures choisies, leur aria-selected, la rangée du choix ; le texte de chaque diapositive du document ouvert ; le coin d'état.
const state = app => app.evaluate(() => {
  const items = Array.from(document.querySelectorAll('.pp-slide-import .pp-slide-item'));
  const many = document.querySelector('.pp-slide-import-many');
  const panel = document.querySelector('.pp-slide-import');
  const editor = EditorCore.getEditor();
  const slides = SlideStrip.slidesOf(editor.state.doc);
  const links = [];
  editor.state.doc.descendants((node) => { if (node.type.name === 'slideLink') links.push({ model: node.attrs.linkModel, slide: node.attrs.linkSlide }); });
  const r = many && !many.hidden ? many.getBoundingClientRect() : null;
  return {
    open: !!panel && !panel.hidden,
    rows: items.length,
    chosen: items.map((item, i) => (item.classList.contains('pp-slide-chosen') ? i : -1)).filter(i => i >= 0),
    selected: items.map((item, i) => (item.getAttribute('aria-selected') === 'true' ? i : -1)).filter(i => i >= 0),
    multi: (document.querySelector('.pp-slide-import-list') || { getAttribute: () => null }).getAttribute('aria-multiselectable'),
    bar: many && !many.hidden ? { count: many.querySelector('.pp-slide-import-many-count').textContent, go: many.querySelector('.pp-slide-import-many-go').textContent, clear: many.querySelector('.pp-slide-import-many-clear').getAttribute('aria-label'), left: r.left, right: r.right, width: r.width } : null,
    panel: panel && !panel.hidden ? (({ left, right }) => ({ left, right }))(panel.getBoundingClientRect()) : null,
    texts: slides.map(s => s.nodes.map(e => e.node.textContent).join('')),
    text: editor.getText(),
    links,
    status: document.getElementById('status-msg').textContent,
    keepBox: !!document.getElementById('pp-slide-import-keep') && document.getElementById('pp-slide-import-keep').checked,
  };
});
const pickSource = (app, id) => app.evaluate((n) => { const sel = document.getElementById('pp-slide-import-source'); sel.value = String(n); sel.dispatchEvent(new Event('change')); }, id);
const open = async (tab, id, slides) => {
  await Promise.race([
    tab.page.evaluate(n => window.__gfsStub.ouvrir({ fichier: { id: String(n), type: 'modele' }, type: '', dossier: '', raison: 'explorateur' }), id),
    sleep(20000),
  ]);
  await tab.app.waitForFunction(([n, count]) => {
    const strip = document.querySelector('.pp-slide-strip');
    return String(Templates.getCurrentId()) === String(n) && !!strip && !strip.hidden && (count === 0 || document.querySelectorAll('.pp-slide-strip .pp-slide-item').length === count);
  }, [id, slides], { timeout: 15000 }).catch(() => {});
  await sleep(800);
};
const watchStatus = app => app.evaluate(() => {
  const el = document.getElementById('status-msg');
  window.__statusSeen = [];
  if (window.__statusWatch) window.__statusWatch.disconnect();
  window.__statusWatch = new MutationObserver(() => window.__statusSeen.push(el.textContent));
  window.__statusWatch.observe(el, { childList: true, characterData: true, subtree: true });
});
const statusSeen = app => app.evaluate(() => window.__statusSeen.slice());
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// Attend que le document compte `n` diapositives (un import lié arrive après une lecture de la source).
const waitSlides = (app, n) => app.waitForFunction(count => SlideStrip.slidesOf(EditorCore.getEditor().state.doc).length === count, n, { timeout: 15000 }).catch(() => {});

async function run(lang, colorScheme) {
  const T = TEXTS[lang];
  const tag = `[${lang} ${colorScheme}] `;
  const A = await t.openPage({ hosted: true, framed: true, stub: { extensions: ACTIVE, langue: lang }, seed: SEED, lang, colorScheme });
  const { page, app } = A;
  const a = toolsOf(A);
  await open(A, 8, 2);
  await a.clickText('Cible un');
  await a.click('.pp-slide-import-open', 0, 800);
  await pickSource(app, 7);
  await sleep(700);
  let s = await state(app);
  check(tag + '« Source » est choisie : cinq miniatures, aucune choisie, pas de rangée du choix ; la liste se dit à choix multiple', s.rows === 5 && !s.chosen.length && s.bar === null && s.multi === 'true', s);

  // --- Choisir sans importer.
  await a.clickThumb(0, 'Control');
  await a.clickThumb(2, 'Control');
  s = await state(app);
  check(tag + 'Ctrl+clic sur les miniatures 1 et 3 les choisit sans rien importer (le document garde ses deux diapositives)', same(s.chosen, [0, 2]) && same(s.texts, ['Cible un', 'Cible deux']), { chosen: s.chosen, texts: s.texts });
  check(tag + 'la rangée dit « ' + T.count(2) + ' », avec « ' + T.go + ' » et « ' + T.clear + ' », dans la largeur du volet', !!s.bar && s.bar.count === T.count(2) && s.bar.go === T.go && s.bar.clear === T.clear && s.bar.left >= s.panel.left - 0.5 && s.bar.right <= s.panel.right + 0.5, s.bar);
  check(tag + 'les miniatures choisies sont les seules « sélectionnées » pour un lecteur d\'écran', same(s.selected, [0, 2]), s.selected);
  await a.clickThumb(4, 'Shift');
  s = await state(app);
  check(tag + 'Maj+clic sur la miniature 5 choisit de la dernière atteinte (la 3) à celle-ci : 3, 4 et 5', same(s.chosen, [2, 3, 4]) && s.bar && s.bar.count === T.count(3), { chosen: s.chosen, bar: s.bar });
  await a.clickThumb(3, 'Control');
  s = await state(app);
  check(tag + 'un Ctrl+clic sur la miniature 4, déjà choisie, l\'en retire : 3 et 5', same(s.chosen, [2, 4]), s.chosen);
  await a.click('.pp-slide-import-many-clear', 0, 300);
  s = await state(app);
  check(tag + '« ' + T.clear + ' » vide le choix : plus de rangée, plus de miniature choisie', !s.chosen.length && s.bar === null && same(s.texts, ['Cible un', 'Cible deux']), s);

  // --- Ctrl+Maj+clic : la plage s'ajoute au choix au lieu de le remplacer (comme dans l'explorateur de GFS) ; Maj+clic seul la remplace toujours.
  await a.clickThumb(0, 'Control');
  await a.clickThumb(2, 'Control');
  await a.clickThumb(4, ['Control', 'Shift']);
  s = await state(app);
  check(tag + 'Ctrl+Maj+clic sur la miniature 5 (la 1 et la 3 étant choisies) ajoute la plage de la dernière atteinte (la 3) à celle-ci : 1, 3, 4 et 5 ; rien n\'est importé', same(s.chosen, [0, 2, 3, 4]) && s.bar && s.bar.count === T.count(4) && same(s.texts, ['Cible un', 'Cible deux']), { chosen: s.chosen, bar: s.bar, texts: s.texts });
  await a.clickThumb(1, 'Shift');
  s = await state(app);
  check(tag + 'Maj+clic seul sur la miniature 2 remplace le choix par la plage de la dernière atteinte (la 3) à celle-ci : 2 et 3', same(s.chosen, [1, 2]) && s.bar && s.bar.count === T.count(2), { chosen: s.chosen, bar: s.bar });
  await a.click('.pp-slide-import-many-clear', 0, 300);

  // --- Un clic simple importe cette diapositive seule et vide le choix.
  await a.clickThumb(0, 'Control');
  await a.clickThumb(4, 'Control');
  await a.clickThumb(2);
  s = await state(app);
  check(tag + 'un clic simple sur la miniature 3 n\'importe qu\'elle (« Trois » après « Cible un ») et vide le choix', same(s.texts, ['Cible un', 'Trois', 'Cible deux']) && !s.chosen.length && s.bar === null, { texts: s.texts, chosen: s.chosen });
  await page.keyboard.press('Control+z');
  await sleep(500);
  s = await state(app);
  check(tag + 'un Ctrl+Z rend les deux diapositives de départ', same(s.texts, ['Cible un', 'Cible deux']), s.texts);

  // --- Ctrl+A au clavier, puis « Importer » : tout d'un coup, en un seul pas d'annulation.
  await a.focusThumb(0);
  await a.press('Control+a');
  s = await state(app);
  check(tag + 'Ctrl+A dans la liste choisit les cinq miniatures', same(s.chosen, [0, 1, 2, 3, 4]) && s.bar && s.bar.count === T.count(5), { chosen: s.chosen, bar: s.bar });
  await watchStatus(app);
  await a.click('.pp-slide-import-many-go', 0, 1200);
  s = await state(app);
  check(tag + '« ' + T.go + ' » pose les cinq diapositives dans l\'ordre de la source, après « Cible un »', same(s.texts, ['Cible un', 'Un', 'Deux', 'Trois', 'Quatre', 'Cinq', 'Cible deux']), s.texts);
  check(tag + 'le choix est vidé et le coin d\'état dit « ' + T.done(5) + ' »', !s.chosen.length && s.bar === null && (await statusSeen(app)).includes(T.done(5)), { chosen: s.chosen, seen: await statusSeen(app) });
  await page.keyboard.press('Control+z');
  await sleep(600);
  s = await state(app);
  check(tag + 'UN SEUL Ctrl+Z défait les cinq', same(s.texts, ['Cible un', 'Cible deux']), s.texts);

  // --- Maj+↓ étend, Entrée importe le choix.
  await a.focusThumb(1);
  await a.press('Shift+ArrowDown');
  await a.press('Shift+ArrowDown');
  s = await state(app);
  check(tag + 'Maj+↓ deux fois depuis la miniature 2 choisit 2, 3 et 4', same(s.chosen, [1, 2, 3]), s.chosen);
  await a.press('Enter', 1200);
  s = await state(app);
  check(tag + 'Entrée importe le choix : « Deux », « Trois » et « Quatre », dans l\'ordre', same(s.texts, ['Cible un', 'Deux', 'Trois', 'Quatre', 'Cible deux']) && !s.chosen.length, { texts: s.texts, chosen: s.chosen });
  await page.keyboard.press('Control+z');
  await sleep(600);
  s = await state(app);
  check(tag + 'un Ctrl+Z les défait ensemble', same(s.texts, ['Cible un', 'Cible deux']), s.texts);

  // --- Échap vide le choix d'abord, puis ferme le volet.
  await a.clickThumb(0, 'Control');
  await a.focusThumb(0);
  await a.press('Escape');
  s = await state(app);
  check(tag + 'Échap avec un choix le vide, le volet reste ouvert', s.open && !s.chosen.length && s.bar === null, s);
  await a.press('Escape');
  s = await state(app);
  check(tag + 'un second Échap ferme le volet', !s.open, s.open);

  // --- « Garder liée » : une à une, chacune avec son lien.
  await a.click('.pp-slide-import-open', 0, 800);
  await a.click('#pp-slide-import-keep', 0, 250);
  await a.clickThumb(0, 'Control');
  await a.clickThumb(3, 'Control');
  s = await state(app);
  check(tag + '« Garder liée » cochée, deux miniatures choisies (1 et 4)', s.keepBox && same(s.chosen, [0, 3]), { keep: s.keepBox, chosen: s.chosen });
  await a.click('.pp-slide-import-many-go', 0, 300);
  await waitSlides(app, 4);
  await sleep(600);
  s = await state(app);
  check(tag + 'liées, elles arrivent dans l\'ordre (« Un » puis « Quatre »), chacune avec son lien vers « Source »', same(s.texts.slice(0, 1).concat(s.texts.slice(1, 3).map(x => x.slice(0, 6))), ['Cible un', 'Un', 'Quatre']) && s.links.filter(l => l.model === 7).length === 2 && new Set(s.links.map(l => l.slide)).size === 2, { texts: s.texts, links: s.links });

  // --- Des pages d'un document deviennent des diapositives.
  await a.click('#pp-slide-import-keep', 0, 250);
  await pickSource(app, 9);
  await sleep(700);
  s = await state(app);
  check(tag + 'un document pour source : trois miniatures (ses pages)', s.rows === 3, s.rows);
  const before = s.texts.length;
  await a.clickThumb(0, 'Control');
  await a.clickThumb(2, 'Control');
  s = await state(app);
  check(tag + 'deux pages choisies : « ' + T.pages(2) + ' »', same(s.chosen, [0, 2]) && !!s.bar && s.bar.count === T.pages(2), { chosen: s.chosen, bar: s.bar });
  await a.click('.pp-slide-import-many-go', 0, 300);
  await waitSlides(app, before + 2);
  await sleep(600);
  s = await state(app);
  check(tag + 'les pages A et C arrivent en diapositives, dans l\'ordre, sans la page B', s.texts.length === before + 2 && s.text.indexOf('Page A') >= 0 && s.text.indexOf('Page C') > s.text.indexOf('Page A') && s.text.indexOf('Page B') < 0, { texts: s.texts });

  check(tag + 'aucune boîte native du navigateur', A.natives.length === 0, A.natives);
  await A.context.close();

  // --- Dans un document : « En texte », les diapositives choisies arrivent dans l'ordre.
  const D = await t.openPage({ hosted: true, framed: true, stub: { extensions: ACTIVE, langue: lang }, seed: SEED, lang, colorScheme });
  const d = toolsOf(D);
  await open(D, 1, 0);
  await D.app.evaluate(() => { EditorCore.getEditor().commands.focus('end'); SlidesEntry.openTextImport(false); });
  await sleep(900);
  await pickSource(D.app, 7);
  await sleep(700);
  await d.click('.pp-slide-import-kind-btn', 1, 300);
  await d.clickThumb(3, 'Control');
  await d.clickThumb(1, 'Control');
  s = await state(D.app);
  check(tag + 'dans un document, « En texte » : deux miniatures choisies (2 et 4)', same(s.chosen, [1, 3]) && !!s.bar, { chosen: s.chosen, bar: s.bar });
  await d.click('.pp-slide-import-many-go', 0, 300);
  await D.app.waitForFunction(() => /Quatre/.test(EditorCore.getEditor().getText()), null, { timeout: 15000 }).catch(() => {});
  await sleep(600);
  s = await state(D.app);
  check(tag + 'dans l\'ordre de la source (« Deux » puis « Quatre »), le choix vidé', s.text.indexOf('Deux') >= 0 && s.text.indexOf('Quatre') > s.text.indexOf('Deux') && !s.chosen.length, { text: s.text, chosen: s.chosen });
  check(tag + 'aucune boîte native du navigateur (document)', D.natives.length === 0, D.natives);
  await D.context.close();
}

await run('fr', 'light');
await run('en', 'dark');
await t.finish();
