#!/usr/bin/env node
// Exporter les diapositives choisies en PowerPoint ou en PDF (extensions/diapositives/slide-strip.js : le bouton « Exporter » de l'en-tête de la bande, ses deux lignes, les mêmes deux lignes du menu d'une diapositive,
// exportHtml, exportSlides ; js/slides-entry.js:exportSlides ; js/main-export.js:exportSlides ; demande du 09/12 : « quand je sélectionne une ou plusieurs diapos, un bouton d'exporter, et le choix PPTX ou PDF »),
// à la vraie souris et au vrai clavier, 700x400, français clair puis anglais sombre, hébergé par GFS comme pour de vrai (l'app dans le cadre isolé de GFS), l'extension « diapositives » active.
//  Une présentation de quatre diapositives : la 1re avec une image « Sur toutes les pages », la 2e avec des notes et une forme « Devant le texte » (page 2), la 3e masquée, la 4e avec une forme « Devant le texte »
//  (page 4). Le bouton « Exporter » est dans l'en-tête, à droite de « Présenter », un carré de 24 px, lisible, dont l'info-bulle dit ce qu'il exporte (la diapositive du curseur, puis « les 2 diapositives choisies »).
//  Les miniatures 2 et 3 choisies ensemble : le bouton ouvre ses deux lignes (« Exporter les 2 diapositives en PowerPoint » / « en PDF ») ; « PowerPoint » télécharge « … - diapositives 2-3.pptx » de DEUX
//  diapositives (la deuxième et la troisième, dans l'ordre, la 3e masquée, les notes de la 2e) et rien de la 1re ni de la 4e ; « PDF » télécharge un PDF de deux pages (leur texte, pas celui des autres, la forme sur
//  SA nouvelle page, l'image « Sur toutes les pages » sur chacune) ; la présentation, elle, n'a pas bougé et le choix reste. Une miniature hors du choix, clic droit : les mêmes deux lignes (à une diapositive)
//  et « Exporter en PDF » rend « … - diapositive 4.pdf » d'une page, la forme avec elle. Dans la vue d'ensemble, le menu d'une carte a les mêmes lignes. Sans choix, le bouton exporte la diapositive du curseur.
//  Au clavier : Tab jusqu'au bouton, Entrée ouvre le menu et y met le clavier, ↓ passe à l'autre ligne, Échap le referme et rend le bouton. Sans droit d'export (AccessRights), le bouton et les lignes sont grisés avec
//  la raison, un clic la dit dans le coin d'état, aucun fichier ne part.
// Lancé par run-headless.mjs (groupe Node "slidesExport", cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-slides-export.mjs
import { execFileSync } from 'node:child_process';
import { start, seedModels, contrastOf } from './gfs-page.mjs';

const t = await start({ name: 'verify-slides-export', port: Number(process.env.SLIDES_EXPORT_PORT || 9804) });
const { check } = t;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ACTIVE = ['graphique', 'diapositives'];

