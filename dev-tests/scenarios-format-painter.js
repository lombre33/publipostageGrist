// Suite "formatPainter" - pinceau de mise en forme (js/format-painter.js, css/format-painter.css, bouton #v2-btn-format-painter, touches Alt+Maj+C « Reproduire la mise en forme » et
// Alt+Maj+V « Appliquer la mise en forme »), demande d'Antoine du 2026-10-02, point 8 : « ajout d'un bouton pour copier/coller la mise en forme ».
//  - le bouton : après le surlignage, icône, nom et infobulle en français et en anglais, la touche dans l'infobulle ;
//  - ce qui est copié et posé : la mise en forme du caractère (gras, italique, souligné, barré, police, taille, couleur, surlignage) REMPLACE celle de la cible, un lien ou un commentaire
//    reste ; celle du paragraphe (alignement, niveau de titre) vient d'un curseur ou d'un paragraphe entier et ne va que sur les paragraphes peints en entier ;
//  - une application est une seule étape d'historique ; rien à peindre (curseur seul, image) ne la consomme pas ;
//  - armé d'un clic (une application), d'un double-clic (reste armé), arrêté par Échap ou par un nouveau clic ; grisé en e-mail et en macro-modèle, et un pinceau armé s'arrête ;
//  - les touches : la première arme, la seconde peint la sélection du moment.
//  - l'encadré (js/callout.js, demande du 11/12) : retenu d'un curseur ou d'un paragraphe entier (pas d'un mot), posé autour des paragraphes peints en entier (liste, cases, légende, texte déjà encadré), en une étape d'historique ; une source sans encadré n'en retire jamais un.
// Le vrai clic, le vrai glissé, le triple-clic et les touches réelles à 700x400 sont dans dev-tests/verify-format-painter-mouse.mjs : une sélection posée par programme ne dit pas
// si ProseMirror a suivi la souris au relâchement.
(function () {
  const cases = [];
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const editor = () => EditorCore.getEditor();
  const button = () => document.getElementById('v2-btn-format-painter');

  async function load(markup) {
    FormatPainter.disarm();
    Editor.setHTML(markup);
    await sleep(200);
  }
  // Les bornes du texte `needle` dans le document (la première occurrence).
  function range(needle) {
    let found = null;
    editor().state.doc.descendants((node, pos) => {
      if (found || !node.isText) return;
      const at = node.text.indexOf(needle);
      if (at !== -1) found = { from: pos + at, to: pos + at + needle.length };
    });
    if (!found) throw new Error('texte introuvable : ' + needle);
    return found;
  }
  async function select(from, to) {
    editor().chain().focus().setTextSelection({ from, to }).run();
    await sleep(60);
  }
  const selectText = async needle => { const r = range(needle); await select(r.from, r.to); };
  // Le curseur dans le texte `needle` (au début de sa première lettre + 1).
  const caretIn = async needle => { const r = range(needle); await select(r.from + 1, r.from + 1); };
  // Le bloc de texte qui contient `needle`, de son premier à son dernier caractère (un triple-clic).
  async function selectBlockOf(needle) {
    const r = range(needle);
    const $pos = editor().state.doc.resolve(r.from);
    await select($pos.start(), $pos.end());
  }
  // Les marques du texte `needle` : « bold,italic,textStyle{"color":"…"} », triées ; link et comment-mark comptent.
  function marksOf(needle) {
    const r = range(needle);
    const node = editor().state.doc.nodeAt(r.from);
    return node.marks.map(mark => {
      const attrs = Object.keys(mark.attrs).filter(k => mark.attrs[k] != null && mark.attrs[k] !== '').sort().map(k => k + ':' + mark.attrs[k]).join(';');
      return mark.type.name + (mark.type.name === 'textStyle' || mark.type.name === 'link' ? '{' + attrs + '}' : '');
    }).sort().join(',');
  }
  const blockOf = needle => { const r = range(needle); const $pos = editor().state.doc.resolve(r.from); return $pos.parent; };
  const finish = () => { FormatPainter.disarm(); };

  const STYLED = '<strong><em><u><s><span style="color: #c0392b; background-color: #fff3a3; font-size: 14pt; font-family: Georgia">Modèle</span></s></u></em></strong>';

  // Le bouton écrit son infobulle et son nom accessible dans la langue de la page : le cas se joue en français, puis dans une seconde page qui démarre en anglais (la copie `lang: 'en'`).
  const buttonCase = {
    id: 'fp_button_is_in_the_toolbar_after_the_highlight_with_an_icon_a_name_and_the_key_in_both_languages',
    description: 'Le bouton du pinceau (dans son groupe à menu) suit le surlignage dans la barre, porte une icône, son nom accessible, et son nom et la touche de départ (Alt+Maj+C) sont dans l\'intitulé de son menu, dans la langue de la page ; les deux actions de la liste des touches existent',
    run: async (h) => {
      await h.resetEditor();
      const english = I18n.getLang() === 'en';
      const b = button();
      const out = { exists: !!b };
      if (b) {
        // Le bouton ouvre un menu au survol (les mises en forme gardées) : comme Tableau et Image, il n'a pas de data-tip, l'intitulé du menu dit son nom et sa touche.
        const group = b.closest('#v2-painter-group');
        const label = document.querySelector('#v2-painter-flyout .v2-hover-flyout-label');
        out.afterHighlight = !!group && group.previousElementSibling && group.previousElementSibling.id === 'v2-highlight-split';
        out.noTip = !b.hasAttribute('data-tip');
        out.icon = !!b.querySelector('svg path, svg rect');
        out.pressed = b.getAttribute('aria-pressed');
        out.texts = { tip: label && label.textContent, keytip: label && label.getAttribute('data-keytip'), aria: b.getAttribute('aria-label'), keys: b.getAttribute('aria-keyshortcuts') };
      }
      const keys = { painter: Shortcuts.keyFor('formatPainter'), paste: Shortcuts.keyFor('formatPaste') };
      const names = ['formatPainter', 'formatPaste'].map(id => I18n.t(Shortcuts.action(id).label)).join(' / ');
      const textsOk = !!out.texts && (english
        ? out.texts.tip === 'Format painter' && out.texts.keytip === ' (Alt+Shift+C)' && /double-click/.test(out.texts.aria)
        : out.texts.tip === 'Reproduire la mise en forme' && out.texts.keytip === ' (Alt+Maj+C)' && /double-clic/.test(out.texts.aria));
      const pass = out.exists && out.afterHighlight && out.noTip && out.icon && out.pressed === 'false' && textsOk && out.texts.keys === 'Alt+Shift+C'
        && keys.painter === 'Alt+Shift+c' && keys.paste === 'Alt+Shift+v'
        && names === (english ? 'Format painter / Apply the copied formatting' : 'Reproduire la mise en forme / Appliquer la mise en forme');
      return { pass, notes: JSON.stringify({ lang: I18n.getLang(), out, keys, names }) };
    },
  };
  cases.push(buttonCase);
  cases.push(Object.assign({}, buttonCase, {
    id: 'fp_button_is_in_the_toolbar_after_the_highlight_with_an_icon_a_name_and_the_key_in_english',
    lang: 'en',
    description: 'Page qui démarre en anglais : l\'intitulé du menu du pinceau porte « Format painter » et la touche (Alt+Shift+C), son nom accessible parle du double-clic, les deux actions s\'appellent « Format painter » et « Apply the copied formatting »',
  }));

  cases.push({
    id: 'fp_character_formatting_replaces_the_targets_and_keeps_links',
    description: 'Copier un texte gras, italique, souligné, barré, de police, taille, couleur et surlignage particuliers, puis peindre un autre texte : il prend tout, et perd ce que la source n\'a pas ; peindre un texte ordinaire efface la mise en forme ; un lien reste un lien',
    run: async (h) => {
      await load('<p>' + STYLED + ' puis <strong>cible</strong> et <em>autre</em> et <a href="https://exemple.fr">lien</a> fin</p><p>ordinaire</p>');
      const source = marksOf('Modèle');
      await selectText('Modèle');
      const copied = FormatPainter.copy();
      FormatPainter.arm(false);
      await selectText('cible');
      const painted = FormatPainter.apply();
      const afterFirst = marksOf('cible');
      // La cible avait « bold » seul : elle a maintenant toute la mise en forme de la source, ni plus ni moins.
      const armedAfter = FormatPainter.isArmed();
      // Un texte ordinaire comme source : peindre efface.
      await selectText('ordinaire');
      FormatPainter.copy();
      FormatPainter.arm(false);
      await selectText('cible');
      FormatPainter.apply();
      const cleared = marksOf('cible');
      // Un lien peint garde son lien, et prend le gras de la source.
      await selectText('Modèle');
      FormatPainter.copy();
      FormatPainter.arm(false);
      await selectText('lien');
      FormatPainter.apply();
      const link = marksOf('lien');
      finish();
      const pass = copied && painted && afterFirst === source && /bold/.test(source) && /italic/.test(source) && /underline/.test(source) && /strike/.test(source) && /textStyle\{[^}]*color:rgb\(192, 57, 43\)/.test(source)
        && !armedAfter && cleared === '' && /bold/.test(link) && /link\{[^}]*href:https:\/\/exemple\.fr/.test(link);
      return { pass, notes: JSON.stringify({ source, afterFirst, cleared, link, armedAfter }) };
    },
  });

  cases.push({
    id: 'fp_paragraph_formatting_follows_a_caret_or_a_whole_paragraph_and_lands_on_whole_paragraphs',
    description: 'Un curseur dans un titre 2 centré copie le titre et son alignement, posés sur un paragraphe peint en entier ; sur un mot seul, seule la mise en forme du caractère ; une source partielle ne copie pas le paragraphe ; une source ordinaire remet un titre en paragraphe et lève l\'alignement',
    run: async (h) => {
      const markup = '<h2 style="text-align: center">Titre source</h2><p>Premier cible</p><p>Second cible</p><p style="text-align: right">Droite cible</p><p>Ordinaire source</p><h3 style="text-align: center">Autre titre</h3>';
      await load(markup);
      const out = {};
      // 1) curseur dans le titre -> paragraphe peint en entier : devient un titre 2 centré
      await caretIn('Titre source');
      FormatPainter.copy();
      out.peek = FormatPainter.peek().block;
      FormatPainter.arm(false);
      await selectBlockOf('Premier cible');
      FormatPainter.apply();
      out.first = blockOf('Premier cible').type.name + ':' + blockOf('Premier cible').attrs.level + ':' + blockOf('Premier cible').attrs.textAlign;
      // 2) le même curseur -> un mot seul : le paragraphe ne change pas
      await caretIn('Titre source');
      FormatPainter.copy();
      FormatPainter.arm(false);
      await selectText('Second');
      FormatPainter.apply();
      out.partialTarget = blockOf('Second cible').type.name + ':' + blockOf('Second cible').attrs.textAlign;
      // 3) source partielle (un mot du titre) -> paragraphe entier : seule la mise en forme du caractère, l'alignement à droite reste
      await selectText('Titre');
      FormatPainter.copy();
      out.partialSource = FormatPainter.peek().block;
      FormatPainter.arm(false);
      await selectBlockOf('Droite cible');
      FormatPainter.apply();
      out.rightKept = blockOf('Droite cible').type.name + ':' + blockOf('Droite cible').attrs.textAlign;
      // 4) curseur dans un paragraphe ordinaire -> un titre 3 centré peint en entier : redevient un paragraphe sans alignement
      await caretIn('Ordinaire source');
      FormatPainter.copy();
      FormatPainter.arm(false);
      await selectBlockOf('Autre titre');
      FormatPainter.apply();
      out.plain = blockOf('Autre titre').type.name + ':' + blockOf('Autre titre').attrs.textAlign;
      finish();
      // Le bloc copié porte aussi les cinq réglages de « Paragraphe… » (js/paragraph-format.js), à null pour ce qui n'est pas réglé : un titre n'en a aucun.
      const pass = JSON.stringify(out.peek) === JSON.stringify({ type: 'heading', level: 2, align: 'center', spacing: { lineHeight: null, spaceBefore: null, spaceAfter: null, indentLeft: null, indentFirst: null } }) && out.first === 'heading:2:center'
        && out.partialTarget === 'paragraph:null' && out.partialSource === null && out.rightKept === 'paragraph:right' && out.plain === 'paragraph:null';
      return { pass, notes: JSON.stringify(out) };
    },
  });

  cases.push({
    id: 'fp_a_caption_keeps_its_type_and_a_list_item_does_not_turn_into_a_heading',
    description: 'Un paragraphe de légende et le premier paragraphe d\'une puce ne changent pas de type sous un titre copié (le schéma ne l\'accepte pas ou la légende y perdrait son sens) ; leur alignement suit',
    run: async (h) => {
      await load('<h2 style="text-align: center">Titre source</h2><p data-caption="true">Légende cible</p><ul><li><p>Puce cible</p></li></ul>');
      await caretIn('Titre source');
      FormatPainter.copy();
      FormatPainter.arm(true);
      await selectBlockOf('Légende cible');
      FormatPainter.apply();
      await selectBlockOf('Puce cible');
      FormatPainter.apply();
      const caption = blockOf('Légende cible');
      const item = blockOf('Puce cible');
      finish();
      const pass = caption.type.name === 'paragraph' && caption.attrs.caption === true && caption.attrs.textAlign === 'center'
        && item.type.name === 'paragraph' && item.attrs.textAlign === 'center';
      return { pass, notes: JSON.stringify({ caption: caption.type.name + ':' + caption.attrs.caption + ':' + caption.attrs.textAlign, item: item.type.name + ':' + item.attrs.textAlign }) };
    },
  });

  cases.push({
    id: 'fp_one_application_is_one_undo_step_and_an_empty_selection_paints_nothing',
    description: 'Peindre un texte et son titre est une seule étape d\'historique (un Ctrl+Z rend le document d\'avant) ; un curseur seul n\'a rien à peindre : la fonction rend faux, le document ne bouge pas, le pinceau reste armé',
    run: async (h) => {
      await load('<h2 style="text-align: center"><strong>Titre source</strong></h2><p>Cible un</p>');
      const before = Editor.getHTML();
      await caretIn('Titre source');
      FormatPainter.copy();
      FormatPainter.arm(false);
      await caretIn('Cible un'); // un curseur seul : rien à peindre
      const empty = FormatPainter.apply();
      const stillArmed = FormatPainter.isArmed();
      const unchanged = Editor.getHTML() === before;
      await selectBlockOf('Cible un');
      const painted = FormatPainter.apply();
      const after = Editor.getHTML();
      editor().commands.undo();
      await sleep(80);
      const undone = Editor.getHTML();
      finish();
      const pass = empty === false && stillArmed && unchanged && painted === true && /<h2[^>]*><strong>Cible un<\/strong><\/h2>/.test(after) && undone === before;
      return { pass, notes: JSON.stringify({ empty, stillArmed, unchanged, painted, after, undone, before }) };
    },
  });

  cases.push({
    id: 'fp_armed_by_a_click_by_a_double_click_stopped_by_escape_or_a_second_click',
    description: 'Un clic arme (bouton enfoncé, aria-pressed, curseur du pinceau) et un second clic arrête ; une application range le pinceau armé d\'un clic ; armé d\'un double-clic il reste armé, avec son liseré, jusqu\'à Échap',
    run: async (h) => {
      await load('<p><strong>Gras</strong> a b c</p>');
      const html = document.documentElement;
      const b = button();
      const state = () => ({ armed: FormatPainter.isArmed(), sticky: FormatPainter.isSticky(), pressed: b.getAttribute('aria-pressed'), active: b.classList.contains('is-active'), cursorClass: html.classList.contains('pp-format-painting'), stickyAttr: b.getAttribute('data-sticky') });
      const out = {};
      await selectText('Gras');
      b.click();
      out.afterClick = state();
      b.click();
      out.afterSecondClick = state();
      // clic puis application : rangé
      b.click();
      await selectText('a');
      FormatPainter.apply();
      out.afterApply = state();
      // double-clic : armé et durable
      await selectText('Gras');
      b.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
      out.afterDouble = state();
      await selectText('b');
      FormatPainter.apply();
      await selectText('c');
      FormatPainter.apply();
      out.afterTwoApplies = state();
      out.painted = marksOf('b') + ' / ' + marksOf('c');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
      out.afterEscape = state();
      finish();
      const on = { armed: true, sticky: false, pressed: 'true', active: true, cursorClass: true, stickyAttr: null };
      const off = { armed: false, sticky: false, pressed: 'false', active: false, cursorClass: false, stickyAttr: null };
      const durable = { armed: true, sticky: true, pressed: 'true', active: true, cursorClass: true, stickyAttr: 'true' };
      const pass = JSON.stringify(out.afterClick) === JSON.stringify(on) && JSON.stringify(out.afterSecondClick) === JSON.stringify(off) && JSON.stringify(out.afterApply) === JSON.stringify(off)
        && JSON.stringify(out.afterDouble) === JSON.stringify(durable) && JSON.stringify(out.afterTwoApplies) === JSON.stringify(durable) && out.painted === 'bold / bold'
        && JSON.stringify(out.afterEscape) === JSON.stringify(off);
      return { pass, notes: JSON.stringify(out) };
    },
  });

  cases.push({
    id: 'fp_is_greyed_in_email_and_macro_modes_and_an_armed_painter_stops',
    description: 'En mode e-mail et en macro-modèle le bouton est grisé (v2-hf-locked, posée sur son groupe), sa touche ne fait rien ; un pinceau armé qui se retrouve grisé (Lecture, droits, e-mail) s\'arrête à la transaction suivante',
    run: async (h) => {
      await load('<p><strong>Gras</strong> a</p>');
      const b = button();
      // Le grisé se pose sur le groupe du bouton (#v2-painter-group : le menu des mises en forme gardées est grisé avec lui), comme pour Tableau et Image.
      const group = document.getElementById('v2-painter-group');
      const out = {};
      const reset = () => { MainToolbar.setEmailMode(false); MainToolbar.setMacroMode(false); MainToolbar.syncToolbarState(); group.classList.remove('pp-access-locked'); };
      reset();
      out.free = group.classList.contains('v2-hf-locked');
      MainToolbar.setEmailMode(true); MainToolbar.syncToolbarState();
      out.email = group.classList.contains('v2-hf-locked');
      out.emailKey = Shortcuts.run('formatPainter');
      reset();
      MainToolbar.setMacroMode(true); MainToolbar.syncToolbarState();
      out.macro = group.classList.contains('v2-hf-locked');
      reset();
      // armé, puis grisé par e-mail
      await selectText('Gras');
      b.click();
      out.armed = FormatPainter.isArmed();
      MainToolbar.setEmailMode(true); MainToolbar.syncToolbarState();
      await sleep(30);
      out.stoppedByEmail = !FormatPainter.isArmed();
      reset();
      // armé, puis grisé par la Lecture / les droits (classe posée par js/main.js)
      b.click();
      group.classList.add('pp-access-locked');
      await sleep(30);
      out.stoppedByAccess = !FormatPainter.isArmed();
      out.copyWhenLocked = FormatPainter.copy();
      reset();
      finish();
      const pass = out.free === false && out.email === true && out.emailKey === false && out.macro === true && out.armed === true && out.stoppedByEmail === true
        && out.stoppedByAccess === true && out.copyWhenLocked === false;
      return { pass, notes: JSON.stringify(out) };
    },
  });

  cases.push({
    id: 'fp_with_track_changes_on_leaves_the_same_trace_as_the_bold_button_and_keeps_comments',
    description: 'Suivi des modifications allumé, le pinceau laisse la même trace que le bouton Gras posé sur le même texte (l\'original barré, la copie mise en forme insérée) sans erreur ; le commentaire posé sur le texte peint reste sur les deux',
    run: async (h) => {
      const tracking = document.getElementById('v2-btn-track-changes');
      const start = '<p><strong>Gras</strong> et <span class="comment-mark" data-comment-id="c1">cible</span> fin</p>';
      const normalized = () => Editor.getHTML().replace(/data-id="\d+"/g, 'data-id="n"');
      const traced = async paint => {
        await load(start);
        if (!Editor.isTrackChangesOn()) tracking.click();
        await sleep(80);
        await paint();
        await sleep(80);
        const html = normalized();
        if (Editor.isTrackChangesOn()) tracking.click();
        await sleep(80);
        return html;
      };
      let error = null;
      let viaPainter = '';
      let viaBold = '';
      // Le suivi de la mise en forme est éteint par défaut (41ad20a) : sans lui une mise en forme se pose sans trace. Il est allumé ici, remis à l'état d'avant à la fin.
      Editor.setFormatTracking(true);
      try {
        viaBold = await traced(async () => { await selectText('cible'); document.getElementById('v2-btn-bold').click(); });
        viaPainter = await traced(async () => {
          await selectText('Gras');
          FormatPainter.copy();
          FormatPainter.arm(false);
          await selectText('cible');
          FormatPainter.apply();
        });
      } catch (e) { error = String(e && e.message || e); } finally { Editor.setFormatTracking(false); PersonStore.remove('pp_track_format'); }
      finish();
      const pass = error === null && viaPainter === viaBold && /<del[^>]*><span[^>]*comment-mark[^>]*>cible<\/span><\/del>/.test(viaPainter) && /<ins[^>]*><strong><span[^>]*comment-mark[^>]*>cible<\/span><\/strong><\/ins>/.test(viaPainter);
      return { pass, notes: JSON.stringify({ error, viaPainter, viaBold }) };
    },
  });

  cases.push({
    id: 'fp_with_track_changes_on_but_format_tracking_off_paints_in_place_like_the_bold_button',
    description: 'Suivi des modifications allumé mais « Suivre la mise en forme » éteint (le réglage de départ), le pinceau pose la mise en forme sur place, comme le bouton Gras : ni texte barré ni texte inséré, le commentaire reste sur le texte',
    run: async (h) => {
      const tracking = document.getElementById('v2-btn-track-changes');
      const start = '<p><strong>Gras</strong> et <span class="comment-mark" data-comment-id="c1">cible</span> fin</p>';
      const normalized = () => Editor.getHTML().replace(/data-id="\d+"/g, 'data-id="n"');
      const traced = async paint => {
        await load(start);
        if (!Editor.isTrackChangesOn()) tracking.click();
        await sleep(80);
        await paint();
        await sleep(80);
        const html = normalized();
        if (Editor.isTrackChangesOn()) tracking.click();
        await sleep(80);
        return html;
      };
      let error = null;
      let viaPainter = '';
      let viaBold = '';
      Editor.setFormatTracking(false);
      try {
        viaBold = await traced(async () => { await selectText('cible'); document.getElementById('v2-btn-bold').click(); });
        viaPainter = await traced(async () => {
          await selectText('Gras');
          FormatPainter.copy();
          FormatPainter.arm(false);
          await selectText('cible');
          FormatPainter.apply();
        });
      } catch (e) { error = String(e && e.message || e); } finally { PersonStore.remove('pp_track_format'); }
      finish();
      const inPlace = /<strong><span[^>]*comment-mark[^>]*>cible<\/span><\/strong>/.test(viaPainter) && !/<ins|<del/.test(viaPainter);
      return { pass: error === null && viaPainter === viaBold && inPlace, notes: JSON.stringify({ error, viaPainter, viaBold }) };
    },
  });

  cases.push({
    id: 'fp_keys_copy_then_paint_the_selection_of_the_moment',
    description: 'Alt+Maj+C arme le pinceau (le geste de son bouton), Alt+Maj+V peint la sélection du moment et le range ; la touche d\'application sans rien à peindre ne casse rien',
    run: async (h) => {
      await load('<p><strong><em>Source</em></strong> cible un cible deux</p>');
      const press = (key, code) => {
        const event = new KeyboardEvent('keydown', { key, code, altKey: true, shiftKey: true, bubbles: true, cancelable: true, composed: true });
        (document.activeElement || document.body).dispatchEvent(event);
        return event;
      };
      await selectText('Source');
      const down = press('C', 'KeyC');
      const armed = FormatPainter.isArmed();
      const hasCopy = FormatPainter.hasCopy();
      await selectText('cible un');
      const paste = press('V', 'KeyV');
      const first = marksOf('cible un');
      const armedAfter = FormatPainter.isArmed();
      // sans pinceau armé, la touche d'application repose la dernière copie sur la sélection
      await selectText('cible deux');
      press('V', 'KeyV');
      const second = marksOf('cible deux');
      // curseur seul : rien à peindre, et la touche reste prise (pas de frappe parasite)
      await caretIn('cible deux');
      const quiet = press('V', 'KeyV');
      finish();
      const pass = down.defaultPrevented && armed && hasCopy && paste.defaultPrevented && first === 'bold,italic' && !armedAfter && second === 'bold,italic' && quiet.defaultPrevented;
      return { pass, notes: JSON.stringify({ armed, first, armedAfter, second }) };
    },
  });

  // Un glissé sur des cases d'un tableau : prosemirror-tables garde la sélection de cases pendant le glissé, puis la laisse se reconvertir en texte (celui où le navigateur a fini son glissé) juste
  // après le relâchement - tantôt avant tantôt après le tour du pinceau, selon la charge de la page. Le pinceau relève donc les cases au relâchement et les peint, pas ce qui reste du glissé.
  cases.push({
    id: 'fp_cells_released_by_the_mouse_are_painted_even_when_prosemirror_has_turned_them_back_into_text',
    description: 'Les cases d\'un tableau sélectionnées au relâchement de la souris reçoivent la mise en forme même quand ProseMirror les a déjà reconverties en texte (le mot où le glissé s\'est arrêté) : les deux cases sont peintes, pas la ligne du dessous, les cases restent sélectionnées, le pinceau se range ; des cases relevées avant un changement du document ne valent plus, la sélection du moment est peinte',
    run: async (h) => {
      await h.resetEditor();
      const markup = '<p><strong>Gras</strong> hors tableau</p><table><tbody><tr><td><p>case un</p></td><td><p>case deux</p></td></tr><tr><td><p>case trois</p></td><td><p>case quatre</p></td></tr></tbody></table>';
      await load(markup);
      await selectText('Gras');
      FormatPainter.copy();
      FormatPainter.arm(false);
      // Un texte peint à moitié est coupé en deux morceaux : « coupé » plutôt qu'une exception, pour que l'échec dise ce qui a été peint.
      const marks = needle => { try { return marksOf(needle); } catch (e) { return 'coupé'; } };
      const cellPositions = () => { const out = []; editor().state.doc.descendants((node, pos) => { if (node.type.name === 'tableCell') out.push(pos); }); return out; };
      const cells = cellPositions();
      editor().chain().focus().setCellSelection({ anchorCell: cells[0], headCell: cells[1] }).run();
      await sleep(60);
      const released = editor().state.selection;
      const wasCells = !!released.$anchorCell;
      // ProseMirror a reconverti la sélection de cases en texte : le début de la 2e case seulement
      const second = range('case deux');
      await select(second.from, second.from + 4);
      const converted = !editor().state.selection.$anchorCell;
      const applied = FormatPainter.apply(released);
      await sleep(80);
      const out = { wasCells, converted, applied, one: marks('case un'), two: marks('case deux'), three: marks('case trois'), four: marks('case quatre'),
        keptCells: !!editor().state.selection.$anchorCell, armedAfter: FormatPainter.isArmed() };
      // des cases relevées avant un changement du document ne valent plus : la sélection du moment est peinte
      await load(markup);
      await selectText('Gras');
      FormatPainter.copy();
      await selectText('case trois');
      const stale = FormatPainter.apply(released);
      await sleep(60);
      out.stale = { applied: stale, one: marks('case un'), three: marks('case trois') };
      finish();
      const pass = wasCells && converted && applied && out.one === 'bold' && out.two === 'bold' && out.three === '' && out.four === '' && out.keptCells && !out.armedAfter
        && stale && out.stale.one === '' && out.stale.three === 'bold';
      return { pass, notes: JSON.stringify(out) };
    },
  });

  // « Effacer la mise en forme » (audit « confort d'usage » du 12/11, idée 3, GO d'Antoine : une liste sous le pinceau, « Copier la mise en forme » par défaut et « Effacer la mise en forme ») : deux lignes à cocher en
  // tête du menu du pinceau ; le bouton fait ce que dit la ligne cochée (le rouleau pour copier, un « T » croisé pour effacer) ; effacer remet la sélection au naturel en UNE étape d'historique.
  const rowOf = value => document.querySelector('#v2-painter-flyout [data-painter-choice="' + value + '"]');
  const statusText = () => (document.getElementById('status-msg') || {}).textContent;
  const resetChoice = () => { FormatPainter.choose('copy'); FormatPainter.disarm(); };
  const marksNamed = needle => marksOf(needle);

  cases.push({
    id: 'fp_clear_two_rows_open_the_menu_copy_is_checked_and_the_checked_row_gives_the_button_its_icon_and_name',
    description: 'Le menu du pinceau commence par deux lignes à cocher, « Copier la mise en forme » (cochée au départ) puis « Effacer la mise en forme » ; cocher la seconde (clic, Entrée, Espace) change l\'icône et le nom du bouton sans rien effacer, arrête un pinceau armé, et recocher la première rend le rouleau',
    run: async (h) => {
      await h.resetEditor();
      resetChoice();
      const bad = [];
      const english = I18n.getLang() === 'en';
      const copy = rowOf('copy');
      const clear = rowOf('clear');
      if (!copy || !clear) return { pass: false, notes: 'lignes absentes : ' + JSON.stringify({ copy: !!copy, clear: !!clear }) };
      const first = Array.from(document.getElementById('v2-painter-flyout').children).slice(0, 3).map(e => e.id || e.className.split(' ')[0]);
      if (first.join(',') !== 'v2-hover-flyout-label,v2-btn-painter-copy,v2-btn-painter-clear') bad.push('ordre ' + first.join(','));
      const wantCopy = english ? 'Copy the formatting' : 'Copier la mise en forme';
      const wantClear = english ? 'Clear the formatting' : 'Effacer la mise en forme';
      if (copy.textContent.trim() !== wantCopy || clear.textContent.trim() !== wantClear) bad.push('textes ' + copy.textContent + ' / ' + clear.textContent);
      if (copy.getAttribute('aria-checked') !== 'true' || clear.getAttribute('aria-checked') !== 'false' || FormatPainter.getChoice() !== 'copy') bad.push('départ ' + copy.getAttribute('aria-checked') + clear.getAttribute('aria-checked'));
      const iconCopy = button().innerHTML;
      const ariaCopy = button().getAttribute('aria-label');
      // Une ligne coche sans prendre le focus (la sélection du texte reste) : le mousedown est annulé.
      const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      clear.dispatchEvent(down);
      if (!down.defaultPrevented) bad.push('la ligne prend le focus à la souris');
      FormatPainter.arm(false);
      clear.click();
      await sleep(30);
      if (FormatPainter.getChoice() !== 'clear' || clear.getAttribute('aria-checked') !== 'true' || copy.getAttribute('aria-checked') !== 'false') bad.push('clic : ' + FormatPainter.getChoice());
      if (FormatPainter.isArmed()) bad.push('le pinceau est resté armé');
      if (button().innerHTML === iconCopy || !button().querySelector('svg')) bad.push('l\'icône n\'a pas changé');
      if (button().getAttribute('aria-label') === ariaCopy || !/^(Effacer|Clear)/.test(button().getAttribute('aria-label'))) bad.push('nom accessible : ' + button().getAttribute('aria-label'));
      copy.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      if (FormatPainter.getChoice() !== 'copy' || button().innerHTML !== iconCopy || button().getAttribute('aria-label') !== ariaCopy) bad.push('Entrée sur « Copier » ne rend pas le rouleau');
      clear.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
      if (FormatPainter.getChoice() !== 'clear') bad.push('Espace sur « Effacer »');
      if (FormatPainter.choose('autre') !== false || FormatPainter.getChoice() !== 'clear') bad.push('un choix inconnu change quelque chose');
      resetChoice();
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'fp_clear_button_with_the_clear_row_checked_removes_character_and_paragraph_formatting_in_one_undo_step',
    description: 'Ligne « Effacer » cochée, un clic sur le bouton remet la sélection au naturel (gras, italique, souligné, barré, police, taille, couleur, surlignage partis ; un lien reste ; un titre centré pris en entier redevient un paragraphe sans alignement), en une seule étape d\'historique que Ctrl+Z rend ; sans « Effacer » cochée, le bouton copie toujours',
    run: async (h) => {
      await h.resetEditor();
      resetChoice();
      const bad = [];
      await load('<h2 style="text-align: center">' + STYLED.replace('Modèle', 'Titre stylé') + '</h2><p>Un <a href="https://exemple.org"><strong>lien gras</strong></a> et ' + STYLED + ' dans le texte.</p>');
      FormatPainter.choose('clear');
      // Un mot, pas le paragraphe en entier : ses marques partent, le paragraphe garde son titre.
      await selectText('Titre stylé');
      const beforeTitle = marksNamed('Titre stylé');
      button().click();
      await sleep(60);
      const afterTitle = marksNamed('Titre stylé');
      const block = blockOf('Titre stylé');
      if (!/bold/.test(beforeTitle) || afterTitle !== '') bad.push('marques ' + beforeTitle + ' -> ' + afterTitle);
      if (block.type.name !== 'heading' && block.type.name !== 'paragraph') bad.push('bloc ' + block.type.name);
      // Le paragraphe pris en entier (un triple-clic) : titre et alignement partent aussi.
      await selectBlockOf('Titre stylé');
      button().click();
      await sleep(60);
      const plain = blockOf('Titre stylé');
      if (plain.type.name !== 'paragraph' || plain.attrs.textAlign) bad.push('paragraphe entier : ' + plain.type.name + ' ' + plain.attrs.textAlign);
      // Le second paragraphe : le lien reste, sa mise en gras part ; le texte stylé est nu.
      await selectBlockOf('et ');
      const stepsBefore = editor().state.doc.toJSON();
      button().click();
      await sleep(60);
      const link = marksNamed('lien gras');
      if (!/link\{/.test(link) || /bold/.test(link)) bad.push('lien : ' + link);
      if (marksNamed('Modèle') !== '') bad.push('texte stylé : ' + marksNamed('Modèle'));
      // Une seule étape d'historique : un Ctrl+Z rend ce que le dernier clic a effacé.
      editor().commands.undo();
      await sleep(60);
      if (JSON.stringify(editor().state.doc.toJSON()) !== JSON.stringify(stepsBefore)) bad.push('un Ctrl+Z ne rend pas tout');
      // Sans « Effacer » cochée, le bouton copie : la mise en forme est gardée et le pinceau s'arme.
      FormatPainter.choose('copy');
      await selectText('Modèle');
      button().click();
      await sleep(30);
      if (!FormatPainter.isArmed() || !FormatPainter.hasCopy()) bad.push('« Copier » n\'arme plus le pinceau');
      finish();
      resetChoice();
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'fp_clear_with_nothing_selected_changes_nothing_says_what_to_do_and_the_palette_command_clears_on_its_own',
    description: 'Sans texte sélectionné (curseur seul), « Effacer » ne change rien et le coin d\'état dit « Sélectionnez le texte dont la mise en forme est à effacer. » ; la commande « Effacer la mise en forme » de la palette (Alt+/) existe, sans touche, et efface la sélection même quand « Copier » est la ligne cochée',
    run: async (h) => {
      await h.resetEditor();
      resetChoice();
      const bad = [];
      const english = I18n.getLang() === 'en';
      await load('<p>' + STYLED + ' puis du texte.</p>');
      FormatPainter.choose('clear');
      await caretIn('Modèle');
      const docBefore = JSON.stringify(editor().state.doc.toJSON());
      document.getElementById('status-msg').textContent = '';
      button().click();
      await sleep(60);
      const want = english ? 'Select the text whose formatting is to be cleared.' : 'Sélectionnez le texte dont la mise en forme est à effacer.';
      if (JSON.stringify(editor().state.doc.toJSON()) !== docBefore) bad.push('le document a changé sur un curseur seul');
      if (statusText() !== want) bad.push('coin d\'état : ' + JSON.stringify(statusText()));
      FormatPainter.choose('copy');
      const action = Shortcuts.action('formatClear');
      if (!action) bad.push('commande absente du registre');
      else {
        if (I18n.t(action.label) !== (english ? 'Clear the formatting' : 'Effacer la mise en forme')) bad.push('libellé ' + I18n.t(action.label));
        if (Shortcuts.keyFor('formatClear')) bad.push('une touche par défaut : ' + Shortcuts.keyFor('formatClear'));
        await selectText('Modèle');
        action.run();
        await sleep(60);
        if (marksNamed('Modèle') !== '') bad.push('la palette n\'efface pas : ' + marksNamed('Modèle'));
        if (FormatPainter.getChoice() !== 'copy') bad.push('la palette a changé la ligne cochée');
      }
      resetChoice();
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  // L'encadré (js/callout.js) suit le pinceau comme le paragraphe (demande d'Antoine du 11/12, carte « Avec le paragraphe, comme Word ») : retenu d'un curseur ou d'un paragraphe entier, posé autour des
  // paragraphes peints en entier, en une transaction ; un mot seul ne reçoit que son texte ; un texte déjà dans un encadré en prend l'aspect ; une source sans encadré n'en retire jamais un.
  const CALLOUT = '<div class="callout" data-color="amber" data-icon="warning"><p><strong>Attention</strong> : le dossier est à déposer.</p></div>';
  const calloutsOf = () => { const out = []; editor().state.doc.descendants((node, pos) => { if (node.type.name === 'callout') out.push({ pos, color: node.attrs.color, icon: node.attrs.icon, text: node.textContent, blocks: node.childCount }); }); return out; };
  const spanOf = (first, last) => { const a = range(first); const b = range(last); return { from: a.from, to: b.to }; };
  const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const undoOnce = async () => { editor().commands.undo(); await sleep(80); };

  cases.push({
    id: 'fp_callout_is_kept_from_a_caret_or_a_whole_paragraph_and_put_around_whole_paragraphs_in_one_undo_step',
    description: 'Copier depuis le curseur d\'un encadré « Attention » (orange, triangle) : le pinceau retient sa couleur et son icône ; peindre deux paragraphes pris en entier les met ensemble dans un encadré identique, en UNE étape d\'historique (un Ctrl+Z rend le document d\'avant) ; un paragraphe entier de l\'encadré copié le retient aussi',
    run: async (h) => {
      await load(CALLOUT + '<p>Cible un</p><p>Cible deux</p><p>Mot seul ici</p>');
      const before = Editor.getHTML();
      await caretIn('le dossier');
      FormatPainter.copy();
      const fromCaret = FormatPainter.peek().callout;
      FormatPainter.arm(false);
      const span = spanOf('Cible un', 'Cible deux');
      await select(span.from, span.to);
      const painted = FormatPainter.apply();
      const after = calloutsOf();
      const afterHtml = Editor.getHTML();
      await undoOnce();
      const undone = Editor.getHTML();
      // un paragraphe entier (triple-clic) de l'encadré copié le retient aussi
      await selectBlockOf('le dossier');
      FormatPainter.copy();
      const fromBlock = FormatPainter.peek().callout;
      finish();
      const bad = [];
      if (!sameJson(fromCaret, { color: 'amber', icon: 'warning' })) bad.push('curseur : ' + JSON.stringify(fromCaret));
      if (!sameJson(fromBlock, { color: 'amber', icon: 'warning' })) bad.push('paragraphe entier : ' + JSON.stringify(fromBlock));
      if (!painted) bad.push('apply a rendu faux');
      if (after.length !== 2 || after[1].color !== 'amber' || after[1].icon !== 'warning' || after[1].blocks !== 2 || after[1].text !== 'Cible unCible deux') bad.push('après : ' + JSON.stringify(after));
      if (after[0] && after[0].text.indexOf('Attention') !== 0) bad.push('la source a bougé : ' + JSON.stringify(after[0]));
      if (/Mot seul ici/.test(afterHtml.split('Cible deux')[1] || '') && /callout[^>]*>[^]*Mot seul/.test(afterHtml.split('Cible deux</p></div>')[0] || '')) bad.push('le paragraphe suivant est entré dans l\'encadré');
      if (undone !== before) bad.push('un seul Ctrl+Z ne rend pas le document : ' + undone);
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'fp_callout_is_not_kept_from_a_word_and_a_word_painted_gets_its_text_formatting_only',
    description: 'Comme le paragraphe : un mot sélectionné dans l\'encadré ne retient pas l\'encadré ; un mot peint avec un encadré retenu ne reçoit que sa mise en forme de texte, son paragraphe n\'est pas entouré',
    run: async (h) => {
      await load(CALLOUT + '<p>Mot seul ici</p><p>Autre</p>');
      await selectText('le dossier');
      FormatPainter.copy();
      const fromWord = FormatPainter.peek().callout;
      // Un encadré retenu depuis le curseur, posé sur un mot : le paragraphe n'est pas entouré.
      await caretIn('le dossier');
      FormatPainter.copy();
      const kept = FormatPainter.peek().callout;
      FormatPainter.arm(false);
      await selectText('Mot');
      const painted = FormatPainter.apply();
      const count = calloutsOf().length;
      // Une mise en forme gardée de la même façon (js/format-slots.js) se pose pareil : sur un mot, rien autour.
      finish();
      const bad = [];
      if (fromWord !== null) bad.push('un mot a retenu l\'encadré : ' + JSON.stringify(fromWord));
      if (!kept) bad.push('le curseur ne retient plus l\'encadré');
      if (!painted) bad.push('le mot n\'est pas peint');
      if (count !== 1) bad.push(count + ' encadrés après avoir peint un mot');
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'fp_text_already_in_a_callout_takes_its_color_and_icon_without_a_second_callout',
    description: 'Peindre un paragraphe qui est déjà dans un encadré vert (coche) avec l\'encadré orange retenu change la couleur et l\'icône de CET encadré (pas d\'encadré dans un encadré) ; une sélection qui couvre l\'encadré vert et le paragraphe qui le suit change l\'un et entoure l\'autre ; un seul Ctrl+Z',
    run: async (h) => {
      await load(CALLOUT + '<div class="callout" data-color="green" data-icon="check"><p>Déjà là</p></div><p>Après</p>');
      const before = Editor.getHTML();
      await caretIn('le dossier');
      FormatPainter.copy();
      FormatPainter.arm(true);
      await selectBlockOf('Déjà là');
      FormatPainter.apply();
      const first = calloutsOf();
      await undoOnce();
      const undoneFirst = Editor.getHTML();
      const span = spanOf('Déjà là', 'Après');
      await select(span.from, span.to);
      FormatPainter.apply();
      const second = calloutsOf();
      await undoOnce();
      const undoneSecond = Editor.getHTML();
      finish();
      const bad = [];
      if (first.length !== 2 || first[1].color !== 'amber' || first[1].icon !== 'warning' || first[1].text !== 'Déjà là') bad.push('encadré repeint : ' + JSON.stringify(first));
      if (undoneFirst !== before) bad.push('Ctrl+Z (1) : ' + undoneFirst);
      if (second.length !== 3 || second[1].color !== 'amber' || second[1].text !== 'Déjà là' || second[2].color !== 'amber' || second[2].text !== 'Après') bad.push('encadré repeint + paragraphe entouré : ' + JSON.stringify(second));
      if (undoneSecond !== before) bad.push('Ctrl+Z (2) : ' + undoneSecond);
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'fp_a_source_without_callout_never_removes_the_targets_callout',
    description: 'Non-régression : une mise en forme sans encadré (une source ordinaire, la forme d\'avant ce lot, « Effacer la mise en forme ») peint le texte d\'un encadré sans lui retirer son encadré, sa couleur ni son icône',
    run: async (h) => {
      await load('<p><strong>Gras</strong> ordinaire</p>' + CALLOUT);
      await caretIn('Gras');
      FormatPainter.copy();
      const none = FormatPainter.peek().callout;
      FormatPainter.arm(false);
      await selectBlockOf('le dossier');
      FormatPainter.apply();
      const afterCopy = calloutsOf();
      // la forme que gardaient les places avant ce lot : sans clé `callout`
      FormatPainter.paint(editor(), { marks: [], block: { type: 'paragraph', level: null, align: null, spacing: { lineHeight: null, spaceBefore: null, spaceAfter: null, indentLeft: null, indentFirst: null } } });
      const afterOld = calloutsOf();
      await selectBlockOf('le dossier');
      FormatPainter.clearSelection();
      await sleep(60);
      const afterClear = calloutsOf();
      const marks = marksOf('le dossier');
      finish();
      const bad = [];
      if (none !== null) bad.push('une source sans encadré en retient un : ' + JSON.stringify(none));
      [['copier', afterCopy], ['ancienne forme', afterOld], ['effacer', afterClear]].forEach(([name, list]) => {
        if (list.length !== 1 || list[0].color !== 'amber' || list[0].icon !== 'warning') bad.push(name + ' : ' + JSON.stringify(list));
      });
      if (marks !== '') bad.push('« Effacer » n\'a pas effacé le texte : ' + marks);
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'fp_callout_goes_around_a_whole_list_never_inside_an_item_and_a_caption_stays_out',
    description: 'Un paragraphe d\'élément de liste peint en entier : c\'est la liste entière qui entre dans l\'encadré (un élément ne reçoit pas un encadré comme premier enfant) ; une légende garde sa mise en page fixe et n\'est pas entourée ; deux paragraphes qui ne se suivent pas dans l\'encadré font un encadré chacun',
    run: async (h) => {
      await load(CALLOUT + '<ul><li><p>Puce a</p></li><li><p>Puce b</p></li></ul><p data-caption="true">Légende</p><p>Fin</p>');
      await caretIn('le dossier');
      FormatPainter.copy();
      FormatPainter.arm(true);
      await selectBlockOf('Puce a');
      FormatPainter.apply();
      const list = calloutsOf();
      const listInside = editor().state.doc.child(1).type.name === 'callout' && editor().state.doc.child(1).child(0).type.name === 'bulletList';
      await undoOnce();
      const span = spanOf('Légende', 'Fin');
      await select(span.from, span.to);
      FormatPainter.apply();
      const caption = calloutsOf();
      finish();
      const bad = [];
      if (list.length !== 2 || !listInside || list[1].text.indexOf('Puce aPuce b') !== 0) bad.push('liste : ' + JSON.stringify(list));
      if (caption.length !== 2 || caption[1].text !== 'Fin') bad.push('légende : ' + JSON.stringify(caption));
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'fp_callout_goes_inside_each_selected_table_cell_and_the_table_stays_whole',
    description: 'Des cases de tableau sélectionnées reçoivent chacune l\'encadré autour de leur texte, dans la case ; le tableau n\'entre pas dans un encadré et garde ses quatre cases ; un Ctrl+Z',
    run: async (h) => {
      await load(CALLOUT + '<table><tbody><tr><td><p>case un</p></td><td><p>case deux</p></td></tr><tr><td><p>case trois</p></td><td><p>case quatre</p></td></tr></tbody></table>');
      const before = Editor.getHTML();
      await caretIn('le dossier');
      FormatPainter.copy();
      const cells = () => { const out = []; editor().state.doc.descendants((node, pos) => { if (node.type.name === 'tableCell') out.push(pos); }); return out; };
      const at = cells();
      editor().chain().focus().setCellSelection({ anchorCell: at[0], headCell: at[1] }).run();
      await sleep(60);
      const painted = FormatPainter.apply();
      await sleep(60);
      const tableCells = cells().length;
      const inCells = [];
      editor().state.doc.descendants((node, pos) => { if (node.type.name === 'callout') { const $pos = editor().state.doc.resolve(pos); inCells.push($pos.parent.type.name + ':' + node.textContent); } });
      let topLevelTable = false; editor().state.doc.forEach(child => { if (child.type.name === 'table') topLevelTable = true; });
      await undoOnce();
      const undone = Editor.getHTML();
      finish();
      const bad = [];
      if (!painted) bad.push('apply a rendu faux');
      if (tableCells !== 4 || !topLevelTable) bad.push('le tableau a changé : ' + tableCells + ' cases');
      if (!sameJson(inCells, ['doc:Attention : le dossier est à déposer.', 'tableCell:case un', 'tableCell:case deux'])) bad.push('encadrés : ' + JSON.stringify(inCells));
      if (undone !== before) bad.push('Ctrl+Z : ' + undone);
      return { pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' };
    },
  });

  cases.push({
    id: 'fp_callout_painted_with_track_changes_on_leaves_the_same_trace_as_the_callout_window_and_no_error',
    description: 'Suivi des modifications allumé : peindre un encadré laisse la même trace que le geste de la fenêtre « Insérer un encadré » sur la même sélection, sans erreur ; le texte est toujours dans le document',
    run: async (h) => {
      const tracking = document.getElementById('v2-btn-track-changes');
      const start = CALLOUT + '<p>Cible suivie</p>';
      const normalized = () => Editor.getHTML().replace(/data-id="\d+"/g, 'data-id="n"');
      const traced = async paint => {
        await load(start);
        if (!Editor.isTrackChangesOn()) tracking.click();
        await sleep(80);
        await paint();
        await sleep(80);
        const html = normalized();
        if (Editor.isTrackChangesOn()) tracking.click();
        await sleep(80);
        return html;
      };
      let error = null;
      let viaPainter = '';
      let viaWindow = '';
      try {
        viaWindow = await traced(async () => { await selectBlockOf('Cible suivie'); Callout.wrapSelection(editor(), { color: 'amber', icon: 'warning' }); });
        viaPainter = await traced(async () => {
          await caretIn('le dossier');
          FormatPainter.copy();
          FormatPainter.arm(false);
          await selectBlockOf('Cible suivie');
          FormatPainter.apply();
        });
      } catch (e) { error = String(e && e.message || e); }
      finish();
      const pass = error === null && viaPainter === viaWindow && /Cible suivie/.test(viaPainter) && (viaPainter.match(/class="callout"/g) || []).length >= 2;
      return { pass, notes: JSON.stringify({ error, viaPainter, viaWindow }) };
    },
  });

  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.formatPainter = cases;
})();
