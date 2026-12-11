// Export « lien mailto » du mode Email : écrit en texte brut le contenu déjà résolu d'un modèle (mêmes bulles #Variable que le mode Lecture) et
// assemble l'URL `mailto:` (à, cc, cci, objet, corps). js/main.js l'ouvre dans le logiciel de messagerie (onCreateEmail) et en mesure la longueur
// pour la jauge de la barre (updateEmailLengthGauge). Conception : planning/feature-email-mode.md.
// Contraintes du protocole `mailto:` (des limites du protocole, pas de l'implémentation) :
//   1) Le corps (`body=`) est toujours lu en texte brut par le client de messagerie (Outlook, Gmail, Apple Mail, Thunderbird...) : rien ne dit « ceci
//      est du HTML », des balises littérales (« <b>gras</b> ») s'afficheraient telles quelles. Aucune mise en forme (gras, italique, souligné, barré,
//      couleur, surlignage, police, taille, alignement) ne survit donc dans le corps. Seuls l'exposant et l'indice passent, en caractères Unicode
//      (« m³ », « H₂O », js/script-marks.js:toUnicode) : ce sont des caractères du texte, pas une mise en forme du client.
//   2) La longueur de l'URL est limitée (~2000 caractères, tous champs encodés compris, selon le navigateur et le client ; Outlook bureau est le plus
//      strict), d'où SAFE_URL_LENGTH. Le dépassement est un avertissement (jauge rouge, confirmation avant d'ouvrir le lien - que la personne peut éteindre, getLengthWarning), jamais un blocage.
//   3) Aucune pièce jointe via un lien `mailto:` : le besoin est de préremplir un brouillon (destinataires, objet, corps texte).
//   4) Zimbra, lu dans son code (Zimbra/zm-web-client, branche develop) : il s'inscrit comme gestionnaire de `mailto:` dans le navigateur
//      (`?view=compose&to=<le lien entier>`, js/zimbraMail/core/ZmZimbraMail.js) et lit le lien dans ZmMailApp `_parseComposeUrl` /
//      `_showComposeView` ; le corps n'y passe que comme texte. En rédaction HTML, ZmComposeView `_setBody1` le passe par AjxStringUtil.convertToHtml
//      : chaque retour à la ligne devient un <br>, deux espaces de suite et un espace en tête de ligne deviennent des espaces insécables. Les lignes
//      et les retraits du texte brut survivent donc (c'est pourquoi une sous-liste s'aligne par des espaces), rien d'autre (ni vraie puce, ni gras,
//      ni lien cliquable). Défauts de Zimbra lus au même endroit (versions 8.8.15, 9.0.0, 10.0.0, 10.1.0 et develop, qui s'y lisent pareil), vus sur un
//      vrai Zimbra (le 13/10 : « & » devenu « &amp; ») et qu'aucun encodage du lien ne retire, « %26 » compris, parce que Zimbra décode
//      tout le lien avant de le lire : il coupe chaque champ au premier « & » ; il encode en HTML « & », « < » et « > » (htmlEncode) et rien ne les décode
//      ensuite, ils s'affichent « &amp; », « &lt; », « &gt; » ; un « + » devient une espace (replace(/\+/g, ' ') après le décodage). Il relit aussi une
//      seconde fois le premier paramètre qui suit l'adresse, décodé une fois de plus et coupé au premier « ? » ou « & » : un objet ou un corps placé en
//      premier en sort tronqué, un « + » d'une adresse en Cc ou Cci devient une espace. Le réglage « Zimbra » (Réglages > Email, personnel) répond aux
//      deux (buildMailtoUrl, `forZimbra`) ; hors de ce réglage le lien reste celui de tous les autres clients, à l'octet près.
//   5) Le texte a les lignes de l'éditeur, une pour une (Zimbra, voir 4, ne garde que les lignes) : un paragraphe vide, deux de suite ou un retour à
//      la ligne tapé sont des lignes vides du lien, et des paragraphes qui se suivent restent collés. Ce que l'éditeur d'un email permet d'écrire est
//      borné à ce que le texte porte (js/email-plain-text.js).
//   6) « Webmail Zimbra » (Réglages > Email) : au lieu de confier le lien au poste (qui exige un logiciel de messagerie ou un gestionnaire de `mailto:` réglé), le brouillon s'ouvre dans un onglet de Zimbra, à l'adresse donnée, par
//      `<adresse>?view=compose&to=<le lien mailto: encodé>` - le lien même que le gestionnaire de `mailto:` de Zimbra suit (voir 4). Lu dans le code de Zimbra, jamais essayé sur un vrai Zimbra depuis ce dépôt.
// Une vraie mise en forme demanderait un autre canal que le lien (le presse-papiers) : le choix retenu est « Texte seul », le lien reste le seul
// canal.
const MailtoExport = (function () {
  // Limite pratique, communément citée, d'un lien mailto: pour tous les clients (Outlook bureau surtout) : une marge sous le seuil dur plutôt que la
  // limite au plus juste.
  const SAFE_URL_LENGTH = 2000;

  // La messagerie qui ouvre le lien : réglage personnel (Réglages > Email), gardé par js/person-store.js (dans ce navigateur, ou chez GFS quand elle héberge le widget). `standard` tant que rien
  // n'est choisi : son lien est celui d'avant ce réglage, à l'octet près.
  const MAIL_CLIENT_STORAGE = 'pp_mail_client';
  // `zimbraWeb` : le webmail Zimbra (demande du 27/11 : des postes sans logiciel de messagerie ni gestionnaire de `mailto:` réglé). Le brouillon n'est plus confié au poste : il s'ouvre dans un onglet de Zimbra lui-même, à l'adresse que la personne a donnée
  // (`pp_zimbra_url`), par le lien que le gestionnaire de `mailto:` de Zimbra suivrait (voir 4 plus haut : `?view=compose&to=<le lien entier>`, ZmZimbraMail.js). Zimbra lit ce lien comme celui d'un `mailto:` : il est écrit avec les mêmes formes larges que `zimbra`.
  const MAIL_CLIENTS = ['standard', 'zimbra', 'zimbraWeb'];
  // Aussi gardé en mémoire : si le stockage refuse la clé, le choix vaut au moins jusqu'au rechargement.
  let chosenClient = null;
  const ZIMBRA_URL_STORAGE = 'pp_zimbra_url';
  let chosenZimbraUrl = null;

  function getMailClient() {
    const stored = PersonStore.get(MAIL_CLIENT_STORAGE);
    const value = MAIL_CLIENTS.indexOf(stored) !== -1 ? stored : chosenClient;
    return MAIL_CLIENTS.indexOf(value) !== -1 ? value : 'standard';
  }

  function setMailClient(client) {
    chosenClient = MAIL_CLIENTS.indexOf(client) !== -1 ? client : 'standard';
    PersonStore.set(MAIL_CLIENT_STORAGE, chosenClient);
    // Le lien, donc sa longueur, change avec la messagerie : js/main.js écoute cet évènement pour remettre la jauge à jour.
    document.dispatchEvent(new CustomEvent('pp:mailClientChanged'));
  }

  // L'adresse du webmail Zimbra, telle qu'on la lit dans la barre d'adresse du navigateur : « https://zimbra.exemple.fr/ » ou « zimbra.exemple.fr » (https:// est ajouté). On n'en garde que l'origine et le chemin (ni requête, ni ancre, ni identifiants) : le
  // gestionnaire de Zimbra reprend la page où il s'est inscrit, requête effacée. Rend '' pour une adresse inutilisable : autre schéma que https (un lien d'email porte le texte du message, pas question de le faire passer en clair), identifiants dans l'adresse,
  // ou une adresse que le navigateur ne sait pas lire.
  function normalizeWebmailUrl(raw) {
    let text = String(raw == null ? '' : raw).trim();
    if (!text) return '';
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = 'https://' + text;
    let url;
    try { url = new URL(text); } catch (e) { return ''; }
    // Le nom du serveur doit en être un : le navigateur accepte « zimbra exemple.fr » en le codant « zimbra%20exemple.fr », qui ne mène nulle part (lettres, chiffres, point, tiret et soulignement ; l'adresse écrite en lettres accentuées arrive ici en ASCII, codée par le navigateur).
    if (url.protocol !== 'https:' || !/^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/i.test(url.hostname) || url.username || url.password) return '';
    return url.origin + (url.pathname || '/');
  }

  // L'adresse retenue (celle de ce poste : même stockage que la messagerie) ; '' tant qu'aucune adresse utilisable n'est donnée. Aussi gardée en mémoire, comme le choix de la messagerie.
  function getZimbraUrl() {
    const stored = normalizeWebmailUrl(PersonStore.get(ZIMBRA_URL_STORAGE));
    return stored || normalizeWebmailUrl(chosenZimbraUrl);
  }

  // Retient l'adresse donnée ; rend celle qui est en vigueur ('' si l'adresse est inutilisable : la clé est alors retirée). La jauge de la barre mesure toujours le lien mailto: ; l'adresse de rédaction de Zimbra (zimbraComposeUrl) l'encode une seconde fois et le dépasse, ce que les serveurs web tolèrent bien au-delà (8 Ko).
  function setZimbraUrl(value) {
    chosenZimbraUrl = normalizeWebmailUrl(value);
    if (chosenZimbraUrl) PersonStore.set(ZIMBRA_URL_STORAGE, chosenZimbraUrl); else PersonStore.remove(ZIMBRA_URL_STORAGE);
    return getZimbraUrl();
  }

  // Vrai quand « Webmail Zimbra » est choisi ET que son adresse est donnée : alors le lien s'ouvre dans Zimbra (openLink). Choisi sans adresse, le lien s'ouvre comme celui de Zimbra : rien ne casse, Réglages > Email le dit.
  const opensInWebmail = () => getMailClient() === 'zimbraWeb' && !!getZimbraUrl();

  // Le lien qui ouvre ce brouillon dans le webmail Zimbra : l'adresse du Zimbra, `?view=compose&to=` et le lien mailto: ENTIER encodé - ce que le navigateur ferait du `%s` du gestionnaire que Zimbra inscrit. null sans adresse ou si ce n'est pas un lien mailto:.
  function zimbraComposeUrl(mailtoUrl) {
    const base = getZimbraUrl();
    if (!base || !/^mailto:/i.test(String(mailtoUrl))) return null;
    return base + '?view=compose&to=' + encodeURIComponent(mailtoUrl);
  }

  // L'avertissement « Email trop long » avant l'ouverture du lien (js/main-export.js:onCreateEmail) : réglage personnel, éteint par la case « Ne plus afficher » de la fenêtre elle-même et rallumé dans Réglages > Email,
  // gardé comme la messagerie par js/person-store.js (clé `pp_email_length_warning`, « on » ou « off »). Allumé tant que rien n'est choisi : la fenêtre s'affiche comme avant. Éteint, le lien s'ouvre sans question ;
  // la jauge de la barre (updateEmailLengthGauge), elle, reste rouge au-delà de la limite et le brouillon part tel quel. Aussi gardé en mémoire : si le stockage refuse la clé, le choix vaut jusqu'au rechargement.
  const LENGTH_WARNING_STORAGE = 'pp_email_length_warning';
  let chosenLengthWarning = null;

  function getLengthWarning() {
    const stored = PersonStore.get(LENGTH_WARNING_STORAGE);
    if (stored === 'on' || stored === 'off') return stored === 'on';
    return chosenLengthWarning === null ? true : chosenLengthWarning;
  }

  function setLengthWarning(on) {
    chosenLengthWarning = !!on;
    PersonStore.set(LENGTH_WARNING_STORAGE, chosenLengthWarning ? 'on' : 'off');
  }

  // Puces d'une liste : les mêmes signes que ceux que l'éditeur et le PDF montrent (css/editor-v2.css, `li::marker` ; js/pdf-export.js,
  // BULLET_MARKERS) : ce que la personne voit dans le modèle est ce que le destinataire lit. Les trois tiennent dans Windows-1252, comme les accents
  // du texte.
  const BULLET_MARKERS = { disc: '• ', circle: '° ', square: '* ' };

  // Le signe d'un item : puce, numéro (1. / a. / i., à partir de `start` comme l'éditeur et le PDF, js/pdf-export.js:listMarkerFor) ou case « [ ] » /
  // « [x] ».
  function listMarker(listEl, li, position) {
    if (listEl.getAttribute('data-type') === 'taskList') return li.getAttribute('data-checked') === 'true' ? '[x] ' : '[ ] ';
    if (listEl.tagName === 'OL') {
      const number = (parseInt(listEl.getAttribute('start') || '1', 10) || 1) + position;
      const numberStyle = listEl.getAttribute('data-number-style');
      if (numberStyle === 'alpha') return HeadingNumbering.formatCounterValue(number, 'lower-alpha') + '. ';
      if (numberStyle === 'roman') return HeadingNumbering.formatCounterValue(number, 'upper-roman').toLowerCase() + '. ';
      if (numberStyle === 'alpha-upper') return HeadingNumbering.formatCounterValue(number, 'lower-alpha').toUpperCase() + '. ';
      if (numberStyle === 'roman-upper') return HeadingNumbering.formatCounterValue(number, 'upper-roman') + '. ';
      return number + '. ';
    }
    return BulletFormat.markerOf(listEl) || BULLET_MARKERS[listEl.getAttribute('data-bullet-style')] || BULLET_MARKERS.disc;
  }

  // Un lien : en texte brut il n'y a plus de cible cliquable, l'adresse s'écrit donc à la suite du texte, entre parenthèses (« le site
  // (https://exemple.fr) »), sauf si le texte est déjà l'adresse (avec ou sans « https:// »), qui n'est alors écrite qu'une fois. Un lien sans
  // texte donne son adresse seule.
  function linkAsText(text, href) {
    const target = href.replace(/^(?:mailto|tel):/i, '');
    const shown = text.trim();
    if (!shown) return target;
    const bare = value => value.replace(/^https?:\/\//i, '').replace(/\/$/, '').toLowerCase();
    return bare(shown) === bare(target) ? text : `${text} (${target})`;
  }

  // Les balises dont rien ne s'écrit : aucune image possible en texte brut ; <style> et <script> ne sont jamais destinés à l'utilisateur (par
  // exemple le <style> que l'aperçu A4 paginé de ReaderMode injecte dans .reader-content) : à ignorer partout, jamais à extraire comme texte.
  const IGNORED_TAGS = new Set(['IMG', 'STYLE', 'SCRIPT']);

  // Un paragraphe, un titre ou un bloc de code qui en suit un autre dans le même bloc (citation de deux paragraphes, item de liste suivi d'un bloc
  // de code) commence sa propre ligne.
  const isLineBlock = node => node.nodeType === Node.ELEMENT_NODE && /^(P|DIV|H[1-6]|PRE)$/.test(node.tagName);

  // Le <br> que la Lecture pose dans un paragraphe vide (js/reader-mode.js:keepBlankLines, classe `pp-blank-line`) lui garde sa hauteur de ligne : ce n'est
  // pas un retour à la ligne tapé, le paragraphe vide est déjà la ligne vide.
  const isBlankLineFiller = el => el.classList.contains('pp-blank-line');

  // Une liste ou une citation dans un item, une citation ou une case : ses lignes sont écrites sur de nouvelles lignes, à la suite du texte qui les
  // précède (le retrait vient de l'appelant).
  const endLine = out => (out === '' || out.endsWith('\n') ? out : out + '\n');

  // Les lignes d'une liste ou d'une citation (null pour tout autre élément).
  const listOrQuoteText = el => (el.tagName === 'UL' || el.tagName === 'OL' ? listLines(el).join('\n') : el.tagName === 'BLOCKQUOTE' ? quoteText(el) : null);

  // Le texte d'un élément en ligne qui s'écrit autrement que son contenu : un lien (son adresse à la suite du texte), une note de bas de page, un
  // exposant ou un indice, la case d'une variable Oui / Non ; null pour tout autre élément.
  function specialInlineText(child) {
    if (child.tagName === 'A') {
      const href = HtmlSanitize.safeLinkHref(child.getAttribute('href'));
      if (href) return linkAsText(inlineText(child), href);
    }
    // Note de bas de page : sans pied de page en texte brut, la note est écrite à la suite, entre parenthèses, plutôt que perdue.
    if (child.classList && child.classList.contains('footnote-ref-marker')) {
      const text = (child.getAttribute('data-note-text') || '').trim();
      return text ? ` (${text})` : '';
    }
    // Exposant et indice : les caractères Unicode qui en tiennent lieu (« m³ », « H₂O »). Un groupe dont un caractère n'en a pas (« è », « q », une
    // virgule) s'écrit tel qu'il a été tapé, jamais à moitié.
    const script = ScriptMarks.kindOf(child);
    if (script) {
      const converted = ScriptMarks.toUnicode(script, inlineText(child));
      if (converted !== null) return converted;
    }
    // Case à cocher d'une variable Oui / Non (js/reader-mode.js:checkboxNode) : « [x] » / « [ ] », comme celle d'un item de liste à cases
    // (listMarker).
    if (child.classList && child.classList.contains('resolved-checkbox')) return child.getAttribute('data-checked') === 'true' ? '[x]' : '[ ]';
    return null;
  }

  // Ajoute à `acc.out` le texte d'un enfant d'un nœud en ligne ; `acc.sawLineBlock` : un paragraphe, titre ou bloc de code a déjà été écrit dans ce
  // nœud.
  function appendInlineChild(acc, child) {
    if (child.nodeType === Node.TEXT_NODE) { acc.out += child.textContent; return; }
    if (child.nodeType !== Node.ELEMENT_NODE) return;
    if (isLineBlock(child)) { if (acc.sawLineBlock) acc.out += '\n'; acc.sawLineBlock = true; }
    if (child.tagName === 'BR') { if (!isBlankLineFiller(child)) acc.out += '\n'; return; }
    const nested = listOrQuoteText(child);
    if (nested !== null) {
      if (nested) { acc.out = endLine(acc.out) + nested + '\n'; acc.sawLineBlock = false; }
      return;
    }
    const special = specialInlineText(child);
    if (special !== null) { acc.out += special; return; }
    if (IGNORED_TAGS.has(child.tagName)) return;
    acc.out += inlineText(child);
  }

  // Le texte d'un nœud en ligne : seul <br> est un retour à la ligne dur, toute mise en forme est ignorée (aucune ne survit en texte brut).
  function inlineText(node) {
    const acc = { out: '', sawLineBlock: false };
    node.childNodes.forEach(child => appendInlineChild(acc, child));
    return acc.out;
  }

  // Une liste à puces, numérotée ou à cases : un signe texte devant chaque item. Les lignes d'un item qui suivent la première (un second
  // paragraphe, un retour à la ligne, un bloc de code) et ses sous-listes se placent sous son texte, après la largeur du signe : « 10. » pousse
  // plus loin que « • ». Les lignes d'une sous-liste, écrites sans retrait par l'appel récursif de inlineText, reçoivent ainsi le leur de leur item
  // parent.
  function listLines(listEl) {
    const lines = [];
    let position = 0;
    Array.from(listEl.children).forEach(li => {
      if (li.tagName !== 'LI') return;
      const marker = listMarker(listEl, li, position++);
      const pad = ' '.repeat(marker.length);
      inlineText(li).trim().split('\n').forEach((line, index) => lines.push(((index === 0 ? marker : pad) + line).replace(/[ \t]+$/, '')));
    });
    return lines;
  }

  // Une citation : « > » devant chaque ligne, une ligne vide de la citation garde son « > » seul ; les blocs qu'elle contient s'écrivent comme
  // ailleurs (listes comprises), donc une citation dans une citation devient « >> ».
  function quoteText(node) {
    const inner = inlineText(node).trim();
    if (!inner) return '';
    return inner.split('\n').map(line => (line.trim() === '' ? '>' : (line.startsWith('>') ? '>' : '> ') + line)).join('\n');
  }

  // Ajoute à `lines` les lignes de `text` (séparées par « \n »).
  const pushLines = (lines, text) => text.split('\n').forEach(line => lines.push(line));

  // Les lignes d'un conteneur, dans l'ordre, ajoutées à `lines` : le corps du document, et l'intérieur d'un encadré (js/callout.js), qui n'a ni fond
  // ni barre en texte brut - ses blocs s'écrivent comme ceux du corps, listes comprises. Une ligne du texte est une ligne de l'éditeur : les
  // paragraphes y sont collés (`.tiptap p { margin: 0 }`, css/editor-v2.css), rien n'est donc ajouté entre deux blocs, et un paragraphe vide
  // (Entrée deux fois) est une ligne vide, comme un retour à la ligne tapé (Maj+Entrée) que rien ne suit.
  function collectBlocks(container, lines) {
    container.childNodes.forEach(node => {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent.trim();
        if (text) pushLines(lines, text);
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const tag = node.tagName;
      const nested = listOrQuoteText(node);
      if (nested !== null) { if (nested) pushLines(lines, nested); return; }
      if (/^H[1-6]$/.test(tag) || tag === 'P') { pushLines(lines, inlineText(node)); return; }
      // Bloc de code : son texte tel quel, lignes et retraits gardés (seuls les retours à la ligne de tête et de queue partent, jamais
      // l'indentation de la première ligne).
      if (tag === 'PRE') {
        const code = (node.textContent || '').replace(/^\n+|\s+$/g, '');
        if (code) pushLines(lines, code);
        return;
      }
      if (node.classList.contains('callout')) { collectBlocks(node, lines); return; }
      if (tag === 'HR') { lines.push('---'); return; }
      if (IGNORED_TAGS.has(tag)) return;
      if (tag === 'TABLE') {
        // Dégradation minimale (le bouton Tableau est grisé en mode email, ce cas ne devrait survenir qu'après un collage) : une ligne par ligne de
        // tableau, cellules séparées par « | ».
        const rows = Array.from(node.querySelectorAll('tr')).map(tr =>
          Array.from(tr.querySelectorAll('td, th')).map(cell => inlineText(cell).trim()).join(' | ')
        );
        if (rows.length) pushLines(lines, rows.join('\n'));
        return;
      }
      // Repli générique (zone 2-colonnes, autre bloc non prévu ci-dessus) : le texte est extrait plutôt que perdu.
      const text = inlineText(node).trim();
      if (text) pushLines(lines, text);
    });
  }

  // Le HTML déjà résolu (plus aucune bulle #Variable : il est passé par la même résolution que le mode Lecture, ReaderMode.render()) en texte brut
  // pour un corps mailto. Un sérialiseur à part, pas une extension de celui du PDF. Le texte a les lignes de l'éditeur, une pour une : un paragraphe
  // ou un titre est une ligne, sans ligne vide ajoutée entre deux blocs, et chaque paragraphe vide ou retour à la ligne tapé reste une ligne vide
  // (c'est ce que la personne voit dans le modèle, et le lien le porte tel quel : Zimbra n'en garde que les lignes) ; listes : le signe de l'éditeur
  // devant chaque item (puce, numéro, case), les lignes qui suivent et les sous-listes alignées sous le texte de l'item ; citation : « > » devant
  // chaque ligne (« >> » pour une citation dans une citation) ; toute mise en forme est ignorée (voir les contraintes du protocole plus haut).
  // Les espaces de fin de ligne, que rien ne montre dans l'éditeur et que l'encodage compte pour trois caractères chacun, et les lignes vides de fin
  // de texte ne sont pas écrits ; ceux de début de ligne (un retrait tapé) le sont.
  function plainTextFromHtml(html) {
    const holder = Dom.inertTemplate(html || ''); // inerte : le HTML se lit sans que rien ne charge ni ne s'exécute
    const root = holder.content;
    const lines = [];
    collectBlocks(root, lines);
    return lines.map(line => line.replace(/[ \t]+$/, '')).join('\n').replace(/\n+$/, '');
  }

  // Chaque adresse d'une liste séparée par des virgules est encodée à part, jamais la virgule : elle doit rester le séparateur littéral que les
  // clients de messagerie attendent (Outlook bureau compris), ce qu'un encodeURIComponent sur toute la chaîne ne ferait pas. Un point-virgule entre
  // deux adresses (celui qu'on tape, ou le séparateur réglé dans la fenêtre « Liste » d'une colonne de références, js/variable-list.js) en fait deux
  // aussi : le lien les sépare par la virgule que tous les clients lisent, au lieu d'une seule adresse illisible (« a@b.fr%3Bc@d.fr »).
  // Un saut de ligne en sépare aussi (une cellule à plusieurs lignes qui porte une adresse par ligne) : il ne reste jamais dans une adresse, même encodé
  // en « %0D%0A » - le client de messagerie le décoderait, et un saut de ligne suivi d'un faux en-tête (« Bcc: … ») dans un champ du lien est la forme
  // classique d'une injection d'en-tête (consigne GFS 046 : une valeur de cellule n'ajoute jamais un champ au lien).
  function encodeAddressList(value) {
    return addressesOf(value).map(address => encodeURIComponent(address)).join(',');
  }

  // Les adresses d'un champ À, Cc ou Cci, une à une, comme le lien les sépare (voir ci-dessus) : par virgule, point-virgule ou saut de ligne, sans espaces autour, sans adresse vide.
  function addressesOf(value) {
    if (!value) return [];
    return String(value).split(/[,;\r\n\u2028\u2029]/).map(address => address.trim()).filter(Boolean);
  }

  // Une adresse qui a la forme d'une adresse email (« nom@domaine.xx », ou « Nom <nom@domaine.xx> »). Un contrôle de forme, pas de l'existence de la boîte : il ne sert qu'à dire « à vérifier »
  // (js/email-drafts.js), jamais à refuser un lien.
  function looksLikeAddress(address) {
    const bare = String(address).replace(/^.*<([^<>]+)>\s*$/, '$1').trim();
    return /^[^\s@<>,;()"]+@[^\s@<>,;()"]+\.[^\s@<>,;()"]+$/.test(bare);
  }

  // L'objet tient sur une ligne : un saut de ligne (une cellule à plusieurs lignes, ou un CR LF suivi d'un faux en-tête « Bcc: … ») devient une espace, pour le
  // même motif que les adresses.
  const oneLine = text => String(text).replace(/[\r\n\u2028\u2029]+/g, ' ');

  // Zimbra (voir 4 plus haut) : « & », « < », « > » et « + » de l'objet et du corps ne passent par aucun encodage. Leur forme large (« ＆ » U+FF06, « ＜ »
  // U+FF1C, « ＞ » U+FF1E, « ＋ » U+FF0B) est un autre caractère pour Zimbra, lu et affiché tel quel, et se lit presque comme l'original. Le prix : l'encodage du
  // lien coûte 9 caractères par signe au lieu de 3 (la jauge mesure le vrai lien, elle le compte), et une adresse web contenant « & » ou une adresse email
  // contenant « + » écrite dans le corps n'y est plus utilisable telle quelle - elle ne l'était pas non plus sans ce remplacement (« &amp; », espace).
  // Les autres signes, accents compris, passent déjà tels quels.
  const ZIMBRA_WIDE_FORMS = { '&': 0xFF06, '<': 0xFF1C, '>': 0xFF1E, '+': 0xFF0B };
  const forZimbra = text => text.replace(/[&<>+]/g, sign => String.fromCharCode(ZIMBRA_WIDE_FORMS[sign]));

  // L'URL mailto: complète. to, cc, bcc, subject et bodyText arrivent déjà résolus (les #Variable sont substituées en amont, comme côté PDF par
  // ReaderMode) : cette fonction n'assemble et n'encode que. `client` : 'zimbra' (ou 'zimbraWeb', le webmail) pour Zimbra (voir 4 plus haut), sinon le lien de tous les autres clients.
  function buildMailtoUrl({ to, cc, bcc, subject, bodyText, client }) {
    const zimbra = client === 'zimbra' || client === 'zimbraWeb';
    const params = [];
    if (cc) params.push('cc=' + encodeAddressList(cc));
    if (bcc) params.push('bcc=' + encodeAddressList(bcc));
    const subjectLine = subject ? oneLine(subject) : '';
    if (subjectLine) params.push('subject=' + encodeURIComponent(zimbra ? forZimbra(subjectLine) : subjectLine));
    // CRLF requis par le protocole mailto: (RFC 6068) : Outlook bureau y est strict, un simple \n ne suffit pas toujours.
    if (bodyText) params.push('body=' + encodeURIComponent((zimbra ? forZimbra(bodyText) : bodyText).replace(/\r\n/g, '\n').replace(/\n/g, '\r\n')));
    // Zimbra relit le premier paramètre une seconde fois, en le coupant au premier « ? » ou « & » (voir 4) : un « cc » vide en tête reçoit cette seconde
    // lecture à la place de l'objet, du corps ou des adresses en Cc et Cci, qui ne sont alors lus qu'une fois. Un « cc » vide ne change rien au brouillon.
    if (zimbra && params.length) params.unshift('cc=');
    const query = params.length ? '?' + params.join('&') : '';
    return 'mailto:' + encodeAddressList(to) + query;
  }

  // La longueur de l'URL face à SAFE_URL_LENGTH : `safe` pilote la jauge de main.js (rouge au-delà) et la confirmation avant ouverture, un
  // avertissement et jamais un blocage.
  function checkUrlLength(url) {
    return { length: url.length, safe: url.length <= SAFE_URL_LENGTH, limit: SAFE_URL_LENGTH };
  }

  // Ouvre un lien mailto: dans le logiciel de messagerie, par un <a> synthétique plutôt que window.location.href, dont le comportement dans l'iframe sandboxée d'un widget Grist est moins prévisible.
  // Dans le cadre isolé de GFS, un lien mailto: suivi dans le cadre le ferait mourir : nouvel onglet (consigne GFS 011). Seule, rien ne change. `newTab` (facultatif) : toujours dans un nouvel onglet - plusieurs liens ouverts d'un coup (js/email-drafts.js) ne se
  // remplaceraient pas l'un l'autre dans le cadre du widget.
  // « Webmail Zimbra » (opensInWebmail) : le lien mailto: devient celui de la rédaction de Zimbra (zimbraComposeUrl) et s'ouvre TOUJOURS dans un nouvel onglet - la page du widget ne doit pas être remplacée par le webmail.
  function openLink(url, { newTab = false } = {}) {
    const link = document.createElement('a');
    const webmail = opensInWebmail() ? zimbraComposeUrl(url) : null;
    link.href = webmail || url;
    if (webmail || newTab || GfsLink.opensInNewTab(url)) { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  return { plainTextFromHtml, buildMailtoUrl, checkUrlLength, getMailClient, setMailClient, getZimbraUrl, setZimbraUrl, normalizeWebmailUrl, opensInWebmail, zimbraComposeUrl, getLengthWarning, setLengthWarning, addressesOf, looksLikeAddress, openLink };
})();
