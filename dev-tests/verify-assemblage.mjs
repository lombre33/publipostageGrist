#!/usr/bin/env node
// LA PUBLICATION ASSEMBLÉE (outils/assembler-publication.mjs, outils/preparer-publication.mjs, .github/workflows/publier-pages.yml ; 30/11, Antoine : « c'est encore lent de fou » à l'ouverture depuis GFS ; « Oui, préparer
// l'assemblage ») : les ~300 scripts et ~80 feuilles de style que index.html demande un par un deviennent une quinzaine de fichiers, SANS que le code change. Ce que les cas vérifient :
//  1. sur de petits arbres écrits pour piéger l'outil : les scripts qui se suivent sont mis bout à bout DANS LE MÊME ORDRE (un fichier qui finit sans point-virgule ni saut de ligne, suivi d'une parenthèse : le
//     séparateur de l'outil l'empêche de devenir un appel), le script en ligne et les groupes de moins de trois scripts ne bougent pas, les originaux restent sur le disque, le bloc de préchargement dit les fichiers
//     assemblés, la mesure seule n'écrit rien, l'arbre déjà assemblé n'est pas réassemblé, le dépôt de développement n'est jamais réécrit ;
//  2. les preuves se prennent en défaut, groupe par groupe (le groupe fautif reste TEL QUEL, l'outil sort en 1, les autres groupes sont assemblés) : directive "use strict", fonction de premier niveau en double,
//     script qui ne se lit pas, feuille avec @import, accolade qui ne se referme pas ; accolades dans une chaîne, un commentaire ou un url() : acceptées ;
//  3. le `typeof Nom` d'un fichier dont `Nom` est déclaré par un fichier PLUS LOIN : mis dans un même morceau, il lève (zone morte de `const`) ou voit une fonction qui n'existe pas encore ; l'outil coupe le morceau avant la
//     déclaration (le 30/11, la première publication a cassé le vrai site avec js/perf-trace.js : `typeof Templates` à plus d'une seconde de page, ce que le banc rapide ne montrait pas) ; un retard de 1,3 s sur le premier
//     morceau le reproduit ; le garde renvoie vers index-brut.html (la page d'avant, les fichiers un par un) quand un morceau lève ou qu'un nom manque ;
//  4. les morceaux : de poids voisins, jamais de petit reste, l'index des fichiers d'origine (assemblage.json : fichier, ligne) retrouve la première ligne de chacun ;
//  5. sur l'arbre réel (outils/preparer-publication.mjs : commentaires retirés puis assemblage) : ~300 scripts en une douzaine de fichiers, ~80 feuilles en quelques-uns, aucun refus, aucun avertissement, ordre et
//     contenu des scripts conservés, les feuilles à part (roboto-fonts.css, loop-marks.css), les moteurs paresseux et les scripts en ligne inchangés, chaque fichier cité existe, le préchargement refait ; un groupe qui
//     échoue à ses preuves laisse un site complet (repli) ;
//  6. l'app DÉMARRE depuis l'arbre assemblé (PP_SITE_OVERLAY, page de test construite sur SON index.html) : l'éditeur s'ouvre, le widget est prêt, aucune erreur de page, AUCUN des scripts d'origine n'est demandé seul,
//     et chaque nom de premier niveau de ces scripts (fonction, classe, const, let, var) existe dans la page : la preuve qu'aucun fichier assemblé ne s'est arrêté en route (une exception à l'exécution d'un fichier
//     stoppe les suivants du même morceau) ni n'a levé dans la zone morte d'un `const`.
// Lancé par run-headless.mjs (groupe Node « assemblage », cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-assemblage.mjs
import { cpSync, existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { acorn } from '../outils/alleger-publication.mjs';
import { preparer } from '../outils/preparer-publication.mjs';

const DEPOT = fileURLToPath(new URL('..', import.meta.url));
const OUTIL = join(DEPOT, 'outils', 'assembler-publication.mjs');
const travail = mkdtempSync(join(tmpdir(), 'assemblage-'));
const lancer = (...args) => spawnSync(process.execPath, [OUTIL, ...args], { encoding: 'utf8' });
const ecrire = (dossier, nom, texte) => { const chemin = join(dossier, nom); mkdirSync(dirname(chemin), { recursive: true }); writeFileSync(chemin, texte); };
const lire = (dossier, nom) => readFileSync(join(dossier, nom), 'utf8');
let compteur = 0;
const monter = (fichiers) => { const dossier = join(travail, 'arbre-' + (++compteur)); mkdirSync(dossier); for (const [nom, texte] of Object.entries(fichiers)) ecrire(dossier, nom, texte); return dossier; };
const balise = nom => '<script src="' + nom + '?v=1"></script>';
const feuille = nom => '<link rel="stylesheet" href="' + nom + '?v=1">';
const preload = noms => '<!-- précharge des scripts : début (essai) -->\n' + noms.map(n => '<link rel="preload" as="script" href="' + n + '?v=1">').join('\n') + '\n<!-- précharge des scripts : fin -->';
const page = (tete, corps) => '<!doctype html><html><head><meta charset="utf-8">' + tete + '</head><body>' + corps + '</body></html>';
// Les scripts d'un arbre, exécutés dans l'ordre dans un même contexte (comme la page : les `const` de premier niveau se voient d'un fichier à l'autre).
// Comme le navigateur : un script qui lève n'arrête pas les suivants (ce qu'un fichier assemblé, lui, fait pour tout ce qui le suit dans le morceau).
const executer = (codes) => { const ctx = vm.createContext({ log: [] }); ctx.window = ctx; ctx.addEventListener = () => {}; for (const code of codes) { try { vm.runInContext(code, ctx); } catch (e) { ctx.log.push('ERREUR ' + e.name); } } return JSON.stringify(ctx.log); };
const balisesDe = (html, motif) => [...html.replace(/<!--[\s\S]*?-->/g, '').matchAll(motif)].map(m => m[1]);
const scriptsDe = html => balisesDe(html, /<script src="([^"?]+)/g).filter(nom => nom !== 'js/assemblage-garde.js');
const feuillesDe = html => balisesDe(html, /<link rel="stylesheet" href="([^"?]+)/g);

