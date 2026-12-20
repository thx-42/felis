import { expect } from "vitest";
import { createDiscordAdapter } from "../discord.ts";
import type { DiscordInboundUpdate } from "../discord-port.ts";
import { createTestContext, tick } from "../testing.ts";
import { fakeDiscord } from "../testing-ports.ts";

function message(
  overrides: Partial<DiscordInboundUpdate>,
): DiscordInboundUpdate {
  return {
    messageId: "m",
    channelId: "ch",
    guildId: null,
    isThread: false,
    authorId: "u-1",
    authorIsBot: false,
    authorLabel: "Léo",
    content: "Salut",
    mentionedUserIds: [],
    createdTimestamp: 0,
    ...overrides,
  };
}

export async function discordMessagesCase(): Promise<void> {
  const made = await createTestContext({
    network: "discord",
    secrets: { botToken: "dc-token" },
  });
  const fake = fakeDiscord("bot-1");
  const adapter = createDiscordAdapter(made.context, {
    createPort: () => fake.port,
  });
  await adapter.start();
  expect(fake.loggedIn).toEqual(["dc-token"]);
  fake.emitMessage(
    message({
      messageId: "m-dm",
      channelId: "ch-dm",
      createdTimestamp: 123,
    }),
  );
  fake.emitMessage(
    message({
      messageId: "m-group",
      channelId: "ch-g",
      guildId: "g-1",
      authorId: "u-2",
      authorLabel: "Alice",
      content: "@felis",
      mentionedUserIds: ["bot-1"],
      createdTimestamp: 456,
    }),
  );
  fake.emitMessage(
    message({
      messageId: "m-plain",
      channelId: "ch-g",
      guildId: "g-1",
      authorId: "u-2",
      content: "bavardage",
      createdTimestamp: 457,
    }),
  );
  await tick();
  expect(made.messages[0]).toMatchObject({
    externalMessageId: "m-dm",
    externalChatId: "ch-dm",
    isGroup: false,
    mentionedBot: true,
    sentAt: 123,
  });
  expect(made.messages[1]).toMatchObject({
    externalMessageId: "m-group",
    externalChatId: "ch-g",
    isGroup: true,
    mentionedBot: true,
  });
  expect(made.messages[2]).toMatchObject({
    externalMessageId: "m-plain",
    isGroup: true,
    mentionedBot: false,
  });
}

export async function discordCommandsCase(): Promise<void> {
  const made = await createTestContext({
    network: "discord",
    secrets: { botToken: "dc-token" },
  });
  const fake = fakeDiscord();
  const adapter = createDiscordAdapter(made.context, {
    createPort: () => fake.port,
  });
  await adapter.start();
  expect(fake.commands).toHaveLength(1);
  expect(fake.commands[0]?.map((command) => command.name)).toEqual([
    "new",
    "sessions",
    "resume",
    "stop",
    "agent",
    "status",
    "limits",
    "help",
    "here",
    "unhere",
  ]);
  const agent = fake.commands[0]?.find((command) => command.name === "agent");
  expect(agent).toMatchObject({
    description: "Switch agent",
    descriptionLocalizations: {
      fr: "Changer d’agent",
      "es-ES": "Cambiar de agente",
    },
    options: [
      {
        name: "handle",
        type: "string",
        required: true,
        descriptionLocalizations: { "zh-CN": "智能体标识" },
      },
    ],
  });
  let deferred = 0;
  fake.emitCommand({
    interactionId: "i-1",
    commandName: "agent",
    handle: "moka",
    chatId: "ch-dm",
    guildId: null,
    userId: "u-1",
    userLabel: "Léo",
    async defer() {
      deferred += 1;
    },
  });
  await tick();
  expect(made.messages[0]).toMatchObject({
    externalMessageId: "i-1",
    externalChatId: "ch-dm",
    externalUserId: "u-1",
    bodyText: "/agent moka",
    isGroup: false,
    mentionedBot: true,
  });
  expect(deferred).toBe(1);
}

export async function discordInteractionCase(): Promise<void> {
  const made = await createTestContext({
    network: "discord",
    secrets: { botToken: "dc-token" },
  });
  const fake = fakeDiscord();
  const adapter = createDiscordAdapter(made.context, {
    createPort: () => fake.port,
  });
  await adapter.start();
  let deferred = 0;
  fake.emitInteraction({
    customId: "gw:deny:tc-2",
    userId: "u-1",
    userLabel: "Léo",
    chatId: "ch-dm",
    async defer() {
      deferred += 1;
    },
  });
  await tick();
  expect(made.approvals[0]).toMatchObject({
    toolCallId: "tc-2",
    allow: false,
    externalChatId: "ch-dm",
    externalUserId: "u-1",
  });
  expect(deferred).toBe(1);
}

export async function discordFileCase(): Promise<void> {
  const made = await createTestContext({
    network: "discord",
    secrets: { botToken: "dc-token" },
  });
  const fake = fakeDiscord();
  const adapter = createDiscordAdapter(made.context, {
    createPort: () => fake.port,
  });
  await adapter.start();
  if (!adapter.sendFile) throw new Error("discord adapter cannot send files");
  const image = {
    name: "photo.png",
    mimeType: "image/png",
    bytes: Buffer.from("png-bytes"),
  };
  await adapter.sendFile(
    { externalChatId: "ch-1", externalThreadId: "th-1" },
    image,
  );
  const document = {
    name: "report.pdf",
    mimeType: "application/pdf",
    bytes: Buffer.from("pdf-bytes"),
  };
  await adapter.sendFile({ externalChatId: "ch-1" }, document);
  expect(fake.files).toEqual([
    { channelId: "th-1", file: image },
    { channelId: "ch-1", file: document },
  ]);
}
