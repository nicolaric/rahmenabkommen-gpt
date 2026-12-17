import {
  apiFetch,
  apiFetchJson,
  withQuery,
  type ApiContext,
} from '@yeos/data-access/shared';
import type {
  Automation,
  AutomationApprovalInboxResponse,
  AutomationCreateRequest,
  AutomationListResponse,
  AutomationRunApproval,
  AutomationRunApprovalDecisionRequest,
  AutomationRun,
  AutomationRunApprovalListResponse,
  AutomationRunEventPageResponse,
  AutomationRunPageResponse,
  AutomationStatusRequest,
  AutomationTriggerCreatedResponse,
  AutomationTriggerCreateRequest,
  AutomationTriggerListResponse,
  AutomationTriggerUpdateRequest,
  AutomationUpdateRequest,
  FormSubmissionRequest,
  ManualAutomationInvocationRequest,
  MemberForm,
  MemberFormListResponse,
  WebhookTriggerTokenResponse,
} from './automations.schemas';
import {
  automationApprovalInboxResponseSchema,
  automationCreateRequestSchema,
  automationListResponseSchema,
  automationRunApprovalDecisionRequestSchema,
  automationRunApprovalListResponseSchema,
  automationRunApprovalSchema,
  automationRunEventPageResponseSchema,
  automationRunPageResponseSchema,
  automationRunSchema,
  automationStatusRequestSchema,
  automationTriggerCreatedResponseSchema,
  automationTriggerCreateRequestSchema,
  automationTriggerListResponseSchema,
  automationTriggerUpdateRequestSchema,
  automationUpdateRequestSchema,
  formSubmissionRequestSchema,
  manualAutomationInvocationRequestSchema,
  memberFormListResponseSchema,
  memberFormSchema,
  webhookTriggerTokenResponseSchema,
} from './automations.schemas';

const baseUrl = `${import.meta.env.VITE_API_URL}/automations`;

const automationSchema = automationListResponseSchema.shape.data.element;

export async function listAutomations(
  organizationId: string,
  agentId: string,
  context?: ApiContext,
): Promise<AutomationListResponse> {
  return apiFetchJson(
    withQuery(baseUrl, { organizationId, agent_id: agentId }),
    { method: 'GET' },
    { ctx: context, schema: automationListResponseSchema },
  );
}

export async function createAutomation(
  organizationId: string,
  payload: AutomationCreateRequest,
  context?: ApiContext,
): Promise<Automation> {
  return apiFetchJson(
    withQuery(baseUrl, { organizationId }),
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: automationCreateRequestSchema,
      schema: automationSchema,
    },
  );
}

export async function updateAutomation(
  organizationId: string,
  automationId: string,
  payload: AutomationUpdateRequest,
  context?: ApiContext,
): Promise<Automation> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${automationId}`, { organizationId }),
    { method: 'PATCH' },
    {
      ctx: context,
      body: payload,
      requestSchema: automationUpdateRequestSchema,
      schema: automationSchema,
    },
  );
}

export async function setAutomationStatus(
  organizationId: string,
  automationId: string,
  payload: AutomationStatusRequest,
  context?: ApiContext,
): Promise<Automation> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${automationId}/status`, { organizationId }),
    { method: 'PATCH' },
    {
      ctx: context,
      body: payload,
      requestSchema: automationStatusRequestSchema,
      schema: automationSchema,
    },
  );
}

export async function listAutomationTriggers(
  organizationId: string,
  automationId: string,
  context?: ApiContext,
): Promise<AutomationTriggerListResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${automationId}/triggers`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: automationTriggerListResponseSchema },
  );
}

export async function createAutomationTrigger(
  organizationId: string,
  automationId: string,
  payload: AutomationTriggerCreateRequest,
  context?: ApiContext,
): Promise<AutomationTriggerCreatedResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${automationId}/triggers`, { organizationId }),
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: automationTriggerCreateRequestSchema,
      schema: automationTriggerCreatedResponseSchema,
    },
  );
}

export async function updateAutomationTrigger(
  organizationId: string,
  automationId: string,
  triggerId: string,
  payload: AutomationTriggerUpdateRequest,
  context?: ApiContext,
): Promise<void> {
  await apiFetch(
    withQuery(`${baseUrl}/${automationId}/triggers/${triggerId}`, {
      organizationId,
    }),
    { method: 'PATCH' },
    {
      ctx: context,
      body: payload,
      requestSchema: automationTriggerUpdateRequestSchema,
    },
  );
}

export async function getWebhookTriggerToken(
  organizationId: string,
  automationId: string,
  triggerId: string,
  context?: ApiContext,
): Promise<WebhookTriggerTokenResponse> {
  return apiFetchJson(
    withQuery(
      `${baseUrl}/${automationId}/triggers/${triggerId}/webhook-token`,
      { organizationId },
    ),
    { method: 'GET' },
    { ctx: context, schema: webhookTriggerTokenResponseSchema },
  );
}

