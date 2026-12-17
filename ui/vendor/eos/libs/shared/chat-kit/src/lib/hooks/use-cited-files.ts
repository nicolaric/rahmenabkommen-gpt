import {
  getCitedFilesMetadata,
  type CitedFileMetadata,
} from '@yeos/data-access/api';
import { useEffect, useMemo, useState } from 'react';

type Scope = { organizationId?: string; workspaceId?: string };
type Entry = CitedFileMetadata | 'pending' | 'missing' | 'failed';

// Shared by every answer and source list of the page: a file is asked about
// once per scope.
const known = new Map<string, Entry>();
const listeners = new Set<() => void>();
const cacheKey = ({ organizationId, workspaceId }: Scope, fileId: string) =>
  `${organizationId ?? ''}:${workspaceId ?? ''}:${fileId}`;
const notify = () => {
  for (const listener of listeners) listener();
};

export type CitedFiles = {
  /** Names and types of the cited files, by id, as they arrive. */
  files: Record<string, CitedFileMetadata>;
  /** Some file is still being asked about. */
  loading: boolean;
  /** The last request for some file failed; it is asked again when re-enabled. */
  failed: boolean;
};

export function useCitedFiles(
  fileIds: readonly string[],
  scope: Scope,
  enabled = true,
): CitedFiles {
  const { organizationId, workspaceId } = scope;
  const idsKey = [...new Set(fileIds)].sort().join(',');
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const listener = () => setVersion((current) => current + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  useEffect(() => {
    if (!enabled || !idsKey) return;
    const scope = { organizationId, workspaceId };
    const missing = idsKey.split(',').filter((id) => {
      const entry = known.get(cacheKey(scope, id));
      return entry === undefined || entry === 'failed';
    });
    if (!missing.length) return;
    // Claimed right away, so answers rendered together ask only once.
    for (const id of missing) known.set(cacheKey(scope, id), 'pending');
    getCitedFilesMetadata(missing, organizationId, { workspaceId })
      .then((files) => {
        for (const id of missing) known.set(cacheKey(scope, id), 'missing');
        for (const file of files)
          known.set(cacheKey(scope, file.file_id), file);
      })
      .catch((error) => {
        for (const id of missing) known.set(cacheKey(scope, id), 'failed');
        console.error('Failed to load cited file metadata:', error);
      })
      .finally(notify);
  }, [enabled, idsKey, organizationId, workspaceId]);

  return useMemo(() => {
    const result: CitedFiles = { files: {}, loading: false, failed: false };
    if (!idsKey) return result;
    for (const id of idsKey.split(',')) {
      const entry = known.get(cacheKey({ organizationId, workspaceId }, id));
      if (entry === 'failed') result.failed = true;
      else if (entry === 'pending' || (entry === undefined && enabled))
        result.loading = true;
      else if (entry !== undefined && entry !== 'missing')
        result.files[id] = entry;
    }
    return result;
    // `version` re-reads the module cache once a request returned.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, organizationId, workspaceId, enabled, version]);
}
