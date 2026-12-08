import { z } from 'zod';

export enum WebhookEventType {
  ENROLLMENT_CREATED = 'enrollment.created',
  COURSE_COMPLETED = 'course.completed',
  CERTIFICATE_ISSUED = 'certificate.issued',
  WEBHOOK_TEST = 'webhook.test',
}

export enum WebhookDeliveryStatus {
  SUCCESS = 'success',
  FAILED = 'failed',
}

export enum ApiKeyScope {
  COURSES_READ = 'courses:read',
  ENROLLMENTS_READ = 'enrollments:read',
  XAPI_WRITE = 'xapi:write',
}

export const CreateWebhookEndpointSchema = z.object({
  name: z.string().trim().min(2).max(80),
  url: z.string().trim().url().max(500),
  events: z.array(z.enum(WebhookEventType)).min(1),
  secret: z.string().trim().min(12).max(200).optional(),
  enabled: z.boolean().default(true),
  description: z.string().trim().max(240).optional(),
});

export const UpdateWebhookEndpointSchema = CreateWebhookEndpointSchema.partial();

export const WebhookEndpointViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  url: z.string(),
  events: z.array(z.enum(WebhookEventType)),
  enabled: z.boolean(),
  description: z.string().optional(),
  maskedSecret: z.string(),
  createdAt: z.string().optional(),
});

export const CreateApiKeySchema = z.object({
  name: z.string().trim().min(2).max(80),
  scopes: z.array(z.enum(ApiKeyScope)).min(1).default([ApiKeyScope.COURSES_READ]),
  expiresInDays: z.number().int().min(1).max(3650).optional(),
});

export const ImportScormManifestSchema = z.object({
  manifestXml: z.string().trim().min(20).max(500_000),
  courseTitleOverride: z.string().trim().min(3).max(160).optional(),
});

export const XapiStatementInputSchema = z.object({
  id: z.string().trim().max(128).optional(),
  actor: z.object({
    name: z.string().trim().max(160).optional(),
    mbox: z.string().trim().max(200).optional(),
    account: z
      .object({
        homePage: z.string().trim().max(300),
        name: z.string().trim().max(160),
      })
      .optional(),
  }),
  verb: z.object({
    id: z.string().trim().min(5).max(300),
    display: z.record(z.string(), z.string()).optional(),
  }),
  object: z.object({
    id: z.string().trim().min(3).max(400),
    definition: z
      .object({
        name: z.record(z.string(), z.string()).optional(),
        description: z.record(z.string(), z.string()).optional(),
      })
      .optional(),
  }),
  result: z
    .object({
      completion: z.boolean().optional(),
      success: z.boolean().optional(),
      score: z
        .object({
          scaled: z.number().min(0).max(1).optional(),
          raw: z.number().optional(),
          max: z.number().optional(),
        })
        .optional(),
      duration: z.string().trim().max(64).optional(),
    })
    .optional(),
  context: z
    .object({
      courseId: z.string().trim().optional(),
      lessonId: z.string().trim().optional(),
      extensions: z.record(z.string(), z.unknown()).optional(),
    })
    .optional(),
  timestamp: z.string().optional(),
});

export type CreateWebhookEndpointInput = z.infer<typeof CreateWebhookEndpointSchema>;
export type UpdateWebhookEndpointInput = z.infer<typeof UpdateWebhookEndpointSchema>;
export type WebhookEndpointView = z.infer<typeof WebhookEndpointViewSchema>;
export type CreateApiKeyInput = z.infer<typeof CreateApiKeySchema>;
export type ImportScormManifestInput = z.infer<typeof ImportScormManifestSchema>;
export type XapiStatementInput = z.infer<typeof XapiStatementInputSchema>;
