#!/usr/bin/env node
// Préparer ce que GitHub Pages publie : une COPIE de l'arbre du dépôt, allégée (outils/alleger-publication.mjs) puis assemblée (outils/assembler-publication.mjs).
// Lancé par le flux GitHub Actions `.github/workflows/publier-pages.yml` ; utilisable à la main pour voir ce qui serait publié (node outils/preparer-publication.mjs /tmp/site, puis un serveur statique sur ce dossier).
//
// Règle de fond : le site doit TOUJOURS pouvoir se publier. Si l'allègement ou l'assemblage échoue (un fichier qui ne passe pas ses preuves, une erreur de l'outil), la copie garde ce qu'elle a avant l'étape (les fichiers
// d'origine, `index.html` d'origine) : le site marche, plus lentement, et l'avertissement est écrit (`::warning::` dans le journal GitHub Actions). Jamais d'arbre à demi assemblé : l'assemblage n'écrit qu'une fois toutes ses
// preuves passées, et une erreur pendant l'écriture remet `index.html` et efface les fichiers `assemblage-*`.
//
// Ce que la copie ne reprend pas : `.git` (à la racine et dans kit/), `.github`, `node_modules`, `dev-tests/.offline-cache` (le miroir des CDN des essais, non versionné), `_test-harness.html` (généré par les essais) et le dossier de sortie lui-même.
// Tout le reste est publié comme avant (le dépôt est servi tel quel depuis le début) : kit/, vendor/, modeles/, vitrine/, templates-gallery/, nouveautes.html…
//
// Usage : node outils/preparer-publication.mjs <dossier de sortie> [--source <dépôt>] [--sans-assemblage | --tel-quel]
//   --tel-quel : la copie du dépôt, sans rien y changer (le site comme avant l'assemblage).
//   --sans-assemblage : n'allège que (le site de repli, ou pour comparer). Le dossier de sortie doit être absent ou vide.
// Code de sortie : 0 un site publiable est prêt (assemblé ou, avec avertissement, de repli), 1 la copie a échoué, 2 usage.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { alleger } from './alleger-publication.mjs';
import { assembler } from './assembler-publication.mjs';

const DEPOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const EXCLUS = ['.git', '.github', 'node_modules', 'dev-tests/.offline-cache', '_test-harness.html'];
const dansGitHub = process.env.GITHUB_ACTIONS === 'true';
const avertir = texte => console.warn((dansGitHub ? '::warning::' : 'AVERTISSEMENT : ') + texte.replace(/\n/g, ' '));

export function preparer(source, sortie, { assemblage = true, allegement = true } = {}) {
  const resume = { copie: false, allege: null, assemble: null, avertissements: [] };
  const note = (texte) => { resume.avertissements.push(texte); avertir(texte); };
  if (existsSync(sortie) && readdirSync(sortie).length) throw new Error(sortie + ' n\'est pas vide');
  mkdirSync(sortie, { recursive: true });
  const dedans = (chemin) => { const r = relative(source, chemin).split(sep).join('/'); return r; };
  cpSync(source, sortie, {
    recursive: true,
    filter: (chemin) => {
      if (resolve(chemin) === sortie || resolve(chemin).startsWith(sortie + sep)) return false;
      const r = dedans(chemin);
      if (r.split('/').pop() === '.git') return false;   // celui de la racine et celui du kit (un fichier qui renvoie au dépôt du sous-module)
      return !EXCLUS.some(x => r === x || r.startsWith(x + '/'));
    },
  });
  resume.copie = true;

  // 1. Les commentaires. Un fichier refusé reste tel quel (publiable) ; une erreur de l'outil laisse ce qui a été écrit (chaque fichier est écrit entier, après sa preuve).
  if (!allegement) return resume;   // `--tel-quel` : la copie du dépôt, rien d'autre (le site comme avant)
  try {
    const b = alleger(sortie, { ecrire: true });
    resume.allege = { fichiers: b.fichiers, alleges: b.allegés, refuses: b.refusés.length, gzAvant: b.gzAvant, gzApres: b.gzApres };
    for (const r of b.refusés) note('allègement : ' + r.nom + ' reste tel quel (' + r.raison + ')');
  } catch (e) { note('allègement impossible (' + e.message + ') : les fichiers restent tels quels'); }
  if (!assemblage) return resume;

  // 2. L'assemblage. L'index d'origine est gardé : une erreur de l'outil le remet.
  const indexAvant = readFileSync(join(sortie, 'index.html'));
  try {
    const b = assembler(sortie, { ecrire: true });
    resume.assemble = { scripts: b.fichiersJs, morceauxJs: b.morceauxJs, feuilles: b.fichiersCss, morceauxCss: b.morceauxCss, gzAvant: b.gzAvant, gzApres: b.gzApres };
    for (const a of b.avertissements) note('assemblage : ' + a);
    for (const r of b.refusees) note('assemblage : ' + r.nom + ' reste tel quel (' + r.raison + ')');
    verifierSite(sortie);
  } catch (e) {
    note('assemblage impossible (' + e.message + ') : le site est publié sans assemblage');
    writeFileSync(join(sortie, 'index.html'), indexAvant);
    for (const dossier of ['js', 'css']) for (const nom of readdirSync(join(sortie, dossier))) if (/^assemblage-\d+\.(js|css)$/.test(nom)) rmSync(join(sortie, dossier, nom));
    rmSync(join(sortie, 'assemblage.json'), { force: true });
    resume.assemble = null;
  }
  return resume;
}

