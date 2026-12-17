"""Runs inside an eos-api pod (namespace eos), through the yeos service layer:
the same code path as POST /v1/files and PATCH /v1/files/bulk-tags, so files
get stored, deduplicated and queued for indexing as with a normal upload.

  kubectl exec -i -n eos <eos-api pod> -- /app/.venv/bin/python - <mode> [dir] < pod_ingest.py

modes:
  show           list the organization's library with tags and status
  tag-treaties   tag every document that is not an EU act "Verträge"
  reprocess      re-queue every failed document
  no-deltos      turn deltos (documents yeos writes) off for the organization
  upload <dir>   upload <dir>/*.pdf not yet in the library, tag them "EU-Recht"

Files go to the organization library without a workspace, like the documents
already there, uploaded as the person who uploaded the treaty texts.
"""
import asyncio
import glob
import os
import sys
import unicodedata
from uuid import UUID

from db import FileMetadata, close_db, get_db_session, init_db
from sqlalchemy import func, select
from yeos_api_core.config import settings
from yeos_api_documents.files.service import bulk_update_file_tags, reprocess_file, upload_files

ORG = UUID('208ad465-813f-4ec8-ae8a-5f9f8c5adac1')
TREATY_TAG = 'verträge'
EU_TAG = 'eu-recht'
EU_PREFIX = 'EU-Recht – '
REFERENCE_DOC = '01. ÄP-FZA (DE).pdf'


async def library():
    async with get_db_session() as s:
        r = await s.execute(select(FileMetadata).where(FileMetadata.organization_id == ORG, FileMetadata.in_library()))
        return list(r.scalars().all())


def status(f):
    return getattr(f, 'status', None) or getattr(f, 'processing_status', None)


async def main(mode, arg=None):
    await init_db(database_uri=settings.DATABASE_URI, pool_min=1, pool_max=2)
    try:
        await run(mode, arg)
    finally:
        await close_db()


async def run(mode, arg=None):
    files = await library()
    if mode == 'show':
        for f in sorted(files, key=lambda f: f.name):
            print(f.name, '|', f.tags, '|', status(f), '|', f.workspace_id)
        print(len(files), 'files')
    elif mode == 'tag-treaties':
        ids = [f.id for f in files if not f.name.startswith(EU_PREFIX) and TREATY_TAG not in (f.tags or [])]
        ok, failed = await bulk_update_file_tags(file_ids=ids, org_id=ORG, workspace_id=None, tags=[TREATY_TAG])
        print('tagged', len(ok), 'failed', failed)
    elif mode == 'no-deltos':
        from db import Deltos, Organization, ToolsConfig
        async with get_db_session() as s:
            org = await s.get(Organization, ORG)
            print('organization:', org.name)
            print('deltos so far:', await s.scalar(select(func.count()).select_from(Deltos).where(Deltos.organization_id == ORG)))
            row = await s.scalar(select(ToolsConfig).where(ToolsConfig.organization_id == ORG, ToolsConfig.tool_name == 'deltos'))
            if row is None:
                s.add(ToolsConfig(organization_id=ORG, tool_name='deltos', enabled=False, config={}))
            else:
                row.enabled = False
            await s.commit()
            rows = (await s.execute(select(ToolsConfig.tool_name, ToolsConfig.enabled).where(ToolsConfig.organization_id == ORG))).all()
            print('tools_config:', rows)
    elif mode == 'reprocess':
        ref = next(f for f in files if unicodedata.normalize('NFC', f.name) == unicodedata.normalize('NFC', REFERENCE_DOC))
        for f in files:
            if f.status == 'failed':
                await reprocess_file(file_id=f.id, org_id=ORG, reprocessed_by=ref.uploaded_by, workspace_id=None)
                print('re-queued', f.name)
    elif mode == 'upload':
        nfc = lambda x: unicodedata.normalize('NFC', x)
        ref = next(f for f in files if nfc(f.name) == nfc(REFERENCE_DOC))
        have = {nfc(f.name) for f in files}
        paths = [p for p in sorted(glob.glob(os.path.join(arg, '*.pdf'))) if nfc(os.path.basename(p)) not in have]
        print(len(paths), 'new files')
        new_ids = []
        for i in range(0, len(paths), 5):
            batch = paths[i:i + 5]
            handles = [{'filename': os.path.basename(p), 'file_obj': open(p, 'rb'), 'size': os.path.getsize(p)} for p in batch]
            try:
                results, failed = await upload_files(uploaded_files=handles, org_id=ORG, uploaded_by=ref.uploaded_by,
                                                     workspace_id=None)
            finally:
                for h in handles:
                    h['file_obj'].close()
            new_ids += [UUID(str(r.response.id)) for r in results]
            for x in failed:
                print('  failed:', x.filename, x.error)
            print(f'  {i + len(batch)}/{len(paths)} uploaded', flush=True)
        eu_ids = [f.id for f in await library() if f.name.startswith(EU_PREFIX) and (f.tags or []) != [EU_TAG]]
        ok, failed = await bulk_update_file_tags(file_ids=eu_ids, org_id=ORG, workspace_id=None, tags=[EU_TAG])
        print('tagged', len(ok), 'EU documents; failed', failed)


asyncio.run(main(*sys.argv[1:]))
