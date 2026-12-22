import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { WASocket } from "@whiskeysockets/baileys";
import { expect } from "vitest";
import { createTestContext, tick } from "../testing.ts";
import { fakeBaileys } from "../testing-ports.ts";
import { createWhatsAppBaileysAdapter } from "../whatsapp-baileys.ts";
import {
  type BaileysSocketLike,
  createBaileysPort,
  wrapSocket,
} from "../whatsapp-baileys-port.ts";

export async function baileysPhonePairingCase(): Promise<void> {
  const made = await createTestContext({
    network: "whatsapp",
    mode: "phone",
    config: { phoneNumber: "+33 6 12 34 56 78" },
  });
  const fake = fakeBaileys({ registered: false, pairingCode: "ABCD-1234" });
  const authDirs: string[] = [];
  const adapter = createWhatsAppBaileysAdapter(made.context, {
    createPort: (options) => {
      authDirs.push(options.authDir);
      return fake.port;
    },
  });
  const before = Date.now();
  await adapter.start();
  const after = Date.now();
  expect(authDirs).toEqual([
    join(
      made.context.dataDir,
      "gateway",
      "whatsapp",
      made.context.connection.id,
    ),
  ]);
  expect(fake.pairingRequests).toEqual(["33612345678"]);
  const auth = made.auths[0];
  expect(auth).toMatchObject({
    phase: "pairing_code",
    pairingCode: "ABCD-1234",
  });
  expect(auth?.expiresAt).toBeGreaterThanOrEqual(before + 180_000);
  expect(auth?.expiresAt).toBeLessThanOrEqual(after + 180_000);
}

export async function baileysQrCase(): Promise<void> {
  const made = await createTestContext({
    network: "whatsapp",
    mode: "qr",
  });
  const fake = fakeBaileys({ registered: false });
  const adapter = createWhatsAppBaileysAdapter(made.context, {
    createPort: () => fake.port,
  });
  const before = Date.now();
  await adapter.start();
  fake.emitConnection({ qr: "qr-payload" });
  const qr = made.auths[0];
  expect(qr).toMatchObject({ phase: "qr", qr: "qr-payload" });
  expect(qr?.expiresAt).toBeGreaterThanOrEqual(before + 60_000);
  expect(qr?.expiresAt).toBeLessThanOrEqual(Date.now() + 60_000);
  fake.emitConnection({ connection: "open" });
  expect(made.auths[1]).toEqual({ phase: "connected" });
}

export async function baileysMessagesCase(): Promise<void> {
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
  expect(fake.pairingRequests).toEqual([]);
  fake.emitMessages([
    {
      key: {
        id: "m-1",
        remoteJid: "33612345678@s.whatsapp.net",
        fromMe: false,
      },
      message: { conversation: "Bonjour" },
      pushName: "Léo",
      messageTimestamp: 1700000000,
    },
    {
      key: {
        id: "m-2",
        remoteJid: "120363@g.us",
        fromMe: false,
        participant: "33600000000@s.whatsapp.net",
      },
      message: { extendedTextMessage: { text: "Salut groupe" } },
      pushName: "Léa",
    },
    {
      key: {
        id: "m-3",
        remoteJid: "33612345678@s.whatsapp.net",
        fromMe: true,
      },
      message: { conversation: "moi" },
    },
  ]);
  await tick();
  expect(made.messages).toHaveLength(2);
  expect(made.messages[0]).toMatchObject({
    externalMessageId: "m-1",
    externalChatId: "33612345678@s.whatsapp.net",
    externalUserId: "33612345678@s.whatsapp.net",
    externalLabel: "Léo",
    bodyText: "Bonjour",
    isGroup: false,
    mentionedBot: true,
    sentAt: 1_700_000_000_000,
  });
  expect(made.messages[1]).toMatchObject({
    externalMessageId: "m-2",
    externalChatId: "120363@g.us",
    externalUserId: "33600000000@s.whatsapp.net",
    externalLabel: "Léa",
    bodyText: "Salut groupe",
    isGroup: true,
    mentionedBot: false,
  });
  await adapter.send({
    externalChatId: "33612345678@s.whatsapp.net",
    bodyText: "Réponse",
  });
  await adapter.sendTyping?.({
    externalChatId: "33612345678@s.whatsapp.net",
  });
  expect(fake.sent).toEqual([
    { jid: "33612345678@s.whatsapp.net", text: "Réponse" },
  ]);
  expect(fake.typing).toEqual(["33612345678@s.whatsapp.net"]);
  await adapter.stop();
  expect(fake.stopped).toBe(true);
}

