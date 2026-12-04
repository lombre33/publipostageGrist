#!/usr/bin/env node
// Les couleurs de l'app face au thème de Grist (demandes du 01/12 : « adopter les variables CSS du thème Grist », puis « un thème qui suive l'instance de Grist avec son css au plus proche, et notre version à nous dans un
// thème par défaut Grist Factory »). Grist envoie à chaque widget son thème : grist-plugin-api.js (déjà chargé par index.html) pose sur <html> une feuille de variables `--grist-theme-*`, `data-grist-appearance="light|dark"` et
// `data-grist-theme` (GristLight, GristDark, HighContrastLight). Deux thèmes de couleurs (Réglages > Thème > Couleurs, `pp_palette`, `data-palette="grist"` sur <html>) :
//   - « Grist Factory » (au départ) : NOS couleurs (gris ardoise, bleu) ; seul le MODE clair ou sombre suit Grist ;
//   - « Grist » : les jetons neutres (plan de travail, surfaces, bordures, texte), l'accent (la couleur du bouton principal de Grist, assombrie seulement si elle ne tient pas 4,5:1 sous du blanc ; `primary-emphasis` en sombre pour le texte), l'angle des boutons et des champs et la police de l'interface suivent
//     Grist ; le rouge, l'ambre, le vert d'état et les couleurs de sorte de modèle restent ceux de l'app.
// 700x400, le vrai widget (index.html servi tel quel, faux Grist de dev-tests/grist-stub.js) ; ce faux Grist ne pose pas le thème : l'essai le pose À LA MAIN comme le fait grist-plugin-api.js, avec les valeurs d'un vrai Grist
// (dev-tests/fixtures/grist-themes.json, relevées dans grist-static 0.1.6 ; `InstanceBleue`, ajouté le 02/12, n'est PAS un relevé : GristLight avec les bleus vus sur la capture d'une instance, pour l'accent d'une instance qui tient déjà 4,5:1).
//  1) LA MATRICE DES PRIORITÉS, en direct (sans recharger), pour chacun des deux thèmes : choix de la personne (rien, clair, sombre) x thème de Grist (rien, GristLight, GristDark, HighContrastLight) x système (clair, sombre). Le mode
//     est le choix de la personne, puis celui de Grist, puis celui du système ; « Grist Factory » garde ses neutres et son bleu dans tous les cas ; « Grist » lit Grist (neutres et vert) quand le mode affiché est celui de Grist,
//     sinon ce sont les valeurs de Grist relevées pour ce mode (le vert en dur) et les neutres de l'app. C'est le cas qui échouait avant : Grist sombre sur un système clair laissait l'app en îlot clair.
//  2) 4,5:1 : le texte, le texte discret, l'encre de l'accent, le rouge, l'ambre, le vert et le violet de l'e-mail tiennent 4,5:1 sur le plan de travail, la surface et le fond creusé dans les trois thèmes de Grist (3:1 pour les
//     couleurs de sorte de modèle, des icônes, et pour l'accent seul), pour chacun des deux thèmes ; le blanc sur le bouton plein et sur son survol aussi, et l'encre de l'accent sur le fond teinté de l'accent.
//  3) CE QUI NE BOUGE PAS : le papier (la feuille de la page et son texte) est le même dans tous les cas ; `.pp-print-host` (l'impression) garde les couleurs claires et le bleu de la charte même dans un Grist sombre et sous
//     « Grist » ; le rouge et l'ambre sont ceux de l'app ; une variable qui manque (l'attribut sans la feuille) laisse les valeurs de l'app (et le vert de Grist en dur sous « Grist »).
//  4) HÉBERGÉE PAR GFS (`?gfs=`, consigne 119 de GFS) : l'app suit Grist comme seule - la même matrice (le kit de GFS repeint l'ambiance d'après `data-theme`, `data-grist-appearance` et le système) ; le mode est celui de Réglages,
//     puis celui de Grist, puis celui du système, et `GfsAmbiance.isDark()` dit la même chose que les feuilles pour chacune des 24 combinaisons ; sous « Grist » elle prend aussi l'angle et la police de Grist.
//  5) L'ANGLE ET LA POLICE : sous « Grist » dans Grist, `--radius-btn` et `--radius-input` valent `control-border-radius` de Grist et `--font-ui` sa police ; sous « Grist Factory », ou sans Grist, rien ne change.
//  6) RÉGLAGES : « Système » devient « Automatique » (« Automatic »), le texte du thème dit que Grist passe avant le système ; la section « Couleurs » (Grist Factory, Grist) est cochée sur « Grist Factory » au départ, le clic
//     sur « Grist » pose `data-palette` et garde `pp_palette`, le rechargement le relit, Ctrl + Z le défait, « Grist Factory » le retire ; sous une ambiance de GFS les deux cases sont grisées avec la raison.
// Lancé par run-headless.mjs (groupe Node « gristTheme », cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-grist-theme.mjs
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { start, seedModels, ROOT } from './gfs-page.mjs';

const t = await start({ name: 'verify-grist-theme', port: Number(process.env.GRIST_THEME_PORT || 8921) });
const { check } = t;
const SEED = seedModels();
const GRIST = JSON.parse(readFileSync(join(ROOT, 'dev-tests', 'fixtures', 'grist-themes.json'), 'utf8'));
const NAMES = Object.keys(GRIST).filter(key => !key.startsWith('_'));

