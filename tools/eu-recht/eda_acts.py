"""The 95 EU legislative acts of the EDA overview ("Übersicht EU-Gesetzgebungsakte
Paket Schweiz-EU"), with the act that last amended them, as .cache/eda_acts.json."""
import json
import os
import re
import sys

import pypdf

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from eulib import ACT_RE, to_celex  # noqa: E402

PDF = '/home/nicola/projects/rahmenabkommen-gpt/api/app/data/pdfs/Übersicht EU-Gesetzgebungsakte Paket Schweiz-EU.pdf'

pages = [p.extract_text() or '' for p in pypdf.PdfReader(PDF).pages]
t = '\n'.join(pages)
t = re.sub(r'Eidgenössisches Departement für auswärtige Angelegenheiten EDA\s*\d+\s*', ' ', t)
t = re.sub(r'(Stabilisierungsteil|Weiterentwicklungsteil)\s*Verhandlungs-\s*gruppe\s*EU-Gesetzgebungsakte', ' ', t)
t = re.sub(r'-\n(?=[a-zäöü])', '', t)
t = re.sub(r'\s+', ' ', t)
body = t[t.find('2 Staatliche Beihilfen 1.'):]

# Group headers ("3 PFZ-Zuwanderung") and their subtotals delimit the areas
area_of = []
for m in re.finditer(r'Zwischentotal ([^:]+):', body):
    area_of.append((m.start(), m.group(1).strip()))


def area(pos):
    for end, name in area_of:
        if pos < end:
            return name
    return '?'


parts = list(re.finditer(r'(?:(?<=\s)|^)(\d{1,2})\.\s+(?=Verordnung|Richtlinie|Beschluss|Durchführungs|Delegierte|Artikel)', body))
acts = []
for i, m in enumerate(parts):
    end = parts[i + 1].start() if i + 1 < len(parts) else len(body)
    text = re.split(r'Zwischentotal', body[m.end():end])[0].strip()
    first = ACT_RE.search(text)
    base = to_celex(first.group('kind'), first.group('ns'), first.group('nr'), first.group('a'), first.group('b'), first.group('ns2'))
    partial = text.startswith('Artikel')
    amended = None
    am = re.search(r'zuletzt geändert durch (.*)$', text)
    if am:
        a2 = ACT_RE.search(am.group(1))
        if a2:
            d = re.search(r'\(ABl\.[^)]*?vom (\d{1,2})[./](\d{1,2})[./](\d{4})', am.group(1))
            amended = {
                'celex': to_celex(a2.group('kind'), a2.group('ns'), a2.group('nr'), a2.group('a'), a2.group('b'), a2.group('ns2')),
                'label': re.sub(r'\s+', ' ', a2.group(0)),
                'published': f'{d.group(3)}{int(d.group(2)):02d}{int(d.group(1)):02d}' if d else None,
            }
    acts.append({
        'area': area(m.start()), 'celex': base, 'label': re.sub(r'\s+', ' ', first.group(0)),
        'partial': partial, 'amended_by': amended, 'text': text,
    })

os.makedirs(os.path.join(os.path.dirname(__file__), '.cache'), exist_ok=True)
json.dump(acts, open(os.path.join(os.path.dirname(__file__), '.cache', 'eda_acts.json'), 'w'), ensure_ascii=False, indent=1)
from collections import Counter
print(len(acts), 'acts;', dict(Counter(a['area'] for a in acts)))
print('missing amendment date:', [a['label'] for a in acts if a['amended_by'] and not a['amended_by']['published']])
