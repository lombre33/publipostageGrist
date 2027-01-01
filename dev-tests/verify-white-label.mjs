#!/usr/bin/env node
// L'essai de la marque blanche (consigne 122 de GFS ; décisions du porteur du 04/12 : « tout disparaît, sauf la licence, rien n'est mis à la place » et « le nom de la suite à un seul endroit : en marque blanche, les apps par leur
// nom, « Explorateur+ » »). `marque=0` dans l'adresse de la page : js/white-label.js, le kit (kit/js/marque.js, kit/js/noms.js), css/style.css.
//
//   node dev-tests/verify-white-label.mjs [--port N]
//
// Cinq parties, de la plus bon marché à la plus chère (aucune n'écrit dans le dépôt) :
//  1. LES NOMS EN DUR. Aucun fichier de l'app n'écrit « GFS », « Grist Factory » ni « grist-factory » dans une chaîne ou un balisage : le nom vient du kit (`{nom.gfs}`, `{nom.suite}`, `{nom.marque}`). Les restes qui ne
//     se lisent pas à l'écran (une adresse de dépôt, un message de console, un repère de trace, la détection des fichiers que l'export a signés) sont listés ci-dessous avec leur raison ; une ligne neuve qui dit un nom
//     échoue, une entrée de la liste qui ne retient plus rien échoue aussi (la liste ne grossit pas en silence). Ce qui porte `data-sans-marque` peut nommer la marque : la marque blanche le retire (partie 3).
//  2. LES TEXTES. Chaque phrase de js/i18n-texts-*.js, dans les deux langues, avec et sans marque blanche : aucun `{nom.…}` ne reste, la marque blanche ne dit ni « GFS », ni « Grist Factory », ni « grist-factory »
//     (les apps y disent « Explorateur+ » / « Explorer+ »), sans elle aucun nom de la marque blanche ne paraît ; une phrase `white` n'existe que si elle diffère de la phrase d'origine.
//  3. LA PAGE. Le vrai widget à 700x400, clair et sombre, français et anglais, seul puis dans un cadre isolé qui joue GFS : avec `marque=0`, plus de logo, d'icône d'onglet, de suffixe de titre, de ligne Auteur, Site ni Bio
//     (la licence, le titre de section et la version restent), le premier choix des couleurs s'appelle « Par défaut » / « Default », aucun texte ni attribut lisible (titre, aria-label, placeholder, alt, info-bulle),
//     même dans un panneau caché, ne dit un nom ; sans le paramètre, tout est comme avant (logo, icône, suffixe, lignes des Crédits, « Grist Factory ») et aucun `{nom.` n'est resté.
//  4. LE KIT LENT OU ABSENT. Le kit arrive après les scripts (ou jamais) : l'app démarre quand même, la marque est cachée par la feuille de style dès le premier affichage, les textes qui attendaient les noms les
//     prennent à leur arrivée (« GFS » sans paramètre), jamais d'erreur de page.
//  5. LES FICHIERS. Excel, ODS, ODT, ODP et PowerPoint exportés : la signature est « Grist Factory » comme avant, et vide en marque blanche (rien n'est mis à la place) ; l'importateur de PowerPoint relit un fichier
//     sans signature comme un fichier de l'éditeur.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, start } from './gfs-page.mjs';
import { createContext, loadScript, evalIn } from './unit-harness.mjs';

const args = process.argv.slice(2);
const portOption = args.indexOf('--port');
const PORT = portOption === -1 ? Number(process.env.WHITE_LABEL_PORT || 9122) : Number(args[portOption + 1]);

// Le navigateur et le compte des vérifications sont ceux de dev-tests/gfs-page.mjs : la ligne finale « N/N passés » est celle que lit dev-tests/run-headless.mjs, et chaque vérification de cet essai y compte.
const t = await start({ name: 'verify-white-label', port: PORT });
const check = t.check;
const section = (title) => console.log('\n== ' + title);

// Le kit : les noms, tels que le moteur de traduction les met (kit/js/noms.js).
let kit = null;
try { kit = await import(pathToFileURL(join(ROOT, 'kit', 'js', 'noms.js')).href); } catch (e) { kit = null; }
if (!kit) {
  t.check('le kit est là (git submodule update --init kit) : cet essai lit les noms dans kit/js/noms.js', false);
  await t.finish();
}

// Ce que la marque blanche ne dit jamais, et ce que la marque seule dit.
const BRAND = /Grist Factory|grist-factory|\bGFS\b/;
const WHITE_NAMES = /Explorateur\+|Explorer\+/;

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
// 1. Les noms écrits en dur
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
section('1. Les noms de la marque et de la suite ne s\'écrivent jamais en dur');

