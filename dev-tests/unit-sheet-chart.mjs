#!/usr/bin/env node
// Tests purs (sans navigateur) du calcul qui pose un graphique de tableur dans la Grille - SheetChart (js/office-chart.js), commun à l'import Excel (js/grid-xlsx-import.js) et à l'import OpenDocument (js/ods-import.js).
// Choix d'Antoine du 17/12 : « Sur les cases qu'il recouvre » - un graphique d'Excel ou de Calc est posé sur les cases qu'il recouvre ; vides, elles fusionnent en UNE case qui porte le graphique, à sa place et à sa taille ;
// sinon il n'est pas posé et ses chiffres vont au compte rendu (rien ne disparaît). Ce que ces essais fixent :
//  - les bords des colonnes et des lignes (une colonne ou une ligne masquée ne prend aucune place) et la boîte du graphique en px, pour les trois façons dont Excel l'ancre (deux cases, une case et une taille, une position) ;
//  - les cases qu'il recouvre : le bord de case le plus proche de chacun des siens (un graphique qui déborde d'un peu ne prend pas la case voisine), au moins une case, `outside` quand il sort de la feuille connue ;
//  - la pose : cases vides, une valeur qui l'empêche, une fusion que le graphique coupe qui l'empêche, une fusion qu'il recouvre en entier qui s'efface, deux graphiques qui se recouvrent (le premier, dans l'ordre de la
//    feuille, est posé), les limites d'une grille (lignes, colonnes, cases), une plage sans taille (lignes masquées) ;
//  - les chiffres redits au compte rendu (titre, genre, séries, lignes, et ce qui est coupé).
// Lancer : node dev-tests/unit-sheet-chart.mjs
import { createContext, loadScript, evalIn, check, summarizeAndExit } from './unit-harness.mjs';

const json = value => JSON.stringify(value);
const same = (a, b) => json(a) === json(b);

// Ce que le script lit au chargement dans `ExportCommon.Ooxml` ; ces essais n'ouvrent aucun XML (le calcul est pur).
const none = () => [];
const context = createContext({ ExportCommon: { Ooxml: { kids: none, kid: () => null, descendants: none, relAttr: () => null, numAttrOf: () => () => 0 } } });
loadScript(context, 'js/office-chart.js');
const run = expression => JSON.parse(json(evalIn(context, expression)));

// Une feuille de colonnes de 64 px et de lignes de 20 px (celles d'Excel sans largeur écrite).
const AXES = 'const AXES = { colEdges: SheetChart.edgesOf(100, () => 64), rowEdges: SheetChart.edgesOf(1000, () => 20) };';
evalIn(context, AXES);

// --- Les bords et la boîte --------------------------------------------------------------------------------------------------------------------------------------------------------------------
check('les bords sont cumulés (la case n commence au bord n - 1) et une colonne masquée (taille nulle) double le bord sans rien prendre', same(run('SheetChart.edgesOf(4, n => [64, 0, 128, 64][n - 1])'), [0, 64, 64, 192, 256]));

const two = '{ kind: \'two\', from: { col: 3, colOff: 0, row: 1, rowOff: 0 }, to: { col: 11, colOff: 0, row: 14, rowOff: 0 } }';
check('un graphique ancré de la case D2 à la case L15 (twoCellAnchor) a la boîte de ces cases : 512 x 260 px à 192, 20', same(run(`SheetChart.boxOf(${two}, AXES)`), { x: 192, y: 20, w: 512, h: 260 }));
check('les décalages dans la case (EMU, 9 525 par px) comptent : 10 px de plus à gauche en haut, 4 px de moins à droite en bas', same(run('SheetChart.boxOf({ kind: \'two\', from: { col: 3, colOff: 95250, row: 1, rowOff: 95250 }, to: { col: 11, colOff: 0, row: 14, rowOff: 0 } }, AXES)'), { x: 202, y: 30, w: 502, h: 250 }));
check('un graphique ancré à une case et à une taille (oneCellAnchor) : la boîte part de la case et prend la taille donnée', same(run('SheetChart.boxOf({ kind: \'one\', from: { col: 3, colOff: 0, row: 1, rowOff: 0 }, ext: { cx: 512 * 9525, cy: 260 * 9525 } }, AXES)'), { x: 192, y: 20, w: 512, h: 260 }));
check('un graphique à une position de la feuille (absoluteAnchor) : la boîte est celle-là', same(run('SheetChart.boxOf({ kind: \'abs\', pos: { x: 100 * 9525, y: 40 * 9525 }, ext: { cx: 200 * 9525, cy: 100 * 9525 } }, AXES)'), { x: 100, y: 40, w: 200, h: 100 }));

