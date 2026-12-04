// La marque blanche de l'app et les noms de la suite (consigne 122 de GFS, décisions du porteur du 04/12 : « tout disparaît, sauf la licence, rien n'est mis à la place » ; « GFS sera peut-être renommé :
// une variable présente à un seul endroit, et en marque blanche les apps par leur nom, « Explorateur+ » »). Script classique chargé en TOUT premier (index.html, nouveautes.html, extensions/diapositives/present.html) :
// les autres le lisent comme un global nu déjà prêt (`WhiteLabel.on`, `WhiteLabel.fill`, `WhiteLabel.signature`), même schéma de dépendance implicite par ordre de <script> que js/i18n.js.
//
//  - `on` : vrai quand l'adresse de CETTE page porte `marque=0` (seule la valeur `0`, comme `whiteLabel` du kit, kit/js/host.js ; jamais un message de GFS : l'app seule et l'app dans GFS se lisent pareil, GFS donne
//    le paramètre à l'adresse du cadre, contrats de GFS 1.3 point 3). Répond tout de suite, sans attendre le kit.
//  - Le kit fait le reste (README du kit, « La marque blanche » et « Le nom de la suite, à un seul endroit ») : `Marque.start()` une seule fois pose `data-marque="blanche"` sur <html>, retire chaque élément qui porte
//    `data-sans-marque` (le logo, l'icône d'onglet, les lignes Auteur, Site et Bio des Crédits) et le suffixe « · Grist Factory » du titre ; `Noms` donne « GFS » et « Grist Factory Suite » (ou « Explorateur+ » en marque blanche).
//    Les modules du kit sont des modules ES : ce script les charge dès qu'il tourne (carte d'importation d'index.html, ou leur adresse depuis ce fichier pour les deux pages sans carte), en parallèle des autres scripts.
//  - `fill(texte, langue)` : met les noms dans un texte qui écrit `{nom.gfs}` ou `{nom.suite}` (jamais « GFS » ni « Grist Factory Suite » en dur : js/i18n.js l'appelle sur le modèle AVANT les variables ; « de {nom.gfs} »
//    devient « d’Explorateur+ » tout seul). Avant l'arrivée du kit il rend le texte tel quel, et `onNames` rappelle ceux qui en attendent (js/i18n.js reprend alors seulement les éléments restés avec un `{nom.`).
//  - `signature()` : ce que l'app signe dans ses fichiers exportés (« Grist Factory », et rien en marque blanche).
//
// Sans le paramètre, rien ne change : le texte est mot pour mot celui d'avant, les fichiers portent la même signature (dev-tests/verify-white-label.mjs le garde).
const WhiteLabel = (function () {
  const root = document.documentElement;
  // Le <head> d'index.html a déjà lu l'adresse pour poser la marque avant le premier affichage (le logo ne paraît pas un instant) ; les deux autres pages n'ont pas de script en ligne, elles la lisent ici.
  const readAddress = () => {
    try { return new URLSearchParams(window.location.search).get('marque') === '0'; } catch (e) { return false; }
  };
  const on = root.getAttribute('data-marque') === 'blanche' || readAddress();
  const OWN = document.currentScript && document.currentScript.src ? document.currentScript.src : '';
  // index.html a une carte d'importation (`kit/marque`, `kit/noms`), les deux autres pages non : leurs modules s'importent par leur adresse, à côté de ce script (js/ -> ../kit/js/).
  const hasMap = !!document.querySelector('script[type="importmap"]');
  const fromOwn = (file) => import(new URL('../kit/js/' + file, OWN).href);

  let names = null;
  const waiting = [];

  // Le kit : les noms (toujours : le texte « {nom.gfs} » vaut « GFS » sans le paramètre) et la marque blanche (seulement avec le paramètre : sans lui, rien à poser). Chacun s'attend à part et `ready` ne se rejette
  // jamais : si le kit ne vient pas, les noms restent en `{nom.…}` (le texte le dit) et la signature garde son repli ; le reste de l'app ne dépend pas de lui.
  const namesLoaded = (hasMap ? import('kit/noms') : fromOwn('noms.js')).then((module) => {
    names = module;
    waiting.splice(0).forEach((callback) => { try { callback(); } catch (e) { console.warn('[WhiteLabel] un texte en attente des noms n\'a pas pu être repris', e); } });
  }).catch((e) => { console.warn('[WhiteLabel] les noms du kit ne se sont pas chargés : les textes restent à `{nom.…}`', e); });
  const markLoaded = !on ? Promise.resolve() : (hasMap ? import('kit/marque') : fromOwn('marque.js')).then((module) => { module.Marque.start(); })
    .catch((e) => { console.warn('[WhiteLabel] la marque blanche du kit ne s\'est pas chargée', e); });
  // Au plus 5 secondes : un fichier du kit qui n'arrive jamais ne retient pas l'app (js/main.js attend `ready` avant de démarrer).
  const READY_MAX_MS = 5000;
  const ready = Promise.race([
    Promise.all([namesLoaded, markLoaded]).then(() => names !== null),
    new Promise((resolve) => { setTimeout(() => resolve(false), READY_MAX_MS); }),
  ]);

  // Le texte avec les noms de la suite mis. Sans accolade ouvrante `{nom.`, ou avant l'arrivée du kit : le texte tel quel.
  function fill(text, lang) {
    if (!names || typeof text !== 'string' || text.indexOf('{nom.') < 0) return text;
    const language = lang === 'en' ? 'en' : 'fr';
    return names.fillNames(text, names.namesFor({ whiteLabel: on, lang: language }), language);
  }

  // Vrai quand ce texte attend encore les noms (le kit n'est pas arrivé).
  const pending = (text) => !names && typeof text === 'string' && text.indexOf('{nom.') >= 0;

  // Appelle `callback` dès que les noms sont là (tout de suite quand ils le sont déjà).
  function onNames(callback) {
    if (names) callback();
    else waiting.push(callback);
  }

  // Ce que l'app signe dans ses fichiers (l'auteur du .xlsx, le générateur des .ods, .odp et .odt, l'auteur et le dernier modificateur du .pptx) : le nom de la marque du kit, rien en marque blanche (rien n'est mis à la place).
  // Le repli ne sert que si le kit ne s'est pas chargé : un fichier sans signature serait pire que le même qu'avant.
  function signature() {
    if (on) return '';
    return names ? names.NOMS.marque : 'Grist Factory';
  }

  return { on, ready, fill, pending, onNames, signature };
})();
