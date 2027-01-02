// La page de test des scripts « GFS » (verify-gfs-open.mjs, verify-gfs-frame.mjs) : le vrai widget (index.html servi tel quel, faux Grist de dev-tests/grist-stub.js semé AVANT l'init) à 700x400, seul
// (adresse sans `gfs=`) ou hébergé (`?gfs=0` et un GFS simulé par dev-tests/gfs-stub.js), avec le miroir hors ligne des CDN (dev-tests/offline-deps.sh), un compte des vérifications et la ligne
// finale « N/N passés » que le lanceur (dev-tests/run-headless.mjs) lit. Même régénération du harnais et même miroir que dev-tests/verify-template-startup-mouse.mjs.
//   const t = await start({ port });  const { page, app } = await t.openPage({ hosted, stub, seed, lang, colorScheme, init, framed, before });  t.check(nom, vrai, notes);  await t.finish();
import { createServer } from 'node:http';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, resolve, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';

export const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const OVERLAY = process.env.PP_SITE_OVERLAY ? resolve(process.env.PP_SITE_OVERLAY) : '';
export const overlayServed = new Set();
// `delaiMs` : retient la réponse du premier fichier assemblé (js/assemblage-01.js) : la page a plus d'une seconde quand il s'exécute, comme sur un vrai réseau (dev-tests/verify-assemblage.mjs : le rapport de
// fluidité, js/perf-trace.js, ne lit les autres modules qu'après une seconde de page, et c'est ce que le banc rapide ne montrait pas).
export const serveur = { delaiMs: 0, fichier: /\/js\/assemblage-01\.js$/ };
export const WIDTH = 700;
export const HEIGHT = 400;
// Les drapeaux du cadre où GFS fait tourner chaque app (consigne 011, cahier de GFS section 2) : pas d'`allow-same-origin`, donc une origine « nulle » pour l'app.
export const ISOLATED_SANDBOX = 'allow-scripts allow-forms allow-popups allow-modals allow-downloads';
const CACHE = join(ROOT, 'dev-tests', '.offline-cache');
const GFS_STUB = join(ROOT, 'dev-tests', 'gfs-stub.js');
// Le fichier « pdfjs » de la lecture de PDF (consigne GFS 040) tel que GFS le sert : à l'adresse de la page, avec l'en-tête CORS qu'exige un sous-cadre à origine opaque (celui de GFS). Construit par `bash dev-tests/offline-deps.sh`
// (dev-tests/.offline-cache/pdfjs-gfs.json) ; `pdfjsLibrary()` rend ce que GFS donne dans `bibliotheques.pdfjs` (null quand le fichier n'est pas construit).
export const PDFJS_PATH = '/vendor/pdfjs/1.0.0/pdfjs.js';
const PDFJS_FILE = join(CACHE, 'pdfjs', 'pdfjs.js');
export function pdfjsLibrary() {
  if (!existsSync(PDFJS_FILE)) return null;
  return { src: PDFJS_PATH, integrite: 'sha384-' + createHash('sha384').update(readFileSync(PDFJS_FILE)).digest('base64'), forme: 'module' };
}
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
};

