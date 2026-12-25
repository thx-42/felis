import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname } from "node:path";
import { INLINE_FILE_PREFIX, safeAttachmentName } from "@felis/shared";
import { expect, test } from "vitest";
import { createImessageBridgeLoop } from "./imessage-bridge.ts";
import { decodeInlineFile, sendImessageFile } from "./imessage-files.ts";

test("keeps a plain file name for attachments written to disk", () => {
  expect(safeAttachmentName("../../facture.pdf")).toBe("facture.pdf");
  expect(safeAttachmentName("..")).toBe("attachment");
  expect(safeAttachmentName("a/b\\c:d?.txt")).toBe("c_d_.txt");
});

test("sends a file through osascript argv and removes its temp copy", async () => {
  const recipient = "+33600000000";
  const original = {
    name: "../../facture.pdf",
    mimeType: "application/pdf",
    bytes: Buffer.from("PDF content"),
  };
  const calls: { file: string; args: readonly string[] }[] = [];
  let writtenPath = "";
  let writtenBytes = Buffer.alloc(0);
  await sendImessageFile(recipient, original, async (file, args) => {
    calls.push({ file, args });
    writtenPath = args[4] ?? "";
    writtenBytes = await readFile(writtenPath);
    return {};
  });
  expect(calls[0]?.file).toBe("osascript");
  const args = calls[0]?.args ?? [];
  expect(args[0]).toBe("-e");
  expect(args[1]).toContain("POSIX file");
  expect(args[2]).toBe("--");
  expect(args[3]).toBe(recipient);
  expect(args[1]).not.toContain(recipient);
  expect(args[1]).not.toContain(writtenPath);
  expect(basename(writtenPath)).toBe("facture.pdf");
  expect(dirname(writtenPath).startsWith(tmpdir())).toBe(true);
  expect(writtenBytes).toEqual(original.bytes);
  expect(existsSync(dirname(writtenPath))).toBe(false);
});

test("removes the temp file when Messages fails", async () => {
  let tempDir = "";
  await expect(
    sendImessageFile(
      "+33600000000",
      { name: "photo.png", mimeType: "image/png", bytes: Buffer.from("PNG") },
      async (_file, args) => {
        tempDir = dirname(args[4] ?? "");
        throw new Error("osascript failed");
      },
    ),
  ).rejects.toThrow("osascript failed");
  expect(tempDir).not.toBe("");
  expect(existsSync(tempDir)).toBe(false);
});

test("decodes inline outbox files and refuses malformed payloads", () => {
  expect(decodeInlineFile({ url: "https://felis.test/a" })).toBeUndefined();
  const bytes = Buffer.from("hello");
  expect(
    decodeInlineFile({
      url: `${INLINE_FILE_PREFIX}${bytes.toString("base64")}`,
      name: "../a.txt",
      mimeType: "text/plain",
    }),
  ).toEqual({ name: "a.txt", mimeType: "text/plain", bytes });
  expect(() =>
    decodeInlineFile({ url: `${INLINE_FILE_PREFIX}not-base64` }),
  ).toThrow("invalid inline attachment");
});

test("sends inline outbox files alone or with their text and acks them", async () => {
  const requests: { url: string; method: string; body: unknown }[] = [];
  const texts: [string, string][] = [];
  const files: { recipient: string; name: string; bytes: Buffer }[] = [];
  const encoded = Buffer.from("PDF").toString("base64");
  const outbox = [
    {
      id: "o-file",
      externalChatId: "+33600000000",
      bodyText: "",
      attachments: [
        {
          url: `${INLINE_FILE_PREFIX}${encoded}`,
          name: "../doc.pdf",
          mimeType: "application/pdf",
        },
      ],
      createdAt: 1,
    },
    {
      id: "o-both",
      externalChatId: "+33600000000",
      bodyText: "Voici",
      attachments: [{ url: `${INLINE_FILE_PREFIX}${encoded}`, name: "b" }],
      createdAt: 2,
    },
  ];
  const loop = createImessageBridgeLoop({
    origin: "https://felis.test",
    connectionId: "conn-1",
    machineToken: "tok-123",
    dbPath: "unused.db",
    readRows: async () => [],
    send: async (recipient, text) => {
      texts.push([recipient, text]);
    },
    sendFile: async (recipient, file) => {
      files.push({ recipient, name: file.name, bytes: file.bytes });
    },
    fetch: async (input, init) => {
      const url = String(input);
      requests.push({
        url,
        method: init?.method ?? "GET",
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      return url.endsWith("/outbox")
        ? Response.json(outbox)
        : Response.json({ ok: true });
    },
  });
  await loop.tick();
  expect(texts).toEqual([["+33600000000", "Voici"]]);
  expect(files).toEqual([
    { recipient: "+33600000000", name: "doc.pdf", bytes: Buffer.from("PDF") },
    { recipient: "+33600000000", name: "b", bytes: Buffer.from("PDF") },
  ]);
  expect(requests.map((request) => request.method)).toEqual([
    "GET",
    "POST",
    "POST",
  ]);
  expect(requests[1]?.body).toEqual({ id: "o-file", status: "sent" });
  expect(requests[2]?.body).toEqual({ id: "o-both", status: "sent" });
});

test("retries a failed ack without resending and keeps following items moving", async () => {
  const sent: string[] = [];
  const acks: string[] = [];
  let pending = ["o-ack", "o-bad", "o-ok"].map((id, index) => ({
    id,
    externalChatId: `+3360000000${index + 1}`,
    bodyText: ["Un", "Deux", "Trois"][index] ?? "",
    attachments: [],
    createdAt: index,
  }));
  let failAck = true;
  const loop = createImessageBridgeLoop({
    origin: "https://felis.test",
    connectionId: "conn-1",
    machineToken: "tok-123",
    dbPath: "unused.db",
    readRows: async () => [],
    send: async (_recipient, text) => {
      sent.push(text);
      if (text === "Deux") throw new Error("blocked");
    },
    fetch: async (input, init) => {
      if (String(input).endsWith("/outbox")) return Response.json(pending);
      const ack = JSON.parse(String(init?.body)) as { id: string };
      if (ack.id === "o-ack" && failAck) {
        failAck = false;
        return new Response(null, { status: 500 });
      }
      acks.push(ack.id);
      pending = pending.filter((one) => one.id !== ack.id);
      return new Response("{}", { status: 200 });
    },
  });
  await loop.tick();
  await loop.tick();
  expect(sent).toEqual(["Un", "Deux", "Trois"]);
  expect(acks).toEqual(["o-bad", "o-ok", "o-ack"]);
  expect(pending).toEqual([]);
});
