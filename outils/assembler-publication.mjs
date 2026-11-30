#!/usr/bin/env node
// Assembler ce qu'on publie : les 296 scripts et les 80 feuilles de style que `index.html` demande un par un deviennent une douzaine de fichiers.
//
// Pourquoi (30/11, Antoine : « c'est encore lent de fou », PDF depuis GFS et Lecture ; mesuré : 436 requêtes au démarrage, 65 une fois assemblés) : sur son réseau chaque requête coûte cher (le premier chargement tient
// 5,6 s, les feuilles de style arrivent trois par trois), et GitHub Pages sert le dépôt tel quel. Au banc (40 ms d'aller-retour, 1,25 Mo/s), la Lecture à froid passe de 3,3 s à 2,1 s, le PDF de 3,5 s à 2,4 s, à cache expiré
// de 1,7 s à 1,4 s ; le gain est plus grand quand les requêtes coûtent plus cher que ce banc. À lancer APRÈS outils/alleger-publication.mjs (commentaires retirés, prouvé) sur une COPIE de l'arbre à publier.
//
// Ce que l'outil fait, et ce qu'il ne fait jamais :
//   - les <script src="js/…"> qui se suivent dans index.html (sans autre chose entre eux, hors commentaires HTML) sont REMPLACÉS par quelques fichiers `js/assemblage-NN.js`, mis bout à bout DANS LE MÊME ORDRE ; les
//     <link rel="stylesheet" href="css/…"> qui se suivent le sont par `css/assemblage-NN.css`. Les scripts en ligne (la politique de sécurité en porte les empreintes), kit/, vendor/, les scripts d'autres sites, les balises
//     qui portent un attribut de plus (`media`, `id`, `defer`…) et `css/roboto-fonts.css` (extensions/diapositives/slide-raster.js la cherche par son nom parmi les feuilles de la page) ne bougent pas.
//   - les fichiers d'origine restent dans l'arbre (les chargements à la demande les demandent par leur nom) ; rien n'est supprimé.
//   - le bloc de préchargement des scripts (outils/precharger-scripts.mjs) devient celui des fichiers assemblés : la politique de sécurité de la page est une balise <meta>, le navigateur ne lit pas la page à l'avance.
//   - les preuves, AVANT d'écrire : chaque script se lit comme un script (acorn) et ne commence par aucune directive `"use strict"` (elle changerait le mode de tout ce qui suit) ; aucune fonction de premier niveau ne
//     porte le même nom dans deux fichiers (la seconde remplacerait la première dès le début du fichier assemblé, avant le code qui s'exécute entre les deux) ; chaque fichier assemblé se lit en un morceau, avec autant d'instructions
//     de premier niveau que ses fichiers en ont chacun suivi de son séparateur (aucune ne se prolonge dans le fichier d'après) ; aucune feuille n'a de `@import` ni de `@charset` ni d'accolade qui ne se referme pas ; les scripts en ligne d'index.html sont identiques au caractère près. Un seul
//     groupe qui échoue à une preuve reste TEL QUEL (ses balises d'origine) et fait sortir l'outil en erreur (code 1) : rien d'à demi fait, le site marche, plus lentement.
//   - `typeof Nom` : séparés, `Nom` n'existe pas tant que SON fichier ne s'est pas exécuté (`typeof` dit « undefined ») ; dans le même morceau, ses `function` existent dès le début du morceau et ses `const`/`let`/`class`
//     sont en zone morte : le `typeof` LÈVE, et tout ce qui suit dans le morceau ne s'exécute pas. Le 30/11, la première publication a cassé le vrai site ainsi (js/perf-trace.js teste `typeof Templates` dès que la
//     page a plus d'une seconde, ce que le banc rapide ne montrait pas). L'outil relève chaque `typeof Nom` d'un fichier dont `Nom` est déclaré (fonction, classe, const, let) par un fichier PLUS LOIN de la même suite,
//     et coupe le morceau avant ce fichier ; il le PROUVE (aucune de ces paires dans un même morceau) avant d'écrire.
//   - le garde : `js/assemblage-garde.js`, après le dernier morceau, renvoie vers `index-brut.html` (la page d'avant l'assemblage, écrite à côté, les fichiers un par un) si un morceau a levé une erreur en s'exécutant
//     (relevée par un enregistreur posé en tête du premier morceau) ou si un nom de premier niveau qu'ils devaient poser manque : un cas qu'aucune preuve n'avait prévu laisse un site lent, pas un site cassé.
//
// Usage :
//   node outils/assembler-publication.mjs <dossier>            mesure seulement : dit ce que ça donnerait, n'écrit RIEN
//   node outils/assembler-publication.mjs <dossier> --ecrire   réécrit index.html de <dossier> et ajoute les fichiers assemblés (une copie de l'arbre à publier, jamais le dépôt de développement lui-même)
//   --liste          ajoute le détail de chaque fichier assemblé
// Code de sortie : 0 tout est assemblé, 1 un groupe n'a pas passé ses preuves (resté tel quel), 2 usage.
// Dépend d'acorn, comme outils/alleger-publication.mjs.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { acorn } from './alleger-publication.mjs';

const DEPOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Le poids visé d'un fichier assemblé (avant compression) : assez gros pour que les requêtes ne comptent plus, assez petits pour qu'un fichier changé ne fasse pas retélécharger tout le reste.
const MORCEAU_JS = 450000;
const MORCEAU_CSS = 220000;
// Des feuilles que des scripts retrouvent par leur nom dans document.styleSheets.
const FEUILLES_A_PART = ['css/roboto-fonts.css'];
// Ce qui sépare deux scripts mis bout à bout : un « ; » seul sur sa ligne (un fichier qui finit par `var x = 1` sans point-virgule, suivi d'un fichier qui commence par `(`, ne deviendrait qu'un appel de `1`).
const avecSeparateur = src => (src.endsWith('\n') ? src : src + '\n') + ';\n';

// Posé en tête du premier morceau de la page : les erreurs d'exécution des morceaux, pour le garde.
const ENREGISTREUR = "(function () { var liste = window.__assemblageErreurs = []; window.addEventListener('error', function (evenement) { var fichier = (evenement && evenement.filename) || ''; if (fichier.indexOf('/js/assemblage-') > -1) liste.push(String(evenement.message || '').slice(0, 200) + ' @' + fichier.slice(fichier.lastIndexOf('/') + 1) + ':' + evenement.lineno); }); })();";

// Le garde (js/assemblage-garde.js), après le dernier morceau de la page : si un morceau a levé une erreur en s'exécutant (`window.__assemblageErreurs`) ou si un nom de premier niveau qu'ils devaient poser manque, la page
// repart sur `index-brut.html` (celle d'avant l'assemblage, les fichiers un par un), avec la même adresse (paramètres et fragment). Une erreur d'`eval` autre qu'un nom absent (politique de sécurité) n'est pas un manque.
const GARDE = `(function () {
  var noms = /*NOMS*/[];
  var erreurs = window.__assemblageErreurs || [];
  var manque = [];
  for (var i = 0; i < noms.length; i++) { try { (0, eval)(noms[i]); } catch (e) { if (e instanceof ReferenceError) manque.push(noms[i]); } }
  if (!erreurs.length && !manque.length) return;
  window.__assemblageRepli = { erreurs: erreurs.slice(0, 5), manque: manque.slice(0, 10) };
  try { console.warn('[assemblage] repli sur la page non assemblée : ' + JSON.stringify(window.__assemblageRepli)); } catch (e) { /* sans console */ }
  location.replace('index-brut.html' + location.search + location.hash);
})();
`;

const empreinte = texte => createHash('sha1').update(texte).digest('hex').slice(0, 10);
const nbLignes = texte => texte.split('\n').length;
const gz = texte => gzipSync(texte, { level: 6 }).length;

