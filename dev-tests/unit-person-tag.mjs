#!/usr/bin/env node
// Taguer une personne dans un commentaire (consigne 113 de GFS, point 2 ; contrats de GFS 11.18 points 5 à 7 et 5.4 point 16 ; kit 0.32.0), sans navigateur (dev-tests/unit-harness.mjs) : js/person-tag.js (le tag `@[Nom](adresse)`) et le geste
// `GfsLink.choosePerson` du lien de l'app (js/gfs-link.js). Le parcours dans le navigateur, à la vraie souris et au vrai clavier, est dans dev-tests/verify-person-tag-mouse.mjs.
//  1. LE TAG : `format` écrit `@[Nom](adresse)` d'une personne de l'annuaire (le nom sur une ligne, 80 signes au plus, sans `[` ni `]` - ils deviennent des parenthèses -, jamais un signe coupé en deux ; l'adresse rognée, sans espace ni
//     parenthèse ; l'adresse tient lieu de nom quand l'annuaire n'en donne pas ; `null` sans adresse utilisable) ; `parse` le relit tel que GFS le lit (un nom d'un à 80 signes sans `]` ni retour à la ligne, une adresse sans espace ni
//     parenthèse) ; `plain` le dit « @Nom » ; `startsWord` dit si un signe commence un mot ; `render` en fait une pastille (le texte autour reste du texte) ; sur 400 personnes tirées au hasard, tout tag écrit se relit tel qu'il a été écrit ;
//  2. LE GESTE : `GfsLink.choosePerson({ titre? })` envoie l'appel `choisirPersonne` à GFS avec le titre (une ligne déjà traduite : sinon rien), rend la personne lue par le lecteur du kit (des textes rognés, aucun autre champ ; `null` quand
//     elle annule ou qu'elle n'a ni nom ni adresse), garde le `code` d'un refus de GFS ; un seul choix à la fois (le même, deux gestes de suite : la même promesse, un seul appel ; un autre : `GFS_REFUSE`) ; seule, il rejette sans rien
//     envoyer ; un lecteur du kit qui ne se charge pas rejette sans rien envoyer ;
//  3. LES DÉFAUTS POSÉS À LA MAIN sont attrapés (un `format` qui garde les crochets, qui ne coupe pas à 80, qui coupe un signe en deux, un `parse` qui lit un tag sans adresse, un lien sans garde de choix unique).
// Lancer : node dev-tests/unit-person-tag.mjs
import vm from 'node:vm';
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createContext, check, summarizeAndExit } from './unit-harness.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TAG_FILE = join(ROOT, 'js', 'person-tag.js');
const LINK_FILE = join(ROOT, 'js', 'gfs-link.js');
const KIT_MODULE = join(ROOT, 'kit', 'js', 'person-message.js');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Le lecteur des personnes du kit : le vrai quand le kit est là (git submodule update --init kit), sinon sa copie fidèle (kit 0.32.0, js/person-message.js : des textes rognés, null sans nom ni adresse).
let normalizePerson;
let readerIsTheKits = false;
if (existsSync(KIT_MODULE)) {
  normalizePerson = (await import(pathToFileURL(KIT_MODULE).href)).normalizePerson;
  readerIsTheKits = true;
} else {
  const text = value => (typeof value === 'string' ? value : '');
  normalizePerson = (raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const person = { nom: text(raw.nom).trim(), email: text(raw.email).trim(), titre: text(raw.titre).trim(), telephone: text(raw.telephone).trim(), annuaire: text(raw.annuaire).trim() };
    return person.nom || person.email ? person : null;
  };
}

// ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
// Un faux document : de quoi dessiner une pastille sans navigateur.
function fakeDocument() {
  const node = tag => ({ tagName: tag.toUpperCase(), className: '', textContent: '', title: '', attrs: {}, children: [], setAttribute(key, value) { this.attrs[key] = value; }, appendChild(child) { this.children.push(child); return child; } });
  return {
    createDocumentFragment: () => node('#fragment'),
    createTextNode: text => ({ nodeType: 3, textContent: String(text) }),
    createElement: tag => node(tag),
  };
}

