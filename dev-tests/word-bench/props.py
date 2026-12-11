#!/usr/bin/env python3
# Les PROPRIÉTÉS d'un PDF comparées à celles de la référence (LibreOffice ouvre le .docx d'origine), au-delà des mots et des coupures : taille et sens de chaque page, images (nombre,
# place, taille), police de chaque mot (famille, corps, gras, italique, couleur), fonds et traits (tableaux, cadres, filets : nombre, place, couleur). Usage : props.py ref.pdf autre.pdf
# Sortie : un objet JSON { pages, images, fonts, fills, lines, diffs: [...] } ; chaque écart est une phrase qui dit la page, la propriété et les deux valeurs.
import sys, json, re
import pdfplumber

TOL_PT = 3.0  # 4 px

FAMILY = [
    (r'arial|helvetica|liberation ?sans|arimo|nimbus ?sans', 'sans-arial'),
    (r'times|liberation ?serif|tinos|nimbus ?roman', 'serif-times'),
    (r'courier|liberation ?mono|cousine|nimbus ?mono', 'mono-courier'),
    (r'calibri|carlito', 'calibri'),
    (r'cambria|caladea', 'cambria'),
    (r'georgia|gelasio', 'georgia'),
    (r'verdana', 'verdana'), (r'tahoma', 'tahoma'), (r'trebuchet', 'trebuchet'),
    (r'roboto', 'roboto'), (r'dejavu', 'dejavu'), (r'segoe', 'segoe'),
]

def family(name):
    base = re.sub(r'^[A-Z]{6}\+', '', name or '')
    low = base.lower()
    for pat, key in FAMILY:
        if re.search(pat, low):
            return key
    return re.sub(r'[-,_ ]?(bold|italic|oblique|regular|bolditalic|black|light|medium)+.*$', '', low) or low

def flags(name):
    low = (name or '').lower()
    return ('bold' in low or 'black' in low or 'heavy' in low), ('italic' in low or 'oblique' in low)

def color(c):
    if c is None: return 'none'
    if isinstance(c, (int, float)): c = (c,)
    c = tuple(c)
    if len(c) == 1: c = (c[0],) * 3
    if len(c) == 4:  # cmyk
        k = c[3]; c = tuple((1 - x) * (1 - k) for x in c[:3])
    return '%02x%02x%02x' % tuple(max(0, min(255, round(x * 255))) for x in c[:3])

def near(a, b, tol=0.06):
    # deux couleurs « hex » à tol près sur chaque canal (écart de conversion LibreOffice / pdfmake)
    if a == b: return True
    if 'none' in (a, b): return False
    return all(abs(int(a[i:i+2], 16) - int(b[i:i+2], 16)) <= tol * 255 for i in (0, 2, 4))

def words_of(page):
    out = []
    for w in page.extract_words(extra_attrs=['fontname', 'size', 'non_stroking_color'], keep_blank_chars=False, use_text_flow=False):
        out.append(w)
    return out

def join_fills(fills):
    # des fonds de même couleur, sur la même ligne et bout à bout (un surlignage tracé mot à mot par pdfmake, d'un seul tenant dans LibreOffice) ne font qu'un
    fills = sorted(fills, key=lambda f: (f['color'], round(f['top']), f['x0']))
    out = []
    for f in fills:
        last = out[-1] if out else None
        if last and near(last['color'], f['color']) and abs(last['top'] - f['top']) < 1.5 and abs(last['bottom'] - f['bottom']) < 1.5 and f['x0'] <= last['x1'] + 3:
            last['x1'] = max(last['x1'], f['x1'])
        else:
            out.append(dict(f))
    return out

def thin_fills(fills):
    fills = join_fills(fills)
    # un fond contenu dans un autre de même couleur (un surlignage mot à mot sous la trame du paragraphe) ou en double ne se voit pas : écarté
    out = []
    for i, f in enumerate(fills):
        covered = False
        for j, g in enumerate(fills):
            if i == j: continue
            inside = g['x0'] - 1.5 <= f['x0'] and g['x1'] + 1.5 >= f['x1'] and g['top'] - 1.5 <= f['top'] and g['bottom'] + 1.5 >= f['bottom'] and near(f['color'], g['color'])
            same = abs(g['x0'] - f['x0']) < 0.5 and abs(g['x1'] - f['x1']) < 0.5 and abs(g['top'] - f['top']) < 0.5 and abs(g['bottom'] - f['bottom']) < 0.5
            if inside and (not same or j < i): covered = True; break
        if not covered: out.append(f)
    return out

