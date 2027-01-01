#!/usr/bin/env node
// Saisies et confirmations du widget (js/dialogs.js, css/modal-base.css) : Dialogs.prompt et Dialogs.confirm à 700x400 (le panneau d'Antoine), à la VRAIE souris
// (page.mouse) et au VRAI clavier (frappe, Entrée, Échap, Tab), en clair et en sombre - à la place de window.prompt / window.confirm (choix d'Antoine du
// 2026-09-29). Deux parties : 1) la fenêtre elle-même (run) ; 2) les endroits du widget qui l'appellent (runSites), chacun déclenché par le vrai clic sur
// le vrai bouton : le bouton d'image (grisé, sans fenêtre d'adresse), enregistrer sous, supprimer un modèle, email trop long, les trois exports en lot, la table créée depuis la galerie,
// supprimer un fil de commentaires, nouveau dossier / sous-dossier / déplacer vers un dossier (Organiser mes documents), supprimer une correspondance de tables.
// Le verrou d'export (withExportLock, js/main.js) grise le bouton avant que la fenêtre « Email trop long » s'ouvre : lancé au clavier (vraies touches Tab et Entrée),
// le clavier doit revenir sur « Créer l'email » et sur « Exporter en PDF » à la fermeture ; lancé à la souris, rien ne change (aucun cadre de focus).
// Les scénarios qui tournent dans la page ne voient ni le focus rendu à l'élément d'origine, ni la fenêtre posée AU-DESSUS d'une autre (Organiser mes documents,
// la galerie, Tables liées : z-index 2000), ni qu'un Tab ou un Échap n'atteint que la fenêtre du dessus.
// Lancé par run-headless.mjs (groupe Node "dialogsMouse", cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-dialogs-mouse.mjs
// DIALOGS_SHOTS=<dossier> : enregistre aussi des captures (à relire à l'œil) ; sans elle, rien n'est écrit.
import { createServer } from 'node:http';
import { readFile, stat, writeFile, mkdir } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, resolve, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const CACHE = join(ROOT, 'dev-tests', '.offline-cache');
const PORT = Number(process.env.DIALOGS_MOUSE_PORT || 8892);
const SHOTS = process.env.DIALOGS_SHOTS || '';
const WIDTH = 700;
const HEIGHT = 400;
if (SHOTS) await mkdir(SHOTS, { recursive: true });

// Même régénération du harnais et même miroir hors-ligne que dev-tests/verify-var-toolbar-mouse.mjs.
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
  [/^https:\/\/cdn\.jsdelivr\.net\/npm\/docx@.*$/, 'umd/docx.iife.js'],
] : [];
if (!OFFLINE) console.log('[verify-dialogs-mouse] miroir hors-ligne absent (dev-tests/offline-deps.sh) - les CDN seront appelés en direct.');

const require = createRequire(import.meta.url);
const { chromium } = require('/opt/node22/lib/node_modules/playwright');

let total = 0, failures = 0;
function check(name, pass, notes) {
  total++;
  if (pass) console.log('  ok   - ' + name);
  else { failures++; console.log('  FAIL - ' + name + (notes !== undefined ? ' (' + JSON.stringify(notes) + ')' : '')); }
}

const browser = await chromium.launch({ args: ['--no-sandbox', '--font-render-hinting=none'] });
const context = await browser.newContext({ bypassCSP: true, viewport: { width: WIDTH, height: HEIGHT } });
const page = await context.newPage();
const pageErrors = [];
page.on('pageerror', e => { pageErrors.push(e.message); console.log('[pageerror]', e.message); });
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


const nativeDialogs = [];
page.on('dialog', async d => { nativeDialogs.push(d.type() + ' : ' + d.message()); await d.dismiss(); });

// Centre d'un élément et ce qui s'y trouve réellement au premier plan.
async function hitTest(selector) {
  return page.evaluate(sel => {
    const el = document.querySelector(sel);
    if (!el) return { found: false };
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const top = document.elementFromPoint(x, y);
    return {
      found: true, x, y, left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width,
      inViewport: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5,
      onTop: !!top && (top === el || el.contains(top)),
    };
  }, selector);
}
const seen = box => box.found && box.inViewport && box.onTop;
async function snap(name) { if (SHOTS) await page.screenshot({ path: join(SHOTS, name + '.png') }); }
const isOpen = () => page.evaluate(() => { const ov = document.getElementById('pp-dialog-modal'); return !!ov && ov.style.display !== 'none'; });
const inPanel = (box, width = WIDTH) => box.l >= 0 && box.t >= 0 && box.r <= width && box.b <= HEIGHT;

