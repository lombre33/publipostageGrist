#!/usr/bin/env node
// Le thème de Grist dans l'app (demande du 01/12 : « adopter les variables CSS du thème Grist »). Grist envoie à chaque widget son thème : grist-plugin-api.js (déjà chargé par index.html) pose sur <html> une feuille de
// variables `--grist-theme-*`, `data-grist-appearance="light|dark"` et `data-grist-theme` (GristLight, GristDark, HighContrastLight). Le mode de l'app (clair ou sombre) et ses jetons NEUTRES (plan de travail, surfaces,
// bordures, texte) les suivent ; l'accent, le rouge, l'ambre, le vert d'état et les couleurs de sorte de modèle restent ceux de l'app. 700x400, le vrai widget (index.html servi tel quel, faux Grist de dev-tests/grist-stub.js) ;
// ce faux Grist ne pose pas le thème : l'essai le pose À LA MAIN comme le fait grist-plugin-api.js, avec les valeurs BRUTES d'un vrai Grist (dev-tests/fixtures/grist-themes.json, relevées dans grist-static 0.1.6).
//  1) LA MATRICE DES PRIORITÉS, en direct (sans recharger) : choix de la personne (rien, clair, sombre) x thème de Grist (rien, GristLight, GristDark, HighContrastLight) x système (clair, sombre). Le mode est le choix de la
//     personne, puis celui de Grist, puis celui du système ; les jetons neutres lisent Grist quand le mode affiché est celui de Grist, sinon ce sont ceux de l'app dans ce mode. C'est le cas qui échouait avant : Grist sombre sur un
//     système clair laissait l'app en îlot clair.
//  2) 4,5:1 : le texte, le texte discret, l'encre de l'accent, le rouge, l'ambre, le vert et le violet de l'e-mail tiennent 4,5:1 sur le plan de travail, la surface et le fond creusé dans les trois thèmes de Grist (3:1 pour les
//     couleurs de sorte de modèle, des icônes) ; le blanc sur le bouton plein aussi.
//  3) CE QUI NE BOUGE PAS : le papier (la feuille de la page et son texte) est le même dans tous les thèmes de Grist ; `.pp-print-host` (l'impression) garde les couleurs claires de la charte même dans un Grist sombre ;
//     l'accent, le rouge et l'ambre sont ceux de l'app ; une variable qui manque (l'attribut sans la feuille) laisse les valeurs de l'app.
//  4) HÉBERGÉE PAR GFS (`?gfs=`, `data-gfs-hosted`) : le thème de Grist n'est PAS lu (le kit de GFS repeint l'ambiance d'après `data-theme` et le système seulement) ; le mode est celui de Réglages, à défaut du système,
//     et `GfsAmbiance.isDark()` dit la même chose que les feuilles.
//  5) RÉGLAGES : « Système » devient « Automatique » (« Automatic »), le texte du thème dit que Grist passe avant le système ; `Settings.setTheme('system')` retire `data-theme` et rend la main à Grist.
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

// Les valeurs de l'app dans chaque mode (css/style.css) pour les jetons que le thème de Grist remplace.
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
const KEPT = ['--accent', '--accent-solid', '--accent-ink', '--danger-ink', '--warn-ink', '--good', '--t-doc', '--t-grid', '--t-slides', '--t-email', '--on-accent'];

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
const same = (got, expected, tol = 2) => TOKENS.every(k => close(got[k], expected[k], tol));
const show = values => Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v && v.map(Math.round).join(',')]));

const standalone = await t.openPage({ hosted: false, seed: SEED, lang: 'fr' });
const hosted = await t.openPage({ hosted: true, seed: SEED, lang: 'fr' });
const sa = standalone.app, hs = hosted.app;
const marker = app => app.evaluate(() => document.documentElement.hasAttribute('data-gfs-hosted'));
check('l\'app seule ne porte pas data-gfs-hosted', (await marker(sa)) === false);
check('hébergée par GFS (?gfs=), elle porte data-gfs-hosted', (await marker(hs)) === true);

