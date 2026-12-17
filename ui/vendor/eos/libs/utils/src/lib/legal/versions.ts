/**
 * Which version of each legal document is in force on a given day.
 *
 * Mirrors `libs/python/api/billing/yeos_api_billing/legal_versions.py`, which
 * records acceptances against the same versions. A new version is one entry in
 * both lists plus its texts in `apps/landing-ui/app/legal/texts.ts`.
 */

export type LegalDocument = 'terms' | 'privacy';

export interface LegalDocumentVersion {
  document: LegalDocument;
  version: string;
  /** Calendar day in Zurich (YYYY-MM-DD) from which the version applies. */
  effectiveFrom: string;
  /**
   * Day from which a version is announced before it applies: from then on,
   * registration also asks for consent to it, so people who sign up after the
   * customer notice went out are bound by it too.
   */
  announceFrom?: string;
}

export const LEGAL_DOCUMENT_VERSIONS: readonly LegalDocumentVersion[] = [
  { document: 'terms', version: '1.0', effectiveFrom: '2026-02-17' },
  {
    document: 'terms',
    version: '1.1',
    effectiveFrom: '2027-01-01',
    announceFrom: '2026-11-20',
  },
  { document: 'privacy', version: '1.0', effectiveFrom: '2026-11-09' },
  {
    document: 'privacy',
    version: '1.1',
    effectiveFrom: '2027-01-01',
    announceFrom: '2026-11-20',
  },
];

export type LegalVersionStatus = 'upcoming' | 'current' | 'superseded';

const zurichDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Zurich',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The calendar day in Zurich for an instant, as YYYY-MM-DD. */
export function legalDate(at: Date): string {
  return zurichDay.format(at);
}

export function versionsOf(document: LegalDocument): LegalDocumentVersion[] {
  return LEGAL_DOCUMENT_VERSIONS.filter((v) => v.document === document).sort(
    (a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom),
  );
}

/** The latest version effective on or before the Zurich day of `at`. */
export function versionInForce(
  document: LegalDocument,
  at: Date,
): LegalDocumentVersion {
  const day = legalDate(at);
  const versions = versionsOf(document);
  return versions.reduce(
    (current, candidate) =>
      candidate.effectiveFrom <= day ? candidate : current,
    versions[0],
  );
}

/**
 * The not-yet-effective version that registration already asks consent for,
 * if any: announced on or before the Zurich day of `at`.
 */
export function announcedVersion(
  document: LegalDocument,
  at: Date,
): LegalDocumentVersion | undefined {
  const day = legalDate(at);
  return versionsOf(document).find(
    (v) =>
      v.effectiveFrom > day &&
      v.announceFrom !== undefined &&
      v.announceFrom <= day,
  );
}

export function findVersion(
  document: LegalDocument,
  version: string,
): LegalDocumentVersion | undefined {
  return LEGAL_DOCUMENT_VERSIONS.find(
    (v) => v.document === document && v.version === version,
  );
}

export function versionStatus(
  entry: LegalDocumentVersion,
  at: Date,
): LegalVersionStatus {
  const inForce = versionInForce(entry.document, at);
  if (entry.version === inForce.version) return 'current';
  return entry.effectiveFrom > legalDate(at) ? 'upcoming' : 'superseded';
}

/** `v1.1` → `1.1`; anything else is not a version segment. */
export function parseVersionSegment(segment: string | undefined) {
  const match = /^v(\d+(?:\.\d+)*)$/.exec(segment ?? '');
  return match?.[1];
}

/** `2027-01-01` → `01.01.2027` (Swiss notation, all locales). */
export function formatLegalDate(day: string): string {
  const [year, month, date] = day.split('-');
  return `${date}.${month}.${year}`;
}

export const LEGAL_SITE_URL = 'https://yeos.ai';

/**
 * Link to a legal document on yeos.ai: a fixed version when given, otherwise
 * the version in force. French readers get the binding German text.
 */
export function legalDocumentUrl(
  document: LegalDocument,
  lng: string | undefined,
  version?: string,
): string {
  const locale = lng?.startsWith('en') ? 'en' : 'de';
  const path = version ? `${document}/v${version}` : document;
  return `${LEGAL_SITE_URL}/${locale}/${path}`;
}