// --- les couleurs : lecture, mélange et contraste (comme `color-mix(in srgb, ...)`)
const hex = text => { const h = String(text).trim().replace('#', ''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
// Le navigateur rend `rgb(r, g, b)` pour une couleur simple et `color(srgb r g b)` (0 à 1) pour le résultat d'un `color-mix`.
const rgbOf = (text) => {
  const m = String(text).match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/);
  if (m) return [+m[1], +m[2], +m[3]];
  const c = String(text).match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/);
  return c ? [+c[1] * 255, +c[2] * 255, +c[3] * 255] : null;
};
const mix = (a, b, pa) => a.map((v, i) => v * pa / 100 + b[i] * (100 - pa) / 100);
const close = (a, b, tol = 2) => !!a && !!b && a.every((v, i) => Math.abs(v - b[i]) <= tol);
const luminance = ([r, g, b]) => { const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const contrast = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
// La valeur d'une variable de Grist, ses renvois `var(--grist-theme-x)` suivis.
const grist = (name, key, depth = 0) => {
  const raw = GRIST[name].vars[key];
  const ref = /^var\(--grist-theme-([a-z0-9-]+)\)$/.exec(String(raw).trim());
  return ref && depth < 10 ? grist(name, ref[1], depth + 1) : String(raw).trim();
};

// Les valeurs de l'app dans chaque mode (css/style.css) pour les jetons que le thème « Grist » remplace.
const OURS = {
  light: { '--bg': '#f4f6fa', '--surface': '#ffffff', '--surface-sunken': '#eef1f6', '--border': '#dde2ea', '--border-strong': '#c3cad6', '--text': '#1b2430', '--text-muted': '#5f6b7e', '--text-faint': '#5f6b7e', '--pp-page-gutter': '#e4e8ef' },
  dark: { '--bg': '#171b23', '--surface': '#1e2430', '--surface-sunken': '#262e3c', '--border': '#323b4b', '--border-strong': '#465166', '--text': '#e7ecf5', '--text-muted': '#9aa6bb', '--text-faint': '#9aa6bb', '--pp-page-gutter': '#10141b' },
};
// Ce que le thème de Grist donne à ces jetons (css/style.css : `--surface-sunken` à 40 % du survol de Grist, `--text-muted` à 75 % du texte de Grist, fondus dans la surface).
const fromGrist = (name) => {
  const dark = GRIST[name].appearance === 'dark';
  const surface = hex(grist(name, 'bg-default')), body = hex(grist(name, 'body'));
  const muted = mix(body, surface, 75);
  return {
    '--bg': hex(grist(name, 'page-bg')), '--surface': surface, '--surface-sunken': mix(hex(grist(name, 'control-secondary-hover-bg')), surface, 40),
    '--border': hex(grist(name, 'decoration-secondary')), '--border-strong': hex(grist(name, 'decoration')), '--text': body, '--text-muted': muted, '--text-faint': muted,
    '--pp-page-gutter': hex(dark ? grist(name, 'bg-secondary') : grist(name, 'decoration-secondary')),
  };
};
const ours = mode => Object.fromEntries(Object.entries(OURS[mode]).map(([k, v]) => [k, hex(v)]));
const TOKENS = Object.keys(OURS.light);
// L'accent : sept jetons. Le bleu de l'app (« Grist Factory »), le vert en dur de « Grist » (les valeurs de GristLight, de GristDark pour le sombre) et ce que Grist donne quand son mode est celui qu'on affiche.
const ACCENT = ['--accent', '--accent-hover', '--accent-solid', '--accent-solid-hover', '--accent-ink', '--accent-soft', '--accent-soft-border'];
const BLUE = {
  light: ['#2f6fed', '#2558c4', '#2f6fed', '#2558c4', '#2558c4', '#e8f0fe', '#c7dbfd'],
  dark: ['#5b91f5', '#74a3f7', '#2f6fed', '#2558c4', '#74a3f7', '#24324b', '#35507d'],
};
const GREEN = {
  light: ['#007548', '#005c39', '#007548', '#005c39', '#007548', '#dcf4eb', '#aee4d0'],
  dark: ['#13d78d', '#5ee6b0', '#157a54', '#106243', '#13d78d', '#2f4748', '#276656'],
};
const accentOf = (list) => Object.fromEntries(ACCENT.map((k, i) => [k, hex(list[i])]));
// Le bouton principal de l'instance (`control-primary-bg`, ce que Grist peint à son propre « Ajouter ») dont la luminance relative est plafonnée, la teinte gardée : une couleur déjà plus sombre ne bouge pas (css/style.css, bloc
// `@supports`). 0,18 pour le bouton plein (4,56:1 sous du blanc : le plus clair que permette 4,5:1, le seul écart au natif est le contraste), 0,15 pour l'encre et l'icône d'accent (5,25:1 : elle tient aussi 4,5:1 sur le fond
// teinté et le fond creusé). Mise à l'échelle de la lumière linéaire, comme le fait `color(from ... xyz-d65 ...)`.
const FILL_CAP = 0.18, INK_CAP = 0.15;
const toLinear = v => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const toSrgb = l => 255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055);
const capped = (rgb, cap) => { const lin = rgb.map(toLinear); const y = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]; const k = Math.min(1, cap / y); return lin.map(l => toSrgb(l * k)); };
const fillOf = rgb => capped(rgb, FILL_CAP), inkOf = rgb => capped(rgb, INK_CAP);
const accentFromGrist = (name) => {
  const dark = GRIST[name].appearance === 'dark';
  const white = [255, 255, 255], black = [0, 0, 0];
  const native = hex(grist(name, 'control-primary-bg')), fill = fillOf(native), ink = inkOf(native), emphasis = hex(grist(name, 'primary-emphasis')), primary = hex(grist(name, 'primary')), surface = hex(grist(name, 'bg-default'));
  const soft = hex(grist(name, 'token-selection-opaque'));
  return dark
    ? { '--accent': emphasis, '--accent-hover': mix(emphasis, white, 85), '--accent-solid': fill, '--accent-solid-hover': mix(fill, black, 80), '--accent-ink': emphasis, '--accent-soft': soft, '--accent-soft-border': mix(primary, surface, 40) }
    : { '--accent': ink, '--accent-hover': mix(ink, black, 80), '--accent-solid': fill, '--accent-solid-hover': mix(fill, black, 80), '--accent-ink': ink, '--accent-soft': soft, '--accent-soft-border': mix(primary, surface, 35) };
};
const KEPT = ['--danger-ink', '--warn-ink', '--good', '--t-doc', '--t-grid', '--t-slides', '--t-email', '--on-accent'];