// Les modèles de départ des scripts GFS : 1 « Départ A » (★), 2 « Départ B », 3 « Départ C », 4 « Départ E » (email), 5 « Départ M » (macro-modèle, page de garde = B), 6 « Futur » (une
// présentation, sans page à elle : elle ne s'ouvre que si GFS active l'extension « diapositives », sinon la garde « type inconnu » de la consigne 002 la laisse fermée). Une table `PpDepart` (Nom, Statut) pour les règles de ligne ; `record` : la ligne reçue dès l'abonnement de js/main.js.
export const seedModels = ({ options = null, record = null } = {}) => `
  const m = stub.state.rows.Publipostage_Modeles;
  m.TypeModele = [];
  const add = (id, nom, html, def, type) => { m.id.push(id); m.Nom.push(nom); m.Contenu.push(html); m.NomFichierPDF.push(''); m.HeaderFooter.push(''); m.DateModif.push(1790000000); m.Margins.push(''); m.EstParDefaut.push(def); m.TypeModele.push(type || 'document'); };
  add(1, 'Départ A défaut', '<p>Contenu A</p>', true, 'document');
  add(2, 'Départ B', '<p>Contenu B</p>', false, 'document');
  add(3, 'Départ C', '<p>Contenu C</p>', false, 'document');
  add(4, 'Départ E email', '<p>Contenu E</p>', false, 'email');
  add(5, 'Départ M macro', JSON.stringify({ slots: [{ type: 'fixed', modeleId: 2 }] }), false, 'macro');
  add(6, 'Futur', '<p>Contenu futur</p>', false, 'presentation');
  stub.state.nextRowId.Publipostage_Modeles = 7;
  stub.setVariables('PpDepart', { Nom: 'Text', Statut: 'Choice' }, { Statut: ['Urgent', 'Autre'] });
  stub.state.options = ${JSON.stringify(options)};
  ${record ? `
  const rec = ${JSON.stringify(record)};
  stub.state.recordCallbacks = Object.assign([], { push(entry) { Array.prototype.push.call(this, entry); entry.cb(rec, { tableId: 'PpDepart' }); return this.length; } });
  ` : ''}
`;