function loadTag(source) {
  const context = createContext({ document: fakeDocument(), I18n: { t: key => key }, GfsLink: undefined });
  vm.runInContext(source, context, { filename: TAG_FILE });
  return vm.runInContext('PersonTag', context);
}

const TAG_SOURCE = readFileSync(TAG_FILE, 'utf8');

// Un tirage reproductible (mulberry32).
function random(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
function tagChecks(PersonTag, label = '') {
  const results = [];
  const note = (name, ok, notes) => results.push({ name: label + name, ok: Boolean(ok), notes });
  const f = person => PersonTag.format(person);

  const jeanne = f({ nom: 'Jeanne Martin', email: 'jeanne.martin@exemple.fr' });
  note('format : `@[Nom](adresse)` d\'une personne de l\'annuaire', jeanne && jeanne.text === '@[Jeanne Martin](jeanne.martin@exemple.fr)' && jeanne.name === 'Jeanne Martin' && jeanne.email === 'jeanne.martin@exemple.fr', JSON.stringify(jeanne));
  note('format : les champs en plus de l\'annuaire (titre, téléphone) ne passent pas dans le tag', f({ nom: 'Jeanne Martin', email: 'j@x.fr', titre: 'Cheffe', telephone: '0102030405' }).text === '@[Jeanne Martin](j@x.fr)');
  note('format : `[` et `]` du nom deviennent des parenthèses (le `]` fermerait le nom)', f({ nom: 'Dupont [RH] (Paris)', email: 'd@x.fr' }).text === '@[Dupont (RH) (Paris)](d@x.fr)', f({ nom: 'Dupont [RH] (Paris)', email: 'd@x.fr' }).text);
  note('format : un nom sur plusieurs lignes, avec espaces insécables et séparateurs de ligne, tient sur une ligne aux espaces simples', f({ nom: 'Anne\r\n Marie  Durand', email: 'a@x.fr' }).name === 'Anne Marie Durand', f({ nom: 'Anne\r\n Marie  Durand', email: 'a@x.fr' }).name);
  note('format : sans nom, l\'adresse en tient lieu', f({ nom: '', email: 'sans.nom@x.fr' }).text === '@[sans.nom@x.fr](sans.nom@x.fr)');
  note('format : un nom d\'espaces seulement vaut sans nom', f({ nom: '  ', email: 'e@x.fr' }).name === 'e@x.fr');
  note('format : 80 signes au plus, coupés à 80', f({ nom: 'N'.repeat(100), email: 'l@x.fr' }).name === 'N'.repeat(80) && f({ nom: 'N'.repeat(80), email: 'l@x.fr' }).name === 'N'.repeat(80));
  const emoji = f({ nom: 'a'.repeat(79) + '😀 suite', email: 'e@x.fr' });
  note('format : jamais un signe coupé en deux à la coupe (un emoji de deux unités à la 80e)', emoji.name === 'a'.repeat(79) && !/[\ud800-\udbff]$/.test(emoji.name), JSON.stringify(emoji.name.slice(-3)));
  note('format : l\'adresse est rognée', f({ nom: 'L', email: '  l@x.fr \n' }).email === 'l@x.fr');
  note('format : `null` sans adresse', f({ nom: 'Paul', email: '' }) === null && f({ nom: 'Paul' }) === null && f({ nom: 'Paul', email: '   ' }) === null);
  note('format : `null` quand l\'adresse a une espace ou une parenthèse (le tag ne pourrait pas la porter)', f({ nom: 'P', email: 'p q@x.fr' }) === null && f({ nom: 'P', email: 'p(1)@x.fr' }) === null && f({ nom: 'P', email: 'p)@x.fr' }) === null);
  note('format : `null` quand ce n\'est pas une adresse (sans « @ », deux « @ », rien d\'un côté) : GFS ne la retrouverait jamais', f({ nom: 'P', email: 'jdupont' }) === null && f({ nom: 'P', email: 'a@b@c.fr' }) === null && f({ nom: 'P', email: '@x.fr' }) === null && f({ nom: 'P', email: 'p@' }) === null);
  note('format : `null` pour ce qui n\'est pas une personne', f(null) === null && f(undefined) === null && f('texte') === null && f(42) === null);
  note('format : une adresse ou un nom qui n\'est pas un texte vaut sans adresse ou sans nom', f({ nom: 'P', email: 12 }) === null && f({ nom: 'P', email: ['a@x.fr'] }) === null && f({ nom: 12, email: 'a@x.fr' }).name === 'a@x.fr');

  const mixed = PersonTag.parse('Bonjour @[Jeanne Martin](j@x.fr), voyez avec @[Paul (RH)](p@x.fr) !');
  note('parse : des morceaux de texte et des tags, dans l\'ordre', same(mixed, [{ text: 'Bonjour ' }, { name: 'Jeanne Martin', email: 'j@x.fr' }, { text: ', voyez avec ' }, { name: 'Paul (RH)', email: 'p@x.fr' }, { text: ' !' }]), JSON.stringify(mixed));
  note('parse : un texte sans tag est un seul morceau de texte ; le vide n\'en a aucun', same(PersonTag.parse('Rien ici @ ni là'), [{ text: 'Rien ici @ ni là' }]) && PersonTag.parse('').length === 0 && PersonTag.parse(null).length === 0);
  note('parse : deux tags de suite', same(PersonTag.parse('@[A](a@x.fr)@[B](b@x.fr)'), [{ name: 'A', email: 'a@x.fr' }, { name: 'B', email: 'b@x.fr' }]));
  const notTags = ['@[Nom]', '@[Nom](', '@[Nom]()', '@[](a@x.fr)', '@[Nom](a b@x.fr)', '@[Nom](a(1)@x.fr)', '@Nom(a@x.fr)', '[Nom](a@x.fr)', '@[Nom\nSuite](a@x.fr)', '@[' + 'N'.repeat(81) + '](a@x.fr)'];
  note('parse : ce qui n\'est pas un tag (sans adresse, adresse vide ou avec une espace, nom vide, sur deux lignes, de 81 signes) reste du texte', notTags.every(text => same(PersonTag.parse(text), [{ text }])), JSON.stringify(notTags.filter(text => !same(PersonTag.parse(text), [{ text }]))));
  note('parse : un nom de 80 signes est un tag', PersonTag.parse('@[' + 'N'.repeat(80) + '](a@x.fr)').length === 1 && PersonTag.parse('@[' + 'N'.repeat(80) + '](a@x.fr)')[0].name === 'N'.repeat(80));
  note('parse : plusieurs lectures de suite donnent la même chose (aucun état gardé entre deux appels)', same(PersonTag.parse('@[A](a@x.fr)'), PersonTag.parse('@[A](a@x.fr)')) && same(PersonTag.parse('x @[A](a@x.fr) @[B](b@x.fr)'), PersonTag.parse('x @[A](a@x.fr) @[B](b@x.fr)')));

  note('plain : « @Nom » à la place de chaque tag, le texte autour est gardé', PersonTag.plain('Bonjour @[Jeanne Martin](j@x.fr), voyez avec @[Paul (RH)](p@x.fr) !') === 'Bonjour @Jeanne Martin, voyez avec @Paul (RH) !');
  note('plain : un texte sans tag ne change pas ; ni le vide ni null ne lèvent d\'erreur', PersonTag.plain('a @ b') === 'a @ b' && PersonTag.plain('') === '' && PersonTag.plain(null) === '' && PersonTag.plain(undefined) === '');

  note('startsWord : le début du texte, après une espace, une tabulation ou un retour à la ligne', PersonTag.startsWord('@', 0) && PersonTag.startsWord('a @', 2) && PersonTag.startsWord('a\n@', 2) && PersonTag.startsWord('a\t@', 2) && PersonTag.startsWord('a @', 2));
  note('startsWord : jamais au milieu d\'un mot (une adresse), ni après une ponctuation', !PersonTag.startsWord('a@b.fr', 1) && !PersonTag.startsWord('(@', 1) && !PersonTag.startsWord('a-@', 2));

  const fragment = PersonTag.render('Merci @[Jeanne <b>M</b>](j@x.fr) et <i>vous</i>');
  const kinds = fragment.children.map(child => (child.nodeType === 3 ? 'texte' : child.tagName + '.' + child.className));
  note('render : le texte reste du texte (des nœuds de texte, jamais du HTML) et chaque tag est UNE pastille `span.pp-person-tag`', same(kinds, ['texte', 'SPAN.pp-person-tag', 'texte']) && fragment.children[0].textContent === 'Merci ' && fragment.children[2].textContent === ' et <i>vous</i>', JSON.stringify(kinds));
  const pill = fragment.children[1];
  note('render : la pastille porte le nom (le « @ » est dessiné par la feuille de style), l\'adresse en info-bulle et en donnée', pill.textContent === 'Jeanne <b>M</b>' && pill.title === 'j@x.fr' && pill.attrs['data-person-email'] === 'j@x.fr' && pill.children.length === 0, JSON.stringify(pill));
  note('render : un texte sans tag est un seul nœud ; le vide n\'en a aucun', PersonTag.render('a').children.length === 1 && PersonTag.render('').children.length === 0);

  // Au hasard : tout tag écrit se relit tel qu'il a été écrit, dans les limites du contrat.
  const roll = random(113);
  const pool = ['a', 'B', 'é', ' ', ' ', '[', ']', '(', ')', '@', '\n', '\r\n', ' ', ' ', '😀', '漢', '-', '\''];
  const emails = ['a@x.fr', 'jean.dupont@exemple.gouv.fr', '  b@x.fr ', 'c d@x.fr', 'e(1)@x.fr', '', 'f@x.fr\n', 'g)@x.fr', 'h@x.fr]', 'sans-arobase', 'a@b@c.fr'];
  let written = 0;
  let bad = [];
  for (let i = 0; i < 400; i++) {
    const length = Math.floor(roll() * 120);
    let nom = '';
    for (let k = 0; k < length; k++) nom += pool[Math.floor(roll() * pool.length)];
    const email = emails[Math.floor(roll() * emails.length)];
    const result = f({ nom, email });
    const usable = /^[^\s()@]+@[^\s()@]+$/.test(email.trim());
    if (!result) { if (usable) bad.push({ why: 'null avec une adresse utilisable', nom, email }); continue; }
    written += 1;
    const read = PersonTag.parse(result.text);
    const ok = read.length === 1 && read[0].name === result.name && read[0].email === result.email && result.name.length <= 80 && result.name.length >= 1 && !/[[\]\r\n]/.test(result.name) && result.email === email.trim();
    if (!ok) bad.push({ nom, email, text: result.text, read });
  }
  note('au hasard : sur 400 personnes (noms de toute forme, adresses bonnes ou non), un tag écrit se relit toujours en entier, au contrat (nom de 1 à 80 signes, sans `[`, `]` ni retour à la ligne), et une adresse utilisable ne donne jamais `null`', written > 100 && bad.length === 0, JSON.stringify(bad.slice(0, 2)) + ' / écrits : ' + written);
  return results;
}

// ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
// Le lien de l'app : un faux cadre parent qui note chaque message de l'app et rejoue les réponses de GFS ; le lecteur du kit est celui qu'on donne (`reader`), à la place du `import('kit/person-message')` qu'un contexte `vm` ne sait pas faire.
function frame(search) {
  const sent = [];
  const listeners = [];
  const parent = { postMessage: (message, origin) => { sent.push({ message: JSON.parse(JSON.stringify(message)), origin }); } };
  const window = { location: { search }, parent, addEventListener: (type, fn) => { if (type === 'message') listeners.push(fn); } };
  const deliver = data => listeners.forEach(fn => fn({ data, source: parent, origin: 'https://gfs.example' }));
  return { window, sent, deliver };
}
function loadLink(source, { search = '?gfs=0', reader = Promise.resolve({ normalizePerson }) } = {}) {
  const fake = frame(search);
  const warnings = [];
  const context = createContext({ window: fake.window, console: { ...console, warn: (...args) => warnings.push(args) }, setTimeout: () => 0, clearTimeout: () => {}, URLSearchParams, Blob, File, __personReader: reader });
  vm.runInContext(source.replace("import('kit/person-message')", '__personReader'), context, { filename: LINK_FILE });
  return { ...fake, warnings, GfsLink: vm.runInContext('GfsLink', context) };
}
const settle = () => new Promise(resolve => setImmediate(resolve));
const asked = link => link.sent.filter(entry => entry.message.nom === 'choisirPersonne');
const answer = (link, id, data) => link.deliver({ gfs: 0, type: 'reponse', id, data });
const refuse = (link, id, code, message) => link.deliver({ gfs: 0, type: 'erreur', id, code, message });
// Une promesse qui ne se règle pas (un lien abîmé qui n'a pas refusé) ne fige pas l'essai : au bout de 200 ms c'est un `timeout`, que les vérifications comptent comme un échec.
const outcome = promise => Promise.race([promise.then(value => ({ value }), error => ({ error })), new Promise(resolve => setTimeout(() => resolve({ timeout: true }), 200))]);

async function linkChecks(source, label = '') {
  const results = [];
  const note = (name, ok, notes) => results.push({ name: label + name, ok: Boolean(ok), notes });
  const PERSON = { nom: ' Jeanne Martin ', email: ' jeanne.martin@exemple.fr ', titre: 'Cheffe de service', telephone: '01', annuaire: 'Direction', interne: 'ne passe pas', roles: ['admin'] };

  const a = loadLink(source);
  note('le lien expose `choosePerson`', typeof a.GfsLink.choosePerson === 'function');
  const first = a.GfsLink.choosePerson({ titre: 'Taguer une personne' });
  await settle();
  const calls = asked(a);
  note('l\'appel `choisirPersonne` part à GFS avec le titre (et rien d\'autre)', calls.length === 1 && same(calls[0].message.args, { titre: 'Taguer une personne' }) && calls[0].message.type === 'appel', JSON.stringify(calls));
  answer(a, calls[0].message.id, PERSON);
  const got = await outcome(first);
  note('la personne rendue est lue par le lecteur du kit : cinq textes rognés, aucun autre champ', !got.error && same(got.value, { nom: 'Jeanne Martin', email: 'jeanne.martin@exemple.fr', titre: 'Cheffe de service', telephone: '01', annuaire: 'Direction' }), JSON.stringify(got));

  const b = loadLink(source);
  const twice = [b.GfsLink.choosePerson({ titre: 'T' }), b.GfsLink.choosePerson({ titre: 'T' })];
  await settle();
  note('le même choix demandé deux fois de suite (deux gestes) ne pose qu\'UN appel à GFS et rend la même promesse', asked(b).length === 1 && twice[0] === twice[1]);
  const other = await outcome(b.GfsLink.choosePerson({ titre: 'Autre titre' }));
  await settle();
  note('un autre choix pendant le premier est refusé (`GFS_REFUSE`) sans rien envoyer', other.error && other.error.code === 'GFS_REFUSE' && /déjà en cours/.test(other.error.message) && asked(b).length === 1, JSON.stringify(other.error && other.error.code));
  answer(b, asked(b)[0].message.id, null);
  const cancelled = await outcome(twice[0]);
  note('la personne annule : la réponse `null` rend `null`', !cancelled.error && cancelled.value === null, JSON.stringify(cancelled));
  const again = b.GfsLink.choosePerson({ titre: 'T' });
  await settle();
  note('le choix fini, un autre peut partir (le garde-fou ne reste pas)', asked(b).length === 2 && again !== twice[0]);
  answer(b, asked(b)[1].message.id, { nom: '', email: '' });
  note('une personne sans nom ni adresse vaut `null` (le lecteur du kit)', (await outcome(again)).value === null);

  const c = loadLink(source);
  const c1 = c.GfsLink.choosePerson();
  await settle();
  note('sans titre, l\'appel part sans titre (`args` vide)', same(asked(c)[0].message.args, {}), JSON.stringify(asked(c)));
  refuse(c, asked(c)[0].message.id, 'GFS_REFUSE', 'choisirPersonne : l\'app ne déclare pas actions.personnes.choisir.');
  const refused = await outcome(c1);
  note('le refus de GFS garde son `code` et sa phrase', refused.error && refused.error.code === 'GFS_REFUSE' && /actions\.personnes\.choisir/.test(refused.error.message), JSON.stringify(refused.error && [refused.error.code, refused.error.message]));
  const c2 = c.GfsLink.choosePerson({ titre: 12 });
  await settle();
  note('un titre qui n\'est pas un texte n\'est pas envoyé', same(asked(c)[1].message.args, {}), JSON.stringify(asked(c)));
  refuse(c, asked(c)[1].message.id, 'GFS_INCONNU', 'appel inconnu : choisirPersonne');
  note('un GFS d\'avant ce geste (`GFS_INCONNU`) rejette avec son code', (await outcome(c2)).error.code === 'GFS_INCONNU');

  const d = loadLink(source, { search: '' });
  const alone = await outcome(d.GfsLink.choosePerson({ titre: 'T' }));
  note('seule (sans `gfs=`), la demande rejette et rien ne part', alone.error && /GFS absent/.test(alone.error.message) && d.sent.length === 0, JSON.stringify(d.sent));

  const e = loadLink(source, { reader: Promise.reject(new Error('le module ne se charge pas')) });
  const noReader = await outcome(e.GfsLink.choosePerson({ titre: 'T' }));
  await settle();
  note('un lecteur du kit qui ne se charge pas rejette (`GFS_ECHEC`) sans rien envoyer à GFS et le dit une fois à la console', noReader.error && noReader.error.code === 'GFS_ECHEC' && asked(e).length === 0 && e.warnings.some(args => /personnes/.test(String(args[0]))), JSON.stringify(noReader.error && noReader.error.code) + ' ' + e.warnings.length);

  const f = loadLink(source, { reader: Promise.resolve({}) });
  const bad = await outcome(f.GfsLink.choosePerson({ titre: 'T' }));
  note('un module du kit sans `normalizePerson` n\'est pas un lecteur : rejet sans rien envoyer', bad.error && bad.error.code === 'GFS_ECHEC' && asked(f).length === 0);

  note('la forme du fichier : un seul `postMessage(` (celui de `sendToHost`), `choosePerson` passe par `call`', (source.match(/\.postMessage\(/g) || []).length === 1 && /call\('choisirPersonne', args\)/.test(source));
  return results;
}

// ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
const LINK_SOURCE = readFileSync(LINK_FILE, 'utf8');

function report(results) { results.forEach(({ name, ok, notes }) => check(name, ok, ok ? '' : notes)); }

console.log(`\n== Le tag d'une personne (js/person-tag.js)${readerIsTheKits ? '' : ' [le lecteur du kit est sa copie : kit absent]'} ==`);
report(tagChecks(loadTag(TAG_SOURCE)));
console.log('\n== GfsLink.choosePerson (js/gfs-link.js) ==');
report(await linkChecks(LINK_SOURCE));

// Des défauts posés à la main : chacun doit faire échouer au moins une vérification, sinon le parcours ne prouve rien.
console.log('\n== Des défauts posés à la main sont attrapés ==');
const mutate = (source, from, to) => { if (!source.includes(from)) throw new Error('motif absent : ' + from); return source.replace(from, to); };
const tagMutants = [
  ['un `format` qui garde les crochets du nom', () => mutate(TAG_SOURCE, ".replace(/\\[/g, '(').replace(/\\]/g, ')')", '')],
  ['un `format` qui ne coupe pas le nom à 80 signes', () => mutate(TAG_SOURCE, "while (signs.join('').length > NAME_MAX) signs.pop();", '')],
  ['un `format` qui coupe un signe en deux (coupe par unités)', () => mutate(TAG_SOURCE, "const signs = Array.from(flat);\n    while (signs.join('').length > NAME_MAX) signs.pop();\n    return signs.join('').trim();", 'return flat.slice(0, NAME_MAX).trim();')],
  ['un `format` qui écrit un tag dont l\'adresse n\'en est pas une', () => mutate(TAG_SOURCE, "return /^[^\\s()@]+@[^\\s()@]+$/.test(email) ? email : '';", 'return email;')],
  ['un `parse` qui lit un tag dont l\'adresse a une espace', () => mutate(TAG_SOURCE, '\\\\(([^\\\\s()]+)\\\\)', '\\\\(([^()]+)\\\\)')],
  ['un `parse` qui lit un nom de plus de 80 signes', () => mutate(TAG_SOURCE, "{1,' + NAME_MAX + '}", '{1,200}')],
  ['un `render` qui écrit le nom en HTML', () => mutate(TAG_SOURCE, 'pill.textContent = piece.name;', 'pill.innerHTML = piece.name;')],
  ['un `startsWord` qui compte le milieu d\'un mot', () => mutate(TAG_SOURCE, 'return index === 0 || /\\s/.test(String(value).charAt(index - 1));', 'return true;')],
];
for (const [name, make] of tagMutants) {
  let source;
  try { source = make(); } catch (e) { check(`défaut posé : ${name}`, false, e.message); continue; }
  let failed = 0;
  try { failed = tagChecks(loadTag(source), '').filter(result => !result.ok).length; } catch (e) { failed = 1; }
  check(`défaut posé : ${name} - au moins une vérification échoue`, failed > 0, 'aucune ne le voit');
}
const linkMutants = [
  ['un lien sans garde de choix unique', () => mutate(LINK_SOURCE, "if (personChoice) return personChoice.key === key ? personChoice.promise : failure('Un choix de personne est déjà en cours', 'GFS_REFUSE');", '')],
  ['un lien qui envoie le titre quel que soit son type', () => mutate(LINK_SOURCE, "request && typeof request.titre === 'string' ? { titre: request.titre } : {}", 'request ? { titre: request.titre } : {}')],
  ['un lien qui rend la réponse de GFS sans la lire', () => mutate(LINK_SOURCE, '.then(data => readPerson(data));', '.then(data => data);')],
  ['un lien qui garde le choix fini (plus aucun autre ne part)', () => mutate(LINK_SOURCE, 'promise.then(settled, settled);', '')],
  ['un lien qui appelle GFS sans lecteur chargé', () => mutate(LINK_SOURCE, "if (readPerson === null) throw Object.assign(new Error('Le lecteur de personnes du kit manque'), { code: 'GFS_ECHEC' });", '')],
  ['un lien qui répond « GFS absent » trop tard (seule, il appelle)', () => mutate(LINK_SOURCE, "if (!hosted) return Promise.reject(new Error('GFS absent'));\n    const args = request && typeof request.titre", 'const args = request && typeof request.titre')],
];
for (const [name, make] of linkMutants) {
  let source;
  try { source = make(); } catch (e) { check(`défaut posé : ${name}`, false, e.message); continue; }
  let failed = 0;
  try { failed = (await linkChecks(source, '')).filter(result => !result.ok).length; } catch (e) { failed = 1; }
  check(`défaut posé : ${name} - au moins une vérification échoue`, failed > 0, 'aucune ne le voit');
}

summarizeAndExit();
