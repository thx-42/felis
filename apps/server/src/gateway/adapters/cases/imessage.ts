import { expect } from "vitest";
import { gatewayOutbox } from "../../../db/schema.ts";
import { createImessageAdapter } from "../imessage.ts";
import { createTestContext } from "../testing.ts";

export async function imessageCase(): Promise<void> {
  const made = await createTestContext({
    network: "imessage",
    config: { machineId: "mac-1" },
  });
  const adapter = createImessageAdapter(made.context, made.db);
  expect(adapter.supportsButtons).toBe(false);
  await adapter.start();
  await adapter.stop();
  await adapter.send({
    externalChatId: "chat-1",
    bodyText: "Bonjour",
    attachments: [{ url: "https://felis.test/a", name: "a" }],
  });
  await adapter.sendFile?.(
    { externalChatId: "chat-1" },
    {
      name: "../../photo.png",
      mimeType: "image/png",
      bytes: Buffer.from("PNG"),
    },
  );
  const rows = made.db.select().from(gatewayOutbox).all();
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({
    connectionId: made.context.connection.id,
    externalChatId: "chat-1",
    bodyText: "Bonjour",
    status: "pending",
    attachmentsJson: [{ url: "https://felis.test/a", name: "a" }],
  });
  expect(rows[1]).toMatchObject({
    connectionId: made.context.connection.id,
    externalChatId: "chat-1",
    bodyText: "",
    status: "pending",
    attachmentsJson: [
      {
        url: `data:application/octet-stream;base64,${Buffer.from("PNG").toString("base64")}`,
        name: "photo.png",
        mimeType: "image/png",
      },
    ],
  });
  expect(rows[0]?.createdAt).toBeInstanceOf(Date);
  expect(rows[1]?.createdAt).toBeInstanceOf(Date);
}
