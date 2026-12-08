#!/usr/bin/env node
// Commenter une modification proposée du suivi (demande d'Antoine du 08/12 : « dans le suivi des modifs il faudrait pouvoir ajouter des commentaires sur une proposition de modif »), à la VRAIE souris et au
// vrai clavier, dans le panneau de 700x400 d'Antoine, en français clair puis en anglais sombre. Le commentaire est un fil ordinaire posé sur toute la portée de la modification (ce qu'elle ajoute et ce qu'elle retire) ;
// le lien entre la modification et ses fils est leur recouvrement dans le texte (js/comments.js : suggestionCommentState, commentOnRange ; js/floating-toolbars.js ; js/track-changes-pane.js).
//   1) la barre « Accepter / Refuser » a un bouton « Commenter » (après « Refuser », avant « Proposé par … »), lisible, atteignable, dans la fenêtre ;
//   2) il ouvre la fenêtre d'un fil neuf sur TOUTE la modification (le texte retiré et le texte posé), sans créer de modification suivie ni changer le texte ; la fenêtre dit qui a proposé quoi, la barre lui laisse la place ;
//   3) le premier message publié : une ligne dans la table, un fil dont l'extrait garde un espace entre le texte retiré et le texte posé ;
//   4) un clic sur le texte de la modification ouvre la barre, pas la fenêtre du fil ; le bouton devient « Commentaire (1) » et ouvre CE fil (pas un deuxième) ;
//   5) le volet « Modifications » : bouton de commentaire à chaque ligne, dernier mot et nombre de messages sous l'extrait, le bouton d'une ligne sans fil en commence un ; l'onglet « Commentaires » dit « Sur une modification de … » ;
//   6) ce que deviennent les fils : remplacement accepté = fil gardé, ajout refusé = fil parti avec son texte, suppression refusée = fil gardé ;
//   7) les boutons grisés AVEC leur raison : sans droit de commenter (la barre et le volet), colonne ou ligne de tableau (rien à commenter), affichage autre que « Toutes les marques » ; un fil déjà posé reste ouvrable.
// Lancé par run-headless.mjs (groupe Node « suggestionCommentMouse », cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-suggestion-comment-mouse.mjs
import { open, stopServer, sleep, click } from './load-lib.mjs';

const PORT = Number(process.env.SUGGESTION_COMMENT_PORT || 9171);
const SPEC = { tables: [{ id: 'PbClients', rows: 2, columns: [{ id: 'Nom', type: 'Text' }] }] };
const DOC = '<p>Votre dossier sera traité <del data-id="1">sous 15 jours</del><ins data-id="1">sous 30 jours</ins> à compter de la réception.</p>'
  + '<p>Ajout : <ins data-id="2">une phrase ajoutée par Béatrice.</ins> Fin.</p>'
  + '<p>Suppression : <del data-id="3">un passage retiré par Jean.</del> Fin.</p>'
  + '<p>Un dernier paragraphe de texte ordinaire pour cliquer dehors.</p>';
