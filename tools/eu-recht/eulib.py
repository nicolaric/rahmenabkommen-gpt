"""EU law helpers: German act references, CELEX numbers, downloads from the EU
Publications Office (Cellar) and splitting acts into articles and annexes.

Everything downloaded is cached in .cache/ next to this file.
"""
import io
import json
import threading
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request

import pypdf

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, '.cache')
PDF_CACHE = os.path.join(CACHE, 'pdf')
TXT_CACHE = os.path.join(CACHE, 'txt')
META_CACHE = os.path.join(CACHE, 'meta.json')
for d in (PDF_CACHE, TXT_CACHE):
    os.makedirs(d, exist_ok=True)
_meta = json.load(open(META_CACHE)) if os.path.exists(META_CACHE) else {}


_lock = threading.RLock()


def _save_meta():
    with _lock:
        _save_meta_locked()


def _save_meta_locked():
    tmp = META_CACHE + '.tmp'
    json.dump(dict(_meta), open(tmp, 'w'))
    os.replace(tmp, META_CACHE)


# ------------------------------------------------------------------ references
KIND = (r'(?P<kind>Durchführungsverordnung|Delegierte[nr]?\s+Verordnung|Verordnung|'
        r'Richtlinie|Durchführungsbeschluss(?:es)?|Delegierte[nr]?\s+Beschluss(?:es)?|'
        r'Beschluss(?:es)?|Entscheidung|Durchführungsrichtlinie|Delegierte[nr]?\s+Richtlinie)')
ACT = (KIND + r'\s*(?:\((?P<ns>EU|EG|EWG|Euratom|EGKS)\)\s*)?(?P<nr>Nr\.\s*)?'
       r'(?P<a>\d{1,4})\s*/\s*(?P<b>\d{1,4})(?:\s*/\s*(?P<ns2>EU|EG|EWG|Euratom|EGKS))?')
ACT_RE = re.compile(ACT)

SUB = (r'(?:Absatz|Absätze|Abs\.|Unterabsatz|Unterabsätze|Buchstaben?|Ziffer|Ziffern|'
       r'Nummer|Nummern|Satz|Sätze|Spiegelstrich|Punkt|Punkte)')
NUM = r'\d+[a-z]?'
NON_ACT_AFTER = re.compile(
    r'\s*(?:AEUV|EUV|des Vertrags|der Charta|des Abkommens|des Protokolls|des Übereinkommens|'
    r'der Satzung|des Statuts|der Akte|des Beschlusses Nr)')


def to_celex(kind, ns, nr, a, b, ns2=None):
    k = kind.lower()
    typ = 'L' if 'richtlinie' in k else ('D' if ('beschluss' in k or 'entscheidung' in k) else 'R')
    if nr:
        num, yr = a, b          # "Nr. 492/2011", "Beschluss Nr. 1082/2013/EU"
    elif typ == 'R' and not (len(a) == 4 and int(a) >= 1950):
        num, yr = a, b          # old style regulation without "Nr."
    else:
        yr, num = a, b          # "2004/38/EG", "(EU) 2018/1724"
    if len(yr) == 2:
        yr = ('19' if int(yr) > 50 else '20') + yr
    if len(yr) != 4 or not (1951 <= int(yr) <= 2026) or int(num) == 0:
        return None
    return f'3{yr}{typ}{int(num):04d}'


def act_label(m):
    return re.sub(r'\s+', ' ', m.group(0)).strip()


def parse_units(head, lst):
    """'Artikel 3, 4 Absatz 2 und 7 bis 9' -> ['Art 3', 'Art 4', 'Art 7', 'Art 8', 'Art 9']."""
    annex = head.lower().startswith('anh')
    units, state, pending_range = [], 'art', False
    toks = re.findall(r'\([^()]{0,60}\)|Artikeln?|Anh(?:a|ä)nge?n?|ANHANG|' + SUB +
                      r'|bis|und|oder|sowie|,|' + NUM + r'|[IVXLC]+|\S+', lst)
    for t in toks:
        if t.startswith('('):
            continue
        if re.fullmatch(r'Artikeln?', t):
            state, annex = 'art', False
        elif re.fullmatch(r'Anh(?:a|ä)nge?n?|ANHANG', t):
            state, annex = 'art', True
        elif re.fullmatch(SUB, t):
            state = 'sub'
        elif t == 'bis':
            if state == 'art':
                pending_range = True
        elif t in ('und', 'oder', 'sowie', ','):
            pass
        elif state == 'art' and (re.fullmatch(NUM, t) or (annex and re.fullmatch(r'[IVXLC]+', t))):
            uid = ('Anh ' if annex else 'Art ') + t
            if pending_range and units and not annex:
                lo = re.match(r'\d+', units[-1].split()[1])
                hi = re.match(r'\d+', t)
                if lo and hi and 0 < int(hi.group()) - int(lo.group()) <= 60:
                    units += [f'Art {i}' for i in range(int(lo.group()) + 1, int(hi.group()))]
            units.append(uid)
            pending_range = False
    return units


