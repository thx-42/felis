import { z } from "zod";
import type { SlackEventUpdate, SlackInboundFile } from "./slack-port.ts";

const slackFileSchema = z.object({
  name: z.string().optional(),
  title: z.string().optional(),
  mimetype: z.string().optional(),
  size: z.number().optional(),
  url_private_download: z.string().optional(),
});

const slackEventSchema = z.object({
  type: z.string(),
  channel: z.string(),
  user: z.string().optional(),
  text: z.string().optional(),
  ts: z.string(),
  thread_ts: z.string().optional(),
  channel_type: z.string().optional(),
  bot_id: z.string().optional(),
  subtype: z.string().optional(),
  username: z.string().optional(),
  files: z.array(slackFileSchema).optional(),
});

export const slackEventEnvelopeSchema = z.object({
  ack: z
    .custom<() => Promise<unknown>>((value) => typeof value === "function")
    .optional(),
  body: z.object({ event: slackEventSchema }),
});

type SlackEvent = z.infer<typeof slackEventSchema>;

function eventFilesOf(event: SlackEvent): SlackInboundFile[] {
  const files: SlackInboundFile[] = [];
  for (const [index, file] of (event.files ?? []).entries()) {
    if (!file.url_private_download) continue;
    files.push({
      name: file.name ?? file.title ?? `file-${index + 1}`,
      mimeType: file.mimetype,
      size: file.size,
      url: file.url_private_download,
    });
  }
  return files;
}

export function eventUpdateOf(
  kind: SlackEventUpdate["kind"],
  event: SlackEvent,
): SlackEventUpdate {
  return {
    kind,
    channelId: event.channel,
    channelType: event.channel_type,
    userId: event.user,
    userLabel: event.username,
    text: event.text ?? "",
    ts: event.ts,
    threadTs: event.thread_ts,
    botId: event.bot_id,
    subtype: event.subtype,
    files: eventFilesOf(event),
  };
}
