#!/usr/bin/env node
// Sortir du lien après un collage (03/12 : « quand je colle un lien et que je fais espace après, on reste sur le lien »). La marque `link` de TipTap est « inclusive » (la frappe au bout d'un
// lien l'allonge) et sa règle de collage ne lui retire la marque en attente que si le texte collé ne finit pas sur le lien : une adresse collée seule, ou un lien copié d'une page web, laissait
// l'espace puis le texte tapé derrière DANS le lien. `exitLinkAfterPaste` de js/link-dialog.js retire la marque aux marques en attente du curseur. Dev-tests/scenarios-paste-link-exit.js (groupe
// « pasteLinkExit ») vérifie ce que le collage écrit avec des évènements `paste` synthétiques ; ici tout est vrai : le VRAI presse-papiers de Chromium (une adresse en texte brut comme celle de la
// barre d'adresse ; un lien HTML comme celui d'une page web), le VRAI clic au bout d'une ligne, le VRAI Ctrl+V et le VRAI clavier (Espace, puis des lettres), à la taille du panneau Grist
// (~700x400), en clair et en sombre :
//   - le lien garde exactement son adresse (ou son texte) : l'espace et ce qui suit sont du texte simple, sans l'aspect d'un lien (couleur et soulignement) ;
//   - même chose au milieu d'une ligne, et avec le gras du curseur (la frappe reste en gras) ;
//   - un collage au milieu d'un lien existant reste dans le lien ;
//   - un seul Ctrl+Z défait le collage, Ctrl+Maj+Z le rend ;
//   - une adresse tapée (sans collage) devient toujours un lien à l'espace, et le texte tapé après reste hors du lien.
// Captures facultatives : PASTE_LINK_EXIT_SHOTS=<dossier> (une image par parcours, le texte de la ligne en gros plan).
// Lancé par run-headless.mjs (groupe Node « pasteLinkExitMouse », cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-paste-link-exit-mouse.mjs
import { createServer } from 'node:http';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, resolve, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const CACHE = join(ROOT, 'dev-tests', '.offline-cache');
const PORT = Number(process.env.PASTE_LINK_EXIT_MOUSE_PORT || 8974);
const WIDTH = 700;
const HEIGHT = 400;