const HARD = /GFS(?!_)|Grist Factory|grist-factory/;

function listFiles(dir, extensions) {
  const out = [];
  for (const entry of readdirSync(join(ROOT, dir))) {
    const rel = join(dir, entry);
    const info = statSync(join(ROOT, rel));
    if (info.isDirectory()) out.push(...listFiles(rel, extensions));
    else if (extensions.some(ext => entry.endsWith(ext))) out.push(rel);
  }
  return out;
}

// Les lignes d'un fichier, sans leurs commentaires (`//`, `/* */`, `<!-- -->`) : une approximation d'essai (les guillemets se comptent ligne par ligne), assez fidèle pour compter des chaînes.
function codeLines(source, html) {
  const text = html ? source.replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, '')) : source;
  const out = [];
  let block = false;
  text.split('\n').forEach((line, index) => {
    let result = '';
    let quote = null;
    for (let k = 0; k < line.length; k++) {
      const c = line[k];
      const next = line[k + 1];
      if (block) { if (c === '*' && next === '/') { block = false; k++; } continue; }
      if (quote) {
        result += c;
        if (c === '\\') { result += next || ''; k++; } else if (c === quote) quote = null;
        continue;
      }
      if (c === '"' || c === '\'' || c === '`') { quote = c; result += c; continue; }
      if (c === '/' && next === '/') break;
      if (c === '/' && next === '*') { block = true; k++; continue; }
      result += c;
    }
    out.push({ n: index + 1, text: result });
  });
  return out;
}

// Les restes permis : { file, has (un bout de la ligne), why }. Chacun doit retenir au moins une ligne.
const ALLOWED = [
  { file: 'js/docx-import.js', has: 'const OWN_CREATORS = /^(Un-named|Grist Factory)$/;', why: 'reconnaît un fichier que l\'export de l\'éditeur a écrit : « Un-named » est l\'auteur que la bibliothèque `docx` met quand on ne lui en donne pas, « Grist Factory » le nom du produit, s\'il a signé un fichier. Une détection : rien ne s\'écrit ni ne s\'affiche' },
  { file: 'js/early-open.js', has: "'GFS désigne un fichier de type '", why: 'la raison d\'une trace (js/early-open.js:seedFrom), lue par une personne qui lit la trace, jamais à l\'écran' },
  { file: 'js/first-contact.js', has: "const REPO = 'https://github.com/grist-factory/", why: 'l\'adresse du dépôt public (une adresse, pas un nom écrit)' },
  { file: 'js/first-contact.js', has: "const PUBLIC_ADDRESS = 'https://grist-factory.github.io/", why: 'l\'adresse de la page publique' },
  { file: 'js/gfs-link.js', has: "console.warn('[GfsLink] ouverture demandée par GFS en échec'", why: 'un avertissement de console, jamais à l\'écran' },
  { file: 'js/gfs-link.js', has: "console.warn('[GfsLink] fermeture demandée par GFS en échec'", why: 'un avertissement de console' },
  { file: 'js/gfs-open.js', has: "console.warn('[GfsOpen] ouverture demandée par GFS en échec après sa réponse'", why: 'un avertissement de console' },
  { file: 'js/gfs-violations.js', has: "console.warn('[GfsViolations] le relais des appels bloqués ne démarre pas : GFS ne sera pas averti'", why: 'un avertissement de console' },
  { file: 'js/main.js', has: "console.warn('[main] dossier de GFS non écrit pour le document'", why: 'un avertissement de console' },
  { file: 'js/main.js', has: "PerfTrace.mark('démarrage : GFS prête')", why: 'un repère du rapport de fluidité (js/perf-trace.js), lu par qui lit la trace' },
  { file: 'js/perf-trace.js', has: "politique du site ou de GFS", why: 'le tableau des raisons du rapport de fluidité, pas un écran de l\'app' },
  { file: 'js/pptx-import.js', has: '/^\\s*Grist Factory\\s*$/i.test(writtenBy)', why: 'reconnaît le fichier que l\'export de l\'éditeur a écrit (« Application » : Grist Factory, ou vide en marque blanche) : une détection, pas un texte lu' },
  { file: 'js/row-attachment.js', has: "console.error('[RowAttachment] GFS refuse de joindre'", why: 'un message de console' },
  { file: 'js/settings.js', has: "console.warn('[Settings] langue de GFS non suivie'", why: 'un avertissement de console' },
  { file: 'js/whats-new.js', has: "const CHANGELOG = 'https://github.com/grist-factory/", why: 'l\'adresse du journal des changements' },
  { file: 'js/white-label.js', has: "'Grist Factory';", why: 'le repli de la signature quand le kit ne s\'est pas chargé (un fichier sans signature serait pire que le même qu\'avant)' },
  { file: 'index.html', has: '<title>Publipostage+ · Grist Factory</title>', why: 'le titre : le kit retire le suffixe en marque blanche' },
  { file: 'index.html', has: 'id="settings-credits-license-link"', why: 'la ligne de licence : elle ne porte jamais la marque ; l\'adresse du dépôt reste' },
];
const PIECES_BASE64 = /[A-Za-z0-9+/=]{200,}/g;

