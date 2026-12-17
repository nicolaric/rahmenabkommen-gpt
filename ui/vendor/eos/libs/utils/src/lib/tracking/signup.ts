/**
 * Query parameter a signup's first page carries: chat.yeos.ai's auth callback
 * and app.yeos.ai's welcome step add it, the page records the signup in Umami
 * and drops it.
 *
 * Its value carries the campaign the visitor arrived from (the `yeos_attr`
 * cookie's utm values), so Umami can count signups per campaign even when the
 * ad landed on yeos.ai and the signup happened on another site, which Umami
 * counts as a different visitor. The page URL Umami stores never contains it
 * (`sanitizeTrackedUrl` keeps only utm_* and ref).
 */
export const SIGNUP_PARAM = 'signup';

/** The campaign fields a signup is reported with. */
export type SignupCampaign = {
  source?: string;
  medium?: string;
  campaign?: string;
};

/** Data of the Umami `signup` event; `source` is "none" without a campaign. */
export type SignupEventData = {
  source: string;
  medium?: string;
  campaign?: string;
};

const FIELDS = ['source', 'medium', 'campaign'] as const;
const MAX_LENGTH = 100;

/** The {@link SIGNUP_PARAM} value for a signup from `campaign`. */
export function signupParamValue(campaign?: SignupCampaign | null): string {
  const params = new URLSearchParams();
  for (const field of FIELDS) {
    const value = campaign?.[field]?.trim().slice(0, MAX_LENGTH);
    if (value) params.set(field, value);
  }
  return params.toString() || '1';
}

/** The `signup` event data for a {@link SIGNUP_PARAM} value. */
export function signupEventData(value: string | null): SignupEventData {
  const params = new URLSearchParams(value && value !== '1' ? value : '');
  const data: SignupEventData = { source: 'none' };
  for (const field of FIELDS) {
    const raw = params.get(field)?.trim().slice(0, MAX_LENGTH);
    if (raw) data[field] = raw;
  }
  return data;
}
