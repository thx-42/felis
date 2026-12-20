import { SocketModeClient } from "@slack/socket-mode";
import { WebClient } from "@slack/web-api";
import { z } from "zod";
import { AppError } from "../../errors.ts";
import { eventUpdateOf, slackEventEnvelopeSchema } from "./slack-events.ts";
import type {
  SlackActionUpdate,
  SlackCommandUpdate,
  SlackEventUpdate,
  SlackPort,
} from "./slack-port.ts";

type SlackHandlers = {
  event?: ((update: SlackEventUpdate) => void) | undefined;
  action?: ((update: SlackActionUpdate) => void) | undefined;
  command?: ((update: SlackCommandUpdate) => void) | undefined;
  error?: ((error: unknown) => void) | undefined;
};

const slackActionItemSchema = z.object({
  action_id: z.string(),
  value: z.string().optional(),
});

const slackActionSchema = z.object({
  type: z.string(),
  user: z.object({
    id: z.string(),
    username: z.string().optional(),
    name: z.string().optional(),
  }),
  channel: z.object({ id: z.string() }).optional(),
  container: z
    .object({
      channel_id: z.string().optional(),
      thread_ts: z.string().optional(),
    })
    .optional(),
  message: z
    .object({
      thread_ts: z.string().optional(),
      ts: z.string().optional(),
    })
    .optional(),
  actions: z.array(slackActionItemSchema),
});

const slackActionEnvelopeSchema = z.object({
  ack: z.custom<() => Promise<unknown>>((value) => typeof value === "function"),
  body: slackActionSchema,
});

const slackCommandSchema = z.object({
  command: z.string(),
  text: z.string().optional(),
  channel_id: z.string(),
  user_id: z.string(),
  user_name: z.string().optional(),
  trigger_id: z.string().optional(),
});

const slackCommandEnvelopeSchema = z.object({
  ack: z.custom<() => Promise<unknown>>((value) => typeof value === "function"),
  body: slackCommandSchema,
});

type SlackActionItem = z.infer<typeof slackActionItemSchema>;
type SlackActionBody = z.infer<typeof slackActionSchema>;
type SlackCommandBody = z.infer<typeof slackCommandSchema>;

function actionUpdateOf(
  body: SlackActionBody,
  action: SlackActionItem,
  ack: () => Promise<void>,
): SlackActionUpdate | undefined {
  const channelId = body.channel?.id ?? body.container?.channel_id;
  if (!channelId) return undefined;
  return {
    actionId: action.action_id,
    value: action.value ?? "",
    channelId,
    threadTs: body.message?.thread_ts ?? body.container?.thread_ts,
    userId: body.user.id,
    userLabel: body.user.username ?? body.user.name,
    ack,
  };
}

function commandUpdateOf(
  body: SlackCommandBody,
  ack: () => Promise<unknown>,
): SlackCommandUpdate {
  let acknowledged = false;
  return {
    command: body.command,
    text: body.text ?? "",
    channelId: body.channel_id,
    userId: body.user_id,
    userLabel: body.user_name,
    triggerId: body.trigger_id,
    async ack() {
      if (acknowledged) return;
      acknowledged = true;
      await ack();
    },
  };
}

function handleEventPayload(
  handlers: SlackHandlers,
  kind: SlackEventUpdate["kind"],
  payload: unknown,
): void {
  const parsed = slackEventEnvelopeSchema.safeParse(payload);
  if (!parsed.success) {
    handlers.error?.(parsed.error);
    return;
  }
  const ack = parsed.data.ack;
  if (ack) {
    void ack().catch((error) => handlers.error?.(error));
  }
  handlers.event?.(eventUpdateOf(kind, parsed.data.body.event));
}

function handleActionPayload(handlers: SlackHandlers, payload: unknown): void {
  const parsed = slackActionEnvelopeSchema.safeParse(payload);
  if (!parsed.success) {
    handlers.error?.(parsed.error);
    return;
  }
  const { body, ack } = parsed.data;
  if (body.type !== "block_actions") return;
  const acknowledge = async (): Promise<void> => {
    await ack();
  };
  for (const action of body.actions) {
    const update = actionUpdateOf(body, action, acknowledge);
    if (update) handlers.action?.(update);
  }
}