// --- 1) la matrice des priorités, en direct
const CHOICES = [null, 'light', 'dark'];
const GRISTS = [null, ...NAMES];
const SYSTEMS = ['light', 'dark'];
async function matrix(app, page, { honorsGrist, label }) {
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
        const follows = !!g && honorsGrist && GRIST[g].appearance === mode;
        const expected = follows ? fromGrist(g) : ours(mode);
        const got = toRgb(await read(app, TOKENS));
        count++;
        if (!same(got, expected)) bad.push({ os, grist: g, choice, mode, follows, got: show(got), expected: show(expected) });
      }
    }
  }
  check(`${label} : ${count} combinaisons (choix x thème de Grist x système), le mode et les jetons neutres sont ceux qu'on attend`, bad.length === 0, bad.slice(0, 2));
  await setGrist(app, null); await setChoice(app, null); await page.emulateMedia({ colorScheme: 'light' });
}
await matrix(sa, standalone.page, { honorsGrist: true, label: 'l\'app seule' });
// Le cas qui échouait avant, dit en clair : Grist sombre, système clair, aucun choix.
await setGrist(sa, { name: 'GristDark', appearance: 'dark', vars: GRIST.GristDark.vars });
const island = toRgb(await read(sa, TOKENS));
check('Grist sombre sur un système clair : la surface est celle de Grist (sombre), plus un îlot clair', luminance(island['--surface']) < 0.1 && close(island['--surface'], hex(grist('GristDark', 'bg-default'))), show(island));
await setGrist(sa, null);
await setGrist(sa, { name: 'GristLight', appearance: 'light', vars: GRIST.GristLight.vars });
await standalone.page.emulateMedia({ colorScheme: 'dark' });
const island2 = toRgb(await read(sa, TOKENS));
check('Grist clair sur un système sombre : la surface est celle de Grist (claire), plus un îlot sombre', luminance(island2['--surface']) > 0.8, show(island2));
await setGrist(sa, null); await standalone.page.emulateMedia({ colorScheme: 'light' });
// Une feuille de Grist qui change en direct (l'utilisateur change de thème dans Grist) repeint sans recharger.
await setGrist(sa, { name: 'GristLight', appearance: 'light', vars: GRIST.GristLight.vars });
const live1 = toRgb(await read(sa, ['--surface', '--bg']));
await setGrist(sa, { name: 'GristDark', appearance: 'dark', vars: GRIST.GristDark.vars });
const live2 = toRgb(await read(sa, ['--surface', '--bg']));
check('un changement de thème dans Grist repeint l\'app sans la recharger', close(live1['--bg'], hex(grist('GristLight', 'page-bg'))) && close(live2['--bg'], hex(grist('GristDark', 'page-bg'))), { live1: show(live1), live2: show(live2) });
await setGrist(sa, null);

// --- 2) 4,5:1 dans les trois thèmes de Grist
const INK = ['--text', '--text-muted', '--accent-ink', '--danger-ink', '--warn-ink', '--good', '--t-email'];
const ICON = ['--t-doc', '--t-grid', '--t-slides'];
const GROUNDS = ['--bg', '--surface', '--surface-sunken'];
const failing = [];
let measured = 0;
for (const name of NAMES) {
  await setGrist(sa, { name, appearance: GRIST[name].appearance, vars: GRIST[name].vars });
  const c = toRgb(await read(sa, [...TOKENS, ...KEPT]));
  for (const ground of GROUNDS) {
    for (const ink of INK) { measured++; const r = contrast(c[ink], c[ground]); if (r < 4.5) failing.push({ name, ink, ground, ratio: +r.toFixed(2) }); }
    for (const icon of ICON) { measured++; const r = contrast(c[icon], c[ground]); if (r < 3) failing.push({ name, icon, ground, ratio: +r.toFixed(2) }); }
  }
  measured++; const solid = contrast(c['--on-accent'], c['--accent-solid']); if (solid < 4.5) failing.push({ name, pair: 'on-accent / accent-solid', ratio: +solid.toFixed(2) });
}
await setGrist(sa, null);
check(`4,5:1 (3:1 pour les icônes de sorte) tenus sur le plan de travail, la surface et le fond creusé dans les trois thèmes de Grist (${measured} mesures)`, failing.length === 0, failing.slice(0, 4));

