#!/usr/bin/env node
// Un seul grisé, lisible, au VRAI clic à 700x400 (le panneau de Grist) : audit d'interface du 23/12, changement n° 4, validé par le porteur. Avant : en Lecture, 31 des 47 commandes de l'en-tête grisées par
// transparence (contraste 2,0 à 2,9 en sombre, 1,6 à 2,1 en clair), et dix-sept rendus de grisé différents dans l'app. Maintenant (css/greyed.css, js/greyed-frames.js) : texte et icônes au gris moyen,
// sans transparence, à 4,5:1 au moins, et un cadre en tirets autour de chaque groupe d'icônes grisé en entier (un seul quand la barre de mise en forme l'est presque toute).
//   1) en Lecture : chaque commande grisée de l'en-tête est opaque et lisible ; la barre de mise en forme tient dans UN cadre, qui ne prend pas la souris (un vrai clic dit toujours la raison) ;
//   2) en Édition d'un document neuf : aucun cadre ; « indenter » grisé se distingue d'« indenter » utilisable (dans une liste) ;
//   3) dans un email : un cadre par groupe grisé en entier (des voisins en partagent un), aucun autour d'une commande utilisable ;
//   4) dans la fenêtre du macro-modèle, un bouton à bord grisé a son bord en tirets ; les cadres suivent la largeur du panneau et disparaissent quand rien n'est grisé ;
//   5) aucune règle de grisé ne se sert plus de la transparence (lecture des feuilles de style) ;
//   6) en clair puis en sombre ; aucune erreur de page.
// Lancé par run-headless.mjs (groupe Node « greyedMouse », cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-greyed-mouse.mjs
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { open, stopServer, sleep, ROOT } from './load-lib.mjs';

const PORT = Number(process.env.GREYED_PORT || 9068);
const SPEC = { tables: [{ id: 'PbClients', rows: 2, columns: [{ id: 'Nom', type: 'Text' }] }] };

let total = 0, failures = 0;
function check(name, pass, notes) {
  total++;
  if (pass) console.log('  ok   - ' + name);
  else { failures++; console.log('  FAIL - ' + name + (notes !== undefined ? ' (' + JSON.stringify(notes).slice(0, 500) + ')' : '')); }
}
const realErrors = w => w.errors.filter(e => !/Failed to load resource|ERR_TUNNEL|net::ERR_/.test(e));

// L'en-tête tel qu'il est : les commandes grisées (couleur, transparence, contraste), les cadres et ce qu'ils entourent.
const header = page => page.evaluate(() => {
  const lum = c => {
    const [r, g, b] = (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => { const la = lum(a), lb = lum(b); return Math.round((Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05) * 100) / 100; };
  const opaqueBg = el => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c; } return 'rgb(255, 255, 255)'; };
  const seeThrough = el => { let o = 1; for (let e = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); return o; };
  const token = v => { const p = document.createElement('i'); p.style.color = v; document.body.appendChild(p); const c = getComputedStyle(p).color; p.remove(); return c; };
  const shown = el => el.getClientRects().length > 0 && !el.closest('.v2-hover-flyout') && getComputedStyle(el).visibility !== 'hidden';
  const greyed = el => el.matches(':disabled, [aria-disabled="true"], [data-pp-lock-soft]') || !!el.closest('.v2-hf-locked, .pp-access-locked, [data-pp-lock-blocks]');
  const controls = Array.from(document.querySelectorAll('#toolbar-top button')).filter(shown);
  const muted = token('var(--text-muted)');
  const rects = Array.from(document.querySelectorAll('.pp-greyed-frame')).map(f => {
    const r = f.getBoundingClientRect(), s = getComputedStyle(f);
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, style: s.borderTopStyle, events: s.pointerEvents };
  });
  const within = (el, f) => { const r = el.getBoundingClientRect(); return r.left >= f.left - 0.5 && r.right <= f.right + 0.5 && r.top >= f.top - 0.5 && r.bottom <= f.bottom + 0.5; };
  const format = controls.filter(el => el.closest('#v2-toolbar'));
  return {
    greyed: controls.filter(greyed).map(el => ({ id: el.id || el.className, opacity: seeThrough(el), muted: getComputedStyle(el).color === muted, contrast: ratio(getComputedStyle(el).color, opaqueBg(el)) })),
    frames: rects.length,
    dashed: rects.every(f => f.style === 'dashed' && f.events === 'none'),
    framedUsable: controls.filter(el => !greyed(el) && rects.some(f => within(el, f))).map(el => el.id || el.className),
    formatFramed: format.filter(el => rects.some(f => within(el, f))).length, formatAll: format.length, formatGreyed: format.filter(greyed).length,
  };
});
const readable = list => list.length > 0 && list.every(c => c.opacity === 1 && c.muted && c.contrast >= 4.5);
const bad = list => list.filter(c => !(c.opacity === 1 && c.muted && c.contrast >= 4.5)).slice(0, 6);

