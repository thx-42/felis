import { expect } from "vitest";
import type { GatewayFile } from "../../types.ts";
import { createImessageAdapter } from "../imessage.ts";
import type {
  ImessagePhotonInbound,
  ImessagePhotonPort,
  ImessagePhotonPortInput,
} from "../imessage-photon-port.ts";
import { createTestContext, tick } from "../testing.ts";

function fakeImessagePhoton() {
  let onMessage: ((update: ImessagePhotonInbound) => void) | undefined;
  let onError: ((error: unknown) => void) | undefined;
  const fake = {
    started: false,
    stopped: false,
    sent: [] as { chatId: string; text: string }[],
    sentFiles: [] as { chatId: string; file: GatewayFile }[],
    port: {
      onError(handler: (error: unknown) => void) {
        onError = handler;
      },
      async start(handler: (update: ImessagePhotonInbound) => void) {
        onMessage = handler;
        fake.started = true;
      },
      async stop() {
        fake.stopped = true;
      },
      async sendMessage(chatId: string, text: string) {
        fake.sent.push({ chatId, text });
      },
      async sendFile(chatId: string, file: GatewayFile) {
        fake.sentFiles.push({ chatId, file });
      },
    } satisfies ImessagePhotonPort,
    emitMessage(update: ImessagePhotonInbound) {
      onMessage?.(update);
    },
    emitError(error: unknown) {
      onError?.(error);
    },
  };
  return fake;
}

const photonOptions = {
  network: "imessage" as const,
  mode: "photon" as const,
  config: { photonProjectId: "proj-1" },
  secrets: { projectSecret: "proj-secret" },
};

export async function imessagePhotonInboundCase(): Promise<void> {
  const made = await createTestContext(photonOptions);
  const fake = fakeImessagePhoton();
  const inputs: ImessagePhotonPortInput[] = [];
  const adapter = createImessageAdapter(made.context, made.db, {
    photon: {
      createPort: (input) => {
        inputs.push(input);
        return fake.port;
      },
    },
  });
  expect(adapter.supportsButtons).toBe(false);
  await adapter.start();
  expect(fake.started).toBe(true);
  expect(inputs).toEqual([
    { projectId: "proj-1", projectSecret: "proj-secret" },
  ]);
  fake.emitMessage({
    messageId: "msg-1",
    chatId: "chat-1",
    isGroup: false,
    senderId: "+33600000000",
    bodyText: "Bonjour",
    sentAt: 1_700_000_000_000,
  });
  fake.emitMessage({
    messageId: "msg-2",
    chatId: "group-1",
    isGroup: true,
    senderId: "+33600000001",
    bodyText: "Salut à tous",
  });
  await tick();
  expect(made.messages).toHaveLength(2);
  expect(made.messages[0]).toMatchObject({
    externalMessageId: "msg-1",
    externalChatId: "chat-1",
    externalUserId: "+33600000000",
    externalLabel: "+33600000000",
    bodyText: "Bonjour",
    isGroup: false,
    mentionedBot: true,
    sentAt: 1_700_000_000_000,
  });
  expect(made.messages[1]).toMatchObject({
    externalMessageId: "msg-2",
    externalChatId: "group-1",
    bodyText: "Salut à tous",
    isGroup: true,
    mentionedBot: false,
  });
}

export async function imessagePhotonSendStopCase(): Promise<void> {
  const made = await createTestContext(photonOptions);
  const fake = fakeImessagePhoton();
  const adapter = createImessageAdapter(made.context, made.db, {
    photon: { createPort: () => fake.port },
  });
  await adapter.start();
  const long = "a".repeat(9000);
  await adapter.send({ externalChatId: "chat-1", bodyText: long });
  expect(fake.sent.map((one) => one.chatId)).toEqual([
    "chat-1",
    "chat-1",
    "chat-1",
  ]);
  expect(fake.sent.map((one) => one.text.length)).toEqual([4000, 4000, 1000]);
  expect(fake.sent.map((one) => one.text).join("")).toBe(long);
  const file = {
    name: "../photo.png",
    mimeType: "image/png",
    bytes: Buffer.from("PNG"),
  };
  await adapter.sendFile?.({ externalChatId: "chat-1" }, file);
  expect(fake.sentFiles).toEqual([
    { chatId: "chat-1", file: { ...file, name: "photo.png" } },
  ]);
  await adapter.stop();
  expect(fake.stopped).toBe(true);
  await expect(
    adapter.send({ externalChatId: "chat-1", bodyText: "Après" }),
  ).rejects.toMatchObject({ code: "GATEWAY_NOT_STARTED" });
  await expect(
    adapter.sendFile?.({ externalChatId: "chat-1" }, file),
  ).rejects.toMatchObject({ code: "GATEWAY_NOT_STARTED" });
}

export async function imessagePhotonMissingSecretCase(): Promise<void> {
  const made = await createTestContext({
    network: "imessage",
    mode: "photon",
    config: { photonProjectId: "proj-1" },
  });
  const fake = fakeImessagePhoton();
  const adapter = createImessageAdapter(made.context, made.db, {
    photon: { createPort: () => fake.port },
  });
  await expect(adapter.start()).rejects.toMatchObject({
    code: "SECRET_NOT_FOUND",
    key: "common:errors.vault.secretNotFound",
  });
  expect(fake.started).toBe(false);
}