// --- 3) ce qui ne bouge pas : la référence est l'app SANS thème de Grist, dans le même mode (clair, puis sombre sur un système sombre)
const paperOf = app => app.evaluate(() => {
  const pick = (sel, props) => { const el = document.querySelector(sel); if (!el) return null; const cs = getComputedStyle(el); return props.map(p => cs[p]).join('|'); };
  return { feuille: pick('.v2-page-sheet', ['backgroundColor']), texte: pick('.tiptap p', ['color']) };
});
const reference = {};
for (const mode of SYSTEMS) {
  await standalone.page.emulateMedia({ colorScheme: mode });
  reference[mode] = { kept: toRgb(await read(sa, KEPT)), paper: await paperOf(sa), print: toRgb(await read(sa, TOKENS, true)) };
}
check('la feuille du papier existe et son texte aussi', !!reference.light.paper.feuille && !!reference.light.paper.texte, reference.light.paper);
const keptMoved = [], paperMoved = [], printMoved = [];
for (const name of NAMES) {
  const mode = GRIST[name].appearance;
  await standalone.page.emulateMedia({ colorScheme: mode });
  await setGrist(sa, { name, appearance: mode, vars: GRIST[name].vars });
  const kept = toRgb(await read(sa, KEPT));
  if (!KEPT.every(k => close(kept[k], reference[mode].kept[k], 0))) keptMoved.push({ name, kept: show(kept), reference: show(reference[mode].kept) });
  const paper = await paperOf(sa);
  if (JSON.stringify(paper) !== JSON.stringify(reference[mode].paper)) paperMoved.push({ name, paper, reference: reference[mode].paper });
  const print = toRgb(await read(sa, TOKENS, true));
  if (!same(print, reference[mode].print, 0)) printMoved.push({ name, print: show(print) });
}
// Et un Grist sombre posé sur un système clair (le cas du changement) ne change ni le papier ni l'impression.
await standalone.page.emulateMedia({ colorScheme: 'light' });
await setGrist(sa, { name: 'GristDark', appearance: 'dark', vars: GRIST.GristDark.vars });
const paperInDark = await paperOf(sa);
const printInDark = toRgb(await read(sa, TOKENS, true));
check('l\'accent, le rouge, l\'ambre, le vert d\'état et les couleurs de sorte sont ceux de l\'app dans les trois thèmes de Grist', keptMoved.length === 0, keptMoved.slice(0, 2));
check('le papier (feuille et texte) est le même dans les trois thèmes de Grist, et dans un Grist sombre sur un système clair', paperMoved.length === 0 && JSON.stringify(paperInDark) === JSON.stringify(reference.light.paper), { paperMoved: paperMoved.slice(0, 2), paperInDark });
check('l\'impression (.pp-print-host) garde les couleurs claires de la charte dans un Grist sombre', printMoved.length === 0 && same(printInDark, reference.light.print, 0) && close(reference.light.print['--surface'], hex('#ffffff'), 0) && close(reference.light.print['--bg'], hex('#f4f6fa'), 0), { printMoved: printMoved.slice(0, 1), printInDark: show(printInDark) });
// Une variable qui manque : l'attribut sans la feuille laisse les valeurs de l'app, exactement ; une feuille où il ne reste que le texte de Grist ne casse ni le texte discret ni le fond creusé (un mélange sans l'une de ses variables retombe sur l'app).
await standalone.page.emulateMedia({ colorScheme: 'light' });
await setGrist(sa, { name: 'GristDark', appearance: 'dark', vars: null });
const noVars = toRgb(await read(sa, TOKENS));
check('l\'attribut de Grist sans sa feuille de variables : les valeurs de l\'app (mode sombre) restent, exactement', same(noVars, ours('dark'), 0), show(noVars));
await setGrist(sa, { name: 'GristDark', appearance: 'dark', vars: { body: GRIST.GristDark.vars.body } });
const partial = toRgb(await read(sa, TOKENS));
check('une feuille où il ne reste que le texte de Grist : le texte le suit, le texte discret, le fond creusé et le reste gardent la valeur de l\'app', close(partial['--text'], hex(grist('GristDark', 'body'))) && close(partial['--text-muted'], hex(OURS.dark['--text-muted']), 0) && close(partial['--surface-sunken'], hex(OURS.dark['--surface-sunken']), 0) && close(partial['--surface'], hex(OURS.dark['--surface']), 0), show(partial));
await setGrist(sa, null);