// --- les preuves d'un script -------------------------------------------------------------------------------------------------------------------
// { noms: { fonctions, lexicaux, instructions }, ast } ou { raison }.
export function lireScript(src) {
  let ast;
  try { ast = acorn().parse(src, { ecmaVersion: 'latest', sourceType: 'script', allowHashBang: false }); } catch (e) { return { raison: 'ne se lit pas comme un script (' + e.message + ')' }; }
  const premier = ast.body[0];
  if (premier && premier.type === 'ExpressionStatement' && typeof premier.directive === 'string') return { raison: 'commence par la directive « ' + premier.directive + ' »' };
  const fonctions = [], lexicaux = [];
  for (const noeud of ast.body) {
    if (noeud.type === 'FunctionDeclaration' && noeud.id) fonctions.push(noeud.id.name);
    else if (noeud.type === 'ClassDeclaration' && noeud.id) lexicaux.push(noeud.id.name);
    else if (noeud.type === 'VariableDeclaration' && noeud.kind !== 'var') for (const d of noeud.declarations) collecter(d.id, lexicaux);
  }
  const vars = [];
  for (const noeud of ast.body) if (noeud.type === 'VariableDeclaration' && noeud.kind === 'var') for (const d of noeud.declarations) collecter(d.id, vars);
  return { ast, fonctions, lexicaux, vars, instructions: ast.body.length };
}
// Les noms que le fichier teste par `typeof Nom` (n'importe où : le corps d'une fonction que le chargement appelle compte autant que le haut du fichier).
function gardesDe(ast) {
  const gardes = new Set();
  const visite = (noeud) => {
    if (!noeud || typeof noeud.type !== 'string') return;
    if (noeud.type === 'UnaryExpression' && noeud.operator === 'typeof' && noeud.argument.type === 'Identifier') gardes.add(noeud.argument.name);
    for (const cle of Object.keys(noeud)) {
      if (cle === 'type' || cle === 'start' || cle === 'end') continue;
      const valeur = noeud[cle];
      if (Array.isArray(valeur)) valeur.forEach(visite); else if (valeur && typeof valeur.type === 'string') visite(valeur);
    }
  };
  visite(ast);
  return gardes;
}
function collecter(motif, sortie) {
  if (!motif) return;
  if (motif.type === 'Identifier') sortie.push(motif.name);
  else if (motif.type === 'ObjectPattern') for (const p of motif.properties) collecter(p.type === 'RestElement' ? p.argument : p.value, sortie);
  else if (motif.type === 'ArrayPattern') for (const e of motif.elements) collecter(e, sortie);
  else if (motif.type === 'AssignmentPattern') collecter(motif.left, sortie);
  else if (motif.type === 'RestElement') collecter(motif.argument, sortie);
}

// --- les preuves d'une feuille -----------------------------------------------------------------------------------------------------------------
function verifierFeuille(src) {
  if (/@import\b/i.test(src)) return '@import (la feuille en ouvrirait une autre)';
  if (/@charset\b/i.test(src)) return '@charset (valable seulement en tête de fichier)';
  if (/@namespace\b/i.test(src)) return '@namespace (valable seulement avant toute règle)';
  let profondeur = 0;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '"' || c === '\'') { let j = i + 1; while (j < src.length && src[j] !== c && src[j] !== '\n') { if (src[j] === '\\') j++; j++; } i = j; continue; }
    if (c === '/' && src[i + 1] === '*') { const f = src.indexOf('*/', i + 2); if (f === -1) return 'un commentaire qui ne se ferme pas'; i = f + 1; continue; }
    if ((c === 'u' || c === 'U') && /^url\(\s*[^\s'")]/i.test(src.slice(i, i + 12))) { const f = src.indexOf(')', i); i = f === -1 ? src.length : f; continue; }
    if (c === '{') profondeur++;
    else if (c === '}') { profondeur--; if (profondeur < 0) return 'une accolade fermante de trop'; }
  }
  return profondeur === 0 ? '' : 'une accolade ne se referme pas';
}

