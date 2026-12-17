// Suite "pptxImport" - l'IMPORT PowerPoint (js/pptx-import.js) : un fichier .pptx devient le HTML d'une NOUVELLE présentation (demande du 22/10, carte « Import PowerPoint », 6e lot de la parité PowerPoint),
// lu ici dans le VRAI éditeur quand le cas le demande (Editor.setHTML puis Editor.getHTML : ce qu'il garde est ce que la personne voit). Le geste complet (ligne « Importer un PowerPoint… » du menu « + », vrai
// sélecteur de fichier, question « Modifications non enregistrées », fenêtre de ce qui n'a pas été repris, messages d'état) est à la vraie souris dans dev-tests/verify-pptx-import-mouse.mjs (groupe
// Node « pptxImportMouse »).
//
// Les fichiers de l'essai sont ÉCRITS ICI, partie par partie (un paquet OPC : JSZip, du XML comme PowerPoint l'écrit : thème, masque, mise en page, diapositives, notes, images) : chaque cas dit ce que son fichier
// contient et ce que l'import doit en faire, sans fichier binaire dans le dépôt. Ce que les cas vérifient :
//  - le fichier : la page de l'éditeur (16:9, 4:3, portrait, une page trop grande ramenée à la plus grande que l'éditeur accepte), une diapositive par saut de page, un fichier refusé (pas un zip, un zip sans
//    présentation, un ancien .ppt, une présentation sans diapositive, un fichier trop gros) avec son code d'erreur ; rien d'autre ne fait échouer l'import ;
//  - les objets : un texte posé, une forme (rotation, fond, trait, forme libre gardée (lot 4b), ou rectangle comptée quand elle ne tient pas dans un nom ; toute forme de la norme reprise telle quelle, réglages compris, son cadre couvrant tout ce qu'elle dessine, lot 4a), un trait ou une flèche (bouts, retournement, connecteur coudé compté), une image (rognée, retournée, étirée aux proportions de
//    sa boîte, au pixel près), un groupe (ses enfants à leur place), un rectangle trop mince (un trait) ;
//  - l'héritage : un espace réservé prend sa place, sa taille, sa couleur, son alignement et ses puces de la mise en page puis du masque ; les couleurs du thème et leurs retouches ; l'inversion des couleurs du masque ; le thème du fichier (nom, fond, texte, titres, six accents, polices), devenu celui de la présentation importée, avec le fond que chaque diapositive écrit ou non et l'aller-retour de l'export ;
//  - le texte : gras, italique, souligné, barré, exposant, couleur, SURLIGNAGE, taille, lien, numéro de diapositive, alignement, puces et numérotations imbriquées, retour à la ligne, tabulation, majuscules ;
//    l'interligne, les espaces avant et après et les retraits d'un paragraphe, repris comme « Paragraphe… » (js/paragraph-format.js) les règle (chantier 2 de « Import PowerPoint sans perte » : 2a l'interligne et les espaces,
//    2b les retraits), de leur héritage (paragraphe, forme, mise en page, masque), à l'échelle de la page ;
//  - la diapositive : son fond (uni, hérité, dégradé en couleur moyenne, image derrière le texte), ses notes, sa transition (sens, durée, effet inconnu compté), le décor du masque et de la mise en page recopié DERRIÈRE
//    le texte (sauf là où le fichier le masque), les espaces réservés du masque jamais recopiés ;
//  - le texte tel que l'éditeur le pose : réduit pour tenir dans sa boîte, boîte descendue pour un texte en bas, tableaux dans le texte de la diapositive à leur place au point près (marges de la page, lignes
//    vides), plusieurs tableaux (le moins partagé est rangé à la place des autres et compté) ;
//  - le rapport : chaque genre d'objet qui n'arrive pas tel quel est compté (animations, graphiques, schémas, objets incorporés, vidéos, tracés, équations, commentaires, images illisibles, formes, connecteurs, dégradés,
//    transitions, liens vers une diapositive, diapositives masquées, objets du masque, diapositives en trop) ; puis, demande du 22/10 « Import PowerPoint sans perte », chantier 1 « le compte rendu dit tout »,
//    chaque chose que le fichier demande et que l'éditeur ne sait pas encore faire (tabulations, sens d'écriture, colonnes, vertical, espacement des caractères, petites capitales,
//    ombre ou contour des lettres, dégradé, souligné, polices absentes, puces, liste de tirets illisible, pointes spéciales, ombre, lueur, reflet, relief, motif, image en fond, objet masqué, liens et textes
//    alternatifs, images en forme ou réglées, fonds de case et de diapositive en motif, minutage, sections) : un fichier par famille dont le rapport est EXACTEMENT ce que son seul objet demande, un cas « rien à
//    dire » (ce que l'éditeur fait lui-même ne donne aucune ligne), un cas « une fois » (un objet n'est compté qu'une fois, quel que soit le nombre de passes), un fichier qui demande tout, les lignes dans les deux langues ;
//  - l'aller-retour : une présentation écrite par l'export PowerPoint de l'éditeur (js/pptx-export.js) puis importée redonne les mêmes cadres, formes, traits, fond, notes et transition.
(function () {
  const cases = [];
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const result = bad => ({ pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' });
  const add = (id, description, run) => cases.push({ id, description, run });
  const near = (a, b, tolerance = 0.6) => typeof a === 'number' && Math.abs(a - b) <= tolerance;
  // Une série de contrôles : `expect(label, condition, detail)`, les écarts sont dits un par un.
  const checker = () => {
    const bad = [];
    return { bad, expect: (label, condition, detail) => { if (!condition) bad.push(label + (detail === undefined ? '' : ' : ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)))); } };
  };
  const failure = async (fn) => { try { await fn(); return null; } catch (e) { return e; } };
  const ready = () => ExportEngines.ensure('pptxImport');

  // --- Le paquet : ce que PowerPoint écrit, en plus court ---------------------------------------------------------------------------------------------------------------------------
  const A_NS = 'http://schemas.openxmlformats.org/drawingml/2006/main';
  const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const P_NS = 'http://schemas.openxmlformats.org/presentationml/2006/main';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  const NS = `xmlns:a="${A_NS}" xmlns:r="${R_NS}" xmlns:p="${P_NS}"`;
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const emu = pt => Math.round(pt * 12700);
  const esc = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const tree = shapes => `<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${shapes}</p:spTree>`;
  const rels = list => `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(r => `<Relationship Id="${r.id}" Type="${REL}${r.type}" Target="${esc(r.target)}"${r.external ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`;
  const COLORS = { dk1: '000000', lt1: 'FFFFFF', dk2: '44546A', lt2: 'E7E6E6', accent1: '4472C4', accent2: 'ED7D31', accent3: 'A5A5A5', accent4: 'FFC000', accent5: '5B9BD5', accent6: '70AD47', hlink: '0563C1', folHlink: '954F72' };
  const CLR_MAP = 'bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"';
  // `lines` : { 1: { attrs, inner }, 2: ..., 3: ... }, ce que les trois styles de trait du thème ont de plus (un bout `attrs: ' cap="rnd"'`, un tiret `inner: '<a:prstDash val="sysDash"/>'`).
  // `fonts` : { major, minor }, les polices des titres et du texte du thème (Calibri Light et Calibri par défaut).
  const themeXml = (colors, effects = '<a:effectStyle><a:effectLst/></a:effectStyle>', lines = {}, fonts = {}) => {
    const c = Object.assign({}, COLORS, colors);
    const phLine = (w, i) => `<a:ln w="${w}"${(lines[i] || {}).attrs || ''}><a:solidFill><a:schemeClr val="phClr"/></a:solidFill>${(lines[i] || {}).inner || ''}</a:ln>`;
    const phFill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
    return `${HEAD}<a:theme xmlns:a="${A_NS}" name="Essai"><a:themeElements><a:clrScheme name="Essai">${Object.keys(c).map(k => `<a:${k}><a:srgbClr val="${c[k]}"/></a:${k}>`).join('')}</a:clrScheme>`
      + `<a:fontScheme name="Essai"><a:majorFont><a:latin typeface="${esc(fonts.major || 'Calibri Light')}"/></a:majorFont><a:minorFont><a:latin typeface="${esc(fonts.minor || 'Calibri')}"/></a:minorFont></a:fontScheme>`
      + `<a:fmtScheme name="Essai"><a:fillStyleLst>${phFill}${phFill}${phFill}</a:fillStyleLst><a:lnStyleLst>${phLine(9525, 1)}${phLine(25400, 2)}${phLine(38100, 3)}</a:lnStyleLst><a:effectStyleLst>${effects}</a:effectStyleLst><a:bgFillStyleLst>${phFill}${phFill}${phFill}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
  };
  const masterXml = m => `${HEAD}<p:sldMaster ${NS}><p:cSld>${m.bg || ''}${tree(m.shapes || '')}</p:cSld><p:clrMap ${m.clrMap || CLR_MAP}/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>`
    + `<p:txStyles><p:titleStyle>${m.title || ''}</p:titleStyle><p:bodyStyle>${m.body || ''}</p:bodyStyle><p:otherStyle>${m.other || ''}</p:otherStyle></p:txStyles></p:sldMaster>`;
  const layoutXml = l => `${HEAD}<p:sldLayout ${NS}${l.showMasterSp === false ? ' showMasterSp="0"' : ''}><p:cSld${l.name ? ` name="${esc(l.name)}"` : ''}>${l.bg || ''}${tree(l.shapes || '')}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
  const slideXml = s => `${HEAD}<p:sld ${NS}${s.show === false ? ' show="0"' : ''}${s.showMasterSp === false ? ' showMasterSp="0"' : ''}><p:cSld>${s.bg || ''}${tree(s.shapes || '')}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>${s.transition || ''}${s.timing || ''}</p:sld>`;
  const notesXml = lines => `${HEAD}<p:notes ${NS}><p:cSld>${tree('<p:sp><p:nvSpPr><p:cNvPr id="2" name="Image de la diapositive"/><p:cNvSpPr/><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp>'
    + `<p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes"/><p:cNvSpPr/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${lines.map(l => `<a:p><a:r><a:rPr lang="fr-FR"/><a:t>${esc(l)}</a:t></a:r></a:p>`).join('')}</p:txBody></p:sp>`)}</p:cSld></p:notes>`;
  // Le fichier : `size` (points), `slides` ({ shapes, bg, notes (lignes), transition, timing, show, showMasterSp, rels (liens de la diapositive : { id, type, target, external }) }), `master` et `layout` ({ shapes, bg,
  // clrMap, title, body, other, showMasterSp, rels }), `colors` (le thème), `effects` (ses styles d'effet : le deuxième est l'`effectRef idx="2"` d'un objet), `media` ({ nom: base64 }), `defaultText` (le style par défaut
  // de la présentation), `presentationExt` (la fin de la présentation : ses sections), `parts` (d'autres parties du paquet : { chemin: texte }), `themeLines` (le tiret et le bout des styles de trait du thème), `fonts` (les polices des titres et du texte du thème : { major, minor }), `presentationRels` (d'autres relations de la présentation : les auteurs des commentaires).
  async function pptx({ size = [960, 540], slides = [{}], master = {}, layout = {}, colors, effects, media = {}, defaultText = '', presentationExt = '', parts = {}, themeLines, fonts, presentationRels = [] } = {}) {
    await ExportCommon.ensureJsZipLoaded();
    const zip = new JSZip();
    const put = (name, text) => zip.file(name, text);
    put('[Content_Types].xml', `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="emf" ContentType="image/x-emf"/></Types>`);
    put('_rels/.rels', rels([{ id: 'rId1', type: 'officeDocument', target: 'ppt/presentation.xml' }]));
    put('ppt/presentation.xml', `${HEAD}<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slides.map((s, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${emu(size[0])}" cy="${emu(size[1])}"/><p:notesSz cx="6858000" cy="9144000"/>${defaultText}${presentationExt}</p:presentation>`);
    put('ppt/_rels/presentation.xml.rels', rels([{ id: 'rId1', type: 'slideMaster', target: 'slideMasters/slideMaster1.xml' }].concat(slides.map((s, i) => ({ id: `rId${i + 2}`, type: 'slide', target: `slides/slide${i + 1}.xml` }))).concat(presentationRels)));
    put('ppt/slideMasters/slideMaster1.xml', masterXml(master));
    put('ppt/slideMasters/_rels/slideMaster1.xml.rels', rels([{ id: 'rId1', type: 'slideLayout', target: '../slideLayouts/slideLayout1.xml' }, { id: 'rId2', type: 'theme', target: '../theme/theme1.xml' }].concat(master.rels || [])));
    put('ppt/slideLayouts/slideLayout1.xml', layoutXml(layout));
    put('ppt/slideLayouts/_rels/slideLayout1.xml.rels', rels([{ id: 'rId1', type: 'slideMaster', target: '../slideMasters/slideMaster1.xml' }].concat(layout.rels || [])));
    put('ppt/theme/theme1.xml', themeXml(colors, effects, themeLines, fonts));
    slides.forEach((s, i) => {
      const list = [{ id: 'rId1', type: 'slideLayout', target: '../slideLayouts/slideLayout1.xml' }].concat(s.rels || []);
      if (s.notes) {
        list.push({ id: 'rId90', type: 'notesSlide', target: `../notesSlides/notesSlide${i + 1}.xml` });
        put(`ppt/notesSlides/notesSlide${i + 1}.xml`, notesXml(s.notes));
      }
      put(`ppt/slides/slide${i + 1}.xml`, slideXml(s));
      put(`ppt/slides/_rels/slide${i + 1}.xml.rels`, rels(list));
    });
    Object.keys(media).forEach(name => zip.file('ppt/media/' + name, media[name], { base64: true }));
    Object.keys(parts).forEach(name => put(name, parts[name]));
    return zip.generateAsync({ type: 'arraybuffer' });
  }
  const IMAGE_REL = (id, name) => ({ id, type: 'image', target: `../media/${name}` });
  // Les objets d'une diapositive.
  const xfrm = (x, y, w, h, attrs = '', tag = 'a:xfrm') => `<${tag}${attrs ? ' ' + attrs : ''}><a:off x="${emu(x)}" y="${emu(y)}"/><a:ext cx="${emu(w)}" cy="${emu(h)}"/></${tag}>`;
  const solid = hex => `<a:solidFill><a:srgbClr val="${hex}"/></a:solidFill>`;
  const scheme = (name, mods = '') => `<a:solidFill><a:schemeClr val="${name}">${mods}</a:schemeClr></a:solidFill>`;
  const ln = (widthPt, fill = solid('000000'), ends = '') => `<a:ln w="${emu(widthPt)}">${fill}${ends}</a:ln>`;
  const run = (text, attrs = '', inner = '') => `<a:r><a:rPr lang="fr-FR"${attrs ? ' ' + attrs : ''}>${inner}</a:rPr><a:t>${esc(text)}</a:t></a:r>`;
  const para = (content, props = '', inner = '') => `<a:p>${props || inner ? `<a:pPr${props ? ' ' + props : ''}>${inner}</a:pPr>` : ''}${content}</a:p>`;
  // `cnv` / `cnvInner` : les attributs (hidden="1", descr="...") et les enfants (un lien) des propriétés de l'objet ; `effects` : ce qui suit son trait dans `p:spPr` (ombre, lueur, relief).
  const cNvPr = (id, name, cnv = '', cnvInner = '') => `<p:cNvPr id="${id}" name="${esc(name)}"${cnv ? ' ' + cnv : ''}${cnvInner ? `>${cnvInner}</p:cNvPr>` : '/>'}`;
  function sp({ id = 2, name = 'Objet', x, y, w, h, prst = 'rect', geom = '', fill = '', line = '', effects = '', xf = '', ph = '', txBox = false, body = '', bodyXml = '', lst = '', text = '', style = '', cnv = '', cnvInner = '' } = {}) {
    const geometry = geom || (prst ? `<a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom>` : '');
    return `<p:sp><p:nvSpPr>${cNvPr(id, name, cnv, cnvInner)}<p:cNvSpPr${txBox ? ' txBox="1"' : ''}/><p:nvPr>${ph}</p:nvPr></p:nvSpPr><p:spPr>${x === undefined ? '' : xfrm(x, y, w, h, xf)}${geometry}${fill}${line}${effects}</p:spPr>${style}`
      + `<p:txBody><a:bodyPr${body ? ' ' + body : ''}>${bodyXml}</a:bodyPr>${lst ? `<a:lstStyle>${lst}</a:lstStyle>` : '<a:lstStyle/>'}${text || '<a:p><a:endParaRPr lang="fr-FR"/></a:p>'}</p:txBody></p:sp>`;
  }
  const textBox = (x, y, w, h, text, extra = {}) => sp(Object.assign({ name: 'Zone de texte', x, y, w, h, txBox: true, fill: '<a:noFill/>', text }, extra));
  const cxn = ({ id = 3, name = 'Connecteur', x, y, w, h, xf = '', prst = 'straightConnector1', adj = '', line = ln(1), effects = '', cnv = '', cnvInner = '' } = {}) =>
    `<p:cxnSp><p:nvCxnSpPr>${cNvPr(id, name, cnv, cnvInner)}<p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>${xfrm(x, y, w, h, xf)}<a:prstGeom prst="${prst}"><a:avLst>${adj}</a:avLst></a:prstGeom>${line}${effects}</p:spPr></p:cxnSp>`;
  // `geom` : la forme de l'image (un rectangle, sauf rognage en forme) ; `spPrInner` : sa bordure et ses effets ; `cnvInner` : son lien.
  const pic = ({ id = 4, name = 'Image', x, y, w, h, rid = 'rId2', xf = '', crop = '', blip = '', descr = '', nvPr = '', geom = '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>', spPrInner = '', cnvInner = '' } = {}) =>
    `<p:pic><p:nvPicPr>${cNvPr(id, name, `descr="${esc(descr)}"`, cnvInner)}<p:cNvPicPr/><p:nvPr>${nvPr}</p:nvPr></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}">${blip}</a:blip>${crop}<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(x, y, w, h, xf)}${geom}${spPrInner}</p:spPr></p:pic>`;
  const grp = ({ id = 5, x, y, w, h, cx, cy, cw, ch, xf = '', children } = {}) =>
    `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${id}" name="Groupe"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm${xf ? ' ' + xf : ''}><a:off x="${emu(x)}" y="${emu(y)}"/><a:ext cx="${emu(w)}" cy="${emu(h)}"/><a:chOff x="${emu(cx)}" y="${emu(cy)}"/><a:chExt cx="${emu(cw)}" cy="${emu(ch)}"/></a:xfrm></p:grpSpPr>${children}</p:grpSp>`;
  // Un tableau : `cols` (largeurs, points), `rows` ([{ h, cells: [{ text, span, rowSpan, hMerge, vMerge, fill, anchor, attrs, paras (les paragraphes de la case, écrits tels quels) }] }]).
  // `fillXml` : le fond de la case écrit tel quel (un dégradé, un motif) ; `vert` : le sens du texte (vert270...).
  const cell = (c) => `<a:tc${c.span > 1 ? ` gridSpan="${c.span}"` : ''}${c.rowSpan > 1 ? ` rowSpan="${c.rowSpan}"` : ''}${c.hMerge ? ' hMerge="1"' : ''}${c.vMerge ? ' vMerge="1"' : ''}><a:txBody><a:bodyPr/><a:lstStyle/>${c.paras || para(c.text ? run(c.text, c.attrs || 'sz="1200"') : '')}</a:txBody><a:tcPr${c.anchor ? ` anchor="${c.anchor}"` : ''}${c.vert ? ` vert="${c.vert}"` : ''}>${c.fillXml || (c.fill ? solid(c.fill) : '')}</a:tcPr></a:tc>`;
  const table = ({ id = 6, x, y, cols, rows, flags = '', style = '' } = {}) => {
    const w = cols.reduce((a, b) => a + b, 0);
    const h = rows.reduce((a, row) => a + row.h, 0);
    return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Tableau"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>${xfrm(x, y, w, h, '', 'p:xfrm')}`
      + `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr${flags ? ' ' + flags : ''}>${style}</a:tblPr><a:tblGrid>${cols.map(c => `<a:gridCol w="${emu(c)}"/>`).join('')}</a:tblGrid>`
      + `${rows.map(row => `<a:tr h="${emu(row.h)}">${row.cells.map(cell).join('')}</a:tr>`).join('')}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
  };
  // Une image de l'essai : `w` x `h` points, peinte par `paint(g)` (canvas), en base64.
  const png = (w, h, paint) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    paint(canvas.getContext('2d'));
    return canvas.toDataURL('image/png').split(',')[1];
  };
  // Rouge à gauche, bleu à droite : de quoi voir un rognage ou un retournement aux pixels.
  const TWO_TONE = () => png(40, 20, (g) => { g.fillStyle = '#ff0000'; g.fillRect(0, 0, 20, 20); g.fillStyle = '#0000ff'; g.fillRect(20, 0, 20, 20); });

  // --- Ce que l'import a écrit, lu comme l'éditeur le lit -------------------------------------------------------------------------------------------------------------------------
  const body = html => new DOMParser().parseFromString('<body>' + html + '</body>', 'text/html').body;
  // Les diapositives du texte importé : pour chacune son repère (ce qu'en lit SlideProps), ses cadres (ce qu'en lit FreeFrame, avec leur texte), ses tableaux et le reste de son texte.
  function slidesOf(html) {
    const slides = [{ props: null, frames: [], tables: [], tableFrames: [], flow: [] }];
    Array.from(body(html).children).forEach((el) => {
      if (el.classList.contains('page-break-marker')) { slides.push({ props: null, frames: [], tables: [], tableFrames: [], flow: [] }); return; }
      const slide = slides[slides.length - 1];
      if (el.classList.contains('pp-slide-props')) slide.props = SlideProps.attrsOf(el);
      else if (el.classList.contains('pp-free-frame')) {
        const inner = el.querySelector('.pp-free-frame-content');
        const found = Object.assign(FreeFrame.measuresOf(el), { el, text: inner ? inner.textContent : '', inner: inner ? inner.innerHTML : '' });
        // Un tableau est posé dans un cadre libre (lot 10e) : il se lit ici comme un tableau, avec son cadre à part, et ne compte pas parmi les cadres de texte.
        const table = inner && inner.firstElementChild && inner.firstElementChild.tagName === 'TABLE' ? inner.firstElementChild : null;
        if (table) { slide.tables.push(table); slide.tableFrames.push(found); } else slide.frames.push(found);
      } else slide.flow.push(el);
    });
    return slides;
  }
  const only = frames => frames.filter(frame => frame.layer !== 'behind');
  const behind = frames => frames.filter(frame => frame.layer === 'behind');
  const run1 = async (options) => { await ready(); return PptxImport.fromBuffer(await pptx(options)); };
  const reportOf = r => Object.fromEntries(r.report.map(item => [item.key, item.n]));
  // Ce que l'éditeur fait du texte importé : la page du fichier, puis le texte.
  async function inEditor(h, imported) {
    await h.resetEditor();
    // La feuille de la page (largeur du papier, marges) n'existe que sous `a4-preview`, que resetEditor() retire (README, piège de la classe).
    document.getElementById('editor-container').classList.add('a4-preview');
    PageLayout.setMarginsMm(Object.assign({}, imported.page));
    Editor.setHTML(imported.html, null);
    await sleep(600);
    return Editor.getHTML();
  }
  // Un pixel d'une image (adresse de données) : [r, v, b, a].
  async function pixel(data, x, y) {
    const img = await ImageIo.load(data);
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const g = canvas.getContext('2d');
    g.drawImage(img, 0, 0);
    return Array.from(g.getImageData(x, y, 1, 1).data);
  }
  const imageSize = async (data) => { const img = await ImageIo.load(data); return { w: img.naturalWidth, h: img.naturalHeight }; };
  const dataOf = frame => (frame.el.querySelector('img') || { getAttribute: () => null }).getAttribute('src');
  const sameColor = (got, want, tolerance = 6) => got && want.every((c, i) => Math.abs(got[i] - c) <= tolerance);

  // --- Le fichier ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  add('pptx_import_a_file_becomes_slides_one_per_page_break',
    'Un fichier de trois diapositives 16:9 devient trois diapositives séparées par des sauts de page, sur la page libre de 960 x 540 points de l\'éditeur (190,5 x 338,7 mm), un texte posé à sa place au point près',
    async () => {
      const r = await run1({ slides: [{ shapes: textBox(100, 80, 300, 60, para(run('Bonjour', 'sz="2000"'))) }, { shapes: '' }, { shapes: textBox(20, 30, 200, 40, para(run('Trois', 'sz="2000"'))) }] });
      const { bad, expect } = checker();
      expect('trois diapositives', r.slideCount === 3, r.slideCount);
      expect('la page : paysage, format libre 190.5x338.7 (16:9)', r.page.orientation === 'landscape' && r.page.format === PageLayout.SLIDE_FORMAT, r.page);
      const slides = slidesOf(r.html);
      expect('trois diapositives dans le texte, séparées par deux sauts de page', slides.length === 3 && (r.html.match(/page-break-marker/g) || []).length === 2, slides.length);
      const text = slides[0].frames[0];
      // Les marges intérieures de PowerPoint sont celles d'un cadre (rien à compenser) ; le cadre est descendu de l'écart de première ligne de base (firstLineShift : 20 pt à 100 % = 1,11 pt).
      expect('le texte posé : x 100, y 80 + 1,11 (la ligne de base de PowerPoint), largeur 300, hauteur 60',
        !!text && near(text.x, 100) && near(text.y, 81.11, 0.1) && near(text.w, 300) && near(text.h, 60) && /Bonjour/.test(text.text), text && { x: text.x, y: text.y, w: text.w, h: text.h });
      expect('le texte est à la taille du fichier (20 pt)', /font-size: 20pt/.test(text ? text.inner : ''), text && text.inner);
      expect('la deuxième diapositive, sans objet, n\'a aucun cadre', slides[1].frames.length === 0);
      expect('la troisième garde son texte', slides[2].frames.length === 1 && /Trois/.test(slides[2].frames[0].text));
      expect('rien à dire dans le rapport', r.report.length === 0, r.report);
      return result(bad);
    });

  add('pptx_import_page_formats_four_three_portrait_and_too_large',
    'La page suit la taille des diapositives : 4:3 (720 x 540 pt), portrait, et une page plus grande que l\'éditeur n\'en accepte est ramenée à la plus grande, le contenu à l\'échelle',
    async () => {
      const { bad, expect } = checker();
      const four = await run1({ size: [720, 540], slides: [{ shapes: textBox(72, 54, 200, 40, para(run('Quatre tiers', 'sz="2000"'))) }] });
      expect('4:3 : paysage, 190.5x254', four.page.orientation === 'landscape' && four.page.format === '190.5x254', four.page);
      const f = slidesOf(four.html)[0].frames[0];
      expect('4:3 : le texte reste à ses 72 x 54 points (54 + 1,11 : la ligne de base de PowerPoint)', f && near(f.x, 72) && near(f.y, 55.11, 0.1) && near(f.w, 200), f && { x: f.x, y: f.y, w: f.w });
      const portrait = await run1({ size: [540, 960], slides: [{ shapes: '' }] });
      expect('portrait : le sens est portrait, la page 190.5x338.7', portrait.page.orientation === 'portrait' && portrait.page.format === '190.5x338.7', portrait.page);
      // 40 pouces x 22,5 pouces : 2 880 x 1 620 points, bien au delà des 558,8 mm (1 584 points) que l'éditeur accepte au plus.
      const big = await run1({ size: [2880, 1620], slides: [{ shapes: sp({ x: 288, y: 162, w: 1440, h: 200, fill: solid('FFC000'), text: para(run('Grande page', 'sz="4000"')) }) }] });
      const size = PageLayout.pageSizePtFor(big.page.orientation, big.page.format);
      expect('page trop grande : le grand côté est ramené au plus grand que l\'éditeur accepte (558,8 mm), l\'autre le suit : les proportions 16:9 sont gardées (pas un carré)',
        near(size.width, 1584, 1) && near(size.height / size.width, 9 / 16, 0.004), { size, format: big.page.format });
      const g = slidesOf(big.html)[0].frames[0];
      const k = size.width / 2880;
      expect('page trop grande : la boîte est à l\'échelle de la page (x 288 → 288 k, largeur 1 440 → 1 440 k)', g && near(g.x, 288 * k, 1) && near(g.w, 1440 * k, 1.5), g && { x: g.x, w: g.w, k });
      expect('page trop grande : le texte est à l\'échelle (40 pt → 40 k)', g && new RegExp('font-size: ' + (Math.round(40 * k * 100) / 100) + 'pt').test(g.inner), g && g.inner);
      return result(bad);
    });

  add('pptx_import_refused_files_have_their_error_code',
    'Un fichier qui n\'est pas une présentation est refusé avec son code : pas un zip (unreadable), un zip sans présentation (unreadable), un ancien .ppt (legacy), sans diapositive (empty), trop gros (tooBig) ; un objet illisible n\'en est pas un',
    async () => {
      await ready();
      const { bad, expect } = checker();
      const codeOf = async (buffer) => { const e = await failure(() => PptxImport.fromBuffer(buffer)); return e ? e.code : 'aucune erreur'; };
      expect('un texte : unreadable', (await codeOf(new TextEncoder().encode('Bonjour, ceci n\'est pas un zip').buffer)) === 'unreadable');
      await ExportCommon.ensureJsZipLoaded();
      const empty = new JSZip();
      empty.file('lisez-moi.txt', 'rien');
      expect('un zip sans présentation : unreadable', (await codeOf(await empty.generateAsync({ type: 'arraybuffer' }))) === 'unreadable');
      const legacy = new Uint8Array(2048);
      legacy.set([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]);
      expect('un fichier d\'avant 2007 (ou protégé par un mot de passe) : legacy', (await codeOf(legacy.buffer)) === 'legacy');
      expect('une présentation sans diapositive : empty', (await codeOf(await pptx({ slides: [] }))) === 'empty');
      const e = await failure(() => PptxImport.fromFile({ size: PptxImport.MAX_FILE_BYTES + 1, arrayBuffer: async () => new ArrayBuffer(0) }));
      expect('trop gros : tooBig, avec la taille et la limite', !!e && e.code === 'tooBig' && e.size === PptxImport.MAX_FILE_BYTES + 1 && e.max === PptxImport.MAX_FILE_BYTES, e && { code: e.code, size: e.size, max: e.max });
      const unreadable = await failure(() => PptxImport.fromFile({ size: 10, arrayBuffer: async () => { throw new Error('disque'); } }));
      expect('un fichier qui ne se lit pas : unreadable', !!unreadable && unreadable.code === 'unreadable', unreadable && unreadable.code);
      // Une diapositive dont le XML est cassé ne fait pas échouer l'import : elle est comptée, les autres arrivent.
      const zip = await JSZip.loadAsync(await pptx({ slides: [{ shapes: textBox(10, 10, 200, 40, para(run('Reste', 'sz="2000"'))) }, { shapes: '' }] }));
      zip.file('ppt/slides/slide2.xml', '<p:sld><oups');
      const r = await PptxImport.fromBuffer(await zip.generateAsync({ type: 'arraybuffer' }));
      expect('une diapositive illisible : comptée, les deux diapositives arrivent', r.slideCount === 2 && reportOf(r).unreadable === 1 && slidesOf(r.html)[0].frames.length === 1, r);
      return result(bad);
    });

  // Point sécurité du 06/11 : la mesure de ce que le paquet pèse une fois défait est maintenant partagée avec l'import Excel (ExportCommon.zipUnpackedBytes) ; ce cas garde le chemin déplacé.
  add('pptx_import_a_package_unpacking_to_a_bomb_is_refused_by_its_directory',
    'Une présentation dont le répertoire zip annonce plus que MAX_UNPACKED_BYTES une fois défaite est refusée (tooBig, avec la taille annoncée et la limite) avant toute lecture ; la même présentation honnête s\'importe',
    async () => {
      await ready();
      const { bad, expect } = checker();
      const honest = await pptx({ slides: [{ shapes: textBox(10, 10, 200, 40, para(run('Reste', 'sz="2000"'))) }] });
      const view = new Uint8Array(honest);
      const forged = new Uint8Array(view);
      const dv = new DataView(forged.buffer);
      let end = forged.length - 22;
      while (end >= 0 && dv.getUint32(end, true) !== 0x06054b50) end -= 1;
      const directory = dv.getUint32(end + 16, true);
      expect('le répertoire central est trouvé', end >= 0 && dv.getUint32(directory, true) === 0x02014b50);
      dv.setUint32(directory + 24, PptxImport.MAX_UNPACKED_BYTES + 1, true);
      const e = await failure(() => PptxImport.fromBuffer(forged.buffer));
      expect('annonce trop lourde : tooBig, taille annoncée au-dessus de la limite', !!e && e.code === 'tooBig' && e.size > PptxImport.MAX_UNPACKED_BYTES && e.max === PptxImport.MAX_UNPACKED_BYTES, e && { code: e.code, size: e.size, max: e.max });
      const ok = await PptxImport.fromBuffer(honest);
      expect('la présentation honnête s\'importe : une diapositive', ok.slideCount === 1, ok.slideCount);
      return result(bad);
    });

  // --- L'héritage : la place, le style et les puces d'un espace réservé -------------------------------------------------------------------------------------------------------------------
  add('pptx_import_placeholders_inherit_place_style_and_bullets',
    'Un titre et un texte sans position ni style prennent leur place, leur taille, leur gras, leur couleur du thème, leur alignement et leurs puces de la mise en page puis du masque ; les niveaux de puces sont emboîtés',
    async () => {
      const masterShapes = sp({ id: 2, name: 'Titre', x: 50, y: 30, w: 860, h: 70, ph: '<p:ph type="title"/>', prst: '', text: para(run('Cliquez pour modifier le titre')) })
        + sp({ id: 3, name: 'Texte', x: 50, y: 130, w: 860, h: 360, ph: '<p:ph type="body" idx="1"/>', prst: '', text: para(run('Cliquez pour modifier le texte')) });
      const layoutShapes = sp({ id: 2, name: 'Texte', x: 60, y: 140, w: 840, h: 340, ph: '<p:ph type="body" idx="1"/>', prst: '', text: para(run('Texte de la mise en page')) });
      const r = await run1({
        master: {
          shapes: masterShapes,
          title: `<a:lvl1pPr algn="ctr"><a:defRPr sz="4400" b="1">${scheme('accent1')}</a:defRPr></a:lvl1pPr>`,
          body: `<a:lvl1pPr><a:buChar char="•"/><a:defRPr sz="2800"/></a:lvl1pPr><a:lvl2pPr><a:buChar char="–"/><a:defRPr sz="2400"/></a:lvl2pPr>`,
        },
        layout: { shapes: layoutShapes },
        slides: [{
          shapes: sp({ id: 2, name: 'Titre 1', prst: '', ph: '<p:ph type="title"/>', text: para(run('Titre du fichier')) })
            + sp({ id: 3, name: 'Espace réservé du contenu 2', prst: '', ph: '<p:ph idx="1"/>', text: para(run('Premier')) + para(run('Sous-point'), 'lvl="1"') + para(run('Deuxième')) }),
        }],
      });
      const { bad, expect } = checker();
      const [title, content] = slidesOf(r.html)[0].frames;
      expect('deux cadres (titre, texte), pas un de plus : l\'espace réservé du masque et celui de la mise en page ne sont pas recopiés', slidesOf(r.html)[0].frames.length === 2, slidesOf(r.html)[0].frames.map(f => f.text));
      expect('le titre prend la place du masque (la mise en page n\'en a pas) : 50, 30 + 2,44 (la ligne de base de PowerPoint), 860 x 70', !!title && near(title.x, 50) && near(title.y, 32.44, 0.1) && near(title.w, 860) && near(title.h, 70), title && { x: title.x, y: title.y, w: title.w, h: title.h });
      expect('le titre : 44 pt, gras, centré, de la couleur accent1 du thème (4472c4)', !!title && /font-size: 44pt; color: #4472c4/.test(title.inner) && /<strong>/.test(title.inner) && /text-align: center/.test(title.inner), title && title.inner);
      expect('le texte prend la place de la MISE EN PAGE (60, 140 + 1,55 pour la ligne de base de PowerPoint, 840 x 340), pas celle du masque', !!content && near(content.x, 60) && near(content.y, 141.55, 0.1) && near(content.w, 840) && near(content.h, 340), content && { x: content.x, y: content.y, w: content.w, h: content.h });
      const list = content && content.el.querySelector('ul');
      expect('trois éléments de liste, dont le sous-point emboîté sous « Premier » : <ul><li>Premier<ul><li>Sous-point</li></ul></li><li>Deuxième</li></ul>',
        !!list && list.querySelectorAll(':scope > li').length === 2 && /^Premier/.test(list.children[0].textContent) && !!list.children[0].querySelector(':scope > ul > li') && /Deuxième/.test(list.children[1].textContent), content && content.inner);
      expect('les tailles viennent des niveaux du masque : 28 pt, puis 24 pt pour le sous-point', !!content && /font-size: 28pt">Premier/.test(content.inner) && /font-size: 24pt">Sous-point/.test(content.inner) && /font-size: 28pt">Deuxième/.test(content.inner), content && content.inner);
      return result(bad);
    });

  add('pptx_import_theme_colors_with_their_modifiers_and_the_inverted_color_map',
    'Les couleurs du thème (accent, texte, fond, retouches « plus sombre » et « plus clair », couleur système, nommée) deviennent des couleurs fixes ; la correspondance inversée d\'un masque sombre inverse le texte et le fond',
    async () => {
      const rect = (i, fill) => sp({ id: 10 + i, name: 'R' + i, x: 20 + 130 * i, y: 40, w: 110, h: 60, fill, text: para(run('x')) });
      const r = await run1({
        colors: { accent1: 'FF0000' },
        slides: [{
          shapes: [scheme('accent1'), scheme('accent1', '<a:lumMod val="50000"/>'), scheme('accent1', '<a:lumMod val="20000"/><a:lumOff val="80000"/>'), scheme('tx1'), scheme('bg2'),
            '<a:solidFill><a:sysClr val="windowText" lastClr="000000"/></a:solidFill>', '<a:solidFill><a:prstClr val="red"/></a:solidFill>'].map((fill, i) => rect(i, fill)).join(''),
        }],
      });
      const { bad, expect } = checker();
      const fills = slidesOf(r.html)[0].frames.map(f => f.fill);
      expect('accent1 (FF0000 dans ce thème) : ff0000 ; « plus sombre 50 % » : 800000 ; « plus clair 80 % » : ffcccc ; texte 1 : 000000 ; fond 2 : e7e6e6 ; couleur système : 000000 ; nommée « red » : ff0000',
        fills.join(',') === '#ff0000,#800000,#ffcccc,#000000,#e7e6e6,#000000,#ff0000', fills);
      // Un masque sombre : fond 1 et texte 1 sont échangés par la correspondance de couleurs.
      const dark = await run1({
        master: { clrMap: CLR_MAP.replace('bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2"', 'bg1="dk1" tx1="lt1" bg2="dk2" tx2="lt2"'), bg: '<p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>' },
        slides: [{ shapes: rect(0, scheme('tx1')) + rect(1, scheme('bg1')) }],
      });
      const d = slidesOf(dark.html)[0];
      expect('masque sombre : le fond de la diapositive est celui de « fond 1 », le noir (dk1), qui est aussi le fond du thème de la présentation : elle n\'écrit pas le sien, elle suit le thème',
        (!d.props || !d.props.bg) && !!dark.page.theme && dark.page.theme.colors.bg === '#000000' && dark.page.theme.colors.text === '#ffffff', { props: d.props, theme: dark.page.theme });
      expect('masque sombre : « texte 1 » est le blanc du thème (lt1), « fond 1 » le noir', d.frames[0].fill === '#ffffff' && d.frames[1].fill === '#000000', d.frames.map(f => f.fill));
      return result(bad);
    });

  // Le thème du fichier devient celui de la présentation (carte « thème d'un PowerPoint importé », 02/11) : js/pptx-import.js `themeOf`, lu ici dans la page et dans le vrai éditeur.
  const BG1 = '<p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>';
  const ownBg = hex => `<p:bg><p:bgPr>${solid(hex)}<a:effectLst/></p:bgPr></p:bg>`;
  const FOREST = { dk1: '1B2430', lt1: 'FDFBF7', dk2: '1B2430', lt2: 'E7E6E6', accent1: '2F6F4F', accent2: '00A3A3', accent3: 'F2A541', accent4: '9AD0F5', accent5: 'C7D3E0', accent6: 'D64545' };
  add('pptx_import_the_file_theme_becomes_the_theme_of_the_presentation',
    'Le thème du fichier (son nom, le fond et le texte par la correspondance de couleurs du masque, la couleur du premier niveau du style de titre du masque, les six accents, la police des titres et celle du texte rapprochées de celles de l\'éditeur, Roboto à défaut) devient le thème de la présentation importée, et le rapport n\'en dit plus rien ; une diapositive qui montre le fond du thème n\'écrit pas le sien, une autre l\'écrit',
    async () => {
      const r = await run1({
        colors: FOREST, fonts: { major: 'Georgia', minor: 'Segoe UI' }, master: { bg: BG1, title: `<a:lvl1pPr><a:defRPr sz="4400">${scheme('accent1')}</a:defRPr></a:lvl1pPr>` },
        slides: [{ shapes: '' }, { shapes: '', bg: ownBg('FFFFFF') }, { shapes: '', bg: ownBg('FFF2CC') }],
      });
      const { bad, expect } = checker();
      const want = { v: 1, name: 'Essai', colors: { bg: '#fdfbf7', text: '#1b2430', title: '#2f6f4f', accent1: '#2f6f4f', accent2: '#00a3a3', accent3: '#f2a541', accent4: '#9ad0f5', accent5: '#c7d3e0', accent6: '#d64545' }, fonts: { title: 'Georgia', body: 'Roboto' } };
      expect('la page porte le thème du fichier : nom « Essai », fond lt1, texte dk1, titres = accent 1 du style de titre du masque, six accents, Georgia pour les titres, Roboto pour une police que l\'éditeur n\'a pas (Segoe UI)',
        JSON.stringify(r.page.theme) === JSON.stringify(want), r.page.theme);
      expect('la page garde son sens et son format', r.page.orientation === 'landscape' && r.page.format === PageLayout.SLIDE_FORMAT, r.page);
      expect('le thème n\'est plus une ligne du rapport (fichier sans autre perte : rapport vide, aucune fenêtre)', r.report.length === 0 && !PptxImport.REPORT_KEYS.includes('theme'), r.report);
      const slides = slidesOf(r.html);
      expect('la diapositive qui montre le fond du thème (celui du masque) n\'écrit pas le sien : elle suit le thème', !slides[0].props || !slides[0].props.bg, slides[0].props);
      expect('la diapositive au fond blanc écrit son blanc : #ffffff (elle ne prend pas le fond crème du thème)', !!slides[1].props && slides[1].props.bg === '#ffffff', slides[1].props);
      expect('la diapositive au fond propre l\'écrit : #fff2cc', !!slides[2].props && slides[2].props.bg === '#fff2cc', slides[2].props);
      return result(bad);
    });
  add('pptx_import_the_title_color_falls_back_to_the_text_and_an_unreadable_theme_gives_none',
    'Sans style de titre dans le masque, la couleur des titres du thème est celle du texte ; un fichier dont le thème n\'a pas toutes ses couleurs lisibles n\'a pas de thème (la présentation d\'avant : aucune clé, aucun fond écrit sur ses diapositives blanches) ; une police du thème inconnue de l\'éditeur est Roboto',
    async () => {
      const plain = await run1({ colors: FOREST, master: { bg: BG1 }, slides: [{ shapes: '' }] });
      const { bad, expect } = checker();
      expect('pas de style de titre : titres = texte (#1b2430) ; polices Calibri (Calibri Light et Calibri)', !!plain.page.theme && plain.page.theme.colors.title === '#1b2430' && plain.page.theme.fonts.title === 'Calibri' && plain.page.theme.fonts.body === 'Calibri', plain.page.theme);
      const broken = await run1({ colors: { accent3: 'pas-une-couleur' }, slides: [{ shapes: '' }, { shapes: '', bg: ownBg('FFF2CC') }] });
      expect('une couleur du thème illisible : pas de thème, la page ne porte que son sens et son format', !('theme' in broken.page) && Object.keys(broken.page).sort().join() === 'format,orientation', broken.page);
      const slides = slidesOf(broken.html);
      expect('sans thème, la diapositive blanche n\'écrit rien et celle au fond propre l\'écrit (comme avant)', (!slides[0].props || !slides[0].props.bg) && slides[1].props && slides[1].props.bg === '#fff2cc', slides.map(s => s.props));
      return result(bad);
    });
  add('pptx_import_the_theme_of_a_dark_file_paints_the_editor_and_follows_a_theme_change',
    'Un fichier au thème sombre ouvert dans l\'éditeur : la page prend le fond du thème (PageLayout.getTheme, SlideTheme.paperOf, variable --pp-theme-bg), la diapositive qui montre ce fond n\'a pas de fond à elle, celle qui a son blanc le garde ; un autre thème posé ensuite (Thème… du menu Page) change le fond de la première et pas celui de la seconde, et un texte dont la couleur était celle du texte du thème prend celle du nouveau',
    async (h) => {
      const DARK = { dk1: '000000', lt1: 'F5F5F5', dk2: '44546A', lt2: 'E7E6E6' };
      const r = await run1({
        colors: DARK, master: { clrMap: CLR_MAP.replace('bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2"', 'bg1="dk1" tx1="lt1" bg2="dk2" tx2="lt2"'), bg: BG1 },
        slides: [{ shapes: textBox(60, 60, 400, 60, para(run('Texte clair', 'sz="2400"', solid('F5F5F5')))) }, { shapes: textBox(60, 60, 400, 60, para(run('Texte clair', 'sz="2400"', solid('F5F5F5')))), bg: ownBg('FFFFFF') }],
      });
      const { bad, expect } = checker();
      const html = await inEditor(h, r);
      try {
        const theme = PageLayout.getTheme();
        expect('l\'éditeur garde le thème du fichier : fond noir, texte f5f5f5', !!theme && theme.colors.bg === '#000000' && theme.colors.text === '#f5f5f5', theme);
        expect('la page est peinte du fond du thème : classe pp-themed, variable --pp-theme-bg et fond de la feuille',
          document.documentElement.classList.contains('pp-themed') && document.documentElement.style.getPropertyValue('--pp-theme-bg') === '#000000' && SlideTheme.paperOf(PageLayout.getTheme()) === '#000000', { cls: document.documentElement.className, bg: document.documentElement.style.getPropertyValue('--pp-theme-bg'), paper: SlideTheme.paperOf(PageLayout.getTheme()) });
        const slides = slidesOf(html);
        expect('la première diapositive n\'a pas de fond à elle, la seconde garde son blanc', (!slides[0].props || !slides[0].props.bg) && slides[1].props && slides[1].props.bg === '#ffffff', slides.map(s => s.props));
        // Un autre thème posé par le geste du menu Page : le fond qui suivait le thème le suit, celui qui était écrit reste.
        const light = JSON.parse(JSON.stringify(theme));
        light.name = 'Clair';
        light.colors.bg = '#ffffff';
        light.colors.text = '#222222';
        light.colors.title = '#222222';
        const ed = EditorCore.getEditor();
        const before = JSON.parse(JSON.stringify(PageLayout.getTheme()));
        const gesture = HistoryMarkers.begin('page');
        PageLayout.setTheme(light);
        const tr = ed.state.tr;
        SlideTheme.remap(tr, before, light);
        if (tr.docChanged) ed.view.dispatch(TrackChanges.skipTracking(tr));
        gesture.commit();
        await sleep(300);
        const after = slidesOf(Editor.getHTML());
        expect('le thème clair posé : le fond de la page est blanc, le texte clair du fichier (celui du texte de l\'ancien thème) prend le texte du nouveau',
          PageLayout.getTheme().colors.bg === '#ffffff' && document.documentElement.style.getPropertyValue('--pp-theme-bg') === '#ffffff' && /color: ?(#222222|rgb\(34, ?34, ?34\))/i.test(Editor.getHTML()), { theme: PageLayout.getTheme().colors, bg: document.documentElement.style.getPropertyValue('--pp-theme-bg'), html: Editor.getHTML().slice(0, 400) });
        expect('la seconde diapositive garde son fond écrit, la première n\'en a toujours pas', (!after[0].props || !after[0].props.bg) && after[1].props && after[1].props.bg === '#ffffff', after.map(s => s.props));
      } finally {
        PageLayout.setMarginsMm(null);
        document.documentElement.classList.remove('pp-themed');
      }
      return result(bad);
    });
  add('pptx_import_an_exported_themed_presentation_comes_back_with_its_theme',
    'Une présentation à thème écrite par l\'export PowerPoint (js/pptx-export.js) puis importée redonne son thème : nom, fond, texte, titres (le style de titre du masque suit dk2, la couleur des titres du thème, quand il y a un thème), six accents, polices ; sans thème, l\'export garde son masque d\'avant (titres en tx1) et l\'import ne trouve que les couleurs d\'origine',
    async () => {
      await ExportEngines.ensure('pptx', 'pptxImport');
      await ExportCommon.ensureJsZipLoaded();
      const theme = { v: 1, name: 'Forêt', colors: { bg: '#fdfbf7', text: '#1b2430', title: '#2f6f4f', accent1: '#2f6f4f', accent2: '#00a3a3', accent3: '#f2a541', accent4: '#9ad0f5', accent5: '#c7d3e0', accent6: '#d64545' }, fonts: { title: 'Georgia', body: 'Calibri' } };
      const html = FreeFrame.html({ x: 60, y: 60, w: 600, h: 120 }, '<p>Un texte</p>') + '<p></p>';
      const titleColorOf = async (blob) => {
        const zip = await JSZip.loadAsync(await blob.arrayBuffer());
        const found = /<p:titleStyle>[\s\S]*?<a:schemeClr val="(\w+)"/.exec(await zip.file('ppt/slideMasters/slideMaster1.xml').async('string'));
        return found ? found[1] : null;
      };
      const { bad, expect } = checker();
      try {
        await PageLayout.setMarginsMm(Object.assign({}, SlidesEntry.pageFor('presentation', null), { theme }));
        const themed = await PptxExport.fromHtml(html, { marginsPt: PageLayout.getMarginsPt(), title: 'Essai' });
        const back = await PptxImport.fromBuffer(await themed.arrayBuffer());
        expect('le style de titre du masque suit dk2 (tx2) quand la présentation a un thème', await titleColorOf(themed) === 'tx2', await titleColorOf(themed));
        expect('les couleurs reviennent comme elles sont parties : fond, texte, titres, six accents ; Georgia pour les titres, Calibri pour le texte',
          !!back.page.theme && JSON.stringify(back.page.theme.colors) === JSON.stringify(theme.colors) && back.page.theme.fonts.title === 'Georgia' && back.page.theme.fonts.body === 'Calibri', back.page.theme);
        expect('le nom du thème revient aussi (le nom du schéma de couleurs écrit par l\'export)', !!back.page.theme && back.page.theme.name === 'Forêt', back.page.theme);
        expect('rien à dire au rapport', back.report.length === 0, back.report);
        await PageLayout.setMarginsMm(SlidesEntry.pageFor('presentation', null));
        const plain = await PptxExport.fromHtml(html, { marginsPt: PageLayout.getMarginsPt(), title: 'Essai' });
        expect('sans thème : le style de titre du masque garde tx1', await titleColorOf(plain) === 'tx1', await titleColorOf(plain));
      } finally {
        PageLayout.setMarginsMm(null);
        document.documentElement.classList.remove('pp-themed');
      }
      return result(bad);
    });

  // --- Le texte --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  add('pptx_import_text_marks_highlight_links_lists_and_alignment',
    'Gras, italique, souligné, barré, exposant, couleur, taille, SURLIGNAGE, lien, majuscules, numéro de diapositive, retour à la ligne, alignement, puces (rond, carré, cases), numérotations (lettres, chiffres romains, départ) sont repris',
    async () => {
      const marks = para(
        run('Gras', 'b="1"') + run(' italique', 'i="1"') + run(' souligné', 'u="sng"') + run(' barré', 'strike="sngStrike"') + run(' exposant', 'baseline="30000"')
        + run(' rouge', 'sz="2400"', solid('C00000')) + run(' surligné', '', '<a:highlight><a:srgbClr val="FFFF00"/></a:highlight>') + run(' lien', '', '<a:hlinkClick r:id="rId2"/>') + run(' maj', 'cap="all"')
        + '<a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum"><a:rPr lang="fr-FR"/><a:t>‹#›</a:t></a:fld>' + '<a:br/>' + run('Ligne deux') + run('\tTabulé'));
      const lists = para(run('Rond'), '', '<a:buChar char="o"/>') + para(run('Carré'), '', '<a:buChar char="§"/>') + para(run('À faire'), '', '<a:buChar char="☐"/>') + para(run('Fait'), '', '<a:buChar char="☑"/>')
        + para(run('Lettre c'), '', '<a:buAutoNum type="alphaLcPeriod" startAt="3"/>') + para(run('Lettre d'), '', '<a:buAutoNum type="alphaLcPeriod" startAt="3"/>')
        + para(run('Romain'), '', '<a:buAutoNum type="romanUcPeriod"/>') + para(run('Un'), '', '<a:buAutoNum type="arabicPeriod"/>');
      const aligns = para(run('Centré'), 'algn="ctr"') + para(run('Droite'), 'algn="r"') + para(run('Justifié'), 'algn="just"');
      const r = await run1({
        slides: [{
          rels: [{ id: 'rId2', type: 'hyperlink', target: 'https://example.org/page', external: true }],
          shapes: textBox(20, 10, 900, 90, marks) + textBox(20, 110, 440, 300, lists) + textBox(480, 110, 440, 100, aligns),
        }],
      });
      const { bad, expect } = checker();
      const [markFrame, listFrame, alignFrame] = slidesOf(r.html)[0].frames;
      const mark = (frame, selector) => Array.from(frame.el.querySelectorAll(selector)).map(n => n.textContent.trim()).join('|');
      expect('gras, italique, souligné, barré, exposant', mark(markFrame, 'strong') === 'Gras' && mark(markFrame, 'em') === 'italique' && mark(markFrame, 'u') === 'souligné' && mark(markFrame, 's') === 'barré' && mark(markFrame, 'sup') === 'exposant', markFrame.inner);
      expect('couleur et taille d\'une série : « rouge » à 24 pt en #c00000', /color: #c00000/.test(markFrame.inner) && /font-size: 24pt[^"]*">\s*rouge/.test(markFrame.inner), markFrame.inner);
      expect('le surlignage est repris : « surligné » sur fond #ffff00', /background-color: #ffff00">\s*surligné/.test(markFrame.inner), markFrame.inner);
      expect('le lien : l\'adresse du fichier, sur « lien »', mark(markFrame, 'a[href="https://example.org/page"]') === 'lien', markFrame.inner);
      expect('majuscules : « maj » devient « MAJ »', /MAJ/.test(markFrame.text) && !/ maj/.test(markFrame.text), markFrame.text);
      expect('le numéro de diapositive est la pastille « # » de l\'éditeur', markFrame.el.querySelectorAll('.page-number-badge').length === 1);
      expect('un retour à la ligne est un <br>, une tabulation le nœud-tabulation de l\'éditeur (lot des tabulations)', markFrame.el.querySelectorAll('br').length === 1 && markFrame.el.querySelectorAll('span.pp-tab').length === 1, markFrame.inner);
      const kinds = Array.from(listFrame.el.querySelectorAll('ul, ol')).map(list => list.tagName.toLowerCase() + (list.getAttribute('data-bullet-style') ? ':' + list.getAttribute('data-bullet-style') : '')
        + (list.getAttribute('data-type') ? ':' + list.getAttribute('data-type') : '') + (list.getAttribute('data-number-style') ? ':' + list.getAttribute('data-number-style') : '') + (list.getAttribute('start') ? '@' + list.getAttribute('start') : ''));
      expect('les listes : rond, carré, cases, lettres à partir de c, chiffres romains, chiffres', kinds.join(' ') === 'ul:circle ul:square ul:taskList ol:alpha@3 ol:roman ol', kinds);
      const tasks = Array.from(listFrame.el.querySelectorAll('li[data-type="taskItem"]')).map(li => li.getAttribute('data-checked') + ':' + li.textContent.trim());
      expect('les cases : « À faire » non cochée, « Fait » cochée', tasks.join('|') === 'false:À faire|true:Fait', tasks);
      expect('la liste « lettres » a ses deux éléments', listFrame.el.querySelector('ol[data-number-style="alpha"]').children.length === 2);
      const align = Array.from(alignFrame.el.querySelectorAll('p')).map(p => p.style.textAlign || 'left').join(',');
      expect('alignement : centré, droite, justifié', align === 'center,right,justify', align);
      return result(bad);
    });

  // Le champ de numéro de diapositive : la pastille de numéro de l'éditeur, avec la taille, la couleur et le gras de son champ ; de l'import à la Lecture, chaque diapositive y lit son rang (demande du 11/11 : « un # vert à la place des
  // numéros de slides, pas résolu en Lecture ni au diaporama »). Les cas de la sortie seule (Lecture, diaporama, PDF, Word) sont dans le groupe slideNumber.
  const slideNumberField = (rPr = '') => `<a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum"><a:rPr lang="fr-FR"${rPr}</a:rPr><a:t>‹#›</a:t></a:fld>`;
  add('pptx_import_slide_number_field_keeps_its_look_and_reads_as_the_slide_number',
    'Le champ « numéro de diapositive » d\'un PowerPoint devient la pastille de numéro de l\'éditeur AVEC la taille (28 pt), la couleur (blanc) et le gras de son champ, que l\'éditeur garde ; dans la sortie de la présentation (Lecture, diaporama, exports) la pastille de la diapositive 1 lit 1, celle de la 2 lit 2, sans pastille verte, à la taille et à la couleur du champ ; l\'export PowerPoint la réécrit en champ',
    async (h) => {
      const sized = ' sz="2800" b="1">' + solid('FFFFFF');
      const plainField = '>';
      const r = await run1({
        slides: [
          { shapes: textBox(20, 10, 300, 60, para(run('Page ', 'sz="2800"', solid('FFFFFF')) + slideNumberField(sized))) },
          { shapes: textBox(20, 10, 300, 60, para(run('Suite ') + slideNumberField(plainField))) },
        ],
      });
      const { bad, expect } = checker();
      const [first, second] = slidesOf(r.html).map(slide => slide.frames[0]);
      expect('une pastille de numéro par diapositive', first.el.querySelectorAll('.page-number-badge').length === 1 && second.el.querySelectorAll('.page-number-badge').length === 1);
      const wrapper = first.el.querySelector('.page-number-badge').parentElement;
      expect('la pastille du champ est dans la série de son champ : 28 pt, blanc, gras', wrapper.tagName === 'SPAN' && /font-size: 28pt/.test(wrapper.getAttribute('style')) && /color: #ffffff/.test(wrapper.getAttribute('style')) && !!wrapper.closest('strong'), first.inner);
      // L'éditeur garde ce que l'import a posé : la pastille, sous sa taille, sa couleur et son gras.
      const written = await inEditor(h, r);
      const inEd = body(written).querySelector('.page-number-badge');
      const around = inEd ? inEd.parentElement.closest('span[style]') : null;
      expect('l\'éditeur garde la pastille sous sa taille, sa couleur et son gras', !!around && /font-size: 28pt/.test(around.getAttribute('style') || '') && /color: (#ffffff|rgb\(255, 255, 255\))/.test(around.getAttribute('style') || '') && !!inEd.closest('strong'), written);
      // La sortie de la présentation : le rang de la diapositive, le style du champ.
      const out = SlidesEntry.outputHtml('presentation', written, { theme: null });
      const numbers = Array.from(body(out).querySelectorAll('.page-number-badge')).map(b => b.textContent + '@' + b.getAttribute('data-slide-number'));
      expect('dans la sortie : 1 puis 2', numbers.join(' ') === '1@1 2@2', numbers);
      h.setA4Preview(true);
      const reader = await h.renderReaderMode(out);
      await sleep(300);
      const shown = Array.from(reader.querySelectorAll('.page-number-badge'));
      const css = shown.map(b => getComputedStyle(b));
      expect('à la Lecture : 1 puis 2, sans pastille verte', shown.map(b => b.textContent).join(' ') === '1 2' && css.every(c => c.backgroundColor === 'rgba(0, 0, 0, 0)' && parseFloat(c.borderTopWidth) === 0), shown.map(b => b.textContent));
      expect('à la Lecture : le numéro de la 1 est blanc et gras, à 28 pt (37,33 px)', !!css[0] && css[0].color === 'rgb(255, 255, 255)' && css[0].fontSize === '37.3333px' && Number(css[0].fontWeight) >= 600, css[0] && [css[0].color, css[0].fontSize, css[0].fontWeight]);
      h.setA4Preview(false);
      document.getElementById('reader-container').style.display = '';
      document.getElementById('editor-container').style.display = '';
      // L'export PowerPoint (`keepProps`) en refait un champ, et un aller-retour le redonne.
      await h.resetEditor();
      document.getElementById('editor-container').classList.add('a4-preview');
      PageLayout.setMarginsMm(Object.assign({}, r.page));
      try {
        const blob = await PptxExport.fromHtml(SlidesEntry.outputHtml('presentation', written, { keepProps: true, theme: null }), { marginsPt: PageLayout.getMarginsPt(), title: 'Essai' });
        const back = await PptxImport.fromBuffer(await blob.arrayBuffer());
        const again = slidesOf(back.html).map(slide => slide.frames.map(f => f.el.querySelectorAll('.page-number-badge').length).join('+'));
        expect('l\'aller-retour redonne un champ de numéro par diapositive', again.join(' ') === '1 1', again);
      } finally {
        PageLayout.setMarginsMm(null);
      }
      return result(bad);
    });

  // --- L'interligne et les espaces avant et après (« Paragraphe… », chantier 2 de « Import PowerPoint sans perte ») --------------------------------------------------------------------------
  // Les réglages de chaque paragraphe sous `root`, comme l'éditeur les lit : « Texte[interligne|avant|après] », « - » pour un réglage absent, « ∅ » pour un paragraphe sans texte.
  const settingsOf = root => Array.from(root.querySelectorAll('p')).map((p) => {
    const part = name => (p.hasAttribute(name) ? p.getAttribute(name) : '-');
    return (p.textContent.trim() || '∅') + '[' + part('data-line-height') + '|' + part('data-space-before') + '|' + part('data-space-after') + ']';
  }).join(' ');
  const lnPct = pct => `<a:lnSpc><a:spcPct val="${Math.round(pct * 1000)}"/></a:lnSpc>`;
  const lnPts = pt => `<a:lnSpc><a:spcPts val="${Math.round(pt * 100)}"/></a:lnSpc>`;
  const spcPts = (name, pt) => `<a:${name}><a:spcPts val="${Math.round(pt * 100)}"/></a:${name}>`;
  const spcPct = (name, pct) => `<a:${name}><a:spcPct val="${Math.round(pct * 1000)}"/></a:${name}>`;

  // Les espaces qui se suivent : l'éditeur lit « a   b » en « a b » (il replie les blancs à la lecture du texte) ; l'import écrit donc la première ordinaire et les suivantes insécables.
  add('pptx_import_runs_of_spaces_keep_their_width',
    'Les espaces qui se suivent dans un texte du fichier gardent leur largeur : « Un   deux » (trois espaces) est écrit avec une espace ordinaire puis des insécables et l\'éditeur garde les trois (il lisait « Un deux » : les colonnes alignées à l\'espace se décalaient de 14 à 28 pt) ; une espace seule, y compris entre deux séries de caractères, reste ordinaire',
    async (h) => {
      const r = await run1({ slides: [{ shapes: lone(para(sm('Un   deux  trois') + sm(' quatre')) + para(sm('Cinq six'))) }] });
      const { bad, expect } = checker();
      expect('l\'import écrit « Un   deux  trois » avec une espace ordinaire puis des insécables, et laisse les espaces seules', r.html.indexOf('Un   deux  trois') >= 0 && /Cinq six</.test(r.html) && />\s*quatre</.test(r.html), r.html.slice(r.html.indexOf('Un') - 20, r.html.indexOf('Un') + 120));
      const html = await inEditor(h, r);
      const paragraphs = Array.from(slidesOf(html)[0].frames[0].el.querySelectorAll('p')).map(p => p.textContent);
      expect('dans l\'éditeur, les trois espaces et les deux espaces sont là (8 + 8 signes), l\'espace seule aussi', paragraphs[0] === 'Un   deux  trois quatre' && paragraphs[1] === 'Cinq six', paragraphs.map(t => t.replace(/ /g, '·')));
      return result(bad);
    });

  // Le texte alternatif : un nom de fichier n'est pas une description (python-pptx et d'autres écrivent `descr="logo.png"`).
  add('pptx_import_a_file_name_is_not_an_alt_text',
    'Un texte alternatif qui n\'est que le nom du fichier de l\'image (« logo.png », « IMG_2043.JPG », « Capture d\'écran 2026-11-13.png ») n\'est pas repris : l\'image reste « non décrite » (le rappel de l\'export la réclame, un lecteur d\'écran ne lit pas « logo point png ») ; une vraie description, même qui parle d\'un fichier, est gardée',
    async () => {
      const r = await run1({
        media: { 'logo.png': TWO_TONE() },
        slides: [{
          rels: [IMAGE_REL('rId2', 'logo.png')],
          shapes: pic({ id: 2, name: 'Image 1', x: 20, y: 20, w: 80, h: 40, descr: 'logo.png' })
            + pic({ id: 3, name: 'Image 2', x: 120, y: 20, w: 80, h: 40, descr: 'Le logo de Rosedale' })
            + pic({ id: 4, name: 'Image 3', x: 220, y: 20, w: 80, h: 40, descr: 'IMG_2043.JPG' })
            + pic({ id: 5, name: 'Image 4', x: 320, y: 20, w: 80, h: 40, descr: 'Capture d\'écran 2026-11-13.png' })
            + pic({ id: 6, name: 'Image 5', x: 420, y: 20, w: 80, h: 40, descr: 'Le schéma du fichier plan.png, vue de dessus' }),
        }],
      });
      const { bad, expect } = checker();
      const alts = slidesOf(r.html)[0].frames.map((frame) => { const img = frame.el.querySelector('img'); return img ? img.getAttribute('alt') : null; });
      expect('les trois noms de fichier ne sont pas repris (alt vide), les deux descriptions le sont', alts.join('|') === '|Le logo de Rosedale|||Le schéma du fichier plan.png, vue de dessus', alts);
      return result(bad);
    });

  // La première ligne de base : PowerPoint pose l'interligne en plus AU-DESSUS de la ligne (la ligne de base est à une ligne moins le bas de la police), le navigateur le partage dessus et dessous. Le texte posé à la boîte du fichier
  // était donc trop haut (60 pt : 3,3 pt ; un titre à 150 % : 7 pt). Mesuré dans le vrai éditeur, en Arial (boîte des glyphes 1,117 : la mesure est refusée avec une autre police).
  add('pptx_import_text_lands_on_the_powerpoint_baseline',
    'Le texte importé tombe sur la ligne de base de PowerPoint : à 1 pt près, la première ligne de base du texte dans l\'éditeur est celle que PowerPoint dessine (la boîte du fichier + son marge haute + une ligne simple, 1,2 fois la taille fois l\'interligne, moins le bas de la police) pour 60 pt à 100 %, 20 pt à 150 %, 12 pt à 80 %, 36 pt à 50 pt exacts et un texte centré ; un fichier que l\'export de l\'éditeur a écrit (« Grist Factory ») garde ses cadres où ils sont',
    async (h) => {
      const arial = '<a:latin typeface="Arial"/>';
      const cases = [
        { label: '60 pt à 100 %', size: 60, line: lnPct(100), ppt: 1.2 },
        { label: '20 pt à 150 %', size: 20, line: lnPct(150), ppt: 1.8 },
        { label: '12 pt à 80 %', size: 12, line: lnPct(80), ppt: 0.96 },
        { label: '36 pt à 50 pt exacts', size: 36, line: lnPts(50), ppt: 50 / 36 },
        { label: '28 pt centré à 100 %', size: 28, line: lnPct(100), ppt: 1.2, anchor: 'ctr' },
      ];
      const boxY = i => 20 + i * 100;
      const shapes = cases.map((c, i) => textBox(40, boxY(i), 880, 80, para(run('Hxg', `sz="${c.size * 100}"`, arial), '', c.line), Object.assign({ id: 2 + i }, c.anchor ? { body: `anchor="${c.anchor}"` } : {}))).join('');
      const r = await run1({ slides: [{ shapes }] });
      const { bad, expect } = checker();
      const html = await inEditor(h, r);
      const frames = Array.from(document.querySelectorAll('.tiptap .pp-free-frame'));
      expect('un cadre par texte', frames.length === cases.length, frames.length);
      const zoom = EditorCore.layoutZoom(EditorCore.getEditor().view.dom);
      cases.forEach((c, i) => {
        const el = frames[i];
        if (!el) return;
        const p = el.querySelector('.pp-free-frame-content p');
        const node = p.querySelector('span').firstChild;
        const range = document.createRange();
        range.setStart(node, 0);
        range.setEnd(node, 1);
        const glyph = range.getBoundingClientRect();
        const box = glyph.height / zoom / (c.size * 96 / 72);
        const frameY = FreeFrame.measuresOf(el).y;
        const baseline = frameY + 3.6 + ((glyph.top - p.getBoundingClientRect().top) / zoom) * 0.75 + 0.905 * c.size;
        // La boîte du fichier : texte en haut, sa marge haute (3,6 pt) puis la ligne ; centré, le milieu de la boîte (80 pt de haut) puis la moitié de la ligne.
        const want = c.anchor === 'ctr'
          ? boxY(i) + 40 + c.ppt * c.size / 2 - 0.212 * c.size
          : boxY(i) + 3.6 + (c.ppt - 0.212) * c.size;
        expect(c.label + ' : la mesure se fait avec une police de 1,117 (la boîte des glyphes d\'Arial), pas ' + box.toFixed(3), near(box, 1.117, 0.07), box);
        expect(c.label + ' : la ligne de base est à ' + want.toFixed(2) + ' pt (PowerPoint), à 1 pt près', near(baseline, want, 1), { baseline: Math.round(baseline * 100) / 100, want: Math.round(want * 100) / 100, frameY });
      });
      // Un fichier de l'export de l'éditeur : ses cadres restent où l'export les a mis (sans cela, chaque aller-retour descendrait le texte).
      const appXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Grist Factory</Application></Properties>';
      const shape = textBox(40, 100, 800, 80, para(run('Titre', 'sz="6000"', arial), '', lnPct(100)), { id: 2 });
      const own = await run1({ slides: [{ shapes: shape }], parts: { 'docProps/app.xml': appXml } });
      const other = await run1({ slides: [{ shapes: shape }], parts: { 'docProps/app.xml': appXml.replace('Grist Factory', 'Microsoft Office PowerPoint') } });
      const ownY = slidesOf(own.html)[0].frames[0].y;
      const otherY = slidesOf(other.html)[0].frames[0].y;
      expect('un fichier écrit par « Grist Factory » garde son cadre à y = 100', near(ownY, 100, 0.05), ownY);
      // En marque blanche (`?marque=0`, consigne 122 de GFS) l'export ne signe rien : sa balise `Application` est VIDE. Ce fichier-là est lui aussi un fichier de l'export, il garde son cadre ; sans quoi l'aller-retour d'un fichier sans marque descendrait le texte d'un cran.
      const blank = await run1({ slides: [{ shapes: shape }], parts: { 'docProps/app.xml': appXml.replace('<Application>Grist Factory</Application>', '<Application></Application>') } });
      const blankY = slidesOf(blank.html)[0].frames[0].y;
      expect('un fichier de l\'export en marque blanche (balise `Application` vide, rien n\'est signé) garde lui aussi son cadre à y = 100', near(blankY, 100, 0.05), blankY);
      expect('le même fichier réenregistré par PowerPoint est descendu de l\'écart de ligne de base (60 pt à 100 % : 3,33 pt)', near(otherY, 103.33, 0.1), otherY);
      return result(bad);
    });

  add('pptx_import_line_spacing_and_paragraph_spaces_become_the_paragraph_settings',
    'Les trois réglages d\'interligne et d\'espaces de « Paragraphe… » viennent du fichier : interligne en pour cent (150 % = 1,758 fois la taille ; 100 %, la ligne simple de l\'éditeur = 1,172 ; 121 %, son interligne d\'origine = aucun réglage), interligne exact en points (28 pt sur du 14 pt = 2), espaces avant et après en points et en pour cent d\'une ligne (50 % de 14 pt = 8,4 pt) ; l\'espace avant le premier paragraphe et après le dernier n\'est pas posé (on pense que PowerPoint ne le pose pas : à vérifier sur un vrai fichier) ; le rapport n\'a rien à dire ; l\'éditeur garde les réglages',
    async (h) => {
      const r = await run1({
        slides: [{
          shapes: lone(
            para(sm('Un'), '', lnPct(150) + spcPts('spcBef', 20))
            + para(sm('Deux'), '', lnPts(28))
            + para(sm('Trois'), '', lnPct(100))
            + para(sm('Quatre'), '', lnPct(121.16))
            + para(sm('Cinq'), '', spcPts('spcBef', 12) + spcPct('spcAft', 50))
            + para(sm('Six'), '', spcPct('spcBef', 20) + spcPts('spcAft', 18))),
        }],
      });
      const { bad, expect } = checker();
      const want = 'Un[1.758|-|-] Deux[2|-|-] Trois[1.172|-|-] Quatre[-|-|-] Cinq[1.172|12|8.4] Six[1.172|3.36|-]';
      const frame = slidesOf(r.html)[0].frames[0];
      expect('150 % → 1,758 ; 28 pt exacts sur 14 pt → 2 ; 100 % → 1,172 ; 121 % → rien ; 12 pt avant et 50 % de ligne après (8,4 pt) ; 20 % de ligne avant (3,36 pt) ; ni les 20 pt avant le premier ni les 18 pt après le dernier', settingsOf(frame.el) === want, settingsOf(frame.el));
      expect('le style est celui que l\'éditeur écrit : interligne et remplissages en points',
        /<p data-line-height="1\.758" style="line-height: 1\.758"><span[^>]*>Un/.test(frame.inner) && /<p data-line-height="1\.172" data-space-before="12" data-space-after="8\.4" style="line-height: 1\.172; padding-top: 12pt; padding-bottom: 8\.4pt"><span[^>]*>Cinq/.test(frame.inner), frame.inner);
      expect('le rapport ne dit rien de l\'interligne ni des espaces : le fichier est repris entier', r.report.length === 0, r.report);
      // Dans l'éditeur : les réglages sont gardés au chargement, et les lignes sont aussi hautes que le réglage le dit (14 pt x 1,758 = 24,6 pt).
      const html = await inEditor(h, r);
      expect('l\'éditeur garde les réglages de chaque paragraphe', settingsOf(slidesOf(html)[0].frames[0].el) === want, settingsOf(slidesOf(html)[0].frames[0].el));
      const second = Array.from(document.querySelectorAll('.tiptap .pp-free-frame p')).find(p => p.textContent === 'Deux');
      const s = sheet();
      expect('dans l\'éditeur, « Deux » (28 pt exacts) fait 28 pt de haut, à un point près', !!second && near(heightPt(second, s), 28, 1), second && heightPt(second, s));
      return result(bad);
    });

  add('pptx_import_line_spacing_and_spaces_come_from_the_master_styles_and_the_paragraph_wins',
    'L\'interligne et les espaces suivent l\'héritage comme la taille : le titre à 90 % (1,055), un texte à 90 % avec 10 pt avant chaque paragraphe (sauf le premier), un paragraphe qui dit autre chose l\'emporte (150 %, aucun espace) ; la mise en page passe avant le masque',
    async () => {
      const master = sp({ id: 2, name: 'Titre', x: 50, y: 30, w: 860, h: 70, ph: '<p:ph type="title"/>', prst: '', text: para(run('Cliquez pour modifier le titre')) })
        + sp({ id: 3, name: 'Texte', x: 50, y: 130, w: 860, h: 360, ph: '<p:ph type="body" idx="1"/>', prst: '', text: para(run('Cliquez pour modifier le texte')) });
      const r = await run1({
        master: {
          shapes: master,
          title: `<a:lvl1pPr>${lnPct(90)}<a:defRPr sz="4000"/></a:lvl1pPr>`,
          body: `<a:lvl1pPr>${lnPct(90)}${spcPts('spcBef', 10)}<a:buNone/><a:defRPr sz="2800"/></a:lvl1pPr>`,
        },
        layout: { shapes: sp({ id: 2, name: 'Texte', x: 60, y: 140, w: 840, h: 340, ph: '<p:ph type="body" idx="1"/>', prst: '', lst: `<a:lvl1pPr>${lnPct(80)}</a:lvl1pPr>`, text: para(run('Texte de la mise en page')) }) },
        slides: [{
          shapes: sp({ id: 2, name: 'Titre 1', prst: '', ph: '<p:ph type="title"/>', text: para(run('Titre')) })
            + sp({ id: 3, name: 'Contenu 2', prst: '', ph: '<p:ph idx="1"/>', text: para(run('Un')) + para(run('Deux')) + para(run('Trois'), '', lnPct(150) + spcPts('spcBef', 0)) }),
        }],
      });
      const { bad, expect } = checker();
      const [title, content] = slidesOf(r.html)[0].frames;
      expect('le titre est à 90 % de la ligne simple : 1,055', !!title && settingsOf(title.el) === 'Titre[1.055|-|-]', title && settingsOf(title.el));
      // La mise en page du texte dit 80 % (son premier niveau) : elle passe avant le masque pour l'interligne ; les 10 pt avant viennent du masque.
      expect('le texte : l\'interligne de la mise en page (80 % = 0,938) et les 10 pt avant du masque, sauf avant le premier ; le paragraphe qui dit 150 % et 0 pt l\'emporte',
        !!content && settingsOf(content.el) === 'Un[0.938|-|-] Deux[0.938|10|-] Trois[1.758|-|-]', content && settingsOf(content.el));
      return result(bad);
    });

  add('pptx_import_list_items_empty_paragraphs_and_table_cells_carry_their_spacing',
    'L\'interligne et les espaces sont posés aussi sur un élément de liste, un paragraphe vide (sa ligne a la hauteur du réglage) et un paragraphe de case de tableau ; le premier paragraphe d\'une case n\'a pas d\'espace avant ni le dernier d\'espace après',
    async () => {
      const spaced = lnPct(80) + spcPts('spcBef', 6);
      const bullet = '<a:buChar char="•"/>';
      const r = await run1({
        slides: [{
          shapes: lone(
            para(sm('Premier'), 'marL="342900" indent="-342900"', spaced + bullet)
            + para(sm('Deuxième'), 'marL="342900" indent="-342900"', spaced + bullet)
            + para('', '', lnPct(200) + spcPts('spcBef', 6))
            + para(sm('Fin'))
          ) + table({ x: 60, y: 360, cols: [300], rows: [{ h: 160, cells: [{ paras: para(sm('Haut'), '', lnPct(150) + spcPts('spcBef', 9) + spcPts('spcAft', 4)) + para(sm('Milieu'), '', spcPts('spcBef', 9) + spcPts('spcAft', 4)) + para(sm('Bas'), '', spcPts('spcBef', 9) + spcPts('spcAft', 4)) }] }] }),
        }],
      });
      const { bad, expect } = checker();
      const slide = slidesOf(r.html)[0];
      const frame = slide.frames[0];
      expect('les éléments de liste portent leurs réglages sur le paragraphe de l\'élément, le premier sans espace avant', settingsOf(frame.el).indexOf('Premier[0.938|-|-] Deuxième[0.938|6|-]') === 0 && !!frame.el.querySelector('ul > li > p[data-line-height]'), frame.inner);
      expect('le paragraphe vide a son interligne (200 % = 2,344) et son espace avant (6 pt), sa ligne garde une espace insécable à sa taille', /∅\[2\.344\|6\|-\]/.test(settingsOf(frame.el)) && /<p data-line-height="2\.344" data-space-before="6"[^>]*><span style="font-size: 18pt">(\u00a0|&nbsp;)<\/span><\/p>/.test(frame.inner), frame.inner);
      expect('le dernier paragraphe n\'a que l\'interligne simple', / Fin\[1\.172\|-\|-\]$/.test(settingsOf(frame.el)), settingsOf(frame.el));
      const cell = slide.tables[0] && slide.tables[0].querySelector('td, th');
      expect('une case de tableau : « Haut » a 150 % et 4 pt après (pas d\'espace avant le premier), « Milieu » 9 pt avant et 4 après, « Bas » 9 pt avant et aucun après',
        !!cell && settingsOf(cell) === 'Haut[1.758|-|4] Milieu[1.172|9|4] Bas[1.172|9|-]', cell && settingsOf(cell));
      expect('rien au rapport', r.report.length === 0, r.report);
      return result(bad);
    });

  add('pptx_import_spaces_follow_the_text_size_when_the_text_is_reduced_or_the_page_is_scaled',
    'Le texte réduit par PowerPoint (normAutofit) garde sa réduction d\'interligne (80 % pour 20 % de réduction : 0,938, ramené à 0,781 pour un texte posé sous le corps de l\'éditeur) et ses espaces suivent la réduction des caractères (10 pt x 62,5 % = 6,25 pt) ; sur une page ramenée à la plus grande de l\'éditeur, un espace de 10 pt suit l\'échelle ; un interligne exact suit la taille du texte réduit',
    async () => {
      const { bad, expect } = checker();
      const paras = para(sm('Un')) + para(sm('Deux'), '', spcPts('spcBef', 10)) + para(sm('Trois'), '', lnPts(21));
      const reduced = await run1({ slides: [{ shapes: textBox(40, 100, 800, 300, paras, { id: 2, bodyXml: '<a:normAutofit fontScale="62500" lnSpcReduction="20000"/>' }) }] });
      expect('fontScale 62,5 % et lnSpcReduction 20 % : l\'interligne simple devient 80 % (0,938), 10 pt avant deviennent 6,25 pt, 21 pt exacts sur du 14 pt font toujours 1,5 fois la taille ; le texte posé fait 8,75 pt, sous le corps de l\'éditeur (10,5 pt, plancher de ses lignes) : chaque interligne est ramené dans le rapport 8,75 / 10,5 (0,781 et 1,25)',
        settingsOf(slidesOf(reduced.html)[0].frames[0].el) === 'Un[0.781|-|-] Deux[0.781|6.25|-] Trois[1.25|-|-]', settingsOf(slidesOf(reduced.html)[0].frames[0].el));
      const exact = await run1({ slides: [{ shapes: textBox(40, 100, 800, 300, para(sm('Un')) + para(sm('Deux'), '', lnPct(100)), { id: 2 }) }] });
      expect('sans réduction, l\'interligne simple n\'est pas touché par un lnSpcReduction absent : 1,172', settingsOf(slidesOf(exact.html)[0].frames[0].el) === 'Un[1.172|-|-] Deux[1.172|-|-]', settingsOf(slidesOf(exact.html)[0].frames[0].el));
      // 2 880 x 1 620 pt : la page est ramenée à 1 584 pt de large (k = 0,55).
      const big = await run1({ size: [2880, 1620], slides: [{ shapes: textBox(288, 162, 1440, 600, para(run('Un', 'sz="4000"')) + para(run('Deux', 'sz="4000"'), '', spcPts('spcBef', 20)), { id: 2 }) }] });
      const k = PageLayout.pageSizePtFor(big.page.orientation, big.page.format).width / 2880;
      expect('page à l\'échelle ' + (Math.round(k * 1000) / 1000) + ' : 20 pt avant deviennent ' + (Math.round(20 * k * 100) / 100) + ' pt',
        settingsOf(slidesOf(big.html)[0].frames[0].el) === 'Un[1.172|-|-] Deux[1.172|' + (Math.round(20 * k * 100) / 100) + '|-]', { got: settingsOf(slidesOf(big.html)[0].frames[0].el), k });
      return result(bad);
    });

  add('pptx_import_letter_spacing_and_small_capitals_come_in_as_the_editors_character_settings',
    'L\'espacement des caractères (`spc`, en centièmes de point : 300 = 3 pt, -150 = resserré de 1,5 pt) et les petites capitales (`cap="small"`) sont repris comme « Caractère… » (js/character-format.js) : `letter-spacing` en points et `font-variant: small-caps` sur le texte, l\'espacement suit l\'échelle de la page ; le rapport ne compte plus rien (charSpacing et smallCaps sont retirés), l\'éditeur les garde et les montre',
    async (h) => {
      const { bad, expect } = checker();
      const marks = para(run('Large', 'sz="2000" spc="300"') + run(' Serré', 'sz="2000" spc="-150"') + run(' Petites', 'sz="2000" cap="small"') + run(' Simple', 'sz="2000"'));
      const r = await run1({ slides: [{ shapes: textBox(40, 100, 800, 120, marks, { id: 2 }) }] });
      const inner = slidesOf(r.html)[0].frames[0].inner;
      expect('3 pt entre les lettres de « Large »', /letter-spacing: 3pt[^>]*>Large</.test(inner), inner);
      expect('-1,5 pt pour « Serré »', /letter-spacing: -1\.5pt[^>]*> Serré</.test(inner), inner);
      expect('« Petites » est en petites capitales', /font-variant: small-caps[^>]*> Petites</.test(inner), inner);
      expect('« Simple » n\'a ni l\'un ni l\'autre', /<span style="font-size: [\d.]+pt"> Simple</.test(inner), inner);
      expect('rien au rapport', r.report.length === 0, r.report);
      const html = await inEditor(h, r);
      expect('l\'éditeur garde les trois réglages', /letter-spacing: 3pt/.test(html) && /letter-spacing: -1\.5pt/.test(html) && /font-variant: small-caps/.test(html), html);
      const big = await run1({ size: [2880, 1620], slides: [{ shapes: textBox(288, 162, 1440, 600, para(run('Large', 'sz="4000" spc="1000"')), { id: 2 }) }] });
      const k = PageLayout.pageSizePtFor(big.page.orientation, big.page.format).width / 2880;
      const want = Math.round(10 * k * 100) / 100;
      const got = /letter-spacing: ([\d.-]+)pt/.exec(slidesOf(big.html)[0].frames[0].inner);
      expect('sur une page ramenée à l\'échelle ' + Math.round(k * 1000) / 1000 + ', 10 pt d\'espacement deviennent ' + want + ' pt', !!got && near(Number(got[1]), want, 0.011), got && got[1]);
      return result(bad);
    });

  add('pptx_import_underline_kinds_come_in_as_the_editors_underline_styles',
    'Un soulignement double (`dbl`), pointillé (`dotted`), tireté (`dash`) ou ondulé (`wavy`) est repris comme la sorte de soulignement de « Caractère… » (`<u style="text-decoration-style: …">`), le simple reste `<u>` ; l\'épais (`heavy`, `dashHeavy`…) prend la sorte la plus proche et reste compté au compte rendu (`underlines`) ; l\'éditeur garde la sorte',
    async (h) => {
      const { bad, expect } = checker();
      const marks = para(run('Double', 'sz="2000" u="dbl"') + run(' Pointillé', 'sz="2000" u="dotted"') + run(' Tireté', 'sz="2000" u="dash"') + run(' Ondulé', 'sz="2000" u="wavy"') + run(' Simple', 'sz="2000" u="sng"'));
      const r = await run1({ slides: [{ shapes: textBox(40, 100, 800, 120, marks, { id: 2 }) }] });
      const inner = slidesOf(r.html)[0].frames[0].inner;
      expect('double', /<u style="text-decoration-style: double">[^]*?Double/.test(inner), inner);
      expect('pointillé', /<u style="text-decoration-style: dotted">[^]*?Pointillé/.test(inner), inner);
      expect('tireté', /<u style="text-decoration-style: dashed">[^]*?Tireté/.test(inner), inner);
      expect('ondulé', /<u style="text-decoration-style: wavy">[^]*?Ondulé/.test(inner), inner);
      expect('simple : un <u> nu', /<u><span[^>]*> Simple/.test(inner), inner);
      expect('rien au rapport', r.report.length === 0, r.report);
      const heavy = await run1({ slides: [{ shapes: textBox(40, 100, 800, 120, para(run('Épais', 'sz="2000" u="dashHeavy"')), { id: 2 }) }] });
      expect('un tireté épais : la sorte tiretée, et une ligne au compte rendu', /text-decoration-style: dashed/.test(slidesOf(heavy.html)[0].frames[0].inner) && reportOf(heavy).underlines === 1, { inner: slidesOf(heavy.html)[0].frames[0].inner, report: heavy.report });
      const html = await inEditor(h, r);
      expect('l\'éditeur garde les quatre sortes', ['double', 'dotted', 'dashed', 'wavy'].every(k => html.indexOf('text-decoration-style: ' + k) !== -1), html);
      return result(bad);
    });

  add('pptx_import_text_is_measured_with_its_own_spacing_not_the_editors',
    'La hauteur mesurée d\'un texte est celle de son interligne et de ses espaces : deux lignes de 20 pt à 100 % (2 x 23,4 pt) tiennent dans une boîte de 52 pt et gardent leur taille, où l\'interligne de l\'éditeur (2 x 28,4 pt) les aurait réduites ; 30 pt d\'espace entre elles les réduisent',
    async () => {
      const { bad, expect } = checker();
      const sizeOf = r => { const m = /font-size: ([\d.]+)pt/.exec(slidesOf(r.html)[0].frames[0].inner); return m ? Number(m[1]) : null; };
      const two = (extra = '') => para(run('Premier paragraphe', 'sz="2000"')) + para(run('Deuxième paragraphe', 'sz="2000"'), '', extra);
      const single = await run1({ slides: [{ shapes: textBox(40, 100, 400, 52, two(lnPct(100)), { id: 2 }) }] });
      expect('à 100 %, le texte tient et reste à 20 pt', sizeOf(single) === 20 && !reportOf(single).shrunk, { size: sizeOf(single), report: single.report });
      const editorsOwn = await run1({ slides: [{ shapes: textBox(40, 100, 400, 52, two(lnPct(121.16)), { id: 2 }) }] });
      expect('avec l\'interligne de l\'éditeur (1,42), le même texte est trop haut : réduit', sizeOf(editorsOwn) < 20 && reportOf(editorsOwn).shrunk === 1, { size: sizeOf(editorsOwn), report: editorsOwn.report });
      const spaced = await run1({ slides: [{ shapes: textBox(40, 100, 400, 52, two(lnPct(100) + spcPts('spcBef', 30)), { id: 2 }) }] });
      expect('30 pt avant le second paragraphe : le texte ne tient plus, il est réduit', sizeOf(spaced) < 20 && reportOf(spaced).shrunk === 1, { size: sizeOf(spaced), report: spaced.report });
      return result(bad);
    });

  add('pptx_import_round_trip_keeps_the_line_spacing_and_the_spaces_of_the_editor_export',
    'Le PowerPoint que l\'éditeur écrit pour un paragraphe réglé (interligne 1,055, 10 pt avant, 6 pt après) est relu avec les mêmes réglages ; un paragraphe sans réglage reste sans réglage',
    async () => {
      await ExportEngines.ensure('pptx', 'pptxImport');
      const inner = '<p>Aa</p>'
        + '<p data-line-height="1.055" data-space-before="10" data-space-after="6" style="line-height: 1.055; padding-top: 10pt; padding-bottom: 6pt;">Bb</p>'
        + '<p data-line-height="2.344" style="line-height: 2.344;">Cc</p><p>Dd</p>';
      const html = FreeFrame.html({ x: 60, y: 60, w: 600, h: 300 }, inner) + '<p></p>';
      await PageLayout.setMarginsMm(SlidesEntry.pageFor('presentation', null));
      const blob = await PptxExport.fromHtml(html, { marginsPt: PageLayout.getMarginsPt(), title: 'Essai' });
      const imported = await PptxImport.fromBuffer(await blob.arrayBuffer());
      const { bad, expect } = checker();
      const frame = slidesOf(imported.html)[0].frames[0];
      expect('les réglages du paragraphe « Bb » et de « Cc » reviennent, ceux de « Aa » et « Dd » (aucun réglage) aussi', !!frame && settingsOf(frame.el) === 'Aa[-|-|-] Bb[1.055|10|6] Cc[2.344|-|-] Dd[-|-|-]', frame && settingsOf(frame.el));
      expect('rien à dire au rapport', imported.report.length === 0, imported.report);
      return result(bad);
    });

  // --- Les retraits (« Paragraphe… », chantier 2b de « Import PowerPoint sans perte ») ---------------------------------------------------------------------------------------------------------------
  // Les retraits de chaque paragraphe sous `root`, comme l'éditeur les lit : « Texte{à gauche|première ligne} », « - » pour un retrait absent, « ∅ » pour un paragraphe sans texte.
  const indentsOf = root => Array.from(root.querySelectorAll('p')).map((p) => {
    const part = name => (p.hasAttribute(name) ? p.getAttribute(name) : '-');
    return (p.textContent.trim() || '∅') + '{' + part('data-indent-left') + '|' + part('data-indent-first') + '}';
  }).join(' ');

  add('pptx_import_indents_become_the_paragraph_settings',
    'Les deux retraits de « Paragraphe… » viennent du fichier, pour un paragraphe hors liste : `marL` est le retrait à gauche (457 200 EMU = 36 pt), `indent` celui de la première ligne (négatif : suspendu) ; un retrait suspendu plus loin que la marge est ramené à elle ; marL et indent à 0 ne posent rien ; un retrait suspendu sans puce (comme en ont les espaces réservés du masque) est repris ; un point de liste garde les niveaux de l\'éditeur, sans retrait ; le style est celui que l\'éditeur écrit ; le rapport n\'a rien à dire ; l\'éditeur garde les retraits',
    async (h) => {
      const r = await run1({
        slides: [{
          shapes: lone(
            para(sm('Un'), 'marL="457200" indent="-228600"')
            + para(sm('Deux'), 'marL="457200"')
            + para(sm('Trois'), 'indent="228600"')
            + para(sm('Quatre'), 'marL="100000" indent="-300000"')
            + para(sm('Cinq'), 'marL="0" indent="0"')
            + para(sm('Six'), 'marL="342900" indent="-342900"', '<a:buNone/>')
            + para(sm('Sept'), 'marL="342900" indent="-342900"', '<a:buChar char="•"/>')),
        }],
      });
      const { bad, expect } = checker();
      const want = 'Un{36|-18} Deux{36|-} Trois{-|18} Quatre{7.87|-7.87} Cinq{-|-} Six{27|-27} Sept{-|-}';
      const frame = slidesOf(r.html)[0].frames[0];
      expect('36 pt et -18 pt ; 36 pt seul ; 18 pt à la première ligne seule ; -23,6 pt ramené à la marge de 7,87 pt ; 0 et 0 : rien ; 27 pt et -27 pt sans puce ; le point de liste : rien', indentsOf(frame.el) === want, indentsOf(frame.el));
      expect('le style est celui que l\'éditeur écrit : remplissage à gauche et text-indent en points',
        /<p data-line-height="1\.172" data-indent-left="36" data-indent-first="-18" style="line-height: 1\.172; padding-left: 36pt; text-indent: -18pt"><span[^>]*>Un/.test(frame.inner)
          && /<p data-line-height="1\.172" data-indent-left="36" style="line-height: 1\.172; padding-left: 36pt"><span[^>]*>Deux/.test(frame.inner), frame.inner);
      expect('le rapport ne dit rien des retraits : le fichier est repris entier', r.report.length === 0, r.report);
      const html = await inEditor(h, r);
      expect('l\'éditeur garde les retraits de chaque paragraphe', indentsOf(slidesOf(html)[0].frames[0].el) === want, indentsOf(slidesOf(html)[0].frames[0].el));
      return result(bad);
    });

  add('pptx_import_indents_come_from_the_master_styles_and_the_paragraph_wins',
    'Les retraits suivent l\'héritage comme la taille : celui de la mise en page passe avant celui du masque (36 pt et -9 pt contre 22,5 pt et -22,5 pt), un paragraphe qui dit autre chose l\'emporte (marL et indent à 0 : aucun retrait), un paragraphe qui ne dit que `indent="0"` garde le retrait à gauche hérité ; le titre à 0 n\'a rien',
    async () => {
      const master = sp({ id: 2, name: 'Titre', x: 50, y: 30, w: 860, h: 70, ph: '<p:ph type="title"/>', prst: '', text: para(run('Cliquez pour modifier le titre')) })
        + sp({ id: 3, name: 'Texte', x: 50, y: 130, w: 860, h: 360, ph: '<p:ph type="body" idx="1"/>', prst: '', text: para(run('Cliquez pour modifier le texte')) });
      const r = await run1({
        master: {
          shapes: master,
          title: '<a:lvl1pPr marL="0" indent="0"><a:defRPr sz="4000"/></a:lvl1pPr>',
          body: '<a:lvl1pPr marL="285750" indent="-285750"><a:buNone/><a:defRPr sz="2800"/></a:lvl1pPr>',
        },
        layout: { shapes: sp({ id: 2, name: 'Texte', x: 60, y: 140, w: 840, h: 340, ph: '<p:ph type="body" idx="1"/>', prst: '', lst: '<a:lvl1pPr marL="457200" indent="-114300"/>', text: para(run('Texte de la mise en page')) }) },
        slides: [{
          shapes: sp({ id: 2, name: 'Titre 1', prst: '', ph: '<p:ph type="title"/>', text: para(run('Titre')) })
            + sp({ id: 3, name: 'Contenu 2', prst: '', ph: '<p:ph idx="1"/>', text: para(run('Un')) + para(run('Deux'), 'marL="0" indent="0"') + para(run('Trois'), 'indent="0"') }),
        }],
      });
      const { bad, expect } = checker();
      const [title, content] = slidesOf(r.html)[0].frames;
      expect('le titre (marL 0, indent 0) n\'a aucun retrait', !!title && indentsOf(title.el) === 'Titre{-|-}', title && indentsOf(title.el));
      expect('le texte : la mise en page l\'emporte sur le masque (36 pt, -9 pt) ; « Deux » dit 0 et 0 ; « Trois » ne remet que la première ligne à 0 et garde les 36 pt hérités',
        !!content && indentsOf(content.el) === 'Un{36|-9} Deux{-|-} Trois{36|-}', content && indentsOf(content.el));
      return result(bad);
    });

  add('pptx_import_indents_follow_the_page_scale_not_the_text_reduction_and_reach_table_cells',
    'Les retraits suivent l\'échelle de la page et non la réduction du texte : 100 pt de retrait restent 100 pt dans un texte réduit à 62,5 %, et sur une page ramenée à la plus grande de l\'éditeur ils suivent l\'échelle de la page ; ils sont posés aussi sur un paragraphe de case de tableau',
    async () => {
      const { bad, expect } = checker();
      const reduced = await run1({ slides: [{ shapes: textBox(40, 100, 800, 300, para(sm('Un'), 'marL="1270000"') + para(sm('Deux')), { id: 2, bodyXml: '<a:normAutofit fontScale="62500" lnSpcReduction="20000"/>' }) }] });
      expect('un retrait de 100 pt dans un texte réduit à 62,5 % reste de 100 pt', indentsOf(slidesOf(reduced.html)[0].frames[0].el) === 'Un{100|-} Deux{-|-}', indentsOf(slidesOf(reduced.html)[0].frames[0].el));
      // 2 880 x 1 620 pt : la page est ramenée à 1 584 pt de large (k = 0,55).
      const big = await run1({ size: [2880, 1620], slides: [{ shapes: textBox(288, 162, 1440, 600, para(run('Un', 'sz="4000"'), 'marL="1270000" indent="-635000"'), { id: 2 }) }] });
      const k = PageLayout.pageSizePtFor(big.page.orientation, big.page.format).width / 2880;
      const round2 = v => Math.round(v * 100) / 100;
      expect('page à l\'échelle ' + (Math.round(k * 1000) / 1000) + ' : 100 pt et -50 pt deviennent ' + round2(100 * k) + ' pt et -' + round2(50 * k) + ' pt',
        indentsOf(slidesOf(big.html)[0].frames[0].el) === 'Un{' + round2(100 * k) + '|-' + round2(50 * k) + '}', { got: indentsOf(slidesOf(big.html)[0].frames[0].el), k });
      const cell = await run1({ slides: [{ shapes: table({ x: 60, y: 360, cols: [300], rows: [{ h: 160, cells: [{ paras: para(sm('Haut'), 'marL="152400" indent="-76200"') + para(sm('Bas')) }] }] }) }] });
      const td = slidesOf(cell.html)[0].tables[0] && slidesOf(cell.html)[0].tables[0].querySelector('td, th');
      expect('une case de tableau : « Haut » a 12 pt à gauche et -6 pt à la première ligne', !!td && indentsOf(td) === 'Haut{12|-6} Bas{-|-}', td && indentsOf(td));
      expect('rien au rapport', reduced.report.length === 0 && big.report.length === 0 && cell.report.length === 0, [reduced.report, big.report, cell.report]);
      return result(bad);
    });

  add('pptx_import_round_trip_keeps_the_indents_of_the_editor_export',
    'Le PowerPoint que l\'éditeur écrit pour un paragraphe en retrait (36 pt et 18 pt ; 36 pt et -18 pt ; 12 pt de première ligne) est relu avec les mêmes retraits ; un paragraphe sans retrait reste sans retrait',
    async () => {
      await ExportEngines.ensure('pptx', 'pptxImport');
      const inner = '<p>Aa</p>'
        + '<p data-indent-left="36" data-indent-first="18" style="padding-left: 36pt; text-indent: 18pt;">Bb</p>'
        + '<p data-indent-left="36" data-indent-first="-18" style="padding-left: 36pt; text-indent: -18pt;">Cc</p>'
        + '<p data-indent-first="12" style="text-indent: 12pt;">Dd</p>';
      const html = FreeFrame.html({ x: 60, y: 60, w: 600, h: 300 }, inner) + '<p></p>';
      await PageLayout.setMarginsMm(SlidesEntry.pageFor('presentation', null));
      const blob = await PptxExport.fromHtml(html, { marginsPt: PageLayout.getMarginsPt(), title: 'Essai' });
      const imported = await PptxImport.fromBuffer(await blob.arrayBuffer());
      const { bad, expect } = checker();
      const frame = slidesOf(imported.html)[0].frames[0];
      expect('les retraits de « Bb », « Cc » et « Dd » reviennent, « Aa » n\'en a pas', !!frame && indentsOf(frame.el) === 'Aa{-|-} Bb{36|18} Cc{36|-18} Dd{-|12}', frame && indentsOf(frame.el));
      expect('rien à dire au rapport', imported.report.length === 0, imported.report);
      return result(bad);
    });

  // --- Le signe de la puce (« Puce… », lot 9d de « Import PowerPoint sans perte ») ----------------------------------------------------------------------------------------------------------
  // Les listes d'un cadre, comme l'éditeur les lit : « ul:circle », « ul:➢ » (un signe choisi), « ul » (le rond).
  const listKinds = root => Array.from(root.querySelectorAll('ul')).map(list => 'ul' + (list.getAttribute('data-bullet-style') ? ':' + list.getAttribute('data-bullet-style') : '') + (list.getAttribute('data-bullet-char') ? ':' + list.getAttribute('data-bullet-char') : '')).join(' ');
  add('pptx_import_keeps_the_bullet_sign_a_wingdings_arrow_a_dash_a_check_mark',
    'Une puce d\'un autre signe est reprise comme signe choisi : un tiret « – » (Arial), les flèches et la coche de Wingdings (« Ø » devient ➢, « ü » devient ✓, « è » ➔), un caractère d\'une autre police ; les puces d\'origine restent le rond, le rond creux et le carré (Wingdings « l » et « n » comprises) ; un caractère inconnu d\'une police de symboles garde le rond ; deux listes de signes différents ne se fondent pas',
    async () => {
      const item = (text, inner) => para(run(text), 'marL="342900" indent="-342900"', inner);
      const r = await run1({
        slides: [{
          shapes: textBox(20, 10, 900, 400,
            item('Tiret', '<a:buFont typeface="Arial"/><a:buChar char="–"/>') + item('Tiret deux', '<a:buFont typeface="Arial"/><a:buChar char="–"/>')
            + item('Fleche', '<a:buFont typeface="Wingdings"/><a:buChar char="Ø"/>') + item('Coche', '<a:buFont typeface="Wingdings"/><a:buChar char="ü"/>')
            + item('Fine', '<a:buFont typeface="Wingdings"/><a:buChar char="è"/>') + item('Carre', '<a:buFont typeface="Wingdings"/><a:buChar char="n"/>')
            + item('Rond', '<a:buFont typeface="Wingdings"/><a:buChar char="l"/>') + item('Creux', '<a:buFont typeface="Courier New"/><a:buChar char="o"/>')
            + item('Inconnu', '<a:buFont typeface="Wingdings"/><a:buChar char="\u00b1"/>') + item('Etoile', '<a:buFont typeface="Arial"/><a:buChar char="★"/>')),
        }],
      });
      const { bad, expect } = checker();
      const frame = slidesOf(r.html)[0].frames[0];
      const kinds = frame && listKinds(frame.el);
      expect('les listes : tiret (une seule pour les deux), flèche, coche, flèche fine, carré, rond, rond creux, rond (inconnu), étoile', kinds === 'ul:–' + ' ul:➢ ul:✓ ul:➔ ul:square ul ul:circle ul ul:★', kinds);
      expect('le tiret garde ses deux points dans la même liste', !!frame && frame.el.querySelector('ul[data-bullet-char="–"]').children.length === 2);
      expect('le rapport ne compte que le caractère inconnu', r.report.length === 1 && /1/.test(JSON.stringify(r.report)), r.report);
      return result(bad);
    });

  add('pptx_import_round_trip_keeps_the_bullet_sign_of_the_editor_export',
    'Le PowerPoint que l\'éditeur écrit pour une liste au signe choisi (➢, ✓, –, ★) est relu avec le même signe ; une liste sans signe reste sans signe ; rien au rapport',
    async () => {
      await ExportEngines.ensure('pptx', 'pptxImport');
      const list = (char, text) => '<ul data-bullet-char="' + char + '" style="--pp-bullet-char: \'' + char + ' \'"><li><p>' + text + '</p></li></ul>';
      const inner = list('➢', 'Fleche') + list('✓', 'Coche') + list('–', 'Tiret') + list('★', 'Etoile') + '<ul><li><p>Rond</p></li></ul>';
      const html = FreeFrame.html({ x: 60, y: 60, w: 600, h: 300 }, inner) + '<p></p>';
      await PageLayout.setMarginsMm(SlidesEntry.pageFor('presentation', null));
      const blob = await PptxExport.fromHtml(html, { marginsPt: PageLayout.getMarginsPt(), title: 'Essai' });
      const imported = await PptxImport.fromBuffer(await blob.arrayBuffer());
      const { bad, expect } = checker();
      const frame = slidesOf(imported.html)[0].frames[0];
      const kinds = frame && listKinds(frame.el);
      expect('les signes reviennent : ➢, ✓, –, ★, puis le rond', kinds === 'ul:➢ ul:✓ ul:– ul:★ ul', kinds);
      expect('rien à dire au rapport', imported.report.length === 0, imported.report);
      return result(bad);
    });

  // --- La couleur et la taille de la puce (« Puce… », lot 9e de « Import PowerPoint sans perte ») -----------------------------------------------------------------------------------------------
  add('pptx_import_keeps_the_color_and_the_size_of_the_bullet',
    'Une puce rouge devant un texte noir, une puce à 150 % d\'un texte de 20 pt, une puce de 12 pt fixes et une puce « comme le texte » sont reprises : les deux premières portent `data-bullet-color` et `data-bullet-size` (30 pt, 12 pt), la dernière ne porte rien ; la numérotation aussi ; rien au rapport',
    async () => {
      const item = (text, inner) => para(run(text, 'sz="2000"'), 'marL="342900" indent="-342900"', inner);
      const r = await run1({
        slides: [{
          shapes: textBox(20, 10, 900, 400,
            item('Rouge', '<a:buClr><a:srgbClr val="FF0000"/></a:buClr><a:buChar char="•"/>') + item('Grand', '<a:buSzPct val="150000"/><a:buChar char="•"/>')
            + item('Fixe', '<a:buSzPts val="1200"/><a:buChar char="•"/>') + item('Pareil', '<a:buClrTx/><a:buSzTx/><a:buChar char="•"/>')
            + item('Numero', '<a:buClr><a:srgbClr val="00AA00"/></a:buClr><a:buAutoNum type="arabicPeriod"/>')),
        }],
      });
      const { bad, expect } = checker();
      const frame = slidesOf(r.html)[0].frames[0];
      const itemOf = word => Array.from(frame.el.querySelectorAll('li')).find(li => li.textContent.trim() === word);
      const look = word => { const li = itemOf(word); return li && [li.getAttribute('data-bullet-color'), li.getAttribute('data-bullet-size')]; };
      expect('la puce rouge garde sa couleur, pas de taille', JSON.stringify(look('Rouge')) === '[\"#ff0000\",null]', look('Rouge'));
      expect('la puce à 150 % de 20 pt fait 30 pt', JSON.stringify(look('Grand')) === '[null,\"30pt\"]', look('Grand'));
      expect('la puce de 12 pt fixes', JSON.stringify(look('Fixe')) === '[null,\"12pt\"]', look('Fixe'));
      expect('« comme le texte » ne pose rien', JSON.stringify(look('Pareil')) === '[null,null]', look('Pareil'));
      expect('le numéro vert', JSON.stringify(look('Numero')) === '[\"#00aa00\",null]', look('Numero'));
      expect('les variables CSS du point portent le réglage (Lecture et impression)', itemOf('Rouge').style.getPropertyValue('--pp-marker-color') === '#ff0000' && itemOf('Grand').style.getPropertyValue('--pp-marker-size') === '30pt');
      expect('rien au rapport', r.report.length === 0, r.report);
      return result(bad);
    });

  add('pptx_import_round_trip_keeps_the_bullet_color_and_size_of_the_editor_export',
    'Le PowerPoint que l\'éditeur écrit pour une puce verte de 24 pt devant un texte rouge de 12 pt est relu avec la même couleur et la même taille ; une puce qui suit son texte reste sans réglage',
    async () => {
      await ExportEngines.ensure('pptx', 'pptxImport');
      const inner = '<ul><li data-bullet-color="#00aa00" data-bullet-size="24pt" style="--pp-marker-color: #00aa00; --pp-marker-size: 24pt"><p><span style="color: #ff0000; font-size: 12pt">Propre</span></p></li><li><p><span style="color: #ff0000; font-size: 12pt">Suit</span></p></li></ul>';
      const html = FreeFrame.html({ x: 60, y: 60, w: 600, h: 300 }, inner) + '<p></p>';
      await PageLayout.setMarginsMm(SlidesEntry.pageFor('presentation', null));
      const blob = await PptxExport.fromHtml(html, { marginsPt: PageLayout.getMarginsPt(), title: 'Essai' });
      const imported = await PptxImport.fromBuffer(await blob.arrayBuffer());
      const { bad, expect } = checker();
      const frame = slidesOf(imported.html)[0].frames[0];
      const items = frame ? Array.from(frame.el.querySelectorAll('li')) : [];
      const look = li => li && [li.getAttribute('data-bullet-color'), li.getAttribute('data-bullet-size')];
      expect('la puce propre revient verte', !!items[0] && items[0].getAttribute('data-bullet-color') === '#00aa00', look(items[0]));
      expect('sa taille revient à 24 pt', !!items[0] && Math.abs(parseFloat(items[0].getAttribute('data-bullet-size')) - 24) < 0.5, look(items[0]));
      expect('la puce qui suit son texte reste sans réglage', !!items[1] && !items[1].getAttribute('data-bullet-color') && !items[1].getAttribute('data-bullet-size'), look(items[1]));
      expect('rien au rapport', imported.report.length === 0, imported.report);
      return result(bad);
    });

  add('pptx_import_replaces_a_picture_bullet_by_the_round_bullet',
    'Une puce en image (`buBlip`) devient le rond de l\'éditeur : ses points forment UNE liste ronde avec ceux qui la suivent, même quand une police de symboles (Wingdings) est dite avant ou après elle ; un point sans puce reste hors liste ; la puce suit la couleur du texte sauf si le fichier en dit une ; une ligne au rapport',
    async () => {
      const blip = '<a:buBlip><a:blip r:embed="rId2"/></a:buBlip>';
      const item = (text, inner) => para(run(text, 'sz="2000"', solid('C00000')), 'marL="342900" indent="-342900"', inner);
      const r = await run1({
        slides: [{
          rels: [IMAGE_REL('rId2', 'image1.jpeg')],
          shapes: textBox(20, 10, 900, 400,
            item('Image un', blip) + item('Image deux', '<a:buFont typeface="Wingdings"/>' + blip) + item('Image trois', blip + '<a:buFont typeface="Wingdings"/>')
            + item('Verte', '<a:buClr><a:srgbClr val="00AA00"/></a:buClr>' + blip) + item('Rond', '<a:buChar char="•"/>') + item('Sans', '<a:buNone/>')),
        }],
      });
      const { bad, expect } = checker();
      const frame = slidesOf(r.html)[0].frames[0];
      const items = frame ? Array.from(frame.el.querySelectorAll('li')) : [];
      const itemOf = word => items.find(li => li.textContent.trim() === word);
      const look = word => { const li = itemOf(word); return li && li.getAttribute('data-bullet-color'); };
      expect('une seule liste ronde de cinq points : les trois puces en image, la verte et le rond', !!frame && listKinds(frame.el) === 'ul' && items.length === 5, frame && frame.inner);
      expect('le point sans puce reste un paragraphe hors liste', !!frame && !itemOf('Sans') && /Sans/.test(frame.text), frame && frame.inner);
      expect('la puce suit la couleur du texte (aucun réglage de couleur)', look('Image un') === null && look('Image deux') === null && look('Image trois') === null, [look('Image un'), look('Image deux')]);
      expect('la puce verte du fichier garde sa couleur', look('Verte') === '#00aa00', look('Verte'));
      expect('le rapport compte les puces en image une fois, rien d\'autre (pas de « signe remplacé »)', JSON.stringify(reportOf(r)) === '{"bulletImages":1}', r.report);
      return result(bad);
    });

  // --- L'ombre et le contour des lettres (« Caractère… », lot 9c de « Import PowerPoint sans perte ») -------------------------------------------------------------------------------------
  add('pptx_import_keeps_the_shadow_and_the_outline_of_the_letters',
    'L\'ombre portée d\'un texte (décalage 3 pt à 45°, flou 4 pt, noir à 40 %) et son contour plein (1 pt rouge) sont repris en `text-shadow` et `-webkit-text-stroke` ; un texte sans effet n\'en a pas ; une ombre sans couleur, une lueur et un contour en dégradé ne sont pas repris',
    async () => {
      const shadow = '<a:effectLst><a:outerShdw blurRad="50800" dist="53882" dir="2700000" algn="tl" rotWithShape="0"><a:srgbClr val="000000"><a:alpha val="40000"/></a:srgbClr></a:outerShdw></a:effectLst>';
      const outline = '<a:ln w="12700"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></a:ln>';
      const r = await run1({
        slides: [{ shapes: textBox(20, 10, 900, 200, para(sm('Ombre', '', shadow) + sm(' Contour', '', outline) + sm(' Les deux', '', outline + shadow) + sm(' Rien', '', '<a:effectLst/>')) + para(sm('Lueur', '', `<a:effectLst>${GLOW_FX}</a:effectLst>`))) }],
      });
      const { bad, expect } = checker();
      const frame = slidesOf(r.html)[0].frames[0];
      const spans = Array.from(frame.el.querySelectorAll('span[style]')).map(span => ({ text: span.textContent.trim(), shadow: span.style.textShadow, stroke: span.style.getPropertyValue('-webkit-text-stroke') || span.style.webkitTextStroke }));
      const by = text => spans.find(item => item.text === text);
      const shadowOf = text => { const item = by(text); return item && CharacterFormat.normalizedShadow(item.shadow); };
      const strokeOf = text => { const item = by(text); return item && CharacterFormat.normalizedStroke(item.stroke); };
      expect('l\'ombre : 3 pt à droite, 3 pt en bas, 4 pt de flou, noir à 40 %', shadowOf('Ombre') === '3pt 3pt 4pt #00000066', spans);
      expect('le contour : 1 pt rouge', strokeOf('Contour') === '1pt #ff0000', spans);
      expect('les deux sur la même série', shadowOf('Les deux') === '3pt 3pt 4pt #00000066' && strokeOf('Les deux') === '1pt #ff0000', spans);
      expect('la liste d\'effets vide ne laisse ni ombre ni contour', !shadowOf('Rien') && !strokeOf('Rien'), spans);
      expect('la lueur n\'est pas reprise et reste comptée', !shadowOf('Lueur') && r.report.length === 1, r.report);
      return result(bad);
    });
  add('pptx_import_round_trip_keeps_the_shadow_and_the_outline_of_the_editor_export',
    'Le PowerPoint que l\'éditeur écrit pour un texte à ombre et à contour est relu avec la même ombre et le même contour ; rien au rapport',
    async () => {
      await ExportEngines.ensure('pptx', 'pptxImport');
      const inner = '<p><span style="text-shadow: 1.5pt 1.5pt 2pt #00000066; -webkit-text-stroke: 0.75pt #ff0000">Effet</span> Rien</p>';
      const html = FreeFrame.html({ x: 60, y: 60, w: 600, h: 300 }, inner) + '<p></p>';
      await PageLayout.setMarginsMm(SlidesEntry.pageFor('presentation', null));
      const blob = await PptxExport.fromHtml(html, { marginsPt: PageLayout.getMarginsPt(), title: 'Essai' });
      const imported = await PptxImport.fromBuffer(await blob.arrayBuffer());
      const { bad, expect } = checker();
      const frame = slidesOf(imported.html)[0].frames[0];
      const span = frame && Array.from(frame.el.querySelectorAll('span[style]')).find(item => item.textContent.trim() === 'Effet');
      const shadow = span && CharacterFormat.normalizedShadow(span.style.textShadow);
      const stroke = span && CharacterFormat.normalizedStroke(span.style.getPropertyValue('-webkit-text-stroke') || span.style.webkitTextStroke);
      expect('l\'ombre revient (1,5 pt, 1,5 pt, flou 2 pt, noir à 40 %)', shadow === '1.5pt 1.5pt 2pt #00000066', shadow);
      expect('le contour revient (0,75 pt rouge)', stroke === '0.75pt #ff0000', stroke);
      expect('rien à dire au rapport', imported.report.length === 0, imported.report);
      return result(bad);
    });

  // --- Les objets ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  add('pptx_import_shapes_keep_fill_line_rotation_and_count_the_neighbours',
    'Une forme garde sa sorte, son fond, son trait et sa rotation ; une forme de la norme que l\'éditeur n\'avait pas (pentagone fléché, nuage) revient telle quelle (lot 4a) ; une forme libre reste une forme libre (lot 4b) ; une forme libre qui n\'est qu\'un rectangle est un rectangle ; un tracé libre sans fond ni texte (un trait) est repris.',
    async () => {
      const row = (i, prst, extra = {}) => sp(Object.assign({ id: 10 + i, name: prst, x: 40 + 150 * (i % 6), y: 160 + 120 * Math.floor(i / 6), w: 120, h: 80, prst, fill: solid('70AD47'), text: para(run('x')) }, extra));
      const custom = (points, extra = {}) => sp(Object.assign({ id: 40, name: 'Forme libre', x: 40, y: 400, w: 120, h: 80, prst: '', fill: solid('FFC000'),
        geom: `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="100" h="100"><a:moveTo><a:pt x="${points[0][0]}" y="${points[0][1]}"/></a:moveTo>${points.slice(1).map(p => `<a:lnTo><a:pt x="${p[0]}" y="${p[1]}"/></a:lnTo>`).join('')}<a:close/></a:path></a:pathLst></a:custGeom>` }, extra));
      const r = await run1({
        slides: [{
          shapes: sp({ id: 2, name: 'Rectangle', x: 40, y: 20, w: 200, h: 100, fill: solid('FFC000'), line: ln(1.5, solid('2F5597')), text: para(run('Rect', 'sz="2000"')) })
            + sp({ id: 3, name: 'Ellipse', x: 300, y: 20, w: 200, h: 100, prst: 'ellipse', fill: solid('70AD47'), xf: 'rot="1800000"', text: para(run('Tournée')) })
            + sp({ id: 4, name: 'Rectangle centré', x: 600, y: 20, w: 200, h: 100, fill: solid('5B9BD5'), body: 'anchor="ctr"', text: para(run('Centré')) })
            + ['roundRect', 'triangle', 'diamond', 'rightArrow', 'star5', 'wedgeRoundRectCallout'].map((prst, i) => row(i, prst)).join('')
            + row(6, 'homePlate', { text: '' }) + row(7, 'cloud', { text: '' }) + custom([[0, 0], [100, 0], [100, 100], [0, 100]]) + custom([[50, 0], [100, 100], [0, 100]], { id: 41, x: 200 })
            + sp({ id: 42, name: 'Tracé', x: 400, y: 400, w: 100, h: 60, prst: '', geom: custom([[0, 0], [100, 100]]).match(/<a:custGeom>[\s\S]*<\/a:custGeom>/)[0], line: ln(2) }),
        }],
      });
      const { bad, expect } = checker();
      const frames = slidesOf(r.html)[0].frames;
      const named = {};
      frames.forEach((f) => { named[f.shape || 'texte'] = (named[f.shape || 'texte'] || 0) + 1; });
      const [rect, ellipse, centered] = frames;
      expect('le rectangle dont le texte est en haut reste un cadre de texte, avec son fond #ffc000 et son trait #2f5597 de 1,5 pt', rect.shape === '' && rect.fill === '#ffc000' && rect.line === '#2f5597' && near(rect.lw, 1.5) && /Rect/.test(rect.text), rect);
      expect('le trait de PowerPoint est centré sur le bord, celui de l\'éditeur est dans la boîte : la boîte (40, 20, 200 x 100) est élargie d\'une demi-épaisseur de chaque côté, 39,25, 19,25, 201,5 x 101,5', near(rect.x, 39.25) && near(rect.y, 19.25) && near(rect.w, 201.5) && near(rect.h, 101.5), { x: rect.x, y: rect.y, w: rect.w, h: rect.h });
      expect('une forme sans trait garde sa boîte exacte (l\'ellipse : 300, 20, 200 x 100)', near(ellipse.x, 300) && near(ellipse.y, 20) && near(ellipse.w, 200) && near(ellipse.h, 100), { x: ellipse.x, y: ellipse.y, w: ellipse.w, h: ellipse.h });
      expect('l\'ellipse tournée de 30° : forme ellipse, rotation 30', ellipse.shape === 'ellipse' && near(ellipse.rot, 30, 0.01) && ellipse.fill === '#70ad47', ellipse);
      expect('le rectangle dont le texte est centré devient une forme (son texte est centré dans sa boîte)', centered.shape === 'rect' && centered.fill === '#5b9bd5', centered);
      expect('les formes que l\'éditeur dessine gardent leur sorte : arrondi, triangle, losange, flèche à droite, étoile, bulle', frames.slice(3, 9).map(f => f.shape).join(',') === 'roundRect,triangle,diamond,rightArrow,star5,wedgeRoundRectCallout', frames.slice(3, 9).map(f => f.shape));
      expect('le pentagone fléché et le nuage reviennent tels quels (formes de la norme)', frames[9].shape === 'homePlate' && frames[10].shape === 'cloud', frames.slice(9, 11).map(f => f.shape));
      expect('la forme libre en rectangle est un rectangle, la forme libre en triangle reste un triangle (lot 4b : une forme libre)', frames[11].shape === 'rect' && ShapePresets.isCustom(frames[12].shape), frames.slice(11, 13).map(f => f.shape.slice(0, 40)));
      expect('le tracé libre (un trait sans fond ni texte) est repris : quatorze cadres', frames.length === 14 && ShapePresets.isCustom(frames[13].shape) && frames[13].fill === '' && frames[13].lw > 0, frames.length);
      expect('rien à dire au rapport : plus aucune forme remplacée', Object.keys(reportOf(r)).length === 0 && r.report.length === 0, r.report);
      return result(bad);
    });

  // Lot 4a (choix du 23/10 : « Toutes à l'import ») : toute forme de la norme revient telle quelle, réglages compris (`a:avLst`), son cadre couvrant tout ce qu'elle dessine (trait, pointes de ses coins,
  // queue de bulle), et l'export PowerPoint redonne la même géométrie.
  add('pptx_import_every_preset_shape_comes_back_as_itself_with_its_settings_and_its_geometry',
    'Le cœur, l\'étoile à quatre branches au trait de 6 pt, la bulle ovale réglée, le rectangle arrondi réglé, la bulle de pensée tournée de 30°, le pentagone fléché, le processus prédéfini et la bulle à coins arrondis reviennent de leur sorte, avec leurs réglages ; leur cadre couvre ce qu\'ils dessinent (les pointes en onglet de l\'étoile, la queue de la bulle sous son corps) et la géométrie qu\'il redonne est celle du fichier au vingtième de point (tournée comprise) ; rien à dire au rapport ; réexportés en PowerPoint, chacun retrouve sa sorte, ses réglages et sa boîte',
    async () => {
      const gd = list => `<a:prstGeom prst="${list[0]}"><a:avLst>${list.slice(1).map(([name, value]) => `<a:gd name="${name}" fmla="val ${value}"/>`).join('')}</a:avLst></a:prstGeom>`;
      const items = [
        { prst: 'heart', box: [40, 40, 160, 120], line: '' },
        { prst: 'star4', box: [260, 40, 160, 160], line: ln(6, solid('2F5597')) },
        { prst: 'wedgeEllipseCallout', box: [480, 40, 200, 120], line: ln(2, solid('2F5597')), adj: [['adj1', -30000], ['adj2', 70000]] },
        { prst: 'roundRect', box: [720, 40, 200, 120], line: ln(2, solid('2F5597')), adj: [['adj', 40000]] },
        { prst: 'cloudCallout', box: [40, 260, 200, 140], line: ln(2, solid('2F5597')), xf: 'rot="1800000"' },
        { prst: 'homePlate', box: [300, 260, 160, 100], line: '' },
        { prst: 'flowChartPredefinedProcess', box: [500, 260, 160, 100], line: ln(1.5, solid('2F5597')) },
        { prst: 'wedgeRoundRectCallout', box: [720, 260, 200, 120], line: ln(2, solid('2F5597')) },
      ];
      const shapes = items.map((it, i) => sp({ id: 10 + i, name: it.prst, x: it.box[0], y: it.box[1], w: it.box[2], h: it.box[3], prst: it.prst, geom: it.adj ? gd([it.prst].concat(it.adj)) : '', fill: solid('D9E2F3'), line: it.line, xf: it.xf || '' })).join('');
      const r = await run1({ slides: [{ shapes }] });
      const { bad, expect } = checker();
      const frames = slidesOf(r.html)[0].frames;
      expect('huit formes, chacune de sa sorte', frames.length === 8 && frames.every((f, i) => f.shape === items[i].prst), frames.map(f => f.shape));
      expect('les réglages du fichier sont gardés, ceux d\'origine ne s\'écrivent pas', frames[2] && frames[2].adj === 'adj1 -30000 adj2 70000' && frames[3] && frames[3].adj === 'adj 40000' && frames.filter((f, i) => !items[i].adj).every(f => !f.adj), frames.map(f => f.adj));
      expect('rien à dire au rapport', r.report.length === 0, r.report);
      const widths = [0, 6, 2, 2, 2, 0, 1.5, 2];
      frames.forEach((f, i) => {
        const it = items[i];
        if (!f || f.shape !== it.prst) return;
        const lw = widths[i];
        let got;
        if (ShapeGeometry.drawnByPresets(f.shape, f.adj)) got = ShapeGeometry.presetPlace(f, f.h, lw);
        else got = { x: f.x + lw / 2, y: f.y + lw / 2, w: f.w - lw, h: f.h * ShapeGeometry.BUBBLE_BODY - lw };
        const [x, y, w, h] = it.box;
        expect(it.prst + ' : la géométrie du cadre est celle du fichier (au vingtième de point)', near(got.x, x, 0.05) && near(got.y, y, 0.05) && near(got.w, w, 0.05) && near(got.h, h, 0.05), { got, want: it.box, frame: { x: f.x, y: f.y, w: f.w, h: f.h, geo: f.geo } });
      });
      const star = frames[1];
      expect('l\'étoile au trait de 6 pt : son cadre couvre ses pointes en onglet (plus que la demi-épaisseur de chaque côté)', !!star && star.x < 260 - 3.5 && star.w > 160 + 7, star && { x: star.x, w: star.w });
      const bubble = frames[7];
      expect('la bulle à coins arrondis : son cadre descend sous le corps (la queue, 1/8 de la hauteur du corps)', !!bubble && near(bubble.h, (120 + 2) / ShapeGeometry.BUBBLE_BODY, 0.05) && near(bubble.y, 259, 0.05), bubble && { y: bubble.y, h: bubble.h });
      // L'aller-retour : l'export PowerPoint de l'éditeur redonne chaque forme, ses réglages et sa boîte.
      await ExportEngines.ensure('pptx');
      await PageLayout.setMarginsMm(Object.assign({}, r.page));
      const blob = await PptxExport.fromHtml(r.html, { title: 'Formes' });
      const zip = await JSZip.loadAsync(await blob.arrayBuffer());
      const xml = new DOMParser().parseFromString(await zip.file('ppt/slides/slide1.xml').async('string'), 'application/xml');
      const back = Array.from(xml.getElementsByTagName('p:sp')).filter(el => el.getElementsByTagName('a:prstGeom').length).map((el) => {
        const off = el.getElementsByTagName('a:off')[0];
        const ext = el.getElementsByTagName('a:ext')[0];
        const geom = el.getElementsByTagName('a:prstGeom')[0];
        return { prst: geom.getAttribute('prst'), adj: Array.from(geom.getElementsByTagName('a:gd')).map(g => [g.getAttribute('name'), Number(g.getAttribute('fmla').replace('val ', ''))]),
          box: [off, off, ext, ext].map((node, k) => Number(node.getAttribute(['x', 'y', 'cx', 'cy'][k])) / 12700) };
      });
      expect('réexportées : huit formes de la même sorte, aux mêmes réglages', back.length === 8 && back.every((b, i) => b.prst === items[i].prst && JSON.stringify(b.adj) === JSON.stringify(items[i].adj || [])), back.map(b => [b.prst, b.adj]));
      const off = back.map((b, i) => Math.max(...b.box.map((v, k) => Math.abs(v - items[i].box[k]))));
      expect('réexportées : la même boîte, au vingtième de point', off.length === 8 && off.every(v => v <= 0.05), off);
      return result(bad);
    });

  // Lot 4b : une forme libre (`a:custGeom`) reste elle-même, avec sa géométrie.
  add('pptx_import_free_shapes_keep_their_geometry_guides_arcs_flips_and_text_rectangle',
    'Un triangle libre (chemin de 100 x 100 sur une boîte de 120 x 80) revient avec ses trois sommets aux bons points ; retourné de haut en bas, avec ses sommets renversés ; une forme à guides (`gdLst`), à arc et à rectangle de texte garde ses points (milieu de la largeur, quart de la hauteur, bout de l\'arc) et le rectangle de son texte ; un tracé ouvert sans fond, un chemin sans trait et un chemin éclairci gardent leurs drapeaux ; une forme de milliers de points qui ne tient pas dans un nom reste un rectangle compté au rapport',
    async () => {
      const path = (inner, attrs = 'w="100" h="100"') => `<a:path ${attrs}>${inner}</a:path>`;
      const pt = (x, y) => `<a:pt x="${x}" y="${y}"/>`;
      const poly = points => `<a:moveTo>${pt(...points[0])}</a:moveTo>${points.slice(1).map(p => `<a:lnTo>${pt(...p)}</a:lnTo>`).join('')}<a:close/>`;
      const geometry = (paths, { av = '', gd = '', rect = '<a:rect l="0" t="0" r="r" b="b"/>' } = {}) => `<a:custGeom><a:avLst>${av}</a:avLst><a:gdLst>${gd}</a:gdLst><a:ahLst/><a:cxnLst/>${rect}<a:pathLst>${paths}</a:pathLst></a:custGeom>`;
      const free = (id, x, geom, extra = {}) => sp(Object.assign({ id, name: 'Libre ' + id, x, y: 100, w: 120, h: 80, prst: '', fill: solid('FFC000'), geom }, extra));
      const triangle = [[50, 0], [100, 100], [0, 100]];
      const guided = geometry(path(`<a:moveTo><a:pt x="l" y="b"/></a:moveTo><a:arcTo wR="wd4" hR="hd2" stAng="10800000" swAng="5400000"/><a:lnTo><a:pt x="x1" y="y1"/></a:lnTo><a:cubicBezTo><a:pt x="x2" y="y1"/><a:pt x="r" y="y1"/><a:pt x="r" y="vc"/></a:cubicBezTo><a:close/>`, ''),
        { av: '<a:gd name="adj" fmla="val 25000"/>', gd: '<a:gd name="x1" fmla="*/ w 1 2"/><a:gd name="y1" fmla="*/ h 1 4"/><a:gd name="x2" fmla="*/ w adj 100000"/>', rect: '<a:rect l="x1" t="y1" r="r" b="b"/>' });
      const many = Array.from({ length: 4000 }, (_, i) => [(i * 37) % 100, (i * 53) % 100]);
      const r = await run1({
        slides: [{
          shapes: free(2, 20, geometry(path(poly(triangle)))) + free(3, 180, geometry(path(poly(triangle))), { xf: 'flipV="1"' }) + free(4, 340, guided)
            + free(5, 500, geometry(path(`<a:moveTo>${pt(0, 100)}</a:moveTo><a:lnTo>${pt(50, 0)}</a:lnTo><a:lnTo>${pt(100, 100)}</a:lnTo>`, 'w="100" h="100" fill="none"')), { fill: '', line: ln(2, solid('2F5597')) })
            + free(6, 660, geometry(path(poly(triangle), 'w="100" h="100" stroke="0" fill="lighten"')), { line: ln(2, solid('2F5597')) })
            + free(7, 20, geometry(path(poly(many))), { x: 20 }),
        }],
      });
      const { bad, expect } = checker();
      const frames = slidesOf(r.html)[0].frames;
      const [tri, flipped, guide, open, shaded, huge] = frames;
      const points = (f, k) => ShapePresets.paths(f.shape, f.w, f.h, f.adj)[k || 0].commands;
      const at = (commands, x, y) => commands.some(c => c.length >= 3 && near(c[c.length - 2], x, 0.05) && near(c[c.length - 1], y, 0.05));
      expect('six cadres', frames.length === 6, frames.map(f => f.shape.slice(0, 12)));
      expect('le triangle libre est une forme libre dont les sommets sont (60, 0), (120, 80) et (0, 80) de sa boîte', ShapePresets.isCustom(tri.shape) && near(tri.w, 120, 0.05) && near(tri.h, 80, 0.05) && at(points(tri), 60, 0) && at(points(tri), 120, 80) && at(points(tri), 0, 80), tri && { shape: tri.shape.slice(0, 60), w: tri.w, h: tri.h });
      expect('retourné de haut en bas (flipV) : les sommets sont (60, 80), (120, 0) et (0, 0)', ShapePresets.isCustom(flipped.shape) && at(points(flipped), 60, 80) && at(points(flipped), 120, 0) && at(points(flipped), 0, 0), flipped && points(flipped));
      const gc = points(guide);
      expect('la forme à guides : le trait part du coin bas gauche, l\'arc finit à (w/4, h/2) = (30, 40), puis la droite va à (w/2, h/4) = (60, 20)', ShapePresets.isCustom(guide.shape) && near(gc[0][1], 0, 0.05) && near(gc[0][2], 80, 0.05) && at(gc, 30, 40) && at(gc, 60, 20) && at(gc, 120, 40), gc);
      expect('et le rectangle de son texte est [w/2, h/4, w, h] = [60, 20, 120, 80]', ShapePresets.textRect(guide.shape, guide.w, guide.h, '').every((v, i) => near(v, [60, 20, 120, 80][i], 0.05)), ShapePresets.textRect(guide.shape, guide.w, guide.h, ''));
      const op = ShapePresets.paths(open.shape, open.w, open.h, '');
      expect('le tracé ouvert sans fond : un chemin sans fond (`fill="none"`) mais tracé', open.fill === '' && open.lw > 0 && op.length === 1 && op[0].fill === '' && op[0].stroke === true, op.map(q => [q.fill, q.stroke]));
      const sh = ShapePresets.paths(shaded.shape, shaded.w, shaded.h, '');
      expect('le chemin sans trait et éclairci garde ses deux drapeaux', sh.length === 1 && sh[0].fill === 'lighten' && sh[0].stroke === false, sh.map(q => [q.fill, q.stroke]));
      expect('la forme de 4 000 points ne tient pas dans un nom : un rectangle, compté une fois au rapport', huge.shape === 'rect' && reportOf(r).shapes === 1, { shape: huge.shape.slice(0, 20), report: r.report });
      return result(bad);
    });

  // Lot 4c : un connecteur coudé ou courbe garde son parcours et ses pointes.
  add('pptx_import_bent_and_curved_connectors_keep_their_route_their_handles_and_their_arrowheads',
    'Un connecteur coudé à trois segments (200 x 60) garde son parcours (le milieu à la moitié de la largeur, ou à 25 % avec sa poignée), retourné il se renverse ; un connecteur courbe finit à l\'autre coin de sa boîte ; la pointe de fin est un polygone plein de la couleur du trait au bout du parcours, tourné dans son sens, et le corps s\'arrête à la base de la pointe ; sans pointe, ni fond ni polygone ; un connecteur coudé sans épaisseur reste un trait droit ; rien à dire au rapport',
    async () => {
      const arrow = '<a:tailEnd type="triangle" w="med" len="med"/>';
      const bent = (id, x, y, extra = {}) => cxn(Object.assign({ id, x, y, w: 200, h: 60, prst: 'bentConnector3', line: ln(2, solid('2F5597'), arrow) }, extra));
      const r = await run1({
        slides: [{
          shapes: bent(2, 40, 40) + bent(3, 40, 200, { adj: '<a:gd name="adj1" fmla="val 25000"/>' })
            + bent(4, 400, 40, { xf: 'flipH="1"' }) + bent(5, 400, 200, { prst: 'curvedConnector3', line: ln(2, solid('C00000')) }) + bent(6, 40, 400, { h: 0 }),
        }],
      });
      const { bad, expect } = checker();
      const frames = slidesOf(r.html)[0].frames;
      const [plain, handled, flipped, curved, flat] = frames;
      // La géométrie de la forme dans la page : le cadre couvre l'encre, `presetPlace` donne la boîte de la forme (où se calcule sa géométrie).
      const placeOf = f => ShapeGeometry.presetPlace(f, f.h, f.lw);
      const geometry = (f) => { const at = placeOf(f); return ShapePresets.paths(f.shape, at.w, at.h, f.adj); };
      const pointsPage = (f) => { const at = placeOf(f); return geometry(f)[0].commands.map(c => c.length >= 3 ? [at.x + c[c.length - 2], at.y + c[c.length - 1]] : null).filter(Boolean); };
      expect('cinq cadres : quatre formes libres et le trait droit', frames.length === 5 && [plain, handled, flipped, curved].every(f => ShapePresets.isCustom(f.shape)) && flat.shape === 'line', frames.map(f => f.shape.slice(0, 10)));
      const body = pointsPage(plain);
      const want = [[40, 40], [140, 40], [140, 100]];
      expect('le connecteur coudé : le corps part du coin haut gauche, descend à la moitié de la largeur (x = 140) puis va à la fin, raccourci de la base de la pointe', body.length >= 4 && near(body[0][0], 40, 0.2) && near(body[0][1], 40, 0.2) && near(body[1][0], 140, 0.2) && near(body[1][1], 40, 0.2) && near(body[2][0], 140, 0.2) && near(body[2][1], 100, 0.2) && body[3][0] < 240 - 3 && body[3][0] > 240 - 12 && near(body[3][1], 100, 0.2), body);
      const handle = pointsPage(handled);
      expect('avec sa poignée à 25 % : le coude est à x = 90', near(handle[1][0], 90, 0.2) && near(handle[2][0], 90, 0.2), handle);
      const mirrored = pointsPage(flipped);
      expect('retourné de gauche à droite : il part du coin haut droit (600, 40) et va vers la gauche', near(mirrored[0][0], 600, 0.2) && near(mirrored[0][1], 40, 0.2) && mirrored[mirrored.length - 1][0] > 400 && mirrored[mirrored.length - 1][0] < 410, mirrored);
      const paths = geometry(plain);
      expect('deux chemins : le corps sans fond (tracé) et la pointe pleine (sans trait)', paths.length === 2 && paths[0].fill === '' && paths[0].stroke === true && paths[1].fill === 'norm' && paths[1].stroke === false && paths[1].commands.filter(c => c[0] === 'L').length === 2, paths.map(q => [q.fill, q.stroke, q.commands.length]));
      expect('la pointe est de la couleur du trait, le trait de 2 pt', plain.fill === '#2f5597' && plain.line === '#2f5597' && near(plain.lw, 2), plain);
      const tip = paths[1].commands.map(c => c.slice(1)).filter(c => c.length === 2);
      const at = placeOf(plain);
      expect('sa pointe touche le bout du parcours (240, 100) et ses ailes sont de part et d\'autre', tip.some(c => near(c[0] + at.x, 240, 0.2) && near(c[1] + at.y, 100, 0.2)) && tip.some(c => c[1] + at.y < 100 - 2) && tip.some(c => c[1] + at.y > 100 + 2), tip.map(c => [c[0] + at.x, c[1] + at.y]));
      const curve = pointsPage(curved);
      expect('le connecteur courbe sans pointe : une seule forme tracée, sans fond ni polygone, de (400, 200) à (600, 260)', geometry(curved).length === 1 && curved.fill === '' && near(curve[0][0], 400, 0.2) && near(curve[0][1], 200, 0.2) && near(curve[curve.length - 1][0], 600, 0.2) && near(curve[curve.length - 1][1], 260, 0.2), curve);
      expect('un connecteur coudé sans hauteur reste un trait droit avec sa pointe', flat.shape === 'line' && flat.tail === 'triangle' && near(flat.w, 200, 0.1), flat);
      expect('rien à dire au rapport', r.report.length === 0, r.report);
      return result(bad);
    });

  // Lot 5 : les réglages, la forme, la bordure et l'ombre d'une image sont faits dans ses points.
  add('pptx_import_pictures_keep_their_adjustments_shape_border_and_shadow_in_their_pixels',
    'Une image en niveaux de gris, à la luminosité relevée, en noir et blanc, recolorée en deux tons ou à la couleur rendue transparente est redessinée avec ces réglages ; rognée en ellipse, ses coins sont transparents et son centre plein ; avec une bordure verte de 6 pt, sa boîte est élargie de 3 pt de chaque côté et ses bords sont verts ; avec une ombre portée, sa boîte est élargie du côté de l\'ombre et la marge est teintée ; rien de tout cela n\'est compté au rapport, sauf un effet que l\'import ne fait pas (flou, reflet) ou une forme inconnue',
    async () => {
      const BIG = png(200, 100, (g) => { g.fillStyle = '#ff0000'; g.fillRect(0, 0, 100, 100); g.fillStyle = '#0000ff'; g.fillRect(100, 0, 100, 100); });
      const media = { 'image1.png': BIG };
      const adjust = (id, x, blip) => pic({ id, x, y: 50, w: 200, h: 100, blip });
      const shadow = '<a:effectLst><a:outerShdw blurRad="63500" dist="127000" dir="2700000" algn="tl" rotWithShape="0"><a:srgbClr val="000000"><a:alpha val="60000"/></a:srgbClr></a:outerShdw></a:effectLst>';
      const border = '<a:ln w="76200"><a:solidFill><a:srgbClr val="00FF00"/></a:solidFill></a:ln>';
      const r = await run1({
        media,
        slides: [{
          rels: [IMAGE_REL('rId2', 'image1.png')],
          shapes: adjust(2, 20, '<a:grayscl/>') + adjust(3, 20, '<a:lum bright="50000"/>') + adjust(4, 20, '<a:duotone><a:srgbClr val="000000"/><a:srgbClr val="FFFF00"/></a:duotone>')
            + adjust(5, 20, '<a:biLevel thresh="20000"/>')
            + adjust(6, 20, '<a:clrChange><a:clrFrom><a:srgbClr val="FF0000"/></a:clrFrom><a:clrTo><a:srgbClr val="FF0000"><a:alpha val="0"/></a:srgbClr></a:clrTo></a:clrChange>')
            + pic({ id: 7, x: 20, y: 50, w: 200, h: 100, geom: '<a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom>' })
            + pic({ id: 8, x: 20, y: 50, w: 200, h: 100, spPrInner: border })
            + pic({ id: 9, x: 20, y: 50, w: 200, h: 100, spPrInner: shadow })
            + adjust(10, 20, '<a:blur rad="12700"/>')
            + pic({ id: 11, x: 20, y: 50, w: 200, h: 100, spPrInner: '<a:effectLst><a:reflection/></a:effectLst>' })
            + pic({ id: 12, x: 20, y: 50, w: 200, h: 100, geom: '<a:prstGeom prst="noSuchShape"><a:avLst/></a:prstGeom>' }),
        }],
      });
      const { bad, expect } = checker();
      const frames = slidesOf(r.html)[0].frames;
      const [gray, bright, duo, bilevel, swapped, round, bordered, shaded, blurred, mirrored, unknown] = frames;
      const left = [50, 50];
      const at = async (f, x, y) => pixel(dataOf(f), x, y);
      expect('onze images', frames.length === 11, frames.length);
      expect('niveaux de gris : le rouge devient un gris (76), le bleu un gris foncé (29)', sameColor(await at(gray, 50, 50), [76, 76, 76], 4) && sameColor(await at(gray, 150, 50), [29, 29, 29], 4), [await at(gray, 50, 50), await at(gray, 150, 50)]);
      expect('luminosité +50 % : le rouge devient (255, 128, 128)', sameColor(await at(bright, 50, 50), [255, 128, 128], 4), await at(bright, 50, 50));
      expect('deux tons noir et jaune : le rouge (clair à 30 %) devient (76, 76, 0), le bleu (11 %) (29, 29, 0)', sameColor(await at(duo, 50, 50), [76, 76, 0], 4) && sameColor(await at(duo, 150, 50), [29, 29, 0], 4), [await at(duo, 50, 50), await at(duo, 150, 50)]);
      expect('noir et blanc au seuil de 20 % : le rouge devient blanc, le bleu noir', sameColor(await at(bilevel, 50, 50), [255, 255, 255], 2) && sameColor(await at(bilevel, 150, 50), [0, 0, 0], 2), [await at(bilevel, 50, 50), await at(bilevel, 150, 50)]);
      const keyed = [await at(swapped, 50, 50), await at(swapped, 150, 50)];
      expect('couleur rendue transparente : le rouge disparaît (alpha 0), le bleu reste', keyed[0][3] === 0 && keyed[1][3] === 255 && sameColor(keyed[1], [0, 0, 255], 2), keyed);
      const cornerPx = await at(round, 2, 2);
      expect('rognée en ellipse : coin transparent, centre plein, même taille de boîte', cornerPx[3] === 0 && (await at(round, 100, 50))[3] === 255 && near(round.w, 214.4) && near(round.h, 107.2), { corner: cornerPx, w: round.w });
      const size = await imageSize(dataOf(bordered));
      expect('bordure verte de 6 pt : la boîte est élargie de 3 pt de chaque côté (9,8 ; 43,4 ; 220,4 x 113,2)', near(bordered.x, 9.8, 0.2) && near(bordered.y, 43.4, 0.2) && near(bordered.w, 220.4, 0.3) && near(bordered.h, 113.2, 0.3), { x: bordered.x, y: bordered.y, w: bordered.w, h: bordered.h, size });
      expect('et ses bords sont verts, le milieu de l\'image est toujours rouge', sameColor(await at(bordered, 2, Math.round(size.h / 2)), [0, 255, 0], 12) && sameColor(await at(bordered, Math.round(size.w / 4), Math.round(size.h / 2)), [255, 0, 0], 6), [await at(bordered, 2, Math.round(size.h / 2)), await at(bordered, Math.round(size.w / 4), Math.round(size.h / 2))]);
      const shadeSize = await imageSize(dataOf(shaded));
      const margin = await at(shaded, shadeSize.w - 6, Math.round(shadeSize.h / 2));
      expect('ombre portée vers le bas et la droite : la boîte est élargie de ce côté seulement, et la marge est teintée (alpha > 0, noire)', near(shaded.x, 12.8, 0.2) && near(shaded.y, 46.4, 0.2) && shaded.w > 214.4 + 10 && shaded.h > 107.2 + 10 && margin[3] > 10 && margin[0] < 40, { x: shaded.x, y: shaded.y, w: shaded.w, h: shaded.h, margin });
      expect('rapport : le flou compte un réglage, le reflet un effet, la forme inconnue une forme ; rien d\'autre', JSON.stringify(reportOf(r)) === JSON.stringify({ imageShapes: 1, imageAdjust: 1, imageFrames: 1 }), r.report);
      return result(bad);
    });

  add('pptx_import_lines_arrows_flips_rotations_and_bent_connectors',
    'Un connecteur devient une ligne (ses deux bouts, son épaisseur, sa couleur, ses pointes), retournée ou tournée comme le fichier le dit ; un connecteur coudé garde son parcours (forme libre) ; un rectangle trop mince est un trait de son épaisseur',
    async () => {
      const r = await run1({
        slides: [{
          shapes: cxn({ id: 2, x: 100, y: 200, w: 300, h: 0, line: ln(3, solid('2F5597'), '<a:headEnd type="triangle"/><a:tailEnd type="triangle"/>') })
            + cxn({ id: 3, x: 450, y: 180, w: 200, h: 80, xf: 'flipV="1"', line: ln(2, solid('C00000'), '<a:tailEnd type="triangle"/>') })
            + cxn({ id: 4, x: 700, y: 300, w: 100, h: 0, xf: 'rot="5400000"', line: ln(1) })
            + cxn({ id: 5, x: 100, y: 400, w: 200, h: 60, prst: 'bentConnector3', line: ln(1, solid('00B050')) })
            + sp({ id: 6, name: 'Règle', x: 100, y: 480, w: 300, h: 2, fill: solid('FF0000') })
            + sp({ id: 7, name: 'Trait', x: 500, y: 450, w: 200, h: 0, prst: 'line', line: ln(4, solid('7030A0')) }),
        }],
      });
      const { bad, expect } = checker();
      const lines = slidesOf(r.html)[0].frames;
      const both = lines[0];
      expect('un connecteur : ligne de (100, 200) à (400, 200), 3 pt, #2f5597, pointes aux deux bouts', both.shape === 'line' && near(both.x, 100) && near(both.y, 200) && near(both.w, 300) && near(both.h, 0) && near(both.lw, 3) && both.line === '#2f5597' && both.head === 'triangle' && both.tail === 'triangle', both);
      const flipped = lines[1];
      expect('retourné en hauteur : du bas gauche au haut droit (flip v), pointe à la fin seulement', flipped.shape === 'line' && flipped.flip === 'v' && near(flipped.x, 450) && near(flipped.y, 180) && near(flipped.w, 200) && near(flipped.h, 80) && flipped.head === '' && flipped.tail === 'triangle', flipped);
      const turned = lines[2];
      expect('tourné de 90° : la ligne est verticale, de (750, 250) à (750, 350)', turned.shape === 'line' && near(turned.x, 750, 0.1) && near(turned.y, 250, 0.1) && near(turned.w, 0, 0.1) && near(turned.h, 100, 0.1), turned);
      expect('le connecteur coudé garde son parcours (lot 4c) : une forme libre dont le cadre couvre le parcours (100, 400, 200 x 60) et la moitié du trait en haut et en bas', ShapePresets.isCustom(lines[3].shape) && near(lines[3].x, 100) && near(lines[3].y, 399.5) && near(lines[3].w, 200) && near(lines[3].h, 61), lines[3] && { x: lines[3].x, y: lines[3].y, w: lines[3].w, h: lines[3].h });
      expect('un rectangle plein de 2 pt de haut est un trait de 2 pt, au milieu de sa boîte', lines[4].shape === 'line' && near(lines[4].lw, 2) && lines[4].line === '#ff0000' && near(lines[4].x, 100) && near(lines[4].w, 300) && near(lines[4].y, 481, 0.6), lines[4]);
      expect('une forme « ligne » (prstGeom line) est une ligne, de son épaisseur et de sa couleur', lines[5].shape === 'line' && near(lines[5].lw, 4) && lines[5].line === '#7030a0' && near(lines[5].w, 200), lines[5]);
      expect('rien à dire au rapport : le connecteur coudé arrive tel quel', r.report.length === 0, r.report);
      return result(bad);
    });

  add('pptx_import_pictures_cropped_flipped_and_stretched_to_the_box_by_pixels',
    'Une image est reprise telle quelle quand rien ne la change ; rognée, retournée ou étirée aux proportions de sa boîte, elle est redessinée (au pixel près) ; une image illisible (EMF) est comptée et non reprise',
    async () => {
      const media = { 'image1.png': TWO_TONE(), 'image2.emf': btoa('EMF-not-an-image') };
      const r = await run1({
        media,
        slides: [{
          rels: [IMAGE_REL('rId2', 'image1.png'), IMAGE_REL('rId3', 'image2.emf')],
          shapes: pic({ id: 2, x: 50, y: 50, w: 200, h: 100, descr: 'Le logo' })
            + pic({ id: 3, x: 300, y: 50, w: 100, h: 100, crop: '<a:srcRect l="50000"/>' })
            + pic({ id: 4, x: 450, y: 50, w: 200, h: 100, xf: 'flipH="1"' })
            + pic({ id: 5, x: 700, y: 50, w: 100, h: 100 })
            + pic({ id: 6, x: 50, y: 300, w: 100, h: 100, rid: 'rId3' }),
        }],
      });
      const { bad, expect } = checker();
      const frames = slidesOf(r.html)[0].frames;
      expect('quatre images reprises, l\'EMF non', frames.length === 4, frames.length);
      const [plain, cropped, flipped, stretched] = frames;
      expect('l\'image intacte : les octets du fichier tels quels (pas de redessin), classe editor-image, texte alternatif du fichier', dataOf(plain) === 'data:image/png;base64,' + media['image1.png'] && plain.el.querySelector('img.editor-image').alt === 'Le logo', plain.inner.slice(0, 160));
      expect('elle est réglée par sa largeur : 200 pt = 266,67 px, et son cadre est élargi des marges d\'un cadre (42,8, 46,4, 214,4 x 107,2)',
        /width: 266\.67px/.test(plain.inner) && near(plain.x, 42.8) && near(plain.y, 46.4) && near(plain.w, 214.4) && near(plain.h, 107.2), { x: plain.x, y: plain.y, w: plain.w, h: plain.h, inner: plain.inner.slice(0, 200) });
      const cropSize = await imageSize(dataOf(cropped));
      expect('rognée de la moitié gauche : il ne reste que le bleu, 20 x 20', cropSize.w === 20 && cropSize.h === 20 && sameColor(await pixel(dataOf(cropped), 3, 10), [0, 0, 255]) && sameColor(await pixel(dataOf(cropped), 16, 10), [0, 0, 255]), cropSize);
      expect('retournée : le bleu est à gauche, le rouge à droite', sameColor(await pixel(dataOf(flipped), 5, 10), [0, 0, 255]) && sameColor(await pixel(dataOf(flipped), 35, 10), [255, 0, 0]));
      const stretchedSize = await imageSize(dataOf(stretched));
      expect('étirée aux proportions de sa boîte carrée (l\'image est deux fois plus large que haute) : 40 x 40, le rouge toujours à gauche', stretchedSize.w === 40 && stretchedSize.h === 40 && sameColor(await pixel(dataOf(stretched), 5, 20), [255, 0, 0]) && sameColor(await pixel(dataOf(stretched), 35, 20), [0, 0, 255]), stretchedSize);
      expect('le rapport compte l\'image illisible', reportOf(r).images === 1 && r.report.length === 1, r.report);
      return result(bad);
    });

  add('pptx_import_groups_put_their_children_at_their_place',
    'Les objets d\'un groupe sont à leur place sur la diapositive : le repère des enfants (décalage, échelle) est appliqué, groupes emboîtés compris',
    async () => {
      const box = (id, x, y, w, h, fill) => sp({ id, name: 'R' + id, x, y, w, h, fill: solid(fill), text: para(run('x')) });
      const r = await run1({
        slides: [{
          shapes: grp({
            x: 100, y: 100, w: 400, h: 200, cx: 0, cy: 0, cw: 800, ch: 400,
            children: box(10, 0, 0, 400, 200, 'FF0000') + box(11, 400, 200, 400, 200, '00FF00')
              + grp({ id: 12, x: 0, y: 0, w: 400, h: 400, cx: 0, cy: 0, cw: 400, ch: 400, children: box(13, 200, 0, 200, 200, '0000FF') }),
          }),
        }],
      });
      const { bad, expect } = checker();
      const frames = slidesOf(r.html)[0].frames;
      const at = (f, x, y, w, h) => near(f.x, x, 0.1) && near(f.y, y, 0.1) && near(f.w, w, 0.1) && near(f.h, h, 0.1);
      expect('le premier enfant (0, 0, 400 x 200) du groupe à l\'échelle 1/2 : (100, 100, 200 x 100)', frames.length === 3 && at(frames[0], 100, 100, 200, 100), frames[0]);
      expect('le deuxième enfant (400, 200) : (300, 200, 200 x 100)', at(frames[1], 300, 200, 200, 100), frames[1]);
      expect('l\'enfant du groupe emboîté : (200, 100, 100 x 100)', at(frames[2], 200, 100, 100, 100), frames[2]);
      return result(bad);
    });

  // --- La diapositive : fond, notes, transition, décor ----------------------------------------------------------------------------------------------------------------------------------------
  add('pptx_import_backgrounds_solid_inherited_gradient_and_picture',
    'Le fond d\'une diapositive : uni (le sien, ou celui du masque), dégradé (sa couleur moyenne, comptée), image (une image derrière le texte, à la taille de la page) ; un voile translucide posé sur ce fond garde sa transparence, sans être mêlé à la couleur moyenne de l\'image',
    async () => {
      const bg = fill => `<p:bg><p:bgPr>${fill}<a:effectLst/></p:bgPr></p:bg>`;
      const gradient = '<a:gradFill><a:gsLst><a:gs pos="0"><a:srgbClr val="FF0000"/></a:gs><a:gs pos="100000"><a:srgbClr val="0000FF"/></a:gs></a:gsLst><a:lin ang="5400000" scaled="0"/></a:gradFill>';
      const picture = '<a:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></a:blipFill>';
      const pictureSlide = { bg: bg(picture), rels: [IMAGE_REL('rId2', 'image1.png')], shapes: sp({ id: 2, name: 'Voile', x: 100, y: 100, w: 300, h: 100, fill: '<a:solidFill><a:srgbClr val="FFFFFF"><a:alpha val="50000"/></a:srgbClr></a:solidFill>', text: para(run('x')) }) };
      const r = await run1({ media: { 'image1.png': TWO_TONE() }, master: { bg: bg(solid('1F2937')) }, slides: [{ bg: bg(solid('FFF2CC')) }, {}, { bg: bg(gradient) }, pictureSlide] });
      const { bad, expect } = checker();
      const slides = slidesOf(r.html);
      expect('un fond uni de la diapositive : #fff2cc', slides[0].props && slides[0].props.bg === '#fff2cc', slides[0].props);
      expect('sans fond à elle, la diapositive prend celui du masque : #1f2937', slides[1].props && slides[1].props.bg === '#1f2937', slides[1].props);
      expect('un dégradé du rouge au bleu : sa couleur moyenne #800080, comptée une fois', slides[2].props && slides[2].props.bg === '#800080' && reportOf(r).gradients === 1, { props: slides[2].props, report: r.report });
      const back = behind(slides[3].frames);
      expect('un fond en image : un cadre derrière le texte, qui couvre la page (élargi des marges d\'un cadre : -7,2, -3,6, 974,4 x 547,2)', back.length === 1 && near(back[0].x, -7.2) && near(back[0].y, -3.6) && near(back[0].w, 974.4) && near(back[0].h, 547.2), back.map(f => ({ x: f.x, y: f.y, w: f.w, h: f.h })));
      const size = back.length ? await imageSize(dataOf(back[0])) : null;
      expect('l\'image est amenée aux proportions de la page (16:9) sans rien perdre : 40 x 23, le rouge à gauche, le bleu à droite', !!size && size.w === 40 && size.h >= 22 && size.h <= 23 && sameColor(await pixel(dataOf(back[0]), 4, 10), [255, 0, 0]) && sameColor(await pixel(dataOf(back[0]), 36, 10), [0, 0, 255]), size);
      const veil = only(slides[3].frames)[0];
      expect('un voile blanc à demi transparent sur ce fond reste blanc et transparent à 50 % : l\'image se voit à travers, il n\'est plus mêlé à sa couleur moyenne', !!veil && veil.fill === '#ffffff' && veil.fillTr === 50, veil && { fill: veil.fill, fillTr: veil.fillTr });
      return result(bad);
    });

  add('pptx_import_notes_and_transitions_with_their_direction_and_duration',
    'Les notes de l\'intervenant (une ligne par paragraphe) et la transition de chaque diapositive : effet, côté d\'où elle arrive, durée (celle de PowerPoint 2010 comprise) ; un effet que l\'éditeur n\'a pas devient un fondu et se compte',
    async () => {
      const alt = (dur, effect) => `<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" Requires="p14"><p:transition spd="med" p14:dur="${dur}">${effect}</p:transition></mc:Choice><mc:Fallback><p:transition spd="med">${effect}</p:transition></mc:Fallback></mc:AlternateContent>`;
      const t = (spd, effect) => `<p:transition${spd ? ` spd="${spd}"` : ''}>${effect}</p:transition>`;
      const r = await run1({
        slides: [
          { notes: ['Première ligne', 'Deuxième ligne avec une apostrophe \' et un &'], transition: t('fast', '<p:fade/>') },
          { transition: t('slow', '<p:push dir="u"/>') },
          { transition: alt(1250, '<p:wipe dir="r"/>') },
          { transition: t('', '<p:checker dir="horz"/>') },
          { transition: t('med', '<p:cover dir="l"/>') },
          { transition: t('med', '<p:pull dir="d"/>') },
          { transition: t('med', '<p:zoom dir="in"/>') },
          {},
        ],
      });
      const { bad, expect } = checker();
      const props = slidesOf(r.html).map(slide => slide.props);
      const of = i => props[i] && `${props[i].transition}/${props[i].from}/${props[i].dur}`;
      expect('les notes : une ligne par paragraphe, apostrophe et & gardés', props[0].notes === 'Première ligne\nDeuxième ligne avec une apostrophe \' et un &', props[0].notes);
      expect('fondu rapide : fade, 400 ms', of(0) === 'fade/r/400', of(0));
      expect('poussé « vers le haut » : push, arrive du bas, 1 000 ms (lent)', of(1) === 'push/b/1000', of(1));
      expect('balayage à la durée de PowerPoint 2010 (p14:dur) : wipe, arrive de la gauche, 1 250 ms et non les 700 ms de « moyen »', of(2) === 'wipe/l/1250', of(2));
      expect('un effet inconnu (damier) : fondu, 700 ms par défaut, compté', of(3) === 'fade/r/700' && reportOf(r).transitions === 1, { got: of(3), report: r.report });
      expect('couvrir : cover ; découvrir : uncover (arrive du haut) ; zoom : zoom', of(4) === 'cover/r/700' && of(5) === 'uncover/t/700' && /^zoom\//.test(of(6)), [of(4), of(5), of(6)]);
      expect('une diapositive sans notes ni transition n\'a pas de repère', props[7] === null, props[7]);
      return result(bad);
    });

  add('pptx_import_shape_transitions_split_blinds_circle_diamond_plus_are_kept_a_cut_is_no_loss_and_they_go_back_out_with_the_export',
    'Les transitions à formes de PowerPoint (division et son orientation, stores, cercle, losange, croix) sont reprises avec leur choix ; une coupure sans effet (cut) ne perd rien et ne se compte pas, un passage « par le noir » ou un autre effet inconnu devient un fondu compté ; l\'export de l\'éditeur les réécrit',
    async () => {
      const t = effect => ({ transition: `<p:transition spd="med">${effect}</p:transition>` });
      const r = await run1({
        slides: [
          t('<p:split orient="vert" dir="out"/>'), t('<p:split orient="vert" dir="in"/>'), t('<p:split orient="horz" dir="out"/>'), t('<p:split orient="horz" dir="in"/>'), t('<p:split/>'),
          t('<p:blinds dir="horz"/>'), t('<p:blinds dir="vert"/>'), t('<p:blinds/>'),
          t('<p:circle/>'), t('<p:diamond/>'), t('<p:plus/>'),
          { transition: '<p:transition advTm="4000"><p:cut/></p:transition>' }, t('<p:cut thruBlk="1"/>'), t('<p:wedge/>'), {},
        ],
      });
      const { bad, expect } = checker();
      const props = slidesOf(r.html).map(slide => slide.props);
      const of = i => props[i] && `${props[i].transition}/${props[i].from}`;
      expect('la division dit son orientation et son sens : r (verticale vers l\'extérieur), l (verticale vers l\'intérieur), b (horizontale vers l\'extérieur), t (horizontale vers l\'intérieur) ; sans attribut : horizontale vers l\'extérieur', [0, 1, 2, 3, 4].map(of).join() === 'split/r,split/l,split/b,split/t,split/b', [0, 1, 2, 3, 4].map(of));
      expect('les stores : horizontaux r, verticaux b, horizontaux sans attribut', [5, 6, 7].map(of).join() === 'blinds/r,blinds/b,blinds/r', [5, 6, 7].map(of));
      expect('cercle, losange, croix', of(8) === 'circle/r' && of(9) === 'diamond/r' && of(10) === 'plus/r', [8, 9, 10].map(of));
      expect('une coupure sans effet ne laisse que le passage seul (4 s), sans transition', !!props[11] && !props[11].transition && props[11].advance === 4000, props[11]);
      expect('un passage par le noir et un effet inconnu (biseau) : deux fondus comptés, la coupure et les formes ne comptent pas', of(12) === 'fade/r' && of(13) === 'fade/r' && reportOf(r).transitions === 2, { report: r.report, a: of(12), b: of(13) });
      expect('la dernière diapositive, sans rien, n\'a pas de repère', props[14] === null, props[14]);
      await ExportEngines.ensure('pptx', 'pptxImport');
      await PageLayout.setMarginsMm(SlidesEntry.pageFor('presentation', null));
      const blob = await PptxExport.fromHtml(r.html, { marginsPt: PageLayout.getMarginsPt(), title: 'Essai' });
      const zip = await JSZip.loadAsync(await blob.arrayBuffer());
      const xml = async n => zip.file('ppt/slides/slide' + n + '.xml').async('string');
      const written = [];
      for (let n = 1; n <= 11; n += 1) written.push(((await xml(n)).match(/<p:(split|blinds|circle|diamond|plus)[^>]*\/>/) || [''])[0]);
      expect('l\'export réécrit chaque effet et son choix', written.join('|') === '<p:split orient="vert" dir="out"/>|<p:split orient="vert" dir="in"/>|<p:split orient="horz" dir="out"/>|<p:split orient="horz" dir="in"/>|<p:split orient="horz" dir="out"/>|<p:blinds dir="horz"/>|<p:blinds dir="vert"/>|<p:blinds dir="horz"/>|<p:circle/>|<p:diamond/>|<p:plus/>', written);
      const again = await PptxImport.fromBuffer(await blob.arrayBuffer());
      const back = slidesOf(again.html).map(slide => slide.props);
      expect('relu, le fichier réécrit redonne les mêmes effets et les mêmes choix, sans rien perdre', [0, 1, 2, 3, 5, 6, 8, 9, 10].every(i => back[i] && props[i] && back[i].transition === props[i].transition && back[i].from === props[i].from) && reportOf(again).transitions === undefined, { back: back.slice(0, 11).map(p => p && `${p.transition}/${p.from}`), report: again.report });
      return result(bad);
    });

  add('pptx_import_object_animations_apear_fade_fly_wipe_zoom_come_in_with_their_start_delay_and_order_the_rest_is_counted_and_they_go_back_out_with_the_export',
    'Les animations d\'objets de PowerPoint - entrée ou sortie d\'apparition, de fondu, de volée, de balayage et de zoom sur un objet entier - sont reprises avec leur côté, leur départ (clic, avec, après), leur durée, leur délai et leur ordre ; un paragraphe à la fois est repris sur le paragraphe (le test suivant) ; une emphase, une deuxième animation sur le même objet sont comptées ; un objet masqué est repris masqué, avec la sienne ; l\'export les réécrit (p:timing) et le fichier relu redit les mêmes',
    async () => {
      const effect = (spid, { preset = 10, cls = 'entr', sub = 0, node = 'clickEffect', delay = 0, dur = 500, tx = '' } = {}) => `<p:par><p:cTn id="9" presetID="${preset}" presetClass="${cls}" presetSubtype="${sub}" fill="hold" nodeType="${node}"><p:stCondLst><p:cond delay="${delay}"/></p:stCondLst><p:childTnLst>`
        + `<p:set><p:cBhvr><p:cTn id="10" dur="1" fill="hold"/><p:tgtEl><p:spTgt spid="${spid}">${tx}</p:spTgt></p:tgtEl></p:cBhvr></p:set>`
        + `<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="11" dur="${dur}"/><p:tgtEl><p:spTgt spid="${spid}">${tx}</p:spTgt></p:tgtEl></p:cBhvr></p:animEffect></p:childTnLst></p:cTn></p:par>`;
      const timing = effects => `<p:timing><p:tnLst><p:par><p:cTn id="1" nodeType="tmRoot"><p:childTnLst><p:seq><p:cTn id="2" nodeType="mainSeq"><p:childTnLst>${effects}</p:childTnLst></p:cTn></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>`;
      const box = (id, name, row, extra = {}) => sp(Object.assign({ id, name, x: 40 + (id % 4) * 200, y: 60 + row * 90, w: 160, h: 60, text: para(run(name)) }, extra));
      const first = [
        effect(2), effect(3, { preset: 2, sub: 8, node: 'withEffect' }), effect(4, { preset: 22, cls: 'exit', sub: 4, node: 'afterEffect', delay: 300, dur: 800 }), effect(5, { preset: 53 }), effect(6, { preset: 1, dur: 1 }),
        effect(7, { tx: '<p:txEl><p:pRg st="0" end="0"/></p:txEl>' }), effect(8, { preset: 6, cls: 'emph' }), effect(9), effect(9, { preset: 22 }), effect(10),
      ].join('');
      const second = [effect(4), effect(2, { node: 'clickEffect' }), effect(3, { node: 'clickEffect' }), effect(20)].join('');
      const r = await run1({
        slides: [
          { shapes: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((name, i) => box(i + 2, name, Math.floor(i / 3))).join('') + box(10, 'I', 3, { cnv: 'hidden="1"' }), timing: timing(first) },
          { shapes: ['X', 'Y', 'Z'].map((name, i) => box(i + 2, name, 0)).join('') + grp({ id: 20, x: 40, y: 300, w: 200, h: 60, cx: 40, cy: 300, cw: 200, ch: 60, children: box(21, 'P', 3, { x: 40, y: 300, w: 90, h: 60 }) + box(22, 'Q', 3, { x: 150, y: 300, w: 90, h: 60 }) }), timing: timing(second) },
        ],
      });
      const { bad, expect } = checker();
      const slides = slidesOf(r.html);
      const animOf = (slide, name) => (slide.frames.find(frame => frame.text === name) || {}).anim;
      expect('A, B, C, D, E : fondu au clic ; volée depuis la gauche avec la précédente ; balayage depuis le bas en SORTIE, après la précédente, 300 ms de délai, 0,8 s ; zoom ; apparition',
        ['A', 'B', 'C', 'D', 'E'].map(name => animOf(slides[0], name)).join('|') === 'fade|fly:l with|wipe:b out after d800 w300|zoom|appear', ['A', 'B', 'C', 'D', 'E'].map(name => animOf(slides[0], name)));
      expect('F (un paragraphe à la fois : l\'animation est sur son paragraphe, non sur le cadre) et G (emphase) n\'ont pas d\'animation de cadre, H garde la première des deux', !animOf(slides[0], 'F') && !animOf(slides[0], 'G') && animOf(slides[0], 'H') === 'fade', ['F', 'G', 'H'].map(name => animOf(slides[0], name)));
      expect('le rapport compte ce qui n\'est pas repris : l\'emphase, la deuxième animation de H (2) ; l\'objet masqué I est repris, masqué (lot 10c), avec son animation', reportOf(r).animations === 2 && !!slides[0].frames.find(frame => frame.text === 'I' && frame.el.getAttribute('data-ff-hidden') === '1') && animOf(slides[0], 'I') === 'fade', reportOf(r));
      expect('dans l\'ordre du fichier (la séquence ne suit pas le texte), chaque cadre dit sa place : Z (1), X (2), Y (3)', ['X', 'Y', 'Z'].map(name => animOf(slides[1], name)).join('|') === 'fade n2|fade n3|fade n1', ['X', 'Y', 'Z'].map(name => animOf(slides[1], name)));
      expect('un groupe animé anime tous ses objets ensemble : P part au clic, Q avec lui, à la même place (4)', animOf(slides[1], 'P') === 'fade n4' && animOf(slides[1], 'Q') === 'fade with n4', ['P', 'Q'].map(name => animOf(slides[1], name)));
      expect('quand la séquence suit le texte, aucune place n\'est écrite', !slides[0].frames.some(frame => /\bn\d/.test(frame.anim || '')), slides[0].frames.map(frame => frame.anim));
      await ExportEngines.ensure('pptx', 'pptxImport');
      await PageLayout.setMarginsMm(SlidesEntry.pageFor('presentation', null));
      const blob = await PptxExport.fromHtml(r.html, { marginsPt: PageLayout.getMarginsPt(), title: 'Essai' });
      const zip = await JSZip.loadAsync(await blob.arrayBuffer());
      const xml = await zip.file('ppt/slides/slide1.xml').async('string');
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      expect('le fichier réécrit est du XML valide', !doc.querySelector('parsererror'), (doc.querySelector('parsererror') || {}).textContent);
      const effects = Array.from(doc.getElementsByTagNameNS('*', 'cTn')).filter(node => node.getAttribute('presetID'));
      expect('il écrit un effet par animation reprise (A, B, C, D, E, le paragraphe de F, H, I), avec leur préréglage, leur classe et leur type',
        effects.map(node => [node.getAttribute('presetID'), node.getAttribute('presetClass'), node.getAttribute('nodeType')].join(':')).join(' ') === '10:entr:clickEffect 2:entr:withEffect 22:exit:afterEffect 53:entr:clickEffect 1:entr:clickEffect 10:entr:clickEffect 10:entr:clickEffect 10:entr:clickEffect', effects.map(node => node.getAttribute('presetID')));
      expect('le balayage depuis le bas se dit « wipe(down) » en sortie, la volée a ses deux axes', xml.includes('transition="out" filter="wipe(down)"') && xml.includes('<p:attrName>ppt_x</p:attrName>') && xml.includes('<p:attrName>ppt_y</p:attrName>'), '');
      expect('le délai est celui de l\'effet (300), la durée celle du comportement (800)', xml.includes('<p:cond delay="300"/>') && xml.includes('dur="800"'), '');
      expect('les formes à texte sont listées au bloc de construction (A à E, F, H et I), F un paragraphe à la fois (`build="p"`, la plage 0 à 0 de sa forme)', (xml.match(/<p:bldP /g) || []).length === 8 && (xml.match(/ build="p"/g) || []).length === 1 && (xml.match(/<p:pRg st="0" end="0"\/>/g) || []).length === 2, { bld: (xml.match(/<p:bldP /g) || []).length, p: (xml.match(/ build="p"/g) || []).length, range: (xml.match(/<p:pRg st="0" end="0"\/>/g) || []).length });
      expect('le pas est coupé à chaque clic : un seul pas pour A, B et C (B part avec A, C après), puis un par clic (D, E, F, H, I)', (doc.getElementsByTagNameNS('*', 'cond') && Array.from(doc.getElementsByTagNameNS('*', 'cond')).filter(c => c.getAttribute('delay') === 'indefinite').length) === 6, '');
      const again = await PptxImport.fromBuffer(await blob.arrayBuffer());
      const back = slidesOf(again.html);
      expect('relu, le fichier réécrit redit les mêmes animations sans rien compter de perdu', ['A', 'B', 'C', 'D', 'E', 'H'].map(name => animOf(back[0], name)).join('|') === 'fade|fly:l with|wipe:b out after d800 w300|zoom|appear|fade' && !again.report.some(item => item.key === 'animations'),
        { anims: ['A', 'B', 'C', 'D', 'E', 'H'].map(name => animOf(back[0], name)), report: again.report });
      const backF = (back[0].frames.find(frame => frame.text === 'F') || { el: document.createElement('div') }).el;
      expect('relu, le paragraphe de F est animé comme avant (sur le paragraphe, non sur le cadre) et le rapport ne compte plus rien de perdu pour lui', !backF.getAttribute('data-ff-anim') && (backF.querySelector('p[data-ff-anim]') || document.createElement('p')).getAttribute('data-ff-anim') === 'fade', backF.innerHTML);
      expect('l\'ordre de la deuxième diapositive et le groupe sont écrits puis relus (chaque objet du groupe devient son propre effet : Q, qui part avec P, a la place suivante)', ['X', 'Y', 'Z', 'P', 'Q'].map(name => animOf(back[1], name)).join('|') === 'fade n2|fade n3|fade n1|fade n4|fade with n5', ['X', 'Y', 'Z', 'P', 'Q'].map(name => animOf(back[1], name)));
      return result(bad);
    });

  add('pptx_import_one_paragraph_at_a_time_animates_each_paragraph_or_first_level_point_with_its_sub_points_in_the_files_order',
    'Un « paragraphe à la fois » de PowerPoint (une plage `pRg` par effet) anime chaque paragraphe de l\'éditeur, ou chaque point du premier niveau avec ses sous-points (le `li`) : le départ (clic, avec), l\'effet et l\'ordre du fichier sont repris sur le paragraphe lui-même, le cadre n\'est pas animé ; quand l\'ordre du fichier n\'est pas celui du texte, chaque paragraphe dit sa place ; une animation par mot ou par lettre est comptée au rapport',
    async (h) => {
      const effect = (spid, st, end, { preset = 10, node = 'clickEffect', sub = 0, tx = null } = {}) => `<p:par><p:cTn id="9" presetID="${preset}" presetClass="entr" presetSubtype="${sub}" fill="hold" nodeType="${node}"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>`
        + `<p:set><p:cBhvr><p:cTn id="10" dur="1" fill="hold"/><p:tgtEl><p:spTgt spid="${spid}">${tx === null ? `<p:txEl><p:pRg st="${st}" end="${end}"/></p:txEl>` : tx}</p:spTgt></p:tgtEl></p:cBhvr></p:set>`
        + `<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="11" dur="500"/><p:tgtEl><p:spTgt spid="${spid}">${tx === null ? `<p:txEl><p:pRg st="${st}" end="${end}"/></p:txEl>` : tx}</p:spTgt></p:tgtEl></p:cBhvr></p:animEffect></p:childTnLst></p:cTn></p:par>`;
      const timing = effects => `<p:timing><p:tnLst><p:par><p:cTn id="1" nodeType="tmRoot"><p:childTnLst><p:seq><p:cTn id="2" nodeType="mainSeq"><p:childTnLst>${effects}</p:childTnLst></p:cTn></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>`;
      const point = (text, level) => para(run(text), `lvl="${level}" marL="${342900 * (level + 1)}" indent="-342900"`, '<a:buChar char="•"/>');
      const list = textBox(40, 60, 400, 200, point('Un', 0) + point('Un-a', 1) + point('Deux', 0) + point('Trois', 0), { id: 2, name: 'Liste' });
      const plain = textBox(40, 300, 400, 80, para(run('Alpha')) + para(run('Beta')), { id: 3, name: 'Texte' });
      const r = await run1({
        slides: [
          // Dans l'ordre du texte : « Un » et son sous-point au clic, « Deux » en volée depuis la gauche, « Trois » avec lui, puis Alpha au clic et Beta avec lui.
          { shapes: list + plain, timing: timing(effect(2, 0, 1) + effect(2, 2, 2, { preset: 2, sub: 8 }) + effect(2, 3, 3, { node: 'withEffect' }) + effect(3, 0, 0) + effect(3, 1, 1, { node: 'withEffect' })) },
          // Pas dans l'ordre du texte : Beta d'abord, Alpha ensuite.
          { shapes: plain, timing: timing(effect(3, 1, 1) + effect(3, 0, 0)) },
          // Par lettre (non repris), et un paragraphe animé dont le cadre l'est aussi.
          { shapes: plain, timing: timing(effect(3, 0, 0, { tx: '<p:txEl><p:charRg st="0" end="2"/></p:txEl>' }) + effect(3, 1, 1, { tx: '' }) + effect(3, 0, 0)) },
        ],
      });
      const { bad, expect } = checker();
      const slides = slidesOf(r.html);
      const marks = (slide, name) => Array.from((slide.frames.find(frame => frame.text.startsWith(name)) || { el: document.createElement('div') }).el.querySelectorAll('[data-ff-anim]')).map(node => node.tagName + ':' + node.textContent.trim() + '=' + node.getAttribute('data-ff-anim'));
      expect('la liste : « Un » (avec son sous-point, le même point) au clic, « Deux » en volée depuis la gauche au clic, « Trois » avec lui - sur les LI, sans rang quand l\'ordre du fichier est celui du texte',
        marks(slides[0], 'Un').join('|') === 'LI:UnUn-a=fade|LI:Deux=fly:l|LI:Trois=fade with', marks(slides[0], 'Un'));
      expect('le texte : Alpha au clic et Beta avec lui, sur les P', marks(slides[0], 'Alpha').join('|') === 'P:Alpha=fade|P:Beta=fade with', marks(slides[0], 'Alpha'));
      expect('aucun cadre n\'est animé (c\'est le paragraphe) et aucune marque de travail ne reste dans le HTML', slides[0].frames.every(frame => !frame.anim) && !r.html.includes('data-pp-rank'), slides[0].frames.map(frame => frame.anim));
      expect('l\'ordre du fichier n\'est pas celui du texte : chaque paragraphe dit sa place, Beta (1) puis Alpha (2)', marks(slides[1], 'Alpha').join('|') === 'P:Alpha=fade n2|P:Beta=fade n1', marks(slides[1], 'Alpha'));
      expect('par lettre : non repris, compté avec son nom ; le cadre animé en entier et son paragraphe le sont tous les deux', reportOf(r).animations === 1 && slides[2].frames[0].anim === 'fade' && marks(slides[2], 'Alpha').join('|') === 'P:Alpha=fade', { report: reportOf(r), frame: slides[2].frames[0].anim, marks: marks(slides[2], 'Alpha') });
      const detail = detailOf(r, 'animations');
      expect('le détail dit pourquoi : « par mot ou par lettre (Texte) »', (detail.labels || []).some(label => /par mot ou par lettre|by word or by letter/.test(label.name || label.text || '') && /\(Texte\)/.test(label.name || label.text || '')), detail);
      // L'export réécrit les plages : la liste (« Un » avec son sous-point : 0 à 1, « Deux » : 2, « Trois » : 3) puis le texte (Alpha : 0, Beta : 1), chacun avec son départ ; le fichier relu redit les mêmes réglages.
      await ExportEngines.ensure('pptx', 'pptxImport');
      await PageLayout.setMarginsMm(SlidesEntry.pageFor('presentation', null));
      const blob = await PptxExport.fromHtml(r.html, { marginsPt: PageLayout.getMarginsPt(), title: 'Essai' });
      const zip = await JSZip.loadAsync(await blob.arrayBuffer());
      const doc = new DOMParser().parseFromString(await zip.file('ppt/slides/slide1.xml').async('string'), 'application/xml');
      const effects = Array.from(doc.getElementsByTagNameNS('*', 'cTn')).filter(node => node.getAttribute('presetID'));
      const rangeOf = (node) => { const range = node.getElementsByTagNameNS('*', 'pRg')[0]; return range ? range.getAttribute('st') + '-' + range.getAttribute('end') : ''; };
      expect('l\'export écrit un effet par paragraphe ou point : plages 0-1, 2-2, 3-3 (la liste) puis 0-0, 1-1 (le texte), départs clic, clic, avec, clic, avec ; « un paragraphe à la fois » au bloc de construction',
        effects.map(rangeOf).join(',') === '0-1,2-2,3-3,0-0,1-1' && effects.map(node => node.getAttribute('nodeType')).join(',') === 'clickEffect,clickEffect,withEffect,clickEffect,withEffect' && (new XMLSerializer().serializeToString(doc).match(/ build="p"/g) || []).length === 2,
        { ranges: effects.map(rangeOf), nodes: effects.map(node => node.getAttribute('nodeType')) });
      const again = await PptxImport.fromBuffer(await blob.arrayBuffer());
      const backSlides = slidesOf(again.html);
      expect('relu, le fichier réécrit redit les mêmes réglages sur les mêmes éléments, sans rien compter de perdu', marks(backSlides[0], 'Un').join('|') === marks(slides[0], 'Un').join('|') && marks(backSlides[0], 'Alpha').join('|') === marks(slides[0], 'Alpha').join('|') && !again.report.some(item => item.key === 'animations'),
        { list: marks(backSlides[0], 'Un'), text: marks(backSlides[0], 'Alpha'), report: again.report });
      const html = await inEditor(h, r);
      expect('l\'éditeur garde les réglages : trois points de liste et deux paragraphes de la première diapositive', (html.match(/<(li|p)\b[^>]*data-ff-anim=/g) || []).length >= 5 && /<li[^>]*data-ff-anim="fade"/.test(html) && /<li[^>]*data-ff-anim="fly:l"/.test(html), (html.match(/data-ff-anim="[^"]*"/g) || []));
      return result(bad);
    });

  add('pptx_import_a_detailed_free_shape_is_kept_only_if_its_drawing_survives_the_reading_filter',
    'Une forme libre très détaillée n\'est reprise que si son dessin (fond et trait) passe encore le nettoyage du HTML de la Lecture (30 000 caractères d\'adresse au plus) : sinon elle disparaîtrait à la Lecture ; elle reste alors un rectangle, compté au rapport. Aucune forme reprise ne perd son image au nettoyage',
    async () => {
      const pt = (x, y) => `<a:pt x="${x}" y="${y}"/>`;
      const poly = points => `<a:moveTo>${pt(...points[0])}</a:moveTo>${points.slice(1).map(p => `<a:lnTo>${pt(...p)}</a:lnTo>`).join('')}<a:close/>`;
      const geometry = points => `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="1000" h="1000">${poly(points)}</a:path></a:pathLst></a:custGeom>`;
      const around = n => Array.from({ length: n }, (_, i) => [Math.round(500 + 480 * Math.cos(i * 2.399963)), Math.round(500 + 480 * Math.sin(i * 2.399963))]);
      // Des formes de plus en plus détaillées au trait simple, puis deux au trait composé (trois bandes : le dessin du trait pèse trois fois plus).
      const triple = `<a:ln w="${emu(6)}" cmpd="tri">${solid('2F5597')}</a:ln>`;
      const items = [[100, ''], [600, ''], [1000, ''], [1500, ''], [1900, ''], [2600, ''], [3200, ''], [300, triple], [800, triple], [1300, triple]]
        .map(([n, line]) => ({ n, line: line || ln(2, solid('2F5597')), compound: !!line }));
      const r = await run1({ slides: [{ shapes: items.map((it, i) => sp({ id: 2 + i, name: 'Libre ' + it.n, x: 20, y: 20, w: 300, h: 200, prst: '', fill: solid('FFC000'), line: it.line, geom: geometry(around(it.n)) })).join('') }] });
      const { bad, expect } = checker();
      const frames = slidesOf(r.html)[0].frames;
      const kept = HtmlSanitize.parseInert(HtmlSanitize.clean(r.html));
      const styled = Array.from(kept.querySelectorAll('.pp-free-frame'));
      const free = frames.map(f => ShapePresets.isCustom(f.shape));
      const artOf = el => ({ fill: el.style.getPropertyValue('--ff-fill-art'), line: el.style.getPropertyValue('--ff-art') });
      const label = (it, i) => it.n + (it.compound ? ' (trait composé)' : '') + (free[i] ? ' : forme libre' : ' : rectangle');
      const lost = items.map((it, i) => (free[i] && (!artOf(styled[i]).fill || !artOf(styled[i]).line)) ? label(it, i) : '').filter(Boolean);
      const plain = items.map((it, i) => i).filter(i => !items[i].compound);
      expect('dix formes, toutes là', frames.length === items.length, frames.length);
      expect('les plus simples sont des formes libres : 100, 600 et 1 000 points au trait simple, 300 au trait composé', free[0] && free[1] && free[2] && free[7], items.map(label).map((t, i) => t));
      expect('aucune forme reprise ne perd son fond ni son trait au nettoyage du HTML de la Lecture', lost.length === 0, lost);
      expect('un trait composé à 1 300 points (dessin de trois bandes) est refusé alors que le nom ne dépasse pas 24 000 caractères : rectangle', !free[9], label(items[9], 9));
      expect('la limite tombe entre deux tailles voisines au trait simple : reprises d\'abord, rectangles ensuite', plain.every((i, k) => k === 0 || !(free[i] && !free[plain[k - 1]])), plain.map(i => label(items[i], i)));
      expect('les plus détaillées restent des rectangles (3 200 points)', !free[6], label(items[6], 6));
      expect('chaque forme refusée est comptée une fois au rapport', reportOf(r).shapes === free.filter(v => !v).length, { report: r.report, free });
      return result(bad);
    });

  add('pptx_import_baked_pictures_keep_a_reasonable_weight_on_a_real_sized_photo',
    'Une photo de 3000 x 2000 points (un JPEG de plusieurs centaines de Ko) rognée en ellipse, avec ombre et bordure, ne devient pas une image démesurée : le PNG cuit, réduit à deux fois la définition de son affichage, pèse au plus trois fois le JPEG d\'origine et moins de 2 Mo ; un simple niveau de gris reste un JPEG',
    async () => {
      // Un « vrai » cas : des dégradés, des formes et du bruit comme une photo (un aplat compresserait à rien).
      const canvas = document.createElement('canvas');
      canvas.width = 3000;
      canvas.height = 2000;
      const g = canvas.getContext('2d');
      const sky = g.createLinearGradient(0, 0, 0, 2000);
      sky.addColorStop(0, '#2b6cb0'); sky.addColorStop(0.55, '#bee3f8'); sky.addColorStop(0.56, '#38a169'); sky.addColorStop(1, '#22543d');
      g.fillStyle = sky;
      g.fillRect(0, 0, 3000, 2000);
      let seed = 7;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      for (let i = 0; i < 6000; i++) { g.fillStyle = `hsla(${Math.round(rnd() * 360)}, 40%, ${30 + Math.round(rnd() * 50)}%, 0.35)`; g.beginPath(); g.arc(rnd() * 3000, rnd() * 2000, 4 + rnd() * 40, 0, 7); g.fill(); }
      const jpeg = canvas.toDataURL('image/jpeg', 0.85);
      const original = Math.round((jpeg.length - jpeg.indexOf(',') - 1) * 3 / 4);
      const shadow = '<a:effectLst><a:outerShdw blurRad="127000" dist="63500" dir="2700000" algn="tl" rotWithShape="0"><a:srgbClr val="000000"><a:alpha val="50000"/></a:srgbClr></a:outerShdw></a:effectLst>';
      const border = '<a:ln w="38100"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln>';
      const ellipse = '<a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom>';
      const photo = (id, extra) => pic(Object.assign({ id, x: 40, y: 40, w: 300, h: 200 }, extra));
      const r = await run1({
        media: { 'image1.jpeg': jpeg.split(',')[1] },
        slides: [
          { rels: [IMAGE_REL('rId2', 'image1.jpeg')], shapes: photo(2, { geom: ellipse, spPrInner: shadow + border }) },
          { rels: [IMAGE_REL('rId2', 'image1.jpeg')], shapes: photo(2, { blip: '<a:grayscl/>' }) },
        ],
      });
      const { bad, expect } = checker();
      const [a, b] = slidesOf(r.html);
      const bytesOf = (data) => Math.round((data.length - data.indexOf(',') - 1) * 3 / 4);
      const baked = bytesOf(dataOf(a.frames[0]));
      const gray = bytesOf(dataOf(b.frames[0]));
      const size = await imageSize(dataOf(a.frames[0]));
      expect('l\'ellipse avec ombre et bordure est un PNG', /^data:image\/png/.test(dataOf(a.frames[0])), dataOf(a.frames[0]).slice(0, 30));
      expect(`son poids : ${baked} o (${size.w} x ${size.h} points) pour un JPEG de ${original} o : au plus trois fois l\'original et moins de 2 Mo`, baked <= original * 3 && baked < 2 * 1024 * 1024, { original, baked, size });
      expect(`le niveau de gris reste un JPEG de ${gray} o, au plus l\'original`, /^data:image\/jpeg/.test(dataOf(b.frames[0])) && gray <= original, { original, gray });
      return result(bad);
    });

  add('pptx_import_hidden_slides_and_automatic_advance_are_kept_and_go_back_out_with_the_export',
    'Une diapositive masquée (show="0") et le passage seul à la suivante (advTm, avec ou sans effet, dans le contenu de remplacement de PowerPoint 2010 comprise) sont repris au repère de la diapositive, sans ligne au rapport, bornés comme l\'éditeur les borne ; l\'export PowerPoint de l\'éditeur les réécrit (show="0", advTm sur chaque forme de la transition, une transition vide quand il n\'y a pas d\'effet) et l\'import les relit à l\'identique',
    async () => {
      const alt = (attrs, effect) => `<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" Requires="p14"><p:transition spd="med" p14:dur="800"${attrs}>${effect}</p:transition></mc:Choice><mc:Fallback><p:transition spd="med"${attrs}>${effect}</p:transition></mc:Fallback></mc:AlternateContent>`;
      const r = await run1({
        slides: [
          { show: false },
          { transition: '<p:transition advTm="2500"/>' },
          { show: false, transition: alt(' advTm="7000"', '<p:push dir="r"/>') },
          { transition: '<p:transition advTm="0"/>' },
          { transition: '<p:transition advTm="999999999"/>' },
          { transition: '<p:transition advTm="1234" advClick="0"><p:fade/></p:transition>' },
          { transition: '<p:transition advTm="30"/>' },
          {},
        ],
      });
      const { bad, expect } = checker();
      const props = slidesOf(r.html).map(slide => slide.props);
      const of = i => (props[i] ? `${props[i].hidden ? 'H' : '-'}${props[i].advance}${props[i].transition ? '/' + props[i].transition : ''}` : null);
      expect('masquée seule : un repère qui ne dit que le masquage', of(0) === 'H0', of(0));
      expect('passage seul sans effet : 2 500 ms, aucune transition', of(1) === '-2500', of(1));
      expect('masquée, poussée de 800 ms et passage seul après 7 s dans le contenu de remplacement : les trois', of(2) === 'H7000/push' && props[2].dur === 800, props[2]);
      expect('0 ms vaut « au clic » (pas de repère), 999 999 999 ms est borné à 1 h, 1 234 ms au pas de 100 ms : 1 200', props[3] === null && of(4) === '-3600000' && of(5) === '-1200/fade', [of(3), of(4), of(5)]);
      expect('un temps plus court que le minimum (30 ms) passe seul au bout de 100 ms, il ne devient pas « au clic » ; l\'éditeur borne de même', of(6) === '-100' && SlideProps.normalized({ advance: 30 }).advance === 100 && SlideProps.normalized({ advance: 0 }).advance === 0 && SlideProps.normalized({ advance: -5 }).advance === 0, [of(6), SlideProps.normalized({ advance: 30 }).advance]);
      expect('une diapositive sans rien n\'a pas de repère', props[7] === null, props[7]);
      expect('une seule ligne au rapport : « advClick="0" » (le clic ne passait pas, il passe), le masquage et le minutage sont repris', reportOf(r).hidden === undefined && reportOf(r).timings === undefined && Object.keys(reportOf(r)).join() === 'advanceClick' && reportOf(r).advanceClick === 1, r.report);
      expect('les genres « hidden » et « timings » ne sont plus dans le rapport', !PptxImport.REPORT_KEYS.includes('hidden') && !PptxImport.REPORT_KEYS.includes('timings'), PptxImport.REPORT_KEYS);
      // L'aller-retour : l'export de l'éditeur réécrit ce qu'il a lu.
      await ExportEngines.ensure('pptx', 'pptxImport');
      await PageLayout.setMarginsMm(SlidesEntry.pageFor('presentation', null));
      const blob = await PptxExport.fromHtml(r.html, { marginsPt: PageLayout.getMarginsPt(), title: 'Essai' });
      const zip = await JSZip.loadAsync(await blob.arrayBuffer());
      const xml = async n => zip.file('ppt/slides/slide' + n + '.xml').async('string');
      const s1 = await xml(1);
      const s2 = await xml(2);
      const s3 = await xml(3);
      expect('l\'export écrit show="0" sur la diapositive masquée, rien sur les autres', /<p:sld [^>]*show="0"/.test(s1) && !/ show="0"/.test(s2) && /<p:sld [^>]*show="0"/.test(s3), [s1.slice(0, 200), s2.slice(0, 200)]);
      expect('sans effet : une transition vide qui porte advTm="2500"', /<p:transition advTm="2500"\/>/.test(s2) && !/<p:transition advTm="2500"\/>/.test(s1), s2.slice(-200));
      expect('avec un effet : advTm sur la transition de PowerPoint 2010 et sur son repli', (s3.match(/advTm="7000"/g) || []).length === 2 && /<p:push dir="r"\/>/.test(s3), s3.slice(-500));
      const again = await PptxImport.fromBuffer(await blob.arrayBuffer());
      const back = slidesOf(again.html).map(slide => slide.props);
      const ofBack = i => (back[i] ? `${back[i].hidden ? 'H' : '-'}${back[i].advance}${back[i].transition ? '/' + back[i].transition : ''}` : null);
      expect('et l\'import relit les trois diapositives à l\'identique : H0, -2500, H7000/push', ofBack(0) === 'H0' && ofBack(1) === '-2500' && ofBack(2) === 'H7000/push', [ofBack(0), ofBack(1), ofBack(2)]);
      expect('l\'aller-retour ne laisse rien au rapport', again.report.length === 0, again.report);
      return result(bad);
    });

  add('pptx_import_master_and_layout_decor_goes_behind_the_text',
    'Les objets du masque et de la mise en page qui ne sont pas des espaces réservés (bandeau, texte fixe) sont recopiés DERRIÈRE le texte de chaque diapositive qui les montre ; jamais l\'espace réservé ; pas quand la diapositive (ou la mise en page, pour le masque) masque les graphiques d\'arrière-plan',
    async () => {
      const masterShapes = sp({ id: 20, name: 'Bandeau', x: 0, y: 0, w: 960, h: 40, fill: scheme('accent1') })
        + textBox(40, 500, 300, 30, para(run('Pied du masque', 'sz="1200"')), { id: 21 })
        + sp({ id: 2, name: 'Titre', x: 50, y: 60, w: 860, h: 70, ph: '<p:ph type="title"/>', prst: '', text: para(run('Cliquez pour modifier le titre')) });
      const layoutShapes = sp({ id: 30, name: 'Bas', x: 0, y: 500, w: 960, h: 40, fill: scheme('accent2') })
        + sp({ id: 31, name: 'Texte', x: 60, y: 140, w: 840, h: 340, ph: '<p:ph type="body" idx="1"/>', prst: '', text: para(run('Texte de la mise en page')) });
      const own = textBox(100, 200, 300, 40, para(run('Propre', 'sz="2000"')));
      const full = await run1({ master: { shapes: masterShapes }, layout: { shapes: layoutShapes }, slides: [{ shapes: own }, { shapes: own, showMasterSp: false }, { shapes: own }] });
      const { bad, expect } = checker();
      const slides = slidesOf(full.html);
      const names = slide => behind(slide.frames).map(f => f.text.trim() || f.fill).join(',');
      expect('la diapositive 1 montre le décor du masque (bandeau accent1, pied) puis celui de la mise en page (bandeau accent2) : trois cadres derrière le texte', names(slides[0]) === '#4472c4,Pied du masque,#ed7d31', names(slides[0]));
      expect('le bandeau du masque est à sa place (0, 0, 960 x 40) ; chaque copie est « derrière le texte »', near(behind(slides[0].frames)[0].x, 0) && near(behind(slides[0].frames)[0].w, 960) && near(behind(slides[0].frames)[0].h, 40) && behind(slides[0].frames).every(f => f.layer === 'behind'), behind(slides[0].frames).map(f => ({ x: f.x, w: f.w, h: f.h })));
      expect('le texte de la diapositive vient après le décor, et n\'est pas derrière', only(slides[0].frames).length === 1 && /Propre/.test(only(slides[0].frames)[0].text) && slides[0].frames[slides[0].frames.length - 1].layer !== 'behind', slides[0].frames.map(f => f.layer));
      expect('« Masquer les graphiques d\'arrière-plan » (showMasterSp="0" sur la diapositive) : aucun décor', behind(slides[1].frames).length === 0 && only(slides[1].frames).length === 1, names(slides[1]));
      expect('la diapositive 3 a de nouveau tout son décor', names(slides[2]) === names(slides[0]), names(slides[2]));
      expect('les espaces réservés du masque et de la mise en page ne sont jamais recopiés', !/Cliquez|Texte de la mise/.test(full.html));
      expect('rien à dire dans le rapport', full.report.length === 0, full.report);
      const layoutOnly = await run1({ master: { shapes: masterShapes }, layout: { shapes: layoutShapes, showMasterSp: false }, slides: [{ shapes: own }] });
      expect('une mise en page qui masque les graphiques du masque ne montre que les siens : le seul bandeau accent2', names(slidesOf(layoutOnly.html)[0]) === '#ed7d31', names(slidesOf(layoutOnly.html)[0]));
      return result(bad);
    });

  // --- Le texte tel que l'éditeur le pose --------------------------------------------------------------------------------------------------------------------------------------------------
  // La feuille de la page dans l'éditeur : son haut, son zoom ; une position en points depuis le haut de la page.
  function sheet() {
    const el = document.querySelector('#editor-container .v2-page-sheet') || document.querySelector('#editor-container .tiptap');
    const rect = el.getBoundingClientRect();
    const size = PageLayout.getPageSizePt();
    return { rect, zoom: rect.width / (size.width * 4 / 3), size };
  }
  const topPt = (el, s) => (el.getBoundingClientRect().top - s.rect.top) / s.zoom * 0.75;
  const heightPt = (el, s) => el.getBoundingClientRect().height / s.zoom * 0.75;

  add('pptx_import_text_is_reduced_to_fit_its_box_and_anchored_text_goes_down',
    'Un texte plus haut que sa boîte (l\'interligne de l\'éditeur est de 1,42, celui de PowerPoint de 1,2) est réduit jusqu\'à y tenir, et l\'éditeur le pose à cette hauteur ; la réduction de PowerPoint (normAutofit) est gardée ; un texte posé en bas ou au centre de sa boîte a sa boîte descendue',
    async (h) => {
      const para20 = text => para(run(text, 'sz="2000"'));
      const r = await run1({
        slides: [{
          shapes: textBox(40, 100, 300, 50, para20('Premier paragraphe') + para20('Deuxième paragraphe'), { id: 2 })
            + textBox(400, 100, 300, 50, para(run('Déjà réduit par PowerPoint', 'sz="2400"')), { id: 3, bodyXml: '<a:normAutofit fontScale="62500" lnSpcReduction="20000"/>' })
            + textBox(40, 300, 300, 200, para20('En bas'), { id: 4, body: 'anchor="b"' })
            + textBox(400, 300, 300, 200, para20('Au milieu'), { id: 5, body: 'anchor="ctr"' }),
        }],
      });
      const { bad, expect } = checker();
      const [tall, scaled, bottom, middle] = slidesOf(r.html)[0].frames;
      const size = /font-size: ([\d.]+)pt/.exec(tall.inner);
      expect('le texte trop haut est réduit : entre 12 pt (le plancher, 60 %) et 20 pt exclu', !!size && Number(size[1]) >= 12 && Number(size[1]) < 20, tall.inner);
      expect('le rapport compte ce texte réduit, et lui seul (celui de PowerPoint a déjà sa réduction)', reportOf(r).shrunk === 1, r.report);
      expect('la réduction de PowerPoint (62,5 %) est gardée : 24 pt devient 15 pt', /font-size: 15pt/.test(scaled.inner), scaled.inner);
      expect('un texte posé en bas : sa boîte est descendue à la hauteur de son texte, qui finit à 500 pt (le bas de la boîte d\'origine)', near(bottom.y + bottom.h, 500, 1) && bottom.h < 60 && bottom.h > 25, { y: bottom.y, h: bottom.h });
      expect('un texte posé au milieu : sa boîte est descendue de la même façon, centrée dans l\'ancienne (300 à 500)', near(middle.y + middle.h / 2, 400, 1) && middle.h < 60, { y: middle.y, h: middle.h });
      // Dans l'éditeur : le cadre réduit ne dépasse pas la hauteur du fichier, à quelques points près.
      await inEditor(h, r);
      const s = sheet();
      const box = document.querySelector('.tiptap .pp-free-frame .pp-free-frame-box');
      expect('dans l\'éditeur, la boîte du texte réduit mesure 50 pt (3 % de plus au plus), pas les 64 pt qu\'il aurait à sa taille d\'origine', !!box && heightPt(box, s) <= 50 * 1.06 + 1, box && heightPt(box, s));
      return result(bad);
    });

  add('pptx_import_small_text_keeps_powerpoints_line_height_so_a_dense_table_or_a_box_is_not_shrunk_for_nothing',
    'Retour d\'Antoine du 20/11 (« Tableau de bord des RH » : 28 lignes de 18 pt, texte de 9 pt) : l\'éditeur pose chaque ligne au moins à 10,5 pt fois l\'interligne, un texte plus petit y avait donc des lignes trop hautes ; l\'import ramène l\'interligne au rapport de la taille posée au corps de l\'éditeur, la ligne mesure ce que PowerPoint lui donne, le tableau tient dans sa hauteur à sa taille d\'origine et un texte de 9 pt tient dans sa boîte sans réduction',
    async (h) => {
      const rows = [];
      for (let i = 0; i < 28; i++) rows.push({ h: 18, cells: ['Gouvernance / impacts', 'Chargée de programme', 'DIESE - RIPI', 'Hélène Schwalm'].map(text => ({ text, attrs: 'sz="900" b="1"' })) });
      const lines = n => Array.from({ length: n }, (_, i) => para(run('Ligne ' + (i + 1) + ' de neuf points', 'sz="900"'))).join('');
      const r = await run1({ slides: [{ shapes: table({ x: 40, y: 20, cols: [165, 290, 190, 215], rows }) }, { shapes: textBox(40, 100, 300, 5 * 9 * 1.2 + 7.2, lines(5), { id: 2 }) }] });
      const { bad, expect } = checker();
      const slides = slidesOf(r.html);
      const grid = slides[0].tableFrames[0];
      const sizes = Array.from(new Set(Array.from(grid.el.querySelectorAll('[style*="font-size"]')).map(el => /font-size: ([\d.]+)pt/.exec(el.getAttribute('style'))[1])));
      expect('le tableau garde son texte à 9 pt (aucune réduction) : ni taille de 5,4 pt ni mention au rapport', sizes.join() === '9' && !reportOf(r).shrunk, { sizes, report: r.report });
      expect('le tableau mesure sa hauteur du fichier, 28 x 18 pt = 504 pt (3 % de plus au plus), marges du cadre comprises', grid.h <= 504 * 1.03 + 2 * 3.6 + 1, grid.h);
      const box = slides[1].frames[0];
      expect('un texte de 9 pt sur cinq lignes tient dans sa boîte de 61,2 pt : taille gardée à 9 pt', /font-size: 9pt/.test(box.inner) && !/font-size: (?!9pt)/.test(box.inner), box.inner.slice(0, 200));
      await inEditor(h, r);
      const s = sheet();
      const frames = Array.from(document.querySelectorAll('.tiptap .pp-free-frame .pp-free-frame-box'));
      const tableBox = frames.find(el => el.querySelector('table'));
      expect('dans l\'éditeur, le tableau mesure 504 pt à 3 % près : les lignes ne dépassent pas leur hauteur', !!tableBox && heightPt(tableBox, s) <= 504 * 1.03 + 2 * 3.6 + 1, tableBox && heightPt(tableBox, s));
      return result(bad);
    });

  add('pptx_import_tables_are_free_frames_at_their_exact_place',
    'Un tableau est un tableau de l\'éditeur (colonnes, hauteurs, cases fusionnées, fond, alignement) posé dans un cadre libre à sa place exacte sur la diapositive ; les marges de la page restent celles de l\'éditeur, aucune ligne vide ne le pousse et le rapport n\'a rien à dire',
    async (h) => {
      const r = await run1({
        slides: [
          { shapes: table({ x: 60, y: 150, cols: [200, 200, 200], rows: [
            { h: 40, cells: [{ text: 'Entête', span: 3, attrs: 'sz="1400" b="1"' }, { hMerge: true }, { hMerge: true }] },
            { h: 40, cells: [{ text: 'A', rowSpan: 2 }, { text: 'B', fill: 'FFFF00' }, { text: 'C', anchor: 'ctr' }] },
            { h: 40, cells: [{ vMerge: true }, { text: 'E' }, { text: 'F' }] },
          ] }) },
          { shapes: table({ x: 300, y: 100, cols: [150, 150], rows: [{ h: 30, cells: [{ text: 'X' }, { text: 'Y' }] }] }) },
        ],
      });
      const { bad, expect } = checker();
      const [first, second] = slidesOf(r.html);
      const t = first.tables[0];
      expect('un tableau de trois lignes dans le texte de la diapositive 1, un dans le texte de la 2', !!t && first.tables.length === 1 && second.tables.length === 1 && t.rows.length === 3, [first.tables.length, second.tables.length]);
      expect('l\'entête est une seule case de trois colonnes', t.rows[0].cells.length === 1 && t.rows[0].cells[0].colSpan === 3 && t.rows[0].cells[0].getAttribute('colwidth') === '267,267,267', t.rows[0].cells[0].outerHTML.slice(0, 120));
      expect('la case « A » couvre deux lignes, « B » est jaune, « C » centrée en hauteur', t.rows[1].cells.length === 3 && t.rows[1].cells[0].rowSpan === 2 && t.rows[1].cells[1].style.backgroundColor === 'rgb(255, 255, 0)' && t.rows[1].cells[2].getAttribute('data-valign') === 'middle', t.rows[1].innerHTML.slice(0, 300));
      expect('la troisième ligne n\'a que « E » et « F » (la case « A » passe dessous)', t.rows[2].cells.length === 2 && /E/.test(t.rows[2].cells[0].textContent), t.rows[2].textContent);
      expect('chaque ligne a sa hauteur du fichier (40 pt = 53 px)', Array.from(t.rows).every(row => row.getAttribute('data-row-height') === '53'), Array.from(t.rows).map(row => row.getAttribute('data-row-height')));
      expect('les marges de la page sont celles de l\'éditeur (aucune n\'est dite)', r.page.left === undefined && r.page.right === undefined && r.page.top === undefined && r.page.bottom === undefined, r.page);
      expect('chaque tableau a son cadre libre à sa place du fichier (le tableau y est reculé des marges du cadre) : 52,8 pt et 146,4 pt pour le premier, 292,8 pt et 96,4 pt pour le second', first.tableFrames.length === 1 && near(first.tableFrames[0].x, 52.8, 0.1) && near(first.tableFrames[0].y, 146.4, 0.1) && near(first.tableFrames[0].w, 614.4, 0.1) && second.tableFrames.length === 1 && near(second.tableFrames[0].x, 292.8, 0.1) && near(second.tableFrames[0].y, 96.4, 0.1), [first.tableFrames, second.tableFrames].map(f => f.map(m => [m.x, m.y, m.w, m.h])));
      expect('le cadre est au moins aussi haut que le tableau (120 pt) et le rapport ne dit rien', first.tableFrames[0].h >= 120 + 7.2 - 0.1 && r.report.length === 0, [first.tableFrames[0].h, r.report]);
      expect('le texte de la diapositive n\'est que le paragraphe vide qui finit la diapositive : aucun mot, aucune ligne vide pour pousser le tableau', first.flow.length === 1 && first.flow[0].tagName === 'P' && first.flow[0].textContent.trim() === '', first.flow.map(el => el.textContent));
      // Dans l'éditeur : le tableau est à 150 pt du haut de la page, à 60 pt de son bord gauche, large de 600 pt.
      await inEditor(h, r);
      const s = sheet();
      const table1 = document.querySelector('.tiptap table');
      expect('dans l\'éditeur, le premier tableau est à 150 pt du haut de la page (à 3 pt près) et large de 600 pt', !!table1 && near(topPt(table1, s), 150, 3) && near(table1.getBoundingClientRect().width / s.zoom * 0.75, 600, 2), table1 && { top: topPt(table1, s), width: table1.getBoundingClientRect().width / s.zoom * 0.75 });
      expect('et à 60 pt du bord gauche de la page', !!table1 && near((table1.getBoundingClientRect().left - s.rect.left) / s.zoom * 0.75, 60, 2), table1 && (table1.getBoundingClientRect().left - s.rect.left) / s.zoom * 0.75);
      return result(bad);
    });

  add('pptx_import_cells_after_a_merged_cell_keep_their_own_column',
    'Dans un tableau de PowerPoint, la case qui s\'étend sur deux colonnes est suivie dans le fichier d\'une case de remplissage (hMerge) ; les cases d\'après gardent leur colonne : ni décalées d\'un cran ni perdues (quatre colonnes, la fusion en deuxième position, puis une fusion à la fin de la ligne)',
    async () => {
      const r = await run1({
        slides: [{ shapes: table({ x: 60, y: 100, cols: [100, 150, 200, 250], rows: [
          { h: 30, cells: [{ text: 'A' }, { text: 'BC', span: 2 }, { hMerge: true }, { text: 'D' }] },
          { h: 30, cells: [{ text: 'E', span: 2 }, { hMerge: true }, { text: 'G' }, { text: 'H' }] },
          { h: 30, cells: [{ text: 'I' }, { text: 'J' }, { text: 'KL', span: 2 }, { hMerge: true }] },
          { h: 30, cells: [{ text: 'M' }, { text: 'N' }, { text: 'O' }, { text: 'P' }] },
        ] }) }],
      });
      const { bad, expect } = checker();
      const [first] = slidesOf(r.html);
      const t = first.tables[0];
      const row = n => Array.from(t.rows[n].cells).map(cell => cell.textContent + (cell.colSpan > 1 ? '/' + cell.colSpan : '') + ':' + cell.getAttribute('colwidth'));
      const px = pt => String(Math.round(pt / 0.75));
      // 100 + 150 + 200 + 250 pt = 700 pt, ramenés à la largeur du tableau (un tableau de 700 pt n\'est pas réduit) : chaque case porte la largeur de SA colonne.
      expect('la ligne 1 : A (colonne 1), BC sur les colonnes 2 et 3, D (colonne 4)', JSON.stringify(row(0)) === JSON.stringify(['A:' + px(100), 'BC/2:' + px(150) + ',' + px(200), 'D:' + px(250)]), row(0));
      expect('la ligne 2 : E sur les colonnes 1 et 2, G (colonne 3), H (colonne 4)', JSON.stringify(row(1)) === JSON.stringify(['E/2:' + px(100) + ',' + px(150), 'G:' + px(200), 'H:' + px(250)]), row(1));
      expect('la ligne 3 : I, J, puis KL sur les colonnes 3 et 4 (la fusion finit la ligne)', JSON.stringify(row(2)) === JSON.stringify(['I:' + px(100), 'J:' + px(150), 'KL/2:' + px(200) + ',' + px(250)]), row(2));
      expect('la ligne 4, sans fusion, est inchangée : quatre cases', JSON.stringify(row(3)) === JSON.stringify(['M:' + px(100), 'N:' + px(150), 'O:' + px(200), 'P:' + px(250)]), row(3));
      return result(bad);
    });

  // --- Le rapport et les limites ----------------------------------------------------------------------------------------------------------------------------------------------------------
  // Un fichier qui porte un objet de chaque genre que l'import ne reprend pas tel quel (le rapport en compte dix-huit) : le cas du rapport l'importe, le test à la vraie souris (window.PptxFixtures)
  // le donne à choisir pour voir la fenêtre au rapport le plus long.
  function everyKindOfObject() {
    const MC = 'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"';
    const frame = (uri, inner = '', name = 'Objet') => `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="30" name="${name}"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>${xfrm(100, 100, 200, 100, '', 'p:xfrm')}<a:graphic><a:graphicData uri="${uri}">${inner}</a:graphicData></a:graphic></p:graphicFrame>`;
    const timing = '<p:timing><p:tnLst><p:par><p:cTn id="1" nodeType="clickEffect"/></p:par><p:par><p:cTn id="2" nodeType="withEffect"/></p:par><p:par><p:cTn id="3" nodeType="afterEffect"/></p:par><p:par><p:cTn id="4" nodeType="mainSeq"/></p:par></p:tnLst></p:timing>';
    const equation = `<mc:AlternateContent ${MC} xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><mc:Choice Requires="a14"><p:sp><p:nvSpPr><p:cNvPr id="40" name="Équation"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(10, 10, 100, 40)}</p:spPr><p:txBody><a:bodyPr/><a:p><m:oMathPara><m:oMath><m:r><m:t>x</m:t></m:r></m:oMath></m:oMathPara></a:p></p:txBody></p:sp></mc:Choice><mc:Fallback/></mc:AlternateContent>`;
    const gradientShape = sp({ id: 41, name: 'Dégradé', x: 400, y: 300, w: 100, h: 60, fill: '<a:gradFill><a:gsLst><a:gs pos="0"><a:srgbClr val="FF0000"/></a:gs><a:gs pos="100000"><a:srgbClr val="0000FF"/></a:gs></a:gsLst></a:gradFill>', text: para(run('x')) });
    const jump = textBox(20, 400, 300, 40, para(run('Vers la suite', '', '<a:hlinkClick r:id="rId11" action="ppaction://hlinksldjump"/>')), { id: 42 });
    return {
      media: { 'image1.png': TWO_TONE(), 'image2.emf': btoa('EMF') },
      master: { shapes: frame('http://schemas.openxmlformats.org/drawingml/2006/table', '<a:tbl/>', 'Tableau du masque') },
      parts: { 'ppt/comments/comment1.xml': `${HEAD}<p:cmLst ${NS}><p:cm authorId="0" idx="1"><p:text>Un</p:text></p:cm><p:cm authorId="0" idx="2"><p:text>Deux</p:text></p:cm></p:cmLst>` },
      slides: [{
        // Des notes presque pleines (10 000 signes au plus) : les deux commentaires du fichier n'y tiennent plus et sont comptés.
        notes: ['n'.repeat(9990)],
        timing,
        transition: '<p:transition><p:checker dir="horz"/></p:transition>',
        rels: [IMAGE_REL('rId2', 'image1.png'), IMAGE_REL('rId3', 'image2.emf'), { id: 'rId7', type: 'comments', target: '../comments/comment1.xml' }, { id: 'rId8', type: 'slide', target: 'slide2.xml' }, { id: 'rId11', type: 'slide', target: 'slide99.xml' }],
        shapes: frame('http://schemas.openxmlformats.org/drawingml/2006/chart', '<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rId9"/>', 'Graphique')
          + frame('http://schemas.openxmlformats.org/drawingml/2006/diagram', '', 'Schéma')
          + frame('http://schemas.openxmlformats.org/drawingml/2006/table', '', 'Tableau illisible')
          + frame('http://schemas.openxmlformats.org/presentationml/2006/ole', '<p:oleObj/>', 'Objet incorporé')
          + frame('http://example.org/inconnu', '', 'Objet inconnu')
          + pic({ id: 31, x: 20, y: 300, w: 100, h: 100, nvPr: '<a:videoFile r:link="rId10"/>' })
          + pic({ id: 32, x: 150, y: 300, w: 100, h: 100, rid: 'rId3' })
          + '<p:contentPart xmlns:r="' + R_NS + '" r:id="rId11"/>'
          + equation
          + sp({ id: 33, name: 'Forme libre', x: 300, y: 300, w: 80, h: 60, prst: '', fill: solid('FFC000'), text: para(run('x')),
            geom: '<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="100" h="100">' + Array.from({ length: 4000 }, (_, k) => `<a:${k ? 'lnTo' : 'moveTo'}><a:pt x="${(k * 37) % 100}" y="${(k * 53) % 100}"/></a:${k ? 'lnTo' : 'moveTo'}>`).join('') + '<a:close/></a:path></a:pathLst></a:custGeom>' })
          + cxn({ id: 34, x: 100, y: 450, w: 100, h: 40, prst: 'curvedConnector3' })
          + gradientShape + jump,
      }, { show: false, shapes: '' }],
    };
  }

  // --- Les commentaires de relecture : à la suite des notes de l'intervenant ---
  const CM_NS = 'xmlns:p188="http://schemas.microsoft.com/office/powerpoint/2018/8/main" xmlns:a="' + A_NS + '"';
  const GUID = '{11111111-2222-3333-4444-555555555555}';
  function commentFile() {
    return {
      presentationRels: [{ id: 'rId70', type: 'commentAuthors', target: 'commentAuthors.xml' }, { id: 'rId71', type: 'authors', target: 'authors.xml' }],
      parts: {
        'ppt/commentAuthors.xml': `${HEAD}<p:cmAuthorLst ${NS}><p:cmAuthor id="0" name="Marie Dupont" initials="MD" lastIdx="1" clrIdx="0"/></p:cmAuthorLst>`,
        'ppt/authors.xml': `${HEAD}<p188:authorLst ${CM_NS}><p188:author id="${GUID}" name="Jean Martin" initials="JM" userId="jm" providerId="None"/></p188:authorLst>`,
        'ppt/comments/comment1.xml': `${HEAD}<p:cmLst ${NS}><p:cm authorId="0" dt="2024-03-12T10:15:00.000" idx="1"><p:pos x="10" y="10"/><p:text>Un  texte
 sur deux lignes</p:text></p:cm><p:cm authorId="9" idx="2"><p:text>Sans auteur connu</p:text></p:cm></p:cmLst>`,
        'ppt/comments/modernComment_100_1.xml': `${HEAD}<p188:cmLst ${CM_NS}><p188:cm id="{A}" authorId="${GUID}" created="2024-03-13T09:00:00.000"><p188:txBody><a:bodyPr/><a:p><a:r><a:t>Deux</a:t></a:r></a:p></p188:txBody><p188:replyLst><p188:reply id="{B}" authorId="${GUID}" created="2024-03-14T09:00:00.000"><p188:txBody><a:bodyPr/><a:p><a:r><a:t>Réponse</a:t></a:r></a:p></p188:txBody></p188:reply></p188:replyLst></p188:cm></p188:cmLst>`,
      },
    };
  }

  add('pptx_import_review_comments_are_read_after_the_notes_of_their_slide',
    'Les commentaires de relecture d\'une diapositive (anciens et modernes, avec leurs réponses) arrivent à la suite de ses notes, sous « Commentaires du fichier PowerPoint » : l\'auteur (« Anonyme » quand il est inconnu), la date, le texte sur une ligne, la réponse en retrait ; une diapositive sans commentaire garde ses notes telles quelles ; le rapport ne dit plus « commentaire non repris »',
    async () => {
      const file = commentFile();
      const r = await run1({
        presentationRels: file.presentationRels, parts: file.parts,
        slides: [
          { notes: ['Dire bonjour'], rels: [{ id: 'rId7', type: 'comments', target: '../comments/comment1.xml' }, { id: 'rId8', type: 'modernComment', target: '../comments/modernComment_100_1.xml' }] },
          { notes: ['Rien à signaler'] },
          { rels: [{ id: 'rId7', type: 'modernComment', target: '../comments/modernComment_100_1.xml' }] },
        ],
      });

  // Les sections d'un PowerPoint (`p14:sectionLst`) : de vraies sections de l'éditeur (demande du 06/11, carte « PowerPoint et diaporama ») - le nom de chacune est celui de la section que sa première diapositive ouvre.
  const sectionList = (...sections) => '<p:extLst><p:ext uri="{521415D9-36F7-43E2-AB2F-B90AF26B5E84}"><p14:sectionLst xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main">'
    + sections.map(([name, ...ids]) => `<p14:section name="${name}" id="{6F1A0001-0000-4000-8000-00000000000${ids[0] || 0}}"><p14:sldIdLst>${ids.map(id => `<p14:sldId id="${id}"/>`).join('')}</p14:sldIdLst></p14:section>`).join('')
    + '</p14:sectionLst></p:ext></p:extLst>';
  add('pptx_import_sections_become_real_sections_of_the_deck',
    'Chaque section d\'un PowerPoint devient une vraie section de la présentation : sa première diapositive porte son nom (`data-section`), les autres diapositives de la section n\'ont rien, les notes de l\'intervenant ne reçoivent plus de ligne « Section PowerPoint : nom » ; les sections se relisent comme l\'éditeur les lit (SlideProps.sectionsFrom) ; une section sans diapositive est comptée ; un nom de plus de 80 signes est coupé',
    async () => {
      await ready();
      const { bad, expect } = checker();
      const r = await run1({
        presentationExt: sectionList(['Introduction', 256, 257], ['Résultats', 258], ['Vide']),
        slides: [{ notes: ['Dire bonjour'] }, {}, {}, {}],
      });
      const props = slidesOf(r.html).map(slide => slide.props);
      expect('la première diapositive de la section porte son nom', props[0] && props[0].section === 'Introduction', props[0]);
      expect('ses notes restent celles de l\'intervenant, sans ligne de section en tête', props[0] && props[0].notes === 'Dire bonjour', props[0]);
      expect('la diapositive qui ouvre la deuxième section en porte le nom', props[2] && props[2].section === 'Résultats' && !props[2].notes, props[2]);
      expect('les autres diapositives de la section n\'ont pas de section', (!props[1] || props[1].section === '') && (!props[3] || props[3].section === ''), [props[1], props[3]]);
      const read = SlideProps.sectionsFrom(slidesOf(r.html).map(slide => (slide.props ? slide.props.section : '')));
      expect('l\'éditeur les lit : Introduction (1-2), Résultats (3-4)', JSON.stringify(read) === JSON.stringify([{ name: 'Introduction', from: 0, to: 1 }, { name: 'Résultats', from: 2, to: 3 }]), read);
      expect('la section sans diapositive est comptée, les autres non', sameReport(reportOf(r), { sections: 1 }), r.report);
      const long = await run1({ presentationExt: sectionList(['L' + 'o'.repeat(120), 256]), slides: [{ notes: ['x'.repeat(SlideProps.NOTES_MAX - 4)] }] });
      const longProps = slidesOf(long.html)[0].props;
      expect('un nom de plus de ' + SlideProps.SECTION_MAX + ' signes est coupé, la section est reprise et les notes restent entières',
        longProps.section.length === SlideProps.SECTION_MAX && longProps.notes === 'x'.repeat(SlideProps.NOTES_MAX - 4) && sameReport(reportOf(long), {}), { section: longProps.section.length, report: reportOf(long) });
      const plain = await run1({ slides: [{ notes: ['Dire bonjour'] }, {}] });
      expect('un fichier sans section n\'en écrit aucune', slidesOf(plain.html).every(slide => !slide.props || !slide.props.section), slidesOf(plain.html).map(slide => slide.props));
      return result(bad);
    });

  // Un ancien fichier (PowerPoint 2013 à 2019) range une réponse à la suite, comme un commentaire de plus qui nomme celui qu'elle suit (`p15:parentCm`).
  const P15_NS = 'xmlns:p15="http://schemas.microsoft.com/office/powerpoint/2012/main"';
  const THREAD = (authorId, idx) => `<p:extLst><p:ext uri="{C676402C-5697-4E1C-873F-D02D1690AC5C}"><p15:threadingInfo ${P15_NS} timeZoneBias="-120"><p15:parentCm authorId="${authorId}" idx="${idx}"/></p15:threadingInfo></p:ext></p:extLst>`;
  add('pptx_import_old_review_replies_are_filed_under_the_comment_they_answer',
    'Dans un ancien fichier, la réponse à un commentaire (`p15:parentCm`) arrive en retrait sous ce commentaire, comme celle d\'un fichier récent ; une réponse à une réponse se range sous le commentaire de tête ; une réponse dont le commentaire manque reste un commentaire de tête ; des commentaires qui se citent en rond (fichier abîmé) sont tous gardés, le premier du rond en tête, rien ne se perd',
    async () => {
      const r = await run1({
        presentationRels: [{ id: 'rId70', type: 'commentAuthors', target: 'commentAuthors.xml' }],
        parts: {
          'ppt/commentAuthors.xml': `${HEAD}<p:cmAuthorLst ${NS}><p:cmAuthor id="0" name="Marie Dupont" initials="MD" lastIdx="9" clrIdx="0"/></p:cmAuthorLst>`,
          'ppt/comments/comment1.xml': `${HEAD}<p:cmLst ${NS}>`
            + '<p:cm authorId="0" dt="2024-03-12T10:15:00.000" idx="1"><p:pos x="10" y="10"/><p:text>Question</p:text></p:cm>'
            + `<p:cm authorId="0" dt="2024-03-13T10:15:00.000" idx="2"><p:pos x="10" y="10"/><p:text>Réponse</p:text>${THREAD(0, 1)}</p:cm>`
            + `<p:cm authorId="9" idx="3"><p:pos x="10" y="10"/><p:text>Réponse à la réponse</p:text>${THREAD(0, 2)}</p:cm>`
            + '<p:cm authorId="0" idx="4"><p:pos x="10" y="10"/><p:text>Autre</p:text></p:cm>'
            + `<p:cm authorId="9" idx="5"><p:pos x="10" y="10"/><p:text>Parent introuvable</p:text>${THREAD(0, 99)}</p:cm>`
            // Un fichier abîmé : deux commentaires qui se citent l'un l'autre, une réponse à l'un d'eux, un commentaire qui se cite lui-même.
            + `<p:cm authorId="0" idx="6"><p:pos x="10" y="10"/><p:text>Boucle A</p:text>${THREAD(0, 7)}</p:cm>`
            + `<p:cm authorId="0" idx="7"><p:pos x="10" y="10"/><p:text>Boucle B</p:text>${THREAD(0, 6)}</p:cm>`
            + `<p:cm authorId="0" idx="8"><p:pos x="10" y="10"/><p:text>Suite de la boucle</p:text>${THREAD(0, 6)}</p:cm>`
            + `<p:cm authorId="0" idx="9"><p:pos x="10" y="10"/><p:text>Se cite lui-même</p:text>${THREAD(0, 9)}</p:cm></p:cmLst>`,
        },
        slides: [{ rels: [{ id: 'rId7', type: 'comments', target: '../comments/comment1.xml' }] }],
      });
      const slides = slidesOf(r.html);
      const { bad, expect } = checker();
      const anonymous = I18n.t('pptx.import.commentAnonymous');
      const expected = [I18n.t('pptx.import.commentsHeading'),
        'Marie Dupont (2024-03-12) : Question',
        '    ↳ Marie Dupont (2024-03-13) : Réponse',
        '    ↳ ' + anonymous + ' : Réponse à la réponse',
        'Marie Dupont : Autre',
        anonymous + ' : Parent introuvable',
        'Marie Dupont : Boucle A',
        '    ↳ Marie Dupont : Boucle B',
        '    ↳ Marie Dupont : Suite de la boucle',
        'Marie Dupont : Se cite lui-même'].join('\n');
      expect('la réponse et la réponse à la réponse sont sous « Question », « Autre » et le commentaire sans parent restent en tête, dans l\'ordre du fichier', slides[0].props && slides[0].props.notes === expected, slides[0].props && slides[0].props.notes);
      expect('le rapport ne compte aucun commentaire', reportOf(r).comments === undefined, reportOf(r));
      return result(bad);
    });
      const slides = slidesOf(r.html);
      const { bad, expect } = checker();
      const heading = I18n.t('pptx.import.commentsHeading');
      const first = ['Dire bonjour', '', heading,
        'Marie Dupont (2024-03-12) : Un texte sur deux lignes',
        I18n.t('pptx.import.commentAnonymous') + ' : Sans auteur connu',
        'Jean Martin (2024-03-13) : Deux',
        '    ↳ Jean Martin (2024-03-14) : Réponse'].join('\n');
      expect('la première diapositive : ses notes, une ligne vide, le titre, puis chaque commentaire et sa réponse', slides[0].props && slides[0].props.notes === first, slides[0].props && slides[0].props.notes);
      expect('une diapositive sans commentaire garde ses notes', slides[1].props && slides[1].props.notes === 'Rien à signaler', slides[1].props && slides[1].props.notes);
      expect('une diapositive sans notes reçoit le titre et son commentaire', slides[2].props && slides[2].props.notes === [heading, 'Jean Martin (2024-03-13) : Deux', '    ↳ Jean Martin (2024-03-14) : Réponse'].join('\n'), slides[2].props && slides[2].props.notes);
      expect('le rapport ne compte aucun commentaire', reportOf(r).comments === undefined, reportOf(r));
      return result(bad);
    });

  add('pptx_import_report_counts_every_kind_of_object_that_does_not_arrive',
    'Le rapport compte, par genre, ce qui n\'arrive pas tel quel : animations, graphique, schéma, tableau illisible, objet incorporé, vidéo, tracé, équation, commentaires, image illisible, forme et connecteur remplacés, dégradé, transition, lien vers une diapositive, diapositive masquée, objet du masque, objet illisible',
    async () => {
      const r = await run1(everyKindOfObject());
      const { bad, expect } = checker();
      const expected = { animations: 3, charts: 1, diagrams: 1, tables: 1, embedded: 1, media: 1, ink: 1, equations: 1, comments: 2, images: 1, shapes: 1, gradients: 1, transitions: 1, slideLinks: 1, masterObjects: 1, unreadable: 1 };
      expect('chaque genre est compté, une fois par objet', JSON.stringify(reportOf(r)) === JSON.stringify(expected), reportOf(r));
      expect('le rapport suit l\'ordre de PptxImport.REPORT_KEYS', JSON.stringify(r.report.map(item => item.key)) === JSON.stringify(PptxImport.REPORT_KEYS.filter(key => expected[key])), r.report.map(item => item.key));
      expect('le tableau du masque est compté une fois, pas une fois par diapositive', reportOf(r).masterObjects === 1);
      expect('les objets qui arrivent arrivent : la forme libre (rectangle), le connecteur courbe (forme libre), le dégradé, le texte du lien, la vidéo (son image d\'affiche)', slidesOf(r.html)[0].frames.length >= 5, slidesOf(r.html)[0].frames.length);
      return result(bad);
    });

  add('pptx_import_limits_slides_cut_and_a_master_with_too_many_objects',
    'Au delà de 500 diapositives, les suivantes ne sont pas reprises et le rapport le dit ; un masque de plus de 150 objets de décor n\'est pas recopié (compté une seule fois, pas une fois par diapositive)',
    async () => {
      await ready();
      const { bad, expect } = checker();
      const many = await PptxImport.fromBuffer(await pptx({ slides: Array.from({ length: PptxImport.MAX_SLIDES + 1 }, () => ({})) }));
      expect('501 diapositives : 500 reprises, une coupée', many.slideCount === PptxImport.MAX_SLIDES && reportOf(many).slidesCut === 1 && (many.html.match(/page-break-marker/g) || []).length === PptxImport.MAX_SLIDES - 1, { slides: many.slideCount, report: many.report });
      const shapes = Array.from({ length: 151 }, (_, i) => sp({ id: 100 + i, name: 'Décor ' + i, x: 5 * (i % 150), y: 5, w: 30, h: 30, fill: solid('FFC000') })).join('');
      const heavy = await run1({ master: { shapes }, slides: [{ shapes: textBox(100, 200, 300, 40, para(run('Texte', 'sz="2000"'))) }, { shapes: textBox(100, 200, 300, 40, para(run('Autre', 'sz="2000"'))) }] });
      const slides = slidesOf(heavy.html);
      expect('un masque de 151 objets de décor : rien n\'est recopié, les 151 objets sont comptés une fois (pas 302)', slides.every(slide => behind(slide.frames).length === 0 && slide.frames.length === 1) && reportOf(heavy).masterObjects === 151, { report: heavy.report, behind: slides.map(slide => behind(slide.frames).length) });
      return result(bad);
    });

  // --- Ce que le fichier demande et que l'éditeur ne sait pas encore faire --------------------------------------------------------------------------------------------------------------------------
  // Le rapport le dit aussi (demande du 22/10, « Import PowerPoint sans perte », chantier 1 : « le compte rendu dit tout ») : une ligne par genre, une fois par objet (un texte, un trait, une image, un tableau),
  // jamais pour un objet qui n'arrive pas, jamais pour ce que le fichier laisse à sa valeur d'origine ni pour ce que l'éditeur fait lui-même. Chaque cas est un petit fichier dont le rapport est EXACTEMENT ce que
  // son seul objet demande : un genre de trop serait une fausse alerte. Un chantier qui apprend à reprendre une de ces choses retire son cas d'ici et sa ligne du rapport.
  const sm = (text, attrs = '', inner = '') => run(text, `sz="1400"${attrs ? ' ' + attrs : ''}`, inner);
  const lone = (paras, extra) => textBox(60, 40, 800, 300, paras, Object.assign({ id: 2 }, extra));
  const card = extra => sp(Object.assign({ id: 2, name: 'Carte', x: 60, y: 60, w: 300, h: 140, fill: solid('DDEEFF'), line: ln(2, solid('2F5597')), text: para(sm('Texte')) }, extra));
  const stroke = extra => cxn(Object.assign({ id: 3, x: 60, y: 260, w: 300, h: 0, line: ln(3, solid('C00000')) }, extra));
  const photo = extra => pic(Object.assign({ id: 4, x: 60, y: 260, w: 200, h: 140 }, extra));
  const GRADIENT = '<a:gradFill><a:gsLst><a:gs pos="0"><a:srgbClr val="FF0000"/></a:gs><a:gs pos="100000"><a:srgbClr val="0000FF"/></a:gs></a:gsLst><a:lin ang="5400000"/></a:gradFill>';
  const PATTERN = '<a:pattFill prst="wdUpDiag"><a:fgClr><a:srgbClr val="FF0000"/></a:fgClr><a:bgClr><a:srgbClr val="FFFFFF"/></a:bgClr></a:pattFill>';
  const SHADOW_FX = '<a:outerShdw blurRad="63500" dist="38100" dir="2700000" algn="tl" rotWithShape="0"><a:srgbClr val="000000"><a:alpha val="40000"/></a:srgbClr></a:outerShdw>';
  const GLOW_FX = '<a:glow rad="101600"><a:srgbClr val="FF0000"/></a:glow>';
  const SHADOW = `<a:effectLst>${SHADOW_FX}</a:effectLst>`;
  const BLIP_FILL = '<a:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></a:blipFill>';
  const FREEFORM = '<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="100" h="100"><a:moveTo><a:pt x="50" y="0"/></a:moveTo><a:lnTo><a:pt x="100" y="100"/></a:lnTo><a:lnTo><a:pt x="0" y="100"/></a:lnTo><a:close/></a:path></a:pathLst></a:custGeom>';
  const translucent = alpha => `<a:solidFill><a:srgbClr val="FF0000"><a:alpha val="${alpha}"/></a:srgbClr></a:solidFill>`;
  const dashed = ln(3, solid('FF0000'), '<a:prstDash val="dash"/>');
  // Une liste de tirets que l'éditeur ne dessine pas (neuf couples : il en garde huit au plus) : le trait reste plein et le rapport le dit.
  const UNREADABLE_DASH = `<a:custDash>${'<a:ds d="100000" sp="100000"/>'.repeat(9)}</a:custDash>`;
  const unreadable = ln(3, solid('FF0000'), UNREADABLE_DASH);
  const listed = (inner, props = '') => para(sm('Texte'), 'marL="342900" indent="-342900"' + (props ? ' ' + props : ''), inner);
  // Le style d'un objet qui cite le deuxième style d'effet du thème (une ombre dans `THEME_EFFECTS`).
  const themed = idx => `<p:style><a:lnRef idx="0"><a:srgbClr val="000000"/></a:lnRef><a:fillRef idx="0"><a:srgbClr val="000000"/></a:fillRef><a:effectRef idx="${idx}"><a:srgbClr val="000000"/></a:effectRef><a:fontRef idx="minor"><a:srgbClr val="000000"/></a:fontRef></p:style>`;
  const THEME_EFFECTS = `<a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst>${SHADOW_FX}</a:effectLst></a:effectStyle>`;
  const SECTIONS = '<p:extLst><p:ext uri="{521415D9-36F7-43E2-AB2F-B90AF26B5E84}"><p14:sectionLst xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main"><p14:section name="Début" id="{6F1A0001-0000-4000-8000-000000000001}"><p14:sldIdLst><p14:sldId id="256"/></p14:sldIdLst></p14:section><p14:section name="Fin" id="{6F1A0002-0000-4000-8000-000000000002}"><p14:sldIdLst/></p14:section></p14:sectionLst></p:ext></p:extLst>';
  const LOSS_RELS = [IMAGE_REL('rId2', 'p.png'), IMAGE_REL('rId3', 'q.emf'), { id: 'rId9', type: 'hyperlink', target: 'https://example.org/page', external: true }, { id: 'rId8', type: 'slide', target: 'slide2.xml' }, { id: 'rId11', type: 'slide', target: 'slide99.xml' }];
  const LINK = '<a:hlinkClick r:id="rId9"/>';
  // Un cas : ce qu'on y lit (`label`), le rapport attendu (`expect`, {} : rien à dire), l'objet (`shapes`) et, au besoin, la diapositive (`slide` : fond, transition) et le fichier (`options`). `alone` : le cas
  // change tout le fichier (un style du masque), il ne se mêle pas aux autres dans `everyKindOfLoss`.
  // Un croquis de 3 200 droites : son dessin ne passerait plus le nettoyage du HTML de la Lecture (30 000 caractères d'adresse), il n'est repris ni en forme libre ni en rectangle (rien à y voir).
  const DETAILED_SKETCH = (() => {
    const pt = (x, y) => `<a:pt x="${x}" y="${y}"/>`;
    const points = Array.from({ length: 3200 }, (_, i) => [Math.round(500 + 480 * Math.cos(i * 2.399963)), Math.round(500 + 480 * Math.sin(i * 2.399963))]);
    return `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="1000" h="1000"><a:moveTo>${pt(...points[0])}</a:moveTo>${points.slice(1).map(p => `<a:lnTo>${pt(...p)}</a:lnTo>`).join('')}<a:close/></a:path></a:pathLst></a:custGeom>`;
  })();
  const lossCase = (label, expect, shapes, more = {}) => Object.assign({ label, expect, shapes }, more);
  const lossDeck = c => Object.assign({ media: { 'p.png': TWO_TONE(), 'q.emf': btoa('EMF') }, slides: [Object.assign({ rels: LOSS_RELS }, c.slide, { shapes: c.shapes })] }, c.options);
  const sameReport = (got, want) => { const a = Object.keys(got).sort(); const b = Object.keys(want).sort(); return a.length === b.length && a.every((key, i) => key === b[i] && got[key] === want[key]); };

  // Le texte : paragraphes, caractères, puces.
  const textLosses = () => [
    lossCase('tabulation : reprise (lot des tabulations), rien au rapport', {}, lone(para(sm('A\tB')))),
    lossCase('tabulations à des crans propres alignés à droite : comptées', { tabs: 1 }, lone(para(sm('A\tB'), '', '<a:tabLst><a:tab pos="2000000" algn="r"/></a:tabLst>'))),
    lossCase('écrit de droite à gauche : repris (lot 9h), rien au rapport', {}, lone(para(sm('Texte'), 'rtl="1" algn="r"'))),
    lossCase('deux colonnes : reprises (lot 9f), rien au rapport', {}, lone(para(sm('Texte')), { body: 'numCol="2" spcCol="182880"' })),
    lossCase('texte à lettres empilées : écrit à l\'horizontale, compté', { vertical: 1 }, lone(para(sm('Texte')), { body: 'vert="wordArtVert"' })),
    lossCase('texte tourné d\'un quart de tour : repris (lot 9g), rien au rapport', {}, lone(para(sm('Texte')), { body: 'vert="vert270"' })),
    lossCase('ombre portée et contour plein des lettres : repris (lot 9c), rien au rapport', {},
      lone(para(sm('Ombre', '', SHADOW) + sm(' Contour', '', '<a:ln w="12700"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></a:ln>')))),
    lossCase('lueur, reflet et contour en dégradé des lettres : comptés une seule fois pour le texte', { textEffects: 1 },
      lone(para(sm('Lueur', '', `<a:effectLst>${GLOW_FX}</a:effectLst>`) + sm(' Dégradé', '', `<a:ln w="12700">${GRADIENT}</a:ln>`)))),
    lossCase('lettres en dégradé', { textGradient: 1 }, lone(para(sm('Texte', '', GRADIENT)))),
    lossCase('souligné épais', { underlines: 1 }, lone(para(sm('Texte', 'u="heavy"')))),
    lossCase('souligné ondulé double', { underlines: 1 }, lone(para(sm('Texte', 'u="wavyDbl"')))),
    lossCase('souligné double, pointillé, tireté et ondulé : repris, rien au rapport', {}, lone(para(sm('A', 'u="dbl"') + sm('B', 'u="dotted"') + sm('C', 'u="dash"') + sm('D', 'u="wavy"')))),
    lossCase('police que l\'éditeur n\'a pas', { fonts: 1 }, lone(para(sm('Texte', '', '<a:latin typeface="Comic Sans MS"/>')))),
    lossCase('puce d\'une autre couleur ou d\'une autre taille que le texte : reprise (lot 9e), rien au rapport', {},
      lone(listed('<a:buClr><a:srgbClr val="FF0000"/></a:buClr><a:buChar char="•"/>') + listed('<a:buSzPct val="150000"/><a:buChar char="•"/>'))),
    lossCase('puce d\'un signe que l\'éditeur sait écrire (une flèche, un tiret, une coche de Wingdings) : reprise (lot 9d), rien au rapport', {},
      lone(listed('<a:buFont typeface="Arial"/><a:buChar char="→"/>') + listed('<a:buChar char="–"/>') + listed('<a:buFont typeface="Wingdings"/><a:buChar char="ü"/>'))),
    lossCase('puce d\'un caractère inconnu d\'une police de symboles', { bulletChars: 1 }, lone(listed('<a:buFont typeface="Wingdings"/><a:buChar char="\u00b1"/>'))),
    lossCase('puce d\'un signe de plusieurs caractères', { bulletChars: 1 }, lone(listed('<a:buFont typeface="Arial"/><a:buChar char="ab"/>'))),
    lossCase('numérotation en lettres majuscules', { bulletChars: 1 }, lone(listed('<a:buAutoNum type="alphaUcPeriod"/>'))),
    lossCase('puce en image : remplacée par le rond, comptée une fois et pas comme un signe de puce remplacé', { bulletImages: 1 }, lone(listed('<a:buBlip><a:blip r:embed="rId2"/></a:buBlip>') + listed('<a:buFont typeface="Wingdings"/><a:buBlip><a:blip r:embed="rId2"/></a:buBlip>'))),
  ];
  // Les formes et les traits.
  const objectLosses = () => [
    lossCase('liste de tirets illisible (forme) : neuf couples, le trait est dessiné plein', { dashes: 1 }, card({ line: unreadable })),
    lossCase('liste de tirets illisible (trait)', { dashes: 1 }, stroke({ line: ln(3, solid('FF0000'), `<a:custDash><a:ds d="0" sp="100000"/></a:custDash>`) })),
    lossCase('ombre portée', { shadows: 1 }, card({ effects: SHADOW })),
    lossCase('ombre portée d\'un trait', { shadows: 1 }, stroke({ effects: SHADOW })),
    lossCase('ombre du thème citée par le style de l\'objet (effectRef)', { shadows: 1 }, card({ style: themed(2) }), { options: { effects: THEME_EFFECTS } }),
    lossCase('lueur', { effects: 1 }, card({ effects: `<a:effectLst>${GLOW_FX}</a:effectLst>` })),
    lossCase('reflet et bords adoucis : un seul objet, une seule fois', { effects: 1 },
      card({ effects: '<a:effectLst><a:reflection blurRad="6350" stA="50000" endA="300" endPos="35000" dir="5400000" sy="-100000" algn="bl" rotWithShape="0"/><a:softEdge rad="63500"/></a:effectLst>' })),
    lossCase('relief', { relief: 1 }, card({ effects: '<a:scene3d><a:camera prst="orthographicFront"/><a:lightRig rig="threePt" dir="t"/></a:scene3d><a:sp3d><a:bevelT w="63500" h="63500"/></a:sp3d>' })),
    lossCase('rotation en 3D', { relief: 1 }, card({ effects: '<a:scene3d><a:camera prst="perspectiveLeft"><a:rot lat="0" lon="1200000" rev="0"/></a:camera><a:lightRig rig="threePt" dir="t"/></a:scene3d>' })),
    lossCase('fond en motif', { patterns: 1 }, card({ fill: PATTERN })),
    lossCase('fond en image sur une ellipse', { shapePictures: 1 }, card({ prst: 'ellipse', fill: BLIP_FILL })),
    lossCase('fond en image en mosaïque', { shapePictures: 1 }, card({ fill: '<a:blipFill><a:blip r:embed="rId2"/><a:tile tx="0" ty="0" sx="100000" sy="100000" flip="none" algn="tl"/></a:blipFill>' })),
    lossCase('objet masqué : repris masqué (lot 10c), rien au rapport', {}, card({ cnv: 'hidden="1"' })),
    lossCase('tableau masqué : repris dans un cadre masqué, rien au rapport', {}, table({ id: 6, x: 60, y: 60, cols: [150, 150], rows: [{ h: 40, cells: [{ text: 'A' }, { text: 'B' }] }] }).replace('name="Tableau"', 'name="Tableau" hidden="1"')),
    lossCase('objet masqué du masque : non recopié sur les diapositives, compté', { hiddenObjects: 1 }, '', { options: { master: { shapes: sp({ id: 9, name: 'Bandeau', x: 0, y: 0, w: 960, h: 40, fill: solid('2F5597'), cnv: 'hidden="1"' }) } } }),
    lossCase('graphique lisible : remplacé par un cadre avec ses chiffres, compté à part', { chartTables: 1 },
      '<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="8" name="Graphique lisible"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>' + xfrm(60, 60, 200, 100, '', 'p:xfrm')
        + '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rId40"/></a:graphicData></a:graphic></p:graphicFrame>',
      { slide: { rels: LOSS_RELS.concat([{ id: 'rId40', type: 'chart', target: '../charts/chart1.xml' }]) }, options: { parts: { 'ppt/charts/chart1.xml': chartPartXml() } } }),
    lossCase('camembert dessiné par le module : les couleurs de chaque part ne sont pas reprises, comptées', { chartColors: 1 },
      '<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="8" name="Camembert"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>' + xfrm(60, 180, 200, 100, '', 'p:xfrm')
        + '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rId41"/></a:graphicData></a:graphic></p:graphicFrame>',
      { slide: { rels: LOSS_RELS.concat([{ id: 'rId41', type: 'chart', target: '../charts/chart2.xml' }]) }, options: { parts: { 'ppt/charts/chart2.xml': pieChartPartXml() } } }),
    lossCase('graphique masqué : compté comme un graphique, pas comme un objet du masque', { charts: 1 },
      '<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="8" name="Graphique" hidden="1"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>' + xfrm(60, 60, 200, 100, '', 'p:xfrm')
        + '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rId9"/></a:graphicData></a:graphic></p:graphicFrame>'),
    lossCase('texte masqué qui n\'a de place nulle part : non repris, compté', { unreadable: 1 }, sp({ id: 2, name: 'Corps', ph: '<p:ph type="body" idx="9"/>', cnv: 'hidden="1"', text: para(sm('Texte sans place')) })),
    lossCase('texte visible qui n\'a de place nulle part : non repris, compté', { unreadable: 1 }, sp({ id: 2, name: 'Corps', ph: '<p:ph type="body" idx="9"/>', text: para(sm('Texte sans place')) })),
    lossCase('espace réservé vide, sans place : rien à dire', {}, sp({ id: 2, name: 'Corps', ph: '<p:ph type="body" idx="9"/>' })),
    lossCase('lien web posé sur une forme à texte : repris (lot 10a), rien au rapport', {}, card({ cnvInner: LINK })),
    lossCase('lien web posé sur une forme sans texte : repris par le cadre (lot des liens d\'objet), rien au rapport', {}, card({ cnvInner: LINK, text: '' })),
    lossCase('lien posé sur une forme, vers une diapositive absente du fichier : compté', { objectLinks: 1 }, card({ cnvInner: '<a:hlinkClick r:id="rId11" action="ppaction://hlinksldjump"/>' })),
    lossCase('forme dont chaque série de caractères a son lien : celui de la forme est repris par le cadre, rien au rapport', {}, card({ cnvInner: LINK, text: para(run('A', '', '<a:hlinkClick r:id="rId9"/>') + run('B', '', '<a:hlinkClick r:id="rId9"/>')) })),
    lossCase('action « diapositive suivante » posée sur une forme : reprise par le cadre, rien au rapport', {}, card({ cnvInner: '<a:hlinkClick r:id="" action="ppaction://hlinkshowjump?jump=nextslide"/>' })),
    lossCase('lien vers un diaporama personnalisé posé sur une forme : compté', { objectLinks: 1 }, card({ cnvInner: '<a:hlinkClick r:id="" action="ppaction://customshow?id=0&amp;return=true"/>' })),
    lossCase('forme dont une série n\'a pas de lien : celui de la forme la lie, rien au rapport', {}, card({ cnvInner: LINK, text: para(run('A', '', '<a:hlinkClick r:id="rId9"/>') + run('B')) })),
    lossCase('texte alternatif d\'une forme : repris (lot 10a), rien au rapport', {}, card({ cnv: 'descr="Un bouton"' })),
    lossCase('texte alternatif d\'un groupe : compté', { altTexts: 1 }, grp({ id: 5, x: 40, y: 40, w: 300, h: 140, cx: 40, cy: 40, cw: 300, ch: 140, children: card({ id: 6 }) }).replace('name="Groupe"', 'name="Groupe" descr="Un ensemble"')),
    lossCase('texte alternatif d\'un tableau : compté', { altTexts: 1 }, table({ id: 6, x: 60, y: 60, cols: [150, 150], rows: [{ h: 40, cells: [{ text: 'A' }, { text: 'B' }] }] }).replace('name="Tableau"', 'name="Tableau" descr="Les chiffres"')),
    lossCase('lien et texte alternatif d\'un trait : le lien est compté, le texte alternatif repris', { objectLinks: 1 }, stroke({ cnv: 'descr="Une flèche"', cnvInner: LINK })),
    lossCase('plusieurs pertes sur un même objet : une fois chacune', { dashes: 1, shadows: 1, effects: 1 },
      card({ line: ln(3, translucent(40000), UNREADABLE_DASH), effects: `<a:effectLst>${SHADOW_FX}${GLOW_FX}</a:effectLst>` })),
    lossCase('tracé libre repris : ses pertes sont comptées comme celles de toute forme', { dashes: 1, shadows: 1 }, sp({ id: 2, name: 'Tracé', x: 60, y: 60, w: 100, h: 60, prst: '', geom: FREEFORM, line: unreadable, effects: SHADOW }), { alone: true }),
    lossCase('tracé libre trop détaillé sans fond ni texte : non repris, dit tel quel (et non « remplacé par un rectangle »)', { freeDrawings: 1 }, sp({ id: 2, name: 'Croquis', x: 60, y: 60, w: 300, h: 200, prst: '', geom: DETAILED_SKETCH, line: ln(2, solid('2F5597')) })),
    lossCase('objet masqué repris : ses pertes sont comptées comme celles de tout objet', { dashes: 1, shadows: 1 }, card({ cnv: 'hidden="1"', line: unreadable, effects: SHADOW }), { alone: true }),
    lossCase('image illisible : seulement dite illisible', { images: 1 }, photo({ rid: 'rId3', spPrInner: SHADOW, cnvInner: LINK }), { alone: true }),
  ];
  // Les images, les tableaux, les diapositives et le fichier.
  const fileLosses = () => {
    const cells = list => table({ id: 6, x: 60, y: 60, cols: [150, 150], rows: [{ h: 40, cells: list }] });
    return [
      lossCase('image rognée en forme inconnue du fichier', { imageShapes: 1 }, photo({ geom: '<a:prstGeom prst="noSuchShape"><a:avLst/></a:prstGeom>' })),
      lossCase('image au flou artistique', { imageAdjust: 1 }, photo({ blip: '<a:blur rad="12700"/>' })),
      lossCase('image avec un reflet', { imageFrames: 1 }, photo({ spPrInner: '<a:effectLst><a:reflection/></a:effectLst>' })),
      lossCase('lien web posé sur une image : repris (lot 10a), rien au rapport', {}, photo({ cnvInner: LINK })),
      lossCase('lien posé sur une image, vers une diapositive absente du fichier : compté', { objectLinks: 1 }, photo({ cnvInner: '<a:hlinkClick r:id="rId11" action="ppaction://hlinksldjump"/>' })),
      lossCase('tableau : fonds de case en dégradé et en motif, une fois pour le tableau', { cellFills: 1 }, cells([{ text: 'A', fillXml: GRADIENT }, { text: 'B', fillXml: PATTERN }])),
      lossCase('tableau : texte vertical dans une case', { vertical: 1 }, cells([{ text: 'A', vert: 'vert270' }, { text: 'B' }])),
      lossCase('fond de diapositive en motif', { slidePatterns: 1 }, '', { slide: { bg: `<p:bg><p:bgPr>${PATTERN}<a:effectLst/></p:bgPr></p:bg>` } }),
      lossCase('minutage et effet de transition inconnu : le minutage est repris, seul l\'effet est compté', { transitions: 1 }, '', { slide: { transition: '<p:transition advTm="2000"><p:checker/></p:transition>' } }),
      lossCase('passage seul sans clic (advClick="0") : le temps est repris, le rapport dit que le clic fait aussi passer', { advanceClick: 1 }, '', { slide: { transition: '<p:transition advTm="5000" advClick="0"/>' } }),
      lossCase('sections de diapositives : celle qui a une diapositive devient une vraie section, celle qui n\'en a aucune est comptée', { sections: 1 }, '', { options: { presentationExt: SECTIONS } }),
      lossCase('police du thème : comptée sous son vrai nom, le thème n\'a plus de ligne à lui (il devient celui de la présentation)', { fonts: 1 }, lone(para(sm('Titre', '', '<a:latin typeface="+mj-lt"/>')))),
      lossCase('couleurs du thème : rien au rapport que la perte de l\'objet', { dashes: 1 }, card({ fill: scheme('accent1'), line: unreadable })),
    ];
  };
  // Tout ce que le fichier peut demander, une fois chaque : une diapositive par cas (les cas qui changent tout le fichier n'y sont pas) ; `expect` en est le rapport attendu. Le test à la vraie souris le donne à choisir
  // pour voir la fenêtre au rapport le plus long.
  // La partie d'un graphique en barres de PowerPoint (2 séries sur 3 catégories, titre « Résultats »), pour les essais du rapport et du cadre de chiffres.
  function chartPartXml() {
      const C = 'xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';
      const str = (list, tag) => `<c:${tag}><c:strRef><c:f>Feuil1!A1</c:f><c:strCache><c:ptCount val="${list.length}"/>${list.map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join('')}</c:strCache></c:strRef></c:${tag}>`;
      const num = (list, tag) => `<c:${tag}><c:numRef><c:f>Feuil1!B2</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${list.length}"/>${list.map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join('')}</c:numCache></c:numRef></c:${tag}>`;
      const ser = (idx, name, values, color) => `<c:ser><c:idx val="${idx}"/><c:order val="${idx}"/>${str([name], 'tx')}<c:spPr>${color ? `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill>` : ''}</c:spPr>${str(['T1', 'T2', 'T3'], 'cat')}${num(values, 'val')}</c:ser>`;
      return `${'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'}<c:chartSpace ${C}><c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:p><a:r><a:t>Résultats</a:t></a:r></a:p></c:rich></c:tx></c:title><c:plotArea><c:barChart><c:barDir val="col"/><c:grouping val="clustered"/>${ser(0, 'Ventes', [12, 18.5, 9], '0070C0')}${ser(1, 'Coûts', [7, 10, 4], '')}</c:barChart></c:plotArea></c:chart></c:chartSpace>`;
  }
  // La partie d'un camembert de PowerPoint : trois parts de trois couleurs (`dPt`), pour la perte « couleur de chaque part » (le module de Grist BI dessine avec ses propres couleurs).
  function pieChartPartXml() {
    const C = 'xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';
    const pts = (list, tag, fmt) => `<c:${tag}><c:${fmt ? 'numRef' : 'strRef'}><c:f>Feuil1!A1</c:f><c:${fmt ? 'numCache><c:formatCode>General</c:formatCode' : 'strCache'}><c:ptCount val="${list.length}"/>${list.map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join('')}</c:${fmt ? 'numCache' : 'strCache'}></c:${fmt ? 'numRef' : 'strRef'}></c:${tag}>`;
    const dPt = (i, hex) => `<c:dPt><c:idx val="${i}"/><c:bubble3D val="0"/><c:spPr><a:solidFill><a:srgbClr val="${hex}"/></a:solidFill></c:spPr></c:dPt>`;
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace ${C}><c:chart><c:autoTitleDeleted val="1"/><c:plotArea><c:pieChart><c:varyColors val="1"/><c:ser><c:idx val="0"/><c:order val="0"/>${pts(['Domaine'], 'tx')}${dPt(0, '998F72')}${dPt(1, 'BFAE8A')}${dPt(2, 'D9CFBF')}${pts(['Vie', 'Physique', 'Société'], 'cat')}${pts([20, 9, 6], 'val', true)}</c:ser></c:pieChart></c:plotArea></c:chart></c:chartSpace>`;
  }
  function everyKindOfLoss() {
    const cases = textLosses().concat(objectLosses(), fileLosses()).filter(c => !c.alone);
    const options = { media: { 'p.png': TWO_TONE(), 'q.emf': btoa('EMF') }, slides: cases.map(c => Object.assign({ rels: LOSS_RELS }, c.slide, { shapes: c.shapes })) };
    // Les parties d'un même nom de dossier (les graphiques) s'additionnent d'un cas à l'autre au lieu de se remplacer.
    cases.forEach((c) => { const parts = Object.assign({}, options.parts, c.options && c.options.parts); Object.assign(options, c.options); if (Object.keys(parts).length) options.parts = parts; });
    const expect = {};
    cases.forEach((c) => { Object.keys(c.expect).forEach((key) => { expect[key] = (expect[key] || 0) + c.expect[key]; }); });
    return { options, expect };
  }

  // Ici le module de Grist BI n'est pas là : un camembert est « dessiné » par un faux module (le vrai, hébergé par GFS, est celui de dev-tests/verify-pptx-import-chart.mjs) ; les autres graphiques gardent leur tableau.
  async function withFakeModule(work) {
    const real = ChartEntry.importChart;
    ChartEntry.importChart = async (model, ...rest) => (model.kind === 'pie' ? { ok: true, attrs: { alt: 'Graphique', chartSpec: '{"v":2}', chartData: '{}', chartScope: 'all', chartName: 'Camembert' } } : real.call(ChartEntry, model, ...rest));
    try { return await work(); } finally { ChartEntry.importChart = real; }
  }
  const runLosses = async (list) => {
    const { bad, expect } = checker();
    for (const c of list) {
      const got = reportOf(await withFakeModule(() => run1(lossDeck(c))));
      expect(c.label, sameReport(got, c.expect), { got, want: c.expect });
    }
    return result(bad);
  };
  add('pptx_import_report_says_what_a_text_asks_and_the_editor_cannot_do',
    'Le rapport dit, une fois par texte, ce que le fichier demande d\'un texte et que l\'éditeur ne sait pas faire : tabulations, droite à gauche, colonnes, texte vertical, espacement des caractères, petites capitales, ombre ou contour des lettres, dégradé, souligné autre que simple, police absente, puce d\'une autre couleur ou taille, d\'un autre signe, en image',
    () => runLosses(textLosses()));
  add('pptx_import_report_says_what_a_shape_or_a_line_asks_and_the_editor_cannot_draw',
    'Le rapport dit, une fois par objet et par genre, ce que le fichier demande d\'une forme ou d\'un trait que l\'éditeur ne dessine pas : liste de tirets illisible, pointes spéciales, ombre (celle du thème comprise), lueur, reflet, relief, motif, image en fond, objet masqué, bulle ovale, lien, texte alternatif ; jamais pour un objet qui n\'arrive pas',
    () => runLosses(objectLosses()));
  add('pptx_import_report_says_what_an_image_a_table_a_slide_or_the_file_asks_and_the_editor_cannot_do',
    'Le rapport dit ce que le fichier demande d\'une image (forme, réglages, bordure, ombre, lien), d\'un tableau (fonds en dégradé ou en motif, texte vertical), d\'une diapositive (fond en motif, minutage), du fichier (sections, police du thème sous son vrai nom ; le thème lui-même n\'est plus une perte)',
    () => runLosses(fileLosses()));

  // Chantier 3a « Transparence » : le fond et le trait translucides sont repris tels quels (couleur et transparence), plus mêlés au blanc.
  add('pptx_import_translucent_fills_and_lines_keep_their_color_and_their_transparency',
    'Le fond ou le trait translucide d\'une forme, d\'un trait ou d\'un rectangle mince garde sa couleur et sa transparence (opacité de 40 % : 60 % de transparence) au lieu d\'être mêlé au blanc ; un fond totalement transparent le reste ; un dégradé garde sa couleur moyenne mêlée au fond ; le rapport n\'en dit rien',
    async () => {
      const r = await run1({ slides: [{ shapes:
        card({ id: 2, fill: translucent(40000), line: ln(3, translucent(25000)) })
        + stroke({ id: 3, line: ln(3, translucent(50000)) })
        + sp({ id: 4, name: 'Zone', x: 500, y: 60, w: 100, h: 60, fill: translucent(0), line: ln(1.5, solid('2F5597')), text: para(sm('Zone')) })
        + sp({ id: 5, name: 'Règle', x: 100, y: 480, w: 300, h: 2, fill: translucent(30000) })
        + sp({ id: 6, name: 'Dégradé', x: 500, y: 200, w: 100, h: 60, fill: GRADIENT.replace('<a:srgbClr val="FF0000"/>', '<a:srgbClr val="FF0000"><a:alpha val="50000"/></a:srgbClr>'), text: para(sm('Dégradé')) })
        + sp({ id: 7, name: 'Opaque', x: 500, y: 300, w: 100, h: 60, fill: solid('70AD47'), line: ln(2, solid('2F5597')), text: para(sm('Opaque')) }),
      }] });
      const { bad, expect } = checker();
      const frames = slidesOf(r.html)[0].frames;
      const byText = name => frames.find(f => new RegExp(name).test(f.text));
      const card1 = byText('Texte');
      expect('un fond à 40 % d\'opacité : sa couleur (#ff0000) et 60 % de transparence, pas un rose plein', !!card1 && card1.fill === '#ff0000' && card1.fillTr === 60, card1);
      expect('un trait à 25 % d\'opacité : sa couleur et 75 % de transparence', !!card1 && card1.line === '#ff0000' && card1.lineTr === 75, card1);
      const connector = frames.find(f => f.shape === 'line' && near(f.lw, 3));
      expect('un trait de connecteur à 50 % d\'opacité : 50 % de transparence', !!connector && connector.line === '#ff0000' && connector.lineTr === 50, connector);
      const zone = byText('Zone');
      expect('un fond totalement transparent (opacité 0) reste transparent à 100 %, son trait plein reste opaque', !!zone && zone.fillTr === 100 && zone.fill === '#ff0000' && zone.lineTr === 0, zone);
      const rule = frames.find(f => f.shape === 'line' && near(f.lw, 2));
      expect('un rectangle mince translucide (30 % d\'opacité) devient un trait de 70 % de transparence', !!rule && rule.line === '#ff0000' && rule.lineTr === 70, rule);
      const gradient = byText('Dégradé');
      expect('un dégradé garde sa couleur moyenne mêlée au fond, sans transparence (comme avant)', !!gradient && gradient.fillTr === 0 && /^#[0-9a-f]{6}$/.test(gradient.fill), gradient);
      const opaque = byText('Opaque');
      expect('un fond et un trait opaques n\'ont aucune transparence', !!opaque && opaque.fillTr === 0 && opaque.lineTr === 0, opaque);
      expect('le rapport ne dit rien de la transparence : seulement le dégradé', sameReport(reportOf(r), { gradients: 1 }), r.report);
      return result(bad);
    });

  // Chantier 3b « Tirets et bouts » : le tiret et le bout du trait sont repris tels quels.
  const DASH_NAMES = ['sysDot', 'dot', 'sysDash', 'dash', 'lgDash', 'sysDashDot', 'dashDot', 'lgDashDot', 'sysDashDotDot', 'lgDashDotDot'];
  const stroked = (widthPt, dashXml, cap = '', color = 'C00000') => `<a:ln w="${emu(widthPt)}"${cap ? ` cap="${cap}"` : ''}>${solid(color)}${dashXml}</a:ln>`;
  // Le style d'un objet qui cite le trait `idx` du thème (lnRef) : son tiret et son bout viennent du thème quand l'objet ne les dit pas.
  const themedLine = idx => `<p:style><a:lnRef idx="${idx}"><a:srgbClr val="2F5597"/></a:lnRef><a:fillRef idx="0"><a:srgbClr val="000000"/></a:fillRef><a:effectRef idx="0"><a:srgbClr val="000000"/></a:effectRef><a:fontRef idx="minor"><a:srgbClr val="000000"/></a:fontRef></p:style>`;
  add('pptx_import_links_to_another_slide_are_kept_with_a_bookmark_on_the_target',
    'Lot 10b : un lien vers une autre diapositive du fichier (sur une série de caractères, sur une forme à texte, sur une image, et les liens « suivante », « précédente », « première », « dernière » de PowerPoint) devient un lien vers le signet `slide-N` de cette diapositive, qui porte alors cette adresse et le nom « Diapositive N » dans son repère ; une diapositive que rien ne vise n\'a pas de signet ; un lien vers une diapositive absente du fichier, ou la fin du diaporama, est compté ou laissé',
    async () => {
      const goTo = (id, extra = '') => '<a:hlinkClick r:id="' + id + '" action="ppaction://hlinksldjump"' + extra + '/>';
      const show = jump => '<a:hlinkClick r:id="" action="ppaction://hlinkshowjump?jump=' + jump + '"/>';
      const rels = [IMAGE_REL('rId2', 'p.png'), { id: 'rId3', type: 'slide', target: 'slide3.xml' }, { id: 'rId4', type: 'slide', target: 'slide2.xml' }, { id: 'rId5', type: 'slide', target: 'slide99.xml' }];
      const r = await run1({
        media: { 'p.png': TWO_TONE() },
        slides: [
          {
            rels,
            shapes: textBox(20, 20, 400, 40, para(run('Aller', '', goTo('rId3')) + run(' puis ') + run('Suivante', '', show('nextslide')) + run(' ou ') + run('Absente', '', goTo('rId5'))), { id: 2 })
              + sp({ id: 3, name: 'Bouton', x: 20, y: 100, w: 200, h: 60, fill: solid('DDEEFF'), cnvInner: goTo('rId4'), text: para(run('Bouton')) })
              + pic({ id: 4, x: 400, y: 100, w: 100, h: 80, descr: 'Une photo', cnvInner: goTo('rId4') })
              + textBox(20, 200, 400, 40, para(run('Fin', '', show('endshow'))), { id: 5 }),
          },
          { rels: [], shapes: textBox(20, 20, 400, 40, para(run('Deux ')), { id: 2 }) },
          { rels: [], shapes: textBox(20, 20, 400, 40, para(run('Retour', '', show('firstslide')) + run(' ') + run('Précédente', '', show('previousslide')) + run(' ') + run('Dernière', '', show('lastslide'))), { id: 2 }) },
        ],
      });
      const { bad, expect } = checker();
      const slides = slidesOf(r.html);
      const hrefsIn = (index) => Array.from(body(slides[index].frames.map(f => f.inner).join('')).querySelectorAll('a')).map(a => a.getAttribute('href') + ':' + a.textContent);
      const anchors = slides.map(slide => slide.props && slide.props.anchorId ? slide.props.anchorId : '');
      expect('une diapositive que vise un lien porte son signet, les autres non', anchors.join('|') === 'slide-1|slide-2|slide-3', anchors);
      expect('son nom est « Diapositive N » (« Slide N »)', slides.every((slide, i) => slide.props && new RegExp('^(Diapositive|Slide) ' + (i + 1) + '$').test(slide.props.anchorName)), slides.map(slide => slide.props && slide.props.anchorName));
      const first = hrefsIn(0);
      expect('sur une série de caractères : « Aller » mène à la 3e diapositive, « Suivante » à la 2e ; la diapositive absente et la fin du diaporama n\'ont pas de lien', first.includes('#slide-3:Aller') && first.includes('#slide-2:Suivante') && !first.some(x => /Absente|Fin/.test(x)), first);
      const button = slides[0].frames.find(f => /Bouton/.test(f.text));
      expect('sur une forme à texte : le texte mène à la 2e diapositive', !!button && /<a [^>]*href="#slide-2"[^>]*>/.test(button.inner), button && button.inner);
      const img = body(r.html).querySelector('img.editor-image');
      expect('sur une image : l\'image est enveloppée d\'un lien vers la 2e diapositive', !!img && !!img.closest('a') && img.closest('a').getAttribute('href') === '#slide-2', img && img.outerHTML.slice(0, 160));
      const third = hrefsIn(2);
      expect('« première », « précédente » et « dernière » se comptent depuis la diapositive du lien', third.includes('#slide-1:Retour') && third.includes('#slide-2:Précédente') && third.includes('#slide-3:Dernière'), third);
      expect('seuls le lien vers la diapositive absente est compté (« diapositive » : 1), et le lien de fin du diaporama ne l\'est pas', sameReport(reportOf(r), { slideLinks: 1 }), r.report);
      return result(bad);
    });

  add('pptx_import_object_links_and_alternative_texts_are_kept',
    'Lot 10a : le texte alternatif (`descr`) d\'une forme, d\'un trait, d\'une forme remplie d\'une image et d\'une image est repris (`alt` du cadre, de l\'image) ; un lien web posé sur une image l\'enveloppe d\'un lien, posé sur une forme il lie tout son texte (sauf les caractères qui ont le leur) et devient aussi le lien du cadre (lot des liens d\'objet) ; un lien vers une diapositive absente du fichier, ou posé sur un trait, est compté au rapport (`objectLinks`), le texte alternatif jamais',
    async () => {
      const web = '<a:hlinkClick r:id="rId9"/>';
      const slide = '<a:hlinkClick r:id="rId8" action="ppaction://hlinksldjump"/>';
      const r = await run1({
        media: { 'p.png': TWO_TONE() },
        slides: [{
          rels: [IMAGE_REL('rId2', 'p.png'), { id: 'rId9', type: 'hyperlink', target: 'https://example.org/page', external: true }, { id: 'rId10', type: 'hyperlink', target: 'https://example.org/own', external: true }, { id: 'rId8', type: 'slide', target: 'slide2.xml' }],
          shapes: sp({ id: 2, name: 'Bouton', x: 60, y: 60, w: 300, h: 100, fill: solid('DDEEFF'), cnv: 'descr="Un bouton"', cnvInner: web, text: para(run('Bouton') + run('Propre', '', '<a:hlinkClick r:id="rId10"/>')) })
            + sp({ id: 3, name: 'Sans lien', x: 60, y: 200, w: 300, h: 100, fill: solid('DDEEFF'), cnv: 'descr="Un cadre"', text: para(run('Cadre')) })
            + cxn({ id: 4, x: 60, y: 340, w: 300, h: 0, line: ln(3, solid('C00000')), cnv: 'descr="Une flèche"' })
            + pic({ id: 5, x: 500, y: 60, w: 200, h: 140, descr: 'Une photo', cnvInner: web })
            + sp({ id: 6, name: 'Vers diapositive', x: 500, y: 240, w: 200, h: 80, fill: solid('DDEEFF'), cnvInner: slide, text: para(run('Saut')) }),
        }],
      });
      const { bad, expect } = checker();
      const frames = slidesOf(r.html)[0].frames;
      const byText = name => frames.find(f => new RegExp(name).test(f.text));
      const button = byText('Bouton');
      const hrefs = button ? Array.from(body(button.inner).querySelectorAll('a')).map(a => a.getAttribute('href') + ':' + a.textContent) : [];
      expect('le texte alternatif de la forme est repris', !!button && button.alt === 'Un bouton', button && button.alt);
      expect('le lien de la forme lie son texte, la série qui a le sien le garde', hrefs.join(' ') === 'https://example.org/page:Bouton https://example.org/own:Propre', hrefs);
      expect('une forme sans lien n\'en a pas, mais garde son texte alternatif', !!byText('Cadre') && byText('Cadre').alt === 'Un cadre' && !/<a /.test(byText('Cadre').inner), byText('Cadre') && byText('Cadre').inner);
      expect('le cadre de la forme à lien porte aussi son adresse (un clic n\'importe où sur la forme la suit), celui d\'une forme sans lien n\'en a pas', !!button && button.link === 'https://example.org/page' && byText('Cadre').link === '', [button && button.link, byText('Cadre') && byText('Cadre').link]);
      const arrow = frames.find(f => f.shape === 'line' && f.alt);
      expect('le texte alternatif du trait est repris', !!arrow && arrow.alt === 'Une flèche', frames.map(f => [f.shape, f.alt]));
      const img = body(r.html).querySelector('img.editor-image');
      expect('l\'image garde son texte alternatif et porte son lien', !!img && img.getAttribute('alt') === 'Une photo' && !!img.closest('a') && img.closest('a').getAttribute('href') === 'https://example.org/page', img && img.parentElement.outerHTML.slice(0, 120));
      expect('seul le lien vers une diapositive est compté', sameReport(reportOf(r), { objectLinks: 1 }), r.report);
      return { pass: bad.length === 0, notes: JSON.stringify({ bad, report: r.report }) };
    });
  add('pptx_export_writes_the_alternative_text_of_frames_and_lines_and_round_trips',
    'Lot 10a : le texte alternatif d\'un cadre de texte, d\'une forme et d\'un trait est écrit `descr` par l\'export PowerPoint (rien d\'écrit sans texte alternatif), relu par l\'import il redonne le même `alt`',
    async () => {
      await ExportEngines.ensure('pptx');
      await ready();
      const box = (y, extra, inner) => FreeFrame.html(Object.assign({ x: 60, y, w: 300, h: 80 }, extra), inner);
      const html = box(40, { alt: 'Un cadre "libre"' }, '<p>Cadre</p>') + box(160, { shape: 'rect', fill: '#ddeeff', alt: 'Un bouton' }, '<p>Forme</p>')
        + FreeFrame.html({ x: 60, y: 300, w: 300, h: 0, shape: 'line', line: '#c00000', lw: 3, alt: 'Une flèche' }, '') + box(380, {}, '<p>Sans</p>');
      const blob = await PptxExport.fromHtml(html, { title: 'x' });
      const buffer = await blob.arrayBuffer();
      const xml = await (await JSZip.loadAsync(buffer)).file('ppt/slides/slide1.xml').async('string');
      const descrs = (xml.match(/<p:cNvPr [^>]*>/g) || []).map(t => (t.match(/ descr="([^"]*)"/) || [])[1]).filter(Boolean);
      const r = await PptxImport.fromBuffer(buffer);
      const frames = slidesOf(r.html)[0].frames;
      const alts = frames.map(f => f.alt).filter(Boolean);
      const dom = body(box(40, { alt: 'Un cadre' }, '<p>Cadre</p>')).querySelector('.pp-free-frame');
      const pass = descrs.join('|') === 'Un cadre &quot;libre&quot;|Un bouton|Une flèche' && alts.join('|') === 'Un cadre "libre"|Un bouton|Une flèche' && frames.length === 4
        && FreeFrame.measuresOf(dom).alt === 'Un cadre';
      return { pass, notes: JSON.stringify({ descrs, alts }) };
    });
  add('pptx_import_object_links_keep_only_web_mail_and_phone_addresses',
    'Lot 10a : le lien posé sur une forme à texte ou sur une image n\'est repris (dans son texte et dans son cadre) que pour une adresse web (http, https, quelle que soit la casse), de courrier (mailto) ou de téléphone (tel) ; un lien vers un fichier (file) ou un programme (javascript) n\'est pas repris, il est compté',
    async () => {
      const targets = { rId11: 'mailto:ecrire@example.org', rId12: 'tel:+33123456789', rId13: 'file:///C:/Dossier/note.docx', rId14: 'javascript:alert(1)', rId15: 'HTTPS://EXAMPLE.ORG/MAJUSCULES', rId16: 'HTTP://EXAMPLE.ORG/AUTRE' };
      const rels = Object.keys(targets).map(id => ({ id, type: 'hyperlink', target: targets[id], external: true })).concat([{ id: 'rId8', type: 'slide', target: 'slide2.xml' }]);
      const card = (id, rid, name) => sp({ id, name, x: 60, y: 40 + 70 * (id - 2), w: 300, h: 60, fill: solid('DDEEFF'), cnvInner: `<a:hlinkClick r:id="${rid}"/>`, text: para(run(name)) });
      const r = await run1({ slides: [{ rels, shapes: Object.keys(targets).map((rid, i) => card(i + 2, rid, 'Lien' + (i + 1))).join('') }] });
      const { bad, expect } = checker();
      const frames = slidesOf(r.html)[0].frames;
      const hrefOf = name => { const f = frames.find(x => x.text === name); const a = f && body(f.inner).querySelector('a'); return a ? a.getAttribute('href') : null; };
      expect('mailto est repris', hrefOf('Lien1') === 'mailto:ecrire@example.org', hrefOf('Lien1'));
      expect('tel est repris', hrefOf('Lien2') === 'tel:+33123456789', hrefOf('Lien2'));
      expect('file n\'est pas repris', hrefOf('Lien3') === null, hrefOf('Lien3'));
      expect('javascript n\'est pas repris', hrefOf('Lien4') === null, hrefOf('Lien4'));
      expect('HTTPS en majuscules est repris', /^https:\/\/example\.org\/MAJUSCULES$/i.test(hrefOf('Lien5') || ''), hrefOf('Lien5'));
      expect('HTTP en majuscules est repris', /^http:\/\/example\.org\/AUTRE$/i.test(hrefOf('Lien6') || ''), hrefOf('Lien6'));
      const linkOf = (name) => { const f = frames.find(x => x.text === name); return f ? f.link : null; };
      expect('le cadre porte les mêmes adresses : courrier, téléphone, HTTPS et HTTP en majuscules repris ; fichier et javascript ni dans le texte ni dans le cadre',
        linkOf('Lien1') === 'mailto:ecrire@example.org' && linkOf('Lien2') === 'tel:+33123456789' && linkOf('Lien3') === '' && linkOf('Lien4') === ''
        && /^https:\/\/example\.org\/MAJUSCULES$/i.test(linkOf('Lien5') || '') && /^http:\/\/example\.org\/AUTRE$/i.test(linkOf('Lien6') || ''), [1, 2, 3, 4, 5, 6].map(n => linkOf('Lien' + n)));
      expect('le rapport compte les deux liens perdus', sameReport(reportOf(r), { objectLinks: 2 }), r.report);
      return { pass: bad.length === 0, notes: JSON.stringify({ bad, report: r.report }) };
    });
  add('pptx_import_object_links_become_the_link_of_the_frame',
    'Liens d\'objet (carte « Lien, puis aperçu animé d\'affilée », second niveau) : le lien posé sur une forme ou sur une image (adresse, autre diapositive du fichier, action « suivante », « précédente », « première », « dernière », « dernière vue », « fin ») devient le lien du CADRE (`data-ff-link`, js/frame-link.js) : une adresse ou une diapositive lie aussi le texte de la forme, une action ne lie que le cadre ; une forme sans fond, sans trait ni texte mais avec un lien est gardée (une zone cliquable) ; un lien vers un fichier ou un diaporama personnalisé n\'est pas repris, il est compté',
    async () => {
      const goTo = (id) => '<a:hlinkClick r:id="' + id + '" action="ppaction://hlinksldjump"/>';
      const show = jump => '<a:hlinkClick r:id="" action="ppaction://hlinkshowjump?jump=' + jump + '"/>';
      const button = (id, name, y, link) => sp({ id, name, x: 20, y, w: 160, h: 36, fill: solid('DDEEFF'), cnvInner: link, text: para(run(name)) });
      const rels = [IMAGE_REL('rId2', 'p.png'), { id: 'rId9', type: 'hyperlink', target: 'https://example.org/page', external: true }, { id: 'rId10', type: 'hyperlink', target: 'file:///C:/Dossier/note.docx', external: true },
        { id: 'rId3', type: 'slide', target: 'slide3.xml' }, { id: 'rId4', type: 'slide', target: 'slide2.xml' }];
      const r = await run1({
        media: { 'p.png': TWO_TONE() },
        slides: [
          {
            rels,
            shapes: button(2, 'Web', 20, '<a:hlinkClick r:id="rId9"/>') + button(3, 'Trois', 60, goTo('rId3')) + button(4, 'Suivant', 100, show('nextslide')) + button(5, 'Précédent', 140, show('previousslide'))
              + button(6, 'Début', 180, show('firstslide')) + button(7, 'Dernier', 220, show('lastslide')) + button(8, 'Retour', 260, show('lastslideviewed')) + button(9, 'Fin', 300, show('endshow'))
              + button(10, 'Fichier', 340, '<a:hlinkClick r:id="rId10"/>') + button(11, 'Perso', 380, '<a:hlinkClick r:id="" action="ppaction://customshow?id=0&amp;return=true"/>')
              + sp({ id: 12, name: 'Zone', x: 400, y: 20, w: 200, h: 100, cnvInner: goTo('rId4') })
              + pic({ id: 13, x: 400, y: 160, w: 120, h: 80, descr: 'Suite', cnvInner: show('nextslide') })
              + pic({ id: 14, x: 560, y: 160, w: 120, h: 80, descr: 'Site', cnvInner: '<a:hlinkClick r:id="rId9"/>' }),
          },
          { rels: [], shapes: textBox(20, 20, 400, 40, para(run('Deux ')), { id: 2 }) },
          { rels: [], shapes: textBox(20, 20, 400, 40, para(run('Trois ')), { id: 2 }) },
        ],
      });
      const { bad, expect } = checker();
      const slides = slidesOf(r.html);
      const frames = slides[0].frames;
      const named = name => frames.find(f => f.text === name);
      const linkOf = name => (named(name) ? named(name).link : null);
      const textLinks = name => (named(name) ? Array.from(body(named(name).inner).querySelectorAll('a')).map(a => a.getAttribute('href')) : null);
      expect('une adresse web : le cadre la porte, le texte de la forme aussi', linkOf('Web') === 'https://example.org/page' && textLinks('Web').join() === 'https://example.org/page', named('Web') && [named('Web').link, named('Web').inner]);
      expect('une autre diapositive du fichier : le cadre porte son signet, le texte aussi', linkOf('Trois') === '#slide-3' && textLinks('Trois').join() === '#slide-3', named('Trois') && [named('Trois').link, named('Trois').inner]);
      const actions = { Suivant: 'pp:next', 'Précédent': 'pp:prev', 'Début': 'pp:first', Dernier: 'pp:last', Retour: 'pp:back', Fin: 'pp:end' };
      Object.keys(actions).forEach((name) => {
        expect('« ' + name + ' » est l\'action du diaporama ' + actions[name] + ', portée par le cadre seul (le texte n\'est pas lié)', linkOf(name) === actions[name] && textLinks(name).length === 0, named(name) && [named(name).link, named(name).inner]);
      });
      expect('un lien vers un fichier ou un diaporama personnalisé n\'est pas repris : ni cadre lié, ni texte lié', linkOf('Fichier') === '' && textLinks('Fichier').length === 0 && linkOf('Perso') === '' && textLinks('Perso').length === 0, [linkOf('Fichier'), linkOf('Perso')]);
      const zone = frames.find(f => f.text === '' && f.link === '#slide-2');
      expect('une forme sans fond, sans trait ni texte mais avec un lien est gardée : une zone cliquable vers la 2e diapositive', !!zone && !zone.fill && !zone.line, frames.map(f => [f.text, f.link, f.fill]));
      const imgFrames = frames.filter(f => /<img /.test(f.inner));
      const pictureNamed = alt => imgFrames.find(f => { const img = body(f.inner).querySelector('img'); return !!img && img.getAttribute('alt') === alt; });
      const next = pictureNamed('Suite');
      const site = pictureNamed('Site');
      expect('une image à action du diaporama : le cadre la porte, l\'image n\'est pas enveloppée d\'un lien', !!next && next.link === 'pp:next' && !/<a /.test(next.inner), next && [next.link, next.inner.slice(0, 100)]);
      expect('une image à lien web : enveloppée d\'un lien comme avant, le cadre n\'en a pas', !!site && site.link === '' && /<a [^>]*href="https:\/\/example\.org\/page"/.test(site.inner), site && [site.link, site.inner.slice(0, 120)]);
      const anchors = slides.map(slide => (slide.props && slide.props.anchorId) || '');
      expect('les diapositives visées par un lien portent leur signet, pas la première ni celles que seule une action vise', anchors.join('|') === '|slide-2|slide-3', anchors);
      expect('seuls le lien vers un fichier et celui vers un diaporama personnalisé sont comptés', sameReport(reportOf(r), { objectLinks: 2 }), r.report);
      return result(bad);
    });
  add('pptx_export_object_links_round_trip_through_the_import',
    'Liens d\'objet : un cadre ou une forme à lien (adresse, courrier, téléphone, action du diaporama) s\'exporte en lien d\'objet de PowerPoint (`hlinkClick` dans `p:cNvPr`, `ppaction://hlinkshowjump?jump=...` sans cible dans le fichier pour une action) ; relu par l\'import il redonne le même lien ; un cadre sans lien n\'en écrit pas ; une image du cadre prend le lien de l\'objet',
    async () => {
      await ExportEngines.ensure('pptx');
      await ready();
      const box = (y, extra, inner) => FreeFrame.html(Object.assign({ x: 60, y, w: 300, h: 60, shape: 'rect', fill: '#ddeeff' }, extra), inner);
      const links = { Web: 'https://example.org/page', Courrier: 'mailto:ecrire@example.org', Tel: 'tel:+33123456789', Suivante: 'pp:next', Precedente: 'pp:prev', Premiere: 'pp:first', Derniere: 'pp:last', Retour: 'pp:back', Fin: 'pp:end' };
      const names = Object.keys(links);
      const html = names.map((name, i) => box(10 + i * 50, { link: links[name] }, '<p>' + name + '</p>')).join('') + box(480, {}, '<p>Sans</p>');
      const blob = await PptxExport.fromHtml(html, { title: 'x' });
      const buffer = await blob.arrayBuffer();
      const zip = await JSZip.loadAsync(buffer);
      const xml = await zip.file('ppt/slides/slide1.xml').async('string');
      const rels = await zip.file('ppt/slides/_rels/slide1.xml.rels').async('string');
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      const relDoc = new DOMParser().parseFromString(rels, 'application/xml');
      const targetOf = id => { const rel = Array.from(relDoc.getElementsByTagName('Relationship')).find(x => x.getAttribute('Id') === id); return rel ? rel.getAttribute('Target') : null; };
      const shapes = Array.from(doc.getElementsByTagName('p:sp')).map((sp) => {
        const cnv = sp.getElementsByTagName('p:cNvPr')[0];
        const link = Array.from(cnv.children).find(c => c.tagName === 'a:hlinkClick');
        return { text: Array.from(sp.getElementsByTagName('a:t')).map(x => x.textContent).join(''), action: link ? link.getAttribute('action') : null, target: link && link.getAttribute('r:id') ? targetOf(link.getAttribute('r:id')) : null };
      });
      const byText = name => shapes.find(s => s.text === name) || {};
      const jumps = { Suivante: 'nextslide', Precedente: 'previousslide', Premiere: 'firstslide', Derniere: 'lastslide', Retour: 'lastslideviewed', Fin: 'endshow' };
      const writes = byText('Web').target === links.Web && byText('Web').action === null && byText('Courrier').target === links.Courrier && byText('Tel').target === links.Tel
        && Object.keys(jumps).every(name => byText(name).action === 'ppaction://hlinkshowjump?jump=' + jumps[name] && byText(name).target === null) && byText('Sans').action === null && byText('Sans').target === null;
      const r = await PptxImport.fromBuffer(buffer);
      const back = {};
      slidesOf(r.html)[0].frames.forEach((f) => { back[f.text] = f.link; });
      const same = names.every(name => back[name] === links[name]) && back.Sans === '';
      // Une image dans un cadre à lien prend le lien de l'objet quand elle n'a pas le sien (PowerPoint ne passe pas le clic à l'objet dessous).
      const picture = await PptxExport.fromHtml(box(40, { link: 'pp:next', h: 120 }, '<p><img class="editor-image" alt="Photo" src="data:image/png;base64,' + TWO_TONE() + '" style="width: 80px"></p>'), { title: 'x' });
      const pictureXml = await (await JSZip.loadAsync(await picture.arrayBuffer())).file('ppt/slides/slide1.xml').async('string');
      const pic = new DOMParser().parseFromString(pictureXml, 'application/xml').getElementsByTagName('p:pic')[0];
      const pictureLink = pic ? Array.from(pic.getElementsByTagName('p:cNvPr')[0].children).find(c => c.tagName === 'a:hlinkClick') : null;
      const pictureLinked = pictureLink ? pictureLink.getAttribute('action') : null;
      const pass = writes && same && pictureLinked === 'ppaction://hlinkshowjump?jump=nextslide';
      return { pass, notes: pass ? 'ok' : JSON.stringify({ shapes, back, pictureLinked }) };
    });
  add('pptx_import_hidden_objects_are_kept_hidden_and_a_hidden_group_hides_everything_in_it',
    'Lot 10c : un objet masqué du volet Sélection (forme, trait, image, groupe entier) est repris, masqué (`data-ff-hidden`), à sa place et avec son texte ; les autres ne le sont pas ; un tableau masqué (posé dans le texte), seul ou dans un groupe masqué, n\'est pas repris et le rapport le dit ; un objet masqué du masque de diapositive n\'est pas repris et le rapport le dit',
    async () => {
      const hide = xml => xml.replace(/(<p:cNvPr id="\d+" name="[^"]*")/, '$1 hidden="1"');
      const r = await run1({
        media: { 'p.png': TWO_TONE() },
        master: { shapes: sp({ id: 60, name: 'Logo masqué', x: 0, y: 500, w: 100, h: 30, fill: solid('FFC000'), cnv: 'hidden="1"', text: para(run('Décor masqué')) }) },
        slides: [{
          rels: [IMAGE_REL('rId2', 'p.png')],
          shapes: sp({ id: 2, name: 'Visible', x: 60, y: 60, w: 300, h: 80, fill: solid('DDEEFF'), text: para(run('Visible')) })
            + sp({ id: 3, name: 'Caché', x: 60, y: 160, w: 300, h: 80, fill: solid('DDEEFF'), cnv: 'hidden="1"', text: para(run('Caché')) })
            + cxn({ id: 4, x: 60, y: 300, w: 300, h: 0, line: ln(3, solid('C00000')), cnv: 'hidden="1"' })
            + hide(pic({ id: 5, x: 500, y: 60, w: 200, h: 140 }))
            + hide(grp({ id: 8, x: 400, y: 260, w: 300, h: 200, cx: 400, cy: 260, cw: 300, ch: 200, children: sp({ id: 9, name: 'Dans le groupe', x: 400, y: 260, w: 140, h: 60, fill: solid('DDEEFF'), text: para(run('Groupé')) }) + cxn({ id: 10, x: 400, y: 400, w: 200, h: 0, line: ln(2, solid('0000FF')) }) + table({ id: 11, x: 400, y: 330, cols: [100], rows: [{ h: 30, cells: [{ text: 'T' }] }] }) }))
            + hide(table({ id: 12, x: 60, y: 400, cols: [100], rows: [{ h: 30, cells: [{ text: 'U' }] }] })),
        }],
      });
      const { bad, expect } = checker();
      const frames = slidesOf(r.html)[0].frames;
      const hiddenOf = f => f.el.getAttribute('data-ff-hidden');
      const byText = name => frames.find(f => new RegExp(name).test(f.text));
      expect('la forme visible n\'est pas masquée', !!byText('Visible') && hiddenOf(byText('Visible')) === null, byText('Visible') && byText('Visible').el.outerHTML.slice(0, 160));
      expect('la forme masquée est reprise, avec son texte, masquée', !!byText('Caché') && hiddenOf(byText('Caché')) === '1', frames.map(f => [f.text, hiddenOf(f)]));
      const lines = frames.filter(f => f.shape === 'line');
      expect('le trait masqué est repris masqué, celui du groupe masqué aussi', lines.length === 2 && lines.every(f => hiddenOf(f) === '1'), lines.map(f => hiddenOf(f)));
      expect('la forme du groupe masqué l\'est', !!byText('Groupé') && hiddenOf(byText('Groupé')) === '1');
      const images = frames.filter(f => /<img/.test(f.inner) || f.el.querySelector('img'));
      expect('l\'image masquée est reprise masquée', images.length >= 1 && images.every(f => hiddenOf(f) === '1'), images.length);
      const tableFrames = slidesOf(r.html)[0].tableFrames;
      expect('les deux tableaux masqués (celui du groupe masqué compris) sont repris, dans un cadre masqué', tableFrames.length === 2 && tableFrames.every(f => hiddenOf(f) === '1'), tableFrames.map(f => hiddenOf(f)));
      expect('le rapport ne compte que l\'objet masqué du masque', sameReport(reportOf(r), { hiddenObjects: 1 }), r.report);
      return { pass: bad.length === 0, notes: JSON.stringify({ bad, report: r.report }) };
    });
  add('pptx_export_writes_hidden_objects_hidden_and_round_trips',
    'Lot 10c : un cadre, une forme ou un trait masqué (`data-ff-hidden`) est écrit masqué (`hidden="1"` sur chacun des objets qu\'il est devenu, et seulement sur eux), relu par l\'import il est de nouveau masqué ; la diapositive n\'en garde aucun autre',
    async () => {
      await ExportEngines.ensure('pptx');
      await ready();
      const box = (y, extra, inner) => FreeFrame.html(Object.assign({ x: 60, y, w: 300, h: 80 }, extra), inner);
      const html = box(40, {}, '<p>Visible</p>') + box(160, { shape: 'rect', fill: '#ddeeff', hidden: '1' }, '<p>Caché</p>')
        + FreeFrame.html({ x: 60, y: 300, w: 300, h: 0, shape: 'line', line: '#c00000', lw: 3, hidden: '1' }, '') + box(380, {}, '<p>Visible aussi</p>');
      const blob = await PptxExport.fromHtml(html, { title: 'x' });
      const buffer = await blob.arrayBuffer();
      const xml = await (await JSZip.loadAsync(buffer)).file('ppt/slides/slide1.xml').async('string');
      const marked = (xml.match(/<p:cNvPr [^>]*hidden="1"[^>]*>/g) || []).length;
      const objects = (xml.match(/<p:cNvPr /g) || []).length - 1;
      const r = await PptxImport.fromBuffer(buffer);
      const frames = slidesOf(r.html)[0].frames;
      const hiddenBack = frames.filter(f => f.el.getAttribute('data-ff-hidden') === '1').map(f => f.shape === 'line' ? 'line' : f.text);
      const pass = marked === 2 && objects === 4 && hiddenBack.sort().join('|') === 'Caché|line' && frames.length === 4 && r.report.length === 0;
      return { pass, notes: JSON.stringify({ marked, objects, hiddenBack, report: r.report }) };
    });
  add('pptx_export_writes_links_between_slides_and_round_trips',
    'Lot 10b : un lien vers le signet d\'une diapositive (`#slide-2`, posé par l\'import) est écrit en lien vers cette diapositive (`hlinksldjump`, relation vers `slide2.xml`) ; relu par l\'import, le lien et le signet de la diapositive visée reviennent ; un lien vers un signet absent n\'est pas écrit',
    async () => {
      await ExportEngines.ensure('pptx');
      await ready();
      const frame = (y, inner) => FreeFrame.html({ x: 60, y, w: 400, h: 60 }, inner);
      const html = frame(40, '<p><a href="#slide-2">Aller</a> et <a href="#absent">Perdu</a></p>')
        + '<div class="page-break-marker"></div>'
        + SlideProps.html({ anchorId: 'slide-2', anchorName: 'Diapositive 2' }) + frame(40, '<p><a href="#slide-1">Retour</a></p>');
      const blob = await PptxExport.fromHtml(html, { title: 'x' });
      const buffer = await blob.arrayBuffer();
      const zip = await JSZip.loadAsync(buffer);
      const xml = await zip.file('ppt/slides/slide1.xml').async('string');
      const rels = await zip.file('ppt/slides/_rels/slide1.xml.rels').async('string');
      const jumps = (xml.match(/action="ppaction:\/\/hlinksldjump"/g) || []).length;
      const second = await zip.file('ppt/slides/slide2.xml').async('string');
      const r = await PptxImport.fromBuffer(buffer);
      const slides = slidesOf(r.html);
      const back = Array.from(body(slides[0].frames.map(f => f.inner).join('')).querySelectorAll('a')).map(a => a.getAttribute('href') + ':' + a.textContent);
      const pass = jumps === 1 && /Target="slide2\.xml"/.test(rels) && back.join('|') === '#slide-2:Aller'
        && !!slides[1].props && slides[1].props.anchorId === 'slide-2' && !(slides[0].props && slides[0].props.anchorId) && !/hlinksldjump/.test(second);
      return { pass, notes: JSON.stringify({ jumps, rels: rels.slice(0, 400), back, props: slides.map(slide => slide.props && slide.props.anchorId), second: /hlinksldjump/.test(second) }) };
    });
  add('pptx_import_dashes_and_caps_are_kept_on_every_kind_of_line',
    'Les dix tirets de PowerPoint, une liste (`custDash`) ramenée à sa forme canonique (4:3 : « dash »), le bout rond ou carré (`cap`) et ceux que le thème donne (`lnRef`) sont repris sur un connecteur, une forme, un rectangle mince et le décor du masque ; ceux que l\'objet dit l\'emportent sur ceux du thème (« solid », « flat ») ; une liste illisible laisse le trait plein et le rapport la dit ; le rapport ne dit rien d\'un tiret ou d\'un bout repris',
    async () => {
      const lines = DASH_NAMES.map((name, i) => cxn({ id: 10 + i, x: 40, y: 30 + 20 * i, w: 300, h: 0, line: stroked(2, `<a:prstDash val="${name}"/>`) }));
      const r = await run1({
        themeLines: { 2: { attrs: ' cap="rnd"', inner: '<a:prstDash val="sysDash"/>' } },
        master: { shapes: sp({ id: 60, name: 'Bandeau', x: 0, y: 500, w: 960, h: 30, fill: solid('FFC000'), line: stroked(2, '<a:prstDash val="dashDot"/>', 'sq') }) },
        slides: [{ shapes: lines.join('')
          + cxn({ id: 30, x: 400, y: 30, w: 300, h: 0, line: stroked(2, '<a:custDash><a:ds d="400000" sp="300000"/></a:custDash>') })
          + cxn({ id: 31, x: 400, y: 50, w: 300, h: 0, line: stroked(2, '<a:custDash><a:ds d="500000" sp="200000"/><a:ds d="100000" sp="200000"/></a:custDash>') })
          + cxn({ id: 32, x: 400, y: 70, w: 300, h: 0, line: stroked(2, '<a:custDash><a:ds d="400000" sp="300000"/><a:ds d="100000" sp="300000"/></a:custDash>') })
          + cxn({ id: 43, x: 400, y: 150, w: 300, h: 0, line: stroked(2, '<a:custDash><a:ds d="100000" sp="300000"/><a:ds d="100000" sp="300000"/></a:custDash>') })
          + cxn({ id: 33, x: 400, y: 90, w: 300, h: 0, line: stroked(2, '<a:prstDash val="solid"/>', 'flat') })
          + cxn({ id: 34, x: 400, y: 110, w: 300, h: 0, line: stroked(3, '<a:prstDash val="sysDot"/>', 'rnd') })
          + cxn({ id: 35, x: 400, y: 130, w: 300, h: 0, line: stroked(3, '', 'sq') })
          + sp({ id: 36, name: 'Carte', x: 400, y: 160, w: 200, h: 100, fill: solid('DDEEFF'), line: stroked(3, '<a:prstDash val="lgDash"/>', 'rnd', '2F5597'), text: para(sm('Carte')) })
          + sp({ id: 37, name: 'Thème', x: 400, y: 280, w: 200, h: 60, fill: solid('DDEEFF'), style: themedLine(2), text: para(sm('Thème')) })
          + sp({ id: 38, name: 'Thème gardé', x: 400, y: 360, w: 200, h: 60, fill: solid('DDEEFF'), line: '<a:ln><a:solidFill><a:srgbClr val="2F5597"/></a:solidFill><a:prstDash val="solid"/></a:ln>', style: themedLine(2), text: para(sm('Thème gardé')) })
          + sp({ id: 39, name: 'Thème plat', x: 400, y: 440, w: 200, h: 60, fill: solid('DDEEFF'), line: '<a:ln cap="flat"><a:solidFill><a:srgbClr val="2F5597"/></a:solidFill></a:ln>', style: themedLine(2), text: para(sm('Thème plat')) })
          + sp({ id: 40, name: 'Règle', x: 40, y: 260, w: 300, h: 3, line: stroked(3, '<a:prstDash val="dash"/>', 'rnd', '2F5597') })
          + sp({ id: 41, name: 'Règle pleine', x: 40, y: 300, w: 300, h: 3, fill: solid('70AD47'), line: stroked(3, '<a:prstDash val="dash"/>') })
          + sp({ id: 42, name: 'Illisible', x: 40, y: 340, w: 200, h: 60, fill: solid('DDEEFF'), line: unreadable, text: para(sm('Illisible')) }) }],
      });
      const { bad, expect } = checker();
      const frames = slidesOf(r.html)[0].frames;
      const lineAt = y => frames.find(f => f.shape === 'line' && f.x < 100 && near(f.y, y, 0.6));
      const byText = name => frames.find(f => new RegExp(name).test(f.text));
      expect('les dix tirets de PowerPoint sont repris, chacun sur son trait', DASH_NAMES.every((name, i) => { const f = lineAt(30 + 20 * i); return !!f && f.dash === name && f.cap === ''; }), DASH_NAMES.map((name, i) => [name, (lineAt(30 + 20 * i) || {}).dash]));
      const at = y => frames.find(f => f.shape === 'line' && f.x > 300 && near(f.y, y, 0.6));
      expect('une liste de 4:3 est le tiret « dash », celle de 4:3 et 1:3 le tiret « dashDot » ; une autre liste reste une liste', [[30, 'dash'], [50, '5:2 1:2'], [70, 'dashDot'], [150, '1:3 1:3']].every(([y, dash]) => !!at(y) && at(y).dash === dash), [30, 50, 70, 150].map(y => (at(y) || {}).dash));
      expect('un trait « solid » aux bouts plats reste plein et plat', !!at(90) && at(90).dash === '' && at(90).cap === '', at(90));
      expect('des points à bouts ronds : le tiret et le bout', !!at(110) && at(110).dash === 'sysDot' && at(110).cap === 'round', at(110));
      expect('un bout carré sans tiret : le bout seul', !!at(130) && at(130).dash === '' && at(130).cap === 'square', at(130));
      const card = byText('Carte');
      expect('une forme au trait en tirets longs et à bouts ronds les garde', !!card && card.dash === 'lgDash' && card.cap === 'round', card);
      const themed = byText('Thème');
      expect('le tiret et le bout que le thème donne (lnRef) sont ceux de l\'objet qui n\'en dit rien', !!themed && themed.dash === 'sysDash' && themed.cap === 'round', themed);
      const kept = byText('Thème gardé');
      expect('« solid » dit par l\'objet l\'emporte sur le tiret du thème, mais le bout du thème reste', !!kept && kept.dash === '' && kept.cap === 'round', kept);
      const flat = byText('Thème plat');
      expect('« flat » dit par l\'objet l\'emporte sur le bout du thème, mais le tiret du thème reste', !!flat && flat.dash === 'sysDash' && flat.cap === '', flat);
      const rule = frames.find(f => f.shape === 'line' && near(f.y, 261.5, 2.5) && f.x < 100);
      expect('un rectangle mince sans fond devient un trait qui garde le tiret et le bout de son contour', !!rule && rule.dash === 'dash' && rule.cap === 'round', frames.filter(f => f.shape === 'line' && f.x < 100).map(f => [f.y, f.dash, f.cap]));
      const filled = frames.find(f => f.shape === 'line' && near(f.y, 301.5, 2.5) && f.x < 100);
      expect('un rectangle mince plein devient un trait de la couleur du fond : le contour n\'y est plus', !!filled && filled.dash === '' && filled.cap === '', filled);
      const unreadableFrame = byText('Illisible');
      expect('une liste illisible laisse le trait plein', !!unreadableFrame && unreadableFrame.dash === '' && unreadableFrame.cap === '', unreadableFrame);
      const decor = behind(frames).find(f => f.shape === 'rect');
      expect('le décor du masque garde le tiret et le bout de son trait', !!decor && decor.dash === 'dashDot' && decor.cap === 'square', decor);
      expect('le rapport ne dit que la liste illisible', sameReport(reportOf(r), { dashes: 1 }), r.report);
      return result(bad);
    });

  // Le trait composé (lot 3c) : double, fin puis épais, épais puis fin, triple. L'éditeur le dessine, le rapport n'en dit plus rien.
  const compound = (widthPt, cmpd, inner = '', cap = '', color = 'C00000') => `<a:ln w="${emu(widthPt)}"${cap ? ` cap="${cap}"` : ''} cmpd="${cmpd}">${solid(color)}${inner}</a:ln>`;
  add('pptx_import_compound_lines_are_kept_on_every_kind_of_line',
    'Les quatre traits composés de PowerPoint (`cmpd` : double, fin puis épais, épais puis fin, triple) sont repris sur un connecteur, une forme, un rectangle mince, le décor du masque et ce que le thème donne (`lnRef`), avec le tiret et le bout qui les accompagnent ; « sng » dit par l\'objet l\'emporte sur le trait composé du thème ; un nom inconnu donne le trait simple ; le rapport n\'en dit plus rien',
    async () => {
      const NAMES = ['dbl', 'thinThick', 'thickThin', 'tri'];
      const r = await run1({
        themeLines: { 2: { attrs: ' cmpd="thickThin"', inner: '' } },
        master: { shapes: sp({ id: 60, name: 'Bandeau', x: 0, y: 500, w: 960, h: 30, fill: solid('FFC000'), line: compound(4, 'tri') }) },
        slides: [{ shapes: NAMES.map((name, i) => cxn({ id: 10 + i, x: 40, y: 30 + 20 * i, w: 300, h: 0, line: compound(4, name) })).join('')
          + cxn({ id: 20, x: 400, y: 30, w: 300, h: 0, line: compound(4, 'sng') })
          + cxn({ id: 21, x: 400, y: 50, w: 300, h: 0, line: compound(4, 'dbl', '<a:prstDash val="dash"/>', 'rnd') })
          + cxn({ id: 22, x: 400, y: 70, w: 300, h: 0, line: compound(4, 'ABC') })
          + sp({ id: 36, name: 'Carte', x: 400, y: 160, w: 200, h: 100, fill: solid('DDEEFF'), line: compound(6, 'thinThick', '', '', '2F5597'), text: para(sm('Carte')) })
          + sp({ id: 37, name: 'Thème', x: 400, y: 280, w: 200, h: 60, fill: solid('DDEEFF'), style: themedLine(2), text: para(sm('Thème')) })
          + sp({ id: 38, name: 'Thème gardé', x: 400, y: 360, w: 200, h: 60, fill: solid('DDEEFF'), line: compound(4, 'sng', '', '', '2F5597'), style: themedLine(2), text: para(sm('Thème gardé')) })
          + sp({ id: 40, name: 'Règle', x: 40, y: 260, w: 300, h: 3, line: compound(3, 'dbl', '', '', '2F5597') })
          + sp({ id: 41, name: 'Règle pleine', x: 40, y: 300, w: 300, h: 3, fill: solid('70AD47'), line: compound(3, 'dbl') }) }],
      });
      const { bad, expect } = checker();
      const frames = slidesOf(r.html)[0].frames;
      const lineAt = y => frames.find(f => f.shape === 'line' && f.x < 100 && near(f.y, y, 0.6));
      const at = y => frames.find(f => f.shape === 'line' && f.x > 300 && near(f.y, y, 0.6));
      const byText = name => frames.find(f => new RegExp(name).test(f.text));
      expect('les quatre traits composés de PowerPoint sont repris, chacun sur son trait', NAMES.every((name, i) => { const f = lineAt(30 + 20 * i); return !!f && f.cmpd === name && f.dash === ''; }), NAMES.map((name, i) => [name, (lineAt(30 + 20 * i) || {}).cmpd]));
      expect('« sng » dit en toutes lettres est le trait simple', !!at(30) && at(30).cmpd === '', at(30));
      expect('un trait double en tirets et à bouts ronds garde les trois', !!at(50) && at(50).cmpd === 'dbl' && at(50).dash === 'dash' && at(50).cap === 'round', at(50));
      expect('un nom inconnu donne le trait simple, sans erreur', !!at(70) && at(70).cmpd === '', at(70));
      const card = byText('Carte');
      expect('une forme au trait « fin puis épais » le garde, avec sa couleur et son épaisseur', !!card && card.cmpd === 'thinThick' && card.line === '#2f5597' && near(card.lw, 6, 0.05), card);
      const themed = byText('Thème');
      expect('le trait composé que le thème donne (lnRef) est celui de l\'objet qui n\'en dit rien', !!themed && themed.cmpd === 'thickThin', themed);
      const kept = byText('Thème gardé');
      expect('« sng » dit par l\'objet l\'emporte sur le trait composé du thème', !!kept && kept.cmpd === '', kept);
      const rule = frames.find(f => f.shape === 'line' && near(f.y, 261.5, 2.5) && f.x < 100);
      expect('un rectangle mince sans fond devient un trait qui garde le trait composé de son contour', !!rule && rule.cmpd === 'dbl', frames.filter(f => f.shape === 'line' && f.x < 100).map(f => [f.y, f.cmpd]));
      const filled = frames.find(f => f.shape === 'line' && near(f.y, 301.5, 2.5) && f.x < 100);
      expect('un rectangle mince plein devient un trait de la couleur du fond : le contour n\'y est plus', !!filled && filled.cmpd === '', filled);
      const decor = behind(frames).find(f => f.shape === 'rect');
      expect('le décor du masque garde le trait composé de son contour', !!decor && decor.cmpd === 'tri', decor);
      expect('le rapport n\'en dit plus rien', r.report.length === 0, r.report);
      return result(bad);
    });

  add('pptx_export_then_import_keeps_the_compound_line',
    'Un fichier que l\'éditeur exporte (forme, connecteur, cadre pivoté) puis relit garde son trait composé, son tiret, sa couleur et son épaisseur ; un trait simple reste simple ; le rapport est vide',
    async () => {
      await ExportEngines.ensure('pptx');
      await ready();
      const look = { fill: '#ffeeaa', line: '#0000ff', lw: 6 };
      const html = FreeFrame.html(Object.assign({ x: 60, y: 60, w: 200, h: 100, shape: 'rect', cmpd: 'dbl' }, look), '<p>Un</p>')
        + FreeFrame.html(Object.assign({ x: 300, y: 60, w: 200, h: 100, shape: 'ellipse', cmpd: 'tri', dash: 'dash', rot: 20 }, look), '<p>Deux</p>')
        + FreeFrame.html({ x: 60, y: 260, w: 300, h: 0, shape: 'line', line: '#c00000', lw: 4, cmpd: 'thickThin', tail: 'triangle' }, '')
        + FreeFrame.html({ x: 400, y: 260, w: 200, h: 80, shape: 'line', flip: 'v', line: '#c00000', lw: 4, cmpd: 'thinThick' }, '')
        + FreeFrame.html(Object.assign({ x: 60, y: 400, w: 200, h: 80, shape: 'rect' }, look), '<p>Trois</p>');
      const blob = await PptxExport.fromHtml(html, { title: 'x' });
      const r = await PptxImport.fromBuffer(await blob.arrayBuffer());
      const { bad, expect } = checker();
      const frames = slidesOf(r.html)[0].frames;
      const byText = name => frames.find(f => new RegExp(name).test(f.text));
      const one = byText('Un');
      const two = byText('Deux');
      const three = byText('Trois');
      const arrow = frames.find(f => f.shape === 'line' && near(f.y, 260, 1));
      const flipped = frames.find(f => f.shape === 'line' && f.x > 300);
      expect('la forme garde son trait double, sa couleur et son épaisseur', !!one && one.cmpd === 'dbl' && one.line === '#0000ff' && near(one.lw, 6, 0.05), one);
      expect('l\'ellipse pivotée garde son trait triple en tirets', !!two && two.cmpd === 'tri' && two.dash === 'dash' && two.shape === 'ellipse' && near(two.rot, 20, 0.5), two);
      expect('la ligne fléchée garde son trait « épais puis fin » et sa pointe', !!arrow && arrow.cmpd === 'thickThin' && arrow.tail === 'triangle', arrow);
      expect('la ligne retournée garde son trait « fin puis épais »', !!flipped && flipped.cmpd === 'thinThick' && flipped.flip === 'v', flipped);
      expect('un trait simple reste simple', !!three && three.cmpd === '', three);
      expect('rien à dire dans le rapport', r.report.length === 0, r.report);
      return result(bad);
    });

  // Les pointes (lot 3d) : les cinq de PowerPoint, de toute largeur et de toute longueur. L'éditeur les dessine toutes, le rapport n'en dit plus rien.
  const END_TYPES = ['triangle', 'arrow', 'stealth', 'diamond', 'oval'];
  const END_SIZES = [['sm', 'sm'], ['med', 'med'], ['lg', 'lg'], ['sm', 'lg'], ['lg', 'sm']];
  const sized = size => (size === 'med' ? '' : size);
  add('pptx_import_arrowheads_are_kept_with_their_shape_and_size',
    'Les cinq pointes de PowerPoint (`headEnd` et `tailEnd` : triangle, flèche ouverte `arrow`, `stealth`, `diamond`, `oval`) et leurs tailles (`w` la largeur, `len` la longueur : sm, med, lg) sont reprises sur un connecteur, au début comme à la fin, ainsi que celles que le thème donne (`lnRef`) ; `none` ou aucune pointe est aucune pointe (sa taille est jetée), une pointe sans taille est de taille moyenne, la casse ne compte pas, un nom inconnu donne la pointe pleine ; ce que l\'objet dit l\'emporte sur le thème, bout par bout, avec ses propres tailles ; un rectangle n\'a pas de pointe (PowerPoint n\'en dessine qu\'au bout d\'un trait ouvert) ; le rapport n\'en dit plus rien',
    async () => {
      const heads = END_TYPES.map((type, i) => cxn({ id: 10 + i, x: 40, y: 30 + 20 * i, w: 300, h: 0,
        line: ln(2, solid('C00000'), `<a:headEnd type="${type}" w="${END_SIZES[i][0]}" len="${END_SIZES[i][1]}"/><a:tailEnd type="${type}" w="${END_SIZES[i][1]}" len="${END_SIZES[i][0]}"/>`) })).join('');
      const r = await run1({
        themeLines: { 2: { attrs: '', inner: '<a:headEnd type="oval" w="lg" len="lg"/><a:tailEnd type="diamond" w="sm" len="sm"/>' } },
        slides: [{ shapes: heads
          + cxn({ id: 20, x: 400, y: 30, w: 300, h: 0, line: ln(2, solid('C00000'), '<a:tailEnd type="none" w="lg" len="lg"/>') })
          + cxn({ id: 21, x: 400, y: 50, w: 300, h: 0, line: ln(2, solid('C00000'), '<a:tailEnd w="lg" len="lg"/>') })
          + cxn({ id: 22, x: 400, y: 70, w: 300, h: 0, line: ln(2, solid('C00000'), '<a:tailEnd type="oval"/>') })
          + cxn({ id: 23, x: 400, y: 90, w: 300, h: 0, line: ln(2, solid('C00000'), '<a:tailEnd type="OVAL" w="LG" len="Big"/>') })
          + cxn({ id: 24, x: 400, y: 110, w: 300, h: 0, line: ln(2, solid('C00000'), '<a:tailEnd type="chevron" w="sm" len="sm"/>') })
          + sp({ id: 25, name: 'Thème', x: 400, y: 130, w: 300, h: 0, prst: 'line', style: themedLine(2) })
          + sp({ id: 26, name: 'Thème repris', x: 400, y: 150, w: 300, h: 0, prst: 'line', line: ln(2, solid('C00000'), '<a:tailEnd type="stealth"/>'), style: themedLine(2) })
          + sp({ id: 27, name: 'Règle', x: 40, y: 260, w: 300, h: 3, line: ln(3, solid('2F5597'), '<a:tailEnd type="arrow" w="lg" len="med"/>') }) }],
      });
      const { bad, expect } = checker();
      const frames = slidesOf(r.html)[0].frames;
      const lineAt = y => frames.find(f => f.shape === 'line' && f.x < 100 && near(f.y, y, 0.6));
      const at = y => frames.find(f => f.shape === 'line' && f.x > 300 && near(f.y, y, 0.6));
      const both = END_TYPES.map((type, i) => [type, lineAt(30 + 20 * i)]);
      expect('les cinq pointes, de cinq tailles, au début comme à la fin (la largeur et la longueur sont celles de chaque bout)',
        both.every(([type, f], i) => !!f && f.head === type && f.tail === type && f.headW === sized(END_SIZES[i][0]) && f.headLen === sized(END_SIZES[i][1]) && f.tailW === sized(END_SIZES[i][1]) && f.tailLen === sized(END_SIZES[i][0])),
        both.map(([type, f]) => [type, f && [f.head, f.headW, f.headLen, f.tail, f.tailW, f.tailLen]]));
      expect('« none » n\'est aucune pointe, et sa taille est jetée', !!at(30) && at(30).tail === '' && at(30).tailW === '' && at(30).tailLen === '', at(30));
      expect('une taille sans type est une pointe qui n\'existe pas', !!at(50) && at(50).tail === '' && at(50).tailW === '' && at(50).tailLen === '', at(50));
      expect('une pointe sans taille est de taille moyenne', !!at(70) && at(70).tail === 'oval' && at(70).tailW === '' && at(70).tailLen === '', at(70));
      expect('la casse ne compte pas, une taille inconnue est la moyenne', !!at(90) && at(90).tail === 'oval' && at(90).tailW === 'lg' && at(90).tailLen === '', at(90));
      expect('un nom de pointe inconnu donne la pointe pleine, avec sa taille', !!at(110) && at(110).tail === 'triangle' && at(110).tailW === 'sm' && at(110).tailLen === 'sm', at(110));
      const themed = at(130);
      expect('les pointes que le thème donne (lnRef) sont celles de l\'objet qui n\'en dit rien : forme et taille de chaque bout', !!themed && themed.head === 'oval' && themed.headW === 'lg' && themed.headLen === 'lg' && themed.tail === 'diamond' && themed.tailW === 'sm' && themed.tailLen === 'sm', themed);
      const own = at(150);
      expect('la pointe que l\'objet dit l\'emporte sur celle du thème, avec ses propres tailles (celles du thème ne s\'y ajoutent pas) ; le bout qu\'il ne dit pas garde celle du thème', !!own && own.tail === 'stealth' && own.tailW === '' && own.tailLen === '' && own.head === 'oval' && own.headW === 'lg' && own.headLen === 'lg', own);
      const rule = frames.find(f => f.shape === 'line' && f.x < 100 && near(f.y, 261.5, 2.5));
      expect('un rectangle mince devenu trait n\'a pas de pointe : PowerPoint n\'en dessine pas sur une forme fermée', !!rule && rule.head === '' && rule.tail === '' && rule.tailW === '' && rule.tailLen === '', frames.filter(f => f.shape === 'line' && f.x < 100).map(f => [f.y, f.tail, f.tailW, f.tailLen]));
      expect('le rapport n\'en dit plus rien', r.report.length === 0, r.report);
      return result(bad);
    });

  add('pptx_export_then_import_keeps_the_arrowheads',
    'Un fichier que l\'éditeur exporte (lignes de toute pointe et de toute taille, au début et à la fin, retournées) puis relit garde chaque pointe, sa largeur et sa longueur ; une ligne à pointes pleines moyennes reste la même ; le rapport est vide',
    async () => {
      await ExportEngines.ensure('pptx');
      await ready();
      const lines = END_TYPES.map((type, i) => FreeFrame.html({ x: 60, y: 60 + 40 * i, w: 300, h: 0, shape: 'line', line: '#c00000', lw: 3, head: type, headW: sized(END_SIZES[i][0]), headLen: sized(END_SIZES[i][1]), tail: END_TYPES[(i + 1) % 5], tailW: sized(END_SIZES[i][1]), tailLen: sized(END_SIZES[i][0]) }, '')).join('');
      const html = lines
        + FreeFrame.html({ x: 400, y: 60, w: 200, h: 80, shape: 'line', flip: 'v', line: '#0000ff', lw: 4, tail: 'oval', tailW: 'lg', tailLen: 'lg' }, '')
        + FreeFrame.html({ x: 400, y: 200, w: 200, h: 0, shape: 'line', line: '#0000ff', lw: 4, head: 'triangle', tail: 'triangle' }, '');
      const blob = await PptxExport.fromHtml(html, { title: 'x' });
      const r = await PptxImport.fromBuffer(await blob.arrayBuffer());
      const { bad, expect } = checker();
      const frames = slidesOf(r.html)[0].frames;
      const lineAt = y => frames.find(f => f.shape === 'line' && f.x < 100 && near(f.y, y, 1));
      const got = END_TYPES.map((type, i) => lineAt(60 + 40 * i));
      expect('chaque ligne garde ses deux pointes, leur largeur et leur longueur',
        got.every((f, i) => !!f && f.head === END_TYPES[i] && f.headW === sized(END_SIZES[i][0]) && f.headLen === sized(END_SIZES[i][1]) && f.tail === END_TYPES[(i + 1) % 5] && f.tailW === sized(END_SIZES[i][1]) && f.tailLen === sized(END_SIZES[i][0])),
        got.map(f => f && [f.head, f.headW, f.headLen, f.tail, f.tailW, f.tailLen]));
      const turned = frames.find(f => f.shape === 'line' && f.x > 300 && f.h > 0);
      expect('la ligne retournée garde sa pointe ovale large et longue, et le sens', !!turned && turned.flip === 'v' && turned.tail === 'oval' && turned.tailW === 'lg' && turned.tailLen === 'lg' && turned.head === '', turned);
      const plain = frames.find(f => f.shape === 'line' && f.x > 300 && f.h === 0);
      expect('une ligne à deux pointes pleines moyennes reste la même', !!plain && plain.head === 'triangle' && plain.tail === 'triangle' && plain.headW === '' && plain.tailLen === '', plain);
      expect('rien à dire dans le rapport', r.report.length === 0, r.report);
      return result(bad);
    });

  add('pptx_export_then_import_keeps_the_dash_and_the_cap',
    'Un fichier que l\'éditeur exporte (forme, connecteur, cadre pivoté) puis relit garde son tiret, son bout, sa couleur et son épaisseur ; le rapport est vide',
    async () => {
      await ExportEngines.ensure('pptx');
      await ready();
      const look = { fill: '#ffeeaa', line: '#0000ff', lw: 4 };
      const html = FreeFrame.html(Object.assign({ x: 60, y: 60, w: 200, h: 100, shape: 'rect', dash: 'lgDashDot', cap: 'round' }, look), '<p>Un</p>')
        + FreeFrame.html(Object.assign({ x: 300, y: 60, w: 200, h: 100, shape: 'ellipse', dash: '5:2 1:2', cap: 'square', rot: 20 }, look), '<p>Deux</p>')
        + FreeFrame.html({ x: 60, y: 260, w: 300, h: 0, shape: 'line', line: '#c00000', lw: 3, dash: 'sysDot', cap: 'round', tail: 'triangle' }, '')
        + FreeFrame.html({ x: 400, y: 260, w: 200, h: 80, shape: 'line', flip: 'v', line: '#c00000', lw: 3, dash: 'dash' }, '')
        + FreeFrame.html(Object.assign({ x: 60, y: 400, w: 200, h: 80, shape: 'rect' }, look), '<p>Trois</p>');
      const blob = await PptxExport.fromHtml(html, { title: 'x' });
      const r = await PptxImport.fromBuffer(await blob.arrayBuffer());
      const { bad, expect } = checker();
      const frames = slidesOf(r.html)[0].frames;
      const byText = name => frames.find(f => new RegExp(name).test(f.text));
      const one = byText('Un');
      const two = byText('Deux');
      const three = byText('Trois');
      const dotted = frames.find(f => f.shape === 'line' && near(f.y, 260, 1));
      const dashed = frames.find(f => f.shape === 'line' && f.x > 300);
      expect('la forme garde son tiret, son bout, sa couleur et son épaisseur', !!one && one.dash === 'lgDashDot' && one.cap === 'round' && one.line === '#0000ff' && near(one.lw, 4, 0.05), one);
      expect('l\'ellipse pivotée garde sa liste de tirets et son bout carré', !!two && two.dash === '5:2 1:2' && two.cap === 'square' && two.shape === 'ellipse' && near(two.rot, 20, 0.5), two);
      expect('la ligne en points ronds fléchée garde ses points, son bout et sa pointe', !!dotted && dotted.dash === 'sysDot' && dotted.cap === 'round' && dotted.tail === 'triangle', dotted);
      expect('la ligne retournée en tirets les garde', !!dashed && dashed.dash === 'dash' && dashed.cap === '' && dashed.flip === 'v', dashed);
      expect('un trait plein reste plein', !!three && three.dash === '' && three.cap === '', three);
      expect('rien à dire dans le rapport', r.report.length === 0, r.report);
      return result(bad);
    });

  add('pptx_import_report_says_nothing_of_what_the_editor_does_itself_or_the_file_leaves_alone',
    'Aucune ligne pour ce que l\'éditeur fait lui-même (interligne, espaces et retraits, que « Paragraphe… » reprend, retraits de liste, six polices, puces rond, rond creux, carré, cases, 1. a. i., couleur et taille de puce du texte, soulignement simple, effets vides, trait plein, tirets, pointillés et bouts ronds ou carrés, pointes de toute forme et de toute taille, opacité à 100 %, image sur un rectangle, rognage rectangulaire, bulle à coins arrondis) ni pour une valeur laissée à celle d\'origine ; le thème seul n\'ouvre pas de fenêtre',
    async () => {
      const kept = [
        lossCase('interligne simple (100 %) et celui de l\'éditeur (121 %)', {}, lone(para(sm('Un'), '', '<a:lnSpc><a:spcPct val="100000"/></a:lnSpc>') + para(sm('Deux'), '', '<a:lnSpc><a:spcPct val="121000"/></a:lnSpc>'))),
        lossCase('espace avant le premier paragraphe et après le dernier : rien entre eux', {}, lone(para(sm('Un'), '', '<a:spcBef><a:spcPts val="1800"/></a:spcBef>') + para(sm('Deux'), '', '<a:spcAft><a:spcPts val="1800"/></a:spcAft>'))),
        lossCase('espaces nuls', {}, lone(para(sm('Un'), '', '<a:spcBef><a:spcPts val="0"/></a:spcBef><a:spcAft><a:spcPts val="0"/></a:spcAft>') + para(sm('Deux'), '', '<a:spcBef><a:spcPct val="0"/></a:spcBef>'))),
        lossCase('retrait d\'un point de liste', {}, lone(listed('<a:buChar char="•"/>'))),
        lossCase('retraits d\'un paragraphe hors liste : « Paragraphe… » les reprend', {}, lone(para(sm('Un'), 'marL="457200" indent="-228600"') + para(sm('Deux'), 'marL="342900"') + para(sm('Trois'), 'indent="228600"'))),
        lossCase('sens, colonnes et écriture ordinaires', {}, lone(para(sm('Texte'), 'rtl="0"'), { body: 'numCol="1" vert="horz"' })),
        lossCase('espacement nul, majuscules, souligné simple, barré, gras, italique, exposant', {}, lone(para(sm('Texte', 'spc="0" cap="all" u="sng" strike="sngStrike" b="1" i="1" baseline="30000"')))),
        lossCase('effets vides et contour sans fond', {}, lone(para(sm('Texte', '', '<a:ln w="12700"><a:noFill/></a:ln><a:effectLst/>')))),
        lossCase('les six polices de l\'éditeur et celle du thème', {}, lone(['Roboto', 'Arial', 'Times New Roman', 'Georgia', 'Courier New', 'Calibri'].map(face => para(sm(face, '', `<a:latin typeface="${face}"/>`))).join('') + para(sm('Thème', '', '<a:latin typeface="+mn-lt"/>')))),
        lossCase('les puces que l\'éditeur dessine, de la couleur et de la taille du texte', {}, lone(
          ['<a:buChar char="•"/>', '<a:buChar char="o"/>', '<a:buChar char="§"/>', '<a:buChar char="☐"/>', '<a:buChar char="☑"/>', '<a:buAutoNum type="arabicPeriod"/>', '<a:buAutoNum type="alphaLcPeriod"/>', '<a:buAutoNum type="romanLcPeriod"/>']
            .map(bullet => para(sm('Texte', '', solid('C00000')), 'marL="342900" indent="-342900"', `<a:buClr><a:srgbClr val="C00000"/></a:buClr><a:buSzPct val="100000"/>${bullet}`)).join('')
          + para(sm('Taille', '', solid('C00000')), 'marL="342900" indent="-342900"', '<a:buSzPts val="1400"/><a:buChar char="•"/>'))),
        lossCase('un paragraphe vide garde ses réglages sans les compter', {}, lone(para('', 'marL="457200" indent="-228600"', '<a:lnSpc><a:spcPct val="150000"/></a:lnSpc><a:spcBef><a:spcPts val="1800"/></a:spcBef>'))),
        lossCase('trait plein dit en toutes lettres, composé simple, bouts plats', {}, card({ line: '<a:ln w="38100" cap="flat" cmpd="sng"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill><a:prstDash val="solid"/></a:ln>' })),
        lossCase('tirets, pointillés, liste de tirets, bouts ronds et carrés : repris, rien à dire', {}, card({ line: dashed })
          + stroke({ id: 5, line: '<a:ln w="38100" cap="rnd"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill><a:prstDash val="sysDot"/></a:ln>' })
          + stroke({ id: 6, y: 300, line: '<a:ln w="38100" cap="sq"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></a:ln>' })
          + card({ id: 7, y: 320, line: ln(3, solid('FF0000'), '<a:custDash><a:ds d="500000" sp="200000"/><a:ds d="100000" sp="200000"/></a:custDash>') })),
        lossCase('pointes de toute forme et de toute taille : reprises, rien à dire', {}, stroke({ line: ln(2, solid('FF0000'), '<a:headEnd type="triangle" w="med" len="med"/><a:tailEnd type="triangle"/>') })
          + stroke({ id: 8, y: 340, line: ln(2, solid('FF0000'), '<a:headEnd type="oval" w="lg" len="sm"/><a:tailEnd type="stealth" w="sm" len="lg"/>') })
          + stroke({ id: 9, y: 360, line: ln(2, solid('FF0000'), '<a:headEnd type="diamond"/><a:tailEnd type="arrow" w="lg" len="lg"/>') })),
        lossCase('opacité de 100 % dite en toutes lettres', {}, card({ fill: translucent(100000), line: ln(3, translucent(100000)) })),
        lossCase('liste d\'effets vide de l\'objet : l\'ombre du thème ne s\'applique pas', {}, card({ style: themed(2), effects: '<a:effectLst/>' }), { options: { effects: THEME_EFFECTS } }),
        lossCase('bulle à coins arrondis, fond en image sur un rectangle, texte alternatif d\'une image', {}, card({ prst: 'wedgeRoundRectCallout' }) + card({ id: 5, fill: BLIP_FILL }) + photo({ descr: 'Un logo' })),
        lossCase('bulles ovale et rectangulaire, pentagone fléché, cœur réglé : repris tels quels (lot 4a), rien à dire', {}, card({ prst: 'wedgeEllipseCallout' }) + card({ id: 5, y: 220, prst: 'wedgeRectCallout' })
          + card({ id: 6, y: 380, prst: 'homePlate' }) + card({ id: 7, x: 400, geom: '<a:prstGeom prst="cube"><a:avLst><a:gd name="adj" fmla="val 40000"/></a:avLst></a:prstGeom>' })),
        lossCase('diapositive masquée, diapositive qui avance seule (avec ou sans effet) : reprises (lot 8a), rien à dire', {}, '', { slide: { show: false, transition: '<p:transition spd="med" advTm="3000"><p:fade/></p:transition>' } }),
        lossCase('passage seul sans effet', {}, '', { slide: { transition: '<p:transition advTm="2000"/>' } }),
        lossCase('image rognée en ellipse ou en forme libre, en niveaux de gris, recolorée, bordée, ombrée : tout est fait dans ses points (lot 5), rien à dire', {},
          photo({ geom: '<a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom>' }) + photo({ id: 5, geom: FREEFORM }) + photo({ id: 6, blip: '<a:grayscl/>' })
          + photo({ id: 7, blip: '<a:lum bright="40000" contrast="-20000"/>' }) + photo({ id: 8, blip: '<a:duotone><a:srgbClr val="000080"/><a:srgbClr val="FFFFFF"/></a:duotone>' })
          + photo({ id: 9, spPrInner: ln(3, solid('FF0000')) }) + photo({ id: 10, spPrInner: SHADOW })),
        lossCase('image sur un rectangle : transparence et luminosité nulle', {}, photo({ blip: '<a:alphaModFix amt="50000"/><a:lum/>' })),
        lossCase('tableau aux fonds unis', {}, table({ id: 6, x: 60, y: 60, cols: [150, 150], rows: [{ h: 40, cells: [{ text: 'A', fill: 'FFFF00' }, { text: 'B', vert: 'horz' }, ] }] })),
        lossCase('case vide à texte vertical', {}, table({ id: 6, x: 60, y: 60, cols: [150, 150], rows: [{ h: 40, cells: [{ vert: 'vert270' }, { text: 'B' }] }] })),
        lossCase('diapositive à fond uni qui avance au clic', {}, '', { slide: { bg: `<p:bg><p:bgPr>${solid('FFF2CC')}<a:effectLst/></p:bgPr></p:bg>`, transition: '<p:transition spd="med" advClick="1"><p:fade/></p:transition>' } }),
        lossCase('couleurs du thème seules : pas de fenêtre pour elles', {}, card({ fill: scheme('accent1') })),
      ];
      return runLosses(kept);
    });

  add('pptx_import_report_counts_each_loss_once_whatever_the_passes_over_the_text',
    'Une perte est comptée une seule fois : pas une fois par essai de réduction d\'un texte ou d\'un tableau, pas une fois par diapositive qui montre le décor (une fois pour le masque, une fois pour la mise en page), une police une fois pour tout le fichier (la casse ne change rien), jamais pour l\'espace réservé du masque',
    async () => {
      const { bad, expect } = checker();
      // Un texte trop haut pour sa boîte : l'éditeur l'essaie à plusieurs tailles avant de le garder réduit ; ses liens et sa tabulation sont comptés comme dans le fichier, une fois.
      const jump = n => run('Lien ' + n, 'sz="2000" spc="300"', '<a:hlinkClick r:id="rId8" action="ppaction://hlinksldjump"/>');
      const reduced = await run1({ slides: [{ rels: [{ id: 'rId8', type: 'slide', target: 'slide99.xml' }],
        shapes: textBox(40, 100, 300, 50, para(jump(1) + run(' et ', 'sz="2000"') + jump(2)) + para(run('Deuxième paragraphe\tavec tabulation', 'sz="2000"')), { id: 2 }) }] });
      expect('un texte réduit : une réduction, deux liens (la tabulation est reprise, l\'espacement des caractères est repris, il n\'est plus compté)', sameReport(reportOf(reduced), { shrunk: 1, slideLinks: 2 }), reduced.report);
      // Un tableau trop haut : même chose, l'espacement de ses caractères est repris sans rien compter.
      const long = attrs => ({ text: 'Un texte assez long pour que la case grandisse beaucoup', attrs });
      const squeezed = await run1({ slides: [{ shapes: table({ x: 60, y: 100, cols: [200, 200], rows: [{ h: 20, cells: [long('sz="2000" spc="300"'), long('sz="2000" spc="300"')] }] }) }] });
      expect('un tableau réduit : une réduction seule', sameReport(reportOf(squeezed), { shrunk: 1 }), squeezed.report);
      // Le décor du masque et de la mise en page, montré par trois diapositives : compté une fois chacun ; l'espace réservé du masque (un texte espacé) n'est jamais compté.
      const bar = (id, name, y, hex, extra) => sp(Object.assign({ id, name, x: 0, y, w: 960, h: 40, fill: solid(hex), line: unreadable }, extra));
      const own = textBox(100, 200, 300, 40, para(run('Propre', 'sz="2000"')), { id: 2 });
      const decor = await run1({
        master: { shapes: bar(20, 'Bandeau', 0, 'FFC000', { effects: SHADOW }) + sp({ id: 2, name: 'Titre', x: 50, y: 60, w: 860, h: 70, ph: '<p:ph type="title"/>', prst: '', text: para(run('Cliquez', 'sz="1400" spc="300"')) }) },
        layout: { shapes: bar(30, 'Bas', 500, '70AD47', {}) },
        slides: [{ shapes: own }, { shapes: own }, { shapes: own }],
      });
      expect('le décor sur trois diapositives : deux listes de tirets illisibles et une ombre, une fois ; le texte espacé de l\'espace réservé du masque, jamais', sameReport(reportOf(decor), { dashes: 2, shadows: 1 }), decor.report);
      // Une police est comptée une fois pour tout le fichier, quelle que soit la casse de son nom.
      const faces = await run1({ slides: [
        { shapes: lone(para(sm('Un', '', '<a:latin typeface="Comic Sans MS"/>') + sm(' deux', '', '<a:latin typeface="Verdana"/>'))) },
        { shapes: lone(para(sm('Trois', '', '<a:latin typeface="Comic Sans MS"/>'))) + card({ id: 5, text: para(sm('Quatre', '', '<a:latin typeface="comic sans ms"/>')) }) },
      ] });
      expect('quatre emplois de deux polices : deux polices', sameReport(reportOf(faces), { fonts: 2 }), faces.report);
      return result(bad);
    });

  add('pptx_import_keeps_the_name_of_marianne_and_the_free_fonts',
    'Marianne et les polices libres du catalogue (Open Sans, Lato...) gardent leur nom à l\'import (le PDF sait les écrire : fenêtre « Polices du document »), sans être comptées comme perdues, quelle que soit la casse du fichier ; une autre police (Comic Sans MS) est remplacée et comptée comme avant ; une police de la liste, de chasse fixe (Fira Code), garde aussi son nom',
    async () => {
      const { bad, expect } = checker();
      const face = (name, text) => para(sm(text, '', `<a:latin typeface="${name}"/>`));
      const r = await run1({ slides: [{ shapes: lone(face('Marianne', 'Texte Marianne') + face('open sans', 'Texte Open Sans') + face('Lato', 'Texte Lato') + face('Fira Code', 'Code') + face('Comic Sans MS', 'Texte Comic')) }] });
      const html = r.html;
      expect('Marianne garde son nom', /font-family: Marianne[^>]*>Texte Marianne/.test(html), html);
      expect('Open Sans garde son nom, écrit comme dans la liste (« open sans » du fichier devient « Open Sans »)', /font-family: Open Sans[^>]*>Texte Open Sans/.test(html), html);
      expect('Lato garde son nom', /font-family: Lato[^>]*>Texte Lato/.test(html), html);
      expect('Fira Code garde son nom (avant : Courier New)', /font-family: Fira Code[^>]*>Code/.test(html) && !/Courier New[^>]*>Code/.test(html), html);
      expect('Comic Sans MS est remplacée (aucune des polices de la liste) et comptée une fois', !/font-family: Comic Sans MS/.test(html) && reportOf(r).fonts === 1, r.report);
      const kept = await run1({ slides: [{ shapes: lone(face('Marianne', 'Un') + face('Open Sans', 'Deux') + face('Lato', 'Trois')) }] });
      expect('trois polices gardées : rien au rapport', sameReport(reportOf(kept), {}), kept.report);
      return result(bad);
    });

  add('pptx_import_report_every_kind_of_loss_at_once',
    'Un fichier qui demande de tout à la fois (une diapositive par cas) : chaque genre est compté exactement, le rapport suit l\'ordre de PptxImport.REPORT_KEYS, le thème est dit avec les autres lignes ; chaque genre du rapport a son cas ici',
    async () => {
      const { options, expect: want } = everyKindOfLoss();
      const r = await withFakeModule(() => run1(options));
      const { bad, expect } = checker();
      expect('chaque genre est compté exactement : la somme des cas', sameReport(reportOf(r), want), { got: reportOf(r), want });
      expect('le rapport suit l\'ordre de PptxImport.REPORT_KEYS', JSON.stringify(r.report.map(item => item.key)) === JSON.stringify(PptxImport.REPORT_KEYS.filter(key => want[key])), r.report.map(item => item.key));
      const older = ['animations', 'charts', 'diagrams', 'tables', 'shrunk', 'embedded', 'media', 'ink', 'equations', 'comments', 'images', 'shapes', 'connectors', 'gradients', 'transitions', 'slideLinks', 'masterObjects', 'slidesCut', 'unreadable'];
      const missing = PptxImport.REPORT_KEYS.filter(key => !older.includes(key) && !want[key]);
      expect('chaque genre du rapport a son cas : aucun n\'est sans essai', missing.length === 0, missing);
      return result(bad);
    });

  add('pptx_import_keeps_the_columns_of_a_text_box_and_the_gap_between_them',
    'Un texte sur trois colonnes espacées de 24 pt, un autre sur deux colonnes à l\'écart par défaut de PowerPoint (0), un troisième sur une seule colonne : le premier porte `cols` 3 et `colGap` 24, le deuxième `cols` 2 et `colGap` 0, le dernier aucune colonne ; la forme avec du texte garde aussi ses colonnes ; le rapport est vide',
    async () => {
      const r = await run1({
        slides: [{
          shapes: textBox(20, 20, 600, 200, para(sm('Trois')), { id: 2, body: 'numCol="3" spcCol="304800"' })
            + textBox(20, 240, 600, 100, para(sm('Deux')), { id: 3, body: 'numCol="2"' })
            + textBox(20, 360, 600, 100, para(sm('Une')), { id: 4, body: 'numCol="1" spcCol="304800"' })
            + sp({ id: 5, name: 'Forme', x: 650, y: 20, w: 200, h: 200, fill: solid('FFC000'), body: 'numCol="2" spcCol="152400"', text: para(sm('Forme')) }),
        }],
      });
      const { bad, expect } = checker();
      const frames = slidesOf(r.html)[0].frames;
      const named = word => frames.find(f => f.text.trim() === word);
      const look = word => { const f = named(word); return f && [f.cols, f.colGap]; };
      expect('trois colonnes, 24 pt entre elles', JSON.stringify(look('Trois')) === '[3,24]', look('Trois'));
      expect('deux colonnes, écart nul gardé', JSON.stringify(look('Deux')) === '[2,0]', look('Deux'));
      expect('une seule colonne : aucune', JSON.stringify(look('Une')) === '[0,0]', look('Une'));
      expect('la forme garde ses deux colonnes de 12 pt', JSON.stringify(look('Forme')) === '[2,12]', look('Forme'));
      expect('rien au rapport', r.report.length === 0, r.report);
      return result(bad);
    });

  add('pptx_import_keeps_the_text_turned_a_quarter_turn',
    'Un texte `vert` (tourné de 90°), un `vert270`, un `horz`, un `wordArtVert` (lettres empilées, non repris) : les deux premiers portent `vert` \'vert\' et \'vert270\', les deux autres aucune orientation ; le rapport ne compte que les lettres empilées',
    async () => {
      const r = await run1({
        slides: [{
          shapes: textBox(20, 20, 100, 300, para(sm('Bas')), { id: 2, body: 'vert="vert"' })
            + textBox(140, 20, 100, 300, para(sm('Haut')), { id: 3, body: 'vert="vert270"' })
            + textBox(260, 20, 100, 300, para(sm('Plat')), { id: 4, body: 'vert="horz"' })
            + textBox(380, 20, 100, 300, para(sm('Pile')), { id: 5, body: 'vert="wordArtVert"' })
            + sp({ id: 6, name: 'Forme', x: 500, y: 20, w: 100, h: 300, fill: solid('FFC000'), body: 'vert="vert270"', text: para(sm('Forme')) }),
        }],
      });
      const { bad, expect } = checker();
      const frames = slidesOf(r.html)[0].frames;
      const look = word => { const f = frames.find(x => x.text.trim() === word); return f ? f.vert : null; };
      expect('vert : tourné vers le bas', look('Bas') === 'vert', look('Bas'));
      expect('vert270 : tourné vers le haut', look('Haut') === 'vert270', look('Haut'));
      expect('horz : à plat', look('Plat') === '', look('Plat'));
      expect('lettres empilées : à plat', look('Pile') === '', look('Pile'));
      expect('la forme garde son texte tourné', look('Forme') === 'vert270', look('Forme'));
      expect('le rapport compte seulement les lettres empilées', JSON.stringify(reportOf(r)) === '{"vertical":1}', reportOf(r));
      return result(bad);
    });

  add('pptx_import_keeps_right_to_left_paragraphs_and_lists',
    'Un paragraphe `rtl="1" algn="r"`, un `rtl="1"` sans alignement (gauche), un retrait de 36 pt d\'un paragraphe de droite à gauche, une liste à puces de droite à gauche et un paragraphe ordinaire : les trois premiers portent `dir="rtl"` (et `data-dir`), l\'alignement est dit en toutes lettres (droite, gauche), le retrait est un remplissage à droite, la liste porte `dir="rtl"` et ses points aussi ; le paragraphe ordinaire n\'a rien ; le rapport est vide',
    async () => {
      const item = (text, inner) => para(run(text, 'sz="2000"'), 'marL="342900" indent="-342900" rtl="1" algn="r"', inner);
      const r = await run1({
        slides: [{
          shapes: textBox(20, 10, 900, 400,
            para(sm('Droite'), 'rtl="1" algn="r"') + para(sm('Gauche'), 'rtl="1"') + para(sm('Retrait'), 'rtl="1" algn="r" marL="457200"')
            + item('Puce', '<a:buChar char="•"/>') + para(sm('Ordinaire'))),
        }],
      });
      const { bad, expect } = checker();
      const frame = slidesOf(r.html)[0].frames[0];
      const el = word => Array.from(frame.el.querySelectorAll('p')).find(p => p.textContent.trim() === word);
      const rtl = word => { const p = el(word); return !!p && p.getAttribute('dir') === 'rtl' && p.getAttribute('data-dir') === 'rtl'; };
      expect('« Droite » : de droite à gauche, aligné à droite', rtl('Droite') && el('Droite').style.textAlign === 'right', el('Droite') && el('Droite').outerHTML);
      expect('« Gauche » : de droite à gauche, aligné à gauche en toutes lettres', rtl('Gauche') && el('Gauche').style.textAlign === 'left', el('Gauche') && el('Gauche').outerHTML);
      expect('« Retrait » : un remplissage à droite de 36 pt, aucun à gauche', rtl('Retrait') && el('Retrait').style.paddingRight === '36pt' && !el('Retrait').style.paddingLeft && el('Retrait').getAttribute('data-indent-left') === '36', el('Retrait') && el('Retrait').outerHTML);
      const list = frame.el.querySelector('ul');
      const li = list && list.querySelector('li');
      expect('la liste et son paragraphe vont de droite à gauche', !!list && list.getAttribute('dir') === 'rtl' && list.getAttribute('data-dir') === 'rtl' && rtl('Puce'), list && list.outerHTML);
      expect('le paragraphe ordinaire n\'a pas de sens', !!el('Ordinaire') && !el('Ordinaire').hasAttribute('dir'), el('Ordinaire') && el('Ordinaire').outerHTML);
      expect('rien au rapport', r.report.length === 0, r.report);
      return result(bad);
    });

  add('pptx_import_report_lines_are_written_in_both_languages_with_their_plural',
    'Chaque genre du rapport a sa ligne en français et en anglais, au singulier (1) et au pluriel (2), sans variable ni barre laissée dans le texte, sans parenthèses de pluriel, et la ligne anglaise n\'est pas le repli français',
    async () => {
      await ready();
      const { bad, expect } = checker();
      const was = I18n.getLang();
      const lines = {};
      try {
        for (const lang of ['fr', 'en']) {
          I18n.setLang(lang);
          lines[lang] = {};
          PptxImport.REPORT_KEYS.forEach((key) => {
            const id = 'pptx.import.report.' + key;
            const one = I18n.t(id, { n: 1, max: 500 });
            const two = I18n.t(id, { n: 2, max: 500 });
            lines[lang][key] = one;
            expect(lang + ' ' + key + ' : la clé existe', I18n.has(id), id);
            expect(lang + ' ' + key + ' : au singulier « ' + one + ' »', /^1 \S/.test(one) && !/[{}|]/.test(one), one);
            expect(lang + ' ' + key + ' : au pluriel « ' + two + ' »', /^2 \S/.test(two) && !/[{}|]/.test(two) && two !== one.replace(/^1/, '2'), two);
            expect(lang + ' ' + key + ' : pas de pluriel entre parenthèses', !/\(s\)|\(es\)/.test(one + two), one);
          });
        }
      } finally { I18n.setLang(was); }
      PptxImport.REPORT_KEYS.forEach((key) => {
        expect(key + ' : la ligne anglaise n\'est pas celle du français', lines.en[key] !== lines.fr[key], lines.en[key]);
      });
      return result(bad);
    });


  add('pptx_import_tabs_become_the_editors_tab_stops_with_the_files_tab_size',
    'Une tabulation d\'un fichier PowerPoint est le nœud-tabulation de l\'éditeur (plus quatre espaces) ; son cran est celui du fichier : `defTabSz` du paragraphe ou 1 pouce (72 pt) à défaut, ou le premier cran de `tabLst` quand les crans sont à gauche et régulièrement espacés ; un cran de 12,7 mm n\'est pas écrit ; seul un paragraphe qui a une tabulation porte le cran ; des crans irréguliers ou alignés sont comptés au rapport',
    async () => {
      const { bad, expect } = checker();
      const body = [
        para(sm('A\tB')),
        para(sm('C\tD'), 'defTabSz="400000"'),
        para(sm('E\tF'), '', '<a:tabLst><a:tab pos="1143000" algn="l"/><a:tab pos="2286000" algn="l"/></a:tabLst>'),
        para(sm('G\tH'), 'defTabSz="400000"', '<a:tabLst><a:tab pos="500000" algn="l"/><a:tab pos="1500000" algn="l"/></a:tabLst>'),
        para(sm('Sans tabulation'), 'defTabSz="400000"'),
        para(sm('I\tJ'), 'defTabSz="400000"'),
      ].join('');
      const r = await run1({ slides: [{ shapes: textBox(40, 100, 800, 400, body, { id: 2 }) }] });
      const doc = new DOMParser().parseFromString('<body>' + slidesOf(r.html)[0].frames[0].inner + '</body>', 'text/html').body;
      const at = word => Array.from(doc.querySelectorAll('p')).find(p => p.textContent.indexOf(word) >= 0);
      const size = word => { const p = at(word); return p ? p.getAttribute('data-tab-size') : 'absent'; };
      const pt = PageLayout.pageSizePtFor(r.page.orientation, r.page.format).width / emu(960);
      const near = (got, emu) => got !== null && got !== 'absent' && Math.abs(parseFloat(got) - emu * pt) < 0.3;
      expect('une tabulation = un nœud, pas d\'espaces', doc.querySelectorAll('span.pp-tab').length === 5 && !/A {2,}B/.test(at('A').textContent), doc.innerHTML);
      expect('à défaut : 1 pouce (914400 EMU) à l\'échelle de la page', near(size('A'), 914400), size('A'));
      expect('`defTabSz` de 400000 EMU : environ 31,5 pt', near(size('C'), 400000), size('C'));
      expect('les crans à gauche, réguliers (1143000, 2286000) : le premier', near(size('E'), 1143000), size('E'));
      expect('des crans irréguliers : le `defTabSz` du paragraphe', near(size('G'), 400000), size('G'));
      expect('un paragraphe sans tabulation ne porte pas de cran', size('Sans') === null, size('Sans'));
      expect('seuls les crans irréguliers sont comptés (une fois)', sameReport(reportOf(r), { tabs: 1 }), r.report);
      return result(bad);
    });

  add('pptx_import_underline_report_line_names_only_what_is_drawn_otherwise',
    'La ligne « soulignement » du compte rendu ne parle que de ce qui est dessiné autrement (épais, tirets longs ou mêlés, double ondulé, mots seuls) et ne dit plus « remplacé par un trait simple » ni ne cite le double, l\'ondulé et le pointillé, que l\'éditeur reprend à l\'identique',
    async () => {
      await ready();
      const { bad, expect } = checker();
      const was = I18n.getLang();
      const lines = {};
      try {
        for (const lang of ['fr', 'en']) { I18n.setLang(lang); lines[lang] = I18n.t('pptx.import.report.underlines', { n: 2 }); }
      } finally { I18n.setLang(was); }
      expect('français : épais, tirets longs ou mêlés, double ondulé, mots seuls', /épais/.test(lines.fr) && /tirets longs ou mêlés/.test(lines.fr) && /double ondulé/.test(lines.fr) && /mots seuls/.test(lines.fr), lines.fr);
      expect('français : ni « trait simple », ni pointillé', !/trait simple|pointillé/.test(lines.fr), lines.fr);
      expect('anglais : heavy, long or mixed dashed, double wavy, words-only', /heavy/.test(lines.en) && /mixed dashed/.test(lines.en) && /double wavy/.test(lines.en) && /words-only/.test(lines.en), lines.en);
      expect('anglais : ni « single », ni dotted', !/single|dotted/.test(lines.en), lines.en);
      return result(bad);
    });

  // --- L'aller-retour et l'éditeur --------------------------------------------------------------------------------------------------------------------------------------------------------------
  // Une présentation de l'éditeur (le HTML qu'il écrit : repères de diapositive, cadres, formes, traits, tableau) exportée en PowerPoint (js/pptx-export.js) puis importée : les deux moteurs s'accordent.
  const BR = '<div class="page-break-marker"></div>';
  add('pptx_import_round_trip_with_the_editor_s_own_powerpoint_export',
    'Une présentation écrite par l\'export PowerPoint de l\'éditeur puis importée redonne les mêmes cadres (place au point près, taille, forme, fond, trait, rotation, retournement, pointes), le même texte et ses marques, le même fond, les mêmes notes, la même transition (durée comprise)',
    async () => {
      await ExportEngines.ensure('pptx', 'pptxImport');
      const slideA = SlideProps.html({ bg: '#fff7e6', notes: 'Première ligne\nDeuxième avec une apostrophe \' et un & et un <', transition: 'push', from: 'l', dur: 900 })
        + FreeFrame.html({ x: 60, y: 60, w: 400, h: 80 }, '<p><span style="font-size: 24pt"><strong>Titre en gras</strong></span></p>')
        + FreeFrame.html({ x: 60, y: 180, w: 260, h: 120, shape: 'rect', fill: '#d9e2f3', line: '#2f5597', lw: 1.5 }, '<p style="text-align: center">Rectangle</p>')
        + FreeFrame.html({ x: 380, y: 180, w: 220, h: 120, shape: 'ellipse', fill: '#fde68a', line: '#b45309', lw: 2, rot: 30 }, '<p>Ellipse à 30°</p>')
        + FreeFrame.html({ x: 60, y: 360, w: 300, h: 0, shape: 'line', line: '#2f5597', lw: 3, head: 'triangle', tail: 'triangle' }, '')
        + FreeFrame.html({ x: 420, y: 340, w: 200, h: 80, shape: 'line', line: '#c00000', lw: 2, flip: 'v', tail: 'triangle' }, '')
        + FreeFrame.html({ x: 700, y: 340, w: 180, h: 100, shape: 'rect', fill: '#be185d' }, '<p></p>')
        + '<p></p>' + BR;
      const slideB = FreeFrame.html({ x: 60, y: 60, w: 500, h: 60 }, '<p><span style="font-size: 20pt">Un </span><span style="font-size: 20pt; background-color: #fef08a">surligné</span><span style="font-size: 20pt"> et </span><a href="https://example.org/a"><span style="font-size: 20pt">un lien</span></a></p>')
        + '<table><tbody><tr><th colspan="2"><p>Entête</p></th></tr><tr><td><p>A</p></td><td><p>B</p></td></tr></tbody></table><p></p>';
      const html = slideA + slideB;
      await PageLayout.setMarginsMm(SlidesEntry.pageFor('presentation', null));
      const blob = await PptxExport.fromHtml(html, { marginsPt: PageLayout.getMarginsPt(), title: 'Essai' });
      const imported = await PptxImport.fromBuffer(await blob.arrayBuffer());
      const { bad, expect } = checker();
      expect('deux diapositives, la même page (16:9)', imported.slideCount === 2 && imported.page.format === PageLayout.SLIDE_FORMAT && imported.page.orientation === 'landscape', { slides: imported.slideCount, page: imported.page });
      const [a, b] = slidesOf(imported.html);
      expect('le fond, les notes (apostrophe, & et < compris) et la transition (poussé depuis la gauche, 900 ms) sont ceux de l\'éditeur',
        a.props && a.props.bg === '#fff7e6' && a.props.notes === 'Première ligne\nDeuxième avec une apostrophe \' et un & et un <' && a.props.transition === 'push' && a.props.from === 'l' && a.props.dur === 900, a.props);
      const want = [
        { shape: '', x: 60, y: 60, w: 400, h: 80 },
        { shape: 'rect', x: 60, y: 180, w: 260, h: 120, fill: '#d9e2f3', line: '#2f5597', lw: 1.5 },
        { shape: 'ellipse', x: 380, y: 180, w: 220, h: 120, fill: '#fde68a', line: '#b45309', lw: 2, rot: 30 },
        { shape: 'line', x: 60, y: 360, w: 300, h: 0, line: '#2f5597', lw: 3, head: 'triangle', tail: 'triangle' },
        { shape: 'line', x: 420, y: 340, w: 200, h: 80, line: '#c00000', lw: 2, flip: 'v', tail: 'triangle' },
        { shape: 'rect', x: 700, y: 340, w: 180, h: 100, fill: '#be185d' },
      ];
      expect('six cadres sur la diapositive 1', a.frames.length === want.length, a.frames.length);
      want.forEach((w, i) => {
        const got = a.frames[i];
        if (!got) return;
        const wrong = ['x', 'y', 'w', 'h'].filter(k => !near(got[k], w[k], 0.6)).concat(['shape', 'fill', 'line', 'flip', 'head', 'tail'].filter(k => (w[k] || '') !== got[k])).concat(w.lw !== undefined && !near(got.lw, w.lw, 0.05) ? ['lw'] : []).concat(w.rot !== undefined && !near(got.rot, w.rot, 0.05) ? ['rot'] : []);
        expect('le cadre ' + (i + 1) + ' (' + (w.shape || 'texte') + ') revient tel quel', wrong.length === 0, { wrong, got: { shape: got.shape, x: got.x, y: got.y, w: got.w, h: got.h, fill: got.fill, line: got.line, lw: got.lw, rot: got.rot, flip: got.flip, head: got.head, tail: got.tail } });
      });
      expect('le titre garde son gras et sa taille (24 pt)', !!a.frames[0] && /<strong>/.test(a.frames[0].inner) && /font-size: 24pt/.test(a.frames[0].inner) && /Titre en gras/.test(a.frames[0].text), a.frames[0] && a.frames[0].inner);
      expect('les textes de la forme et de l\'ellipse sont gardés, celui du rectangle centré', /Rectangle/.test(a.frames[1].text) && /text-align: center/.test(a.frames[1].inner) && /Ellipse à 30°/.test(a.frames[2].text), [a.frames[1].inner, a.frames[2].text]);
      expect('le texte de la diapositive 2 garde son surlignage et son lien', !!b.frames[0] && /background-color: #fef08a">\s*surligné/.test(b.frames[0].inner) && /<a href="https:\/\/example\.org\/a">/.test(b.frames[0].inner), b.frames[0] && b.frames[0].inner);
      const cells = b.tables[0] ? Array.from(b.tables[0].querySelectorAll('th, td')).map(c => c.textContent.trim() + (c.colSpan > 1 ? '*' + c.colSpan : '')).join('|') : null;
      expect('le tableau de la diapositive 2 revient avec sa case d\'entête sur deux colonnes', cells === 'Entête*2|A|B', cells);
      expect('rien d\'autre à dire que ce que l\'export ne sait pas écrire : rien', imported.report.length === 0, imported.report);
      return result(bad);
    });

  add('pptx_import_result_loads_in_the_editor_on_the_slide_page_without_overflow',
    'Le texte importé s\'ouvre dans l\'éditeur sur la page du fichier : une diapositive par page, chaque cadre à sa place, aucun cadre qui sorte de sa page (hors un décor rogné), et rien ne se perd au chargement',
    async (h) => {
      const r = await run1({
        master: { shapes: sp({ id: 20, name: 'Bandeau', x: 0, y: 0, w: 960, h: 40, fill: scheme('accent1') }) },
        slides: [
          { shapes: textBox(40, 60, 880, 60, para(run('Titre', 'sz="3200"'))) + sp({ id: 3, name: 'Carte', x: 40, y: 140, w: 400, h: 200, fill: solid('E7E6E6'), line: ln(2, solid('444444')), text: para(run('Carte', 'sz="2000"')) }) + cxn({ id: 4, x: 500, y: 150, w: 300, h: 150, line: ln(3, solid('C00000'), '<a:tailEnd type="triangle"/>') }) },
          { shapes: textBox(40, 60, 880, 60, para(run('Deux', 'sz="3200"'))) + textBox(40, 150, 600, 300, para(run('Un texte plus long, ', 'sz="2000"') + run('sur plusieurs lignes quand la zone est pleine, vraiment long long long long long.', 'sz="2000"')) + para(run('Deuxième paragraphe', 'sz="2000"'))) },
          { shapes: sp({ id: 3, name: 'Rotation', x: 300, y: 150, w: 360, h: 200, prst: 'ellipse', fill: solid('FFC000'), xf: 'rot="1200000"', text: para(run('Tournée', 'sz="2400"')) }) },
        ],
      });
      const { bad, expect } = checker();
      const html = await inEditor(h, r);
      const s = sheet();
      const frames = Array.from(document.querySelectorAll('.tiptap .pp-free-frame'));
      const declared = slidesOf(r.html).reduce((n, slide) => n + slide.frames.length, 0);
      expect('l\'éditeur garde les neuf cadres du fichier (4 + 3 + 2, le bandeau du masque compris sur chaque diapositive)', frames.length === declared && declared === 9, { frames: frames.length, declared });
      expect('trois diapositives : deux sauts de page dans le texte', document.querySelectorAll('.tiptap .page-break-marker').length === 2, document.querySelectorAll('.tiptap .page-break-marker').length);
      const out = frames.filter(el => !el.classList.contains('pp-free-frame-behind') && FreeFrame.overflowsPage(el));
      expect('aucun cadre n\'est signalé comme sortant de sa diapositive (le point rouge de la bande ne s\'allume pas)', out.length === 0, out.map(el => FreeFrame.measuresOf(el)));
      const boxTop = el => (el.querySelector('.pp-free-frame-box').getBoundingClientRect().top - s.rect.top) / s.zoom * 0.75;
      const title = frames[1];
      expect('le titre de la diapositive 1 (après le bandeau du masque) est à 60 pt du haut de la page (+ 1,77 pour la ligne de base de PowerPoint), le bandeau à 0', !!title && near(boxTop(title), 61.8, 1) && near(boxTop(frames[0]), 0, 1.5), title && [boxTop(frames[0]), boxTop(title)]);
      const pageSize = PageLayout.getPageSizePt();
      expect('la page de l\'éditeur est celle du fichier : 960 x 540 pt', near(pageSize.width, 960.09, 0.2) && near(pageSize.height, 540, 0.2), pageSize);
      expect('l\'HTML relu après chargement garde les attributs des cadres (x, y, largeur, hauteur)', /data-ff-x="40"/.test(html) && /data-ff-w="880"/.test(html), html.slice(0, 200));
      return result(bad);
    });


  // --- Le détail du compte rendu (11/11, « quand on a le feedback d'un import, un moyen d'itérer pour améliorer la prise en charge ») -----------------------------------------------------------------------------
  // Chaque ligne du rapport (`{ key, n }`, inchangée) porte en plus OÙ (`places` : les diapositives avec leur compte, puis les masques et mises en page), QUOI (`objects` : les noms des objets de PowerPoint) et ce que l'import
  // nomme (`labels` : polices, formats d'image, effets d'animation, formes...), bornés ; `stats` (hors du JSON du résultat) dit le fichier et le décor de chaque masque. js/import-report.js met le tout en lignes de texte.
  const detailOf = (r, key) => r.report.find(item => item.key === key) || {};
  const countsBy = list => Object.fromEntries((list || []).map(entry => [entry.name, entry.n]));
  const inLang = async (lang, fn) => { const before = I18n.getLang(); I18n.setLang(lang); try { return await fn(); } finally { I18n.setLang(before); } };
  const gradientBox = (id, name, y) => sp({ id, name, x: 60, y, w: 200, h: 40, fill: GRADIENT, text: para(sm('x')) });

  add('pptx_import_report_detail_says_which_slides_and_which_objects_and_the_counts_do_not_move',
    'Chaque ligne du compte rendu dit OÙ (les diapositives, avec leur compte : 1, 3 (×2), 4) et QUOI (le nom de chaque objet de PowerPoint, le plus fréquent d\'abord) ; la somme des diapositives redonne le compte ; rien n\'est dit pour une diapositive sans perte ; les comptes de toujours ne bougent pas',
    async () => {
      await ready();
      const { bad, expect } = checker();
      const r = await run1({ slides: [
        { shapes: gradientBox(2, 'Bandeau du titre', 40) },
        { shapes: textBox(60, 40, 400, 40, para(sm('Rien à dire')), { id: 2 }) },
        { shapes: gradientBox(2, 'Bandeau du titre', 40) + gradientBox(3, 'Pied de page', 400) },
        { shapes: gradientBox(2, 'Fond de la carte', 40) },
      ] });
      const item = detailOf(r, 'gradients');
      expect('le compte de toujours : 4 dégradés, et la ligne garde sa forme { key, n }', reportOf(r).gradients === 4 && item.key === 'gradients' && item.n === 4, r.report);
      expect('OÙ : la diapositive 1 (1), la 3 (2), la 4 (1) ; la 2, sans perte, n\'y est pas', JSON.stringify(item.places) === JSON.stringify([{ slide: 1, n: 1 }, { slide: 3, n: 2 }, { slide: 4, n: 1 }]), item.places);
      const named = countsBy(item.objects);
      expect('QUOI : « Bandeau du titre » deux fois, « Pied de page » et « Fond de la carte » une fois, le plus fréquent d\'abord', named['Bandeau du titre'] === 2 && named['Pied de page'] === 1 && named['Fond de la carte'] === 1 && item.objects.length === 3 && item.objects[0].name === 'Bandeau du titre', item.objects);
      expect('rien d\'autre n\'est détaillé : pas de texte réduit ni de nom en trop', !item.moreObjects && !item.labels, item);
      expect('chaque ligne qui dit OÙ a des diapositives dont la somme est son compte', r.report.every(line => !line.places || line.places.reduce((sum, place) => sum + place.n, 0) === line.n), r.report);
      const lines = ImportReport.detailLines(item);
      expect('en français : « Diapositives : 1, 3 (×2), 4 » puis « Objets : Bandeau du titre ×2; Pied de page; Fond de la carte »', lines.length === 2 && lines[0] === 'Diapositives : 1, 3 (×2), 4' && lines[1] === 'Objets : Bandeau du titre ×2; Pied de page; Fond de la carte', lines);
      const english = await inLang('en', () => ImportReport.detailLines(item));
      expect('en anglais, les mêmes lignes', english.length === 2 && english[0] === 'Slides: 1, 3 (×2), 4' && english[1] === 'Objects: Bandeau du titre ×2; Pied de page; Fond de la carte', english);
      const enOne = await inLang('en', () => ImportReport.detailLines({ key: 'x', n: 1, places: [{ slide: 7, n: 1 }], objects: [{ name: 'Seul', n: 1 }] }));
      expect('une seule diapositive et un seul objet : « Slide: 7 », « Object: Seul » (le singulier)', enOne[0] === 'Slide: 7' && enOne[1] === 'Object: Seul', enOne);
      return result(bad);
    });

  add('pptx_import_report_detail_names_what_the_import_did_not_take_fonts_image_formats_animations_shapes_and_shrunk_texts',
    'Le détail NOMME ce qui n\'est pas repris sans changer le compte : la police absente de l\'éditeur, le format d\'image illisible, l\'effet d\'animation (emphase 6, par mot ou par lettre, deuxième animation), la forme libre, la transition, le texte réduit (à 5 % près)',
    async () => {
      await ready();
      const { bad, expect } = checker();
      const effect = (spid, { preset = 10, cls = 'entr', node = 'clickEffect', tx = '' } = {}) => `<p:par><p:cTn id="9" presetID="${preset}" presetClass="${cls}" fill="hold" nodeType="${node}"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>`
        + `<p:set><p:cBhvr><p:cTn id="10" dur="1" fill="hold"/><p:tgtEl><p:spTgt spid="${spid}">${tx}</p:spTgt></p:tgtEl></p:cBhvr></p:set>`
        + `<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="11" dur="500"/><p:tgtEl><p:spTgt spid="${spid}">${tx}</p:spTgt></p:tgtEl></p:cBhvr></p:animEffect></p:childTnLst></p:cTn></p:par>`;
      const timing = effects => `<p:timing><p:tnLst><p:par><p:cTn id="1" nodeType="tmRoot"><p:childTnLst><p:seq><p:cTn id="2" nodeType="mainSeq"><p:childTnLst>${effects}</p:childTnLst></p:cTn></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>`;
      const box = (id, name, row) => sp({ id, name, x: 40 + (id % 4) * 200, y: 60 + row * 90, w: 160, h: 60, text: para(run(name, 'sz="1400"')) });
      const two = para(run('Premier paragraphe', 'sz="2000"')) + para(run('Deuxième paragraphe', 'sz="2000"'), '', lnPct(121.16));
      const r = await run1({
        media: { 'p.png': TWO_TONE(), 'schema.emf': btoa('EMF') },
        slides: [
          { shapes: lone(para(sm('Texte', '', '<a:latin typeface="Comic Sans MS"/>')), { name: 'Titre en Comic Sans' }), transition: '<p:transition><p:checker dir="horz"/></p:transition>' },
          {
            rels: [IMAGE_REL('rId2', 'p.png'), IMAGE_REL('rId3', 'schema.emf')],
            shapes: textBox(40, 40, 300, 40, para(sm('Autre', '', '<a:latin typeface="Comic Sans MS"/>')), { id: 2, name: 'Deuxième en Comic Sans' }) + textBox(40, 100, 300, 40, para(sm('Futura', '', '<a:latin typeface="Futura"/>')), { id: 3, name: 'Texte en Futura' })
              + photo({ id: 6, name: 'Schéma de la page', rid: 'rId3' }) + sp({ id: 7, name: 'Étoile libre', x: 400, y: 300, w: 80, h: 60, prst: '', fill: solid('FFC000'), text: para(sm('x')), geom: DETAILED_SKETCH })
              + textBox(40, 400, 400, 52, two, { id: 8, name: 'Texte trop long' }),
          },
          { shapes: box(2, 'A', 0) + box(3, 'B', 1) + box(4, 'C', 2), timing: timing(effect(2, { preset: 6, cls: 'emph' }) + effect(3, { tx: '<p:txEl><p:charRg st="0" end="0"/></p:txEl>' }) + effect(4) + effect(4, { preset: 22 })) },
        ],
      });
      const fonts = detailOf(r, 'fonts');
      expect('polices : une police est comptée une fois pour tout le fichier - « Comic Sans MS » à la première fois (diapositive 1, pas à la seconde), « Futura » (diapositive 2) ; le compte est celui d\'avant',
        reportOf(r).fonts === 2 && fonts.n === 2 && countsBy(fonts.labels)['Comic Sans MS'] === 1 && countsBy(fonts.labels).Futura === 1 && fonts.labels.find(label => label.name === 'Comic Sans MS').text === 'Titre en Comic Sans (diapositive 1)' && fonts.labels.find(label => label.name === 'Futura').text === 'Texte en Futura (diapositive 2)' && JSON.stringify(fonts.places) === JSON.stringify([{ slide: 1, n: 1 }, { slide: 2, n: 1 }]) && countsBy(fonts.objects)['Titre en Comic Sans'] === 1 && countsBy(fonts.objects)['Texte en Futura'] === 1, fonts);
      const images = detailOf(r, 'images');
      expect('image illisible : le nom du fichier et le motif, sur la diapositive 2, avec le nom de l\'objet', images.n === 1 && /schema\.emf/.test((images.labels[0] || {}).name || '') && JSON.stringify(images.places) === JSON.stringify([{ slide: 2, n: 1 }]) && countsBy(images.objects)['Schéma de la page'] === 1, images);
      const shapes = detailOf(r, 'shapes');
      expect('forme libre : nommée « forme libre », avec le nom de l\'objet', shapes.n === 1 && countsBy(shapes.labels)['forme libre'] === 1 && countsBy(shapes.objects)['Étoile libre'] === 1, shapes);
      const transitions = detailOf(r, 'transitions');
      expect('transition : l\'effet de PowerPoint est nommé, sur la diapositive 1', transitions.n === 1 && countsBy(transitions.labels).checker === 1 && JSON.stringify(transitions.places) === JSON.stringify([{ slide: 1, n: 1 }]), transitions);
      const shrunk = detailOf(r, 'shrunk');
      const pct = shrunk.labels && shrunk.labels.length === 1 ? Number(/(\d+) %/.exec(shrunk.labels[0].text || '')[1]) : -1;
      expect('texte réduit : l\'objet et sa diapositive (« Texte trop long (diapositive 2) ») portent « réduit à NN % », NN sous 100, sur la diapositive 2', shrunk.n === 1 && pct >= 60 && pct < 100 && shrunk.labels[0].name === 'Texte trop long (diapositive 2)' && JSON.stringify(shrunk.places) === JSON.stringify([{ slide: 2, n: 1 }]) && countsBy(shrunk.objects)['Texte trop long'] === 1, shrunk);
      expect('et se lit « Texte trop long (diapositive 2) : réduit à NN % » dans le détail', ImportReport.detailLines(shrunk).includes('Texte trop long (diapositive 2) : réduit à ' + pct + ' %'), ImportReport.detailLines(shrunk));
      const animations = detailOf(r, 'animations');
      const kind = name => I18n.t('importReport.animKind.' + name);
      const named = countsBy(animations.labels);
      expect('animations : « emphase 6 (A) », « entrée 10, par mot ou par lettre (B) », « entrée 22, deuxième animation du même objet (C) » - le nom de l\'objet visé y est - 3 non reprises, sur la diapositive 3',
        reportOf(r).animations === 3 && animations.n === 3 && named[kind('emph') + ' 6 (A)'] === 1 && named[kind('entr') + ' 10, ' + I18n.t('importReport.animWhy.letters') + ' (B)'] === 1 && named[kind('entr') + ' 22, ' + I18n.t('importReport.animWhy.second') + ' (C)'] === 1 && JSON.stringify(animations.places) === JSON.stringify([{ slide: 3, n: 3 }]), animations);
      const lines = ImportReport.detailLines(fonts);
      expect('chaque police dit son objet et sa diapositive, une par ligne : « Comic Sans MS : Titre en Comic Sans (diapositive 1) »', lines.includes('Comic Sans MS : Titre en Comic Sans (diapositive 1)') && lines.includes('Futura : Texte en Futura (diapositive 2)'), lines);
      return result(bad);
    });

  add('pptx_import_report_detail_of_the_master_and_layout_decor_names_the_holder_counts_it_once_and_says_what_was_skipped',
    'Le décor d\'un masque ou d\'une mise en page est détaillé par porteur : « Masque « Essai » » ou « Mise en page « Titre et contenu » », compté une seule fois quelle que soit le nombre de diapositives qui le montrent ; un décor de plus de 150 objets est SAUTÉ et la ligne dit ce qu\'il contient (formes, images, plus gros groupe) et combien de diapositives le montraient',
    async () => {
      await ready();
      const { bad, expect } = checker();
      const slides = [{ shapes: textBox(100, 200, 300, 40, para(run('Un', 'sz="2000"')), { id: 2 }) }, { shapes: textBox(100, 200, 300, 40, para(run('Deux', 'sz="2000"')), { id: 2 }) }, { shapes: textBox(100, 200, 300, 40, para(run('Trois', 'sz="2000"')), { id: 2 }) }];
      const crowd = Array.from({ length: 151 }, (_, i) => sp({ id: 100 + i, name: 'Décor ' + i, x: 5 * (i % 150), y: 5, w: 30, h: 30, fill: solid('FFC000') })).join('');
      const skippedMaster = await run1({ master: { shapes: crowd }, slides });
      const lineOf = detailOf(skippedMaster, 'masterObjects');
      expect('un masque de 151 objets : compté une fois (151), au nom du masque', lineOf.n === 151 && JSON.stringify(lineOf.places) === JSON.stringify([{ holder: 'Masque « Essai »', n: 151 }]), lineOf);
      const holder = skippedMaster.stats.holders[0];
      expect('le décor est dit : 151 formes, sauté, montré par les 3 diapositives', skippedMaster.stats.holders.length === 1 && holder.label === 'Masque « Essai »' && holder.layout === false && holder.objects === 151 && holder.kinds.shape === 151 && holder.skipped === true && holder.uses === 3, skippedMaster.stats.holders);
      expect('la ligne nomme le masque avec son contenu : « Masque « Essai » : 151 formes ; montré par 3 diapositives »', ImportReport.detailLines(lineOf).includes('Masque « Essai » : 151 formes ; montré par 3 diapositives'), ImportReport.detailLines(lineOf));
      const skippedLayout = await run1({ layout: { name: 'Titre et contenu', shapes: crowd }, slides });
      expect('une mise en page de 151 objets : « Mise en page « Titre et contenu » », et elle seule', skippedLayout.stats.holders.length === 1 && skippedLayout.stats.holders[0].label === 'Mise en page « Titre et contenu »' && skippedLayout.stats.holders[0].layout === true && skippedLayout.stats.holders[0].skipped === true && detailOf(skippedLayout, 'masterObjects').places[0].holder === 'Mise en page « Titre et contenu »', { stats: skippedLayout.stats.holders, report: skippedLayout.report });
      const english = await inLang('en', async () => ImportReport.detailLines(detailOf(await run1({ layout: { name: 'Titre et contenu', shapes: crowd }, slides }), 'masterObjects')));
      expect('en anglais : « Layout “Titre et contenu” » et « shown by 3 slides »', english.some(line => /Layout “Titre et contenu”.*151 shapes.*shown by 3 slides/.test(line)), english);
      // Un décor lu (moins de 150 objets) : sa perte est comptée une fois, au nom du masque, et non une fois par diapositive.
      const readMaster = await run1({ master: { shapes: gradientBox(10, 'Bandeau du masque', 0) + sp({ id: 11, name: 'Pastille', x: 300, y: 5, w: 20, h: 20, fill: solid('FFC000') }) }, slides });
      const gradients = detailOf(readMaster, 'gradients');
      expect('un dégradé du masque, montré par 3 diapositives : compté une fois, au nom du masque, avec le nom de son objet', reportOf(readMaster).gradients === 1 && JSON.stringify(gradients.places) === JSON.stringify([{ holder: 'Masque « Essai »', n: 1 }]) && countsBy(gradients.objects)['Bandeau du masque'] === 1, gradients);
      const read = readMaster.stats.holders[0];
      expect('et le décor lu est dit : 2 objets (une forme, un texte), pas sauté, 3 diapositives', readMaster.stats.holders.length === 1 && read.objects === 2 && !read.skipped && read.uses === 3 && read.summary === '1 forme, 1 texte ; montré par 3 diapositives', readMaster.stats.holders);
      return result(bad);
    });

  add('pptx_import_report_detail_keeps_forty_names_and_says_how_many_it_left_out_stats_stay_out_of_the_json',
    'Le détail garde 40 noms au plus par ligne et dit combien il en laisse (60 objets : 40 noms, 20 laissés ; la ligne copiée finit par « … (+52) » dans la fenêtre) ; les chiffres du fichier (`stats`) se lisent mais n\'entrent pas dans le JSON du résultat (le test d\'or le hache)',
    async () => {
      await ready();
      const { bad, expect } = checker();
      const many = await run1({ slides: [{ shapes: Array.from({ length: 60 }, (_, i) => gradientBox(2 + i, 'Dégradé n° ' + (i + 1), 10 + (i % 20) * 20)).join('') }] });
      const item = detailOf(many, 'gradients');
      expect('60 objets : le compte est 60, 40 noms gardés, 20 laissés', item.n === 60 && item.objects.length === 40 && item.moreObjects === 20 && item.objects.reduce((sum, entry) => sum + entry.n, 0) + item.moreObjects === 60, { n: item.n, names: (item.objects || []).length, more: item.moreObjects });
      const shown = ImportReport.detailLines(item).find(line => /^Objets/.test(line)) || '';
      expect('dans la fenêtre : 8 noms puis « … (+52) » (32 noms de plus et 20 laissés)', shown.split('; ').length === 8 && /… \(\+52\)$/.test(shown) && shown.startsWith('Objets : Dégradé n° 1;'), shown);
      const copied = ImportReport.detailLines(item, { slides: ImportReport.SLIDES_COPIED, names: ImportReport.NAMES_COPIED }).find(line => /^Objets/.test(line)) || '';
      expect('dans le texte copié : les 40 noms puis « … (+20) »', copied.split('; ').length === 40 && /… \(\+20\)$/.test(copied), copied);
      const r = await run1({ slides: [{}, {}] });
      expect('stats : 2 diapositives, le poids du fichier, aucun décor ; lisibles sur le résultat', r.stats && r.stats.slides === 2 && r.stats.fileBytes > 1000 && Array.isArray(r.stats.holders) && r.stats.holders.length === 0 && r.stats.heavy === false, r.stats);
      expect('mais hors du JSON du résultat (non énumérable) : sa durée, qui varie, ne change pas le hachage du test d\'or', !r.propertyIsEnumerable('stats') && !/"stats"/.test(JSON.stringify(r)) && !Object.keys(r).includes('stats'), Object.keys(r));
      return result(bad);
    });

  add('pptx_import_report_detail_text_lines_ranges_caps_and_the_copied_text',
    'Les lignes du détail : trois numéros qui se suivent font une plage (« 1–3 »), un numéro qui compte plusieurs pertes dit « (×3) », au-delà de la limite « … (+n) » ; le texte copié met l\'en-tête, la phrase, chaque ligne en « • » et son détail en retrait, le pied',
    async () => {
      await ready();
      const { bad, expect } = checker();
      const item = {
        key: 'x', n: 14,
        places: [1, 2, 3, 5, 7, 8, 9, 10, 12].map(slide => ({ slide, n: 1 })).concat([{ slide: 14, n: 3 }, { holder: 'Masque « M »', n: 2 }]),
        objects: [{ name: 'A', n: 3 }, { name: 'B', n: 1 }], moreObjects: 5,
        labels: [{ name: 'police Futura', n: 2 }, { name: 'Masque « M »', n: 151, text: '151 formes ; montré par 2 diapositives' }], moreLabels: 4,
      };
      const lines = ImportReport.detailLines(item);
      expect('les numéros : plages, numéro seul, numéro répété ; les masques à part', lines[0] === 'Diapositives : 1–3, 5, 7–10, 12, 14 (×3)' && lines[1] === 'Dans : Masque « M » ×2', lines);
      expect('les objets : le compte de noms compte « le reste » pour un, les noms au-delà sont comptés avec ceux que le rapport a laissés', lines[2] === 'Objets : A ×3; B … (+5)', lines[2]);
      expect('les noms simples sur une ligne, ceux qui ont un texte chacun sur la sienne', lines[3] === 'Détail : police Futura ×2 … (+4)' && lines[4] === 'Masque « M » : 151 formes ; montré par 2 diapositives' && lines.length === 5, lines);
      const short = ImportReport.detailLines(item, { slides: 2, names: 1 });
      expect('limites serrées : « 1–3, 5 … (+6) » (6 diapositives de plus) et un seul nom', short[0] === 'Diapositives : 1–3, 5 … (+6)' && short[2] === 'Objets : A ×3 … (+6)', short);
      expect('un détail vide ne donne aucune ligne', ImportReport.detailLines({ key: 'x', n: 1 }).length === 0, ImportReport.detailLines({ key: 'x', n: 1 }));
      const text = ImportReport.plainText({ header: ['Titre', 'Fichier : a.pptx'], intro: 'Phrase.', entries: [{ headline: '3 images', lines: ['un', 'deux'] }, { headline: '1 forme' }], footer: ['Pied'] });
      expect('le texte copié : en-tête, ligne vide, phrase, « • » et le détail en retrait de quatre espaces, ligne vide, pied', text === 'Titre\nFichier : a.pptx\n\nPhrase.\n• 3 images\n    un\n    deux\n• 1 forme\n\nPied', JSON.stringify(text));
      expect('sans phrase ni pied, rien de plus', ImportReport.plainText({ header: ['T'], entries: [{ headline: 'H' }] }) === 'T\n• H', ImportReport.plainText({ header: ['T'], entries: [{ headline: 'H' }] }));
      return result(bad);
    });



  add('pptx_import_report_detail_shrunk_texts_say_their_real_percent_never_one_hundred',
    'Un texte réduit de 2 % se lit « réduit à 98 % », pas « à 100 % » (l\'arrondi à 5 % l\'écrivait) : le pourcentage est celui de la réduction, au pour cent près, sous 100',
    async () => {
      await ready();
      const { bad, expect } = checker();
      const two = para(run('Premier paragraphe', 'sz="2000"')) + para(run('Deuxième paragraphe', 'sz="2000"'), '', lnPct(121.16));
      const labels = [];
      for (let height = 52; height <= 56; height++) {
        const r = await run1({ slides: [{ shapes: textBox(40, 100, 400, height, two, { id: 2 }) }] });
        const item = detailOf(r, 'shrunk');
        labels.push({ height, n: item.n || 0, text: ((item.labels || [])[0] || {}).text || '' });
      }
      expect('une boîte de 55 pt : le texte est réduit de 2 % et le dit « réduit à 98 % »', (labels.find(l => l.height === 55) || {}).text === 'réduit à 98 %', labels);
      expect('aucune réduction ne se lit « à 100 % » ni « à 95 % » pour une réduction de 2 % : 52 pt 92 %, 53 pt 94 %, 54 pt 96 %', labels.every(l => l.text !== 'réduit à 100 %') && labels.find(l => l.height === 52).text === 'réduit à 92 %' && labels.find(l => l.height === 54).text === 'réduit à 96 %', labels);
      expect('une boîte de 56 pt : le texte tient, rien n\'est dit', labels.find(l => l.height === 56).n === 0, labels);
      return result(bad);
    });

  add('pptx_import_report_detail_says_where_each_lost_object_link_points',
    'Retour d\'Antoine du 20/11 (diapo 24 « Zoom de diapositive 8 », diapo 76 « Flèche : droite 11 ») : un lien posé sur un objet et non repris dit où il mène dans le détail du compte rendu : diaporama personnalisé, macro, programme, autre présentation, fichier (avec son nom), diapositive absente du fichier ou au-delà de la 500e, ou lien lisible posé sur un trait ; le compte ne bouge pas',
    async () => {
      await ready();
      const { bad, expect } = checker();
      const goTo = id => '<a:hlinkClick r:id="' + id + '" action="ppaction://hlinksldjump"/>';
      const button = (id, name, y, link) => sp({ id, name, x: 20, y, w: 160, h: 36, fill: solid('DDEEFF'), cnvInner: link, text: para(run(name)) });
      const rels = [{ id: 'rId9', type: 'hyperlink', target: 'file:///C:/Dossier/Budget%202026.xlsx', external: true }, { id: 'rId10', type: 'hyperlink', target: 'file:///C:/Outils/calcul.exe', external: true },
        { id: 'rId11', type: 'slide', target: 'slide99.xml' }, { id: 'rId12', type: 'hyperlink', target: 'file:///C:/Autre.pptx', external: true }, { id: 'rId13', type: 'hyperlink', target: 'https://example.org/', external: true }];
      const r = await run1({ slides: [{ rels, shapes: button(2, 'Fichier', 20, '<a:hlinkClick r:id="rId9" action="ppaction://hlinkfile"/>') + button(3, 'Perso', 60, '<a:hlinkClick r:id="" action="ppaction://customshow?id=0&amp;return=true"/>')
        + button(4, 'Programme', 100, '<a:hlinkClick r:id="rId10" action="ppaction://program"/>') + button(5, 'Macro', 140, '<a:hlinkClick r:id="" action="ppaction://macro?name=Faire"/>')
        + button(6, 'Absente', 180, goTo('rId11')) + button(7, 'Autre', 220, '<a:hlinkClick r:id="rId12" action="ppaction://hlinkpres?slideindex=1&amp;slidetitle="/>')
        + sp({ id: 8, name: 'Flèche : droite 11', prst: 'line', x: 400, y: 20, w: 200, h: 0, line: ln(2, solid('FF0000')), cnvInner: '<a:hlinkClick r:id="rId13"/>' }) }] });
      const item = detailOf(r, 'objectLinks');
      const textOf = name => ((item.labels || []).find(l => l.name === name + ' (diapositive 1)') || {}).text;
      expect('sept liens, comptés comme avant : un par objet', item.n === 7 || reportOf(r).objectLinks === 7, r.report);
      expect('un fichier : « lien vers un fichier : Budget 2026.xlsx »', textOf('Fichier') === 'lien vers un fichier : Budget%202026.xlsx' || textOf('Fichier') === 'lien vers un fichier : Budget 2026.xlsx', item.labels);
      expect('un diaporama personnalisé', textOf('Perso') === 'lien vers un diaporama personnalisé', textOf('Perso'));
      expect('un programme, avec son nom', textOf('Programme') === 'lien vers un programme : calcul.exe', textOf('Programme'));
      expect('une macro', textOf('Macro') === 'lien qui lance une macro', textOf('Macro'));
      expect('une diapositive absente du fichier', textOf('Absente') === 'lien vers une diapositive absente du fichier', textOf('Absente'));
      expect('une autre présentation, avec son nom', textOf('Autre') === 'lien vers un autre fichier PowerPoint : Autre.pptx', textOf('Autre'));
      expect('un lien lisible posé sur un trait : dit tel quel', /lisible/.test(textOf('Flèche : droite 11') || ''), textOf('Flèche : droite 11'));
      const english = await inLang('en', () => run1({ slides: [{ rels, shapes: button(3, 'Perso', 60, '<a:hlinkClick r:id="" action="ppaction://customshow?id=0&amp;return=true"/>') }] }));
      expect('en anglais : « link to a custom show »', ((detailOf(english, 'objectLinks').labels || [])[0] || {}).text === 'link to a custom show', detailOf(english, 'objectLinks').labels);
      return result(bad);
    });

  add('pptx_import_smartart_is_taken_from_its_saved_drawing_as_ordinary_editable_shapes',
    'Carte « Liens + SmartArt modifiables » d\'Antoine (20/11) : un schéma SmartArt est repris d\'après le dessin que PowerPoint a gardé dans le fichier (`diagrams/drawingN.xml`, désigné par le modèle de données) : une forme ordinaire par forme du dessin, posée dans le repère du cadre, avec son texte modifiable ; le rectangle du texte (`txXfrm`) s\'ajoute aux marges du texte ; le schéma n\'est plus compté comme non repris ; sans dessin enregistré, ou au-delà de 150 formes, il reste compté avec sa raison',
    async () => {
      await ready();
      const { bad, expect } = checker();
      const DSP = 'xmlns:dsp="http://schemas.microsoft.com/office/drawing/2008/diagram" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';
      const dspShape = (x, y, w, h, prst, fill, text, inset) => `<dsp:sp modelId="{0}"><dsp:nvSpPr><dsp:cNvPr id="0" name=""/><dsp:cNvSpPr/></dsp:nvSpPr><dsp:spPr>${xfrm(x, y, w, h)}<a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom>${fill}</dsp:spPr>`
        + `<dsp:style><a:lnRef idx="2"><a:scrgbClr r="0" g="0" b="0"/></a:lnRef><a:fillRef idx="1"><a:scrgbClr r="0" g="0" b="0"/></a:fillRef><a:effectRef idx="0"><a:scrgbClr r="0" g="0" b="0"/></a:effectRef><a:fontRef idx="minor"><a:schemeClr val="lt1"/></a:fontRef></dsp:style>`
        + `<dsp:txBody><a:bodyPr lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr"><a:noAutofit/></a:bodyPr><a:lstStyle/>${text ? para(run(text, 'sz="1800"'), 'algn="ctr"') : '<a:p><a:endParaRPr lang="fr-FR"/></a:p>'}</dsp:txBody>`
        + (inset ? `<dsp:txXfrm>${xfrm(x + inset, y + inset, w - 2 * inset, h - 2 * inset, '', 'a:off').replace(/^<a:off[^>]*>/, '').replace(/<\/a:off>$/, '')}</dsp:txXfrm>` : '') + '</dsp:sp>';
      const drawing = shapes => `${HEAD}<dsp:drawing ${DSP}><dsp:spTree><dsp:nvGrpSpPr><dsp:cNvPr id="0" name=""/><dsp:cNvGrpSpPr/></dsp:nvGrpSpPr><dsp:grpSpPr/>${shapes}</dsp:spTree></dsp:drawing>`;
      const dataModel = `${HEAD}<dgm:dataModel xmlns:dgm="http://schemas.openxmlformats.org/drawingml/2006/diagram" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><dgm:ptLst/><dgm:extLst><a:ext uri="http://schemas.microsoft.com/office/drawing/2008/diagram"><dsp:dataModelExt xmlns:dsp="http://schemas.microsoft.com/office/drawing/2008/diagram" relId="rId6" minVer="http://schemas.openxmlformats.org/drawingml/2006/diagram"/></a:ext></dgm:extLst></dgm:dataModel>`;
      const frame = (id, name, x, y, w, h) => `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="${name}"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>${xfrm(x, y, w, h, '', 'p:xfrm')}`
        + '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/diagram"><dgm:relIds xmlns:dgm="http://schemas.openxmlformats.org/drawingml/2006/diagram" r:dm="rId5" r:lo="rId7" r:qs="rId8" r:cs="rId9"/></a:graphicData></a:graphic></p:graphicFrame>';
      const rels = [{ id: 'rId5', type: 'diagramData', target: '../diagrams/data1.xml' }, { id: 'rId6', type: 'diagramDrawing', target: '../diagrams/drawing1.xml' }];
      const shapes = dspShape(0, 0, 200, 200, 'ellipse', solid('ED7D31'), 'Revue', 30) + dspShape(200, 100, 200, 200, 'ellipse', solid('F4B183'), 'Bilan', 0) + dspShape(150, 250, 100, 50, 'downArrow', solid('F8CBAD'), '', 0)
        + dspShape(0, 320, 150, 60, 'roundRect', solid('FFFFFF') + ln(1, solid('2F5597')), 'Contour', 0);
      const r = await run1({ slides: [{ rels, shapes: frame(20, 'Diagramme 19', 100, 50, 400, 300) }], parts: { 'ppt/diagrams/data1.xml': dataModel, 'ppt/diagrams/drawing1.xml': drawing(shapes) } });
      const frames = slidesOf(r.html)[0].frames;
      const named = text => frames.find(f => f.text === text);
      expect('quatre formes ordinaires (deux ronds à texte, la flèche et la case à contour), le schéma n\'est plus compté non repris', frames.length === 4 && !reportOf(r).diagrams, { n: frames.length, report: r.report });
      const one = named('Revue');
      const two = named('Bilan');
      expect('« Revue » est posée à l\'angle du cadre (100 ; 50) : 200 x 200 pt (le trait du style la déborde de 1 pt)', !!one && near(one.x, 100, 1.5) && near(one.y, 50, 1.5) && near(one.w, 200, 3) && near(one.h, 200, 3), one && [one.x, one.y, one.w, one.h]);
      expect('« Bilan » à (200 ; 100) depuis l\'angle du cadre, soit (300 ; 150)', !!two && near(two.x, 300, 1.5) && near(two.y, 150, 1.5), two && [two.x, two.y]);
      expect('le texte reste un texte (taille 18 pt), centré, modifiable', !!one && /font-size: 18pt/.test(one.inner) && /text-align: center/.test(one.inner), one && one.inner);
      expect('la forme garde sa couleur et sa forme : rond orange', !!one && /ED7D31/i.test(one.fill || '') && /ellipse|ovale|circle/i.test(one.shape || ''), one && [one.fill, one.shape]);
      // Une case à fond blanc dont le style dit « texte blanc » (diapo 26 de CTO#29, schéma « contour ») : blanc sur blanc. Le texte prend la couleur du trait (bleu 2F5597), comme PowerPoint la montre ; les ronds orange (contraste
      // suffisant avec le blanc) gardent leur texte blanc.
      const outlined = named('Contour');
      expect('la case à fond blanc : son texte est de la couleur du trait (#2f5597), pas blanc sur blanc', !!outlined && /2f5597/i.test(outlined.inner) && !/color:\s*(#fff(fff)?|rgb\(255, 255, 255\))/i.test(outlined.inner), outlined && outlined.inner);
      expect('les ronds orange gardent leur texte blanc', !!one && !/2f5597/i.test(one.inner), one && one.inner);
      // DÉBOGAGE TEMPORAIRE (23/11, à retirer avec `probe`) : le compte rendu dit, pour chaque forme à texte du schéma, son fond et la couleur de son texte (de quoi trouver un texte invisible).
      const probes = (r.stats && r.stats.probes) || [];
      expect('DÉBOGAGE : la ligne du schéma compte ses deux formes à texte, et chaque forme dit son fond et la couleur de son texte (blanc : celle de la police du style)', probes.some(line => /^diagram "Diagramme 19" slide 1 : 3 shapes with text$/.test(line)) && probes.some(line => /fill=#ED7D31 .*colors=\S*#?(ffffff|rgb\(255, 255, 255\)) text="Revue"$/i.test(line)), probes);
      // Sans dessin enregistré : compté, avec sa raison.
      const bare = await run1({ slides: [{ rels: [], shapes: frame(20, 'Diagramme 19', 100, 50, 400, 300) }] });
      const item = detailOf(bare, 'diagrams');
      expect('un schéma sans dessin enregistré reste compté non repris et dit pourquoi', reportOf(bare).diagrams === 1 && ((item.labels || [])[0] || {}).text === 'le fichier ne garde pas le dessin du schéma', bare.report);
      // Trop de formes.
      let many = '';
      for (let i = 0; i < 151; i++) many += dspShape((i % 15) * 20, Math.floor(i / 15) * 20, 18, 18, 'rect', solid('4472C4'), '', 0);
      const big = await run1({ slides: [{ rels, shapes: frame(20, 'Diagramme 19', 0, 0, 400, 300) }], parts: { 'ppt/diagrams/data1.xml': dataModel, 'ppt/diagrams/drawing1.xml': drawing(many) } });
      expect('151 formes : non repris, la raison dit le nombre', reportOf(big).diagrams === 1 && /151/.test(((detailOf(big, 'diagrams').labels || [])[0] || {}).text || ''), big.report);
      return result(bad);
    });

  // Des dessins Windows (EMF, WMF) écrits à la main, octet par octet : un en-tête, des enregistrements, la fin.
  const U32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  const U16 = v => [v & 255, (v >>> 8) & 255];
  const emfRec = (type, ...words) => { const body = words.flat(Infinity); return [...U32(type), ...U32(8 + body.length), ...body]; };
  const emfOf = (w, h, records) => {
    const body = records.concat([emfRec(14, U32(0), U32(16), U32(20))]).flat(Infinity);
    const header = [...U32(1), ...U32(88), ...U32(0), ...U32(0), ...U32(w - 1), ...U32(h - 1), ...U32(0), ...U32(0), ...U32(w * 25), ...U32(h * 25), ...U32(0x464d4520), ...U32(0x10000), ...U32(88 + body.length), ...U32(records.length + 1),
      ...U16(3), ...U16(0), ...U32(0), ...U32(0), ...U32(0), ...U32(w), ...U32(h), ...U32(w / 4), ...U32(h / 4)];
    return Uint8Array.from(header.concat(body));
  };
  const b64 = bytes => { let t = ''; bytes.forEach(b => { t += String.fromCharCode(b); }); return btoa(t); };
  const RED = 0x0000ff;
  const BLUE = 0xff0000;
  const brushRec = (n, color) => emfRec(39, U32(n), U32(0), U32(color), U32(0));
  const pick = n => emfRec(37, U32(n));
  const NULL_PEN = 0x80000008;
  const emfRect = (l, t, r, b) => emfRec(43, U32(l), U32(t), U32(r), U32(b));
  const polyPolygon32 = (contours) => {
    const count = contours.reduce((a, c) => a + c.length, 0);
    return emfRec(8, U32(0), U32(0), U32(0), U32(0), U32(contours.length), U32(count), contours.map(c => U32(c.length)), contours.map(c => c.map(([x, y]) => [...U32(x), ...U32(y)])));
  };
  const wmfRec = (fn, ...words) => { const body = words.flat(Infinity); return [...U32((6 + body.length) / 2), ...U16(fn), ...body]; };
  const wmfOf = (w, h, records) => {
    const body = records.concat([wmfRec(0)]).flat(Infinity);
    const placeable = [...U32(0x9ac6cdd7), ...U16(0), ...U16(0), ...U16(0), ...U16(w), ...U16(h), ...U16(96), ...U32(0), ...U16(0)];
    const header = [...U16(1), ...U16(9), ...U16(0x300), ...U32((18 + body.length) / 2), ...U16(4), ...U32(6), ...U16(0)];
    return Uint8Array.from(placeable.concat(header, body));
  };
  // Un texte : la police (Arial 40 points d'écran, gras), puis EMR_EXTTEXTOUTW à (40 ; 60) aligné sur la ligne de base.
  const emfText = (text) => {
    const name = [...'Arial'].map(ch => U16(ch.charCodeAt(0))).flat();
    while (name.length < 64) name.push(0);
    const font = emfRec(82, U32(3), U32((-40) >>> 0), U32(0), U32(0), U32(0), U32(700), [0, 0, 0, 0, 0, 0, 0, 0], name);
    const letters = [...text].map(ch => U16(ch.charCodeAt(0))).flat();
    while (letters.length % 4) letters.push(0);
    const draw = emfRec(84, U32(0), U32(0), U32(0), U32(0), U32(1), U32(1), U32(1), U32(40), U32(60), U32(text.length), U32(76), U32(0), U32(0), U32(0), U32(0), U32(0), U32(0), letters);
    return [font, pick(3), emfRec(24, U32(0)), emfRec(22, U32(24)), draw];
  };
  const gzip = async (bytes) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());

  add('pptx_import_windows_drawings_emf_wmf_are_drawn_as_pictures_instead_of_being_lost',
    'Les dessins vectoriels de Windows (EMF, WMF, et leurs formes compressées EMZ, WMZ), que le navigateur ne lit pas, sont dessinés en image à l\'import : rectangle et ellipse pleins, contours avec trou, mode de coordonnées étiré, table d\'objets du WMF ; un fichier illisible ou sans dessin reste compté non repris (retour d\'Antoine du 20/11 : les 3 images .emf du compte rendu)',
    async () => {
      await ready();
      const { bad, expect } = checker();
      const square = (x, y, n) => [[x, y], [x + n, y], [x + n, y + n], [x, y + n]];
      const twoShapes = emfOf(800, 400, [brushRec(1, RED), pick(1), pick(NULL_PEN), emfRect(0, 0, 400, 400), brushRec(2, BLUE), pick(2), emfRec(42, U32(400), U32(0), U32(800), U32(400))]);
      const holed = emfOf(800, 400, [brushRec(1, RED), pick(1), pick(NULL_PEN), polyPolygon32([square(0, 0, 400), square(100, 100, 200)])]);
      // Le mode « étiré » : la fenêtre est de 100 x 50 unités, la fenêtre d'affichage de 800 x 400 points : un rectangle de la moitié gauche (0 -> 50) couvre 400 points.
      const stretched = emfOf(800, 400, [emfRec(17, U32(8)), emfRec(9, U32(100), U32(50)), emfRec(11, U32(800), U32(400)), brushRec(1, RED), pick(1), pick(NULL_PEN), emfRect(0, 0, 50, 50)]);
      const wmf = wmfOf(400, 200, [wmfRec(0x02fc, U16(0), U32(RED), U16(0)), wmfRec(0x02fc, U16(0), U32(BLUE), U16(0)), wmfRec(0x012d, U16(1)), wmfRec(0x02fa, U16(5), U16(1), U16(1), U32(0)), wmfRec(0x012d, U16(2)), wmfRec(0x041b, U16(190), U16(190), U16(10), U16(10))]);
      const compressed = await gzip(twoShapes);
      const blank = emfOf(800, 400, [pick(NULL_PEN)]);
      const lettered = emfOf(800, 400, emfText('Planification 2027'));
      const media = { 'a.emf': b64(twoShapes), 'b.emf': b64(holed), 'c.emf': b64(stretched), 'd.wmf': b64(wmf), 'e.emz': b64(compressed), 'h.emf': b64(lettered), 'f.emf': b64(blank), 'g.emf': btoa('EMF-not-an-image') };
      const names = Object.keys(media);
      const r = await run1({
        media,
        slides: [{ rels: names.map((n, i) => IMAGE_REL('rId' + (i + 2), n)), shapes: names.map((n, i) => pic({ id: 10 + i, x: 20 + (i % 4) * 230, y: 20 + Math.floor(i / 4) * 150, w: 200, h: n === 'd.wmf' ? 100 : 100, rid: 'rId' + (i + 2) })).join('') }],
      });
      const frames = slidesOf(r.html)[0].frames;
      expect('six dessins repris (a, b, c, d, e, h), les deux autres non (sans dessin, illisible)', frames.length === 6, { n: frames.length, report: r.report });
      const [a, b, c, d, e, h] = frames;
      const png = f => f && /^data:image\/png;base64,/.test(dataOf(f) || '');
      expect('chacun est une image PNG', [a, b, c, d, e, h].every(png), [a, b, c, d, e, h].map(f => f && (dataOf(f) || '').slice(0, 30)));
      const size = await imageSize(dataOf(a));
      expect('l\'EMF de 800 x 400 points est rendu en 1 600 x 800 (deux fois plus de points), le rapport 2 : 1', size.w === 1600 && size.h === 800, size);
      expect('a : le rectangle rouge à gauche, le rond bleu à droite, le coin du rond transparent', sameColor(await pixel(dataOf(a), 300, 400), [255, 0, 0]) && sameColor(await pixel(dataOf(a), 1200, 400), [0, 0, 255]) && (await pixel(dataOf(a), 1580, 10))[3] === 0, [await pixel(dataOf(a), 300, 400), await pixel(dataOf(a), 1200, 400), await pixel(dataOf(a), 1580, 10)]);
      expect('b : deux contours dans un remplissage, le trou reste un trou (rouge sur le bord, transparent au centre)', sameColor(await pixel(dataOf(b), 100, 400), [255, 0, 0]) && (await pixel(dataOf(b), 400, 400))[3] === 0, [await pixel(dataOf(b), 100, 400), await pixel(dataOf(b), 400, 400)]);
      expect('c : le mode de coordonnées étiré met le rectangle sur la moitié gauche (rouge à 200, transparent à 1 000)', sameColor(await pixel(dataOf(c), 300, 400), [255, 0, 0]) && (await pixel(dataOf(c), 1000, 400))[3] === 0, [await pixel(dataOf(c), 300, 400), await pixel(dataOf(c), 1000, 400)]);
      expect('d : le WMF prend le pinceau BLEU choisi dans sa table d\'objets (le deuxième) et laisse le rouge', sameColor(await pixel(dataOf(d), 400, 200), [0, 0, 255]), await pixel(dataOf(d), 400, 200));
      expect('e : l\'EMZ (EMF compressé) donne la même image que l\'EMF', sameColor(await pixel(dataOf(e), 300, 400), [255, 0, 0]) && sameColor(await pixel(dataOf(e), 1200, 400), [0, 0, 255]));
      // Le texte : « Planification 2027 » posé à (40 ; 60) sur la ligne de base, 40 points de haut ; l'image est deux fois plus grande : des pixels noirs entre 80 et 120 de haut, rien dessous.
      const lettersImage = await ImageIo.load(dataOf(h));
      const lettersCanvas = document.createElement('canvas');
      lettersCanvas.width = lettersImage.naturalWidth;
      lettersCanvas.height = lettersImage.naturalHeight;
      lettersCanvas.getContext('2d').drawImage(lettersImage, 0, 0);
      const inked = (top, bottom) => { const dots = lettersCanvas.getContext('2d').getImageData(80, top, 1100, bottom - top).data; let n = 0; for (let i = 3; i < dots.length; i += 4) if (dots[i] > 128) n++; return n; };
      expect('h : le texte est écrit (de quoi remplir des centaines de pixels sur la ligne de base), rien en dessous', inked(40, 130) > 400 && inked(300, 780) === 0, { on: inked(40, 130), under: inked(300, 780) });
      expect('le rapport ne compte que les deux fichiers sans image : un dessin vide et un fichier illisible', reportOf(r).images === 2, r.report);
      return result(bad);
    });

  add('pptx_import_table_cell_patterns_are_real_pattern_fills_with_their_two_colors',
    'Retour d\'Antoine (20/11, « Projets innovation » / « Acculturation étudiants » du tableau RH - UB) : le fond à motif d\'une case de tableau (`a:pattFill`) est un vrai fond à motif de l\'éditeur (js/cell-pattern.js) : la couleur d\'arrière-plan du motif est le fond de la case, celle d\'avant-plan la couleur du motif ; les motifs de PowerPoint que l\'éditeur n\'a pas sont rapprochés du plus proche et comptés au rapport ; sans couleur d\'avant-plan, le fond seul',
    async (h) => {
      const patt = (prst, fg, bg) => `<a:pattFill prst="${prst}">${fg ? `<a:fgClr><a:srgbClr val="${fg}"/></a:fgClr>` : ''}${bg ? `<a:bgClr><a:srgbClr val="${bg}"/></a:bgClr>` : ''}</a:pattFill>`;
      const rowOf = fills => ({ h: 40, cells: fills.map((fillXml, i) => ({ text: 'C' + i, fillXml })) });
      const exact = await run1({ slides: [{ shapes: table({ x: 40, y: 40, cols: [100, 100, 100], rows: [rowOf([patt('dnDiag', 'FF0000', 'FFFF00'), patt('pct50', '0000FF'), patt('smCheck', '000000', 'FFFFFF')])] }) }] });
      const cells = Array.from(slidesOf(exact.html)[0].tables[0].querySelectorAll('td'));
      const { bad, expect } = checker();
      const marks = cell => ({ kind: cell.getAttribute('data-fill-pattern'), ink: cell.getAttribute('data-fill-ink'), back: cell.style.backgroundColor });
      expect('un motif de la norme : son nom, l\'avant-plan en couleur de motif, l\'arrière-plan en fond de case', JSON.stringify(marks(cells[0])) === JSON.stringify({ kind: 'dnDiag', ink: '#ff0000', back: 'rgb(255, 255, 0)' }), marks(cells[0]));
      expect('sans couleur d\'arrière-plan : pas de fond de case, le motif seul', marks(cells[1]).kind === 'pct50' && marks(cells[1]).ink === '#0000ff' && marks(cells[1]).back === '', marks(cells[1]));
      expect('la peinture est écrite en ligne : un dégradé', /gradient/.test(cells[0].getAttribute('style')) && !/url\(/.test(cells[0].getAttribute('style')), cells[0].getAttribute('style'));
      expect('les motifs exacts ne coûtent rien au rapport', !reportOf(exact).cellFills, exact.report);
      const near = await run1({ slides: [{ shapes: table({ x: 40, y: 40, cols: [100, 100, 100], rows: [rowOf([patt('zigZag', '00FF00', 'FFFFFF'), patt('pct5', '123456', 'ABCDEF'), patt('wdUpDiag', null, 'FFCC00')])] }) }] });
      const nearCells = Array.from(slidesOf(near.html)[0].tables[0].querySelectorAll('td'));
      expect('un motif qu\'on n\'a pas est rapproché du plus proche (zigZag -> diagonales descendantes, 5 % -> points espacés) et compté une fois au rapport', marks(nearCells[0]).kind === 'dnDiag' && marks(nearCells[1]).kind === 'pct10' && reportOf(near).cellFills === 1, { a: marks(nearCells[0]), b: marks(nearCells[1]), report: near.report });
      expect('sans couleur d\'avant-plan : le fond d\'arrière-plan seul, sans motif', marks(nearCells[2]).kind === null && marks(nearCells[2]).back === 'rgb(255, 204, 0)', marks(nearCells[2]));
      await inEditor(h, exact);
      const shown = Array.from(document.querySelectorAll('.tiptap td[data-fill-pattern]'));
      expect('dans l\'éditeur les trois cases gardent leur motif et le peignent', shown.length === 3 && shown.every(td => /gradient/.test(getComputedStyle(td).backgroundImage)), shown.length);
      expect('et enregistrées, elles se relisent telles quelles', (Editor.getHTML().match(/data-fill-pattern="(dnDiag|pct50|smCheck)"/g) || []).length === 3, Editor.getHTML().slice(0, 300));
      return result(bad);
    });

  add('pptx_import_cell_patterns_round_trip_through_the_editor_s_own_powerpoint_export',
    'Lot 2 des hachures de cases : un fond de case à motif écrit par l\'export PowerPoint de l\'éditeur est un vrai `a:pattFill` (le nom du motif, l\'encre en avant-plan, le fond en arrière-plan, blanc à défaut) et se relit tel quel à l\'import ; la teinte moyenne d\'un motif (PDF, OpenDocument) est celle de l\'encre sur la part qu\'elle couvre',
    async () => {
      await ExportEngines.ensure('pptx', 'pptxImport');
      const td = (text, kind, ink, back) => `<td data-fill-pattern="${kind}" data-fill-ink="${ink}" style="${back ? 'background-color: ' + back + '; ' : ''}${CellPattern.paint(kind, ink)}"><p>${text}</p></td>`;
      const html = SlideProps.html({ bg: '#ffffff' }) + '<table><tbody><tr>' + td('A', 'dnDiag', '#ff0000', '#ffff00') + td('B', 'pct50', '#0000ff', '') + td('C', 'smCheck', '#000000', '#ffffff') + '</tr></tbody></table><p></p>';
      await PageLayout.setMarginsMm(SlidesEntry.pageFor('presentation', null));
      const blob = await PptxExport.fromHtml(html, { marginsPt: PageLayout.getMarginsPt(), title: 'Essai' });
      const zip = await JSZip.loadAsync(await blob.arrayBuffer());
      const slideXml = await zip.file('ppt/slides/slide1.xml').async('string');
      const { bad, expect } = checker();
      expect('le fichier écrit trois `a:pattFill` aux noms de PowerPoint, l\'encre en avant-plan, le fond (blanc à défaut) en arrière-plan',
        (slideXml.match(/<a:pattFill prst="(dnDiag|pct50|smCheck)">/g) || []).length === 3
        && /<a:pattFill prst="dnDiag"><a:fgClr><a:srgbClr val="FF0000"\/><\/a:fgClr><a:bgClr><a:srgbClr val="FFFF00"\/><\/a:bgClr>/.test(slideXml)
        && /<a:pattFill prst="pct50"><a:fgClr><a:srgbClr val="0000FF"\/><\/a:fgClr><a:bgClr><a:srgbClr val="FFFFFF"\/><\/a:bgClr>/.test(slideXml), slideXml.slice(slideXml.indexOf('pattFill') - 40, slideXml.indexOf('pattFill') + 300));
      const imported = await PptxImport.fromBuffer(await blob.arrayBuffer());
      const cells = Array.from(slidesOf(imported.html)[0].tables[0].querySelectorAll('td'));
      const marks = cell => [cell.getAttribute('data-fill-pattern'), cell.getAttribute('data-fill-ink'), cell.style.backgroundColor].join('|');
      expect('relu, chaque case redonne son motif, son encre et son fond', marks(cells[0]) === 'dnDiag|#ff0000|rgb(255, 255, 0)' && marks(cells[1]) === 'pct50|#0000ff|rgb(255, 255, 255)' && marks(cells[2]) === 'smCheck|#000000|rgb(255, 255, 255)', cells.map(marks));
      expect('la teinte moyenne : rouge sur 12,5 % de jaune (a), bleu à moitié sur blanc (b), noir à moitié sur blanc (c), un motif inconnu garde le fond',
        CellPattern.averageTone({ kind: 'dnDiag', ink: '#ff0000' }, '#ffff00') === '#ffdf00' && CellPattern.averageTone({ kind: 'pct50', ink: '#0000ff' }, null) === '#8080ff'
        && CellPattern.averageTone({ kind: 'smCheck', ink: '#000000' }, '#ffffff') === '#808080' && CellPattern.averageTone({ kind: 'inconnu', ink: '#000000' }, '#fff2cc') === '#fff2cc', [CellPattern.averageTone({ kind: 'dnDiag', ink: '#ff0000' }, '#ffff00'), CellPattern.averageTone({ kind: 'pct50', ink: '#0000ff' }, null)]);
      return result(bad);
    });

  add('pptx_import_report_detail_of_a_heavy_decor_gives_the_concrete_debug_file_slides_groups_colors_points_and_a_map_of_the_page',
    'DÉBOGAGE TEMPORAIRE : le décor d\'un masque dit son fichier, les diapositives qui le montrent, la boîte de son groupe (en % de la page), les couleurs de ses formes, ses points de tracé et une carte de la page en 10 lignes de 48 cases (à retirer avec le débogage)',
    async () => {
      await ready();
      const { bad, expect } = checker();
      const children = Array.from({ length: 120 }, (_, i) => sp({ id: 100 + i, name: 'Morceau ' + i, x: 100 + (i % 20) * 20, y: 50 + Math.floor(i / 20) * 20, w: 20, h: 20, prst: '', geom: FREEFORM, fill: solid(i % 2 ? 'FFC000' : '1B2430') })).join('');
      const decor = grp({ id: 99, x: 100, y: 50, w: 400, h: 120, cx: 100, cy: 50, cw: 400, ch: 120, children });
      const slides = [{ shapes: textBox(100, 300, 300, 40, para(run('Un', 'sz="2000"')), { id: 2 }) }, { shapes: textBox(100, 300, 300, 40, para(run('Deux', 'sz="2000"')), { id: 2 }) }, { shapes: textBox(100, 300, 300, 40, para(run('Trois', 'sz="2000"')), { id: 2 }) }];
      const r = await run1({ master: { shapes: decor }, slides });
      const holder = r.stats.holders[0] || {};
      const d = holder.debug || {};
      expect('le décor est lu (120 formes libres dans un groupe), non sauté', r.stats.holders.length === 1 && holder.objects === 120 && holder.kinds.free === 120 && holder.skipped === false, r.stats.holders.map(h => ({ objects: h.objects, kinds: h.kinds })));
      expect('le fichier et les diapositives qui le montrent : slideMaster1.xml, 1, 2 et 3', d.file === 'slideMaster1.xml' && JSON.stringify(d.slides) === '[1,2,3]', { file: d.file, slides: d.slides });
      expect('le groupe : 120 formes, de 10 % (x), 9 % (y) sur 42 % de large et 22 % de haut de la page 960 x 540', d.groups && d.groups.length === 1 && d.groups[0].shapes === 120 && d.groups[0].x === 10 && d.groups[0].y === 9 && d.groups[0].w === 42 && d.groups[0].h === 22, d.groups);
      expect('les couleurs : 60 jaunes (FFC000) et 60 sombres (1B2430)', d.colors && d.colors.length === 2 && d.colors.every(([color, n]) => (color === 'FFC000' || color === '1B2430') && n === 60), d.colors);
      expect('les points : 3 par forme libre, 360 en tout, aucune forme minuscule (20 pt)', d.points === 360 && d.mostPoints === 3 && d.tiny === 0, { points: d.points, most: d.mostPoints, tiny: d.tiny });
      expect('la carte : 10 lignes de 48 cases entre barres, les formes dans le quart haut gauche de la page', d.map && d.map.length === 10 && d.map.every(row => row.length === 50 && row[0] === '|' && row[49] === '|') && /[:*#]/.test(d.map.join('')) && d.map.slice(5).every(row => !/[.:*#]/.test(row)), d.map);
      const withPicture = await run1({ master: { shapes: sp({ id: 7, name: 'Bandeau', x: 0, y: 0, w: 960, h: 60, fill: solid('2F5597') }) + sp({ id: 8, name: 'Carré', x: 10, y: 10, w: 20, h: 20, fill: solid('FFFFFF') }) }, slides });
      const light = (withPicture.stats.holders[0] || {}).debug || {};
      expect('un décor sans groupe : ses formes isolées sont dites (2, bandeau en haut sur toute la largeur), aucun groupe', !light.groups.length && light.loose && light.loose.shapes === 2 && light.loose.x === 0 && light.loose.y === 0 && light.loose.w === 100 && light.loose.h === 11, light);
      return result(bad);
    });

  // Le texte tourné d'un quart de tour (« AXE ECOSYSTEME » écrit de bas en haut le long d'un bandeau) : PowerPoint pose le bloc de lignes dans la LARGEUR de la boîte selon son ancrage (en haut : du côté où
  // les lignes commencent, au milieu, en bas : de l'autre côté). L'import traitait l'ancrage comme celui d'un texte horizontal : un texte tourné et centré devenait un cadre de 12 pt de haut, collé au bord gauche.
  add('pptx_import_turned_text_is_anchored_across_the_width_of_its_box',
    'Un texte tourné d\'un quart de tour garde la hauteur de sa boîte (ses lignes ont pour longueur sa hauteur) et son cadre prend la largeur de son texte, posé selon l\'ancrage : `vert270` centré au milieu de la boîte, en haut à gauche, en bas à droite ; `vert` en haut à droite, en bas à gauche, centré au milieu ; un bandeau plein garde sa boîte et le texte y est au milieu, dans l\'éditeur',
    async (h) => {
      const text = para(run('AXE ECOSYSTEME', 'sz="1400" b="1"'));
      const box = (id, x, vert, anchor) => textBox(x, 50, 80, 300, text, { id, body: `vert="${vert}" anchor="${anchor}"` });
      const r = await run1({
        slides: [{
          shapes: box(2, 20, 'vert270', 'ctr') + box(3, 140, 'vert', 'b') + box(4, 260, 'vert270', 't') + box(5, 380, 'vert270', 'b') + box(6, 500, 'vert', 't') + box(7, 620, 'vert', 'ctr')
            + sp({ id: 8, name: 'Bandeau', x: 740, y: 50, w: 80, h: 300, fill: solid('0070C0'), text, body: 'vert="vert270" anchor="ctr"' }),
        }],
      });
      const { bad, expect } = checker();
      const frames = slidesOf(r.html)[0].frames;
      const [centered, vertBottom, topLeft, bottomRight, vertTop, vertCentered, band] = frames;
      const thick = centered && centered.w;
      expect('sept cadres', frames.length === 7, frames.length);
      expect('l\'épaisseur du texte est d\'une ligne de 14 pt (16,4 pt) et des marges de 7,2 pt de chaque côté : 30,8 pt', near(thick, 30.8, 1.2), thick);
      expect('`vert270` centré : le cadre est au milieu de la boîte (x = 20 + (80 - 30,8) / 2) et garde sa hauteur et son haut', near(centered.x, 20 + (80 - thick) / 2, 0.3) && near(centered.y, 50, 0.3) && near(centered.h, 300, 0.3), centered);
      expect('`vert` en bas : à gauche de la boîte (x = 140)', near(vertBottom.x, 140, 0.3) && near(vertBottom.w, thick, 0.3) && near(vertBottom.h, 300, 0.3), vertBottom);
      expect('`vert270` en haut : à gauche (x = 260)', near(topLeft.x, 260, 0.3) && near(topLeft.w, thick, 0.3), topLeft);
      expect('`vert270` en bas : à droite (x = 380 + 80 - 30,8)', near(bottomRight.x, 380 + 80 - thick, 0.3) && near(bottomRight.w, thick, 0.3), bottomRight);
      expect('`vert` en haut : à droite (x = 500 + 80 - 30,8)', near(vertTop.x, 500 + 80 - thick, 0.3) && near(vertTop.w, thick, 0.3), vertTop);
      expect('`vert` centré : au milieu', near(vertCentered.x, 620 + (80 - thick) / 2, 0.3), vertCentered);
      expect('le bandeau plein garde sa boîte entière (740, 50, 80 x 300)', band.shape === 'rect' && near(band.x, 740, 0.3) && near(band.w, 80, 0.3) && near(band.h, 300, 0.3), band);
      expect('rien n\'est réduit ni compté', !r.report.some(item => item.key === 'shrunk'), r.report);
      // Dans l'éditeur : le texte du cadre centré est au milieu de sa boîte, celui du bandeau au milieu du bandeau, celui d'un cadre `vert270` en haut contre le bord gauche de sa boîte, en bas contre le bord droit.
      await inEditor(h, r);
      const zoom = EditorCore.layoutZoom(EditorCore.getEditor().view.dom);
      const els = Array.from(document.querySelectorAll('.tiptap .pp-free-frame'));
      const spot = (el) => {
        const p = el.querySelector('.pp-free-frame-content p');
        const range = document.createRange();
        range.selectNodeContents(p);
        const glyphs = range.getBoundingClientRect();
        const outer = el.querySelector('.pp-free-frame-box').getBoundingClientRect();
        return { center: ((glyphs.left + glyphs.right) / 2 - outer.left) / zoom * 0.75, width: outer.width / zoom * 0.75, textLeft: (glyphs.left - outer.left) / zoom * 0.75, textRight: (outer.right - glyphs.right) / zoom * 0.75 };
      };
      const [c, , tl, br, , , b] = els.map(spot);
      expect('éditeur : le cadre centré montre son texte au milieu de sa boîte, à 2 pt près', !!c && near(c.center, c.width / 2, 2), c);
      expect('éditeur : le bandeau plein montre son texte au milieu de sa boîte, à 2 pt près', !!b && near(b.center, b.width / 2, 2) && b.width > 70, b);
      expect('éditeur : `vert270` en haut, le texte est contre le bord gauche de sa boîte (marge de 7,2 pt)', !!tl && near(tl.textLeft, 7.2, 2), tl);
      expect('éditeur : `vert270` en bas, le texte est contre le bord droit de sa boîte (marge de 7,2 pt)', !!br && near(br.textRight, 7.2, 2), br);
      return result(bad);
    });

  // Un tableau ne dépasse jamais le bas de la page quand son cadre du fichier la tient : sa tolérance de 3 % (TABLE_FIT_SLACK) le faisait sortir de la diapositive de quelques points quand il y finit au ras.
  add('pptx_import_table_never_goes_below_the_page',
    'Un tableau qui finit au ras du bas de la page dans le fichier (y + hauteur = 540) et que l\'éditeur agrandit de moins de 3 % (une ligne en plus grands caractères) est réduit pour tenir dans la page : son bas est à 540 pt au plus, dans l\'éditeur, au lieu de 545',
    async (h) => {
      const filler = n => ({ h: 40, cells: [{ text: 'Ligne ' + n }, { text: String(n) }] });
      const rows = [{ h: 20, cells: [{ text: 'Titre', attrs: 'sz="1600" b="1"' }, { text: 'Total', attrs: 'sz="1600" b="1"' }] }, filler(1), filler(2), filler(3)];
      const r = await run1({ slides: [{ shapes: table({ x: 40, y: 400, cols: [300, 200], rows }) }] });
      const { bad, expect } = checker();
      const frame = slidesOf(r.html)[0].tableFrames[0];
      await inEditor(h, r);
      const zoom = EditorCore.layoutZoom(EditorCore.getEditor().view.dom);
      const tbl = document.querySelector('.tiptap .pp-free-frame table');
      const real = tbl.getBoundingClientRect().height / zoom * 0.75;
      const bottom = frame.y + 3.6 + real;
      expect('le tableau est réduit (sa ligne de titre de 16 pt ne tient pas dans les 20 pt du fichier)', r.report.some(item => item.key === 'shrunk'), r.report.map(item => item.key));
      expect('son bas, dans l\'éditeur, est à 540 pt au plus (0,6 pt de tolérance) : ' + bottom.toFixed(1), bottom <= 540.6, { y: frame.y, real, bottom });
      return result(bad);
    });

  // DÉBOGAGE TEMPORAIRE (23/11, à retirer avec `probe` de js/pptx-import.js) : le compte rendu porte les mesures d'un tableau (boîte du fichier, hauteur dans l'éditeur, bas) et celles des textes des diapositives 8, 9, 24, 26, 27 et 28.
  add('pptx_import_debug_probes_give_the_measures_of_tables_and_of_the_texts_of_the_watched_slides',
    'DÉBOGAGE TEMPORAIRE : `stats.probes` dit, pour un tableau, sa boîte du fichier, la page, sa hauteur dans l\'éditeur et son bas ; pour un texte de la diapositive 8, la boîte du fichier et celle du cadre, l\'ancrage, l\'ajustement (avec `fontScale`), les marges et la première ligne ; un texte d\'une autre diapositive n\'y est pas (à retirer avec le débogage)',
    async () => {
      const first = table({ x: 40, y: 100, cols: [200, 200], rows: [{ h: 30, cells: [{ text: 'A' }, { text: 'B' }] }] })
        + textBox(50, 200, 300, 80, para(run('Ailleurs')), { id: 4, name: 'Zone ignorée' });
      const watched = textBox(50, 60, 300, 80, para(run('Bonjour le monde', 'sz="1400"'), 'lvl="1" marL="342900" indent="-342900"'), { id: 3, name: 'Zone vue', body: 'anchor="ctr"', bodyXml: '<a:normAutofit fontScale="92500" lnSpcReduction="10000"/>' });
      const r = await run1({ slides: [{ shapes: first }].concat(Array.from({ length: 6 }, () => ({ shapes: '' })), [{ shapes: watched }]) });
      const { bad, expect } = checker();
      const probes = (r.stats && r.stats.probes) || [];
      const tableLine = probes.find(line => /^table "Tableau" slide 1 /.test(line)) || '';
      const textLine = probes.find(line => /^text "Zone vue" slide 8 /.test(line)) || '';
      expect('la ligne du tableau dit sa boîte du fichier, la page, sa hauteur naturelle et son bas', /file=\(40,100,400,30\) page=960(\.\d)?x540 natural=\d/.test(tableLine) && /bottom=\d/.test(tableLine) && / rows=1 cols=2$/.test(tableLine), tableLine);
      expect('la ligne du texte de la diapositive 8 dit l\'ancrage, l\'ajustement avec son fontScale, les marges (7,2 et 3,6), le niveau et le retrait', /anchor=ctr /.test(textLine) && /fit=normAutofit fontScale=92500 lnSpcReduction=10000 /.test(textLine) && / ins=7.2\/3.6\/7.2\/3.6 /.test(textLine) && /lvl=1 marL=342900 indent=-342900 measured=[\d.]+ room=[\d.]+ cap=[\d.]+ fitScale=[\d.]+ chars=\d+ paras=\d+$/.test(textLine) && /first="Bonjour le monde"/.test(textLine), textLine);
      expect('le texte de la diapositive 1 (non suivie) n\'a pas de ligne', !probes.some(line => /Zone ignorée/.test(line)), probes);
      return result(bad);
    });

  // Retour du fichier du 23/11 (diapositive 8) : un tableau de la hauteur de la page entière (de 8,4 à 405,5 pt sur 405,1) dont les lignes du fichier font toutes leur hauteur ; l'éditeur y ajoute la bordure de chaque ligne et
  // le tableau finit un point trop bas. Le texte réduit à 60 % n'y change rien (les lignes sont des hauteurs minimales) : ce sont les lignes qui se resserrent, le texte garde sa taille.
  add('pptx_import_table_as_tall_as_the_page_squeezes_its_rows_not_its_text',
    'Un tableau de 8 lignes de 50 pt qui finit au ras du bas de la page (y = 140, 540 pt) mesure 401 pt dans l\'éditeur (la bordure de chaque ligne) : ses lignes se resserrent de moins d\'un pour cent pour qu\'il tienne dans la page, son texte garde ses 12 pt (rien n\'est « réduit »)',
    async (h) => {
      const rows = Array.from({ length: 8 }, (_, i) => ({ h: 50, cells: [{ text: 'Ligne ' + (i + 1) }, { text: String(i) }] }));
      const r = await run1({ slides: [{ shapes: table({ x: 40, y: 140, cols: [300, 200], rows }) }] });
      const { bad, expect } = checker();
      const frame = slidesOf(r.html)[0].tableFrames[0];
      await inEditor(h, r);
      const zoom = EditorCore.layoutZoom(EditorCore.getEditor().view.dom);
      const tbl = document.querySelector('.tiptap .pp-free-frame table');
      const bottom = frame.y + 3.6 + tbl.getBoundingClientRect().height / zoom * 0.75;
      expect('le bas du tableau, dans l\'éditeur, est à 540 pt au plus (0,5 pt de tolérance) : ' + bottom.toFixed(1), bottom <= 540.5, { y: frame.y, bottom });
      expect('le texte garde ses 12 pt : rien n\'est réduit', !r.report.some(item => item.key === 'shrunk') && !/font-size: ([0-9]|1[01])(\.\d+)?pt/.test(frame.el.innerHTML), r.report.map(item => item.key));
      expect('chaque ligne a une hauteur de 50 pt moins un pour cent au plus', Array.from(tbl.querySelectorAll('tr')).every(tr => { const hpx = parseFloat(tr.getAttribute('data-row-height')); return hpx >= 66 && hpx <= 66.7; }), Array.from(tbl.querySelectorAll('tr')).map(tr => tr.getAttribute('data-row-height')));
      return result(bad);
    });

  // Retour du fichier du 23/11 (diapositive 28) : les points d'une liste de schéma SmartArt sont tous du niveau 2 du fichier (avec le même retrait) ; le premier se posait au niveau 1 de l'éditeur, le suivant, de ce même
  // niveau 2, était emboîté dessous (« Programmes » puis « 2026 » en retrait).
  add('pptx_import_list_whose_first_point_is_level_two_stays_flat',
    'Une liste dont le premier point est de niveau 2 et les suivants de ce même niveau est une liste à plat (quatre points dans un seul `ul`) ; un point de niveau 3 qui suit est emboîté sous le précédent, un point de niveau 2 qui revient est de nouveau à plat ; la liste d\'un texte de niveaux 1, 2, 1 reste inchangée (un sous-point emboîté)',
    async () => {
      const point = (text, level) => para(run(text, 'sz="1200"'), `lvl="${level}" marL="114300" indent="-114300"`, '<a:buChar char="•"/>');
      const r = await run1({
        slides: [{
          shapes: textBox(40, 40, 400, 300, point('Programmes', 1) + point('2026', 1) + point('2027', 1) + point('Détail', 2) + point('Trajectoire', 1), { id: 2 })
            + textBox(500, 40, 400, 300, point('Premier', 0) + point('Sous-point', 1) + point('Deuxième', 0), { id: 3 }),
        }],
      });
      const { bad, expect } = checker();
      const [flat, ordinary] = slidesOf(r.html)[0].frames;
      const shapeOf = (frame) => Array.from(frame.el.querySelectorAll('.pp-free-frame-content > ul > li')).map(li => li.firstElementChild.textContent + (li.querySelector(':scope > ul') ? '{' + Array.from(li.querySelectorAll(':scope > ul > li')).map(sub => sub.textContent).join('|') + '}' : '')).join(' ; ');
      expect('une seule liste de quatre points : Programmes ; 2026 ; 2027{Détail} ; Trajectoire', shapeOf(flat) === 'Programmes ; 2026 ; 2027{Détail} ; Trajectoire', shapeOf(flat));
      expect('niveaux 1, 2, 1 : Premier{Sous-point} ; Deuxième', shapeOf(ordinary) === 'Premier{Sous-point} ; Deuxième', shapeOf(ordinary));
      return result(bad);
    });

  // Le texte d'un bandeau tourné de 270 degrés dont la marge de droite est de 41,7 pt (le texte est loin du bout du bandeau) : le cadre prend la place du texte, et son milieu est décalé du milieu de la boîte dans
  // les axes de la boîte (ici le long du bandeau, vers le bas), non de côté : le texte glissait sur la gauche et touchait le bord de la diapositive.
  add('pptx_import_turned_box_with_an_inset_slides_along_its_own_axis',
    'Une zone de texte de 250 x 47,2 pt tournée de 270 degrés (texte de bandeau) dont la marge de droite est de 41,7 pt : le cadre est large de 222,7 pt et son milieu est à 20,85 pt SOUS celui de la boîte (le long du bandeau), à la même abscisse ; sans rotation, le même cadre est décalé de 20,85 pt vers la gauche',
    async () => {
      const text = para(run('AXE ECOSYSTEME', 'sz="1400" b="1"'));
      const body = 'lIns="0" tIns="0" rIns="529590" bIns="0"';
      const r = await run1({
        slides: [{
          shapes: textBox(100, 100, 250, 47.2, text, { id: 2, body, xf: 'rot="16200000"' }) + textBox(100, 300, 250, 47.2, text, { id: 3, body }),
        }],
      });
      const { bad, expect } = checker();
      const [turned, flat] = slidesOf(r.html)[0].frames;
      const center = f => [f.x + f.w / 2, f.y + f.h / 2];
      expect('tourné : large de 222,7 pt, haut de 54,4 pt (la boîte, ses marges, celles du cadre)', near(turned.w, 222.7, 0.3) && near(turned.h, 54.4, 0.3), turned);
      expect('tourné : le milieu est à (225 ; 144,45) : même abscisse que celui de la boîte, 20,85 pt plus bas', near(center(turned)[0], 225, 0.3) && near(center(turned)[1], 123.6 + 20.85, 0.3), center(turned));
      expect('sans rotation : le cadre commence 7,2 pt avant le bord gauche de la boîte (x = 92,8) et finit 34,5 pt avant son bord droit : son milieu est à 20,85 pt à gauche de celui de la boîte', near(flat.x, 92.8, 0.3) && near(center(flat)[0], 225 - 20.85, 0.3), flat);
      return result(bad);
    });

  // Une case de schéma à fond dont le texte commence 41,7 pt sous son haut (marge haute du fichier) : l'éditeur n'a qu'une marge par forme, le texte démarrait collé en haut de la case. Elle devient deux cadres : la forme (fond, sans
  // texte) puis le texte (sans fond), posé là où les marges du fichier le mettent. Une case aux marges ordinaires reste UN seul cadre.
  add('pptx_import_filled_box_with_a_deep_top_inset_is_a_shape_and_a_text_frame',
    'Un rectangle bleu de 235,2 x 250 pt à 100 / 100 dont la marge haute est de 41,7 pt et le texte en haut : deux cadres, d\'abord le rectangle bleu sans texte (même boîte), puis le texte sans fond dont le haut est à 41,7 - 3,6 pt sous celui de la case ; un rectangle aux marges ordinaires reste un seul cadre à fond',
    async () => {
      const text = para(run('Titre de la case', 'sz="1400"'));
      const r = await run1({
        slides: [{
          shapes: sp({ id: 2, x: 100, y: 100, w: 235.2, h: 250, fill: solid('0070C0'), body: 'lIns="120650" tIns="529590" rIns="120650" bIns="120650"', text })
            + sp({ id: 3, x: 400, y: 100, w: 235.2, h: 120, fill: solid('0070C0'), text }),
        }],
      });
      const { bad, expect } = checker();
      const frames = slidesOf(r.html)[0].frames;
      expect('trois cadres : la forme et le texte de la grande case, la petite case en un seul', frames.length === 3, frames.map(f => [f.shape, f.fill, f.text]));
      const [back, front, small] = frames;
      expect('la forme : un rectangle bleu à la boîte du fichier, sans texte', back.shape === 'rect' && back.fill === '#0070c0' && back.text === '' && near(back.x, 100, 0.3) && near(back.y, 100, 0.3) && near(back.w, 235.2, 0.3) && near(back.h, 250, 0.3), back);
      expect('le texte : sans fond ni forme, « Titre de la case », son haut à 38,1 pt sous celui de la case (41,7 - 3,6) et au moins', front.shape === '' && front.fill === '' && /Titre de la case/.test(front.text) && front.y >= 100 + 38.1 - 0.3 && front.y <= 100 + 38.1 + 8, front);
      expect('le texte reste dans la case : son bas ne dépasse pas celui de la case', front.y + front.h <= 350.3 && front.x >= 100 - 0.3 && front.x + front.w <= 335.5, front);
      expect('la petite case aux marges ordinaires : UN cadre, fond bleu et texte', small.fill === '#0070c0' && /Titre de la case/.test(small.text), small);
      return result(bad);
    });

  // Un graphique de PowerPoint : le dessin n'est pas celui de l'import (c'est Grist BI) ; le graphique est repris à sa place en un cadre avec son titre, son genre et le tableau de ses chiffres, et son modèle (celui de
  // extensions/graphique/chart-office.js) va dans `stats.charts` et au pied du compte rendu. Un graphique dont la partie manque reste « non repris ».
  add('pptx_import_chart_becomes_a_frame_with_its_figures_and_a_model_for_grist_bi',
    'Un graphique en barres de 2 séries (Ventes en bleu, Coûts) sur 3 catégories, titré « Résultats », à 60 / 80 : un cadre à sa place avec le titre, « Barres », et un tableau de 3 lignes et 3 colonnes aux chiffres du fichier ; le modèle { kind bar, categories, series avec nom, couleur, valeurs } est dans les statistiques ; le rapport dit « remplacé par un cadre avec ses chiffres » et non « non repris » ; un graphique sans partie lisible reste non repris',
    async (h) => {
      const chartXml = chartPartXml();
      const frameOf = (id, rid, x, y) => `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Graphique ${id}"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>${xfrm(x, y, 400, 250, '', 'p:xfrm')}<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="${rid}"/></a:graphicData></a:graphic></p:graphicFrame>`;
      const r = await run1({
        parts: { 'ppt/charts/chart1.xml': chartXml },
        slides: [{ rels: [{ id: 'rId5', type: 'chart', target: '../charts/chart1.xml' }], shapes: frameOf(30, 'rId5', 60, 80) + frameOf(31, 'rId9', 60, 340) }],
      });
      const { bad, expect } = checker();
      const slide = slidesOf(r.html)[0];
      expect('un seul cadre (celui du graphique lisible : le deuxième graphique, sans partie, n\'en a pas), avec un tableau de 4 lignes (titres + 3 catégories) et 3 colonnes', slide.frames.length === 1 && !!slide.frames[0].el.querySelector('table') && slide.frames[0].el.querySelectorAll('tr').length === 4 && slide.frames[0].el.querySelectorAll('tr')[1].children.length === 3, slide.frames.map(f => f.text));
      const f = slide.frames[0];
      expect('à sa place : x et y du graphique reculés des marges du cadre', near(f.x, 60 - 7.2, 0.5) && near(f.y, 80 - 3.6, 0.5), [f.x, f.y]);
      expect('le titre « Résultats », le genre « Barres », 2 séries et 3 catégories', /Résultats/.test(f.text) && /Barres/.test(f.text) && /2 séries/.test(f.text) && /3 catégories/.test(f.text), f.text);
      expect('les chiffres du fichier : 12, 18,5, 9 et 7, 10, 4 ; les noms Ventes et Coûts', /Ventes/.test(f.text) && /Coûts/.test(f.text) && /18,5/.test(f.text) && /T3/.test(f.text), f.text);
      expect('les statistiques : un modèle, kind bar, trois catégories, deux séries, la couleur de la première', r.stats.charts && r.stats.charts.length === 1 && r.stats.charts[0].kind === 'bar' && r.stats.charts[0].categories.join() === 'T1,T2,T3' && r.stats.charts[0].series.length === 2 && r.stats.charts[0].series[0].color === '#0070c0' && r.stats.charts[0].series[1].values.join() === '7,10,4' && r.stats.charts[0].title === 'Résultats' && r.stats.charts[0].slide === 1, r.stats.charts);
      const written = slidesOf(await inEditor(h, r))[0];
      expect('l\'éditeur garde le cadre : le titre, le tableau de 4 lignes et les chiffres', written.frames.length === 1 && /Résultats/.test(written.frames[0].text) && written.frames[0].el.querySelectorAll('tr').length === 4 && /18,5/.test(written.frames[0].text), written.frames.map(f => f.text));
      const keys = r.report.map(entry => entry.key);
      expect('le rapport : un graphique remplacé, un graphique non repris (partie manquante)', keys.includes('chartTables') && keys.includes('charts') && r.report.find(entry => entry.key === 'chartTables').n === 1 && r.report.find(entry => entry.key === 'charts').n === 1, keys);
      return result(bad);
    });

  // Retour du fichier du 23/11 (diapositive 8) : un tableau en Arial sous un thème en Calibri était mesuré 2 pt trop bas par ligne repliée : l'éditeur écrit le texte dans la police du corps du thème (la police de la ligne autour
  // des séries de caractères d'une autre police), que l'hôte de mesure de l'import n'avait pas. Un tableau de la hauteur de la page sortait alors de la page. La hauteur mesurée est celle que l'éditeur dessine.
  add('pptx_import_table_height_measured_by_the_import_is_the_one_the_editor_draws',
    'Un tableau de lignes repliées (Arial gras 14 pt) sous le thème Calibri du fichier : la hauteur que l\'import lui donne (celle de son cadre moins les marges) est celle du tableau dessiné par l\'éditeur, à un demi-point près',
    async (h) => {
      const bold = t => para(run(t, 'sz="1400" b="1"', '<a:latin typeface="Arial"/>'), 'algn="ctr"');
      const longs = ['Boîte à outils « Innovation & Partenariats Industriels » pour les chercheurs', 'Besoin de clarifier les besoins par les publics cibles. Préalable : structurer l\'offre des UR à partir des PTI et identifier les compétences', 'Séminaire Personnel Administratif', 'Nécessité de clarifier le public cible afin d\'adapter le format des rencontres.'];
      const rows = Array.from({ length: 6 }, (_, i) => ({ h: 40, cells: [{ paras: bold('UB') }, { paras: bold(longs[i % 4]) }, { paras: bold(longs[(i + 1) % 4]) }, { paras: bold('oui') }] }));
      await h.resetEditor();
      const r = await run1({ size: [960, 540], slides: [{ shapes: table({ x: 40, y: 20, cols: [80, 260, 360, 100], rows }) }] });
      const { bad, expect } = checker();
      const frame = slidesOf(r.html)[0].tableFrames[0];
      await inEditor(h, r);
      const zoom = EditorCore.layoutZoom(EditorCore.getEditor().view.dom);
      const real = document.querySelector('.tiptap .pp-free-frame table').getBoundingClientRect().height / zoom * 0.75;
      expect('la hauteur du tableau mesurée par l\'import (' + (frame.h - 7.2).toFixed(2) + ' pt) est celle de l\'éditeur (' + real.toFixed(2) + ' pt), à 0,5 pt près', Math.abs(frame.h - 7.2 - real) <= 0.5, { frame: frame.h - 7.2, real });
      return result(bad);
    });

  // Les mêmes briques pour le test à la vraie souris (dev-tests/verify-pptx-import-mouse.mjs) : il charge ce fichier dans la page et y fabrique ses fichiers .pptx, sans fichier binaire dans le dépôt.
  window.PptxFixtures = { pptx, sp, textBox, cxn, pic, grp, table, png, TWO_TONE, para, run, solid, scheme, ln, xfrm, emu, IMAGE_REL, CLR_MAP, BG1, ownBg, everyKindOfObject, everyKindOfLoss };
  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.pptxImport = cases;
})();
