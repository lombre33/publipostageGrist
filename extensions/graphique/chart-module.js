// Le module graphique du kit (kit/js/graphique/ : celui que Grist BI écrit, consigne 131 de GFS) vu de Publipostage+. Ce fichier est la SEULE chose qui l'appelle : il le charge (carte d'importation `kit/graphique`
// pour le dessin, `kit/graphique-panneau` pour le panneau de création, et leur feuille de style, à la demande), lui donne son moteur et traduit ce qu'il rend (un PNG, un modèle d'Office, un refus et son code)
// en ce que le reste de l'extension attend. Le module ne lit ni Grist ni la page : il reçoit `source = { lignes, colonnes, reglages }` (chart-host.js pour une table du document, chart-section.js pour un graphique de
// la page), la langue et le thème ; il ne rédige aucun message (les phrases des refus sont ici), n'écrit aucune adresse et ne charge rien.
// Le moteur est ECharts 6.1.0 (Apache-2.0), que Grist Factory Suite porte : il n'est ni dans la liste des bibliothèques du widget ni dans son import map, GFS en donne l'adresse et l'empreinte (js/extensions.js :
// Extensions.library) et `ensureLibrary` le charge à la première utilisation par le chargeur des exports (ExportCommon.loadScriptOnce). Aucun fichier du widget n'écrit son adresse : seule la politique de sécurité
// du contenu d'index.html la garde.
// Un graphique d'un document est une image PNG (adresse `data:`) à 3 pixels par pixel de mise en page, sur fond blanc, dans la police du système : un document s'imprime sur du blanc, jamais dans le thème sombre du
// widget (`draw`). Le module ne dessine ni titre ni nom d'axe : le titre que la personne a donné au graphique est posé ici, en bandeau au-dessus du dessin.
const ChartModule = (function () {
  // La bibliothèque que le dessin exige : son identifiant dans le catalogue de Grist Factory Suite et la version exacte pour laquelle le module écrit ses options. C'est le SEUL endroit du widget qui la nomme ; aucune
  // adresse ni empreinte ici : elles sont à GFS.
  const LIBRARY = { id: 'echarts', version: '6.1.0' };
  const KIT_SPECIFIER = 'kit/graphique';
  const PANEL_SPECIFIER = 'kit/graphique-panneau';
  const STYLE_PATH = ['js/graphique/panneau.js', 'css/graphique.css'];   // la feuille du panneau est à côté du module, dans le dossier `css` du kit : même version (?v=) que lui
  const SCALE = 3;                      // pixels d'image par pixel de mise en page : net à l'impression
  const SURFACE_MAX = 40e6;             // le plafond du module : largeur x hauteur x ratio² (module : TAILLE.surface)
  const TITLE_BAND_PX = 32;             // la place du titre au-dessus du dessin, pour un graphique d'une hauteur ordinaire
  const TITLE_SIZE_PX = 15;
  const TITLE_MARGIN_PX = 12;
  const MIN_CHART_PX = 40;              // un titre ne mange jamais un graphique qui n'aurait plus cette hauteur
  const DOCUMENT_FONT = 'Arial, Helvetica, sans-serif';   // la police du dessin du graphique de la page de Grist : la même sur tous les postes, au document comme à l'impression
  // La définition d'un graphique créé s'écrit dans l'attribut `chartSpec` du nœud : un texte de cette longueur au plus (une définition de huit séries en tient moins de 2 000).
  const MAX_SPEC_CHARS = 16000;
  // Les chiffres d'un graphique importé d'un fichier (`chartData` : { colonnes, lignes }) : un texte de cette longueur au plus (de quoi garder 8 séries sur un millier de catégories) ; au-delà, l'import garde son tableau de chiffres.
  const MAX_DATA_CHARS = 120000;
  // Les refus du module (`raison`) et la clé de la phrase qui les dit.
  const REFUSAL_KEYS = { dessin: 'chart.refusal.dessin', reglage: 'chart.refusal.reglage', invalide: 'chart.refusal.invalide', v1: 'chart.refusal.v1', version: 'chart.refusal.version', forme: 'chart.refusal.forme', agregat: 'chart.refusal.invalide', valeur: 'chart.refusal.invalide', series: 'chart.refusal.series',
    vide: 'chart.refusal.vide', volume: 'chart.refusal.volume', moteur: 'chart.refusal.moteur', element: 'chart.refusal.element' };
  const COLUMN_KEYS = { absente: 'chart.refusal.colonne.absente', genre: 'chart.refusal.colonne.genre', jointure: 'chart.refusal.colonne.jointure' };

  // Le moteur
  let libPromise = null;
  function loadLibrary() {
    if (window.echarts) return Promise.resolve();
    // La source que Grist Factory Suite donne (contexte ou événement `extensions`) : { src, integrite }. Sans elle - extension retirée, GFS qui ne la porte pas -, rien ne se charge.
    const source = Extensions.library(LIBRARY.id);
    if (!source) return Promise.reject(new Error(WhiteLabel.fill('Bibliothèque non fournie par {nom.suite} : ', 'fr') + LIBRARY.id + '@' + LIBRARY.version));
    // Le CDN d'abord, puis la copie de GFS quand il échoue ou tarde (consigne 108) : `Extensions.rescue` rend null quand GFS n'en donne pas.
    return ExportCommon.loadScriptOnce({ src: source.src, integrity: source.integrite }, Extensions.rescue(LIBRARY.id));
  }
  // Résolue quand `window.echarts` est prêt ; rejetée si la source manque ou que le script ne charge pas, et réessayée alors à l'appel suivant.
  function ensureLibrary() {
    if (!libPromise) libPromise = loadLibrary().catch((e) => { libPromise = null; throw e; });
    return libPromise;
  }

  // Le module : son dessin (l'adresse `kit/graphique` de la carte d'importation d'index.html) avec son moteur. Le thème et la langue se donnent à chaque appel (le panneau, l'image d'un document).
  let kitPromise = null;
  function ensureKit() {
    if (!kitPromise) {
      kitPromise = Promise.all([ensureLibrary(), import('kit/graphique')]).then(([, kit]) => ({
        kit,
        graphique: kit.creerGraphique({ echarts: window.echarts, langue: I18n.getLang(), theme: kit.THEME_CLAIR }),
      })).catch((e) => { kitPromise = null; throw e; });
    }
    return kitPromise;
  }

  // La feuille de style du panneau (kit/css/graphique.css), posée au premier panneau : son adresse est celle du module du panneau dans la carte d'importation, avec la même version (?v=). Résolue quand elle est chargée.
  function importMapAddress(specifier) {
    const script = document.querySelector('script[type="importmap"]');
    if (!script) return '';
    try {
      const map = JSON.parse(script.textContent);
      const target = map && map.imports && map.imports[specifier];
      return target ? new URL(target, document.baseURI).href : '';
    } catch (e) { return ''; }
  }
  let stylePromise = null;
  function ensureStyle() {
    if (!stylePromise) {
      const module = importMapAddress(PANEL_SPECIFIER);
      const href = module.replace(STYLE_PATH[0], STYLE_PATH[1]);
      stylePromise = !module || href === module ? Promise.reject(new Error('Feuille de style du panneau graphique introuvable dans la carte d\'importation')) : new Promise((resolve, reject) => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = href;
        link.onload = () => resolve();
        link.onerror = () => { link.remove(); reject(new Error('Échec de chargement de la feuille de style : ' + href)); };
        document.head.appendChild(link);
      });
      stylePromise.catch(() => { stylePromise = null; });
    }
    return stylePromise;
  }
  // Le panneau de création (`creerPanneau`) avec son moteur, son module de dessin et sa feuille ; `graphique` est celui que le panneau reçoit pour son aperçu.
  let panelPromise = null;
  function loadPanel() {
    if (!panelPromise) {
      panelPromise = Promise.all([ensureKit(), ensureStyle(), import('kit/graphique-panneau')]).then(([made, , panel]) => ({ creerPanneau: panel.creerPanneau, kit: made.kit, graphique: made.graphique }))
        .catch((e) => { panelPromise = null; throw e; });
    }
    return panelPromise;
  }

  // Le thème d'un graphique de document : toujours le clair du module, dans la police du système. Le document s'imprime sur du blanc : l'image n'est jamais dessinée dans le thème sombre du widget, et
  // l'aperçu du panneau non plus (ce qu'on voit est ce qu'on pose). Le panneau, lui, garde les jetons de l'interface : ses couleurs viennent de css/tokens.css.
  const documentTheme = kit => Object.assign({}, kit && kit.THEME_CLAIR ? kit.THEME_CLAIR : { texte: '#0b0b0b', texteDiscret: '#52514e', fond: '#ffffff', grille: '#e1e0d9' }, { police: DOCUMENT_FONT });

  // La définition
  // Le texte du nœud (`chartSpec`) lu en objet, sans rien en croire : null quand ce n'est pas un objet JSON de taille raisonnable. C'est le module qui la vérifie (`readDefinition`), quand il est chargé.
  function parse(text) {
    if (typeof text !== 'string' || !text || text.length > MAX_SPEC_CHARS) return null;
    try {
      const value = JSON.parse(text);
      return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
    } catch (e) { return null; }
  }
  // Les chiffres d'un graphique importé (le texte de `chartData`) lus en `{ lignes, colonnes, reglages }`, sans rien en croire : null quand ce n'est pas ce que le module attend (des colonnes `{ id, libelle, type, genre }` et des
  // lignes, chacune un objet d'une valeur par identifiant de colonne : un texte ou un nombre, ou null). Seules les colonnes qu'il nomme sont gardées dans les lignes, ce qui est écrit d'autre est écarté.
  function parseData(text) {
    if (typeof text !== 'string' || !text || text.length > MAX_DATA_CHARS) return null;
    let value;
    try { value = JSON.parse(text); } catch (e) { return null; }
    if (!value || typeof value !== 'object' || !Array.isArray(value.colonnes) || !Array.isArray(value.lignes)) return null;
    const colonnes = [];
    for (const column of value.colonnes) {
      if (!column || typeof column.id !== 'string' || !column.id || column.id === '__proto__') return null;
      colonnes.push({ id: column.id, libelle: typeof column.libelle === 'string' ? column.libelle : column.id, type: column.type === 'Numeric' ? 'Numeric' : 'Text', genre: column.genre === 'number' ? 'number' : 'text', format: null });
    }
    if (!colonnes.length) return null;
    const lignes = [];
    for (const row of value.lignes) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
      const line = {};
      colonnes.forEach((column) => {
        const cell = Object.prototype.hasOwnProperty.call(row, column.id) ? row[column.id] : null;
        line[column.id] = typeof cell === 'string' || (typeof cell === 'number' && isFinite(cell)) ? cell : null;
      });
      lignes.push(line);
    }
    return { colonnes, lignes, reglages: {} };
  }
  // Le texte à garder dans le nœud (`chartData`) pour une source littérale `{ colonnes, lignes }` : null quand il dépasse MAX_DATA_CHARS.
  function writeData(source) {
    const text = JSON.stringify({ colonnes: source.colonnes.map(column => ({ id: column.id, libelle: column.libelle, type: column.type, genre: column.genre })), lignes: source.lignes });
    return text.length > MAX_DATA_CHARS ? null : text;
  }
  // La définition `raw` (un objet) lue par le module : { ok: true, definition } ou son refus. Un graphique de l'ancien format (`v: 1`) est refusé avec `raison: 'v1'`, jamais lu.
  async function readDefinition(raw) {
    const { kit } = await ensureKit();
    return kit.lireDefinition(raw);
  }
  // Le texte à garder dans le nœud pour `definition` (celle que rend le panneau) : null quand le module ne la reconnaît pas.
  async function writeDefinition(definition) {
    const { kit } = await ensureKit();
    const written = kit.ecrireDefinition(definition);
    return written ? JSON.stringify(written) : null;
  }
  // La forme à montrer à la personne : une aire est une courbe pleine, un anneau un secteur troué (le module n'a pas de forme à part pour eux).
  function kindOf(definition) {
    const type = definition && definition.type;
    if (type === 'line' && definition.areaFill) return 'area';
    if (type === 'pie' && definition.donut) return 'donut';
    return type || '';
  }
  const KNOWN_KINDS = ['bar', 'line', 'area', 'scatter', 'pie', 'donut', 'radar', 'funnel', 'waterfall', 'combo', 'histogram'];
  const kindLabel = kind => (KNOWN_KINDS.indexOf(kind) === -1 ? String(kind) : I18n.t('chart.type.' + kind));
  // Le nom montré dans le cadre de l'éditeur et dit au lecteur d'écran : le titre du graphique quand il en a un, sinon « Barres · Notes ».
  const nameOf = (definition) => {
    const title = definition && typeof definition.title === 'string' ? definition.title.trim() : '';
    return title || kindLabel(kindOf(definition)) + (definition && definition.table ? ' · ' + definition.table : '');
  };

  // Les refus
  // La phrase d'un refus du module (`{ raison, detail?, champ?, colonne? }`), dans la langue de l'interface : jamais le code.
  function refusalText(refusal) {
    const why = refusal && refusal.raison;
    if (why === 'colonne') return I18n.t(COLUMN_KEYS[refusal.detail] || COLUMN_KEYS.absente, { colonne: refusal.colonne || '' });
    if (why === 'dessin' && refusal.detail === 'reglage') return I18n.t(REFUSAL_KEYS.reglage, { champ: refusal.champ || '' });
    return I18n.t(REFUSAL_KEYS[why] || REFUSAL_KEYS.invalide, { champ: (refusal && refusal.champ) || '' });
  }
  // Une erreur qui porte le refus du module (`kind: 'module'`) : celle que `draw` lève quand le module ne dessine pas.
  function refused(refusal) {
    const error = new Error('Graphique refusé par le module : ' + [refusal.raison, refusal.detail, refusal.champ, refusal.colonne].filter(Boolean).join(' '));
    error.kind = 'module';
    error.refusal = refusal;
    return error;
  }

  // Le dessin
  // Les pixels par pixel de mise en page : TROIS, ou moins quand le dessin serait plus grand que ce que le module accepte (un graphique de 4 000 x 3 000 s'écrit à un ou deux pixels par pixel).
  function ratioFor(width, height) {
    const room = Math.floor(Math.sqrt(SURFACE_MAX / (width * height)) * 100) / 100;
    return Math.max(1, Math.min(SCALE, room));
  }
  // La hauteur que prend le titre : TITLE_BAND_PX, moins sur un graphique bas ; 0 quand même ainsi le dessin n'aurait plus MIN_CHART_PX (le titre n'est alors pas écrit : le nom reste celui du cadre).
  function bandFor(height) {
    const band = Math.min(TITLE_BAND_PX, Math.floor(height / 4));
    return height - band >= MIN_CHART_PX ? band : 0;
  }
  // Un texte qui tient dans `room` pixels du canevas : coupé par « … » quand il est trop long.
  function fitted(context, text, room) {
    if (context.measureText(text).width <= room) return text;
    let cut = text;
    while (cut.length > 1 && context.measureText(cut + '…').width > room) cut = cut.slice(0, -1);
    return cut + '…';
  }
  // Le dessin du module, sous un bandeau qui porte le titre du graphique : une image de la taille demandée.
  function withTitle(drawn, title, width, height, band, ratio, theme) {
    return new Promise((resolve, reject) => {
      const picture = new Image();
      picture.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(width * ratio);
          canvas.height = Math.round(height * ratio);
          const context = canvas.getContext('2d');
          const top = Math.round(band * ratio);
          context.fillStyle = theme.fond;
          context.fillRect(0, 0, canvas.width, canvas.height);
          context.drawImage(picture, 0, top, canvas.width, canvas.height - top);
          context.fillStyle = theme.texte;
          context.font = 'bold ' + (TITLE_SIZE_PX * ratio) + 'px ' + DOCUMENT_FONT;
          context.textAlign = 'center';
          context.textBaseline = 'middle';
          context.fillText(fitted(context, title, canvas.width - 2 * TITLE_MARGIN_PX * ratio), canvas.width / 2, top / 2);
          resolve(canvas.toDataURL('image/png'));
        } catch (e) { reject(e); }
      };
      picture.onerror = () => reject(new Error('Dessin du graphique illisible'));
      picture.src = drawn.url;
    });
  }
  // Le modèle d'Office du même graphique (chart-office.js) : ce que Word, PowerPoint et Excel refont en graphique natif et modifiable. Une forme que le module n'en dit pas (nuage, radar, cascade, entonnoir, mixte)
  // n'en a pas : elle sort en image dans les exports, et un modèle qui ne se construit pas ne gâte jamais le dessin.
  function officeOf(graphique, definition, source, langue) {
    try {
      const made = graphique.modeleOffice(definition, source, { langue });
      return made && made.ok ? ChartOffice.fromModule(made.modele, definition, source) : null;
    } catch (e) {
      console.warn('[ChartModule] modèle d\'Office impossible', e);
      return null;
    }
  }

  // Le graphique `definition` (celle que lit `readDefinition`) pour `source`, de `width` x `height` pixels de mise en page : { uri, office? } (le PNG en adresse `data:`), ou { empty: true } quand le module n'a rien à tracer
  // (aucune ligne, ou rien de lisible dans les colonnes). Lève une erreur de `kind` « module » quand il refuse (`error.refusal` : son code), sinon celle du moteur ou du dessin.
  async function draw(definition, source, width, height) {
    const { kit, graphique } = await ensureKit();
    const langue = I18n.getLang();
    const title = typeof definition.title === 'string' ? definition.title.trim() : '';
    const band = title ? bandFor(height) : 0;
    const ratio = ratioFor(width, height);
    const holder = document.createElement('div');
    const theme = documentTheme(kit);
    const drawn = graphique.image(definition, source, { largeur: width, hauteur: height - band, ratio, element: holder, langue, theme });
    if (!drawn.ok) {
      if (drawn.raison === 'vide') return { empty: true };
      throw refused(drawn);
    }
    const uri = band ? await withTitle(drawn, title, width, height, band, ratio, theme) : drawn.url;
    const result = { uri };
    const office = officeOf(graphique, definition, source, langue);
    if (office) result.office = office;
    return result;
  }

  return { LIBRARY, MAX_SPEC_CHARS, MAX_DATA_CHARS, parseData, writeData, ensureLibrary, ensureKit, loadPanel, documentTheme, parse, readDefinition, writeDefinition, kindOf, nameOf, refusalText, draw };
})();