// --- L'arbre réel est prêt AVANT que le serveur d'essai ne démarre : il lit PP_SITE_OVERLAY à son chargement ---
const reel = join(travail, 'reel');
const resumeReel = preparer(DEPOT, reel);
const originalReel = readFileSync(join(DEPOT, 'index.html'), 'utf8');
process.env.PP_SITE_OVERLAY = reel;
const { start, seedModels, overlayServed, serveur } = await import('./gfs-page.mjs');
const t = await start({ name: 'verify-assemblage', port: Number(process.env.ASSEMBLAGE_PORT || 9228) });
const { check } = t;

// --- 1. Un petit arbre : l'assemblage, l'ordre, ce qui ne bouge pas ---
const A = 'log.push(\'a\'); var x = 1\n// fin sans saut de ligne';   // pas de point-virgule, pas de saut de ligne final
const B = '(function () { log.push(\'b\' + x); })();\n';                // commence par une parenthèse : sans séparateur, `1 (function…)()`
const C = 'log.push(\'c\');';
const D = 'log.push(\'d\');\n';
const E = 'log.push(\'e\');\n';
const PETIT = {
  'js/a.js': A, 'js/b.js': B, 'js/c.js': C, 'js/d.js': D, 'js/e.js': E,
  'css/roboto-fonts.css': '@font-face { font-family: R; src: url(data:font/woff2;base64,AAAA) }\n',
  'css/a.css': '.a { top: 0 }\n', 'css/b.css': '.b::after { content: "}" }\n.c { background: url(data:image/svg+xml;utf8,<svg>{}</svg>) }\n', 'css/c.css': '/* } */ .d { left: 0 }',
  'css/m.css': '.m { top: 0 }\n',
};
const INDEX = page(
  feuille('css/roboto-fonts.css') + '\n' + feuille('css/a.css') + '\n' + feuille('css/b.css') + '\n' + feuille('css/c.css') + '\n<link rel="stylesheet" href="css/m.css?v=1" media="not all" id="m">\n' + preload(['js/a.js', 'js/b.js', 'js/c.js', 'js/d.js', 'js/e.js']),
  balise('js/a.js') + '\n' + balise('js/b.js') + '\n' + balise('js/c.js') + '\n<script>window.__enLigne = 1;</script>\n' + balise('js/d.js') + '\n' + balise('js/e.js') + '\n');
