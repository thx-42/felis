import { knowledgeSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import {
  cardFact,
  documentEntities,
  documentText,
  personQuestion,
} from "../db/schema.ts";
import { idle } from "../documents/reading-queue.ts";
import { send } from "./people-testing.ts";
import {
  allCards,
  invoice,
  party,
  type ReaderScene,
  readerScene,
} from "./testing-people-docs.ts";

const address = "12 rue des Lilas, 77000 Melun";
function reader({
  upload,
  leaBrowser,
  setReply,
}: Pick<ReaderScene, "upload" | "leaBrowser" | "setReply">) {
  return async (name: string, file: string, relations: unknown[] = []) => {
    const reply = {
      ...invoice([
        {
          ...party(name, "person", [
            { key: "Adresse", value: address, where: "p. 1" },
          ]),
          role: "Client",
        },
      ]),
      data: [{ key: "Amount", value: "42 EUR", where: "p. 1" }],
      relations,
    };
    setReply(reply);
    expect((await upload(leaBrowser, file, `${name}, ${address}`)).status).toBe(
      201,
    );
    await idle();
  };
}
test("the Martin household is linked, kinship is asked and private cards stay hidden", async () => {
  const scene = await readerScene("Zora Martin");
  const { server, base, leaBrowser, leaMemberId, prompt, cardsBase } = scene;
  const read = reader(scene);
  try {
    await read("Léo Martin", "school.txt");
    const leo = (await allCards(server, cardsBase)).find(
      (c) => c.name === "Léo Martin",
    );
    if (!leo) throw Error("missing student");
    await read("M. MARTIN Paul", "rent.txt");
    const couple = "M. et Mme MARTIN";
    const relation = { partyId: 1, cardId: "c2", evidence: address };
    await read(couple, "quote.txt", [
      { ...relation, relation: "Parents", confidence: 79 },
      { ...relation, relation: "Foyer", confidence: 80 },
    ]);
    expect(prompt()).toContain("M. MARTIN Paul");
    expect(prompt()).toContain("Léo Martin");
    // Cards go by a short id: a long one costs tokens in both directions.
    expect(prompt()).not.toContain(leo.id);
    const selfId = await memberAddress(scene);
    const url = `${base}/knowledge`;
    const graph = knowledgeSchema.parse(
      await (await leaBrowser.get(url)).json(),
    );

    checkGraph(graph, selfId);
    checkProposals(server, leo.id, leaMemberId);
    const before = prompt();
    server.db.delete(documentEntities).run();
    expect(
      await (await leaBrowser.get(url, { method: "POST" })).json(),
    ).toEqual(graph);
    expect(prompt()).toBe(before);
    const quote = graph.edges.find((e) => e.kind === "relation")?.from;
    if (!quote) throw Error("missing quote");
    const route = `${url}?path=${encodeURIComponent(quote)}`;
    const local = knowledgeSchema.parse(
      await (await leaBrowser.get(route, { method: "POST" })).json(),
    );
    expect(local.edges.every((e) => e.from === quote || e.to === quote)).toBe(
      true,
    );
    await retry(scene, quote, couple);
  } finally {
    await server.cleanup();
  }
});

test("a private card is absent from another member's graph", async () => {
  const { server, base, leaBrowser, setReply, upload, cardsBase } =
    await readerScene();
  const url = `${base}/knowledge`;
  try {
    setReply(invoice([party("École Azur", "company")]));
    await upload(server.browser, "private.txt", "École Azur");
    await idle();
    const hidden = (await allCards(server, cardsBase)).find(
      (c) => c.name === "École Azur",
    );
    expect(hidden).toBeDefined();
    expect(
      JSON.stringify(await (await leaBrowser.get(url)).json()),
    ).not.toContain(hidden?.id);
  } finally {
    await server.cleanup();
  }
});

function checkProposals(
  server: ReaderScene["server"],
  cardId: string,
  leaMemberId: string,
) {
  expect(server.db.select().from(personQuestion).all()).toContainEqual(
    expect.objectContaining({
      recipientIds: expect.arrayContaining([leaMemberId]),
      question: expect.stringContaining("Parents"),
    }),
  );
  expect(server.db.select().from(cardFact).all()).toContainEqual(
    expect.objectContaining({
      cardId,
      confidence: 80,
      confirmed: false,
      key: expect.stringContaining("Foyer"),
    }),
  );
}

async function retry(
  { server, leaBrowser, setReply, base }: ReaderScene,
  quote: string,
  couple: string,
) {
  setReply(invoice([party(couple, "person")]));
  await leaBrowser.get(
    `${base}/documents/retry?path=${encodeURIComponent(quote)}`,
    { method: "POST" },
  );
  await idle();
  expect(
    server.db
      .select()
      .from(cardFact)
      .all()
      .some((f) => f.key.includes("Foyer")),
  ).toBe(false);
}

function checkGraph(
  graph: ReturnType<typeof knowledgeSchema.parse>,
  id: string,
) {
  expect(graph.nodes.find((node) => node.self)?.id).toBe(id);
  expect(graph.nodes.some((node) => node.id.startsWith("money:"))).toBe(false);
  expect(graph.edges).toContainEqual(
    expect.objectContaining({
      kind: "party",
      label: "Client",
      confirmed: true,
    }),
  );
  expect(graph.edges).toContainEqual(
    expect.objectContaining({ kind: "relation", confirmed: false }),
  );
  const people = new Set(
    graph.nodes.filter((node) => node.kind === "person").map((node) => node.id),
  );
  expect(
    graph.edges.some(
      (edge) =>
        edge.kind === "household" &&
        !edge.confirmed &&
        people.has(edge.from) &&
        people.has(edge.to),
    ),
  ).toBe(true);
}

test("queues the whole library for another reading, for those who manage the workspace only", async () => {
  const { server, base, upload, setReply, prompt, leaBrowser } =
    await readerScene();
  try {
    await upload(server.browser, "one.txt", "First");
    await upload(server.browser, "two.txt", "Second");
    await upload(server.browser, "busy.txt", "Busy");
    await idle();
    server.db
      .update(documentText)
      .set({ stage: "analysis", status: "pending" })
      .where(eq(documentText.path, "documents/busy.txt"))
      .run();
    server.db
      .update(documentText)
      .set({ stage: "failed", status: "failed", text: null })
      .where(eq(documentText.path, "documents/two.txt"))
      .run();
    setReply(invoice([]));
    const url = `${base}/documents/retry-all`;
    const refused = await leaBrowser.get(url, { method: "POST" });
    expect(refused.status).toBe(403);
    const response = await server.browser.get(url, { method: "POST" });
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ count: 2 });
    await idle();
    expect(prompt()).toContain("First");
    expect(prompt()).toContain("Second");
  } finally {
    await idle();
    await server.cleanup();
  }
});

