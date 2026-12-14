#!/usr/bin/env node
// Le BANC de fidélité de l'import Word : pour chaque modèle de dev-tests/word-bench/models.js (un .docx écrit dans la page), il
//  1. rend la RÉFÉRENCE : le fichier ouvert par LibreOffice (soffice → PDF, `pdftotext -bbox` : chaque mot, sa page, sa place) - LibreOffice coupe les pages comme Word sur ces fichiers (vérifié sur une convention de 3 pages,
//     même dernière ligne de la page 1) ; le vrai Word n'est pas dans le bac à sable ;
//  2. IMPORTE le fichier dans le vrai widget par le vrai menu « Importer un Word… » (vrai sélecteur de fichier) et lit, dans le DOM, chaque mot posé (sa page par les coutures, sa place) ;
//  3. RÉ-EXPORTE le document importé en Word (DocxExport, comme le bouton) et le fait rendre à son tour par LibreOffice ;
//  4. compare mot à mot : le texte, le nombre de pages, où chaque page commence (écart en mots), la place des mots (écart en px à gauche, écart vertical depuis la première ligne de leur page), les retours à la ligne.
// Sortie : un tableau (une ligne par modèle) et `report.json` dans le dossier de sortie ; `--images` garde, pour les modèles hors tolérance, la page de référence et celle de l'éditeur côte à côte.
// Usage : node dev-tests/word-bench/run-bench.mjs [--out <dossier>] [--only id,id] [--family nom] [--no-export] [--images] [--tolerance px] [--external <dossier de .docx>]
// `--external` ajoute au banc les vrais .docx d'un dossier (documents d'Antoine, modèles trouvés) : id `ext-<nom du fichier>`, famille `externe`.
// (a besoin de `soffice` et de `pdftotext` ; sans eux le banc le dit et s'arrête : ce n'est pas un échec des groupes d'essais.) Lancé seul, jamais par run-headless.mjs : plusieurs minutes.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, readdirSync, copyFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { start, seedModels } from '../gfs-page.mjs';
import { clickHoverRow } from '../load-lib.mjs';

const args = process.argv.slice(2);
const flag = name => args.includes('--' + name);
const option = (name, fallback) => { const i = args.indexOf('--' + name); return i >= 0 && args[i + 1] ? args[i + 1] : fallback; };
const OUT = resolve(option('out', process.env.WORD_BENCH_OUT || '/tmp/word-bench-out'));
const ONLY = (option('only', '') || '').split(',').filter(Boolean);
const FAMILY = option('family', '');
const TOL = Number(option('tolerance', 4));
const WIDTH = Number(process.env.WORD_BENCH_WIDTH) || 1320;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const have = cmd => { try { execFileSync('which', [cmd], { stdio: 'ignore' }); return true; } catch (e) { return false; } };
if (!have('soffice') || !have('pdftotext')) { console.log('Le banc a besoin de soffice (LibreOffice) et de pdftotext (poppler) : absents, rien à comparer.'); process.exit(0); }

for (const dir of ['docx', 'ref', 'reexport', 'img']) mkdirSync(join(OUT, dir), { recursive: true });

// ---- LibreOffice : le rendu de référence --------------------------------------------------------------------------------------------------------------------------------------------------------
function render(dir, ids, outDir) {
  const files = ids.map(id => join(dir, id + '.docx')).filter(existsSync);
  if (!files.length) return;
  for (let i = 0; i < files.length; i += 12) {
    try { execFileSync('soffice', ['--headless', '-env:UserInstallation=file:///tmp/word-bench-lo-profile', '--convert-to', 'pdf', '--outdir', outDir, ...files.slice(i, i + 12)], { stdio: 'ignore', timeout: 240000 }); } catch (e) { console.log('soffice : ' + String(e.message).slice(0, 120)); }
  }
}
// Les mots d'un PDF : { page, x, y, w, h, t } en px (96 dpi), et la taille des pages.
function wordsOfPdf(pdf) {
  if (!existsSync(pdf)) return null;
  const html = execFileSync('pdftotext', ['-bbox', pdf, '-'], { maxBuffer: 64 * 1024 * 1024 }).toString('utf8');
  const words = [];
  const pages = [];
  const K = 96 / 72;
  let page = 0;
  for (const m of html.matchAll(/<page width="([\d.]+)" height="([\d.]+)">|<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)) {
    if (m[1]) { page++; pages.push({ w: Number(m[1]) * K, h: Number(m[2]) * K }); continue; }
    const text = m[7].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
    words.push({ page, x: Number(m[3]) * K, y: Number(m[4]) * K, w: (Number(m[5]) - Number(m[3])) * K, h: (Number(m[6]) - Number(m[4])) * K, t: text });
  }
  return { words, pages };
}
// La page du fichier : taille et marges en px, lues dans le XML (la dernière `w:sectPr` du corps).
function pageOfDocx(file) {
  const xml = execFileSync('unzip', ['-p', file, 'word/document.xml'], { maxBuffer: 64 * 1024 * 1024 }).toString('utf8');
  const all = [...xml.matchAll(/<w:pgMar [^>]*>/g)];
  const mar = all.length ? all[0][0] : '';
  const get = (src, name, d) => { const m = new RegExp(name + '="(-?\\d+)"').exec(src); return m ? Number(m[1]) : d; };
  const sz = (/<w:pgSz [^>]*>/.exec(xml) || [''])[0];
  const K = 96 / 1440;
  return { w: get(sz, 'w:w', 11906) * K, h: get(sz, 'w:h', 16838) * K, top: get(mar, 'w:top', 1417) * K, bottom: get(mar, 'w:bottom', 1417) * K, left: get(mar, 'w:left', 1417) * K, right: get(mar, 'w:right', 1417) * K };
}