const petit = monter(Object.assign({ 'index.html': INDEX }, PETIT));
const mesure = lancer(petit);
check('la mesure seule n\'écrit RIEN (index.html et fichiers inchangés, code 0)', mesure.status === 0 && lire(petit, 'index.html') === INDEX && !existsSync(join(petit, 'js/assemblage-01.js')) && !existsSync(join(petit, 'assemblage.json')), mesure.stderr);
const sortie = lancer(petit, '--ecrire');
const html = lire(petit, 'index.html');
check('--ecrire : code 0 ; trois scripts qui se suivent → un fichier, dans la page à leur place', sortie.status === 0 && JSON.stringify(scriptsDe(html)) === JSON.stringify(['js/assemblage-01.js', 'js/d.js', 'js/e.js']), { statut: sortie.status, scripts: scriptsDe(html), erreurs: sortie.stderr });
check('le script en ligne est inchangé, et les deux scripts du groupe de moins de trois restent chacun leur balise', html.includes('<script>window.__enLigne = 1;</script>') && html.includes(balise('js/d.js')) && html.includes(balise('js/e.js')));
const ordreSepare = executer([A, B, C, D, E]);
const assemble = lire(petit, 'js/assemblage-01.js');
check('exécuté en un morceau, le fichier assemblé fait la même chose que les trois scripts l\'un après l\'autre (ASI : « var x = 1 », un commentaire final sans saut de ligne, puis « ( »)', executer([assemble, D, E]) === ordreSepare && ordreSepare === '["a","b1","c","d","e"]', { assemble: executer([assemble, D, E]), separe: ordreSepare });
check('les fichiers d\'origine restent sur le disque (les chargements à la demande les demandent par leur nom)', ['js/a.js', 'js/b.js', 'js/c.js', 'js/d.js', 'js/e.js', 'css/a.css', 'css/b.css', 'css/c.css'].every(nom => existsSync(join(petit, nom))));
check('les trois feuilles qui se suivent → un fichier ; roboto-fonts.css reste à part et AVANT, la feuille à attributs (media, id) reste telle quelle', JSON.stringify(feuillesDe(html)) === JSON.stringify(['css/roboto-fonts.css', 'css/assemblage-01.css', 'css/m.css']) && html.includes('<link rel="stylesheet" href="css/m.css?v=1" media="not all" id="m">'), feuillesDe(html));
const css = lire(petit, 'css/assemblage-01.css');
check('la feuille assemblée contient les trois, dans l\'ordre, avec leurs accolades dans une chaîne, un commentaire et un url()', css.indexOf('.a {') < css.indexOf('.b::after') && css.indexOf('.b::after') < css.indexOf('.d {') && css.includes('content: "}"') && css.includes('<svg>{}</svg>'));
check('le bloc de préchargement dit les fichiers assemblés (un seul), plus les trois d\'origine', balisesDe(html.replace(/<!--(?! précharge)[\s\S]*?-->/g, ''), /<link rel="preload" as="script" href="([^"?]+)/g).join() === 'js/assemblage-01.js' && /précharge des fichiers assemblés : fin/.test(html), html.slice(html.indexOf('<!-- précharge'), html.indexOf('<!-- précharge') + 400));
const manifeste = JSON.parse(lire(petit, 'assemblage.json'));
check('assemblage.json dit, pour chaque fichier assemblé, les fichiers d\'origine et leur première ligne', manifeste.js.length === 1 && manifeste.js[0].contient.map(c => c.fichier).join() === 'js/a.js,js/b.js,js/c.js' && manifeste.js[0].contient.every(c => assemble.split('\n')[c.ligne - 1] === ({ 'js/a.js': A, 'js/b.js': B, 'js/c.js': C }[c.fichier].split('\n')[0])), manifeste.js[0].contient);
const seconde = lancer(petit, '--ecrire');
check('un arbre déjà assemblé ne se réassemble pas (code 1, rien de changé : les fichiers assemblés auraient été mis bout à bout sous les mêmes noms)', seconde.status === 1 && /déjà assemblé/.test(seconde.stderr) && lire(petit, 'index.html') === html && lire(petit, 'js/assemblage-01.js') === assemble, seconde.stderr);
const surDepot = lancer(DEPOT, '--ecrire');
check('l\'outil refuse de réécrire le dépôt de développement (code 2) ; sans dossier ou avec une option inconnue : l\'usage et le code 2', surDepot.status === 2 && /dépôt de développement/.test(surDepot.stderr) && lancer().status === 2 && lancer(petit, '--nimporte').status === 2);