const BR = '<div class="page-break-marker" contenteditable="false">Saut de page</div>';
const PROPS = attrs => `<div class="pp-slide-props" contenteditable="false" aria-hidden="true" style="display:block;height:0;margin:0;padding:0;border:0"${attrs}></div>`;
const FRONT = 'data-layer="front"';
const PNG_A = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEElEQVR4nGOQizoBRwzEcQD9oxQB2jyOrgAAAABJRU5ErkJggg==';
const PNG_B = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEElEQVR4nGMQWWADRwzEcQCDww8BPjSCQgAAAABJRU5ErkJggg==';
const PNG_C = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAD0lEQVR4nGM4gQQYiOMAAM9hJYGWbiP1AAAAAElFTkSuQmCC';
const layered = (src, layer, pageIndex, extra = '') => `<img class="editor-image" src="${src}" alt="" style="width: 60px; height: 40px; position: absolute; left: 120px; top: 0px; z-index: ${layer === 'front' ? 5 : -1}" data-layer="${layer}" data-wrap="inline" data-page-index="${pageIndex}" data-page-left-pt="40" data-page-top-pt="30"${extra}>`;
const DECK = [
  `<h2>Un titre</h2><p>Premier texte ${layered(PNG_C, 'behind', 0, ' data-repeat="true"')}</p>`,
  `${PROPS(' data-notes="Notes deux"')}<h2>Deux titre</h2><p>Deuxième texte ${layered(PNG_A, 'front', 1)}</p>`,
  `${PROPS(' data-hidden="true"')}<h2>Trois titre</h2><p>Troisième texte</p>`,
  `<h2>Quatre titre</h2><p>Quatrième texte ${layered(PNG_B, 'front', 3)}</p>`,
].join(BR).replace(/'/g, '&#39;');
const SEED = seedModels({ record: { id: 1, Nom: 'Alice', Statut: 'Urgent' } }) + `
  add(7, 'Présentation', '${DECK}', false, 'presentation');
  stub.state.nextRowId.Publipostage_Modeles = 20;
`;

const TEXTS = {
  fr: {
    tip: n => `Exporter la diapositive ${n} (PowerPoint ou PDF)`, tipMany: n => `Exporter les ${n} diapositives choisies (PowerPoint ou PDF)`,
    label: n => `Exporter la diapositive ${n}`, labelMany: n => `Exporter les ${n} diapositives choisies`,
    pptx: 'Exporter en PowerPoint', pdf: 'Exporter en PDF', pptxMany: n => `Exporter les ${n} diapositives en PowerPoint`, pdfMany: n => `Exporter les ${n} diapositives en PDF`,
    name: /^Présentation - diapositives 2-3 - Alice\.(pptx|pdf)$/, nameOne: /^Présentation - diapositive 4 - Alice\.pdf$/, nameCursor: /^Présentation - diapositive 3 - Alice\.pptx$/, noExport: 'Indisponible : l’export n’est pas autorisé pour vous dans ce document',
    pptxDone: 'PowerPoint généré.', menu4: 'Diapositive 4', failed: 'Export impossible : les diapositives n’ont pas pu être isolées du reste du texte.', busy: 'Un export est déjà en cours : patientez jusqu’à sa fin.',
  },
  en: {
    tip: n => `Export slide ${n} (PowerPoint or PDF)`, tipMany: n => `Export the ${n} chosen slides (PowerPoint or PDF)`,
    label: n => `Export slide ${n}`, labelMany: n => `Export the ${n} chosen slides`,
    pptx: 'Export to PowerPoint', pdf: 'Export to PDF', pptxMany: n => `Export the ${n} slides to PowerPoint`, pdfMany: n => `Export the ${n} slides to PDF`,
    name: /^Présentation - slides 2-3 - Alice\.(pptx|pdf)$/, nameOne: /^Présentation - slide 4 - Alice\.pdf$/, nameCursor: /^Présentation - slide 3 - Alice\.pptx$/, noExport: 'Unavailable: export is not allowed for you in this document',
    pptxDone: 'PowerPoint generated.', menu4: 'Slide 4', failed: 'Export failed: the slides could not be separated from the rest of the text.', busy: 'An export is already running: wait for it to finish.',
  },
};

// Les gestes à la vraie souris et au vrai clavier : les éléments se lisent dans le cadre de l'app (`app`), la souris et le clavier sont ceux de la page (`page`), décalés de la place du cadre.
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
  const rectOf = async (selector, index = 0) => {
    const c = await app.evaluate(([sel, i]) => {
      const el = document.querySelectorAll(sel)[i];
      if (!el) return null;
      el.scrollIntoView({ block: 'nearest' });
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }, [selector, index]);
    if (!c) return null;
    const o = await offset();
    return { x: c.x + o.x, y: c.y + o.y };
  };
  const reach = async (c) => { await page.mouse.move(c.x - 10, c.y); await page.mouse.move(c.x, c.y, { steps: 2 }); await sleep(80); };
  const click = async (selector, index = 0, modifier = null, button = 'left') => {
    const c = await rectOf(selector, index);
    if (!c) throw new Error('introuvable : ' + selector + ' #' + index);
    await reach(c);
    if (modifier) await page.keyboard.down(modifier);
    await page.mouse.click(c.x, c.y, { button });
    if (modifier) await page.keyboard.up(modifier);
    await sleep(300);
  };
  const press = async (key) => { await page.keyboard.press(key); await sleep(220); };
  return { click, press, rectOf };
}