const norm = t => t.normalize('NFKC').replace(/[   ]/g, ' ').replace(/[’‘]/g, "'").replace(/[“”«»]/g, '"').replace(/[­​]/g, '')
  // Les points de conduite : Word et l'éditeur n'en alignent pas le même nombre (les points de Word suivent la grille des crans) ; une suite de quatre signes ou plus se lit comme trois.
  .replace(/([.·_-])\1{3,}/g, '$1$1$1').trim();
// Les mots du CORPS d'un rendu de référence : ceux qui ne sont pas tout entiers dans une marge (en-tête, pied de page).
// Le signe d'une puce ou d'un numéro de liste (« • », « - », « ▪ », « 1. », « a) », « iv. ») : le PDF de référence le rend comme un mot, l'éditeur le dessine hors du texte (`::marker`), qu'aucune mesure du texte ne lit ; il n'est pas un mot du
// document. Un seul mot qui commence sa ligne, suivi du texte plus loin (un trou de plus de 12 px : une espace tapée en fait moins de 8) : le signe d'une liste (un « 1. » tapé dans le texte est suivi d'une espace de 3 px).
const MARKER_WORD = /^(?:[•◦▪■●○o·–—*°\-]|Article|\(?[0-9]{1,3}(?:\.[0-9]{1,3})*[.)]?|\(?[a-zA-Z][.)]|\(?[ivxIVX]{1,5}[.)])$/;
function withoutListMarkers(words) {
  // L'extraction du PDF range les signes de même police ensemble, pas dans l'ordre de lecture : on cherche, sur la page, le mot de la même ligne qui suit le signe (plus de 6 px à droite) et on s'assure que rien ne le touche à gauche.
  const sameLine = (a, b) => a.page === b.page && Math.abs((a.y + a.h / 2) - (b.y + b.h / 2)) < Math.min(a.h, b.h) / 2;
  return words.filter((w) => {
    if (!MARKER_WORD.test(w.t)) return true;
    const mates = words.filter(other => other !== w && sameLine(w, other));
    const touchedLeft = mates.some(other => !MARKER_WORD.test(other.t) && other.x + other.w > w.x - 6 && other.x < w.x);
    const textAfter = mates.some(other => !MARKER_WORD.test(other.t) && other.x - (w.x + w.w) > 12 && other.x - (w.x + w.w) < 120);
    return touchedLeft || !textAfter;
  });
}
function bodyWords(ref, geometry) {
  const sheet = ref.pages[0] || { h: geometry.h };
  return withoutListMarkers(ref.words.filter((w) => { const top = geometry.top - 2; const bottom = sheet.h - geometry.bottom + 2; return norm(w.t) && w.y + w.h / 2 > top && w.y + w.h / 2 < bottom; }));
}

// Les mots des MARGES (en-tête, pied de page, numéro de page) : ceux que bodyWords écarte. Comparés page par page, par le texte, la place du mot le plus proche (un en-tête manquant, un numéro à gauche au lieu de droite).
function zoneWords(ref, geometry) {
  const body = new Set(bodyWords(ref, geometry));
  return ref.words.filter(w => norm(w.t) && !body.has(w));
}
function compareZones(refZone, outZone) {
  const pool = new Map();
  outZone.forEach((w) => { const k = w.page + '|' + norm(w.t); if (!pool.has(k)) pool.set(k, []); pool.get(k).push(w); });
  let missing = 0;
  const moves = [];
  refZone.forEach((w) => {
    const list = pool.get(w.page + '|' + norm(w.t));
    if (!list || !list.length) { missing++; return; }
    let best = 0;
    list.forEach((o, at) => { if (Math.hypot(o.x - w.x, o.y - w.y) < Math.hypot(list[best].x - w.x, list[best].y - w.y)) best = at; });
    const o = list.splice(best, 1)[0];
    moves.push(Math.max(Math.abs(o.x - w.x), Math.abs(o.y - w.y)));
  });
  let extra = 0;
  pool.forEach((list) => { extra += list.length; });
  const sorted = moves.slice().sort((a, b) => a - b);
  return { ref: refZone.length, missing, extra, moveMax: r1(sorted.length ? sorted[sorted.length - 1] : 0) };
}

