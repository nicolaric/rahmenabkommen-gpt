import {
  apiFetch,
  apiFetchJson,
  withQuery,
  type ApiContext,
} from '@yeos/data-access/shared';
import {
  commitmentActivityEntrySchema,
  commitmentActivityListSchema,
  commitmentCommentRequestSchema,
  commitmentCreateRequestSchema,
  commitmentLabelCreateRequestSchema,
  commitmentLabelListSchema,
  commitmentLabelSchema,
  commitmentLabelUpdateRequestSchema,
  commitmentListSchema,
  commitmentSchema,
  commitmentStatusRequestSchema,
  commitmentUpdateRequestSchema,
  descriptionAssistRequestSchema,
  descriptionAssistResponseSchema,
  type Commitment,
  type CommitmentActivityEntry,
  type CommitmentActivityList,
  type CommitmentCommentRequest,
  type CommitmentCreateRequest,
  type CommitmentLabel,
  type CommitmentLabelCreateRequest,
  type CommitmentLabelUpdateRequest,
  type CommitmentList,
  type CommitmentPriority,
  type CommitmentSort,
  type CommitmentStatus,
  type CommitmentStatusRequest,
  type CommitmentUpdateRequest,
  type DescriptionAssistRequest,
  type DescriptionAssistResponse,
  type TriageField,
} from './commitments.schemas';

const baseUrl = `${import.meta.env.VITE_API_URL}/brain`;

export interface CommitmentListFilters {
  workspaceId?: string;
  initiativeId?: string;
  /** Matches tasks that carry any of these labels. */
  labelIds?: string[];
  withoutInitiative?: boolean;
  ownerIdentityId?: string;
  mine?: boolean;
  statuses?: CommitmentStatus[];
  priorities?: CommitmentPriority[];
  sort?: CommitmentSort;
  limit?: number;
}

export const commitmentsQueryKey = (
  organizationId: string,
  filters: CommitmentListFilters = {},
) => ['brain-commitments', organizationId, filters] as const;

export const commitmentsRootQueryKey = (organizationId: string) =>
  ['brain-commitments', organizationId] as const;

/** One task, looked up by its per-organization number. */
export const commitmentByNumberQueryKey = (
  organizationId: string,
  number: number,
) => ['brain-commitment', organizationId, 'number', number] as const;

export const commitmentDetailRootQueryKey = (organizationId: string) =>
  ['brain-commitment', organizationId] as const;

export const commitmentActivityQueryKey = (
  organizationId: string,
  commitmentId: string,
) => ['brain-commitment-activity', organizationId, commitmentId] as const;

export const commitmentLabelsQueryKey = (
  organizationId: string,
  includeArchived = false,
) => ['brain-commitment-labels', organizationId, includeArchived] as const;

export const commitmentLabelsRootQueryKey = (organizationId: string) =>
  ['brain-commitment-labels', organizationId] as const;

const commitmentUrl = (
  organizationId: string,
  commitmentId: string,
  path = '',
) =>
  withQuery(`${baseUrl}/commitments/${commitmentId}${path}`, {
    organizationId,
  });

export async function listCommitments(
  organizationId: string,
  filters: CommitmentListFilters = {},
  context?: ApiContext,
): Promise<CommitmentList> {
  return apiFetchJson(
    withQuery(`${baseUrl}/commitments`, {
      organizationId,
      workspace_id: filters.workspaceId || undefined,
      initiative_id: filters.initiativeId || undefined,
      label_id: filters.labelIds,
      without_initiative: filters.withoutInitiative || undefined,
      owner_identity_id: filters.ownerIdentityId || undefined,
      mine: filters.mine || undefined,
      status: filters.statuses,
      priority: filters.priorities,
      sort: filters.sort || undefined,
      limit: filters.limit || undefined,
    }),
    { method: 'GET' },
    { ctx: context, schema: commitmentListSchema },
  );
}

/** The task with this number in the organization (`#142` → 142). */
export async function getCommitmentByNumber(
  organizationId: string,
  number: number,
  context?: ApiContext,
): Promise<Commitment> {
  return apiFetchJson(
    withQuery(`${baseUrl}/commitments/by-number/${number}`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: commitmentSchema },
  );
}

export async function createCommitment(
  organizationId: string,
  payload: CommitmentCreateRequest,
  context?: ApiContext,
): Promise<Commitment> {
  const url = withQuery(`${baseUrl}/commitments`, { organizationId });
  return apiFetchJson(
    url,
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: commitmentCreateRequestSchema,
      schema: commitmentSchema,
    },
  );
}

export async function updateCommitment(
  organizationId: string,
  commitmentId: string,
  payload: CommitmentUpdateRequest,
  context?: ApiContext,
): Promise<Commitment> {
  const url = commitmentUrl(organizationId, commitmentId);
  return apiFetchJson(
    url,
    { method: 'PATCH' },
    {
      ctx: context,
      body: payload,
      requestSchema: commitmentUpdateRequestSchema,
      schema: commitmentSchema,
    },
  );
}

