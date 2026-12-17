"""Tag the package documents in yeos and upload the EU acts from out/.

  .venv/bin/python upload.py            # dry run: shows what would happen
  .venv/bin/python upload.py --apply    # does it

What it does:
1. every document already in the library that is not an EU act gets the tag
   TREATY_TAG ("Verträge"); with the EU-law switch off, the chat only searches
   documents with this tag (VITE_YEOS_TREATY_TAG in ui/.env);
2. uploads out/*.pdf that are not in the library yet and tags them EU_TAG ("EU-Recht");
3. waits until yeos has processed them and lists any that failed.

Settings come from the environment:
  YEOS_API_URL          e.g. https://cloud.yeos.ai/api (the app's EOS_API_URL)
  YEOS_ORGANIZATION_ID
  YEOS_ADMIN_KEY_FILE   file holding an API key with the documents:write or
                        documents:manage scope (default ~/.config/yeos/rahmenabkommen-admin.key);
                        the app's own key can only read.
Files go to the organization library, like the documents already there
(they have no workspace); set YEOS_WORKSPACE_ID to upload into a workspace.
"""
import glob
import json
import os
import sys
import time

import requests

HERE = os.path.dirname(os.path.abspath(__file__))
TREATY_TAG = 'verträge'
EU_TAG = 'eu-recht'
EU_PREFIX = 'EU-Recht – '
BATCH_BYTES = 200 * 1024 * 1024
MAX_FILE_BYTES = 100 * 1024 * 1024

APPLY = '--apply' in sys.argv
api = os.environ.get('YEOS_API_URL', '').rstrip('/')
org = os.environ.get('YEOS_ORGANIZATION_ID', '')
ws = os.environ.get('YEOS_WORKSPACE_ID', '')
key_file = os.path.expanduser(os.environ.get('YEOS_ADMIN_KEY_FILE', '~/.config/yeos/rahmenabkommen-admin.key'))
if not api or not org:
    sys.exit('YEOS_API_URL and YEOS_ORGANIZATION_ID must be set')
if not os.path.exists(key_file):
    sys.exit(f'no API key file at {key_file}')
if os.stat(key_file).st_mode & 0o077:
    sys.exit(f'{key_file} is readable by others: chmod 600 it')
key = open(key_file).read().strip()

s = requests.Session()
s.headers['Authorization'] = f'Bearer {key}'
params = {'organizationId': org}
if ws:
    params['workspaceId'] = ws
base = api if api.endswith('/v1') else api + '/v1'


def call(method, path, **kw):
    for attempt in range(6):
        r = s.request(method, base + path, params={**params, **kw.pop('params', {})}, timeout=600, **kw)
        if r.status_code == 429:
            time.sleep(int(r.headers.get('Retry-After', '20')))
            continue
        if r.status_code >= 400:
            sys.exit(f'{method} {path} -> {r.status_code}: {r.text[:500]}')
        return r.json()
    sys.exit(f'{method} {path}: rate limited')


def list_files():
    out, page = [], 1
    while True:
        d = call('GET', '/files', params={'page': page, 'page_size': 100})
        out += d.get('data', [])
        if len(d.get('data', [])) < 100:
            return out
        page += 1


files = list_files()
by_name = {f['name']: f for f in files}
print(f'{len(files)} documents in the library')

# 1. tag the package documents
treaty = [f for f in files if not f['name'].startswith(EU_PREFIX) and TREATY_TAG not in (f.get('tags') or [])]
print(f'tag "{TREATY_TAG}": {len(treaty)} documents' + ('' if treaty else ' (all tagged)'))
for f in treaty:
    print('   ', f['name'], f.get('tags') or '')
if APPLY and treaty:
    for f in treaty:
        tags = sorted(set(f.get('tags') or []) | {TREATY_TAG})
        call('PATCH', f'/files/{f["id"]}/tags', json={'tags': tags})

# 2. upload the EU acts
pdfs = sorted(glob.glob(os.path.join(HERE, 'out', '*.pdf')))
todo = [p for p in pdfs if os.path.basename(p) not in by_name]
too_big = [p for p in todo if os.path.getsize(p) > MAX_FILE_BYTES]
todo = [p for p in todo if p not in too_big]
print(f'upload: {len(todo)} of {len(pdfs)} EU documents are new'
      f' ({sum(map(os.path.getsize, todo)) / 1e6:.0f} MB)')
for p in too_big:
    print('   too big for yeos (100 MB), skipped:', os.path.basename(p))
uploaded = []
if APPLY:
    batch, size = [], 0
    for p in todo + [None]:
        if p and size + os.path.getsize(p) <= BATCH_BYTES and len(batch) < 10:
            batch.append(p)
            size += os.path.getsize(p)
            continue
        if batch:
            handles = [('files', (os.path.basename(b), open(b, 'rb'), 'application/pdf')) for b in batch]
            d = call('POST', '/files', files=handles)
            for h in handles:
                h[1][1].close()
            uploaded += [x['file']['id'] for x in d.get('successful', [])]
            for x in d.get('failed', []):
                print('   upload failed:', x)
            print(f'   uploaded {len(uploaded)}/{len(todo)}', flush=True)
        batch, size = ([p], os.path.getsize(p)) if p else ([], 0)

# tag every EU document (new and earlier uploads) with EU_TAG only
files = list_files() if APPLY else files
eu = [f for f in files if f['name'].startswith(EU_PREFIX) and (f.get('tags') or []) != [EU_TAG]]
print(f'tag "{EU_TAG}": {len(eu)} documents')
if APPLY and eu:
    ids = [f['id'] for f in eu]
    for i in range(0, len(ids), 100):
        d = call('PATCH', '/files/bulk-tags', json={'file_ids': ids[i:i + 100], 'tags': [EU_TAG]})
        for x in d.get('failed', []):
            print('   tag failed:', x)

# 3. wait for processing
if APPLY and uploaded:
    pending = set(uploaded)
    for _ in range(240):
        status = {f['id']: f.get('status') for f in list_files() if f['id'] in pending}
        pending = {i for i, st in status.items() if st not in ('processed', 'failed')}
        print(f'   processing: {len(pending)} pending', flush=True)
        if not pending:
            break
        time.sleep(30)
    failed = [f['name'] for f in list_files() if f.get('status') == 'failed']
    print('failed in yeos:', json.dumps(failed, ensure_ascii=False, indent=1) if failed else 'none')
if not APPLY:
    print('\ndry run: nothing changed; run with --apply')
