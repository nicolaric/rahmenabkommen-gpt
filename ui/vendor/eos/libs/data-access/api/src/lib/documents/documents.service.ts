import {
  apiFetch,
  apiFetchJson,
  ApiError,
  checkResponse,
  withScope,
  type ApiContext,
  type ApiContextOptions,
} from '@yeos/data-access/shared';
import {
  bulkDeleteDocumentsRequestSchema,
  citedFileMetadataResponseSchema,
  bulkDownloadDocumentsRequestSchema,
  bulkUpdateDocumentTagsRequestSchema,
  documentChunkListSchema,
  documentPaginationSchema,
  documentRenameRequestSchema,
  documentTagListSchema,
  documentTagsUpdateRequestSchema,
  documentTemplateListSchema,
  documentUploadBatchResponseSchema,
  websiteIngestRequestSchema,
} from './documents.schemas';
import type {
  CitedFileMetadata,
  DocumentChunkList,
  DocumentListFilters,
  DocumentPagination,
  DocumentMetadata,
  DocumentRenameRequest,
  DocumentTagsUpdateRequest,
  DocumentTemplate,
  DocumentUploadBatchResponse,
  WebsiteIngestRequest,
} from './documents.schemas';

const baseUrl = `${import.meta.env.VITE_API_URL}/files`;

export type UploadProgress = {
  loaded: number;
  total: number;
  percent: number;
};

export type UploadProgressHandler = (progress: UploadProgress) => void;

export type UploadDocumentsOptions = ApiContextOptions & {
  force?: boolean;
  asTemplate?: boolean;
  includeInKnowledgeBase?: boolean;
  templateName?: string;
  templateDescription?: string;
};

type FileWithRelativePath = File & {
  webkitRelativePath?: string;
  relativePath?: string;
};

const getUploadFilename = (file: File): string => {
  const fileWithPath = file as FileWithRelativePath;
  return (
    fileWithPath.webkitRelativePath || fileWithPath.relativePath || file.name
  );
};

export async function listDocuments(
  organizationId: string,
  pagination: { page: number; pageSize: number },
  nameContains: string,
  options?: ApiContextOptions & DocumentListFilters,
  context?: ApiContext,
): Promise<DocumentPagination> {
  return apiFetchJson(
    withScope(baseUrl, organizationId, options, {
      page: pagination.page,
      page_size: pagination.pageSize,
      nameContains,
      includeTemplates:
        options?.includeTemplates === false ? 'false' : undefined,
      tags: options?.tags,
      status: options?.status,
      fileType: options?.fileType,
      sort: options?.sort || undefined,
      order: options?.order || undefined,
    }),
    {},
    { ctx: context, schema: documentPaginationSchema },
  );
}

export async function listDocumentTags(
  organizationId: string,
  options?: ApiContextOptions,
  context?: ApiContext,
): Promise<string[]> {
  return apiFetchJson(
    withScope(`${baseUrl}/tags`, organizationId, options),
    {},
    { ctx: context, schema: documentTagListSchema },
  );
}

/**
 * The templates usable in this context: a workspace also gets the
 * organization-wide ones.
 */
export async function listDocumentTemplates(
  organizationId: string,
  options?: ApiContextOptions,
  context?: ApiContext,
): Promise<DocumentTemplate[]> {
  return apiFetchJson(
    withScope(`${baseUrl}/templates`, organizationId, options),
    {},
    { ctx: context, schema: documentTemplateListSchema },
  );
}

export async function patchDocumentTags(
  documentId: string,
  organizationId: string,
  payload: DocumentTagsUpdateRequest,
  options?: ApiContextOptions,
): Promise<DocumentMetadata> {
  return apiFetchJson(
    withScope(`${baseUrl}/${documentId}/tags`, organizationId, options),
    { method: 'PATCH' },
    { body: payload, requestSchema: documentTagsUpdateRequestSchema },
  );
}

export async function renameDocument(
  documentId: string,
  organizationId: string,
  payload: DocumentRenameRequest,
  options?: ApiContextOptions,
): Promise<DocumentMetadata> {
  return apiFetchJson(
    withScope(`${baseUrl}/${documentId}/rename`, organizationId, options),
    { method: 'PATCH' },
    { body: payload, requestSchema: documentRenameRequestSchema },
  );
}

export async function addWebsiteDocument(
  organizationId: string,
  payload: WebsiteIngestRequest,
  options?: UploadDocumentsOptions,
): Promise<DocumentMetadata> {
  return apiFetchJson(
    withScope(`${baseUrl}/website`, organizationId, options, {
      force: options?.force ? 'true' : undefined,
    }),
    { method: 'POST' },
    { body: payload, requestSchema: websiteIngestRequestSchema },
  );
}

