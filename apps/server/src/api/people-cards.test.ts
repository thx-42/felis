// People's cards: lazy member cards, sourced facts, questions, visibility and
// names by audience (D-299).
import { personCardListSchema, personQuestionSchema, z } from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { personQuestion } from "../db/schema.ts";
import { nameFor } from "../people/card-names.ts";
import {
  detailOf,
  type PeopleBrowser,
  type PeopleServer,
  peopleScene,
  send,
} from "./people-testing.ts";

let server: PeopleServer;
afterEach(() => server?.cleanup());

async function listedOf(base: string, browser: PeopleBrowser = server.browser) {
  return personCardListSchema.parse(await (await browser.get(base)).json());
}

function cardOf(list: z.infer<typeof personCardListSchema>, memberId: string) {
  const found = list.cards.find((one) => one.memberId === memberId);
  if (!found) throw new Error("missing member card");
  return found;
}

test("member cards appear lazily; a member sees theirs, an admin all", async () => {
  const scene = await peopleScene();
  server = scene.server;
  const { base, humanId, leaBrowser, leaMemberId } = scene;
  const listed = await listedOf(base);
  expect(listed.circles.map((circle) => circle.name)).toEqual(["Autres"]);
  const teoCard = cardOf(listed, humanId);
  const leaCard = cardOf(listed, leaMemberId);
  expect(teoCard).toMatchObject({ kind: "member", name: "Teo" });
  expect(leaCard).toMatchObject({ kind: "member", name: "Léa" });
  const created = await send(server.browser, base, "POST", {
    kind: "person",
    name: "Plombier",
  });
  expect(created.status).toBe(201);
  const entity = z
    .object({ id: z.string(), name: z.string() })
    .parse(await created.json());
  expect(entity.name).toBe("Plombier");
  const theirs = await listedOf(base, leaBrowser);
  expect(theirs.cards.map((one) => one.id)).toEqual([leaCard.id]);
  expect((await leaBrowser.get(`${base}/${teoCard.id}`)).status).toBe(404);
  expect((await leaBrowser.get(`${base}/${entity.id}`)).status).toBe(404);
  expect((await detailOf(server, `${base}/${leaCard.id}`)).id).toBe(leaCard.id);
  expect((await detailOf(server, `${base}/${entity.id}`)).id).toBe(entity.id);
});

test("a member edits their own notes; circles and moves are admins only", async () => {
  const scene = await peopleScene();
  server = scene.server;
  const { base, leaBrowser, leaMemberId } = scene;
  const listed = await listedOf(base);
  const leaCard = cardOf(listed, leaMemberId);
  const circle = await send(server.browser, `${base}/circles`, "POST", {
    name: "Famille",
  });
  expect(circle.status).toBe(201);
  const famille = z.object({ id: z.string() }).parse(await circle.json());
  const denied = await send(leaBrowser, `${base}/${leaCard.id}`, "PATCH", {
    circleId: famille.id,
  });
  expect(denied.status).toBe(403);
  const otherCircle = await send(leaBrowser, `${base}/circles`, "POST", {
    name: "Amis",
  });
  expect(otherCircle.status).toBe(403);
  const moved = await send(server.browser, `${base}/${leaCard.id}`, "PATCH", {
    circleId: famille.id,
  });
  expect(moved.status).toBe(200);
  const note = await send(leaBrowser, `${base}/${leaCard.id}/notes`, "POST", {
    body: "Je préfère qu’on m’appelle Léa.",
  });
  expect(note.status).toBe(200);
  const detail = await detailOf(server, `${base}/${leaCard.id}`);
  expect(detail.circleId).toBe(famille.id);
  expect(detail.notes[0]).toMatchObject({
    body: "Je préfère qu’on m’appelle Léa.",
    authorMemberId: leaMemberId,
  });
});