// --- index.html --------------------------------------------------------------------------------------------------------------------------------
const SCRIPT_LOCAL = '<script src="(js\\/[^"?]+\\.js)(?:\\?v=[^"]*)?"><\\/script>';
const FEUILLE_LOCALE = '<link rel="stylesheet" href="(css\\/[^"?\\/]+\\.css)(?:\\?v=[^"]*)?">';
const suite = (balise) => new RegExp('(?:' + balise + '\\s*)+', 'g');
const fichiersDe = (texte, balise) => [...texte.matchAll(new RegExp(balise, 'g'))].map(m => m[1]);
const scriptsEnLigne = html => [...html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);

// Découpe `fichiers` en morceaux de poids voisins, d'au plus `cible` octets chacun à un fichier près (un fichier plus gros fait son morceau seul) : le nombre de morceaux est le plus petit qui tienne,
// chacun se ferme une fois le poids visé atteint (pas de petit reste à la fin, qui coûterait une requête de plus pour rien). `coupures` : les rangs où un nouveau morceau DOIT commencer (voir `coupuresForcees`).
function decouper(fichiers, cible, coupures = new Set()) {
  const segments = [];
  let segment = [];
  fichiers.forEach((f, rang) => { if (segment.length && coupures.has(rang)) { segments.push(segment); segment = []; } segment.push(f); });
  if (segment.length) segments.push(segment);
  const morceaux = [];
  for (const groupe of segments) {
    const total = groupe.reduce((n, f) => n + f.octets, 0);
    const nombre = Math.max(1, Math.ceil(total / cible));
    const vise = total / nombre;
    let courant = [], poids = 0, faits = 0;
    for (const f of groupe) {
      courant.push(f); poids += f.octets;
      if (poids >= vise && faits < nombre - 1) { morceaux.push(courant); courant = []; poids = 0; faits++; }
    }
    if (courant.length) morceaux.push(courant);
  }
  return morceaux;
}

// Ce que des fichiers assemblés changent à `typeof Nom` : séparés, `Nom` n'existe pas tant que SON fichier ne s'est pas exécuté (`typeof` dit « undefined », une fonction `typeof f === 'function'` dit non) ; mis dans le même
// morceau, ses `function` existent dès le début du morceau et ses `const`/`let`/`class` sont en zone morte (`typeof` LÈVE), alors qu'un fichier PLUS TÔT, appelé par un fichier du milieu (le rapport de fluidité, au chargement), le teste.
// Les paires (fichier qui teste, rang i) < (fichier qui déclare le nom, rang j) ne doivent donc jamais tomber dans le même morceau : on coupe avant j (la plus petite série de coupures qui les sépare toutes : un intervalle (i, j] chacun).
export function paires(fichiers) {
  const declare = new Map();
  fichiers.forEach((f, rang) => { for (const nom of f.lu.fonctions.concat(f.lu.lexicaux)) if (!declare.has(nom)) declare.set(nom, rang); });
  const trouvees = [];
  fichiers.forEach((f, i) => { for (const nom of f.lu.gardes) { const j = declare.get(nom); if (j !== undefined && j > i) trouvees.push({ i, j, nom }); } });
  return trouvees;
}
function coupuresForcees(fichiers) {
  const intervalles = paires(fichiers).sort((a, b) => a.j - b.j);
  const coupures = new Set();
  let derniere = -1;
  for (const it of intervalles) { if (derniere > it.i && derniere <= it.j) continue; coupures.add(it.j); derniere = it.j; }
  return coupures;
}

