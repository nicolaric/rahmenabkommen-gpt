"""Build one PDF per EU act that Switzerland takes over (from .cache/selection.json).

Each act comes in the version the package names: the consolidated version whose
amendment table holds exactly the amending acts listed in the treaty entry, or
the original act if the entry lists none. Later EU amendments are left out.
Entries with the clause "einschliesslich der auf der Grundlage dieser Verordnung
erlassenen ... bis zum 31. Dezember 2024 integrierten Rechtsakte" also take over
Commission amendments published until that date.

Each PDF starts with a cover page: where the package lists the act, which
version, and the entry's wording with the adaptations for Switzerland.

Writes out/*.pdf and out/manifest.json.
"""
import io
import json
import os
import re
import sys
import traceback
from concurrent.futures import ThreadPoolExecutor

import pypdf
from fpdf import FPDF

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import eulib  # noqa: E402
from eulib import ACT_RE, to_celex  # noqa: E402

OUT = os.path.join(HERE, 'out')
os.makedirs(OUT, exist_ok=True)
FONT = '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf'
FONT_B = '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'
BASIS_CUTOFF = '20241231'
# "Artikel 107 ... und Artikel 118 der Verordnung (EU) 2019/6 ... in Verbindung mit deren Artikel 37 Absatz 5"
EXTRA_UNITS = {'32019R0006': ['Art 37']}


def amendment_table(celex):
    """[(M number, amending CELEX, publication date YYYYMMDD, is_commission)] of a consolidated version."""
    p = eulib.fetch_pdf(celex)
    if not p:
        return None
    r = pypdf.PdfReader(p)
    t = '\n'.join((r.pages[i].extract_text() or '') for i in range(min(10, len(r.pages))))
    t = re.sub(r'\s+', ' ', t)
    start = t.find('Geändert durch')
    if start < 0:
        return []
    out = []
    for m in re.finditer(r'►([MA])(\d+)\s*', t[start:]):
        rest = t[start + m.end():start + m.end() + 400]
        if m.group(1) == 'A':
            continue
        a = ACT_RE.match(rest)
        if not a:
            break
        n = int(m.group(2))
        if out and n <= out[-1][0]:
            break
        d = re.search(r'(\d{1,2})\.(\d{1,2})\.(\d{4})', rest[a.end():])
        out.append((n, to_celex(a['kind'], a['ns'], a['nr'], a['a'], a['b'], a['ns2']),
                    f'{d.group(3)}{int(d.group(2)):02d}{int(d.group(1)):02d}' if d else '',
                    'der Kommission' in rest[:a.end() + 60]))
    return out


def choose_version(base, allowed, basis, last_named=None):
    """(CELEX of the version to use, amendments it includes, notes)."""
    notes = []
    versions = eulib.consolidated_versions(base)
    if not versions:
        return base, [], notes
    latest = amendment_table(versions[-1])
    if latest is None:
        return base, [], ['konsolidierte Fassung nicht als PDF verfügbar; Originalfassung']
    ok = lambda e: e[1] in allowed or (basis and e[3] and e[2] and e[2] <= BASIS_CUTOFF)
    if last_named:
        idx = next((i for i, e in enumerate(latest) if e[1] == last_named), None)
        k = idx + 1 if idx is not None else 0
        if idx is None:
            notes.append(f'letzte genannte Änderung {last_named} nicht in der Änderungstabelle')
    else:
        # the last amendment the treaty takes over; earlier EU amendments it does not list are named on the cover
        k = max((i + 1 for i, e in enumerate(latest) if ok(e)), default=0)
    missing = sorted(set(allowed) - {e[1] for e in latest} - {base})
    if missing:
        notes.append('im Vertrag genannt, nicht in der EU-Änderungstabelle: ' + ', '.join(missing))
    if k == 0:
        return base, [], notes
    not_taken = [e[1] for e in latest[:k] if not ok(e)]
    if not_taken:
        notes.append('Diese EU-Fassung enthält auch Änderungen, die der Vertrag nicht aufführt und die die Schweiz '
                     'deshalb nicht übernimmt (im Text mit ►M markiert): ' + ', '.join(
                         f'►M{e[0]} {e[1]}' for e in latest[:k] if not ok(e)))
    if k == len(latest):
        return versions[-1], latest, notes
    # first version that could contain M_k, then step to the one whose table has exactly k entries
    pub = latest[k - 1][2] or '00000000'
    i = next((j for j, v in enumerate(versions) if v.split('-')[1] >= pub), len(versions) - 1)
    sizes = {}

    def size(j):
        if j not in sizes:
            tab = amendment_table(versions[j])
            sizes[j] = len(tab) if tab is not None else -1
        return sizes[j]

    # table sizes grow with the version date: find the last version with at most k entries
    j = i
    if size(j) > k:
        while j > 0 and size(j) > k:
            j -= 1
    else:
        while j + 1 < len(versions) and size(j + 1) <= k:
            j += 1
    if size(j) == k:
        return versions[j], latest[:k], notes
    if not (0 <= size(j) < k):
        return base, [], notes + ['keine passende konsolidierte Fassung; Originalfassung']
    best = j
    tab = amendment_table(versions[best])
    notes.append(f'keine konsolidierte Fassung mit genau den genannten Änderungen; Fassung mit {len(tab)} von {k} verwendet')
    return versions[best], tab, notes


