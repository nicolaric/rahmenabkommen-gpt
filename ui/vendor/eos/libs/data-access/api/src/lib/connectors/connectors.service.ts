import {
  apiFetch,
  apiFetchJson,
  withQuery,
  type ApiContext,
} from '@yeos/data-access/shared';
import {
  connectorArchiveResponseSchema,
  connectorAuthorizationUrlSchema,
  connectorDriveListSchema,
  connectorFolderListSchema,
  connectorOneDriveSchema,
  connectorSiteListSchema,
  connectorSiteSchema,
  connectorSourceCreateRequestSchema,
  connectorSourceItemListSchema,
  connectorSourceListSchema,
  connectorSourceSchema,
  connectorSyncRunListSchema,
  connectorTeamListSchema,
  connectorTeamLocationListSchema,
  microsoftConnectorStatusSchema,
  type ConnectorAuthorizationUrl,
  type ConnectorDrive,
  type ConnectorFolder,
  type ConnectorOneDrive,
  type ConnectorSite,
  type ConnectorSource,
  type ConnectorSourceCreateRequest,
  type ConnectorSourceItem,
  type ConnectorSourceItemStatus,
  type ConnectorSyncRun,
  type ConnectorTeam,
  type ConnectorTeamLocation,
  type MicrosoftConnectorStatus,
} from './connectors.schemas';

const baseUrl = `${import.meta.env.VITE_API_URL}/connectors`;

const segment = encodeURIComponent;

export async function getMicrosoftConnectorStatus(
  organizationId: string,
  context?: ApiContext,
): Promise<MicrosoftConnectorStatus> {
  return apiFetchJson(
    withQuery(`${baseUrl}/microsoft/status`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: microsoftConnectorStatusSchema },
  );
}

export async function startMicrosoftConnectorConsent(
  organizationId: string,
  context?: ApiContext,
): Promise<ConnectorAuthorizationUrl> {
  return apiFetchJson(
    withQuery(`${baseUrl}/microsoft/consent`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: connectorAuthorizationUrlSchema },
  );
}

export async function startMicrosoftConnectorSetup(
  organizationId: string,
  context?: ApiContext,
): Promise<ConnectorAuthorizationUrl> {
  return apiFetchJson(
    withQuery(`${baseUrl}/microsoft/setup`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: connectorAuthorizationUrlSchema },
  );
}

export async function disconnectMicrosoftConnector(
  organizationId: string,
  context?: ApiContext,
): Promise<void> {
  await apiFetch(
    withQuery(`${baseUrl}/microsoft/disconnect`, { organizationId }),
    { method: 'POST' },
    { ctx: context },
  );
}

export async function searchConnectorSites(
  organizationId: string,
  search: string,
  context?: ApiContext,
): Promise<ConnectorSite[]> {
  const response = await apiFetchJson<{ data: ConnectorSite[] }>(
    withQuery(`${baseUrl}/microsoft/sites`, {
      organizationId,
      search,
    }),
    { method: 'GET' },
    { ctx: context, schema: connectorSiteListSchema },
  );
  return response.data;
}

export async function resolveConnectorSite(
  organizationId: string,
  siteUrl: string,
  context?: ApiContext,
): Promise<ConnectorSite> {
  return apiFetchJson<ConnectorSite>(
    withQuery(`${baseUrl}/microsoft/sites/resolve`, {
      organizationId,
      url: siteUrl,
    }),
    { method: 'GET' },
    { ctx: context, schema: connectorSiteSchema },
  );
}

export async function listConnectorTeams(
  organizationId: string,
  context?: ApiContext,
): Promise<ConnectorTeam[]> {
  const response = await apiFetchJson<{ data: ConnectorTeam[] }>(
    withQuery(`${baseUrl}/microsoft/teams`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: connectorTeamListSchema },
  );
  return response.data;
}

export async function listConnectorTeamLocations(
  organizationId: string,
  teamId: string,
  context?: ApiContext,
): Promise<ConnectorTeamLocation[]> {
  const response = await apiFetchJson<{ data: ConnectorTeamLocation[] }>(
    withQuery(`${baseUrl}/microsoft/teams/${segment(teamId)}/locations`, {
      organizationId,
    }),
    { method: 'GET' },
    { ctx: context, schema: connectorTeamLocationListSchema },
  );
  return response.data;
}

export async function getMyConnectorOneDrive(
  organizationId: string,
  context?: ApiContext,
): Promise<ConnectorOneDrive> {
  return apiFetchJson<ConnectorOneDrive>(
    withQuery(`${baseUrl}/microsoft/onedrive`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: connectorOneDriveSchema },
  );
}