export function assembler(racine, { ecrire = false } = {}) {
  const bilan = { suites: [], refusees: [], avertissements: [], fichiersJs: 0, fichiersCss: 0, morceauxJs: 0, morceauxCss: 0, gzAvant: 0, gzApres: 0, manifeste: { js: [], css: [] }, sorties: [] };
  const chemin = join(racine, 'index.html');
  if (!existsSync(chemin)) { bilan.refusees.push({ nom: 'index.html', raison: 'absent' }); return bilan; }
  // Un dossier déjà assemblé ne se réassemble pas : les fichiers assemblés se retrouveraient mis bout à bout sous les mêmes noms, que l'index d'avant cite encore.
  if (existsSync(join(racine, 'assemblage.json'))) { bilan.refusees.push({ nom: 'assemblage.json', raison: 'ce dossier est déjà assemblé' }); return bilan; }
  const html = readFileSync(chemin, 'utf8');
  const parties = html.split(/(<!--[\s\S]*?-->)/);
  const lire = nom => readFileSync(join(racine, nom), 'utf8');

  // 1. Les suites de scripts, dans l'ordre de la page ; tous les fichiers sont lus et prouvés une fois.
  const suitesJs = [];   // { partie, debut, longueur, fichiers: [{ nom, src, lu }] }
  parties.forEach((texte, partie) => {
    if (texte.startsWith('<!--')) return;
    for (const m of texte.matchAll(suite(SCRIPT_LOCAL))) {
      const noms = fichiersDe(m[0], SCRIPT_LOCAL);
      if (noms.length >= 3) suitesJs.push({ partie, debut: m.index, longueur: m[0].length, fichiers: noms.map(nom => ({ nom })) });
    }
  });
  const nomsVus = new Map();     // fonction -> fichier
  for (const s of suitesJs) {
    s.raisons = [];
    for (const f of s.fichiers) {
      if (!existsSync(join(racine, f.nom))) { s.raisons.push(f.nom + ' : le fichier est absent'); continue; }
      f.src = lire(f.nom);
      f.lu = lireScript(f.src);
      if (f.lu.raison) { s.raisons.push(f.nom + ' : ' + f.lu.raison); continue; }
      f.lu.gardes = gardesDe(f.lu.ast);
      f.octets = Buffer.byteLength(f.src);
      // Les instructions de premier niveau du fichier SUIVI de son séparateur : leur somme est ce que le fichier assemblé doit compter (un « ; » peut terminer la dernière instruction du fichier au lieu d'en ajouter une).
      f.lu.instructionsAvecSeparateur = lireScript(avecSeparateur(f.src)).instructions;
      for (const fn of f.lu.fonctions) {
        if (nomsVus.has(fn) && nomsVus.get(fn) !== f.nom) s.raisons.push(f.nom + ' : la fonction « ' + fn + ' » existe aussi dans ' + nomsVus.get(fn));
        nomsVus.set(fn, f.nom);
      }
    }
  }
  // 2. Les feuilles.
  const suitesCss = [];
  parties.forEach((texte, partie) => {
    if (texte.startsWith('<!--')) return;
    for (const m of texte.matchAll(suite(FEUILLE_LOCALE))) {
      // Une feuille à part coupe la suite en deux.
      let courant = [], debut = m.index;
      const balises = [...m[0].matchAll(new RegExp(FEUILLE_LOCALE, 'g'))];
      const pousser = (fin) => { if (courant.length >= 3) suitesCss.push({ partie, debut: courant.debut, longueur: fin - courant.debut, fichiers: courant.map(nom => ({ nom })) }); courant = []; };
      for (const b of balises) {
        const nom = b[1];
        const place = m.index + b.index;
        if (FEUILLES_A_PART.includes(nom)) { pousser(place); continue; }
        if (!courant.length) courant.debut = place;
        courant.push(nom);
        courant.fin = place + b[0].length;
      }
      pousser(courant.length ? courant.fin : 0);
    }
  });
  for (const s of suitesCss) {
    s.raisons = [];
    for (const f of s.fichiers) {
      if (!existsSync(join(racine, f.nom))) { s.raisons.push(f.nom + ' : le fichier est absent'); continue; }
      f.src = lire(f.nom);
      const raison = verifierFeuille(f.src);
      if (raison) s.raisons.push(f.nom + ' : ' + raison);
      f.octets = Buffer.byteLength(f.src);
    }
  }

  // 3. Les fichiers produits, suite par suite ; une suite qui n'a pas passé ses preuves garde ses balises.
  const aEcrire = [];   // { nom, texte }
  const remplacements = [];   // { partie, debut, longueur, balises }
  let numeroJs = 0, numeroCss = 0, enregistreur = false;
  const nomsAssembles = new Set();   // les noms de premier niveau des scripts assemblés : le garde les attend tous
  const produire = (suites, type) => {
    for (const s of suites) {
      const nom = s.fichiers.map(f => f.nom);
      if (s.raisons.length) { for (const r of s.raisons) bilan.refusees.push({ nom: nom[0] + ' … ' + nom[nom.length - 1], raison: r }); continue; }
      const coupures = type === 'js' ? coupuresForcees(s.fichiers) : new Set();
      const morceaux = decouper(s.fichiers, type === 'js' ? MORCEAU_JS : MORCEAU_CSS, coupures);
      if (type === 'js') {
        // Preuve : aucune paire (testeur, déclarant) dans un même morceau.
        const parMorceau = new Map();
        morceaux.forEach((m, k) => m.forEach(f => parMorceau.set(f.nom, k)));
        const reste = paires(s.fichiers).filter(({ i, j }) => parMorceau.get(s.fichiers[i].nom) === parMorceau.get(s.fichiers[j].nom));
        if (reste.length) { bilan.refusees.push({ nom: nom[0] + ' … ' + nom[nom.length - 1], raison: 'un `typeof ' + reste[0].nom + '` précède sa déclaration dans le même morceau' }); continue; }
      }
      const balises = [];
      const produits = [];
      let echec = '';
      for (const morceau of morceaux) {
        const numero = String(type === 'js' ? ++numeroJs : ++numeroCss).padStart(2, '0');
        const sortie = (type === 'js' ? 'js/assemblage-' : 'css/assemblage-') + numero + (type === 'js' ? '.js' : '.css');
        if (existsSync(join(racine, sortie))) { echec = sortie + ' : un fichier de ce nom existe déjà'; break; }
        // Le premier morceau de la page note les erreurs que les morceaux lèvent en s'exécutant (`window.__assemblageErreurs`) : le garde (js/assemblage-garde.js) renvoie vers la page non assemblée s'il y en a.
        const premier = type === 'js' && !enregistreur;
        let texte = premier ? ENREGISTREUR + '\n' : '';
        if (premier) enregistreur = true;
        const debuts = [];
        for (const f of morceau) {
          debuts.push({ fichier: f.nom, ligne: nbLignes(texte) });
          texte += type === 'js' ? avecSeparateur(f.src) : (f.src.endsWith('\n') ? f.src : f.src + '\n');
        }
        if (type === 'js') {
          // Le fichier assemblé se lit en un morceau, avec les instructions de tous ses fichiers.
          const lu = lireScript(texte);
          const attendu = morceau.reduce((n, f) => n + f.lu.instructionsAvecSeparateur, 0) + (premier ? 1 : 0);
          if (lu.raison) echec = sortie + ' : ' + lu.raison;
          else if (lu.instructions !== attendu) echec = sortie + ' : ' + lu.instructions + ' instructions de premier niveau au lieu de ' + attendu;
        }
        const version = empreinte(texte);
        produits.push({ nom: sortie, texte, debuts, version, fichiers: morceau.map(f => f.nom) });
        balises.push(type === 'js' ? '<script src="' + sortie + '?v=' + version + '"></script>' : '<link rel="stylesheet" href="' + sortie + '?v=' + version + '">');
      }
      if (echec) { bilan.refusees.push({ nom: nom[0] + ' … ' + nom[nom.length - 1], raison: echec }); continue; }
      for (const p of produits) { aEcrire.push({ nom: p.nom, texte: p.texte }); bilan.manifeste[type].push({ fichier: p.nom, version: p.version, contient: p.debuts }); bilan.sorties.push({ nom: p.nom, octets: Buffer.byteLength(p.texte), gz: gz(p.texte), fichiers: p.fichiers.length, type }); }
      remplacements.push({ partie: s.partie, debut: s.debut, longueur: s.longueur, balises, type, preload: type === 'js' ? produits.map(p => p.nom + '?v=' + p.version) : [] });
      const poidsAvant = s.fichiers.reduce((n, f) => n + gz(f.src), 0);
      bilan.suites.push({ type, fichiers: nom.length, morceaux: morceaux.length, gzAvant: poidsAvant, gzApres: produits.reduce((n, p) => n + gz(p.texte), 0) });
      if (type === 'js') { for (const f of s.fichiers) for (const n of f.lu.fonctions.concat(f.lu.lexicaux, f.lu.vars)) nomsAssembles.add(n); }
      if (type === 'js') { bilan.fichiersJs += nom.length; bilan.morceauxJs += morceaux.length; } else { bilan.fichiersCss += nom.length; bilan.morceauxCss += morceaux.length; }
    }
  };
  produire(suitesJs, 'js');
  produire(suitesCss, 'css');
  bilan.gzAvant = bilan.suites.reduce((n, s) => n + s.gzAvant, 0);
  bilan.gzApres = bilan.suites.reduce((n, s) => n + s.gzApres, 0);

  // 4. index.html : les suites remplacées, de la fin vers le début de chaque partie ; le bloc de préchargement refait.
  const nouvelles = parties.slice();
  const parPartie = new Map();
  for (const r of remplacements) { if (!parPartie.has(r.partie)) parPartie.set(r.partie, []); parPartie.get(r.partie).push(r); }
  for (const [partie, liste] of parPartie) {
    let texte = nouvelles[partie];
    for (const r of liste.sort((a, b) => b.debut - a.debut)) texte = texte.slice(0, r.debut) + r.balises.join('\n') + '\n' + texte.slice(r.debut + r.longueur);
    nouvelles[partie] = texte;
  }
  let sortieHtml = nouvelles.join('');
  // Le garde : un petit script après le dernier morceau, qui renvoie vers `index-brut.html` (la page d'origine, non assemblée) si un morceau a levé une erreur ou si un nom de premier niveau manque.
  const dernierMorceau = remplacements.filter(r => r.type === 'js').flatMap(r => r.balises).pop();
  if (dernierMorceau) {
    const texteGarde = GARDE.replace('/*NOMS*/[]', JSON.stringify([...nomsAssembles].sort()));
    const versionGarde = empreinte(texteGarde);
    aEcrire.push({ nom: 'js/assemblage-garde.js', texte: texteGarde });
    bilan.manifeste.garde = { fichier: 'js/assemblage-garde.js', version: versionGarde, noms: nomsAssembles.size };
    sortieHtml = sortieHtml.replace(dernierMorceau, () => dernierMorceau + '\n<script src="js/assemblage-garde.js?v=' + versionGarde + '"></script>');
  }
  const preload = remplacements.filter(r => r.type === 'js').flatMap(r => r.preload);
  const bloc = /<!-- précharge des scripts : début[\s\S]*?<!-- précharge des scripts : fin -->/;
  if (preload.length && bloc.test(sortieHtml)) {
    const liens = preload.map(href => '<link rel="preload" as="script" href="' + href + '">').join('\n');
    sortieHtml = sortieHtml.replace(bloc, () => '<!-- précharge des fichiers assemblés (outils/assembler-publication.mjs) : la politique de sécurité de la page est une balise <meta>, le navigateur ne lit pas la page à l\'avance -->\n' + liens + '\n<!-- précharge des fichiers assemblés : fin -->');
  } else if (preload.length) bilan.avertissements.push('index.html : le bloc de préchargement des scripts est introuvable, rien n\'est préchargé');

  // 5. Preuve finale : les scripts en ligne n'ont pas bougé, chaque fichier cité existe, chaque script d'origine est cité une fois et une seule, dans l'ordre.
  const avant = scriptsEnLigne(html), apres = scriptsEnLigne(sortieHtml);
  if (JSON.stringify(avant) !== JSON.stringify(apres)) { bilan.refusees.push({ nom: 'index.html', raison: 'un script en ligne a changé' }); return bilan; }
  const cites = [...sortieHtml.replace(/<!--[\s\S]*?-->/g, '').matchAll(/(?:src|href)="((?:js|css)\/[^"?]+)/g)].map(m => m[1]);
  const manque = cites.filter(n => !aEcrire.some(f => f.nom === n) && !existsSync(join(racine, n)));
  if (manque.length) { bilan.refusees.push({ nom: 'index.html', raison: 'cite des fichiers absents : ' + manque.join(', ') }); return bilan; }
  const ordreAvant = fichiersDe(html.replace(/<!--[\s\S]*?-->/g, ''), SCRIPT_LOCAL);
  const ordreApres = [].concat(...[...sortieHtml.replace(/<!--[\s\S]*?-->/g, '').matchAll(new RegExp('<script src="(js\\/[^"?]+\\.js)', 'g'))].map(m => {
    const morceau = bilan.manifeste.js.find(x => x.fichier === m[1]);
    return morceau ? morceau.contient.map(c => c.fichier) : (m[1] === 'js/assemblage-garde.js' ? [] : [m[1]]);
  }));
  if (JSON.stringify(ordreAvant) !== JSON.stringify(ordreApres)) { bilan.refusees.push({ nom: 'index.html', raison: 'l\'ordre des scripts a changé' }); return bilan; }

  if (ecrire) {
    for (const f of aEcrire) writeFileSync(join(racine, f.nom), f.texte);
    writeFileSync(join(racine, 'assemblage.json'), JSON.stringify(bilan.manifeste, null, 1) + '\n');
    if (dernierMorceau) writeFileSync(join(racine, 'index-brut.html'), html);   // la page d'avant : le repli du garde
    writeFileSync(chemin, sortieHtml);
  }
  bilan.html = sortieHtml;
  return bilan;
}

