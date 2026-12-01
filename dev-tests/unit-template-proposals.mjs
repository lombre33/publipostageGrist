#!/usr/bin/env node
// Tests purs (sans navigateur) de la colonne `Proposals` de la table des modèles : js/templates.js (Templates.save, proposalCount, snapshotRow / restoreRow) et js/schema-columns.js - cf. dev-tests/unit-harness.mjs.
// Consigne 113 de Grist Factory Suite (01/12) : « une colonne entière `Proposals`, créée par ton app comme tes autres colonnes (jamais écrite avant d'exister : une seule colonne absente annule tout le lot) : le nombre de
// propositions de modification en attente du modèle. Tu l'écris dans le même enregistrement que `DateModif` et `ModifiePar`, et à chaque « Accepter » ou « Refuser ». Une colonne absente ne casse rien. » GFS la LIT pour annoncer
// « une proposition de plus » dans sa cloche et n'écrit jamais la table. Ici, sur un faux document qui journalise ses écritures (et refuse, comme Grist, toute valeur dans une colonne qu'il n'a pas), les attendus :
//  1) lire ne crée rien : un document sans colonne `Proposals` s'ouvre sans une écriture ;
//  2) le premier enregistrement crée la colonne (une fois, de type entier) AVANT d'y écrire, puis écrit la ligne EN UN SEUL UpdateRecord : le texte, la date, l'auteur, le suivi ET `Proposals` ;
//  3) le nombre écrit est celui que le volet « Modifications » compte (une colonne ajoutée à un tableau porte un identifiant par case et n'est qu'une proposition) ; à défaut, le nombre d'identifiants du suivi ;
//  4) il redescend quand on accepte ou refuse : l'enregistrement suivant écrit le nouveau nombre (jusqu'à 0) et ne recrée pas la colonne ;
//  5) un modèle neuf (AddRecord), un macro-modèle (ni suivi ni document) et un modèle sans suivi écrivent 0 ;
//  6) une personne qui n'a pas le droit d'ajouter une colonne enregistre quand même, sans elle, et l'app n'essaie pas de nouveau tout de suite (le même garde-fou que « Modifié par » et « Attachments ») ;
//  7) supprimer puis rétablir un modèle lui rend son nombre ; 8) un document aux noms d'avant reçoit la colonne sous le nom `Proposals` (js/schema-columns.js : née en anglais, son nom d'avant est le même) ;
//  9) ce widget ne relit jamais la colonne : elle n'entre pas dans le modèle lu (cache) et ne change rien à ce que loadAll rend.
// Lancer : node dev-tests/unit-template-proposals.mjs
import { createContext, loadScript, evalIn, check, summarizeAndExit, metadataOf } from './unit-harness.mjs';

const MODELES = {
  Nom: 'Text', Contenu: 'Text', NomFichierPDF: 'Text', DateModif: 'DateTime', HeaderFooter: 'Text', EstParDefaut: 'Bool', Margins: 'Text',
  TypeModele: 'Text', Destinataires: 'Text', Cc: 'Text', Cci: 'Text', Objet: 'Text', PJ: 'Text', SuiviModifications: 'Text', ModifiePar: 'Text',
};

class Doc {
  constructor({ withProposals = false } = {}) {
    this.cols = Object.keys(MODELES).concat(withProposals ? ['Proposals'] : []);
    this.rows = [];
    this.nextId = 1;
    this.actions = [];
    this.failWrites = null; // (action) => Error | null
  }

  addRow(row) { const full = Object.assign({ id: this.nextId++ }, row); this.rows.push(full); return full.id; }
  row(id) { return this.rows.find((r) => r.id === id); }
  listTables() { return Promise.resolve(['Publipostage_Modeles']); }

  async fetchTable(table) {
    const meta = metadataOf(table, { Publipostage_Modeles: this.cols });
    if (meta) return meta;
    if (table !== 'Publipostage_Modeles') throw new Error('Invalid table ' + table);
    const out = { id: this.rows.map((r) => r.id) };
    this.cols.forEach((c) => { out[c] = this.rows.map((r) => (r[c] === undefined ? null : r[c])); });
    return JSON.parse(JSON.stringify(out));
  }