export async function changeCommitmentStatus(
  organizationId: string,
  commitmentId: string,
  payload: CommitmentStatusRequest,
  context?: ApiContext,
): Promise<Commitment> {
  const url = commitmentUrl(organizationId, commitmentId, '/status');
  return apiFetchJson(
    url,
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: commitmentStatusRequestSchema,
      schema: commitmentSchema,
    },
  );
}

/** One page (50 entries, oldest first) of a task's events and comments. */
export async function listCommitmentActivity(
  organizationId: string,
  commitmentId: string,
  cursor?: string | null,
  context?: ApiContext,
): Promise<CommitmentActivityList> {
  return apiFetchJson(
    withQuery(`${baseUrl}/commitments/${commitmentId}/activity`, {
      organizationId,
      cursor: cursor || undefined,
    }),
    { method: 'GET' },
    { ctx: context, schema: commitmentActivityListSchema },
  );
}

export async function createCommitmentComment(
  organizationId: string,
  commitmentId: string,
  payload: CommitmentCommentRequest,
  context?: ApiContext,
): Promise<CommitmentActivityEntry> {
  const url = commitmentUrl(organizationId, commitmentId, '/comments');
  return apiFetchJson(
    url,
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: commitmentCommentRequestSchema,
      schema: commitmentActivityEntrySchema,
    },
  );
}

export async function updateCommitmentComment(
  organizationId: string,
  commitmentId: string,
  commentId: string,
  payload: CommitmentCommentRequest,
  context?: ApiContext,
): Promise<CommitmentActivityEntry> {
  const url = commitmentUrl(
    organizationId,
    commitmentId,
    `/comments/${commentId}`,
  );
  return apiFetchJson(
    url,
    { method: 'PATCH' },
    {
      ctx: context,
      body: payload,
      requestSchema: commitmentCommentRequestSchema,
      schema: commitmentActivityEntrySchema,
    },
  );
}

export async function deleteCommitmentComment(
  organizationId: string,
  commitmentId: string,
  commentId: string,
  context?: ApiContext,
): Promise<void> {
  await apiFetch(
    commitmentUrl(organizationId, commitmentId, `/comments/${commentId}`),
    { method: 'DELETE' },
    { ctx: context },
  );
}

/**
 * Ask AI for a better description. Nothing is saved: accepting the proposal
 * is a normal update with `ai_assisted: true`. A 503 means "try again".
 */
export async function improveCommitmentDescription(
  organizationId: string,
  commitmentId: string,
  payload: DescriptionAssistRequest = {},
  context?: ApiContext,
): Promise<DescriptionAssistResponse> {
  const url = commitmentUrl(organizationId, commitmentId, '/ai/description');
  return apiFetchJson(
    url,
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: descriptionAssistRequestSchema,
      schema: descriptionAssistResponseSchema,
    },
  );
}

/** Run triage again; pending suggestions are replaced, accepted ones kept. */
export async function runCommitmentTriage(
  organizationId: string,
  commitmentId: string,
  context?: ApiContext,
): Promise<Commitment> {
  return apiFetchJson(
    commitmentUrl(organizationId, commitmentId, '/ai/triage'),
    { method: 'POST' },
    { ctx: context, schema: commitmentSchema },
  );
}

export async function decideCommitmentTriage(
  organizationId: string,
  commitmentId: string,
  field: TriageField,
  decision: 'accept' | 'dismiss',
  context?: ApiContext,
): Promise<Commitment> {
  return apiFetchJson(
    commitmentUrl(
      organizationId,
      commitmentId,
      `/ai/triage/${field}/${decision}`,
    ),
    { method: 'POST' },
    { ctx: context, schema: commitmentSchema },
  );
}

export async function listCommitmentLabels(
  organizationId: string,
  options: { includeArchived?: boolean } = {},
  context?: ApiContext,
): Promise<CommitmentLabel[]> {
  const result = await apiFetchJson<{ data: CommitmentLabel[] }>(
    withQuery(`${baseUrl}/commitment-labels`, {
      organizationId,
      include_archived: options.includeArchived || undefined,
    }),
    { method: 'GET' },
    { ctx: context, schema: commitmentLabelListSchema },
  );
  return result.data;
}

/** Any member can create a label; renaming and archiving is for admins. */
export async function createCommitmentLabel(
  organizationId: string,
  payload: CommitmentLabelCreateRequest,
  context?: ApiContext,
): Promise<CommitmentLabel> {
  const url = withQuery(`${baseUrl}/commitment-labels`, { organizationId });
  return apiFetchJson(
    url,
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: commitmentLabelCreateRequestSchema,
      schema: commitmentLabelSchema,
    },
  );
}

export async function updateCommitmentLabel(
  organizationId: string,
  labelId: string,
  payload: CommitmentLabelUpdateRequest,
  context?: ApiContext,
): Promise<CommitmentLabel> {
  const url = withQuery(`${baseUrl}/commitment-labels/${labelId}`, {
    organizationId,
  });
  return apiFetchJson(
    url,
    { method: 'PATCH' },
    {
      ctx: context,
      body: payload,
      requestSchema: commitmentLabelUpdateRequestSchema,
      schema: commitmentLabelSchema,
    },
  );
}
