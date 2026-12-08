// Suite "trackChanges" - suivi des modifications façon Word/Google Docs, intégration réelle de js/track-changes.js dans js/editor.js/js/main.js/
// js/templates.js (planning/feature-track-changes.md). Le moteur lui-même (extensions ProseMirror, transformToSuggestionTransaction, bug de perf O(N²)
// mitigé par chunking...) avait 27 scénarios verts dans le prototype isolé d'origine (retiré du dépôt avec la consigne 107 : il chargeait l'éditeur depuis l'ancien CDN, il reste dans l'historique de Git) - cette suite-ci vérifie seulement
// les POINTS D'INTÉGRATION dans l'app réelle : le vrai bouton de la barre, le vrai <ins>/<del> rendu à l'écran (pas seulement dans le HTML), le vrai
// aller-retour par la table Grist (SuiviModifications, même UpdateRecord que Contenu), et l'exclusion des macro-modèles. Une suppression/insertion de
// BLOC ENTIER (pas seulement de texte inline) n'est volontairement pas reproduite ici : ce cas (et le contournement `runGuardedLibCommand` du bug de la
// librairie sur le dernier nœud du document) est déjà couvert par le prototype, qui teste le moteur en isolation.
//
// Comme scenarios-comments.js, deux moitiés à vérifier à chaque scénario qui touche à la persistance : l'ANCRAGE (marques <ins>/<del>/<span data-type=
// "modification">) vit DANS le document (Editor.getHTML()), et l'AUTEUR/L'HORODATAGE vivent dans la colonne Grist SuiviModifications - un id present
// dans l'un mais pas l'autre serait exactement le genre d'incohérence que ces tests doivent attraper.
//
// Le mode suivi est un bouton GLOBAL (isSuggestChangesEnabled sur le plugin ProseMirror), jamais remis à zéro par TestHelpers.resetEditor() ni par un
// changement de modèle (Editor.setHTML -> loadTrackedDocument ne touche jamais l'état du plugin) - chaque scénario qui l'active le désactive donc
// explicitement à la fin (disableTrackChangesIfOn), pour ne jamais laisser le mode suivi fuiter sur le scénario suivant.
(function () {
  const cases = [];
  const TABLE = 'Publipostage_Modeles';
  const stub = () => window.__gristStub;

  const toggleBtn = () => document.getElementById('v2-btn-track-changes');
  const acceptBtn = () => document.getElementById('v2-btn-accept-all');
  const rejectBtn = () => document.getElementById('v2-btn-reject-all');

  async function enableTrackChanges(h) {
    if (!Editor.isTrackChangesOn()) await h.clickButton('v2-btn-track-changes');
  }
  async function disableTrackChangesIfOn(h) {
    if (Editor.isTrackChangesOn()) await h.clickButton('v2-btn-track-changes');
  }

  // Sélectionne exactement la sous-chaîne `text` (première occurrence) dans `container`, via le premier nœud texte qui la contient - sélectionner un
  // ÉLÉMENT entier (cf. TestHelpers.selectAllInElement) ne suffit pas ici : on veut marquer UNE portion précise, pas tout le paragraphe.
  function selectSubstring(container, text) {
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const idx = node.textContent.indexOf(text);
      if (idx !== -1) {
        const range = document.createRange();
        range.setStart(node, idx);
        range.setEnd(node, idx + text.length);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        return true;
      }
    }
    return false;
  }

  // Construit un document avec UNE insertion (texte tapé en fin de paragraphe) ET UNE suppression (portion du texte existant) en attente, pour les
  // scénarios "tout accepter"/"tout refuser" qui doivent distinguer les deux traitements.
  async function markInsertionAndDeletion(h) {
    Editor.setHTML('<p>Garder ceci, retirer cela, fin.</p>');
    await h.focusAtEnd();
    await h.typeText(' Ajout suivi.');
    if (!selectSubstring(document.querySelector('.tiptap p'), 'retirer cela')) {
      throw new Error('texte à supprimer introuvable - scénario mal construit');
    }
    await h.sleep(30);
    document.execCommand('delete');
    await h.sleep(60);
  }

  cases.push({
    id: 'trackchanges_toggle_button_reflects_state_and_render',
    description: 'La ligne "Suivi des modifications" (menu « Édition collaborative ») bascule Editor.isTrackChangesOn() ET son propre rendu : la ligne passe en accent gras (.is-active) et le bouton qui range le menu s\'allume (fond réellement changé), pas juste un état interne',
    run: async (h) => {
      await h.resetEditor();
      await disableTrackChangesIfOn(h);
      // Les transitions sont coupées le temps de la mesure : le fond du bouton et la couleur de la ligne sont en transition, et une lecture juste après le clic rend la valeur de départ quand la machine
      // est chargée (trois coureurs en parallèle : « bgOff = bgOn = transparent », vert seul ; relevé de la passe complète du 10/11).
      const noMotion = document.createElement('style');
      noMotion.textContent = '*, *::before, *::after { transition: none !important; animation: none !important; }';
      document.head.appendChild(noMotion);
      // Menu fermé on ne voit que le bouton : c'est son fond qui dit que le suivi est en marche ; la ligne, elle, se lit à sa couleur et à son poids.
      const trigger = document.getElementById('v2-btn-collab');
      const look = () => ({ bg: getComputedStyle(trigger).backgroundColor, color: getComputedStyle(toggleBtn()).color, weight: getComputedStyle(toggleBtn()).fontWeight });
      let off, onNow, activeNow, on, offAgain, inactiveAgain;
      try {
        off = look();
        await h.clickButton('v2-btn-track-changes');
        onNow = Editor.isTrackChangesOn();
        activeNow = toggleBtn().classList.contains('is-active') && trigger.classList.contains('is-active');
        on = look();
        await h.clickButton('v2-btn-track-changes');
        offAgain = !Editor.isTrackChangesOn();
        inactiveAgain = !toggleBtn().classList.contains('is-active') && !trigger.classList.contains('is-active');
      } finally { noMotion.remove(); }
      const rendered = on.bg !== off.bg && on.color !== off.color && on.weight !== off.weight;
      return {
        pass: onNow && activeNow && rendered && offAgain && inactiveAgain,
        notes: 'on=' + onNow + ' active=' + activeNow + ' bgOff=' + off.bg + ' bgOn=' + on.bg + ' colorOff=' + off.color + ' colorOn=' + on.color + ' weightOff=' + off.weight + ' weightOn=' + on.weight + ' offAgain=' + offAgain + ' inactiveAgain=' + inactiveAgain,
      };
    },
  });

  cases.push({
    id: 'trackchanges_typing_marks_insertion_rendered',
    description: 'Suivi actif : taper du texte l\'entoure d\'une marque <ins> dans le HTML, réellement rendue (fond visible) dans l\'éditeur',
    run: async (h) => {
      await h.resetEditor();
      await enableTrackChanges(h);
      Editor.setHTML('<p>Texte existant.</p>');
      await h.focusAtEnd();
      await h.typeText(' Ajout suivi.');
      const html = Editor.getHTML();
      const insEl = document.querySelector('.tiptap ins[data-id]');
      const hasIns = html.indexOf('<ins') !== -1 && html.indexOf('Ajout suivi.') !== -1;
      const rendered = !!insEl && getComputedStyle(insEl).backgroundColor !== 'rgba(0, 0, 0, 0)';
      const pending = Editor.hasPendingTrackedChanges();
      await disableTrackChangesIfOn(h);
      return {
        pass: hasIns && rendered && pending,
        notes: 'html contient <ins>=' + hasIns + ', fond visible=' + rendered + ', pending=' + pending,
      };
    },
  });

  cases.push({
    id: 'trackchanges_deleting_marks_deletion_rendered',
    description: 'Suivi actif : supprimer du texte le garde dans le document sous <del> (jamais retiré tout de suite), rendu réellement barré à l\'écran',
    run: async (h) => {
      await h.resetEditor();
      await enableTrackChanges(h);
      Editor.setHTML('<p>Phrase à supprimer entièrement.</p>');
      await h.selectAllInElement(document.querySelector('.tiptap p'));
      document.execCommand('delete');
      await h.sleep(60);
      const html = Editor.getHTML();
      const delEl = document.querySelector('.tiptap del[data-id]');
      const textStillThere = html.indexOf('supprimer entièrement') !== -1;
      const struck = !!delEl && getComputedStyle(delEl).textDecorationLine.indexOf('line-through') !== -1;
      const pending = Editor.hasPendingTrackedChanges();
      await disableTrackChangesIfOn(h);
      return {
        pass: textStillThere && struck && pending,
        notes: 'texte conservé=' + textStillThere + ', <del> rendu barré=' + struck + ', pending=' + pending,
      };
    },
  });

  cases.push({
    id: 'trackchanges_accept_reject_buttons_disabled_until_pending',
    description: '"Tout accepter"/"Tout refuser" restent visibles mais grisés (jamais masqués, règle d\'Antoine) sans suggestion en attente, et se réactivent dès qu\'une suggestion existe',
    run: async (h) => {
      await h.resetEditor();
      await enableTrackChanges(h);
      Editor.setHTML('<p>Rien à traiter.</p>');
      await h.sleep(60);
      const bothPresent = !!acceptBtn() && !!rejectBtn();
      const disabledClean = ((el) => el.disabled || el.hasAttribute('data-pp-lock-soft'))(acceptBtn()) && ((el) => el.disabled || el.hasAttribute('data-pp-lock-soft'))(rejectBtn());
      const opacityClean = getComputedStyle(acceptBtn()).opacity;
      await h.focusAtEnd();
      await h.typeText(' ajout.');
      const enabledAfter = !((el) => el.disabled || el.hasAttribute('data-pp-lock-soft'))(acceptBtn()) && !((el) => el.disabled || el.hasAttribute('data-pp-lock-soft'))(rejectBtn());
      const opacityAfter = getComputedStyle(acceptBtn()).opacity;
      await disableTrackChangesIfOn(h);
      return {
        pass: bothPresent && disabledClean && enabledAfter && Number(opacityClean) < Number(opacityAfter),
        notes: 'présents=' + bothPresent + ' disabledClean=' + disabledClean + ' opacityClean=' + opacityClean + ' enabledAfter=' + enabledAfter + ' opacityAfter=' + opacityAfter,
      };
    },
  });

  cases.push({
    id: 'trackchanges_accept_all_keeps_insertion_removes_deletion',
    description: '"Tout accepter" (bouton réel, commande découpée en tranches) garde le texte inséré et retire vraiment le texte supprimé, sans toucher au reste',
    run: async (h) => {
      await h.resetEditor();
      await enableTrackChanges(h);
      await markInsertionAndDeletion(h);
      await h.clickButton('v2-btn-accept-all');
      await h.sleep(150);
      const html = Editor.getHTML();
      const noMarksLeft = !Editor.hasPendingTrackedChanges() && html.indexOf('<ins') === -1 && html.indexOf('<del') === -1;
      const insertionKept = html.indexOf('Ajout suivi.') !== -1;
      const deletionGone = html.indexOf('retirer cela') === -1;
      const otherTextIntact = html.indexOf('Garder ceci') !== -1 && html.indexOf('fin.') !== -1;
      await disableTrackChangesIfOn(h);
      return {
        pass: noMarksLeft && insertionKept && deletionGone && otherTextIntact,
        notes: 'html final=' + html,
      };
    },
  });

  cases.push({
    id: 'trackchanges_reject_all_removes_insertion_restores_deletion',
    description: '"Tout refuser" retire le texte inséré et restaure le texte supprimé, sans marque restante',
    run: async (h) => {
      await h.resetEditor();
      await enableTrackChanges(h);
      await markInsertionAndDeletion(h);
      await h.clickButton('v2-btn-reject-all');
      await h.sleep(150);
      const html = Editor.getHTML();
      const noMarksLeft = !Editor.hasPendingTrackedChanges() && html.indexOf('<ins') === -1 && html.indexOf('<del') === -1;
      const insertionGone = html.indexOf('Ajout suivi.') === -1;
      const deletionRestored = html.indexOf('retirer cela') !== -1;
      await disableTrackChangesIfOn(h);
      return {
        pass: noMarksLeft && insertionGone && deletionRestored,
        notes: 'html final=' + html,
      };
    },
  });

  cases.push({
    id: 'trackchanges_survives_save_and_reload',
    description: "Un Enregistrer réel écrit auteur/horodatage dans SuiviModifications (MÊME UpdateRecord que Contenu), et un rechargement par le vrai sélecteur redonne la marque en attente",
    run: async (h) => {
      await h.resetEditor();
      await enableTrackChanges(h);
      Editor.setHTML('<p>Modèle avec suivi.</p>');
      await h.focusAtEnd();
      await h.typeText(' Suggestion en attente.');
      document.getElementById('template-name').value = 'Suivi persistance';
      await h.clickButton('btn-save');
      await h.sleep(500);
      const id = Templates.getCurrentId();
      const row = stub().getRow(TABLE, id);
      let suivi = {};
      try { suivi = JSON.parse(row.SuiviModifications || '{}'); } catch (e) { /* laissé vide, jugé plus bas */ }
      const ids = Object.keys(suivi);
      // author=null : GristAPI.getCurrentUserEmail() échoue dans ce harnais (formule user.Email non évaluée par le stub, cf. dev-tests/grist-stub.js) -
      // Editor.getSuiviModificationsForSave() retombe alors sur l'auteur anonyme (null), même convention documentée dans js/editor.js.
      const entryOk = ids.length === 1 && suivi[ids[0]] && suivi[ids[0]].author === null && typeof suivi[ids[0]].createdAt === 'string';

      await disableTrackChangesIfOn(h);
      await h.resetEditor();
      Editor.setHTML('<p>Vidé entre-temps.</p>');
      const select = document.getElementById('template-select');
      select.value = String(id);
      select.dispatchEvent(new Event('change', { bubbles: true }));
      await h.sleep(600);
      const htmlBack = Editor.getHTML();
      const markBack = htmlBack.indexOf('Suggestion en attente') !== -1 && htmlBack.indexOf('<ins') !== -1;
      return {
        pass: entryOk && markBack,
        notes: 'SuiviModifications=' + row.SuiviModifications + ', markBack=' + markBack,
      };
    },
  });

  // Avant le scénario du macro-modèle ci-dessous : celui-ci laisse l'application en mode macro, éditeur masqué (aucune mise en page, aucun focus possible), alors
  // que les colonnes se mesurent sur l'éditeur affiché.
  // === Colonnes d'un tableau avec le suivi (demande d'Antoine du 01/10, « Faire marcher ») ===
  // « Colonne avant », « Colonne après » et « Supprimer la colonne » (barre flottante du tableau) ne faisaient rien quand le suivi était allumé : la ligne du tableau
  // n'acceptait pas la marque que le suivi pose sur chaque case de la colonne (la transaction était refusée, console.warn « Invalid content for node tableRow »).
  // Elles posent maintenant une marque d'insertion ou de suppression sur chaque case, dessinée en teinte verte ou rouge barrée, acceptée ou refusée par « Tout
  // accepter » / « Tout refuser », annulée par Ctrl+Z, et enregistrée EN ATTRIBUT DE LA CASE (data-tc-insertion="3") : un <ins> / <del> posé autour du <td> dans le
  // <tr> ne survit pas à l'analyseur HTML du navigateur, la suggestion disparaissait à la réouverture.
  const TABLE_3X2 = '<table><tbody><tr><td><p>a1</p></td><td><p>b1</p></td><td><p>c1</p></td></tr><tr><td><p>a2</p></td><td><p>b2</p></td><td><p>c2</p></td></tr></tbody></table><p>fin</p>';
  const TABLE_MERGED = '<table><tbody><tr><td colspan="2"><p>ab</p></td><td><p>c1</p></td></tr><tr><td><p>a2</p></td><td><p>b2</p></td><td><p>c2</p></td></tr></tbody></table><p>fin</p>';
  const TABLE_FIXED_WIDTHS = '<table style="width: 600px;"><colgroup><col style="width: 200px;"><col style="width: 400px;"></colgroup><tbody><tr><td colspan="1" rowspan="1" colwidth="200"><p>Nom</p></td><td colspan="1" rowspan="1" colwidth="400"><p>Valeur 1</p></td></tr><tr><td colspan="1" rowspan="1" colwidth="200"><p>Date</p></td><td colspan="1" rowspan="1" colwidth="400"><p>Valeur 2</p></td></tr></tbody></table><p>fin</p>';

  // HTML comparable : sans styles en ligne, sans <colgroup> (largeurs recalculées par le widget) ni colspan/rowspan à 1.
  const plainHtml = html => html.replace(/ style="[^"]*"/g, '').replace(/<colgroup>.*?<\/colgroup>/, '').replace(/ colspan="1" rowspan="1"/g, '');
  const cellRows = () => Array.from(document.querySelectorAll('.tiptap tr')).map(tr => Array.from(tr.querySelectorAll('td, th')));

  // Un modèle tout neuf, suivi allumé ou non, avec le curseur dans la case qui porte `text`.
  async function loadTable(h, html, text, tracking) {
    await h.resetEditor();
    await disableTrackChangesIfOn(h);
    Editor.setHTML(html);
    await h.sleep(200);
    await placeInCell(h, text);
    if (tracking) { Editor.setTrackChanges(true); await h.sleep(100); }
  }
  async function placeInCell(h, text) {
    const ed = EditorCore.getEditor();
    let pos = -1;
    ed.state.doc.descendants((node, p) => { if (pos < 0 && node.isText && node.text === text) pos = p + 1; });
    if (pos < 0) throw new Error('case « ' + text + ' » introuvable');
    // Le focus d'abord : la barre du tableau se met à jour sur la transaction de sélection, et seulement si l'éditeur a déjà le focus.
    ed.view.focus();
    ed.view.dispatch(ed.state.tr.setSelection(EditorCore.getTextSelectionClass().create(ed.state.doc, pos)));
    await h.sleep(150);
  }
  // La barre du tableau agit au mousedown (js/editor-core.js:createFloatingPanel), comme le fait la vraie souris.
  async function pressTableButton(h, action) {
    const btn = document.querySelector('.v2-floating-toolbar button[data-action="' + action + '"]');
    if (btn) btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    await h.sleep(250);
    return btn;
  }
  // Chaque ligne : les cases se suivent bord à bord (aucune n'est sortie de la ligne, aucune n'est écrasée).
  function rowsAreInLine(rows, columns) {
    return rows.length > 0 && rows.every(cells => cells.length === columns
      && cells.every((td, i) => { const r = td.getBoundingClientRect(); return r.width > 20 && (i === 0 || Math.abs(r.left - cells[i - 1].getBoundingClientRect().right) < 2); }));
  }
  const spans = rows => rows.map(cells => cells.map(td => { const r = td.getBoundingClientRect(); return Math.round(r.left) + '-' + Math.round(r.right); }).join(' | ')).join(' // ');
  const isInsertedCell = td => td.parentElement.tagName === 'INS';
  const isDeletedCell = td => td.parentElement.tagName === 'DEL';

  cases.push({
    id: 'trackchanges_column_buttons_add_a_marked_column_laid_out_in_line',
    description: 'Suivi actif : « Colonne avant » et « Colonne après » ajoutent une colonne dont chaque case porte la marque d\'insertion (écrite en attribut de la case), teintée de vert, au bon rang, et alignée avec les autres colonnes',
    run: async (h) => {
      try {
        const out = [];
        for (const [action, expectedIndex] of [['col-before', 1], ['col-after', 2]]) {
          await loadTable(h, TABLE_3X2, 'b1', true);
          const btn = await pressTableButton(h, action);
          const html = Editor.getHTML();
          const rows = cellRows();
          const inserted = rows.map(cells => cells.findIndex(isInsertedCell));
          const tinted = rows.every(cells => { const td = cells.find(isInsertedCell); return !!td && getComputedStyle(td).backgroundColor === 'rgb(229, 246, 238)'; });
          out.push({
            action,
            found: !!btn,
            marked: (html.match(/<td[^>]* data-tc-insertion="\d+"/g) || []).length === 2,
            noWrapperInRow: !/<\/td><ins|<tr><ins/.test(html),
            index: inserted.every(i => i === expectedIndex),
            inLine: rowsAreInLine(rows, 4),
            tinted,
            pending: Editor.hasPendingTrackedChanges(),
            spans: spans(rows),
          });
        }
        return { pass: out.every(o => Object.keys(o).every(k => k === 'action' || k === 'spans' || o[k] === true)), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_column_delete_button_marks_a_struck_tinted_column_and_keeps_it',
    description: 'Suivi actif : « Supprimer la colonne » garde la colonne dans le tableau, chaque case marquée supprimée (attribut de la case), barrée et teintée de rouge, alignée avec les autres',
    run: async (h) => {
      try {
        await loadTable(h, TABLE_3X2, 'b1', true);
        const btn = await pressTableButton(h, 'col-del');
        const html = Editor.getHTML();
        const rows = cellRows();
        const deleted = rows.map(cells => cells.findIndex(isDeletedCell));
        const struck = rows.every(cells => { const td = cells.find(isDeletedCell); return !!td && getComputedStyle(td).textDecorationLine.indexOf('line-through') !== -1 && getComputedStyle(td).backgroundColor === 'rgb(251, 233, 233)'; });
        const textKept = html.indexOf('b1') !== -1 && html.indexOf('b2') !== -1;
        const checks = {
          found: !!btn,
          marked: (html.match(/<td[^>]* data-tc-deletion="\d+"/g) || []).length === 2,
          column: deleted.every(i => i === 1),
          inLine: rowsAreInLine(rows, 3),
          struck,
          textKept,
          pending: Editor.hasPendingTrackedChanges(),
        };
        return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify(checks) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_column_accept_all_applies_and_reject_all_restores',
    description: '« Tout accepter » rend réelle la colonne ajoutée et retire la colonne supprimée ; « Tout refuser » retire la colonne ajoutée et rend la colonne supprimée : plus aucune marque, tableau rectangulaire',
    run: async (h) => {
      try {
        const out = {};
        for (const [name, action, resolveId, expectedCols] of [
          ['addAccept', 'col-after', 'v2-btn-accept-all', 4], ['addReject', 'col-after', 'v2-btn-reject-all', 3],
          ['delAccept', 'col-del', 'v2-btn-accept-all', 2], ['delReject', 'col-del', 'v2-btn-reject-all', 3],
        ]) {
          await loadTable(h, TABLE_3X2, 'b1', true);
          const before = plainHtml(Editor.getHTML());
          await pressTableButton(h, action);
          await h.clickButton(resolveId);
          await h.sleep(250);
          const html = Editor.getHTML();
          const clean = !Editor.hasPendingTrackedChanges() && html.indexOf('data-tc-') === -1 && html.indexOf('<ins') === -1 && html.indexOf('<del') === -1;
          const rectangular = cellRows().every(cells => cells.length === expectedCols);
          const restored = expectedCols === 3 ? plainHtml(html) === before : true;
          out[name] = clean && rectangular && restored;
        }
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_column_undo_and_redo',
    description: 'Annuler défait une colonne ajoutée ou supprimée avec le suivi d\'un seul coup (tableau et marques tels qu\'avant), Rétablir la remet',
    run: async (h) => {
      try {
        const out = {};
        for (const action of ['col-after', 'col-del']) {
          await loadTable(h, TABLE_3X2, 'b1', true);
          const before = plainHtml(Editor.getHTML());
          await pressTableButton(h, action);
          const pending = plainHtml(Editor.getHTML());
          const ed = EditorCore.getEditor();
          ed.commands.undo();
          await h.sleep(150);
          const undone = plainHtml(Editor.getHTML()) === before && !Editor.hasPendingTrackedChanges();
          ed.commands.redo();
          await h.sleep(150);
          const redone = plainHtml(Editor.getHTML()) === pending && Editor.hasPendingTrackedChanges();
          out[action] = undone && redone;
        }
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_column_suggestions_survive_the_html_round_trip',
    description: 'Une colonne ajoutée et une colonne supprimée en attente se retrouvent à l\'identique après Editor.getHTML() puis Editor.setHTML() (le chemin de l\'enregistrement), et « Tout refuser » rend alors le tableau d\'origine',
    run: async (h) => {
      try {
        await loadTable(h, TABLE_3X2, 'b1', true);
        const original = plainHtml(Editor.getHTML());
        await pressTableButton(h, 'col-after');
        await placeInCell(h, 'c1');
        await pressTableButton(h, 'col-del');
        const html1 = Editor.getHTML();
        const both = /data-tc-insertion/.test(html1) && /data-tc-deletion/.test(html1);
        Editor.setHTML(html1);
        await h.sleep(250);
        const html2 = Editor.getHTML();
        const same = html2 === html1;
        const pending = Editor.hasPendingTrackedChanges();
        await h.clickButton('v2-btn-reject-all');
        await h.sleep(250);
        const restored = plainHtml(Editor.getHTML()) === original;
        return { pass: both && same && pending && restored, notes: JSON.stringify({ both, same, pending, restored, html1, html2 }) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_column_in_a_fixed_width_table_stays_a_rejectable_insertion',
    description: 'Dans un tableau aux largeurs fixées, les largeurs que le widget recalcule après l\'ajout ne sont pas des suggestions : les cases ajoutées gardent leur marque d\'insertion (« Tout refuser » retire la colonne), aucune case ne reçoit de marque de modification, et Annuler rend les largeurs d\'origine',
    run: async (h) => {
      try {
        await loadTable(h, TABLE_FIXED_WIDTHS, 'Nom', true);
        await pressTableButton(h, 'col-after');
        await h.sleep(500);
        const html = Editor.getHTML();
        const insertions = (html.match(/data-tc-insertion/g) || []).length;
        const modifications = (html.match(/data-tc-modification/g) || []).length;
        EditorCore.getEditor().commands.undo();
        await h.sleep(300);
        const widthsBack = (Editor.getHTML().match(/colwidth="(\d+)"/g) || []).join(',') === 'colwidth="200",colwidth="400",colwidth="200",colwidth="400"';
        EditorCore.getEditor().commands.redo();
        await h.sleep(300);
        await h.clickButton('v2-btn-reject-all');
        await h.sleep(300);
        const twoColumns = cellRows().every(cells => cells.length === 2) && !Editor.hasPendingTrackedChanges();
        return { pass: insertions === 2 && modifications === 0 && widthsBack && twoColumns, notes: JSON.stringify({ insertions, modifications, widthsBack, twoColumns }) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_column_through_a_merged_cell_add_resolves_delete_is_greyed',
    description: 'Une colonne ajoutée à travers une case fusionnée s\'accepte et se refuse proprement (colspan rendu à l\'identique au refus) ; « Supprimer la colonne » est grisé avec une info-bulle dans ce cas (aria-disabled) et ne fait rien, mais reste actif suivi coupé',
    run: async (h) => {
      try {
        await loadTable(h, TABLE_MERGED, 'b2', true);
        const before = plainHtml(Editor.getHTML());
        const delBtn = () => document.querySelector('.v2-floating-toolbar button[data-action="col-del"]');
        const greyed = !!delBtn() && delBtn().getAttribute('aria-disabled') === 'true' && delBtn().classList.contains('is-disabled') && delBtn().title.indexOf('fusionn') !== -1;
        await pressTableButton(h, 'col-del');
        const untouched = plainHtml(Editor.getHTML()) === before && !Editor.hasPendingTrackedChanges();
        // Hors de la case fusionnée (colonne 3) : actif.
        await placeInCell(h, 'c2');
        const freeColumn = delBtn().getAttribute('aria-disabled') === 'false' && delBtn().title === 'Supprimer la colonne';
        // Suivi coupé : actif aussi sous la case fusionnée.
        Editor.setTrackChanges(false);
        await placeInCell(h, 'b2');
        const enabledUntracked = delBtn().getAttribute('aria-disabled') === 'false';
        Editor.setTrackChanges(true);
        await h.sleep(100);
        // Ajout à travers la case fusionnée : accepté puis refusé.
        const out = {};
        for (const [name, resolveId] of [['accept', 'v2-btn-accept-all'], ['reject', 'v2-btn-reject-all']]) {
          await loadTable(h, TABLE_MERGED, 'b2', true);
          await pressTableButton(h, 'col-before');
          await h.clickButton(resolveId);
          await h.sleep(250);
          const html = Editor.getHTML();
          const clean = !Editor.hasPendingTrackedChanges() && html.indexOf('data-tc-') === -1;
          out[name] = clean && (name === 'accept' ? cellRows().map(c => c.length).join() === '2,4' && /colspan="3"/.test(html) : plainHtml(html) === before);
        }
        return { pass: greyed && untouched && freeColumn && enabledUntracked && out.accept && out.reject, notes: JSON.stringify({ greyed, untouched, freeColumn, enabledUntracked, out }) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_column_commands_without_suivi_leave_no_trace',
    description: 'Suivi coupé : les trois boutons de colonne agissent tout de suite, sans aucune marque ni attribut data-tc-* dans le HTML enregistré',
    run: async (h) => {
      try {
        await loadTable(h, TABLE_3X2, 'b1', false);
        await pressTableButton(h, 'col-after');
        const afterAdd = cellRows().map(c => c.length).join();
        await pressTableButton(h, 'col-del');
        const afterDel = cellRows().map(c => c.length).join();
        const html = Editor.getHTML();
        const clean = html.indexOf('data-tc-') === -1 && html.indexOf('<ins') === -1 && html.indexOf('<del') === -1 && !Editor.hasPendingTrackedChanges();
        return { pass: afterAdd === '4,4' && afterDel === '3,3' && clean, notes: JSON.stringify({ afterAdd, afterDel, clean }) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  // === Lignes d'un tableau avec le suivi (demande d'Antoine du 01/10, carte « Faire marcher aussi Ligne avant / après et Supprimer la ligne avec le suivi ? », « Corriger ») ===
  // Même défaut que les colonnes avant leur correction : la marque que le suivi pose sur la LIGNE est dessinée par ProseMirror en <ins> / <del> autour du <tr>, donc enfant direct du
  // <tbody>. Sans règle, cet élément en ligne sortait la ligne du tableau (une bande de 22 à 49 px de large, au lieu de la ligne pleine largeur), et le HTML enregistré
  // (`<tbody><ins><tr>`) ne survivait pas à l'analyseur HTML du navigateur, qui écarte l'élément étranger : à la réouverture la ligne ajoutée n'était plus refusable, la ligne
  // supprimée revenait comme si de rien n'était. La marque s'écrit maintenant en attribut de la ligne (<tr data-tc-insertion="3">), les enveloppes vivantes sont mises en page
  // par `display: contents` et les cases de la ligne portent la teinte des cases d'une colonne suivie.
  const TABLE_ROWS = '<table><tbody><tr><td><p>a1</p></td><td><p>b1</p></td></tr><tr><td><p>a2</p></td><td><p>b2</p></td></tr><tr><td><p>a3</p></td><td><p>b3</p></td></tr></tbody></table><p>fin</p>';
  const TABLE_ROWSPAN = '<table><tbody><tr><td rowspan="2"><p>ab</p></td><td><p>c1</p></td></tr><tr><td><p>c2</p></td></tr><tr><td><p>a3</p></td><td><p>b3</p></td></tr></tbody></table><p>fin</p>';
  const tableRowEls = () => Array.from(document.querySelectorAll('.tiptap tr'));
  const isInsertedRow = tr => tr.parentElement.tagName === 'INS';
  const isDeletedRow = tr => tr.parentElement.tagName === 'DEL';
  const rowTexts = () => tableRowEls().map(tr => tr.textContent).join('|');
  // Chaque ligne a la largeur de la première (le tableau), à 2 px près : une ligne sortie du tableau (ancien rendu : une bande étroite) fait échouer ce test.
  function rowsAreFullWidth(rows) {
    const widths = rows.map(tr => tr.getBoundingClientRect().width);
    return widths.length > 0 && widths[0] > 100 && widths.every(w => Math.abs(w - widths[0]) < 2) && rows.every(tr => tr.getBoundingClientRect().height > 10);
  }
  const tintOf = tr => Array.from(tr.querySelectorAll('td, th')).map(td => getComputedStyle(td).backgroundColor + ' ' + getComputedStyle(td).color);
  const GREEN_TINT = 'rgb(229, 246, 238) rgb(20, 108, 72)';
  const RED_TINT = 'rgb(251, 233, 233) rgb(180, 35, 24)';

  cases.push({
    id: 'trackchanges_row_buttons_add_a_marked_row_laid_out_full_width',
    description: 'Suivi actif : « Ligne avant » et « Ligne après » ajoutent une ligne marquée comme insertion (attribut de la ligne, pas d\'enveloppe dans le tableau), au bon rang, pleine largeur comme les autres et teintée de vert',
    run: async (h) => {
      try {
        const out = [];
        for (const [action, expectedIndex] of [['row-before', 1], ['row-after', 2]]) {
          await loadTable(h, TABLE_ROWS, 'a2', true);
          const btn = await pressTableButton(h, action);
          const html = Editor.getHTML();
          const rows = tableRowEls();
          const index = rows.findIndex(isInsertedRow);
          out.push({
            action,
            found: !!btn,
            marked: (html.match(/<tr[^>]* data-tc-insertion="\d+"/g) || []).length === 1,
            noWrapperInBody: !/<tbody><ins|<\/tr><ins|<\/tr><del/.test(html),
            index: index === expectedIndex,
            fourRows: rows.length === 4,
            fullWidth: rowsAreFullWidth(rows),
            tinted: index >= 0 && tintOf(rows[index]).every(t => t === GREEN_TINT),
            othersPlain: rows.filter((tr, i) => i !== index).every(tr => tintOf(tr).every(t => t !== GREEN_TINT)),
            pending: Editor.hasPendingTrackedChanges(),
            widths: rows.map(tr => Math.round(tr.getBoundingClientRect().width)).join(),
          });
        }
        return { pass: out.every(o => Object.keys(o).every(k => k === 'action' || k === 'widths' || o[k] === true)), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_row_delete_button_marks_a_struck_tinted_row_and_keeps_it',
    description: 'Suivi actif : « Supprimer la ligne » garde la ligne dans le tableau, marquée supprimée (attribut de la ligne), barrée et teintée de rouge, pleine largeur comme les autres',
    run: async (h) => {
      try {
        await loadTable(h, TABLE_ROWS, 'a2', true);
        const btn = await pressTableButton(h, 'row-del');
        const html = Editor.getHTML();
        const rows = tableRowEls();
        const index = rows.findIndex(isDeletedRow);
        const struck = index >= 0 && Array.from(rows[index].querySelectorAll('td')).every(td => getComputedStyle(td).textDecorationLine.indexOf('line-through') !== -1);
        const checks = {
          found: !!btn,
          marked: (html.match(/<tr[^>]* data-tc-deletion="\d+"/g) || []).length === 1,
          noWrapperInBody: !/<tbody><ins|<\/tr><ins|<\/tr><del/.test(html),
          threeRows: rows.length === 3,
          index: index === 1,
          fullWidth: rowsAreFullWidth(rows),
          tinted: index >= 0 && tintOf(rows[index]).every(t => t === RED_TINT),
          struck,
          textKept: rowTexts() === 'a1b1|a2b2|a3b3',
          pending: Editor.hasPendingTrackedChanges(),
        };
        return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify(checks) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_row_accept_all_applies_and_reject_all_restores',
    description: '« Tout accepter » rend réelle la ligne ajoutée et retire la ligne supprimée ; « Tout refuser » retire la ligne ajoutée et rend la ligne supprimée : plus aucune marque, tableau rectangulaire',
    run: async (h) => {
      try {
        const out = {};
        for (const [name, action, resolveId, expectedRows] of [
          ['addAccept', 'row-after', 'v2-btn-accept-all', 4], ['addReject', 'row-after', 'v2-btn-reject-all', 3],
          ['delAccept', 'row-del', 'v2-btn-accept-all', 2], ['delReject', 'row-del', 'v2-btn-reject-all', 3],
        ]) {
          await loadTable(h, TABLE_ROWS, 'a2', true);
          const before = plainHtml(Editor.getHTML());
          await pressTableButton(h, action);
          await h.clickButton(resolveId);
          await h.sleep(250);
          const html = Editor.getHTML();
          const clean = !Editor.hasPendingTrackedChanges() && html.indexOf('data-tc-') === -1 && html.indexOf('<ins') === -1 && html.indexOf('<del') === -1;
          const rectangular = tableRowEls().length === expectedRows && cellRows().every(cells => cells.length === 2);
          const restored = expectedRows === 3 ? plainHtml(html) === before : true;
          const kept = name === 'delAccept' ? rowTexts() === 'a1b1|a3b3' : true;
          out[name] = clean && rectangular && restored && kept;
        }
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_row_undo_and_redo',
    description: 'Annuler défait une ligne ajoutée ou supprimée avec le suivi d\'un seul coup (tableau et marques tels qu\'avant), Rétablir la remet',
    run: async (h) => {
      try {
        const out = {};
        for (const action of ['row-after', 'row-del']) {
          await loadTable(h, TABLE_ROWS, 'a2', true);
          const before = plainHtml(Editor.getHTML());
          await pressTableButton(h, action);
          const pending = plainHtml(Editor.getHTML());
          const ed = EditorCore.getEditor();
          ed.commands.undo();
          await h.sleep(150);
          const undone = plainHtml(Editor.getHTML()) === before && !Editor.hasPendingTrackedChanges();
          ed.commands.redo();
          await h.sleep(150);
          const redone = plainHtml(Editor.getHTML()) === pending && Editor.hasPendingTrackedChanges();
          out[action] = undone && redone;
        }
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_row_suggestions_survive_the_html_round_trip',
    description: 'Une ligne ajoutée et une ligne supprimée en attente se retrouvent à l\'identique, teintées, après Editor.getHTML() puis Editor.setHTML() (le chemin de l\'enregistrement), et « Tout refuser » rend alors le tableau d\'origine',
    run: async (h) => {
      try {
        await loadTable(h, TABLE_ROWS, 'a2', true);
        const original = plainHtml(Editor.getHTML());
        await pressTableButton(h, 'row-after');
        await placeInCell(h, 'a3');
        await pressTableButton(h, 'row-del');
        const html1 = Editor.getHTML();
        const both = /<tr[^>]* data-tc-insertion/.test(html1) && /<tr[^>]* data-tc-deletion/.test(html1);
        Editor.setHTML(html1);
        await h.sleep(250);
        const html2 = Editor.getHTML();
        const same = html2 === html1;
        const pending = Editor.hasPendingTrackedChanges();
        const rows = tableRowEls();
        const tinted = rows.filter(isInsertedRow).length === 1 && rows.filter(isDeletedRow).length === 1 && rowsAreFullWidth(rows);
        await h.clickButton('v2-btn-reject-all');
        await h.sleep(250);
        const restored = plainHtml(Editor.getHTML()) === original;
        return { pass: both && same && pending && tinted && restored, notes: JSON.stringify({ both, same, pending, tinted, restored, html1, html2 }) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_row_through_a_merged_cell_add_resolves_delete_is_greyed',
    description: 'Une ligne ajoutée à travers une case fusionnée en hauteur s\'accepte et se refuse proprement (rowspan rendu à l\'identique au refus) ; « Supprimer la ligne » est grisé avec une info-bulle dans ce cas (aria-disabled) et ne fait rien, actif ailleurs et suivi coupé',
    run: async (h) => {
      try {
        await loadTable(h, TABLE_ROWSPAN, 'c2', true);
        const before = plainHtml(Editor.getHTML());
        const delBtn = () => document.querySelector('.v2-floating-toolbar button[data-action="row-del"]');
        const isGreyed = () => !!delBtn() && delBtn().getAttribute('aria-disabled') === 'true' && delBtn().classList.contains('is-disabled') && delBtn().title.indexOf('fusionn') !== -1;
        const greyedBelow = isGreyed();
        await pressTableButton(h, 'row-del');
        const untouched = plainHtml(Editor.getHTML()) === before && !Editor.hasPendingTrackedChanges();
        await placeInCell(h, 'c1');
        const greyedFirst = isGreyed();
        // Hors de la case fusionnée (ligne 3) : actif.
        await placeInCell(h, 'a3');
        const freeRow = delBtn().getAttribute('aria-disabled') === 'false' && delBtn().title === 'Supprimer la ligne';
        // Suivi coupé : actif aussi sous la case fusionnée.
        Editor.setTrackChanges(false);
        await placeInCell(h, 'c2');
        const enabledUntracked = delBtn().getAttribute('aria-disabled') === 'false';
        Editor.setTrackChanges(true);
        await h.sleep(100);
        // Ajout à travers la case fusionnée : accepté puis refusé.
        const out = {};
        for (const [name, resolveId] of [['accept', 'v2-btn-accept-all'], ['reject', 'v2-btn-reject-all']]) {
          await loadTable(h, TABLE_ROWSPAN, 'c1', true);
          await pressTableButton(h, 'row-after');
          await h.clickButton(resolveId);
          await h.sleep(250);
          const html = Editor.getHTML();
          const clean = !Editor.hasPendingTrackedChanges() && html.indexOf('data-tc-') === -1;
          out[name] = clean && (name === 'accept' ? tableRowEls().length === 4 && /rowspan="3"/.test(html) : plainHtml(html) === before);
        }
        return { pass: greyedBelow && untouched && greyedFirst && freeRow && enabledUntracked && out.accept && out.reject, notes: JSON.stringify({ greyedBelow, untouched, greyedFirst, freeRow, enabledUntracked, out }) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_row_commands_without_suivi_leave_no_trace',
    description: 'Suivi coupé : les trois boutons de ligne agissent tout de suite, sans aucune marque ni attribut data-tc-* dans le HTML enregistré',
    run: async (h) => {
      try {
        await loadTable(h, TABLE_ROWS, 'a2', false);
        await pressTableButton(h, 'row-after');
        const afterAdd = tableRowEls().length;
        await pressTableButton(h, 'row-del');
        const afterDel = tableRowEls().length;
        const html = Editor.getHTML();
        const clean = html.indexOf('data-tc-') === -1 && html.indexOf('<ins') === -1 && html.indexOf('<del') === -1 && !Editor.hasPendingTrackedChanges();
        return { pass: afterAdd === 4 && afterDel === 3 && clean, notes: JSON.stringify({ afterAdd, afterDel, clean }) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  // Déplacement d'une image en calque (choix d'Antoine, 01/10 : « le déplacement d'une image laisse une trace, quel que soit le mode de déplacement ») : EditorNodes.moveImageNode est la
  // voie commune du glisser de la NodeView et des flèches du clavier (leurs parcours à la vraie souris et au vrai clavier : imageZoomMouse, imageArrowsKeyboard). Le suivi s'active APRÈS
  // la pose de l'image : l'insérer suivi en ferait déjà une insertion suggérée.
  const IMG_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  async function layeredImageDocument(h, trackOn) {
    await h.resetEditor();
    await disableTrackChangesIfOn(h);
    Editor.setHTML('<p>Texte </p><p>Une deuxième ligne.</p>');
    const ed = EditorCore.getEditor();
    ed.commands.setTextSelection(6);
    ed.commands.insertContent({ type: 'editorImage', attrs: { src: IMG_PNG, alt: '', width: '120px', layer: 'front', left: 50, top: 40, pageIndex: 0, pageLeftPt: 37.5, pageTopPt: 30 } });
    await h.sleep(150);
    if (trackOn) await enableTrackChanges(h);
    return ed;
  }
  function imagesState() {
    const ed = EditorCore.getEditor();
    const images = [];
    ed.state.doc.descendants((node, pos) => {
      if (node.type.name !== 'editorImage') return;
      const marks = node.marks.map(m => m.type.name);
      images.push({ pos, left: node.attrs.left, top: node.attrs.top, pageLeftPt: node.attrs.pageLeftPt, deleted: marks.includes('deletion'), inserted: marks.includes('insertion'), marks });
    });
    const sel = ed.state.selection;
    return { images, selImage: !!(sel.node && sel.node.type.name === 'editorImage'), selFrom: sel.from };
  }
  const firstImagePos = () => imagesState().images[0].pos;

  cases.push({
    id: 'trackchanges_image_move_leaves_a_struck_original_and_an_inserted_copy',
    description: "Suivi actif : déplacer une image en calque laisse l'original en suppression suggérée à sa place et la copie en insertion suggérée à la nouvelle position, resélectionnée ; l'une barrée et estompée au cadre rouge en tirets, l'autre au cadre vert plein ; « Tout accepter » garde la copie seule",
    run: async (h) => {
      try {
        const ed = await layeredImageDocument(h, true);
        const wrote = EditorNodes.moveImageNode(ed, firstImagePos(), { left: 80, top: 60, pageLeftPt: 60 });
        await h.sleep(120);
        const st = imagesState();
        const orig = st.images.find(i => i.deleted);
        const copy = st.images.find(i => i.inserted);
        const structure = wrote === true && st.images.length === 2 && !!orig && !!copy && orig.left === 50 && orig.top === 40 && copy.left === 80 && copy.top === 60 && copy.pageLeftPt === 60;
        const selectedCopy = !!copy && st.selImage && st.selFrom === copy.pos;
        const del = document.querySelector('.tiptap del img.editor-image');
        const ins = document.querySelector('.tiptap ins img.editor-image');
        const cs = el => (el ? getComputedStyle(el) : null);
        const cues = !!del && !!ins && cs(del).outlineStyle === 'dashed' && cs(del).outlineColor === 'rgb(180, 35, 24)' && Number(cs(del).opacity) < 0.6 && cs(ins).outlineStyle === 'solid' && cs(ins).outlineColor === 'rgb(20, 108, 72)' && Number(cs(ins).opacity) === 1;
        const pending = Editor.hasPendingTrackedChanges();
        await h.clickButton('v2-btn-accept-all');
        await h.sleep(120);
        const after = imagesState();
        const accepted = after.images.length === 1 && after.images[0].marks.length === 0 && after.images[0].left === 80 && after.images[0].top === 60 && !Editor.hasPendingTrackedChanges();
        return { pass: structure && selectedCopy && cues && pending && accepted, notes: JSON.stringify({ wrote, structure, selectedCopy, cues, pending, accepted, st, after }) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_image_move_reject_all_restores_the_original_position',
    description: "Suivi actif : « Tout refuser » après un déplacement d'image rend l'original seul, à sa position d'avant, sans marque",
    run: async (h) => {
      try {
        const ed = await layeredImageDocument(h, true);
        EditorNodes.moveImageNode(ed, firstImagePos(), { left: 130, top: 90, pageLeftPt: 97.5 });
        await h.sleep(120);
        const moved = imagesState().images.length === 2;
        await h.clickButton('v2-btn-reject-all');
        await h.sleep(120);
        const st = imagesState();
        const restored = st.images.length === 1 && st.images[0].marks.length === 0 && st.images[0].left === 50 && st.images[0].top === 40 && st.images[0].pageLeftPt === 37.5 && !Editor.hasPendingTrackedChanges();
        return { pass: moved && restored, notes: JSON.stringify({ moved, st }) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_image_move_survives_save_and_reopen',
    description: "Suivi actif : la trace d'un déplacement d'image est enregistrée dans le HTML du modèle (<del> puis <ins> autour de l'image, avec son calque, sa position et sa grille page) et retrouvée à l'identique à la réouverture ; « Tout refuser » rend alors l'original",
    run: async (h) => {
      try {
        const ed = await layeredImageDocument(h, true);
        EditorNodes.moveImageNode(ed, firstImagePos(), { left: 80, top: 60, pageLeftPt: 60 });
        await h.sleep(120);
        const summary = st => JSON.stringify(st.images.map(i => [i.left, i.top, i.pageLeftPt, i.deleted, i.inserted]));
        const before = imagesState();
        const html = Editor.getHTML();
        const written = /<del data-id="[^"]+"><img[^>]*data-layer="front"[^>]*><\/del><ins data-id="[^"]+"><img[^>]*data-layer="front"[^>]*><\/ins>/.test(html);
        Editor.setHTML(html);
        await h.sleep(250);
        const after = imagesState();
        const identical = before.images.length === 2 && summary(after) === summary(before);
        const pending = Editor.hasPendingTrackedChanges();
        await h.clickButton('v2-btn-reject-all');
        await h.sleep(120);
        const rejected = imagesState();
        const restored = rejected.images.length === 1 && rejected.images[0].marks.length === 0 && rejected.images[0].left === 50 && rejected.images[0].top === 40 && rejected.images[0].pageLeftPt === 37.5 && !Editor.hasPendingTrackedChanges();
        return { pass: written && identical && pending && restored, notes: JSON.stringify({ written, identical, pending, restored, before, after, rejected }) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_image_move_of_an_inserted_copy_stays_in_place',
    description: "Suivi actif : déplacer une seconde fois l'image (la copie déjà insérée) la déplace en place, sans empiler une autre trace ; l'original barré ne bouge pas, même si on essaie",
    run: async (h) => {
      try {
        const ed = await layeredImageDocument(h, true);
        EditorNodes.moveImageNode(ed, firstImagePos(), { left: 60, top: 40 });
        let st = imagesState();
        const copyPos = st.images.find(i => i.inserted).pos;
        const second = EditorNodes.moveImageNode(ed, copyPos, { left: 75, top: 55 });
        const third = EditorNodes.moveImageNode(ed, copyPos, { left: 90, top: 55 });
        st = imagesState();
        const orig = st.images.find(i => i.deleted);
        const copy = st.images.find(i => i.inserted);
        const onePair = st.images.length === 2 && !!orig && !!copy && st.images.filter(i => i.deleted).length === 1 && st.images.filter(i => i.inserted).length === 1;
        const inPlace = !!copy && copy.left === 90 && copy.top === 55 && !!orig && orig.left === 50 && orig.top === 40;
        const selected = !!copy && st.selImage && st.selFrom === copy.pos;
        const txBefore = EditorCore.getEditor().state.doc;
        const moveOriginal = EditorNodes.moveImageNode(ed, orig.pos, { left: 10, top: 10 });
        const originalUntouched = moveOriginal === false && EditorCore.getEditor().state.doc === txBefore;
        return { pass: second === true && third === true && onePair && inPlace && selected && originalUntouched, notes: JSON.stringify({ second, third, onePair, inPlace, selected, moveOriginal, originalUntouched, st }) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_image_move_writes_nothing_when_no_value_changes',
    description: "Un déplacement qui ne change aucune valeur (un simple clic sur l'image déjà sélectionnée, une flèche contre le bord de la page) n'écrit rien : même document, suivi actif ou non, aucune suggestion",
    run: async (h) => {
      try {
        let ed = await layeredImageDocument(h, false);
        const docOff = ed.state.doc;
        const sameOff = EditorNodes.moveImageNode(ed, firstImagePos(), { left: 50, top: 40, pageIndex: 0, pageLeftPt: 37.5, pageTopPt: 30 });
        const untouchedOff = sameOff === false && ed.state.doc === docOff;
        await enableTrackChanges(h);
        const docOn = ed.state.doc;
        const sameOn = EditorNodes.moveImageNode(ed, firstImagePos(), { left: 50, top: 40, pageIndex: 0, pageLeftPt: 37.5, pageTopPt: 30 });
        const untouchedOn = sameOn === false && ed.state.doc === docOn && !Editor.hasPendingTrackedChanges() && imagesState().images.length === 1;
        return { pass: untouchedOff && untouchedOn, notes: JSON.stringify({ sameOff, untouchedOff, sameOn, untouchedOn }) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_image_move_without_suivi_leaves_no_trace',
    description: "Suivi coupé : déplacer une image la déplace tout simplement (une image, sans marque, rien en attente), toujours sélectionnée",
    run: async (h) => {
      await h.resetEditor();
      const ed = await layeredImageDocument(h, false);
      const wrote = EditorNodes.moveImageNode(ed, firstImagePos(), { left: 80, top: 60, pageLeftPt: 60 });
      await h.sleep(120);
      const st = imagesState();
      const one = st.images.length === 1 && st.images[0].marks.length === 0 && st.images[0].left === 80 && st.images[0].top === 60 && st.images[0].pageLeftPt === 60;
      return { pass: wrote === true && one && st.selImage && !Editor.hasPendingTrackedChanges() && Editor.getHTML().indexOf('<ins') === -1 && Editor.getHTML().indexOf('<del') === -1, notes: JSON.stringify({ wrote, st }) };
    },
  });

  // === Accepter ou refuser UNE modification (demande d'Antoine du 04/10 : « cliquer sur la zone modifiée et n'accepter que celle-là ») ===
  // La barre du haut ne savait que « Tout accepter » et « Tout refuser ». Un clic sur une modification ouvre maintenant une petite barre « Accepter / Refuser » sous le curseur
  // (js/floating-toolbars.js:wireSuggestionFloatingToolbar) : elle ne traite que cette suggestion - avec tout ce qui en fait partie : l'ancien texte ET le nouveau d'un remplacement, les
  // deux bouts d'une suppression à cheval sur deux paragraphes, toutes les cases d'une colonne - en UNE transaction (un seul Annuler). Les parcours à la vraie souris sont dans le script
  // Node suggestionBarMouse ; ici, la barre est pressée comme le fait la souris (mousedown, js/editor-core.js:createFloatingPanel).
  const suggestBar = () => document.querySelector('.v2-suggest-toolbar');
  const barVisible = () => !!suggestBar() && suggestBar().classList.contains('visible');
  async function pressBarButton(h, action) {
    const btn = suggestBar() && suggestBar().querySelector('button[data-action="' + action + '"]');
    if (btn) btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    await h.sleep(250);
    return btn;
  }
  // Position du `offset`-ième caractère du premier texte qui contient `text`.
  function textPos(text, offset) {
    let pos = -1;
    EditorCore.getEditor().state.doc.descendants((node, p) => { if (pos < 0 && node.isText && node.text.includes(text)) pos = p + node.text.indexOf(text) + offset; });
    if (pos < 0) throw new Error('texte « ' + text + ' » introuvable');
    return pos;
  }
  // Le curseur (ou la sélection de `from` à `to`) posé comme le fait un clic : le focus d'abord - la barre se met à jour sur la transaction de sélection, et seulement si l'éditeur a le focus.
  async function selectDoc(h, from, to) {
    const ed = EditorCore.getEditor();
    ed.view.focus();
    ed.view.dispatch(ed.state.tr.setSelection(EditorCore.getTextSelectionClass().create(ed.state.doc, from, to == null ? from : to)));
    await h.sleep(150);
  }
  const caretIn = (h, text, offset) => selectDoc(h, textPos(text, offset));
  // Un document, suivi allumé, avec un ajout tapé au bout de chaque paragraphe donné : [texte du paragraphe, ajout].
  async function documentWithInsertions(h, html, additions) {
    await h.resetEditor();
    await disableTrackChangesIfOn(h);
    Editor.setHTML(html);
    await h.sleep(200);
    Editor.setTrackChanges(true);
    for (const [text, add] of additions) { await caretIn(h, text, text.length); await h.typeText(add); }
  }
  const insCount = html => (html.match(/<ins /g) || []).length;
  // La position de la première case (ou ligne) portant une marque `markName`, `n` fois ignorée, et celle de son premier paragraphe.
  function markedNodePos(typeName, markName, skip) {
    let pos = -1;
    let seen = 0;
    EditorCore.getEditor().state.doc.descendants((node, p) => { if (node.type.name === typeName && node.marks.some(m => m.type.name === markName) && seen++ === (skip || 0) && pos < 0) pos = p; });
    if (pos < 0) throw new Error(typeName + ' marqué ' + markName + ' introuvable');
    return pos;
  }

  cases.push({
    id: 'trackchanges_bar_accepts_or_rejects_only_the_touched_suggestion',
    description: "Trois ajouts en attente : le curseur dans le premier ouvre la barre « Accepter / Refuser », « Accepter » ne résout que celui-là (texte gardé, marque retirée, barre fermée) et les deux autres restent en attente, suivi coupé ou non ; « Refuser » sur le deuxième retire son texte et laisse le troisième ; Annuler rend le deuxième d'un seul coup",
    run: async (h) => {
      try {
        await documentWithInsertions(h, '<p>Alpha beta</p><p>Gamma delta</p><p>Epsilon zeta</p>', [['Alpha beta', ' XX'], ['Gamma delta', ' YY'], ['Epsilon zeta', ' ZZ']]);
        const three = insCount(Editor.getHTML()) === 3;
        await caretIn(h, ' XX', 2);
        const opened = barVisible();
        await pressBarButton(h, 'accept');
        const html1 = Editor.getHTML();
        const first = html1.indexOf('<p>Alpha beta XX</p>') !== -1 && insCount(html1) === 2;
        const closed = !barVisible();
        // Suivi coupé : des suggestions restent à résoudre, la barre fonctionne de même.
        Editor.setTrackChanges(false);
        await h.sleep(100);
        await caretIn(h, ' YY', 2);
        const openedUntracked = barVisible();
        await pressBarButton(h, 'reject');
        const html2 = Editor.getHTML();
        const second = html2.indexOf('<p>Gamma delta</p>') !== -1 && html2.indexOf('YY') === -1 && insCount(html2) === 1 && html2.indexOf('ZZ') !== -1;
        await h.sleep(700);
        EditorCore.getEditor().commands.undo();
        await h.sleep(200);
        const html3 = Editor.getHTML();
        const undone = /<ins [^>]*> YY<\/ins>/.test(html3) && insCount(html3) === 2 && html3.indexOf('<p>Alpha beta XX</p>') !== -1;
        return { pass: three && opened && first && closed && openedUntracked && second && undone, notes: JSON.stringify({ three, opened, first, closed, openedUntracked, second, undone, html3 }) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  // Le même parcours en français, puis dans une page qui démarre en anglais : les libellés et les info-bulles de la barre sont écrits dans la langue de la page.
  const suggestionBarCase = {
    id: 'trackchanges_bar_opens_on_a_suggestion_below_the_caret_and_stays_closed_while_typing',
    description: "La barre s'ouvre quand le curseur touche une suggestion (ajout ou suppression), SOUS le curseur et dans la fenêtre ; elle se ferme sur un texte sans suggestion, reste fermée pendant la frappe (même collée au bout de l'ajout) et se rouvre au déplacement suivant ; sans focus dans l'éditeur elle reste fermée ; libellés et info-bulles sont écrits dans la langue de la page, au pluriel pour une sélection de plusieurs modifications",
    run: async (h) => {
      try {
        await documentWithInsertions(h, '<p>Garder ceci, retirer cela, fin.</p><p>Autre paragraphe.</p>', [['Autre paragraphe.', ' Ajout.']]);
        const from = textPos('retirer cela', 0);
        await selectDoc(h, from, from + 'retirer cela'.length);
        document.execCommand('delete');
        await h.sleep(150);
        const closedAfterDelete = !barVisible();
        const none = !(await (async () => { await caretIn(h, 'Garder', 2); return barVisible(); })());
        await caretIn(h, 'retirer cela', 3);
        const onDeletion = barVisible();
        const ed = EditorCore.getEditor();
        const caret = ed.view.coordsAtPos(ed.state.selection.head);
        const rect = suggestBar().getBoundingClientRect();
        const below = rect.top >= caret.bottom - 1 && rect.left >= 0 && rect.right <= window.innerWidth && rect.bottom <= window.innerHeight;
        await caretIn(h, ' Ajout.', 7);
        const atEnd = barVisible();
        await h.typeText('abc');
        const closedWhileTyping = !barVisible();
        await caretIn(h, 'Garder', 2);
        await caretIn(h, ' Ajout.', 3);
        const reopened = barVisible();
        const titleOne = suggestBar().querySelector('button[data-action="accept"]').title;
        // Une sélection qui recouvre les deux suggestions : l'info-bulle passe au pluriel.
        await selectDoc(h, textPos('retirer cela', 2), textPos(' Ajout.', 3));
        const titleMany = suggestBar().querySelector('button[data-action="reject"]').title;
        // Hors du texte (le focus ailleurs) : la sélection peut bouger, la barre ne s'ouvre pas.
        document.activeElement && document.activeElement.blur && document.activeElement.blur();
        ed.view.dispatch(ed.state.tr.setSelection(EditorCore.getTextSelectionClass().create(ed.state.doc, textPos('retirer cela', 3))));
        await h.sleep(150);
        const noFocusClosed = !barVisible();
        await caretIn(h, ' Ajout.', 3);
        // Les deux boutons de la décision (le bouton « Commenter » de la barre a son propre essai : suggestionCommentMouse).
        const labels = ['accept', 'reject'].map(a => suggestBar().querySelector('button[data-action="' + a + '"]').textContent).join('');
        const want = I18n.getLang() === 'en'
          ? { labels: 'AcceptReject', one: 'Accept this change', many: 'Reject these changes' }
          : { labels: 'AccepterRefuser', one: 'Accepter cette modification', many: 'Refuser ces modifications' };
        const checks = { closedAfterDelete, none, onDeletion, below, atEnd, closedWhileTyping, reopened, titleOne: titleOne === want.one, titleMany: titleMany === want.many, noFocusClosed, labels: labels === want.labels };
        return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify(checks) + ' titres=' + titleOne + ' / ' + titleMany + ' / ' + labels + ' barre=' + JSON.stringify(rect) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  };
  cases.push(suggestionBarCase, Object.assign({}, suggestionBarCase, {
    id: 'trackchanges_bar_speaks_english_in_an_english_page',
    lang: 'en',
    description: "Page qui démarre en anglais : la barre « Accept / Reject » d'une suggestion écrit ses libellés et ses info-bulles en anglais (« Accept this change », « Reject these changes » pour une sélection qui en recouvre deux), en s'ouvrant et se fermant comme en français",
  }));

  cases.push({
    id: 'trackchanges_bar_stays_closed_while_the_editor_has_no_box',
    description: "Le curseur sur une suggestion, l'éditeur masqué (Lecture, résumé d'un macro-modèle) : une transaction qui arrive alors (le blur d'un clic sur « Lecture ») ne rouvre pas la barre, qui se posait en haut à gauche ; l'éditeur revenu, la barre se rouvre",
    run: async (h) => {
      try {
        await documentWithInsertions(h, '<p>Alpha beta</p><p>Gamma delta</p>', [['Alpha beta', ' XX']]);
        await caretIn(h, ' XX', 2);
        const ed = EditorCore.getEditor();
        const opened = barVisible();
        const container = document.getElementById('editor-container');
        const display = container.style.display;
        container.style.display = 'none';
        // Dans la même tâche : le focus n'a pas encore quitté l'éditeur, seule sa boîte a disparu.
        ed.view.dispatch(ed.state.tr.setSelection(EditorCore.getTextSelectionClass().create(ed.state.doc, textPos(' XX', 1))));
        const stillFocused = ed.view.hasFocus() && ed.view.dom.getClientRects().length === 0;
        await h.sleep(150);
        const closedHidden = !barVisible();
        container.style.display = display;
        await caretIn(h, ' XX', 2);
        const reopened = barVisible();
        const checks = { opened, stillFocused, closedHidden, reopened };
        return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify(checks) };
      } finally { document.getElementById('editor-container').style.display = ''; await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_bar_ignores_a_press_of_another_mouse_button_but_waits_for_the_left_one',
    description: "Un appui du bouton droit dans le texte ne ferme pas la barre ; un appui du bouton gauche la ferme jusqu'au relâchement (même quand la sélection bouge), puis elle se rouvre",
    run: async (h) => {
      try {
        await documentWithInsertions(h, '<p>Alpha beta</p><p>Gamma delta</p>', [['Alpha beta', ' XX']]);
        await caretIn(h, ' XX', 2);
        const ed = EditorCore.getEditor();
        const move = n => ed.view.dispatch(ed.state.tr.setSelection(EditorCore.getTextSelectionClass().create(ed.state.doc, textPos(' XX', n))));
        const opened = barVisible();
        ed.view.dom.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 2 }));
        move(1);
        await h.sleep(120);
        const rightKeepsIt = barVisible();
        document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 2 }));
        await h.sleep(120);
        const rightRelease = barVisible();
        ed.view.dom.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
        move(2);
        await h.sleep(120);
        const leftClosesIt = !barVisible();
        document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
        await h.sleep(150);
        const reopened = barVisible();
        const checks = { opened, rightKeepsIt, rightRelease, leftClosesIt, reopened };
        return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify(checks) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_bar_resolves_a_replacement_and_a_deletion_across_paragraphs_as_one',
    description: "Un remplacement (l'ancien texte barré ET le nouveau) se résout d'un seul clic depuis l'un ou l'autre ; une suppression à cheval sur deux paragraphes aussi - accepter fusionne les deux paragraphes, refuser les rend tels quels ; un gras posé sur un mot (supprimé + inséré) de même",
    run: async (h) => {
      try {
        const out = {};
        // Le texte neuf ne partage ni début ni fin avec l'ancien : sur une sélection, execCommand('insertText') laisse au navigateur le calcul de ce qui a changé (« changer » -> « modifier » donne
        // « chang » barré, « modifi » ajouté, « er » intact), ce qui n'est plus un remplacement de mot.
        const replace = async (button, caretText) => {
          await h.resetEditor();
          await disableTrackChangesIfOn(h);
          Editor.setHTML('<p>Un mot à changer ici</p>');
          await h.sleep(200);
          Editor.setTrackChanges(true);
          const from = textPos('changer', 0);
          await selectDoc(h, from, from + 'changer'.length);
          await h.typeText('nouveau');
          await caretIn(h, caretText, 3);
          await pressBarButton(h, button);
          return Editor.getHTML();
        };
        out.replaceAccept = (await replace('accept', 'nouveau')) === '<p>Un mot à nouveau ici</p>';
        out.replaceReject = (await replace('reject', 'nouveau')) === '<p>Un mot à changer ici</p>';
        out.replaceFromOld = (await replace('accept', 'changer')) === '<p>Un mot à nouveau ici</p>';
        const crossing = async (button) => {
          await h.resetEditor();
          await disableTrackChangesIfOn(h);
          Editor.setHTML('<p>Alpha beta</p><p>Gamma delta</p><p>Epsilon</p>');
          await h.sleep(200);
          Editor.setTrackChanges(true);
          await selectDoc(h, textPos('beta', 0), textPos('Gamma', 5));
          document.execCommand('delete');
          await h.sleep(150);
          await caretIn(h, 'beta', 2);
          await pressBarButton(h, button);
          return Editor.getHTML();
        };
        out.crossAccept = (await crossing('accept')) === '<p>Alpha delta</p><p>Epsilon</p>';
        out.crossReject = (await crossing('reject')) === '<p>Alpha beta</p><p>Gamma delta</p><p>Epsilon</p>';
        const bold = async (button) => {
          await h.resetEditor();
          await disableTrackChangesIfOn(h);
          Editor.setHTML('<p>Un mot important ici</p>');
          await h.sleep(200);
          Editor.setTrackChanges(true);
          const from = textPos('important', 0);
          await selectDoc(h, from, from + 'important'.length);
          EditorCore.getEditor().chain().focus().toggleBold().run();
          await h.sleep(150);
          await caretIn(h, 'important', 3);
          await pressBarButton(h, button);
          return Editor.getHTML();
        };
        out.boldAccept = (await bold('accept')) === '<p>Un mot <strong>important</strong> ici</p>';
        out.boldReject = (await bold('reject')) === '<p>Un mot important ici</p>';
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_bar_resolves_a_whole_column_or_row_from_one_cell',
    description: "Depuis UNE case d'une colonne ou d'une ligne ajoutée ou supprimée avec le suivi, la barre résout la colonne ou la ligne entière (une marque par case, un id chacune) : plus aucune marque, tableau rectangulaire, d'un seul Annuler ; à travers une case fusionnée, refuser rend aussi sa largeur ou sa hauteur à la case, accepter garde la nouvelle",
    run: async (h) => {
      try {
        const out = {};
        for (const [name, table, caretText, action, button, columns, rows] of [
          ['colAddAccept', TABLE_3X2, 'b1', 'col-after', 'accept', 4, 2], ['colAddReject', TABLE_3X2, 'b1', 'col-after', 'reject', 3, 2],
          ['colDelAccept', TABLE_3X2, 'b1', 'col-del', 'accept', 2, 2], ['colDelReject', TABLE_3X2, 'b1', 'col-del', 'reject', 3, 2],
        ]) {
          await loadTable(h, table, caretText, true);
          const before = plainHtml(Editor.getHTML());
          await pressTableButton(h, action);
          await h.sleep(600);
          // Une case de la colonne : la nouvelle (2e ligne) pour un ajout, la case supprimée pour une suppression.
          const cellPos = markedNodePos('tableCell', action === 'col-after' ? 'insertion' : 'deletion', 1);
          await selectDoc(h, cellPos + 2);
          const opened = barVisible();
          await pressBarButton(h, button);
          const html = Editor.getHTML();
          const clean = !Editor.hasPendingTrackedChanges() && html.indexOf('data-tc-') === -1;
          const rectangular = cellRows().length === rows && cellRows().every(cells => cells.length === columns);
          out[name] = opened && clean && rectangular && (columns === 3 ? plainHtml(html) === before : true);
        }
        // Un seul Annuler pour toute la colonne.
        await loadTable(h, TABLE_3X2, 'b1', true);
        await pressTableButton(h, 'col-after');
        await h.sleep(600);
        const pendingHtml = plainHtml(Editor.getHTML());
        await selectDoc(h, markedNodePos('tableCell', 'insertion', 0) + 2);
        await pressBarButton(h, 'accept');
        await h.sleep(600);
        EditorCore.getEditor().commands.undo();
        await h.sleep(200);
        out.colUndoOnce = plainHtml(Editor.getHTML()) === pendingHtml && Editor.hasPendingTrackedChanges();
        for (const [name, table, caretText, action, button, rowCount] of [
          ['rowAddAccept', TABLE_ROWS, 'a2', 'row-after', 'accept', 4], ['rowAddReject', TABLE_ROWS, 'a2', 'row-after', 'reject', 3],
          ['rowDelAccept', TABLE_ROWS, 'a2', 'row-del', 'accept', 2], ['rowDelReject', TABLE_ROWS, 'a2', 'row-del', 'reject', 3],
        ]) {
          await loadTable(h, table, caretText, true);
          const before = plainHtml(Editor.getHTML());
          await pressTableButton(h, action);
          await h.sleep(600);
          await selectDoc(h, markedNodePos('tableRow', action === 'row-after' ? 'insertion' : 'deletion', 0) + 3);
          const opened = barVisible();
          await pressBarButton(h, button);
          const html = Editor.getHTML();
          const clean = !Editor.hasPendingTrackedChanges() && html.indexOf('data-tc-') === -1;
          out[name] = opened && clean && tableRowEls().length === rowCount && cellRows().every(cells => cells.length === 2) && (rowCount === 3 ? plainHtml(html) === before : true);
        }
        for (const [name, table, caretText, action, button] of [
          ['mergedColReject', TABLE_MERGED, 'b2', 'col-before', 'reject'], ['mergedColAccept', TABLE_MERGED, 'b2', 'col-before', 'accept'],
          ['mergedRowReject', TABLE_ROWSPAN, 'c1', 'row-after', 'reject'], ['mergedRowAccept', TABLE_ROWSPAN, 'c1', 'row-after', 'accept'],
        ]) {
          await loadTable(h, table, caretText, true);
          const before = plainHtml(Editor.getHTML());
          await pressTableButton(h, action);
          await h.sleep(600);
          const isCol = action === 'col-before';
          await selectDoc(h, markedNodePos(isCol ? 'tableCell' : 'tableRow', 'insertion', 0) + (isCol ? 2 : 3));
          await pressBarButton(h, button);
          const html = Editor.getHTML();
          const clean = !Editor.hasPendingTrackedChanges() && html.indexOf('data-tc-') === -1;
          const shape = button === 'reject' ? plainHtml(html) === before
            : isCol ? cellRows().map(c => c.length).join() === '2,4' && /colspan="3"/.test(html) : tableRowEls().length === 4 && /rowspan="3"/.test(html);
          out[name] = clean && shape;
        }
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_bar_leaves_other_suggestions_and_attribute_changes_alone',
    description: "Une suppression suivie d'un paragraphe dont l'ALIGNEMENT a changé (marque de modification d'un autre id) : accepter ou refuser la suppression ne touche pas à la modification voisine, que la barre refuse à son tour en rendant l'alignement d'avant - la lib résout sinon toutes les modifications de la plage, de n'importe quelle suggestion",
    run: async (h) => {
      try {
        const build = async () => {
          await h.resetEditor();
          await disableTrackChangesIfOn(h);
          Editor.setHTML('<p>Garder retirer fin</p><p>Aligné</p><p>Fin</p>');
          await h.sleep(200);
          Editor.setTrackChanges(true);
          const from = textPos('retirer', 0);
          await selectDoc(h, from, from + 'retirer'.length);
          document.execCommand('delete');
          await h.sleep(150);
          await caretIn(h, 'Aligné', 2);
          EditorCore.getEditor().chain().focus().setTextAlign('right').run();
          await h.sleep(150);
        };
        const modificationsLeft = () => (Editor.getHTML().match(/data-type="modification"/g) || []).length;
        const out = {};
        await build();
        out.pending = insCount(Editor.getHTML()) === 0 && /<del /.test(Editor.getHTML()) && modificationsLeft() === 1;
        await caretIn(h, 'retirer', 3);
        await pressBarButton(h, 'accept');
        out.acceptKeepsModification = Editor.getHTML().indexOf('<p>Garder fin</p>') !== -1 && modificationsLeft() === 1 && /text-align: right/.test(Editor.getHTML());
        await build();
        await caretIn(h, 'retirer', 3);
        await pressBarButton(h, 'reject');
        out.rejectKeepsModification = Editor.getHTML().indexOf('<p>Garder retirer fin</p>') !== -1 && modificationsLeft() === 1 && /text-align: right/.test(Editor.getHTML());
        await caretIn(h, 'Aligné', 2);
        out.barOnModification = barVisible();
        await pressBarButton(h, 'reject');
        out.modificationRejected = modificationsLeft() === 0 && !/text-align: right/.test(Editor.getHTML()) && !Editor.hasPendingTrackedChanges();
        await build();
        await caretIn(h, 'Aligné', 2);
        await pressBarButton(h, 'accept');
        out.modificationAccepted = modificationsLeft() === 0 && /<p style="text-align: right;">Aligné<\/p>/.test(Editor.getHTML()) && /<del /.test(Editor.getHTML());
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_bar_resolves_every_suggestion_a_selection_covers',
    description: "Une sélection qui recouvre deux des trois ajouts en attente : « Accepter » les résout tous deux d'un coup et laisse le troisième ; le curseur ou la sélection sans aucune suggestion n'ouvre pas la barre et les commandes ne changent rien (document identique)",
    run: async (h) => {
      try {
        await documentWithInsertions(h, '<p>Alpha beta</p><p>Gamma delta</p><p>Epsilon zeta</p>', [['Alpha beta', ' XX'], ['Gamma delta', ' YY'], ['Epsilon zeta', ' ZZ']]);
        const ed = EditorCore.getEditor();
        await caretIn(h, 'Gamma', 2);
        const docBefore = ed.state.doc;
        const noneOpen = !barVisible();
        const noneChange = ed.commands.acceptSuggestionsAtSelection() === false && ed.commands.rejectSuggestionsAtSelection() === false && ed.state.doc === docBefore;
        await selectDoc(h, textPos(' XX', 1), textPos(' YY', 2));
        const open = barVisible();
        await pressBarButton(h, 'accept');
        const html = Editor.getHTML();
        const both = html.indexOf('<p>Alpha beta XX</p>') !== -1 && html.indexOf('<p>Gamma delta YY</p>') !== -1 && insCount(html) === 1 && html.indexOf('ZZ') !== -1;
        return { pass: noneOpen && noneChange && open && both, notes: JSON.stringify({ noneOpen, noneChange, open, both, html }) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_bar_resolves_a_last_block_marked_as_a_suggestion',
    description: "Dernier bloc du document suggéré en suppression : « Refuser » le rend et « Accepter » le retire, sans erreur de la lib (contournement du dernier nœud) et sans paragraphe-tampon laissé derrière",
    run: async (h) => {
      try {
        const out = {};
        for (const [name, button, expected] of [['reject', 'reject', '<p>Un</p><p>Dernier</p>'], ['accept', 'accept', '<p>Un</p>']]) {
          await h.resetEditor();
          await disableTrackChangesIfOn(h);
          Editor.setHTML('<p>Un</p><del data-id="5"><p>Dernier</p></del>');
          await h.sleep(250);
          const lastMarked = EditorCore.getEditor().state.doc.lastChild.marks.some(m => m.type.name === 'deletion');
          await caretIn(h, 'Dernier', 3);
          await pressBarButton(h, button);
          out[name] = lastMarked && Editor.getHTML() === expected && !Editor.hasPendingTrackedChanges();
        }
        return { pass: out.reject && out.accept, notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  // === « Tout refuser » et « Tout accepter » quand il ne reste que des réglages de paragraphe en attente (demande d'Antoine du 04/10, carte « Corriger ») ===
  // Un réglage de paragraphe suivi (l'alignement, « Garder avec le suivant ») n'est ni un texte ajouté ni un texte supprimé : c'est une marque `modification` posée sur le paragraphe. La commande de la lib
  // qui refuse (revertSuggestion) rend « rien à faire » sans y toucher quand elle n'a aucun texte à défaire, et js/track-changes-commands.js:runChunkedLibCommand, qui recommençait tant qu'une marque restait, tournait sans
  // fin : la page se figeait et le rendu montait à plusieurs Go. Chaque cas lance la commande du bouton de la barre (editor.chain().focus().…AllSuggestionsChunked().run()) sous un garde-fou : chaque lecture de
  // `editor.state` est comptée et, passé `limit`, la lecture lève une erreur - une seule fois - au lieu de laisser tourner la boucle d'avant la correction.
  async function runAllChunked(h, kind, limit, chunkSize) {
    const ed = EditorCore.getEditor();
    let proto = ed;
    let original = null;
    while (proto && !original) {
      const descriptor = Object.getOwnPropertyDescriptor(proto, 'state');
      if (descriptor && descriptor.get) original = descriptor.get; else proto = Object.getPrototypeOf(proto);
    }
    let reads = 0;
    let tripped = false;
    Object.defineProperty(ed, 'state', { configurable: true, get() { if (!tripped && ++reads > (limit || 20000)) { tripped = true; throw new Error('boucle sans fin'); } return original.call(ed); } });
    try {
      ed.chain().focus()[kind + 'AllSuggestionsChunked'](chunkSize).run();
    } catch (e) {
      if (!tripped) throw e;
    } finally {
      delete ed.state;
    }
    await h.sleep(250);
    return { looped: tripped, reads };
  }
  const modificationCount = () => (Editor.getHTML().match(/data-type="modification"/g) || []).length;
  const alignRight = ed => ed.chain().focus().setTextAlign('right').run();
  // Un document, suivi allumé, où le paragraphe de chaque texte de `texts` reçoit le réglage `setting` : une marque de modification par paragraphe.
  async function documentWithSettings(h, html, texts, setting) {
    await h.resetEditor();
    await disableTrackChangesIfOn(h);
    Editor.setHTML(html);
    await h.sleep(250);
    Editor.setTrackChanges(true);
    for (const text of texts) {
      await caretIn(h, text, 2);
      setting(EditorCore.getEditor());
      await h.sleep(120);
    }
  }

  cases.push({
    id: 'trackchanges_reject_all_with_only_a_paragraph_setting_pending_gives_back_the_original',
    description: "Suivi allumé, un seul paragraphe aligné à droite (une marque de modification, ni texte ajouté ni supprimé) : « Tout refuser » rend la main et le document d'origine - alignement d'avant, aucune marque, boutons regrisés - d'un seul Annuler ; avec en plus un texte supprimé, il rend l'un et l'autre",
    run: async (h) => {
      try {
        const ORIGINAL = '<p>Garder</p><p>Aligné</p><p>Fin</p>';
        const out = {};
        await documentWithSettings(h, ORIGINAL, ['Aligné'], alignRight);
        out.pending = modificationCount() === 1 && /text-align: right/.test(Editor.getHTML()) && Editor.hasPendingTrackedChanges() && !((el) => el.disabled || el.hasAttribute('data-pp-lock-soft'))(rejectBtn());
        const run = await runAllChunked(h, 'reject');
        out.noLoop = !run.looped;
        out.original = Editor.getHTML() === ORIGINAL;
        out.clean = !Editor.hasPendingTrackedChanges() && ((el) => el.disabled || el.hasAttribute('data-pp-lock-soft'))(acceptBtn()) && ((el) => el.disabled || el.hasAttribute('data-pp-lock-soft'))(rejectBtn());
        await h.sleep(700);
        EditorCore.getEditor().commands.undo();
        await h.sleep(250);
        out.undone = modificationCount() === 1 && /text-align: right/.test(Editor.getHTML()) && Editor.hasPendingTrackedChanges();
        // Un texte supprimé ET un alignement : la lib défait le texte et résout la modification de la plage, comme avant la correction.
        const MIXED = '<p>Garder retirer fin</p><p>Aligné</p><p>Fin</p>';
        await documentWithSettings(h, MIXED, [], alignRight);
        const from = textPos('retirer', 0);
        await selectDoc(h, from, from + 'retirer'.length);
        document.execCommand('delete');
        await h.sleep(150);
        await caretIn(h, 'Aligné', 2);
        alignRight(EditorCore.getEditor());
        await h.sleep(150);
        out.mixedPending = /<del /.test(Editor.getHTML()) && modificationCount() === 1;
        const mixed = await runAllChunked(h, 'reject');
        out.mixedNoLoop = !mixed.looped;
        out.mixedOriginal = Editor.getHTML() === MIXED && !Editor.hasPendingTrackedChanges();
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_reject_all_with_paragraph_settings_left_after_a_full_batch_of_text_changes',
    description: "Deux cents textes ajoutés (la première tranche de « Tout refuser » est pleine), 2 500 caractères de texte, puis deux paragraphes alignés (hors de portée de la première tranche, même une fois les ajouts retirés) : la seconde tranche ne trouve que des réglages de paragraphe, la lib n'y change rien - « Tout refuser » rend la main, retire les deux cents ajouts et rend l'alignement d'avant aux deux paragraphes",
    run: async (h) => {
      try {
        const head = n => Array.from({ length: n }, (_, i) => '<p>L' + i + '</p>').join('');
        const tail = '<p>Un</p>' + Array.from({ length: 25 }, () => '<p>' + 'x'.repeat(100) + '</p>').join('') + '<p>Deux</p>';
        const withAdds = Array.from({ length: 200 }, (_, i) => '<p>L' + i + '<ins data-id="' + (i + 1) + '">+</ins></p>').join('');
        const out = {};
        await documentWithSettings(h, withAdds + tail, ['Un', 'Deux'], alignRight);
        out.pending = insCount(Editor.getHTML()) === 200 && modificationCount() === 2;
        const run = await runAllChunked(h, 'reject');
        out.noLoop = !run.looped;
        out.original = Editor.getHTML() === head(200) + tail;
        out.clean = !Editor.hasPendingTrackedChanges();
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_reject_all_with_a_paragraph_setting_on_the_last_block',
    description: "Le réglage suivi est sur le DERNIER paragraphe du document (la lib plante sur le dernier nœud : withEndGuard pose alors un paragraphe-tampon) : « Tout refuser » rend la main et le document d'origine, sans paragraphe-tampon laissé derrière",
    run: async (h) => {
      try {
        const ORIGINAL = '<p>Un</p><p>Dernier</p>';
        const out = {};
        await documentWithSettings(h, ORIGINAL, ['Dernier'], alignRight);
        out.lastMarked = EditorCore.getEditor().state.doc.lastChild.marks.some(m => m.type.name === 'modification');
        const run = await runAllChunked(h, 'reject');
        out.noLoop = !run.looped;
        out.original = Editor.getHTML() === ORIGINAL && !Editor.hasPendingTrackedChanges() && EditorCore.getEditor().state.doc.childCount === 2;
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_reject_all_with_paragraph_settings_on_more_paragraphs_than_a_batch',
    description: "Tout le texte sélectionné puis centré avec le suivi allumé (250 paragraphes, plus que la tranche de 200) : « Tout refuser » rend la main et les 250 paragraphes d'origine en une seule fois, sans marque",
    run: async (h) => {
      try {
        const ORIGINAL = Array.from({ length: 250 }, (_, i) => '<p>P' + i + '</p>').join('');
        const out = {};
        await documentWithSettings(h, ORIGINAL, [], alignRight);
        EditorCore.getEditor().chain().focus().selectAll().setTextAlign('center').run();
        await h.sleep(300);
        out.pending = modificationCount() === 250 && Editor.hasPendingTrackedChanges();
        const run = await runAllChunked(h, 'reject');
        out.noLoop = !run.looped;
        out.original = Editor.getHTML() === ORIGINAL && !Editor.hasPendingTrackedChanges();
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_reject_all_gives_back_a_keep_with_next_setting_and_accept_all_keeps_it',
    description: "« Garder avec le suivant » posé avec le suivi allumé sur deux paragraphes (une marque de modification chacun) : « Tout refuser » rend les deux d'avant, sans data-keep-next ; refait, « Tout accepter » les garde, sans marque",
    run: async (h) => {
      try {
        const ORIGINAL = '<p>Bonjour</p><p>Total HT</p><p>Total TTC</p><p>Arrêté</p>';
        const setKeep = async () => {
          await documentWithSettings(h, ORIGINAL, [], alignRight);
          await selectDoc(h, textPos('Total HT', 2), textPos('Total TTC', 4));
          KeepWithNext.run(EditorCore.getEditor());
          await h.sleep(200);
        };
        const out = {};
        await setKeep();
        out.pending = (Editor.getHTML().match(/data-keep-next="true"/g) || []).length === 2 && modificationCount() === 2;
        const rejected = await runAllChunked(h, 'reject');
        out.rejectNoLoop = !rejected.looped;
        out.rejectOriginal = Editor.getHTML() === ORIGINAL && !Editor.hasPendingTrackedChanges();
        await setKeep();
        const accepted = await runAllChunked(h, 'accept');
        out.acceptNoLoop = !accepted.looped;
        out.acceptKept = Editor.getHTML() === '<p>Bonjour</p><p data-keep-next="true">Total HT</p><p data-keep-next="true">Total TTC</p><p>Arrêté</p>' && !Editor.hasPendingTrackedChanges();
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_accept_all_with_only_a_paragraph_setting_pending_keeps_it',
    description: "« Tout accepter » avec un seul réglage de paragraphe en attente : il le garde, sans marque, et rend la main (ce que la lib faisait déjà : le cas garde ce chemin)",
    run: async (h) => {
      try {
        const out = {};
        await documentWithSettings(h, '<p>Garder</p><p>Aligné</p><p>Fin</p>', ['Aligné'], alignRight);
        out.pending = modificationCount() === 1;
        const run = await runAllChunked(h, 'accept');
        out.noLoop = !run.looped;
        out.kept = Editor.getHTML() === '<p>Garder</p><p style="text-align: right;">Aligné</p><p>Fin</p>' && !Editor.hasPendingTrackedChanges();
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  // === « Tout refuser » rend aussi le fond d'une cellule et la largeur d'une colonne (demande d'Antoine du 04/10, carte « Corriger ») ===
  // Avec le suivi allumé, le fond d'une cellule (la puce « Fond de cellule » de la barre du tableau) et la largeur d'une colonne (la poignée du bord) posent une marque `modification` sur chaque case touchée. Elle
  // ne se voit pas dans l'éditeur ; la barre « Accepter / Refuser » ne la proposait pas non plus, et la lib, à qui « Tout refuser » confie le texte, n'y touche pas quand elle n'a rien d'autre à défaire : le fond
  // ou la largeur restait, en attente, après « Tout refuser » (et, avant la correction précédente, la page se figeait). Les cas lancent la commande du bouton sous le garde-fou de runAllChunked, comme ceux des
  // réglages de paragraphe plus haut ; la barre les propose maintenant un par un (cas `trackchanges_bar_*` plus bas, js/track-changes-selection.js:ridesAlong).
  const FILL = '#fff2a8';
  const FILL_CSS = /background-color: rgb\(255, 242, 168\)/;
  const cellModifications = () => (Editor.getHTML().match(/data-tc-modification/g) || []).length;
  // Le fond posé comme le fait la barre du tableau : un appui de souris sur la puce « Fond de cellule », puis sur une nuance du menu.
  async function pickCellFill(h, color) {
    await pressTableButton(h, 'fill-open');
    const swatch = document.querySelector('.v2-color-dropdown.visible button[data-action="pick:' + color + '"]');
    if (!swatch) throw new Error('nuance « ' + color + ' » introuvable dans le menu du fond de cellule');
    swatch.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    await h.sleep(250);
  }
  // La largeur d'une colonne posée comme le fait la poignée du bord (updateColumnWidth de prosemirror-tables) : `colwidth` de chaque case de la colonne, dans une seule transaction.
  async function setColumnWidth(h, texts, width) {
    const ed = EditorCore.getEditor();
    const tr = ed.state.tr;
    texts.forEach(text => {
      let pos = -1;
      tr.doc.descendants((node, p) => { if (pos < 0 && (node.type.name === 'tableCell' || node.type.name === 'tableHeader') && node.textContent === text) pos = p; });
      if (pos < 0) throw new Error('case « ' + text + ' » introuvable');
      tr.setNodeMarkup(pos, undefined, Object.assign({}, tr.doc.nodeAt(pos).attrs, { colwidth: [width] }));
    });
    ed.view.dispatch(tr);
    await h.sleep(200);
  }

  cases.push({
    id: 'trackchanges_reject_all_gives_back_a_cell_background_and_accept_all_keeps_it',
    description: "Suivi allumé, le fond d'une cellule posé par la puce « Fond de cellule » de la barre du tableau (une marque de modification sur la case) : « Tout refuser » rend la main et la case sans fond, aucune marque, boutons regrisés - d'un seul Annuler ; refait, « Tout accepter » garde le fond, sans marque",
    run: async (h) => {
      try {
        const out = {};
        await loadTable(h, TABLE_3X2, 'b1', true);
        const original = plainHtml(Editor.getHTML());
        await pickCellFill(h, FILL);
        out.pending = cellModifications() === 1 && FILL_CSS.test(Editor.getHTML()) && Editor.hasPendingTrackedChanges() && !((el) => el.disabled || el.hasAttribute('data-pp-lock-soft'))(rejectBtn());
        const rejected = await runAllChunked(h, 'reject');
        out.rejectNoLoop = !rejected.looped;
        const afterReject = Editor.getHTML();
        out.rejectOriginal = plainHtml(afterReject) === original && !/background-color/.test(afterReject) && cellModifications() === 0 && !Editor.hasPendingTrackedChanges() && ((el) => el.disabled || el.hasAttribute('data-pp-lock-soft'))(acceptBtn()) && ((el) => el.disabled || el.hasAttribute('data-pp-lock-soft'))(rejectBtn());
        await h.sleep(700);
        EditorCore.getEditor().commands.undo();
        await h.sleep(250);
        out.undone = cellModifications() === 1 && FILL_CSS.test(Editor.getHTML()) && Editor.hasPendingTrackedChanges();
        const accepted = await runAllChunked(h, 'accept');
        out.acceptNoLoop = !accepted.looped;
        out.acceptKept = FILL_CSS.test(Editor.getHTML()) && cellModifications() === 0 && !Editor.hasPendingTrackedChanges();
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_reject_all_gives_back_a_column_width_and_accept_all_keeps_it',
    description: "Suivi allumé, la largeur d'une colonne changée comme le fait la poignée du bord (colwidth de chaque case de la colonne, une marque de modification par case) : « Tout refuser » rend la main et la largeur d'avant aux deux cases, aucune marque ; refait, « Tout accepter » garde la nouvelle largeur, sans marque",
    run: async (h) => {
      try {
        const out = {};
        const widthsOf = () => (Editor.getHTML().match(/colwidth="\d+"/g) || []).join(' ');
        await loadTable(h, TABLE_FIXED_WIDTHS, 'Nom', true);
        const originalWidths = widthsOf();
        await setColumnWidth(h, ['Nom', 'Date'], 180);
        out.pending = cellModifications() === 2 && widthsOf().split(' ').filter(w => w === 'colwidth="180"').length === 2 && Editor.hasPendingTrackedChanges();
        const rejected = await runAllChunked(h, 'reject');
        out.rejectNoLoop = !rejected.looped;
        out.rejectOriginal = widthsOf() === originalWidths && cellModifications() === 0 && !Editor.hasPendingTrackedChanges();
        await setColumnWidth(h, ['Nom', 'Date'], 180);
        const accepted = await runAllChunked(h, 'accept');
        out.acceptNoLoop = !accepted.looped;
        out.acceptKept = widthsOf().split(' ').filter(w => w === 'colwidth="180"').length === 2 && cellModifications() === 0 && !Editor.hasPendingTrackedChanges();
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_reject_all_with_a_column_through_a_merged_cell_and_a_cell_background',
    description: "Une colonne ajoutée à travers une cellule fusionnée (insertions, plus la largeur de la cellule fusionnée qui suit la colonne) ET le fond d'une cellule : « Tout refuser » rend le tableau d'avant, cellule fusionnée comprise, sans case vide ajoutée par la réparation du tableau, sans fond ni marque",
    run: async (h) => {
      try {
        const out = {};
        await loadTable(h, TABLE_MERGED, 'b2', true);
        const original = plainHtml(Editor.getHTML());
        await pressTableButton(h, 'col-before');
        await placeInCell(h, 'c2');
        await pickCellFill(h, FILL);
        out.pending = cellRows().map(c => c.length).join() === '2,4' && /colspan="3"/.test(Editor.getHTML()) && FILL_CSS.test(Editor.getHTML()) && Editor.hasPendingTrackedChanges();
        const rejected = await runAllChunked(h, 'reject');
        out.noLoop = !rejected.looped;
        const html = Editor.getHTML();
        out.original = plainHtml(html) === original && !/background-color/.test(html) && html.indexOf('data-tc-') === -1 && !Editor.hasPendingTrackedChanges();
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  // === La barre « Accepter / Refuser » propose le fond d'une cellule et la largeur d'une colonne (demande d'Antoine du 04/10, carte « Corriger ») ===
  // Ces deux réglages posent une marque `modification` sur chaque case touchée, que la barre ne voyait pas : seul « Tout refuser » les rendait. Elle les propose maintenant comme l'alignement d'un paragraphe, un par
  // un (js/track-changes-selection.js:selectionSuggestionIds) ; la largeur d'une colonne se résout sur toute la colonne - une marque par case, un id chacune (expandSuggestionIds). Les marques qui suivent une colonne ajoutée
  // à travers une case fusionnée (colspan, colwidth, rowspan : ridesAlong) restent cachées, elles se résolvent avec leur colonne. Les parcours à la vraie souris sont dans le script Node trackColumnsMouse.
  const TABLE_FIXED_3X3 = '<table><tbody>' + ['1', '2', '3'].map(r => '<tr>' + ['a', 'b', 'c'].map(c => '<td colwidth="150"><p>' + c + r + '</p></td>').join('') + '</tr>').join('') + '</tbody></table><p>fin</p>';
  const TABLE_MERGED_FIXED = '<table><tbody><tr><td colspan="2" colwidth="100,100"><p>ab</p></td><td colwidth="100"><p>c1</p></td></tr><tr><td colwidth="100"><p>a2</p></td><td colwidth="100"><p>b2</p></td><td colwidth="100"><p>c2</p></td></tr></tbody></table><p>fin</p>';
  // Un attribut de chaque case, ligne par ligne : « 90,150,220 / 90,150,220 » pour les largeurs, « -,#fff2a8 / - » pour les fonds.
  function cellAttrRows(attr) {
    const rows = [];
    EditorCore.getEditor().state.doc.descendants(node => {
      if (node.type.name === 'tableRow') rows.push([]);
      else if (node.type.name === 'tableCell' || node.type.name === 'tableHeader') rows[rows.length - 1].push(node.attrs[attr]);
      return true;
    });
    return rows;
  }
  const widthRows = () => cellAttrRows('colwidth').map(row => row.map(w => (w ? w.join('+') : '-')).join(',')).join(' / ');
  // Les largeurs que l'écran montre (celles du DOM, pas celles du document) : Tiptap laissait à l'écran l'ancienne largeur d'une colonne redevenue « automatique ».
  const renderedWidths = () => Array.from(document.querySelectorAll('.tiptap tr')).map(tr => Array.from(tr.children).map(cell => Math.round(cell.getBoundingClientRect().width)));
  const sameRenderedWidths = (a, b) => a.length === b.length && a.every((row, i) => row.length === b[i].length && row.every((w, j) => Math.abs(w - b[i][j]) <= 2));
  const fillRows = () => cellAttrRows('backgroundColor').map(row => row.map(c => c || '-').join(',')).join(' / ');
  const cellNodePos = text => {
    let pos = -1;
    EditorCore.getEditor().state.doc.descendants((node, p) => { if (pos < 0 && (node.type.name === 'tableCell' || node.type.name === 'tableHeader') && node.textContent === text) pos = p; });
    if (pos < 0) throw new Error('case « ' + text + ' » introuvable');
    return pos;
  };
  // Des cases sélectionnées comme le fait la souris (CellSelection de prosemirror-tables), de la case `anchor` à la case `head`.
  async function selectCells(h, anchor, head) {
    const ed = EditorCore.getEditor();
    ed.view.focus();
    ed.commands.setCellSelection({ anchorCell: cellNodePos(anchor), headCell: cellNodePos(head) });
    await h.sleep(200);
  }

  cases.push({
    id: 'trackchanges_bar_resolves_a_cell_background_one_cell_at_a_time',
    description: "Suivi allumé, deux cases colorées par la puce « Fond de cellule » : le curseur dans l'une ouvre la barre « Accepter / Refuser » (rien sur une case sans fond), « Refuser » lui rend sa couleur d'avant (aucune) et laisse l'autre en attente, « Accepter » garde l'autre, sans marque ; un seul Annuler la remet en attente",
    run: async (h) => {
      try {
        const out = {};
        await loadTable(h, TABLE_3X2, 'b1', true);
        const original = plainHtml(Editor.getHTML());
        await pickCellFill(h, FILL);
        await placeInCell(h, 'a2');
        await pickCellFill(h, '#c8f7c5');
        out.pending = cellModifications() === 2 && fillRows() === '-,' + FILL + ',- / #c8f7c5,-,-';
        await placeInCell(h, 'c1');
        out.noBarOnPlainCell = !barVisible() && TrackChanges.selectionSuggestionIds(EditorCore.getEditor().state).length === 0;
        await placeInCell(h, 'b1');
        out.barOnColoredCell = barVisible() && TrackChanges.selectionSuggestionIds(EditorCore.getEditor().state).length === 1;
        await pressBarButton(h, 'reject');
        out.rejectedOne = fillRows() === '-,-,- / #c8f7c5,-,-' && cellModifications() === 1 && Editor.hasPendingTrackedChanges() && !barVisible();
        await placeInCell(h, 'a2');
        out.barOnOther = barVisible();
        await pressBarButton(h, 'accept');
        out.acceptedOther = fillRows() === '-,-,- / #c8f7c5,-,-' && cellModifications() === 0 && !Editor.hasPendingTrackedChanges() && !barVisible();
        await h.sleep(700);
        EditorCore.getEditor().commands.undo();
        await h.sleep(250);
        out.undoneOnce = cellModifications() === 1 && fillRows() === '-,-,- / #c8f7c5,-,-' && Editor.hasPendingTrackedChanges();
        await placeInCell(h, 'a2');
        await pressBarButton(h, 'reject');
        out.backToOriginal = plainHtml(Editor.getHTML()) === original && !Editor.hasPendingTrackedChanges();
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_bar_resolves_a_column_width_on_the_whole_column',
    description: "Suivi allumé, la largeur de deux colonnes changée comme le fait la poignée du bord (une marque par case, un id chacune) : le curseur dans la case du MILIEU d'une colonne ouvre la barre, « Refuser » rend la largeur d'avant à toute la colonne - les trois cases - et laisse l'autre colonne en attente, « Accepter » depuis la dernière case de l'autre garde sa largeur sur toute la colonne, sans marque ; un seul Annuler la remet en attente",
    run: async (h) => {
      try {
        const out = {};
        await loadTable(h, TABLE_FIXED_3X3, 'a1', true);
        await setColumnWidth(h, ['a1', 'a2', 'a3'], 90);
        await setColumnWidth(h, ['c1', 'c2', 'c3'], 220);
        out.pending = cellModifications() === 6 && widthRows() === '90,150,220 / 90,150,220 / 90,150,220';
        await placeInCell(h, 'b2');
        out.noBarOnUntouchedColumn = !barVisible();
        await placeInCell(h, 'a2');
        out.barOnMiddleCell = barVisible() && TrackChanges.selectionSuggestionIds(EditorCore.getEditor().state).length === 1;
        await pressBarButton(h, 'reject');
        out.rejectedColumn = widthRows() === '150,150,220 / 150,150,220 / 150,150,220' && cellModifications() === 3 && Editor.hasPendingTrackedChanges() && !barVisible();
        await placeInCell(h, 'c3');
        out.barOnLastCell = barVisible();
        await pressBarButton(h, 'accept');
        out.acceptedColumn = widthRows() === '150,150,220 / 150,150,220 / 150,150,220' && cellModifications() === 0 && !Editor.hasPendingTrackedChanges();
        await h.sleep(700);
        EditorCore.getEditor().commands.undo();
        await h.sleep(250);
        out.undoneOnce = cellModifications() === 3 && widthRows() === '150,150,220 / 150,150,220 / 150,150,220' && Editor.hasPendingTrackedChanges();
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_bar_resolves_every_selected_cell_background_and_only_those',
    description: "Trois cases d'une ligne sélectionnées (CellSelection) puis colorées d'un coup : avec les trois sélectionnées la barre s'ouvre et « Refuser » les rend toutes (la première aussi, que la plage de la sélection ne recouvre pas) ; avec deux des trois seulement, « Accepter » ne résout que ces deux-là",
    run: async (h) => {
      try {
        const out = {};
        await loadTable(h, TABLE_3X2, 'a1', true);
        const original = plainHtml(Editor.getHTML());
        await selectCells(h, 'a1', 'c1');
        await pickCellFill(h, FILL);
        out.three = cellModifications() === 3 && fillRows() === FILL + ',' + FILL + ',' + FILL + ' / -,-,-';
        await selectCells(h, 'a1', 'c1');
        out.barOnCells = barVisible();
        out.threeIds = TrackChanges.selectionSuggestionIds(EditorCore.getEditor().state).length === 3;
        await pressBarButton(h, 'reject');
        out.allBack = plainHtml(Editor.getHTML()) === original && cellModifications() === 0 && !Editor.hasPendingTrackedChanges();
        await selectCells(h, 'a1', 'c1');
        await pickCellFill(h, FILL);
        await selectCells(h, 'b1', 'c1');
        out.barOnTwo = barVisible() && TrackChanges.selectionSuggestionIds(EditorCore.getEditor().state).length === 2;
        await pressBarButton(h, 'accept');
        out.onlyTwo = cellModifications() === 1 && fillRows() === FILL + ',' + FILL + ',' + FILL + ' / -,-,-' && Editor.hasPendingTrackedChanges();
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_bar_resolves_a_width_pulled_across_a_merged_cell',
    description: "La largeur de la 2e colonne tirée sous une case fusionnée sur deux colonnes (colwidth de la case fusionnée : une largeur de plus, celle de la colonne tirée seule change) : la barre propose cette marque depuis la case fusionnée comme depuis la case du dessous, « Refuser » rend aux deux leurs largeurs d'avant (la case fusionnée à deux largeurs), « Accepter » les garde, sans marque",
    run: async (h) => {
      try {
        const out = {};
        const pull = async () => {
          await loadTable(h, TABLE_MERGED_FIXED, 'b2', true);
          const ed = EditorCore.getEditor();
          const tr = ed.state.tr;
          [['ab', [100, 140]], ['b2', [140]]].forEach(([text, colwidth]) => tr.setNodeMarkup(cellNodePos(text), undefined, Object.assign({}, ed.state.doc.nodeAt(cellNodePos(text)).attrs, { colwidth })));
          ed.view.dispatch(tr);
          await h.sleep(200);
        };
        await pull();
        out.pending = cellModifications() === 2 && widthRows() === '100+140,100 / 100,140,100';
        await placeInCell(h, 'ab');
        out.barOnMergedCell = barVisible();
        await pressBarButton(h, 'accept');
        out.acceptedBoth = widthRows() === '100+140,100 / 100,140,100' && cellModifications() === 0 && !Editor.hasPendingTrackedChanges();
        await pull();
        await placeInCell(h, 'b2');
        out.barOnCellBelow = barVisible();
        await pressBarButton(h, 'reject');
        out.rejectedBoth = widthRows() === '100+100,100 / 100,100,100' && cellModifications() === 0 && !Editor.hasPendingTrackedChanges();
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify({ out, widths: widthRows() }) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_bar_never_offers_the_marks_that_ride_with_a_column_through_a_merged_cell',
    description: "Une colonne ajoutée à travers une case fusionnée (largeurs fixées ou non) : la case fusionnée porte les marques qui la suivent (colspan, colwidth sous le même id) et la barre ne les propose pas depuis elle ; depuis la case ajoutée elle propose la colonne, et « Refuser » rend le tableau d'avant, case fusionnée comprise - ni case vide ajoutée, ni marque",
    run: async (h) => {
      try {
        const out = {};
        for (const [name, html] of [['auto', TABLE_MERGED], ['fixed', TABLE_MERGED_FIXED]]) {
          await loadTable(h, html, 'b2', true);
          const before = plainHtml(Editor.getHTML());
          await pressTableButton(h, 'col-before');
          await h.sleep(600);
          const riders = [];
          EditorCore.getEditor().state.doc.descendants(node => { node.marks.forEach(m => { if (m.type.name === 'modification') riders.push(m.attrs.attrName); }); return true; });
          out[name + 'Riders'] = riders.includes('colspan') && (name === 'auto' || riders.includes('colwidth'));
          await placeInCell(h, 'ab');
          out[name + 'NoBarOnMergedCell'] = !barVisible() && TrackChanges.selectionSuggestionIds(EditorCore.getEditor().state).length === 0;
          await selectDoc(h, markedNodePos('tableCell', 'insertion', 0) + 2);
          out[name + 'BarOnAddedCell'] = barVisible();
          await pressBarButton(h, 'reject');
          out[name + 'Restored'] = plainHtml(Editor.getHTML()) === before && !Editor.hasPendingTrackedChanges() && Editor.getHTML().indexOf('data-tc-') === -1;
        }
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  // La valeur que « Refuser » rend est celle d'ORIGINE, même après plusieurs changements du même réglage (deux couleurs, deux glissés du même bord) : la lib note, à chaque remplacement de la marque d'une case, la valeur
  // d'avant le dernier changement ; js/track-changes-resolve.js:keepOriginalNodeSettings garde la première. Sur un tableau inséré à la main (largeurs jamais fixées), le widget fige aussitôt les autres colonnes à leur largeur
  // (js/editor.js:backfillAutoColumnWidths, hors suivi) : refuser la largeur tirée rend aussi ces colonnes à « automatique », sans quoi le tableau ne retrouvait jamais sa mise en page.
  async function pickNoCellFill(h) {
    await pressTableButton(h, 'fill-open');
    const none = document.querySelector('.v2-color-dropdown.visible button[data-action="none"]');
    if (!none) throw new Error('« Aucune couleur » introuvable dans le menu du fond de cellule');
    none.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    await h.sleep(250);
  }
  const pendingValues = name => {
    const out = [];
    EditorCore.getEditor().state.doc.descendants(node => { node.marks.forEach(m => { if (m.type.name === 'modification' && m.attrs.attrName === name) out.push(JSON.stringify(m.attrs.previousValue) + '>' + JSON.stringify(m.attrs.newValue)); }); return true; });
    return out;
  };

  cases.push({
    id: 'trackchanges_refusing_a_cell_background_set_twice_gives_back_the_original',
    description: "Suivi allumé, la même case colorée deux fois (jaune puis vert) : la marque garde l'absence de fond d'origine, « Refuser » (barre) la rend - pas le jaune d'entre-deux ; « Accepter » garde le vert ; jaune puis « Aucune couleur » ne laisse aucune suggestion",
    run: async (h) => {
      try {
        const out = {};
        await loadTable(h, TABLE_3X2, 'b1', true);
        const original = plainHtml(Editor.getHTML());
        await pickCellFill(h, FILL);
        await pickCellFill(h, '#c8f7c5');
        out.oneMark = cellModifications() === 1 && pendingValues('backgroundColor').join() === 'null>"#c8f7c5"';
        await placeInCell(h, 'b1');
        await pressBarButton(h, 'reject');
        out.rejectedToOriginal = fillRows() === '-,-,- / -,-,-' && plainHtml(Editor.getHTML()) === original && !Editor.hasPendingTrackedChanges();
        await pickCellFill(h, FILL);
        await pickCellFill(h, '#c8f7c5');
        await placeInCell(h, 'b1');
        await pressBarButton(h, 'accept');
        out.acceptedKeepsLast = fillRows() === '-,#c8f7c5,- / -,-,-' && cellModifications() === 0 && !Editor.hasPendingTrackedChanges();
        await loadTable(h, TABLE_3X2, 'b1', true);
        await pickCellFill(h, FILL);
        await pickNoCellFill(h);
        out.backToNothing = cellModifications() === 0 && !Editor.hasPendingTrackedChanges() && fillRows() === '-,-,- / -,-,-';
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_refusing_a_column_width_pulled_twice_gives_back_the_original',
    description: "Suivi allumé, la largeur d'une colonne tirée deux fois (150 -> 120 -> 90, une marque par case) : « Refuser » (barre) rend 150 à toute la colonne, pas 120 ; tirée puis ramenée à 150, plus aucune suggestion",
    run: async (h) => {
      try {
        const out = {};
        await loadTable(h, TABLE_FIXED_3X3, 'a1', true);
        await setColumnWidth(h, ['a1', 'a2', 'a3'], 120);
        await setColumnWidth(h, ['a1', 'a2', 'a3'], 90);
        out.originalKept = cellModifications() === 3 && pendingValues('colwidth').join() === '[150]>[90],[150]>[90],[150]>[90]';
        await placeInCell(h, 'a2');
        await pressBarButton(h, 'reject');
        out.rejectedToOriginal = widthRows() === '150,150,150 / 150,150,150 / 150,150,150' && cellModifications() === 0 && !Editor.hasPendingTrackedChanges();
        await setColumnWidth(h, ['a1', 'a2', 'a3'], 90);
        await setColumnWidth(h, ['a1', 'a2', 'a3'], 150);
        out.backToNothing = cellModifications() === 0 && !Editor.hasPendingTrackedChanges() && widthRows() === '150,150,150 / 150,150,150 / 150,150,150';
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_refusing_a_width_on_an_automatic_table_gives_back_the_automatic_layout',
    description: "Tableau aux largeurs jamais fixées, la largeur d'une colonne tirée avec le suivi : le widget fige les autres colonnes (hors suivi) ; « Refuser » (barre) rend le tableau d'origine - toutes les colonnes de nouveau « automatiques », aucune marque, les largeurs d'avant à l'écran (Tiptap gardait l'ancienne) - d'un seul Annuler ; « Accepter » garde la largeur tirée et les colonnes figées",
    run: async (h) => {
      try {
        const out = {};
        await loadTable(h, TABLE_3X2, 'a1', true);
        const original = plainHtml(Editor.getHTML());
        const originalWidths = renderedWidths();
        const pull = async () => { await setColumnWidth(h, ['a1', 'a2'], 120); await h.sleep(300); };
        await pull();
        out.frozen = /^120,\d+,\d+ \/ 120,\d+,\d+$/.test(widthRows()) && cellModifications() === 2;
        await placeInCell(h, 'a2');
        await pressBarButton(h, 'reject');
        out.backToAutomatic = widthRows() === '-,-,- / -,-,-' && plainHtml(Editor.getHTML()) === original && !Editor.hasPendingTrackedChanges();
        out.shownBackToAutomatic = sameRenderedWidths(renderedWidths(), originalWidths);
        await h.sleep(700);
        EditorCore.getEditor().commands.undo();
        await h.sleep(300);
        out.undoneOnce = /^120,\d+,\d+ \/ 120,\d+,\d+$/.test(widthRows()) && cellModifications() === 2 && Editor.hasPendingTrackedChanges();
        await placeInCell(h, 'a1');
        await pressBarButton(h, 'accept');
        out.acceptedKeepsFrozen = /^120,\d+,\d+ \/ 120,\d+,\d+$/.test(widthRows()) && cellModifications() === 0 && !Editor.hasPendingTrackedChanges();
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify({ out, widths: widthRows() }) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_reject_all_gives_back_the_automatic_layout_of_a_table_whose_width_was_pulled',
    description: "Tableau aux largeurs jamais fixées, une colonne tirée avec le suivi : « Tout refuser » rend le tableau d'origine (toutes les colonnes « automatiques ») seul comme avec un texte ajouté en attente - la lib ne sait pas rendre ces colonnes à « automatique » : la transaction qu'elle produit pour la tranche reçoit ce complément, dans le même pas d'historique (un seul Annuler remet tout en attente, le texte ajouté et la largeur) ; « Tout accepter » garde les largeurs",
    run: async (h) => {
      try {
        const out = {};
        await loadTable(h, TABLE_3X2, 'a1', true);
        const original = plainHtml(Editor.getHTML());
        const originalWidths = renderedWidths();
        await setColumnWidth(h, ['a1', 'a2'], 120);
        await h.sleep(300);
        const alone = await runAllChunked(h, 'reject');
        out.aloneNoLoop = !alone.looped;
        out.aloneOriginal = widthRows() === '-,-,- / -,-,-' && plainHtml(Editor.getHTML()) === original && !Editor.hasPendingTrackedChanges();
        out.aloneShownOriginal = sameRenderedWidths(renderedWidths(), originalWidths);
        await setColumnWidth(h, ['a1', 'a2'], 120);
        await h.sleep(300);
        await caretIn(h, 'fin', 3);
        await h.typeText(' XX');
        out.mixedPending = cellModifications() === 2 && insCount(Editor.getHTML()) === 1;
        await h.sleep(700);
        const mixed = await runAllChunked(h, 'reject');
        out.mixedNoLoop = !mixed.looped;
        out.mixedOriginal = widthRows() === '-,-,- / -,-,-' && plainHtml(Editor.getHTML()) === original && !Editor.hasPendingTrackedChanges();
        out.mixedShownOriginal = sameRenderedWidths(renderedWidths(), originalWidths);
        await h.sleep(700);
        EditorCore.getEditor().commands.undo();
        await h.sleep(300);
        out.mixedUndoneOnce = /^120,\d+,\d+ \/ 120,\d+,\d+$/.test(widthRows()) && cellModifications() === 2 && insCount(Editor.getHTML()) === 1 && Editor.hasPendingTrackedChanges();
        const accepted = await runAllChunked(h, 'accept');
        out.acceptNoLoop = !accepted.looped;
        out.acceptKeeps = /^120,\d+,\d+ \/ 120,\d+,\d+$/.test(widthRows()) && cellModifications() === 0 && !Editor.hasPendingTrackedChanges();
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify({ out, widths: widthRows() }) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_reject_all_in_small_batches_reaches_an_insertion_behind_a_cell_background',
    description: "« Tout refuser » par tranches d'une seule marque, avec le fond d'une cellule en attente AVANT un texte ajouté : la première tranche ne contient que la case colorée (rien à défaire pour la lib) et le fond se refuse à part, la boucle continue jusqu'au texte ajouté - document d'origine, aucune marque (le fond restait, et le texte ajouté avec lui, quand une insertion attendait)",
    run: async (h) => {
      try {
        const out = {};
        await loadTable(h, TABLE_3X2, 'b1', true);
        const original = plainHtml(Editor.getHTML());
        await pickCellFill(h, FILL);
        await caretIn(h, 'fin', 3);
        await h.typeText(' XX');
        out.pending = cellModifications() === 1 && insCount(Editor.getHTML()) === 1;
        const run = await runAllChunked(h, 'reject', undefined, 1);
        out.noLoop = !run.looped;
        out.original = plainHtml(Editor.getHTML()) === original && !Editor.hasPendingTrackedChanges();
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  // === Une colonne ajoutée ou supprimée garde sa marque quand on la colore ou la tire ; un alignement changé deux fois se refuse jusqu'à l'original (demande d'Antoine du 04/10, carte « Aussi l'alignement ») ===
  // Une marque `modification` exclut l'insertion et la suppression (la lib) : le fond ou la largeur posé sur une case de colonne AJOUTÉE lui faisait perdre sa marque d'ajout - « Tout refuser » laissait la colonne,
  // ou un tableau décalé -, et sur une case de colonne SUPPRIMÉE la marque de suppression : « Tout accepter » rendait un tableau percé. Un changement d'attribut sur une case qui porte déjà une insertion en fait
  // maintenant partie (la case garde sa marque, la valeur s'applique, refuser la colonne l'enlève entière, l'accepter garde tout) ; sur une case qui porte une suppression, il n'a pas lieu (js/track-changes.js:
  // keepOriginalNodeSettings, appelée par le pont). Et deux alignements de suite (centré, puis à droite) : la marque garde l'alignement d'ORIGINE, comme celle d'une case. Les parcours à la vraie souris
  // sont dans le script Node trackColumnsMouse (section 12).
  const cellMarkNames = () => {
    const out = [];
    EditorCore.getEditor().state.doc.descendants(node => {
      if (node.type.name === 'tableCell' || node.type.name === 'tableHeader') out.push(node.marks.map(m => m.type.name + (m.type.name === 'modification' ? ':' + m.attrs.attrName : '')).join('+') || '-');
      return true;
    });
    return out;
  };
  const cellsWithMark = name => cellMarkNames().filter(marks => marks.split('+').some(m => m === name || m.indexOf(name + ':') === 0)).length;
  // Le curseur dans la `n`-ième case qui porte une marque `markName` (une case ajoutée est vide : son paragraphe commence une position après elle).
  async function placeInMarkedCell(h, markName, n) {
    const ed = EditorCore.getEditor();
    ed.view.focus();
    ed.view.dispatch(ed.state.tr.setSelection(EditorCore.getTextSelectionClass().create(ed.state.doc, markedNodePos('tableCell', markName, n) + 2)));
    await h.sleep(150);
  }
  // La largeur posée comme le fait la poignée du bord (une transaction, `colwidth` de chaque case de la colonne) sur les cases qui portent une marque `markName`.
  async function setMarkedColumnWidth(h, markName, width) {
    const ed = EditorCore.getEditor();
    const tr = ed.state.tr;
    const positions = [];
    ed.state.doc.descendants((node, p) => { if (node.type.name === 'tableCell' && node.marks.some(m => m.type.name === markName)) positions.push(p); });
    positions.forEach(pos => tr.setNodeMarkup(pos, undefined, Object.assign({}, tr.doc.nodeAt(pos).attrs, { colwidth: [width] })));
    ed.view.dispatch(tr);
    await h.sleep(300);
    return positions.length;
  }
  const rowsCount = () => cellRows().map(row => row.length).join(',');

  cases.push({
    id: 'trackchanges_a_cell_background_on_an_added_column_stays_part_of_the_addition',
    description: "Suivi allumé, une colonne ajoutée (« Colonne après ») dont une case reçoit un fond : ses cases gardent leur marque d'insertion (aucune marque de modification), le fond s'applique ; « Tout refuser » retire toute la colonne (le tableau d'origine), Annuler la rend colorée, « Tout accepter » garde la colonne et son fond",
    run: async (h) => {
      try {
        const out = {};
        await loadTable(h, TABLE_3X2, 'b1', true);
        const original = plainHtml(Editor.getHTML());
        await pressTableButton(h, 'col-after');
        await h.sleep(300);
        out.added = cellsWithMark('insertion') === 2 && rowsCount() === '4,4';
        await placeInMarkedCell(h, 'insertion', 0);
        await pickCellFill(h, FILL);
        out.stillAnInsertion = cellsWithMark('insertion') === 2 && cellModifications() === 0;
        out.filled = FILL_CSS.test(Editor.getHTML());
        // Plus de 500 ms entre le fond et le refus : prosemirror-history groupe deux transactions voisines plus rapprochées (Annuler défait alors les deux d'un coup).
        await h.sleep(700);
        const rejected = await runAllChunked(h, 'reject');
        out.rejectNoLoop = !rejected.looped;
        out.columnGone = plainHtml(Editor.getHTML()) === original && !Editor.hasPendingTrackedChanges() && rowsCount() === '3,3';
        await h.sleep(700);
        EditorCore.getEditor().commands.undo();
        await h.sleep(300);
        out.undone = cellsWithMark('insertion') === 2 && FILL_CSS.test(Editor.getHTML()) && rowsCount() === '4,4';
        const accepted = await runAllChunked(h, 'accept');
        out.acceptNoLoop = !accepted.looped;
        out.acceptKept = rowsCount() === '4,4' && cellMarkNames().every(marks => marks === '-') && FILL_CSS.test(Editor.getHTML()) && !Editor.hasPendingTrackedChanges();
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_the_bar_refuses_an_added_column_whose_cell_was_colored',
    description: "Suivi allumé, une colonne ajoutée dont une case est colorée, le curseur dans cette case : la barre « Accepter / Refuser » s'ouvre sur la colonne, « Refuser » la retire entière (le tableau d'origine, un seul Annuler la rend), « Accepter » la garde avec son fond",
    run: async (h) => {
      try {
        const out = {};
        await loadTable(h, TABLE_3X2, 'b1', true);
        const original = plainHtml(Editor.getHTML());
        await pressTableButton(h, 'col-after');
        await placeInMarkedCell(h, 'insertion', 1);
        await pickCellFill(h, FILL);
        await placeInMarkedCell(h, 'insertion', 1);
        out.barOpen = barVisible();
        await h.sleep(700);
        await pressBarButton(h, 'reject');
        out.refusedEntirely = plainHtml(Editor.getHTML()) === original && !Editor.hasPendingTrackedChanges();
        await h.sleep(700);
        EditorCore.getEditor().commands.undo();
        await h.sleep(300);
        out.oneUndo = cellsWithMark('insertion') === 2 && FILL_CSS.test(Editor.getHTML()) && rowsCount() === '4,4';
        await placeInMarkedCell(h, 'insertion', 0);
        await pressBarButton(h, 'accept');
        out.acceptedKeepsAll = rowsCount() === '4,4' && cellMarkNames().every(marks => marks === '-') && FILL_CSS.test(Editor.getHTML()) && !Editor.hasPendingTrackedChanges();
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_a_column_width_on_an_added_column_stays_part_of_the_addition',
    description: "Suivi allumé, la largeur d'une colonne ajoutée tirée à la souris (colwidth sur chacune de ses cases) : les cases gardent leur marque d'insertion, la largeur s'applique ; « Tout refuser » retire toute la colonne (comme sans largeur tirée), Annuler la rend, « Tout accepter » garde la colonne à sa largeur",
    run: async (h) => {
      try {
        const out = {};
        // Le témoin : la même colonne ajoutée, refusée sans que sa largeur ait été tirée (les largeurs que le widget recalcule après l'ajout ne sont pas des suggestions).
        await loadTable(h, TABLE_FIXED_3X3, 'b1', true);
        await pressTableButton(h, 'col-after');
        await h.sleep(400);
        await runAllChunked(h, 'reject');
        const control = plainHtml(Editor.getHTML());
        await loadTable(h, TABLE_FIXED_3X3, 'b1', true);
        await pressTableButton(h, 'col-after');
        await h.sleep(400);
        out.added = cellsWithMark('insertion') === 3 && rowsCount() === '4,4,4';
        const pulled = await setMarkedColumnWidth(h, 'insertion', 90);
        out.stillAnInsertion = pulled === 3 && cellsWithMark('insertion') === 3 && cellModifications() === 0;
        out.widthApplied = widthRows() === '150,150,90,150 / 150,150,90,150 / 150,150,90,150' || widthRows().split(' / ').every(row => row.split(',')[2] === '90');
        const rejected = await runAllChunked(h, 'reject');
        out.rejectNoLoop = !rejected.looped;
        out.columnGone = plainHtml(Editor.getHTML()) === control && !Editor.hasPendingTrackedChanges() && rowsCount() === '3,3,3';
        await h.sleep(700);
        EditorCore.getEditor().commands.undo();
        await h.sleep(300);
        out.undone = cellsWithMark('insertion') === 3 && rowsCount() === '4,4,4';
        await runAllChunked(h, 'accept');
        out.acceptKept = rowsCount() === '4,4,4' && cellMarkNames().every(marks => marks === '-') && widthRows().split(' / ').every(row => row.split(',')[2] === '90') && !Editor.hasPendingTrackedChanges();
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(Object.assign({ widths: widthRows() }, out)) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_a_cell_background_on_a_deleted_column_does_not_break_its_deletion',
    description: "Suivi allumé, une colonne supprimée (cases barrées) dont une case reçoit un fond : le fond n'a pas lieu et les cases gardent leur marque de suppression ; « Tout accepter » retire la colonne proprement (pas de tableau percé, pas de case vide en trop), « Tout refuser » rend le tableau d'origine",
    run: async (h) => {
      try {
        const out = {};
        await loadTable(h, TABLE_3X2, 'b1', true);
        const original = plainHtml(Editor.getHTML());
        await pressTableButton(h, 'col-del');
        await h.sleep(300);
        out.deleted = cellsWithMark('deletion') === 2;
        await placeInCell(h, 'b1');
        await pickCellFill(h, FILL);
        out.noFill = fillRows() === '-,-,- / -,-,-';
        out.stillADeletion = cellsWithMark('deletion') === 2 && cellModifications() === 0;
        await runAllChunked(h, 'accept');
        out.acceptedCleanly = plainHtml(Editor.getHTML()) === '<table><tbody><tr><td><p>a1</p></td><td><p>c1</p></td></tr><tr><td><p>a2</p></td><td><p>c2</p></td></tr></tbody></table><p>fin</p>' && !Editor.hasPendingTrackedChanges();
        await h.sleep(700);
        EditorCore.getEditor().commands.undo();
        await h.sleep(300);
        await runAllChunked(h, 'reject');
        out.rejectedToOriginal = plainHtml(Editor.getHTML()) === original && !Editor.hasPendingTrackedChanges();
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_a_column_width_on_a_deleted_column_does_not_break_its_deletion',
    description: "Suivi allumé, une colonne supprimée dont on tire la largeur (colwidth sur chacune de ses cases) : la largeur n'a pas lieu, les cases gardent leur marque de suppression, « Tout accepter » retire la colonne proprement",
    run: async (h) => {
      try {
        const out = {};
        await loadTable(h, TABLE_FIXED_3X3, 'b1', true);
        await pressTableButton(h, 'col-del');
        await h.sleep(400);
        const before = widthRows();
        out.deleted = cellsWithMark('deletion') === 3;
        const pulled = await setMarkedColumnWidth(h, 'deletion', 90);
        out.ignored = pulled === 3 && widthRows() === before && cellsWithMark('deletion') === 3 && cellModifications() === 0;
        await runAllChunked(h, 'accept');
        out.acceptedCleanly = rowsCount() === '2,2,2' && cellMarkNames().every(marks => marks === '-') && !Editor.hasPendingTrackedChanges();
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(Object.assign({ widths: widthRows() }, out)) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  const paragraphAligns = () => {
    const out = [];
    EditorCore.getEditor().state.doc.forEach(node => { if (node.type.name === 'paragraph') out.push(node.attrs.textAlign == null ? '-' : node.attrs.textAlign); });
    return out.join(',');
  };
  cases.push({
    id: 'trackchanges_refusing_an_alignment_changed_twice_gives_back_the_original',
    description: "Suivi allumé, l'alignement d'un paragraphe changé deux fois (centré, puis à droite) : une seule marque, qui garde l'alignement d'origine ; « Refuser » (barre) rend l'alignement d'origine, pas le centré d'entre-deux ; « Accepter » garde l'alignement à droite ; sur deux paragraphes réalignés deux fois, « Tout refuser » rend les deux",
    run: async (h) => {
      try {
        const out = {};
        await h.resetEditor();
        await disableTrackChangesIfOn(h);
        Editor.setHTML('<p>Un</p><p>Aligné</p>');
        await h.sleep(250);
        const original = Editor.getHTML();
        Editor.setTrackChanges(true);
        const ed = EditorCore.getEditor();
        await caretIn(h, 'Aligné', 2);
        ed.commands.setTextAlign('center');
        await h.sleep(700);
        ed.commands.setTextAlign('right');
        await h.sleep(700);
        out.oneMark = pendingValues('textAlign').join() === 'null>"right"';
        await caretIn(h, 'Aligné', 2);
        out.barOpen = barVisible();
        await pressBarButton(h, 'reject');
        out.originalBack = paragraphAligns() === '-,-' && Editor.getHTML() === original && !Editor.hasPendingTrackedChanges();
        ed.commands.setTextAlign('center');
        await h.sleep(700);
        ed.commands.setTextAlign('right');
        await h.sleep(700);
        await caretIn(h, 'Aligné', 2);
        await pressBarButton(h, 'accept');
        out.acceptedKeepsLast = paragraphAligns() === '-,right' && modificationCount() === 0 && !Editor.hasPendingTrackedChanges();
        await h.resetEditor();
        await disableTrackChangesIfOn(h);
        Editor.setHTML('<p>Un</p><p>Deux</p>');
        await h.sleep(250);
        Editor.setTrackChanges(true);
        ed.chain().focus().selectAll().setTextAlign('center').run();
        await h.sleep(700);
        ed.chain().focus().selectAll().setTextAlign('right').run();
        await h.sleep(700);
        out.twoMarks = pendingValues('textAlign').join() === 'null>"right",null>"right"';
        await runAllChunked(h, 'reject');
        out.rejectAllBack = paragraphAligns() === '-,-' && !Editor.hasPendingTrackedChanges();
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_an_alignment_brought_back_to_the_original_leaves_no_suggestion',
    description: "Suivi allumé, un paragraphe d'abord à droite, centré puis remis à droite : plus aucune suggestion en attente (la marque disparaît quand le dernier changement ramène l'alignement d'origine)",
    run: async (h) => {
      try {
        const out = {};
        await h.resetEditor();
        await disableTrackChangesIfOn(h);
        Editor.setHTML('<p>Un</p><p style="text-align: right;">Aligné</p>');
        await h.sleep(250);
        out.startsRight = paragraphAligns() === '-,right';
        Editor.setTrackChanges(true);
        const ed = EditorCore.getEditor();
        await caretIn(h, 'Aligné', 2);
        ed.commands.setTextAlign('center');
        await h.sleep(700);
        out.pending = pendingValues('textAlign').join() === '"right">"center"';
        ed.commands.setTextAlign('right');
        await h.sleep(700);
        out.cleared = modificationCount() === 0 && !Editor.hasPendingTrackedChanges() && paragraphAligns() === '-,right';
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  // === Qui a proposé chaque modification (demande d'Antoine du 04/10 : « indique le nom ou l'email de la personne ayant proposé la modification ») ===
  // Le nom et l'adresse de la personne qui propose une modification s'enregistrent avec elle (colonne SuiviModifications : { auteur, nom, date } par identifiant de modification) et la barre « Accepter /
  // Refuser » les montre (js/floating-toolbars.js:wireSuggestionFloatingToolbar, Editor.getSuggestionAuthors). Une modification que le document n'a jamais enregistrée est celle de la personne devant
  // l'écran ; une modification sans auteur connu (enregistrée avant le suivi des auteurs) ne nomme personne et n'est jamais mise au compte de qui enregistre ensuite. L'identité est lue une fois par session
  // (GristAPI.getCurrentUserEmail / getCurrentUserName) : chaque cas la fixe en tête, avant la première lecture de la page - ces cas viennent donc APRÈS « trackchanges_survives_save_and_reload », qui
  // attend un auteur null.
  const MARIE = { email: 'marie.curie@example.org', name: 'Marie Curie' };
  const JEAN = { author: 'jean.dupont@example.org', authorName: 'Jean Dupont', createdAt: '2026-10-03T09:00:00.000Z' };
  const PAUL = { author: 'paul.martin@example.org', createdAt: '2026-10-03T10:00:00.000Z' };
  const useMarie = () => { stub().setUserEmail(MARIE.email); stub().setUserName(MARIE.name); };
  const suggestionIds = html => Array.from(new Set(Array.from(html.matchAll(/ data-id="([^"]+)"/g), m => m[1])));
  const authorsOf = ids => Editor.getSuggestionAuthors(ids).map(a => a.name + '<' + a.email + '>').join(' | ');
  async function saveAs(h, name) {
    document.getElementById('template-name').value = name;
    await h.clickButton('btn-save');
    await h.sleep(700);
    const row = stub().getRow(TABLE, Templates.getCurrentId());
    let suivi = {};
    try { suivi = JSON.parse(row.SuiviModifications || '{}'); } catch (e) { /* laissé vide, jugé par l'appelant */ }
    return suivi;
  }

  cases.push({
    id: 'trackchanges_without_a_readable_identity_a_new_suggestion_names_nobody',
    description: "Sans identité lisible (la formule user.Email ne rend rien), une suggestion tapée ne nomme personne et rien ne casse : pas d'auteur pour la barre, un auteur null à l'enregistrement",
    run: async (h) => {
      try {
        await h.resetEditor();
        await enableTrackChanges(h);
        Editor.setHTML('<p>Sans identité.</p>');
        await h.focusAtEnd();
        await h.typeText(' Ajout anonyme.');
        const ids = suggestionIds(Editor.getHTML());
        // Le premier appel lance la lecture de l'identité, qui échoue ici ; l'attente laisse la lecture finir avant de juger.
        Editor.getSuggestionAuthors(ids);
        await h.sleep(500);
        const out = { oneSuggestion: ids.length === 1, nobody: authorsOf(ids) === '' };
        const suivi = await saveAs(h, 'Suivi anonyme');
        const entry = suivi[ids[0]] || {};
        out.savedAnonymous = Object.keys(suivi).length === 1 && entry.author === null && !('authorName' in entry);
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) + ' ' + JSON.stringify(suivi) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_a_saved_suggestion_records_who_proposed_it',
    description: "Une suggestion tapée avec le suivi allumé s'enregistre avec l'adresse ET le nom de la personne devant l'écran, et la date (SuiviModifications, même UpdateRecord que Contenu)",
    run: async (h) => {
      try {
        await h.resetEditor();
        useMarie();
        await enableTrackChanges(h);
        Editor.setHTML('<p>Modèle avec auteur.</p>');
        await h.focusAtEnd();
        await h.typeText(' Ajout de Marie.');
        const suivi = await saveAs(h, 'Suivi auteur');
        const ids = Object.keys(suivi);
        const entry = suivi[ids[0]] || {};
        return {
          pass: ids.length === 1 && entry.author === MARIE.email && entry.authorName === MARIE.name && typeof entry.createdAt === 'string',
          notes: 'SuiviModifications=' + JSON.stringify(suivi),
        };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_the_authors_of_loaded_suggestions_are_the_ones_the_document_recorded',
    description: "Un document chargé avec ses auteurs : getSuggestionAuthors rend le nom, ou l'adresse à défaut de nom, sans doublon et dans l'ordre ; une modification sans auteur n'apporte personne",
    run: async (h) => {
      await h.resetEditor();
      useMarie();
      await disableTrackChangesIfOn(h);
      Editor.setHTML('<p>Début <ins data-id="1">ajout de Jean</ins> milieu <ins data-id="2">ajout de Paul</ins> fin <ins data-id="3">ajout sans auteur</ins> <ins data-id="4">autre ajout de Jean</ins>.</p>', {
        1: JEAN, 2: PAUL, 3: { author: null, createdAt: '2026-10-03T11:00:00.000Z' }, 4: JEAN,
      });
      await h.sleep(150);
      const out = {
        jean: authorsOf([1]) === 'Jean Dupont<jean.dupont@example.org>',
        paulWithoutName: authorsOf(['2']) === '<paul.martin@example.org>',
        nobody: authorsOf([3]) === '',
        inOrderWithoutDuplicates: authorsOf([4, 1, 2, 3]) === 'Jean Dupont<jean.dupont@example.org> | <paul.martin@example.org>',
      };
      return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
    },
  });

  cases.push({
    id: 'trackchanges_a_suggestion_without_a_recorded_author_is_not_credited_to_whoever_saves',
    description: "Une suggestion en attente que le document n'a jamais attribuée (enregistrée avant le suivi des auteurs) reste sans auteur, même enregistrée par quelqu'un d'autre : rien n'est mis à son nom",
    run: async (h) => {
      await h.resetEditor();
      useMarie();
      await disableTrackChangesIfOn(h);
      Editor.setHTML('<p>Ancien texte <ins data-id="4">ajouté jadis</ins>.</p>', {});
      await h.sleep(150);
      const before = authorsOf([4]);
      const suivi = await saveAs(h, 'Suivi sans auteur');
      const entry = suivi['4'] || {};
      const out = {
        nobodyBeforeSaving: before === '',
        savedWithoutAuthor: Object.keys(suivi).join() === '4' && entry.author === null && !('authorName' in entry),
        nobodyAfterSaving: authorsOf([4]) === '',
      };
      return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) + ' ' + JSON.stringify(suivi) };
    },
  });

  cases.push({
    id: 'trackchanges_saving_keeps_the_authors_of_the_others_and_adds_the_new_one',
    description: "Marie ouvre un document où Jean a proposé une modification et en propose une : l'enregistrement garde Jean (adresse, nom, date d'origine) pour la sienne et nomme Marie pour la nouvelle",
    run: async (h) => {
      try {
        await h.resetEditor();
        useMarie();
        await disableTrackChangesIfOn(h);
        Editor.setHTML('<p>Texte <ins data-id="1">de Jean</ins> fin.</p>', { 1: JEAN });
        await h.sleep(150);
        await enableTrackChanges(h);
        await h.focusAtEnd();
        await h.typeText(' Ajout de Marie.');
        const suivi = await saveAs(h, 'Suivi deux auteurs');
        const mine = Object.keys(suivi).filter(id => id !== '1');
        const entry = suivi[mine[0]] || {};
        const out = {
          jeanKept: JSON.stringify(suivi['1']) === JSON.stringify(JEAN),
          oneNew: mine.length === 1,
          marieNamed: entry.author === MARIE.email && entry.authorName === MARIE.name,
        };
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) + ' ' + JSON.stringify(suivi) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_a_suggestion_typed_in_this_session_is_the_one_of_the_person_at_the_screen',
    description: "Une suggestion tapée mais pas encore enregistrée est celle de la personne devant l'écran : getSuggestionAuthors la nomme sans attendre l'enregistrement",
    run: async (h) => {
      try {
        await h.resetEditor();
        useMarie();
        await enableTrackChanges(h);
        Editor.setHTML('<p>Texte neuf.</p>');
        await h.focusAtEnd();
        await h.typeText(' Ajout neuf.');
        const ids = suggestionIds(Editor.getHTML());
        // Le premier appel lance la lecture de l'identité quand personne ne l'a faite avant (le cas seul) : on lit ensuite.
        Editor.getSuggestionAuthors(ids);
        await h.sleep(600);
        const authors = authorsOf(ids);
        return { pass: ids.length === 1 && authors === 'Marie Curie<marie.curie@example.org>', notes: 'ids=' + ids.join() + ' auteurs=' + authors };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_after_accepting_every_suggestion_a_new_one_takes_neither_the_old_id_nor_its_author',
    description: "Jean avait proposé la modification 1, Marie la résout (Tout accepter) puis en propose une : la nouvelle n'est pas numérotée 1 (le nom de Jean ne peut pas lui rester collé) et on y lit Marie",
    run: async (h) => {
      try {
        await h.resetEditor();
        useMarie();
        await disableTrackChangesIfOn(h);
        Editor.setHTML('<p>Texte <ins data-id="1">de Jean</ins> fin.</p>', { 1: JEAN });
        await h.sleep(150);
        await enableTrackChanges(h);
        await h.clickButton('v2-btn-accept-all');
        await h.sleep(300);
        const resolved = !Editor.hasPendingTrackedChanges();
        await h.focusAtEnd();
        await h.typeText(' Ajout de Marie.');
        Editor.getSuggestionAuthors(suggestionIds(Editor.getHTML()));
        await h.sleep(600);
        const ids = suggestionIds(Editor.getHTML());
        const out = {
          resolved,
          oneNewSuggestion: ids.length === 1,
          newNumber: ids.length === 1 && ids[0] !== '1',
          marie: authorsOf(ids) === 'Marie Curie<marie.curie@example.org>',
        };
        const suivi = await saveAs(h, 'Suivi numéro neuf');
        out.savedForMarie = Object.keys(suivi).length === 1 && (suivi[ids[0]] || {}).author === MARIE.email;
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) + ' ' + JSON.stringify(suivi) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_the_author_of_a_resolved_suggestion_comes_back_with_undo_even_after_a_save',
    description: "Marie accepte la modification de Jean, enregistre (le JSON la purge), puis annule : la suggestion revient avec le nom de Jean, pas celui de Marie",
    run: async (h) => {
      try {
        await h.resetEditor();
        useMarie();
        await disableTrackChangesIfOn(h);
        Editor.setHTML('<p>Texte <ins data-id="1">de Jean</ins> fin.</p>', { 1: JEAN });
        await h.sleep(150);
        await h.clickButton('v2-btn-accept-all');
        await h.sleep(700);
        const suivi = await saveAs(h, 'Suivi annuler');
        const purged = JSON.stringify(suivi) === '{}';
        EditorCore.getEditor().commands.undo();
        await h.sleep(300);
        const back = suggestionIds(Editor.getHTML());
        const out = { purged, back: back.join() === '1', jean: authorsOf(back) === 'Jean Dupont<jean.dupont@example.org>' };
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) + ' ' + JSON.stringify(suivi) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  // === Lecture : le document comme si toutes les suggestions étaient acceptées (demande d'Antoine du 04/10) ===
  // « En mode lecture afficher comme si toutes les modifications étaient acceptées, avec juste un léger changement de couleur là où des modifs sont présentes. » La Lecture retouche le HTML qu'elle
  // reçoit (js/track-changes-reading.js:acceptedView, appelée par js/reader-mode.js:renderRecord) : le résultat doit être EXACTEMENT celui de « Tout accepter » (comparé ici, cas par cas, au vrai
  // résultat de la lib), la teinte étant la seule différence voulue. Les deux sources de HTML y passent : editor.getHTML() et js/comments.js:buildReaderHtml (Lecture avec commentaires).
  // HTML comparable : la teinte et les repères de position déroulés, les U+200B (repères de saut de paragraphe, que la lib laisse parfois devant un texte) retirés, les mises en forme voisines identiques réunies.
  function comparableHtml(html) {
    const root = document.createElement('div');
    root.innerHTML = HtmlSanitize.clean(html);
    root.querySelectorAll('span.pp-tc-changed, span[data-pp-pos]').forEach(span => span.replaceWith(...span.childNodes));
    root.querySelectorAll('.pp-tc-changed').forEach(el => { el.classList.remove('pp-tc-changed'); if (!el.getAttribute('class')) el.removeAttribute('class'); });
    root.querySelectorAll('[data-pp-atom]').forEach(el => el.removeAttribute('data-pp-atom'));
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const texts = [];
    while (walker.nextNode()) texts.push(walker.currentNode);
    texts.forEach(text => { text.data = text.data.split('​').join(''); });
    root.normalize();
    for (let merged = true; merged;) {
      merged = false;
      for (const el of Array.from(root.querySelectorAll('strong, em, u, s, code, sub, sup, a, span'))) {
        const next = el.nextSibling;
        if (el.parentNode && next && next.nodeType === 1 && next.tagName === el.tagName && el.cloneNode(false).outerHTML === next.cloneNode(false).outerHTML) {
          while (next.firstChild) el.appendChild(next.firstChild);
          next.remove();
          root.normalize();
          merged = true;
          break;
        }
      }
    }
    return root.innerHTML;
  }
  const SUGGESTION_LEFTOVERS = 'ins[data-id], del[data-id], span[data-type="modification"], [data-tc-insertion], [data-tc-deletion], [data-tc-modification]';
  // Ce que la Lecture fait d'un HTML : la vue « comme acceptée », sa teinte et ce qui reste du suivi (rien).
  function acceptedViewOf(html) {
    const root = document.createElement('div');
    root.innerHTML = HtmlSanitize.clean(html);
    TrackChanges.acceptedView(root);
    return { html: comparableHtml(root.innerHTML), tinted: root.querySelectorAll('.pp-tc-changed').length, leftovers: root.querySelectorAll(SUGGESTION_LEFTOVERS).length };
  }
  const deleteSelection = async h => { document.execCommand('delete'); await h.sleep(120); };
  // Une touche pressée comme au clavier : ProseMirror lit l'évènement keydown et passe par les raccourcis de l'éditeur (Entrée coupe le bloc, Retour arrière le rejoint).
  const press = async (h, key) => {
    const keyCode = { Enter: 13, Backspace: 8 }[key];
    EditorCore.getEditor().view.dom.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, keyCode, which: keyCode, bubbles: true, cancelable: true }));
    await h.sleep(120);
  };
  const readingScenarios = [
    ['une insertion', '<p>Alpha beta</p>', async h => { await caretIn(h, 'Alpha beta', 10); await h.typeText(' XX'); }, true],
    ['un mot supprimé entre deux espaces (une seule espace reste)', '<p>Garder retirer fin</p>', async h => {
      await selectDoc(h, textPos('retirer', 0), textPos('retirer', 7)); await deleteSelection(h);
    }, false],
    ['un remplacement', '<p>Un mot à changer ici</p>', async h => {
      await selectDoc(h, textPos('changer', 0), textPos('changer', 7)); document.execCommand('insertText', false, 'nouveau'); await h.sleep(120);
    }, true],
    ['une suppression à cheval sur deux paragraphes', '<p>Alpha beta</p><p>Gamma delta</p><p>Epsilon</p>', async h => {
      await selectDoc(h, textPos('beta', 0), textPos('Gamma', 5)); await deleteSelection(h);
    }, false],
    ['une suppression sur trois paragraphes', '<p>Alpha beta</p><p>Gamma</p><p>Epsilon zeta</p><p>Fin</p>', async h => {
      await selectDoc(h, textPos('beta', 0), textPos('Epsilon', 7)); await deleteSelection(h);
    }, false],
    ['une suppression à cheval sur deux items de liste', '<ul><li><p>Un deux</p></li><li><p>Trois quatre</p></li><li><p>Cinq</p></li></ul>', async h => {
      await selectDoc(h, textPos('deux', 0), textPos('Trois', 5)); await deleteSelection(h);
    }, false],
    ['Entrée au milieu d\'un paragraphe, puis du texte', '<p>Alpha beta</p><p>Fin</p>', async h => { await caretIn(h, 'Alpha beta', 5); await press(h, 'Enter'); await h.typeText('NEW'); }, true],
    ['Retour arrière au début d\'un paragraphe', '<p>Alpha</p><p>Beta</p>', async h => { await caretIn(h, 'Beta', 0); await press(h, 'Backspace'); }, false],
    ['un item de liste ajouté', '<ul><li><p>Un</p></li><li><p>Deux</p></li></ul>', async h => { await caretIn(h, 'Deux', 4); await press(h, 'Enter'); await h.typeText('Trois'); }, true],
    ['un texte mis en gras (suppression + insertion de même id)', '<p>Un mot important ici</p>', async h => {
      await selectDoc(h, textPos('important', 0), textPos('important', 9)); EditorCore.getEditor().commands.toggleBold(); await h.sleep(120);
    }, true],
    ['un alignement changé (marque sur le bloc)', '<p>Un</p><p>Aligné</p>', async h => { await caretIn(h, 'Aligné', 2); EditorCore.getEditor().commands.setTextAlign('right'); await h.sleep(120); }, true],
    ['une insertion dans un mot en gras', '<p>Un <strong>mot gras</strong> ici</p>', async h => { await caretIn(h, 'mot gras', 3); await h.typeText('XY'); }, true],
    ['deux suppressions séparées par une espace', '<p>a b c d</p>', async h => {
      await selectDoc(h, textPos('a b c d', 2), textPos('a b c d', 3)); await deleteSelection(h);
      await selectDoc(h, textPos(' c d', 1), textPos(' c d', 2)); await deleteSelection(h);
    }, false],
  ];
  const WIDTHS = '<table><tbody><tr><td colwidth="100"><p>a1</p></td><td colwidth="150"><p>b1</p></td><td colwidth="80"><p>c1</p></td></tr><tr><td colwidth="100"><p>a2</p></td><td colwidth="150"><p>b2</p></td><td colwidth="80"><p>c2</p></td></tr></tbody></table><p>fin</p>';
  const MERGED = '<table><tbody><tr><td colspan="2"><p>ab</p></td><td><p>c1</p></td></tr><tr><td><p>a2</p></td><td><p>b2</p></td><td><p>c2</p></td></tr></tbody></table><p>fin</p>';
  const THREE_ROWS = '<table><tbody><tr><td><p>a1</p></td><td><p>b1</p></td></tr><tr><td><p>a2</p></td><td><p>b2</p></td></tr><tr><td><p>a3</p></td><td><p>b3</p></td></tr></tbody></table><p>fin</p>';
  const tableScenarios = [
    ['une colonne ajoutée (les largeurs restent)', WIDTHS, 'b1', 'col-after', true],
    ['une colonne supprimée (la largeur du tableau suit)', WIDTHS, 'b1', 'col-del', false],
    ['la première colonne supprimée', WIDTHS, 'a1', 'col-del', false],
    ['une colonne supprimée à travers une cellule fusionnée', MERGED, 'b2', 'col-del', false],
    ['une colonne ajoutée à travers une cellule fusionnée', MERGED, 'b2', 'col-before', true],
    ['une ligne ajoutée', THREE_ROWS, 'a2', 'row-after', true],
    ['la première ligne supprimée', THREE_ROWS, 'a1', 'row-del', false],
  ];
  // Une même construction, vue de la Lecture par les deux HTML qu'elle reçoit, puis comparée à ce que « Tout accepter » donne vraiment.
  async function readingAgainstAcceptAll(h, name, tinted) {
    const pending = Editor.getHTML();
    const fromEditor = acceptedViewOf(pending);
    const fromComments = acceptedViewOf(await Comments.buildReaderHtml());
    EditorCore.getEditor().chain().focus().acceptAllSuggestionsChunked().run();
    await h.sleep(200);
    const real = comparableHtml(Editor.getHTML());
    const same = fromEditor.html === real && fromComments.html === real;
    const clean = fromEditor.leftovers === 0 && fromComments.leftovers === 0;
    const tint = !tinted || (fromEditor.tinted > 0 && fromComments.tinted > 0);
    return same && clean && tint ? null : { name, same, clean, tint, pending: pending.slice(0, 900), view: fromEditor.html.slice(0, 900), viewComments: fromComments.html.slice(0, 900), real: real.slice(0, 900) };
  }

  cases.push({
    id: 'trackchanges_reading_view_equals_accept_all_on_text_edits',
    description: "Le document que la Lecture montre (js/track-changes-reading.js:acceptedView) est exactement celui que « Tout accepter » donne, pour treize façons de modifier du texte : insertion, mot supprimé entre deux espaces (une seule reste), remplacement, suppression sur deux ou trois paragraphes ou sur deux items de liste, Entrée, Retour arrière, item ajouté, gras, alignement - depuis le HTML de l'éditeur comme depuis celui de la Lecture avec commentaires - sans <ins>, <del> ni marque de suivi, avec de la teinte là où du texte est ajouté ou une mise en forme change.",
    run: async (h) => {
      try {
        const failures = [];
        for (const [name, html, build, tinted] of readingScenarios) {
          await documentWithInsertions(h, html, []);
          await build(h);
          const failure = await readingAgainstAcceptAll(h, name, tinted);
          if (failure) failures.push(failure);
        }
        return { pass: failures.length === 0, notes: failures.length ? JSON.stringify(failures) : readingScenarios.length + ' constructions identiques à « Tout accepter »' };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_reading_view_equals_accept_all_on_table_columns_and_rows',
    description: "Colonnes et lignes suivies : la Lecture montre le tableau tel que « Tout accepter » le laisse - cases, colonnes (les <col> et la largeur du tableau refaits d'après la première ligne, comme Tiptap), lignes, cases fusionnées - depuis le HTML de l'éditeur comme depuis celui de la Lecture avec commentaires (dont le sérialiseur écrit maintenant la marque en attribut de la case, sinon l'analyseur HTML sortait la case de son tableau), avec de la teinte sur ce qui est ajouté.",
    run: async (h) => {
      try {
        const failures = [];
        for (const [name, html, cell, action, tinted] of tableScenarios) {
          await loadTable(h, html, cell, true);
          await pressTableButton(h, action);
          const failure = await readingAgainstAcceptAll(h, name, tinted);
          if (failure) failures.push(failure);
        }
        return { pass: failures.length === 0, notes: failures.length ? JSON.stringify(failures) : tableScenarios.length + ' tableaux identiques à « Tout accepter »' };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_reading_renders_the_accepted_document_with_a_light_tint_in_light_and_dark',
    description: "Dans la vraie Lecture (ReaderMode.render, aussi quand le HTML vient d'une fonction comme pour un macro-modèle) : plus d'<ins>, de <del> ni de marque de suivi, le texte supprimé a disparu, le texte ajouté a un fond vert pâle (rgb(229, 246, 238), le même en clair et en sombre, texte à 4,5:1 au moins) SANS changer la couleur du texte ni le souligner, une case ajoutée prend la teinte même avec un fond posé en ligne, et le document de l'éditeur garde ses suggestions (rien n'est accepté pour de bon).",
    run: async (h) => {
      const root = document.documentElement;
      const themeBefore = root.getAttribute('data-theme');
      const containers = [document.getElementById('reader-container'), document.getElementById('editor-container')];
      const displayBefore = containers.map(el => el.style.display);
      try {
        await h.resetEditor();
        await disableTrackChangesIfOn(h);
        const pending = '<p>Début <ins data-id="1">ajouté</ins> milieu <del data-id="2">retiré</del> fin.</p><p>Texte normal.</p>'
          + '<p>Coupé<ins data-id="3">​</ins></p><p><ins data-id="3">​suite</ins> du texte</p>'
          + '<span data-type="modification" data-id="4" type="attr" attrname="textAlign" newvalue="right"><p style="text-align: right;">Aligné</p></span>'
          + '<table><tbody><tr><td><p>A</p></td><td data-tc-deletion="5"><p>B</p></td><td data-tc-insertion="6" style="background-color: #fff2cc;"><p>N</p></td></tr></tbody></table>';
        Editor.setHTML(pending);
        await h.sleep(250);
        const suggestionsKept = () => /<ins |<del /.test(Editor.getHTML());
        const out = {};
        for (const [label, source] of [['html', pending], ['fonction', () => pending]]) {
          const content = await h.renderReaderMode(source, null);
          out[label] = {
            leftovers: content.querySelectorAll(SUGGESTION_LEFTOVERS).length,
            text: content.textContent.replace(/​/g, ''),
          };
        }
        const content = document.querySelector('#reader-container .reader-content');
        const plain = Array.from(content.querySelectorAll('p')).find(p => p.textContent === 'Texte normal.');
        const inserted = content.querySelector('span.pp-tc-changed');
        const cell = content.querySelector('td.pp-tc-changed');
        const luminance = css => {
          const [r, g, b] = css.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map(v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const ratio = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
        const byTheme = {};
        for (const theme of ['light', 'dark']) {
          root.setAttribute('data-theme', theme);
          const cs = getComputedStyle(inserted);
          byTheme[theme] = { background: cs.backgroundColor, color: cs.color, sameColor: cs.color === getComputedStyle(plain).color, plainDecoration: cs.textDecorationLine === 'none', ratio: Math.round(ratio(cs.color, cs.backgroundColor) * 100) / 100, cell: getComputedStyle(cell).backgroundColor };
        }
        const tinted = Array.from(content.querySelectorAll('.pp-tc-changed')).map(el => el.tagName + ':' + el.textContent);
        const textOk = out.html.text.indexOf('retiré') === -1 && out.html.text.indexOf('Début ajouté milieu fin.') !== -1 && out.html.text.indexOf('Coupé') !== -1 && out.html.text.indexOf('suite du texte') !== -1 && out.html.text.indexOf('B') === -1;
        const gone = out.html.leftovers === 0 && out.fonction.leftovers === 0 && out.fonction.text === out.html.text;
        const tint = ['light', 'dark'].every(theme => byTheme[theme].background === 'rgb(229, 246, 238)' && byTheme[theme].cell === 'rgb(229, 246, 238)' && byTheme[theme].sameColor && byTheme[theme].plainDecoration && byTheme[theme].ratio >= 4.5);
        const alignTinted = tinted.some(item => item.startsWith('P:Aligné'));
        return { pass: textOk && gone && tint && alignTinted && suggestionsKept(), notes: JSON.stringify({ textOk, gone, tint, alignTinted, suggestionsKept: suggestionsKept(), byTheme, tinted, out }) };
      } finally {
        if (themeBefore === null) root.removeAttribute('data-theme'); else root.setAttribute('data-theme', themeBefore);
        containers.forEach((el, i) => { el.style.display = displayBefore[i]; });
      }
    },
  });

  cases.push({
    id: 'trackchanges_reading_with_comments_keeps_comment_positions_after_the_accepted_view',
    description: "Lecture avec commentaires (js/comments.js:buildReaderHtml) : le texte supprimé a disparu et les repères de position (data-pp-pos) désignent toujours le bon texte du document - y compris quand la vue retire une espace en trop ou le U+200B d'un saut de paragraphe au début d'un texte - sinon un commentaire serait posé à côté de ce qui est sélectionné.",
    run: async (h) => {
      try {
        await documentWithInsertions(h, '<p>Garder retirer fin</p><p>Alpha beta</p>', []);
        await selectDoc(h, textPos('retirer', 0), textPos('retirer', 7)); await deleteSelection(h);
        await caretIn(h, 'Alpha beta', 5); await press(h, 'Enter'); await h.typeText('NEW');
        const html = await Comments.buildReaderHtml();
        const root = document.createElement('div');
        root.innerHTML = HtmlSanitize.clean(html);
        TrackChanges.acceptedView(root);
        const doc = EditorCore.getEditor().state.doc;
        const spans = Array.from(root.querySelectorAll('span[data-pp-pos]'));
        const wrong = spans.filter(span => doc.textBetween(Number(span.getAttribute('data-pp-pos').split(':')[1]), Number(span.getAttribute('data-pp-pos').split(':')[1]) + span.textContent.length) !== span.textContent);
        const trimmed = spans.some(span => span.textContent === 'fin') && spans.some(span => span.textContent === 'NEW');
        return { pass: spans.length > 0 && wrong.length === 0 && trimmed && root.textContent.indexOf('retirer') === -1, notes: JSON.stringify({ spans: spans.length, wrong: wrong.map(s => s.getAttribute('data-pp-pos') + ':' + s.textContent), trimmed, text: root.textContent }) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_reading_survives_a_failing_accepted_view',
    description: "Si la vue « comme acceptée » échoue en route (js/reader-mode.js:renderRecord), la Lecture ne reste ni vide ni à moitié transformée : elle montre le document tel qu'avant, suggestions visibles, et l'erreur va à la console.",
    run: async (h) => {
      const original = TrackChanges.acceptedView;
      const consoleError = console.error;
      const logged = [];
      const containers = [document.getElementById('reader-container'), document.getElementById('editor-container')];
      const displayBefore = containers.map(el => el.style.display);
      try {
        await h.resetEditor();
        await disableTrackChangesIfOn(h);
        TrackChanges.acceptedView = (root) => { root.innerHTML = ''; throw new Error('vue impossible'); };
        console.error = (...args) => { logged.push(String(args[0])); };
        const content = await h.renderReaderMode('<p>Début <ins data-id="1">ajouté</ins> milieu <del data-id="2">retiré</del> fin.</p>', null);
        const kept = content.querySelectorAll('ins').length === 1 && content.querySelectorAll('del').length === 1 && content.textContent.indexOf('Début ajouté milieu retiré fin.') !== -1;
        const reported = logged.filter(line => line.indexOf('vue « comme acceptée » impossible') !== -1).length === 1;
        return { pass: kept && reported, notes: JSON.stringify({ kept, reported, logged, html: content.innerHTML.slice(0, 300) }) };
      } finally {
        TrackChanges.acceptedView = original;
        console.error = consoleError;
        containers.forEach((el, i) => { el.style.display = displayBefore[i]; });
      }
    },
  });

  // === Exports : le PDF, le Word et l'Excel sortent le document comme la Lecture, sans teinte (choix d'Antoine, 04/10) ===
  // Carte « Faire sortir le PDF, le Word et l'Excel comme la Lecture, modifications acceptées ? » : « Acceptées, sans teinte ». Les trois exports lisent le HTML du modèle par ReaderMode.preview
  // (js/reader-mode.js:expandedWrapper), qui le passe par TrackChanges.acceptedView sans teinte : le texte supprimé n'y est plus (il y sortait barré), le texte ajouté s'écrit comme le reste, et le
  // modèle garde ses suggestions en attente. Les en-têtes et pieds de page prennent le même chemin (js/export-common.js:resolveZone) ; ceux de la Lecture aussi (resolveHeaderFooterZone), avec la teinte.
  const EXPORT_RECORD = { id: 1 };
  const exportedHtml = html => ReaderMode.preview(html, null, EXPORT_RECORD);
  const hasSuggestions = html => /<ins |<del |data-tc-|data-type="modification"/.test(html);
  // Supprimer une colonne à travers une cellule fusionnée : le bouton est grisé sous le suivi (js/floating-toolbars.js), rien n'est donc en attente ; l'export reste le même.
  const LOCKED_UNDER_TRACKING = new Set(['une colonne supprimée à travers une cellule fusionnée']);
  // Une même construction, exportée avec ses suggestions en attente, puis comparée à l'export du document que « Tout accepter » donne vraiment : pareil, et rien du suivi ni de la teinte ne reste.
  async function exportAgainstAcceptAll(h, name) {
    const pending = Editor.getHTML();
    const exported = await exportedHtml(pending);
    EditorCore.getEditor().chain().focus().acceptAllSuggestionsChunked().run();
    await h.sleep(200);
    const real = comparableHtml(await exportedHtml(Editor.getHTML()));
    const view = comparableHtml(exported);
    const holder = document.createElement('div');
    holder.innerHTML = exported;
    const clean = !/pp-tc-changed/.test(exported) && holder.querySelectorAll(SUGGESTION_LEFTOVERS).length === 0 && !holder.querySelector('ins, del');
    const pendingHadSuggestions = hasSuggestions(pending) || LOCKED_UNDER_TRACKING.has(name);
    return pendingHadSuggestions && view === real && clean ? null : { name, pendingHadSuggestions, same: view === real, clean, pending: pending.slice(0, 900), view: view.slice(0, 900), real: real.slice(0, 900) };
  }
  const EXPORT_PENDING = '<p>Début <ins data-id="1">ajouté</ins> milieu <del data-id="2">retiré</del> fin.</p>'
    + '<p>Coupé<ins data-id="3">​</ins></p><p><ins data-id="3">​suite</ins> du texte</p>'
    + '<span data-type="modification" data-id="4" type="attr" attrname="textAlign" newvalue="right"><p style="text-align: right;">Aligné</p></span>'
    + '<table><tbody><tr><td><p>A</p></td><td data-tc-deletion="5"><p>B</p></td><td data-tc-insertion="6" style="background-color: #fff2cc;"><p>N</p></td></tr></tbody></table>';
  const EXPORT_HEADER_FOOTER = {
    enabled: true, differentFirstPage: false,
    header: { default: '<p>En-tête <del data-id="9">brouillon</del><ins data-id="10">final</ins></p>', first: '' },
    footer: { default: '<p>Pied <ins data-id="11">validé</ins> <del data-id="12">provisoire</del></p>', first: '' },
  };
  const compact = text => String(text).replace(/\s+/g, '');
  const meaningfulTexts = paragraphs => paragraphs.map(p => p.text).filter(text => text.trim() !== '');

  cases.push({
    id: 'trackchanges_exports_read_the_document_as_accepted_like_accept_all',
    description: "Ce que le PDF, le Word et l'Excel lisent du modèle (ReaderMode.preview) est exactement le document que « Tout accepter » donne, pour les treize façons de modifier du texte et les sept tableaux de la Lecture - sans <ins>, <del>, marque de suivi ni teinte (.pp-tc-changed) : le texte supprimé n'y est plus, le texte ajouté s'y écrit comme le reste.",
    run: async (h) => {
      try {
        const failures = [];
        for (const [name, html, build] of readingScenarios) {
          await documentWithInsertions(h, html, []);
          await build(h);
          const failure = await exportAgainstAcceptAll(h, name);
          if (failure) failures.push(failure);
        }
        for (const [name, html, cell, action] of tableScenarios) {
          await loadTable(h, html, cell, true);
          await pressTableButton(h, action);
          const failure = await exportAgainstAcceptAll(h, name);
          if (failure) failures.push(failure);
        }
        return { pass: failures.length === 0, notes: failures.length ? JSON.stringify(failures) : (readingScenarios.length + tableScenarios.length) + ' exports identiques à « Tout accepter », sans teinte' };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_exports_word_comes_out_as_accepted_without_strike_or_tint',
    description: "Le .docx d'un modèle aux suggestions en attente (texte ajouté, texte supprimé, saut de paragraphe, alignement changé, case supprimée et case ajoutée) et d'en-têtes et de pieds de page qui en ont aussi : le texte supprimé n'est écrit nulle part, aucun passage n'est barré, aucun fond de teinte (E5F6EE) n'est posé, le texte ajouté est écrit comme le reste - et le modèle de l'éditeur garde ses suggestions.",
    run: async (h) => {
      try {
        await h.resetEditor();
        await disableTrackChangesIfOn(h);
        Editor.setHTML(EXPORT_PENDING);
        await h.sleep(250);
        const pending = Editor.getHTML();
        const docx = await h.exportDocxParts(pending, EXPORT_HEADER_FOOTER);
        const body = meaningfulTexts(h.docxParagraphs(docx.doc));
        const header = h.docxParagraphs(docx.part('word/header1.xml'));
        const footer = h.docxParagraphs(docx.part('word/footer1.xml'));
        const everyPart = Object.keys(docx.parts).map(name => docx.parts[name]).join('\n');
        const struck = [docx.doc, docx.part('word/header1.xml'), docx.part('word/footer1.xml')].some(xml => h.docxParagraphs(xml).some(p => p.runs.some(r => r.strike)));
        const checks = {
          body: body.join('|') === 'Début ajouté milieu fin.|Coupé|suite du texte|Aligné|A|N',
          header: meaningfulTexts(header).join('|') === 'En-tête final',
          footer: compact(meaningfulTexts(footer).join('|')) === compact('Pied validé'),
          deletedTextGone: !/retiré|brouillon|provisoire/.test(everyPart),
          nothingStruck: !struck,
          noTint: !/E5F6EE/i.test(everyPart),
          templateKeepsSuggestions: hasSuggestions(Editor.getHTML()) && Editor.getHTML() === pending,
        };
        return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, body, header: meaningfulTexts(header), footer: meaningfulTexts(footer) }) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_exports_pdf_comes_out_as_accepted_without_strike_or_tint',
    description: "Le PDF d'un modèle aux suggestions en attente et d'en-têtes et de pieds de page qui en ont aussi, relu dans le fichier (pdf.js) : le texte supprimé n'est peint nulle part, le texte ajouté l'est comme le reste (une seule espace entre les mots quand une suppression retire un mot entouré d'espaces), rien n'est barré (lineThrough) ni teinté.",
    run: async (h) => {
      try {
        await h.resetEditor();
        await disableTrackChangesIfOn(h);
        Editor.setHTML(EXPORT_PENDING);
        await h.sleep(250);
        const pdf = await h.exportPdfContent(Editor.getHTML(), EXPORT_HEADER_FOOTER);
        const truth = await h.extractPdfGroundTruth(pdf.base64);
        const painted = truth.pages.map(page => page.textItems.map(item => item.str).join(' ')).join(' ');
        const zone = fn => { try { return typeof fn === 'function' ? fn(1, 1) : fn; } catch (e) { return null; } };
        const definition = JSON.stringify([pdf.docDefinition.content, zone(pdf.docDefinition.header), zone(pdf.docDefinition.footer)]);
        const checks = {
          bodyPainted: compact(painted).includes(compact('Début ajouté milieu fin.')) && compact(painted).includes(compact('suite du texte')),
          headerFooterPainted: compact(painted).includes('En-têtefinal') && compact(painted).includes('Piedvalidé'),
          deletedTextGone: !/retiré|brouillon|provisoire/.test(painted),
          deletedCellGone: !/\bB\b/.test(painted),
          nothingStruck: definition.indexOf('lineThrough') === -1,
          noTint: !/e5f6ee/i.test(definition),
        };
        return { pass: Object.values(checks).every(Boolean), notes: JSON.stringify({ checks, painted: painted.slice(0, 400) }) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_exports_header_footer_zones_are_resolved_as_accepted',
    description: "Les quatre fragments d'en-tête et de pied que le PDF et le Word reçoivent (ExportCommon.resolveHeaderFooterVariables) sont déjà « comme acceptés » : ni <ins>, <del> ni teinte, le texte supprimé n'y est plus.",
    run: async (h) => {
      await h.resetEditor();
      const hf = {
        enabled: true, differentFirstPage: true,
        header: { default: EXPORT_HEADER_FOOTER.header.default, first: '<p>Première <del data-id="13">ancienne</del><ins data-id="14">page</ins></p>' },
        footer: { default: EXPORT_HEADER_FOOTER.footer.default, first: '<p><del data-id="15">Rien</del></p>' },
      };
      const zones = await ExportCommon.resolveHeaderFooterVariables(hf, null, EXPORT_RECORD);
      const text = html => { const box = document.createElement('div'); box.innerHTML = html || ''; return { text: box.textContent.replace(/\s+/g, ' ').trim(), leftovers: box.querySelectorAll('ins, del, .pp-tc-changed').length }; };
      const read = { headerDefault: text(zones.header.default), headerFirst: text(zones.header.first), footerDefault: text(zones.footer.default), footerFirst: text(zones.footer.first) };
      const pass = read.headerDefault.text === 'En-tête final' && read.headerFirst.text === 'Première page' && read.footerDefault.text === 'Pied validé' && read.footerFirst.text === ''
        && Object.values(read).every(zone => zone.leftovers === 0);
      return { pass, notes: JSON.stringify(read) };
    },
  });

  cases.push({
    id: 'trackchanges_reading_header_footer_zones_show_the_accepted_text_with_the_tint',
    description: "Les en-têtes et les pieds de page de la Lecture (l'espaceur du bord de la feuille) montrent aussi leurs suggestions comme acceptées : le texte supprimé n'y est plus, ni <ins> ni <del>, et ce qui est ajouté a le fond vert pâle de la Lecture (rgb(229, 246, 238)), texte inchangé.",
    run: async (h) => {
      const containers = [document.getElementById('reader-container'), document.getElementById('editor-container')];
      const displayBefore = containers.map(el => el.style.display);
      try {
        await h.resetEditor();
        await disableTrackChangesIfOn(h);
        h.setA4Preview(true);
        await h.renderReaderMode('<p>Corps</p>', EXPORT_HEADER_FOOTER);
        const zoneOf = selector => {
          const el = document.querySelector('#reader-container ' + selector);
          if (!el) return null;
          const tinted = el.querySelector('.pp-tc-changed');
          return { text: el.textContent.replace(/\s+/g, ' ').trim(), leftovers: el.querySelectorAll('ins, del').length, tinted: tinted ? tinted.textContent : null, background: tinted ? getComputedStyle(tinted).backgroundColor : null };
        };
        const header = zoneOf('.v2-page-edge-top');
        const footer = zoneOf('.v2-page-edge-bottom');
        const pass = !!header && !!footer && header.text === 'En-tête final' && footer.text === 'Pied validé' && header.leftovers === 0 && footer.leftovers === 0
          && header.tinted === 'final' && footer.tinted === 'validé' && header.background === 'rgb(229, 246, 238)' && footer.background === 'rgb(229, 246, 238)';
        return { pass, notes: JSON.stringify({ header, footer }) };
      } finally {
        h.setA4Preview(false);
        containers.forEach((el, i) => { el.style.display = displayBefore[i]; });
      }
    },
  });

  // --- L'option « Suivre la mise en forme » (menu « Édition collaborative », éteinte par défaut, Editor.setFormatTracking) ---
  // Éteinte, une mise en forme seule (gras, couleur, alignement, titre, liste, citation, fond de case) s'applique sans suggestion ; le texte et les objets restent suivis. Allumée : comme avant (le passage barré puis réécrit mis
  // en forme, une marque « modification » sur un réglage de bloc). Un document sans suggestion en HTML : ni <ins>, ni <del>, ni marque « modification ».
  const FORMAT_KEY = 'pp_track_format';
  const noSuggestion = () => !Editor.hasPendingTrackedChanges() && !/<ins\b|<del\b|data-type="modification"|data-tc-/.test(Editor.getHTML());
  const formatOptionsOff = async (h, html) => {
    PersonStore.remove(FORMAT_KEY);
    await h.resetEditor();
    await disableTrackChangesIfOn(h);
    Editor.setHTML(html);
    await h.sleep(200);
    Editor.setTrackChanges(true);
  };

  cases.push({
    id: 'trackchanges_format_option_is_off_by_default_and_the_menu_row_turns_it_on_and_off',
    description: "L'option « Suivre la mise en forme » est éteinte tant que rien n'est choisi ; sa ligne du menu « Édition collaborative » la bascule (enfoncée, aria-pressed) et le choix est gardé (pp_track_format) ; éteindre le suivi ne l'éteint pas",
    run: async (h) => {
      try {
        const out = {};
        PersonStore.remove(FORMAT_KEY);
        Editor.setHTML('<p>Texte</p>');
        await selectDoc(h, 2);   // la barre d'outils relit l'option à chaque transaction
        const row = () => document.getElementById('v2-btn-track-format');
        out.rowExists = !!row() && /mise en forme|formatting/i.test(row().textContent);
        out.defaultOff = Editor.isFormatTrackingOn() === false && PersonStore.get(FORMAT_KEY) === null && row().getAttribute('aria-pressed') === 'false' && !row().classList.contains('is-active');
        await h.clickButton('v2-btn-track-format');
        out.on = Editor.isFormatTrackingOn() === true && PersonStore.get(FORMAT_KEY) === '1' && row().getAttribute('aria-pressed') === 'true' && row().classList.contains('is-active');
        await h.clickButton('v2-btn-track-format');
        out.off = Editor.isFormatTrackingOn() === false && PersonStore.get(FORMAT_KEY) === '0' && row().getAttribute('aria-pressed') === 'false' && !row().classList.contains('is-active');
        await h.clickButton('v2-btn-track-format');
        await enableTrackChanges(h);
        await disableTrackChangesIfOn(h);
        out.keptWithTracking = Editor.isFormatTrackingOn() === true;
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { PersonStore.remove(FORMAT_KEY); await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_format_option_off_applies_character_formatting_without_suggestion',
    description: 'Option éteinte, suivi allumé : gras, couleur et taille sur un mot ne laissent ni passage barré ni insertion (le document ne grossit pas), le mot reste écrit une fois, un seul Annuler défait le gras',
    run: async (h) => {
      try {
        const out = {};
        await formatOptionsOff(h, '<p>Un mot important ici</p>');
        const ed = EditorCore.getEditor();
        const from = textPos('important', 0);
        const size = Editor.getHTML().length;
        await selectDoc(h, from, from + 'important'.length);
        ed.chain().focus().toggleBold().run();
        await h.sleep(120);
        out.bold = noSuggestion() && Editor.getHTML() === '<p>Un mot <strong>important</strong> ici</p>';
        ed.chain().focus().setTextColor('#d9480f').run();
        ed.chain().focus().setFontSize('24px').run();
        await h.sleep(120);
        const html = Editor.getHTML();
        out.colorAndSize = noSuggestion() && /color: rgb\(217, 72, 15\)/.test(html) && /font-size: 24px/.test(html) && (html.match(/important/g) || []).length === 1;
        out.noGrowth = html.length < size + 160;
        for (let i = 0; i < 3; i++) { ed.commands.undo(); await h.sleep(60); }
        out.undone = Editor.getHTML() === '<p>Un mot important ici</p>' && noSuggestion();
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) + ' ' + html };
      } finally { PersonStore.remove(FORMAT_KEY); await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_format_option_off_applies_block_formatting_without_suggestion',
    description: 'Option éteinte, suivi allumé : alignement, titre, liste à puces, citation et « Garder avec le suivant » s\'appliquent sans suggestion, le texte de chaque bloc reste écrit une seule fois',
    run: async (h) => {
      try {
        const out = {};
        await formatOptionsOff(h, '<p>Premier bloc</p><p>Deuxième bloc</p><p>Troisième bloc</p><p>Quatrième bloc</p>');
        const ed = EditorCore.getEditor();
        const once = text => (Editor.getHTML().match(new RegExp(text, 'g')) || []).length === 1;
        await caretIn(h, 'Premier', 2);
        ed.chain().focus().setTextAlign('center').run();
        await h.sleep(100);
        out.align = noSuggestion() && /<p style="text-align: center;">Premier bloc<\/p>/.test(Editor.getHTML());
        await caretIn(h, 'Deuxième', 2);
        ed.chain().focus().setHeading({ level: 2 }).run();
        await h.sleep(100);
        out.heading = noSuggestion() && /<h2[^>]*>Deuxième bloc<\/h2>/.test(Editor.getHTML()) && once('Deuxième');
        await caretIn(h, 'Troisième', 2);
        ed.chain().focus().toggleBulletList().run();
        await h.sleep(100);
        out.list = noSuggestion() && /<ul[^>]*><li[^>]*><p[^>]*>Troisième bloc<\/p><\/li><\/ul>/.test(Editor.getHTML()) && once('Troisième');
        await caretIn(h, 'Quatrième', 2);
        ed.chain().focus().toggleBlockquote().run();
        await h.sleep(100);
        out.quote = noSuggestion() && /<blockquote[^>]*><p[^>]*>Quatrième bloc<\/p><\/blockquote>/.test(Editor.getHTML()) && once('Quatrième');
        await caretIn(h, 'Premier', 2);
        ed.chain().focus().updateAttributes('paragraph', { keepNext: true }).run();
        await h.sleep(100);
        out.keepNext = noSuggestion() && /data-keep-next|data-keepnext/i.test(Editor.getHTML());
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) + ' ' + Editor.getHTML() };
      } finally { PersonStore.remove(FORMAT_KEY); await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_format_option_off_applies_a_cell_background_without_suggestion',
    description: 'Option éteinte, suivi allumé : le fond d\'une case de tableau s\'applique sans marque « modification » ; allumée, la marque est posée comme avant',
    run: async (h) => {
      try {
        const out = {};
        const table = '<table><tbody><tr><td><p>A1</p></td><td><p>B1</p></td></tr></tbody></table>';
        await formatOptionsOff(h, table);
        const ed = EditorCore.getEditor();
        await caretIn(h, 'A1', 1);
        ed.chain().focus().setCellAttribute('backgroundColor', '#ffe066').run();
        await h.sleep(100);
        out.offNoSuggestion = noSuggestion() && /background-color: rgb\(255, 224, 102\)/.test(Editor.getHTML());
        Editor.setFormatTracking(true);
        Editor.setHTML(table);
        await h.sleep(200);
        await caretIn(h, 'A1', 1);
        ed.chain().focus().setCellAttribute('backgroundColor', '#ffe066').run();
        await h.sleep(100);
        out.onSuggested = Editor.hasPendingTrackedChanges() && /data-tc-modification|data-type="modification"/.test(Editor.getHTML());
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { PersonStore.remove(FORMAT_KEY); await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_format_option_off_keeps_text_and_objects_tracked',
    description: 'Option éteinte : taper, supprimer un mot, insérer une bulle ou un saut de page restent des suggestions ; un texte tapé puis mis en gras reste une seule insertion',
    run: async (h) => {
      try {
        const out = {};
        await formatOptionsOff(h, '<p>Garder ceci, retirer cela, fin.</p>');
        const ed = EditorCore.getEditor();
        ed.chain().focus('end').insertContent(' Ajout suivi.').run();
        await h.sleep(100);
        out.typed = /<ins\b[^>]*> Ajout suivi\.<\/ins>/.test(Editor.getHTML());
        const from = textPos('retirer cela', 0);
        await selectDoc(h, from, from + 'retirer cela'.length);
        ed.chain().focus().deleteSelection().run();
        await h.sleep(150);
        out.deleted = /<del\b[^>]*>retirer cela<\/del>/.test(Editor.getHTML());
        const added = textPos('Ajout suivi', 0);
        await selectDoc(h, added, added + 'Ajout suivi'.length);
        ed.chain().focus().toggleBold().run();
        await h.sleep(120);
        const html = Editor.getHTML();
        out.boldInsertion = (html.match(/<ins\b/g) || []).length === 1 && /<strong>Ajout suivi<\/strong>/.test(html) && !/<del\b[^>]*>[^<]*Ajout/.test(html);
        ed.chain().focus().setTextSelection(1).insertContent({ type: 'varBadge', attrs: { table: 'T', column: 'Nom', key: 'Nom' } }).run();
        await h.sleep(120);
        out.variable = /<ins\b[^>]*><span class="var-badge"/.test(Editor.getHTML());
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) + ' ' + Editor.getHTML() };
      } finally { PersonStore.remove(FORMAT_KEY); await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_format_option_on_tracks_character_formatting_as_before',
    description: 'Option allumée : un mot mis en gras est suivi comme avant (l\'ancien passage barré, le même passage mis en forme inséré, de même id) et « Tout refuser » rend l\'original',
    run: async (h) => {
      try {
        const out = {};
        await formatOptionsOff(h, '<p>Un mot important ici</p>');
        Editor.setFormatTracking(true);
        const ed = EditorCore.getEditor();
        const from = textPos('important', 0);
        await selectDoc(h, from, from + 'important'.length);
        ed.chain().focus().toggleBold().run();
        await h.sleep(120);
        out.suggested = Editor.hasPendingTrackedChanges() && /<del data-id="(\d+)">important<\/del><ins data-id="\1"><strong>important<\/strong><\/ins>/.test(Editor.getHTML());
        ed.chain().focus().rejectAllSuggestionsChunked().run();
        await h.sleep(250);
        out.rejected = Editor.getHTML() === '<p>Un mot important ici</p>' && noSuggestion();
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) + ' ' + Editor.getHTML() };
      } finally { PersonStore.remove(FORMAT_KEY); await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_format_option_turned_off_leaves_pending_formatting_suggestions_resolvable',
    description: 'Une mise en forme suivie avec l\'option allumée reste une suggestion quand on l\'éteint ensuite : « Tout refuser » rend l\'alignement d\'origine, « Tout accepter » le garde',
    run: async (h) => {
      try {
        const out = {};
        for (const accept of [false, true]) {
          await formatOptionsOff(h, '<p>Un paragraphe à aligner</p>');
          Editor.setFormatTracking(true);
          const ed = EditorCore.getEditor();
          await caretIn(h, 'paragraphe', 2);
          ed.chain().focus().setTextAlign('right').run();
          await h.sleep(100);
          const pending = Editor.hasPendingTrackedChanges();
          Editor.setFormatTracking(false);
          if (accept) ed.chain().focus().acceptAllSuggestionsChunked().run(); else ed.chain().focus().rejectAllSuggestionsChunked().run();
          await h.sleep(250);
          const html = Editor.getHTML();
          out[accept ? 'accepted' : 'rejected'] = pending && noSuggestion() && (accept ? /text-align: right/.test(html) : html === '<p>Un paragraphe à aligner</p>');
        }
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { PersonStore.remove(FORMAT_KEY); await disableTrackChangesIfOn(h); }
    },
  });

  // --- La liste des modifications (le volet « Modifications » : Editor.getSuggestionEntries, resolveSuggestionEntry, goToSuggestion ; js/track-changes-list.js) ---
  // Une entrée par modification, dans l'ordre du document : ce qu'elle fait (action : insert, delete, replace, format), sur quoi (subject : text, object, column, row, block), un extrait, l'étendue,
  // la personne et la date des métadonnées. Les identifiants qui se résolvent ensemble (une colonne ajoutée : une marque par case) ne font qu'une entrée.
  const entriesOf = () => Editor.getSuggestionEntries();
  const shapeOf = entry => entry.action + '/' + entry.subject;

  cases.push({
    id: 'trackchanges_list_has_one_entry_per_modification_in_document_order_with_author_and_date',
    description: "Un document chargé avec trois modifications de deux personnes : la liste en rend trois, dans l'ordre du texte (pas celui des numéros), avec l'action, l'extrait, le nom (l'adresse à défaut de nom) et la date de chacune",
    run: async (h) => {
      try {
        await h.resetEditor();
        useMarie();
        await disableTrackChangesIfOn(h);
        Editor.setHTML('<p>Alpha <ins data-id="3">ajouté</ins> bêta <del data-id="1">retiré</del> gamma <del data-id="2">ancien</del><ins data-id="2">nouveau</ins> fin.</p>', { 1: JEAN, 2: PAUL, 3: JEAN });
        await h.sleep(150);
        const entries = entriesOf();
        const [a, b, c] = entries;
        const out = {
          three: entries.length === 3,
          order: entries.map(e => e.id).join() === '3,1,2' && entries.every((e, i) => e.from < e.to && (i === 0 || e.from >= entries[i - 1].to)),
          shapes: entries.map(shapeOf).join() === 'insert/text,delete/text,replace/text',
          extracts: !!a && a.inserted === 'ajouté' && !!b && b.deleted === 'retiré' && !!c && c.deleted === 'ancien' && c.inserted === 'nouveau',
          authors: !!a && a.author && a.author.name === 'Jean Dupont' && a.author.email === JEAN.author && !!c && c.author && c.author.name === '' && c.author.email === PAUL.author,
          dates: !!a && a.createdAt === JEAN.createdAt && !!c && c.createdAt === PAUL.createdAt && entries.every(e => e.fresh === false && e.authorPending === false),
        };
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) + ' ' + JSON.stringify(entries) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_list_names_the_person_at_the_screen_for_a_suggestion_typed_in_this_session',
    description: "Une modification tapée dans la session (sans métadonnées) est « fraîche », sans date, et celle de la personne devant l'écran dès que son identité est lue ; une modification sans auteur connu ne nomme personne",
    run: async (h) => {
      // Un passage de l'enregistrement automatique (toutes les 2,5 s, dès qu'un scénario d'avant a laissé un nom de modèle) range la modification dans les métadonnées : elle n'est plus « fraîche » et
      // porte une date. La frappe et l'attente d'ici durent assez, sous charge, pour qu'un passage tombe dedans (« fresh:false », passe complète du 10/11) : on le coupe le temps de l'essai.
      const autosaveWas = PersonStore.get('pp_autosave_enabled');
      PersonStore.set('pp_autosave_enabled', 'false');
      try {
        await h.resetEditor();
        useMarie();
        await enableTrackChanges(h);
        Editor.setHTML('<p>Texte neuf.</p>');
        await h.focusAtEnd();
        await h.typeText(' Ajout neuf.');
        entriesOf();   // la première lecture lance celle de l'identité
        await h.sleep(600);
        const [typed] = entriesOf();
        const out = {
          // « fraîche » (sans date) tant que la sauvegarde ne l'a pas datée, datée ensuite : l'un ou l'autre selon l'instant où l'enregistrement automatique passe.
          fresh: !!typed && (typed.fresh ? typed.createdAt === null : typeof typed.createdAt === 'string' && !Number.isNaN(Date.parse(typed.createdAt))),
          marie: !!typed && typed.authorPending === false && typed.author && typed.author.name === MARIE.name && typed.author.email === MARIE.email,
        };
        await disableTrackChangesIfOn(h);
        Editor.setHTML('<p>Ancien <ins data-id="1">ajout</ins>.</p>', { 1: { author: null, createdAt: null } });
        await h.sleep(150);
        const [old] = entriesOf();
        out.nobody = !!old && old.author === null && old.createdAt === null && old.fresh === false;
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) + ' ' + JSON.stringify(typed) };
      } finally {
        await disableTrackChangesIfOn(h);
        if (autosaveWas === null || autosaveWas === undefined) PersonStore.remove('pp_autosave_enabled'); else PersonStore.set('pp_autosave_enabled', autosaveWas);
      }
    },
  });

  cases.push({
    id: 'trackchanges_list_says_what_each_gesture_did',
    description: "Pour chaque geste suivi (ajout, suppression, remplacement, gras, saut de paragraphe, paragraphe supprimé, alignement, titre, colonne, ligne, fond de case) la liste rend UNE entrée, de la bonne action et du bon sujet, avec un extrait lisible (jamais les espaces invisibles des sauts de paragraphe)",
    run: async (h) => {
      try {
        const table = '<table><tbody><tr><td><p>A1</p></td><td><p>B1</p></td></tr><tr><td><p>A2</p></td><td><p>B2</p></td></tr><tr><td><p>A3</p></td><td><p>B3</p></td></tr></tbody></table>';
        const scenarios = [
          { name: 'ajout', html: '<p>Bonjour monde et fin.</p>', word: 'monde', run: ed => ed.chain().focus().setTextSelection(ed.state.selection.to).insertContent(' tout').run(), shape: 'insert/text', inserted: 'tout' },
          { name: 'suppression', html: '<p>Bonjour monde et fin.</p>', word: 'monde', run: ed => ed.chain().focus().deleteSelection().run(), shape: 'delete/text', deleted: 'monde' },
          { name: 'remplacement', html: '<p>Bonjour monde et fin.</p>', word: 'monde', run: ed => ed.chain().focus().insertContent('terre').run(), shape: 'replace/text', deleted: 'monde', inserted: 'terre' },
          { name: 'gras', html: '<p>Bonjour monde et fin.</p>', word: 'monde', run: ed => ed.chain().focus().toggleBold().run(), shape: 'format/text', inserted: 'monde' },
          { name: 'saut de paragraphe', html: '<p>Bonjour monde et fin.</p>', word: 'monde', run: ed => ed.chain().focus().setTextSelection(ed.state.selection.to).splitBlock().run(), shape: 'insert/block', inserted: '' },
          { name: 'alignement', html: '<p>Bonjour monde et fin.</p>', word: 'monde', run: ed => ed.chain().focus().setTextAlign('center').run(), shape: 'format/block', settings: 'textAlign' },
          { name: 'titre', html: '<p>Bonjour monde et fin.</p>', word: 'monde', run: ed => ed.chain().focus().setHeading({ level: 2 }).run(), shape: 'format/block', settings: 'nodeType', nodeType: 'heading', level: 2 },
          { name: 'colonne', html: table, word: 'A1', run: ed => ed.chain().focus().addColumnAfter().run(), shape: 'insert/column', count: 3 },
          { name: 'ligne', html: table, word: 'A1', run: ed => ed.chain().focus().addRowAfter().run(), shape: 'insert/row' },
          { name: 'fond de case', html: table, word: 'A1', run: ed => ed.chain().focus().setCellAttribute('backgroundColor', '#ffe066').run(), shape: 'format/block', settings: 'backgroundColor' },
        ];
        const failures = [];
        for (const sc of scenarios) {
          await h.resetEditor();
          await disableTrackChangesIfOn(h);
          Editor.setHTML(sc.html);
          await h.sleep(150);
          await enableTrackChanges(h);
          const from = textPos(sc.word, 0);
          await selectDoc(h, from, from + sc.word.length);
          sc.run(EditorCore.getEditor());
          await h.sleep(200);
          const entries = entriesOf();
          const e = entries[0] || {};
          const ok = entries.length === 1 && shapeOf(e) === sc.shape
            && (sc.inserted === undefined || e.inserted === sc.inserted) && (sc.deleted === undefined || e.deleted === sc.deleted)
            && (sc.settings === undefined || e.settings.join() === sc.settings) && (sc.nodeType === undefined || e.nodeType === sc.nodeType)
            && (sc.level === undefined || e.level === sc.level) && (sc.count === undefined || e.count === sc.count);
          if (!ok) failures.push(sc.name + ' : ' + JSON.stringify(entries));
          await disableTrackChangesIfOn(h);
        }
        return { pass: failures.length === 0, notes: failures.join(' || ') || scenarios.length + ' gestes' };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_list_cuts_a_long_extract_and_keeps_it_cheap',
    description: "Un paragraphe de 20 000 signes supprimé donne un extrait de 80 signes au plus, coupé à un mot et fermé par « … » ; 1 500 modifications se listent en moins de 1,5 s",
    run: async (h) => {
      try {
        await h.resetEditor();
        await disableTrackChangesIfOn(h);
        const long = Array.from({ length: 3000 }, (_, i) => 'mot' + i).join(' ');
        Editor.setHTML('<p><del data-id="1">' + long + '</del></p>');
        await h.sleep(200);
        const [cut] = entriesOf();
        const out = { shortened: !!cut && cut.deleted.length <= 81 && cut.deleted.startsWith('mot0 mot1 ') && / mot\d+…$/.test(cut.deleted) };
        let many = '';
        for (let i = 1; i <= 1500; i++) many += '<p>Ligne ' + i + ' <ins data-id="' + i + '">ajout ' + i + '</ins></p>';
        Editor.setHTML(many);
        await h.sleep(500);
        const t0 = performance.now();
        const entries = entriesOf();
        const ms = performance.now() - t0;
        out.many = entries.length === 1500 && entries[0].inserted === 'ajout 1' && entries[1499].inserted === 'ajout 1500';
        out.fast = ms < 1500;
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) + ' ' + Math.round(ms) + ' ms ' + (cut && cut.deleted) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_list_entry_accept_and_refuse_resolve_only_that_modification_in_one_undo_step',
    description: "Refuser la 2e entrée d'une liste de trois ne touche que celle-là (les deux autres restent en attente), un seul Annuler la ramène ; accepter la 1re garde son texte sans marque",
    run: async (h) => {
      try {
        await h.resetEditor();
        useMarie();
        await disableTrackChangesIfOn(h);
        Editor.setHTML('<p>Alpha <ins data-id="3">ajouté</ins> bêta <del data-id="1">retiré</del> gamma <del data-id="2">ancien</del><ins data-id="2">nouveau</ins> fin.</p>', { 1: JEAN, 2: PAUL, 3: JEAN });
        await h.sleep(150);
        const out = {};
        out.refused = Editor.resolveSuggestionEntry(entriesOf()[1], false) === true;
        await h.sleep(150);
        out.refusedHtml = Editor.getHTML() === '<p>Alpha <ins data-id="3">ajouté</ins> bêta retiré gamma <del data-id="2">ancien</del><ins data-id="2">nouveau</ins> fin.</p>';
        out.twoLeft = entriesOf().map(e => e.id).join() === '3,2';
        EditorCore.getEditor().commands.undo();
        await h.sleep(150);
        out.undoneOnce = entriesOf().map(e => e.id).join() === '3,1,2';
        out.accepted = Editor.resolveSuggestionEntry(entriesOf()[0], true) === true;
        await h.sleep(150);
        out.acceptedHtml = /^<p>Alpha ajouté bêta <del data-id="1">retiré<\/del> gamma/.test(Editor.getHTML()) && entriesOf().length === 2;
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) + ' ' + Editor.getHTML() };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_list_a_column_is_one_entry_and_refusing_it_removes_the_whole_column',
    description: "Une colonne ajoutée porte une marque par case : la liste n'en fait qu'une entrée, et la refuser retire la colonne entière (le tableau retrouve ses deux colonnes, sans marque)",
    run: async (h) => {
      try {
        await h.resetEditor();
        await disableTrackChangesIfOn(h);
        const table = '<table><tbody><tr><td><p>A1</p></td><td><p>B1</p></td></tr><tr><td><p>A2</p></td><td><p>B2</p></td></tr><tr><td><p>A3</p></td><td><p>B3</p></td></tr></tbody></table>';
        Editor.setHTML(table);
        await h.sleep(150);
        await enableTrackChanges(h);
        await caretIn(h, 'A1', 1);
        EditorCore.getEditor().chain().focus().addColumnAfter().run();
        await h.sleep(200);
        const before = entriesOf();
        const out = { oneEntry: before.length === 1 && before[0].subject === 'column' && before[0].ids.length === 3 };
        out.refused = Editor.resolveSuggestionEntry(before[0], false) === true;
        await h.sleep(200);
        const html = Editor.getHTML();
        out.twoColumns = (html.match(/<td\b/g) || []).length === 6 && !/data-tc-|<ins\b|<del\b/.test(html) && entriesOf().length === 0;
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) + ' ' + html };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_list_next_and_previous_walk_the_modifications_and_wrap_around',
    description: "Suivant et Précédent posent le curseur au début de la modification d'après ou d'avant, dans l'ordre du texte, et reprennent de l'autre côté au bout de la liste ; la liste vide ne fait rien",
    run: async (h) => {
      try {
        await h.resetEditor();
        useMarie();
        await disableTrackChangesIfOn(h);
        Editor.setHTML('<p>Alpha <ins data-id="3">ajouté</ins> bêta <del data-id="1">retiré</del> gamma <del data-id="2">ancien</del><ins data-id="2">nouveau</ins> fin.</p>', { 1: JEAN, 2: PAUL, 3: JEAN });
        await h.sleep(150);
        const ed = EditorCore.getEditor();
        await selectDoc(h, 1);
        const entries = entriesOf();
        const visited = [];
        for (let i = 0; i < 4; i++) { const e = Editor.goToSuggestion(1); visited.push(e && e.id + '@' + (ed.state.selection.from === e.from || ed.state.selection.from === e.from + 1)); }
        const out = { forward: visited.join() === '3@true,1@true,2@true,3@true' };
        const backward = [];
        for (let i = 0; i < 4; i++) { const e = Editor.goToSuggestion(-1); backward.push(e && e.id); }
        out.backward = backward.join() === '2,1,3,2';   // du premier, « Précédent » reprend par le dernier
        // Le curseur dans le milieu d'une modification : « Précédent » va à son début, « Suivant » à la suivante.
        const mid = entries[0].from + 3;
        await selectDoc(h, mid);
        out.indexAtMiddle = TrackChanges.entryIndexAt(entries, mid) === 0;
        out.previousFromMiddle = Editor.goToSuggestion(-1).id === '3';
        await selectDoc(h, mid);
        out.nextFromMiddle = Editor.goToSuggestion(1).id === '1';
        Editor.setHTML('<p>Rien à suivre.</p>');
        await h.sleep(150);
        out.empty = Editor.goToSuggestion(1) === null && Editor.goToSuggestion(-1) === null && entriesOf().length === 0;
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) + ' ' + visited.join() + ' / ' + backward.join() };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  // --- Le volet « Modifications » (js/track-changes-pane.js), dans la page : sa ligne du menu, ses lignes, ses boutons. La vraie souris, à 700x400, est dans dev-tests/verify-track-pane-mouse.mjs. ---
  const paneEl = () => document.getElementById('pp-track-pane');
  const paneRows = () => Array.from(paneEl().querySelectorAll('#pp-track-panel-changes .pp-trackpane-item'));
  const LIST_DOC = '<p>Alpha <ins data-id="3">ajouté</ins> bêta <del data-id="1">retiré</del> gamma <del data-id="2">ancien</del><ins data-id="2">nouveau</ins> fin.</p>';
  const closePaneIfOpen = () => { if (TrackChangesPane.isOpen()) TrackChangesPane.closePane({ focus: false }); };

  cases.push({
    id: 'trackchanges_pane_row_opens_and_closes_the_list_beside_the_text',
    description: "La ligne « Liste des modifications » du menu « Édition collaborative » ouvre le volet (ligne enfoncée) : une ligne par modification, le conteneur du texte lui laisse sa place ; un second clic, le bouton de fermeture et Échap le ferment et rendent la place",
    run: async (h) => {
      try {
        await h.resetEditor();
        useMarie();
        await disableTrackChangesIfOn(h);
        Editor.setHTML(LIST_DOC, { 1: JEAN, 2: PAUL, 3: JEAN });
        await h.sleep(150);
        const row = () => document.getElementById('v2-btn-track-pane');
        const box = document.getElementById('editor-container');
        const out = {};
        out.rowFirst = !!row() && row().getAttribute('aria-pressed') === 'false' && !paneEl();
        await h.clickButton('v2-btn-track-pane');
        await h.sleep(250);
        out.opened = TrackChangesPane.isOpen() && !paneEl().hidden && row().getAttribute('aria-pressed') === 'true' && row().classList.contains('is-active');
        out.rows = paneRows().length === 3 && paneRows().map(item => item.querySelector('.pp-trackpane-what').textContent).join() === 'Ajout,Suppression,Remplacement';
        out.room = box.style.marginRight === paneEl().offsetWidth + 'px' && paneEl().offsetWidth > 100;
        out.title = paneEl().querySelector('.pp-trackpane-tab.is-active').textContent === 'Modifications' && paneEl().querySelector('.pp-trackpane-count').textContent === '3 modifications';
        await h.clickButton('v2-btn-track-pane');
        await h.sleep(150);
        out.closedByRow = !TrackChangesPane.isOpen() && paneEl().hidden && box.style.marginRight === '' && row().getAttribute('aria-pressed') === 'false';
        await h.clickButton('v2-btn-track-pane');
        await h.sleep(250);
        paneEl().querySelector('.pp-trackpane-close').click();
        await h.sleep(150);
        out.closedByButton = !TrackChangesPane.isOpen() && paneEl().hidden && box.style.marginRight === '';
        await h.clickButton('v2-btn-track-pane');
        await h.sleep(250);
        paneEl().querySelector('.pp-trackpane-next').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        await h.sleep(150);
        out.closedByEscape = !TrackChangesPane.isOpen() && box.style.marginRight === '';
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { closePaneIfOpen(); await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_pane_follows_the_document_and_says_when_nothing_is_pending',
    description: "Le volet suit le document : une frappe en suivi ajoute une ligne, accepter la modification la retire ; sans modification il le dit (le suivi éteint ou allumé n'y change que la phrase)",
    run: async (h) => {
      try {
        await h.resetEditor();
        useMarie();
        await disableTrackChangesIfOn(h);
        Editor.setHTML('<p>Texte de départ.</p>');
        await h.sleep(150);
        const out = {};
        await h.clickButton('v2-btn-track-pane');
        await h.sleep(250);
        out.emptyOff = paneRows().length === 0 && /éteint/.test(paneEl().querySelector('.pp-trackpane-empty').textContent) && !paneEl().querySelector('.pp-trackpane-empty').hidden;
        await enableTrackChanges(h);
        Editor.setHTML('<p>Texte de départ.</p>');
        await h.sleep(300);
        out.emptyOn = paneRows().length === 0 && /Aucune modification/.test(paneEl().querySelector('.pp-trackpane-empty').textContent);
        await h.focusAtEnd();
        await h.typeText(' Ajout neuf.');
        await h.sleep(600);
        const typedRows = JSON.stringify(paneRows().map(row => row.textContent));
        out.typed = paneRows().length === 1 && /Ajout neuf/.test(paneRows()[0].textContent) && /^(À l'instant|\d{1,2} \S+,? \d{2}:\d{2})$/.test(paneRows()[0].querySelector('.pp-trackpane-when').textContent) && paneRows()[0].querySelector('.pp-trackpane-who').textContent === MARIE.name;   // « À l'instant » tant que la sauvegarde n'a pas daté la modification, sa date ensuite
        paneRows()[0].querySelector('.pp-trackpane-accept').click();
        await h.sleep(500);
        out.accepted = paneRows().length === 0 && !Editor.hasPendingTrackedChanges() && /Ajout neuf/.test(Editor.getHTML()) && !/<ins/.test(Editor.getHTML());
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) + ' ' + typedRows };
      } finally { closePaneIfOpen(); await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_pane_buttons_go_to_resolve_and_walk_the_modifications',
    description: "Un clic sur une ligne amène le curseur au début de la modification (la ligne est la courante, « 2 sur 3 ») ; Suivant et Précédent font le tour ; Accepter et Refuser d'une ligne ne résolvent que celle-là, un seul Annuler la ramène",
    run: async (h) => {
      try {
        await h.resetEditor();
        useMarie();
        await disableTrackChangesIfOn(h);
        Editor.setHTML(LIST_DOC, { 1: JEAN, 2: PAUL, 3: JEAN });
        await h.sleep(150);
        const ed = EditorCore.getEditor();
        await selectDoc(h, 1);
        await h.clickButton('v2-btn-track-pane');
        await h.sleep(250);
        const out = {};
        const startOfId = id => Editor.getSuggestionEntries().find(e => e.id === id).from;
        paneRows()[1].querySelector('.pp-trackpane-go').click();
        await h.sleep(250);
        out.clicked = ed.state.selection.from === startOfId('1') && paneRows()[1].classList.contains('is-current') && paneRows()[1].querySelector('.pp-trackpane-go').getAttribute('aria-current') === 'true' && paneEl().querySelector('.pp-trackpane-count').textContent === '2 sur 3';
        paneEl().querySelector('.pp-trackpane-next').click();
        await h.sleep(200);
        out.next = paneRows()[2].classList.contains('is-current');
        paneEl().querySelector('.pp-trackpane-next').click();
        await h.sleep(200);
        out.wrapsToFirst = paneRows()[0].classList.contains('is-current');
        paneEl().querySelector('.pp-trackpane-prev').click();
        await h.sleep(200);
        out.previousWraps = paneRows()[2].classList.contains('is-current');
        paneRows()[1].querySelector('.pp-trackpane-reject').click();
        await h.sleep(300);
        out.refusedOne = paneRows().length === 2 && /bêta retiré gamma/.test(Editor.getHTML()) && /<ins data-id="3">ajouté<\/ins>/.test(Editor.getHTML());
        ed.commands.undo();
        await h.sleep(300);
        out.undoneOnce = paneRows().length === 3;
        paneRows()[0].querySelector('.pp-trackpane-accept').click();
        await h.sleep(300);
        out.acceptedOne = paneRows().length === 2 && /Alpha ajouté bêta/.test(Editor.getHTML()) && /<del data-id="1">retiré<\/del>/.test(Editor.getHTML());
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) + ' ' + Editor.getHTML() };
      } finally { closePaneIfOpen(); await disableTrackChangesIfOn(h); }
    },
  });

  // --- Couleur et filtre par personne (lot 3 du volet) ---
  const MULTI_DOC = '<p>Alpha <ins data-id="3">ajouté</ins> bêta <del data-id="1">retiré</del> gamma <del data-id="2">ancien</del><ins data-id="2">nouveau</ins> fin <ins data-id="4">encore</ins>.</p>';
  const MULTI_META = { 1: JEAN, 2: PAUL, 3: JEAN, 4: { author: null, createdAt: null } };
  const filterOf = () => paneEl().querySelector('.pp-trackpane-filter');
  const pickPerson = (value) => { filterOf().value = value; filterOf().dispatchEvent(new Event('change', { bubbles: true })); };

  cases.push({
    id: 'trackchanges_list_gives_each_person_a_stable_colour_and_a_list_of_people',
    description: "Chaque personne présente a une couleur, la même à chaque lecture et pour toutes les entrées d'une même personne ; deux personnes n'ont jamais la même ; les modifications sans auteur connu n'ont pas de couleur et font la dernière « personne » ; dix personnes, dix couleurs",
    run: async (h) => {
      try {
        await h.resetEditor();
        useMarie();
        await disableTrackChangesIfOn(h);
        Editor.setHTML(MULTI_DOC, MULTI_META);
        await h.sleep(150);
        const entries = entriesOf();
        const people = Editor.getSuggestionPeople ? Editor.getSuggestionPeople() : TrackChanges.entryPeople(entries);
        const byId = id => entries.find(e => e.id === id);
        const again = entriesOf();
        const keys = Array.from({ length: 10 }, (_, i) => 'personne' + i + '@example.org');
        const colours = TrackChangesList.assignColors(keys);
        const reversed = TrackChangesList.assignColors(keys.slice().reverse());
        const out = {
          sameColourForSamePerson: byId('3').color === byId('1').color && !!byId('3').color && byId('3').personKey === JEAN.author,
          differentPeople: byId('3').color !== byId('2').color && !!byId('2').color,
          stable: entries.every((e, i) => e.color === again[i].color),
          unknownHasNone: byId('4').color === null && byId('4').personKey === '',
          peopleList: people.map(p => (p.key || '-') + ':' + p.count).join() === JEAN.author + ':2,' + PAUL.author + ':1,-:1',
          peopleNames: people[0].name === 'Jean Dupont' && people[1].name === PAUL.author,
          tenDistinct: new Set(Array.from(colours.values())).size === 10,
          orderIndependent: keys.every(key => colours.get(key) === reversed.get(key)),
        };
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) + ' ' + JSON.stringify(people) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_pane_filters_by_person_and_resolves_only_that_persons_changes_in_one_undo',
    description: "Le choix de la personne n'apparaît qu'à partir de deux personnes ; choisir l'une ne garde que ses lignes, sa phrase de compte et son tour de Suivant/Précédent ; « Refuser » (tout ce qu'elle a fait) ne résout que ses modifications en un seul Annuler ; quand elle n'a plus rien, le choix retombe sur tout le monde",
    run: async (h) => {
      try {
        await h.resetEditor();
        useMarie();
        await disableTrackChangesIfOn(h);
        const ed = EditorCore.getEditor();
        const out = {};
        Editor.setHTML('<p>Alpha <ins data-id="3">ajouté</ins> bêta <del data-id="1">retiré</del>.</p>', { 1: JEAN, 3: JEAN });
        await h.sleep(150);
        await h.clickButton('v2-btn-track-pane');
        await h.sleep(250);
        out.hiddenForOnePerson = paneEl().querySelector('.pp-trackpane-filterrow').hidden && paneEl().querySelector('.pp-trackpane-bulk').hidden;
        Editor.setHTML(MULTI_DOC, MULTI_META);
        await h.sleep(400);
        out.shownForSeveral = !paneEl().querySelector('.pp-trackpane-filterrow').hidden && Array.from(filterOf().options).map(o => o.textContent).join('|') === 'Toutes les personnes|Jean Dupont (2)|' + PAUL.author + ' (1)|Auteur inconnu (1)';
        out.dots = paneRows().length === 4 && paneRows().filter(row => row.querySelector('.pp-trackpane-dot') && !row.querySelector('.pp-trackpane-dot').classList.contains('is-unknown')).length === 3 && paneRows()[3].querySelector('.pp-trackpane-dot').classList.contains('is-unknown');
        out.sameDot = paneRows()[0].querySelector('.pp-trackpane-dot').style.background === paneRows()[1].querySelector('.pp-trackpane-dot').style.background;
        pickPerson(JEAN.author);
        await h.sleep(200);
        out.filtered = paneRows().length === 2 && paneRows().every(row => row.querySelector('.pp-trackpane-who').textContent === 'Jean Dupont') && paneEl().querySelector('.pp-trackpane-count').textContent === '2 modifications';
        out.bulkLabels = !paneEl().querySelector('.pp-trackpane-bulk').hidden && paneEl().querySelectorAll('.pp-trackpane-bulkbtn')[1].textContent === 'Refuser (2)' && /Jean Dupont/.test(paneEl().querySelectorAll('.pp-trackpane-bulkbtn')[0].getAttribute('aria-label'));
        await selectDoc(h, 1);
        const walk = [];
        for (let i = 0; i < 3; i++) { paneEl().querySelector('.pp-trackpane-next').click(); await h.sleep(150); walk.push(Editor.getSuggestionEntries().find(e => ed.state.selection.from >= e.from && ed.state.selection.from <= e.to).id); }
        out.walkSkipsOthers = walk.join() === '3,1,3';
        out.positionInFiltered = /^\d sur 2$/.test(paneEl().querySelector('.pp-trackpane-count').textContent);
        const before = Editor.getHTML();
        paneEl().querySelectorAll('.pp-trackpane-bulkbtn')[1].click();
        await h.sleep(400);
        out.refusedHis = !/data-id="[13]"/.test(Editor.getHTML()) && /<del data-id="2">ancien<\/del>/.test(Editor.getHTML()) && /<ins data-id="4">encore<\/ins>/.test(Editor.getHTML());
        out.backToEveryone = filterOf().value === '' && paneRows().length === 2;
        ed.commands.undo();
        await h.sleep(400);
        out.oneUndo = Editor.getHTML() === before && Editor.getSuggestionEntries().length === 4;
        pickPerson('*');
        await h.sleep(200);
        out.unknownPerson = paneRows().length === 1 && paneRows()[0].querySelector('.pp-trackpane-who').textContent === 'Auteur inconnu' && paneEl().querySelectorAll('.pp-trackpane-bulkbtn')[0].textContent === 'Accepter (1)';
        paneEl().querySelectorAll('.pp-trackpane-bulkbtn')[0].click();
        await h.sleep(400);
        out.acceptedUnknown = /encore/.test(Editor.getHTML()) && !/data-id="4"/.test(Editor.getHTML()) && /data-id="3"/.test(Editor.getHTML());
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) + ' ' + walk.join() + ' ' + Editor.getHTML() };
      } finally { closePaneIfOpen(); await disableTrackChangesIfOn(h); }
    },
  });

  // --- Les quatre affichages du texte suivi (lot 4 du volet : la liste déroulante « Affichage », data-track-view sur l'éditeur, css/track-changes.css) ---
  const viewSelect = () => paneEl().querySelector('.pp-trackpane-view');
  const pickView = (name) => { viewSelect().value = name; viewSelect().dispatchEvent(new Event('change', { bubbles: true })); };
  const shown = element => !!element && element.getClientRects().length > 0 && getComputedStyle(element).display !== 'none';
  const NO_FILL = 'rgba(0, 0, 0, 0)';

  cases.push({
    id: 'trackchanges_view_four_displays_show_marks_final_text_or_original_and_freeze_the_editor',
    description: "Les quatre affichages : « Toutes les marques » (inséré teinté, supprimé barré, texte modifiable), « Marques simples » (résultat final, supprimé caché, inséré sans teinte, un trait à gauche du bloc changé), « Sans marque » (idem sans trait), « Original » (inséré caché, supprimé en texte ordinaire) ; hors le premier le texte n'est plus modifiable ; fermer le volet rend tout",
    run: async (h) => {
      try {
        await h.resetEditor();
        useMarie();
        await disableTrackChangesIfOn(h);
        Editor.setHTML(LIST_DOC, { 1: JEAN, 2: PAUL, 3: JEAN });
        await h.sleep(150);
        const ed = EditorCore.getEditor();
        await h.clickButton('v2-btn-track-pane');
        await h.sleep(250);
        const ins = () => ed.view.dom.querySelector('ins[data-id="3"]');
        const del = () => ed.view.dom.querySelector('del[data-id="1"]');
        const paragraph = () => ed.view.dom.querySelector('p');
        const out = {};
        out.options = Array.from(viewSelect().options).map(o => o.value + ':' + o.textContent).join('|') === 'all:Toutes les marques|simple:Marques simples|final:Sans marque|original:Original' && viewSelect().value === 'all';
        out.allMarked = shown(ins()) && shown(del()) && getComputedStyle(ins()).backgroundColor === 'rgb(229, 246, 238)' && getComputedStyle(del()).textDecorationLine === 'line-through' && ed.isEditable && !ed.view.dom.hasAttribute('data-track-view') && paneEl().querySelector('.pp-trackpane-viewnote').hidden;
        const before = Editor.getHTML();
        pickView('simple');
        await h.sleep(120);
        out.simple = ed.view.dom.dataset.trackView === 'simple' && !shown(del()) && shown(ins()) && getComputedStyle(ins()).backgroundColor === NO_FILL && getComputedStyle(paragraph()).boxShadow !== 'none' && !ed.isEditable && ed.view.dom.getAttribute('contenteditable') === 'false';
        out.simpleNote = !paneEl().querySelector('.pp-trackpane-viewnote').hidden && paneEl().querySelector('.pp-trackpane-viewnote').textContent === 'Résultat final avec trait. Lecture seule.';
        out.noTyping = (document.execCommand('insertText', false, 'XYZ'), await h.sleep(60), Editor.getHTML() === before);
        pickView('final');
        await h.sleep(120);
        out.final = ed.view.dom.dataset.trackView === 'final' && !shown(del()) && getComputedStyle(ins()).backgroundColor === NO_FILL && getComputedStyle(paragraph()).boxShadow === 'none' && !ed.isEditable && paneEl().querySelector('.pp-trackpane-viewnote').textContent === 'Résultat final. Lecture seule.';
        pickView('original');
        await h.sleep(120);
        out.original = ed.view.dom.dataset.trackView === 'original' && !shown(ins()) && shown(del()) && getComputedStyle(del()).textDecorationLine === 'none' && getComputedStyle(del()).backgroundColor === NO_FILL && getComputedStyle(del()).color === getComputedStyle(paragraph()).color && !ed.isEditable;
        out.documentUntouched = Editor.getHTML() === before;
        pickView('all');
        await h.sleep(120);
        out.backToAll = shown(ins()) && shown(del()) && getComputedStyle(ins()).backgroundColor === 'rgb(229, 246, 238)' && ed.isEditable && !ed.view.dom.hasAttribute('data-track-view') && paneEl().querySelector('.pp-trackpane-viewnote').hidden;
        pickView('original');
        await h.sleep(120);
        paneEl().querySelector('.pp-trackpane-close').click();
        await h.sleep(200);
        out.closeRestores = ed.isEditable && !ed.view.dom.hasAttribute('data-track-view') && ed.view.dom.getAttribute('contenteditable') === 'true' && shown(ins()) && getComputedStyle(ins()).backgroundColor === 'rgb(229, 246, 238)';
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { closePaneIfOpen(); await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_view_displays_apply_to_a_tracked_column_and_row_and_keep_the_cell_colours',
    description: "Colonne ajoutée et ligne supprimée en suivi : « Toutes les marques » les teinte, « Sans marque » garde la colonne sans teinte et cache la ligne, « Marques simples » y ajoute un trait, « Original » cache la colonne et montre la ligne sans teinte ; la couleur propre d'une case reste la sienne dans tous les affichages",
    run: async (h) => {
      try {
        await h.resetEditor();
        useMarie();
        await disableTrackChangesIfOn(h);
        const table = '<table><tbody><tr><td><p>A1</p></td><td><p>B1</p></td></tr><tr><td style="background-color: rgb(255, 238, 170)"><p>A2</p></td><td><p>B2</p></td></tr><tr><td><p>A3</p></td><td><p>B3</p></td></tr></tbody></table>';
        Editor.setHTML(table);
        await h.sleep(150);
        await enableTrackChanges(h);
        const ed = EditorCore.getEditor();
        await caretIn(h, 'A1', 1);
        ed.chain().focus().addColumnAfter().run();
        await h.sleep(200);
        await caretIn(h, 'A3', 1);
        ed.chain().focus().deleteRow().run();
        await h.sleep(250);
        await h.clickButton('v2-btn-track-pane');
        await h.sleep(250);
        const cells = () => Array.from(ed.view.dom.querySelectorAll('td'));
        const cellOf = text => cells().find(cell => cell.textContent.trim() === text);
        const added = () => cells().filter(cell => cell.parentElement.tagName === 'INS');   // les cases de la colonne ajoutée (la ligne supprimée a la sienne, sans marque propre)
        const fill = cell => getComputedStyle(cell).backgroundColor;
        const out = {};
        out.entries = entriesOf().map(shapeOf).join() === 'insert/column,delete/row' && added().length === 2;
        out.allTinted = added().every(cell => fill(cell) === 'rgb(229, 246, 238)') && shown(cellOf('A3')) && fill(cellOf('A3')) === 'rgb(251, 233, 233)' && fill(cellOf('A2')) === 'rgb(255, 238, 170)';
        pickView('final');
        await h.sleep(150);
        out.finalColumnPlain = added().every(cell => shown(cell) && fill(cell) === NO_FILL) && !shown(cellOf('A3')) && !shown(cellOf('B3')) && shown(cellOf('A2')) && fill(cellOf('A2')) === 'rgb(255, 238, 170)';
        pickView('simple');
        await h.sleep(150);
        out.simpleBar = added().every(cell => getComputedStyle(cell).boxShadow !== 'none') && !shown(cellOf('A3')) && fill(cellOf('A2')) === 'rgb(255, 238, 170)';
        pickView('original');
        await h.sleep(150);
        out.originalRowBack = shown(cellOf('A3')) && fill(cellOf('A3')) === NO_FILL && shown(cellOf('B3')) && added().every(cell => !shown(cell)) && fill(cellOf('A2')) === 'rgb(255, 238, 170)';
        pickView('all');
        await h.sleep(150);
        out.allAgain = added().every(cell => fill(cell) === 'rgb(229, 246, 238)') && shown(cellOf('A3')) && fill(cellOf('A3')) === 'rgb(251, 233, 233)';
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) };
      } finally { closePaneIfOpen(); await disableTrackChangesIfOn(h); }
    },
  });

  // Le volet garde le focus quand on s'en sert : ProseMirror ne défile que par la sélection DOM, qui n'est alors pas dans le texte. Sans EditorCore.scrollToPosition, « Suivant » posait le curseur sur une
  // modification tout en bas d'un long texte sans jamais l'amener à l'écran (scrollTop restait à 0).
  cases.push({
    id: 'trackchanges_pane_reveal_scrolls_a_change_far_down_even_when_the_pane_keeps_the_focus',
    description: "« Suivant » du volet amène à l'écran une modification tout en bas d'un long texte alors que le focus est resté dans le volet (le conteneur défile), et une modification déjà à la vue ne fait pas défiler ; « Précédent » remonte",
    run: async (h) => {
      try {
        await h.resetEditor();
        useMarie();
        await disableTrackChangesIfOn(h);
        const filler = Array.from({ length: 80 }, (_, i) => '<p>Un paragraphe de remplissage, le numéro ' + (i + 1) + ', pour que le texte dépasse la fenêtre.</p>').join('');
        Editor.setHTML('<p>Début <ins data-id="2">ajout du haut</ins></p>' + filler + '<p>Fin <ins data-id="1">ajout du bas</ins>.</p>', { 1: JEAN, 2: JEAN });
        await h.sleep(250);
        const box = document.getElementById('editor-container');
        // Le panneau de Grist n'a que quelques centaines de pixels : le conteneur est ramené à cette hauteur pour que le texte défile, comme dans le widget.
        box.style.height = '260px';
        box.style.overflowY = 'auto';
        await h.sleep(150);
        const visible = (selector) => { const r = document.querySelector(selector).getBoundingClientRect(); const c = box.getBoundingClientRect(); return r.bottom > c.top && r.top < c.bottom; };
        const out = {};
        out.longEnough = box.scrollHeight > box.clientHeight + 200;
        await h.clickButton('v2-btn-track-pane');
        await h.sleep(300);
        document.activeElement.blur();
        out.focusOutside = !document.activeElement.closest('.ProseMirror');
        out.startVisible = visible('.tiptap ins[data-id="2"]') && box.scrollTop === 0;
        EditorCore.getEditor().commands.setTextSelection(Editor.getSuggestionEntries().find(e => e.id === '2').to);
        const next = paneEl().querySelector('.pp-trackpane-next');
        next.click();
        await h.sleep(300);
        const selected = Editor.getSuggestionEntries().find(e => e.id === '1');
        out.cursorThere = EditorCore.getEditor().state.selection.from === selected.from;
        out.scrolled = box.scrollTop > 0 && visible('.tiptap ins[data-id="1"]');
        paneEl().querySelector('.pp-trackpane-prev').click();
        await h.sleep(300);
        out.backUp = visible('.tiptap ins[data-id="2"]') && box.scrollTop < 40;
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) + ' scrollTop=' + box.scrollTop };
      } finally {
        const box = document.getElementById('editor-container');
        box.style.height = ''; box.style.overflowY = '';
        closePaneIfOpen(); await disableTrackChangesIfOn(h);
      }
    },
  });

  // === La colonne « Proposals » (consigne 113 de Grist Factory Suite, 01/12) ===
  // Ce bloc passe AVANT « trackchanges_macro_template_excluded_from_suivi » : ce cas laisse un macro-modèle comme modèle courant, dont les boutons de suivi sont verrouillés (aucune modification suivie, donc `Proposals` à 0).
  // La cloche de GFS annonce « une proposition de modification de plus » en LISANT la colonne entière `Proposals` de la ligne du modèle (jamais son contenu) : le nombre de modifications suivies que personne n'a encore acceptées ni
  // refusées. Chaque enregistrement l'écrit dans le MÊME UpdateRecord que le texte, la date, l'auteur et le suivi (js/templates.js:saveRow), avec le nombre que le volet « Modifications » affiche (Editor.countPendingProposals) : accepter ou
  // refuser une modification fait donc redescendre le nombre à l'enregistrement qui suit. La création de la colonne, son refus et ses noms sont éprouvés sans navigateur (dev-tests/unit-template-proposals.mjs).
  async function saveCounted(h, name) {
    document.getElementById('template-name').value = name;
    stub().clearActionLog();
    await h.clickButton('btn-save');
    await h.sleep(700);
    const row = stub().getRow(TABLE, Templates.getCurrentId());
    const writes = stub().getActionLog().filter(a => (a[0] === 'UpdateRecord' || a[0] === 'AddRecord') && a[1] === TABLE && a[3]);
    return { row, writes, pane: Editor.getSuggestionEntries().length };
  }
  // Chaque écriture qui porte `Proposals` porte aussi le texte et la date : jamais une écriture de la colonne seule.
  const proposalsTravelWithTheText = writes => writes.filter(a => 'Proposals' in a[3]).length >= 1 && writes.filter(a => 'Proposals' in a[3]).every(a => ['Contenu', 'DateModif', 'ModifiePar', 'SuiviModifications'].every(c => c in a[3]));

  cases.push({
    id: 'trackchanges_proposals_column_follows_the_pending_changes_with_each_save',
    description: "Chaque Enregistrer écrit la colonne `Proposals` de la ligne du modèle dans le MÊME enregistrement que le texte, la date, l'auteur et le suivi, avec le nombre que le volet « Modifications » compte : 0 sans modification suivie, 1 après une insertion, 2 avec une suppression de plus, 1 quand on en accepte une, 0 quand on refuse l'autre",
    run: async (h) => {
      try {
        await h.resetEditor();
        await enableTrackChanges(h);
        Editor.setHTML('<p>Garder ceci, retirer cela, fin.</p>');
        const out = {};
        const none = await saveCounted(h, 'Propositions comptées');
        out.none = none.pane === 0 && none.row.Proposals === 0 && proposalsTravelWithTheText(none.writes);
        await h.focusAtEnd();
        await h.typeText(' Ajout suivi.');
        const one = await saveCounted(h, 'Propositions comptées');
        out.one = one.pane === 1 && one.row.Proposals === 1 && proposalsTravelWithTheText(one.writes);
        if (!selectSubstring(document.querySelector('.tiptap p'), 'retirer cela')) throw new Error('texte à supprimer introuvable - scénario mal construit');
        await h.sleep(30);
        document.execCommand('delete');
        await h.sleep(60);
        const two = await saveCounted(h, 'Propositions comptées');
        out.two = two.pane === 2 && two.row.Proposals === 2 && proposalsTravelWithTheText(two.writes);
        out.accepts = Editor.resolveSuggestionEntry(Editor.getSuggestionEntries()[0], true) === true;
        await h.sleep(100);
        const accepted = await saveCounted(h, 'Propositions comptées');
        out.accepted = accepted.pane === 1 && accepted.row.Proposals === 1 && proposalsTravelWithTheText(accepted.writes);
        out.refuses = Editor.resolveSuggestionEntry(Editor.getSuggestionEntries()[0], false) === true;
        await h.sleep(100);
        const refused = await saveCounted(h, 'Propositions comptées');
        out.refused = refused.pane === 0 && refused.row.Proposals === 0 && proposalsTravelWithTheText(refused.writes) && !Editor.hasPendingTrackedChanges();
        out.integer = [none, one, two, accepted, refused].every(step => Number.isInteger(step.row.Proposals));
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) + ' ' + JSON.stringify([none, one, two, accepted, refused].map(step => [step.pane, step.row.Proposals])) };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_proposals_column_counts_an_added_table_column_as_one_proposal',
    description: "Une colonne ajoutée à un tableau avec le suivi porte un identifiant de modification par case mais n'est qu'UNE proposition dans le volet : la colonne `Proposals` écrit 1 (comme le volet), pas le nombre d'identifiants que le suivi garde ; la refuser la ramène à 0",
    run: async (h) => {
      try {
        await loadTable(h, TABLE_3X2, 'b1', true);
        await pressTableButton(h, 'col-after');
        const out = {};
        out.paneOne = Editor.getSuggestionEntries().length === 1;
        const added = await saveCounted(h, 'Colonne ajoutée comptée');
        let suivi = {};
        try { suivi = JSON.parse(added.row.SuiviModifications || '{}'); } catch (e) { /* jugé plus bas */ }
        out.manyIds = Object.keys(suivi).length >= 2;
        out.counted = added.row.Proposals === 1 && added.pane === 1;
        out.together = proposalsTravelWithTheText(added.writes);
        out.refuses = Editor.resolveSuggestionEntry(Editor.getSuggestionEntries()[0], false) === true;
        await h.sleep(150);
        const back = await saveCounted(h, 'Colonne ajoutée comptée');
        out.zero = back.row.Proposals === 0 && back.pane === 0;
        return { pass: Object.values(out).every(Boolean), notes: JSON.stringify(out) + ' ids=' + Object.keys(suivi).length + ' proposals=' + added.row.Proposals + '/' + back.row.Proposals };
      } finally { await disableTrackChangesIfOn(h); }
    },
  });

  cases.push({
    id: 'trackchanges_macro_template_excluded_from_suivi',
    description: "Un macro-modèle (TypeModele='macro') n'a jamais de suiviModifications exploitable (null, jamais un objet) et verrouille les 3 boutons de suivi dans la barre - son JSON de composition ne passe jamais par l'éditeur suivi",
    run: async (h) => {
      await h.resetEditor();
      await disableTrackChangesIfOn(h);
      h.openFlyout('#v2-new-template-group');
      await h.clickButton('v2-btn-new-macro');
      await h.sleep(150);
      const nameInput = document.getElementById('macro-editor-name');
      if (!nameInput) return { pass: false, notes: 'modale macro introuvable après clic sur "Nouveau macro-modèle"' };
      nameInput.value = 'Macro test suivi';
      document.getElementById('macro-editor-save').click();
      await h.sleep(300);
      const id = Templates.getCurrentId();
      const cached = Templates.getCached().find(t => String(t.id) === String(id));
      const suiviNull = !!cached && cached.suiviModifications === null;
      const html = Editor.getHTML();
      const editorUntouched = html.indexOf('slots') === -1 && html.indexOf('macroSlots') === -1;
      const locked = toggleBtn().classList.contains('v2-hf-locked')
        && acceptBtn().classList.contains('v2-hf-locked')
        && rejectBtn().classList.contains('v2-hf-locked')
        && document.getElementById('v2-btn-track-pane').classList.contains('v2-hf-locked');
      return {
        pass: suiviNull && editorUntouched && locked,
        notes: 'suiviModifications=' + JSON.stringify(cached && cached.suiviModifications) + ', editorUntouched=' + editorUntouched + ', verrouillé=' + locked,
      };
    },
  });

  // Les cas du reste de cette suite testent la mise en forme SUIVIE (gras, alignement, fond de case, largeur de colonne, « Garder avec le suivant »...) : l'option est allumée avant chacun, remise à son défaut après. Les cas de
  // l'option elle-même (trackchanges_format_option_...) la règlent eux-mêmes.
  cases.forEach((c) => {
    if (/^trackchanges_format_option_/.test(c.id)) return;
    const run = c.run;
    c.run = async (h) => {
      Editor.setFormatTracking(true);
      try { return await run(h); } finally { PersonStore.remove(FORMAT_KEY); }
    };
  });

  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.trackChanges = cases;
})();
