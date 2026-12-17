import { apiFetchJson, withQuery } from '@yeos/data-access/shared';
import {
  billingSessionResponseSchema,
  billingSubscriptionChangeResponseSchema,
  type BillingSessionResponse,
  type BillingSubscriptionChangeResponse,
} from './billing.schemas';

const baseUrl = `${import.meta.env.VITE_API_URL}/billing`;

export async function createCheckoutSession(
  priceId: string,
  organizationId: string,
): Promise<BillingSessionResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/create-checkout-session`, {
      price_id: priceId,
      organizationId,
    }),
    { method: 'POST' },
    { schema: billingSessionResponseSchema },
  );
}

export async function createPortalSession(
  organizationId: string,
): Promise<BillingSessionResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/create-portal-session`, { organizationId }),
    { method: 'POST' },
    { schema: billingSessionResponseSchema },
  );
}

export async function cancelSubscriptionAtPeriodEnd(
  organizationId: string,
): Promise<BillingSubscriptionChangeResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/cancel-subscription`, { organizationId }),
    { method: 'POST' },
    { schema: billingSubscriptionChangeResponseSchema },
  );
}

export async function scheduleSubscriptionDowngrade(
  priceId: string,
  organizationId: string,
): Promise<BillingSubscriptionChangeResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/schedule-downgrade`, {
      price_id: priceId,
      organizationId,
    }),
    { method: 'POST' },
    { schema: billingSubscriptionChangeResponseSchema },
  );
}
