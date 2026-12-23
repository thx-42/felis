import { expect, vi } from "vitest";
import type { GatewayAdapter } from "../../types.ts";
import { createTelegramAdapter } from "../telegram.ts";
import { createTestContext, tick } from "../testing.ts";
import { fakeTelegram } from "../testing-ports.ts";

export async function telegramTextCase(): Promise<void> {
  const made = await createTestContext({
    network: "telegram",
    config: { botUsername: "felis_bot" },
    secrets: { botToken: "tg-token" },
  });
  const fake = fakeTelegram();
  const adapter = createTelegramAdapter(made.context, {
    createPort: (token) => {
      expect(token).toBe("tg-token");
      return fake.port;
    },
  });
  await adapter.start();
  expect(fake.polling).toBe(true);
  fake.emitMessage({
    messageId: "m-1",
    chatId: "c-1",
    chatType: "private",
    fromId: "u-1",
    fromIsBot: false,
    fromLabel: "Léo",
    text: "Bonjour",
  });
  await tick();
  expect(made.messages[0]).toMatchObject({
    externalMessageId: "m-1",
    externalChatId: "c-1",
    externalUserId: "u-1",
    externalLabel: "Léo",
    bodyText: "Bonjour",
    isGroup: false,
    mentionedBot: true,
  });
  const long = "a".repeat(9000);
  await adapter.send({ externalChatId: "c-1", bodyText: long });
  expect(fake.sent.map((one) => one.text.length)).toEqual([4000, 4000, 1000]);
  expect(fake.sent.map((one) => one.text).join("")).toBe(long);
  expect(adapter.supportsButtons).toBe(true);
}

export async function telegramCommandsCase(): Promise<void> {
  const made = await createTestContext({
    network: "telegram",
    secrets: { botToken: "tg-token" },
  });
  const fake = fakeTelegram();
  const adapter = createTelegramAdapter(made.context, {
    createPort: () => fake.port,
  });
  await adapter.start();
  expect(fake.polling).toBe(true);
  expect(fake.registered[0]).toMatchObject({
    languageCode: undefined,
    commands: [
      { command: "new", description: "Nouvelle conversation" },
      { command: "sessions" },
      { command: "resume" },
      { command: "stop" },
      { command: "agent" },
      { command: "status" },
      { command: "limits" },
      { command: "help" },
    ],
  });
  expect(fake.registered.map((entry) => entry.languageCode)).toEqual([
    undefined,
    "fr",
    "en",
    "es",
    "de",
    "ja",
    "zh",
  ]);
  expect(
    fake.registered.find((entry) => entry.languageCode === "en")?.commands[0],
  ).toEqual({ command: "new", description: "New conversation" });
}

export async function telegramCommandFailureCase(): Promise<void> {
  const made = await createTestContext({
    network: "telegram",
    secrets: { botToken: "tg-token" },
  });
  const fake = fakeTelegram({ failSetMyCommands: true });
  const adapter = createTelegramAdapter(made.context, {
    createPort: () => fake.port,
  });
  await adapter.start();
  expect(fake.polling).toBe(true);
}

export async function telegramApprovalCase(): Promise<void> {
  const made = await createTestContext({
    network: "telegram",
    secrets: { botToken: "tg-token" },
  });
  const fake = fakeTelegram();
  const adapter = createTelegramAdapter(made.context, {
    createPort: () => fake.port,
  });
  await adapter.start();
  fake.emitCallback({
    id: "cb-1",
    data: "gw:allow:tc-1",
    chatId: "c-1",
    fromId: "u-1",
    fromLabel: "Léo",
    isGroup: false,
  });
  await tick();
  expect(made.approvals[0]).toMatchObject({
    toolCallId: "tc-1",
    allow: true,
    externalChatId: "c-1",
    externalUserId: "u-1",
  });
  expect(fake.answered).toEqual(["cb-1"]);
}

type StreamingAdapter = GatewayAdapter & {
  streamReply: NonNullable<GatewayAdapter["streamReply"]>;
  finishStream: NonNullable<GatewayAdapter["finishStream"]>;
};

