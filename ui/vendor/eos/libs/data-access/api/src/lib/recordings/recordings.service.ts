import { apiFetchJson, withQuery } from '@yeos/data-access/shared';

export interface RecordingScope {
  organizationId: string;
  workspaceId?: string;
}

export interface RecordingStatus {
  id: string;
  status: 'recording' | 'processing' | 'completed' | 'failed';
  chunk_count: number;
  audio_file_id: string | null;
  transcript_file_id: string | null;
}

export function recordingRequest<T>(
  scope: RecordingScope,
  path: string,
  init?: RequestInit,
): Promise<T> {
  return apiFetchJson<T>(
    withQuery(`${import.meta.env.VITE_API_URL}/recordings${path}`, {
      organizationId: scope.organizationId,
      workspaceId: scope.workspaceId,
    }),
    init ?? { method: 'GET' },
  );
}
