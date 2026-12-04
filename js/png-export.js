// Export « Image PNG » (consigne GFS 123 : « un export PNG, fond transparent, à la taille du format de la page du modèle (LinkedIn : 1080 x 1080 et 1080 x 1350 px) » ; c'est une fonction de l'app à part entière,
// la personne l'a aussi sans Calendrier+). Le document est rendu par la Lecture elle-même (PrintExport.stage : mêmes fonctions, mêmes mesures, mêmes coutures de page que l'éditeur, la Lecture et le PDF, donc la
// même coupure des pages), puis chaque page est dessinée dans une image (js/dom-raster.js) : une image par page, de la taille exacte de la page à raison d'un pixel de mise en page par pixel d'image, SANS fond
// (le blanc de la feuille n'en fait pas partie : seuls l'encre, les images et les fonds que le document peint s'y voient). Une page = un PNG ; plusieurs pages = une archive ZIP d'images, une par page
// (choix du porteur, 04/12 : « Un ZIP d'images »).
//
//   PngExport.getPngBlobsForRecord(htmlContent, tableId, record, filenameTemplate, headerFooterData, options?) -> Promise<{ blobs, blob, filename, pages }>
//     Les images (`blobs`, une par page, dans l'ordre ; `blob` : la première) et le nom du fichier résolu pour la ligne. Rejette (isTooLong) un document de plus de MAX_PAGES pages.
//     `options.cancelled()` (facultative) : vraie quand personne n'attend plus le rendu.
//     `options.page` (facultative) : la page (`marginsMm` : marges, sens, format) d'un modèle enregistré qui n'est pas celui de l'éditeur ; elle remplace celle de l'éditeur le temps du rendu.
//   PngExport.exportCurrentRecord(htmlContent, tableId, record, filenameTemplate, headerFooterData) -> Promise<{ pages }>
//     L'export d'une ligne : le PNG de sa page, ou l'archive ZIP de ses pages, téléchargé.
//   PngExport.pageName(base, index, total) -> le nom de l'image d'une page dans une archive (« base-1.png », « base-01.png » à partir de dix pages)
//   PngExport.isTooLong(error), PngExport.MAX_PAGES
const PngExport = (function () {
  const HOST_ID = 'pp-png-host';
  // Chaque page est une image à part, dessinée une à une : au-delà, l'archive pèse des dizaines de Mo et la page ne répond plus assez. Le PDF vectoriel n'a pas cette limite.
  const MAX_PAGES = 100;
  const TOO_LONG_NAME = 'PngTooLong';

  function tooLongError(pages) {
    const error = new Error('Document trop long pour l’export en images : ' + pages + ' pages (' + MAX_PAGES + ' au plus)');
    error.name = TOO_LONG_NAME;
    error.pages = pages;
    return error;
  }
  const isTooLong = error => !!error && error.name === TOO_LONG_NAME;

  // Le nom de l'image d'une page dans l'archive : le nom du fichier, un tiret et le rang de la page (sur autant de chiffres que le nombre de pages, pour que l'explorateur de fichiers les range dans l'ordre).
  function pageName(base, index, total) {
    return base + '-' + String(index + 1).padStart(String(total).length, '0') + '.png';
  }

  // Les images des pages du document de la ligne. Le rendu est posé dans un conteneur caché de la page, retiré à la fin (réussie ou non). `options.page` : la page d'un AUTRE modèle que celui de l'éditeur (celle que son enregistrement dit,
  // `marginsMm` : `fabriquer`, js/gfs-fabricate.js, rend un modèle enregistré sans l'ouvrir) - posée le temps du rendu, remise ensuite (celui qui l'appelle tient le verrou d'export : rien d'autre n'écrit la page pendant ce temps).
  async function renderPages(htmlContent, tableId, record, headerFooterData, options) {
    const given = options && options.page;
    const onScreen = given ? PageLayout.getMarginsMm() : null;
    if (given) PageLayout.setMarginsMm(given);
    try {
      return await renderPagesOnPage(htmlContent, tableId, record, headerFooterData, options);
    } finally {
      if (given) PageLayout.setMarginsMm(onScreen);
    }
  }
  async function renderPagesOnPage(htmlContent, tableId, record, headerFooterData, options) {
    const staged = await PrintExport.stage(htmlContent, tableId, record, headerFooterData, { id: HOST_ID, cancelled: options && options.cancelled });
    try {
      if (staged.windows.length > MAX_PAGES) throw tooLongError(staged.windows.length);
      // Le blanc de la feuille (derrière le corps, `.v2-reader-paper`) n'est pas dans l'image : le fond est transparent.
      staged.stage.querySelectorAll('.v2-reader-paper').forEach((paper) => { paper.style.background = 'transparent'; });
      const blobs = [];
      for (const win of staged.windows) {
        // La feuille de la page : celle du modèle, ou celle de SA page pour un document aux pages mêlées (js/print-export.js : `win.sheet`) ; la fenêtre dit la part du document que cette page montre et où elle
        // tombe sur la feuille (une page plus haute que la feuille continue sur la suivante, comme à l'impression).
        const paper = win.sheet || { width: staged.pagePx.width, height: staged.pagePx.height, left: staged.sheetLeft };
        blobs.push(await DomRaster.toBlob(staged.stage, {
          width: Math.round(paper.width),
          height: Math.round(paper.height),
          clip: { left: paper.left, top: win.from, width: paper.width, height: win.to - win.from },
          place: { left: 0, top: win.at },
        }));
      }
      return blobs;
    } finally {
      staged.dispose();
    }
  }

  async function getPngBlobsForRecord(htmlContent, tableId, record, filenameTemplate, headerFooterData, options) {
    // Le dessin d'une page est celui du moteur « domRaster » (js/dom-raster.js) : chaque appelant demande déjà `['domRaster', 'png']`, la demande est refaite ici pour que le moteur tienne seul (sans coût s'il est chargé).
    await ExportEngines.ensure('domRaster');
    const filename = await ReaderMode.resolveFilename(filenameTemplate, tableId, record);
    const blobs = await renderPages(htmlContent, tableId, record, headerFooterData, options);
    return { blobs, blob: blobs[0], filename, pages: blobs.length };
  }

  async function exportCurrentRecord(htmlContent, tableId, record, filenameTemplate, headerFooterData) {
    if (!record) { alert(I18n.t('alert.noRecordForExportPng')); return { pages: 0 }; }
    const { blobs, filename, pages } = await getPngBlobsForRecord(htmlContent, tableId, record, filenameTemplate, headerFooterData);
    const base = filename || 'publipostage';
    if (blobs.length === 1) {
      ExportCommon.downloadBlob(blobs[0], base + '.png');
      return { pages };
    }
    await ExportCommon.ensureJsZipLoaded();
    const zip = new JSZip();
    blobs.forEach((blob, index) => zip.file(pageName(base, index, blobs.length), blob));
    ExportCommon.downloadBlob(await zip.generateAsync({ type: 'blob' }), base + '.zip');
    return { pages };
  }

  return { getPngBlobsForRecord, exportCurrentRecord, pageName, isTooLong, MAX_PAGES };
})();