  async applyUserActions(actions) {
    const retValues = [];
    for (const action of actions) {
      const failure = this.failWrites && this.failWrites(action);
      if (failure) throw failure;
      this.actions.push(action);
      const [type, , a2, a3] = action;
      if (type === 'AddTable') throw new Error('AddTable : le test n\'attend aucune table de plus');
      if (type === 'AddVisibleColumn') {
        if (this.cols.includes(a2)) throw new Error('colonne déjà présente ' + a2);
        this.cols.push(a2);
        this.types = Object.assign(this.types || {}, { [a2]: a3 && a3.type });
        retValues.push({ colId: a2 });
      } else if (type === 'AddRecord') {
        const unknown = Object.keys(a3).filter((c) => !this.cols.includes(c));
        if (unknown.length) throw new Error('AddRecord sur une colonne inconnue : ' + unknown.join(','));
        retValues.push(this.addRow(a3));
      } else if (type === 'UpdateRecord') {
        const unknown = Object.keys(a3).filter((c) => !this.cols.includes(c));
        if (unknown.length) throw new Error('UpdateRecord sur une colonne inconnue : ' + unknown.join(','));
        Object.assign(this.row(a2), a3);
        retValues.push(null);
      } else if (type === 'RemoveRecord') {
        this.rows = this.rows.filter((r) => r.id !== a2);
        retValues.push(null);
      } else {
        throw new Error('Doc : action non supportée ' + type);
      }
    }
    return { retValues };
  }

  count(type) { return this.actions.filter((a) => a[0] === type).length; }
  updates() { return this.actions.filter((a) => a[0] === 'UpdateRecord'); }
}

function fresh(doc, extra) {
  const warnings = [];
  const ctx = createContext(Object.assign({
    grist: { docApi: doc, ready() {}, onRecord() {}, onOptions() {}, async getOptions() { return null; } },
    HtmlSanitize: { clean: (html) => html },
    console: { log() {}, warn(...a) { warnings.push(a.join(' ')); }, error(...a) { warnings.push(a.join(' ')); } },
  }, extra));
  ['js/schema-columns.js', 'js/grist-api.js', 'js/templates.js'].forEach((s) => loadScript(ctx, s));
  return { ctx, warnings, run: (expr) => evalIn(ctx, expr) };
}

// Le suivi tel que l'éditeur l'enregistre : un identifiant par modification, sa personne et sa date.
const SUIVI = (n) => JSON.stringify(Object.fromEntries(Array.from({ length: n }, (_, i) => [String(i + 1), { author: 'ada@exemple.fr', createdAt: '2026-12-01T09:00:00.000Z' }])));
const save = (id, suivi, proposals, type = 'document') => `Templates.save(${id}, 'Contrat', '<p>texte</p>', '', null, null, '${type}', null, ${suivi}, null, null, ${proposals})`;