_TOK = re.compile(r'\([^()]{0,60}\)|[A-Za-zÄÖÜäöüß]+\.?|\d+[a-z]?|,|\S')
_HEAD = re.compile(r'^(Artikeln?|Anh(?:a|ä)nge?n?|ANHANG|ANHÄNGE)$')
_CONJ = {'und', 'oder', 'bis', 'sowie', ','}
_SUBW = re.compile('^' + SUB + '$')
_DERDES = re.compile(r'(?:der|des)\s+(?:geänderten\s+|genannten\s+)?$')
_INT_HEAD = re.compile(r'\b(Artikeln?|Anh(?:a|ä)nge?n?)\s+(?=\d|[IVXLC]+\b)')


def _allowed(tok):
    return (tok in _CONJ or _SUBW.match(tok) or _HEAD.match(tok) or tok.startswith('(')
            or re.fullmatch(r'\d+[a-z]?|[IVXLC]+|[a-z]\)?|[a-z]', tok) is not None)


def _units_before(text, end):
    """The article/annex list that ends right before `end` (where 'der/des' starts)."""
    off = max(0, end - 300)
    win = text[off:end]
    toks = [(m.group(), m.start()) for m in _TOK.finditer(win)]
    start = None
    k = len(toks) - 1
    while k >= 0 and _allowed(toks[k][0]):
        if _HEAD.match(toks[k][0]):
            start = k
        k -= 1
    if start is None:
        return None, None
    head = toks[start][0]
    return parse_units(head, win[toks[start][1] + len(head):]), off + toks[start][1]


def find_refs(text):
    """(external, internal, whole) references in a German EU text.
    external: [(celex, label, [units])], internal: [units], whole: [(celex, label)].
    Linear in the text length (no backtracking regexes over long spans)."""
    text = re.sub(r'\s+', ' ', text)
    text = re.sub(r'-\s(?=[a-zäöü])', '', text)
    ext, whole, spans = [], [], []
    for m in ACT_RE.finditer(text):
        c = to_celex(m.group('kind'), m.group('ns'), m.group('nr'), m.group('a'), m.group('b'), m.group('ns2'))
        if not c:
            continue
        pre = text[max(0, m.start() - 40):m.start()]
        d = _DERDES.search(pre)
        units = None
        if d:
            units, ustart = _units_before(text, m.start() - (len(pre) - d.start()))
        if units:
            ext.append((c, act_label(m), units))
            spans.append((ustart, m.end()))
        else:
            whole.append((c, act_label(m)))
    inside = lambda p: any(a <= p < b for a, b in spans)
    internal = []
    for m in _INT_HEAD.finditer(text):
        if inside(m.start()):
            continue
        pos = m.end()
        for t in _TOK.finditer(text, m.end(), min(len(text), m.end() + 200)):
            if not _allowed(t.group()):
                break
            pos = t.end()
        rest = text[pos:pos + 40]
        if NON_ACT_AFTER.match(rest) or re.match(r'\s*(?:der|des)\s+(?!vorliegenden|dieser|dieses)', rest):
            continue
        internal += parse_units(m.group(1), text[m.end():pos])
    return ext, internal, whole


# ------------------------------------------------------------------ cellar
SPARQL = 'https://publications.europa.eu/webapi/rdf/sparql'


def _sparql(q):
    u = SPARQL + '?' + urllib.parse.urlencode({'query': q})
    for i in range(5):
        try:
            r = urllib.request.urlopen(urllib.request.Request(
                u, headers={'Accept': 'application/sparql-results+json'}), timeout=120)
            return json.load(r)['results']['bindings']
        except Exception:
            time.sleep(5 * (i + 1))
    raise RuntimeError('SPARQL failed')


def consolidated_versions(base):
    key = 'cons:' + base
    if key not in _meta:
        q = f'''PREFIX cdm: <http://publications.europa.eu/ontology/cdm#>
SELECT DISTINCT ?c WHERE {{ ?w cdm:resource_legal_id_celex ?c . FILTER(STRSTARTS(STR(?c),"0{base[1:]}-")) }}'''
        _meta[key] = sorted(b['c']['value'] for b in _sparql(q))
        _save_meta()
    return _meta[key]


def work_info(base):
    """Date and German title of an act; None if the CELEX number is unknown."""
    key = 'info:' + base
    if key not in _meta:
        q = f'''PREFIX cdm: <http://publications.europa.eu/ontology/cdm#>
SELECT ?d ?t WHERE {{ ?w cdm:resource_legal_id_celex "{base}"^^<http://www.w3.org/2001/XMLSchema#string> .
 OPTIONAL {{ ?w cdm:work_date_document ?d }}
 OPTIONAL {{ ?e cdm:expression_belongs_to_work ?w ;
   cdm:expression_uses_language <http://publications.europa.eu/resource/authority/language/DEU> ;
   cdm:expression_title ?t }} }} LIMIT 1'''
        b = _sparql(q)
        _meta[key] = ({'date': b[0].get('d', {}).get('value', ''),
                       'title': b[0].get('t', {}).get('value', '')} if b else None)
        _save_meta()
    return _meta[key]


