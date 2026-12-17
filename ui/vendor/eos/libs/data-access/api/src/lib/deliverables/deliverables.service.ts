import {
  apiFetchJson,
  type ApiContext,
  withQuery,
} from '@yeos/data-access/shared';
import {
  deliverableEvaluationRequestSchema,
  deliverableEvaluationSchema,
  deliverableMeasurementIntentRequestSchema,
  deliverableOutcomeScorecardSchema,
  deliverableReleaseSchema,
  projectDeliverableCreateRequestSchema,
  projectDeliverableRevisionCreateRequestSchema,
  projectDeliverableRevisionSchema,
  projectDeliverableSchema,
  type DeliverableEvaluation,
  type DeliverableMeasurementIntentRequest,
  type DeliverableOutcomeScorecard,
  type DeliverableRelease,
  type DeliverableEvaluationRequest,
  type ProjectDeliverable,
  type ProjectDeliverableCreateRequest,
  type ProjectDeliverableRevision,
  type ProjectDeliverableRevisionCreateRequest,
  strategyFollowUpAnswerRequestSchema,
  strategyFollowUpSchema,
  strategyFollowUpStatusRequestSchema,
  type StrategyFollowUp,
} from './deliverables.schemas';

const baseUrl = `${import.meta.env.VITE_API_URL}/project-deliverables`;

export const projectDeliverableQueryKey = (
  organizationId: string,
  deliverableId: string,
) => ['project-deliverable', organizationId, deliverableId] as const;

export async function createProjectDeliverable(
  organizationId: string,
  payload: ProjectDeliverableCreateRequest,
  context?: ApiContext,
): Promise<ProjectDeliverable> {
  const url = withQuery(baseUrl, { organizationId });
  return apiFetchJson(
    url,
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: projectDeliverableCreateRequestSchema,
      schema: projectDeliverableSchema,
    },
  );
}

export async function getProjectDeliverable(
  organizationId: string,
  deliverableId: string,
  context?: ApiContext,
): Promise<ProjectDeliverable> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${deliverableId}`, { organizationId }),
    { method: 'GET' },
    {
      ctx: context,
      schema: projectDeliverableSchema,
    },
  );
}

export async function generateProjectDeliverable(
  organizationId: string,
  deliverableId: string,
  context?: ApiContext,
): Promise<ProjectDeliverable> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${deliverableId}/generate`, { organizationId }),
    { method: 'POST' },
    {
      ctx: context,
      schema: projectDeliverableSchema,
    },
  );
}

export async function listProjectDeliverableRevisions(
  organizationId: string,
  deliverableId: string,
  context?: ApiContext,
): Promise<ProjectDeliverableRevision[]> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${deliverableId}/revisions`, { organizationId }),
    { method: 'GET' },
    {
      ctx: context,
      schema: projectDeliverableRevisionSchema.array(),
    },
  );
}

export async function listStrategyFollowUps(
  organizationId: string,
  deliverableId: string,
  context?: ApiContext,
): Promise<StrategyFollowUp[]> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${deliverableId}/follow-ups`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: strategyFollowUpSchema.array() },
  );
}
export async function answerStrategyFollowUp(
  organizationId: string,
  deliverableId: string,
  questionId: string,
  payload: { answer?: string; document_id?: string },
  context?: ApiContext,
): Promise<StrategyFollowUp> {
  const url = withQuery(
    `${baseUrl}/${deliverableId}/follow-ups/${questionId}/answer`,
    { organizationId },
  );
  return apiFetchJson(
    url,
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: strategyFollowUpAnswerRequestSchema,
      schema: strategyFollowUpSchema,
    },
  );
}
export async function updateStrategyFollowUpStatus(
  organizationId: string,
  deliverableId: string,
  questionId: string,
  status: 'deferred' | 'dismissed',
  context?: ApiContext,
): Promise<StrategyFollowUp> {
  const url = withQuery(
    `${baseUrl}/${deliverableId}/follow-ups/${questionId}`,
    { organizationId },
  );
  const payload = { status };
  return apiFetchJson(
    url,
    { method: 'PATCH' },
    {
      ctx: context,
      body: payload,
      requestSchema: strategyFollowUpStatusRequestSchema,
      schema: strategyFollowUpSchema,
    },
  );
}

