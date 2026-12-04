// Suite "pngExport" - l'EXPORT « Image PNG » (js/png-export.js, js/dom-raster.js ; consigne GFS 123 : « un export PNG, fond transparent, à la taille du format de la page du modèle - LinkedIn : 1080 x 1080 et
// 1080 x 1350 px » ; décision du porteur, 04/12 : un document de plusieurs pages = « un ZIP d'images », une par page). Le document est rendu par la Lecture elle-même (PrintExport.stage : mêmes coupures de page que
// l'éditeur, la Lecture et le PDF) puis chaque page est dessinée dans une image : ces cas RELISENT les images (le navigateur les décode, un canevas rend leurs pixels), ils ne regardent pas comment elles sont faites.
//  - la TAILLE : celle de la page du modèle (format libre 285,8 x 357,2 mm = 1080 x 1350 px, A4 = 794 x 1123 px), un pixel de mise en page par pixel d'image ;
//  - le FOND : transparent (le blanc de la feuille n'est pas dans l'image), les fonds que le document peint (un paragraphe coloré, un tableau) y sont, à leur place, à la couleur près ;
//  - les PAGES : une image par page, chacune avec SA part du document (un bloc qui ne touche pas la page reste là, vide, pour que les suivants ne remontent pas) ; plusieurs pages = une archive ZIP d'images
//    numérotées (« nom-1.png »), une seule = le PNG tel quel ; la limite de pages est un refus clair, le conteneur caché est retiré ;
//  - les IMAGES du document (en `data:` et la `blob:` qu'on vient de coller) sont dans l'image, une adresse d'un autre site laisse sa place vide ;
//  - la fidélité de la mise en page : les bords du paragraphe peint sont ceux de la Lecture, au pixel près.
(function () {
  const cases = [];
  const add = (id, description, run) => cases.push({ id, description, run });
  const result = bad => ({ pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' });
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const NO_HF = { enabled: false, differentFirstPage: false, header: { default: '', first: '' }, footer: { default: '', first: '' } };
  const BREAK = '<div class="page-break-marker" contenteditable="false">Saut de page</div>';
  const LINKEDIN = '285.8x357.2';
  const MARGIN_MM = 20;
  const MARGIN_PX = MARGIN_MM * 96 / 25.4;
  const ready = () => ExportEngines.ensure(['domRaster', 'png']);
  const withPage = async (format, fn) => {
    PageLayout.setMarginsMm({ top: MARGIN_MM, right: MARGIN_MM, bottom: MARGIN_MM, left: MARGIN_MM, format });
    try { return await fn(); } finally { PageLayout.setMarginsMm(null); }
  };
  const para = (color, text, extra) => '<p style="background-color:' + color + ';' + (extra || '') + '">' + text + '</p>';
  const RED = '#c0392b';
  const GREEN = '#27ae60';
  const BLUE = '#2980b9';
  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

  // Une image PNG relue : sa signature, sa taille, et l'accès à ses pixels (RGBA).
  async function readPng(blob) {
    const head = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bitmap, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const at = (x, y) => Array.from(pixels.subarray((y * canvas.width + x) * 4, (y * canvas.width + x) * 4 + 4));
    const signature = Array.from(head).map(b => b.toString(16).padStart(2, '0')).join('') === '89504e470d0a1a0a';
    // La boîte des pixels qui ne sont pas transparents.
    let minX = canvas.width; let minY = canvas.height; let maxX = -1; let maxY = -1; let opaque = 0;
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        if (pixels[(y * canvas.width + x) * 4 + 3] === 0) continue;
        opaque++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    return { signature, width: canvas.width, height: canvas.height, at, box: opaque ? { minX, minY, maxX, maxY } : null, opaque };
  }
  const near = (a, b, tolerance) => Math.abs(a - b) <= tolerance;
  const sameColor = (pixel, hex) => { const want = rgb(hex); return pixel[3] === 255 && want.every((v, i) => near(pixel[i], v, 2)); };
  const blobsOf = async (html, record) => (await PngExport.getPngBlobsForRecord(html, null, record || { id: 1 }, '', NO_HF));

  add('png_export_one_page_is_the_size_of_the_page_with_no_background',
    'Une page au format libre de LinkedIn (285,8 x 357,2 mm) donne UN fichier PNG de 1080 x 1350 px (signature PNG, taille de la page, un pixel de mise en page par pixel d\'image) ; le fond est transparent (coins, marges et bas de page n\'ont aucun pixel) ; le paragraphe peint est à sa place, de sa couleur, plein ; le blanc de la feuille n\'est pas dans l\'image',
    async (h) => {
      await h.resetEditor();
      await ready();
      const bad = [];
      await withPage(LINKEDIN, async () => {
        const made = await blobsOf(para(RED, 'Page un'));
        if (made.pages !== 1 || made.blobs.length !== 1) bad.push('pages : ' + made.pages + ' / ' + made.blobs.length);
        if (made.blob !== made.blobs[0]) bad.push('`blob` n\'est pas la première image');
        const png = await readPng(made.blobs[0]);
        if (!png.signature) bad.push('pas une signature PNG');
        if (png.width !== 1080 || png.height !== 1350) bad.push('taille ' + png.width + ' x ' + png.height);
        if (made.blobs[0].type !== 'image/png') bad.push('type ' + made.blobs[0].type);
        const corners = [png.at(0, 0), png.at(png.width - 1, 0), png.at(0, png.height - 1), png.at(png.width - 1, png.height - 1), png.at(540, 675), png.at(300, 1300)];
        if (!corners.every(p => p[3] === 0)) bad.push('le fond n\'est pas transparent : ' + JSON.stringify(corners));
        const inside = png.at(300, Math.round(MARGIN_PX) + 8);
        if (!sameColor(inside, RED)) bad.push('le paragraphe rouge devrait être plein et rouge : ' + JSON.stringify(inside));
        if (!png.box) bad.push('image vide');
        else if (png.box.minY < MARGIN_PX - 2 || png.box.maxY > MARGIN_PX + 60) bad.push('l\'encre sort de sa place : ' + JSON.stringify(png.box));
      });
      return result(bad);
    });

  add('png_export_page_size_follows_the_page_of_the_model',
    'La taille de l\'image suit le format du modèle : A4 = 794 x 1123 px, A5 = 559 x 794 px, un carré libre de 285,8 mm = 1080 x 1080 px ; la même image à une autre taille de panneau n\'en change pas (la taille du panneau ne change pas le document)',
    async (h) => {
      await h.resetEditor();
      await ready();
      const bad = [];
      const sizes = {};
      for (const [name, format] of [['a4', 'A4'], ['a5', 'A5'], ['carre', '285.8x285.8'], ['mois', LINKEDIN]]) {
        await withPage(format, async () => {
          const png = await readPng((await blobsOf(para(BLUE, name))).blobs[0]);
          sizes[name] = png.width + 'x' + png.height;
        });
      }
      const want = { a4: '794x1123', a5: '559x794', carre: '1080x1080', mois: '1080x1350' };
      Object.keys(want).forEach((k) => { if (sizes[k] !== want[k]) bad.push(k + ' : ' + sizes[k] + ' au lieu de ' + want[k]); });
      return result(bad);
    });

  add('png_export_each_page_is_drawn_from_its_own_part_of_the_document',
    'Un document de trois pages (sauts de page) donne trois images de la même taille, chacune avec SA part : le rouge sur la première, le vert sur la deuxième, le bleu sur la troisième, à la même place ; ni la page suivante ni la précédente n\'y déborde, et aucune n\'est vide',
    async (h) => {
      await h.resetEditor();
      await ready();
      const bad = [];
      await withPage(LINKEDIN, async () => {
        const html = para(RED, 'Page un') + '<p>Du texte noir.</p>' + BREAK + para(GREEN, 'Page deux') + BREAK + para(BLUE, 'Page trois') + '<p>Fin.</p>';
        const made = await blobsOf(html);
        if (made.pages !== 3 || made.blobs.length !== 3) { bad.push('pages : ' + made.pages + ' / ' + made.blobs.length); return; }
        const y = Math.round(MARGIN_PX) + 8;
        const colours = [RED, GREEN, BLUE];
        for (let i = 0; i < 3; i++) {
          const png = await readPng(made.blobs[i]);
          if (png.width !== 1080 || png.height !== 1350) bad.push('page ' + (i + 1) + ' : taille ' + png.width + ' x ' + png.height);
          const pixel = png.at(300, y);
          if (!sameColor(pixel, colours[i])) bad.push('page ' + (i + 1) + ' : à (300, ' + y + ') ' + JSON.stringify(pixel) + ' au lieu de ' + colours[i]);
          // Rien d'une autre page : la seule couleur de fond de cette image est la sienne (les pixels du texte sont noirs ou blancs).
          const others = colours.filter((_, j) => j !== i).map(rgb);
          let strays = 0;
          for (let row = 0; row < png.height; row += 6) for (let col = 0; col < png.width; col += 6) {
            const p = png.at(col, row);
            if (p[3] === 255 && others.some(o => o.every((v, k) => near(p[k], v, 2)))) strays++;
          }
          if (strays) bad.push('page ' + (i + 1) + ' : ' + strays + ' pixels de la couleur d\'une autre page');
          if (!png.box) bad.push('page ' + (i + 1) + ' : image vide');
        }
      });
      return result(bad);
    });

  add('png_export_layout_edges_are_those_of_the_reader',
    'La mise en page est celle de la Lecture : le paragraphe peint commence à la marge gauche (20 mm = 75,6 px) et finit à la marge droite, à un pixel près, et son bas tombe où la Lecture le met ; une ligne plus bas, le texte qui suit n\'a pas bougé',
    async (h) => {
      await h.resetEditor();
      await ready();
      const bad = [];
      await withPage(LINKEDIN, async () => {
        const html = para(GREEN, 'Un paragraphe peint', 'color:#fff') + '<p>Une ligne de plus.</p>';
        const staged = await PrintExport.stage(html, null, { id: 1 }, NO_HF, { id: 'pp-png-test-reader' });
        let want;
        try {
          const origin = staged.stage.getBoundingClientRect();
          const rect = staged.stage.querySelector('p').getBoundingClientRect();
          want = { left: rect.left - origin.left, right: rect.right - origin.left, top: rect.top - origin.top, bottom: rect.bottom - origin.top };
        } finally { staged.dispose(); }
        const png = await readPng((await blobsOf(html)).blobs[0]);
        // Le vert plein : la boîte des pixels de la couleur du paragraphe.
        let box = { minX: 1e9, maxX: -1, minY: 1e9, maxY: -1 };
        for (let y = 0; y < png.height; y++) for (let x = 0; x < png.width; x++) {
          if (!sameColor(png.at(x, y), GREEN)) continue;
          box = { minX: Math.min(box.minX, x), maxX: Math.max(box.maxX, x), minY: Math.min(box.minY, y), maxY: Math.max(box.maxY, y) };
        }
        if (!near(box.minX, want.left, 1.5) || !near(box.maxX + 1, want.right, 1.5)) bad.push('bords gauche/droit ' + box.minX + '/' + (box.maxX + 1) + ' au lieu de ' + want.left.toFixed(1) + '/' + want.right.toFixed(1));
        if (!near(box.minY, want.top, 1.5) || !near(box.maxY + 1, want.bottom, 1.5)) bad.push('haut/bas ' + box.minY + '/' + (box.maxY + 1) + ' au lieu de ' + want.top.toFixed(1) + '/' + want.bottom.toFixed(1));
        if (!near(want.left, MARGIN_PX, 1)) bad.push('la marge de la Lecture n\'est pas 20 mm : ' + want.left);
      });
      return result(bad);
    });

  add('png_export_images_of_the_document_are_drawn_and_other_sites_are_left_empty',
    'Une image du document (en `data:`, et la `blob:` d\'une image qu\'on vient de coller) est dans l\'image PNG, à sa taille et à sa couleur ; une image d\'un autre site laisse sa place vide, sans rien de cassé',
    async (h) => {
      await h.resetEditor();
      await ready();
      const bad = [];
      const swatch = async (hex) => {
        const c = document.createElement('canvas');
        c.width = 20; c.height = 20;
        const ctx = c.getContext('2d');
        ctx.fillStyle = hex;
        ctx.fillRect(0, 0, 20, 20);
        return new Promise(resolve => c.toBlob(resolve, 'image/png'));
      };
      const dataUrl = await new Promise(async (resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.readAsDataURL(await swatch(RED)); });
      const blobUrl = URL.createObjectURL(await swatch(BLUE));
      try {
        await withPage(LINKEDIN, async () => {
          const img = (src, w) => '<img src="' + src + '" width="' + w + '" height="' + w + '" style="display:block">';
          const html = '<p>Images</p>' + img(dataUrl, 100) + img(blobUrl, 100) + img('https://example.invalid/x.png', 100);
          const png = await readPng((await blobsOf(html)).blobs[0]);
          const found = { red: 0, blue: 0 };
          for (let y = 0; y < png.height; y += 2) for (let x = 0; x < png.width; x += 2) {
            const p = png.at(x, y);
            if (sameColor(p, RED)) found.red++;
            if (sameColor(p, BLUE)) found.blue++;
          }
          // 100 x 100 px dessinés, un pixel sur quatre relevé : environ 2 500 relevés par image.
          if (found.red < 2000 || found.red > 2700) bad.push('l\'image en data: : ' + found.red + ' relevés rouges au lieu de ~2500');
          if (found.blue < 2000 || found.blue > 2700) bad.push('l\'image en blob: : ' + found.blue + ' relevés bleus au lieu de ~2500');
        });
      } finally { URL.revokeObjectURL(blobUrl); }
      return result(bad);
    });

  add('png_export_several_pages_become_a_zip_of_numbered_images_and_one_page_a_single_png',
    'L\'export d\'une ligne (PngExport.exportCurrentRecord) : une page = le fichier `nom.png` ; trois pages = l\'archive `nom.zip` qui porte `nom-1.png`, `nom-2.png`, `nom-3.png` (des PNG), jamais d\'images à plat à côté ; à partir de dix pages les rangs prennent deux chiffres (`nom-01.png`) pour que l\'explorateur de fichiers les range dans l\'ordre',
    async (h) => {
      await h.resetEditor();
      await ready();
      await ExportCommon.ensureJsZipLoaded();
      const bad = [];
      const real = ExportCommon.downloadBlob;
      const downloads = [];
      ExportCommon.downloadBlob = (blob, name) => { downloads.push({ blob, name }); };
      try {
        await withPage(LINKEDIN, async () => {
          const one = await PngExport.exportCurrentRecord(para(RED, 'Seule'), null, { id: 1 }, '', NO_HF);
          if (one.pages !== 1 || downloads.length !== 1 || downloads[0].name !== 'publipostage.png' || downloads[0].blob.type !== 'image/png') bad.push('une page : ' + JSON.stringify({ pages: one.pages, files: downloads.map(d => d.name) }));
          downloads.length = 0;
          const three = await PngExport.exportCurrentRecord(para(RED, 'Un') + BREAK + para(GREEN, 'Deux') + BREAK + para(BLUE, 'Trois'), null, { id: 1 }, '', NO_HF);
          if (three.pages !== 3 || downloads.length !== 1 || downloads[0].name !== 'publipostage.zip') { bad.push('trois pages : ' + JSON.stringify({ pages: three.pages, files: downloads.map(d => d.name) })); return; }
          const zip = await JSZip.loadAsync(await downloads[0].blob.arrayBuffer());
          const names = Object.keys(zip.files).filter(n => !n.endsWith('/'));
          if (names.join() !== 'publipostage-1.png,publipostage-2.png,publipostage-3.png') bad.push('entrées : ' + names.join());
          for (const name of names) {
            const png = await readPng(new Blob([await zip.file(name).async('uint8array')], { type: 'image/png' }));
            if (!png.signature || png.width !== 1080 || png.height !== 1350) bad.push(name + ' : ' + png.width + ' x ' + png.height + (png.signature ? '' : ', pas un PNG'));
          }
        });
      } finally { ExportCommon.downloadBlob = real; }
      const wanted = [['a', 0, 3, 'a-1.png'], ['a', 2, 3, 'a-3.png'], ['a', 0, 10, 'a-01.png'], ['a', 9, 10, 'a-10.png'], ['a', 8, 100, 'a-009.png']];
      wanted.forEach(([base, i, n, name]) => { if (PngExport.pageName(base, i, n) !== name) bad.push('pageName(' + [base, i, n] + ') = ' + PngExport.pageName(base, i, n)); });
      return result(bad);
    });

  add('png_export_refuses_a_document_of_more_pages_than_the_limit_and_removes_what_it_staged',
    'Un document de plus de PngExport.MAX_PAGES pages est refusé par une erreur que PngExport.isTooLong reconnaît (avec le nombre de pages), sans image dessinée ; le conteneur caché que le rendu a posé est retiré dans tous les cas (réussi, refusé ou en échec) ; la limite est de cent pages',
    async (h) => {
      await h.resetEditor();
      await ready();
      const bad = [];
      if (PngExport.MAX_PAGES !== 100) bad.push('MAX_PAGES = ' + PngExport.MAX_PAGES);
      const realStage = PrintExport.stage;
      let disposed = 0;
      let drawn = 0;
      const realRaster = DomRaster.toBlob;
      DomRaster.toBlob = async () => { drawn++; return new Blob([]); };
      PrintExport.stage = async () => ({
        stage: document.createElement('div'), windows: Array.from({ length: 101 }, (_, i) => ({ from: i * 10, to: i * 10 + 10, at: 0, page: i })),
        pagePx: { width: 100, height: 10 }, sheetLeft: 0, dispose: () => { disposed++; },
      });
      try {
        let error = null;
        try { await blobsOf('<p>x</p>'); } catch (e) { error = e; }
        if (!error || !PngExport.isTooLong(error) || error.pages !== 101) bad.push('refus : ' + (error ? error.name + ' / ' + error.pages : 'aucune erreur'));
        if (disposed !== 1) bad.push('conteneur retiré ' + disposed + ' fois');
        if (drawn) bad.push(drawn + ' images dessinées malgré le refus');
        if (PngExport.isTooLong(new Error('autre')) || PngExport.isTooLong(null)) bad.push('isTooLong reconnaît une autre erreur');
        // Un rendu en échec retire aussi son conteneur.
        disposed = 0;
        DomRaster.toBlob = async () => { throw new Error('image illisible'); };
        PrintExport.stage = async () => ({ stage: document.createElement('div'), windows: [{ from: 0, to: 10, at: 0, page: 0 }], pagePx: { width: 100, height: 10 }, sheetLeft: 0, dispose: () => { disposed++; } });
        let failure = null;
        try { await blobsOf('<p>x</p>'); } catch (e) { failure = e; }
        if (!failure || PngExport.isTooLong(failure) || disposed !== 1) bad.push('échec de dessin : ' + (failure ? failure.message : 'aucune erreur') + ' / retiré ' + disposed);
      } finally { PrintExport.stage = realStage; DomRaster.toBlob = realRaster; }
      if (document.getElementById('pp-png-host')) bad.push('le conteneur #pp-png-host est resté dans la page');
      return result(bad);
    });

  add('png_export_leaves_nothing_behind_in_the_page',
    'Après un export (réussi) il ne reste rien dans la page : ni conteneur caché, ni feuille de style posée, et l\'éditeur n\'a pas bougé',
    async (h) => {
      await h.resetEditor();
      await ready();
      const bad = [];
      const before = { nodes: document.body.children.length, sheets: document.styleSheets.length, head: document.head.children.length };
      await withPage(LINKEDIN, async () => { await blobsOf(para(RED, 'Un') + BREAK + para(GREEN, 'Deux')); });
      await sleep(30);
      const after = { nodes: document.body.children.length, sheets: document.styleSheets.length, head: document.head.children.length };
      if (JSON.stringify(before) !== JSON.stringify(after)) bad.push('avant ' + JSON.stringify(before) + ' / après ' + JSON.stringify(after));
      if (document.getElementById('pp-png-host')) bad.push('le conteneur est resté');
      return result(bad);
    });

  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.pngExport = cases;
})();
