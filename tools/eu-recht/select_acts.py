"""Which EU acts must Switzerland take over under the Paket Schweiz-EU?

Only acts the package texts list in their binding annex sections:
- "Rechtsakte, auf die Bezug genommen wird" (FZA annexes I-III, electricity annexes),
- "Liste der Rechtsakte" (food safety protocol, annex I section 2),
- "integrierte Rechtsakte der Union" (health agreement, annex I).
Not taken over and so left out: what the parties only "berücksichtigen" or
"zur Kenntnis nehmen" (FZA annex II A.2/A.3), and the state aid acts the EU
applies to itself (electricity agreement annex IV).
The EDA overview of the 95 legislative acts is checked against this list; acts
it names that no annex lists as an entry (e.g. land transport) are added from it.

Writes .cache/selection.json.
"""
import json
import os
import re
import sys

import pypdf

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from eulib import ACT_RE, parse_units, to_celex  # noqa: E402

TREATY_DIR = os.path.join(HERE, '..', '..', 'api', 'app', 'data', 'pdfs')
W = r'\s+'


def h(s):
    """Heading pattern that tolerates any whitespace between words."""
    return re.compile(W.join(map(re.escape, s.split())))


ANNEX_HEAD = re.compile(r'\n\s*(?:\d+\s*\n\s*)?ANHANG\s+[IVX]+\s*\n')
END_MARKS = [ANNEX_HEAD, h('GEMEINSAME ERKL'), re.compile(r'\n\s*ANLAGE\s')]

# document -> (binding section start headings, area)
DOCS = {
    '01. ÄP-FZA (DE)': ([h('ABSCHNITT 2 RECHTSAKTE, AUF DIE BEZUG GENOMMEN WIRD'),
                         h('A.1 RECHTSAKTE, AUF DIE BEZUG GENOMMEN WIRD'),
                         h('B. WAHRUNG VON ZUSATZRENTENANSPRÜCHEN')],
                        'Personenfreizügigkeit'),
    '15. Stromabkommen (DE)': ([h('RECHTSAKTE, AUF DIE BEZUG GENOMMEN WIRD'), h('ANHANG V UMWELT')], 'Strom'),
    '16. Prot. Lebensmittelsicherheit (DE)': ([h('ABSCHNITT 2 LISTE DER RECHTSAKTE')], 'Lebensmittelsicherheit'),
    '17. Gesundheitsabkommen (DE)': ([h('INTEGRIERTE RECHTSAKTE DER UNION')], 'Gesundheit'),
}
# within a binding section, these headings end it early
SECTION_END = [h('A.2 RECHTSAKTE, DIE DIE VERTRAGSPARTEIEN BERÜCKSICHTIGEN'),
               h('RECHTSAKTE, DIE DIE VERTRAGSPARTEIEN ZUR KENNTNIS NEHMEN')]

ENTRY = re.compile(r'(?:^|\n)[ \t]*(?:\d{1,3}[ \t]+(?=\d{1,3}\.[ \t]+3))?(?P<marker>\d{1,3}[a-z]?(?:\.\d{1,3}[a-z]?)*\.?|[─‒–—•-])?[ \t]*'
                   r'(?P<celex>3(?: ?\d){4} ?[RLDFH] ?\d{3,5})(?P<suffix>\(\d+\))?(?!\d)[ \t]*:?')
BASIS = re.compile(r'einschlie(?:ss|ß)lich der auf (?:der Grundlage|ihrer Grundlage)')


def binding_ranges(t, starts):
    out = []
    for pat in starts:
        for m in pat.finditer(t):
            end = len(t)
            for e in END_MARKS + SECTION_END:
                n = e.search(t, m.end())
                if n:
                    end = min(end, n.start())
            out.append((m.start(), end))
    return sorted(out)


AMEND_ITEM = re.compile(r'(?:[─‒–—•]\s*(?:3[\d ]{4,6}[RLDFH] ?\d{3,5}\s*:?\s*)?|geändert durch:?\s*|\d\s*:\s*)(?=(?:Durchführungs|Delegierte|Verordnung|Richtlinie|Beschluss|Entscheidung))')


def amendments_named(body):
    """CELEX numbers of the amending acts an entry names in its list items."""
    out = []
    for m in AMEND_ITEM.finditer(body):
        a = ACT_RE.match(body, m.end())
        if a:
            c = to_celex(a['kind'], a['ns'], a['nr'], a['a'], a['b'], a['ns2'])
            if c and c not in out:
                out.append(c)
    return out