export async function streamingAdapter(fake = fakeTelegram()): Promise<{
  adapter: StreamingAdapter;
  fake: ReturnType<typeof fakeTelegram>;
}> {
  const made = await createTestContext({
    network: "telegram",
    config: { streaming: true },
    secrets: { botToken: "tg-token" },
  });
  const adapter = createTelegramAdapter(made.context, {
    createPort: () => fake.port,
  });
  await adapter.start();
  if (!adapter.streamReply || !adapter.finishStream) {
    throw new Error("telegram adapter does not stream");
  }
  return {
    adapter: {
      ...adapter,
      streamReply: adapter.streamReply,
      finishStream: adapter.finishStream,
    },
    fake,
  };
}

export async function telegramStreamingCase(): Promise<void> {
  const { adapter, fake } = await streamingAdapter();
  const stream = { externalChatId: "1001", streamId: "s-1" };
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-18T10:00:00.000Z"));
  try {
    await adapter.streamReply({ ...stream, bodyText: "Bonjour" });
    await adapter.streamReply({ ...stream, bodyText: "Bonjour à toi" });
    expect(fake.drafts.map((one) => one.text)).toEqual(["Bonjour"]);
    vi.setSystemTime(new Date("2026-12-18T10:00:01.100Z"));
    await adapter.streamReply({ ...stream, bodyText: "**Bonjour** à toi !" });
    expect(fake.drafts.map((one) => one.text)).toEqual([
      "Bonjour",
      "Bonjour à toi !",
    ]);
    expect(fake.drafts[0]?.draftId).toBe(fake.drafts[1]?.draftId);
    await adapter.finishStream({ ...stream, bodyText: "**Bonjour** à toi !" });
    expect(fake.sent.map((one) => one.text)).toEqual(["Bonjour à toi !"]);
  } finally {
    vi.useRealTimers();
  }
}

export async function telegramStreamingEditCase(): Promise<void> {
  const { adapter, fake } = await streamingAdapter(
    fakeTelegram({ supportsDrafts: false }),
  );
  const stream = { externalChatId: "2002", streamId: "s-edit" };
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-18T10:00:00.000Z"));
  try {
    await adapter.streamReply({ ...stream, bodyText: "Bonjour" });
    expect(fake.drafts).toEqual([]);
    expect(fake.sent.map((one) => one.text)).toEqual(["Bonjour"]);
    vi.setSystemTime(new Date("2026-12-18T10:00:01.100Z"));
    await adapter.streamReply({ ...stream, bodyText: "Bonjour à toi" });
    expect(fake.edits).toEqual([
      { chatId: "2002", messageId: "1", text: "Bonjour à toi" },
    ]);
    await adapter.finishStream({ ...stream, bodyText: "**Bonjour** à toi !" });
    expect(fake.edits.at(-1)?.text).toBe("Bonjour à toi !");
    const long = "a".repeat(9000);
    await adapter.finishStream({
      externalChatId: "2002",
      streamId: "s-long",
      bodyText: long,
    });
    expect(fake.sent.slice(1).map((one) => one.text.length)).toEqual([
      4000, 4000, 1000,
    ]);
  } finally {
    vi.useRealTimers();
  }
}

export async function telegramFileCase(): Promise<void> {
  const made = await createTestContext({
    network: "telegram",
    secrets: { botToken: "tg-token" },
  });
  const fake = fakeTelegram();
  const adapter = createTelegramAdapter(made.context, {
    createPort: () => fake.port,
  });
  await adapter.start();
  if (!adapter.sendFile) throw new Error("telegram adapter cannot send files");
  const image = {
    name: "photo.png",
    mimeType: "image/png",
    bytes: Buffer.from("png-bytes"),
  };
  await adapter.sendFile(
    { externalChatId: "-1001", externalThreadId: "77" },
    image,
  );
  const document = {
    name: "report.pdf",
    mimeType: "application/pdf",
    bytes: Buffer.from("pdf-bytes"),
  };
  await adapter.sendFile({ externalChatId: "-1001" }, document);
  expect(fake.files).toEqual([
    { chatId: "-1001", file: image, kind: "photo", threadId: "77" },
    { chatId: "-1001", file: document, kind: "document", threadId: undefined },
  ]);
  expect(fake.sent).toEqual([]);
}

export async function telegramStreamingGroupCase(): Promise<void> {
  const { adapter, fake } = await streamingAdapter();
  vi.useFakeTimers();
  try {
    await adapter.streamReply({
      externalChatId: "-100123",
      streamId: "s-group",
      bodyText: "Salut",
    });
    expect(fake.drafts).toEqual([]);
    expect(fake.sent.map((one) => one.text)).toEqual(["Salut"]);
  } finally {
    vi.useRealTimers();
  }
}