def pick_version(base, on_date):
    """Latest consolidated version dated <= on_date (YYYYMMDD), else the original act."""
    vs = [v for v in consolidated_versions(base) if v.split('-')[1] <= on_date]
    return vs[-1] if vs else base


def version_date(celex):
    if celex.startswith('0'):
        return celex.split('-')[1]
    info = work_info(celex) or {}
    return (info.get('date') or '').replace('-', '') or '20250630'


def _fetch(url, accept):
    req = urllib.request.Request(url, headers={'Accept': accept, 'Accept-Language': 'deu'})
    try:
        return 200, urllib.request.urlopen(req, timeout=300).read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


def fetch_pdf_bytes(celex):
    """The German PDF of a CELEX number (several parts are merged), or None."""
    url = f'http://publications.europa.eu/resource/celex/{celex}'
    for attempt in range(3):
        try:
            for acc in ['application/pdf', 'application/pdf;type=pdfa1a',
                        'application/pdf;type=pdfa2a', 'application/pdf;type=pdfx']:
                code, data = _fetch(url, acc)
                if code == 200 and data.startswith(b'%PDF'):
                    return data
                if code == 300:
                    links = list(dict.fromkeys(re.findall(rb'href="([^"]+)"', data)))
                    w = pypdf.PdfWriter()
                    for link in links:
                        c2, d2 = _fetch(link.decode(), 'application/pdf')
                        if c2 == 200 and d2.startswith(b'%PDF'):
                            w.append(io.BytesIO(d2))
                    if len(w.pages):
                        buf = io.BytesIO()
                        w.write(buf)
                        return buf.getvalue()
            return None
        except Exception:
            time.sleep(5 * (attempt + 1))
    return None


def fetch_pdf(celex):
    path = os.path.join(PDF_CACHE, celex + '.pdf')
    if os.path.exists(path):
        return path
    missing = path + '.missing'
    if os.path.exists(missing):
        return None
    data = fetch_pdf_bytes(celex)
    if not data:
        open(missing, 'w').close()
        return None
    open(path, 'wb').write(data)
    return path


def pdf_text(celex):
    tpath = os.path.join(TXT_CACHE, celex + '.txt')
    if os.path.exists(tpath):
        return open(tpath).read()
    p = fetch_pdf(celex)
    if not p:
        return None
    t = '\n'.join((pg.extract_text() or '') for pg in pypdf.PdfReader(p).pages)
    open(tpath, 'w').write(t)
    return t


def html_text(celex):
    tpath = os.path.join(TXT_CACHE, celex + '.html.txt')
    if os.path.exists(tpath):
        return open(tpath).read() or None
    from bs4 import BeautifulSoup
    code, data = _fetch(f'http://publications.europa.eu/resource/celex/{celex}', 'text/html')
    t = ''
    if code == 200:
        soup = BeautifulSoup(data, 'html.parser')
        for x in soup(['script', 'style', 'head']):
            x.decompose()
        t = re.sub(r'\n\s*\n+', '\n', soup.get_text('\n'))
        t = re.sub(r'(?s).*?Avis juridique important\s*\|?', '', t, count=1)
    open(tpath, 'w').write(t)
    return t or None


# ------------------------------------------------------------------ splitting
def split_units(text):
    """Split an act's text into [('Präambel'|'Art N'|'Anh X', text)]."""
    t = re.sub(r'[►▼◄]\s*[A-Z]?\d*(?:\s*—+)?|\b[MCAB]\d+\b(?=\s)', ' ', text)
    t = re.sub(r'\n\s*\d{4}[RLD]\d{4} — DE — [\d.]+ — [\d.]+ — \d+\s*\n', '\n', t)
    lines = t.split('\n')
    units, cur, buf = [], 'Präambel', []
    last_art, in_annex, seen = 0, False, set()
    for idx, line in enumerate(lines):
        s = line.strip()
        m = re.fullmatch(r'Artikel\s+(\d+)\s*([a-z]{0,2})', s)
        a = re.fullmatch(r'ANHANG\s*([IVXLC]+)?\s*[A-Z]?', s)
        if m and not in_annex:
            n = int(m.group(1))
            uid = f'Art {n}{m.group(2)}'
            nxt = next((x.strip() for x in lines[idx + 1:idx + 4] if x.strip()), '')
            frag = re.match(r'(Absatz|Unterabsatz|Buchstabe|Nummer|der |des |und |oder |bis |dieser|genannt|vorgesehen)', nxt)
            if uid not in seen and not frag and (0 < n - last_art <= 40 or (n == last_art and m.group(2))):
                units.append((cur, '\n'.join(buf)))
                cur, buf, last_art = uid, [line], n
                seen.add(uid)
                continue
        if a:
            uid = f'Anh {a.group(1)}' if a.group(1) else 'Anh'
            if uid not in seen:
                units.append((cur, '\n'.join(buf)))
                cur, buf, in_annex = uid, [line], True
                seen.add(uid)
                continue
        buf.append(line)
    units.append((cur, '\n'.join(buf)))
    return units