def first_act(text):
    m = ACT_RE.search(text)
    if not m:
        return None, None
    return to_celex(m['kind'], m['ns'], m['nr'], m['a'], m['b'], m['ns2']), re.sub(r'\s+', ' ', m.group(0))


selection = []
for doc, (starts, area) in DOCS.items():
    t = '\n'.join((p.extract_text() or '') for p in pypdf.PdfReader(os.path.join(TREATY_DIR, doc + '.pdf')).pages)
    t = re.sub(r'[ \t]+', ' ', t)
    ranges = binding_ranges(t, starts)
    ms = [m for m in ENTRY.finditer(t) if any(a <= m.start() < b for a, b in ranges)]
    cur = None
    for i, m in enumerate(ms):
        end = ms[i + 1].start() if i + 1 < len(ms) else next(b for a, b in ranges if a <= m.start() < b)
        body = re.sub(r'\s+', ' ', t[m.end():end]).strip()
        celex = re.sub(r'\s', '', m['celex'])
        celex = celex[:6] + celex[6:].zfill(4)
        marker = (m['marker'] or '').rstrip('.')
        is_amendment = (not marker[:1].isdigit()) or '.' in marker
        if is_amendment and cur is not None:
            cur['amended_by'].append(celex)
            cur['text'] += ' | ' + body[:3000]
            if BASIS.search(body):
                cur['basis_clause'] = True
            continue
        partial = None
        if body.startswith(('Artikel', 'Anhang')):
            act = ACT_RE.search(body)
            head = body[:act.start()] if act else ''
            hm = re.match(r'(Artikeln?|Anh(?:a|ä)nge?n?)\s+(.*)$', head.strip())
            partial = parse_units(hm.group(1), hm.group(2)) if hm else None
        label_celex, label = first_act(body[:250])
        note = ''
        if label_celex and label_celex != celex and body[:250].find(label or '') < 120:
            note = f'CELEX im Vertragstext {celex}, aus dem Aktnamen {label_celex}'
            celex = label_celex
        cur = {
            'doc': doc, 'area': area, 'num': marker, 'celex': celex, 'note': note,
            'suffix': m['suffix'] or '', 'label': first_act(body)[1] or celex,
            'partial': partial, 'amended_by': [], 'basis_clause': bool(BASIS.search(body)),
            'text': body[:20000],
            'amendments_named': amendments_named(body),
        }
        selection.append(cur)

# EDA overview: the 95 legislative acts
eda = json.load(open(os.path.join(HERE, '.cache', 'eda_acts.json')))
listed = {e['celex'] for e in selection} | {a for e in selection for a in e['amended_by']}
for a in eda:
    if a['celex'] in listed:
        continue
    units = None
    if a['partial']:
        act = ACT_RE.search(a['text'])
        hm = re.match(r'(Artikeln?)\s+(.*)$', a['text'][:act.start()].strip())
        units = parse_units(hm.group(1), hm.group(2)) if hm else None
    selection.append({
        'doc': 'EDA-Übersicht', 'area': a['area'], 'num': '', 'celex': a['celex'], 'suffix': '',
        'label': a['label'], 'partial': units,
        'amended_by': [a['amended_by']['celex']] if a['amended_by'] else [],
        'basis_clause': False, 'text': a['text'], 'amendments_named': [], 'note': 'nur in der EDA-Übersicht als Eintrag',
    })

json.dump(selection, open(os.path.join(HERE, '.cache', 'selection.json'), 'w'), ensure_ascii=False, indent=1)

from collections import Counter  # noqa: E402
print(len(selection), 'entries;', len({e['celex'] + e['suffix'] for e in selection}), 'distinct acts')
print(Counter(e['doc'] for e in selection))
import itertools
for doc, grp in itertools.groupby(selection, key=lambda e: e['doc']):
    nums = [int(e['num']) for e in grp if e['num'].isdigit()]
    gaps = [b for a, b in zip(nums, nums[1:]) if b != a + 1 and b != 1]
    print('number gaps', doc, gaps)
print('notes:', [(e['label'], e['note']) for e in selection if e.get('note')])
print('partial:', [(e['label'], e['partial']) for e in selection if e['partial']])
eda_c = {a['celex'] for a in eda}
print('EDA acts covered:', len(eda_c & ({e['celex'] for e in selection} | {a for e in selection for a in e['amended_by']})), '/', len(eda_c))
