import {
  apiFetch,
  apiFetchJson,
  withQuery,
  type ApiContext,
} from '@yeos/data-access/shared';
import {
  addMembersRequestSchema,
  memberResponseSchema,
  updateMemberRoleRequestSchema,
} from './members.schemas';
import type {
  AddMembersRequest,
  MemberResponse,
  UpdateMemberRoleRequest,
} from './members.schemas';

const baseUrl = `${import.meta.env.VITE_API_URL}/organizations/members`;

export async function listMembers(
  organizationId: string,
  pagination: { page: number; pageSize: number },
  context?: ApiContext,
): Promise<MemberResponse> {
  return apiFetchJson(
    withQuery(baseUrl, {
      organizationId,
      page_size: pagination.pageSize,
      page: pagination.page,
    }),
    {},
    { ctx: context, schema: memberResponseSchema },
  );
}

export async function addMembers(
  organizationId: string,
  payload: AddMembersRequest,
): Promise<void> {
  await apiFetch(
    withQuery(baseUrl, { organizationId }),
    { method: 'POST' },
    { body: payload, requestSchema: addMembersRequestSchema },
  );
}

export async function removeMember(
  memberId: string,
  organizationId: string,
): Promise<void> {
  await apiFetch(withQuery(`${baseUrl}/${memberId}`, { organizationId }), {
    method: 'DELETE',
  });
}

/** Emails a new invite link to a member who never signed in (409 otherwise). */
export async function resendMemberInvitation(
  memberId: string,
  organizationId: string,
): Promise<void> {
  await apiFetch(
    withQuery(`${baseUrl}/${memberId}/invitation`, { organizationId }),
    { method: 'POST' },
  );
}

export async function leaveOrganization(
  organizationId: string,
  context?: ApiContext,
): Promise<void> {
  await apiFetch(
    withQuery(`${baseUrl}/me`, { organizationId }),
    { method: 'DELETE' },
    { ctx: context },
  );
}

export async function updateMemberRole(
  memberId: string,
  organizationId: string,
  payload: UpdateMemberRoleRequest,
): Promise<void> {
  await apiFetch(
    withQuery(`${baseUrl}/${memberId}/role`, { organizationId }),
    { method: 'PATCH' },
    { body: payload, requestSchema: updateMemberRoleRequestSchema },
  );
}