function handleCommandPayload(handlers: SlackHandlers, payload: unknown): void {
  const parsed = slackCommandEnvelopeSchema.safeParse(payload);
  if (!parsed.success) {
    handlers.error?.(parsed.error);
    return;
  }
  handlers.command?.(
    commandUpdateOf(parsed.data.body, () => parsed.data.ack()),
  );
}

function registerSocketEvents(
  socket: SocketModeClient,
  handlers: SlackHandlers,
): void {
  socket.on("app_mention", (payload: unknown) => {
    handleEventPayload(handlers, "app_mention", payload);
  });
  socket.on("message", (payload: unknown) => {
    handleEventPayload(handlers, "message", payload);
  });
  socket.on("interactive", (payload: unknown) => {
    handleActionPayload(handlers, payload);
  });
  socket.on("slash_commands", (payload: unknown) => {
    handleCommandPayload(handlers, payload);
  });
  socket.on("error", (error: unknown) => {
    handlers.error?.(error);
  });
}

function threadOption(
  threadTs: string | undefined,
): { thread_ts: string } | Record<string, never> {
  return threadTs !== undefined && threadTs.length > 0
    ? { thread_ts: threadTs }
    : {};
}

function isSlackFileUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      (parsed.hostname === "files.slack.com" ||
        parsed.hostname.endsWith(".slack.com"))
    );
  } catch {
    return false;
  }
}

async function downloadSlackFile(
  botToken: string,
  url: string,
): Promise<Uint8Array> {
  // The bot token only ever goes to Slack's own file servers.
  if (!isSlackFileUrl(url)) {
    throw new AppError("GATEWAY_DOWNLOAD_FAILED", "common:errors.internal", {
      cause: new Error("Slack file URL is not on files.slack.com"),
    });
  }
  const response = await fetch(url, {
    headers: { authorization: `Bearer ${botToken}` },
    redirect: "error",
  });
  if (!response.ok) {
    throw new AppError("GATEWAY_DOWNLOAD_FAILED", "common:errors.internal", {
      cause: new Error(`Slack file download responded ${response.status}`),
    });
  }
  return new Uint8Array(await response.arrayBuffer());
}

export function createDefaultSlackPort(
  botToken: string,
  appToken: string,
): SlackPort {
  const web = new WebClient(botToken);
  const socket = new SocketModeClient({ appToken });
  const handlers: SlackHandlers = {};
  registerSocketEvents(socket, handlers);
  return {
    onEvent(handler) {
      handlers.event = handler;
    },
    onAction(handler) {
      handlers.action = handler;
    },
    onCommand(handler) {
      handlers.command = handler;
    },
    onError(handler) {
      handlers.error = handler;
    },
    async start() {
      const auth = await web.auth.test();
      await socket.start();
      return auth.user_id;
    },
    async stop() {
      await socket.disconnect();
    },
    async postMessage(message) {
      await web.chat.postMessage({
        channel: message.channelId,
        text: message.text,
        ...threadOption(message.threadTs),
      });
    },
    async postApproval(prompt) {
      await web.chat.postMessage({
        channel: prompt.channelId,
        text: prompt.summary,
        blocks: [
          {
            type: "section",
            text: { type: "mrkdwn", text: prompt.summary },
          },
          {
            type: "actions",
            elements: prompt.buttons.map((button) => ({
              type: "button" as const,
              text: {
                type: "plain_text" as const,
                text: button.text,
                emoji: true,
              },
              style: button.style,
              action_id: button.actionId,
              value: button.value,
            })),
          },
        ],
        ...threadOption(prompt.threadTs),
      });
    },
    async postFile(post) {
      const upload = {
        channel_id: post.channelId,
        filename: post.file.name,
        file: post.file.bytes,
      };
      if (post.threadTs !== undefined && post.threadTs.length > 0) {
        await web.filesUploadV2({ ...upload, thread_ts: post.threadTs });
        return;
      }
      await web.filesUploadV2(upload);
    },
    async downloadFile(url) {
      return downloadSlackFile(botToken, url);
    },
  };
}
