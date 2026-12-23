#!/usr/bin/env node
// Le menu « Type d'export » (ex-« Qualité PDF ») et le menu « Exporter » au VRAI clic, à 700x400 (le panneau de Grist) : ce qu'Antoine voit et fait, pas un état interne.
//   1) le menu « Type d'export » : PDF, PDF protégé, PDF/A, Word, PowerPoint, Excel, Markdown, Markdown (modèle), HTML (fichier à déposer), HTML (contenu à coller) ; la qualité du PDF n'y est montrée que pour le PDF - les treize
//      lignes (dix types, trois qualités) entières dans le panneau 700x400, sans texte coupé, atteignables, lisibles (>= 4,5:1), en français clair puis en anglais sombre ; dans un document Excel et PowerPoint sont grisés
//      (ils restent là), dans une grille ce sont Word, PowerPoint, Markdown, Markdown (modèle) et les deux HTML ; la ligne choisie, sous la souris, garde un bleu lisible (>= 4,5:1) sur le gris du survol ;
//   2) le menu « Exporter » : titre « Exporter », rien que des options de lignes et de classeur (PDF : une seule ligne, toutes les lignes en ZIP, en un seul PDF, assemblage ; Word, Markdown et
//      les deux HTML : une seule ligne, ZIP ; Excel : une seule ligne, ZIP, un seul classeur), la coche DEVANT l'option cochée, entier dans le panneau, atteignable à la souris, aucune ligne « Exporter en… » ;
//   3) un vrai clic sur un type grisé ne choisit rien, un vrai clic sur Word, Markdown, Markdown (modèle), HTML (fichier à déposer), HTML (contenu à coller) ou Excel le choisit (ligne active, bouton du type
//      allumé, qualité du PDF cachée mais gardée) ; Markdown (modèle) n'a pas d'option de lignes : le menu « Exporter » ne montre qu'un mot qui dit ce qui part (« Un seul fichier : le modèle »), entier
//      dans le panneau, et il est grisé dans une grille ;
//   4) un vrai clic sur une option la coche et n'exporte rien ; le bouton Exporter - au clic et par Alt+P - lance l'option cochée dans le type choisi : la ligne affichée (.docx, .xlsx,
//      .md, .html, -fragment.html, .pdf) ou un lot (sa confirmation, « Annuler » n'exporte rien, « Générer » rend l'archive) ; Markdown (modèle) rend un seul .md du modèle, ses variables écrites
//      {{Table.Colonne}}, même quand « toutes les lignes de la vue (ZIP) » est cochée pour un autre type ; HTML (fichier à déposer) rend une page .html complète du texte de la ligne, HTML (contenu à coller)
//      le seul contenu à coller dans une page (-fragment.html), ni l'un ni l'autre avec un script ;
//   5) une option que le type n'a pas retombe sur « toutes les lignes de la vue (ZIP) » et revient avec son type ; un type que le modèle ne sait pas faire revient au PDF (Excel quand on repart
//      dans un document) et la qualité du PDF choisie avant est gardée ; aucune erreur de page.
//   6) les trois choix (type, qualité du PDF, une ligne / toutes) sont gardés PAR PERSONNE ET PAR MODÈLE dans la table des préférences : au vrai clic, une ligne par modèle choisi et rien
//      pour un modèle dont rien n'a changé ; dans une page rechargée (anglais, sombre) la personne retrouve ses menus tels qu'elle les a laissés, modèle par modèle ; une autre personne
//      repart de l'origine ; un compte Lecteur choisit sans rien écrire et garde son choix pour la session.
// Lancé par run-headless.mjs (groupe Node « exportTypeMouse », cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-export-type-mouse.mjs
import { readFile } from 'node:fs/promises';
import { open, stopServer, sleep, click, center, clickHoverRow, hoverRow, fire, chooseExportLines, pickTemplate, status } from './load-lib.mjs';

const PORT = Number(process.env.EXPORT_TYPE_PORT || 9010);
const SPEC = { tables: [{ id: 'PbClients', rows: 2, columns: [{ id: 'Nom', type: 'Text' }] }] };
const TYPE_MENU = '#v2-btn-quality';
const EXPORT_MENU = '#btn-export-pdf';
const TYPE_ROW = name => '#v2-quality-flyout .v2-hover-row[data-export-type="' + name + '"]';
// Le volet de gauche du menu « Type d'export » : une ligne par famille (audit d'interface du 23/12, n° 9).
const FAMILY_ROW = name => '#v2-export-families .v2-hover-row[data-export-family="' + name + '"]';
const FAMILIES = ['pdf', 'docx', 'odf', 'pptx', 'xlsx', 'md', 'html', 'eml', 'png'];
const QUALITY_ROW = name => '#v2-quality-flyout .v2-hover-row[data-quality="' + name + '"]';
const LINES_ROW = name => '#v2-export-pdf-flyout .v2-hover-row[data-export-lines="' + name + '"]';
const TEMPLATE_NOTE = '#v2-export-pdf-flyout .v2-hover-flyout-label[data-export-for~="mdTemplate"]';
const PDF_LINES = ['one', 'zip', 'merged', 'sheets'].map(LINES_ROW);
const WORD_LINES = ['one', 'zip'].map(LINES_ROW);
const MARKDOWN_LINES = WORD_LINES;
const HTML_LINES = WORD_LINES;
const EXCEL_LINES = ['one', 'zip', 'workbook'].map(LINES_ROW);
// Les neuf lignes d'export d'avant : masquées (#v2-export-legacy-rows), jamais montrées.
const OLD_ROWS = ['#v2-btn-export-pdf', '#v2-btn-export-pdf-batch', '#v2-btn-export-pdf-merged', '#v2-btn-export-pdf-sheets', '#v2-btn-export-docx', '#v2-btn-export-docx-batch',
  '#v2-btn-export-xlsx', '#v2-btn-export-xlsx-batch', '#v2-btn-export-xlsx-single'];
const CANCEL = '#pp-dialog-modal .pp-modal-actions button:first-of-type';
const NO_HF = { enabled: false, differentFirstPage: false, header: { default: '', first: '' }, footer: { default: '', first: '' } };

// Les mots de chaque langue : le titre des deux menus, les quatre types, les trois qualités et les options du menu « Exporter » selon le type et le modèle.
const WORDS = {
  fr: {
    typeLabel: 'Type d’export', variantLabel: 'Variante', families: ['PDF', 'Word (bêta)', 'OpenDocument (bêta)', 'PowerPoint (bêta)', 'Excel', 'Markdown', 'HTML', 'Email (.eml)', 'Image PNG'],
    qualityLabel: 'Qualité PDF', exportLabel: 'Exporter', destinationLabel: 'Destination du PDF', types: ['PDF simple', 'Word (bêta)', 'Excel', 'Markdown'], qualities: ['Vectoriel (par défaut)', 'Impression navigateur', 'Léger (images réduites)'],
    mdTemplate: 'Markdown (modèle)', mdTemplateNote: 'Un seul fichier : le modèle', templateExported: 'Modèle exporté en Markdown, variables comprises.',
    allTypes: ['PDF simple', 'PDF protégé', 'PDF/A (archivage)', 'Word (bêta)', 'OpenDocument (bêta)', 'PowerPoint (bêta)', 'Excel', 'Markdown', 'Markdown (modèle)', 'HTML (fichier à déposer)', 'HTML (contenu à coller)', 'HTML (modèle)'],
    html: 'HTML (fichier à déposer)', htmlFragment: 'HTML (contenu à coller)', htmlTemplate: 'HTML (modèle)', htmlTemplateNote: 'Un seul fichier : le modèle', htmlTemplateExported: 'Modèle exporté en HTML, éléments de fusion compris.', htmlGenerated: 'HTML généré.',
    pdf: ['Une seule ligne', 'Toutes les lignes de la vue (ZIP)', 'Toutes les lignes de la vue en un seul PDF', 'Assemblage avant impression'],
    pdfGrid: ['Une seule ligne', 'Toutes les valeurs de la vue (ZIP)', 'Toutes les valeurs de la vue en un seul PDF', 'Assemblage avant impression'],
    word: ['Une seule ligne', 'Toutes les lignes de la vue (ZIP)'],
    excel: ['Une seule ligne', 'Toutes les valeurs de la vue (ZIP)', 'Toutes les valeurs de la vue dans un seul classeur'],
  },
  en: {
    typeLabel: 'Export type', variantLabel: 'Variant', families: ['PDF', 'Word (beta)', 'OpenDocument (beta)', 'PowerPoint (beta)', 'Excel', 'Markdown', 'HTML', 'Email (.eml)', 'PNG image'],
    qualityLabel: 'PDF quality', exportLabel: 'Export', destinationLabel: 'PDF destination', types: ['Standard PDF', 'Word (beta)', 'Excel', 'Markdown'], qualities: ['Vector (default)', 'Browser print', 'Light (smaller images)'],
    mdTemplate: 'Markdown (template)', mdTemplateNote: 'One file: the template', templateExported: 'Template exported to Markdown, variables included.',
    allTypes: ['Standard PDF', 'Protected PDF', 'PDF/A (archiving)', 'Word (beta)', 'OpenDocument (beta)', 'PowerPoint (beta)', 'Excel', 'Markdown', 'Markdown (template)', 'HTML (file to upload)', 'HTML (content to paste)', 'HTML (template)'],
    html: 'HTML (file to upload)', htmlFragment: 'HTML (content to paste)', htmlTemplate: 'HTML (template)', htmlTemplateNote: 'One file: the template', htmlTemplateExported: 'Template exported to HTML, merge elements included.', htmlGenerated: 'HTML generated.',
    pdf: ['A single row', 'All rows of the view (ZIP)', 'All rows of the view as a single PDF', 'Assemble before printing'],
    pdfGrid: ['A single row', 'All values of the view (ZIP)', 'All values of the view as a single PDF', 'Assemble before printing'],
    word: ['A single row', 'All rows of the view (ZIP)'],
    excel: ['A single row', 'All values of the view (ZIP)', 'All values of the view in a single workbook'],
  },
};

let total = 0, failures = 0;
function check(name, pass, notes) {
  total++;
  if (pass) console.log('  ok   - ' + name);
  else { failures++; console.log('  FAIL - ' + name + (notes !== undefined ? ' (' + JSON.stringify(notes) + ')' : '')); }
}
const realErrors = w => w.errors.filter(e => !/Failed to load resource|ERR_TUNNEL|net::ERR_/.test(e));

