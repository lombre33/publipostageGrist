#!/usr/bin/env node
// MESURE (pas un essai qui passe ou échoue) : ce que coûte une grille à mesure qu'elle grandit, dans un vrai navigateur, à la taille du panneau de Grist (700 x 400). Consigne 142 de GFS : le plafond de cases d'un
// classeur Excel importé (MAX_CELLS de js/grid-xlsx-import.js) ne se garde que s'il protège d'un vrai gel ; cet outil en donne les chiffres. Pour chaque taille (nombre de cases = lignes x colonnes, les colonnes fixes) :
//   - l'ouverture : du classeur donné au sélecteur de fichier (le vrai clic de « + > Un Excel… ») à la grille affichée, repos compris (deux images et plus aucune longue tâche) ;
//   - la frappe : le temps d'une touche, du geste à l'image suivante (deux images de plus de l'aller-retour du navigateur d'essai, quelques ms), médiane, 95e centile et pire ; les longues tâches (plus de 50 ms) pendant la frappe
//     et les deux secondes qui suivent (l'enregistrement automatique, l'historique) ;
//   - le clic dans une case (le changement de sélection) ;
//   - le défilement : des coups de molette, l'intervalle entre deux images (médiane, 95e centile, pire) ;
//   - le modèle enregistré (octets) ;
//   - avec --profile : le profil du processeur pendant la frappe (les fonctions qui y passent le plus de temps).
// Les plafonds du code (lignes, colonnes, cases) sont levés pour la mesure (la page lit js/grid-xlsx-import.js réécrit) : on mesure la grille, pas le refus.
// Lancé seul : node dev-tests/measure-grid-size.mjs [--sizes 5000,6840,20000,50000] [--cols 40] [--throttle 1,4] [--profile 50000] [--port 8990] [--shots dossier]
//   --throttle : le ralentissement du processeur du navigateur d'essai (1 = celui du poste ; 4 = un poste quatre fois plus lent, Emulation.setCPUThrottlingRate).
import { mkdtemp, writeFile, readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from './gfs-page.mjs';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const CACHE = join(ROOT, 'dev-tests', '.offline-cache');
const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback; };
const SIZES = String(arg('sizes', '5000,6840,20000,50000')).split(',').map(Number);
const COLS = Number(arg('cols', '40'));
// --shapes 2000x10,5000x4 : des grilles de LIGNES x COLONNES données (le coût ne suit pas que le nombre de cases : chaque ligne et chaque colonne a son en-tête) ; remplace --sizes.
const SHAPES = arg('shapes', '') ? String(arg('shapes', '')).split(',').map(one => one.split('x').map(Number)) : null;
const THROTTLES = String(arg('throttle', '1')).split(',').map(Number);
const PROFILE = arg('profile', '') ? Number(arg('profile', '')) : 0;
const SHOTS = arg('shots', '');
const PORT = Number(arg('port', process.env.MEASURE_GRID_PORT || 8990));
if (SHOTS) await mkdir(SHOTS, { recursive: true });

const t = await start({ name: 'measure-grid-size', port: PORT });

// Les plafonds levés : le code de l'import, réécrit à la volée ; ExcelJS, servi par le miroir hors-ligne quand il existe.
async function lift(page) {
  await page.route('**/js/grid-xlsx-import.js*', async (route) => {
    const source = (await readFile(join(ROOT, 'js', 'grid-xlsx-import.js'), 'utf8'))
      .replace(/const MAX_ROWS = \d+;/, 'const MAX_ROWS = 1e9;').replace(/const MAX_COLS = \d+;/, 'const MAX_COLS = 1e9;').replace(/const MAX_CELLS = \d+;/, 'const MAX_CELLS = 1e12;');
    await route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: source });
  });
  if (existsSync(join(CACHE, 'umd/exceljs.min.js'))) {
    await page.route(/^https:\/\/cdn\.jsdelivr\.net\/npm\/exceljs@[\d.]+\/dist\/exceljs\.min\.js$/, async route => route.fulfill({
      status: 200, contentType: 'text/javascript; charset=utf-8', headers: { 'Access-Control-Allow-Origin': '*' }, body: await readFile(join(CACHE, 'umd/exceljs.min.js'), 'utf8'),
    }));
  }
}