// Même régénération du harnais et même miroir hors-ligne que dev-tests/verify-grid-import-mouse.mjs.
async function regenerateHarness() {
  const html = await readFile(join(ROOT, 'index.html'), 'utf8');
  const stubbed = html.replace(
    '<script src="https://docs.getgrist.com/grist-plugin-api.js"></script>',
    '<script src="dev-tests/grist-stub.js"></script>'
  );
  await writeFile(join(ROOT, '_test-harness.html'), stubbed);
}
await regenerateHarness();

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
};
const server = createServer(async (req, res) => {
  try {
    const urlPath = decodeURIComponent(req.url.split('?')[0]);
    const filePath = join(ROOT, normalize(urlPath).replace(/^(\.\.[/\\])+/, ''));
    if (!filePath.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    const info = await stat(filePath);
    const target = info.isDirectory() ? join(filePath, 'index.html') : filePath;
    const body = await readFile(target);
    res.writeHead(200, { 'Content-Type': MIME[extname(target)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  } catch { res.writeHead(404).end('not found'); }
});
await new Promise((ok, ko) => server.listen(PORT, '127.0.0.1', ok).on('error', ko));
const BASE = `http://127.0.0.1:${PORT}`;

const OFFLINE = existsSync(join(CACHE, 'umd'));
const UMD_ROUTES = OFFLINE ? [
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/pdfmake@[\d.]+\/build\/pdfmake\.min\.js$/, 'umd/pdfmake.min.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/pdfmake@[\d.]+\/build\/vfs_fonts\.js$/, 'umd/vfs_fonts.min.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/pdfjs-dist@[\d.]+\/build\/pdf\.min\.js$/, 'umd/pdf.min.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/pdfjs-dist@[\d.]+\/build\/pdf\.worker\.min\.js$/, 'umd/pdf.worker.min.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/jszip@[\d.]+\/dist\/jszip\.min\.js$/, 'umd/jszip.min.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/pdf-lib@[\d.]+\/dist\/pdf-lib\.min\.js$/, 'umd/pdf-lib.min.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/docx@.*$/, 'umd/docx.iife.js'],
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/exceljs@[\d.]+\/dist\/exceljs\.min\.js$/, 'umd/exceljs.min.js'],
].filter(([, rel]) => rel !== 'umd/exceljs.min.js' || existsSync(join(CACHE, rel))) : [];
if (!OFFLINE) console.log('[verify-paste-link-exit-mouse] miroir hors-ligne absent (dev-tests/offline-deps.sh) - les CDN seront appelés en direct.');

const require = createRequire(import.meta.url);
const { chromium } = require('/opt/node22/lib/node_modules/playwright');

let total = 0, failures = 0;
function check(name, pass, notes) {
  total++;
  if (pass) console.log('  ok   - ' + name);
  else { failures++; console.log('  FAIL - ' + name + (notes !== undefined ? ' (' + JSON.stringify(notes) + ')' : '')); }
}

const browser = await chromium.launch({ args: ['--no-sandbox', '--font-render-hinting=none'] });
const pageErrors = [];

async function openWidget(colorScheme) {
  const context = await browser.newContext({ bypassCSP: true, viewport: { width: WIDTH, height: HEIGHT }, colorScheme });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  const page = await context.newPage();
  page.on('pageerror', e => { pageErrors.push(e.message); console.log('[pageerror]', e.message); });
  page.on('dialog', d => { d.accept().catch(() => {}); });
  if (OFFLINE) {
    for (const [re, rel] of UMD_ROUTES) {
      await page.route(re, async route => route.fulfill({
        status: 200, contentType: 'text/javascript; charset=utf-8',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: await readFile(join(CACHE, rel), 'utf8'),
      }));
    }
    await page.addInitScript(() => {
      Object.defineProperty(HTMLScriptElement.prototype, 'integrity', { configurable: true, get: () => '', set: () => {} });
    });
    await page.route('**://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await page.route('**://fonts.gstatic.com/**', route => route.fulfill({ status: 200, body: '' }));
  }
  await page.goto(`${BASE}/_test-harness.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof EditorCore !== 'undefined' && EditorCore.getEditor && EditorCore.getEditor(), null, { timeout: 60000 });
  await page.waitForFunction(() => {
    const el = document.getElementById('status-msg');
    return !!el && /prêt|ready/i.test(el.textContent || '');
  }, null, { timeout: 90000 });
  return { context, page };
}


const SHOTS = process.env.PASTE_LINK_EXIT_SHOTS || '';
const URL_PLAIN = 'https://exemple.fr/une/page';

const docHtml = page => page.evaluate(() => Editor.getHTML());
// Le texte de chaque lien du document, et le texte qui n'est dans aucun lien.
const linksOf = page => page.evaluate(() => Array.from(new DOMParser().parseFromString('<body>' + Editor.getHTML() + '</body>', 'text/html').querySelectorAll('a')).map(a => a.textContent));
const outsideOf = page => page.evaluate(() => {
  const body = new DOMParser().parseFromString('<body>' + Editor.getHTML() + '</body>', 'text/html').body;
  body.querySelectorAll('a').forEach(a => a.remove());
  return body.textContent;
});
// À l'écran : la couleur du texte « suite » (un lien est dessiné d'une autre couleur et souligné ; le texte simple, non).
const lookOf = (page, word) => page.evaluate(w => {
  const walker = document.createTreeWalker(document.querySelector('.tiptap'), NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const at = node.textContent.indexOf(w);
    if (at < 0) continue;
    const el = node.parentElement;
    const style = getComputedStyle(el);
    return { inLink: !!el.closest('a'), color: style.color, underline: style.textDecorationLine };
  }
  return null;
}, word);

async function load(page, html) {
  await page.evaluate(h => { GridEditor.setActive(false); Editor.setHTML(h); const box = document.getElementById('editor-container'); box.scrollTop = 0; box.scrollLeft = 0; }, html);
  await page.waitForTimeout(500);
}
// Le milieu du texte d'un paragraphe (un vrai clic y pose le curseur), puis la touche Fin : le curseur est au bout de la ligne, quelle que soit la mise en page du moment.
const middleOfText = (page, selector, index) => page.evaluate(([s, i]) => {
  const p = document.querySelectorAll(s)[i];
  const range = document.createRange();
  range.selectNodeContents(p);
  const r = range.getBoundingClientRect();
  return { x: r.left + Math.max(2, r.width / 2), y: r.top + r.height / 2 };
}, [selector, index]);
async function clickInto(page, index, key) {
  // Un premier clic donne le focus au texte et laisse la mise en page se poser (barre flottante, zoom de la feuille) ; le second pose le curseur là où la personne le voit.
  const first = await middleOfText(page, '.tiptap > p', index);
  await page.mouse.click(first.x, first.y);
  await page.waitForTimeout(500);
  const target = await middleOfText(page, '.tiptap > p', index);
  const hit = await page.evaluate(([x, y]) => { const el = document.elementFromPoint(x, y); return !!el && !!el.closest('.tiptap'); }, [target.x, target.y]);
  await page.mouse.move(target.x - 30, target.y, { steps: 4 });
  await page.mouse.click(target.x, target.y);
  if (key) await page.keyboard.press(key);
  await page.waitForTimeout(150);
  return hit;
}
// Le vrai presse-papiers, puis le vrai Ctrl+V.
async function pastePlain(page, text) {
  await page.evaluate(t => navigator.clipboard.writeText(t), text);
  await page.keyboard.press('Control+V');
  await page.waitForTimeout(400);
}
async function pasteHtml(page, html, plain) {
  await page.evaluate(([h, p]) => navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([h], { type: 'text/html' }), 'text/plain': new Blob([p], { type: 'text/plain' }) })]), [html, plain]);
  await page.keyboard.press('Control+V');
  await page.waitForTimeout(400);
}
// La frappe d'une personne : Espace, puis des lettres.
async function typeAfter(page, word) {
  await page.keyboard.press('Space');
  await page.keyboard.type(word, { delay: 15 });
  await page.waitForTimeout(250);
  await page.mouse.move(WIDTH - 10, HEIGHT - 10);
}
async function shot(page, name) {
  if (!SHOTS) return;
  const { mkdirSync } = await import('node:fs');
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, name + '.png'), clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT } });
}

async function flow(scheme, label) {
  const { context, page } = await openWidget(scheme);

  // 1) Une adresse collée seule (texte brut), au bout d'une ligne.
  await load(page, '<p>Voir :</p><p>Après</p>');
  check(`${label} - le clic dans « Voir : » tombe dans le texte`, await clickInto(page, 0, 'End'));
  await pastePlain(page, URL_PLAIN);
  await typeAfter(page, 'suite');
  let links = await linksOf(page);
  check(`${label}, adresse collée - le lien est l'adresse, rien de plus (ni l'espace ni « suite »)`, JSON.stringify(links) === JSON.stringify([URL_PLAIN]), links);
  check(`${label}, adresse collée - « suite » est du texte hors du lien`, (await outsideOf(page)).includes('suite') && (await outsideOf(page)).startsWith('Voir'), await outsideOf(page));
  const plainLook = await lookOf(page, 'suite');
  const linkLook = await lookOf(page, 'exemple.fr');
  check(`${label}, adresse collée - à l'écran, « suite » n'a ni la couleur ni le soulignement du lien`, !!plainLook && !!linkLook && !plainLook.inLink && plainLook.underline === 'none' && linkLook.underline !== 'none' && plainLook.color !== linkLook.color, { plainLook, linkLook });
  await shot(page, `apres-adresse-collee-${scheme}`);
  const after = await docHtml(page);
  // Un seul Ctrl+Z défait la frappe de « suite », un autre le collage ; Ctrl+Maj+Z les rend.
  for (let i = 0; i < 8 && (await linksOf(page)).length; i++) { await page.keyboard.press('Control+Z'); await page.waitForTimeout(150); }
  check(`${label}, adresse collée - Ctrl+Z défait le collage (plus aucun lien) sans autre résidu`, (await linksOf(page)).length === 0 && /^<p>Voir :<\/p><p>Après<\/p>$/.test((await docHtml(page)).replace(/\s+<\/p>/g, '</p>')), await docHtml(page));
  for (let i = 0; i < 8 && (await docHtml(page)) !== after; i++) { await page.keyboard.press('Control+Shift+Z'); await page.waitForTimeout(150); }
  check(`${label}, adresse collée - Ctrl+Maj+Z redonne le lien et le texte tapé tels qu'avant`, (await docHtml(page)) === after, await docHtml(page));

  // 2) Un lien copié d'une page web (HTML), au bout d'une ligne.
  await load(page, '<p>Voir :</p><p>Après</p>');
  await clickInto(page, 0, 'End');
  await pasteHtml(page, '<a href="https://exemple.fr/page">ce site</a>', 'ce site');
  await typeAfter(page, 'suite');
  links = await linksOf(page);
  check(`${label}, lien copié d'une page web - le lien est « ce site », rien de plus`, JSON.stringify(links) === JSON.stringify(['ce site']), links);
  check(`${label}, lien copié d'une page web - « suite » est du texte hors du lien`, (await outsideOf(page)).includes('suite'), await outsideOf(page));
  await shot(page, `apres-lien-de-page-web-${scheme}`);

  // 3) Au milieu d'une ligne : la touche Début puis six flèches, le collage, la frappe.
  await load(page, '<p>AvantAprès</p>');
  await clickInto(page, 0, 'Home');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await pastePlain(page, 'https://exemple.fr');
  await typeAfter(page, 'puis');
  links = await linksOf(page);
  check(`${label}, au milieu d'une ligne - le lien est l'adresse seule`, JSON.stringify(links) === JSON.stringify(['https://exemple.fr']), links);
  check(`${label}, au milieu d'une ligne - « puis » est hors du lien, « Après » reste à la suite`, (await outsideOf(page)).replace(/\u00a0/g, ' ') === 'Avant puisAprès', await outsideOf(page));

  // 4) Le gras du curseur suit la frappe, le lien non.
  await load(page, '<p><strong>Gras </strong></p>');
  await clickInto(page, 0, 'End');
  await pastePlain(page, 'https://exemple.fr');
  await typeAfter(page, 'suite');
  const boldLook = await page.evaluate(() => {
    const walker = document.createTreeWalker(document.querySelector('.tiptap'), NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.textContent.includes('suite')) { const el = node.parentElement; return { inLink: !!el.closest('a'), bold: !!el.closest('strong') }; }
    }
    return null;
  });
  check(`${label}, avec du gras - la frappe reste en gras mais hors du lien`, !!boldLook && boldLook.bold && !boldLook.inLink, boldLook);

  // 5) Un collage au milieu d'un lien existant reste dans le lien.
  await load(page, '<p><a href="https://exemple.fr">abcdef</a></p>');
  await clickInto(page, 0, 'Home');
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await pastePlain(page, 'ZZ');
  await page.keyboard.type('Q', { delay: 15 });
  await page.waitForTimeout(250);
  links = await linksOf(page);
  check(`${label}, au milieu d'un lien - le collage et la frappe restent dans le lien`, JSON.stringify(links) === JSON.stringify(['abcZZQdef']), links);

  // 6) Sans collage rien ne change : une adresse tapée devient un lien à l'espace, le texte d'après reste dehors.
  await load(page, '<p>Voir :</p>');
  await clickInto(page, 0, 'End');
  await page.keyboard.type(' www.exemple.fr', { delay: 10 });
  await page.keyboard.press('Space');
  await page.keyboard.type('maintenant', { delay: 10 });
  await page.waitForTimeout(250);
  links = await linksOf(page);
  check(`${label}, adresse tapée - elle devient un lien à l'espace, « maintenant » reste dehors`, JSON.stringify(links) === JSON.stringify(['www.exemple.fr']) && (await outsideOf(page)).includes('maintenant'), { links, outside: await outsideOf(page) });

  await context.close();
}

await flow('light', 'clair');
await flow('dark', 'sombre');

check('aucune erreur JavaScript pendant le parcours', pageErrors.length === 0, pageErrors.slice(0, 3));
await browser.close();
server.close();
console.log(`\n${total - failures}/${total} passés`);
process.exit(failures ? 1 : 0);
