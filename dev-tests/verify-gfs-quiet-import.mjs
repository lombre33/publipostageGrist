#!/usr/bin/env node
// « Importer » en coulisse (consigne GFS 111 : un fichier déposé dans l'explorateur de GFS devient un modèle enregistré, sans que rien s'ouvre ; `raison: 'importer-en-coulisse'`, js/gfs-link.js `normalizeOpening`,
// js/gfs-open.js `quietFrom`, js/main-import.js `importQuietly`, js/templates.js `createInBackground`, js/comments.js `writeForNewTemplate`, js/main.js), 700x400, GFS simulé (dev-tests/gfs-stub.js, adresse `?gfs=0`).
// GFS démarre l'app DERRIÈRE l'explorateur (son cadre reste caché), lui envoie le fichier par l'appel `ouvrir` et attend sa réponse : `{ ouvert: true }` quand le modèle est enregistré - GFS reconnaît le PREMIER
// ajout à la table des documents -, `{ ouvert: false }` quand le fichier est refusé. Le contrat : l'app ne montre RIEN (ni fenêtre, ni phrase du coin d'état, ni focus pris, ni bouton changé), ne touche PAS au modèle
// qu'elle a ouvert (même modifié : aucune question « Enregistrer / Abandonner / Annuler »), n'écrit aucune autre ligne avant celle du modèle, et n'enregistre RIEN d'un fichier refusé.
//  1. l'app ouverte sur un modèle MODIFIÉ (essai : l'auto-enregistrement éteint, du texte tapé au clavier), un Markdown glissé en coulisse : `{ ouvert: true }` ; UNE seule écriture, la ligne du modèle, sous le nom du
//     fichier sans sa terminaison, du type « document », avec le texte du fichier ; la réponse part APRÈS cette ligne ; aucune fenêtre, aucun nœud ajouté à la page, le coin d'état, le texte tapé, le modèle ouvert, le focus
//     et les boutons comme avant ; aucune écriture du modèle ouvert ; la liste des modèles de l'app le montre (sans changer son choix) ; le même nom pris reçoit « (2) » ;
//  2. chaque format : Excel (une grille ; plusieurs feuilles = toutes, en onglets), Word (le texte, la page), HTML, OpenDocument texte, tableur OpenDocument (la première feuille qui a de quoi s'importer), PowerPoint (une
//     présentation, SEULEMENT quand l'extension « diapositives » est active) ;
//  3. un fichier REFUSÉ (vide, qui n'est pas ce qu'il dit, un classeur sans rien, une valeur inconnue, pas d'importation, un fichier qui n'en est pas un, PowerPoint sans l'extension) : `{ ouvert: false }`, AUCUNE écriture,
//     rien de montré, rien demandé à GFS (pas d'installation d'extension), jamais un modèle vierge à la place ;
//  4. le dossier de GFS : rangé APRÈS la ligne du modèle, jamais un chemin d'espace, jamais celui d'un « Nouveau » en attente (qui reste à lui) ;
//  5. les fils d'un Word (après la ligne du modèle) et la colonne `Proposals` (consigne 113) ;
//  6. le même résultat qu'un « Importer » normal : le modèle rouvert depuis la liste montre le même texte, la même page ;
//  7. un document en lecture seule : `{ ouvert: false }` tout de suite, rien d'écrit, rien de montré ; un document sans les tables du widget (l'app y pose, d'elle-même, la question de leur création au démarrage : personne ne la verrait derrière
//     l'explorateur) : l'import en coulisse la retire, GFS pose sa propre fenêtre (une par fichier, `state.hostTables` du faux Grist) - accord : le modèle s'écrit, refus (`GFS_ANNULE`) : `{ ouvert: false }`, rien d'écrit, rien gardé côté app ;
//     les tables des fils d'un Word et du rangement sont créées AVANT la ligne du modèle (un refus ne laisse jamais un modèle écrit) ;
//  8. au démarrage (`ouverture` du contexte) : le modèle habituel s'ouvre, « Widget prêt. », puis le modèle est enregistré en silence ; refusé : rien ; seule (sans `gfs=`) : rien ;
//  9. « Nouveau > Importer » (raison `importer`) n'a pas changé.
// 10. la table des modèles n'est PAS relue en entier par un import en coulisse (consigne GFS 132 : un seul Word la relisait trois fois, 17 à 19 Mo chaque fois) : à chaud (la page est ouverte) aucune lecture entière, à froid (l'import est
//     l'ouverture du démarrage) pas une de plus que le démarrage sans import ; la date de la ligne neuve est celle envoyée (ISO), la liste de l'app et son cache montrent le modèle sans relecture, un enregistrement ordinaire de ce modèle ne
//     fait aucun faux conflit, et la relecture suivante de la table rend la même ligne.
// Lancé par run-headless.mjs (groupe Node "gfsQuiet", cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-gfs-quiet-import.mjs
import { start, seedModels } from './gfs-page.mjs';

const t = await start({ name: 'verify-gfs-quiet-import', port: Number(process.env.GFS_QUIET_PORT || 8971) });
const { check } = t;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const MIME = {
  markdown: 'text/markdown',
  html: 'text/html',
  zip: 'application/zip',
  excel: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  powerpoint: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  word: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  opendocument: 'application/vnd.oasis.opendocument.text',
  spreadsheet: 'application/vnd.oasis.opendocument.spreadsheet',
};
// Le type que GFS annonce pour chaque format (le « type » de l'ouverture : une indication, jamais ce qui décide).
const TYPE_OF = { excel: 'grille', markdown: 'document', html: 'document', powerpoint: 'presentation', word: 'document', opendocument: 'document' };
const MARKDOWN = { name: 'note.md', mime: MIME.markdown, text: '# Titre importé\n\nTexte du fichier de GFS.' };
const EMPTY_MARKDOWN = { name: 'vide.md', mime: MIME.markdown, text: '' };
const NOT_A_BOOK = { name: 'faux.xlsx', mime: MIME.excel, text: 'ceci n’est pas un classeur' };
const NOT_A_DECK = { name: 'faux.pptx', mime: MIME.powerpoint, text: 'ceci n’est pas une présentation' };
const NOT_A_DOC = { name: 'faux.docx', mime: MIME.word, text: 'ceci n’est pas un document Word' };
const NOT_AN_ODT = { name: 'faux.odt', mime: MIME.opendocument, text: 'ceci n’est pas un document OpenDocument' };
const HTML_PAGE = { name: 'page.html', mime: MIME.html, text: '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Page de GFS</title></head><body><h1>Page HTML de GFS</h1><p>Texte du fichier HTML de GFS.</p></body></html>' };
const EMPTY_HTML = { name: 'vide.html', mime: MIME.html, text: '<!doctype html><html><head><title>Vide</title></head><body></body></html>' };
const NOT_A_ZIP = { name: 'faux.zip', mime: MIME.zip, base64: 'UEsDBAECAwQFBgcICQo=' };
const READY = 'Widget prêt.';

// Les aides de la page : la fabrication d'un `File` (il ne passe ni par `page.evaluate` ni par le JSON du stub), le compte des clics sur un champ de fichier (aucun), les modèles que l'app ouvre dans l'ordre
// (`Templates.setCurrentId` est le point de passage de toute ouverture), le dernier geste du démarrage, TOUT nœud posé sur <body> et toute fenêtre qui s'ouvre (`__seen`, vidé avant chaque appel), et - au moment où
// l'app répond à GFS - combien de lignes de modèle sont déjà écrites (`__answerAt` : la réponse doit venir APRÈS la ligne du modèle).
const HELPERS = `
  window.__started = false; window.__opened = []; window.__picker = 0; window.__seen = []; window.__answerAt = [];
  window.__makeFile = (src) => new File([src.base64 ? Uint8Array.from(atob(src.base64), c => c.charCodeAt(0)) : src.text], src.name, { type: src.mime });
  const nativeClick = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function (...args) { if (this.type === 'file') window.__picker += 1; return nativeClick.apply(this, args); };
  const post = window.postMessage;
  window.postMessage = function (message, ...rest) {
    if (message && message.gfs === 0 && message.type === 'reponse' && window.__gristStub) window.__answerAt.push({ id: message.id, models: window.__gristStub.countActions('AddRecord', 'Publipostage_Modeles'), writes: window.__gristStub.getActionLog().length });
    return post.apply(this, [message, ...rest]);
  };
  document.addEventListener('DOMContentLoaded', () => {
    const ready = FirstContact.ready.bind(FirstContact);
    FirstContact.ready = (...args) => { window.__started = true; return ready(...args); };
    const original = Templates.setCurrentId;
    Templates.setCurrentId = (id) => { window.__opened.push(String(id)); return original(id); };
    new MutationObserver(records => records.forEach(r => r.addedNodes.forEach(n => { if (n.nodeType === 1) window.__seen.push('+' + n.tagName + '#' + n.id + '.' + n.className); }))).observe(document.body, { childList: true });
    new MutationObserver(records => records.forEach(r => { const el = r.target; if (el.classList && el.classList.contains('pp-modal') && getComputedStyle(el).display !== 'none') window.__seen.push('fenêtre#' + el.id); }))
      .observe(document.body, { attributes: true, subtree: true, attributeFilter: ['style', 'class', 'hidden'] });
  });`;