// Un classeur « de tous les jours », fabriqué dans la page par ExcelJS : une ligne de titres en gras sur fond, des textes courts et longs, des nombres au format français, des dates, des traits fins autour de chaque case,
// des colonnes de largeurs différentes. Rend les octets (base64).
async function workbookBase64(page, rows, cols) {
  return page.evaluate(async ({ rows, cols }) => {
    await ExportEngines.ensure('xlsx');
    await XlsxExport.ensureExcelLibLoaded();
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Suivi');
    const thin = { style: 'thin', color: { argb: 'FF999999' } };
    const box = { top: thin, left: thin, bottom: thin, right: thin };
    const names = ['Dupont', 'Martin', 'Bernard', 'Petit', 'Durand', 'Leroy', 'Moreau', 'Simon'];
    const firsts = ['Marie', 'Jean', 'Camille', 'Lucas', 'Emma', 'Hugo', 'Léa', 'Louis'];
    const services = ['Direction régionale', 'Service des ressources humaines', 'Pôle numérique', 'Mission qualité', 'Secrétariat général'];
    const kinds = ['text', 'text', 'number', 'text', 'date', 'number', 'long', 'text'];
    ws.columns = Array.from({ length: cols }, (_, c) => ({ width: kinds[c % kinds.length] === 'long' ? 42 : kinds[c % kinds.length] === 'text' ? 18 : 12 }));
    const header = ws.addRow(Array.from({ length: cols }, (_, c) => 'Colonne ' + (c + 1)));
    header.eachCell((cell) => { cell.font = { bold: true }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E1F2' } }; cell.border = box; });
    for (let r = 1; r < rows; r++) {
      const values = Array.from({ length: cols }, (_, c) => {
        const kind = kinds[c % kinds.length];
        if (kind === 'number') return Math.round((r * 37 + c * 11) % 9973) / 7;
        if (kind === 'date') return new Date(Date.UTC(2026, (r + c) % 12, 1 + ((r * 3 + c) % 28)));
        if (kind === 'long') return 'Dossier suivi par ' + firsts[(r + c) % 8] + ' ' + names[(r * 3 + c) % 8] + ', à relancer avant la fin du mois';
        return c % 3 === 0 ? names[(r + c) % 8] : c % 3 === 1 ? firsts[(r * 5 + c) % 8] : services[(r + c) % 5];
      });
      const row = ws.addRow(values);
      row.eachCell((cell, c) => {
        cell.border = box;
        const kind = kinds[(c - 1) % kinds.length];
        if (kind === 'number') cell.numFmt = '#,##0.00';
        if (kind === 'date') cell.numFmt = 'dd/mm/yyyy';
      });
    }
    const bytes = new Uint8Array(await wb.xlsx.writeBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  }, { rows, cols });
}

const boxOf = (page, selector) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}, selector);

// Le geste complet de « + > Un Excel… » : le survol, la ligne, le vrai clic, le vrai sélecteur de fichier.
async function openChooser(page) {
  const waiting = page.waitForEvent('filechooser', { timeout: 10000 }).catch(() => null);
  await page.evaluate(() => 0);
  await page.waitForTimeout(250);
  const plus = await boxOf(page, '#btn-new');
  await page.mouse.move(plus.x, plus.y, { steps: 3 });
  await page.waitForTimeout(350);
  const row = await boxOf(page, '#v2-btn-import-xlsx');
  await page.mouse.move(row.x, row.y, { steps: 4 });
  await page.mouse.click(row.x, row.y);
  const chooser = await waiting;
  await page.mouse.move(690, 390);
  return chooser;
}

const quantile = (values, q) => { if (!values.length) return null; const sorted = values.slice().sort((a, b) => a - b); return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]; };
const ms = n => (n == null ? '-' : n >= 100 ? String(Math.round(n)) : n.toFixed(1));
const frames = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

// Les longues tâches et les images lentes vues par la page.
const OBSERVE = `
  window.__perf = { tasks: [], frames: [], loaf: [] };
  try { new PerformanceObserver(l => l.getEntries().forEach(e => window.__perf.tasks.push({ at: e.startTime, dur: e.duration }))).observe({ type: 'longtask', buffered: true }); } catch (e) {}
  try { new PerformanceObserver(l => l.getEntries().forEach(e => window.__perf.loaf.push({ at: e.startTime, dur: e.duration, blocking: e.blockingDuration, scripts: (e.scripts || []).map(s => ({ fn: s.sourceFunctionName, url: (s.sourceURL || '').split('/').pop().split('?')[0], dur: Math.round(s.duration), kind: s.invokerType })) }))).observe({ type: 'long-animation-frame', buffered: true }); } catch (e) {}
`;