class Cover(FPDF):
    def __init__(self):
        super().__init__(format='A4')
        self.add_font('L', '', FONT)
        self.add_font('L', 'B', FONT_B)
        self.set_margins(20, 18, 20)
        self.set_auto_page_break(True, 18)

    def para(self, text, size=10, style='', gap=2):
        self.set_font('L', style, size)
        self.multi_cell(0, size * 0.5, text, new_x='LMARGIN', new_y='NEXT')
        self.ln(gap)


def fmt_date(d):
    return f'{d[6:8]}.{d[4:6]}.{d[0:4]}' if d and len(d) == 8 else d


def text_pdf(title, units):
    pdf = Cover()
    pdf.add_page()
    pdf.para(title, 13, 'B', 4)
    for uid, txt in units:
        pdf.para(re.sub(r'[\x00-\x08\x0b-\x1f]', '', txt).strip(), 9, '', 3)
    return pdf.output()


def build(act):
    base = act['celex']
    entries = act['entries']
    allowed = set()
    for e in entries:
        allowed |= set(e['amended_by']) | set(e['amendments_named'])
    basis = any(e['basis_clause'] for e in entries)
    last_named = None
    if all(e['doc'] == 'EDA-Übersicht' for e in entries) and entries[0]['amended_by']:
        last_named = entries[0]['amended_by'][0]
    suffix = entries[0].get('suffix', '')
    if suffix:
        version, included, notes = base + suffix, [], []
    else:
        version, included, notes = choose_version(base, allowed, basis, last_named)
    notes = [e['note'] for e in entries if e.get('note')] + notes
    info = eulib.work_info(base) or {}
    title = info.get('title') or act['label']
    partial = entries[0]['partial']
    if partial:
        partial = partial + EXTRA_UNITS.get(base, [])

    # body
    body_bytes, pages_note = None, ''
    src = eulib.fetch_pdf(version)
    if partial:
        txt = eulib.pdf_text(version) if src else eulib.html_text(version)
        units = [(u, t) for u, t in eulib.split_units(txt or '') if u in partial]
        found = [u for u, _ in units]
        lost = [u for u in partial if u not in found]
        if lost:
            notes.append('nicht im Text gefunden: ' + ', '.join(lost))
        body_bytes = text_pdf(f'{act["label"]} – Auszug: ' + ', '.join(found), units)
    elif src:
        body_bytes = open(src, 'rb').read()
    else:
        txt = eulib.html_text(version)
        if not txt:
            return {'celex': base, 'error': 'kein Text verfügbar', 'version': version}
        body_bytes = text_pdf(act['label'], [('', txt)])
        pages_note = 'aus HTML gesetzt'

    # cover
    pdf = Cover()
    pdf.add_page()
    pdf.para('EU-Recht, das die Schweiz mit dem Paket Schweiz-EU übernimmt', 9, '', 1)
    pdf.para(f'{act["label"]}', 15, 'B', 2)
    pdf.para(title, 10, '', 4)
    where = '; '.join(f'{e["doc"]}' + (f', Eintrag {e["num"]}' if e['num'] else '') for e in entries)
    pdf.para('Aufgeführt in: ' + where, 10, '', 2)
    if version in (base, base + suffix):
        fassung = 'Originalfassung (ohne spätere Änderungen)'
    else:
        fassung = (f'Konsolidierte Fassung vom {fmt_date(version.split("-")[1])} ({version}), mit den Änderungen: '
                   + ', '.join(e[1] for e in included))
    pdf.para('Übernommene Fassung: ' + fassung, 10, '', 2)
    pdf.para('Umfang: ' + ('nur ' + ', '.join(partial).replace('Art ', 'Artikel ') if partial else 'ganzer Rechtsakt'), 10, '', 2)
    if basis:
        pdf.para('Der Vertrag übernimmt zusätzlich die auf der Grundlage dieses Rechtsakts erlassenen und bis zum '
                 '31. Dezember 2024 integrierten Rechtsakte. Diese sind hier nicht enthalten, ausser sie ändern den '
                 'Rechtsakt selbst.', 9, '', 2)
    if notes:
        pdf.para('Hinweise: ' + '; '.join(notes), 9, '', 2)
    pdf.ln(2)
    for e in entries:
        pdf.para(f'Wortlaut des Eintrags in {e["doc"]}' + (f' (Nr. {e["num"]})' if e['num'] else '') + ':', 10, 'B', 1)
        txt = re.sub(r'\s+', ' ', e['text'])
        if len(txt) > 8000:
            txt = txt[:8000] + ' […]'
        pdf.para(txt, 8.5, '', 4)

    w = pypdf.PdfWriter()
    w.append(io.BytesIO(pdf.output()))
    w.append(io.BytesIO(body_bytes))
    safe = re.sub(r'[/\\:*?"<>|]', '-', act['label'])
    stand = 'Originalfassung' if version in (base, base + suffix) else 'Stand ' + fmt_date(version.split('-')[1])
    name = f'EU-Recht – {safe}' + (' – Auszug' if partial else '') + f' ({stand}).pdf'
    w.write(os.path.join(OUT, name))
    return {'celex': base, 'file': name, 'version': version, 'pages': len(w.pages), 'area': entries[0]['area'],
            'partial': partial, 'included': [e[1] for e in included], 'basis_clause': basis, 'notes': notes,
            'listed_in': where, 'html': pages_note}


