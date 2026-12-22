import { afterEach, expect, test } from "vitest";
import type { GatewayInboundFile } from "../types.ts";
import { createDiscordAdapter } from "./discord.ts";
import { createSlackAdapter } from "./slack.ts";
import { createTelegramAdapter } from "./telegram.ts";
import { cleanupTestContexts, createTestContext, tick } from "./testing.ts";
import {
  fakeBaileys,
  fakeDiscord,
  fakeSlack,
  fakeTelegram,
} from "./testing-ports.ts";
import { createWhatsAppBaileysAdapter } from "./whatsapp-baileys.ts";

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

test("telegram: inbound photo keeps its caption and downloads lazily", async () => {
  const made = await createTestContext({
    network: "telegram",
    config: { botUsername: "felis_bot" },
    secrets: { botToken: "tg-token" },
  });
  const fake = fakeTelegram();
  const adapter = createTelegramAdapter(made.context, {
    createPort: () => fake.port,
  });
  await adapter.start();
  fake.downloadBytes["tg-photo"] = bytesOf("photo-bytes");
  fake.downloadBytes["tg-doc"] = bytesOf("doc-bytes");
  fake.emitMessage({
    messageId: "m-photo",
    chatId: "c-1",
    chatType: "private",
    fromId: "u-1",
    fromIsBot: false,
    caption: "Regarde",
    files: [
      {
        fileId: "tg-photo",
        name: "photo-1.jpg",
        mimeType: "image/jpeg",
        size: 11,
      },
    ],
  });
  await tick();
  const photo = made.messages[0];
  expect(photo).toMatchObject({ bodyText: "Regarde" });
  expect(photo?.files?.[0]).toMatchObject({
    name: "photo-1.jpg",
    mimeType: "image/jpeg",
    size: 11,
  });
  expect(fake.downloads).toEqual([]);
  expect(await downloaded(photo?.files?.[0])).toBe("photo-bytes");
  expect(fake.downloads).toEqual(["tg-photo"]);

  fake.emitMessage({
    messageId: "m-doc",
    chatId: "c-1",
    chatType: "private",
    fromId: "u-1",
    fromIsBot: false,
    files: [
      {
        fileId: "tg-doc",
        name: "rapport.pdf",
        mimeType: "application/pdf",
      },
    ],
  });
  await tick();
  const document = made.messages[1];
  expect(document).toMatchObject({ bodyText: "" });
  expect(document?.files?.[0]).toMatchObject({
    name: "rapport.pdf",
    mimeType: "application/pdf",
  });
  expect(fake.downloads).toEqual(["tg-photo"]);
  expect(await downloaded(document?.files?.[0])).toBe("doc-bytes");
  expect(fake.downloads).toEqual(["tg-photo", "tg-doc"]);
});

test("discord: inbound attachment keeps its caption and downloads lazily", async () => {
  const made = await createTestContext({
    network: "discord",
    secrets: { botToken: "dc-token" },
  });
  const fake = fakeDiscord("bot-1");
  const adapter = createDiscordAdapter(made.context, {
    createPort: () => fake.port,
  });
  await adapter.start();
  const url = "https://cdn.discordapp.test/photo.png";
  const fileUrl = "https://cdn.discordapp.test/notes.pdf";
  fake.downloadBytes[url] = bytesOf("discord-photo");
  fake.downloadBytes[fileUrl] = bytesOf("discord-pdf");
  fake.emitMessage({
    messageId: "m-photo",
    channelId: "ch-1",
    guildId: null,
    isThread: false,
    authorId: "u-1",
    authorIsBot: false,
    content: "Légende Discord",
    mentionedUserIds: [],
    createdTimestamp: 1,
    attachments: [{ name: "photo.png", mimeType: "image/png", size: 13, url }],
  });
  await tick();
  const photo = made.messages[0];
  expect(photo).toMatchObject({ bodyText: "Légende Discord" });
  expect(photo?.files?.[0]).toMatchObject({
    name: "photo.png",
    mimeType: "image/png",
    size: 13,
  });
  expect(fake.downloads).toEqual([]);
  expect(await downloaded(photo?.files?.[0])).toBe("discord-photo");
  expect(fake.downloads).toEqual([url]);

  fake.emitMessage({
    messageId: "m-file",
    channelId: "ch-1",
    guildId: null,
    isThread: false,
    authorId: "u-1",
    authorIsBot: false,
    content: "",
    mentionedUserIds: [],
    createdTimestamp: 2,
    attachments: [
      {
        name: "notes.pdf",
        mimeType: "application/pdf",
        size: 11,
        url: fileUrl,
      },
    ],
  });
  await tick();
  const document = made.messages[1];
  expect(document).toMatchObject({ bodyText: "" });
  expect(document?.files?.[0]).toMatchObject({
    name: "notes.pdf",
    mimeType: "application/pdf",
  });
  expect(fake.downloads).toEqual([url]);
  expect(await downloaded(document?.files?.[0])).toBe("discord-pdf");
  expect(fake.downloads).toEqual([url, fileUrl]);
});

