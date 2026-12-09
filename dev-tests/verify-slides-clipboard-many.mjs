#!/usr/bin/env node
// Copier et coller PLUSIEURS diapositives entre deux onglets du navigateur (extensions/diapositives/slide-strip.js : onCopy, slideForClipboard, onPaste, pasteAfter, placePastedLayers ; demande du 09/12 : « le copier/coller entre deux
// onglets marche pour une seule diapositive, mais quand on en sélectionne plusieurs, ça peut être corrigé ? »), au vrai clavier et à la vraie souris, 700x400, français clair puis anglais sombre, hébergé par GFS comme pour de vrai :
// l'app dans le cadre isolé de GFS, l'extension « diapositives » active, deux onglets du même navigateur (le presse-papiers du système passe de l'un à l'autre) : « Source » (trois diapositives) dans l'un, « Cible » dans l'autre.
//  Les miniatures 2 et 3 de « Source » sont choisies ensemble (clic, puis Maj+clic) ; Ctrl+C les copie (le coin d'état dit « 2 diapositives copiées »), sans rien changer ; Ctrl+V sur la miniature 1 de « Cible », dans l'autre onglet,
//  les colle en deuxième et troisième : leurs titres, leur gras et leur photo arrivent, dans l'ordre ; la forme « Devant le texte » de la première se pose sur SA nouvelle page, celle de « Cible » suit ; ce qui appartient à « Source »
//  (l'image de toutes ses pages, le commentaire) n'arrive pas ; un seul Ctrl+Z rend « Cible » à l'identique. Même geste depuis le texte (une sélection de plusieurs diapositives copiée de la bande, collée dans le texte).
// Lancé par run-headless.mjs (groupe Node "slidesClipboardMany", cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-slides-clipboard-many.mjs
import { start, seedModels } from './gfs-page.mjs';

const t = await start({ name: 'verify-slides-clipboard-many', port: Number(process.env.SLIDES_CLIPBOARD_MANY_PORT || 9803) });
const { check } = t;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ACTIVE = ['graphique', 'diapositives'];

const BR = '<div class="page-break-marker" contenteditable="false">Saut de page</div>';
// La photo de la diapositive 2 de « Source » (dans son texte), sa forme « Devant le texte » (posée sur sa page, la 2), l'image « Sur toutes les pages » de « Source » (rangée dans sa
// diapositive 2) et la forme « Devant le texte » de la diapositive 3 de « Cible » (posée sur sa page, la 3).
const PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAG0lEQVR4nGP4z8DwnxLMMGoAw6gBDKMGMAAAJ/wD/fJ9qnkAAAAASUVORK5CYII=';
const FRONT = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEElEQVR4nGOQizoBRwzEcQD9oxQB2jyOrgAAAABJRU5ErkJggg==';
const REPEAT = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAD0lEQVR4nGM4gQQYiOMAAM9hJYGWbiP1AAAAAElFTkSuQmCC';
const OWN = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEElEQVR4nGMQWWADRwzEcQCDww8BPjSCQgAAAABJRU5ErkJggg==';
const NAMES = { [PHOTO]: 'photo', [FRONT]: 'front', [REPEAT]: 'repeat', [OWN]: 'own' };
// Le repère d'une diapositive (js/slide-props.js), écrit comme l'enregistrement le fait : ses notes, sa transition, son fond, le nom de la section qu'elle ouvre.
const MARK = ({ notes = '', bg = '', trans = '', section = '' } = {}) => `<div class="pp-slide-props" contenteditable="false" aria-hidden="true" style="display:block;height:0;margin:0;padding:0;border:0${bg ? '' : ';overflow:hidden'}"${trans ? ` data-trans="${trans}" data-trans-from="r" data-trans-dur="700"` : ''}${bg ? ` data-bg="${bg}"` : ''}${notes ? ` data-notes="${notes}"` : ''}${section ? ` data-section="${section}"` : ''}></div>`;
const layered = (src, layer, pageIndex, extra = '') => `<img class="editor-image" src="${src}" alt="" style="width: 60px; height: 40px; position: absolute; left: 120px; top: 0px; z-index: ${layer === 'front' ? 5 : -1}" data-layer="${layer}" data-wrap="inline" data-page-index="${pageIndex}" data-page-left-pt="40" data-page-top-pt="30"${extra}>`;
// 7 « Source » : trois diapositives, la deuxième avec un titre, un commentaire, du gras, une photo, une forme « Devant le texte » et l'image de toutes les pages ; 8 « Cible » : trois
// diapositives, une forme « Devant le texte » sur la troisième.
const SEED = seedModels({ record: { id: 1, Nom: 'Alice', Statut: 'Urgent' } }) + `
  add(7, 'Source', '${MARK({ section: 'Début' })}<h2>Titre un</h2><p>Premier texte</p>${BR}${MARK({ notes: 'Notes deux', trans: 'fade' })}<h2>Deux titre</h2><p><span class="comment-mark" data-comment-id="c1" data-resolved="false">Deux texte</span> <strong>gras</strong></p><p><img class="editor-image" src="${PHOTO}" alt="" style="width: 120px; height: 80px" data-layer="normal" data-wrap="inline">${layered(FRONT, 'front', 1)}${layered(REPEAT, 'behind', 0, ' data-repeat="true"')}</p>${BR}${MARK({ notes: 'Notes trois', bg: '#ffee00', section: 'Fin' })}<p>Trois</p>', false, 'presentation');
  add(8, 'Cible', '<p>Cible un</p>${BR}<p>Cible deux</p>${BR}<p>Cible trois</p><p>${layered(OWN, 'front', 2)}</p>', false, 'presentation');
  stub.state.nextRowId.Publipostage_Modeles = 9;
`;
const TWO = 'Deux titreDeux texte gras';
const TEXTS = {
  fr: { copied: n => `${n} diapositives copiées.` },
  en: { copied: n => `${n} slides copied.` },
};

