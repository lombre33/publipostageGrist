// Vue « épinglés + arbre de dossiers » du sélecteur de modèles, à partir des modèles (Templates.getCached()) et des préférences de la personne
// (TemplatePreferences.getCached()).
// Fonction pure, sans DOM ni Grist (dev-tests/unit-template-organizer.mjs) ; rendu : planning/feature-rangement-tri-modeles.md §7.1.
// `typeModele` (document, email, macro) traverse la vue sans interprétation : il ne sert qu'au rendu (icône, libellé). Le module ne lit jamais
// Contenu.
const TemplateOrganizer = (function () {
  // " Factures / / 2024 " -> ["Factures", "2024"]. Mêmes règles que TemplatePreferences.normalizeFolderPath, recopiées pour rester utilisable seul
  // (tests isolés) : les deux évoluent ensemble.
  function splitPath(path) {
    return path ? String(path).split('/').map((s) => s.trim()).filter(Boolean) : [];
  }

  // Nom peut être null ou d'un type non textuel (colonne Nom pas en Texte) : String(x ?? '') évite un plantage de localeCompare, qui casserait tout
  // le rendu de l'arbre.
  function byName(a, b) { return String(a.nom ?? '').localeCompare(String(b.nom ?? ''), 'fr'); }

  // { pinned: [{id, nom, dossier}], tree: [noeud, ...] } ; noeud = { type: 'dossier', nom, chemin, enfants } ou { type: 'modele', id, nom }.
  // À chaque niveau : dossiers d'abord, puis modèles, par ordre alphabétique dans chaque groupe.
  // `folders` (facultatif) : les chemins des dossiers qui existent (TemplatePreferences.listFolders) ; un dossier qui n'a que sa ligne d'état, sans modèle dedans,
  // figure dans l'arbre comme un dossier vide - un dossier existe tant qu'une ligne le nomme, celle d'un modèle ou celle d'un état.
  function buildView(templates, preferences, folders) {
    preferences = preferences || {};
    templates = templates || [];

    const pinned = templates
      .filter((t) => preferences[t.id] && preferences[t.id].epingle)
      .map((t) => ({ id: t.id, nom: t.nom, typeModele: t.typeModele || 'document', dossier: (preferences[t.id] && preferences[t.id].dossier) || null }))
      .sort(byName);

    // Object.create(null) : un dossier nommé « constructor » ou « __proto__ » ne doit pas retrouver une propriété héritée d'Object.prototype (même
    // piège que byName).
    const root = { enfants: Object.create(null), modeles: [] };
    function folderNode(segments) {
      let node = root;
      const acc = [];
      segments.forEach((seg) => {
        acc.push(seg);
        if (!node.enfants[seg]) node.enfants[seg] = { nom: seg, chemin: acc.join('/'), enfants: Object.create(null), modeles: [] };
        node = node.enfants[seg];
      });
      return node;
    }
    templates.forEach((t) => {
      const dossier = (preferences[t.id] && preferences[t.id].dossier) || null;
      folderNode(splitPath(dossier)).modeles.push({ id: t.id, nom: t.nom, typeModele: t.typeModele || 'document' });
    });
    (folders || []).forEach((path) => { const segments = splitPath(path); if (segments.length) folderNode(segments); });

    function toSortedList(node) {
      const dossiers = Object.keys(node.enfants)
        .sort((a, b) => a.localeCompare(b, 'fr'))
        .map((key) => {
          const child = node.enfants[key];
          return { type: 'dossier', nom: child.nom, chemin: child.chemin, enfants: toSortedList(child) };
        });
      const modeles = node.modeles.slice().sort(byName).map((m) => ({ type: 'modele', id: m.id, nom: m.nom, typeModele: m.typeModele }));
      return dossiers.concat(modeles);
    }

    return { pinned, tree: toSortedList(root) };
  }

  // Le dossier `path` (chemin normalisé) dans l'arbre de buildView, ou null. Un dossier sans modèle ni sous-dossier a une liste `enfants` vide : c'est un dossier vide, celui
  // que « Organiser mes modèles » peut supprimer.
  function findFolder(tree, path) {
    for (const node of tree || []) {
      if (node.type !== 'dossier') continue;
      if (node.chemin === path) return node;
      const found = findFolder(node.enfants, path);
      if (found) return found;
    }
    return null;
  }

  // Les nœuds qu'un dossier contient, dossiers d'abord puis modèles (l'ordre de buildView) : ceux de la racine pour `path` vide, une liste vide pour un chemin que l'arbre ne montre pas.
  function childrenOf(tree, path) {
    if (!path) return tree || [];
    const folder = findFolder(tree, path);
    return folder ? folder.enfants : [];
  }

  // Le nombre de modèles que ces nœuds portent, sous-dossiers compris (un dossier vide en compte zéro).
  function countModels(nodes) {
    return (nodes || []).reduce((total, node) => total + (node.type === 'modele' ? 1 : countModels(node.enfants)), 0);
  }

  // Tous les modèles de l'arbre à plat, chacun avec le chemin de son dossier ('' à la racine) : { id, nom, typeModele, dossier }. Les résultats d'une recherche et la vue « Favoris » de la fenêtre « Organiser »
  // les listent ainsi, sans dossiers.
  function flatModels(tree, folder) {
    const out = [];
    (tree || []).forEach((node) => {
      if (node.type === 'modele') out.push({ id: node.id, nom: node.nom, typeModele: node.typeModele, dossier: folder || '' });
      else out.push(...flatModels(node.enfants, node.chemin));
    });
    return out;
  }

  // Le fil d'Ariane d'un chemin : « A/B/C » donne [{ nom: 'A', chemin: 'A' }, { nom: 'B', chemin: 'A/B' }, { nom: 'C', chemin: 'A/B/C' }] ; chemin vide, liste vide.
  function crumbParts(path) {
    const parts = [];
    splitPath(path).forEach((segment) => {
      parts.push({ nom: segment, chemin: parts.length ? parts[parts.length - 1].chemin + '/' + segment : segment });
    });
    return parts;
  }

  return { buildView, splitPath, findFolder, childrenOf, countModels, flatModels, crumbParts };
})();
