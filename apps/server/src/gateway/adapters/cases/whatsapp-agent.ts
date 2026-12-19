import { expect } from "vitest";
import { createTestContext, fakeFetch } from "../testing.ts";
import { createWhatsAppAgentAdapter } from "../whatsapp-agent.ts";

const agentOptions = {
  network: "whatsapp" as const,
  mode: "agent" as const,
  secrets: { apiKey: "agent-key" },
};

export async function agentBetaCase(): Promise<void> {
  const made = await createTestContext(agentOptions);
  const adapter = createWhatsAppAgentAdapter(made.context);
  await adapter.start();
  expect(made.resolvedSecrets).toContain("apiKey");
  expect(adapter.sendFile).toBeUndefined();
  await expect(
    adapter.send({ externalChatId: "33612345678", bodyText: "Bonjour" }),
  ).rejects.toMatchObject({
    code: "BETA_ADAPTER_PENDING",
    key: "gateway:errors.betaAdapterPending",
  });
}

export async function agentWebhookCase(): Promise<void> {
  const made = await createTestContext(agentOptions);
  const adapter = createWhatsAppAgentAdapter(made.context);
  await adapter.start();
  const body = JSON.stringify({
    messages: [
      {
        id: "am-1",
        from: "+33612345678",
        text: "Bonjour",
        timestamp: 1700000000,
        name: "Léo",
      },
    ],
  });
  const refused = await adapter.handleWebhook?.(
    new Request("https://felis.test/gateway/whatsapp/c1", {
      method: "POST",
      headers: { authorization: "Bearer wrong" },
      body,
    }),
  );
  expect(refused?.status).toBe(401);
  const accepted = await adapter.handleWebhook?.(
    new Request("https://felis.test/gateway/whatsapp/c1", {
      method: "POST",
      headers: { authorization: "Bearer agent-key" },
      body,
    }),
  );
  expect(accepted?.status).toBe(200);
  expect(made.messages[0]).toMatchObject({
    externalMessageId: "am-1",
    externalChatId: "+33612345678",
    externalUserId: "+33612345678",
    externalLabel: "Léo",
    bodyText: "Bonjour",
    isGroup: false,
    mentionedBot: true,
    sentAt: 1_700_000_000_000,
  });
}

export async function agentEndpointCase(): Promise<void> {
  const made = await createTestContext(agentOptions);
  const fetched = fakeFetch(() => Response.json({ ok: true }));
  const adapter = createWhatsAppAgentAdapter(made.context, {
    endpoint: "https://agent.test/messages",
    fetch: fetched.fetch,
  });
  await adapter.start();
  await adapter.send({ externalChatId: "+33612345678", bodyText: "Réponse" });
  expect(fetched.calls).toHaveLength(1);
  expect(fetched.calls[0]?.url).toBe("https://agent.test/messages");
  expect(
    new Headers(fetched.calls[0]?.init?.headers).get("authorization"),
  ).toBe("Bearer agent-key");
  expect(JSON.parse(String(fetched.calls[0]?.init?.body))).toEqual({
    to: "+33612345678",
    text: "Réponse",
  });
}
