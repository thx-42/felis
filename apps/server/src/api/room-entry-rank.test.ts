// Whoever manages a room does not shut out someone whose role is above theirs (D-244).
import { createdRoomSchema, roomSettingsSchema } from "@felis/shared";
import { and, eq, isNotNull } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { channel, member, user } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { createRole } from "../roles/role-store.ts";
import { sequenceModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

test("closing a room must keep those above who were in it", async () => {
  server = await createSignedInApp({
    modelFactory: () => sequenceModel([{ text: "Salut." }]).model,
  });
  const { db } = server;
  const { ws, humanId } = await workspaceWithMoka(server);
  const moka =
    db
      .select({ id: member.id })
      .from(member)
      .where(and(eq(member.workspaceId, ws), isNotNull(member.agentId)))
      .get()?.id ?? "";
  const room = createdRoomSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${ws}/rooms`, {
        name: "agora",
        categoryId: null,
        principalAgentMemberId: moka,
      })
    ).json(),
  );
  await server.signInSecondAccount();
  const userId =
    db.select().from(user).where(eq(user.handle, "lea")).get()?.id ?? "";
  db.insert(member)
    .values({ id: "lea-seat", workspaceId: ws, userId, role: "member" })
    .run();
  createRole(
    { db, workspaceId: ws, memberId: humanId },
    { name: "Direction", color: "red", memberIds: ["lea-seat"] },
  );
  const settings = `/api/rooms/${room.id}/settings`;
  const now = roomSettingsSchema.parse(
    await (await server.browser.get(settings)).json(),
  );
  const mine = { kind: "member", write: true, upload: true, manage: true };
  const save = (memberIds: string[]) =>
    server.browser.get(settings, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...now,
        entry: { memberIds, roleIds: [] },
        grants: [{ ...mine, id: humanId }],
      }),
    });
  expect((await save([humanId, moka, "lea-seat"])).status).toBeLessThan(300);
  // From here the first human only manages this room.
  db.update(member).set({ role: "member" }).where(eq(member.id, humanId)).run();
  expect((await save([humanId, moka])).status).toBe(403);
  const { restricted } =
    db.select().from(channel).where(eq(channel.id, room.id)).get() ?? {};
  expect(restricted).toBe(true);
  expect((await save([humanId, moka, "lea-seat"])).status).toBeLessThan(300);
});