export async function baileysWrappedCase(): Promise<void> {
  const made = await createTestContext({ network: "whatsapp", mode: "qr" });
  const fake = fakeBaileys({ registered: true });
  const adapter = createWhatsAppBaileysAdapter(made.context, {
    createPort: () => ({
      ...fake.port,
      getBotJid: () => "336:4@s.whatsapp.net",
    }),
  });
  await adapter.start();
  const jid = "33612345678@s.whatsapp.net";
  fake.emitMessages([
    {
      key: { id: "w-1", remoteJid: jid },
      message: {
        documentWithCaptionMessage: {
          message: {
            documentMessage: { caption: "Ma facture", fileName: "f.pdf" },
          },
        },
      },
    },
    {
      key: { id: "w-2", remoteJid: jid },
      message: { ephemeralMessage: { message: { conversation: "Coucou" } } },
    },
    {
      key: { id: "w-3", remoteJid: "120363@g.us", participant: jid },
      message: {
        imageMessage: {
          caption: "@felis regarde",
          contextInfo: { mentionedJid: ["336@s.whatsapp.net"] },
        },
      },
    },
  ]);
  await tick();
  expect(made.messages).toMatchObject([
    { bodyText: "Ma facture", files: [{ name: "f.pdf" }] },
    { bodyText: "Coucou" },
    { bodyText: "@felis regarde", isGroup: true, mentionedBot: true },
  ]);
  await adapter.stop();
}

export async function baileysFileCase(): Promise<void> {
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
  const file = {
    name: "../rapport.pdf",
    mimeType: "application/pdf",
    bytes: Buffer.from("PDF"),
  };
  const target = { externalChatId: "33612345678@s.whatsapp.net" };
  await adapter.sendFile?.(target, file);
  expect(fake.sentFiles).toEqual([
    { jid: target.externalChatId, file: { ...file, name: "rapport.pdf" } },
  ]);
  await adapter.stop();
  await expect(adapter.sendFile?.(target, file)).rejects.toMatchObject({
    code: "GATEWAY_NOT_STARTED",
  });
}

export async function baileysBrowserCase(): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "felis-baileys-"));
  try {
    let captured: string[] | undefined;
    const socket: BaileysSocketLike = {
      onConnectionUpdate() {},
      onCredsUpdate() {},
      onMessagesUpsert() {},
      async requestPairingCode() {
        return "CODE";
      },
      async sendMessage() {},
      async sendFile() {},
      async sendPresenceUpdate() {},
      async end() {},
    };
    const port = await createBaileysPort({
      authDir: join(directory, "auth"),
      makeSocket: (config) => {
        captured = [...config.browser];
        return socket;
      },
    });
    expect(captured).toEqual(["felis", "Gateway", "1.0"]);
    expect(port.registered).toBe(false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export async function baileysDocumentCase(): Promise<void> {
  const sent: unknown[] = [];
  const socket = {
    user: { id: "bot@s.whatsapp.net" },
    ev: { on() {} },
    async requestPairingCode() {
      return "CODE";
    },
    async sendMessage(jid: string, content: unknown) {
      sent.push({ jid, content });
    },
    async sendPresenceUpdate() {},
    async end() {},
  };
  const wrapped = wrapSocket(socket as unknown as WASocket);
  const file = {
    name: "rapport.pdf",
    mimeType: "application/pdf",
    bytes: Buffer.from("PDF"),
  };
  await wrapped.sendFile("33612345678@s.whatsapp.net", file);
  expect(sent).toEqual([
    {
      jid: "33612345678@s.whatsapp.net",
      content: {
        document: file.bytes,
        mimetype: file.mimeType,
        fileName: file.name,
      },
    },
  ]);
}
