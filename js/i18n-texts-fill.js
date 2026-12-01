// Textes de l'interface, français et anglais côte à côte : les champs à remplir dans la Lecture (extension « Champs à remplir », js/fill-entry.js et extensions/champs-a-remplir/) : le bouton de la barre d'une
// bulle, sa fenêtre, le champ dans la Lecture, la bande « 5 sur 8 » et les raisons d'une colonne qui ne se remplit pas.
// Chargé AVANT js/i18n.js, qui assemble tous les js/i18n-texts-*.js. Un texte neuf va dans le fichier de son domaine, en français et en anglais dans le même lot, et le `?v=` de ce fichier monte dans index.html et nouveautes.html ;
// une clé n'existe que dans un seul fichier (l'essai « aucune clé déclarée deux fois » lit les fichiers ensemble).
const I18nTextsFill = {
  'extension.fill.name': { fr: 'Champs à remplir', en: 'Fill-in fields' },
  // --- La barre d'une bulle et sa fenêtre ---
  'fill.toolbar.title': { fr: 'Champ à remplir dans la Lecture', en: 'Field to fill in Read mode' },
  'fill.window.title': { fr: 'Champ à remplir', en: 'Fill-in field' },
  'fill.window.intro': { fr: 'La personne qui lit le document remplit cette valeur dans la Lecture : elle s’écrit dans la colonne « {column} » de la ligne sélectionnée.', en: 'The person reading the document fills in this value in Read mode: it is written to the “{column}” column of the selected row.' },
  'fill.window.enable': { fr: 'À remplir dans la Lecture', en: 'To fill in Read mode' },
  'fill.window.hint': { fr: 'Texte d’aide du champ vide', en: 'Help text of the empty field' },
  'fill.window.hintPlaceholder': { fr: 'ex. 3e étage, bureau 312', en: 'e.g. 3rd floor, room 312' },
  'fill.window.hintNote': { fr: 'Laissé vide : « À remplir ».', en: 'Left empty: “To fill in”.' },
  'fill.window.cantNow': { fr: 'Cette colonne ne peut plus être remplie : {reason}', en: 'This column can no longer be filled in: {reason}' },
  // --- Pourquoi une bulle ne peut pas être un champ (info-bulle du bouton grisé, et du champ verrouillé dans la Lecture) ---
  'fill.why.loop': { fr: 'Une variable répétée en boucle ne se remplit pas.', en: 'A variable repeated in a loop cannot be filled in.' },
  'fill.why.otherTable': { fr: 'Seule une colonne de la table de la page se remplit.', en: 'Only a column of the page’s table can be filled in.' },
  'fill.why.path': { fr: 'Un chemin de références ne se remplit pas : seule une colonne de la table elle-même.', en: 'A reference path cannot be filled in: only a column of the table itself.' },
  'fill.why.missing': { fr: 'Cette colonne n’existe plus dans Grist.', en: 'This column no longer exists in Grist.' },
  'fill.why.formula': { fr: 'Cette colonne est calculée par une formule : Grist la remplit, pas une personne.', en: 'This column is computed by a formula: Grist fills it, not a person.' },
  'fill.why.type': { fr: 'Ce type de colonne ne se remplit pas encore depuis la Lecture.', en: 'This column type cannot be filled in from Read mode yet.' },
  'fill.why.readOnly': { fr: 'Document en lecture seule : rien ne s’enregistre.', en: 'Read-only document: nothing is saved.' },
  // --- Le champ dans la Lecture ---
  'fill.field.empty': { fr: 'À remplir', en: 'To fill in' },
  'fill.field.aria': { fr: 'Champ à remplir : {name}, {value}', en: 'Fill-in field: {name}, {value}' },
  'fill.field.valueEmpty': { fr: 'vide', en: 'empty' },
  'fill.field.locked': { fr: 'Champ verrouillé : {reason}', en: 'Locked field: {reason}' },
  // --- La bande du haut ---
  'fill.bar.progress': { fr: 'Champs à remplir : {done} sur {total}', en: 'Fields to fill in: {done} of {total}' },
  'fill.bar.saving': { fr: 'Enregistrement…', en: 'Saving…' },
  'fill.bar.saved': { fr: 'Enregistré à {time}', en: 'Saved at {time}' },
  'fill.bar.failed': { fr: 'Non enregistré : Grist a refusé l’écriture.', en: 'Not saved: Grist refused the write.' },
  // --- La saisie d'un champ ---
  'fill.edit.ok': { fr: 'Valider', en: 'Done' },
  'fill.edit.cancel': { fr: 'Annuler', en: 'Cancel' },
  'fill.edit.clear': { fr: 'Vider', en: 'Clear' },
  'fill.edit.none': { fr: '— Aucun —', en: '— None —' },
  'fill.edit.badNumber': { fr: 'Un nombre est attendu (ex. 12,5).', en: 'A number is expected (e.g. 12.5).' },
  'fill.edit.badDate': { fr: 'Cette date n’est pas lisible.', en: 'This date cannot be read.' },
  'fill.edit.badInteger': { fr: 'Un nombre entier est attendu.', en: 'A whole number is expected.' },
  'fill.edit.changed': { fr: 'Cette valeur a changé dans Grist pendant que vous écriviez : « {value} ». Votre texte la remplacera.', en: 'This value changed in Grist while you were typing: “{value}”. Your text will replace it.' },
  'fill.edit.keepTheirs': { fr: 'Garder celle de Grist', en: 'Keep the one from Grist' },
};