// Chaque fichier local que index.html cite existe (le dernier filet : une faute de l'outil, un fichier oublié par la copie).
function verifierSite(sortie) {
  const html = readFileSync(join(sortie, 'index.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  const manque = [...html.matchAll(/(?:src|href)="((?:js|css|extensions|vendor|kit|img)\/[^"?#]+)/g)].map(m => m[1]).filter(nom => !existsSync(join(sortie, nom)));
  if (manque.length) throw new Error('index.html cite des fichiers absents : ' + [...new Set(manque)].slice(0, 5).join(', '));
}

function main(args) {
  const options = new Set(args.filter(a => a.startsWith('--') && a !== '--source'));
  const iSource = args.indexOf('--source');
  const source = iSource === -1 ? DEPOT : resolve(args[iSource + 1] || '');
  const valeurSource = iSource === -1 ? -1 : iSource + 1;
  const reste = args.filter((a, i) => !a.startsWith('--') && i !== valeurSource);
  const inconnues = [...options].filter(o => !['--sans-assemblage', '--tel-quel', '--help', '-h'].includes(o));
  if (options.has('--help') || reste.length !== 1 || inconnues.length || (iSource !== -1 && !args[iSource + 1])) {
    console.error('Usage : node outils/preparer-publication.mjs <dossier de sortie> [--source <dépôt>] [--sans-assemblage | --tel-quel]');
    return 2;
  }
  const sortie = resolve(reste[0]);
  if (sortie === source || source.startsWith(sortie + sep)) { console.error('ERREUR : le dossier de sortie ne peut pas être le dépôt ni un dossier qui le contient'); return 2; }
  try {
    const r = preparer(source, sortie, { assemblage: !options.has('--sans-assemblage') && !options.has('--tel-quel'), allegement: !options.has('--tel-quel') });
    const mo = n => (n / 1e6).toFixed(2).replace('.', ',') + ' Mo';
    console.log('Site prêt : ' + sortie);
    if (r.allege) console.log('  commentaires retirés : ' + r.allege.alleges + ' fichiers sur ' + r.allege.fichiers + ' (gzip ' + mo(r.allege.gzAvant) + ' → ' + mo(r.allege.gzApres) + ')');
    if (r.assemble) console.log('  assemblé : ' + r.assemble.scripts + ' scripts → ' + r.assemble.morceauxJs + ', ' + r.assemble.feuilles + ' feuilles → ' + r.assemble.morceauxCss);
    else if (options.has('--tel-quel')) console.log('  tel quel (demandé) : ni commentaires retirés, ni assemblage');
    else if (options.has('--sans-assemblage')) console.log('  sans assemblage (demandé)');
    else console.log('  SANS ASSEMBLAGE (repli) : voir les avertissements');
    return 0;
  } catch (e) { console.error('ERREUR : ' + e.message); return 1; }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main(process.argv.slice(2)));