test("a sure fact is written, a doubtful one asks; the first answer settles it", async () => {
  const scene = await peopleScene();
  server = scene.server;
  const { base, humanId, leaBrowser, leaMemberId } = scene;
  const listed = await listedOf(base);
  const leaCard = cardOf(listed, leaMemberId);
  const factsUrl = `${base}/${leaCard.id}/facts`;
  const sure = await send(server.browser, factsUrl, "POST", {
    key: "métier",
    value: "professeure",
    source: "Teo",
    confidence: 95,
  });
  expect(sure.status).toBe(200);
  expect(await sure.json()).toMatchObject({
    facts: [{ key: "métier", confirmed: true, addedByMemberId: humanId }],
  });
  const doubtful = await send(server.browser, factsUrl, "POST", {
    key: "adresse",
    value: "Lyon",
    source: "Teo",
    confidence: 70,
  });
  expect(doubtful.status).toBe(202);
  const { question } = z
    .object({ question: personQuestionSchema })
    .parse(await doubtful.json());
  expect(question).toMatchObject({ cardId: leaCard.id, answer: null });
  expect((await detailOf(server, `${base}/${leaCard.id}`)).facts).toHaveLength(
    1,
  );
  const row = server.db
    .select()
    .from(personQuestion)
    .where(eq(personQuestion.id, question.id))
    .get();
  expect(row?.recipientIds.slice().sort()).toEqual(
    [humanId, leaMemberId].sort(),
  );
  expect(question.question).toContain("adresse");
  const answerUrl = `${base}/questions/${question.id}/answer`;
  const first = await send(leaBrowser, answerUrl, "POST", { answer: "yes" });
  expect(first.status).toBe(200);
  const second = await send(server.browser, answerUrl, "POST", {
    answer: "no",
  });
  expect(second.status).toBe(409);
  const facts = (await detailOf(server, `${base}/${leaCard.id}`)).facts;
  expect(facts.find((one) => one.key === "adresse")).toMatchObject({
    value: "Lyon",
    confidence: 70,
    confirmed: true,
  });
});

test("conflicting facts from different sources are reported, with stored question confidence", async () => {
  const scene = await peopleScene();
  server = scene.server;
  const { base, ws, humanId, leaBrowser } = scene;
  const created = await send(server.browser, base, "POST", {
    kind: "person",
    name: "Durand Plomberie",
  });
  const card = z.object({ id: z.string() }).parse(await created.json());
  const factsUrl = `${base}/${card.id}/facts`;
  for (const [value, source] of [
    ["01 55 00 12 30", "Facture plombier.pdf"],
    ["01 99 00 03 04", "Facture chauffagiste.pdf"],
  ] as const) {
    const added = await send(server.browser, factsUrl, "POST", {
      key: "Téléphone",
      value,
      source,
      confidence: 95,
    });
    expect(added.status).toBe(200);
  }
  server.db
    .insert(personQuestion)
    .values({
      id: "q-link",
      workspaceId: ws,
      cardId: card.id,
      kind: "match",
      payload: {
        libraryKey: ws,
        path: "documents/devis.pdf",
        file: { name: "devis.pdf", addedBy: null },
        party: { name: "Durand Plomberie", kind: "company", data: [] },
        confidence: 72,
      },
      question: "Durand Plomberie est-elle liée au devis ?",
      recipientIds: [humanId],
      answer: null,
      answeredByMemberId: null,
      askedByMemberId: null,
      createdAt: new Date(),
      answeredAt: null,
    })
    .run();
  const detail = await detailOf(server, `${base}/${card.id}`);
  expect(detail.conflicts).toEqual([
    {
      key: "Téléphone",
      field: "phone",
      values: [
        { value: "01 55 00 12 30", source: "Facture plombier.pdf" },
        { value: "01 99 00 03 04", source: "Facture chauffagiste.pdf" },
      ],
    },
  ]);
  expect(detail.questions).toEqual([
    {
      id: "q-link",
      kind: "match",
      question: "Durand Plomberie est-elle liée au devis ?",
      confidence: 72,
    },
  ]);
  expect((await leaBrowser.get(`${base}/${card.id}`)).status).toBe(404);
});

test("nameFor answers by audience and falls back to the full name", async () => {
  const scene = await peopleScene();
  server = scene.server;
  const { base, humanId } = scene;
  const response = await send(server.browser, base, "POST", {
    kind: "person",
    name: "Martine Durand",
  });
  expect(response.status).toBe(201);
  const entity = z.object({ id: z.string() }).parse(await response.json());
  const set = await send(server.browser, `${base}/${entity.id}/names`, "PUT", {
    audience: `member:${humanId}`,
    value: "Maman",
  });
  expect(set.status).toBe(200);
  expect(
    nameFor(server.db, entity.id, { memberId: humanId, roleIds: [] }),
  ).toBe("Maman");
  expect(nameFor(server.db, entity.id, "external")).toBe("Martine Durand");
});