const META = {
  1: { author: 'beatrice.martin@example.org', authorName: 'Béatrice Martin', createdAt: '2026-12-08T08:12:00.000Z' },
  2: { author: 'beatrice.martin@example.org', authorName: 'Béatrice Martin', createdAt: '2026-12-08T08:13:00.000Z' },
  3: { author: 'jean.dupont@example.org', authorName: 'Jean Dupont', createdAt: '2026-12-08T08:14:00.000Z' },
};
const FIRST = 'Pourquoi 30 jours ? Le décret en prévoit 15.';
const SECOND = 'Cette phrase est-elle utile ?';
const THIRD = 'Je garde ce passage.';
const TEXTS = {
  fr: { comment: 'Commenter', commentN: 'Commentaire (1)', tip: 'Commenter cette modification', tipOpen: 'Ouvrir la discussion sur cette modification', by: 'Modification proposée par Béatrice Martin', byJean: 'Modification proposée par Jean Dupont',
    swap: '«\u00a0sous 15 jours\u00a0» \u2192 «\u00a0sous 30 jours\u00a0»', add: '+ «\u00a0une phrase ajoutée par Béatrice.\u00a0»', onSuggestion: 'Sur une modification de Béatrice Martin', one: '1 commentaire', noRight: 'Indisponible : les commentaires ne sont pas autorisés pour vous dans ce document',
    rowComment: 'Commenter : Ajout', rowOpen: 'Ouvrir la discussion : Remplacement', needsAll: 'Indisponible : choisir l\'affichage « Toutes les marques » pour commenter une modification', noText: 'Indisponible : cette modification n\'a pas de texte à commenter. Sélectionner un texte pour le commenter.' },
  en: { comment: 'Comment', commentN: 'Comment (1)', tip: 'Comment on this change', tipOpen: 'Open the discussion on this change', by: 'Change proposed by Béatrice Martin', byJean: 'Change proposed by Jean Dupont',
    swap: '“sous 15 jours” → “sous 30 jours”', add: '+ “une phrase ajoutée par Béatrice.”', onSuggestion: 'On a change by Béatrice Martin', one: '1 comment', noRight: 'Unavailable: comments are not allowed for you in this document',
    rowComment: 'Comment: Addition', rowOpen: 'Open the discussion: Replacement', needsAll: 'Unavailable: choose the “All markup” display to comment on a change', noText: 'Unavailable: this change has no text to comment on. Select some text to comment on it.' },
};

