import { afterEach, expect, test } from "vitest";
import type { GatewayInboundFile } from "../types.ts";
import { createMatrixAdapter } from "./matrix.ts";
import type { MatrixEncryptedFile } from "./matrix-file.ts";
import type { MatrixInboundUpdate } from "./matrix-port.ts";
import { cleanupTestContexts, createTestContext, tick } from "./testing.ts";
import { fakeMatrix } from "./testing-ports.ts";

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

const matrixOptions = {
  network: "matrix" as const,
  config: {
    homeserverUrl: "https://matrix.example.org",
    matrixUserId: "@felis:example.org",
  },
  secrets: { accessToken: "matrix-token" },
};

function matrixUpdate(
  overrides: Partial<MatrixInboundUpdate>,
): MatrixInboundUpdate {
  return {
    eventId: "$event",
    roomId: "!room:x",
    senderId: "@alice:example.org",
    body: "",
    ts: Date.now() + 1000,
    joinedMembers: 2,
    mentions: [],
    ...overrides,
  };
}

async function startMatrix() {
  const made = await createTestContext(matrixOptions);
  const fake = fakeMatrix("@felis:example.org");
  const adapter = createMatrixAdapter(made.context, {
    createPort: () => fake.port,
  });
  await adapter.start();
  return { made, fake };
}

test("matrix: inbound photo downloads through the port lazily", async () => {
  const { made, fake } = await startMatrix();
  const url = "mxc://example.org/abc";
  fake.downloadBytes[url] = bytesOf("matrix-photo");
  fake.emitMessage(
    matrixUpdate({
      eventId: "$photo",
      files: [{ name: "photo.png", mimeType: "image/png", size: 12, url }],
    }),
  );
  await tick();
  const photo = made.messages[0];
  expect(photo).toMatchObject({ bodyText: "" });
  expect(photo?.files?.[0]).toMatchObject({
    name: "photo.png",
    mimeType: "image/png",
    size: 12,
  });
  expect(fake.downloads).toEqual([]);
  expect(await downloaded(photo?.files?.[0])).toBe("matrix-photo");
  expect(fake.downloads).toEqual([{ url, encryptedFile: undefined }]);
});

test("matrix: encrypted files pass their key to the port", async () => {
  const { made, fake } = await startMatrix();
  const encryptedUrl = "mxc://example.org/def";
  fake.downloadBytes[encryptedUrl] = bytesOf("matrix-file");
  const encryptedFile: MatrixEncryptedFile = {
    url: encryptedUrl,
    key: {
      alg: "A256CTR",
      key_ops: ["encrypt", "decrypt"],
      kty: "oct",
      k: "a2V5",
      ext: true,
    },
    iv: "aXY=",
    hashes: { sha256: "aGFzaA" },
    v: "v2",
  };
  fake.emitMessage(
    matrixUpdate({
      eventId: "$file",
      body: "secret.pdf",
      files: [
        {
          name: "secret.pdf",
          mimeType: "application/pdf",
          url: encryptedUrl,
          encryptedFile,
        },
      ],
    }),
  );
  await tick();
  const document = made.messages[0];
  expect(document?.files?.[0]?.name).toBe("secret.pdf");
  expect(fake.downloads).toEqual([]);
  expect(await downloaded(document?.files?.[0])).toBe("matrix-file");
  expect(fake.downloads).toEqual([{ url: encryptedUrl, encryptedFile }]);
});
