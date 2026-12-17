import {
  apiFetch,
  apiFetchJson,
  withQuery,
  type ApiContext,
} from '@yeos/data-access/shared';
import {
  addWorkspaceMembersRequestSchema,
  addWorkspaceMembersResponseSchema,
  createWorkspaceRequestSchema,
  disableWorkspaceResponseSchema,
  enableWorkspaceResponseSchema,
  removeWorkspaceMemberResponseSchema,
  updateWorkspaceMemberRoleRequestSchema,
  updateWorkspaceMemberRoleResponseSchema,
  updateWorkspaceRequestSchema,
  updateWorkspaceWatcherRequestSchema,
  workspaceListResponseSchema,
  workspaceMemberListResponseSchema,
  workspaceSchema,
  workspaceWatcherSchema,
  type WorkspaceWatcher,
} from './workspaces.schemas';
import type {
  AddWorkspaceMembersRequest,
  AddWorkspaceMembersResponse,
  CreateWorkspaceRequest,
  DisableWorkspaceResponse,
  EnableWorkspaceResponse,
  RemoveWorkspaceMemberResponse,
  UpdateWorkspaceMemberRoleRequest,
  UpdateWorkspaceMemberRoleResponse,
  UpdateWorkspaceRequest,
  Workspace,
  WorkspaceListResponse,
  WorkspaceMemberListResponse,
} from './workspaces.schemas';

const baseUrl = `${import.meta.env.VITE_API_URL}/workspaces`;

const workspaceUrl = (organizationId: string, path = '') =>
  withQuery(`${baseUrl}${path}`, { organizationId });

export async function listWorkspaces(
  organizationId: string,
  context?: ApiContext,
): Promise<WorkspaceListResponse> {
  return apiFetchJson(
    workspaceUrl(organizationId),
    {},
    { ctx: context, schema: workspaceListResponseSchema },
  );
}

export async function getWorkspace(
  organizationId: string,
  workspaceId: string,
  context?: ApiContext,
): Promise<Workspace> {
  return apiFetchJson(
    workspaceUrl(organizationId, `/${workspaceId}`),
    {},
    { ctx: context, schema: workspaceSchema },
  );
}

export async function createWorkspace(
  organizationId: string,
  payload: CreateWorkspaceRequest,
  context?: ApiContext,
): Promise<Workspace> {
  return apiFetchJson(
    workspaceUrl(organizationId),
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: createWorkspaceRequestSchema,
      schema: workspaceSchema,
    },
  );
}

export async function updateWorkspace(
  organizationId: string,
  workspaceId: string,
  payload: UpdateWorkspaceRequest,
  context?: ApiContext,
): Promise<void> {
  await apiFetch(
    workspaceUrl(organizationId, `/${workspaceId}`),
    { method: 'PUT' },
    {
      ctx: context,
      body: payload,
      requestSchema: updateWorkspaceRequestSchema,
    },
  );
}

export async function disableWorkspace(
  organizationId: string,
  workspaceId: string,
  context?: ApiContext,
): Promise<DisableWorkspaceResponse> {
  return apiFetchJson(
    workspaceUrl(organizationId, `/${workspaceId}/disable`),
    { method: 'POST' },
    { ctx: context, schema: disableWorkspaceResponseSchema },
  );
}

export async function enableWorkspace(
  organizationId: string,
  workspaceId: string,
  context?: ApiContext,
): Promise<EnableWorkspaceResponse> {
  return apiFetchJson(
    workspaceUrl(organizationId, `/${workspaceId}/enable`),
    { method: 'POST' },
    { ctx: context, schema: enableWorkspaceResponseSchema },
  );
}

export async function deleteWorkspace(
  organizationId: string,
  workspaceId: string,
  context?: ApiContext,
): Promise<void> {
  await apiFetch(
    workspaceUrl(organizationId, `/${workspaceId}`),
    { method: 'DELETE' },
    { ctx: context },
  );
}

export async function listWorkspaceMembers(
  organizationId: string,
  workspaceId: string,
  context?: ApiContext,
): Promise<WorkspaceMemberListResponse> {
  return apiFetchJson(
    workspaceUrl(organizationId, `/${workspaceId}/members`),
    {},
    { ctx: context, schema: workspaceMemberListResponseSchema },
  );
}

export async function addWorkspaceMembers(
  organizationId: string,
  workspaceId: string,
  payload: AddWorkspaceMembersRequest,
  context?: ApiContext,
): Promise<AddWorkspaceMembersResponse> {
  return apiFetchJson(
    workspaceUrl(organizationId, `/${workspaceId}/members`),
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: addWorkspaceMembersRequestSchema,
      schema: addWorkspaceMembersResponseSchema,
    },
  );
}

export async function removeWorkspaceMember(
  organizationId: string,
  workspaceId: string,
  identityId: string,
  context?: ApiContext,
): Promise<RemoveWorkspaceMemberResponse> {
  return apiFetchJson(
    workspaceUrl(organizationId, `/${workspaceId}/members/${identityId}`),
    { method: 'DELETE' },
    { ctx: context, schema: removeWorkspaceMemberResponseSchema },
  );
}

export async function updateWorkspaceMemberRole(
  organizationId: string,
  workspaceId: string,
  identityId: string,
  payload: UpdateWorkspaceMemberRoleRequest,
  context?: ApiContext,
): Promise<UpdateWorkspaceMemberRoleResponse> {
  return apiFetchJson(
    workspaceUrl(organizationId, `/${workspaceId}/members/${identityId}/role`),
    { method: 'PATCH' },
    {
      ctx: context,
      body: payload,
      requestSchema: updateWorkspaceMemberRoleRequestSchema,
      schema: updateWorkspaceMemberRoleResponseSchema,
    },
  );
}

export async function getWorkspaceWatcher(
  organizationId: string,
  workspaceId: string,
  context?: ApiContext,
): Promise<WorkspaceWatcher> {
  return apiFetchJson(
    workspaceUrl(organizationId, `/${workspaceId}/watcher`),
    { method: 'GET' },
    { ctx: context, schema: workspaceWatcherSchema },
  );
}

export async function setWorkspaceWatcher(
  organizationId: string,
  workspaceId: string,
  enabled: boolean,
  context?: ApiContext,
): Promise<WorkspaceWatcher> {
  return apiFetchJson(
    workspaceUrl(organizationId, `/${workspaceId}/watcher`),
    { method: 'PUT' },
    {
      ctx: context,
      body: { enabled },
      requestSchema: updateWorkspaceWatcherRequestSchema,
      schema: workspaceWatcherSchema,
    },
  );
}
