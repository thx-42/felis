// Connecting a card to the agents: the code a person sends from a messaging
// app, straight from their card.
import { personCodeSchema, z } from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { member } from "../db/schema.ts";
import {
  detailOf,
  type PeopleServer,
  peopleScene,
  send,
} from "./people-testing.ts";

let server: PeopleServer;
afterEach(() => server?.cleanup());

const idSchema = z.object({ id: z.string() });

test("a person's card makes them a member with a code; a second click gives a new code", async () => {
  const scene = await peopleScene();
  server = scene.server;
  const { base, ws } = scene;
  const created = await send(server.browser, base, "POST", {
    kind: "person",
    name: "Paul Girard",
  });
  const { id } = idSchema.parse(await created.json());
  const connect = `/api/workspaces/${ws}/people-cards/${id}/connect`;
  const first = await send(server.browser, connect, "POST", { roleId: null });
  expect(first.status).toBe(200);
  const code = personCodeSchema.parse(await first.json());
  expect(code.code).toMatch(/^[A-Z]{3}-[A-Z0-9]{4}$/);
  const person = server.db
    .select()
    .from(member)
    .where(eq(member.id, code.memberId))
    .get();
  expect(person).toMatchObject({ displayName: "Paul Girard", userId: null });
  expect(await detailOf(server, `${base}/${id}`)).toMatchObject({
    kind: "member",
    memberId: code.memberId,
  });
  const again = await send(server.browser, connect, "POST", { roleId: null });
  const second = personCodeSchema.parse(await again.json());
  expect(second.memberId).toBe(code.memberId);
  expect(second.code).not.toBe(code.code);
});

test("a member's private card, a company, an account holder or a non-admin get no code", async () => {
  const scene = await peopleScene();
  server = scene.server;
  const { base, ws, leaBrowser, leaMemberId } = scene;
  const connect = (cardId: string) =>
    `/api/workspaces/${ws}/people-cards/${cardId}/connect`;
  const leas = await send(leaBrowser, base, "POST", {
    kind: "person",
    name: "Le plombier de Léa",
  });
  const leaCard = idSchema.parse(await leas.json());
  const company = idSchema.parse(
    await (
      await send(server.browser, base, "POST", { kind: "company", name: "CAF" })
    ).json(),
  );
  const list = z
    .object({
      cards: z.array(
        z.object({ id: z.string(), memberId: z.string().nullable() }),
      ),
    })
    .parse(await (await server.browser.get(base)).json());
  const leaOwn = list.cards.find((one) => one.memberId === leaMemberId);
  for (const cardId of [leaCard.id, company.id, leaOwn?.id ?? ""]) {
    const refused = await send(server.browser, connect(cardId), "POST", {
      roleId: null,
    });
    expect(refused.status).toBe(400);
  }
  const notAdmin = await send(leaBrowser, connect(leaCard.id), "POST", {
    roleId: null,
  });
  expect(notAdmin.status).toBe(403);
});