// L'`ouverture` d'un démarrage (le contexte rend un `File` : le stub est en JSON, il se pose par un script de la page).
const quietInit = (valeur, src, patch = {}) => `window.__gfsStub.ouverture = Object.assign({ fichier: null, type: ${JSON.stringify(TYPE_OF[valeur])}, dossier: '', raison: 'importer-en-coulisse', importation: { valeur: ${JSON.stringify(valeur)}, fichier: window.__makeFile(${JSON.stringify(src)}) } }, ${JSON.stringify(patch)});`;
const started = page => page.waitForFunction(() => window.__started === true, null, { timeout: 90000 });

// Les fichiers de l'essai : un classeur (ExcelJS, que le widget charge lui-même), une présentation (les briques de dev-tests/scenarios-pptx-import.js), des documents Word (celles de dev-tests/scenarios-docx-import.js : un
// simple, un à modifications suivies, un à commentaires), un document et un tableur OpenDocument (écrits ici, comme dev-tests/scenarios-ods-import.js), une archive HTML. Fabriqués dans une page, rejoués dans les autres.
async function buildFixtures(page) {
  await page.addScriptTag({ url: '/dev-tests/scenarios-pptx-import.js' });
  await page.addScriptTag({ url: '/dev-tests/scenarios-docx-import.js' });
  return page.evaluate(async () => {
    const base64 = (buffer) => {
      const bytes = new Uint8Array(buffer);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      return btoa(binary);
    };
    await ExportEngines.ensure('xlsx');
    await XlsxExport.ensureExcelLibLoaded();
    const book = (sheets) => { const wb = new ExcelJS.Workbook(); sheets.forEach(([name, rows]) => { const s = wb.addWorksheet(name); rows.forEach(r => s.addRow(r)); }); return wb; };
    const sales = ['Ventes', [['Produit', 'Quantité'], ['Vis', 12], ['Clou', 7]]];
    const stock = ['Stock', [['Article', 'Reste'], ['Écrou', 40]]];
    const { pptx, textBox, para, run } = window.PptxFixtures;
    const slide = text => ({ shapes: textBox(60, 40, 840, 80, para(run(text, 'sz="4000"')), { id: 2 }) });
    const { docx, p, r, pStyle, esc } = window.DocxFixtures;
    const word = await docx({ body: p('Bilan Word GFS', pStyle('Title')) + p('Texte du fichier Word de GFS.') });
    // Deux modifications suivies (une insertion de Marie, une suppression de Paul) : deux propositions en attente.
    const ins = (id, author, date, inner) => `<w:ins w:id="${id}" w:author="${author}" w:date="${date}">${inner}</w:ins>`;
    const del = (id, author, date, text) => `<w:del w:id="${id}" w:author="${author}" w:date="${date}"><w:r><w:delText xml:space="preserve">${esc(text)}</w:delText></w:r></w:del>`;
    const trackedBody = p(r('Début ') + ins(1, 'Marie Dupont', '2026-11-05T09:30:00Z', r('ajout ')) + r('milieu ') + del(2, 'Paul Martin', '2026-11-06T14:00:00Z', 'supprimé') + r(' fin'));
    const tracked = await docx({ body: trackedBody });
    // Des commentaires : deux fils (le premier avec sa réponse), trois messages ; un quatrième sans passage de texte n'est pas repris.
    const CNS = 'xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml"';
    const comment = (id, author, date, paraId, paragraphs) => `<w:comment ${CNS} w:id="${id}" w:author="${author}" w:date="${date}" w:initials="X">${paragraphs.map((text, i) => `<w:p w14:paraId="${paraId}${i === paragraphs.length - 1 ? '' : '0'}"><w:r><w:t>${esc(text)}</w:t></w:r></w:p>`).join('')}</w:comment>`;
    const ref = id => `<w:r><w:commentReference w:id="${id}"/></w:r>`;
    const commentBody = p(r('Avant ') + '<w:commentRangeStart w:id="0"/><w:commentRangeStart w:id="1"/>' + r('passage commenté') + '<w:commentRangeEnd w:id="0"/>' + ref(0) + '<w:commentRangeEnd w:id="1"/>' + ref(1) + r(' puis ') + '<w:commentRangeStart w:id="2"/>' + r('début d\'un passage'))
      + p(r('suite du passage') + '<w:commentRangeEnd w:id="2"/>' + ref(2) + r(' et ') + '<w:commentRangeStart w:id="3"/><w:commentRangeEnd w:id="3"/>' + ref(3));
    const commented = await docx({
      body: commentBody + trackedBody,
      comments: [comment(0, 'Marie Dupont', '2026-11-05T09:30:00Z', '0000000A', ['Premier paragraphe', 'Second paragraphe']), comment(1, 'Paul Martin', '2026-11-05T10:00:00Z', '0000000C', ['Je réponds']),
        comment(2, 'Marie Dupont', '2026-11-05T11:00:00Z', '0000000D', ['À revoir']), comment(3, 'Marie Dupont', '2026-11-05T12:00:00Z', '0000000E', ['Sans passage'])].join(''),
      docRels: [{ id: 'rIdExt', type: 'commentsExtended', target: 'commentsExtended.xml' }],
      parts: { 'word/commentsExtended.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w15:commentsEx ${CNS}><w15:commentEx w15:paraId="0000000A" w15:done="0"/><w15:commentEx w15:paraId="0000000C" w15:paraIdParent="0000000A" w15:done="0"/><w15:commentEx w15:paraId="0000000D" w15:done="1"/><w15:commentEx w15:paraId="0000000E" w15:done="0"/></w15:commentsEx>` },
    });
    await ExportCommon.ensureJsZipLoaded();
    await ExportEngines.ensure('odtExport');
    const odt = await OdtExport.build('<h1>Bilan OpenDocument GFS</h1><p>Texte du fichier OpenDocument de GFS.</p>', {});
    // Un tableur OpenDocument : le paquet que LibreOffice écrit, en plus court.
    const URN = 'urn:oasis:names:tc:opendocument:xmlns:';
    const NS = `xmlns:office="${URN}office:1.0" xmlns:style="${URN}style:1.0" xmlns:text="${URN}text:1.0" xmlns:table="${URN}table:1.0" xmlns:draw="${URN}drawing:1.0" xmlns:fo="${URN}xsl-fo-compatible:1.0" xmlns:svg="${URN}svg-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:number="${URN}datastyle:1.0" xmlns:calcext="urn:org:documentfoundation:names:experimental:calc:xmlns:calcext:1.0" xmlns:meta="${URN}meta:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:manifest="${URN}manifest:1.0"`;
    const HEAD = '<?xml version="1.0" encoding="UTF-8"?>';
    const SHEET_MIME = 'application/vnd.oasis.opendocument.spreadsheet';
    const cell = value => (typeof value === 'number'
      ? `<table:table-cell office:value-type="float" office:value="${value}" calcext:value-type="float"><text:p>${value}</text:p></table:table-cell>`
      : value === '' ? '<table:table-cell/>' : `<table:table-cell office:value-type="string" calcext:value-type="string"><text:p>${esc(value)}</text:p></table:table-cell>`);
    const odsSheet = (name, rows) => `<table:table table:name="${esc(name)}">${rows.map(row => `<table:table-row>${row.map(cell).join('')}</table:table-row>`).join('')}</table:table>`;
    const ods = async (sheets) => {
      const zip = new JSZip();
      zip.file('mimetype', SHEET_MIME, { compression: 'STORE' });
      zip.file('META-INF/manifest.xml', `${HEAD}<manifest:manifest ${NS} manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:media-type="${SHEET_MIME}"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/></manifest:manifest>`);
      zip.file('content.xml', `${HEAD}<office:document-content ${NS} office:version="1.3"><office:font-face-decls/><office:automatic-styles/><office:body><office:spreadsheet>${sheets.join('')}</office:spreadsheet></office:body></office:document-content>`);
      zip.file('styles.xml', `${HEAD}<office:document-styles ${NS} office:version="1.3"><office:font-face-decls/><office:styles/></office:document-styles>`);
      return zip.generateAsync({ type: 'arraybuffer', mimeType: SHEET_MIME });
    };
    const archive = new JSZip();
    archive.file('index.html', '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Archive de GFS</title></head><body><h1>Archive HTML de GFS</h1><p>Texte de l’archive HTML de GFS.</p></body></html>');
    return {
      xlsx: base64(await book([sales]).xlsx.writeBuffer()), xlsx2: base64(await book([sales, stock]).xlsx.writeBuffer()), xlsxEmpty: base64(await (() => { const wb = new ExcelJS.Workbook(); wb.addWorksheet('Vide'); return wb.xlsx.writeBuffer(); })()),
      deck: base64(await pptx({ slides: [slide('Bilan GFS'), slide('Suite')] })), word: base64(word), tracked: base64(tracked), commented: base64(commented), odt: base64(await odt.blob.arrayBuffer()),
      ods: base64(await ods([odsSheet('Ventes', [['Produit', 'Quantité'], ['Vis', 12], ['Clou', 7]])])),
      ods2: base64(await ods([odsSheet('Vide', [['']]), odsSheet('Stock', [['Article', 'Reste'], ['Écrou', 40]])])),
      zip: base64(await archive.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })),
    };
  });
}