// `popupBlocker` : le bloqueur de fenêtres de Chromium reste allumé (Playwright l'éteint par défaut, `--disable-popup-blocking`, et son « headless shell » n'en a pas du tout : il faut le Chromium complet, en nouveau mode
// sans écran, `channel: 'chromium'`) ; une fenêtre n'y est ouverte que dans un geste vrai (clic, touche) vieux de moins de 5 s. Pour les scripts qui ouvrent la fenêtre du diaporama (verify-slides-window.mjs) : sans lui,
// un `window.open` trop tardif passerait sans qu'aucun essai le voie. Attention : `page.evaluate` de Playwright compte peut-être lui-même pour un geste (`userGesture` du protocole) ; pour mesurer le délai, ne rien
// évaluer dans la page entre le clic et l'attente.
// `scrollbars` : les barres de défilement restent visibles et prennent leur largeur (Playwright lance Chromium avec `--hide-scrollbars`, qui les ôte) ; c'est ce que voit une personne dont le système les a classiques
// (Windows, Linux) : le contenu qui entre dans un conteneur de la Lecture lui retire de la largeur, donc change le facteur d'ajustement de la page (dev-tests/verify-reader-entry.mjs).
export async function start({ name, port, popupBlocker = false, scrollbars = false }) {
  // Avec PP_SITE_OVERLAY, la page de test est celle de l'arbre PUBLIÉ quand il porte son index.html (la publication assemblée : outils/assembler-publication.mjs, dev-tests/verify-assemblage.mjs) ; sinon celle du dépôt.
  const html = await readFile(join(OVERLAY && existsSync(join(OVERLAY, 'index.html')) ? OVERLAY : ROOT, 'index.html'), 'utf8');
  await writeFile(join(ROOT, '_test-harness.html'), html.replace('<script src="https://docs.getgrist.com/grist-plugin-api.js"></script>', '<script src="dev-tests/grist-stub.js"></script>'));
  const server = createServer(async (req, res) => {
    try {
      const urlPath = decodeURIComponent(req.url.split('?')[0]);
      if (urlPath === PDFJS_PATH && existsSync(PDFJS_FILE)) {
        res.writeHead(200, { 'Content-Type': MIME['.js'], 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
        res.end(await readFile(PDFJS_FILE));
        return;
      }
      if (serveur.delaiMs && serveur.fichier.test(urlPath)) await new Promise(resolve => setTimeout(resolve, serveur.delaiMs));
      const relative = normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
      let filePath = join(ROOT, relative);
      if (!filePath.startsWith(ROOT)) { res.writeHead(403).end(); return; }
      // PP_SITE_OVERLAY : un dossier qui porte, pour js/, extensions/ et css/, les fichiers SANS commentaires (outils/alleger-publication.mjs) : ce que la page y trouve passe avant ceux du dépôt. Pour
      // vérifier que l'app démarre et marche depuis ce qu'on publierait (dev-tests/verify-allegement.mjs), sans copier les 400 Mo du dépôt.
      if (OVERLAY && !/^[/\\]_test-harness\.html$/.test(relative)) { const over = join(OVERLAY, relative); if (over.startsWith(OVERLAY) && existsSync(over) && !(await stat(over)).isDirectory()) { filePath = over; overlayServed.add(relative); } }
      const info = await stat(filePath);
      const target = info.isDirectory() ? join(filePath, 'index.html') : filePath;
      // Le kit de Grist Factory (kit/, consigne 041 de GFS) et la copie figée de l'éditeur (vendor/editeur/, consigne 066) : des modules ES que l'app importe par import() ; un cadre à origine opaque (ISOLATED_SANDBOX) n'en lit un que si l'hôte répond avec cet en-tête, que GitHub Pages met sur tous ses fichiers.
      const headers = { 'Content-Type': MIME[extname(target)] || 'application/octet-stream', 'Cache-Control': 'no-store' };
      // GitHub Pages envoie `Access-Control-Allow-Origin: *` pour tout fichier : les feuilles de css/ se relisent (fetch) depuis un cadre isolé (la police Roboto de extensions/diapositives/slide-raster.js). Le catalogue de la galerie (templates-gallery/) aussi : `fabriquer` (js/gfs-fabricate.js) le lit dans le cadre caché de GFS.
      if (urlPath.startsWith('/kit/') || urlPath.startsWith('/vendor/') || urlPath.startsWith('/css/') || urlPath.startsWith('/templates-gallery/')) headers['Access-Control-Allow-Origin'] = '*';
      res.writeHead(200, headers);
      res.end(await readFile(target));
    } catch { res.writeHead(404).end('not found'); }
  });
  await new Promise((ok, ko) => server.listen(port, '127.0.0.1', ok).on('error', ko));
  const base = `http://127.0.0.1:${port}`;

  const offline = existsSync(join(CACHE, 'umd'));
  const umdRoutes = offline ? [
    [/^https:\/\/cdn\.jsdelivr\.net\/npm\/pdfmake@[\d.]+\/build\/pdfmake\.min\.js$/, 'umd/pdfmake.min.js'],
    [/^https:\/\/cdn\.jsdelivr\.net\/npm\/pdfmake@[\d.]+\/build\/vfs_fonts\.js$/, 'umd/vfs_fonts.min.js'],
    [/^https:\/\/cdn\.jsdelivr\.net\/npm\/pdfjs-dist@[\d.]+\/build\/pdf\.min\.js$/, 'umd/pdf.min.js'],
    [/^https:\/\/cdn\.jsdelivr\.net\/npm\/pdfjs-dist@[\d.]+\/build\/pdf\.worker\.min\.js$/, 'umd/pdf.worker.min.js'],
    [/^https:\/\/cdn\.jsdelivr\.net\/npm\/jszip@[\d.]+\/dist\/jszip\.min\.js$/, 'umd/jszip.min.js'],
    [/^https:\/\/cdn\.jsdelivr\.net\/npm\/docx@(?:(?!charts\.iife\.js).)*$/, 'umd/docx.iife.js'],
    // Les graphiques natifs de Word (lot 3 des graphiques créés) : le second fichier de la même version de docx, qui lit le global `docx` du premier (sans lui, l'export garde l'image du graphique).
    ...(existsSync(join(CACHE, 'umd/docx-charts.iife.js')) ? [[/^https:\/\/cdn\.jsdelivr\.net\/npm\/docx@[\d.]+\/dist\/charts\.iife\.js$/, 'umd/docx-charts.iife.js']] : []),
    // ECharts 6.1.0 (le graphique créé) : le paquet que GFS donne, détourné vers le miroir quand il est construit (dev-tests/offline-deps.sh).
    ...(existsSync(join(CACHE, 'umd/echarts.min.js')) ? [[/^https:\/\/cdn\.jsdelivr\.net\/npm\/echarts@[\d.]+\/dist\/echarts\.min\.js$/, 'umd/echarts.min.js']] : []),
  ] : [];
  if (!offline) console.log(`[${name}] miroir hors-ligne absent (dev-tests/offline-deps.sh) - les CDN seront appelés en direct.`);
  const require = createRequire(import.meta.url);
  const { chromium } = require('/opt/node22/lib/node_modules/playwright');
  const kept = [].concat(popupBlocker ? ['--disable-popup-blocking'] : [], scrollbars ? ['--hide-scrollbars'] : []);
  const browser = await chromium.launch(Object.assign({ args: ['--no-sandbox', '--font-render-hinting=none'] }, popupBlocker ? { channel: 'chromium' } : {}, kept.length ? { ignoreDefaultArgs: kept } : {}));

  let total = 0, failures = 0;
  const pageErrors = [];
  function check(label, pass, notes) {
    total++;
    if (pass) console.log('  ok   - ' + label);
    else { failures++; console.log('  FAIL - ' + label + (notes !== undefined ? ' (' + JSON.stringify(notes) + ')' : '')); }
  }

  // Ouvre le widget. `hosted` : `?gfs=0` et le GFS simulé ; `stub` : ce qu'on y règle avant le chargement (ouverture, ignoreContext…) ; `seed` : le faux Grist (seedModels) ; `init` : un script de plus posé avant
  // ceux de la page ; `search` : de quoi allonger l'adresse ; `ready` faux : ne pas attendre « Widget prêt. » (un démarrage qu'on observe). Rend la page, ce qu'elle a demandé au réseau et les boîtes natives
  // ouvertes (aucune ne doit l'être). `framed` (vrai, ou { sandbox, csp }) : l'app est dans un <iframe> sans `allow-same-origin` (ISOLATED_SANDBOX par défaut), comme chez GFS, que porte une page PARENTE qui joue GFS
  // (dev-tests/gfs-stub.js en mode parent ; `csp` : la politique de sécurité de cette page, comme le `frame-src 'self'` de GFS, que les tests font respecter avec `bypassCSP: false`) ; la page rendue est alors la page parente, `app` le cadre de l'app (`app` est la page elle-même quand l'app n'est pas encadrée), et la langue du navigateur
  // remplace le stockage local, que le cadre refuse. `stub.langue` ('fr' | 'en', consigne 019) : la langue de GFS, que le contexte rend et que l'adresse porte (`language=`) à la création du cadre, comme GFS ; un `search`
  // qui nomme `language=` la remplace dans l'adresse seulement (l'adresse d'un cadre dont GFS a changé la langue depuis sa création). `hash` : le fragment qui termine l'adresse de l'app (`#pp-open=…&pp-lang=…`, ce que
  // l'app s'est laissé en se rechargeant elle-même). `popups` : la fenêtre à part du diaporama (extensions/diapositives/present.html) s'ouvre pour de bon ; faux (par défaut), le navigateur de l'essai la
  // refuse (`window.open` rend null, comme un bloqueur de fenêtres) et le diaporama se joue dans le panneau, ce que la plupart des scripts mesurent. `before(page, context)` : appelée une fois la page créée et AVANT toute adresse chargée,
  // pour ce qui doit être en place au premier chargement (une route qui coupe un fichier du kit, un écouteur de console).
  async function openPage({ hosted = true, stub = null, seed = '', lang = 'fr', colorScheme = 'light', init = '', search = '', hash = '', ready = true, width = WIDTH, height = HEIGHT, storage = null, framed = null, bypassCSP = true, popups = false, before = null, realIntegrity = false } = {}) {
    const context = await browser.newContext(Object.assign({ bypassCSP, viewport: { width, height }, colorScheme }, framed ? { locale: lang === 'en' ? 'en-US' : 'fr-FR' } : {}));
    const page = await context.newPage();
    if (before) await before(page, context);
    const requests = [];
    const natives = [];
    page.on('request', request => requests.push(request.url()));
    page.on('dialog', async d => { natives.push(d.type() + ' : ' + d.message()); await d.dismiss(); });
    page.on('pageerror', e => { pageErrors.push(e.message); console.log('[pageerror]', e.message); });
    if (offline) {
      for (const [re, rel] of umdRoutes) {
        await page.route(re, async route => route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', headers: { 'Access-Control-Allow-Origin': '*' }, body: await readFile(join(CACHE, rel), 'utf8') }));
      }
      // L'empreinte (SRI) d'un script est ignorée : le miroir n'a pas les octets exacts de tous les fichiers des CDN (les paquets reminifiés, les versions plus récentes). `realIntegrity` la garde VRAIE pour un script qui ne vient
      // pas d'un CDN (la copie figée de GFS, que le test sert lui-même : une fausse empreinte y est refusée par le navigateur, comme chez une personne) ; celle des CDN reste ignorée, sauf `realIntegrity: 'tout'` (consigne 108 : un
      // CDN qui rend d'autres octets que ceux que l'empreinte nomme, que le navigateur refuse pour de bon). `window.__integrity` garde chaque empreinte demandée ({ src, integrity, enforced }) : de quoi lire, dans un essai, quelle
      // empreinte l'app a posée sur quel fichier.
      await page.addInitScript((real) => {
        const native = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, 'integrity');
        window.__integrity = [];
        Object.defineProperty(HTMLScriptElement.prototype, 'integrity', {
          configurable: true,
          get() { return real ? native.get.call(this) : ''; },
          set(value) {
            const enforced = real && (real === 'tout' || !/^https:\/\/cdn\.jsdelivr\.net\//.test(this.src));
            window.__integrity.push({ src: this.src, integrity: String(value), enforced });
            if (enforced) native.set.call(this, value);
          },
        });
      }, realIntegrity);
      await page.route('**://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
      await page.route('**://fonts.gstatic.com/**', route => route.fulfill({ status: 200, body: '' }));
    }
    // La langue (et le reste du stockage local) est lue avant tout autre script, comme chez une personne qui l'a choisie dans Réglages.
    await page.addInitScript(({ language, extra }) => { try { localStorage.setItem('pp_lang', language); Object.keys(extra || {}).forEach(k => localStorage.setItem(k, extra[k])); } catch (e) { /* stockage indisponible */ } }, { language: lang, extra: storage });
    await page.addInitScript(`window.__preSeedGristStub = (stub) => { ${seed} };`);
    if (!popups) await page.addInitScript(() => { const open = window.open; window.open = function (url) { return /present\.html/.test(String(url)) ? null : open.apply(this, arguments); }; });
    if (hosted && !framed) {
      await page.addInitScript({ path: GFS_STUB });
      if (stub) await page.addInitScript(`Object.assign(window.__gfsStub, ${JSON.stringify(stub)});`);
    }
    if (init) await page.addInitScript(init);
    const gfsLanguage = stub && stub.langue && !/(^|&)language=/.test(search) ? '&language=' + stub.langue : '';
    let app = page;
    if (framed) {
      const sandbox = typeof framed === 'object' && framed.sandbox ? framed.sandbox : ISOLATED_SANDBOX;
      // `framed: { allow }` : la politique de permissions que l'hôte donne au cadre (attribut `allow`). Le Chromium de ce banc refuse `focus()` à un cadre d'une AUTRE origine qui n'a reçu aucun geste (sans elle, après `focus()`,
      // `document.hasFocus()` reste faux et `activeElement` est le `<body>`), sauf `allow="focus-without-user-activation"` : une fenêtre qui s'ouvre toute seule (les nouveautés) n'y prend le clavier que si l'hôte le permet
      // (verify-whats-new-first.mjs, sections 7 et 9).
      const allow = typeof framed === 'object' && framed.allow ? ` allow="${framed.allow}"` : '';
      const parent = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#888">`
        + `<script>window.__gfsStubParent = 'app';</script><script src="/dev-tests/gfs-stub.js"></script>`
        + `<script>${stub ? `Object.assign(window.__gfsStub, ${JSON.stringify(stub)});` : ''}</script>`
        + `<iframe name="app" sandbox="${sandbox}"${allow} src="/_test-harness.html?gfs=0${gfsLanguage}${search}${hash}" style="display:block;width:${width}px;height:${height}px;border:0"></iframe>`;
      const headers = typeof framed === 'object' && framed.csp ? { 'Content-Security-Policy': framed.csp } : {};
      await page.route(`${base}/__parent.html`, route => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', headers, body: parent }));
      await page.goto(`${base}/__parent.html`, { waitUntil: 'load' });
      app = page.frame({ name: 'app' });
    } else {
      await page.goto(`${base}/_test-harness.html${hosted ? '?gfs=0' + gfsLanguage : ''}${search}${hash}`, { waitUntil: 'load' });
    }
    if (ready) {
      await app.waitForFunction(() => typeof EditorCore !== 'undefined' && EditorCore.getEditor && EditorCore.getEditor(), null, { timeout: 60000 });
      // Un document neuf que personne n'a touché ne dit rien dans le coin d'état (consigne GFS 120 : plus de phrase « non enregistré », sa ligne naît au premier geste) : le démarrage est alors fini quand l'écran d'attente s'en va
      // (`FirstContact.ready` le retire et « Widget prêt. » se pose dans la même tâche, un appel de GFS qui ouvre un document vierge la vide ensuite).
      await app.waitForFunction(() => {
        const el = document.getElementById('status-msg');
        if (!el) return false;
        if (/prêt|ready|ouvert|opened|non enregistré|not saved/i.test(el.textContent || '')) return true;
        return !document.documentElement.classList.contains('pp-opening') && typeof Templates !== 'undefined' && Templates.getCurrentId() == null && !(el.textContent || '').trim();
      }, null, { timeout: 90000 });
    }
    return { page, app, requests, natives, context };
  }

  async function finish() {
    check('aucune erreur de page (pageerror) pendant tout le parcours', pageErrors.length === 0, pageErrors);
    await browser.close();
    server.close();
    console.log(`\n${total - failures}/${total} passés`);
    process.exit(failures ? 1 : 0);
  }

  return { check, openPage, finish, browser, base };
}

// Les fichiers que le registre des extensions (js/extensions.js) fait charger pour `id`, à la version du registre : ['extensions/<id>/<fichier>?v=<version>', ...], triés. Lus dans la source
// du registre, pour qu'un test de « chaque fichier arrive une fois, à la bonne version » ne change pas avec chaque version ni chaque fichier ajouté.
export function registryFiles(id) {
  const source = readFileSync(join(ROOT, 'js', 'extensions.js'), 'utf8');
  let start = source.indexOf('\n    ' + id + ': {');
  if (start < 0) start = source.indexOf("\n    '" + id + "': {");   // un identifiant à tiret s'écrit entre apostrophes
  if (start < 0) throw new Error('extension absente du registre : ' + id);
  const block = source.slice(start, source.indexOf('\n    },', start));
  const version = /version: '([^']+)'/.exec(block)[1];
  const names = key => Array.from(new RegExp(key + ': \\[([^\\]]*)\\]').exec(block)[1].matchAll(/'([^']+)'/g)).map(m => m[1]);
  return names('scripts').concat(names('styles')).map(file => 'extensions/' + id + '/' + file + '?v=' + version).sort();
}

// Le menu « Objets » de la barre d'outils du haut (js/objects-menu.js) à la vraie souris. Il était sous les miniatures de la bande (demande du 22/10 : dans la barre, comme le reste du contenu) :
// les essais qui posaient un cadre, une forme ou une ligne en cliquant ce bouton-là passent tous par ces trois gestes. La souris vient de la gauche sur le bouton, le menu s'ouvre au survol, elle
// descend tout droit dedans (le survol ne tient que par le pont que le groupe garde sous le bouton : `hoverRow` de dev-tests/load-lib.mjs coupe à travers le vide quand le menu a glissé de côté,
// ce que fait la grille de huit colonnes) puis va sur la ligne ou l'icône `[data-action="<id>"]` (textFrame, shape:<sorte>, line:plain|arrow|double) ; `chooseObject` y clique et laisse la souris là.
export const OBJECTS_BUTTON = '#v2-btn-objects';
export const OBJECTS_MENU = '#v2-objects-flyout';
export const objectRow = id => `${OBJECTS_MENU} [data-action="${id}"]`;
const pause = ms => new Promise(r => setTimeout(r, ms));
const boxOf = (page, selector) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
}, selector);
// La souris vient de la gauche sur le bouton et s'y arrête : le menu s'ouvre au survol, sans qu'elle descende dedans.
export async function hoverObjectsButton(page) {
  const button = await boxOf(page, OBJECTS_BUTTON);
  if (!button || !button.width) throw new Error('bouton « Objets » introuvable ou masqué');
  await page.mouse.move(button.x - 25, button.y);
  await page.mouse.move(button.x, button.y, { steps: 4 });
  await pause(300);
  return button;
}
// L'onglet des formes qui montre `id` quand ce n'est pas celui ouvert ('' sinon) : la souris le clique d'abord, le menu reste ouvert.
export const objectTab = id => `${OBJECTS_MENU} [data-tab="${id}"]`;
const hiddenTabOf = (page, id) => page.evaluate((sel) => {
  const panel = document.querySelector(sel) && document.querySelector(sel).closest('[data-tab-panel]');
  return panel && panel.hidden ? panel.dataset.tabPanel : '';
}, objectRow(id));
export async function hoverObject(page, id) {
  const button = await hoverObjectsButton(page);
  const menu = await boxOf(page, OBJECTS_MENU);
  if (!menu || !menu.width) throw new Error('menu « Objets » introuvable ou masqué');
  const x = Math.min(Math.max(button.x, menu.left + 8), menu.right - 8);
  await page.mouse.move(x, menu.top + 8, { steps: 4 });
  const tabId = await hiddenTabOf(page, id);
  if (tabId) {
    const tab = await boxOf(page, objectTab(tabId));
    if (!tab || !tab.width) throw new Error('onglet du menu « Objets » introuvable : ' + tabId);
    await page.mouse.move(tab.x, tab.y, { steps: 6 });
    await page.mouse.click(tab.x, tab.y);
    await pause(150);
  }
  const row = await boxOf(page, objectRow(id));
  if (!row || !row.width) throw new Error('ligne du menu « Objets » introuvable ou masquée : ' + id);
  await page.mouse.move(row.x, row.y, { steps: 6 });
  await pause(120);
  return row;
}
export async function chooseObject(page, id) {
  const row = await hoverObject(page, id);
  await page.mouse.click(row.x, row.y);
  await pause(250);
  return row;
}

// Le rapport de contraste WCAG du texte d'un élément sur son fond réel (les fonds transparents des ancêtres sont composés jusqu'au premier opaque).
export const contrastOf = (page, selector) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  if (!el) return null;
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(s => parseFloat(s)); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lumin = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const mix = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
  const layers = [];
  for (let n = el; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; } }
  let base = { r: 255, g: 255, b: 255, a: 1 };
  for (const c of layers.reverse()) base = mix(c, base);
  let fg = parse(getComputedStyle(el).color);
  if (fg.a < 1) fg = mix(fg, base);
  const a = lumin(fg), b = lumin(base);
  return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100;
}, selector);