// Ce qu'un menu montre : pour chaque sélecteur, le texte, l'état (grisée, active, cochée), la place dans le panneau, ce qui la recouvre, le contraste de son texte et la coche (visible,
// DEVANT le libellé : le texte commence après la place de la coche).
const stateOf = (page, selectors) => page.evaluate(sels => {
  const opaque = el => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c; } return 'rgb(255, 255, 255)'; };
  const lum = c => {
    const [r, g, b] = (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => { const la = lum(a), lb = lum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
  return sels.map(sel => {
    const el = document.querySelector(sel);
    if (!el) return { sel, missing: true };
    // Le menu « Type d'export » en deux volets : une variante (PDF protégé, Markdown (modèle)…) n'est montrée que quand sa famille est choisie à gauche. Sa ligne de TYPE se mesure à la place
    // qu'elle prend alors (son groupe montré à la place de celui de l'écran, le temps de la mesure : les groupes sont empilés dans la même case), pour que « entière, atteignable, lisible » se
    // vérifie pour les quatorze types sans changer le type choisi. Une ligne de qualité ne se montre jamais ainsi : elle n'est mesurée que si l'écran la montre.
    const ownGroup = el.hasAttribute('data-export-type') ? el.closest('#v2-export-variants > .v2-export-variant-group[hidden]') : null;
    const groups = ownGroup ? Array.from(ownGroup.parentElement.children).map(g => [g, g.hidden]) : [];
    groups.forEach(([g]) => { g.hidden = g !== ownGroup; });
    try {
    // Le menu « Type d'export » défile (`.v2-hover-flyout-scrollable`, sa hauteur est la place sous son bouton) : une ligne se mesure une fois amenée dans sa boîte, comme la molette le ferait, et sa
    // place dans le menu (`flowTop`, `flowBottom`) ne dépend pas du défilement.
    const box = el.closest('.v2-hover-flyout-scrollable');
    if (box && el.getBoundingClientRect().width > 0) el.scrollIntoView({ block: 'nearest' });
    const r = el.getBoundingClientRect();
    const boxRect = box ? box.getBoundingClientRect() : { top: 0 };
    const flowTop = r.top - boxRect.top + (box ? box.scrollTop : 0);
    // Une variante dont la famille n'est pas choisie garde sa place dans le volet de droite sans être montrée (`visibility: hidden`).
    const shown = r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
    const top = shown ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
    let tick = null;
    if (shown && el.hasAttribute('aria-checked')) {
      const pseudo = getComputedStyle(el, '::before');
      const range = document.createRange();
      range.selectNodeContents(el);
      const textLeft = range.getBoundingClientRect().left;
      tick = { visible: pseudo.visibility === 'visible', width: parseFloat(pseudo.width), inFront: textLeft >= r.left + parseFloat(pseudo.width) };
    }
    return {
      sel, text: el.textContent.trim(), shown, top: r.top, bottom: r.bottom, flowTop, flowBottom: flowTop + r.height, scrolls: !!box && box.scrollHeight > box.clientHeight + 1, active: el.classList.contains('is-active'), ticked: el.getAttribute('aria-checked') === 'true', tick,
      greyed: el.classList.contains('v2-hover-row-disabled') && el.getAttribute('aria-disabled') === 'true', live: !el.classList.contains('v2-hover-row-disabled') && !el.hasAttribute('aria-disabled'),
      inside: shown && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, reachable: !!top && el.contains(top), cut: el.scrollWidth > el.clientWidth + 1,
      contrast: Math.round(ratio(getComputedStyle(el).color, opaque(el)) * 100) / 100,
    };
    } finally { groups.forEach(([g, was]) => { g.hidden = was; }); }
  });
}, selectors);
// Une ligne sous la VRAIE souris : survolée (:hover), peinte de son fond de survol (le contraste de son texte se mesure sur ce fond, jamais sur celui du menu derrière) et, quand elle est
// choisie (is-active), toujours bleue et en gras.
const hoveredRow = async (page, menu, row) => {
  await hoverRow(page, menu, row);
  return page.evaluate(sel => {
    const el = document.querySelector(sel);
    const cs = getComputedStyle(el);
    const rgb = c => (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
    const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const lum = c => { const [r, g, b] = rgb(c).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const [r, g, b] = rgb(cs.color);
    const la = lum(cs.color), lb = lum(cs.backgroundColor);
    return {
      sel, hovered: el.matches(':hover'), active: el.classList.contains('is-active'), painted: !/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor), blue: b > r && b > g,
      bold: Number(cs.fontWeight) >= 700, color: cs.color, background: cs.backgroundColor, contrast: Math.round((Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05) * 100) / 100,
    };
  }, row);
};
const chosenReadable = s => s.hovered && s.active && s.painted && s.blue && s.bold && s.contrast >= 4.5;
// Les intitulés que le menu montre (un intitulé masqué n'a pas de cadre) : le menu doit être ouvert (survolé) pour que la mise en page existe.
const labelsOf = (page, flyout) => page.evaluate(sel => Array.from(document.querySelectorAll(sel + ' .v2-hover-flyout-label')).filter(l => l.getBoundingClientRect().width > 0 && getComputedStyle(l).visibility !== 'hidden').map(l => l.textContent.trim()), flyout);
const typeValue = page => page.evaluate(() => document.getElementById('v2-export-type').value);
const qualityValue = page => page.evaluate(() => document.getElementById('v2-pdf-quality').value);
const linesValue = page => page.evaluate(() => document.getElementById('v2-export-lines').value);
const tickedLines = page => page.evaluate(() => Array.from(document.querySelectorAll('#v2-export-pdf-flyout .v2-hover-row[data-export-lines][aria-checked="true"]')).map(r => r.dataset.exportLines).join());
const typeButtonLit = page => page.evaluate(() => document.getElementById('v2-btn-quality').classList.contains('active'));
const dialogState = page => page.evaluate(() => {
  const ov = document.getElementById('pp-dialog-modal');
  if (!ov || getComputedStyle(ov).display === 'none') return null;
  const box = ov.querySelector('.modal-content').getBoundingClientRect();
  return { title: ov.querySelector('h3').textContent, message: ov.querySelector('.pp-dialog-message').textContent, inside: box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight };
});
// Un geste qui doit lancer un téléchargement : le fichier (ou null si rien n'arrive dans le délai).
const download = (page, action, timeout = 90000) => Promise.all([page.waitForEvent('download', { timeout }).catch(() => null), action()]).then(([file]) => file);
const nameOf = file => (file ? file.suggestedFilename() : null);
const parkMouse = async page => { await page.mouse.move(690, 390, { steps: 3 }); await sleep(350); };
const cancelDialog = async page => {
  await page.mouse.click(...(await page.evaluate(sel => { const r = document.querySelector(sel).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, CANCEL)));
  await sleep(500);
};

// « + » puis « Nouvelle grille » ou « Nouveau document » à la vraie souris ; la question « Modifications non enregistrées » (s'il y en a une) se répond « Abandonner ».
async function newModel(page, which) {
  await clickHoverRow(page, '#v2-new-template-group', which === 'grid' ? '#v2-btn-new-grid' : '#v2-btn-new-document');
  await sleep(500);
  const discard = await page.evaluate(() => {
    const ov = document.getElementById('pp-dialog-modal');
    if (!ov || getComputedStyle(ov).display === 'none') return null;
    const button = Array.from(ov.querySelectorAll('.pp-modal-actions button')).filter(b => !b.hidden).find(b => /^(Ne pas enregistrer|Don’t save)$/.test(b.textContent));
    if (!button) return null;
    const r = button.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  if (discard) { await page.mouse.click(discard.x, discard.y); await sleep(500); }
  await parkMouse(page);
}

// Le menu « Type d'export » en deux volets (audit d'interface du 23/12, changement n° 9, demande du porteur : « colonne "variante" affichée dynamiquement en fonction du type choisi volet de
// gauche, et rien si pas de sujet »). Avant : 14 types et 3 qualités dans une seule colonne de 452 px, qui défilait dans un panneau de 400 (quatre lignes sous le bord). Au vrai clic :
// neuf familles à gauche ; à droite la variante de la famille choisie (et la qualité pour le PDF), rien pour une famille sans variante ; le menu ne défile plus, ne change ni de place ni de
// taille d'une famille à l'autre, et reste ouvert quand la main va du bouton à une famille EN BIAIS (les familles sont à gauche du bouton, que le bord droit du cadre repousse).
// Part du PDF et y revient.
async function twoPanes(page, lang, tag) {
  const W = WORDS[lang];
  console.log(`\n[${tag}] Le menu « ${W.typeLabel} » en deux volets : les familles à gauche, la variante de la famille choisie à droite`);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const paneState = () => page.evaluate(() => {
    const menu = document.getElementById('v2-quality-flyout');
    const seen = el => el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility !== 'hidden';
    const box = el => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); };
    const rowsOf = id => Array.from(document.querySelectorAll('#' + id + ' .v2-hover-row')).filter(seen);
    const left = rowsOf('v2-export-families'), right = rowsOf('v2-export-variants');
    const leftEdge = left.length ? Math.max(...left.map(l => l.getBoundingClientRect().right)) : 0;
    return {
      type: document.getElementById('v2-export-type').value, open: seen(menu), menu: box(menu), scrolls: menu.scrollHeight > menu.clientHeight + 1,
      left: left.map(r => r.textContent.trim()), leftActive: left.filter(r => r.classList.contains('is-active')).map(r => r.dataset.exportFamily), leftBoxes: left.map(box),
      right: right.map(r => r.textContent.trim()), rightActive: right.filter(r => r.classList.contains('is-active')).map(r => r.dataset.exportType || r.dataset.quality),
      rightOfLeft: right.every(r => r.getBoundingClientRect().left >= leftEdge - 1),
      labels: Array.from(menu.querySelectorAll('.v2-hover-flyout-label')).filter(seen).map(l => l.textContent.trim()),
      outside: left.concat(right).filter(r => { const b = r.getBoundingClientRect(); return b.bottom > innerHeight - 4 || b.right > innerWidth || b.left < 0; }).length,
    };
  });
  await hoverRow(page, TYPE_MENU, FAMILY_ROW('docx'));
  const start = await paneState();
  const families = await stateOf(page, FAMILIES.map(FAMILY_ROW));
  check(`${tag} : le volet de gauche porte les neuf familles (${W.families.join(', ')}), dans cet ordre de haut en bas, entières, atteignables, sans texte coupé, lisibles (>= 4,5:1)`,
    same(families.map(r => r.text), W.families) && families.every((r, i) => (i === 0 || r.flowTop >= families[i - 1].flowBottom - 1) && r.shown && r.inside && r.reachable && !r.cut && r.contrast >= 4.5),
    families.map(r => ({ text: r.text, shown: r.shown, inside: r.inside, reachable: r.reachable, cut: r.cut, contrast: r.contrast })));
  check(`${tag} : le menu tient dans le panneau 700x400 SANS défiler : aucune ligne sous le bord, aucune molette (avant : une colonne de 452 px qui défilait, quatre lignes cachées)`,
    start.open && !start.scrolls && start.outside === 0, { menu: start.menu, scrolls: start.scrolls, outside: start.outside });
  check(`${tag} : pour le PDF, le volet de droite porte « ${W.variantLabel} » (${W.allTypes.slice(0, 3).join(', ')}) puis « ${W.qualityLabel} » (${W.qualities.join(', ')}), à droite des familles ; la famille PDF et « ${W.allTypes[0]} » sont actifs`,
    start.type === 'pdf' && same(start.right, [...W.allTypes.slice(0, 3), ...W.qualities]) && same(start.labels, [W.typeLabel, W.variantLabel, W.qualityLabel]) && start.rightOfLeft && same(start.leftActive, ['pdf']) && start.rightActive[0] === 'pdf', start);

  await clickHoverRow(page, TYPE_MENU, FAMILY_ROW('docx'));
  await sleep(250);
  const word = await paneState();
  check(`${tag} : une famille sans variante (Word) : un vrai clic la choisit et le volet de droite est VIDE (ni ligne ni intitulé « ${W.variantLabel} »)`,
    word.type === 'docx' && word.right.length === 0 && same(word.labels, [W.typeLabel]) && same(word.leftActive, ['docx']), { type: word.type, right: word.right, labels: word.labels, leftActive: word.leftActive });
  check(`${tag} : d'une famille à l'autre le menu reste ouvert, à la même place et de la même taille, et le volet de gauche ne bouge pas sous la souris`,
    word.open && same(word.menu, start.menu) && same(word.leftBoxes, start.leftBoxes), { before: start.menu, after: word.menu });

  await clickHoverRow(page, TYPE_MENU, FAMILY_ROW('md'));
  await sleep(250);
  const markdown = await paneState();
  check(`${tag} : la famille Markdown choisit son premier type (« md ») et montre ses deux variantes à droite (${W.allTypes.slice(7, 9).join(', ')}), la première active ; pas de qualité`,
    markdown.type === 'md' && same(markdown.right, W.allTypes.slice(7, 9)) && same(markdown.rightActive, ['md']) && same(markdown.labels, [W.typeLabel, W.variantLabel]) && same(markdown.menu, start.menu), markdown);
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('mdTemplate'));
  await sleep(250);
  const template = await paneState();
  check(`${tag} : un vrai clic sur la variante « ${W.mdTemplate} » la choisit : elle est active à droite, la famille Markdown reste active à gauche`,
    template.type === 'mdTemplate' && same(template.rightActive, ['mdTemplate']) && same(template.leftActive, ['md']), { type: template.type, rightActive: template.rightActive, leftActive: template.leftActive });
  await clickHoverRow(page, TYPE_MENU, FAMILY_ROW('md'));
  await sleep(250);
  check(`${tag} : un clic sur la famille déjà choisie ne change pas la variante (« mdTemplate » reste)`, (await typeValue(page)) === 'mdTemplate', await typeValue(page));

  await clickHoverRow(page, TYPE_MENU, FAMILY_ROW('html'));
  await sleep(250);
  const html = await paneState();
  check(`${tag} : la famille HTML choisit « html » et montre ses trois variantes (${W.allTypes.slice(9, 12).join(', ')}), entières dans le panneau`,
    html.type === 'html' && same(html.right, W.allTypes.slice(9, 12)) && same(html.rightActive, ['html']) && html.outside === 0 && same(html.menu, start.menu), html);
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('htmlFragment'));
  await sleep(250);
  check(`${tag} : un vrai clic sur « ${W.htmlFragment} » la choisit`, (await typeValue(page)) === 'htmlFragment', await typeValue(page));

  // En biais : du bouton droit vers une famille, en ligne droite, à la vitesse d'une main. Le chemin sort du bouton par son côté gauche ; le plus plat (vers « PDF », la première ligne) frôle le
  // bouton voisin. Le menu doit être encore là à l'arrivée, bien après le délai de grâce (il tient alors par le survol), et le clic choisit.
  const diagonal = async (rowSel) => {
    await parkMouse(page);
    const from = await center(page, TYPE_MENU);
    await page.mouse.move(from.x - 25, from.y); await page.mouse.move(from.x, from.y, { steps: 4 }); await sleep(600);
    const to = await center(page, rowSel);
    for (let i = 1; i <= 16; i++) { await page.mouse.move(from.x + (to.x - from.x) * i / 16, from.y + (to.y - from.y) * i / 16); await sleep(18); }
    await sleep(550);
    const open = (await paneState()).open;
    await page.mouse.click(to.x, to.y);
    await sleep(250);
    return { open, type: await typeValue(page), left: Math.round(from.x - to.x) };
  };
  const toPng = await diagonal(FAMILY_ROW('png'));
  check(`${tag} : en biais du bouton à « ${W.families[8]} » (dernière famille, ${toPng.left} px à gauche du bouton) : le menu est resté ouvert et le clic la choisit`, toPng.open && toPng.type === 'png', toPng);
  const toPdf = await diagonal(FAMILY_ROW('pdf'));
  check(`${tag} : en biais du bouton à « ${W.families[0]} » (première famille, le chemin le plus plat) : le menu est resté ouvert et le clic revient au PDF simple (« pdf »)`, toPdf.open && toPdf.type === 'pdf', toPdf);
  await parkMouse(page);
  check(`${tag} : la souris partie pour de bon, le menu se referme`, !(await paneState()).open);
}

// Les deux menus, dans une langue et un thème : le menu « Type d'export » puis le menu « Exporter », dans un document (PDF, puis Word) et dans une grille (PDF, puis Excel).
async function menus(page, lang, tag) {
  const W = WORDS[lang];
  const wanted = (rows, texts) => rows.length === texts.length && rows.every((r, i) => r.text === texts[i]);
  const entire = rows => rows.every(r => r.shown && r.inside && r.reachable && !r.cut);
  const readable = rows => rows.every(r => r.contrast >= 4.5);
  const contrasts = rows => rows.map(r => r.contrast);
  const typeSels = ['pdf', 'pdfProtected', 'pdfArchive', 'docx', 'odf', 'pptx', 'xlsx', 'md', 'mdTemplate', 'html', 'htmlFragment', 'htmlTemplate'].map(TYPE_ROW);

  await twoPanes(page, lang, tag);

  console.log(`\n[${tag}] Le menu « ${W.typeLabel} » dans un document, type PDF`);
  await hoverRow(page, TYPE_MENU, TYPE_ROW('docx'));
  const typeLabels = await labelsOf(page, '#v2-quality-flyout');
  const types = await stateOf(page, [TYPE_ROW('pdf'), TYPE_ROW('docx'), TYPE_ROW('xlsx'), TYPE_ROW('md')]);
  const qualities = await stateOf(page, [QUALITY_ROW('native'), QUALITY_ROW('browser-print'), QUALITY_ROW('light')]);
  check(`${tag} : titres « ${W.typeLabel} », « ${W.variantLabel} » et « ${W.qualityLabel} » (la variante et la qualité sont montrées pour le PDF)`, JSON.stringify(typeLabels) === JSON.stringify([W.typeLabel, W.variantLabel, W.qualityLabel]), typeLabels);
  check(`${tag} : quatre types (${W.types.join(', ')}) puis trois qualités (${W.qualities.join(', ')})`, wanted(types, W.types) && wanted(qualities, W.qualities), { types: types.map(r => r.text), qualities: qualities.map(r => r.text) });
  check(`${tag} : les sept lignes sont entières dans le panneau 700x400, sans texte coupé, atteignables à la souris`, entire([...types, ...qualities]), [...types, ...qualities].filter(r => !(r.shown && r.inside && r.reachable && !r.cut)));
  check(`${tag} : le texte des sept lignes (Excel grisé compris) est lisible, >= 4,5:1`, readable([...types, ...qualities]), contrasts([...types, ...qualities]));
  // Les onze types puis les trois qualités : quatorze lignes, toutes dans le panneau. Sans le resserrement du menu (css/editor-v2.css, #v2-quality-flyout), les deux dernières qualités
  // passaient sous le pli (bas du menu à 436 px avec onze lignes) : « Impression navigateur » et « Léger » n'étaient plus atteignables, un clic dessus ne choisissait rien. Le dixième type (PDF/A)
  // l'a poussé à 412 px, sous le bas du panneau : ses marges ont été reprises, il finit vers 396 px.
  const fifteen = await stateOf(page, [...typeSels, ...['native', 'browser-print', 'light'].map(QUALITY_ROW)]);
  const innerHeight = await page.evaluate(() => window.innerHeight);
  check(`${tag} : douze types (${W.allTypes.join(', ')}) puis trois qualités, dans cet ordre de haut en bas dans leur volet (les trois PDF puis les qualités ; Word, OpenDocument, PowerPoint, Excel ; les deux Markdown ; les trois HTML)`,
    wanted(fifteen.slice(0, 12), W.allTypes) && wanted(fifteen.slice(12), W.qualities) && [[0, 1, 2, 12, 13, 14], [3, 4, 5, 6], [7, 8], [9, 10, 11]].every(col => col.every((at, i) => i === 0 || fifteen[at].flowTop >= fifteen[col[i - 1]].flowBottom - 1)), fifteen.map(r => r.text));
  check(`${tag} : les quinze lignes sont entières dans le panneau 700x400 (menu amené par la molette ; la dernière finit avant le bas, avec 4 px de marge au moins), sans texte coupé, atteignables à la souris, lisibles (>= 4,5:1)`,
    entire(fifteen) && readable(fifteen) && fifteen[14].bottom <= innerHeight - 4, { bottom: fifteen[14].bottom, panel: innerHeight, failing: fifteen.filter(r => !(r.shown && r.inside && r.reachable && !r.cut) || r.contrast < 4.5).map(r => ({ text: r.text, top: r.top, bottom: r.bottom, reachable: r.reachable })) });
  check(`${tag} : dans un document, « ${W.allTypes[5]} » (qu'un modèle de diapositives seul sait faire) est grisé comme Excel : il reste dans le menu, entier et lisible (>= 4,5:1)`,
    fifteen[5].greyed && !fifteen[5].live && !fifteen[5].active && fifteen[5].shown && fifteen[5].contrast >= 4.5 && fifteen[4].live && !fifteen[4].greyed, { powerpoint: fifteen[5], openDocument: fifteen[4] });
  check(`${tag} : au départ « PDF » et la qualité par défaut sont les lignes actives, Excel est grisé (il reste dans le menu), PDF, Word et Markdown sont actifs`,
    types[0].active && !types[1].active && !types[2].active && !types[3].active && types[0].live && types[1].live && types[2].greyed && types[3].live && qualities.filter(r => r.active).map(r => r.sel).join() === QUALITY_ROW('native') && qualities.every(r => r.live), { types, qualities });
  check(`${tag} : le bouton du type n'est pas allumé pour le PDF`, !(await typeButtonLit(page)));

  // La ligne CHOISIE sous la souris (les mesures du menu ci-dessus le survolent sur une autre ligne) : son bleu passe sur le gris du survol. Avant : 4,02:1 en clair, 4,43:1 en sombre.
  console.log(`\n[${tag}] La ligne choisie d'un menu, sous la souris`);
  const hoveredType = await hoveredRow(page, TYPE_MENU, TYPE_ROW('pdf'));
  const hoveredQuality = await hoveredRow(page, TYPE_MENU, QUALITY_ROW('native'));
  check(`${tag} : « ${W.types[0]} » (type choisi), sous la souris : sur son gris de survol, toujours bleue et en gras, lisible (>= 4,5:1)`, chosenReadable(hoveredType), hoveredType);
  check(`${tag} : « ${W.qualities[0]} » (qualité choisie), sous la souris : sur son gris de survol, toujours bleue et en gras, lisible (>= 4,5:1)`, chosenReadable(hoveredQuality), hoveredQuality);

  console.log(`\n[${tag}] Le menu « ${W.exportLabel} » dans un document, type PDF : les options de lignes, puis la destination du PDF`);
  await hoverRow(page, EXPORT_MENU, LINES_ROW('one'));
  const exportLabels = await labelsOf(page, '#v2-export-pdf-flyout');
  const pdfRows = await stateOf(page, PDF_LINES);
  const oldRows = await stateOf(page, OLD_ROWS);
  check(`${tag} : le titre du menu est « ${W.exportLabel} », suivi pour le PDF de « ${W.destinationLabel} » (js/pdf-delivery.js)`, JSON.stringify(exportLabels) === JSON.stringify([W.exportLabel, W.destinationLabel]), exportLabels);
  check(`${tag} : quatre options, dans cet ordre (${W.pdf.join(' | ')})`, wanted(pdfRows, W.pdf), pdfRows.map(r => r.text));
  check(`${tag} : les quatre options sont entières dans le panneau, atteignables, lisibles (>= 4,5:1) et actives`, entire(pdfRows) && readable(pdfRows) && pdfRows.every(r => r.live), pdfRows);
  check(`${tag} : la petite coche est devant « ${W.pdf[0]} » (cochée au départ, visible) et seulement devant elle`,
    pdfRows[0].ticked && pdfRows[0].tick.visible && pdfRows[0].tick.inFront && pdfRows.slice(1).every(r => !r.ticked && !r.tick.visible && r.tick.inFront), pdfRows.map(r => ({ ticked: r.ticked, tick: r.tick })));
  check(`${tag} : aucune ligne « Exporter en… » : les neuf lignes d'avant restent dans la page, masquées`, oldRows.every(r => !r.missing && !r.shown), oldRows.filter(r => r.shown || r.missing));

  console.log(`\n[${tag}] Un vrai clic sur une option la coche et n'exporte rien`);
  await clickHoverRow(page, EXPORT_MENU, LINES_ROW('zip'));
  await sleep(300);
  check(`${tag} : après un clic sur « ${W.pdf[1]} » : cochée (liste cachée « zip »), « ${W.pdf[0]} » décochée, aucune fenêtre`, (await linesValue(page)) === 'zip' && (await tickedLines(page)) === 'zip' && !(await dialogState(page)), { lines: await linesValue(page), ticked: await tickedLines(page) });
  await hoverRow(page, EXPORT_MENU, LINES_ROW('merged'));
  const afterZip = await stateOf(page, PDF_LINES);
  check(`${tag} : la coche a suivi (devant « ${W.pdf[1]} » seulement, devant son libellé)`, afterZip.filter(r => r.ticked).map(r => r.sel).join() === LINES_ROW('zip') && afterZip[1].tick.visible && afterZip[1].tick.inFront && !afterZip[0].tick.visible, afterZip.map(r => ({ ticked: r.ticked, tick: r.tick })));
  await clickHoverRow(page, EXPORT_MENU, LINES_ROW('merged'));
  await sleep(300);
  check(`${tag} : « ${W.pdf[2]} » cochée à son tour`, (await linesValue(page)) === 'merged' && (await tickedLines(page)) === 'merged', { lines: await linesValue(page) });

  console.log(`\n[${tag}] Le menu « ${W.typeLabel} » : un vrai clic sur Excel (grisé) ne choisit rien, un vrai clic sur Word le choisit`);
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('xlsx'));
  await sleep(300);
  check(`${tag} : le type reste PDF après un clic sur Excel grisé, sans fenêtre`, (await typeValue(page)) === 'pdf' && !(await dialogState(page)), { type: await typeValue(page) });
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('pptx'));
  await sleep(300);
  check(`${tag} : ni après un clic sur « ${W.allTypes[5]} » grisé`, (await typeValue(page)) === 'pdf' && !(await dialogState(page)), { type: await typeValue(page) });
  // La bulle de la ligne grisée (js/lock-bubble.js) reste ouverte, posée sous sa ligne, jusqu'à Échap ou un appui ailleurs : elle recouvrirait le chemin vers la ligne suivante (« Léger »), dans un menu qui défile.
  await page.keyboard.press('Escape');
  await sleep(150);
  await clickHoverRow(page, TYPE_MENU, QUALITY_ROW('light'));
  await sleep(250);
  check(`${tag} : un vrai clic sur « ${W.qualities[2]} » la choisit`, (await qualityValue(page)) === 'light', { quality: await qualityValue(page) });
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('docx'));
  await sleep(300);
  check(`${tag} : après un clic sur Word : le type vaut « docx » et le bouton du type est allumé`, (await typeValue(page)) === 'docx' && (await typeButtonLit(page)), { type: await typeValue(page), lit: await typeButtonLit(page) });
  // Le menu est survolé sur la ligne PDF : la ligne Word, active, se mesure au repos (survolée, son bleu passe sur le fond du survol).
  await hoverRow(page, TYPE_MENU, FAMILY_ROW('pdf'));
  const withWord = await stateOf(page, [TYPE_ROW('pdf'), TYPE_ROW('docx'), TYPE_ROW('xlsx'), TYPE_ROW('md'), QUALITY_ROW('native'), QUALITY_ROW('browser-print'), QUALITY_ROW('light')]);
  const wordLabels = await labelsOf(page, '#v2-quality-flyout');
  check(`${tag} : avec Word, seule la ligne Word est active et les quatre types sont entiers et lisibles`, withWord.filter(r => r.active).map(r => r.sel).join() === TYPE_ROW('docx') && entire(withWord.slice(0, 4)) && readable(withWord.slice(0, 4)), withWord.slice(0, 4));
  check(`${tag} : la qualité du PDF n'est plus montrée avec Word (ni l'intitulé « ${W.qualityLabel} », ni ses trois lignes), mais reste dans la page`,
    JSON.stringify(wordLabels) === JSON.stringify([W.typeLabel]) && withWord.slice(4).every(r => !r.missing && !r.shown), { labels: wordLabels, qualities: withWord.slice(4).map(r => r.shown) });
  check(`${tag} : la qualité choisie est gardée (« light ») en attendant le retour au PDF`, (await qualityValue(page)) === 'light', { quality: await qualityValue(page) });

  console.log(`\n[${tag}] Le menu « ${W.exportLabel} » dans un document, type Word`);
  await hoverRow(page, EXPORT_MENU, LINES_ROW('one'));
  const wordRows = await stateOf(page, WORD_LINES);
  const pdfOnly = await stateOf(page, [LINES_ROW('merged'), LINES_ROW('sheets'), LINES_ROW('workbook')]);
  check(`${tag} : deux options pour Word (${W.word.join(' | ')}), entières dans le panneau, atteignables, lisibles et actives`, wanted(wordRows, W.word) && entire(wordRows) && readable(wordRows) && wordRows.every(r => r.live), wordRows);
  check(`${tag} : « un seul PDF » (cochée avant) n'existe pas pour Word : « ${W.word[1]} » est cochée à sa place, avec sa coche devant`, wordRows[1].ticked && wordRows[1].tick.visible && wordRows[1].tick.inFront && !wordRows[0].ticked && (await linesValue(page)) === 'merged', { ticked: wordRows.map(r => r.ticked), lines: await linesValue(page) });
  check(`${tag} : les options du PDF et du classeur ne sont pas montrées pour Word`, pdfOnly.every(r => !r.missing && !r.shown), pdfOnly.filter(r => r.shown || r.missing));

  console.log(`\n[${tag}] Le menu « ${W.typeLabel} » : un vrai clic sur Markdown le choisit, avec les mêmes deux options que Word`);
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('md'));
  await sleep(300);
  check(`${tag} : après un clic sur Markdown : le type vaut « md » et le bouton du type est allumé`, (await typeValue(page)) === 'md' && (await typeButtonLit(page)), { type: await typeValue(page), lit: await typeButtonLit(page) });
  await hoverRow(page, TYPE_MENU, FAMILY_ROW('pdf'));
  const withMarkdown = await stateOf(page, [TYPE_ROW('pdf'), TYPE_ROW('docx'), TYPE_ROW('xlsx'), TYPE_ROW('md')]);
  check(`${tag} : avec Markdown, seule la ligne Markdown est active, les quatre types sont entiers et lisibles, la qualité du PDF n'est pas montrée`,
    withMarkdown.filter(r => r.active).map(r => r.sel).join() === TYPE_ROW('md') && entire(withMarkdown) && readable(withMarkdown) && JSON.stringify(await labelsOf(page, '#v2-quality-flyout')) === JSON.stringify([W.typeLabel, W.variantLabel]), withMarkdown);
  await hoverRow(page, EXPORT_MENU, LINES_ROW('one'));
  const markdownRows = await stateOf(page, MARKDOWN_LINES);
  const notMarkdown = await stateOf(page, [LINES_ROW('merged'), LINES_ROW('sheets'), LINES_ROW('workbook')]);
  check(`${tag} : deux options pour Markdown (${W.word.join(' | ')}), entières dans le panneau, atteignables, lisibles et actives, « ${W.word[1]} » cochée à la place de « un seul PDF »`,
    wanted(markdownRows, W.word) && entire(markdownRows) && readable(markdownRows) && markdownRows.every(r => r.live) && markdownRows[1].ticked && markdownRows[1].tick.visible && markdownRows[1].tick.inFront, markdownRows);
  check(`${tag} : les options du PDF et du classeur ne sont pas montrées pour Markdown`, notMarkdown.every(r => !r.missing && !r.shown), notMarkdown.filter(r => r.shown || r.missing));

  console.log(`\n[${tag}] Le menu « ${W.typeLabel} » : un vrai clic sur « ${W.mdTemplate} » le choisit ; le menu « ${W.exportLabel} » n'a plus d'option de lignes, seulement un mot qui dit ce qui part`);
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('mdTemplate'));
  await sleep(300);
  check(`${tag} : après un clic sur « ${W.mdTemplate} » : le type vaut « mdTemplate » et le bouton du type est allumé`, (await typeValue(page)) === 'mdTemplate' && (await typeButtonLit(page)), { type: await typeValue(page), lit: await typeButtonLit(page) });
  await hoverRow(page, TYPE_MENU, FAMILY_ROW('pdf'));
  const withTemplate = await stateOf(page, [TYPE_ROW('pdf'), TYPE_ROW('docx'), TYPE_ROW('xlsx'), TYPE_ROW('md'), TYPE_ROW('mdTemplate')]);
  check(`${tag} : avec « ${W.mdTemplate} », seule sa ligne est active, juste après « ${W.types[3]} » ; les cinq types sont entiers et lisibles, la qualité du PDF n'est pas montrée`,
    withTemplate.filter(r => r.active).map(r => r.sel).join() === TYPE_ROW('mdTemplate') && withTemplate[4].text === W.mdTemplate && withTemplate[4].flowTop >= withTemplate[3].flowBottom - 1 && entire(withTemplate) && readable(withTemplate)
      && JSON.stringify(await labelsOf(page, '#v2-quality-flyout')) === JSON.stringify([W.typeLabel, W.variantLabel]), withTemplate);
  await hoverRow(page, EXPORT_MENU, TEMPLATE_NOTE);
  const templateNote = (await stateOf(page, [TEMPLATE_NOTE]))[0];
  const noLines = await stateOf(page, ['one', 'zip', 'merged', 'sheets', 'workbook'].map(LINES_ROW));
  const templateLabels = await labelsOf(page, '#v2-export-pdf-flyout');
  // Ce que le mot montre vraiment : la touche « (Alt+P) » du bouton ne s'écrit que derrière le titre « Exporter » (un texte posé par le CSS n'est pas dans textContent).
  const drawn = await page.evaluate(sel => {
    const after = el => getComputedStyle(el, '::after').content;
    return { note: after(document.querySelector(sel)), title: after(document.querySelector('#v2-export-pdf-flyout .v2-hover-flyout-label:not([data-export-for])')) };
  }, TEMPLATE_NOTE);
  check(`${tag} : le menu « ${W.exportLabel} » ne montre aucune option de lignes, seulement « ${W.mdTemplateNote} », entier dans le panneau, atteignable, sans texte coupé, lisible (>= 4,5:1), sans la touche Alt+P du titre`,
    noLines.every(r => !r.missing && !r.shown) && templateNote.text === W.mdTemplateNote && templateNote.shown && templateNote.inside && templateNote.reachable && !templateNote.cut && templateNote.contrast >= 4.5
      && JSON.stringify(templateLabels) === JSON.stringify([W.exportLabel, W.mdTemplateNote]) && /^(none|normal)$/.test(drawn.note) && /Alt\+P/.test(drawn.title), { templateNote, shownLines: noLines.filter(r => r.shown || r.missing).map(r => r.sel), templateLabels, drawn });
  await parkMouse(page);

  console.log(`\n[${tag}] Le menu « ${W.typeLabel} » : un vrai clic sur « ${W.html} » puis sur « ${W.htmlFragment} » les choisit, avec les mêmes deux options que Word et Markdown`);
  for (const [type, label] of [['html', W.html], ['htmlFragment', W.htmlFragment]]) {
    await clickHoverRow(page, TYPE_MENU, TYPE_ROW(type));
    await sleep(300);
    check(`${tag} : après un clic sur « ${label} » : le type vaut « ${type} » et le bouton du type est allumé`, (await typeValue(page)) === type && (await typeButtonLit(page)), { type: await typeValue(page), lit: await typeButtonLit(page) });
    await hoverRow(page, TYPE_MENU, FAMILY_ROW('pdf'));
    const withHtml = await stateOf(page, typeSels);
    check(`${tag} : avec « ${label} », seule sa ligne est active, les douze types sont entiers et lisibles, la qualité du PDF n'est pas montrée`,
      withHtml.filter(r => r.active).map(r => r.sel).join() === TYPE_ROW(type) && entire(withHtml) && readable(withHtml) && JSON.stringify(await labelsOf(page, '#v2-quality-flyout')) === JSON.stringify([W.typeLabel, W.variantLabel]), withHtml);
    await hoverRow(page, EXPORT_MENU, LINES_ROW('one'));
    const htmlRows = await stateOf(page, HTML_LINES);
    const notHtml = await stateOf(page, [LINES_ROW('merged'), LINES_ROW('sheets'), LINES_ROW('workbook')]);
    check(`${tag} : deux options pour « ${label} » (${W.word.join(' | ')}), entières dans le panneau, atteignables, lisibles et actives, « ${W.word[1]} » cochée à la place de « un seul PDF »`,
      wanted(htmlRows, W.word) && entire(htmlRows) && readable(htmlRows) && htmlRows.every(r => r.live) && htmlRows[1].ticked && htmlRows[1].tick.visible && htmlRows[1].tick.inFront, htmlRows);
    check(`${tag} : les options du PDF et du classeur ne sont pas montrées pour « ${label} »`, notHtml.every(r => !r.missing && !r.shown), notHtml.filter(r => r.shown || r.missing));
  }
  await parkMouse(page);
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('pdf'));
  await sleep(300);
  check(`${tag} : un vrai clic sur PDF le rend (type « pdf », bouton non allumé)`, (await typeValue(page)) === 'pdf' && !(await typeButtonLit(page)), { type: await typeValue(page) });
  await hoverRow(page, TYPE_MENU, QUALITY_ROW('light'));
  const kept = await stateOf(page, [QUALITY_ROW('native'), QUALITY_ROW('browser-print'), QUALITY_ROW('light')]);
  const keptLabels = await labelsOf(page, '#v2-quality-flyout');
  check(`${tag} : retour au PDF : la qualité « ${W.qualities[2]} » choisie avant est gardée (ligne active, les trois qualités montrées et actives, avec leur intitulé)`,
    JSON.stringify(keptLabels) === JSON.stringify([W.typeLabel, W.variantLabel, W.qualityLabel]) && kept.filter(r => r.active).map(r => r.sel).join() === QUALITY_ROW('light') && kept.every(r => r.live && r.shown), { keptLabels, kept });
  await hoverRow(page, EXPORT_MENU, LINES_ROW('one'));
  const backToPdf = await stateOf(page, PDF_LINES);
  check(`${tag} : le menu « ${W.exportLabel} » retrouve « ${W.pdf[2]} » cochée (le choix gardé revient avec le PDF)`, wanted(backToPdf, W.pdf) && backToPdf.filter(r => r.ticked).map(r => r.sel).join() === LINES_ROW('merged'), backToPdf.map(r => ({ text: r.text, ticked: r.ticked })));
  await clickHoverRow(page, TYPE_MENU, QUALITY_ROW('native'));
  await sleep(250);
  await chooseExportLines(page, 'one');

  console.log(`\n[${tag}] Le menu « ${W.typeLabel} » : un vrai clic sur « ${W.htmlTemplate} » le choisit, le menu « ${W.exportLabel} » ne dit que « ${W.htmlTemplateNote} »`);
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('htmlTemplate'));
  await sleep(300);
  check(`${tag} : après un clic sur « ${W.htmlTemplate} » : le type vaut « htmlTemplate » et le bouton du type est allumé`, (await typeValue(page)) === 'htmlTemplate' && (await typeButtonLit(page)), { type: await typeValue(page), lit: await typeButtonLit(page) });
  await hoverRow(page, TYPE_MENU, FAMILY_ROW('pdf'));
  const withHtmlTemplate = await stateOf(page, typeSels);
  check(`${tag} : avec « ${W.htmlTemplate} », seule sa ligne est active, juste après « ${W.htmlFragment} » ; les douze types sont entiers et lisibles, la qualité du PDF n'est pas montrée`,
    withHtmlTemplate.filter(r => r.active).map(r => r.sel).join() === TYPE_ROW('htmlTemplate') && withHtmlTemplate[11].text === W.htmlTemplate && withHtmlTemplate[11].flowTop >= withHtmlTemplate[10].flowBottom - 1 && entire(withHtmlTemplate) && readable(withHtmlTemplate)
      && JSON.stringify(await labelsOf(page, '#v2-quality-flyout')) === JSON.stringify([W.typeLabel, W.variantLabel]), withHtmlTemplate.map(r => ({ text: r.text, active: r.active, top: r.top, bottom: r.bottom })));
  await hoverRow(page, EXPORT_MENU, TEMPLATE_NOTE);
  const htmlTemplateNote = (await stateOf(page, [TEMPLATE_NOTE]))[0];
  const htmlNoLines = await stateOf(page, ['one', 'zip', 'merged', 'sheets', 'workbook'].map(LINES_ROW));
  check(`${tag} : le menu « ${W.exportLabel} » ne montre aucune option de lignes, seulement « ${W.htmlTemplateNote} », entier dans le panneau, atteignable, sans texte coupé, lisible (>= 4,5:1)`,
    htmlNoLines.every(r => !r.missing && !r.shown) && htmlTemplateNote.text === W.htmlTemplateNote && htmlTemplateNote.shown && htmlTemplateNote.inside && htmlTemplateNote.reachable && !htmlTemplateNote.cut && htmlTemplateNote.contrast >= 4.5, { htmlTemplateNote, shownLines: htmlNoLines.filter(r => r.shown || r.missing).map(r => r.sel) });
  await parkMouse(page);

  console.log(`\n[${tag}] Dans une grille : Word, PowerPoint et Markdown grisés, Excel et OpenDocument (.ods) actifs`);
  await newModel(page, 'grid');
  await hoverRow(page, TYPE_MENU, TYPE_ROW('xlsx'));
  const gridTypes = await stateOf(page, ['pdf', 'docx', 'odf', 'pptx', 'xlsx', 'md', 'mdTemplate', 'html', 'htmlFragment', 'htmlTemplate'].map(TYPE_ROW));
  check(`${tag} : PDF, Excel et OpenDocument sont actifs, Word, PowerPoint, Markdown, « ${W.mdTemplate} » et les trois HTML sont grisés (ils restent dans le menu), les dix sont entiers dans le panneau et lisibles`,
    gridTypes[0].live && gridTypes[1].greyed && gridTypes[2].live && gridTypes[3].greyed && gridTypes[4].live && gridTypes.slice(5).every(r => r.greyed) && entire(gridTypes) && readable(gridTypes), gridTypes);
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('docx'));
  await sleep(300);
  check(`${tag} : un vrai clic sur Word grisé ne le choisit pas`, (await typeValue(page)) === 'pdf', { type: await typeValue(page) });
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('pptx'));
  await sleep(300);
  check(`${tag} : ni « ${W.allTypes[5]} » grisé`, (await typeValue(page)) === 'pdf', { type: await typeValue(page) });
  await page.keyboard.press('Escape');
  // OpenDocument sert aussi la grille (le tableur .ods) : un vrai clic le choisit, puis le PDF revient pour la suite.
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('odf'));
  await sleep(300);
  check(`${tag} : un vrai clic sur « ${W.allTypes[4]} » dans une grille le choisit (le tableur .ods)`, (await typeValue(page)) === 'odf', { type: await typeValue(page) });
  await hoverRow(page, TYPE_MENU, FAMILY_ROW('pdf'));
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('pdf'));
  await sleep(300);
  check(`${tag} : le PDF se rechoisit`, (await typeValue(page)) === 'pdf', { type: await typeValue(page) });
  await page.keyboard.press('Escape');
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('md'));
  await sleep(300);
  check(`${tag} : un vrai clic sur Markdown grisé ne le choisit pas non plus`, (await typeValue(page)) === 'pdf', { type: await typeValue(page) });
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('mdTemplate'));
  await sleep(300);
  check(`${tag} : ni « ${W.mdTemplate} » grisé`, (await typeValue(page)) === 'pdf', { type: await typeValue(page) });
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('html'));
  await sleep(300);
  check(`${tag} : ni « ${W.html} » grisé`, (await typeValue(page)) === 'pdf', { type: await typeValue(page) });
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('htmlFragment'));
  await sleep(300);
  check(`${tag} : ni « ${W.htmlFragment} » grisé`, (await typeValue(page)) === 'pdf' && !(await dialogState(page)), { type: await typeValue(page) });
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('htmlTemplate'));
  await sleep(300);
  check(`${tag} : ni « ${W.htmlTemplate} » grisé`, (await typeValue(page)) === 'pdf' && !(await dialogState(page)), { type: await typeValue(page) });
  await hoverRow(page, EXPORT_MENU, LINES_ROW('one'));
  const gridPdf = await stateOf(page, PDF_LINES);
  check(`${tag} : type PDF dans une grille, les lots parlent de « valeurs de la vue » (${W.pdfGrid.slice(1, 3).join(' | ')})`, wanted(gridPdf, W.pdfGrid) && entire(gridPdf) && readable(gridPdf), gridPdf.map(r => r.text));
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('xlsx'));
  await sleep(300);
  check(`${tag} : un vrai clic sur Excel le choisit (type « xlsx », bouton allumé, qualité du PDF cachée)`, (await typeValue(page)) === 'xlsx' && (await typeButtonLit(page)) && (await labelsOf(page, '#v2-quality-flyout')).length <= 1, { type: await typeValue(page) });
  await hoverRow(page, EXPORT_MENU, LINES_ROW('one'));
  const excelRows = await stateOf(page, EXCEL_LINES);
  const nothingElse = await stateOf(page, [LINES_ROW('merged'), LINES_ROW('sheets')]);
  check(`${tag} : trois options pour Excel (${W.excel.join(' | ')}), entières dans le panneau, atteignables, lisibles et actives`, wanted(excelRows, W.excel) && entire(excelRows) && readable(excelRows) && excelRows.every(r => r.live), excelRows);
  check(`${tag} : la coche d'Excel est devant l'option cochée (« ${W.excel[0]} »)`, excelRows[0].ticked && excelRows[0].tick.visible && excelRows[0].tick.inFront && excelRows.slice(1).every(r => !r.ticked && !r.tick.visible), excelRows.map(r => ({ ticked: r.ticked, tick: r.tick })));
  check(`${tag} : les options du PDF seul (un seul PDF, assemblage) ne sont pas montrées pour Excel`, nothingElse.every(r => !r.missing && !r.shown), nothingElse.filter(r => r.shown || r.missing));
}

