// Suite "appValues" - la puce intelligente « Valeur d'une app » (js/app-values.js, demande du porteur du 04/12) : une valeur que L'APP QUI DEMANDE le document envoie avec sa demande (`valeurs` et `periode` de l'appel `fabriquer` de
// GFS, js/gfs-fabricate.js), sans qu'elle vienne d'une colonne de Grist. La puce porte un NOM (celui que l'app envoie) et un TEXTE SANS L'APP (ce qu'elle écrit quand personne ne lui donne cette valeur). Ces cas suivent la valeur
// de bout en bout : ce qu'une app peut envoyer (types, tailles, doublons, le reste est laissé), la période de l'appel et son rangement, le temps pendant lequel les valeurs valent (le rendu demandé, rien après, même en cas d'échec),
// le HTML du modèle (relu tel quel, un réglage abîmé nettoyé), la pose par le menu « # » (une seule puce sélectionnée, sa barre ouverte, un seul Annuler), la barre (le nom et le texte sans l'app s'écrivent dans la puce à chaque
// frappe, Entrée et Échap rendent le clavier à l'éditeur), le copier-coller, un champ texte (qui ne la propose pas et en garde le texte sans l'app), puis la Lecture, le HTML, le Markdown, le vrai PDF et le vrai Word, avec et sans app.
// L'appel complet - une app qui demande, le PDF rendu et lu - est dans verify-gfs-fabricate.mjs ; le geste à la vraie souris, au vrai clavier, à la taille du panneau de Grist, dans verify-app-value-chip-mouse.mjs.
(function () {
  const cases = [];

  const KIND = 'appValue';
  const ed = () => EditorCore.getEditor();
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // Deux objets disent la même chose : mêmes clés (dans n'importe quel ordre), mêmes valeurs.
  const canonical = value => JSON.stringify(Object.keys(value).sort().map(key => [key, value[key]]));
  const failedOf = checks => Object.keys(checks).filter(key => !checks[key]);
  const textOfHtml = html => { const box = document.createElement('div'); box.innerHTML = html; return box.textContent; };
  const inLang = async (lang, fn) => { const before = I18n.getLang(); I18n.setLang(lang); try { return await fn(); } finally { I18n.setLang(before); } };
  const attr = text => String(text).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  // Le HTML d'une puce telle que le modèle l'enregistre : son nom en texte (c'est son libellé), le nom et le texte sans l'app en attributs.
  const chipHtml = (name, fallback) => `<span class="smart-chip" contenteditable="false" data-chip-kind="appValue" data-chip-app="${attr(name)}"${fallback ? ` data-chip-fallback="${attr(fallback)}"` : ''}>${attr(name)}</span>`;
  const rejects = async (promise) => { try { await promise; return null; } catch (error) { return error; } };

  function chipNodes() {
    const out = [];
    ed().state.doc.descendants((node, pos) => { if (node.type.name === 'smartChip' && node.attrs.kind === AppValues.KIND) out.push({ node, pos }); });
    return out;
  }
  const bar = () => document.querySelector('.v2-timechip-toolbar');
  const barOpen = () => !!bar() && bar().classList.contains('visible');
  const nameInput = () => bar() && bar().querySelector('input[data-role="app-name"]');
  const fallbackInput = () => bar() && bar().querySelector('input[data-role="app-fallback"]');
  const appPanel = () => bar() && bar().querySelector('[data-chip-panel="app"]');
  const shown = el => !!el && !el.hidden && !!el.getClientRects().length;
  const panelBox = () => document.getElementById('autocomplete-box');
  const panelOpen = () => { const box = panelBox(); return !!box && box.style.display !== 'none'; };
  const panelItems = () => (panelOpen() ? Array.from(panelBox().querySelectorAll('.ac-item')).map(item => item.textContent.trim()) : []);

  async function openChipsTab(h) {
    document.querySelectorAll('.ac-tab').forEach(tab => { if (tab.dataset.tab === 'chips') tab.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); });
    await h.sleep(40);
  }
  async function pickEntry(h, label) {
    const item = Array.from(document.querySelectorAll('#autocomplete-box .ac-item')).find(entry => entry.textContent.trim() === label);
    if (!item) return false;
    item.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    await h.sleep(120);
    return true;
  }
  // Un paragraphe « Merci » suivi d'une espace, le curseur au bout, puis « # » : la liste s'ouvre (un « # » collé à un mot ne l'ouvre pas).
  async function openHashList(h) {
    await h.resetEditor();
    ed().commands.setContent('<p>Merci</p>');
    let end = null;
    ed().state.doc.descendants((node, pos) => { if (end === null && node.isTextblock) end = pos + 1 + node.content.size; });
    ed().commands.setTextSelection(end);
    ed().view.focus();
    ed().commands.insertContent({ type: 'text', text: ' ' });
    await h.typeText('#');
    await h.sleep(70);
  }
  // `settle` : laisse passer le délai de regroupement de l'historique (une demi-seconde) entre la frappe du « # » et le clic, comme une personne qui lit la liste : un Annuler défait alors la pose seule.
  async function placeChip(h, settle) {
    await openHashList(h);
    await openChipsTab(h);
    if (settle) await h.sleep(650);
    return pickEntry(h, I18n.t('chips.appValue'));
  }
  async function selectChip(h, index) {
    const target = chipNodes()[index || 0];
    if (!target) return null;
    ed().commands.setNodeSelection(target.pos);
    ed().view.focus();
    await h.sleep(110);
    return target;
  }
  // Ce qu'on tape dans un champ de la barre : sa valeur, puis l'évènement que le navigateur envoie à chaque frappe.
  async function typeInBar(h, input, value) {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await h.sleep(40);
  }
  const keyOn = (element, key) => {
    const event = new KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true });
    element.dispatchEvent(event);
    return event;
  };
  async function pasteInDocument(h, data) {
    await h.resetEditor();
    await h.focusAtEnd();
    const dt = new DataTransfer();
    if (data.html != null) dt.setData('text/html', data.html);
    if (data.plain != null) dt.setData('text/plain', data.plain);
    ed().view.dom.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    await h.sleep(150);
    return Editor.getHTML();
  }
  // Le texte que le vrai PDF écrit (pdf.js).
  async function pdfText(h, base64) {
    await h.ensurePdfJsLoaded();
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const pdf = await window.pdfjsLib.getDocument({ data: bytes }).promise;
    let text = '';
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      text += content.items.map(item => item.str).join('') + '\n';
    }
    return text;
  }

  // --- Ce qu'une app envoie ------------------------------------------------------------------------------------------------------------------------------------

  cases.push({
    id: 'appvalues_read_sent_keeps_usable_values_only_cleans_names_and_never_throws',
    description: 'Les valeurs qu\'une app envoie : un texte (sur une ligne), un nombre fini ou un booléen est gardé ; une date, une liste, un objet, null, undefined, NaN, l\'infini et un texte de plus de 2 000 caractères sont laissés (la puce écrit alors son texte sans l\'app) ; un nom vide est laissé, un nom est nettoyé (une ligne, sans espace autour, 100 caractères) ; deux noms qui se comparent pareil (casse, espaces autour, forme de l\'accent) n\'en font qu\'un, le dernier gagne ; 200 valeurs au plus ; ce qui n\'est pas un objet donne {}',
    run: async () => {
      const long = 'x'.repeat(2001);
      const edge = 'y'.repeat(2000);
      const sent = AppValues.readSent({
        lieu: 'Salle B', nombre: 12, ok: true, ko: false, zero: 0, vide: '', '  Titre  ': 'a\r\nb\tc', espaces: 'a   b', insecable: '12\u00a0000\u202f€\u00a0',
        date: new Date(0), liste: ['a'], objet: { a: 1 }, nul: null, indefini: undefined, nan: NaN, infini: Infinity, long, limite: edge,
        '': 'sans nom', '   ': 'que des espaces', 'Lieu ': 'Salle C', ['café']: 'composé', ['café']: 'décomposé',
      });
      const wantKeys = ['Lieu', 'Titre', 'café', 'espaces', 'insecable', 'ko', 'limite', 'nombre', 'ok', 'vide', 'zero'];
      const longName = 'n'.repeat(150);
      const capped = AppValues.readSent({ [longName]: 'v' });
      const many = {};
      for (let i = 0; i < 250; i++) many['k' + i] = String(i);
      const kept = AppValues.readSent(many);
      // Au plafond, un nom déjà gardé change encore de valeur : seuls les nouveaux noms sont laissés.
      const full = Object.assign({}, many, { k0: 'neuf', k249: 'dernier' });
      const keptFull = AppValues.readSent(full);
      const checks = {
        keys: same(Object.keys(sent).sort(), wantKeys.slice().sort()),
        text: sent.Titre === 'a b c' && sent.espaces === 'a b' && sent.limite === edge && sent.vide === '' && sent.ko === 'false' && sent.ok === 'true' && sent.nombre === '12' && sent.zero === '0',
        keepsNoBreakSpaces: sent.insecable === '12\u00a0000\u202f€',
        laterWins: sent.Lieu === 'Salle C' && !('lieu' in sent),
        accentForms: sent['café'] === 'décomposé' && Object.keys(sent).filter(key => key.normalize('NFC') === 'café').length === 1,
        longNameCapped: Object.keys(capped).length === 1 && Object.keys(capped)[0] === 'n'.repeat(AppValues.NAME_MAX) && capped['n'.repeat(AppValues.NAME_MAX)] === 'v',
        countCapped: Object.keys(kept).length === 200 && kept.k0 === '0' && kept.k199 === '199' && !('k200' in kept),
        cappedStillReplaces: Object.keys(keptFull).length === 200 && keptFull.k0 === 'neuf' && !('k249' in keptFull),
        notAnObject: [null, undefined, 'x', 12, true, ['a', 'b'], () => 1].every(value => Object.keys(AppValues.readSent(value)).length === 0),
      };
      return { pass: failedOf(checks).length === 0, notes: JSON.stringify({ failed: failedOf(checks), keys: Object.keys(sent).sort(), titre: sent.Titre }) };
    },
  });

  cases.push({
    id: 'appvalues_period_becomes_four_values_and_what_the_app_sends_wins_over_it',
    description: 'La période de l\'appel (libellé, du, au) devient `periode` et `periode.libelle` (son libellé), `periode.du` et `periode.au` quand elle les dit ; sans libellé écrit en texte, rien ; ce que `valeurs` envoie sous le même nom gagne sur ce que la période en tire',
    run: async () => {
      const full = AppValues.periodValues({ libelle: 'Décembre 2026', du: '2026-12-01', au: '2026-12-31' });
      const labelOnly = AppValues.periodValues({ libelle: 'Décembre 2026', du: '', au: '' });
      const noLabel = [undefined, null, 'Décembre', 12, {}, { libelle: '' }, { libelle: '   ' }, { libelle: 2026 }, { libelle: null }, { du: '2026-12-01' }].map(value => Object.keys(AppValues.periodValues(value)).length);
      const call = { periode: { libelle: 'Décembre 2026', du: '2026-12-01', au: '2026-12-31' }, valeurs: { periode: 'Déc. 26', lieu: 'Salle B', 'PERIODE.AU': 'fin' } };
      const merged = AppValues.fromCall(call);
      // Ce qu'une puce lit pendant le rendu de l'appel : le nom envoyé gagne, quelle que soit la casse dont il est écrit.
      const read = await AppValues.run(merged, async () => ['periode', 'periode.libelle', 'periode.du', 'periode.au', 'lieu'].map(name => AppValues.textOf(name, '?')));
      const checks = {
        fourValues: canonical(full) === canonical({ periode: 'Décembre 2026', 'periode.libelle': 'Décembre 2026', 'periode.du': '2026-12-01', 'periode.au': '2026-12-31' }),
        labelOnly: canonical(labelOnly) === canonical({ periode: 'Décembre 2026', 'periode.libelle': 'Décembre 2026' }),
        noLabelNoValue: noLabel.every(count => count === 0),
        explicitWins: same(read, ['Déc. 26', 'Décembre 2026', '2026-12-01', 'fin', 'Salle B']),
        nothingToRead: [undefined, null, {}, { periode: null, valeurs: null }].every(value => Object.keys(AppValues.fromCall(value)).length === 0),
      };
      return { pass: failedOf(checks).length === 0, notes: JSON.stringify({ failed: failedOf(checks), full, merged, read, noLabel }) };
    },
  });

  // --- Le temps du rendu ------------------------------------------------------------------------------------------------------------------------------------

  cases.push({
    id: 'appvalues_run_gives_the_values_to_the_chips_only_while_it_runs_and_takes_them_back_whatever_happens',
    description: 'Les valeurs ne valent que pendant `AppValues.run` : dedans une puce écrit la valeur de son nom (la casse et les espaces autour ne comptent pas), un nom que l\'app n\'a pas envoyé écrit son texte sans l\'app, une valeur vide reste vide ; dehors tout est comme avant (rien n\'est gardé), après un échec comme après une réussite ; un `run` dans un autre remet les valeurs du premier à sa fin',
    run: async () => {
      const outside = { active: AppValues.isActive(), text: AppValues.textOf('periode', 'Ce mois-ci') };
      const seen = {};
      const result = await AppValues.run({ periode: 'Décembre 2026', lieu: '', 'Salle ': 'B', Date: new Date(0), nombre: 12 }, async () => {
        await new Promise(resolve => setTimeout(resolve, 20));
        seen.active = AppValues.isActive();
        seen.value = AppValues.textOf('periode', 'Ce mois-ci');
        seen.spaced = AppValues.textOf('  PERIODE ', 'x');
        seen.accentIsOtherName = AppValues.textOf('période', 'repli');
        seen.empty = AppValues.textOf('lieu', 'Salle à définir');
        seen.cleanedName = AppValues.textOf('salle', 'x');
        seen.number = AppValues.textOf('nombre', 'x');
        seen.unusable = AppValues.textOf('date', 'repli de la date');
        seen.missing = AppValues.textOf('titre', '  Titre\nlibre  ');
        seen.noName = AppValues.textOf('', 'sans nom');
        seen.longFallback = AppValues.textOf('inconnu', 'z'.repeat(300)).length;
        return 'rendu';
      });
      const afterSuccess = { active: AppValues.isActive(), text: AppValues.textOf('periode', 'Ce mois-ci') };
      const boom = new Error('rendu cassé');
      const failure = await rejects(AppValues.run({ periode: 'Janvier' }, async () => { throw boom; }));
      const afterFailure = { active: AppValues.isActive(), text: AppValues.textOf('periode', 'Ce mois-ci') };
      const nested = {};
      await AppValues.run({ periode: 'Premier' }, async () => {
        await AppValues.run({ periode: 'Second' }, async () => { nested.inner = AppValues.textOf('periode', 'x'); });
        nested.outer = AppValues.textOf('periode', 'x');
        const failed = await rejects(AppValues.run({ periode: 'Troisième' }, async () => { throw new Error('non'); }));
        nested.afterInnerFailure = failed ? AppValues.textOf('periode', 'x') : null;
      });
      nested.after = AppValues.isActive();
      const synchronous = await AppValues.run({ a: 'b' }, () => AppValues.textOf('a', 'x'));
      const checks = {
        outsideIsFallback: outside.active === false && outside.text === 'Ce mois-ci',
        returnsWhatTheRenderReturns: result === 'rendu' && synchronous === 'b',
        valueInside: seen.active === true && seen.value === 'Décembre 2026',
        caseAndSpacesDoNotCount: seen.spaced === 'Décembre 2026' && seen.cleanedName === 'B',
        otherAccentOtherName: seen.accentIsOtherName === 'repli',
        emptyValueStaysEmpty: seen.empty === '',
        numberIsText: seen.number === '12',
        unusableValueGivesFallback: seen.unusable === 'repli de la date',
        missingGivesCleanedFallback: seen.missing === 'Titre libre' && seen.noName === 'sans nom' && seen.longFallback === AppValues.FALLBACK_MAX,
        nothingKeptAfterSuccess: afterSuccess.active === false && afterSuccess.text === 'Ce mois-ci',
        failureIsPassedOnAndNothingKept: failure === boom && afterFailure.active === false && afterFailure.text === 'Ce mois-ci',
        nestedRunsGiveBackTheOuterValues: nested.inner === 'Second' && nested.outer === 'Premier' && nested.afterInnerFailure === 'Premier' && nested.after === false,
      };
      return { pass: failedOf(checks).length === 0, notes: JSON.stringify({ failed: failedOf(checks), seen, nested }) };
    },
  });

  // --- Le HTML du modèle ------------------------------------------------------------------------------------------------------------------------------------

  cases.push({
    id: 'appvalues_html_of_the_model_carries_name_and_fallback_and_is_read_back_cleaned',
    description: 'Le HTML d\'une puce porte data-chip-kind="appValue", data-chip-app (son nom) et data-chip-fallback (seulement quand il y en a un), et son nom comme texte du <span> (un lecteur qui ne connaît pas la puce lit quand même le nom) ; relu, il redonne la même puce ; un nom ou un texte sans l\'app abîmé (plusieurs lignes, espaces autour, trop long, du balisage) est nettoyé, jamais exécuté ; aucune autre puce ne porte ces attributs',
    run: async (h) => {
      await h.resetEditor();
      ed().commands.setContent('<p>a </p>');
      ed().commands.insertContentAt(3, [
        { type: 'smartChip', attrs: { kind: KIND, appName: 'periode', appFallback: 'Ce mois-ci' } },
        { type: 'smartChip', attrs: { kind: KIND, appName: '', appFallback: '' } },
        { type: 'smartChip', attrs: { kind: 'date' } },
      ]);
      const html = Editor.getHTML();
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const spans = Array.from(doc.querySelectorAll('span[data-chip-kind="appValue"]'));
      const dateSpan = doc.querySelector('span[data-chip-kind="date"]');
      Editor.setHTML(html);
      await h.sleep(60);
      const again = chipNodes().map(({ node }) => ({ name: node.attrs.appName, fallback: node.attrs.appFallback }));
      const read = (name, fallback) => {
        Editor.setHTML('<p>' + chipHtml(name, fallback) + '</p>');
        const chips = chipNodes();
        return chips.length === 1 ? { name: chips[0].node.attrs.appName, fallback: chips[0].node.attrs.appFallback } : { count: chips.length };
      };
      const tooLong = read('n'.repeat(150), 'f'.repeat(300));
      const messy = read('  a\n b  ', '\n un  \ttexte \n');
      const hostile = read('<img src=x onerror=alert(1)>', '<b>gras</b>');
      const hostileDom = { img: !!document.querySelector('.tiptap .smart-chip img'), bold: !!document.querySelector('.tiptap .smart-chip b'), label: (document.querySelector('.tiptap .smart-chip[data-chip-kind="appValue"]') || {}).textContent };
      const noAttribute = (() => {
        Editor.setHTML('<p><span class="smart-chip" contenteditable="false" data-chip-kind="appValue">Valeur d’une app</span></p>');
        const chips = chipNodes();
        return chips.length === 1 ? { name: chips[0].node.attrs.appName, fallback: chips[0].node.attrs.appFallback } : { count: chips.length };
      })();
      const checks = {
        namedChip: spans.length === 2 && spans[0].getAttribute('data-chip-app') === 'periode' && spans[0].getAttribute('data-chip-fallback') === 'Ce mois-ci' && spans[0].textContent === 'periode'
          && spans[0].getAttribute('contenteditable') === 'false' && spans[0].classList.contains('smart-chip'),
        unnamedChipHasNoFallbackAttribute: spans[1].getAttribute('data-chip-app') === '' && !spans[1].hasAttribute('data-chip-fallback') && spans[1].textContent === I18n.t('chips.appValue'),
        otherChipHasNone: !!dateSpan && !dateSpan.hasAttribute('data-chip-app') && !dateSpan.hasAttribute('data-chip-fallback'),
        readBack: same(again, [{ name: 'periode', fallback: 'Ce mois-ci' }, { name: '', fallback: '' }]),
        tooLongIsCapped: tooLong.name === 'n'.repeat(AppValues.NAME_MAX) && tooLong.fallback === 'f'.repeat(AppValues.FALLBACK_MAX),
        messyIsOneLine: messy.name === 'a b' && messy.fallback === 'un texte',
        markupStaysText: hostile.name === '<img src=x onerror=alert(1)>' && hostile.fallback === '<b>gras</b>' && !hostileDom.img && !hostileDom.bold,
        editorShowsTheNameOnly: hostileDom.label === '<img src=x onerror=alert(1)>',
        noAttributeIsAnUnnamedChip: same(noAttribute, { name: '', fallback: '' }),
      };
      return { pass: failedOf(checks).length === 0, notes: JSON.stringify({ failed: failedOf(checks), html, again, tooLong, messy, hostile, noAttribute }) };
    },
  });

  cases.push({
    id: 'appvalues_label_is_the_name_or_the_generic_words_in_both_languages_and_the_bar_speaks_the_same_language',
    description: 'Dans l\'éditeur, la puce montre son nom, sans lui « Valeur d\'une app » (« App value » en anglais) ; ni l\'une ni l\'autre langue ne laisse une clé : le menu, les deux champs de la barre (substituts, info-bulles, noms accessibles) existent dans les deux',
    run: async (h) => {
      const seen = {};
      for (const lang of ['fr', 'en']) {
        await inLang(lang, async () => {
          const keys = ['chips.appValue', 'appValue.namePlaceholder', 'appValue.nameTitle', 'appValue.fallbackPlaceholder', 'appValue.fallbackTitle'];
          seen[lang] = {
            words: keys.map(key => I18n.t(key)),
            unnamed: EditorNodes.smartChipLabel(KIND, { appName: '' }),
            noAttrs: EditorNodes.smartChipLabel(KIND),
            named: EditorNodes.smartChipLabel(KIND, { appName: '  lieu  ' }),
            generic: I18n.t('chips.appValue'),
            html: EditorNodes.smartChipHtml({ kind: KIND, appName: 'lieu', appFallback: 'Salle' }),
          };
          // La barre de la puce (créée une fois, dans la langue du démarrage) : ses mots ont une traduction dans la langue demandée.
          seen[lang].barKeysTranslated = keys.slice(1).every(key => I18n.t(key) && I18n.t(key) !== key);
        });
      }
      const placeholdersInBar = (() => {
        const el = bar();
        if (!el) return null;
        return { name: nameInput().placeholder, fallback: fallbackInput().placeholder, nameTitle: nameInput().title, fallbackTitle: fallbackInput().title, nameLabel: nameInput().getAttribute('aria-label'), fallbackLabel: fallbackInput().getAttribute('aria-label') };
      })();
      const checks = {
        frWords: seen.fr.words[0] === 'Valeur d’une app' && seen.fr.words[1] === 'Nom de la valeur' && seen.fr.words[3] === 'Texte sans l’app' && !seen.fr.words.some(word => !word || /^(chips|appValue)\./.test(word)),
        enWords: seen.en.words[0] === 'App value' && seen.en.words[1] === 'Value name' && seen.en.words[3] === 'Text without the app' && !seen.en.words.some(word => !word || /^(chips|appValue)\./.test(word)),
        frenchIsNotEnglish: seen.fr.words.every((word, i) => word !== seen.en.words[i]),
        unnamedLabel: seen.fr.unnamed === 'Valeur d’une app' && seen.en.unnamed === 'App value' && seen.fr.noAttrs === seen.fr.unnamed && seen.en.noAttrs === seen.en.unnamed,
        namedLabelIsTheName: seen.fr.named === 'lieu' && seen.en.named === 'lieu',
        htmlTextIsTheName: /data-chip-app="lieu"[^>]*>lieu</.test(seen.fr.html) && /data-chip-app="lieu"[^>]*>lieu</.test(seen.en.html),
        barKeysTranslated: seen.fr.barKeysTranslated && seen.en.barKeysTranslated,
        barWordsAreFilled: placeholdersInBar === null || (!!placeholdersInBar.name && !!placeholdersInBar.fallback && !!placeholdersInBar.nameTitle && !!placeholdersInBar.fallbackTitle && !!placeholdersInBar.nameLabel && !!placeholdersInBar.fallbackLabel),
      };
      return { pass: failedOf(checks).length === 0, notes: JSON.stringify({ failed: failedOf(checks), seen, placeholdersInBar }) };
    },
  });

  // --- La pose par le menu « # » ------------------------------------------------------------------------------------------------------------------------------

  cases.push({
    id: 'appvalues_hash_menu_lists_the_chip_after_smiley_and_search_finds_it_by_any_of_its_names',
    description: 'Le menu « # », onglet Puces, a une ligne « Valeur d\'une app » (« App value ») juste après « Smiley » (« Emoji ») et avant « Texte conditionnel » ; la recherche la trouve par « valeur », « app », « application », « période », « periode », « value » dans les deux langues, et pas pour une requête sans rapport',
    run: async (h) => {
      const seen = {};
      for (const lang of ['fr', 'en']) {
        await inLang(lang, async () => {
          await openHashList(h);
          await openChipsTab(h);
          const items = panelItems();
          seen[lang] = items;
          const own = I18n.t('chips.appValue');
          const index = items.indexOf(own);
          seen[lang + 'Place'] = index >= 0 && items.indexOf(I18n.t('chips.emoji')) === index - 1 && items[index + 1] === I18n.t('chips.conditionalText');
          const found = {};
          for (const query of ['valeur', 'app', 'application', 'période', 'periode', 'value', 'valeur app', 'zzzz']) {
            await openHashList(h);
            await h.typeText(query);
            await h.sleep(70);
            await openChipsTab(h);
            found[query] = panelItems().includes(own);
          }
          seen[lang + 'Found'] = found;
        });
      }
      const checks = {
        frRow: seen.frPlace === true && seen.fr.includes('Valeur d’une app'),
        enRow: seen.enPlace === true && seen.en.includes('App value'),
        frFound: ['valeur', 'app', 'application', 'période', 'periode', 'value', 'valeur app'].every(query => seen.frFound[query]) && !seen.frFound.zzzz,
        enFound: ['valeur', 'app', 'application', 'période', 'periode', 'value', 'valeur app'].every(query => seen.enFound[query]) && !seen.enFound.zzzz,
      };
      return { pass: failedOf(checks).length === 0, notes: JSON.stringify({ failed: failedOf(checks), seen }) };
    },
  });

  cases.push({
    id: 'appvalues_hash_menu_places_one_selected_chip_with_its_bar_open_and_one_undo_takes_it_back',
    description: 'Un clic sur « Valeur d\'une app » dans le menu « # » remplace « # » par UNE puce sans nom ni texte sans l\'app, sélectionnée, sa barre ouverte sur ses deux champs (le premier vide, avec son substitut ; ni liste d\'heure ni réglage de date), la liste refermée ; un seul Annuler enlève la puce et rend le texte d\'avant',
    run: async (h) => {
      const picked = await placeChip(h, true);
      const nodes = chipNodes();
      const text = ed().state.doc.textContent;
      const selected = ed().state.selection.node;
      const checks = {
        picked,
        oneChip: nodes.length === 1 && nodes[0].node.attrs.appName === '' && nodes[0].node.attrs.appFallback === '',
        hashGone: !text.includes('#') && text.startsWith('Merci'),
        listClosed: !panelOpen(),
        selectedChip: !!selected && selected.type.name === 'smartChip' && selected.attrs.kind === AppValues.KIND,
        barOpen: barOpen(),
        appFieldsShown: shown(appPanel()) && shown(nameInput()) && shown(fallbackInput()),
        otherSettingsHidden: !shown(bar().querySelector('select[data-role="chip-time"]')) && !shown(bar().querySelector('[data-chip-panel="date"]')),
        fieldsEmptyWithTheirWords: nameInput().value === '' && fallbackInput().value === '' && nameInput().placeholder === I18n.t('appValue.namePlaceholder') && fallbackInput().placeholder === I18n.t('appValue.fallbackPlaceholder'),
        editorShowsGenericLabel: document.querySelector('.tiptap .smart-chip[data-chip-kind="appValue"]').textContent === I18n.t('chips.appValue'),
      };
      ed().commands.undo();
      await h.sleep(80);
      const afterUndo = { chips: chipNodes().length, text: ed().state.doc.textContent, bar: barOpen() };
      checks.oneUndo = afterUndo.chips === 0 && afterUndo.text.startsWith('Merci') && !afterUndo.bar;
      return { pass: failedOf(checks).length === 0, notes: JSON.stringify({ failed: failedOf(checks), text, afterUndo, bar: bar() && bar().className }) };
    },
  });

  // --- La barre ---------------------------------------------------------------------------------------------------------------------------------------------

  cases.push({
    id: 'appvalues_bar_fields_write_name_and_fallback_into_the_chip_at_every_keystroke',
    description: 'Le nom et le texte sans l\'app tapés dans la barre s\'écrivent dans la puce à chaque frappe (nettoyés comme à la lecture d\'un modèle : une ligne, sans espace autour) sans que le champ qu\'on tape ne change sous les doigts ; la puce reste sélectionnée et sa barre ouverte ; l\'éditeur en montre le nom ; la rouvrir (la sélectionner) remet les deux champs',
    run: async (h) => {
      await placeChip(h, true);
      const name = nameInput();
      name.focus();
      await typeInBar(h, name, 'per');
      const first = { name: chipNodes()[0].node.attrs.appName, label: document.querySelector('.tiptap .smart-chip[data-chip-kind="appValue"]').textContent };
      await typeInBar(h, name, '  periode  ');
      const typed = { node: chipNodes()[0].node.attrs.appName, field: name.value, still: document.activeElement === name };
      const fallback = fallbackInput();
      fallback.focus();
      await typeInBar(h, fallback, ' Ce mois-ci ');
      const second = { node: chipNodes()[0].node.attrs.appFallback, field: fallback.value, name: chipNodes()[0].node.attrs.appName };
      const open = { selected: !!ed().state.selection.node && ed().state.selection.node.attrs.kind === AppValues.KIND, bar: barOpen() };
      const label = document.querySelector('.tiptap .smart-chip[data-chip-kind="appValue"]').textContent;
      const html = Editor.getHTML();
      // Le champ vidé : la puce retrouve ses mots d'origine, sans attribut de repli.
      await typeInBar(h, fallback, '');
      const emptied = { fallback: chipNodes()[0].node.attrs.appFallback, html: Editor.getHTML() };
      await typeInBar(h, fallback, ' Ce mois-ci ');
      // La sélectionner de nouveau remet les deux champs.
      ed().commands.setTextSelection(chipNodes()[0].pos + chipNodes()[0].node.nodeSize);
      await h.sleep(80);
      const closed = barOpen();
      await selectChip(h);
      const reopened = { bar: barOpen(), name: nameInput().value, fallback: fallbackInput().value };
      const checks = {
        firstKeystroke: first.name === 'per' && first.label === 'per',
        nameIsCleaned: typed.node === 'periode' && typed.field === '  periode  ' && typed.still,
        fallbackIsCleaned: second.node === 'Ce mois-ci' && second.field === ' Ce mois-ci ' && second.name === 'periode',
        stillSelectedWithItsBar: open.selected && open.bar,
        editorShowsTheName: label === 'periode',
        htmlHasBoth: html.includes('data-chip-app="periode"') && html.includes('data-chip-fallback="Ce mois-ci"'),
        emptiedFallbackLeavesTheAttribute: emptied.fallback === '' && !emptied.html.includes('data-chip-fallback'),
        barClosesBehindTheChip: closed === false,
        reopenedFields: reopened.bar && reopened.name === 'periode' && reopened.fallback === 'Ce mois-ci',
      };
      return { pass: failedOf(checks).length === 0, notes: JSON.stringify({ failed: failedOf(checks), first, typed, second, open, label, emptied: emptied.fallback, reopened }) };
    },
  });

  cases.push({
    id: 'appvalues_keyboard_enter_on_the_chip_enters_the_name_field_and_enter_or_escape_there_give_the_editor_back',
    description: 'Au clavier : Entrée sur la puce sélectionnée met le clavier dans le champ du nom (sans couper le paragraphe) ; Entrée ou Échap dans l\'un des deux champs rend le clavier à l\'éditeur, le curseur derrière la puce, la barre refermée, ce qui a été tapé gardé ; Entrée sur une puce que sa barre n\'ouvre pas (la date) suit son chemin',
    run: async (h) => {
      await h.resetEditor();
      ed().commands.setContent('<p>Fin ' + chipHtml('lieu', 'À définir') + ' !</p>');
      await h.sleep(60);
      await selectChip(h);
      const paragraphsBefore = ed().state.doc.childCount;
      const enter = keyOn(ed().view.dom, 'Enter');
      await h.sleep(60);
      const entered = { focus: document.activeElement === nameInput(), paragraphs: ed().state.doc.childCount, defaultPrevented: enter.defaultPrevented, value: nameInput().value };
      await typeInBar(h, nameInput(), 'salle');
      keyOn(nameInput(), 'Enter');
      await h.sleep(90);
      let node = chipNodes()[0];
      const afterEnter = { name: node.node.attrs.appName, bar: barOpen(), cursor: ed().state.selection.empty && ed().state.selection.from === node.pos + node.node.nodeSize, inEditor: ed().view.hasFocus() };
      await selectChip(h);
      fallbackInput().focus();
      await typeInBar(h, fallbackInput(), 'sans salle');
      keyOn(fallbackInput(), 'Escape');
      await h.sleep(90);
      node = chipNodes()[0];
      const afterEscape = { fallback: node.node.attrs.appFallback, bar: barOpen(), cursor: ed().state.selection.empty && ed().state.selection.from === node.pos + node.node.nodeSize, inEditor: ed().view.hasFocus() };
      // Une puce « Date du jour » : Entrée n'est pas prise par cette extension (le champ du nom de la barre est caché), le clavier ne va pas dans la barre.
      ed().commands.setContent('<p>Le <span class="smart-chip" contenteditable="false" data-chip-kind="date">Date du jour</span></p>');
      await h.sleep(60);
      let datePos = null;
      ed().state.doc.descendants((n, pos) => { if (n.type.name === 'smartChip') datePos = pos; });
      ed().commands.setNodeSelection(datePos);
      ed().view.focus();
      await h.sleep(80);
      keyOn(ed().view.dom, 'Enter');
      await h.sleep(60);
      const dateEnter = { inName: document.activeElement === nameInput(), nameShown: shown(nameInput()) };
      const checks = {
        enterEntersTheNameField: entered.focus && entered.paragraphs === paragraphsBefore && entered.defaultPrevented && entered.value === 'lieu',
        enterGivesTheEditorBack: afterEnter.name === 'salle' && !afterEnter.bar && afterEnter.cursor && afterEnter.inEditor,
        escapeGivesTheEditorBack: afterEscape.fallback === 'sans salle' && !afterEscape.bar && afterEscape.cursor && afterEscape.inEditor,
        dateChipIsNotTaken: !dateEnter.inName && !dateEnter.nameShown,
      };
      return { pass: failedOf(checks).length === 0, notes: JSON.stringify({ failed: failedOf(checks), entered, afterEnter, afterEscape }) };
    },
  });

  // --- Copier, coller, champs texte --------------------------------------------------------------------------------------------------------------------------

  cases.push({
    id: 'appvalues_copy_and_paste_inside_the_editor_keeps_the_chip_with_its_name_and_fallback',
    description: 'Copier une puce posée et la coller dans le document redonne une puce avec le même nom et le même texte sans l\'app (le HTML du presse-papiers porte data-chip-app et data-chip-fallback) ; le texte brut copié est vide (comme les autres puces calculées) et le texte du document (textContent) ne contient pas son nom',
    run: async (h) => {
      const html = await pasteInDocument(h, { html: '<p>x ' + chipHtml('lieu', 'À définir') + ' y</p>' });
      const nodes = chipNodes();
      await selectChip(h);
      const slice = ed().state.selection.content();
      const serialized = ed().view.serializeForClipboard(slice);
      const plain = ed().view.someProp('clipboardTextSerializer', f => f(slice, ed().view)) || '';
      const holder = document.createElement('div');
      holder.appendChild(serialized.dom.cloneNode(true));
      const copied = holder.querySelector('[data-chip-kind="appValue"]');
      const checks = {
        pastedAsChip: nodes.length === 1 && nodes[0].node.attrs.appName === 'lieu' && nodes[0].node.attrs.appFallback === 'À définir',
        htmlHasBoth: html.includes('data-chip-app="lieu"') && html.includes('data-chip-fallback="À définir"'),
        clipboardHtmlHasChip: !!copied && copied.getAttribute('data-chip-app') === 'lieu' && copied.getAttribute('data-chip-fallback') === 'À définir',
        plainTextIsEmpty: plain === '',
        notInTextContent: !ed().state.doc.textContent.includes('lieu'),
      };
      return { pass: failedOf(checks).length === 0, notes: JSON.stringify({ failed: failedOf(checks), html, plain }) };
    },
  });

  cases.push({
    id: 'appvalues_no_chip_in_text_fields_and_a_pasted_one_becomes_its_fallback_text',
    description: 'Les champs texte (Objet, À, Cc, Cci, nom du PDF) ne proposent pas la puce (leur liste « # » n\'a que les puces qui s\'écrivent en texte) ; une puce du document collée dans un champ y devient son texte sans l\'app, jamais une puce ni un mot « Valeur d\'une app » ; sans texte sans l\'app elle n\'écrit rien',
    run: async (h) => {
      const ids = ['v2-email-subject', 'v2-email-to', 'v2-email-cc', 'v2-email-cci', 'pdf-filename-template'].filter(id => document.getElementById(id));
      const bad = [];
      for (const id of ids) {
        const field = FieldEditor.of(document.getElementById(id));
        field.view.pasteHTML('<p>Titre ' + chipHtml('periode', 'Ce mois-ci') + ' !</p>');
        const text = field.state.doc.textContent;
        const html = field.getHTML();
        if (text !== 'Titre Ce mois-ci !' || /smart-chip|data-chip-kind="appValue"|Valeur d/.test(html)) bad.push(id + ' -> ' + JSON.stringify({ text, html }));
        field.commands.clearContent(true);
        field.view.pasteHTML('<p>A' + chipHtml('periode', '') + 'B</p>');
        const bare = field.state.doc.textContent;
        if (bare !== 'AB') bad.push(id + ' (sans texte) -> ' + JSON.stringify(bare));
        field.commands.clearContent(true);
      }
      return { pass: bad.length === 0 && ids.length === 5, notes: bad.join(' ; ') || ids.join(',') };
    },
  });

  // --- Les sorties --------------------------------------------------------------------------------------------------------------------------------------------

  cases.push({
    id: 'appvalues_reader_html_markdown_pdf_and_word_write_the_value_inside_a_run_and_the_fallback_outside',
    description: 'La puce s\'écrit comme du texte, sans erreur ni couleur d\'erreur : dans la Lecture, le HTML, le Markdown, le vrai PDF et le vrai Word (le pied de page compris), la valeur que l\'app a envoyée pendant `AppValues.run`, son texte sans l\'app hors de toute demande (modèle ouvert, Lecture, export à la main) ; rien ne reste après le rendu ; une puce sans texte sans l\'app n\'écrit rien ; l\'éditeur, lui, ne montre jamais la valeur',
    run: async (h) => {
      await h.resetEditor();
      ed().commands.setContent('<p>Agenda ' + chipHtml('periode', 'Ce mois-ci') + ' ' + chipHtml('PERIODE.libelle', '') + '.</p><p>Lieu : ' + chipHtml('lieu', '') + '</p><p>Salle ' + chipHtml('salle', 'à définir') + '</p>');
      await h.sleep(60);
      const html = Editor.getHTML();
      const footer = { enabled: true, differentFirstPage: false, header: { default: '', first: '' }, footer: { default: '<p>Pied ' + chipHtml('periode', 'sans app') + '</p>', first: '' } };
      const render = async () => {
        const reader = await ReaderMode.preview(html, null, {});
        const asHtml = await HtmlExport.htmlToDocument(reader, null, { fragment: true });
        const asMarkdown = await MarkdownExport.htmlToMarkdown(reader, null);
        const pdf = await h.exportPdfContent(html, null);
        const pdfPlain = h.findTextBlocks(pdf.content, () => true).map(b => h.blockPlainText(b)).join(' | ');
        const real = await pdfText(h, pdf.base64);
        const docx = await h.exportDocxParts(html, footer);
        const footerPart = docx.part('word/footer1.xml');
        return { reader, asHtml, asMarkdown, pdfPlain, real, word: docx.doc.documentElement.textContent, footer: footerPart ? footerPart.documentElement.textContent : '' };
      };
      const without = await render();
      const call = { periode: { libelle: 'Décembre 2026', du: '2026-12-01', au: '2026-12-31' }, valeurs: { lieu: 'Salle B', salle: '' } };
      const withApp = await AppValues.run(AppValues.fromCall(call), render);
      const after = await render();
      const noChip = text => !/smart-chip|data-chip|Valeur d’une app/.test(text);
      const noError = text => !/error-msg|class="resolved-var error/.test(text);
      const paragraphs = result => { const box = document.createElement('div'); box.innerHTML = result.reader; return Array.from(box.querySelectorAll('p')).map(p => p.textContent.replace(/\s+/g, ' ').trim()); };
      const checks = {
        fallbackReader: same(paragraphs(without), ['Agenda Ce mois-ci .', 'Lieu :', 'Salle à définir']) && noChip(without.reader) && noError(without.reader),
        valueReader: same(paragraphs(withApp), ['Agenda Décembre 2026 Décembre 2026.', 'Lieu : Salle B', 'Salle']) && noChip(withApp.reader) && noError(withApp.reader),
        valueHtml: textOfHtml(withApp.asHtml).includes('Agenda Décembre 2026') && textOfHtml(withApp.asHtml).includes('Lieu : Salle B') && noChip(withApp.asHtml),
        fallbackHtml: textOfHtml(without.asHtml).includes('Agenda Ce mois-ci') && textOfHtml(without.asHtml).includes('Salle à définir'),
        valueMarkdown: withApp.asMarkdown.includes('Agenda Décembre 2026') && withApp.asMarkdown.includes('Lieu : Salle B') && noChip(withApp.asMarkdown),
        fallbackMarkdown: without.asMarkdown.includes('Agenda Ce mois-ci') && without.asMarkdown.includes('Salle à définir'),
        valuePdfContent: withApp.pdfPlain.includes('Agenda Décembre 2026') && withApp.pdfPlain.includes('Lieu : Salle B') && noChip(withApp.pdfPlain),
        valueRealPdf: withApp.real.includes('Décembre 2026') && withApp.real.includes('Salle B') && !withApp.real.includes('Ce mois-ci'),
        fallbackRealPdf: without.real.includes('Ce mois-ci') && without.real.includes('Salle à définir'),
        valueWord: withApp.word.includes('Agenda Décembre 2026') && withApp.word.includes('Lieu : Salle B') && noChip(withApp.word),
        fallbackWord: without.word.includes('Agenda Ce mois-ci'),
        footerWord: withApp.footer === 'Pied Décembre 2026' && without.footer === 'Pied sans app',
        emptyValueWritesNothing: paragraphs(withApp)[2] === 'Salle',
        nothingKept: same(paragraphs(after), paragraphs(without)) && after.pdfPlain === without.pdfPlain && after.footer === without.footer && !AppValues.isActive(),
        editorNeverShowsTheValue: document.querySelector('.tiptap').textContent.includes('periode') && !document.querySelector('.tiptap').textContent.includes('Décembre 2026') && !document.querySelector('.tiptap').textContent.includes('Ce mois-ci'),
      };
      return { pass: failedOf(checks).length === 0, notes: JSON.stringify({ failed: failedOf(checks), without: paragraphs(without), withApp: paragraphs(withApp), pdf: withApp.pdfPlain, footer: [without.footer, withApp.footer] }) };
    },
  });

  cases.push({
    id: 'appvalues_value_in_a_styled_run_a_table_and_a_list_is_still_plain_text_of_its_place',
    description: 'La valeur s\'écrit dans une cellule de tableau, une liste et un paragraphe en gras, comme le texte de sa place (même mise en forme que les mots qui l\'entourent, aucune puce ni balise de plus) dans la Lecture et le Word',
    run: async (h) => {
      await h.resetEditor();
      const model = '<table><tbody><tr><td><p>Mois ' + chipHtml('periode', 'ce mois') + '</p></td></tr></tbody></table>'
        + '<ul><li><p>Lieu ' + chipHtml('lieu', 'ici') + '</p></li></ul>'
        + '<p><strong>Titre ' + chipHtml('periode', 'ce mois') + '</strong></p>';
      ed().commands.setContent(model);
      await h.sleep(60);
      const html = Editor.getHTML();
      const out = await AppValues.run({ periode: 'Décembre 2026', lieu: 'Salle B' }, async () => {
        const reader = await ReaderMode.preview(html, null, {});
        const docx = await h.exportDocxParts(html, null);
        return { reader, word: docx.doc.documentElement.textContent };
      });
      const box = document.createElement('div');
      box.innerHTML = out.reader;
      const bold = box.querySelector('strong');
      const checks = {
        tableCell: box.querySelector('td').textContent.trim() === 'Mois Décembre 2026',
        listItem: box.querySelector('li').textContent.trim() === 'Lieu Salle B',
        boldKeepsItsPlace: !!bold && bold.textContent === 'Titre Décembre 2026' && !!bold.querySelector('.resolved-var'),
        noChipLeft: !box.querySelector('.smart-chip'),
        word: out.word.includes('Mois Décembre 2026') && out.word.includes('Lieu Salle B') && out.word.includes('Titre Décembre 2026') && !/smart-chip|Valeur d/.test(out.word),
      };
      return { pass: failedOf(checks).length === 0, notes: JSON.stringify({ failed: failedOf(checks), reader: out.reader.slice(0, 400), word: out.word }) };
    },
  });

  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.appValues = cases;
})();