export async function listConnectorDrives(
  organizationId: string,
  siteId: string,
  context?: ApiContext,
): Promise<ConnectorDrive[]> {
  const response = await apiFetchJson<{ data: ConnectorDrive[] }>(
    withQuery(`${baseUrl}/microsoft/sites/${segment(siteId)}/drives`, {
      organizationId,
    }),
    { method: 'GET' },
    { ctx: context, schema: connectorDriveListSchema },
  );
  return response.data;
}

export async function listConnectorFolders(
  organizationId: string,
  driveId: string,
  itemId: string | null,
  context?: ApiContext,
): Promise<ConnectorFolder[]> {
  const response = await apiFetchJson<{ data: ConnectorFolder[] }>(
    withQuery(`${baseUrl}/microsoft/drives/${segment(driveId)}/folders`, {
      organizationId,
      itemId: itemId ?? undefined,
    }),
    { method: 'GET' },
    { ctx: context, schema: connectorFolderListSchema },
  );
  return response.data;
}

export async function listConnectorSources(
  organizationId: string,
  options: { workspaceId?: string } = {},
  context?: ApiContext,
): Promise<ConnectorSource[]> {
  const response = await apiFetchJson<{ data: ConnectorSource[] }>(
    withQuery(`${baseUrl}/sources`, {
      organizationId,
      targetWorkspaceId: options.workspaceId,
    }),
    { method: 'GET' },
    { ctx: context, schema: connectorSourceListSchema },
  );
  return response.data;
}

export async function createConnectorSource(
  organizationId: string,
  payload: ConnectorSourceCreateRequest,
  context?: ApiContext,
): Promise<ConnectorSource> {
  return apiFetchJson(
    withQuery(`${baseUrl}/sources`, { organizationId }),
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: connectorSourceCreateRequestSchema,
      schema: connectorSourceSchema,
    },
  );
}

export async function setConnectorSourceStatus(
  organizationId: string,
  sourceId: string,
  status: 'active' | 'paused',
  context?: ApiContext,
): Promise<ConnectorSource> {
  return apiFetchJson(
    withQuery(`${baseUrl}/sources/${segment(sourceId)}`, { organizationId }),
    { method: 'PATCH' },
    { ctx: context, body: { status }, schema: connectorSourceSchema },
  );
}

export async function syncConnectorSource(
  organizationId: string,
  sourceId: string,
  context?: ApiContext,
): Promise<ConnectorSource> {
  return apiFetchJson(
    withQuery(`${baseUrl}/sources/${segment(sourceId)}/sync`, {
      organizationId,
    }),
    { method: 'POST' },
    { ctx: context, schema: connectorSourceSchema },
  );
}

export async function regrantConnectorSource(
  organizationId: string,
  sourceId: string,
  context?: ApiContext,
): Promise<ConnectorSource> {
  return apiFetchJson(
    withQuery(`${baseUrl}/sources/${segment(sourceId)}/regrant`, {
      organizationId,
    }),
    { method: 'POST' },
    { ctx: context, schema: connectorSourceSchema },
  );
}

export async function archiveConnectorSource(
  organizationId: string,
  sourceId: string,
  deleteDocuments: boolean,
  context?: ApiContext,
): Promise<number> {
  const response = await apiFetchJson<{ deleted_documents: number }>(
    withQuery(`${baseUrl}/sources/${segment(sourceId)}`, {
      organizationId,
      deleteDocuments: String(deleteDocuments),
    }),
    { method: 'DELETE' },
    { ctx: context, schema: connectorArchiveResponseSchema },
  );
  return response.deleted_documents;
}

export async function listConnectorSyncRuns(
  organizationId: string,
  sourceId: string,
  context?: ApiContext,
): Promise<ConnectorSyncRun[]> {
  const response = await apiFetchJson<{ data: ConnectorSyncRun[] }>(
    withQuery(`${baseUrl}/sources/${segment(sourceId)}/runs`, {
      organizationId,
    }),
    { method: 'GET' },
    { ctx: context, schema: connectorSyncRunListSchema },
  );
  return response.data;
}

export async function listConnectorSourceItems(
  organizationId: string,
  sourceId: string,
  statuses: ConnectorSourceItemStatus[] = ['failed'],
  context?: ApiContext,
): Promise<ConnectorSourceItem[]> {
  const response = await apiFetchJson<{ data: ConnectorSourceItem[] }>(
    withQuery(`${baseUrl}/sources/${segment(sourceId)}/items`, {
      organizationId,
      status: statuses,
    }),
    { method: 'GET' },
    { ctx: context, schema: connectorSourceItemListSchema },
  );
  return response.data;
}
