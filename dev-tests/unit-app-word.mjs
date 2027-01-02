// Le mot « app » sous GFS (consigne 141 point 3 de GFS : « une app = un dépôt », le mot de GFS, du guide des apps et de la charte) : hébergée par GFS (`gfs=<n>` dans l'adresse), l'app dit « app » là où ses textes
// disent « widget » d'elle-même ; seule ou dans Grist, elle garde son mot (js/i18n-app-word.js : les remplacements, js/i18n.js : `appWord`, qui les applique).
//
// Node seul, sans navigateur (dev-tests/unit-harness.mjs) : les VRAIS js/i18n-texts-*.js, js/i18n-app-word.js et js/i18n.js dans un contexte `vm` dont l'adresse dit « hébergée » ou « seule ».
//  1. seule, dans Grist, ou hébergée avec un `gfs` qui n'est pas un numéro : aucun texte ne change, en français comme en anglais ;
//  2. hébergée : les textes sans variante ne changent pas ; ceux qui en ont la disent dans la langue choisie, et le remplacement d'une langue ne touche pas l'autre ;
//  3. chaque remplacement : sa clé existe, son « avant » est dans le texte, « après » est autre chose, rien n'est en trop (ni langue, ni forme) ;
//  4. tout texte qui dit « widget » a sa variante, ou son mot de Grist gardé avec sa raison : un texte neuf qui dit « widget » de l'app sans variante fait échouer cet essai ;
//  5. sous GFS, il ne reste « widget » que dans les mots de Grist listés ici (un libellé de son interface, un autre widget de la page, l'écran hors de Grist) ;
//  6. les {variables} et les pluriels du texte sont ceux du texte d'origine, et les accords sont faits (« l'app est prête », « liée à elle », « en est une », « an app »).
//
// Lancer : node dev-tests/unit-app-word.mjs
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createContext, loadScript, evalIn, check, summarizeAndExit } from './unit-harness.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TEXT_FILES = readdirSync(join(ROOT, 'js')).filter(f => /^i18n-texts-[a-z]+\.js$/.test(f)).sort().map(f => 'js/' + f);
const TABLES = TEXT_FILES.map(f => /^const (I18nTexts\w+)/m.exec(readFileSync(join(ROOT, f), 'utf8'))[1]);

// Ce que Grist appelle « widget » (un libellé de son interface, un autre objet de sa page) et les phrases de l'écran « hors de Grist » : le mot reste, avec la raison. Clé -> { langue: [les mots gardés] } ; `reason` dit pourquoi.
const GRIST = 'un libellé de l’interface de Grist, ou un autre widget de sa page : le mot de Grist';
const OUTSIDE = 'l’écran « hors de Grist » (js/first-contact.js : la page seule dans un onglet, sans cadre) : il ne s’affiche jamais sous GFS, où la page est dans le cadre de GFS';
const KEPT = {
  'chart.pick.none': { en: ['Add widget to page'], reason: GRIST },
  'chart.rows.selectBy': { fr: ['un autre widget'], en: ['another widget'], reason: GRIST },
  'chart.type.custom': { fr: ['Widget personnalisé'], en: ['Custom widget'], reason: GRIST },
  'chart.reason.custom': { fr: ['Widget personnalisé'], en: ['Custom widget'], reason: GRIST },
  'lockBubble.fix.accessGuide': { fr: ['options du widget'], en: ['widget options'], reason: GRIST },
  'status.emailNeedsAccess': { fr: ['options du widget'], en: ['widget options'], reason: GRIST },
  'status.tableCreatedSummary': { fr: ['menu du widget'], en: ['widget menu', 'Select Widget Data'], reason: GRIST },
  'batchScope.unreadableUpstream': { fr: ['un autre widget'], en: ['another widget'], reason: GRIST },
  'batchScope.unreadableAmbiguous': { fr: ['plusieurs widgets'], en: ['several widgets'], reason: GRIST },
  'macro.modal.columnMissingFromRecord': { fr: ['colonnes du widget'], en: ['widget’s columns'], reason: GRIST },
  'readerGuide.access.mark1': { en: ['“Widget” tab'], reason: GRIST },
  'readerGuide.access.alt': { en: ['“Widget” tab'], reason: GRIST },
  'readerGuide.add.lead': { en: ['Add widget to page'], reason: GRIST },
  'readerGuide.add.alt': { en: ['Add widget to page'], reason: GRIST },
  'firstContact.outside.title': { fr: ['widget'], en: ['widget'], reason: OUTSIDE },
  'firstContact.outside.intro': { fr: ['widget'], en: ['widget'], reason: OUTSIDE },
  'firstContact.outside.step1': { fr: ['widget'], en: ['widget'], reason: OUTSIDE },
  'firstContact.outside.step2': { fr: ['widget'], en: ['widget'], reason: OUTSIDE },
  'varLoop.scope.why.upstream': { fr: ['un autre widget'], en: ['another widget'], reason: GRIST },
  'varLoop.scope.why.ambiguous': { fr: ['plusieurs widgets identiques'], en: ['several identical widgets'], reason: GRIST },
};

