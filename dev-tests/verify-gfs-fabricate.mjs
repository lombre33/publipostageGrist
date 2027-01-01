#!/usr/bin/env node
// L'appel `fabriquer` de GFS (consigne GFS 123, contrats 5.4 point 20 ; js/gfs-fabricate.js, js/gfs-link.js, js/main-export.js `renderStored`, js/png-export.js) : Calendrier+ demande à CETTE app le PNG puis le PDF d'un de ses quatre modèles pour des
// événements de son document, sans que la personne quitte Calendrier+. 700x400, GFS simulé qui joue le VRAI cadre : l'app est dans un <iframe> isolé (sans `allow-same-origin`), CACHÉ (`visibility: hidden`, la classe `app-frame--behind` de GFS) du début à la
// fin ; la page parente joue GFS comme `quiet-import.js` : à peine le contexte servi (le sondage de GFS est de 150 ms), elle envoie l'appel `fabriquer` { de, modele, format, table, lignes, periode? } et garde la réponse (un fichier, ou une erreur et son code).
// Le document est celui de Calendrier+ : ses trois tables (`Calendrier_Agendas`, `Calendrier_Events`, `Calendrier_Macros`) avec les lignes d'exemple de la galerie, semées dans le faux Grist AVANT que le widget lise quoi que ce soit, comme Calendrier+ les range ;
// aucune règle de liaison (l'app les pose avec le modèle). Ce que ça vérifie :
//  A. le modèle du mois `agenda-linkedin-mois`, trois événements d'un agenda : un PNG à la taille EXACTE de la page (1080 x 1350), fond transparent ; la réponse porte `modele` { app, id, type } et pas de `nom` (l'app qui demande a donné sa période) ;
//     ensuite le PDF du MÊME modèle, même demande : un vrai PDF à la page du modèle, la copie retrouvée par son nom (aucun second document), les trois événements demandés et SEULEMENT eux (la boucle ne parcourt pas tous ceux de l'agenda) ;
//     et rien à l'écran, aucun focus, aucune boîte du navigateur, aucune écriture dans les tables de Calendrier+ ;
//  B. le modèle donné par son numéro (la copie que la réponse a nommée) ; sans `periode` ni `nom`, la réponse propose le nom que le modèle donne à son document ;
//  C. les erreurs, une phrase en clair dans la langue de la page (≤ 300 caractères) et le code que GFS lit : un modèle inconnu GFS_INTROUVABLE, une table illisible GFS_ACCES, une demande de travers GFS_ECHEC, un PNG de plusieurs documents GFS_ECHEC ;
//  D. une table du modèle qui manque au document (un modèle sans ses tables n'en crée JAMAIS) : GFS_ACCES, rien n'est créé ni écrit ; la fenêtre de GFS pour les tables ne s'ouvre pas ;
//  E. deux appels de suite sont servis l'un après l'autre, sans se mêler ;
//  F. un document SANS aucune table du widget (Calendrier+ seul) : l'appel arrive avant que js/gfs-open.js soit chargé, la question de l'app « Créer les tables du widget ? » n'est JAMAIS posée dans le cadre caché, GFS pose la sienne (une seule fenêtre),
//     le fichier est fabriqué ; refusée, c'est GFS_ANNULE et rien n'est créé.
//  G. les valeurs que l'app envoie en dehors des colonnes (`periode` et `valeurs`, demande du porteur du 04/12) : le modèle du mois, servi avec trois puces « Valeur d'une app » (`periode`, `lieu`, `Budget`), écrit la valeur envoyée
//     sous leur nom (la casse du nom ne compte pas), le texte sans l'app quand l'app n'en envoie pas, rien quand elle n'en a pas non plus ; ce que `valeurs` dit gagne sur la période ; une valeur qui ressemble à du HTML s'écrit
//     comme du texte ; rien ne reste d'un appel à l'autre ; le PNG se fabrique de même ; la copie rangée dans le document porte les puces (un second appel par son numéro les retrouve) et rien n'est écrit chez Calendrier+.
//  H. un modèle ENREGISTRÉ dans son format, sans table ni ligne (consigne GFS 130, « Télécharger en ZIP » de l'explorateur de GFS ; l'appel tel que GFS le donne : { de: { app: 'gfs' }, modele: '<numéro>', format, nom? }, ni `table` ni `lignes`) : le Word d'un document,
//     l'Excel d'une grille, le PowerPoint d'une présentation (l'extension « diapositives » allumée), le .eml d'un email - de vrais fichiers, que la vérification de GFS accepterait (1 octet à 50 Mo, `PK\x03\x04`, un en-tête de courrier) -, leur texte lu dans l'archive ;
//     les valeurs que l'app envoie en texte y entrent ; un document ou un email dont un champ lit une ligne de Grist sort aussi, le champ VIDE (le choix du porteur, 11/12 : « Champs vides », comme « Exporter » sans ligne choisie) ;
//     AUCUNE fenêtre (le rappel des images sans texte alternatif allumé non plus), aucun focus, aucune table ni ligne écrite ; deux appels ensemble sont servis l'un après l'autre ; les refus ont leur code et leur phrase :
//     un macro-modèle, un format qui n'est pas celui du modèle, un numéro inconnu ou un nom de catalogue (GFS_INTROUVABLE) ; sans le droit « Export » GFS_ACCES (en anglais aussi), pour ces quatre formats comme pour le PNG et le PDF
//     de Calendrier+ (consigne GFS 133, point 5 : le refus passe avant toute lecture, aucune copie du modèle n'est rangée) ;
//     une présentation sans l'extension « diapositives » est dite fermée, comme pour un PNG.
// Lancé par run-headless.mjs (groupe Node « gfsFabricate », cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-gfs-fabricate.mjs
// GFS_FABRICATE_PORT : le port du petit serveur (9812 par défaut) ; GFS_FABRICATE_ONLY=A : ne joue que les scénarios dont le libellé commence par cette lettre (H : H, H2, H3, H4...) ; GFS_FABRICATE_SHOTS=<dossier> garde les fichiers rendus (à regarder à l'œil) ; GFS_FABRICATE_DEBUG=1 écrit chaque erreur rendue et sa phrase.
//   Il faut : Chromium (Playwright), ImageMagick (convert), poppler (pdfinfo, pdftotext).
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start, ROOT } from './gfs-page.mjs';
import { entryFiles, readJson, pngSize } from './gallery-captures-lib.mjs';

const t = await start({ name: 'verify-gfs-fabricate', port: Number(process.env.GFS_FABRICATE_PORT || 9812) });
const { check } = t;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const ONLY = process.env.GFS_FABRICATE_ONLY || '';
const SHOTS = process.env.GFS_FABRICATE_SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const WORK = mkdtempSync(join(tmpdir(), 'pp-fabricate-'));

