import { createHmac, timingSafeEqual } from "node:crypto";
import { AppError } from "../../errors.ts";
import type { GatewayAdapter, GatewayAdapterContext } from "../types.ts";
import {
  chunkText,
  connectionConfig,
  normalizeGatewayFile,
  parseJsonBody,
  readOptionalSecret,
  rememberEvent,
  requiredString,
  safeEqual,
} from "./shared.ts";
import {
  cloudInboundOf,
  cloudPayloadSchema,
} from "./whatsapp-cloud-inbound.ts";
import { sendCloudFile, WHATSAPP_GRAPH_URL } from "./whatsapp-cloud-media.ts";

export {
  createWhatsAppAgentAdapter,
  type WhatsAppAgentDeps,
} from "./whatsapp-agent.ts";

const MAX_MESSAGE_LENGTH = 4000;

export type WhatsAppCloudDeps = {
  fetch?: typeof fetch | undefined;
};

type CloudSettings = {
  phoneNumberId: string;
};

type CloudState = {
  settings?: CloudSettings | undefined;
  seenMessages: Set<string>;
};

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
  state: CloudState,
  request: Request,
  doFetch: typeof fetch,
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
  for (const message of cloudInboundOf(parsed.data, context, doFetch)) {
    const key = `${message.externalChatId}:${message.externalMessageId}`;
    if (!rememberEvent(state.seenMessages, key)) continue;
    try {
      await context.callbacks.onMessage(message);
    } catch (error) {
      // Meta sends it again after a failure: it must not be taken for a repeat.
      state.seenMessages.delete(key);
      throw error;
    }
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
  const state: CloudState = { seenMessages: new Set() };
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
        return receiveCloud(context, state, request, doFetch);
      }
      return new Response(null, { status: 405 });
    },
  };
}
