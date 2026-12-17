import {
  apiFetchJson,
  withQuery,
  type ApiContext,
} from '@yeos/data-access/shared';
import type {
  PredefinedAgentTemplateCreateRequest,
  PredefinedAgentTemplateListResponse,
  PredefinedAgentTemplateOrgListResponse,
  PredefinedAgentTemplateVersionRequest,
  PredefinedAgentTemplateVersion,
  PredefinedExternalToolTemplateCreateRequest,
  PredefinedExternalToolTemplateListResponse,
  PredefinedExternalToolTemplateOrgListResponse,
  PredefinedExternalToolTemplateVersionRequest,
  PredefinedExternalToolTemplateVersion,
  PredefinedOrgState,
  PredefinedOrgStateUpdateRequest,
  PredefinedTemplateDeleteResponse,
} from './predefined.schemas';
import {
  predefinedAgentTemplateCreateRequestSchema,
  predefinedAgentTemplateListResponseSchema,
  predefinedAgentTemplateOrgListResponseSchema,
  predefinedAgentTemplateVersionRequestSchema,
  predefinedAgentTemplateVersionSchema,
  predefinedExternalToolTemplateCreateRequestSchema,
  predefinedExternalToolTemplateListResponseSchema,
  predefinedExternalToolTemplateOrgListResponseSchema,
  predefinedExternalToolTemplateVersionRequestSchema,
  predefinedExternalToolTemplateVersionSchema,
  predefinedOrgStateSchema,
  predefinedOrgStateUpdateRequestSchema,
  predefinedTemplateDeleteResponseSchema,
} from './predefined.schemas';

const adminBaseUrl = `${import.meta.env.VITE_API_URL}/admin/predefined`;
const orgBaseUrl = `${import.meta.env.VITE_API_URL}/predefined`;

export async function listPredefinedAgentTemplates(
  context?: ApiContext,
): Promise<PredefinedAgentTemplateListResponse> {
  return apiFetchJson(
    `${adminBaseUrl}/agents/templates`,
    { method: 'GET' },
    { ctx: context, schema: predefinedAgentTemplateListResponseSchema },
  );
}

export async function createPredefinedAgentTemplate(
  payload: PredefinedAgentTemplateCreateRequest,
  context?: ApiContext,
): Promise<PredefinedAgentTemplateVersion> {
  return apiFetchJson(
    `${adminBaseUrl}/agents/templates`,
    { method: 'POST' },
    {
      ctx: context,
      requestSchema: predefinedAgentTemplateCreateRequestSchema,
      schema: predefinedAgentTemplateVersionSchema,
      body: payload,
    },
  );
}

export async function publishPredefinedAgentTemplateVersion(
  templateId: string,
  payload: PredefinedAgentTemplateVersionRequest,
  context?: ApiContext,
): Promise<PredefinedAgentTemplateVersion> {
  return apiFetchJson(
    `${adminBaseUrl}/agents/templates/${templateId}/versions`,
    { method: 'POST' },
    {
      ctx: context,
      requestSchema: predefinedAgentTemplateVersionRequestSchema,
      schema: predefinedAgentTemplateVersionSchema,
      body: payload,
    },
  );
}

export async function deletePredefinedAgentTemplate(
  templateId: string,
  context?: ApiContext,
): Promise<PredefinedTemplateDeleteResponse> {
  return apiFetchJson(
    `${adminBaseUrl}/agents/templates/${templateId}`,
    { method: 'DELETE' },
    { ctx: context, schema: predefinedTemplateDeleteResponseSchema },
  );
}

export async function listPredefinedExternalToolTemplates(
  context?: ApiContext,
): Promise<PredefinedExternalToolTemplateListResponse> {
  return apiFetchJson(
    `${adminBaseUrl}/external-tools/templates`,
    { method: 'GET' },
    { ctx: context, schema: predefinedExternalToolTemplateListResponseSchema },
  );
}

export async function createPredefinedExternalToolTemplate(
  payload: PredefinedExternalToolTemplateCreateRequest,
  context?: ApiContext,
): Promise<PredefinedExternalToolTemplateVersion> {
  return apiFetchJson(
    `${adminBaseUrl}/external-tools/templates`,
    { method: 'POST' },
    {
      ctx: context,
      requestSchema: predefinedExternalToolTemplateCreateRequestSchema,
      schema: predefinedExternalToolTemplateVersionSchema,
      body: payload,
    },
  );
}

export async function publishPredefinedExternalToolTemplateVersion(
  templateId: string,
  payload: PredefinedExternalToolTemplateVersionRequest,
  context?: ApiContext,
): Promise<PredefinedExternalToolTemplateVersion> {
  return apiFetchJson(
    `${adminBaseUrl}/external-tools/templates/${templateId}/versions`,
    { method: 'POST' },
    {
      ctx: context,
      requestSchema: predefinedExternalToolTemplateVersionRequestSchema,
      schema: predefinedExternalToolTemplateVersionSchema,
      body: payload,
    },
  );
}

export async function deletePredefinedExternalToolTemplate(
  templateId: string,
  context?: ApiContext,
): Promise<PredefinedTemplateDeleteResponse> {
  return apiFetchJson(
    `${adminBaseUrl}/external-tools/templates/${templateId}`,
    { method: 'DELETE' },
    { ctx: context, schema: predefinedTemplateDeleteResponseSchema },
  );
}

export async function listOrgPredefinedAgentTemplates(
  organizationId: string,
  context?: ApiContext,
): Promise<PredefinedAgentTemplateOrgListResponse> {
  return apiFetchJson(
    withQuery(`${orgBaseUrl}/agents`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: predefinedAgentTemplateOrgListResponseSchema },
  );
}

export async function updateOrgPredefinedAgentTemplateState(
  organizationId: string,
  templateId: string,
  payload: PredefinedOrgStateUpdateRequest,
  context?: ApiContext,
): Promise<PredefinedOrgState> {
  return apiFetchJson(
    withQuery(`${orgBaseUrl}/agents/${templateId}`, { organizationId }),
    { method: 'PATCH' },
    {
      ctx: context,
      requestSchema: predefinedOrgStateUpdateRequestSchema,
      schema: predefinedOrgStateSchema,
      body: payload,
    },
  );
}

export async function listOrgPredefinedExternalToolTemplates(
  organizationId: string,
  context?: ApiContext,
): Promise<PredefinedExternalToolTemplateOrgListResponse> {
  return apiFetchJson(
    withQuery(`${orgBaseUrl}/external-tools`, { organizationId }),
    { method: 'GET' },
    {
      ctx: context,
      schema: predefinedExternalToolTemplateOrgListResponseSchema,
    },
  );
}

export async function updateOrgPredefinedExternalToolTemplateState(
  organizationId: string,
  templateId: string,
  payload: PredefinedOrgStateUpdateRequest,
  context?: ApiContext,
): Promise<PredefinedOrgState> {
  return apiFetchJson(
    withQuery(`${orgBaseUrl}/external-tools/${templateId}`, { organizationId }),
    { method: 'PATCH' },
    {
      ctx: context,
      requestSchema: predefinedOrgStateUpdateRequestSchema,
      schema: predefinedOrgStateSchema,
      body: payload,
    },
  );
}
