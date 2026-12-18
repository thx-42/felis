import { expect } from "vitest";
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
      { command: "stop" },
      { command: "agent" },
      { command: "status" },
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
