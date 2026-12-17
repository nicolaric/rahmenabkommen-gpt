import {
  ApiError,
  apiFetchJson,
  withQuery,
  type ApiContext,
} from '@yeos/data-access/shared';
import {
  workingRuleChatChangeListSchema,
  workingRuleCreateRequestSchema,
  workingRuleErrorCodeSchema,
  workingRuleListSchema,
  workingRuleRestoreVersionRequestSchema,
  workingRuleSchema,
  workingRuleSimilarRequestSchema,
  workingRuleVersionListSchema,
  workingRuleVersionRequestSchema,
  type WorkingRule,
  type WorkingRuleChatChange,
  type WorkingRuleChatChangeList,
  type WorkingRuleCreateRequest,
  type WorkingRuleErrorCode,
  type WorkingRuleList,
  type WorkingRuleRestoreVersionRequest,
  type WorkingRuleSimilarRequest,
  type WorkingRuleVersionList,
  type WorkingRuleVersionRequest,
} from './working-rules.schemas';

const baseUrl = `${import.meta.env.VITE_API_URL}/brain/working-rules`;

export interface WorkingRuleListFilters {
  /** Organization rules plus this workspace's; without it, every visible one. */
  workspaceId?: string;
  includeArchived?: boolean;
}

export const workingRulesQueryKey = (
  organizationId: string,
  filters: WorkingRuleListFilters = {},
) => ['brain-working-rules', organizationId, filters] as const;

export async function listWorkingRules(
  organizationId: string,
  filters: WorkingRuleListFilters = {},
  context?: ApiContext,
): Promise<WorkingRuleList> {
  return apiFetchJson(
    withQuery(baseUrl, {
      organizationId,
      workspace_id: filters.workspaceId || undefined,
      include_archived: filters.includeArchived || undefined,
    }),
    { method: 'GET' },
    { ctx: context, schema: workingRuleListSchema },
  );
}

export async function createWorkingRule(
  organizationId: string,
  payload: WorkingRuleCreateRequest,
  context?: ApiContext,
): Promise<WorkingRule> {
  return apiFetchJson(
    withQuery(baseUrl, { organizationId }),
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: workingRuleCreateRequestSchema,
      schema: workingRuleSchema,
    },
  );
}

/** Stores a change as the rule's next version. */
export async function addWorkingRuleVersion(
  organizationId: string,
  ruleId: string,
  payload: WorkingRuleVersionRequest,
  context?: ApiContext,
): Promise<WorkingRule> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${ruleId}/versions`, { organizationId }),
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: workingRuleVersionRequestSchema,
      schema: workingRuleSchema,
    },
  );
}

export async function listWorkingRuleVersions(
  organizationId: string,
  ruleId: string,
  context?: ApiContext,
): Promise<WorkingRuleVersionList> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${ruleId}/versions`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: workingRuleVersionListSchema },
  );
}

export async function archiveWorkingRule(
  organizationId: string,
  ruleId: string,
  context?: ApiContext,
): Promise<WorkingRule> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${ruleId}/archive`, { organizationId }),
    { method: 'POST' },
    { ctx: context, schema: workingRuleSchema },
  );
}

export async function restoreWorkingRule(
  organizationId: string,
  ruleId: string,
  context?: ApiContext,
): Promise<WorkingRule> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${ruleId}/restore`, { organizationId }),
    { method: 'POST' },
    { ctx: context, schema: workingRuleSchema },
  );
}

/** Makes an earlier version current again, as the rule's next version. */
export async function restoreWorkingRuleVersion(
  organizationId: string,
  ruleId: string,
  versionNo: number,
  payload: WorkingRuleRestoreVersionRequest,
  context?: ApiContext,
): Promise<WorkingRule> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${ruleId}/versions/${versionNo}/restore`, {
      organizationId,
    }),
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: workingRuleRestoreVersionRequestSchema,
      schema: workingRuleSchema,
    },
  );
}

/** Active rules in a new rule's scope whose topic resembles its summary. */
export async function findSimilarWorkingRules(
  organizationId: string,
  payload: WorkingRuleSimilarRequest,
  context?: ApiContext,
): Promise<WorkingRuleList> {
  return apiFetchJson(
    withQuery(`${baseUrl}/similar`, { organizationId }),
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: workingRuleSimilarRequestSchema,
      schema: workingRuleListSchema,
    },
  );
}

/** The member's own working rule changes saved in one chat turn. */
export async function listChatWorkingRuleChanges(
  organizationId: string,
  conversationId: string,
  messageId: string,
  context?: ApiContext,
): Promise<WorkingRuleChatChange[]> {
  const result: WorkingRuleChatChangeList = await apiFetchJson(
    withQuery(`${baseUrl}/chat-changes`, {
      organizationId,
      conversation_id: conversationId,
      message_id: messageId,
    }),
    { method: 'GET' },
    { ctx: context, schema: workingRuleChatChangeListSchema },
  );
  return result.items;
}

/**
 * Undoes a change saved in chat: the version before becomes current again,
 * or a rule the chat created is archived.
 */
export async function undoWorkingRuleChange(
  organizationId: string,
  change: Pick<WorkingRuleChatChange, 'rule_id' | 'version_no'>,
  context?: ApiContext,
): Promise<WorkingRule> {
  if (change.version_no <= 1) {
    return archiveWorkingRule(organizationId, change.rule_id, context);
  }
  return restoreWorkingRuleVersion(
    organizationId,
    change.rule_id,
    change.version_no - 1,
    { base_version_no: change.version_no },
    context,
  );
}

/** The coded reason a working rule request failed, if the API gave one. */
export function workingRuleErrorCode(
  error: unknown,
): WorkingRuleErrorCode | null {
  if (!(error instanceof ApiError)) return null;
  const data = error.data as { detail?: { code?: unknown } } | null;
  const parsed = workingRuleErrorCodeSchema.safeParse(data?.detail?.code);
  return parsed.success ? parsed.data : null;
}