async function measureSize(cells, throttle, shape) {
  const rows = shape ? shape[0] : Math.max(2, Math.round(cells / COLS));
  const cols = shape ? shape[1] : COLS;
  const real = rows * cols;
  const label = `${real} cases (${rows} lignes x ${cols} colonnes), processeur /${throttle}`;
  console.log(`\n=== ${label} ===`);
  const { page, context } = await t.openPage({ hosted: false, init: OBSERVE, before: lift });
  const client = await context.newCDPSession(page);
  const dir = await mkdtemp(join(tmpdir(), 'measure-grid-'));
  const file = join(dir, 'suivi.xlsx');
  await writeFile(file, Buffer.from(await workbookBase64(page, rows, cols), 'base64'));
  const fileBytes = (await readFile(file)).length;
  if (throttle > 1) await client.send('Emulation.setCPUThrottlingRate', { rate: throttle });

  // 1) L'ouverture.
  const chooser = await openChooser(page);
  if (!chooser) { console.log('  ! le sélecteur de fichier ne s\'est pas ouvert'); await context.close(); return null; }
  const opening = Date.now();
  await chooser.setFiles(file);
  await page.waitForFunction(() => { try { return GridEditor.isActive() && document.querySelectorAll('.v2-grid-colhead').length > 0; } catch (e) { return false; } }, null, { timeout: 600000, polling: 100 });
  const shown = Date.now() - opening;
  // Le repos : plus de longue tâche pendant une seconde.
  let quietSince = Date.now();
  let seen = await page.evaluate(() => window.__perf.tasks.length);
  while (Date.now() - quietSince < 1000) {
    await page.waitForTimeout(200);
    const now = await page.evaluate(() => window.__perf.tasks.length);
    if (now !== seen) { seen = now; quietSince = Date.now(); }
  }
  const settled = Date.now() - opening - 1000;
  await frames(page);
  const openTasks = await page.evaluate(() => window.__perf.tasks.filter(x => x.dur > 100).map(x => Math.round(x.dur)));
  const info = await page.evaluate(() => {
    const table = document.querySelector('.tiptap table');
    const status = document.getElementById('status-msg');
    const stored = window.__gristStub && window.__gristStub.state && window.__gristStub.state.rows && window.__gristStub.state.rows.Publipostage_Modeles;
    let modelBytes = 0;
    if (stored && stored.Contenu) stored.Contenu.forEach((c) => { modelBytes = Math.max(modelBytes, String(c || '').length); });
    return { cells: table ? table.querySelectorAll('td,th').length : 0, nodes: document.querySelectorAll('*').length, modelBytes, status: status ? status.textContent : '', docSize: EditorCore.getEditor().state.doc.content.size };
  });
  console.log(`  ouverture : grille affichée en ${shown} ms, au repos en ${settled} ms ; ${info.cells} cases dans la page, ${info.nodes} éléments, modèle écrit ${info.modelBytes} octets (classeur ${fileBytes} octets) ; longues tâches > 100 ms : [${openTasks.join(', ')}]`);
  if (!info.cells) console.log('  ! la grille ne montre aucune case : ' + info.status);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `grille-${real}-x${throttle}.png`) });

  // 2) Le clic dans une case, puis la frappe.
  const cellBox = async (row, col) => page.evaluate(([r, c]) => {
    const trs = document.querySelectorAll('.tiptap table tr');
    const tr = trs[Math.min(r, trs.length - 1)];
    const td = tr && tr.children[Math.min(c, tr.children.length - 1)];
    if (!td) return null;
    const b = td.getBoundingClientRect();
    return { x: b.x + Math.min(b.width / 2, 40), y: b.y + b.height / 2, inside: b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight };
  }, [row, col]);
  const clicks = [];
  for (const [r, c] of [[2, 1], [3, 2], [4, 1], [2, 3], [5, 2], [3, 1], [4, 2], [2, 2]]) {
    const b = await cellBox(r, c);
    if (!b) continue;
    const from = Date.now();
    await page.mouse.click(b.x, b.y);
    await frames(page);
    clicks.push(Date.now() - from);
  }
  // Repère pour retrancher le va-et-vient du navigateur d'essai : une image à vide.
  const idle = [];
  for (let i = 0; i < 8; i++) { const from = Date.now(); await frames(page); idle.push(Date.now() - from); }
  console.log(`  clic dans une case : médiane ${ms(quantile(clicks, 0.5))} ms, pire ${ms(Math.max(...clicks))} ms (deux images à vide : ${ms(quantile(idle, 0.5))} ms)`);

  const target = await cellBox(3, 2);
  await page.mouse.click(target.x, target.y);
  await frames(page);
  if (PROFILE === real) { await client.send('Profiler.enable'); await client.send('Profiler.setSamplingInterval', { interval: 250 }); await client.send('Profiler.start'); }
  const before = await page.evaluate(() => ({ tasks: window.__perf.tasks.length, loaf: window.__perf.loaf.length }));
  const keys = [];
  const toKey = [];
  const text = 'Relancer avant vendredi pour le dossier';
  for (const ch of text) {
    const from = Date.now();
    await page.keyboard.press(ch === ' ' ? 'Space' : ch);
    const pressed = Date.now() - from;
    await frames(page);
    toKey.push(pressed);
    keys.push(Date.now() - from);
    await page.waitForTimeout(40);
  }
  await page.waitForTimeout(2000);
  let profile = null;
  if (PROFILE === real) profile = (await client.send('Profiler.stop')).profile;
  const typed = await page.evaluate(() => { const td = document.querySelector('.tiptap .selectedCell, .tiptap td:focus-within'); return { active: !!document.activeElement && !!document.activeElement.closest('.tiptap'), text: EditorCore.getEditor().state.doc.textContent.includes('Relancer avant vendredi pour le dossier') }; });
  const after = await page.evaluate(() => ({ tasks: window.__perf.tasks.slice(), loaf: window.__perf.loaf.slice() }));
  const newTasks = after.tasks.slice(before.tasks);
  const newLoaf = after.loaf.slice(before.loaf);
  console.log(`  frappe (${text.length} touches, le texte est bien dans le modèle : ${typed.text}) : médiane ${ms(quantile(keys, 0.5))} ms, 95e centile ${ms(quantile(keys, 0.95))} ms, pire ${ms(Math.max(...keys))} ms (la touche seule : médiane ${ms(quantile(toKey, 0.5))} ms, pire ${ms(Math.max(...toKey))} ms)`);
  console.log(`  longues tâches pendant la frappe et les 2 s après : ${newTasks.length} (pire ${ms(Math.max(0, ...newTasks.map(x => x.dur)))} ms) ; images longues : ${newLoaf.length} (pire ${ms(Math.max(0, ...newLoaf.map(x => x.dur)))} ms, blocage ${ms(Math.max(0, ...newLoaf.map(x => x.blocking)))} ms)`);
  const worst = newLoaf.slice().sort((a, b) => b.dur - a.dur)[0];
  if (worst) console.log('    la pire image : ' + JSON.stringify(worst.scripts.slice(0, 6)));

  // 3) Le défilement : des coups de molette, l'intervalle entre deux images.
  const scrollBox = await cellBox(3, 2);
  await page.mouse.move(scrollBox.x, scrollBox.y);
  await page.evaluate(() => { window.__perf.frames = []; let last = performance.now(); window.__perf.stop = false; const tick = (now) => { window.__perf.frames.push(now - last); last = now; if (!window.__perf.stop) requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  const scrollFrom = Date.now();
  for (let i = 0; i < 30; i++) { await page.mouse.wheel(0, 160); await page.waitForTimeout(16); }
  for (let i = 0; i < 12; i++) { await page.mouse.wheel(200, 0); await page.waitForTimeout(16); }
  await page.waitForTimeout(300);
  const scrolled = await page.evaluate(() => { window.__perf.stop = true; const out = window.__perf.frames.slice(2); let y = 0; let x = 0; document.querySelectorAll('*').forEach((el) => { if (el.scrollTop > y) y = el.scrollTop; if (el.scrollLeft > x) x = el.scrollLeft; }); return { frames: out, y: Math.max(y, Math.round(window.scrollY)), x: Math.max(x, Math.round(window.scrollX)) }; });
  console.log(`  défilement (30 coups verticaux puis 12 horizontaux, ${Date.now() - scrollFrom} ms, jusqu'à y=${scrolled.y}, x=${scrolled.x}) : intervalle entre images médiane ${ms(quantile(scrolled.frames, 0.5))} ms, 95e centile ${ms(quantile(scrolled.frames, 0.95))} ms, pire ${ms(Math.max(...scrolled.frames))} ms ; images de plus de 50 ms : ${scrolled.frames.filter(x => x > 50).length} sur ${scrolled.frames.length}`);

  if (profile) {
    const byId = new Map(profile.nodes.map(n => [n.id, n]));
    const self = new Map();
    profile.samples.forEach((id, i) => { const n = byId.get(id); const key = `${n.callFrame.functionName || '(anonyme)'} ${String(n.callFrame.url || '').split('/').pop().split('?')[0]}:${n.callFrame.lineNumber + 1}`; self.set(key, (self.get(key) || 0) + (profile.timeDeltas[i] || 0)); });
    const total = Array.from(self.values()).reduce((a, b) => a + b, 0);
    console.log(`  profil du processeur pendant la frappe (${Math.round(total / 1000)} ms échantillonnés) : les fonctions où le temps se passe`);
    Array.from(self.entries()).sort((a, b) => b[1] - a[1]).slice(0, 16).forEach(([key, us]) => console.log(`    ${String(Math.round(us / 1000)).padStart(6)} ms  ${key}`));
    // Le temps « inclus » : pour chaque échantillon, la fonction et tous ses appelants (une fois chacun) ; dit QUI appelle ce qui coûte.
    const parent = new Map();
    profile.nodes.forEach(n => (n.children || []).forEach(child => parent.set(child, n.id)));
    const keyOf = (n) => `${n.callFrame.functionName || '(anonyme)'} ${String(n.callFrame.url || '').split('/').pop().split('?')[0]}:${n.callFrame.lineNumber + 1}`;
    const inclusive = new Map();
    profile.samples.forEach((id, i) => {
      const seen = new Set();
      for (let at = id; at != null; at = parent.get(at)) { const key = keyOf(byId.get(at)); if (!seen.has(key)) { seen.add(key); inclusive.set(key, (inclusive.get(key) || 0) + (profile.timeDeltas[i] || 0)); } }
    });
    console.log('  temps inclus (la fonction et ce qu\'elle appelle) :');
    Array.from(inclusive.entries()).filter(([key]) => !/^\((root|idle|program|garbage collector)\)/.test(key)).sort((a, b) => b[1] - a[1]).slice(0, 26).forEach(([key, us]) => console.log(`    ${String(Math.round(us / 1000)).padStart(6)} ms  ${key}`));
  }
  await context.close();
  return { real, rows, cols, throttle, shown, settled, openTasks, clicks: quantile(clicks, 0.5), keyMedian: quantile(keys, 0.5), keyP95: quantile(keys, 0.95), keyWorst: Math.max(...keys), tasks: newTasks.length, taskWorst: Math.max(0, ...newTasks.map(x => x.dur)), frameP95: quantile(scrolled.frames, 0.95), frameWorst: Math.max(...scrolled.frames), modelBytes: info.modelBytes };
}

const results = [];
for (const throttle of THROTTLES) for (const size of (SHAPES || SIZES)) results.push(SHAPES ? await measureSize(0, throttle, size) : await measureSize(size, throttle));
console.log('\n=== Synthèse (ms ; les chiffres sont ceux de CE poste : comparer les tailles entre elles) ===');
console.log('cases    | forme      | proc | ouverture(repos) | clic | touche méd./p95/pire | longues tâches (pire) | image p95/pire | modèle (octets)');
results.filter(Boolean).forEach(r => console.log(`${String(r.real).padEnd(8)} | ${(r.rows + 'x' + r.cols).padEnd(10)} | /${r.throttle}   | ${String(r.shown).padStart(6)} (${String(r.settled).padStart(6)})  | ${ms(r.clicks).padStart(5)} | ${ms(r.keyMedian).padStart(6)} / ${ms(r.keyP95).padStart(6)} / ${ms(r.keyWorst).padStart(6)} | ${String(r.tasks).padStart(3)} (${ms(r.taskWorst).padStart(6)}) | ${ms(r.frameP95).padStart(6)} / ${ms(r.frameWorst).padStart(6)} | ${r.modelBytes}`));
await t.finish();
