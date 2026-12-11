#!/usr/bin/env node
// Contrôles de ce qui part sur le dépôt public (publier.sh les lance sur l'arbre préparé, avant tout commit).
// Lecture seule : rien n'est modifié. Il lit l'arbre tel qu'il sera publié, pas le dépôt de développement.
//
// Usage : node controles.mjs <dossier de l'arbre à publier> [--version 1.0.0-beta.1] [--beta-figee]
//   --beta-figee : l'arbre est celui du dépôt public, qui garde dans beta/ la copie figée de la bêta (publier.sh le demande) : elle doit y être, être la bêta, et porter son bandeau (consigne 070 de GFS), sa fenêtre « passez à la version X.Y » (le numéro de la version qui part, de --version ou de js/version.js) et son garde-fou (consigne 102).
// Sortie : une ligne par constat, « ERREUR » (publier.sh refuse de committer) ou « AVERTISSEMENT » (à relire), puis le total.
// Code de sortie : 1 s'il y a au moins une erreur, 0 sinon.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, extname, sep, posix } from 'node:path';
import { createHash } from 'node:crypto';
import { balises, sources, BANDEAU_JS, BANDEAU_CSS, GARDE_JS } from './beta-bandeau.mjs';

const args = process.argv.slice(2);
const root = args[0];
if (!root || !existsSync(root)) {
  console.error('Usage : node controles.mjs <dossier de l\'arbre à publier> [--version 1.0.0-beta.1] [--beta-figee]');
  process.exit(2);
}
const versionIdx = args.indexOf('--version');
const version = versionIdx >= 0 ? (args[versionIdx + 1] || '') : '';
const betaFigee = args.includes('--beta-figee');

const errors = [];
const warnings = [];
const fail = message => errors.push(message);
const warn = message => warnings.push(message);

// ---------------------------------------------------------------------------------------------------------------------------------------------
// L'arbre
// ---------------------------------------------------------------------------------------------------------------------------------------------
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === '.git') continue;
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) walk(abs, out);
    else out.push(abs);
  }
  return out;
}
const files = walk(root).map(abs => ({ abs, rel: relative(root, abs).split(sep).join('/'), size: statSync(abs).size }));
const has = rel => files.some(file => file.rel === rel);
const read = rel => readFileSync(join(root, rel), 'utf8');

// Les polices embarquées (base64) : des suites de lettres au hasard qui ressemblent à n'importe quel motif. Elles ne sont lues pour aucun contrôle de texte.
const FONT_DATA = /(^|\/)(pdf-fonts[^/]*\.js|roboto-fonts\.css)$/;
// vendor/ : du code de tiers, minifié, construit par l'outil du kit (la copie figée de l'éditeur, consigne 066 de GFS) ; il n'est pas écrit à la main, aucun contrôle de texte ne le lit (ses licences et son manifeste sont gardés ailleurs : ci-dessous).
const THIRD_PARTY = /^vendor\//;
const TEXT_EXT = new Set(['.html', '.js', '.mjs', '.css', '.json', '.md', '.py', '.svg', '.txt', '']);
const textFiles = files.filter(file => TEXT_EXT.has(extname(file.rel).toLowerCase()) && !FONT_DATA.test(file.rel) && !THIRD_PARTY.test(file.rel) && file.size < 3_000_000);