let w = null;
// ---- Les choix gardés par personne et par modèle (js/export-choices.js ; table Publipostage_PreferencesModeles de js/template-preferences.js) ----
const PREFS = 'Publipostage_PreferencesModeles';
const PREF_COLUMNS = ['Utilisateur', 'ModeleId', 'Epingle', 'Dossier', 'Replie', 'TypeExport', 'QualitePdf', 'LignesExport'];
const PREF_WRITES = ['AddRecord', 'BulkAddRecord', 'UpdateRecord', 'BulkUpdateRecord', 'RemoveRecord', 'BulkRemoveRecord', 'AddVisibleColumn', 'AddColumn'];
const MARIE = 'marie@exemple.fr';
const PAUL = 'paul@exemple.fr';
// Un document de deux modèles enregistrés (« Modèle 0001 », « Modèle 0002 »), la personne qui l'ouvre et, pour une page rechargée, les lignes de préférences que Grist gardait.
const persistSpec = (email, rows) => ({ tables: SPEC.tables, models: { count: 2, paragraphs: 2, table: 'PbClients', columns: ['Nom'] }, userEmail: email, internal: rows ? [{ table: PREFS, columns: PREF_COLUMNS, rows }] : [] });
const choicesOf = async page => [await typeValue(page), await qualityValue(page), await linesValue(page)].join('|');
// Les lignes de la table des préférences telles que Grist les a : une par personne et par modèle.
const prefRows = page => page.evaluate(table => {
  const t = window.__gristStub.state.rows[table];
  return t ? t.id.map((id, i) => Object.fromEntries(Object.keys(t).filter(k => k !== 'id').map(k => [k, t[k][i]]))) : [];
}, PREFS);
// Les écritures faites dans cette table depuis le dernier oubli du journal du faux Grist (forgetLog).
const prefWrites = page => page.evaluate(({ table, writes }) => window.__gristStub.getActionLog().filter(a => a[1] === table && writes.includes(a[0])).map(a => a[0]), { table: PREFS, writes: PREF_WRITES });
const forgetLog = page => page.evaluate(() => { window.__gristStub.clearActionLog(); window.__gristStub.state.deniedWrites = []; });
const rowOf = (rows, model) => rows.find(r => r.ModeleId === model);