export async function uploadDocumentsWithProgress(
  documents: File[] | FileList,
  organizationId: string,
  onProgress?: UploadProgressHandler,
  options?: UploadDocumentsOptions,
): Promise<DocumentUploadBatchResponse> {
  const files = Array.from(documents);
  const formData = new FormData();
  for (const file of files) {
    formData.append('files', file, getUploadFilename(file));
  }

  const url = withScope(baseUrl, organizationId, options, {
    force: options?.force ? 'true' : undefined,
  });

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.withCredentials = true;

    xhr.onload = () => {
      const responseText = xhr.responseText || '';
      let data: unknown = null;
      if (responseText) {
        try {
          data = JSON.parse(responseText);
        } catch {
          data = null;
        }
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(checkResponse(documentUploadBatchResponseSchema, data, url));
        return;
      }
      reject(new ApiError(xhr.status, data));
    };

    xhr.onerror = () => {
      reject(new ApiError(xhr.status || 0, null));
    };

    if (xhr.upload && onProgress) {
      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable) {
          return;
        }
        const percent = Math.round((event.loaded * 100) / event.total);
        onProgress({ loaded: event.loaded, total: event.total, percent });
      };
    }

    if (options?.asTemplate) {
      formData.append('as_template', 'true');
    }
    if (options?.includeInKnowledgeBase) {
      formData.append('include_in_knowledge_base', 'true');
    }
    if (options?.templateName) {
      formData.append('template_name', options.templateName);
    }
    if (options?.templateDescription) {
      formData.append('template_description', options.templateDescription);
    }
    xhr.send(formData);
  });
}

export async function deleteDocument(
  documentId: string,
  organizationId: string,
  options?: ApiContextOptions,
): Promise<void> {
  await apiFetch(
    withScope(`${baseUrl}/${documentId}`, organizationId, options),
    {
      method: 'DELETE',
    },
  );
}

export async function reprocessDocument(
  documentId: string,
  organizationId: string,
  options?: ApiContextOptions,
): Promise<void> {
  await apiFetch(
    withScope(`${baseUrl}/${documentId}/reprocess`, organizationId, options),
    { method: 'POST' },
  );
}

export async function bulkDownloadDocuments(
  documentIds: string[],
  organizationId: string,
  options?: ApiContextOptions,
): Promise<Blob> {
  const response = await apiFetch(
    withScope(`${baseUrl}/bulk-download`, organizationId, options),
    { method: 'POST' },
    {
      body: { file_ids: documentIds },
      requestSchema: bulkDownloadDocumentsRequestSchema,
    },
  );
  return response.blob();
}

export async function bulkDeleteDocuments(
  documentIds: string[],
  organizationId: string,
  options?: ApiContextOptions,
): Promise<void> {
  await apiFetch(
    withScope(`${baseUrl}/bulk-delete`, organizationId, options),
    { method: 'POST' },
    {
      body: { file_ids: documentIds },
      requestSchema: bulkDeleteDocumentsRequestSchema,
    },
  );
}

export async function bulkPatchDocumentTags(
  documentIds: string[],
  organizationId: string,
  tags: string[],
  options?: ApiContextOptions,
): Promise<void> {
  await apiFetch(
    withScope(`${baseUrl}/bulk-tags`, organizationId, options),
    { method: 'PATCH' },
    {
      body: { file_ids: documentIds, tags },
      requestSchema: bulkUpdateDocumentTagsRequestSchema,
    },
  );
}

export const documentChunksQueryKey = (
  organizationId: string,
  documentId: string,
  options?: ApiContextOptions,
) =>
  [
    'document-chunks',
    organizationId,
    options?.workspaceId ?? null,
    documentId,
  ] as const;

export async function listDocumentChunks(
  documentId: string,
  organizationId: string,
  limit = 200,
  options?: ApiContextOptions,
): Promise<DocumentChunkList> {
  return apiFetchJson(
    withScope(`${baseUrl}/${documentId}/chunks`, organizationId, options, {
      limit,
    }),
    {},
    { schema: documentChunkListSchema },
  );
}

/** Where a file opens or downloads, e.g. a document or a file an answer cites. */
export function getDocumentDownloadUrl(
  documentId: string,
  organizationId: string | undefined,
  options?: ApiContextOptions,
): string {
  return withScope(
    `${baseUrl}/${documentId}/download`,
    organizationId,
    options,
  );
}

/**
 * Names and types of the files an answer cites; files the caller may not see
 * are left out.
 */
export async function getCitedFilesMetadata(
  fileIds: string[],
  organizationId: string | undefined,
  options?: ApiContextOptions,
): Promise<CitedFileMetadata[]> {
  const { files } = await apiFetchJson<{ files: CitedFileMetadata[] }>(
    withScope(`${baseUrl}/batch-metadata`, organizationId, options),
    { method: 'POST' },
    { body: { file_ids: fileIds }, schema: citedFileMetadataResponseSchema },
  );
  return files;
}

/** An image the API extracted from a cited document. */
export function citedImageUrl(
  fileId: string,
  imageId: string,
  organizationId: string | undefined,
  options?: ApiContextOptions,
): string {
  return withScope(
    `${baseUrl}/${fileId}/images/${imageId}`,
    organizationId,
    options,
  );
}
