// Petit chargeur pour tester en Node, SANS Playwright/navigateur, un module écrit comme les autres
// scripts classiques du projet (`const X = (function(){...})();`, partagé par scope global comme le
// sont deux <script> d'une même page - cf. js/templates.js, js/comments.js). Réservé aux modules qui
// n'ont pas encore de <script> dans index.html (donc invisibles à _test-harness.html tant que le
// câblage n'est pas fait, cf. dev-tests/generate-harness.sh) et/ou purement logiques (aucun DOM réel
// nécessaire). Une fois un module câblé dans index.html, sa vraie suite de non-régression doit passer
// par dev-tests/run-headless.mjs (le vrai DOM + grist-stub.js) - ne pas la laisser vivre ici.
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// Le global `WhiteLabel` (js/white-label.js, la marque blanche et les noms de la suite, consigne 122 de GFS) tel qu'il répond SANS `marque=0` : les modules qui disent « GFS » dans un message d'erreur ou qui signent un fichier
// le lisent comme un global nu. Les noms sont ceux du kit (kit/js/noms.js), jamais écrits ici ; sans le kit (essai lancé sans `git submodule update --init kit`), `fill` rend le texte tel quel et un essai qui lit un nom échoue
// pour cette raison, comme les autres essais « kit absent ». Un essai de la marque blanche elle-même passe son propre `WhiteLabel` dans `globals`.
let kitNames = null;
try { kitNames = await import(pathToFileURL(join(ROOT, 'kit', 'js', 'noms.js')).href); } catch (e) { kitNames = null; }
export const WHITE_LABEL_OFF = Object.freeze({
  on: false,
  ready: Promise.resolve(true),
  fill: (text, lang) => {
    if (!kitNames || typeof text !== 'string') return text;
    const language = lang === 'en' ? 'en' : 'fr';
    return kitNames.fillNames(text, kitNames.namesFor({ whiteLabel: false, lang: language }), language);
  },
  pending: () => false,
  onNames: callback => callback(),
  signature: () => (kitNames ? kitNames.NOMS.marque : ''),
});

export function createContext(globals) {
  // `__schemaNames` : le mode des noms du widget que js/schema-columns.js lit au chargement ; « legacy » : le document porte les noms d'avant et le widget n'y touche pas (un essai qui joue autre chose le dit dans `globals`).
  return vm.createContext(Object.assign({ console, __schemaNames: 'legacy', WhiteLabel: WHITE_LABEL_OFF }, globals));
}

export function loadScript(context, relPath) {
  const abs = join(ROOT, relPath);
  vm.runInContext(readFileSync(abs, 'utf8'), context, { filename: abs });
}

// Évalue une expression (pas une instruction) dans le contexte - sert à la fois à appeler le module
// chargé et à faire ressortir le résultat vers ce process Node.
export function evalIn(context, expr) {
  return vm.runInContext(expr, context);
}

// Ce que Grist rend de `_grist_Tables` et de `_grist_Tables_column` pour un faux document dont les tables sont `{ tableId: [colId, ...] }` (manualSort en plus, comme Grist) : de quoi lire les colonnes d'une
// table SANS la lire (SchemaColumns.columnIds, consigne 103 de GFS). `null` quand `name` n'est pas une de ces deux métadonnées : le faux document sert alors sa propre table.
export function metadataOf(name, tables) {
  const ids = Object.keys(tables);
  if (name === '_grist_Tables') return { id: ids.map((_, i) => i + 1), tableId: ids.slice() };
  if (name !== '_grist_Tables_column') return null;
  const out = { id: [], parentId: [], colId: [] };
  let rowId = 1;
  ids.forEach((tableId, at) => ['manualSort'].concat(tables[tableId]).forEach((colId) => { out.id.push(rowId++); out.parentId.push(at + 1); out.colId.push(colId); }));
  return out;
}

let failures = 0;
let total = 0;
export function check(name, pass, notes) {
  total++;
  if (pass) console.log('  ok   - ' + name);
  else { failures++; console.log('  FAIL - ' + name + (notes !== undefined ? ' (' + notes + ')' : '')); }
}
export function summarizeAndExit() {
  console.log(`${total - failures}/${total} passés`);
  process.exit(failures ? 1 : 0);
}
