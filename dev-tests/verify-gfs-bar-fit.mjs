#!/usr/bin/env node
// Les composants de l'app se calent sur ce que la barre de GFS laisse libre (consigne GFS 025, deuxième lot ; le premier, dev-tests/verify-gfs-bar.mjs, LIT la barre et ne déplace rien). GFS pose sa barre
// (quatre boutons à icône seule, 34 × 124 px) PAR-DESSUS le cadre de l'app, au bord que la personne a choisi, centrée sur lui ; la zone à laisser libre fait 42 × 132 px (marge de 4 px comprise). Ici, 700x400 (le
// panneau de Grist) dans le cadre isolé de GFS (sans `allow-same-origin`) que porte une page parente qui joue GFS (dev-tests/gfs-stub.js : `setBarre` change la barre et envoie l'événement `barre`) ; la barre ne se
// dessine pas dans ces pages, on mesure ce que l'app laisse libre : aucune partie d'un composant ne recouvre la zone, et rien ne bouge sans barre.
//  1) LES FENÊTRES (voile `.pp-modal`, css/modal-base.css) : la galerie de modèles (grande, 960 px plafonnés), Réglages (720 px, haute) et une confirmation (petite) aux quatre bords et sans barre. Le voile couvre
//     TOUT le cadre (le fond sombre passe sous la barre), le cadre de la fenêtre se cale sur ce qui reste libre : il ne touche pas la zone, garde sa marge de 12 px dans ce qui reste, s'y centre, titre et boutons
//     restent dans le cadre (seul le contenu défile) ; sans barre, il est où il était (la référence est celle d'un GFS d'avant la consigne) ; le bouton « Fermer » de la fenêtre se clique à la vraie souris.
//  2) LA BARRE CHANGE, FENÊTRE OUVERTE : la personne déplace la barre (gauche → haut → droite → bas), l'explorateur de GFS s'ouvre (plus de barre) puis se ferme : la fenêtre se recale toute seule, sans rien rouvrir.
//  3) AU DÉPART, la barre est déjà dans le contexte de GFS (bord gauche) : la première fenêtre ouverte la respecte ; et un petit cadre (560 × 300, la zone bouge avec lui) aussi.
//  4) LES MENUS DE LA BARRE D'OUTILS (`.v2-hover-flyout`, `positionFlyout` de js/editor-core.js) : chaque menu, ouvert au survol de son bouton à la vraie souris, sans barre puis aux quatre bords : il ne recouvre pas la
//     zone, reste dans le cadre et sous son bouton (le pont de survol les relie), et se rejoint à la souris (du bouton au menu, il reste ouvert et sous le pointeur) ; sans barre il est où il était, rien de posé en plus ;
//     à gauche ou à droite il glisse sur le côté, en haut il descend (écart du pont de survol agrandi), en bas un menu trop long défile (à la molette jusqu'à sa dernière ligne, entière ; l'info-bulle d'une de ses lignes
//     reste dans sa boîte) ; la barre retirée, les menus reviennent où ils étaient.
//  5) LES INFO-BULLES de la barre d'outils (`fitTooltip` de js/viewport-fit.js) : celles de tous les boutons visibles, sans barre puis aux quatre bords : aucune ne recouvre la zone ni ne sort du cadre, et une qui n'y
//     touchait pas reste où elle était.
//  6) LA BARRE CHANGE, MENU OUVERT AU CLAVIER (focus du bouton) : le menu reste ouvert, se recale à chaque bord, puis rend tout ce qu'il avait posé quand la barre part.
//  7) UN CADRE BAS (700 × 260) : posée une barre, tout menu reste dans le cadre et hors de la zone (un menu plus haut que la place défile, 8 px avant le bas du cadre au moins, descendu sous une barre en haut compris).
//  8) UN MENU DÉCALÉ DE CÔTÉ (630 × 400, barre à gauche : « Exporter » passe à la deuxième ligne, tout à gauche, et son menu glisse à droite de la barre, sans recouvrement horizontal avec son bouton) : du bouton au menu, à la vraie
//     souris, par plusieurs chemins (vers le haut, le milieu et le bas du menu, d'un saut et en 3 à 30 pas, au pas lent d'une main), le menu reste ouvert et sous le pointeur ; un menu qui garde le pointeur ne se referme pas
//     tout seul ; laissé sans geste, ou quitté pour un autre menu, il se referme ; un menu qui recouvre son bouton (sans barre, ou au bord de la page) se referme tout de suite, comme avant.
//  9) LE VOLET « MODIFICATIONS » (js/track-changes-pane.js, collé au bord droit du cadre ; `GfsBar.bite`) : trois modifications, volet ouvert, la barre passe par les quatre bords puis s'en va (le volet ne se rouvre pas) : ni lui ni
//     aucun de ses boutons ne recouvrent jamais la zone, et le texte lui laisse sa place ; sans barre, ou quand elle ne le touche pas, il est où il était, rien de posé en plus ; à droite il recule de la profondeur de la
//     zone, en haut ou en bas il se raccourcit quand la barre passe devant lui (cadres de 560 × 300 et de 420 × 400) ; un <div> de la page parente fait la barre, pour que la vraie souris la rencontre : elle atteint chaque
//     bouton (« Fermer » et « Accepter » étaient dessous), ferme le volet et rend sa marge au texte ; fermé, il ne pose plus rien.
// GFS_BAR_FIT_ONLY=1,3 ne joue que ces scénarios (mise au point) ; GFS_BAR_FIT_VERBOSE=1 écrit les rectangles mesurés ; rien d'écrit sinon. Lancé par run-headless.mjs (groupe Node « gfsBarFit », cf. NODE_SCRIPTS),
// ou seul : node dev-tests/verify-gfs-bar-fit.mjs
import { start, seedModels } from './gfs-page.mjs';

const t = await start({ name: 'verify-gfs-bar-fit', port: Number(process.env.GFS_BAR_FIT_PORT || 8929) });
const { check } = t;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const SEED = seedModels();
const ONLY = (process.env.GFS_BAR_FIT_ONLY || '').split(',').map(s => s.trim()).filter(Boolean);
const wanted = n => ONLY.length === 0 || ONLY.includes(String(n));
const VERBOSE = !!process.env.GFS_BAR_FIT_VERBOSE;

const EDGES = ['gauche', 'haut', 'droite', 'bas'];
const EN = { gauche: 'left', haut: 'top', droite: 'right', bas: 'bottom' };
const GAP = 12;            // la marge entre le cadre d'une fenêtre et le bord de la place libre (--pp-modal-gap)
const round = n => Math.round(n * 10) / 10;
const sameRect = (a, b) => ['left', 'top', 'right', 'bottom'].every(k => Math.abs(a[k] - b[k]) < 0.6);
const showRect = r => [r.left, r.top, r.right, r.bottom].map(round).join(', ');

// La barre telle que GFS la montre pour un cadre de `width` × `height` (la forme que calcule le GFS simulé), ou null : pas de barre.
const barOf = (page, bord, width, height) => (bord === null ? null : page.evaluate(([b, w, h]) => window.__gfsStub.zoneDe(b, w, h), [bord, width, height]));
// GFS montre cette barre : l'événement `barre` part, le cadre le recopie dans <html data-gfs-bar> (ou le retire).
async function showBar(page, app, bord, width, height) {
  const bar = await barOf(page, bord, width, height);
  await page.evaluate(next => window.__gfsStub.setBarre(next), bar);
  await app.waitForFunction(want => document.documentElement.getAttribute('data-gfs-bar') === want, bord === null ? null : EN[bord], { timeout: 5000 });
  await sleep(80);
  return bar;
}
// La place que la barre laisse libre : le cadre moins la profondeur de la barre à son seul bord.
function freeOf(bar, width, height) {
  const free = { left: 0, top: 0, right: width, bottom: height };
  if (!bar) return free;
  if (bar.bord === 'gauche') free.left = bar.epaisseur;
  if (bar.bord === 'haut') free.top = bar.epaisseur;
  if (bar.bord === 'droite') free.right = width - bar.epaisseur;
  if (bar.bord === 'bas') free.bottom = height - bar.epaisseur;
  return free;
}
// Le rectangle recouvre-t-il la zone ? (un pixel au moins : au contact, non)
function hits(rect, bar) {
  if (!bar) return false;
  const z = bar.zone;
  // Au centième de pixel près : la mise en page arrondit les positions au 64e de pixel (0,016), ce qui ne se voit pas et que GFS ne peut pas mesurer.
  const E = 0.02;
  return rect.left < z.x + z.largeur - E && rect.right > z.x + E && rect.top < z.y + z.hauteur - E && rect.bottom > z.y + E;
}

