#!/usr/bin/env node
// Les titres repliables (js/heading-fold.js, css/heading-fold.css) à la VRAIE souris et au vrai clavier (page.mouse, page.keyboard, Node/Playwright), à la taille du panneau Grist d'Antoine (~700x400), en
// clair/français puis en sombre/anglais - demande du 11/12 : « que les titres soient repliables, le texte est replié jusqu'au titre de niveau équivalent suivant » ; son choix : retenu document par document.
//   1) AU REPOS rien ne se voit (le triangle est caché), et il ne change ni la hauteur d'un titre ni la place du texte qui le suit ;
//   2) UN VRAI SURVOL du titre montre le triangle dans la marge de la page (à gauche du texte, jamais dessus, ≥ 3:1) ;
//   3) UN VRAI CLIC sur le triangle replie : le texte se cache jusqu'au titre suivant de même niveau, la pastille « ⋯ N blocs » suit le titre (≥ 4,5:1), les PAGES se resserrent (3 → 1), la pastille « N repliés »
//      se pose SOUS celle du zoom ; un clic sur la pastille du titre le déplie ; un clic sur « N repliés » déplie tout ;
//   4) LE CLAVIER : taper à la fin d'un titre replié reste replié, Entrée en fin de titre replié le déplie ;
//   5) LA LECTURE montre tout le texte, l'IMPRESSION ne montre ni triangle ni pastille, et le retour à l'édition retrouve le repli ;
//   6) LE PLAN du document : un vrai clic sur le triangle d'un titre le replie, les titres cachés sont grisés (≥ 4,5:1), un clic sur l'un d'eux le montre, « Tout replier » et « Tout déplier » agissent ;
//   7) AUCUNE ERREUR de page.
// HEADING_FOLD_SHOTS=<dossier> y range une capture par étape (à regarder - aucune vérification n'en dépend). Lancé par run-headless.mjs (groupe Node « headingFoldMouse », cf. NODE_SCRIPTS), ou seul :
// node dev-tests/verify-heading-fold-mouse.mjs
import { mkdir } from 'node:fs/promises';
import { open, stopServer, sleep, center } from './load-lib.mjs';

const PORT = Number(process.env.HEADING_FOLD_PORT || 9033);
const SHOTS = process.env.HEADING_FOLD_SHOTS || '';
if (SHOTS) await mkdir(SHOTS, { recursive: true });
let failed = 0;
let total = 0;
const check = (label, ok, extra) => {
  total++;
  if (!ok) failed++;
  console.log((ok ? '  ok   - ' : '  FAIL - ') + label + (ok || extra === undefined ? '' : ' (' + JSON.stringify(extra) + ')'));
};
const SPEC = { tables: [{ id: 'WoClients', rows: 2, columns: [{ id: 'Nom', type: 'Text' }] }], models: { count: 1, paragraphs: 1, table: 'WoClients', columns: ['Nom'], firstIsDefault: true } };
const para = text => `<p>${text}</p>`;
const filler = (n, tag) => Array.from({ length: n }, (_, i) => para(`Ligne ${tag} numéro ${i + 1} : les échanges ont porté sur les conséquences pour les services et sur le calendrier de déploiement.`)).join('');
// Un compte rendu de deux pages : « 2. Point d'avancement » (avec ses deux sous-titres) en tient plus d'une à lui seul.
const DOC = `<h1>Compte rendu du comité</h1>${para('Réunion du 12 novembre 2026, salle Marianne.')}<h2>1. Ordre du jour</h2>${para('Avancement, budget, décisions.')}<h2>2. Point d'avancement</h2>${para('Le projet suit le calendrier.')}<h3>2.1 Budget</h3>${filler(16, 'b')}<h3>2.2 Calendrier</h3>${filler(16, 'c')}<h2>3. Décisions</h2>${filler(4, 'd')}<h2>4. Prochain comité</h2>${para('Le 10 décembre 2026.')}`;
const TITLE = "2. Point d'avancement";

const luminance = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const rgbOf = value => (value.match(/[\d.]+/g) || []).slice(0, 3).map(Number);