// --- ce que la page lit
// Pose (ou retire) le thème de Grist comme grist-plugin-api.js : la feuille dans une couche, `color-scheme` en ligne et les deux attributs.
const setGrist = (app, theme) => app.evaluate(({ theme }) => {
  const root = document.documentElement;
  let style = document.getElementById('grist-theme');
  if (!theme) { if (style) style.remove(); root.removeAttribute('data-grist-appearance'); root.removeAttribute('data-grist-theme'); root.style.removeProperty('color-scheme'); return; }
  if (!style) { style = document.createElement('style'); style.id = 'grist-theme'; document.head.append(style); }
  style.textContent = theme.vars ? '@layer grist-theme {\n  :root {\n' + Object.entries(theme.vars).map(([k, v]) => `--grist-theme-${k}: ${v};`).join('\n') + '\n  }\n}\n' : '';
  root.setAttribute('data-grist-theme', theme.name);
  root.setAttribute('data-grist-appearance', theme.appearance);
  root.style.setProperty('color-scheme', theme.appearance);
}, { theme });
const setChoice = (app, choice) => app.evaluate((c) => { if (c) document.documentElement.setAttribute('data-theme', c); else document.documentElement.removeAttribute('data-theme'); }, choice);
// Le thème de couleurs, par ce que fait la case de Réglages (Settings.setPalette : l'attribut et `pp_palette`).
const setPalette = (app, value) => app.evaluate((v) => Settings.setPalette(v), value);
// Les couleurs des jetons, lues comme le navigateur les peint (un `color-mix` n'est calculé qu'une fois posé sur une propriété), sur `<html>` ou, pour l'impression, dans un `.pp-print-host`.
const read = (app, tokens, printHost = false) => app.evaluate(({ tokens, printHost }) => {
  const host = document.createElement('div');
  if (printHost) { host.className = 'pp-print-host'; host.style.cssText = 'position:absolute;visibility:hidden'; document.body.append(host); }
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;visibility:hidden';
  (printHost ? host : document.body).append(probe);
  const out = {};
  for (const token of tokens) { probe.style.color = ''; probe.style.color = `var(${token})`; out[token] = getComputedStyle(probe).color; }
  host.remove(); probe.remove();
  return out;
}, { tokens, printHost });
const toRgb = values => Object.fromEntries(Object.entries(values).map(([k, v]) => [k, rgbOf(v)]));
const sameOn = (keys, got, expected, tol = 2) => keys.every(k => close(got[k], expected[k], tol));
const same = (got, expected, tol = 2) => sameOn(TOKENS, got, expected, tol);
const show = values => Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v && v.map(Math.round).join(',')]));

const standalone = await t.openPage({ hosted: false, seed: SEED, lang: 'fr' });
const hosted = await t.openPage({ hosted: true, seed: SEED, lang: 'fr' });
const sa = standalone.app, hs = hosted.app;
// Hébergée ou seule, l'app lit le thème de Grist : plus aucune marque ne l'en écarte (`data-gfs-hosted` n'existe plus).
const marker = app => app.evaluate(() => document.documentElement.hasAttribute('data-gfs-hosted'));
check('ni l\'app seule ni l\'app hébergée par GFS (?gfs=) ne portent data-gfs-hosted (Grist est lu des deux façons)', (await marker(sa)) === false && (await marker(hs)) === false);
check('hébergée par GFS, GfsAmbiance est bien là (la pose de l\'ambiance existe) ; seule, elle ne démarre pas', (await hs.evaluate(() => typeof GfsAmbiance.isDark)) === 'function' && (await hs.evaluate(() => GfsLink.hosted)) === true && (await sa.evaluate(() => GfsLink.hosted)) === false);
const paletteAttr = app => app.evaluate(() => document.documentElement.getAttribute('data-palette'));
check('au départ l\'app est en « Grist Factory » : pas de data-palette', (await paletteAttr(sa)) === null && (await sa.evaluate(() => Settings.getPalette())) === 'factory');

// --- 1) la matrice des priorités, en direct
const CHOICES = [null, 'light', 'dark'];
const GRISTS = [null, ...NAMES];
const SYSTEMS = ['light', 'dark'];
// `palette` : 'factory' ou 'grist'. Sous « Grist Factory » les neutres et l'accent restent ceux de l'app dans le mode affiché ; sous « Grist » ils sont ceux de Grist quand son mode est celui qu'on affiche, sinon les neutres de
// l'app et le vert en dur du mode affiché.
async function matrix(app, page, { honorsGrist, palette, label }) {
  await setPalette(app, palette);
  const bad = [];
  let count = 0;
  for (const os of SYSTEMS) {
    await page.emulateMedia({ colorScheme: os });
    for (const g of GRISTS) {
      await setGrist(app, g ? { name: g, appearance: GRIST[g].appearance, vars: GRIST[g].vars } : null);
      for (const choice of CHOICES) {
        await setChoice(app, choice);
        const gristMode = honorsGrist && g ? GRIST[g].appearance : null;
        const mode = choice || gristMode || os;
        const follows = palette === 'grist' && !!g && honorsGrist && GRIST[g].appearance === mode;
        const expected = follows ? fromGrist(g) : ours(mode);
        const expectedAccent = palette === 'factory' ? accentOf(BLUE[mode]) : follows ? accentFromGrist(g) : accentOf(GREEN[mode]);
        const got = toRgb(await read(app, [...TOKENS, ...ACCENT]));
        count++;
        if (!same(got, expected) || !sameOn(ACCENT, got, expectedAccent)) bad.push({ os, grist: g, choice, mode, follows, got: show(got), expected: show({ ...expected, ...expectedAccent }) });
      }
    }
  }
  check(`${label} : ${count} combinaisons (choix x thème de Grist x système), le mode, les jetons neutres et l'accent sont ceux qu'on attend`, bad.length === 0, bad.slice(0, 2));
  await setGrist(app, null); await setChoice(app, null); await page.emulateMedia({ colorScheme: 'light' }); await setPalette(app, 'factory');
}
await matrix(sa, standalone.page, { honorsGrist: true, palette: 'factory', label: 'l\'app seule, « Grist Factory »' });
await matrix(sa, standalone.page, { honorsGrist: true, palette: 'grist', label: 'l\'app seule, « Grist »' });
// Le cas qui échouait avant, dit en clair : Grist sombre, système clair, aucun choix. Le mode suit Grist sous les deux thèmes ; les neutres de Grist et le vert sous « Grist » seulement.
await setGrist(sa, { name: 'GristDark', appearance: 'dark', vars: GRIST.GristDark.vars });
const islandFactory = toRgb(await read(sa, TOKENS));
check('Grist sombre sur un système clair, « Grist Factory » : l\'app est sombre (plus un îlot clair), avec ses neutres à elle', luminance(islandFactory['--surface']) < 0.1 && same(islandFactory, ours('dark')), show(islandFactory));
await setPalette(sa, 'grist');
const island = toRgb(await read(sa, TOKENS));
check('Grist sombre sur un système clair, « Grist » : la surface est celle de Grist (sombre), plus un îlot clair', luminance(island['--surface']) < 0.1 && close(island['--surface'], hex(grist('GristDark', 'bg-default'))), show(island));
await setGrist(sa, null);
await setGrist(sa, { name: 'GristLight', appearance: 'light', vars: GRIST.GristLight.vars });
await standalone.page.emulateMedia({ colorScheme: 'dark' });
const island2 = toRgb(await read(sa, TOKENS));
check('Grist clair sur un système sombre, « Grist » : la surface est celle de Grist (claire), plus un îlot sombre', luminance(island2['--surface']) > 0.8, show(island2));
await setGrist(sa, null); await standalone.page.emulateMedia({ colorScheme: 'light' });
// Une feuille de Grist qui change en direct (l'utilisateur change de thème dans Grist) repeint sans recharger.
await setGrist(sa, { name: 'GristLight', appearance: 'light', vars: GRIST.GristLight.vars });
const live1 = toRgb(await read(sa, ['--surface', '--bg', '--accent-solid']));
await setGrist(sa, { name: 'GristDark', appearance: 'dark', vars: GRIST.GristDark.vars });
const live2 = toRgb(await read(sa, ['--surface', '--bg', '--accent-solid']));
check('un changement de thème dans Grist repeint l\'app sans la recharger (« Grist » : plan de travail et vert)', close(live1['--bg'], hex(grist('GristLight', 'page-bg'))) && close(live2['--bg'], hex(grist('GristDark', 'page-bg')))
  && close(live1['--accent-solid'], fillOf(hex(grist('GristLight', 'control-primary-bg')))) && close(live2['--accent-solid'], fillOf(hex(grist('GristDark', 'control-primary-bg')))), { live1: show(live1), live2: show(live2) });

