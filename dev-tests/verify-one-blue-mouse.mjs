#!/usr/bin/env node
// Un seul bouton bleu plein par écran, au VRAI clic, à 700x400 (le panneau de Grist) : audit d'interface du 23/12, changement n° 3, validé par le porteur avec sa retouche (« un tick bleu par-dessus »
// pour l'enregistrement automatique, à la place du contour proposé). Avant : Enregistrer et Exporter étaient bleus tous les deux dans un document, et trois boutons l'étaient dans un email.
//   1) dans un document, un seul bouton de l'écran a le fond bleu plein : Exporter ; Enregistrer est un bouton d'icône comme « + », avec une coche bleue posée sur son icône (l'enregistrement
//      automatique est allumé), entière dans le bouton, et son icône reste lisible (>= 4,5:1) ;
//   2) un vrai clic sur « Enregistrement automatique » (menu d'Enregistrer) retire la coche bleue, un second la remet ; le bouton ne change ni de taille ni de place ;
//   3) dans un email (vrai clic sur « Nouvel email »), le seul bouton bleu plein est « Créer l'email » ; Exporter est là, neutre et cerné, son icône lisible (>= 4,5:1), et exporte toujours ;
//   4) revenu dans un document, Exporter est de nouveau le bouton bleu plein ;
//   5) la palette de commandes : « Fermer » n'est plus bleu plein, et ferme toujours au vrai clic ;
//   6) en français clair puis en anglais sombre ; aucune erreur de page.
// Lancé par run-headless.mjs (groupe Node « oneBlueMouse », cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-one-blue-mouse.mjs
import { open, stopServer, sleep, hoverRow, clickHoverRow } from './load-lib.mjs';

const PORT = Number(process.env.ONE_BLUE_PORT || 9048);
const SPEC = { tables: [{ id: 'PbClients', rows: 2, columns: [{ id: 'Nom', type: 'Text' }] }] };

let total = 0, failures = 0;
function check(name, pass, notes) {
  total++;
  if (pass) console.log('  ok   - ' + name);
  else { failures++; console.log('  FAIL - ' + name + (notes !== undefined ? ' (' + JSON.stringify(notes) + ')' : '')); }
}
const realErrors = w => w.errors.filter(e => !/Failed to load resource|ERR_TUNNEL|net::ERR_/.test(e));
const parkMouse = async page => { await page.mouse.move(350, 330, { steps: 3 }); await sleep(450); };

// Ce que l'écran montre : les boutons au fond bleu plein (le jeton du thème en cours, pas une couleur en dur), l'aspect d'Enregistrer et de sa coche, l'aspect d'Exporter.
const screenState = page => page.evaluate(() => {
  const token = v => { const p = document.createElement('i'); p.style.background = v; document.body.appendChild(p); const c = getComputedStyle(p).backgroundColor; p.remove(); return c; };
  const lum = c => {
    const [r, g, b] = (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => { const la = lum(a), lb = lum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
  const opaque = el => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c; } return 'rgb(255, 255, 255)'; };
  const blue = token('var(--fill, var(--accent-solid))');
  const seen = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && el.checkVisibility() && r.bottom > 0 && r.top < innerHeight; };
  const solid = Array.from(document.querySelectorAll('button')).filter(b => !b.closest('.pp-modal, .modal') && seen(b) && getComputedStyle(b).backgroundColor === blue).map(b => b.id || b.className || b.textContent.trim());
  const box = el => { const r = el.getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; };
  const save = document.getElementById('btn-save'), plus = document.getElementById('btn-new'), exp = document.getElementById('btn-export-pdf');
  const tick = save.querySelector('.save-auto-tick');
  const s = save.getBoundingClientRect(), t = tick ? tick.getBoundingClientRect() : null;
  const glyph = el => getComputedStyle(el, '::before').backgroundColor;
  return {
    blue, solid,
    save: { ...box(save), bg: getComputedStyle(save).backgroundColor, sameAsPlus: getComputedStyle(save).backgroundColor === getComputedStyle(plus).backgroundColor && glyph(save) === glyph(plus), contrast: Math.round(ratio(glyph(save), opaque(save)) * 100) / 100,
      off: save.classList.contains('is-autosave-off'), label: save.getAttribute('aria-label'), text: save.textContent },
    tick: tick ? { shown: tick.checkVisibility(), bg: getComputedStyle(tick).backgroundColor, mark: getComputedStyle(tick, '::before').backgroundColor, onAccent: token('var(--on-accent)'), w: Math.round(t.width), h: Math.round(t.height),
      inside: t.left >= s.left - 0.5 && t.right <= s.right + 0.5 && t.top >= s.top - 0.5 && t.bottom <= s.bottom + 0.5, hidden: tick.getAttribute('aria-hidden'),
      halo: Math.round(ratio(getComputedStyle(tick).backgroundColor, opaque(save)) * 100) / 100 } : null,
    exp: { ...box(exp), bg: getComputedStyle(exp).backgroundColor, border: getComputedStyle(exp).borderTopColor, contrast: Math.round(ratio(glyph(exp), opaque(exp)) * 100) / 100, shown: seen(exp) },
    autosaveRow: (document.getElementById('v2-btn-autosave') || { getAttribute: () => null }).getAttribute('aria-checked'),
    type: document.documentElement.classList.contains('pp-type-email') ? 'email' : 'autre',
  };
});