// --- la ligne de commande ---------------------------------------------------------------------------------------------------------------------
const USAGE = [
  'Usage :',
  '  node outils/assembler-publication.mjs <dossier>            mesure seulement : n\'écrit RIEN',
  '  node outils/assembler-publication.mjs <dossier> --ecrire   réécrit index.html de <dossier> et ajoute les fichiers assemblés (une copie de l\'arbre à publier, jamais le dépôt de développement)',
  '  --liste   ajoute le détail de chaque fichier assemblé',
].join('\n');
const mo = octets => (octets / 1e6).toFixed(2).replace('.', ',') + ' Mo';
function main(args) {
  const options = new Set(args.filter(a => a.startsWith('--')));
  const dossiers = args.filter(a => !a.startsWith('--'));
  const inconnues = [...options].filter(o => !['--ecrire', '--liste', '--help', '-h'].includes(o));
  if (options.has('--help') || dossiers.length !== 1 || inconnues.length) {
    console.error(USAGE);
    if (inconnues.length) console.error('Option inconnue : ' + inconnues.join(', '));
    return 2;
  }
  const racine = resolve(dossiers[0]);
  if (!existsSync(racine)) { console.error('ERREUR : ' + racine + ' n\'existe pas'); return 2; }
  const ecrire = options.has('--ecrire');
  if (ecrire && racine === DEPOT) { console.error('ERREUR : l\'outil ne réécrit jamais le dépôt de développement (son index.html est celui que les essais lisent) : donne-lui une copie de l\'arbre à publier.'); return 2; }
  const bilan = assembler(racine, { ecrire });
  console.log((ecrire ? 'Assemblé' : 'Mesure (rien n\'est écrit)') + ' : ' + racine);
  console.log('Scripts : ' + bilan.fichiersJs + ' fichiers → ' + bilan.morceauxJs + ' ; feuilles de style : ' + bilan.fichiersCss + ' fichiers → ' + bilan.morceauxCss);
  console.log('Poids compressé (gzip) de ce qui est assemblé : ' + mo(bilan.gzAvant) + ' → ' + mo(bilan.gzApres) + ' (en un seul morceau le gzip trouve plus à répéter)');
  if (options.has('--liste')) for (const s of bilan.sorties) console.log('  ' + s.nom + ' : ' + s.fichiers + ' fichiers, ' + s.octets + ' octets, ' + s.gz + ' compressés');
  for (const a of bilan.avertissements) console.warn('AVERTISSEMENT : ' + a);
  for (const r of bilan.refusees) console.error('REFUSÉ (resté tel quel) : ' + r.nom + ' — ' + r.raison);
  return bilan.refusees.length ? 1 : 0;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main(process.argv.slice(2)));