// Ce que les deux menus montrent du modèle ouvert : `want` = [type, qualité, lignes]. Chaque menu est survolé sur une AUTRE ligne que la ligne choisie, qui se mesure ainsi au repos.
async function menusShow(page, tag, want) {
  const [type, quality, lines] = want;
  const got = await choicesOf(page);
  check(`${tag} : les listes cachées disent ${want.join(' | ')}`, got === want.join('|'), got);
  check(`${tag} : le bouton du type est ${type === 'pdf' ? 'éteint' : 'allumé'}`, (await typeButtonLit(page)) === (type !== 'pdf'), { lit: await typeButtonLit(page) });
  await hoverRow(page, TYPE_MENU, FAMILY_ROW(type === 'pdf' ? 'docx' : 'pdf'));
  const typeRows = await stateOf(page, [TYPE_ROW('pdf'), TYPE_ROW('docx'), TYPE_ROW('xlsx'), TYPE_ROW('md')]);
  check(`${tag} : dans le menu du type, seule la ligne « ${type} » est active ; les quatre sont entières et lisibles`,
    typeRows.filter(r => r.active).map(r => r.sel).join() === TYPE_ROW(type) && typeRows.every(r => r.shown && r.inside && r.contrast >= 4.5), typeRows);
  if (type === 'pdf') {
    const qualities = await stateOf(page, ['native', 'browser-print', 'light'].map(QUALITY_ROW));
    check(`${tag} : la qualité « ${quality} » est la ligne active ; les trois sont entières et lisibles`,
      qualities.filter(r => r.active).map(r => r.sel).join() === QUALITY_ROW(quality) && qualities.every(r => r.shown && r.inside && r.contrast >= 4.5), qualities);
  }
  await hoverRow(page, EXPORT_MENU, LINES_ROW(lines === 'one' ? 'zip' : 'one'));
  const ticked = (await stateOf(page, [LINES_ROW(lines)]))[0];
  check(`${tag} : dans le menu « Exporter », seule l'option « ${lines} » est cochée, sa coche devant, entière et lisible`,
    (await tickedLines(page)) === lines && ticked.shown && ticked.inside && !!ticked.tick && ticked.tick.visible && ticked.tick.inFront && ticked.contrast >= 4.5, ticked);
  await parkMouse(page);
}