// --- 2. Les preuves se prennent en défaut : le groupe fautif reste tel quel, les autres sont assemblés ---
const fautif = (nom, fichierFautif, extra = {}) => {
  const fichiers = Object.assign({ 'js/a.js': A, 'js/b.js': B, 'js/c.js': C, 'js/f1.js': 'function f1() {}\n', 'js/f2.js': 'log.push(\'f2\');\n', 'js/f3.js': fichierFautif }, extra);
  const dossier = monter(Object.assign({ 'index.html': page('', balise('js/a.js') + balise('js/b.js') + balise('js/c.js') + '<script>1</script>' + balise('js/f1.js') + balise('js/f2.js') + balise('js/f3.js')) }, fichiers));
  const r = lancer(dossier, '--ecrire');
  const h = lire(dossier, 'index.html');
  const intact = ['js/f1.js', 'js/f2.js', 'js/f3.js'].every(f => h.includes(balise(f))) && JSON.stringify(scriptsDe(h)).includes('js/assemblage-01.js') && !/assemblage-02/.test(h);
  check(nom + ' : REFUSÉ (le groupe garde ses balises, l\'autre est assemblé), l\'outil sort en 1', r.status === 1 && /REFUSÉ \(resté tel quel\)/.test(r.stderr) && intact, { statut: r.status, erreurs: r.stderr.slice(0, 300), scripts: scriptsDe(h) });
  return r;
};
fautif('une directive "use strict" (elle changerait le mode de tous les scripts qui suivent dans le morceau)', '"use strict";\nlog.push(\'f3\');\n');
fautif('une fonction de premier niveau qui existe aussi dans un autre fichier (la seconde remplacerait la première dès le début du morceau)', 'function f1() { return 2; }\n');
fautif('un script qui ne se lit pas', 'var x = (;\n');
const cassee = monter({ 'index.html': page(feuille('css/a.css') + feuille('css/b.css') + feuille('css/i.css') + '<style>x{}</style>' + feuille('css/a.css') + feuille('css/b.css') + feuille('css/o.css'), ''), 'css/a.css': '.a { top: 0 }', 'css/b.css': '.b { top: 0 }', 'css/i.css': '@import url(autre.css);\n.i { top: 0 }', 'css/o.css': '.o { top: 0 ' });
const sortieCassee = lancer(cassee, '--ecrire');
check('une feuille avec @import, une accolade qui ne se referme pas : REFUSÉES (leurs groupes gardent leurs balises), code 1', sortieCassee.status === 1 && (sortieCassee.stderr.match(/REFUSÉ \(resté tel quel\)/g) || []).length >= 2 && /@import/.test(sortieCassee.stderr) && /accolade/.test(sortieCassee.stderr) && lire(cassee, 'index.html').includes(feuille('css/i.css')) && lire(cassee, 'index.html').includes(feuille('css/o.css')), sortieCassee.stderr);

// --- 3 bis. `typeof` avant la déclaration : le fichier assemblé est coupé là ---
// 30/11, le jour de la première publication : js/perf-trace.js (le rapport de fluidité) teste `typeof Templates` dès que la page a plus d'une seconde ; dans le même fichier assemblé que js/templates.js, ce `typeof` levait (zone morte)
// et tout ce qui suivait dans le morceau ne s'exécutait pas. Le banc rapide (moins d'une seconde) ne le montrait pas.
const GARDES = monter({ 'index.html': page('', balise('js/g1.js') + balise('js/g2.js') + balise('js/g3.js') + balise('js/g4.js')),
  'js/g1.js': 'function teste() { return typeof Plus + \',\' + typeof tard; }\nlog.push(teste());\n', 'js/g2.js': 'log.push(\'g2\');\n', 'js/g3.js': 'const Plus = 1;\nfunction tard() {}\n', 'js/g4.js': 'log.push(teste());\n' });
