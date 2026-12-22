// Files sent from a messaging app reach the conversation like files sent in
// felis; a photo alone is a message too (D-359).
import {
  gatewayConnectionSchema,
  personCodeSchema,
  uploadMaxBytes,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { message, upload } from "../db/schema.ts";
import type { GatewayService } from "../gateway/types.ts";
import {
  createGatewayApp,
  type TestServer,
  workspaceWithAgent,
} from "./gateway-testing.ts";

let server: TestServer;
let gateway: GatewayService;
afterEach(() => server?.cleanup());

const bytes = (text: string) => new TextEncoder().encode(text);

/** Josette, linked to a Telegram connection whose messages are recorded. */
async function linkedJosette() {
  const built = await createGatewayApp();
  server = built.server;
  gateway = built.gateway;
  const { ws, agentMemberId } = await workspaceWithAgent(server);
  const telegram = gatewayConnectionSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${ws}/gateway/connections`, {
        network: "telegram",
        name: "telegram",
        agentMemberId,
        config: { botUsername: "felis_bot" },
        secrets: { botToken: "123:secret" },
      })
    ).json(),
  );
  const added = personCodeSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${ws}/people`, {
        name: "Josette",
        roleId: null,
      })
    ).json(),
  );
  const base = {
    externalChatId: "chat-jo",
    externalUserId: "tg-jo",
    externalLabel: "Josette",
  };
  await gateway.handleInbound(telegram.id, {
    ...base,
    externalMessageId: "m1",
    bodyText: added.code,
  });
  const sent = built.fakes.get(telegram.id)?.sent ?? [];
  return { telegram, added, base, sent };
}

test("a file alone becomes a message with its upload; a too large one is left out", async () => {
  const { telegram, added, base, sent } = await linkedJosette();
  let fetched = 0;
  await gateway.handleInbound(telegram.id, {
    ...base,
    externalMessageId: "m2",
    bodyText: "",
    files: [
      {
        name: "courrier.txt",
        mimeType: "text/plain",
        download: async () => {
          fetched += 1;
          return bytes("Courrier de la CAF");
        },
      },
      {
        name: "film.mp4",
        size: uploadMaxBytes + 1,
        download: async () => {
          fetched += 1;
          return bytes("never");
        },
      },
    ],
  });
  expect(fetched).toBe(1);
  const said = server.db
    .select()
    .from(message)
    .where(eq(message.authorMemberId, added.memberId))
    .all();
  expect(said).toHaveLength(1);
  const kept = server.db
    .select()
    .from(upload)
    .where(eq(upload.memberId, added.memberId))
    .all();
  expect(kept.map((row) => row.name)).toEqual(["courrier.txt"]);
  expect(said[0]?.mentions).toMatchObject({ files: [kept[0]?.id] });
  expect(sent.at(-1)?.bodyText).toContain("film.mp4");
});

test("a file that cannot be fetched, alone in its message, gets an answer", async () => {
  const { telegram, base, sent } = await linkedJosette();
  await gateway.handleInbound(telegram.id, {
    ...base,
    externalMessageId: "m2",
    bodyText: "",
    files: [
      {
        name: "photo.jpg",
        download: async () => {
          throw new Error("expired");
        },
      },
    ],
  });
  expect(sent.at(-1)?.bodyText).toContain("photo.jpg");
});