async function persistence() {
  const errors = [];
  console.log('\n[gardé par personne et par modèle] Marie choisit, modèle par modèle, à la vraie souris');
  w = await open({ spec: persistSpec(MARIE), port: PORT, settleMs: 1500, theme: 'light', lang: 'fr' });
  let page = w.page;
  const first = await pickTemplate(page, 'Modèle 0001');
  await forgetLog(page);
  await menusShow(page, 'Modèle 0001, première ouverture', ['pdf', 'native', 'one']);
  check('regarder les deux menus n\'écrit rien dans le document', (await prefWrites(page)).length === 0, await prefWrites(page));
  await clickHoverRow(page, TYPE_MENU, QUALITY_ROW('light'));
  await sleep(500);
  await parkMouse(page);
  let rows = await prefRows(page);
  check('« Léger » choisi : une ligne pour Marie et ce modèle, la qualité seule est écrite', rows.length === 1 && rows[0].Utilisateur === MARIE && rows[0].ModeleId === first && rows[0].QualitePdf === 'light' && !rows[0].TypeExport && !rows[0].LignesExport, rows);
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('docx'));
  await sleep(500);
  await parkMouse(page);
  await chooseExportLines(page, 'zip');
  await sleep(500);
  await parkMouse(page);
  rows = await prefRows(page);
  check('Word puis « Toutes les lignes de la vue (ZIP) » : toujours UNE ligne, mise à jour sur place (Word, léger, ZIP)', rows.length === 1 && rows[0].TypeExport === 'docx' && rows[0].QualitePdf === 'light' && rows[0].LignesExport === 'zip', rows);

  const second = await pickTemplate(page, 'Modèle 0002');
  await menusShow(page, 'Modèle 0002, première ouverture', ['pdf', 'native', 'one']);
  rows = await prefRows(page);
  check('« Modèle 0002 » s\'ouvre à l\'origine (les réglages du premier n\'ont pas suivi) et rien ne s\'écrit pour lui', rows.length === 1 && rows[0].ModeleId === first, rows);
  await clickHoverRow(page, TYPE_MENU, QUALITY_ROW('browser-print'));
  await sleep(500);
  await parkMouse(page);
  await chooseExportLines(page, 'merged');
  await sleep(500);
  await parkMouse(page);
  rows = await prefRows(page);
  const own = rowOf(rows, second);
  check('« Impression navigateur » et « un seul PDF » pour le second modèle : sa propre ligne, la première intacte',
    rows.length === 2 && !!own && own.Utilisateur === MARIE && own.QualitePdf === 'browser-print' && own.LignesExport === 'merged' && !own.TypeExport
      && rowOf(rows, first).TypeExport === 'docx' && rowOf(rows, first).QualitePdf === 'light' && rowOf(rows, first).LignesExport === 'zip', rows);
  await pickTemplate(page, 'Modèle 0001');
  await menusShow(page, 'retour au Modèle 0001 (même page)', ['docx', 'light', 'zip']);
  const writes = await prefWrites(page);
  check('les écritures sont celles des choix : deux lignes créées (une par modèle), les autres choix mis à jour sur place, aucune colonne ajoutée',
    writes.filter(x => x === 'AddRecord').length === 2 && writes.filter(x => x === 'UpdateRecord').length === 3 && writes.length === 5, writes);
  const kept = await prefRows(page);
  errors.push(...realErrors(w));
  await w.close();

  console.log('\n[gardé par personne et par modèle] La page est rechargée (anglais, sombre) : Marie retrouve ses menus');
  w = await open({ spec: persistSpec(MARIE, kept), port: PORT, settleMs: 1500, theme: 'dark', lang: 'en' });
  page = w.page;
  await forgetLog(page);
  await pickTemplate(page, 'Modèle 0001');
  await menusShow(page, 'rechargé, Modèle 0001', ['docx', 'light', 'zip']);
  await pickTemplate(page, 'Modèle 0002');
  await menusShow(page, 'rechargé, Modèle 0002', ['pdf', 'browser-print', 'merged']);
  check('rechargé : relire ses choix n\'écrit rien dans le document', (await prefWrites(page)).length === 0, await prefWrites(page));
  await pickTemplate(page, 'Modèle 0001');
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('pdf'));
  await sleep(500);
  await parkMouse(page);
  await menusShow(page, 'rechargé, Modèle 0001 repassé au PDF (la qualité gardée revient)', ['pdf', 'light', 'zip']);
  rows = await prefRows(page);
  const back = rowOf(rows, first);
  check('repasser au PDF réécrit la même ligne : le type d\'origine est vide, la qualité et les lignes sont gardées', rows.length === 2 && !!back && back.TypeExport === '' && back.QualitePdf === 'light' && back.LignesExport === 'zip', rows);
  errors.push(...realErrors(w));
  await w.close();

  console.log('\n[gardé par personne et par modèle] Une autre personne repart de l\'origine ; un compte Lecteur choisit sans rien écrire');
  w = await open({ spec: persistSpec(PAUL, kept), port: PORT, settleMs: 1500, theme: 'light', lang: 'fr' });
  page = w.page;
  await forgetLog(page);
  await pickTemplate(page, 'Modèle 0001');
  await menusShow(page, 'autre personne, Modèle 0001', ['pdf', 'native', 'one']);
  await pickTemplate(page, 'Modèle 0002');
  await menusShow(page, 'autre personne, Modèle 0002', ['pdf', 'native', 'one']);
  await page.evaluate(async () => { window.__gristStub.setViewer(true); await AccessRights.refresh(); });
  await sleep(500);
  check('le compte devient Lecteur (lecture seule)', await page.evaluate(() => AccessRights.get().readOnly), await page.evaluate(() => AccessRights.get()));
  await forgetLog(page);
  await pickTemplate(page, 'Modèle 0001');
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('docx'));
  await sleep(500);
  await parkMouse(page);
  await chooseExportLines(page, 'zip');
  await sleep(500);
  await parkMouse(page);
  await menusShow(page, 'Lecteur, Modèle 0001', ['docx', 'native', 'zip']);
  await pickTemplate(page, 'Modèle 0002');
  await menusShow(page, 'Lecteur, Modèle 0002 (le choix du premier n\'a pas suivi)', ['pdf', 'native', 'one']);
  await pickTemplate(page, 'Modèle 0001');
  await menusShow(page, 'Lecteur, retour au Modèle 0001 (gardé pour la session)', ['docx', 'native', 'zip']);
  const viewerWrites = await prefWrites(page);
  const denied = await page.evaluate(() => window.__gristStub.state.deniedWrites.length);
  check('Lecteur : aucune écriture dans la table des préférences et aucune écriture refusée par Grist', viewerWrites.length === 0 && denied === 0, { viewerWrites, denied });
  check('Lecteur : les lignes de Marie sont intactes', JSON.stringify(await prefRows(page)) === JSON.stringify(kept), await prefRows(page));
  errors.push(...realErrors(w));
  await w.close();
  w = null;
  check('aucune erreur de page (choix gardés)', errors.length === 0, errors);
}