def main():
    sel = json.load(open(os.path.join(HERE, '.cache', 'selection.json')))
    acts = {}
    for e in sel:
        key = e['celex'] + e['suffix']
        acts.setdefault(key, {'celex': e['celex'], 'label': e['label'], 'entries': []})['entries'].append(e)
    only = set(sys.argv[1:])
    todo = [a for k, a in acts.items() if not only or a['celex'] in only]

    def safe_build(a):
        try:
            r = build(a)
            print('ok ' if 'file' in r else 'ERR', a['celex'], r.get('version'), r.get('pages'), r.get('notes') or '', flush=True)
            return r
        except Exception as ex:
            traceback.print_exc()
            return {'celex': a['celex'], 'error': repr(ex)}

    with ThreadPoolExecutor(4) as ex:
        res = list(ex.map(safe_build, todo))
    path = os.path.join(OUT, 'manifest.json')
    old = {r['celex']: r for r in json.load(open(path))} if only and os.path.exists(path) else {}
    old.update({r['celex']: r for r in res})
    json.dump(sorted(old.values(), key=lambda r: r['celex']), open(path, 'w'), ensure_ascii=False, indent=1)
    print('built', sum('file' in r for r in old.values()), 'errors', [r for r in old.values() if 'error' in r])


if __name__ == '__main__':
    main()