// ---- La comparaison ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
// Appariement des mots par plus longue sous-suite commune (les textes sont presque toujours identiques).
function align(a, b) {
  const n = a.length, m = b.length;
  // Un long document (des milliers de mots) : la plus longue sous-suite commune coûterait trop ; les deux textes sont presque identiques, on avance de front et, à chaque écart, on saute le plus petit nombre de mots qui les remet en face.
  if (n * m > 9e6) {
    const out = [];
    let x = 0, y = 0;
    while (x < n && y < m) {
      if (a[x] === b[y]) { out.push([x, y]); x++; y++; continue; }
      let found = false;
      for (let d = 1; d <= 60 && !found; d++) {
        if (x + d < n && a[x + d] === b[y] && a[x + d + 1] === b[y + 1]) { x += d; found = true; } else if (y + d < m && a[x] === b[y + d] && a[x + 1] === b[y + d + 1]) { y += d; found = true; }
      }
      if (!found) { x++; y++; }
    }
    return out;
  }
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const pairs = [];
  let i = 0, j = 0;
  while (i < n && j < m) { if (a[i] === b[j]) { pairs.push([i, j]); i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++; }
  return pairs;
}
function stats(values) {
  if (!values.length) return { mean: 0, p95: 0, max: 0 };
  const abs = values.map(Math.abs).sort((x, y) => x - y);
  return { mean: abs.reduce((s, v) => s + v, 0) / abs.length, p95: abs[Math.min(abs.length - 1, Math.floor(abs.length * 0.95))], max: abs[abs.length - 1] };
}
const r1 = v => Math.round(v * 10) / 10;
// `refWords` : les mots de LibreOffice (corps) ; `edWords` : ceux de l'éditeur (DOM, avec `first` = premier mot de son bloc) ou du ré-export rendu par LibreOffice ; `refStarts` : les rangs, dans refWords, des premiers mots de paragraphe
// (null : on les lit dans `edWords[].first`) ; `textWidth` : la largeur de ligne en px (pour reconnaître une coupure « à égalité »).
// Les retours à la ligne se jouent parfois à moins d'un demi-pixel (LibreOffice et Chromium n'ont pas exactement les mêmes largeurs de mots) : un paragraphe dont une ligne tient à 3 px près de la marge est dit « à égalité »
// (`ties`), ses lignes en plus ou en moins ne comptent pas comme un défaut de mise en page ; tout le reste est un écart réel.
// L'ordre de lecture : par page, par ligne (même hauteur à 0,45 hauteur de mot près : à une demi-hauteur, deux colonnes dont les lignes sont décalées d'exactement une demi-hauteur se groupaient d'un côté et pas de l'autre, la référence ayant des mots à 16,4 px et l'éditeur à 16), puis de gauche à droite. `pdftotext` range les mots d'une ligne à colonnes (crans de tabulation, tableaux) colonne par colonne :
// la même page lue par le DOM, ligne par ligne, ne s'apparie plus mot à mot alors que le texte est le même.
function readingOrder(words) {
  const byY = words.slice().sort((p, q) => p.page - q.page || (p.y + p.h / 2) - (q.y + q.h / 2));
  const lines = [];
  byY.forEach((w) => {
    const line = lines[lines.length - 1];
    if (line && line.page === w.page && Math.abs(line.y - (w.y + w.h / 2)) < Math.min(line.h, w.h) * 0.45) line.words.push(w);
    else lines.push({ page: w.page, y: w.y + w.h / 2, h: w.h, words: [w] });
  });
  return lines.flatMap(line => line.words.sort((p, q) => p.x - q.x));
}
// Les points de conduite : LibreOffice les colle au chiffre de page (« de.....3 » est UN mot), l'éditeur les écrit dans la case du texte (« de..... » puis « 3 ») et n'en aligne pas le même nombre (ceux de Word suivent la grille des
// crans) : on coupe chaque mot autour d'une suite de quatre signes de conduite ou plus, des deux côtés, et on ne garde pas les points. Le morceau de gauche garde le bord gauche du mot, celui de droite son bord droit (largeur
// d'un signe : une demi-hauteur de mot, un chiffre ou une lettre moyenne).
function splitLeaders(words) {
  return words.flatMap((w) => {
    const parts = w.t.split(/([.·_-]{4,})/).filter(Boolean);
    if (parts.length < 2) return [w];
    const em = w.h * 0.5;
    const kept = parts.map((t, k) => ({ t, k })).filter(piece => !/^[.·_-]{4,}$/.test(piece.t));
    return kept.map((piece) => {
      const width = piece.t.length * em;
      const out = Object.assign({}, w, { t: piece.t, w: width, x: piece.k === 0 ? w.x : w.x + w.w - width });
      if (piece.k > 0) { delete out.first; out._cont = true; }
      return out;
    });
  });
}
function compare(refWords, edWords, pagesRef, pagesEd, refStarts, textWidth, edTops) {
  refWords = splitLeaders(refWords);
  edWords = splitLeaders(edWords);
  let a = refWords.map(w => norm(w.t));
  let b = edWords.map(w => norm(w.t));
  let pairs = align(a, b);
  if (!pairs) return { error: 'texte trop long pour l\'appariement' };
  // Le même texte dans un autre ordre (colonnes) : on compare les deux listes dans l'ordre de lecture, si cela apparie plus de mots.
  if (pairs.length < Math.max(a.length, b.length)) {
    const sortedRef = readingOrder(refWords);
    const sortedEd = readingOrder(edWords);
    const sortedPairs = align(sortedRef.map(w => norm(w.t)), sortedEd.map(w => norm(w.t)));
    if (sortedPairs && sortedPairs.length > pairs.length) { refWords = sortedRef; edWords = sortedEd; a = refWords.map(w => norm(w.t)); b = edWords.map(w => norm(w.t)); pairs = sortedPairs; }
  }
  const out = { words: refWords.length, edWords: edWords.length, matched: pairs.length, pagesRef, pagesEd };
  out.textRatio = r1(100 * pairs.length / Math.max(1, Math.max(refWords.length, edWords.length)));
  const rows = (words) => { const m = {}; words.forEach((w) => { const p = m[w.page] || (m[w.page] = []); p.push(w); }); return m; };
  const refPages = rows(refWords), edPages = rows(edWords);
  const firstLineY = (list) => Math.min(...list.map(w => w.y + w.h / 2));
  const refFirstRow = {}, edFirstRow = {};
  Object.keys(refPages).forEach((p) => { refFirstRow[p] = firstLineY(refPages[p]); });
  Object.keys(edPages).forEach((p) => { edFirstRow[p] = firstLineY(edPages[p]); });
  // OÙ la première ligne de chaque page commence, depuis le haut de la FEUILLE (marge haute, en-tête qui repousse le corps, espace avant) : l'écart éditeur - référence, page par page. `dy` plus bas ne compare que depuis la première
  // ligne de chaque page : il ne voyait pas un corps qui démarre trop haut ou trop bas (le titre bleu d'Antoine, page 3, posé sur le logo de l'en-tête). `edTops` : le haut de chaque feuille de l'éditeur ; absent (PDF, ré-export), 0.
  out.topDeltas = [];
  for (let p = 1; p <= Math.min(pagesRef, pagesEd); p++) {
    if (!(p in refFirstRow) || !(p in edFirstRow)) { out.topDeltas.push(null); continue; }
    out.topDeltas.push(r1((edFirstRow[p] - ((edTops && edTops[p - 1]) || 0)) - refFirstRow[p]));
  }
  out.topMax = Math.max(0, ...out.topDeltas.filter(v => v !== null).map(Math.abs));
  // Les coupures : pour chaque page k > 1, le rang (dans le texte apparié) du premier mot de la page, côté référence et côté éditeur.
  const cut = {}, cutEd = {};
  pairs.forEach(([i, j], k) => { const pr = refWords[i].page, pe = edWords[j].page; if (!(pr in cut)) cut[pr] = k; if (!(pe in cutEd)) cutEd[pe] = k; });
  const cutDeltas = [];
  for (let p = 2; p <= Math.max(pagesRef, pagesEd); p++) cutDeltas.push((cutEd[p] === undefined ? pairs.length : cutEd[p]) - (cut[p] === undefined ? pairs.length : cut[p]));
  out.cutDeltas = cutDeltas;
  out.cutMax = cutDeltas.length ? Math.max(...cutDeltas.map(Math.abs)) : 0;
  const mid = w => w.y + w.h / 2;
  const isLineStart = (words, idx) => idx === 0 || words[idx - 1].page !== words[idx].page || Math.abs(mid(words[idx - 1]) - mid(words[idx])) > words[idx].h * 0.6;
  // Les rangs d'appariement qui ouvrent un paragraphe.
  const starts = new Set();
  pairs.forEach(([i, j], k) => { if (refStarts ? refStarts.has(refWords[i]._i) && !refWords[i]._cont : edWords[j].first) starts.add(k); });
  starts.add(0);
  const startRanks = [...starts].sort((x, y) => x - y);
  out.refStarts = refStarts || new Set(startRanks.map(k => refWords[pairs[k][0]]._i));
  // Chaque paragraphe : ses lignes de chaque côté ; où elles diffèrent la première fois, et si c'est « à égalité ».
  const dxs = [], dys = [], lineDx = [];
  let samePage = 0, lineParas = 0, ties = 0, real = 0, tieShift = 0, lastPage = 0;
  const paras = startRanks.length;
  startRanks.forEach((k0, n) => {
    const k1 = n + 1 < startRanks.length ? startRanks[n + 1] : pairs.length;
    const refIdx = [], edIdx = [];
    for (let k = k0; k < k1; k++) { refIdx.push(pairs[k][0]); edIdx.push(pairs[k][1]); }
    const lines = (words, idx) => { const out2 = []; idx.forEach((w, q) => { if (q === 0 || isLineStart(words, w)) out2.push([]); out2[out2.length - 1].push(w); }); return out2; };
    const lr = lines(refWords, refIdx), le = lines(edWords, edIdx);
    const w0r = refWords[refIdx[0]], w0e = edWords[edIdx[0]];
    if (w0r.page !== lastPage) { tieShift = 0; lastPage = w0r.page; }
    // Place du début du paragraphe, depuis la première ligne de sa page.
    if (w0r.page === w0e.page) {
      samePage++;
      dxs.push(w0e.x - w0r.x);
      dys.push((mid(w0e) - edFirstRow[w0e.page]) - (mid(w0r) - refFirstRow[w0r.page]) - tieShift);
    }
    // Lignes : même contenu (mêmes mots de début et de fin) → écarts à gauche et à droite.
    const ends = (ls, idx) => ls.map(l => idx.indexOf(l[l.length - 1]));
    const er = ends(lr, refIdx), ee = ends(le, edIdx);
    for (let q = 0; q < Math.min(lr.length, le.length); q++) {
      if (er[q] !== ee[q] || (q > 0 && er[q - 1] !== ee[q - 1])) continue;
      const wr1 = refWords[lr[q][0]], we1 = edWords[le[q][0]], wr2 = refWords[lr[q][lr[q].length - 1]], we2 = edWords[le[q][le[q].length - 1]];
      if (wr1.page !== we1.page) continue;
      lineDx.push(we1.x - wr1.x);
      if (lr[q].length > 1) lineDx.push((we2.x + we2.w) - (wr2.x + wr2.w));
    }
    if (lr.length === le.length) return;
    lineParas++;
    let q = 0; while (q < er.length && q < ee.length && er[q] === ee[q]) q++;
    // La ligne la plus longue (en mots) à l'endroit où elles divergent : sa largeur naturelle touche-t-elle la marge ?
    const refLonger = (er[q] === undefined ? -1 : er[q]) > (ee[q] === undefined ? -1 : ee[q]);
    const longerLine = (refLonger ? lr : le)[q];
    const longerWords = refLonger ? refWords : edWords;
    if (longerLine && textWidth) {
      const sizePx = longerWords[longerLine[0]].h / 1.149;
      const natural = longerLine.reduce((s2, w) => s2 + longerWords[w].w, 0) + (longerLine.length - 1) * 0.278 * sizePx;
      const narrow = textWidth - natural < 3;
      if (narrow) { ties++; tieShift += (le.length - lr.length) * (lr.length > 1 ? (mid(refWords[lr[1][0]]) - mid(refWords[lr[0][0]])) : 17); return; }
    }
    real++;
  });
  out.paragraphs = paras; out.samePage = r1(100 * samePage / Math.max(1, paras));
  out.lineParas = lineParas; out.ties = ties; out.real = real;
  out.dx = Object.fromEntries(Object.entries(stats(dxs)).map(([k, v]) => [k, r1(v)]));
  out.dy = Object.fromEntries(Object.entries(stats(dys)).map(([k, v]) => [k, r1(v)]));
  out.paraDy = dys.slice(0, 80).map(r1);
  out.lineDx = Object.fromEntries(Object.entries(stats(lineDx)).map(([k, v]) => [k, r1(v)]));
  out.firstLine = refPages[1] && edPages[1] ? r1(Math.min(...edPages[1].map(w => w.y)) - Math.min(...refPages[1].map(w => w.y))) : null;
  return out;
}

// ---- Le widget : import par le vrai menu, lecture des mots dans le DOM, ré-export ------------------------------------------------------------------------------------------------------------------
const t = await start({ name: 'word-bench', port: Number(process.env.WORD_BENCH_PORT || 9441) });
const { page } = await t.openPage({ hosted: true, stub: { extensions: [] }, seed: seedModels(), lang: 'fr', colorScheme: 'light', width: WIDTH, height: 1400, storage: { pp_autosave_enabled: 'false' } });
if (option('css', '')) await page.addStyleTag({ content: option('css', '') });
await page.addScriptTag({ url: '/dev-tests/scenarios-docx-import.js' });
await page.addScriptTag({ url: '/dev-tests/word-bench/models.js' });
const allModels = await page.evaluate(() => window.WordBench.models.map(m => ({ id: m.id, family: m.family, title: m.title })));
const EXTERNAL = option('external', '');
const externals = EXTERNAL ? readdirSync(resolve(EXTERNAL)).filter(f => /\.docx$/i.test(f)).map(f => ({ id: 'ext-' + f.replace(/\.docx$/i, '').replace(/[^\w.-]+/g, '_'), family: 'externe', title: f, file: join(resolve(EXTERNAL), f) })) : [];
for (const m of externals) allModels.push(m);
const models = allModels.filter(m => (!ONLY.length || ONLY.includes(m.id)) && (!FAMILY || m.family === FAMILY));
console.log(`${models.length} modèle(s) sur ${allModels.length} ; sortie : ${OUT}`);

for (const m of models) {
  if (m.file) { copyFileSync(m.file, join(OUT, 'docx', m.id + '.docx')); continue; }
  const b64 = await page.evaluate(id => window.WordBench.write(id), m.id);
  writeFileSync(join(OUT, 'docx', m.id + '.docx'), Buffer.from(b64, 'base64'));
}
render(join(OUT, 'docx'), models.map(m => m.id), join(OUT, 'ref'));

// Les mots posés de l'éditeur (dans la page) : { words: [{ t, x, y, w, h, page }], pages, seams }, positions en px depuis le coin haut gauche de la feuille.
const readEditor = () => page.evaluate(() => {
  const tip = document.querySelector('#editor-container .tiptap');
  const sheet = tip.getBoundingClientRect();
  const left = sheet.left;
  const dividers = Array.from(document.querySelectorAll('.v2-page-seam-divider')).map(e => e.getBoundingClientRect()).map(r => (r.top + r.bottom) / 2 - sheet.top).sort((a, b) => a - b);
  const walker = document.createTreeWalker(tip, NodeFilter.SHOW_TEXT);
  const words = [];
  let node, lastBlock = null;
  while ((node = walker.nextNode())) {
    const parent = node.parentElement;
    if (!parent || parent.closest('.v2-page-band, [class*="seam"], .v2-hf-zone, .page-number-badge, .page-break-marker, [data-pp-ignore]')) continue;
    const text = node.nodeValue;
    for (const m of text.matchAll(/\S+/g)) {
      const range = document.createRange();
      range.setStart(node, m.index); range.setEnd(node, m.index + m[0].length);
      const rects = range.getClientRects();
      if (!rects.length) continue;
      const r = rects[0];
      if (r.width === 0 && r.height === 0) continue;
      const y = r.top - sheet.top;
      const block = parent.closest('p, h1, h2, h3, h4, h5, h6, pre');
      const first = !!block && block !== lastBlock; lastBlock = block;
      words.push({ t: m[0], x: r.left - left, y, w: r.width, h: r.height, page: 1 + dividers.filter(d => d < y + r.height / 2).length, first });
    }
  }
  // Les lignes de titres d'un tableau que l'éditeur reprend en haut de chaque page où il se poursuit (copies dans les bandes de couture, `.v2-title-copy`) : Word les écrit dans la page, leurs mots comptent. Ils entrent
  // dans l'ordre de lecture, devant le premier mot de la page qui est sous eux.
  for (const copy of document.querySelectorAll('.v2-title-copy')) {
    const copyWalker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
    const copyWords = [];
    let copyBlock = null, copyNode;
    while ((copyNode = copyWalker.nextNode())) {
      const block = copyNode.parentElement && copyNode.parentElement.closest('p, h1, h2, h3, h4, h5, h6, pre');
      for (const m of copyNode.nodeValue.matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(copyNode, m.index); range.setEnd(copyNode, m.index + m[0].length);
        const r = range.getClientRects()[0];
        if (!r || (r.width === 0 && r.height === 0)) continue;
        const y = r.top - sheet.top;
        const first = !!block && block !== copyBlock; copyBlock = block;
        copyWords.push({ t: m[0], x: r.left - left, y, w: r.width, h: r.height, page: 1 + dividers.filter(d => d < y + r.height / 2).length, first });
      }
    }
    if (!copyWords.length) continue;
    const bottom = copy.getBoundingClientRect().bottom - sheet.top;
    let at = words.findIndex(w => w.page === copyWords[0].page && w.y >= bottom - 2);
    if (at < 0) at = words.length;
    words.splice(at, 0, ...copyWords);
  }
  // L'ordre du DOM est celui du texte : une ligne de tableau coupée entre deux pages y est lue case par case, toutes pages comprises, alors que la référence (pdftotext) lit page par page. Un tri stable par page ne change rien
  // à un texte qui coule (déjà page par page) et met les mots d'une ligne coupée dans l'ordre de la référence.
  words.sort((p, q) => p.page - q.page);
  const cs = getComputedStyle(tip);
  // Le haut de chaque feuille : le bas de la coupure (l'intervalle entre deux feuilles) qui l'ouvre ; la première feuille commence au haut de `.v2-page-sheet` (au-dessus de `.tiptap` quand l'en-tête de la première page repousse le corps).
  const sheetEl = document.querySelector('.v2-page-sheet');
  const pageTops = [sheetEl ? sheetEl.getBoundingClientRect().top - sheet.top : 0].concat(Array.from(document.querySelectorAll('.v2-page-seam-divider')).map(e => e.getBoundingClientRect().bottom - sheet.top).sort((a, b) => a - b));
  return { words, pages: dividers.length + 1, dividers, pageTops, tiptapWidth: sheet.width, box: { padL: parseFloat(cs.paddingLeft), padR: parseFloat(cs.paddingRight), font: cs.fontFamily, size: cs.fontSize, kerning: cs.fontKerning, rendering: cs.textRendering, ligatures: cs.fontVariantLigatures, spacing: cs.letterSpacing } };
});
// Le ré-export du document ouvert, en base64.
const reexport = () => page.evaluate(async () => {
  await ExportEngines.ensure('docx');
  const blob = (await DocxExport.getDocxBlobForRecord(Editor.getHTML(), null, {}, '', Editor.getHeaderFooterData(), PageLayout.getMarginsTwip())).blob;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(binary);
});

// Le PDF du document ouvert (le vrai export PDF du widget), en base64 : sa copie de la mise en page de l'éditeur est mesurée comme le reste.
const pdfOfEditor = () => page.evaluate(async () => {
  await ExportEngines.ensure('pdf');
  const blob = (await PdfExport.getNativePdfBlobForRecord(Editor.getHTML(), null, {}, '', Editor.getHeaderFooterData(), PageLayout.getMarginsPt(), null, undefined)).blob;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(binary);
});

async function importFile(file) {
  const waiting = page.waitForEvent('filechooser', { timeout: 20000 });
  await clickHoverRow(page, '#btn-new', '#v2-btn-import-docx');
  const chooser = await waiting;
  await chooser.setFiles(file);
  // Une question « Modifications non enregistrées » éventuelle : on n'enregistre pas.
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    const state = await page.evaluate(() => {
      const ov = document.getElementById('pp-dialog-modal');
      const shown = !!ov && getComputedStyle(ov).display !== 'none';
      return { shown, title: shown ? (ov.querySelector('.pp-dialog-title, h2, h3') || {}).textContent || ov.innerText.slice(0, 60) : '', done: /Word importé/.test(document.getElementById('status-msg').textContent) };
    });
    if (state.shown && /non enregistrées/.test(state.title)) { await page.evaluate(() => { const b = Array.from(document.querySelectorAll('#pp-dialog-modal button')).find(x => /Ne pas enregistrer/.test(x.textContent)); if (b) b.click(); }); continue; }
    if (state.done) break;
  }
  await sleep(1200);
  const report = await page.evaluate(() => { const ov = document.getElementById('pp-dialog-modal'); const shown = ov && getComputedStyle(ov).display !== 'none'; const text = shown ? ov.innerText : ''; if (shown) { const b = ov.querySelector('.pp-modal-actions button, .var-modal-actions button'); if (b) b.click(); } return text; });
  await sleep(900);
  return report;
}