// Ce que la page montre : la bande (nombre de diapositives, le choix), le bouton « Exporter », le menu ouvert, le coin d'état.
const look = app => app.evaluate(() => {
  const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { left: Math.round(r.left * 10) / 10, top: Math.round(r.top * 10) / 10, right: Math.round(r.right * 10) / 10, bottom: Math.round(r.bottom * 10) / 10, width: Math.round(r.width * 10) / 10, height: Math.round(r.height * 10) / 10 }; };
  const button = document.querySelector('.pp-slide-export-open');
  const show = document.querySelector('.pp-slide-show-split');
  const panel = document.querySelector('.pp-slide-exports.visible');
  const menu = document.querySelector('.pp-slide-menu.visible');
  const rowsOf = el => (el ? Array.from(el.querySelectorAll('[data-action^="export"]')).map(b => ({ action: b.dataset.action, text: b.textContent, disabled: b.getAttribute('aria-disabled'), title: b.title, box: box(b) })) : []);
  const active = document.activeElement;
  return {
    items: document.querySelectorAll('.pp-slide-item').length,
    chosen: SlideStrip.overview.state() ? SlideStrip.overview.state().chosen : null,
    button: button ? { box: box(button), label: button.getAttribute('aria-label'), title: button.title, popup: button.getAttribute('aria-haspopup'), expanded: button.getAttribute('aria-expanded'), disabled: button.getAttribute('aria-disabled'), text: button.textContent.trim(), icon: button.querySelectorAll('svg').length, hidden: button.querySelector('svg') ? button.querySelector('svg').getAttribute('aria-hidden') : null } : null,
    show: box(show), strip: box(document.querySelector('.pp-slide-strip')), head: box(document.querySelector('.pp-slide-head')),
    panel: panel ? { label: panel.getAttribute('aria-label'), role: panel.getAttribute('role'), box: box(panel), rows: rowsOf(panel) } : null,
    menu: menu ? { label: menu.getAttribute('aria-label'), rows: rowsOf(menu) } : null,
    focus: active ? (active.dataset && active.dataset.action ? 'row:' + active.dataset.action : (active.classList.contains('pp-slide-export-open') ? 'button' : (active.closest('.pp-slide-item') ? 'item' : active.tagName))) : '',
    status: document.getElementById('status-msg').textContent,
    html: EditorCore.getEditor().getHTML(),
    inner: [window.innerWidth, window.innerHeight],
  };
});