// L'écart du 02/12 : sur une instance au thème bleu (capture d'Antoine), « Ajouter » de Grist est #3e5de7 (5,35:1 sous du blanc) et les boutons pleins de l'app étaient #223e9e, le `primary-dim` pris par précaution pour le vert.
// La variable native `--grist-theme-control-primary-bg` (celle de « Ajouter » dans le code de Grist), lue telle quelle quand elle tient le contraste : exactement la sienne (InstanceBleue ; un bleu à 4,81:1, que le plafond de
// l'encre assombrit mais pas celui du bouton), le vert clair de Grist (2,71:1) ramené juste assez, de la même teinte.
const WHITE = [255, 255, 255];
await setGrist(sa, { name: 'InstanceBleue', appearance: 'light', vars: GRIST.InstanceBleue.vars });
const inst = toRgb(await read(sa, ['--accent', '--accent-ink', '--accent-solid', '--accent-solid-hover']));
check('instance au bouton principal bleu qui tient déjà le contraste (#3e5de7, 5,35:1) : le bouton plein, l\'accent et l\'encre sont EXACTEMENT la valeur native de `control-primary-bg` (plus son primary-dim #223e9e)',
  ['--accent', '--accent-ink', '--accent-solid'].every(k => close(inst[k], hex('#3e5de7'), 1)) && !close(inst['--accent-solid'], hex('#223e9e'), 12) && contrast(WHITE, hex('#3e5de7')) >= 4.5, show(inst));
check('et son survol est plus foncé que le bouton, le blanc y tient 4,5:1', luminance(inst['--accent-solid-hover']) < luminance(inst['--accent-solid']) && contrast(WHITE, inst['--accent-solid-hover']) >= 4.5, show(inst));
// Un bleu à 4,81:1 sous du blanc (#4a65ec) : le bouton plein reste EXACTEMENT sa valeur native (le blanc y tient 4,5:1) ; seule l'encre d'accent, qui doit aussi tenir sur le fond teinté, est assombrie.
await setGrist(sa, { name: 'InstanceBleue', appearance: 'light', vars: { ...GRIST.InstanceBleue.vars, primary: '#4a65ec' } });
const mid = toRgb(await read(sa, ['--accent-ink', '--accent-solid', '--accent-soft']));
check('un bleu natif à 4,81:1 (#4a65ec) : le bouton plein reste EXACTEMENT #4a65ec (aucun assombrissement tant que le blanc y tient 4,5:1), l\'encre d\'accent est plus foncée et tient 4,5:1 sur le fond teinté',
  close(mid['--accent-solid'], hex('#4a65ec'), 1) && contrast(WHITE, mid['--accent-solid']) >= 4.5 && luminance(mid['--accent-ink']) < luminance(hex('#4a65ec')) && contrast(mid['--accent-ink'], mid['--accent-soft']) >= 4.5, show(mid));
// Une variable native qui manque : le repli en dur (le `primary-dim` de GristLight), pas une couleur inventée.
const { 'control-primary-bg': droppedNative, ...withoutNative } = GRIST.GristLight.vars;
await setGrist(sa, { name: 'GristLight', appearance: 'light', vars: withoutNative });
const noNative = toRgb(await read(sa, ['--accent-solid']))['--accent-solid'];
check('sans `control-primary-bg` (Grist qui ne la donne pas), le bouton plein retombe sur le `primary-dim` de Grist', close(noNative, hex(grist('GristLight', 'primary-dim')), 1), show({ noNative }));
await setGrist(sa, { name: 'GristLight', appearance: 'light', vars: GRIST.GristLight.vars });
const lightGreen = toRgb(await read(sa, ['--accent-solid']))['--accent-solid'];
const greenRatio = contrast(WHITE, lightGreen);
const linearOf = rgb => rgb.map(toLinear);
const grayed = linearOf(lightGreen), original = linearOf(hex(grist('GristLight', 'primary')));
const sameHue = grayed.every((v, i) => Math.abs(v / grayed[1] - original[i] / original[1]) < 0.03);
check('le vert clair de Grist (2,71:1 sous du blanc) est ramené juste assez pour le bouton : 4,5 à 4,65:1, de la même teinte (et plus le primary-dim)', greenRatio >= 4.5 && greenRatio <= 4.65 && sameHue && !close(lightGreen, hex(grist('GristLight', 'primary-dim')), 4), { lightGreen: show({ lightGreen }).lightGreen, greenRatio: +greenRatio.toFixed(2) });
await setGrist(sa, { name: 'GristDark', appearance: 'dark', vars: GRIST.GristDark.vars });
const darkFill = toRgb(await read(sa, ['--accent-solid']))['--accent-solid'];
check('en sombre, le bouton principal de Grist (#157a54, 5,32:1) tient déjà : il n\'est pas touché', close(darkFill, hex(grist('GristDark', 'control-primary-bg')), 1), show({ darkFill }));
await setGrist(sa, null); await setPalette(sa, 'factory');

