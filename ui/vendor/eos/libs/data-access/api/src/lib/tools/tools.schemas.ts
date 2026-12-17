import { z } from 'zod';

export const webConfigSchema = z.object({
  blocklist: z.array(z.string()),
  max_pages: z.number().min(1).max(10),
  timeout: z.number().min(1).max(120),
});

export type WebConfig = z.infer<typeof webConfigSchema>;

export const toolConfigSchema = z.object({
  name: z.string(),
  enabled: z.boolean(),
  config: webConfigSchema.nullable().optional(),
});

export type ToolConfig = z.infer<typeof toolConfigSchema>;

export const toolsConfigResponseSchema = z.object({
  tools: z.array(toolConfigSchema),
});

export type ToolsConfigResponse = z.infer<typeof toolsConfigResponseSchema>;

export const webConfigUpdateSchema = z.object({
  blocklist: z.array(z.string()).optional(),
  max_pages: z.number().min(1).max(10).optional(),
  timeout: z.number().min(1).max(120).optional(),
});

export type WebConfigUpdate = z.infer<typeof webConfigUpdateSchema>;

export const toolConfigUpdateSchema = z.object({
  name: z.string(),
  enabled: z.boolean().optional(),
  config: webConfigUpdateSchema.optional(),
});

export type ToolConfigUpdate = z.infer<typeof toolConfigUpdateSchema>;

export const toolsConfigUpdateRequestSchema = z.object({
  tools: z.array(toolConfigUpdateSchema),
});

export type ToolsConfigUpdateRequest = z.infer<
  typeof toolsConfigUpdateRequestSchema
>;