// Les trois fenêtres : comment on les ouvre, où est leur voile, comment on les ferme (à la vraie souris pour les deux premières).
const WINDOWS = [
  { name: 'la galerie de modèles (grande)', overlay: '#template-gallery-modal', size: 'lg', open: ({ app }) => app.evaluate(() => document.getElementById('v2-btn-new-from-template').click()), close: '#tpl-gallery-close' },
  { name: 'Réglages (720 px, haute)', overlay: '#settings-modal', size: '720 px', wide: 720, open: async ({ page, app }) => { const at = await center(app, '#v2-btn-settings'); await page.mouse.click(at.x, at.y); }, close: '#settings-close' },
  { name: 'une confirmation (petite)', overlay: '#pp-dialog-modal', size: 'sm', open: ({ app }) => app.evaluate(() => { window.__asked = Dialogs.confirm({ title: 'Supprimer ce document ?', message: 'Cette action ne peut pas être annulée.' }); }), close: '#pp-dialog-modal .pp-modal-actions button' },
];
const center = (app, selector) => app.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, selector);

// Ce que la fenêtre montre : le voile, le cadre, ses trois zones, dans le repère du cadre de l'app.
const measure = (app, overlaySel) => app.evaluate((sel) => {
  const overlay = document.querySelector(sel);
  const box = overlay.querySelector('.pp-modal-box');
  const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; };
  return { shown: getComputedStyle(overlay).display !== 'none', overlay: rect(overlay), box: rect(box), header: rect(box.querySelector('.pp-modal-header')), body: rect(box.querySelector('.pp-modal-body')), actions: rect(box.querySelector('.pp-modal-actions')), frame: [window.innerWidth, window.innerHeight] };
}, overlaySel);
async function open(win, ctx) {
  await win.open(ctx);
  await ctx.app.waitForFunction(sel => getComputedStyle(document.querySelector(sel)).display !== 'none', win.overlay, { timeout: 8000 });
  await sleep(150);
  return measure(ctx.app, win.overlay);
}
// Ferme la fenêtre à la vraie souris (le bouton est donc atteignable : rien ne le recouvre) et attend qu'elle ait disparu.
async function closeByMouse(win, { page, app }) {
  const at = await center(app, win.close);
  const top = await app.evaluate(([x, y, sel]) => { const el = document.elementFromPoint(x, y); return !!el && !!el.closest(sel); }, [at.x, at.y, win.close]);
  await page.mouse.click(at.x, at.y);
  const gone = await app.waitForFunction(sel => getComputedStyle(document.querySelector(sel)).display === 'none', win.overlay, { timeout: 5000 }).then(() => true, () => false);
  await sleep(80);
  return top && gone;
}