async function run(lang, theme) {
  const tag = `[${lang} ${theme}] `;
  console.log(`\n[${lang === 'fr' ? 'français' : 'anglais'} ${theme === 'dark' ? 'sombre' : 'clair'}]`);
  const w = await open({ spec: SPEC, port: PORT, lang, theme });
  const { page } = w;
  try {
    await parkMouse(page);
    // 1) Dans un document.
    let s = await screenState(page);
    check(tag + 'dans un document, un seul bouton de l’écran a le fond bleu plein : Exporter', s.solid.length === 1 && s.solid[0] === 'btn-export-pdf', s.solid);
    check(tag + 'Enregistrer est un bouton d’icône comme « + » (même fond, même couleur d’icône), lisible (>= 4,5:1), sans texte, nommé pour un lecteur d’écran', s.save.sameAsPlus && s.save.bg !== s.blue && s.save.contrast >= 4.5 && s.save.text === '' && !!s.save.label, s.save);
    check(tag + 'l’enregistrement automatique est allumé : une coche bleue est posée sur l’icône d’Enregistrer (pastille au bleu du thème, coche au jeton --on-accent, 10 px au moins, entière dans le bouton, visible sur son fond à 3:1 au moins, cachée aux lecteurs d’écran)',
      !!s.tick && s.tick.shown && s.tick.bg === s.blue && s.tick.mark === s.tick.onAccent && s.tick.w >= 10 && s.tick.h >= 10 && s.tick.inside && s.tick.halo >= 3 && s.tick.hidden === 'true' && !s.save.off && s.autosaveRow === 'true', { tick: s.tick, row: s.autosaveRow });
    const before = s.save;

    // 2) Couper puis rallumer l'enregistrement automatique, au vrai clic dans le menu d'Enregistrer.
    await clickHoverRow(page, '#btn-save', '#v2-btn-autosave');
    await parkMouse(page);
    s = await screenState(page);
    check(tag + 'un vrai clic sur « Enregistrement automatique » le coupe : la coche bleue part, Enregistrer ne change ni de taille ni de place, Exporter reste le seul bleu plein',
      s.autosaveRow === 'false' && s.save.off && !!s.tick && !s.tick.shown && s.save.w === before.w && s.save.h === before.h && s.save.left === before.left && s.save.top === before.top && s.solid.length === 1 && s.solid[0] === 'btn-export-pdf',
      { row: s.autosaveRow, tick: s.tick, save: s.save, solid: s.solid });
    await clickHoverRow(page, '#btn-save', '#v2-btn-autosave');
    await parkMouse(page);
    s = await screenState(page);
    check(tag + 'un second clic le rallume : la coche bleue revient', s.autosaveRow === 'true' && !s.save.off && !!s.tick && s.tick.shown && s.tick.bg === s.blue, { row: s.autosaveRow, tick: s.tick });

    // 3) Dans un email.
    await clickHoverRow(page, '#btn-new', '#v2-btn-new-email');
    await sleep(1200);
    await parkMouse(page);
    s = await screenState(page);
    check(tag + 'dans un email (vrai clic sur « Nouvel email »), le seul bouton bleu plein est « Créer l’email »', s.type === 'email' && s.solid.length === 1 && s.solid[0] === 'btn-create-email', { type: s.type, solid: s.solid });
    check(tag + 'Exporter est toujours là, neutre et cerné (plus de fond bleu, un bord visible), son icône lisible (>= 4,5:1)', s.exp.shown && s.exp.bg !== s.blue && s.exp.border !== s.exp.bg && !/rgba\(0, 0, 0, 0\)/.test(s.exp.border) && s.exp.contrast >= 4.5, s.exp);
    check(tag + 'la coche bleue d’Enregistrer y est aussi', !!s.tick && s.tick.shown && s.tick.bg === s.blue, s.tick);
    const menu = await hoverRow(page, '#btn-export-pdf', '#v2-export-pdf-flyout .v2-hover-row[data-export-lines="one"]').then(() => true).catch(e => String(e.message).split('\n')[0]);
    check(tag + 'son menu s’ouvre toujours au survol (« Une seule ligne » se rejoint à la souris)', menu === true, menu);
    await parkMouse(page);

    // 4) Retour dans un document.
    await clickHoverRow(page, '#btn-new', '#v2-btn-new-document');
    await sleep(1200);
    await parkMouse(page);
    s = await screenState(page);
    check(tag + 'revenu dans un document (vrai clic sur « Nouveau document »), Exporter est de nouveau le seul bouton bleu plein', s.type === 'autre' && s.solid.length === 1 && s.solid[0] === 'btn-export-pdf', { type: s.type, solid: s.solid });

    // 5) La palette de commandes.
    await page.evaluate(() => EditorCore.getEditor().commands.focus());
    await page.keyboard.press('Alt+/');
    await sleep(500);
    const palette = await page.evaluate(() => {
      const token = v => { const p = document.createElement('i'); p.style.background = v; document.body.appendChild(p); const c = getComputedStyle(p).backgroundColor; p.remove(); return c; };
      const modal = document.getElementById('pp-palette-modal');
      const open = !!modal && getComputedStyle(modal).display !== 'none';
      const close = open ? Array.from(modal.querySelectorAll('.pp-modal-actions button')).filter(b => !b.hidden).pop() : null;
      if (!close) return { open };
      const r = close.getBoundingClientRect();
      return { open, text: close.textContent.trim(), solid: getComputedStyle(close).backgroundColor === token('var(--fill, var(--accent-solid))'), at: [r.left + r.width / 2, r.top + r.height / 2],
        solidInWindow: Array.from(modal.querySelectorAll('button')).filter(b => b.checkVisibility() && getComputedStyle(b).backgroundColor === token('var(--fill, var(--accent-solid))')).length };
    });
    check(tag + 'la palette de commandes s’ouvre (Alt + /) ; « Fermer » n’y est plus bleu plein, et aucun bouton de la fenêtre ne l’est', palette.open && !!palette.text && palette.solid === false && palette.solidInWindow === 0, palette);
    if (palette.at) {
      await page.mouse.move(palette.at[0] - 12, palette.at[1], { steps: 2 });
      await page.mouse.click(palette.at[0], palette.at[1]);
      await sleep(350);
    }
    const closed = await page.evaluate(() => { const modal = document.getElementById('pp-palette-modal'); return !modal || getComputedStyle(modal).display === 'none'; });
    check(tag + 'un vrai clic sur « Fermer » ferme toujours la palette', closed === true, closed);

    check(tag + 'aucune erreur de page', realErrors(w).length === 0, realErrors(w).slice(0, 3));
  } catch (e) {
    check(tag + 'le scénario va jusqu’au bout', false, String((e && e.message) || e).split('\n')[0]);
  } finally {
    await w.browser.close();
  }
}

console.log('=== oneBlueMouse (Node, souris réelle, 700x400) ===');
try {
  await run('fr', 'light');
  await run('en', 'dark');
} finally {
  await stopServer();
}
console.log('\n' + (total - failures) + '/' + total + ' passés');
process.exit(failures ? 1 : 0);