// --- 4) hébergée par GFS : Grist n'est pas lu
await matrix(hs, hosted.page, { honorsGrist: false, label: 'hébergée par GFS (Grist non lu)' });
await setGrist(hs, { name: 'GristDark', appearance: 'dark', vars: GRIST.GristDark.vars });
const hostedDark = toRgb(await read(hs, TOKENS));
check('hébergée par GFS, dans un Grist sombre sur un système clair : l\'app garde son mode clair et ses valeurs', same(hostedDark, ours('light')), show(hostedDark));
const isDarkHosted = await hs.evaluate(() => GfsAmbiance.isDark());
check('GfsAmbiance.isDark() dit le mode des feuilles (clair ici, Grist n\'est pas lu)', isDarkHosted === false, isDarkHosted);
await standalone.page.emulateMedia({ colorScheme: 'dark' });
await hosted.page.emulateMedia({ colorScheme: 'dark' });
await setGrist(hs, { name: 'GristLight', appearance: 'light', vars: GRIST.GristLight.vars });
const hostedDarkSystem = toRgb(await read(hs, TOKENS));
check('hébergée par GFS, Grist clair sur un système sombre : l\'app suit le système (sombre), comme avant', same(hostedDarkSystem, ours('dark')) && (await hs.evaluate(() => GfsAmbiance.isDark())) === true, show(hostedDarkSystem));
await setGrist(hs, null);
await standalone.page.emulateMedia({ colorScheme: 'light' });
await hosted.page.emulateMedia({ colorScheme: 'light' });

// --- 5) Réglages
const labels = await sa.evaluate(() => ({
  fr: (document.querySelector('input[name="settings-theme"][value="system"]').parentElement.textContent || '').trim(),
  intro: (document.querySelector('[data-settings-panel="theme"] .settings-panel-intro').textContent || '').trim(),
  lang: document.documentElement.lang,
}));
check('Réglages > Thème : « Système » devient « Automatique », et le texte dit que Grist passe avant le système', labels.fr === 'Automatique' && /Grist/.test(labels.intro) && /système/.test(labels.intro), labels);
const sources = readFileSync(join(ROOT, 'js', 'i18n-texts-settings.js'), 'utf8');
check('le même texte existe en anglais : « Automatic » et la phrase sur Grist', /'settings\.theme\.system': \{ fr: 'Automatique', en: 'Automatic' \}/.test(sources) && /“Automatic” follows the Grist theme/.test(sources));
await setGrist(sa, { name: 'GristDark', appearance: 'dark', vars: GRIST.GristDark.vars });
const viaSettings = await sa.evaluate(() => {
  Settings.setTheme('light');
  const light = document.documentElement.getAttribute('data-theme');
  const lightSurface = getComputedStyle(document.documentElement).getPropertyValue('--surface').trim();
  Settings.setTheme('system');
  const system = document.documentElement.getAttribute('data-theme');
  return { light, lightSurface, system };
});
const backToGrist = toRgb(await read(sa, TOKENS));
check('Settings.setTheme(\'light\') pose le choix, qui passe devant Grist sombre ; \'system\' retire data-theme et rend la main à Grist',
  viaSettings.light === 'light' && viaSettings.lightSurface.toLowerCase() === '#ffffff' && viaSettings.system === null && close(backToGrist['--surface'], hex(grist('GristDark', 'bg-default'))), { viaSettings, back: show(backToGrist) });
await setGrist(sa, null);

await t.finish();
