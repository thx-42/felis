import * as OTPAuth from "otpauth";
import { z } from "zod";

/** What agents write in `{{vault:name}}`: short, lowercase, no spaces. */
export const safeItemNameSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9_-]{0,47}$/);

/** A site an item is for: a host, such as `tdac.immigration.go.th`. */
export const siteSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9.-]+(:\d+)?$/)
  .max(253);

export const safeItemKinds = ["login", "passkey", "secret", "card"] as const;
export const safeItemKindSchema = z.enum(safeItemKinds);
export type SafeItemKind = z.infer<typeof safeItemKindSchema>;

export const secretGenres = ["token", "ssh", "note"] as const;

/** The fields of each kind a human types. Passkeys come from the agents. */
export const loginFieldsSchema = z.strictObject({
  kind: z.literal("login"),
  username: z.string().max(500),
  password: z.string().max(10_000),
  /** A site's two-factor key, base32 or `otpauth://` URI; "" when none. */
  totp: z.string().trim().max(1000),
});

export const secretFieldsSchema = z.strictObject({
  kind: z.literal("secret"),
  genre: z.enum(secretGenres),
  value: z.string().min(1).max(20_000),
});

export const cardFieldsSchema = z.strictObject({
  kind: z.literal("card"),
  holder: z.string().trim().max(200),
  number: z
    .string()
    .transform((value) => value.replace(/[\s-]/g, ""))
    .pipe(z.string().regex(/^\d{12,19}$/)),
  expiry: z.string().regex(/^(0[1-9]|1[0-2])\/\d{2}$/),
  cvc: z.string().regex(/^\d{3,4}$/),
});

export const typedFieldsSchema = z.discriminatedUnion("kind", [
  loginFieldsSchema,
  secretFieldsSchema,
  cardFieldsSchema,
]);
export type TypedFields = z.infer<typeof typedFieldsSchema>;

/** A passkey as a human sees it: never its private key. */
export const passkeyViewSchema = z.strictObject({
  kind: z.literal("passkey"),
  rpId: z.string(),
  userName: z.string(),
});

export const safeFieldsViewSchema = z.discriminatedUnion("kind", [
  loginFieldsSchema,
  secretFieldsSchema,
  cardFieldsSchema,
  passkeyViewSchema,
]);
export type SafeFieldsView = z.infer<typeof safeFieldsViewSchema>;

export const safeRoleSchema = z.enum(["owner", "edit", "read"]);
export type SafeRole = z.infer<typeof safeRoleSchema>;

export const safeViewSchema = z.object({
  id: z.string(),
  kind: z.enum(["personal", "shared"]),
  /** null: the workspace's own shared vault, named after the workspace. */
  name: z.string().nullable(),
  role: safeRoleSchema,
  itemCount: z.number().int(),
});
export type SafeView = z.infer<typeof safeViewSchema>;

export const safeItemSummarySchema = z.object({
  id: z.string(),
  safeId: z.string(),
  kind: safeItemKindSchema,
  name: safeItemNameSchema,
  /** What it is for: agents and the guard read it. */
  description: z.string(),
  /** Shown in the list: a user name, the end of a card number, a site. */
  subtitle: z.string(),
  sites: z.array(z.string()),
  allAgents: z.boolean(),
  agentIds: z.array(z.string()),
  /** The agent that created a passkey; null for the others. */
  createdByAgentId: z.string().nullable(),
  blocked: z.number().int(),
  /** The last time an agent used it, and which one; a refused use does not count. */
  lastUse: z
    .object({ agentMemberId: z.string(), at: z.iso.datetime() })
    .nullable(),
  updatedAt: z.iso.datetime(),
});
export type SafeItemSummary = z.infer<typeof safeItemSummarySchema>;

export const safeUseSchema = z.object({
  id: z.string(),
  agentMemberId: z.string(),
  threadId: z.string(),
  verdict: z.enum(["allow", "block"]),
  reason: z.string(),
  at: z.iso.datetime(),
});
export type SafeUse = z.infer<typeof safeUseSchema>;