const run = (cmd, args) => { try { return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return String(e && e.stdout || '') + String(e && e.stderr || ''); } };
for (const tool of ['convert', 'pdfinfo', 'pdftotext']) {
  if (!/\//.test(run('which', [tool]))) { console.error('Il manque ' + tool + '.'); process.exit(2); }
}

// ---- Le document de Calendrier+ : sa famille de tables et les lignes d'exemple de la galerie -------------------------------------------------------------------------------------------------------------------------------------------------
const gallery = join(ROOT, 'templates-gallery');
const catalogue = readJson(join(gallery, 'catalogue.json'));
const monthFiles = entryFiles(gallery, catalogue.find(entry => entry.id === 'agenda-linkedin-mois'));
const FAMILY = monthFiles.familyTables;
const SAMPLE = monthFiles.familyExemple.rows;
const MONTH = { id: 'agenda-linkedin-mois', name: catalogue.find(entry => entry.id === 'agenda-linkedin-mois').name, size: [1080, 1350], pdfPoints: [810, 1012.5] };
// Les événements de l'agenda 2 : 7 à 14 sont publiés, 11 est proposé, 15 est refusé. Trois d'entre eux sont demandés ; leurs titres, et ceux qui ne le sont pas.
const ASKED = [7, 9, 12];
const ASKED_TITLES = ['agro-innovation', 'aides de la Région', 'espace et le spatial'];
const OTHER_TITLES = ['Financer son projet', 'intrapreneuriat', 'prototypage rapide', 'science ouverte'];
const PERIOD = { du: '2026-10-01', au: '2026-10-31', libelle: 'Octobre 2026' };
const monthCall = (extra = {}) => Object.assign({ de: { app: 'calendrier' }, modele: MONTH.id, format: 'png', table: 'Calendrier_Events', lignes: ASKED, periode: PERIOD }, extra);

// Ce que le faux Grist reçoit avant le chargement (la fonction est écrite ici et servie telle quelle à la page : `stub` est le faux Grist, le reste ses arguments).
function seedCalendrier(stub, family, sample, skip, hostMode) {
  const epoch = s => Math.floor(Date.parse(s.length === 10 ? s + 'T00:00:00Z' : s + (/Z$|[+-]\d\d:\d\d$/.test(s) ? '' : 'Z')) / 1000);
  family.tables.filter(table => skip.indexOf(table.id) === -1).forEach((table) => {
    const columns = {};
    const choices = {};
    const labels = {};
    table.columns.forEach((column) => {
      columns[column.id] = column.type === 'DateTime' ? 'DateTime:Europe/Paris' : column.type;
      if (column.choices) choices[column.id] = column.choices;
      if (column.label) labels[column.id] = column.label;
    });
    stub.setVariables(table.id, columns, choices);
    stub.setColumnLabels(table.id, labels);
    const rows = sample[table.id] || [];
    stub.setRows(table.id, rows.map((row) => {
      const out = { id: row.id };
      table.columns.forEach((column) => {
        let value = row[column.id];
        if (value === undefined || (value === '' && column.type !== 'Text' && column.type !== 'Choice')) value = null;
        if (value !== null) {
          if (column.type === 'Date' || column.type === 'DateTime') value = typeof value === 'string' ? epoch(value) : value;
          else if (column.type === 'ChoiceList') value = ['L'].concat(value);
        }
        out[column.id] = value;
      });
      return out;
    }));
    stub.state.nextRowId[table.id] = rows.reduce((max, row) => Math.max(max, row.id), 0) + 1;
  });
  if (hostMode) stub.state.hostTables.mode = hostMode;
  // Le faux Grist exigeant comme le vrai : une table qu'il n'a pas est « Table not found », pas une table vide (il ne l'est que pour les tables du widget : pour celle-ci, l'essai le dit).
  stub.setStrictTables(true);
  const docApi = window.grist.docApi;
  const fetchTable = docApi.fetchTable.bind(docApi);
  docApi.fetchTable = tableId => (tableId === 'Calendrier_Nope' ? Promise.reject(new Error('Table not found "' + tableId + '"')) : fetchTable(tableId));
}
// Un document où Publipostage+ a déjà tourné (ses tables sont là, dont celle du rangement que chaque démarrage créerait sinon) ; `noWidgetTables` : Calendrier+ seul, aucune table de l'app.
const seedOf = ({ skip = [], hostMode = '', noWidgetTables = false } = {}) => `
  (${seedCalendrier.toString()})(stub, ${JSON.stringify(FAMILY)}, ${JSON.stringify(SAMPLE)}, ${JSON.stringify(skip)}, ${JSON.stringify(hostMode)});
  ${noWidgetTables ? `
  stub.state.tables = stub.state.tables.filter(name => !/^Publipostage_/.test(name));
  [stub.names.models, stub.names.links, stub.names.comments, 'Publipostage_UserProbe'].forEach(name => { delete stub.state.rows[name]; });
  stub.setStrictTables(true);` : `
  stub.setVariables('Publipostage_TemplatePreferences', { User: 'Text', TemplateId: 'Int', Pinned: 'Bool', Folder: 'Text', Collapsed: 'Bool', ExportType: 'Text', PdfQuality: 'Text', ExportLines: 'Text' });`}
`;

// ---- La page parente joue GFS, l'app est dans le cadre caché ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------
// Parente : le cadre caché dès sa naissance, `__fabCall(tag, args)` envoie l'appel `fabriquer` et garde la réponse décrite (le fichier lu en base64 : Playwright ne rend pas un File) ; les appels du plan partent 150 ms après le contexte, comme GFS.
// Cadre : le démarrage fini, les focus reçus, les fenêtres de l'app ouvertes (aucune ne doit l'être), les alert/confirm.
const initFor = ({ plan = [], altReminder = false }) => `
  (function () {
    if (window.parent === window) {
      window.__fab = { pending: {}, done: {} };
      const bytesOf = async (blob) => {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let text = '';
        for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        return btoa(text);
      };
      window.__fabCall = (tag, args, ms) => {
        const at = performance.now();
        window.__fab.pending[tag] = Promise.race([window.__gfsStub.call('fabriquer', args), new Promise(r => setTimeout(() => r({ type: 'sans-reponse' }), ms || 120000))]).then(async (reply) => {
          const out = { after: Math.round(performance.now() - at), type: reply.type };
          if (reply.type === 'erreur') { out.code = reply.code; out.message = reply.message; }
          if (reply.type === 'reponse') {
            const data = reply.data || {};
            out.keys = Object.keys(data).sort();
            out.nom = data.nom;
            out.modele = data.modele;
            const file = data.fichier;
            if (file && typeof file === 'object' && typeof file.arrayBuffer === 'function') out.file = { isFile: file instanceof File, name: file.name, type: file.type, size: file.size, base64: await bytesOf(file) };
          }
          window.__fab.done[tag] = out;
          return out;
        });
        return window.__fab.pending[tag];
      };
      document.addEventListener('DOMContentLoaded', () => { document.querySelector('iframe[name="app"]').style.visibility = 'hidden'; });
      const plan = ${JSON.stringify(plan)};
      const arm = () => {
        const stub = window.__gfsStub;
        if (!stub || !stub.calls || !stub.calls.some(call => call.nom === 'contexte')) { setTimeout(arm, 5); return; }
        plan.forEach(step => setTimeout(() => window.__fabCall(step.tag, step.args, step.ms), step.after === undefined ? 150 : step.after));
      };
      arm();
    } else {
      window.__schemaNames = 'english';
      window.__nu = { started: false, focus: [], seen: 0, natives: [], questions: 0, callAt: null, openAt: null };
      window.addEventListener('focus', () => window.__nu.focus.push(Math.round(performance.now())));
      window.alert = (message) => { window.__nu.natives.push('alert : ' + message); };
      window.confirm = (message) => { window.__nu.natives.push('confirm : ' + message); return false; };
      window.prompt = (message) => { window.__nu.natives.push('prompt : ' + message); return null; };
      window.addEventListener('message', (event) => { const d = event.data; if (d && d.type === 'appel' && d.nom === 'fabriquer' && window.__nu.callAt === null) window.__nu.callAt = Math.round(performance.now()); }, true);
      // Le réglage « Accessibilité » allumé (js/alt-reminder.js) : un export qui trouve une image sans texte alternatif poserait sa question - personne ne la verrait dans le cadre caché.
      if (${altReminder}) document.addEventListener('DOMContentLoaded', () => { const read = PersonStore.get; PersonStore.get = function (key) { return key === 'pp_alt_reminder' ? 'on' : read.apply(this, arguments); }; window.__nu.altOn = true; });
      const watchOpen = setInterval(() => { if (typeof GfsOpen !== 'undefined') { window.__nu.openAt = Math.round(performance.now()); clearInterval(watchOpen); } }, 5);
      document.addEventListener('DOMContentLoaded', () => {
        // Une fenêtre de l'app (.pp-modal) ouverte, à n'importe quel instant ; la question « Créer les tables du widget ? » en est une.
        let questionShown = false;
        setInterval(() => {
          const open = Array.from(document.querySelectorAll('.pp-modal')).filter(m => getComputedStyle(m).display !== 'none');
          if (open.length) window.__nu.seen += 1;
          const asking = open.some(m => /table/i.test(m.textContent));
          if (asking && !questionShown) window.__nu.questions += 1;
          questionShown = asking;
        }, 40);
        const ready = FirstContact.ready.bind(FirstContact);
        FirstContact.ready = (...args) => { window.__nu.started = true; return ready(...args); };
      });
    }
  })();`;

// Le jeton du faux Grist donne l'adresse d'un serveur EN HTTPS, comme un vrai : à l'ouverture par GFS, l'app lit la ligne des réglages par l'interface REST de Grist (js/early-open.js), à cette adresse. Celle que le faux
// Grist donne sans qu'on la règle est en http, que la politique de l'app refuse, et dans un cadre l'app la remplace par l'adresse de la page parente (js/grist-api.js:fixBaseUrl), qui ne répond pas à cette lecture :
// la console montrait alors une erreur de CORS qu'aucune personne ne voit. L'essai sert ce serveur lui-même, avec des lignes vides : rien n'est demandé au vrai réseau.
const FAKE_GRIST = 'https://grist.test';

// L'app dans le cadre isolé et caché. `plan` : les appels que la page parente envoie d'elle-même ({ tag, args, after, ms }) ; `seed` : le document ; `stub` : ce que GFS rend au contexte.
// `slow` : { script, ms } - le fichier de l'app que le réseau retient (la page parente le sert après `ms`). `routes(page)` : d'autres adresses servies par l'essai (un modèle du catalogue modifié).
async function openHidden({ plan = [], seed = seedOf(), lang = 'fr', slow = null, routes = null, extensions = null, altReminder = false }) {
  const consoleLines = [];
  const before = async (page, context) => {
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') consoleLines.push(m.type() + ' : ' + m.text()); });
    await context.route(FAKE_GRIST + '/**', route => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"records":[]}' }));
    if (slow) await page.route(slow.script, async (route) => { await sleep(slow.ms); await route.continue(); });
    if (routes) await routes(page);
  };
  const o = await t.openPage({ framed: true, hosted: true, ready: false, stub: Object.assign({ role: { proprietaire: true, responsableDe: [] }, ouverture: null }, extensions ? { extensions } : {}, lang === 'en' ? { langue: 'en' } : {}), seed: seed + `\nstub.state.tokenBaseUrl = '${FAKE_GRIST}/api/docs/doc1';`, init: initFor({ plan, altReminder }), lang, before });
  return Object.assign(o, { consoleLines });
}
const appState = app => app.evaluate(() => ({ started: window.__nu.started, focus: window.__nu.focus.slice(), seen: window.__nu.seen, natives: window.__nu.natives.slice(), questions: window.__nu.questions, callAt: window.__nu.callAt, openAt: window.__nu.openAt }));
const actionLog = app => app.evaluate(() => window.__gristStub.getActionLog().map(a => a[0] + ':' + a[1]));
const hostWindows = app => app.evaluate(() => window.__gristStub.state.hostTables.windows.map(names => names.slice()));
const hostDenied = app => app.evaluate(() => window.__gristStub.state.deniedWrites.length);
const tableNames = app => app.evaluate(() => window.__gristStub.state.tables.slice());
const documentRows = app => app.evaluate(() => {
  const rows = window.__gristStub.state.rows;
  const table = rows.Publipostage_Templates ? 'Publipostage_Templates' : 'Publipostage_Modeles';
  const column = table === 'Publipostage_Templates' ? 'Name' : 'Nom';
  const types = rows[table] && rows[table].TypeModele ? rows[table].TypeModele : [];
  return rows[table] ? rows[table].id.map((id, i) => ({ id, name: rows[table][column][i], type: types[i] })) : [];
});
const linkRows = app => app.evaluate(() => {
  const rows = window.__gristStub.state.rows;
  const table = rows.Publipostage_TableLinks ? 'Publipostage_TableLinks' : 'Publipostage_LiensTables';
  return rows[table] ? rows[table].id.length : 0;
});
const calendrierWrites = log => log.filter(entry => /^[A-Za-z]+:Calendrier_/.test(entry));
// Ce que tout démarrage écrit dans le document (rien à voir avec la fabrication) : la sonde de l'adresse e-mail.
const STARTUP = /^(AddRecord:Publipostage_UserProbe|RemoveRecord:Publipostage_UserProbe)$/;
const otherWrites = log => log.filter(entry => !STARTUP.test(entry));
// Ce qu'une fabrication ne doit JAMAIS faire dans le document : créer, renommer ou retirer une table, ajouter, changer ou retirer une ligne (hors la sonde du démarrage). Les colonnes d'aide que l'app pose d'elle-même à son démarrage sur une table de modèles incomplète n'en sont pas.
const dataWrites = log => log.filter(entry => /^(AddTable|RenameTable|RemoveTable|AddRecord|BulkAddRecord|UpdateRecord|BulkUpdateRecord|RemoveRecord|BulkRemoveRecord):/.test(entry) && !STARTUP.test(entry));

// La réponse d'un appel (la page parente la garde) ; `ms` : combien attendre.
async function replyOf(page, tag, ms = 120000) {
  await page.waitForFunction(tag => !!window.__fab.done[tag], tag, { timeout: ms });
  const reply = await page.evaluate(tag => window.__fab.done[tag], tag);
  // GFS_FABRICATE_DEBUG=1 : chaque erreur rendue, avec sa phrase (à relire).
  if (process.env.GFS_FABRICATE_DEBUG && reply.type === 'erreur') console.log('     > ' + tag + ' : ' + reply.code + ' : ' + reply.message);
  return reply;
}
async function call(page, tag, args, ms = 120000) {
  await page.evaluate(({ tag, args }) => { window.__fabCall(tag, args); }, { tag, args });
  return replyOf(page, tag, ms);
}
// Le fichier d'une réponse posé sur le disque ; rend son chemin.
function saved(reply, name) {
  const path = join(WORK, name);
  writeFileSync(path, Buffer.from(reply.file.base64, 'base64'));
  if (SHOTS) copyFileSync(path, join(SHOTS, name));
  return path;
}
// Ce que dit ImageMagick d'une image : sa taille, l'opacité des quatre coins, la part moyenne d'opacité (l'encre).
function probePng(file) {
  const out = run('convert', [file, '-format', '%w %h %[fx:p{0,0}.a] %[fx:p{w-1,h-1}.a] %[fx:p{w-1,0}.a] %[fx:p{0,h-1}.a] %[fx:mean.a] %[channels]', 'info:']).trim().split(' ');
  return { w: Number(out[0]), h: Number(out[1]), corners: out.slice(2, 6).map(Number), ink: Number(out[6]), channels: out[7] };
}
function probePdf(file) {
  const info = run('pdfinfo', [file]);
  const size = /Page size:\s+([\d.]+) x ([\d.]+) pts/.exec(info);
  const pages = /Pages:\s+(\d+)/.exec(info);
  return { w: size ? Number(size[1]) : 0, h: size ? Number(size[2]) : 0, pages: pages ? Number(pages[1]) : 0, text: run('pdftotext', ['-layout', file, '-']) };
}
const looksLikeSentence = message => typeof message === 'string' && message.length >= 12 && message.length <= 300 && !/GFS_|undefined|\[object|\{\w+\}|fab\.err/.test(message);
const isFrench = message => /[éèàêîô]| (le|la|les|du|des|de|un|une|pas|est|ne|ce|cette) /i.test(message);

async function scenario(label, work) {
  if (ONLY && !label.startsWith(ONLY)) return;
  console.log('\n# ' + label);
  try { await work(); } catch (e) { check(label + ' : aucune exception', false, String(e && e.stack || e).slice(0, 700)); }
}

// --- A. le modèle du mois, un PNG puis un PDF ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
await scenario('A. le modèle du mois pour trois événements : un PNG puis un PDF, rien à l\'écran', async () => {
  const { page, app, context, consoleLines, natives } = await openHidden({ plan: [{ tag: 'png', args: monthCall() }], seed: seedOf({ hostMode: 'accept' }) });
  const png = await replyOf(page, 'png');
  if (png.type !== 'reponse' || process.env.GFS_FABRICATE_DEBUG) console.log('   console :', consoleLines.slice(0, 8).map(line => line.slice(0, 600)));
  check('la réponse est un fichier (pas une erreur)', png.type === 'reponse', png);
  check('la réponse vient bien avant le délai de GFS (90 s pour démarrer, 120 s pour fabriquer)', png.after > 0 && png.after < 90000, png.after);
  check('la réponse porte le fichier et le modèle : `{ fichier, modele }`, rien d\'autre (l\'app qui demande a donné sa période : aucun `nom`)', same(png.keys, ['fichier', 'modele']), png.keys);
  check('le fichier est un vrai `File` PNG, d\'un octet à 50 Mo', !!png.file && png.file.isFile === true && png.file.type === 'image/png' && png.file.size > 1000 && png.file.size < 50 * 1024 * 1024, png.file && { type: png.file.type, size: png.file.size });
  const pngPath = png.file ? saved(png, 'mois.png') : '';
  const head = png.file ? Buffer.from(png.file.base64, 'base64').subarray(0, 8).toString('hex') : '';
  check('la signature est celle d\'un PNG', head === '89504e470d0a1a0a', head);
  const size = png.file ? pngSize(Buffer.from(png.file.base64, 'base64')) : null;
  check(`l'image fait ${MONTH.size.join(' x ')} px : la page du modèle, pas la page de l'éditeur`, !!size && size.w === MONTH.size[0] && size.h === MONTH.size[1], size);
  const seen = pngPath ? probePng(pngPath) : { corners: [1], ink: 0, channels: '' };
  check('le fond est transparent (les quatre coins sans pixel, canal alpha) et il y a de l\'encre', seen.corners.every(a => a === 0) && /rgba|graya/i.test(seen.channels) && seen.ink > 0.01 && seen.ink < 0.98, seen);
  check('le modèle est nommé pour l\'app qui demande : `{ app: "publipostage", id, type: "document" }` (le numéro d\'une ligne de la table des documents)', !!png.modele && png.modele.app === 'publipostage' && /^\d+$/.test(png.modele.id) && png.modele.type === 'document', png.modele);
  const models = await documentRows(app);
  const copies = models.filter(m => m.name === MONTH.name);
  check('le modèle du catalogue est rangé dans le document UNE fois, sous son nom, et c\'est la ligne que la réponse a nommée', copies.length === 1 && !!png.modele && String(copies[0].id) === png.modele.id, models);
  check('les règles de liaison de son pack sont posées avec lui (une ligne : Calendrier_Events.Agenda = l\'agenda)', (await linkRows(app)) === 1, await linkRows(app));
  const state = await appState(app);
  check('l\'app a démarré derrière l\'explorateur (« Widget prêt. ») avant de répondre', state.started === true, state);
  check('AUCUNE fenêtre de l\'app, ni boîte du navigateur, à aucun instant (la page est cachée : personne ne la verrait)', state.seen === 0 && state.questions === 0 && state.natives.length === 0 && natives.length === 0, { state, natives });
  check('le cadre n\'a reçu aucun focus (GFS ne le montre pas)', state.focus.length === 0, state.focus);
  const afterPng = await actionLog(app);
  check('rien n\'est écrit dans les tables de Calendrier+ (la fabrication ne marque aucune ligne d\'exportée)', same(calendrierWrites(afterPng), []), calendrierWrites(afterPng));
  check('aucune table n\'est créée : la fenêtre de GFS pour les tables ne s\'est pas ouverte', same(await hostWindows(app), []) && afterPng.every(entry => !/^AddTable:/.test(entry)), { windows: await hostWindows(app), log: afterPng });

  const pdf = await call(page, 'pdf', monthCall({ format: 'pdf' }));
  check('le PDF du même modèle, la même demande : un fichier', pdf.type === 'reponse' && !!pdf.file, pdf);
  check('c\'est un `File` PDF (type et signature « %PDF- »)', !!pdf.file && pdf.file.type === 'application/pdf' && Buffer.from(pdf.file.base64, 'base64').subarray(0, 5).toString('latin1') === '%PDF-', pdf.file && pdf.file.type);
  const pdfPath = pdf.file ? saved(pdf, 'mois.pdf') : '';
  const seenPdf = pdfPath ? probePdf(pdfPath) : { w: 0, h: 0, pages: 0, text: '' };
  check(`le PDF fait une page de ${MONTH.pdfPoints.join(' x ')} pt (285,75 x 357,19 mm : la page du modèle)`, seenPdf.pages === 1 && Math.abs(seenPdf.w - MONTH.pdfPoints[0]) < 1.5 && Math.abs(seenPdf.h - MONTH.pdfPoints[1]) < 1.5, seenPdf);
  check('les trois événements demandés sont dans le document', ASKED_TITLES.every(title => seenPdf.text.includes(title)), ASKED_TITLES.filter(title => !seenPdf.text.includes(title)));
  check('et SEULEMENT eux : ni les autres événements de l\'agenda, ni ceux de l\'autre', OTHER_TITLES.every(title => !seenPdf.text.includes(title)) && !seenPdf.text.includes('Transmedia') && !seenPdf.text.includes('Pitcher'), OTHER_TITLES.filter(title => seenPdf.text.includes(title)));
  check('le titre du document est le nom de l\'agenda (la table de page du modèle : une ligne, celle des trois événements) et le texte fixe du modèle', seenPdf.text.includes('rencontres d’octobre') && seenPdf.text.includes('CE MOIS-CI'), seenPdf.text.slice(0, 200));
  check('la même copie : même `modele.id`, aucun second document rangé', !!pdf.modele && pdf.modele.id === png.modele.id && (await documentRows(app)).filter(m => m.name === MONTH.name).length === 1, { reply: pdf.modele, models: await documentRows(app) });
  check('toujours rien écrit chez Calendrier+, toujours aucune fenêtre ni focus', same(calendrierWrites(await actionLog(app)), []) && (await appState(app)).seen === 0 && (await appState(app)).focus.length === 0, await actionLog(app));
  check('rien d\'anormal dans la console de la page (ni erreur, ni avertissement de [GfsFabricate])', consoleLines.every(line => !/\[GfsFabricate\]|\[GfsLink\]/.test(line)), consoleLines.filter(line => /\[GfsFabricate\]|\[GfsLink\]/.test(line)));
  await context.close();
});

// --- B. le modèle par son numéro, le nom que le modèle donne à son document -----------------------------------------------------------------------------------------------------------------------------------------------------------
await scenario('B. le modèle par son numéro ; sans période ni nom, la réponse propose le nom du document', async () => {
  const { page, app, context } = await openHidden({ plan: [{ tag: 'first', args: monthCall({ format: 'pdf', periode: undefined }) }], seed: seedOf({ hostMode: 'accept' }) });
  const first = await replyOf(page, 'first');
  check('sans `periode` ni `nom`, la réponse propose `nom` : le nom que le modèle donne à son document (« Agenda du mois » et le nom de l\'agenda)', first.type === 'reponse' && same(first.keys, ['fichier', 'modele', 'nom']) && first.nom === 'Agenda du mois Agenda des rencontres d’octobre', { keys: first.keys, nom: first.nom });
  check('le fichier du PDF porte ce nom et se termine par `.pdf`', !!first.file && first.file.name === first.nom + '.pdf', first.file && first.file.name);
  const byNumber = await call(page, 'number', monthCall({ modele: first.modele.id, format: 'png' }));
  check('le numéro de la ligne que la réponse a nommée désigne le même modèle : un PNG, `modele.id` inchangé', byNumber.type === 'reponse' && !!byNumber.modele && byNumber.modele.id === first.modele.id, byNumber);
  check('aucun second document n\'est rangé', (await documentRows(app)).filter(m => m.name === MONTH.name).length === 1, await documentRows(app));
  check('`nom` donné par l\'app qui demande : la réponse n\'en propose pas', (await call(page, 'named', monthCall({ format: 'pdf', periode: undefined, nom: 'Mon agenda' }))).keys.indexOf('nom') === -1, 'nom');
  const missing = await call(page, 'missing', monthCall({ modele: '99999' }));
  check('un numéro qui n\'est pas dans la table des documents : GFS_INTROUVABLE', missing.type === 'erreur' && missing.code === 'GFS_INTROUVABLE' && looksLikeSentence(missing.message), missing);
  await context.close();
});

// --- C. les erreurs ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
await scenario('C. les erreurs : le code que GFS lit et une phrase en clair', async () => {
  const { page, app, context } = await openHidden({ plan: [{ tag: 'unknown', args: monthCall({ modele: 'agenda-inconnu' }) }], seed: seedOf({ hostMode: 'accept' }) });
  const unknown = await replyOf(page, 'unknown');
  check('un modèle qui n\'est pas au catalogue : GFS_INTROUVABLE, une phrase en français qui le nomme', unknown.type === 'erreur' && unknown.code === 'GFS_INTROUVABLE' && looksLikeSentence(unknown.message) && isFrench(unknown.message) && unknown.message.includes('agenda-inconnu'), unknown);
  const errors = [
    ['une table que le document n\'a pas', monthCall({ table: 'Calendrier_Nope' }), 'GFS_ACCES'],
    ['un format inconnu', monthCall({ format: 'gif' }), 'GFS_ECHEC'],
    ['des lignes qui ne sont pas une liste', monthCall({ lignes: 'abc' }), 'GFS_ECHEC'],
    ['une ligne qui n\'est pas un entier', monthCall({ lignes: [7, 'x'] }), 'GFS_ECHEC'],
    ['des lignes que la table n\'a pas', monthCall({ lignes: [9999] }), 'GFS_ECHEC'],
    ['un modèle qui n\'est pas un nom', monthCall({ modele: '' }), 'GFS_ECHEC'],
  ];
  for (const [what, args, code] of errors) {
    const reply = await call(page, 'e-' + what, args);
    check(`${what} : ${code} et une phrase en clair, sans mot de code`, reply.type === 'erreur' && reply.code === code && looksLikeSentence(reply.message) && isFrench(reply.message), reply);
  }
  const before = await actionLog(app);
  check('aucun de ces refus n\'a rien écrit de plus que le premier (le modèle du catalogue n\'est rangé que par une demande qui peut aboutir)', same(calendrierWrites(before), []) && before.filter(entry => /^AddRecord:Publipostage_Templates$/.test(entry)).length === 0, before.filter(entry => /Templates|Links/.test(entry)));
  // Un PNG est une seule image : plusieurs documents, c'est un refus qui le dit ; le PDF réunit les documents.
  const two = await call(page, 'two-png', { de: { app: 'calendrier' }, modele: 'agenda-pdf-detaille', format: 'png', table: 'Calendrier_Events', lignes: [1, 2] });
  check('un PNG de deux documents (une fiche par événement) : GFS_ECHEC et une phrase qui dit qu\'un PNG est une seule image', two.type === 'erreur' && two.code === 'GFS_ECHEC' && looksLikeSentence(two.message) && /png|image/i.test(two.message), two);
  const merged = await call(page, 'two-pdf', { de: { app: 'calendrier' }, modele: 'agenda-pdf-detaille', format: 'pdf', table: 'Calendrier_Events', lignes: [1, 2] });
  const mergedPdf = merged.file ? probePdf(saved(merged, 'fiches.pdf')) : { pages: 0, text: '' };
  check('le PDF des deux fiches : un seul fichier de deux pages au moins (une fiche chacune), les deux titres', merged.type === 'reponse' && mergedPdf.pages >= 2 && mergedPdf.text.includes('Transmedia') && mergedPdf.text.includes('DéJEUXners'), { pages: mergedPdf.pages, type: merged.type });
  const one = await call(page, 'one-png', { de: { app: 'calendrier' }, modele: 'agenda-pdf-detaille', format: 'png', table: 'Calendrier_Events', lignes: [3] });
  const size = one.file ? pngSize(Buffer.from(one.file.base64, 'base64')) : null;
  check('la fiche d\'un événement en PNG : l\'A4 de son modèle (794 x 1123 px)', one.type === 'reponse' && !!size && size.w === 794 && size.h === 1123, { type: one.type, size });
  const agendas = await call(page, 'two-agendas', monthCall({ lignes: [1, 7], format: 'png' }));
  check('le mois de deux agendas en PNG : deux documents, GFS_ECHEC (une seule image)', agendas.type === 'erreur' && agendas.code === 'GFS_ECHEC' && looksLikeSentence(agendas.message), agendas);
  const agendasPdf = await call(page, 'two-agendas-pdf', monthCall({ lignes: [1, 7], format: 'pdf' }));
  const agendasText = agendasPdf.file ? probePdf(saved(agendasPdf, 'deux-agendas.pdf')) : { pages: 0, text: '' };
  check('… et en PDF : les deux agendas, un document chacun', agendasPdf.type === 'reponse' && agendasText.pages >= 2 && agendasText.text.includes('Pôle universitaire') && agendasText.text.includes('rencontres d’octobre'), { pages: agendasText.pages });
  const programme = await call(page, 'programme', { de: { app: 'calendrier' }, modele: 'agenda-programme', format: 'pdf', table: 'Calendrier_Events', lignes: [1, 3, 5] });
  const programmeText = programme.file ? probePdf(saved(programme, 'programme.pdf')) : { pages: 0, text: '' };
  check('le programme d\'un macro-événement : la table de page est celle des macro-événements, la boucle parcourt SES événements demandés (et pas les autres)', programme.type === 'reponse' && programmeText.text.includes('Semaine de l’innovation') && programmeText.text.includes('Transmedia') && programmeText.text.includes('Atelier Durable') && programmeText.text.includes('Pitcher') && !programmeText.text.includes('DéJEUXners'), { type: programme.type, message: programme.message, text: programmeText.text.slice(0, 300) });
  const weekly = await call(page, 'weekly', { de: { app: 'calendrier' }, modele: 'agenda-linkedin-semaine', format: 'png', table: 'Calendrier_Events', lignes: [1, 2, 3], periode: { du: '2026-10-12', au: '2026-10-18', libelle: 'Semaine du 12 au 18 octobre 2026' } });
  const weeklySize = weekly.file ? pngSize(Buffer.from(weekly.file.base64, 'base64')) : null;
  check('la semaine en PNG : le carré de son modèle (1080 x 1080 px)', weekly.type === 'reponse' && !!weeklySize && weeklySize.w === 1080 && weeklySize.h === 1080, { type: weekly.type, message: weekly.message, size: weeklySize });
  const state = await appState(app);
  check('aucune fenêtre, aucun focus, aucune boîte du navigateur pendant tous ces appels', state.seen === 0 && state.focus.length === 0 && state.natives.length === 0, state);
  await context.close();
});

// --- D. une table du modèle qui manque au document ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------
await scenario('D. une table du modèle manque : GFS_ACCES, rien n\'est créé ni écrit', async () => {
  const { page, app, context } = await openHidden({ plan: [{ tag: 'programme', args: { de: { app: 'calendrier' }, modele: 'agenda-programme', format: 'pdf', table: 'Calendrier_Events', lignes: [1, 3] } }], seed: seedOf({ skip: ['Calendrier_Macros'], hostMode: 'accept' }) });
  const reply = await replyOf(page, 'programme');
  check('un modèle sans ses tables ne les crée JAMAIS : GFS_ACCES, une phrase qui nomme la table qui manque', reply.type === 'erreur' && reply.code === 'GFS_ACCES' && looksLikeSentence(reply.message) && reply.message.includes('Calendrier_Macros'), reply);
  const log = await actionLog(app);
  check('aucune table créée (celle de Calendrier+ comme les autres), aucune ligne de modèle ni de règle de liaison écrite', log.every(entry => !/^AddTable:Calendrier_/.test(entry)) && log.every(entry => !/^AddRecord:(Publipostage_Templates|Publipostage_TableLinks)$/.test(entry)) && same(await hostWindows(app), []), { log, windows: await hostWindows(app) });
  check('le document n\'a toujours pas de table des macro-événements', !(await tableNames(app)).includes('Calendrier_Macros'), await tableNames(app));
  // Le mois, lui, n'a pas besoin de cette table : il se fabrique.
  const month = await call(page, 'month', monthCall());
  check('le modèle du mois (sans la table des macro-événements) se fabrique : un fichier', month.type === 'reponse' && !!month.file, month);
  await context.close();
});

// --- E. deux appels de suite ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
await scenario('E. deux appels arrivés ensemble sont servis l\'un après l\'autre', async () => {
  const { page, app, context } = await openHidden({ plan: [{ tag: 'pdf', args: monthCall({ format: 'pdf' }) }, { tag: 'png', args: monthCall({ format: 'png' }) }], seed: seedOf({ hostMode: 'accept' }) });
  const pdf = await replyOf(page, 'pdf');
  const png = await replyOf(page, 'png');
  check('les deux reçoivent leur fichier : un PDF et un PNG', pdf.type === 'reponse' && pdf.file.type === 'application/pdf' && png.type === 'reponse' && png.file.type === 'image/png', { pdf: pdf.type, png: png.type });
  check('la même copie du modèle pour les deux, rangée une fois', !!pdf.modele && !!png.modele && pdf.modele.id === png.modele.id && (await documentRows(app)).filter(m => m.name === MONTH.name).length === 1, { pdf: pdf.modele, png: png.modele });
  const state = await appState(app);
  check('rien à l\'écran, aucun focus', state.seen === 0 && state.focus.length === 0, state);
  await context.close();
});

// --- F. un document sans aucune table du widget ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------
// Calendrier+ seul : la première fois que GFS demande un fichier, l'app n'a pas une seule table ; l'appel arrive avant que js/gfs-open.js soit chargé (le fichier est retenu 1,5 s : GFS appelle 150 ms après le contexte).
await scenario('F. document sans table du widget : la fenêtre de GFS demande, le fichier se fabrique', async () => {
  const { page, app, context, consoleLines } = await openHidden({ plan: [{ tag: 'one', args: monthCall() }], seed: seedOf({ hostMode: 'accept', noWidgetTables: true }), slow: { script: /\/js\/gfs-open\.js/, ms: 1500 } });
  const got = await replyOf(page, 'one', 120000);
  const now = await appState(app);
  check('l\'essai tient son pari : l\'appel de GFS est arrivé dans le cadre AVANT que js/gfs-open.js se soit inscrit', now.callAt !== null && now.openAt !== null && now.callAt < now.openAt, { callAt: now.callAt, openAt: now.openAt });
  if (got.type !== 'reponse') console.log('   console :', consoleLines.slice(0, 6).map(line => line.slice(0, 500)));
  check('le PNG est fabriqué : GFS accorde la création des tables, le modèle s\'écrit', got.type === 'reponse' && !!got.file && got.file.type === 'image/png', got);
  check('la question de l\'app « Créer les tables du widget dans ce document ? » n\'a JAMAIS été posée dans le cadre caché (GFS pose la sienne)', now.questions === 0 && now.seen === 0 && now.natives.length === 0, now);
  const windows = await hostWindows(app);
  check('UNE seule fenêtre de GFS pour les tables, avec les tables du widget et jamais une table de Calendrier+', windows.length === 1 && windows[0].length > 0 && windows[0].every(name => /^Publipostage_/.test(name)), windows);
  check('le modèle est rangé dans la table de l\'app, sous son nom', (await documentRows(app)).some(m => m.name === MONTH.name), await documentRows(app));
  check('aucun focus : GFS ne montre pas le cadre', now.focus.length === 0, now.focus);
  await context.close();
});
await scenario('F2. document sans table du widget, la personne refuse dans la fenêtre de GFS : GFS_ANNULE, rien n\'est créé', async () => {
  const { page, app, context, consoleLines } = await openHidden({ plan: [{ tag: 'one', args: monthCall() }], seed: seedOf({ hostMode: 'refuse', noWidgetTables: true }), slow: { script: /\/js\/gfs-open\.js/, ms: 1500 } });
  const got = await replyOf(page, 'one', 120000);
  if (got.code !== 'GFS_ANNULE') console.log('   console :', consoleLines.slice(0, 6).map(line => line.slice(0, 500)));
  check('GFS_ANNULE et une phrase qui dit que la personne a refusé de créer les tables', got.type === 'erreur' && got.code === 'GFS_ANNULE' && looksLikeSentence(got.message), got);
  const now = await appState(app);
  check('aucune question de l\'app dans le cadre caché, aucun focus', now.questions === 0 && now.seen === 0 && now.focus.length === 0, now);
  const names = await tableNames(app);
  check('aucune table du widget n\'a été créée', names.every(name => !/^Publipostage_/.test(name)), names);
  check('une seule fenêtre de GFS', (await hostWindows(app)).length === 1, await hostWindows(app));
  await context.close();
});

// --- G. ce que l'app envoie en dehors des colonnes ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
// Le modèle du mois, servi à la place du catalogue avec trois différences : son texte fixe « CE MOIS-CI » est la puce `periode` (texte sans l'app : « CE MOIS-CI »), une ligne ajoutée porte la puce `lieu` (texte sans l'app « Sur place »)
// et une autre la puce `Budget` (aucun texte sans l'app ; l'app l'envoie en minuscules). Aucun autre modèle n'est touché.
await scenario('G. les valeurs envoyées par l\'app (`periode`, `valeurs`) entrent dans le modèle par ses puces « Valeur d\'une app »', async () => {
  const chip = (name, fallback) => '<span class="smart-chip" contenteditable="false" data-chip-kind="appValue" data-chip-app="' + name + '"' + (fallback ? ' data-chip-fallback="' + fallback + '"' : '') + '>' + name + '</span>';
  const served = monthFiles.html.replace('<strong>CE MOIS-CI</strong>', '<strong>' + chip('periode', 'CE MOIS-CI') + '</strong>') + '<p>Lieu : ' + chip('lieu', 'Sur place') + '.</p><p>Budget : ' + chip('Budget') + ' euros.</p>';
  check('l\'essai sert bien trois puces au modèle du mois (le texte fixe est remplacé, pas ajouté)', served !== monthFiles.html && !served.includes('<strong>CE MOIS-CI</strong>') && (served.match(/data-chip-kind="appValue"/g) || []).length === 3, served.length);
  const routes = async (page) => {
    await page.route(/\/templates-gallery\/agenda-linkedin-mois\/template\.html(\?.*)?$/, route => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', headers: { 'Access-Control-Allow-Origin': '*' }, body: served }));
  };
  const flat = file => probePdf(file).text.replace(/\s+/g, ' ');
  const { page, app, context, consoleLines } = await openHidden({ plan: [{ tag: 'sent', args: monthCall({ format: 'pdf', valeurs: { lieu: 'Rennes', budget: 12000 } }) }], seed: seedOf({ hostMode: 'accept' }), routes });
  const sent = await replyOf(page, 'sent');
  if (sent.type !== 'reponse') console.log('   console :', consoleLines.slice(0, 6).map(line => line.slice(0, 500)));
  const sentText = sent.file ? flat(saved(sent, 'valeurs-envoyees.pdf')) : '';
  check('la période et les valeurs envoyées : un PDF', sent.type === 'reponse' && !!sent.file, sent);
  check('la puce `periode` écrit le libellé de la période de l\'appel (« Octobre 2026 ») à la place de « CE MOIS-CI »', sentText.includes('Octobre 2026') && !sentText.includes('CE MOIS-CI'), sentText.slice(0, 300));
  check('la puce `lieu` écrit la valeur de `valeurs.lieu` (« Rennes »), pas son texte sans l\'app', sentText.includes('Lieu : Rennes.') && !sentText.includes('Sur place'), sentText.slice(0, 400));
  check('la puce `Budget` écrit `valeurs.budget` (un nombre, 12000) : la casse du nom ne compte pas', sentText.includes('Budget : 12000 euros.'), sentText.slice(0, 400));
  check('les trois événements demandés sont toujours là (les puces ne changent pas le reste du modèle)', ASKED_TITLES.every(title => sentText.includes(title)), ASKED_TITLES.filter(title => !sentText.includes(title)));

  // Le kit 0.49.0 donne les valeurs de `fabriquer` en TEXTE seulement (consigne GFS 129, point 4 : « 12000 » et non 12000) : le même rendu qu'avec un nombre.
  const texts = await call(page, 'texts', monthCall({ format: 'pdf', valeurs: { lieu: 'Rennes', budget: '12000' } }));
  const textsText = texts.file ? flat(saved(texts, 'valeurs-en-texte.pdf')) : '';
  check('des valeurs en texte seulement (« 12000 » comme le kit les donne) : le même rendu, « Lieu : Rennes. » et « Budget : 12000 euros. »', texts.type === 'reponse' && textsText.includes('Lieu : Rennes.') && textsText.includes('Budget : 12000 euros.') && !textsText.includes('Sur place'), textsText.slice(0, 400));

  // Rien ne reste d'un appel à l'autre : sans période ni valeurs, chaque puce écrit son texte sans l'app (et rien quand elle n'en a pas).
  const bare = await call(page, 'bare', monthCall({ format: 'pdf', periode: undefined }));
  const bareText = bare.file ? flat(saved(bare, 'valeurs-aucune.pdf')) : '';
  check('l\'appel suivant, sans période ni valeurs : « CE MOIS-CI » et « Sur place » (leur texte sans l\'app), « Budget : euros. » (aucun texte)', bare.type === 'reponse' && bareText.includes('CE MOIS-CI') && bareText.includes('Lieu : Sur place.') && bareText.includes('Budget : euros.'), bareText.slice(0, 400));
  check('rien de l\'appel d\'avant n\'est resté : ni « Octobre 2026 », ni « Rennes », ni 12000', !bareText.includes('Octobre 2026') && !bareText.includes('Rennes') && !bareText.includes('12000'), bareText.slice(0, 400));
  check('la copie rangée dans le document est la même pour les deux appels, une seule fois (la copie porte les puces)', !!bare.modele && !!sent.modele && bare.modele.id === sent.modele.id && (await documentRows(app)).filter(m => m.name === MONTH.name).length === 1, { sent: sent.modele, bare: bare.modele });

  // Ce que dit `valeurs` gagne sur ce que la période en tire ; le modèle par son numéro, la copie rangée, retrouve ses puces.
  const wins = await call(page, 'wins', monthCall({ modele: sent.modele.id, format: 'pdf', valeurs: { Periode: 'Octobre, version courte', lieu: '  Lyon\n  Part-Dieu ' } }));
  const winsText = wins.file ? flat(saved(wins, 'valeurs-gagnent.pdf')) : '';
  check('le modèle par son numéro : `valeurs.Periode` (une autre casse) gagne sur la période de l\'appel, la valeur sur deux lignes tient sur une', wins.type === 'reponse' && winsText.includes('Octobre, version courte') && !winsText.includes('Octobre 2026') && winsText.includes('Lieu : Lyon Part-Dieu.'), winsText.slice(0, 400));

  // Une valeur qui ressemble à du HTML s'écrit comme du texte : aucune balise, aucun script, aucune boîte du navigateur.
  const hostile = await call(page, 'hostile', monthCall({ format: 'pdf', valeurs: { lieu: '<b>gras</b> & "guillemets" <img src=x onerror=alert(1)>' } }));
  const hostileText = hostile.file ? flat(saved(hostile, 'valeurs-html.pdf')) : '';
  check('une valeur qui ressemble à du HTML est écrite comme du texte, telle quelle', hostile.type === 'reponse' && hostileText.includes('<b>gras</b> & "guillemets" <img src=x onerror=alert(1)>'), hostileText.slice(0, 400));
  const afterHostile = await appState(app);
  check('aucune boîte du navigateur, aucune fenêtre de l\'app, aucun focus', afterHostile.natives.length === 0 && afterHostile.seen === 0 && afterHostile.focus.length === 0, afterHostile);

  // Des valeurs inutilisables ne refusent pas l'appel : les puces écrivent leur texte sans l'app.
  const unusable = await call(page, 'unusable', monthCall({ format: 'pdf', periode: undefined, valeurs: { lieu: null, periode: [1, 2], Budget: { a: 1 } } }));
  const unusableText = unusable.file ? flat(saved(unusable, 'valeurs-inutilisables.pdf')) : '';
  check('des valeurs inutilisables (null, liste, objet) : le PDF se fabrique et chaque puce écrit son texte sans l\'app', unusable.type === 'reponse' && unusableText.includes('CE MOIS-CI') && unusableText.includes('Lieu : Sur place.') && unusableText.includes('Budget : euros.'), unusableText.slice(0, 400));

  // Le PNG se fabrique de même (même moteur, même rendu).
  const png = await call(page, 'png', monthCall({ format: 'png', valeurs: { lieu: 'Rennes' } }));
  const pngSizeSeen = png.file ? pngSize(Buffer.from(png.file.base64, 'base64')) : null;
  check('le PNG du modèle aux puces : un fichier de la taille de la page du modèle', png.type === 'reponse' && !!pngSizeSeen && pngSizeSeen.w === MONTH.size[0] && pngSizeSeen.h === MONTH.size[1], { type: png.type, message: png.message, size: pngSizeSeen });
  const log = await actionLog(app);
  check('rien n\'est écrit chez Calendrier+, aucune table créée, aucune fenêtre de GFS', same(calendrierWrites(log), []) && log.every(entry => !/^AddTable:/.test(entry)) && same(await hostWindows(app), []), { log, windows: await hostWindows(app) });
  check('rien d\'anormal dans la console de la page', consoleLines.every(line => !/\[GfsFabricate\]|\[GfsLink\]|AppValues/.test(line)), consoleLines.filter(line => /\[GfsFabricate\]|\[GfsLink\]|AppValues/.test(line)));
  await context.close();
});

// --- H. un modèle enregistré dans son format, sans table ni ligne (consigne 130) --------------------------------------------------------------------------------------------------------------------------------------------------
// Les modèles de l'essai sont des lignes de la table des documents, comme ceux d'une personne : GFS ne désigne le modèle que par le numéro de sa ligne. L'appel est celui que GFS donne (`de`, `modele`, `format`, `nom?`) : ni `table` ni `lignes`.
const chipH = (name, fallback) => '<span class="smart-chip" contenteditable="false" data-chip-kind="appValue" data-chip-app="' + name + '"' + (fallback ? ' data-chip-fallback="' + fallback + '"' : '') + '>' + name + '</span>';
const PNG_1PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const cell = (width, text) => '<td colwidth="' + width + '"><p>' + text + '</p></td>';
const GRID_H = '<table style="width: 300px;"><colgroup><col style="width: 150px;"><col style="width: 150px;"></colgroup><tbody>'
  + '<tr data-row-height="30" style="height: 30px">' + cell(150, 'Poste') + cell(150, 'Montant') + '</tr>'
  + '<tr data-row-height="30" style="height: 30px">' + cell(150, 'Salle') + cell(150, '1200') + '</tr></tbody></table>';
const PROPS_H = '<div class="pp-slide-props" contenteditable="false" aria-hidden="true" style="display:block;height:0;margin:0;padding:0;border:0"></div>';
const BREAK_H = '<div class="page-break-marker" contenteditable="false">Saut de page</div>';
const DECK_H = PROPS_H + '<h1>Bilan du trimestre</h1><p>Un mot sur les résultats.</p>' + BREAK_H + '<h2>Suite des travaux</h2><p>Prochaine étape.</p>';
const rowBadge = '<span class="var-badge" data-table="Calendrier_Events" data-column="Title" data-key="Calendrier_Events.Title"></span>';
const STORED = [
  { id: 11, name: 'Compte rendu', type: 'document', html: '<h1>Compte rendu</h1><p>Rien qui lise une ligne.</p><p>Lieu : ' + chipH('lieu', 'Sur place') + '.</p>' },
  { id: 12, name: 'Budget en grille', type: 'grille', html: GRID_H },
  { id: 13, name: 'Bilan en diapositives', type: 'presentation', html: DECK_H },
  { id: 14, name: 'Invitation à la réunion', type: 'email', html: '<p>Bonjour à toutes et à tous, la réunion est le 12.</p>', to: 'equipe@exemple.fr', subject: 'Réunion du 12' },
  { id: 15, name: 'Lettre à une ligne', type: 'document', html: '<p>Bonjour ' + rowBadge + '.</p>' },
  { id: 16, name: 'Invitation personnelle', type: 'email', html: '<p>Bonjour.</p>', to: 'equipe@exemple.fr', subject: 'Pour #Calendrier_Events.Title' },
  { id: 17, name: 'Dossier assemblé', type: 'macro', html: JSON.stringify({ slots: [{ type: 'fixed', modeleId: 11 }] }) },
  { id: 18, name: 'Image sans texte', type: 'document', html: '<p>Une image sans texte alternatif :</p><p><img class="editor-image" src="' + PNG_1PX + '" style="width: 40px; height: 40px"></p>' },
];
const storedSeed = `
  (function () {
    const t = stub.state.rows[stub.names.models];
    ['TemplateType', 'To', 'Cc', 'Bcc', 'Subject', 'Attachments'].forEach((column) => { if (!t[column]) t[column] = t.id.map(() => ''); });
    ${JSON.stringify(STORED)}.forEach((m) => {
      t.id.push(m.id); t.Name.push(m.name); t.Content.push(m.html); t.PdfFileName.push(''); t.HeaderFooter.push(''); t.ModifiedAt.push(1790000000); t.Margins.push(''); t.IsDefault.push(false);
      t.TemplateType.push(m.type); t.To.push(m.to || ''); t.Cc.push(''); t.Bcc.push(''); t.Subject.push(m.subject || ''); t.Attachments.push('');
    });
    stub.state.nextRowId[stub.names.models] = 40;
  })();
`;
const fileCall = (modele, format, extra = {}) => Object.assign({ de: { app: 'gfs' }, modele: String(modele), format }, extra);
// Ce que la vérification de GFS fait d'un fichier fabriqué (prototype/js/broker/fabrication-file.js `checkFile`) : d'un octet à 50 Mo ; un fichier d'archive (Word, Excel, PowerPoint) commence par `PK\x03\x04`, un courrier par un en-tête (`Nom:`).
function gfsAccepts(reply, format) {
  if (!reply.file) return false;
  const bytes = Buffer.from(reply.file.base64, 'base64');
  if (bytes.length < 1 || bytes.length > 50 * 1024 * 1024) return false;
  if (format === 'eml') return /^[\x21-\x39\x3b-\x7e]+:/.test(bytes.subarray(0, 78).toString('latin1'));
  return bytes.subarray(0, 4).toString('hex') === '504b0304';
}
// Un fichier de l'archive d'un document Office, en texte (`unzip -p`).
const entryOf = (file, entry) => run('unzip', ['-p', file, entry]);
const MIME_FILE = { docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', eml: 'message/rfc822' };

await scenario('H. un modèle enregistré dans son format, sans table ni ligne : Word, Excel, PowerPoint et .eml', async () => {
  const seed = seedOf({ hostMode: 'accept' }) + storedSeed;
  const { page, app, context, consoleLines } = await openHidden({
    plan: [{ tag: 'docx', args: fileCall(11, 'docx', { valeurs: { lieu: 'Rennes', budget: '12000' } }) }, { tag: 'xlsx', args: fileCall(12, 'xlsx') }],
    seed, extensions: ['graphique', 'diapositives'], altReminder: true,
  });
  const docx = await replyOf(page, 'docx');
  const xlsx = await replyOf(page, 'xlsx');
  if (docx.type !== 'reponse') console.log('   console :', consoleLines.slice(0, 8).map(line => line.slice(0, 500)));
  check('le Word d\'un document : un fichier (pas une erreur), sans que l\'appel porte ni table ni lignes', docx.type === 'reponse' && !!docx.file, docx);
  check('la réponse vient bien avant le délai de GFS (120 s pour fabriquer, 90 s pour démarrer)', docx.after > 0 && docx.after < 90000, docx.after);
  check('c\'est un `File` Word (type OOXML) que la vérification de GFS accepte : d\'un octet à 50 Mo, signature d\'archive `PK`', !!docx.file && docx.file.isFile === true && docx.file.type === MIME_FILE.docx && gfsAccepts(docx, 'docx'), docx.file && { type: docx.file.type, size: docx.file.size });
  const docxPath = docx.file ? saved(docx, 'document.docx') : '';
  const wordText = docxPath ? entryOf(docxPath, 'word/document.xml') : '';
  check('le fichier est bien un Word : son archive porte `word/document.xml`, qui dit le texte du document', wordText.includes('Compte rendu') && wordText.includes('Rien qui lise une ligne'), wordText.slice(0, 200));
  check('la valeur que l\'app envoie en texte (`valeurs.lieu` : « Rennes ») entre par la puce, pas son texte sans l\'app', wordText.includes('Rennes') && !wordText.includes('Sur place'), wordText.slice(0, 300));
  check('la réponse nomme le modèle pour l\'app qui demande : `{ app: "publipostage", id: "11", type: "document" }`', !!docx.modele && docx.modele.app === 'publipostage' && docx.modele.id === '11' && docx.modele.type === 'document', docx.modele);
  check('le nom du fichier est celui du modèle, avec sa terminaison', !!docx.file && /\.docx$/.test(docx.file.name), docx.file && docx.file.name);
  check('le second appel, arrivé en même temps, est servi à son tour : l\'Excel d\'une grille, un fichier d\'archive', xlsx.type === 'reponse' && !!xlsx.file && xlsx.file.type === MIME_FILE.xlsx && gfsAccepts(xlsx, 'xlsx'), xlsx);
  const xlsxPath = xlsx.file ? saved(xlsx, 'grille.xlsx') : '';
  const sheetText = xlsxPath ? entryOf(xlsxPath, 'xl/sharedStrings.xml') + entryOf(xlsxPath, 'xl/worksheets/sheet1.xml') : '';
  check('l\'Excel porte les cases de la grille (Poste, Salle, 1200) dans son classeur', ['Poste', 'Salle', '1200'].every(word => sheetText.includes(word)), sheetText.slice(0, 300));
  check('le modèle de l\'Excel est nommé : une grille, son numéro', !!xlsx.modele && xlsx.modele.id === '12' && xlsx.modele.type === 'grille' && !!xlsx.file && /\.xlsx$/.test(xlsx.file.name), xlsx.modele);

  // Les valeurs d'un appel ne restent pas : le même document sans valeur écrit le texte sans l'app. Le kit rend `table` et `lignes` vides : même chose.
  const plain = await call(page, 'plain', fileCall(11, 'docx', { table: '', lignes: [] }));
  const plainText = plain.file ? entryOf(saved(plain, 'document-sans-valeur.docx'), 'word/document.xml') : '';
  check('l\'appel suivant, `table` et `lignes` vides comme le kit les rend, sans valeur : « Sur place », rien de « Rennes »', plain.type === 'reponse' && plainText.includes('Sur place') && !plainText.includes('Rennes'), plain.type === 'reponse' ? plainText.slice(0, 200) : plain);

  const pptx = await call(page, 'pptx', fileCall(13, 'pptx'));
  check('le PowerPoint d\'une présentation (l\'extension « diapositives » allumée) : un fichier d\'archive de son type', pptx.type === 'reponse' && !!pptx.file && pptx.file.type === MIME_FILE.pptx && gfsAccepts(pptx, 'pptx'), pptx);
  const pptxPath = pptx.file ? saved(pptx, 'bilan.pptx') : '';
  const slidesText = pptxPath ? entryOf(pptxPath, 'ppt/slides/slide1.xml') + entryOf(pptxPath, 'ppt/slides/slide2.xml') : '';
  check('le PowerPoint a ses deux diapositives (« Bilan du trimestre » puis « Suite des travaux »)', slidesText.includes('Bilan du trimestre') && slidesText.includes('Suite des travaux'), slidesText.slice(0, 300));
  check('la présentation est nommée comme telle', !!pptx.modele && pptx.modele.id === '13' && pptx.modele.type === 'presentation', pptx.modele);

  const eml = await call(page, 'eml', fileCall(14, 'eml', { nom: 'Courrier du 12' }));
  check('le .eml d\'un email : un fichier de type `message/rfc822` que la vérification de GFS accepte (il commence par un en-tête)', eml.type === 'reponse' && !!eml.file && eml.file.type === MIME_FILE.eml && gfsAccepts(eml, 'eml'), eml.type === 'reponse' ? { type: eml.file.type, head: Buffer.from(eml.file.base64, 'base64').subarray(0, 40).toString('latin1') } : eml);
  const emlText = eml.file ? Buffer.from(eml.file.base64, 'base64').toString('utf8') : '';
  check('le courrier porte son destinataire et son objet, et le texte du modèle', /^To: .*equipe@exemple\.fr/m.test(emlText) && /^Subject:/m.test(emlText) && /Bonjour/.test(emlText), emlText.slice(0, 400));
  check('`nom` donné par l\'app qui demande : la réponse n\'en propose pas', eml.type === 'reponse' && eml.keys.indexOf('nom') === -1, eml.keys);
  check('le courrier est nommé : un email, son numéro', !!eml.modele && eml.modele.id === '14' && eml.modele.type === 'email' && !!eml.file && /\.eml$/.test(eml.file.name), eml.modele);

  // Le rappel des images sans texte alternatif (Réglages > Thème > Accessibilité) est allumé dans cette page : l'export d'un document qui en a une ne pose AUCUNE question dans le cadre caché, la réponse est donnée d'avance.
  const picture = await call(page, 'picture', fileCall(18, 'docx'), 60000);
  const pictureWord = picture.file ? entryOf(saved(picture, 'image-sans-texte.docx'), 'word/document.xml') : '';
  check('le réglage « Accessibilité » est allumé dans le cadre (l\'essai tient son pari)', (await app.evaluate(() => window.__nu.altOn === true && AltReminder.isOn() === true)) === true, await app.evaluate(() => ({ altOn: window.__nu.altOn, isOn: AltReminder.isOn() })));
  check('un document qui a une image sans texte alternatif : le fichier se fabrique, sans question (aucune fenêtre ne s\'est ouverte)', picture.type === 'reponse' && !!picture.file && pictureWord.includes('Une image sans texte alternatif'), picture);

  // Un modèle dont un champ lit une ligne de Grist (le choix du porteur, 11/12, « Champs vides ») : le fichier sort, le champ VIDE, comme « Exporter » sans ligne choisie ; aucune ligne n'est donnée, aucune table n'est écrite.
  const rowDoc = await call(page, 'rowdoc', fileCall(15, 'docx'), 60000);
  const rowWord = rowDoc.file ? entryOf(saved(rowDoc, 'lettre-a-une-ligne.docx'), 'word/document.xml') : '';
  check('un document dont un champ lit une ligne de Grist (une bulle de variable) : le Word sort quand même, son texte écrit, le champ VIDE (ni le nom de la table, ni celui de la colonne)', rowDoc.type === 'reponse' && gfsAccepts(rowDoc, 'docx') && rowWord.includes('Bonjour') && !/Calendrier_Events|Title/.test(rowWord), rowDoc.type === 'reponse' ? rowWord.slice(0, 300) : rowDoc);
  check('ce Word est nommé comme les autres : le modèle 15, un document', rowDoc.type === 'reponse' && !!rowDoc.modele && rowDoc.modele.id === '15' && rowDoc.modele.type === 'document' && /\.docx$/.test(rowDoc.file.name), rowDoc.modele);
  const rowMail = await call(page, 'rowmail', fileCall(16, 'eml'), 60000);
  const rowMailText = rowMail.file ? Buffer.from(rowMail.file.base64, 'base64').toString('utf8') : '';
  if (rowMail.file) saved(rowMail, 'invitation-personnelle.eml');
  check('un email dont l\'objet porte une variable (`#Table.Colonne`) : le .eml sort, que la vérification de GFS accepte ; le destinataire et le texte restent, la variable est VIDE (ni la table ni la colonne dans l\'objet)', rowMail.type === 'reponse' && gfsAccepts(rowMail, 'eml') && /^To: .*equipe@exemple\.fr/m.test(rowMailText) && /^Subject:/m.test(rowMailText) && /Bonjour/.test(rowMailText) && !/Calendrier_Events|Title/.test(rowMailText), rowMail.type === 'reponse' ? rowMailText.slice(0, 500) : rowMail);

  const state = await appState(app);
  check('AUCUNE fenêtre de l\'app, ni boîte du navigateur, à aucun instant (la page est cachée : personne ne la verrait)', state.seen === 0 && state.questions === 0 && state.natives.length === 0, state);
  check('le cadre n\'a reçu aucun focus (GFS ne le montre pas)', state.focus.length === 0, state.focus);
  const log = await actionLog(app);
  check('rien n\'est écrit dans le document : aucune table créée, aucune ligne de modèle ni de liaison, rien chez Calendrier+', dataWrites(log).length === 0 && same(calendrierWrites(log), []), dataWrites(log));
  check('la fenêtre de GFS pour les tables ne s\'est pas ouverte (aucune table à créer)', same(await hostWindows(app), []), await hostWindows(app));
  check('les huit modèles de l\'essai sont toujours seuls dans la table des documents (aucune copie rangée)', (await documentRows(app)).length === STORED.length, await documentRows(app));
  check('rien d\'anormal dans la console de la page (ni erreur, ni avertissement de [GfsFabricate] ou [GfsLink])', consoleLines.every(line => !/\[GfsFabricate\]|\[GfsLink\]/.test(line)), consoleLines.filter(line => /\[GfsFabricate\]|\[GfsLink\]/.test(line)));
  await context.close();
});

await scenario('H2. un modèle qui ne se fabrique pas dans ce format : le code que GFS lit et une phrase en clair', async () => {
  const { page, app, context, consoleLines } = await openHidden({ plan: [{ tag: 'macro', args: fileCall(17, 'docx') }], seed: seedOf({ hostMode: 'accept' }) + storedSeed, extensions: ['graphique', 'diapositives'] });
  const macro = await replyOf(page, 'macro');
  check('un macro-modèle : GFS_ECHEC, la phrase dit que c\'est un macro-modèle', macro.type === 'erreur' && macro.code === 'GFS_ECHEC' && looksLikeSentence(macro.message) && /macro-modèle/.test(macro.message) && macro.message.includes('Dossier assemblé'), macro);
  const wrongFormats = [['une grille en Word', 12, 'docx', '.xlsx'], ['un document en Excel', 11, 'xlsx', '.docx'], ['un email en PowerPoint', 14, 'pptx', '.eml'], ['une présentation en .eml', 13, 'eml', '.pptx']];
  for (const [what, id, format, expected] of wrongFormats) {
    const reply = await call(page, 'wrong-' + what, fileCall(id, format));
    check(`${what} : GFS_ECHEC, la phrase nomme le format demandé (.${format}) et celui du modèle (${expected})`, reply.type === 'erreur' && reply.code === 'GFS_ECHEC' && looksLikeSentence(reply.message) && reply.message.includes('.' + format) && reply.message.includes(expected), reply);
  }
  const unknown = await call(page, 'unknown', fileCall(99999, 'docx'));
  check('un numéro qui n\'est pas dans la table des documents : GFS_INTROUVABLE, une phrase qui le nomme', unknown.type === 'erreur' && unknown.code === 'GFS_INTROUVABLE' && looksLikeSentence(unknown.message) && unknown.message.includes('99999'), unknown);
  const catalogue = await call(page, 'catalogue', fileCall('agenda-linkedin-mois', 'docx'));
  check('le nom d\'un modèle du catalogue n\'est pas un numéro : GFS_INTROUVABLE, rien n\'est rangé dans le document (le Word ne se fabrique que d\'un modèle déjà enregistré)', catalogue.type === 'erreur' && catalogue.code === 'GFS_INTROUVABLE' && looksLikeSentence(catalogue.message) && (await documentRows(app)).length === STORED.length, { catalogue, models: (await documentRows(app)).length });
  const odt = await call(page, 'odt', fileCall(11, 'odt'));
  check('un format que l\'app ne fait pas (odt) : GFS_ECHEC et une phrase en clair', odt.type === 'erreur' && odt.code === 'GFS_ECHEC' && looksLikeSentence(odt.message), odt);
  const pdfNoTable = await call(page, 'pdf-no-table', fileCall(11, 'pdf'));
  check('un PDF sans table ni lignes est toujours refusé (la forme de l\'appel PDF n\'a pas changé)', pdfNoTable.type === 'erreur' && pdfNoTable.code === 'GFS_ECHEC' && looksLikeSentence(pdfNoTable.message), pdfNoTable);
  // Après tous ces refus, un fichier se fabrique encore : rien n'est resté bloqué (le verrou des exports est rendu).
  const after = await call(page, 'after', fileCall(11, 'docx'));
  check('après tous ces refus, le Word d\'un document se fabrique encore (le verrou des exports est rendu à chaque fois)', after.type === 'reponse' && gfsAccepts(after, 'docx'), after);
  const state = await appState(app);
  check('aucune fenêtre, aucun focus, aucune boîte du navigateur pendant tous ces appels', state.seen === 0 && state.focus.length === 0 && state.natives.length === 0, state);
  const log = await actionLog(app);
  check('rien n\'est écrit ni créé par tous ces refus', dataWrites(log).length === 0, dataWrites(log));
  check('aucune erreur dans la console de la page : un refus n\'y laisse qu\'un avertissement de [GfsLink], rien de [GfsFabricate]', consoleLines.every(line => !/^error : |\[GfsFabricate\]/.test(line)), consoleLines.filter(line => /^error : |\[GfsFabricate\]/.test(line)));
  await context.close();
});

// Une présentation sans l'extension « diapositives » : GFS ne l'a pas allumée, le document est dit fermé (comme pour un PNG ou un PDF), la phrase dit pourquoi.
await scenario('H3. présentation sans l\'extension « diapositives » : GFS_ECHEC et la raison', async () => {
  const { page, context } = await openHidden({ plan: [{ tag: 'pptx', args: fileCall(13, 'pptx') }], seed: seedOf({ hostMode: 'accept' }) + storedSeed });
  const closed = await replyOf(page, 'pptx');
  check('sans l\'extension « diapositives », la présentation ne se fabrique pas : GFS_ECHEC, la phrase nomme le modèle et dit pourquoi', closed.type === 'erreur' && closed.code === 'GFS_ECHEC' && looksLikeSentence(closed.message) && closed.message.includes('Bilan en diapositives') && /diapositives|Slides/i.test(closed.message), closed);
  const docx = await call(page, 'docx', fileCall(11, 'docx'));
  check('un document, lui, se fabrique : l\'extension ne concerne que la présentation', docx.type === 'reponse' && gfsAccepts(docx, 'docx'), docx);
  await context.close();
});

// Sans le droit « Export » (Réglages > Accès : la table des droits dit non à cette personne) : rien n'est fabriqué, GFS_ACCES et une phrase qui le dit - dans la langue de la page.
const rightsSeed = `
  stub.setVariables('Droits', { Email: 'Text', Export: 'Bool' });
  stub.setRows('Droits', [{ id: 1, Email: 'lecteur@exemple.fr', Export: false }]);
  stub.setUserEmail('lecteur@exemple.fr');
  stub.state.options = { droitsAcces: { table: 'Droits', emailColumn: 'Email', exportColumn: 'Export' } };
`;
for (const [lang, sentence] of [['fr', /export n’est pas autorisé pour vous/i], ['en', /Export is not allowed for you/]]) {
  await scenario('H4' + (lang === 'fr' ? '' : 'b') + '. sans le droit « Export » (' + lang + ') : GFS_ACCES et une phrase qui le dit', async () => {
    const { page, app, context } = await openHidden({ plan: [{ tag: 'docx', args: fileCall(11, 'docx') }], seed: seedOf({ hostMode: 'accept' }) + storedSeed + rightsSeed, lang });
    const denied = await replyOf(page, 'docx');
    check('la personne n\'a pas le droit d\'exporter : GFS_ACCES, une phrase en clair dans la langue de la page, aucun fichier', denied.type === 'erreur' && denied.code === 'GFS_ACCES' && looksLikeSentence(denied.message) && sentence.test(denied.message) && !denied.file, denied);
    for (const [tag, id, format] of [['xlsx', 12, 'xlsx'], ['eml', 14, 'eml']]) {
      const other = await call(page, tag, fileCall(id, format));
      check(`le ${format} est refusé de même : GFS_ACCES`, other.type === 'erreur' && other.code === 'GFS_ACCES' && looksLikeSentence(other.message), other);
    }
    // Le PNG et le PDF qu'une autre app demande (Calendrier+) sortent de l'app comme les quatre autres : le même refus, la même phrase, AVANT toute lecture (consigne GFS 133, point 5).
    for (const format of ['png', 'pdf']) {
      const other = await call(page, 'month-' + format, monthCall({ format }));
      check(`le ${format.toUpperCase()} demandé par une autre app est refusé de même : GFS_ACCES, la même phrase, aucun fichier`, other.type === 'erreur' && other.code === 'GFS_ACCES' && looksLikeSentence(other.message) && sentence.test(other.message) && !other.file, other);
    }
    const log = await actionLog(app);
    check('ces refus n\'écrivent rien dans le document : aucune copie du modèle du catalogue rangée, aucune table ni ligne créée', dataWrites(log).length === 0 && (await documentRows(app)).length === STORED.length, { writes: dataWrites(log), models: (await documentRows(app)).length, stored: STORED.length });
    const state = await appState(app);
    check('aucune fenêtre, aucun focus, aucune boîte du navigateur', state.seen === 0 && state.focus.length === 0 && state.natives.length === 0, state);
    await context.close();
  });
}

await t.finish();