// Une demande à la fenêtre, sans attendre sa réponse : elle se lit ensuite par result().
async function ask(kind, opts) {
  await page.evaluate(({ kind, opts }) => {
    window.__dlg = { done: false, value: undefined };
    Dialogs[kind](opts).then(v => { window.__dlg.done = true; window.__dlg.value = v; });
  }, { kind, opts });
  await page.waitForTimeout(250);
}
const result = () => page.evaluate(() => window.__dlg);
const focusOn = id => page.evaluate(id => document.getElementById(id).focus(), id);
const focusIs = id => page.evaluate(id => !!document.activeElement && document.activeElement.id === id, id);
const state = () => page.evaluate(() => {
  const ov = document.getElementById('pp-dialog-modal');
  const box = ov.querySelector('.modal-content');
  const input = ov.querySelector('.pp-dialog-input');
  const message = ov.querySelector('.pp-dialog-message');
  const label = ov.querySelector('.pp-dialog-label');
  const a = document.activeElement;
  const r = box.getBoundingClientRect();
  const shown = e => e.getClientRects().length > 0;
  return {
    open: ov.style.display !== 'none',
    title: ov.querySelector('h3').textContent,
    message: shown(message) ? message.textContent : null, messageHeight: shown(message) ? message.getBoundingClientRect().height : 0,
    whiteSpace: getComputedStyle(message).whiteSpace,
    label: shown(label) ? label.textContent : null, inputShown: shown(input), inputValue: input.value, selection: [input.selectionStart, input.selectionEnd],
    buttons: Array.from(ov.querySelectorAll('.pp-modal-actions button')).filter(b => !b.hidden).map(b => b.textContent),
    primary: (Array.from(ov.querySelectorAll('.var-modal-primary')).find(b => !b.hidden) || { textContent: null }).textContent,
    focus: a === input ? 'input' : (a && a.closest && a.closest('#pp-dialog-modal') ? a.textContent : 'hors de la fenêtre : ' + (a && (a.id || a.tagName))),
    box: { l: r.left, t: r.top, r: r.right, b: r.bottom },
    aria: { role: box.getAttribute('role'), modal: box.getAttribute('aria-modal'), labelledText: (document.getElementById(box.getAttribute('aria-labelledby')) || {}).textContent, describedBy: box.getAttribute('aria-describedby') },
    inputLabelledText: (document.getElementById(input.getAttribute('aria-labelledby')) || {}).textContent,
    bg: getComputedStyle(ov).backgroundColor, z: getComputedStyle(ov).zIndex,
  };
});
const scrimNow = () => page.evaluate(() => { const p = document.createElement('div'); p.style.background = 'var(--pp-scrim)'; document.body.appendChild(p); const c = getComputedStyle(p).backgroundColor; p.remove(); return c; });
async function click(selector) { const b = await hitTest(selector); if (b.found) await page.mouse.click(b.x, b.y); await page.waitForTimeout(200); return b; }
// Un bouton de la fenêtre, repéré par son texte (la fenêtre garde un bouton « Valider » masqué entre Annuler et les choix), cliqué à la vraie souris.
const clickDialogButton = async text => {
  const c = await page.evaluate(t => {
    const b = Array.from(document.querySelectorAll('#pp-dialog-modal .pp-modal-actions button')).filter(x => !x.hidden).find(x => x.textContent === t);
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, text);
  if (!c) throw new Error('bouton introuvable : ' + text);
  await page.mouse.move(c.x - 10, c.y, { steps: 2 });
  await page.mouse.move(c.x, c.y, { steps: 2 });
  await page.mouse.click(c.x, c.y);
  await page.waitForTimeout(300);
};
// Les boutons de la fenêtre et son texte : chacun dans la fenêtre, entier, atteignable à la souris, sur quelle ligne (top).
const dialogButtonsGeometry = () => page.evaluate(() => {
  const ov = document.getElementById('pp-dialog-modal');
  const box = ov.querySelector('.modal-content').getBoundingClientRect();
  const buttons = Array.from(ov.querySelectorAll('.pp-modal-actions button')).filter(b => !b.hidden).map(b => {
    const r = b.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { text: b.textContent, inBox: r.left >= box.left - 0.5 && r.right <= box.right + 0.5 && r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5, whole: b.scrollWidth <= b.clientWidth + 1, reachable: top === b || b.contains(top), top: Math.round(r.top) };
  });
  const message = ov.querySelector('.pp-dialog-message');
  return { buttons, messageWhole: message.scrollWidth <= message.clientWidth + 1 };
});
// Les trois boutons de la question « Quelles lignes exporter ? » : tous dans la fenêtre, entiers, atteignables, sur une seule ligne.
const threeButtonsOnOneRow = g => g.buttons.length === 3 && g.buttons.every(b => b.inBox && b.whole && b.reachable) && new Set(g.buttons.map(b => b.top)).size === 1 && g.messageWhole;
const CANCEL = '#pp-dialog-modal .pp-modal-actions button:first-of-type';
const OK = '#pp-dialog-modal .var-modal-primary';
const LONG = 'Cet email dépasse 2000 caractères (limite conseillée : 1900) : certains logiciels de messagerie (Outlook notamment) tronqueront le message. Continuer quand même ?';

async function run(theme) {
  const T = theme;

  // 1) Saisie : ouverte dans le panneau, champ prérempli et sélectionné, la frappe réelle le remplace, Entrée valide, le focus revient au bouton d'origine.
  await focusOn('v2-btn-settings');
  await ask('prompt', { title: 'Nouveau modèle', label: 'Nom du nouveau document :', value: 'Sans titre', confirmLabel: 'Créer' });
  let s = await state();
  check(`${T}, saisie : la fenêtre s’ouvre dans le panneau ${WIDTH}x${HEIGHT} avec son titre, son libellé et le champ prérempli`,
    s.open && inPanel(s.box) && s.title === 'Nouveau modèle' && s.label === 'Nom du nouveau document :' && s.inputShown && s.inputValue === 'Sans titre' && s.message === null, s);
  check(`${T}, saisie : le focus est dans le champ, texte entier sélectionné`, s.focus === 'input' && s.selection[0] === 0 && s.selection[1] === 'Sans titre'.length, s);
  check(`${T}, saisie : boutons Annuler et Créer, Créer est le bouton principal`, JSON.stringify(s.buttons) === '["Annuler","Créer"]' && s.primary === 'Créer', s);
  check(`${T}, saisie : role="dialog" aria-modal, nommée par son titre, champ nommé par son libellé`, s.aria.role === 'dialog' && s.aria.modal === 'true' && s.aria.labelledText === 'Nouveau modèle' && s.inputLabelledText === 'Nom du nouveau document :' && s.aria.describedBy === null, s);
  const expectedScrim = await scrimNow();
  check(`${T}, saisie : le voile prend la couleur du thème (--pp-scrim) et passe au-dessus des fenêtres de 2000`, s.bg === expectedScrim && Number(s.z) > 2000, { bg: s.bg, expectedScrim, z: s.z });
  const t1 = await hitTest('#pp-dialog-modal h3'), o1 = await hitTest(OK), i1 = await hitTest('#pp-dialog-modal .pp-dialog-input');
  check(`${T}, saisie : titre, champ et bouton Créer visibles et au premier plan`, seen(t1) && seen(o1) && seen(i1), { t1, o1, i1 });
  await snap(`${T}-1-saisie`);
  await page.keyboard.type('Contrat A');
  check(`${T}, saisie : la frappe réelle remplace le texte sélectionné`, (await state()).inputValue === 'Contrat A');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  let r = await result();
  check(`${T}, saisie : Entrée valide - la promesse rend le texte tapé et la fenêtre se ferme`, r.done && r.value === 'Contrat A' && !(await isOpen()), r);
  check(`${T}, saisie : le focus revient à l’élément qui l’avait à l’ouverture`, await focusIs('v2-btn-settings'));

  // 2) Annuler : Échap et clic sur Annuler rendent null ; Créer avec un champ vide rend '' (pas null : « aucun dossier » n'est pas « annulé »).
  await ask('prompt', { title: 'Nouveau modèle', label: 'Nom du nouveau document :', value: 'x', confirmLabel: 'Créer' });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  r = await result();
  check(`${T}, saisie : Échap annule - la promesse rend null, la fenêtre se ferme, le focus revient`, r.done && r.value === null && !(await isOpen()) && await focusIs('v2-btn-settings'), r);
  await ask('prompt', { title: 'Nouveau modèle', label: 'Nom du nouveau document :', value: 'x', confirmLabel: 'Créer' });
  const cancel = await click(CANCEL);
  r = await result();
  check(`${T}, saisie : un vrai clic sur Annuler rend null`, seen(cancel) && r.done && r.value === null && !(await isOpen()), { cancel, r });
  await ask('prompt', { title: 'Déplacer vers un dossier', message: 'Dossier (existant ou nouveau). Dossiers existants : Comptabilité, Juridique.\nLaisser vide pour aucun dossier.', label: '', value: '', confirmLabel: 'Déplacer' });
  s = await state();
  check(`${T}, saisie avec message : le message s’affiche sur ses deux lignes (retour à la ligne gardé), le champ n’a pas de libellé et est nommé par le titre`,
    s.message !== null && s.message.includes('\n') && s.whiteSpace === 'pre-line' && s.label === null && s.inputLabelledText === 'Déplacer vers un dossier' && s.aria.describedBy === 'pp-dialog-message' && inPanel(s.box), s);
  await snap(`${T}-2-saisie-message`);
  await click(OK);
  r = await result();
  check(`${T}, saisie : Déplacer avec un champ vide rend '' (et non null)`, r.done && r.value === '' && !(await isOpen()), r);

  // 3) Tab tourne entre le champ et les deux boutons, dans les deux sens.
  await ask('prompt', { title: 'Nouveau dossier', label: 'Nom du nouveau dossier', value: 'A', confirmLabel: 'Créer' });
  const order = [(await state()).focus];
  for (let i = 0; i < 3; i++) { await page.keyboard.press('Tab'); order.push((await state()).focus); }
  check(`${T}, saisie : Tab tourne champ, Annuler, Créer, puis revient au champ`, JSON.stringify(order) === '["input","Annuler","Créer","input"]', order);
  const back = [];
  await page.keyboard.press('Shift+Tab'); back.push((await state()).focus);
  await page.keyboard.press('Shift+Tab'); back.push((await state()).focus);
  check(`${T}, saisie : Maj+Tab remonte de Créer à Annuler en repartant du champ`, JSON.stringify(back) === '["Créer","Annuler"]', back);
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('Tab');
  check(`${T}, saisie : focus tombé sur <body> - Tab rentre dans la fenêtre`, (await state()).focus !== null && !String((await state()).focus).startsWith('hors'), (await state()).focus);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);

  // 4) Confirmation : message long dans le panneau, focus sur Valider, clic réel -> true, Échap -> false.
  await focusOn('v2-btn-settings');
  await ask('confirm', { title: 'Email trop long', message: LONG, confirmLabel: 'Continuer' });
  s = await state();
  check(`${T}, confirmation : ouverte dans le panneau, message en entier, pas de champ, focus sur le bouton principal`,
    s.open && inPanel(s.box) && s.message === LONG && !s.inputShown && s.label === null && s.focus === 'Continuer' && JSON.stringify(s.buttons) === '["Annuler","Continuer"]' && s.aria.describedBy === 'pp-dialog-message', s);
  const msgBox = await hitTest('#pp-dialog-modal .pp-dialog-message');
  check(`${T}, confirmation : le message passe à la ligne dans la fenêtre sans déborder`, seen(msgBox) && s.messageHeight > 30, { msgBox, height: s.messageHeight });
  await snap(`${T}-3-confirmation`);
  await click(OK);
  r = await result();
  check(`${T}, confirmation : un vrai clic sur le bouton principal rend true, le focus revient`, r.done && r.value === true && !(await isOpen()) && await focusIs('v2-btn-settings'), r);
  await ask('confirm', { title: 'Email trop long', message: LONG, confirmLabel: 'Continuer' });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  r = await result();
  check(`${T}, confirmation : Échap rend false`, r.done && r.value === false && !(await isOpen()), r);
  await ask('confirm', { title: 'Export', message: 'Générer un PDF pour chacune des 12 lignes ?' });
  s = await state();
  check(`${T}, confirmation : sans libellé passé, les boutons par défaut sont Annuler et Valider`, JSON.stringify(s.buttons) === '["Annuler","Valider"]', s.buttons);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  r = await result();
  check(`${T}, confirmation : Entrée sur le bouton principal (focus d’ouverture) valide`, r.done && r.value === true, r);

  // 5) Confirmation destructrice : le focus arrive sur Annuler (une frappe d'Entrée distraite ne supprime rien) ; Tab puis Entrée confirme.
  await ask('confirm', { title: 'Supprimer le modèle', message: 'Supprimer ce document ?', confirmLabel: 'Supprimer', danger: true });
  check(`${T}, confirmation destructrice : le focus arrive sur Annuler`, (await state()).focus === 'Annuler', (await state()).focus);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  r = await result();
  check(`${T}, confirmation destructrice : Entrée d’emblée annule (false)`, r.done && r.value === false, r);
  await ask('confirm', { title: 'Supprimer le modèle', message: 'Supprimer ce document ?', confirmLabel: 'Supprimer', danger: true });
  await page.keyboard.press('Tab');
  check(`${T}, confirmation destructrice : Tab amène sur Supprimer`, (await state()).focus === 'Supprimer', (await state()).focus);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  r = await result();
  check(`${T}, confirmation destructrice : Entrée sur Supprimer rend true`, r.done && r.value === true, r);

  // 5 bis) Le bouton d'une confirmation destructrice n'est jamais en bleu plein (consigne 138 de GFS, kit 0.55.0) : le texte de --danger-ink et le liseré de --danger sur le fond de la fenêtre, lisible (4,5:1) ;
  // c'est toujours LE bouton de confirmation (classe var-modal-primary, que les essais et le focus retrouvent) ; la demande suivante, qui ne détruit rien, retrouve le bleu (un seul bouton réutilisé).
  const confirmLook = () => page.evaluate(() => {
    const ov = document.getElementById('pp-dialog-modal');
    const ok = Array.from(ov.querySelectorAll('.pp-modal-actions button')).filter(b => !b.hidden).pop();
    const resolve = (prop, value) => { const probe = document.createElement('i'); probe.style[prop] = value; document.body.appendChild(probe); const c = getComputedStyle(probe)[prop]; probe.remove(); return c; };
    const cs = getComputedStyle(ok);
    const rgb = c => (c.match(/rgba?\(([^)]+)\)/) || [, ''])[1].split(',').map(v => Number(v.trim()));
    const lum = ([r, g, b]) => { const f = c => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const under = (el) => { for (let n = el; n; n = n.parentElement) { const c = rgb(getComputedStyle(n).backgroundColor); if (c.length === 3 || c[3] > 0.99) return c.slice(0, 3); } return [255, 255, 255]; };
    const a = lum(rgb(cs.color).slice(0, 3)), b = lum(under(ok));
    return { label: ok.textContent, color: cs.color, border: cs.borderTopColor, background: cs.backgroundColor, ink: resolve('color', 'var(--danger-ink)'), line: resolve('color', 'var(--danger)'), accent: resolve('color', 'var(--accent-solid)'),
      danger: ok.classList.contains('pp-modal-confirm-danger'), primary: ok.classList.contains('var-modal-primary'), contrast: Math.round((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) * 100) / 100 };
  });
  await ask('confirm', { title: 'Supprimer le modèle', message: 'Supprimer ce document ?', confirmLabel: 'Supprimer', danger: true });
  const dangerLook = await confirmLook();
  check(`${T}, confirmation destructrice : le bouton « Supprimer » n'est pas en bleu plein : texte --danger-ink, liseré --danger, lisible (4,5:1), et c'est toujours le bouton de confirmation`,
    dangerLook.label === 'Supprimer' && dangerLook.color === dangerLook.ink && dangerLook.border === dangerLook.line && dangerLook.background !== dangerLook.accent && dangerLook.contrast >= 4.5 && dangerLook.danger && dangerLook.primary, dangerLook);
  await snap(`${T}-5-confirmation-destructrice`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await ask('confirm', { title: 'Enregistrer', message: 'Enregistrer ce document ?', confirmLabel: 'Enregistrer' });
  const plainLook = await confirmLook();
  check(`${T}, confirmation ordinaire juste après : le bouton est de nouveau en bleu plein (le bouton est réutilisé, le style de danger ne reste pas)`, plainLook.label === 'Enregistrer' && plainLook.background === plainLook.accent && !plainLook.danger && plainLook.primary, plainLook);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  // 5 ter) La liste des tables qu'une fenêtre propose de créer (consigne 138 de GFS) : `tables: [{ name, role }]`, une puce par table, le nom exact en demi-gras puis « : » et le rôle en gris ; sans rôle, le nom seul ; un nom ou un
  // rôle entre comme du texte, jamais du HTML ; à partir de sept tables la liste défile et prend le clavier ; sans `tables`, aucune liste (une seule liste, réutilisée d'une demande à l'autre).
  const listState = () => page.evaluate(() => {
    const ov = document.getElementById('pp-dialog-modal');
    const list = ov.querySelector('#pp-dialog-tables');
    const shown = !!list && list.getClientRects().length > 0;
    const items = Array.from(list.querySelectorAll('.gf-tables-item')).map(li => ({ text: li.textContent, name: (li.querySelector('.gf-tables-name') || {}).textContent, role: (li.querySelector('.gf-tables-role') || {}).textContent || null, weight: Number(getComputedStyle(li.querySelector('.gf-tables-name')).fontWeight), html: li.querySelector('b, i, script') !== null }));
    const box = ov.querySelector('.modal-content').getBoundingClientRect();
    const message = ov.querySelector('.pp-dialog-message').getBoundingClientRect();
    return { shown, items, bullets: shown && getComputedStyle(list).listStyleType !== 'none', scrollClass: list.classList.contains('gf-tables-scroll'), tabindex: list.getAttribute('tabindex'), labelledBy: list.getAttribute('aria-labelledby'),
      scrolls: list.scrollHeight > list.clientHeight + 1, belowMessage: shown && list.getBoundingClientRect().top >= message.bottom - 0.5, inPanel: box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight };
  });
  await ask('confirm', { title: 'Créer les tables du modèle ?', message: 'Le modèle « Facture » va créer 3 tables vides :', confirmLabel: 'Créer', details: 'Clients : 6 colonnes.\nFactures : 21 colonnes.',
    tables: [{ name: 'Clients', role: 'vos clients et leurs coordonnées' }, { name: 'Factures', role: '<b>vos factures</b>' }, { name: 'Sans_role' }, { name: '  ', role: 'sans nom : pas de ligne' }, null] });
  let list = await listState();
  check(`${T}, liste de tables : trois lignes (celles sans nom sont écartées), une puce chacune, le nom exact en demi-gras, puis « : » et le rôle ; sans rôle, le nom seul ; sous le message`,
    list.shown && list.items.length === 3 && list.items[0].name === 'Clients' && list.items[0].role === ': vos clients et leurs coordonnées' && list.items[1].name === 'Factures' && list.items[2].name === 'Sans_role' && list.items[2].role === null
    && list.items.every(i => i.weight >= 600) && list.bullets && list.belowMessage && list.inPanel, list);
  check(`${T}, liste de tables : un rôle entre comme du texte, jamais comme du HTML ; trois tables ne défilent pas (pas de tabindex)`, list.items[1].role === ': <b>vos factures</b>' && !list.items[1].html && !list.scrollClass && list.tabindex === null && !list.scrolls, list);
  await snap(`${T}-5-liste-de-tables`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  const many = Array.from({ length: 9 }, (_, n) => ({ name: 'Table_' + (n + 1), role: 'le rôle de la table ' + (n + 1) }));
  await ask('confirm', { title: 'Créer les tables ?', message: 'Neuf tables.', confirmLabel: 'Créer', tables: many });
  list = await listState();
  check(`${T}, liste de neuf tables : elle défile (classe, tabindex 0, nommée par le titre) et la fenêtre reste entière dans le panneau`, list.items.length === 9 && list.scrollClass && list.tabindex === '0' && list.labelledBy === 'pp-dialog-title' && list.scrolls && list.inPanel, list);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await ask('confirm', { title: 'Supprimer', message: 'Sans liste.', confirmLabel: 'Supprimer', tables: [] });
  list = await listState();
  check(`${T}, demande suivante sans table : la liste disparaît (plus aucune ligne, plus de tabindex)`, !list.shown && list.items.length === 0 && list.tabindex === null && !list.scrollClass, list);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  // 6) Une demande qui arrive pendant qu'une autre est ouverte annule la première (elle se résout comme Annuler) et prend la place.
  await ask('prompt', { title: 'Première', value: 'a', confirmLabel: 'OK1' });
  await page.evaluate(() => { window.__first = window.__dlg; });
  await page.evaluate(() => { window.__second = { done: false, value: undefined }; Dialogs.confirm({ title: 'Seconde', message: 'm', confirmLabel: 'OK2' }).then(v => { window.__second.done = true; window.__second.value = v; }); });
  await page.waitForTimeout(250);
  const firstDone = await page.evaluate(() => window.__first.done ? window.__first.value : 'en attente');
  s = await state();
  check(`${T}, deux demandes : la première rend null, la seconde est ouverte (une seule fenêtre)`, firstDone === null && s.open && s.title === 'Seconde' && s.primary === 'OK2', { firstDone, s });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  // 7) AU-DESSUS d'une fenêtre écrite dans index.html (Organiser mes documents, z-index 2000) : la saisie est au premier plan, Tab et Échap ne touchent qu'elle,
  // Organiser reste ouverte dessous, puis se ferme à son tour au second Échap.
  await page.evaluate(() => TemplateOrganizeModal.open());
  await page.waitForTimeout(400);
  const organizeOpen = () => page.evaluate(() => document.getElementById('template-organize-modal').style.display !== 'none');
  await ask('prompt', { title: 'Nouveau dossier', label: 'Nom du nouveau dossier', value: '', confirmLabel: 'Créer' });
  const above = await hitTest('#pp-dialog-modal .modal-content');
  const aboveOk = await hitTest(OK);
  check(`${T}, au-dessus d’Organiser : la saisie est au premier plan, entièrement dans le panneau, bouton Créer atteignable`, seen(above) && seen(aboveOk) && await organizeOpen(), { above, aboveOk });
  await snap(`${T}-4-au-dessus-organiser`);
  let escaped = false;
  for (let i = 0; i < 8; i++) { await page.keyboard.press('Tab'); if (String((await state()).focus).startsWith('hors')) escaped = true; }
  check(`${T}, au-dessus d’Organiser : huit appuis sur Tab restent dans la saisie`, !escaped);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  r = await result();
  check(`${T}, au-dessus d’Organiser : un premier Échap ferme la saisie SEULE (null), Organiser reste ouverte`, r.done && r.value === null && !(await isOpen()) && await organizeOpen(), { r, organize: await organizeOpen() });
  check(`${T}, au-dessus d’Organiser : le focus est revenu dans Organiser`, await page.evaluate(() => document.getElementById('template-organize-modal').contains(document.activeElement)));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check(`${T}, au-dessus d’Organiser : le second Échap ferme Organiser`, !(await organizeOpen()));

  // 8) Panneau étroit : la confirmation la plus longue reste dans les 360 px, sans débordement de page.
  await ask('confirm', { title: 'Email trop long', message: LONG, confirmLabel: 'Continuer' });
  await page.setViewportSize({ width: 360, height: HEIGHT });
  await page.waitForTimeout(200);
  s = await state();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  check(`${T}, à 360 px de large : la confirmation reste dans le panneau, sans débordement de page`, inPanel(s.box, 360) && overflow <= 0, { box: s.box, overflow });
  await snap(`${T}-5-360`);
  await page.setViewportSize({ width: WIDTH, height: HEIGHT });
  await page.waitForTimeout(200);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  // 9) Choix : Dialogs.choose, la question « Enregistrer / Abandonner / Annuler » d'avant un changement de modèle (js/main.js:askBeforeLeaving, choix d'Antoine du
  // 01/10). Les choix s'ajoutent à Annuler, le bouton principal est celui de `primary: true`, et ils disparaissent à la fermeture : la confirmation ou la saisie
  // qui suit n'en garde aucun (et retrouve son bouton principal).
  const SAVE_ASK = { title: 'Modifications non enregistrées', message: '« Bail habitation » a des modifications non enregistrées. Les enregistrer avant de continuer ?',
    choices: [{ value: 'discard', label: 'Ne pas enregistrer' }, { value: 'save', label: 'Enregistrer', primary: true }] };
  const buttonBox = label => page.evaluate(label => {
    const b = Array.from(document.querySelectorAll('#pp-dialog-modal .pp-modal-actions button')).find(x => !x.hidden && x.textContent === label);
    if (!b) return { found: false };
    const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, top = document.elementFromPoint(x, y);
    return { found: true, x, y, left: r.left, right: r.right, top: r.top, bottom: r.bottom, inViewport: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5, onTop: !!top && (top === b || b.contains(top)) };
  }, label);
  const clickLabel = async label => { const b = await buttonBox(label); if (b.found) await page.mouse.click(b.x, b.y); await page.waitForTimeout(200); return b; };

  await focusOn('v2-btn-settings');
  await ask('choose', SAVE_ASK);
  s = await state();
  check(`${T}, choix : ouverte dans le panneau, message en entier, pas de champ, Annuler / Ne pas enregistrer / Enregistrer, focus sur Enregistrer`,
    s.open && inPanel(s.box) && s.title === SAVE_ASK.title && s.message === SAVE_ASK.message && !s.inputShown && s.label === null
    && JSON.stringify(s.buttons) === '["Annuler","Ne pas enregistrer","Enregistrer"]' && s.primary === 'Enregistrer' && s.focus === 'Enregistrer' && s.aria.describedBy === 'pp-dialog-message', s);
  const boxes = [await buttonBox('Annuler'), await buttonBox('Ne pas enregistrer'), await buttonBox('Enregistrer')];
  check(`${T}, choix : les trois boutons sont visibles, au premier plan, dans l’ordre Annuler, Ne pas enregistrer, Enregistrer, sans se chevaucher`,
    boxes.every(b => b.found && b.inViewport && b.onTop) && boxes[0].right <= boxes[1].left && boxes[1].right <= boxes[2].left, boxes);
  await snap(`${T}-6-choix`);
  const fwd = [s.focus];
  for (let i = 0; i < 3; i++) { await page.keyboard.press('Tab'); fwd.push((await state()).focus); }
  check(`${T}, choix : Tab tourne Enregistrer, Annuler, Ne pas enregistrer, puis revient à Enregistrer (le bouton caché de la confirmation n’en fait pas partie)`, JSON.stringify(fwd) === '["Enregistrer","Annuler","Ne pas enregistrer","Enregistrer"]', fwd);
  const rev = [];
  await page.keyboard.press('Shift+Tab'); rev.push((await state()).focus);
  await page.keyboard.press('Shift+Tab'); rev.push((await state()).focus);
  check(`${T}, choix : Maj+Tab remonte d’Enregistrer à Ne pas enregistrer puis Annuler`, JSON.stringify(rev) === '["Ne pas enregistrer","Annuler"]', rev);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  r = await result();
  check(`${T}, choix : Échap rend null, la fenêtre se ferme, le focus revient au bouton d’origine`, r.done && r.value === null && !(await isOpen()) && await focusIs('v2-btn-settings'), r);
  for (const [label, expected] of [['Annuler', null], ['Ne pas enregistrer', 'discard'], ['Enregistrer', 'save']]) {
    await ask('choose', SAVE_ASK);
    const clicked = await clickLabel(label);
    r = await result();
    check(`${T}, choix : un vrai clic sur « ${label} » rend ${expected === null ? 'null' : "'" + expected + "'"} et ferme la fenêtre, le focus revient`, clicked.found && r.done && r.value === expected && !(await isOpen()) && await focusIs('v2-btn-settings'), { clicked, r });
  }
  await ask('choose', SAVE_ASK);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  r = await result();
  check(`${T}, choix : Entrée à l’ouverture valide le bouton principal ('save')`, r.done && r.value === 'save' && !(await isOpen()), r);
  // Sans bouton principal (un nouveau modèle sans nom ne peut pas être enregistré) : le focus arrive sur Annuler, Entrée d'emblée annule.
  const DRAFT_ASK = { title: 'Modifications non enregistrées', message: 'Ce nouveau modèle n’a pas de nom et n’est pas enregistré.', choices: [{ value: 'discard', label: 'Ne pas enregistrer' }] };
  await ask('choose', DRAFT_ASK);
  s = await state();
  check(`${T}, choix sans bouton principal : Annuler et Ne pas enregistrer seulement, le focus arrive sur Annuler`, JSON.stringify(s.buttons) === '["Annuler","Ne pas enregistrer"]' && s.primary === null && s.focus === 'Annuler' && inPanel(s.box), s);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  r = await result();
  check(`${T}, choix sans bouton principal : Entrée d’emblée annule (null), rien n’est abandonné par une frappe distraite`, r.done && r.value === null && !(await isOpen()), r);
  await ask('choose', DRAFT_ASK);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  r = await result();
  check(`${T}, choix sans bouton principal : Tab puis Entrée abandonne ('discard')`, r.done && r.value === 'discard', r);
  // Rien ne reste d'un choix : la confirmation et la saisie suivantes retrouvent leurs boutons.
  await ask('choose', SAVE_ASK);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await ask('confirm', { title: 'Export', message: 'Générer un PDF pour chacune des 12 lignes ?' });
  s = await state();
  check(`${T}, après un choix : la confirmation n’a que ses deux boutons, Annuler et Valider (Valider principal)`, JSON.stringify(s.buttons) === '["Annuler","Valider"]' && s.primary === 'Valider' && s.focus === 'Valider', s);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await ask('prompt', { title: 'Nouveau dossier', label: 'Nom du nouveau dossier', value: 'A', confirmLabel: 'Créer' });
  s = await state();
  check(`${T}, après un choix : la saisie n’a que ses deux boutons, Annuler et Créer`, JSON.stringify(s.buttons) === '["Annuler","Créer"]' && s.primary === 'Créer' && s.focus === 'input', s);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  // Panneau étroit : les trois boutons tiennent dans les 360 px, sans débordement de page.
  await ask('choose', SAVE_ASK);
  await page.setViewportSize({ width: 360, height: HEIGHT });
  await page.waitForTimeout(200);
  s = await state();
  const narrow = [await buttonBox('Annuler'), await buttonBox('Ne pas enregistrer'), await buttonBox('Enregistrer')];
  const narrowOverflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  check(`${T}, choix à 360 px de large : la fenêtre et ses trois boutons restent dans le panneau, sans débordement de page`, inPanel(s.box, 360) && narrow.every(b => b.found && b.inViewport && b.onTop) && narrowOverflow <= 0, { box: s.box, narrow, narrowOverflow });
  await snap(`${T}-7-choix-360`);
  await page.setViewportSize({ width: WIDTH, height: HEIGHT });
  await page.waitForTimeout(200);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  // 10) Les options peu passées, toutes ensemble : message (qui décrit la fenêtre), libellé, valeur numérique, texte indicatif, libellés des deux boutons ; la demande
  // suivante, sans rien de tout cela, les retrouve vides (aucun reste de la précédente).
  const placeholder = () => page.evaluate(() => document.getElementById('pp-dialog-input').placeholder);
  await ask('prompt', { title: 'Options', label: 'Libellé du champ', message: 'Un message', value: 42, placeholder: 'Indice', cancelLabel: 'Laisser', confirmLabel: 'Poser' });
  s = await state();
  check(`${T}, options : titre, message, libellé, valeur (42 devient « 42 »), texte indicatif, boutons Laisser / Poser, focus et sélection dans le champ`,
    s.title === 'Options' && s.message === 'Un message' && s.label === 'Libellé du champ' && s.inputShown && s.inputValue === '42' && (await placeholder()) === 'Indice'
    && JSON.stringify(s.buttons) === '["Laisser","Poser"]' && s.primary === 'Poser' && s.focus === 'input' && s.selection[0] === 0 && s.selection[1] === 2, { s, placeholder: await placeholder() });
  check(`${T}, options : la fenêtre est décrite par son message, le champ nommé par son libellé`, s.aria.describedBy === 'pp-dialog-message' && s.inputLabelledText === 'Libellé du champ', s.aria);
  await click(OK);
  r = await result();
  check(`${T}, options : « Poser » rend la valeur sous forme de texte ('42')`, r.done && r.value === '42' && !(await isOpen()), r);
  await ask('confirm', { title: 'Sans message ni libellé' });
  s = await state();
  check(`${T}, options : la demande suivante n'a plus de message, de libellé, de champ, de texte indicatif ni de description, et ses boutons par défaut`,
    s.title === 'Sans message ni libellé' && s.message === null && s.label === null && !s.inputShown && s.inputValue === '' && (await placeholder()) === '' && s.aria.describedBy === null
    && JSON.stringify(s.buttons) === '["Annuler","Valider"]' && s.primary === 'Valider' && s.focus === 'Valider', { s, placeholder: await placeholder() });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await ask('prompt', { title: 'Nom seul' });
  s = await state();
  check(`${T}, options : une saisie sans libellé est nommée par son titre, champ vide`, s.label === null && s.inputShown && s.inputValue === '' && s.inputLabelledText === 'Nom seul' && s.focus === 'input', s);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  r = await result();
  check(`${T}, options : Échap rend null à une saisie`, r.done && r.value === null && !(await isOpen()), r);
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------
// Partie 2 : les endroits du widget qui appellent la fenêtre, à la vraie souris et au vrai clavier.
// ---------------------------------------------------------------------------------------------------------------------------------------------------
const badge = (table, column) => `<span class="var-badge" data-table="${table}" data-column="${column}" data-key="${table}.${column}"></span>`;

// Centre d'un élément (amené dans la vue), vrai déplacement puis vrai clic ; rend aussi ce qui se trouve réellement sous le pointeur.
async function centerOf(selector) {
  return page.evaluate(sel => {
    const e = document.querySelector(sel);
    if (!e) return null;
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    // Le centre de la partie VISIBLE de l'élément : un paragraphe plus haut que la fenêtre a son centre hors de l'écran, et la page le pose à 22 px du haut du document
    // (`scroll-padding-top`, css/bar-fold.css : le texte ne se range pas sous la languette du panneau), donc un peu plus bas que collé sous le panneau.
    const r = e.getBoundingClientRect();
    const left = Math.max(r.left, 0), right = Math.min(r.right, innerWidth), top0 = Math.max(r.top, 0), bottom = Math.min(r.bottom, innerHeight);
    const x = (left + right) / 2, y = (top0 + bottom) / 2;
    const top = document.elementFromPoint(x, y);
    return { x, y, onTop: !!top && (top === e || e.contains(top)) };
  }, selector);
}
async function realClick(selector, wait = 300) {
  const c = await centerOf(selector);
  if (!c) throw new Error('introuvable : ' + selector);
  await page.mouse.move(c.x - 12, c.y, { steps: 2 });
  await page.mouse.move(c.x, c.y, { steps: 3 });
  await page.mouse.click(c.x, c.y);
  await page.waitForTimeout(wait);
  return c;
}
// « Organiser mes documents » est dans l'en-tête de la liste des modèles (depuis le 2026-10-01) : ouvrir la liste au vrai clic, puis le bouton.
async function openOrganize() {
  await realClick('.tts-trigger', 250);
  await realClick('#btn-organize-templates', 700);
}
async function realHover(selector) {
  const c = await centerOf(selector);
  if (!c) throw new Error('introuvable : ' + selector);
  await page.mouse.move(c.x - 30, c.y + 5, { steps: 3 });
  await page.mouse.move(c.x, c.y, { steps: 6 });
  await page.waitForTimeout(450);
}
// « Enregistrer sous… » est une ligne du menu du bouton Enregistrer (depuis le 2026-10-01) : survoler le bouton, puis cliquer la ligne. Le clic ne déplace pas le focus.
async function openSaveAs() {
  await realHover('#btn-save');
  await realClick('#v2-btn-save-as');
}
// Le type d'export se choisit dans le menu du bouton à gauche d'« Exporter » (« Type d'export ») ; le menu « Exporter » liste ensuite les lignes de ce type (Word : son ZIP).
async function pickExportType(type) {
  await realHover('#v2-btn-quality');
  const row = '#v2-quality-flyout .v2-hover-row[data-export-type="' + type + '"]';
  // Le menu est en deux volets (audit d'interface du 23/12, n° 9) : une variante (PDF simple, PDF protégé, Markdown…) n'est montrée que quand sa famille est choisie à gauche. Le geste est
  // celui de la personne : un vrai clic sur la famille d'abord, puis la variante.
  const family = await page.evaluate((sel) => {
    const group = (document.querySelector(sel) || document.body).closest('#v2-export-variants > .v2-export-variant-group[hidden]');
    return group ? '#v2-export-families .v2-hover-row[data-export-family="' + group.dataset.exportFor.split(' ')[0] + '"]' : null;
  }, row);
  if (family) await realClick(family, 250);
  await realClick(row, 250);
}
// Un export en lot se lance comme la personne le fait : le type au menu « Type d'export », l'option de lignes au menu « Exporter » (une coche, rien ne s'exporte), puis le bouton Exporter.
// Les neuf lignes d'export d'avant ne sont plus montrées. Le choix de lignes est remis à « une seule ligne » aussitôt après (la liste cachée), pour que les exports suivants exportent la ligne affichée.
async function startBatch(type, lines, wait = 500) {
  await pickExportType(type);
  await realHover('#btn-export-pdf');
  await realClick('#v2-export-pdf-flyout .v2-hover-row[data-export-lines="' + lines + '"]', 250);
  await realClick('#btn-export-pdf', wait);
  await page.evaluate(() => { document.getElementById('v2-export-lines').value = 'one'; if (typeof ExportChoices !== 'undefined') ExportChoices.remember('v2-export-lines', 'one'); });
}
const focusKey = () => page.evaluate(() => { const a = document.activeElement; return a ? (a.id || a.tagName) : null; });
const statusText = () => page.evaluate(() => document.getElementById('status-msg').textContent);
// L'élément qui a le focus, et s'il porte le cadre de focus du clavier (:focus-visible) ; `outline` : ce que ce cadre dessine réellement.
const active = () => page.evaluate(() => {
  const a = document.activeElement, cs = getComputedStyle(a);
  return { id: a.id || a.tagName, focusVisible: a.matches(':focus-visible'), outline: cs.outlineStyle + ' ' + cs.outlineWidth };
});
// De vrais appuis sur Tab (ou Maj+Tab) depuis un point de départ connu jusqu'à ce que l'élément voulu ait le focus : le cadre de focus est celui d'une navigation au clavier.
async function pressUntil(id, from, key = 'Tab') {
  await page.evaluate(f => document.getElementById(f).focus(), from);
  const path = [];
  // Douze appuis au plus : le menu « Exporter » s'ouvre au focus et ses options (quatre pour le PDF) se prennent au clavier avant le bouton suivant.
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press(key);
    path.push(await page.evaluate(() => document.activeElement.id || document.activeElement.tagName));
    if (path[path.length - 1] === id) break;
  }
  return path;
}
const tr = (key, params) => page.evaluate(({ key, params }) => I18n.t(key, params), { key, params });
const templateNames = () => page.evaluate(() => Templates.getCached().map(t => t.nom));

// Ce que doit montrer la fenêtre à l'ouverture : dans le panneau, titre, message, libellé, valeur, boutons, focus. `message` : texte, regexp, ou null (aucun).
function expectDialog(name, s, exp) {
  const msgOk = exp.message === undefined ? true : exp.message === null ? s.message === null : exp.message instanceof RegExp ? exp.message.test(s.message || '') : s.message === exp.message;
  const ok = s.open && inPanel(s.box) && s.title === exp.title && msgOk
    && (exp.label === undefined || s.label === exp.label)
    && (exp.value === undefined || s.inputValue === exp.value)
    && JSON.stringify(s.buttons) === JSON.stringify(exp.buttons) && s.focus === exp.focus;
  check(name, ok, s);
}

// Le widget relié par « Sélectionner par » à un tableau d'à côté (même table « SiDossiers »), dont le filtre ENREGISTRÉ de la colonne Titre est `filter` : les réglages sont posés dans le faux Grist
// comme Grist les écrit (js/view-source.js les lit) ; le vrai Grist et la vraie souris sont dans le script du laboratoire (labo-grist-reel/lab-export-linked-view.mjs).
const installLinkedPage = (title, filter) => page.evaluate(({ title, filter }) => {
  const state = window.__gristStub.state;
  const tables = state.rows._grist_Tables, columns = state.rows._grist_Tables_column;
  const tableRef = tables.id[tables.tableId.indexOf('SiDossiers')];
  let titleRef = 0;
  for (let i = 0; i < columns.id.length; i++) if (columns.parentId[i] === tableRef && columns.colId[i] === 'Titre') titleRef = columns.id[i];
  state.rows._grist_Views_section = {
    id: [20, 21], parentId: [11, 11], parentKey: ['custom', 'record'], tableRef: [tableRef, tableRef], title: ['', title],
    options: [JSON.stringify({ customView: JSON.stringify({ mode: 'url', url: ViewSource.ownWidgetUrl() }) }), ''],
    sortColRefs: ['[]', '[]'], linkSrcSectionRef: [21, 0], linkSrcColRef: [0, 0], linkTargetColRef: [0, 0],
  };
  state.rows._grist_Views_section_field = { id: [], parentId: [], parentPos: [], colRef: [], displayCol: [], widgetOptions: [] };
  state.rows._grist_Filters = { id: [1], viewSectionRef: [21], colRef: [titleRef], filter: [JSON.stringify(filter)] };
}, { title, filter });
const clearLinkedPage = () => page.evaluate(() => { const rows = window.__gristStub.state.rows; delete rows._grist_Views_section; delete rows._grist_Views_section_field; delete rows._grist_Filters; });
// La question posée directement (BatchScope.pick), sans passer par le menu : 340 lignes, une vue liée qui en montre 12 (ou qu'on ne sait pas lire).
const askLinked = (linked, { grid = false, own = null } = {}) => page.evaluate(({ linked, grid, own }) => {
  const all = Array.from({ length: 340 }, (_, i) => ({ id: i + 1 }));
  const withIds = linked.ids ? Object.assign({}, linked, { ids: Array.from({ length: linked.ids }, (_, i) => i + 1) }) : linked;
  window.__dlg = { done: false, value: undefined };
  BatchScope.pick(all, own ? Array.from({ length: own }, (_, i) => i + 1) : null, { table: 'Clients', grid, linked: withIds }).then(v => { window.__dlg.done = true; window.__dlg.value = v; });
}, { linked, grid, own });
const LONG_VIEW = 'Clients à relancer avant la fin du trimestre prochain';

async function runSites(theme) {
  const T = theme;
  // Des données à la portée des exports, des liens et de l'email : une table de deux lignes, une règle de correspondance, une ligne courante.
  await page.evaluate(async () => {
    const stub = window.__gristStub;
    stub.setVariables('SiAnnuaire', { NomPrenom: 'Text' });
    stub.setVariables('SiDossiers', { Titre: 'Text', Responsable: 'Ref:SiAnnuaire' });
    stub.setRows('SiAnnuaire', [{ id: 7, NomPrenom: 'Dupont Jean' }]);
    stub.setRows('SiDossiers', [{ id: 1, Titre: 'Dossier A', Responsable: 7 }, { id: 2, Titre: 'Dossier B', Responsable: 7 }]);
    await GristAPI.refreshSchema();
    await GristAPI.saveLinkRule('SiAnnuaire', { mode: 'match', colonneCible: 'id', colonneSource: 'Responsable' });
    stub.fireRecord({ id: 1, Titre: 'Dossier A', Responsable: 'Dupont Jean' }, 'SiDossiers');
  });
  await page.waitForTimeout(300);
  let s, r, c;

  // 1) Le bouton « Insérer une image » (barre de mise en forme) ne demande plus d'adresse (demande d'Antoine du 24/11 : plus aucun appel vers un autre site) : grisé,
  //    un clic réel n'ouvre aucune fenêtre de saisie, n'insère rien et ouvre la bulle qui dit comment faire (copier l'image puis la coller).
  await page.evaluate(() => Editor.setHTML('<p>Texte</p>'));
  const imgCount = () => page.evaluate(() => document.querySelectorAll('.tiptap img.editor-image').length);
  await realClick('#v2-btn-image', 300);
  const imageBubble = await page.evaluate(() => ({ open: LockBubble.isOpen(), onButton: LockBubble.current() === document.getElementById('v2-btn-image'), text: (document.querySelector('.pp-lockbubble-why') || {}).textContent || '' }));
  check(`${T}, image : le bouton grisé n’ouvre aucune fenêtre de saisie d’adresse et n’insère rien`, !(await isOpen()) && (await imgCount()) === 0, await imgCount());
  check(`${T}, image : une bulle sous le bouton dit de copier l’image puis de la coller (Ctrl+V)`, imageBubble.open && imageBubble.onButton && /Copiez l’image puis collez-la \(Ctrl\+V\)/.test(imageBubble.text), imageBubble);
  await snap(`${T}-s1-image`);
  await realClick('#v2-btn-image', 300);
  check(`${T}, image : un second clic referme la bulle`, !(await page.evaluate(() => LockBubble.isOpen())) && (await imgCount()) === 0);

  // 2) Enregistrer sous (copie) : la copie prend le nom tapé, Échap n'en crée pas.
  await page.evaluate(name => { Editor.setHTML('<p>Contrat de test</p>'); document.getElementById('template-name').value = name; }, `Modèle ${T}`);
  await realClick('#btn-save', 800);
  check(`${T}, enregistrer sous : le modèle de départ est enregistré`, (await templateNames()).includes(`Modèle ${T}`), await templateNames());
  const nBefore = (await templateNames()).length;
  const focusBeforeSaveAs = await focusKey();
  await openSaveAs();
  s = await state();
  // La copie est proposée sous le premier nom libre (« Modèle … (2) », retour d'Antoine du 01/10), sélectionné : Entrée suffit, une frappe le remplace.
  expectDialog(`${T}, enregistrer sous : la fenêtre s’ouvre avec le libellé « Nom du nouveau document » et le premier nom libre déjà saisi`, s,
    { title: 'Enregistrer sous (copie)', label: 'Nom du nouveau document', message: null, value: `Modèle ${T} (2)`, buttons: ['Annuler', 'Enregistrer'], focus: 'input' });
  check(`${T}, enregistrer sous : la proposition est sélectionnée en entier`, s.selection[0] === 0 && s.selection[1] === `Modèle ${T} (2)`.length, s.selection);
  await snap(`${T}-s2-enregistrer-sous`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check(`${T}, enregistrer sous : Échap ne crée aucune copie, le focus revient là où il était (la ligne du menu ne l'a jamais pris)`, (await templateNames()).length === nBefore && (await focusKey()) === focusBeforeSaveAs && focusBeforeSaveAs !== 'v2-btn-save-as', { names: await templateNames(), before: focusBeforeSaveAs, now: await focusKey() });
  await openSaveAs();
  await page.keyboard.type(`Copie ${T}`);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(900);
  check(`${T}, enregistrer sous : Entrée crée la copie sous le nom tapé, l’original reste`, (await templateNames()).includes(`Copie ${T}`) && (await templateNames()).includes(`Modèle ${T}`), await templateNames());

  // 3) Supprimer le modèle courant (la copie) : confirmation destructrice, le focus arrive sur Annuler.
  await realClick('#btn-delete');
  s = await state();
  expectDialog(`${T}, supprimer un modèle : « Supprimer ce document ? », focus sur Annuler (confirmation destructrice)`, s,
    { title: 'Supprimer ce document ?', message: null, buttons: ['Annuler', 'Supprimer'], focus: 'Annuler' });
  await snap(`${T}-s3-supprimer-modele`);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  check(`${T}, supprimer un modèle : Entrée d’emblée (Annuler) ne supprime rien`, (await templateNames()).includes(`Copie ${T}`) && !(await isOpen()), await templateNames());
  await realClick('#btn-delete');
  await click(OK);
  await page.waitForTimeout(800);
  check(`${T}, supprimer un modèle : « Supprimer » (clic réel) retire la copie et garde l’original, le statut le dit`,
    !(await templateNames()).includes(`Copie ${T}`) && (await templateNames()).includes(`Modèle ${T}`) && (await statusText()) === await tr('status.templateDeleted'), { names: await templateNames(), status: await statusText() });

  // 4) Créer l'email trop long : confirmation « Continuer », Échap efface le statut sans rien ouvrir.
  await realHover('#v2-new-template-group #btn-new');
  await realClick('#v2-btn-new-email', 900);
  await page.evaluate(() => Editor.setHTML('<p>' + 'texte de l’email '.repeat(160) + '</p>'));
  await page.waitForTimeout(300);
  await realClick('#btn-create-email', 600);
  s = await state();
  expectDialog(`${T}, email trop long : la fenêtre porte le message avec les deux longueurs, bouton Continuer`, s,
    { title: 'Email trop long', message: /^Cet email dépasse \d+ caractères \(limite conseillée : \d+\)/, buttons: ['Annuler', 'Continuer'], focus: 'Continuer' });
  await snap(`${T}-s4-email`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check(`${T}, email trop long : Échap laisse le statut vide, la fenêtre est fermée et le bouton est de nouveau actif`, (await statusText()) === '' && !(await isOpen()) && await page.evaluate(() => !document.getElementById('btn-create-email').disabled), await statusText());
  // Lancé à la souris, rien ne change : le bouton grisé a perdu le focus, il ne lui est pas rendu et aucun cadre de focus n'apparaît (le clavier n'était pas en jeu).
  let a = await active();
  check(`${T}, email trop long lancé à la souris : Échap ne fait apparaître aucun cadre de focus, le focus reste sur la page`, a.id === 'BODY' && !a.focusVisible, a);
  await realClick('#btn-create-email', 600);
  await click(OK);
  await page.waitForTimeout(600);
  check(`${T}, email trop long : « Continuer » (clic réel) poursuit la création de l’email`, (await statusText()) === await tr('status.emailCreated'), await statusText());
  a = await active();
  check(`${T}, email trop long lancé à la souris : « Continuer » ne fait apparaître aucun cadre de focus non plus`, a.id === 'BODY' && !a.focusVisible, a);

  // 4 bis) Au clavier : le verrou d'export grise « Créer l'email » avant que la fenêtre s'ouvre, le navigateur en retire le focus, et la fenêtre n'a plus d'élément d'origine à
  // retrouver. À la fermeture (Échap, Annuler ou Continuer) le clavier revient sur le bouton, avec son cadre de focus, au lieu de repartir du début de la page.
  const emailByKeyboard = async () => {
    const path = await pressUntil('btn-create-email', 'btn-export-pdf');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(700);
    return { path, dialog: await state(), buttonDisabled: await page.evaluate(() => document.getElementById('btn-create-email').disabled) };
  };
  let k = await emailByKeyboard();
  check(`${T}, email trop long au clavier : Tab amène sur « Créer l’email », Entrée ouvre la fenêtre pendant que le bouton est grisé`,
    k.path[k.path.length - 1] === 'btn-create-email' && k.dialog.open && k.dialog.title === 'Email trop long' && k.buttonDisabled, { path: k.path, open: k.dialog.open, title: k.dialog.title, disabled: k.buttonDisabled });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  a = await active();
  check(`${T}, email trop long au clavier : Échap rend le clavier à « Créer l’email », avec son cadre de focus`, a.id === 'btn-create-email' && a.focusVisible && !(await isOpen()), a);
  await snap(`${T}-s4-email-clavier`);
  await emailByKeyboard();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  a = await active();
  check(`${T}, email trop long au clavier : Annuler (Maj+Tab puis Entrée) rend aussi le clavier au bouton, sans rien créer`, a.id === 'btn-create-email' && a.focusVisible && !(await isOpen()) && (await statusText()) === '', { a, status: await statusText() });
  await emailByKeyboard();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(600);
  a = await active();
  check(`${T}, email trop long au clavier : Continuer (Entrée) crée l’email et rend le clavier au bouton`, (await statusText()) === await tr('status.emailCreated') && a.id === 'btn-create-email' && a.focusVisible, { a, status: await statusText() });
  await emailByKeyboard();
  await click(CANCEL);
  a = await active();
  check(`${T}, email trop long lancé au clavier mais fermé à la souris : aucun cadre de focus ne s’affiche`, !(await isOpen()) && !a.focusVisible, a);

  // Les exports lancés au clavier passent par le même verrou : à la fin de l'export le clavier revient sur « Exporter en PDF » ; si le focus est allé ailleurs pendant
  // l'export (clic réel dans le document), il n'est pas ramené au bouton. L'export lui-même est remplacé par une promesse qu'on libère à la main.
  await page.evaluate(async () => {
    await ExportEngines.ensure('pdf'); // le moteur ne se charge qu'au premier export (js/export-engines.js) : il doit exister pour être remplacé
    window.__realExportCurrent = PdfExport.exportCurrentRecord;
    PdfExport.exportCurrentRecord = () => new Promise(done => { window.__releaseExport = done; });
    document.getElementById('status-msg').textContent = '';
  });
  const pdfByKeyboard = async () => {
    const path = await pressUntil('btn-export-pdf', 'btn-toggle-pdf-filename', 'Shift+Tab');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
    return { path, buttonDisabled: await page.evaluate(() => document.getElementById('btn-export-pdf').disabled) };
  };
  k = await pdfByKeyboard();
  check(`${T}, export PDF au clavier : Maj+Tab amène sur « Exporter en PDF », Entrée lance l’export et grise le bouton`, k.path[k.path.length - 1] === 'btn-export-pdf' && k.buttonDisabled, k);
  await page.evaluate(() => window.__releaseExport());
  await page.waitForTimeout(500);
  a = await active();
  check(`${T}, export PDF au clavier : à la fin de l’export le clavier revient sur « Exporter en PDF », avec son cadre de focus`,
    (await statusText()) === await tr('status.pdfGenerated') && a.id === 'btn-export-pdf' && a.focusVisible, { a, status: await statusText() });
  await pdfByKeyboard();
  await realClick('.tiptap p', 300);
  await page.evaluate(() => window.__releaseExport());
  await page.waitForTimeout(500);
  a = await active();
  check(`${T}, export PDF au clavier : si le focus est allé dans le document pendant l’export, il n’est pas ramené au bouton`, a.id !== 'btn-export-pdf' && await page.evaluate(() => !!document.activeElement.closest('.tiptap')), a);
  await page.evaluate(() => { PdfExport.exportCurrentRecord = window.__realExportCurrent; });

  // 5) Les trois exports en lot : même fenêtre, message propre à chacun, « Générer » ; Annuler n'exporte rien, « Générer » lance le chargement.
  const exportsCases = [
    { name: 'PDF (ZIP)', type: 'pdf', lines: 'zip', message: 'Générer un PDF pour chacune des 2 lignes de « SiDossiers » et les regrouper dans une archive ZIP ?' },
    { name: 'PDF unique', type: 'pdf', lines: 'merged', message: 'Générer un PDF pour chacune des 2 lignes de « SiDossiers » et les réunir dans un seul fichier PDF, chaque ligne commençant sur une nouvelle page ?' },
    { name: 'DOCX (ZIP)', type: 'docx', lines: 'zip', message: 'Générer un DOCX pour chacune des 2 lignes de « SiDossiers » et les regrouper dans une archive ZIP ?' },
  ];
  // Chaque export déclare ses bibliothèques (loadLibs, js/main.js) : le lot PDF pour les deux PDF, JSZip seul pour le DOCX en ZIP - les deux échouent ici.
  await page.evaluate(() => {
    window.__realEnsure = PdfExport.ensurePdfLibsLoaded; PdfExport.ensurePdfLibsLoaded = async () => { throw new Error('bibliothèques non chargées par ce test'); };
    window.__realJsZip = ExportCommon.ensureJsZipLoaded; ExportCommon.ensureJsZipLoaded = async () => { throw new Error('JSZip non chargé par ce test'); };
  });
  for (const e of exportsCases) {
    await page.evaluate(() => { document.getElementById('status-msg').textContent = ''; });
    await startBatch(e.type, e.lines);
    s = await state();
    expectDialog(`${T}, export en lot ${e.name} : titre « Exporter les lignes », le message de cet export, bouton Générer`, s,
      { title: 'Exporter les lignes', message: e.message, buttons: ['Annuler', 'Générer'], focus: 'Générer' });
    if (e.name === 'PDF (ZIP)') await snap(`${T}-s5-export`);
    await click(CANCEL);
    check(`${T}, export en lot ${e.name} : Annuler ne lance rien (statut vide)`, (await statusText()) === '' && !(await isOpen()), await statusText());
    await startBatch(e.type, e.lines);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
    check(`${T}, export en lot ${e.name} : Générer (Entrée) lance le chargement des bibliothèques (et son échec est annoncé)`, /Échec de chargement des bibliothèques/.test(await statusText()) && !(await isOpen()), await statusText());
  }
  await page.evaluate(() => { PdfExport.ensurePdfLibsLoaded = window.__realEnsure; ExportCommon.ensureJsZipLoaded = window.__realJsZip; });
  await pickExportType('pdf');

  // 5 bis) Un lot dont une ligne échoue (le rendu Word de la ligne 2 lève une erreur) : une fois l'archive téléchargée, la fenêtre de fin de lot (js/batch-failures.js,
  // sur Dialogs.choose) liste la ligne absente et sa raison, au-dessus de tout, sans autre bouton que « Fermer » ; le verrou d'export n'est rendu qu'à sa fermeture. Puis une
  // longue liste dans le panneau de 700x400 : titre et « Fermer » restent en place, seule la liste défile.
  await page.evaluate(async () => {
    await ExportEngines.ensure('docx');
    window.__realDocxBlob = DocxExport.getDocxBlobForRecord;
    DocxExport.getDocxBlobForRecord = (html, tableId, row, ...rest) => {
      if (row.id === 2) throw new Error('Police introuvable');
      return window.__realDocxBlob.call(DocxExport, html, tableId, row, ...rest);
    };
    document.getElementById('status-msg').textContent = '';
  });
  await startBatch('docx', 'zip');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => { const ov = document.getElementById('pp-dialog-modal'); return !!ov && ov.style.display !== 'none' && /généré/.test(ov.querySelector('h3').textContent); }, null, { timeout: 90000 });
  await page.waitForTimeout(200);
  s = await state();
  expectDialog(`${T}, lot en échec : la fenêtre de fin de lot dit combien de documents l’archive contient et liste la ligne absente avec sa raison, « Fermer » pour seul bouton`, s,
    { title: 'Un document n’a pas été généré', message: /^Le fichier téléchargé contient 1 autre document, mais pas celui-ci :\n\n• [^\n]*n° 2[^\n]* : erreur pendant la génération \(Police introuvable\)$/, buttons: ['Fermer'], focus: 'Fermer' });
  check(`${T}, lot en échec : le coin d’état garde le compte sans renvoyer à la console, et la fenêtre est au-dessus de tout (z-index ${s.z})`,
    (await statusText()) === await tr('status.batchExportDoneWithFailuresDocx', { ok: 1, failed: 1 }) && !/console/i.test(await statusText()) && (await hitTest('#pp-dialog-modal .modal-content')).onTop && s.z === '2100', { status: await statusText(), z: s.z });
  check(`${T}, lot en échec : les contrôles d’export restent grisés tant que la fenêtre est ouverte`, await page.evaluate(() => document.getElementById('btn-export-pdf').style.pointerEvents === 'none'));
  await snap(`${T}-s5b-lot-en-echec`);
  await click(CANCEL);
  check(`${T}, lot en échec : « Fermer » (clic réel) ferme la fenêtre et rend les contrôles d’export`, !(await isOpen()) && await page.evaluate(() => document.getElementById('btn-export-pdf').style.pointerEvents === ''));
  await page.evaluate(() => { DocxExport.getDocxBlobForRecord = window.__realDocxBlob; });
  await pickExportType('pdf');

  // Quarante documents en échec, aux noms longs, dans 700x400.
  await page.evaluate(() => {
    const failures = Array.from({ length: 40 }, (_, i) => ({ id: i + 1, name: 'Facture_2026-' + String(i + 1).padStart(3, '0') + ' - Société Dupont et Fils', message: i % 2 ? 'Police introuvable' : '' }));
    window.__dlg = { done: false };
    BatchFailures.show(failures, { ok: 12, format: 'DOCX' }).then(() => { window.__dlg.done = true; });
  });
  await page.waitForTimeout(300);
  s = await state();
  const listGeometry = await page.evaluate(() => {
    const ov = document.getElementById('pp-dialog-modal');
    const body = ov.querySelector('.pp-modal-body');
    const title = ov.querySelector('h3').getBoundingClientRect();
    const message = ov.querySelector('.pp-dialog-message');
    return { bodyScrolls: body.scrollHeight > body.clientHeight + 1, lines: message.textContent.split('\n').filter(l => l.startsWith('• ')).length, titleTop: title.top };
  });
  check(`${T}, lot en échec, 40 documents : la fenêtre tient dans le panneau de 700x400, seule la liste défile, titre et « Fermer » restent visibles`,
    s.open && inPanel(s.box) && s.title === '40 documents n’ont pas été générés' && listGeometry.bodyScrolls && listGeometry.lines === 40 && seen(await hitTest('#pp-dialog-modal h3')) && seen(await hitTest(CANCEL)), { box: s.box, title: s.title, listGeometry });
  await snap(`${T}-s5b-quarante`);
  const wheelAt = await hitTest('#pp-dialog-modal .pp-modal-body');
  await page.mouse.move(wheelAt.x, wheelAt.y);
  await page.mouse.wheel(0, 3000);
  await page.waitForTimeout(250);
  check(`${T}, lot en échec, 40 documents : la molette fait défiler la liste jusqu’à la dernière ligne, le titre et « Fermer » ne bougent pas`,
    await page.evaluate(() => { const body = document.querySelector('#pp-dialog-modal .pp-modal-body'); return body.scrollTop + body.clientHeight >= body.scrollHeight - 1; }) && seen(await hitTest('#pp-dialog-modal h3')) && seen(await hitTest(CANCEL)));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  check(`${T}, lot en échec, 40 documents : Échap ferme la fenêtre`, !(await isOpen()) && (await result()).done === true);

  // 5 ter) Une vue Grist qui n'affiche qu'une ligne des deux : « Exporter les lignes en un seul PDF… » demande d'abord lesquelles (js/batch-scope.js, sur Dialogs.choose) ; vrais clics
  // sur chaque bouton ; le choix mène à la confirmation du lot avec le bon nombre. Annuler, Échap et les confirmations n'exportent rien (aucune bibliothèque chargée).
  const openScopeQuestion = async () => {
    await page.evaluate(() => { document.getElementById('status-msg').textContent = ''; });
    await startBatch('pdf', 'merged');
  };
  await page.evaluate(() => window.__gristStub.setViewRows([2]));
  await openScopeQuestion();
  s = await state();
  expectDialog(`${T}, lignes du lot : la vue n’en montre qu’une sur deux, « Quelles lignes exporter ? » propose Toute la table ou Celle affichée, focus sur Celle affichée`, s,
    { title: 'Quelles lignes exporter ?', message: 'Ce widget n’affiche que 1 des 2 lignes de « SiDossiers » (filtre ou lien « Sélectionner par »).', buttons: ['Annuler', 'Toute la table', 'Celle affichée'], focus: 'Celle affichée' });
  check(`${T}, lignes du lot : « Celle affichée » est le bouton principal`, s.primary === 'Celle affichée', s.primary);
  const scopeGeometry = await dialogButtonsGeometry();
  check(`${T}, lignes du lot : les trois boutons tiennent sur une seule ligne dans la fenêtre, entiers et atteignables à la souris, le texte aussi`, threeButtonsOnOneRow(scopeGeometry), scopeGeometry);
  await snap(`${T}-s5t-lignes-du-lot`);
  await click(CANCEL);
  check(`${T}, lignes du lot : Annuler (clic réel) ferme la question sans rien lancer ni confirmer (statut vide)`, !(await isOpen()) && (await statusText()) === '', await statusText());
  await openScopeQuestion();
  await clickDialogButton('Toute la table');
  s = await state();
  expectDialog(`${T}, lignes du lot : « Toute la table » (clic réel) mène à la confirmation des 2 lignes`, s,
    { title: 'Exporter les lignes', message: 'Générer un PDF pour chacune des 2 lignes de « SiDossiers » et les réunir dans un seul fichier PDF, chaque ligne commençant sur une nouvelle page ?', buttons: ['Annuler', 'Générer'], focus: 'Générer' });
  await click(CANCEL);
  await openScopeQuestion();
  await clickDialogButton('Celle affichée');
  s = await state();
  expectDialog(`${T}, lignes du lot : « Celle affichée » (clic réel) mène à la confirmation d’une seule ligne, au singulier`, s,
    { title: 'Exporter les lignes', message: 'Générer un PDF pour la ligne de « SiDossiers » ?', buttons: ['Annuler', 'Générer'], focus: 'Générer' });
  await click(CANCEL);
  check(`${T}, lignes du lot : Annuler la confirmation n’exporte rien (statut vide, fenêtre fermée)`, !(await isOpen()) && (await statusText()) === '', await statusText());
  await openScopeQuestion();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  check(`${T}, lignes du lot : Échap ferme la question sans rien lancer`, !(await isOpen()) && (await statusText()) === '', await statusText());
  // Une vue qui n'affiche aucune ligne : un seul choix, « Toute la table », rien en avant (Entrée ne lance rien) ; une vue qui les montre toutes ne demande rien.
  await page.evaluate(() => window.__gristStub.setViewRows([]));
  await openScopeQuestion();
  s = await state();
  expectDialog(`${T}, lignes du lot : une vue vide le dit et ne laisse que « Toute la table », focus sur Annuler`, s,
    { title: 'Quelles lignes exporter ?', message: 'Ce widget n’affiche aucune ligne de « SiDossiers » (filtre ou lien « Sélectionner par »).', buttons: ['Annuler', 'Toute la table'], focus: 'Annuler' });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(250);
  check(`${T}, lignes du lot : Entrée sur une vue vide annule (aucune confirmation, statut vide)`, !(await isOpen()) && (await statusText()) === '', await statusText());
  await page.evaluate(() => window.__gristStub.setViewRows([2, 1]));
  await openScopeQuestion();
  s = await state();
  expectDialog(`${T}, lignes du lot : une vue qui montre les 2 lignes (triées autrement) ne pose pas la question, la confirmation s’ouvre directement`, s,
    { title: 'Exporter les lignes', message: 'Générer un PDF pour chacune des 2 lignes de « SiDossiers » et les réunir dans un seul fichier PDF, chaque ligne commençant sur une nouvelle page ?', buttons: ['Annuler', 'Générer'], focus: 'Générer' });
  await click(CANCEL);
  // Les mêmes boutons avec de plus grands nombres (12 lignes affichées sur 340) et, dans une grille, avec les mots « valeurs » : toujours sur une seule ligne dans la fenêtre.
  // La question est posée directement (BatchScope.pick), sans passer par le menu.
  for (const grid of [false, true]) {
    await page.evaluate(g => {
      const all = Array.from({ length: 340 }, (_, i) => ({ id: i + 1 }));
      window.__dlg = { done: false, value: undefined };
      BatchScope.pick(all, Array.from({ length: 12 }, (_, i) => i + 1), { table: 'Clients', grid: g }).then(v => { window.__dlg.done = true; window.__dlg.value = v; });
    }, grid);
    await page.waitForTimeout(300);
    s = await state();
    const word = grid ? 'valeurs' : 'lignes';
    expectDialog(`${T}, lignes du lot${grid ? ' d’une grille' : ''} : 12 ${word} affichées sur 340, la question parle de ${word} et met « Celles affichées » en avant`, s,
      { title: grid ? 'Quelles valeurs exporter ?' : 'Quelles lignes exporter ?', message: `Ce widget n’affiche que 12 des 340 ${word} de « Clients » (filtre ou lien « Sélectionner par »).`, buttons: ['Annuler', 'Toute la table', 'Celles affichées'], focus: 'Celles affichées' });
    const g = await dialogButtonsGeometry();
    check(`${T}, lignes du lot${grid ? ' d’une grille' : ''} : avec 12 sur 340, les trois boutons tiennent encore sur une seule ligne`, threeButtonsOnOneRow(g), g);
    if (!grid) await snap(`${T}-s5t-lignes-du-lot-340`);
    await clickDialogButton('Celles affichées');
    const picked = await result();
    check(`${T}, lignes du lot${grid ? ' d’une grille' : ''} : « Celles affichées » rend les 12 lignes de la vue`, picked.done === true && picked.value && picked.value.scope === 'view' && picked.value.rows.length === 12 && !(await isOpen()), picked);
  }
  await page.evaluate(() => window.__gristStub.setViewRows(null));

  // 5 quater) Le widget relié par « Sélectionner par » à un tableau d'à côté dont le filtre ENREGISTRÉ cache une ligne sur deux (js/view-source.js) : par le vrai menu, la question nomme la vue,
  // « Celle de la vue » mène à la confirmation qui le redit avec sa note ; Annuler n'exporte rien. Puis de grands nombres et un long nom de vue, puis une vue que le widget ne sait pas lire.
  await installLinkedPage('Dossiers en cours', { included: ['Dossier B'] });
  await page.evaluate(() => { document.getElementById('status-msg').textContent = ''; });
  await startBatch('pdf', 'merged');
  s = await state();
  expectDialog(`${T}, lignes du lot, vue liée : la question nomme la vue (1 des 2 lignes) et met « Celle de la vue » en avant`, s,
    { title: 'Quelles lignes exporter ?', message: 'La vue « Dossiers en cours », liée à ce widget par « Sélectionner par », n’affiche que 1 des 2 lignes de « SiDossiers » (d’après ses filtres enregistrés).', buttons: ['Annuler', 'Toute la table', 'Celle de la vue'], focus: 'Celle de la vue' });
  const linkedGeometry = await dialogButtonsGeometry();
  check(`${T}, lignes du lot, vue liée : les trois boutons tiennent sur une seule ligne dans la fenêtre, entiers et atteignables à la souris, le texte aussi`, threeButtonsOnOneRow(linkedGeometry), linkedGeometry);
  await snap(`${T}-s5q-vue-liee`);
  await clickDialogButton('Celle de la vue');
  s = await state();
  expectDialog(`${T}, lignes du lot, vue liée : « Celle de la vue » mène à la confirmation d’une ligne, qui nomme la vue et dit que seuls ses filtres enregistrés comptent`, s,
    { title: 'Exporter les lignes', message: 'Générer un PDF pour la ligne de « SiDossiers » ?\n\nD’après la vue « Dossiers en cours », liée à ce widget par « Sélectionner par » : seuls ses filtres enregistrés dans Grist comptent, un filtre non enregistré est ignoré.', buttons: ['Annuler', 'Générer'], focus: 'Générer' });
  const noteGeometry = await dialogButtonsGeometry();
  check(`${T}, lignes du lot, vue liée : la confirmation et sa note tiennent dans le panneau, boutons entiers et atteignables, texte entier`, noteGeometry.buttons.length === 2 && noteGeometry.buttons.every(b => b.inBox && b.whole && b.reachable) && noteGeometry.messageWhole, noteGeometry);
  await snap(`${T}-s5q-confirmation-vue-liee`);
  await click(CANCEL);
  check(`${T}, lignes du lot, vue liée : Annuler la confirmation n’exporte rien (statut vide, fenêtre fermée)`, !(await isOpen()) && (await statusText()) === '', await statusText());
  await startBatch('pdf', 'merged');
  await clickDialogButton('Toute la table');
  s = await state();
  expectDialog(`${T}, lignes du lot, vue liée : « Toute la table » mène à la confirmation des 2 lignes, sans parler de la vue`, s,
    { title: 'Exporter les lignes', message: 'Générer un PDF pour chacune des 2 lignes de « SiDossiers » et les réunir dans un seul fichier PDF, chaque ligne commençant sur une nouvelle page ?', buttons: ['Annuler', 'Générer'], focus: 'Générer' });
  await click(CANCEL);
  await clearLinkedPage();
  for (const grid of [false, true]) {
    await askLinked({ name: LONG_VIEW, ids: 12 }, { grid });
    await page.waitForTimeout(300);
    s = await state();
    const word = grid ? 'valeurs' : 'lignes';
    expectDialog(`${T}, lignes du lot${grid ? ' d’une grille' : ''}, vue liée : 12 ${word} sur 340 et un long nom de vue, la question reste dans le panneau avec « Celles de la vue » en avant`, s,
      { title: grid ? 'Quelles valeurs exporter ?' : 'Quelles lignes exporter ?', message: `La vue « ${LONG_VIEW} », liée à ce widget par « Sélectionner par », n’affiche que 12 des 340 ${word} de « Clients » (d’après ses filtres enregistrés).`, buttons: ['Annuler', 'Toute la table', 'Celles de la vue'], focus: 'Celles de la vue' });
    const g = await dialogButtonsGeometry();
    check(`${T}, lignes du lot${grid ? ' d’une grille' : ''}, vue liée : avec 12 sur 340 et un long nom, les trois boutons tiennent sur une seule ligne`, threeButtonsOnOneRow(g), g);
    if (!grid) await snap(`${T}-s5q-vue-liee-340`);
    await clickDialogButton('Celles de la vue');
    const picked = await result();
    check(`${T}, lignes du lot${grid ? ' d’une grille' : ''}, vue liée : « Celles de la vue » rend les 12 lignes de la vue et son nom`, picked.done === true && picked.value && picked.value.scope === 'view' && picked.value.linked === LONG_VIEW && picked.value.rows.length === 12 && !(await isOpen()), picked);
  }
  // La vue liée qu'on ne sait pas lire : la fenêtre dit pourquoi ; « Toute la table » seule, ou avec « Celles du widget » quand le widget cache des lignes ; rien n'est mis en avant.
  await askLinked({ name: 'Récents', unreadable: 'relative' });
  await page.waitForTimeout(300);
  s = await state();
  expectDialog(`${T}, lignes du lot, vue illisible (dates relatives) : la fenêtre le dit, ne propose que « Toute la table », le focus est sur Annuler`, s,
    { title: 'Quelles lignes exporter ?', message: 'Le widget ne peut pas lire ce que la vue « Récents », liée à lui par « Sélectionner par », affiche : elle a un filtre sur des dates relatives (« les 7 derniers jours »…).', buttons: ['Annuler', 'Toute la table'], focus: 'Annuler' });
  await click(CANCEL);
  await askLinked({ name: LONG_VIEW, unreadable: 'upstream' }, { own: 12 });
  await page.waitForTimeout(300);
  s = await state();
  expectDialog(`${T}, lignes du lot, vue illisible (filtrée par un autre widget) : la fenêtre le dit, propose « Toute la table » et « Celles du widget », le focus est sur Annuler`, s,
    { title: 'Quelles lignes exporter ?', message: `Le widget ne peut pas lire ce que la vue « ${LONG_VIEW} », liée à lui par « Sélectionner par », affiche : elle est elle-même filtrée par la ligne choisie dans un autre widget.`, buttons: ['Annuler', 'Toute la table', 'Celles du widget'], focus: 'Annuler' });
  const unreadableGeometry = await dialogButtonsGeometry();
  check(`${T}, lignes du lot, vue illisible : les trois boutons tiennent sur une seule ligne dans la fenêtre, entiers et atteignables, le texte aussi`, threeButtonsOnOneRow(unreadableGeometry), unreadableGeometry);
  await snap(`${T}-s5q-vue-illisible`);
  await click(CANCEL);
  await askLinked({ name: 'Dossiers', unreadable: 'ambiguous' });
  await page.waitForTimeout(300);
  s = await state();
  expectDialog(`${T}, lignes du lot, vue non identifiée : la fenêtre dit que le widget ne sait pas quelle vue lui est liée`, s,
    { title: 'Quelles lignes exporter ?', message: 'Le widget ne sait pas quelle vue de la page lui est liée par « Sélectionner par » : plusieurs widgets de cette table ont la même adresse que lui.', buttons: ['Annuler', 'Toute la table'], focus: 'Annuler' });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(250);
  check(`${T}, lignes du lot, vue non identifiée : Entrée annule (rien n’est mis en avant)`, !(await isOpen()) && (await result()).value === null, await result());

  // 6) Galerie : « Utiliser avec une nouvelle table de données » demande le nom de la table, par-dessus l'aperçu (fenêtre de 2000).
  // Ce bouton n'existe plus que pour un modèle à schema.py sans pack, et aucun modèle du catalogue public n'en est un (ils s'installent avec leur pack) : le modèle d'essai du catalogue de dev
  // (templates-gallery-dev), posé en tête de la liste le temps de cette partie.
  await page.evaluate(async () => {
    const list = await TemplateGallery.loadManifest();
    const dev = await (await fetch('templates-gallery-dev/catalogue.json', { cache: 'no-store' })).json();
    window.__schemaEntry = Object.assign({}, dev.find(e => e.schema && !e.pack), { __base: 'templates-gallery-dev/' });
    list.unshift(window.__schemaEntry);
  });
  await realHover('#v2-new-template-group #btn-new');
  await realClick('#v2-btn-new-from-template', 1200);
  const card = await page.evaluate(() => { const rc = document.querySelector('.tpl-gallery-card').getBoundingClientRect(); return { x: rc.x + rc.width / 2, y: rc.top + 40 }; });
  await page.mouse.click(card.x, card.y);
  await page.waitForTimeout(900);
  await realClick('#tpl-preview-use-data', 500);
  s = await state();
  expectDialog(`${T}, galerie : « Nouvelle table Grist », le nom proposé est celui du schéma, sélectionné`, s,
    { title: 'Nouvelle table Grist', label: 'Nom de la nouvelle table Grist', message: null, buttons: ['Annuler', 'Créer'], focus: 'input' });
  check(`${T}, galerie : le nom proposé n’est pas vide et la fenêtre est au-dessus de l’aperçu`, s.inputValue.length > 0 && (await hitTest('#pp-dialog-modal .modal-content')).onTop, s.inputValue);
  await snap(`${T}-s6-galerie`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check(`${T}, galerie : Échap annule - l’aperçu reste ouvert, aucune table créée, le focus revient au bouton de l’aperçu`,
    await page.evaluate(() => document.getElementById('template-preview-modal').style.display !== 'none' && document.activeElement.id === 'tpl-preview-use-data')
    && await page.evaluate(() => !window.__gristStub.getActionLog().some(a => a[0] === 'AddTable' && a[1] === `Table galerie`)));
  await realClick('#tpl-preview-use-data', 500);
  await page.keyboard.type(`Table galerie ${T}`);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1200);
  check(`${T}, galerie : Entrée crée la table sous le nom tapé et ferme la galerie`,
    await page.evaluate(name => window.__gristStub.getActionLog().some(a => a[0] === 'AddTable' && a[1] === name), `Table galerie ${T}`)
    && await page.evaluate(() => document.getElementById('template-preview-modal').style.display === 'none' && document.getElementById('template-gallery-modal').style.display === 'none'));
  await page.evaluate(async () => { const list = await TemplateGallery.loadManifest(); list.splice(list.indexOf(window.__schemaEntry), 1); });

  // 7) Supprimer un fil de commentaires : la confirmation s'ouvre au clic et y RESTE (le bouton du fil réagit à l'appui, la fenêtre apparaît sous le pointeur).
  await page.evaluate(name => { Editor.setHTML('<p>Un paragraphe à commenter</p>'); document.getElementById('template-name').value = name; }, `Commentaires ${T}`);
  await realClick('#btn-save', 800);
  // Le clic referme le menu du bouton Enregistrer, souris dessus (`data-close-on-click`, depuis le 21/10) ; ouvert, il descend depuis « Historique des versions… » jusque sur la
  // première ligne du texte (et recouvre le bouton Commenter). Le pointeur s'éloigne quand même du bouton, comme avant : la vérification dit que le menu est refermé avant de viser le paragraphe.
  await page.mouse.move(40, HEIGHT - 30, { steps: 4 });
  await page.waitForTimeout(250);
  const para = await centerOf('.tiptap p');
  const saveMenuClosed = await page.evaluate(() => getComputedStyle(document.getElementById('v2-save-flyout')).display === 'none');
  check(`${T}, commentaire : le pointeur parti du bouton Enregistrer, son menu s’est refermé et le paragraphe à commenter est au premier plan`, saveMenuClosed && para.onTop, { saveMenuClosed, onTop: para.onTop });
  await page.mouse.click(para.x, para.y, { clickCount: 3 });
  await page.waitForTimeout(150);
  await realClick('#v2-btn-comment', 500);
  await realClick('.v2-comment-popup-reply', 200);
  await page.keyboard.type('Un premier message');
  await realClick('.v2-comment-popup-post', 600);
  const threadRows = () => page.evaluate(() => { const t = window.__gristStub.state.rows.Publipostage_Commentaires; return t ? t.id.length : 0; });
  check(`${T}, commentaire : le fil est posé (une ligne Grist, le bouton « Supprimer le fil » présent)`, (await threadRows()) === 1 && !!(await centerOf('.v2-comment-popup-delete')), await threadRows());
  await realClick('.v2-comment-popup-delete', 400);
  s = await state();
  expectDialog(`${T}, commentaire : « Supprimer ce fil de commentaires ? », le clic réel a ouvert la confirmation et elle est restée ouverte`, s,
    { title: 'Supprimer ce fil de commentaires ?', message: null, buttons: ['Annuler', 'Supprimer'], focus: 'Annuler' });
  await snap(`${T}-s7-commentaire`);
  await click(CANCEL);
  check(`${T}, commentaire : Annuler garde le fil et sa marque`, (await threadRows()) === 1 && !!(await centerOf('.tiptap .comment-mark')), await threadRows());
  await realClick('.v2-comment-popup-delete', 400);
  await click(OK);
  await page.waitForTimeout(700);
  check(`${T}, commentaire : « Supprimer » (clic réel) retire le fil, sa marque et ses lignes`, (await threadRows()) === 0 && !(await centerOf('.tiptap .comment-mark')), await threadRows());

  // 8) Organiser mes documents : nouveau dossier, sous-dossier, déplacer vers un dossier - la saisie est AU-DESSUS de la fenêtre (Échap ne ferme qu'elle).
  await page.evaluate(async name => {
    Editor.setHTML('<p>Modèle à ranger</p>'); document.getElementById('template-name').value = name;
    document.getElementById('btn-save').click();
  }, `Rangé ${T}`);
  await page.waitForTimeout(900);
  const tplId = await page.evaluate(() => Templates.getCurrentId());
  await page.evaluate(async ({ id, folder }) => { await TemplatePreferences.setFolder(id, folder); }, { id: tplId, folder: `Litiges ${T}` });
  await openOrganize();
  const organizeOpen = () => page.evaluate(() => document.getElementById('template-organize-modal').style.display !== 'none');
  // Les dossiers de la liste (une ligne par dossier, chemin complet) : « Nouveau dossier » écrit un vrai dossier vide (sa ligne d'état), qui reste là avec son bouton « Supprimer ».
  const folderRows = () => page.evaluate(() => Array.from(document.querySelectorAll('#template-organize-list [data-folder-path]')).map(e => ({ path: e.dataset.folderPath, del: !!e.querySelector('.tom-folder-delete-btn') })));
  const stateFolders = () => page.evaluate(() => TemplatePreferences.listStateFolders());
  await realClick('#template-organize-new-folder', 300);
  s = await state();
  expectDialog(`${T}, nouveau dossier : « Nouveau dossier » au-dessus d’Organiser, champ vide, bouton Créer`, s,
    { title: 'Nouveau dossier', label: 'Nom du nouveau dossier', message: null, value: '', buttons: ['Annuler', 'Créer'], focus: 'input' });
  check(`${T}, nouveau dossier : Organiser reste ouverte dessous`, await organizeOpen());
  await snap(`${T}-s8-nouveau-dossier`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  check(`${T}, nouveau dossier : Échap ferme la saisie SEULE, aucun dossier créé, Organiser reste ouverte`, !(await isOpen()) && await organizeOpen() && !(await folderRows()).some(r => r.path === `Archives ${T}`) && !(await stateFolders()).length, await stateFolders());
  await realClick('#template-organize-new-folder', 300);
  await page.keyboard.type(`Archives ${T}`);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(350);
  check(`${T}, nouveau dossier : Entrée crée un vrai dossier vide sous le nom tapé (sa ligne d'état est écrite, la liste le garde avec son bouton « Supprimer »)`,
    (await folderRows()).some(r => r.path === `Archives ${T}` && r.del) && (await stateFolders()).includes(`Archives ${T}`), { rows: await folderRows(), state: await stateFolders() });
  // Sous-dossier : le « + » de la ligne du dossier qui existe.
  const plusSel = `#template-organize-list [data-folder-path="Archives ${T}"] .tom-add-subfolder-btn`;
  check(`${T}, sous-dossier : le bouton « + » d’un dossier est atteignable dans la fenêtre`, !!(await centerOf(plusSel)) && (await centerOf(plusSel)).onTop);
  await realClick(plusSel, 300);
  s = await state();
  expectDialog(`${T}, sous-dossier : la même fenêtre « Nouveau dossier », qui dit dans quel dossier il se crée`, s, { title: 'Nouveau dossier', label: 'Nom du nouveau dossier', message: `Dans « Archives ${T} »`, value: '', buttons: ['Annuler', 'Créer'], focus: 'input' });
  await page.keyboard.type('Sous');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(350);
  // La liste s'ouvre dans le dossier parent (le sous-dossier y est), la fenêtre de l'explorateur montre un dossier à la fois : on remonte à la racine par le fil d'Ariane pour voir le parent.
  const subRows = await folderRows();
  await realClick('#template-organize-crumbs button', 300);
  const rootRows = await folderRows();
  check(`${T}, sous-dossier : Entrée crée le sous-dossier sous son parent (la liste s'ouvre dedans), qui n'est plus vide (plus de bouton « Supprimer »)`,
    subRows.some(r => r.path === `Archives ${T}/Sous` && r.del) && rootRows.some(r => r.path === `Archives ${T}` && !r.del), { subRows, rootRows });
  // « Supprimer » (clic réel) : le sous-dossier d'abord, puis le dossier devenu vide ; plus aucune ligne d'état, la liste de « Déplacer vers… » est vide comme avant.
  await realClick(`#template-organize-tree [data-path="Archives ${T}"]`, 300);
  await realClick(`#template-organize-list [data-folder-path="Archives ${T}/Sous"] .tom-folder-delete-btn`, 300);
  await realClick('#template-organize-crumbs button', 300);
  check(`${T}, supprimer un dossier vide : le sous-dossier part sans question, son parent redevient vide et porte « Supprimer »`,
    !(await stateFolders()).includes(`Archives ${T}/Sous`) && (await folderRows()).some(r => r.path === `Archives ${T}` && r.del), { rows: await folderRows(), state: await stateFolders() });
  await realClick(`#template-organize-list [data-folder-path="Archives ${T}"] .tom-folder-delete-btn`, 300);
  check(`${T}, supprimer un dossier vide : le dossier part, plus aucune ligne d'état`, !(await folderRows()).some(r => r.path.startsWith(`Archives ${T}`)) && !(await stateFolders()).length && await organizeOpen(), { rows: await folderRows(), state: await stateFolders() });
  // Déplacer vers…
  // Le modèle est dans un dossier : l'explorateur ne montre qu'un dossier à la fois, on l'ouvre par sa ligne de l'arbre avant de viser son bouton « Déplacer vers… ».
  const moveSel = `#template-organize-list [data-template-id="${tplId}"] .tom-move-btn`;
  const showModel = async () => {
    if (await page.evaluate(id => !!document.querySelector('#template-organize-list [data-template-id="' + id + '"]'), tplId)) return;
    const where = await page.evaluate(id => TemplatePreferences.getFolder(id) || '', tplId);
    await realClick(`#template-organize-tree [data-path="${where.replace(/"/g, '\\"')}"]`, 300);
  };
  await showModel();
  await realClick(moveSel, 300);
  s = await state();
  expectDialog(`${T}, déplacer vers un dossier : le message donne les dossiers existants, le champ porte le dossier actuel`, s,
    { title: 'Déplacer vers un dossier', message: /^Dossier \(existant ou nouveau\)\. Dossiers existants : .*Litiges/, value: `Litiges ${T}`, buttons: ['Annuler', 'Déplacer'], focus: 'input' });
  await snap(`${T}-s8-deplacer`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  const folderOf = () => page.evaluate(id => TemplatePreferences.getFolder(id), tplId);
  check(`${T}, déplacer vers un dossier : Échap ne change rien`, (await folderOf()) === `Litiges ${T}` && await organizeOpen(), await folderOf());
  await showModel();
  await realClick(moveSel, 300);
  await page.keyboard.type(`Contrats ${T}`);
  await click(OK);
  await page.waitForTimeout(600);
  check(`${T}, déplacer vers un dossier : « Déplacer » (clic réel) range le modèle dans le dossier tapé`, (await folderOf()) === `Contrats ${T}`, await folderOf());
  await showModel();
  await realClick(moveSel, 300);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await click(OK);
  await page.waitForTimeout(600);
  check(`${T}, déplacer vers un dossier : champ vidé puis « Déplacer » sort le modèle de tout dossier ('' et non « annulé »)`, !(await folderOf()), await folderOf());
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);

  // 9) Tables liées : supprimer une correspondance - le titre est la question, le message dit les modèles touchés.
  await page.evaluate(async ({ html, name }) => { Editor.setHTML(html); document.getElementById('template-name').value = name; document.getElementById('btn-save').click(); }, { html: `<p>${badge('SiAnnuaire', 'NomPrenom')}</p>`, name: `Lettre ${T}` });
  await page.waitForTimeout(900);
  await realClick('#btn-link-rules', 600);
  const rulesCount = () => page.evaluate(() => GristAPI.getAllLinkRules().length);
  const rulesBefore = await rulesCount();
  await realClick('#link-rules-list .link-rule-btn-delete', 300);
  s = await state();
  expectDialog(`${T}, correspondance : la question est le titre, le message nomme le modèle touché, sur deux lignes`, s,
    { title: 'Supprimer le lien avec « SiAnnuaire » ?', message: new RegExp(`^Utilisée dans : .*Lettre ${T}.*\\nLes #Variable de cette table dans ce modèle ne s’afficheront plus`), buttons: ['Annuler', 'Supprimer'], focus: 'Annuler' });
  await snap(`${T}-s9-correspondance`);
  await click(CANCEL);
  check(`${T}, correspondance : Annuler garde la règle, la fenêtre Tables liées reste ouverte`, (await rulesCount()) === rulesBefore && await page.evaluate(() => document.getElementById('link-rules-modal').style.display !== 'none'), await rulesCount());
  await realClick('#link-rules-list .link-rule-btn-delete', 300);
  await click(OK);
  await page.waitForTimeout(700);
  check(`${T}, correspondance : « Supprimer » (clic réel) retire la règle`, (await rulesCount()) === rulesBefore - 1, await rulesCount());
  await realClick('#link-rules-close', 300);
}

// Interface en anglais : les mêmes fenêtres, les textes de l'autre langue (titres, libellés, verbes des boutons, message d'un export avec ses nombres).
async function runEnglish() {
  const T = 'anglais';
  await page.evaluate(() => I18n.setLang('en'));
  await page.waitForTimeout(200);
  await page.evaluate(() => Editor.setHTML('<p>Text</p>'));
  await realClick('#v2-btn-image', 300);
  const imageBubble = await page.evaluate(() => ({ open: LockBubble.isOpen(), text: (document.querySelector('.pp-lockbubble-why') || {}).textContent || '' }));
  check(`${T}, image : le bouton grisé n’ouvre pas de fenêtre ; sa bulle dit, dans la langue de l’interface, de copier l’image puis de la coller`, !(await isOpen()) && imageBubble.open && /Copy the image, then paste it \(Ctrl\+V\)/.test(imageBubble.text), imageBubble);
  await realClick('#v2-btn-image', 300);
  await page.evaluate(() => { Editor.setHTML('<p>Contract</p>'); document.getElementById('template-name').value = 'Template EN'; });
  await realClick('#btn-save', 800);
  await openSaveAs();
  let s = await state();
  expectDialog(`${T}, enregistrer sous : « Save as (copy) », « Save », le premier nom libre déjà saisi`, s, { title: 'Save as (copy)', label: 'Name of the new document', message: null, value: 'Template EN (2)', buttons: ['Cancel', 'Save'], focus: 'input' });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await realClick('#btn-delete');
  s = await state();
  expectDialog(`${T}, supprimer un modèle : « Delete this document? », focus sur Cancel`, s, { title: 'Delete this document?', message: null, buttons: ['Cancel', 'Delete'], focus: 'Cancel' });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await startBatch('docx', 'zip');
  s = await state();
  expectDialog(`${T}, export DOCX en lot : le message garde ses nombres et le nom de la table`, s,
    { title: 'Export rows', message: 'Generate a DOCX for each of the 2 rows in “SiDossiers” and bundle them into a ZIP archive?', buttons: ['Cancel', 'Generate'], focus: 'Generate' });
  await click(CANCEL);
  await pickExportType('pdf');
  // Les lignes d'un lot : la question de la vue Grist, dans la langue de l'interface (une ligne affichée sur deux).
  await page.evaluate(() => { window.__gristStub.setViewRows([2]); document.getElementById('status-msg').textContent = ''; });
  await startBatch('pdf', 'merged');
  s = await state();
  expectDialog(`${T}, lignes du lot : la question, le texte et les choix sont dans la langue de l’interface`, s,
    { title: 'Which rows to export?', message: 'This widget only shows 1 of the 2 rows of “SiDossiers” (filter or “Select by” link).', buttons: ['Cancel', 'Whole table', 'Displayed row'], focus: 'Displayed row' });
  await clickDialogButton('Displayed row');
  s = await state();
  expectDialog(`${T}, lignes du lot : « Displayed row » mène à la confirmation d’une seule ligne, au singulier`, s,
    { title: 'Export rows', message: 'Generate a PDF for the row in “SiDossiers”?', buttons: ['Cancel', 'Generate'], focus: 'Generate' });
  await click(CANCEL);
  await page.evaluate(() => {
    const all = Array.from({ length: 340 }, (_, i) => ({ id: i + 1 }));
    window.__dlg = { done: false, value: undefined };
    BatchScope.pick(all, Array.from({ length: 12 }, (_, i) => i + 1), { table: 'Clients' }).then(v => { window.__dlg.done = true; window.__dlg.value = v; });
  });
  await page.waitForTimeout(300);
  s = await state();
  expectDialog(`${T}, lignes du lot : 12 lignes affichées sur 340, le texte et les boutons sont au pluriel anglais`, s,
    { title: 'Which rows to export?', message: 'This widget only shows 12 of the 340 rows of “Clients” (filter or “Select by” link).', buttons: ['Cancel', 'Whole table', 'Displayed rows'], focus: 'Displayed rows' });
  const geometryEn = await dialogButtonsGeometry();
  check(`${T}, lignes du lot : les trois boutons anglais tiennent sur une seule ligne dans la fenêtre`, threeButtonsOnOneRow(geometryEn), geometryEn);
  await click(CANCEL);
  await page.evaluate(() => window.__gristStub.setViewRows(null));
  // La vue liée par « Sélectionner par » : la question et la confirmation par le vrai menu, puis les grands nombres avec un long nom, puis la vue illisible, en anglais.
  await installLinkedPage('Dossiers en cours', { included: ['Dossier B'] });
  await page.evaluate(() => { document.getElementById('status-msg').textContent = ''; });
  await startBatch('pdf', 'merged');
  s = await state();
  expectDialog(`${T}, lignes du lot, vue liée : la question nomme la vue, le texte et les choix sont dans la langue de l’interface`, s,
    { title: 'Which rows to export?', message: 'The view “Dossiers en cours”, linked to this widget by “Select by”, only shows 1 of the 2 rows of “SiDossiers” (according to its saved filters).', buttons: ['Cancel', 'Whole table', 'The view’s row'], focus: 'The view’s row' });
  const linkedGeometryEn = await dialogButtonsGeometry();
  check(`${T}, lignes du lot, vue liée : les trois boutons anglais tiennent sur une seule ligne dans la fenêtre`, threeButtonsOnOneRow(linkedGeometryEn), linkedGeometryEn);
  await clickDialogButton('The view’s row');
  s = await state();
  expectDialog(`${T}, lignes du lot, vue liée : la confirmation nomme la vue et dit que seuls ses filtres enregistrés comptent`, s,
    { title: 'Export rows', message: 'Generate a PDF for the row in “SiDossiers”?\n\nBased on the view “Dossiers en cours”, linked to this widget by “Select by”: only its filters saved in Grist count; a filter that is not saved is ignored.', buttons: ['Cancel', 'Generate'], focus: 'Generate' });
  const noteGeometryEn = await dialogButtonsGeometry();
  check(`${T}, lignes du lot, vue liée : la confirmation anglaise et sa note tiennent dans le panneau, boutons entiers et atteignables, texte entier`, noteGeometryEn.buttons.length === 2 && noteGeometryEn.buttons.every(b => b.inBox && b.whole && b.reachable) && noteGeometryEn.messageWhole, noteGeometryEn);
  await click(CANCEL);
  await clearLinkedPage();
  await askLinked({ name: LONG_VIEW, ids: 12 });
  await page.waitForTimeout(300);
  s = await state();
  expectDialog(`${T}, lignes du lot, vue liée : 12 lignes sur 340 et un long nom, le texte et les boutons sont au pluriel anglais`, s,
    { title: 'Which rows to export?', message: `The view “${LONG_VIEW}”, linked to this widget by “Select by”, only shows 12 of the 340 rows of “Clients” (according to its saved filters).`, buttons: ['Cancel', 'Whole table', 'The view’s rows'], focus: 'The view’s rows' });
  const linkedBigEn = await dialogButtonsGeometry();
  check(`${T}, lignes du lot, vue liée : avec 12 sur 340 et un long nom, les trois boutons anglais tiennent sur une seule ligne`, threeButtonsOnOneRow(linkedBigEn), linkedBigEn);
  await click(CANCEL);
  await askLinked({ name: LONG_VIEW, unreadable: 'relative' }, { own: 12 });
  await page.waitForTimeout(300);
  s = await state();
  expectDialog(`${T}, lignes du lot, vue illisible : la fenêtre le dit en anglais, propose « Whole table » et « The widget’s rows », le focus est sur Cancel`, s,
    { title: 'Which rows to export?', message: `The widget cannot read what the view “${LONG_VIEW}”, linked to it by “Select by”, shows: it has a filter on relative dates (“last 7 days”…).`, buttons: ['Cancel', 'Whole table', 'The widget’s rows'], focus: 'Cancel' });
  const unreadableEn = await dialogButtonsGeometry();
  check(`${T}, lignes du lot, vue illisible : les trois boutons anglais tiennent sur une seule ligne dans la fenêtre`, threeButtonsOnOneRow(unreadableEn), unreadableEn);
  await click(CANCEL);
  await page.evaluate(() => window.__gristStub.setViewRows(null));
  await openOrganize();
  await realClick('#template-organize-new-folder', 300);
  s = await state();
  expectDialog(`${T}, nouveau dossier : « New folder », « Create »`, s, { title: 'New folder', label: 'New folder name', message: null, value: '', buttons: ['Cancel', 'Create'], focus: 'input' });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  await realClick('#template-organize-list [data-template-id] .tom-move-btn', 300);
  s = await state();
  // Plus aucun dossier à ce stade (le modèle a été sorti du sien plus haut) : c'est le message des « aucun dossier existant ».
  expectDialog(`${T}, déplacer vers un dossier : « Move to a folder », le message est en anglais`, s,
    { title: 'Move to a folder', message: 'Folder (new name). Leave empty for no folder.', buttons: ['Cancel', 'Move'], focus: 'input' });
  await snap('anglais-deplacer');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  await page.evaluate(() => I18n.setLang('fr'));
  await page.waitForTimeout(200);
}

await run('light');
await runSites('light');
await page.evaluate(() => Settings.setTheme('dark'));
await page.waitForTimeout(150);
await run('dark');
await runSites('dark');
await runEnglish();

check('aucune boîte native (prompt, confirm, alert) ne s’est ouverte', nativeDialogs.length === 0, nativeDialogs);
check('aucune erreur JavaScript pendant le parcours', pageErrors.length === 0, pageErrors);

await browser.close();
server.close();
console.log(`\n${total - failures}/${total} passés`);
process.exit(failures ? 1 : 0);