const sortieGardes = lancer(GARDES, '--ecrire');
const manifesteGardes = JSON.parse(lire(GARDES, 'assemblage.json'));
const separes = executer(['g1', 'g2', 'g3', 'g4'].map(n => lire(GARDES, 'js/' + n + '.js')));
const enUnMorceau = executer([['g1', 'g2', 'g3', 'g4'].map(n => lire(GARDES, 'js/' + n + '.js')).join(';\n')]);
check('les fichiers séparés disent « undefined,undefined » puis, une fois la déclaration passée, « number,function » ; mis dans UN morceau, le même `typeof` lève (preuve du danger)', separes === '["undefined,undefined","g2","number,function"]' && /ERREUR ReferenceError/.test(enUnMorceau), { separes, enUnMorceau });
check('l\'outil coupe avant la déclaration (g3) : deux morceaux, code 0, et exécutés l\'un après l\'autre ils font comme les fichiers séparés', sortieGardes.status === 0 && manifesteGardes.js.length === 2 && manifesteGardes.js[1].contient[0].fichier === 'js/g3.js' && executer(manifesteGardes.js.map(m => lire(GARDES, m.fichier))) === separes, { statut: sortieGardes.status, morceaux: manifesteGardes.js.map(m => m.contient.map(c => c.fichier)), apres: executer(manifesteGardes.js.map(m => lire(GARDES, m.fichier))) });

// --- 4. Les morceaux ---
const gros = {}; const grosIndex = [];
for (let n = 1; n <= 6; n++) { gros['js/g' + n + '.js'] = 'var big' + n + ' = \'' + 'x'.repeat(210000) + '\';\n'; grosIndex.push(balise('js/g' + n + '.js')); }
const morceaux = monter(Object.assign({ 'index.html': page('', grosIndex.join('\n')) }, gros));
const sortieMorceaux = lancer(morceaux, '--ecrire');
const fichiersMorceaux = readdirSync(join(morceaux, 'js')).filter(n => /^assemblage-\d+\.js$/.test(n)).sort();
const poids = fichiersMorceaux.map(n => lire(morceaux, 'js/' + n).length);
check('6 fichiers de 210 Ko → 3 morceaux de poids voisins, sans petit reste', sortieMorceaux.status === 0 && fichiersMorceaux.length === 3 && Math.max(...poids) - Math.min(...poids) < 5000, { fichiersMorceaux, poids });
const manifesteMorceaux = JSON.parse(lire(morceaux, 'assemblage.json'));
check('assemblage.json retrouve, par sa ligne, le début de chacun des 6 fichiers dans son morceau', manifesteMorceaux.js.length === 3 && manifesteMorceaux.js.every(m => m.contient.every(c => lire(morceaux, m.fichier).split('\n')[c.ligne - 1].startsWith('var big' + c.fichier.match(/g(\d)/)[1] + ' '))), manifesteMorceaux.js.map(m => m.contient));

