#!/usr/bin/env node
// Politique de sécurité du contenu de index.html (contrôle de sécurité du 04/10, correction 6), dans un vrai Chromium SANS contournement de la politique : tous les autres scripts de
// dev-tests/ tournent avec `bypassCSP` (leurs aides injectent du code en ligne et chargent pdf.js), celui-ci est le seul qui la subit. C'est la vraie page index.html, la seule ligne
// remplacée est l'adresse de l'API Grist, servie par le faux Grist du dépôt (le vrai fichier est vérifié à part, en 3).
//   1) le widget démarre, s'édite, se lit et exporte (PDF, lot en un seul PDF, Word, Excel, QR code, graphique de la page, archive ZIP, impression par le navigateur : son conteneur dans la page) sans que le
//      navigateur refuse quoi que ce soit. Le graphique est une extension de Grist Factory Suite (extensions/graphique/) : la page s'ouvre « hébergée » (`?gfs=0`) avec un GFS simulé
//      (dev-tests/gfs-stub.js) qui donne l'extension et la source d'ECharts, ici en copie vendorisée : un fichier de l'origine de la page, que `'self'` laisse passer sans que la politique le nomme ; le dessin est celui du module
//      graphique du kit (import map `kit/graphique`, fichiers de l'origine de la page), qui reçoit ECharts de l'app ;
//   2) ce que du HTML piégé, posé tel quel dans la page (comme si le filtre avait laissé passer), n'arrive plus à faire : gestionnaire en ligne, script en ligne, script d'une autre
//      adresse ou d'une bibliothèque non figée, balise de base, cadre (hors les deux lecteurs vidéo que nomme frame-src), objet, formulaire, adresse javascript: ; et dans le conteneur de l'impression par le navigateur (arbre ombre de la page : plus de cadre à bac à sable, c'est la politique de la page qui le protège) ;
//   3) le VRAI fichier d'API de Grist (docs.getgrist.com/grist-plugin-api.js) s'évalue sous la politique : c'est un bundle de développement dont chaque module passe par eval(), le faux
//      Grist des autres tests n'en a pas besoin, et une politique sans 'unsafe-eval' laisserait le widget sans objet grist, donc mort, chez Antoine ; ce contrôle demande le réseau ; il fait aussi poser au vrai fichier sa feuille de thème (`<style id="grist-theme">`, un style en ligne que `style-src 'unsafe-inline'` laisse passer), avec un témoin qui la voit refusée sous « style-src 'self' » seul ;
//   4) le widget démarre dans un cadre à bac à sable comme celui d'un document Grist, avec et sans allow-same-origin ;
//   5) la politique est FERMÉE (24/11, « plus aucun appel externe », lot 3 des images d'autres sites) : `default-src 'none'`, puis chaque famille nommée, et ce que chacune ouvre est écrit ici EN ENTIER (styles, polices,
//      images, connexions ; médias, workers et manifestes se replient sur 'none') : un hôte, un schéma ou un joker de plus fait échouer le contrôle et se décide. Les deux dossiers de polices de jsDelivr que `connect-src` nomme
//      sont ceux que lisent extensions/polices/libres.js et marianne.js ; le parcours entier (écrire, lire, exporter AVEC des images) passe sous elle sans une violation ; ce qu'elle refuse l'est vraiment (une image en http:,
//      une police, une feuille de style, un média, un worker, une connexion vers un autre hôte...) ;
//   6) le widget n'a besoin d'aucune feuille de style ni d'aucune police d'un autre site (choix d'Antoine du 04/10 : « une police système similaire, pas de Google Fonts ou autre ») : le parcours
//      entier n'en demande aucune (et la politique les refuse maintenant aussi) ;
//   8) la seconde balise de politique (js/csp-narrow.js) : `https:` est ouvert pour le serveur de Grist, qu'on ne peut pas nommer ; dès que son adresse est connue (le jeton d'accès), une seconde politique le
//      referme à cette seule origine : une image ou une connexion vers un autre hôte est refusée, celles du serveur de Grist et des deux dossiers de polices passent, une seule fois par page, jamais pour une adresse mal formée ;
//   7) le mode CDN de GFS (consigne GFS 007) : GFS ne peut imposer aucune politique à un sous-cadre, la politique de la page garde donc l'adresse EXACTE d'ECharts 6.1.0 (celle du catalogue de GFS, consigne 131) et rien d'autre pour le
//      graphique. La source que GFS donne en CDN se charge avec son empreinte ; avec une fausse empreinte le navigateur la refuse (l'extension la lui transmet bien) ; un autre fichier de jsDelivr - une autre
//      version d'ECharts, un autre paquet - est refusé par la politique : jsDelivr n'y est pas ouvert en entier ;
//   9) l'éditeur ne vient plus d'aucun CDN (consigne 107 de GFS, 25/11) : sa copie figée (vendor/editeur/) est un fichier de l'origine de la page, `script-src` ne nomme plus aucun hôte pour lui, le parcours entier ne demande
//      rien à son ancien CDN, et un script ou un import de cet ancien CDN est refusé par la politique ;
//  10) la liste des adresses du kit de GFS (kit/js/adresses.js, consigne 138 de GFS, règle S3 du guide des apps) et la politique disent la même chose : chaque hôte que la politique nomme est sur une ligne de la
//      liste qui nomme « publipostage » dans `pour`, et chaque ligne qui le nomme est dans la politique (GFS en tire la fenêtre « Adresses à autoriser » du service informatique d'un client : une adresse de trop lui
//      ferait ouvrir une sortie inutile, une adresse qui manque la ferait refuser). Une adresse qui manque se dit à GFS dans « Demandes à GFS » (l'hôte, la directive, ce qu'il sert à faire) : GFS ajoute la ligne.
// Lancé par run-headless.mjs (script Node « cspLoad », cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-csp.mjs
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, resolve, normalize } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const CACHE = join(ROOT, 'dev-tests', '.offline-cache');
const PORT = Number(process.env.WHEEL_SCROLL_PORT || 8921);

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
};
// GitHub Pages répond avec Access-Control-Allow-Origin: * : un cadre à origine opaque (bac à sable sans allow-same-origin) peut donc charger les modules du widget.
const server = createServer(async (req, res) => {
  try {
    const urlPath = decodeURIComponent(req.url.split('?')[0]);
    const filePath = join(ROOT, normalize(urlPath).replace(/^(\.\.[/\\])+/, ''));
    if (!filePath.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    const info = await stat(filePath);
    const target = info.isDirectory() ? join(filePath, 'index.html') : filePath;
    const body = await readFile(target);
    res.writeHead(200, { 'Content-Type': MIME[extname(target)] || 'application/octet-stream', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
    res.end(body);
  } catch { res.writeHead(404).end('not found'); }
});
await new Promise((ok, ko) => server.listen(PORT, '127.0.0.1', ok).on('error', ko));
const BASE = `http://127.0.0.1:${PORT}`;

// Même miroir hors-ligne des CDN que dev-tests/run-headless.mjs.
const OFFLINE = existsSync(join(CACHE, 'umd'));
const UMD_ROUTES = OFFLINE ? [
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/pdfmake@[\d.]+\/build\/pdfmake\.min\.js$/, 'umd/pdfmake.min.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/pdfmake@[\d.]+\/build\/vfs_fonts\.js$/, 'umd/vfs_fonts.min.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/jszip@[\d.]+\/dist\/jszip\.min\.js$/, 'umd/jszip.min.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/pdf-lib@[\d.]+\/dist\/pdf-lib\.min\.js$/, 'umd/pdf-lib.min.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/docx@[\d.]+\/dist\/index\.iife\.js$/, 'umd/docx.iife.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/docx@[\d.]+\/dist\/charts\.iife\.js$/, 'umd/docx-charts.iife.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/exceljs@[\d.]+\/dist\/exceljs\.min\.js$/, 'umd/exceljs.min.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/qrcode-generator@[\d.]+\/(?:dist\/)?qrcode\.js$/, 'umd/qrcode.min.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/marked@[\d.]+\/marked\.min\.js$/, 'umd/marked.min.js'],
].filter(([, rel]) => existsSync(join(CACHE, rel))) : [];
if (!OFFLINE) console.log('[verify-csp] miroir hors-ligne absent (dev-tests/offline-deps.sh) - les CDN seront appelés en direct.');

const require = createRequire(import.meta.url);
const { chromium } = require('/opt/node22/lib/node_modules/playwright');

let total = 0, failures = 0;
function check(name, pass, notes) {
  total++;
  if (pass) console.log('  ok   - ' + name);
  else { failures++; console.log('  FAIL - ' + name + (notes !== undefined ? ' (' + JSON.stringify(notes) + ')' : '')); }
}
const skip = (name, why) => console.log('  skip - ' + name + ' (' + why + ')');

const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
const policy = (html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/) || [])[1] || '';
const directives = Object.fromEntries(policy.split(';').map(d => d.trim().split(/\s+/)).filter(d => d[0]).map(d => [d[0], d.slice(1)]));

check('index.html porte une politique, avant son premier script', !!policy && html.indexOf('Content-Security-Policy') < html.indexOf('<script'), { found: !!policy });
check('script-src : ni script en ligne sans empreinte, ni joker, ni schéma entier', directives['script-src'] && !directives['script-src'].some(s => /^'unsafe-inline'$|^\*$|^https?:$|^data:$|^blob:$/.test(s)), directives['script-src']);
// L'éditeur ne se charge plus depuis un CDN (consigne 107 de GFS, 25/11) : il vient de la copie figée vendor/editeur/, un fichier de l'origine de la page que `'self'` laisse passer sans que la politique le nomme.
// `script-src` ne nomme donc plus que l'API de Grist et les bibliothèques de jsDelivr à version exacte ; l'ancien hôte de l'éditeur n'y figure plus. L'adresse s'écrit en morceaux : le contrôle de sécurité de GFS
// prend toute adresse de CDN écrite en entier dans un fichier de l'app pour une adresse que l'app appelle (verify-code-hygiene.mjs, section 11).
const OLD_CDN_HOST = ['esm', 'sh'].join('.');
check('script-src : aucun hôte pour l\'éditeur (il vient de la copie figée, vendor/editeur/ : `\'self\'`) - l\'ancien CDN de l\'éditeur n\'y figure plus', !(directives['script-src'] || []).some(s => s.includes(OLD_CDN_HOST)) && !policy.includes(OLD_CDN_HOST), (directives['script-src'] || []).filter(s => s.includes(OLD_CDN_HOST)));
{
  const hosts = new Set((directives['script-src'] || []).filter(s => /^https:/.test(s)).map(s => new URL(s).host));
  check('script-src : deux hôtes seulement (docs.getgrist.com pour l\'API de Grist, cdn.jsdelivr.net pour les bibliothèques à version exacte)', JSON.stringify([...hosts].sort()) === JSON.stringify(['cdn.jsdelivr.net', 'docs.getgrist.com']), [...hosts]);
}
check('object-src, base-uri, form-action : « none »', ['object-src', 'base-uri', 'form-action'].every(d => (directives[d] || []).join(' ') === "'none'"), directives);
// Le lecteur d'une vidéo que l'app seule pose au clic sur ▶ (js/video-frame.js, choix d'Antoine du 09/11) est la seule ouverture de `frame-src` : deux hôtes nommés, en https, ni joker ni schéma entier.
check('frame-src : seulement youtube-nocookie.com et player.vimeo.com, en https (ni joker, ni schéma entier, ni \'self\')', JSON.stringify([...(directives['frame-src'] || [])].sort()) === JSON.stringify(['https://player.vimeo.com', 'https://www.youtube-nocookie.com']), directives['frame-src']);
// FERMÉE depuis le 24/11 : default-src 'none', puis chaque famille nommée. Ce que chaque directive ouvre est écrit ici en entier.
const sameSources = (name, expected) => JSON.stringify([...(directives[name] || [])].sort()) === JSON.stringify([...expected].sort());
const FONT_DIRECTORIES = ['https://cdn.jsdelivr.net/npm/@fontsource/', 'https://cdn.jsdelivr.net/npm/@gouvfr/dsfr@1.15.4/dist/fonts/'];
check('default-src : « \'none\' » (ce qu\'aucune famille ne nomme est fermé : médias, workers, manifestes)', sameSources('default-src', ["'none'"]), directives['default-src']);
check('style-src : \'self\' et \'unsafe-inline\' (l\'éditeur écrit des attributs style), aucun hôte', sameSources('style-src', ["'self'", "'unsafe-inline'"]), directives['style-src']);
check('font-src : \'self\' et data:, aucun hôte (la police du système, choix d\'Antoine du 04/10)', sameSources('font-src', ["'self'", 'data:']), directives['font-src']);
check('img-src : \'self\', data:, blob: et https: (les pièces jointes du serveur de Grist, qu\'on ne peut pas nommer), aucun hôte nommé, ni http:, ni joker', sameSources('img-src', ["'self'", 'data:', 'blob:', 'https:']), directives['img-src']);
check('connect-src : \'self\', https: (le même serveur de Grist) et les deux dossiers EXACTS de jsDelivr pour les polices du PDF dans GFS : ni data:, ni blob:, ni http:, ni joker', sameSources('connect-src', ["'self'", 'https:', ...FONT_DIRECTORIES]), directives['connect-src']);
check('ni media-src, ni worker-src, ni manifest-src, ni child-src, ni prefetch-src : ils se replient sur default-src \'none\'', !['media-src', 'worker-src', 'manifest-src', 'child-src', 'prefetch-src'].some(d => d in directives), Object.keys(directives));
{
  // Les dossiers que la politique nomme sont ceux que les deux fichiers de l'extension « polices » lisent : même adresse, même version. Une autre version du paquet de Marianne sans la politique, et le PDF en Marianne se tait.
  const libres = readFileSync(join(ROOT, 'extensions', 'polices', 'libres.js'), 'utf8');
  const marianne = readFileSync(join(ROOT, 'extensions', 'polices', 'marianne.js'), 'utf8');
  const libresBase = (libres.match(/const BASE = '([^']+)'/) || [])[1] || '';
  const version = (marianne.match(/const VERSION = '([^']+)'/) || [])[1] || '';
  const marianneParts = marianne.match(/const BASE = '([^']+)' \+ VERSION \+ '([^']+)'/) || [];
  const marianneBase = version && marianneParts[1] ? marianneParts[1] + version + marianneParts[2] : '';
  check('connect-src nomme les deux dossiers de polices que lisent extensions/polices/libres.js (Fontsource) et marianne.js (le DSFR, à sa version), et eux seuls sur jsDelivr', libresBase === FONT_DIRECTORIES[0] && marianneBase === FONT_DIRECTORIES[1]
    && (directives['connect-src'] || []).filter(source => source.startsWith('https://cdn.jsdelivr.net')).length === 2, { libresBase, marianneBase, connect: directives['connect-src'] });
}
{
  // Les hôtes que la politique nomme (un `https://hôte/…` de n'importe quelle directive ; `https:` seul est un schéma, pas un hôte) contre la liste des adresses du kit (consigne 138 de GFS).
  const KIT_ADDRESSES = join(ROOT, 'kit', 'js', 'adresses.js');
  if (!existsSync(KIT_ADDRESSES)) skip('la liste des adresses du kit (kit/js/adresses.js) et la politique disent la même chose', 'kit absent ou avant la 0.55.0');
  else {
    const { Adresses } = await import(pathToFileURL(KIT_ADDRESSES).href);
    const named = new Map(); // hôte -> directives qui le nomment
    for (const [directive, sources] of Object.entries(directives)) for (const source of sources) {
      if (!/^https:\/\/[^/]+/.test(source)) continue;
      const host = new URL(source).host;
      if (!named.has(host)) named.set(host, new Set());
      named.get(host).add(directive);
    }
    const mine = Adresses.liste.filter(line => line.pour.includes('publipostage'));
    const listed = new Set(mine.flatMap(line => line.hotes));
    const covers = (host) => [...listed].some(known => (known.startsWith('*.') ? host.endsWith(known.slice(1)) && host.length > known.length - 1 : host === known));
    const missing = [...named.keys()].filter(host => !covers(host)).map(host => ({ host, directives: [...named.get(host)] }));
    const extra = [...listed].filter(known => ![...named.keys()].some(host => (known.startsWith('*.') ? host.endsWith(known.slice(1)) && host.length > known.length - 1 : host === known)));
    check(`chaque hôte que la politique nomme (${[...named.keys()].join(', ')}) est sur une ligne de kit/js/adresses.js qui nomme « publipostage » dans pour (sinon : « Demandes à GFS », l'hôte, la directive, ce qu'il sert à faire)`, named.size > 0 && missing.length === 0, missing);
    check('chaque hôte des lignes de kit/js/adresses.js qui nomment « publipostage » est dans la politique (sinon GFS fait ouvrir au service informatique une sortie que l\'app n\'utilise pas : le lui dire)', mine.length > 0 && extra.length === 0, extra);
  }
}

const browser = await chromium.launch({ args: ['--no-sandbox', '--font-render-hinting=none'] });
const context = await browser.newContext({ viewport: { width: 700, height: 400 } });
const page = await context.newPage();
const pageErrors = [];
const consoleRefusals = [];
page.on('pageerror', e => pageErrors.push(e.message));
page.on('console', m => { if (/Content Security Policy|Refused to/i.test(m.text())) consoleRefusals.push(m.text().slice(0, 160)); });
// Toute feuille de style ou police demandée à un autre site que le widget est notée (le type de la requête vient du navigateur : une feuille importée par @import est une `stylesheet`).
const otherSiteStyles = [];
// Toute adresse demandée à l'ancien CDN de l'éditeur est notée (le contrôle 9 exige zéro), comme toute adresse de la copie figée (il en exige au moins vingt : l'éditeur a bien été chargé, le contrôle ne passe pas à vide).
const oldCdnRequested = new Set();
const editorCopyRequested = new Set();
page.on('request', r => {
  if (r.url().includes(OLD_CDN_HOST)) oldCdnRequested.add(r.url());
  if (r.url().startsWith(BASE + '/vendor/editeur/')) editorCopyRequested.add(r.url());
  const type = r.resourceType();
  if ((type === 'stylesheet' || type === 'font') && /^https?:/i.test(r.url()) && new URL(r.url()).origin !== BASE) otherSiteStyles.push(type + ' ' + r.url().slice(0, 100));
});

if (OFFLINE) {
  for (const [re, rel] of UMD_ROUTES) {
    await context.route(re, async route => route.fulfill({
      status: 200, contentType: 'text/javascript; charset=utf-8',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: await readFile(join(CACHE, rel), 'utf8'),
    }));
  }
  // Le hash SRI ne peut pas être celui du miroir local (cf. run-headless.mjs) : neutralisé ici seulement, la politique n'est pas touchée.
  await context.addInitScript(() => {
    Object.defineProperty(HTMLScriptElement.prototype, 'integrity', { configurable: true, get: () => '', set: () => {} });
  });
}
// L'API Grist vient de son adresse réelle, sous la politique ; le contenu servi est celui du faux Grist du dépôt.
await context.route('https://docs.getgrist.com/grist-plugin-api.js', route => route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: readFileSync(join(ROOT, 'dev-tests', 'grist-stub.js'), 'utf8') }));
await context.addInitScript(() => {
  window.__cspViolations = [];
  document.addEventListener('securitypolicyviolation', e => window.__cspViolations.push({ directive: e.effectiveDirective, blocked: e.blockedURI }), true);
  // Le faux Grist donne un jeton dont l'adresse est celle d'un serveur en https (comme un vrai) : js/csp-narrow.js la retient dès le démarrage, et tout ce qui suit tourne sous la politique REFERMÉE à ce serveur.
  window.__preSeedGristStub = (stub) => { stub.state.tokenBaseUrl = 'https://grist.test/api/docs/doc1'; };
});
// Un GFS simulé donne l'extension « graphique » et la source d'ECharts : d'abord la copie vendorisée, un fichier de l'ORIGINE de la page (`'self'` la laisse passer sans que la politique la nomme) ;
// en 7), l'adresse de jsDelivr, que la politique nomme. Les octets sont ceux de jsDelivr (la version et l'empreinte que GFS donne), pris une fois : la page les reçoit de l'une ou de l'autre adresse.
const ECHARTS_CDN = 'https://cdn.jsdelivr.net/npm/echarts@6.1.0/dist/echarts.min.js';
let echartsBytes = null;
const serveEcharts = async route => {
  if (!echartsBytes) { const response = await route.fetch({ url: ECHARTS_CDN }); echartsBytes = { status: response.status(), headers: response.headers(), body: await response.body() }; }
  await route.fulfill({ status: echartsBytes.status, headers: { ...echartsBytes.headers, 'access-control-allow-origin': '*' }, body: echartsBytes.body });
};
await context.addInitScript({ path: join(ROOT, 'dev-tests', 'gfs-stub.js') });
await context.addInitScript(() => { window.__gfsStub.mode = 'vendorise'; });
await context.route('**/vendor/echarts/6.1.0/echarts.min.js', serveEcharts);
// Un faux lecteur pour les deux sites que `frame-src` nomme : rien n'est demandé aux vrais (le cloud ne les joint pas, et l'essai ne regarde que la politique).
for (const pattern of ['https://www.youtube-nocookie.com/**', 'https://player.vimeo.com/**']) await context.route(pattern, route => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>faux lecteur</title><p>faux lecteur</p>' }));
await context.route(ECHARTS_CDN, serveEcharts);
// Le faux serveur de Grist (jeton, lecture légère, pièces jointes) et les deux dossiers de polices de jsDelivr : rien n'est demandé aux vrais ; l'essai ne regarde que la politique.
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const OPEN_CORS = { 'access-control-allow-origin': '*' };
await context.route('https://grist.test/**', route => route.fulfill(/\/attachments\/\d+\/download/.test(route.request().url())
  ? { status: 200, contentType: 'image/png', headers: OPEN_CORS, body: PIXEL }
  : { status: 200, contentType: 'application/json', headers: OPEN_CORS, body: '{"records":[]}' }));
await context.route(/^https:\/\/cdn\.jsdelivr\.net\/npm\/(?:@fontsource|@gouvfr)\//, route => route.fulfill({ status: 200, contentType: 'font/woff', headers: OPEN_CORS, body: 'wOFF' }));

await page.goto(`${BASE}/index.html?gfs=0`, { waitUntil: 'load' });
await page.waitForFunction(() => typeof EditorCore !== 'undefined' && EditorCore.getEditor && EditorCore.getEditor(), null, { timeout: 60000 });
await page.waitForFunction(() => { const el = document.getElementById('status-msg'); return !!el && /prêt|ready/i.test(el.textContent || ''); }, null, { timeout: 90000 });
const violations = () => page.evaluate(() => window.__cspViolations.map(v => v.directive + ' ' + v.blocked));

check('le widget démarre sous la politique : « Widget prêt », aucune violation', (await violations()).length === 0, await violations());

// 1) Ce que la personne fait : écrire, lire, exporter.
await page.click('.tiptap');
await page.keyboard.type('Bonjour la politique');
await page.keyboard.press('Control+A');
await page.keyboard.press('Control+B');
const typed = await page.evaluate(() => Editor.getHTML());
check('l\'éditeur s\'écrit et se met en forme (gras) au vrai clavier', /<strong>Bonjour la politique<\/strong>/.test(typed), typed.slice(0, 120));

const reader = await page.evaluate(async () => {
  const hf = { enabled: false, differentFirstPage: false, header: { default: '', first: '' }, footer: { default: '', first: '' } };
  document.getElementById('reader-container').style.display = 'block';
  await ReaderMode.render('<p>Lecture sous politique</p>', null, { id: 1 }, hf);
  const text = document.querySelector('#reader-container .reader-content').textContent;
  document.getElementById('reader-container').style.display = '';
  return text;
});
check('la Lecture affiche le modèle', /Lecture sous politique/.test(reader), reader);

// Les lignes que le module graphique reçoit de l'app (la forme de `source` que l'app lui donne : lignes, colonnes, réglages).
const CHART_SOURCE = {
  lignes: [{ Mois: 'Janvier', Montant: 3 }, { Mois: 'Février', Montant: 5 }],
  colonnes: [{ id: 'Mois', libelle: 'Mois', type: 'Text', genre: 'text' }, { id: 'Montant', libelle: 'Montant', type: 'Numeric', genre: 'number' }],
  reglages: {},
};
const exportsRun = await page.evaluate(async (CHART_SOURCE) => {
  const out = {};
  const step = async (name, fn) => { try { out[name] = await fn(); } catch (e) { out[name] = 'ERREUR ' + (e && e.message || e); } };
  let pdf = null;
  await step('moteurs', async () => {
    await ExportEngines.loadAll();
    return typeof PdfExport !== 'undefined' && typeof PdfMerge !== 'undefined' && typeof SheetLayout !== 'undefined' && typeof DocxExport !== 'undefined'
      && typeof XlsxExport !== 'undefined' && typeof XlsxNumberFormat !== 'undefined';
  });
  await step('pdf', async () => { await PdfExport.ensurePdfLibsLoaded(); pdf = (await PdfExport.getNativePdfBlobForRecord('<p>Texte du PDF</p>', null, {}, '', null, undefined)).blob; return pdf.size > 1000 && new TextDecoder().decode(new Uint8Array(await pdf.slice(0, 5).arrayBuffer())) === '%PDF-'; });
  await step('zip', async () => { await ExportCommon.ensureJsZipLoaded(); const z = new JSZip(); z.file('a.txt', 'x'); return (await z.generateAsync({ type: 'uint8array' })).length > 20; });
  await step('pdfMerge', async () => { const merged = await PdfMerge.create('t'); await merged.append(pdf); return (await merged.toBlob()).size > 1000; });
  await step('docx', async () => { await DocxExport.ensureDocxLibLoaded(); const r = await DocxExport.getDocxBlobForRecord('<p>Texte du Word</p>', null, {}, '', null, null); return r.blob.size > 1000; });
  // Les graphiques natifs de Word : le second fichier de docx (charts.iife.js, jsDelivr, avec son empreinte), chargé au premier graphique créé, lit le global du premier et fabrique une ligne de graphique.
  await step('docxCharts', async () => { await DocxExport.ensureDocxChartsLoaded(); return typeof docxCharts !== 'undefined' && typeof docxCharts.ChartRun === 'function' && new docxCharts.ChartRun({ type: 'column', categories: ['a'], series: [{ name: 's', values: [1] }] }) instanceof docx.Run; });
  await step('xlsx', async () => { await XlsxExport.ensureExcelLibLoaded(); const wb = new ExcelJS.Workbook(); wb.addWorksheet('a').getCell('A1').value = 'x'; return (await wb.xlsx.writeBuffer()).byteLength > 1000; });
  // L'import Markdown (js/markdown-import.js) : le lecteur (marked, jsDelivr, avec son empreinte) se charge au premier import, sous la politique, et lit un texte.
  await step('markdownImport', async () => { await MarkdownImport.ensureLibLoaded(); const imported = MarkdownImport.toDocument('# Titre\n\nTexte **gras**\n'); return imported.html === '<h1>Titre</h1>\n<p>Texte <strong>gras</strong></p>' || imported.html; });
  // Des images dans le document, sous la politique : une adresse data: se lit sur place (jamais par fetch : connect-src n'ouvre pas data:), une image se décode par une adresse blob: (img-src l'ouvre), Word et PDF les embarquent.
  await step('images', async () => {
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
    const svg = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"><rect width="20" height="10" fill="red"/></svg>');
    const blob = await ImageIo.fetchBlob(png);
    const decoded = await ImageIo.load(blob);
    const redrawn = await ImageIo.pngBlob(await ImageIo.draw(svg));
    await DocxExport.ensureDocxLibLoaded();
    const word = await DocxExport.getDocxBlobForRecord('<p>Avec image</p><img src="' + png + '"><img src="' + svg + '">', null, {}, '', null, null);
    await PdfExport.ensurePdfLibsLoaded();
    const pdf = await PdfExport.getNativePdfBlobForRecord('<p>Avec image</p><img src="' + png + '">', null, {}, '', null, undefined);
    return blob.type === 'image/png' && decoded.naturalWidth === 1 && redrawn.size > 50 && word.blob.size > 1000 && pdf.blob.size > 1000;
  });
  await step('qr', async () => { await QrCode.ensureLibrary(); return /^data:image\/png/.test(await QrCode.dataUri('https://exemple.fr')); });
  await step('chart', async () => {
    await GfsLink.ready;
    await Extensions.ensure('graphique');
    const drawn = await ChartModule.draw({ v: 2, type: 'bar', dimension: 'Mois', measure: 'Montant', aggFn: 'sum' }, CHART_SOURCE, 480, 300);
    return /^data:image\/png/.test(drawn.uri || '') && !!drawn.office;
  });
  // L'impression par le navigateur (js/print-export.js) : le conteneur posé dans la page (arbre ombre) reprend les feuilles de style de la page sous la politique, y rend la Lecture et la
  // découpe en feuilles ; la règle @page est dans l'en-tête de la page, la classe d'impression sur <html>.
  await step('print', async () => {
    const hf = { enabled: false, differentFirstPage: false, header: { default: '', first: '' }, footer: { default: '', first: '' } };
    const job = await PrintExport.prepare('<p>Texte de l’impression</p>', null, { id: 1 }, hf, 'csp');
    try {
      const shadow = job.host.shadowRoot;
      return job.pageCount === 1 && shadow.querySelectorAll('.pp-print-sheet').length === 1 && /Texte de l’impression/.test(shadow.textContent) && !!document.getElementById('pp-print-page')
        && document.documentElement.classList.contains('pp-printing') && shadow.querySelectorAll('link[rel="stylesheet"]').length > 0 && document.querySelectorAll('iframe').length === 0;
    } finally { job.dispose(); }
  });
  return out;
}, CHART_SOURCE);
for (const [name, label] of [['images', 'images du document (adresse data: lue sur place, décodée par une adresse blob:, embarquée dans Word et dans le PDF)'], ['moteurs', 'les moteurs du widget (PDF, fusion, feuilles, Word, Excel, format des nombres, Markdown : js/export-engines.js, au premier export)'], ['pdf', 'PDF (pdfmake, polices du dépôt)'], ['zip', 'archive ZIP (JSZip)'], ['pdfMerge', 'PDF unique (pdf-lib)'], ['docx', 'Word (docx)'], ['docxCharts', 'Word, graphiques natifs (docx/charts, le second fichier de docx)'], ['xlsx', 'Excel (ExcelJS)'], ['markdownImport', 'import Markdown (marked, avec son empreinte)'], ['qr', 'QR code (qrcode-generator)'], ['chart', 'graphique de la page (l\'extension de GFS, ECharts en copie vendorisée de l\'origine de la page, le dessin du module graphique du kit)'], ['print', 'impression par le navigateur (conteneur et feuilles prêts dans la page, sans cadre ni fichier : la fenêtre du navigateur s\'ouvre ensuite)']]) {
  check('export : ' + label + ' se charge et produit son fichier sous la politique', exportsRun[name] === true, exportsRun[name]);
}
check('rien n\'a été refusé pendant tout ce parcours (aucune violation, aucun message du navigateur)', (await violations()).length === 0 && consoleRefusals.length === 0, { violations: await violations(), consoleRefusals });
check('aucune feuille de style ni police n\'est demandée à un autre site pendant tout ce parcours (la police du système, choix d\'Antoine du 04/10)', otherSiteStyles.length === 0, otherSiteStyles);
// 9) l'éditeur vient de la copie figée de l'app (vendor/editeur/), seule : le navigateur n'a demandé AUCUNE adresse à l'ancien CDN, ni pendant le parcours, ni par une violation de la politique ; et il a bien chargé la copie
//    (le contrôle ne passe pas à vide). Le miroir hors-ligne n'y est pour rien : la copie fait partie du dépôt, ce contrôle tourne donc avec ou sans lui.
{
  const requested = [...editorCopyRequested];
  check('éditeur : le navigateur a bien chargé l\'éditeur depuis la copie figée vendor/editeur/ (garde-fou du contrôle lui-même)', requested.length >= 20 && requested.some(a => /\/vendor\/editeur\/tiptap__core\.js\?v=[0-9a-f]{8}$/.test(a)), requested.length + ' fichiers');
  check('éditeur : aucune adresse demandée à l\'ancien CDN de l\'éditeur pendant tout le parcours', oldCdnRequested.size === 0, [...oldCdnRequested]);
}

// 2) Du HTML piégé posé tel quel, comme si le filtre l'avait laissé passer.
async function attempt(label, expectedDirective, run) {
  const r = await page.evaluate(async runSource => {
    window.__csp = {};
    window.__cspViolations.length = 0;
    const baseBefore = document.baseURI;
    const host = document.createElement('div');
    document.body.appendChild(host);
    await (new Function('host', 'return (' + runSource + ')(host)'))(host).catch?.(() => {});
    await new Promise(r => setTimeout(r, 400));
    const result = { ran: Object.keys(window.__csp), violations: window.__cspViolations.map(v => v.directive), baseMoved: document.baseURI !== baseBefore };
    host.remove();
    return result;
  }, run.toString()).catch(e => ({ error: String(e) }));
  check(label, !r.error && r.ran.length === 0 && !r.baseMoved && r.violations.some(v => v.startsWith(expectedDirective)), r);
}
await attempt('un gestionnaire en ligne (image à onerror) ne court pas', 'script-src', async host => { host.innerHTML = '<img src="x" onerror="window.__csp.handler=1">'; });
await attempt('un script en ligne ne court pas', 'script-src', async () => { const s = document.createElement('script'); s.textContent = 'window.__csp.inline=1'; document.body.appendChild(s); s.remove(); });
await attempt('un script d\'une autre adresse ne se charge pas', 'script-src', async () => { const s = document.createElement('script'); s.src = 'https://exemple.invalid/x.js'; document.body.appendChild(s); });
await attempt('un script d\'une bibliothèque non figée du même CDN ne se charge pas', 'script-src', async () => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/angular@1.8.3/angular.min.js'; document.body.appendChild(s); });
// cdnjs n'est plus un CDN de la politique (consigne 106 de GFS) : même un fichier que l'app chargeait avant (jszip 3.10.1) n'y passe plus. L'adresse s'écrit en morceaux : le contrôle de sécurité de GFS prend toute adresse
// de CDN écrite en entier dans un fichier de l'app pour une adresse que l'app appelle (verify-code-hygiene.mjs, section 11).
await attempt('cdnjs.cloudflare.com ne sert plus aucun script : même l\'ancienne adresse de JSZip est refusée', 'script-src', async () => { const s = document.createElement('script'); s.src = 'https://' + 'cdnjs.' + 'cloudflare.com' + '/ajax/libs/jszip/3.10.1/jszip.min.js'; document.body.appendChild(s); });
// L'ancien CDN de l'éditeur sert tout npm et tout GitHub, et la politique ne le nomme plus : ni un paquet de l'éditeur (à la version qu'il y chargeait encore la veille), ni un autre paquet, ni un import dynamique ne s'y charge.
// Les adresses s'écrivent en morceaux (même raison que ci-dessus, et le code d'un essai part dans la page : il ne voit pas les constantes de ce fichier).
await attempt('l\'ancien CDN de l\'éditeur ne sert plus aucun script : même @tiptap/core, à la version qu\'il y chargeait, est refusé', 'script-src', async () => { const s = document.createElement('script'); s.src = 'https://' + 'esm.' + 'sh' + '/@tiptap/core@3.31.3/es2022/core.mjs'; s.type = 'module'; document.body.appendChild(s); });
await attempt('un autre paquet de l\'ancien CDN de l\'éditeur (lodash) ne se charge pas', 'script-src', async () => { const s = document.createElement('script'); s.src = 'https://' + 'esm.' + 'sh' + '/lodash@4.17.21/es2022/lodash.mjs'; s.type = 'module'; document.body.appendChild(s); });
await attempt('un import dynamique d\'une adresse de l\'ancien CDN de l\'éditeur ne se charge pas', 'script-src', async () => { await import('https://' + 'esm.' + 'sh' + '/dayjs@1.11.13/es2022/dayjs.mjs').catch(() => {}); }); // une autre adresse que les essais ci-dessus : le navigateur retient l'échec d'un module par adresse et ne rapporterait plus la violation
await attempt('une adresse javascript: ne court pas', 'script-src', async host => { host.innerHTML = '<a href="javascript:window.__csp.href=1">x</a>'; host.firstChild.click(); });
await attempt('une balise de base ne change pas l\'adresse de base', 'base-uri', async host => { host.innerHTML = '<base href="https://exemple.invalid/">'; });
await attempt('un cadre d\'un autre site ne s\'ouvre pas', 'frame-src', async host => { host.innerHTML = '<iframe src="https://exemple.invalid/"></iframe>'; });
await attempt('le lecteur YouTube à cookies (youtube.com) ne s\'ouvre pas : seul le domaine sans cookie est nommé', 'frame-src', async host => { host.innerHTML = '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>'; });
await attempt('une page de vimeo.com ne s\'ouvre pas en cadre : seul son lecteur (player.vimeo.com) est nommé', 'frame-src', async host => { host.innerHTML = '<iframe src="https://vimeo.com/76979871"></iframe>'; });
await attempt('un lecteur nommé en http (sans chiffrement) ne s\'ouvre pas', 'frame-src', async host => { host.innerHTML = '<iframe src="http://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"></iframe>'; });
// Les deux lecteurs nommés s'ouvrent : aucune violation (le contenu est celui d'un faux lecteur, servi par la route ci-dessus).
const allowedFrames = await page.evaluate(async () => {
  window.__cspViolations.length = 0;
  const out = [];
  for (const address of ['https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1', 'https://player.vimeo.com/video/76979871?dnt=1']) {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    frame.src = address;
    await new Promise(resolve => { frame.addEventListener('load', resolve); frame.addEventListener('error', resolve); document.body.appendChild(frame); setTimeout(resolve, 3000); });
    out.push(address.slice(0, 32));
    frame.remove();
  }
  return { opened: out, violations: window.__cspViolations.map(v => v.directive + ' ' + v.blocked) };
});
check('les deux lecteurs nommés (youtube-nocookie.com, player.vimeo.com) s\'ouvrent sans violation', allowedFrames.opened.length === 2 && allowedFrames.violations.length === 0, allowedFrames);
await attempt('un objet ne se charge pas', 'object-src', async host => { host.innerHTML = '<object data="https://exemple.invalid/a"></object>'; });
await attempt('un formulaire ne part pas', 'form-action', async host => { host.innerHTML = '<form action="https://exemple.invalid/" method="post"></form>'; host.firstChild.submit(); });

// Un cadre à contenu intégré (srcdoc) n'est pas « chargé » : il hérite de la politique de la page, et son script, parsé avant l'événement load du cadre, a déjà couru ou été refusé quand on regarde.
const srcdoc = await page.evaluate(async () => {
  window.__csp = {};
  const frame = document.createElement('iframe');
  document.body.appendChild(frame);
  const loaded = new Promise(done => frame.addEventListener('load', done, { once: true }));
  frame.srcdoc = '<script>parent.__csp.srcdoc=1<\/script><p id="alive">x</p>';
  await loaded;
  const result = { ran: Object.keys(window.__csp), alive: !!frame.contentDocument.getElementById('alive') };
  frame.remove();
  return result;
});
check('un cadre à contenu intégré (srcdoc) hérite de la politique : son script ne court pas', srcdoc.alive && srcdoc.ran.length === 0, srcdoc);

// Le conteneur de l'impression par le navigateur : l'impression ne se fait plus dans un cadre à bac à sable mais dans la page (arbre ombre). Du HTML piégé qui échapperait au filtre de la Lecture
// (HtmlSanitize) n'y court pas : c'est la politique de la page qui le lui interdit (script-src sans script ni gestionnaire en ligne), et le navigateur le refuse comme n'importe où ailleurs.
const printHost = await page.evaluate(async () => {
  window.__csp = {};
  window.__cspViolations.length = 0;
  const hf = { enabled: false, differentFirstPage: false, header: { default: '', first: '' }, footer: { default: '', first: '' } };
  const job = await PrintExport.prepare('<p>Conteneur d’impression</p>', null, { id: 1 }, hf, 'csp');
  const trap = document.createElement('div');
  trap.innerHTML = '<img src="x" onerror="window.__csp.handler=1"><a href="javascript:window.__csp.href=1">lien</a>';
  job.root.appendChild(trap);
  const script = document.createElement('script');
  script.textContent = 'window.__csp.script=1';
  job.root.appendChild(script);
  trap.querySelector('a').click();
  await new Promise(r => setTimeout(r, 500));
  const result = { ran: Object.keys(window.__csp), violations: window.__cspViolations.map(v => v.directive), alive: !!job.root.querySelector('.pp-print-sheet'), frames: document.querySelectorAll('iframe').length };
  job.dispose();
  return result;
});
check('le conteneur de l\'impression par le navigateur : du HTML piégé n\'y court pas (gestionnaire, script, javascript:), la politique de la page le refuse, et il n\'y a aucun cadre', printHost.alive && printHost.ran.length === 0 && printHost.violations.some(v => v.startsWith('script-src')) && printHost.frames === 0, printHost);

// 8) La politique fermée refuse ce qu'elle ne nomme pas. Une adresse est essayée comme le navigateur le ferait ; ce que le navigateur dit (securitypolicyviolation) est la preuve, pas la réponse du réseau.
async function tryLoad(label, kind, address, expectedDirective) {
  const r = await page.evaluate(async ({ kind, address }) => {
    window.__cspViolations.length = 0;
    const settle = (promise) => Promise.race([promise, new Promise(resolve => setTimeout(() => resolve('délai'), 4000))]);
    let ok;
    if (kind === 'image') ok = await settle(new Promise(resolve => { const img = new Image(); img.onload = () => resolve(true); img.onerror = () => resolve(false); img.src = address; }));
    else if (kind === 'fetch') ok = await settle(fetch(address, { mode: 'no-cors' }).then(() => true, () => false));
    else if (kind === 'font') ok = await settle(new FontFace('pp-probe', 'url("' + address + '")').load().then(() => true, () => false));
    else if (kind === 'sheet') ok = await settle(new Promise(resolve => { const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = address; link.onload = () => resolve(true); link.onerror = () => resolve(false); document.head.appendChild(link); }));
    else if (kind === 'audio') ok = await settle(new Promise(resolve => { const audio = new Audio(); audio.onerror = () => resolve(false); audio.onloadedmetadata = () => resolve(true); audio.src = address; audio.load(); }));
    else if (kind === 'worker') { try { const worker = new Worker(address); worker.terminate(); ok = 'créé'; } catch (e) { ok = false; } }
    else if (kind === 'socket') ok = await settle(new Promise(resolve => { try { const socket = new WebSocket(address); socket.onopen = () => { socket.close(); resolve(true); }; socket.onerror = () => resolve(false); } catch (e) { resolve(false); } }));
    await new Promise(resolve => setTimeout(resolve, 200));
    return { ok, violations: window.__cspViolations.map(v => v.directive + ' ' + v.blocked.slice(0, 60)) };
  }, { kind, address });
  // 'refus' : le navigateur refuse avant même d'appliquer la politique (un worker d'un autre site : règle de même origine, `SecurityError` sans événement de violation) ; la preuve est que rien n'est créé.
  if (expectedDirective === 'refus') check(label, r.ok === false || r.violations.length > 0, r);
  else if (expectedDirective) check(label, r.violations.some(v => v.startsWith(expectedDirective)), r);
  else check(label, r.violations.length === 0 && r.ok === true, r);
}
// Ce que la page ouvre : ses propres fichiers, les images en data: et blob:, le serveur de Grist (après la seconde balise : lui seul), les deux dossiers de polices.
await tryLoad('une image d\'un fichier du widget se charge', 'image', `${BASE}/img/grist-factory-logo.jpg`, null);
await tryLoad('une image en data: se charge', 'image', 'data:image/png;base64,' + PIXEL.toString('base64'), null);
await tryLoad('une image en blob: se charge (les images lourdes du diaporama, le décodage des exports)', 'image', await page.evaluate(async b64 => URL.createObjectURL(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/png' })), PIXEL.toString('base64')), null);
await tryLoad('une pièce jointe du serveur de Grist se charge comme image', 'image', 'https://grist.test/api/docs/doc1/attachments/1/download?auth=t', null);
await tryLoad('le serveur de Grist se lit (la lecture légère du document, l\'envoi d\'un PDF)', 'fetch', 'https://grist.test/api/docs/doc1/tables/T/records', null);
await tryLoad('le dossier des polices libres de jsDelivr se lit (le PDF, dans GFS)', 'fetch', 'https://cdn.jsdelivr.net/npm/@fontsource/lora@5.0.8/files/lora-latin-400-normal.woff', null);
await tryLoad('le dossier de la police Marianne de jsDelivr se lit (le PDF, dans GFS)', 'fetch', 'https://cdn.jsdelivr.net/npm/@gouvfr/dsfr@1.15.4/dist/fonts/Marianne-Regular.woff', null);
// Ce qu'elle refuse.
await tryLoad('une image en http: (sans chiffrement) est refusée', 'image', 'http://exemple.invalid/a.png', 'img-src');
await tryLoad('une image en ftp: est refusée', 'image', 'ftp://exemple.invalid/a.png', 'img-src');
await tryLoad('une image d\'un autre site en https est refusée (la seconde balise : seul le serveur de Grist reste ouvert)', 'image', 'https://exemple.invalid/a.png', 'img-src');
await tryLoad('une image d\'un hôte qui commence comme le serveur de Grist est refusée (grist.test.exemple.invalid)', 'image', 'https://grist.test.exemple.invalid/a.png', 'img-src');
await tryLoad('une image d\'un autre hôte qui finit comme le serveur de Grist est refusée (autre-grist.test)', 'image', 'https://autre-grist.test/a.png', 'img-src');
await tryLoad('une connexion vers un autre site en https est refusée', 'fetch', 'https://exemple.invalid/', 'connect-src');
await tryLoad('une connexion en http: est refusée', 'fetch', 'http://exemple.invalid/', 'connect-src');
await tryLoad('un fetch d\'une adresse data: est refusé (le widget les lit sur place)', 'fetch', 'data:text/plain,bonjour', 'connect-src');
await tryLoad('une autre version du paquet de polices libres de jsDelivr, un autre paquet : refusés (seuls les deux dossiers sont nommés)', 'fetch', 'https://cdn.jsdelivr.net/npm/lodash@4.17.21/lodash.min.js', 'connect-src');
await tryLoad('une connexion WebSocket vers un autre site est refusée', 'socket', 'wss://exemple.invalid/', 'connect-src');
await tryLoad('une police d\'un autre site est refusée', 'font', 'https://exemple.invalid/f.woff', 'font-src');
await tryLoad('une feuille de style d\'un autre site est refusée', 'sheet', 'https://exemple.invalid/a.css', 'style-src');
await tryLoad('un son d\'un autre site est refusé (media-src : default-src \'none\')', 'audio', 'https://exemple.invalid/a.mp3', 'media-src');
await tryLoad('un worker d\'un autre site est refusé (la règle de même origine du navigateur, avant même la politique)', 'worker', 'https://exemple.invalid/w.js', 'refus');
await tryLoad('un worker depuis une adresse blob: est refusé (script-src ne nomme pas blob:)', 'worker', await page.evaluate(() => URL.createObjectURL(new Blob(['1'], { type: 'text/javascript' }))), 'worker-src');
{
  // La seconde balise : posée au démarrage par le jeton du faux Grist (https://grist.test), une seule fois par page, jamais pour une adresse mal formée.
  const narrowed = await page.evaluate(() => ({
    origin: CspNarrow.origin(),
    second: [...document.querySelectorAll('meta[data-pp-narrowed]')].map(meta => meta.getAttribute('content')),
    again: CspNarrow.toGristServer('https://autre.test'),
    badOnes: ['https://grist.test/;script-src *', 'https://*.test', 'http://grist.test', 'https://grist.test/chemin', 'https://u:p@grist.test', 'https://grist test', 'https://[::1]', '', null].map(origin => CspNarrow.toGristServer(origin)),
    count: document.querySelectorAll('meta[http-equiv="Content-Security-Policy"]').length,
  }));
  check('la seconde balise de politique est posée une seule fois, pour l\'origine du jeton (https://grist.test) : img-src et connect-src y remplacent https: par elle, le reste est repris tel quel',
    narrowed.origin === 'https://grist.test' && narrowed.second.length === 1 && narrowed.count === 2
    && narrowed.second[0] === "img-src 'self' data: blob: https://grist.test; connect-src 'self' https://grist.test " + FONT_DIRECTORIES.join(' '), narrowed);
  check('une autre origine ensuite n\'est pas ajoutée (l\'intersection de deux serveurs n\'en laisserait aucun), et aucune adresse mal formée n\'est prise (point-virgule, joker, http:, chemin, identifiant, blanc, crochets, vide)', narrowed.again === false && narrowed.badOnes.every(done => done === false), narrowed);
  // Sans la seconde balise (le jeton donne une adresse en http:), `https:` reste ouvert comme index.html l'écrit, et rien ne casse.
  const plain = await context.newPage();
  await plain.addInitScript(() => { window.__preSeedGristStub = (stub) => { stub.state.tokenBaseUrl = 'http://localhost/api/docs/doc1'; }; });
  await plain.goto(`${BASE}/index.html?gfs=0`, { waitUntil: 'load' });
  await plain.waitForFunction(() => typeof GristAPI !== 'undefined' && typeof CspNarrow !== 'undefined', null, { timeout: 60000 });
  const kept = await plain.evaluate(async () => { await GristAPI.getServerOrigin(); return { origin: CspNarrow.origin(), second: document.querySelectorAll('meta[data-pp-narrowed]').length }; });
  check('un jeton dont l\'adresse n\'est pas en https (http://localhost) ne pose rien : la politique reste celle d\'index.html', kept.origin === '' && kept.second === 0, kept);
  await plain.close();
}

const alive = await page.evaluate(() => Editor.getHTML());
check('le widget fonctionne encore après ces essais', /Bonjour la politique/.test(alive), alive.slice(0, 80));
check('aucune erreur de page (pageerror) pendant tout le parcours', pageErrors.length === 0, pageErrors);

// 3) Le vrai fichier d'API de Grist, tel que docs.getgrist.com le sert, dans une page qui ne porte que la politique : sans 'unsafe-eval', ses eval() sont refusés et l'objet grist reste
// vide. Un second essai sans 'unsafe-eval' le montre ; s'il réussissait, Grist n'aurait plus besoin de cette ouverture et la politique pourrait la retirer. Le fichier est récupéré par curl
// (qui suit le proxy de sortie de l'environnement) puis servi au navigateur à l'adresse réelle : ce que la page évalue est exactement ce que Grist envoie.
function fetchRealGristApi() {
  try { return execFileSync('curl', ['-sSfL', '-m', '60', 'https://docs.getgrist.com/grist-plugin-api.js'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }); } catch (e) { return String((e && e.message) || e).split('\n')[0]; }
}
// `withTheme` : ce que Grist envoie à chaque widget juste après `ready` (un message de l'échange avec le cadre parent, type 4 « Custom », champ `theme`). Le vrai fichier répond en posant sur la page une
// feuille `<style id="grist-theme">` (les variables `--grist-theme-*`) : c'est un style EN LIGNE, que seule la directive `style-src` peut laisser passer. Sans ce message la sonde ne le voit jamais.
const GRIST_THEME_MESSAGE = { mtype: 4, data: { theme: { appearance: 'light', name: 'GristLight', colors: { white: '#ffffff', text: '#262633', primary: '#16b378' } } } };
async function realGristApi(policyText, apiSource, withTheme = false) {
  const ctx = await browser.newContext();
  const probe = await ctx.newPage();
  await ctx.addInitScript(() => {
    window.__v = [];
    document.addEventListener('securitypolicyviolation', e => window.__v.push(e.effectiveDirective + ' ' + e.blockedURI), true);
  });
  await ctx.route('https://docs.getgrist.com/grist-plugin-api.js', route => route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: apiSource }));
  await ctx.route(`${BASE}/__sonde.html`, route => route.fulfill({
    status: 200, contentType: 'text/html; charset=utf-8',
    body: `<!doctype html><meta http-equiv="Content-Security-Policy" content="${policyText.replace(/"/g, '&quot;')}"><title>sonde</title><script src="https://docs.getgrist.com/grist-plugin-api.js"></script>`,
  }));
  await probe.goto(`${BASE}/__sonde.html`, { waitUntil: 'load' });
  if (withTheme) {
    await probe.evaluate(message => window.postMessage(message, '*'), GRIST_THEME_MESSAGE);
    await probe.waitForFunction(() => document.documentElement.getAttribute('data-grist-theme') === 'GristLight', null, { timeout: 5000 }).catch(() => {});
  }
  const out = await probe.evaluate(() => ({
    complete: typeof window.grist === 'object' && !!window.grist && ['ready', 'onRecord', 'docApi', 'getTable'].every(k => k in window.grist),
    themed: document.documentElement.getAttribute('data-grist-theme') === 'GristLight',
    violations: window.__v.slice(0, 3),
  }));
  await ctx.close();
  return out;
}
const gristApiSource = fetchRealGristApi();
if (!/var grist/.test(gristApiSource) || gristApiSource.length < 100000) skip('l\'API Grist réelle s\'évalue sous la politique', 'docs.getgrist.com injoignable : ' + gristApiSource.slice(0, 120));
else {
  const real = await realGristApi(policy, gristApiSource);
  check('l\'API Grist réelle (docs.getgrist.com/grist-plugin-api.js) s\'évalue sous la politique : l\'objet grist est complet, aucune violation', real.complete && real.violations.length === 0, real);
  // Le style de thème que Grist fait poser à chaque widget (04/12 : des lignes « style-src 'self' ... grist-plugin-api.js » dans la console d'Antoine n'étaient PAS de cette page, mais d'un cadre dont la
  // politique n'a que 'self' pour les styles ; ici, sous la politique d'index.html, le vrai fichier pose sa feuille sans une violation). Le second essai est le témoin : sans 'unsafe-inline' la même sonde voit la
  // violation `style-src-elem`, donc le premier ne passe pas faute de regarder.
  const themed = await realGristApi(policy, gristApiSource, true);
  check('l\'API Grist réelle pose sa feuille de thème (<style id="grist-theme">, un thème de Grist reçu) sous la politique : thème posé, aucune violation', themed.themed && themed.violations.length === 0, themed);
  const themedStrict = await realGristApi(policy.replace("style-src 'self' 'unsafe-inline'", "style-src 'self'"), gristApiSource, true);
  check('témoin : avec « style-src \'self\' » seul, la même sonde voit la violation style-src-elem (la sonde regarde bien)', themedStrict.violations.some(v => v.startsWith('style-src-elem')), themedStrict);
  const strict = await realGristApi(policy.replace(/\s*'unsafe-eval'/, ''), gristApiSource);
  if (strict.complete && strict.violations.length === 0) console.log('  info - l\'API Grist réelle n\'a plus besoin de \'unsafe-eval\' : la politique peut le retirer');
  else console.log('  info - sans \'unsafe-eval\' l\'API Grist réelle ne s\'évalue plus (' + (strict.violations[0] || 'objet grist incomplet') + ') : l\'ouverture reste nécessaire');
}

// 4) Dans un cadre comme celui d'un document Grist. Le bac à sable de Grist ne laisse que ce qu'il veut ; avec allow-same-origin le widget démarre en entier, sans (origine opaque) ses
// propres scripts doivent malgré tout se charger : 'self' vaut l'adresse de la page, pas son origine.
async function bootInFrame(sandbox, expectReady) {
  const host = await context.newPage();
  await host.route(`${BASE}/__cadre.html`, route => route.fulfill({
    status: 200, contentType: 'text/html; charset=utf-8',
    body: `<!doctype html><body style="margin:0"><iframe name="w" sandbox="${sandbox}" src="${BASE}/index.html" style="width:700px;height:400px;border:0"></iframe>`,
  }));
  await host.goto(`${BASE}/__cadre.html`, { waitUntil: 'load' });
  const frame = host.frame({ name: 'w' });
  let ready = false;
  try {
    await frame.waitForFunction(() => typeof EditorCore !== 'undefined' && EditorCore.getEditor && EditorCore.getEditor(), null, { timeout: expectReady ? 60000 : 20000 });
    ready = true;
  } catch { /* l'éditeur ne démarre pas */ }
  const seen = await frame.evaluate(() => window.__cspViolations.map(v => v.directive + ' ' + v.blocked)).catch(() => ['(cadre illisible)']);
  await host.close();
  return { ready, seen };
}
const SANDBOX_SAME_ORIGIN = 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads';
const sameOrigin = await bootInFrame(SANDBOX_SAME_ORIGIN, true);
check('dans un cadre à bac à sable avec allow-same-origin : l\'éditeur démarre, aucune violation', sameOrigin.ready && sameOrigin.seen.length === 0, sameOrigin);
const opaque = await bootInFrame('allow-scripts allow-forms allow-popups allow-modals allow-downloads', false);
check('dans un cadre à bac à sable sans allow-same-origin : aucun script du widget n\'est refusé', !opaque.seen.some(v => v.startsWith('script-src')), opaque);

// 7) Le mode CDN de GFS (consigne GFS 007). Une politique <meta> ne se desserre pas en route et GFS ne peut rien imposer à un sous-cadre : la politique de la page doit donc nommer elle-même l'adresse que GFS donne,
// celle de son catalogue, et rien d'autre pour le graphique. La source en mode CDN se charge avec son empreinte ; une fausse empreinte est refusée par le navigateur (preuve que l'extension la lui transmet) ; un autre
// fichier de jsDelivr est refusé par la politique, qui n'ouvre pas l'hôte en entier.
{
  const cdnPage = await context.newPage();
  await cdnPage.goto(`${BASE}/index.html?gfs=0`, { waitUntil: 'load' });
  await cdnPage.waitForFunction(() => typeof Extensions !== 'undefined' && typeof GfsLink !== 'undefined', null, { timeout: 60000 });
  const cdn = await cdnPage.evaluate(async (source) => {
    await GfsLink.ready;
    window.__gfsStub.mode = 'cdn'; window.__gfsStub.send();
    await Extensions.ensure('graphique');
    const out = { source: (Extensions.library('echarts') || {}).src || null };
    try { await ChartModule.ensureLibrary(); out.loaded = typeof window.echarts === 'object' && typeof window.echarts.init === 'function'; } catch (e) { out.loaded = false; out.error = String(e && e.message || e).slice(0, 140); }
    try { out.drawn = out.loaded ? /^data:image\/png/.test((await ChartModule.draw({ v: 2, type: 'bar', dimension: 'Mois', measure: 'Montant', aggFn: 'sum' }, source, 480, 300)).uri || '') : false; } catch (e) { out.drawn = false; out.error = String(e && e.message || e).slice(0, 140); }
    out.violations = window.__cspViolations.map(v => v.directive + ' ' + v.blocked);
    return out;
  }, CHART_SOURCE);
  check('mode CDN : la source d\'ECharts que GFS donne (l\'adresse du catalogue, sur jsDelivr) passe la politique de la page, qui la nomme, avec son empreinte : le graphique se dessine, aucune violation',
    cdn.source === ECHARTS_CDN && cdn.loaded === true && cdn.drawn === true && cdn.violations.length === 0, cdn);
  await cdnPage.close();

  // Une fausse empreinte (au bon format, pour que le navigateur la prenne en compte) : refusée, ECharts absent. Hors du miroir hors-ligne, qui neutralise la propriété `integrity` des scripts.
  if (!OFFLINE) {
    const wrongPage = await context.newPage();
    await wrongPage.goto(`${BASE}/index.html?gfs=0`, { waitUntil: 'load' });
    await wrongPage.waitForFunction(() => typeof Extensions !== 'undefined' && typeof GfsLink !== 'undefined', null, { timeout: 60000 });
    const wrong = await wrongPage.evaluate(async () => {
      await GfsLink.ready;
      const library = window.__gfsStub.library;
      window.__gfsStub.library = (id) => { const given = library(id); return given && { src: given.src, integrite: 'sha384-' + 'A'.repeat(64) }; };
      window.__gfsStub.mode = 'cdn'; window.__gfsStub.send();
      await Extensions.ensure('graphique');
      const out = {};
      try { await ChartModule.ensureLibrary(); out.rejected = false; } catch (e) { out.rejected = true; }
      out.echarts = typeof window.echarts;
      return out;
    });
    check('mode CDN : avec une fausse empreinte la source est refusée par le navigateur (l\'extension transmet bien l\'empreinte que GFS donne) : ECharts reste absent', wrong.rejected === true && wrong.echarts === 'undefined', wrong);
    await wrongPage.close();
  }

  // La politique ne laisse entrer, pour le graphique, que l'adresse exacte : une autre version du même paquet, un autre paquet de jsDelivr sont refusés par elle.
  const otherPage = await context.newPage();
  await otherPage.goto(`${BASE}/index.html?gfs=0`, { waitUntil: 'load' });
  await otherPage.waitForFunction(() => typeof ExportCommon !== 'undefined', null, { timeout: 60000 });
  const others = await otherPage.evaluate(async () => {
    const fakeHash = 'sha384-' + 'A'.repeat(64);
    const results = {};
    for (const [name, src] of [['autreVersion', 'https://cdn.jsdelivr.net/npm/echarts@6.0.0/dist/echarts.min.js'], ['autrePaquet', 'https://cdn.jsdelivr.net/npm/lodash@4.17.21/lodash.min.js']]) {
      try { await ExportCommon.loadScriptOnce({ src, integrity: fakeHash }); results[name] = 'chargé'; } catch (e) { results[name] = 'refusé'; }
    }
    results.violations = window.__cspViolations.map(v => v.directive + ' ' + v.blocked);
    return results;
  });
  check('mode CDN : une autre version d\'ECharts et un autre paquet de jsDelivr sont refusés par la politique de la page : seule l\'adresse exacte du catalogue de GFS y entre',
    others.autreVersion === 'refusé' && others.autrePaquet === 'refusé' && others.violations.length === 2 && others.violations.every(v => /^script-src/.test(v)), others);
  await otherPage.close();
}

await context.close();
await browser.close(); server.close();
console.log(`\n${total - failures}/${total} passés`); process.exit(failures ? 1 : 0);