async function main() {
  // 1. Lire ne crée rien.
  {
    const doc = new Doc();
    doc.addRow({ Nom: 'Contrat', Contenu: '<p>a</p>', TypeModele: 'document' });
    const { run } = fresh(doc);
    const list = await run('Templates.loadAll()');
    check('loadAll : un modèle lu, sans aucune écriture', list.length === 1 && doc.actions.length === 0, doc.actions.map((a) => a[0]).join());
    check('ce widget ne relit pas la colonne : le modèle lu n\'a aucun champ « proposals »', !('proposals' in list[0]) && !('Proposals' in list[0]), Object.keys(list[0]).join());
  }

  // 2. Le premier enregistrement crée la colonne, avant d'y écrire, puis écrit tout en un seul UpdateRecord.
  {
    const doc = new Doc();
    const id = doc.addRow({ Nom: 'Contrat', Contenu: '<p>a</p>', TypeModele: 'document', DateModif: 1700000000, ModifiePar: 'Zoé' });
    const { run } = fresh(doc);
    await run('Templates.loadAll()');
    await run(save(id, SUIVI(2), 2));
    check('la colonne Proposals est créée, une fois, de type entier', doc.count('AddVisibleColumn') >= 1 && doc.actions.filter((a) => a[0] === 'AddVisibleColumn' && a[2] === 'Proposals').length === 1
      && doc.types && doc.types.Proposals === 'Int', JSON.stringify(doc.actions.filter((a) => a[0] === 'AddVisibleColumn')));
    const added = doc.actions.findIndex((a) => a[0] === 'AddVisibleColumn' && a[2] === 'Proposals');
    const written = doc.actions.findIndex((a) => a[0] === 'UpdateRecord' && a[2] === id && 'Proposals' in a[3]);
    check('elle existe AVANT qu\'on y écrive (jamais écrite avant d\'exister)', added !== -1 && written !== -1 && added < written, added + ' < ' + written);
    const updates = doc.updates().filter((a) => a[2] === id);
    check('UN SEUL UpdateRecord pour la ligne du modèle', updates.length === 1, updates.length);
    const columns = Object.keys(updates[0][3]);
    check('il porte le texte, la date, l\'auteur, le suivi ET Proposals : le même enregistrement', ['Contenu', 'DateModif', 'ModifiePar', 'SuiviModifications', 'Proposals'].every((c) => columns.includes(c)), columns.join());
    check('Proposals vaut le nombre donné (2)', doc.row(id).Proposals === 2, doc.row(id).Proposals);
    check('c\'est un entier, pas un texte', Number.isInteger(doc.row(id).Proposals), typeof doc.row(id).Proposals);
  }

  // 3. Le nombre : celui du volet « Modifications », à défaut le nombre d'identifiants du suivi.
  {
    const doc = new Doc({ withProposals: true });
    const id = doc.addRow({ Nom: 'Contrat', Contenu: '<p>a</p>', TypeModele: 'document' });
    const { run } = fresh(doc);
    await run('Templates.loadAll()');
    // Une colonne ajoutée à un tableau de deux lignes : DEUX identifiants dans le suivi, UNE proposition dans le volet.
    await run(save(id, SUIVI(2), 1));
    check('deux identifiants, une proposition comptée par le volet : 1', doc.row(id).Proposals === 1, doc.row(id).Proposals);
    await run(save(id, SUIVI(3), 'null'));
    check('sans nombre compté (une version restaurée) : le nombre d\'identifiants du suivi (3)', doc.row(id).Proposals === 3, doc.row(id).Proposals);
    check('proposalCount : le nombre compté gagne', run('Templates.proposalCount(5, { a: 1 })') === 5);
    check('proposalCount : à défaut les identifiants du suivi', run('Templates.proposalCount(null, { a: 1, b: 2 })') === 2 && run('Templates.proposalCount(undefined, { a: 1 })') === 1);
    check('proposalCount : un nombre compté invalide (négatif, décimal, texte) est ignoré', run('Templates.proposalCount(-1, { a: 1 })') === 1 && run('Templates.proposalCount(1.5, { a: 1, b: 2 })') === 2 && run('Templates.proposalCount("3", { a: 1 })') === 1);
    check('proposalCount : rien du tout vaut 0', run('Templates.proposalCount(null, null)') === 0 && run('Templates.proposalCount(undefined, undefined)') === 0 && run('Templates.proposalCount(0, { a: 1 })') === 0);
  }

  // 4. Accepter ou refuser : l'enregistrement suivant écrit le nouveau nombre, sans recréer la colonne.
  {
    const doc = new Doc();
    const id = doc.addRow({ Nom: 'Contrat', Contenu: '<p>a</p>', TypeModele: 'document' });
    const { run } = fresh(doc);
    await run('Templates.loadAll()');
    await run(save(id, SUIVI(2), 2));
    await run(save(id, SUIVI(1), 1));
    check('une proposition acceptée : le nombre redescend à 1', doc.row(id).Proposals === 1, doc.row(id).Proposals);
    await run(save(id, '{}', 0));
    check('l\'autre refusée : 0', doc.row(id).Proposals === 0, doc.row(id).Proposals);
    await run(save(id, SUIVI(1), 1));
    check('une nouvelle proposition : il remonte', doc.row(id).Proposals === 1, doc.row(id).Proposals);
    check('la colonne n\'est créée qu\'une fois', doc.actions.filter((a) => a[0] === 'AddVisibleColumn' && a[2] === 'Proposals').length === 1);
    check('chaque enregistrement est UN UpdateRecord avec Proposals', doc.updates().filter((a) => a[2] === id).length === 4 && doc.updates().every((a) => 'Proposals' in a[3]), doc.updates().length);
  }

  // 5. Un modèle neuf, un macro-modèle, un modèle sans suivi : 0.
  {
    const doc = new Doc();
    const { run } = fresh(doc);
    await run('Templates.loadAll()');
    const created = await run(`Templates.save(null, 'Neuf', '<p>x</p>', '', null, null, 'document', null, ${SUIVI(2)}, null, null, 2)`);
    check('un modèle neuf (AddRecord) écrit le nombre compté', doc.row(created.id).Proposals === 2 && doc.count('AddRecord') === 1, doc.row(created.id).Proposals);
    const macro = await run(`Templates.save(null, 'Macro', '{"slots":[]}', '', null, null, 'macro', null)`);
    check('un macro-modèle (ni suivi ni document) écrit 0', doc.row(macro.id).Proposals === 0, doc.row(macro.id).Proposals);
    const plain = await run(`Templates.save(null, 'Simple', '<p>y</p>', '', null, null, 'document', null, {}, null, null, 0)`);
    check('un modèle sans suivi écrit 0', doc.row(plain.id).Proposals === 0, doc.row(plain.id).Proposals);
    check('la colonne n\'est créée qu\'une fois pour les trois', doc.actions.filter((a) => a[0] === 'AddVisibleColumn' && a[2] === 'Proposals').length === 1);
  }

  // 6. Pas le droit d'ajouter une colonne : on enregistre quand même, sans elle, et on n'insiste pas.
  {
    const doc = new Doc();
    const id = doc.addRow({ Nom: 'Contrat', Contenu: '<p>a</p>', TypeModele: 'document' });
    let attempts = 0;
    doc.failWrites = (action) => { if (action[0] === 'AddVisibleColumn' && action[2] === 'Proposals') { attempts++; return new Error('Blocked by access rules : ce compte ne peut pas modifier la structure du document'); } return null; };
    const { run } = fresh(doc);
    await run('Templates.loadAll()');
    await run(save(id, SUIVI(2), 2));
    const row = doc.row(id);
    check('l\'enregistrement réussit sans la colonne : le texte est écrit', row.Contenu === '<p>texte</p>' && doc.cols.indexOf('Proposals') === -1, JSON.stringify(row));
    check('aucune valeur n\'est écrite dans une colonne absente', doc.updates().every((a) => !('Proposals' in a[3])) && doc.updates().length === 1, JSON.stringify(doc.updates()));
    check('l\'ajout de la colonne a été essayé une fois', attempts === 1, attempts);
    await run(save(id, SUIVI(1), 1));
    check('l\'enregistrement suivant ne redemande pas la colonne tout de suite', attempts === 1 && doc.updates().length === 2, attempts);
  }

  // 7. Supprimer puis rétablir un modèle lui rend son nombre.
  {
    const doc = new Doc();
    const id = doc.addRow({ Nom: 'Contrat', Contenu: '<p>a</p>', TypeModele: 'document' });
    const { run } = fresh(doc);
    await run('Templates.loadAll()');
    await run(save(id, SUIVI(2), 2));
    const kept = await run(`Templates.snapshotRow(${id})`);
    check('le cliché d\'un modèle porte son nombre de propositions', !!kept && kept.values.Proposals === 2, JSON.stringify(kept && kept.values));
    doc.rows = [];
    await run('Templates.loadAll()');
    await run(`Templates.restoreRow(${JSON.stringify(kept)})`);
    check('rétabli, le modèle retrouve son nombre dans la table', doc.rows.length === 1 && doc.rows[0].Proposals === 2, JSON.stringify(doc.rows.map((r) => r.Proposals)));
  }

  // 8. Aux noms d'avant comme aux noms du widget, la colonne s'appelle Proposals.
  {
    const doc = new Doc();
    const id = doc.addRow({ Nom: 'Contrat', Contenu: '<p>a</p>', TypeModele: 'document' });
    const { run } = fresh(doc);
    await run('Templates.loadAll()');
    await run(save(id, SUIVI(1), 1));
    check('document aux noms d\'avant : la colonne s\'appelle Proposals', doc.cols.includes('Proposals') && doc.row(id).Proposals === 1);
    check('le journal ne nomme que Proposals (jamais un nom français)', doc.actions.filter((a) => a[0] === 'AddVisibleColumn').every((a) => a[2] === 'Proposals'), JSON.stringify(doc.actions.filter((a) => a[0] === 'AddVisibleColumn')));
  }

  summarizeAndExit();
}

main().catch((e) => { console.error(e); process.exit(1); });