// Retourne « fichier:ligne » pour chaque ligne qui correspond, au plus `limit` par motif.
function grep(pattern, selection = textFiles) {
  const hits = [];
  for (const file of selection) {
    const lines = readFileSync(file.abs, 'utf8').split('\n');
    lines.forEach((line, index) => { if (pattern.test(line)) hits.push({ file: file.rel, line: index + 1, text: line.trim().slice(0, 110) }); });
  }
  return hits;
}
function report(level, label, hits, show = 4) {
  if (!hits.length) return;
  const files = new Set(hits.map(hit => hit.file));
  const examples = hits.slice(0, show).map(hit => `${hit.file}:${hit.line}`).join(', ');
  const message = `${label} : ${hits.length} ligne(s) dans ${files.size} fichier(s), par exemple ${examples}`;
  (level === 'error' ? fail : warn)(message);
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// 1. Ce qui doit être là, et ce qui ne doit jamais l'être
// ---------------------------------------------------------------------------------------------------------------------------------------------
// .nojekyll (un fichier vide) : le dépôt public a son propre site GitHub Pages ; sans lui, Pages passe les .md dans Jekyll avant de publier, et une accolade double ouverte dans un seul d'entre eux fait échouer la publication en silence (le site reste sur la version d'avant).
for (const required of ['index.html', 'nouveautes.html', 'LICENSE', 'README.md', 'SECURITY.md', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'CHANGELOG.md', 'PATCH_NOTES.md', 'NOTICE', 'CARTE_DU_CODE.md', '.nojekyll']) {
  if (!has(required)) fail(`fichier absent : ${required}`);
}
const NEVER = ['dev-tests', 'planning', 'prototypes', 'templates-gallery-dev', 'outils', '.claude', 'AUDIT_CODE.md', 'CAHIER_DES_CHARGES.md', 'GFS-ETAT.md', 'package.json', 'bibliotheques', 'vitrine', 'modeles'];
const topLevel = new Set(files.map(file => file.rel.split('/')[0]));
for (const name of NEVER) if (topLevel.has(name)) fail(`entrée du dépôt de développement présente à la racine : ${name}`);
const KNOWN = new Set(['index.html', 'nouveautes.html', 'css', 'js', 'extensions', 'img', 'templates-gallery', 'screenshots', 'kit', 'vendor', 'beta', 'LICENSE', 'README.md', 'SECURITY.md', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'CHANGELOG.md', 'PATCH_NOTES.md', 'NOTICE', 'CARTE_DU_CODE.md', '.github', '.gitignore', '.gitattributes', '.nojekyll']);
for (const name of topLevel) if (!KNOWN.has(name) && !NEVER.includes(name)) warn(`entrée inconnue à la racine : ${name} (à classer dans publier.sh et dans controles.mjs)`);
// Le kit de Grist Factory (kit/, sous-module du dépôt de développement, ici en fichiers : publier.sh) : un sous-module vide (.gitmodules sans fichiers) ne servirait rien, et le dépôt public n'a pas de sous-module.
if (has('.gitmodules')) fail('.gitmodules présent : le dépôt public n\'a pas de sous-module, le kit y est en fichiers (publier.sh)');
// Ce que l'app importe du kit (consignes 041, 068, 084 et 104 de GFS : la page et js/) : si le code cite le kit, ces fichiers-là sont dans l'arbre. La mise à jour des noms (consigne 104) en prend onze : son
// point d'entrée, son noyau, sa fenêtre et ses textes, ce que la fenêtre importe (dom, i18n, host, color-strings, modal-base) et sa feuille de style.
{
  const KIT_FILES = ['kit/js/ambiance-message.js', 'kit/js/ambiance-pose.js', 'kit/js/correcteurs-message.js', 'kit/js/correcteurs-pose.js', 'kit/js/violations-message.js', 'kit/js/violations-pose.js', 'kit/js/once.js',
    'kit/js/names-update/index.js', 'kit/js/names-update/run.js', 'kit/js/names-update/plan.js', 'kit/js/names-update/window.js', 'kit/js/names-update/strings.js',
    'kit/js/dom.js', 'kit/js/i18n.js', 'kit/js/host.js', 'kit/js/color-strings.js', 'kit/js/modal-base.js', 'kit/css/names-update.css'];
  const cited = [...new Set(grep(/\bkit\/js\//, textFiles.filter(file => file.rel === 'index.html' || file.rel.startsWith('js/'))).map(hit => hit.file))];
  if (cited.length) for (const file of KIT_FILES) if (!has(file)) fail(`${cited.join(', ')} cite le kit, mais ${file} est absent de l'arbre (publier.sh doit y poser le kit : css, js et LICENSE)`);
}

// La copie figée de l'éditeur (vendor/editeur, consigne 066 de GFS, son SEUL mode depuis la consigne 107) : si la carte d'importation de la page en cite des modules, le dossier part avec elle, avec ses licences et son manifeste -
// sinon la page n'aurait pas d'éditeur.
if (has('index.html')) {
  const copyMap = (read('index.html').match(/<script type="importmap">([\s\S]*?)<\/script>/) || [])[1];
  if (copyMap !== undefined) {
    let cited = [];
    try { cited = [...new Set(Object.values(JSON.parse(copyMap).imports).filter(address => address.startsWith('./vendor/')).map(address => address.slice(2).replace(/\?.*$/, '')))]; } catch (e) { fail('index.html : la carte d\'importation n\'est pas du JSON'); }
    for (const rel of cited) if (!has(rel)) fail(`index.html cite ${rel} (la copie de l'éditeur), mais il est absent de l'arbre (publier.sh doit y poser vendor)`);
    if (cited.length) for (const rel of ['vendor/editeur/LICENCES.txt', 'vendor/editeur/COPIE.json']) if (!has(rel)) fail(`${rel} est absent de l'arbre : la copie de l'éditeur part avec ses licences et son manifeste (consigne 066 de GFS)`);
  }
}

if (has('LICENSE')) {
  const license = read('LICENSE');
  if (!/GNU GENERAL PUBLIC LICENSE/.test(license) || !/Version 3, 29 June 2007/.test(license)) fail('LICENSE : ce n\'est pas le texte de la GNU GPL version 3');
}

// La bêta figée (--beta-figee, que publier.sh demande) : le dépôt public garde dans beta/ une copie, sans correctif, des fichiers du site de la bêta (étiquette v1.0.0-beta.1), à une adresse à part
// (…/Publipostage-Plus/beta/) pour les personnes dont un ancien modèle ne se rouvre pas bien dans la version courante. publier.sh n'y touche pas (beta n'est pas dans PUBLIES) ; ici, on vérifie
// qu'elle est là, que c'est bien la bêta (et non une copie de la version qui part) et que sa page ne cite rien d'absent de beta/. Le reste des contrôles la lit comme le reste de l'arbre,
// sauf le renvoi à un dossier non publié (plus bas) : le code de la bêta les cite, et il ne se corrige pas.
const BETA_FIGEE = '1.0.0-beta.1';
if (betaFigee) {
  if (!has('beta/index.html')) {
    fail('beta/ : la copie figée de la bêta est absente de l\'arbre (beta/index.html) : la poser dans le dépôt public avant l\'envoi (outils/depot-propre/README.md, « La bêta figée »)');
  } else {
    const declared = has('beta/js/version.js') ? (read('beta/js/version.js').match(/PP_VERSION\s*=\s*['"]([^'"]+)['"]/) || [])[1] : '';
    if (declared !== BETA_FIGEE) fail(`beta/js/version.js annonce ${declared || 'aucune version'}, la bêta figée est la ${BETA_FIGEE} : beta/ doit venir de l'étiquette v${BETA_FIGEE}, pas de la version qui part`);
    const absent = [];
    for (const match of read('beta/index.html').replace(/<!--[\s\S]*?-->/g, '').matchAll(/\b(?:src|href)="([^"#]+)"/g)) {
      const target = match[1].split('?')[0];
      if (/^(https?:|\/\/|data:|mailto:|javascript:)/i.test(target)) continue;
      if (!has(`beta/${target.replace(/^\.\//, '')}`)) absent.push(target);
    }
    if (absent.length) fail(`beta/index.html cite des fichiers absents de beta/ : ${[...new Set(absent)].join(', ')}`);

    // Le bandeau « version bêta » (consigne 070 de GFS) : beta/ le porte tel que outils/depot-propre/beta/ l'écrit (beta-bandeau.mjs, que publier.sh lance) - ses deux fichiers à l'octet près, ses deux
    // lignes dans index.html (la feuille avant </head>, le script après tous les autres, chacun avec l'empreinte de son fichier) - et la page que son bouton ouvre est dans l'arbre. Le reste de beta/ est
    // celui de l'étiquette : publier.sh le vérifie avec git (beta-bandeau.mjs --ecarts), ici il n'y a pas d'historique.
    // Le numéro que le bandeau et la fenêtre de la bêta annoncent (« migrer vers la version X.Y ») est celui de la version qui part : --version, sinon celui que js/version.js de l'arbre déclare. Le script du bandeau
    // du dépôt de développement porte un repère à sa place (beta-bandeau.mjs, REPERE_NUMERO) que la publication remplace : beta/js/beta-bandeau.js doit être, à l'octet près, ce script au numéro de cette version.
    const numeroDeclare = (has('js/version.js') ? (read('js/version.js').match(/PP_VERSION\s*=\s*['"]([^'"]+)['"]/) || [])[1] : '') || '';
    let src = null;
    try { src = sources(version || numeroDeclare); } catch (erreur) { fail(`beta/${BANDEAU_JS} : ${erreur.message}`); }
    if (src) {
      const lignes = balises(src);
      const page = read('beta/index.html');
      for (const [rel, attendu] of [[BANDEAU_JS, src.js], [BANDEAU_CSS, src.css]]) {
        if (!has(`beta/${rel}`)) fail(`beta/${rel} : le bandeau de la bêta est absent (publier.sh le pose : beta-bandeau.mjs --poser, consigne 070 de GFS)`);
        else if (!readFileSync(join(root, 'beta', rel)).equals(attendu)) {
          // Le même script avec un autre numéro : une bêta qui n'a pas été recomposée depuis la dernière version (ou qui l'a été pour une autre) annoncerait « la version X.Y » à côté d'une dernière version qui n'est plus celle-là.
          const annonce = rel === BANDEAU_JS ? (/const LATEST = '([^']*)'/.exec(read(`beta/${rel}`)) || [])[1] : undefined;
          if (annonce !== undefined && annonce !== src.numero) fail(`beta/${rel} annonce la version ${annonce} (bandeau et fenêtre « passez à la version ${annonce} »), la version qui part est la ${src.numero} : la bêta se repose avec beta-bandeau.mjs --poser, que publier.sh lance`);
          else fail(`beta/${rel} n'est pas celui de outils/depot-propre/beta/${rel === BANDEAU_JS ? ` (au numéro ${src.numero})` : ''} : le bandeau se repose avec beta-bandeau.mjs --poser, il ne se retouche pas dans beta/`);
        }
      }
      for (const [nom, ligne] of [['la feuille', lignes.css], ['le script', lignes.js]]) {
        const n = page.split(ligne + '\n').length - 1;
        if (n !== 1) fail(`beta/index.html : ${nom} du bandeau (${ligne}) devrait y être une fois, à la version de son fichier (${n} trouvée(s))`);
      }
      if (page.includes(lignes.css) && page.indexOf(lignes.css) > page.indexOf('</head>')) fail('beta/index.html : la feuille du bandeau doit être dans <head>');
      if (page.includes(lignes.js) && page.indexOf(lignes.js) !== page.lastIndexOf('<script')) fail('beta/index.html : le script du bandeau doit être le dernier script de la page (il se pose après main.js)');
      // Le garde-fou (consigne 102 de GFS : devant un document que la version 1 a déjà mis à jour, la bêta n'écrit plus rien et dit d'ouvrir la dernière version) : son fichier, à l'octet près, et UNE ligne dans
      // index.html, à la version de son fichier, APRÈS js/grist-api.js (il enveloppe GristAPI) et AVANT js/table-consent.js (donc avant le démarrage anticipé de la bêta : la première lecture, la première question).
      if (!has(`beta/${GARDE_JS}`)) fail(`beta/${GARDE_JS} : le garde-fou de la bêta est absent (publier.sh le pose : beta-bandeau.mjs --poser, consigne 102 de GFS)`);
      else if (!readFileSync(join(root, 'beta', GARDE_JS)).equals(src.garde)) fail(`beta/${GARDE_JS} n'est pas celui de outils/depot-propre/beta/ : le garde-fou se repose avec beta-bandeau.mjs --poser, il ne se retouche pas dans beta/`);
      const nGarde = page.split(lignes.garde + '\n').length - 1;
      if (nGarde !== 1) fail(`beta/index.html : le script du garde-fou (${lignes.garde}) devrait y être une fois, à la version de son fichier (${nGarde} trouvée(s))`);
      else {
        const placeGarde = page.indexOf(lignes.garde);
        const placeConsent = page.search(/<script src="js\/table-consent\.js[^"]*"><\/script>/);
        const placeApi = page.search(/<script src="js\/grist-api\.js[^"]*"><\/script>/);
        if (placeConsent === -1 || placeGarde > placeConsent) fail('beta/index.html : le script du garde-fou doit se charger avant js/table-consent.js (donc avant le démarrage anticipé de la bêta)');
        if (placeApi !== -1 && placeGarde < placeApi) fail('beta/index.html : le script du garde-fou doit se charger après js/grist-api.js (il enveloppe GristAPI)');
      }
      const cible = (/const NEWS_PAGE = '([^']+)'/.exec(src.js.toString('utf8')) || [])[1];
      if (!cible || !has(posix.normalize(`beta/${cible}`))) fail(`beta/${BANDEAU_JS} ouvre ${cible || 'aucune page'} depuis beta/ : cette page n'est pas dans l'arbre (la page des nouveautés de la version 1, nouveautes.html, part à la racine du site)`);
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// 2. Identité et traces de travail : jamais dans ce qui est public
// ---------------------------------------------------------------------------------------------------------------------------------------------
report('error', 'le prénom du développeur', grep(/\bAntoine\b/));
report('error', 'le compte personnel (lombre33)', grep(/lombre33/i));
report('error', 'un lien ou une trace de session de travail (claude.ai, Claude-Session, session_…)', grep(/claude\.ai\/|Claude-Session|\b(session|cse)_[A-Za-z0-9]{12,}\b/));
report('error', 'un renvoi à la mémoire du projet ([[…]])', grep(/\[\[[a-z0-9][a-z0-9-]+\]\]/));
report('warning', 'un renvoi à un dossier ou un document non publié (planning, dev-tests, prototypes, templates-gallery-dev, AUDIT_CODE, CAHIER_DES_CHARGES)',
  grep(/\b(planning|dev-tests|prototypes|templates-gallery-dev|AUDIT_CODE|CAHIER_DES_CHARGES)\b/, textFiles.filter(file => !file.rel.startsWith('beta/'))));

// Secrets : mêmes motifs que preuves.sh.
report('error', 'un secret, un jeton ou un identifiant de document Grist',
  grep(/ghp_[A-Za-z0-9]{20}|github_pat_|AKIA[0-9A-Z]{16}|sk-ant-|-----BEGIN [A-Z ]*PRIVATE KEY|getgrist\.com\/(o\/[^/ ]+\/)?doc\/[A-Za-z0-9]{22}/));

// Adresses e-mail : seules celles des documents de contact (SECURITY, CODE_OF_CONDUCT) et les adresses d'exemple sont normales.
{
  const fictional = /@(ex\.fr|exemple\.[a-z]+|example\.(com|org|net)|test\.[a-z]+|domaine\.[a-z]+|societe\.[a-z]+|entreprise\.[a-z]+|mail\.[a-z]+|email\.[a-z]+|[a-z0-9.-]*noreply[a-z0-9.-]*|[a-z0-9.-]*\.invalid|evil\.example|getgrist\.com)$/i;
  const contactDocs = new Set(['SECURITY.md', 'CODE_OF_CONDUCT.md']);
  const found = new Map();
  for (const file of textFiles) {
    if (contactDocs.has(file.rel)) continue;
    for (const match of readFileSync(file.abs, 'utf8').matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)) {
      if (!fictional.test(match[0]) && !found.has(match[0])) found.set(match[0], file.rel);
    }
  }
  if (found.size) warn(`adresse(s) e-mail à vérifier (réelles ou d'exemple ?) : ${[...found].slice(0, 6).map(([address, file]) => `${address} (${file})`).join(', ')}`);
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// 3. La page : politique de sécurité du contenu, références, galerie
// ---------------------------------------------------------------------------------------------------------------------------------------------
if (has('index.html')) {
  const raw = read('index.html');
  // Les commentaires parlent de <script> et d'adresses : blanchis à longueur égale, ils ne comptent pas et les positions restent celles du texte brut.
  const page = raw.replace(/<!--[\s\S]*?-->/g, comment => comment.replace(/[^\n]/g, ' '));
  const meta = page.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/);
  if (!meta) {
    fail('index.html : aucune politique de sécurité du contenu (<meta http-equiv="Content-Security-Policy">)');
  } else {
    if (meta.index > page.indexOf('<script')) fail('index.html : la politique de sécurité du contenu vient après le premier <script>');
    const scriptSrc = (meta[1].split(';').map(directive => directive.trim().split(/\s+/)).find(directive => directive[0] === 'script-src') || []).slice(1);
    if (scriptSrc.includes("'unsafe-inline'")) fail("index.html : script-src autorise 'unsafe-inline'");
    const cited = scriptSrc.filter(source => /^'sha256-/.test(source));
    const inline = new Map();
    for (const match of page.matchAll(/<script\b([^>]*)>[\s\S]*?<\/script>/gi)) {
      if (/\bsrc\s*=/i.test(match[1])) continue;
      const body = raw.slice(match.index + match[0].indexOf('>') + 1, match.index + match[0].length - '</script>'.length);
      inline.set(`'sha256-${createHash('sha256').update(body, 'utf8').digest('base64')}'`, body.trim().replace(/\s+/g, ' ').slice(0, 40));
    }
    const uncited = [...inline].filter(([hash]) => !cited.includes(hash));
    if (uncited.length) fail(`index.html : script(s) en ligne sans empreinte dans script-src (le navigateur les refusera) : ${uncited.map(([hash, start]) => `${start}… ${hash}`).join(' ; ')}`);
    const stale = cited.filter(hash => !inline.has(hash));
    if (stale.length) fail(`index.html : empreinte(s) de script-src qui ne correspondent à aucun script en ligne : ${stale.join(' ')}`);
    if (inline.size < 1) warn('index.html : aucun script en ligne trouvé (le contrôle des empreintes n\'a rien vérifié)');
  }

  // Chaque fichier local que la page cite existe.
  const missing = [];
  for (const match of page.matchAll(/\b(?:src|href)="([^"#]+)"/g)) {
    const target = match[1].split('?')[0];
    if (/^(https?:|\/\/|data:|mailto:|javascript:)/i.test(target)) continue;
    if (!has(target.replace(/^\.\//, ''))) missing.push(target);
  }
  if (missing.length) fail(`index.html cite des fichiers absents de l'arbre : ${[...new Set(missing)].join(', ')}`);

  // Rien dans la page ne doit encore pointer vers le dépôt de développement.
  report('error', 'l\'adresse du dépôt de développement (publipostageGrist)', grep(/publipostageGrist/i));
}

// nouveautes.html : la fenêtre des nouveautés de la version 1 seule sur sa page (consigne 070 de GFS), ouverte dans un nouvel onglet par le bouton du bandeau de la bêta figée. Ce n'est pas le widget : aucune
// connexion, aucun script en ligne, rien que ses propres fichiers (politique de sécurité du contenu), et chaque fichier qu'elle cite est dans l'arbre.
if (has('nouveautes.html')) {
  const raw = read('nouveautes.html');
  const page = raw.replace(/<!--[\s\S]*?-->/g, comment => comment.replace(/[^\n]/g, ' '));
  const meta = page.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/);
  if (!meta) {
    fail('nouveautes.html : aucune politique de sécurité du contenu (<meta http-equiv="Content-Security-Policy">)');
  } else {
    if (meta.index > page.indexOf('<script') && page.indexOf('<script') >= 0) fail('nouveautes.html : la politique de sécurité du contenu vient après le premier <script>');
    const directives = Object.fromEntries(meta[1].split(';').map(directive => directive.trim().split(/\s+/)).filter(directive => directive[0]).map(directive => [directive[0], directive.slice(1).join(' ')]));
    if (directives['default-src'] !== "'none'") fail("nouveautes.html : default-src doit être 'none' (rien que ce que la politique nomme)");
    if (directives['script-src'] !== "'self'") fail(`nouveautes.html : script-src doit être 'self' seul (ses propres scripts) : ${directives['script-src'] || 'absent'}`);
    if (directives['connect-src'] !== "'none'") fail("nouveautes.html : connect-src doit être 'none' (la page ne se connecte à rien)");
  }
  for (const match of page.matchAll(/<script\b([^>]*)>/gi)) if (!/\bsrc\s*=/i.test(match[1])) fail('nouveautes.html : un script en ligne (la politique de la page le refuse : tous ses scripts sont des fichiers)');
  const missing = [];
  for (const match of page.matchAll(/\b(?:src|href)="([^"#]+)"/g)) {
    const target = match[1].split('?')[0];
    if (/^(https?:|\/\/|data:|mailto:|javascript:)/i.test(target)) continue;
    if (!has(target.replace(/^\.\//, ''))) missing.push(target);
  }
  if (missing.length) fail(`nouveautes.html cite des fichiers absents de l'arbre : ${[...new Set(missing)].join(', ')}`);
}

// GitHub Pages (Jekyll) ne sert aucun fichier ni dossier dont le nom commence par « _ » ou « . » : ce que le widget charge n'en porte pas (templates-gallery/_tables/ répondait 404 en ligne le 09/10 ; il s'appelle families/).
{
  const hidden = files.filter(file => /^(css|js|img|templates-gallery)\//.test(file.rel) && file.rel.split('/').some(part => /^[_.]/.test(part)));
  if (hidden.length) fail(`un fichier ou un dossier que le widget charge porte un nom qui commence par « _ » ou « . » (GitHub Pages ne le sert pas, il répond 404 en ligne) : ${hidden.slice(0, 4).map(file => file.rel).join(', ')}`);
}

if (has('templates-gallery/catalogue.json')) {
  try {
    const entries = JSON.parse(read('templates-gallery/catalogue.json'));
    for (const entry of entries) {
      for (const key of ['screenshot', 'html', 'schema', 'pack', 'headerFooter']) {
        if (entry[key] && !has(`templates-gallery/${entry[key]}`)) fail(`templates-gallery/catalogue.json : « ${entry.id || entry.name} » cite ${entry[key]}, absent de l'arbre`);
      }
      // Les captures de l'aperçu, et le fichier de tables de la famille que le pack du modèle nomme.
      for (const shot of Array.isArray(entry.preview) ? entry.preview : []) {
        if (shot && shot.src && !has(`templates-gallery/${shot.src}`)) fail(`templates-gallery/catalogue.json : « ${entry.id || entry.name} » cite la capture ${shot.src}, absente de l'arbre`);
      }
      if (entry.pack && has(`templates-gallery/${entry.pack}`)) {
        let pack = null;
        try { pack = JSON.parse(read(`templates-gallery/${entry.pack}`)); } catch (error) { fail(`templates-gallery/${entry.pack} illisible : ${error.message}`); }
        if (pack && pack.family && !has(`templates-gallery/families/${pack.family}.json`)) fail(`templates-gallery/${entry.pack} : la famille ${pack.family} n'a pas de fichier templates-gallery/families/${pack.family}.json`);
      }
    }
  } catch (error) {
    fail(`templates-gallery/catalogue.json illisible : ${error.message}`);
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// 4. Console, taille, gabarits restés en place, version
// ---------------------------------------------------------------------------------------------------------------------------------------------
report('warning', 'console.log / console.info dans js/ (la console de la personne qui ouvre le widget)', grep(/\bconsole\.(log|info)\b/, textFiles.filter(file => file.rel.startsWith('js/'))), 3);
for (const file of files) if (file.size > 2_500_000) warn(`fichier de plus de 2,5 Mo : ${file.rel} (${(file.size / 1e6).toFixed(1)} Mo)`);
report('error', 'un gabarit {{…}} resté dans un document', grep(/\{\{[A-Z_]+\}\}/, textFiles.filter(file => /\.md$|^NOTICE$/.test(file.rel))));

if (version) {
  // Le numéro d'une version publiée ne s'écrit que dans le dépôt public, sans « -dev » (consigne 105 de GFS : le développement porte « X.Y.Z-dev », publier.sh écrit le numéro publié dans js/version.js de l'arbre) :
  // un arbre dont la version, ou celle que js/version.js annonce, finit par « -dev » n'est pas une version qu'on publie.
  if (/-dev(?:\.|$)/.test(version)) fail(`la publication vise ${version} : un numéro de développement (« -dev ») ne se publie pas, donne un numéro de version (publier.sh --version X.Y.Z)`);
  if (has('CHANGELOG.md') && !new RegExp(`^##\\s*\\[?${version.replace(/[.+*?^${}()|[\]\\]/g, '\\$&')}\\]?`, 'm').test(read('CHANGELOG.md'))) {
    fail(`CHANGELOG.md : aucune section « ## [${version}] »`);
  }
  // Réglages > Crédits lit PP_VERSION : sans ce fichier, ou sans la page qui le charge, la version n'apparaît nulle part.
  if (!has('js/version.js')) {
    fail('js/version.js absent de l\'arbre : Réglages > Crédits n\'afficherait aucune version');
  } else {
    const declared = (read('js/version.js').match(/PP_VERSION\s*=\s*['"]([^'"]+)['"]/) || [])[1];
    if (!declared) fail('js/version.js ne déclare pas PP_VERSION');
    else if (declared !== version) fail(`js/version.js annonce ${declared}, la publication vise ${version}`);
    else if (/-dev(?:\.|$)/.test(declared)) fail(`js/version.js annonce ${declared} : un numéro de développement (« -dev ») ne part pas dans le dépôt public (publier.sh y écrit le numéro publié)`);
    if (has('index.html') && !/<script\b[^>]*\bsrc\s*=\s*["']js\/version\.js(?:\?[^"']*)?["']/.test(read('index.html'))) fail('index.html ne charge pas js/version.js');
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// 5. Les liens des documents publics : fichiers présents, ancres présentes (ancres calculées comme le fait GitHub)
// ---------------------------------------------------------------------------------------------------------------------------------------------
{
  const DOCS = ['README.md', 'SECURITY.md', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'CHANGELOG.md', 'PATCH_NOTES.md', 'CARTE_DU_CODE.md'];
  const blank = match => match.replace(/[^\n]/g, ' ');
  const withoutCode = text => text.replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm, blank).replace(/`[^`\n]*`/g, blank);
  function anchorsOf(text) {
    const seen = new Map();
    const anchors = new Set();
    for (const line of withoutCode(text).split('\n')) {
      const heading = /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(line);
      if (!heading) continue;
      let slug = heading[1].replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').toLowerCase().replace(/[^\p{L}\p{M}\p{N} _-]/gu, '').trim().replace(/ /g, '-');
      const count = seen.get(slug) || 0;
      seen.set(slug, count + 1);
      if (count) slug += `-${count}`;
      anchors.add(slug);
    }
    return anchors;
  }
  const parsed = {};
  for (const doc of DOCS) if (has(doc)) parsed[doc] = { text: read(doc), anchors: anchorsOf(read(doc)) };
  const broken = [];
  for (const [doc, { text }] of Object.entries(parsed)) {
    for (const match of withoutCode(text).matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      const target = match[1];
      if (/^(https?:|mailto:|tel:)/i.test(target)) continue;
      const [path, anchor] = target.split('#');
      if (path && !has(path)) { broken.push(`${doc} → ${target} (fichier absent)`); continue; }
      const known = parsed[path || doc]?.anchors;
      if (anchor && known && !known.has(decodeURIComponent(anchor).toLowerCase())) broken.push(`${doc} → ${target} (ancre absente)`);
    }
  }
  if (broken.length) fail(`lien(s) cassé(s) dans les documents publics : ${broken.slice(0, 8).join(' ; ')}${broken.length > 8 ? ` (et ${broken.length - 8} autre(s))` : ''}`);
  if (version && has('README.md') && !read('README.md').includes(version)) warn(`README.md ne cite pas la version ${version}`);
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// 6. La carte du code : chaque fichier qu'elle cite existe, chaque fichier de js/ y figure
// ---------------------------------------------------------------------------------------------------------------------------------------------
if (has('CARTE_DU_CODE.md')) {
  const cited = new Set([...read('CARTE_DU_CODE.md').matchAll(/`((?:js|css|extensions|img|templates-gallery)\/[A-Za-z0-9_./-]+\.[A-Za-z0-9]+|index\.html)`/g)].map(match => match[1]));
  const dead = [...cited].filter(path => !has(path));
  if (dead.length) fail(`CARTE_DU_CODE.md cite des fichiers absents de l'arbre : ${dead.slice(0, 8).join(', ')}${dead.length > 8 ? ` (et ${dead.length - 8} autre(s))` : ''}`);
  // Les feuilles de style s'y disent en bloc (« les 31 autres vont chacune avec un module ») : seuls les fichiers de js/ y ont chacun leur ligne.
  const jsFiles = files.filter(file => /^js\/[^/]+\.js$/.test(file.rel));
  const absent = jsFiles.filter(file => !cited.has(file.rel)).map(file => file.rel);
  if (absent.length) warn(`fichier(s) de js/ sans ligne dans CARTE_DU_CODE.md : ${absent.slice(0, 8).join(', ')}${absent.length > 8 ? ` (et ${absent.length - 8} autre(s))` : ''}`);
  // Les nombres du texte : les fichiers de js/ (en tout et par famille) se comptent au juste, les lignes au vingtième près.
  const text = read('CARTE_DU_CODE.md');
  const statedFiles = [...new Set([...text.matchAll(/(\d+) (?:fichiers dans|files in) `js\/`/g)].map(match => Number(match[1])))];
  if (statedFiles.some(n => n !== jsFiles.length)) warn(`CARTE_DU_CODE.md annonce ${statedFiles.join(' et ')} fichiers dans js/, l'arbre en compte ${jsFiles.length}`);
  // Une famille est ce que la première colonne de son tableau nomme : un fichier que le rôle d'un autre cite (« appelé par js/main.js ») n'est pas à elle. Les familles se partagent
  // ainsi tout js/ (sauf js/main.js, que « Orchestration » dit à part), et leurs nombres s'additionnent.
  const countLines = file => readFileSync(file.abs, 'utf8').split('\n').length - 1;
  const jsByRel = new Map(jsFiles.map(file => [file.rel, file]));
  for (const block of text.split(/^### /m).slice(1)) {
    const heading = block.split('\n')[0].trim();
    const stated = /\((\d+) (?:fichiers|files),/.exec(heading);
    if (!stated) continue;
    const owned = new Set();
    for (const row of block.split(/^#{1,2} /m)[0].split('\n')) {
      if (row.startsWith('| `')) for (const match of row.split('|')[1].matchAll(/`(js\/[A-Za-z0-9_.-]+\.js)`/g)) owned.add(match[1]);
    }
    if (Number(stated[1]) !== owned.size) warn(`CARTE_DU_CODE.md : « ${heading} » annonce ${stated[1]} fichiers, son tableau en cite ${owned.size}`);
    // Les lignes du titre, comme celles du volume, se tiennent au vingtième près (au moins 50 lignes de marge pour les petites familles : les titres s'arrondissent à la dizaine ou à la centaine).
    const statedFamilyLines = /, (\d[\d ,]*) (?:lignes|lines)\)/.exec(heading);
    if (statedFamilyLines) {
      const familyLines = [...owned].reduce((total, rel) => total + (jsByRel.has(rel) ? countLines(jsByRel.get(rel)) : 0), 0);
      if (Math.abs(Number(statedFamilyLines[1].replace(/[ ,]/g, '')) - familyLines) > Math.max(familyLines / 20, 50)) warn(`CARTE_DU_CODE.md : « ${heading} » annonce ${statedFamilyLines[1]} lignes, ses fichiers en comptent ${familyLines}`);
    }
  }
  const lines = jsFiles.reduce((total, file) => total + countLines(file), 0);
  for (const match of text.matchAll(/\((\d[\d ,]*) (?:lignes|lines) ?:/g)) {
    const statedLines = Number(match[1].replace(/[ ,]/g, ''));
    if (Math.abs(statedLines - lines) > lines / 20) warn(`CARTE_DU_CODE.md annonce ${match[1]} lignes dans js/, l'arbre en compte ${lines}`);
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// 7. Le README dit ce que le widget garde dans le navigateur : chaque clé du localStorage, nommée en français et en anglais
// ---------------------------------------------------------------------------------------------------------------------------------------------
if (has('README.md')) {
  // Clé du code (ou préfixe, quand elle finit par « _ ») → les mots par lesquels le paragraphe « Aucune donnée n'est stockée hors de Grist » la nomme, en français puis en anglais.
  const STORED = {
    pp_lang: ['langue', 'language'],
    pp_theme: ['thème', 'theme'],
    pp_palette: ['palette de couleurs', 'color palette'],
    pp_bubble_marks: ['mise en forme des bulles', 'formatting of bubbles'],
    pp_alt_reminder: ['rappel des images sans texte alternatif', 'reminder about images without alternative text'],
    pp_etat_declaration: ['déclaration du mode identité de l\'état', 'declaration for the state identity mode'],
    pp_variable_tip: ['info-bulle de valeur d\'une variable', 'variable value tooltip'],
    pp_french_typography: ['typographie française à la frappe', 'french typography while typing'],
    pp_word_count: ['compteur de mots', 'word counter'],
    pp_table_padding: ['marges des cases des nouveaux tableaux', 'cell padding of new tables'],
    pp_last_mode: ['dernier mode choisi (édition ou lecture)', 'last mode chosen (edit or read)'],
    pp_trigger_char: ['touches', 'keys'],
    pp_expansion_char: ['touches', 'keys'],
    pp_mention_char: ['touches', 'keys'],
    pp_shortcuts: ['raccourcis', 'shortcuts'],
    pp_shortcuts_view: ['vue de leur panneau', 'view of their panel'],
    pp_mail_client: ['messagerie', 'mail program'],
    pp_zimbra_url: ['adresse du webmail zimbra', 'zimbra webmail address'],
    pp_mail_help: ['où vous lisez vos emails', 'where you read your emails'],
    pp_email_length_warning: ['avertissement « email trop long »', 'warning “email too long”'],
    pp_autosave_enabled: ['enregistrement automatique', 'autosave'],
    pp_autosave_cut: ["documents dont l'enregistrement automatique est coupé", 'documents whose autosave is turned off'],
    pp_frame_open: ["document que le cadre montrait, pour le rouvrir s'il est rechargé", 'document the frame was showing, to reopen it if it is reloaded'],
    pp_track_format: ['suivre la mise en forme', 'track formatting'],
    pp_sheet_assembly: ['assemblage avant impression', 'sheet assembly before printing'],
    pp_export_destination: ['destination des pdf', 'pdf destination'],
    pp_export_pdf_many: ['pdf en plusieurs fichiers', 'pdfs in several files'],
    pp_export_attach: ['joindre à la ligne', 'attach to the row'],
    pp_page_zoom: ['niveau de zoom', 'zoom level'],
    pp_heading_fold: ['titres repliés par document', 'folded headings per document'],
    pp_pdf_protection: ['pdf protégé', 'protected pdf'],
    pp_news_seen: ['fenêtre des nouveautés', 'news window'],
    pp_layer_checks: ['images devant ou derrière le texte', 'images in front of or behind the text'],
    pp_doubles_kept: ['la réponse « la garder »', 'the “keep it” answer'],
    pp_schema_: ['renommages', 'renames'],
  };
  const entryOf = key => Object.keys(STORED).find(name => key === name || (name.endsWith('_') && key.startsWith(name)));
  // Des OPTIONS DU WIDGET, gardées par Grist avec le widget (pas dans le navigateur) mais nommées `pp_*` : Grist Factory Suite ne déclare, et donc ne retient, que des clés `pp_*` (consigne 001, règle 2).
  // Elles ne sont pas du stockage du navigateur : le README n'a pas à les nommer dans son paragraphe sur le `localStorage`.
  const IN_GRIST = new Set(['pp_attach_column', 'pp_attach_mode', 'pp_view_open_mode']);
  const used = new Map();
  for (const file of textFiles.filter(file => file.rel.startsWith('js/') || file.rel === 'index.html')) {
    for (const match of readFileSync(file.abs, 'utf8').matchAll(/['"`](pp_[A-Za-z0-9_]+)/g)) if (!used.has(match[1]) && !IN_GRIST.has(match[1])) used.set(match[1], file.rel);
  }
  const readme = read('README.md');
  const paragraphs = { fr: /Aucune donnée n'est stockée hors de Grist[\s\S]*?\n\s*\n/, en: /No data is ever stored outside of Grist[\s\S]*?\n\s*\n/ };
  const said = {};
  for (const [lang, pattern] of Object.entries(paragraphs)) {
    const found = readme.match(pattern);
    said[lang] = found ? found[0].replace(/\s+/g, ' ').toLowerCase() : null;
    if (!found && used.size) fail(`README.md : le paragraphe sur le stockage du navigateur (${lang === 'fr' ? 'français' : 'anglais'}) est introuvable`);
  }
  for (const [key, file] of used) {
    const name = entryOf(key);
    if (!name) { fail(`le code garde « ${key} » dans le navigateur (${file}) sans que controles.mjs le connaisse : l'ajouter à STORED et au paragraphe du README sur le stockage (français et anglais)`); continue; }
    ['fr', 'en'].forEach((lang, index) => {
      if (said[lang] && !said[lang].includes(STORED[name][index])) fail(`README.md (${lang === 'fr' ? 'français' : 'anglais'}) ne nomme pas ce que garde « ${key} » : « ${STORED[name][index]} » absent du paragraphe sur le stockage du navigateur`);
    });
  }
  if (used.size) for (const name of Object.keys(STORED)) if (![...used.keys()].some(key => entryOf(key) === name)) warn(`STORED (controles.mjs) cite « ${name} », que le code ne garde plus : le README en parle-t-il encore ?`);
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
for (const message of errors) console.log(`ERREUR         ${message}`);
for (const message of warnings) console.log(`AVERTISSEMENT  ${message}`);
console.log(`\n${files.length} fichiers lus (${textFiles.length} en texte) : ${errors.length} erreur(s), ${warnings.length} avertissement(s).`);
process.exit(errors.length ? 1 : 0);