const headingOf = (page, text) => page.evaluate(name => {
  const node = Array.from(document.querySelectorAll('#editor-container .tiptap > h1, #editor-container .tiptap > h2, #editor-container .tiptap > h3')).find(h => h.textContent.trim() === name);
  if (!node) return null;
  const r = node.getBoundingClientRect();
  const next = node.nextElementSibling;
  const handle = node.querySelector('.pp-fold-handle');
  const hr = handle ? handle.getBoundingClientRect() : null;
  return { height: r.height, top: r.top, left: r.left, nextTop: next ? next.getBoundingClientRect().top : null, handle: hr && { left: hr.left, right: hr.right, top: hr.top, bottom: hr.bottom, opacity: getComputedStyle(handle).opacity, color: getComputedStyle(handle).color } };
}, text);
const bring = (page, text, where = 'center') => page.evaluate(([name, block]) => {
  const node = Array.from(document.querySelectorAll('#editor-container .tiptap > h1, #editor-container .tiptap > h2, #editor-container .tiptap > h3')).find(h => h.textContent.trim() === name);
  node.scrollIntoView({ block });
}, [text, where]);
const state = page => page.evaluate(() => ({
  folded: (() => { const names = []; HeadingFold.statuses().forEach((status, pos) => { if (status.folded) names.push(EditorCore.getEditor().state.doc.nodeAt(pos).textContent); }); return names; })(),
  hidden: document.querySelectorAll('#editor-container .tiptap > .pp-fold-hidden').length,
  pages: document.querySelectorAll('#editor-container .v2-page-seam-divider').length + 1,
  count: HeadingFold.count(),
  seen: Array.from(document.querySelectorAll('#editor-container .tiptap > *')).filter(node => node.getClientRects().length).length,
  height: Math.round(document.querySelector('#editor-container .tiptap').getBoundingClientRect().height),
}));
const realClickAt = async (page, p) => { await page.mouse.move(p.x - 8, p.y + 6, { steps: 2 }); await page.mouse.move(p.x, p.y, { steps: 3 }); await page.mouse.click(p.x, p.y); await sleep(500); };
const errors = [];