// --- 5. L'arbre réel ---
const htmlReel = lire(reel, 'index.html');
const originauxReel = scriptsDe(originalReel).filter(n => /^js\//.test(n));
const manifesteReel = JSON.parse(lire(reel, 'assemblage.json'));
const contenus = [].concat(...manifesteReel.js.map(m => m.contient.map(c => c.fichier)));
check('arbre réel : plus de 250 scripts → une vingtaine de fichiers au plus, aucun refus ni avertissement', resumeReel.assemble && resumeReel.assemble.scripts > 250 && resumeReel.assemble.morceauxJs <= 20 && resumeReel.assemble.feuilles > 60 && resumeReel.assemble.morceauxCss <= 6 && !resumeReel.avertissements.length, { assemble: resumeReel.assemble, avertissements: resumeReel.avertissements });
const attenduAssemble = originauxReel.filter(n => !/^js\/export-engines\.js$/.test(n));
const sansAssemblage = scriptsDe(htmlReel).filter(n => !/assemblage-/.test(n));
check('chaque script d\'origine est dans un fichier assemblé OU resté en balise (une seule fois), dans l\'ordre d\'origine', JSON.stringify(scriptsDe(htmlReel).flatMap(n => /assemblage-/.test(n) ? manifesteReel.js.find(m => m.fichier === n).contient.map(c => c.fichier) : [n])) === JSON.stringify(scriptsDe(originalReel)), { originaux: originauxReel.length, assembles: contenus.length });
const sansCommentaires = texte => texte.replace(/<!--[\s\S]*?-->/g, '');
const enLigne = texte => [...sansCommentaires(texte).matchAll(/<script(?![^>]*\ssrc=)[^>]*>[\s\S]*?<\/script>/g)].map(m => m[0]);
const paresseux = texte => [...sansCommentaires(texte).matchAll(/<script type="text\/x-lazy[^>]*><\/script>/g)].map(m => m[0]);
check('les scripts en ligne (dont la carte d\'importation et le départ anticipé) et les moteurs paresseux (`type="text/x-lazy-…"`) sont inchangés au caractère près, dans le même ordre', enLigne(originalReel).length >= 3 && JSON.stringify(enLigne(originalReel)) === JSON.stringify(enLigne(htmlReel)) && paresseux(originalReel).length >= 15 && JSON.stringify(paresseux(originalReel)) === JSON.stringify(paresseux(htmlReel)), { enLigne: enLigne(originalReel).length, paresseux: paresseux(originalReel).length });
check('css/roboto-fonts.css (cherchée par son nom dans document.styleSheets par slide-raster.js) et css/loop-marks.css (media="not all", id) restent des balises à elles', htmlReel.includes(feuille('css/roboto-fonts.css').replace('?v=1', '')) || /<link rel="stylesheet" href="css\/roboto-fonts\.css\?v=[^"]+">/.test(htmlReel), htmlReel.match(/<link[^>]*roboto[^>]*>/));
check('…et la feuille loop-marks garde ses attributs, la feuille du kit reste une balise', /<link rel="stylesheet" href="css\/loop-marks\.css\?v=[^"]+" media="not all" id="pp-loop-marks-css">/.test(htmlReel) && /href="kit\/css\/names-update\.css/.test(htmlReel));
const cites = [...htmlReel.replace(/<!--[\s\S]*?-->/g, '').matchAll(/(?:src|href)="((?:js|css|extensions|vendor|kit|img)\/[^"?#]+)/g)].map(m => m[1]);
check('chaque fichier local que la page cite existe dans l\'arbre publié', cites.length > 20 && cites.every(nom => existsSync(join(reel, nom))), cites.filter(nom => !existsSync(join(reel, nom))));
const precharges = balisesDe(htmlReel.replace(/<!--(?! précharge)[\s\S]*?-->/g, ''), /<link rel="preload" as="script" href="([^"?]+)/g);
check('le bloc de préchargement dit exactement les fichiers assemblés (autant que de balises <script> assemblées)', precharges.length === manifesteReel.js.length && precharges.every(n => /^js\/assemblage-\d+\.js$/.test(n)) && /précharge des fichiers assemblés : fin/.test(htmlReel), precharges);
const bytes = n => readFileSync(join(reel, n)).length;
check('les fichiers assemblés sont allégés : moins de 5,5 Mo de scripts en tout au lieu de ~7,6 Mo (commentaires retirés), et les originaux de l\'arbre publié aussi', manifesteReel.js.reduce((n, m) => n + bytes(m.fichier), 0) < 5500000 && !/L'ouverture du document que GFS désigne/.test(lire(reel, 'js/early-open.js')));
// Un groupe qui échoue : l'arbre publié reste complet.
const repli = join(travail, 'repli');
mkdirSync(repli);
for (const d of ['js', 'css', 'extensions', 'vendor', 'kit', 'img']) if (existsSync(join(DEPOT, d))) cpSync(join(DEPOT, d), join(repli, d), { recursive: true });
writeFileSync(join(repli, 'index.html'), originalReel);
writeFileSync(join(repli, 'js/gfs-link.js'), '"use strict";\n' + readFileSync(join(DEPOT, 'js/gfs-link.js'), 'utf8'));
const sortieRepli = lancer(repli, '--ecrire');
const htmlRepli = lire(repli, 'index.html');
check('un script du premier groupe qui commence par "use strict" : CE groupe reste en balises, les autres sont assemblés, code 1, tous les fichiers cités existent', sortieRepli.status === 1 && htmlRepli.includes(balise('js/gfs-link.js').replace('?v=1', '')) === false && /<script src="js\/gfs-link\.js\?v=[^"]+"><\/script>/.test(htmlRepli) && /<script src="js\/assemblage-\d+\.js/.test(htmlRepli) && [...htmlRepli.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<script src="(js\/[^"?]+)/g)].every(m => existsSync(join(repli, m[1]))), { statut: sortieRepli.status, erreurs: sortieRepli.stderr.slice(0, 300) });
rmSync(repli, { recursive: true, force: true });

