import {
  apiFetch,
  apiFetchJson,
  withQuery,
  type ApiContext,
} from '@yeos/data-access/shared';
import {
  brainDocumentCoverageListSchema,
  brainExportJobSchema,
  brainHealthLifecycleRequestSchema,
  brainImpactMaintenanceRequestSchema,
  brainImpactSchema,
  brainHealthOverviewSchema,
  brainHealthRefreshResponseSchema,
  brainMaintenanceRequestSchema,
  brainOverviewSchema,
  brainRetrievalAttemptSchema,
  brainTimelineSchema,
  knowledgeGapInvestigationSchema,
  type BrainDocumentCoverageList,
  type BrainExportJob,
  type BrainDocumentCoverageState,
  type BrainHealthFinding,
  type BrainImpact,
  type BrainImpactMaintenanceRequest,
  type BrainHealthLifecycleRequest,
  type BrainHealthOverview,
  type BrainHealthRefreshResponse,
  type BrainMaintenanceRequest,
  type BrainOverview,
  type BrainRetrievalAttempt,
  type BrainTimeline,
  type KnowledgeGapInvestigation,
} from './brain.schemas';
import { updateOrganization } from '../organizations/organizations.service';

const baseUrl = `${import.meta.env.VITE_API_URL}/brain`;

export type BrainOverviewOptions = {
  workspaceId?: string;
  itemType?: string;
  status?: string;
  attentionOnly?: boolean;
  search?: string;
  /** `YYYY-MM-DD`, inclusive. */
  updatedFrom?: string;
  /** `YYYY-MM-DD`, inclusive. */
  updatedTo?: string;
  creatorId?: string;
  /** The `next_cursor` of the previous page. */
  cursor?: string;
  limit?: number;
};

export const brainOverviewQueryKey = (
  organizationId: string,
  filters?: BrainOverviewOptions,
) =>
  filters
    ? (['brain-overview', organizationId, filters] as const)
    : (['brain-overview', organizationId] as const);

export async function getBrainOverview(
  organizationId: string,
  options: BrainOverviewOptions = {},
  context?: ApiContext,
): Promise<BrainOverview> {
  return apiFetchJson(
    withQuery(`${baseUrl}/overview`, {
      organizationId,
      workspace_id: options.workspaceId || undefined,
      item_type: options.itemType || undefined,
      status: options.status || undefined,
      attention_only: options.attentionOnly || undefined,
      search: options.search?.trim() || undefined,
      updated_from: options.updatedFrom || undefined,
      updated_to: options.updatedTo || undefined,
      creator_id: options.creatorId || undefined,
      cursor: options.cursor || undefined,
      limit: options.limit || undefined,
    }),
    { method: 'GET' },
    { ctx: context, schema: brainOverviewSchema },
  );
}

export type BrainHealthOverviewOptions = {
  workspaceId?: string;
  category?: string;
  severity?: string;
  status?: string;
  limit?: number;
  cursor?: string;
};

/** Without options: every health query of the organization. */
export const brainHealthQueryKey = (
  organizationId: string,
  options?: BrainHealthOverviewOptions,
) =>
  options
    ? (['brain-health', organizationId, options] as const)
    : (['brain-health', organizationId] as const);

export async function maintainBrainImpact(
  organizationId: string,
  impactId: string,
  payload: BrainImpactMaintenanceRequest,
  context?: ApiContext,
): Promise<BrainImpact> {
  const url = withQuery(`${baseUrl}/impact-relationships/${impactId}`, {
    organizationId,
  });
  return apiFetchJson(
    url,
    { method: 'PATCH' },
    {
      ctx: context,
      body: payload,
      requestSchema: brainImpactMaintenanceRequestSchema,
      schema: brainImpactSchema,
    },
  );
}

export async function getBrainHealthOverview(
  organizationId: string,
  options: BrainHealthOverviewOptions = {},
  context?: ApiContext,
): Promise<BrainHealthOverview> {
  return apiFetchJson(
    withQuery(`${baseUrl}/health`, {
      organizationId,
      workspace_id: options.workspaceId || undefined,
      category: options.category || undefined,
      severity: options.severity || undefined,
      status: options.status || undefined,
      limit: options.limit || undefined,
      cursor: options.cursor || undefined,
    }),
    { method: 'GET' },
    { ctx: context, schema: brainHealthOverviewSchema },
  );
}

export const brainDocumentCoverageQueryKey = (
  organizationId: string,
  workspaceId: string | undefined,
  state: BrainDocumentCoverageState,
) => ['brain-document-coverage', organizationId, workspaceId, state] as const;

export async function listBrainDocumentCoverage(
  organizationId: string,
  options: {
    workspaceId?: string;
    state?: BrainDocumentCoverageState;
    limit?: number;
    cursor?: string;
  } = {},
  context?: ApiContext,
): Promise<BrainDocumentCoverageList> {
  return apiFetchJson(
    withQuery(`${baseUrl}/health/documents`, {
      organizationId,
      workspace_id: options.workspaceId || undefined,
      state: options.state || undefined,
      limit: options.limit || undefined,
      cursor: options.cursor || undefined,
    }),
    { method: 'GET' },
    { ctx: context, schema: brainDocumentCoverageListSchema },
  );
}

