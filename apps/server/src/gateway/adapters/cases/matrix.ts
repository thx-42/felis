import { expect } from "vitest";
import { createMatrixAdapter } from "../matrix.ts";
import type { MatrixInboundUpdate } from "../matrix-port.ts";
import { createTestContext, tick } from "../testing.ts";
import { fakeMatrix } from "../testing-ports.ts";

function event(overrides: Partial<MatrixInboundUpdate>): MatrixInboundUpdate {
  return {
    eventId: "$event",
    roomId: "!room:x",
    senderId: "@alice:example.org",
    senderLabel: "Alice",
    body: "hello",
    ts: Date.now(),
    joinedMembers: 2,
    mentions: [],
    ...overrides,
  };
}

export async function matrixFilterCase(): Promise<void> {
  const made = await createTestContext({
    network: "matrix",
    config: {
      homeserverUrl: "https://matrix.example.org",
      matrixUserId: "@felis:example.org",
    },
    secrets: { accessToken: "matrix-token" },
  });
  const fake = fakeMatrix("@felis:example.org");
  const adapter = createMatrixAdapter(made.context, {
    createPort: (input) => {
      expect(input).toMatchObject({
        homeserverUrl: "https://matrix.example.org",
        matrixUserId: "@felis:example.org",
        e2ee: false,
        accessToken: "matrix-token",
      });
      return fake.port;
    },
  });
  await adapter.start();
  expect(fake.started).toBe(true);
  const now = Date.now();
  fake.emitMessage(event({ eventId: "$old", body: "old", ts: 1 }));
  fake.emitMessage(
    event({
      eventId: "$self",
      senderId: "@felis:example.org",
      body: "self",
      ts: now,
    }),
  );
  fake.emitMessage(
    event({
      eventId: "$evt",
      roomTitle: "Maison",
      body: "salut @felis:example.org",
      ts: now,
      joinedMembers: 3,
      threadId: "$thread",
    }),
  );
  fake.emitMessage(
    event({ eventId: "$dm", roomId: "!dm:x", body: "coucou", ts: now }),
  );
  await tick();
  expect(made.messages.map((one) => one.externalMessageId)).toEqual([
    "$evt",
    "$dm",
  ]);
  expect(made.messages[0]).toMatchObject({
    externalChatId: "!room:x",
    externalThreadId: "$thread",
    externalChatTitle: "Maison",
    externalUserId: "@alice:example.org",
    externalLabel: "Alice",
    isGroup: true,
    mentionedBot: true,
    sentAt: now,
  });
  expect(made.messages[1]).toMatchObject({
    isGroup: false,
    mentionedBot: true,
  });
  expect(made.messages[1]?.externalThreadId).toBeUndefined();
}

export async function matrixThreadSendCase(): Promise<void> {
  const made = await createTestContext({
    network: "matrix",
    config: {
      homeserverUrl: "https://matrix.example.org",
      matrixUserId: "@felis:example.org",
    },
    secrets: { accessToken: "matrix-token" },
  });
  const fake = fakeMatrix("@felis:example.org");
  const adapter = createMatrixAdapter(made.context, {
    createPort: () => fake.port,
  });
  await adapter.start();
  await adapter.send({
    externalChatId: "!room:x",
    externalThreadId: "$thread",
    bodyText: "réponse",
  });
  await adapter.sendTyping?.({ externalChatId: "!room:x" });
  expect(fake.sent).toEqual([
    { roomId: "!room:x", body: "réponse", threadId: "$thread" },
  ]);
  expect(fake.typing).toEqual(["!room:x"]);
  await adapter.stop();
  expect(fake.stopped).toBe(true);
}

export async function matrixFileCase(): Promise<void> {
  const made = await createTestContext({
    network: "matrix",
    config: {
      homeserverUrl: "https://matrix.example.org",
      matrixUserId: "@felis:example.org",
    },
    secrets: { accessToken: "matrix-token" },
  });
  const fake = fakeMatrix("@felis:example.org");
  const adapter = createMatrixAdapter(made.context, {
    createPort: () => fake.port,
  });
  await adapter.start();
  if (!adapter.sendFile) throw new Error("matrix adapter cannot send files");
  const image = {
    name: "photo.png",
    mimeType: "image/png",
    bytes: Buffer.from("png-bytes"),
  };
  await adapter.sendFile(
    { externalChatId: "!room:x", externalThreadId: "$thread" },
    image,
  );
  const document = {
    name: "report.pdf",
    mimeType: "application/pdf",
    bytes: Buffer.from("pdf-bytes"),
  };
  await adapter.sendFile({ externalChatId: "!room:x" }, document);
  expect(fake.files).toEqual([
    { roomId: "!room:x", file: image, kind: "image", threadId: "$thread" },
    { roomId: "!room:x", file: document, kind: "file", threadId: undefined },
  ]);
}
