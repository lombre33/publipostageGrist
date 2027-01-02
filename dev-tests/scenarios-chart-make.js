// Suite "chartMake" - « Créer un graphique… » (demande du 02/11 : un graphique réglé dans le modèle, en plus de celui qu'on importe de Grist, pour le document, la grille et la présentation), refaite pour la
// consigne 131 de GFS : la fenêtre est le panneau « Ajouter une visualisation » du module graphique du kit (kit/js/graphique/panneau.js) posé dans une fenêtre de Publipostage+ (extensions/graphique/chart-make-ui.js) ;
// la définition d'un graphique créé est celle du module (version 2), son dessin est celui du module (extensions/graphique/chart-module.js), ses lignes sont celles d'une table du document (chart-host.js).
// Joué hébergé comme la suite « chart » : un GFS simulé donne l'extension « graphique » et la source d'ECharts (cf. HOSTED_GROUPS de run-headless.mjs) ; le document de Grist est celui de
// dev-tests/scenarios-chart-block.js (`window.__chartFixture` : les clients, leurs ventes, la règle de liaison). Quatre parties :
//  1) la DÉFINITION : lue, écrite et refusée par le module (l'ancien format, une version à venir, rien du tout), le nom et la forme montrés, les phrases des refus ;
//  2) le DESSIN d'un graphique créé (ChartBlock.drawMade) : le PNG de la ligne affichée ou de toute la table, rien pour une ligne sans vente, les erreurs qui disent ce qui manque, la mémoire des dessins ;
//  3) l'ÉDITEUR : la ligne du menu « Ajouter une image » et son grisé, la fenêtre (le panneau du kit, le lot de lignes, ses notes), la pose d'un graphique de chacune des neuf formes, sa modification, la reprise d'un
//     graphique de l'ancien format ou dont la table a disparu, l'anglais, le mode lecture seule, le module qui ne charge pas, le nœud (`data-chart-spec`, jamais d'image), le cadre dessiné ou grisé ;
//  4) les RENDUS : la Lecture, le PDF et Word montrent le même dessin que l'éditeur (le Word est un graphique natif : suite « chartOffice »).
// La vraie souris et le vrai clavier à 700x400 (clair, sombre, anglais) sont dans dev-tests/verify-chart-make-mouse.mjs : une page.evaluate ne déclenche ni un survol ni une frappe de confiance.
(function () {
  const cases = [];
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const sortKeys = value => (Array.isArray(value) ? value.map(sortKeys) : (value && typeof value === 'object' ? Object.keys(value).sort().reduce((out, key) => { out[key] = sortKeys(value[key]); return out; }, {}) : value));
  const canon = value => JSON.stringify(sortKeys(value));
  const tiptap = () => document.querySelector('.tiptap');
  const parse = html => new DOMParser().parseFromString(html, 'text/html').body;
  const NO_HF = { enabled: false, differentFirstPage: false, header: { default: '', first: '' }, footer: { default: '', first: '' } };
  const PAGE_TABLE = 'GfClients';
  const SALES = 'GfVentes';
  const waitFor = async (check, timeout) => { const end = Date.now() + (timeout || 4000); while (Date.now() < end) { if (check()) return true; await sleep(40); } return false; };

  // === Le document de Grist : celui de la suite « chart » ====================================================================================================
  let fixturePromise = null;
  function fixture() {
    if (window.__chartFixture) return Promise.resolve(window.__chartFixture);
    if (!fixturePromise) {
      fixturePromise = new Promise((ok, ko) => {
        const script = document.createElement('script');
        script.src = '/dev-tests/scenarios-chart-block.js';
        script.onload = () => ok(window.__chartFixture);
        script.onerror = () => ko(new Error('dev-tests/scenarios-chart-block.js introuvable'));
        document.head.appendChild(script);
      });
    }
    return fixturePromise;
  }
  // Une table sans aucune ligne ni règle de liaison, en plus de celles du document de la suite « chart » : la fenêtre la propose (le panneau dit alors qu'elle est vide).
  const EMPTY = 'GfVide';
  async function seed(h) {
    await (await fixture()).seed(h);
    window.__gristStub.setVariables(EMPTY, { Nom: 'Text' });
    window.__gristStub.setRows(EMPTY, []);
    await GristAPI.refreshSchema();
  }
  const recordOf = id => Object.assign({}, window.__chartFixture.clients.find(r => r.id === id));
  const NO_SALE = { id: 99, Nom: 'Sans vente' };

  // === Les définitions et les images des essais ===============================================================================================================
  // Des barres sur les ventes, telles que le panneau du kit les écrit (version 2) : une barre par mois, la somme des montants.
  const def = extra => Object.assign({ v: 2, type: 'bar', dimension: 'Mois', measure: 'Montant', table: SALES, aggFn: 'sum' }, extra || {});
  const BAR_BLUE = [42, 120, 214];   // le premier bleu de la palette « standard » du module
  // Les pixels d'une image PNG (adresse `data:`) : { width, height, data }.
  async function pixelsOf(src) {
    const img = new Image();
    img.src = src;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    return { width: canvas.width, height: canvas.height, data: ctx.getImageData(0, 0, canvas.width, canvas.height).data };
  }
  // Le nombre de pixels qui ne sont ni blancs ni transparents, et celui qui sont proches de `rgb`.
  const inkOf = (picture) => { let n = 0; for (let i = 0; i < picture.data.length; i += 4) if (picture.data[i + 3] > 0 && (picture.data[i] < 235 || picture.data[i + 1] < 235 || picture.data[i + 2] < 235)) n += 1; return n; };
  const nearOf = (picture, rgb, tolerance) => { let n = 0; for (let i = 0; i < picture.data.length; i += 4) if (Math.abs(picture.data[i] - rgb[0]) <= tolerance && Math.abs(picture.data[i + 1] - rgb[1]) <= tolerance && Math.abs(picture.data[i + 2] - rgb[2]) <= tolerance) n += 1; return n; };
  // L'encre d'un canevas de la page (l'aperçu du panneau) : ses pixels qui ne sont ni transparents ni blancs.
  const canvasInk = (canvas) => {
    if (!canvas || !canvas.width || !canvas.height) return 0;
    const data = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height).data;
    let n = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 0 && (data[i] < 235 || data[i + 1] < 235 || data[i + 2] < 235)) n += 1;
    return n;
  };

  // === 1) La définition ======================================================================================================================================
  cases.push({
    id: 'chart_make_definition_is_read_and_written_by_the_module_and_the_old_format_a_newer_version_and_nothing_at_all_are_refused',
    description: 'La définition d\'un graphique créé est celle du module graphique du kit (version 2) : le module la lit (un champ qu\'il ne connaît pas est écarté), le nœud en garde le texte et le relit à l\'identique ; l\'ancien format du widget (`v: 1`), une version plus récente et un objet sans forme sont refusés avec leur raison ; un texte cassé, un tableau, un nombre ou un texte trop long ne sont pas lus du tout (`parse`) ; la forme montrée est celle de la personne (une aire est une courbe pleine, un anneau un secteur troué) et le nom, le titre quand il y en a un, sinon « Barres · GfVentes »',
    run: async (h) => {
      await seed(h);
      const ok = await ChartModule.readDefinition(def());
      const old = await ChartModule.readDefinition({ v: 1, kind: 'bar', table: SALES, label: 'Mois', values: ['Montant'] });
      const newer = await ChartModule.readDefinition(def({ v: 3 }));
      const none = await ChartModule.readDefinition({});
      const extra = await ChartModule.readDefinition(def({ stacked: true, inconnu: 1 }));
      const text = await ChartModule.writeDefinition(ok.definition);
      const back = await ChartModule.readDefinition(ChartModule.parse(text));
      const kept = await ChartModule.writeDefinition(extra.definition);
      const parsed = ['{bad', '[]', '"x"', '1', '', null, JSON.stringify({ title: 'x'.repeat(ChartModule.MAX_SPEC_CHARS) })].map(value => ChartModule.parse(value));
      const names = [ChartModule.nameOf(def()), ChartModule.nameOf(def({ title: 'Ventes' })), ChartModule.nameOf(def({ title: '   ' })), ChartModule.nameOf({ type: 'line', areaFill: true, table: SALES }), ChartModule.nameOf({ type: 'pie', donut: true, table: SALES }), ChartModule.nameOf(null)];
      const kinds = [ChartModule.kindOf({ type: 'line', areaFill: true }), ChartModule.kindOf({ type: 'pie', donut: true }), ChartModule.kindOf({ type: 'bar' }), ChartModule.kindOf({ type: 'line' }), ChartModule.kindOf(null)];
      const sentences = ['v1', 'version', 'forme', 'dessin', 'invalide', 'vide', 'volume', 'moteur', 'element', 'series'].map(raison => ChartModule.refusalText({ raison }));
      const columns = ['absente', 'genre', 'jointure'].map(detail => ChartModule.refusalText({ raison: 'colonne', detail, colonne: 'Cout' }));
      const setting = ChartModule.refusalText({ raison: 'dessin', detail: 'reglage', champ: 'stackPercent' });
      return {
        pass: ok.ok === true && canon(ok.definition) === canon(def()) && old.ok === false && old.raison === 'v1' && newer.ok === false && newer.raison === 'version' && none.ok === false && none.raison === 'forme'
          && extra.ok === true && extra.definition.stacked === true && !('inconnu' in extra.definition) && canon(ChartModule.parse(text)) === canon(def()) && back.ok === true && canon(back.definition) === canon(ok.definition)
          && JSON.parse(kept).stacked === true && !kept.includes('inconnu') && parsed.every(value => value === null)
          && ChartModule.parse('{"a":1}').a === 1 && same(names, ['Barres · GfVentes', 'Ventes', 'Barres · GfVentes', 'Aire · GfVentes', 'Anneau · GfVentes', '']) && same(kinds, ['area', 'donut', 'bar', 'line', ''])
          && sentences[0] === 'Ce graphique est d’un ancien format, que le widget ne lit plus.' && sentences[1] === 'Ce graphique a été créé avec une version plus récente du widget.' && sentences[2] === 'Cette forme de graphique est inconnue du widget.'
          && sentences[3] === 'Cette forme de graphique n’est pas encore dessinée.' && sentences[4] === 'Les réglages de ce graphique sont incomplets ou invalides.' && new Set(sentences).size === sentences.length
          && sentences.every(sentence => !/[{}]/.test(sentence)) && columns[0] === 'La colonne « Cout » n’existe pas dans cette table.' && columns[1] === 'La colonne « Cout » ne convient pas à ce réglage.' && columns[2].startsWith('La colonne « Cout » vient d’une autre table')
          && setting === 'Ce réglage n’est pas encore dessiné : stackPercent.',
        notes: JSON.stringify({ old: old.raison, newer: newer.raison, none: none.raison, names, kinds, parsed: parsed.map(v => v === null), sentences: sentences.length }),
      };
    },
  });

  // === 2) Le dessin ===========================================================================================================================================
  cases.push({
    id: 'chart_make_draw_returns_the_png_of_the_row_nothing_for_a_row_without_sales_and_says_what_is_missing',
    description: 'ChartBlock.drawMade rend le PNG (480 x 300 : 1 440 x 900) de la ligne affichée, la même image pour toute la table, rien (`empty`) pour un client sans vente ; une définition qui compte les lignes (secteurs sans mesure) se dessine ; ce qui manque lève une erreur dont le `kind` dit quoi, pour que le cadre et la Lecture le disent : « chart » (table disparue, ancien format, définition illisible : avec sa phrase), « module » (colonne disparue, forme que le module ne dessine pas : avec son refus), « rows » (lignes illisibles)',
    run: async (h) => {
      await seed(h);
      const draw = (definition, scope, record) => GristAPI.withReadPass(() => ChartBlock.drawMade(definition, scope, PAGE_TABLE, record, 480, 300));
      const one = await draw(def(), 'linked', recordOf(1));
      const two = await draw(def(), 'linked', recordOf(2));
      const allOne = await draw(def(), 'all', recordOf(1));
      const allTwo = await draw(def(), 'all', recordOf(2));
      const none = await draw(def(), 'linked', NO_SALE);
      const picture = await pixelsOf(one.uri);
      const pie = await draw({ v: 2, type: 'pie', dimension: 'Famille', table: SALES, aggFn: 'count' }, 'all', recordOf(1));
      const errors = {};
      const cases2 = [['table', def({ table: 'Nulle part' })], ['column', def({ measure: 'Disparue' })], ['v1', { v: 1, kind: 'bar', table: SALES, label: 'Mois', values: ['Montant'] }], ['null', null], ['shape', def({ type: 'treemap' })], ['nothing', {}]];
      for (const [name, definition] of cases2) {
        try { await draw(definition, 'all', recordOf(1)); errors[name] = 'aucune'; } catch (e) { errors[name] = { kind: e.kind, reason: e.reason || '', raison: e.refusal && e.refusal.raison, colonne: e.refusal && e.refusal.colonne }; }
      }
      const realRows = ChartHostSource.sourceOf;
      let unreadable = '';
      try {
        ChartHostSource.sourceOf = () => Promise.reject(new Error('lignes cassées'));
        try { await draw(def(), 'all', recordOf(1)); } catch (e) { unreadable = e.kind + ':' + e.message; }
      } finally {
        ChartHostSource.sourceOf = realRows;
      }
      return {
        pass: one.uri.startsWith('data:image/png;base64,') && picture.width === 1440 && picture.height === 900 && inkOf(picture) > 3000 && one.uri !== two.uri && allOne.uri === allTwo.uri && allOne.uri !== one.uri
          && none.empty === true && !none.uri && !!pie.uri && !!one.office
          && errors.table.kind === 'chart' && errors.table.reason === 'La table « Nulle part » n’existe pas dans ce document.'
          && errors.column.kind === 'module' && errors.column.raison === 'colonne' && errors.column.colonne === 'Disparue'
          && errors.v1.kind === 'chart' && errors.v1.reason === 'Ce graphique est d’un ancien format, que le widget ne lit plus.'
          && errors.null.kind === 'chart' && errors.null.reason === 'Les réglages de ce graphique sont incomplets ou invalides.'
          && errors.shape.kind === 'module' && errors.shape.raison === 'dessin' && errors.nothing.kind === 'chart' && unreadable === 'rows:lignes cassées',
        notes: JSON.stringify({ picture: [picture.width, picture.height], differs: one.uri !== two.uri, allSame: allOne.uri === allTwo.uri, none, errors, unreadable }),
      };
    },
  });

  cases.push({
    id: 'chart_make_draw_keeps_the_picture_of_the_same_definition_values_and_size_and_draws_again_as_soon_as_one_of_them_changes',
    description: 'ChartBlock.drawMade garde le dessin tant que la définition, les valeurs tracées, la taille et la langue de l\'interface sont les mêmes (l\'éditeur, la Lecture, le diaporama, le retour en édition et les exports le redemandent : le module et le PNG à 3 pixels par pixel coûtent plus de 100 ms par graphique) : un second appel identique rend la même image sans repasser par le module, avec sa propre copie de la réponse ; une autre ligne, une autre taille, une autre forme, une autre langue ou une valeur modifiée dans Grist se redessinent ; revenir aux valeurs d\'avant retrouve le premier dessin ; un dessin raté n\'est jamais gardé',
    run: async (h) => {
      await seed(h);
      ChartBlock.forgetDrawings();   // les essais d'avant ont pu dessiner la même chose : on repart d'une mémoire vide
      const real = ChartModule.draw;
      let calls = 0;
      let fail = false;
      ChartModule.draw = function (...args) { calls += 1; if (fail) return Promise.reject(new Error('dessin raté')); return real.apply(this, args); };
      const sales = window.__chartFixture.sales;
      try {
        const draw = (definition, scope, record, width, height) => GristAPI.withReadPass(() => ChartBlock.drawMade(definition, scope, PAGE_TABLE, record, width || 480, height || 300));
        const first = await draw(def(), 'linked', recordOf(1));
        const afterFirst = calls;
        const again = await draw(def(), 'linked', recordOf(1));
        const afterAgain = calls;
        again.uri = 'modifiée par celui qui l\'a reçue';
        const third = await draw(def(), 'linked', recordOf(1));
        const afterThird = calls;
        // La langue de l'interface écrit les nombres et les noms des marches : une autre langue est un autre dessin, et le retour à la première retrouve le sien.
        const lang = I18n.getLang();
        I18n.setLang(lang === 'en' ? 'fr' : 'en');
        try { await draw(def(), 'linked', recordOf(1)); } finally { I18n.setLang(lang); }
        const afterLang = calls;
        const backInLang = await draw(def(), 'linked', recordOf(1));
        const afterBack = calls;
        const otherRow = await draw(def(), 'linked', recordOf(2));
        const afterRow = calls;
        const wider = await draw(def(), 'linked', recordOf(1), 600, 300);
        const afterSize = calls;
        const otherKind = await draw(def({ type: 'line' }), 'linked', recordOf(1));
        const afterKind = calls;
        window.__gristStub.setRows(SALES, sales.map(r => (r.id === 1 ? Object.assign({}, r, { Montant: 480 }) : r)));
        const edited = await draw(def(), 'linked', recordOf(1));
        const afterEdit = calls;
        window.__gristStub.setRows(SALES, sales);
        const restored = await draw(def(), 'linked', recordOf(1));
        const afterRestore = calls;
        fail = true;
        let failed = '';
        try { await draw(def(), 'linked', recordOf(3)); } catch (e) { failed = e.message; }
        fail = false;
        const retried = await draw(def(), 'linked', recordOf(3));
        return {
          pass: first.uri.startsWith('data:image/png;base64,') && afterFirst === 1 && afterAgain === 1 && again !== first && third.uri === first.uri && afterThird === 1 && afterLang === 2 && afterBack === 2 && backInLang.uri === first.uri && JSON.stringify(third.office) === JSON.stringify(first.office) && !!first.office
            && otherRow.uri !== first.uri && afterRow === 3 && wider.uri !== first.uri && afterSize === 4 && otherKind.uri !== first.uri && afterKind === 5
            && edited.uri !== first.uri && afterEdit === 6 && restored.uri === first.uri && afterRestore === 6
            && failed === 'dessin raté' && !!retried.uri && calls === 8,
          notes: JSON.stringify({ calls: [afterFirst, afterAgain, afterThird, afterLang, afterBack, afterRow, afterSize, afterKind, afterEdit, afterRestore, calls], failed }),
        };
      } finally {
        ChartModule.draw = real;
        window.__gristStub.setRows(SALES, sales);
      }
    },
  });

  cases.push({
    id: 'chart_make_draw_keeps_at_most_64_pictures_and_a_bounded_weight_and_the_last_asked_always_stays',
    description: 'ChartBlock.drawMade ne garde pas tout : au plus 64 dessins (le plus ancien s\'en va le premier ; un dessin redemandé repasse en dernier), et pas plus de ~40 millions de caractères d\'adresses `data:` (deux dessins de 25 millions : le plus ancien s\'en va, le dernier demandé reste toujours)',
    run: async (h) => {
      await seed(h);
      ChartBlock.forgetDrawings();   // les essais d'avant ont pu remplir la mémoire : on repart d'une mémoire vide
      const real = ChartModule.draw;
      let calls = 0;
      let huge = false;
      ChartModule.draw = function () {
        calls += 1;
        // Un faux dessin (l'adresse change à chaque appel) : ce qui se compte ici est ce que le cache garde, pas le module.
        return Promise.resolve({ uri: 'data:image/png;base64,' + 'A'.repeat(huge ? 25000000 : 100) + calls });
      };
      try {
        const draw = (width) => GristAPI.withReadPass(() => ChartBlock.drawMade(def(), 'linked', PAGE_TABLE, recordOf(1), width, 300));
        for (let w = 200; w < 266; w++) await draw(w);          // 66 tailles : 66 dessins
        const afterFill = calls;
        await draw(265);                                         // le dernier : gardé
        const afterLast = calls;
        await draw(200);                                         // le premier : parti (66 > 64), refait
        const afterFirst = calls;
        await draw(201);                                         // le deuxième : parti aussi quand le premier est revenu
        const afterSecond = calls;
        await draw(264);                                         // l'avant-dernier : toujours là
        const afterNear = calls;
        huge = true;
        await draw(900);                                         // 25 millions de caractères : les petits partent d'abord, celui-ci reste
        await draw(901);                                         // un second : 50 millions en tout, le plus ancien (900) part
        const afterHuge = calls;
        await draw(901);                                         // le dernier demandé : toujours là
        const afterKept = calls;
        await draw(900);                                         // le plus ancien : refait
        const afterOld = calls;
        return {
          pass: afterFill === 66 && afterLast === 66 && afterFirst === 67 && afterSecond === 68 && afterNear === 68 && afterHuge === 70 && afterKept === 70 && afterOld === 71,
          notes: JSON.stringify({ calls: [afterFill, afterLast, afterFirst, afterSecond, afterNear, afterHuge, afterKept, afterOld] }),
        };
      } finally {
        ChartModule.draw = real;
      }
    },
  });

  // === 3) L'éditeur ==========================================================================================================================================
  const modal = () => document.getElementById('pp-chartmake-modal');
  const modalOpen = () => { const m = modal(); return !!m && m.style.display !== 'none'; };
  const q = sel => document.querySelector('#pp-chartmake-modal ' + sel);
  const qa = sel => Array.from(document.querySelectorAll('#pp-chartmake-modal ' + sel));
  const primary = () => q('.gr-primaire');
  const cancel = () => q('.gr-actions button:not(.gr-primaire)');
  const formeButton = type => q('.gr-forme[data-type="' + type + '"]');
  const checkedForme = () => { const b = q('.gr-forme[aria-checked="true"]'); return b ? b.dataset.type : ''; };
  const rowsInput = value => q('input[name="pp-chartmake-rows"][value="' + value + '"]');
  const tableSelect = () => q('#gr-table');
  const field = name => q('[data-champ="' + name + '"]');
  const previewCanvas = () => q('.gr-apercu canvas');
  const note = () => { const n = q('.pp-chartmake-note'); return n && !n.hidden ? n.textContent : ''; };
  const text = sel => (document.querySelector(sel) || {}).textContent;
  const row = () => document.getElementById('v2-btn-chart-make');
  const pageRow = () => document.getElementById('v2-btn-chart');
  const isLocked = id => document.getElementById(id).classList.contains('v2-hf-locked');
  const visible = el => !!el && !el.hidden && el.getClientRects().length > 0;

  const change = async (el, setup) => { setup(el); el.dispatchEvent(new Event('change', { bubbles: true })); await sleep(120); };
  // L'aperçu se redessine dès que le panneau a ses lignes : on laisse passer la lecture de la table puis le dessin.
  async function settle() { await sleep(300); await waitFor(() => !!previewCanvas() && previewCanvas().width > 0 && canvasInk(previewCanvas()) > 0, 20000); await sleep(150); }
  const pickTable = async (name) => { await change(tableSelect(), (el) => { el.value = name; }); await settle(); };
  const pickForme = async (type) => { formeButton(type).click(); await settle(); };
  const pickField = async (name, value) => { await change(field(name), (el) => { el.value = value; }); await settle(); };
  const pickRows = async (value) => { await change(rowsInput(value), (el) => { el.checked = true; }); await settle(); };
  async function openWindow(options) {
    row().click();
    await waitFor(() => modalOpen() && !!tableSelect() && tableSelect().options.length > 1 && !!field('dimension'), 25000);
    await sleep(150);
    if (!options || options.settle !== false) await settle();
  }
  async function closeWindowIfOpen() { if (modalOpen()) { const b = cancel() || q('.var-modal-primary'); if (b) b.click(); else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); } await sleep(80); }
  async function confirm() { primary().click(); await waitFor(() => !modalOpen(), 8000); await sleep(200); }
  async function setDoc(h, html) { await h.resetEditor(); Editor.setHTML(html); await sleep(150); }
  async function placeCursorAtEnd() { EditorCore.getEditor().commands.focus('end'); await sleep(100); }
  // Le HTML d'un graphique créé tel que l'éditeur l'écrit : jamais d'image, sa définition (celle du module, en texte), sa taille.
  const specAttr = spec => (typeof spec === 'string' ? spec : JSON.stringify(spec)).replace(/"/g, '&quot;');
  const madeHtml = (definition, scope, name, style) => '<img class="editor-image" alt="Graphique" style="' + (style || 'width: 480px; height: 300px') + '" data-layer="normal" data-wrap="inline" data-chart-spec="'
    + specAttr(definition) + '" data-chart-scope="' + (scope || 'linked') + '" data-chart-name="' + (name || ChartModule.nameOf(definition)) + '">';
  const madeNodes = () => Array.from(parse(Editor.getHTML()).querySelectorAll('img[data-chart-spec]'));
  function madePos() {
    let found = null;
    EditorCore.getEditor().state.doc.descendants((node, pos) => { if (node.type.name === 'editorImage' && node.attrs.chartSpec && found === null) found = pos; });
    return found;
  }
  const madeAttrs = () => { const pos = madePos(); return pos === null ? null : EditorCore.getEditor().state.doc.nodeAt(pos).attrs; };
  async function selectMade() { EditorCore.getEditor().commands.setNodeSelection(madePos()); await sleep(160); }
  const frameView = () => tiptap().querySelector('.editor-image-view.editor-image-chart-placeholder');
  const frameImg = () => { const view = frameView(); return view ? view.querySelector('img.editor-image') : null; };
  const drawnSrc = () => { const view = frameView(); const img = frameImg(); return view && img && view.classList.contains('editor-image-chart-drawn') ? (img.getAttribute('src') || '') : ''; };

  cases.push({
    id: 'chart_make_row_is_in_the_image_menu_with_its_icon_and_the_blocks_menu_keeps_its_twelve_rows',
    description: 'La ligne « Créer un graphique… » est dans le menu de l\'Image (« Ajouter une image »), sous « Image depuis une variable… », avec une icône ; c\'est un vrai bouton, active avec l\'extension, et elle ouvre la fenêtre ; le menu « Lien et blocs de contenu » garde ses douze lignes (celle de la vidéo, celle des pages d\'un PDF, celle du texte de diapositive, et « Graphique de la page… » à sa place)',
    run: async (h) => {
      await seed(h);
      await setDoc(h, '<p>Texte</p>');
      MainToolbar.syncToolbarState();
      const flyout = document.getElementById('v2-image-flyout');
      const rows = Array.from(flyout.children).map(c => c.id || c.className);
      const icon = row().querySelector('.v2-menu-row-icon svg');
      const blocks = Array.from(document.querySelectorAll('#v2-blocks-flyout .v2-menu-row')).map(b => b.id);
      const buttons = document.querySelectorAll('#v2-toolbar > button, #v2-toolbar button').length;
      const first = { label: row().textContent.trim(), aria: row().getAttribute('aria-label'), tag: row().tagName, greyed: row().classList.contains('v2-hover-row-disabled'), disabled: row().getAttribute('aria-disabled') };
      await openWindow({ settle: false });
      const opened = modalOpen();
      const title = text('#pp-chartmake-title');
      await closeWindowIfOpen();
      return {
        pass: first.label === 'Créer un graphique…' && first.aria === 'Créer un graphique' && first.tag === 'BUTTON' && !first.greyed && first.disabled === 'false' && flyout.contains(row()) && !document.getElementById('v2-blocks-flyout').contains(row())
          && same(rows.slice(1), ['v2-btn-image-from-variable', 'v2-btn-chart-make']) && !!icon && icon.querySelectorAll('path').length > 0
          && blocks.length === 12 && blocks.indexOf('v2-btn-chart') === 8 && blocks[9] === 'v2-btn-video' && blocks[10] === 'v2-btn-pdf-pages' && blocks[11] === 'v2-btn-slide-text' && !blocks.includes('v2-btn-chart-make') && opened && title === 'Créer un graphique' && buttons > 0 && !modalOpen(),
        notes: JSON.stringify({ first, rows, blocks, opened, title }),
      };
    },
  });

  cases.push({
    id: 'chart_make_row_is_greyed_in_header_email_and_macro_modes_never_removed_and_stays_active_in_a_grid',
    description: 'En-tête/pied et e-mail : la ligne se grise (jamais retirée) comme « Graphique de la page… » (une image que la Lecture ne résout pas dans une zone ; pas d\'image dans un e-mail) ; e-mail et macro-modèle : le menu de l\'Image se grise en entier avec elle ; grille : elle reste active (l\'image se pose sur une case)',
    run: async (h) => {
      await seed(h);
      await setDoc(h, '<p>Texte</p>');
      MainToolbar.syncToolbarState();
      const free = !isLocked('v2-btn-chart-make') && !isLocked('v2-image-group');
      const realGetHfMode = HeaderFooterPreview.getHfMode;
      let inHf; let afterHf;
      try {
        HeaderFooterPreview.getHfMode = () => 'header';
        MainToolbar.syncToolbarState();
        inHf = isLocked('v2-btn-chart-make') && isLocked('v2-btn-chart') && !isLocked('v2-image-group');
      } finally {
        HeaderFooterPreview.getHfMode = realGetHfMode;
        MainToolbar.syncToolbarState();
        afterHf = !isLocked('v2-btn-chart-make');
      }
      MainToolbar.setEmailMode(true);
      MainToolbar.syncToolbarState();
      const inEmail = isLocked('v2-btn-chart-make') && isLocked('v2-image-group');
      MainToolbar.setEmailMode(false);
      MainToolbar.syncToolbarState();
      const afterEmail = !isLocked('v2-btn-chart-make') && !isLocked('v2-image-group');
      MainToolbar.setMacroMode(true);
      MainToolbar.syncToolbarState();
      const inMacro = isLocked('v2-image-group');
      MainToolbar.setMacroMode(false);
      MainToolbar.syncToolbarState();
      const afterMacro = !isLocked('v2-image-group') && !isLocked('v2-btn-chart-make');
      MainToolbar.setGridMode(true);
      MainToolbar.syncToolbarState();
      const inGrid = !isLocked('v2-btn-chart-make') && isLocked('v2-btn-callout');
      MainToolbar.setGridMode(false);
      MainToolbar.syncToolbarState();
      return { pass: free && inHf && afterHf && inEmail && afterEmail && inMacro && afterMacro && inGrid && !!row(), notes: JSON.stringify({ free, inHf, afterHf, inEmail, afterEmail, inMacro, afterMacro, inGrid }) };
    },
  });

  cases.push({
    id: 'chart_make_window_holds_the_kit_panel_with_its_nine_shapes_on_the_page_table_with_the_whole_table_chosen_and_linked_rows_unavailable',
    description: 'La fenêtre s\'ouvre sur « Créer un graphique » : un message de chargement le temps que le module arrive, puis le panneau du kit (son propre titre est masqué : la fenêtre a le sien) avec ses neuf formes en vrais boutons radio (Barres choisie), la table du document choisie d\'office (c\'est celle qu\'on a sous les yeux) parmi les seules tables du document, « Annuler » et « Ajouter » ; les deux cases « Lignes liées » et « Toute la table » sont à droite du titre : sur la table de la page « Lignes liées » est grisée (avec sa raison au survol) et « Toute la table » choisie ; l\'aperçu est tracé ; « Ajouter » sur la table des clients (sans nombres) compte les lignes ; Échap ferme',
    run: async (h) => {
      await seed(h);
      await setDoc(h, '<p>Avant</p>');
      await placeCursorAtEnd();
      row().click();
      const loading = text('#pp-chartmake-modal .pp-chartmake-host');
      await waitFor(() => modalOpen() && !!tableSelect() && tableSelect().options.length > 1 && !!field('dimension'), 25000);
      await settle();
      const formes = qa('.gr-forme');
      const first = {
        title: text('#pp-chartmake-title'), panelTitle: visible(q('.gr-entete')), formes: formes.map(b => b.dataset.type), names: formes.map(b => b.textContent.trim()), roles: formes.map(b => b.getAttribute('role')), checked: checkedForme(),
        table: tableSelect().value, tables: Array.from(tableSelect().options).map(o => o.value), rowsLabel: text('#pp-chartmake-rows-label'), linked: { off: rowsInput('linked').disabled, checked: rowsInput('linked').checked, label: rowsInput('linked').closest('label').textContent.trim(), title: rowsInput('linked').closest('label').title },
        all: { off: rowsInput('all').disabled, checked: rowsInput('all').checked, label: rowsInput('all').closest('label').textContent.trim() }, note: note(), ink: canvasInk(previewCanvas()),
        cancel: cancel().textContent, add: primary().textContent, addOff: primary().disabled,
      };
      await confirm();
      const counted = madeNodes().map(n => JSON.parse(n.getAttribute('data-chart-spec')));
      const scope = madeNodes().map(n => n.getAttribute('data-chart-scope'));
      await h.clickButton('v2-btn-undo');
      await sleep(150);
      await openWindow();
      q('.gr-panneau').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await sleep(200);
      const afterEscape = modalOpen();
      await closeWindowIfOpen();
      return {
        pass: loading === 'Chargement du module des graphiques…' && first.title === 'Créer un graphique' && first.panelTitle === false && same(first.formes, ['bar', 'line', 'pie', 'scatter', 'combo', 'funnel', 'waterfall', 'histogram', 'radar'])
          && same(first.names, ['Barres', 'Courbe ou aire', 'Camembert ou anneau', 'Nuage de points ou bulles', 'Barres + courbe', 'Entonnoir', 'Cascade', 'Histogramme', 'Radar']) && first.roles.every(role => role === 'radio') && first.checked === 'bar'
          && first.table === PAGE_TABLE && first.tables.includes(PAGE_TABLE) && first.tables.includes(SALES) && same(first.tables, ChartHostSource.tablesOf()) && !first.tables.includes('Publipostage_Modeles')
          && first.rowsLabel === 'Lignes du graphique' && first.linked.off === true && first.linked.checked === false && first.linked.label === 'Lignes liées' && first.linked.title === 'Indisponible sur la table de la page.'
          && first.all.off === false && first.all.checked === true && first.all.label === 'Toute la table' && first.note === '' && first.ink > 500 && first.cancel === 'Annuler' && first.add === 'Ajouter' && first.addOff === false
          && counted.length === 1 && counted[0].type === 'bar' && counted[0].table === PAGE_TABLE && counted[0].aggFn === 'count' && scope[0] === 'all' && madeNodes().length === 0 && afterEscape === false && !modalOpen(),
        notes: JSON.stringify({ loading, first, counted, scope, afterEscape }),
      };
    },
  });

  cases.push({
    id: 'chart_make_window_rows_follow_the_link_rule_and_the_panel_keeps_its_settings_when_the_rows_change',
    description: 'Sur une autre table que celle de la page, les lignes liées à la ligne affichée sont choisies d\'office quand une règle de liaison existe (client 1 : deux ventes), « Toute la table » donne les cinq ; chaque choix fait relire les lignes de la table au panneau (le widget les lui donne par `charger`) sans perdre sa forme ni ses réglages ; la case choisie d\'une table est retenue quand on y revient ; sans règle de liaison, « Lignes liées » se choisit quand même et la fenêtre dit que la liaison se règle à la validation ; sur une table sans ligne, « Ajouter » est grisé et rien n\'est dessiné',
    run: async (h) => {
      await seed(h);
      await setDoc(h, '<p>Avant</p>');
      await placeCursorAtEnd();
      const reads = [];
      const real = ChartHostSource.sourceOf;
      ChartHostSource.sourceOf = async function (request) { const result = await real.apply(this, arguments); reads.push([request.scope, request.table, result.source.lignes.length]); return result; };
      let sales; let whole; let linked; let other; let back;
      try {
        await openWindow();
        await pickTable(SALES);
        sales = { rows: { linked: rowsInput('linked').checked, all: rowsInput('all').checked, off: rowsInput('linked').disabled }, note: note(), ink: canvasInk(previewCanvas()), reads: reads.slice() };
        await pickForme('pie');
        await pickRows('all');
        whole = { rows: { linked: rowsInput('linked').checked, all: rowsInput('all').checked }, forme: checkedForme(), table: tableSelect().value, dimension: field('dimension').value, measure: field('measure').value, ink: canvasInk(previewCanvas()), reads: reads.slice(), note: note() };
        await pickRows('linked');
        linked = { rows: { linked: rowsInput('linked').checked }, forme: checkedForme(), table: tableSelect().value, reads: reads.slice(), note: note() };
        await pickRows('all');   // le dernier choix sur cette table : celui qu'elle retrouve au retour
        await pickTable(EMPTY);
        other = { rows: { linked: rowsInput('linked').checked, all: rowsInput('all').checked }, note: note(), message: text('#pp-chartmake-modal .gr-message'), addOff: primary().disabled, ink: canvasInk(previewCanvas()) };
        await pickRows('linked');
        other.afterLinked = { rows: { linked: rowsInput('linked').checked }, table: tableSelect().value, note: note() };
        await pickTable(SALES);
        back = { rows: { linked: rowsInput('linked').checked, all: rowsInput('all').checked }, note: note() };
      } finally {
        ChartHostSource.sourceOf = real;
        await closeWindowIfOpen();
      }
      return {
        pass: sales.rows.linked && !sales.rows.all && !sales.rows.off && sales.note === '' && sales.ink > 500 && same(sales.reads.slice(-1), [['linked', SALES, 2]])
          && whole.rows.all && !whole.rows.linked && whole.forme === 'pie' && whole.table === SALES && whole.dimension === 'Mois' && whole.measure === 'Montant' && whole.ink > 500 && same(whole.reads.slice(-1), [['all', SALES, 5]]) && whole.note === ''
          && linked.rows.linked && linked.forme === 'pie' && linked.table === SALES && same(linked.reads.slice(-1), [['linked', SALES, 2]]) && linked.note === ''
          && other.rows.all && !other.rows.linked && other.addOff === true && other.message === 'Cette table n\'a aucune ligne.'
          && other.afterLinked.rows.linked && other.afterLinked.table === EMPTY && other.afterLinked.note === 'La liaison avec « GfVide » se règle à la validation ; en attendant, l’aperçu montre toute la table.'
          && back.rows.all && !back.rows.linked && back.note === '',
        notes: JSON.stringify({ sales, whole, linked, other, back }),
      };
    },
  });

  cases.push({
    id: 'chart_make_window_says_why_the_linked_rows_could_not_be_used_and_shows_the_whole_table_instead',
    description: 'Quand le lot « Lignes liées » ne peut pas servir, le panneau reçoit toute la table et la fenêtre le dit sous son titre : aucune ligne n\'est sélectionnée dans Grist (« Aucune ligne n’est sélectionnée… »), aucune ligne de la table n\'est liée à celle qui l\'est (« Aucune ligne de « GfVentes » n’est liée… »), les lignes liées ne se lisent pas (« Les lignes liées n’ont pas pu être lues… ») ; l\'aperçu est tracé dans les trois cas, et la note s\'efface avec le choix de « Toute la table »',
    run: async (h) => {
      await seed(h);
      await setDoc(h, '<p>Avant</p>');
      await placeCursorAtEnd();
      const out = {};
      const realRecord = GristAPI.getCurrentRecord;
      const realRows = ChartHostSource.sourceOf;
      const warn = console.warn;
      console.warn = () => {};
      try {
        GristAPI.getCurrentRecord = () => null;
        await openWindow();
        await pickTable(SALES);
        out.noRecord = { note: note(), linked: rowsInput('linked').checked, ink: canvasInk(previewCanvas()) };
        await pickRows('all');
        out.cleared = { note: note(), all: rowsInput('all').checked };
        await closeWindowIfOpen();
        GristAPI.getCurrentRecord = () => Object.assign({}, NO_SALE);
        await openWindow();
        await pickTable(SALES);
        out.noRows = { note: note(), linked: rowsInput('linked').checked, ink: canvasInk(previewCanvas()) };
        await closeWindowIfOpen();
        GristAPI.getCurrentRecord = realRecord;
        let failOnce = true;
        ChartHostSource.sourceOf = function (request) {
          if (request.scope === 'linked' && failOnce) { failOnce = false; return Promise.reject(new Error('liaison cassée')); }
          return realRows.apply(this, arguments);
        };
        await openWindow();
        await pickTable(SALES);
        out.unresolved = { note: note(), linked: rowsInput('linked').checked, ink: canvasInk(previewCanvas()) };
      } finally {
        console.warn = warn;
        GristAPI.getCurrentRecord = realRecord;
        ChartHostSource.sourceOf = realRows;
        await closeWindowIfOpen();
      }
      return {
        pass: out.noRecord.note === 'Aucune ligne n’est sélectionnée dans Grist : l’aperçu montre toute la table.' && out.noRecord.linked && out.noRecord.ink > 500 && out.cleared.note === '' && out.cleared.all
          && out.noRows.note === 'Aucune ligne de « GfVentes » n’est liée à la ligne sélectionnée : l’aperçu montre toute la table.' && out.noRows.linked && out.noRows.ink > 500
          && out.unresolved.note === 'Les lignes liées n’ont pas pu être lues : l’aperçu montre toute la table.' && out.unresolved.linked && out.unresolved.ink > 500,
        notes: JSON.stringify(out),
      };
    },
  });

  cases.push({
    id: 'chart_make_insert_makes_a_node_with_its_definition_and_no_image_of_the_default_size_and_one_undo_removes_it',
    description: 'Ajouter pose, à la place du curseur, une image de 480 x 300 px sans `src` : le nœud porte la définition du module (`data-chart-spec`, lisible, celle que le panneau a écrite), les lignes (`data-chart-scope`) et le nom (« Barres · GfVentes »), pas de numéro de section ; le modèle ne contient aucune image ; un seul Annuler le retire, Rétablir le rend ; le curseur revient dans l\'éditeur et la fenêtre est fermée',
    run: async (h) => {
      await seed(h);
      await setDoc(h, '<p>Avant</p>');
      await placeCursorAtEnd();
      await openWindow();
      await pickTable(SALES);
      await confirm();
      const node = madeNodes()[0];
      const attrs = madeAttrs();
      const specText = node && node.getAttribute('data-chart-spec');
      const written = specText && JSON.parse(specText);
      const focused = document.activeElement && document.activeElement.closest('.tiptap') !== null;
      const html = Editor.getHTML();
      await h.clickButton('v2-btn-undo');
      await sleep(150);
      const afterUndo = madeNodes().length;
      await h.clickButton('v2-btn-redo');
      await sleep(150);
      return {
        pass: !!node && !node.hasAttribute('src') && !node.hasAttribute('data-chart-section') && canon(written) === canon(def()) && node.getAttribute('data-chart-scope') === 'linked'
          && node.getAttribute('data-chart-name') === 'Barres · GfVentes' && node.style.width === '480px' && node.style.height === '300px' && attrs.src === null && !attrs.chartSection && attrs.alt === 'Graphique : Barres · GfVentes'
          && !html.includes('data:image/png') && focused && afterUndo === 0 && madeNodes().length === 1 && !modalOpen(),
        notes: JSON.stringify({ node: node && node.outerHTML.slice(0, 320), focused, afterUndo }),
      };
    },
  });

  cases.push({
    id: 'chart_make_each_of_the_nine_shapes_is_added_with_its_definition_and_drawn_in_its_frame',
    description: 'Chacune des neuf formes du panneau (barres, courbe, secteurs, nuage, barres + courbe, entonnoir, cascade, histogramme, radar) se pose sur la table des ventes : le nœud garde la définition du module de cette forme (`v: 2`, sa table, son nom « Forme · GfVentes »), sans image, et le cadre de l\'éditeur la dessine : une image PNG de 480 x 300 (1 440 x 900) qui a de l\'encre',
    run: async (h) => {
      await seed(h);
      const out = [];
      for (const type of ['bar', 'line', 'pie', 'scatter', 'combo', 'funnel', 'waterfall', 'histogram', 'radar']) {
        await setDoc(h, '<p>Avant</p>');
        await placeCursorAtEnd();
        await openWindow();
        await pickTable(SALES);
        await pickForme(type);
        const chosen = checkedForme();
        await confirm();
        const attrs = madeAttrs();
        const written = attrs && JSON.parse(attrs.chartSpec);
        const drawn = await waitFor(() => drawnSrc() !== '', 15000);
        const picture = drawn ? await pixelsOf(drawnSrc()) : null;
        out.push({ type, chosen, written: written && [written.v, written.type, written.table], name: attrs && attrs.chartName, noSrc: !!attrs && attrs.src === null && !attrs.chartSection, drawn, size: picture && [picture.width, picture.height], ink: picture ? inkOf(picture) : 0 });
      }
      const NAMES = { bar: 'Barres', line: 'Courbe', pie: 'Secteurs', scatter: 'Nuage de points', combo: 'Barres + courbe', funnel: 'Entonnoir', waterfall: 'Cascade', histogram: 'Histogramme', radar: 'Radar' };
      return {
        pass: out.length === 9 && out.every(o => o.chosen === o.type && same(o.written, [2, o.type, SALES]) && o.name === NAMES[o.type] + ' · ' + SALES && o.noSrc && o.drawn && same(o.size, [1440, 900]) && o.ink > 2500),
        notes: JSON.stringify(out),
      };
    },
  });

  cases.push({
    id: 'chart_make_editor_draws_the_chart_in_its_frame_at_the_size_set_and_the_model_stays_without_image',
    description: 'Dans l\'éditeur, le dessin prend la place du cadre dès qu\'il est prêt : l\'image PNG que le module trace pour la ligne affichée (300 x 180 px : 900 x 540), aux proportions réglées, avec des barres bleues, identique à celle de la Lecture ; le modèle ne gagne ni `src` ni image ; un graphique sans valeur à tracer (client sans vente) garde son cadre',
    run: async (h) => {
      await seed(h);
      const definition = def();
      const style = 'width: 300px; height: 180px';
      await setDoc(h, '<p>Avant</p><p>' + madeHtml(definition, 'linked', undefined, style) + '</p>');
      const ready = await waitFor(() => drawnSrc() !== '', 12000);
      const view = frameView();
      const rect = view.getBoundingClientRect();
      const src = drawnSrc();
      const picture = ready ? await pixelsOf(src) : { width: 0, height: 0, data: [] };
      const html = Editor.getHTML();
      const reader = document.getElementById('reader-container');
      reader.style.display = 'block';
      await ReaderMode.render('<p>Avant</p><p>' + madeHtml(definition, 'linked', undefined, style) + '</p>', PAGE_TABLE, recordOf(1), NO_HF);
      const readerSrc = (reader.querySelector('.reader-content img') || { getAttribute: () => '' }).getAttribute('src');
      reader.style.display = 'none';
      return {
        pass: ready && src.startsWith('data:image/png;base64,') && picture.width === 900 && picture.height === 540 && inkOf(picture) > 3000 && nearOf(picture, BAR_BLUE, 14) > 1500 && rect.width >= 299.5 && rect.width <= 300.5 && rect.height >= 179.5 && rect.height <= 180.5
          && frameImg().style.aspectRatio === '300 / 180' && madeAttrs().src === null && madeNodes().every(n => !n.hasAttribute('src')) && !html.includes('data:image/png') && src === readerSrc,
        notes: JSON.stringify({ ready, rect: [rect.width, rect.height], picture: [picture.width, picture.height, inkOf(picture), nearOf(picture, BAR_BLUE, 14)], sameAsReader: src === readerSrc }),
      };
    },
  });

  cases.push({
    id: 'chart_make_row_reads_edit_when_a_made_chart_is_selected_and_editing_keeps_size_place_and_wrapping_in_one_undo',
    description: 'La ligne devient « Modifier le graphique… » (et son nom accessible) quand un graphique créé est sélectionné, pas pour une image ordinaire, et « Graphique de la page… » garde son nom ; la fenêtre s\'ouvre sur « Modifier le graphique » avec ses réglages (forme, table, catégories, mesure, empilé, « Toute la table ») et « Enregistrer » ; changer de forme et enregistrer garde la taille, la place, le calque, l\'habillage et les lignes du graphique, en UN seul Annuler qui rend l\'ancienne définition',
    run: async (h) => {
      await seed(h);
      const definition = def({ seriesColumn: 'Famille', stacked: true });   // « Empiler les séries » ne se montre que pour des barres à séries
      await setDoc(h, '<p>Avant</p><p><img class="editor-image" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="Image" style="width: 40px"></p><p>' + madeHtml(definition, 'all', undefined, 'width: 300px; height: 180px') + '</p>');
      let plain;
      EditorCore.getEditor().state.doc.descendants((node, pos) => { if (node.type.name === 'editorImage' && !node.attrs.chartSpec && plain === undefined) plain = pos; });
      EditorCore.getEditor().commands.setNodeSelection(plain);
      await sleep(150);
      const onPlain = { label: row().textContent.trim(), active: row().classList.contains('is-active') };
      await selectMade();
      const onMade = { label: row().textContent.trim(), aria: row().getAttribute('aria-label'), active: row().classList.contains('is-active'), page: pageRow().textContent.trim() };
      await openWindow();
      const opened = { title: text('#pp-chartmake-title'), save: primary().textContent, forme: checkedForme(), table: tableSelect().value, dimension: field('dimension').value, measure: field('measure').value, all: rowsInput('all').checked, stacked: field('stacked').checked, enabled: !primary().disabled, note: note() };
      await pickForme('line');
      await confirm();
      const after = madeAttrs();
      const written = JSON.parse(after.chartSpec);
      const nodes = madeNodes();
      await h.clickButton('v2-btn-undo');
      await sleep(150);
      const undone = madeAttrs();
      const back = JSON.parse(undone.chartSpec);
      return {
        pass: onPlain.label === 'Créer un graphique…' && !onPlain.active && onMade.label === 'Modifier le graphique…' && onMade.aria === 'Modifier le graphique' && onMade.active && onMade.page === 'Graphique de la page…'
          && opened.title === 'Modifier le graphique' && opened.save === 'Enregistrer' && opened.forme === 'bar' && opened.table === SALES && opened.dimension === 'Mois' && opened.measure === 'Montant' && opened.all && opened.stacked && opened.enabled && opened.note === ''
          && nodes.length === 1 && written.v === 2 && written.type === 'line' && written.table === SALES && after.chartScope === 'all' && after.chartName === 'Courbe · GfVentes' && after.width === '300px' && after.height === '180px' && after.layer === 'normal' && after.wrap === 'inline'
          && back.type === 'bar' && back.stacked === true && back.seriesColumn === 'Famille' && back.dimension === 'Mois' && madeNodes().length === 1,
        notes: JSON.stringify({ onPlain, onMade, opened, after: after && { spec: after.chartSpec, scope: after.chartScope, name: after.chartName, w: after.width, h: after.height }, undone: undone && undone.chartSpec }),
      };
    },
  });

  cases.push({
    id: 'chart_make_window_reopens_a_chart_of_the_old_format_with_a_sentence_and_saving_replaces_it_where_it_stands',
    description: 'Un graphique de l\'ancien format du widget (`v: 1`) ne se reprend pas : son cadre est grisé avec la phrase qui le dit (« … d\'un ancien format, que le widget ne lit plus »), la fenêtre s\'ouvre sur « Modifier le graphique » avec cette phrase et « Les réglages ci-dessous le remplaceront. », le panneau est vide de réglages (la table de la page) ; choisir une table et ajouter remplace le nœud là où il est (une seule image, sa taille, son habillage), avec une définition de la version 2 ; rien n\'est lu de l\'ancien format',
    run: async (h) => {
      await seed(h);
      const old = '{"v":1,"kind":"bar","table":"GfVentes","label":"Mois","values":["Montant"]}';
      await setDoc(h, '<p>Avant</p><p>' + madeHtml(old, 'all', 'Ancien', 'width: 300px; height: 180px') + '</p>');
      await sleep(1500);
      const frame = frameView();
      const frameState = { off: frame.classList.contains('editor-image-chart-off'), title: frame.title, drawn: frame.classList.contains('editor-image-chart-drawn') };
      await selectMade();
      const onMade = row().textContent.trim();
      await openWindow();
      const opened = { title: text('#pp-chartmake-title'), note: note(), table: tableSelect().value, add: primary().textContent, forme: checkedForme() };
      await pickTable(SALES);
      await confirm();
      const after = madeAttrs();
      const written = after && JSON.parse(after.chartSpec);
      return {
        pass: frameState.off && frameState.title === 'Ce graphique est d’un ancien format, que le widget ne lit plus.' && !frameState.drawn && onMade === 'Modifier le graphique…'
          && opened.title === 'Modifier le graphique' && opened.note === 'Ce graphique est d’un ancien format, que le widget ne lit plus. Les réglages ci-dessous le remplaceront.' && opened.table === PAGE_TABLE && opened.add === 'Ajouter' && opened.forme === 'bar'
          && madeNodes().length === 1 && !!written && written.v === 2 && written.table === SALES && after.width === '300px' && after.height === '180px' && after.chartName === 'Barres · GfVentes' && !JSON.stringify(written).includes('kind') && !modalOpen(),
        notes: JSON.stringify({ frameState, onMade, opened, written }),
      };
    },
  });

  cases.push({
    id: 'chart_make_window_reopens_a_chart_whose_table_is_gone_with_a_sentence_and_does_not_offer_the_missing_table',
    description: 'Un graphique dont la table n\'existe plus : son cadre est grisé avec la phrase « La table « … » n’existe pas dans ce document. » ; la fenêtre s\'ouvre sur « Modifier le graphique », dit « La table ou une colonne de ce graphique n’existe plus. Choisissez-les à nouveau. » et le panneau propose les tables qui existent (jamais celle qui a disparu)',
    run: async (h) => {
      await seed(h);
      await setDoc(h, '<p>Avant</p><p>' + madeHtml(def({ table: 'Nulle part' }), 'all', 'Disparu', 'width: 300px; height: 180px') + '</p>');
      await sleep(1500);
      const frame = frameView();
      const frameState = { off: frame.classList.contains('editor-image-chart-off'), title: frame.title };
      await selectMade();
      await openWindow({ settle: false });
      await sleep(600);
      const opened = { title: text('#pp-chartmake-title'), note: note(), tables: Array.from(tableSelect().options).map(o => o.value), table: tableSelect().value };
      await closeWindowIfOpen();
      return {
        pass: frameState.off && frameState.title === 'La table « Nulle part » n’existe pas dans ce document.' && opened.title === 'Modifier le graphique'
          && opened.note === 'La table ou une colonne de ce graphique n’existe plus. Choisissez-les à nouveau.' && !opened.tables.includes('Nulle part') && opened.tables.includes(SALES) && opened.tables.includes(opened.table) && madeNodes().length === 1 && !modalOpen(),
        notes: JSON.stringify({ frameState, opened }),
      };
    },
  });

  cases.push({
    id: 'chart_make_window_says_so_and_offers_a_close_button_when_the_module_does_not_load',
    description: 'Le module qui ne se charge pas (hors ligne) : la fenêtre le dit (« Le module qui dessine les graphiques n’a pas pu se charger. Vérifiez la connexion. ») avec un bouton « Fermer » qui la ferme, sans panneau et sans exception ; l\'ouverture suivante, module revenu, monte le panneau',
    run: async (h) => {
      await seed(h);
      await setDoc(h, '<p>Avant</p>');
      await placeCursorAtEnd();
      const real = ChartModule.loadPanel;
      const errors = [];
      const onError = e => errors.push(e.message || String(e));
      window.addEventListener('error', onError);
      const warn = console.warn;
      console.warn = () => {};
      let failed;
      try {
        ChartModule.loadPanel = () => Promise.reject(new Error('hors ligne'));
        row().click();
        await waitFor(() => !!q('.pp-chart-error'), 6000);
        failed = { message: text('#pp-chartmake-modal .pp-chart-error'), role: (q('.pp-chart-error') || {}).getAttribute && q('.pp-chart-error').getAttribute('role'), panel: !!q('.gr-panneau'), close: (q('.var-modal-primary') || {}).textContent };
        q('.var-modal-primary').click();
        await sleep(200);
        failed.closed = !modalOpen();
      } finally {
        console.warn = warn;
        ChartModule.loadPanel = real;
        window.removeEventListener('error', onError);
      }
      await openWindow();
      const again = { panel: !!q('.gr-panneau'), error: !!q('.pp-chart-error') };
      await closeWindowIfOpen();
      return {
        pass: failed.message === 'Le module qui dessine les graphiques n’a pas pu se charger. Vérifiez la connexion.' && failed.role === 'alert' && failed.panel === false && failed.close === 'Fermer' && failed.closed === true && again.panel && !again.error && errors.length === 0,
        notes: JSON.stringify({ failed, again, errors }),
      };
    },
  });

  cases.push({
    id: 'chart_make_node_attributes_survive_the_html_round_trip_and_two_charts_are_never_merged_or_given_an_image',
    description: 'La définition (`data-chart-spec`), les lignes et le nom survivent à l\'enregistrement du modèle et à sa relecture, sans jamais recevoir de src ; deux graphiques côte à côte restent deux nœuds (même s\'ils diffèrent d\'une colonne) ; un graphique créé et un graphique de la page voisins aussi ; une image ordinaire à côté n\'est pas prise pour un graphique',
    run: async (h) => {
      const a = def();
      const b = def({ measures: [{ column: 'Montant', aggFn: 'sum' }, { column: 'Cout', aggFn: 'sum' }] });
      await setDoc(h, '<p>' + madeHtml(a, 'linked') + madeHtml(b, 'all', 'Deux colonnes') + '</p><p><img class="editor-image" alt="Graphique" style="width: 480px; height: 300px" data-chart-section="101" data-chart-scope="all" data-chart-name="Page"></p><p><img class="editor-image" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="Image" style="width: 40px"></p>');
      const html = Editor.getHTML();
      const nodes = madeNodes();
      Editor.setHTML(html);
      await sleep(150);
      const again = madeNodes();
      const view = tiptap().querySelectorAll('.editor-image-view');
      return {
        pass: nodes.length === 2 && again.length === 2 && same(again.map(n => [canon(JSON.parse(n.getAttribute('data-chart-spec'))), n.getAttribute('data-chart-scope'), n.getAttribute('data-chart-name')]), [[canon(a), 'linked', 'Barres · GfVentes'], [canon(b), 'all', 'Deux colonnes']])
          && again.every(n => !n.hasAttribute('src')) && parse(html).querySelectorAll('img').length === 4 && view.length === 4 && !html.includes('data:image/png') && parse(html).querySelectorAll('img[data-chart-section]').length === 1,
        notes: JSON.stringify({ nodes: nodes.length, again: again.map(n => n.outerHTML.slice(0, 260)) }),
      };
    },
  });

  cases.push({
    id: 'chart_make_unreadable_definition_keeps_the_frame_greyed_with_its_sentence_without_image_and_without_error_and_the_reader_leaves_a_note',
    description: 'Un nœud dont la définition est illisible (texte cassé), de l\'ancien format, d\'une version à venir, d\'une forme que le module ne dessine pas ou dont la table n\'existe plus garde son cadre dans l\'éditeur, grisé, avec la phrase qui dit pourquoi, sans dessin ni exception ; la Lecture n\'a pas d\'image et laisse la note « [Graphique indisponible] » dans la langue de l\'interface ; le modèle garde la définition telle quelle (une autre version du widget la lira)',
    run: async (h) => {
      await seed(h);
      const raw = spec => '<img class="editor-image" alt="Graphique" style="width: 480px; height: 300px" data-layer="normal" data-wrap="inline" data-chart-spec="' + spec + '" data-chart-scope="all" data-chart-name="Essai">';
      const errors = [];
      const onError = e => errors.push(e.message || String(e));
      window.addEventListener('error', onError);
      try {
        await setDoc(h, '<p>Avant</p><p>' + raw('{bad') + '</p><p>' + raw(specAttr({ v: 1, kind: 'bar', table: SALES, label: 'Mois', values: ['Montant'] })) + '</p><p>' + raw(specAttr(def({ v: 3 }))) + '</p><p>' + raw(specAttr(def({ type: 'treemap' }))) + '</p><p>' + raw(specAttr(def({ table: 'Nulle part' }))) + '</p>');
        await sleep(3000);
        const frames = Array.from(tiptap().querySelectorAll('.editor-image-view.editor-image-chart-placeholder'));
        const drawn = frames.filter(f => f.classList.contains('editor-image-chart-drawn')).length;
        const titles = frames.map(f => (f.classList.contains('editor-image-chart-off') ? f.title : '-'));
        const html = Editor.getHTML();
        const reader = document.getElementById('reader-container');
        reader.style.display = 'block';
        await ReaderMode.render(html, PAGE_TABLE, recordOf(1), NO_HF);
        const content = reader.querySelector('.reader-content');
        const images = content.querySelectorAll('img').length;
        const notes = content.textContent;
        reader.style.display = 'none';
        return {
          pass: frames.length === 5 && drawn === 0 && html.includes('data-chart-spec="{bad"') && html.includes('&quot;kind&quot;:&quot;bar&quot;') && html.includes('&quot;type&quot;:&quot;treemap&quot;') && madeNodes().length === 5 && images === 0 && (notes.match(/\[Graphique indisponible\]/g) || []).length === 5
            && titles[0] === 'Les réglages de ce graphique sont incomplets ou invalides.' && titles[1] === 'Ce graphique est d’un ancien format, que le widget ne lit plus.' && titles[2] === 'Ce graphique a été créé avec une version plus récente du widget.'
            && titles[3] === 'Cette forme de graphique n’est pas encore dessinée.' && titles[4] === 'La table « Nulle part » n’existe pas dans ce document.' && errors.length === 0,
          notes: JSON.stringify({ frames: frames.length, drawn, titles, images, errors, text: notes.slice(0, 200) }),
        };
      } finally {
        window.removeEventListener('error', onError);
      }
    },
  });

  cases.push({
    id: 'chart_make_window_does_not_open_when_the_editor_is_read_only',
    description: 'Dans un éditeur en lecture seule la fenêtre ne s\'ouvre pas (ChartEntry.openMake rend faux) ; elle s\'ouvre dès que l\'éditeur est modifiable',
    run: async (h) => {
      await seed(h);
      await setDoc(h, '<p>Texte</p>');
      const ed = EditorCore.getEditor();
      ed.setEditable(false);
      let opened;
      try { opened = await ChartEntry.openMake(); await sleep(150); } finally { ed.setEditable(true); }
      const shown = modalOpen();
      await closeWindowIfOpen();
      const normal = await ChartEntry.openMake();
      await waitFor(() => modalOpen() && !!q('.gr-panneau'), 25000);
      const shownAfter = modalOpen();
      await closeWindowIfOpen();
      return { pass: opened === false && !shown && normal !== false && shownAfter && !modalOpen(), notes: JSON.stringify({ opened, shown, normal, shownAfter }) };
    },
  });

  cases.push({
    id: 'chart_make_window_and_row_follow_the_interface_language',
    lang: 'en',
    description: 'Page qui démarre en anglais : la ligne du menu, la fenêtre (création puis modification, les formes, le lot de lignes, les notes, les boutons) et les noms des graphiques sont en anglais, le panneau du kit aussi (le français est vérifié par les cas plus haut) ; la phrase d\'un graphique de l\'ancien format et celle d\'une table disparue sont en anglais',
    run: async (h) => {
      await seed(h);
      await setDoc(h, '<p>Avant</p><p>' + madeHtml(def()) + '</p>');
      await placeCursorAtEnd();
      const en = {};
      try {
        en.row = row().textContent.trim();
        en.aria = row().getAttribute('aria-label');
        await openWindow();
        Object.assign(en, {
          title: text('#pp-chartmake-title'), formes: qa('.gr-forme').map(b => b.textContent.trim()), rowsLabel: text('#pp-chartmake-rows-label'), linked: rowsInput('linked').closest('label').textContent.trim(), linkedTitle: rowsInput('linked').closest('label').title,
          all: rowsInput('all').closest('label').textContent.trim(), cancel: cancel().textContent, add: primary().textContent, dimension: (q('label[for="' + field('dimension').id + '"]') || {}).textContent,
        });
        await pickTable(SALES);
        en.rowsLinkedTitle = rowsInput('linked').closest('label').title;
        await confirm();
        en.name = madeNodes().map(n => n.getAttribute('data-chart-name'));
        en.alt = madeNodes().map(n => n.getAttribute('alt'));
        EditorCore.getEditor().commands.setNodeSelection(madePos());
        await sleep(160);
        en.rowEdit = row().textContent.trim();
        en.ariaEdit = row().getAttribute('aria-label');
        await openWindow();
        en.titleEdit = text('#pp-chartmake-title');
        en.save = primary().textContent;
        await closeWindowIfOpen();
        // L'ancien format et la table disparue.
        await setDoc(h, '<p>Avant</p><p>' + madeHtml('{"v":1,"kind":"bar","table":"GfVentes","label":"Mois","values":["Montant"]}', 'all') + '</p>');
        await selectMade();
        await openWindow();
        en.old = note();
        await closeWindowIfOpen();
        await setDoc(h, '<p>Avant</p><p>' + madeHtml(def({ table: 'Nulle part' }), 'all') + '</p>');
        await selectMade();
        await openWindow({ settle: false });
        await sleep(600);
        en.gone = note();
        await closeWindowIfOpen();
      } finally {
        await closeWindowIfOpen();
      }
      return {
        pass: I18n.getLang() === 'en' && en.row === 'Create a chart…' && en.aria === 'Create a chart' && en.title === 'Create a chart' && same(en.formes, ['Bars', 'Line or area', 'Pie or donut', 'Scatter or bubbles', 'Bars + line', 'Funnel', 'Waterfall', 'Histogram', 'Radar'])
          && en.rowsLabel === 'Rows to plot' && en.linked === 'Linked rows' && en.linkedTitle === 'Unavailable on the page’s table.' && en.all === 'Whole table' && en.cancel === 'Cancel' && en.add === 'Add' && en.dimension === 'Categories *'
          && same(en.name, ['Bars · GfVentes', 'Bars · GfVentes']) && en.alt[1] === 'Chart: Bars · GfVentes' && en.rowEdit === 'Edit chart…' && en.ariaEdit === 'Edit the chart' && en.titleEdit === 'Edit the chart' && en.save === 'Save'
          && en.old === 'This chart is in an old format that the widget no longer reads. The settings below will replace it.' && en.gone === 'This chart’s table or one of its columns no longer exists. Choose them again.',
        notes: JSON.stringify({ en }),
      };
    },
  });

  // === 4) Les rendus : Lecture, PDF, Word ======================================================================================================================
  async function renderReader(html, record) {
    const reader = document.getElementById('reader-container');
    reader.style.display = 'block';
    await ReaderMode.render(html, PAGE_TABLE, record || GristAPI.getCurrentRecord(), NO_HF);
    return reader.querySelector('.reader-content');
  }
  async function previewOf(html, record) {
    const box = document.createElement('div');
    box.innerHTML = await ReaderMode.preview(html, PAGE_TABLE, record || GristAPI.getCurrentRecord());
    return box;
  }
  const docOf = (...blocks) => '<p>Avant</p>' + blocks.map(b => '<p>' + b + '</p>').join('') + '<p>Après</p>';

  cases.push({
    id: 'chart_make_reader_draws_the_chart_of_the_displayed_row_as_a_png_of_the_size_set_in_the_editor_and_the_exports_preview_too',
    description: 'Lecture : le graphique créé est une image PNG tracée pour la ligne affichée (client 1, 2 puis 3 : trois images différentes), à la taille réglée dans l\'éditeur (480 x 300 px, image de 1 440 x 900) ; « toute la table » donne la même image pour toutes les lignes ; l\'aperçu des exports (ReaderMode.preview) contient le même PNG, et rien pour une ligne sans vente',
    run: async (h) => {
      await seed(h);
      const linked = docOf(madeHtml(def(), 'linked'));
      const all = docOf(madeHtml(def(), 'all'));
      const srcFor = async (html, id) => { const content = await renderReader(html, recordOf(id)); const img = content.querySelector('img'); return img ? { src: img.getAttribute('src'), width: img.style.width, height: img.style.height, ratio: img.style.aspectRatio, count: content.querySelectorAll('img').length } : null; };
      const one = await srcFor(linked, 1);
      const two = await srcFor(linked, 2);
      const three = await srcFor(linked, 3);
      const allOne = await srcFor(all, 1);
      const allTwo = await srcFor(all, 2);
      const picture = one && await pixelsOf(one.src);
      const preview = (await previewOf(linked, recordOf(1))).querySelector('img');
      const none = (await previewOf(linked, NO_SALE)).querySelectorAll('img').length;
      document.getElementById('reader-container').style.display = 'none';
      return {
        pass: !!one && !!two && !!three && one.src.startsWith('data:image/png;base64,') && picture.width === 1440 && picture.height === 900 && one.width === '480px' && one.height === '' && one.ratio === '480 / 300' && one.count === 1
          && one.src !== two.src && two.src !== three.src && one.src !== three.src && allOne.src === allTwo.src && allOne.src !== one.src && !madeNodes().length && !!preview && preview.getAttribute('src') === one.src && none === 0,
        notes: JSON.stringify({ one: one && { w: one.width, h: one.height, r: one.ratio }, picture: picture && [picture.width, picture.height], differs: [one && two && one.src !== two.src, two && three && two.src !== three.src], all: allOne && allTwo && allOne.src === allTwo.src, preview: !!preview && preview.getAttribute('src') === one.src, none }),
      };
    },
  });

  async function pdfCanvas(base64) {
    await TestHelpers.ensurePdfJsLoaded();
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const pdf = await window.pdfjsLib.getDocument({ data: bytes }).promise;
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvasContext: canvas.getContext('2d', { willReadFrequently: true }), viewport }).promise;
    return { canvas, data: canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height).data };
  }

  cases.push({
    id: 'chart_make_pdf_embeds_the_same_png_as_the_reader_at_the_size_set_and_a_row_without_rows_has_no_image',
    description: 'PDF : le graphique créé est une image PNG de 360 pt de large (480 px) et de 225 pt de haut, la MÊME image que la Lecture pour la ligne ; le PDF rendu par pdf.js contient les barres bleues ; une ligne sans vente n\'a aucune image ; deux clients, deux PDF différents',
    run: async (h) => {
      await seed(h);
      const html = docOf(madeHtml(def(), 'linked'));
      const out = [];
      for (const id of [1, 3]) {
        const result = await h.exportPdfContent(html, null, null, { tableId: PAGE_TABLE, record: recordOf(id) });
        out.push({ images: h.findImages(result.content), result });
      }
      const noRows = await h.exportPdfContent(html, null, null, { tableId: PAGE_TABLE, record: NO_SALE });
      const one = out[0].images[0];
      const reader = (await renderReader(html, recordOf(1))).querySelector('img').getAttribute('src');
      document.getElementById('reader-container').style.display = 'none';
      const rendered = await pdfCanvas(out[0].result.base64);
      let blue = 0;
      for (let i = 0; i < rendered.data.length; i += 4) if (Math.abs(rendered.data[i] - BAR_BLUE[0]) <= 14 && Math.abs(rendered.data[i + 1] - BAR_BLUE[1]) <= 14 && Math.abs(rendered.data[i + 2] - BAR_BLUE[2]) <= 14) blue += 1;
      const srcOf = (entry, result) => (typeof entry.image === 'string' && entry.image.startsWith('data:') ? entry.image : (result.docDefinition.images || {})[entry.image]);
      return {
        pass: out[0].images.length === 1 && out[1].images.length === 1 && !!one && Math.abs(one.width - 360) < 0.6 && (one.height === undefined || Math.abs(one.height - 225) < 0.6) && srcOf(one, out[0].result) === reader && blue > 2500
          && h.findImages(noRows.content).length === 0 && srcOf(out[1].images[0], out[1].result) !== srcOf(one, out[0].result),
        notes: JSON.stringify({ images: out.map(o => o.images.map(i => [i.width, i.height, i.fit])), sameAsReader: !!one && srcOf(one, out[0].result) === reader, blue, noRows: h.findImages(noRows.content).length }),
      };
    },
  });

  async function docxFor(html, record) {
    await ExportCommon.ensureJsZipLoaded();
    await DocxExport.ensureDocxLibLoaded();
    const { blob } = await DocxExport.getDocxBlobForRecord(html, PAGE_TABLE, record, '', null, null);
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const names = Object.keys(zip.files).filter(n => !zip.files[n].dir);
    const document = new DOMParser().parseFromString(await zip.file('word/document.xml').async('string'), 'application/xml');
    return { document, media: names.filter(n => n.startsWith('word/media/')), charts: names.filter(n => /^word\/charts\/chart\d+\.xml$/.test(n)), workbooks: names.filter(n => n.startsWith('word/embeddings/')) };
  }

  cases.push({
    id: 'chart_make_docx_has_the_chart_as_a_native_chart_inline_at_the_size_set_and_a_row_without_rows_has_nothing',
    description: 'Word : le graphique créé est un graphique NATIF de Word (modifiable : un classeur embarqué) dans le flux du texte de 360 x 225 pt, et non l\'image PNG de la Lecture ; une forme que le module ne dit pas en graphique d\'Office (le nuage de points) reste l\'image PNG ; une ligne sans vente n\'a rien (le détail de chaque forme est dans la suite « chartOffice »)',
    run: async (h) => {
      await seed(h);
      const html = docOf(madeHtml(def(), 'linked'));
      const filled = await docxFor(html, recordOf(1));
      const empty = await docxFor(html, NO_SALE);
      const scatter = await docxFor(docOf(madeHtml(def({ type: 'scatter', measureY: 'Cout' }), 'linked')), recordOf(1));
      const drawings = h.docxDrawings(filled.document);
      return {
        pass: filled.charts.length === 1 && filled.workbooks.length === 1 && filled.media.length === 0 && drawings.length === 1 && drawings[0].kind === 'inline' && Math.abs(drawings[0].widthPt - 360) < 0.6 && Math.abs(drawings[0].heightPt - 225) < 0.6
          && empty.charts.length === 0 && empty.media.length === 0 && h.docxDrawings(empty.document).length === 0 && scatter.charts.length === 0 && scatter.media.length === 1,
        notes: JSON.stringify({ drawings: drawings.map(d => [d.kind, d.widthPt, d.heightPt]), charts: filled.charts, workbooks: filled.workbooks, media: filled.media, empty: [empty.charts.length, empty.media.length], scatter: [scatter.charts.length, scatter.media.length] }),
      };
    },
  });

  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.chartMake = cases;
})();
