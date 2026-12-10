#!/usr/bin/env node
// Plusieurs modifications à la fois dans le volet « Modifications » (js/track-changes-pane.js : chooseEntry, syncChoice, resolveChosen, la rangée du choix ; demande du 08/12, « Ctrl+clic et Maj+clic partout »), à la vraie
// souris et au vrai clavier, 700x400, français clair puis anglais sombre, le widget seul (sans GFS). Cinq modifications de deux personnes (Jean : 1, 2, 3 ; Paul : 4, 5), le volet ouvert sur l'onglet « Modifications ».
//  CHOISIR : Ctrl+clic sur une ligne l'ajoute au choix (la ligne se teinte et porte une coche, le curseur du texte ne bouge pas), un second l'en retire, Maj+clic choisit de la dernière atteinte à celle-ci, Ctrl+Maj+clic ajoute
//   cette plage à ce qui était choisi au lieu de le remplacer (comme l'explorateur de GFS, consigne 127), Ctrl+Espace, Maj+Espace et Ctrl+Maj+Espace font de même au clavier (le bouton ne se déclenche pas en plus) ; un clic simple vide le choix et va au passage ; la rangée sous la liste dit « N choisies » avec « Accepter », « Refuser » et « Vider le
//   choix », tient dans le volet, la liste garde au moins une ligne entière ; Échap vide le choix sans fermer le volet (le second Échap ferme) ; choisir une autre personne ne garde que ses lignes choisies ; fermer le volet vide le choix.
//  RÉSOUDRE : « Accepter » et « Refuser » résolvent tout le choix et lui seul, en UN pas d'Annuler (un Ctrl+Z rend tout, un Ctrl+Y refait tout) ; le choix se vide, le focus va à la ligne qui prend la place.
// Lancé par run-headless.mjs (groupe Node "trackPaneChoice", cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-track-pane-choice.mjs
import { start } from './gfs-page.mjs';

