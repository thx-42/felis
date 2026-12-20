import { knowledgeSchema } from "@felis/shared";
import { expect, test } from "vitest";
import { cardFact, documentEntities, personQuestion } from "../db/schema.ts";
import { idle } from "../documents/reading-queue.ts";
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
        party(name, "person", [
          { key: "Adresse", value: address, where: "p. 1" },
        ]),
      ]),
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
  const scene = await readerScene("Léo Martin");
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
    const relation = { party: couple, cardId: leo.id, evidence: address };
    await read(couple, "quote.txt", [
      { ...relation, relation: "Parents", confidence: 79 },
      { ...relation, relation: "Foyer", confidence: 80 },
    ]);
    expect(prompt()).toContain("M. MARTIN Paul");
    expect(prompt()).toContain(leo.id);
    const url = `${base}/knowledge`;
    const graph = knowledgeSchema.parse(
      await (await leaBrowser.get(url)).json(),
    );
    expect(
      graph.edges.some(
        (e) => e.kind === "household" && (e.from === leo.id || e.to === leo.id),
      ),
    ).toBe(true);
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