async function run(lang, scheme) {
  const L = `${scheme}/${lang}`;
  const fr = lang === 'fr';
  const session = await open({ spec: SPEC, width: 700, height: 400, port: PORT, theme: scheme, lang });
  const page = session.page;
  page.on('pageerror', e => errors.push(`${L} : ${e}`));
  page.on('console', m => { if (m.type() === 'error') errors.push(`${L} : ${m.text()}`); });
  await page.evaluate(html => { Editor.setHTML(html); }, DOC);
  await sleep(1800);

  // 1) Au repos : rien ne se voit ; ni la hauteur du titre ni la place du texte ne bougent.
  await bring(page, TITLE);
  await page.mouse.move(690, 395);
  await sleep(300);
  let h = await headingOf(page, TITLE);
  check(`${L} : au repos le triangle est caché (transparent) et il n'y a pas de pastille ni de « N repliés »`, h.handle && h.handle.opacity === '0' && !(await page.evaluate(() => !!document.querySelector('.pp-fold-pill'))) && (await page.evaluate(() => document.getElementById('pp-fold-chip').hidden)), h);
  const geometry = await page.evaluate(() => {
    const box = document.querySelector('#editor-container .tiptap');
    const measure = () => Array.from(box.children).slice(0, 8).map(node => Math.round(node.getBoundingClientRect().height * 10) / 10 + '@' + Math.round((node.getBoundingClientRect().top - box.getBoundingClientRect().top) * 10) / 10);
    const withHandles = measure();
    document.getElementById('editor-container').classList.add('pp-fold-off');
    const without = measure();
    document.getElementById('editor-container').classList.remove('pp-fold-off');
    return { withHandles, without };
  });
  check(`${L} : le triangle ne change ni la hauteur des titres ni la place du texte (mesures avec et sans)`, JSON.stringify(geometry.withHandles) === JSON.stringify(geometry.without), geometry);
  const before = await state(page);
  check(`${L} : au départ rien n'est replié, le document a deux pages`, before.folded.length === 0 && before.hidden === 0 && before.pages === 2, before);

  // 2) Un vrai survol montre le triangle dans la marge.
  await bring(page, TITLE, 'center');
  await sleep(200);
  h = await headingOf(page, TITLE);
  const where = { x: h.left + 90, y: h.top + h.height / 2 };
  await page.mouse.move(where.x - 12, where.y + 40);
  await page.mouse.move(where.x, where.y, { steps: 5 });
  await sleep(350);
  h = await headingOf(page, TITLE);
  const tab = await page.evaluate(() => { const r = document.getElementById('v2-outline-tab').getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; });
  const overlapsTab = h.handle.left < tab.right && h.handle.right > tab.left && h.handle.top < tab.bottom && h.handle.bottom > tab.top;
  const box = await page.evaluate(() => { const r = document.getElementById('editor-container').getBoundingClientRect(); return { left: r.left }; });
  check(`${L} : au survol du titre le triangle apparaît, dans la marge (à gauche du texte, dans la fenêtre, pas sous la languette du plan)`, h.handle.opacity === '1' && h.handle.right <= h.left + 1 && h.handle.left >= box.left && !overlapsTab, { handle: h.handle, tab, box });
  const handleRatio = ratio(rgbOf(h.handle.color), [255, 255, 255]);
  check(`${L} : le triangle se lit sur la page blanche (≥ 3:1)`, handleRatio >= 3, handleRatio);
  const label = await page.evaluate(() => { const hd = document.querySelector('.pp-fold-handle'); return hd.getAttribute('aria-label'); });
  check(`${L} : le triangle dit ce qu'il fait (« ${fr ? 'Replier le texte sous ce titre' : 'Fold the text under this heading'} »)`, label === (fr ? 'Replier le texte sous ce titre' : 'Fold the text under this heading'), label);
  await shot(page, `${scheme}-${lang}-1-survol`);

  // 3) Un vrai clic sur le triangle replie.
  const mid = { x: (h.handle.left + h.handle.right) / 2, y: (h.handle.top + h.handle.bottom) / 2 };
  await page.mouse.move(mid.x, mid.y, { steps: 3 });
  await page.mouse.click(mid.x, mid.y);
  await sleep(1500);
  let s = await state(page);
  check(`${L} : un clic sur le triangle replie « ${TITLE} » : tout ce qui le suit jusqu'au titre de même niveau est caché, les pages se resserrent (${before.pages} → ${s.pages})`, JSON.stringify(s.folded) === JSON.stringify([TITLE]) && s.hidden >= 30 && s.pages === 1 && s.count === 1, s);
  const pill = await page.evaluate(() => {
    const node = document.querySelector('.pp-fold-pill');
    if (!node) return null;
    const style = getComputedStyle(node);
    return { text: node.dataset.text, after: getComputedStyle(node, '::after').content, fg: style.color, bg: style.backgroundColor, rect: node.getBoundingClientRect().toJSON() };
  });
  check(`${L} : la pastille du titre dit combien de blocs sont cachés (« ${fr ? '⋯ 35 blocs' : '⋯ 35 blocks'} »)`, !!pill && pill.text === (fr ? '⋯ 35 blocs' : '⋯ 35 blocks'), pill);
  check(`${L} : la pastille du titre se lit (≥ 4,5:1)`, !!pill && ratio(rgbOf(pill.fg), rgbOf(pill.bg)) >= 4.5, pill && ratio(rgbOf(pill.fg), rgbOf(pill.bg)));
  const chip = await page.evaluate(() => {
    const node = document.getElementById('pp-fold-chip');
    const zoom = document.getElementById('pp-page-zoom').getBoundingClientRect();
    const r = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    return { hidden: node.hidden, text: node.textContent, title: node.title, rect: r.toJSON(), zoom: zoom.toJSON(), fg: style.color, bg: style.backgroundColor };
  });
  check(`${L} : la pastille « ${fr ? '1 replié' : '1 folded'} » est sous celle du zoom, calée sur son bord droit, sans la recouvrir`, !chip.hidden && chip.text === (fr ? '1 replié' : '1 folded') && chip.rect.top >= chip.zoom.bottom && Math.abs(chip.rect.right - chip.zoom.right) <= 1, chip);
  check(`${L} : elle se lit (≥ 4,5:1)`, ratio(rgbOf(chip.fg), rgbOf(chip.bg)) >= 4.5, ratio(rgbOf(chip.fg), rgbOf(chip.bg)));
  await bring(page, "1. Ordre du jour", 'start');
  await sleep(300);
  await shot(page, `${scheme}-${lang}-2-replie`);
  const next = await headingOf(page, TITLE);
  const after = await headingOf(page, '3. Décisions');
  check(`${L} : le titre suivant de même niveau vient juste sous le titre replié`, after.top - next.top < next.height + 12, { next, after });

  // Un vrai clic sur la pastille du titre le déplie.
  const pillPoint = await center(page, '.pp-fold-pill');
  await realClickAt(page, pillPoint);
  s = await state(page);
  check(`${L} : un clic sur la pastille du titre le déplie (pages ${before.pages} de nouveau)`, s.folded.length === 0 && s.hidden === 0 && s.pages === before.pages, s);

  // Les deux sous-titres, puis « N repliés » déplie tout.
  await page.evaluate(() => { const find = name => { let found = null; EditorCore.getEditor().state.doc.forEach((node, offset) => { if (found === null && node.type.name === 'heading' && node.textContent === name) found = offset; }); return found; }; HeadingFold.toggleAt(find('2.1 Budget')); HeadingFold.toggleAt(find('3. Décisions')); });
  await sleep(1200);
  s = await state(page);
  const chip2 = await page.evaluate(() => { const node = document.getElementById('pp-fold-chip'); return { hidden: node.hidden, text: node.textContent, title: node.title }; });
  check(`${L} : deux titres repliés, la pastille dit « ${fr ? '2 repliés' : '2 folded'} » (au pluriel), son titre propose de tout déplier`, !chip2.hidden && chip2.text === (fr ? '2 repliés' : '2 folded') && chip2.title === (fr ? '2 titres repliés · Tout déplier' : '2 folded headings · Unfold all'), chip2);
  await realClickAt(page, await center(page, '#pp-fold-chip'));
  s = await state(page);
  check(`${L} : un clic sur « ${chip2.text} » déplie tout`, s.folded.length === 0 && s.hidden === 0 && (await page.evaluate(() => document.getElementById('pp-fold-chip').hidden)), s);

  // 4) Le clavier : taper en fin de titre replié, Entrée le déplie.
  await bring(page, TITLE, 'center');
  h = await headingOf(page, TITLE);
  await page.mouse.move(h.left + 40, h.top + h.height / 2, { steps: 3 });
  await sleep(250);
  const handle = (await headingOf(page, TITLE)).handle;
  await page.mouse.click((handle.left + handle.right) / 2, (handle.top + handle.bottom) / 2);
  await sleep(700);
  // Le curseur est au bout du titre (replier l'y a ramené s'il était dedans ; sinon un clic sur le texte du titre)
  await page.evaluate(() => { const view = EditorCore.getEditor().view; let found = null; view.state.doc.forEach((node, offset) => { if (found === null && node.type.name === 'heading' && node.textContent === "2. Point d'avancement") found = offset + node.nodeSize - 1; }); EditorCore.getEditor().chain().focus().setTextSelection(found).run(); });
  await sleep(200);
  await page.keyboard.type(' bis');
  await sleep(400);
  s = await state(page);
  check(`${L} : taper à la fin d'un titre replié écrit dans le titre et le laisse replié`, s.folded.length === 1 && s.folded[0] === TITLE + ' bis' && s.hidden >= 30, s);
  await page.keyboard.press('Enter');
  await sleep(500);
  s = await state(page);
  check(`${L} : Entrée à la fin d'un titre replié le déplie (on n'écrit jamais dans ce qu'on ne voit pas)`, s.folded.length === 0 && s.hidden === 0, s);
  await page.keyboard.press('Control+z');
  await sleep(300);
  await page.keyboard.press('Control+z');
  await sleep(300);

  // 5) La Lecture montre tout, l'impression ni triangle ni pastille, le retour à l'édition retrouve le repli.
  await page.evaluate(() => { HeadingFold.unfoldAll(); const find = name => { let found = null; EditorCore.getEditor().state.doc.forEach((node, offset) => { if (found === null && node.type.name === 'heading' && node.textContent.indexOf(name) === 0) found = offset; }); return found; }; HeadingFold.toggleAt(find("2. Point d'avancement")); });
  await sleep(900);
  const mark = await state(page);
  await page.emulateMedia({ media: 'print' });
  const print = await page.evaluate(() => ({ handle: getComputedStyle(document.querySelector('.pp-fold-handle')).display, pill: getComputedStyle(document.querySelector('.pp-fold-pill')).display }));
  await page.emulateMedia({ media: 'screen' });
  check(`${L} : à l'impression le triangle et la pastille ne sont pas dessinés`, print.handle === 'none' && print.pill === 'none', print);
  await realClickAt(page, await center(page, '#btn-mode-read'));
  await sleep(1500);
  const read = await page.evaluate(() => {
    const content = document.querySelector('#reader-container .reader-content');
    const text = content ? content.textContent : '';
    return { shown: !!content && content.getClientRects().length > 0, hasHidden: text.indexOf('Ligne b numéro 16') !== -1 && text.indexOf('Ligne c numéro 1 ') !== -1, handles: document.querySelectorAll('#reader-container .pp-fold-handle, #reader-container .pp-fold-pill').length, chipHidden: document.getElementById('pp-fold-chip').hidden };
  });
  check(`${L} : la Lecture montre TOUT le texte (même celui qui est replié dans l'éditeur), sans triangle ni pastille, et la pastille « N repliés » se cache`, read.shown && read.hasHidden && read.handles === 0 && read.chipHidden, read);
  await shot(page, `${scheme}-${lang}-3-lecture`);
  await realClickAt(page, await center(page, '#btn-mode-edit'));
  await sleep(1500);
  s = await state(page);
  check(`${L} : de retour en Édition le titre est toujours replié`, JSON.stringify(s.folded) === JSON.stringify(mark.folded) && s.hidden === mark.hidden, { s, mark });

  // 6) Le plan du document.
  await page.evaluate(() => HeadingFold.unfoldAll());
  await sleep(300);
  await realClickAt(page, await center(page, '#v2-outline-tab'));
  await page.mouse.move(690, 395);
  await sleep(500);
  const outline = await page.evaluate(() => ({
    triangles: document.querySelectorAll('.pp-outline-fold').length,
    tools: Array.from(document.querySelectorAll('.pp-outline-tool')).map(b => b.textContent + (b.disabled ? ' (grisé)' : '')),
    labels: Array.from(document.querySelectorAll('.pp-outline-fold')).slice(0, 1).map(b => b.title),
  }));
  check(`${L} : le plan montre un triangle par titre repliable et « ${fr ? 'Tout replier' : 'Fold all'} » / « ${fr ? 'Tout déplier' : 'Unfold all'} » (le second grisé : rien n'est replié)`, outline.triangles === 7 && outline.tools[0] === (fr ? 'Tout replier' : 'Fold all') && outline.tools[1] === (fr ? 'Tout déplier (grisé)' : 'Unfold all (grisé)'), outline);
  const triangleOf = name => page.evaluate(n => { const item = Array.from(document.querySelectorAll('.pp-outline-item')).find(b => b.textContent === n); const row = item.closest('li'); const r = row.querySelector('.pp-outline-fold').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, name);
  await realClickAt(page, await triangleOf(TITLE));
  s = await state(page);
  const away = await page.evaluate(() => Array.from(document.querySelectorAll('.pp-outline-item.is-folded-away')).map(b => ({ name: b.textContent, fg: getComputedStyle(b).color, bg: (() => { for (let n = b; n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; const v = (c.match(/[\d.]+/g) || []).map(Number); if (v.length === 3 || (v.length === 4 && v[3] > 0.9)) return v.slice(0, 3); } return [255, 255, 255]; })() })));
  check(`${L} : un clic sur le triangle du plan replie le titre ; ses deux sous-titres y sont grisés (≥ 4,5:1)`, JSON.stringify(s.folded) === JSON.stringify([TITLE]) && away.length === 2 && away.every(a => ratio(rgbOf(a.fg), a.bg) >= 4.5), { s, away });
  await shot(page, `${scheme}-${lang}-4-plan`);
  const hiddenPoint = await page.evaluate(() => { const item = Array.from(document.querySelectorAll('.pp-outline-item')).find(b => b.textContent === '2.2 Calendrier'); const r = item.getBoundingClientRect(); return { x: r.left + r.width - 20, y: r.top + r.height / 2 }; });
  await realClickAt(page, hiddenPoint);
  s = await state(page);
  const cursorIn = await page.evaluate(() => { const { $from } = EditorCore.getEditor().state.selection; return $from.parent.textContent; });
  check(`${L} : un clic sur un titre caché dans le plan le montre : tout se déplie et le curseur est dans « 2.2 Calendrier »`, s.folded.length === 0 && s.hidden === 0 && cursorIn === '2.2 Calendrier', { s, cursorIn });
  await page.evaluate(() => { if (!DocumentOutline.isOpen()) DocumentOutline.open({ focus: false }); });
  await sleep(300);
  await realClickAt(page, await center(page, '.pp-outline-tool'));
  await sleep(1200);
  s = await state(page);
  check(`${L} : « ${fr ? 'Tout replier' : 'Fold all'} » replie les sept titres (la pastille compte celui qui cache les autres : « 1 »), il ne reste qu'une page`, s.folded.length === 7 && s.count === 1 && s.pages === 1, s);
  await realClickAt(page, await center(page, '.pp-outline-tool:nth-child(2)'));
  s = await state(page);
  check(`${L} : « ${fr ? 'Tout déplier' : 'Unfold all'} » remet tout`, s.folded.length === 0 && s.hidden === 0, s);

  await session.close();
}

try {
  await run('fr', 'light');
  await run('en', 'dark');
} finally {
  await stopServer();
}
check('aucune erreur de page (pageerror, console.error)', errors.length === 0, errors);
console.log(`\n${total - failed}/${total} passés`);
process.exit(failed ? 1 : 0);
