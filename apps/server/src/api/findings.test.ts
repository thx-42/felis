import {
  circleSchema,
  findingsCardSchema,
  knowledgeSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { cardFact, message } from "../db/schema.ts";
import { idle } from "../documents/reading-queue.ts";
import { send } from "./people-testing.ts";
import {
  invoice,
  party,
  type ReaderScene,
  readerScene,
} from "./testing-people-docs.ts";

function cards(scene: ReaderScene) {
  return scene.server.db
    .select()
    .from(message)
    .all()
    .flatMap((row) => findingsCardSchema.safeParse(row.card).data ?? []);
}
const address = {
  key: "Adresse",
  value: "12 rue des Nuages Fictifs",
  where: "p. 1",
};
const tenants = [
  party("Lune Azur", "person", [address]),
  party("Plume Flocon", "person", [address]),
];
test("a receipt groups its tenants, posts a private review and remembers a rejection", async () => {
  const scene = await readerScene();
  const { server, base, leaBrowser, cardsBase, setReply, upload } = scene;
  try {
    setReply({ ...invoice(tenants), title: "Quittance" });
    await upload(server.browser, "rent.txt", "Quittance");
    await idle();
    const graph = knowledgeSchema.parse(
      await (await server.browser.get(`${base}/knowledge`)).json(),
    );
    const circle = graph.circles.find((c) => c.name.includes(address.value));
    expect(circle).toBeDefined();
    expect(graph.nodes.filter((n) => n.circleId === circle?.id)).toHaveLength(
      2,
    );
    expect(cards(scene)).toHaveLength(1);
    const [a, b] = cards(scene)[0]?.items ?? [];
    if (!a || !b) throw Error("missing facts");
    expect(a.documentTitle).toBe("Quittance");
    const url = (item: typeof a) =>
      `${cardsBase}/${item.cardId}/facts/${item.id}`;
    expect((await send(leaBrowser, `${url(a)}/reject`, "POST")).status).toBe(
      404,
    );
    expect(
      (await send(server.browser, `${url(a)}/reject`, "POST")).status,
    ).toBe(204);
    expect(
      (await send(server.browser, `${url(b)}/confirm`, "POST")).status,
    ).toBe(204);
    expect(cards(scene)[0]?.items.map((item) => item.status)).toEqual([
      "rejected",
      "confirmed",
    ]);
    expect(
      server.db.select().from(cardFact).where(eq(cardFact.id, b.id)).get()
        ?.confirmed,
    ).toBe(true);
    await retry(scene, a);
  } finally {
    await server.cleanup();
  }
});

test("a person placed in a circle by a human stays there", async () => {
  const { server, base, cardsBase, setReply, upload } = await readerScene();
  try {
    const circle = circleSchema.parse(
      await (
        await send(server.browser, `${cardsBase}/circles`, "POST", {
          name: "Amis",
        })
      ).json(),
    );
    await send(server.browser, cardsBase, "POST", {
      kind: "person",
      name: "Lune Azur",
      circleId: circle.id,
    });
    setReply(invoice(tenants));
    await upload(server.browser, "receipt.txt", "Quittance");
    await idle();
    const graph = knowledgeSchema.parse(
      await (await server.browser.get(`${base}/knowledge`)).json(),
    );
    expect(graph.nodes.find((n) => n.label === "Lune Azur")?.circleId).toBe(
      circle.id,
    );
  } finally {
    await server.cleanup();
  }
});

async function retry(
  scene: ReaderScene,
  a: { path: string | null; cardId: string },
) {
  const { server, base, setReply } = scene;
  setReply(
    invoice(
      tenants.map((t) => ({
        ...t,
        data: [{ ...address, value: "12 RUE  des Nuages Fictifs" }],
      })),
    ),
  );
  await send(
    server.browser,
    `${base}/documents/retry?path=${encodeURIComponent(a.path ?? "")}`,
    "POST",
  );
  await idle();
  expect(
    server.db
      .select()
      .from(cardFact)
      .where(eq(cardFact.cardId, a.cardId))
      .all(),
  ).toEqual([]);
}

test("one review gathers two queued files and settles an uploader's question", async () => {
  const scene = await readerScene();
  const { server, leaBrowser, setReply, upload, cardsBase } = scene;
  try {
    setReply(
      invoice([
        {
          ...party("Brume Diaphane", "person"),
          about: { text: "Artiste", confidence: 60, fromKnowledge: true },
        },
      ]),
    );
    await upload(leaBrowser, "first.txt", "Brume");
    await idle();
    const item = cards(scene)[0]?.items[0];
    if (!item) throw Error("missing question");
    expect(item.kind).toBe("question");
    expect(
      (
        await send(
          leaBrowser,
          `${cardsBase}/questions/${item.id}/answer`,
          "POST",
          { answer: "no" },
        )
      ).status,
    ).toBe(200);
    expect(cards(scene)[0]?.items[0]?.status).toBe("rejected");
    setReply(invoice(tenants));
    await Promise.all(
      ["a.txt", "b.txt"].map((name) => upload(leaBrowser, name, "Receipt")),
    );
    await idle();
    expect(cards(scene)).toHaveLength(2);
  } finally {
    await server.cleanup();
  }
});

test("a couple, a man and a woman, joins the person with the same surname and address from a previous reading", async () => {
  const { server, base, upload, setReply } = await readerScene();
  try {
    for (const name of ["Zorblax AZUR", "M. et Mme AZUR"]) {
      setReply(invoice([party(name, "person", [address])]));
      await upload(
        server.browser,
        name.startsWith("Zorblax") ? "one.txt" : "two.txt",
        name,
      );
      await idle();
    }
    const graph = knowledgeSchema.parse(
      await (await server.browser.get(`${base}/knowledge`)).json(),
    );
    const circle = graph.circles.find((c) => c.name.includes(address.value));
    expect(circle).toBeDefined();
    expect(
      graph.nodes.filter((node) => node.circleId === circle?.id),
    ).toHaveLength(3);
  } finally {
    await server.cleanup();
  }
});

test("rejecting a relation retires its edge and blocks the next proposal", async () => {
  const scene = await readerScene();
  const { server, base, cardsBase, setReply, upload } = scene;
  try {
    setReply(invoice(tenants));
    await upload(server.browser, "first.txt", "Quittance");
    await idle();
    const id = cards(scene)[0]?.items[0]?.cardId;
    if (!id) throw Error("missing tenant");
    const name = "Maison Indigo";
    const reply = {
      ...invoice([party(name, "company")]),
      relations: [
        {
          party: name,
          cardId: id,
          relation: "Bailleur",
          evidence: "Bail",
          confidence: 84,
        },
      ],
    };
    setReply(reply);
    await upload(server.browser, "lease.txt", "Bail");
    await idle();
    const relation = cards(scene)
      .flatMap((card) => card.items)
      .find((item) => item.key.includes("Bailleur"));
    if (!relation?.path) throw Error("missing relation");
    expect(
      (
        await send(
          server.browser,
          `${cardsBase}/${id}/facts/${relation.id}/reject`,
          "POST",
        )
      ).status,
    ).toBe(204);
    for (const link of reply.relations) link.confidence = 100;
    const retry = await send(
      server.browser,
      `${base}/documents/retry?path=${encodeURIComponent(relation.path)}`,
      "POST",
    );
    expect(retry.status).toBe(202);
    await idle();
    const graph = knowledgeSchema.parse(
      await (await server.browser.get(`${base}/knowledge`)).json(),
    );
    expect(graph.edges.some((edge) => edge.kind === "relation")).toBe(false);
    expect(cards(scene)).toHaveLength(2);
  } finally {
    await server.cleanup();
  }
});

test("automatic links use the saved threshold and only doubtful facts reach chat", async () => {
  const scene = await readerScene();
  const { server, base, setReply, upload } = scene;
  try {
    const tenant = {
      ...party("Lune Azur", "person"),
      data: [{ ...address, confidence: 85 }],
    };
    setReply(invoice([tenant]));
    await upload(server.browser, "rent.txt", "Quittance");
    await idle();
    const [fact] = server.db.select().from(cardFact).all();
    expect(fact).toMatchObject({ confidence: 85, confirmed: true });
    expect(cards(scene)).toEqual([]);
    const url = `${base}/confidence`;
    const saved = await send(server.browser, url, "PUT", { threshold: 75 });
    expect(saved.status).toBe(200);

    const owner = party("Maison Indigo", "company");
    const link = { party: owner.name, cardId: fact?.cardId, evidence: "Bail" };
    const reply = {
      ...invoice([owner]),
      relations: [
        { ...link, relation: "Bailleur", confidence: 75 },
        { ...link, relation: "Gestionnaire", confidence: 74 },
      ],
    };
    setReply(reply);
    await upload(server.browser, "lease.txt", "Bail");
    await idle();
    const graph = knowledgeSchema.parse(
      await (await server.browser.get(`${base}/knowledge`)).json(),
    );
    expect(graph.edges.filter((e) => e.kind === "relation")).toMatchObject([
      { confirmed: true, confidence: 75, to: fact?.cardId },
    ]);
    expect(cards(scene).flatMap((c) => c.items)).toMatchObject([
      { key: expect.stringContaining("Gestionnaire") },
    ]);
  } finally {
    await server.cleanup();
  }
});
