// L'import d'un fichier dans le widget : Excel, Markdown, HTML, PowerPoint et Word, par le menu « + » (le sélecteur de fichier s'ouvre dans le clic) et par le « Nouveau > Importer » de GFS
// (js/gfs-open.js, consigne GFS 035 : GFS ouvre le sélecteur lui-même et donne le fichier). Sorti de js/main.js (refactorisation du 09/11, découpe 5) : rien de modifiable n'est partagé avec
// lui, ce qu'il en tire (la question « Enregistrer / Abandonner / Annuler », le coin d'état, le chargement d'un modèle dans l'éditeur...) lui est donné par `api`. Les corps sont ceux de main.js.
// Depuis le 20/11, tout fichier importé comme NOUVEAU document (Excel, Markdown, HTML, PowerPoint, Word, OpenDocument) s'enregistre dans Grist dès qu'il est lu en entier et affiché, sous le nom du fichier
// (saveImportedDocument) ; l'import dans le document ouvert (« Remplacer », « Ajouter après », « Insérer ici ») n'a rien à enregistrer de plus : le document garde son nom.
const MainImport = (function () {
  function create(api) {
    // `documentShown` : GFS attend la réponse à `ouvrir` avant de voir écrire le fichier neuf (js/gfs-open.js) ; rend la main une fois la réponse partie, tout de suite quand aucun appel n'attend.
    const { askBeforeLeaving, canMergeDocument, documentShown, getCurrentMode, hasEditsToConfirmBeforeLeaving, isReadOnly, loadTemplateIntoEditor, markAutosaveDirty, onSave, refocusEditorIfLost, renderReader, setStatus, templateNameInput, templateSelect, updateSaveStatus } = api;

    // « Nouveau > Importer » demandé par GFS (js/gfs-open.js, consigne GFS 035) : GFS a ouvert le sélecteur de fichier lui-même (le cadre isolé de l'app n'a pas le geste de la personne) et donne le fichier choisi, que
    // `valeur` nomme : `excel` (une grille), `markdown` (un document), `html` (un document), `powerpoint` (une présentation, l'extension « diapositives » étant active), `word` (un document), `opendocument` (un document texte .odt, une grille pour un tableur .ods, une présentation pour un .odp, l'extension « diapositives » étant active). Il est lu par le chemin de la ligne du même nom du menu « + » - mêmes
    // lectures, mêmes refus et mêmes phrases du coin d'état, même question d'enregistrement après une lecture réussie, même résultat : un document enregistré dans Grist sous le nom du fichier (saveImportedDocument) -
    // sans le sélecteur. true : le document importé est à l'écran, enregistré (ou son enregistrement a échoué, et le coin d'état le dit) ; false : le document est en lecture seule, la valeur est inconnue, le fichier est refusé, ou la personne a annulé.
    // `word` (choix du porteur du 07/11), `html` (13/11) et `opendocument` (17/11) ne sont proposés par GFS qu'une fois qu'il les déclare dans `actions.importer` de son manifeste : tant qu'il ne le fait pas, aucune de ces valeurs n'arrive, et rien ne change.
    async function importFileFromGfs(kind, file, extras) {
      if (isReadOnly()) return false;
      switch (kind) {
        case 'excel': return importXlsxFile(file);
        case 'markdown': return importMdFile(file);
        case 'html': return importHtmlFile(file, extras);
        case 'powerpoint': return importPptxFile(file);
        case 'word': return importDocxFile(file);
        case 'opendocument': return importOdfFile(file);
        default: return false;
      }
    }

    // Un fichier DÉPOSÉ sur la page (js/drop-import.js ; audit « confort d'usage » du 12/11, idée 9) : le genre se lit à son extension. Excel et PowerPoint font toujours un nouveau modèle (une grille, une présentation).
    // Word, HTML et Markdown aussi quand aucun document n'est ouvert à l'écran (ou qu'il est vide) ; quand un document est ouvert, une fenêtre demande : « Nouveau document » (la voie du menu « + »), « Remplacer celui-ci » (le
    // contenu du fichier prend la place du texte, le modèle garde son nom, sa page, son en-tête et son pied), « Ajouter après » (à la fin du texte) ou « Insérer ici » (au curseur) - chacun défait par Ctrl + Z, rien
    // n'est enregistré avant « Enregistrer ». true : le fichier est à l'écran ; false : refusé, en lecture seule, ou la personne a annulé.
    const DROP_KINDS = [
      ['word', /\.(docx|docm|dotx|dotm)$/i],
      ['powerpoint', /\.(pptx|pptm|potx|potm)$/i],
      ['excel', /\.(xlsx|xlsm|xltx|xltm)$/i],
      ['markdown', /\.(md|markdown|mdown|mkd|txt)$/i],
      ['html', /\.(html|htm|xhtml|zip)$/i],
      ['opendocument', /\.(odt|ott|fodt|ods|ots|fods|odp|otp|fodp)$/i],
      ['pdf', /\.pdf$/i],
    ];
    const kindOfFile = file => { const found = DROP_KINDS.find(([, pattern]) => pattern.test(file && file.name || '')); return found ? found[0] : null; };
    async function importDroppedFile(file, extras) {
      if (isReadOnly()) { setStatus(I18n.t('status.dropReadOnly'), true); return false; }
      const kind = kindOfFile(file);
      if (!kind) { setStatus(I18n.t('status.dropUnsupported', { name: file && file.name || '' }), true); return false; }
      // Un PDF ne se lit pas comme un document : ses pages se POSENT dans le document ouvert, comme une diapositive en bloc (js/pdf-pages.js) ; sans pdf.js (hors de Grist Factory Suite) le dépôt le dit.
      if (kind === 'pdf') return PdfPages.dropFile(file);
      if (kind === 'opendocument' && ['spreadsheet', 'presentation'].indexOf(await odfKindOf(file)) >= 0) return importOdfFile(file); // un tableur OpenDocument fait toujours une nouvelle grille, comme un classeur Excel, une présentation une nouvelle présentation
      if (!((kind === 'word' || kind === 'opendocument' || kind === 'markdown' || kind === 'html') && canMergeDocument())) return importFileFromGfs(kind, file, extras);
      const choice = await Dialogs.choose({
        title: I18n.t('drop.title'),
        message: I18n.t('drop.message', { name: file.name }),
        choices: [
          { value: 'new', label: I18n.t('drop.new'), primary: true },
          { value: 'replace', label: I18n.t('drop.replace') },
          { value: 'after', label: I18n.t('drop.after') },
          { value: 'insert', label: I18n.t('drop.insert') },
        ],
      });
      if (!choice) { refocusEditorIfLost(); return false; }
      if (choice === 'new') return importFileFromGfs(kind, file, extras);
      setStatus(I18n.t(kind === 'word' ? 'status.docxImporting' : kind === 'opendocument' ? 'status.odtImporting' : kind === 'html' ? 'status.htmlImporting' : 'status.mdImporting'));
      const imported = kind === 'word' ? await readDocxForImport(file) : kind === 'opendocument' ? await readOdfForImport(file) : kind === 'html' ? await readHtmlForImport(file, extras) : await readMdForImport(file);
      if (!imported) return false;
      const editor = EditorCore.getEditor();
      if (!editor || !canMergeDocument()) { updateSaveStatus(); return false; }
      // Le contenu du fichier entre dans le document par l'éditeur (une seule étape d'historique) ; la page, l'en-tête et le pied du fichier ne sont pas repris - ce sont ceux du modèle ouvert.
      const chain = editor.chain().focus();
      if (choice === 'replace') chain.setContent(imported.html, true);
      else if (choice === 'after') chain.focus('end').insertContent(imported.html);
      else chain.insertContent(imported.html);
      chain.run();
      if (kind === 'word' && imported.anchors && imported.anchors.length) HeaderFooterPreview.settleImportedAnchors();   // leurs images flottantes prennent leur place de Word
      markAutosaveDirty();
      setStatus(I18n.t('status.dropMerged', { name: file.name }));
      if (kind === 'word') await tellDocxImportReport(imported.report);
      else if (kind === 'opendocument') await tellOdfImportReport(imported.report);
      else if (kind === 'html') await tellHtmlImportReport(imported.report);
      return true;
    }

    // Un dossier, ou une page HTML avec ses voisins, déposés ensemble (js/drop-import.js : [{ path, file }], chemins relatifs au dépôt) : la page est celle que HtmlImport.pickPage choisit (la moins profonde, `index`
    // d'abord) et tout le reste lui sert de voisins pour ses images et ses feuilles de style ; sans page, rien n'est importé et le coin d'état le dit.
    async function importDroppedSet(set) {
      const pagePath = HtmlImport.pickPage(set.map(item => item.path));
      const page = set.find(item => item.path === pagePath);
      if (!page) { setStatus(I18n.t('status.dropNoPage'), true); return false; }
      return importDroppedFile(page.file, { neighbours: set, pagePath: page.path });
    }

    // Un fichier importé comme NOUVEAU document s'enregistre tout seul (demande du 20/11 : « une fois complètement lu et l'éditeur affiché, sous le nom original du fichier »). Le nom est celui du fichier sans son
    // extension ; pour un dossier déposé, celui du dossier (et de même pour une page `index.html` rangée dans un dossier). Un nom déjà pris devient « nom (2) », comme à tout enregistrement (Templates.uniqueName) :
    // un document n'en écrase jamais un autre. Le document est d'abord affiché (loadTemplateIntoEditor avec ce nom), puis enregistré par le chemin du bouton Enregistrer (onSave : mêmes tables, mêmes refus,
    // mêmes phrases d'échec dans le coin d'état) ; le coin d'état ne dit « Enregistré dans Grist » qu'une fois la ligne RELUE dans la table (Templates.verifyStored). Un échec laisse le document à l'écran sous son
    // nom, « à enregistrer ». Un fichier sans nom lisible (« .docx ») reste à nommer, comme avant.
    const baseNameOf = fileName => String(fileName || '').replace(/\.[^.]*$/, '').trim();
    function importedName(file, extras) {
      const own = baseNameOf(file && file.name);
      const pagePath = extras && extras.pagePath;
      if (pagePath && pagePath.indexOf('/') > 0 && /^index$/i.test(own)) return pagePath.split('/')[0].trim() || own;
      return own;
    }
    // `described` : ce que le coin d'état disait de l'import (« Word importé. ») ; il le garde, derrière l'enregistrement. true : la ligne est dans Grist.
    async function saveImportedDocument(name, described) {
      if (!name) { setStatus(described + ' ' + I18n.t('status.importNameIt')); return false; }
      // Dans l'app déjà ouverte, le document importé est à l'écran : GFS reçoit d'abord la réponse à son appel `ouvrir` (il ne retient comme « le fichier ouvert » que la première ligne écrite après elle), puis la ligne s'écrit.
      await documentShown();
      markAutosaveDirty();
      setStatus(I18n.t('importPlacing.saving'));
      await onSave();   // dit lui-même son échec dans le coin d'état (tables refusées, Grist qui refuse, erreur) : le document reste alors « à enregistrer »
      const id = Templates.getCurrentId();
      if (id == null) return false;
      const shown = templateNameInput ? templateNameInput.value.trim() : name;
      if (Templates.verifyStored(id, shown) !== 'ok') { setStatus(I18n.t('status.importNotConfirmed', { name: shown }), true); return false; }
      setStatus(I18n.t(shown === name ? 'status.importSaved' : 'status.importSavedRenamed', { name: shown, what: described }));
      return true;
    }

    // Import d'un classeur Excel (js/grid-xlsx-import.js). Le sélecteur de fichier doit s'ouvrir dans le clic ; le classeur est lu ensuite et, s'il a
    // plusieurs feuilles visibles, une liste avec recherche demande laquelle devient la grille. On ne demande de quitter le modèle courant (s'il a des
    // modifications non enregistrées) qu'après ce choix : « Annuler » dans le sélecteur, une liste fermée, un fichier illisible ou une feuille vide ne
    // coûtent rien. Le résultat est une nouvelle grille, sans nom et pas encore enregistrée, comme « Nouvelle grille ».
    // `sheetTooBig` et `tooManySheets` ne viennent que de « Importer » en coulisse (un classeur à plusieurs feuilles, rien n'y est coupé en silence : js/grid-xlsx-import.js `buildAllSheets`).
    const XLSX_IMPORT_ERRORS = { oldFormat: 'status.xlsxImportOldFormat', unreadable: 'status.xlsxImportUnreadable', empty: 'status.xlsxImportEmpty', tooBig: 'status.xlsxImportTooBig', fileTooBig: 'status.xlsxImportFileTooBig', sheetTooBig: 'status.xlsxImportSheetTooBig', tooManySheets: 'status.xlsxImportTooManySheets' };
    const importMegabytes = bytes => (Math.ceil(bytes / 104857.6) / 10).toLocaleString(I18n.getLang()); // vers le haut : « 100,1 Mo (au plus 100 Mo) », jamais « 100 Mo (au plus 100 Mo) »
    const thousands = n => Number(n).toLocaleString(I18n.getLang()); // « 20 000 » : un nombre de cases se lit mieux groupé
    // Les valeurs que les phrases des refus d'un import lisent : `rows` et `cols` restent des nombres (le pluriel les lit), leur texte groupé est `rowsText` et `colsText` ; les plafonds n'ont que leur texte.
    function importErrorVars(e, sheet) {
      const has = key => !!(e && e[key]);
      return {
        sheet: e && e.sheet ? e.sheet : sheet, rows: e && e.rows, cols: e && e.cols, rowsText: has('rows') ? thousands(e.rows) : '', colsText: has('cols') ? thousands(e.cols) : '',
        maxRows: has('maxRows') ? thousands(e.maxRows) : '', maxCols: has('maxCols') ? thousands(e.maxCols) : '', maxCells: has('maxCells') ? thousands(e.maxCells) : '', maxSheets: has('maxSheets') ? thousands(e.maxSheets) : '',
        size: e && e.size ? importMegabytes(e.size) : '', max: e && e.max ? importMegabytes(e.max) : '',
      };
    }
    // « Importer » en coulisse (consigne 142 de GFS) : une lecture qui refuse en coulisse dit à qui l'a demandée la phrase qu'elle aurait mise dans le coin d'état ; GFS la redit à la personne, à la suite de son « n'a pas pu lire ce fichier ». `quiet` est alors la fonction
    // `refuse(phrase)` (vrai comme tout `quiet`, il coupe aussi le coin d'état) ; un `quiet` simplement vrai se tait sans rien dire.
    function refuseQuietly(quiet, text) { if (typeof quiet === 'function') quiet(text); }
    function onImportXlsx() {
      if (isReadOnly()) return;
      GridXlsxImport.chooseFile(importXlsxFile);
    }

    // Le classeur choisi, par le sélecteur du menu « + » ou donné par GFS (importFileFromGfs). true : la grille importée est à l'écran (et le compte rendu de ce qui n'a pas été repris, s'il y en a un, a été lu) ; false : le classeur est refusé (l'erreur est dite dans le coin d'état), la liste
    // des feuilles a été fermée ou la personne a répondu « Annuler » à la question d'enregistrement : rien n'a changé.
    async function importXlsxFile(file) {
      setStatus(I18n.t('status.xlsxImporting'));
      const imported = await readXlsxForImport(file);
      if (!imported) return false;
      if (hasEditsToConfirmBeforeLeaving() && !(await askBeforeLeaving())) { updateSaveStatus(); return false; }
      const name = importedName(file);
      await saveImportedDocument(name, openImportedGrid(imported, undefined, name));
      await tellXlsxImportReport(imported.report, imported.figures);
      return true;
    }

    // Ce que l'import n'a pas repris tel quel, une ligne par genre ; rien à dire quand tout est arrivé. Comme celui de l'import PowerPoint (tellPptxImportReport).
    async function tellXlsxImportReport(report, figures) {
      if (!report || !report.length) return;
      const lines = report.map(item => '• ' + I18n.t('xlsx.import.report.' + item.key, { n: item.n }));
      // Les chiffres d'un graphique que la grille n'a pas pu poser (js/grid-xlsx-import.js:chartsOfWorkbook) : rien n'est perdu.
      const charts = (figures || []).map(figure => '\n' + I18n.t('xlsx.import.chartFigures', { sheet: figure.sheet }) + '\n' + figure.text);
      await Dialogs.notice({ title: I18n.t('xlsx.import.reportTitle'), message: I18n.t('xlsx.import.reportIntro') + '\n' + lines.join('\n') + charts.join('\n') });
      refocusEditorIfLost();
    }

    // Lit le classeur et construit la grille. null : la liste des feuilles a été fermée sans choix, ou le classeur est refusé (l'erreur est dite
    // dans le coin d'état) ; dans les deux cas rien d'autre ne se passe.
    // `quiet` (« Importer » en coulisse, consigne GFS 111) : aucune liste ne s'ouvre et rien ne se dit dans le coin d'état - un classeur à plusieurs feuilles donne toutes ses feuilles (« Toutes les feuilles », le premier choix de la liste) ou, si l'une d'elles ne tient pas dans
    // les onglets, est refusé en entier (consigne 142 : rien n'est coupé en silence), un refus rend null (et dit sa phrase à `quiet` quand c'est une fonction : refuseQuietly).
    async function readXlsxForImport(file, quiet = false) {
      let chosen = null; // la feuille choisie, quand le classeur en a plusieurs : une erreur la nomme
      try {
        const book = await GridXlsxImport.openFile(file);
        let index = 0;
        if (book.sheets.length > 1 && quiet) return book.buildAll({ lang: I18n.getLang(), whole: true });
        if (book.sheets.length > 1) {
          // Sous le « + » : c'est de là que la personne est partie. Elle recouvre le coin d'état, qui n'a rien à dire pendant ce temps (« Lecture… »
          // serait faux, la lecture est finie) ; refermée sans choix, la liste ne change rien : le coin d'état redit l'état du modèle en cours.
          setStatus('');
          // « Toutes les feuilles » en tête de la liste : la grille a un onglet par feuille (js/grid-sheets.js) ; choisir une feuille n'en importe qu'une, comme avant.
          const picked = await GridXlsxImport.chooseSheet(book.sheets, { anchor: () => document.getElementById('btn-new').getBoundingClientRect(), allLabel: I18n.t('xlsx.import.allSheets') });
          if (picked === null) { updateSaveStatus(); refocusEditorIfLost(); return null; }
          if (picked === 'all') return book.buildAll({ lang: I18n.getLang() });
          index = picked;
          chosen = book.sheets[index].name;
        }
        return book.build(index, { lang: I18n.getLang() });
      } catch (e) {
        reportXlsxImportError(e, chosen, quiet);
        return null;
      }
    }

    // La phrase d'un classeur refusé : celle du coin d'état, et celle que GFS redit en coulisse.
    function xlsxImportErrorText(e, chosen) {
      const key = e && e.code === 'empty' && chosen !== null ? 'status.xlsxImportEmptySheet' : (XLSX_IMPORT_ERRORS[e && e.code] || XLSX_IMPORT_ERRORS.unreadable);
      return I18n.t(key, importErrorVars(e, chosen));
    }

    function reportXlsxImportError(e, chosen, quiet) {
      console.warn('[main] import Excel impossible', e); // une erreur de la personne (mauvais fichier), pas du widget
      const text = xlsxImportErrorText(e, chosen);
      if (quiet) refuseQuietly(quiet, text); else setStatus(text, true);
    }

    // Une nouvelle grille, au nom du fichier (enregistrée juste après : saveImportedDocument) ; rend ce que le coin d'état en dit.
    function openImportedGrid(imported, singleKey, name) {
      templateSelect.value = '';
      loadTemplateIntoEditor({ id: null, nom: name || '', contenu: imported.html, typeModele: GridEditor.TYPE, marginsMm: null, suiviModifications: null, headerFooter: null }, GridEditor.TYPE);
      markAutosaveDirty();
      const counts = { rows: imported.rows, cols: imported.cols };
      const text = imported.tabs
        ? I18n.t(imported.skipped ? 'status.xlsxImportedSheetsSkipped' : 'status.xlsxImportedSheets', { n: imported.sheets, skipped: imported.skipped })
        : imported.sheetCount > 1
          ? I18n.t('status.xlsxImportedSheet', Object.assign({ sheet: imported.sheetName, index: imported.sheetIndex + 1, total: imported.sheetCount }, counts))
          : I18n.t(singleKey || 'status.xlsxImported', counts);
      setStatus(text);
      return text;
    }

    // Import d'un fichier Markdown (js/markdown-import.js), « Importer un Markdown… » du menu « + », sur le modèle de l'import d'un classeur : le sélecteur s'ouvre dans
    // le clic, le fichier est lu et converti ensuite, et ce n'est qu'après (un fichier refusé ne coûte rien) qu'on demande de quitter le modèle courant s'il a des
    // modifications non enregistrées. Le résultat est un nouveau document, sans nom et pas encore enregistré, comme « Nouveau document » ; l'en-tête et le pied de page
    // que le fichier porte (ceux que l'export Markdown écrit) deviennent ceux du document.
    const MD_IMPORT_ACCEPT = '.md,.markdown,.mdown,.mkd,.txt,text/markdown,text/plain';
    const MD_IMPORT_ERRORS = { unreadable: 'status.mdImportUnreadable', empty: 'status.mdImportEmpty', tooBig: 'status.mdImportTooBig', library: 'status.mdImportLibrary' };
    function onImportMd() {
      if (isReadOnly()) return;
      GridXlsxImport.chooseFile(importMdFile, MD_IMPORT_ACCEPT);
    }

    // Le fichier Markdown choisi, par le sélecteur du menu « + » ou donné par GFS (importFileFromGfs). true : le document importé est à l'écran ; false : le fichier est refusé (l'erreur est dite dans le coin d'état) ou la
    // personne a répondu « Annuler » à la question d'enregistrement : rien n'a changé.
    async function importMdFile(file) {
      setStatus(I18n.t('status.mdImporting'));
      const imported = await readMdForImport(file);
      if (!imported) return false;
      if (hasEditsToConfirmBeforeLeaving()) {
        updateSaveStatus(); // la lecture est finie : « Lecture… » serait faux pendant la question
        if (!(await askBeforeLeaving())) return false;
      }
      const name = importedName(file);
      await saveImportedDocument(name, openImportedDocument(imported, name));
      return true;
    }

    // Lit le fichier et construit le document. null : le fichier est refusé (l'erreur est dite dans le coin d'état) ; rien d'autre ne se passe. `quiet` : rien ne se dit (« Importer » en coulisse, consigne GFS 111).
    async function readMdForImport(file, quiet = false) {
      try {
        return await MarkdownImport.fromFile(file);
      } catch (e) {
        reportMdImportError(e, quiet);
        return null;
      }
    }

    function reportMdImportError(e, quiet) {
      console.warn('[main] import Markdown impossible', e); // une erreur de la personne (mauvais fichier) ou du réseau, pas du widget
      const key = MD_IMPORT_ERRORS[e && e.code] || MD_IMPORT_ERRORS.unreadable;
      const text = I18n.t(key, { size: e && e.size ? importMegabytes(e.size) : '', max: e && e.max ? importMegabytes(e.max) : '' }); // importMegabytes : vers le haut, « 10,1 Mo (au plus 10 Mo) », jamais « 10 Mo (au plus 10 Mo) »
      if (quiet) refuseQuietly(quiet, text); else setStatus(text, true);
    }

    // Un nouveau document, au nom du fichier (enregistré juste après : saveImportedDocument) ; rend ce que le coin d'état en dit.
    function openImportedDocument(imported, name) {
      templateSelect.value = '';
      loadTemplateIntoEditor({ id: null, nom: name || '', contenu: imported.html, typeModele: 'document', marginsMm: null, suiviModifications: null, headerFooter: imported.headerFooter }, 'document');
      markAutosaveDirty();
      const text = mdImportedStatus(imported);
      setStatus(text);
      return text;
    }

    // Ce que le coin d'état dit d'un Markdown importé : les images locales qui n'ont pas été reprises et les {{Table.Colonne}} qui ne sont pas des variables de ce document
    // (laissées en texte), en une phrase quand il y a les deux (le coin d'état coupe ce qui dépasse, à droite).
    function mdImportedStatus(imported) {
      const images = imported.skippedImages || 0;
      const variables = imported.unknownVariables || 0;
      if (images && variables) return I18n.t('status.mdImportedImagesVariables', { images, variables });
      if (variables) return I18n.t('status.mdImportedVariables', { n: variables });
      return images ? I18n.t('status.mdImportedImages', { n: images }) : I18n.t('status.mdImported');
    }

    // Import d'un fichier HTML (js/html-import.js), « Importer un HTML… » du menu « + » (une page web enregistrée, un export de Word « Page web », un export HTML du widget), sur le modèle de l'import Markdown : le
    // sélecteur s'ouvre dans le clic, le fichier est lu ensuite, et ce n'est qu'après (un fichier refusé ne coûte rien) qu'on demande de quitter le modèle courant s'il a des modifications non enregistrées. Le résultat est
    // un nouveau document, sans nom et pas encore enregistré ; l'en-tête et le pied de page d'un export du widget deviennent ceux du document. Ce que l'éditeur n'a pas repris tel quel est dit dans une fenêtre, une ligne par genre.
    const HTML_IMPORT_ACCEPT = '.html,.htm,.xhtml,.zip,text/html,application/xhtml+xml,application/zip,application/x-zip-compressed';
    const HTML_IMPORT_ERRORS = { unreadable: 'status.htmlImportUnreadable', empty: 'status.htmlImportEmpty', tooBig: 'status.htmlImportTooBig', tooMuchText: 'status.htmlImportTooMuchText', noPage: 'status.htmlImportNoPage', library: 'status.htmlImportLibrary' };
    function onImportHtml() {
      if (isReadOnly()) return;
      GridXlsxImport.chooseFile(importHtmlFile, HTML_IMPORT_ACCEPT);
    }

    // Le fichier HTML choisi, par le sélecteur du menu « + », par le dépôt ou donné par GFS (importFileFromGfs). true : le document importé est à l'écran (et le compte rendu de ce qui n'a pas été repris, s'il y en a un, a été lu) ;
    // false : le fichier est refusé (l'erreur est dite dans le coin d'état) ou la personne a répondu « Annuler » à la question d'enregistrement : rien n'a changé.
    async function importHtmlFile(file, extras) {
      setStatus(I18n.t('status.htmlImporting'));
      const imported = await readHtmlForImport(file, extras);
      if (!imported) return false;
      if (hasEditsToConfirmBeforeLeaving()) {
        updateSaveStatus(); // la lecture est finie : « Lecture… » serait faux pendant la question
        if (!(await askBeforeLeaving())) return false;
      }
      const name = importedName(file, extras);
      await saveImportedDocument(name, openImportedHtml(imported, name));
      await tellHtmlImportReport(imported.report);
      return true;
    }

    // Lit le fichier et construit le document. null : le fichier est refusé (l'erreur est dite dans le coin d'état) ; rien d'autre ne se passe. `quiet` : rien ne se dit (« Importer » en coulisse, consigne GFS 111).
    async function readHtmlForImport(file, extras, quiet = false) {
      try {
        return await HtmlImport.fromFile(file, extras);
      } catch (e) {
        reportHtmlImportError(e, quiet);
        return null;
      }
    }

    function reportHtmlImportError(e, quiet) {
      console.warn('[main] import HTML impossible', e); // une erreur de la personne (mauvais fichier), pas du widget
      const key = HTML_IMPORT_ERRORS[e && e.code] || HTML_IMPORT_ERRORS.unreadable;
      const text = I18n.t(key, { size: e && e.size ? importMegabytes(e.size) : '', max: e && e.code === 'tooMuchText' ? thousands(e.max) : e && e.max ? importMegabytes(e.max) : '', chars: e && e.chars ? thousands(e.chars) : '' });
      if (quiet) refuseQuietly(quiet, text); else setStatus(text, true);
    }

    // Un nouveau document, au nom du fichier (enregistré juste après : saveImportedDocument) ; l'en-tête et le pied de page sont ceux d'un export du widget (sinon aucun) ; rend ce que le coin d'état en dit.
    function openImportedHtml(imported, name) {
      templateSelect.value = '';
      loadTemplateIntoEditor({ id: null, nom: name || '', contenu: imported.html, typeModele: 'document', marginsMm: null, suiviModifications: null, headerFooter: imported.headerFooter }, 'document');
      markAutosaveDirty();
      const text = I18n.t('status.htmlImported');
      setStatus(text);
      return text;
    }

    // Ce que l'import n'a pas repris tel quel, une ligne par genre ; rien à dire quand tout est arrivé.
    async function tellHtmlImportReport(report) {
      if (!report || !report.length) return;
      const lines = report.map(item => '• ' + I18n.t('html.import.report.' + item.key, { n: item.n }));
      await Dialogs.notice({ title: I18n.t('html.import.reportTitle'), message: I18n.t('html.import.reportIntro') + '\n' + lines.join('\n') });
      refocusEditorIfLost();
    }

    // Import d'un fichier PowerPoint (js/pptx-import.js), « Importer un PowerPoint… » du menu « + », sur le modèle des deux imports d'au-dessus : le sélecteur s'ouvre dans le clic, le fichier est lu ensuite, et ce n'est
    // qu'après (un fichier refusé ne coûte rien) qu'on demande de quitter le modèle courant s'il a des modifications non enregistrées. Le résultat est une nouvelle présentation, sans nom et pas encore enregistrée, comme
    // « Nouvelle présentation », avec la page des diapositives du fichier ; ce que l'éditeur n'a pas pu reprendre tel quel est dit dans une fenêtre. Une présentation est l'extension « diapositives » : sans elle, la ligne est
    // grisée et son clic explique, comme celui de « Nouvelle présentation ».
    const PPTX_IMPORT_ACCEPT = '.pptx,.ppsx,.potx,application/vnd.openxmlformats-officedocument.presentationml.presentation';
    const PPTX_IMPORT_ERRORS = { unreadable: 'status.pptxImportUnreadable', legacy: 'status.pptxImportLegacy', empty: 'status.pptxImportEmpty', tooBig: 'status.pptxImportTooBig', library: 'status.pptxImportLibrary' };
    const ODP_IMPORT_ERRORS = { unreadable: 'status.odpImportUnreadable', wrongType: 'status.odpImportUnreadable', encrypted: 'status.odtImportEncrypted', empty: 'status.odpImportEmpty', tooBig: 'status.odpImportTooBig', fileTooBig: 'status.odpImportTooBig', library: 'status.odpImportLibrary' };
    // Les deux genres de présentation : le moteur (js/pptx-import.js, js/odp-import.js), leurs phrases du coin d'état, leurs erreurs, le nom qu'ils portent dans les mesures, la fenêtre de ce qui n'a pas été repris.
    const PRESENTATION_FLAVORS = {
      pptx: {
        engines: ['pptxImport'], module: () => PptxImport, perf: 'PowerPoint', errors: PPTX_IMPORT_ERRORS, tell: (imported, file) => tellPptxImportReport(imported, file),
        keys: { reading: 'status.pptxImporting', progress: 'status.pptxImportingProgress', busy: 'status.pptxImportBusy', imported: 'status.pptxImported' },
      },
      odp: {
        engines: ['odpImport'], module: () => OdpImport, perf: 'OpenDocument', errors: ODP_IMPORT_ERRORS, tell: imported => tellOdpImportReport(imported),
        keys: { reading: 'status.odpImporting', progress: 'status.odpImportingProgress', busy: 'status.odpImportBusy', imported: 'status.odpImported' },
      },
    };
    function onImportPptx() {
      if (isReadOnly()) return;
      if (!SlidesEntry.isAvailable()) { SlidesEntry.ensureFor(SlidesEntry.TYPE); return; }
      GridXlsxImport.chooseFile(importPptxFile, PPTX_IMPORT_ACCEPT);
    }

    // Le fichier PowerPoint choisi, par le sélecteur du menu « + » ou donné par GFS (importFileFromGfs). true : la présentation importée est à l'écran (et le rapport de ce qui n'a pas été repris, s'il y en a un, a été
    // lu) ; false : l'extension « diapositives » manque ou ne se charge pas (la fenêtre qui l'explique s'est ouverte, comme au clic de la ligne grisée), le fichier est refusé (l'erreur est dite dans le coin d'état) ou la
    // personne a répondu « Annuler » à la question d'enregistrement : rien n'a changé.
    // La lecture d'un gros fichier avance par tranches (js/pptx-import.js : la page répond pendant ce temps) : un second import lancé en route est refusé en le disant, et le compteur du coin d'état
    // suit les diapositives lues. La pose dans l'éditeur se fait aussi par tranches (js/import-placing.js). Tout du long un voile verrouille le panneau et dit où en est l'import - lecture, mise en place,
    // enregistrement - avec une barre ; il n'apparaît qu'après une demi-seconde (un petit fichier ne le voit pas), se retire devant la question d'enregistrement, et porte « Annuler l'import » tant que le
    // fichier se lit (rien n'a encore changé).
    let pptxImporting = false;
    // La part de la barre de chaque étape : la lecture est de loin la plus longue (150 diapositives de photos : 14 s de lecture, 5 de mise en place) ; la mise en page finale a la sienne, qu'elle remplit
    // étape après étape (ImportPlacing.closingText) ; le reste est l'enregistrement.
    const PPTX_STEP_READ = 0.6;
    const PPTX_STEP_PLACE = 0.25;
    const PPTX_STEP_CLOSE = 0.1;
    // Une présentation vient de PowerPoint (.pptx : js/pptx-import.js) ou d'un logiciel libre (.odp, OpenDocument : js/odp-import.js) : la même voie, le même voile, la même pose, le même compte rendu ; chaque genre apporte
    // son moteur, ses phrases et la fenêtre de ce qu'il n'a pas repris.
    const importPptxFile = file => importPresentationFile(file, PRESENTATION_FLAVORS.pptx);
    const importOdpFile = file => importPresentationFile(file, PRESENTATION_FLAVORS.odp);
    async function importPresentationFile(file, flavor) {
      if (pptxImporting) { setStatus(I18n.t(flavor.keys.busy), true); return false; }
      pptxImporting = true;
      const progress = ImportPlacing.begin();
      try {
        // Le code de l'extension (la bande des diapositives) arrive avant que la présentation s'ouvre : un échec le dit, et rien n'a changé.
        if (!SlidesEntry.isAvailable()) updateSaveStatus();   // la fenêtre qui explique va s'ouvrir : « Lecture… » serait faux derrière elle
        if (!(await SlidesEntry.ensureFor(SlidesEntry.TYPE))) { updateSaveStatus(); return false; }   // l'explication a été lue (ou le code ne s'est pas chargé) : « Lecture… » serait faux
        const reading = I18n.t(flavor.keys.reading);
        setStatus(reading);
        progress.update(reading, 0);
        PerfTrace.mark('import ' + flavor.perf + ' : lecture', { octets: file.size });
        const run = { cancelled: false, fraction: 0 };
        progress.allowCancel(() => {
          run.cancelled = true;
          progress.allowCancel(null);
          progress.update(I18n.t('importPlacing.cancelling'), run.fraction);
        });
        const imported = await readPresentationForImport(flavor, file, progress, run);
        progress.allowCancel(null);
        if (run.cancelled && imported) { setStatus(I18n.t('status.pptxImportCancelled')); return false; } // « Annuler » arrivé avec la dernière diapositive : rien n'est posé
        if (!imported) return false;
        PerfTrace.mark('import ' + flavor.perf + ' : lu', { diapositives: imported.slideCount, texteMo: Math.round(ImportPlacing.slidesOf(imported).reduce((sum, text) => sum + text.length, 0) / 104857.6) / 10 });
        if (hasEditsToConfirmBeforeLeaving()) {
          progress.suspend();
          updateSaveStatus(); // la lecture est finie : « Lecture… » serait faux pendant la question
          if (!(await askBeforeLeaving())) return false;
        }
        PerfTrace.mark('import ' + flavor.perf + ' : mise en place');
        await placeImportedPresentation(imported, progress, file, flavor);
        PerfTrace.mark('import ' + flavor.perf + ' : en place');
        const quiet = await progress.settle();   // le voile ne part pas avant que la page soit calme (js/import-placing.js:whenQuiet)
        if (quiet) PerfTrace.mark('import ' + flavor.perf + ' : page calme', quiet);
        progress.end();
        await flavor.tell(imported, file);   // la fenêtre du rapport prend le focus et le rend à l'éditeur en se fermant
        return true;
      } finally {
        progress.end();
        // Le voile, la question « Modifications non enregistrées » ou un fichier refusé ne rendent pas le focus à l'éditeur : c'est ici qu'il le retrouve, jamais avant la fenêtre du rapport (la reprise du focus
        // de l'éditeur est différée d'une image, elle passerait devant le bouton « Fermer »).
        refocusEditorIfLost();
        pptxImporting = false;
      }
    }

    // Rend la main au navigateur le temps d'une image (le message d'état posé juste avant se peint) ; ne dépasse jamais 100 ms (un onglet caché ne peint rien).
    function afterPaint() {
      return new Promise((resolve) => {
        let done = false;
        const go = () => { if (!done) { done = true; resolve(); } };
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(go, 0));
        setTimeout(go, 100);
      });
    }

    // Lit le fichier et construit la présentation. null : le fichier est refusé (l'erreur est dite dans le coin d'état) ou l'import est annulé ; rien d'autre ne se passe.
    async function readPresentationForImport(flavor, file, progress, run) {
      try {
        await ExportEngines.ensure(flavor.engines).catch((e) => { throw Object.assign(new Error('moteur d’import indisponible'), { code: 'library', cause: e }); });
        return await flavor.module().fromFile(file, {
          shouldStop: () => run.cancelled,
          onProgress: ({ done, total }) => {
            const text = I18n.t(flavor.keys.progress, { done, total });
            setStatus(text);
            run.fraction = PPTX_STEP_READ * done / Math.max(total, 1);
            if (!run.cancelled) progress.update(text, run.fraction);
          },
        });
      } catch (e) {
        if (e && e.code === 'cancelled') { setStatus(I18n.t('status.pptxImportCancelled')); return null; }
        reportPresentationImportError(flavor, e);
        return null;
      }
    }

    // La phrase d'une présentation refusée : celle du coin d'état, et celle que GFS redit en coulisse.
    function presentationImportErrorText(flavor, e) {
      const key = flavor.errors[e && e.code] || flavor.errors.unreadable;
      return I18n.t(key, { size: e && e.size ? importMegabytes(e.size) : '', max: e && e.max ? importMegabytes(e.max) : '' });
    }

    function reportPresentationImportError(flavor, e) {
      console.warn('[main] import de présentation impossible', e); // une erreur de la personne (mauvais fichier) ou du réseau, pas du widget
      setStatus(presentationImportErrorText(flavor, e), true);
    }

    // Une nouvelle présentation, sans nom et pas encore enregistrée, comme « Nouvelle présentation » ; sa page est celle des diapositives du fichier (taille, sens, marges). Les premières diapositives se posent par
    // le chemin habituel (type, page, bande), les autres À LA SUITE, une à une, la page reprenant la main entre deux (ImportPlacing) ; chaque texte est libéré dès que sa diapositive est posée.
    // La présentation est enregistrée dans Grist DÈS QUE sa mise en place est finie, sous le nom du fichier, quelle que soit sa taille (10/11 pour un gros fichier, « enregistrer le modèle au fil de l'import » ; 20/11
    // pour tous, comme les autres imports : saveImportedDocument) : le document est dans la liste avant que quoi que ce soit d'autre se passe, et l'enregistrement automatique prend le relais.
    async function placeImportedPresentation(imported, progress, file, flavor) {
      const keepName = importedName(file);
      const texts = ImportPlacing.slidesOf(imported);
      const total = texts.length;
      const note = (placed) => {
        const text = I18n.t('status.pptxPlacingProgress', { done: placed, total });
        setStatus(text);
        progress.update(text, PPTX_STEP_READ + PPTX_STEP_PLACE * placed / Math.max(total, 1));
      };
      note(0);
      await afterPaint();
      templateSelect.value = '';
      // Les premières diapositives (ou, si elles sont énormes, le début de la première) par le chemin habituel, le reste par pas : ImportPlacing.takeFirst.
      const head = ImportPlacing.takeFirst(texts);
      loadTemplateIntoEditor({ id: null, nom: keepName, contenu: head.first, typeModele: SlidesEntry.TYPE, marginsMm: imported.page, suiviModifications: null, headerFooter: null }, SlidesEntry.TYPE);
      note(head.started);
      // La mise en page finale, étape par étape : le voile dit laquelle est en cours et la barre avance avec elles (une étape longue - remontrer un très gros texte masqué pendant la pose - se voit nommée).
      const closing = (info) => {
        const text = ImportPlacing.closingText(info);
        setStatus(text);
        progress.update(text, PPTX_STEP_READ + PPTX_STEP_PLACE + PPTX_STEP_CLOSE * ImportPlacing.closingShare(info), !info.done);
      };
      const failed = head.pieces.length ? await ImportPlacing.appendSlides(head.pieces, () => {}, { covered: progress.isShown, markers: head.leads, tail: head.first, onStep: info => note(Math.min(total, head.started + info.markers)), onClosing: closing }) : 0;
      if (failed) {
        const item = imported.report.find(entry => entry.key === 'unreadable');
        if (item) item.n += failed; else imported.report.push({ key: 'unreadable', n: failed });
      }
      markAutosaveDirty();
      const described = I18n.t(flavor.keys.imported, { n: imported.slideCount });
      setStatus(described);
      if (!keepName) { setStatus(described + ' ' + I18n.t('status.importNameIt')); return; }
      const saving = I18n.t('importPlacing.saving');
      setStatus(saving);
      progress.update(saving, PPTX_STEP_READ + PPTX_STEP_PLACE + PPTX_STEP_CLOSE);
      // le texte du document s'écrit d'avance, par tranches : l'enregistrement le trouve prêt ; s'il échoue, l'enregistrement le refait lui-même, d'un bloc
      await ImportPlacing.prepareSave().catch(error => console.warn('[main] import de présentation : texte non préparé d’avance', error));
      await saveImportedDocument(keepName, described);   // dit lui-même son échec dans le coin d'état : le document reste alors « à enregistrer »
      PerfTrace.mark('import ' + flavor.perf + ' : enregistré', { id: Templates.getCurrentId() });
    }

    // Ce que l'import n'a pas repris tel quel, une ligne par genre d'objet ; rien à dire quand tout est arrivé. Chaque ligne se déplie (js/import-report.js) pour dire où (les diapositives, le masque) et quoi (les noms), et
    // « Copier le détail » met tout en texte, avec les mesures du fichier et le décor de chaque masque et mise en page : de quoi décider quoi reprendre en priorité (11/11, « un moyen d'itérer »).
    async function tellPptxImportReport(imported, file) {
      const report = imported && imported.report;
      if (!report || !report.length) return;
      const headline = item => I18n.t('pptx.import.report.' + item.key, { n: item.n, max: PptxImport.MAX_SLIDES });
      const entries = report.map(item => ({ headline: headline(item), lines: ImportReport.detailLines(item) }));
      const copied = report.map(item => ({ headline: headline(item), lines: ImportReport.detailLines(item, { slides: ImportReport.SLIDES_COPIED, names: ImportReport.NAMES_COPIED }) }));
      await ImportReport.show({ title: I18n.t('pptx.import.reportTitle'), intro: I18n.t('pptx.import.reportIntro'), entries, text: pptxReportText(imported, file, copied) });
      refocusEditorIfLost();
    }

    // Le texte que « Copier le détail » met dans le presse-papiers : l'en-tête (le fichier, ses mesures, celles de la page), chaque ligne du rapport avec son détail, puis le décor du masque et de chaque mise en page.
    function pptxReportText(imported, file, entries) {
      const stats = imported.stats;
      const header = [I18n.t('importReport.text.title')];
      if (file && file.name) header.push(I18n.t('importReport.text.file', { name: file.name, size: importMegabytes(file.size || 0) }));
      if (stats) {
        header.push(I18n.t('importReport.text.facts', { slides: stats.slides, objects: stats.objects, images: stats.images, imageSize: importMegabytes(stats.imageBytes), seconds: Math.round(stats.ms / 100) / 10 }) + (stats.heavy ? ' ; ' + I18n.t('importReport.text.heavy') : ''));
      }
      if (typeof PerfTrace !== 'undefined' && PerfTrace.summary) header.push(I18n.t('importReport.text.perf', { summary: PerfTrace.summary('import PowerPoint') }));
      const footer = [];
      if (stats && stats.holders && stats.holders.length) {
        footer.push(I18n.t('importReport.text.decors'));
        const mapsSeen = new Map();
        stats.holders.forEach((holder) => {
          footer.push('- ' + I18n.t('importReport.text.decor', { label: holder.label, objects: holder.objects, summary: holder.summary }) + (holder.skipped ? ' ; ' + I18n.t('importReport.text.skipped', { max: PptxImport.MAX_DECOR_OBJECTS }) : ''));
          pptxDebugLines(holder, mapsSeen).forEach(line => footer.push(line));
        });
      }
      // Les graphiques que le module a dessinés (`drawn`) portent leurs chiffres : seuls ceux qui sont restés un tableau de chiffres sont redits ici.
      const chartsLeft = stats && stats.charts ? stats.charts.filter(model => !model.drawn) : [];
      if (chartsLeft.length) {
        footer.push(I18n.t('importReport.text.charts') + ' :');
        chartsLeft.forEach(model => footer.push('  ' + JSON.stringify(model)));
      }
      if (stats && stats.probes && stats.probes.length) {   // DÉBOGAGE TEMPORAIRE (23/11, voir js/pptx-import.js `probe`)
        footer.push(I18n.t('importReport.debug') + ' : probes');
        stats.probes.forEach(line => footer.push('  ' + line));
      }
      return ImportReport.plainText({ header, intro: I18n.t('importReport.text.lost'), entries, footer });
    }

    // DÉBOGAGE TEMPORAIRE (11/11, à retirer avant la sortie avec `decorDebug` de js/pptx-import.js et `importReport.debug`) : le concret d'un décor, en lignes techniques sous celle du masque ou de la mise en page - le fichier,
    // les diapositives, les groupes (boîte en % de la page), les images, les couleurs, les points de tracé, et la carte de la page ; une carte déjà donnée n'est pas redite.
    function pptxDebugLines(holder, mapsSeen) {
      const debug = holder.debug;
      if (!debug) return [];
      const box = rect => 'x=' + rect.x + '% y=' + rect.y + '% w=' + rect.w + '% h=' + rect.h + '%';
      const out = ['    ' + I18n.t('importReport.debug') + ' : file=' + debug.file + ' slides=' + (debug.slides.join(',') || '-') + ' points=' + debug.points + ' (max ' + debug.mostPoints + ') tiny=' + debug.tiny + ' outside=' + debug.outside + ' colors=' + (debug.colors.map(([color, n]) => color + '×' + n).join(' ') || '-')];
      debug.groups.forEach(group => out.push('      group "' + group.name + '" : ' + group.shapes + ' shapes ' + box(group)));
      if (debug.loose) out.push('      loose shapes : ' + debug.loose.shapes + ' ' + box(debug.loose));
      debug.pictures.forEach(pic => out.push('      picture "' + pic.name + '" : ' + box(pic)));
      const map = debug.map.join('\n');
      if (mapsSeen.has(map)) out.push('      map : same as ' + mapsSeen.get(map));
      else { mapsSeen.set(map, debug.file); out.push('      map (. 1 : 2-3 * 4-9 # 10+ shapes per cell) :'); debug.map.forEach(row => out.push('      ' + row)); }
      return out;
    }

    // Import d'un fichier Word (js/docx-import.js), « Importer un Word… » du menu « + », sur le modèle de l'import PowerPoint : le sélecteur s'ouvre dans le clic, le fichier est lu ensuite, et ce n'est qu'après (un fichier
    // refusé ne coûte rien) qu'on demande de quitter le modèle courant s'il a des modifications non enregistrées. Le résultat est un nouveau document, sans nom et pas encore enregistré, avec la page, les en-têtes
    // et les pieds de page du fichier ; ce que l'éditeur n'a pas pu reprendre tel quel est dit dans une fenêtre, une ligne par genre.
    const DOCX_IMPORT_ACCEPT = '.docx,.docm,.dotx,.dotm,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const DOCX_IMPORT_ERRORS = { unreadable: 'status.docxImportUnreadable', legacy: 'status.docxImportLegacy', empty: 'status.docxImportEmpty', tooBig: 'status.docxImportTooBig', library: 'status.docxImportLibrary' };
    function onImportDocx() {
      if (isReadOnly()) return;
      GridXlsxImport.chooseFile(importDocxFile, DOCX_IMPORT_ACCEPT);
    }

    // Le fichier Word choisi, par le sélecteur du menu « + » ou donné par GFS (importFileFromGfs). true : le document importé est à l'écran (et le compte rendu de ce qui n'a pas été repris, s'il y en a un, a été lu) ; false : le fichier est refusé (l'erreur
    // est dite dans le coin d'état) ou la personne a répondu « Annuler » à la question d'enregistrement : rien n'a changé.
    async function importDocxFile(file) {
      setStatus(I18n.t('status.docxImporting'));
      const imported = await readDocxForImport(file);
      if (!imported) return false;
      if (hasEditsToConfirmBeforeLeaving()) {
        updateSaveStatus(); // la lecture est finie : « Lecture… » serait faux pendant la question
        if (!(await askBeforeLeaving())) return false;
      }
      const name = importedName(file);
      await saveImportedDocument(name, openImportedDocx(imported, undefined, name));
      await tellDocxImportReport(imported.report);
      return true;
    }

    // Lit le fichier et construit le document. null : le fichier est refusé (l'erreur est dite dans le coin d'état) ; rien d'autre ne se passe. `quiet` : rien ne se dit (« Importer » en coulisse, consigne GFS 111).
    async function readDocxForImport(file, quiet = false) {
      try {
        await ExportEngines.ensure('docxImport').catch((e) => { throw Object.assign(new Error('moteur d’import indisponible'), { code: 'library', cause: e }); });
        return await DocxImport.fromFile(file);
      } catch (e) {
        reportDocxImportError(e, quiet);
        return null;
      }
    }

    function reportDocxImportError(e, quiet) {
      console.warn('[main] import Word impossible', e); // une erreur de la personne (mauvais fichier) ou du réseau, pas du widget
      const key = DOCX_IMPORT_ERRORS[e && e.code] || DOCX_IMPORT_ERRORS.unreadable;
      const text = I18n.t(key, { size: e && e.size ? importMegabytes(e.size) : '', max: e && e.max ? importMegabytes(e.max) : '' });
      if (quiet) refuseQuietly(quiet, text); else setStatus(text, true);
    }

    // Un nouveau document, au nom du fichier (enregistré juste après : saveImportedDocument) ; sa page (format, sens, marges) et ses en-têtes et pieds de page sont ceux du fichier ; rend ce que le coin d'état en dit.
    function openImportedDocx(imported, statusKey, name) {
      templateSelect.value = '';
      // Les modifications suivies du fichier (auteur et date) restent en attente de validation ; ses commentaires sont marqués dans le texte, leurs messages attendent le premier enregistrement (ils vont dans la table
      // des fils, qui a besoin du numéro du modèle : adoptStaged, plus bas).
      loadTemplateIntoEditor({ id: null, nom: name || '', contenu: imported.html, typeModele: 'document', marginsMm: imported.page, suiviModifications: imported.suiviModifications || null, headerFooter: imported.headerFooter }, 'document');
      // Les images flottantes de Word prennent leur place sur la page une fois le texte posé et paginé (leur repère est celui de Word : la page, la marge, le paragraphe...).
      // Importé pendant la Lecture, le document y est déjà dessiné avec les positions brutes du fichier : une fois les images posées, la Lecture se redessine à leur place de Word.
      if (imported.anchors && imported.anchors.length && HeaderFooterPreview.settleImportedAnchors() && getCurrentMode() === 'read') renderReader();
      Comments.stageImported(imported.comments);
      markAutosaveDirty();
      const text = I18n.t(statusKey || 'status.docxImported');
      setStatus(text);
      return text;
    }

    // Ce que l'import n'a pas repris tel quel, une ligne par genre ; rien à dire quand tout est arrivé.
    async function tellDocxImportReport(report) {
      if (!report || !report.length) return;
      const lines = report.map(item => '• ' + I18n.t('docx.import.report.' + item.key, { n: item.n }));
      await Dialogs.notice({ title: I18n.t('docx.import.reportTitle'), message: I18n.t('docx.import.reportIntro') + '\n' + lines.join('\n') });
      refocusEditorIfLost();
    }

    // Import d'un fichier OpenDocument (js/odt-import.js), « Importer un OpenDocument… » du menu « + » : même voie que Word - le sélecteur s'ouvre dans le clic, le fichier est lu ensuite, la question d'enregistrement ne vient
    // qu'après une lecture réussie, le résultat est un nouveau document sans nom et pas encore enregistré, et ce que l'éditeur n'a pas repris tel quel est dit dans une fenêtre. Le fichier dit son genre : un texte (.odt, son
    // modèle .ott, le .fodt) suit cette voie, un tableur (.ods) celle de la grille (importOdsFile), une présentation (.odp) celle des diapositives (importOdpFile) ; un dessin est refusé en le disant.
    const ODF_IMPORT_ACCEPT = '.odt,.ott,.fodt,.ods,.ots,.fods,.odp,.otp,.fodp,application/vnd.oasis.opendocument.text,application/vnd.oasis.opendocument.text-template,application/vnd.oasis.opendocument.spreadsheet,application/vnd.oasis.opendocument.spreadsheet-template,application/vnd.oasis.opendocument.presentation,application/vnd.oasis.opendocument.presentation-template';
    const ODF_IMPORT_ERRORS = { unreadable: 'status.odtImportUnreadable', encrypted: 'status.odtImportEncrypted', empty: 'status.odtImportEmpty', tooBig: 'status.odtImportTooBig', library: 'status.odtImportLibrary' };
    const ODF_KIND_NAMES = { graphics: 'status.odtImportKindDrawing' };
    function onImportOdf() {
      if (isReadOnly()) return;
      GridXlsxImport.chooseFile(importOdfFile, ODF_IMPORT_ACCEPT);
    }

    async function importOdfFile(file) {
      setStatus(I18n.t('status.odtImporting'));
      const kind = await odfKindOf(file);
      if (kind === 'spreadsheet') return importOdsFile(file);
      if (kind === 'presentation') return importOdpFile(file);
      const imported = await readOdfForImport(file);
      if (!imported) return false;
      if (hasEditsToConfirmBeforeLeaving()) {
        updateSaveStatus(); // la lecture est finie : « Lecture… » serait faux pendant la question
        if (!(await askBeforeLeaving())) return false;
      }
      const name = importedName(file);
      await saveImportedDocument(name, openImportedDocx(imported, 'status.odtImported', name));
      await tellOdfImportReport(imported.report);
      return true;
    }

    // Le genre d'un fichier OpenDocument (`text`, `spreadsheet`, `presentation`...), lu sans le défaire : le texte et le tableur n'ont pas le même moteur ni le même résultat (un document, une grille). '' : le fichier ne le dit pas, le moteur du texte le juge.
    async function odfKindOf(file) {
      try {
        return await ExportCommon.Odf.kindOf(await file.arrayBuffer());
      } catch (e) {
        return '';
      }
    }

    // Un tableur OpenDocument (.ods, son modèle .ots, le .fods), par la même ligne « Importer un OpenDocument… » : le moteur de js/ods-import.js, la même suite que l'import d'un classeur Excel - une liste des feuilles quand il en a plusieurs, la
    // question d'enregistrement après une lecture réussie, une nouvelle grille sans nom et pas encore enregistrée, et ce que la grille n'a pas repris dit dans une fenêtre.
    // `severalSheets` ne vient que de « Importer » en coulisse (`onlyBuildableSheet`).
    const ODS_IMPORT_ERRORS = { unreadable: 'status.odtImportUnreadable', wrongType: 'status.odtImportUnreadable', encrypted: 'status.odtImportEncrypted', empty: 'status.odsImportEmpty', tooBig: 'status.xlsxImportTooBig', fileTooBig: 'status.odtImportTooBig', library: 'status.odtImportLibrary', severalSheets: 'status.odsImportSeveralSheets' };
    async function importOdsFile(file) {
      const imported = await readOdsForImport(file);
      if (!imported) return false;
      if (hasEditsToConfirmBeforeLeaving() && !(await askBeforeLeaving())) { updateSaveStatus(); return false; }
      const name = importedName(file);
      await saveImportedDocument(name, openImportedGrid(imported, 'status.odsImported', name));
      await tellXlsxImportReport(imported.report, imported.figures);
      return true;
    }

    // `quiet` (« Importer » en coulisse, consigne GFS 111) : aucune liste ne s'ouvre et rien ne se dit - un tableur à plusieurs feuilles donne sa seule feuille qui a des cases (`onlyBuildableSheet`), un refus rend null (et dit sa phrase à `quiet` quand c'est une fonction).
    async function readOdsForImport(file, quiet = false) {
      let chosen = null; // la feuille choisie, quand le tableur en a plusieurs : une erreur la nomme
      try {
        await ExportEngines.ensure('odsImport').catch((e) => { throw Object.assign(new Error('moteur d’import indisponible'), { code: 'library', cause: e }); });
        const book = await OdsImport.openFile(file);
        let index = 0;
        if (book.sheets.length > 1 && quiet) return onlyBuildableSheet(book);
        if (book.sheets.length > 1) {
          setStatus('');
          const picked = await GridXlsxImport.chooseSheet(book.sheets, { anchor: () => document.getElementById('btn-new').getBoundingClientRect() });
          if (picked === null) { updateSaveStatus(); refocusEditorIfLost(); return null; }
          index = picked;
          chosen = book.sheets[index].name;
        }
        return book.build(index, { lang: I18n.getLang() });
      } catch (e) {
        console.warn('[main] import tableur OpenDocument impossible', e); // une erreur de la personne (mauvais fichier) ou du réseau, pas du widget
        const key = e && e.code === 'empty' && chosen !== null ? 'status.xlsxImportEmptySheet' : (ODS_IMPORT_ERRORS[e && e.code] || ODS_IMPORT_ERRORS.unreadable);
        const text = I18n.t(key, importErrorVars(e, chosen));
        if (quiet) refuseQuietly(quiet, text); else setStatus(text, true);
        return null;
      }
    }

    // Lit le fichier et construit le document. null : le fichier est refusé (l'erreur est dite dans le coin d'état) ; rien d'autre ne se passe. `quiet` : rien ne se dit (« Importer » en coulisse, consigne GFS 111).
    async function readOdfForImport(file, quiet = false) {
      try {
        await ExportEngines.ensure('odtImport').catch((e) => { throw Object.assign(new Error('moteur d’import indisponible'), { code: 'library', cause: e }); });
        return await OdtImport.fromFile(file);
      } catch (e) {
        console.warn('[main] import OpenDocument impossible', e); // une erreur de la personne (mauvais fichier) ou du réseau, pas du widget
        const text = e && e.code === 'wrongType'
          ? I18n.t('status.odtImportOtherKind', { kind: I18n.t(ODF_KIND_NAMES[e.kind] || 'status.odtImportKindOther') })
          : I18n.t(ODF_IMPORT_ERRORS[e && e.code] || ODF_IMPORT_ERRORS.unreadable, { size: e && e.size ? importMegabytes(e.size) : '', max: e && e.max ? importMegabytes(e.max) : '' });
        if (quiet) refuseQuietly(quiet, text); else setStatus(text, true);
        return null;
      }
    }

    // Ce que l'import n'a pas repris tel quel, une ligne par genre ; rien à dire quand tout est arrivé.
    async function tellOdfImportReport(report) {
      if (!report || !report.length) return;
      const lines = report.map(item => '• ' + I18n.t('odt.import.report.' + item.key, { n: item.n }));
      await Dialogs.notice({ title: I18n.t('odt.import.reportTitle'), message: I18n.t('odt.import.reportIntro') + '\n' + lines.join('\n') });
      refocusEditorIfLost();
    }

    // Ce que l'import d'une présentation OpenDocument n'a pas repris tel quel, une ligne par genre (les genres que le texte d'un objet compte ont les mots de l'import des documents) ; rien à dire quand tout est arrivé.
    async function tellOdpImportReport(imported) {
      const report = imported && imported.report;
      if (!report || !report.length) return;
      const lines = report.map(item => '• ' + (item.scope === 'odt' ? I18n.t('odt.import.report.' + item.key, { n: item.n }) : I18n.t('odp.import.report.' + item.key, { n: item.n, max: OdpImport.MAX_SLIDES })));
      await Dialogs.notice({ title: I18n.t('odp.import.reportTitle'), message: I18n.t('odp.import.reportIntro') + '\n' + lines.join('\n') });
      refocusEditorIfLost();
    }

    // --- « Importer » en coulisse : les pièces (la fonction `importQuietly` est plus bas) ---
    // La seule feuille d'un tableur OpenDocument qui a des cases. Une grille n'a qu'une feuille (ni onglets ici) et, en coulisse, rien n'est coupé en silence (consigne 142 de GFS) : une feuille vide est passée, mais si PLUSIEURS feuilles ont des cases (ou que la seule qui en a
    // est trop grande), le refus le dit ('severalSheets', ou l'erreur de la feuille trop grande). L'erreur de la dernière feuille vide quand aucune ne convient.
    function onlyBuildableSheet(book) {
      let found = null;
      let failure = null;   // l'erreur de ce qui n'a pas pu se lire : une feuille trop grande (elle a des cases), sinon une feuille vide
      let withCells = 0;
      for (let at = 0; at < book.sheets.length; at++) {
        try {
          const built = book.build(at, { lang: I18n.getLang() });
          withCells++;
          found = found || built;
        } catch (e) {
          if (e && e.code === 'tooBig') { withCells++; failure = e; } else if (e && e.code === 'empty') failure = failure || e; else throw e;
        }
      }
      if (withCells > 1) throw Object.assign(new Error('Plusieurs feuilles ont des cases.'), { code: 'severalSheets' });
      if (found) return found;
      throw failure;
    }

    // Lit une présentation (PowerPoint, OpenDocument) sans voile ni compteur du coin d'état ; null : refusée (et `refuse(phrase)` reçoit celle que l'écran aurait dite).
    async function readPresentationQuietly(flavor, file, refuse) {
      try {
        await ExportEngines.ensure(flavor.engines).catch((e) => { throw Object.assign(new Error('moteur d’import indisponible'), { code: 'library', cause: e }); });
        return await flavor.module().fromFile(file, { shouldStop: () => false, onProgress: () => {} });
      } catch (e) {
        console.warn('[main] import de présentation en coulisse impossible', e);
        refuseQuietly(refuse, presentationImportErrorText(flavor, e));
        return null;
      }
    }

    // Ce que chaque genre de fichier donne au modèle qu'on range : { contenu, typeModele, margins, headerFooter, suiviModifications, comments }, ce que `loadTemplateIntoEditor` aurait reçu (openImportedGrid, openImportedDocument, openImportedHtml, openImportedDocx,
    // placeImportedPresentation) ; null : le fichier est refusé - et `refuse(phrase)` a reçu celle que l'écran aurait dite (consigne 142 de GFS), sauf pour un fichier que les lectures rendent sans contenu.
    async function buildQuietly(kind, file, extras, refuse) {
      const grid = imported => (imported ? { contenu: imported.html, typeModele: GridEditor.TYPE } : null);
      const plain = imported => (imported ? { contenu: imported.html, typeModele: 'document', headerFooter: imported.headerFooter || null } : null);   // Markdown, HTML : ni page ni suivi à eux
      const word = imported => (imported ? { contenu: imported.html, typeModele: 'document', margins: imported.page || null, headerFooter: imported.headerFooter || null, suiviModifications: imported.suiviModifications || null, comments: imported.comments || null } : null);
      const presentation = async (flavor) => {
        // Sans l'extension « diapositives » la présentation ne s'ouvrirait pas : rien n'est écrit (aucune fenêtre n'explique : la phrase du refus le dit à GFS).
        if (!SlidesEntry.isAvailable()) { refuseQuietly(refuse, I18n.t('gfs.quiet.slides', { extension: I18n.t('extension.diapositives.name') })); return null; }
        const imported = await readPresentationQuietly(flavor, file, refuse);
        if (!imported) return null;
        return { contenu: ImportPlacing.slidesOf(imported).join(ImportPlacing.PAGE_BREAK), typeModele: SlidesEntry.TYPE, margins: SlidesEntry.pageFor(SlidesEntry.TYPE, imported.page || null) };
      };
      switch (kind) {
        case 'excel': return grid(await readXlsxForImport(file, refuse));
        case 'markdown': return plain(await readMdForImport(file, refuse));
        case 'html': return plain(await readHtmlForImport(file, extras, refuse));
        case 'word': return word(await readDocxForImport(file, refuse));
        case 'powerpoint': return presentation(PRESENTATION_FLAVORS.pptx);
        case 'opendocument': {
          const odfKind = await odfKindOf(file);
          if (odfKind === 'spreadsheet') return grid(await readOdsForImport(file, refuse));
          if (odfKind === 'presentation') return presentation(PRESENTATION_FLAVORS.odp);
          return word(await readOdfForImport(file, refuse));
        }
        default: refuseQuietly(refuse, I18n.t('gfs.quiet.unknownKind')); return null;
      }
    }

    // « Importer » en coulisse (js/gfs-open.js, consigne GFS 111 : un fichier déposé dans l'explorateur de GFS, `raison: importer-en-coulisse`). Le fichier est lu par les lectures du menu « + » (mêmes moteurs, mêmes refus) et devient un modèle
    // ENREGISTRÉ sous son nom sans la terminaison (« nom (2) » si le nom est pris : Templates.uniqueName), ce qu'un premier « Enregistrer » aurait écrit - mais SANS RIEN MONTRER, rien demander et sans toucher à ce que l'éditeur contient :
    // aucune fenêtre, aucune phrase du coin d'état, aucun focus, aucune question « Enregistrer / Abandonner / Annuler » (le modèle ouvert, même modifié, reste ouvert et intact : le texte importé n'entre jamais dans l'éditeur, il est écrit tel que
    // les lectures le donnent ; ni le modèle courant, ni ses commentaires, ni son suivi, ni sa page ne bougent). Un classeur à plusieurs feuilles donne toutes ses feuilles (un tableur OpenDocument, la première qui a de quoi s'importer) ; une présentation
    // (PowerPoint, OpenDocument) ne se range que si l'extension « diapositives » est là. Rend l'identifiant du modèle écrit, ou null quand le fichier est refusé (vide, illisible, trop lourd, un classeur sans feuille, une valeur inconnue, un document en
    // lecture seule, des tables du widget que la personne refuse de créer dans la fenêtre de GFS) : RIEN n'est alors écrit. Les fils d'un Word importé s'écrivent après la ligne du modèle (`Comments.writeForNewTemplate`).
    // Aucune autre LIGNE n'est écrite avant celle du modèle (GFS reconnaît le premier ajout à la table des documents) : le dossier, la liste et les fils viennent après. Les TABLES de ces fils et de ce dossier, elles, sont créées AVANT elle (GFS
    // demande à la personne devant le premier lot qui crée une table : un refus qui viendrait après la ligne laisserait un modèle écrit que GFS dit « pas importé »). `options.folder` : le dossier que GFS donne ('' sans rangement).
    // `options.refused(phrase)` (consigne 142 de GFS : `{ ouvert: false, raison }`) : appelée à CHAQUE refus, avant de rendre null, avec la phrase que l'écran aurait dite - celle de la lecture qui refuse (fichier illisible, vide, protégé, trop gros, feuille trop
    // grande...) ou, quand c'est une autre étape, la sienne (`gfs.quiet.*`) : une phrase seule, en texte, dans la langue de l'interface.
    async function importQuietly(kind, file, extras, options) {
      let said = '';
      const refuse = (text) => { if (!said) said = String(text || ''); };
      const refused = (fallback) => {
        refuse(fallback);
        if (options && typeof options.refused === 'function') options.refused(said);
        return null;
      };
      if (isReadOnly()) return refused(I18n.t('gfs.quiet.readOnly'));
      const name = importedName(file, extras) || String(file && file.name || '').trim();
      if (!name) return refused(I18n.t('gfs.quiet.noName'));
      try {
        const built = await buildQuietly(kind, file, extras, refuse);
        if (!built || typeof built.contenu !== 'string' || !built.contenu) return refused(I18n.t('gfs.quiet.nothing'));
        if (!Templates.isComplete()) await Templates.whenComplete();   // le nom pris se cherche dans la liste entière
        // Les tables des fils (un Word qui en porte) et du rangement (un dossier donné), avant la ligne : un refus de la personne ne laisse rien d'écrit.
        if (!(await Comments.prepareForNewTemplate(built.comments))) return refused(I18n.t('gfs.quiet.tablesDeclined'));
        if (options && options.folder) await TemplatePreferences.ensureReady();
        const pending = built.suiviModifications && Object.keys(built.suiviModifications).length > 0;
        const saved = await Templates.createInBackground({
          nom: Templates.uniqueName(name), contenu: built.contenu, typeModele: built.typeModele, margins: built.margins || null, headerFooter: built.headerFooter || null,
          suiviModifications: built.suiviModifications || null, proposals: pending ? Editor.countProposalsInHtml(built.contenu) : null,
        });
        if (built.comments) await Comments.writeForNewTemplate(saved.id, built.comments);
        return saved.id;
      } catch (e) {
        const declined = GristAPI.isTablesDeclined(e);
        if (!declined) console.warn('[main] import en coulisse impossible', e);   // le refus de la personne (la fenêtre de GFS) n'est pas une panne
        return refused(I18n.t(declined ? 'gfs.quiet.tablesDeclined' : 'gfs.quiet.writeFailed'));
      }
    }

    return { importFileFromGfs, importQuietly, importDroppedFile, importDroppedSet, onImportDocx, onImportHtml, onImportMd, onImportOdf, onImportPptx, onImportXlsx };
  }

  return { create };
})();
