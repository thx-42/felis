import { z } from "zod";
import { gatewayNetworkSchema } from "./gateway.ts";

/** The messaging connection a conversation came from, when not started in felis. */
export const sessionOriginSchema = z.object({
  network: gatewayNetworkSchema,
  connectionName: z.string(),
});

/** One conversation of a room or of a private chat, to find it again. */
export const sessionSchema = z.object({
  threadId: z.string(),
  channelId: z.string(),
  kind: z.enum(["room", "dm"]),
  /** The room's name; empty for a private chat, whose agent says it. */
  place: z.string(),
  agentId: z.string().nullable(),
  title: z.string(),
  /** The conversation of the room or private chat itself, not one opened later. */
  isMain: z.boolean(),
  /** Where it comes from when a messaging app carries it. */
  origin: sessionOriginSchema.nullable().optional(),
  /** What it came to, once someone asked for it. */
  summary: z.string().nullable(),
  /** A line of it: the matching one when searched, else the latest. */
  excerpt: z.string(),
  lastAt: z.iso.datetime(),
});

export const sessionsSchema = z.object({ sessions: z.array(sessionSchema) });

export const sessionSummarySchema = z.object({
  title: z.string(),
  summary: z.string(),
});

export type Session = z.infer<typeof sessionSchema>;
export type SessionOrigin = z.infer<typeof sessionOriginSchema>;
export type SessionSummary = z.infer<typeof sessionSummarySchema>;

export const summaryMinimum = 8_000;

export function newSummaryCharacters(
  messages: readonly {
    id: string;
    hidden?: boolean | undefined;
    bodyMd: string;
  }[],
  through?: string | null,
) {
  let size = 0;
  for (const row of messages) {
    if (!row.hidden && (!through || row.id > through))
      size += row.bodyMd.trim().length;
  }
  return size;
}
