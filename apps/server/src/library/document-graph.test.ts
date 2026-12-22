import { and, eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import {
  invoice,
  party,
  type ReaderScene,
  readerScene,
} from "../api/testing-people-docs.ts";
import { card } from "../db/schema.ts";
import { idle } from "../documents/reading-queue.ts";
import { cardGraph } from "./document-graph.ts";

let scene: ReaderScene | undefined;

afterEach(async () => {
  await idle();
  await scene?.server.cleanup();
  scene = undefined;
});

test("a card with many files shows them by category, and few names around it", async () => {
  scene = await readerScene();
  const { server, ws, setReply, upload } = scene;
  const types = [
    ...["Facture", "facture", " FACTURE", "Contrat", "contrat"],
    ...["Avis", "Devis", "Reçu", "Bail", "Relevé", "Courrier"],
  ];
  for (const [index, type] of types.entries()) {
    const others = index === 0 ? 9 : 0;
    setReply({
      ...invoice([
        party("Acme Corp", "company"),
        ...Array.from({ length: others }, (_, i) =>
          party(`Société ${"ABCDEFGHIJ"[i]?.repeat(6)}`, "company"),
        ),
      ]),
      type,
    });
    await upload(server.browser, `acme-${index}.txt`, `Acme Corp ${index}.`);
    await idle();
  }
  setReply(
    invoice([
      party("Acme Corp", "company"),
      party("Dupont Bâtiment", "company"),
    ]),
  );
  await upload(server.browser, "last.txt", "Acme Corp et Dupont.");
  await idle();
  const acme = server.db
    .select()
    .from(card)
    .where(and(eq(card.workspaceId, ws), eq(card.name, "Acme Corp")))
    .get();
  if (!acme) throw new Error("no card for Acme Corp");

  const graph = await cardGraph(
    { db: server.db, dataDir: server.dataDir },
    ws,
    "all",
    acme,
  );
  const groups = graph.nodes.filter((node) => node.kind === "group");
  expect(groups.slice(0, 2)).toMatchObject([
    { title: "Facture", count: 4 },
    { title: "Contrat", count: 2 },
  ]);
  expect(groups.map((node) => node.id).slice(-2)).toEqual([
    "group:other-types",
    "group:other-people",
  ]);
  expect(groups.map((node) => node.count).slice(-2)).toEqual([2, 2]);
  expect(graph.nodes.filter((node) => node.kind === "document")).toEqual([]);
  // The card in the middle, then eight others.
  expect(graph.nodes.filter((node) => node.kind === "person")).toHaveLength(9);
});
