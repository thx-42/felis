import { z } from "zod";

export {
  type GatewayCommandName,
  gatewayCommandNames,
  gatewaySlackCommands,
  gatewaySlackManifest,
} from "./gateway-slack.ts";

/** The messaging networks felis can talk through (D-285). */
export const gatewayNetworks = [
  "telegram",
  "discord",
  "whatsapp",
  "imessage",
  "matrix",
  "slack",
] as const;
export const gatewayNetworkSchema = z.enum(gatewayNetworks);
export type GatewayNetwork = z.infer<typeof gatewayNetworkSchema>;

/** How a connection answers in groups. */
export const gatewayGroupPolicies = ["mention", "all", "never"] as const;
export const gatewayGroupPolicySchema = z.enum(gatewayGroupPolicies);
export type GatewayGroupPolicy = z.infer<typeof gatewayGroupPolicySchema>;

/** The four ways to connect WhatsApp: number, Meta agent beta, QR, Cloud API. */
export const whatsappModes = ["phone", "agent", "qr", "cloud"] as const;
export const whatsappModeSchema = z.enum(whatsappModes);
export type WhatsAppMode = z.infer<typeof whatsappModeSchema>;

/** The two ways to connect iMessage: the Mac bridge or Photon (Spectrum). */
export const imessageModes = ["mac", "photon"] as const;
export const imessageModeSchema = z.enum(imessageModes);
export type ImessageMode = z.infer<typeof imessageModeSchema>;

/** The connection's mode; "default" uses the network's usual method. */
export const gatewayModes = [
  "default",
  "phone",
  "agent",
  "qr",
  "cloud",
  "photon",
] as const;
export const gatewayModeSchema = z.enum(gatewayModes);
export type GatewayMode = z.infer<typeof gatewayModeSchema>;

export const gatewayStatuses = [
  "connected",
  "connecting",
  "disconnected",
  "error",
  "beta_pending",
] as const;
export const gatewayStatusSchema = z.enum(gatewayStatuses);
export type GatewayStatus = z.infer<typeof gatewayStatusSchema>;

const httpUrlSchema = z
  .url()
  .max(500)
  .refine(
    (value) => {
      const protocol = new URL(value).protocol;
      return protocol === "https:" || protocol === "http:";
    },
    { message: "homeserverUrl must use http or https" },
  );

/** Non-secret connection settings; tokens live in the vault, never here. */
export const gatewayConnectionConfigSchema = z.strictObject({
  phoneNumber: z.string().trim().min(1).max(40).optional(),
  homeserverUrl: httpUrlSchema.optional(),
  matrixUserId: z.string().trim().min(1).max(200).optional(),
  e2ee: z.boolean().optional(),
  machineId: z.string().trim().min(1).max(100).optional(),
  phoneNumberId: z
    .string()
    .trim()
    .regex(/^\d{1,30}$/)
    .optional(),
  botUsername: z.string().trim().min(1).max(100).optional(),
  appId: z.string().trim().min(1).max(200).optional(),
  slackAppName: z.string().trim().min(1).max(100).optional(),
  photonProjectId: z.string().trim().min(1).max(100).optional(),
  announceStart: z.boolean().optional(),
  announceStop: z.boolean().optional(),
  toolNotices: z.boolean().optional(),
  streaming: z.boolean().optional(),
});
export type GatewayConnectionConfig = z.infer<
  typeof gatewayConnectionConfigSchema
>;

/** A file attached to an outbound message. */
export const gatewayAttachmentSchema = z.object({
  url: z.string().min(1),
  name: z.string().optional(),
  mimeType: z.string().optional(),
});
export type GatewayAttachment = z.infer<typeof gatewayAttachmentSchema>;

/** A member's external account linked to a connection. */
export const gatewayLinkSchema = z.object({
  id: z.string(),
  connectionId: z.string(),
  memberId: z.string(),
  externalUserId: z.string(),
  externalLabel: z.string(),
  linkedAt: z.number(),
});
export type GatewayLink = z.infer<typeof gatewayLinkSchema>;

/** A one-time pairing code shown in felis (10 minutes). */
export const gatewayPairingSchema = z.object({
  code: z.string(),
  expiresAt: z.number(),
  connectionId: z.string(),
});
export type GatewayPairing = z.infer<typeof gatewayPairingSchema>;

/** How far WhatsApp's own connection is (pairing code, QR, error). */
export const gatewayWhatsAppAuthSchema = z.object({
  phase: z.enum(["idle", "pairing_code", "qr", "connected", "error"]),
  pairingCode: z.string().nullable().optional(),
  qr: z.string().nullable().optional(),
  error: z.string().nullable().optional(),
  expiresAt: z.number().nullable().optional(),
});
export type GatewayWhatsAppAuth = z.infer<typeof gatewayWhatsAppAuthSchema>;

