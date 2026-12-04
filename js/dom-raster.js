// L'image d'une partie de la page déjà mise en page (consigne GFS 123, « Image PNG » : une page du document, à la taille de la page du modèle, SANS fond). Le navigateur ne sait pas dessiner une page HTML
// dans une image : on la lui donne dans un SVG (un `foreignObject` qui porte la page), qu'il sait peindre, puis on la recopie dans un canevas pour en faire un PNG. Même technique que l'image d'une diapositive
// (extensions/diapositives/slide-raster.js, que ce fichier ne remplace pas : l'extension se livre à part), pour d'autres besoins : l'élément n'est pas une miniature à part mais un morceau de la Lecture (`root`,
// posée dans le conteneur caché de js/print-export.js), dont une FENÊTRE se montre (`clip`), à l'échelle voulue, sur un fond transparent.
//
//   DomRaster.toBlob(root, { width, height, clip, place, scale }) -> Promise<Blob>
//     `root` : l'élément mis en page (attaché à la page, jamais `display: none` : on lit sa mise en page et son style calculé). `width` x `height` : la taille de l'image en pixels de mise en page ;
//     `clip` : la part de `root` qu'elle montre, `{ left, top, width, height }` dans le repère de `root` ; `place` : où cette part tombe dans l'image, `{ left, top }` (0, 0 par défaut) ;
//     `scale` : la définition (1 par défaut : une page de 1080 px donne 1080 px). Rend l'image PNG, au fond transparent, ou rejette quand le navigateur ne sait pas la peindre.
//
//  - Le SVG ne reprend AUCUNE feuille de style : l'app tourne dans le cadre isolé de GFS (sans `allow-same-origin`), où les règles des feuilles ne se lisent pas. Chaque élément porte donc son style CALCULÉ, en ligne,
//    précédé de `all: unset` (aucun style du navigateur ne s'y ajoute) : seul ce qui diffère de la valeur initiale (ou de celle du parent, pour une propriété héritée) est écrit. Les calques `::before` et `::after`
//    deviennent de vrais éléments, au même rang d'empilement.
//  - Seuls les éléments qui touchent la fenêtre sont copiés en entier : une page d'un document de trente pages ne recopie pas le contenu des vingt-neuf autres. Un bloc qui n'y touche pas reste pourtant là en
//    FANTÔME (sa boîte seule : mêmes mesures, mêmes marges, rien dedans) : le retirer ferait remonter ses voisins, et la page montrerait le début du document au lieu de sa propre part. Un élément hors du flux
//    (`position: absolute` ou `fixed`) ou qui ne se voit pas (`display: none`) qui n'y touche pas est simplement laissé de côté ; une ligne de texte, un tableau, un élément en ligne restent entiers (leur boîte dépend
//    de leur contenu).
//  - Une image du document passe en `data:` (le SVG, peint comme une image, n'ouvre aucune adresse : une image `blob:` y resterait vide) ; celle qu'on ne peut pas lire laisse sa place vide, sans cadre cassé.
//  - Les polices : celles du système se retrouvent seules ; Roboto (en data: dans css/roboto-fonts.css) est relue de son adresse et recopiée dans le SVG si la page l'emploie. Illisible, la police retombe sur une
//    police sans empattement du système : rien ne casse.
//  - Rien ne sort du navigateur : le SVG est un data: sans script.
const DomRaster = (function () {
  const XHTML = 'http://www.w3.org/1999/xhtml';
  const FONT_SHEET = /roboto-fonts\.css/;
  // Un élément qui touche la fenêtre à moins de ce nombre de pixels près est gardé (arrondis des rectangles, ombres qui débordent de peu).
  const SLACK_PX = 4;
  // Un pixel transparent : ce que devient une image qu'on ne peut pas lire (elle garde sa place).
  const BLANK_IMAGE = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

  // Les propriétés qui se transmettent au contenu : elles ne s'écrivent que si elles diffèrent de celles du parent (sinon `all: unset` les hérite). Une propriété héritée absente de cette liste est
  // simplement écrite sur chaque élément qui la change de sa valeur initiale : plus long, jamais faux.
  const INHERITED = new Set(('color direction font font-family font-feature-settings font-kerning font-optical-sizing font-size font-size-adjust font-stretch font-style font-variant font-variant-caps '
    + 'font-variant-east-asian font-variant-ligatures font-variant-numeric font-variant-position font-variation-settings font-weight hyphens letter-spacing line-break line-height list-style-image '
    + 'list-style-position list-style-type overflow-wrap tab-size text-align text-align-last text-indent text-justify text-shadow text-transform text-wrap text-underline-offset text-underline-position '
    + 'text-rendering white-space white-space-collapse word-break word-spacing word-wrap writing-mode text-orientation visibility quotes border-collapse border-spacing empty-cells caption-side').split(' '));
  // Ce qui ne se voit pas sur une image, ou que les propriétés d'écriture physiques redisent (les propriétés logiques : `inline-size`, `margin-inline-start`...), ou que le SVG ne peut pas porter.
  const SKIPPED = /^(animation|transition|scroll|overscroll|contain|container|view-timeline|view-transition|anchor|position-|will-change$|cursor$|pointer-events$|user-select$|touch-action$|resize$|caret|content-visibility$|interactivity|app-region|field-sizing|nav-|speak|offset|page|break-|orphans$|widows$|column-rule|text-box|math-|ruby-)|(^|-)(inline|block)(-|$)|^(margin|padding|border|inset|overflow)-(start|end)|^border-(start|end)|^-webkit-(?!text-fill|text-stroke|background-clip|line-clamp|box-orient|box-reflect|mask)/;
  const SIDES = ['top', 'right', 'bottom', 'left'];

  let initialCache = null;
  // Les valeurs initiales de chaque propriété, lues sur un élément « en ligne » (ses mesures restent `auto`) dont tout est remis à zéro.
  function initialValues() {
    if (initialCache) return initialCache;
    const wrap = document.createElement('div');
    wrap.style.cssText = 'position: fixed; left: -9999px; top: 0; width: 10px;';
    const probe = document.createElement('span');
    probe.style.cssText = 'all: initial';
    wrap.appendChild(probe);
    document.body.appendChild(wrap);
    const style = getComputedStyle(probe);
    initialCache = new Map();
    for (let i = 0; i < style.length; i++) initialCache.set(style[i], style.getPropertyValue(style[i]));
    wrap.remove();
    return initialCache;
  }

  // Le style en ligne qui redonne `style` (le style calculé d'un élément ou d'un de ses calques) à un élément dont tout est remis à zéro, sous un parent qui porte déjà `parent`.
  function declarations(style, parent) {
    const initial = initialValues();
    const out = ['all:unset'];
    const none = {};
    SIDES.forEach((side) => {
      none['border-' + side] = /^(none|hidden)$/.test(style.getPropertyValue('border-' + side + '-style'));
    });
    const noLine = style.getPropertyValue('text-decoration-line') === 'none';
    const noOutline = /^(none|hidden)$/.test(style.getPropertyValue('outline-style'));
    const flat = style.getPropertyValue('transform') === 'none';
    for (let i = 0; i < style.length; i++) {
      const name = style[i];
      if (SKIPPED.test(name)) continue;
      const side = /^border-(top|right|bottom|left)-(color|width|style)$/.exec(name);
      if (side && none['border-' + side[1]]) continue;
      if (noLine && /^text-decoration-(?!line$)/.test(name)) continue;
      if (noOutline && /^outline-/.test(name)) continue;
      if (flat && (name === 'transform-origin' || name === 'perspective-origin')) continue;
      const value = style.getPropertyValue(name);
      if (INHERITED.has(name)) { if (value === (parent ? parent.getPropertyValue(name) : initial.get(name))) continue; }
      else if (value === initial.get(name)) continue;
      out.push(name + ':' + value);
    }
    return out.join(';');
  }

  // Le texte d'un calque (`content: "..."`) : la chaîne entre guillemets, sinon rien (un calque de fond a `content: ""`).
  function contentOf(value) {
    const found = /^"((?:[^"\\]|\\.)*)"$/.exec(value);
    return found ? found[1].replace(/\\(.)/g, '$1') : '';
  }

  // L'image d'un <img> en `data:` : celle qui l'est déjà, telle quelle ; une image `blob:` (celle qu'on vient de coller) recopiée par un canevas, en PNG (sans perte, la transparence reste) ; toute autre (d'un autre
  // site, illisible, pas encore chargée) laisse sa place vide.
  function imageSource(img) {
    const src = img.currentSrc || img.getAttribute('src') || '';
    if (/^data:image\//i.test(src)) return src;
    if (/^blob:/i.test(src) && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        canvas.getContext('2d').drawImage(img, 0, 0);
        return canvas.toDataURL('image/png');
      } catch (e) { return BLANK_IMAGE; }
    }
    return BLANK_IMAGE;
  }

  // Le rectangle (dans la page) que la copie montre, élargi de `SLACK_PX` : un élément qui n'y touche pas n'est pas recopié. Un élément sans taille (un saut de ligne, un espaceur, un bloc `display: contents`)
  // ne se juge pas : il est gardé, ses enfants se jugent chacun.
  // Ce que l'élément déborde de sa boîte (un enfant positionné, un texte qui dépasse) compte avec elle : sa part qui déborde peut tomber dans la fenêtre.
  function touches(source, region) {
    const box = source.getBoundingClientRect();
    if (box.width === 0 && box.height === 0) return true;
    const right = box.left + Math.max(box.width, source.scrollWidth || 0);
    const bottom = box.top + Math.max(box.height, source.scrollHeight || 0);
    return !(bottom < region.top - SLACK_PX || box.top > region.bottom + SLACK_PX || right < region.left - SLACK_PX || box.left > region.right + SLACK_PX);
  }

  // Ce qu'on fait d'un élément qui ne touche pas la fenêtre : 'drop' (hors du flux : rien ne s'en trouve décalé), 'ghost' (un bloc : sa boîte reste, vide, pour que ses voisins gardent leur place) ou 'keep' (un
  // élément en ligne, une cellule ou un tableau : sa boîte dépend de son contenu, il reste entier).
  function outsideKind(style) {
    if (style.position === 'absolute' || style.position === 'fixed') return 'drop';
    return /^(block|flex|grid|flow-root|list-item)$/.test(style.display) ? 'ghost' : 'keep';
  }

  // Le fantôme d'un bloc : un <div> qui porte le style calculé du bloc (donc ses mesures, ses marges, sa place dans une grille ou une ligne souple) et rien dedans.
  function ghost(style, parentStyle) {
    const box = document.createElementNS(XHTML, 'div');
    box.setAttribute('style', declarations(style, parentStyle));
    return box;
  }

  // La copie de `source` dont chaque élément porte son style calculé, calques compris. `context.pace` : la pause à attendre entre deux éléments (la page garde la main) ; `context.region` : la fenêtre, dans le repère
  // de la page ; `context.families` : les polices que la copie emploie, que `toBlob` embarque.
  async function inline(source, parentStyle, context, ownStyle) {
    await context.pace();
    const copy = source.cloneNode(false);
    if (source.nodeType !== Node.ELEMENT_NODE) return copy;
    const style = ownStyle || getComputedStyle(source);
    context.families.add(style.fontFamily);
    copy.removeAttribute('style');
    copy.removeAttribute('class');
    copy.removeAttribute('contenteditable');
    copy.setAttribute('style', declarations(style, parentStyle));
    if (source.localName === 'img') {
      ['srcset', 'sizes', 'loading', 'decoding', 'crossorigin'].forEach(name => copy.removeAttribute(name));
      copy.setAttribute('src', imageSource(source));
    }
    const layer = (which) => {
      const own = getComputedStyle(source, which);
      if (own.content === 'none' || own.content === 'normal' || own.display === 'none') return null;
      const span = document.createElementNS(XHTML, 'span');
      span.setAttribute('style', declarations(own, style));
      context.families.add(own.fontFamily);
      const text = contentOf(own.content);
      if (text) span.textContent = text;
      return span;
    };
    const before = layer('::before');
    if (before) copy.appendChild(before);
    for (const child of Array.from(source.childNodes)) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        if (/^(script|style|template|link|meta|noscript)$/i.test(child.localName)) continue;
        const childStyle = getComputedStyle(child);
        if (childStyle.display === 'none') continue;
        if (context.region && !touches(child, context.region)) {
          const kind = outsideKind(childStyle);
          if (kind === 'drop') continue;
          if (kind === 'ghost') { copy.appendChild(ghost(childStyle, style)); continue; }
          // Un élément qui reste entier ne se taille pas à l'intérieur : ses enfants dépendent les uns des autres.
          copy.appendChild(await inline(child, style, Object.assign({}, context, { region: null }), childStyle));
          continue;
        }
        copy.appendChild(await inline(child, style, context, childStyle));
      } else if (child.nodeType === Node.TEXT_NODE) {
        // Un SVG est du XML : un caractère de commande n'y est pas permis.
        copy.appendChild(document.createTextNode(child.nodeValue.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')));
      }
    }
    const after = layer('::after');
    if (after) copy.appendChild(after);
    return copy;
  }

  // Les `@font-face` de la feuille de Roboto, lue une fois ([] si elle ne vient pas) : { family, text }.
  let facesLoading = null;
  function loadFaces() {
    if (facesLoading) return facesLoading;
    const sheet = Array.from(document.styleSheets).find(item => item.href && FONT_SHEET.test(item.href));
    facesLoading = !sheet ? Promise.resolve([]) : fetch(sheet.href).then(response => (response.ok ? response.text() : '')).catch(() => '').then((css) => {
      const faces = (css.match(/@font-face\s*\{[^}]*\}/g) || []).map((text) => {
        const family = /font-family\s*:\s*["']?([^;"']+)/i.exec(text);
        return { family: family ? family[1].trim().toLowerCase() : '', text };
      });
      if (!faces.length) facesLoading = null;     // illisible aujourd'hui : on réessaie à la prochaine image
      return faces;
    });
    return facesLoading;
  }
  // Les noms de famille que ces piles de polices (`font-family` de chaque élément copié) citent, en minuscules.
  function familyNames(stacks) {
    const names = new Set();
    stacks.forEach(stack => String(stack).split(',').forEach(name => names.add(name.trim().replace(/^["']|["']$/g, '').toLowerCase())));
    return names;
  }

  const loadImage = url => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image illisible'));
    img.src = url;
  });

  // Une pause à attendre entre deux pas : rien tant que la tranche en cours est courte, puis la main rendue à la page (js/work-pacer.js) ; sans WorkPacer, aucune.
  const pacer = () => (typeof WorkPacer !== 'undefined' ? WorkPacer.create({ sliceMs: 20, paintMs: 250 }) : async () => {});

  // Une mesure en pixels de mise en page, au millième près (la fenêtre d'une page peut tomber entre deux pixels : 285,8 mm font 1080,19 px).
  const num = value => String(Math.round(value * 1000) / 1000);
  const px = value => num(value) + 'px';
  const frame = parts => 'all:unset;display:block;position:absolute;overflow:hidden;' + parts;

  async function toBlob(root, options) {
    const o = options || {};
    const width = Number(o.width);
    const height = Number(o.height);
    const clip = o.clip || { left: 0, top: 0, width, height };
    const place = o.place || { left: 0, top: 0 };
    const scale = o.scale > 0 ? o.scale : 1;
    if (!(width > 0 && height > 0)) throw new Error('image sans taille');
    const pace = pacer();
    const at = root.getBoundingClientRect();
    const region = { left: at.left + clip.left, top: at.top + clip.top, right: at.left + clip.left + clip.width, bottom: at.top + clip.top + clip.height };
    const context = { pace, region, families: new Set() };
    const holder = document.createElementNS(XHTML, 'div');
    holder.setAttribute('xmlns', XHTML);
    // La langue de la page : les césures (`hyphens: auto`) et les guillemets la suivent, et la copie ne porte plus l'élément qui la disait (les lignes ne couperaient plus comme dans la Lecture).
    holder.setAttribute('lang', document.documentElement.lang || 'fr');
    holder.setAttribute('style', 'all:unset;display:block;position:relative;overflow:hidden;width:' + px(width) + ';height:' + px(height) + ';');
    const view = document.createElementNS(XHTML, 'div');
    view.setAttribute('style', frame('left:' + px(place.left) + ';top:' + px(place.top) + ';width:' + px(clip.width) + ';height:' + px(clip.height) + ';'));
    const shift = document.createElementNS(XHTML, 'div');
    shift.setAttribute('style', 'all:unset;display:block;position:absolute;left:' + px(-clip.left) + ';top:' + px(-clip.top) + ';');
    shift.appendChild(await inline(root, null, context));
    view.appendChild(shift);
    holder.appendChild(view);
    const wanted = familyNames(context.families);
    const faces = (await loadFaces()).filter(face => wanted.has(face.family)).map(face => face.text).join('\n');
    await pace();
    const body = new XMLSerializer().serializeToString(holder);
    await pace();
    const outW = Math.max(1, Math.round(width * scale));
    const outH = Math.max(1, Math.round(height * scale));
    const style = faces ? '<style xmlns="' + XHTML + '"><![CDATA[' + faces.replace(/\]\]>/g, ']]]]><![CDATA[>') + ']]></style>' : '';
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + outW + '" height="' + outH + '" viewBox="0 0 ' + num(width) + ' ' + num(height) + '">'
      + '<foreignObject x="0" y="0" width="' + num(width) + '" height="' + num(height) + '">' + style + body + '</foreignObject></svg>';
    await pace();
    const img = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
    await pace();
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    canvas.getContext('2d').drawImage(img, 0, 0, outW, outH);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('canevas illisible');
    return blob;
  }

  return { toBlob };
})();
