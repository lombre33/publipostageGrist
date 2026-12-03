#!/usr/bin/env python3
# Écrit la liste des smileys de la puce « Smiley » et leurs noms (3/12, demande d'Antoine : « un champ de recherche par nom en haut de la fenêtre des emoji », « il en manque beaucoup ») :
#
#  1. js/emoji-chip.js, entre les deux repères `emoji-list:début` et `emoji-list:fin` : `GROUPS` (huit thèmes, un smiley par case de la grille, dans l'ordre d'Unicode) et `SINCE` (les smileys
#     plus récents qu'Emoji 12 : une police de système plus ancienne les dessine en case vide, la grille les cache alors, voir EmojiChip.hiddenCells).
#  2. js/emoji-names.js : le nom français et le nom anglais de chaque smiley, et leurs mots-clés, que la recherche lit (chargé à la première ouverture de la grille, js/emoji-chip.js:loadNames).
#
# Ce qui est offert : les emoji d'UN SEUL caractère Unicode (avec ou sans le sélecteur de variante U+FE0F), que PPSymbols sait dessiner dans le PDF (js/pdf-fonts-symbols.js, relancer
# dev-tests/build-pdf-fonts-fallback.py après ce script). Ni les suites (familles, couples, métiers, drapeaux de pays, touches : aucune police ne les dessine en PDF), ni les teintes de peau.
#
# Sources : Emojibase 18.0.0 (licence MIT, github.com/milesj/emojibase) qui reprend les noms et mots-clés d'Unicode CLDR (licence Unicode, https://www.unicode.org/license.txt), via jsDelivr.
# Leur empreinte SHA-256 est vérifiée avant tout (SOURCES) : un fichier qui a changé arrête le script. Les polices sont celles de build-pdf-fonts-fallback.py (mêmes empreintes).
#
# Usage (fontTools n'est pas un prérequis du dépôt : seulement de ce script) :
#   python3 -m pip install fonttools
#   python3 dev-tests/build-emoji-names.py [--cache DOSSIER]
#   python3 dev-tests/build-pdf-fonts-fallback.py [--cache DOSSIER]
import argparse
import hashlib
import importlib.util
import json
import os
import re
import sys
import tempfile
import urllib.request

from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))
JS = os.path.normpath(os.path.join(HERE, '..', 'js'))
EMOJIBASE = '18.0.0'
URL = 'https://cdn.jsdelivr.net/npm/emojibase-data@%s/%%s/data.json' % EMOJIBASE
SOURCES = {
    'en': 'f8c561877ac08c3a33c96d1c02fd064b1dfbe24ddce8b6fd243ecb346ce96913',
    'fr': 'cc3a46bc4bf443823325ac30cfbd77484d6c355e2643f9794a93361e29114cb7',
}

# Groupe d'Emojibase -> thème de la grille. Le groupe 2 (teintes de peau et cheveux) n'est pas un smiley ; les drapeaux d'un caractère (🏁 🚩 🎌 🏴 🏳️) suivent les symboles.
THEMES = [
    ('faces', [0], '😀'),
    ('people', [1], '👋'),
    ('animals', [3], '🐻'),
    ('food', [4], '🍎'),
    ('travel', [5], '✈️'),
    ('activities', [6], '⚽'),
    ('objects', [7], '💡'),
    ('symbols', [8, 9], '🔣'),
]
# Les smileys d'Emoji 13 et suivants : d'abord cachés quand la police du système ne les dessine pas.
FIRST_RECENT = 13

START = '  // emoji-list:début (écrit par dev-tests/build-emoji-names.py : ne pas modifier à la main)'
END = '  // emoji-list:fin'


