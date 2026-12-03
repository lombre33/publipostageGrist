// Suite "pasteLinkExit" - sortir du lien après un collage. Retour d'Antoine du 03/12 : « quand je colle un lien et que je fais espace après, on reste sur le lien ». La marque `link` de TipTap est
// « inclusive » (la frappe au bout d'un lien l'allonge) et la règle de collage de TipTap ne lui retire la marque en attente que si le texte collé ne finit PAS sur le lien : une adresse collée
// seule, ou un lien copié d'une page web, laissait le curseur « dans » le lien, et l'espace, puis le texte tapé derrière, s'y ajoutaient. `exitLinkAfterPaste` de js/link-dialog.js (plugin de
// l'extension `linkShortcut`) retire la marque de lien aux marques en attente du curseur, dans la transaction du collage, quand le collage finit sur un lien qui s'arrête là.
// Ces cas jouent un vrai collage (un évènement `paste` portant un DataTransfer que ProseMirror lit comme celui du navigateur) puis une vraie frappe (`execCommand('insertText')`, que le
// navigateur écrit dans le texte et que ProseMirror relit : c'est elle qui lit les marques en attente) ; le vrai Ctrl+V et le vrai clavier sont dans le script Node verify-paste-link-exit-mouse.mjs
// (groupe pasteLinkExitMouse).
(function () {
  const cases = [];
  const parse = html => new DOMParser().parseFromString('<body>' + html + '</body>', 'text/html').body;

  // Le document de départ, le curseur au bout (`caret` absent) ou après `caret` caractères du premier paragraphe, puis le collage ; le HTML du document ensuite.
  async function paste(h, data, { before = '<p>Voir :</p>', caret = null } = {}) {
    await h.resetEditor();
    Editor.setHTML(before);
    await h.sleep(100);
    await h.focusAtEnd();
    if (caret !== null) {
      EditorCore.getEditor().commands.setTextSelection(1 + caret);
      await h.sleep(50);
    }
    const dt = new DataTransfer();
    if (data.html != null) dt.setData('text/html', data.html);
    if (data.plain != null) dt.setData('text/plain', data.plain);
    EditorCore.getEditor().view.dom.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    await h.sleep(200);
  }
  // Le texte de chaque lien du document, dans l'ordre, et le texte qui n'est dans aucun lien.
  const linkTexts = html => Array.from(parse(html).querySelectorAll('a')).map(a => a.textContent);
  const outsideLinks = html => {
    const body = parse(html);
    body.querySelectorAll('a').forEach(a => a.remove());
    return body.textContent;
  };
  const pendingMarks = () => {
    const state = EditorCore.getEditor().state;
    return state.storedMarks ? state.storedMarks.map(mark => mark.type.name) : null;
  };

  cases.push({
    id: 'paste_link_plain_url_then_space_and_text_stay_out_of_the_link',
    description: 'Une adresse collée seule (texte brut, comme celle de la barre d\'adresse du navigateur) devient un lien ; l\'espace tapée derrière et le texte qui suit ne sont PAS dans le lien',
    run: async (h) => {
      await paste(h, { plain: 'https://exemple.fr/page' });
      const marksAfterPaste = pendingMarks();
      await h.typeText(' suite');
      const html = Editor.getHTML();
      const links = linkTexts(html);
      const bad = [];
      if (JSON.stringify(links) !== JSON.stringify(['https://exemple.fr/page'])) bad.push('le lien est devenu : ' + JSON.stringify(links));
      if (!outsideLinks(html).endsWith(' suite')) bad.push('le texte tapé n\'est pas hors du lien : ' + outsideLinks(html));
      if (marksAfterPaste && marksAfterPaste.includes('link')) bad.push('la marque de lien reste en attente après le collage');
      return { pass: bad.length === 0, notes: bad.join(' ; ') || html };
    },
  });

  cases.push({
    id: 'paste_link_copied_from_a_web_page_then_space_and_text_stay_out_of_the_link',
    description: 'Un lien copié d\'une page web (HTML `<a href>` dans le presse-papiers) collé à la fin d\'une ligne : l\'espace tapée derrière et le texte qui suit ne sont PAS dans le lien',
    run: async (h) => {
      await paste(h, { html: '<a href="https://exemple.fr/page">ce site</a>', plain: 'ce site' });
      await h.typeText(' suite');
      const html = Editor.getHTML();
      const links = linkTexts(html);
      const href = (parse(html).querySelector('a') || { getAttribute: () => null }).getAttribute('href');
      const bad = [];
      if (JSON.stringify(links) !== JSON.stringify(['ce site'])) bad.push('le lien est devenu : ' + JSON.stringify(links));
      if (href !== 'https://exemple.fr/page') bad.push('adresse : ' + href);
      if (!outsideLinks(html).endsWith(' suite')) bad.push('le texte tapé n\'est pas hors du lien : ' + outsideLinks(html));
      return { pass: bad.length === 0, notes: bad.join(' ; ') || html };
    },
  });

  cases.push({
    id: 'paste_link_in_the_middle_of_a_line_leaves_the_link_for_the_next_typing',
    description: 'Une adresse collée au milieu d\'une ligne (du texte non lié derrière) : ce qu\'on tape ensuite n\'allonge pas le lien',
    run: async (h) => {
      await paste(h, { plain: 'https://exemple.fr' }, { before: '<p>Avant Après</p>', caret: 6 });
      await h.typeText(' puis');
      const html = Editor.getHTML();
      const bad = [];
      if (JSON.stringify(linkTexts(html)) !== JSON.stringify(['https://exemple.fr'])) bad.push('le lien est devenu : ' + JSON.stringify(linkTexts(html)));
      if (outsideLinks(html) !== 'Avant  puisAprès') bad.push('texte hors lien : ' + JSON.stringify(outsideLinks(html)));
      return { pass: bad.length === 0, notes: bad.join(' ; ') || html };
    },
  });

  cases.push({
    id: 'paste_link_keeps_the_other_marks_of_the_caret_for_the_next_typing',
    description: 'Le gras du curseur est gardé pour la frappe qui suit le collage d\'une adresse : seule la marque de lien est retirée',
    run: async (h) => {
      await paste(h, { plain: 'https://exemple.fr' }, { before: '<p><strong>Gras </strong></p>' });
      await h.typeText('suite');
      const html = Editor.getHTML();
      const body = parse(html);
      const links = Array.from(body.querySelectorAll('a')).map(a => a.textContent);
      const bad = [];
      if (JSON.stringify(links) !== JSON.stringify(['https://exemple.fr'])) bad.push('le lien est devenu : ' + JSON.stringify(links));
      const bold = Array.from(body.querySelectorAll('strong')).map(s => s.textContent).join('|');
      if (!/suite/.test(bold)) bad.push('le texte tapé a perdu le gras : ' + html);
      return { pass: bad.length === 0, notes: bad.join(' ; ') || html };
    },
  });

  cases.push({
    id: 'paste_inside_an_existing_link_stays_in_the_link',
    description: 'Un collage au MILIEU d\'un lien existant reste dans le lien, et ce qu\'on tape ensuite aussi : seule la fin d\'un lien est quittée',
    run: async (h) => {
      await paste(h, { plain: 'ZZ' }, { before: '<p><a href="https://exemple.fr">abcdef</a></p>', caret: 3 });
      await h.typeText('Q');
      const html = Editor.getHTML();
      const links = linkTexts(html);
      return { pass: JSON.stringify(links) === JSON.stringify(['abcZZQdef']), notes: html };
    },
  });

  cases.push({
    id: 'paste_link_is_undone_in_one_step_and_nothing_else_enters_the_history',
    description: 'Un seul Annuler défait le collage du lien (rien d\'autre dans l\'historique), Rétablir le rend avec son lien',
    run: async (h) => {
      await paste(h, { plain: 'https://exemple.fr/page' });
      const editor = EditorCore.getEditor();
      const after = Editor.getHTML();
      editor.commands.undo();
      await h.sleep(100);
      const undone = Editor.getHTML();
      editor.commands.redo();
      await h.sleep(100);
      const redone = Editor.getHTML();
      const bad = [];
      if (linkTexts(undone).length !== 0 || !/^<p>Voir :<\/p>$/.test(undone.replace(/\s+$/, ''))) bad.push('Annuler n\'a pas tout défait : ' + undone);
      if (redone !== after) bad.push('Rétablir ne redonne pas le collage : ' + redone);
      return { pass: bad.length === 0, notes: bad.join(' ; ') || 'un Annuler, un Rétablir' };
    },
  });

  cases.push({
    id: 'typed_address_still_becomes_a_link_and_text_after_it_stays_out',
    description: 'Sans collage rien ne change : une adresse tapée suivie d\'une espace devient un lien, et le texte tapé après reste hors du lien',
    run: async (h) => {
      await h.resetEditor();
      Editor.setHTML('<p></p>');
      await h.focusAtEnd();
      await h.typeText('Visitez www.exemple.fr ');
      await h.typeText('maintenant');
      const html = Editor.getHTML();
      const bad = [];
      if (JSON.stringify(linkTexts(html)) !== JSON.stringify(['www.exemple.fr'])) bad.push('le lien est devenu : ' + JSON.stringify(linkTexts(html)));
      if (!outsideLinks(html).endsWith(' maintenant')) bad.push('texte hors lien : ' + outsideLinks(html));
      return { pass: bad.length === 0, notes: bad.join(' ; ') || html };
    },
  });

  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.pasteLinkExit = cases;
})();