// --- 6. L'app démarre depuis l'arbre assemblé ---
const noms = new Set();
const lu = acorn();
for (const fichier of contenus) {
  let ast;
  try { ast = lu.parse(readFileSync(join(DEPOT, fichier), 'utf8'), { ecmaVersion: 'latest', sourceType: 'script' }); } catch { continue; }
  for (const n of ast.body) {
    if ((n.type === 'FunctionDeclaration' || n.type === 'ClassDeclaration') && n.id) noms.add(n.id.name);
    else if (n.type === 'VariableDeclaration') for (const d of n.declarations) if (d.id.type === 'Identifier') noms.add(d.id.name);
  }
}
const { page: pageApp, app } = await t.openPage({ hosted: false, lang: 'fr', seed: seedModels() });
const statut = await app.evaluate(() => (document.getElementById('status-msg') || {}).textContent);
check('l\'éditeur s\'ouvre et le widget est prêt depuis l\'arbre assemblé', /prêt|ready|ouvert|opened|non enregistré|not saved/i.test(statut || ''), statut);
check('le serveur d\'essai a servi les fichiers assemblés (js/assemblage-01.js, css/assemblage-01.css) et la page de test est celle de l\'arbre publié', ['/js/assemblage-01.js', '/css/assemblage-01.css'].every(nom => overlayServed.has(nom)), [...overlayServed].filter(n => /assemblage/.test(n)));
const ressources = await app.evaluate(() => performance.getEntriesByType('resource').map(e => e.name.replace(location.origin, '').replace(/\?.*$/, '')));
const demandesSeules = contenus.filter(nom => ressources.includes('/' + nom));
check('AUCUN des scripts d\'origine n\'est demandé seul au démarrage (ils arrivent par les fichiers assemblés)', demandesSeules.length === 0 && ressources.filter(n => /\/js\/assemblage-\d+\.js/.test(n)).length === manifesteReel.js.length && ressources.includes('/js/assemblage-garde.js'), { seuls: demandesSeules.slice(0, 5), assembles: ressources.filter(n => /assemblage/.test(n)).length });
const manquants = await app.evaluate((liste) => liste.filter((nom) => { try { (0, eval)(nom); return false; } catch (e) { return true; } }), [...noms]);
check('chaque nom de premier niveau des ' + contenus.length + ' scripts (' + noms.size + ' fonctions, classes, const, let, var) existe dans la page : aucun fichier assemblé ne s\'est arrêté en route, aucun n\'a levé dans la zone morte', noms.size > 250 && manquants.length === 0, manquants.slice(0, 10));
const garde = await app.evaluate(() => ({ repli: window.__assemblageRepli || null, erreurs: window.__assemblageErreurs || null, chemin: location.pathname }));
check('démarrage normal : le garde ne renvoie nulle part (pas de repli, aucune erreur relevée par les morceaux, adresse inchangée)', garde.repli === null && Array.isArray(garde.erreurs) && garde.erreurs.length === 0 && garde.chemin === '/_test-harness.html', garde);
check('le garde attend chaque nom de premier niveau des scripts assemblés (au moins les ' + noms.size + ')', !!manifesteReel.garde && manifesteReel.garde.noms >= noms.size && ['"Templates"', '"PerfTrace"', '"GristAPI"'].every(n => lire(reel, 'js/assemblage-garde.js').includes(n)), manifesteReel.garde);
// Aucun `typeof` d'un fichier ne précède, dans le MÊME morceau, la déclaration (fonction, classe, const, let) du nom qu'il teste (recalculé ici, indépendamment de l'outil).
const parcourir = (noeud, fn) => { if (!noeud || typeof noeud.type !== 'string') return; fn(noeud); for (const cle of Object.keys(noeud)) { if (cle === 'type' || cle === 'start' || cle === 'end') continue; const v = noeud[cle]; if (Array.isArray(v)) v.forEach(x => parcourir(x, fn)); else if (v && typeof v.type === 'string') parcourir(v, fn); } };
const fautives = [];
for (const m of manifesteReel.js) {
  const declares = new Map(); const testes = [];
  m.contient.forEach((c, rang) => {
    let ast; try { ast = lu.parse(readFileSync(join(DEPOT, c.fichier), 'utf8'), { ecmaVersion: 'latest', sourceType: 'script' }); } catch { return; }
    for (const n of ast.body) {
      if ((n.type === 'FunctionDeclaration' || n.type === 'ClassDeclaration') && n.id) declares.set(n.id.name, rang);
      else if (n.type === 'VariableDeclaration' && n.kind !== 'var') for (const d of n.declarations) if (d.id.type === 'Identifier') declares.set(d.id.name, rang);
    }
    parcourir(ast, n => { if (n.type === 'UnaryExpression' && n.operator === 'typeof' && n.argument.type === 'Identifier') testes.push({ rang, nom: n.argument.name, fichier: c.fichier }); });
  });
  for (const x of testes) { const j = declares.get(x.nom); if (j !== undefined && j > x.rang) fautives.push(m.fichier + ' : ' + x.fichier + ' teste « ' + x.nom + ' » avant sa déclaration'); }
}
check('arbre réel : aucun `typeof` ne précède, dans le même fichier assemblé, la déclaration du nom qu\'il teste (celui de js/perf-trace.js cassait le vrai site)', fautives.length === 0 && manifesteReel.js.length > 12, fautives.slice(0, 5));