// --- 2) 4,5:1 dans les trois thèmes de Grist, pour chacun des deux thèmes de couleurs, dans le mode de Grist
const INK = ['--text', '--text-muted', '--accent-ink', '--danger-ink', '--warn-ink', '--good', '--t-email'];
const ICON = ['--t-doc', '--t-grid', '--t-slides', '--accent'];
const GROUNDS = ['--bg', '--surface', '--surface-sunken'];
const failing = [];
let measured = 0;
const measure = async (name, mode, palette) => {
  const c = toRgb(await read(sa, [...TOKENS, ...ACCENT, ...KEPT]));
  const note = { name, mode, palette };
  for (const ground of GROUNDS) {
    for (const ink of INK) { measured++; const r = contrast(c[ink], c[ground]); if (r < 4.5) failing.push({ ...note, ink, ground, ratio: +r.toFixed(2) }); }
    for (const icon of ICON) { measured++; const r = contrast(c[icon], c[ground]); if (r < 3) failing.push({ ...note, icon, ground, ratio: +r.toFixed(2) }); }
  }
  for (const solid of ['--accent-solid', '--accent-solid-hover']) { measured++; const r = contrast(c['--on-accent'], c[solid]); if (r < 4.5) failing.push({ ...note, pair: `on-accent / ${solid}`, ratio: +r.toFixed(2) }); }
  measured++; const onSoft = contrast(c['--accent-ink'], c['--accent-soft']); if (onSoft < 4.5) failing.push({ ...note, pair: 'accent-ink / accent-soft', ratio: +onSoft.toFixed(2) });
  measured++; const onSoftText = contrast(c['--text'], c['--accent-soft']); if (onSoftText < 4.5) failing.push({ ...note, pair: 'text / accent-soft', ratio: +onSoftText.toFixed(2) });
};
for (const palette of ['factory', 'grist']) {
  await setPalette(sa, palette);
  for (const name of NAMES) {
    await setGrist(sa, { name, appearance: GRIST[name].appearance, vars: GRIST[name].vars });
    await measure(name, GRIST[name].appearance, palette);
  }
  // Sans thème de Grist (hors Grist), clair puis sombre : les valeurs en dur de chaque thème tiennent aussi, y compris sous « Grist ».
  await setGrist(sa, null);
  for (const mode of SYSTEMS) { await standalone.page.emulateMedia({ colorScheme: mode }); await measure('hors Grist', mode, palette); }
  // Un choix de Réglages qui n'est pas le mode de Grist : le vert en dur de ce mode sur les neutres de l'app.
  for (const name of NAMES) {
    const other = GRIST[name].appearance === 'dark' ? 'light' : 'dark';
    await setGrist(sa, { name, appearance: GRIST[name].appearance, vars: GRIST[name].vars }); await setChoice(sa, other);
    await measure(name, other + ' (choisi)', palette);
    await setChoice(sa, null);
  }
  await setGrist(sa, null); await standalone.page.emulateMedia({ colorScheme: 'light' });
}
await setPalette(sa, 'factory');
check(`4,5:1 (3:1 pour les icônes de sorte et l'accent seul) tenus sur le plan de travail, la surface et le fond creusé, le blanc sur le bouton plein et son survol, l'encre de l'accent sur son fond teinté, pour « Grist Factory » et « Grist » dans les trois thèmes de Grist, hors Grist et avec un mode choisi (${measured} mesures)`, failing.length === 0, failing.slice(0, 4));

// --- 3) ce qui ne bouge pas : la référence est l'app SANS thème de Grist, dans le même mode (clair, puis sombre sur un système sombre)
const paperOf = app => app.evaluate(() => {
  const pick = (sel, props) => { const el = document.querySelector(sel); if (!el) return null; const cs = getComputedStyle(el); return props.map(p => cs[p]).join('|'); };
  return { feuille: pick('.v2-page-sheet', ['backgroundColor']), texte: pick('.tiptap p', ['color']) };
});
const reference = {};
for (const mode of SYSTEMS) {
  await standalone.page.emulateMedia({ colorScheme: mode });
  reference[mode] = { kept: toRgb(await read(sa, KEPT)), accent: toRgb(await read(sa, ACCENT)), paper: await paperOf(sa), print: toRgb(await read(sa, [...TOKENS, ...ACCENT], true)) };
}
check('la feuille du papier existe et son texte aussi', !!reference.light.paper.feuille && !!reference.light.paper.texte, reference.light.paper);
const keptMoved = [], paperMoved = [], printMoved = [], blueMoved = [];
for (const palette of ['factory', 'grist']) {
  await setPalette(sa, palette);
  for (const name of NAMES) {
    const mode = GRIST[name].appearance;
    await standalone.page.emulateMedia({ colorScheme: mode });
    await setGrist(sa, { name, appearance: mode, vars: GRIST[name].vars });
    const kept = toRgb(await read(sa, KEPT));
    if (!KEPT.every(k => close(kept[k], reference[mode].kept[k], 0))) keptMoved.push({ palette, name, kept: show(kept), reference: show(reference[mode].kept) });
    if (palette === 'factory') { const acc = toRgb(await read(sa, ACCENT)); if (!sameOn(ACCENT, acc, reference[mode].accent, 0)) blueMoved.push({ name, acc: show(acc) }); }
    const paper = await paperOf(sa);
    if (JSON.stringify(paper) !== JSON.stringify(reference[mode].paper)) paperMoved.push({ palette, name, paper, reference: reference[mode].paper });
    const print = toRgb(await read(sa, [...TOKENS, ...ACCENT], true));
    if (!sameOn([...TOKENS, ...ACCENT], print, reference[mode].print, 0)) printMoved.push({ palette, name, print: show(print) });
  }
}
// Et un Grist sombre posé sur un système clair (le cas du changement) ne change ni le papier ni l'impression, sous les deux thèmes.
await standalone.page.emulateMedia({ colorScheme: 'light' });
await setGrist(sa, { name: 'GristDark', appearance: 'dark', vars: GRIST.GristDark.vars });
const inDark = {};
for (const palette of ['factory', 'grist']) {
  await setPalette(sa, palette);
  inDark[palette] = { paper: await paperOf(sa), print: toRgb(await read(sa, [...TOKENS, ...ACCENT], true)) };
}
check('le rouge, l\'ambre, le vert d\'état, les couleurs de sorte et le blanc sur l\'accent sont ceux de l\'app dans les trois thèmes de Grist, sous les deux thèmes de couleurs', keptMoved.length === 0, keptMoved.slice(0, 2));
check('« Grist Factory » garde le bleu de l\'app (accent, survol, encre, fond teinté) dans les trois thèmes de Grist', blueMoved.length === 0, blueMoved.slice(0, 2));
check('le papier (feuille et texte) est le même dans les trois thèmes de Grist, sous les deux thèmes de couleurs, et dans un Grist sombre sur un système clair', paperMoved.length === 0
  && ['factory', 'grist'].every(p => JSON.stringify(inDark[p].paper) === JSON.stringify(reference.light.paper)), { paperMoved: paperMoved.slice(0, 2), inDark: inDark.grist.paper });