// L'appel `ouvrir` d'un import en coulisse, le fichier fabriqué dans la page ; `patch` change la forme normale (un dossier, une autre raison, pas d'importation…) ; `sans-reponse` si l'app ne répond pas dans le délai.
const quiet = (page, valeur, src, patch = {}, ms = 60000) => page.evaluate(({ valeur, src, patch, type, ms }) => {
  const opening = Object.assign({ fichier: null, type, dossier: '', raison: 'importer-en-coulisse', importation: { valeur, fichier: window.__makeFile(src) } }, patch);
  return Promise.race([window.__gfsStub.call('ouvrir', opening), new Promise(r => setTimeout(() => r({ type: 'sans-reponse' }), ms))]);
}, { valeur, src, patch, type: TYPE_OF[valeur] || 'document', ms });
const ask = (page, args, ms = 20000) => page.evaluate(({ args, ms }) => Promise.race([window.__gfsStub.call('ouvrir', args), new Promise(r => setTimeout(() => r({ type: 'sans-reponse' }), ms))]), { args, ms });

// Ce que la personne voit et ce que l'app a ouvert : le modèle ouvert (liste, nom, texte de l'éditeur), le coin d'état, le focus, l'état des boutons (hors ★ et épingle des lignes de la liste : elle s'allonge d'une ligne, c'est voulu), les modèles ouverts dans l'ordre, les clics sur un champ de fichier,
// tout ce que la page a vu s'ajouter ou s'ouvrir depuis le dernier `quiet`/`ask` (`seen`).
const snap = page => page.evaluate(() => ({
  current: Templates.getCurrentId(), name: document.getElementById('template-name').value, list: document.getElementById('template-select').value,
  html: Editor.getHTML(), status: document.getElementById('status-msg').textContent, statusClass: document.getElementById('status-msg').className,
  focus: document.activeElement ? (document.activeElement.id || document.activeElement.className || document.activeElement.tagName) : '',
  buttons: Array.from(document.querySelectorAll('button')).filter(b => !/\btts-(star|pin)-btn\b/.test(b.className)).map(b => (b.id || b.className) + (b.disabled ? ':off' : '') + (b.getAttribute('aria-pressed') ? ':' + b.getAttribute('aria-pressed') : '')).join('|'),
  opened: window.__opened.slice(), picker: window.__picker, grid: GridEditor.isActive(), seen: window.__seen.slice(),
  options: Array.from(document.querySelectorAll('#template-select option')).map(o => o.textContent),
}));
const SAME = ['current', 'name', 'list', 'html', 'status', 'statusClass', 'focus', 'buttons', 'opened', 'picker', 'grid'];
const unchanged = (a, b, keys = SAME) => keys.every(k => JSON.stringify(a[k]) === JSON.stringify(b[k]));
const tokenDiff = (x, y) => { const xs = String(x).split('|'); const ys = String(y).split('|'); const out = []; for (let i = 0; i < Math.max(xs.length, ys.length); i++) if (xs[i] !== ys[i]) out.push([i, xs[i], ys[i]]); return out; };
const diff = (a, b, keys = SAME) => keys.filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map(k => (k === 'buttons' ? { buttons: tokenDiff(a.buttons, b.buttons) } : { [k]: [a[k], b[k]] }));
const resetSeen = page => page.evaluate(() => { window.__seen = []; window.__answerAt = []; });
const writeLog = page => page.evaluate(() => window.__gristStub.getActionLog().map(a => a[0] + ':' + a[1]));
const clearLog = page => page.evaluate(() => window.__gristStub.clearActionLog());
// Les lignes écrites (la création d'une colonne qui manque, comme à tout premier enregistrement d'un document, n'est pas une ligne : GFS ne reconnaît que le premier AJOUT à sa table de fichiers).
const records = log => log.filter(entry => /^(Add|Update|Remove|BulkAdd|BulkUpdate|BulkRemove)Record:/.test(entry));
const onlyTheModelRow = log => JSON.stringify(records(log)) === JSON.stringify(['AddRecord:Publipostage_Modeles']) && log[log.length - 1] === 'AddRecord:Publipostage_Modeles';
const modalsOf = seen => seen.filter(entry => entry.startsWith('fenêtre#'));
// Les lignes de modèle ajoutées après les `after` d'avant (les six de seedModels ; 0 pour un document sans aucune table du widget), telles que le faux Grist les garde. Une table qui n'existe pas : aucune ligne.
const rowsOf = (page, after = 6) => page.evaluate((after) => {
  const tbl = window.__gristStub.state.rows.Publipostage_Modeles;
  if (!tbl) return [];
  const col = (name, i) => (tbl[name] ? tbl[name][i] : undefined);
  return tbl.id.map((id, i) => ({ id, name: tbl.Nom[i], type: col('TypeModele', i), content: String(tbl.Contenu[i] || ''), margins: String(tbl.Margins[i] || ''), headerFooter: String(tbl.HeaderFooter[i] || ''), proposals: col('Proposals', i), tracked: String(col('SuiviModifications', i) || '') })).filter(row => row.id > after);
}, after);
const seedsIntact = page => page.evaluate(() => { const tbl = window.__gristStub.state.rows.Publipostage_Modeles; const rows = tbl.id.map((id, i) => ({ id, name: tbl.Nom[i], def: !!tbl.EstParDefaut[i] })); return rows.filter(r => r.id <= 6).map(r => r.name + (r.def ? '*' : '')).join('|') === 'Départ A défaut*|Départ B|Départ C|Départ E email|Départ M macro|Futur'; });
const prefRows = page => page.evaluate(() => {
  const tbl = window.__gristStub.state.rows.Publipostage_PreferencesModeles;
  return tbl ? tbl.id.map((id, i) => ({ id, model: tbl.ModeleId[i], folder: tbl.Dossier[i] })) : [];
});
const commentRows = (page, modelId) => page.evaluate((id) => {
  const tbl = window.__gristStub.state.rows.Publipostage_Commentaires;
  const rows = [];
  if (tbl) for (let i = 0; i < tbl.id.length; i++) if (Number(tbl.ModeleId[i]) === Number(id)) rows.push({ cid: tbl.CommentId[i], auteur: tbl.Auteur[i], texte: tbl.Texte[i] });
  return rows;
}, modelId);
const dialogOpen = page => page.evaluate(() => Array.from(document.querySelectorAll('.pp-modal')).some(m => getComputedStyle(m).display !== 'none'));
const modalTexts = page => page.evaluate(() => Array.from(document.querySelectorAll('.pp-modal')).filter(m => getComputedStyle(m).display !== 'none').map(m => m.textContent.trim().slice(0, 120)));
const hostWindows = page => page.evaluate(() => window.__gristStub.state.hostTables.windows.map(names => names.slice()));
const installs = page => page.evaluate(() => window.__gfsStub.calls.filter(c => c.nom === 'installer').map(c => c.args));
const openHosted = async (stubOptions, extra = {}) => {
  const o = await t.openPage(Object.assign({ hosted: true, stub: stubOptions, seed: seedModels({}), init: HELPERS }, extra));
  await started(o.page);
  return o;
};
const center = (page, selector) => page.evaluate(sel => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, selector);
// Nomme le document à la souris et au clavier (le crayon du titre), puis clique « Enregistrer » : le chemin de la personne.
async function nameAndSave(page, name) {
  const pencil = await center(page, '#btn-rename-template');
  await page.mouse.click(pencil.x, pencil.y);
  await sleep(250);
  await page.keyboard.type(name);
  await page.keyboard.press('Enter');
  await sleep(200);
  const save = await center(page, '#btn-save');
  await page.mouse.move(save.x, save.y);
  await page.mouse.click(save.x, save.y);
  await page.waitForFunction(() => Templates.getCurrentId() != null, null, { timeout: 15000 }).catch(() => {});
  await sleep(700);
  return page.evaluate(() => Templates.getCurrentId());
}

