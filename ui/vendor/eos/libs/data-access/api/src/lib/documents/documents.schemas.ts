import { z } from 'zod';

export const documentMetadataSchema = z.object({
  id: z.string(),
  name: z.string(),
  document_kind: z.enum(['knowledge', 'template']).default('knowledge'),
  include_in_knowledge_base: z.boolean().default(false),
  fileType: z.string().nullable().optional(),
  created_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
  uploaded_by: z.string().nullable().optional(),
  file_size: z.number(),
  source_provider: z.string().nullable().optional(),
  source_id: z.string().nullable().optional(),
  source_url: z.string().nullable().optional(),
  status: z.enum([
    'uploading',
    'uploaded',
    'queued',
    'processing',
    'processed',
    'reprocessing',
    'ready',
    'failed',
    'deleted',
    'empty',
  ]),
  tags: z.array(z.string()).default([]),
});

export const documentTagsUpdateRequestSchema = z.object({
  tags: z.array(z.string()),
});

export const documentRenameRequestSchema = z.object({
  name: z.string().min(1).max(100),
});

export const websiteIngestRequestSchema = z.object({
  url: z.string().min(1).max(2048),
  name: z.string().min(1).max(100).optional(),
  tags: z.array(z.string()).default([]),
});

export const documentTagListSchema = z.array(z.string());

export const documentSortFields = ['name', 'createdAt', 'status'] as const;
export type DocumentSortField = (typeof documentSortFields)[number];
export type DocumentSortOrder = 'asc' | 'desc';
export type DocumentStatus = z.infer<typeof documentMetadataSchema>['status'];

export type DocumentListFilters = {
  tags?: string[];
  status?: DocumentStatus[];
  fileType?: string[];
  includeTemplates?: boolean;
  sort?: DocumentSortField;
  order?: DocumentSortOrder;
};

export type DocumentMetadata = z.infer<typeof documentMetadataSchema>;
export type DocumentTagsUpdateRequest = z.infer<
  typeof documentTagsUpdateRequestSchema
>;
export type DocumentRenameRequest = z.infer<typeof documentRenameRequestSchema>;
export type WebsiteIngestRequest = z.infer<typeof websiteIngestRequestSchema>;

export const documentPaginationSchema = z.object({
  data: z.array(documentMetadataSchema),
  total: z.number(),
  page: z.number(),
  page_size: z.number(),
  total_pages: z.number(),
});

export type DocumentPagination = z.infer<typeof documentPaginationSchema>;

/** A reusable DOCX/DOTX template, with the placeholders found in it. */
export const documentTemplateSchema = z.object({
  id: z.string(),
  file_id: z.string(),
  workspace_id: z.string().nullable().optional(),
  name: z.string(),
  description: z.string().nullable().optional(),
  format: z.string(),
  version: z.number().default(1),
  placeholders: z.array(z.string()).default([]),
  include_in_knowledge_base: z.boolean().default(false),
  created_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
});

export const documentTemplateListSchema = z.array(documentTemplateSchema);

export type DocumentTemplate = z.infer<typeof documentTemplateSchema>;

export const bulkDownloadDocumentsRequestSchema = z.object({
  file_ids: z.array(z.string()).min(1).max(100),
});

export const bulkDeleteDocumentsRequestSchema = z.object({
  file_ids: z.array(z.string()),
});

export type BulkDeleteDocumentsRequest = z.infer<
  typeof bulkDeleteDocumentsRequestSchema
>;

export const bulkUpdateDocumentTagsRequestSchema = z.object({
  file_ids: z.array(z.string()),
  tags: z.array(z.string()),
});

export type BulkUpdateDocumentTagsRequest = z.infer<
  typeof bulkUpdateDocumentTagsRequestSchema
>;

const nullableChunkIdSchema = z
  .preprocess((value) => {
    if (value === undefined || value === null || value === '') {
      return null;
    }

    if (typeof value === 'string') {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : value;
    }

    return value;
  }, z.number().nullable())
  .default(null);

const pageNumbersSchema = z
  .preprocess((value) => {
    if (value === undefined || value === null || value === '') {
      return [];
    }

    let rawValue = value;
    if (typeof value === 'string') {
      try {
        rawValue = JSON.parse(value);
      } catch {
        rawValue = value.split(',');
      }
    }

    const values = Array.isArray(rawValue) ? rawValue : [rawValue];
    return values
      .map((item) => Number(item))
      .filter((item) => Number.isFinite(item));
  }, z.array(z.number()))
  .default([]);

export const documentChunkSchema = z.object({
  redis_id: z.string().nullable().optional(),
  chunk_id: nullableChunkIdSchema,
  content: z.preprocess(
    (value) => (value === undefined || value === null ? '' : value),
    z.coerce.string(),
  ),
  page_numbers: pageNumbersSchema,
  source: z.string().nullable().optional(),
  file_type: z.string().nullable().optional(),
  sheet_name: z.string().nullable().optional(),
  table_id: z.string().nullable().optional(),
  row_start: z.number().nullable().optional(),
  row_end: z.number().nullable().optional(),
  column_names: z.string().nullable().optional(),
  table_declared: z.string().nullable().optional(),
});

export type DocumentChunk = z.infer<typeof documentChunkSchema>;

export const documentChunkListSchema = z.object({
  file_id: z.string(),
  total: z.number(),
  truncated: z.boolean(),
  chunks: z.array(documentChunkSchema),
});

export type DocumentChunkList = z.infer<typeof documentChunkListSchema>;

export const documentUploadFailureSchema = z.object({
  filename: z.string(),
  error: z.string(),
});

export type DocumentUploadFailure = z.infer<typeof documentUploadFailureSchema>;

export const documentUploadSuccessSchema = z.object({
  file: documentMetadataSchema,
  message: z.string().nullable().optional(),
  is_overwrite: z.boolean().optional(),
});

export type DocumentUploadSuccess = z.infer<typeof documentUploadSuccessSchema>;

export const documentUploadBatchResponseSchema = z.object({
  message: z.string(),
  successful: z.array(documentUploadSuccessSchema),
  failed: z.array(documentUploadFailureSchema),
});

export type DocumentUploadBatchResponse = z.infer<
  typeof documentUploadBatchResponseSchema
>;

/** What a cited file is called, for its chip and viewer. */
export const citedFileMetadataSchema = z.object({
  file_id: z.string(),
  name: z.string(),
  fileType: z.string().nullish(),
  source_provider: z.string().nullish(),
  source_url: z.string().nullish(),
});

export type CitedFileMetadata = z.infer<typeof citedFileMetadataSchema>;

export const citedFileMetadataResponseSchema = z.object({
  files: z.array(citedFileMetadataSchema),
});
