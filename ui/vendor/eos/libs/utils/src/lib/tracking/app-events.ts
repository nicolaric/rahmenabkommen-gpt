import type { SignupEventData } from './signup';
import { trackUmamiEvent } from './umami';

/**
 * The product events app-ui reports to Umami, with the data each carries.
 * Umami is cookieless (a visitor is a daily hash), so these answer "where in
 * the UI do people stop" within a session; who activated over days is a
 * question for the database. Never put names, file names, questions or other
 * personal data in here.
 */
export type AppEvents = {
  /**
   * A new account reached the welcome step (registered, signed in, no
   * organization yet); once per browser. Also sent to yeos.ai's website.
   */
  registered: undefined;
  /** A completed signup (the welcome step's redirect) and its campaign. */
  signup: SignupEventData;

  /** A link to the documents page was followed. */
  upload_nudge_clicked: {
    source: 'welcome_card' | 'new_conversation';
  };
  /** The welcome card to the tools was followed. */
  tools_nudge_clicked: { source: 'welcome_card' };
  /** An upload way was picked on the documents page. */
  upload_opened: {
    source: 'header_menu' | 'empty_state';
    kind: 'files' | 'folder' | 'template' | 'website';
  };
  /** Files (or a website) were sent. `types`: their extensions, e.g. "docx,pdf". */
  upload_started: {
    method: 'picker' | 'drop' | 'template' | 'website';
    files: number;
    types?: string;
  };
  upload_completed: {
    method: 'picker' | 'drop' | 'template' | 'website' | 'retry';
    files: number;
  };
  upload_failed: {
    method: 'picker' | 'drop' | 'template' | 'website' | 'retry';
    reason: 'rejected' | 'duplicate' | 'limit' | 'error' | 'read_error';
    files?: number;
  };
  /** Microsoft 365 consent came back granted. */
  knowledge_connector_authorized: { provider: 'microsoft365' };
  /** A SharePoint, Teams or OneDrive source was added. */
  knowledge_source_added: { kind: string };

  /** A question was sent. `has_documents` is known for new conversations. */
  question_asked: {
    new_conversation: boolean;
    via: 'composer' | 'dictation' | 'follow_up';
    attachments: number;
    has_documents?: boolean;
  };
  answer_rated: { rating: 'up' | 'down' };
  /** A suggested action under an answer was followed. */
  suggested_action_clicked: { action: string };

  /** A plan limit stopped the user; the upsell is shown. */
  limit_reached: { kind: 'documents' | 'questions' | 'members' };
  /** A way to a bigger plan was followed. */
  upgrade_clicked: {
    source: 'upload_dialog' | 'chat_block' | 'members_dialog';
    target: 'plans_page' | 'checkout';
  };
  /** A Stripe checkout is being opened. */
  checkout_started: {
    plan: string;
    source: 'upload_dialog' | 'plans_page';
  };

  /** The dialog to add people was opened. */
  invite_opened: { scope: 'organization' | 'workspace' };
  /** People were added to the organization or a workspace. */
  invite_sent: { count: number; scope: 'organization' | 'workspace' };
  /** A pending invitee was sent a new invite link. */
  invite_resent: { scope: 'organization' };

  /**
   * A deltos was opened: from its card under an answer, while the answer
   * writes it, from a link to the conversation, on the created documents page
   * or on a page it was shared to.
   */
  deltos_opened: {
    via: 'card' | 'writing' | 'link' | 'documents' | 'shared';
  };
  /** A deltos version was downloaded; `view` shared: by someone it was shared with. */
  deltos_downloaded: { format: 'pdf' | 'docx'; view: 'member' | 'shared' };
  /** A deltos was shared: with `people` by name or email, or as a link. */
  deltos_shared: {
    audience: 'people' | 'workspace' | 'organization' | 'public';
    people?: number;
  };

  /** An error toast was shown; `path` with IDs replaced by `:id`. */
  error_shown: { path: string };
};

export type AppEventName = keyof AppEvents;

/** Records one of the {@link AppEvents}. */
export function trackAppEvent<K extends AppEventName>(
  name: K,
  ...data: AppEvents[K] extends undefined ? [] : [AppEvents[K]]
): void {
  const payload = data[0] as
    | Record<string, string | number | boolean>
    | undefined;
  if (!payload) {
    trackUmamiEvent(name);
    return;
  }
  // Optional fields left undefined would be sent as nulls.
  const defined = Object.fromEntries(
    Object.entries(payload).filter(([, value]) => value !== undefined),
  );
  trackUmamiEvent(name, defined);
}

/** The files' distinct extensions, sorted and joined: "docx,pdf". */
export function fileTypesOf(files: ArrayLike<{ name: string }>): string {
  const types = new Set<string>();
  for (const { name } of Array.from(files)) {
    const dot = name.lastIndexOf('.');
    types.add(dot > 0 ? name.slice(dot + 1).toLowerCase() : 'none');
  }
  return Array.from(types).sort().slice(0, 10).join(',');
}