export async function listAutomationRuns(
  organizationId: string,
  agentId: string,
  { cursor, limit = 50 }: { cursor?: string | null; limit?: number } = {},
  context?: ApiContext,
): Promise<AutomationRunPageResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/runs`, {
      organizationId,
      agent_id: agentId,
      limit,
      cursor: cursor || undefined,
    }),
    { method: 'GET' },
    { ctx: context, schema: automationRunPageResponseSchema },
  );
}

/** One run, from any of the organization's automations. */
export async function getAutomationRun(
  organizationId: string,
  runId: string,
  context?: ApiContext,
): Promise<AutomationRun> {
  return apiFetchJson(
    withQuery(`${baseUrl}/runs/${runId}`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: automationRunSchema },
  );
}

export async function listAutomationRunEvents(
  organizationId: string,
  runId: string,
  { afterId, limit = 100 }: { afterId?: number | null; limit?: number } = {},
  context?: ApiContext,
): Promise<AutomationRunEventPageResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/runs/${runId}/events`, {
      organizationId,
      limit,
      after_id: afterId,
    }),
    { method: 'GET' },
    { ctx: context, schema: automationRunEventPageResponseSchema },
  );
}

export async function invokeAutomationManually(
  organizationId: string,
  automationId: string,
  idempotencyKey: string,
  payload: ManualAutomationInvocationRequest = {},
  context?: ApiContext,
): Promise<AutomationRunPageResponse['data'][number]> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${automationId}/runs`, { organizationId }),
    { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey } },
    {
      ctx: context,
      body: payload,
      requestSchema: manualAutomationInvocationRequestSchema,
      schema: automationRunPageResponseSchema.shape.data.element,
    },
  );
}

/** Pending approvals of paused automation runs in one conversation. */
export async function listPendingConversationApprovals(
  organizationId: string,
  conversationId: string,
  context?: ApiContext,
): Promise<AutomationRunApprovalListResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/approvals`, {
      organizationId,
      conversation_id: conversationId,
    }),
    { method: 'GET' },
    { ctx: context, schema: automationRunApprovalListResponseSchema },
  );
}

/** Pending approvals across the organization that the caller may see. */
export async function listApprovalInbox(
  organizationId: string,
  { limit = 50 }: { limit?: number } = {},
  context?: ApiContext,
): Promise<AutomationApprovalInboxResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/approvals/inbox`, { organizationId, limit }),
    { method: 'GET' },
    { ctx: context, schema: automationApprovalInboxResponseSchema },
  );
}

export async function decideAutomationRunApproval(
  organizationId: string,
  runId: string,
  approvalId: string,
  payload: AutomationRunApprovalDecisionRequest,
  context?: ApiContext,
): Promise<AutomationRunApproval> {
  return apiFetchJson(
    withQuery(`${baseUrl}/runs/${runId}/approvals/${approvalId}/decision`, {
      organizationId,
    }),
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: automationRunApprovalDecisionRequestSchema,
      schema: automationRunApprovalSchema,
    },
  );
}

/**
 * Starts a finished run again with its original trigger input. Only failed,
 * cancelled and completed runs can be run again.
 */
export async function rerunAutomationRun(
  organizationId: string,
  runId: string,
  idempotencyKey: string,
  context?: ApiContext,
): Promise<AutomationRunPageResponse['data'][number]> {
  return apiFetchJson(
    withQuery(`${baseUrl}/runs/${runId}/rerun`, { organizationId }),
    { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey } },
    {
      ctx: context,
      schema: automationRunPageResponseSchema.shape.data.element,
    },
  );
}

/** Active forms the caller may submit, optionally of one agent. */
export async function listMemberForms(
  organizationId: string,
  { agentId }: { agentId?: string } = {},
  context?: ApiContext,
): Promise<MemberFormListResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/forms`, { organizationId, agent_id: agentId }),
    { method: 'GET' },
    { ctx: context, schema: memberFormListResponseSchema },
  );
}

export async function getMemberForm(
  organizationId: string,
  triggerId: string,
  context?: ApiContext,
): Promise<MemberForm> {
  return apiFetchJson(
    withQuery(`${baseUrl}/forms/${triggerId}`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: memberFormSchema },
  );
}

/** Submits a form; the run it starts acts as the caller. */
export async function submitMemberForm(
  organizationId: string,
  triggerId: string,
  idempotencyKey: string,
  payload: FormSubmissionRequest,
  context?: ApiContext,
): Promise<AutomationRunPageResponse['data'][number]> {
  return apiFetchJson(
    withQuery(`${baseUrl}/forms/${triggerId}/submit`, { organizationId }),
    { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey } },
    {
      ctx: context,
      body: payload,
      requestSchema: formSubmissionRequestSchema,
      schema: automationRunPageResponseSchema.shape.data.element,
    },
  );
}
