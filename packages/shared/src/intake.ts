import { z } from "zod";

export const intakeSchema = z.object({
  scanner: z.boolean(),
  mail: z.enum(["off", "important", "all"]),
  sensorId: z.uuid().nullable(),
  roomId: z.uuid().nullable(),
  paused: z.boolean(),
  dailyLimit: z.number().int().min(1).max(500),
  /** Older mails are taken back from this day, without firing any workflow. */
  mailSince: z.iso.date().nullable().default(null),
});
export type Intake = z.infer<typeof intakeSchema>;
const choice = z.object({ id: z.string(), name: z.string() });
export const intakeViewSchema = z.object({
  config: intakeSchema,
  rooms: z.array(choice),
  sensors: z.array(choice),
  directory: z.string(),
  imported: z.number(),
  pending: z.number(),
  failed: z.number(),
  backfill: z
    .object({ since: z.string(), seen: z.number(), done: z.boolean() })
    .nullable(),
});