def line_length(lines):
    # longueur des traits après fusion des segments qui se recouvrent sur une même droite : un tableau de pdfmake trace chaque case, LibreOffice une droite
    horizontal, vertical = {}, {}
    for l in lines:
        w, h = l['x1'] - l['x0'], l['bottom'] - l['top']
        if w >= h: horizontal.setdefault(round(l['top'] * 2) / 2, []).append((l['x0'], l['x1']))
        else: vertical.setdefault(round(l['x0'] * 2) / 2, []).append((l['top'], l['bottom']))
    def total(groups):
        t = 0
        for segs in groups.values():
            segs.sort(); cur = None
            for a, b in segs:
                if cur is None: cur = [a, b]
                elif a <= cur[1] + 1: cur[1] = max(cur[1], b)
                else: t += cur[1] - cur[0]; cur = [a, b]
            if cur: t += cur[1] - cur[0]
        return t
    return total(horizontal), total(vertical)

def summarize(pdf):
    info = {'pages': []}
    for page in pdf.pages:
        imgs = [{'x0': i['x0'], 'x1': i['x1'], 'top': i['top'], 'bottom': i['bottom']} for i in page.images]
        fills = []
        for r in page.rects:
            col = color(r.get('non_stroking_color')) if r.get('fill') else None
            if col and col not in ('ffffff',) and (r['x1'] - r['x0']) > 2 and (r['bottom'] - r['top']) > 2:
                fills.append({'x0': r['x0'], 'x1': r['x1'], 'top': r['top'], 'bottom': r['bottom'], 'color': col})
        fills = thin_fills(fills)
        lines = []
        for l in page.lines + [dict(x0=r['x0'], x1=r['x1'], top=r['top'], bottom=r['bottom']) for r in page.rects if min(r['x1'] - r['x0'], r['bottom'] - r['top']) <= 2 and max(r['x1'] - r['x0'], r['bottom'] - r['top']) > 6]:
            lines.append({'x0': l['x0'], 'x1': l['x1'], 'top': l['top'], 'bottom': l['bottom']})
        info['pages'].append({'w': page.width, 'h': page.height, 'images': imgs, 'fills': fills, 'lines': lines, 'words': words_of(page)})
    return info

def match_boxes(a, b):
    # appariement glouton par plus petit écart de coin ; rend (appariés, manquants, en trop)
    used = set(); pairs = []
    for i, x in enumerate(a):
        best = None
        for j, y in enumerate(b):
            if j in used: continue
            d = max(abs(x['x0'] - y['x0']), abs(x['x1'] - y['x1']), abs(x['top'] - y['top']), abs(x['bottom'] - y['bottom']))
            if best is None or d < best[0]: best = (d, j)
        if best: used.add(best[1]); pairs.append((i, best[1], best[0]))
    missing = [i for i in range(len(a)) if i not in [p[0] for p in pairs]]
    extra = [j for j in range(len(b)) if j not in used]
    return pairs, missing, extra

