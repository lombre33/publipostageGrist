#!/usr/bin/env node
// Un écran vide qui dit quoi faire, au VRAI clic et au clavier, à 700x400 (le panneau de Grist) : audit d'interface du 23/12, changement n° 5, validé par le porteur. Avant : une phrase seule (« Aucune
// table liée pour l'instant. », « Aucun document enregistré. »...), puis « Fermer » ou rien. Le même gabarit partout (Dom.emptyState, css/empty-state.css) : une icône, un titre, une phrase, un bouton.
//   1) « Tables liées » sans lien : le gabarit entier dans la fenêtre sans défiler, le bouton bleu ; un vrai clic ferme la fenêtre et ouvre la liste des variables dans le texte ;
//   2) le plan d'un document sans titre : le gabarit entier dans le volet, le bouton neutre (« Exporter » reste le seul bleu) ; un vrai clic fait du paragraphe un Titre 1, on tape, le titre arrive
//      dans le plan et le vide s'efface ; en Lecture, le plan vide n'offre pas ce bouton ;
//   3) la liste des documents sans document : « Nouveau document » (au vrai clic, et au clavier : Flèche bas depuis la recherche, Tab depuis « Organiser », Échap referme) ;
//   4) une recherche sans résultat, dans la liste et dans « Organiser » : « Effacer la recherche » rend tous les documents ; « Organiser » sans document offre « Nouveau document » ;
//   5) en français clair puis en anglais sombre : textes dans les deux langues, contraste >= 4,5:1 ; aucune erreur de page.
// Lancé par run-headless.mjs (groupe Node « emptyScreensMouse », cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-empty-screens-mouse.mjs
import { open, stopServer, sleep } from './load-lib.mjs';

const PORT = Number(process.env.EMPTY_SCREENS_PORT || 9064);
const SPEC = { tables: [{ id: 'PbClients', rows: 2, columns: [{ id: 'Nom', type: 'Text' }] }] };

let total = 0, failures = 0;
function check(name, pass, notes) {
  total++;
  if (pass) console.log('  ok   - ' + name);
  else { failures++; console.log('  FAIL - ' + name + (notes !== undefined ? ' (' + JSON.stringify(notes) + ')' : '')); }
}
const realErrors = w => w.errors.filter(e => !/Failed to load resource|ERR_TUNNEL|net::ERR_/.test(e));

// Le gabarit posé dans `root` : ce qu'il dit, s'il tient entier dans son cadre `frame` et dans la page, le contraste de ses textes et l'aspect de son bouton.
const emptyState = (page, root, frame) => page.evaluate(([root, frame]) => {
  const host = document.querySelector(root);
  const box = host && (host.matches('.pp-empty') ? host : host.querySelector('.pp-empty'));
  if (!box || !box.checkVisibility()) return { shown: false, html: host ? host.textContent.slice(0, 120) : null };
  const lum = c => {
    const [r, g, b] = (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => { const la = lum(a), lb = lum(b); return Math.round((Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05) * 100) / 100; };
  const opaque = el => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c; } return 'rgb(255, 255, 255)'; };
  const token = v => { const p = document.createElement('i'); p.style.background = v; document.body.appendChild(p); const c = getComputedStyle(p).backgroundColor; p.remove(); return c; };
  const inside = el => {
    const r = el.getBoundingClientRect(), f = document.querySelector(frame).getBoundingClientRect();
    return r.width > 0 && r.top >= Math.max(0, f.top) - 0.5 && r.bottom <= Math.min(innerHeight, f.bottom) + 0.5 && r.left >= Math.max(0, f.left) - 0.5 && r.right <= Math.min(innerWidth, f.right) + 0.5;
  };
  const icon = box.querySelector('.pp-empty-icon svg'), title = box.querySelector('.pp-empty-title'), text = box.querySelector('.pp-empty-text'), action = box.querySelector('.pp-empty-action');
  const actionShown = !!action && action.checkVisibility();
  const r = actionShown ? action.getBoundingClientRect() : null;
  const glyph = icon && getComputedStyle(icon);
  return {
    shown: true,
    drawn: !!glyph && glyph.fill === 'none' && glyph.stroke !== 'none',
    top: Math.round(box.getBoundingClientRect().top - host.getBoundingClientRect().top),
    title: title && title.textContent, text: text && text.textContent, action: actionShown ? action.textContent : null,
    icon: !!icon && icon.getBoundingClientRect().width >= 24,
    centered: !!icon && Math.abs((icon.getBoundingClientRect().left + icon.getBoundingClientRect().right) - (box.getBoundingClientRect().left + box.getBoundingClientRect().right)) <= 2,
    whole: [icon, title, text, actionShown ? action : text].every(el => el && inside(el)),
    contrast: Math.min(ratio(getComputedStyle(title).color, opaque(title)), ratio(getComputedStyle(text).color, opaque(text))),
    actionContrast: actionShown ? ratio(getComputedStyle(action).color, opaque(action)) : null,
    blue: actionShown && getComputedStyle(action).backgroundColor === token('var(--fill, var(--accent-solid))'),
    // Les composants communs du kit (consigne 134 de GFS), et le bouton plein seulement là où il est l'action d'une fenêtre.
    kit: box.classList.contains('gf-empty') && !!title && title.classList.contains('gf-empty-title') && !!action && action.classList.contains('gf-btn'),
    kitPrimary: !!action && action.classList.contains('gf-btn-primary'),
    height: r ? Math.round(r.height) : 0,
    hit: r ? action.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) : false,
  };
}, [root, frame]);