test("slack: inbound files keep their caption and download lazily", async () => {
  const made = await createTestContext({
    network: "slack",
    secrets: { botToken: "xoxb-test", appToken: "xapp-test" },
  });
  const fake = fakeSlack("UBOT");
  const adapter = createSlackAdapter(made.context, {
    createPort: () => fake.port,
  });
  await adapter.start();
  const url = "https://files.slack.test/photo.png";
  const fileUrl = "https://files.slack.test/notes.pdf";
  fake.downloadBytes[url] = bytesOf("slack-photo");
  fake.downloadBytes[fileUrl] = bytesOf("slack-pdf");
  fake.emitEvent({
    kind: "message",
    channelId: "C1",
    channelType: "im",
    userId: "U1",
    text: "Légende Slack",
    ts: "111.1",
    files: [{ name: "photo.png", mimeType: "image/png", size: 11, url }],
  });
  await tick();
  const photo = made.messages[0];
  expect(photo).toMatchObject({ bodyText: "Légende Slack" });
  expect(photo?.files?.[0]).toMatchObject({
    name: "photo.png",
    mimeType: "image/png",
    size: 11,
  });
  expect(fake.downloads).toEqual([]);
  expect(await downloaded(photo?.files?.[0])).toBe("slack-photo");
  expect(fake.downloads).toEqual([url]);

  fake.emitEvent({
    kind: "message",
    channelId: "C1",
    channelType: "im",
    userId: "U1",
    text: "",
    ts: "222.2",
    subtype: "file_share",
    files: [
      { name: "notes.pdf", mimeType: "application/pdf", size: 9, url: fileUrl },
    ],
  });
  await tick();
  const document = made.messages[1];
  expect(document).toMatchObject({ bodyText: "" });
  expect(document?.files?.[0]).toMatchObject({
    name: "notes.pdf",
    mimeType: "application/pdf",
  });
  expect(fake.downloads).toEqual([url]);
  expect(await downloaded(document?.files?.[0])).toBe("slack-pdf");
  expect(fake.downloads).toEqual([url, fileUrl]);
});

test("baileys: inbound media keeps its caption and downloads lazily", async () => {
  const made = await createTestContext({
    network: "whatsapp",
    mode: "phone",
    config: { phoneNumber: "+33612345678" },
  });
  const fake = fakeBaileys({ registered: true });
  const adapter = createWhatsAppBaileysAdapter(made.context, {
    createPort: () => fake.port,
  });
  await adapter.start();
  fake.mediaBytes["m-photo"] = bytesOf("wa-photo");
  fake.mediaBytes["m-doc"] = bytesOf("wa-doc");
  fake.emitMessages([
    {
      key: {
        id: "m-photo",
        remoteJid: "33612345678@s.whatsapp.net",
        fromMe: false,
      },
      message: {
        imageMessage: {
          caption: "Légende WhatsApp",
          mimetype: "image/jpeg",
          fileLength: 9,
        },
      },
      pushName: "Léo",
    },
    {
      key: {
        id: "m-doc",
        remoteJid: "33612345678@s.whatsapp.net",
        fromMe: false,
      },
      message: {
        documentMessage: {
          fileName: "dossier.pdf",
          mimetype: "application/pdf",
          fileLength: 6,
        },
      },
    },
  ]);
  await tick();
  const photo = made.messages[0];
  expect(photo).toMatchObject({ bodyText: "Légende WhatsApp" });
  expect(photo?.files?.[0]).toMatchObject({
    name: "image-m-photo.jpg",
    mimeType: "image/jpeg",
    size: 9,
  });
  expect(fake.mediaDownloads).toEqual([]);
  expect(await downloaded(photo?.files?.[0])).toBe("wa-photo");
  expect(fake.mediaDownloads.map((raw) => raw.key?.id)).toEqual(["m-photo"]);

  const document = made.messages[1];
  expect(document).toMatchObject({ bodyText: "" });
  expect(document?.files?.[0]).toMatchObject({
    name: "dossier.pdf",
    mimeType: "application/pdf",
    size: 6,
  });
  expect(fake.mediaDownloads.map((raw) => raw.key?.id)).toEqual(["m-photo"]);
  expect(await downloaded(document?.files?.[0])).toBe("wa-doc");
  expect(fake.mediaDownloads.map((raw) => raw.key?.id)).toEqual([
    "m-photo",
    "m-doc",
  ]);
});