// La page telle que i18n.js la lit : son adresse, la langue du navigateur, rien de stocké.
function load(search) {
  const window = { location: { search, hash: '' } };
  const document = { documentElement: {}, querySelectorAll: () => [] };
  const context = createContext({ window, document, navigator: { languages: ['fr'], language: 'fr' }, localStorage: { getItem: () => null, setItem() {} }, URLSearchParams, Intl, console: { ...console, warn() {} } });
  TEXT_FILES.forEach(file => loadScript(context, file));
  loadScript(context, 'js/i18n-app-word.js');
  loadScript(context, 'js/i18n.js');
  const texts = evalIn(context, `Object.assign({}, ${TABLES.join(', ')})`);
  const patches = evalIn(context, 'I18nAppWord');
  const I18n = evalIn(context, 'I18n'); // une `const` de premier niveau : pas une propriété du contexte, mais lisible par son évaluation
  const t = (key, lang, vars) => { I18n.setLang(lang); return I18n.t(key, vars); };
  return { t, texts, patches, has: key => I18n.has(key) };
}

const alone = load('');
const inGrist = load('?foo=1');
const badGfs = load('?gfs=abc');
const hosted = load('?gfs=0');
const { texts, patches } = hosted;
const KEYS = Object.keys(texts);
const LANGS = ['fr', 'en'];
const WIDGET = /widget/i;
const wordsOf = (key, lang) => (KEPT[key] && KEPT[key][lang]) || [];
const without = (text, phrases) => phrases.reduce((s, p) => s.split(p).join(''), text);
const skeleton = text => (text.match(/\{[^{}|]+\|?/g) || []).sort().join('');

// 1. Seule, dans Grist, un `gfs` qui n'est pas un numéro : rien ne change.
{
  const sameEverywhere = (page) => KEYS.every(key => LANGS.every(lang => page.t(key, lang) === alone.t(key, lang)));
  const changed = KEYS.filter(key => LANGS.some(lang => alone.t(key, lang) !== hosted.t(key, lang)));
  check('seule, « Widget prêt. » et « Widget ready. » : les textes de l’app sont ceux du fichier de textes', alone.t('status.ready', 'fr') === 'Widget prêt.' && alone.t('status.ready', 'en') === 'Widget ready.', [alone.t('status.ready', 'fr'), alone.t('status.ready', 'en')]);
  check('dans Grist (une adresse sans `gfs`) : rien ne change', sameEverywhere(inGrist));
  check('un `gfs` qui n’est pas un numéro : pas hébergée, rien ne change', sameEverywhere(badGfs));
  check('seule, les ' + changed.length + ' textes qui changent sous GFS sont ceux des variantes et eux seuls', changed.length > 0 && changed.every(key => patches[key]), changed.filter(key => !patches[key]));
  check('seule, aucun texte ne dit « app » à la place de « widget » (une clé des variantes garde son mot)', Object.keys(patches).every(key => LANGS.every(lang => !patches[key][lang] || WIDGET.test(alone.t(key, lang)))));
}

// 2. Hébergée : le texte dit « app », dans la langue choisie.
{
  const golden = [
    ['status.ready', 'fr', 'App prête.'], ['status.ready', 'en', 'App ready.'],
    ['status.readyReadOnly', 'fr', 'App prête, en lecture seule.'], ['status.readyReadOnly', 'en', 'App ready, read-only.'],
    ['lockBubble.chk.noFullAccess', 'fr', 'L’app n’a pas l’accès complet'], ['lockBubble.chk.noFullAccess', 'en', 'The app does not have full access'],
    ['status.initError', 'fr', 'Erreur au chargement de l’app : boum'], ['status.initError', 'en', 'Error loading the app: boum'],
    ['lockBubble.chk.pendingNote', 'fr', 'l’app lit la table des droits T ; elle reste verrouillée jusqu’à la réponse (5 secondes au plus au démarrage)'],
    ['readerGuide.accessOnly.intro', 'fr', 'Cette app est reliée à un tableau, mais Grist ne lui envoie aucune ligne tant qu’elle n’a pas l’accès complet au document.'],
    ['settings.credits.bioText', 'en', 'builds free and open-source apps for Grist. Publipostage+ is one of them'],
  ];
  golden.forEach(([key, lang, expected]) => {
    const got = hosted.t(key, lang, { message: 'boum', table: 'T' });
    check(`sous GFS, « ${key} » (${lang}) : ${expected.length > 70 ? expected.slice(0, 70) + '…' : expected}`, got.includes(expected), got);
  });
  check('sous GFS, « ready » se dit dans la langue choisie : le français ne reçoit pas l’anglais', hosted.t('status.ready', 'fr') === 'App prête.' && hosted.t('status.ready', 'en') === 'App ready.');
  const plural = hosted.t('batchScope.viewOwn', 'fr', { view: 3 });
  check('sous GFS, un pluriel garde ses deux formes : « Celles de l’app » pour 3, « Celle de l’app » pour 1', plural === 'Celles de l’app' && hosted.t('batchScope.viewOwn', 'fr', { view: 1 }) === 'Celle de l’app', plural);
  check('sous GFS, les textes sans variante ne changent pas', KEYS.filter(key => !patches[key]).every(key => LANGS.every(lang => hosted.t(key, lang) === alone.t(key, lang))));
  check('sous GFS, la clé est connue de I18n.has comme avant', Object.keys(patches).every(key => hosted.has(key)));
}

// 3. Chaque remplacement.
{
  const problems = [];
  Object.keys(patches).forEach((key) => {
    const entry = patches[key];
    if (!texts[key]) { problems.push(key + ' : clé absente des textes'); return; }
    Object.keys(entry).forEach((lang) => {
      if (LANGS.indexOf(lang) === -1) { problems.push(key + ' : langue « ' + lang + ' » inconnue'); return; }
      if (!texts[key][lang]) { problems.push(key + ' [' + lang + '] : pas de texte dans cette langue'); return; }
      if (!Array.isArray(entry[lang]) || !entry[lang].length) { problems.push(key + ' [' + lang + '] : pas de remplacement'); return; }
      entry[lang].forEach((pair) => {
        if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'string' || typeof pair[1] !== 'string' || !pair[0]) { problems.push(key + ' [' + lang + '] : un remplacement doit être [avant, après]'); return; }
        if (pair[0] === pair[1]) problems.push(key + ' [' + lang + '] : « ' + pair[0] + ' » ne change rien');
        // Un « avant » s'applique au texte tel qu'il est APRÈS les remplacements qui le précèdent (l'ordre compte).
      });
      let text = texts[key][lang];
      entry[lang].forEach(([from, to]) => {
        if (!text.includes(from)) problems.push(key + ' [' + lang + '] : « ' + from + ' » n’est plus dans le texte');
        text = text.split(from).join(to);
      });
    });
  });
  check('chaque remplacement a sa clé, sa langue et son « avant » dans le texte (un texte changé sans sa variante est vu ici)', problems.length === 0, problems.slice(0, 6));
}

