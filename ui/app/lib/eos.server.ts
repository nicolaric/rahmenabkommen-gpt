/**
 * Server-side access to eos-api (yeos) with the organization's service key.
 * Shared by the browser proxy route and the conversation sync action.
 */
import type { ConversationStreamMessage } from '@eos/app-ui/shared/client';

export function getEosEnv() {
  const apiUrl = process.env.EOS_API_URL?.replace(/\/$/, '');
  const apiKey = process.env.EOS_API_SERVICE_KEY;
  const organizationId = process.env.YEOS_ORGANIZATION_ID;
  const workspaceId = process.env.YEOS_WORKSPACE_ID || undefined;

  if (!apiUrl || !apiKey || !organizationId) {
    throw new Error(
      'Missing EOS_API_URL / EOS_API_SERVICE_KEY / YEOS_ORGANIZATION_ID configuration',
    );
  }

  return { apiUrl, apiKey, organizationId, workspaceId };
}

/**
 * Builds an eos-api URL pinned to our organization and workspace. The URL is
 * built with the URL parser and the parsed path must be exactly
 * `<api>/v1/<path>`, so no `..` or encoded separator can move it elsewhere on
 * eos-api. Returns null otherwise.
 */
export function eosUrl(path: string, search = ''): string | null {
  const { apiUrl, organizationId, workspaceId } = getEosEnv();
  const base = new URL(apiUrl);
  const expectedPath = `${base.pathname.replace(/\/+$/, '')}/v1/${path}`;
  const url = new URL(expectedPath, base);
  if (url.origin !== base.origin || url.pathname !== expectedPath) {
    return null;
  }

  const query = new URLSearchParams(search);
  query.set('organizationId', organizationId);
  if (workspaceId) {
    query.set('workspaceId', workspaceId);
  } else {
    query.delete('workspaceId');
  }
  url.search = query.toString();
  return url.toString();
}

export const UUID =
  '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const UUID_PATTERN = new RegExp(`^${UUID}$`);

export type EosMessage = Pick<
  ConversationStreamMessage,
  'id' | 'question' | 'answer' | 'timestamp' | 'sources' | 'citations'
>;

type EosConversation = {
  id: string;
  is_streaming: boolean;
  messages: EosMessage[];
};

/**
 * Reads a conversation as the visitor who started it: yeos only returns
 * conversations bound to `visitorId`, so nobody can store or share another
 * visitor's answers by sending its id.
 */
export async function getEosConversation(
  conversationId: string,
  visitorId: string,
) {
  const url = UUID_PATTERN.test(conversationId)
    ? eosUrl(`conversations/${conversationId}`)
    : null;
  if (!url) {
    throw new Response('Conversation not found', { status: 404 });
  }

  const { apiKey } = getEosEnv();
  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${apiKey}`,
      'X-Yeos-Visitor-Id': visitorId,
    },
  });

  if (!response.ok) {
    throw new Response('Conversation not found', { status: response.status });
  }

  return (await response.json()) as EosConversation;
}