const files = [
  ...listFiles('js', ['.js']).filter(f => !/^js\/i18n-texts-/.test(f) || true),
  ...listFiles('extensions', ['.js', '.html']),
  'index.html', 'nouveautes.html',
].filter((f, i, all) => all.indexOf(f) === i && existsSync(join(ROOT, f)));

const found = [];
for (const file of files) {
  const source = readFileSync(join(ROOT, file), 'utf8');
  for (const { n, text } of codeLines(source, file.endsWith('.html'))) {
    const line = text.replace(PIECES_BASE64, '');
    if (!HARD.test(line)) continue;
    found.push({ file, n, text: text.trim().slice(0, 200) });
  }
}
const used = new Set();
const unexplained = [];
for (const hit of found) {
  if (/data-sans-marque/.test(hit.text)) continue;
  const rule = ALLOWED.findIndex(entry => entry.file === hit.file && hit.text.includes(entry.has));
  if (rule === -1) unexplained.push(hit.file + ':' + hit.n + ' ' + hit.text);
  else used.add(rule);
}
check('aucun fichier de l\'app n\'écrit un nom en dur hors de la liste des restes (' + files.length + ' fichiers lus)', unexplained.length === 0, unexplained.slice(0, 12));
const stale = ALLOWED.filter((entry, i) => !used.has(i)).map(entry => entry.file + ' : ' + entry.has);
check('chaque reste permis retient encore une ligne (la liste ne grossit pas en silence)', stale.length === 0, stale);
// Les signatures des fichiers exportés passent par WhiteLabel.signature() et nulle part ailleurs.
for (const file of ['js/xlsx-export.js', 'js/xlsx-pivot.js', 'js/ods-export.js', 'js/odp-export.js', 'js/odt-export.js', 'js/pptx-export.js']) {
  const source = readFileSync(join(ROOT, file), 'utf8');
  check(file + ' signe par WhiteLabel.signature()', /WhiteLabel\.signature\(\)/.test(source));
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
// 2. Les textes de l'interface
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
section('2. Les textes : deux langues, avec et sans marque blanche');

const tableFiles = listFiles('js', ['.js']).filter(f => /^js[\\/]i18n-texts-.*\.js$/.test(f));
const context = createContext({});
const tables = {};
for (const file of tableFiles) {
  loadScript(context, file);
  const name = /const (I18nTexts\w+) =/.exec(readFileSync(join(ROOT, file), 'utf8'));
  if (name) tables[name[1]] = evalIn(context, name[1]);
}
let entries = 0;
const leftovers = [];
const whiteBrand = [];
const normalWhiteNames = [];
const tokens = new Set();
const uselessWhite = [];
const TOKEN = /\{nom\.([a-z]+)\}/g;
for (const [table, texts] of Object.entries(tables)) {
  for (const [key, entry] of Object.entries(texts)) {
    entries++;
    for (const lang of ['fr', 'en']) {
      const original = entry[lang];
      if (typeof original !== 'string') continue;
      for (const m of original.matchAll(TOKEN)) tokens.add(m[1]);
      const normal = kit.fillNames(original, kit.namesFor({ whiteLabel: false, lang }), lang);
      const white = kit.fillNames(entry.white && entry.white[lang] ? entry.white[lang] : original, kit.namesFor({ whiteLabel: true, lang }), lang);
      if (/\{nom\./.test(normal) || /\{nom\./.test(white)) leftovers.push(table + ' ' + key + ' ' + lang);
      if (BRAND.test(white)) whiteBrand.push(table + ' ' + key + ' ' + lang + ' : ' + white.slice(0, 90));
      if (WHITE_NAMES.test(normal)) normalWhiteNames.push(table + ' ' + key + ' ' + lang);
      if (entry.white && entry.white[lang] && entry.white[lang] === original) uselessWhite.push(table + ' ' + key + ' ' + lang);
    }
  }
}
check('les ' + entries + ' textes de ' + tableFiles.length + ' fichiers se lisent (aucun `{nom.…}` ne reste, avec ou sans marque blanche)', entries > 800 && leftovers.length === 0, leftovers.slice(0, 8));
check('la marque blanche ne dit ni « GFS », ni « Grist Factory », ni « grist-factory » dans aucune phrase', whiteBrand.length === 0, whiteBrand.slice(0, 8));
check('sans marque blanche, aucune phrase ne dit « Explorateur+ » ni « Explorer+ »', normalWhiteNames.length === 0, normalWhiteNames.slice(0, 8));
check('les noms écrits sont ceux du kit : ' + Array.from(tokens).sort().join(', '), Array.from(tokens).every(token => Object.prototype.hasOwnProperty.call(kit.NOMS, token)), Array.from(tokens));
check('une phrase `white` diffère de sa phrase d\'origine', uselessWhite.length === 0, uselessWhite);
check('« de {nom.gfs} » devient « d’Explorateur+ » en marque blanche (français), « de GFS » sans elle, « of Explorer+ » en anglais',
  kit.fillNames('Le dossier de {nom.gfs}', kit.namesFor({ whiteLabel: true, lang: 'fr' }), 'fr') === 'Le dossier d’Explorateur+'
  && kit.fillNames('Le dossier de {nom.gfs}', kit.namesFor({ whiteLabel: false, lang: 'fr' }), 'fr') === 'Le dossier de GFS'
  && kit.fillNames('Folder of {nom.gfs}', kit.namesFor({ whiteLabel: true, lang: 'en' }), 'en') === 'Folder of Explorer+');

// `{nom.marque}` et `{nom.site}` valent « » en marque blanche : une phrase qui les porte n'a de sens que sur une ligne que la marque blanche retire (`data-sans-marque`), ou avec sa phrase `white`.
{
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  const removable = new Set();
  for (const tag of html.matchAll(/<[a-z][^>]*data-sans-marque[^>]*>/g)) {
    const key = /data-i18n(?:-tip|-aria|-placeholder)?="([^"]+)"/.exec(tag[0]);
    if (key) removable.add(key[1]);
  }
  const loose = [];
  for (const [table, texts] of Object.entries(tables)) {
    for (const [key, entry] of Object.entries(texts)) {
      const says = ['fr', 'en'].some(lang => /\{nom\.(marque|site)\}/.test(entry[lang] || ''));
      if (says && !entry.white && !removable.has(key)) loose.push(table + ' ' + key);
    }
  }
  check('une phrase qui dit `{nom.marque}` ou `{nom.site}` a sa phrase `white` ou ne se lit que sur une ligne `data-sans-marque` (' + removable.size + ' lignes retirées)', loose.length === 0, loose);
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
// 3 à 5. La vraie page
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
const CACHE = join(ROOT, 'dev-tests', '.offline-cache');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
// ExcelJS n'est pas dans le miroir de dev-tests/gfs-page.mjs : la partie 5 l'ajoute.
const withExcel = async (page) => {
  const file = join(CACHE, 'umd', 'exceljs.min.js');
  if (!existsSync(file)) return;
  await page.route(/^https:\/\/cdn\.jsdelivr\.net\/npm\/exceljs@[\d.]+\/dist\/exceljs\.min\.js$/, route => route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', headers: { 'Access-Control-Allow-Origin': '*' }, body: readFileSync(file, 'utf8') }));
};

// Ce que la page montre, relevé dans la page elle-même (le DOM entier, panneaux cachés compris).
const snapshot = () => {
  const BRAND_RE = /Grist Factory|grist-factory|\bGFS\b/;
  const WHITE_RE = /Explorateur\+|Explorer\+/;
  const ATTRIBUTES = ['title', 'aria-label', 'placeholder', 'alt', 'data-tip'];
  const brand = [];
  const white = [];
  const raw = [];
  const where = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/)[0] : '');
  const see = (place, text) => {
    const short = place + ' « ' + text.trim().slice(0, 70) + ' »';
    if (BRAND_RE.test(text)) brand.push(short);
    if (WHITE_RE.test(text)) white.push(short);
    if (/\{nom\./.test(text)) raw.push(short);
  };
  for (const el of document.querySelectorAll('body *, head title')) {
    if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE') continue;
    for (const node of el.childNodes) if (node.nodeType === 3 && node.nodeValue.trim()) see(where(el), node.nodeValue);
    for (const attribute of ATTRIBUTES) { const value = el.getAttribute(attribute); if (value) see(where(el) + '[' + attribute + ']', value); }
  }
  see('document.title', document.title);
  const radio = document.querySelector('input[name="settings-palette"][value="factory"]');
  const licence = document.getElementById('settings-credits-license-link');
  const version = document.getElementById('settings-credits-version');
  const logo = document.getElementById('v2-brand-logo');
  return {
    mark: document.documentElement.getAttribute('data-marque'),
    logo: !!logo,
    logoShown: logo ? getComputedStyle(logo).display !== 'none' : false,
    icons: document.querySelectorAll('link[rel~="icon"]').length,
    title: document.title,
    author: !!document.getElementById('settings-credits-author'),
    website: !!document.getElementById('settings-credits-website'),
    bio: !!document.getElementById('settings-credits-bio'),
    licence: !!licence,
    licenceText: licence ? licence.textContent.trim() : '',
    licenceHref: licence ? licence.getAttribute('href') : '',
    licenceRow: !!document.getElementById('settings-credits-license'),
    version: version ? version.textContent.trim() : null,
    palette: radio && radio.parentElement ? radio.parentElement.textContent.trim() : null,
    paletteValue: radio ? radio.value : null,
    pending: document.querySelectorAll('[data-nom-pending]').length,
    brand, white, raw,
  };
};

const NORMAL = {
  fr: { title: 'Publipostage+ · Grist Factory', palette: 'Grist Factory' },
  en: { title: 'Publipostage+ · Grist Factory', palette: 'Grist Factory' },
};
const WHITE_PALETTE = { fr: 'Par défaut', en: 'Default' };

async function openMode({ white, lang, colorScheme, framed = false, before = null, ready = true }) {
  // Dans GFS, la langue est celle de GFS, que l'adresse du cadre porte (`language=`, consigne 019 de GFS) : la langue du navigateur d'un cadre isolé n'est pas celle du contexte de l'essai.
  const opened = await t.openPage({
    hosted: framed, framed: framed || null, lang, colorScheme, before, ready,
    stub: framed ? { langue: lang } : null,
    search: white ? (framed ? '&marque=0' : '?marque=0') : '',
  });
  return opened;
}

section('3. La page : seule puis dans GFS, français et anglais, clair et sombre');
for (const lang of ['fr', 'en']) {
  for (const colorScheme of ['light', 'dark']) {
    const label = `${lang} ${colorScheme === 'dark' ? 'sombre' : 'clair'}`;
    // Marque blanche, l'app seule.
    {
      const { page, app } = await openMode({ white: true, lang, colorScheme });
      const s = await app.evaluate(snapshot);
      check(`[${label}] marque=0 : la page porte data-marque="blanche", ni logo, ni icône d'onglet, ni suffixe de titre`, s.mark === 'blanche' && !s.logo && s.icons === 0 && s.title === 'Publipostage+', { mark: s.mark, logo: s.logo, icons: s.icons, title: s.title });
      check(`[${label}] marque=0 : ni Auteur, ni Site, ni Bio dans les Crédits ; la licence (liée, jamais marquée), sa ligne et la version restent`,
        !s.author && !s.website && !s.bio && s.licence && s.licenceRow && /^GNU GPL v3\.0$/.test(s.licenceText) && /\/LICENSE$/.test(s.licenceHref) && !!s.version, s);
      check(`[${label}] marque=0 : le premier choix des couleurs s'appelle « ${WHITE_PALETTE[lang]} », sa valeur enregistrée reste « factory » (clé pp_palette inchangée)`, s.palette === WHITE_PALETTE[lang] && s.paletteValue === 'factory', { palette: s.palette, value: s.paletteValue });
      check(`[${label}] marque=0 : aucun texte, titre, aria-label, placeholder, alt ni info-bulle (panneaux cachés compris) ne dit « GFS », « Grist Factory » ni « grist-factory »`, s.brand.length === 0, s.brand.slice(0, 8));
      check(`[${label}] marque=0 : aucun \`{nom.…}\` n'est resté dans la page, aucune attente de noms`, s.raw.length === 0 && s.pending === 0, { raw: s.raw.slice(0, 6), pending: s.pending });
      await page.context().close();
    }
    // Sans le paramètre, comme avant.
    {
      const { page, app } = await openMode({ white: false, lang, colorScheme });
      const s = await app.evaluate(snapshot);
      check(`[${label}] sans marque=0 : logo, icône d'onglet, suffixe du titre, Auteur, Site, Bio et licence sont là`, !s.mark && s.logo && s.logoShown && s.icons === 1 && s.title === NORMAL[lang].title && s.author && s.website && s.bio && s.licence, { mark: s.mark, logo: s.logo, icons: s.icons, title: s.title });
      check(`[${label}] sans marque=0 : le premier choix des couleurs s'appelle « ${NORMAL[lang].palette} »`, s.palette === NORMAL[lang].palette && s.paletteValue === 'factory', s.palette);
      check(`[${label}] sans marque=0 : aucun \`{nom.…}\` ne reste, aucun « Explorateur+ » ni « Explorer+ » ne paraît`, s.raw.length === 0 && s.pending === 0 && s.white.length === 0, { raw: s.raw.slice(0, 6), white: s.white.slice(0, 6) });
      await page.context().close();
    }
  }
}
// Dans GFS : un cadre isolé qui joue GFS, `marque=0` à la fin de l'adresse du cadre.
for (const [lang, colorScheme] of [['fr', 'light'], ['en', 'dark']]) {
  const label = `dans GFS, ${lang} ${colorScheme === 'dark' ? 'sombre' : 'clair'}`;
  {
    const { page, app } = await openMode({ white: true, lang, colorScheme, framed: true });
    const s = await app.evaluate(snapshot);
    check(`[${label}] marque=0 : ni logo, ni icône, ni suffixe, ni Auteur, Site, Bio ; licence et version restent ; palette « ${WHITE_PALETTE[lang]} »`,
      s.mark === 'blanche' && !s.logo && s.icons === 0 && s.title === 'Publipostage+' && !s.author && !s.website && !s.bio && s.licence && !!s.version && s.palette === WHITE_PALETTE[lang], s);
    check(`[${label}] marque=0 : aucun nom (GFS, Grist Factory) dans la page, aucun \`{nom.…}\``, s.brand.length === 0 && s.raw.length === 0 && s.pending === 0, { brand: s.brand.slice(0, 8), raw: s.raw.slice(0, 4) });
    await page.context().close();
  }
  {
    const { page, app } = await openMode({ white: false, lang, colorScheme, framed: true });
    const s = await app.evaluate(snapshot);
    check(`[${label}] sans marque=0 : comme avant (logo, icône, suffixe, Crédits, « ${NORMAL[lang].palette} »)`, !s.mark && s.logo && s.icons === 1 && s.title === NORMAL[lang].title && s.author && s.website && s.bio && s.palette === NORMAL[lang].palette && s.raw.length === 0 && s.white.length === 0, s);
    await page.context().close();
  }
}

// Les deux autres pages que l'app ouvre : la fenêtre du diaporama (extensions/diapositives/present.html, l'app lui passe `marque=0`) et les nouveautés (nouveautes.html, que seule la bannière figée de la Beta ouvre).
{
  const opener = await t.browser.newContext({ viewport: { width: 700, height: 400 } });
  const read = async (path) => {
    const page = await opener.newPage();
    page.on('pageerror', e => console.log('[pageerror]', path, e.message));
    await page.goto(t.base + path, { waitUntil: 'load' });
    await sleep(600);
    const out = await page.evaluate(() => ({
      mark: document.documentElement.getAttribute('data-marque'),
      icons: document.querySelectorAll('link[rel~="icon"]').length,
      title: document.title,
      text: document.body.innerText,
      sans: document.querySelectorAll('[data-sans-marque]').length,
    }));
    await page.close();
    return out;
  };
  const slidesWhite = await read('/extensions/diapositives/present.html?marque=0');
  const slidesNormal = await read('/extensions/diapositives/present.html');
  check('present.html?marque=0 : plus d\'icône d\'onglet, aucun nom dans le titre ni dans le texte', slidesWhite.mark === 'blanche' && slidesWhite.icons === 0 && !BRAND.test(slidesWhite.title) && !BRAND.test(slidesWhite.text), slidesWhite);
  check('present.html sans le paramètre : l\'icône d\'onglet est là, rien ne change', !slidesNormal.mark && slidesNormal.icons === 1, slidesNormal);
  const newsWhite = await read('/nouveautes.html?marque=0');
  const newsNormal = await read('/nouveautes.html');
  check('nouveautes.html?marque=0 : plus d\'icône d\'onglet, aucun nom dans le titre ni dans le texte', newsWhite.mark === 'blanche' && newsWhite.icons === 0 && !BRAND.test(newsWhite.title) && !BRAND.test(newsWhite.text), newsWhite);
  check('nouveautes.html sans le paramètre : l\'icône d\'onglet est là, rien ne change', !newsNormal.mark && newsNormal.icons === 1, newsNormal);
  await opener.close();
}

// La fenêtre du diaporama est ouverte par l'app avec `marque=0` quand l'app l'a (extensions/diapositives/slide-window.js) et sans quand elle ne l'a pas.
{
  const source = readFileSync(join(ROOT, 'extensions', 'diapositives', 'slide-window.js'), 'utf8');
  check('l\'app passe `marque=0` à la fenêtre du diaporama quand elle l\'a elle-même (slide-window.js)', /WhiteLabel\.on\) url\.searchParams\.set\('marque', '0'\)/.test(source));
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
section('4. Le kit arrive après les scripts, ou jamais');
{
  // Le kit en retard : l'app démarre quand même ; ce qui attendait les noms les prend à l'arrivée.
  const delayed = async (page) => {
    await page.route(/\/kit\/js\/(noms|marque)\.js/, async (route) => { await sleep(1800); await route.continue(); });
  };
  const { page, app } = await openMode({ white: false, lang: 'fr', colorScheme: 'light', before: delayed });
  await app.waitForFunction(() => !document.querySelector('[data-nom-pending]'), null, { timeout: 15000 }).catch(() => {});
  const s = await app.evaluate(snapshot);
  check('kit lent (1,8 s) sans marque=0 : l\'app démarre, aucun `{nom.…}` ne reste à l\'arrivée des noms, aucune attente en suspens', s.raw.length === 0 && s.pending === 0 && s.palette === 'Grist Factory', { raw: s.raw.slice(0, 6), pending: s.pending, palette: s.palette });
  await page.context().close();
}
{
  const delayed = async (page) => {
    await page.route(/\/kit\/js\/(noms|marque)\.js/, async (route) => { await sleep(1800); await route.continue(); });
  };
  const { page, app } = await openMode({ white: true, lang: 'en', colorScheme: 'dark', before: delayed });
  await app.waitForFunction(() => !document.querySelector('[data-nom-pending]'), null, { timeout: 15000 }).catch(() => {});
  const s = await app.evaluate(snapshot);
  check('kit lent (1,8 s) avec marque=0 : plus de logo, ni de lignes Auteur, Site, Bio, ni de nom ; aucune erreur de page', s.mark === 'blanche' && !s.logo && !s.author && !s.website && !s.bio && s.title === 'Publipostage+' && s.brand.length === 0 && s.raw.length === 0, { s: { mark: s.mark, logo: s.logo, title: s.title, author: s.author }, brand: s.brand.slice(0, 6), raw: s.raw.slice(0, 4) });
  await page.context().close();
}
{
  // Le kit n'arrive jamais : l'app attend au plus 5 secondes, démarre, la marque est cachée par la feuille de style (le kit ne l'a pas retirée), l'icône d'onglet est partie avec le script de <head>.
  const lost = async (page) => { await page.route(/\/kit\/js\/(noms|marque)\.js/, route => route.abort()); };
  const began = Date.now();
  const { page, app } = await openMode({ white: true, lang: 'fr', colorScheme: 'light', before: lost });
  const took = Date.now() - began;
  const hidden = await app.evaluate(() => ['v2-brand-logo', 'settings-credits-author', 'settings-credits-website', 'settings-credits-bio'].map((id) => { const el = document.getElementById(id); return el ? getComputedStyle(el).display : 'absent'; }));
  const s = await app.evaluate(snapshot);
  check('kit perdu avec marque=0 : l\'app démarre (en moins de 20 s), le logo et les lignes Auteur, Site, Bio sont cachés par la feuille de style, l\'icône d\'onglet est retirée', took < 20000 && s.mark === 'blanche' && s.icons === 0 && hidden.every(d => d === 'none' || d === 'absent'), { took, hidden, icons: s.icons });
  await page.context().close();
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
section('5. Les fichiers exportés : leur signature');
// Les cinq exports de fichiers qui signent (Excel, ODS, ODT, ODP, PowerPoint) : avec `marque=0` rien n'est signé (le classeur garde un auteur d'une espace : ExcelJS écrit « Unknown » à la place d'un auteur vide), sans lui
// « Grist Factory » comme avant. Les mêmes appels que dev-tests/scenarios-xlsx.js, scenarios-ods-export.js, scenarios-odt-export.js, scenarios-odp-export.js et scenarios-pptx-import.js.
const readSignatures = async () => {
  await ExportEngines.ensure(['xlsx', 'odsExport', 'odtExport', 'odpExport', 'pptx']);
  await ExportCommon.ensureJsZipLoaded();
  const parts = async (blob, names) => {
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const out = {};
    for (const name of names) out[name] = zip.file(name) ? await zip.file(name).async('string') : null;
    return out;
  };
  const tag = (xml, name) => { const m = new RegExp('<' + name + '[^>]*>([^<]*)</' + name + '>').exec(xml || ''); return m ? m[1] : null; };
  const out = {};
  const margins = { top: 20, right: 20, bottom: 20, left: 20, orientation: 'portrait', format: 'A4' };
  try {
    const built = await OdsExport.build(OdsExport.newRecordingWorkbook(), {});
    const meta = (await parts(built.blob, ['meta.xml']))['meta.xml'];
    out.ods = { present: !!meta, generator: tag(meta, 'meta:generator') };
  } catch (e) { out.ods = { error: String(e && e.message || e) }; }
  try {
    const built = await OdtExport.build('<p>Texte</p>', { margins });
    const meta = (await parts(built.blob, ['meta.xml']))['meta.xml'];
    out.odt = { present: !!meta, generator: tag(meta, 'meta:generator') };
  } catch (e) { out.odt = { error: String(e && e.message || e) }; }
  const deck = FreeFrame.html({ x: 60, y: 60, w: 600, h: 120 }, '<p>Un texte</p>') + '<p></p>';
  try {
    const built = await OdpExport.fromHtml(deck, { marginsPt: PageLayout.getMarginsPt(), title: 'Essai' });
    const meta = (await parts(built.blob, ['meta.xml']))['meta.xml'];
    out.odp = { present: !!meta, generator: tag(meta, 'meta:generator') };
  } catch (e) { out.odp = { error: String(e && e.message || e) }; }
  try {
    const blob = await PptxExport.fromHtml(deck, { marginsPt: PageLayout.getMarginsPt(), title: 'Essai' });
    const files = await parts(blob, ['docProps/core.xml', 'docProps/app.xml', 'ppt/theme/theme1.xml']);
    out.pptx = {
      creator: tag(files['docProps/core.xml'], 'dc:creator'), modifiedBy: tag(files['docProps/core.xml'], 'cp:lastModifiedBy'),
      application: tag(files['docProps/app.xml'], 'Application'), theme: /<a:theme [^>]*name="([^"]*)"/.exec(files['ppt/theme/theme1.xml'] || '')?.[1] ?? null,
    };
    // L'importateur relit un fichier sans signature comme un fichier de l'éditeur : il ne plante pas.
    await ExportEngines.ensure(['pptxImport']);
    const back = await PptxImport.fromBuffer(await blob.arrayBuffer());
    out.pptx.imported = !!back;
  } catch (e) { out.pptx = { error: String(e && e.message || e) }; }
  try {
    const grid = '<table style="width: 120px;"><colgroup><col style="width: 120px;"></colgroup><tbody><tr data-row-height="30" style="height: 30px"><td colwidth="120"><p>Texte</p></td></tr></tbody></table>';
    const made = await XlsxExport.getXlsxBlobForRecord(grid, 'Essai', { id: 1 }, '');
    const core = (await parts(made.blob, ['docProps/core.xml']))['docProps/core.xml'];
    out.xlsx = { creator: tag(core, 'dc:creator') };
  } catch (e) { out.xlsx = { error: String(e && e.message || e) }; }
  return out;
};
for (const white of [true, false]) {
  const { page, app } = await openMode({ white, lang: 'fr', colorScheme: 'light', before: withExcel });
  const out = await app.evaluate(readSignatures);
  const mode = white ? 'marque=0' : 'sans marque=0';
  const expected = white ? '' : 'Grist Factory';
  const errors = Object.entries(out).filter(([, v]) => v && v.error).map(([k, v]) => k + ' : ' + v.error);
  check(`[${mode}] les cinq exports se font (${Object.keys(out).join(', ')})`, errors.length === 0 && Object.keys(out).length === 5, errors.concat(Object.keys(out)));
  check(`[${mode}] ODS, ODT et ODP : le générateur est ${white ? 'absent (rien n\'est mis à la place)' : '« Grist Factory »'}`, [out.ods, out.odt, out.odp].every(f => f && f.present && (f.generator || '') === expected), { ods: out.ods, odt: out.odt, odp: out.odp });
  check(`[${mode}] PowerPoint : auteur, dernier modificateur, application et nom du thème sont ${white ? 'vides' : '« Grist Factory »'}${white ? ' ; l\'importateur relit le fichier' : ''}`,
    !!out.pptx && (out.pptx.creator || '') === expected && (out.pptx.modifiedBy || '') === expected && (out.pptx.application || '') === expected && (out.pptx.theme || '') === expected && out.pptx.imported === true, out.pptx);
  check(`[${mode}] Excel : l'auteur du classeur est ${white ? 'une espace (ExcelJS écrit « Unknown » à la place d\'un auteur vide)' : '« Grist Factory »'}`, !!out.xlsx && out.xlsx.creator === (white ? ' ' : 'Grist Factory'), out.xlsx);
  await page.context().close();
}

await t.finish();