check('l\'impression (.pp-print-host) garde les couleurs claires et le bleu de la charte dans un Grist sombre, sous « Grist » comme sous « Grist Factory »', printMoved.length === 0
  && ['factory', 'grist'].every(p => sameOn([...TOKENS, ...ACCENT], inDark[p].print, reference.light.print, 0)) && close(reference.light.print['--surface'], hex('#ffffff'), 0) && close(reference.light.print['--bg'], hex('#f4f6fa'), 0)
  && close(reference.light.print['--accent-solid'], hex('#2f6fed'), 0), { printMoved: printMoved.slice(0, 2), print: show(inDark.grist.print) });
// Une variable qui manque : l'attribut sans la feuille laisse les valeurs de l'app (le vert en dur sous « Grist »), exactement ; une feuille où il ne reste que le texte de Grist ne casse ni le texte discret ni le fond creusé
// (un mélange sans l'une de ses variables retombe sur l'app).
await standalone.page.emulateMedia({ colorScheme: 'light' });
await setGrist(sa, { name: 'GristDark', appearance: 'dark', vars: null });
await setPalette(sa, 'grist');
const noVars = toRgb(await read(sa, [...TOKENS, ...ACCENT]));
check('l\'attribut de Grist sans sa feuille de variables, sous « Grist » : les neutres de l\'app et le vert en dur (mode sombre) restent, exactement', same(noVars, ours('dark'), 0) && sameOn(ACCENT, noVars, accentOf(GREEN.dark), 0), show(noVars));
await setGrist(sa, { name: 'GristDark', appearance: 'dark', vars: { body: GRIST.GristDark.vars.body } });
const partial = toRgb(await read(sa, [...TOKENS, ...ACCENT]));
check('une feuille où il ne reste que le texte de Grist : le texte le suit, le texte discret, le fond creusé et le vert en dur gardent la valeur de l\'app', close(partial['--text'], hex(grist('GristDark', 'body'))) && close(partial['--text-muted'], hex(OURS.dark['--text-muted']), 0)
  && close(partial['--surface-sunken'], hex(OURS.dark['--surface-sunken']), 0) && sameOn(ACCENT, partial, accentOf(GREEN.dark), 0), show(partial));
await setGrist(sa, null); await setPalette(sa, 'factory');

// --- 4) hébergée par GFS : Grist est lu comme seule (consigne 119 de GFS : « Automatique » suit Grist, puis le système, le choix de Réglages restant devant)
await matrix(hs, hosted.page, { honorsGrist: true, palette: 'factory', label: 'hébergée par GFS, « Grist Factory »' });
await matrix(hs, hosted.page, { honorsGrist: true, palette: 'grist', label: 'hébergée par GFS, « Grist »' });
// `GfsAmbiance.isDark()` : ce que le kit lit pour repeindre l'ambiance. Il dit le mode que montrent les feuilles, pour chacune des 30 combinaisons (choix de Réglages x aucun thème ou quatre thèmes de Grist x système) : le choix, puis Grist, puis le système.
const isDarkBad = [];
let isDarkCount = 0;
for (const os of SYSTEMS) {
  await hosted.page.emulateMedia({ colorScheme: os });
  for (const g of GRISTS) {
    await setGrist(hs, g ? { name: g, appearance: GRIST[g].appearance, vars: GRIST[g].vars } : null);
    for (const choice of CHOICES) {
      await setChoice(hs, choice);
      const mode = choice || (g ? GRIST[g].appearance : null) || os;
      const dark = await hs.evaluate(() => GfsAmbiance.isDark());
      const paints = luminance(toRgb(await read(hs, ['--surface']))['--surface']) < 0.1;
      isDarkCount++;
      if (dark !== (mode === 'dark') || paints !== dark) isDarkBad.push({ os, grist: g, choice, mode, isDark: dark, feuilles: paints ? 'sombre' : 'clair' });
    }
  }
}
check(`hébergée par GFS : GfsAmbiance.isDark() dit le mode des feuilles dans les ${isDarkCount} combinaisons (le choix de Réglages, puis Grist, puis le système)`, isDarkBad.length === 0 && isDarkCount === SYSTEMS.length * GRISTS.length * CHOICES.length && isDarkCount === 30, isDarkBad.slice(0, 3));
await setChoice(hs, null);
// Les deux cas que GFS a mesurés (Grist et le système n'ont pas le même mode), dits en clair.
await hosted.page.emulateMedia({ colorScheme: 'light' });
await setGrist(hs, { name: 'GristDark', appearance: 'dark', vars: GRIST.GristDark.vars });
const hostedDark = toRgb(await read(hs, TOKENS));
check('hébergée par GFS, dans un Grist sombre sur un système clair : l\'app est sombre avec ses valeurs (plus un îlot clair), et GfsAmbiance.isDark() le dit', same(hostedDark, ours('dark')) && luminance(hostedDark['--surface']) < 0.1 && (await hs.evaluate(() => GfsAmbiance.isDark())) === true, show(hostedDark));
await hosted.page.emulateMedia({ colorScheme: 'dark' });
await setGrist(hs, { name: 'GristLight', appearance: 'light', vars: GRIST.GristLight.vars });
const hostedLightGrist = toRgb(await read(hs, TOKENS));
check('hébergée par GFS, Grist clair sur un système sombre : l\'app est claire avec ses valeurs (plus un îlot sombre), et GfsAmbiance.isDark() le dit', same(hostedLightGrist, ours('light')) && (await hs.evaluate(() => GfsAmbiance.isDark())) === false, show(hostedLightGrist));
// Le choix explicite de la personne (Réglages > Thème) reste devant Grist, hébergée aussi.
await setChoice(hs, 'dark');
const hostedChoseDark = toRgb(await read(hs, TOKENS));
check('hébergée par GFS, Grist clair mais « Sombre » choisi dans Réglages : l\'app est sombre (le choix passe devant Grist), et GfsAmbiance.isDark() le dit', same(hostedChoseDark, ours('dark')) && (await hs.evaluate(() => GfsAmbiance.isDark())) === true, show(hostedChoseDark));
await setChoice(hs, null);
// Un changement de thème dans Grist repeint l'app hébergée sans recharger, et le mode que lit le kit change avec lui.
await setGrist(hs, { name: 'GristDark', appearance: 'dark', vars: GRIST.GristDark.vars });
check('hébergée par GFS, Grist passe en sombre en direct : l\'app suit sans recharger et GfsAmbiance.isDark() aussi', luminance(toRgb(await read(hs, ['--surface']))['--surface']) < 0.1 && (await hs.evaluate(() => GfsAmbiance.isDark())) === true);
await setGrist(hs, null);
await standalone.page.emulateMedia({ colorScheme: 'light' });
await hosted.page.emulateMedia({ colorScheme: 'light' });

