// Suite "bulletFormat" - « Puce… » (demande d'Antoine du 24/10 : « tu peux lancer les points 9 et 10 », chantier 9 « caractères et puces », lot 9d de « Import PowerPoint sans perte » ; js/bullet-format.js).
// Le signe de la puce d'une liste à puces (`bulletChar`, un attribut de la liste comme son style). Quatre parties :
//  1) le RÉGLAGE : l'aller-retour HTML (`data-bullet-char` et la variable CSS), les signes refusés (guillemet, espace, plusieurs caractères...), la commande en un seul Annuler, la liste du curseur, un bouton de style qui retire le signe ;
//  2) les SORTIES : l'éditeur et la Lecture (le `::marker` montre le signe), le PDF (relu par pdf.js : le signe est écrit, même hors de la police du texte), le Word (numbering.xml), le PowerPoint (`a:buChar`), le HTML et le texte des courriels ;
//  3) l'IMPORT PowerPoint, qui écrit ce réglage (dev-tests/scenarios-pptx-import.js) et l'aller-retour avec l'export.
// La vraie souris et le vrai clavier à 700x400 (clair, sombre, anglais) sont dans dev-tests/verify-bullet-format-mouse.mjs (groupe Node "bulletFormatMouse").
(function () {
  const cases = [];
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const ed = () => EditorCore.getEditor();
  const NO_HF = { header: '', footer: '' };

  async function setDoc(h, html) {
    await h.resetEditor();
    Editor.setHTML(html);
    await sleep(150);
  }
  const written = () => Editor.getHTML().replace(/<p><\/p>$/, '');
  function wordRange(word) {
    let found = null;
    ed().state.doc.descendants((node, pos) => {
      if (found || !node.isText) return;
      const i = node.text.indexOf(word);
      if (i !== -1) found = { from: pos + i, to: pos + i + word.length };
    });
    return found;
  }
  async function cursorIn(word) {
    ed().commands.setTextSelection(wordRange(word).from + 1);
    await sleep(80);
  }
  // Le signe de la liste qui porte le mot, tel que l'éditeur le garde : le caractère, ou « - » pour le style de la liste.
  function charOf(word) {
    let out = null;
    const range = wordRange(word);
    const $pos = ed().state.doc.resolve(range.from);
    for (let depth = $pos.depth; depth > 0; depth--) {
      if ($pos.node(depth).type.name === 'bulletList') { out = $pos.node(depth).attrs.bulletChar || '-'; break; }
    }
    return out;
  }
  const markerContent = word => {
    const li = Array.from(document.querySelectorAll('#editor-container .tiptap li')).find(item => item.textContent.indexOf(word) !== -1);
    return li ? getComputedStyle(li, '::marker').content : null;
  };

  cases.push({
    id: 'bulletformat_html_round_trip_and_refused_signs',
    description: 'Le signe d\'une liste fait l\'aller-retour du HTML (`data-bullet-char` et la variable CSS que lit le `::marker`) ; le rond d\'origine, un guillemet, une barre oblique inverse, une espace, plusieurs caractères et un caractère de commande ne sont pas des réglages ; un emoji compte pour un seul caractère ; sans réglage, le HTML ne change pas',
    run: async (h) => {
      const lists = ['➢', '•', '"', '\\', ' ', 'ab', '\u0007', '👍', '–'].map((char, i) => '<ul data-bullet-char="' + char.replace(/"/g, '&quot;') + '"><li><p>L' + i + '</p></li></ul>').join('') + '<ul><li><p>Lplain</p></li></ul>';
      await setDoc(h, lists);
      const got = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => charOf('L' + i));
      const plain = charOf('Lplain');
      const html = written();
      await setDoc(h, html);
      const again = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => charOf('L' + i));
      const pass = JSON.stringify(got) === JSON.stringify(['➢', '-', '-', '-', '-', '-', '-', '👍', '–']) && plain === '-' && JSON.stringify(got) === JSON.stringify(again)
        && /<ul data-bullet-char="➢" style="--pp-bullet-char: '➢ ';?">/.test(html) && /<ul><li><p>Lplain<\/p><\/li><\/ul>/.test(html) && !/data-bullet-char="•"/.test(html);
      return { pass, notes: JSON.stringify({ got, plain, again, html }) };
    },
  });

  cases.push({
    id: 'bulletformat_apply_one_undo_nearest_list_and_style_buttons_reset',
    description: 'BulletFormat.apply pose le signe sur la liste la plus proche du curseur (la sous-liste, pas sa mère) en UNE transaction (un Annuler le défait, un Rétablir le remet) ; hors d\'une liste à puces (un paragraphe, une ligne numérotée) la liste à puces est posée avec le signe (la ligne numérotée change seule) ; éditeur en lecture seule : rien ne change et la fonction rend faux ; un bouton de style de la liste (disque, cercle, carré) retire le signe ; une liste à puces non modifiable refuse',
    run: async (h) => {
      await setDoc(h, '<ul><li><p>Mere</p><ul><li><p>Fille</p></li></ul></li></ul><ol><li><p>Numero</p></li></ol><p>Libre</p>');
      const out = {};
      await cursorIn('Fille');
      const depth = () => { let n = 0; while (ed().can().undo() && n < 40) { ed().commands.undo(); n++; } for (let i = 0; i < n; i++) ed().commands.redo(); return n; };
      const before = depth();
      out.applied = BulletFormat.apply(ed(), '➢');
      await sleep(80);
      out.child = charOf('Fille');
      out.parent = charOf('Mere');
      out.steps = depth() - before;
      ed().commands.undo(); await sleep(50);
      out.undone = charOf('Fille');
      ed().commands.redo(); await sleep(50);
      out.redone = charOf('Fille');
      // Hors d'une liste à puces (demande du 11/12) : la ligne numérotée prend la puce pour elle seule, le paragraphe devient une liste à puces, chacun avec le signe choisi.
      await cursorIn('Numero');
      out.inOrdered = BulletFormat.apply(ed(), '✓');
      await sleep(80);
      out.orderedNow = charOf('Numero');
      out.olGone = !/<ol/.test(written());
      await cursorIn('Libre');
      out.inParagraph = BulletFormat.apply(ed(), '✓');
      await sleep(80);
      out.paragraphNow = charOf('Libre');
      await cursorIn('Fille');
      await h.clickButton('v2-btn-bullet-square');
      await sleep(100);
      out.afterStyle = charOf('Fille');
      out.styleKept = /data-bullet-style="square"/.test(written());
      BulletFormat.apply(ed(), '◆');
      await sleep(60);
      out.again = charOf('Fille');
      BulletFormat.apply(ed(), null);
      await sleep(60);
      out.cleared = charOf('Fille');
      ed().setEditable(false);
      out.readOnly = BulletFormat.apply(ed(), '✓');
      ed().setEditable(true);
      const pass = out.applied === true && out.child === '➢' && out.parent === '-' && out.steps === 1 && out.undone === '-' && out.redone === '➢'
        && out.inOrdered === true && out.orderedNow === '✓' && out.olGone && out.inParagraph === true && out.paragraphNow === '✓' && out.afterStyle === '-' && out.styleKept && out.again === '◆' && out.cleared === '-' && out.readOnly === false;
      return { pass, notes: JSON.stringify(out) };
    },
  });

  cases.push({
    id: 'bulletformat_the_marker_shows_the_sign_in_the_editor_and_the_reader',
    description: 'Le `::marker` du point montre le signe choisi suivi d\'une espace (« ➢ »), dans l\'éditeur comme dans la Lecture ; une liste sans signe garde le rond ou son style (« ° » pour le cercle)',
    run: async (h) => {
      await setDoc(h, '<ul data-bullet-char="➢" style="--pp-bullet-char: \'➢ \'"><li><p>Choisi</p></li></ul><ul data-bullet-style="circle"><li><p>Cercle</p></li></ul><ul><li><p>Rond</p></li></ul>');
      const editor = { chosen: markerContent('Choisi'), circle: markerContent('Cercle'), disc: markerContent('Rond') };
      const reader = document.getElementById('reader-container');
      let inReader;
      try {
        reader.style.display = 'block';
        await ReaderMode.render('<ul data-bullet-char="➢" style="--pp-bullet-char: \'➢ \'"><li><p>Choisi</p></li></ul><ul><li><p>Rond</p></li></ul>', null, { id: 1 }, NO_HF);
        const content = text => { const li = Array.from(reader.querySelectorAll('.reader-content li')).find(item => item.textContent.indexOf(text) !== -1); return li ? getComputedStyle(li, '::marker').content : null; };
        inReader = { chosen: content('Choisi'), disc: content('Rond') };
      } finally {
        reader.style.display = '';
        document.getElementById('editor-container').style.display = '';
      }
      const pass = editor.chosen === '"➢ "' && editor.circle === '"° "' && editor.disc === '"• "' && inReader.chosen === '"➢ "' && inReader.disc === '"• "';
      return { pass, notes: JSON.stringify({ editor, inReader }) };
    },
  });

  // Le PDF d'un HTML : les morceaux peints (texte) dans l'ordre.
  async function pdfItems(h, html) {
    const result = await h.exportPdfContent(html);
    const gt = await h.extractPdfGroundTruth(result.base64);
    return gt.pages[0].textItems;
  }
  cases.push({
    id: 'bulletformat_pdf_writes_the_chosen_sign_even_outside_the_text_font',
    description: 'PDF (relu par pdf.js) : le signe choisi est écrit devant le texte du point, qu\'il soit dans la police du texte (le tiret long « — ») ou seulement dans celle des symboles (« ➢ », « ✓ ») ; le texte du point reste lisible et la puce de la liste voisine sans signe est le rond',
    run: async (h) => {
      const html = '<ul data-bullet-char="➢" style="--pp-bullet-char: \'➢ \'"><li><p>Fleche</p></li></ul><ul data-bullet-char="✓" style="--pp-bullet-char: \'✓ \'"><li><p>Coche</p></li></ul><ul data-bullet-char="—" style="--pp-bullet-char: \'— \'"><li><p>Tiret</p></li></ul><ul><li><p>Rond</p></li></ul>';
      const items = await pdfItems(h, html);
      const text = items.map(i => i.str).join('|');
      const pass = /➢/.test(text) && /✓/.test(text) && /—/.test(text) && /•/.test(text) && /Fleche/.test(text) && /Coche/.test(text) && /Tiret/.test(text);
      return { pass, notes: text };
    },
  });
  cases.push({
    id: 'bulletformat_pdf_of_a_centered_item_and_a_rotated_frame_keeps_the_sign',
    description: 'PDF : un point centré (le signe est une colonne à part) et un cadre pivoté (texte dessiné en SVG) écrivent aussi le signe choisi',
    run: async (h) => {
      const centered = await pdfItems(h, '<ul data-bullet-char="➢" style="--pp-bullet-char: \'➢ \'"><li><p style="text-align: center">Centre</p></li></ul>');
      const turned = await pdfItems(h, FreeFrame.html({ x: 100, y: 100, w: 300, h: 100, rot: 90, shape: 'rect', fill: '', line: '', lw: 0 }, '<ul data-bullet-char="➢" style="--pp-bullet-char: \'➢ \'"><li><p>Pivote</p></li></ul>'));
      const a = centered.map(i => i.str).join('|');
      const b = turned.map(i => i.str).join('|');
      return { pass: /➢/.test(a) && /Centre/.test(a) && /➢/.test(b) && /Pivote/.test(b), notes: JSON.stringify({ a, b }) };
    },
  });

  cases.push({
    id: 'bulletformat_word_writes_the_sign_in_the_numbering',
    description: 'Word (numbering.xml) : la puce de la liste est le signe choisi (`w:lvlText`), dans la police des symboles pour une flèche ou une coche ; le tiret reste dans la police du texte ; une liste sans signe garde son rond',
    run: async (h) => {
      const out = await h.exportDocxParts('<ul data-bullet-char="➢" style="--pp-bullet-char: \'➢ \'"><li><p>Fleche</p></li></ul><ul data-bullet-char="–" style="--pp-bullet-char: \'– \'"><li><p>Tiret</p></li></ul><ul><li><p>Rond</p></li></ul>');
      const numbering = out.part('word/numbering.xml');
      const levels = Array.from(numbering.getElementsByTagName('w:lvl')).filter(l => l.getAttribute('w:ilvl') === '0').map((l) => {
        const text = (l.getElementsByTagName('w:lvlText')[0] || { getAttribute: () => null }).getAttribute('w:val');
        const fonts = l.getElementsByTagName('w:rFonts')[0];
        return text + '/' + (fonts ? fonts.getAttribute('w:ascii') : '-');
      });
      const pass = levels.indexOf('➢/Segoe UI Symbol') !== -1 && levels.some(l => /^–\/(?!Segoe)/.test(l)) && levels.some(l => /^•\//.test(l));
      return { pass, notes: JSON.stringify(levels) };
    },
  });

  cases.push({
    id: 'bulletformat_powerpoint_html_and_email_exports_write_the_sign',
    description: 'PowerPoint exporté (`a:buChar`, avec sa police), HTML exporté (`list-style-type` en chaîne) et texte d\'un courriel (« ➢ Fleche ») écrivent le signe choisi ; la liste sans signe garde le rond',
    run: async (h) => {
      const html = '<ul data-bullet-char="➢" style="--pp-bullet-char: \'➢ \'"><li><p>Fleche</p></li></ul><ul><li><p>Rond</p></li></ul>';
      await ExportEngines.ensure('pptx');
      const blob = await PptxExport.fromHtml(html, { title: 'x' });
      const zip = await JSZip.loadAsync(await blob.arrayBuffer());
      const xml = await zip.file('ppt/slides/slide1.xml').async('string');
      const bullets = (xml.match(/<a:buFont typeface="[^"]*"\/><a:buChar char="[^"]*"\/>/g) || []);
      const exported = await h.exportHtml(html, null, {}, null, '', { fragment: true });
      const body = exported.text.slice(exported.text.lastIndexOf('</style>') + 8);
      const mail = MailtoExport.plainTextFromHtml(html);
      const pass = bullets.some(b => b.indexOf('Segoe UI Symbol') !== -1 && b.indexOf('char="➢"') !== -1) && bullets.some(b => b.indexOf('char="•"') !== -1)
        && /<ul[^>]*list-style-type: '➢ '/.test(body) && /➢ Fleche/.test(mail) && /• Rond/.test(mail);
      return { pass, notes: JSON.stringify({ bullets, body, mail }) };
    },
  });

  cases.push({
    id: 'bulletformat_every_preset_sign_has_a_glyph_in_the_pdf_fonts',
    description: 'Chaque signe courant de la fenêtre « Puce… » est dessinable dans le PDF : dans la police du texte (Roboto) ou dans celle des symboles ; aucun ne ressortirait en case vide',
    run: async () => {
      const missing = BulletFormat.PRESETS.filter((char) => {
        const code = char.codePointAt(0);
        return !(code <= 0xFF || PdfGlyphFallback.covers('Roboto', false, false, code) || PdfGlyphFallback.covers('PPSymbols', false, false, code));
      });
      return { pass: missing.length === 0, notes: JSON.stringify(missing) };
    },
  });

  // --- La couleur et la taille de la puce (lot 9e) ----------------------------------------------------------------------------------------------------------------------------------------------
  cases.push({
    id: 'bulletformat_look_normalizers_and_one_undo',
    description: 'Les champs « Couleur » et « Taille » : #rgb et #rrggbb (dièse facultatif) en #rrggbb minuscule, tailles de 1 à 400 pt (virgule permise ; l\'import PowerPoint en pose de 1 à 400), le reste refusé ; `apply` pose couleur et taille sur le point du curseur seul, avec le signe, en UN Annuler ; null les retire',
    run: async (h) => {
      const colors = [['#CC0000', '#cc0000'], ['c00', '#cc0000'], [' #0a0 ', '#00aa00'], ['rouge', null], ['#12345', null], ['url(x)', null], ['', null]];
      const sizes = [['12', '12pt'], ['18,5', '18.5pt'], ['4', '4pt'], ['1', '1pt'], ['2', '2pt'], ['3,5', '3.5pt'], ['400', '400pt'], ['0,5', null], ['0', null], ['401', null], ['12px', null], ['1e2', null], ['', null]];
      const badColors = colors.filter(([raw, want]) => BulletFormat.colorNormalized(raw) !== want);
      const badSizes = sizes.filter(([raw, want]) => BulletFormat.sizeNormalized(raw) !== want);
      await setDoc(h, '<ul><li><p>Alpha</p></li><li><p>Beta</p></li></ul>');
      await cursorIn('Alpha');
      const before = written();
      const applied = BulletFormat.apply(ed(), '➢', { color: '#cc0000', size: '20pt' });
      await sleep(100);
      const html = written();
      const items = Array.from(ed().view.dom.querySelectorAll('li'));
      const looks = items.map(li => [li.getAttribute('data-bullet-color'), li.getAttribute('data-bullet-size')]);
      ed().commands.undo();
      await sleep(100);
      const undone = written() === before;
      ed().commands.redo();
      await sleep(100);
      BulletFormat.apply(ed(), '➢', { color: null });
      await sleep(100);
      const cleared = Array.from(ed().view.dom.querySelectorAll('li')).map(li => [li.getAttribute('data-bullet-color'), li.getAttribute('data-bullet-size')]);
      const look = BulletFormat.currentLook(ed());
      return {
        pass: applied && badColors.length === 0 && badSizes.length === 0 && JSON.stringify(looks) === '[["#cc0000","20pt"],[null,null]]' && /data-bullet-char="➢"/.test(html) && undone
          && JSON.stringify(cleared) === '[[null,"20pt"],[null,null]]' && look.color === null && look.size === '20pt',
        notes: JSON.stringify({ badColors, badSizes, looks, html, undone, cleared, look }),
      };
    },
  });

  // --- La rangée de signes du menu Liste et la galerie par familles (demande du 11/12 : « avoir plus de types de puces, des flèches comme le ➢ d'un import Word ») ---------------------------------------------
  cases.push({
    id: 'bulletformat_gallery_is_four_families_of_eight_valid_signs_and_the_menu_row_is_part_of_it',
    description: 'La galerie : quatre familles de huit signes, chacun un caractère permis et un seul, sans doublon ; PRESETS les aligne dans l\'ordre des rangées et garde les douze anciens ; les quatre signes du menu Liste (➢ ➔ ✓ ❖) en font partie, ont chacun un bouton nommé FR et EN, et le signe écrit dans index.html est celui de QUICK',
    run: async () => {
      const families = BulletFormat.FAMILIES;
      const all = [].concat(...families.map(f => f.signs));
      const invalid = all.filter(char => BulletFormat.normalized(char) !== char);
      const former = ['–', '—', '➢', '➔', '►', '✓', '✔', '■', '◆', '★', '✦', '❖'];
      const lost = former.filter(char => BulletFormat.PRESETS.indexOf(char) === -1);
      const buttons = BulletFormat.QUICK.map(({ id, sign }) => {
        const el = document.getElementById('v2-btn-bullet-sign-' + id);
        return { id, inGallery: BulletFormat.PRESETS.indexOf(sign) !== -1, text: el && el.textContent, same: !!el && el.dataset.sign === sign && el.textContent === sign, name: el && el.getAttribute('aria-label'), tip: el && el.getAttribute('data-tip'), fr: I18n.t('bulletFormat.quick.' + id), };
      });
      const named = buttons.every(b => b.name && b.name === b.fr && b.tip === b.fr && b.fr.indexOf(b.text) !== -1 && !/^bulletFormat\./.test(b.fr));
      const keys = ['arrows', 'checks', 'shapes', 'others'].map(id => 'bulletFormat.family.' + id).concat(BulletFormat.QUICK.map(({ id }) => 'bulletFormat.quick.' + id));
      const texts = keys.map(key => I18n.t(key));
      const lang = I18n.getLang();
      let english;
      try { I18n.setLang('en'); english = keys.map(key => I18n.t(key)); } finally { I18n.setLang(lang); }
      const pass = families.length === 4 && families.every(f => f.signs.length === 8) && all.length === 32 && new Set(all).size === 32 && invalid.length === 0
        && JSON.stringify(BulletFormat.PRESETS) === JSON.stringify(all) && lost.length === 0
        && buttons.length === 4 && buttons.every(b => b.inGallery && b.same) && named && texts.every((t, i) => t && t !== keys[i]) && english.every((t, i) => t && t !== keys[i] && t !== texts[i]);
      return { pass, notes: JSON.stringify({ invalid, lost, buttons, texts, english }) };
    },
  });

  cases.push({
    id: 'bulletformat_menu_row_of_signs_makes_the_list_anywhere_in_one_step_and_shows_the_current_sign',
    description: 'Le menu Liste (demande du 11/12) : un clic sur ➢ ➔ ✓ ou ❖ pose la liste avec ce signe sur un texte simple, une ligne numérotée ou à case, en UN seul Annuler ; le bouton du signe de la liste du curseur est enfoncé et aucun des trois styles ; un bouton de style (disque) retire le signe et reprend l\'enfoncé ; deux listes voisines gardent chacune le leur',
    run: async (h) => {
      await setDoc(h, '<p>Libre</p><p>Deux</p><ol><li><p>Un</p></li><li><p>Numero deux</p></li></ol>');
      const out = {};
      const id = { '➢': 'arrowhead', '➔': 'arrow', '✓': 'check', '❖': 'diamonds' };
      const pressed = ids => ids.filter(name => document.getElementById(name).classList.contains('is-active'));
      const signButtons = Object.values(id).map(key => 'v2-btn-bullet-sign-' + key);
      const styles = ['v2-btn-bullet-disc', 'v2-btn-bullet-circle', 'v2-btn-bullet-square'];
      const undoDepth = () => { let n = 0; while (ed().can().undo() && n < 40) { ed().commands.undo(); n++; } for (let i = 0; i < n; i++) ed().commands.redo(); return n; };
      out.each = {};
      for (const sign of ['➢', '➔', '✓', '❖']) {
        await setDoc(h, '<p>Libre</p><p>Deux</p>');
        await cursorIn('Libre');
        const base = undoDepth();
        await h.clickButton('v2-btn-bullet-sign-' + id[sign]);
        await sleep(120);
        out.each[sign] = { char: charOf('Libre'), steps: undoDepth() - base, signs: pressed(signButtons).join(), styles: pressed(styles).join(), marker: markerContent('Libre') };
        ed().commands.undo(); await sleep(80);
        out.each[sign].undone = charOf('Libre') === null && /^<p>Libre<\/p>/.test(written());
      }
      // une ligne numérotée : elle seule devient une puce à signe
      await setDoc(h, '<ol><li><p>Un</p></li><li><p>Numero deux</p></li><li><p>Trois</p></li></ol>');
      await cursorIn('Numero deux');
      await h.clickButton('v2-btn-bullet-sign-arrowhead');
      await sleep(120);
      out.ordered = [charOf('Numero deux'), charOf('Un'), charOf('Trois')];
      // le signe passe d'un bouton à l'autre ; un style le retire
      await h.clickButton('v2-btn-bullet-sign-check');
      await sleep(120);
      out.swapped = { char: charOf('Numero deux'), signs: pressed(signButtons).join() };
      await h.clickButton('v2-btn-bullet-disc');
      await sleep(120);
      out.style = { char: charOf('Numero deux'), signs: pressed(signButtons).join(), styles: pressed(styles).join() };
      // hors d'une liste : aucun bouton de signe enfoncé
      await setDoc(h, '<p>Libre</p>');
      await cursorIn('Libre');
      out.outside = pressed(signButtons.concat(styles)).join();
      const pass = ['➢', '➔', '✓', '❖'].every(sign => out.each[sign].char === sign && out.each[sign].steps === 1 && out.each[sign].signs === 'v2-btn-bullet-sign-' + id[sign] && out.each[sign].styles === '' && out.each[sign].undone
          && typeof out.each[sign].marker === 'string' && out.each[sign].marker.indexOf(sign) !== -1)
        && JSON.stringify(out.ordered) === '["➢",null,null]'
        && out.swapped.char === '✓' && out.swapped.signs === 'v2-btn-bullet-sign-check'
        && out.style.char === '-' && out.style.signs === '' && out.style.styles === 'v2-btn-bullet-disc' && out.outside === '';
      return { pass, notes: JSON.stringify(out) };
    },
  });

  cases.push({
    id: 'bulletformat_window_gallery_is_four_labelled_rows_and_a_click_then_validate_makes_the_list',
    description: 'La fenêtre : la galerie s\'écrit en quatre rangées de huit signes, un intitulé par rangée (Flèches, Coches et cases, Formes, Autres), le signe choisi y est enfoncé ; choisir un signe de la galerie qui n\'était pas dans les douze anciens (➣) puis « Valider » pose la liste avec ce signe sur un texte simple, en un seul Annuler',
    run: async (h) => {
      await setDoc(h, '<p>Libre</p><p>Fin</p>');
      await cursorIn('Libre');
      BulletFormat.open(ed());
      await sleep(150);
      const modal = document.getElementById('pp-bulletfmt-modal');
      const groups = Array.from(modal.querySelectorAll('.pp-bulletfmt-presets')).filter(g => g.querySelector('.pp-bulletfmt-preset'));
      const rows = groups.map(g => Array.from(g.querySelectorAll('.pp-bulletfmt-preset')).map(b => b.textContent).join(''));
      const labels = Array.from(modal.querySelectorAll('.pp-parafmt-label')).map(l => l.textContent.trim()).filter(Boolean);
      const wantRows = BulletFormat.FAMILIES.map(f => f.signs.join(''));
      const families = BulletFormat.FAMILIES.map(f => I18n.t('bulletFormat.family.' + f.id));
      const labelled = families.every(name => name && labels.indexOf(name) !== -1);
      const target = Array.from(modal.querySelectorAll('.pp-bulletfmt-preset')).find(b => b.textContent === '➣');
      target.click();
      await sleep(60);
      const pressed = Array.from(modal.querySelectorAll('.pp-bulletfmt-preset[aria-pressed="true"]')).map(b => b.textContent).join();
      const field = document.getElementById('pp-bulletfmt-char').value;
      const undoBefore = (() => { let n = 0; while (ed().can().undo() && n < 40) { ed().commands.undo(); n++; } for (let i = 0; i < n; i++) ed().commands.redo(); return n; })();
      document.getElementById('pp-bulletfmt-modal').querySelector('.var-modal-actions .primary, .var-modal-actions button:last-child').click();
      await sleep(150);
      const char = charOf('Libre');
      let n = 0; while (ed().can().undo() && n < 40) { ed().commands.undo(); n++; } for (let i = 0; i < n; i++) ed().commands.redo();
      const steps = n - undoBefore;
      const pass = JSON.stringify(rows) === JSON.stringify(wantRows) && rows.length === 4 && labelled && pressed === '➣' && field === '➣' && char === '➣' && steps === 1;
      return { pass, notes: JSON.stringify({ rows, labels, families, pressed, field, char, steps }) };
    },
  });

  cases.push({
    id: 'bulletformat_every_gallery_sign_survives_the_word_round_trip',
    description: 'Word : les 32 signes de la galerie, écrits dans le numbering.xml à l\'export, sont relus tels quels à l\'import (une liste à puces, le même signe) ; aucun ne devient le rond',
    run: async (h) => {
      await ExportEngines.ensure('docxImport');
      const all = BulletFormat.PRESETS;
      const html = all.map((char, i) => '<ul data-bullet-char="' + char + '" style="--pp-bullet-char: \'' + char + ' \'"><li><p>P' + i + '</p></li></ul><p>sep' + i + '</p>').join('');
      const out = await h.exportDocxParts(html);
      const back = await DocxImport.fromBuffer(await out.blob.arrayBuffer());
      const dom = new DOMParser().parseFromString('<body>' + back.html + '</body>', 'text/html');
      const got = all.map((char, i) => {
        const p = Array.from(dom.querySelectorAll('li p')).find(el => el.textContent === 'P' + i);
        const list = p && p.closest('ul');
        return list ? list.getAttribute('data-bullet-char') : null;
      });
      const wrong = all.map((char, i) => [char, got[i]]).filter(([want, have]) => want !== have);
      return { pass: wrong.length === 0, notes: JSON.stringify(wrong) };
    },
  });

  cases.push({
    id: 'bulletformat_outside_a_bullet_list_the_row_creates_it_with_the_sign_in_one_step',
    description: '« Autres formes de puces… » (demande du 11/12 : « le menu grisé quand on n\'a pas déjà une liste à puces, ça n\'a pas de sens ») : la ligne n\'est JAMAIS grisée et porte son nom neuf ; sur du texte simple, trois paragraphes choisis, une ligne numérotée ou une case, `apply` pose la liste à puces avec le signe (la ligne numérotée change seule, ses voisines gardent leurs numéros), la couleur et la taille aussi, et UN Annuler défait tout',
    run: async (h) => {
      await setDoc(h, '<p>Libre</p><p>Deux</p><p>Trois</p><ol><li><p>Un</p></li><li><p>Numero deux</p></li><li><p>Numero trois</p></li></ol><ul data-type="taskList"><li data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>Case</p></div></li></ul>');
      const out = {};
      const row = () => document.getElementById('v2-btn-bullet-char');
      const rowState = () => ({ disabled: row().getAttribute('aria-disabled') === 'true' || row().classList.contains('v2-hover-row-disabled') || !!row().disabled, label: row().textContent.trim() });
      const undoDepth = () => { let n = 0; while (ed().can().undo() && n < 40) { ed().commands.undo(); n++; } for (let i = 0; i < n; i++) ed().commands.redo(); return n; };
      out.rows = {};
      for (const word of ['Libre', 'Numero deux', 'Case']) { await cursorIn(word); out.rows[word] = rowState(); }
      const gentle = Object.values(out.rows).every(r => !r.disabled && r.label === I18n.t('bulletFormat.row') && r.label === 'Autres formes de puces…');
      // 1) un paragraphe : la liste est posée avec le signe, en un pas
      await cursorIn('Libre');
      const base = undoDepth();
      out.paragraph = BulletFormat.apply(ed(), '➢');
      await sleep(100);
      out.paragraphNow = charOf('Libre');
      out.steps = undoDepth() - base;
      ed().commands.undo(); await sleep(80);
      out.paragraphUndone = charOf('Libre') === null && /^<p>Libre<\/p>/.test(written());
      // 2) trois paragraphes choisis : UNE liste de trois points
      ed().commands.setTextSelection({ from: wordRange('Deux').from + 1, to: wordRange('Trois').to - 1 }); await sleep(80);
      out.several = BulletFormat.apply(ed(), '✓');
      await sleep(100);
      out.severalNow = [charOf('Deux'), charOf('Trois')];
      out.severalOne = /<p>Libre<\/p><ul[^>]*data-bullet-char="✓"[^>]*><li><p>Deux<\/p><\/li><li><p>Trois<\/p><\/li><\/ul>/.test(written());
      // 3) une ligne numérotée : elle seule devient une puce, ses voisines gardent leur liste numérotée
      await cursorIn('Numero deux');
      out.ordered = BulletFormat.apply(ed(), '❖');
      await sleep(100);
      const html = written();
      out.orderedNow = [charOf('Numero deux'), charOf('Un'), charOf('Numero trois')];
      out.neighbours = /<ol>\s*<li><p>Un<\/p><\/li><\/ol>/.test(html) && /<ol[^>]*><li><p>Numero trois<\/p><\/li><\/ol>/.test(html);
      // 4) une case à cocher : la ligne prend la puce
      await cursorIn('Case');
      out.task = BulletFormat.apply(ed(), '◆');
      await sleep(100);
      out.taskNow = charOf('Case');
      out.taskGone = !/data-type="taskList"/.test(written());
      // 5) la couleur et la taille posées en même temps que la liste, un seul pas
      await setDoc(h, '<p>Libre</p><p>Fin</p>');
      await cursorIn('Libre');
      const base2 = undoDepth();
      out.look = BulletFormat.apply(ed(), '➢', { color: '#cc0000', size: '20pt' });
      await sleep(100);
      const li = ed().view.dom.querySelector('li');
      out.lookNow = li ? [li.getAttribute('data-bullet-color'), li.getAttribute('data-bullet-size')] : null;
      out.lookSteps = undoDepth() - base2;
      out.lookChar = charOf('Libre');
      const pass = gentle && out.paragraph === true && out.paragraphNow === '➢' && out.steps === 1 && out.paragraphUndone
        && out.several === true && JSON.stringify(out.severalNow) === '["✓","✓"]' && out.severalOne
        && out.ordered === true && JSON.stringify(out.orderedNow) === '["❖",null,null]' && out.neighbours
        && out.task === true && out.taskNow === '◆' && out.taskGone
        && out.look === true && JSON.stringify(out.lookNow) === '["#cc0000","20pt"]' && out.lookSteps === 1 && out.lookChar === '➢';
      return { pass, notes: JSON.stringify({ gentle, out, html }) };
    },
  });

  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.bulletFormat = cases;
})();
