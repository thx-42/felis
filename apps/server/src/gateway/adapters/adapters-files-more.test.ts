import { createHmac } from "node:crypto";
import { afterEach, expect, test } from "vitest";
import type { GatewayInboundFile } from "../types.ts";
import { createImessageAdapter } from "./imessage.ts";
import type {
  ImessagePhotonInbound,
  ImessagePhotonPort,
} from "./imessage-photon-port.ts";
import { cleanupTestContexts, createTestContext, tick } from "./testing.ts";
import { createWhatsAppCloudAdapter } from "./whatsapp-cloud.ts";

afterEach(cleanupTestContexts);

function bytesOf(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

async function downloaded(
  file: GatewayInboundFile | undefined,
): Promise<string> {
  if (!file) throw new Error("message has no file");
  return Buffer.from(await file.download()).toString();
}

const cloudOptions = {
  network: "whatsapp" as const,
  mode: "cloud" as const,
  config: { phoneNumberId: "123456" },
  secrets: {
    accessToken: "EA-token",
    appSecret: "app-secret",
    webhookVerifyToken: "verify-token",
  },
};

function signedCloudRequest(body: string): Request {
  const signature = createHmac("sha256", "app-secret")
    .update(body)
    .digest("hex");
  return new Request("https://felis.test/gateway/whatsapp/c1", {
    method: "POST",
    headers: {
      "x-hub-signature-256": `sha256=${signature}`,
      "content-type": "application/json",
    },
    body,
  });
}

function cloudInboundBody(): string {
  return JSON.stringify({
    entry: [
      {
        changes: [
          {
            value: {
              contacts: [{ wa_id: "33612345678", profile: { name: "Léo" } }],
              messages: [
                {
                  id: "wamid.1",
                  from: "33612345678",
                  type: "image",
                  image: {
                    id: "media-1",
                    mime_type: "image/jpeg",
                    caption: "Photo Cloud",
                  },
                },
                {
                  id: "wamid.2",
                  from: "33612345678",
                  type: "document",
                  document: {
                    id: "media-2",
                    mime_type: "application/pdf",
                    filename: "facture.pdf",
                  },
                },
              ],
            },
          },
        ],
      },
    ],
  });
}

test("whatsapp cloud: inbound media downloads with the token lazily", async () => {
  const made = await createTestContext(cloudOptions);
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    calls.push({ url, init });
    if (url === "https://graph.facebook.com/v21.0/media-1") {
      return Response.json({ url: "https://lookaside.fbsbx.com/media-1" });
    }
    return new Response(bytesOf("cloud-photo"), { status: 200 });
  };
  const adapter = createWhatsAppCloudAdapter(made.context, {
    fetch: fetchImpl,
  });
  await adapter.start();
  const response = await adapter.handleWebhook?.(
    signedCloudRequest(cloudInboundBody()),
  );
  expect(response?.status).toBe(200);
  const photo = made.messages[0];
  expect(photo).toMatchObject({ bodyText: "Photo Cloud" });
  expect(photo?.files?.[0]).toMatchObject({
    name: "image-media-1.jpg",
    mimeType: "image/jpeg",
  });
  const document = made.messages[1];
  expect(document).toMatchObject({ bodyText: "" });
  expect(document?.files?.[0]).toMatchObject({
    name: "facture.pdf",
    mimeType: "application/pdf",
  });
  expect(calls).toEqual([]);
  expect(await downloaded(photo?.files?.[0])).toBe("cloud-photo");
  expect(calls.map((call) => call.url)).toEqual([
    "https://graph.facebook.com/v21.0/media-1",
    "https://lookaside.fbsbx.com/media-1",
  ]);
  expect(
    calls.map((call) => new Headers(call.init?.headers).get("authorization")),
  ).toEqual(["Bearer EA-token", "Bearer EA-token"]);
});

test("imessage photon: inbound attachments download lazily", async () => {
  const made = await createTestContext({
    network: "imessage",
    mode: "photon",
    config: { photonProjectId: "proj-1" },
    secrets: { projectSecret: "proj-secret" },
  });
  let onMessage: ((update: ImessagePhotonInbound) => void) | undefined;
  let reads = 0;
  const port: ImessagePhotonPort = {
    onError() {},
    async start(handler) {
      onMessage = handler;
    },
    async stop() {},
    async sendMessage() {},
    async sendFile() {},
  };
  const adapter = createImessageAdapter(made.context, made.db, {
    photon: { createPort: () => port },
  });
  await adapter.start();
  onMessage?.({
    messageId: "msg-file",
    chatId: "chat-1",
    isGroup: false,
    senderId: "+33600000000",
    bodyText: "Regarde",
    files: [
      {
        name: "photo.jpg",
        mimeType: "image/jpeg",
        size: 5,
        async read() {
          reads += 1;
          return bytesOf("photon");
        },
      },
    ],
  });
  await tick();
  const message = made.messages[0];
  expect(message).toMatchObject({ bodyText: "Regarde" });
  expect(message?.files?.[0]).toMatchObject({
    name: "photo.jpg",
    mimeType: "image/jpeg",
    size: 5,
  });
  expect(reads).toBe(0);
  expect(await downloaded(message?.files?.[0])).toBe("photon");
  expect(reads).toBe(1);
});