// Ce que doit vérifier une fenêtre ouverte devant `bar` (null : pas de barre), dans un cadre de width × height ; `ref` : la référence sans barre de la même fenêtre.
function judge(label, win, m, bar, [width, height], ref) {
  const free = freeOf(bar, width, height);
  const box = m.box;
  if (VERBOSE) console.log('     ', label, 'cadre', showRect(box), 'libre', JSON.stringify(free));
  check(`${label} : le voile couvre tout le cadre (le fond passe sous la barre) et la fenêtre est ouverte`, m.shown && sameRect(m.overlay, { left: 0, top: 0, right: width, bottom: height }), { overlay: m.overlay });
  check(`${label} : le cadre de la fenêtre est entier dans le cadre de l'app`, box.left >= -0.5 && box.top >= -0.5 && box.right <= width + 0.5 && box.bottom <= height + 0.5, { box: showRect(box) });
  check(`${label} : ni le cadre, ni le titre, ni le contenu, ni les boutons ne recouvrent la zone de la barre`, !hits(box, bar) && !hits(m.header, bar) && !hits(m.body, bar) && !hits(m.actions, bar), { box: showRect(box), zone: bar && bar.zone });
  check(`${label} : la fenêtre garde ses ${GAP} px de marge dans ce qui reste libre et s'y centre`, box.left >= free.left + GAP - 0.5 && box.right <= free.right - GAP + 0.5 && box.top >= free.top + GAP - 0.5 && box.bottom <= free.bottom - GAP + 0.5
    && Math.abs((box.left + box.right) / 2 - (free.left + free.right) / 2) < 1 && Math.abs((box.top + box.bottom) / 2 - (free.top + free.bottom) / 2) < 1, { box: showRect(box), libre: free });
  check(`${label} : titre, contenu et boutons restent dans le cadre de la fenêtre (seul le contenu défile)`, m.header.top >= box.top - 0.5 && m.header.bottom <= box.bottom + 0.5 && m.body.top >= box.top - 0.5 && m.body.bottom <= box.bottom + 0.5 && m.actions.top >= box.top - 0.5 && m.actions.bottom <= box.bottom + 0.5, { header: showRect(m.header), body: showRect(m.body), actions: showRect(m.actions), box: showRect(box) });
  if (bar === null && ref) check(`${label} : sans barre, la fenêtre est où elle était sans la consigne`, sameRect(box, ref.box), { maintenant: showRect(box), avant: showRect(ref.box) });
  if (bar === null) {
    // Réglages a sa propre largeur (720 px depuis l'audit d'interface du 23/12 : deux groupes d'onglets sur une ligne, css/settings-fold.css) ; les autres suivent leur taille.
    const wide = win.wide || (win.size === 'lg' ? width - 2 * GAP : win.size === 'sm' ? 400 : 480);
    check(`${label} : sans barre, sa largeur est celle de sa taille (${win.size}) plafonnée à ${GAP} px du bord`, Math.abs((box.right - box.left) - Math.min(wide, width - 2 * GAP)) < 1, { largeur: round(box.right - box.left) });
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
if (wanted(1) || wanted(2)) {
  console.log('\n1) Les fenêtres aux quatre bords, 700 × 400');
  const ctx = await t.openPage({ framed: true, seed: SEED, lang: 'fr', stub: { barre: null } });
  const { page, app } = ctx;
  const frame = [700, 400];
  const reference = {};
  for (const win of WINDOWS) {
    const m = await open(win, ctx);
    reference[win.name] = m;
    judge(win.name + ', sans barre', win, m, null, frame, null);
    check(win.name + ', sans barre : la fenêtre se ferme au clic sur son bouton (vraie souris)', await closeByMouse(win, ctx));
  }
  // Une confirmation encore en attente après sa fermeture par un bouton : rien à nettoyer (la promesse s'est résolue).
  if (wanted(1)) {
    for (const bord of EDGES) {
      const bar = await showBar(page, app, bord, ...frame);
      for (const win of WINDOWS) {
        const m = await open(win, ctx);
        judge(`${win.name}, barre ${bord}`, win, m, bar, frame, null);
        check(`${win.name}, barre ${bord} : la fenêtre se ferme au clic sur son bouton (vraie souris)`, await closeByMouse(win, ctx));
      }
    }
    await showBar(page, app, null, ...frame);
    for (const win of WINDOWS) {
      const m = await open(win, ctx);
      check(`${win.name} : barre retirée (explorateur de GFS ouvert), la fenêtre est où elle était sans barre`, sameRect(m.box, reference[win.name].box), { maintenant: showRect(m.box), avant: showRect(reference[win.name].box) });
      await closeByMouse(win, ctx);
    }
  }

  if (wanted(2)) {
    console.log('\n2) La barre change, fenêtre ouverte');
    for (const win of WINDOWS) {
      await showBar(page, app, 'gauche', ...frame);
      await open(win, ctx);
      for (const bord of ['haut', 'droite', 'bas', null, 'gauche']) {
        const bar = await showBar(page, app, bord, ...frame);
        const m = await measure(app, win.overlay);
        const free = freeOf(bar, ...frame);
        check(`${win.name} ouverte, la barre passe ${bord === null ? 'à « aucune » (explorateur ouvert)' : 'au bord ' + bord} : elle se recale sur la place libre, sans rouvrir`, m.shown && !hits(m.box, bar) && Math.abs((m.box.left + m.box.right) / 2 - (free.left + free.right) / 2) < 1 && Math.abs((m.box.top + m.box.bottom) / 2 - (free.top + free.bottom) / 2) < 1
          && m.box.left >= free.left + GAP - 0.5 && m.box.right <= free.right - GAP + 0.5 && m.box.top >= free.top + GAP - 0.5 && m.box.bottom <= free.bottom - GAP + 0.5, { box: showRect(m.box), libre: free });
        if (bord === null) check(`${win.name} ouverte, plus de barre : elle revient où elle était sans barre`, sameRect(m.box, reference[win.name].box), { maintenant: showRect(m.box), avant: showRect(reference[win.name].box) });
      }
      await closeByMouse(win, ctx);
    }
  }
  await page.context().close();
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
if (wanted(3)) {
  console.log('\n3) Au départ, la barre est déjà dans le contexte ; un petit cadre (560 × 300)');
  const wide = (await t.openPage({ framed: true, seed: SEED, lang: 'fr', stub: { barre: { bord: 'gauche', epaisseur: 42, zone: { x: 0, y: 134, largeur: 42, hauteur: 132 } } } }));
  const barAtStart = { bord: 'gauche', epaisseur: 42, zone: { x: 0, y: 134, largeur: 42, hauteur: 132 } };
  for (const win of WINDOWS) {
    const m = await open(win, wide);
    judge(win.name + ', barre gauche dans le contexte de départ', win, m, barAtStart, [700, 400], null);
    await closeByMouse(win, wide);
  }
  await wide.page.context().close();

  const small = await t.openPage({ framed: true, seed: SEED, lang: 'fr', stub: { barre: null }, width: 560, height: 300 });
  const size = [560, 300];
  for (const bord of ['gauche', 'haut']) {
    const bar = await showBar(small.page, small.app, bord, ...size);
    for (const win of WINDOWS) {
      const m = await open(win, small);
      judge(`${win.name}, barre ${bord}, cadre 560 × 300`, win, m, bar, size, null);
      await closeByMouse(win, small);
    }
  }
  await small.page.context().close();
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
// Les menus de la barre d'outils (`.v2-hover-group` : un survol du bouton ouvre `.v2-hover-flyout`) et leurs info-bulles (`[data-tip]`), 700 × 400, à la vraie souris.
const FRAME = [700, 400];
const PARK = { x: 350, y: 396 };    // loin de tout bouton
let parkAt = PARK;     // le scénario du cadre bas range la souris plus haut
const park = async (page) => { await page.mouse.move(parkAt.x, parkAt.y); await sleep(120); };
const menuIds = app => app.evaluate(() => Array.from(document.querySelectorAll('.v2-hover-group > .v2-hover-flyout')).map((el, i) => { if (!el.id) el.id = 'pp-fit-flyout-' + i; return el.id; }));
const menuState = (app, id) => app.evaluate((fid) => {
  const fly = document.getElementById(fid);
  const group = fly.parentElement;
  const trigger = group.querySelector(':scope > button') || group;
  const rect = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; };
  return {
    id: fid, shown: getComputedStyle(fly).display !== 'none' && fly.getBoundingClientRect().width > 0, expanded: trigger.getAttribute('aria-expanded'),
    group: rect(group), trigger: rect(trigger), flyout: rect(fly), capped: fly.classList.contains('v2-hover-flyout-capped'), scrollable: fly.classList.contains('v2-hover-flyout-scrollable'),
    scrollTop: fly.scrollTop, scrollHeight: fly.scrollHeight, clientHeight: fly.clientHeight, left: fly.style.left, gap: group.style.getPropertyValue('--v2-flyout-gap'), maxHeight: fly.style.maxHeight,
  };
}, id);
// Le survol du bouton du groupe : le menu s'ouvre (null quand le groupe n'est pas montré dans cette disposition de la barre d'outils).
async function hoverMenu(ctx, id) {
  const { page, app } = ctx;
  await park(page);
  const before = await menuState(app, id);
  if (!(before.trigger.right - before.trigger.left > 0 && before.trigger.bottom - before.trigger.top > 0)) return null;
  await page.mouse.move((before.trigger.left + before.trigger.right) / 2, (before.trigger.top + before.trigger.bottom) / 2);
  await app.waitForFunction(fid => getComputedStyle(document.getElementById(fid)).display !== 'none', id, { timeout: 3000 }).catch(() => {});
  await sleep(120);
  return menuState(app, id);
}
// Du bouton au menu, à la souris : tout droit vers le bord haut du menu (au droit du bouton quand le menu le recouvre, au plus près sinon), puis jusqu'à l'intérieur ; le menu doit rester ouvert et sous le pointeur.
async function intoMenu(ctx, m) {
  const { page } = ctx;
  const f = m.flyout;
  const tx = (m.trigger.left + m.trigger.right) / 2;
  const entry = { x: Math.min(Math.max(tx, f.left + 6), f.right - 6), y: f.top + 6 };
  await page.mouse.move(entry.x, entry.y, { steps: 6 });
  const inside = { x: (f.left + f.right) / 2, y: Math.min(f.top + 40, (f.top + f.bottom) / 2) };
  await page.mouse.move(inside.x, inside.y, { steps: 6 });
  await sleep(100);
  return inside;
}
async function reachMenu(ctx, m) {
  const { app } = ctx;
  const inside = await intoMenu(ctx, m);
  return app.evaluate(([fid, x, y]) => { const fly = document.getElementById(fid); const el = document.elementFromPoint(x, y); return { open: getComputedStyle(fly).display !== 'none', under: !!el && fly.contains(el), hover: fly.matches(':hover') }; }, [m.id, inside.x, inside.y]);
}
function judgeMenu(label, m, bar, ref, reached, frame = FRAME) {
  check(`${label} : le menu s'ouvre au survol de son bouton`, m.shown);
  if (!m.shown) return;
  const f = m.flyout;
  check(`${label} : le menu ne recouvre pas la zone de la barre`, !hits(f, bar), { menu: showRect(f), zone: bar && bar.zone });
  check(`${label} : le menu reste dans le cadre`, f.left >= -0.5 && f.right <= frame[0] + 0.5 && f.top >= -0.5 && f.bottom <= frame[1] + 0.5, { menu: showRect(f) });
  check(`${label} : le menu reste sous son bouton (le pont de survol les relie)`, f.left <= m.group.right + 8 && f.right >= m.group.left - 8 && f.top - m.group.bottom <= 12 && f.top >= m.group.bottom - 1, { menu: showRect(f), groupe: showRect(m.group) });
  if (reached) check(`${label} : du bouton au menu à la souris, le menu reste ouvert et sous le pointeur`, reached.open && reached.under && reached.hover, reached);
  if (bar === null && ref) check(`${label} : sans barre, le menu est où il était sans la consigne, sans défilement de plus`, sameRect(f, ref.flyout) && !m.capped && m.left === ref.left && m.gap === '' && m.maxHeight === ref.maxHeight, { maintenant: showRect(f), avant: showRect(ref.flyout), capped: m.capped, left: m.left, gap: m.gap, maxHeight: m.maxHeight });
}

if (wanted(4)) {
  console.log('\n4) Les menus de la barre d\'outils aux quatre bords, 700 × 400');
  const ctx = await t.openPage({ framed: true, seed: SEED, lang: 'fr', stub: { barre: null } });
  const { page, app } = ctx;
  const ids = await menuIds(app);
  const reference = {};
  const seen = {};
  const bars = {};
  for (const id of ids) {
    const m = await hoverMenu(ctx, id);
    if (!m) continue;
    reference[id] = m;
    judgeMenu(`le menu ${id}, sans barre`, m, null, null, null);
  }
  check('plus de dix menus de la barre d\'outils examinés sans barre', Object.keys(reference).length >= 10, Object.keys(reference).length);
  for (const bord of EDGES) {
    const bar = await showBar(page, app, bord, ...FRAME);
    bars[bord] = bar;
    await sleep(120);
    let examined = 0;
    for (const id of ids) {
      const m = await hoverMenu(ctx, id);
      if (!m) continue;
      examined += 1;
      const reached = m.shown ? await reachMenu(ctx, m) : null;
      judgeMenu(`le menu ${id}, barre ${bord}`, m, bar, null, reached);
      seen[bord + ':' + id] = m;
    }
    check(`barre ${bord} : les mêmes menus qu'avant sont examinés`, examined >= Object.keys(reference).length - 2, examined);
    await park(page);
  }
  // Ce que la barre a déplacé : le menu « Titre » à gauche, ceux du bord droit à droite, « + » sous une barre en haut, le menu « Titre » et « Lien et blocs » défilent au-dessus d'une barre en bas.
  const moved = (bord, id) => seen[bord + ':' + id];
  const slid = (bord, id) => moved(bord, id) && reference[id] && Math.abs(moved(bord, id).flyout.left - reference[id].flyout.left) > 0.5;
  check('barre à gauche : le menu « Titre » a glissé vers la droite (sans barre, il touchait la zone)', slid('gauche', 'v2-heading-flyout') && moved('gauche', 'v2-heading-flyout').flyout.left > reference['v2-heading-flyout'].flyout.left, moved('gauche', 'v2-heading-flyout') && showRect(moved('gauche', 'v2-heading-flyout').flyout));
  check('barre à droite : le menu « Qualité » a glissé vers la gauche (sans barre, il touchait la zone)', slid('droite', 'v2-quality-flyout') && moved('droite', 'v2-quality-flyout').flyout.left < reference['v2-quality-flyout'].flyout.left, moved('droite', 'v2-quality-flyout') && showRect(moved('droite', 'v2-quality-flyout').flyout));
  const plusDown = moved('haut', 'v2-new-template-flyout');
  // À 700 px, la barre d'outils elle-même se range hors de la zone depuis l'e-mail lié (23/11) : « + » est poussé à droite d'elle (bouton à 416 px, zone de 284 à 416), son menu ne la touche plus et n'a aucun besoin de
  // descendre. Le menu qui descend sous la barre se vérifie donc là où il en a besoin (plus bas, à 800 px) ; ici, ce qui doit rester vrai : menu hors zone et sans écart posé quand rien ne le touche.
  const plusTrigger = plusDown && plusDown.trigger;
  const plusClear = plusTrigger && (plusTrigger.left >= bars.haut.zone.x + bars.haut.zone.largeur - 0.5 || plusTrigger.right <= bars.haut.zone.x + 0.5);
  // Depuis l'audit d'interface du 23/12 (n° 8) le menu « + » a deux colonnes (322 px) : parti de son bouton il sortirait du cadre à droite, il glisse donc à gauche et passe SOUS la zone, que son bouton ne
  // touche pas. C'est le menu qui compte : dès qu'il passe sous la zone, il descend.
  const plusUnder = plusDown && plusDown.flyout.left < bars.haut.zone.x + bars.haut.zone.largeur - 0.5 && plusDown.flyout.right > bars.haut.zone.x + 0.5;
  check('barre en haut : le menu « + » s\'ouvre plus bas (écart du pont de survol agrandi) quand son bouton ou lui-même est sous la zone, sinon il reste où il était, sans quitter son bouton',
    plusDown && (plusClear && !plusUnder ? plusDown.gap === '' && plusDown.flyout.top >= plusDown.group.bottom - 1 : plusDown.gap !== '' && plusDown.flyout.top >= bars.haut.zone.y + bars.haut.zone.hauteur - 0.5), plusDown && { menu: showRect(plusDown.flyout), ecart: plusDown.gap, bouton: showRect(plusDown.trigger) });
  {
    // Un cadre de 800 × 400 : la barre en haut (zone de 334 à 466) couvre le dessous de « + » (bouton à 259 px, menu de 259 à 463) : le menu s'ouvre plus bas que la zone, sous son bouton, et se rejoint à la souris.
    const wide = await t.openPage({ framed: true, seed: SEED, lang: 'fr', stub: { barre: null }, width: 800, height: 400 });
    const bar800 = await showBar(wide.page, wide.app, 'haut', 800, 400);
    const plus800 = await hoverMenu(wide, 'v2-new-template-flyout');
    check('barre en haut, cadre de 800 × 400 : le menu « + » s\'ouvre plus bas que la zone (écart du pont de survol agrandi), sans quitter son bouton',
      !!plus800 && plus800.shown && plus800.gap !== '' && plus800.flyout.top >= bar800.zone.y + bar800.zone.hauteur - 0.5 && plus800.flyout.top - plus800.group.bottom <= 12 && !hits(plus800.flyout, bar800), plus800 && { menu: showRect(plus800.flyout), zone: bar800.zone, ecart: plus800.gap });
    const reached800 = plus800 && plus800.shown ? await reachMenu(wide, plus800) : null;
    check('barre en haut, cadre de 800 × 400 : du bouton « + » au menu descendu, à la vraie souris, le menu reste ouvert et sous le pointeur', !!reached800 && reached800.open && reached800.under && reached800.hover, reached800);
    await wide.page.context().close();
  }
  for (const id of ['v2-heading-flyout', 'v2-blocks-flyout']) {
    const m = moved('bas', id);
    check(`barre en bas : le menu ${id} défile dans la place qui reste (plafonné, contenu plus haut que lui)`, m && m.shown && m.scrollHeight > m.clientHeight + 1 && (m.scrollable || m.capped), m && { clientHeight: m.clientHeight, scrollHeight: m.scrollHeight, capped: m.capped, scrollable: m.scrollable });
  }
  await showBar(page, app, 'bas', ...FRAME);
  // À la molette, jusqu'à la dernière ligne : elle est entière dans le menu et la souris la touche ; le menu est resté ouvert.
  for (const id of ['v2-heading-flyout', 'v2-blocks-flyout']) {
    const m = await hoverMenu(ctx, id);
    await intoMenu(ctx, m);
    await page.mouse.wheel(0, 900);
    await sleep(250);
    const end = await app.evaluate((fid) => {
      const fly = document.getElementById(fid);
      const last = Array.from(fly.querySelectorAll('button, select, [role="button"]')).filter(el => el.getBoundingClientRect().width > 0).pop();
      const box = fly.getBoundingClientRect();
      const r = last.getBoundingClientRect();
      const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
      return { open: getComputedStyle(fly).display !== 'none', scrollTop: fly.scrollTop, last: { top: r.top, bottom: r.bottom }, inner: { top: box.top + fly.clientTop, bottom: box.top + fly.clientTop + fly.clientHeight }, touches: !!hit && last.contains(hit) };
    }, id);
    check(`barre en bas : ${id} défile à la molette, sa dernière ligne est entière dans le menu et la souris la touche`, end.open && end.scrollTop > 0 && end.last.bottom <= end.inner.bottom + 1 && end.last.top >= end.inner.top - 1 && end.touches, end);
  }
  // Les deux icônes à info-bulle du menu « Aa » (Exposant, Indice ; elles étaient dans « Lien et blocs » jusqu'au 04/11), tout à gauche du menu. Le menu « Aa » est bas : il tient dans la place que la barre laisse et ne défile pas, rien ne rogne
  // l'info-bulle, qui reste dans le cadre. Un menu qui défile (`.v2-hover-flyout-capped`) la rognerait : elle reste alors dans sa boîte (js/viewport-fit.js) - la classe est posée à la main pour mesurer ce cas aussi.
  {
    const m = await hoverMenu(ctx, 'v2-char-flyout');
    await intoMenu(ctx, m);
    const measure = async () => {
      const at = await center(app, '#v2-btn-superscript');
      await page.mouse.move(at.x, at.y, { steps: 4 });
      await app.waitForFunction(() => Number(getComputedStyle(document.getElementById('v2-btn-superscript'), '::after').opacity) === 1, null, { timeout: 2500 }).catch(() => {});
      return app.evaluate(() => {
        const host = document.getElementById('v2-btn-superscript');
        const r = host.getBoundingClientRect();
        const cs = getComputedStyle(host, '::after');
        const w = parseFloat(cs.width) + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
        const left = r.left + host.clientLeft + parseFloat(cs.left) - w / 2;
        const fly = document.getElementById('v2-char-flyout');
        const box = fly.getBoundingClientRect();
        return { shown: Number(cs.opacity) === 1, left, right: left + w, boxLeft: box.left + fly.clientLeft, boxRight: box.left + fly.clientLeft + fly.clientWidth, clips: getComputedStyle(fly).overflowY !== 'visible' };
      });
    };
    const tip = await measure();
    check('barre en bas : l\'info-bulle d\'« Exposant », dans le menu « Aa », reste dans le cadre, et dans la boîte du menu quand celui-ci la rognerait', tip.shown && tip.left >= -0.5 && tip.right <= FRAME[0] + 0.5 && (!tip.clips || (tip.left >= tip.boxLeft - 0.5 && tip.right <= tip.boxRight + 0.5)), tip);
    await app.evaluate(() => document.getElementById('v2-char-flyout').classList.add('v2-hover-flyout-capped'));
    const labelAt = await app.evaluate(() => { const r = document.querySelector('#v2-char-flyout .v2-hover-flyout-label').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.mouse.move(labelAt.x, labelAt.y, { steps: 3 }); // dans le menu, hors de l'icône : y revenir refait `mouseover`, donc le calcul de l'info-bulle
    await sleep(150);
    const clipped = await measure();
    await app.evaluate(() => document.getElementById('v2-char-flyout').classList.remove('v2-hover-flyout-capped'));
    check('barre en bas : le menu « Aa » qui défile (classe posée à la main) rognerait l\'info-bulle d\'« Exposant » : elle reste dans la boîte du menu', clipped.shown && clipped.clips && clipped.left >= clipped.boxLeft - 0.5 && clipped.right <= clipped.boxRight + 0.5, clipped);
  }
  await showBar(page, app, null, ...FRAME);
  for (const id of ids) {
    const m = await hoverMenu(ctx, id);
    if (!m || !reference[id]) continue;
    judgeMenu(`le menu ${id}, barre retirée (explorateur de GFS ouvert)`, m, null, reference[id], null);
  }
  await page.context().close();
}

// L'écart de l'info-bulle : lire sa position telle qu'elle est (`actual`) et telle qu'elle serait sans le décalage que la barre a demandé (`natural`).
const tipOf = (app, id) => app.evaluate((hid) => {
  const host = document.getElementById(hid);
  const read = () => {
    const r = host.getBoundingClientRect();
    const cs = getComputedStyle(host, '::after');
    const w = parseFloat(cs.width) + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
    const h = parseFloat(cs.height) + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    const left = r.left + host.clientLeft + parseFloat(cs.left) - w / 2;
    const top = r.top + host.clientTop + parseFloat(cs.top);
    return { left, top, right: left + w, bottom: top + h, opacity: Number(cs.opacity), text: cs.content.slice(0, 30) };
  };
  const actual = read();
  const kept = ['--pp-tip-shift', '--pp-tip-drop'].map(name => [name, host.style.getPropertyValue(name)]);
  kept.forEach(([name]) => host.style.removeProperty(name));
  const natural = read();
  kept.forEach(([name, value]) => { if (value) host.style.setProperty(name, value); });
  return { actual, natural, shift: kept[0][1], drop: kept[1][1] };
}, id);

if (wanted(5)) {
  console.log('\n5) Les info-bulles de la barre d\'outils aux quatre bords, 700 × 400');
  const ctx = await t.openPage({ framed: true, seed: SEED, lang: 'fr', stub: { barre: null } });
  const { page, app } = ctx;
  const hostIds = await app.evaluate(() => {
    const out = [];
    document.querySelectorAll('.bar-row [data-tip], #v2-toolbar [data-tip]').forEach((el, i) => {
      if (el.closest('.v2-hover-flyout')) return;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0 || getComputedStyle(el).visibility === 'hidden') return;
      if (!el.id) el.id = 'pp-fit-tip-' + i;
      out.push(el.id);
    });
    return out;
  });
  check('au moins vingt boutons à info-bulle examinés', hostIds.length >= 20, hostIds.length);
  let touched = 0;
  for (const bord of [null, ...EDGES]) {
    const bar = bord === null ? await showBar(page, app, null, ...FRAME) : await showBar(page, app, bord, ...FRAME);
    await sleep(150);
    let worse = 0; let moved = 0; let checked = 0; let belowBar = 0;
    for (const id of hostIds) {
      const at = await center(app, '#' + id);
      if (bar && at.x >= bar.zone.x && at.x <= bar.zone.x + bar.zone.largeur && at.y >= bar.zone.y && at.y <= bar.zone.y + bar.zone.hauteur) { belowBar += 1; continue; }
      await page.mouse.move(at.x, at.y);
      await app.waitForFunction(hid => Number(getComputedStyle(document.getElementById(hid), '::after').opacity) === 1, id, { timeout: 2500 }).catch(() => {});
      const tip = await tipOf(app, id);
      // Un contrôle grisé qui dit pourquoi (`data-pp-lock-reason`, js/lock-reasons.js : « Diminuer le retrait » hors d'une liste) laisse la place au `title` du navigateur : l'info-bulle de l'app n'est pas dessinée (`::after` en `display: none`,
      // sa géométrie est NaN), il n'y a rien à mesurer.
      if (tip.actual.opacity < 1 || Number.isNaN(tip.actual.left)) { await park(page); continue; }
      checked += 1;
      const a = tip.actual; const n = tip.natural;
      const ok = !hits(a, bar) && a.left >= -0.5 && a.right <= FRAME[0] + 0.5;
      const natural = !hits(n, bar) && n.left >= 5.5 && n.right <= FRAME[0] - 5.5;
      const same = Math.abs(a.left - n.left) < 0.6 && Math.abs(a.top - n.top) < 0.6;
      if (!ok || (natural && !same)) { worse += 1; console.log(`   x ${id} « ${a.text} » barre ${bord}`, 'réel', showRect(a), 'naturel', showRect(n), 'décalage', tip.shift, 'descente', tip.drop); }
      if (!same) moved += 1;
      await page.mouse.move(PARK.x, PARK.y);
    }
    touched += moved;
    check(`barre ${bord === null ? 'aucune' : bord} : aucune des ${checked} info-bulles ne recouvre la zone, reste dans le cadre, et ne bouge que si elle recouvrait la zone`, checked >= 20 - belowBar && worse === 0, { examinees: checked, mauvaises: worse, deplacees: moved, boutonsSousLaBarre: belowBar });
  }
  check('la barre a déplacé au moins une info-bulle (à gauche, en haut ou à droite)', touched >= 3, touched);
  await page.context().close();
}

// Le menu reste ouvert au clavier (focus) pendant que la barre change : il se recale sur la nouvelle zone, et rend tout ce qu'il avait posé quand elle part.
if (wanted(6)) {
  console.log('\n6) La barre change, menu ouvert au clavier');
  const ctx = await t.openPage({ framed: true, seed: SEED, lang: 'fr', stub: { barre: null } });
  const { page, app } = ctx;
  const ids = await menuIds(app);
  const reference = {};
  for (const id of ['v2-heading-flyout', 'v2-blocks-flyout', 'v2-quality-flyout', 'v2-new-template-flyout']) {
    const m = await hoverMenu(ctx, id);
    reference[id] = m;
  }
  await park(page);
  for (const id of Object.keys(reference)) {
    await app.evaluate(fid => document.getElementById(fid).parentElement.querySelector(':scope > button').focus(), id);
    await sleep(150);
    const open = await menuState(app, id);
    check(`${id} : le focus du bouton ouvre le menu`, open.shown && open.expanded === 'true', open.expanded);
    for (const bord of ['gauche', 'haut', 'droite', 'bas', null, 'gauche']) {
      const bar = await showBar(page, app, bord, ...FRAME);
      await sleep(200);
      const m = await menuState(app, id);
      check(`${id} ouvert au clavier, la barre passe ${bord === null ? 'à « aucune »' : 'au bord ' + bord} : il reste ouvert et ne recouvre pas la zone`, m.shown && m.expanded === 'true' && !hits(m.flyout, bar) && m.flyout.right <= FRAME[0] + 0.5 && m.flyout.bottom <= FRAME[1] + 0.5, { menu: showRect(m.flyout), zone: bar && bar.zone });
      if (bord === null) check(`${id} ouvert au clavier, plus de barre : il revient où il était (rien de posé en plus)`, sameRect(m.flyout, reference[id].flyout) && !m.capped && m.gap === '' && m.left === reference[id].left, { maintenant: showRect(m.flyout), avant: showRect(reference[id].flyout), capped: m.capped, gap: m.gap, left: m.left });
    }
    await app.evaluate(fid => document.activeElement && document.activeElement.blur(), id);
    await sleep(150);
    await showBar(page, app, null, ...FRAME);
  }
  await page.context().close();
}

// Un cadre bas (700 × 260) : posée une barre, tout menu reste dans le cadre (un menu plus haut que la place défile) et hors de la zone ; descendu sous une barre en haut, il garde le recul d'avant sous lui.
// Sans barre, certains menus sortent déjà du cadre, comme avant la consigne : ce n'est pas mesuré ici.
if (wanted(7)) {
  console.log('\n7) Un cadre bas, 700 × 260');
  const size = [700, 260];
  const ctx = await t.openPage({ framed: true, seed: SEED, lang: 'fr', stub: { barre: null }, width: size[0], height: size[1] });
  const { page, app } = ctx;
  parkAt = { x: 350, y: size[1] - 4 };
  const ids = await menuIds(app);
  for (const bord of EDGES) {
    const bar = await showBar(page, app, bord, ...size);
    let examined = 0;
    for (const id of ids) {
      const m = await hoverMenu(ctx, id);
      if (!m) continue;
      examined += 1;
      const reached = m.shown ? await reachMenu(ctx, m) : null;
      judgeMenu(`cadre 700 × 260, le menu ${id}, barre ${bord}`, m, bar, null, reached, size);
      if (m.shown && (m.capped || m.scrollable)) check(`cadre 700 × 260, le menu ${id}, barre ${bord} : plafonné, il garde 8 px au moins avant le bas du cadre (descendu sous une barre en haut comme les autres)`, m.flyout.bottom <= size[1] - 8 + 0.5, { menu: showRect(m.flyout), gap: m.gap, maxHeight: m.maxHeight });
    }
    check(`cadre 700 × 260, barre ${bord} : plus de dix menus examinés`, examined >= 10, examined);
    await park(page);
  }
  parkAt = PARK;
  await page.context().close();
}

// Un menu que la barre de GFS a fait glisser de côté ne touche plus son bouton que par un coin : la souris qui va de l'icône au menu sort du groupe en chemin, et le menu se ferme sous elle (« Exporter », passé à la deuxième
// ligne d'un petit panneau, tout à gauche contre la barre). Le menu ne reste ouvert qu'un court instant après la sortie de son bouton (`GRACE_MS` de js/editor-core.js, 400 ms) ; un menu qui recouvre son bouton n'est pas concerné.
if (wanted(8)) {
  console.log('\n8) Un menu décalé de côté, du bouton au menu, 630 × 400');
  // 630 et non 600 : depuis l'e-mail lié (23/11), la barre d'outils a une ligne de plus à 600 px et « Exporter » ne passe plus en tête de la deuxième ligne ; 620 à 640 le remettent là où ce scénario le veut.
  const size = [630, 400];
  const GRACE_WAIT = 400 + 350;   // le délai du menu décalé, plus une marge pour la minuterie
  const ctx = await t.openPage({ framed: true, seed: SEED, lang: 'fr', stub: { barre: null }, width: size[0], height: size[1] });
  const { page, app } = ctx;
  parkAt = { x: 350, y: size[1] - 4 };
  const bar = await showBar(page, app, 'gauche', ...size);
  const id = 'v2-export-pdf-flyout';
  const walk = async (from, to, steps, pause) => {
    for (let i = 1; i <= steps; i += 1) {
      await page.mouse.move(from.x + (to.x - from.x) * i / steps, from.y + (to.y - from.y) * i / steps);
      if (pause) await sleep(pause);
    }
  };
  const readMenu = (x, y) => app.evaluate(([fid, px, py]) => {
    const fly = document.getElementById(fid);
    const el = px === undefined ? null : document.elementFromPoint(px, py);
    return { open: getComputedStyle(fly).display !== 'none' && fly.getBoundingClientRect().width > 0, under: !!el && fly.contains(el), hover: fly.matches(':hover'), expanded: fly.parentElement.querySelector(':scope > button').getAttribute('aria-expanded') };
  }, [id, x, y]);

  const m0 = await hoverMenu(ctx, id);
  check('« Exporter » est passé à la deuxième ligne, dans la colonne de la barre, et son menu glisse à droite : aucun recouvrement horizontal avec son bouton', m0 && m0.shown && m0.trigger.top > 30 && m0.trigger.right <= bar.zone.x + bar.zone.largeur + 0.5 && m0.flyout.left > m0.group.right - 0.5, m0 && { bouton: showRect(m0.trigger), menu: showRect(m0.flyout) });
  check('« Exporter » décalé : le menu ne recouvre pas la zone de la barre et reste dans le cadre', !!m0 && !hits(m0.flyout, bar) && m0.flyout.right <= size[0] + 0.5 && m0.flyout.bottom <= size[1] + 0.5, m0 && showRect(m0.flyout));
  const center0 = { x: (m0.trigger.left + m0.trigger.right) / 2, y: (m0.trigger.top + m0.trigger.bottom) / 2 };
  const f = m0.flyout;
  // Le bas du menu s'atteint en deux gestes (d'abord l'entrée du menu, par le haut, puis la descente dedans) : en ligne droite depuis l'icône, le chemin traverse « Normal », juste dessous, dont le menu s'ouvre
  // et prend la place (un autre menu qui s'ouvre referme celui-ci aussitôt, plus bas).
  const targets = [
    ['le haut du menu', { x: f.left + 6, y: f.top + 6 }],
    ['la première ligne, plus loin', { x: f.left + 60, y: f.top + 20 }],
    ['le bas du menu', { x: f.left + 60, y: Math.min(f.top + 200, f.bottom - 10) }, { x: f.left + 6, y: f.top + 6 }],
  ];
  let failed = 0; let tried = 0;
  for (const [label, to, via] of targets) {
    for (const steps of [1, 3, 6, 12, 30]) {
      const m = await hoverMenu(ctx, id);
      const from = { x: (m.trigger.left + m.trigger.right) / 2, y: (m.trigger.top + m.trigger.bottom) / 2 };
      if (via) { await walk(from, via, steps, 0); await walk(via, to, steps, 0); } else await walk(from, to, steps, 0);
      await sleep(100);
      const after = await readMenu(to.x, to.y);
      tried += 1;
      const ok = after.open && after.under && after.hover && after.expanded === 'true';
      if (!ok) { failed += 1; console.log(`   x de l'icône à ${label} en ${steps} pas :`, JSON.stringify(after)); }
    }
  }
  check(`de l'icône « Exporter » au menu décalé, à la vraie souris (${tried} chemins : haut, première ligne et bas du menu, d'un saut et en 3 à 30 pas), le menu reste ouvert et sous le pointeur`, tried === 15 && failed === 0, { echecs: failed, chemins: tried });

  // Au pas lent d'une main (20 pas de 10 ms), vers la première ligne : le menu est atteint, et la minuterie ne le ferme pas ensuite, la souris dessus.
  {
    const m = await hoverMenu(ctx, id);
    const to = { x: f.left + 60, y: f.top + 20 };
    await walk({ x: (m.trigger.left + m.trigger.right) / 2, y: (m.trigger.top + m.trigger.bottom) / 2 }, to, 20, 10);
    await sleep(100);
    const reached = await readMenu(to.x, to.y);
    check('au pas lent d\'une main (20 pas de 10 ms), le menu décalé est atteint : ouvert, sous le pointeur', reached.open && reached.under && reached.hover && reached.expanded === 'true', reached);
    await sleep(GRACE_WAIT);
    const later = await readMenu(to.x, to.y);
    check('une fois le pointeur dans le menu décalé, il reste ouvert après le délai (la minuterie de sortie ne le ferme pas) et le bouton le dit (aria-expanded)', later.open && later.under && later.hover && later.expanded === 'true', later);
    // Quitté par le menu lui-même : il se referme tout de suite, sans délai.
    await page.mouse.move(parkAt.x, parkAt.y, { steps: 4 });
    await sleep(120);
    const left = await readMenu();
    check('le menu décalé quitté par le menu lui-même se referme tout de suite (le délai ne vaut que pour la sortie du bouton)', !left.open && left.expanded === 'false', left);
  }

  // Sorti du bouton vers le vide, sans arriver au menu : il reste un instant (le temps de l'atteindre) puis se referme, et le bouton le dit.
  {
    const m = await hoverMenu(ctx, id);
    const start = { x: (m.trigger.left + m.trigger.right) / 2, y: (m.trigger.top + m.trigger.bottom) / 2 };
    const gap = { x: m.group.right + 1, y: m.group.bottom + 6 };       // juste sous le coin du bouton, avant le menu
    await walk(start, gap, 6, 0);
    await sleep(100);
    const soon = await readMenu();
    check('sorti du bouton vers le vide, sans toucher le menu décalé : il reste ouvert un court instant (le temps d\'y arriver)', soon.open && soon.expanded === 'true', soon);
    await sleep(GRACE_WAIT);
    const gone = await readMenu();
    check('puis, la souris restée dans le vide, le menu décalé se referme tout seul et le bouton le dit (aria-expanded « false »)', !gone.open && gone.expanded === 'false', gone);
  }

  // Un autre menu qui s'ouvre prend la place : le menu décalé se referme tout de suite, il ne reste pas deux menus.
  {
    const other = await app.evaluate(() => {
      const groups = Array.from(document.querySelectorAll('.v2-hover-group'));
      const here = document.getElementById('v2-export-pdf-group');
      const after = groups.slice(groups.indexOf(here) + 1).concat(groups.slice(0, groups.indexOf(here)).reverse());
      const visible = after.find(g => { const b = g.querySelector(':scope > button'); if (!b || g.querySelector(':scope > .v2-hover-flyout') === null) return false; const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && g.getBoundingClientRect().top > 30; });
      if (!visible) return null;
      const b = visible.querySelector(':scope > button').getBoundingClientRect();
      const fly = visible.querySelector(':scope > .v2-hover-flyout');
      if (!fly.id) fly.id = 'pp-fit-other-flyout';
      return { id: fly.id, x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 };
    });
    check('un autre menu est sur la même ligne que « Exporter » (de quoi essayer le passage de l\'un à l\'autre)', !!other, other);
    if (other) {
      const m = await hoverMenu(ctx, id);
      await walk({ x: (m.trigger.left + m.trigger.right) / 2, y: (m.trigger.top + m.trigger.bottom) / 2 }, { x: other.x, y: other.y }, 8, 0);
      await app.waitForFunction(fid => getComputedStyle(document.getElementById(fid)).display !== 'none', other.id, { timeout: 3000 }).catch(() => {});
      await sleep(100);
      const first = await readMenu();
      const second = await app.evaluate(fid => getComputedStyle(document.getElementById(fid)).display !== 'none', other.id);
      check('du bouton « Exporter » à un autre bouton de menu : l\'autre menu s\'ouvre et le menu décalé se referme aussitôt (pas deux menus ouverts)', second && !first.open && first.expanded === 'false', { exporter: first, autre: second });
    }
  }
  await park(page);

  // Un menu qui recouvre son bouton n'a aucun délai : sans barre, puis avec la barre à gauche dans un cadre large (le bouton est alors sur la première ligne, le menu dessous).
  for (const [label, wide] of [['sans barre', null], ['barre à gauche, cadre de 700 × 400', 'gauche']]) {
    const ctxWide = await t.openPage({ framed: true, seed: SEED, lang: 'fr', stub: { barre: null }, width: 700, height: 400 });
    parkAt = { x: 350, y: 396 };
    if (wide) await showBar(ctxWide.page, ctxWide.app, wide, 700, 400);
    const m = await hoverMenu(ctxWide, id);
    check(`${label} : le menu d'« Exporter » recouvre son bouton (aucun décalage de côté)`, !!m && m.shown && m.flyout.left < m.group.right - 16 && m.flyout.right > m.group.left + 16, m && { bouton: showRect(m.trigger), menu: showRect(m.flyout) });
    await ctxWide.page.mouse.move((m.trigger.left + m.trigger.right) / 2, m.trigger.bottom + 40, { steps: 4 });
    await ctxWide.page.mouse.move(parkAt.x, parkAt.y, { steps: 4 });
    await sleep(120);
    const closed = await ctxWide.app.evaluate(fid => ({ open: getComputedStyle(document.getElementById(fid)).display !== 'none', expanded: document.getElementById(fid).parentElement.querySelector(':scope > button').getAttribute('aria-expanded') }), id);
    check(`${label} : sorti du bouton, ce menu se referme tout de suite, comme avant (aucun délai)`, !closed.open && closed.expanded === 'false', closed);
    await ctxWide.page.context().close();
  }
  parkAt = PARK;
  await page.context().close();
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
if (wanted(9)) {
  console.log('\n9) Le volet « Modifications » (js/track-changes-pane.js, collé au bord droit du cadre) cède ce que la barre en recouvre');
  // Trois modifications de deux personnes : le volet en liste trois lignes.
  const DOC = '<p>Alpha <ins data-id="3">ajouté</ins> bêta <del data-id="1">retiré</del> gamma <del data-id="2">ancien</del><ins data-id="2">nouveau</ins> fin.</p><p>Un deuxième paragraphe, pour que le texte ait de la place.</p>';
  const META = {
    1: { author: 'jean.dupont@example.org', authorName: 'Jean Dupont', createdAt: '2026-11-03T09:00:00.000Z' },
    2: { author: 'paul.martin@example.org', createdAt: '2026-11-04T10:00:00.000Z' },
    3: { author: 'jean.dupont@example.org', authorName: 'Jean Dupont', createdAt: '2026-11-03T09:05:00.000Z' },
  };
  const AT = { gauche: 'à gauche', haut: 'en haut', droite: 'à droite', bas: 'en bas' };
  const BAR_ID = 'essai-barre-gfs';
  const labelOf = bord => (bord === null ? 'barre retirée' : 'barre ' + AT[bord]);

  // Les pages d'essai ne dessinent pas la barre ; GFS, lui, la pose dans la page PARENTE, par-dessus le cadre : un clic dans sa zone est pour elle, pas pour l'app. Ici un <div> de la taille de la zone
  // (42 × 132 px) joue la barre, pour que la vraie souris la rencontre ; il part avec elle.
  const drawBar = (page, bar) => page.evaluate(([b, id]) => {
    const old = document.getElementById(id);
    if (old) old.remove();
    if (!b) return;
    const z = b.zone;
    const div = document.createElement('div');
    div.id = id;
    div.style.cssText = `position:fixed;left:${z.x}px;top:${z.y}px;width:${z.largeur}px;height:${z.hauteur}px;z-index:2147483647;`;
    document.body.append(div);
  }, [bar, BAR_ID]);
  const setBar = async (ctx, bord, width, height) => {
    const bar = await showBar(ctx.page, ctx.app, bord, width, height);
    await drawBar(ctx.page, bar);
    return bar;
  };

  // Ce que le volet montre : son rectangle, celui du texte, ce que le volet a posé (marge du texte, décalage du volet) et chacun de ses boutons (`seen` : le bouton est bien ce qui se voit en son centre dans l'app).
  const paneOf = app => app.evaluate(() => {
    const rc = el => { if (!el) return null; const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; };
    const pane = document.getElementById('pp-track-pane');
    const box = document.getElementById('editor-container');
    const controls = pane ? Array.from(pane.querySelectorAll('button, select')).filter(el => !el.closest('[hidden]')).map((el) => {
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const under = document.elementFromPoint(x, y);
      return { name: (el.getAttribute('aria-label') || el.textContent || el.className).trim().slice(0, 48), x, y, rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom }, seen: !!under && el.contains(under) };
    }) : [];
    return { open: TrackChangesPane.isOpen(), hidden: !!pane && pane.hidden, pane: rc(pane), header: rc(pane && pane.querySelector('.pp-trackpane-header')), box: rc(box), margin: box.style.marginRight, right: pane ? pane.style.right : '', items: pane ? pane.querySelectorAll('.pp-trackpane-item').length : 0, controls };
  });
  async function openPane(ctx) {
    await ctx.app.evaluate(([doc, meta]) => { Editor.setHTML(doc, meta); }, [DOC, META]);
    await ctx.app.evaluate(() => TrackChangesPane.open());
    await ctx.app.waitForFunction(() => document.querySelectorAll('#pp-track-pane .pp-trackpane-item').length === 3, null, { timeout: 8000 });
    await sleep(200);
  }
  // Les boutons que la souris n'atteint pas : au centre de chacun, ce qui reçoit le clic est la barre (la page parente) et non le bouton.
  async function blockedControls(ctx) {
    const m = await paneOf(ctx.app);
    const seen = m.controls.filter(c => c.seen);
    const blocked = [];
    for (const c of seen) {
      const id = await ctx.page.evaluate(([x, y]) => { const el = document.elementFromPoint(x, y); return el ? el.id : ''; }, [c.x, c.y]);
      if (id === BAR_ID) blocked.push(c.name);
    }
    return { blocked, seen: seen.length };
  }

  // Ce que doit vérifier le volet ouvert devant `bar` (null : pas de barre) dans un cadre de width × height ; `ref` : le volet du même cadre sans barre (null pour cette référence elle-même). Le volet suit
  // le texte (même haut, même bas : le texte peut bouger tout seul, la barre d'outils change de lignes quand la barre passe en haut) : sa place « naturelle » est donc tirée du texte de l'instant.
  function judgePane(label, m, bar, [width, height], ref) {
    const pane = m.pane;
    const paneWidth = pane.right - pane.left;
    const gutter = width - pane.right;
    // Ce qu'un bouton montre : sa part dans le volet (la liste défile : un bouton à moitié sorti n'en montre qu'une moitié).
    const shown = m.controls.filter(c => c.seen).map(c => ({ name: c.name, rect: { left: Math.max(c.rect.left, pane.left), top: Math.max(c.rect.top, pane.top), right: Math.min(c.rect.right, pane.right), bottom: Math.min(c.rect.bottom, pane.bottom) } }));
    if (VERBOSE) console.log('     ', label, 'volet', showRect(pane), 'texte', showRect(m.box), 'marge', m.margin, 'droite', JSON.stringify(m.right), 'zone', bar ? JSON.stringify(bar.zone) : null);
    check(`${label} : le volet est ouvert et entier dans le cadre`, m.open && !m.hidden && m.items >= 1 && pane.left >= -0.5 && pane.top >= -0.5 && pane.right <= width + 0.5 && pane.bottom <= height + 0.5, { volet: showRect(pane), cadre: [width, height] });
    check(`${label} : ni le volet ni aucun de ses boutons ne recouvrent la zone de la barre`, !hits(pane, bar) && shown.every(c => !hits(c.rect, bar)), { volet: showRect(pane), zone: bar && bar.zone, recouverts: shown.filter(c => hits(c.rect, bar)).map(c => c.name) });
    check(`${label} : le texte lui laisse sa place, sans rien recouvrir (marge à droite = largeur du volet + ce qu'il a cédé)`,
      m.box.right <= pane.left + 0.5 && Math.abs(parseFloat(m.margin) - (paneWidth + gutter)) <= 0.5 && (gutter < 0.5 ? m.right === '' : Math.abs(parseFloat(m.right) - gutter) < 0.5), { texte: showRect(m.box), volet: showRect(pane), marge: m.margin, droite: m.right });
    check(`${label} : le volet garde son en-tête (titre et boutons) à la vue`, m.header.bottom <= pane.bottom + 0.5 && pane.bottom - pane.top > 0, { entete: showRect(m.header), volet: showRect(pane) });
    const natural = { left: width - paneWidth, top: m.box.top, right: width, bottom: m.box.bottom };
    if (!hits(natural, bar)) {
      const isNatural = Math.abs(pane.right - width) < 0.5 && Math.abs(pane.top - m.box.top) < 0.5 && Math.abs(pane.bottom - m.box.bottom) < 0.5 && Math.abs(parseFloat(m.margin) - paneWidth) <= 0.5 && m.right === '';
      // Le texte n'a pas bougé depuis la référence : le volet est exactement celui d'alors.
      const sameAsRef = !ref || !sameRect(m.box, ref.box) || (sameRect(pane, ref.pane) && m.margin === ref.margin);
      check(`${label} : ${bar ? 'la barre ne touche pas le volet : il est' : 'le volet est'} où il a toujours été (bord droit du cadre, la hauteur du texte, marge = sa largeur, rien de posé en plus)`, isNatural && sameAsRef, { volet: showRect(pane), texte: showRect(m.box), marge: m.margin, droite: m.right, reference: ref && showRect(ref.pane) });
    } else {
      const z = bar.zone;
      const gap = bar.bord === 'droite' ? z.x - pane.right : bar.bord === 'bas' ? z.y - pane.bottom : bar.bord === 'haut' ? pane.top - (z.y + z.hauteur) : pane.left - (z.x + z.largeur);
      check(`${label} : la barre recouvre l'emplacement du volet : il ne cède que ce qu'elle en prend (il touche sa zone, à un pixel près)`, gap > -0.05 && gap < 1.01, { ecart: round(gap), volet: showRect(pane), naturel: showRect(natural), zone: z });
    }
  }

  // --- 700 × 400 : le volet reste ouvert, la barre passe par les quatre bords puis s'en va.
  {
    const size = [700, 400];
    const ctx = await t.openPage({ framed: true, lang: 'fr', stub: { barre: null }, width: size[0], height: size[1] });
    const { page, app } = ctx;
    await openPane(ctx);
    const ref = await paneOf(app);
    judgePane('sans barre, 700 × 400', ref, null, size, null);
    await app.evaluate(() => { document.getElementById('pp-track-pane').dataset.essai = 'meme'; });
    for (const bord of ['droite', null, 'gauche', 'haut', 'bas', 'droite']) {
      const bar = await setBar(ctx, bord, ...size);
      judgePane(`700 × 400, ${labelOf(bord)}`, await paneOf(app), bar, size, ref);
    }
    const kept = await app.evaluate(() => { const p = document.getElementById('pp-track-pane'); return { same: !!p && p.dataset.essai === 'meme', open: TrackChangesPane.isOpen(), count: document.querySelectorAll('#pp-track-pane').length }; });
    check('la barre a changé de bord volet ouvert : c\'est le même volet, toujours ouvert, rien n\'a été rouvert', kept.same && kept.open && kept.count === 1, kept);

    // La barre est à droite (et posée) : la souris atteint chaque bouton, « Accepter » et « Fermer » de la première ligne compris, qui étaient sous elle.
    const reach = await blockedControls(ctx);
    check('barre à droite : la vraie souris atteint chaque bouton du volet (aucun n\'est sous la barre)', reach.blocked.length === 0 && reach.seen >= 6, reach);
    const accept = await center(app, '#pp-track-pane .pp-trackpane-item .pp-trackpane-accept');
    await page.mouse.click(accept.x, accept.y);
    const accepted = await app.waitForFunction(() => document.querySelectorAll('#pp-track-pane .pp-trackpane-item').length === 2, null, { timeout: 5000 }).then(() => true, () => false);
    check('barre à droite : « Accepter » de la première ligne (vrai clic) résout cette modification, et elle seule', accepted);
    const close = await center(app, '#pp-track-pane .pp-trackpane-close');
    await page.mouse.click(close.x, close.y);
    const closed = await app.waitForFunction(() => !TrackChangesPane.isOpen(), null, { timeout: 5000 }).then(() => true, () => false);
    const after = await paneOf(app);
    check('barre à droite : « Fermer » (vrai clic) ferme le volet et rend sa place au texte (marge et décalage retirés)', closed && after.hidden && after.margin === '' && after.right === '', { fermé: closed, marge: after.margin, droite: after.right, caché: after.hidden });

    // Fermé, le volet ne se replace plus ; rouvert devant la barre, il se place tout de suite ; la barre partie, il revient au bord.
    await setBar(ctx, 'bas', ...size);
    await setBar(ctx, 'droite', ...size);
    const stay = await paneOf(app);
    check('volet fermé, la barre change de bord : le texte garde toute sa place (rien n\'est posé par un volet fermé)', stay.hidden && stay.margin === '' && stay.right === '', { marge: stay.margin, droite: stay.right });
    const barAtRight = await barOf(page, 'droite', ...size);
    await app.evaluate(() => TrackChangesPane.open());
    await app.waitForFunction(() => TrackChangesPane.isOpen(), null, { timeout: 3000 });
    await sleep(200);
    judgePane('700 × 400, volet rouvert, barre à droite', await paneOf(app), barAtRight, size, ref);
    await setBar(ctx, null, ...size);
    judgePane('700 × 400, volet rouvert, barre retirée', await paneOf(app), null, size, ref);
    await page.context().close();
  }

  // --- D'autres cadres : plus petit (560 × 300), étroit (420 × 400) et bas (700 × 260).
  for (const [width, height, edges] of [[560, 300, ['droite', 'bas', 'haut', 'gauche']], [420, 400, ['bas', 'droite']], [700, 260, ['droite', 'haut', 'bas']]]) {
    const size = [width, height];
    const ctx = await t.openPage({ framed: true, lang: 'fr', stub: { barre: null }, width, height });
    await openPane(ctx);
    const ref = await paneOf(ctx.app);
    judgePane(`sans barre, ${width} × ${height}`, ref, null, size, null);
    for (const bord of edges) {
      const bar = await setBar(ctx, bord, ...size);
      const m = await paneOf(ctx.app);
      judgePane(`${width} × ${height}, ${labelOf(bord)}`, m, bar, size, ref);
      if (bord === 'droite' || bord === 'bas') {
        const reach = await blockedControls(ctx);
        check(`${width} × ${height}, ${labelOf(bord)} : la vraie souris atteint chaque bouton du volet`, reach.blocked.length === 0 && reach.seen >= 3, reach);
      }
    }
    await ctx.page.context().close();
  }
}

await t.finish();