// --- Les fichiers ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
let SOURCES;
{
  const o = await t.openPage({ hosted: true, stub: { ouverture: null }, seed: seedModels(), init: HELPERS });
  await started(o.page);
  const fixtures = await buildFixtures(o.page);
  SOURCES = {
    excel: { name: 'ventes.xlsx', mime: MIME.excel, base64: fixtures.xlsx }, excel2: { name: 'stocks.xlsx', mime: MIME.excel, base64: fixtures.xlsx2 }, excelEmpty: { name: 'rien.xlsx', mime: MIME.excel, base64: fixtures.xlsxEmpty },
    powerpoint: { name: 'bilan.pptx', mime: MIME.powerpoint, base64: fixtures.deck }, word: { name: 'bilan.docx', mime: MIME.word, base64: fixtures.word }, tracked: { name: 'suivi.docx', mime: MIME.word, base64: fixtures.tracked },
    commented: { name: 'revue.docx', mime: MIME.word, base64: fixtures.commented }, opendocument: { name: 'bilan.odt', mime: MIME.opendocument, base64: fixtures.odt },
    ods: { name: 'tableur.ods', mime: MIME.spreadsheet, base64: fixtures.ods }, ods2: { name: 'tableurs.ods', mime: MIME.spreadsheet, base64: fixtures.ods2 },
    zip: { name: 'page.zip', mime: MIME.zip, base64: fixtures.zip },
  };
  await o.context.close();
}