// --- Les cases qu'il recouvre -----------------------------------------------------------------------------------------------------------------------------------------------------------------
check('la boîte de D2 à L15 recouvre les cases D2:K14 (colonnes 4 à 11, lignes 2 à 14), 512 x 260 px, dans la feuille', same(run('SheetChart.rectOf({ x: 192, y: 20, w: 512, h: 260 }, AXES)'), { r1: 2, c1: 4, r2: 14, c2: 11, w: 512, h: 260, outside: false }));
check('un graphique qui déborde d\'un peu sur la case voisine (20 px sur 64) ne la prend pas : le bord le plus proche l\'emporte', same(run('SheetChart.rectOf({ x: 192 + 20, y: 20, w: 512, h: 260 }, AXES)'), { r1: 2, c1: 4, r2: 14, c2: 11, w: 512, h: 260, outside: false }));
check('au-delà de la moitié de la case voisine (44 px sur 64), il la prend', run('SheetChart.rectOf({ x: 192, y: 20, w: 512 + 44, h: 260 }, AXES)').c2 === 12);
check('un graphique minuscule recouvre quand même une case (au moins une)', same(run('SheetChart.rectOf({ x: 200, y: 25, w: 1, h: 1 }, AXES)'), { r1: 2, c1: 4, r2: 2, c2: 4, w: 64, h: 20, outside: false }));
const edgeCase = run('SheetChart.rectOf({ x: 6400 - 100, y: 20, w: 300, h: 100 }, AXES)');
check('un graphique qui sort des bords connus (au-delà de la colonne 100) est dit `outside`, la grille ne peut pas le porter', edgeCase.outside === true);
const hiddenRect = run('(() => { const axes = { colEdges: SheetChart.edgesOf(10, c => (c === 5 ? 0 : 64)), rowEdges: SheetChart.edgesOf(10, () => 20) }; return SheetChart.rectOf({ x: 64, y: 0, w: 256, h: 40 }, axes); })()');
check('une colonne masquée sous le graphique ne compte pas dans sa taille en px (cinq colonnes dont une masquée : 256 px, quatre colonnes visibles de 64)', hiddenRect.w === 256 && hiddenRect.c2 - hiddenRect.c1 + 1 === 5, hiddenRect);

// --- La pose ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
const LIMITS = '{ rows: 1000, cols: 100, cells: 5000 }';
const rect = (r1, c1, r2, c2) => `{ r1: ${r1}, c1: ${c1}, r2: ${r2}, c2: ${c2}, w: 512, h: 260, outside: false }`;
const planOf = (items, { extent = '{ rows: 4, cols: 2 }', filled = '() => false', merges = '[]', limits = LIMITS } = {}) => run(`(() => { const p = SheetChart.plan(${items}, { extent: ${extent}, filled: ${filled}, merges: ${merges}, limits: ${limits} }); return { placed: p.placed.map(i => i.id), loose: p.loose.map(i => i.id), extent: p.extent }; })()`);

