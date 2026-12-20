// Merging people's cards: everything follows, the old name stays as an alias,
// and two members' cards are never merged (D-299).
import { personCardDetailSchema, personCardListSchema, z } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { activityEntry } from "../db/schema.ts";
import {
  detailOf,
  type PeopleServer,
  peopleScene,
  send,
} from "./people-testing.ts";

let server: PeopleServer;
afterEach(() => server?.cleanup());

async function entity(base: string, name: string) {
  const response = await send(server.browser, base, "POST", {
    kind: "company",
    name,
  });
  expect(response.status).toBe(201);
  return z.object({ id: z.string() }).parse(await response.json());
}

async function withContent(base: string, humanId: string, id: string) {
  const fact = await send(server.browser, `${base}/${id}/facts`, "POST", {
    key: "téléphone",
    value: "01 02 03 04 05",
    source: "Facture",
    confidence: 95,
  });
  expect(fact.status).toBe(200);
  const note = await send(server.browser, `${base}/${id}/notes`, "POST", {
    body: "Gère la location du studio.",
  });
  expect(note.status).toBe(200);
  const name = await send(server.browser, `${base}/${id}/names`, "PUT", {
    audience: `member:${humanId}`,
    value: "Mon agence",
  });
  expect(name.status).toBe(200);
}

async function merge(from: string, into: string, base: string) {
  const response = await send(server.browser, `${base}/${from}/merge`, "POST", {
    into,
  });
  expect(response.status).toBe(200);
  return personCardDetailSchema.parse(await response.json());
}

test("merging moves facts, notes, names and aliases and logs once", async () => {
  const scene = await peopleScene();
  server = scene.server;
  const { base, ws, humanId } = scene;
  const from = await entity(base, "Agence Immo");
  const into = await entity(base, "Cabinet");
  const aliasSource = await entity(base, "Agence");
  await withContent(base, humanId, from.id);
  await merge(aliasSource.id, from.id, base);
  const result = await merge(from.id, into.id, base);
  expect(result.id).toBe(into.id);
  expect(result.facts.map((one) => one.key)).toContain("téléphone");
  expect(result.notes.map((one) => one.body)).toContain(
    "Gère la location du studio.",
  );
  expect(result.names).toContainEqual({
    audience: `member:${humanId}`,
    value: "Mon agence",
  });
  expect(result.aliases).toEqual(
    expect.arrayContaining([
      { name: "Agence Immo", confirmed: true },
      { name: "Agence", confirmed: true },
    ]),
  );
  expect((await server.browser.get(`${base}/${from.id}`)).status).toBe(404);
  const lines = server.db
    .select()
    .from(activityEntry)
    .where(
      and(
        eq(activityEntry.workspaceId, ws),
        eq(activityEntry.kind, "people"),
        eq(activityEntry.summaryKey, "cardMerged"),
      ),
    )
    .all();
  expect(lines).toHaveLength(2);
  expect(
    lines.find((line) => line.objectId === into.id)?.summaryParams,
  ).toEqual({ from: "Agence Immo", name: "Cabinet" });
});

test("merge refuses members and non-admins; a member card is never deleted", async () => {
  const scene = await peopleScene();
  server = scene.server;
  const { base, humanId, leaBrowser, leaMemberId } = scene;
  const list = personCardListSchema.parse(
    await (await server.browser.get(base)).json(),
  );
  const teoCard = list.cards.find((one) => one.memberId === humanId);
  const leaCard = list.cards.find((one) => one.memberId === leaMemberId);
  if (!teoCard || !leaCard) throw new Error("missing member cards");
  const refused = await send(
    server.browser,
    `${base}/${teoCard.id}/merge`,
    "POST",
    { into: leaCard.id },
  );
  expect(refused.status).toBe(400);
  expect(await refused.json()).toMatchObject({ code: "INVALID_REQUEST" });
  const leaEntityRes = await send(leaBrowser, base, "POST", {
    kind: "company",
    name: "Boulangerie",
  });
  const leaEntity = z
    .object({ id: z.string() })
    .parse(await leaEntityRes.json());
  const notAdmin = await send(
    leaBrowser,
    `${base}/${leaEntity.id}/merge`,
    "POST",
    { into: leaCard.id },
  );
  expect(notAdmin.status).toBe(403);
  expect(
    (await send(server.browser, `${base}/${leaCard.id}`, "DELETE")).status,
  ).toBe(403);
  const doomed = await entity(base, "À supprimer");
  expect(
    (await send(server.browser, `${base}/${doomed.id}`, "DELETE")).status,
  ).toBe(204);
  expect((await server.browser.get(`${base}/${doomed.id}`)).status).toBe(404);
});

test("a member card keeps its own card after an entity merge", async () => {
  const scene = await peopleScene();
  server = scene.server;
  const { base, leaMemberId } = scene;
  const list = personCardListSchema.parse(
    await (await server.browser.get(base)).json(),
  );
  const leaCard = list.cards.find((one) => one.memberId === leaMemberId);
  if (!leaCard) throw new Error("missing card");
  const entityCard = await entity(base, "Léa Durand");
  const merged = await merge(leaCard.id, entityCard.id, base);
  expect(merged).toMatchObject({ memberId: leaMemberId, kind: "member" });
  expect(merged.aliases).toContainEqual({ name: "Léa", confirmed: true });
  expect((await detailOf(server, `${base}/${entityCard.id}`)).id).toBe(
    entityCard.id,
  );
});

test("merge never hands a member's card to another member", async () => {
  const scene = await peopleScene();
  server = scene.server;
  const { base, humanId, leaBrowser } = scene;
  const created = await send(leaBrowser, base, "POST", {
    kind: "company",
    name: "Garage de Léa",
  });
  const leaEntity = z.object({ id: z.string() }).parse(await created.json());
  const list = personCardListSchema.parse(
    await (await server.browser.get(base)).json(),
  );
  const teoCard = list.cards.find((one) => one.memberId === humanId);
  if (!teoCard) throw new Error("missing card");
  const refused = await send(
    server.browser,
    `${base}/${leaEntity.id}/merge`,
    "POST",
    { into: teoCard.id },
  );
  expect(refused.status).toBe(400);
  expect((await detailOf(server, `${base}/${leaEntity.id}`)).id).toBe(
    leaEntity.id,
  );
});

test("an open question follows the merged card", async () => {
  const scene = await peopleScene();
  server = scene.server;
  const { base } = scene;
  const from = await entity(base, "Plombier");
  const into = await entity(base, "Plomberie Martin");
  const asked = await send(server.browser, `${base}/${from.id}/facts`, "POST", {
    key: "adresse",
    value: "Lyon",
    source: "Facture",
    confidence: 60,
  });
  expect(asked.status).toBe(202);
  await merge(from.id, into.id, base);
  const open = z
    .array(z.object({ cardId: z.string().nullable() }))
    .parse(await (await server.browser.get(`${base}/questions`)).json());
  expect(open).toEqual([expect.objectContaining({ cardId: into.id })]);
});