export async function releaseDeliverable(
  organizationId: string,
  deliverableId: string,
  context?: ApiContext,
): Promise<DeliverableRelease> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${deliverableId}/release`, { organizationId }),
    { method: 'POST' },
    { ctx: context, schema: deliverableReleaseSchema },
  );
}

export async function listDeliverableReleases(
  organizationId: string,
  deliverableId: string,
  context?: ApiContext,
): Promise<DeliverableRelease[]> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${deliverableId}/releases`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: deliverableReleaseSchema.array() },
  );
}
export async function requestDeliverableEvaluation(
  organizationId: string,
  deliverableId: string,
  payload: DeliverableEvaluationRequest = {},
  context?: ApiContext,
): Promise<DeliverableEvaluation> {
  const url = withQuery(`${baseUrl}/${deliverableId}/evaluations`, {
    organizationId,
  });
  return apiFetchJson(
    url,
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: deliverableEvaluationRequestSchema,
      schema: deliverableEvaluationSchema,
    },
  );
}

export async function listDeliverableEvaluations(
  organizationId: string,
  deliverableId: string,
  context?: ApiContext,
): Promise<DeliverableEvaluation[]> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${deliverableId}/evaluations`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: deliverableEvaluationSchema.array() },
  );
}

export async function retryDeliverableEvaluation(
  organizationId: string,
  deliverableId: string,
  evaluationId: string,
  context?: ApiContext,
): Promise<DeliverableEvaluation> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${deliverableId}/evaluations/${evaluationId}/retry`, {
      organizationId,
    }),
    { method: 'POST' },
    { ctx: context, schema: deliverableEvaluationSchema },
  );
}
export async function createDeliverableMeasurementIntent(
  organizationId: string,
  deliverableId: string,
  payload: DeliverableMeasurementIntentRequest,
  context?: ApiContext,
): Promise<DeliverableOutcomeScorecard> {
  const url = withQuery(`${baseUrl}/${deliverableId}/outcomes`, {
    organizationId,
  });
  return apiFetchJson(
    url,
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: deliverableMeasurementIntentRequestSchema,
      schema: deliverableOutcomeScorecardSchema,
    },
  );
}

export async function refreshDeliverableOutcomeScorecard(
  organizationId: string,
  deliverableId: string,
  measurementIntentId: string,
  context?: ApiContext,
): Promise<DeliverableOutcomeScorecard> {
  return apiFetchJson(
    withQuery(
      `${baseUrl}/${deliverableId}/outcomes/${measurementIntentId}/refresh`,
      { organizationId },
    ),
    { method: 'POST' },
    { ctx: context, schema: deliverableOutcomeScorecardSchema },
  );
}

export async function listDeliverableOutcomeScorecards(
  organizationId: string,
  deliverableId: string,
  revisionId?: string,
  context?: ApiContext,
): Promise<DeliverableOutcomeScorecard[]> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${deliverableId}/outcomes`, {
      organizationId,
      revision_id: revisionId || undefined,
    }),
    { method: 'GET' },
    { ctx: context, schema: deliverableOutcomeScorecardSchema.array() },
  );
}

export async function createProjectDeliverableRevision(
  organizationId: string,
  deliverableId: string,
  payload: ProjectDeliverableRevisionCreateRequest,
  context?: ApiContext,
): Promise<ProjectDeliverableRevision> {
  const url = withQuery(`${baseUrl}/${deliverableId}/revisions`, {
    organizationId,
  });
  return apiFetchJson(
    url,
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: projectDeliverableRevisionCreateRequestSchema,
      schema: projectDeliverableRevisionSchema,
    },
  );
}