export const safeItemDetailSchema = safeItemSummarySchema.extend({
  fields: safeFieldsViewSchema,
  uses: z.array(safeUseSchema),
});
export type SafeItemDetail = z.infer<typeof safeItemDetailSchema>;

/** A use of one of the listed items, whoever's conversation it was in. */
export const safeUseLineSchema = safeUseSchema.extend({ itemId: z.string() });
export type SafeUseLine = z.infer<typeof safeUseLineSchema>;

export const safeContentsSchema = z.object({
  safes: z.array(safeViewSchema),
  items: z.array(safeItemSummarySchema),
  /** This month's uses of them, newest first; the count goes past the list. */
  uses: z.array(safeUseLineSchema),
  usesCount: z.int().nonnegative(),
});
export type SafeContents = z.infer<typeof safeContentsSchema>;

const agentAccess = {
  allAgents: z.boolean(),
  agentIds: z.array(z.string()).max(100),
};

/** Creating an item needs its fields; changing one may keep them. */
export const saveSafeItemSchema = z.strictObject({
  safeId: z.string(),
  name: safeItemNameSchema,
  description: z.string().trim().max(500),
  sites: z.array(siteSchema).max(10),
  ...agentAccess,
  fields: typedFieldsSchema.optional(),
  /** The `updatedAt` of the item as it was opened: a newer one is kept. */
  unchangedSince: z.iso.datetime().optional(),
});
export type SaveSafeItem = z.infer<typeof saveSafeItemSchema>;

export const saveSharedSafeSchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
});

export const safeMemberSchema = z.object({
  memberId: z.string(),
  role: z.enum(["edit", "read"]),
});
export const safeMembersSchema = z.object({
  members: z.array(safeMemberSchema).max(200),
});
export type SafeMember = z.infer<typeof safeMemberSchema>;

/**
 * An item a human may pick for felis itself (D-155), without opening the
 * vault: its name and what it is, never a value.
 */
export const safeChoiceSchema = z.object({
  name: safeItemNameSchema,
  kind: safeItemKindSchema,
  /** A secret's genre; null for the other kinds. */
  genre: z.enum(secretGenres).nullable(),
  safeId: z.string(),
});
export type SafeChoice = z.infer<typeof safeChoiceSchema>;

export const safeChoicesSchema = z.object({
  safes: z.array(safeViewSchema.pick({ id: true, kind: true, name: true })),
  items: z.array(safeChoiceSchema),
});
export type SafeChoices = z.infer<typeof safeChoicesSchema>;

/** Where the session stands with the vault. */
export const safeStateSchema = z.object({
  unlocked: z.boolean(),
  /** Milliseconds before it locks itself, when unlocked. */
  remainingMs: z.number().int().nullable(),
  /** An authenticator app is set up: the vault needs its code. */
  twoFactor: z.boolean(),
});
export type SafeState = z.infer<typeof safeStateSchema>;

export const safeUnlockSchema = z.strictObject({
  password: z.string().min(1).max(128),
  code: z.string().trim().min(1).max(64),
  backup: z.boolean().default(false),
});
export type SafeUnlock = z.input<typeof safeUnlockSchema>;

/** A site's current two-factor code, from a base32 key or an `otpauth://` URI. */
export function totpNow(
  key: string,
  now = Date.now(),
): { code: string; remainingMs: number } {
  const totp = key.startsWith("otpauth://")
    ? OTPAuth.URI.parse(key)
    : new OTPAuth.TOTP({
        secret: OTPAuth.Secret.fromBase32(key.replace(/\s/g, "").toUpperCase()),
      });
  if (!(totp instanceof OTPAuth.TOTP)) {
    throw new Error("Only time-based codes (TOTP) are supported.");
  }
  const periodMs = totp.period * 1000;
  return {
    code: totp.generate({ timestamp: now }),
    remainingMs: periodMs - (now % periodMs),
  };
}