def main(ref_path, other_path):
    with pdfplumber.open(ref_path) as r, pdfplumber.open(other_path) as o:
        R, O = summarize(r), summarize(o)
    diffs = []
    stats = {'pageSizeBad': 0, 'imagesRef': 0, 'imagesMissing': 0, 'imagesExtra': 0, 'imageMoveMax': 0, 'imageSizeMax': 0, 'fillsRef': 0, 'fillsMissing': 0, 'fillsExtra': 0, 'fillMoveMax': 0, 'fillColorBad': 0,
             'linesRef': 0, 'linesMissing': 0, 'linesExtra': 0, 'wordsMatched': 0, 'fontBad': 0, 'sizeBad': 0, 'boldBad': 0, 'italicBad': 0, 'colorBad': 0}
    for n, (pr, po) in enumerate(zip(R['pages'], O['pages']), 1):
        if abs(pr['w'] - po['w']) > 2 or abs(pr['h'] - po['h']) > 2:
            stats['pageSizeBad'] += 1
            diffs.append('p%d taille de page %.0fx%.0f pt (réf) contre %.0fx%.0f' % (n, pr['w'], pr['h'], po['w'], po['h']))
        # images
        pairs, miss, extra = match_boxes(pr['images'], po['images'])
        stats['imagesRef'] += len(pr['images']); stats['imagesMissing'] += len(miss); stats['imagesExtra'] += len(extra)
        for i, j, d in pairs:
            a, b = pr['images'][i], po['images'][j]
            move = max(abs(a['x0'] - b['x0']), abs(a['top'] - b['top']))
            size = max(abs((a['x1'] - a['x0']) - (b['x1'] - b['x0'])), abs((a['bottom'] - a['top']) - (b['bottom'] - b['top'])))
            stats['imageMoveMax'] = max(stats['imageMoveMax'], move); stats['imageSizeMax'] = max(stats['imageSizeMax'], size)
            if move > TOL_PT or size > TOL_PT:
                diffs.append('p%d image à (%.0f,%.0f) %.0fx%.0f (réf) contre (%.0f,%.0f) %.0fx%.0f' % (n, a['x0'], a['top'], a['x1'] - a['x0'], a['bottom'] - a['top'], b['x0'], b['top'], b['x1'] - b['x0'], b['bottom'] - b['top']))
        for i in miss: diffs.append('p%d image absente (réf à %.0f,%.0f %.0fx%.0f)' % (n, pr['images'][i]['x0'], pr['images'][i]['top'], pr['images'][i]['x1'] - pr['images'][i]['x0'], pr['images'][i]['bottom'] - pr['images'][i]['top']))
        for j in extra: diffs.append('p%d image en trop à (%.0f,%.0f)' % (n, po['images'][j]['x0'], po['images'][j]['top']))
        # fonds
        pairs, miss, extra = match_boxes(pr['fills'], po['fills'])
        stats['fillsRef'] += len(pr['fills']); stats['fillsMissing'] += len(miss); stats['fillsExtra'] += len(extra)
        for i, j, d in pairs:
            a, b = pr['fills'][i], po['fills'][j]
            stats['fillMoveMax'] = max(stats['fillMoveMax'], d)
            if not near(a['color'], b['color']):
                stats['fillColorBad'] += 1; diffs.append('p%d fond %s (réf) contre %s' % (n, a['color'], b['color']))
            elif d > TOL_PT:
                diffs.append('p%d fond %s décalé de %.0f pt' % (n, a['color'], d))
        for i in miss: diffs.append('p%d fond %s absent (%.0f,%.0f %.0fx%.0f)' % (n, pr['fills'][i]['color'], pr['fills'][i]['x0'], pr['fills'][i]['top'], pr['fills'][i]['x1'] - pr['fills'][i]['x0'], pr['fills'][i]['bottom'] - pr['fills'][i]['top']))
        # traits
        hr, vr = line_length(pr['lines']); ho, vo = line_length(po['lines'])
        stats['linesRef'] += len(pr['lines'])
        for name, a, b in (('horizontaux', hr, ho), ('verticaux', vr, vo)):
            if abs(a - b) > max(12, 0.12 * a):
                if a > b: stats['linesMissing'] += 1
                else: stats['linesExtra'] += 1
                diffs.append('p%d traits %s : %.0f pt (réf) contre %.0f pt' % (n, name, a, b))
        # mots : appariés dans l'ordre par texte
        wr, wo = pr['words'], po['words']
        j0 = 0
        bad = {'font': 0, 'size': 0, 'bold': 0, 'italic': 0, 'color': 0}; samples = {}
        for a in wr:
            for k in range(j0, min(len(wo), j0 + 6)):
                if wo[k]['text'] == a['text']:
                    b = wo[k]; j0 = k + 1; stats['wordsMatched'] += 1
                    fa, fb = family(a['fontname']), family(b['fontname'])
                    ba, ia = flags(a['fontname']); bb, ib = flags(b['fontname'])
                    if fa != fb: bad['font'] += 1; samples.setdefault('font', '%s→%s (%s)' % (fa, fb, a['text']))
                    if abs(a['size'] - b['size']) > 0.6: bad['size'] += 1; samples.setdefault('size', '%.1f→%.1f (%s)' % (a['size'], b['size'], a['text']))
                    if ba != bb: bad['bold'] += 1; samples.setdefault('bold', '%s→%s (%s)' % (ba, bb, a['text']))
                    if ia != ib: bad['italic'] += 1; samples.setdefault('italic', '%s→%s (%s)' % (ia, ib, a['text']))
                    if not near(color(a.get('non_stroking_color')), color(b.get('non_stroking_color')), 0.12): bad['color'] += 1; samples.setdefault('color', '%s→%s (%s)' % (color(a.get('non_stroking_color')), color(b.get('non_stroking_color')), a['text']))
                    break
        for key, label in (('font', 'fontBad'), ('size', 'sizeBad'), ('bold', 'boldBad'), ('italic', 'italicBad'), ('color', 'colorBad')):
            stats[label] += bad[key]
            if bad[key] > 2: diffs.append('p%d %s différent sur %d mots, ex. %s' % (n, {'font': 'police', 'size': 'corps', 'bold': 'gras', 'italic': 'italique', 'color': 'couleur'}[key], bad[key], samples[key]))
    if len(R['pages']) != len(O['pages']): diffs.append('pages : %d (réf) contre %d' % (len(R['pages']), len(O['pages'])))
    print(json.dumps({'stats': stats, 'diffs': diffs}, ensure_ascii=False))

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
