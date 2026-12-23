// Réglages : chaque section tient en une ligne, un clic l'ouvre (audit d'interface du 23/12, n° 7, validé par le porteur ; css/settings-fold.css).
// Avant, la fenêtre faisait 37 écrans à faire défiler dans un panneau de 700 x 400 (l'onglet Thème 8,6, Raccourcis 13,2) : il fallait tout parcourir pour trouver un réglage. Aucun réglage ne part :
// une section repliée garde tout son contenu dans la page, seulement caché.
//
// Deux formes de section :
//  - `<section data-settings-fold>` (index.html) : son premier titre (`.settings-section-title`) devient la ligne, le reste de la section est son contenu ;
//  - un groupe de touches de l'onglet Raccourcis (`h5.settings-keys-group` suivi de sa liste, js/shortcuts-panel.js).
// Le titre lui-même est le bouton (role="button", aria-expanded) : plusieurs titres sont réécrits par leur script (`textContent`, la langue, « Email lié à ce document » / « Documents liés à cet
// email »), un bouton posé dedans n'y survivrait pas. Une section ouverte le reste jusqu'au rechargement de la page : on retrouve la fenêtre comme on l'a laissée.
//
// `SettingsFold.reveal(el)` ouvre la section qui contient `el` : tout raccourci qui mène à un réglage (le bouton de l'e-mail lié, « Joindre à la ligne », la touche qui ouvre la liste des touches,
// l'aide des e-mails) l'appelle, pour ne jamais arriver devant une ligne fermée.
const SettingsFold = (() => {
  const TITLE = 'settings-fold-title';
  const SECTION = 'settings-fold';
  const FOLDED = 'settings-folded';
  const KEY_GROUP = 'settings-keys-group';

  function titleOf(section) { return section.querySelector(':scope > .settings-section-title'); }
  function sectionOf(title) {
    const section = title.parentElement;
    return section && section.hasAttribute('data-settings-fold') && titleOf(section) === title ? section : null;
  }
  function isOpen(title) { return title.getAttribute('aria-expanded') === 'true'; }
  function set(title, open) {
    title.setAttribute('aria-expanded', open ? 'true' : 'false');
    const section = sectionOf(title);
    if (section) section.classList.toggle(FOLDED, !open);
  }
  function arm(title) {
    if (title.classList.contains(TITLE)) return;
    title.classList.add(TITLE);
    title.setAttribute('role', 'button');
    title.tabIndex = 0;
    set(title, false);
  }
  // Arme les sections de `root` (la fenêtre, ou une liste qui vient d'être reconstruite) ; une section déjà armée garde son état.
  function refresh(root) {
    const scope = root || document;
    scope.querySelectorAll('[data-settings-fold]').forEach(section => {
      const title = titleOf(section);
      if (!title) return;
      section.classList.add(SECTION);
      arm(title);
    });
    scope.querySelectorAll('h5.' + KEY_GROUP).forEach(arm);
  }
  function titleFor(el) {
    if (!el || !el.closest) return null;
    const rows = el.closest('.settings-keys-rows');
    if (rows && rows.previousElementSibling && rows.previousElementSibling.classList.contains(TITLE)) return rows.previousElementSibling;
    const section = el.closest('[data-settings-fold]');
    return section ? titleOf(section) : null;
  }
  function reveal(el) {
    const title = titleFor(el);
    if (title && title.classList.contains(TITLE)) set(title, true);
  }
  function wire(modal) {
    if (!modal) return;
    refresh(modal);
    modal.addEventListener('click', (event) => {
      const title = event.target && event.target.closest ? event.target.closest('.' + TITLE) : null;
      if (title && modal.contains(title)) set(title, !isOpen(title));
    });
    // Entrée ou Espace sur la ligne qui a le focus, comme sur tout bouton ; Espace ne fait pas défiler le contenu.
    modal.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const title = event.target;
      if (!title || !title.classList || !title.classList.contains(TITLE)) return;
      event.preventDefault();
      set(title, !isOpen(title));
    });
  }

  return { wire, refresh, reveal };
})();