// --- 5) l'angle des boutons et des champs, la police : sous « Grist » dans Grist seulement
const shape = app => app.evaluate(() => {
  const root = getComputedStyle(document.documentElement);
  const button = document.getElementById('v2-btn-settings');
  const field = document.querySelector('#toolbar-top select, #toolbar-top input[type="text"]');
  return {
    btn: root.getPropertyValue('--radius-btn').trim(), input: root.getPropertyValue('--radius-input').trim(), font: root.getPropertyValue('--font-ui').replace(/\s+/g, ' ').trim(),
    buttonRadius: button ? getComputedStyle(button).borderTopLeftRadius : null, buttonFont: button ? getComputedStyle(button).fontFamily : null, fieldRadius: field ? getComputedStyle(field).borderTopLeftRadius : null,
  };
});
const OUR_FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const gristFont = GRIST.GristLight.vars['font-family'].replace(/\s+/g, ' ').trim();
const base = await shape(sa);
check('« Grist Factory », hors Grist : angle et police de l\'app (aucun `--radius-btn` posé, `--font-ui` à nous)', base.btn === '' && base.input === '' && base.font === OUR_FONT && base.buttonRadius !== '4px', base);
await setGrist(sa, { name: 'GristLight', appearance: 'light', vars: GRIST.GristLight.vars });
const factoryInGrist = await shape(sa);
check('« Grist Factory », dans Grist : toujours l\'angle et la police de l\'app', factoryInGrist.btn === '' && factoryInGrist.font === OUR_FONT && factoryInGrist.buttonRadius === base.buttonRadius, factoryInGrist);
await setPalette(sa, 'grist');
const gristShape = await shape(sa);
check('« Grist », dans Grist : l\'angle des boutons et des champs est celui de Grist (4 px) et la police de l\'interface la sienne', gristShape.btn === '4px' && gristShape.input === '4px' && gristShape.buttonRadius === '4px' && gristShape.fieldRadius === '4px'
  && gristShape.font === gristFont && /apple-system/.test(gristShape.buttonFont || ''), gristShape);
await setGrist(sa, null);
const gristAlone = await shape(sa);
check('« Grist », sans Grist (variables absentes) : l\'angle et la police de l\'app, rien de cassé', gristAlone.btn === '' && gristAlone.font === OUR_FONT && gristAlone.buttonRadius === base.buttonRadius, gristAlone);
await setPalette(hs, 'grist');
await setGrist(hs, { name: 'GristLight', appearance: 'light', vars: GRIST.GristLight.vars });
const gristHosted = await shape(hs);
check('« Grist », hébergée par GFS : comme seule, l\'angle des boutons et des champs est celui de Grist (4 px) et la police de l\'interface la sienne', gristHosted.btn === '4px' && gristHosted.input === '4px' && gristHosted.font === gristFont, gristHosted);
await setGrist(hs, null); await setPalette(hs, 'factory'); await setPalette(sa, 'factory');

// --- 6) Réglages
const labels = await sa.evaluate(() => ({
  fr: (document.querySelector('input[name="settings-theme"][value="system"]').parentElement.textContent || '').trim(),
  intro: (document.querySelector('[data-settings-panel="theme"] .settings-panel-intro').textContent || '').trim(),
  lang: document.documentElement.lang,
}));
check('Réglages > Thème : « Système » devient « Automatique », et le texte dit que Grist passe avant le système', labels.fr === 'Automatique' && /Grist/.test(labels.intro) && /système/.test(labels.intro), labels);
const sources = readFileSync(join(ROOT, 'js', 'i18n-texts-settings.js'), 'utf8');
check('le même texte existe en anglais : « Automatic » et la phrase sur Grist', /'settings\.theme\.system': \{ fr: 'Automatique', en: 'Automatic' \}/.test(sources) && /“Automatic” follows the Grist theme/.test(sources));
check('la section « Couleurs » a ses textes en français et en anglais (titre, phrase, les deux thèmes, la note de GFS)', /'settings\.palette\.title': \{ fr: 'Couleurs', en: 'Colors' \}/.test(sources) && /'settings\.palette\.factory': \{ fr: '\{nom\.marque\}', en: '\{nom\.marque\}', white: \{ fr: 'Par défaut', en: 'Default' \} \}/.test(sources)
  && /'settings\.palette\.grist': \{ fr: 'Grist', en: 'Grist' \}/.test(sources) && /“\{nom\.marque\}” keeps our colors/.test(sources) && /'settings\.palette\.gfsNote'/.test(sources));
await setGrist(sa, { name: 'GristDark', appearance: 'dark', vars: GRIST.GristDark.vars });
const viaSettings = await sa.evaluate(() => {
  Settings.setTheme('light');
  const light = document.documentElement.getAttribute('data-theme');
  const lightSurface = getComputedStyle(document.documentElement).getPropertyValue('--surface').trim();
  Settings.setTheme('system');
  const system = document.documentElement.getAttribute('data-theme');
  return { light, lightSurface, system };
});
check('Settings.setTheme(\'light\') pose le choix, qui passe devant Grist sombre ; \'system\' retire data-theme et rend la main à Grist', viaSettings.light === 'light' && viaSettings.lightSurface.toLowerCase() === '#ffffff' && viaSettings.system === null, viaSettings);
await setGrist(sa, null);