let total = 0, failures = 0;
function check(name, pass, notes) {
  total++;
  if (pass) console.log('  ok   - ' + name);
  else { failures++; console.log('  FAIL - ' + name + (notes !== undefined ? ' (' + JSON.stringify(notes) + ')' : '')); }
}
const realErrors = w => w.errors.filter(e => !/Failed to load resource|ERR_TUNNEL|net::ERR_/.test(e));
const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
const lum = c => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const rgb = s => s.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
const contrast = (a, b) => { const x = lum(rgb(a)), y = lum(rgb(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

// La barre « Accepter / Refuser / Commenter » : ouverte ou non, chaque bouton (texte, info-bulle, centre, grisé, atteignable, couleurs), l'étiquette de l'auteur, le cadre.
const bar = page => page.evaluate(() => {
  const el = document.querySelector('.v2-suggest-toolbar');
  if (!el) return { visible: false, buttons: [], label: null };
  const effectiveBg = (node) => { for (let n = node; n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if (!/rgba\(.*,\s*0\)|transparent/.test(c)) return c; } return 'rgb(255, 255, 255)'; };
  const r = el.getBoundingClientRect();
  const buttons = [...el.querySelectorAll('button')].map((b) => {
    const br = b.getBoundingClientRect();
    const hit = document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2);
    return { action: b.dataset.action, text: b.textContent.trim(), title: b.title, x: br.left + br.width / 2, y: br.top + br.height / 2, left: br.left, right: br.right, disabled: b.getAttribute('aria-disabled') === 'true', reachable: hit === b || b.contains(hit), color: getComputedStyle(b).color, bg: effectiveBg(b) };
  });
  const labelEl = el.querySelector('.v2-suggest-author');
  const label = labelEl && !labelEl.hidden ? { left: labelEl.getBoundingClientRect().left, text: labelEl.textContent } : null;
  return { visible: el.classList.contains('visible'), left: r.left, top: r.top, right: r.right, bottom: r.bottom, buttons, label };
});
// La fenêtre d'un fil : ouverte, son cadre, la ligne de la modification, les messages, le focus, la saisie.
const popup = page => page.evaluate(() => {
  const pop = document.getElementById('v2-comment-popup');
  const shown = !!pop && pop.style.display !== 'none';
  if (!shown) return { open: false };
  const r = pop.getBoundingClientRect();
  const ctx = pop.querySelector('.v2-comment-popup-suggestion');
  return {
    open: true, left: r.left, top: r.top, right: r.right, bottom: r.bottom,
    who: ctx ? ctx.querySelector('.v2-comment-popup-suggestion-who').textContent : null,
    change: ctx && ctx.querySelector('.v2-comment-popup-suggestion-change') ? ctx.querySelector('.v2-comment-popup-suggestion-change').textContent : null,
    messages: Array.from(pop.querySelectorAll('.v2-comment-popup-text')).map(e => e.textContent),
    replyFocused: document.activeElement === pop.querySelector('.v2-comment-popup-reply'),
  };
});
const doc = page => page.evaluate(() => {
  const html = Editor.getHTML();
  const rows = (window.__gristStub.state.rows.Publipostage_Commentaires || { Texte: [] }).Texte.slice();
  return {
    ins: (html.match(/<ins /g) || []).length, del: (html.match(/<del /g) || []).length,
    insMarks: document.querySelectorAll('.tiptap ins .comment-mark').length, delMarks: document.querySelectorAll('.tiptap del .comment-mark').length, marks: document.querySelectorAll('.tiptap .comment-mark').length,
    text: document.querySelector('.tiptap').textContent, rows,
    threads: Comments.listThreads().map(t => ({ id: t.id, quote: t.quote, count: t.count })),
  };
});
async function moveTo(page, x, y) { await page.mouse.move(x - 14, y, { steps: 2 }); await page.mouse.move(x, y, { steps: 3 }); }
async function realClick(page, selector, wait = 350) {
  const c = await page.evaluate((sel) => {
    const e = document.querySelector(sel); if (!e) return null;
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, selector);
  if (!c) throw new Error('introuvable : ' + selector);
  await moveTo(page, c.x, c.y);
  await page.mouse.click(c.x, c.y);
  await sleep(wait);
}
// Le milieu d'un texte du document, pour viser à la vraie souris (le texte entier, ou le point que rien ne recouvre).
const rectOf = (page, text) => page.evaluate((t) => {
  const walker = document.createTreeWalker(document.querySelector('.tiptap'), NodeFilter.SHOW_TEXT);
  for (let n; (n = walker.nextNode());) {
    const i = n.textContent.indexOf(t); if (i < 0) continue;
    const range = document.createRange(); range.setStart(n, i); range.setEnd(n, i + t.length);
    const rect = range.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }
  return null;
}, text);
async function clickText(page, text, wait = 450) {
  const r = await rectOf(page, text);
  if (!r) throw new Error('texte introuvable : ' + text);
  await sleep(600);
  await moveTo(page, r.x, r.y);
  await page.mouse.click(r.x, r.y);
  await sleep(wait);
}
const barWithLabel = async (page) => { let b = await bar(page); for (let i = 0; i < 12 && !(b.label); i++) { await sleep(100); b = await bar(page); } return b; };
// Le menu s'ouvre au survol : le pointeur le quitte ensuite, sinon il recouvre le volet qu'il vient d'ouvrir.
const menuClick = async (page, selector) => { await page.hover('#v2-btn-collab'); await sleep(250); await page.click(selector); await sleep(450); await page.mouse.move(40, 390, { steps: 4 }); await sleep(450); };
// Le volet « Modifications » ouvert : la ligne du menu le ferme quand il est déjà ouvert sur cet onglet.
const openChangesPane = async (page) => {
  if (await page.evaluate(() => TrackChangesPane.isOpen() && TrackChangesPane.tab() === 'changes')) return;
  await menuClick(page, '#v2-btn-track-pane');
};
// Les lignes du volet : pour chaque ligne, ce qu'elle montre et l'état de son bouton de commentaire.
const paneRows = (page, panel) => page.evaluate((id) => {
  return Array.from(document.querySelectorAll('#' + id + ' .pp-trackpane-item')).map((item) => {
    const comment = item.querySelector('.pp-trackpane-comment');
    return {
      text: item.querySelector('.pp-trackpane-go').textContent,
      excerpt: (item.querySelector('.pp-trackpane-excerpt') || {}).textContent || '',
      meta: (item.querySelector('.pp-trackpane-meta') || {}).textContent || '',
      metas: Array.from(item.querySelectorAll('.pp-trackpane-meta')).map(e => e.textContent),
      commentLabel: comment ? comment.getAttribute('aria-label') : null, commentDisabled: comment ? comment.getAttribute('aria-disabled') === 'true' : null,
      commentTitle: comment ? comment.title : null,
    };
  });
}, panel);
async function clickPaneComment(page, rowIndex) {
  const c = await page.evaluate((i) => {
    const b = document.querySelectorAll('#pp-track-panel-changes .pp-trackpane-item')[i].querySelector('.pp-trackpane-comment');
    b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, rowIndex);
  await moveTo(page, c.x, c.y);
  await page.mouse.click(c.x, c.y);
  await sleep(500);
}
async function clickPaneAction(page, rowIndex, cls) {
  const c = await page.evaluate(([i, k]) => {
    const b = document.querySelectorAll('#pp-track-panel-changes .pp-trackpane-item')[i].querySelector(k);
    b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, [rowIndex, cls]);
  await moveTo(page, c.x, c.y);
  await page.mouse.click(c.x, c.y);
  await sleep(500);
}

async function pass(lang, theme, tag) {
  const T = TEXTS[lang];
  const w = await open({ spec: SPEC, port: PORT, settleMs: 1500, theme, lang });
  try {
    const { page } = w;
    await page.evaluate(([html, meta]) => {
      window.__gristStub.setUserEmail('antoine@example.org'); window.__gristStub.setUserName('Antoine');
      Editor.setHTML(html, meta);
      document.getElementById('template-name').value = 'Commenter une modification';
    }, [DOC, META]);
    await click(page, '#btn-save');
    await sleep(900);
    await page.mouse.move(40, 390, { steps: 4 });
    await sleep(300);
    const start = await doc(page);
    check(`${tag} : le document de départ a trois modifications (deux retraits, deux ajouts) et aucun commentaire`, start.ins === 2 && start.del === 2 && start.marks === 0 && start.threads.length === 0, start);

    console.log(`\n[${tag}] la barre de la modification`);
    await clickText(page, 'sous 30 jours');
    let b = await barWithLabel(page);
    check(`${tag} : un clic sur le texte ajouté ouvre la barre avec trois boutons : ${T.comment} après « Refuser »`, b.visible && b.buttons.map(x => x.action).join() === 'accept,reject,comment' && b.buttons[2].text === T.comment, b.buttons.map(x => [x.action, x.text]));
    const cb = b.buttons.find(x => x.action === 'comment');
    check(`${tag} : « ${T.comment} » est atteignable, non grisé, avant l'étiquette de l'auteur, la barre entière dans la fenêtre`,
      !!cb && cb.reachable && !cb.disabled && !!b.label && cb.right <= b.label.left + 1 && b.left >= 0 && b.right <= 700 && b.top >= 0 && b.bottom <= 400, { cb, label: b.label, bar: [b.left, b.top, b.right, b.bottom] });
    check(`${tag} : son info-bulle : « ${T.tip} »`, !!cb && cb.title === T.tip, cb && cb.title);
    check(`${tag} : son texte se lit (4,5:1 au moins)`, !!cb && contrast(cb.color, cb.bg) >= 4.5, cb && [cb.color, cb.bg, contrast(cb.color, cb.bg)]);

    console.log(`\n[${tag}] « ${T.comment} » ouvre un fil sur toute la modification`);
    await moveTo(page, cb.x, cb.y);
    await page.mouse.click(cb.x, cb.y);
    await sleep(700);
    let p = await popup(page);
    let d = await doc(page);
    check(`${tag} : la fenêtre d'un fil neuf s'ouvre, entière dans la fenêtre, la saisie au clavier`, p.open && p.replyFocused && p.left >= 0 && p.right <= 700 && p.top >= 0 && p.bottom <= 400, p);
    check(`${tag} : elle dit qui a proposé quoi : « ${T.by} », « ${T.swap} »`, p.who === T.by && p.change === T.swap, [p.who, p.change]);
    check(`${tag} : la marque couvre le texte retiré ET le texte posé, sans créer de modification ni changer le texte`, d.insMarks >= 1 && d.delMarks >= 1 && d.ins === 2 && d.del === 2 && d.text === start.text, d);
    b = await bar(page);
    check(`${tag} : la barre laisse la place à la fenêtre`, !b.visible, b);
    await page.keyboard.type(FIRST);
    await realClick(page, '.v2-comment-popup-post', 800);
    p = await popup(page);
    d = await doc(page);
    check(`${tag} : « Publier » écrit une ligne ; la fenêtre garde le message et la ligne de la modification`, d.rows.length === 1 && d.rows[0] === FIRST && p.open && p.messages[0] === FIRST && p.who === T.by, { rows: d.rows, p });
    check(`${tag} : le fil cite les deux textes, un espace entre eux`, d.threads.length === 1 && d.threads[0].quote === 'sous 15 jours sous 30 jours', d.threads);

    console.log(`\n[${tag}] un clic sur le texte ouvre la barre, pas la fenêtre ; le bouton ouvre CE fil`);
    await realClick(page, '.v2-comment-popup-close', 300);
    await page.mouse.move(40, 390, { steps: 3 });
    await sleep(300);
    p = await popup(page);
    check(`${tag} : la fenêtre est fermée`, !p.open, p);
    await clickText(page, 'sous 30 jours', 600);
    p = await popup(page);
    b = await barWithLabel(page);
    const again = b.buttons.find(x => x.action === 'comment');
    check(`${tag} : le clic sur le texte commenté de la modification n'ouvre pas la fenêtre, la barre s'ouvre`, !p.open && b.visible, { p, bar: b.visible });
    check(`${tag} : le bouton dit « ${T.commentN} » et son info-bulle « ${T.tipOpen} »`, !!again && again.text === T.commentN && again.title === T.tipOpen && !again.disabled, again);
    await moveTo(page, again.x, again.y);
    await page.mouse.click(again.x, again.y);
    await sleep(700);
    p = await popup(page);
    d = await doc(page);
    check(`${tag} : il ouvre le fil existant (son message, la ligne de la modification), sans en créer un deuxième`, p.open && p.messages.length === 1 && p.messages[0] === FIRST && p.who === T.by && d.threads.length === 1 && d.rows.length === 1, { p, threads: d.threads });
    await realClick(page, '.v2-comment-popup-close', 300);

    console.log(`\n[${tag}] le volet « Modifications »`);
    await page.mouse.move(40, 390, { steps: 3 });
    await menuClick(page, '#v2-btn-track-pane');
    let rows = await paneRows(page, 'pp-track-panel-changes');
    check(`${tag} : trois lignes, chacune avec son bouton de commentaire`, rows.length === 3 && rows.every(r => r.commentLabel !== null), rows);
    check(`${tag} : la ligne du remplacement montre le dernier mot et « ${T.one} », son bouton ouvre la discussion (« ${T.rowOpen} »)`,
      rows[0].excerpt.includes(FIRST) && rows[0].meta === T.one && rows[0].commentLabel === T.rowOpen && !rows[0].commentDisabled, rows[0]);
    check(`${tag} : une ligne sans fil n'a ni dernier mot ni nombre ; son bouton est « ${T.rowComment} »`, rows[1].excerpt === '' && rows[1].meta === '' && rows[1].commentLabel === T.rowComment && !rows[1].commentDisabled, rows[1]);
    await clickPaneComment(page, 1);
    p = await popup(page);
    check(`${tag} : le bouton d'une ligne sans fil ouvre un fil neuf, avec « ${T.by} » et « ${T.add} »`, p.open && p.replyFocused && p.who === T.by && p.change === T.add, { p, dialogs: w.dialogs, errors: realErrors(w) });
    await page.keyboard.type(SECOND);
    await realClick(page, '.v2-comment-popup-post', 800);
    rows = await paneRows(page, 'pp-track-panel-changes');
    d = await doc(page);
    check(`${tag} : la ligne de l'ajout montre son dernier mot et « ${T.one} » ; deux fils, deux lignes dans la table`, rows[1].excerpt.includes(SECOND) && rows[1].meta === T.one && d.threads.length === 2 && d.rows.length === 2, { row: rows[1], threads: d.threads });
    await realClick(page, '.v2-comment-popup-close', 300);

    console.log(`\n[${tag}] l'onglet « Commentaires »`);
    await page.mouse.move(40, 390, { steps: 3 });
    await page.click('#pp-track-tab-comments');
    await sleep(500);
    const threadRows = await page.evaluate(() => Array.from(document.querySelectorAll('#pp-track-panel-comments .pp-trackpane-item')).map(i => Array.from(i.querySelectorAll('.pp-trackpane-meta')).map(e => e.textContent)));
    check(`${tag} : chaque fil dit « ${T.onSuggestion} »`, threadRows.length === 2 && threadRows.every(m => m[0] === T.onSuggestion), threadRows);
    await page.click('#pp-track-tab-changes');
    await sleep(400);

    console.log(`\n[${tag}] ce que deviennent les fils quand la modification est décidée`);
    await clickPaneAction(page, 0, '.pp-trackpane-accept');
    d = await doc(page);
    check(`${tag} : remplacement accepté : le texte posé reste et son fil avec lui`, d.text.includes('sous 30 jours') && !d.text.includes('sous 15 jours') && d.threads.some(t => t.quote === 'sous 30 jours'), d);
    rows = await paneRows(page, 'pp-track-panel-changes');
    await clickPaneAction(page, 0, '.pp-trackpane-reject');
    d = await doc(page);
    check(`${tag} : ajout refusé : le texte part et son fil avec lui (un seul fil reste : celui du texte accepté)`, !d.text.includes('une phrase ajoutée') && d.threads.length === 1 && d.threads[0].quote === 'sous 30 jours', d);
    rows = await paneRows(page, 'pp-track-panel-changes');
    check(`${tag} : il ne reste que la suppression de Jean dans le volet`, rows.length === 1 && rows[0].text.includes('un passage retiré par Jean.'), rows);
    await clickPaneComment(page, 0);
    p = await popup(page);
    check(`${tag} : suppression : « ${T.byJean} », « − … »`, p.open && p.who === T.byJean && /^[−-] /.test(p.change || '') && (p.change || '').includes('un passage retiré par Jean.'), p);
    await page.keyboard.type(THIRD);
    await realClick(page, '.v2-comment-popup-post', 800);
    await realClick(page, '.v2-comment-popup-close', 300);
    await page.mouse.move(40, 390, { steps: 3 });
    await clickPaneAction(page, 0, '.pp-trackpane-reject');
    d = await doc(page);
    check(`${tag} : suppression refusée : le passage reste et son fil avec lui`, d.text.includes('un passage retiré par Jean.') && d.threads.some(t => t.quote === 'un passage retiré par Jean.') && d.threads.length === 2, d);

    console.log(`\n[${tag}] les boutons grisés, avec leur raison`);
    await page.evaluate(() => Editor.setHTML('<p>Un ajout <ins data-id="7">sans fil</ins> ici.</p><p>Un autre <ins data-id="8">avec fil</ins> là.</p><p>Texte ordinaire pour cliquer dehors.</p>', {
      7: { author: 'beatrice.martin@example.org', authorName: 'Béatrice Martin', createdAt: '2026-12-08T08:12:00.000Z' }, 8: { author: 'beatrice.martin@example.org', authorName: 'Béatrice Martin', createdAt: '2026-12-08T08:13:00.000Z' } }));
    await sleep(500);
    // Un fil déjà posé sur la deuxième modification (la marque est écrite par le geste lui-même : « Commenter » de la barre).
    await clickText(page, 'avec fil');
    let both = await barWithLabel(page);
    const make = both.buttons.find(x => x.action === 'comment');
    await moveTo(page, make.x, make.y);
    await page.mouse.click(make.x, make.y);
    await sleep(600);
    await page.keyboard.type('Un mot');
    await realClick(page, '.v2-comment-popup-post', 800);
    await realClick(page, '.v2-comment-popup-close', 300);
    await page.evaluate(() => Comments.setPermissions({ canComment: false, readerMode: false }));
    await sleep(300);
    await page.mouse.move(40, 390, { steps: 3 });
    await clickText(page, 'sans fil');
    both = await barWithLabel(page);
    const locked = both.buttons.find(x => x.action === 'comment');
    check(`${tag} : sans le droit de commenter, « ${T.comment} » est grisé avec sa raison (« ${T.noRight} »), toujours dans la barre`, !!locked && locked.disabled && locked.title === T.noRight, locked);
    await page.evaluate(() => document.querySelector('.v2-suggest-toolbar button[data-action="comment"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })));
    await sleep(400);
    p = await popup(page);
    check(`${tag} : un appui sur le bouton grisé n'ouvre aucune fenêtre ni ne pose de marque`, !p.open && (await doc(page)).marks === 1, p);
    await page.mouse.move(40, 390, { steps: 3 });
    await clickText(page, 'avec fil');
    both = await barWithLabel(page);
    const open2 = both.buttons.find(x => x.action === 'comment');
    check(`${tag} : sans le droit de commenter, le fil déjà posé reste ouvrable (« ${T.commentN} », non grisé)`, !!open2 && !open2.disabled && open2.text === T.commentN, open2);
    await page.mouse.move(40, 390, { steps: 3 });
    await openChangesPane(page);
    rows = await paneRows(page, 'pp-track-panel-changes');
    check(`${tag} : dans le volet, sans le droit de commenter : la ligne sans fil est grisée avec sa raison, celle qui a un fil non`, rows.length === 2 && rows[0].commentDisabled && rows[0].commentTitle === T.noRight && !rows[1].commentDisabled, rows);
    await page.evaluate(() => Comments.setPermissions({ canComment: true, readerMode: false }));
    await sleep(400);
    await page.selectOption('.pp-trackpane-view', 'simple');
    await sleep(500);
    rows = await paneRows(page, 'pp-track-panel-changes');
    check(`${tag} : hors de « Toutes les marques », le bouton de la ligne sans fil est grisé (« ${T.needsAll} »), celui de la ligne avec fil ne l'est pas`, rows[0].commentDisabled && rows[0].commentTitle === T.needsAll && !rows[1].commentDisabled, rows);
    await page.selectOption('.pp-trackpane-view', 'all');
    await sleep(400);
    const columnState = await page.evaluate(() => {
      const size = EditorCore.getEditor().state.doc.content.size;
      return { column: Comments.suggestionCommentState({ from: 1, to: size - 1, subject: 'column' }, []).reason, row: Comments.suggestionCommentState({ from: 1, to: size - 1, subject: 'row' }, []).reason, empty: Comments.suggestionCommentState({ from: 0, to: 1, subject: 'block' }, []).reason };
    });
    check(`${tag} : une colonne, une ligne de tableau ou un bloc sans texte n'ont rien à commenter : grisé avec « ${T.noText} »`,
      columnState.column === 'comments.suggestion.noText' && columnState.row === 'comments.suggestion.noText' && columnState.empty === 'comments.suggestion.noText', columnState);
    check(`${tag} : aucune erreur JavaScript pendant le parcours`, realErrors(w).length === 0, realErrors(w));
  } finally { await w.close(); }
}

await pass('fr', 'light', 'clair');
await pass('en', 'dark', 'sombre en anglais');
await stopServer();
console.log(`\n${total - failures}/${total} passés`);
process.exit(failures ? 1 : 0);
