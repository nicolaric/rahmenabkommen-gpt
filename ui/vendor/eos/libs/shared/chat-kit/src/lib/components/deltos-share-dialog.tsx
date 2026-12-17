import {
  isApiErrorStatus,
  type DeltosShare,
  type DeltosShareCreateRequest,
  type DeltosShares,
  type DeltosShareUpdateRequest,
} from '@yeos/data-access/api';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Switch,
  Textarea,
} from '@yeos/shared/ui';
import { Check, Link2, Loader2, Mail, User, X } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { trackAppEvent } from '@yeos/utils';
import { useTranslation } from 'react-i18next';
import { MENU_ITEM_CLASS, MENU_SURFACE_CLASS } from './document-context-picker';

/** Someone of the organization or workspace who can be invited. */
export type DeltosShareCandidate = {
  identity_id: string;
  name?: string | null;
  email?: string | null;
};

/**
 * Where the panel manages a deltos's grants (design D9/D10). Unset where the
 * reader may not share.
 */
export type DeltosSharesSource = {
  list: (deltosId: string) => Promise<DeltosShares>;
  create: (
    deltosId: string,
    request: DeltosShareCreateRequest,
  ) => Promise<DeltosShares>;
  update: (
    deltosId: string,
    shareId: string,
    patch: DeltosShareUpdateRequest,
  ) => Promise<DeltosShare>;
  remove: (deltosId: string, shareId: string) => Promise<void>;
  /** The people who can be picked (member picker). */
  candidates: () => Promise<DeltosShareCandidate[]>;
  /** The conversation lies in a workspace: offers the workspace link. */
  inWorkspace: boolean;
};

type LinkAudience = 'workspace' | 'organization' | 'public';
type Person =
  | { kind: 'member'; identity_id: string; label: string }
  | { kind: 'email'; email: string };

export const DELTOS_SHARE_MESSAGE_MAX = 500;
const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
const EXPIRY_DAYS = [1, 7, 30] as const;

const candidateLabel = (person: DeltosShareCandidate) =>
  person.name || person.email || person.identity_id;
const personKey = (person: Person) =>
  person.kind === 'member' ? person.identity_id : person.email;

/**
 * Shares one deltos: invite people by name or email, switch on links for the
 * workspace, the organization or the public, and end grants.
 */
