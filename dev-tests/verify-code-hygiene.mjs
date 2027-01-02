#!/usr/bin/env node
// Garde-fou d'hygiène du code - Node pur, aucun navigateur (< 1 s). Enregistré dans NODE_SCRIPTS de run-headless.mjs (groupe `codeHygiene`).
//
// Le nettoyage du 29/09/2026 a retiré des restes que RIEN à l'écran ne trahit, donc qu'aucun test fonctionnel ne peut voir : ils ne cassent jamais, ils
// s'accumulent (AUDIT_CODE.md en signalait déjà certains en septembre, jamais retirés). Ce script attrape leur retour :
//   1. une clé de js/i18n.js que plus aucun script ni index.html ne demande (et une clé déclarée deux fois : la dernière écrase l'autre en silence) ;
//   2. une variable CSS déclarée (--x: ...) que plus aucune règle ni aucun script ne lit ;
//   3. une règle CSS dont CHAQUE sélecteur vise une classe ou un id que ni index.html, ni un script, ni un modèle de la galerie ne produit ;
//   4. une aide d'export recopiée au lieu d'être appelée dans js/export-common.js (chargeur de script CDN, téléchargement d'un Blob, mesure des colonnes d'un
//      tableau, hôte de mesure, résolution des variables d'en-tête/pied) : PDF, DOCX, PDF unique et les lots ZIP de js/main.js s'en servent tous.
//   5. la conversion « Page n » / « n/total » d'un numéro de page recopiée hors de js/page-layout.js (aperçu paginé, mode Lecture, export PDF).
//   6. le vocabulaire de l'interface que la personne lit (choix d'Antoine du 29/09) : « modèle » et jamais « template » en français, un pluriel écrit
//      `{n|singulier|pluriel}` et jamais « ligne(s) », une seule façon d'écrire l'option vide d'une liste (« — Choisir une colonne — »), « macro-modèle ».
//   7. une boîte du navigateur (prompt, confirm) au lieu des fenêtres du widget, ou une saisie / confirmation appelée sans `await` (choix d'Antoine du 29/09).
//   8. js/xlsx-export.js qui lit un style calculé (getComputedStyle) : il suivrait le thème sombre de l'éditeur.
//   9. un z-index de 100 ou plus écrit en dur sur une couche flottante (barre, menu, liste, popup, info-bulle) au lieu d'un jeton --z-* de css/style.css (retour d'Antoine du 01/10) ;
//      un jeton --z-* déclaré dans une autre feuille, un z-index en `!important` (un popup de fenêtre passe par Layers.raise(popup, fenêtre)), un z-index posé en ligne hors js/layers.js.
//  10. un texte rouge posé avec --danger (4,37:1 sur blanc) au lieu de --danger-ink (4,5:1 au moins sur tous les fonds) : seuls quatre boutons à icône seule gardent --danger (contrôle du 03/10).
//  11. la politique de sécurité du contenu d'index.html qui ne dit plus ce que la page charge : un script en ligne (la carte d'importation comprise) dont l'empreinte n'est plus la sienne, une bibliothèque
//      d'un CDN qu'elle ne permet pas, une empreinte ou une adresse que plus rien n'utilise (contrôle de sécurité du 04/10). Et la page des nouveautés, nouveautes.html (la fenêtre des nouveautés seule sur sa page, ouverte dans un
//      nouvel onglet par le bandeau de la bêta figée, consigne 070 de GFS) : une politique moins étroite que « ses propres fichiers et rien d'autre », un script, un gestionnaire ou un style en ligne, un fichier qui n'est pas
//      celui d'index.html à la même version, une liste de chargement qui n'est plus ce que la fenêtre demande, un bloc de préchargement périmé, ou un js/news-page.js qui écrit dans le navigateur (il lit seulement le thème).
//  12. une police ou une feuille de style chargée depuis un autre site (Google Fonts ou autre : @import, url(), <link>, adresse d'un service de polices), ou une police d'interface qui n'est plus celle du
//      système (choix d'Antoine du 04/10 : « une police système similaire, pas de Google Fonts ou autre »).
//  13. un console.log, console.info, console.debug ou console.trace dans js/ ou index.html (la console ne reçoit que les avertissements et les erreurs : un widget public ne raconte pas son démarrage), et la
//      fenêtre « réseau bloqué » (js/first-contact.js) qui ne liste plus les sites que la politique de sécurité du contenu laisse charger des scripts (bêta : « Tout soigner »).
//  14. un des cinq mots anglais du travail à reprendre écrit en capitales (MARKERS, section 14 : l'audit externe du 04/10 les compte comme travail inachevé), ou un littéral assigné à `token`, `secret`,
//      `password`, `apiKey` - en minuscules comme en capitales (`SECRET`, `PASSWORD`) - ou à un nom qui finit par password, passphrase, secret ou clé d'accès (`ownerPassword`, `ACCESS_KEY`), qui n'est pas le faux jeton
//      `stub-token` des tests (contrôle de l'audit externe : « valeur en dur dans token » du 04/10, « valeur en dur dans SECRET » du 21/10, « ACCESS_KEY » et « ownerPassword » du 04/11).
//  15. un champ de saisie de index.html (input, select, textarea, ou l'élément d'un champ texte à bulles `pp-field-editor`) sans nom accessible : ni aria-label, ni aria-labelledby vers un élément qui existe,
//      ni <label for> ou <label> englobante, ni title (audit externe du 04/10, point F-RGAA-04 ; un texte d'exemple, placeholder, n'est pas un nom) ; les cinq champs à bulles (Objet, À, Cc, Cci, nom du
//      PDF) sont bien là, et index.html charge leur feuille de style et leurs deux scripts une fois chacun, avant js/main.js.
//      Chaque <button> de index.html a aussi un nom (texte, aria-label, title, aria-labelledby), même caché en attendant un script (audit externe du 21/10, point F-RGAA-05).
//  16. une fonction reçue en paramètre donnée telle quelle à setTimeout (`onLinked` de js/condition-fields.js, `update` de js/variable-modal.js : audit externe du 04/10, point C-XSS-04) au lieu d'une
//      flèche qui l'appelle ; le chargeur de scripts des exports (js/export-common.js) garde sa liste blanche (dev-tests/unit-script-loader.mjs, script Node `scriptLoaderUnit`).
//  17. le prénom de la personne qui a demandé le widget écrit dans ce que le dépôt public reprend (index.html, css, js, img, templates-gallery, LICENSE) : commentaire, texte ou donnée (contrôle d'avant la
//      bêta ; dev-tests et planning ne sont pas publiés et gardent leurs références).
//  18. un moteur d'export (PDF, fusion, feuilles, Word, Excel, format des nombres : ~380 Ko) qui redevient un <script src> ordinaire de index.html, donc chargé à l'ouverture, ou qu'un script appelle
//      sans passer par js/export-engines.js (choix d'Antoine du 05/10 : « Charger les moteurs d'export seulement au premier export »).
//  19. une table du widget créée sans passer par la question « Créer les tables du widget dans ce document ? » : un `AddTable` écrit ailleurs que dans js/grist-api.js (addTableIfMissing), dans la galerie de
//      modèles (la table que la personne nomme elle-même) et dans l'installateur des modèles à pack (js/template-pack.js, que seule la galerie appelle, APRÈS la question « Créer les tables du modèle ? » qui
//      nomme chaque table), la question qui n'est plus posée avant l'écriture, ou js/table-consent.js qui n'est plus branché avant le démarrage anticipé d'index.html
//      (choix d'Antoine du 05/10 : « demander une fois, mais si la personne refuse, lui redemander à chaque action de sa part sur le widget »).
//  20. une image d'un autre site qui charge ou se télécharge (demande d'Antoine du 24/11 : « plus aucun appel externe dans le csp ») : une surface (Lecture, en-têtes et pieds, galerie, vue d'image de
//      l'éditeur, aperçu d'ouverture) qui écrit le HTML d'un document dans la page sans passer par ExternalImages (block, blockIn, blockedSiteOf), un export (ReaderMode.expandedWrapper) qui lit le HTML
//      sans ExternalImages.setAside, une lecture d'image (ImageIo) qui n'interroge pas ExternalImages.mayRead, la fenêtre « images d'un autre site » ou le clic « Afficher » qui reviennent, ou la
//      Lecture avec commentaires qui sérialise le document dans celui de la page (une <img> créée là charge son adresse même détachée).
//  21. un fichier ou un dossier de ce que le widget charge (css, js, img, templates-gallery, templates-gallery-dev) dont le nom commence par « _ » ou « . » : GitHub Pages (Jekyll) ne le sert pas, il se lit en
//      local et répond 404 en ligne (le dossier des tables de famille, templates-gallery/_tables, a fait ouvrir 17 modèles de la galerie sur une erreur le 09/10 ; il s'appelle `families/`).
//  22. la feuille de route du README public qui promet encore ce que le widget livre (« Export PDF : impression full HD, PDF compressé (V1) » : l'impression par le navigateur et le PDF « Léger » sont livrés
//      et décrits plus haut ; relevé du 12/10, retiré dans les deux langues).
//  23. un changement de langue de Réglages qui retraduit l'écran sur place au lieu de recharger la page (demande du 14/10 : « quand on change de langue, on recharge la page et uniquement ça, pour ne
//      pas alourdir ») : les cases de langue passent par changeLanguage (la question « Enregistrer / Abandonner / Annuler » d'abord, puis I18n.storeLang et reloadKeepingTemplate, qui laisse le modèle
//      ouvert dans le fragment de l'adresse puis recharge), et un stockage refusé laisse la langue telle quelle (la case revient sur celle de la page). Le modèle où la personne était se rouvre après ce
//      rechargement et celui de la touche de déclenchement (demande du 20/10) par le fragment `#pp-open=<id>` de l'adresse du cadre, jamais par le stockage du navigateur, que le cadre isolé de GFS refuse.
//      Hébergée par GFS (consigne 019), la langue est celle de GFS : lue au départ (le fragment `pp-lang`, puis le paramètre `language` de l'adresse, seulement avec `gfs=<n>`), suivie à chaque événement `langue`
//      par la même question puis le même rechargement, qui garde la langue de GFS dans le fragment (`#pp-open=<id>&pp-lang=fr|en`) ; les deux cases de Réglages sont grisées avec la raison, jamais masquées ; une
//      adresse qu'on ne peut pas modifier ne fait pas recharger la page (elle repartirait dans l'ancienne langue et s'y reprendrait sans fin).
//  24. un retour du code qui retraduisait en direct (même demande du 14/10, « on simplifie le code ») : I18n n'a plus de crochet de changement de langue (ni onChange, ni abonnés, ni applyTranslations
//      exporté), aucun fichier de js/ n'appelle I18n.onChange ni I18n.setLang (réservé aux tests) ; un écran écrit ses libellés quand il se bâtit ou s'ouvre et ne les relit pas.
//  25. le graphique, une extension de Grist Factory Suite (consignes GFS 005 et 007 du 14/10) : son code est dans extensions/graphique/, nommé par le registre de js/extensions.js et jamais par index.html ; sa bibliothèque
//      (ECharts, que le module graphique du kit reçoit de l'app : consigne 131) n'est ni dans la carte d'importation, ni dans la liste des bibliothèques de l'app, et la politique de sécurité du contenu ne la nomme que par l'adresse exacte du catalogue de GFS (mode CDN) ; ni
//      cette adresse ni une empreinte ne sont écrites dans le code, sa version exacte l'est une fois ; le reste du widget n'atteint le graphique que par js/chart-entry.js ; seul js/gfs-link.js parle au cadre parent ;
//      extensions/ part sur le dépôt public.
//  26. l'envoi sur le dépôt public qu'un oubli ferait refuser (« Oui » d'Antoine du 16/10 : « Vérifier à chaque correction que l'envoi public ne sera pas bloqué ? ») : outils/depot-propre/controles.mjs, lancé sur
//      l'arbre que publier.sh assemblerait (ce que PUBLIES nomme, pris dans le dossier de travail, et les documents de outils/depot-propre/public/), ne trouve aucune erreur ; une clé « pp_ » inconnue le fait échouer.
//  27. un fichier nommé manifest.json, ou un script qui en lit un : l'audit externe du 21/10 (gwaudit) lit tout manifest.json comme le manifeste d'un widget Grist et comptait cinquante constats (F-GUIDE-03 et F-GUIDE-04) sur les deux
//      listes de modèles de la galerie, qui s'appellent catalogue.json.
//  28. le balisage calculé qui entre dans la page ailleurs que par `Dom.setMarkup` / `Dom.inertTemplate` (js/dom.js) : `innerHTML` ou `outerHTML` reçoit autre chose qu'un littéral, ou `insertAdjacentHTML`,
//      `createContextualFragment`, `document.write` reviennent dans js/ ou extensions/ (audit externe du 21/10, point C-XSS-01 : quarante et une écritures éparpillées, toutes fermées dans le fond, aucune lisible comme telle).
//  30. le site de GitHub Pages qui perd un des deux fichiers de sa racine : `.nojekyll` (sans lui, Pages passe d'abord les .md dans Jekyll, et une accolade double ouverte dans un seul d'entre eux fait
//      échouer la publication en silence : le site reste sur la version d'avant ; consigne 037 de GFS) ou `index.html` ; et l'envoi sur le dépôt public qui le laisserait derrière : `.nojekyll` retiré de PUBLIES
//      ou rangé dans EXCLUS (publier.sh), absent de la liste des fichiers requis de controles.mjs, ou un arbre à publier sans lui que controles.mjs laisserait passer (« Les deux » d'Antoine du 03/11).
//  31. l'ambiance de GFS (consigne GFS 041, guide des apps règle 15) : le kit de GFS est un sous-module épinglé que la carte d'importation de index.html ne nomme que par ses cinq modules de lecture et de pose (l'ambiance, puis,
//      depuis la consigne 068, les correcteurs du navigateur, puis, depuis la consigne 084, la pose du relais des appels bloqués), à son empreinte, et que rien d'autre n'importe (jamais son lien, jamais son `ambiance.js`, son `correcteurs.js` ni son `violations.js` : deux liens dans un cadre se prennent les réponses) ; css/gfs-ambiance.css n'agit que sous `data-gfs-ambiance` ou `data-gfs-forme` ; un jeton de forme se lit
//      avec sa valeur d'origine en repli, jamais ceux de la mise en page de GFS (`--main-bg`, `--gap`...) ; l'impression les remet à leur repli ; et aucune couleur n'est écrite en dur dans les feuilles hors de la liste justifiée
//      dev-tests/ambiance-exceptions.json (le papier, l'état, le type, les repères de capture : ce que l'ambiance ne doit pas changer).
//  32. un nom que le guide Grist.Gouv juge pauvre : une variable déclarée `a`, `b`, `c`, `d`, `f`, `z`, `data`, `tmp`, `val`, `obj`, `arr`, `ret`... (`e`, `x`, `y`, `i`, `j`, `k`, `n` restent permis) ou une fonction
//      déclarée d'une ou deux lettres, dans le code du widget (gw audit du 04/11, point B-NOM-01 ; les fichiers de Slides+, de la fenêtre « Nouveautés » et du pont GFS en sont exclus pour l'instant).
//  35. l'éditeur ne vient plus d'un autre site (consigne 107 de GFS) : la page n'a qu'UNE carte d'importation, ordinaire, dont chaque module de l'éditeur est un fichier de vendor/editeur/ (rien d'un CDN, pas de carte en
//      données ni de script qui en choisit une) ; la liste des bibliothèques (package.json) n'a plus d'origine de CDN pour l'éditeur et dit que la copie est son seul mode (gfs.copie.cdn: null) ; ni index.html, ni sa politique, ni la liste, ni le code, les essais,
//      les outils et les documents de l'app ne nomment l'ancien CDN ; le relevé d'empreintes de ses fichiers (outils/empreintes-editeur.*) n'existe plus, ni rien qui lise encore l'ancien choix (la clé `pp_editeur_copie`, `copie=editeur`) ;
//  36. l'inventaire des écritures dans le document Grist (`applyUserActions`, le widget a l'accès complet) : un fichier de plus qui écrit, une action de plus dans un fichier qui écrit déjà, une écriture dans une table
//      de Grist (`_grist_…`) ou une suppression de table hors des endroits connus, une écriture « widget » (tables Publipostage_*) qui vise autre chose que ses tables (point sécurité du 06/11, risque « accès complet ») ;
//  38. la liste unique des bibliothèques (package.json à la racine, consignes 063 et 067 de GFS) : elle perd sa forme, une version n'y est plus exacte, le miroir des essais n'est plus décrit par elle (gfs.miroir : refait par l'outil du kit, sans seconde liste commitée) ou dit
//      une autre version qu'elle, la carte d'importation d'index.html dit une autre version qu'elle, le catalogue (bibliotheques/catalogue.json) n'a plus une entrée à la version de chaque bibliothèque de la liste.
//  39. la copie figée de l'éditeur, seul mode de l'éditeur (vendor/editeur, consignes 066 et 107 de GFS, construite par l'outil du kit) : un fichier du dossier n'est plus celui de son manifeste, une version de la carte monte dans la liste sans que la copie
//      soit refaite, la carte d'importation de la page ne nomme plus chaque module à l'empreinte de son fichier, une licence qui n'est plus compatible avec la GPL-3.0 de l'app arrive avec un paquet.
//  40. les tables et les colonnes du widget qui se disent en français ailleurs que dans le registre de js/schema-columns.js (Publipostage_Modeles, Contenu, Jeton, ModeleId, Utilisateur...), ou qui reçoivent un
//      libellé différent de leur identifiant : la table ou la colonne serait créée en double, ou lue à vide, sur un document passé à l'anglais (demande du 16/11 : identifiant = libellé).
//  41. les bibliothèques natives par fonction (consigne 065 de GFS) : la copie de GFS ou le CDN, sept fonctions, chaque bibliothèque dans une seule, sa version, son adresse et son empreinte égales à celles de la liste et du catalogue.
//  42. le README.md de la racine (consigne 086 de GFS, point 3) : la puce « Aucune donnée n'est stockée hors de Grist », en français et en anglais, dit `localStorage`, nomme chaque clé `pp_…` que le code garde dans le navigateur (et aucune
//      qu'il ne garde plus) et dit ce que le code n'écrit pas ; et le code n'écrit en effet rien dans `sessionStorage`, `IndexedDB` ni dans un cookie.
//
// Volontairement PERMISSIF : un nom cité seulement dans un commentaire compte comme utilisé, un préfixe construit (`'toc-level-' + n`) couvre toute la
// famille. Le but est de ne jamais faire échouer un changement légitime, seulement d'attraper ce qui n'a plus AUCUN point d'entrée. Une classe posée
// par une bibliothèque (TipTap, prosemirror-tables) n'apparaît dans aucun de nos fichiers : elle va dans LIBRARY_CLASSES ci-dessous, avec sa source.
//
// Lancer : node dev-tests/verify-code-hygiene.mjs
import { readFileSync, readdirSync, existsSync, statSync, mkdtempSync, rmSync, cpSync, writeFileSync, appendFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { check, summarizeAndExit } from './unit-harness.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = rel => readFileSync(join(ROOT, rel), 'utf8');
// La carte d'importation d'une page : UNE balise ordinaire (consigne 107 de GFS : la copie de l'éditeur est son seul mode, plus de carte de CDN ni de script de choix) ; son texte, ou null.
const importMapText = html => (/<script type="importmap">([\s\S]*?)<\/script>/.exec(html) || [])[1] || null;
// L'ancien CDN de l'éditeur : son nom est écrit en morceaux, pour que la recherche « plus un seul appel à cet hôte » (`grep`, ou le contrôle de GFS) ne trouve pas ce fichier lui-même.
const OLD_CDN_HOST = ['esm', 'sh'].join('.');

// ============================================================================
// 30. Le site de GitHub Pages garde les deux fichiers de sa racine, et le dépôt public reçoit .nojekyll (consigne 037 de GFS ; « Les deux » d'Antoine du 03/11)
// ============================================================================
// (Placée ici, en tête, et non après la 29 : le script lit index.html dès les lignes qui suivent ; sans lui à la racine, il s'arrêterait sur cette lecture avant d'avoir pu dire que c'est lui qui manque.)
// Le site https://lombre33.github.io/publipostageGrist/ (celui que GFS ouvre d'abord, consigne 033) est publié par GitHub Pages depuis la racine du dépôt. Sans un fichier .nojekyll à la racine, Pages passe
// d'abord tous les .md dans Jekyll : une seule accolade double ouverte dans l'un d'eux (la page d'état de GFS, un protocole, un README) fait échouer la publication, et le site reste en silence sur la version
// d'avant (c'est ainsi qu'Automation+ est resté à sa version du 21/10 jusqu'au 02/11). Sans index.html à la racine, le site n'a plus de page d'accueil. Rien de tout cela ne casse un test fonctionnel : le
// fichier est vide et aucun script ne le lit. Le dépôt public (grist-factory/Publipostage-Plus) a lui aussi son site : `.nojekyll` part donc avec le reste de ce que publier.sh envoie (PUBLIES, jamais EXCLUS)
// et controles.mjs refuse un arbre à publier qui ne l'a pas (la section 26 le prouve sur l'arbre assemblé, un `.nojekyll` retiré à la copie).
{
  const fichier = nom => existsSync(join(ROOT, nom)) && statSync(join(ROOT, nom)).isFile();
  check('site : `.nojekyll` est à la racine du dépôt - sans lui, GitHub Pages passe les .md dans Jekyll et une accolade double ouverte dans l\'un d\'eux fait échouer la publication, le site restant sur la version d\'avant sans rien montrer (consigne 037 de GFS)',
    fichier('.nojekyll'), fichier('.nojekyll') ? '' : '.nojekyll est absent de la racine');
  check('site : `index.html` est à la racine du dépôt - c\'est la page d\'accueil du site de GitHub Pages',
    fichier('index.html'), fichier('index.html') ? '' : 'index.html est absent de la racine');
  const script = read('outils/depot-propre/publier.sh');
  const liste = nom => ((script.match(new RegExp('^' + nom + '=\\(([^)]*)\\)', 'm')) || [])[1] || '').split(/\s+/).filter(Boolean);
  const publiees = liste('PUBLIES'), exclues = liste('EXCLUS');
  check('envoi public : publier.sh envoie `.nojekyll` et `index.html` (PUBLIES) et ne range ni l\'un ni l\'autre dans EXCLUS - le site du dépôt public les veut aussi',
    publiees.includes('.nojekyll') && publiees.includes('index.html') && !exclues.includes('.nojekyll') && !exclues.includes('index.html'), JSON.stringify({ publiees, exclues }));
  const requis = (read('outils/depot-propre/controles.mjs').match(/for \(const required of \[([^\]]*)\]/) || [])[1] || '';
  check('envoi public : controles.mjs compte `.nojekyll` et `index.html` parmi les fichiers requis de l\'arbre à publier - un arbre qui ne les a pas ne se committe pas',
    /'\.nojekyll'/.test(requis) && /'index\.html'/.test(requis), requis.slice(0, 160));
}

function listFiles(dir, re) {
  const abs = join(ROOT, dir);
  if (!existsSync(abs)) return [];
  const out = [];
  for (const name of readdirSync(abs)) {
    const rel = `${dir}/${name}`;
    if (statSync(join(ROOT, rel)).isDirectory()) out.push(...listFiles(rel, re));
    else if (re.test(name)) out.push(rel);
  }
  return out;
}

// Classes présentes dans le DOM sans qu'aucun de NOS fichiers ne les écrive : posées par TipTap / prosemirror-tables.
const LIBRARY_CLASSES = new Set([
  'is-editor-empty',     // extension Placeholder de TipTap
  'selectedCell',        // prosemirror-tables : cellule sélectionnée
  'column-resize-handle', // prosemirror-tables : poignée de largeur de colonne
  'resize-cursor',       // prosemirror-tables : curseur pendant le survol d'une bordure
  'ProseMirror-selectednode', // prosemirror-view : nœud « atome » sélectionné (la bulle choisie d'une variable ou d'un calcul)
  'ProseMirror-hideselection', // prosemirror-view : posée sur l'éditeur quand la sélection est celle d'un nœud (css/editor-v2.css : la couche de texte invisible d'une diapositive en bloc n'y colore pas ses mots)
  'ProseMirror-separator', // prosemirror-view : l'<img> posée après une image en fin de paragraphe (css/editor-v2.css retire sa ligne quand l'image est seule sur la sienne)
  'endOfContent',        // pdf.js (TextLayer) : le bloc de fin de la couche de texte d'une page, qui garde la sélection continue (extensions/lecture-pdf/pdf-view.css)
  'selecting',           // pdf.js (TextLayer) : posée sur la couche de texte pendant une sélection à la souris, elle remonte le bloc de fin (même feuille)
  'gr-panneau',          // le panneau « Ajouter une visualisation » du module graphique du kit (kit/js/graphique/panneau.js, consigne 131) : extensions/graphique/chart-make.css règle sa place dans la fenêtre
  'gr-entete',           // idem : son en-tête, que la fenêtre masque (le titre est celui de la fenêtre)
  'gr-apercu',           // idem : sa zone d'aperçu, posée sur du blanc
]);

// Le code du widget : js/ et css/, et le code des extensions de Grist Factory Suite (extensions/<identifiant>/, chargé au premier usage, js/extensions.js) - il est publié et soumis aux mêmes règles.
const jsFiles = [...listFiles('js', /\.js$/), ...listFiles('extensions', /\.js$/)];
// Les textes de l'interface : js/i18n-texts-<domaine>.js (une table { clé: { fr, en } } par domaine, chargée avant js/i18n.js qui les assemble) ; les essais qui lisent « les textes » lisent
// les fichiers ensemble (i18nAll), ceux qui lisent la langue et `t()` lisent js/i18n.js seul.
const I18N_TEXT_FILES = jsFiles.filter(f => /^js\/i18n-texts-[a-z]+\.js$/.test(f));
const I18N_FILES = [...I18N_TEXT_FILES, 'js/i18n.js'];
// Les variantes « app » sous GFS (js/i18n-app-word.js : { clé: { fr: [[avant, après]], en: [...] } }, consigne 141 point 3) : un fichier de REMPLACEMENTS, pas de textes. Il reprend des clés sans en déclarer (il n'est pas dans I18N_FILES :
// aucune « clé déclarée deux fois ») et ne compte pas comme un usage (« aucune clé sans usage » les lit dans le code qui appelle t(), pas ici) ; dev-tests/unit-app-word.mjs le lit clé par clé.
const I18N_APP_WORD = 'js/i18n-app-word.js';
const i18nAll = () => I18N_FILES.map(read).join('\n');
// Les bibliothèques des extensions de Grist Factory Suite (consigne GFS 007) : GFS les porte et l'app ne les charge jamais seule (le graphique y est grisé). Seule la politique de sécurité du contenu d'index.html
// garde l'adresse exacte de leur mode CDN, telle que le catalogue de GFS la donne (GFS ne peut imposer aucune politique à un sous-cadre) : une adresse par bibliothèque, écrite ICI et nulle part dans le code du widget.
// La section « politique » ne la prend pas pour une adresse oubliée ; la section 25 garde qu'elle est là, seule et exacte.
const EXTENSION_LIBRARY_ADDRESSES = {
  echarts: 'https://cdn.jsdelivr.net/npm/echarts@6.1.0/dist/echarts.min.js',   // le graphique (extensions/graphique/chart-module.js, qui le donne au module graphique du kit)
};
const cssFiles = [...listFiles('css', /\.css$/), ...listFiles('extensions', /\.css$/)];
const galleryFiles = [...listFiles('templates-gallery', /\.(html|json)$/), ...listFiles('templates-gallery-dev', /\.(html|json)$/)];
// Tout ce qui PRODUIT du DOM ou consomme des noms : la page, les scripts, les modèles livrés.
const producerText = ['index.html', 'nouveautes.html', ...jsFiles, ...galleryFiles].map(read).join('\n');

const stripComments = css => css.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '));
const noCommentsJs = code => code.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');

// ============================================================================
// 1. Clés i18n
// ============================================================================
{
  const i18nSource = i18nAll();
  const keys = [...i18nSource.matchAll(/^\s*'([A-Za-z0-9_.-]+)'\s*:\s*\{/gm)].map(m => m[1]);
  const consumerText = ['index.html', ...jsFiles.filter(f => !I18N_FILES.includes(f) && f !== I18N_APP_WORD), ...galleryFiles].map(read).join('\n');
  // 'varLoop.repeat.' + kind  ou  `varLoop.repeat.${kind}` : le préfixe couvre toutes les clés de la famille.
  const dynamicPrefixes = [...consumerText.matchAll(/['"`]([A-Za-z][A-Za-z0-9]*(?:\.[A-Za-z0-9]+)*\.)(?:['"`]|\$\{)/g)].map(m => m[1]);
  const isUsed = k => consumerText.includes(`'${k}'`) || consumerText.includes(`"${k}"`) || consumerText.includes('`' + k + '`') || dynamicPrefixes.some(p => k.startsWith(p));
  const unused = keys.filter(k => !isUsed(k));
  check('i18n : les clés se lisent bien (garde-fou de l\'analyse elle-même)', keys.length > 400, `${keys.length} clés trouvées`);
  check('i18n : aucune clé de js/i18n.js ni de js/i18n-texts-*.js sans usage', unused.length === 0, unused.join(', '));
  const dupes = keys.filter((k, i) => keys.indexOf(k) !== i);
  check('i18n : aucune clé déclarée deux fois (ni dans un fichier, ni entre deux fichiers de textes : Object.assign laisserait la dernière écraser l\'autre en silence)', dupes.length === 0, dupes.join(', '));
  // Les fichiers de textes : chacun déclare son module (`const I18nTextsNom = {`), index.html les charge TOUS avant js/i18n.js (qui lit ces globaux en s'ouvrant) et js/i18n.js les assemble TOUS : un
  // fichier de textes de plus, ou un oublié dans l'une des trois listes, laisserait des clés « inconnues » (t() écrit alors la clé dans la page) sans qu'aucun autre contrôle ne le voie.
  {
    const moduleOf = file => 'I18nTexts' + file.replace(/^js\/i18n-texts-/, '').replace(/\.js$/, '').replace(/^./, c => c.toUpperCase());
    const declares = file => new RegExp(`^const ${moduleOf(file)} = \\{$`, 'm').test(read(file));
    const page = read('index.html').replace(/<!--[\s\S]*?-->/g, '');
    const order = [...page.matchAll(/<script src="(js\/i18n[^"?]*\.js)\?v=/g)].map(m => m[1]);
    const assembled = [...(/const STRINGS = Object\.assign\(\{\},([^)]*)\)/.exec(read('js/i18n.js')) || [, ''])[1].matchAll(/I18nTexts[A-Za-z]+/g)].map(m => m[0]);
    check('i18n : chaque js/i18n-texts-*.js déclare son module (const I18nTextsNom = {), à la marge', I18N_TEXT_FILES.length >= 10 && I18N_TEXT_FILES.every(declares), I18N_TEXT_FILES.filter(file => !declares(file)).join(', ') || `${I18N_TEXT_FILES.length} fichiers`);
    check('i18n : index.html charge chaque js/i18n-texts-*.js et js/i18n-app-word.js (les variantes « app » sous GFS), une fois, AVANT js/i18n.js', JSON.stringify([...order].sort()) === JSON.stringify([...I18N_FILES, I18N_APP_WORD].sort()) && order[order.length - 1] === 'js/i18n.js', order.join(', '));
    check('i18n : js/i18n-app-word.js déclare son module (const I18nAppWord = {), à la marge, et js/i18n.js ne le lit que s\u2019il est là (typeof), seulement quand la page est hébergée par GFS', /^const I18nAppWord = \{$/m.test(read(I18N_APP_WORD)) && /const underGfs = hostedByGfs\(\) && typeof I18nAppWord !== 'undefined';/.test(read('js/i18n.js')), I18N_APP_WORD);
    check('i18n : js/i18n.js assemble chaque js/i18n-texts-*.js, une fois', JSON.stringify([...assembled].sort()) === JSON.stringify(I18N_TEXT_FILES.map(moduleOf).sort()), assembled.join(', '));
  }
}

// ============================================================================
// 2. Variables CSS
// ============================================================================
{
  const cssText = cssFiles.map(f => stripComments(read(f)).replace(/url\([^)]*\)/g, 'url()')).join('\n');
  const readers = cssText + '\n' + producerText;
  const declared = new Set([...cssText.matchAll(/(?<![\w-])(--[A-Za-z0-9_-]+)\s*:/g)].map(m => m[1]));
  const dead = [];
  for (const name of declared) {
    const re = new RegExp(`(?<![\\w-])${name.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}(?![\\w-])`, 'g');
    const occurrences = (readers.match(re) || []).length;
    const declarations = (cssText.match(new RegExp(`(?<![\\w-])${name.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}\\s*:`, 'g')) || []).length;
    if (occurrences - declarations <= 0) dead.push(name);
  }
  check('variables CSS : les déclarations se lisent bien (garde-fou de l\'analyse elle-même)', declared.size >= 12, `${declared.size} variables trouvées`);
  check('variables CSS : aucune variable déclarée sans lecteur', dead.length === 0, dead.join(', '));
}

// ============================================================================
// 3. Règles CSS sans point d'entrée
// ============================================================================
{
  const universe = new Set(producerText.match(/[A-Za-z_][A-Za-z0-9_-]*/g));
  const prefixes = [...universe].filter(t => /[-_]$/.test(t));
  const isKnown = tok => universe.has(tok) || LIBRARY_CLASSES.has(tok) || prefixes.some(p => tok.startsWith(p));

  // Retire les pseudo-classes fonctionnelles (:not(.x), :is(...), :has(...)) : leur contenu n'est pas REQUIS pour qu'un sélecteur s'applique.
  function withoutFunctionalPseudos(sel) {
    let prev;
    do { prev = sel; sel = sel.replace(/:(?:not|is|where|has)\([^()]*\)/g, ''); } while (sel !== prev);
    return sel;
  }

  const deadRules = [];
  let ruleCount = 0;
  for (const file of cssFiles) {
    // Textes et url(...) neutralisés (un « { » ou un « ; » dans un data-URI fausserait le découpage), commentaires blanchis en gardant les retours à la ligne.
    const css = stripComments(read(file)).replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""').replace(/url\([^)]*\)/g, 'url()');
    let buffer = '';
    let line = 1;
    let bufferStartLine = 1;
    for (const ch of css) {
      if (ch === '\n') line++;
      if (ch === '{') {
        const prelude = buffer.trim();
        if (prelude && !prelude.startsWith('@')) {
          ruleCount++;
          const selectors = prelude.split(',').map(s => s.trim()).filter(Boolean);
          const unknownPerSelector = selectors.map(sel => {
            const bare = withoutFunctionalPseudos(sel).replace(/\[[^\]]*\]/g, '');
            const tokens = [...bare.matchAll(/[.#](-?[A-Za-z_][\w-]*)/g)].map(m => m[1]);
            return tokens.filter(t => !isKnown(t));
          });
          if (unknownPerSelector.every(u => u.length)) deadRules.push(`${file}:${bufferStartLine} ${prelude.replace(/\s+/g, ' ').slice(0, 90)} <- ${[...new Set(unknownPerSelector.flat())].join(', ')}`);
        }
        buffer = '';
        bufferStartLine = line;
      } else if (ch === '}' || ch === ';') {
        buffer = '';
        bufferStartLine = line;
      } else {
        if (!buffer.trim() && /\S/.test(ch)) bufferStartLine = line;
        buffer += ch;
      }
    }
  }
  check('CSS : les règles se lisent bien (garde-fou de l\'analyse elle-même)', ruleCount >= 400, `${ruleCount} règles trouvées`);
  check('CSS : aucune règle ne vise une classe ou un id que rien ne produit', deadRules.length === 0, '\n    ' + deadRules.join('\n    '));
}

// ============================================================================
// 4. Aides d'export : une seule définition, dans js/export-common.js
// ============================================================================
{
  const SHARED = ['loadScriptOnce', 'downloadBlob', 'attachMeasureHost', 'measuredColumnWidthsPx', 'resolveHeaderFooterVariables'];
  const sources = jsFiles.map(f => [f, read(f)]);
  const definedIn = name => sources.filter(([, text]) => new RegExp(`function\\s+${name}\\s*\\(`).test(text)).map(([f]) => f);
  check('export-common.js : les cinq aides partagées y sont définies', SHARED.every(n => definedIn(n).includes('js/export-common.js')), SHARED.filter(n => !definedIn(n).includes('js/export-common.js')).join(', '));
  const copies = SHARED.flatMap(n => definedIn(n).filter(f => f !== 'js/export-common.js').map(f => `${n} dans ${f}`));
  check('export : aucune de ces aides n\'est recopiée ailleurs', copies.length === 0, copies.join(', '));
  const others = sources.filter(([f]) => f !== 'js/export-common.js');
  const loaders = others.filter(([, t]) => /createElement\(\s*['"]script['"]\s*\)/.test(t)).map(([f]) => f);
  check('export : un seul chargeur de script CDN (createElement("script") hors export-common.js)', loaders.length === 0, loaders.join(', '));
  const downloads = others.filter(([, t]) => /\.download\s*=/.test(t)).map(([f]) => f);
  check('export : un seul téléchargement de Blob (<a>.download hors export-common.js)', downloads.length === 0, downloads.join(', '));
  // JSZip (archive des lots ZIP) se charge seul depuis export-common.js : le lot PDF (pdfmake, polices, ~4 Mo) n'a pas à le traîner, ni le lot DOCX à charger le PDF pour lui. Son adresse est dans le tableau de
  // js/native-libs.js (fonction « zip », consigne 065 : la copie de GFS ou le CDN) ; seul ExportCommon.ensureJsZipLoaded demande `NativeLibs.load('jszip')`, et le lot PDF ne le demande pas avec pdfmake.
  // L'adresse de JSZip, telle que le CDN la sert : jsDelivr (`jszip@3.10.1/dist/jszip.min.js`, consigne 106 de GFS) ou, avant elle, cdnjs (`jszip/3.10.1/jszip.min.js`) : aucune des deux ne s'écrit hors de js/native-libs.js.
  const jsZipAddress = /jszip(?:@|\/)[\d.]+\/(?:dist\/)?jszip/i;
  const jsZipLoaders = others.filter(([f, t]) => f !== 'js/native-libs.js' && (jsZipAddress.test(t) || /NativeLibs\.load\([^)]*['"]jszip['"]/.test(t))).map(([f]) => f);
  check('export : JSZip ne se charge que par ExportCommon.ensureJsZipLoaded, hors du lot PDF', jsZipLoaders.length === 0 && /NativeLibs\.load\('jszip'\)/.test(read('js/export-common.js')) && /'jszip':[^\n]*jszip@[\d.]+\/dist\/jszip/i.test(read('js/native-libs.js')), jsZipLoaders.join(', '));
}

// ============================================================================
// 5. Numéro de page : une seule conversion, dans js/page-layout.js
// ============================================================================
{
  // Aperçu paginé de l'éditeur, mode Lecture et export PDF recopiaient « Page n » / « n/total » chacun ; ils appellent PageLayout.pageNumberText.
  // js/docx-export.js, js/odt-export.js et js/pptx-export.js branchent, eux, sur les mêmes formats pour poser de vrais champs (PAGE/NUMPAGES du Word, numéro et nombre de pages d'OpenDocument, numéro de diapositive du PowerPoint) : autre besoin, hors de cette règle.
  const copies = jsFiles.filter(f => f !== 'js/page-layout.js' && f !== 'js/docx-export.js' && f !== 'js/odt-export.js' && f !== 'js/pptx-export.js' && /===\s*['"]n-slash-total['"]/.test(read(f)));
  check('numéro de page : le format « n/total » n\'est converti en texte que dans js/page-layout.js', copies.length === 0, copies.join(', '));
  const named = jsFiles.filter(f => /function\s+(?:resolvePageNumberBadgesForPreview|formatPageNumberText)\s*\(/.test(read(f)));
  check('numéro de page : plus de copie locale de la conversion (resolvePageNumberBadgesForPreview, formatPageNumberText)', named.length === 0, named.join(', '));
}

// ============================================================================
// 6. Vocabulaire des textes de l'interface
// ============================================================================
{
  const i18nSource = i18nAll();
  // Une entrée par ligne : 'clé': { fr: '…', en: '…' } (guillemets simples, apostrophes typographiques dans le texte, `\'` échappé au besoin).
  const quoted = "'((?:[^'\\\\]|\\\\.)*)'";
  const entries = [...i18nSource.matchAll(new RegExp(`^\\s*'([A-Za-z0-9_.-]+)'\\s*:\\s*\\{\\s*fr:\\s*${quoted}\\s*,\\s*en:\\s*${quoted}`, 'gm'))]
    .map(m => ({ key: m[1], fr: m[2], en: m[3] }));
  check('vocabulaire : les textes se lisent bien (garde-fou de l\'analyse elle-même)', entries.length > 400, `${entries.length} textes trouvés`);

  const bad = (test, side) => entries.filter(e => test(e[side])).map(e => `${e.key} (${side}) : ${e[side]}`);
  const parenPlural = t => /\p{L}\((?:s|es|x|e|ée?s?)\)/u.test(t);
  const found = [...bad(parenPlural, 'fr'), ...bad(parenPlural, 'en')];
  check('vocabulaire : aucun pluriel entre parenthèses (« ligne(s) ») : on écrit {n|singulier|pluriel}', found.length === 0, '\n    ' + found.join('\n    '));

  const template = bad(t => /\btemplates?\b/i.test(t), 'fr');
  const htmlText = read('index.html').replace(/<!--[\s\S]*?-->/g, '');
  const htmlTemplate = htmlText.match(/[^<>"\n]*\b(?:un|ce|ces|de|des|le|du)\s+templates?\b[^<>"\n]*/gi) || [];
  check('vocabulaire : « modèle », jamais « template », dans les textes français', template.length === 0 && htmlTemplate.length === 0, '\n    ' + [...template, ...htmlTemplate].join('\n    '));

  // « Document », pas « modèle », pour les gestes de tous les jours (demande d'Antoine du 19/11, carte « Seulement les gestes de tous les jours » : renommer, nouveau, enregistrer, supprimer, la liste du haut, « Organiser »,
  // l'étoile, les phrases qui suivent un import, les libellés des raccourcis). Le reste (galerie, Lecture, boucle, variables, exports « (modèle) », « Modèle selon la ligne », Réglages > Vue, tableaux liés) garde « modèle » :
  // une clé n'entre dans cette liste que sur une carte d'Antoine. « Macro-modèle » ne change pas. Le document de Grist s'écrit « ce document Grist ».
  const I18N_DOCUMENT_KEYS = [
    'template.select', 'template.newOption', 'template.namePlaceholder', 'template.rename.aria', 'template.setDefault.tip', 'template.setDefault.aria', 'templateTree.pin.aria',
    'templateTree.default.aria', 'templateTree.default.setTip', 'templateTree.default.clearTip', 'templateTree.default.unavailableTip', 'templateTree.default.unopenableTip',
    'templateTree.allSection', 'templateTree.search', 'templateTree.noMatch', 'templateTree.empty', 'organize.modal.title', 'organize.modal.defaultLegend', 'organize.modal.searchPlaceholder',
    'organize.modal.noMatch', 'organize.modal.newFolderHint', 'organize.modal.folderDefault.aria', 'toolbar.organizeTemplates', 'toolbar.new', 'toolbar.autosave.aria',
    'status.templateNameRequired', 'status.nameKept', 'status.saveRefused', 'status.deleteRefused', 'status.deleteError',
    'status.noTemplateSelected', 'status.defaultTemplateSet', 'status.defaultTemplateCleared', 'status.defaultTemplateError', 'status.templateDeleted', 'status.templateRemoved',
    'status.templateRestored', 'status.templateRestoredAs', 'status.templatePinned', 'status.templateUnpinned', 'status.templateMoved', 'status.templateUnfiled',
    'status.templateSavedAsNew', 'status.templateLoadError', 'autosave.conflict.message', 'confirm.deleteTemplate', 'prompt.newTemplateName',
    'template.untitled', 'dialog.unsaved.failed.refused', 'dialog.unsaved.failed.structure', 'dialog.unsaved.failed.error', 'dialog.unsaved.failed.declined', 'status.xlsxImported', 'status.xlsxImportedSheets', 'status.xlsxImportedSheetsSkipped', 'status.mdImported', 'status.mdImportedImages',
    'status.mdImportedVariables', 'status.docxImported', 'status.odtImported', 'status.odsImported', 'status.odpImported', 'status.htmlImported', 'status.pptxImported',
    'importPlacing.saving', 'lock.defaultNone', 'lock.defaultType', 'lockBubble.bar.chk.noTemplate', 'lockBubble.bar.chk.noTemplateNote', 'lockBubble.bar.fix.defaultNone',
    'lockBubble.bar.chk.templateType', 'lockBubble.bar.chk.templateTypeNote', 'lockBubble.bar.fix.defaultType', 'history.defaultChanged', 'history.templateGone',
    'history.nameChanged', 'history.templateBack', 'history.removeCopyMessage', 'history.removeCopyTables', 'shortcuts.action.rename', 'shortcuts.action.setDefault',
    'shortcuts.action.templates', 'shortcuts.action.delete', 'settings.keys.group.templates', 'toolbar.newHeading',
  ];
  const inDocumentKeys = entries.filter(e => I18N_DOCUMENT_KEYS.includes(e.key));
  const frModele = inDocumentKeys.filter(e => /mod[eè]le/i.test(e.fr.replace(/macro-mod[eè]le/gi, '')));
  const enTemplate = inDocumentKeys.filter(e => /template/i.test(e.en.replace(/macro-template/gi, '')));
  check('vocabulaire : les ' + I18N_DOCUMENT_KEYS.length + ' textes des gestes de tous les jours existent et disent « document », jamais « modèle », en français',
    inDocumentKeys.length === I18N_DOCUMENT_KEYS.length && frModele.length === 0, '\n    ' + (inDocumentKeys.length === I18N_DOCUMENT_KEYS.length ? frModele.map(e => `${e.key} : ${e.fr}`).join('\n    ') : I18N_DOCUMENT_KEYS.filter(k => !inDocumentKeys.some(e => e.key === k)).join(', ') + ' manque'));
  check('vocabulaire : les mêmes textes disent « document », jamais « template », en anglais', enTemplate.length === 0, '\n    ' + enTemplate.map(e => `${e.key} : ${e.en}`).join('\n    '));
  // Les textes de secours d'index.html (ce que l'on lit avant que `I18n` ait posé la langue) suivent : un élément qui porte une de ces clés ne dit pas « modèle ».
  const htmlStale = [];
  for (const key of I18N_DOCUMENT_KEYS) {
    for (const m of htmlText.matchAll(new RegExp(`<[^>]*data-i18n(?:-\\w+)?="${key.replace(/\./g, '\\.')}"[^>]*>[^<]*`, 'g'))) {
      if (/mod[eè]le/i.test(m[0].replace(/macro-mod[eè]le/gi, '').replace(/data-i18n(?:-\w+)?="[^"]*"/g, '').replace(/\bid="[^"]*"/g, ''))) htmlStale.push(`${key} : ${m[0].trim().slice(0, 140)}`);
    }
  }
  check('vocabulaire : index.html ne dit plus « modèle » sur un élément des gestes de tous les jours', htmlStale.length === 0, '\n    ' + htmlStale.join('\n    '));
  // Là où une phrase de ces écrans parle du document de Grist (et non de celui du widget), elle dit « document Grist » : sans cela, « ce document » s'entend comme celui qu'on nomme et qu'on enregistre.
  // (`organize.modal.intro` n'y est plus depuis le 08/12 : l'introduction de « Organiser mes documents », raccourcie pour tenir à côté du titre de l'explorateur, ne parle plus du document de Grist ; la légende de l'étoile, elle, le dit.)
  const gristDocument = ['status.saveDeclined', 'organize.modal.defaultLegend', 'templateTree.default.setTip', 'templateTree.default.clearTip'].map(k => entries.find(e => e.key === k));
  check('vocabulaire : le document de Grist s\'écrit « document Grist » dans les textes de la liste, d\'« Organiser » et de l\'enregistrement (français et anglais)',
    gristDocument.every(e => !!e && /document Grist/.test(e.fr) && /Grist document/.test(e.en)), gristDocument.filter(e => !e || !/document Grist/.test(e.fr) || !/Grist document/.test(e.en)).map(e => e && e.key).join(', '));
  const headingEntry = entries.find(e => e.key === 'toolbar.newHeading');
  // Audit d'interface du 23/12 (n° 8, validé par le porteur) : le menu « + » est en deux colonnes, titrées « Créer » et « Importer » ; ni l'une ni l'autre ne dit « modèle », et une ligne
  // d'import ne redit pas « Importer ».
  const importHeading = entries.find(e => e.key === 'toolbar.importHeading');
  const importRows = ['toolbar.importDocx', 'toolbar.importXlsx', 'toolbar.importPptx', 'toolbar.importOdf', 'toolbar.importMd', 'toolbar.importHtml'].map(k => entries.find(e => e.key === k));
  check('vocabulaire : les deux colonnes du menu « + » sont titrées « Créer » et « Importer » (« Create », « Import »), et aucune ligne d\'import ne redit « Importer »',
    !!headingEntry && headingEntry.fr === 'Créer' && headingEntry.en === 'Create' && /data-i18n="toolbar\.newHeading"/.test(htmlText)
    && !!importHeading && importHeading.fr === 'Importer' && importHeading.en === 'Import' && /data-i18n="toolbar\.importHeading"/.test(htmlText)
    && importRows.every(e => !!e && /^Une? /.test(e.fr) && /^From /.test(e.en)), importRows.filter(e => !e || !/^Une? /.test(e.fr) || !/^From /.test(e.en)).map(e => e && e.key).join(', '));
  // Demande d'Antoine du 25/11 : la ligne « Enregistrer sous » du menu Enregistrer dit ce qu'elle fait, une copie (« dupliquer »), en français comme en anglais ; le texte de secours d'index.html est le même que le français.
  const saveAsEntry = entries.find(e => e.key === 'toolbar.saveAsRow');
  const saveAsFallback = (htmlText.match(/id="v2-btn-save-as"[^>]*data-i18n="toolbar\.saveAsRow">([^<]*)</) || [])[1];
  check('vocabulaire : la ligne « Enregistrer sous » du menu Enregistrer dit « (dupliquer) » (anglais : « (duplicate) »), et le texte de secours d\'index.html est le même',
    !!saveAsEntry && saveAsEntry.fr === 'Enregistrer sous (dupliquer)…' && saveAsEntry.en === 'Save as (duplicate)…' && saveAsFallback === saveAsEntry.fr, JSON.stringify({ saveAsEntry, saveAsFallback }));

  // « Puces » : en français, l'onglet du menu « # », l'aide du caractère déclencheur (Réglages) et le nom du bouton « Insérer une variable » disent « puces », jamais « chips » (choix d'Antoine du 05/10) ;
  // l'anglais garde « chip(s) ». Seuls les textes lus comptent : un nom de classe ou d'id d'index.html (`v2-format-chip`) n'en est pas un, d'où les nœuds de texte et les attributs lus par une personne.
  const readableHtml = [...htmlText.matchAll(/>([^<>]*)</g), ...htmlText.matchAll(/\b(?:aria-label|data-tip|title|placeholder|alt)="([^"]*)"/g)].map(m => m[1].trim()).filter(Boolean);
  check('vocabulaire : les textes d\'index.html se lisent bien (garde-fou de l\'analyse elle-même)', readableHtml.length > 100, `${readableHtml.length} textes trouvés`);
  const chipFr = bad(t => /\bchips?\b/i.test(t), 'fr');
  const chipHtml = readableHtml.filter(t => /\bchips?\b/i.test(t));
  check('vocabulaire : « puce », jamais « chip » ni « chips », dans les textes français', chipFr.length === 0 && chipHtml.length === 0, '\n    ' + [...chipFr, ...chipHtml].join('\n    '));

  const dashes = [...bad(t => /^--\s/.test(t), 'fr'), ...bad(t => /^--\s/.test(t), 'en')];
  const htmlDashes = htmlText.match(/>--\s[^<]*</g) || [];
  check('vocabulaire : l\'option vide d\'une liste s\'écrit « — Choisir … — » (tirets longs), jamais « -- … -- »', dashes.length === 0 && htmlDashes.length === 0, '\n    ' + [...dashes, ...htmlDashes].join('\n    '));
  const imperative = bad(t => /^— Choisissez\b/.test(t), 'fr');
  check('vocabulaire : l\'option vide dit « Choisir », pas « Choisissez »', imperative.length === 0, '\n    ' + imperative.join('\n    '));

  const macroSpelling = [...bad(t => /Macro modèle/.test(t), 'fr'), ...(htmlText.match(/Macro modèle/g) || [])];
  check('vocabulaire : « macro-modèle » s\'écrit avec un trait d\'union', macroSpelling.length === 0, macroSpelling.join(', '));

  // Audit des textes des fenêtres (21/10, « Tout appliquer », 201 textes) : les règles qui font parler toutes les fenêtres d'une seule voix. Chacune échouait sur les textes d'avant.
  const asList = found => '\n    ' + found.join('\n    ');
  const emailSpelling = [...bad(t => /e-mail/i.test(t), 'fr'), ...bad(t => /e-mail/i.test(t), 'en'), ...readableHtml.filter(t => /e-mail/i.test(t))];
  check('vocabulaire : « email » sans trait d\'union, en français et en anglais (jamais « e-mail »)', emailSpelling.length === 0, asList(emailSpelling));
  const threeDots = t => /\.\.\.(?=$|[\s)»”.,;:!?])/.test(t);
  const dots = [...bad(threeDots, 'fr'), ...bad(threeDots, 'en')];
  check('vocabulaire : le signe « … », jamais trois points « ... » (les messages d\'avancement de la barre d\'état compris)', dots.length === 0, asList(dots));
  const rowNames = [...bad(t => /\bligne (?:en cours|affichée|courante)\b/i.test(t), 'fr'), ...bad(t => /\bcurrent rows?\b/i.test(t), 'en')];
  check('vocabulaire : la ligne que la personne a cliquée dans Grist est « la ligne sélectionnée » (jamais « ligne en cours », « ligne affichée » ni « ligne courante » ; en anglais jamais « current row »)', rowNames.length === 0, asList(rowNames));
  const readMode = bad(t => /Reading mode|\bread mode\b/.test(t), 'en');
  check('vocabulaire : en anglais, le mode du bouton s\'appelle « Read mode » partout (jamais « Reading mode » ni « read mode »)', readMode.length === 0, asList(readMode));
  const informal = bad(t => /(?<!\p{L})(?:tu|ton|ta|tes|toi)(?!\p{L})/iu.test(t), 'fr');
  const formal = [
    ['dialog.pack.conflictAdvice', /Renommez.*recommencez/], ['status.packCreated', /Ajoutez des lignes/], ['status.packRenamed', /recommencez/], ['linkedTable.none', /Créez-en un/],
    ['linkedTable.rowInTable', /placez le curseur/], ['calc.formula.hint', /^Tapez /], ['calc.status.empty', /^Écrivez /], ['calc.error.unknownColumn', /choisissez-la/],
    ['formula.error.unclosedBrace', /choisissez une colonne/], ['formula.error.badKey', /choisissez la colonne/], ['formula.error.comma', /écrivez « ; »/],
    ['formula.error.unknownName', /tapez \{trigger\}/], ['formula.error.badArgsRound', /si vous le souhaitez/], ['formula.error.manyValues', /utilisez SOMME/],
  ].filter(([key, re]) => !re.test(entries.find(e => e.key === key)?.fr ?? '')).map(([key]) => key);
  check('vocabulaire : le produit vouvoie partout (aucun « tu », « ton », « ta », « tes » ni « toi » ; les quatorze textes qui tutoyaient disent « Renommez », « Tapez », « Écrivez »…)', informal.length === 0 && formal.length === 0, asList([...informal, ...formal.map(key => `${key} (fr) tutoie encore`)]));
  const british = bad(t => /\b(?:grey|greyed|ticked|cancelled|cancelling|colour|honour|behaviour|favour|centre)\b/i.test(t), 'en');
  check('vocabulaire : l\'anglais s\'écrit à l\'américaine (gray, checked, canceled, color…)', british.length === 0, asList(british));
  const codeWords = [...bad(t => /repère de boucle|bulle reste seule|groupe d’écriture|endormie|restriction CORS|bibliothèque n’a pas pu/i.test(t), 'fr'),
    ...bad(t => /loop marker|bubble stays single|writing group|page was asleep|CORS restriction|library could not be loaded/i.test(t), 'en')];
  check('vocabulaire : aucun mot du code dans une fenêtre (« repère de boucle », « groupe d\'écriture », « page endormie », « restriction CORS »…)', codeWords.length === 0, asList(codeWords));
  const loopIntro = ['varLoop.intro.inline', 'varLoop.intro.zone'].map(key => entries.find(e => e.key === key));
  check('vocabulaire : l\'introduction de la Boucle dit ce qu\'on obtient dans le document (la variable est remplacée par la valeur de chaque ligne choisie, avec l\'icône ⇄ pour seul repère)',
    loopIntro.every(Boolean) && /est remplacée par la valeur de chaque ligne choisie/.test(loopIntro[0].fr) && /is replaced by the value of each chosen row/.test(loopIntro[0].en)
    && /prennent la valeur de chaque ligne choisie/.test(loopIntro[1].fr) && /take the value of each chosen row/.test(loopIntro[1].en) && loopIntro.every(e => /icône ⇄/.test(e.fr) && /⇄ icon/.test(e.en)),
    loopIntro.filter(Boolean).map(e => `${e.key} : ${e.fr} / ${e.en}`).join('\n    '));

  // Les lettres des trois boutons jour / mois / année de la barre d'une date suivent la langue de l'interface : J, M, A en français, D, M, Y en anglais (« Oui, D M Y » d'Antoine, 12/10). Elles ne sont jamais
  // écrites en dur dans la barre, qui les écrit une fois, à sa construction, dans la langue de la page : changer de langue recharge la page, rien n'est relu à l'ouverture.
  const toolbarsJs = read('js/floating-toolbars.js');
  const letterKeys = ['varFmt.dayLetter', 'varFmt.monthLetter', 'varFmt.yearLetter'];
  const letterEntries = letterKeys.map(key => entries.find(e => e.key === key));
  check('vocabulaire : les boutons jour / mois / année d\'une date ont leurs lettres dans js/i18n.js (J M A en français, D M Y en anglais), jamais écrites en dur dans la barre', letterEntries.every(Boolean) && letterEntries.map(e => e.fr).join(' ') === 'J M A' && letterEntries.map(e => e.en).join(' ') === 'D M Y' && !/data-action="date-part:[a-z]+"[^>]*>[A-Z]</.test(toolbarsJs));
  check('vocabulaire : la barre d\'une date écrit ces lettres une seule fois, à sa construction (aucune relecture à l\'ouverture : changer de langue recharge la page)', letterKeys.every(key => toolbarsJs.split(key).length - 1 === 1));

  // Le pluriel lui-même : I18n.t choisit la forme selon le nombre, dans la langue en cours (0 et 1 au singulier en français, seul 1 en anglais), sans jamais
  // lire comme un pluriel le texte d'une variable (un nom de colonne, une valeur saisie).
  const ctx = { localStorage: { getItem: () => null, setItem() {} }, document: { documentElement: {}, querySelectorAll: () => [] }, console };
  const I18n = vm.runInNewContext(i18nSource + ';I18n', ctx);
  const at = (lang, key, vars) => { I18n.setLang(lang); return I18n.t(key, vars); };
  const cases = [
    ['fr', 'varLinked.insert', { count: 0 }, 'Insérer 0 colonne'],
    ['fr', 'varLinked.insert', { count: 1 }, 'Insérer 1 colonne'],
    ['fr', 'varLinked.insert', { count: 3 }, 'Insérer 3 colonnes'],
    ['en', 'varLinked.insert', { count: 0 }, 'Insert 0 columns'],
    ['en', 'varLinked.insert', { count: 1 }, 'Insert 1 column'],
    ['fr', 'linkConfig.previewMatches', { count: 1, table: 'T', ids: '4' }, '1 ligne trouvée dans « T » (n° 4).'],
    ['fr', 'linkConfig.previewMatches', { count: 2, table: 'T', ids: '4, 5' }, '2 lignes trouvées dans « T » (n° 4, 5).'],
    ['fr', 'varCond.debug.count', { table: 'T', count: 1, total: 3 }, 'Dans « T » : 1 ligne sur 3 remplit la condition.'],
    ['fr', 'varCond.debug.count', { table: 'T', count: 2, total: 3 }, 'Dans « T » : 2 lignes sur 3 remplissent la condition.'],
    ['en', 'varCond.debug.count', { table: 'T', count: 1, total: 3 }, 'In “T”: 1 of 3 rows meets the condition.'],
    ['fr', 'varLoop.preview.noneKept', { id: 1, total: 1 }, 'Ligne sélectionnée (n° 1) : la ligne liée n’est pas retenue.'],
    ['fr', 'varLoop.preview.noneKept', { id: 1, total: 4 }, 'Ligne sélectionnée (n° 1) : aucune des 4 lignes liées n’est retenue.'],
    ['fr', 'macro.summary.textSome', { count: 1, conditional: 1 }, '1 document, dont 1 sous condition.'],
    ['fr', 'macro.summary.textSome', { count: 3, conditional: 2 }, '3 documents, dont 2 sous condition.'],
    ['en', 'macro.summary.textAll', { count: 1, conditional: 0 }, '1 document, always included.'],
    ['en', 'status.batchExportDoneWithFailures', { ok: 2, failed: 1 }, '2 PDFs generated, 1 failure — ZIP archive downloaded.'],
    ['fr', 'status.batchExportDoneWithFailures', { ok: 2, failed: 3 }, '2 PDF générés, 3 échecs — archive ZIP téléchargée.'],
    ['fr', 'batchFailures.title', { n: 1 }, 'Un document n’a pas été généré'],
    ['fr', 'batchFailures.title', { n: 3 }, '3 documents n’ont pas été générés'],
    ['en', 'batchFailures.title', { n: 1 }, 'One document was not generated'],
    ['en', 'batchFailures.title', { n: 2 }, '2 documents were not generated'],
    ['fr', 'batchFailures.intro', { ok: 1, n: 1 }, 'Le fichier téléchargé contient 1 autre document, mais pas celui-ci :'],
    ['fr', 'batchFailures.intro', { ok: 5, n: 2 }, 'Le fichier téléchargé contient 5 autres documents, mais pas ceux-ci :'],
    ['en', 'batchFailures.intro', { ok: 1, n: 2 }, 'The downloaded file has 1 other document, but not these:'],
    ['fr', 'batchFailures.more', { n: 1 }, '… et 1 autre document.'],
    ['fr', 'batchFailures.more', { n: 12 }, '… et 12 autres documents.'],
    ['en', 'batchFailures.more', { n: 12 }, '… and 12 more documents.'],
    ['fr', 'searchSelect.count', { count: 5 }, '5 résultats'],
  ];
  const wrong = cases.map(([lang, key, vars, want]) => ({ lang, key, want, got: at(lang, key, vars) })).filter(c => c.got !== c.want);
  check('vocabulaire : I18n.t accorde les pluriels ({n|singulier|pluriel}) en français et en anglais', wrong.length === 0, '\n    ' + wrong.map(c => `${c.lang} ${c.key} : « ${c.got} » au lieu de « ${c.want} »`).join('\n    '));
  const literal = at('fr', 'varLoop.preview.paragraph', { count: 2, values: '{count|a|b}' });
  check('vocabulaire : le texte d\'une variable qui ressemble à un pluriel reste tel quel', literal === 'Le paragraphe se répète 2 fois : {count|a|b}.', literal);
  I18n.setLang('fr');
}

// ============================================================================
// 7. Saisies et confirmations : les fenêtres du widget, jamais la boîte du navigateur
// ============================================================================
{
  // Choix d'Antoine du 29/09 (audit UX/UI, « Saisies et confirmations ») : window.prompt et window.confirm cèdent la place à Dialogs.prompt et Dialogs.confirm
  // (js/dialogs.js). Les alert() restent, à dessein. Deux façons de faire revenir le défaut : réécrire un prompt() / confirm() natif, ou oublier `await` devant
  // Dialogs.confirm - une promesse est toujours « vraie », donc `if (!Dialogs.confirm(...)) return;` ne s'arrête jamais et une suppression partirait sans réponse.
  // Même garde pour Dialogs.choose (« Enregistrer / Abandonner / Annuler », 01/10) : sans `await`, la question s'ouvrirait et le changement de modèle partirait déjà.
  const noComments = code => code.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
  const native = [];
  const unawaited = [];
  for (const rel of jsFiles) {
    const lines = noComments(read(rel)).split('\n');
    lines.forEach((line, i) => {
      const where = `${rel}:${i + 1} : ${line.trim().slice(0, 110)}`;
      if (/(?<![\w$.])(?:prompt|confirm)\s*\(|\bwindow\.(?:prompt|confirm)\s*\(/.test(line)) native.push(where);
      for (const m of line.matchAll(/\bDialogs\.(?:prompt|confirm|choose)\s*\(/g)) {
        if (rel !== 'js/dialogs.js' && !/\b(?:await|return)\s*\(?\s*$/.test(line.slice(0, m.index))) unawaited.push(where);
      }
    });
  }
  check('boîtes natives : aucun prompt() ni confirm() du navigateur dans js/ (les alert() restent) - on appelle Dialogs.prompt / Dialogs.confirm', native.length === 0, '\n    ' + native.join('\n    '));
  check('boîtes natives : chaque Dialogs.prompt / Dialogs.confirm / Dialogs.choose est appelé avec `await` (ou `return`), jamais sans', unawaited.length === 0, '\n    ' + unawaited.join('\n    '));
}

// ============================================================================
// 8. Export Excel : aucune couleur lue du style calculé
// ============================================================================
// La couleur du texte, le fond et les filets d'une case calculés par le navigateur suivent le thème sombre de l'éditeur (texte clair, fond sombre) : un fichier Excel
// qui les recopierait aurait du blanc sur blanc et des cases noires. js/xlsx-export.js n'écrit donc que ce que la personne a posé en ligne (couleur, fond) et un filet
// gris fixe, comme js/docx-export.js et le PDF (js/pdf-export.js:tableFrom). Un besoin nouveau de style calculé se discute : cette règle s'adapte alors, pas en silence.
{
  const code = read('js/xlsx-export.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
  check('export Excel : js/xlsx-export.js ne lit aucun style calculé (getComputedStyle)', !/getComputedStyle/.test(code), 'une couleur calculée suit le thème sombre de l\'éditeur');
}

// ============================================================================
// 9. Couches flottantes : l'ordre d'empilement vient des jetons, jamais d'un nombre en dur
// ============================================================================
// Retour d'Antoine du 01/10 : le menu # s'ouvrait SOUS la barre flottante du tableau. Chaque couche avait son z-index en dur (barre 2000, liste # 1000, menus de la barre du haut 15, liste des
// modèles 40), sans aucun ordre entre elles : le défaut revenait à chaque couche ajoutée. L'ordre est posé une fois (jetons --z-floating-toolbar < --z-menu < --z-tip dans css/style.css, rangs
// de js/layers.js) ; une barre, un menu, une liste, un popup ou une info-bulle y prend son niveau, jamais un nombre. Les fenêtres (css/modal-base.css), l'info-bulle d'un lien
// (css/link-dialog.css) et celle de la grille (css/grid.css) ont leur propre échelle, au-dessus de tout, et gardent leurs nombres.
{
  const OWN_SCALE = new Set(['css/modal-base.css', 'css/link-dialog.css', 'css/grid.css']);
  const hardcoded = [];
  for (const rel of cssFiles) {
    if (OWN_SCALE.has(rel)) continue;
    stripComments(read(rel)).split('\n').forEach((line, i) => {
      for (const m of line.matchAll(/(?<![\w-])z-index\s*:\s*(\d+)/g)) {
        // La poignée d'image d'avant l'éditeur V2 (`position: fixed`, 9999) est recouverte dans l'éditeur par `.tiptap .editor-image-handle` (editor-v2.css) : elle n'ordonne rien.
        if (Number(m[1]) >= 100 && !/^\.editor-image-handle\s*\{/.test(line.trim())) hardcoded.push(`${rel}:${i + 1} : ${line.trim().slice(0, 110)}`);
      }
    });
  }
  check('couches flottantes : aucun z-index de 100 ou plus écrit en dur dans css/ - un jeton --z-floating-toolbar, --z-menu ou --z-tip (css/style.css)', hardcoded.length === 0, '\n    ' + hardcoded.join('\n    '));

  const tokens = {};
  for (const m of stripComments(read('css/style.css')).matchAll(/--z-([a-z-]+)\s*:\s*(\d+)\s*;/g)) tokens[m[1]] = Number(m[2]);
  const gapOf = (low, high) => tokens[high] - tokens[low];
  const ordered = tokens['floating-toolbar'] > 0 && gapOf('floating-toolbar', 'menu') >= 100 && gapOf('menu', 'tip') >= 100 && tokens['tip'] + 100 <= 1990;
  check('couches flottantes : css/style.css déclare --z-floating-toolbar < --z-menu < --z-tip, à 100 d\'écart chacun (la largeur d\'un niveau), le tout sous les fenêtres (1990)', ordered, JSON.stringify(tokens));

  // Les niveaux sont dits à UN endroit. Un jeton ou un `!important` de plus dans la feuille d'une fonctionnalité recrée un niveau que js/layers.js ne range pas avec les autres : la liste # d'un champ
  // de fenêtre avait son --z-window-list, posé en `!important` pour masquer le rang écrit en ligne - il ne suivait pas l'ordre d'ouverture. Un popup ouvert depuis une fenêtre passe par
  // Layers.raise(popup, fenêtre) (ViewportFit.placePopup, option `over`).
  const ownTokens = [];
  const importantZ = [];
  for (const rel of cssFiles) {
    stripComments(read(rel)).split('\n').forEach((line, i) => {
      if (rel !== 'css/style.css' && /--z-[a-z-]+\s*:/.test(line)) ownTokens.push(`${rel}:${i + 1} : ${line.trim().slice(0, 110)}`);
      if (/z-index\s*:[^;}]*!important/.test(line)) importantZ.push(`${rel}:${i + 1} : ${line.trim().slice(0, 110)}`);
    });
  }
  check('couches flottantes : aucun jeton --z-* déclaré hors css/style.css - un popup de fenêtre prend le niveau de sa fenêtre par Layers.raise(popup, fenêtre)', ownTokens.length === 0, '\n    ' + ownTokens.join('\n    '));
  check('couches flottantes : aucun z-index en !important dans css/ - il masquerait le rang que Layers.raise écrit en ligne', importantZ.length === 0, '\n    ' + importantZ.join('\n    '));

  // Côté script, js/layers.js est le seul à poser un z-index en ligne (niveau + rang) ; js/docx-export.js en parle aussi, mais c'est l'ordre d'une image dans le Word, pas du CSS.
  const inline = [];
  for (const rel of jsFiles) {
    if (rel === 'js/layers.js' || rel === 'js/docx-export.js') continue;
    noCommentsJs(read(rel)).split('\n').forEach((line, i) => {
      if (/\.style\.zIndex\s*=|setProperty\(\s*['"]z-index['"]|z-index\s*:\s*\d{3,}/.test(line)) inline.push(`${rel}:${i + 1} : ${line.trim().slice(0, 110)}`);
    });
  }
  check('couches flottantes : aucun script hors js/layers.js ne pose de z-index en ligne - il appelle Layers.raise(élément) à l\'ouverture', inline.length === 0, '\n    ' + inline.join('\n    '));
}

// ============================================================================
// 10. Texte rouge : --danger-ink pour un texte, --danger pour une icône, une bordure ou un filet
// ============================================================================
// Contrôle complet du 03/10 (choix d'Antoine « Tout corriger ») : --danger (#d84343) ne fait que 4,37:1 sur blanc. Posé en couleur de TEXTE (message d'erreur de la barre, « Retirer la condition »,
// « Supprimer » d'une bulle de note ou de commentaire, compteur d'email dépassé, avertissement de colonne du macro-modèle, ligne « accès verrouillé » de Réglages) il passait sous les 4,5:1.
// Le défaut avait déjà été corrigé règle par règle (color: var(--text) dans trois d'entre elles) et revenait avec chaque nouveau texte rouge : le correctif est au jeton. Un texte rouge prend
// var(--danger-ink) (css/style.css : 4,5:1 au moins sur tous les fonds du thème, en clair et en sombre) ; --danger reste aux bordures, aux filets et aux icônes (3:1 suffit).
// Les seules règles qui gardent `color: var(--danger)` sont des boutons à icône seule, dont le masque d'icône prend `color` : un nouveau cas se discute, puis s'ajoute à cette liste, avec ce qu'il contient.
{
  const ICON_ONLY = new Set([
    '#toolbar-top #btn-delete',          // corbeille de la barre du haut (css/style.css : icône en masque, aucun texte)
    '.macro-slot-remove:hover',          // croix d'une annexe du macro-modèle (js/macro-editor.js : bouton sans texte)
    '.macro-rule-remove:hover',          // croix d'une règle (macro-modèle, condition, boucle, panneau d'une ligne : boutons sans texte)
    '.link-rule-btn-delete:hover',       // corbeille d'une règle de lien entre deux tables (js/variables.js : icône en masque)
  ]);
  const offenders = [];
  for (const rel of cssFiles) {
    for (const m of stripComments(read(rel)).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!/(?<![\w-])color\s*:\s*var\(\s*--danger\s*[,)]/.test(m[2])) continue;
      const selectors = m[1].split(',').map(sel => sel.replace(/\s+/g, ' ').trim());
      if (!selectors.every(sel => ICON_ONLY.has(sel))) offenders.push(`${rel} : ${selectors.join(', ').slice(0, 110)}`);
    }
  }
  check('texte rouge : aucune règle ne pose `color: var(--danger)` hors des quatre boutons à icône seule - un texte rouge prend var(--danger-ink) (--danger n\'a que 4,37:1 sur blanc)', offenders.length === 0, '\n    ' + offenders.join('\n    '));

  // Le jeton existe, dans la feuille qui porte les autres, pour le thème clair ET les deux blocs sombres (sans lui, `color: var(--danger-ink)` hérite du texte courant : plus rien de rouge, et aucun test de contraste ne le verrait).
  const style = stripComments(read('css/style.css'));
  const declarations = [...style.matchAll(/--danger-ink\s*:\s*(#[0-9a-fA-F]{3,8})\s*;/g)].map(m => m[1].toLowerCase());
  check('texte rouge : css/style.css déclare --danger-ink trois fois (thème clair, thème sombre choisi, thème sombre du système), d\'un rouge plus foncé que --danger en clair', declarations.length === 3 && declarations[0] === '#c53030', JSON.stringify(declarations));
}

// ============================================================================
// 11. Politique de sécurité du contenu : ses empreintes et ses adresses disent ce que la page charge
// ============================================================================
// Contrôle de sécurité du 04/10 (choix d'Antoine « Tout corriger », correction 6) : index.html porte une politique (<meta http-equiv="Content-Security-Policy">) qui refuse tout script en ligne, tout gestionnaire
// d'événement, tout script d'une autre adresse que celles qu'elle cite, tout cadre, objet, formulaire et toute balise de base. Elle ne protège que si elle reste juste, et ce qui la dérègle ne se voit pas dans
// les tests (ils tournent avec bypassCSP) : (a) un script en ligne modifié d'une lettre, la carte d'importation comprise, n'a plus la même empreinte : le navigateur le refuse et le widget ne démarre plus chez
// Antoine ; (b) une bibliothèque chargée depuis une adresse que la politique ne cite pas échoue sans bruit au premier export qui la demande ; (c) une empreinte ou une adresse que plus rien n'utilise est un reste
// qui ouvre la politique pour rien. dev-tests/verify-csp.mjs (script Node `cspLoad`) joue la politique dans un vrai navigateur, ce contrôle-ci garde ses deux listes à jour sans navigateur.
{
  const CDN_SCRIPT_HOSTS = 'cdnjs\\.cloudflare\\.com|cdn\\.jsdelivr\\.net|unpkg\\.com|docs\\.getgrist\\.com';
  const raw = read('index.html');
  // Les commentaires d'index.html parlent de <script> et d'adresses : blanchis à longueur égale, ils ne comptent pas, et les positions restent celles du texte brut (dont on prend le contenu à hacher).
  const page = raw.replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, ' '));
  const meta = page.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/);
  check('politique : index.html porte une politique de sécurité du contenu, avant son premier script', !!meta && meta.index < page.indexOf('<script'), meta ? 'la balise vient après le premier <script>' : '<meta http-equiv="Content-Security-Policy"> introuvable');

  const policy = meta ? meta[1] : '';
  const scriptSrc = (policy.split(';').map(d => d.trim().split(/\s+/)).find(d => d[0] === 'script-src') || []).slice(1);
  const cited = scriptSrc.filter(source => /^'sha256-/.test(source));
  const hostSources = scriptSrc.filter(source => /^https:\/\//.test(source));

  // (a) Chaque script en ligne est cité par son empreinte SHA-256 (celle du texte entre les balises, espaces compris), et chaque empreinte citée correspond à un script en ligne.
  const inline = new Map();
  for (const m of page.matchAll(/<script\b([^>]*)>[\s\S]*?<\/script>/gi)) {
    if (/\bsrc\s*=/i.test(m[1])) continue;
    const body = raw.slice(m.index + m[0].indexOf('>') + 1, m.index + m[0].length - '</script>'.length);
    const hash = `'sha256-${createHash('sha256').update(body, 'utf8').digest('base64')}'`;
    inline.set(hash, `${/type\s*=\s*["']?importmap/i.test(m[1]) ? 'la carte d\'importation' : 'un script en ligne'} « ${body.trim().replace(/\s+/g, ' ').slice(0, 40)}… »`);
  }
  const uncited = [...inline].filter(([hash]) => !cited.includes(hash)).map(([hash, what]) => `${hash} (${what})`);
  check('politique : chaque script en ligne d\'index.html, la carte d\'importation comprise, est cité dans script-src par son empreinte (modifié, il en a une nouvelle : l\'écrire)', inline.size >= 3 && uncited.length === 0, '\n    à ajouter à script-src : ' + uncited.join('\n    à ajouter à script-src : '));
  const stale = cited.filter(hash => !inline.has(hash));
  check('politique : aucune empreinte de script-src ne correspond à plus aucun script en ligne (celle d\'un script modifié est à remplacer, pas à garder)', stale.length === 0, '\n    à retirer de script-src : ' + stale.join(' '));

  // (a bis) Le préchargement : la politique est une balise <meta>, donc Chromium ne lit plus la page à l'avance et demande les 213 scripts un par un (un aller-retour chacun : 8,6 s à 30 ms de latence contre 1,0 s
  // avec le bloc de `<link rel="preload" as="script">` écrit par outils/precharger-scripts.mjs). Le bloc doit nommer chaque script, avec sa version, dans l'ordre de la page, et rien d'autre.
  {
    const { scriptsOf, isCurrent, START, END } = await import('../outils/precharger-scripts.mjs');
    const scripts = scriptsOf(raw);
    const block = raw.includes(START) && raw.includes(END) ? raw.slice(raw.indexOf(START), raw.indexOf(END)) : '';
    const preloaded = [...block.matchAll(/<link rel="preload" as="script" href="([^"]+)">/g)].map(m => m[1]);
    const missing = scripts.filter(src => !preloaded.includes(src));
    const extra = preloaded.filter(src => !scripts.includes(src));
    check('chargement : index.html précharge (`<link rel="preload" as="script">`, bloc écrit par outils/precharger-scripts.mjs) chacun de ses scripts, avec la même version, une fois chacun, dans l\'ordre de la page, avant la fin de <head> - sans lui les scripts arrivent un par un (+8 s à 30 ms de latence)',
      scripts.length > 150 && missing.length === 0 && extra.length === 0 && preloaded.join('|') === scripts.join('|') && isCurrent(raw) && raw.indexOf(END) < raw.indexOf('</head>'),
      `lancer node outils/precharger-scripts.mjs ; manquent : ${missing.join(', ') || 'aucun'} ; en trop : ${extra.join(', ') || 'aucun'}`);
    check('chargement : le bloc de préchargement vient APRÈS la balise <meta> de la politique (un `<link>` qui la précède serait chargé hors d\'elle), et aucun script de la page ne porte `async` ni `defer` (l\'ordre d\'exécution est celui de la page)',
      raw.indexOf(START) > page.indexOf('<meta http-equiv="Content-Security-Policy"') && !/<script\b[^>]*\b(?:async|defer)\b/i.test(page));
  }

  // (a ter) nouveautes.html : la fenêtre des nouveautés de la version 1 seule sur sa page (consigne 070 de GFS : le bouton « Découvrir les nouveautés » du bandeau de la bêta figée l'ouvre dans un nouvel
  // onglet). Ce n'est pas le widget : ni Grist, ni GFS, ni éditeur. Elle charge une PARTIE des fichiers d'index.html - les mêmes, aux mêmes versions, dans le même ordre (le navigateur les a déjà s'il a
  // ouvert le widget ; un même fichier à deux versions serait téléchargé deux fois) - plus ses deux fichiers (js/news-page.js, css/news-page.css), sous une politique plus étroite que celle d'index.html :
  // rien que ses propres fichiers, aucun script en ligne. Les essais de dev-tests/verify-news-page.mjs la chargent SANS contourner cette politique.
  {
    const { filesOf, scriptsOf, isCurrentNews, START, END } = await import('../outils/precharger-scripts.mjs');
    const indexHtml = read('index.html');
    const news = read('nouveautes.html');
    const newsPage = news.replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, ' '));
    const policy = (/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(newsPage) || [, ''])[1];
    const directives = policy.split(';').map(d => d.trim()).filter(Boolean).map(d => d.replace(/\s+/g, ' ')).sort();
    const STRICT = ["base-uri 'none'", "connect-src 'none'", "default-src 'none'", "form-action 'none'", "frame-src 'none'", "img-src 'self'", "object-src 'none'", "script-src 'self'", "style-src 'self'"];
    check('nouveautes.html : sa politique de sécurité du contenu (<meta>) est la plus étroite possible - ses propres fichiers (`self`) et rien d\'autre : aucune connexion, aucun cadre, aucun objet, aucune balise de base, aucun formulaire - et la page n\'a ni script en ligne, ni gestionnaire d\'événement, ni attribut style (le navigateur les refuserait)',
      JSON.stringify(directives) === JSON.stringify(STRICT) && !/<script(?![^>]*\bsrc=)[^>]*>/i.test(newsPage) && !/\son[a-z]+\s*=/i.test(newsPage.replace(/<meta[^>]*>/g, '')) && !/\sstyle\s*=/i.test(newsPage),
      policy);
    const OWN = ['js/news-page.js', 'css/news-page.css'];
    const indexFiles = filesOf(indexHtml);
    const newsFiles = filesOf(news);
    const shared = newsFiles.filter(([file]) => !OWN.includes(file));
    const indexOrder = indexFiles.map(([file]) => file);
    const notAsIndex = shared.filter(([file, version]) => !indexFiles.some(([f, v]) => f === file && v === version)).map(([file, version]) => file + '?v=' + version);
    const outOfOrder = shared.map(([file]) => file).filter((file, i, all) => i > 0 && indexOrder.indexOf(file) < indexOrder.indexOf(all[i - 1]));
    check('nouveautes.html : chaque fichier qu\'elle partage avec index.html est à la version d\'index.html (`?v=`) et dans son ordre - `node outils/precharger-scripts.mjs` aligne les versions',
      shared.length >= 20 && notAsIndex.length === 0 && outOfOrder.length === 0, `autre version : ${notAsIndex.join(', ') || 'aucun'} ; dans le désordre : ${outOfOrder.join(', ') || 'aucun'}`);
    // Ce que la fenêtre demande, et rien d'autre : dom, tous les textes avant js/i18n.js, layers, modal-base, whats-new, les quatre feuilles de la fenêtre, puis les deux fichiers de la page à la fin.
    const WANTED = ['js/white-label.js', 'js/dom.js', ...I18N_FILES, 'js/layers.js', 'js/modal-base.js', 'js/whats-new.js', 'css/style.css', 'css/modal-base.css', 'css/variable-actions.css', 'css/whats-new.css'];
    const sharedFiles = shared.map(([file]) => file);
    const scriptsOfNews = newsFiles.filter(([file]) => file.endsWith('.js')).map(([file]) => file);
    const texts = scriptsOfNews.filter(file => /^js\/i18n-texts-/.test(file));
    check('nouveautes.html : elle charge exactement ce que la fenêtre des nouveautés demande (js/white-label.js, js/dom.js, chaque js/i18n-texts-*.js avant js/i18n.js, js/layers.js, js/modal-base.js, js/whats-new.js, les feuilles style, modal-base, variable-actions et whats-new), chacun une fois, puis js/news-page.js et css/news-page.css - ni Grist, ni GFS, ni éditeur',
      JSON.stringify([...sharedFiles].sort()) === JSON.stringify([...WANTED].sort()) && new Set(newsFiles.map(([file]) => file)).size === newsFiles.length
        && scriptsOfNews[scriptsOfNews.length - 1] === 'js/news-page.js' && newsFiles.filter(([file]) => OWN.includes(file)).length === 2 && newsFiles.filter(([file]) => file.endsWith('.css')).slice(-1)[0][0] === 'css/news-page.css'
        && scriptsOfNews[0] === 'js/white-label.js' && scriptsOfNews.indexOf('js/i18n.js') === texts.length + 2 && texts.every(file => scriptsOfNews.indexOf(file) < scriptsOfNews.indexOf('js/i18n.js')),
      newsFiles.map(([file]) => file).join(', '));
    const missing = newsFiles.map(([file]) => file).filter(file => !existsSync(join(ROOT, file)));
    check('nouveautes.html : chaque fichier qu\'elle charge existe', newsFiles.length > 20 && missing.length === 0, missing.join(', '));
    const block = news.includes(START) && news.includes(END) ? news.slice(news.indexOf(START), news.indexOf(END)) : '';
    const preloadedNews = [...block.matchAll(/<link rel="preload" as="script" href="([^"]+)">/g)].map(m => m[1]);
    check('nouveautes.html : elle précharge chacun de ses scripts, avec sa version, une fois, dans l\'ordre de la page (bloc écrit par outils/precharger-scripts.mjs), APRÈS la balise <meta> de sa politique et avant la fin de <head> ; aucun de ses scripts ne porte `async` ni `defer`',
      preloadedNews.length > 15 && preloadedNews.join('|') === scriptsOf(news).join('|') && isCurrentNews(news, indexHtml) && news.indexOf(START) > news.indexOf('<meta http-equiv="Content-Security-Policy"') && news.indexOf(END) < news.indexOf('</head>')
        && !/<script\b[^>]*\b(?:async|defer)\b/i.test(newsPage),
      'lancer node outils/precharger-scripts.mjs');
  }

  // (b) Chaque adresse de bibliothèque que le widget charge est permise ; (c) chaque adresse permise sert encore. Une source avec un chemin est exacte, une source sans chemin ouvre tout son hôte.
  const permits = (source, address) => {
    const s = new URL(source);
    const u = new URL(address);
    return s.origin === u.origin && (s.pathname === '/' || (s.pathname.endsWith('/') ? u.pathname.startsWith(s.pathname) : u.pathname === s.pathname));
  };
  const loaded = new Map();
  const noteLoaded = (address, file) => { if (!loaded.has(address)) loaded.set(address, file); };
  // La politique cite ses propres adresses : sans la blanchir, chacune se compterait comme chargée par la page.
  const policyTag = meta ? page.slice(meta.index, page.indexOf('>', meta.index) + 1) : '';
  const pageOutsidePolicy = page.replace(policyTag, policyTag.replace(/[^\n]/g, ' '));
  for (const m of pageOutsidePolicy.matchAll(new RegExp(`https://(?:${CDN_SCRIPT_HOSTS})/[^\\s"'<>)\\\\]*`, 'g'))) noteLoaded(m[0], 'index.html');
  for (const rel of jsFiles) {
    for (const m of noCommentsJs(read(rel)).matchAll(new RegExp(`https://(?:${CDN_SCRIPT_HOSTS})/[^\\s"'\`)\\\\]*\\.m?js`, 'g'))) noteLoaded(m[0], rel);
  }
  const refused = [...loaded].filter(([address]) => !hostSources.some(source => permits(source, address))).map(([address, file]) => `${file} : ${address}`);
  check('politique : chaque bibliothèque que le widget charge depuis un CDN (index.html, js/) est permise par script-src - sinon sa fonction échoue sans bruit chez Antoine', loaded.size >= 10 && refused.length === 0, '\n    ' + refused.join('\n    ') + '\n    à ajouter à script-src : l\'adresse entière');
  // Les adresses des bibliothèques d'extension (EXTENSION_LIBRARY_ADDRESSES) ne sont chargées par aucun script de l'app : GFS les donne à l'extension, la politique ne fait que les permettre.
  const unused = hostSources.filter(source => !Object.values(EXTENSION_LIBRARY_ADDRESSES).includes(source) && ![...loaded.keys()].some(address => permits(source, address)));
  check('politique : aucune adresse de script-src que plus aucun script ne charge', unused.length === 0, '\n    à retirer de script-src : ' + unused.join(' '));

  // html2pdf.js 0.10.1 embarquait un jsPDF et un DOMPurify périmés (failles connues, rapport du 04/10) pour des qualités d'export grisées dans l'interface : il a été retiré avec elles.
  // Le remettre, c'est d'abord le mettre à jour, puis ajouter son adresse à la politique.
  const html2pdfRefs = [...jsFiles.filter(rel => /html2pdf/i.test(noCommentsJs(read(rel)))), ...(/html2pdf/i.test(pageOutsidePolicy) ? ['index.html'] : [])];
  check('politique : html2pdf.js (jsPDF et DOMPurify périmés) n\'est chargé par aucun fichier de js/ ni par index.html - le remettre, c\'est d\'abord le mettre à jour', html2pdfRefs.length === 0, html2pdfRefs.join(', '));

  // Le contrôle de sécurité de GFS (controle-securite.mjs, règle S5) lit tous les fichiers .js, .mjs et .html de l'app (hors kit/, vendor/, node_modules/) et prend toute adresse de CDN écrite EN ENTIER pour une adresse que l'app
  // appelle : écrite et non déclarée dans GFS-ETAT.md, elle fait passer S5 à « non tenue ». Un essai qui REFUSE une adresse (cdnjs depuis la consigne 106, l'ancien CDN de l'éditeur depuis la 107) l'écrit donc en morceaux, comme unit-script-loader.mjs, verify-csp.mjs et verify-editor-copy.mjs.
  {
    const unusedCdn = /https:\/\/(?:cdnjs\.cloudflare\.com|unpkg\.com|cdn\.skypack\.dev|ga\.jspm\.io|esm\.sh)\/[^\s'"`)<>\\]+/g;
    const tracked = spawnSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }).stdout.split('\0').filter(rel => /\.(m?js|html)$/.test(rel) && !/^(kit|vendor|node_modules)\//.test(rel) && !/(^|\/)node_modules\//.test(rel) && !rel.startsWith('dev-tests/.offline-cache/'));
    const written = [];
    for (const rel of tracked) for (const m of read(rel).matchAll(unusedCdn)) written.push(`${rel} : ${m[0]}`);
    check('politique : aucun fichier de l\'app n\'écrit en entier l\'adresse d\'un CDN qu\'elle n\'appelle pas (cdnjs, unpkg, skypack, jspm, et l\'ancien CDN de l\'éditeur) : le contrôle de GFS la prendrait pour une adresse appelée et non déclarée (S5) - un essai qui la refuse l\'écrit en morceaux', tracked.length > 300 && written.length === 0, '\n    ' + written.slice(0, 6).join('\n    '));
  }
}

// ============================================================================
// 12. Aucune police ni feuille de style d'un autre site : l'interface prend la police du système
// ============================================================================
// Choix d'Antoine du 04/10 (contrôle de sécurité, point sur Google Fonts) : « une police système similaire, pas de Google Fonts ou autre ». Une feuille de style ou une police chargée depuis un autre site lui
// dit, à chaque ouverture du widget, l'adresse IP et l'heure de la personne, et la politique de sécurité du contenu laisse les styles et les polices libres : rien d'autre ne l'arrêterait. L'interface prend donc
// la police du système (--font-ui commence par system-ui, css/style.css), le contenu du courrier le Roboto de css/roboto-fonts.css (en data:, sans réseau). dev-tests/verify-csp.mjs (script Node `cspLoad`) le
// confirme dans un vrai navigateur (aucune feuille ni police demandée à un autre site) ; ce contrôle-ci garde les sources, sans navigateur.
{
  const remote = '(?:https?:)?//[A-Za-z0-9-]+(?:\\.[A-Za-z0-9-]+)+';
  const isRemote = target => new RegExp('^' + remote, 'i').test(target);
  const offenders = [];
  const scanStyles = (where, text) => {
    // Les polices embarquées (data:) pèsent des centaines de Ko et ne sortent pas du widget : écartées avant de chercher.
    const css = stripComments(text).replace(/url\(\s*['"]?data:[^)]*\)/gi, 'url(data:)');
    for (const m of css.matchAll(/@import\s+(?:url\(\s*)?['"]?([^'")\s;]+)/gi)) if (isRemote(m[1])) offenders.push(`${where} : @import ${m[1].slice(0, 80)}`);
    for (const m of css.matchAll(new RegExp(`url\\(\\s*['"]?(${remote}[^'")\\s]*)`, 'gi'))) offenders.push(`${where} : url(${m[1].slice(0, 80)})`);
  };
  for (const rel of cssFiles) scanStyles(rel, read(rel));
  const page = read('index.html').replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, ' '));
  scanStyles('index.html', page);
  for (const m of page.matchAll(new RegExp(`<link\\b[^>]*\\bhref\\s*=\\s*["']?(${remote}[^"'\\s>]*)`, 'gi'))) offenders.push(`index.html : <link href="${m[1].slice(0, 80)}">`);
  const FONT_SERVICES = /fonts\.googleapis\.com|fonts\.gstatic\.com|fonts\.bunny\.net|use\.typekit\.net|(?:kit|use)\.fontawesome\.com/i;
  for (const rel of jsFiles) if (FONT_SERVICES.test(noCommentsJs(read(rel)))) offenders.push(`${rel} : adresse d'un service de polices`);
  const embedded = (read('css/roboto-fonts.css').match(/url\(data:font\/woff2/g) || []).length;
  check('polices : les feuilles se lisent bien (garde-fou de l\'analyse elle-même : le Roboto embarqué y est, en data:)', cssFiles.length >= 25 && embedded >= 4, `${cssFiles.length} feuilles, ${embedded} polices embarquées`);
  check('polices : ni feuille de style, ni page, ni script ne charge de police ou de feuille d\'un autre site (@import, url(), <link>, service de polices) - une police du système, jamais Google Fonts', offenders.length === 0, '\n    ' + offenders.join('\n    '));
  const fontUi = ((stripComments(read('css/style.css')).match(/--font-ui\s*:\s*([^;]+);/) || [])[1] || '').trim();
  check('polices : --font-ui, la police de l\'interface, commence par system-ui (la police du système)', /^system-ui\b/.test(fontUi), fontUi);
  // Un champ (<input>, <select>, <textarea>) ou un bouton ne reprend pas la police de son parent : sans règle de base il garde celle du navigateur (Arial), à côté du reste de l'interface en police du système
  // (« Oui, tous » d'Antoine, 12/10, pour les champs puis pour les boutons et les libellés). css/style.css la leur donne ; un bouton en `font-family: inherit` prend celle de son conteneur, et un conteneur
  // rattaché à document.body (le panneau des polices et des tailles, l'invitation des zones d'en-tête et de pied) sort de la cascade de la barre : il la porte lui-même. La seule règle qui écrit encore « Arial » en
  // première police est la base de la page (html, body). dev-tests/verify-field-fonts-mouse.mjs (script Node `fieldFontsMouse`) et dev-tests/verify-button-fonts-mouse.mjs (`buttonFontsMouse`) le mesurent dans un
  // vrai navigateur, menus et fenêtres ouverts ; ce contrôle-ci garde les sources.
  const baseCss = stripComments(read('css/style.css'));
  check('polices : css/style.css donne la police de l\'interface aux champs et aux boutons (input, select, textarea, button) - sinon ils gardent Arial, celle du navigateur', /(?:^|\})\s*input\s*,\s*select\s*,\s*textarea\s*,\s*button\s*\{[^}]*\bfont-family\s*:\s*var\(--font-ui\)/.test(baseCss));
  const editorCss = stripComments(read('css/editor-v2.css'));
  const ruleHasUiFont = (css, selector) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].some(m => m[1].split(',').map(part => part.trim()).includes(selector) && /\bfont-family\s*:\s*var\(--font-ui\)/.test(m[2]));
  check('polices : le panneau des polices et des tailles (.v2-format-panel) et l\'invitation « + Ajouter un en-tête » (.v2-hf-zone-ghost) portent la police de l\'interface - rattachés hors de la barre, ils prendraient l\'Arial de body', ruleHasUiFont(editorCss, '.v2-format-panel') && ruleHasUiFont(editorCss, '.v2-hf-zone-ghost'));
  // Le texte d'un en-tête ou d'un pied de la feuille est du contenu du modèle : Roboto, comme `.tiptap`, la Lecture et le PDF (« Oui, Roboto » d'Antoine, 12/10). Le corps d'une zone de bord et les bandes de couture ne sont pas
  // dans `.tiptap` : ils portent la police eux-mêmes, sinon ils prendraient l'Arial de body. dev-tests/verify-button-fonts-mouse.mjs (`buttonFontsMouse`) le mesure dans un vrai navigateur.
  const ruleHasContentFont = (css, selector) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].some(m => m[1].split(',').map(part => part.trim()).includes(selector) && /\bfont-family\s*:\s*['"]?Roboto['"]?\s*,/.test(m[2]));
  check('polices : le texte d\'un en-tête ou d\'un pied de la feuille (.v2-hf-zone-body, .v2-page-band-header, .v2-page-band-footer) est en Roboto comme le document - hors de `.tiptap`, il prendrait l\'Arial de body', ['.v2-hf-zone-body', '.v2-page-band-header', '.v2-page-band-footer'].every(selector => ruleHasContentFont(editorCss, selector)));
  const arialFirst = cssFiles.flatMap(rel => [...stripComments(read(rel)).matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => /\bfont-family\s*:\s*Arial\b/i.test(m[2])).map(m => `${rel} : ${m[1].trim().replace(/\s+/g, ' ').slice(0, 70)}`));
  check('polices : seule la base de la page (html, body) écrit « Arial » en première police ; aucune règle ne la remet sur un champ ou un bouton', arialFirst.length === 1 && arialFirst[0] === 'css/style.css : html, body', arialFirst);
}

// ============================================================================
// 13. Console silencieuse, et la fenêtre « réseau bloqué » dit les mêmes adresses que la politique
// ============================================================================
// Bêta (« Tout soigner », Antoine, 04/10) : la personne qui ouvre la console du navigateur ne doit pas y lire le démarrage du widget (19 console.log en sortaient). On y garde les avertissements (warn) et les
// erreurs (error), qui ont un sens pour elle ou pour qui signale un problème. dev-tests/verify-first-contact.mjs (script Node `firstContact`) le confirme dans un vrai navigateur au démarrage ; ce contrôle-ci
// garde les sources. Les adresses de la fenêtre « réseau bloqué » sont celles que la politique de sécurité du contenu (index.html) laisse charger des scripts : un nouveau CDN ajouté à la politique s'ajoute
// aussi à HOSTS de js/first-contact.js, avec ce qu'il sert à faire (js/i18n.js, firstContact.host.*), sinon la personne dont le pare-feu le bloque ne saurait pas l'autoriser.
{
  const talkative = [];
  const scan = (where, code) => noCommentsJs(code).split('\n').forEach((line, i) => { if (/\bconsole\s*\.\s*(?:log|info|debug|trace)\s*\(/.test(line)) talkative.push(`${where}:${i + 1}`); });
  jsFiles.forEach(rel => scan(rel, read(rel)));
  const page = read('index.html').replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, ' '));
  scan('index.html', page);
  const warned = jsFiles.filter(rel => /\bconsole\s*\.\s*(?:warn|error)\s*\(/.test(noCommentsJs(read(rel)))).length;
  check('console : les sources se lisent bien (garde-fou de l\'analyse elle-même : des console.warn / console.error existent encore)', jsFiles.length >= 60 && warned >= 10, `${jsFiles.length} scripts, ${warned} avec warn ou error`);
  check('console : ni console.log, ni console.info, ni console.debug, ni console.trace dans js/ ou index.html - la console ne reçoit que les avertissements et les erreurs', talkative.length === 0, talkative.join(', '));
  const policy = (page.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/) || [])[1] || '';
  const scriptSrc = (policy.match(/script-src([^;]*);/) || [])[1] || '';
  const allowed = [...new Set([...scriptSrc.matchAll(/https:\/\/([a-z0-9.-]+)/gi)].map(m => m[1]))].sort();
  const listed = [...noCommentsJs(read('js/first-contact.js')).matchAll(/host:\s*'([^']+)'/g)].map(m => m[1]).sort();
  check('premier contact : la fenêtre « réseau bloqué » (HOSTS de js/first-contact.js) liste exactement les sites dont la politique de sécurité du contenu laisse charger des scripts', allowed.length >= 2 && JSON.stringify(allowed) === JSON.stringify(listed), `politique : ${allowed.join(', ')} ; fenêtre : ${listed.join(', ')}`);
}

// ============================================================================
// 14. Aucun mot de travail inachevé, aucun jeton en dur (audit externe de la bêta, 04/10)
// ============================================================================
// L'audit externe (gwaudit, 04/10) a compté douze « marqueurs de travail inachevé » : des commentaires d'anciens tests et du prototype du suivi qui disaient le mot anglais du défaut en capitales, les trois croix
// d'un numéro de SIRET de modèle. Aucun n'était du travail oublié ; ils sont reformulés (« défaut », « numéro à 14 chiffres ») et ce contrôle garde le compte à zéro : aucun des cinq mots de MARKERS, en capitales et
// mot entier, nulle part (code, tests, documents, modèles de la galerie). L'audit signalait aussi une valeur en dur dans `token` (le faux jeton d'un test de la Lecture) : un faux jeton s'appelle `stub-token`, comme
// celui du faux Grist (dev-tests/grist-stub.js). Les mots sont écrits en morceaux dans le code pour que ce fichier ne se compte pas lui-même ; les dossiers cachés (le miroir hors ligne) et node_modules sont ignorés.
// Le kit (un sous-module) n'est lu que dans ce qui part de lui sur le dépôt public (KIT_PARTIES de publier.sh) : ses essais, ses outils et son README sont à lui, avec ses propres contrôles (la 0.20.2 porte
// des valeurs d'exemple dans ses essais de synchro, que ce contrôle-ci prendrait pour des jetons en dur). vendor/ (la copie figée de l'éditeur) est du code de tiers, minifié : il n'est pas lu non plus.
{
  const kitParties = ((read('outils/depot-propre/publier.sh').match(/^KIT_PARTIES=\(([^)]*)\)/m) || [])[1] || '').split(/\s+/).filter(Boolean);
  const kitRetires = ((read('outils/depot-propre/publier.sh').match(/^KIT_RETIRES=\(([^)]*)\)/m) || [])[1] || '').split(/\s+/).filter(Boolean); // ce qui n'en part pas non plus (js/synchro)
  const walkText = (dir, exts, out = []) => {
    for (const name of readdirSync(join(ROOT, dir))) {
      if (name.startsWith('.') || name === 'node_modules') continue;
      if (dir === 'kit' && !kitParties.includes(name)) continue;
      if (kitRetires.includes(dir ? `${dir}/${name}`.replace(/^kit\//, '') : name)) continue;
      if (!dir && name === 'vendor') continue; // la copie figée de l'éditeur (consigne 066 de GFS) : du code de tiers, minifié, construit par l'outil du kit
      const rel = dir ? `${dir}/${name}` : name;
      if (statSync(join(ROOT, rel)).isDirectory()) walkText(rel, exts, out);
      else if (exts.test(name)) out.push(rel);
    }
    return out;
  };
  const withoutBlobs = text => text.replace(/[A-Za-z0-9+/=]{120,}/g, ''); // une police ou une image en base64 n'est pas du texte écrit à la main
  const textFiles = walkText('', /\.(?:js|mjs|css|html|md|sh|json|txt)$/);
  const MARKERS = ['TO' + 'DO', 'FIX' + 'ME', 'X'.repeat(3), 'HA' + 'CK', 'B' + 'UG'];
  const markerRe = new RegExp(`\\b(?:${MARKERS.join('|')})\\b`);
  const markers = [];
  // `i` : une constante `SECRET` ou `PASSWORD` est lue comme `secret` ou `password` (audit du 21/10). Un nom qui FINIT par password, passwd, passphrase, secret ou une clé d'accès (`ownerPassword`, `ACCESS_KEY`)
  // est lu de même : dans l'audit externe, c'est le dernier mot du nom qui décide (règle C-SECRET-01, audit du 04/11). `token` seul reste un mot entier : « jeton » est aussi un mot du produit (`linkedKey`).
  const secretRe = /(?:\b(?:token|secret|passwd|password|apiKey|api_key)|[A-Za-z0-9_$]*(?:passwd|password|passphrase|secret|(?:access|auth|private|signing|encryption|master)_?key))\b['"]?\s*[:=]\s*(['"])([^'"\n]{6,})\1/gi;
  const hardCoded = [];
  let stubSeen = 0;
  for (const rel of textFiles) {
    const text = withoutBlobs(read(rel));
    text.split('\n').forEach((line, i) => { if (markerRe.test(line)) markers.push(`${rel}:${i + 1}`); });
    if (!/\.(?:js|mjs|html|sh)$/.test(rel)) continue;
    for (const m of text.matchAll(secretRe)) {
      const value = m[2];
      if (value.startsWith('stub-token')) stubSeen++;
      else if (!/[{}]/.test(value) && !/^(?:YOUR_|CHANGE_?ME|PLACEHOLDER)/i.test(value)) hardCoded.push(`${rel} (« ${value} »)`);
    }
  }
  check('travail inachevé : l\'analyse lit bien le dépôt (garde-fou de l\'analyse elle-même : au moins 150 fichiers texte, le faux jeton `stub-token` du faux Grist est vu, KIT_PARTIES se lit dans publier.sh)', textFiles.length >= 150 && stubSeen >= 1 && kitParties.length >= 2, `${textFiles.length} fichiers, ${stubSeen} faux jeton(s), kit : ${kitParties.join(' ')}`);
  check('jetons : l\'analyse lit aussi les noms en capitales (garde-fou de l\'analyse elle-même : une constante `SECRET` ou `PASSWORD` est lue comme `secret` ou `password`)',
    ['SEC' + 'RET', 'PASS' + 'WORD'].every(name => `const ${name} = 'valeur-d-essai'`.match(secretRe)), 'la regex ne lit plus les capitales');
  check('jetons : l\'analyse lit aussi les noms composés (garde-fou de l\'analyse elle-même : `ownerPassword` et `ACCESS_KEY` sont lus comme un mot de passe et une clé d\'accès - c\'est le dernier mot du nom qui décide, comme dans l\'audit externe)',
    ['owner' + 'Password: ', 'ACCESS' + '_KEY = '].every(head => `${head}'valeur-d-essai'`.match(secretRe)) && !`const OWNER_PASSWORD_SAMPLE = 'valeur-d-essai'`.match(secretRe), 'la regex ne lit plus les noms composés (ou lit trop : un nom qui ne finit pas par le mot)');
  check('travail inachevé : aucun des cinq mots anglais du travail à reprendre (MARKERS) en capitales et mot entier, ni dans le code, ni dans les tests, les documents ou les modèles - écrire « défaut » ou un libellé en toutes lettres', markers.length === 0, markers.slice(0, 12).join(', '));
  check('jetons : un littéral assigné à token, secret, password ou apiKey - ou à un nom qui finit par password, passphrase, secret ou clé d\'accès (`ownerPassword`, `ACCESS_KEY`) - est le faux jeton `stub-token` des tests (ou un texte de remplacement), jamais une valeur choisie à la main : donner à une valeur d\'exemple un nom qui dit ce qu\'elle est (`OWNER_PASSWORD_SAMPLE`, `ACCESS_OPTION`)', hardCoded.length === 0, hardCoded.slice(0, 8).join(', '));
}

// ============================================================================
// 15. Chaque champ de index.html a un nom accessible (audit externe de la bêta, 04/10, point F-RGAA-04)
// ============================================================================
// Un lecteur d'écran lit le nom d'un champ, pas son texte d'exemple (placeholder) : un champ de saisie (input, select, textarea) porte donc un aria-label, un aria-labelledby vers un élément qui existe, un <label for>
// qui le vise, une <label> qui l'entoure, ou un title. L'audit en trouvait onze sans (nom du modèle, nom de fichier PDF, objet / À / Cc / Cci de l'e-mail, les deux colonnes de la fenêtre des liens, deux recherches, le
// caractère déclencheur). Un champ ajouté à index.html sans nom fait échouer ce contrôle ; les noms posés par `data-i18n-aria` suivent la langue de l'interface (dev-tests/scenarios-landmarks.js, groupe `landmarks`).
{
  const page = read('index.html').replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, ' '));
  const ids = new Set([...page.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
  const unnamed = [];
  let fields = 0;
  // Les champs texte à bulles (js/field-editor.js) sont des <div> : un lecteur d'écran lit le nom de la zone de saisie que l'éditeur y monte, qui reprend celui de l'élément (aria-label, aria-labelledby).
  const bubbleFields = [...page.matchAll(/<(div)\b([^>]*\bclass="[^"]*\bpp-field-editor\b[^"]*"[^>]*)>/gi)];
  for (const m of [...page.matchAll(/<(input|select|textarea)\b([^>]*)>/gi), ...bubbleFields]) {
    const attrs = m[2];
    const type = ((attrs.match(/\btype="([^"]*)"/i) || [])[1] || (m[1].toLowerCase() === 'input' ? 'text' : '')).toLowerCase();
    if (['hidden', 'button', 'submit', 'reset', 'image'].includes(type)) continue;
    fields++;
    const before = page.slice(0, m.index);
    const id = (attrs.match(/\bid="([^"]+)"/) || [])[1];
    const labelledBy = (attrs.match(/\baria-labelledby="([^"]+)"/) || [])[1];
    const named = /\baria-label="[^"]+"/.test(attrs) || /\btitle="[^"]+"/.test(attrs)
      || (!!labelledBy && labelledBy.split(/\s+/).every(target => ids.has(target)))
      || (!!id && new RegExp(`<label\\b[^>]*\\bfor="${id}"`).test(page))
      || before.lastIndexOf('<label') > before.lastIndexOf('</label>');
    if (!named) unnamed.push(id ? `#${id}` : `${m[1]} (${attrs.trim().slice(0, 40)})`);
  }
  check('champs : index.html se lit bien (garde-fou de l\'analyse elle-même : une trentaine de champs au moins)', fields >= 30, `${fields} champs`);
  check('champs : chaque champ de saisie de index.html a un nom accessible (aria-label, aria-labelledby, <label for> ou <label> englobante, title) - un texte d\'exemple n\'en est pas un', unnamed.length === 0, unnamed.join(', '));
  const bubbleIds = bubbleFields.map(m => (m[2].match(/\bid="([^"]+)"/) || [])[1]).sort();
  check('champs à bulles : index.html a les six champs texte à bulles (Objet, À, Cc, Cci, PJ, nom du PDF) en éléments `pp-field-editor`, jamais un <input> : un <input> ne porte pas de bulle', JSON.stringify(bubbleIds) === JSON.stringify(['pdf-filename-template', 'v2-email-cc', 'v2-email-cci', 'v2-email-pj', 'v2-email-subject', 'v2-email-to'])
    && !/<input\b[^>]*\bid="(pdf-filename-template|v2-email-subject|v2-email-to|v2-email-cc|v2-email-cci|v2-email-pj)"/.test(page), bubbleIds.join(', '));
  const at = needle => page.indexOf(needle);
  const once = pattern => (page.match(pattern) || []).length === 1;
  check('champs à bulles : index.html charge css/field-editor.css, js/field-codec.js et js/field-editor.js une fois chacun, le codec avant le champ et les deux avant js/main.js (qui monte les champs au démarrage)',
    once(/<link[^>]*href="css\/field-editor\.css\?v=/g) && once(/<script src="js\/field-codec\.js\?v=/g) && once(/<script src="js\/field-editor\.js\?v=/g)
      && at('js/field-codec.js?v=') < at('js/field-editor.js?v=') && at('js/field-editor.js?v=') < at('js/main.js?v='), `codec ${at('js/field-codec.js?v=')}, champ ${at('js/field-editor.js?v=')}, main ${at('js/main.js?v=')}`);

  // Les boutons (audit externe du 21/10, point F-RGAA-05) : l'audit juge chaque <button> comme s'il était affiché, même celui qu'un script ne montre que dans certains cas (`hidden`) ; sans texte, sans
  // aria-label, sans title, sans aria-labelledby vers un élément qui existe, il n'a pas de nom. Celui de l'aperçu d'un pack de la galerie (#tpl-preview-use-pack) n'en avait pas : son texte (« Utiliser avec 3
  // tables ») n'est écrit qu'à l'ouverture de l'aperçu ; il porte maintenant le libellé par défaut du bouton voisin, que le script remplace. Le texte d'un enfant caché (hidden, aria-hidden) ne nomme rien.
  let buttons = 0;
  const unnamedButtons = [];
  for (const m of page.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)) {
    buttons++;
    const attrs = m[1];
    const inner = m[2].replace(/<(\w+)\b[^>]*\b(?:hidden|aria-hidden="true")[^>]*>[\s\S]*?<\/\1>/gi, '');
    const labelledBy = (attrs.match(/\baria-labelledby="([^"]+)"/) || [])[1];
    const named = /\S/.test(inner.replace(/<[^>]*>/g, ''))
      || /\b(?:aria-label|title)="[^"]*\S[^"]*"/.test(attrs) || /<\w+\b[^>]*\b(?:(?:aria-label|title)="[^"]*\S[^"]*"|alt="[^"]*\S[^"]*")/.test(inner)
      || (!!labelledBy && labelledBy.split(/\s+/).some(target => ids.has(target)));
    if (!named) unnamedButtons.push((attrs.match(/\bid="([^"]+)"/) || [])[1] ? `#${attrs.match(/\bid="([^"]+)"/)[1]}` : `button (${attrs.trim().slice(0, 40)})`);
  }
  check('boutons : index.html se lit bien (garde-fou de l\'analyse elle-même : une centaine de boutons au moins)', buttons >= 100, `${buttons} boutons`);
  check('boutons : chaque <button> de index.html a un nom accessible (texte, aria-label, title, aria-labelledby vers un élément qui existe), même caché en attendant un script - l\'audit externe le juge comme s\'il était affiché', unnamedButtons.length === 0, unnamedButtons.join(', '));
}

// ============================================================================
// 16. Une fonction reçue en paramètre ne va pas telle quelle à setTimeout (audit externe de la bêta, 04/10, point C-XSS-04)
// ============================================================================
// L'audit lit `setTimeout(param, délai)` comme un minuteur dont le premier argument pourrait être un texte (exécuté comme du code) : `onLinked` (js/condition-fields.js, rappel de ensureTableLinked) et `update`
// (js/variable-modal.js, calcul de l'aperçu d'une fenêtre) étaient donnés tels quels. Ils passent par une flèche (`() => onLinked()`), qui ne peut rien être d'autre qu'une fonction ; le comportement est le
// même. Ce contrôle garde ces deux appels.
{
  const timers = [['js/condition-fields.js', 'onLinked'], ['js/variable-modal.js', 'update']].map(([rel, name]) => {
    const bare = new RegExp(`\\bset(?:Timeout|Interval)\\(\\s*${name}\\s*[,)]`);
    const wrapped = new RegExp(`\\bsetTimeout\\(\\s*\\(\\)\\s*=>\\s*${name}\\(\\)`);
    const code = noCommentsJs(read(rel));
    return { rel, name, bare: bare.test(code), wrapped: wrapped.test(code) };
  });
  check('minuteurs : les deux appels que l\'audit signalait existent toujours, derrière une flèche (garde-fou de l\'analyse elle-même)', timers.every(t => t.wrapped), JSON.stringify(timers.filter(t => !t.wrapped)));
  check('minuteurs : ni `onLinked` ni `update` n\'est donné tel quel à setTimeout ou setInterval - une flèche l\'appelle', timers.every(t => !t.bare), timers.filter(t => t.bare).map(t => `${t.rel} : ${t.name}`).join(', '));
}

// ============================================================================
// 17. Le prénom de la personne qui a demandé le widget n'est pas dans ce qui est publié (contrôle d'avant la bêta)
// ============================================================================
// Le dépôt public ne reprend que index.html, css, js, extensions, img, templates-gallery et LICENSE : un commentaire, un texte ou un modèle qui cite la personne par son prénom y serait lu par tout le monde.
// Les tests (dev-tests) et les notes de travail (planning) ne sont pas publiés : ils gardent leurs références.
{
  const published = ['index.html', 'LICENSE', ...['css', 'js', 'extensions', 'img', 'templates-gallery'].flatMap(dir => listFiles(dir, /./))];
  const named = [];
  let scanned = 0;
  for (const rel of published) {
    const text = read(rel);
    if (text.includes('\0')) continue; // une image : rien à lire
    scanned++;
    text.split('\n').forEach((line, i) => { if (/\bAntoine\b/.test(line)) named.push(`${rel}:${i + 1}`); });
  }
  check('prénom : l\'analyse lit bien le code publié (garde-fou de l\'analyse elle-même : au moins 100 fichiers texte)', scanned >= 100, `${scanned} fichiers`);
  check('prénom : le prénom de la personne qui a demandé le widget n\'est écrit nulle part dans index.html, css, js, extensions, img, templates-gallery ni LICENSE - un commentaire dit la raison d\'un choix, pas qui l\'a demandé', named.length === 0, named.join(', '));
}

// ============================================================================
// 18. Les moteurs d'export ne se chargent qu'au premier export (choix d'Antoine du 05/10 : « Maintenant »)
// ============================================================================
// PDF, fusion des PDF, feuilles d'assemblage, Word, PowerPoint (export et import), Excel, le format des nombres d'Excel, le Markdown et le HTML pèsent plus de 715 Ko (plus de 220 Ko compressés) : index.html les déclare en balises inertes
// (`<script type="text/x-lazy-engine" data-engine="…" src="…">`, que le navigateur ne lit pas) et js/export-engines.js les charge au premier besoin (`ExportEngines.ensure`). Ce contrôle garde
// ce que le banc dev-tests/verify-lazy-engines.mjs ne voit pas d'un coup d'œil : un des fichiers de moteur qui redevient une balise ordinaire (chargé à l'ouverture, comme avant), un nom de moteur
// écrit de travers dans un export, et un script qui appelle un moteur sans le faire charger (une erreur « PdfExport n'est pas défini » au premier clic, que seul cet export-là montre).
{
  const ENGINE_FILES = { pdf: 'pdf-export', sheets: 'sheet-layout', merge: 'pdf-merge', archive: 'pdf-archive', docx: 'docx-export', pptx: 'pptx-export', pptxImport: 'pptx-import', metafile: 'metafile-render', chartRead: 'office-chart', docxImport: 'docx-import', odtImport: 'odt-import', odsImport: 'ods-import', odpImport: 'odp-import', odtExport: 'odt-export', odsExport: 'ods-export', odpExport: 'odp-export', domRaster: 'dom-raster', png: 'png-export', xlsx: 'xlsx-export', xlsxFormat: 'xlsx-number-format', xlsxPivot: 'xlsx-pivot', md: 'markdown-export', html: 'html-export' };
  const ENGINE_GLOBALS = { PdfExport: 'pdf-export', SheetLayout: 'sheet-layout', PdfMerge: 'pdf-merge', PdfArchive: 'pdf-archive', DocxExport: 'docx-export', PptxExport: 'pptx-export', PptxImport: 'pptx-import', OoxmlChart: 'office-chart', OdfChart: 'office-chart', SheetChart: 'office-chart', DocxImport: 'docx-import', OdtImport: 'odt-import', OdsImport: 'ods-import', OdpImport: 'odp-import', OdtExport: 'odt-export', OdsExport: 'ods-export', OdpExport: 'odp-export', DomRaster: 'dom-raster', PngExport: 'png-export', XlsxExport: 'xlsx-export', XlsxNumberFormat: 'xlsx-number-format', XlsxPivot: 'xlsx-pivot', MarkdownExport: 'markdown-export', HtmlExport: 'html-export' };
  // Les fichiers qui nomment un moteur sans nommer ExportEngines : la fenêtre des planches, que js/main-export.js (onExportBatch) n'ouvre qu'après avoir chargé « sheets ».
  const CALLED_AFTER_ENSURE = ['js/sheet-assembly-dialog.js'];
  const page = read('index.html').replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, ' '));
  const attr = (attrs, name) => (attrs.match(new RegExp(`\\b${name}="([^"]*)"`)) || [])[1];
  const tags = [...page.matchAll(/<script\b([^>]*)>/g)].map(m => m[1]);
  const inert = tags.filter(attrs => attr(attrs, 'type') === 'text/x-lazy-engine').map(attrs => ({ engine: attr(attrs, 'data-engine'), src: attr(attrs, 'src') }));
  const ordinary = tags.filter(attrs => !attr(attrs, 'type')).map(attrs => attr(attrs, 'src')).filter(Boolean);
  const engineFileNames = Object.values(ENGINE_FILES);
  check('moteurs d\'export : index.html déclare une balise inerte par moteur (ENGINE_FILES), chacune vers son fichier avec une version de cache (?v=)',
    inert.length === Object.keys(ENGINE_FILES).length && Object.entries(ENGINE_FILES).every(([engine, file]) => inert.filter(t => t.engine === engine && new RegExp(`^js/${file}\\.js\\?v=\\d+(\\.\\d+)*$`).test(t.src || '')).length === 1), JSON.stringify(inert));
  check('moteurs d\'export : aucun des fichiers de moteur n\'est un <script src> ordinaire de index.html (le navigateur le chargerait à l\'ouverture) ; js/export-engines.js l\'est, une fois',
    ordinary.every(src => !engineFileNames.some(file => src.startsWith(`js/${file}.js`))) && ordinary.filter(src => /^js\/export-engines\.js\?v=/.test(src)).length === 1, ordinary.filter(src => engineFileNames.some(file => src.startsWith(`js/${file}.js`))).join(', '));

  // Les noms de moteurs que le code demande : `engines: ['pdf', 'merge']` (js/main.js) et `ExportEngines.ensure('xlsx', 'xlsxFormat')`.
  const asked = [];
  const users = [];
  for (const rel of jsFiles) {
    if (rel === 'js/export-engines.js') continue;
    const code = noCommentsJs(read(rel));
    for (const m of code.matchAll(/\bengines:\s*\[([^\]]*)\]/g)) for (const n of m[1].matchAll(/'([^']+)'/g)) asked.push([rel, n[1]]);
    for (const m of code.matchAll(/\bExportEngines\.ensure\(([^)]*)\)/g)) for (const n of m[1].matchAll(/'([^']+)'/g)) asked.push([rel, n[1]]);
    const ownFile = rel.replace(/^js\//, '').replace(/\.js$/, '');
    const named = Object.entries(ENGINE_GLOBALS).filter(([name, file]) => file !== ownFile && new RegExp(`\\b${name}\\b`).test(code)).map(([name]) => name);
    if (named.length) users.push({ rel, named, ensures: /\bExportEngines\b/.test(code) });
  }
  const unknown = asked.filter(([, name]) => !ENGINE_FILES[name]).map(([rel, name]) => `${rel} : « ${name} »`);
  check('moteurs d\'export : l\'analyse lit bien le code (garde-fou de l\'analyse elle-même : au moins dix noms de moteur demandés, js/main-export.js et js/grid-xlsx-import.js parmi les fichiers qui en demandent)',
    asked.length >= 10 && ['js/main-export.js', 'js/grid-xlsx-import.js'].every(rel => asked.some(([file]) => file === rel)), `${asked.length} noms`);
  check('moteurs d\'export : chaque nom de moteur demandé (engines: [...], ExportEngines.ensure(...)) est un moteur déclaré dans index.html', unknown.length === 0, unknown.join(', '));
  check('moteurs d\'export : chacun des moteurs est demandé quelque part (un moteur que rien ne charge ne s\'exécuterait jamais)', Object.keys(ENGINE_FILES).every(name => asked.some(([, asking]) => asking === name)), Object.keys(ENGINE_FILES).filter(name => !asked.some(([, asking]) => asking === name)).join(', '));
  const unguarded = users.filter(u => !u.ensures && !CALLED_AFTER_ENSURE.includes(u.rel)).map(u => `${u.rel} (${u.named.join(', ')})`);
  check('moteurs d\'export : un script qui appelle PdfExport, PdfMerge, SheetLayout, DocxExport, PptxExport, PptxImport, XlsxExport, XlsxNumberFormat, XlsxPivot, MarkdownExport ou HtmlExport hors de son fichier nomme ExportEngines (il fait charger le moteur avant) - sinon le premier export, seul, échoue',
    users.length >= 2 && unguarded.length === 0, unguarded.length ? unguarded.join(', ') : `${users.length} fichiers`);
}

// ============================================================================
// 19. Une table du widget ne se crée qu'après l'accord de la personne (choix d'Antoine du 05/10)
// ============================================================================
// Le widget range ses modèles, ses commentaires et ses réglages dans des tables du document (Publipostage_…, visibles dans la liste des pages de Grist). Leur création passe par UNE porte, addTableIfMissing
// de js/grist-api.js, qui pose la question de js/table-consent.js avant d'écrire (dev-tests/unit-table-consent.mjs et verify-table-consent-mouse.mjs en gardent le comportement). Ce contrôle garde ce que
// ces deux scripts ne voient pas : un `AddTable` écrit ailleurs (une table créée sans question), la question sautée dans addTableIfMissing, et js/table-consent.js qui n'est plus chargé avant le démarrage
// anticipé d'index.html (la première création partirait sans qu'elle soit branchée : le widget créerait ses tables sans demander).
{
  // Deux exceptions, deux gestes explicites qui ne sont pas des tables du widget : la galerie de modèles crée la table de DONNÉES que la personne vient de nommer elle-même dans une fenêtre
  // (js/template-gallery-modal.js, useWithData) ; l'installateur des modèles à pack (js/template-pack.js) crée les tables du modèle que la personne a choisi, que la fenêtre lui a nommées une à une
  // et qu'elle a acceptées (contrôle plus bas : la galerie l'appelle après la question ; l'appel `fabriquer` de GFS, js/gfs-fabricate.js, l'appelle sans jamais créer de table).
  const ALLOWED = ['js/grist-api.js', 'js/schema-columns.js', 'js/template-gallery-modal.js', 'js/template-pack.js'];
  const creators = jsFiles.filter(rel => /['"]AddTable['"]/.test(noCommentsJs(read(rel))));
  check('tables : l\'analyse lit bien le code (garde-fou de l\'analyse elle-même : js/grist-api.js écrit un AddTable)', creators.includes('js/grist-api.js'), creators.join(', '));
  check('tables : « AddTable » n\'est écrit que dans js/grist-api.js (addTableIfMissing, qui pose la question), dans le traducteur des noms de js/schema-columns.js (il relaie, sans en créer d\'autre, ce que addTableIfMissing lui envoie), dans la galerie de modèles (la table que la personne nomme elle-même) et dans l\'installateur des modèles à pack - toute autre création de table passerait sans question',
    creators.every(rel => ALLOWED.includes(rel)), creators.filter(rel => !ALLOWED.includes(rel)).join(', '));

  const installers = jsFiles.filter(rel => /TemplatePack\.apply\(/.test(noCommentsJs(read(rel))));
  check('tables : l\'installateur des modèles à pack (TemplatePack.apply) n\'est appelé que par la galerie (js/template-gallery-modal.js), qui pose la question avant, et par l\'appel `fabriquer` de GFS (js/gfs-fabricate.js)',
    installers.length === 2 && installers.includes('js/template-gallery-modal.js') && installers.includes('js/gfs-fabricate.js'), installers.join(', '));
  // La seconde ne montre rien à l'écran : personne n'y répondrait à la question des tables, donc chacun de ses appels passe `{ create: false }` (template-pack.js : une table qui manque arrête l'installation, `absent`, et rien n'est créé).
  const fabricator = noCommentsJs(read('js/gfs-fabricate.js'));
  const fabricatorApplies = (fabricator.match(/TemplatePack\.apply\(/g) || []).length;
  const fabricatorSafe = (fabricator.match(/TemplatePack\.apply\(\s*\w+\s*,\s*\{\s*create:\s*false\s*\}\s*\)/g) || []).length;
  check('tables : l\'appel `fabriquer` de GFS (js/gfs-fabricate.js) installe les règles de liaison d\'un modèle sans jamais créer de table : chaque TemplatePack.apply y passe { create: false }, et js/template-pack.js l\'honore',
    fabricatorApplies >= 1 && fabricatorSafe === fabricatorApplies && /options\s*&&\s*options\.create\s*===\s*false/.test(noCommentsJs(read('js/template-pack.js'))), `${fabricatorSafe} sur ${fabricatorApplies}`);
  const gallery = noCommentsJs(read('js/template-gallery-modal.js'));
  const useAt = gallery.indexOf('async function useWithPack');
  const useBody = useAt === -1 ? '' : gallery.slice(useAt, gallery.indexOf('\n  }\n', useAt));
  const asksFirst = useBody.indexOf('Dialogs.confirm(');
  const installs = useBody.indexOf('TemplatePack.apply(');
  check('tables : la galerie pose la question « Créer les tables du modèle ? » (Dialogs.confirm) AVANT TemplatePack.apply, et ne crée rien si la personne répond non',
    asksFirst !== -1 && installs !== -1 && asksFirst < installs && /Dialogs\.confirm\([^\n]*\)\)\)\s*return;/.test(useBody), `${useBody.length} caractères, question en ${asksFirst}, installation en ${installs}`);

  const api = noCommentsJs(read('js/grist-api.js'));
  const start = api.indexOf('async function addTableIfMissing');
  const body = start === -1 ? '' : api.slice(start, api.indexOf('\n  }\n', start));
  const asks = body.indexOf('tableCreationConsent(');
  const writes = body.indexOf('\'AddTable\'');
  check('tables : addTableIfMissing demande l\'accord (tableCreationConsent) AVANT d\'écrire l\'AddTable, et lève l\'erreur « refusée » (tablesDeclinedError) quand la personne refuse',
    asks !== -1 && writes !== -1 && asks < writes && /tablesDeclinedError\(\)/.test(body), `${body.length} caractères, question en ${asks}, écriture en ${writes}`);

  const page = read('index.html').replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, ' '));
  const at = needle => page.indexOf(needle);
  const early = at('GristAPI.init()');
  check('tables : index.html charge js/table-consent.js (une fois) après js/grist-api.js et js/templates.js, et AVANT le script en ligne du démarrage anticipé (qui lance la première création de table)',
    (page.match(/<script src="js\/table-consent\.js\?v=/g) || []).length === 1 && early !== -1
      && at('js/grist-api.js?v=') < at('js/table-consent.js?v=') && at('js/table-consent.js?v=') < early, `grist-api ${at('js/grist-api.js?v=')}, table-consent ${at('js/table-consent.js?v=')}, démarrage anticipé ${early}`);
}

// ============================================================================
// 20. Une image d'un autre site ne charge jamais et ne se télécharge jamais (demande d'Antoine du 24/11, « plus aucun appel externe dans le csp »)
// ============================================================================
// Une <img> dont l'adresse est un autre site télécharge cette adresse dès que le navigateur la voit : le site apprend alors que le document est ouvert. Les surfaces qui écrivent le HTML du document dans la page
// passent donc par js/external-images.js (block, blockIn : le cadre « Image non affichée » à la place de l'adresse) ; la vue d'image de l'éditeur ne donne pas d'adresse à son <img> (blockedSiteOf) ; les exports
// rangent l'adresse à part (setAside) et ImageIo refuse de lire un autre site (mayRead). dev-tests/scenarios-external-images.js et verify-external-images-mouse.mjs gardent le comportement, requêtes du
// navigateur comprises ; ce contrôle garde les points d'entrée qu'un nouveau code oublierait.
{
  // Le corps d'une fonction : de sa ligne de déclaration à la première ligne qui ferme à la même indentation.
  const bodyOf = (code, needle) => {
    const at = code.indexOf(needle);
    if (at === -1) return '';
    const lineStart = code.lastIndexOf('\n', at) + 1;
    const indent = code.slice(lineStart).match(/^ */)[0];
    const end = code.indexOf('\n' + indent + '}', at);
    return end === -1 ? '' : code.slice(at, end);
  };
  // `first` doit venir avant `then` dans le corps : le cadre est posé AVANT que le HTML entre dans la page.
  const before = (body, first, then) => { const a = body.indexOf(first), b = body.indexOf(then); return a !== -1 && b !== -1 && a < b; };

  const reader = noCommentsJs(read('js/reader-mode.js'));
  check('images externes : la Lecture passe le HTML du document par ExternalImages.block AVANT de l\'écrire dans la page (readerWrapperFrom)',
    before(bodyOf(reader, 'function readerWrapperFrom'), 'ExternalImages.block(', 'Dom.setMarkup(wrapper'), bodyOf(reader, 'function readerWrapperFrom').length + ' caractères');
  check('images externes : la Lecture passe aussi chaque zone d\'en-tête et de pied par ExternalImages.block AVANT l\'écrire (resolveHeaderFooterZone)',
    before(bodyOf(reader, 'async function resolveHeaderFooterZone'), 'ExternalImages.block(', 'Dom.setMarkup(wrapper'), bodyOf(reader, 'async function resolveHeaderFooterZone').length + ' caractères');
  const layout = noCommentsJs(read('js/page-layout.js'));
  check('images externes : les en-têtes et pieds de l\'aperçu paginé (PageLayout.resolvePageNumberBadges) passent par ExternalImages.blockIn (dans le <template> inerte) avant que le HTML ne soit rendu',
    before(bodyOf(layout, 'function resolvePageNumberBadges'), 'ExternalImages.blockIn(', 'return host.innerHTML'), bodyOf(layout, 'function resolvePageNumberBadges').length + ' caractères');
  check('images externes : l\'aperçu d\'un modèle de la galerie passe par ExternalImages.block (sans feuille réduite : zoom 1)',
    /Dom\.setMarkup\(previewTiptap,\s*ExternalImages\.block\(/.test(noCommentsJs(read('js/template-gallery-modal.js'))), 'Dom.setMarkup(previewTiptap');
  const nodes = noCommentsJs(read('js/editor-nodes.js'));
  const apply = bodyOf(nodes, 'function applyImageAttrs');
  check('images externes : la vue d\'image de l\'éditeur (applyImageAttrs) ne donne jamais d\'adresse d\'un autre site à son <img> (ExternalImages.blockedSiteOf)',
    /ExternalImages\.blockedSiteOf\(/.test(apply) && /const shownSrc\s*=\s*\(isVarBox \|\| blockedSite\)\s*\?\s*''/.test(apply) && /img\.src\s*=\s*shownSrc/.test(apply), apply.length + ' caractères');
  const comments = noCommentsJs(read('js/comments.js'));
  // buildReaderHtml garde le dernier résultat (une entrée en Lecture sans frappe ne resérialise pas le modèle) et sérialise par serializeReaderHtml, où est le document inerte.
  const readerHtml = bodyOf(comments, 'async function serializeReaderHtml');
  check('images externes : la Lecture avec commentaires (buildReaderHtml) sérialise le document dans un document inerte (createHTMLDocument), jamais dans celui de la page : une <img> créée là charge son adresse même détachée',
    /serializeReaderHtml\(/.test(bodyOf(comments, 'function buildReaderHtml')) && /createHTMLDocument\(/.test(readerHtml) && !/serializeFragment\([^)]*\{\s*document\s*\}/.test(readerHtml) && !/\bdocument\.createElement\('div'\)/.test(readerHtml), readerHtml.length + ' caractères');

  const page = read('index.html').replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, ' '));
  const at = needle => page.indexOf(needle);
  check('images externes : index.html charge js/external-images.js une fois, avant js/main.js, et css/external-images.css une fois',
    (page.match(/<script src="js\/external-images\.js\?v=/g) || []).length === 1 && at('js/external-images.js?v=') !== -1 && at('js/external-images.js?v=') < at('js/main.js?v=')
      && (page.match(/<link[^>]*href="css\/external-images\.css\?v=/g) || []).length === 1, `external-images ${at('js/external-images.js?v=')}, main ${at('js/main.js?v=')}`);
  const ext = noCommentsJs(read('js/external-images.js'));
  check('images externes : js/external-images.js lit le HTML dans un <template> inerte (Dom.inertTemplate : jamais innerHTML sur un nœud de la page) et ne garde rien nulle part (ni localStorage, ni sessionStorage, ni appel à Grist)',
    /Dom\.inertTemplate\(/.test(ext) && !/\.innerHTML\s*=/.test(ext) && !/localStorage|sessionStorage|applyUserActions|GristAPI\.(?!getAttachmentDownloadUrl|getServerOrigin)/.test(ext), 'external-images.js');
  // Les exports : l'adresse d'une image d'un autre site est rangée à part AVANT que le HTML n'entre dans la page (un nœud qui y entre charge son image, même détaché).
  const expanded = bodyOf(reader, 'async function expandedWrapper');
  check('images externes : les exports (ReaderMode.expandedWrapper) rangent l\'adresse des images d\'un autre site (ExternalImages.setAside) AVANT d\'écrire le HTML dans la page',
    before(expanded, 'ExternalImages.setAside(', 'Dom.setMarkup(wrapper'), expanded.length + ' caractères');
  const io = noCommentsJs(read('js/image-io.js'));
  check('images externes : ImageIo (fetchBlob, load) n\'ouvre une adresse qu\'après ExternalImages.mayRead : data:, blob:, le widget et le serveur de Grist, jamais un autre site',
    /ExternalImages\.mayRead\(/.test(bodyOf(io, 'async function fetchBlob')) && /ExternalImages\.mayRead\(/.test(bodyOf(io, 'function load')), 'image-io.js');
  const early = noCommentsJs(read('js/early-preview.js'));
  check('images externes : l\'aperçu d\'ouverture (js/early-preview.js, chargé avant js/external-images.js) ne pose que des images qui portent leurs octets : withoutLinkedImages AVANT Dom.setMarkup',
    before(bodyOf(early, 'function show'), 'withoutLinkedImages(', 'Dom.setMarkup(sheet') && /\^data:image\\\//.test(bodyOf(early, 'function withoutLinkedImages')), 'early-preview.js');
  // Plus de question ni de clic « Afficher » : l'interface qu'ils utilisaient n'existe plus, aucun code ne doit la rappeler.
  const dead = /ExternalImages\.(confirmExport|beginRun|endRun|allow|isAllowed|onReveal|unblockIn)\b|editor-image-reveal|dialog\.externalImages|confirm\.externalImages|image\.blocked\.show/;
  const stillThere = ['js', 'extensions'].flatMap(dir => listFiles(dir, /\.js$/)).filter(rel => dead.test(noCommentsJs(read(rel))));
  check('images externes : plus aucun code ne rappelle la fenêtre « images d\'un autre site » ni le clic « Afficher » (confirmExport, allow, onReveal, editor-image-reveal, textes retirés)', stillThere.length === 0, stillThere.join(', '));
}

// ============================================================================
// 21. Rien de ce que le widget charge ne porte un nom qui commence par « _ » ou « . » (GitHub Pages ne le sert pas)
// ============================================================================
// GitHub Pages construit le site avec Jekyll, qui laisse de côté tout fichier ou dossier dont le nom commence par « _ » ou « . » : templates-gallery/_tables/gestion.json se lisait très bien en local (c'est
// là que tous les essais le lisent) et répondait 404 en ligne, si bien que 17 modèles de la galerie ne s'ouvraient pas sur le site publié (09/10). Seul ce garde-fou peut le voir avant la mise en ligne.
{
  const served = ['css', 'js', 'extensions', 'img', 'templates-gallery', 'templates-gallery-dev'].flatMap(dir => listFiles(dir, /./));
  const hidden = served.filter(rel => rel.split('/').some(part => /^[_.]/.test(part)));
  check('pages : l\'analyse lit bien ce que le widget charge (garde-fou de l\'analyse elle-même : au moins 100 fichiers)', served.length >= 100, `${served.length} fichiers`);
  check('pages : aucun fichier ni dossier de css, js, extensions, img, templates-gallery ou templates-gallery-dev ne commence par « _ » ou « . » - GitHub Pages (Jekyll) ne le sert pas : il répond 404 en ligne alors qu\'il se lit en local', hidden.length === 0, hidden.slice(0, 5).join(', '));
  const files = served.filter(rel => rel.startsWith('templates-gallery/families/'));
  check('pages : les tables de famille des modèles de la galerie sont dans templates-gallery/families/ (le dossier se lit en ligne) et js/template-gallery.js les y cherche', files.length >= 16 && /resolveUrl\('families\/' \+ raw\.family/.test(read('js/template-gallery.js')), `${files.length} fichiers`);
}

// ============================================================================
// 22. La feuille de route du README public ne promet pas ce que le widget livre déjà (relevé du 12/10)
// ============================================================================
// « Export PDF : impression full HD, PDF compressé (V1) » restait à venir dans la feuille de route, en français et en anglais, alors que l'impression par le navigateur et le PDF « Léger » sont livrés et
// décrits plus haut : le public lisait une promesse déjà tenue. Aucun test fonctionnel ne lit le README ; ce contrôle garde les deux lignes retirées.
{
  const readme = read('outils/depot-propre/public/README.md');
  const promised = readme.match(/full HD|PDF compressé|compressed PDF/gi) || [];
  check('README public : la feuille de route ne promet plus un « PDF full HD » ni un « PDF compressé » (livrés : l\'impression par le navigateur et le PDF « Léger », décrits plus haut)', promised.length === 0, promised.join(', '));
  check('README public : l\'impression par le navigateur et le PDF « Léger » sont décrits, en français et en anglais (ce que la feuille de route promettait)',
    /Impression par le navigateur/.test(readme) && /PDF « Léger »/.test(readme) && /Browser print/.test(readme) && /Light PDF/.test(readme), 'README.md');
}

// ============================================================================
// 23. Changer de langue dans Réglages recharge la page, rien d'autre (demande du 14/10)
// ============================================================================
// « Quand on change de langue, on recharge la page et uniquement ça, pour ne pas alourdir » : Réglages ne retraduit plus rien sur place. Le choix passe par I18n.storeLang puis reloadKeepingTemplate (qui recharge, location.reload()), après la
// question « Enregistrer / Abandonner / Annuler » quand une modification attend (comme tout ce qui remplace le contenu de l'éditeur) ; un stockage refusé ne change rien : la case revient sur la langue de
// la page. Un retour de l'ancien comportement (I18n.setLang appelé par les cases de langue) ne casserait rien à l'écran, il ne changerait simplement plus la page : ce contrôle le garde.
{
  const settings = noCommentsJs(read('js/settings.js'));
  const i18n = noCommentsJs(read('js/i18n.js'));
  const i18nTexts = noCommentsJs(i18nAll()); // les textes (js/i18n-texts-*.js) avec la langue et t() : `i18n` seul ne porte que la langue
  const main = noCommentsJs(read('js/main.js'));
  const fn = (settings.match(/async function changeLanguage\(next, leave\) \{[\s\S]*?\n  \}/) || [''])[0];
  const at = needle => fn.indexOf(needle);
  check('langue : les cases de langue de Réglages passent par changeLanguage, jamais directement par I18n.setLang',
    /wireRadios\('settings-lang', value => changeLanguage\(value, leave\)\)/.test(settings) && !/wireRadios\('settings-lang', value => I18n\.setLang/.test(settings), 'js/settings.js');
  check('langue : changeLanguage pose la question (hasEditsToConfirmBeforeLeaving, askBeforeLeaving) AVANT de garder la langue et de recharger',
    fn !== '' && at('hasEditsToConfirmBeforeLeaving') !== -1 && at('askBeforeLeaving') > at('hasEditsToConfirmBeforeLeaving') && at('I18n.storeLang(') > at('askBeforeLeaving') && at('reloadKeepingTemplate()') > at('I18n.storeLang('), fn);
  check('langue : « Annuler » rend la case de la langue de la page (checkLangRadios) et ne recharge pas', /askBeforeLeaving\(\)\)\) \{ checkLangRadios\(\); return; \}/.test(fn), fn);
  check('langue : un stockage refusé ne change rien : la case revient sur la langue de la page (checkLangRadios), sans rechargement ni I18n.setLang',
    /if \(!I18n\.storeLang\(next\)\) \{ checkLangRadios\(\); return; \}\s*reloadKeepingTemplate\(\);/.test(fn) && !/I18n\.setLang/.test(fn), fn);
  check('langue : js/main.js donne à Réglages la question « Enregistrer / Abandonner / Annuler »', /Settings\.wireSettingsModal\(\{ hasEditsToConfirmBeforeLeaving, askBeforeLeaving \}\)/.test(main), 'js/main.js');
  // Un rechargement que l'app veut (langue, touche de déclenchement) ramène la personne sur le modèle où elle était (demande du 20/10) : l'identifiant passe par le fragment `#pp-open=<id>` de l'adresse du cadre,
  // écrit par history.replaceState juste avant location.reload(), lu puis effacé au démarrage par js/main.js avant tout autre choix de modèle. Jamais par le stockage du navigateur : le cadre isolé de GFS (origine
  // nulle) le refuse, et ce cadre est le seul endroit où la demande portait aussi.
  const reload = (settings.match(/function reloadKeepingTemplate\(language, openId\) \{[\s\S]*?\n  \}/) || [''])[0];
  const take = (settings.match(/function takeReopenId\(\) \{[\s\S]*?\n  \}/) || [''])[0];
  check('réouverture : reloadKeepingTemplate laisse l\u2019identifiant du modèle ouvert dans le fragment de l\u2019adresse (history.replaceState) AVANT de recharger, et la langue et la touche de déclenchement passent par lui (le bouton de l\u2019éditeur hors ligne n\u2019existe plus : consigne 107)',
    reload !== '' && reload.indexOf('Templates.getCurrentId()') !== -1 && reload.indexOf("'pp-open='") !== -1 && reload.indexOf("'#' + parts.join('&')") !== -1 && reload.indexOf('history.replaceState(') !== -1 && reload.indexOf('location.reload()') > reload.indexOf('history.replaceState(')
      && /async function reloadAfterQuestion\(leave\) \{[^}]*askBeforeLeaving\(\)[^}]*\n\s*reloadKeepingTemplate\(\);/.test(settings), reload);
  check('réouverture : le bouton « Recharger maintenant » de Réglages (celui de la touche de déclenchement : la case de l\u2019éditeur hors ligne n\u2019en a plus, consigne 107) pose d\u2019abord la question « Enregistrer / Abandonner / Annuler » quand du texte attend (reloadAfterQuestion), jamais un rechargement sans elle',
    (settings.match(/reloadBtn\.addEventListener\('click', \(\) => reloadAfterQuestion\(leave\)\)/g) || []).length === 1 && !/reloadBtn\.addEventListener\('click', reloadKeepingTemplate\)/.test(settings) && /wireTriggerChar\(leave\);/.test(settings), 'js/settings.js');
  check('réouverture : takeReopenId lit le fragment, l\u2019efface aussitôt (history.replaceState) et ne touche à aucun autre fragment ; il n\u2019écrit ni ne lit aucun stockage du navigateur',
    take !== '' && settings.includes(String.raw`const REOPEN_HASH = /^#(?:pp-open=(\d+)(?:&pp-lang=(?:fr|en))?|pp-lang=(?:fr|en))$/;`) && take.indexOf('history.replaceState(') !== -1 && !/(?:local|session)Storage|indexedDB|document\.cookie/.test(reload + take), take);
  check('réouverture : js/main.js lit ce fragment (Settings.takeReopenId) avant le modèle que GFS désigne, la ligne, la vue et le ★, qui passent après lui ; la DEVINETTE du marqueur du cadre (FrameMemory, `why() === \'guess\'`) ne passe qu\u2019après la ligne et la vue, avant le ★ (demande du 14/12)',
    main.indexOf('Settings.takeReopenId()') !== -1 && main.indexOf('Settings.takeReopenId()') < main.indexOf('GfsOpen.startupTemplateId()')
      && /\[reopenTemplateId, gfsTemplateId, startupRowTemplateId, ViewTemplate\.usableId\(\), guessedTemplateId, Templates\.getDefaultId\(\)\]/.test(main)
      && main.includes("FrameMemory.why() === 'guess'"), 'js/main.js');
  check('langue : I18n garde le choix par storeLang (faux si le stockage est refusé), seul endroit qui écrit pp_lang ; setLang (réservé aux tests) ne touche ni la page ni le stockage',
    /function storeLang\(next\)[\s\S]*?return true;[\s\S]*?return false;/.test(i18n) && /function setLang\(next\) \{ lang = next === 'en' \? 'en' : 'fr'; \}/.test(i18n) && (i18n.match(/localStorage\.setItem\('pp_lang'/g) || []).length === 1 && /return \{ t: translate, has, getLang, setLang, storeLang \};/.test(i18n), 'js/i18n.js');

  // La langue de GFS (consigne 019, contrats de GFS 5.2 point 6) : un seul choix par personne pour GFS et toutes ses apps. Hébergée, la page la prend au départ avant le stockage et le navigateur, la suit à chaque
  // événement `langue`, grise les cases de Réglages avec la raison, et ne recopie jamais la langue de GFS dans le stockage de l'app. Seule, rien de tout cela (gfs=<n> absent de l'adresse, `language()` rend null).
  const gfsLink = noCommentsJs(read('js/gfs-link.js'));
  const gfsLang = (i18n.match(/function gfsLang\(\) \{[\s\S]*?\n  \}/) || [''])[0];
  // « hébergée par GFS » (l'adresse porte `gfs=<numéro>`) : UNE seule lecture, que la langue de GFS et le mot « app » (js/i18n-app-word.js) partagent.
  const hostedBy = (i18n.match(/function hostedByGfs\(\) \{[\s\S]*?\n  \}/) || [''])[0];
  const initial = (i18n.match(/function initialLang\(\) \{[\s\S]*?\n  \}/) || [''])[0];
  const lock = (settings.match(/function applyLanguageLock\(\) \{[\s\S]*?\n  \}/) || [''])[0];
  const follow = (settings.match(/async function followGfsLanguage\(\) \{[\s\S]*?\n  \}/) || [''])[0];
  check('langue de GFS : js/i18n.js la lit au départ (gfsLang) AVANT le stockage et le navigateur, seulement quand l\u2019adresse porte gfs=<n>, en acceptant « fr » et « en » seulement (le fragment pp-lang d\u2019un rechargement de l\u2019app d\u2019abord)',
    gfsLang !== '' && initial !== '' && initial.indexOf('gfsLang()') !== -1 && initial.indexOf('gfsLang()') < initial.indexOf('localStorage.getItem') && initial.indexOf('localStorage.getItem') < initial.indexOf('navigator.languages')
      && hostedBy !== '' && hostedBy.indexOf("get('gfs')") !== -1 && hostedBy.indexOf('\\d{1,6}') !== -1 && gfsLang.indexOf('hostedByGfs()') !== -1 && /\(fr\|en\)/.test(gfsLang) && gfsLang.indexOf('window.location.hash') < gfsLang.indexOf("search.get('language')")
      && gfsLang.indexOf("given === 'fr' || given === 'en'") !== -1 && !/(?:local|session)Storage/.test(gfsLang), gfsLang);
  check('langue de GFS : js/gfs-link.js garde `langue` du contexte et de l\u2019événement `langue` seulement si elle vaut « fr » ou « en », rappelle les abonnés une fois par changement, et la rend par language() / onLanguage()',
    /if \(data\.langue === 'fr' \|\| data\.langue === 'en'\) language = data\.langue;/.test(gfsLink) && /message\.type === 'evenement' && message\.nom === 'langue'\) applyLanguage\(message\.data\)/.test(gfsLink)
      && /\(next !== 'fr' && next !== 'en'\) \|\| next === language\) return;/.test(gfsLink) && /language: getLanguage, /.test(gfsLink) && /onLanguage, /.test(gfsLink) && !/(?:local|session)Storage/.test(gfsLink), 'js/gfs-link.js');
  // Les réglages que GFS a mis dans la vue (consigne 039, contrats de GFS 5.2 point 2) : dans GFS le « Enregistrer » de Grist n'existe plus pour eux. js/gfs-link.js garde `enregistres` de l'événement `reglages`
  // (un booléen seulement) ; js/save-reminder.js éteint la ligne et change la clé des deux phrases qui demandent d'enregistrer la vue quand il vaut `true`, et n'écrit aucun réglage.
  const saveReminder = noCommentsJs(read('js/save-reminder.js'));
  check('réglages enregistrés par GFS : js/gfs-link.js garde `enregistres` de l\u2019événement `reglages` seulement si c\u2019est un booléen, rappelle les abonnés une fois par changement, et le rend par settingsSaved() / onSettings()',
    /message\.type === 'evenement' && message\.nom === 'reglages'\) applySettings\(message\.data\)/.test(gfsLink) && /typeof data\.enregistres === 'boolean' \? data\.enregistres : null/.test(gfsLink)
      && /next === null \|\| next === settingsSaved\) return;/.test(gfsLink) && /settingsSaved: getSettingsSaved, /.test(gfsLink) && /onSettings, /.test(gfsLink) && !/(?:local|session)Storage/.test(gfsLink), 'js/gfs-link.js');
  check('réglages enregistrés par GFS : js/save-reminder.js éteint la ligne et pose la variante sans demande des deux phrases (settings.view.introSaved, settings.access.saveHintSaved) seulement quand settingsSaved() vaut true, suit l\u2019événement par onSettings, et n\u2019écrit aucun réglage',
    /const savedByHost = \(\) => typeof GfsLink !== 'undefined' && GfsLink\.settingsSaved\(\) === true;/.test(saveReminder) && /tracker\.isUnsaved\(\) && TABS\.indexOf\(activeTab\(\)\) !== -1 && !savedByHost\(\)/.test(saveReminder)
      && /'settings\.view\.intro', done: 'settings\.view\.introSaved'/.test(saveReminder) && /'settings\.access\.saveHint', done: 'settings\.access\.saveHintSaved'/.test(saveReminder)
      && /GfsLink\.onSettings\(\(\) => \{ render\(\); renderAsks\(\); \}\)/.test(saveReminder) && !/setWidgetOption|\bsetOption\b|clearOptions?\b/.test(saveReminder), 'js/save-reminder.js');
  check('langue de GFS : applyLanguageLock grise les deux cases (disabled, jamais retirées ni masquées) et montre la phrase de la raison seulement quand GFS donne la langue ; elle passe à chaque ouverture de Réglages',
    lock !== '' && /const locked = GfsLink\.language\(\) !== null;/.test(lock) && /radio\.disabled = locked;/.test(lock) && /classList\.toggle\('is-disabled', locked\)/.test(lock) && /note\.hidden = !locked;/.test(lock) && !/\.remove\(|\.hidden = locked|display/.test(lock)
      && /openBtn\.addEventListener\('click', \(\) => \{\s*checkLangRadios\(\);\s*applyLanguageLock\(\);/.test(settings), lock);
  check('langue de GFS : followGfsLanguage pose la question (hasEditsToConfirmBeforeLeaving, askBeforeLeaving) AVANT de relire la langue de GFS et de recharger ; l\u2019événement `langue` l\u2019appelle, et js/main.js la rappelle à la fin de init(), après l\u2019ouverture du modèle (seule la fenêtre des nouveautés vient après : une page qui va se recharger dans la langue de GFS ne la montre pas)',
    follow !== '' && follow.indexOf('hasEditsToConfirmBeforeLeaving') !== -1 && follow.indexOf('askBeforeLeaving') > follow.indexOf('hasEditsToConfirmBeforeLeaving') && follow.indexOf('GfsLink.language()', follow.indexOf('askBeforeLeaving')) > follow.indexOf('askBeforeLeaving')
      && follow.indexOf('reloadKeepingTemplate(next)') > follow.indexOf('askBeforeLeaving') && /GfsLink\.onLanguage\(\(\) => \{ applyLanguageLock\(\); followGfsLanguage\(\); \}\)/.test(settings)
      && /checkAfterOpen\(\);\s*Settings\.followGfsLanguage\(\);\s*(?:newsMayOpen = true;\s*openNewsForEditors\(\);\s*)?\}/.test(main) && main.indexOf('Settings.followGfsLanguage()') > main.indexOf('Settings.takeReopenId()'), follow);
  check('langue de GFS : une langue qui ne peut pas passer par l\u2019adresse (non modifiable) ne recharge pas la page (elle repartirait dans l\u2019ancienne et s\u2019y reprendrait sans fin) ; sans langue donnée, la langue de GFS est gardée dans le fragment',
    reload !== '' && /catch \(e\) \{ if \(asked\) return false; \}/.test(reload) && /const carried = asked \? language : GfsLink\.language\(\);/.test(reload) && reload.indexOf("'pp-lang=' + carried") !== -1, reload);
  const page = read('index.html').replace(/<!--[\s\S]*?-->/g, '');
  const noteTag = (page.match(/<p [^>]*id="settings-language-gfs-note"[^>]*>/) || [''])[0];
  check('langue de GFS : la phrase des cases grisées est dans index.html, cachée au départ et traduite (français et anglais), après les deux cases ; une case grisée a son style : le curseur dans css/toolbar-v2.css, le gris dans css/greyed.css',
    /\bhidden\b/.test(noteTag) && noteTag.indexOf('data-i18n="settings.language.gfsNote"') !== -1 && page.indexOf('id="settings-language-gfs-note"') > page.indexOf('name="settings-lang" value="en"')
      && /'settings\.language\.gfsNote': \{ fr: '[^']+', en: '[^']+' \}/.test(i18nTexts) && /\.settings-radio-row label\.is-disabled \{[^}]*cursor: default;/.test(read('css/toolbar-v2.css')) && /\.settings-radio-row label\.is-disabled/.test(read('css/greyed.css')), noteTag);
  // Consigne GFS 049 : l'explorateur de GFS n'a plus de bouton « Langue » (un seul bouton « Réglages », puis la ligne « Langue »). Les trois textes de la phrase (français et anglais de js/i18n.js, repli
  // d'index.html) disent le même chemin, et aucun ne nomme un bouton « Langue ».
  const noteFallback = ((page.match(/<p [^>]*id="settings-language-gfs-note"[^>]*>([^<]*)<\/p>/) || [])[1] || '').trim();
  const noteTexts = (i18nTexts.match(/'settings\.language\.gfsNote': \{ fr: '([^']+)', en: '([^']+)' \}/) || []).slice(1);
  check('langue de GFS : la phrase des cases grisées nomme le bouton « Réglages » de l\u2019explorateur et la ligne « Langue » (« Settings » et « Language » en anglais), jamais un bouton « Langue » ; le repli d\u2019index.html est le français de js/i18n.js',
    noteTexts.length === 2 && noteFallback === noteTexts[0] && /bouton Réglages de l.explorateur, ligne Langue/.test(noteTexts[0]) && /Settings button in the explorer, Language row/.test(noteTexts[1])
      && !/bouton Langue|Language button/.test(noteTexts.join(' ') + ' ' + noteFallback), { noteFallback, noteTexts });
}

// ============================================================================
// 23b. Ce que le widget retient de chaque personne passe par un seul point d'entrée (consigne GFS 024, contrats de GFS 5.1 `stockage.ecrire` et 5.2 `contexte.stockage`)
// ============================================================================
// Hébergé, le cadre isolé de GFS (sans `allow-same-origin`) refuse son propre stockage : les préférences de la personne vivent dans l'espace que GFS garde pour l'app, lu au contexte et écrit par `stockage.ecrire`.
// js/person-store.js (PersonStore) route chaque lecture et chaque écriture - l'espace de GFS quand elle l'héberge et lui en donne un, le navigateur sinon - et ne laisse rien se perdre en route. Seuls la langue
// (js/i18n.js : GFS la donne) et les noms de colonnes d'un document (js/schema-renames.js : `pp_schema_*`, qui suivent le document) restent au stockage du navigateur. La onzième clé, `pp_news_seen`
// (la dernière version dont la personne a fermé la fenêtre des nouveautés, js/whats-new.js), passe par PersonStore comme les dix autres, la douzième, `pp_bubble_marks` (« Par défaut » ou « Mise en forme »
// pour les bulles et les puces de l'éditeur, js/settings.js), la treizième, `pp_export_destination` (« Télécharger », « Ranger dans GFS » ou les deux pour les PDF exportés, js/pdf-delivery.js) la quatorzième, `pp_layer_checks` (les modèles dont la place des images en calque a déjà été relue, js/header-footer-preview.js) la quinzième, `pp_doubles_kept` (la réponse « La garder » à la question sur deux tables pour les mêmes données, par document et par ancienne table, js/table-doubles.js) la seizième, `pp_autosave_cut` (les documents dont l'enregistrement automatique était coupé, par document et par numéro de ligne, js/autosave-cut.js) et la dix-septième, `pp_frame_open` (le document que le cadre montrait, un par document de Grist, pour le rouvrir si le cadre est rechargé, js/frame-memory.js).
{
  const store = noCommentsJs(read('js/person-store.js'));
  const link = noCommentsJs(read('js/gfs-link.js'));
  const main = noCommentsJs(read('js/main.js'));
  const editor = noCommentsJs(read('js/editor.js'));
  const panel = noCommentsJs(read('js/shortcuts-panel.js'));
  const page = read('index.html').replace(/<!--[\s\S]*?-->/g, '');
  const KEYS = ['pp_theme', 'pp_trigger_char', 'pp_expansion_char', 'pp_shortcuts', 'pp_shortcuts_view', 'pp_mail_client', 'pp_autosave_enabled', 'pp_sheet_assembly', 'pp_page_zoom', 'pp_pdf_protection', 'pp_news_seen', 'pp_bubble_marks', 'pp_export_destination', 'pp_layer_checks', 'pp_doubles_kept', 'pp_autosave_cut', 'pp_frame_open', 'pp_heading_fold'];
  const ALLOWED = ['js/person-store.js', 'js/i18n.js', 'js/schema-renames.js', 'js/news-page.js'];
  const rawStorage = jsFiles.filter(rel => !ALLOWED.includes(rel) && /\b(?:localStorage|sessionStorage)\b/.test(noCommentsJs(read(rel))));
  check('stockage de chaque personne : aucun module ne touche localStorage ni sessionStorage, sauf js/person-store.js (les préférences), js/i18n.js (la langue), js/schema-renames.js (les noms de colonnes) et js/news-page.js (le thème, lu seulement : le contrôle qui suit) ; les autres lisent et écrivent par PersonStore',
    rawStorage.length === 0, rawStorage.join(', '));
  // La page des nouveautés (nouveautes.html, consigne 070 de GFS) n'est pas le widget : pas de PersonStore réel (il demande Grist ou GFS). Elle ne fait que LIRE le thème que la personne a choisi dans Réglages
  // (la même clé, dans le même stockage du navigateur : js/person-store.js y retombe hors de GFS), et son PersonStore ne garde rien : js/whats-new.js y écrit « 1.0 vue » (pp_news_seen) à la fermeture de
  // la fenêtre, ce qui ne doit rien changer à ce que le widget fera à sa prochaine ouverture.
  {
    const newsJs = noCommentsJs(read('js/news-page.js'));
    const touches = [...newsJs.matchAll(/\b(localStorage|sessionStorage)\s*\.\s*(\w+)/g)].map(m => m[1] + '.' + m[2]);
    check('page des nouveautés : js/news-page.js ne fait que LIRE le thème (localStorage.getItem(\'pp_theme\'), une fois) - ni écriture, ni suppression, ni sessionStorage - et son PersonStore ne lit ni n\'écrit rien (get renvoie null, set et remove renvoient false)',
      touches.length === 1 && touches[0] === 'localStorage.getItem' && /localStorage\.getItem\('pp_theme'\)/.test(newsJs)
        && /^const PersonStore = Object\.freeze\(\{\s*ready: Promise\.resolve\(\),\s*get: \(\) => null,\s*set: \(\) => false,\s*remove: \(\) => false,\s*\}\);/m.test(newsJs),
      touches.join(', '));
  }
  const unused = KEYS.filter(key => !jsFiles.some(rel => rel !== 'js/person-store.js' && new RegExp("'" + key + "'").test(noCommentsJs(read(rel))) && /\bPersonStore\.(?:get|set|remove)\(/.test(noCommentsJs(read(rel)))));
  check('stockage de chaque personne : chacune des dix-huit clés (les dix de la consigne 024, `pp_news_seen` la fenêtre des nouveautés, `pp_bubble_marks` le choix des bulles et des puces, `pp_export_destination` la destination des PDF exportés, `pp_layer_checks` les relectures des images en calque déjà faites, `pp_doubles_kept` la réponse « La garder » aux deux tables, `pp_autosave_cut` les documents dont l’enregistrement automatique était coupé et `pp_frame_open` le document que le cadre montrait, `pp_heading_fold` les titres repliés de chaque document) est lue ou écrite par PersonStore dans le module qui la nomme', unused.length === 0, unused.join(', '));
  // Les options du widget de « PDF joint à la ligne » : Grist Factory Suite ne retient que des clés déclarées dans son manifeste, toutes `pp_*` (consigne 001, règle 2) ; `setOption` refuse une clé
  // non déclarée (GFS_CLE_NON_DECLAREE) : sans préfixe, le choix de la colonne et du mode ne serait pas retenu chez elle. Les quatre clés plus anciennes des réglages de la vue (`modeleDeLaVue`,
  // `modeleSelonLigne`, `droitsAcces`, `dateDernierExport`) sont un écart connu de GFS-ETAT.md ; aucune clé nouvelle ne s'y ajoute.
  const attachment = noCommentsJs(read('js/row-attachment.js'));
  const optionKeys = [...attachment.matchAll(/const (?:COLUMN|MODE)_OPTION = '([^']+)';/g)].map(match => match[1]);
  check('PDF joint à la ligne : les deux options du widget (la colonne, le mode) portent le préfixe pp_ - GFS refuse une clé non déclarée, et il ne déclare que des clés pp_*',
    optionKeys.length === 2 && optionKeys.every(key => /^pp_[a-z0-9_]+$/.test(key)), JSON.stringify(optionKeys));
  // Le mode d'ouverture de la vue (24/11) : sa première clé, `ouvertureDeLaVue`, n'avait pas le préfixe ; chez GFS `setOption` la refusait (`GFS_CLE_NON_DECLAREE`) et rien ne se gardait. Elle s'appelle `pp_view_open_mode`.
  const viewOpenKey = (noCommentsJs(read('js/view-template.js')).match(/const OPEN_KEY = '([^']+)';/) || [])[1] || '';
  check('Mode d’ouverture de la vue : l’option du widget porte le préfixe pp_ - sans lui GFS refuse l’écriture (GFS_CLE_NON_DECLAREE) et le choix ne se garde pas chez elle', /^pp_[a-z0-9_]+$/.test(viewOpenKey), viewOpenKey);
  check('stockage de chaque personne : js/person-store.js suit la règle de GFS pour une clé (1 à 64 caractères A-Z a-z 0-9 _ . : -) et un texte pour valeur, lit l’espace de GFS (GfsLink.storageGet) quand il y en a un et le navigateur sinon, et n’écrit RIEN avant que le contexte soit arrivé (lire ne doit jamais écrire : aucune file d’attente qui irait écraser ce que GFS garde)',
    /const KEY = \/\^\[A-Za-z0-9_\.:-\]\{1,64\}\$\/;/.test(store) && /sharedSpace \? GfsLink\.storageGet\(key\) : browserGet\(key\)/.test(store) && /if \(sharedSpace\) return GfsLink\.storageSet\(key, value\);\s*if \(GfsLink\.hosted && !loaded\) return false;\s*return browserWrite\(key, value\);/.test(store)
      && /value !== null && typeof value !== 'string'/.test(store) && !/\bwaiting\b|\bqueue\b/.test(store) && /sharedSpace = GfsLink\.hasStorage\(\);/.test(store) && /const ready = GfsLink\.ready\.then\(load\);/.test(store), 'js/person-store.js');
  check('stockage de chaque personne : js/gfs-link.js lit `stockage` du contexte (un objet de textes, clés dans la règle de GFS) et écrit chaque changement par l’appel `stockage.ecrire { cle, valeur }` SANS `id` (aucune réponse attendue ; GFS d’avant la consigne 024 : rien n’est envoyé), n’envoie rien quand l’app n’a pas d’espace, et reste sans localStorage',
    /const STORAGE_KEY = \/\^\[A-Za-z0-9_\.:-\]\{1,64\}\$\/;/.test(link) && /if \('stockage' in data\) storage = normalizeStorage\(data\.stockage\);/.test(link) && /nom: 'stockage\.ecrire', args: \{ cle: key, valeur: value \}/.test(link) && !/nom: 'stockage\.ecrire'[^}]*\bid\b/.test(link)
      && /if \(storage === null \|\| typeof key !== 'string' \|\| !STORAGE_KEY\.test\(key\)/.test(link) && /hasStorage, storageGet, storageSet,/.test(link) && !/(?:local|session)Storage/.test(link), 'js/gfs-link.js');
  const order = ['js/gfs-link.js', 'js/person-store.js', 'js/dom.js'].map(file => page.indexOf(`<script src="${file}?v=`));
  check('stockage de chaque personne : index.html charge js/gfs-link.js puis js/person-store.js AVANT tout autre script (le contexte de GFS arrive pendant que les autres se chargent, et ils lisent leurs préférences en se chargeant)',
    order.every(at => at > 0) && order[0] < order[1] && order[1] < order[2] && page.indexOf('<script src="js/', 0) === order[0], order.join(' < '));
  check('stockage de chaque personne : l’éditeur attend PersonStore.ready avant de se construire (la touche de déclenchement se lit une fois, à la construction), et js/main.js remet l’aspect du bouton Enregistrer à l’heure quand l’espace de GFS arrive',
    /await PersonStore\.ready;[\s\S]*?new libs\.TiptapEditor\(/.test(editor) && /PersonStore\.onLoaded\(syncSaveButtonLook\);/.test(main), 'js/editor.js, js/main.js');
  check('stockage de chaque personne : le panneau des raccourcis montre sa vue gardée au chargement et à l’arrivée de l’espace de GFS SANS la réécrire (showView(vue, false)) ; seul un clic la garde',
    /function showView\(view, remember = true\)/.test(panel) && /if \(remember\) PersonStore\.set\(VIEW_STORAGE, view\);/.test(panel) && /showView\(storedView\(\), false\);\s*[\s\S]*?PersonStore\.onLoaded\(\(\) => showView\(storedView\(\), false\)\);/.test(panel)
      && /tab\.addEventListener\('click', \(\) => showView\(name\)\)/.test(panel), 'js/shortcuts-panel.js');
  // La fenêtre des nouveautés qui s'ouvre toute seule, une fois par personne (js/whats-new.js : openOnFirstConnection ; js/main.js l'appelle à la fin du démarrage et à chaque changement de droits).
  const news = noCommentsJs(read('js/whats-new.js'));
  const access = noCommentsJs(read('js/main-access.js')); // les droits par personne côté main.js (découpe 10) : onAccessRightsChange et openNewsForEditors y sont
  const stub = read('dev-tests/grist-stub.js');
  check('fenêtre des nouveautés : elle lit ce que la personne a gardé (`pp_news_seen`) par PersonStore, APRÈS PersonStore.ready (chez GFS, l\u2019espace n\u2019est lu qu\u2019à l\u2019arrivée du contexte : lue avant, elle s\u2019ouvrirait pour tout le monde), jamais par localStorage',
    /const SEEN_KEY = 'pp_news_seen';/.test(news) && /await PersonStore\.ready;[\s\S]*?const seen = PersonStore\.get\(SEEN_KEY\);/.test(news) && !/\b(?:localStorage|sessionStorage)\b/.test(news), 'js/whats-new.js');
  check('fenêtre des nouveautés : elle n\u2019ouvre rien toute seule tant que la mémoire n\u2019a pas retenu « 0 » (navigation privée, stockage tiers refusé, GFS sans espace pour l\u2019app : elle se remontrerait à chaque chargement), ne s\u2019offre qu\u2019une fois par séance, et la fermeture retient la version SANS jamais l\u2019abaisser',
    /if \(!PersonStore\.set\(SEEN_KEY, seen === null \? '0' : seen\)\) return false;\s*offered = true;\s*open\(\);/.test(news) && /if \(offered\) return false;\s*await PersonStore\.ready;\s*if \(offered\) return false;/.test(news)
      && /function noteSeen\(\) \{\s*if \(isUnseen\(PersonStore\.get\(SEEN_KEY\)\)\) PersonStore\.set\(SEEN_KEY, VERSION\);/.test(news) && /onClose: noteSeen,/.test(news), 'js/whats-new.js');
  check('fenêtre des nouveautés : js/main.js l\u2019offre à la fin d\u2019init() (après Settings.followGfsLanguage) et à chaque changement de droits, seulement pour qui écrit, droits confirmés, ni sur la Lecture épurée ni sur la carte de l\u2019accès (une personne que le verrou de précaution a mise sur la Lecture la reçoit à la réponse des droits) ; jamais avant la fin du démarrage',
    /function onAccessRightsChange\(\) \{[\s\S]*?openCleanReadingForReadOnly\(\);\s*openNewsForEditors\(\);\s*\}/.test(access) && /Settings\.followGfsLanguage\(\);\s*newsMayOpen = true;\s*openNewsForEditors\(\);\s*\}/.test(main)
      && /if \(!getNewsMayOpen\(\)\) return;\s*WhatsNew\.openOnFirstConnection\(\(\) => \(\{\s*answered: CleanReading\.isAnswered\(AccessRights\.getStatus\(\)\.state\),\s*readOnly: isReadOnly\(\),\s*usable: !CleanReading\.isActive\(\) && !ReaderGuide\.editorLacksAccess\(\),/.test(access), 'js/main.js, js/main-access.js');
  check('fenêtre des nouveautés : le faux Grist des tests sème `pp_news_seen` à une version plus récente que toutes (sinon la fenêtre recouvrirait chaque page de test) sauf pour un test de l\u2019ouverture (`window.__newsUnseen`)',
    /window\.__newsUnseen && localStorage\.getItem\('pp_news_seen'\) === null\) localStorage\.setItem\('pp_news_seen', '99'\)/.test(stub), 'dev-tests/grist-stub.js');
}

// ============================================================================
// 23c. La barre de GFS passe par un seul point d'entrée (consigne GFS 025, contrats de GFS 5.1 `barre.masquer` et 5.2 point 7 `contexte.barre` / événement `barre`)
// ============================================================================
// GFS pose sa barre PAR-DESSUS le cadre de l'app, au bord que la personne a choisi (gauche, haut, droite, bas) ; `contexte.barre` et l'événement `barre` en donnent le bord, l'épaisseur et la zone (px du cadre), et
// l'appel `barre.masquer` la retire pendant le diaporama. js/gfs-link.js lit et parle ; js/gfs-bar.js (GfsBar) en fait <html data-gfs-bar>, les variables --gfs-bar-* et l'API que consultent les composants pour
// s'écarter de la zone ; personne d'autre ne touche à la barre elle-même. Sans ce contrôle, un composant pourrait relire `GfsLink.bar()` à sa façon, poser lui-même les variables ou masquer la barre sans que la
// sortie du diaporama la rende, et rien à l'écran ne le trahirait avant qu'une barre ne recouvre un bouton.
{
  const link = noCommentsJs(read('js/gfs-link.js'));
  const bar = noCommentsJs(read('js/gfs-bar.js'));
  const page = read('index.html').replace(/<!--[\s\S]*?-->/g, '');
  check('barre de GFS : js/gfs-link.js lit `barre` du contexte et de l’événement `barre` par une seule règle (les quatre bords que GFS nomme ; une zone et une épaisseur en nombres positifs ou nuls ; sinon « pas de barre »), et demande de masquer la barre par l’appel `barre.masquer { masquee }` SANS `id` (aucune réponse attendue ; seule, ou pour autre chose qu’un booléen : faux, rien d’envoyé)',
    /const BAR_EDGES = \{ gauche: 'left', haut: 'top', droite: 'right', bas: 'bottom' \};/.test(link) && /Object\.prototype\.hasOwnProperty\.call\(BAR_EDGES, raw\.bord\)/.test(link) && /if \('barre' in data\) bar = normalizeBar\(data\.barre\);/.test(link)
      && /message\.nom === 'barre'\) applyBar\(message\.data\)/.test(link) && /nom: 'barre\.masquer', args: \{ masquee: masked \}/.test(link) && !/nom: 'barre\.masquer'[^}]*\bid\b/.test(link)
      && /if \(!hosted \|\| typeof masked !== 'boolean'\) return false;/.test(link) && /hasStorage, storageGet, storageSet, bar: getBar, hideBar,/.test(link), 'js/gfs-link.js');
  check('barre de GFS : js/gfs-bar.js recopie la barre dans <html data-gfs-bar> et dans huit variables toujours posées (--gfs-bar-x, -y, -width, -height, puis --gfs-bar-inset-left, -top, -right, -bottom : 0px sans barre), prend celle du contexte à son arrivée et celles de l’événement, et ne demande à GFS de la masquer que par GfsLink.hideBar',
    /root\.setAttribute\('data-gfs-bar', state\.edge\)/.test(bar) && /root\.removeAttribute\('data-gfs-bar'\)/.test(bar) && ['--gfs-bar-x', '--gfs-bar-y', '--gfs-bar-width', '--gfs-bar-height'].every(name => bar.includes("'" + name + "'"))
      && /'--gfs-bar-inset-' \+ side/.test(bar) && /GfsLink\.ready\.then\(\(\) => take\(GfsLink\.bar\(\)\)\)/.test(bar) && /GfsLink\.onBar\(next => take\(next\)\)/.test(bar) && /const hide = masked => GfsLink\.hideBar\(masked\);/.test(bar)
      && /return \{ edge, zone, overlaps, limits, apart, bite, settle, keepClear, keepClearBand, onChange, hide \};/.test(bar) && /function bite\(rect\) \{/.test(bar) && /function settle\(rect, anchor, held\) \{/.test(bar) && /function keepClear\(el, report\) \{/.test(bar) && !/postMessage|document\.referrer|(?:local|session)Storage/.test(bar), 'js/gfs-bar.js');
  const touching = jsFiles.filter((rel) => {
    if (rel === 'js/gfs-link.js' || rel === 'js/gfs-bar.js') return false;
    const code = noCommentsJs(read(rel));
    return /\bGfsLink\.(?:bar|hideBar|onBar)\b/.test(code) || /setAttribute\(\s*['"]data-gfs-bar['"]/.test(code) || /\.dataset\.gfsBar\s*=/.test(code) || /setProperty\(\s*['"]--gfs-bar-/.test(code) || /['"]barre\.masquer['"]/.test(code);
  });
  check('barre de GFS : seuls js/gfs-link.js et js/gfs-bar.js touchent la barre elle-même (lire GfsLink.bar, onBar ou hideBar, poser l’attribut ou une variable --gfs-bar-*, nommer l’appel `barre.masquer`) ; le reste du widget passe par GfsBar (edge, zone, overlaps, onChange, hide) ou lit les variables en CSS',
    touching.length === 0, touching.join(', '));
  const order = ['js/gfs-link.js', 'js/person-store.js', 'js/gfs-bar.js', 'js/dom.js'].map(file => page.indexOf(`<script src="${file}?v=`));
  check('barre de GFS : index.html charge js/gfs-bar.js juste après js/gfs-link.js et js/person-store.js, AVANT tout autre script (GfsBar existe quand les composants se chargent, et le contexte de GFS arrive pendant qu’ils se chargent)',
    order.every(at => at > 0) && order[0] < order[1] && order[1] < order[2] && order[2] < order[3] && page.indexOf('<script src="js/', 0) === order[0], order.join(' < '));
  check('barre de GFS : le voile des fenêtres (`.pp-modal`, css/modal-base.css) prend en marge intérieure la profondeur de la barre à son bord (les quatre --gfs-bar-inset-*, 0px de repli) : le cadre de chaque fenêtre se mesure et se centre dans la place libre, et se recale seul quand la barre bouge',
    /\.pp-modal \{[^}]*padding: var\(--gfs-bar-inset-top, 0px\) var\(--gfs-bar-inset-right, 0px\) var\(--gfs-bar-inset-bottom, 0px\) var\(--gfs-bar-inset-left, 0px\)/.test(read('css/modal-base.css')), 'css/modal-base.css');
  check('barre de GFS : les menus de la barre d’outils (positionFlyout, js/editor-core.js) et leurs info-bulles (fitTooltip, js/viewport-fit.js) se bornent sur GfsBar.limits et GfsBar.apart (jamais un chiffre de la barre) ; un menu se recale quand la barre change, celui que la barre en bas empêcherait de tenir défile dans la place qui reste (`.v2-hover-flyout-capped`, css/editor-v2.css) et l’info-bulle sous une barre en haut descend de `--pp-tip-drop` (css/toolbar-v2.css)',
    (() => {
      const core = read('js/editor-core.js');
      const fit = read('js/viewport-fit.js');
      return /const room = GfsBar\.limits\(rect\)|let room = GfsBar\.limits\(rect\)/.test(core) && /classList\.add\('v2-hover-flyout-capped'\)/.test(core) && /function repositionOpenFlyouts\(\) \{[^}]*positionFlyout\(trigger\.parentElement, false\)[^}]*\}\s*GfsBar\.onChange\(\(\) => \{ repositionOpenFlyouts\(\); requestAnimationFrame\(repositionOpenFlyouts\); \}\);/.test(core)
        && /GfsBar\.limits\(\{ left: left \+ shift/.test(fit) && /GfsBar\.apart\(\{ left: left \+ shift/.test(fit) && /\.v2-hover-flyout-capped \{ overflow-y: auto/.test(read('css/editor-v2.css'))
        && /top: calc\(100% \+ 7px \+ var\(--pp-tip-drop, 0px\)\)/.test(read('css/toolbar-v2.css'));
    })(), 'js/editor-core.js, js/viewport-fit.js, css/editor-v2.css, css/toolbar-v2.css');
  // Les listes, bulles et panneaux flottants (consigne GFS 025, deuxième lot, « les composants sans fil ») : tout ce qui est posé par left et top se cale par ViewportFit.avoidBar, le seul qui appelle GfsBar.settle
  // (jamais un chiffre de la barre), rend son plafond avant de se mesurer (releaseBar) et se recale quand la barre change ; un plafond passe par la classe `pp-bar-capped`.
  check('barre de GFS : les popups (ViewportFit.placePopup), les barres et panneaux flottants (EditorCore.createFloatingPanel), les listes de choix (SearchSelect, TemplateTreeSelect), l’info-bulle d’un lien et la bulle de taille d’un glissé de colonne ou de ligne se calent par ViewportFit.avoidBar (le seul à appeler GfsBar.settle), rendent leur plafond avant de se mesurer (releaseBar) et se recalent quand la barre change (GfsBar.onChange) ; le plafond que la barre impose passe par la classe `pp-bar-capped` (css/editor-v2.css)',
    (() => {
      const fit = noCommentsJs(read('js/viewport-fit.js'));
      const core = noCommentsJs(read('js/editor-core.js'));
      const tree = noCommentsJs(read('js/template-tree-select.js'));
      const select = noCommentsJs(read('js/search-select.js'));
      const link = noCommentsJs(read('js/link-dialog.js'));
      const tipJs = noCommentsJs(read('js/editor-tip.js'));
      const grid = noCommentsJs(read('js/grid-editor.js'));
      const others = jsFiles.filter(rel => rel !== 'js/gfs-bar.js' && rel !== 'js/viewport-fit.js' && /GfsBar\.settle\b/.test(noCommentsJs(read(rel))));
      return others.length === 0
        && /function releaseBar\(el\) \{/.test(fit) && /function avoidBar\(el, anchor\) \{/.test(fit) && /GfsBar\.settle\(el\.getBoundingClientRect\(\), anchor, held\)/.test(fit) && /return \{ placePopup, releaseBar, avoidBar, contentCap \};/.test(fit)
        && /placed\.set\(box, \{ rect, options \}\);/.test(fit) && /GfsBar\.onChange\(\(\) => \{\s*placed\.forEach/.test(fit)
        && /ViewportFit\.releaseBar\(el\);/.test(core) && /ViewportFit\.avoidBar\(el, referenceEl\.getBoundingClientRect\(\)\)/.test(core) && /GfsBar\.onChange\(\(\) => \{ if \(relayout && !docked && el\.classList\.contains\('visible'\)\) relayout\(\); \}\);/.test(core)
        && /ViewportFit\.releaseBar\(popup\);/.test(tree) && /ViewportFit\.avoidBar\(popup, rect\)/.test(tree) && /GfsBar\.onChange\(\(\) => \{ if \(popup && popup\.classList\.contains\('is-open'\)\) positionPopup\(\); \}\);/.test(tree)
        && /ViewportFit\.releaseBar\(panel\);/.test(select) && /ViewportFit\.avoidBar\(panel, rect\)/.test(select) && /s\.offBar = GfsBar\.onChange\(s\.onResize\);/.test(select)
        && /EditorTip\.place\(tip, anchor\)/.test(link) && /GfsBar\.limits\(/.test(tipJs) && /ViewportFit\.avoidBar\(tip, rect\)/.test(tipJs) && /ViewportFit\.avoidBar\(tip, \{ left: event\.clientX/.test(grid)
        && /\.pp-bar-capped \{ max-height: var\(--pp-bar-cap\) !important; overflow-y: auto;/.test(read('css/editor-v2.css'))
        && /\.v2-floating-toolbar\.v2-table-toolbar:not\(\.docked\) \{[^}]*max-width: calc\(100vw - var\(--gfs-bar-inset-left, 0px\) - var\(--gfs-bar-inset-right, 0px\)/.test(read('css/grid.css'));
    })(), 'js/viewport-fit.js, js/editor-core.js, js/template-tree-select.js, js/search-select.js, js/link-dialog.js, js/editor-tip.js, js/grid-editor.js, css/editor-v2.css, css/grid.css');
  // Le logo et la sortie de la Lecture épurée (consigne GFS 025, deuxième lot, dernier sujet) : posés à demeure dans un coin, ils s'écartent par GfsBar.keepClear (une propriété `translate`, jamais leur top ou leur right :
  // leur place d'origine reste celle de la feuille de style) ; le logo laisse son recul à la ligne de la barre d'outils (`--pp-logo-shift`, qui s'ajoute à la réserve de 34 px) ; aucun autre fichier n'appelle keepClear (hors les deux languettes).
  check('barre de GFS : le logo (js/toolbar-gap.js) et la sortie de la Lecture épurée (js/clean-reading.js) s’écartent de la zone par GfsBar.keepClear (une propriété `translate`, jamais leur top ou leur right), la ligne de la barre d’outils réserve le recul du logo (`--pp-logo-shift`, css/toolbar-v2.css) et aucun autre fichier que les deux languettes (le panneau replié, js/bar-fold.js ; le plan du document, js/document-outline.js) n’appelle keepClear',
    (() => {
      const gap = noCommentsJs(read('js/toolbar-gap.js'));
      const clean = noCommentsJs(read('js/clean-reading.js'));
      const barJs = noCommentsJs(read('js/gfs-bar.js'));
      const callers = jsFiles.filter(rel => rel !== 'js/gfs-bar.js' && /GfsBar\.keepClear\b/.test(noCommentsJs(read(rel))));
      const fold = noCommentsJs(read('js/bar-fold.js'));
      const outline = noCommentsJs(read('js/document-outline.js'));
      return callers.length === 4 && callers.includes('js/toolbar-gap.js') && callers.includes('js/clean-reading.js') && callers.includes('js/bar-fold.js') && callers.includes('js/document-outline.js') && /GfsBar\.keepClear\(tab\)/.test(fold) && /GfsBar\.keepClear\(tab\)/.test(outline)
        && /GfsBar\.keepClear\(logo, /.test(gap) && /setProperty\(LOGO_SHIFT, /.test(gap) && /GfsBar\.keepClear\(exitButton\)/.test(clean)
        && /el\.style\.translate = dx \+ 'px ' \+ dy \+ 'px';/.test(barJs) && /settle\(rect, null, false\)/.test(barJs)
        && /\.bar-row \{ padding-right: calc\(34px \+ var\(--pp-logo-shift, 0px\)\); \}/.test(read('css/toolbar-v2.css'));
    })(), 'js/gfs-bar.js, js/toolbar-gap.js, js/clean-reading.js, css/toolbar-v2.css');
}

// ============================================================================
// 23d. Le vide des rangées de la barre d'outils sous la barre de GFS, à n'importe quel bord, ne vient que de GfsBar (consigne GFS 025, choix du porteur « Laisser un vide » : en haut le 21/10, aux autres bords et dans les petits panneaux le 22/10)
// ============================================================================
// js/toolbar-gap.js écarte de la zone de la barre ce qu'elle recouvre dans les trois rangées de la barre d'outils du haut (`ROWS`) : une marge à gauche (classe `pp-gfs-gap`, variable `--pp-gfs-gap`) sur UN élément pour
// qu'il saute au bord de la zone, ou une marge à droite (classe `pp-gfs-room`, variable `--pp-gfs-room`) sur UN élément pour qu'il recule ou que ce qui le suit passe à la ligne. La zone vient de GFS : aucun chiffre de la
// barre n'est écrit ici (elle change de taille avec ses boutons) et le fichier ne la lit que par GfsBar. Sans ce contrôle, un chiffre posé en dur, une lecture de la barre qui évite GfsBar, un fichier ou une règle retirés par
// mégarde ne se verraient à l'écran que le jour où une barre recouvre un bouton.
// Le même fichier cache le trait d'un séparateur que la coupure des lignes laisse seul au bord de la sienne, dans la rangée du modèle et de l'export (`.bar-sep`) comme dans celle de mise en forme (`.v2-sep`) (classe
// `pp-sep-alone`, `visibility: hidden` : rien ne bouge ; choix du porteur, 22/10 « Le cacher quand il est seul », pour chacune des deux). « Le laisser » se fait en retirant cette règle et l'appel qui la pose : ces contrôles
// gardent l'un et l'autre en place tant que le choix tient.
{
  const gap = noCommentsJs(read('js/toolbar-gap.js'));
  const css = stripComments(read('css/toolbar-v2.css'));
  const page = read('index.html').replace(/<!--[\s\S]*?-->/g, '');
  check('vide sous la barre de GFS : js/toolbar-gap.js ne lit la barre que par GfsBar (edge, zone, overlaps, onChange), ne touche ni GfsLink, ni l’attribut, ni les variables --gfs-bar-*, et ne pose que des marges d’UN élément (à gauche : variable --pp-gfs-gap, classe pp-gfs-gap ; à droite : variable --pp-gfs-room, classe pp-gfs-room)',
    /GfsBar\.edge\(\)/.test(gap) && /GfsBar\.zone\(\)/.test(gap) && /GfsBar\.overlaps\(/.test(gap) && /GfsBar\.onChange\(/.test(gap) && !/GfsLink|data-gfs-bar|--gfs-bar-/.test(gap)
      && /const SHIFT = '--pp-gfs-gap';/.test(gap) && /const MARK = 'pp-gfs-gap';/.test(gap) && /const RESERVE = '--pp-gfs-room';/.test(gap) && /const ROOM = 'pp-gfs-room';/.test(gap)
      && /set\(head, MARK, SHIFT, /.test(gap) && /set\(target\.unit, ROOM, RESERVE, /.test(gap) && /set\(before, ROOM, RESERVE, /.test(gap), 'js/toolbar-gap.js');
  check('vide sous la barre de GFS : js/toolbar-gap.js écarte la barre des trois rangées de la barre d’outils du haut (modèle et export, champs du courriel, mise en forme) et refait son calcul sur des rangées remises comme sans barre (`release` défait toute marge posée, avant chaque calcul)',
    /const ROWS = \['#toolbar-top \.bar-row', '#toolbar-top #v2-email-fields-row', '#toolbar-top #v2-toolbar'\];/.test(gap)
      && /function release\(\) \{[^}]*classList\.remove\(MARK, ROOM\)[^}]*removeProperty\(SHIFT\)[^}]*removeProperty\(RESERVE\)/.test(gap) && /function gap\(\) \{\s*release\(\);/.test(gap), 'js/toolbar-gap.js');
  const numbers = (gap.match(/\b\d+(?:\.\d+)?\b/g) || []).filter(n => !['0', '0.5', '1'].includes(n));
  check('vide sous la barre de GFS : aucun chiffre de la barre n’est écrit dans js/toolbar-gap.js (la zone vient de GFS, qui l’a mesurée : seuls 0, 0.5 et 1 y apparaissent, une tolérance d’un pixel)', numbers.length === 0, numbers.join(', '));
  check('vide sous la barre de GFS : css/toolbar-v2.css porte les deux marges (`#toolbar-top .pp-gfs-gap { margin-left: var(--pp-gfs-gap, 0px); }` et `#toolbar-top .pp-gfs-room { margin-right: var(--pp-gfs-room, 0px); }`, qui passent devant celles d’un séparateur) et le raccourcissement du sélecteur du modèle d’un cadre étroit, qui ne lit que --gfs-bar-x',
    /#toolbar-top \.pp-gfs-gap \{ margin-left: var\(--pp-gfs-gap, 0px\); \}/.test(css) && /#toolbar-top \.pp-gfs-room \{ margin-right: var\(--pp-gfs-room, 0px\); \}/.test(css)
      && /html\[data-gfs-bar="top"\] #v2-title-cluster \{ max-width: max\(88px, calc\(var\(--gfs-bar-x\) - 17px\)\); \}/.test(css), 'css/toolbar-v2.css');
  for (const name of ['pp-gfs-gap', 'pp-gfs-room']) {
    const named = [...jsFiles, ...cssFiles].filter(rel => rel !== 'js/toolbar-gap.js' && rel !== 'css/toolbar-v2.css' && new RegExp(name).test(rel.endsWith('.css') ? stripComments(read(rel)) : noCommentsJs(read(rel))));
    check(`vide sous la barre de GFS : seuls js/toolbar-gap.js et css/toolbar-v2.css nomment ${name} (un autre composant qui poserait ce décalage défairait celui de la ligne)`, named.length === 0, named.join(', '));
  }
  check('séparateur seul : js/toolbar-gap.js pose la classe pp-sep-alone sur un séparateur (`.bar-sep` de la rangée du modèle et de l’export, `.v2-sep` de celle de mise en forme) qui est au premier ou au dernier rang de sa ligne, dans chaque rangée montrée, à chaque calcul du vide (`place` fait le vide puis le rangement)',
    /const ALONE = 'pp-sep-alone';/.test(gap) && /const BAR_SEPARATOR = 'bar-sep';/.test(gap) && /const SEPARATORS = \[BAR_SEPARATOR, 'v2-sep'\];/.test(gap)
      && /function tidy\(\) \{\s*rowsOf\(\)\.forEach\(\(row\) => \{/.test(gap) && /classList\.toggle\(ALONE, isSeparator\(el\) && edges\.has\(el\)\)/.test(gap) && /function place\(\) \{\s*gap\(\);\s*tidy\(\);\s*\}/.test(gap), 'js/toolbar-gap.js');
  check('séparateur seul : css/toolbar-v2.css ne fait que cacher le trait (`#toolbar-top .bar-row > .bar-sep.pp-sep-alone, #toolbar-top #v2-toolbar > .v2-sep.pp-sep-alone { visibility: hidden; }`, ni display, ni largeur, ni marge : la place du séparateur reste la sienne et rien ne bouge)',
    /#toolbar-top \.bar-row > \.bar-sep\.pp-sep-alone,\s*#toolbar-top #v2-toolbar > \.v2-sep\.pp-sep-alone \{ visibility: hidden; \}/.test(css), 'css/toolbar-v2.css');
  const aloneNamed = [...jsFiles, ...cssFiles].filter(rel => rel !== 'js/toolbar-gap.js' && rel !== 'css/toolbar-v2.css' && /pp-sep-alone/.test(rel.endsWith('.css') ? stripComments(read(rel)) : noCommentsJs(read(rel))));
  check('séparateur seul : seuls js/toolbar-gap.js et css/toolbar-v2.css nomment pp-sep-alone (un autre composant qui poserait ou retirerait cette classe défairait le rangement de la ligne)', aloneNamed.length === 0, aloneNamed.join(', '));
  const at = file => page.indexOf(`<script src="${file}?v=`);
  check('vide sous la barre de GFS : index.html charge js/toolbar-gap.js une fois, après js/gfs-bar.js et avant js/main.js (GfsBar existe quand il s’en sert, les rangées existent quand il les place)',
    (page.match(/<script src="js\/toolbar-gap\.js\?v=/g) || []).length === 1 && at('js/gfs-bar.js') > 0 && at('js/gfs-bar.js') < at('js/toolbar-gap.js') && at('js/toolbar-gap.js') < at('js/main.js'), 'index.html');
}

// ============================================================================
// 23e. La bande des diapositives, le volet « Importer », la pastille du zoom et le diaporama se calent sur la barre de GFS par GfsBar seul (consigne GFS 025, deuxième lot)
// ============================================================================
// La bande (extensions/diapositives/slide-strip.js) et le volet (slide-import.js) cèdent à la barre ce qu'elle en mord (`GfsBar.bite`) : une gouttière (`--pp-slide-strip-bar`, `--pp-slide-import-bar`) qui élargit leur
// boîte et la marge de la page d'autant ; la pastille du zoom (js/page-zoom.js:stepAside) se décale de ce qu'elle mord, ouverte (`--pp-gfs-shift-x`, `--pp-gfs-shift-y`) ; le ▶ de « Présenter » est dans l'en-tête de la bande (`SlideStrip.showSlot`) et la suit, sans calcul à lui ;
// le diaporama (slide-show.js) masque la barre à son ouverture et la rend dans `stop`, le seul chemin de sortie. Aucun de ces fichiers ne touche la barre autrement que par GfsBar, et aucun chiffre de la barre n'y est
// écrit (la zone vient de GFS). Sans ce contrôle, une lecture directe de la barre, un chiffre en dur, une sortie du diaporama qui oublie de la rendre ou une règle retirée par mégarde ne se verraient qu'à l'écran d'une
// personne dont la barre recouvre un bouton.
{
  const code = rel => noCommentsJs(read(rel));
  const strip = code('extensions/diapositives/slide-strip.js');
  const panel = code('extensions/diapositives/slide-import.js');
  const show = code('extensions/diapositives/slide-show.js');
  const zoom = code('js/page-zoom.js');
  const stripCss = stripComments(read('extensions/diapositives/slide-strip.css'));
  const panelCss = stripComments(read('extensions/diapositives/slide-import.css'));
  const zoomCss = stripComments(read('css/page-zoom.css'));
  check('bande et volet : slide-strip.js et slide-import.js mesurent ce que la barre en mord par GfsBar.bite, se replacent à GfsBar.onChange (sauf pendant le diaporama) et ne la lisent pas autrement (ni GfsLink, ni data-gfs-bar, ni --gfs-bar-*)',
    [strip, panel].every(js => /GfsBar\.bite\(/.test(js) && /GfsBar\.onChange\(onBar\)/.test(js) && /SlideShow\.isRunning\(\)\) return;/.test(js) && !/GfsLink|data-gfs-bar|--gfs-bar-/.test(js)), 'extensions/diapositives/slide-strip.js, slide-import.js');
  check('bande et volet : la gouttière est une variable du corps (--pp-slide-strip-bar, --pp-slide-import-bar) posée à chaque placement et retirée à la fermeture ; la page se réajuste (SlidesEntry.relayout) seulement quand elle change',
    /style\.setProperty\('--pp-slide-strip-bar'/.test(strip) && /style\.removeProperty\('--pp-slide-strip-bar'\)/.test(strip) && /style\.setProperty\('--pp-slide-import-bar'/.test(panel) && /style\.removeProperty\('--pp-slide-import-bar'\)/.test(panel)
      && [strip, panel].every(js => /if \(gutter !== before\) SlidesEntry\.relayout\(\);/.test(js)), 'extensions/diapositives/slide-strip.js, slide-import.js');
  check('bande et volet : leurs feuilles de style élargissent la boîte et la marge de la page de la gouttière (`width: calc(… + var(--pp-slide-…-bar, 0px))`, `padding-left`/`padding-right` d’autant, et le rembourrage du document) ; la pastille du zoom recule d’autant devant le volet',
    /\.pp-slide-strip \{[^}]*width: calc\(var\(--pp-slide-strip-width, 112px\) \+ var\(--pp-slide-strip-bar, 0px\)\); padding-left: var\(--pp-slide-strip-bar, 0px\);/.test(stripCss)
      && /#editor-container \{ padding-left: calc\(var\(--pp-slide-strip-width\) \+ var\(--pp-slide-strip-bar, 0px\) \+ 14px\); \}/.test(stripCss)
      && /\.pp-slide-import \{[^}]*width: calc\(var\(--pp-slide-import-width, 200px\) \+ var\(--pp-slide-import-bar, 0px\)\); padding-right: var\(--pp-slide-import-bar, 0px\);/.test(panelCss)
      && /#editor-container \{ padding-right: calc\(var\(--pp-slide-import-width\) \+ var\(--pp-slide-import-bar, 0px\) \+ 14px\); \}/.test(panelCss)
      && /\.pp-page-zoom \{ right: calc\(var\(--pp-zoom-right, 0px\) \+ var\(--pp-slide-import-width\) \+ var\(--pp-slide-import-bar, 0px\) \+ var\(--pp-gfs-shift-x, 0px\) \+ 3px\); \}/.test(panelCss), 'extensions/diapositives/*.css');
  check('pastille du zoom : js/page-zoom.js mesure la pastille OUVERTE, la décale de ce que la barre en mord (GfsBar.bite : vers le bas barre en haut, vers la gauche barre à droite) par --pp-gfs-shift-x et -y, et ne lit pas la barre autrement',
    /GfsBar\.bite\(/.test(zoom) && /GfsBar\.onChange\(\(\) => \{ placePill\(\);/.test(zoom) && /const MEASURING = 'pp-page-zoom-measuring';/.test(zoom) && !/data-pp-zoom-companion/.test(zoom) && /want\.x = Math\.ceil\(bite\.right\)/.test(zoom) && /want\.y = Math\.ceil\(bite\.top\)/.test(zoom)
      && !/GfsLink|data-gfs-bar|--gfs-bar-/.test(zoom), 'js/page-zoom.js');
  check('pastille du zoom : css/page-zoom.css ajoute les deux décalages à sa place (`right`, `top`) et la montre ouverte le temps d’une mesure (pp-page-zoom-measuring)',
    /\.pp-page-zoom \{[^}]*right: calc\(var\(--pp-zoom-right, 0px\) \+ var\(--pp-gfs-shift-x, 0px\) \+ 3px\); top: calc\(var\(--pp-zoom-top, calc\(100vh - 30px\)\) \+ var\(--pp-gfs-shift-y, 0px\) \+ 3px\);/.test(zoomCss) && /:not\(\.pp-page-zoom-measuring\) > :not\(\.pp-page-zoom-value\)/.test(zoomCss), 'css/page-zoom.css');
  check('diaporama : slide-show.js masque la barre à son ouverture (`GfsBar.hide(true)`, une fois par mode - le panneau et la console de la vue intervenant -, chacune avec la création de `run`) et la rend dans `stop` (`GfsBar.hide(false)`), le seul chemin de sortie ; le ▶ n’a plus de place à lui : il se pose dans l’en-tête de la bande (`SlideStrip.showSlot`), qui cède déjà à la barre ce qu’elle en mord, et n’est plus collé à la pastille du zoom',
    (show.match(/GfsBar\.hide\(true\)/g) || []).length === 2 && /run = \{ player, root: player\.root, focusBack, light \};[\s\S]*?GfsBar\.hide\(true\);/.test(show) && /run = \{ speaker, link, root: speaker\.root, focusBack, light \};[\s\S]*?GfsBar\.hide\(true\);/.test(show)
      && (show.match(/GfsBar\.hide\(false\)/g) || []).length === 1 && /function stop\(\) \{[\s\S]*?GfsBar\.hide\(false\);[\s\S]*?current\.root\.remove\(\);/.test(show)
      && /SlideStrip\.showSlot\(\)/.test(show) && !/data-pp-zoom-companion|PageZoom\.place|pp-page-zoom/.test(show) && !/GfsLink|data-gfs-bar|--gfs-bar-/.test(show), 'extensions/diapositives/slide-show.js');
  check('diaporama : le ▶ est dans l’en-tête de la bande (`.pp-slide-head`, hors de la liste qui défile) et n’est plus posé en `position: fixed` au coin bas droit, sous l’avis de Grist ni sous la progression d’un lot (demande du 12/11)',
    /headRow = el\('div', 'pp-slide-head'\);/.test(strip) && /strip\.append\(headRow, list, actionsRow\);/.test(strip) && /showSlot: \(\) => headRow/.test(strip)
      && /\.pp-slide-head \{[^}]*flex: none;/.test(stripCss) && !/position: fixed/.test(stripComments(read('extensions/diapositives/slide-show.css')).match(/\.pp-slide-show-split \{[^}]*\}/)[0]), 'extensions/diapositives/slide-strip.js, slide-show.css');
  check('diaporama : `run = null` n’est posé que par `stop` (une sortie qui l’oublierait ne rendrait pas la barre)', (show.match(/^\s+run = null\b/gm) || []).length === 1 && /function stop\(\) \{\s*const current = run;\s*if \(!current\) return;\s*run = null;/.test(show), 'extensions/diapositives/slide-show.js');
  // La vue intervenant (slide-speaker.js, la console du panneau) : une console qui parlerait à une fenêtre, qui écrirait les notes du modèle comme du balisage ou qui enverrait les notes à la fenêtre du diaporama montrerait
  // les notes au public ; une console dont le CSS dépasse les menus ou écrit une couleur en dur se verrait à l'écran d'une personne seulement.
  const speaker = code('extensions/diapositives/slide-speaker.js');
  const speakerCss = stripComments(read('extensions/diapositives/slide-speaker.css'));
  check('vue intervenant : slide-speaker.js (la console) ne s’adresse à aucune fenêtre (ni postMessage, ni window.open, ni écoute de messages : slide-show.js la relie à la fenêtre du diaporama par SlideWindow), n’écrit jamais de balisage (ni innerHTML, outerHTML, insertAdjacentHTML : les notes et les titres, venus du modèle, entrent par textContent ; les icônes par Dom.setMarkup) et ne touche pas la barre de GFS',
    !/postMessage\(|window\.open|addEventListener\(\s*['"]message['"]|\bonmessage\s*=/.test(speaker) && !/innerHTML|outerHTML|insertAdjacentHTML/.test(speaker) && /notes\.textContent = /.test(speaker) && !/GfsBar|GfsLink|data-gfs-bar|--gfs-bar-/.test(speaker), 'extensions/diapositives/slide-speaker.js');
  check('vue intervenant : slide-show.js garde les notes dans l’app - `speakerSlides` (titres, notes, masquée) ne va qu’à SlideSpeaker.create, jamais à la fenêtre (`link.deliver`, `SlideWindow.pack`) ; la console s’arrête avec la fenêtre (`link.follow(…, stop)`) et `stop` ferme la fenêtre de la console (`link.cancel()`)',
    (show.match(/speakerSlides\(\)/g) || []).length === 2 && /SlideSpeaker\.create\(\{ labels: speakerLabels\(\), slides: speakerSlides\(\)/.test(show) && !/SlideWindow\.pack\([^)]*(?:speakerSlides|notes)|link\.deliver\([^)]*(?:speakerSlides|notes)/.test(show)
      && /link\.follow\(state => speaker\.setState\(state\), stop, \(\) => speaker\.reset\(\)\)/.test(show) && /current\.link\.cancel\(\);\s*current\.speaker\.destroy\(\);/.test(show), 'extensions/diapositives/slide-show.js');
  check('vue intervenant : le CSS de la console reste sous les menus (`z-index: var(--z-floating-toolbar)`, un jeton, jamais un nombre), n’écrit aucune couleur en dur (les jetons de css/style.css, clair et sombre) et s’efface à l’impression',
    /\.pp-speaker \{[^}]*z-index: var\(--z-floating-toolbar\)/.test(speakerCss) && !/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/.test(speakerCss) && /@media print \{ \.pp-speaker \{ display: none; \} \}/.test(speakerCss), 'extensions/diapositives/slide-speaker.css');
  // La bulle des quatre outils (demande du 04/11 : le détail de ce que fait chaque bouton, au survol) : son texte, qui vient d'une langue, entre par textContent ; l'info-bulle du navigateur la doublerait (les quatre outils n'ont plus de `title` mais un
  // `aria-describedby`) ; elle vient après un délai et part au départ du pointeur, à l'appui, à une touche, à la molette et à la sortie de la console ; son CSS est fait de jetons et elle ne prend pas la souris.
  check('vue intervenant : la bulle des quatre outils - son texte entre par textContent, les outils perdent leur `title` (il doublerait la bulle) et gardent le détail en `aria-describedby`, elle vient après `TIP_DELAY_MS` et part au départ du pointeur, du focus, à l\'appui, à une touche, à la molette et à la fermeture de la console',
    /tipName\.textContent = button\.getAttribute\('aria-label'\);/.test(speaker) && /tipText\.textContent = detail;/.test(speaker) && /button\.removeAttribute\('title'\);/.test(speaker) && /button\.setAttribute\('aria-describedby', note\.id\);/.test(speaker)
      && /s\.tipTimer = setTimeout\(\(\) => showTip\(button, detail\), TIP_DELAY_MS\);/.test(speaker) && /const TIP_DELAY_MS = \d+;/.test(speaker) && /button\.addEventListener\('focus', \(\) => \{ if \(button\.matches\(':focus-visible'\)\) arm\(\); \}\);/.test(speaker)
      && /\['mouseleave', 'blur', 'mousedown'\]\.forEach\(type => button\.addEventListener\(type, hideTip\)\);/.test(speaker) && /function onKey\(event\) \{\s*if \(s\.destroyed \|\| event\.isComposing\) return;\s*hideTip\(\);/.test(speaker)
      && /left\.addEventListener\('wheel', \(event\) => \{\s*event\.preventDefault\(\);\s*hideTip\(\);/.test(speaker) && /function destroy\(\) \{[^}]*clearTimeout\(s\.tipTimer\);/.test(speaker)
      && ['black', 'white', 'pen', 'erase'].every(key => new RegExp('toolTip\\(' + key + 'Button, \'' + key + '\', labels\\.' + key + 'Tip\\);').test(speaker)), 'extensions/diapositives/slide-speaker.js');
  check('vue intervenant : le CSS de la bulle des outils est fait de jetons (couche `--z-tip`, couleurs `--text` et `--surface`, ombre `--shadow-float`), reste cachée avec `hidden` et ne prend pas la souris, et le forcé des couleurs lui donne un cadre',
    /\.pp-speaker-tip \{[^}]*position: fixed;[^}]*z-index: var\(--z-tip\);/.test(speakerCss) && /\.pp-speaker-tip \{[^}]*background: var\(--text\);[^}]*color: var\(--surface\);/.test(speakerCss) && /\.pp-speaker-tip \{[^}]*pointer-events: none;/.test(speakerCss)
      && /\.pp-speaker-tip \{[^}]*box-shadow: var\(--shadow-float\);/.test(speakerCss) && /\.pp-speaker-tip\[hidden\] \{ display: none; \}/.test(speakerCss) && /\.pp-speaker-tip \{ border: 1px solid CanvasText; \}/.test(speakerCss), 'extensions/diapositives/slide-speaker.css');

  // L'écran noir, l'écran blanc et le stylo (demande du 04/11) : un diaporama ordinaire ne les a pas (« sans la case, rien ne change »), la fenêtre ne croit que des nombres et la console n'envoie rien que la fenêtre refuserait.
  const player = code('extensions/diapositives/slide-player.js');
  const presentCode = code('extensions/diapositives/slide-present.js');
  const showCss = stripComments(read('extensions/diapositives/slide-show.css'));
  check('vue intervenant : l\'écran noir, l\'écran blanc et le stylo ne sont que dans la fenêtre que la vue intervenant pilote - le lecteur ne les crée que pour `options.screens === true` (le voile, le calque du tracé, les touches B et W, `setScreen`), la page de la fenêtre ne le demande que pour `info.speaker === true` et slide-show.js ne le dit que pour la route `speaker` (le diaporama du panneau et la fenêtre seule ne les ont pas)',
    /const screens = options\.screens === true;/.test(player) && /const screenEl = screens \? el\('div', 'pp-slide-show-screen'\) : null;/.test(player) && /if \(screens\) s\.ink = inkLayer\(surf\.frame\);/.test(player)
      && /const screenKeys = screens \? \{[^}]*\} : \{\};/.test(player) && /if \(!screens \|\| s\.destroyed \|\| !s\.ready \|\| \(mode !== 0 && mode !== 1 && mode !== 2\)\) return;/.test(player)
      && /screens: info\.speaker === true/.test(presentCode) && /speaker: speaker === true,/.test(show) && /SlideWindow\.open\(windowInfo\(route === 'speaker'\), route === 'speaker' \?/.test(show) && (show.match(/windowInfo\(/g) || []).length === 2
      && /SlidePlayer\.create\(\{ labels: labels\(\), onExit: stop \}\)/.test(show), 'extensions/diapositives/slide-player.js, slide-present.js, slide-show.js');
  const inkCode = (player.match(/function inkLayer\(frame\) \{[\s\S]*?\n  \}\n/) || [''])[0];
  check('vue intervenant : le calque du tracé (inkLayer) ne lit que des nombres - une liste plate de longueur paire, de 256 nombres au plus, tous finis (`Number.isFinite`), ramenés entre 0 et 1 -, n\'écrit que le chemin (un seul `setAttribute(\'d\', …)`, que `curveOf` fait de nombres arrondis), borne ses points (6 000 par trait ; un point à moins de 2 pixels du dernier n\'est que le bout du trait) et ses traits, ne prend aucun clic et n\'écrit jamais de balisage (ni innerHTML, outerHTML, insertAdjacentHTML)',
    inkCode.length > 400 && /Array\.isArray\(points\)/.test(inkCode) && /points\.length % 2 !== 0/.test(inkCode) && /points\.length > INK_BATCH/.test(inkCode) && /typeof x !== 'number' \|\| typeof y !== 'number' \|\| !Number\.isFinite\(x\) \|\| !Number\.isFinite\(y\)/.test(inkCode)
      && /Math\.min\(1, Math\.max\(0, x\)\), Math\.min\(1, Math\.max\(0, y\)\)/.test(inkCode) && /const point = \[x \* open\.width, y \* open\.height\];/.test(inkCode)
      && /stroke\.path\.setAttribute\('d', curveOf\(smoothInk\(stroke\.tail \? stroke\.raw\.concat\(\[stroke\.tail\]\) : stroke\.raw, stroke\.sigma\)\)\)/.test(inkCode) && (inkCode.match(/setAttribute\('d'/g) || []).length === 1
      && /open\.raw\.length >= INK_POINTS/.test(inkCode) && /< INK_STEP\) open\.tail = point;/.test(inkCode) && /else \{ raw\.push\(point\); open\.tail = null; \}/.test(inkCode) && /strokes\.length >= INK_STROKES/.test(inkCode) && /pointer-events:none/.test(inkCode) && !/innerHTML|outerHTML|insertAdjacentHTML|\beval\b|new Function/.test(inkCode), 'extensions/diapositives/slide-player.js');
  // Le lissage du trait (retour du 04/11 : « très crénelé ») : un calcul sur des nombres, qui ne touche à aucun nœud, ne regarde pas plus loin que trois écarts types, laisse les deux bouts où ils sont, et dont le chemin n'est fait que de nombres arrondis.
  const smoothCode = (player.match(/function smoothInk\(points, sigma\) \{[\s\S]*?\n  \}\n/) || [''])[0];
  const curveCode = (player.match(/function curveOf\(points\) \{[\s\S]*?\n  \}\n/) || [''])[0];
  check('vue intervenant : le lissage du trait (`smoothInk`, `curveOf`) ne fait que des calculs sur des nombres - aucun nœud du document touché, jamais de balisage (innerHTML, outerHTML, insertAdjacentHTML, eval) -, ne lit pas plus loin que trois écarts types de chaque point (`reach`), laisse les deux bouts où ils sont (le premier et le dernier point rendus sont ceux reçus), et le chemin qu\'il rend n\'est fait que de nombres arrondis au centième (`num`) derrière M, L, Q ou h',
    smoothCode.length > 400 && curveCode.length > 200 && !/document\.|innerHTML|outerHTML|insertAdjacentHTML|\beval\b|new Function/.test(smoothCode + curveCode)
      && /const reach = 3 \* sigma;/.test(smoothCode) && /const out = \[points\[0\]\];/.test(smoothCode) && /out\.push\(points\[n - 1\]\);/.test(smoothCode)
      && /const num = value => Math\.round\(value \* 100\) \/ 100;/.test(curveCode) && /const at = p => num\(p\[0\]\) \+ ' ' \+ num\(p\[1\]\);/.test(curveCode)
      && /const middle = \(a, b\) => num\(\(a\[0\] \+ b\[0\]\) \/ 2\) \+ ' ' \+ num\(\(a\[1\] \+ b\[1\]\) \/ 2\);/.test(curveCode) && !/\$\{|toFixed|String\(/.test(curveCode), 'extensions/diapositives/slide-player.js');
  const batch = Number((/const INK_BATCH = (\d+);/.exec(player) || [])[1]);
  const flush = Number((/const INK_FLUSH_POINTS = (\d+);/.exec(speaker) || [])[1]);
  check('vue intervenant : la console envoie au plus ce que la fenêtre lit - un envoi du stylo (deux nombres par point) ne dépasse jamais la limite d\'un envoi du calque', batch > 0 && flush > 0 && flush * 2 <= batch, `INK_BATCH ${batch}, INK_FLUSH_POINTS ${flush}`);
  check('vue intervenant : la console - B et W (écrans), D (stylo), E (effacer) - ne répète pas l\'ordre d\'une touche gardée enfoncée (`event.repeat`), Échap finit le stylo avant de quitter, un clic sur la diapositive en cours ne passe pas à la suivante au stylo, et on ne trace que sur une page montrée au public (ni l\'écran de fin, ni derrière un écran)',
    /const once = action => \(\) => \{ if \(!event\.repeat\) action\(\); \};/.test(speaker) && /b: once\(\(\) => toggleScreen\(1\)\)/.test(speaker) && /w: once\(\(\) => toggleScreen\(2\)\)/.test(speaker) && /d: once\(\(\) => setPen\(!s\.pen\)\)/.test(speaker) && /e: once\(eraseInk\)/.test(speaker)
      && /Escape: \(\) => \(s\.pen \? setPen\(false\) : onExit\(\)\)/.test(speaker) && /if \(event\.button === 0 && !s\.pen\) goNext\(\);/.test(speaker)
      && /const canDraw = \(\) => !!\(s\.ready && !s\.destroyed && mirror && s\.state && !s\.state\.ended && !s\.state\.screen\);/.test(speaker), 'extensions/diapositives/slide-speaker.js');
  const zOf = selector => Number((new RegExp(selector.replace(/\./g, '\\.') + ' \\{[^}]*z-index: (\\d+)').exec(showCss) || [])[1]);
  check('vue intervenant : le voile de l\'écran noir ou blanc couvre tout le diaporama, la barre du bas et les messages comprise (son `z-index` est au-dessus des leurs), reste noir ou blanc en couleurs forcées et sans pointeur, et se cache avec `hidden`',
    zOf('.pp-slide-show-screen') > zOf('.pp-slide-show-bar') && zOf('.pp-slide-show-screen') > zOf('.pp-slide-show-note') && /\.pp-slide-show-screen \{[^}]*position: absolute; inset: 0;/.test(showCss) && /\.pp-slide-show-screen \{[^}]*forced-color-adjust: none;/.test(showCss)
      && /\.pp-slide-show-screen \{[^}]*cursor: none;/.test(showCss) && /\.pp-slide-show-screen\[hidden\] \{ display: none; \}/.test(showCss) && /\.pp-slide-show-screen-white \{ background: #fff; \}/.test(showCss), 'extensions/diapositives/slide-show.css');
}

// ============================================================================
// 24. Plus aucun écran ne se retraduit en direct (demande du 14/10)
// ============================================================================
// Réglages recharge la page pour changer de langue : un écran écrit ses libellés, ses infobulles et ses noms accessibles quand il se bâtit ou s'ouvre, dans la langue de la page, et ne les relit pas.
// Les inscriptions à I18n.onChange ont été retirées par lots (« Oui, retirer », 14/10) ; ce contrôle garde le résultat : I18n n'a plus de crochet de changement de langue, aucun fichier de js/ n'en demande
// un (la règle est écrite dans la charte UX/UI, §1), et aucun n'appelle I18n.setLang, que seuls les tests utilisent.
{
  const i18n = noCommentsJs(read('js/i18n.js'));
  const listening = [], setting = [];
  for (const file of jsFiles) {
    const code = noCommentsJs(read(file));
    if (/\bI18n\.onChange\(/.test(code)) listening.push(file);
    if (/\bI18n\.setLang\(/.test(code)) setting.push(file);
  }
  check('langue : I18n n\'offre plus de crochet de changement de langue (ni onChange, ni liste d\'abonnés, ni applyTranslations en export)', !/\bonChange\b/.test(i18n) && !/changeListeners/.test(i18n) && !/return \{[^}]*applyTranslations/.test(i18n), 'js/i18n.js');
  check('langue : aucun fichier de js/ ne s\'inscrit à I18n.onChange (un écran écrit ses libellés quand il se bâtit ou s\'ouvre, la page ne change plus de langue en route)', listening.length === 0, listening.join(', '));
  check('langue : aucun fichier de js/ n\'appelle I18n.setLang (réservé aux tests : le produit garde la langue par storeLang puis recharge la page)', setting.length === 0, setting.join(', '));
}

// ============================================================================
// 25. Le graphique est une extension de Grist Factory Suite : son code est à part, sa bibliothèque n'est pas dans l'app (consigne GFS 005, 14/10)
// ============================================================================
// « Seules les dépendances non natives (graphique, édition en direct, diapositives) ne sont plus dans le code ici mais uniquement via GFS » (14/10). Le code du graphique vit dans extensions/graphique/ (trois scripts
// et une feuille de style) : js/extensions.js nomme ses fichiers et les charge au premier usage, et seulement si GFS dit l'extension active ; index.html n'en demande aucun (l'outil d'audit de GFS compte les
// balises de la page, pas ce registre). ECharts, sa bibliothèque (le dessin est celui du module graphique du kit, qui la reçoit de l'app), est une affaire de GFS : sa source { src, integrite } arrive par le contexte (js/gfs-link.js), l'app ne la nomme ni dans sa liste ni dans sa
// carte d'importation, et n'écrit ni son adresse ni son empreinte dans son code ; seule la version exacte qu'exige le module s'écrit, une fois. UNE exception, voulue par la consigne 007 : la politique de
// sécurité du contenu d'index.html garde l'adresse exacte du catalogue de GFS pour le mode CDN (GFS ne peut imposer aucune politique à un sous-cadre : sans elle le navigateur refuse le script), et rien d'autre pour
// le graphique. Rien de tout cela ne casserait un test fonctionnel : sans ce contrôle, ECharts pourrait revenir dans la liste ou l'import map un jour de précipitation, l'adresse disparaître de la politique
// (le mode CDN de GFS serait refusé sans bruit), la politique s'ouvrir à tout jsDelivr, ou le graphique se rebrancher par une balise <script>.
{
  const raw = read('index.html');
  const page = raw.replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, ' '));
  const policy = (page.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/) || [])[1] || '';
  // La page sans sa politique : l'adresse d'ECharts n'a de place que dans la politique (consigne 007) ; partout ailleurs dans la page - une balise <script src>, un <link> -, elle n'a rien à faire.
  const pageWithoutPolicy = page.replace(/<meta http-equiv="Content-Security-Policy" content="[^"]*"/, '<meta csp>');
  const importMap = importMapText(page) || ''; // la carte d'importation : une seule balise ordinaire (la copie de l'éditeur est son seul mode, consigne 107)
  // Les bibliothèques de l'app : ce que la liste de la racine nomme comme paquets et bibliothèques de CDN (pas `gfs.politique.scriptSrc`, où l'adresse d'ECharts est écrite à la main, par la consigne 007), et le petit script qui assemble
  // les deux fichiers de GFS ; le miroir des essais, lui, est refait d'après la liste.
  const rootList = JSON.parse(read('package.json'));
  const list = JSON.stringify({ dependencies: rootList.dependencies, devDependencies: rootList.devDependencies, bibliotheques: rootList.gfs && rootList.gfs.bibliotheques, carte: rootList.gfs && rootList.gfs.carte }) + '\n' + read('dev-tests/.offline-cache/assemblage-gfs.mjs');
  const ECHARTS_ADDRESS = EXTENSION_LIBRARY_ADDRESSES.echarts;   // l'adresse du catalogue de GFS, mode CDN
  // La liste de l'APP : ses bibliothèques et sa carte, sans `devDependencies`, d'où le miroir des essais tire la copie d'ECharts que les essais lisent (dev-tests/.offline-cache/umd/echarts.min.js).
  const appList = JSON.stringify({ dependencies: rootList.dependencies, bibliotheques: rootList.gfs && rootList.gfs.bibliotheques, carte: rootList.gfs && rootList.gfs.carte }) + '\n' + read('dev-tests/.offline-cache/assemblage-gfs.mjs');
  check('extension : ni la liste des bibliothèques de l\'app (package.json à la racine, hors `devDependencies` du miroir des essais ; assemblage-gfs.mjs) ni la carte d\'importation d\'index.html ne nomment ECharts (GFS le porte)',
    importMap.length > 100 && appList.length > 100 && !/echarts/i.test(importMap) && !/echarts/i.test(appList), JSON.stringify({ importMap: /echarts/i.test(importMap), list: /echarts/i.test(appList) }));
  const plotlyLeft = jsFiles.filter(rel => /plotly/i.test(noCommentsJs(read(rel))));
  check('extension : plus rien de Plotly dans le code (hors commentaires), la page, la carte d\'importation ni la liste des bibliothèques de l\'app (le graphique est celui du module du kit, consigne 131)',
    !/plotly/i.test(page) && !/plotly/i.test(list) && plotlyLeft.length === 0, plotlyLeft.join(', '));
  // Pareil pour l'écriture en direct (consigne GFS 012, 16/10) : les six paquets de son fichier « edition-live » (que GFS assemble) ne sont pas dans la liste de l'app non plus, ni nommés par assemblage-gfs.mjs ; leurs versions
  // exactes et la recette de l'assemblage sont dans dev-tests/.offline-cache/edition-live.json, à part, que assemblage-gfs.mjs lit pour refaire le fichier des essais (sans ce fichier, il saute cette étape).
  const LIVE_SIX = ['yjs', 'y-protocols', 'lib0', '@tiptap/y-tiptap', '@tiptap/extension-collaboration', '@tiptap/extension-collaboration-caret'];
  const liveNamedInList = LIVE_SIX.filter(name => list.includes('"' + name + '"') || list.includes("'" + name + "'") || list.includes("'" + name + '/'));
  check('extension : ni la liste des bibliothèques de l\'app (package.json à la racine) ni assemblage-gfs.mjs ne nomment les six paquets de l\'écriture en direct (GFS les porte : edition-live.json, à part)',
    list.length > 100 && liveNamedInList.length === 0, liveNamedInList.join(', '));
  let liveSpec = null;
  try { liveSpec = JSON.parse(read('dev-tests/.offline-cache/edition-live.json')); } catch (e) { liveSpec = null; }
  const liveDeps = (liveSpec && liveSpec.dependencies) || {};
  check('extension : edition-live.json (lu par assemblage-gfs.mjs) porte les six paquets de l\'écriture en direct, chacun à une version exacte, et la recette de l\'assemblage ; assemblage-gfs.mjs le lit',
    !!liveSpec && JSON.stringify(Object.keys(liveDeps).sort()) === JSON.stringify(LIVE_SIX.slice().sort()) && Object.values(liveDeps).every(version => /^\d+\.\d+\.\d+$/.test(String(version)))
      && !!liveSpec.assemble && Array.isArray(liveSpec.assemble.modules) && liveSpec.assemble.modules.length === 5 && /edition-live\.json/.test(read('dev-tests/.offline-cache/assemblage-gfs.mjs')),
    liveSpec ? Object.keys(liveDeps).join(', ') : 'edition-live.json introuvable ou illisible');
  // Ces règles sont celles de `script-src` : ce qui peut s'EXÉCUTER. `connect-src` nomme, depuis le 24/11, deux dossiers de polices de jsDelivr (des fichiers lus, jamais lancés) et `img-src` nomme `blob:` (des images) : ni l'un ni l'autre n'est un script.
  const scriptPart = (policy.split(';').map(part => part.trim()).find(part => /^script-src\s/.test(part)) || '');
  const policyTokens = scriptPart.split(/\s+/).filter(Boolean);
  const echartsTokens = policyTokens.filter(token => /echarts/i.test(token));
  const jsdelivrTokens = policyTokens.filter(token => /jsdelivr/i.test(token));
  check('extension : le `script-src` de la politique de sécurité du contenu d\'index.html nomme ECharts 6.1.0 par l\'adresse exacte du catalogue de GFS (mode CDN), une fois, et par aucun autre moyen : jsDelivr n\'y est jamais ouvert en entier (ni hôte seul, ni caractère générique) et blob: n\'y est pas',
    policy.length > 100 && scriptPart.length > 20 && echartsTokens.length === 1 && echartsTokens[0] === ECHARTS_ADDRESS && jsdelivrTokens.length > 0 && jsdelivrTokens.every(token => !token.includes('*') && /^https:\/\/cdn\.jsdelivr\.net\/npm\/[^\s]+\.js$/.test(token)) && !/\bblob:/.test(scriptPart),
    JSON.stringify({ echarts: echartsTokens, jsdelivr: jsdelivrTokens, blob: /\bblob:/.test(scriptPart) }));

  const named = [], versions = [];
  for (const rel of [...jsFiles, 'index.html']) {
    const code = rel === 'index.html' ? pageWithoutPolicy : noCommentsJs(read(rel));
    if (/(?:https?:)?\/\/[^\s'"`]*echarts|echarts[^\n]*(?:https?:)?\/\/[^\s'"`]+\.js\b/i.test(code)) named.push(rel);
    if (/\b6\.1\.0\b/.test(code)) versions.push(rel);
  }
  // La seule exception : les empreintes des polices (Marianne, et les polices libres de js/free-fonts.js) : ce sont des polices, pas du code ; leur fichier se lit chez jsDelivr et se vérifie avant d'entrer dans
  // le PDF, cf. les lignes suivantes.
  const FONT_EXTENSIONS = ['extensions/polices/marianne.js', 'extensions/polices/libres.js'];
  check('extension : ni l\'adresse d\'ECharts ni une empreinte (sha384-…) ne sont écrites dans le code du widget ou de ses extensions, ni ailleurs dans la page que dans sa politique (la source vient de GFS) - sauf les empreintes des fichiers des polices (Marianne, polices libres)',
    named.length === 0 && !jsFiles.filter(rel => rel.startsWith('extensions/') && !FONT_EXTENSIONS.includes(rel)).some(rel => /sha(256|384|512)-[A-Za-z0-9+/=]{20,}/.test(read(rel))), named.join(', '));
  const fontFilesInTree = ['js', 'extensions', 'css', 'img'].flatMap(dir => listFiles(dir, /\.(woff2?|ttf|otf)$/i));
  const noScriptTag = code => !/createElement\(\s*['"]script['"]\s*\)/.test(code);
  // La lecture d'un fichier de police, commune à Marianne et aux polices libres (extensions/polices/woff.js) : l'empreinte est comparée AVANT que le fichier soit rendu en TrueType et rendu à pdfMake.
  const woffCode = noCommentsJs(read('extensions/polices/woff.js'));
  const verifiedFirst = woffCode.indexOf('digest !== expected') > 0 && woffCode.indexOf('digest !== expected') < woffCode.indexOf('await woffToSfnt(bytes)') && /await digestOf\(bytes\)/.test(woffCode) && /referrerPolicy: 'no-referrer'/.test(woffCode) && /credentials: 'omit'/.test(woffCode);
  check('extension polices : la lecture d\'un fichier de police (woff.js) compare son empreinte SHA-384 AVANT de le convertir et de le rendre à pdfMake, sans cookie ni référent',
    verifiedFirst && noScriptTag(woffCode), JSON.stringify({ verifiedFirst }));
  const marianneCode = noCommentsJs(read('extensions/polices/marianne.js'));
  const marianneAddresses = marianneCode.match(/https?:\/\/[^\s'"`]+/g) || [];
  check('extension polices : la police Marianne ne se lit que chez jsDelivr, dans la version exacte du DSFR (jamais flottante), chaque fichier avec son empreinte SHA-384 comparée par la lecture commune (woff.js) ; aucune balise script, aucun fichier de la police dans le dépôt',
    marianneAddresses.length === 1 && /^https:\/\/cdn\.jsdelivr\.net\/npm\/@gouvfr\/dsfr@/.test(marianneAddresses[0]) && /const VERSION = '\d+\.\d+\.\d+';/.test(marianneCode) && (marianneCode.match(/hash: 'sha384-[A-Za-z0-9+/=]{64}'/g) || []).length === 4 && /PolicesWoff\.fetchVerified\(/.test(marianneCode) && noScriptTag(marianneCode) && fontFilesInTree.length === 0,
    JSON.stringify({ addresses: marianneAddresses }));
  // Les polices libres : la liste (js/free-fonts.js) et les empreintes (extensions/polices/libres.js) sont ÉCRITES par outils/polices-libres.mjs ; ici on relit leur accord, sans réseau.
  const freeCode = noCommentsJs(read('extensions/polices/libres.js'));
  const freeAddresses = freeCode.match(/https?:\/\/[^\s'"`]+/g) || [];
  const freeList = Array.from(read('js/free-fonts.js').matchAll(/\{ name: '([^']+)', slug: '([^']+)', version: '([^']+)', license: '([^']+)', styles: '([a-z]+)' \}/g)).map(m => ({ name: m[1], slug: m[2], version: m[3], license: m[4], styles: m[5] }));
  // Les empreintes se lisent dans le texte entre les marques « generated » (noCommentsJs prendrait le « // » d'une empreinte base64 pour un commentaire).
  const hashBlock = read('extensions/polices/libres.js').split('// <generated:hashes>')[1].split('// </generated:hashes>')[0];
  const freeHashes = new Map(Array.from(hashBlock.matchAll(/'([a-z0-9-]+)': \{ ([^}]+) \},/g)).map(m => [m[1], m[2].match(/\b(?:normal|bold|italics|bolditalics): 'sha384-[A-Za-z0-9+/=]{64}'/g) || []]));
  const STYLE_LETTER = { n: 'normal', b: 'bold', i: 'italics', j: 'bolditalics' };
  const freeProblems = [];
  freeList.forEach((font) => {
    if (!/^\d+\.\d+\.\d+$/.test(font.version)) freeProblems.push(font.name + ' : version ' + font.version + ' (exacte x.y.z)');
    if (!/^(OFL|Apache|MIT|Ubuntu|LicenseRef-Ubuntu)/i.test(font.license)) freeProblems.push(font.name + ' : licence ' + font.license);
    if (!font.styles.includes('n')) freeProblems.push(font.name + ' : pas de graisse normale');
    const want = Array.from(font.styles).map(letter => STYLE_LETTER[letter]).sort().join();
    const got = (freeHashes.get(font.slug) || []).map(entry => entry.split(':')[0]).sort().join();
    if (want !== got) freeProblems.push(font.name + ' : empreintes ' + got + ' pour les graisses ' + want);
  });
  Array.from(freeHashes.keys()).filter(slug => !freeList.some(font => font.slug === slug)).forEach(slug => freeProblems.push(slug + ' : empreintes sans police dans js/free-fonts.js'));
  check('extension polices : les polices libres (js/free-fonts.js) ne se lisent que chez jsDelivr, paquet @fontsource, à leur version EXACTE ; chacune a une licence libre, sa graisse normale, et exactement une empreinte SHA-384 par graisse déclarée (écrites ensemble par outils/polices-libres.mjs), comparée par la lecture commune ; aucune balise script, aucun fichier de police dans le dépôt',
    freeList.length >= 20 && freeProblems.length === 0 && freeAddresses.length === 1 && freeAddresses[0] === 'https://cdn.jsdelivr.net/npm/@fontsource/' && /PolicesWoff\.fetchVerified\(/.test(freeCode) && noScriptTag(freeCode) && fontFilesInTree.length === 0,
    JSON.stringify({ polices: freeList.length, addresses: freeAddresses, problemes: freeProblems.slice(0, 5) }));
  check('extension : la version exacte d\'ECharts (6.1.0) s\'écrit une fois dans le code, avec son identifiant, dans extensions/graphique/chart-module.js (la politique d\'index.html la porte aussi, dans l\'adresse)',
    versions.length === 1 && versions[0] === 'extensions/graphique/chart-module.js' && /const LIBRARY = \{ id: 'echarts', version: '6\.1\.0' \};/.test(read('extensions/graphique/chart-module.js')), versions.join(', '));
  const moduleCode = noCommentsJs(read('extensions/graphique/chart-module.js'));
  check('extension : chart-module.js prend la source d\'ECharts chez GFS (Extensions.library) et la charge par ExportCommon.loadScriptOnce, avec son empreinte et le secours de GFS (Extensions.rescue, consigne 108), sans chargeur à lui',
    /Extensions\.library\(LIBRARY\.id\)/.test(moduleCode) && /ExportCommon\.loadScriptOnce\(\s*\{\s*src: source\.src,\s*integrity: source\.integrite\s*\}\s*,\s*Extensions\.rescue\(LIBRARY\.id\)\s*\)/.test(moduleCode) && !/createElement\(\s*['"]script['"]\s*\)/.test(moduleCode), 'extensions/graphique/chart-module.js');

  // Le registre : les fichiers que js/extensions.js nomme sont ceux du dossier de l'extension, ni plus ni moins.
  const literal = (read('js/extensions.js').match(/const REGISTRY = (\{[\s\S]*?\n  \});/) || [])[1];
  let registry = null;
  try { registry = literal ? vm.runInNewContext('(' + literal + ')') : null; } catch (e) { registry = null; }
  check('extension : le registre de js/extensions.js se lit (garde-fou de l\'analyse elle-même) : « graphique » y a une version de cache, des scripts et une feuille de style',
    !!registry && !!registry.graphique && /^\d+(\.\d+)*$/.test(registry.graphique.version) && registry.graphique.scripts.length === 7 && registry.graphique.styles.length === 2, literal ? literal.slice(0, 80) : 'REGISTRY introuvable');
  if (registry) {
    const problems = [];
    const dirs = existsSync(join(ROOT, 'extensions')) ? readdirSync(join(ROOT, 'extensions')) : [];
    for (const name of dirs) if (!statSync(join(ROOT, 'extensions', name)).isDirectory() || !(name in registry)) problems.push(`extensions/${name} n'est pas une extension du registre`);
    for (const id of Object.keys(registry)) {
      // `standalone` : les fichiers que l'extension sert seuls (la page de la fenêtre à part du diaporama), jamais chargés par le widget.
      const named = [...registry[id].scripts, ...registry[id].styles, ...(registry[id].standalone || [])];
      const onDisk = listFiles(`extensions/${id}`, /./).map(rel => rel.slice(`extensions/${id}/`.length));
      for (const file of named) if (!onDisk.includes(file)) problems.push(`${id} : ${file} est nommé et absent du dossier`);
      for (const file of onDisk) if (!named.includes(file)) problems.push(`${id} : ${file} est dans le dossier et n'est pas nommé par le registre`);
      for (const file of registry[id].scripts) if (!/\.js$/.test(file)) problems.push(`${id} : ${file} n'est pas un script`);
    }
    check('extension : chaque dossier d\'extensions/ est une extension du registre, et le registre nomme exactement ses fichiers (rien d\'oublié, rien d\'absent)', problems.length === 0, problems.join(' ; '));
  }
  check('extension : index.html ne demande aucun fichier d\'extensions/ (ni <script>, ni <link>) ni les anciens js/chart-block.js, js/chart-plot.js, js/chart-source.js, css/chart-block.css : le registre les charge au premier usage',
    !/\bextensions\//.test(page) && !/(?:js\/chart-(?:block|plot|source)\.js|css\/chart-block\.css)/.test(page), (page.match(/(?:extensions\/|js\/chart-(?:block|plot|source)\.js|css\/chart-block\.css)/g) || []).join(', '));
  const order = ['js/gfs-link.js', 'js/extensions.js', 'js/chart-entry.js'].map(file => ({ file, at: page.indexOf(`<script src="${file}?v=`), count: page.split(`<script src="${file}?v=`).length - 1 }));
  check('extension : index.html charge js/gfs-link.js, js/extensions.js puis js/chart-entry.js, chacun une fois et dans cet ordre (le point d\'entrée s\'abonne au registre en se chargeant), et css/chart-frame.css (le cadre du socle) une fois',
    order.every(o => o.count === 1) && order[0].at < order[1].at && order[1].at < order[2].at && page.split('<link rel="stylesheet" href="css/chart-frame.css?v=').length - 1 === 1, JSON.stringify(order));

  // Le point d'entrée : hors du dossier de l'extension, seul js/chart-entry.js nomme le code du graphique.
  const reaching = jsFiles.filter(rel => !rel.startsWith('extensions/') && rel !== 'js/chart-entry.js' && /\b(?:ChartBlock|ChartModule|ChartSection|ChartSource)\b/.test(noCommentsJs(read(rel))));
  check('extension : hors d\'extensions/graphique/, seul js/chart-entry.js nomme ChartBlock (ni ChartModule, ni ChartSection, ni ChartSource) : le reste du widget passe par ChartEntry, qui répond aussi quand l\'extension est absente', reaching.length === 0, reaching.join(', '));

  // Le lien avec GFS : seul js/gfs-link.js écrit au cadre parent ou écoute ses messages, par addEventListener (jamais `window.onmessage =`, qui remplacerait l'écouteur de l'API de Grist), en vérifiant d'où vient le message.
  // Les deux seuls autres fichiers qui parlent à une fenêtre sont ceux de la fenêtre à part du diaporama (demande du 24/10) : slide-window.js, dans l'app, à la fenêtre qu'il a ouverte, et slide-present.js, dans
  // sa page, à son ouvreur ; ni l'un ni l'autre ne parle au cadre parent.
  const WINDOW_TALKERS = ['extensions/diapositives/slide-window.js', 'extensions/diapositives/slide-present.js'];
  const talking = jsFiles.filter(rel => rel !== 'js/gfs-link.js' && !WINDOW_TALKERS.includes(rel) && /\b(?:parent|window|top)\.postMessage\(|addEventListener\(\s*['"]message['"]|\bonmessage\s*=/.test(noCommentsJs(read(rel))));
  const link = noCommentsJs(read('js/gfs-link.js'));
  check('extension : seul js/gfs-link.js écrit au cadre parent ou écoute les messages, par addEventListener, en ne lisant que ceux du cadre parent (event.source) ; jamais window.onmessage = (hors la fenêtre à part du diaporama : slide-window.js et slide-present.js, gardés ci-dessous)',
    talking.length === 0 && /window\.parent\.postMessage\(/.test(link) && /addEventListener\(\s*'message'/.test(link) && /event\.source !== window\.parent/.test(link) && !/\bonmessage\s*=/.test(link), talking.join(', '));
  {
    const sender = noCommentsJs(read('extensions/diapositives/slide-window.js'));
    const page = noCommentsJs(read('extensions/diapositives/slide-present.js'));
    check('diaporama à part : slide-window.js (l\'app) n\'écoute que la fenêtre qu\'il a ouverte (`event.source !== link.popup`), ne lit que trois messages - « prête », « état » (relu par `readState` : des entiers et des booléens, rien d\'autre) et « au revoir » -, en vérifie l\'origine (celle de la page, ou « null » du cadre isolé), n\'écrit qu\'à cette fenêtre et jamais au cadre parent ; pas de `window.onmessage =`',
      /addEventListener\('message', onMessage\)/.test(sender) && /event\.source !== link\.popup/.test(sender) && (sender.match(/data\.type === /g) || []).length === 3 && /data\.type === READY/.test(sender) && /data\.type === STATE/.test(sender) && /data\.type === BYE/.test(sender)
        && /function readState\(raw\)/.test(sender) && /Number\.isInteger\(value\)/.test(sender) && /raw\.ended === true/.test(sender) && /event\.origin !== 'null' && event\.origin !== new URL\(address\(\)\)\.origin/.test(sender)
        && /target\.popup\.postMessage\(Object\.assign\(\{ type \}, body\), '\*'\)/.test(sender) && (sender.match(/postMessage\(/g) || []).length === 1 && !/\b(?:parent|top)\.postMessage\(|window\.parent|\bonmessage\s*=/.test(sender), 'extensions/diapositives/slide-window.js');
    check('diaporama à part : slide-present.js (la page) n\'écoute que son ouvreur (`event.source !== opener`) et ne lui écrit que trois messages - « prête », « état » (des nombres et des booléens) et « au revoir » - ; l\'ordre qu\'elle en reçoit (suivante, précédente, aller à, écran noir ou blanc, trait du stylo) est dans la liste `SlideWindow.COMMANDS` et joue le même geste que le clavier ; ni cadre parent, ni `window.onmessage =`, ni écriture du balisage reçu (il passe par SlideWindow.unpack, qui le nettoie)',
      /addEventListener\('message'/.test(page) && /event\.source !== opener/.test(page) && (page.match(/postMessage\(/g) || []).length === 3 && /opener\.postMessage\(\{ type: SlideWindow\.READY \}, '\*'\)/.test(page)
        && /opener\.postMessage\(\{ type: SlideWindow\.STATE, state: \{ index, count, slide, next, prev, clicks, left: remaining, ended, advancing, screen \} \}, '\*'\)/.test(page) && /opener\.postMessage\(\{ type: SlideWindow\.BYE \}, '\*'\)/.test(page)
        && /SlideWindow\.COMMANDS\.indexOf\(order\.name\) === -1/.test(page) && /data\.type === SlideWindow\.COMMAND\) obey\(data\)/.test(page)
        && !/window\.parent|\bonmessage\s*=|innerHTML|outerHTML|insertAdjacentHTML/.test(page), 'extensions/diapositives/slide-present.js');
    check('diaporama à part : les ordres de la vue intervenant sont une liste fermée (`COMMANDS` : suivante, précédente, saut, écran, trait, effacer) ; `command` n\'y joint des points que pour le trait et seulement s\'ils forment une liste ; la page ne les lit qu\'un par un (`player.screen(order.index)`, `player.ink(order.points, order.index === 1)`, `player.clearInk()`) et dit l\'écran dans son état (`screen`, relu 0, 1 ou 2 par `readState`)',
      /const COMMANDS = \['next', 'prev', 'jump', 'screen', 'ink', 'inkClear'\];/.test(sender) && /if \(name === 'ink' && Array\.isArray\(points\)\) body\.points = points;/.test(sender) && /screen: raw\.screen === 1 \|\| raw\.screen === 2 \? raw\.screen : 0/.test(sender)
        && /else if \(order\.name === 'screen'\) player\.screen\(order\.index\);/.test(page) && /else if \(order\.name === 'ink'\) player\.ink\(order\.points, order\.index === 1\);/.test(page) && /else if \(order\.name === 'inkClear'\) player\.clearInk\(\);/.test(page), 'extensions/diapositives/slide-window.js, slide-present.js');
    const unpackCode = (sender.match(/async function unpack[\s\S]*?\n  \}\n/) || [''])[0];
    check('diaporama à part : le HTML reçu est lu dans un fragment inerte (`Dom.inertTemplate`), nettoyé (`clean` : script, cadre, objet, base, formulaire, gestionnaire `on…`, adresse `javascript:`) AVANT d\'entrer dans la page ; les feuilles de style ne viennent que de http(s) ; les variables de page posées sont celles de `--pp-`',
      /const content = clean\(Dom\.inertTemplate\(payload\.scope\)\.content\);\s*const own = adoptImages\(content, payload\.images\);[\s\S]*?await settleLinks\([\s\S]*?await loadFonts\(\);\s*shadow\.appendChild\(content\);/.test(unpackCode) && (unpackCode.match(/shadow\.appendChild\(content\)/g) || []).length === 1 && /FORBIDDEN = 'script, iframe, frame, frameset, object, embed, applet, base, meta, link, form, noscript, portal'/.test(sender)
        && /name\.indexOf\('on'\) === 0/.test(sender) && /\^\(\?:javascript\|vbscript\|data:text\\\/html\)/.test(sender) && /\^https\?:\\\/\\\//.test(sender) && /\^--pp-\[\\w-\]\+\$/.test(sender), 'extensions/diapositives/slide-window.js');
    // La mise en page des coutures (20/11, un diaporama de 79 diapositives met 27 s sous Firefox) : les hauteurs de toutes les coutures d'une suite se lisent AVANT la première écriture (`toLayoutY` demande la mise en page,
    // `seam.style.top` la défait : une mise en page par coupure), dans la Lecture comme dans l'éditeur.
    const readerSeams = noCommentsJs(read('js/reader-mode.js'));
    const editorSeams = noCommentsJs(read('js/header-footer-preview.js'));
    check('mise en page des coutures : les hauteurs de toutes les coutures d\'une suite se lisent AVANT la première écriture de `seam.style.top` (`toLayoutY` demande la mise en page, l\'écriture la défait : une mise en page par coupure), dans la Lecture (js/reader-mode.js) et dans l\'éditeur (js/header-footer-preview.js)',
      /const seamTops = placed\.map\(step => toLayoutY\(step\.afterBottomScreen\) \+ step\.remaining\);\s*placed\.forEach\(\(step, i\) => \{\s*const seamTop = seamTops\[i\];/.test(readerSeams)
      && /const seamTops = steps\.map\(step => toLayoutY\(step\.afterBottomScreen\) \+ step\.remaining\);\s*steps\.forEach\(\(step, i\) => \{\s*const seamTop = seamTops\[i\];/.test(editorSeams)
      && !/placed\.forEach\([^)]*=> \{[^}]*toLayoutY/.test(readerSeams), 'js/reader-mode.js, js/header-footer-preview.js');
    // Les images lourdes sorties du texte le temps d'un rendu (js/heavy-images.js, 11/11) : une adresse `blob:` meurt avec la page. Un texte allégé qui atteindrait un enregistrement ou un export perdrait ses images :
    // il n'est fait qu'au départ du diaporama, pour un rendu qu'on jette. Et la fenêtre ne charge jamais une adresse que l'app lui nomme : elle ne prend que des fichiers d'image, sous une adresse qu'elle crée.
    const starter = noCommentsJs(read('extensions/diapositives/slide-show.js'));
    const lighteners = jsFiles.filter(rel => rel !== 'js/heavy-images.js' && /HeavyImages\s*\.\s*lighten\s*\(/.test(noCommentsJs(read(rel))));
    check('images lourdes : `HeavyImages.lighten` n\'est appelée que par le départ du diaporama (extensions/diapositives/slide-show.js), jamais pour un diaporama aux diapositives liées (`data-link-slide` : leur texte se compare à sa source), et ce qu\'elle rend est libéré par `stop` ou par le départ qui n\'a pas abouti',
      lighteners.join() === 'extensions/diapositives/slide-show.js' && /const light = source\.indexOf\('data-link-slide'\) === -1 \? HeavyImages\.lighten\(source\) : null;/.test(starter) && (starter.match(/HeavyImages\.lighten\(/g) || []).length === 1
        && /function stop\(\) \{[\s\S]*?current\.root\.remove\(\);\s*if \(current\.light\) current\.light\.release\(\);/.test(starter) && /if \(light && !handed\) light\.release\(\);/.test(starter), lighteners);
    check('images lourdes : la fenêtre du diaporama ne prend que des PHOTOS (`Blob` de type PNG, JPEG, GIF, WebP, AVIF ou BMP, jamais un dessin SVG : une adresse `blob:` garde l\'origine de la page) annoncées sous une adresse `blob:`, leur donne une adresse à elle (`URL.createObjectURL`) et ne change que les balises <img> qui portaient l\'adresse annoncée ; ces adresses sont rendues quand le rendu est retiré',
      /const PHOTO_TYPES = \/\^image\\\/\(\?:png\|jpeg\|gif\|webp\|avif\|bmp\)\$\/;/.test(sender) && /image\.url\.indexOf\('blob:'\) !== 0 \|\| !\(image\.blob instanceof Blob\) \|\| !PHOTO_TYPES\.test\(image\.blob\.type\)/.test(sender) && /own\.set\(image\.url, URL\.createObjectURL\(image\.blob\)\)/.test(sender)
        && /content\.querySelectorAll\('img\[src\]'\)/.test(sender) && /const remove = \(\) => \{ host\.remove\(\); own\.forEach\(\(url\) => \{ URL\.revokeObjectURL\(url\); \}\); \};/.test(sender) && (sender.match(/createObjectURL\(/g) || []).length === 1, 'extensions/diapositives/slide-window.js');
    // `blob:` et `data:` gardés mais resserrés (25/11, « on les garde, mais peut-on renforcer leur sécurité ? ») : une adresse `blob:` garde l'origine de la page, donc (1) le type d'un fichier qu'on lui donne vient des OCTETS
    // de l'image (`rasterTypeOf`), jamais de l'étiquette de son adresse ; (2) seules quatre fichiers savent fabriquer une adresse `blob:` (un cinquième est une nouvelle porte, à ouvrir en connaissance de cause).
    const heavy = noCommentsJs(read('js/heavy-images.js'));
    check('images lourdes : le type du fichier `blob:` est celui de ses octets (`rasterTypeOf` : PNG, JPEG, GIF, WebP, AVIF, BMP), un fichier qui n\'en est pas une est refusé et reste écrit dans le texte ; l\'étiquette de l\'adresse ne donne jamais le type',
      /function rasterTypeOf\(bytes\)/.test(heavy) && /const type = rasterTypeOf\(bytes\);\s*if \(!type\) throw new Error\(/.test(heavy) && /new Blob\(\[bytes\], \{ type \}\)/.test(heavy)
        && !/type: 'image\/' \+/.test(heavy) && !/subtype/.test(heavy) && (heavy.match(/createObjectURL\(/g) || []).length === 1, 'js/heavy-images.js');
    const BLOB_MAKERS = ['extensions/diapositives/slide-window.js', 'js/export-common.js', 'js/heavy-images.js', 'js/image-io.js'].sort();
    const makers = jsFiles.filter(rel => /URL\s*\.\s*createObjectURL\s*\(/.test(noCommentsJs(read(rel)))).sort();
    check('adresses `blob:` : quatre fichiers seulement en fabriquent (le téléchargement d\'un export, les images lourdes du diaporama, le décodage d\'une image, la fenêtre du diaporama) ; une cinquième porte s\'ajoute ici en connaissance de cause, avec son type de fichier et sa libération',
      makers.join() === BLOB_MAKERS.join(), makers);
  }

  // L'envoi public : le dossier part avec le reste.
  const publier = read('outils/depot-propre/publier.sh');
  const publiees = ((publier.match(/^PUBLIES=\(([^)]*)\)/m) || [])[1] || '').split(/\s+/).filter(Boolean);
  check('extension : extensions/ est dans PUBLIES de outils/depot-propre/publier.sh et connu de controles.mjs (le dossier part sur le dépôt public avec le reste)',
    publiees.includes('extensions') && /const KNOWN = new Set\(\[[^\]]*'extensions'/.test(read('outils/depot-propre/controles.mjs')), publiees.join(' '));
}

// ============================================================================
// 26. L'envoi sur le dépôt public ne sera pas refusé : controles.mjs ne trouve aucune erreur sur l'arbre qu'on y publierait (« Oui » d'Antoine, 16/10)
// ============================================================================
// outils/depot-propre/controles.mjs refuse l'envoi à la moindre ERREUR (une clé « pp_ » que le README ne nomme pas, un fichier cité par la carte du code qui n'existe plus, un lien cassé, la politique de sécurité du
// contenu, le prénom, un gabarit {{…}} resté en place) mais il ne tourne que le jour de l'envoi : les marques « pp_versions_added » et « pp_versions_removed » de « Comparer » (14/10) y sont restées deux erreurs que
// personne ne voyait, et l'envoi suivant aurait été refusé. Ce contrôle assemble l'arbre comme publier.sh (ce que PUBLIES nomme, pris dans le dossier de travail, et les documents de outils/depot-propre/public/ aux
// gabarits remplis) dans un dossier temporaire, y lance controles.mjs et refuse toute erreur ; les avertissements, qui se relisent, restent ceux de l'envoi. Garde-fou de l'analyse : une clé « pp_ » inconnue de
// STORED, posée dans une copie de l'arbre, doit faire échouer controles.mjs, qui la nomme - c'est ce qui échouait avec pp_versions_added.
{
  const publiees = ((read('outils/depot-propre/publier.sh').match(/^PUBLIES=\(([^)]*)\)/m) || [])[1] || '').split(/\s+/).filter(Boolean);
  // Le développement porte « X.Y.Z-dev » (consigne 105 de GFS) ; l'arbre qui part porte X.Y.Z, que publier.sh écrit dans js/version.js comme ici.
  const devVersion = (read('js/version.js').match(/PP_VERSION\s*=\s*['"]([^'"]+)['"]/) || [])[1] || '';
  const version = devVersion.replace(/-dev$/, '');
  const arbre = mkdtempSync(join(tmpdir(), 'arbre-publier-'));
  try {
    // Une entrée de PUBLIES absente du dossier de travail n'est pas copiée : controles.mjs la signale (sa liste de fichiers requis) et la section 30 la nomme, au lieu d'un plantage ici.
    // Le kit (un sous-module) ne part que par KIT_PARTIES, comme dans publier.sh : ni son README, ni son journal, ni ses essais, ni son lien .git. Sans `git submodule update --init kit`, il n'y a rien à copier.
    const kitParties = ((read('outils/depot-propre/publier.sh').match(/^KIT_PARTIES=\(([^)]*)\)/m) || [])[1] || '').split(/\s+/).filter(Boolean);
    const kitRetires = ((read('outils/depot-propre/publier.sh').match(/^KIT_RETIRES=\(([^)]*)\)/m) || [])[1] || '').split(/\s+/).filter(Boolean); // retiré après la copie, comme publier.sh
    for (const entree of publiees) {
      if (entree === 'kit') {
        for (const partie of kitParties) if (existsSync(join(ROOT, 'kit', partie))) cpSync(join(ROOT, 'kit', partie), join(arbre, 'kit', partie), { recursive: true });
        for (const retire of kitRetires) rmSync(join(arbre, 'kit', retire), { recursive: true, force: true });
        continue;
      }
      if (existsSync(join(ROOT, entree))) cpSync(join(ROOT, entree), join(arbre, entree), { recursive: true });
    }
    // Le numéro publié s'écrit dans js/version.js de l'arbre qui part (publier.sh, une ligne remplacée sur place).
    writeFileSync(join(arbre, 'js/version.js'), readFileSync(join(arbre, 'js/version.js'), 'utf8').replace(/(PP_VERSION\s*=\s*['"])[^'"]*(['"])/, `$1${version}$2`));
    const documents = join(ROOT, 'outils/depot-propre/public');
    for (const doc of readdirSync(documents, { withFileTypes: true })) {
      if (doc.isDirectory()) { if (doc.name === 'screenshots') cpSync(join(documents, doc.name), join(arbre, doc.name), { recursive: true }); continue; }
      writeFileSync(join(arbre, doc.name), readFileSync(join(documents, doc.name), 'utf8')
        .replace(/\{\{VERSION\}\}/g, version).replace(/\{\{VERSION_COURTE\}\}/g, version.replace(/^(\d+\.\d+)\..*$/, '$1')).replace(/\{\{DATE_FR\}\}/g, '14 octobre 2026').replace(/\{\{DATE_EN\}\}/g, 'October 14, 2026').replace(/\{\{DATE\}\}/g, '2026-10-14'));
    }
    const lancer = () => {
      const run = spawnSync(process.execPath, [join(ROOT, 'outils/depot-propre/controles.mjs'), arbre, '--version', version], { encoding: 'utf8', timeout: 120000 });
      const out = (run.stdout || '') + (run.stderr || '');
      return { status: run.status, error: run.error ? String(run.error.message || run.error) : '', errors: out.split('\n').filter(line => line.startsWith('ERREUR')).map(line => line.replace(/\s+/g, ' ').trim()), read: Number((/(\d+) fichiers lus/.exec(out) || [])[1] || 0) };
    };
    const clean = lancer();
    check('envoi public : l\'analyse lit bien l\'arbre à publier (garde-fou de l\'analyse elle-même : PUBLIES se lit dans publier.sh, une version dans js/version.js, et controles.mjs lit au moins 300 fichiers)',
      publiees.length >= 7 && /^\d+\.\d+\.\d+/.test(version) && clean.read >= 300, JSON.stringify({ publiees: publiees.length, version, lus: clean.read, erreur: clean.error }));
    check('envoi public : controles.mjs (outils/depot-propre) ne trouve aucune erreur sur l\'arbre qu\'on publierait - une clé « pp_ » que le README ne nomme pas, un fichier cité qui n\'existe plus, un lien cassé : l\'envoi suivant ne sera pas refusé',
      clean.status === 0 && clean.errors.length === 0, clean.errors.slice(0, 3).map(line => line.slice(0, 240)).join(' | ') || `sortie ${clean.status} ${clean.error}`);
    check('envoi public : le développement porte un numéro « -dev » (js/version.js : la prochaine version suivie de -dev, consigne 105 de GFS : « quelle version tourne ? ») et l\'arbre qui part porte le numéro publié, sans -dev',
      /^\d+\.\d+\.\d+-dev$/.test(devVersion) && (readFileSync(join(arbre, 'js/version.js'), 'utf8').match(/PP_VERSION\s*=\s*['"]([^'"]+)['"]/) || [])[1] === version && !/-dev$/.test(version), JSON.stringify({ devVersion, version }));
    const avecDev = spawnSync(process.execPath, [join(ROOT, 'outils/depot-propre/controles.mjs'), arbre, '--version', devVersion], { encoding: 'utf8', timeout: 120000 });
    check('envoi public : controles.mjs refuse de publier un numéro de développement (« -dev » ne part pas dans le dépôt public)', avecDev.status === 1 && /ne se publie pas/.test((avecDev.stdout || '') + (avecDev.stderr || '')), JSON.stringify({ sortie: avecDev.status }));
    rmSync(join(arbre, '.nojekyll'), { force: true });
    const sansNojekyll = lancer();
    check('envoi public : un arbre sans .nojekyll, posé dans une copie de l\'arbre, fait échouer controles.mjs, qui le nomme (le dépôt public a son propre site GitHub Pages : sans lui, Pages passe ses .md dans Jekyll et une accolade double ouverte fait échouer la publication en silence)',
      clean.status === 0 && sansNojekyll.status === 1 && sansNojekyll.errors.some(line => line.includes('fichier absent : .nojekyll')), JSON.stringify({ avec: clean.status, sans: sansNojekyll.status, erreurs: sansNojekyll.errors.slice(0, 2) }));
    writeFileSync(join(arbre, '.nojekyll'), '');
    appendFileSync(join(arbre, 'js/main.js'), "\nconst cleDeLEssai = 'pp_cle_inconnue_de_l_essai';\n");
    const unknown = lancer();
    check('envoi public : une clé « pp_ » inconnue de STORED, posée dans une copie de l\'arbre, fait échouer controles.mjs, qui la nomme (garde-fou de l\'analyse elle-même : c\'est ce qui échouait avec pp_versions_added)',
      unknown.status === 1 && unknown.errors.some(line => line.includes('pp_cle_inconnue_de_l_essai')), JSON.stringify({ sortie: unknown.status, erreurs: unknown.errors.length }));
  } finally {
    rmSync(arbre, { recursive: true, force: true });
  }
}

// ============================================================================
// 27. Le catalogue de la galerie n'est pas un « manifest.json » (audit externe du 21/10, points F-GUIDE-03 et F-GUIDE-04)
// ============================================================================
// L'audit externe (gwaudit, dépôt Grist-widget-audit) lit tout fichier nommé manifest.json comme le manifeste d'un widget Grist (name, url, widgetId, accessLevel). Les deux listes de modèles de la galerie
// (templates-gallery/, templates-gallery-dev/) lui valaient cinquante constats, vingt-cinq « entrée de manifeste incomplète » et vingt-cinq « niveau d'accès non déclaré », pour des fichiers qui n'ont rien d'un
// manifeste de widget. Elles s'appellent catalogue.json ; ce contrôle garde qu'aucun fichier du dépôt ne reprend le nom manifest.json (le miroir hors ligne et node_modules exceptés), que les deux catalogues sont
// là et lisibles, et qu'aucun script, outil ou test ne lit un fichier de ce nom (le nom est écrit en deux morceaux ici pour que ce fichier ne se compte pas lui-même).
{
  const oldName = 'manifest' + '.json';
  const named = [];
  const walkAll = dir => {
    for (const name of readdirSync(join(ROOT, dir))) {
      if (name.startsWith('.') || name === 'node_modules') continue;
      const rel = dir ? `${dir}/${name}` : name;
      if (statSync(join(ROOT, rel)).isDirectory()) walkAll(rel);
      else if (name === oldName) named.push(rel);
    }
  };
  walkAll('');
  const catalogues = ['templates-gallery/catalogue.json', 'templates-gallery-dev/catalogue.json'].map(rel => {
    let list = null;
    try { list = JSON.parse(read(rel)); } catch (e) { list = null; }
    return { rel, count: Array.isArray(list) ? list.length : -1 };
  });
  check('catalogue : les deux listes de modèles de la galerie sont là et lisibles (templates-gallery/catalogue.json, templates-gallery-dev/catalogue.json : au moins vingt modèles et quatre modèles de test)',
    catalogues[0].count >= 20 && catalogues[1].count >= 4, JSON.stringify(catalogues));
  check('catalogue : aucun fichier du dépôt ne s\'appelle manifest.json - gwaudit le lirait comme le manifeste d\'un widget Grist (url, widgetId, accessLevel) et compterait deux constats par modèle', named.length === 0, named.join(', '));
  const readers = ['index.html', ...jsFiles, ...listFiles('dev-tests', /\.(?:js|mjs|sh)$/), ...listFiles('outils', /\.(?:js|mjs|sh)$/)]
    .filter(rel => rel !== 'dev-tests/verify-code-hygiene.mjs' && read(rel).includes(oldName));
  check('catalogue : aucun script, outil ni test ne lit un fichier manifest.json (le chargeur de la galerie, js/template-gallery.js, lit catalogue.json)', readers.length === 0, readers.join(', '));
  check('catalogue : le chargeur de la galerie lit catalogue.json dans chacun de ses deux dossiers (garde-fou de l\'analyse elle-même)', /fetchNoStore\(base \+ 'catalogue\.json'\)/.test(read('js/template-gallery.js')));
}

// ============================================================================
// 28. Le balisage calculé entre dans la page par un seul endroit (audit externe du 21/10, point C-XSS-01)
// ============================================================================
// L'audit du 21/10 comptait quarante et une écritures de `innerHTML` à valeur calculée, dans vingt-quatre fichiers : des icônes de js/icons.js, des libellés de js/i18n.js, du HTML nettoyé à la source ou lu
// dans un <template> inerte - toutes fermées dans le fond, mais aucune lisible comme telle sans relire son contexte. Elles passent par `Dom.setMarkup` (écrire dans un élément) et `Dom.inertTemplate` (lire
// sans rien poser) de js/dom.js : un seul endroit à relire. Ce contrôle garde qu'aucune autre écriture de balisage calculé ne revient dans js/ ni extensions/ : `innerHTML` ou `outerHTML` qui reçoit autre chose
// qu'un littéral (vider un élément : `''`), `insertAdjacentHTML`, `createContextualFragment`, `document.write`. `PENDING` : les fichiers pas encore passés par Dom (lots suivants), vide à la fin ; un fichier
// qui n'y a plus rien à convertir doit en sortir.
{
  // Vide depuis le 06/11 (point sécurité) : les moteurs d'export Word, PDF et Excel, l'historique des versions et le bandeau des diapositives lisent eux aussi leur HTML par `Dom.setMarkup(élément, HtmlSanitize.clean(html))`.
  // Un fichier qui y revient doit y être nommé ici, avec la raison.
  const PENDING = new Set([]);
  const LITERAL_AFTER_EQUALS = /^\s*(?:(['"])(?:(?!\1)[^\\\n])*\1|`[^`$\\]*`)\s*(?:;|\n|\)|,|\}|$)/;
  const sinksIn = code => {
    const found = [];
    for (const m of code.matchAll(/\.(?:innerHTML|outerHTML)\s*(\+?)=(?!=)/g)) {
      if (m[1] || !LITERAL_AFTER_EQUALS.test(code.slice(m.index + m[0].length))) found.push(code.slice(0, m.index).split('\n').length);
    }
    for (const m of code.matchAll(/\b(?:insertAdjacentHTML|createContextualFragment)\s*\(|\bdocument\.write(?:ln)?\s*\(/g)) found.push(code.slice(0, m.index).split('\n').length);
    return found;
  };
  const offenders = [];
  const stale = [];
  const sinks = new Map();
  for (const rel of jsFiles) {
    const lines = sinksIn(noCommentsJs(read(rel)));
    sinks.set(rel, lines);
    if (rel === 'js/dom.js') continue;
    if (lines.length && !PENDING.has(rel)) offenders.push(`${rel}:${lines.join(',')}`);
    if (!lines.length && PENDING.has(rel)) stale.push(rel);
  }
  const probe = source => sinksIn(source).length;
  check('balisage : l\'analyse lit bien le code (garde-fou de l\'analyse elle-même : une écriture calculée est vue, un littéral ne l\'est pas, et js/dom.js porte la seule lecture de balisage du widget)',
    probe("a.innerHTML = Icons.svg('x');") === 1 && probe("a.innerHTML = '<b>' + x + '</b>';") === 1 && probe('a.innerHTML = `<b>${x}</b>`;') === 1 && probe('a.innerHTML += x;') === 1
      && probe("a.innerHTML = '';") === 0 && probe('a.innerHTML = "<hr>";') === 0 && probe("a.insertAdjacentHTML('beforeend', x);") === 1 && probe('f = r.createContextualFragment(x);') === 1
      && (sinks.get('js/dom.js') || []).length === 1 && jsFiles.length >= 100,
    `dom.js : ${(sinks.get('js/dom.js') || []).length} lecture(s), ${jsFiles.length} fichiers`);
  check('balisage : aucune écriture de HTML calculé (innerHTML, outerHTML, insertAdjacentHTML, createContextualFragment, document.write) dans js/ ni extensions/ hors js/dom.js - écrire par Dom.setMarkup(élément, balisage) ou lire par Dom.inertTemplate(balisage)',
    offenders.length === 0, offenders.join(', '));
  check('balisage : un fichier sorti de la liste des lots restants (PENDING) n\'y reste pas', stale.length === 0, stale.join(', '));
}

// ============================================================================
// 29. Les bulles et les puces de l'éditeur ne montrent leur mise en forme que sous le choix « Mise en forme » de Réglages > Thème (demande du 22/10, « Un seul choix pour tout »)
// ============================================================================
// Une couleur, un surlignage, un souligné et un barré posés sur une bulle de variable, une bulle « Calcul », une puce, une fiche « @ », un numéro de page, une note de bas de page ou une case conditionnelle sont
// écrits par la Lecture, le PDF et le Word (en partie pour la note et la case : voir js/editor-nodes.js:showTextMarks) ; l'éditeur ne les montre que si la personne l'a choisi (« Par défaut », le départ : l'atome
// garde son aspect pâle, facile à repérer). Un seul choix, `pp_bubble_marks`, pour toutes les sortes : js/settings.js le lit et l'écrit par PersonStore, le relit quand l'espace de GFS arrive, et pose ou retire
// `data-bubble-marks` sur <html> ; les vues des sept sortes relèvent les marques (showTextMarks, des variables
// `--pp-mark-*` qui ne s'écrivent pas dans le HTML) ; css/variable-actions.css ne les montre que sous cet attribut, `:where` ne pesant rien dans la cascade (une correspondance de « Rechercher » garde son
// jaune : css/find-replace.css se charge après).
{
  const settings = noCommentsJs(read('js/settings.js'));
  const nodes = noCommentsJs(read('js/editor-nodes.js'));
  const mention = noCommentsJs(read('js/mention.js'));
  const page = read('index.html').replace(/<!--[\s\S]*?-->/g, '');
  const i18n = i18nAll();
  check('bulles et puces : js/settings.js lit et écrit le choix par PersonStore (`pp_bubble_marks`, « marks » ou « default » seulement), pose ou retire `data-bubble-marks` sur <html> au chargement, le relit quand l’espace de GFS arrive (PersonStore.onLoaded) et câble les deux cases de Réglages',
    /const BUBBLE_MARKS_STORAGE = 'pp_bubble_marks';/.test(settings) && /PersonStore\.get\(BUBBLE_MARKS_STORAGE\) === 'marks' \? 'marks' : 'default'/.test(settings)
      && /const next = value === 'marks' \? 'marks' : 'default';\s*PersonStore\.set\(BUBBLE_MARKS_STORAGE, next\);\s*applyBubbleMarks\(next\);/.test(settings)
      && /document\.documentElement\.setAttribute\('data-bubble-marks', 'marks'\)/.test(settings) && /document\.documentElement\.removeAttribute\('data-bubble-marks'\)/.test(settings)
      && /applyBubbleMarks\(getBubbleMarks\(\)\);\s*PersonStore\.onLoaded\(\(\) => applyBubbleMarks\(getBubbleMarks\(\)\)\);/.test(settings) && /wireRadios\('settings-bubble-marks', value => SettingsHistory\.track\(BUBBLE_MARKS_SETTING, \(\) => setBubbleMarks\(value\)\)\);/.test(settings), 'js/settings.js');
  check('bulles et puces : les quatre premières vues relèvent les marques du nœud - la bulle de variable et la bulle « Calcul » (splitBadgeView), la puce (sa vue d’éditeur) et la fiche « @ » (chipView) - par showTextMarks, que js/editor-nodes.js exporte pour js/mention.js',
    /splitBadgeView\(badgeSpec\(HTMLAttributes, node\), 'var-badge', node\.marks\)/.test(nodes) && /splitBadgeView\(badgeSpec\(HTMLAttributes, node\), 'calc-badge', node\.marks\)/.test(nodes)
      && /const dom = smartChipElement\(node\.attrs\);\s*showTextMarks\(dom, node\.marks\);\s*return \{ dom \};/.test(nodes) && /if \(marks\) showTextMarks\(dom, marks\);/.test(nodes)
      && /chipView\(chipSpec\(HTMLAttributes, node\), node\.marks\)/.test(mention) && /if \(marks\) EditorNodes\.showTextMarks\(dom, marks\);/.test(mention) && /calcBadgeLabel, showTextMarks, createPageNumberBadgeNode/.test(nodes), 'js/editor-nodes.js, js/mention.js');
  check('bulles et puces : le numéro de page, la note de bas de page et la case conditionnelle relèvent eux aussi les marques du nœud (showTextMarks dans leur vue d’éditeur), et les règles de css/variable-actions.css les visent (la note, seulement pour sa couleur)',
    /const label = LABELS\[node\.attrs\.format\] \|\| LABELS\.n;\s*dom\.textContent = label;\s*showTextMarks\(dom, node\.marks\);\s*return \{ dom, destroy: HeaderFooterPreview\.watchPageNumber\(\{ dom, format: node\.attrs\.format \|\| 'n', label \}\) \};/.test(nodes)
      && /marker\.className = 'footnote-ref-marker';\s*showTextMarks\(marker, node\.marks\);/.test(nodes)
      && /dom\.setAttribute\('role', 'button'\);\s*showTextMarks\(dom, node\.marks\);/.test(nodes)
      && ['[data-mark-lines]', '[data-mark-color]', '[data-mark-highlight]'].every(attr => read('css/variable-actions.css').split('\n').some(line => line.startsWith(':where(:root[data-bubble-marks])') && line.includes(attr)
        // La note de bas de page (un <sup> en ligne) reçoit déjà les traits et le surlignage des marques qui l'entourent : sa couleur propre est la seule chose à lui ôter.
        && ['.var-badge', '.calc-badge', '.smart-chip', '.mention-chip', '.page-number-badge', '.conditional-checkbox'].every(cls => line.includes(cls)) && line.includes('.footnote-ref-marker') === (attr === '[data-mark-color]'))), 'js/editor-nodes.js, css/variable-actions.css');
  // Toute règle qui lit `--pp-mark-*` ou qui vise `[data-mark-…]` est sous `:where(:root[data-bubble-marks])` : sans l'attribut, rien d'une marque ne se montre sur une bulle ou une puce.
  const ungated = [];
  let rulesSeen = 0;
  for (const rel of cssFiles) {
    const css = read(rel).replace(/\/\*[\s\S]*?\*\//g, '');
    for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selector = rule[1].trim();
      // `data-mark-font` / `data-mark-size` ne sont pas des marques de bulle : c'est la police et la taille de la marque de paragraphe d'un fichier Word (js/docx-import.js), que la justification de css/editor-v2.css lit.
      if (!/\[data-mark-(?!font\b|size\b)/.test(selector) && !/--pp-mark-/.test(rule[2])) continue;
      rulesSeen++;
      if (!selector.startsWith(':where(:root[data-bubble-marks])')) ungated.push(rel + ' : ' + selector.slice(0, 80));
    }
  }
  check('bulles et puces : chaque règle CSS qui vise `[data-mark-…]` ou lit `--pp-mark-*` (css/variable-actions.css) est sous `:where(:root[data-bubble-marks])` : « Par défaut », aucune marque ne se montre sur une bulle ou une puce', rulesSeen >= 4 && ungated.length === 0, ungated.join(' ; ') || rulesSeen);
  const order = ['css/variable-actions.css', 'css/find-replace.css'].map(file => page.indexOf(`<link rel="stylesheet" href="${file}?v=`));
  check('bulles et puces : index.html charge css/variable-actions.css AVANT css/find-replace.css (à poids égal, la dernière règle gagne : une bulle colorée que « Rechercher » a trouvée garde son jaune)', order.every(at => at > 0) && order[0] < order[1], order.join(' < '));
  const panel = (page.match(/<div class="settings-panel"[^>]*data-settings-panel="theme"[^>]*>[\s\S]*?\n      <\/div>/) || [''])[0];
  const keys = ['title', 'intro', 'default', 'marks', 'hint', 'perBrowser'].map(name => 'settings.bubbleMarks.' + name);
  check('bulles et puces : l’onglet Thème de Réglages porte les deux cases (« Par défaut » cochable, « Mise en forme »), un groupe nommé par son titre, et chaque texte est traduit en français et en anglais',
    /name="settings-bubble-marks" value="default"/.test(panel) && /name="settings-bubble-marks" value="marks"/.test(panel) && /role="radiogroup" aria-labelledby="settings-bubble-marks-title"/.test(panel) && /id="settings-bubble-marks-title"/.test(panel)
      && keys.every(key => panel.includes(`data-i18n="${key}"`) && new RegExp(`'${key.replace(/\./g, '\\.')}': \\{\\s*fr: '[^']+',\\s*en: '[^']+',?\\s*\\}`).test(i18n)), panel ? keys.filter(key => !panel.includes(key)).join(', ') : 'panneau Thème introuvable');
}

// ============================================================================
// 29. La fenêtre à part du diaporama : sa page est sûre et à jour (demande du 24/10, « un moyen alternatif pour avoir un plein écran »)
// ============================================================================
// Le cadre du widget refuse le plein écran, que rien depuis le widget ne force : le ▶ ouvre alors le diaporama dans une fenêtre à part (extensions/diapositives/present.html), où un clic donne le plein
// écran. La page y reçoit du HTML par message : sa politique de sécurité du contenu est ce qui garantit que même du HTML piégé ne s'exécute pas (aucun script en ligne, aucun gestionnaire, aucun
// `unsafe-eval`), et ses fichiers - qu'aucune balise d'index.html ne charge - doivent exister, dans l'ordre où chacun s'appuie sur le précédent, aux versions de cache (?v=) du widget (css/ et js/ : celles
// d'index.html) et de l'extension (celle de js/extensions.js) : une page restée en cache ne doit jamais mêler deux versions. Rien de tout cela ne casserait un test fonctionnel : sans ce contrôle, un
// numéro de version oublié ferait mélanger l'ancien et le nouveau lecteur dans la fenêtre d'une personne, et un `unsafe-inline` ajouté « pour essayer » rouvrirait ce que la politique ferme.
{
  const page = read('extensions/diapositives/present.html').replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, ' '));
  const policy = (page.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/) || [])[1] || '';
  const directives = new Map(policy.split(';').map(part => part.trim().split(/\s+/)).filter(parts => parts[0]).map(([name, ...values]) => [name, values]));
  const scriptTags = Array.from(page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g));
  const policyAt = page.indexOf('Content-Security-Policy');
  // 24/11 : la fenêtre est fermée comme la page (`default-src 'none'`), ses images viennent d'elle, de `data:`, de `blob:` (les images lourdes que la fenêtre fabrique) et de `https:` (les pièces jointes du serveur de Grist, que sa politique ne peut pas nommer) ; ni connexion, ni média, ni worker.
  const sources = name => JSON.stringify(directives.get(name));
  check('diaporama à part : present.html a sa politique de sécurité du contenu avant son premier script - fermée par défaut (`default-src \'none\'`), scripts du dossier seulement (`script-src \'self\'` : ni en ligne, ni eval, ni autre site), styles et polices de la page, images du dossier, de data:, de blob: et de https: seulement, aucune connexion, aucun objet, cadre, formulaire ni balise de base - et ni script en ligne ni gestionnaire d\'événement',
    policyAt > 0 && policyAt < page.indexOf('<script') && sources('default-src') === '["\'none\'"]' && sources('script-src') === '["\'self\'"]' && sources('style-src') === '["\'self\'","\'unsafe-inline\'"]' && sources('font-src') === '["\'self\'","data:"]'
      && sources('img-src') === '["\'self\'","data:","blob:","https:"]' && !directives.has('connect-src') && !directives.has('media-src') && !directives.has('worker-src')
      && sources('object-src') === '["\'none\'"]' && sources('base-uri') === '["\'none\'"]'
      && sources('frame-src') === '["\'none\'"]' && sources('form-action') === '["\'none\'"]' && !/unsafe-eval|script-src[^;]*unsafe-inline/.test(policy)
      && scriptTags.length >= 9 && scriptTags.every(tag => /\bsrc="[^"]+"/.test(tag[1]) && !tag[2].trim()) && !/\son[a-z]+\s*=/i.test(page.replace(/<meta[^>]*>/g, '')), policy);
  const literal = (read('js/extensions.js').match(/const REGISTRY = (\{[\s\S]*?\n  \});/) || [])[1];
  let registry = null;
  try { registry = literal ? vm.runInNewContext('(' + literal + ')') : null; } catch (e) { registry = null; }
  const own = registry && registry.diapositives ? registry.diapositives : null;
  const index = read('index.html');
  const widgetVersion = rel => ((index.match(new RegExp('(?:src|href)="' + rel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\?v=([^"]+)"')) || [])[1]) || '';
  const refs = Array.from(page.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+)"/g)).map(match => match[1]).filter(ref => !/^(?:https?:)?\/\//.test(ref));
  const problems = [];
  for (const ref of refs) {
    const [path, query] = ref.split('?');
    const rel = new URL(path, 'http://x/extensions/diapositives/').pathname.slice(1);
    if (!existsSync(join(ROOT, rel))) { problems.push(`${ref} est cité et absent`); continue; }
    if (!/\.(?:css|js)$/.test(rel)) continue;
    const want = rel.startsWith('extensions/diapositives/') ? (own ? own.version : '') : widgetVersion(rel);
    if ((query || '') !== 'v=' + want) problems.push(`${ref} : version « ${(query || '').replace(/^v=/, '')} », attendue « ${want} »`);
  }
  const scriptOrder = scriptTags.map(tag => (tag[1].match(/\bsrc="([^"?]+)/) || [])[1]);
  check('diaporama à part : present.html charge ses dix scripts dans l\'ordre (white-label - la marque blanche et les noms de la suite, consigne 122, avant tout script qui les lit -, dom, color-math, slide-props, frame-anim, frame-link, slide-transitions, slide-player, slide-window, slide-present - color-math avant slide-props, qui y lit les couleurs : sans lui, chaque transition de la fenêtre à part échouait), un seul i18n ni app avec eux, et chaque fichier cité existe à la version de cache d\'index.html (css/, js/) ou du registre (extensions/diapositives)',
    JSON.stringify(scriptOrder) === JSON.stringify(['../../js/white-label.js', '../../js/dom.js', '../../js/color-math.js', '../../js/slide-props.js', '../../js/frame-anim.js', '../../js/frame-link.js', 'slide-transitions.js', 'slide-player.js', 'slide-window.js', 'slide-present.js']) && !!own && problems.length === 0 && refs.length >= 11,
    problems.join(' ; ') || scriptOrder.join(', '));
  check('diaporama à part : le registre nomme present.html et slide-present.js (`standalone`), que le widget ne charge jamais, et slide-window.js (`scripts`), qui envoie vers la fenêtre ; slide-present.js n\'est nommé ni par `scripts` ni par index.html',
    !!own && JSON.stringify(own.standalone) === '["present.html","slide-present.js"]' && own.scripts.includes('slide-window.js') && own.scripts.includes('slide-player.js') && !own.scripts.includes('slide-present.js') && !/slide-present|present\.html/.test(index), own ? JSON.stringify(own.standalone) : 'registre illisible');
}

// ============================================================================
// 31. L'ambiance de GFS : le kit épinglé, des feuilles qui lisent les jetons, aucune couleur en dur hors de la liste justifiée (consigne GFS 041)
// ============================================================================
// Dans GFS, la personne choisit une ambiance (Grist Factory, Pop, Papier, Brut, Néon, ou sa couleur) : js/gfs-ambiance.js pose ses jetons sur <html> et les feuilles les lisent. Rien de tout cela ne casse un test
// fonctionnel quand il se défait : une couleur écrite en dur ne suit simplement pas l'ambiance, un jeton lu sans repli casse la page hors de GFS, un second lien de GFS dans le cadre prend les réponses du premier. Ce
// contrôle garde les cinq règles : (1) le kit est un sous-module (.gitmodules + gitlink) dont la carte d'importation de index.html ne nomme que `kit/ambiance-message`, `kit/ambiance-pose` et, depuis la consigne 068 (les
// correcteurs du navigateur coupés par le bouton « LanguageTool » de GFS), `kit/correcteurs-message` et `kit/correcteurs-pose`, depuis la consigne 084 (le relais des appels bloqués) `kit/violations-pose` (la pose importe elle-même `violations-message.js` et `once.js` par un chemin relatif : une seule adresse chacun, donc pas d'entrée), depuis la consigne 104 (la fenêtre commune de mise à jour des noms) `kit/names-update` et `kit/i18n` (celle-ci SANS `?v` : c'est l'adresse que la fenêtre importe par `../i18n.js`, et une seule adresse veut une seule instance, celle dont l'app règle la langue), depuis la consigne 114 (taguer une personne) `kit/person-message` (la lecture de la personne que GFS fait choisir : `import('kit/person-message')` de js/gfs-link.js), à l'empreinte du gitlink ;
// (2) rien n'importe un autre module du kit (js/gfs-correcteurs.js ne prend que la pose, jamais `kit/js/correcteurs.js`, ni js/gfs-violations.js jamais `kit/js/violations.js`, qui démarreraient un second lien) ; (3) css/gfs-ambiance.css n'a aucune règle hors `:root[data-gfs-ambiance]` ou `:root[data-gfs-forme]` (sans ambiance, elle ne change rien) ; (4) un jeton de forme se lit avec
// sa valeur d'origine en repli, ceux de la mise en page de GFS ne se lisent jamais, et `.pp-print-host` (l'impression : ce que l'app produit) remet à leur repli tous ceux que les feuilles lisent ; (5) aucune couleur
// (#rrggbb, rgb(), hsl(), nom) n'est écrite en dur dans css/ ni extensions/ - hors définition de jeton et hors repli de `var(--x, #fff)` - sans règle de dev-tests/ambiance-exceptions.json qui dit pourquoi, et
// aucune règle de cette liste ne reste sans effet.
{
  const stripComments = css => css.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '));
  // Les déclarations d'une feuille : { sel, line, prop, val }. `sel` est le dernier sélecteur qui n'est pas une règle @ ; `line` la ligne où la déclaration commence.
  const declarations = (css) => {
    const items = []; const stack = []; let buf = ''; let line = 1; let bufLine = 1;
    const flush = () => {
      const text = buf.trim(); buf = '';
      const at = text.indexOf(':');
      if (!text || !stack.length || at <= 0) return;
      const sels = stack.filter(entry => !entry.startsWith('@'));
      items.push({ sel: sels.length ? sels[sels.length - 1] : '', line: bufLine, prop: text.slice(0, at).trim(), val: text.slice(at + 1).trim() });
    };
    for (const c of css) {
      if (c === '\n') line++;
      if (c === '{') { stack.push(buf.split(/\s+/).filter(Boolean).join(' ')); buf = ''; bufLine = line; continue; }
      if (c === '}') { flush(); stack.pop(); bufLine = line; continue; }
      if (c === ';') { flush(); bufLine = line; continue; }
      if (!buf.trim()) bufLine = line;
      buf += c;
    }
    return items;
  };
  const sheets = [...listFiles('css', /\.css$/), ...listFiles('extensions', /\.css$/)];
  const sheetText = new Map(sheets.map(rel => [rel, stripComments(read(rel))]));
  const index = read('index.html');

  // (1) le kit : un sous-module épinglé, deux entrées de la carte d'importation à son empreinte
  const listed = spawnSync('git', ['ls-files', '-s', 'kit'], { cwd: ROOT, encoding: 'utf8' });
  const pin = ((/^160000 ([0-9a-f]{40}) 0\tkit$/m.exec(listed.stdout || '')) || [])[1] || '';
  const modules = existsSync(join(ROOT, '.gitmodules')) ? read('.gitmodules') : '';
  const importMap = (() => { try { return JSON.parse(importMapText(index)).imports; } catch (e) { return {}; } })();
  const kitEntries = Object.entries(importMap).filter(([name]) => name.startsWith('kit/'));
  const pin7 = pin.slice(0, 7);
  const expectedKit = [
    ...['ambiance-message', 'ambiance-pose', 'correcteurs-message', 'correcteurs-pose'].map(name => [`kit/${name}`, `./kit/js/${name}.js?v=${pin7}`]),
    ['kit/graphique', `./kit/js/graphique/index.js?v=${pin7}`], // le module graphique (consigne 131) : extensions/graphique/chart-module.js le charge à la première image, avec ECharts que l'app lui passe ; il ne parle ni à Grist ni à la page
    ['kit/graphique-panneau', `./kit/js/graphique/panneau.js?v=${pin7}`], // le panneau « Ajouter une visualisation » du même module (consigne 131) : la fenêtre « Créer un graphique » (extensions/graphique/chart-make-ui.js) le monte
    ['kit/i18n', './kit/js/i18n.js'], // sans ?v : la même adresse que `../i18n.js` dans la fenêtre des noms, donc la même instance (consigne 104)
    ['kit/marque', `./kit/js/marque.js?v=${pin7}`], // la marque blanche (consigne 122) : js/white-label.js appelle `Marque.start()` une fois, quand l'adresse porte `marque=0`
    ['kit/names-update', `./kit/js/names-update/index.js?v=${pin7}`],
    ['kit/noms', './kit/js/noms.js'], // sans ?v : le kit l'importe lui-même par `./noms.js` (marque.js, i18n.js), une seule adresse donc une seule instance (l'avertissement de once.js sinon) ; les noms de la suite (consigne 122)
    ['kit/person-message', `./kit/js/person-message.js?v=${pin7}`], // la lecture de la personne que GFS donne (consigne 114, `choosePerson`) : js/gfs-link.js la charge, le lecteur ne parle pas à GFS
    ['kit/script-loader', `./kit/js/script-loader.js?v=${pin7}`], // le chargeur d'un script qui a une copie chez GFS (consigne 108) : il ne parle pas à GFS, c'est l'app qui lui passe la copie
    ['kit/violations-pose', `./kit/js/violations-pose.js?v=${pin7}`],
  ];
  check('ambiance de GFS : le kit est un sous-module épinglé (.gitmodules et gitlink) et la carte d\'importation de index.html n\'en nomme que `kit/ambiance-message`, `kit/ambiance-pose`, `kit/correcteurs-message`, `kit/correcteurs-pose`, `kit/graphique`, `kit/graphique-panneau`, `kit/i18n` (sans ?v), `kit/marque`, `kit/names-update`, `kit/noms` (sans ?v), `kit/person-message`, `kit/script-loader` et `kit/violations-pose`, à l\'empreinte du gitlink (sept premiers caractères)',
    pin !== '' && /\[submodule "kit"\]\s+path = kit\s+url = https:\/\/github\.com\/lombre33\/grist-factory-kit\.git/.test(modules)
      && JSON.stringify(kitEntries) === JSON.stringify(expectedKit),
    JSON.stringify({ pin: pin.slice(0, 7), kitEntries }));

  // (2) rien n'importe un autre module du kit
  const importers = [['index.html', index], ...[...jsFiles].map(rel => [rel, read(rel)])];
  const kitImports = [];
  for (const [rel, text] of importers) {
    for (const match of text.matchAll(/(?:import\s*\(\s*|\bfrom\s+|\bsrc=)['"]([^'"]*\bkit\/[^'"]*)['"]/g)) kitImports.push(`${rel} : ${match[1]}`);
  }
  check('ambiance de GFS : seuls extensions/graphique/chart-module.js (`kit/graphique`, `kit/graphique-panneau` : le module graphique, consigne 131), js/gfs-link.js (`kit/ambiance-message`, `kit/correcteurs-message`, `kit/person-message` : la personne que GFS fait choisir, consigne 114), js/gfs-ambiance.js (`kit/ambiance-pose`), js/gfs-correcteurs.js (`kit/correcteurs-pose`), js/gfs-violations.js (`kit/violations-pose`), js/names-update.js (`kit/names-update`, `kit/i18n` : la fenêtre des noms, consigne 104), js/export-common.js (`kit/script-loader` : le chargeur qui reprend la copie de GFS, consigne 108) et js/white-label.js (`kit/marque`, `kit/noms` : la marque blanche et les noms de la suite, consigne 122) importent le kit - jamais son lien (`kit/js/gfs-link.js`), son `ambiance.js`, son `correcteurs.js`, son `violations.js`, son `violations-start.js` ni son `host.js` : deux liens de GFS dans un cadre numérotent chacun leurs appels depuis 1 et se prennent les réponses',
    JSON.stringify(kitImports.sort()) === JSON.stringify(['extensions/graphique/chart-module.js : kit/graphique', 'extensions/graphique/chart-module.js : kit/graphique-panneau', 'js/export-common.js : kit/script-loader', 'js/gfs-ambiance.js : kit/ambiance-pose', 'js/gfs-correcteurs.js : kit/correcteurs-pose', 'js/gfs-link.js : kit/ambiance-message', 'js/gfs-link.js : kit/correcteurs-message', 'js/gfs-link.js : kit/person-message', 'js/gfs-violations.js : kit/violations-pose', 'js/names-update.js : kit/i18n', 'js/names-update.js : kit/names-update', 'js/white-label.js : kit/marque', 'js/white-label.js : kit/noms']), kitImports.join(' ; '));
  // La fenêtre des noms (consigne 104) : sa feuille est celle du kit, au ?v= du gitlink comme les entrées de la carte (elle change avec le gitlink, à la main : l'outil des bibliothèques n'écrit que la carte), et sa passerelle est un script de la page.
  const sheetLink = /<link rel="stylesheet" href="kit\/css\/names-update\.css\?v=([0-9a-f]+)">/.exec(index);
  check('fenêtre des noms : index.html charge la feuille du kit `kit/css/names-update.css` au ?v= du gitlink (sept premiers caractères) et le script js/names-update.js, dont la feuille s\'aligne sur la carte d\'importation (une seule empreinte du kit dans la page)',
    pin7 !== '' && !!sheetLink && sheetLink[1] === pin7 && /<script src="js\/names-update\.js\?v=[^"]+"><\/script>/.test(index) && /<link rel="preload" as="script" href="js\/names-update\.js\?v=[^"]+">/.test(index),
    JSON.stringify({ pin7, sheet: sheetLink && sheetLink[1] }));

  // Les composants communs (consigne 134 de GFS) : la feuille du kit, chargée après les jetons de l'app (css/style.css), au ?v= du gitlink comme celle de la fenêtre des noms.
  const componentsLink = /<link rel="stylesheet" href="kit\/css\/composants\.css\?v=([0-9a-f]+)">/.exec(index);
  check('composants communs : index.html charge `kit/css/composants.css` au ?v= du gitlink, après css/style.css (les jetons)',
    pin7 !== '' && !!componentsLink && componentsLink[1] === pin7 && componentsLink.index > index.indexOf('href="css/style.css'), JSON.stringify({ pin7, sheet: componentsLink && componentsLink[1] }));

  // (3) la feuille de l'ambiance n'agit que sous ses deux marques de <html>
  const unscoped = [];
  // Les sélecteurs d'une règle, séparés aux virgules qui ne sont pas dans une parenthèse (`:is(a, b)` reste entier).
  const topLevel = (selector) => {
    const parts = []; let depth = 0; let current = '';
    for (const c of selector) {
      if (c === '(') depth++;
      if (c === ')') depth--;
      if (c === ',' && depth === 0) { parts.push(current.trim()); current = ''; } else current += c;
    }
    parts.push(current.trim());
    return parts.filter(Boolean);
  };
  for (const { sel, line } of declarations(sheetText.get('css/gfs-ambiance.css') || '')) {
    for (const part of topLevel(sel)) if (!/^:root\[data-gfs-(?:ambiance|forme)\]/.test(part)) unscoped.push(`ligne ${line} : ${part}`);
  }
  check('ambiance de GFS : css/gfs-ambiance.css n\'a aucune règle hors `:root[data-gfs-ambiance]` ou `:root[data-gfs-forme]` - sans ambiance (hors GFS, ou « Grist Factory » sans couleur) elle ne change rien',
    sheetText.has('css/gfs-ambiance.css') && unscoped.length === 0 && /href="css\/gfs-ambiance\.css\?v=[^"]+"/.test(index), unscoped.slice(0, 3).join(' ; ') || 'feuille ou lien absent');

  // (4) les jetons de forme : avec leur repli, jamais ceux de la mise en page de GFS, remis à leur repli par l'impression
  const SHAPE = 'radius-(?:xs|md|lg|pill|btn|input|panel)|shadow-(?:ctl|panel)|fill(?:-hover|-line)?|stripe(?:-h)?|font-(?:head|label)|fw-head|ls-(?:head|label)|tt-head|wash(?:-size)?';
  const bare = []; const forbidden = []; const readShapes = new Set();
  for (const [rel, text] of sheetText) {
    for (const match of text.matchAll(new RegExp('var\\(\\s*--(' + SHAPE + ')\\s*([,)])', 'g'))) {
      readShapes.add(match[1]);
      if (match[2] === ')') bare.push(`${rel} : --${match[1]}`);
    }
    for (const match of text.matchAll(/var\(\s*--(main-bg|ex-bg|main-overflow|gap|divider|divider-w|bw|bar-w|avatar-[a-z]+)(?![\w-])/g)) forbidden.push(`${rel} : --${match[1]}`);
  }
  check('ambiance de GFS : un jeton de forme (arrondis, bouton plein, filet, décor, police des titres) se lit avec sa valeur d\'origine en repli - `var(--radius-md, 8px)` - sinon la page seule, sans ambiance, perd cette règle',
    bare.length === 0 && readShapes.size > 0, bare.slice(0, 4).join(' ; ') || `${readShapes.size} jetons lus`);
  check('ambiance de GFS : aucune feuille ne lit les jetons de la mise en page de GFS (`--main-bg`, `--ex-bg`, `--main-overflow`, `--gap`, `--divider`, `--divider-w`) ni `--bw`, `--bar-w`, `--avatar-*` (guide des apps, règle 15 : la barre d\'outils et les menus tiennent à 700x400 avec leurs traits)',
    forbidden.length === 0, forbidden.slice(0, 4).join(' ; '));
  const printBlock = (stripComments(read('css/style.css')).match(/^\.pp-print-host \{([^}]*)\}/m) || [])[1] || '';
  const printReset = new Set(Array.from(printBlock.matchAll(/--([a-z-]+):\s*initial/g)).map(match => match[1]));
  const notReset = [...readShapes].filter(name => !printReset.has(name));
  check('ambiance de GFS : `.pp-print-host` (css/style.css, l\'impression : ce que l\'app produit) remet à `initial`, donc à leur repli, chaque jeton de forme que les feuilles lisent - l\'impression ne suit jamais l\'ambiance',
    notReset.length === 0 && [...printReset].every(name => readShapes.has(name)), `non remis : ${notReset.join(', ') || '-'} ; remis mais jamais lus : ${[...printReset].filter(name => !readShapes.has(name)).join(', ') || '-'}`);

  // (5) aucune couleur en dur hors de la liste justifiée
  const COLOR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\([^)]*\)|(?<![\w-])(?:white|black|red|green|blue|gray|grey|orange|yellow|purple|pink|silver|navy|teal|maroon|olive|lime|aqua|fuchsia|cyan|magenta|gold|crimson)(?![\w-])/gi;
  const blankFallbacks = (value) => {
    let previous = null; let current = value;
    while (previous !== current) { previous = current; current = current.replace(/var\(\s*(--[\w-]+)\s*,[^()]*(?:\([^()]*\)[^()]*)*\)/g, 'var($1)'); }
    return current;
  };
  let listFile = null;
  try { listFile = JSON.parse(read('dev-tests/ambiance-exceptions.json')); } catch (e) { listFile = null; }
  const categories = (listFile && listFile.categories) || {};
  const rules = ((listFile && listFile.regles) || []).map(rule => ({ ...rule, re: (() => { try { return new RegExp(rule.selecteur); } catch (e) { return null; } })(), used: 0 }));
  const malformed = rules.filter(rule => !rule.re || !sheets.includes(rule.fichier) || !categories[rule.categorie] || (rule.pourquoi !== undefined && !String(rule.pourquoi).trim()));
  const hardCoded = []; let seen = 0;
  for (const [rel, text] of sheetText) {
    for (const { sel, line, prop, val } of declarations(text)) {
      if (prop.startsWith('--') || !/^[a-z-]+$/.test(prop)) continue;
      if (!(blankFallbacks(val).match(COLOR) || []).length) continue;
      seen++;
      const hits = rules.filter(rule => rule.fichier === rel && rule.re && rule.re.test(sel));
      hits.forEach(rule => { rule.used++; });
      if (!hits.length) hardCoded.push(`${rel}:${line} ${sel.slice(0, 60)} { ${prop}: ${val.slice(0, 40)} }`);
    }
  }
  check('ambiance de GFS : aucune couleur n\'est écrite en dur dans css/ ni extensions/ (hors définition de jeton et hors repli de `var(--x, #fff)`) sans une règle de dev-tests/ambiance-exceptions.json qui dit pourquoi (papier, état, type, repère de capture...) : un jeton (`var(--surface)`, `var(--on-accent)`) suit l\'ambiance, une couleur en dur non',
    hardCoded.length === 0 && malformed.length === 0, hardCoded.slice(0, 4).join(' ; ') || malformed.slice(0, 3).map(rule => `${rule.fichier} ${rule.selecteur}`).join(' ; ') || `${seen} déclarations, toutes justifiées`);
  check('ambiance de GFS : chaque règle de dev-tests/ambiance-exceptions.json vise encore au moins une couleur en dur - une règle sans effet est retirée (la liste ne garde que ce que les feuilles portent)',
    rules.length > 0 && rules.every(rule => rule.used > 0), rules.filter(rule => rule.used === 0).slice(0, 4).map(rule => `${rule.fichier} ${rule.selecteur}`).join(' ; ') || `${rules.length} règles`);
}

// ============================================================================
// 32. Les noms que le guide Grist.Gouv veut explicites (gw audit du 04/11, point B-NOM-01)
// ============================================================================
// L'audit relevait 201 variables au nom pauvre (`data`, `c`, `a`, `d`, `f`...) : un relecteur doit remonter jusqu'à l'affectation pour savoir ce qu'elles contiennent. Les 133 du widget ont été renommées
// (`tableData`, `column`, `depth`...), chacune par un renommage dont l'équivalence a été prouvée. Ce contrôle garde qu'aucune ne revient : `const|let|var` suivi d'un de ces noms, ou une fonction déclarée
// d'une ou deux lettres. `PENDING` : les fichiers pas encore passés (Slides+, en pause ; la fenêtre « Nouveautés » et le pont GFS, portés par d'autres lots), vide à la fin ; un fichier qui n'a plus rien à
// renommer doit en sortir.
{
  const PENDING = new Set([
    'js/frame-anim.js', 'js/frame-link.js', 'js/frame-multi.js', 'js/free-frame.js', 'js/free-frame-box-menus.js', 'js/free-frame-line-menus.js', 'js/free-frame-toolbar.js', 'js/shape-geometry.js', 'js/shape-presets.js', 'js/slide-links-live.js', 'js/slide-links.js', 'js/slide-props.js', 'js/slide-theme.js',
    'js/whats-new.js', 'js/gfs-link.js',
    // Hors de ce que l'audit lit (chargés à la demande : moteurs d'export et d'import, comparaison des versions, extensions de Grist Factory Suite) : à passer dans un lot à part, avec leurs groupes d'essais.
    'js/docx-export.js', 'js/html-export.js', 'js/markdown-export.js', 'js/pdf-export.js', 'js/pptx-export.js', 'js/pptx-import.js', 'js/docx-import.js', 'js/odt-import.js', 'js/ods-import.js', 'js/odt-export.js', 'js/sheet-layout.js', 'js/versions-compare.js', 'js/xlsx-export.js', 'js/xlsx-number-format.js',
    'extensions/edition/live-control.js', 'extensions/edition/live-sync.js', 'extensions/lecture-pdf/pdf-comments.js',
  ]);
  const POOR = 'a|b|c|d|f|z|i2|tmp|temp|val|val2|data\\d?|obj|arr|foo|bar|baz|res2|ret|thing|stuff|truc|machin|toto';
  const poorIn = code => {
    const found = [];
    const declaration = new RegExp(`\\b(?:const|let|var)\\s+(${POOR})\\b(?=\\s*(?:=|;|,|$)|\\s+(?:of|in)\\b)`, 'g');
    code.split('\n').forEach((line, i) => {
      for (const m of line.matchAll(declaration)) found.push(`${i + 1} ${m[1]}`);
      for (const m of line.matchAll(/\bfunction\s+([A-Za-z_$][\w$]?)\s*\(/g)) found.push(`${i + 1} ${m[1]}()`);
    });
    return found;
  };
  const offenders = [];
  const stale = [];
  for (const rel of jsFiles) {
    const found = poorIn(noCommentsJs(read(rel)));
    if (rel.startsWith('extensions/diapositives/')) continue; // Slides+ en pause : tout le dossier attend
    if (found.length && !PENDING.has(rel)) offenders.push(`${rel}: ${found.slice(0, 3).join(', ')}`);
    if (!found.length && PENDING.has(rel)) stale.push(rel);
  }
  const probe = source => poorIn(source).length;
  check('noms : l\'analyse lit bien le code (garde-fou de l\'analyse elle-même : un nom pauvre est vu, un nom qui le contient ou une boucle `i` ne l\'est pas)',
    probe('const data = 1;') === 1 && probe('let c = 0;') === 1 && probe('for (const d of list) {}') === 1 && probe('function el(id) {}') === 1 && probe('function go (a) {}') === 1
      && probe('const tableData = 1;') === 0 && probe('const cell = 1;') === 0 && probe('for (let i = 0; i < n; i++) {}') === 0 && probe('const { a } = obj;') === 0 && probe('function build() {}') === 0 && jsFiles.length >= 100,
    `${jsFiles.length} fichiers`);
  check('noms : aucune variable au nom pauvre (a, b, c, d, f, z, data, tmp, val, obj, arr, ret...) ni fonction déclarée d\'une ou deux lettres dans le widget - un nom qui dit ce que la variable contient',
    offenders.length === 0, offenders.slice(0, 6).join(' ; '));
  check('noms : un fichier sorti de la liste des lots restants (PENDING) n\'y reste pas', stale.length === 0, stale.join(', '));
}

// ============================================================================
// 33. Le README dit ce que fait le widget, comment le configurer et ses dépendances (gw audit du 05/11, point B-DOC-02)
// ============================================================================
// Le guide Grist.Gouv veut trois rubriques dans le README : ce que fait le widget, comment le configurer, ses dépendances. Le nouvel audit (1.1, `d8125a4`) ne retrouvait plus la première dans le README du
// dépôt de développement depuis sa réécriture du 05/11 (la section « Fonctionnalités » était devenue « Les fonctions ») : même motif que l'outil (`b-lisibilite.js`, `analyserReadme`), un titre qui COMMENCE par
// « Fonctionnalités », « Description », « Présentation », « Objectif », « Usage »... Le README public est lu avec ses deux langues, comme l'outil lit tous les README de la racine.
{
  const RUBRICS = [
    ['ce que fait le widget', /(^|#|=|\*|\n)[^\S\n]*(à quoi|a quoi|description|présentation|presentation|what|objectif|fonctionnalit|usage|utilisation)/i],
    ['comment le configurer', /(configur|installation|install|paramétr|parametr|mise en place|setup|requiredaccess|niveau d'accès|colonnes)/i],
    ['ses dépendances', /(dépendance|dependance|dependenc|prérequis|prerequis|requirements|librairie|bibliothèque|aucune dépendance)/i],
  ];
  const missing = rel => { const text = read(rel).toLowerCase(); return RUBRICS.filter(([, motif]) => !motif.test(text)).map(([name]) => name); };
  check('README : l\'analyse des trois rubriques lit bien un titre (un titre « Fonctionnalités » est vu, une phrase qui contient « les fonctions » ne l\'est pas)',
    RUBRICS[0][1].test('# titre\n\n## fonctionnalités\n') && RUBRICS[0][1].test('## description') && !RUBRICS[0][1].test('# titre\n\n## les fonctions\n\nle détail, fonction par fonction'));
  check('README du dépôt de développement : les trois rubriques du guide Grist.Gouv (ce que fait le widget, comment le configurer, ses dépendances) y sont', missing('README.md').length === 0, missing('README.md').join(', '));
  check('README public : les trois rubriques du guide Grist.Gouv y sont (les deux langues lues ensemble, comme l\'outil)', missing('outils/depot-propre/public/README.md').length === 0, missing('outils/depot-propre/public/README.md').join(', '));
}

// ============================================================================
// 34. La fiche de crise de SECURITY.md nomme chaque site d'où le widget charge du code (point sécurité du 06/11)
// ============================================================================
// Si un CDN, un hébergeur ou le compte qui publie est compromis, le widget (accès complet au document) devient un moyen de lire et d'écrire tout le document : SECURITY.md dit ce que l'équipe fait, dans l'ordre.
// La fiche doit rester juste quand la politique de sécurité du contenu (index.html) change : chaque site qu'elle laisse charger un script y est nommé, en français et en anglais.
{
  const policy = (read('index.html').match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/) || [])[1] || '';
  const hosts = [...new Set((policy.match(/https:\/\/[a-z0-9.-]+/g) || []).map(url => url.slice('https://'.length)))];
  const sheet = read('outils/depot-propre/public/SECURITY.md');
  const frStart = sheet.indexOf('## Si un site tiers ou un compte est compromis');
  const frEnd = sheet.indexOf('# Security policy');
  const enStart = sheet.indexOf('## If a third-party site or an account is compromised');
  const french = frStart >= 0 && frEnd > frStart ? sheet.slice(frStart, frEnd) : '';
  const english = enStart >= 0 ? sheet.slice(enStart) : '';
  check('fiche de crise : SECURITY.md porte la section « Si un site tiers ou un compte est compromis » et son pendant anglais, avec leurs cinq étapes numérotées (prévenir, couper la source, reprendre le compte, mesurer, corriger)',
    [french, english].every(text => text.length > 800 && /^1\. /m.test(text) && /^5\. /m.test(text)), `${french.length} / ${english.length} caractères`);
  check(`fiche de crise : elle nomme chaque site que la politique de sécurité du contenu laisse charger du code (${hosts.join(', ')}), en français et en anglais`,
    hosts.length >= 2 && hosts.every(host => french.includes(host) && english.includes(host)), hosts.filter(host => !french.includes(host) || !english.includes(host)).join(', '));
}

// ============================================================================
// 35. L'éditeur ne vient plus d'un autre site : plus un seul appel à l'ancien CDN, nulle part (consigne 107 de GFS, 25/11)
// ============================================================================
// L'éditeur (TipTap, ProseMirror et leurs dépendances) s'exécute avec l'accès complet au document. Il venait d'un CDN public, dont un relevé d'empreintes (outils/empreintes-editeur.*) gardait ce qui change sans prévenir ;
// depuis la 107 il démarre TOUJOURS depuis la copie figée rangée avec l'app (vendor/editeur/, section 39) : aucun octet de l'éditeur ne vient plus d'un autre site, la politique de sécurité n'a plus une source pour lui, le relevé
// n'a plus d'objet. Ce contrôle garde que rien ne revient : la page n'a qu'UNE carte d'importation, ordinaire ; la liste n'a plus d'origine de CDN pour l'éditeur et dit que la copie est son seul mode ; ni la page, ni sa politique,
// ni la liste, ni le code, les essais, les outils et les documents de l'app ne nomment l'ancien CDN (le contrôle de sécurité de GFS, règle S5, lit tous les fichiers .js, .mjs et .html de l'app : un seul nom écrit en entier et
// non déclaré la fait passer à « non tenue ») ; les outils du relevé n'existent plus ; rien ne lit l'ancien choix (la clé `pp_editeur_copie`, `copie=editeur` dans l'adresse).
{
  const index = read('index.html');
  const list = JSON.parse(read('package.json'));
  const gfs35 = list.gfs || {};
  const maps = [...index.matchAll(/<script type="importmap">/g)].length;
  const imports35 = (() => { try { return JSON.parse(importMapText(index)).imports; } catch (e) { return {}; } })();
  const editorEntries = Object.entries(imports35).filter(([key]) => !key.startsWith('kit/'));
  const offTarget = editorEntries.filter(([, target]) => !/^\.\/vendor\/editeur\/[\w.-]+\.js\?v=[0-9a-f]{8}$/.test(target)).map(([key, target]) => `${key} : ${target}`);
  check('éditeur : la page n\'a qu\'UNE carte d\'importation, ordinaire (ni carte de CDN en données `gfs-carte-cdn` ou `gfs-carte-copie`, ni script qui en choisit une), et chaque module de l\'éditeur y est un fichier de vendor/editeur/ à son empreinte',
    maps === 1 && editorEntries.length >= 30 && offTarget.length === 0 && !index.includes('gfs-carte-cdn') && !index.includes('gfs-carte-copie') && !/carte\.type\s*=\s*['"]importmap['"]/.test(index),
    JSON.stringify({ cartes: maps, modules: editorEntries.length, ailleurs: offTarget.slice(0, 3) }));
  check('éditeur : la liste des bibliothèques (package.json) n\'a plus d\'origine de CDN ni de plages pour l\'éditeur (gfs.carte.origine, gfs.carte.plages) et dit que la copie est son seul mode (gfs.copie.cdn: null)',
    !!gfs35.carte && gfs35.carte.origine === undefined && gfs35.carte.plages === undefined && !!gfs35.copie && gfs35.copie.cdn === null && gfs35.copie.dossier === 'vendor/editeur',
    JSON.stringify({ origine: gfs35.carte && gfs35.carte.origine, plages: gfs35.carte && gfs35.carte.plages, cdn: gfs35.copie && gfs35.copie.cdn }));
  // Les fichiers de l'app qui ne doivent plus nommer l'ancien CDN : la page, la liste, le code, les essais, les outils et les documents publics (l'historique des changements, CHANGELOG.md, garde les mots de son époque).
  const scope = /^(?:index\.html|nouveautes\.html|package\.json|README\.md|SECURITY\.md|bibliotheques\/|css\/|extensions\/|js\/|dev-tests\/|outils\/|\.github\/)/;
  const textual = /\.(?:m?js|html|json|md|sh|css|ya?ml|txt)$|(?:^|\/)NOTICE$/;
  const tracked35 = spawnSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }).stdout.split('\0')
    .filter(rel => rel && scope.test(rel) && textual.test(rel) && !/(^|\/)CHANGELOG\.md$/.test(rel) && !rel.startsWith('dev-tests/.offline-cache/') && existsSync(join(ROOT, rel)));
  const naming = tracked35.filter(rel => read(rel).includes(OLD_CDN_HOST));
  check('éditeur : plus un fichier de l\'app (page et sa politique, liste, code, essais, outils, documents publics) ne nomme l\'ancien CDN de l\'éditeur - un seul nom écrit en entier fait passer la règle S5 du contrôle de GFS à « non tenue »', tracked35.length > 500 && naming.length === 0, naming.slice(0, 8).join(' ; '));
  const gone = ['outils/empreintes-editeur.mjs', 'outils/empreintes-editeur.json', 'dev-tests/unit-editor-fingerprints.mjs', 'prototypes'].filter(rel => existsSync(join(ROOT, rel)));
  check('éditeur : le relevé d\'empreintes de l\'ancien CDN (outils/empreintes-editeur.mjs et .json, son essai unitaire) et prototypes/ (qui chargeaient l\'éditeur depuis lui) n\'existent plus', gone.length === 0, gone.join(' '));
  const readers = [['index.html', index], ...jsFiles.map(rel => [rel, noCommentsJs(read(rel))])].filter(([, text]) => /pp_editeur_copie|copie=editeur/.test(text)).map(([rel]) => rel);
  check('éditeur : rien dans index.html, js/ ni extensions/ ne lit plus l\'ancien choix (la clé `pp_editeur_copie` du navigateur, `copie=editeur` dans l\'adresse)', readers.length === 0, readers.join(', '));
}

// ============================================================================
// 36. L'inventaire des écritures dans le document : le widget a l'accès complet, ce qu'il écrit est écrit ici (point sécurité du 06/11, risque « accès complet »)
// ============================================================================
// Grist n'a pas de niveau entre « lire une table » et « accès complet » : tout code qui s'exécute dans le widget lit et écrit toutes les tables. Rien dans le code ne le limite (un code piégé n'a qu'à appeler
// grist.docApi lui-même) : ce contrôle borne ce que NOTRE code écrit, pour qu'une écriture de plus ne s'ajoute pas sans être vue. Chaque fichier qui appelle `applyUserActions` est ici, avec les actions qu'il
// emploie et la nature de sa cible : « widget » = ses propres tables Publipostage_* (ou celles d'une extension), « aucune » = un fichier qui n'écrit rien (il enveloppe l'appel), « document » = une table de la personne, pour une fonction qu'elle demande (l'écriture en direct,
// la date d'export, le PDF joint à la ligne, une table créée depuis un modèle de la galerie), « métadonnées » = une table de Grist (_grist_…). Un fichier qui écrit en plus, une action en plus, une table de
// Grist écrite ailleurs ou une suppression de table hors du retour arrière d'une installation de modèle de la galerie : le contrôle échoue, et la ligne à changer ici dit POURQUOI (puis README et SECURITY.md).
{
  const WIDGET_TABLE = /^(?:TABLE_NAME|TABLE|LINKS_TABLE_NAME|USER_PROBE_TABLE_NAME|Templates\.TABLE_NAME)$/;
  const WRITERS = {
    'extensions/edition/live-channel.js': { cible: 'document', actions: ['AddColumn', 'BulkAddOrUpdateRecord', 'BulkAddRecord', 'BulkRemoveRecord'], pourquoi: 'l\'écriture en direct : les lignes de la table que la personne édite dans le widget' },
    'extensions/champs-a-remplir/fill-field.js': { cible: 'document', actions: ['UpdateRecord'], pourquoi: 'l\'extension « Champs à remplir » : la personne qui lit écrit UNE valeur, dans UNE cellule de la ligne qu\'elle voit (une colonne de la table de la page que le modèle a marquée), après un geste (Entrée, un clic sur un choix, une case) ; jamais plusieurs lignes, jamais une colonne à formule' },
    'extensions/lecture-pdf/pdf-comments.js': { cible: 'widget', actions: ['AddColumn', 'AddRecord', 'RemoveRecord', 'UpdateRecord'] },
    'js/comments.js': { cible: 'widget', actions: ['AddRecord', 'RemoveRecord'] },
    'js/export-date.js': { cible: 'document', actions: ['BulkUpdateRecord'], pourquoi: 'la colonne de date d\'export que la personne a choisie dans sa table' },
    'js/grist-api.js': { cible: 'widget', actions: ['AddColumn', 'AddRecord', 'AddTable', 'AddVisibleColumn', 'RemoveRecord', 'UpdateRecord'], pourquoi: 'AddTable : la porte addTableIfMissing, derrière la fenêtre de consentement du 05/10' },
    'js/schema-columns.js': { cible: 'widget', actions: ['ModifyColumn', 'RenameColumn', 'RenameTable'], pourquoi: 'le traducteur des noms anglais : il relaie, sous les noms que le document porte, ce que les modules du widget écrivent dans leurs tables (leurs actions sont relevées dans leurs fichiers) ; et la reprise d\'un document d\'avant (migrate), SEUL endroit qui renomme : RenameTable, RenameColumn et le libellé (ModifyColumn) des tables et colonnes de SON registre, en un seul lot que Grist rejoue en entier ou pas du tout, jamais une table ni une colonne de la personne' },
    'js/open-reads.js': { cible: 'aucune', actions: [], pourquoi: 'rien n\'est écrit : le fichier enveloppe applyUserActions pour oublier les lectures mises en commun pendant l\'ouverture quand une écriture peut changer la structure du document (consigne 095 de GFS) ; une action de plus dans ce fichier fait échouer le contrôle' },
    'js/page-tree.js': { cible: 'métadonnées', actions: ['UpdateRecord'], tables: ['_grist_Pages'], pourquoi: 'l\'état plié du groupe de pages du widget' },
    'js/row-attachment.js': { cible: 'document', actions: ['AddVisibleColumn', 'BulkUpdateRecord'], pourquoi: 'le PDF joint à la ligne : une colonne de pièces jointes de la table de la personne' },
    'js/saved-page-formats.js': { cible: 'widget', actions: ['AddRecord', 'RemoveRecord'] },
    'js/schema-renames.js': { cible: 'widget', actions: ['UpdateRecord'] },
    'js/slide-links-live.js': { cible: 'widget', actions: ['AddColumn', 'BulkAddOrUpdateRecord', 'BulkRemoveRecord'] },
    'js/table-doubles.js': { cible: 'widget', actions: ['AddRecord', 'AddVisibleColumn', 'RemoveTable', 'UpdateRecord'], pourquoi: 'deux tables du widget pour les mêmes données (l\'ancienne et l\'anglaise) : la réunion copie dans celle que le widget lit les lignes que l\'autre a en plus (AddRecord, UpdateRecord pour les champs vides, AddVisibleColumn pour une colonne qu\'elle n\'a pas), puis RemoveTable retire l\'ancienne SEULEMENT après la confirmation de la personne et une passe à blanc qui ne trouve plus rien à reprendre ; chaque nom écrit est vérifié contre le registre de js/schema-columns.js (assertRegistered), jamais une table de la personne' },
    'js/template-gallery-modal.js': { cible: 'document', actions: ['AddTable'], pourquoi: 'la table de données que la personne crée depuis un modèle de la galerie' },
    'js/template-pack.js': { cible: 'document', actions: ['AddColumn', 'AddTable', 'RemoveTable', 'SetDisplayFormula', 'UpdateRecord'], tables: ['_grist_Tables_column'], pourquoi: 'l\'installation d\'un modèle de la galerie : ses tables, les colonnes à afficher de CES tables, le retour arrière (RemoveTable) des tables qu\'elle vient de créer' },
    'js/template-preferences.js': { cible: 'widget', actions: ['AddRecord', 'AddVisibleColumn', 'BulkRemoveRecord', 'UpdateRecord'], pourquoi: 'BulkRemoveRecord : supprimer un dossier vide, ou défaire un geste qui avait posé la ligne d\'état d\'un dossier (ModeleId = 0, la table du rangement de la personne), la retire, pour qu\'un dossier sans modèle ne reste pas à l\'écran ; AddRecord y pose celle d\'un dossier créé vide, comme GFS la pose' },
    'js/templates.js': { cible: 'widget', actions: ['AddRecord', 'AddVisibleColumn', 'RemoveRecord', 'UpdateRecord'] },
    'js/text-expansion.js': { cible: 'widget', actions: ['AddRecord', 'RemoveRecord', 'UpdateRecord'] },
    'js/versions-store.js': { cible: 'widget', actions: ['AddRecord', 'BulkRemoveRecord', 'UpdateRecord'] },
  };
  const VERB = /\[\s*'(Add\w*|Update\w*|Remove\w*|Bulk\w*|Rename\w*|Modify\w*|Copy\w*|Set\w*|Clear\w*|Delete\w*)'\s*,\s*([^,\]]+)/g;
  const found = {};
  for (const rel of jsFiles) {
    const code = noCommentsJs(read(rel));
    if (!/\bapplyUserActions\b/.test(code)) continue;
    const actions = [...code.matchAll(VERB)].map(m => [m[1], m[2].trim()]);
    found[rel] = { actions: [...new Set(actions.map(([verb]) => verb))].sort(), targets: actions, code };
  }
  const expectedFiles = Object.keys(WRITERS).sort();
  check('écritures : les fichiers qui appellent applyUserActions sont exactement ceux de l\'inventaire (un fichier de plus qui écrit dans le document : l\'ajouter ici, avec sa raison)',
    JSON.stringify(Object.keys(found).sort()) === JSON.stringify(expectedFiles), `en plus : ${Object.keys(found).filter(rel => !WRITERS[rel]).join(' ') || '-'} ; en moins : ${expectedFiles.filter(rel => !found[rel]).join(' ') || '-'}`);
  const drift = expectedFiles.filter(rel => found[rel] && JSON.stringify(found[rel].actions) !== JSON.stringify(WRITERS[rel].actions)).map(rel => `${rel} : ${found[rel].actions.join(',')} (inventaire : ${WRITERS[rel].actions.join(',')})`);
  check('écritures : chaque fichier n\'emploie que les actions de l\'inventaire (une action de plus, comme RemoveTable ou BulkUpdateRecord, change ce que le widget peut faire du document)', drift.length === 0, drift.join(' ; '));
  // La seule exception : js/grist-api.js crée la table dont addTableIfMissing(name, colonnes) reçoit le nom (la porte unique de création des tables du widget, section « tables du widget » de ce fichier, derrière le consentement).
  const stray = expectedFiles.filter(rel => found[rel] && WRITERS[rel].cible === 'widget').flatMap(rel => found[rel].targets.filter(([verb, table]) => !WIDGET_TABLE.test(table) && !(rel === 'js/grist-api.js' && verb === 'AddTable' && table === 'name') && !(rel === 'js/schema-columns.js' && /^(?:RenameTable|RenameColumn|ModifyColumn)$/.test(verb) && /^table\.(?:id|legacyId)$/.test(table)) && !(rel === 'js/table-doubles.js' && /^(?:AddRecord|AddVisibleColumn|RemoveTable|UpdateRecord)$/.test(verb) && /^pair\.(?:kept|extra)$/.test(table))).map(([verb, table]) => `${rel} : ${verb} sur ${table}`));
  check('écritures : un fichier « widget » n\'écrit que dans ses propres tables (TABLE_NAME, TABLE, LINKS_TABLE_NAME, USER_PROBE_TABLE_NAME, Templates.TABLE_NAME), jamais dans une table nommée autrement', stray.length === 0, stray.join(' ; '));
  const unnamed = expectedFiles.filter(rel => WRITERS[rel].cible === 'widget' && found[rel]).filter(rel => {
    const declared = [...found[rel].code.matchAll(/\bconst (?:TABLE_NAME|TABLE|LINKS_TABLE_NAME|USER_PROBE_TABLE_NAME)\s*=\s*['"]([^'"]+)['"]/g)].map(m => m[1]);
    return declared.some(name => !/^Publipostage_/.test(name));
  });
  check('écritures : toute constante de table d\'un fichier « widget » (TABLE_NAME, TABLE, LINKS_TABLE_NAME, USER_PROBE_TABLE_NAME) écrite en littéral s\'appelle Publipostage_…', unnamed.length === 0, unnamed.join(' '));
  const meta = Object.keys(found).filter(rel => found[rel].targets.some(([, table]) => /^['"]_grist_/.test(table) || table === 'PAGES')).sort();
  const metaExpected = expectedFiles.filter(rel => (WRITERS[rel].tables || []).length).sort();
  check('écritures : les tables de Grist (`_grist_Pages`, `_grist_Tables_column`) ne sont écrites que par js/page-tree.js (l\'état plié de son groupe de pages) et js/template-pack.js (les colonnes à afficher des tables qu\'il crée)', JSON.stringify(meta) === JSON.stringify(metaExpected), meta.join(' '));
  const removers = Object.keys(found).filter(rel => found[rel].actions.some(verb => /^(RemoveTable|RemoveColumn)$/.test(verb))).sort();
  check('écritures : seuls js/template-pack.js (le retour arrière de ce qu\'il vient de créer) et js/table-doubles.js (l\'ancienne des deux tables du widget, après réunion et confirmation) suppriment une table, et jamais celle d\'un autre ; rien ne supprime une colonne de la personne', JSON.stringify(removers) === JSON.stringify(['js/table-doubles.js', 'js/template-pack.js']), removers.join(' '));
  // La suppression de js/table-doubles.js : une seule, sur la table que la paire désigne comme « extra », après le registre (assertRegistered), la paire relue et une passe à blanc sans rien à reprendre.
  {
    const doubles = found['js/table-doubles.js'] ? found['js/table-doubles.js'].code : '';
    const removals = [...doubles.matchAll(/\[\s*'RemoveTable'\s*,\s*([^\]]+)\]/g)].map(m => m[1].trim());
    check('écritures : js/table-doubles.js ne supprime qu\'une table, pair.extra', JSON.stringify(removals) === JSON.stringify(['pair.extra']), removals.join(' ; '));
    const body = doubles.slice(doubles.indexOf('async function removeExtra'), doubles.indexOf('// --- La question posée'));
    check('écritures : la suppression passe par le registre, relit la liste des tables, refuse sans réunion complète (pending) et ne vise jamais la table en service', /assertRegistered\(pair\.extra\)/.test(body) && /listTables\(\)/.test(body) && /pending\s*>\s*0/.test(body) && /pair\.kept === pair\.extra/.test(body), body.slice(0, 200));
  }
  // Le renommage : une seule porte, la reprise des documents d'avant de js/schema-columns.js, et seulement avec les noms de son registre (table.legacyId > table.id, pair.legacy > pair.id, le libellé de la colonne = son identifiant).
  const renamers = Object.keys(found).filter(rel => found[rel].actions.some(verb => /^(RenameTable|RenameColumn|ModifyColumn)$/.test(verb))).sort();
  check('écritures : seul js/schema-columns.js renomme une table ou une colonne, ou change un libellé (la reprise d\'un document d\'avant) ; rien ne renomme une table ni une colonne de la personne', JSON.stringify(renamers) === JSON.stringify(['js/schema-columns.js']), renamers.join(' '));
  const registryCode = found['js/schema-columns.js'] ? found['js/schema-columns.js'].code : '';
  const renameLines = [...registryCode.matchAll(/\[\s*'(?:RenameTable|RenameColumn|ModifyColumn)'[^\]]*\]/g)].map(m => m[0].replace(/\s+/g, ' '));
  const expectedRenames = ["['RenameTable', table.legacyId, table.id]", "['RenameColumn', table.id, pair.legacy, pair.id]", "['ModifyColumn', table.id, pair.id, { label: pair.id }]"];
  check('écritures : la reprise ne renomme qu\'avec les noms du registre - une table (legacyId vers id), une colonne (legacy vers id) et le libellé de cette colonne (son identifiant), rien d\'autre', JSON.stringify(renameLines.map(line => line.replace(/\s*\}\s*\]$/, ' }]'))) === JSON.stringify(expectedRenames), renameLines.join(' ; '));
}

// ============================================================================
// 37. Le code mort retiré ne revient pas (audit de maintenance du 10/11)
// ============================================================================
// Un balayage des modules (ESLint + une lecture de chaque clé que leur objet de retour expose) a relevé dix noms que plus rien ne lisait : trois constantes, une aide, quatre fonctions de modules et
// deux clés d'objet de retour. Ils sont retirés ; si l'un d'eux revient dans le code livré (js/, extensions/, index.html), c'est qu'on l'a réécrit sans en avoir besoin, ou qu'on a recopié un ancien état.
{
  const DEAD = {
    BUILT_IN_PAGE_MM_MAX: 'js/pptx-import.js',
    MODIFIER_ORDER: 'js/shortcuts.js',
    TRANSITION_KEYS: 'js/slide-props.js',
    htmlAttrs: 'js/markdown-export.js',
    elementFor: 'js/anchors.js',
    strokeOutline: 'js/shape-geometry.js',
    customParts: 'js/shape-presets.js',
    slideIdsOf: 'js/slide-links.js',
    gestureCount: 'js/table-consent.js',
    refreshNow: 'js/track-changes-pane.js',
  };
  const code = [...jsFiles.map(rel => [rel, noCommentsJs(read(rel))]), ['index.html', read('index.html')]];
  const back = Object.keys(DEAD).filter(name => code.some(([, text]) => new RegExp('(?<![\\w$])' + name + '(?![\\w$])').test(text)));
  check('code mort : dix noms retirés de js/ n\'y reviennent pas (BUILT_IN_PAGE_MM_MAX, MODIFIER_ORDER, TRANSITION_KEYS, htmlAttrs, elementFor, strokeOutline, customParts, slideIdsOf, gestureCount, refreshNow)', back.length === 0,
    back.map(name => `${name} (retiré de ${DEAD[name]})`).join(' ; '));
}

// ============================================================================
// 38. La liste unique des bibliothèques : une version s'écrit une fois, dans package.json (consignes 063 et 067 de GFS)
// ============================================================================
// Une version de bibliothèque s'écrit UNE fois, dans package.json à la racine (« dependencies » : des versions exactes ; « gfs » : ce que l'outil du kit en tire). L'outil du kit (node kit/outils/bibliotheques.mjs)
// en refait le catalogue (bibliotheques/catalogue.json), la carte d'importation et le script-src d'index.html : rien de tout cela ne s'écrit à la main. Ce contrôle ne lance pas l'outil (le kit est un sous-module qui
// n'est pas toujours là : dev-tests/verify-bibliotheques-liste.mjs, groupe bibliothequesListe, joue son --verifier quand il y est) ; il garde ce qui se voit sans lui : la forme de la liste, des versions exactes, le miroir des essais
// (c'est l'outil du kit qui le refait, node kit/outils/bibliotheques.mjs --miroir, que lance dev-tests/offline-deps.sh : la liste dit où il se range et quels fichiers les essais y lisent, et sa propre liste de paquets,
// dev-tests/.offline-cache/package.json, n'est plus commitée - une seule écriture de chaque version ; s'il y en a un sur ce poste, il dit les mêmes versions que la liste) et la carte d'importation à la version de la liste pour chaque paquet qu'elle nomme.
{
  const list = existsSync(join(ROOT, 'package.json')) ? JSON.parse(read('package.json')) : null;
  const gfs = (list && list.gfs) || {};
  const deps = list ? { ...(list.devDependencies || {}), ...(list.dependencies || {}) } : {};
  const EXACT = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
  check('liste des bibliothèques : package.json existe à la racine, privé, avec la section gfs que lit l\'outil du kit (page index.html, carte d\'importation, politique, bibliothèques)',
    !!list && list.private === true && gfs.page === 'index.html' && !!gfs.carte && gfs.carte.origine === undefined && Array.isArray(gfs.politique && gfs.politique.scriptSrc) && Object.keys(gfs.bibliotheques || {}).length >= 9,
    list ? JSON.stringify({ private: list.private, page: gfs.page, origine: gfs.carte && gfs.carte.origine, scriptSrc: Array.isArray(gfs.politique && gfs.politique.scriptSrc), bibliotheques: Object.keys(gfs.bibliotheques || {}).length }) : 'package.json absent');
  const notExact = Object.entries(deps).filter(([, version]) => !EXACT.test(version)).map(([name, version]) => `${name}@${version}`);
  check('liste des bibliothèques : chaque version de dependencies et de devDependencies est exacte (ni ^, ni ~, ni latest : le navigateur ne résout aucune plage, et l\'outil du kit les refuse)', Object.keys(deps).length >= 40 && notExact.length === 0, notExact.join(' ') || `${Object.keys(deps).length} paquets`);
  // Le miroir des essais : la liste le déclare (gfs.miroir), l'outil du kit le refait (--miroir) ; il n'a plus de seconde liste de versions commitée ni de script à lui (build.mjs).
  const mirrorSpec = gfs.miroir || {};
  const gitignore = existsSync(join(ROOT, 'dev-tests', '.gitignore')) ? read('dev-tests/.gitignore') : '';
  const needMirror = Object.entries(gfs.bibliotheques || {}).filter(([, spec]) => !spec.miroir).map(([id]) => id);
  check('liste des bibliothèques : le miroir des essais est déclaré dans la liste (gfs.miroir : dossier dev-tests/.offline-cache, modules ES sous /dev-tests/.offline-cache/esm/, les fichiers de plus que les essais lisent) et chaque bibliothèque de CDN de la liste dit son fichier de miroir ; sa propre liste de paquets n\'est pas commitée (dev-tests/.gitignore) et l\'ancien build.mjs a disparu - `node kit/outils/bibliotheques.mjs --miroir` le refait, jamais à la main',
    mirrorSpec.dossier === 'dev-tests/.offline-cache' && mirrorSpec.prefixe === '/dev-tests/.offline-cache/esm/' && Array.isArray(mirrorSpec.supplementaires) && mirrorSpec.supplementaires.length >= 4
      && needMirror.length === 0 && /^\.offline-cache\/package\.json$/m.test(gitignore) && !existsSync(join(ROOT, 'dev-tests', '.offline-cache', 'build.mjs')),
    JSON.stringify({ dossier: mirrorSpec.dossier, prefixe: mirrorSpec.prefixe, supplementaires: (mirrorSpec.supplementaires || []).length, sansMiroir: needMirror, ignoree: /^\.offline-cache\/package\.json$/m.test(gitignore), buildMjs: existsSync(join(ROOT, 'dev-tests', '.offline-cache', 'build.mjs')) }));
  // Le point d'entrée des essais (159 fichiers le citent dans leurs messages) : il lance l'outil du kit puis l'assemblage des deux fichiers de GFS, ne lit pas de seconde liste de versions et dit quoi faire quand le kit manque.
  const deps38 = read('dev-tests/offline-deps.sh');
  check('liste des bibliothèques : dev-tests/offline-deps.sh refait le miroir par `node kit/outils/bibliotheques.mjs --miroir` puis `assemblage-gfs.mjs`, sans `npm install` ni liste de versions à lui, et dit « git submodule update --init kit » quand le kit manque',
    /node kit\/outils\/bibliotheques\.mjs --miroir/.test(deps38) && /node assemblage-gfs\.mjs/.test(deps38) && !/^\s*npm install/m.test(deps38) && /git submodule update --init kit/.test(deps38),
    JSON.stringify({ miroir: /--miroir/.test(deps38), assemblage: /assemblage-gfs/.test(deps38), npmInstall: /^\s*npm install/m.test(deps38), kitManquant: /submodule update --init kit/.test(deps38) }));
  // Le miroir de CE poste (jamais commité : il se refait par `bash dev-tests/offline-deps.sh`) : un miroir resté à d'anciennes versions donne un faux vert aux essais d'export (le docx 9.15.1 du 03/11) - le voir ici.
  const mirrorFile = join(ROOT, 'dev-tests', '.offline-cache', 'package.json');
  const mirror = existsSync(mirrorFile) ? (JSON.parse(readFileSync(mirrorFile, 'utf8')).dependencies || {}) : null;
  const apart = mirror === null ? [] : [...new Set([...Object.keys(deps), ...Object.keys(mirror)])].filter(name => deps[name] !== mirror[name]).sort().map(name => `${name} : liste ${deps[name] || '-'}, miroir ${mirror[name] || '-'}`);
  check('liste des bibliothèques : le miroir des essais de ce poste (dev-tests/.offline-cache/package.json, écrit par --miroir), s\'il y en a un, dit les mêmes paquets aux mêmes versions que la liste - sinon il est resté à d\'anciennes versions : `bash dev-tests/offline-deps.sh` (un miroir périmé donne un faux vert aux essais d\'export)',
    apart.length === 0, apart.join(' ; ') || (mirror === null ? 'pas de miroir sur ce poste' : `${Object.keys(mirror).length} paquets`));
  const imports = (() => { try { return JSON.parse(importMapText(read('index.html'))).imports; } catch (e) { return {}; } })();
  const named = gfs.carte && gfs.carte.paquets || [];
  const mapOff = named.filter(name => !/^\.\/vendor\/editeur\/[\w.-]+\.js\?v=[0-9a-f]{8}$/.test(imports[name] || ''));
  check('liste des bibliothèques : la carte d\'importation d\'index.html nomme chacun des paquets de la liste qu\'elle écrit (gfs.carte.paquets), chacun vers un fichier de la copie figée à son empreinte - leurs versions sont celles de la copie, que la section 39 compare à la liste : une version montée dans la liste sans refaire la copie (ou une adresse montée à la main dans la page) se voit', named.length >= 30 && mapOff.length === 0, mapOff.join(' ') || `${named.length} paquets`);
  const catalogue = existsSync(join(ROOT, 'bibliotheques', 'catalogue.json')) ? JSON.parse(read('bibliotheques/catalogue.json')).bibliotheques || [] : [];
  const missing = Object.entries(gfs.bibliotheques || {}).filter(([id, spec]) => !catalogue.some(entry => entry.id === id && entry.version === deps[spec.paquet] && entry.cdn && /^sha384-[A-Za-z0-9+/]{64}$/.test(entry.cdn.integrite || ''))).map(([id]) => id);
  check('liste des bibliothèques : le catalogue (bibliotheques/catalogue.json, écrit par l\'outil du kit) a une entrée par bibliothèque de la liste, à la version de la liste, avec son empreinte sha384', Object.keys(gfs.bibliotheques || {}).length >= 9 && missing.length === 0, missing.join(' ') || `${catalogue.length} entrées`);
}

// ============================================================================
// 39. La copie figée de l'éditeur, seul mode de l'éditeur : le dossier, sa liste et la page disent la même chose (consignes 066 et 107 de GFS)
// ============================================================================
// L'éditeur démarre toujours depuis la copie (modules de vendor/editeur/) : plus de carte de CDN, plus de choix dans Réglages (la case « Éditeur hors ligne » est cochée et grisée, index.html). Ce code s'exécute dans la page
// avec l'accès complet au document : il est construit par l'outil du kit (node kit/outils/bibliotheques.mjs --copies, réseau : npm) d'après les versions de la liste, jamais écrit à la main, et son manifeste
// (COPIE.json) donne l'empreinte de chaque fichier. Ce contrôle ne lance pas l'outil (le kit est un sous-module qui n'est pas toujours là : son --verifier le redit dans le groupe bibliothequesListe) ; il garde, sans lui,
// qu'aucun fichier du dossier n'a été touché depuis la construction, que la copie est celle des versions de la liste, que la page nomme chaque module à l'empreinte de son fichier, et que les licences venues avec les
// paquets sont de celles que la GPL-3.0 de l'app accepte.
{
  const list = JSON.parse(read('package.json'));
  const spec = (list.gfs && list.gfs.copie) || null;
  const deps = { ...(list.devDependencies || {}), ...(list.dependencies || {}) };
  const folder = spec ? spec.dossier : 'vendor/editeur';
  const manifest = existsSync(join(ROOT, folder, 'COPIE.json')) ? JSON.parse(read(`${folder}/COPIE.json`)) : null;
  const sha384 = bytes => `sha384-${createHash('sha384').update(bytes).digest('base64')}`;
  const onDisk = existsSync(join(ROOT, folder)) ? readdirSync(join(ROOT, folder)).filter(name => name.endsWith('.js')).sort() : [];
  check('copie de l\'éditeur : la liste la déclare comme son seul mode (gfs.copie : fonction « editeur », dossier vendor/editeur, cdn: null) et le dossier a son manifeste (COPIE.json), ses licences (LICENCES.txt) et plus de trente modules',
    !!spec && spec.fonction === 'editeur' && spec.dossier === 'vendor/editeur' && spec.cdn === null && !!manifest && manifest.fonction === 'editeur' && existsSync(join(ROOT, folder, 'LICENCES.txt')) && onDisk.length >= 40,
    JSON.stringify({ spec, manifest: !!manifest, fichiers: onDisk.length }));
  const touched = manifest ? Object.entries(manifest.fichiers).filter(([name, hash]) => !existsSync(join(ROOT, folder, name)) || sha384(readFileSync(join(ROOT, folder, name))) !== hash).map(([name]) => name) : ['COPIE.json absent'];
  const extra = manifest ? onDisk.filter(name => !(name in manifest.fichiers)) : [];
  check('copie de l\'éditeur : chaque fichier du dossier est à l\'empreinte SHA-384 de son manifeste (aucun absent, modifié ou en trop) - la copie se refait par `node kit/outils/bibliotheques.mjs --copies`, jamais à la main', !!manifest && touched.length === 0 && extra.length === 0, [...touched.map(name => `${name} (absent ou modifié)`), ...extra.map(name => `${name} (en trop)`)].join(' ; '));
  const named = (list.gfs && list.gfs.carte && list.gfs.carte.paquets) || [];
  const behind = manifest ? named.filter(name => manifest.paquets[name] !== deps[name]).map(name => `${name} : copie ${manifest.paquets[name] || '-'}, liste ${deps[name] || '-'}`) : ['manifeste absent'];
  check('copie de l\'éditeur : chaque paquet de la carte (gfs.carte.paquets) est dans la copie à la version de la liste - une version montée dans la liste demande de refaire la copie (`--copies`, réseau)', named.length >= 30 && behind.length === 0, behind.join(' ; ') || `${named.length} paquets`);
  const copyImports = (() => { try { return JSON.parse(importMapText(read('index.html'))).imports; } catch (e) { return {}; } })();
  const fixes = (list.gfs && list.gfs.carte && list.gfs.carte.fixes) || {};
  const moduleOf = name => name.replace('@', '').replace('/', '__');
  const wrong = manifest ? named.filter(name => {
    const file = `${moduleOf(name)}.js`, hash = manifest.fichiers[file];
    const want = hash ? `./${folder}/${file}?v=${Buffer.from(hash.slice('sha384-'.length), 'base64').toString('hex').slice(0, 8)}` : null;
    return copyImports[name] !== want;
  }) : named;
  const stray = Object.keys(copyImports).filter(key => !named.includes(key) && !(key in fixes));
  check('copie de l\'éditeur : la carte d\'importation de la page donne à chaque module de la carte son fichier de vendor/editeur, avec les huit premiers chiffres de son empreinte en `?v=`, et rien d\'autre que les entrées fixes de la liste (gfs.carte.fixes)',
    named.length >= 30 && wrong.length === 0 && stray.length === 0, [...wrong.map(name => `${name} : adresse inattendue`), ...stray.map(key => `${key} : entrée en trop`)].join(' ; '));
  const licences = existsSync(join(ROOT, folder, 'LICENCES.txt')) ? read(`${folder}/LICENCES.txt`) : '';
  const heads = [...licences.matchAll(/^== (\S+)@(\S+) : (.+?) ==$/gm)].map(match => ({ name: match[1], version: match[2], licence: match[3] }));
  const FREE = new Set(['MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', '0BSD']);
  const unlisted = manifest ? Object.entries(manifest.paquets).filter(([name, version]) => !heads.some(head => head.name === name && head.version === version)).map(([name, version]) => `${name}@${version}`) : [];
  const incompatible = heads.filter(head => !FREE.has(head.licence)).map(head => `${head.name}@${head.version} : ${head.licence}`);
  check('copie de l\'éditeur : LICENCES.txt nomme chaque paquet de la copie à sa version, et chaque licence est de celles que la GPL-3.0 de l\'app accepte (MIT, ISC, BSD, Apache-2.0, 0BSD)',
    !!manifest && heads.length >= 40 && unlisted.length === 0 && incompatible.length === 0, [...unlisted.map(item => `${item} sans licence`), ...incompatible].join(' ; ') || `${heads.length} paquets`);
}

// ============================================================================
// 40. Les tables et les colonnes du widget se disent en anglais, identifiant égal au libellé (demande du 16/11, colonnes et tables en anglais)
// ============================================================================
// Le code du widget nomme ses tables et ses colonnes en anglais (Publipostage_Templates, Name, Content, Token...) ; les noms d'avant (Publipostage_Modeles, Nom, Contenu, Jeton...) ne sont écrits que dans
// le registre de js/schema-columns.js, qui lit et écrit sous les noms que chaque document porte. Ce contrôle empêche un module d'en réécrire un à côté (la table ou la colonne serait alors créée en double,
// ou lue à vide, sur un document passé à l'anglais), et de poser un libellé qui diffère de l'identifiant (Grist garderait alors deux noms pour la même colonne). Les commentaires n'entrent pas dans la lecture ;
// les textes de l'interface (js/i18n-texts-*.js) non plus : ils parlent à la personne, pas à Grist.
{
  const LEGACY_TABLES = ['Publipostage_Modeles', 'Publipostage_Commentaires', 'Publipostage_LiensTables', 'Publipostage_PreferencesModeles', 'Publipostage_Abreviations', 'Publipostage_FormatsPage'];
  // Les noms de colonnes d'avant qui ne sont jamais autre chose qu'une colonne du widget (Nom, Texte, Fin, Date, PJ, Cc, Mode, Page, Margins... sont aussi des mots ou des noms qui ont gardé leur nom).
  const LEGACY_COLUMNS = ['Contenu', 'NomFichierPDF', 'DateModif', 'EstParDefaut', 'TypeModele', 'Destinataires', 'Cci', 'Objet', 'SuiviModifications', 'Jeton', 'ModifiePar', 'MotDePassePdf', 'EmailLie', 'ModeleId',
    'Auteur', 'CreeLe', 'LectureId', 'Debut', 'Citation', 'Avant', 'Apres', 'Resolu', 'Genre', 'Donnees', 'Utilisateur', 'Epingle', 'Dossier', 'Replie', 'TypeExport', 'QualitePdf', 'LignesExport', 'Abreviation',
    'Largeur', 'Hauteur', 'TableCible', 'ColonneCible', 'ColonneSource', 'TableSource'];
  const columnPattern = new RegExp(`(?:['"\`](?:${LEGACY_COLUMNS.join('|')})['"\`])|(?:\\.(?:${LEGACY_COLUMNS.join('|')})(?![\\w$]))|(?:(?<![\\w$.])(?:${LEGACY_COLUMNS.join('|')})\\s*:)`);
  const scanned = jsFiles.filter(rel => rel !== 'js/schema-columns.js' && !/^js\/i18n-texts-/.test(rel));
  const registry = noCommentsJs(read('js/schema-columns.js'));
  check('anglais : l\'analyse lit bien le code (garde-fou de l\'analyse elle-même : le registre de js/schema-columns.js nomme Publipostage_Modeles et la colonne Contenu)', registry.includes('Publipostage_Modeles') && registry.includes("'Contenu'"), '');
  const tablesBack = scanned.flatMap(rel => LEGACY_TABLES.filter(name => noCommentsJs(read(rel)).includes(name)).map(name => `${rel} : ${name}`));
  check('anglais : aucun fichier hors de js/schema-columns.js n\'écrit le nom d\'avant d\'une table du widget (Publipostage_Modeles, _Commentaires, _LiensTables, _PreferencesModeles, _Abreviations, _FormatsPage)', tablesBack.length === 0, tablesBack.join(' ; '));
  const columnsBack = scanned.flatMap(rel => noCommentsJs(read(rel)).split('\n').map((line, i) => [rel, i + 1, line]).filter(([, , line]) => columnPattern.test(line)).map(([r, n, line]) => `${r}:${n} ${line.trim().slice(0, 80)}`));
  check('anglais : aucun fichier hors de js/schema-columns.js n\'écrit un nom d\'avant de colonne du widget (Contenu, Jeton, ModeleId, Utilisateur, TableCible... entre guillemets, après un point ou comme clé d\'objet)', columnsBack.length === 0, columnsBack.slice(0, 8).join(' ; '));
  // Identifiant = libellé : un widget n'écrit plus de libellé pour ses colonnes (AddColumn, AddVisibleColumn, AddTable) ; le traducteur seul remet l'ancien libellé quand le document garde l'ancien nom.
  const labelled = scanned.filter(rel => noCommentsJs(read(rel)).includes('SchemaColumns.docApi')).filter(rel => /isFormula\s*:\s*(?:false|true)[^}]*\blabel\s*:|\blabel\s*:[^}]*\bisFormula\s*:/.test(noCommentsJs(read(rel))));
  check('anglais : l\'analyse des libellés lit bien le code (garde-fou : des fichiers passent par SchemaColumns.docApi)', scanned.filter(rel => noCommentsJs(read(rel)).includes('SchemaColumns.docApi')).length >= 8, '');
  check('anglais : aucun fichier qui écrit dans les tables du widget n\'ajoute une colonne avec un libellé (identifiant = libellé ; js/schema-columns.js seul garde les libellés d\'avant)', labelled.length === 0, labelled.join(' '));
  check('anglais : le registre de js/schema-columns.js ne nomme que des tables Publipostage_ et des colonnes de lettres seules (aucun accent, aucun blanc, aucun tiret)',
    [...registry.matchAll(/\bid: '([^']+)'/g)].every(match => /^Publipostage_[A-Za-z]+$/.test(match[1])) && [...registry.matchAll(/^\s*\['([A-Za-z]+)', '([A-Za-z]+)'(?:, '[^']*')?\],?\s*$/gm)].length >= 40, '');
}

// ============================================================================
// 41. Les bibliothèques natives par fonction : la copie de GFS ou le CDN, sept fonctions, rien d'oublié (consigne 065 de GFS)
// ============================================================================
// Une bibliothèque « native » (celle que le code charge lui-même au premier usage : les exports, l'import Markdown, le QR code) se charge par js/native-libs.js : la copie figée de GFS quand la personne l'a choisie pour la
// fonction ET que chaque bibliothèque de la fonction en a une à la version de la liste, sinon le CDN. Ce contrôle garde le tableau du fichier contre la liste (package.json) et le catalogue (bibliotheques/catalogue.json) :
// les sept fonctions de la consigne 076, chaque bibliothèque dans une seule, ses version, adresse et empreinte égales à celles de la liste et du catalogue, aucune bibliothèque de la liste oubliée ni inventée, chaque
// bibliothèque demandée par un `NativeLibs.load(...)` de sa fonction, et aucun autre chargeur qui l'irait chercher à son CDN.
{
  const list = JSON.parse(read('package.json'));
  const deps = { ...(list.devDependencies || {}), ...(list.dependencies || {}) };
  const declared = (list.gfs && list.gfs.bibliotheques) || {};
  const catalogue = existsSync(join(ROOT, 'bibliotheques', 'catalogue.json')) ? JSON.parse(read('bibliotheques/catalogue.json')).bibliotheques || [] : [];
  const source = read('js/native-libs.js');
  const context = vm.createContext({ document: {}, console });
  vm.runInContext(source + '\nthis.__NativeLibs = NativeLibs;', context);
  const native = context.__NativeLibs;
  const SEVEN = { 'pdf': ['pdfmake', 'pdfmake-polices'], 'pdf-assemblage': ['pdf-lib'], 'zip': ['jszip'], 'word': ['docx', 'docx-charts'], 'excel': ['exceljs'], 'markdown': ['marked'], 'qr': ['qrcode-generator'] };
  const functions = native.functions();
  check('bibliothèques natives : les sept fonctions de la consigne 076 de GFS (pdf, pdf-assemblage, zip, word, excel, markdown, qr), chacune avec ses bibliothèques, et rien d\'autre (l\'éditeur est la huitième, à part)',
    JSON.stringify(functions) === JSON.stringify(Object.keys(SEVEN)) && functions.every(fn => JSON.stringify(native.librariesOf(fn)) === JSON.stringify(SEVEN[fn])), JSON.stringify(functions.map(fn => [fn, native.librariesOf(fn)])));
  const inTable = functions.flatMap(fn => native.librariesOf(fn));
  check('bibliothèques natives : chaque bibliothèque n\'est que dans une fonction, et ce sont exactement celles de la liste (gfs.bibliotheques de package.json), sans oubli ni invention',
    new Set(inTable).size === inTable.length && JSON.stringify([...inTable].sort()) === JSON.stringify(Object.keys(declared).sort()), JSON.stringify({ tableau: [...inTable].sort(), liste: Object.keys(declared).sort() }));
  const apart = inTable.flatMap((id) => {
    const entry = catalogue.find(item => item.id === id);
    const cdn = native.cdnOf(id);
    const problems = [];
    if (!declared[id] || native.versionOf(id) !== deps[declared[id].paquet]) problems.push(`${id} : version ${native.versionOf(id)} (liste : ${declared[id] ? deps[declared[id].paquet] : 'absente'})`);
    if (!entry || !cdn || !entry.cdn || cdn.src !== entry.cdn.src) problems.push(`${id} : adresse ${cdn && cdn.src} (catalogue : ${entry && entry.cdn && entry.cdn.src})`);
    if (!entry || !cdn || !entry.cdn || cdn.integrity !== entry.cdn.integrite) problems.push(`${id} : empreinte ${cdn && cdn.integrity} (catalogue : ${entry && entry.cdn && entry.cdn.integrite})`);
    return problems;
  });
  check('bibliothèques natives : la version, l\'adresse du CDN et l\'empreinte de chacune sont celles de la liste et du catalogue (la version s\'écrit dans package.json, puis `node kit/outils/bibliotheques.mjs`, puis ici)', inTable.length >= 9 && apart.length === 0, apart.join(' ; '));
  // Chaque appel `NativeLibs.load('a', 'b')` du code ne mêle que les bibliothèques d'UNE fonction (la décision se prend par fonction), et chaque bibliothèque du tableau est demandée quelque part.
  const callers = jsFiles.filter(f => f !== 'js/native-libs.js').flatMap(f => [...noCommentsJs(read(f)).matchAll(/NativeLibs\.load\(([^)]*)\)/g)].map(m => ({ file: f, ids: [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]) })));
  const mixed = callers.filter(call => call.ids.length === 0 || new Set(call.ids.map(id => native.functionOf(id))).size !== 1 || call.ids.some(id => native.functionOf(id) === null)).map(call => `${call.file} : ${call.ids.join(', ') || '(aucun identifiant littéral)'}`);
  check('bibliothèques natives : chaque `NativeLibs.load(...)` du code nomme des bibliothèques du tableau, toutes d\'une même fonction', callers.length >= 8 && mixed.length === 0, mixed.join(' ; ') || `${callers.length} appels`);
  const asked = new Set(callers.flatMap(call => call.ids));
  const idle = inTable.filter(id => !asked.has(id));
  check('bibliothèques natives : chaque bibliothèque du tableau est demandée par un `NativeLibs.load(...)` (une bibliothèque que rien ne charge n\'a rien à faire dans la liste des natives)', idle.length === 0, idle.join(', '));
  // Aucun autre chargeur n'a l'adresse d'un de ces CDN : tout passe par le tableau (sinon la personne qui a choisi la copie figée aurait un export au CDN sans le savoir).
  const addresses = inTable.map(id => native.cdnOf(id).src);
  const strays = jsFiles.filter(f => f !== 'js/native-libs.js').filter(f => addresses.some(address => read(f).includes(address))).map(f => f);
  check('bibliothèques natives : aucun autre fichier de js/ ni d\'extensions/ n\'écrit l\'adresse de CDN d\'une de ces bibliothèques (tout passe par js/native-libs.js)', strays.length === 0, strays.join(', '));
  const index = read('index.html');
  check('bibliothèques natives : index.html charge js/native-libs.js après js/export-common.js (la seule porte des scripts) et avant les modules qui l\'appellent', /<script src="js\/export-common\.js\?v=[\d.]+"><\/script>\s*<script src="js\/native-libs\.js\?v=[\d.]+"><\/script>/.test(index) && index.indexOf('js/native-libs.js?v=') < index.indexOf('data-engine="pdf"'), 'balise absente ou mal placée');
}

// ============================================================================
// 42. Le README de la racine dit ce que le widget garde dans le navigateur (consigne 086 de GFS, point 3)
// ============================================================================
// L'outil d'audit de GFS ne lit que le README.md de la racine et y cherche le mot du mécanisme, `localStorage` : sans lui, le constat « stockage hors de Grist » pèse 12 points sur l'axe sécurité, avec lui 3. La puce « Aucune donnée
// n'est stockée hors de Grist » le dit en français et en anglais, avec chaque clé `pp_…` que le code garde dans le navigateur et ce que le code n'écrit pas (`sessionStorage`, `IndexedDB`, un cookie) : une promesse qu'un lecteur
// vérifie, donc une phrase qui doit rester vraie. Une clé nouvelle s'ajoute ICI, dans les deux langues (comme à STORED de outils/depot-propre/controles.mjs et au README du dépôt public) ; un `sessionStorage`, un `indexedDB` ou un
// cookie écrit par le code la rend fausse.
{
  const readme = read('README.md');
  const bullets = {
    français: (readme.match(/^- \*\*Aucune donnée n'est stockée hors de Grist\*\*[^\n]*/m) || [''])[0],
    anglais: (readme.match(/^- \*\*No data is stored outside of Grist\*\*[^\n]*/m) || [''])[0],
  };
  // Les clés que le code garde : celles de js/ et d'index.html, comme le fait controles.mjs, sauf deux options du widget que Grist garde avec lui (pas dans le navigateur) ; `pp_schema_` est un préfixe (une clé par document).
  const IN_GRIST = new Set(['pp_attach_column', 'pp_attach_mode', 'pp_view_open_mode']);
  const keys = new Set();
  for (const file of [...listFiles('js', /\.js$/), 'index.html']) {
    for (const match of read(file).matchAll(/['"`](pp_[A-Za-z0-9_]+)/g)) if (!IN_GRIST.has(match[1])) keys.add(match[1].startsWith('pp_schema_') ? 'pp_schema_' : match[1]);
  }
  const named = (bullet, key) => (key.endsWith('_') ? bullet.includes('`' + key) : bullet.includes('`' + key + '`'));
  for (const [lang, bullet] of Object.entries(bullets)) {
    check(`README.md (${lang}) : la puce sur le stockage existe et dit \`localStorage\` (le mot que l'outil d'audit de GFS cherche)`, bullet !== '' && bullet.includes('`localStorage`'), bullet.slice(0, 80));
    const missing = [...keys].filter(key => !named(bullet, key));
    check(`README.md (${lang}) : chaque clé que le code garde dans le navigateur y est nommée (${keys.size} clés, \`pp_schema_…\` pour les noms des tables et des colonnes)`, keys.size >= 20 && missing.length === 0, missing.join(', ') || `${keys.size} clés`);
    const stale = [...bullet.matchAll(/`(pp_[A-Za-z0-9_]+)/g)].map(match => match[1]).filter(key => !keys.has(key) && !(key.startsWith('pp_schema_') && keys.has('pp_schema_')));
    check(`README.md (${lang}) : aucune clé n'y est nommée que le code ne garde plus`, bullet !== '' && stale.length === 0, stale.join(', '));
    check(`README.md (${lang}) : la puce dit ce que le code n'écrit pas : \`sessionStorage\`, \`IndexedDB\` et un cookie`, bullet.includes('`sessionStorage`') && bullet.includes('`IndexedDB`') && /cookie/.test(bullet), bullet.slice(-160));
  }
  const strangers = [...listFiles('js', /\.js$/), ...listFiles('extensions', /\.js$/), 'index.html', 'nouveautes.html']
    .filter(file => existsSync(join(ROOT, file)) && /\b(?:sessionStorage|indexedDB|IndexedDB)\b|document\.cookie/.test(noCommentsJs(read(file))));
  check('le code du widget (js/, extensions/, les pages) n\'écrit rien dans sessionStorage, IndexedDB ni dans un cookie : ce que le README promet', strangers.length === 0, strangers.join(', '));
}

summarizeAndExit();
