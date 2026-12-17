import type { DeltosVersion, SharedDeltosView } from '@yeos/data-access/api';
import { useTranslation } from 'react-i18next';
import type { DeltosSource } from './deltos-panel';
import type { DeltosPdfDownload } from './deltos-pdf';

/** The one version a share gives, as the panel reads versions. */
export function sharedDeltosVersion(view: SharedDeltosView): DeltosVersion {
  return {
    deltos_id: view.deltos_id,
    conversation_id: view.conversation_id ?? '',
    kind: view.kind,
    body_format: view.body_format,
    version: view.version,
    current_version: view.version,
    title: view.title,
    body: view.body,
    citations: view.citations,
    change_note: null,
    author_kind: 'agent',
    author_identity_id: null,
    created_at: view.created_at,
  };
}

/**
 * A deltos someone shared: read-only, one version, no history, no sharing on.
 * Pictures and files come from where the share is read (member or token).
 */
export function sharedDeltosSource(
  view: SharedDeltosView,
  serve: {
    imageUrl: (displayRef: string) => string | null;
    pdf?: DeltosPdfDownload;
    word?: DeltosPdfDownload;
  },
): DeltosSource {
  const version = sharedDeltosVersion(view);
  return {
    version: async () => version,
    summary: async () => undefined,
    imageUrl: (_version, displayRef) => serve.imageUrl(displayRef),
    pdf: serve.pdf,
    word: serve.word,
  };
}

/** "Geteilt von <Name>, <Organisation>", or nothing when the name is unknown. */
export function DeltosSharedBy({
  sharedBy,
}: {
  sharedBy: SharedDeltosView['shared_by'];
}) {
  const { t } = useTranslation('chatKit');
  const name = sharedBy.name?.trim();
  if (!name) return null;
  const organization = sharedBy.organization?.trim();
  return (
    <span>
      {organization
        ? t('deltos.sharedBy', { name, organization })
        : t('deltos.sharedByName', { name })}
    </span>
  );
}