// 4. Tout texte qui dit « widget » a sa variante ou son mot gardé.
{
  const missing = [];
  KEYS.forEach((key) => {
    LANGS.forEach((lang) => {
      const text = texts[key][lang];
      if (!text || !WIDGET.test(text)) return;
      const variant = patches[key] && patches[key][lang];
      const kept = wordsOf(key, lang);
      if (!variant && !kept.length) missing.push(key + ' [' + lang + ']');
    });
  });
  check('tout texte qui dit « widget » a sa variante sous GFS ou son mot de Grist gardé (à écrire dans js/i18n-app-word.js, ou ici avec sa raison)', missing.length === 0, missing.slice(0, 8));
  const unused = Object.keys(KEPT).filter(key => !texts[key] || !LANGS.some(lang => wordsOf(key, lang).some(word => (texts[key][lang] || '').includes(word))));
  check('chaque mot gardé est dans son texte (aucun mot gardé pour rien)', unused.length === 0, unused);
  const reasons = Object.keys(KEPT).filter(key => !KEPT[key].reason);
  check('chaque mot gardé dit pourquoi', reasons.length === 0, reasons);
}

// 5. Sous GFS, « widget » ne reste que dans les mots de Grist.
{
  const left = [];
  KEYS.forEach((key) => {
    LANGS.forEach((lang) => {
      if (!texts[key][lang]) return;
      const rest = without(hosted.t(key, lang), wordsOf(key, lang));
      if (WIDGET.test(rest)) left.push(key + ' [' + lang + '] : …' + rest.slice(Math.max(0, rest.search(WIDGET) - 24), rest.search(WIDGET) + 16) + '…');
    });
  });
  check('sous GFS, « widget » ne reste que dans les mots de Grist listés (' + Object.keys(KEPT).length + ' textes en gardent un)', left.length === 0, left.slice(0, 6));
  const stillSaid = Object.keys(patches).filter(key => LANGS.some(lang => patches[key][lang] && /\bapps?\b/i.test(hosted.t(key, lang)) === false));
  check('sous GFS, chaque texte à variante dit « app »', stillSaid.length === 0, stillSaid);
}