console.log('\n== 1. Un modèle MODIFIÉ est ouvert : un Markdown glissé en coulisse ==');
{
  // L'auto-enregistrement éteint : le texte tapé reste « à enregistrer », c'est l'état le plus exigeant pour « ne touche pas au modèle ouvert ».
  const o = await openHosted({ ouverture: null }, { storage: { pp_autosave_enabled: 'false' } });
  const page = o.page;
  await page.click('.ProseMirror');
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' (texte tapé, pas enregistré)');
  await sleep(500);
  const before = await snap(page);
  check('le modèle ouvert est le ★ « Départ A défaut », modifié par du texte tapé, le coin d’état le dit', before.name === 'Départ A défaut' && /tapé, pas enregistré/.test(before.html) && before.status !== READY, { name: before.name, status: before.status });
  await clearLog(page);
  await resetSeen(page);
  const reply = await quiet(page, 'markdown', MARKDOWN);
  const after = await snap(page);
  check('`{ ouvert: true }` avec l’`id` de l’appel', reply.type === 'reponse' && reply.gfs === 0 && Number.isInteger(reply.id) && reply.data.ouvert === true, reply);
  const log = await writeLog(page);
  const rows = await rowsOf(page);
  check('UNE seule ligne écrite, celle du modèle, et rien après elle (ni autre ligne, ni écriture du modèle ouvert ; la création d’une colonne qui manque, comme à tout premier enregistrement, vient avant)', onlyTheModelRow(log), log);
  check('le modèle est écrit sous le nom du fichier sans sa terminaison (« note »), de type « document », avec le texte du fichier', rows.length === 1 && rows[0].name === 'note' && rows[0].type === 'document' && /Titre importé/.test(rows[0].content) && /Texte du fichier de GFS\./.test(rows[0].content), rows);
  const answered = await page.evaluate(() => window.__answerAt);
  check('la réponse part APRÈS la ligne du modèle : elle était déjà écrite quand l’app a répondu', answered.length === 1 && answered[0].models === 1 && answered[0].id === reply.id, answered);
  check('rien de montré : aucune fenêtre, aucun nœud posé sur la page, aucune boîte native, aucun sélecteur de fichier', after.seen.length === 0 && !(await dialogOpen(page)) && o.natives.length === 0 && after.picker === 0, { seen: after.seen, natives: o.natives });
  check('le modèle ouvert est intact : même modèle, même nom, même texte (celui tapé), même coin d’état, même focus, mêmes boutons, aucun modèle ouvert de plus', unchanged(before, after), diff(before, after));
  check('aucune question « Enregistrer / Abandonner / Annuler » : aucun enregistrement du modèle ouvert (aucun UpdateRecord), le ★ comme avant', !log.some(entry => entry.startsWith('UpdateRecord')) && await seedsIntact(page));
  check('la liste des modèles de l’app montre le modèle neuf, sans changer son choix (le modèle ouvert reste choisi)', after.options.includes('note') && after.list === before.list, { options: after.options, list: after.list });

  // Le même nom une seconde fois : « note (2) » ; tout se refait sans rien montrer.
  await clearLog(page);
  await resetSeen(page);
  const again = await quiet(page, 'markdown', MARKDOWN);
  const rowsAgain = await rowsOf(page);
  check('le même fichier encore : `{ ouvert: true }`, le nom pris reçoit « (2) », une seule écriture de plus', again.data && again.data.ouvert === true && rowsAgain.map(r => r.name).join('|') === 'note|note (2)' && JSON.stringify(await writeLog(page)) === JSON.stringify(['AddRecord:Publipostage_Modeles']), { again, names: rowsAgain.map(r => r.name), log: await writeLog(page) });
  check('… et toujours rien de montré, le modèle ouvert comme avant', unchanged(before, await snap(page)) && (await snap(page)).seen.length === 0, diff(before, await snap(page)));

  console.log('\n== 2. Chaque format ==');
  const formats = [
    ['excel', SOURCES.excel, 'ventes', 'grille', ['Produit', 'Quantité', 'Vis', 'Clou'], 'un classeur : une grille avec ses cases'],
    ['word', SOURCES.word, 'bilan', 'document', ['Bilan Word GFS', 'Texte du fichier Word de GFS.'], 'un document Word : son titre et son texte'],
    ['html', HTML_PAGE, 'page', 'document', ['Texte du fichier HTML de GFS.'], 'une page HTML'],
    ['opendocument', SOURCES.opendocument, 'bilan (2)', 'document', ['Texte du fichier OpenDocument de GFS.'], 'un document OpenDocument (le nom « bilan » est pris par le Word)'],
    ['opendocument', SOURCES.ods, 'tableur', 'grille', ['Produit', 'Quantité', 'Vis', 'Clou'], 'un tableur OpenDocument : une grille'],
    ['html', SOURCES.zip, 'page (2)', 'document', ['Texte de l’archive HTML de GFS.'], 'une archive ZIP de page HTML (le nom « page » est pris)'],
  ];
  for (const [valeur, src, expectedName, expectedType, texts, label] of formats) {
    await clearLog(page);
    await resetSeen(page);
    const got = await quiet(page, valeur, src);
    const found = (await rowsOf(page)).find(r => r.name === expectedName);
    const log2 = await writeLog(page);
    const now = await snap(page);
    check(`${label} : \`{ ouvert: true }\`, une ligne « ${expectedName} » de type « ${expectedType} » avec son contenu, UNE seule écriture`, got.data && got.data.ouvert === true && !!found && found.type === expectedType && texts.every(text => found.content.includes(text)) && JSON.stringify(log2) === JSON.stringify(['AddRecord:Publipostage_Modeles']), { got, found: found && { name: found.name, type: found.type, length: found.content.length }, log2 });
    check(`${label} : rien de montré, le modèle ouvert intact`, now.seen.length === 0 && unchanged(before, now) && !(await dialogOpen(page)), { seen: now.seen, diff: diff(before, now) });
  }

  // Plusieurs feuilles : toutes, en onglets (un classeur Excel) ; la première qui a de quoi s'importer (un tableur OpenDocument).
  await clearLog(page);
  await resetSeen(page);
  let got = await quiet(page, 'excel', SOURCES.excel2);
  let found = (await rowsOf(page)).find(r => r.name === 'stocks');
  check('un classeur de deux feuilles : `{ ouvert: true }` sans liste à choisir, les DEUX feuilles dans le modèle (« Ventes » et « Stock »), en onglets', got.data && got.data.ouvert === true && !!found && found.type === 'grille' && /data-sheet-name="Ventes"/.test(found.content) && /data-sheet-name="Stock"/.test(found.content) && /Écrou/.test(found.content) && /Vis/.test(found.content), { got, name: found && found.name, sheets: found && found.content.match(/data-sheet-name="[^"]*"/g) });
  check('… sans rien montrer (aucune liste des feuilles)', (await snap(page)).seen.length === 0 && !(await dialogOpen(page)));
  await clearLog(page);
  got = await quiet(page, 'opendocument', SOURCES.ods2);
  found = (await rowsOf(page)).find(r => r.name === 'tableurs');
  check('un tableur OpenDocument de deux feuilles, la première vide : la première qui a de quoi s’importer (« Stock »), sans rien demander', got.data && got.data.ouvert === true && !!found && found.type === 'grille' && /Écrou/.test(found.content) && !/Vis/.test(found.content), { got, found: found && found.content.slice(0, 200) });

  // PowerPoint : SEULEMENT quand l'extension « diapositives » est active ; sinon refusé, sans demander à GFS de l'installer (cela ouvrirait une fenêtre chez GFS, au premier plan).
  await clearLog(page);
  await resetSeen(page);
  const namesBefore = (await rowsOf(page)).map(r => r.name).join('|');
  got = await quiet(page, 'powerpoint', SOURCES.powerpoint);
  check('PowerPoint sans l’extension « diapositives » : `{ ouvert: false }`, rien d’écrit, GFS ne reçoit aucune demande d’installation, rien de montré', got.data && got.data.ouvert === false && (await writeLog(page)).length === 0 && (await rowsOf(page)).map(r => r.name).join('|') === namesBefore && (await installs(page)).length === 0 && (await snap(page)).seen.length === 0, { got, installs: await installs(page) });
  await page.evaluate(() => window.__gfsStub.setExtensions(['graphique', 'diapositives']));
  await page.waitForFunction(() => SlidesEntry.isAvailable(), null, { timeout: 6000 });
  await sleep(500);
  const base = await snap(page);   // l'extension a posé ses propres boutons : la référence de la suite est prise APRÈS elle
  await clearLog(page);
  await resetSeen(page);
  got = await quiet(page, 'powerpoint', SOURCES.powerpoint);
  found = (await rowsOf(page)).find(r => r.name === 'bilan (3)');
  const now = await snap(page);
  check('PowerPoint, l’extension étant active : `{ ouvert: true }`, une présentation « bilan (3) » de deux diapositives, UNE seule écriture, sa page', got.data && got.data.ouvert === true && !!found && found.type === 'presentation' && /Bilan GFS/.test(found.content) && /Suite/.test(found.content) && onlyTheModelRow(await writeLog(page)) && found.margins.length > 2, { got, name: found && found.name, type: found && found.type, log: await writeLog(page) });
  check('… rien de montré, le modèle ouvert intact (ni la bande des diapositives, ni le mode)', now.seen.length === 0 && unchanged(base, now), { seen: now.seen, diff: diff(base, now) });

  console.log('\n== 3. Un fichier refusé : rien d’écrit, rien de montré ==');
  const namesNow = (await rowsOf(page)).map(r => r.name).join('|');
  const refused = [
    ['un Markdown vide', 'markdown', EMPTY_MARKDOWN, {}],
    ['un fichier qui n’est pas un classeur', 'excel', NOT_A_BOOK, {}],
    ['un classeur dont l’unique feuille est vide', 'excel', SOURCES.excelEmpty, {}],
    ['un fichier qui n’est pas un document Word', 'word', NOT_A_DOC, {}],
    ['un fichier qui n’est pas un document OpenDocument', 'opendocument', NOT_AN_ODT, {}],
    ['un fichier qui n’est pas une présentation', 'powerpoint', NOT_A_DECK, {}],
    ['une page HTML vide', 'html', EMPTY_HTML, {}],
    ['une archive qui n’en est pas une', 'html', NOT_A_ZIP, {}],
    ['une valeur que l’app ne connaît pas (`keynote`)', 'keynote', MARKDOWN, {}],
    ['une ouverture sans importation', 'markdown', MARKDOWN, { importation: null }],
    ['une importation dont le fichier n’en est pas un', 'markdown', MARKDOWN, { importation: { valeur: 'markdown', fichier: 'note.md' } }],
  ];
  for (const [label, valeur, src, patch] of refused) {
    await clearLog(page);
    await resetSeen(page);
    const out = await quiet(page, valeur, src, patch);
    const state = await snap(page);
    const names = (await rowsOf(page)).map(r => r.name).join('|');
    check(`${label} : \`{ ouvert: false }\`, AUCUNE écriture, rien de montré, le modèle ouvert intact, aucun modèle vierge à la place`, out.data && out.data.ouvert === false && (await writeLog(page)).length === 0 && names === namesNow && state.seen.length === 0 && unchanged(base, state) && !(await dialogOpen(page)), { out, log: await writeLog(page), seen: state.seen, diff: diff(base, state) });
  }
  // Pas de « Nouveau » du type à la place : une ouverture en coulisse sans fichier (`fichier: null`, un `type`) n'ouvre jamais de modèle vierge.
  await resetSeen(page);
  const blank = await ask(page, { fichier: null, type: 'document', dossier: '', raison: 'importer-en-coulisse' });
  check('une ouverture en coulisse sans importation, avec un `type` : `{ ouvert: false }` - jamais un modèle vierge (GFS entendrait « ouvert » sans qu’aucun modèle soit écrit)', blank.data && blank.data.ouvert === false && unchanged(base, await snap(page)), { blank, diff: diff(base, await snap(page)) });
  check('aucune erreur de page, aucune boîte native, aucun sélecteur de fichier sur tout ce parcours', o.natives.length === 0 && (await snap(page)).picker === 0, o.natives);

  console.log('\n== 4. Le dossier de GFS ==');
  await clearLog(page);
  await resetSeen(page);
  got = await quiet(page, 'markdown', { name: 'rangee.md', mime: MIME.markdown, text: '# Rangée\n\nDans un dossier.' }, { dossier: 'Contrats/2026' });
  const filed = (await rowsOf(page)).find(r => r.name === 'rangee');
  const logFiled = await writeLog(page);
  const prefs = await prefRows(page);
  check('un `dossier` « Contrats/2026 » : `{ ouvert: true }`, la ligne du modèle D’ABORD (la table du rangement, si elle manque, est créée avant elle), puis sa ligne de rangement dans ce dossier', got.data && got.data.ouvert === true && !!filed && records(logFiled)[0] === 'AddRecord:Publipostage_Modeles' && logFiled.indexOf('AddTable:Publipostage_PreferencesModeles') < logFiled.indexOf('AddRecord:Publipostage_Modeles') && prefs.some(p => p.model === filed.id && p.folder === 'Contrats/2026') && (await page.evaluate(id => TemplatePreferences.getFolder(id), filed && filed.id)) === 'Contrats/2026', { got, logFiled, prefs });
  check('… et la réponse est partie après la ligne du modèle, sans rien montrer, le modèle ouvert intact', (await page.evaluate(() => window.__answerAt))[0].models >= 1 && (await snap(page)).seen.length === 0 && unchanged(base, await snap(page)), diff(base, await snap(page)));
  await clearLog(page);
  got = await quiet(page, 'markdown', { name: 'espace.md', mime: MIME.markdown, text: '# Espace' }, { dossier: 'Espaces/Equipe/Contrats' });
  const spaced = (await rowsOf(page)).find(r => r.name === 'espace');
  check('un chemin d’espace (« Espaces/… », consigne 096 : le rangement de la personne n’en reçoit jamais) : le modèle est enregistré à la racine, sans ligne de rangement', got.data && got.data.ouvert === true && !!spaced && !(await prefRows(page)).some(p => p.model === spaced.id) && (await writeLog(page)).join() === 'AddRecord:Publipostage_Modeles', { got, log: await writeLog(page) });
  await clearLog(page);
  got = await quiet(page, 'markdown', { name: 'racine.md', mime: MIME.markdown, text: '# Racine' }, { dossier: '' });
  const root = (await rowsOf(page)).find(r => r.name === 'racine');
  check('sans `dossier` : le modèle est à la racine, sans ligne de rangement', got.data && got.data.ouvert === true && !!root && !(await prefRows(page)).some(p => p.model === root.id) && (await writeLog(page)).join() === 'AddRecord:Publipostage_Modeles', got);

  console.log('\n== 5. Les fils d’un Word et la colonne « Proposals » (consigne 113) ==');
  await clearLog(page);
  await resetSeen(page);
  got = await quiet(page, 'word', SOURCES.commented);
  const revue = (await rowsOf(page)).find(r => r.name === 'revue');
  const logRevue = await writeLog(page);
  const threads = revue ? await commentRows(page, revue.id) : [];
  check('un Word à commentaires et à modifications suivies : `{ ouvert: true }`, le modèle est écrit D’ABORD, les messages des fils ensuite (au numéro du modèle : 3 messages)', got.data && got.data.ouvert === true && !!revue && records(logRevue)[0] === 'AddRecord:Publipostage_Modeles' && threads.length === 3 && threads.some(m => m.auteur === 'Paul Martin' && m.texte === 'Je réponds'), { got, log: logRevue, threads });
  check('la colonne `Proposals` du modèle compte les deux propositions de modification en attente (l’insertion de Marie, la suppression de Paul)', !!revue && revue.proposals === 2 && /Marie Dupont/.test(revue.tracked), { proposals: revue && revue.proposals });
  check('… rien de montré, le modèle ouvert intact', (await snap(page)).seen.length === 0 && unchanged(base, await snap(page)), diff(base, await snap(page)));
  got = await quiet(page, 'word', SOURCES.tracked);
  const suivi = (await rowsOf(page)).find(r => r.name === 'suivi');
  check('un Word à modifications suivies sans commentaire : `Proposals` vaut 2 et aucun fil n’est écrit', got.data && got.data.ouvert === true && !!suivi && suivi.proposals === 2 && (await commentRows(page, suivi.id)).length === 0, { suivi: suivi && suivi.proposals });
  const idsBefore = (await rowsOf(page)).map(r => r.id);
  got = await quiet(page, 'word', SOURCES.word);
  const plain = (await rowsOf(page)).find(r => !idsBefore.includes(r.id));
  check('un Word sans modification suivie : `Proposals` vaut 0', got.data && got.data.ouvert === true && !!plain && !plain.proposals, { proposals: plain && plain.proposals });
  await o.context.close();
}

console.log('\n== 6. Un modèle écrit en coulisse s’ouvre ensuite comme un autre, et vaut ce qu’un « Importer » normal aurait donné ==');
{
  const o = await openHosted({ ouverture: null, extensions: ['graphique', 'diapositives'] }, { storage: { pp_autosave_enabled: 'false' } });
  const page = o.page;
  await page.waitForFunction(() => SlidesEntry.isAvailable(), null, { timeout: 8000 });
  const read = () => page.evaluate(() => ({
    id: Templates.getCurrentId(), name: document.getElementById('template-name').value, html: Editor.getHTML(), grid: GridEditor.isActive(),
    format: PageLayout.getFormat(), orientation: PageLayout.getOrientation(), margins: PageLayout.getMarginsMm(), slides: document.querySelectorAll('.pp-slide-item').length,
  }));
  const newRow = async (idsBefore) => (await rowsOf(page)).find(r => !idsBefore.includes(r.id));
  const idsNow = async () => (await rowsOf(page)).map(r => r.id);
  const textOf = html => String(html).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const cases = [
    ['markdown', MARKDOWN, 'un Markdown'],
    ['word', SOURCES.word, 'un Word'],
    ['html', HTML_PAGE, 'une page HTML'],
    ['excel', SOURCES.excel, 'un classeur'],
    ['opendocument', SOURCES.opendocument, 'un document OpenDocument'],
    ['powerpoint', SOURCES.powerpoint, 'une présentation'],
  ];
  for (const [valeur, src, label] of cases) {
    // 1. en coulisse ; 2. par « Importer » (l'éditeur est propre : aucune question), qui s'enregistre sous le même nom, numéroté ; 3. on rouvre le modèle de la coulisse depuis la liste, et on compare à l'import normal.
    let ids = await idsNow();
    const reply = await quiet(page, valeur, src);
    const quietRow = await newRow(ids);
    ids = await idsNow();
    const imported = await page.evaluate(({ valeur, src, type }) => window.__gfsStub.call('ouvrir', { fichier: null, type, dossier: '', raison: 'importer', importation: { valeur, fichier: window.__makeFile(src) } }), { valeur, src, type: TYPE_OF[valeur] });
    await sleep(700);
    const normal = await read();
    const normalRow = await newRow(ids);
    const opened = await ask(page, { fichier: { id: String(quietRow && quietRow.id), type: 'modele' }, type: '', dossier: '', raison: 'explorateur' });
    await sleep(700);
    const later = await read();
    check(`${label} : écrit en coulisse (\`{ ouvert: true }\`), il s’ouvre ensuite depuis la liste (\`{ ouvert: true }\`) : le modèle choisi est le sien, sous son nom`, reply.data.ouvert === true && imported.data.ouvert === true && opened.data && opened.data.ouvert === true && !!quietRow && later.id === quietRow.id && later.name === quietRow.name, { reply, opened, quiet: quietRow && quietRow.name, later: later.name });
    check(`${label} : la ligne écrite en coulisse porte le même type que la ligne de « Importer » (${normalRow && normalRow.type}) et les mêmes colonnes de page`, !!quietRow && !!normalRow && quietRow.type === normalRow.type, { quiet: quietRow && quietRow.type, normal: normalRow && normalRow.type });
    check(`${label} : même texte, même type d’éditeur (grille ou non), même page (format, sens, marges), même nombre de diapositives que par « Importer » normal`, textOf(later.html) === textOf(normal.html) && later.grid === normal.grid && later.format === normal.format && later.orientation === normal.orientation && JSON.stringify(later.margins) === JSON.stringify(normal.margins) && later.slides === normal.slides,
      { later: { grid: later.grid, format: later.format, orientation: later.orientation, margins: later.margins, slides: later.slides, text: textOf(later.html).slice(0, 80) }, normal: { grid: normal.grid, format: normal.format, orientation: normal.orientation, margins: normal.margins, slides: normal.slides, text: textOf(normal.html).slice(0, 80) } });
    check(`${label} : le HTML de l’éditeur est le même, à l’octet`, later.html === normal.html, { later: later.html.slice(0, 200), normal: normal.html.slice(0, 200) });
  }
  await o.context.close();
}

console.log('\n== 7. Un « Nouveau » en attente garde son dossier ==');
{
  const o = await openHosted({ ouverture: { fichier: null, type: 'document', dossier: 'Contrats/2026', raison: 'nouveau' } });
  const page = o.page;
  await resetSeen(page);
  const got = await quiet(page, 'markdown', { name: 'ailleurs.md', mime: MIME.markdown, text: '# Ailleurs' }, { dossier: 'Litiges' });
  const ailleurs = (await rowsOf(page)).find(r => r.name === 'ailleurs');
  check('un « Nouveau » dans « Contrats/2026 » attend son premier enregistrement ; un import en coulisse dans « Litiges » arrive : `{ ouvert: true }`, rangé dans « Litiges »', got.data && got.data.ouvert === true && !!ailleurs && (await prefRows(page)).some(p => p.model === ailleurs.id && p.folder === 'Litiges'), { got, prefs: await prefRows(page) });
  const id = await nameAndSave(page, 'Bail du dossier');
  const bail = (await prefRows(page)).filter(p => p.model === Number(id));
  check('le « Nouveau » enregistré ensuite est rangé dans SON dossier (« Contrats/2026 »), pas dans « Litiges » : le dossier en attente n’a pas été pris par l’import', bail.length === 1 && bail[0].folder === 'Contrats/2026', { id, bail });
  await o.context.close();
}

console.log('\n== 8. Document en lecture seule ; tables du widget absentes (GFS demande, l’app ne pose pas sa propre question) ==');
{
  const o = await openHosted({ ouverture: null }, { search: '&readonly=true' });
  await resetSeen(o.page);
  await clearLog(o.page);
  const got = await quiet(o.page, 'markdown', MARKDOWN);
  check('un document en lecture seule : `{ ouvert: false }`, rien d’écrit, rien de montré', got.data && got.data.ouvert === false && (await writeLog(o.page)).length === 0 && (await rowsOf(o.page)).length === 0 && (await snap(o.page)).seen.length === 0, { got, log: await writeLog(o.page) });
  await o.context.close();
}
// Un document sans aucune table du widget : l'app, d'elle-même, y pose la question « Créer les tables du widget dans ce document ? » AU DÉMARRAGE (la lecture des modèles la fait naître avant même l'inscription de `GfsOpen.init`) - derrière
// l'explorateur personne ne la verrait. L'import en coulisse la RETIRE : GFS pose sa propre fenêtre (une seule par fichier, devant le premier lot qui crée une table ; `state.hostTables` du faux Grist), « Refuser » donne `GFS_ANNULE`.
// Un document NEUF : aucune table du widget, ni listée ni lisible (la table des modèles non plus), le faux Grist exigeant comme le vrai (« Table not found » pour une lecture ou une écriture sur une table absente).
const NO_TABLES = mode => `stub.state.tables = []; ['Publipostage_Modeles', 'Publipostage_LiensTables', 'Publipostage_UserProbe', 'Publipostage_Commentaires'].forEach(name => { delete stub.state.rows[name]; }); stub.setStrictTables(true); stub.state.hostTables.mode = ${JSON.stringify(mode)};`;
const openNoTables = async (mode) => {
  const o = await t.openPage({ hosted: true, stub: { ouverture: null }, seed: NO_TABLES(mode), init: HELPERS, ready: false });
  await started(o.page).catch(() => {});
  await o.page.waitForFunction(() => window.__started === true || (document.getElementById('status-msg') && document.getElementById('status-msg').textContent.length > 0), null, { timeout: 60000 }).catch(() => {});
  await sleep(1500);
  return o;
};
{
  const o = await openNoTables('accept');
  await resetSeen(o.page);
  await clearLog(o.page);
  const question = await modalTexts(o.page);
  const nativesBefore = o.natives.length;
  const t0 = Date.now();
  const got = await quiet(o.page, 'markdown', MARKDOWN, {}, 30000);
  const waited = Date.now() - t0;
  await sleep(500);
  const log = await writeLog(o.page);
  const rows = await rowsOf(o.page, 0);
  const windows = await hostWindows(o.page);
  const now = await snap(o.page);
  const modelWrites = records(log).filter(entry => /:Publipostage_Modeles$/.test(entry));
  const firstRow = log.indexOf('AddRecord:Publipostage_Modeles');
  check('un document sans les tables du widget : l’app, d’elle-même, y pose la question de leur création (l’essai simule bien ce document)', question.length === 1 && /table/i.test(question[0]), { question });
  check('GFS accepte : `{ ouvert: true }`, UNE seule fenêtre de GFS pour les tables (celle de l’app est retirée, pas répondue), le modèle « note » est écrit, suivi de la seule ligne de réglages du document', got.data && got.data.ouvert === true && windows.length === 1 && rows.map(r => r.name + ':' + r.type).join('|') === 'note:document|Réglages du document:reglages' && /Titre importé/.test(rows[0].content), { got, windows, rows: rows.map(r => r.name + ':' + r.type) });
  check('… la question de l’app n’est plus à l’écran, rien de montré de plus, aucune boîte native, la réponse est venue sans attendre personne', (await modalTexts(o.page)).length === 0 && modalsOf(now.seen).length === 0 && o.natives.length === nativesBefore && waited < 20000, { questionNow: await modalTexts(o.page), seen: now.seen, natives: o.natives, waited });
  check('… les tables (celle des modèles comprise) sont créées AVANT la ligne du modèle, qui est le PREMIER ajout à la table des modèles (ce que GFS reconnaît) ; son seul autre ajout est la ligne de réglages, après elle', log.includes('AddTable:Publipostage_Modeles') && log.lastIndexOf('AddTable:Publipostage_Modeles') < firstRow && JSON.stringify(modelWrites) === JSON.stringify(['AddRecord:Publipostage_Modeles', 'AddRecord:Publipostage_Modeles']), { log });
  check('… nulle autre ligne écrite sur la table des modèles : la sonde de l’adresse e-mail (ajoutée puis retirée de sa propre table) et le rangement des pages des tables neuves dans Grist (`_grist_Pages`) n’y touchent jamais', JSON.stringify(records(log).filter(entry => !/:(Publipostage_Modeles|_grist_Pages)$/.test(entry))) === JSON.stringify(['AddRecord:Publipostage_UserProbe', 'RemoveRecord:Publipostage_UserProbe']), { log });
  await o.context.close();
}
{
  const o = await openNoTables('refuse');
  await resetSeen(o.page);
  await clearLog(o.page);
  const question = await modalTexts(o.page);
  const nativesBefore = o.natives.length;
  const t0 = Date.now();
  const got = await quiet(o.page, 'markdown', MARKDOWN, {}, 30000);
  const waited = Date.now() - t0;
  await sleep(500);
  const log = await writeLog(o.page);
  const windows = await hostWindows(o.page);
  const now = await snap(o.page);
  check('GFS refuse (« Refuser ») : `{ ouvert: false }` sans attendre, UNE fenêtre de GFS seulement (le refus tient, GFS ne repose pas la question), AUCUNE écriture, aucun modèle, aucune table', got.data && got.data.ouvert === false && windows.length === 1 && log.length === 0 && (await rowsOf(o.page, 0)).length === 0 && (await o.page.evaluate(() => window.__gristStub.state.tables.length)) === 0 && waited < 20000, { got, windows, log, waited });
  check('… la question de l’app est retirée (et non répondue), rien de montré, aucune boîte native', question.length === 1 && (await modalTexts(o.page)).length === 0 && modalsOf(now.seen).length === 0 && o.natives.length === nativesBefore, { question, questionNow: await modalTexts(o.page), seen: now.seen, natives: o.natives });
  // Le refus de GFS ne laisse rien derrière lui dans l'app : la personne qui agit ensuite (« Enregistrer ») retrouve la question de l'app, comme avant. Depuis la consigne 120, « Enregistrer » ne demande plus de nom (le document a son nom
  // provisoire « Sans titre ») : la question des tables est la première fenêtre, sans fenêtre de nom devant elle.
  await o.page.evaluate(() => { window.__gristStub.state.hostTables.mode = null; });
  const save = await center(o.page, '#btn-save');
  await o.page.mouse.click(save.x, save.y);
  await o.page.waitForFunction(() => Array.from(document.querySelectorAll('.pp-modal')).some(m => getComputedStyle(m).display !== 'none' && /table/i.test(m.textContent)), null, { timeout: 8000 }).catch(() => {});
  const asked = await modalTexts(o.page);
  check('… et rien n’est gardé du côté de l’app : le geste suivant de la personne (« Enregistrer ») rouvre SA question de création des tables, sans demander de nom d’abord (consigne 120)', asked.length === 1 && /table/i.test(asked[0]), { asked });
  await o.context.close();
}
{
  // Les tables des fils d'un Word et du rangement : créées AVANT la ligne du modèle, pour qu'un refus ne laisse jamais un modèle écrit que GFS dit « pas importé ».
  const names = await (async () => { const o = await openHosted({ ouverture: null }); const n = await o.page.evaluate(() => window.__gristStub.names); await o.context.close(); return n; })();
  const noComments = `stub.state.tables = stub.state.tables.filter(n => n !== stub.names.comments); stub.state.hostTables.mode = `;
  for (const mode of ['refuse', 'accept']) {
    const o = await openHosted({ ouverture: null }, { seed: seedModels({}) + ' ' + noComments + JSON.stringify(mode) + ';' });
    await resetSeen(o.page);
    await clearLog(o.page);
    const got = await quiet(o.page, 'word', SOURCES.commented, { dossier: 'Contrats/2026' });
    await sleep(500);
    const log = await writeLog(o.page);
    const windows = await hostWindows(o.page);
    const rows = await rowsOf(o.page);
    const at = entry => log.indexOf(entry);
    if (mode === 'refuse') {
      check('un document SANS la table des fils ni celle du rangement, GFS refuse : `{ ouvert: false }`, UNE fenêtre qui nomme la table à créer, AUCUN modèle écrit (ni ligne, ni fil, ni rangement)', got.data && got.data.ouvert === false && windows.length === 1 && windows[0].length >= 1 && rows.length === 0 && records(log).length === 0 && (await modalTexts(o.page)).length === 0, { got, windows, log, rows: rows.length });
    } else {
      check('… GFS accepte : `{ ouvert: true }`, UNE fenêtre, les tables des fils et du rangement sont créées AVANT la ligne du modèle, qui reste la première LIGNE écrite', got.data && got.data.ouvert === true && windows.length === 1 && at('AddTable:' + names.comments) !== -1 && at('AddTable:' + names.comments) < at('AddRecord:Publipostage_Modeles') && at('AddTable:Publipostage_PreferencesModeles') < at('AddRecord:Publipostage_Modeles') && records(log)[0] === 'AddRecord:Publipostage_Modeles', { got, windows, log });
      const revue = rows.find(r => r.name === 'revue');
      check('… les fils (3 messages) et le rangement (« Contrats/2026 ») viennent après la ligne du modèle', !!revue && (await commentRows(o.page, revue.id)).length === 3 && (await prefRows(o.page)).some(p => p.model === revue.id && p.folder === 'Contrats/2026'), { rows: rows.map(r => r.name) });
    }
    await o.context.close();
  }
}

console.log('\n== 9. Au démarrage, et seule ==');
{
  const o = await t.openPage({ hosted: true, seed: seedModels(), ready: false, init: HELPERS + quietInit('markdown', MARKDOWN, { dossier: 'Contrats/2026' }) });
  await started(o.page);
  await o.page.waitForFunction(() => window.__gristStub.countActions('AddRecord', 'Publipostage_Modeles') >= 1, null, { timeout: 30000 }).catch(() => {});
  await sleep(1200);
  const rows = await rowsOf(o.page);
  const now = await snap(o.page);
  check('`ouverture` en coulisse au démarrage : l’app s’ouvre sur son modèle habituel (le ★), dit « Widget prêt. », et le fichier est enregistré en silence (« note », une seule ligne)', now.name === 'Départ A défaut' && now.status === READY && rows.map(r => r.name).join('|') === 'note' && /Titre importé/.test(rows[0].content), { name: now.name, status: now.status, rows: rows.map(r => r.name) });
  check('… rangé dans le dossier de GFS, sans fenêtre ni nœud posé, un seul modèle ouvert (le ★), aucune boîte native', (await prefRows(o.page)).some(p => rows[0] && p.model === rows[0].id && p.folder === 'Contrats/2026') && modalsOf(now.seen).length === 0 && !(await dialogOpen(o.page)) && now.opened.length === 1 && o.natives.length === 0, { prefs: await prefRows(o.page), modals: modalsOf(now.seen), opened: now.opened });
  await o.context.close();
}
{
  const o = await t.openPage({ hosted: true, seed: seedModels(), ready: false, init: HELPERS + quietInit('markdown', EMPTY_MARKDOWN) });
  await started(o.page);
  await sleep(1500);
  const now = await snap(o.page);
  check('`ouverture` en coulisse refusée (fichier vide) au démarrage : le modèle habituel s’ouvre, « Widget prêt. », rien d’écrit, jamais un modèle vierge à la place', now.name === 'Départ A défaut' && now.status === READY && (await rowsOf(o.page)).length === 0 && now.opened.length === 1 && modalsOf(now.seen).length === 0 && !(await writeLog(o.page)).includes('AddRecord:Publipostage_Modeles'), { name: now.name, status: now.status, opened: now.opened, log: await writeLog(o.page) });
  await o.context.close();
}
{
  const o = await t.openPage({ hosted: false, seed: seedModels(), init: HELPERS });
  await started(o.page);
  await clearLog(o.page);
  await o.page.evaluate(() => window.postMessage({ gfs: 0, type: 'appel', id: 7, nom: 'ouvrir', args: { fichier: null, type: 'document', dossier: '', raison: 'importer-en-coulisse', importation: { valeur: 'markdown', fichier: window.__makeFile({ name: 'note.md', mime: 'text/markdown', text: '# Titre' }) } } }, '*'));
  await sleep(1500);
  check('seule (adresse sans `gfs=`) : un appel `ouvrir` en coulisse n’écrit rien et n’ouvre rien', (await writeLog(o.page)).length === 0 && (await rowsOf(o.page)).length === 0 && (await o.page.evaluate(() => GfsLink.opening())) === null && (await snap(o.page)).opened.length === 1, { log: await writeLog(o.page) });
  await o.context.close();
}

console.log('\n== 10. « Nouveau > Importer » n’a pas changé ==');
{
  const o = await openHosted({ ouverture: null }, { storage: { pp_autosave_enabled: 'false' } });
  const page = o.page;
  const reply = await page.evaluate(({ src }) => window.__gfsStub.call('ouvrir', { fichier: null, type: 'document', dossier: '', raison: 'importer', importation: { valeur: 'markdown', fichier: window.__makeFile(src) } }), { src: MARKDOWN });
  await sleep(800);
  const now = await snap(page);
  check('raison `importer` : le document importé est à l’écran, enregistré sous « note », le coin d’état dit l’enregistrement puis « Markdown importé. » (comme avant)', reply.data && reply.data.ouvert === true && now.name === 'note' && /Titre importé/.test(now.html) && /^Enregistré dans Grist sous « note »\. Markdown importé\.$/.test(now.status), { reply, name: now.name, status: now.status });
  await o.context.close();
}

console.log('\n== 11. Un import en coulisse ne relit pas la table des modèles (consigne GFS 132) ==');
// Les lectures ENTIÈRES de la table des modèles : les `fetchTable` du faux Grist sur elle (le faux document porte encore son ancien nom français ; une lecture de ses colonnes ou d'une ligne n'en est pas une).
const wholeReads = page => page.evaluate(() => window.__gristStub.state.callOrder.filter(call => /^fetchTable Publipostage_(Modeles|Templates)$/.test(call)).length);
{
  // À CHAUD : la page est ouverte, son démarrage a lu la table. Deux fichiers de suite (le second dans un dossier de GFS, sous le même nom).
  const o = await openHosted({ ouverture: null });
  const page = o.page;
  await sleep(1500);
  await page.evaluate(() => { window.__gristStub.state.callOrder.length = 0; });
  await clearLog(page);
  const before = await snap(page);
  const first = await quiet(page, 'markdown', MARKDOWN);
  const second = await quiet(page, 'markdown', MARKDOWN, { dossier: 'Contrats/2026' });
  await sleep(800);
  const reads = await wholeReads(page);
  const rows = await rowsOf(page);
  const after = await snap(page);
  check('à chaud : deux fichiers importés en coulisse, `{ ouvert: true }` chaque fois, les lignes « note » et « note (2) » (le second nom vient du cache, pas d’une relecture)', first.data && first.data.ouvert === true && second.data && second.data.ouvert === true && rows.map(r => r.name).join('|') === 'note|note (2)', { first, second, rows: rows.map(r => r.name) });
  check('… la table des modèles n’est lue EN ENTIER aucune fois : ni pour la date de la ligne neuve, ni pour redessiner la liste de la page cachée', reads === 0, { reads });
  check('… la liste de l’app et son cache montrent les deux modèles neufs sans relecture, le modèle ouvert reste choisi et intact', after.options.includes('note') && after.options.includes('note (2)') && unchanged(before, after), { options: after.options, diff: diff(before, after) });
  const cached = await page.evaluate(() => Templates.getCached().filter(tpl => /^note/.test(tpl.nom)).map(tpl => ({ id: tpl.id, nom: tpl.nom, dateModif: tpl.dateModif, texte: /Titre importé/.test(tpl.contenu) })));
  check('… leur date est celle que l’app vient d’envoyer (le texte ISO), leur texte est dans le cache', cached.length === 2 && cached.every(tpl => typeof tpl.dateModif === 'string' && !Number.isNaN(Date.parse(tpl.dateModif)) && tpl.texte), cached);
  // La relecture suivante de la table rend les mêmes lignes, et leur date (un nombre pour Grist) est la même à moins d'une seconde : aucun faux conflit pour la comparaison de l'enregistrement automatique.
  const reread = await page.evaluate(async () => {
    const mine = Templates.getCached().filter(tpl => /^note/.test(tpl.nom)).map(tpl => ({ nom: tpl.nom, dateModif: tpl.dateModif }));
    const all = await Templates.loadAll();
    return mine.map(entry => { const now = all.find(tpl => tpl.nom === entry.nom); return { nom: entry.nom, kept: now ? Templates.sameDateModif(entry.dateModif, now.dateModif) : null, shape: now ? typeof now.dateModif : null }; });
  });
  check('… la table relue plus tard rend les mêmes deux modèles, avec la même date à moins d’une seconde près (`sameDateModif`)', reread.length === 2 && reread.every(entry => entry.kept === true), reread);
  // Le chemin de la personne : cliquer le modèle importé dans l'explorateur de GFS (`ouvrir`, raison `explorateur`), taper, laisser l'enregistrement automatique faire : aucun faux conflit, la ligne est écrite.
  await clearLog(page);
  const opened = await ask(page, { fichier: { id: String(rows[0].id), type: 'modele' }, type: '', dossier: '', raison: 'explorateur' });
  await page.waitForFunction(id => Templates.getCurrentId() != null && String(Templates.getCurrentId()) === String(id), rows[0].id, { timeout: 15000 }).catch(() => {});
  await page.click('.ProseMirror');
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' ajout après import');
  await page.waitForFunction(() => window.__gristStub.countActions('UpdateRecord', 'Publipostage_Modeles') >= 1, null, { timeout: 25000 }).catch(() => {});
  await sleep(3000);
  const banner = await page.evaluate(() => { const b = document.getElementById('autosave-conflict-banner'); return !!b && getComputedStyle(b).display !== 'none'; });
  const stored = await rowsOf(page);
  check('… le modèle importé s’ouvre depuis l’explorateur, une modification s’enregistre toute seule SANS bandeau de conflit, dans la ligne importée', opened.data && opened.data.ouvert === true && !banner && (await writeLog(page)).includes('UpdateRecord:Publipostage_Modeles') && /ajout après import/.test((stored.find(r => r.id === rows[0].id) || {}).content || ''), { banner, log: await writeLog(page) });
  await o.context.close();
}
{
  // À FROID : l'import en coulisse EST l'ouverture du démarrage. Une page témoin sans import dit combien de fois le démarrage lit la table ; avec l'import, pas une de plus.
  const control = await t.openPage({ hosted: true, stub: { ouverture: null }, seed: seedModels(), init: HELPERS });
  await started(control.page);
  await sleep(2500);
  const baseline = await wholeReads(control.page);
  await control.context.close();
  const o = await t.openPage({ hosted: true, seed: seedModels(), ready: false, init: HELPERS + quietInit('markdown', MARKDOWN, { dossier: 'Contrats/2026' }) });
  await started(o.page);
  await o.page.waitForFunction(() => window.__gristStub.countActions('AddRecord', 'Publipostage_Modeles') >= 1, null, { timeout: 30000 }).catch(() => {});
  const atWrite = await wholeReads(o.page);
  await sleep(2500);
  const total = await wholeReads(o.page);
  const rows = await rowsOf(o.page);
  check('à froid : le démarrage lit la table (' + baseline + ' lecture(s) sans import, mesure de la page témoin) et le modèle est écrit en silence (« note »)', baseline >= 1 && rows.map(r => r.name).join('|') === 'note', { baseline, rows: rows.map(r => r.name) });
  check('… l’import n’ajoute AUCUNE lecture entière : pas une de plus que le démarrage, avant comme après l’écriture du modèle', atWrite <= baseline && total === atWrite && total <= baseline, { baseline, atWrite, total });
  await o.context.close();
}

await t.finish();
