import { z } from "zod";
import { AppError } from "../../errors.ts";
import type {
  GatewayAdapter,
  GatewayAdapterContext,
  GatewayInboundMessage,
} from "../types.ts";
import { parseJsonBody, safeEqual, unixSecondsToMs } from "./shared.ts";

export type WhatsAppAgentDeps = {
  fetch?: typeof fetch | undefined;
  /** The messages endpoint to use once Meta publishes the Agents API. */
  endpoint?: string | undefined;
};

const agentMessageSchema = z.object({
  id: z.string().min(1),
  from: z.string().min(1),
  text: z.string().min(1),
  timestamp: z.union([z.string(), z.number()]).optional(),
  name: z.string().optional(),
});

const agentPayloadSchema = z.object({
  messages: z.array(agentMessageSchema).optional(),
  events: z.array(agentMessageSchema).optional(),
  message: agentMessageSchema.optional(),
  event: agentMessageSchema.optional(),
  id: z.string().optional(),
  from: z.string().optional(),
  text: z.string().optional(),
  timestamp: z.union([z.string(), z.number()]).optional(),
  name: z.string().optional(),
});

type AgentMessage = z.infer<typeof agentMessageSchema>;
type AgentPayload = z.infer<typeof agentPayloadSchema>;

type AgentState = {
  started: boolean;
  endpoint?: string | undefined;
};

function hasAgentBearer(request: Request, apiKey: string): boolean {
  const header = request.headers.get("authorization");
  const given = header ? /^Bearer (.+)$/i.exec(header)?.[1] : undefined;
  return given !== undefined && safeEqual(given, apiKey);
}

function agentMessagesOf(payload: AgentPayload): AgentMessage[] {
  if (payload.messages) return payload.messages;
  if (payload.events) return payload.events;
  if (payload.message) return [payload.message];
  if (payload.event) return [payload.event];
  if (payload.id && payload.from && payload.text) {
    return [
      {
        id: payload.id,
        from: payload.from,
        text: payload.text,
        timestamp: payload.timestamp,
        name: payload.name,
      },
    ];
  }
  return [];
}

function agentInboundOf(message: AgentMessage): GatewayInboundMessage {
  return {
    externalMessageId: message.id,
    externalChatId: message.from,
    externalUserId: message.from,
    externalLabel: message.name,
    bodyText: message.text,
    isGroup: false,
    mentionedBot: true,
    sentAt: unixSecondsToMs(message.timestamp),
  };
}

async function receiveAgent(
  context: GatewayAdapterContext,
  state: AgentState,
  request: Request,
): Promise<Response> {
  if (!state.started) {
    throw new AppError("GATEWAY_NOT_STARTED", "common:errors.internal");
  }
  const apiKey = context.resolveSecret("apiKey");
  if (!hasAgentBearer(request, apiKey)) {
    return new Response(null, { status: 401 });
  }
  const parsed = agentPayloadSchema.safeParse(
    parseJsonBody(await request.text()),
  );
  if (!parsed.success) {
    throw new AppError("INVALID_REQUEST", "common:errors.internal", {
      cause: parsed.error,
    });
  }
  for (const message of agentMessagesOf(parsed.data)) {
    await context.callbacks.onMessage(agentInboundOf(message));
  }
  return new Response("ok", { status: 200 });
}

async function sendAgent(
  state: AgentState,
  apiKey: string,
  message: { externalChatId: string; bodyText: string },
  doFetch: typeof fetch,
): Promise<void> {
  if (state.endpoint === undefined) {
    throw new AppError(
      "BETA_ADAPTER_PENDING",
      "gateway:errors.betaAdapterPending",
    );
  }
  const response = await doFetch(state.endpoint, {
    method: "POST",
    headers: {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      to: message.externalChatId,
      text: message.bodyText,
    }),
  });
  if (!response.ok) {
    throw new AppError("GATEWAY_SEND_FAILED", "common:errors.internal", {
      cause: new Error(`WhatsApp Agent API responded ${response.status}`),
    });
  }
}

export function createWhatsAppAgentAdapter(
  context: GatewayAdapterContext,
  deps: WhatsAppAgentDeps = {},
): GatewayAdapter {
  const state: AgentState = { started: false, endpoint: deps.endpoint };
  const doFetch = deps.fetch ?? globalThis.fetch;
  return {
    supportsButtons: false,
    async start() {
      context.resolveSecret("apiKey");
      state.started = true;
    },
    async stop() {
      state.started = false;
    },
    async send(message) {
      if (!state.started) {
        throw new AppError("GATEWAY_NOT_STARTED", "common:errors.internal");
      }
      await sendAgent(state, context.resolveSecret("apiKey"), message, doFetch);
    },
    async handleWebhook(request) {
      return receiveAgent(context, state, request);
    },
  };
}
