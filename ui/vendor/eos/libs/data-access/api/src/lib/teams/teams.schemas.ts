import { z } from 'zod';

export const teamsLinkCodeRequestSchema = z.object({
  token: z.string().min(1).max(4096),
});

export type TeamsLinkCodeRequest = z.infer<typeof teamsLinkCodeRequestSchema>;

export const teamsLinkCodeResponseSchema = z.object({
  code: z.string(),
  expires_in_seconds: z.number(),
});

export type TeamsLinkCodeResponse = z.infer<typeof teamsLinkCodeResponseSchema>;