// Une page qui a plus d'une seconde quand le premier morceau s'exécute (un vrai réseau) : le cas du 30/11.
serveur.delaiMs = 1300;
const lente = await t.openPage({ hosted: false, lang: 'fr', seed: seedModels() });
const lenteInfo = await lente.app.evaluate(() => ({ chaud: performance.getEntriesByType('resource').filter(e => /\/js\/assemblage-01\.js/.test(e.name)).map(e => Math.round(e.responseEnd))[0], repli: window.__assemblageRepli || null, erreurs: window.__assemblageErreurs || null, chemin: location.pathname, pret: typeof EditorCore !== 'undefined' && !!(EditorCore.getEditor && EditorCore.getEditor()) }));
const lenteManquants = await lente.app.evaluate((liste) => liste.filter((nom) => { try { (0, eval)(nom); return false; } catch (e) { return true; } }), [...noms]);
check('premier morceau arrivé après plus d\'une seconde (' + lenteInfo.chaud + ' ms) : l\'éditeur est prêt, aucune erreur de morceau, pas de repli, aucun nom manquant', lenteInfo.chaud > 1200 && lenteInfo.pret && lenteInfo.repli === null && lenteInfo.erreurs && lenteInfo.erreurs.length === 0 && lenteManquants.length === 0 && lenteInfo.chemin === '/_test-harness.html', { lenteInfo, manquants: lenteManquants.slice(0, 5) });
serveur.delaiMs = 0;

// Le repli : un morceau qui ne pose pas ses noms (ici le troisième, servi vide) → le garde renvoie vers index-brut.html, l'app démarre fichier par fichier.
const brut = readFileSync(join(reel, 'index-brut.html'), 'utf8').replace('<script src="https://docs.getgrist.com/grist-plugin-api.js"></script>', '<script src="dev-tests/grist-stub.js"></script>');
const replie = await t.openPage({ hosted: false, lang: 'fr', seed: seedModels(), ready: false, before: async (p) => {
  await p.route('**/js/assemblage-03.js*', route => route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: '/* morceau vide : ses noms manquent */\n' }));
  await p.route('**/index-brut.html*', route => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: brut }));
} });
await replie.page.waitForURL(/index-brut\.html/, { timeout: 30000 });
await replie.page.waitForFunction(() => typeof EditorCore !== 'undefined' && EditorCore.getEditor && EditorCore.getEditor() && /prêt|ready/i.test((document.getElementById('status-msg') || {}).textContent || ''), null, { timeout: 60000 });
const replieInfo = await replie.page.evaluate(() => ({ chemin: location.pathname, assembles: [...document.scripts].filter(x => /assemblage-/.test(x.src)).length, seuls: [...document.scripts].filter(x => /\/js\/[^/]+\.js/.test(x.src)).length }));
check('un morceau qui manque ses noms : le garde renvoie vers index-brut.html, l\'éditeur y est prêt, les scripts y sont chargés un par un (plus aucun fichier assemblé)', replieInfo.chemin === '/index-brut.html' && replieInfo.assembles === 0 && replieInfo.seuls > 250, replieInfo);

// La page de test du dépôt reprend l'index du dépôt (les autres groupes la régénèrent aussi à leur démarrage).
writeFileSync(join(DEPOT, '_test-harness.html'), originalReel.replace('<script src="https://docs.getgrist.com/grist-plugin-api.js"></script>', '<script src="dev-tests/grist-stub.js"></script>'));
rmSync(travail, { recursive: true, force: true });
await t.finish();