export async function refreshBrainHealth(
  organizationId: string,
  payload: { request_key?: string | null } = {},
  workspaceId?: string,
  context?: ApiContext,
): Promise<BrainHealthRefreshResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/health/refresh`, {
      organizationId,
      workspace_id: workspaceId || undefined,
    }),
    { method: 'POST' },
    { ctx: context, body: payload, schema: brainHealthRefreshResponseSchema },
  );
}

export async function getBrainHealthFinding(
  organizationId: string,
  findingId: string,
  context?: ApiContext,
): Promise<BrainHealthFinding> {
  return apiFetchJson(
    withQuery(`${baseUrl}/health/findings/${findingId}`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: brainHealthOverviewSchema.shape.findings.element },
  );
}

export async function updateBrainHealthFinding(
  organizationId: string,
  findingId: string,
  payload: BrainHealthLifecycleRequest,
  context?: ApiContext,
): Promise<BrainHealthFinding> {
  const url = withQuery(`${baseUrl}/health/findings/${findingId}`, {
    organizationId,
  });
  return apiFetchJson(
    url,
    { method: 'PATCH' },
    {
      ctx: context,
      body: payload,
      requestSchema: brainHealthLifecycleRequestSchema,
      schema: brainHealthOverviewSchema.shape.findings.element,
    },
  );
}

export async function getBrainItemTimeline(
  organizationId: string,
  itemType: string,
  itemId: string,
  workspaceId?: string,
  context?: ApiContext,
): Promise<BrainTimeline> {
  return apiFetchJson(
    withQuery(`${baseUrl}/items/${itemType}/${itemId}/timeline`, {
      organizationId,
      workspace_id: workspaceId || undefined,
    }),
    { method: 'GET' },
    { ctx: context, schema: brainTimelineSchema },
  );
}

export async function retryBrainDocumentRetrieval(
  organizationId: string,
  signalId: string,
  context?: ApiContext,
): Promise<BrainRetrievalAttempt> {
  return apiFetchJson(
    withQuery(`${baseUrl}/retrieval/${signalId}/retry`, { organizationId }),
    { method: 'POST' },
    { ctx: context, schema: brainRetrievalAttemptSchema },
  );
}

export async function createKnowledgeGapInvestigation(
  organizationId: string,
  gapId: string,
  context?: ApiContext,
): Promise<KnowledgeGapInvestigation> {
  return apiFetchJson(
    withQuery(`${baseUrl}/knowledge-gaps/${gapId}/investigations`, {
      organizationId,
    }),
    { method: 'POST' },
    { ctx: context, schema: knowledgeGapInvestigationSchema },
  );
}

export async function updateBrainDecision(
  organizationId: string,
  decisionId: string,
  payload: BrainMaintenanceRequest,
  context?: ApiContext,
) {
  const url = withQuery(`${baseUrl}/decisions/${decisionId}`, {
    organizationId,
  });
  return apiFetchJson(
    url,
    { method: 'PATCH' },
    {
      ctx: context,
      body: payload,
      requestSchema: brainMaintenanceRequestSchema,
    },
  );
}

export async function updateBrainKnowledgeGap(
  organizationId: string,
  gapId: string,
  payload: BrainMaintenanceRequest,
  context?: ApiContext,
) {
  const url = withQuery(`${baseUrl}/knowledge-gaps/${gapId}`, {
    organizationId,
  });
  return apiFetchJson(
    url,
    { method: 'PATCH' },
    {
      ctx: context,
      body: payload,
      requestSchema: brainMaintenanceRequestSchema,
    },
  );
}

export async function requestBrainExport(
  organizationId: string,
  context?: ApiContext,
): Promise<BrainExportJob> {
  return apiFetchJson(
    withQuery(`${baseUrl}/exports`, { organizationId }),
    { method: 'POST' },
    { ctx: context, schema: brainExportJobSchema },
  );
}

export async function getBrainExportJob(
  organizationId: string,
  exportId: string,
  context?: ApiContext,
): Promise<BrainExportJob> {
  return apiFetchJson(
    withQuery(`${baseUrl}/exports/${exportId}`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: brainExportJobSchema },
  );
}

export async function downloadBrainExport(
  organizationId: string,
  exportId: string,
  context?: ApiContext,
): Promise<Blob> {
  const response = await apiFetch(
    withQuery(`${baseUrl}/exports/${exportId}/download`, { organizationId }),
    { method: 'GET' },
    { ctx: context },
  );
  return response.blob();
}

/** The overview of one item, with the items before and after it. */
export const brainItemTimelineQueryKey = (
  organizationId: string,
  itemType: string,
  itemId: string,
  workspaceId?: string,
) =>
  [
    'brain-item-timeline',
    organizationId,
    itemType,
    itemId,
    workspaceId,
  ] as const;

/**
 * Turn the Brain on or off for an organization. The Brain is the single opt-in
 * for conversation learning, so the API's separate capture flag follows it.
 */
export async function setBrainEnabled(
  organizationId: string,
  enabled: boolean,
  context?: ApiContext,
): Promise<void> {
  await updateOrganization(
    organizationId,
    {
      brain_enabled: enabled,
      conversation_learning_capture_enabled: enabled,
    },
    context,
  );
}
