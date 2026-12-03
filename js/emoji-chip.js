// Le smiley : une puce intelligente (js/editor-nodes.js:createSmartChipNode, genre `emoji`) qui porte UN emoji choisi dans une liste d'environ 1 400 smileys, rangés en huit thèmes (visages,
// personnes et gestes, animaux, nourriture, voyages, activités, objets, symboles). On le pose par le menu « # » (onglet « Puces » > « Smiley ») : il arrive sélectionné avec sa grille de choix
// ouverte. Un clic sur un smiley déjà posé rouvre la même grille (js/floating-toolbars.js:createEmojiChipToolbar) ; choisir un autre smiley le remplace d'un seul geste d'Annuler et rend le
// curseur derrière lui. Le HTML du modèle porte `data-chip-kind="emoji"` et `data-chip-emoji` ; le texte du <span> est l'emoji lui-même : tout lecteur qui ne connaît pas ce genre de puce lit
// quand même le smiley. La Lecture et tous les exports l'écrivent comme du texte (js/reader-mode.js:smartChipValue), à la manière d'un emoji tapé ou collé.
//
// La grille a, en haut et fixes, un champ de recherche (3/12) : il cherche dans le nom français ET le nom anglais de chaque smiley et dans leurs mots-clés (js/emoji-names.js, chargé à la première
// ouverture : « coeur », « heart », « sourire », « smile »...), avec la règle de toutes les recherches par nom (SearchSelect : mots dans n'importe quel ordre, accents et casse ignorés, « œ » lu
// « oe »), et une rangée de raccourcis vers les thèmes. Sans recherche la grille défile par thème ; avec, elle ne montre que les smileys trouvés, ceux dont le NOM contient la saisie d'abord.
//
// La liste est celle que TOUS les formats dessinent. Le PDF n'a pas de police d'emojis en couleur (pdfmake ne sait ni les peindre ni mettre une image dans une ligne) : il les dessine en noir et blanc
// avec PPSymbols (js/pdf-fonts-symbols.js), et un emoji que cette police n'a pas sort en case vide. dev-tests/build-pdf-fonts-fallback.py lit cette liste (les lignes `emojis: '…'`) pour que
// PPSymbols ait chaque smiley offert ; un cas de dev-tests/scenarios-emoji-chip.js le vérifie. La liste et les noms s'écrivent par dev-tests/build-emoji-names.py (puis relancer le script des polices :
// python3 -m pip install fonttools) : ne pas modifier GROUPS ni SINCE à la main. Seuls les emoji d'UN caractère sont offerts (ni familles, ni métiers, ni drapeaux de pays, ni teintes de peau : aucune
// police ne les dessine en PDF). Un emoji tapé ou collé dans le texte reste du texte (choix du 11/11) : seul le smiley posé par le menu « # » se change au clic.
const EmojiChip = (function () {
  const KIND = 'emoji';
  const DEFAULT = '\u{1F642}';
  // La plus longue suite d'un emoji (une famille, un drapeau de région par ses balises) tient dans ce nombre d'unités UTF-16 : au-delà, la valeur d'un modèle abîmé n'est pas un smiley.
  const MAX_LENGTH = 32;
  // emoji-list:début (écrit par dev-tests/build-emoji-names.py : ne pas modifier à la main)
  const GROUPS = [
    { key: 'faces', i18nKey: 'emoji.group.faces', icon: '😀', emojis: '😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 🫠 😉 😊 😇 🥰 😍 🤩 😘 😗 ☺️ 😚 😙 🥲 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🫢 🫣 🤫 🤔 🫡 🤐 🤨 😐 😑 😶 🫥 😏 😒 🙄 😬 🤥 🫨 😌 😔 😪 🤤 😴 😷 🤒 🤕 🤢 🤮 🤧 🥵 🥶 🥴 😵 🤯 🤠 🥳 🥸 😎 🤓 🧐 😕 🫤 😟 🙁 ☹️ 😮 😯 😲 😳 🥺 🥹 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 👿 💀 ☠️ 💩 🤡 👹 👺 👻 👽 👾 🤖 😺 😸 😹 😻 😼 😽 🙀 😿 😾 🙈 🙉 🙊 💌 💘 💝 💖 💗 💓 💞 💕 💟 ❣️ 💔 ❤️ 🩷 🧡 💛 💚 💙 🩵 💜 🤎 🖤 🩶 🤍 💋 💯 💢 💥 💫 💦 💨 🕳️ 💬 🗨️ 🗯️ 💭 💤'.split(' ') },
    { key: 'people', i18nKey: 'emoji.group.people', icon: '👋', emojis: '👋 🤚 🖐️ ✋ 🖖 🫱 🫲 🫳 🫴 🫷 🫸 👌 🤌 🤏 ✌️ 🤞 🫰 🤟 🤘 🤙 👈 👉 👆 🖕 👇 ☝️ 🫵 👍 👎 ✊ 👊 🤛 🤜 👏 🙌 🫶 👐 🤲 🤝 🙏 ✍️ 💅 🤳 💪 🦾 🦿 🦵 🦶 👂 🦻 👃 🧠 🫀 🫁 🦷 🦴 👀 👁️ 👅 👄 🫦 👶 🧒 👦 👧 🧑 👱 👨 🧔 👩 🧓 👴 👵 🙍 🙎 🙅 🙆 💁 🙋 🧏 🙇 🤦 🤷 👮 🕵️ 💂 🥷 👷 🫅 🤴 👸 👳 👲 🧕 🤵 👰 🤰 🫃 🫄 🤱 👼 🎅 🤶 🦸 🦹 🧙 🧚 🧛 🧜 🧝 🧞 🧟 🧌 💆 💇 🚶 🧍 🧎 🏃 💃 🕺 🕴️ 👯 🧖 🧗 🤺 🏇 ⛷️ 🏂 🏌️ 🏄 🚣 🏊 ⛹️ 🏋️ 🚴 🚵 🤸 🤼 🤽 🤾 🤹 🧘 🛀 🛌 👭 👫 👬 💏 💑 🗣️ 👤 👥 🫂 👪 👣'.split(' ') },
    { key: 'animals', i18nKey: 'emoji.group.animals', icon: '🐻', emojis: '🐵 🐒 🦍 🦧 🐶 🐕 🦮 🐩 🐺 🦊 🦝 🐱 🐈 🦁 🐯 🐅 🐆 🐴 🫎 🫏 🐎 🦄 🦓 🦌 🦬 🐮 🐂 🐃 🐄 🐷 🐖 🐗 🐽 🐏 🐑 🐐 🐪 🐫 🦙 🦒 🐘 🦣 🦏 🦛 🐭 🐁 🐀 🐹 🐰 🐇 🐿️ 🦫 🦔 🦇 🐻 🐨 🐼 🦥 🦦 🦨 🦘 🦡 🐾 🦃 🐔 🐓 🐣 🐤 🐥 🐦 🐧 🕊️ 🦅 🦆 🦢 🦉 🦤 🪶 🦩 🦚 🦜 🪽 🪿 🐸 🐊 🐢 🦎 🐍 🐲 🐉 🦕 🦖 🐳 🐋 🐬 🦭 🐟 🐠 🐡 🦈 🐙 🐚 🪸 🪼 🦀 🦞 🦐 🦑 🦪 🐌 🦋 🐛 🐜 🐝 🪲 🐞 🦗 🪳 🕷️ 🕸️ 🦂 🦟 🪰 🪱 🦠 💐 🌸 💮 🪷 🏵️ 🌹 🥀 🌺 🌻 🌼 🌷 🪻 🌱 🪴 🌲 🌳 🌴 🌵 🌾 🌿 ☘️ 🍀 🍁 🍂 🍃 🪹 🪺 🍄'.split(' ') },
    { key: 'food', i18nKey: 'emoji.group.food', icon: '🍎', emojis: '🍇 🍈 🍉 🍊 🍋 🍌 🍍 🥭 🍎 🍏 🍐 🍑 🍒 🍓 🫐 🥝 🍅 🫒 🥥 🥑 🍆 🥔 🥕 🌽 🌶️ 🫑 🥒 🥬 🥦 🧄 🧅 🥜 🫘 🌰 🫚 🫛 🍞 🥐 🥖 🫓 🥨 🥯 🥞 🧇 🧀 🍖 🍗 🥩 🥓 🍔 🍟 🍕 🌭 🥪 🌮 🌯 🫔 🥙 🧆 🥚 🍳 🥘 🍲 🫕 🥣 🥗 🍿 🧈 🧂 🥫 🍱 🍘 🍙 🍚 🍛 🍜 🍝 🍠 🍢 🍣 🍤 🍥 🥮 🍡 🥟 🥠 🥡 🍦 🍧 🍨 🍩 🍪 🎂 🍰 🧁 🥧 🍫 🍬 🍭 🍮 🍯 🍼 🥛 ☕ 🫖 🍵 🍶 🍾 🍷 🍸 🍹 🍺 🍻 🥂 🥃 🫗 🥤 🧋 🧃 🧉 🧊 🥢 🍽️ 🍴 🥄 🔪 🫙 🏺'.split(' ') },
    { key: 'travel', i18nKey: 'emoji.group.travel', icon: '✈️', emojis: '🌍 🌎 🌏 🌐 🗺️ 🗾 🧭 🏔️ ⛰️ 🌋 🗻 🏕️ 🏖️ 🏜️ 🏝️ 🏞️ 🏟️ 🏛️ 🏗️ 🧱 🪨 🪵 🛖 🏘️ 🏚️ 🏠 🏡 🏢 🏣 🏤 🏥 🏦 🏨 🏩 🏪 🏫 🏬 🏭 🏯 🏰 💒 🗼 🗽 ⛪ 🕌 🛕 🕍 ⛩️ 🕋 ⛲ ⛺ 🌁 🌃 🏙️ 🌄 🌅 🌆 🌇 🌉 ♨️ 🎠 🛝 🎡 🎢 💈 🎪 🚂 🚃 🚄 🚅 🚆 🚇 🚈 🚉 🚊 🚝 🚞 🚋 🚌 🚍 🚎 🚐 🚑 🚒 🚓 🚔 🚕 🚖 🚗 🚘 🚙 🛻 🚚 🚛 🚜 🏎️ 🏍️ 🛵 🦽 🦼 🛺 🚲 🛴 🛹 🛼 🚏 🛣️ 🛤️ 🛢️ ⛽ 🛞 🚨 🚥 🚦 🛑 🚧 ⚓ 🛟 ⛵ 🛶 🚤 🛳️ ⛴️ 🛥️ 🚢 ✈️ 🛩️ 🛫 🛬 🪂 💺 🚁 🚟 🚠 🚡 🛰️ 🚀 🛸 🛎️ 🧳 ⌛ ⏳ ⌚ ⏰ ⏱️ ⏲️ 🕰️ 🕛 🕧 🕐 🕜 🕑 🕝 🕒 🕞 🕓 🕟 🕔 🕠 🕕 🕡 🕖 🕢 🕗 🕣 🕘 🕤 🕙 🕥 🕚 🕦 🌑 🌒 🌓 🌔 🌕 🌖 🌗 🌘 🌙 🌚 🌛 🌜 🌡️ ☀️ 🌝 🌞 🪐 ⭐ 🌟 🌠 🌌 ☁️ ⛅ ⛈️ 🌤️ 🌥️ 🌦️ 🌧️ 🌨️ 🌩️ 🌪️ 🌫️ 🌬️ 🌀 🌈 🌂 ☂️ ☔ ⛱️ ⚡ ❄️ ☃️ ⛄ ☄️ 🔥 💧 🌊'.split(' ') },
    { key: 'activities', i18nKey: 'emoji.group.activities', icon: '⚽', emojis: '🎃 🎄 🎆 🎇 🧨 ✨ 🎈 🎉 🎊 🎋 🎍 🎎 🎏 🎐 🎑 🧧 🎀 🎁 🎗️ 🎟️ 🎫 🎖️ 🏆 🏅 🥇 🥈 🥉 ⚽ ⚾ 🥎 🏀 🏐 🏈 🏉 🎾 🥏 🎳 🏏 🏑 🏒 🥍 🏓 🏸 🥊 🥋 🥅 ⛳ ⛸️ 🎣 🤿 🎽 🎿 🛷 🥌 🎯 🪀 🪁 🔫 🎱 🔮 🪄 🎮 🕹️ 🎰 🎲 🧩 🧸 🪅 🪩 🪆 ♠️ ♥️ ♦️ ♣️ ♟️ 🃏 🀄 🎴 🎭 🖼️ 🎨 🧵 🪡 🧶 🪢'.split(' ') },
    { key: 'objects', i18nKey: 'emoji.group.objects', icon: '💡', emojis: '👓 🕶️ 🥽 🥼 🦺 👔 👕 👖 🧣 🧤 🧥 🧦 👗 👘 🥻 🩱 🩲 🩳 👙 👚 🪭 👛 👜 👝 🛍️ 🎒 🩴 👞 👟 🥾 🥿 👠 👡 🩰 👢 🪮 👑 👒 🎩 🎓 🧢 🪖 ⛑️ 📿 💄 💍 💎 🔇 🔈 🔉 🔊 📢 📣 📯 🔔 🔕 🎼 🎵 🎶 🎙️ 🎚️ 🎛️ 🎤 🎧 📻 🎷 🎺 🪗 🎸 🎹 🎻 🪕 🥁 🪘 🪇 🪈 📱 📲 ☎️ 📞 📟 📠 🔋 🪫 🔌 💻 🖥️ 🖨️ ⌨️ 🖱️ 🖲️ 💽 💾 💿 📀 🧮 🎥 🎞️ 📽️ 🎬 📺 📷 📸 📹 📼 🔍 🔎 🕯️ 💡 🔦 🏮 🪔 📔 📕 📖 📗 📘 📙 📚 📓 📒 📃 📜 📄 📰 🗞️ 📑 🔖 🏷️ 🪙 💰 💴 💵 💶 💷 💸 💳 🧾 💹 ✉️ 📧 📨 📩 📤 📥 📦 📫 📪 📬 📭 📮 🗳️ ✏️ ✒️ 🖋️ 🖊️ 🖌️ 🖍️ 📝 💼 📁 📂 🗂️ 📅 📆 🗒️ 🗓️ 📇 📈 📉 📊 📋 📌 📍 📎 🖇️ 📏 📐 ✂️ 🗃️ 🗄️ 🗑️ 🔒 🔓 🔏 🔐 🔑 🗝️ 🔨 🪓 ⛏️ ⚒️ 🛠️ 🗡️ ⚔️ 💣 🪃 🏹 🛡️ 🪚 🔧 🪛 🔩 ⚙️ 🗜️ ⚖️ 🦯 🔗 ⛓️ 🪝 🧰 🧲 🪜 ⚗️ 🧪 🧫 🧬 🔬 🔭 📡 💉 🩸 💊 🩹 🩼 🩺 🩻 🚪 🛗 🪞 🪟 🛏️ 🛋️ 🪑 🚽 🪠 🚿 🛁 🪤 🪒 🧴 🧷 🧹 🧺 🧻 🪣 🧼 🫧 🪥 🧽 🧯 🛒 🚬 ⚰️ 🪦 ⚱️ 🧿 🪬 🗿 🪧 🪪'.split(' ') },
    { key: 'symbols', i18nKey: 'emoji.group.symbols', icon: '🔣', emojis: '🏧 🚮 🚰 ♿ 🚹 🚺 🚻 🚼 🚾 🛂 🛃 🛄 🛅 ⚠️ 🚸 ⛔ 🚫 🚳 🚭 🚯 🚱 🚷 📵 🔞 ☢️ ☣️ ⬆️ ↗️ ➡️ ↘️ ⬇️ ↙️ ⬅️ ↖️ ↕️ ↔️ ↩️ ↪️ ⤴️ ⤵️ 🔃 🔄 🔙 🔚 🔛 🔜 🔝 🛐 ⚛️ 🕉️ ✡️ ☸️ ☯️ ✝️ ☦️ ☪️ ☮️ 🕎 🔯 🪯 ♈ ♉ ♊ ♋ ♌ ♍ ♎ ♏ ♐ ♑ ♒ ♓ ⛎ 🔀 🔁 🔂 ▶️ ⏩ ⏭️ ⏯️ ◀️ ⏪ ⏮️ 🔼 ⏫ 🔽 ⏬ ⏸️ ⏹️ ⏺️ ⏏️ 🎦 🔅 🔆 📶 🛜 📳 📴 ♀️ ♂️ ⚧️ ✖️ ➕ ➖ ➗ 🟰 ♾️ ‼️ ⁉️ ❓ ❔ ❕ ❗ 〰️ 💱 💲 ⚕️ ♻️ ⚜️ 🔱 📛 🔰 ⭕ ✅ ☑️ ✔️ ❌ ❎ ➰ ➿ 〽️ ✳️ ✴️ ❇️ ©️ ®️ ™️ 🔟 🔠 🔡 🔢 🔣 🔤 🅰️ 🆎 🅱️ 🆑 🆒 🆓 ℹ️ 🆔 Ⓜ️ 🆕 🆖 🅾️ 🆗 🅿️ 🆘 🆙 🆚 🈁 🈂️ 🈷️ 🈶 🈯 🉐 🈹 🈚 🈲 🉑 🈸 🈴 🈳 ㊗️ ㊙️ 🈺 🈵 🔴 🟠 🟡 🟢 🔵 🟣 🟤 ⚫ ⚪ 🟥 🟧 🟨 🟩 🟦 🟪 🟫 ⬛ ⬜ ◼️ ◻️ ◾ ◽ ▪️ ▫️ 🔶 🔷 🔸 🔹 🔺 🔻 💠 🔘 🔳 🔲 🏁 🚩 🎌 🏴 🏳️'.split(' ') },
  ];
  // Les smileys d'Emoji 13 et suivants, par version : la grille cache ceux que le système ne dessine pas (une case vide ne se choisit pas).
  const SINCE = {
    13: '🥲 🥸 🤌 🫀 🫁 🥷 🫂 🦬 🦣 🦫 🦤 🪶 🦭 🪲 🪳 🪰 🪱 🪴 🫐 🫒 🫑 🫓 🫔 🫕 🫖 🧋 🪨 🪵 🛖 🛻 🛼 🪄 🪅 🪆 🪡 🪢 🩴 🪖 🪗 🪘 🪙 🪃 🪚 🪛 🪝 🪜 🛗 🪞 🪟 🪠 🪤 🪣 🪥 🪦 🪧 ⚧️'.split(' '),
    14: '🫠 🫢 🫣 🫡 🫥 🫤 🥹 🫱 🫲 🫳 🫴 🫰 🫵 🫶 🫦 🫅 🫃 🫄 🧌 🪸 🪷 🪹 🪺 🫘 🫗 🫙 🛝 🛞 🛟 🪩 🪫 🩼 🩻 🫧 🪬 🪪 🟰'.split(' '),
    15: '🫨 🩷 🩵 🩶 🫷 🫸 🫎 🫏 🪽 🪿 🪼 🪻 🫚 🫛 🪭 🪮 🪇 🪈 🪯 🛜'.split(' '),
  };
  // emoji-list:fin

  // Tous les smileys offerts, dans l'ordre de la grille, sans doublon (un smiley n'est dans qu'un thème : 🚗 ✈️... ne se répètent pas).
  const all = () => GROUPS.flatMap(group => group.emojis);

  // Un smiley que la puce garde : un emoji seul (js/emoji-paste.js:isEmojiOnly), de longueur raisonnable ; sinon le smiley d'origine. Lu sur un modèle enregistré ou un HTML collé, jamais cru tel quel.
  function normalize(value) {
    return typeof value === 'string' && value.length > 0 && value.length <= MAX_LENGTH && EmojiPaste.isEmojiOnly(value) ? value : DEFAULT;
  }

  // --- Ce que le système dessine ---
  // Un smiley d'Emoji 13 ou plus récent (SINCE) sort en case vide sur un système dont la police d'emojis est plus ancienne (Windows 10 dans Chrome ou Edge...). Pour chaque version, un smiley de
  // test est peint sur un canevas : une police d'emojis en couleur donne des pixels colorés, la case vide du système est noire. Sans police en couleur du tout (un 😀 qui n'en a pas), on ne peut
  // rien conclure : rien n'est caché. Le résultat ne change pas pendant que la page est ouverte : calculé une fois.
  const TEST_EMOJI = { 13: '\u{1F972}', 14: '\u{1FAE0}', 15: '\u{1FAE8}' };
  function paintsInColor(emoji) {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 40;
      canvas.height = 40;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) return null;
      context.textBaseline = 'top';
      context.font = '28px sans-serif';
      context.fillText(emoji, 2, 2);
      const pixels = context.getImageData(0, 0, 40, 40).data;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i + 3] > 200 && Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) - Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) > 48) return true;
      }
      return false;
    } catch (e) {
      return null;
    }
  }
  let undrawn = null;
  // Les smileys que le système ne dessine pas (un ensemble vide quand on ne peut pas le savoir). `paints` (les essais) remplace le test du canevas, et son résultat n'est pas gardé.
  function undrawnEmojis(paints) {
    if (!paints && undrawn) return undrawn;
    const test = paints || paintsInColor;
    const hidden = new Set();
    if (test(DEFAULT) === true) {
      Object.keys(TEST_EMOJI).forEach(version => {
        if (test(TEST_EMOJI[version]) === false) SINCE[version].forEach(emoji => hidden.add(emoji));
      });
    }
    if (!paints) undrawn = hidden;
    return hidden;
  }

  // --- La grille de choix ---
  // Un bouton par smiley, `data-action="emoji:<smiley>"` (la barre flottante lit l'action, js/editor-core.js:createFloatingPanel : au mousedown comme au clavier). Le nom d'un bouton est le smiley
  // lui-même, que le lecteur d'écran lit dans sa langue ; son nom français ou anglais (info-bulle) s'y ajoute quand js/emoji-names.js est chargé (labelCells).
  // En haut, ce qui ne défile pas : le champ de recherche (`data-role="emoji-search"`, lu par le `onInput` de la barre) et la rangée des thèmes (`data-action="emoji-theme:<thème>"`).
  const ACTION_PREFIX = 'emoji:';
  const THEME_PREFIX = 'emoji-theme:';
  const SEARCH_ROLE = 'emoji-search';
  const titleOf = group => I18n.t(group.i18nKey);
  function topHtml() {
    const themes = GROUPS.map(group => `<button type="button" class="emoji-theme" data-action="${THEME_PREFIX}${group.key}" data-theme="${group.key}" aria-label="${titleOf(group)}" title="${titleOf(group)}">${group.icon}</button>`).join('');
    return `<div class="emoji-top"><label class="emoji-search"><span class="emoji-search-icon" aria-hidden="true">${Icons.svg('search')}</span>`
      + `<input type="search" class="emoji-search-input" data-role="${SEARCH_ROLE}" placeholder="${I18n.t('emoji.search.placeholder')}" aria-label="${I18n.t('emoji.search.label')}" autocomplete="off" spellcheck="false" enterkeyhint="search"></label>`
      + `<div class="emoji-themes" role="group" aria-label="${I18n.t('emoji.themes.label')}">${themes}</div></div>`;
  }
  function bodyHtml() {
    const hidden = undrawnEmojis();
    return GROUPS.map(group => {
      const title = titleOf(group);
      const cells = group.emojis.map(emoji => `<button type="button" class="emoji-cell" data-action="${ACTION_PREFIX}${emoji}" aria-label="${emoji}" aria-pressed="false"${hidden.has(emoji) ? ' data-undrawn="true" hidden' : ''}>${emoji}</button>`).join('');
      return `<div class="emoji-group" role="group" data-theme="${group.key}" aria-label="${title}"><p class="emoji-group-title">${title}</p><div class="emoji-cells">${cells}</div></div>`;
    }).join('');
  }
  const emptyHtml = () => '<p class="emoji-empty" role="status" hidden></p>';
  // La grille entière (tests, et tout lecteur qui la veut d'un bloc).
  function pickerHtml() {
    return `<div class="emoji-picker" role="group" aria-label="${I18n.t('emoji.picker.label')}">${topHtml()}<div class="emoji-body">${bodyHtml()}</div>${emptyHtml()}</div>`;
  }
  // La grille SANS ses 1 400 boutons : la barre flottante se construit au démarrage de la page, ses boutons seulement à la première ouverture (fillPicker) - rien de plus à lire à l'ouverture du widget.
  function pickerShellHtml() {
    return `<div class="emoji-picker" role="group" aria-label="${I18n.t('emoji.picker.label')}">${topHtml()}<div class="emoji-body"></div>${emptyHtml()}</div>`;
  }
  // Pose les boutons dans une grille faite de pickerShellHtml (une seule fois). Rend les boutons dans l'ordre du document.
  function fillPicker(root) {
    const body = root.querySelector('.emoji-body');
    if (body && !body.firstElementChild) Dom.setMarkup(body, bodyHtml());
    return Array.from(root.querySelectorAll('.emoji-cell'));
  }
  // Le smiley que dit l'action d'un bouton de la grille ('' pour une autre action).
  const emojiOfAction = action => (typeof action === 'string' && action.startsWith(ACTION_PREFIX) ? normalize(action.slice(ACTION_PREFIX.length)) : '');
  // Le thème que dit l'action d'un raccourci de thème ('' pour une autre action).
  const themeOfAction = action => (typeof action === 'string' && action.startsWith(THEME_PREFIX) && GROUPS.some(group => group.key === action.slice(THEME_PREFIX.length)) ? action.slice(THEME_PREFIX.length) : '');

  // --- Les noms (js/emoji-names.js, chargé à la première ouverture) ---
  const namesReady = () => typeof EmojiNames !== 'undefined';
  let namesPromise = null;
  function loadNames() {
    if (typeof EmojiNames !== 'undefined') return Promise.resolve();
    if (!namesPromise) {
      const tag = document.querySelector('script[type="text/x-lazy-module"][data-module="emoji-names"]');
      namesPromise = (tag ? ExportCommon.loadScriptOnce({ src: tag.getAttribute('src') }) : Promise.reject(new Error('Noms des smileys introuvables')))
        .catch(e => { namesPromise = null; throw e; });
    }
    return namesPromise;
  }
  // Ce que la recherche lit de chaque smiley : `labels` (ses deux noms, pour « le nom commence par »), `head` (les deux noms) et `all` (les noms et tous les mots-clés), sans accents ni ponctuation.
  let index = null;
  function nameIndex() {
    if (index || typeof EmojiNames === 'undefined') return index;
    index = new Map();
    Object.keys(EmojiNames.byEmoji).forEach(emoji => {
      const [fr, frTags, en, enTags] = EmojiNames.byEmoji[emoji].split('|');
      index.set(emoji, {
        fr, en,
        labels: [SearchSelect.normalize(fr), SearchSelect.normalize(en)],
        head: SearchSelect.searchKeyOnce(fr, en),
        all: SearchSelect.searchKeyOnce(fr, en, ...frTags.split(';'), ...enTags.split(';')),
      });
    });
    return index;
  }
  // Le nom d'un smiley dans la langue de la page ('' quand les noms ne sont pas chargés).
  function nameOf(emoji) {
    const entry = nameIndex() && nameIndex().get(emoji);
    return entry ? (I18n.getLang() === 'en' ? entry.en : entry.fr) : '';
  }
  // Les smileys que `query` trouve, avec leur rang : 0 = un de leurs noms COMMENCE par le premier mot, 1 = leurs noms contiennent tous les mots, 2 = leurs mots-clés. Null sans lettre ni chiffre dans la
  // saisie (aucun filtre) ; une Map vide quand rien ne correspond ; undefined tant que les noms ne sont pas chargés.
  function search(query) {
    const words = SearchSelect.searchWords(query);
    if (!words.length) return null;
    const names = nameIndex();
    if (!names) return undefined;
    const found = new Map();
    names.forEach((entry, emoji) => {
      if (SearchSelect.foundIn(words, entry.head)) found.set(emoji, entry.labels.some(label => label.startsWith(words[0])) ? 0 : 1);
      else if (SearchSelect.foundIn(words, entry.all)) found.set(emoji, 2);
    });
    return found;
  }
  // L'info-bulle de chaque bouton : le nom du smiley dans la langue de la page (une fois les noms chargés).
  function labelCells(root) {
    root.querySelectorAll('.emoji-cell').forEach(cell => {
      const name = nameOf(cell.getAttribute('aria-label'));
      if (name) cell.title = name;
    });
  }

  // --- La recherche dans la grille ---
  // Montre ou cache chaque bouton selon `query`, et passe la grille en « résultats » (classe `is-searching` de la barre : plus de titres de thème ni de raccourcis, tous les trouvés sur une même
  // grille, ceux de rang 0 d'abord par la propriété `order`). Un smiley que le système ne dessine pas (`data-undrawn`) reste caché. Rend le nombre de smileys montrés.
  function filterPicker(root, query) {
    const found = search(query);
    const picker = root.querySelector('.emoji-picker') || root;
    const empty = root.querySelector('.emoji-empty');
    const searching = found !== null;
    root.classList.toggle('is-searching', searching);
    let shown = 0;
    root.querySelectorAll('.emoji-cell').forEach(cell => {
      const emoji = cell.getAttribute('aria-label');
      const rank = found ? found.get(emoji) : 0;
      const visible = !cell.hasAttribute('data-undrawn') && (found === null || found === undefined || rank !== undefined);
      cell.hidden = !visible;
      cell.style.order = found ? String(rank === undefined ? 3 : rank) : '';
      if (visible) shown++;
    });
    if (empty) {
      // Sans noms (le fichier n'a pas pu se charger) la recherche ne trouve rien : tous les smileys restent là et la ligne le dit.
      empty.hidden = !(found === undefined || (searching && shown === 0));
      empty.textContent = found === undefined ? I18n.t('emoji.search.unavailable') : I18n.t('emoji.search.none', { query: String(query).trim() });
    }
    root.querySelectorAll('.emoji-group').forEach(group => { group.hidden = !searching && !group.querySelector('.emoji-cell:not([hidden])'); });
    picker.classList.toggle('is-searching', searching);
    return shown;
  }
  // La grille revient à son état d'ouverture : recherche vide, tous les thèmes, haut de la grille.
  function resetPicker(root) {
    const input = root.querySelector('.emoji-search-input');
    if (input) input.value = '';
    filterPicker(root, '');
    root.scrollTop = 0;
  }
  // Les boutons que l'on voit, dans l'ordre où on les voit (les résultats d'une recherche suivent leur rang puis l'ordre de la grille) : ce que les flèches parcourent.
  function visibleCells(root) {
    const cells = Array.from(root.querySelectorAll('.emoji-cell')).filter(cell => !cell.hidden);
    if (!root.classList.contains('is-searching')) return cells;
    const position = new Map(cells.map((cell, i) => [cell, i]));
    return cells.sort((a, b) => (Number(a.style.order) - Number(b.style.order)) || (position.get(a) - position.get(b)));
  }
  // Fait défiler la grille jusqu'au titre d'un thème, juste sous le haut fixe : par les rectangles, jamais `scrollIntoView` (il ferait défiler la page entière).
  function scrollToTheme(root, key) {
    const group = root.querySelector('.emoji-group[data-theme="' + key + '"]');
    const top = root.querySelector('.emoji-top');
    if (!group || !top) return;
    root.scrollTop += group.getBoundingClientRect().top - top.getBoundingClientRect().bottom - 2;
  }
  // Le raccourci du thème qu'on voit en haut de la grille est souligné (`aria-current`) ; rend sa clé.
  function markCurrentTheme(root) {
    const top = root.querySelector('.emoji-top');
    const line = top ? top.getBoundingClientRect().bottom + 4 : 0;
    let current = '';
    root.querySelectorAll('.emoji-group').forEach(group => {
      if (!group.hidden && group.getBoundingClientRect().top <= line) current = group.dataset.theme;
    });
    if (!current) { const first = root.querySelector('.emoji-group:not([hidden])'); current = first ? first.dataset.theme : ''; }
    root.querySelectorAll('.emoji-theme').forEach(button => {
      if (button.dataset.theme === current) button.setAttribute('aria-current', 'true'); else button.removeAttribute('aria-current');
    });
    return current;
  }

  // Posé par le menu « # » à la place de « #requête » : le smiley d'origine, sélectionné pour que sa grille s'ouvre. Un clic sur une ligne de la liste referme les barres flottantes à la fin
  // de son « mousedown » (js/editor-core.js : un clic hors de l'éditeur et de toute barre) : la grille que cette sélection vient d'ouvrir se refermerait aussitôt. La sélection est donc reposée
  // juste après, quand le clic est fini (même précédent : js/conditional-checkbox.js:insertFromPanel).
  function insertFromPanel(editor, range) {
    const done = editor.chain().focus().insertContentAt(range, { type: 'smartChip', attrs: { kind: KIND, emoji: DEFAULT } }).setNodeSelection(range.from).run();
    if (!done) return false;
    const from = range.from;
    setTimeout(() => {
      if (editor.isDestroyed) return;
      const node = editor.state.doc.nodeAt(from);
      if (node && node.type.name === 'smartChip' && node.attrs.kind === KIND) editor.commands.setNodeSelection(from);
    }, 0);
    return true;
  }

  // Entrée sur un smiley sélectionné met le clavier dans sa grille (sans elle, TipTap couperait le paragraphe devant lui). Dans une extension à part, de priorité haute, pour passer avant les
  // touches de base (même précédent : js/editor-nodes.js:createCalcBadgeKeysExtension).
  function createKeysExtension(Extension) {
    return Extension.create({
      name: 'emojiChipKeys',
      priority: 1000,
      addKeyboardShortcuts() {
        return {
          Enter: ({ editor }) => {
            const picked = editor.state.selection.node;
            if (!picked || picked.type.name !== 'smartChip' || picked.attrs.kind !== KIND || !editor.isEditable) return false;
            return focusPicker();
          },
        };
      },
    });
  }
  // Le bouton du smiley en cours (ou le premier) de la grille ouverte, qui prend le focus ; faux quand aucune grille n'est ouverte.
  function focusPicker() {
    const picker = document.querySelector('.v2-emoji-toolbar.visible');
    const cell = picker && (picker.querySelector('.emoji-cell[aria-pressed="true"]') || picker.querySelector('.emoji-cell'));
    if (!cell) return false;
    cell.focus();
    return true;
  }
  // Les flèches d'une grille : gauche et droite d'un smiley à l'autre, haut et bas d'une rangée à l'autre (le smiley le plus proche en abscisse), Début et Fin aux deux bouts.
  // `cells` : les boutons dans l'ordre. Rend le bouton à focaliser, ou null quand la touche n'en déplace aucun.
  function cellAfterKey(cells, current, key) {
    const index = cells.indexOf(current);
    if (index < 0) return null;
    if (key === 'ArrowRight') return cells[index + 1] || null;
    if (key === 'ArrowLeft') return cells[index - 1] || null;
    if (key === 'Home') return cells[0];
    if (key === 'End') return cells[cells.length - 1];
    if (key !== 'ArrowDown' && key !== 'ArrowUp') return null;
    const here = current.getBoundingClientRect();
    const step = key === 'ArrowDown' ? 1 : -1;
    let target = null;
    for (let i = index + step; i >= 0 && i < cells.length; i += step) {
      const box = cells[i].getBoundingClientRect();
      if (Math.abs(box.top - here.top) < 1) continue;
      // La première rangée rencontrée : on y cherche l'abscisse la plus proche.
      const rowTop = box.top;
      let best = null;
      for (let j = i; j >= 0 && j < cells.length; j += step) {
        const other = cells[j].getBoundingClientRect();
        if (Math.abs(other.top - rowTop) >= 1) break;
        if (!best || Math.abs(other.left - here.left) < Math.abs(best.left - here.left)) best = { cell: cells[j], left: other.left };
      }
      target = best && best.cell;
      break;
    }
    return target;
  }

  return {
    KIND, DEFAULT, GROUPS, SINCE, SEARCH_ROLE, all, normalize, pickerHtml, pickerShellHtml, fillPicker, emojiOfAction, themeOfAction, insertFromPanel, createKeysExtension, focusPicker, cellAfterKey,
    loadNames, namesReady, nameOf, search, labelCells, filterPicker, resetPicker, visibleCells, scrollToTheme, markCurrentTheme, undrawnEmojis,
  };
})();