def load_build_module():
    spec = importlib.util.spec_from_file_location('build_pdf_fonts_fallback', os.path.join(HERE, 'build-pdf-fonts-fallback.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def fetch_data(lang, cache):
    local = os.path.join(cache, 'emojibase-%s-%s.json' % (EMOJIBASE, lang))
    if not os.path.exists(local):
        print('téléchargement', URL % lang)
        with urllib.request.urlopen(URL % lang, timeout=120) as response:
            data = response.read()
        with open(local, 'wb') as f:
            f.write(data)
    with open(local, 'rb') as f:
        raw = f.read()
    digest = hashlib.sha256(raw).hexdigest()
    if digest != SOURCES[lang]:
        sys.exit('%s : empreinte %s, attendue %s - la source a changé (relire la différence puis mettre SOURCES à jour)' % (local, digest, SOURCES[lang]))
    return json.loads(raw.decode('utf-8'))


def drawable_codepoints(build, cache):
    """Les caractères que PPSymbols pourra dessiner : ceux d'une des polices de sources du PDF (build-pdf-fonts-fallback.py:PRIORITY)."""
    covered = set()
    for key in build.PRIORITY:
        covered |= set(TTFont(build.fetch(key, cache)).getBestCmap().keys())
    return covered


def clean(text):
    # Pas de séparateur de champ ni de saut de ligne dans un nom ou un mot-clé (le fichier les sépare par `|` et `;`).
    return re.sub(r'[|;\n]', ' ', text).strip().lower()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', default=os.path.join(tempfile.gettempdir(), 'pp-font-sources'), help='dossier des sources téléchargées')
    args = parser.parse_args()
    os.makedirs(args.cache, exist_ok=True)

    build = load_build_module()
    covered = drawable_codepoints(build, args.cache)
    en = fetch_data('en', args.cache)
    fr = {entry['hexcode']: entry for entry in fetch_data('fr', args.cache)}

    group_of = {}
    for key, ids, _ in THEMES:
        for gid in ids:
            group_of[gid] = key
    by_theme = {key: [] for key, _, _ in THEMES}
    skipped = []
    for entry in en:
        gid = entry.get('group')
        if gid not in group_of:
            continue
        chars = entry['emoji'].replace('️', '')
        # Un seul caractère Unicode, que le PDF sait dessiner.
        if len(chars) != 1 or ord(chars) not in covered:
            skipped.append(entry)
            continue
        by_theme[group_of[gid]].append(entry)
    # Dans le thème des symboles, les symboles d'abord puis les drapeaux : l'ordre d'Emojibase suit déjà les groupes.
    for key, _, _ in THEMES:
        by_theme[key].sort(key=lambda e: (e['group'], e['order']))

    lines = [START, '  const GROUPS = [']
    recent = {}
    total = 0
    for key, _, icon in THEMES:
        entries = by_theme[key]
        total += len(entries)
        lines.append("    { key: '%s', i18nKey: 'emoji.group.%s', icon: '%s', emojis: '%s'.split(' ') }," % (key, key, icon, ' '.join(e['emoji'] for e in entries)))
        for e in entries:
            if int(e.get('version', 0)) >= FIRST_RECENT:
                recent.setdefault(int(e['version']), []).append(e['emoji'])
    lines.append('  ];')
    lines.append('  // Les smileys d\'Emoji 13 et suivants, par version : la grille cache ceux que le système ne dessine pas (une case vide ne se choisit pas).')
    lines.append('  const SINCE = {')
    for version in sorted(recent):
        lines.append("    %d: '%s'.split(' ')," % (version, ' '.join(recent[version])))
    lines.append('  };')
    lines.append(END)
    block = '\n'.join(lines)

    path = os.path.join(JS, 'emoji-chip.js')
    with open(path, encoding='utf-8') as f:
        text = f.read()
    pattern = re.compile(re.escape(START) + r'.*?' + re.escape(END), re.S)
    if pattern.search(text):
        text = pattern.sub(lambda m: block, text)
    else:
        # Première fois : remplace l'ancienne `const GROUPS = [ … ];`.
        old = re.compile(r'  const GROUPS = \[\n.*?\n  \];', re.S)
        if not old.search(text):
            sys.exit('js/emoji-chip.js : ni les repères ni `const GROUPS = [` trouvés')
        text = old.sub(lambda m: block, text, count=1)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(text)
    print('écrit', path, total, 'smileys,', {k: len(v) for k, v in by_theme.items()}, 'récents :', {k: len(v) for k, v in recent.items()})

    # Les noms : « nom français | mots-clés français | nom anglais | mots-clés anglais » (mots-clés séparés par `;`).
    out = ['// Les noms des smileys de la puce « Smiley », en français et en anglais, avec leurs mots-clés : ce que lit la recherche de la grille (js/emoji-chip.js:search).',
           '// Générée par dev-tests/build-emoji-names.py (à relancer pour la modifier : la liste des smileys, les sources et leur empreinte y sont). Chargée à la première ouverture de la grille',
           "// (balise inerte d'index.html), pas au démarrage. Une ligne par smiley : « nom français | mots-clés français | nom anglais | mots-clés anglais », les mots-clés séparés par `;`.",
           '// Sources : Emojibase %s (licence MIT, Copyright (c) 2017-2019 Miles Johnson), qui reprend les noms et mots-clés d\'Unicode CLDR (licence Unicode, https://www.unicode.org/license.txt).' % EMOJIBASE,
           'const EmojiNames = (function () {',
           '  const byEmoji = {']
    count = 0
    for key, _, _ in THEMES:
        for e in by_theme[key]:
            f = fr.get(e['hexcode']) or {}
            row = '|'.join([clean(f.get('label', '')), ';'.join(clean(t) for t in f.get('tags', [])), clean(e['label']), ';'.join(clean(t) for t in e.get('tags', []))])
            out.append("    '%s': '%s'," % (e['emoji'], row.replace('\\', '\\\\').replace("'", "\\'")))
            count += 1
    out.append('  };')
    out.append('  return { byEmoji };')
    out.append('})();')
    names = os.path.join(JS, 'emoji-names.js')
    with open(names, 'w', encoding='utf-8') as f:
        f.write('\n'.join(out) + '\n')
    print('écrit', names, count, 'smileys,', os.path.getsize(names), 'octets')
    if skipped:
        print('non offerts (suite de caractères ou sans dessin PDF) :', len(skipped))


if __name__ == '__main__':
    main()