async function memberAddress({ server, cardsBase, leaMemberId }: ReaderScene) {
  const self = (await allCards(server, cardsBase)).find(
    (c) => c.memberId === leaMemberId,
  );
  if (!self) throw Error("missing member");
  const response = await send(
    server.browser,
    `${cardsBase}/${self.id}/facts`,
    "POST",
    { key: "Address", value: address, source: "Member", confidence: 95 },
  );
  expect(response.status).toBe(200);
  return self.id;
}

test("the first reading already connects a reference to an earlier file", async () => {
  const { server, setReply, upload, prompt } = await readerScene();
  try {
    setReply({
      ...invoice([party("Maison Indigo", "company")]),
      data: [{ key: "Référence", value: "DEV-9832", where: "p.1" }],
    });
    await upload(server.browser, "quote.txt", "Devis DEV-9832");
    await idle();
    setReply(invoice([]));
    await upload(server.browser, "payment.txt", "Règlement dev 9832");
    await idle();
    expect(prompt()).toContain("quote.txt");
    expect(prompt()).toContain("DEV-9832");
  } finally {
    await server.cleanup();
  }
});

test("links nameless documents by exact local evidence without disclosing financial identifiers", async () => {
  const { server, base, leaBrowser, setReply, upload, prompt } =
    await readerScene();
  try {
    setReply(invoice([]));
    for (const [name, text] of [
      ["old.txt", "IBAN: FR14 2004 1010 0505 0001 3M02 606\nAnimal: Plume"],
      ["new.txt", "Animal: plume\nIBAN: FR1420041010050500013M02606"],
    ] as const) {
      await upload(leaBrowser, name, text);
      await idle();
      expect(prompt()).not.toContain("2004");
    }
    const graph = knowledgeSchema.parse(
      await (await leaBrowser.get(`${base}/knowledge`)).json(),
    );
    const shared = graph.edges.filter(
      (e) => e.from.startsWith("documents/") && e.to.startsWith("documents/"),
    );
    expect(shared.map((e) => e.evidence)).toEqual(
      expect.arrayContaining(["Animal", "IBAN · ••••2606"]),
    );
    expect(JSON.stringify(graph)).not.toContain("2004");
    expect(graph.edges.some((e) => e.kind === "party")).toBe(false);
  } finally {
    await server.cleanup();
  }
});
