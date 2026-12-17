import {
  apiFetchJson,
  withQuery,
  type ApiContext,
} from '@yeos/data-access/shared';
import type {
  ExternalTool,
  ExternalToolCreateRequest,
  ExternalToolDeleteResponse,
  ExternalToolListResponse,
  ExternalToolUpdateRequest,
  ExternalToolCollection,
  ExternalToolCollectionListResponse,
  ExternalToolCollectionCreateRequest,
  ExternalToolCollectionUpdateRequest,
  ExternalToolOAuth2StartRequest,
  OpenAPIImportPreviewResponse,
  OpenAPIImportRequest,
  OpenAPIImportResponse,
  ExternalToolBulkUpdateRequest,
  ExternalToolBulkUpdateResponse,
} from './external-tools.schemas';
import {
  externalToolCreateRequestSchema,
  externalToolDeleteResponseSchema,
  externalToolListResponseSchema,
  externalToolSchema,
  externalToolUpdateRequestSchema,
  externalToolCollectionListResponseSchema,
  externalToolCollectionSchema,
  externalToolCollectionCreateRequestSchema,
  externalToolCollectionUpdateRequestSchema,
  externalToolOAuth2StartRequestSchema,
  externalToolOAuth2StartResponseSchema,
  openAPIImportPreviewResponseSchema,
  openAPIImportRequestSchema,
  openAPIImportResponseSchema,
  externalToolBulkUpdateRequestSchema,
  externalToolBulkUpdateResponseSchema,
} from './external-tools.schemas';

const baseUrl = `${import.meta.env.VITE_API_URL}/external-tools`;

export async function listExternalTools(
  organizationId: string,
  context?: ApiContext,
): Promise<ExternalToolListResponse> {
  return apiFetchJson(
    withQuery(baseUrl, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: externalToolListResponseSchema },
  );
}

export async function getExternalTool(
  organizationId: string,
  toolId: string,
  context?: ApiContext,
): Promise<ExternalTool> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${toolId}`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: externalToolSchema },
  );
}

export async function createExternalTool(
  organizationId: string,
  payload: ExternalToolCreateRequest,
  context?: ApiContext,
): Promise<ExternalTool> {
  return apiFetchJson(
    withQuery(baseUrl, { organizationId }),
    { method: 'POST' },
    {
      ctx: context,
      requestSchema: externalToolCreateRequestSchema,
      schema: externalToolSchema,
      body: payload,
    },
  );
}

export async function updateExternalTool(
  organizationId: string,
  toolId: string,
  payload: ExternalToolUpdateRequest,
  context?: ApiContext,
): Promise<ExternalTool> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${toolId}`, { organizationId }),
    { method: 'PATCH' },
    {
      ctx: context,
      requestSchema: externalToolUpdateRequestSchema,
      schema: externalToolSchema,
      body: payload,
    },
  );
}

export async function deleteExternalTool(
  organizationId: string,
  toolId: string,
  context?: ApiContext,
): Promise<ExternalToolDeleteResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${toolId}`, { organizationId }),
    { method: 'DELETE' },
    { ctx: context, schema: externalToolDeleteResponseSchema },
  );
}

export async function listExternalToolCollections(
  organizationId: string,
  context?: ApiContext,
): Promise<ExternalToolCollectionListResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/collections`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: externalToolCollectionListResponseSchema },
  );
}

export async function getExternalToolCollection(
  organizationId: string,
  collectionId: string,
  context?: ApiContext,
): Promise<ExternalToolCollection> {
  return apiFetchJson(
    withQuery(`${baseUrl}/collections/${collectionId}`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: externalToolCollectionSchema },
  );
}

export async function createExternalToolCollection(
  organizationId: string,
  payload: ExternalToolCollectionCreateRequest,
  context?: ApiContext,
): Promise<ExternalToolCollection> {
  return apiFetchJson(
    withQuery(`${baseUrl}/collections`, { organizationId }),
    { method: 'POST' },
    {
      ctx: context,
      requestSchema: externalToolCollectionCreateRequestSchema,
      schema: externalToolCollectionSchema,
      body: payload,
    },
  );
}

export async function updateExternalToolCollection(
  organizationId: string,
  collectionId: string,
  payload: ExternalToolCollectionUpdateRequest,
  context?: ApiContext,
): Promise<ExternalToolCollection> {
  return apiFetchJson(
    withQuery(`${baseUrl}/collections/${collectionId}`, { organizationId }),
    { method: 'PATCH' },
    {
      ctx: context,
      requestSchema: externalToolCollectionUpdateRequestSchema,
      schema: externalToolCollectionSchema,
      body: payload,
    },
  );
}

export async function startExternalToolCollectionOAuth2(
  organizationId: string,
  collectionId: string,
  payload: ExternalToolOAuth2StartRequest = {},
  context?: ApiContext,
): Promise<{ authorization_url: string }> {
  return apiFetchJson(
    withQuery(`${baseUrl}/collections/${collectionId}/oauth2/start`, {
      organizationId,
    }),
    { method: 'POST' },
    {
      ctx: context,
      requestSchema: externalToolOAuth2StartRequestSchema,
      schema: externalToolOAuth2StartResponseSchema,
      body: payload,
    },
  );
}

export async function deleteExternalToolCollection(
  organizationId: string,
  collectionId: string,
  context?: ApiContext,
): Promise<ExternalToolDeleteResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/collections/${collectionId}`, { organizationId }),
    { method: 'DELETE' },
    { ctx: context, schema: externalToolDeleteResponseSchema },
  );
}

export async function previewOpenAPIImport(
  organizationId: string,
  payload: OpenAPIImportRequest,
  context?: ApiContext,
): Promise<OpenAPIImportPreviewResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/import-openapi/preview`, { organizationId }),
    { method: 'POST' },
    {
      ctx: context,
      requestSchema: openAPIImportRequestSchema,
      schema: openAPIImportPreviewResponseSchema,
      body: payload,
    },
  );
}

export async function importOpenAPI(
  organizationId: string,
  payload: OpenAPIImportRequest,
  context?: ApiContext,
): Promise<OpenAPIImportResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/import-openapi`, { organizationId }),
    { method: 'POST' },
    {
      ctx: context,
      requestSchema: openAPIImportRequestSchema,
      schema: openAPIImportResponseSchema,
      body: payload,
    },
  );
}

export async function bulkUpdateToolsInCollection(
  organizationId: string,
  collectionId: string,
  payload: ExternalToolBulkUpdateRequest,
  context?: ApiContext,
): Promise<ExternalToolBulkUpdateResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/collections/${collectionId}/tools`, {
      organizationId,
    }),
    { method: 'PATCH' },
    {
      ctx: context,
      requestSchema: externalToolBulkUpdateRequestSchema,
      schema: externalToolBulkUpdateResponseSchema,
      body: payload,
    },
  );
}