check('un graphique sur des cases vides est posé ; la feuille s\'étend jusqu\'à sa dernière case (ligne 14, colonne 11)', same(planOf(`[{ id: 'A', rect: ${rect(2, 4, 14, 11)} }]`), { placed: ['A'], loose: [], extent: { rows: 14, cols: 11 } }));
check('une case qui a une valeur sous le graphique l\'empêche : il n\'est pas posé (le compte rendu redit ses chiffres), la feuille ne grandit pas', same(planOf(`[{ id: 'A', rect: ${rect(2, 1, 6, 5)} }]`, { filled: '(r, c) => r === 2 && c === 1' }), { placed: [], loose: ['A'], extent: { rows: 4, cols: 2 } }));
check('une fusion que le graphique coupe l\'empêche', same(planOf(`[{ id: 'A', rect: ${rect(2, 4, 14, 11)} }]`, { merges: '[{ r1: 2, c1: 11, r2: 4, c2: 13 }]' }), { placed: [], loose: ['A'], extent: { rows: 4, cols: 2 } }));
check('une fusion que le graphique recouvre en entier ne l\'empêche pas (elle s\'efface devant lui)', same(planOf(`[{ id: 'A', rect: ${rect(2, 4, 14, 11)} }]`, { merges: '[{ r1: 3, c1: 5, r2: 4, c2: 6 }]' }).placed, ['A']));
check('deux graphiques qui se recouvrent : le premier dans l\'ordre de la feuille (ligne, puis colonne) est posé, le second non', same(planOf(`[{ id: 'second', rect: ${rect(5, 6, 16, 13)} }, { id: 'first', rect: ${rect(2, 4, 14, 11)} }]`), { placed: ['first'], loose: ['second'], extent: { rows: 14, cols: 11 } }));
check('deux graphiques côte à côte sont posés tous les deux, rendus dans l\'ordre de la feuille', same(planOf(`[{ id: 'right', rect: ${rect(2, 12, 14, 19)} }, { id: 'left', rect: ${rect(2, 4, 14, 11)} }]`).placed, ['left', 'right']));
check('un graphique qui ferait dépasser les lignes d\'une grille (1 000) n\'est pas posé', same(planOf(`[{ id: 'A', rect: ${rect(990, 4, 1010, 11)} }]`).placed, []));
check('un graphique qui ferait dépasser les colonnes d\'une grille (100) n\'est pas posé', same(planOf(`[{ id: 'A', rect: ${rect(2, 90, 14, 110)} }]`).placed, []));
check('un graphique qui ferait dépasser le nombre de cases d\'une grille (5 000) n\'est pas posé, même dans les lignes et les colonnes permises', same(planOf(`[{ id: 'A', rect: ${rect(2, 4, 90, 60)} }]`).placed, []));
check('un graphique hors des bords connus (`outside`) ou sans taille (lignes ou colonnes masquées) n\'est pas posé', same(planOf("[{ id: 'out', rect: { r1: 2, c1: 4, r2: 14, c2: 11, w: 512, h: 260, outside: true } }, { id: 'flat', rect: { r1: 2, c1: 4, r2: 3, c2: 5, w: 0, h: 20, outside: false } }]").placed, []));
check('une feuille sans autre contenu que le graphique : la feuille a les dimensions du graphique', same(planOf(`[{ id: 'A', rect: ${rect(2, 4, 14, 11)} }]`, { extent: '{ rows: 0, cols: 0 }' }).extent, { rows: 14, cols: 11 }));

// --- Les chiffres redits ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
const MODEL = '{ title: \'Parts\', categories: [\'Santé\', \'Social\'], series: [{ name: \'Part\', values: [50, null] }, { name: \'Reste\', values: [1.5, 2] }] }';
check('les chiffres d\'un graphique en texte : le titre et le genre, les séries en tête, une ligne par catégorie, une valeur absente laissée vide', run(`SheetChart.figuresText(${MODEL}, { kindLabel: 'Secteurs' })`) === '« Parts » · Secteurs\n   | Part | Reste\n  Santé | 50 | 1.5\n  Social |  | 2');
check('un graphique sans titre ni genre n\'écrit pas de ligne vide en tête', run(`SheetChart.figuresText({ categories: ['a'], series: [{ name: 'S', values: [1] }] })`).split('\n')[0] === '—');
const longModel = '{ title: \'T\', categories: Array.from({ length: 30 }, (_, i) => \'c\' + i), series: [{ name: \'S\', values: Array.from({ length: 30 }, (_, i) => i) }] }';
const long = run(`SheetChart.figuresText(${longModel}, { maxRows: 5 })`).split('\n');
check('au-delà de `maxRows` lignes, la fin est dite coupée avec ce qui reste (25), sans rien inventer', long.length === 2 + 5 + 1 && long[long.length - 1] === '  … (+25)', long);

summarizeAndExit();
