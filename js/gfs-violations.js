// Le relais des appels bloqués vers GFS (consigne GFS 084, contrats de GFS 5.4 point 14, guide des apps règle S8). Quand la politique de contenu de cette page bloque un appel (une bibliothèque piratée qui tente d'envoyer des données
// ailleurs, par exemple), le navigateur lève l'événement `securitypolicyviolation` dans ce cadre, et dans ce cadre seulement : GFS ne voit un cadre d'app que de l'extérieur. `createViolations` du kit (kit/js/violations-pose.js, par la
// carte d'importation de index.html) l'écoute et le dit à GFS par `GfsLink.tell('securite', …)` (js/gfs-link.js) : `{ quoi: 'relais', kit }` une fois, au démarrage, puis `{ quoi: 'bloque', directive, cible, source, disposition, fois }` à
// chaque appel bloqué que le relais n'a pas déjà dit (la même violation ne repart qu'à la 10e, la 100e et la 1000e fois ; au plus 50 violations différentes et 200 messages par page). **Seul le nom d'hôte part** : jamais l'adresse entière,
// son chemin, ses paramètres ni un fragment, c'est-à-dire, dans une compromission, jamais ce que le code piraté cherchait à envoyer. GFS l'affiche dans « Réglages › Dépendances › Sécurité » et avertit la personne.
// **Cela informe, cela ne protège pas** : la protection est la politique de contenu de la page (la balise <meta> de index.html), que ce fichier ne change pas et ne lit pas ; un code piraté peut taire le relais ; un appel que la politique
// permet ne lève aucun événement. L'app n'a ni bouton ni réglage de plus.
// Il ne prend QUE le module de pose du kit, jamais `kit/js/violations.js` (`Violations.start()`) ni `kit/js/violations-start.js` : ceux-là démarreraient le lien du kit à côté de celui de l'app, et deux liens dans un même cadre numérotent
// chacun leurs appels depuis 1 et se prendraient les réponses (comme pour l'ambiance, js/gfs-ambiance.js, et les correcteurs, js/gfs-correcteurs.js). Le lien donné à `createViolations` est donc `GfsLink` (`hosted`, `tell`).
// Il est le deuxième script de la page, juste après js/gfs-link.js (le premier, qui lui donne `GfsLink`) : une violation qui arrive avant le démarrage n'est pas vue, et le module de pose, petit et de la même origine, se charge pendant que
// les autres scripts se chargent encore, bien avant les modules de l'éditeur que la page demande à sa copie rangée (vendor/editeur/).
//   - Ce que ce relais ne dit PAS à GFS (07/12) : l'appel d'une EXTENSION DU NAVIGATEUR. Une extension de correction (LanguageTool) envoie ses statistiques depuis la page ; la politique les bloque (c'est son rôle) et le navigateur
//     les compte comme des violations de la page, sans dire qui les a faites (dans la console de Firefox elles portent `index.html`, donc « app » pour le kit). GFS en faisait un message
//     « sa politique de sécurité a bloqué un appel (connect-src, analytics.languagetoolplus.com) » alors que le code de l'app n'a rien appelé. Rien d'autre ne les distingue d'un appel de l'app que l'HÔTE : l'app n'en appelle
//     aucun de ces deux domaines (EXTENSION_HOSTS), donc un blocage vers eux n'est pas dit. Ce n'est pas une brèche : l'appel reste bloqué par le navigateur, et ce relais n'a de sens que pour ce que l'APP ferait ; un hôte
//     INCONNU, lui, est toujours dit (c'est le but du relais), y compris `languagetoolplus.com.autre.test` ou `pas-languagetool.org` (la correspondance se fait sur des étiquettes entières).
//   - Hébergée (adresse avec `gfs=`) seulement : seule, rien n'est chargé, rien n'est écouté et rien n'est dit dans la console.
//   - Le module de pose ne se charge pas (le dépôt de l'app sans son kit, un réseau qui le coupe) : le relais ne démarre pas, GFS n'est pas averti et l'app le dit une fois dans la console. La page n'en est pas moins protégée.
//   GfsViolations.ready     résolue (jamais rejetée) quand le relais a démarré, ou qu'il ne démarre pas (seule, module absent) ; l'app n'a pas à l'attendre pour s'afficher
//   GfsViolations.active()  vrai quand le relais écoute (hébergée, module chargé)
const GfsViolations = (function () {
  let running = null;

  // Les domaines des extensions de correction du navigateur, que l'app n'appelle JAMAIS : un blocage vers eux vient de l'extension de la personne, pas de l'app (voir plus haut). Domaines entiers, sans point ni chemin.
  const EXTENSION_HOSTS = ['languagetool.org', 'languagetoolplus.com'];
  const fromExtension = host => typeof host === 'string' && EXTENSION_HOSTS.some(domain => host === domain || host.endsWith('.' + domain));

  // Le lien que le module de pose reçoit : celui de l'app (`GfsLink`), sauf qu'un blocage `bloque` dont la cible est une extension du navigateur n'est pas envoyé. `relais` et les autres appels passent tels quels.
  const link = {
    get hosted() { return GfsLink.hosted; },
    tell: (name, args) => (name === 'securite' && args && args.quoi === 'bloque' && fromExtension(args.cible) ? false : GfsLink.tell(name, args)),
  };

  const active = () => running !== null && running.active();

  // Le module de pose du kit se charge dès que ce fichier s'exécute ; `start()` écoute `securitypolicyviolation` sur la page et dit `relais` à GFS tout de suite.
  const ready = !GfsLink.hosted ? Promise.resolve() : import('kit/violations-pose')
    .then((module) => {
      running = module.createViolations({ link }).start();
    })
    .catch(e => console.warn('[GfsViolations] le relais des appels bloqués ne démarre pas : GFS ne sera pas averti', e))
    .then(() => undefined);

  return { ready, active };
})();