try {
  // ---- Passe 1 : français, thème clair, avec les vrais exports ----
  w = await open({ spec: SPEC, port: PORT, settleMs: 1500, theme: 'light', lang: 'fr' });
  let { page } = w;
  const accessible = await page.evaluate(() => ({ type: document.getElementById('v2-btn-quality').getAttribute('aria-label'), exportButton: document.getElementById('btn-export-pdf').getAttribute('aria-label') }));
  check('les deux boutons se nomment « Type d’export » et « Exporter »', accessible.type === 'Type d’export' && accessible.exportButton === 'Exporter', accessible);

  await menus(page, 'fr', 'français, clair');

  console.log('\nLes exports de la grille (type Excel)');
  await fire(page, 'PbClients', 1);
  const gridFile = await download(page, () => click(page, EXPORT_MENU));
  check('le bouton Exporter, type Excel, « une seule ligne » : le classeur .xlsx de la ligne courante est téléchargé', /\.xlsx$/i.test(nameOf(gridFile) || ''), nameOf(gridFile));
  await sleep(500);
  await parkMouse(page);
  await chooseExportLines(page, 'workbook');
  await parkMouse(page);
  const singleDownload = await download(page, async () => {
    await click(page, EXPORT_MENU);
    await sleep(700);
  }, 2500);
  const asked = await dialogState(page);
  check('« …dans un seul classeur » cochée, le bouton Exporter demande d\'abord sa confirmation, dans le panneau, sans rien télécharger', !!asked && asked.inside && /seul classeur Excel/.test(asked.message) && singleDownload === null, { asked, file: nameOf(singleDownload) });
  if (asked) await cancelDialog(page);
  const afterCancel = await download(page, async () => { await sleep(1500); }, 1500);
  check('« Annuler » ferme la fenêtre et n\'exporte rien', !(await dialogState(page)) && afterCancel === null, { file: nameOf(afterCancel) });
  await parkMouse(page);
  await chooseExportLines(page, 'zip');
  await parkMouse(page);
  const zipDownload = await download(page, async () => {
    await click(page, EXPORT_MENU);
    await page.waitForSelector('#pp-dialog-modal .var-modal-primary', { state: 'visible', timeout: 30000 });
    await sleep(250);
    await click(page, '#pp-dialog-modal .var-modal-primary');
  }, 120000);
  check('« Toutes les valeurs de la vue (ZIP) » cochée, le bouton Exporter demande sa confirmation, « Générer » rend l\'archive des classeurs (-export-xlsx.zip)', /-export-xlsx\.zip$/i.test(nameOf(zipDownload) || ''), nameOf(zipDownload));
  await sleep(600);
  await parkMouse(page);
  await chooseExportLines(page, 'one');
  await parkMouse(page);

  console.log('\nLes exports de la grille (type OpenDocument : un .ods)');
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('odf'));
  await sleep(300);
  await parkMouse(page);
  check('un vrai clic sur OpenDocument, dans une grille, le choisit : le type vaut « odf » et le bouton du type est allumé', (await typeValue(page)) === 'odf' && (await typeButtonLit(page)), { type: await typeValue(page), lit: await typeButtonLit(page) });
  const odsFile = await download(page, () => click(page, EXPORT_MENU));
  const odsBytes = odsFile ? await readFile(await odsFile.path()) : Buffer.alloc(0);
  check('le bouton Exporter, type OpenDocument, « une seule ligne » : un fichier .ods (tableur) est téléchargé, un paquet dont « mimetype » ouvre l\'archive',
    /\.ods$/i.test(nameOf(odsFile) || '') && odsBytes.subarray(0, 2).toString('latin1') === 'PK' && odsBytes.toString('latin1', 30, 84) === 'mimetypeapplication/vnd.oasis.opendocument.spreadsheet', { name: nameOf(odsFile), head: odsBytes.toString('latin1', 30, 84) });
  check('l\'état dit « OpenDocument généré. »', (await status(page)) === 'OpenDocument généré.', await status(page));
  await sleep(600);
  await parkMouse(page);
  await chooseExportLines(page, 'zip');
  await parkMouse(page);
  const odsZip = await download(page, async () => {
    await click(page, EXPORT_MENU);
    await page.waitForSelector('#pp-dialog-modal .var-modal-primary', { state: 'visible', timeout: 30000 });
    await sleep(250);
    await click(page, '#pp-dialog-modal .var-modal-primary');
  }, 120000);
  check('« Toutes les valeurs de la vue (ZIP) » cochée, type OpenDocument : le bouton Exporter demande sa confirmation, « Générer » rend l\'archive des tableurs (-export-ods.zip)', /-export-ods\.zip$/i.test(nameOf(odsZip) || ''), nameOf(odsZip));
  await sleep(600);
  await parkMouse(page);
  await chooseExportLines(page, 'one');
  await parkMouse(page);
  // De retour à Excel, pour le passage dans un document qui suit : Excel ne s'y fait pas, OpenDocument si.
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('xlsx'));
  await sleep(300);
  await parkMouse(page);

  console.log('\nRetour dans un document : le type revient au PDF');
  await newModel(page, 'document');
  check('Excel ne se fait pas dans un document : le type est revenu au PDF, le bouton du type n\'est plus allumé', (await typeValue(page)) === 'pdf' && !(await typeButtonLit(page)), { type: await typeValue(page), lit: await typeButtonLit(page) });
  await hoverRow(page, EXPORT_MENU, LINES_ROW('one'));
  const backRows = await stateOf(page, PDF_LINES);
  check('le menu « Exporter » est de nouveau celui du PDF (quatre options, les mots du document, « une seule ligne » cochée)', backRows.every(r => r.shown && r.inside) && backRows.map(r => r.text).join('|') === WORDS.fr.pdf.join('|') && backRows[0].ticked, backRows.map(r => r.text));
  await parkMouse(page);

  console.log('\nLes exports d\'un document (Word, puis PDF)');
  await page.evaluate(hf => { Editor.setHTML('<p>Bonjour, voici votre courrier.</p>'); Editor.setHeaderFooterData(hf); }, NO_HF);
  await fire(page, 'PbClients', 1);
  await clickHoverRow(page, TYPE_MENU, QUALITY_ROW('light'));
  await sleep(200);
  check('la qualité « Léger » est choisie avant de passer à Word', (await qualityValue(page)) === 'light');
  await parkMouse(page);
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('docx'));
  await sleep(300);
  await parkMouse(page);
  const wordFile = await download(page, () => click(page, EXPORT_MENU));
  check('le bouton Exporter, type Word, « une seule ligne » : un fichier .docx est téléchargé', /\.docx$/i.test(nameOf(wordFile) || ''), nameOf(wordFile));
  await sleep(600);
  await parkMouse(page);
  await page.evaluate(() => { const editor = document.querySelector('.tiptap'); editor.focus(); });
  await click(page, '.tiptap p');
  await sleep(200);
  const shortcutFile = await download(page, () => page.keyboard.press('Alt+p'));
  check('le raccourci Alt+P exporte dans le type choisi (ici un .docx)', /\.docx$/i.test(nameOf(shortcutFile) || ''), nameOf(shortcutFile));
  await sleep(600);
  await parkMouse(page);
  await chooseExportLines(page, 'zip');
  await parkMouse(page);
  await click(page, '.tiptap p');
  await sleep(200);
  const shortcutZip = await download(page, async () => {
    await page.keyboard.press('Alt+p');
    await sleep(700);
  }, 2500);
  const wordAsked = await dialogState(page);
  check('« Toutes les lignes de la vue (ZIP) » cochée, Alt+P pose la confirmation du ZIP de Word, dans le panneau, sans rien télécharger', !!wordAsked && wordAsked.inside && /DOCX/.test(wordAsked.message) && shortcutZip === null, { wordAsked, file: nameOf(shortcutZip) });
  if (wordAsked) await cancelDialog(page);
  await parkMouse(page);
  await chooseExportLines(page, 'one');
  await parkMouse(page);
  // OpenDocument (js/odt-export.js) : le même geste que Word, un .odt dont le premier fichier de l'archive est « mimetype » (stocké, lisible sans l'ouvrir : c'est ainsi qu'on reconnaît un OpenDocument).
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('odf'));
  await sleep(300);
  await parkMouse(page);
  check('après un clic sur OpenDocument : le type vaut « odf » et le bouton du type est allumé', (await typeValue(page)) === 'odf' && (await typeButtonLit(page)), { type: await typeValue(page), lit: await typeButtonLit(page) });
  const odfFile = await download(page, () => click(page, EXPORT_MENU));
  const odfBytes = odfFile ? await readFile(await odfFile.path()) : Buffer.alloc(0);
  check('le bouton Exporter, type OpenDocument, « une seule ligne » : un fichier .odt est téléchargé, un paquet dont « mimetype » ouvre l\'archive',
    /\.odt$/i.test(nameOf(odfFile) || '') && odfBytes.subarray(0, 2).toString('latin1') === 'PK' && odfBytes.toString('latin1', 30, 77) === 'mimetypeapplication/vnd.oasis.opendocument.text', { name: nameOf(odfFile), head: odfBytes.toString('latin1', 30, 77) });
  check('l\'état dit « OpenDocument généré. » (rien n\'est resté de côté dans ce document)', (await status(page)) === 'OpenDocument généré.', await status(page));
  await sleep(600);
  await parkMouse(page);
  // Ce que le fichier ne reprend pas est dit dans le coin d'état : une image illisible, ici.
  await page.evaluate(() => Editor.setHTML('<p>Bonjour, voici votre courrier.</p><p><img class="editor-image" src="data:image/png;base64,iVBORw0KGgo=" alt="x"></p>'));
  await sleep(300);
  const odfNotCarried = await download(page, () => click(page, EXPORT_MENU));
  check('une image illisible dans le document : le fichier .odt part quand même, et l\'état dit ce qui n\'est pas repris', /\.odt$/i.test(nameOf(odfNotCarried) || '') && (await status(page)) === 'OpenDocument généré. Non repris : 1 image.', { name: nameOf(odfNotCarried), status: await status(page) });
  await page.evaluate(() => Editor.setHTML('<p>Bonjour, voici votre courrier.</p>'));
  await sleep(300);
  await sleep(600);
  await parkMouse(page);
  await chooseExportLines(page, 'zip');
  await parkMouse(page);
  await click(page, '.tiptap p');
  await sleep(200);
  const odfZip = await download(page, async () => {
    await page.keyboard.press('Alt+p');
    await sleep(700);
  }, 2500);
  const odfAsked = await dialogState(page);
  check('« Toutes les lignes de la vue (ZIP) » cochée, Alt+P pose la confirmation du ZIP d\'OpenDocument, dans le panneau, sans rien télécharger', !!odfAsked && odfAsked.inside && /OpenDocument/.test(odfAsked.message) && odfZip === null, { odfAsked, file: nameOf(odfZip) });
  if (odfAsked) await cancelDialog(page);
  await parkMouse(page);
  await chooseExportLines(page, 'one');
  await parkMouse(page);
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('md'));
  await sleep(300);
  await parkMouse(page);
  const markdownFile = await download(page, () => click(page, EXPORT_MENU));
  const markdownText = markdownFile ? await readFile(await markdownFile.path(), 'utf8') : '';
  check('le bouton Exporter, type Markdown, « une seule ligne » : un fichier .md est téléchargé, avec le texte du document', /\.md$/i.test(nameOf(markdownFile) || '') && markdownText === 'Bonjour, voici votre courrier.\n', { name: nameOf(markdownFile), text: markdownText });
  check('l\'état dit « Markdown généré. » (sans image illisible)', (await status(page)) === 'Markdown généré.', await status(page));
  await sleep(600);
  await parkMouse(page);
  await chooseExportLines(page, 'zip');
  await parkMouse(page);
  await click(page, '.tiptap p');
  await sleep(200);
  const markdownZip = await download(page, async () => {
    await page.keyboard.press('Alt+p');
    await sleep(700);
  }, 2500);
  const markdownAsked = await dialogState(page);
  check('« Toutes les lignes de la vue (ZIP) » cochée, Alt+P pose la confirmation du ZIP de Markdown, dans le panneau, sans rien télécharger', !!markdownAsked && markdownAsked.inside && /Markdown/.test(markdownAsked.message) && markdownZip === null, { markdownAsked, file: nameOf(markdownZip) });
  if (markdownAsked) await cancelDialog(page);
  await parkMouse(page);
  // Markdown (modèle) alors que « toutes les lignes de la vue (ZIP) » est cochée pour Markdown : le modèle n'a pas de lot, il part seul, sans confirmation, avec ses variables écrites {{Table.Colonne}}.
  await page.evaluate(html => Editor.setHTML(html), '<p>Bonjour <span class="var-badge" contenteditable="false" data-table="PbClients" data-column="Nom" data-key="PbClients.Nom">#PbClients.Nom</span>, voici votre courrier.</p>');
  await sleep(250);
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('mdTemplate'));
  await sleep(300);
  await parkMouse(page);
  const modelFile = await download(page, () => click(page, EXPORT_MENU), 30000);
  const modelText = modelFile ? await readFile(await modelFile.path(), 'utf8') : '';
  check('le bouton Exporter, type Markdown (modèle), « toutes les lignes de la vue (ZIP) » restant cochée pour Markdown : un seul .md, sans confirmation, avec la bulle écrite {{PbClients.Nom}} (pas la valeur de la ligne)',
    nameOf(modelFile) === 'publipostage.md' && modelText === 'Bonjour {{PbClients.Nom}}, voici votre courrier.\n' && !(await dialogState(page)), { name: nameOf(modelFile), text: modelText, dialog: await dialogState(page) });
  check('l\'état dit « Modèle exporté en Markdown, variables comprises. »', (await status(page)) === WORDS.fr.templateExported, await status(page));
  await sleep(600);
  await parkMouse(page);
  await page.evaluate(html => Editor.setHTML(html), '<p>Bonjour, voici votre courrier.</p>');
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('md'));
  await sleep(300);
  await parkMouse(page);
  check('retour à Markdown : « toutes les lignes de la vue (ZIP) » est toujours cochée (le choix gardé n\'a pas bougé)', (await linesValue(page)) === 'zip' && (await tickedLines(page)) === 'zip', { lines: await linesValue(page), ticked: await tickedLines(page) });
  await chooseExportLines(page, 'one');
  await parkMouse(page);
  // HTML : « une seule ligne » rend la page complète à déposer sur un site (.html) ou le seul contenu à coller dans une page (-fragment.html) ; « toutes les lignes de la vue (ZIP) » pose la confirmation, comme Word et Markdown.
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('html'));
  await sleep(300);
  await parkMouse(page);
  const htmlFile = await download(page, () => click(page, EXPORT_MENU));
  const htmlText = htmlFile ? await readFile(await htmlFile.path(), 'utf8') : '';
  check('le bouton Exporter, type HTML (fichier à déposer), « une seule ligne » : un fichier .html est téléchargé, une page complète avec le texte du document, sans script',
    /\.html$/i.test(nameOf(htmlFile) || '') && !/-fragment\.html$/i.test(nameOf(htmlFile) || '') && /^<!doctype html>/i.test(htmlText) && /<body>/.test(htmlText) && htmlText.includes('<p>Bonjour, voici votre courrier.</p>') && !/<script/i.test(htmlText),
    { name: nameOf(htmlFile), start: htmlText.slice(0, 60) });
  check('l\'état dit « HTML généré. »', (await status(page)) === WORDS.fr.htmlGenerated, await status(page));
  await sleep(600);
  await parkMouse(page);
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('htmlFragment'));
  await sleep(300);
  await parkMouse(page);
  const fragmentFile = await download(page, () => click(page, EXPORT_MENU));
  const fragmentText = fragmentFile ? await readFile(await fragmentFile.path(), 'utf8') : '';
  check('le bouton Exporter, type HTML (contenu à coller), « une seule ligne » : un fichier -fragment.html est téléchargé, le contenu seul (ni <html> ni <body>) dans un bloc .pp-doc, sans script',
    /-fragment\.html$/i.test(nameOf(fragmentFile) || '') && !/<!doctype|<html|<body|<head/i.test(fragmentText) && /<div class="pp-doc">/.test(fragmentText) && fragmentText.includes('<p>Bonjour, voici votre courrier.</p>') && !/<script/i.test(fragmentText),
    { name: nameOf(fragmentFile), start: fragmentText.slice(0, 60) });
  await sleep(600);
  await parkMouse(page);
  await chooseExportLines(page, 'zip');
  await parkMouse(page);
  const htmlZipAsked = [];
  for (const type of ['htmlFragment', 'html']) {
    if (type === 'html') { await clickHoverRow(page, TYPE_MENU, TYPE_ROW('html')); await sleep(300); await parkMouse(page); }
    await click(page, '.tiptap p');
    await sleep(200);
    const zip = await download(page, async () => {
      await page.keyboard.press('Alt+p');
      await sleep(700);
    }, 2500);
    const asked = await dialogState(page);
    htmlZipAsked.push({ type, asked, file: nameOf(zip) });
    if (asked) await cancelDialog(page);
    await parkMouse(page);
  }
  check('« Toutes les lignes de la vue (ZIP) » cochée, Alt+P pose la confirmation du ZIP de chacun des deux types HTML, dans le panneau, sans rien télécharger',
    htmlZipAsked.every(a => !!a.asked && a.asked.inside && /HTML/.test(a.asked.message) && a.file === null), htmlZipAsked);
  // HTML (modèle) alors que « toutes les lignes de la vue (ZIP) » est cochée pour HTML : le modèle n'a pas de lot, il part seul, sans confirmation, sa bulle écrite avec ses réglages (pas la valeur de la ligne).
  await page.evaluate(html => Editor.setHTML(html), '<p>Bonjour <span class="var-badge" contenteditable="false" data-table="PbClients" data-column="Nom" data-key="PbClients.Nom">#PbClients.Nom</span>, voici votre courrier.</p>');
  await sleep(250);
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('htmlTemplate'));
  await sleep(300);
  await parkMouse(page);
  const htmlModelFile = await download(page, () => click(page, EXPORT_MENU), 30000);
  const htmlModelText = htmlModelFile ? await readFile(await htmlModelFile.path(), 'utf8') : '';
  check('le bouton Exporter, type HTML (modèle), « toutes les lignes de la vue (ZIP) » restant cochée pour HTML : un seul .html, sans confirmation, une page complète marquée modèle avec la bulle (data-key PbClients.Nom) et non la valeur de la ligne',
    nameOf(htmlModelFile) === 'publipostage.html' && /^<!doctype html>/i.test(htmlModelText) && /<div class="pp-doc" data-pp-template="1">/.test(htmlModelText) && /<span class="var-badge" data-table="PbClients" data-column="Nom" data-key="PbClients\.Nom">#PbClients\.Nom<\/span>/.test(htmlModelText) && !/<script/i.test(htmlModelText) && !(await dialogState(page)),
    { name: nameOf(htmlModelFile), dialog: await dialogState(page), body: htmlModelText.slice(htmlModelText.indexOf('<body>'), htmlModelText.indexOf('<body>') + 300) });
  check('l\'état dit « Modèle exporté en HTML, éléments de fusion compris. »', (await status(page)) === WORDS.fr.htmlTemplateExported, await status(page));
  await sleep(600);
  await parkMouse(page);
  await page.evaluate(html => Editor.setHTML(html), '<p>Bonjour, voici votre courrier.</p>');
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('html'));
  await sleep(300);
  await parkMouse(page);
  check('retour à HTML : « toutes les lignes de la vue (ZIP) » est toujours cochée (le choix gardé n\'a pas bougé)', (await linesValue(page)) === 'zip' && (await tickedLines(page)) === 'zip', { lines: await linesValue(page), ticked: await tickedLines(page) });
  await chooseExportLines(page, 'one');
  await parkMouse(page);
  await clickHoverRow(page, TYPE_MENU, TYPE_ROW('pdf'));
  await sleep(300);
  await parkMouse(page);
  const pdfFile = await download(page, () => click(page, EXPORT_MENU));
  check('le bouton Exporter, type PDF, « une seule ligne » : un fichier .pdf est téléchargé', /\.pdf$/i.test(nameOf(pdfFile) || ''), nameOf(pdfFile));
  await sleep(600);
  await parkMouse(page);
  await chooseExportLines(page, 'merged');
  await parkMouse(page);
  const mergedDownload = await download(page, async () => {
    await click(page, EXPORT_MENU);
    await sleep(700);
  }, 2500);
  const pdfAsked = await dialogState(page);
  check('« Toutes les lignes de la vue en un seul PDF » cochée, le bouton Exporter pose la confirmation du PDF unique, dans le panneau, sans rien télécharger', !!pdfAsked && pdfAsked.inside && /seul fichier PDF/.test(pdfAsked.message) && mergedDownload === null, { pdfAsked, file: nameOf(mergedDownload) });
  if (pdfAsked) await cancelDialog(page);
  await parkMouse(page);
  check('aucune erreur de page (passe française)', realErrors(w).length === 0, realErrors(w));
  await w.close();
  w = null;

  // ---- Passe 2 : anglais, thème sombre, les menus seulement ----
  w = await open({ spec: SPEC, port: PORT, settleMs: 1500, theme: 'dark', lang: 'en' });
  ({ page } = w);
  const accessibleEn = await page.evaluate(() => ({ type: document.getElementById('v2-btn-quality').getAttribute('aria-label'), exportButton: document.getElementById('btn-export-pdf').getAttribute('aria-label') }));
  check('(anglais) les deux boutons se nomment « Export type » et « Export »', accessibleEn.type === 'Export type' && accessibleEn.exportButton === 'Export', accessibleEn);
  await menus(page, 'en', 'anglais, sombre');
  check('aucune erreur de page (passe anglaise)', realErrors(w).length === 0, realErrors(w));
  await w.close();
  w = null;

  // ---- Passe 3 : les choix d'export gardés par personne et par modèle, puis relus dans une page rechargée ----
  await persistence();
} catch (e) {
  check('le script va jusqu\'au bout', false, String(e && e.stack || e).split('\n').slice(0, 4).join(' | '));
} finally {
  if (w) await w.close();
  await stopServer();
}
console.log('\n' + (total - failures) + '/' + total + ' passés');
process.exit(failures ? 1 : 0);
