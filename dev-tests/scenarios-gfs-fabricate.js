// Suite "gfsFabricateCall" - ce que l'appel `fabriquer` de GFS (consigne GFS 123 ; js/gfs-fabricate.js) lit et décide AVANT de rendre quoi que ce soit, et la borne de lecture qui le sert (js/grist-api.js `restrictRows`) :
//  - LA DEMANDE (`GfsFabricate.readCall`) : la forme que GFS donne { de, modele, format, table, lignes, periode?, nom? } est lue sans rien supposer - un champ de plus ne casse rien, les lignes sont des entiers d'au moins 1 (une fois chacun, dans
//    l'ordre demandé), la période, le nom et les valeurs que l'app envoie (`valeurs`, indépendantes des colonnes) ne sont gardés que s'ils sont utilisables ; une forme hors règle est refusée par `GFS_ECHEC` et une phrase en clair, jamais une exception brute ;
//  - UN FICHIER DANS LE FORMAT DU MODÈLE (consigne GFS 130, « Télécharger en ZIP » : `format` docx, xlsx, pptx ou eml) : la demande ne porte que le modèle (son numéro de ligne, en texte), jamais de `table` ni de `lignes` - le kit, s'il les rend, les rend vides -,
//    et reste lue sans rien supposer : la période, le nom et les valeurs (en texte) comme pour un PNG ; les formats que l'app ne fait pas (odt, une autre casse) et une demande sans modèle sont refusés ; un PNG ou un PDF sans table l'est toujours ;
//  - LA TABLE DE PAGE (`GfsFabricate.mainTableOf`) : celle dont une ligne fait un document - la table de la première bulle du texte qui n'est celle d'aucune boucle (Calendrier+ donne des événements pour un modèle dont la page est l'agenda), sinon la table
//    qu'une boucle « par une liste de références » nomme pour sa page, sinon la table de l'appel ;
//  - LA BORNE DE LECTURE (`GristAPI.restrictRows`) : le temps d'un rendu, une table n'a que les lignes demandées (la boucle du modèle ne parcourt pas tous les événements d'un agenda) ; deux bornes ouvertes se recoupent ; une table qu'aucune ne nomme se lit en
//    entier ; la lever remet tout, y compris dans une lecture partagée (`withReadPass`) qui a gardé la table.
(function () {
  const cases = [];
  const add = (id, description, run) => cases.push({ id, description, run });
  const result = bad => ({ pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' });
  // Les mêmes valeurs, quel que soit l'ordre des clés d'un objet (l'ordre d'une liste compte : c'est celui des lignes demandées).
  const canonical = value => JSON.stringify(value, (key, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce((out, k) => { out[k] = v[k]; return out; }, {}) : v));
  const same = (a, b) => canonical(a) === canonical(b);
  const askFor = extra => Object.assign({ de: { app: 'calendrier' }, modele: 'agenda-linkedin-mois', format: 'png', table: 'Calendrier_Events', lignes: [7, 9] }, extra);
  const attempt = (args) => { try { return { call: GfsFabricate.readCall(args) }; } catch (e) { return { error: e }; } };
  const LOOP = JSON.stringify({ repeat: 'item', table: 'Calendrier_Events', filter: { mode: 'all', rules: [{ column: 'Status', operator: '=', value: 'Publié' }] }, sort: { column: 'Start', direction: 'asc' }, empty: 'text', emptyText: 'Aucun événement publié.' });
  const LOOP_VIA = JSON.stringify({ repeat: 'item', table: 'Calendrier_Events', via: { table: 'Calendrier_Macros', column: 'Events' } });
  const bubble = (table, column, extra) => '<span class="var-badge" data-table="' + table + '" data-column="' + column + '" data-key="' + table + '.' + column + '"' + (extra || '') + '></span>';
  const looped = (table, column, loop) => bubble(table, column, ' data-loop="' + loop.replace(/"/g, '&quot;') + '" data-loop-repeat="item"');

  add('fabricate_call_reads_the_contract_shape',
    'La demande de GFS est lue telle quelle : le modèle nettoyé, le format, la table, les lignes dans l\'ordre et une fois chacune, la période et le nom ; ce qui est de plus (`de`, un champ inconnu) ne change rien',
    async () => {
      const bad = [];
      const got = attempt(askFor({ modele: '  agenda-linkedin-mois  ', lignes: [9, 7, 9, 12], periode: { du: '2026-10-01', au: '2026-10-31', libelle: 'Octobre 2026' }, nom: 'Mon agenda', inconnu: { a: 1 } }));
      const want = { modele: 'agenda-linkedin-mois', format: 'png', table: 'Calendrier_Events', lignes: [9, 7, 12], periode: { du: '2026-10-01', au: '2026-10-31', libelle: 'Octobre 2026' }, nom: 'Mon agenda' };
      if (got.error) bad.push('refusée : ' + got.error.message);
      else if (!same(got.call, want)) bad.push('lue ' + JSON.stringify(got.call));
      const pdf = attempt(askFor({ format: 'pdf', modele: '12' }));
      if (!pdf.call || pdf.call.format !== 'pdf' || pdf.call.modele !== '12' || 'periode' in pdf.call || 'nom' in pdf.call) bad.push('PDF sans période ni nom : ' + JSON.stringify(pdf.call || pdf.error && pdf.error.message));
      const empty = attempt(askFor({ lignes: [] }));
      if (!empty.call || !same(empty.call.lignes, [])) bad.push('aucune ligne : ' + JSON.stringify(empty.call || empty.error && empty.error.message));
      const many = attempt(askFor({ lignes: Array.from({ length: 5000 }, (_, i) => i + 1) }));
      if (!many.call || many.call.lignes.length !== 5000) bad.push('5000 lignes : ' + (many.error ? many.error.message : 'lues ' + (many.call && many.call.lignes.length)));
      return result(bad);
    });

  add('fabricate_call_refuses_what_is_not_the_contract_shape',
    'Une demande hors règle est refusée par GFS_ECHEC et une phrase en clair (jamais une exception brute) : pas d\'objet, pas de modèle, format inconnu, lignes qui ne sont pas une liste d\'entiers d\'au moins 1, plus de 5000 lignes',
    async () => {
      const bad = [];
      const refused = [
        ['aucun argument', undefined], ['null', null], ['une liste', []], ['un texte', 'agenda'],
        ['sans modèle', askFor({ modele: undefined })], ['modèle vide', askFor({ modele: '   ' })], ['modèle qui n\'est pas un texte', askFor({ modele: 12 })], ['modèle de plus de 200 caractères', askFor({ modele: 'a'.repeat(201) })],
        ['sans table', askFor({ table: undefined })], ['table vide', askFor({ table: '' })],
        ['format gif', askFor({ format: 'gif' })], ['format en majuscules', askFor({ format: 'PNG' })], ['sans format', askFor({ format: undefined })],
        ['lignes absentes', askFor({ lignes: undefined })], ['lignes en texte', askFor({ lignes: 'abc' })], ['une ligne à 0', askFor({ lignes: [0] })], ['une ligne négative', askFor({ lignes: [-3] })],
        ['une ligne décimale', askFor({ lignes: [1.5] })], ['une ligne en texte', askFor({ lignes: ['2'] })], ['une ligne vide', askFor({ lignes: [null] })], ['5001 lignes', askFor({ lignes: Array.from({ length: 5001 }, (_, i) => i + 1) })],
      ];
      refused.forEach(([what, args]) => {
        const got = attempt(args);
        if (got.call) { bad.push(what + ' : acceptée'); return; }
        const e = got.error;
        if (!e || e.code !== 'GFS_ECHEC') bad.push(what + ' : code ' + (e && e.code));
        else if (typeof e.message !== 'string' || e.message.length < 12 || e.message.length > 300 || /GFS_|undefined|\[object|\{\w+\}|fab\.err/.test(e.message)) bad.push(what + ' : phrase ' + JSON.stringify(e.message));
      });
      return result(bad);
    });

  add('fabricate_call_keeps_the_period_and_the_name_only_when_usable',
    'La période n\'est gardée que si elle porte un libellé (≤ 120 caractères) ; `du` et `au` absents deviennent vides ; un nom vide ou de plus de 120 caractères n\'est pas gardé',
    async () => {
      const bad = [];
      const only = attempt(askFor({ periode: { libelle: 'Octobre 2026' } }));
      if (!only.call || !same(only.call.periode, { du: '', au: '', libelle: 'Octobre 2026' })) bad.push('libellé seul : ' + JSON.stringify(only.call && only.call.periode));
      [['sans libellé', { du: 'a', au: 'b' }], ['libellé vide', { libelle: '  ' }], ['libellé trop long', { libelle: 'x'.repeat(121) }], ['pas un objet', 'Octobre'], ['null', null]].forEach(([what, periode]) => {
        const got = attempt(askFor({ periode }));
        if (!got.call || 'periode' in got.call) bad.push(what + ' : période gardée ' + JSON.stringify(got.call && got.call.periode));
      });
      [['vide', ''], ['blanc', '   '], ['trop long', 'n'.repeat(121)], ['pas un texte', 5]].forEach(([what, nom]) => {
        const got = attempt(askFor({ nom }));
        if (!got.call || 'nom' in got.call) bad.push('nom ' + what + ' : gardé ' + JSON.stringify(got.call && got.call.nom));
      });
      return result(bad);
    });

  add('fabricate_call_keeps_the_values_the_app_sends_and_never_refuses_for_them',
    'Les `valeurs` de l\'appel (une app envoie un objet { nom: valeur } qui ne vient d\'aucune colonne) sont gardées nettoyées - un texte, un nombre ou un booléen ; le reste est laissé ; jamais une demande refusée pour elles ; sans valeur utilisable, l\'appel n\'en porte pas',
    async () => {
      const bad = [];
      const got = attempt(askFor({ periode: { libelle: 'Octobre 2026' }, valeurs: { lieu: '  Paris\n  Nord ', budget: 12000, publie: false, ratio: 0.5, 'équipe': 'Les Frênes' } }));
      if (got.error) bad.push('refusée : ' + got.error.message);
      else if (!same(got.call.valeurs, { lieu: 'Paris Nord', budget: '12000', publie: 'false', ratio: '0.5', 'équipe': 'Les Frênes' })) bad.push('valeurs lues ' + JSON.stringify(got.call.valeurs));
      else if (got.call.periode.libelle !== 'Octobre 2026') bad.push('la période est perdue : ' + JSON.stringify(got.call.periode));
      // Ce qui n'est pas un texte, un nombre ou un booléen est laissé, le reste est gardé : la demande n'est jamais refusée pour une valeur.
      const mixed = attempt(askFor({ valeurs: { bon: 'oui', date: new Date(0), liste: [1, 2], objet: { a: 1 }, rien: null, absent: undefined, nan: NaN, infini: Infinity, trop: 'x'.repeat(2001) } }));
      if (mixed.error) bad.push('valeurs mêlées : refusée ' + mixed.error.message);
      else if (!same(mixed.call.valeurs, { bon: 'oui' })) bad.push('valeurs mêlées : lues ' + JSON.stringify(mixed.call.valeurs));
      // Une valeur vide reste une valeur : la puce écrit alors rien, pas son texte sans l'app.
      const blank = attempt(askFor({ valeurs: { lieu: '' } }));
      if (!blank.call || !same(blank.call.valeurs, { lieu: '' })) bad.push('valeur vide : ' + JSON.stringify(blank.call && blank.call.valeurs));
      // Sans valeur utilisable, ou ce qui n'est pas un objet : l'appel n'a pas de champ `valeurs`, et reste accepté.
      [['absentes', undefined], ['null', null], ['un texte', 'lieu'], ['une liste', [{ lieu: 'Paris' }]], ['un nombre', 5], ['un objet vide', {}], ['aucune utilisable', { a: null, b: [1] }]].forEach(([what, valeurs]) => {
        const none = attempt(askFor({ valeurs }));
        if (!none.call) bad.push('valeurs ' + what + ' : refusée ' + (none.error && none.error.message));
        else if ('valeurs' in none.call) bad.push('valeurs ' + what + ' : gardées ' + JSON.stringify(none.call.valeurs));
      });
      // Ce que l'app envoie ne change rien au reste de la demande.
      const plain = attempt(askFor({}));
      const withValues = attempt(askFor({ valeurs: { lieu: 'Paris' } }));
      const stripped = withValues.call ? Object.assign({}, withValues.call) : null;
      if (stripped) delete stripped.valeurs;
      if (!plain.call || !stripped || !same(plain.call, stripped)) bad.push('le reste de la demande change avec les valeurs : ' + JSON.stringify(stripped) + ' contre ' + JSON.stringify(plain.call));
      return result(bad);
    });

  const fileAsk = extra => Object.assign({ de: { app: 'gfs' }, modele: '12', format: 'docx' }, extra);

  add('fabricate_call_reads_a_file_format_without_table_or_lines',
    'Un fichier dans le format du modèle (docx, xlsx, pptx, eml) se demande avec le seul modèle : ni `table` ni `lignes` (que le kit rend vides, ou qui manquent) ne comptent, la demande est lue avec `file` vrai, une table vide et aucune ligne ; la période, le nom et les valeurs sont gardés comme pour un PNG',
    async () => {
      const bad = [];
      ['docx', 'xlsx', 'pptx', 'eml'].forEach((format) => {
        const raw = attempt(fileAsk({ format }));
        if (!raw.call || !same(raw.call, { modele: '12', table: '', format, lignes: [], file: true })) bad.push(format + ' tel que GFS le donne : ' + JSON.stringify(raw.call || raw.error && raw.error.message));
        // Le kit (`normalizeFabrication`) rend une table vide et une liste vide : même demande.
        const kit = attempt(fileAsk({ format, table: '', lignes: [] }));
        if (!kit.call || !same(kit.call, raw.call)) bad.push(format + ' comme le kit le rend : ' + JSON.stringify(kit.call || kit.error && kit.error.message));
        // Une table et des lignes de trop ne changent rien : elles ne servent pas.
        const extra = attempt(fileAsk({ format, table: 'Calendrier_Events', lignes: [7, 9] }));
        if (!extra.call || !same(extra.call, raw.call)) bad.push(format + ' avec une table et des lignes : ' + JSON.stringify(extra.call || extra.error && extra.error.message));
      });
      const named = attempt(fileAsk({ modele: '  12 ', nom: 'Mon fichier', periode: { du: '2026-10-01', au: '2026-10-31', libelle: 'Octobre 2026' }, valeurs: { lieu: 'Rennes', budget: '12000' } }));
      const want = { modele: '12', table: '', format: 'docx', lignes: [], file: true, nom: 'Mon fichier', periode: { du: '2026-10-01', au: '2026-10-31', libelle: 'Octobre 2026' }, valeurs: { lieu: 'Rennes', budget: '12000' } };
      if (!named.call || !same(named.call, want)) bad.push('nom, période et valeurs en texte : ' + JSON.stringify(named.call || named.error && named.error.message));
      const png = attempt(askFor({}));
      if (!png.call || 'file' in png.call) bad.push('un PNG n\'est pas un fichier dans le format du modèle : ' + JSON.stringify(png.call));
      return result(bad);
    });

  add('fabricate_call_refuses_a_file_without_model_and_png_pdf_without_table',
    'Un fichier dans le format du modèle sans modèle est refusé par GFS_ECHEC et une phrase en clair ; un format que l\'app ne fait pas (odt, une autre casse) aussi ; un PNG ou un PDF sans table ni lignes l\'est toujours (leur forme n\'a pas changé)',
    async () => {
      const bad = [];
      [['sans modèle', fileAsk({ modele: undefined })], ['modèle vide', fileAsk({ modele: '  ' })], ['modèle qui n\'est pas un texte', fileAsk({ modele: 12 })], ['modèle de plus de 200 caractères', fileAsk({ modele: '1'.repeat(201) })],
        ['odt', fileAsk({ format: 'odt' })], ['DOCX en majuscules', fileAsk({ format: 'DOCX' })], ['.docx avec le point', fileAsk({ format: '.docx' })], ['html', fileAsk({ format: 'html' })],
        ['un PNG sans table', fileAsk({ format: 'png' })], ['un PDF sans table', fileAsk({ format: 'pdf', table: '', lignes: [] })], ['un PDF sans lignes', fileAsk({ format: 'pdf', table: 'Calendrier_Events' })]].forEach(([what, args]) => {
        const got = attempt(args);
        if (got.call) { bad.push(what + ' : acceptée'); return; }
        const e = got.error;
        if (!e || e.code !== 'GFS_ECHEC') bad.push(what + ' : code ' + (e && e.code));
        else if (typeof e.message !== 'string' || e.message.length < 12 || e.message.length > 300 || /GFS_|undefined|\[object|\{\w+\}|fab\.err/.test(e.message)) bad.push(what + ' : phrase ' + JSON.stringify(e.message));
      });
      return result(bad);
    });

  add('fabricate_main_table_is_the_first_bubble_outside_every_loop',
    'La table de page d\'un modèle est celle de la première bulle qui n\'est celle d\'aucune boucle (l\'agenda d\'un modèle qui répète ses événements) ; une image de variable compte comme une bulle',
    async () => {
      const bad = [];
      const check = (what, html, fallback, want) => { const got = GfsFabricate.mainTableOf(html, fallback); if (got !== want) bad.push(what + ' : ' + got + ' (attendu ' + want + ')'); };
      const month = '<p>' + bubble('Calendrier_Agendas', 'Name') + '</p><ul><li><p>' + looped('Calendrier_Events', 'Start', LOOP) + '</p><p>' + bubble('Calendrier_Events', 'Title') + '</p></li></ul>';
      check('le mois : l\'agenda, puis la boucle des événements', month, 'Calendrier_Events', 'Calendrier_Agendas');
      const loopFirst = '<ul><li><p>' + looped('Calendrier_Events', 'Start', LOOP) + bubble('Calendrier_Events', 'Title') + '</p></li></ul><p>' + bubble('Calendrier_Macros', 'Name') + '</p>';
      check('la boucle d\'abord, une autre table ensuite : celle-là', loopFirst, 'Calendrier_Events', 'Calendrier_Macros');
      check('une seule table, hors de toute boucle : la table de l\'appel elle-même', '<p>' + bubble('Calendrier_Events', 'Title') + '</p>', 'Calendrier_Agendas', 'Calendrier_Events');
      check('l\'image d\'une variable (QR, logo d\'une table) compte aussi', '<p><img class="editor-image" data-var-table="Calendrier_Macros" data-var-column="Logo" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></p><p>' + looped('Calendrier_Events', 'Start', LOOP) + '</p>', 'Calendrier_Events', 'Calendrier_Macros');
      return result(bad);
    });

  add('fabricate_main_table_falls_back_to_the_list_owner_then_to_the_call',
    'Quand toutes les bulles sont dans des boucles, la table de page est celle qu\'une boucle « par une liste de références » nomme pour sa page ; sans variable, ou avec un texte illisible, la table de l\'appel',
    async () => {
      const bad = [];
      const check = (what, html, fallback, want) => { const got = GfsFabricate.mainTableOf(html, fallback); if (got !== want) bad.push(what + ' : ' + got + ' (attendu ' + want + ')'); };
      check('une boucle par une liste de références : la table qui la porte', '<p>' + looped('Calendrier_Events', 'Title', LOOP_VIA) + '</p>', 'Calendrier_Events', 'Calendrier_Macros');
      check('une boucle ordinaire seule : la table de l\'appel', '<p>' + looped('Calendrier_Events', 'Title', LOOP) + '</p>', 'Calendrier_Agendas', 'Calendrier_Agendas');
      check('aucune variable : la table de l\'appel', '<p>Un texte sans variable</p>', 'Calendrier_Events', 'Calendrier_Events');
      check('un texte vide : la table de l\'appel', '', 'Calendrier_Events', 'Calendrier_Events');
      check('une boucle illisible est laissée de côté (la bulle seule compte)', '<p>' + bubble('Calendrier_Events', 'Title', ' data-loop="pas du json"') + '</p>', 'Calendrier_Agendas', 'Calendrier_Events');
      return result(bad);
    });

  add('grist_restrict_rows_bounds_what_a_render_reads',
    'Le temps d\'un rendu, `fetchTableRows` ne rend d\'une table que les lignes demandées (les autres tables se lisent en entier), deux bornes se recoupent, et la lever remet tout - y compris dans une lecture partagée qui a gardé la table',
    async () => {
      const bad = [];
      const stub = window.__gristStub;
      stub.setVariables('FabRows', { A: 'Text' });
      stub.setRows('FabRows', [{ id: 1, A: 'a' }, { id: 2, A: 'b' }, { id: 3, A: 'c' }, { id: 4, A: 'd' }]);
      stub.setVariables('FabOther', { A: 'Text' });
      stub.setRows('FabOther', [{ id: 1, A: 'x' }, { id: 2, A: 'y' }]);
      const ids = async table => (await GristAPI.fetchTableRows(table)).map(row => row.id);
      if (!same(await ids('FabRows'), [1, 2, 3, 4])) bad.push('sans borne : ' + JSON.stringify(await ids('FabRows')));
      const release = GristAPI.restrictRows({ FabRows: [3, 1] });
      try {
        if (!same(await ids('FabRows'), [1, 3])) bad.push('bornée : ' + JSON.stringify(await ids('FabRows')) + ' (attendu [1,3], dans l\'ordre de la table)');
        if (!same(await ids('FabOther'), [1, 2])) bad.push('une autre table n\'est pas bornée : ' + JSON.stringify(await ids('FabOther')));
        const second = GristAPI.restrictRows({ FabRows: [3, 4] });
        try { if (!same(await ids('FabRows'), [3])) bad.push('deux bornes se recoupent : ' + JSON.stringify(await ids('FabRows'))); } finally { second(); }
        if (!same(await ids('FabRows'), [1, 3])) bad.push('la seconde levée, la première tient : ' + JSON.stringify(await ids('FabRows')));
      } finally { release(); }
      if (!same(await ids('FabRows'), [1, 2, 3, 4])) bad.push('levée : ' + JSON.stringify(await ids('FabRows')));
      release();
      if (!same(await ids('FabRows'), [1, 2, 3, 4])) bad.push('lever deux fois ne change rien : ' + JSON.stringify(await ids('FabRows')));
      // Une lecture partagée garde la table entière : la borne se pose par-dessus, sans que ce qui est gardé en porte la trace.
      await GristAPI.withReadPass(async () => {
        const off = GristAPI.restrictRows({ FabRows: [2] });
        const bounded = await ids('FabRows');
        off();
        const whole = await ids('FabRows');
        if (!same(bounded, [2]) || !same(whole, [1, 2, 3, 4])) bad.push('lecture partagée : bornée ' + JSON.stringify(bounded) + ', levée ' + JSON.stringify(whole));
      });
      const none = GristAPI.restrictRows({ FabRows: [] });
      try { if (!same(await ids('FabRows'), [])) bad.push('borne vide : ' + JSON.stringify(await ids('FabRows'))); } finally { none(); }
      return result(bad);
    });

  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.gfsFabricateCall = cases;
})();
