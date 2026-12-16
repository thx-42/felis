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