export function DeltosShareDialog({
  open,
  onOpenChange,
  shares,
  deltosId,
  title,
  version,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shares: DeltosSharesSource;
  deltosId: string;
  title: string;
  /** The version on screen, which can be pinned. */
  version?: number;
}) {
  const { t, i18n } = useTranslation('chatKit');
  const [list, setList] = useState<DeltosShares | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [candidates, setCandidates] = useState<DeltosShareCandidate[] | null>(
    null,
  );
  const [people, setPeople] = useState<Person[]>([]);
  const [query, setQuery] = useState('');
  const [suggesting, setSuggesting] = useState(false);
  const [message, setMessage] = useState('');
  const [pinned, setPinned] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const ids = useId();

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setList(null);
    setLoadFailed(false);
    setError(null);
    setNotice(null);
    shares.list(deltosId).then(
      (loaded) => {
        if (!cancelled) setList(loaded);
      },
      () => {
        if (!cancelled) setLoadFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [open, shares, deltosId]);

  const loadCandidates = () => {
    if (candidates !== null) return;
    setCandidates([]);
    shares.candidates().then(setCandidates, () => setCandidates([]));
  };

  const granted = useMemo(() => {
    const keys = new Set<string>();
    for (const share of list?.shares ?? []) {
      if (share.identity_id) keys.add(share.identity_id);
      if (share.email) keys.add(share.email.toLowerCase());
    }
    return keys;
  }, [list]);
  const chosen = new Set(people.map(personKey));
  const needle = query.trim().toLowerCase();
  const suggestions = (candidates ?? [])
    .filter(
      (person) =>
        !chosen.has(person.identity_id) &&
        !granted.has(person.identity_id) &&
        !granted.has((person.email ?? '').toLowerCase()) &&
        (!needle ||
          candidateLabel(person).toLowerCase().includes(needle) ||
          (person.email ?? '').toLowerCase().includes(needle)),
    )
    .slice(0, 6);

  const allowed = list?.allowed ?? { public: false, external_email: false };
  const linkOf = (audience: LinkAudience) =>
    list?.shares.find((share) => share.audience === audience);
  const audiences: LinkAudience[] = [
    ...(shares.inWorkspace || linkOf('workspace')
      ? (['workspace'] as const)
      : []),
    'organization',
    ...(allowed.public ? (['public'] as const) : []),
  ];

  const addMember = (person: DeltosShareCandidate) => {
    setPeople((current) => [
      ...current,
      {
        kind: 'member',
        identity_id: person.identity_id,
        label: candidateLabel(person),
      },
    ]);
    setQuery('');
    setError(null);
  };

  /** The typed text as a person, or why it is not one. */
  const parseTyped = (
    raw: string,
  ): { person: Person | null } | { error: string } => {
    const text = raw
      .trim()
      .replace(/[,;]+$/, '')
      .trim();
    if (!text) return { person: null };
    const email = text.toLowerCase();
    const member = (candidates ?? []).find(
      (person) => person.email?.toLowerCase() === email,
    );
    if (member) {
      return {
        person: {
          kind: 'member',
          identity_id: member.identity_id,
          label: candidateLabel(member),
        },
      };
    }
    if (!EMAIL.test(text)) return { error: t('deltos.share.invalidEmail') };
    if (!allowed.external_email)
      return { error: t('deltos.share.externalOff') };
    return { person: { kind: 'email', email } };
  };

  /** Adds the typed person; false when the text is not one. */
  const addTyped = (raw: string = query): boolean => {
    const parsed = parseTyped(raw);
    if ('error' in parsed) {
      setError(parsed.error);
      return false;
    }
    const person = parsed.person;
    if (person && !chosen.has(personKey(person))) {
      setPeople((current) => [...current, person]);
    }
    setQuery('');
    setError(null);
    return true;
  };

  const failure = (caught: unknown) => {
    if (isApiErrorStatus(caught, 429)) return t('deltos.share.tooMany');
    if (isApiErrorStatus(caught, 403)) return t('deltos.share.forbidden');
    if (isApiErrorStatus(caught, 422)) return t('deltos.share.invalid');
    return t('deltos.share.failed');
  };

  const run = async (key: string, action: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (caught) {
      setError(failure(caught));
    } finally {
      setBusy(null);
    }
  };

  const pinnedVersion = pinned && version ? version : null;

  const send = () => {
    const parsed = parseTyped(query);
    if ('error' in parsed) {
      setError(parsed.error);
      return;
    }
    const typed = parsed.person;
    const all =
      typed && !chosen.has(personKey(typed)) ? [...people, typed] : people;
    if (all.length === 0) return;
    void run('send', async () => {
      const text = message.trim();
      setList(
        await shares.create(deltosId, {
          people: all.map((person) =>
            person.kind === 'member'
              ? { identity_id: person.identity_id }
              : { email: person.email },
          ),
          ...(text ? { message: text.slice(0, DELTOS_SHARE_MESSAGE_MAX) } : {}),
          pinned_version: pinnedVersion,
        }),
      );
      trackAppEvent('deltos_shared', {
        audience: 'people',
        people: all.length,
      });
      setPeople([]);
      setQuery('');
      setMessage('');
      setNotice(t('deltos.share.sent', { count: all.length }));
    });
  };

  const toggleLink = (audience: LinkAudience, on: boolean) =>
    run(audience, async () => {
      if (on) {
        setList(
          await shares.create(deltosId, {
            audiences: [audience],
            pinned_version: pinnedVersion,
          }),
        );
        trackAppEvent('deltos_shared', { audience });
        return;
      }
      const share = linkOf(audience);
      if (share) await removeShare(share);
    });

  const removeShare = async (share: DeltosShare) => {
    await shares.remove(deltosId, share.id);
    setList((current) =>
      current
        ? {
            ...current,
            shares: current.shares.filter((item) => item.id !== share.id),
          }
        : current,
    );
  };

  const setExpiry = (share: DeltosShare, days: number | null) =>
    run(share.id, async () => {
      const expires_at =
        days === null
          ? null
          : new Date(Date.now() + days * 86_400_000).toISOString();
      const updated = await shares.update(deltosId, share.id, { expires_at });
      setList((current) =>
        current
          ? {
              ...current,
              shares: current.shares.map((item) =>
                item.id === share.id ? { ...item, ...updated } : item,
              ),
            }
          : current,
      );
    });

  const copy = async (share: DeltosShare) => {
    try {
      await navigator.clipboard.writeText(share.url);
      setCopied(share.id);
      window.setTimeout(
        () => setCopied((current) => (current === share.id ? null : current)),
        1500,
      );
    } catch {
      setError(t('deltos.share.copyFailed'));
    }
  };

  const date = (value: string) =>
    new Date(value).toLocaleDateString(i18n?.language, { dateStyle: 'medium' });
  const audienceLabel = (audience: DeltosShare['audience']) =>
    t(`deltos.share.audience.${audience}`);
  const shareLabel = (share: DeltosShare) =>
    share.audience === 'person'
      ? share.name || share.email || t('deltos.share.someone')
      : audienceLabel(share.audience);
  const shareDetail = (share: DeltosShare, withExpiry = true) =>
    [
      share.audience === 'person' && share.name && share.email
        ? share.email
        : null,
      share.pinned_version
        ? t('deltos.share.versionPinned', { version: share.pinned_version })
        : t('deltos.share.versionNewest'),
      withExpiry && share.expires_at
        ? t('deltos.share.expiresOn', { date: date(share.expires_at) })
        : null,
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        overlayClassName="z-[110]"
        className="z-[110] max-h-[90dvh] gap-5 overflow-y-auto sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle>{t('deltos.share.title', { title })}</DialogTitle>
          <DialogDescription>{t('deltos.share.description')}</DialogDescription>
        </DialogHeader>

        {loadFailed ? (
          <p role="alert" className="text-sm text-destructive">
            {t('deltos.share.loadFailed')}
          </p>
        ) : !list ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 aria-hidden className="size-4 animate-spin" />
            {t('deltos.loading')}
          </p>
        ) : !list.can_share ? (
          <p className="text-sm text-muted-foreground">
            {t('deltos.share.notAllowed')}
          </p>
        ) : (
          <>
            <section aria-labelledby={`${ids}-people`} className="space-y-2">
              <h3 id={`${ids}-people`} className="text-sm font-medium">
                {t('deltos.share.people')}
              </h3>
              {people.length ? (
                <ul className="flex flex-wrap gap-1.5">
                  {people.map((person) => {
                    const label =
                      person.kind === 'member' ? person.label : person.email;
                    return (
                      <li
                        key={personKey(person)}
                        className="flex max-w-full items-center gap-1 rounded-full bg-muted py-0.5 pl-2.5 pr-1 text-sm"
                      >
                        {person.kind === 'member' ? (
                          <User aria-hidden className="size-3.5 shrink-0" />
                        ) : (
                          <Mail aria-hidden className="size-3.5 shrink-0" />
                        )}
                        <span className="min-w-0 truncate">{label}</span>
                        <button
                          type="button"
                          aria-label={t('deltos.share.removePerson', {
                            name: label,
                          })}
                          className="rounded-full p-0.5 hover:bg-background"
                          onClick={() =>
                            setPeople((current) =>
                              current.filter(
                                (item) => personKey(item) !== personKey(person),
                              ),
                            )
                          }
                        >
                          <X aria-hidden className="size-3.5" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
              <div className="relative">
                <Input
                  value={query}
                  aria-label={t('deltos.share.peopleField')}
                  placeholder={
                    allowed.external_email
                      ? t('deltos.share.peoplePlaceholder')
                      : t('deltos.share.membersPlaceholder')
                  }
                  autoComplete="off"
                  onFocus={() => {
                    loadCandidates();
                    setSuggesting(true);
                  }}
                  onBlur={() => setSuggesting(false)}
                  onChange={(event) => {
                    loadCandidates();
                    setSuggesting(true);
                    setError(null);
                    const value = event.target.value;
                    // A comma or semicolon ends an address.
                    if (/[,;]$/.test(value)) addTyped(value);
                    else setQuery(value);
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter') return;
                    event.preventDefault();
                    const first = suggestions[0];
                    if (first && needle && !EMAIL.test(query.trim())) {
                      addMember(first);
                    } else {
                      addTyped();
                    }
                  }}
                />
                {suggesting && suggestions.length > 0 ? (
                  <div
                    role="listbox"
                    aria-label={t('deltos.share.suggestions')}
                    className={`absolute inset-x-0 top-full z-10 mt-1 max-h-60 overflow-y-auto ${MENU_SURFACE_CLASS}`}
                  >
                    {suggestions.map((person) => (
                      <button
                        key={person.identity_id}
                        type="button"
                        role="option"
                        aria-selected={false}
                        className={MENU_ITEM_CLASS}
                        // Before the input's blur closes the list.
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => addMember(person)}
                      >
                        <User />
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate">
                            {candidateLabel(person)}
                          </span>
                          {person.name && person.email ? (
                            <span className="truncate text-xs text-muted-foreground">
                              {person.email}
                            </span>
                          ) : null}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
              {!allowed.external_email ? (
                <p className="text-xs text-muted-foreground">
                  {t('deltos.share.externalOff')}
                </p>
              ) : null}
              {people.length > 0 ? (
                <>
                  <Textarea
                    value={message}
                    maxLength={DELTOS_SHARE_MESSAGE_MAX}
                    aria-label={t('deltos.share.message')}
                    placeholder={t('deltos.share.messagePlaceholder')}
                    onChange={(event) => setMessage(event.target.value)}
                    className="min-h-20"
                  />
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {message.length}/{DELTOS_SHARE_MESSAGE_MAX}
                    </span>
                    <Button
                      type="button"
                      disabled={busy !== null}
                      onClick={send}
                    >
                      {busy === 'send' ? (
                        <Loader2 aria-hidden className="animate-spin" />
                      ) : null}
                      {t('deltos.share.send')}
                    </Button>
                  </div>
                </>
              ) : null}
            </section>

            <section aria-labelledby={`${ids}-links`} className="space-y-1">
              <h3 id={`${ids}-links`} className="text-sm font-medium">
                {t('deltos.share.links')}
              </h3>
              <ul className="divide-y divide-border">
                {audiences.map((audience) => {
                  const share = linkOf(audience);
                  const switchId = `${ids}-${audience}`;
                  return (
                    <li
                      key={audience}
                      className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2"
                    >
                      <Switch
                        id={switchId}
                        checked={Boolean(share)}
                        disabled={busy !== null}
                        onCheckedChange={(checked) =>
                          void toggleLink(audience, checked === true)
                        }
                      />
                      <label
                        htmlFor={switchId}
                        className="flex min-w-0 flex-1 flex-col"
                      >
                        <span className="text-sm">
                          {audienceLabel(audience)}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {share
                            ? shareDetail(share)
                            : t(`deltos.share.audienceHint.${audience}`)}
                        </span>
                      </label>
                      {share ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="shrink-0"
                          aria-label={t('deltos.share.copyLinkFor', {
                            audience: audienceLabel(audience),
                          })}
                          onClick={() => void copy(share)}
                        >
                          {copied === share.id ? <Check /> : <Link2 />}
                          {copied === share.id
                            ? t('deltos.linkCopied')
                            : t('deltos.copyLink')}
                        </Button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              {!allowed.public ? (
                <p className="text-xs text-muted-foreground">
                  {t('deltos.share.publicOff')}
                </p>
              ) : null}
            </section>

            {version ? (
              <fieldset className="space-y-1.5">
                <legend className="mb-1.5 text-sm font-medium">
                  {t('deltos.share.version')}
                </legend>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="radio"
                    name={`${ids}-version`}
                    checked={!pinned}
                    onChange={() => setPinned(false)}
                    className="mt-0.5"
                  />
                  <span>
                    {t('deltos.share.newest')}
                    <span className="block text-xs text-muted-foreground">
                      {t('deltos.share.newestHint')}
                    </span>
                  </span>
                </label>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="radio"
                    name={`${ids}-version`}
                    checked={pinned}
                    onChange={() => setPinned(true)}
                    className="mt-0.5"
                  />
                  <span>
                    {t('deltos.share.pin', { version })}
                    <span className="block text-xs text-muted-foreground">
                      {t('deltos.share.pinHint')}
                    </span>
                  </span>
                </label>
              </fieldset>
            ) : null}

            {list.shares.length > 0 ? (
              <section aria-labelledby={`${ids}-grants`} className="space-y-1">
                <h3 id={`${ids}-grants`} className="text-sm font-medium">
                  {t('deltos.share.grants')}
                </h3>
                <ul className="divide-y divide-border">
                  {list.shares.map((share) => {
                    const label = shareLabel(share);
                    return (
                      <li
                        key={share.id}
                        className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2"
                      >
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-sm">{label}</span>
                          <span className="truncate text-xs text-muted-foreground">
                            {/* The expiry shows in its own field. */}
                            {shareDetail(share, false)}
                          </span>
                        </span>
                        <select
                          aria-label={t('deltos.share.expiryFor', {
                            name: label,
                          })}
                          value={share.expires_at ? 'set' : 'none'}
                          disabled={busy !== null}
                          onChange={(event) => {
                            const value = event.target.value;
                            if (value === 'set') return;
                            void setExpiry(
                              share,
                              value === 'none' ? null : Number(value),
                            );
                          }}
                          className="h-8 shrink-0 rounded-md border border-border bg-background px-2 text-xs"
                        >
                          {share.expires_at ? (
                            <option value="set">
                              {t('deltos.share.expiresOn', {
                                date: date(share.expires_at),
                              })}
                            </option>
                          ) : null}
                          <option value="none">
                            {t('deltos.share.noExpiry')}
                          </option>
                          {EXPIRY_DAYS.map((days) => (
                            <option key={days} value={String(days)}>
                              {t('deltos.share.expiresIn', { count: days })}
                            </option>
                          ))}
                        </select>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8 shrink-0"
                          disabled={busy !== null}
                          aria-label={t('deltos.share.remove', { name: label })}
                          title={t('deltos.share.remove', { name: label })}
                          onClick={() =>
                            void run(share.id, () => removeShare(share))
                          }
                        >
                          <X />
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}
          </>
        )}

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : notice ? (
          <p role="status" className="text-sm text-muted-foreground">
            {notice}
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