const t = await start({ name: 'verify-track-pane-choice', port: Number(process.env.TRACK_PANE_CHOICE_PORT || 9802) });
const { check } = t;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const DOC = '<p>Un <ins data-id="1">a</ins> deux <del data-id="2">bb</del> trois <ins data-id="3">cc</ins> quatre <del data-id="4">dd</del> cinq <ins data-id="5">ee</ins> six.</p><p>Un deuxième paragraphe, pour que le texte ait de la place.</p>';
const META = {
  1: { author: 'jean.dupont@example.org', authorName: 'Jean Dupont', createdAt: '2026-11-03T09:00:00.000Z' },
  2: { author: 'jean.dupont@example.org', authorName: 'Jean Dupont', createdAt: '2026-11-03T09:01:00.000Z' },
  3: { author: 'jean.dupont@example.org', authorName: 'Jean Dupont', createdAt: '2026-11-03T09:02:00.000Z' },
  4: { author: 'paul.martin@example.org', authorName: 'Paul Martin', createdAt: '2026-11-04T10:00:00.000Z' },
  5: { author: 'paul.martin@example.org', authorName: 'Paul Martin', createdAt: '2026-11-04T10:01:00.000Z' },
};
const TEXTS = {
  fr: { count: n => `${n} ${n < 2 ? 'choisie' : 'choisies'}`, accept: 'Accepter', reject: 'Refuser', clear: 'Vider le choix' },
  en: { count: n => `${n} chosen`, accept: 'Accept', reject: 'Reject', clear: 'Clear the choice' },
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
const lum = c => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const rgb = s => s.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
const contrast = (a, b) => { const x = lum(rgb(a)), y = lum(rgb(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

const goCenter = (page, k) => page.evaluate((n) => {
  const go = document.querySelector('#pp-track-pane .pp-trackpane-item:nth-child(' + n + ') .pp-trackpane-go');
  if (!go) return null;
  go.scrollIntoView({ block: 'nearest' });
  const r = go.getBoundingClientRect();
  return { x: r.left + Math.min(r.width / 2, 60), y: r.top + r.height / 2 };
}, k);
const centerOf = (page, selector) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}, selector);
const reach = async (page, c) => { await page.mouse.move(c.x - 8, c.y); await page.mouse.move(c.x, c.y, { steps: 2 }); await sleep(80); };
// `modifier` : une touche tenue pendant le clic ('Control'), ou plusieurs (['Control', 'Shift'] : Ctrl+Maj+clic).
const clickAt = async (page, c, modifier = null, settle = 300) => {
  if (!c) throw new Error('introuvable');
  await reach(page, c);
  const keys = [].concat(modifier || []);
  for (const key of keys) await page.keyboard.down(key);
  await page.mouse.click(c.x, c.y);
  for (const key of keys.slice().reverse()) await page.keyboard.up(key);
  await sleep(settle);
};
const clickGo = async (page, k, modifier = null) => clickAt(page, await goCenter(page, k), modifier);
const clickSel = async (page, selector, settle = 300) => clickAt(page, await centerOf(page, selector), null, settle);
const state = page => page.evaluate(() => {
  const pane = document.getElementById('pp-track-pane');
  const items = Array.from(pane.querySelectorAll('.pp-trackpane-item'));
  const choice = pane.querySelector('.pp-trackpane-choice');
  const pr = pane.getBoundingClientRect();
  const cr = choice.hidden ? null : choice.getBoundingClientRect();
  const buttons = Array.from(choice.querySelectorAll('button'));
  const list = pane.querySelector('.pp-trackpane-list');
  return {
    open: !pane.hidden,
    chosen: items.map((item, i) => item.classList.contains('is-chosen') ? i + 1 : 0).filter(Boolean),
    ids: items.map(item => item.dataset.id),
    checks: items.filter(item => !item.querySelector('.pp-trackpane-check').hidden).length,
    current: items.findIndex(item => item.classList.contains('is-current')) + 1,
    bar: cr && {
      count: choice.querySelector('.pp-trackpane-choice-count').textContent, accept: buttons[0].textContent, reject: buttons[1].textContent, clear: buttons[2].getAttribute('aria-label'),
      inPane: cr.left >= pr.left - 0.5 && cr.right <= pr.right + 0.5 && cr.bottom <= pr.bottom + 0.5 && cr.top >= pr.top,
      buttonsFit: buttons.every(button => { const r = button.getBoundingClientRect(); return r.left >= cr.left - 0.5 && r.right <= cr.right + 0.5; }),
    },
    listHeight: list.getBoundingClientRect().height, rowHeight: items.length ? items[0].getBoundingClientRect().height : 0,
    paneInWindow: pr.top >= -0.5 && pr.bottom <= window.innerHeight + 0.5 && pr.right <= window.innerWidth + 0.5,
    selFrom: EditorCore.getEditor().state.selection.from, html: Editor.getHTML(),
    focus: document.activeElement ? (document.activeElement.className || document.activeElement.id || document.activeElement.tagName) : '',
    focusRow: (() => { const row = document.activeElement && document.activeElement.closest && document.activeElement.closest('.pp-trackpane-item'); return row ? Number(items.indexOf(row)) + 1 : 0; })(),
  };
});
const colorsOf = page => page.evaluate(() => {
  const pane = document.getElementById('pp-track-pane');
  const bg = (el) => { for (let n = el; n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if (c && !/rgba?\(\s*0,\s*0,\s*0,\s*0\)|transparent/.test(c)) return c; } return 'rgb(255,255,255)'; };
  const choice = pane.querySelector('.pp-trackpane-choice');
  const count = choice.querySelector('.pp-trackpane-choice-count');
  const item = pane.querySelector('.pp-trackpane-item.is-chosen');
  const glyph = item && item.querySelector('.pp-trackpane-check-glyph');
  return {
    count: [getComputedStyle(count).color, bg(count)],
    glyph: glyph ? [getComputedStyle(glyph).color, bg(glyph)] : null,
    who: item ? [getComputedStyle(item.querySelector('.pp-trackpane-who')).color, bg(item)] : null,
  };
});
const reset = async (page) => {
  await page.evaluate(([html, meta]) => { TrackChangesPane.closePane({ focus: false }); Editor.setTrackChanges(false); Editor.setHTML(html, meta); }, [DOC, META]);
  await sleep(400);
  await page.evaluate(() => { TrackChangesPane.open('changes'); });
  await sleep(500);
};
const toEditor = page => page.evaluate(() => EditorCore.getEditor().commands.focus('end'));

async function run(lang, colorScheme) {
  const T = TEXTS[lang];
  const tag = `[${lang} ${colorScheme}] `;
  const A = await t.openPage({ hosted: false, framed: false, lang, colorScheme });
  const { page } = A;
  await reset(page);
  let s = await state(page);
  check(tag + 'le volet s\'ouvre sur cinq lignes, rien n\'est choisi, pas de rangée du choix', s.open && s.ids.length === 5 && !s.chosen.length && s.bar === null && s.paneInWindow, { ids: s.ids, open: s.open });
  const before = s.selFrom;
  const htmlBefore = s.html;

  // --- Choisir.
  await clickGo(page, 2, 'Control');
  s = await state(page);
  check(tag + 'Ctrl+clic sur la 2e ligne la choisit : « ' + T.count(1) + ' », avec « ' + T.accept + ' », « ' + T.reject + ' » et « ' + T.clear + ' », dans le volet',
    same(s.chosen, [2]) && s.checks === 1 && !!s.bar && s.bar.count === T.count(1) && s.bar.accept === T.accept && s.bar.reject === T.reject && s.bar.clear === T.clear && s.bar.inPane && s.bar.buttonsFit && s.paneInWindow, s);
  check(tag + 'choisir ne déplace pas le curseur du texte et ne résout rien', s.selFrom === before && s.html === htmlBefore, { avant: before, apres: s.selFrom });
  check(tag + 'la liste garde au moins une ligne entière à la vue', s.listHeight >= s.rowHeight && s.rowHeight > 0, { liste: s.listHeight, ligne: s.rowHeight });
  const cl = await colorsOf(page);
  check(tag + 'la rangée, la coche et le nom de la ligne choisie se lisent (4,5:1 au moins)', contrast(...cl.count) >= 4.5 && !!cl.glyph && contrast(...cl.glyph) >= 4.5 && contrast(...cl.who) >= 4.5,
    { count: contrast(...cl.count), glyph: cl.glyph && contrast(...cl.glyph), who: cl.who && contrast(...cl.who) });
  await clickGo(page, 4, 'Shift');
  s = await state(page);
  check(tag + 'Maj+clic sur la 4e ligne choisit de la 2e à la 4e : « ' + T.count(3) + ' »', same(s.chosen, [2, 3, 4]) && s.bar && s.bar.count === T.count(3) && s.checks === 3, { chosen: s.chosen, bar: s.bar });
  await clickGo(page, 3, 'Control');
  s = await state(page);
  check(tag + 'Ctrl+clic sur la 3e ligne, déjà choisie, l\'en retire (« ' + T.count(2) + ' »)', same(s.chosen, [2, 4]) && s.bar && s.bar.count === T.count(2), { chosen: s.chosen, bar: s.bar });
  await clickGo(page, 1);
  s = await state(page);
  check(tag + 'un clic simple vide le choix et amène le curseur au début de la 1re modification', !s.chosen.length && s.bar === null && s.current === 1 && s.selFrom !== before, { chosen: s.chosen, current: s.current, selFrom: s.selFrom });

  // --- Ctrl+Maj+clic : la plage s'ajoute au choix au lieu de le remplacer ; Maj+clic seul la remplace toujours.
  await clickGo(page, 1, 'Control');
  await clickGo(page, 3, 'Control');
  s = await state(page);
  check(tag + 'Ctrl+clic sur la 1re et la 3e lignes : le choix est 1 et 3 (« ' + T.count(2) + ' »)', same(s.chosen, [1, 3]) && s.bar && s.bar.count === T.count(2), { chosen: s.chosen, bar: s.bar });
  await clickGo(page, 5, ['Control', 'Shift']);
  s = await state(page);
  check(tag + 'Ctrl+Maj+clic sur la 5e ligne ajoute au choix la plage de la dernière atteinte (la 3e) à elle : 1, 3, 4 et 5 (« ' + T.count(4) + ' »), la 2e n\'en est pas', same(s.chosen, [1, 3, 4, 5]) && s.bar && s.bar.count === T.count(4) && s.checks === 4, { chosen: s.chosen, bar: s.bar });
  await clickGo(page, 2, 'Shift');
  s = await state(page);
  check(tag + 'Maj+clic seul sur la 2e ligne remplace le choix par la plage de la dernière atteinte (la 3e) à elle : 2 et 3', same(s.chosen, [2, 3]) && s.bar && s.bar.count === T.count(2), { chosen: s.chosen, bar: s.bar });
  await clickGo(page, 1);

  // --- Au clavier : Ctrl+Espace ajoute, Maj+Espace choisit jusqu'à la ligne, sans déclencher le bouton.
  await page.evaluate(() => document.querySelector('#pp-track-pane .pp-trackpane-item:nth-child(5) .pp-trackpane-go').focus());
  const fromBefore = (await state(page)).selFrom;
  await page.keyboard.press('Control+ ');
  await sleep(250);
  s = await state(page);
  check(tag + 'Ctrl+Espace sur la 5e ligne la choisit, sans aller au passage', same(s.chosen, [5]) && s.selFrom === fromBefore, { chosen: s.chosen, selFrom: s.selFrom, avant: fromBefore });
  await page.evaluate(() => document.querySelector('#pp-track-pane .pp-trackpane-item:nth-child(3) .pp-trackpane-go').focus());
  await page.keyboard.press('Shift+ ');
  await sleep(250);
  s = await state(page);
  check(tag + 'Maj+Espace sur la 3e ligne choisit de la 5e à la 3e', same(s.chosen, [3, 4, 5]) && s.selFrom === fromBefore, { chosen: s.chosen });

  // --- Échap vide le choix sans fermer ; le second ferme.
  await page.keyboard.press('Escape');
  await sleep(250);
  s = await state(page);
  check(tag + 'Échap vide le choix, le volet reste ouvert', s.open && !s.chosen.length && s.bar === null, { open: s.open, chosen: s.chosen });
  // Ctrl+Maj+Espace : la plage jusqu'à la ligne du clavier s'ajoute au choix (Maj+Espace seul le remplace).
  for (const [row, keys] of [[1, 'Control+ '], [3, 'Control+ '], [5, 'Control+Shift+ ']]) {
    await page.evaluate((k) => document.querySelector('#pp-track-pane .pp-trackpane-item:nth-child(' + k + ') .pp-trackpane-go').focus(), row);
    await page.keyboard.press(keys);
    await sleep(250);
  }
  s = await state(page);
  check(tag + 'Ctrl+Espace sur la 1re et la 3e lignes, puis Ctrl+Maj+Espace sur la 5e : le choix est 1, 3, 4 et 5 (la plage de la 3e à la 5e s\'ajoute)', same(s.chosen, [1, 3, 4, 5]) && s.bar && s.bar.count === T.count(4), { chosen: s.chosen, bar: s.bar });
  await page.keyboard.press('Escape');
  await sleep(250);
  await clickGo(page, 1, 'Control');
  await clickSel(page, '.pp-trackpane-choice-clear');
  s = await state(page);
  check(tag + '« ' + T.clear + ' » (×) vide le choix, le focus reste sur une ligne', !s.chosen.length && s.bar === null && s.focusRow > 0 && s.open, { chosen: s.chosen, focus: s.focus });
  await page.keyboard.press('Escape');
  await sleep(250);
  s = await state(page);
  check(tag + 'sans choix, Échap ferme le volet comme avant', !s.open, s.open);

  // --- Choisir une autre personne ne garde que ses lignes choisies ; fermer vide le choix.
  await reset(page);
  await clickGo(page, 1, 'Control');
  await clickGo(page, 4, 'Control');
  s = await state(page);
  check(tag + 'deux lignes de deux personnes choisies (1re : Jean, 4e : Paul)', same(s.chosen, [1, 4]), s.chosen);
  await page.selectOption('#pp-track-pane .pp-trackpane-filter', 'paul.martin@example.org');
  await sleep(350);
  s = await state(page);
  check(tag + 'ne voir que Paul : la ligne de Jean quitte le choix, celle de Paul y reste (« ' + T.count(1) + ' »)', s.ids.length === 2 && same(s.chosen, [1]) && s.bar && s.bar.count === T.count(1), { ids: s.ids, chosen: s.chosen, bar: s.bar });
  await page.selectOption('#pp-track-pane .pp-trackpane-filter', '');
  await sleep(300);
  await page.evaluate(() => TrackChangesPane.closePane({ focus: false }));
  await page.evaluate(() => TrackChangesPane.open('changes'));
  await sleep(400);
  s = await state(page);
  check(tag + 'fermer puis rouvrir le volet : plus rien n\'est choisi', !s.chosen.length && s.bar === null, s.chosen);

  // --- Accepter le choix : tout et rien que lui, UN pas d'Annuler.
  await reset(page);
  const original = (await state(page)).html;
  await clickGo(page, 2, 'Control');
  await clickGo(page, 4, 'Control');
  await clickSel(page, '.pp-trackpane-choice-btn', 600);
  s = await state(page);
  const accepted = s.html;
  check(tag + '« ' + T.accept + ' » résout la 2e et la 4e (« bb » et « dd » partent), laisse les trois autres ; le choix se vide ; il reste trois lignes',
    !/bb|dd/.test(s.html.replace(/data-id="\d"/g, '')) && /<ins data-id="1">a<\/ins>/.test(s.html) && /<ins data-id="3">cc<\/ins>/.test(s.html) && /<ins data-id="5">ee<\/ins>/.test(s.html) && s.ids.length === 3 && !s.chosen.length && s.bar === null, { html: s.html, ids: s.ids });
  check(tag + 'le focus passe à une ligne du volet (celle qui prend la place)', s.focusRow > 0, { focus: s.focus });
  await toEditor(page);
  await page.keyboard.press('Control+z');
  await sleep(900);
  s = await state(page);
  check(tag + 'UN Ctrl+Z rend les deux modifications d\'un coup (le texte est celui d\'avant)', s.html === original && s.ids.length === 5, { ids: s.ids });
  await page.keyboard.press('Control+y');
  await sleep(900);
  s = await state(page);
  check(tag + 'UN Ctrl+Y les résout de nouveau', s.html === accepted && s.ids.length === 3, { ids: s.ids });

  // --- Refuser le choix.
  await reset(page);
  await clickGo(page, 1, 'Control');
  await clickGo(page, 2, 'Shift');
  await clickGo(page, 5, 'Control');
  s = await state(page);
  check(tag + 'la 1re, la 2e et la 5e lignes choisies (« ' + T.count(3) + ' »)', same(s.chosen, [1, 2, 5]), s.chosen);
  await clickSel(page, '.pp-trackpane-choice-btn:nth-of-type(2)', 600);
  s = await state(page);
  check(tag + '« ' + T.reject + ' » refuse ces trois-là : « a » et « ee » s\'en vont, « bb » revient en texte ; il reste la 3e et la 4e',
    !/>a<|>ee</.test(s.html) && /bb/.test(s.html) && !/<del data-id="2">/.test(s.html) && /<ins data-id="3">cc<\/ins>/.test(s.html) && /<del data-id="4">dd<\/del>/.test(s.html) && s.ids.length === 2 && !s.chosen.length, { html: s.html, ids: s.ids });
  await toEditor(page);
  await page.keyboard.press('Control+z');
  await sleep(900);
  s = await state(page);
  check(tag + 'UN Ctrl+Z rend les trois d\'un coup', s.html === original && s.ids.length === 5, { ids: s.ids });

  check(tag + 'aucune boîte native du navigateur', A.natives.length === 0, A.natives);
  await A.context.close();
}

await run('fr', 'light');
await run('en', 'dark');
await t.finish();