const T = {
  fr: {
    linked: ['Aucune table liée', 'Insérer une variable d’une autre table…'], outline: ['Aucun titre', 'Passer en Titre 1'],
    list: ['Aucun document enregistré', 'Nouveau document'], search: ['Aucun résultat', 'Effacer la recherche'],
  },
  en: {
    linked: ['No linked table', 'Insert a variable from another table…'], outline: ['No headings yet', 'Make it Heading 1'],
    list: ['No saved document yet', 'New document'], search: ['No result', 'Clear search'],
  },
};
// Titre, phrase et bouton attendus, gabarit entier et lisible. `primary` : le bouton bleu d'une fenêtre ; sinon cerné, à côté d'« Exporter ».
const whole = (s, words, primary) => s.shown && s.kit && s.centered && s.kitPrimary === primary && s.title === words[0] && s.action === words[1] && !!s.text && s.text.length > 20 && s.icon && s.drawn && s.whole && s.contrast >= 4.5 && s.actionContrast >= 4.5 && s.blue === primary && s.height >= 24 && s.hit;

async function run(lang, theme) {
  const tag = `[${lang} ${theme}] `;
  const t = T[lang];
  console.log(`\n[${lang === 'fr' ? 'français' : 'anglais'} ${theme === 'dark' ? 'sombre' : 'clair'}]`);
  const w = await open({ spec: SPEC, port: PORT, lang, theme });
  const { page } = w;
  const click = async selector => { await page.click(selector); await sleep(350); };
  try {
    // La liste des documents sans document : avant toute frappe, l'enregistrement automatique n'a encore rien créé.
    await page.evaluate(() => { window.__newClicks = 0; document.getElementById('v2-btn-new-document').addEventListener('click', () => { window.__newClicks++; }, true); });
    await click('.tts-trigger');
    let s = await emptyState(page, '.tts-popup', '.tts-popup');
    check(tag + 'la liste sans document : icône, titre, phrase et « Nouveau document » cerné, entiers dans le panneau', whole(s, t.list, false), s);
    const focusIs = () => page.evaluate(() => { const a = document.activeElement; return a.classList.contains('pp-empty-action') ? 'action' : a.classList.contains('tts-search') ? 'search' : (a.className || a.tagName); });
    await page.locator('.tts-head input').focus();
    await page.keyboard.press('ArrowDown');
    const down = await focusIs();
    await page.keyboard.press('ArrowUp');
    const up = await focusIs();
    await page.keyboard.press('Tab');     // du champ à « Organiser »
    await page.keyboard.press('Tab');     // d'« Organiser » au bouton
    const tab = await focusIs();
    await page.keyboard.press('Shift+Tab');
    const back = await page.evaluate(() => document.activeElement.className);
    check(tag + 'au clavier : Flèche bas depuis la recherche et Tab depuis « Organiser » mènent au bouton, Flèche haut et Maj + Tab en reviennent',
      down === 'action' && up === 'search' && tab === 'action' && back === 'tts-organize-btn' && (await page.evaluate(() => document.querySelector('.tts-popup').classList.contains('is-open'))), { down, up, tab, back });
    await page.locator('.tts-popup .pp-empty-action').focus();
    await page.keyboard.press('Escape');
    await sleep(200);
    check(tag + 'Échap depuis le bouton referme la liste', await page.evaluate(() => !document.querySelector('.tts-popup').classList.contains('is-open')));
    await click('.tts-trigger');
    await click('.tts-popup .pp-empty-action');
    const made = await page.evaluate(() => ({ open: document.querySelector('.tts-popup').classList.contains('is-open'), clicks: window.__newClicks }));
    check(tag + 'un vrai clic sur « Nouveau document » referme la liste et fait le geste du menu « + »', !made.open && made.clicks === 1, made);
    await page.keyboard.press('Escape');
    await sleep(300);

    // « Organiser » sans document.
    await click('.tts-trigger');
    await click('.tts-organize-btn');
    s = await emptyState(page, '#template-organize-modal', '#template-organize-modal .pp-modal-box');
    check(tag + '« Organiser » sans document : le gabarit et « Nouveau document » cerné (« Nouveau dossier » est le seul bleu de la fenêtre), entiers', whole(s, t.list, false), s);
    await click('#template-organize-modal .pp-empty-action');
    check(tag + 'son vrai clic ferme « Organiser » et fait le geste du menu « + »',
      await page.evaluate(() => getComputedStyle(document.getElementById('template-organize-modal')).display === 'none' && window.__newClicks === 2));
    // 1) « Tables liées ».
    await click('.ProseMirror');
    await click('#btn-link-rules');
    s = await emptyState(page, '#link-rules-list', '#link-rules-modal .pp-modal-box');
    check(tag + '« Tables liées » sans lien : icône, titre, phrase et bouton bleu, entiers dans la fenêtre sans défiler, lisibles (>= 4,5:1)', whole(s, t.linked, true), s);
    const scroll = await page.evaluate(() => { const l = document.getElementById('link-rules-list'); return { view: l.clientHeight, all: l.scrollHeight }; });
    check(tag + 'la liste de la fenêtre ne défile pas', scroll.all <= scroll.view + 1, scroll);
    await click('#link-rules-list .pp-empty-action');
    await sleep(250);
    const after = await page.evaluate(() => ({
      modal: getComputedStyle(document.getElementById('link-rules-modal')).display,
      inEditor: !!document.activeElement && !!document.activeElement.closest('.ProseMirror'),
      typed: document.querySelector('.ProseMirror').textContent,
      suggestions: (() => { const b = document.getElementById('autocomplete-box'); return b && b.checkVisibility() ? b.getBoundingClientRect().height : 0; })(),
    }));
    check(tag + 'un vrai clic sur ce bouton ferme la fenêtre et ouvre la liste des variables dans le texte (curseur dans le texte, caractère déclencheur posé)',
      after.modal === 'none' && after.inEditor && after.typed.includes('#') && after.suggestions > 30, after);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Backspace');
    await sleep(300);

    // 2) Le plan sans titre.
    await click('#v2-outline-tab');
    s = await emptyState(page, '.pp-outline', '.pp-outline');
    check(tag + 'le plan d’un document sans titre : icône, titre, phrase et bouton cerné (« Exporter » reste le seul bleu), entiers et en haut du volet', whole(s, t.outline, false) && s.top < 60, s);
    await click('.pp-outline .pp-empty-action');
    await page.keyboard.type('Chapitre');
    await sleep(600);
    const headed = await page.evaluate(() => ({
      h1: Array.from(document.querySelectorAll('.ProseMirror h1')).map(h => h.textContent),
      items: Array.from(document.querySelectorAll('.pp-outline-item')).map(b => b.textContent),
      empty: document.querySelector('.pp-outline-empty').checkVisibility(),
      inEditor: !!document.activeElement.closest('.ProseMirror'),
    }));
    check(tag + 'un vrai clic sur ce bouton fait du paragraphe un Titre 1 où l’on tape : le titre arrive dans le plan, le vide s’efface',
      headed.h1.join() === 'Chapitre' && headed.items.join() === 'Chapitre' && !headed.empty && headed.inEditor, headed);
    // En Lecture, le plan vide n'offre pas d'écrire.
    await page.evaluate(() => { const ed = EditorCore.getEditor(); ed.commands.setContent('<p>Sans titre</p>', true); });
    await click('#btn-mode-read');          // le changement de mode referme le plan
    await sleep(500);
    await click('#v2-outline-tab');
    s = await emptyState(page, '.pp-outline', '.pp-outline');
    check(tag + 'en Lecture, le plan vide garde son titre et sa phrase, sans bouton qui écrirait', s.shown && s.title === t.outline[0] && s.action === null, s);
    if (await page.isVisible('.pp-outline-close')) await click('.pp-outline-close');
    await click('#btn-mode-edit');
    await sleep(500);

    check(tag + 'aucune erreur de page', realErrors(w).length === 0, realErrors(w));
  } finally {
    await w.close();
  }

  // 4) Une recherche sans résultat, avec des documents.
  const x = await open({ spec: { ...SPEC, models: { count: 2 } }, port: PORT, lang, theme });
  const p = x.page;
  const click2 = async selector => { await p.click(selector); await sleep(350); };
  try {
    await click2('.tts-trigger');
    await p.locator('.tts-head input').fill('zzzz');
    await sleep(350);
    let s = await emptyState(p, '.tts-popup', '.tts-popup');
    check(tag + 'une recherche sans résultat dans la liste : « Effacer la recherche » cerné, entier', whole(s, t.search, false), s);
    await click2('.tts-popup .pp-empty-action');
    const cleared = await p.evaluate(() => ({ open: document.querySelector('.tts-popup').classList.contains('is-open'), value: document.querySelector('.tts-head input').value, rows: document.querySelectorAll('.tts-popup .tts-row-leaf').length, focus: document.activeElement === document.querySelector('.tts-head input') }));
    check(tag + 'son vrai clic vide le champ, rend les deux documents et garde la liste ouverte, curseur dans la recherche', cleared.open && cleared.value === '' && cleared.rows === 2 && cleared.focus, cleared);
    await click2('.tts-organize-btn');
    await p.locator('#template-organize-search').fill('zzzz');
    await sleep(400);
    s = await emptyState(p, '#template-organize-modal', '#template-organize-modal .pp-modal-box');
    check(tag + 'la même recherche dans « Organiser » : « Effacer la recherche » cerné, entier', whole(s, t.search, false), s);
    await click2('#template-organize-modal .pp-empty-action');
    const restored = await p.evaluate(() => ({ value: document.getElementById('template-organize-search').value, rows: document.querySelectorAll('#template-organize-modal [data-key]').length, empty: !!document.querySelector('#template-organize-modal .pp-empty') }));
    check(tag + 'son vrai clic rend les documents', restored.value === '' && restored.rows >= 2 && !restored.empty, restored);
    check(tag + 'aucune erreur de page (documents)', realErrors(x).length === 0, realErrors(x));
  } finally {
    await x.close();
  }
}

await run('fr', 'light');
await run('en', 'dark');
await stopServer();
console.log(`\n${total - failures}/${total} passés`);
process.exit(failures ? 1 : 0);
