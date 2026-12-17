import { z } from 'zod';

/** Providers with `/integrations/<provider>/connect` and `/disconnect`. */
export const integrationProviderSchema = z.enum([
  'gmail',
  'outlook',
  'rovo',
  'slack',
  'hubspot',
  'github',
]);

export const integrationConnectionSchema = z.object({
  id: z.string(),
  provider: z.string(),
  status: z.string(),
  scopes: z.array(z.string()),
  provider_account_id: z.string().nullable().optional(),
  provider_account_email: z.string().nullable().optional(),
  expires_at: z.string().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const integrationConnectionListResponseSchema = z.object({
  data: z.array(integrationConnectionSchema),
  count: z.number(),
});

export const integrationConnectResponseSchema = z.object({
  authorization_url: z.string(),
});

export type IntegrationProvider = z.infer<typeof integrationProviderSchema>;
export type IntegrationConnection = z.infer<typeof integrationConnectionSchema>;
export type IntegrationConnectionListResponse = z.infer<
  typeof integrationConnectionListResponseSchema
>;
export type IntegrationConnectResponse = z.infer<
  typeof integrationConnectResponseSchema
>;