// Les pages dont la première ligne commence plus de 4 px au-dessus ou au-dessous de celle de la référence (`topDeltas`) : « page:écart ».
const topText = x => { const list = ((x && x.topDeltas) || []).map((d, k) => (d !== null && Math.abs(d) > 4 ? (k + 1) + ':' + d : null)).filter(Boolean); return list.length ? ' haut ' + JSON.stringify(list) : ''; };
const zoneText = x => (x && x.zones && (x.zones.missing || x.zones.extra || x.zones.moveMax > 2) ? ` marges -${x.zones.missing}/+${x.zones.extra} déplacé ${x.zones.moveMax}` : '');
const results = [];
for (const m of models) {
  const docxFile = join(OUT, 'docx', m.id + '.docx');
  const entry = { id: m.id, family: m.family, title: m.title };
  try {
    const geometry = pageOfDocx(docxFile);
    const ref = wordsOfPdf(join(OUT, 'ref', m.id + '.pdf'));
    if (!ref) throw new Error('LibreOffice n\'a pas rendu le fichier');
    const refBody = bodyWords(ref, geometry);
    refBody.forEach((w, i) => { w._i = i; });
    const refZone = zoneWords(ref, geometry);
    entry.report = (await importFile(docxFile)).replace(/\s+/g, ' ').slice(0, 300);
    await sleep(600);
    // L'éditeur se repagine quand une image d'en-tête finit de se charger : on relit jusqu'à ce que la mise en page ne bouge plus (deux lectures semblables à 0,5 px), au plus quelques secondes.
    let ed = await readEditor();
    for (let k = 0; k < 8; k++) {
      await sleep(500);
      const again = await readEditor();
      const last = list => list.length ? list[list.length - 1].y : 0;
      const first = list => list.length ? list[0].y : 0;
      const same = again.pages === ed.pages && again.words.length === ed.words.length && Math.abs(first(again.words) - first(ed.words)) < 0.5 && Math.abs(last(again.words) - last(ed.words)) < 0.5 && again.pageTops.every((t, i) => Math.abs(t - ed.pageTops[i]) < 0.5);
      ed = again;
      if (same) break;
    }
    // Une sonde : WORD_BENCH_PROBE='<expression JS>' est évaluée dans la page après l'import de chaque modèle et son résultat est écrit dans la sortie (pour voir un style calculé, une structure).
    if (process.env.WORD_BENCH_PROBE) console.log('SONDE', m.id, JSON.stringify(await page.evaluate(process.env.WORD_BENCH_PROBE)));
    // Une vue : WORD_BENCH_SHOT='<y en pixels depuis le haut du texte de l'éditeur>' fait défiler l'éditeur à cette hauteur et garde la fenêtre (img/<id>-vue.png), pour VOIR un endroit précis (le haut d'une page).
    if (process.env.WORD_BENCH_SHOT) {
      await page.evaluate((y) => {
        const ed = document.querySelector('.ProseMirror');
        let el = ed;
        while (el && !(el.scrollHeight > el.clientHeight + 5 && getComputedStyle(el).overflowY !== 'visible')) el = el.parentElement;
        const scroller = el || document.scrollingElement;
        scroller.scrollTop = ed.getBoundingClientRect().top + scroller.scrollTop - (el ? el.getBoundingClientRect().top : 0) + y;
      }, Number(process.env.WORD_BENCH_SHOT));
      await sleep(400);
      mkdirSync(join(OUT, 'img'), { recursive: true });
      await page.screenshot({ path: join(OUT, 'img', m.id + '-vue.png') });
    }
    // Même tri des deux côtés : le numéro d'un titre numéroté est du texte dans l'éditeur (compteur lisible), un signe de liste ne l'est pas.
    ed.words = withoutListMarkers(ed.words);
    const textWidth = geometry.w - geometry.left - geometry.right;
    entry.import = compare(refBody, ed.words, ref.pages.length, ed.pages, null, textWidth, ed.pageTops);
    const starts = entry.import.refStarts; delete entry.import.refStarts;
    if (flag('debug')) writeFileSync(join(OUT, 'img', m.id + '-words.json'), JSON.stringify({ ref: refBody, ed: ed.words }));
    if (flag('debug')) entry.sample = { pageTops: ed.pageTops, ref: refBody.slice(0, 8).map(w => [w.t, r1(w.x), r1(w.y), w.page]), ed: ed.words.slice(0, 8).map(w => [w.t, r1(w.x), r1(w.y), w.page]), width: ed.tiptapWidth, box: ed.box, dividers: ed.dividers };
    if (!flag('no-export')) {
      writeFileSync(join(OUT, 'reexport', m.id + '.docx'), Buffer.from(await reexport(), 'base64'));
      render(join(OUT, 'reexport'), [m.id], join(OUT, 'reexport'));
      const again = wordsOfPdf(join(OUT, 'reexport', m.id + '.pdf'));
      if (again) { const g2 = pageOfDocx(join(OUT, 'reexport', m.id + '.docx')); entry.export = compare(refBody, bodyWords(again, g2), ref.pages.length, again.pages.length, starts, textWidth); delete entry.export.refStarts; entry.export.zones = compareZones(refZone, zoneWords(again, g2)); } else entry.export = { error: 'LibreOffice n\'a pas rendu le ré-export' };
    }
    if (!flag('no-pdf')) {
      try {
        writeFileSync(join(OUT, 'reexport', m.id + '-editor.pdf'), Buffer.from(await pdfOfEditor(), 'base64'));
        const pdfWords = wordsOfPdf(join(OUT, 'reexport', m.id + '-editor.pdf'));
        if (pdfWords && flag('debug')) writeFileSync(join(OUT, 'img', m.id + '-pdf-words.json'), JSON.stringify({ ref: refBody, ed: bodyWords(pdfWords, geometry) }));
        entry.pdf = pdfWords ? compare(refBody, bodyWords(pdfWords, geometry), ref.pages.length, pdfWords.pages.length, starts, textWidth) : { error: 'PDF illisible' };
        delete entry.pdf.refStarts;
        if (pdfWords) entry.pdf.zones = compareZones(refZone, zoneWords(pdfWords, geometry));
      } catch (e) { entry.pdf = { error: String(e.message || e).slice(0, 160) }; }
    }
    if (flag('images')) {
      await page.screenshot({ path: join(OUT, 'img', m.id + '-editor.png'), fullPage: true });
    }
  } catch (e) { entry.error = String(e.message || e).slice(0, 200); }
  results.push(entry);
  const i = entry.import;
  if (!entry.error && (!i || i.error || !i.dx)) entry.error = 'import : ' + JSON.stringify(i).slice(0, 160);
  console.log(`${m.id.padEnd(34)} ${entry.error ? 'ERREUR ' + entry.error : `pages ${i.pagesRef}/${i.pagesEd}  texte ${i.textRatio}%  coupures ${JSON.stringify(i.cutDeltas)}  dx ${i.dx.p95}  dy ${i.dy.p95}  haut ${JSON.stringify((i.topDeltas || []).map((d, k) => (d !== null && Math.abs(d) > 4 ? (k + 1) + ':' + d : null)).filter(Boolean))}  ligne-x ${i.lineDx.p95}  lignes ${i.lineParas}/${i.paragraphs} (égalités ${i.ties}, réelles ${i.real})` + (entry.pdf && !entry.pdf.error ? `  | pdf pages ${entry.pdf.pagesEd} coupures ${JSON.stringify(entry.pdf.cutDeltas)} dy ${entry.pdf.dy.p95}${topText(entry.pdf)} lignes réelles ${entry.pdf.real}${zoneText(entry.pdf)}` : '') + (entry.export ? `  | export pages ${entry.export.pagesEd} coupures ${JSON.stringify(entry.export.cutDeltas)} dy ${entry.export.dy && entry.export.dy.p95}${topText(entry.export)} lignes réelles ${entry.export.real}${zoneText(entry.export)}` : '')}`);
}
writeFileSync(join(OUT, 'report.json'), JSON.stringify(results, null, 1));
const zonesOk = x => !x.zones || (!x.zones.missing && !x.zones.extra && x.zones.moveMax <= TOL);
const good = (x) => x && zonesOk(x) && x.pagesRef === x.pagesEd && (x.cutMax === 0 || (x.real === 0 && x.ties > 0)) && x.real === 0 && x.dx.p95 <= TOL && x.dy.p95 <= TOL && x.lineDx.p95 <= TOL && x.textRatio >= 98;
const ok = r => !r.error && good(r.import);
const pdfOk = r => !r.error && !!r.pdf && !r.pdf.error && good(r.pdf);
const exportOk = r => !r.error && !!r.export && !r.export.error && good(r.export);
console.log(`\nImport fidèle (pages, coupures, p95 des écarts <= ${TOL} px) : ${results.filter(ok).length}/${results.length}` + (flag('no-pdf') ? '' : ` ; PDF fidèle : ${results.filter(pdfOk).length}/${results.length}`) + (flag('no-export') ? '' : ` ; ré-export fidèle : ${results.filter(exportOk).length}/${results.length}`));
await t.finish();