// Les gestes à la vraie souris et au vrai clavier dans un onglet `tab` (openPage) : les éléments se lisent dans le cadre de l'app (`app`), la souris et le clavier sont ceux de l'onglet
// (`page`), décalés de la place du cadre dans la page parente.
function toolsOf(tab) {
  const { page, app } = tab;
  let shift = null;
  const offset = async () => {
    if (!shift) {
      const frame = app === page ? null : await app.frameElement();
      const box = frame ? await frame.boundingBox() : null;
      shift = box ? { x: box.x, y: box.y } : { x: 0, y: 0 };
    }
    return shift;
  };
  const inPage = async (c) => { if (!c) return c; const o = await offset(); return { x: c.x + o.x, y: c.y + o.y }; };
  const rectOf = async (selector, index = 0) => inPage(await app.evaluate(([sel, i]) => {
    const el = document.querySelectorAll(sel)[i];
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, [selector, index]));
  // La souris arrive près de la cible, puis glisse dessus : un long trajet passerait sur les menus au survol de la barre d'outils, dont les volets descendent sur la bande.
  const reach = async (c) => { await page.mouse.move(c.x - 10, c.y); await page.mouse.move(c.x, c.y, { steps: 2 }); await sleep(80); };
  const click = async (selector, index = 0, modifier = null) => {
    const c = await rectOf(selector, index);
    if (!c) throw new Error('introuvable : ' + selector + ' #' + index);
    await reach(c);
    if (modifier) await page.keyboard.down(modifier);
    await page.mouse.click(c.x, c.y);
    if (modifier) await page.keyboard.up(modifier);
    await sleep(250);
  };
  // Le texte `text` d'un bloc de l'éditeur, amené à l'écran : un clic juste avant sa dernière lettre (le curseur au bout du mot), ou un double clic sur son mot `word`.
  const textRect = async (text, word) => inPage(await app.evaluate(([whole, part]) => {
    const block = Array.from(document.querySelectorAll('#editor-container .tiptap > *')).find(el => el.textContent === whole);
    if (!block) return null;
    block.scrollIntoView({ block: 'center' });
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    const node = walker.nextNode();
    const range = document.createRange();
    const from = part ? node.textContent.indexOf(part) : 0;
    range.setStart(node, from);
    range.setEnd(node, part ? from + part.length : node.textContent.length);
    const r = range.getBoundingClientRect();
    return { x: part ? r.left + r.width / 2 : r.right - 1, y: r.top + r.height / 2 };
  }, [text, word || null]));
  const clickText = async (text) => {
    const c = await textRect(text);
    if (!c) throw new Error('texte introuvable : ' + text);
    await sleep(200);
    await reach(c);
    await page.mouse.click(c.x, c.y);
    await sleep(250);
  };
  const doubleClickWord = async (text, word) => {
    const c = await textRect(text, word);
    if (!c) throw new Error('texte introuvable : ' + text);
    await sleep(200);
    await reach(c);
    await page.mouse.dblclick(c.x, c.y);
    await sleep(250);
  };
  const press = async (key) => { await page.keyboard.press(key); await sleep(220); };
  // Le clic sur une miniature laisse le clavier sur elle ; venu du texte, Échap puis Tab le ramènent dans la bande, sur la miniature cochée.
  const intoStrip = async () => {
    if (/^item/.test((await state(app)).focus || '')) return;
    await press('Escape');
    for (let i = 0; i < 10 && !/^item/.test((await state(app)).focus || ''); i++) await press('Tab');
  };
  return { click, clickText, doubleClickWord, press, intoStrip };
}

// La présentation ouverte : le texte de chaque diapositive, ses blocs et son gras ; ses images (laquelle, son calque, sa page, la diapositive qui la porte et celle sur laquelle l'éditeur
// la dessine : la dernière dont le texte commence au-dessus de son milieu) ; ses commentaires (la diapositive de chacun) ; le curseur (sa diapositive, au début de son bloc ou non) ; où est
// le clavier ; le coin d'état. Lu dans le cadre de l'app (`app`).
const state = app => app.evaluate((names) => {
  const editor = EditorCore.getEditor();
  const doc = editor.state.doc;
  const slides = SlideStrip.slidesOf(doc);
  const slideOf = pos => slides.findIndex(s => pos <= s.end);
  const tops = slides.map((s) => { const dom = s.nodes.length ? editor.view.nodeDOM(s.nodes[0].pos) : null; return dom ? dom.getBoundingClientRect().top : Infinity; });
  const images = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== 'editorImage') return true;
    const dom = editor.view.nodeDOM(pos);
    const img = dom && (dom.tagName === 'IMG' ? dom : dom.querySelector('img'));
    const r = img ? img.getBoundingClientRect() : null;
    let drawnOn = -1;
    if (r) tops.forEach((top, k) => { if (top <= r.top + r.height / 2) drawnOn = k; });
    images.push({ name: names[node.attrs.src] || '?', layer: node.attrs.layer, pageIndex: node.attrs.pageIndex, slide: slideOf(pos), drawnOn });
    return false;
  });
  const comments = [];
  doc.descendants((node, pos) => { if (node.isText && node.marks.some(m => m.type.name === 'commentMark')) comments.push(slideOf(pos)); });
  const bolds = slides.map((s) => {
    let text = '';
    if (s.end > s.start) doc.nodesBetween(s.start, s.end, (node) => { if (node.isText && node.marks.some(m => m.type.name === 'bold')) text += node.text; });
    return text;
  });
  const marks = slides.map((s) => { const out = []; doc.nodesBetween(s.start, Math.max(s.start, s.end), (node) => { if (node.type.name === 'slideProps') out.push([node.attrs.notes || '', node.attrs.transition || '', node.attrs.bg || '', node.attrs.section || ''].join('|')); return false; }); return out; });
  const items = Array.from(document.querySelectorAll('.pp-slide-item'));
  const active = document.activeElement;
  let focus = null;
  if (active && active.closest('.ProseMirror')) focus = 'editor';
  else if (active && active.closest('.pp-slide-item')) focus = 'item' + (items.indexOf(active.closest('.pp-slide-item')) + 1);
  else if (active) focus = active.id || active.tagName;
  const selection = editor.state.selection;
  const at = slides.findIndex(s => selection.from <= s.end);
  return {
    count: items.length,
    texts: slides.map(s => s.nodes.map(e => e.node.textContent).join('')),
    kinds: slides.map(s => s.nodes.map(e => e.node.type.name).join(',')),
    bolds, images, comments, focus, marks,
    cursor: at < 0 ? slides.length - 1 : at,
    atStart: selection.empty && selection.$from.parentOffset === 0,
    status: document.getElementById('status-msg').textContent,
    html: editor.getHTML(),
  };
}, NAMES);
const imageOf = (s, name) => s.images.find(image => image.name === name) || null;
// Compte les paginations de l'éditeur à partir de maintenant ; `paginations(page)` rend leur nombre et arrête de compter.
const countPaginations = app => app.evaluate(() => { window.__paginations = 0; window.__stopCounting = HeaderFooterPreview.onPaginated(() => { window.__paginations += 1; }); });
const paginations = app => app.evaluate(() => { window.__stopCounting(); return window.__paginations; });
// GFS vit dans la page parente (`page`) ; les fenêtres de l'app, dans son cadre.
const gfsCalls = (page, nom) => page.evaluate(n => window.__gfsStub.calls.filter(c => c.nom === n).map(c => c.args), nom);
const appDialogOpen = app => app.evaluate(() => { const m = document.getElementById('pp-dialog-modal'); return !!m && m.style.display !== 'none' && m.getBoundingClientRect().height > 0; });
// Le modèle tel qu'Enregistrer l'a écrit dans Grist (le faux Grist du cadre de l'app), et le nombre de ses enregistrements.
const stored = (app, id) => app.evaluate(n => ({ html: (window.__gristStub.getRow('Publipostage_Modeles', n) || {}).Contenu || '', saves: window.__gristStub.countSaves('Publipostage_Modeles') }), id);
// L'enveloppe d'une diapositive copiée (slideForClipboard).
const ENVELOPE = 'data-pp-slide';
// L'appel `ouvrir` de GFS, puis la bande de la présentation et ses `slides` miniatures.
const open = async (tab, id, slides) => {
  await Promise.race([
    tab.page.evaluate(n => window.__gfsStub.ouvrir({ fichier: { id: String(n), type: 'modele' }, type: '', dossier: '', raison: 'explorateur' }), id),
    sleep(20000),
  ]);
  await tab.app.waitForFunction(([n, count]) => {
    const strip = document.querySelector('.pp-slide-strip');
    return String(Templates.getCurrentId()) === String(n) && !!strip && !strip.hidden && document.querySelectorAll('.pp-slide-item').length === count;
  }, [id, slides], { timeout: 15000 }).catch(() => {});
  await sleep(800);
};

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
async function run(lang, colorScheme) {
  const T = TEXTS[lang];
  const tag = `[${lang} ${colorScheme}] `;
  const A = await t.openPage({ hosted: true, framed: true, stub: { extensions: ACTIVE, langue: lang }, seed: SEED, lang, colorScheme });
  const B = await t.openPage({ hosted: true, framed: true, stub: { extensions: ACTIVE, langue: lang }, seed: SEED, lang, colorScheme });
  const a = toolsOf(A);
  const b = toolsOf(B);
  await open(A, 7, 3);
  await open(B, 8, 3);
  let sa = await state(A.app);
  let sb = await state(B.app);
  const sourceHtml = sa.html;
  const targetHtml = sb.html;
  check(tag + 'deux onglets : « Source » (trois diapositives, la 2e avec photo, forme « Devant le texte », image de toutes les pages et commentaire) et « Cible » (trois diapositives, une forme en page 3)',
    sa.count === 3 && sa.texts[1] === TWO && sb.count === 3 && imageOf(sb, 'own').pageIndex === 2, { sa: sa.texts, sb: sb.texts });

  // --- Depuis la bande : les miniatures 2 et 3 de « Source » ensemble, Ctrl+C ; Ctrl+V sur la miniature 1 de « Cible », dans l'autre onglet.
  await A.page.bringToFront();
  await a.click('.pp-slide-thumb', 1);
  await a.click('.pp-slide-thumb', 2, 'Shift');
  // Entre le choix et le Ctrl+C, le widget écrit de lui-même dans le texte (une image qui vient de se charger, un tableau remis d'aplomb, ce qu'une autre personne du direct tape) : le choix des
  // deux diapositives n'en est pas défait.
  const background = await A.app.evaluate(() => {
    const { view } = EditorCore.getEditor();
    let found = null;
    view.state.doc.descendants((node, pos) => { if (!found && node.type.name === 'editorImage' && node.attrs.layer === 'normal') found = { node, pos }; return !found; });
    const touch = (meta) => { const tr = view.state.tr.setNodeMarkup(found.pos, undefined, Object.assign({}, found.node.attrs)); Object.keys(meta).forEach(key => tr.setMeta(key, meta[key])); view.dispatch(tr); };
    touch({ addToHistory: false });
    touch({ appendedTransaction: view.state.tr });
    touch({ 'y-sync$': { isChangeOrigin: true } });
    return SlideStrip.overview.state().chosen;
  });
  check(tag + 'trois écritures du widget entre le choix et le Ctrl+C (hors historique, rangée avec une autre, venue d\u2019une autre personne du direct) : les miniatures 2 et 3 restent choisies', JSON.stringify(background) === '[1,2]', { background });
  await a.intoStrip();
  await a.press('Control+c');
  sa = await state(A.app);
  check(tag + 'Ctrl+C sur les miniatures 2 et 3 choisies ensemble : le coin d\u2019état dit « ' + T.copied(2) + ' », et rien ne change', sa.status === T.copied(2) && sa.html === sourceHtml, { status: sa.status, same: sa.html === sourceHtml });
  await B.page.bringToFront();
  await b.click('.pp-slide-thumb', 0);
  await b.intoStrip();
  await countPaginations(B.app);
  await B.page.keyboard.press('Control+v');
  await sleep(1200);
  const count = await paginations(B.app);
  sb = await state(B.app);
  const photo = imageOf(sb, 'photo');
  check(tag + 'Ctrl+V sur la miniature 1 de « Cible », dans l\u2019autre onglet : les deux diapositives arrivent en deuxième et troisième, dans l\u2019ordre, avec titre, gras et photo',
    sb.count === 5 && JSON.stringify(sb.texts) === JSON.stringify(['Cible un', TWO, 'Trois', 'Cible deux', 'Cible trois']) && sb.bolds[1] === 'gras' && !!photo && photo.slide === 1, { texts: sb.texts, count: sb.count, bolds: sb.bolds, photo });
  check(tag + 'les notes, la transition et le fond de chaque diapositive collée arrivent avec elle (les noms de section de « Source » restent chez elle)',
    JSON.stringify(sb.marks) === JSON.stringify([[], ['Notes deux|fade||'], ['Notes trois||#ffee00|'], [], []]), { marks: sb.marks });
  const front = imageOf(sb, 'front');
  const own = imageOf(sb, 'own');
  check(tag + 'la forme « Devant le texte » de la première se pose sur sa nouvelle page (la 2), celle de « Cible » suit en page 5 ; une seule pagination',
    !!front && front.slide === 1 && front.pageIndex === 1 && front.drawnOn === 1 && !!own && own.slide === 4 && own.pageIndex === 4 && own.drawnOn === 4 && count === 1, { front, own, count });
  check(tag + 'ce qui appartient à « Source » y reste : ni l\u2019image de toutes ses pages ni son commentaire ne viennent, et l\u2019enveloppe n\u2019entre pas dans le texte', !imageOf(sb, 'repeat') && sb.comments.length === 0 && !sb.html.includes(ENVELOPE), { images: sb.images, comments: sb.comments });
  await b.press('Control+z');
  await sleep(600);
  sb = await state(B.app);
  check(tag + 'un seul Ctrl+Z, sans quitter la bande, rend « Cible » à l\u2019identique', sb.html === targetHtml && sb.count === 3 && imageOf(sb, 'own').pageIndex === 2, { same: sb.html === targetHtml, count: sb.count });

  // --- Collé dans le texte : la sélection de plusieurs diapositives copiée de la bande se colle après la diapositive du curseur.
  await b.clickText('Cible un');
  await b.press('Control+v');
  await sleep(900);
  sb = await state(B.app);
  check(tag + 'Ctrl+V dans le texte de la diapositive 1 de « Cible » : les deux diapositives arrivent après elle, dans l\u2019ordre',
    sb.count === 5 && JSON.stringify(sb.texts) === JSON.stringify(['Cible un', TWO, 'Trois', 'Cible deux', 'Cible trois']) && !sb.html.includes(ENVELOPE), { texts: sb.texts, count: sb.count });
  await b.press('Control+z');
  await sleep(600);
  sb = await state(B.app);
  check(tag + 'un seul Ctrl+Z rend « Cible » à l\u2019identique', sb.html === targetHtml && sb.count === 3, { same: sb.html === targetHtml, count: sb.count });

  check(tag + 'aucune boîte native du navigateur dans les deux onglets', A.natives.length === 0 && B.natives.length === 0, { a: A.natives, b: B.natives });
  await A.context.close();
  await B.context.close();
}

await run('fr', 'light');
await run('en', 'dark');
await t.finish();
