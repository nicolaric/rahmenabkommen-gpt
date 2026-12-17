import {
  apiFetchJson,
  withScope,
  type ApiContextOptions,
} from '@yeos/data-access/shared';
import {
  transcriptionConfigSchema,
  transcriptionResponseSchema,
} from './transcriptions.schemas';
import type {
  TranscriptionConfig,
  TranscriptionResponse,
} from './transcriptions.schemas';

const baseUrl = `${import.meta.env.VITE_API_URL}/transcriptions`;

export async function getTranscriptionConfig(
  organizationId: string,
  options?: ApiContextOptions,
): Promise<TranscriptionConfig> {
  return apiFetchJson(
    withScope(`${baseUrl}/config`, organizationId, options),
    { method: 'GET' },
    { schema: transcriptionConfigSchema },
  );
}

/** Turn a dictated recording into text. The recording is not stored. */
export async function transcribeRecording(
  recording: Blob,
  organizationId: string,
  options?: ApiContextOptions & { prompt?: string },
): Promise<TranscriptionResponse> {
  const formData = new FormData();
  formData.append('file', recording, 'dictation');
  // The text dictated just before, so phrases sent one by one read as one.
  if (options?.prompt) formData.append('prompt', options.prompt);

  return apiFetchJson(
    withScope(baseUrl, organizationId, options),
    { method: 'POST', body: formData },
    { schema: transcriptionResponseSchema },
  );
}
