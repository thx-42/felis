import { createHmac } from "node:crypto";
import { expect } from "vitest";
import { createTestContext, fakeFetch } from "../testing.ts";
import { createWhatsAppCloudAdapter } from "../whatsapp-cloud.ts";

const cloudOptions = {
  network: "whatsapp" as const,
  mode: "cloud" as const,
  config: {
    phoneNumberId: "123456",
  },
  secrets: {
    accessToken: "EA-token",
    appSecret: "app-secret",
    webhookVerifyToken: "verify-token",
  },
};

function verifyRequest(token: string): Request {
  return new Request(
    `https://felis.test/gateway/whatsapp/c1?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=42`,
  );
}

function signedRequest(body: string, signature?: string): Request {
  const value =
    signature ??
    `sha256=${createHmac("sha256", "app-secret").update(body).digest("hex")}`;
  return new Request("https://felis.test/gateway/whatsapp/c1", {
    method: "POST",
    headers: {
      "x-hub-signature-256": value,
      "content-type": "application/json",
    },
    body,
  });
}

function inboundBody(): string {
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
                  timestamp: "1700000000",
                  type: "text",
                  text: { body: "Bonjour" },
                },
              ],
            },
          },
        ],
      },
    ],
  });
}

export async function cloudVerifyCase(): Promise<void> {
  const made = await createTestContext(cloudOptions);
  const adapter = createWhatsAppCloudAdapter(made.context);
  await adapter.start();
  const verified = await adapter.handleWebhook?.(verifyRequest("verify-token"));
  expect(verified?.status).toBe(200);
  expect(await verified?.text()).toBe("42");
  const refused = await adapter.handleWebhook?.(verifyRequest("wrong"));
  expect(refused?.status).toBe(403);
}

export async function cloudInboundCase(): Promise<void> {
  const made = await createTestContext(cloudOptions);
  const adapter = createWhatsAppCloudAdapter(made.context);
  await adapter.start();
  const body = inboundBody();
  const refused = await adapter.handleWebhook?.(
    signedRequest(body, `sha256=${"0".repeat(64)}`),
  );
  expect(refused?.status).toBe(403);
  expect(made.messages).toEqual([]);
  const accepted = await adapter.handleWebhook?.(signedRequest(body));
  expect(accepted?.status).toBe(200);
  expect(made.messages[0]).toMatchObject({
    externalMessageId: "wamid.1",
    externalChatId: "33612345678",
    externalUserId: "33612345678",
    externalLabel: "Léo",
    bodyText: "Bonjour",
    isGroup: false,
    mentionedBot: true,
    sentAt: 1_700_000_000_000,
  });
}

export async function cloudOutboundCase(): Promise<void> {
  const made = await createTestContext(cloudOptions);
  const fetched = fakeFetch(() =>
    Response.json({ messages: [{ id: "wamid.out" }] }),
  );
  const adapter = createWhatsAppCloudAdapter(made.context, {
    fetch: fetched.fetch,
  });
  await adapter.start();
  await adapter.send({ externalChatId: "33612345678", bodyText: "Réponse" });
  expect(fetched.calls).toHaveLength(1);
  const call = fetched.calls[0];
  expect(call?.url).toBe("https://graph.facebook.com/v21.0/123456/messages");
  expect(call?.init?.method).toBe("POST");
  expect(new Headers(call?.init?.headers).get("authorization")).toBe(
    "Bearer EA-token",
  );
  expect(JSON.parse(String(call?.init?.body))).toEqual({
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: "33612345678",
    type: "text",
    text: { body: "Réponse" },
  });
}

export async function cloudFileCase(): Promise<void> {
  const made = await createTestContext(cloudOptions);
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input.toString();
    calls.push({ url, init });
    if (url.endsWith("/media")) return Response.json({ id: "media-1" });
    return Response.json({ messages: [{ id: "wamid.out" }] });
  };
  const adapter = createWhatsAppCloudAdapter(made.context, {
    fetch: fetchImpl,
  });
  await adapter.start();
  await adapter.sendFile?.(
    { externalChatId: "33612345678" },
    {
      name: "../../facture.pdf",
      mimeType: "application/pdf",
      bytes: Buffer.from("PDF"),
    },
  );
  expect(calls.map((call) => call.url)).toEqual([
    "https://graph.facebook.com/v21.0/123456/media",
    "https://graph.facebook.com/v21.0/123456/messages",
  ]);
  expect(new Headers(calls[0]?.init?.headers).get("authorization")).toBe(
    "Bearer EA-token",
  );
  const form = calls[0]?.init?.body as FormData;
  expect(form.get("messaging_product")).toBe("whatsapp");
  const upload = form.get("file");
  expect(typeof upload).not.toBe("string");
  if (typeof upload !== "string" && upload) {
    expect(upload.name).toBe("facture.pdf");
    expect(await upload.text()).toBe("PDF");
  }
  expect(JSON.parse(String(calls[1]?.init?.body))).toEqual({
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: "33612345678",
    type: "document",
    document: { id: "media-1", filename: "facture.pdf" },
  });
  await adapter.sendFile?.(
    { externalChatId: "33612345678" },
    { name: "cat.png", mimeType: "image/png", bytes: Buffer.from("png") },
  );
  expect(JSON.parse(String(calls[3]?.init?.body))).toMatchObject({
    type: "image",
    image: { id: "media-1" },
  });
}

export async function cloudFileFailureCase(): Promise<void> {
  const made = await createTestContext(cloudOptions);
  const adapter = createWhatsAppCloudAdapter(made.context, {
    fetch: async () => new Response(null, { status: 500 }),
  });
  await adapter.start();
  await expect(
    adapter.sendFile?.(
      { externalChatId: "33612345678" },
      { name: "a.pdf", mimeType: "application/pdf", bytes: Buffer.from("x") },
    ),
  ).rejects.toMatchObject({ code: "GATEWAY_SEND_FAILED" });
}

export async function cloudDuplicateCase(): Promise<void> {
  const made = await createTestContext(cloudOptions);
  const adapter = createWhatsAppCloudAdapter(made.context);
  await adapter.start();
  const body = inboundBody();
  expect((await adapter.handleWebhook?.(signedRequest(body)))?.status).toBe(
    200,
  );
  expect((await adapter.handleWebhook?.(signedRequest(body)))?.status).toBe(
    200,
  );
  expect(made.messages).toHaveLength(1);
  expect(made.messages[0]?.externalMessageId).toBe("wamid.1");
}

export async function cloudFailedMessageCase(): Promise<void> {
  const made = await createTestContext(cloudOptions);
  const { onMessage } = made.context.callbacks;
  let failures = 1;
  made.context.callbacks.onMessage = async (message) => {
    if (failures-- > 0) throw new Error("database is locked");
    await onMessage(message);
  };
  const adapter = createWhatsAppCloudAdapter(made.context);
  await adapter.start();
  const body = inboundBody();
  await expect(adapter.handleWebhook?.(signedRequest(body))).rejects.toThrow(
    "database is locked",
  );
  await adapter.handleWebhook?.(signedRequest(body));
  expect(made.messages.map((one) => one.externalMessageId)).toEqual([
    "wamid.1",
  ]);
}