const unzipList = file => execFileSync('unzip', ['-Z1', file]).toString().split('\n').filter(Boolean);
const unzipPart = (file, name) => execFileSync('unzip', ['-p', file, name]).toString();
const textsOf = xml => Array.from(xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)).map(m => m[1]).join(' ');
const pdfPages = file => Number((/Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', [file]).toString()) || [])[1] || 0);
const pdfText = (file, n) => execFileSync('pdftotext', ['-f', String(n), '-l', String(n), '-layout', file, '-']).toString();
const pdfImages = (file, n) => execFileSync('pdfimages', ['-list', '-f', String(n), '-l', String(n), file]).toString().split('\n').slice(2).filter(line => line.trim()).length;
const download = (page, action, timeout = 120000) => Promise.all([page.waitForEvent('download', { timeout }).catch(() => null), action()]).then(([file]) => file);

async function open(tab, id, slides) {
  await Promise.race([
    tab.page.evaluate(n => window.__gfsStub.ouvrir({ fichier: { id: String(n), type: 'modele' }, type: '', dossier: '', raison: 'explorateur' }), id),
    sleep(20000),
  ]);
  await tab.app.waitForFunction(([n, count]) => {
    const strip = document.querySelector('.pp-slide-strip');
    return String(Templates.getCurrentId()) === String(n) && !!strip && !strip.hidden && document.querySelectorAll('.pp-slide-item').length === count;
  }, [id, slides], { timeout: 15000 }).catch(() => {});
  await sleep(1200);
}

async function run(lang, colorScheme) {
  const T = TEXTS[lang];
  const tag = `[${lang} ${colorScheme}] `;
  const A = await t.openPage({ hosted: true, framed: true, stub: { extensions: ACTIVE, langue: lang }, seed: SEED, lang, colorScheme });
  const { page, app } = A;
  const g = toolsOf(A);
  await open(A, 7, 4);
  // Le nom d'un fichier se lit sur le lien que l'app clique (`download`) : le cadre isolé du banc d'essai le perd dans le téléchargement (« download »).
  await app.evaluate(() => {
    window.__names = [];
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (this.download) window.__names.push(this.download); return click.apply(this, arguments); };
    const dispatch = EventTarget.prototype.dispatchEvent;
    EventTarget.prototype.dispatchEvent = function (event) { if (this instanceof HTMLAnchorElement && this.download && event.type === 'click') window.__names.push(this.download); return dispatch.apply(this, arguments); };
  });
  const lastName = () => app.evaluate(() => window.__names[window.__names.length - 1] || '');
  await g.click('.pp-slide-thumb', 0);
  let s = await look(app);
  const original = s.html;

  // --- Le bouton, dans l'en-tête, à droite de « Présenter ».
  const b = s.button;
  check(tag + 'le bouton « Exporter » est dans l’en-tête de la bande, à droite de « Présenter », un carré de 24 px à la même hauteur, entier dans la bande',
    !!b && Math.abs(b.box.width - 24) < 0.6 && Math.abs(b.box.height - 24) < 0.6 && !!s.show && b.box.left >= s.show.right && b.box.left - s.show.right < 8 && Math.abs(b.box.top - s.show.top) < 1.5
    && b.box.left >= s.strip.left && b.box.right <= s.strip.right && b.box.top >= s.head.top - 0.5 && b.box.bottom <= s.head.bottom + 0.5, { button: b && b.box, show: s.show, strip: s.strip, head: s.head });
  check(tag + 'une icône sans texte (cachée aux lecteurs d’écran), un menu au clic, son nom est l’info-bulle et le nom accessible : « ' + T.tip(1) + ' »',
    !!b && b.text === '' && b.icon === 1 && b.hidden === 'true' && b.popup === 'menu' && b.expanded === 'false' && b.disabled === 'false' && b.title === T.tip(1) && b.label === T.tip(1), b);
  const contrast = await contrastOf(app, '.pp-slide-export-open');
  check(tag + 'son icône est lisible (>= 4,5:1)', contrast >= 4.5, contrast);

  // --- Les miniatures 2 et 3 choisies ensemble.
  await g.click('.pp-slide-thumb', 1);
  await g.click('.pp-slide-thumb', 2, 'Shift');
  s = await look(app);
  check(tag + 'les miniatures 2 et 3 choisies : l’info-bulle du bouton dit « ' + T.tipMany(2) + ' »', JSON.stringify(s.chosen) === '[1,2]' && s.button.title === T.tipMany(2) && s.button.label === T.tipMany(2), { chosen: s.chosen, title: s.button.title });

  // --- Le menu du bouton.
  await g.click('.pp-slide-export-open');
  s = await look(app);
  const rows = s.panel ? s.panel.rows : [];
  check(tag + 'un clic sur « Exporter » ouvre un menu de deux lignes, « ' + T.pptxMany(2) + ' » puis « ' + T.pdfMany(2) + ' », entier dans le panneau et sous le nom « ' + T.labelMany(2) + ' »',
    !!s.panel && s.panel.role === 'menu' && s.panel.label === T.labelMany(2) && rows.length === 2 && rows[0].action === 'exportPptx' && rows[0].text === T.pptxMany(2) && rows[1].action === 'exportPdf' && rows[1].text === T.pdfMany(2)
    && rows.every(r => r.disabled === 'false' && r.box.width > 0 && r.box.left >= 0 && r.box.right <= s.inner[0] && r.box.bottom <= s.inner[1]) && s.button.expanded === 'true', s.panel);
  const rowContrast = await contrastOf(app, '.pp-slide-exports.visible [data-action="exportPdf"]');
  check(tag + 'le texte des lignes est lisible (>= 4,5:1)', rowContrast >= 4.5, rowContrast);

  // --- PowerPoint : deux diapositives, la 2 et la 3.
  const pptxFile = await download(page, () => g.click('.pp-slide-exports.visible [data-action="exportPptx"]'));
  const pptxPath = pptxFile ? await pptxFile.path() : '';
  const pptxName = await lastName();
  check(tag + 'un fichier .pptx part, qui dit ses diapositives dans son nom (« ' + T.name.source + ' »), après celui de la présentation et avant celui de la ligne', !!pptxFile && T.name.test(pptxName) && /\.pptx$/.test(pptxName), { pptxName });
  let slidesOf = [];
  let notes = '';
  if (pptxFile) {
    const names = unzipList(pptxPath);
    slidesOf = names.filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, c) => Number(/\d+/.exec(a)[0]) - Number(/\d+/.exec(c)[0])).map(n => ({ name: n, xml: unzipPart(pptxPath, n) }));
    notes = names.filter(n => /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(n)).map(n => textsOf(unzipPart(pptxPath, n))).join(' | ');
  }
  const texts = slidesOf.map(x => textsOf(x.xml));
  check(tag + 'le .pptx a DEUX diapositives, la 2e et la 3e de la présentation dans l’ordre, rien de la 1re ni de la 4e', slidesOf.length === 2 && /Deux titre/.test(texts[0]) && /Deuxième texte/.test(texts[0]) && /Trois titre/.test(texts[1]) && !texts.some(x => /Un titre|Premier texte|Quatre titre|Quatrième/.test(x)), { texts });
  check(tag + 'la 3e, masquée, le reste dans le fichier (show="0") ; la 2e n’est pas masquée ; les notes de la 2e (« Notes deux ») sont celles du fichier', slidesOf.length === 2 && /<p:sld [^>]*show="0"/.test(slidesOf[1].xml) && !/<p:sld [^>]*show="0"/.test(slidesOf[0].xml) && /Notes deux/.test(notes), { notes });
  check(tag + 'la forme « Devant le texte » de la 2e est dans sa diapositive (une image), pas dans celle de la 3e', slidesOf.length === 2 && (slidesOf[0].xml.match(/<p:pic>/g) || []).length >= 1 && !/<p:pic>/.test(slidesOf[1].xml), { pics: slidesOf.map(x => (x.xml.match(/<p:pic>/g) || []).length) });
  s = await look(app);
  check(tag + 'la présentation n’a pas bougé, les miniatures 2 et 3 restent choisies, le coin d’état dit « ' + T.pptxDone + ' »', s.html === original && JSON.stringify(s.chosen) === '[1,2]' && s.status.trim() === T.pptxDone && !s.panel, { same: s.html === original, chosen: s.chosen, status: s.status });

  // --- PDF : deux pages.
  await g.click('.pp-slide-export-open');
  const pdfFile = await download(page, () => g.click('.pp-slide-exports.visible [data-action="exportPdf"]'));
  const pdfPath = pdfFile ? await pdfFile.path() : '';
  const pdfName = await lastName();
  const pages = pdfFile ? pdfPages(pdfPath) : 0;
  const text1 = pdfFile ? pdfText(pdfPath, 1) : '';
  const text2 = pdfFile ? pdfText(pdfPath, 2) : '';
  check(tag + 'un PDF de deux pages part, qui dit ses diapositives dans son nom : « Deux titre » sur la page 1, « Trois titre » sur la page 2, rien de la 1re ni de la 4e',
    !!pdfFile && T.name.test(pdfName) && /\.pdf$/.test(pdfName) && pages === 2 && /Deux titre/.test(text1) && /Trois titre/.test(text2) && !/Un titre|Quatre titre/.test(text1 + text2), { pdfName, pages, text1: text1.trim(), text2: text2.trim() });
  const images = pdfFile ? [pdfImages(pdfPath, 1), pdfImages(pdfPath, 2)] : [];
  check(tag + 'la forme « Devant le texte » de la 2e est sur la page 1 du PDF (sa nouvelle place) et l’image « Sur toutes les pages » de la 1re, laissée, est sur chacune des deux',
    images.length === 2 && images[0] >= 2 && images[1] >= 1 && images[0] > images[1], { images });
  s = await look(app);
  check(tag + 'la présentation n’a pas bougé, le choix non plus', s.html === original && JSON.stringify(s.chosen) === '[1,2]', { same: s.html === original, chosen: s.chosen });

  // --- Le menu d'une miniature hors du choix : une seule diapositive.
  await g.click('.pp-slide-thumb', 3, null, 'right');
  s = await look(app);
  const menuRows = s.menu ? s.menu.rows : [];
  check(tag + 'clic droit sur la miniature 4, hors du choix : le menu est celui de la diapositive 4 seule, avec « ' + T.pptx + ' » et « ' + T.pdf + ' », actives',
    !!s.menu && s.menu.label === T.menu4 && menuRows.length === 2 && menuRows[0].text === T.pptx && menuRows[1].text === T.pdf && menuRows.every(r => r.disabled === 'false' && r.box.width > 0 && r.box.bottom <= s.inner[1] && r.box.right <= s.inner[0]), { chosen: s.chosen, menu: s.menu });
  const oneFile = await download(page, () => g.click('.pp-slide-menu.visible [data-action="exportPdf"]'));
  const onePath = oneFile ? await oneFile.path() : '';
  const oneName = await lastName();
  check(tag + '« ' + T.pdf + ' » : un PDF d’UNE page, « Quatre titre », qui dit « diapositive 4 » dans son nom, la forme de la 4e avec elle',
    !!oneFile && T.nameOne.test(oneName) && pdfPages(onePath) === 1 && /Quatre titre/.test(pdfText(onePath, 1)) && !/Trois titre/.test(pdfText(onePath, 1)) && pdfImages(onePath, 1) >= 2, { oneName, pages: oneFile ? pdfPages(onePath) : 0, images: oneFile ? pdfImages(onePath, 1) : 0 });

  // --- exportHtml : les pages des formes suivent leur diapositive.
  const pageIndexes = await app.evaluate(() => {
    const of = set => Array.from(new DOMParser().parseFromString(SlideStrip.exportHtml(set), 'text/html').body.querySelectorAll('img[data-layer="front"]')).map(img => Number(img.getAttribute('data-page-index')));
    const doc = new DOMParser().parseFromString(EditorCore.getEditor().getHTML(), 'text/html');
    return { all: Array.from(doc.body.querySelectorAll('img[data-layer="front"]')).map(img => Number(img.getAttribute('data-page-index'))), second: of([1]), fourth: of([3]), both: of([1, 3]), none: SlideStrip.exportHtml([]), beyond: SlideStrip.exportHtml([9]) };
  });
  check(tag + 'exportHtml : la forme de la 2e est en page 1 (index) et celle de la 4e en page 0 seule, 1 avec la 2e ; rien de choisi, rien',
    JSON.stringify(pageIndexes.all) === '[1,3]' && JSON.stringify(pageIndexes.second) === '[0]' && JSON.stringify(pageIndexes.fourth) === '[0]' && JSON.stringify(pageIndexes.both) === '[0,1]' && pageIndexes.none === '' && pageIndexes.beyond === '', pageIndexes);

  // --- Dans la vue d'ensemble : le menu d'une carte a les mêmes lignes.
  await g.click('.pp-slide-overview-open');
  await sleep(500);
  await g.click('.pp-ov-card', 1, null, 'right');
  s = await look(app);
  check(tag + 'dans la vue d’ensemble, le clic droit sur une carte ouvre le menu de la diapositive, avec « ' + T.pptx + ' » et « ' + T.pdf + ' »', !!s.menu && s.menu.rows.length === 2 && s.menu.rows[0].text === T.pptx && s.menu.rows[1].text === T.pdf, s.menu);
  await g.press('Escape');
  await g.press('Escape');
  await sleep(400);

  // --- Sans choix : la diapositive du curseur.
  await g.click('.pp-slide-thumb', 2);
  s = await look(app);
  check(tag + 'sans choix de plusieurs, l’info-bulle dit la diapositive du curseur : « ' + T.tip(3) + ' »', s.button.title === T.tip(3) && JSON.stringify(s.chosen) === '[2]', { title: s.button.title, chosen: s.chosen });
  await g.click('.pp-slide-export-open');
  s = await look(app);
  check(tag + 'son menu a alors les lignes d’une diapositive : « ' + T.pptx + ' » et « ' + T.pdf + ' »', !!s.panel && s.panel.label === T.label(3) && s.panel.rows[0].text === T.pptx && s.panel.rows[1].text === T.pdf, s.panel);
  const cursorFile = await download(page, () => g.click('.pp-slide-exports.visible [data-action="exportPptx"]'));
  const cursorSlides = cursorFile ? unzipList(await cursorFile.path()).filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).length : 0;
  const cursorName = await lastName();
  check(tag + '« ' + T.pptx + ' » : un .pptx d’UNE diapositive (la 3e), qui dit « diapositive 3 » dans son nom', !!cursorFile && T.nameCursor.test(cursorName) && cursorSlides === 1, { name: cursorName, cursorSlides });

  // --- Au clavier.
  await g.click('.pp-slide-thumb', 0);
  for (let i = 0; i < 6 && (await look(app)).focus !== 'button'; i++) await g.press('Shift+Tab');
  s = await look(app);
  check(tag + 'au clavier, Maj+Tab depuis les miniatures atteint le bouton « Exporter » (le dernier de l\u2019en-tête, après « Présenter »)', s.focus === 'button', s.focus);
  await g.press('Enter');
  s = await look(app);
  check(tag + 'Entrée ouvre le menu et y met le clavier, sur « ' + T.pptx + ' »', !!s.panel && s.focus === 'row:exportPptx' && s.button.expanded === 'true', { focus: s.focus, panel: !!s.panel });
  await g.press('ArrowDown');
  s = await look(app);
  check(tag + '↓ passe à « ' + T.pdf + ' »', s.focus === 'row:exportPdf', s.focus);
  await g.press('Escape');
  s = await look(app);
  check(tag + 'Échap referme le menu et rend le clavier au bouton, rien n’est exporté', !s.panel && s.focus === 'button' && s.button.expanded === 'false', { focus: s.focus, panel: !!s.panel });

  // --- Un texte qui ne se découpe pas comme la bande le lit : rien ne part, et le coin d'état le dit.
  await app.evaluate(() => { window.__realGetHtml = Editor.getHTML; Editor.getHTML = () => '<p>seul</p>'; });
  const refused = await download(page, async () => { await app.evaluate(() => SlideStrip.exportSlides('pdf', [1])); await sleep(1200); }, 2500);
  s = await look(app);
  check(tag + 'un texte qui n\u2019a pas autant de diapositives que la bande : aucun fichier ne part et le coin d\u2019état dit « ' + T.failed + ' »', !refused && s.status.trim() === T.failed, { status: s.status });
  await app.evaluate(() => { Editor.getHTML = window.__realGetHtml; });
  // --- Un export déjà en cours : le second ne part pas, et le dit.
  const busy = await app.evaluate(async () => {
    const first = SlideStrip.exportSlides('pptx', [0, 1]);
    const second = await SlideStrip.exportSlides('pptx', [2]);
    const status = document.getElementById('status-msg').textContent;
    await first;
    return { second, status };
  });
  check(tag + 'un export déjà en cours : le deuxième ne part pas et le coin d\u2019état dit « ' + T.busy + ' »', busy.second === false && busy.status.trim() === T.busy, busy);
  await sleep(1500);

  // --- Sans droit d'export.
  await app.evaluate(() => { window.__realRights = AccessRights.get; AccessRights.get = () => ({ readOnly: false, canExport: false, canComment: true }); SlidesEntry.changed(); SlideStrip.overview.state(); });
  await g.click('.pp-slide-thumb', 1);
  s = await look(app);
  check(tag + 'sans droit d’export, le bouton est grisé et dit pourquoi', s.button.disabled === 'true' && s.button.title.includes(T.noExport), s.button);
  const blocked = await download(page, async () => { await g.click('.pp-slide-export-open'); await sleep(1500); }, 2500);
  s = await look(app);
  check(tag + 'un clic ne ouvre rien, ne télécharge rien et dit la raison dans le coin d’état', !blocked && !s.panel && s.status.includes(T.noExport), { status: s.status, panel: !!s.panel });
  await g.click('.pp-slide-thumb', 1, null, 'right');
  s = await look(app);
  check(tag + 'dans le menu d’une diapositive, les deux lignes d’export sont grisées avec la même raison', !!s.menu && s.menu.rows.length === 2 && s.menu.rows.every(r => r.disabled === 'true' && r.title.includes(T.noExport)), s.menu);
  const blockedRow = await download(page, async () => { await g.click('.pp-slide-menu.visible [data-action="exportPdf"]'); await sleep(1500); }, 2500);
  check(tag + 'un clic sur une ligne grisée ne télécharge rien', !blockedRow, null);
  await g.press('Escape');
  await app.evaluate(() => { AccessRights.get = window.__realRights; SlidesEntry.changed(); });
  await sleep(300);

  check(tag + 'aucune boîte native du navigateur', A.natives.length === 0, A.natives);
  await A.context.close();
}

await run('fr', 'light');
await run('en', 'dark');
await t.finish();
