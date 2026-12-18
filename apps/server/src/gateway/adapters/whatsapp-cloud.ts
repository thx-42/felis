import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { AppError } from "../../errors.ts";
import type {
  GatewayAdapter,
  GatewayAdapterContext,
  GatewayInboundMessage,
} from "../types.ts";
import {
  chunkText,
  connectionConfig,
  normalizeGatewayFile,
  parseJsonBody,
  readOptionalSecret,
  requiredString,
  safeEqual,
  unixSecondsToMs,
} from "./shared.ts";
import { sendCloudFile, WHATSAPP_GRAPH_URL } from "./whatsapp-cloud-media.ts";

export {
  createWhatsAppAgentAdapter,
  type WhatsAppAgentDeps,
} from "./whatsapp-agent.ts";

const MAX_MESSAGE_LENGTH = 4000;

export type WhatsAppCloudDeps = {
  fetch?: typeof fetch | undefined;
};

const cloudContactSchema = z.object({
  wa_id: z.string(),
  profile: z.object({ name: z.string().optional() }).optional(),
});

const cloudMessageSchema = z.object({
  id: z.string(),
  from: z.string(),
  timestamp: z.union([z.string(), z.number()]).optional(),
  type: z.string().optional(),
  text: z.object({ body: z.string() }).optional(),
});

const cloudValueSchema = z.object({
  contacts: z.array(cloudContactSchema).optional(),
  messages: z.array(cloudMessageSchema).optional(),
});

const cloudPayloadSchema = z.object({
  entry: z.array(
    z.object({
      changes: z.array(z.object({ value: cloudValueSchema.optional() })),
    }),
  ),
});

type CloudValue = z.infer<typeof cloudValueSchema>;
type CloudPayload = z.infer<typeof cloudPayloadSchema>;

type CloudSettings = {
  phoneNumberId: string;
};

type CloudState = { settings?: CloudSettings | undefined };

function contactsOf(value: CloudValue): Map<string, string> {
  const names = new Map<string, string>();
  for (const contact of value.contacts ?? []) {
    const name = contact.profile?.name;
    if (name) names.set(contact.wa_id, name);
  }
  return names;
}

function cloudInboundOf(payload: CloudPayload): GatewayInboundMessage[] {
  const messages: GatewayInboundMessage[] = [];
  for (const entry of payload.entry) {
    for (const change of entry.changes) {
      const value = change.value;
      if (!value?.messages) continue;
      const names = contactsOf(value);
      for (const message of value.messages) {
        const body = message.text?.body ?? "";
        if (body.trim().length === 0) continue;
        messages.push({
          externalMessageId: message.id,
          externalChatId: message.from,
          externalUserId: message.from,
          externalLabel: names.get(message.from),
          bodyText: body,
          isGroup: false,
          mentionedBot: true,
          sentAt: unixSecondsToMs(message.timestamp),
        });
      }
    }
  }
  return messages;
}

function validSignature(
  body: Buffer,
  header: string | null,
  secret: string,
): boolean {
  if (!header) return false;
  const received = /^sha256=([0-9a-f]{64})$/i.exec(header)?.[1];
  if (!received) return false;
  const expected = createHmac("sha256", secret).update(body).digest("hex");
  const left = Buffer.from(expected, "hex");
  const right = Buffer.from(received, "hex");
  return left.length === right.length && timingSafeEqual(left, right);
}

function cloudSettingsOf(context: GatewayAdapterContext): CloudSettings {
  const config = connectionConfig(context);
  // Verify accessToken exists in the vault on start without caching it.
  context.resolveSecret("accessToken");
  return {
    phoneNumberId: requiredString(config.phoneNumberId, "phoneNumberId"),
  };
}

function requireCloudSettings(state: CloudState): CloudSettings {
  if (!state.settings) {
    throw new AppError("GATEWAY_NOT_STARTED", "common:errors.internal");
  }
  return state.settings;
}

function verifyChallenge(
  context: GatewayAdapterContext,
  request: Request,
): Response {
  const params = new URL(request.url).searchParams;
  const token = params.get("hub.verify_token") ?? "";
  const challenge = params.get("hub.challenge") ?? "";
  const verifyToken = readOptionalSecret(context, "webhookVerifyToken");
  if (
    params.get("hub.mode") !== "subscribe" ||
    !verifyToken ||
    !safeEqual(token, verifyToken)
  ) {
    return new Response(null, { status: 403 });
  }
  return new Response(challenge, {
    status: 200,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}

async function receiveCloud(
  context: GatewayAdapterContext,
  request: Request,
): Promise<Response> {
  const raw = Buffer.from(await request.arrayBuffer());
  const appSecret = readOptionalSecret(context, "appSecret");
  if (!appSecret) {
    context.logger.error(
      "WhatsApp Cloud webhook refused: no appSecret in the vault",
    );
    return new Response(null, { status: 403 });
  }
  if (
    !validSignature(raw, request.headers.get("x-hub-signature-256"), appSecret)
  ) {
    return new Response(null, { status: 403 });
  }
  const parsed = cloudPayloadSchema.safeParse(
    parseJsonBody(raw.toString("utf8")),
  );
  if (!parsed.success) {
    throw new AppError("INVALID_REQUEST", "common:errors.internal", {
      cause: parsed.error,
    });
  }
  for (const message of cloudInboundOf(parsed.data)) {
    await context.callbacks.onMessage(message);
  }
  return new Response("ok", { status: 200 });
}

async function postCloudText(
  context: GatewayAdapterContext,
  settings: CloudSettings,
  to: string,
  text: string,
  doFetch: typeof fetch,
): Promise<void> {
  const accessToken = context.resolveSecret("accessToken");
  const response = await doFetch(
    `${WHATSAPP_GRAPH_URL}/${encodeURIComponent(settings.phoneNumberId)}/messages`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        type: "text",
        text: { body: text },
      }),
    },
  );
  if (!response.ok) {
    throw new AppError("GATEWAY_SEND_FAILED", "common:errors.internal", {
      cause: new Error(`WhatsApp Cloud API responded ${response.status}`),
    });
  }
}

export function createWhatsAppCloudAdapter(
  context: GatewayAdapterContext,
  deps: WhatsAppCloudDeps = {},
): GatewayAdapter {
  const state: CloudState = {};
  const doFetch = deps.fetch ?? globalThis.fetch;
  return {
    supportsButtons: false,
    async start() {
      state.settings = cloudSettingsOf(context);
    },
    async stop() {
      state.settings = undefined;
    },
    async send(message) {
      const settings = requireCloudSettings(state);
      for (const chunk of chunkText(message.bodyText, MAX_MESSAGE_LENGTH)) {
        await postCloudText(
          context,
          settings,
          message.externalChatId,
          chunk,
          doFetch,
        );
      }
    },
    async sendFile(target, file) {
      const settings = requireCloudSettings(state);
      await sendCloudFile(
        context,
        settings.phoneNumberId,
        target.externalChatId,
        normalizeGatewayFile(file),
        doFetch,
      );
    },
    async handleWebhook(request) {
      requireCloudSettings(state);
      if (request.method === "GET") return verifyChallenge(context, request);
      if (request.method === "POST") {
        return receiveCloud(context, request);
      }
      return new Response(null, { status: 405 });
    },
  };
}