// La case « Couleurs » au vrai clic : cochée sur « Grist Factory » au départ, « Grist » pose l'attribut et garde la clé, le rechargement la relit, Ctrl + Z la défait.
const page = standalone.page;
await page.setViewportSize({ width: 700, height: 400 });
const opened = await sa.evaluate(() => { document.getElementById('v2-btn-settings').click(); document.querySelector('[data-settings-tab="theme"]').click(); return true; });
const radioState = () => sa.evaluate(() => ({ factory: document.querySelector('input[name="settings-palette"][value="factory"]').checked, grist: document.querySelector('input[name="settings-palette"][value="grist"]').checked,
  disabled: [...document.querySelectorAll('input[name="settings-palette"]')].map(r => r.disabled), noteHidden: document.getElementById('settings-palette-gfs-note').hidden, attr: document.documentElement.getAttribute('data-palette'),
  stored: (() => { try { return localStorage.getItem('pp_palette'); } catch (e) { return 'refusé'; } })() }));
const first = await radioState();
check('Réglages > Thème > Couleurs : « Grist Factory » est coché au départ, les deux cases sont libres et la note de GFS est cachée', opened && first.factory && !first.grist && first.disabled.every(d => d === false) && first.noteHidden && first.attr === null, first);
await sa.locator('label:has(input[name="settings-palette"][value="grist"])').click();
const afterClick = await radioState();
check('le clic sur « Grist » pose data-palette="grist" et garde pp_palette = grist', afterClick.grist && afterClick.attr === 'grist' && afterClick.stored === 'grist', afterClick);
const nativeAccent = () => sa.evaluate(() => getComputedStyle(document.documentElement).accentColor);
const green = toRgb(await read(sa, ['--accent-solid']));
const nativeGreen = await nativeAccent();
check('et l\'app passe au vert de Grist à l\'instant (sans recharger), les cases et les boutons radio natifs aussi (accent-color)', close(green['--accent-solid'], hex(GREEN.light[2])) && close(rgbOf(nativeGreen), hex(GREEN.light[0])), { green: show(green), nativeGreen });
await page.reload();
await sa.waitForFunction(() => typeof EditorCore !== 'undefined' && EditorCore.getEditor && EditorCore.getEditor(), null, { timeout: 60000 });
await sa.waitForFunction(() => { const el = document.getElementById('status-msg'); return !!el && /prêt|ready|ouvert|opened|non enregistré|not saved/i.test(el.textContent || ''); }, null, { timeout: 90000 });
const afterReload = await sa.evaluate(() => ({ attr: document.documentElement.getAttribute('data-palette'), palette: Settings.getPalette() }));
check('au rechargement la page relit le choix : data-palette="grist" dès le départ', afterReload.attr === 'grist' && afterReload.palette === 'grist', afterReload);
await sa.evaluate(() => { document.getElementById('v2-btn-settings').click(); document.querySelector('[data-settings-tab="theme"]').click(); });
const reopened = await radioState();
check('et la case « Grist » est cochée à la réouverture des Réglages', reopened.grist && !reopened.factory, reopened);
// Ctrl + Z : le geste se défait (le registre d'annulation, js/settings-history.js).
await sa.locator('label:has(input[name="settings-palette"][value="factory"])').click();
const backFactory = await radioState();
const nativeBack = await nativeAccent();
check('« Grist Factory » retire l\'attribut, garde pp_palette = factory et rend aux cases natives leur couleur d\'origine (accent-color: auto)', backFactory.factory && backFactory.attr === null && backFactory.stored === 'factory' && nativeBack === 'auto', { backFactory, nativeBack });
// Ctrl + Z n'agit pas sous la fenêtre ouverte : on la ferme, on rend le clavier à l'éditeur (comme verify-undo-settings-mouse.mjs).
const keyInEditor = async (combo) => {
  await sa.evaluate(() => { document.getElementById('settings-close').click(); EditorCore.getEditor().commands.focus('end'); });
  await page.waitForTimeout(250);
  await page.keyboard.press(combo);
  await page.waitForTimeout(900);
  await sa.evaluate(() => { document.getElementById('v2-btn-settings').click(); document.querySelector('[data-settings-tab="theme"]').click(); });
};
await keyInEditor('Control+z');
const afterUndo = await radioState();
check('Ctrl + Z défait le choix (retour à « Grist » : l\'attribut et la clé)', afterUndo.attr === 'grist' && afterUndo.stored === 'grist', afterUndo);
await keyInEditor('Control+y');
const afterRedo = await radioState();
check('et le rétablit (« Grist Factory »)', afterRedo.attr === null && afterRedo.stored === 'factory', afterRedo);
// Sous une ambiance de GFS les cases sont grisées avec la raison, et libres à nouveau quand l'ambiance part.
await sa.evaluate(() => { document.getElementById('settings-close').click(); document.documentElement.setAttribute('data-gfs-ambiance', 'pop'); document.getElementById('v2-btn-settings').click(); document.querySelector('[data-settings-tab="theme"]').click(); });
const locked = await radioState();
const describedBy = await sa.evaluate(() => [...document.querySelectorAll('input[name="settings-palette"]')].map(r => r.getAttribute('aria-describedby')));
check('sous une ambiance de GFS, les deux cases « Couleurs » sont grisées et la note de GFS les explique', locked.disabled.every(d => d === true) && locked.noteHidden === false && describedBy.every(d => d === 'settings-palette-gfs-note'), { locked, describedBy });
await sa.evaluate(() => { document.getElementById('settings-close').click(); document.documentElement.removeAttribute('data-gfs-ambiance'); document.getElementById('v2-btn-settings').click(); document.querySelector('[data-settings-tab="theme"]').click(); });
const unlocked = await radioState();
check('l\'ambiance partie, les cases sont libres de nouveau et la note est cachée', unlocked.disabled.every(d => d === false) && unlocked.noteHidden === true, unlocked);
await sa.evaluate(() => document.getElementById('settings-close').click());

await t.finish();
