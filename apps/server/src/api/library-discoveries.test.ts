import { discoveriesSchema, knowledgeSchema } from "@felis/shared";
import { expect, test } from "vitest";
import { idle } from "../documents/reading-queue.ts";
import { send } from "./people-testing.ts";
import {
  allCards,
  invoice,
  party,
  readerScene,
} from "./testing-people-docs.ts";

test("lists only visible relation questions, deadlines and conflicting phones in order", async () => {
  const { server, base, leaBrowser, setReply, upload, cardsBase } =
    await readerScene();
  const name = "Nima Zorblax";
  const contact = (value: string) =>
    party(name, "person", [{ key: "Phone", value, where: "p. 1" }]);
  try {
    setReply(invoice([contact("01 99 00 01 02")]));
    await upload(server.browser, "first.txt", name);
    await idle();
    const card = (await allCards(server, cardsBase)).find(
      (c) => c.name === name,
    );
    if (!card) throw Error("missing contact");
    const due = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
    const reply = {
      ...invoice(
        [contact("01 99 00 03 04"), party("Orla Quint", "person")],
        "2026-01-01",
        {
          title: "Reply",
          due,
          dueConfidence: 70,
          replyTo: null,
          replyConfidence: 0,
          question: "Which date?",
        },
      ),
      relations: [
        {
          partyId: 2,
          cardId: card.id,
          relation: "Tenant",
          confidence: 70,
          evidence: "Lease",
        },
      ],
    };
    setReply(reply);
    await upload(server.browser, "second.txt", `${name}, again`);
    await idle();
    const url = `${base}/discoveries`;
    const items = discoveriesSchema.parse(
      await (await server.browser.get(url)).json(),
    );
    checkDiscoveries(items, card.id, due);
    expect(await (await leaBrowser.get(url)).json()).toEqual([]);
    await confirm(items, server, base, cardsBase);
  } finally {
    await server.cleanup();
  }
});

function checkDiscoveries(
  items: ReturnType<typeof discoveriesSchema.parse>,
  cardId: string,
  due: string,
) {
  expect(items).toMatchObject([
    {
      kind: "question",
      cardId,
      relation: "Tenant",
      confidence: 70,
      evidence: "Lease",
    },
    { kind: "deadline", due, title: "Reply" },
    {
      kind: "conflict",
      cardId,
      field: "phone",
      values: [{ value: "+33199000102" }, { value: "+33199000304" }],
    },
  ]);
}

async function confirm(
  items: ReturnType<typeof discoveriesSchema.parse>,
  server: Awaited<ReturnType<typeof readerScene>>["server"],
  base: string,
  cardsBase: string,
) {
  const q = items.find((item) => item.kind === "question");
  if (!q) throw Error("missing question");
  expect(
    (
      await send(
        server.browser,
        `${cardsBase}/questions/${q.questionId}/answer`,
        "POST",
        { answer: "yes" },
      )
    ).status,
  ).toBe(200);
  const graph = knowledgeSchema.parse(
    await (await server.browser.get(`${base}/knowledge`)).json(),
  );
  expect(
    graph.edges.some(
      (e) =>
        e.kind === "relation" && e.confirmed && e.evidence.includes("Tenant"),
    ),
  ).toBe(true);
}