// Lâcher une miniature glissée (la bande de gauche ou la vue d'ensemble) se fait en deux temps (extensions/diapositives/slide-strip.js : dropAfterPaint ; demande du 09/11 : « glisser déposer une slide pour
// changer l'ordre freeze encore plusieurs secondes quand on relâche la souris ») : la rangée ou la carte se pose d'abord à sa place, le navigateur peint une image, puis le texte change. Ces trois fonctions le
// observent. `kind` : 'strip' (les rangées de la bande) ou 'grid' (les cartes de la grille).
const LISTS = {
  strip: { list: '.pp-slide-list', item: 'pp-slide-row', head: 'pp-slide-section', num: 'pp-slide-num' },
  grid: { list: '.pp-ov-grid', item: 'pp-ov-card', head: 'pp-ov-section', num: 'pp-ov-num' },
};
// Marque chaque rangée ou carte de son rang d'avant (data-test-mark) : le navigateur la garde d'un geste à l'autre, on la retrouve à sa nouvelle place.
export const markItems = (app, kind) => app.evaluate((k) => {
  document.querySelectorAll(k.list + ' > .' + k.item).forEach((el, i) => { el.dataset.testMark = String(i); });
}, LISTS[kind]);
// La liste telle qu'elle est maintenant : `order` (la marque de chaque rangée ou carte, « H » pour un titre de section, dans l'ordre où le navigateur les montre), `texts` (le début du texte de chaque miniature
// copiée, « H » pour un titre) et `nums` (les numéros affichés).
export const listNow = (app, kind) => app.evaluate((k) => {
  const list = document.querySelector(k.list);
  const kids = Array.from(list.children).filter(el => el.classList.contains(k.item) || el.classList.contains(k.head));
  const isItem = el => el.classList.contains(k.item);
  return {
    order: kids.map(el => (isItem(el) ? el.dataset.testMark || '?' : 'H')),
    texts: kids.map(el => (isItem(el) ? ((el.querySelector('.pp-slide-page') || {}).textContent || '').replace(/\s+/g, ' ').trim().slice(0, 12) : 'H')),
    nums: kids.filter(isItem).map(el => (el.querySelector('.' + k.num) || {}).textContent),
  };
}, LISTS[kind]);
// À lancer avant le relâchement. Quand la liste reçoit une rangée ou une carte, note la liste telle qu'elle est alors (`order`, `texts`, `nums` : comme `listNow`), et dans quel ordre la liste (`items`) et le texte
// (`doc`) ont changé ; `frames` : combien d'images le navigateur a eu l'occasion de peindre entre les deux.
export const watchLanding = (app, kind) => app.evaluate((k) => {
  const ed = EditorCore.getEditor();
  const doc0 = ed.state.doc;
  const list = document.querySelector(k.list);
  const seen = window.__landing = { n: 0, items: 0, doc: 0, frames: 0, order: [], texts: [], nums: [] };
  const observer = new MutationObserver((records) => {
    if (seen.items || !records.some(r => Array.from(r.addedNodes).some(node => node.classList && node.classList.contains(k.item)))) return;
    seen.items = ++seen.n;
    observer.disconnect();
    const kids = Array.from(list.children).filter(el => el.classList.contains(k.item) || el.classList.contains(k.head));
    const isItem = el => el.classList.contains(k.item);
    seen.order = kids.map(el => (isItem(el) ? el.dataset.testMark || '?' : 'H'));
    seen.texts = kids.map(el => (isItem(el) ? ((el.querySelector('.pp-slide-page') || {}).textContent || '').replace(/\s+/g, ' ').trim().slice(0, 12) : 'H'));
    seen.nums = kids.filter(isItem).map(el => (el.querySelector('.' + k.num) || {}).textContent);
    const count = () => { if (seen.doc) return; seen.frames += 1; requestAnimationFrame(count); };
    requestAnimationFrame(count);
  });
  observer.observe(list, { childList: true });
  const onTransaction = () => { if (ed.state.doc !== doc0 && !seen.doc) { seen.doc = ++seen.n; ed.off('transaction', onTransaction); } };
  ed.on('transaction', onTransaction);
}, LISTS[kind]);
export const landing = app => app.evaluate(() => ({ ...window.__landing }));
// Posée d'abord, texte ensuite, une image peinte entre les deux.
export const landedFirst = seen => seen.items > 0 && seen.doc > 0 && seen.items < seen.doc && seen.frames >= 1;
