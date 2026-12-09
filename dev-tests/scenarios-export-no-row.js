// Suite "exportNoRow" - les exports et « Créer l'email » SANS ligne choisie dans Grist (demande d'Antoine du 09/12) : Grist Factory Suite n'est plus qu'un publipostage, c'est un vrai « drive » ;
// un document sans variable n'a aucune ligne à choisir, et le navigateur ne doit plus s'interposer (« Cette page annonce : Aucune ligne n'est sélectionnée… », une alerte native).
//  - chaque export d'une ligne (PDF, PDF protégé, PDF/A, Word, OpenDocument, Markdown, HTML, image PNG, PowerPoint, .eml) se fait quand même : le fichier part, jamais d'alert() ;
//  - les champs de fusion restent vides, comme dans la Lecture sans ligne (Variables.resolveRawValue) ; le texte autour est celui du document ;
//  - le coin d'état le dit (« Aucune ligne n'est sélectionnée dans Grist : les champs de fusion sont vides. », français et anglais) quand le document a des champs, et ne dit rien d'un document qui n'en a pas ;
//  - un PDF protégé dont le mot de passe vient de la colonne d'UNE ligne s'arrête avec sa phrase (jamais un PDF sans le mot de passe attendu) ; un mot de passe tapé protège comme avant ;
//  - « Créer l'email » ouvre le brouillon ; un macro-modèle assemble ses positions fixes.
// Chaque cas échoue sur le code d'avant : l'alerte native et le « return » qui la suit arrêtaient tout.
(function () {
  const cases = [];
  const TABLE = 'ExpNoRow';
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const badge = column => `<span class="var-badge" data-table="${TABLE}" data-column="${column}" data-key="${TABLE}.${column}"></span>`;
  const WITH_FIELDS = `<p>Bonjour ${badge('Nom')} de ${badge('Ville')}.</p><p>Suite du courrier.</p>`;
  const PLAIN = '<h1>Procédure</h1><p>Texte sans aucune variable.</p>';
  const result = bad => ({ pass: !bad.length, notes: bad.length ? bad.join(' | ') : 'ok' });
  const add = (id, description, run) => cases.push({ id, description, run });
  const statusOf = () => { const el = document.getElementById('status-msg'); return { text: el.textContent, error: el.classList.contains('error-msg') }; };
  const inLang = async (lang, fn) => { const before = I18n.getLang(); I18n.setLang(lang); try { return await fn(); } finally { I18n.setLang(before); } };
  const AUTOSAVE_KEY = 'pp_autosave_enabled';
  const made = [];
  let counter = 0;

  // Un document dans l'éditeur, la table du document connue, puis plus aucune ligne choisie dans Grist.
  async function seed(h, html) {
    try { localStorage.setItem(AUTOSAVE_KEY, 'false'); } catch (e) { /* stockage indisponible */ }
    await h.resetEditor();
    const stub = window.__gristStub;
    stub.setVariables(TABLE, { Nom: 'Text', Ville: 'Text' });
    stub.setRows(TABLE, [{ id: 1, Nom: 'Alpha Durand', Ville: 'Lyon' }, { id: 2, Nom: 'Bravo Martin', Ville: 'Nantes' }]);
    await GristAPI.refreshSchema();
    stub.fireRecord({ id: 1, Nom: 'Alpha Durand', Ville: 'Lyon' }, TABLE);
    await sleep(60);
    Editor.setHTML(html);
    await sleep(150);
    stub.fireRecord(null, TABLE);
    await sleep(80);
  }

  // Ce que le navigateur recevrait : les alertes natives, les fichiers téléchargés (le PDF de pdfmake se télécharge par `download`, les autres par ExportCommon.downloadBlob), les liens mailto: ouverts.
  async function capture(h, run) {
    await PdfExport.ensurePdfLibsLoaded();
    const seen = { alerts: [], downloads: [], pdfs: [], urls: [] };
    const realAlert = window.alert;
    const realDownload = ExportCommon.downloadBlob;
    const realCreate = window.pdfMake.createPdf;
    const realOpen = MailtoExport.openLink;
    const dialogs = h.stubDialogs({ confirm: true });
    window.alert = message => { seen.alerts.push(String(message)); };
    ExportCommon.downloadBlob = (blob, name) => { seen.downloads.push({ blob, name }); };
    window.pdfMake.createPdf = function (docDefinition) {
      const generator = realCreate.call(window.pdfMake, docDefinition);
      generator.download = name => { seen.pdfs.push({ docDefinition, name }); };
      return generator;
    };
    MailtoExport.openLink = url => { seen.urls.push(url); };
    try { await run(seen); } finally {
      window.alert = realAlert;
      ExportCommon.downloadBlob = realDownload;
      window.pdfMake.createPdf = realCreate;
      MailtoExport.openLink = realOpen;
      dialogs.restore();
    }
    return seen;
  }

  // Le geste de la personne : le type choisi dans le menu à gauche d'Exporter, puis le bouton Exporter (les boutons se grisent le temps de l'export).
  async function exportAs(type) {
    document.querySelector('#v2-quality-flyout .v2-hover-row[data-export-type="' + type + '"]').click();
    await sleep(120);
    const button = document.getElementById('btn-export-pdf');
    button.click();
    await sleep(120);
    for (let i = 0; i < 300 && button.disabled; i++) await sleep(100);
    await sleep(120);
  }
  const backToPdf = async () => { document.querySelector('#v2-quality-flyout .v2-hover-row[data-export-type="pdf"]').click(); await sleep(80); };
  const textOfPdf = pdf => JSON.stringify(pdf.docDefinition.content);
  const BROKEN = /\[ERREUR|\[ERROR|undefined|null|NaN/;

  add('export_no_row_pdf_exports_the_document_without_an_alert',
    'Sans ligne choisie dans Grist, « Exporter » en PDF produit le PDF (un seul téléchargement « .pdf ») sans aucune alerte native ; le texte du document y est, les champs de fusion sont vides (pas de texte d\'erreur), et le coin d\'état n\'est pas rouge',
    async (h) => {
      await seed(h, WITH_FIELDS);
      const bad = [];
      const seen = await capture(h, () => exportAs('pdf'));
      if (seen.alerts.length) bad.push('alertes=' + JSON.stringify(seen.alerts));
      if (seen.pdfs.length !== 1 || !/\.pdf$/.test(seen.pdfs[0].name)) bad.push('PDF=' + JSON.stringify(seen.pdfs.map(p => p.name)));
      else {
        const text = textOfPdf(seen.pdfs[0]);
        if (!text.includes('Bonjour') || !text.includes('Suite du courrier')) bad.push('le texte du document n\'est pas dans le PDF : ' + text.slice(0, 200));
        if (BROKEN.test(text)) bad.push('texte d\'erreur dans le PDF : ' + text.slice(0, 300));
      }
      if (statusOf().error) bad.push('coin d\'état rouge : ' + statusOf().text);
      return result(bad);
    });

  add('export_no_row_status_says_the_fields_are_empty_only_when_the_document_has_fields',
    'Le coin d\'état de fin d\'un export sans ligne dit « Aucune ligne n\'est sélectionnée dans Grist : les champs de fusion sont vides. » (français et anglais) quand le document a des champs de fusion, et seulement alors : un document sans variable n\'en dit rien',
    async (h) => {
      const bad = [];
      for (const lang of ['fr', 'en']) {
        await inLang(lang, async () => {
          const hint = I18n.t('status.exportNoRow');
          const generated = I18n.t('status.pdfGenerated');
          if (lang === 'fr' && hint !== 'Aucune ligne n’est sélectionnée dans Grist : les champs de fusion sont vides.') bad.push('texte français=' + hint);
          if (lang === 'en' && hint !== 'No row is selected in Grist: merge fields are empty.') bad.push('texte anglais=' + hint);
          await seed(h, WITH_FIELDS);
          await capture(h, () => exportAs('pdf'));
          if (statusOf().text !== generated + ' ' + hint || statusOf().error) bad.push(lang + ' avec champs : ' + JSON.stringify(statusOf()));
          await seed(h, PLAIN);
          await capture(h, () => exportAs('pdf'));
          if (statusOf().text !== generated || statusOf().error) bad.push(lang + ' sans champ : ' + JSON.stringify(statusOf()));
        });
      }
      return result(bad);
    });

  add('export_no_row_status_says_nothing_when_a_row_is_chosen',
    'Avec une ligne choisie, rien ne change : le PDF part avec les valeurs de la ligne et le coin d\'état dit « PDF généré. » seul',
    async (h) => {
      await seed(h, WITH_FIELDS);
      window.__gristStub.fireRecord({ id: 1, Nom: 'Alpha Durand', Ville: 'Lyon' }, TABLE);
      await sleep(100);
      const bad = [];
      const seen = await capture(h, () => exportAs('pdf'));
      if (seen.alerts.length) bad.push('alertes=' + JSON.stringify(seen.alerts));
      if (seen.pdfs.length !== 1 || !textOfPdf(seen.pdfs[0]).includes('Alpha Durand')) bad.push('le PDF n\'a pas la valeur de la ligne : ' + (seen.pdfs[0] ? textOfPdf(seen.pdfs[0]).slice(0, 200) : 'aucun PDF'));
      if (statusOf().text !== I18n.t('status.pdfGenerated')) bad.push('coin d\'état=' + JSON.stringify(statusOf()));
      return result(bad);
    });

  add('export_no_row_every_document_format_exports_without_an_alert',
    'Sans ligne : PDF/A, Word, OpenDocument, Markdown, HTML (fichier et contenu à coller) et image PNG se font aussi, un seul fichier chacun (la bonne extension), aucune alerte ; le texte du document est dans le fichier, les champs y sont vides',
    async (h) => {
      await seed(h, WITH_FIELDS);
      const bad = [];
      const wants = { pdfArchive: '.pdf', docx: '.docx', odf: '.odt', md: '.md', html: '.html', htmlFragment: '-fragment.html', png: '.png' };
      for (const type of Object.keys(wants)) {
        const seen = await capture(h, () => exportAs(type));
        if (seen.alerts.length) { bad.push(type + ' : alertes=' + JSON.stringify(seen.alerts)); continue; }
        const files = seen.downloads.map(d => d.name).concat(seen.pdfs.map(p => p.name));
        if (files.length !== 1 || !files[0].endsWith(wants[type])) { bad.push(type + ' : fichiers=' + JSON.stringify(files) + ' état=' + JSON.stringify(statusOf())); continue; }
        if (statusOf().error) bad.push(type + ' : coin d\'état rouge ' + statusOf().text);
        if (type === 'pdfArchive') continue;
        const blob = seen.downloads[0].blob;
        if (!blob || !blob.size) { bad.push(type + ' : fichier vide'); continue; }
        let text = '';
        if (type === 'md' || type === 'html' || type === 'htmlFragment') text = await blob.text();
        if (type === 'docx' || type === 'odf') {
          await ExportCommon.ensureJsZipLoaded();
          const zip = await JSZip.loadAsync(blob);
          text = await zip.file(type === 'docx' ? 'word/document.xml' : 'content.xml').async('string');
        }
        if (text && (!text.includes('Bonjour') || !text.includes('Suite du courrier'))) bad.push(type + ' : le texte du document manque : ' + text.slice(0, 160));
        if (text && /\[ERREUR|\[ERROR/.test(text)) bad.push(type + ' : texte d\'erreur dans le fichier');
      }
      await backToPdf();
      return result(bad);
    });

  add('export_no_row_presentation_and_email_files_export_without_an_alert',
    'Sans ligne, PowerPoint et le fichier .eml (les deux types que le menu ne propose que pour une présentation et un email) se font aussi quand le moteur est appelé : un fichier, aucune alerte',
    async (h) => {
      await seed(h, WITH_FIELDS);
      const bad = [];
      await ExportEngines.ensure(['pptx', 'html']);
      const seen = await capture(h, async () => {
        await PptxExport.exportCurrentRecord(WITH_FIELDS, TABLE, null, '', null, PageLayout.getMarginsPt());
        await EmlExport.exportCurrentRecord(WITH_FIELDS, TABLE, null, '', null, { objet: 'Courrier', destinataires: '', cc: '', cci: '', pj: '' });
      });
      if (seen.alerts.length) bad.push('alertes=' + JSON.stringify(seen.alerts));
      const names = seen.downloads.map(d => d.name);
      if (names.length !== 2 || !names[0].endsWith('.pptx') || !names[1].endsWith('.eml')) bad.push('fichiers=' + JSON.stringify(names));
      else {
        const eml = await seen.downloads[1].blob.text();
        if (!eml.includes('Subject: Courrier') || !/Bonjour/.test(eml)) bad.push('le .eml n\'a pas son objet ou son texte : ' + eml.slice(0, 200));
      }
      return result(bad);
    });

  add('export_no_row_protected_pdf_with_a_typed_password_protects_as_before',
    'Sans ligne, un PDF protégé par un mot de passe TAPÉ part avec la protection (le mot de passe est dans le document que pdfmake écrit) - la protection ne dépend pas de la ligne',
    async (h) => {
      await seed(h, WITH_FIELDS);
      const bad = [];
      const real = PdfProtectionDialog.open;
      PdfProtectionDialog.open = async () => PdfProtection.normalize({ mode: 'typed', password: 'stub-token-sesame' });
      let seen;
      try { seen = await capture(h, () => exportAs('pdfProtected')); } finally { PdfProtectionDialog.open = real; await backToPdf(); }
      if (seen.alerts.length) bad.push('alertes=' + JSON.stringify(seen.alerts));
      if (seen.pdfs.length !== 1) bad.push('PDF=' + JSON.stringify(seen.pdfs.map(p => p.name)));
      else if (seen.pdfs[0].docDefinition.userPassword !== 'stub-token-sesame') bad.push('mot de passe absent du document : ' + JSON.stringify(seen.pdfs[0].docDefinition.userPassword));
      return result(bad);
    });

  add('export_no_row_protected_pdf_with_a_password_per_row_stops_and_says_why',
    'Sans ligne, un PDF protégé dont le mot de passe vient de la colonne d\'une ligne ne part PAS (jamais un PDF sans le mot de passe attendu) : le coin d\'état rouge dit qu\'il faut cliquer sur une ligne (français et anglais, avec le nom de la colonne), aucune alerte native, aucun fichier',
    async (h) => {
      const bad = [];
      for (const lang of ['fr', 'en']) {
        await inLang(lang, async () => {
          await seed(h, WITH_FIELDS);
          const real = PdfProtectionDialog.open;
          PdfProtectionDialog.open = async () => PdfProtection.normalize({ mode: 'column', passwordColumn: 'Nom' });
          let seen;
          try { seen = await capture(h, () => exportAs('pdfProtected')); } finally { PdfProtectionDialog.open = real; await backToPdf(); }
          if (seen.alerts.length) bad.push(lang + ' : alertes=' + JSON.stringify(seen.alerts));
          if (seen.pdfs.length || seen.downloads.length) bad.push(lang + ' : un fichier est parti ' + JSON.stringify(seen.pdfs.map(p => p.name).concat(seen.downloads.map(d => d.name))));
          const want = I18n.t('status.pdfPasswordProblem.noRow', { column: 'Nom' });
          if (statusOf().text !== want || !statusOf().error || !want.includes('Nom')) bad.push(lang + ' : coin d\'état=' + JSON.stringify(statusOf()));
        });
      }
      return result(bad);
    });

  add('export_no_row_create_email_opens_the_draft_without_an_alert',
    '« Créer l\'email » sans ligne choisie ouvre le brouillon (un seul lien mailto:, le texte du document dans le corps, aucun champ en erreur) au lieu d\'une alerte native',
    async (h) => {
      await seed(h, WITH_FIELDS);
      const bad = [];
      const seen = await capture(h, async () => {
        document.getElementById('btn-create-email').click();
        await sleep(600);
      });
      if (seen.alerts.length) bad.push('alertes=' + JSON.stringify(seen.alerts));
      if (seen.urls.length !== 1 || !/^mailto:/.test(seen.urls[0])) bad.push('liens=' + JSON.stringify(seen.urls));
      else {
        const body = decodeURIComponent((seen.urls[0].match(/[?&]body=([^&]*)/) || [])[1] || '');
        if (!body.includes('Bonjour') || !body.includes('Suite du courrier')) bad.push('corps=' + JSON.stringify(body));
        if (BROKEN.test(body)) bad.push('texte d\'erreur dans le corps=' + JSON.stringify(body));
      }
      if (statusOf().error) bad.push('coin d\'état rouge : ' + statusOf().text);
      return result(bad);
    });

  add('export_no_row_macro_template_assembles_its_fixed_positions',
    'Un macro-modèle sans ligne choisie assemble ses positions fixes (dans la Lecture comme dans l\'export PDF) : le PDF part avec le texte de son document au lieu d\'un document vide ou d\'une alerte',
    async (h) => {
      await seed(h, PLAIN);
      const bad = [];
      const saved = await Templates.save(null, 'Doc macro ' + (++counter), '<p>Texte du document assemblé.</p>', '', null, null, 'document', null);
      made.push(saved.id);
      const macroName = 'Macro sans ligne ' + counter;
      const macro = await Templates.save(null, macroName, JSON.stringify({ slots: [{ type: 'fixed', modeleId: saved.id }] }), '', null, null, 'macro', null);
      made.push(macro.id);
      await Templates.loadAll();
      try {
        const select = document.getElementById('template-select');
        if (!Array.from(select.options).some(o => o.value === String(macro.id))) { const option = document.createElement('option'); option.value = String(macro.id); option.textContent = macroName; select.appendChild(option); }
        select.value = String(macro.id);
        select.dispatchEvent(new Event('change', { bubbles: true }));
        await sleep(900);
        window.__gristStub.fireRecord(null, TABLE);
        await sleep(100);
        const seen = await capture(h, () => exportAs('pdf'));
        if (seen.alerts.length) bad.push('alertes=' + JSON.stringify(seen.alerts));
        if (seen.pdfs.length !== 1) bad.push('PDF=' + JSON.stringify(seen.pdfs.map(p => p.name)));
        else if (!textOfPdf(seen.pdfs[0]).includes('Texte du document assemblé')) bad.push('le document du macro-modèle manque : ' + textOfPdf(seen.pdfs[0]).slice(0, 200));
      } finally {
        for (const id of made.splice(0)) { try { await Templates.remove(id); } catch (e) { /* déjà retiré */ } }
        try { await Templates.loadAll(); } catch (e) { /* le cache d'avant sert */ }
        await h.clickButton('btn-new');
        await sleep(300);
      }
      return result(bad);
    });

  add('export_no_row_the_old_alert_texts_are_gone',
    'Les phrases de l\'ancienne alerte (« Aucune ligne n\'est sélectionnée. Cliquez sur une ligne dans Grist, puis exportez… ») n\'existent plus dans aucune langue : aucun export ni « Créer l\'email » ne peut plus les afficher',
    async () => {
      const bad = [];
      for (const key of ['alert.noRecordForExport', 'alert.noRecordForExportGrid', 'alert.noRecordForExportDocx', 'alert.noRecordForExportPng', 'alert.noRecordForExportPptx', 'alert.noRecordForExportOdf',
        'alert.noRecordForExportMd', 'alert.noRecordForExportHtml', 'alert.noRecordForExportXlsx', 'alert.noRecordForExportEml', 'alert.noRecordForEmail']) {
        if (I18n.has(key)) bad.push(key);
      }
      return result(bad);
    });

  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.exportNoRow = cases;
})();
