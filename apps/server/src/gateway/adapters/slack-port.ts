import { SocketModeClient } from "@slack/socket-mode";
import { WebClient } from "@slack/web-api";
import { z } from "zod";

export type SlackEventUpdate = {
  kind: "app_mention" | "message";
  channelId: string;
  channelType?: string | undefined;
  userId?: string | undefined;
  userLabel?: string | undefined;
  text: string;
  ts: string;
  threadTs?: string | undefined;
  botId?: string | undefined;
  subtype?: string | undefined;
};

export type SlackActionUpdate = {
  actionId: string;
  value: string;
  channelId: string;
  threadTs?: string | undefined;
  userId: string;
  userLabel?: string | undefined;
  ack(): Promise<void>;
};

export type SlackButton = {
  text: string;
  actionId: string;
  value: string;
  style: "primary" | "danger";
};

export type SlackPostMessage = {
  channelId: string;
  text: string;
  threadTs?: string | undefined;
};

export type SlackPostApproval = {
  channelId: string;
  summary: string;
  buttons: SlackButton[];
  threadTs?: string | undefined;
};

export type SlackPort = {
  onEvent(handler: (update: SlackEventUpdate) => void): void;
  onAction(handler: (update: SlackActionUpdate) => void): void;
  onError(handler: (error: unknown) => void): void;
  start(): Promise<string | undefined>;
  stop(): Promise<void>;
  postMessage(message: SlackPostMessage): Promise<void>;
  postApproval(prompt: SlackPostApproval): Promise<void>;
};

type SlackHandlers = {
  event?: ((update: SlackEventUpdate) => void) | undefined;
  action?: ((update: SlackActionUpdate) => void) | undefined;
  error?: ((error: unknown) => void) | undefined;
};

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
});

const slackEventEnvelopeSchema = z.object({
  ack: z
    .custom<() => Promise<unknown>>((value) => typeof value === "function")
    .optional(),
  body: z.object({ event: slackEventSchema }),
});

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

type SlackEvent = z.infer<typeof slackEventSchema>;
type SlackActionItem = z.infer<typeof slackActionItemSchema>;
type SlackActionBody = z.infer<typeof slackActionSchema>;

function eventUpdateOf(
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
  };
}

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
  };
}