/** A connection as the settings page shows it, never with raw secrets. */
export const gatewayConnectionSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  network: gatewayNetworkSchema,
  mode: gatewayModeSchema,
  name: z.string(),
  accountLabel: z.string(),
  agentMemberId: z.string().nullable(),
  ownerMemberId: z.string().nullable(),
  groupPolicy: gatewayGroupPolicySchema,
  paused: z.boolean(),
  status: gatewayStatusSchema,
  lastError: z.string().nullable(),
  config: gatewayConnectionConfigSchema,
  hasSecret: z.boolean(),
  secretName: z.string().nullable(),
  conversationCount: z.number().int().nonnegative(),
  guests: z
    .array(z.object({ id: z.string(), externalLabel: z.string() }))
    .optional(),
  links: z.array(gatewayLinkSchema),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type GatewayConnection = z.infer<typeof gatewayConnectionSchema>;

export const gatewayMacMachineSchema = z.object({
  id: z.string(),
  name: z.string(),
  online: z.boolean(),
  imessageAccount: z.string().nullable(),
});

export const gatewayOverviewSchema = z.object({
  connections: z.array(gatewayConnectionSchema),
  notifyConnectionId: z.string().nullable(),
  canManage: z.boolean(),
  selfMemberId: z.string(),
  macMachines: z.array(gatewayMacMachineSchema),
});
export type GatewayOverview = z.infer<typeof gatewayOverviewSchema>;

/** Plain secrets typed by a human, on their way to the vault. */
export const gatewaySecretsSchema = z
  .record(z.string().min(1).max(80), z.string().min(1).max(4096))
  .refine((secrets) => Object.keys(secrets).length <= 5, {
    message: "at most 5 secrets",
  });
export type GatewaySecrets = z.infer<typeof gatewaySecretsSchema>;

export const createGatewayConnectionSchema = z.strictObject({
  network: gatewayNetworkSchema,
  mode: gatewayModeSchema.optional(),
  name: z.string().trim().min(1).max(40).optional(),
  agentMemberId: z.string().min(1),
  groupPolicy: gatewayGroupPolicySchema.optional(),
  config: gatewayConnectionConfigSchema.optional(),
  secrets: gatewaySecretsSchema.optional(),
});
export type CreateGatewayConnection = z.infer<
  typeof createGatewayConnectionSchema
>;

export const updateGatewayConnectionSchema = z.strictObject({
  name: z.string().trim().min(1).max(40).optional(),
  agentMemberId: z.string().min(1).optional(),
  groupPolicy: gatewayGroupPolicySchema.optional(),
  paused: z.boolean().optional(),
  config: gatewayConnectionConfigSchema.optional(),
  secrets: gatewaySecretsSchema.optional(),
});
export type UpdateGatewayConnection = z.infer<
  typeof updateGatewayConnectionSchema
>;

/** Where a member's agents notify them; null means nowhere outside felis. */
export const gatewayPreferenceInputSchema = z.strictObject({
  connectionId: z.string().min(1).nullable(),
});
export type GatewayPreferenceInput = z.infer<
  typeof gatewayPreferenceInputSchema
>;

/** A message the Mac iMessage bridge read and sends to felis. */
export const imessageBridgeIncomingSchema = z.strictObject({
  externalMessageId: z.string().min(1).max(200),
  externalChatId: z.string().min(1).max(200),
  externalThreadId: z.string().max(200).default(""),
  externalUserId: z.string().min(1).max(200),
  externalLabel: z.string().max(200).default(""),
  bodyText: z.string().min(1).max(20_000),
  isGroup: z.boolean().default(false),
  sentAt: z.number().int().nonnegative(),
});
export type ImessageBridgeIncoming = z.infer<
  typeof imessageBridgeIncomingSchema
>;

/** A pending message the Mac iMessage bridge has to send. */
export const imessageBridgeOutboxItemSchema = z.object({
  id: z.string(),
  externalChatId: z.string(),
  bodyText: z.string(),
  attachments: z.array(gatewayAttachmentSchema),
  createdAt: z.number(),
});
export type ImessageBridgeOutboxItem = z.infer<
  typeof imessageBridgeOutboxItemSchema
>;

/** What the Mac iMessage bridge reports after trying to send a message. */
export const imessageBridgeAckSchema = z.strictObject({
  id: z.string().min(1).max(200),
  status: z.enum(["sent", "failed"]),
  error: z.string().max(2000).nullable().optional(),
  externalMessageId: z.string().max(200).nullable().optional(),
});
export type ImessageBridgeAck = z.infer<typeof imessageBridgeAckSchema>;

/** Whether the Mac bridge can read the Messages database (Full Disk Access). */
export const imessageBridgeStatusSchema = z.strictObject({
  diskAccess: z.boolean(),
});
export type ImessageBridgeStatus = z.infer<typeof imessageBridgeStatusSchema>;

/** Stored as the connection's error, translated by the settings page. */
export const IMESSAGE_DISK_ACCESS_ERROR = "gateway:errors.imessageDiskAccess";

export const INLINE_FILE_PREFIX = "data:application/octet-stream;base64,";

/** Keeps only a plain filename: no directory, controls or reserved characters. */
export function safeAttachmentName(name: string): string {
  const base = name.replace(/\\/g, "/").split("/").pop() ?? "";
  const cleaned = [...base]
    .filter((char) => {
      const code = char.codePointAt(0) ?? 0;
      return code >= 32 && code !== 127;
    })
    .join("")
    .replace(/[:*?"<>|]/g, "_")
    .replace(/^[.\s]+|[.\s]+$/g, "")
    .slice(0, 120);
  return cleaned.length > 0 ? cleaned : "attachment";
}
