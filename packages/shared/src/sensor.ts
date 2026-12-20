import { z } from "zod";

/** A `{{vault:name}}` reference: secrets never sit in a sensor's config. */
const vaultReference = z
  .string()
  .regex(/^\{\{vault:[a-z0-9][a-z0-9_-]{0,63}\}\}$/);

const everyMinutes = z.union([z.literal(5), z.literal(15), z.literal(30)]);

export const imapSensorConfigSchema = z.strictObject({
  kind: z.literal("imap"),
  host: z.string().trim().min(1).max(253),
  port: z.int().min(1).max(65_535).default(993),
  /** TLS from the start (993); STARTTLS otherwise. */
  secure: z.boolean().default(true),
  user: z.string().trim().min(1).max(320),
  password: vaultReference,
  mailbox: z.string().trim().min(1).max(200).default("INBOX"),
  everyMinutes: everyMinutes.default(5),
  /** Where the agent sends from this account (D-303); none: it only reads. */
  smtp: z
    .strictObject({
      host: z.string().trim().min(1).max(253),
      port: z.int().min(1).max(65_535).default(465),
      secure: z.boolean().default(true),
    })
    .optional(),
});

export const caldavSensorConfigSchema = z.strictObject({
  kind: z.literal("caldav"),
  url: z.url({ protocol: /^https$/ }),
  user: z.string().trim().min(1).max(320),
  password: vaultReference,
  /** The calendar's display name; all calendars when absent. */
  calendar: z.string().trim().max(200).optional(),
  everyMinutes: everyMinutes.default(15),
  /**
   * Google Calendar, signed in with the human's own OAuth client: the vault's
   * "password" is then the refresh token (D-103).
   */
  google: z
    .strictObject({
      clientId: z.string().trim().min(1).max(300),
      clientSecret: vaultReference,
    })
    .optional(),
});

/**
 * A Gmail inbox read through Gmail's API, signed in with the human's own
 * OAuth client: the vault's "password" is the refresh token (D-130).
 */
export const gmailSensorConfigSchema = z.strictObject({
  kind: z.literal("gmail"),
  user: z.string().trim().min(1).max(320),
  password: vaultReference,
  google: z.strictObject({
    clientId: z.string().trim().min(1).max(300),
    clientSecret: vaultReference,
  }),
  everyMinutes: everyMinutes.default(5),
});

export const webhookSensorConfigSchema = z.strictObject({
  kind: z.literal("webhook"),
  /** The bearer secret callers send. */
  secret: vaultReference,
});

export const sensorConfigSchema = z.discriminatedUnion("kind", [
  imapSensorConfigSchema,
  caldavSensorConfigSchema,
  gmailSensorConfigSchema,
  webhookSensorConfigSchema,
]);

export type ImapSensorConfig = z.infer<typeof imapSensorConfigSchema>;
export type CaldavSensorConfig = z.infer<typeof caldavSensorConfigSchema>;
export type GmailSensorConfig = z.infer<typeof gmailSensorConfigSchema>;
export type WebhookSensorConfig = z.infer<typeof webhookSensorConfigSchema>;
export type SensorConfig = z.infer<typeof sensorConfigSchema>;