// 6. Les variables, les pluriels et les accords.
{
  const broken = [];
  Object.keys(patches).forEach((key) => {
    LANGS.forEach((lang) => {
      if (!patches[key][lang]) return;
      // Les textes d'origine et de sous GFS sont lus sans variables : `{n|…|…}` et `{nom}` restent écrits.
      const before = skeleton(alone.t(key, lang));
      const after = skeleton(hosted.t(key, lang));
      if (before !== after) broken.push(key + ' [' + lang + '] : ' + before + ' -> ' + after);
    });
  });
  check('sous GFS, un texte garde les mêmes {variables} et les mêmes pluriels que son texte d’origine', broken.length === 0, broken.slice(0, 6));
  const fr = Object.keys(patches).map(key => hosted.t(key, 'fr')).join('\n');
  const en = Object.keys(patches).map(key => hosted.t(key, 'en')).join('\n');
  const wrongFr = fr.match(/\b(le|ce|un|du|au|mon|ton|son|la|de|à|cet|quel) app\b/gi) || [];
  check('français : « l’app », « cette app », « de l’app », « à l’app », « une app » : jamais « le app », « ce app », « du app », « au app »', wrongFr.length === 0, wrongFr);
  const masculine = fr.match(/\b(?:L’app|l’app|Cette app|cette app)\b[^.;:\n]{0,80}\b(?:prêt|relié|verrouillé|enregistré|chargé|démarré|lancé|ouvert|fermé)\b(?!e)/g) || [];
  check('français : après « l’app » ou « cette app », l’adjectif est au féminin (prête, reliée, verrouillée…)', masculine.length === 0, masculine);
  const pronouns = fr.match(/\b(?:Cette app|cette app|L’app|l’app)\b[^.\n]{0,60}\b(?:liée à lui|que lui|est relié(?!e))/g) || [];
  check('français : « liée à elle », « qu’elle », « reliée » après « l’app » (jamais « à lui », « que lui »)', pronouns.length === 0, pronouns);
  const wrongEn = en.match(/\b[Aa] app\b/g) || [];
  check('anglais : « an app », jamais « a app »', wrongEn.length === 0, wrongEn);
}

summarizeAndExit();