async function run(theme) {
  const tag = `[${theme === 'dark' ? 'sombre' : 'clair'}] `;
  console.log(`\n${tag}`);
  const w = await open({ spec: SPEC, port: PORT, theme });
  const { page } = w;
  const click = async selector => { await page.click(selector); await sleep(400); };
  try {
    // 2) Document neuf en Édition.
    let h = await header(page);
    check(tag + 'en Édition d’un document neuf : aucun cadre, et les commandes grisées de l’en-tête sont opaques, au gris moyen, à 4,5:1 au moins', h.frames === 0 && readable(h.greyed), { frames: h.frames, bad: bad(h.greyed) });
    const indent = () => page.evaluate(() => { const b = document.getElementById('v2-btn-indent'); return { off: b.disabled || b.hasAttribute('data-pp-lock-soft'), color: getComputedStyle(b).color }; });
    const off = await indent();
    await click('.ProseMirror');
    await click('#v2-btn-bullet');
    await page.keyboard.type('Premier');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Second');
    await sleep(300);
    const on = await indent();
    check(tag + '« indenter » utilisable (dans une liste) se distingue d’« indenter » grisé', off.off && !on.off && off.color !== on.color, { off, on });

    // 1) La Lecture.
    await sleep(900);
    await click('#btn-mode-read');
    await sleep(900);
    await page.mouse.move(350, 330, { steps: 3 });
    h = await header(page);
    check(tag + 'en Lecture : les commandes grisées sont opaques, au gris moyen, à 4,5:1 au moins', h.greyed.length > 20 && readable(h.greyed), { n: h.greyed.length, bad: bad(h.greyed) });
    check(tag + 'la barre de mise en forme grisée tient dans un seul cadre en tirets, qui ne prend pas la souris', h.frames === 1 && h.dashed && h.formatFramed === h.formatAll && h.formatGreyed / h.formatAll >= 0.75, h);
    const bold = await page.locator('#v2-btn-bold').boundingBox();
    await page.mouse.click(bold.x + bold.width / 2, bold.y + bold.height / 2);
    await sleep(400);
    const said = await page.evaluate(() => ({ bubble: Array.from(document.querySelectorAll('.pp-lock-bubble, .pp-tip, #status-msg')).filter(e => e.checkVisibility() && e.textContent.trim()).map(e => e.textContent.trim()), reason: document.getElementById('v2-btn-bold').getAttribute('data-pp-lock-reason') || document.getElementById('v2-btn-bold').title }));
    check(tag + 'à travers le cadre, un vrai clic sur « Gras » grisé dit toujours pourquoi', said.bubble.length > 0, said);
    await click('#btn-mode-edit');
    await sleep(900);
    h = await header(page);
    check(tag + 'revenu en Édition, le cadre est parti', h.frames === 0, h.frames);

    // 3) Un email : des groupes grisés en entier.
    await page.evaluate(() => document.getElementById('v2-btn-new-email').click());
    await sleep(1500);
    h = await header(page);
    check(tag + 'dans un email : des cadres autour des seuls groupes grisés en entier, aucune commande utilisable dedans', h.frames >= 2 && h.dashed && h.framedUsable.length === 0 && h.formatFramed >= 6 && h.formatFramed < h.formatAll, h);
    check(tag + 'leurs commandes grisées sont opaques et lisibles', readable(h.greyed), bad(h.greyed));
    const before = await page.evaluate(() => Array.from(document.querySelectorAll('.pp-greyed-frame')).map(f => Math.round(f.getBoundingClientRect().left) + ':' + Math.round(f.getBoundingClientRect().top)).join(' '));
    await page.setViewportSize({ width: 1100, height: 500 });
    await sleep(700);
    h = await header(page);
    const after = await page.evaluate(() => Array.from(document.querySelectorAll('.pp-greyed-frame')).map(f => Math.round(f.getBoundingClientRect().left) + ':' + Math.round(f.getBoundingClientRect().top)).join(' '));
    check(tag + 'quand le panneau s’élargit les cadres suivent leurs commandes', h.frames >= 2 && h.framedUsable.length === 0 && after !== before, { before, after, usable: h.framedUsable });
    await page.setViewportSize({ width: 700, height: 400 });
    await sleep(500);

    // 4) Un bouton à bord grisé : bord en tirets.
    await page.evaluate(() => document.getElementById('v2-btn-new-macro').click());
    await sleep(900);
    const move = await page.evaluate(() => { const b = document.querySelector('.macro-slot-move:disabled'); if (!b) return null; const s = getComputedStyle(b); return { opacity: s.opacity, style: s.borderTopStyle, width: s.borderTopWidth }; });
    check(tag + 'fenêtre du macro-modèle : « monter » grisé est opaque, à bord en tirets', !!move && move.opacity === '1' && move.style === 'dashed' && move.width !== '0px', move);
    check(tag + 'aucune erreur de page', realErrors(w).length === 0, realErrors(w));
  } finally {
    await w.close();
  }
}

// 5) Les feuilles de style : aucune règle de grisé ne se sert de la transparence (les deux exceptions cachent l'étoile au repos).
function transparentRules() {
  const folders = [join(ROOT, 'css'), ...readdirSync(join(ROOT, 'extensions')).map(name => join(ROOT, 'extensions', name))];
  const found = [];
  for (const folder of folders) {
    if (!existsSync(folder)) continue;
    for (const file of readdirSync(folder).filter(name => name.endsWith('.css'))) {
      const css = readFileSync(join(folder, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        if (!/:disabled|aria-disabled="true"|is-disabled|is-off\b|-locked|lock-soft|lock-blocks|is-unavailable/.test(selector.replace(/:not\([^)]*\)/g, ''))) continue;
        const opacity = body.match(/(^|;)\s*opacity\s*:\s*([0-9.]+)/);
        if (opacity && !['0', '1'].includes(opacity[2])) found.push(file + ' : ' + selector.trim().slice(0, 80) + ' = ' + opacity[2]);
      }
    }
  }
  return found;
}

await run('light');
await run('dark');
await stopServer();
check('aucune règle de grisé ne se sert de la transparence', transparentRules().length === 0, transparentRules());
console.log(`\n${total - failures}/${total} passés`);
process.exit(failures ? 1 : 0);
