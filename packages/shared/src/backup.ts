import { z } from "zod";

/** How long the nightly backups are kept, in days. */
export const backupKeepDays = [7, 30] as const;
export const backupKeepSchema = z.union([z.literal(7), z.literal(30)]);

export const backupStateSchema = z.object({
  keepDays: backupKeepSchema,
  count: z.number().int().min(0),
  /** The last one, already checked; null before the first night. */
  lastAt: z.iso.datetime().nullable(),
  /** The last attempt failed: when, until one succeeds. */
  failedAt: z.iso.datetime().nullable(),
  /** The account asks for an authenticator code before an export. */
  twoFactor: z.boolean(),
});
export type BackupState = z.infer<typeof backupStateSchema>;

export const backupSettingsSchema = z.strictObject({
  keepDays: backupKeepSchema,
});

export const backupExportSchema = z.strictObject({
  password: z.string().min(1).max(256),
  code: z.string().max(32).optional(),
  /** Encrypts the file: felis never stores it. */
  passphrase: z.string().min(12).max(256),
});
export type BackupExport = z.infer<typeof backupExportSchema>;

/** Read once, within a minute, by the browser that asked. */
export const backupTicketSchema = z.object({ ticket: z.string() });
