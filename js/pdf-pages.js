// LES PAGES D'UN PDF POSÉES DANS UN DOCUMENT (demande du 17/12 : « est-ce que je peux ajouter un PDF dans un doc ou Slides+ comme j'ajouterais une slide ? » ; lot 1 : le PDF fixe, avec son texte réel).
// Comme une diapositive posée « En bloc » (js/slide-copies.js, extensions/diapositives/slide-raster.js) : chaque page du PDF arrive dans le document comme UNE image, qui se sélectionne, se redimensionne, se déplace et se supprime d'un
// geste, et qui garde ce que la page dit : son TEXTE (`slideText` : la recherche Ctrl+F le trouve) et ses MOTS avec leur place (`slideWords` : la couche de texte invisible de js/slide-words.js - on sélectionne un mot à la souris, on le copie).
// Ce que le PDF apporte de plus :
//  - la page est dessinée par pdf.js (le moteur de la lecture de PDF, que Grist Factory Suite porte : `PdfReading.readPages`), ses mots viennent de `getTextContent` (le vrai texte du PDF, pas une reconnaissance de l'image) ;
//  - `pdfPage` : d'où vient l'image, { n, of, name, key } (la page, le nombre de pages, le nom du fichier, l'empreinte de l'image : PdfPages.keyOf) ; `pdfData` : cette page SEULE, en PDF (base64), pour que le PDF exporté la recopie telle quelle - son texte reste du texte, ses traits
//    des traits (js/pdf-export.js). Une page dont le PDF d'origine est protégé, ou trop lourd pour le budget du document, n'a pas de `pdfData` : elle reste l'image avec son texte invisible, comme une diapositive en bloc.
//  - Sans Grist Factory Suite (pas de pdf.js), rien ne se pose : la ligne du menu est grisée et son clic explique, comme la lecture de PDF.
// L'image est celle de la largeur du texte, ramenée à la hauteur du texte quand la page est plus haute que large (une page A4 dans des marges de 2 cm tient sur une page du document).
//   PdfPages.openPicker() -> Promise<boolean>    PdfPages.insertFile(file) -> Promise<boolean>    PdfPages.shotOf(doc, n, widthPx) -> Promise<{ src, width, height, text, words }>    PdfPages.wordsOf(items, transform, width, height) -> { words, text }
//   PdfPages.singlePages(bytes, numbers) -> Promise<Map<n, base64> | null>    PdfPages.canInsert() -> la phrase du grisé ('' : la ligne est disponible)
const PdfPages = (function () {
  const IMAGE_WIDTH_PX = 1600;          // la largeur de l'image d'une page : une page A4 à ~193 points par pouce, nette à l'écran et dans les sorties
  const PNG_MAX_CHARS = 700000;         // une page dont le PNG dépasse ce texte (une photo, un scan) passe en JPEG, comme les diapositives lourdes
  const MAX_PAGES = 100;                // au-delà, le document devient trop lourd pour être enregistré dans une cellule
  const DATA_BUDGET_CHARS = 30000000;   // le total des pages d'origine gardées dans un document (base64) ; les suivantes restent des images
  const MAX_WORDS = 6000;               // par page : un tableau de chiffres en a des milliers, la couche invisible ne s'alourdit pas au-delà
  // Les deux constantes de la couche de texte invisible (js/slide-words.js : BODY ; js/pdf-export.js : SLIDE_WORD_BASELINE) : le corps du texte est 0,85 de la boîte du mot, sa ligne de base à 0,8 de sa hauteur.
  const BODY = 0.85;
  const BASELINE = 0.8;
  const HORIZONTAL = 0.15;              // un texte penché de plus de ~8,5° n'a pas de boîte de mot (il reste dans le texte de la page)

  const round = value => Math.round(value * 10) / 10;

  // Le produit de deux matrices de transformation de pdf.js ([a, b, c, d, e, f]).
  function multiply(m, n) {
    return [
      m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
      m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
      m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
    ];
  }

  // Les mots et le texte d'une page d'après les éléments de `getTextContent().items`. `transform` : celle du viewport (pdf.js) ; `width` et `height` : la taille de l'image en pixels, dans laquelle les boîtes se comptent.
  //  - `words` : [[x, y, largeur, hauteur, mot], ...] en millièmes de l'image, la boîte d'un mot posée comme js/slide-words.js l'attend (corps = BODY de la hauteur, ligne de base à BASELINE) ;
  //  - `text` : le texte de la page, une ligne par ligne du PDF (les éléments qui partagent une ligne de base), une espace entre deux éléments séparés, sans lignes vides.
  function wordsOf(items, transform, width, height) {
    const words = [];
    const lines = [];
    let last = null;       // { baseline, size, end } : l'élément d'avant, dans la ligne en cours
    (Array.isArray(items) ? items : []).forEach((item) => {
      if (!item || typeof item.str !== 'string' || !item.str) return;
      const m = multiply(transform, item.transform || [1, 0, 0, 1, 0, 0]);
      const size = Math.hypot(m[2], m[3]);
      const advance = (Number(item.width) || 0) * Math.hypot(transform[0], transform[1]);
      const flat = m[0] > 0 && Math.abs(m[1]) <= Math.abs(m[0]) * HORIZONTAL && size > 0;
      if (flat) {
        const sameLine = last && lines.length && Math.abs(m[5] - last.baseline) <= Math.max(1, last.size * 0.5);
        if (!sameLine) lines.push('');
        const at = lines.length - 1;
        const gap = last && sameLine ? m[4] - last.end : 0;
        const joined = lines[at];
        if (joined && !/\s$/.test(joined) && !/^\s/.test(item.str) && gap > size * 0.12) lines[at] += ' ';
        lines[at] += item.str;
        last = { baseline: m[5], size, end: m[4] + advance };
        const total = item.str.length;
        const boxHeight = size / BODY;
        const re = /\S+/g;
        let found;
        while ((found = re.exec(item.str)) && words.length < MAX_WORDS) {
          const left = m[4] + advance * found.index / total;
          const wide = advance * found[0].length / total;
          const x = left / width * 1000;
          const w = wide / width * 1000;
          const h = boxHeight / height * 1000;
          const y = (m[5] - BASELINE * boxHeight) / height * 1000;
          if (!(w > 0) || !(h > 0) || x + w <= 0 || x >= 1000 || y + h <= 0 || y >= 1000) continue;
          words.push([round(Math.max(0, x)), round(Math.max(0, y)), round(Math.min(w, 1000 - Math.max(0, x))), round(h), found[0]]);
        }
      } else if (item.str.trim()) {
        // Un texte tourné n'a pas de boîte de mot, mais il compte dans le texte de la page (la recherche Ctrl+F le trouve).
        lines.push(item.str);
        last = null;
      }
    });
    const text = lines.map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
    return { words, text };
  }

  const blankCanvas = (width, height) => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width));
    canvas.height = Math.max(1, Math.round(height));
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    return { canvas, context };
  };

  // La page `n` du document de PdfEngine : son image (PNG, JPEG quand le PNG est lourd), son texte et ses mots. `widthPx` : la largeur de l'image.
  async function shotOf(doc, n, widthPx) {
    const proxy = await doc.getPage(n);
    const natural = proxy.getViewport({ scale: 1 });
    const viewport = proxy.getViewport({ scale: (widthPx || IMAGE_WIDTH_PX) / natural.width });
    const { canvas, context } = blankCanvas(viewport.width, viewport.height);
    await proxy.render({ canvasContext: context, viewport }).promise;
    let text = '';
    let words = [];
    try {
      const content = await proxy.getTextContent();
      ({ words, text } = wordsOf(content.items, viewport.transform, canvas.width, canvas.height));
    } catch (e) { console.warn('[PdfPages] texte de la page illisible', n, e); }
    let src = canvas.toDataURL('image/png');
    if (src.length > PNG_MAX_CHARS) src = canvas.toDataURL('image/jpeg', 0.9);
    const shot = { src, width: canvas.width, height: canvas.height, text, words };
    canvas.width = 0;
    canvas.height = 0;
    if (typeof proxy.cleanup === 'function') proxy.cleanup();
    return shot;
  }

  // Les octets en base64, par morceaux (un seul appel avec tous les octets dépasserait la pile).
  function toBase64(bytes) {
    if (typeof bytes.toBase64 === 'function') return bytes.toBase64();
    let out = '';
    for (let at = 0; at < bytes.length; at += 0x8000) out += String.fromCharCode.apply(null, bytes.subarray(at, at + 0x8000));
    return btoa(out);
  }

  // Une empreinte de l'image d'une page (sa longueur et un hachage de tous ses signes) : `pdfPage.key` la retient. Une image rognée, tournée ou remplacée n'a plus la même : le PDF exporté ne redessine alors plus la page d'origine
  // (js/pdf-export.js), il garde l'image que la personne voit. Quelques millisecondes pour un PNG de 700 000 signes.
  function keyOf(src) {
    const text = String(src || '');
    let hash = 2166136261;
    for (let at = 0; at < text.length; at += 1) hash = Math.imul(hash ^ text.charCodeAt(at), 16777619) >>> 0;
    return text.length + '.' + hash.toString(36);
  }

  // La zone que pdf.js montre d'une page : la boîte de rognage dans la boîte du support. Une page tournée (/Rotate) n'est pas gardée : pdf-lib ne la redessine pas dans le bon sens, elle reste l'image avec son texte.
  function visibleBox(page) {
    const media = page.getMediaBox();
    const crop = page.getCropBox();
    const left = Math.max(media.x, crop.x);
    const bottom = Math.max(media.y, crop.y);
    const right = Math.min(media.x + media.width, crop.x + crop.width);
    const top = Math.min(media.y + media.height, crop.y + crop.height);
    return right > left && top > bottom ? { x: left, y: bottom, width: right - left, height: top - bottom } : media;
  }

  // Chaque page de `numbers` (à partir de 1) en un PDF d'une seule page, en base64 : Map(n -> base64). null quand pdf-lib ne lit pas le PDF (protégé, abîmé) ou ne se charge pas : les pages restent des images. Une page
  // qui ferait dépasser le budget du document, ou qui est tournée, n'est pas dans la Map. La page gardée a pour support ce que pdf.js en montre (la boîte de rognage) : le PDF exporté la pose sans autre calcul.
  async function singlePages(bytes, numbers) {
    let source;
    try {
      await ExportEngines.ensure('merge');
      await PdfMerge.ensureLibLoaded();
      source = await window.PDFLib.PDFDocument.load(bytes, { updateMetadata: false });
    } catch (e) { console.warn('[PdfPages] PDF d\'origine non gardé', e); return null; }
    const kept = new Map();
    let used = 0;
    for (const n of numbers) {
      try {
        const out = await window.PDFLib.PDFDocument.create();
        const [page] = await out.copyPages(source, [n - 1]);
        if (page.getRotation().angle % 360 !== 0) continue;
        const box = visibleBox(page);
        page.setMediaBox(box.x, box.y, box.width, box.height);
        page.setCropBox(box.x, box.y, box.width, box.height);
        out.addPage(page);
        const encoded = toBase64(await out.save({ useObjectStreams: true }));
        if (used + encoded.length > DATA_BUDGET_CHARS) break;
        used += encoded.length;
        kept.set(n, encoded);
      } catch (e) { console.warn('[PdfPages] page non gardée', n, e); }
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    return kept;
  }

  // La largeur à laquelle une page se pose : celle du texte, réduite pour que la page tienne en hauteur dans la page du document.
  function blockWidthPx(shot) {
    const textWidth = Math.floor(PageLayout.getContentWidthMm() * PageLayout.MM_TO_PX);
    const textHeight = Math.floor(PageLayout.getContentHeightMm() * PageLayout.MM_TO_PX) - 4;
    const byHeight = textHeight * shot.width / shot.height;
    return Math.max(40, Math.floor(Math.min(textWidth, byHeight)));
  }

  const altOf = (name, n, of, text) => AltText.clean(I18n.t('pdf.pages.alt', { name, n, of, text: String(text || '').replace(/\s*\n+\s*/g, ' ; ').slice(0, 160) }));

  // Les attributs de l'image d'une page : ceux d'une diapositive en bloc (`slideText`, `slideWords`), plus d'où elle vient (`pdfPage`) et la page en PDF (`pdfData`).
  function pageAttrs(shot, { name, n, of, data }) {
    return {
      src: shot.src, alt: altOf(name, n, of, shot.text), width: blockWidthPx(shot) + 'px', align: 'center',
      slideText: shot.text || null, slideWords: shot.words.length ? shot.words : null,
      pdfPage: { n, of, name, key: keyOf(shot.src) }, pdfData: data || null,
    };
  }

  // Une présentation est à l'écran : chaque page du PDF y devient UNE diapositive (une page est ce qu'il y a entre deux sauts de page, js/slide-props.js).
  const inPresentation = () => typeof SlidesEntry !== 'undefined' && SlidesEntry.presentationShown() && !HeaderFooterPreview.getHfMode();

  // Dans une présentation : une diapositive par page, posées derrière la diapositive du curseur (à la place de cette diapositive quand elle est vide : une diapositive neuve ne reste pas vide devant le PDF) ; l'image est celle de la
  // page, à la hauteur de la diapositive. Un seul pas d'annulation, le curseur à la fin de la dernière page posée. Rend le nombre de diapositives posées.
  function insertSlides(editor, pages) {
    const { state } = editor;
    const { doc, selection } = state;
    const { editorImage, paragraph, pageBreak } = editor.schema.nodes;
    const slides = SlideProps.slidesOf(doc);
    const found = slides.findIndex(slide => selection.to <= slide.end);
    const slide = slides[found < 0 ? slides.length - 1 : found];
    const own = doc.slice(slide.start, slide.end).content;
    const blank = own.childCount === 0 || (own.childCount === 1 && own.firstChild.type === paragraph && own.firstChild.content.size === 0);
    const made = pages.map(page => paragraph.create(null, [editorImage.create(pageAttrs(page.shot, page))]));
    const nodes = [];
    made.forEach((node, i) => { if (i || !blank) nodes.push(pageBreak.create()); nodes.push(node); });
    const tr = state.tr.setMeta('closeHistory$', true).replaceWith(blank ? slide.start : slide.end, slide.end, nodes);
    const last = (blank ? slide.start : slide.end) + nodes.reduce((sum, node) => sum + node.nodeSize, 0);
    tr.setSelection(EditorCore.getTextSelectionClass().near(tr.doc.resolve(last), -1)).scrollIntoView();
    editor.view.dispatch(tr);
    return pages.length;
  }

  // Pose les pages au curseur : à la fin du bloc de premier niveau du curseur, ou à la place d'un paragraphe vide ; un paragraphe par page, un seul pas d'annulation à part de la frappe d'avant, le curseur dans le bloc
  // qui suit (une ligne vide est ajoutée au besoin). Rend le nombre de pages posées. Dans une présentation : une diapositive par page (insertSlides).
  function insertPages(editor, pages) {
    if (inPresentation()) return insertSlides(editor, pages);
    const { state } = editor;
    const { doc, selection } = state;
    const { editorImage, paragraph } = editor.schema.nodes;
    const $to = selection.$to;
    const block = doc.maybeChild($to.index(0));
    const start = $to.depth >= 1 ? $to.before(1) : selection.to;
    const end = block ? start + block.nodeSize : start;
    const blank = block && block.type.name === 'paragraph' && block.content.size === 0;
    const from = blank ? start : end;
    const to = end;
    const nodes = pages.map(page => paragraph.create(null, [editorImage.create(pageAttrs(page.shot, page))]));
    const next = doc.nodeAt(to);
    if (!next || !next.isTextblock) nodes.push(paragraph.create());
    const tr = state.tr.setMeta('closeHistory$', true).replaceWith(from, to, nodes);
    const size = nodes.slice(0, pages.length).reduce((sum, node) => sum + node.nodeSize, 0);
    tr.setSelection(EditorCore.getTextSelectionClass().near(tr.doc.resolve(from + size), 1)).scrollIntoView();
    editor.view.dispatch(tr);
    return pages.length;
  }

  const say = (key, vars, isError) => PdfReading.say(I18n.t(key, vars), !!isError);
  const nameOf = file => String((file && file.name) || '').trim() || I18n.t('pdf.untitled');
  const tick = () => new Promise(resolve => setTimeout(resolve, 0));

  // La phrase qui dit pourquoi la ligne du menu est grisée ('' : elle ne l'est pas) : l'extension de lecture de PDF n'est pas allumée, ou GFS n'en donne pas le moteur.
  function canInsert() {
    if (!Extensions.isActive('lecture-pdf')) return I18n.t('pdf.status.off');
    if (!Extensions.library('pdfjs')) return I18n.t('pdf.status.engine');
    return '';
  }

  // Le clic de la ligne du menu : le sélecteur de fichiers de l'ordinateur (comme « Importer un Word… »), puis le geste entier. Grisée (pas de pdf.js), la ligne reste cliquable : le clic explique comment passer par Grist Factory Suite.
  async function openPicker() {
    if (canInsert()) { await Extensions.explain('lecture-pdf', 'pdf.pages.feature'); return false; }
    GridXlsxImport.chooseFile(insertFile, '.pdf,application/pdf');
    return true;
  }

  // Un PDF déposé sur la page (js/main-import.js:importDroppedFile) : sans la lecture de PDF, la phrase qui dit pourquoi (la même que celle de la ligne du menu) ; sinon le geste entier.
  async function dropFile(file) {
    const why = canInsert();
    if (why) { PdfReading.say(why, true); return false; }
    return insertFile(file);
  }

  // Le geste entier : lit le PDF, dessine ses pages une à une (le coin d'état dit où on en est), puis les pose d'un coup. Faux quand rien n'est posé (le coin d'état dit pourquoi).
  async function insertFile(file) {
    const editor = EditorCore.getEditor();
    const name = nameOf(file);
    if (!editor || editor.isDestroyed || !editor.isEditable) { say('pdf.pages.notHere', { name }, true); return false; }
    say('pdf.status.reading', { name });
    const read = await PdfReading.readPages(file);
    if (!read.doc) { say('pdf.status.' + read.reason, { name }, true); return false; }
    const doc = read.doc;
    try {
      const total = doc.pageCount;
      const count = Math.min(total, MAX_PAGES);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const pages = [];
      for (let n = 1; n <= count; n++) {
        say('pdf.pages.drawing', { n, total: count, name });
        pages.push({ n, of: total, name, shot: await shotOf(doc, n, IMAGE_WIDTH_PX), data: null });
        await tick();
      }
      say('pdf.pages.keeping', { name });
      const kept = await singlePages(bytes, pages.map(page => page.n));
      if (kept) pages.forEach((page) => { page.data = kept.get(page.n) || null; });
      // Le document a changé pendant le dessin : rien n'est posé.
      if (editor.isDestroyed || EditorCore.getEditor() !== editor || !editor.isEditable) { say('pdf.pages.notHere', { name }, true); return false; }
      const slides = inPresentation();
      insertPages(editor, pages);
      say('pdf.pages.' + (slides ? 'doneSlides' : 'done') + (count < total ? 'Cut' : ''), { n: count, total, name });
      return true;
    } catch (e) {
      console.warn('[PdfPages] pages non posées', e);
      say('pdf.status.unreadable', { name }, true);
      return false;
    } finally {
      doc.destroy();
    }
  }

  return { openPicker, dropFile, insertFile, shotOf, wordsOf, singlePages, keyOf, canInsert, MAX_PAGES };
})();
