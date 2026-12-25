import { knowledgeSchema } from "@felis/shared";
import { expect, test } from "vitest";
import { idle } from "../documents/reading-queue.ts";
import { invoice, party, readerScene } from "./testing-people-docs.ts";

test("unknown fields bridge stored readings, different labels, short values and unlabeled text", async () => {
  const { server, base, leaBrowser, setReply, upload, prompt } =
    await readerScene();
  const field = (key: string, value: string) => ({ key, value, where: "p. 1" });
  try {
    setReply({
      ...invoice([
        party("Nora Sable", "person", [
          field("Technique favorite", "Laque de coquille d’œuf"),
        ]),
      ]),
      data: [field("Bassin expérimental", "Étang-du-Loup")],
    });
    await upload(
      leaBrowser,
      "first.txt",
      "Étage 7 : B\nMarquage en cours UQ-73BB. La navigation polaire expérimentale arctique reprend.",
    );
    await idle();
    setReply(invoice([]));
    await upload(
      leaBrowser,
      "second.txt",
      "Visite de l'ETANG DU LOUP demain.\nProcédé：Laque de coquille d'œuf\nEtage 7 = B\nRecopie du lot UQ-73BB. Annulation de la navigation polaire experimentale arctique.",
    );
    await idle();
    const before = prompt();
    const graph = knowledgeSchema.parse(
      await (await leaBrowser.get(`${base}/knowledge`)).json(),
    );
    const shared = graph.edges.filter(
      (e) => e.from.startsWith("documents/") && e.to.startsWith("documents/"),
    );
    expect(shared.map((e) => e.evidence)).toEqual(
      expect.arrayContaining([
        "Bassin expérimental · Étang-du-Loup",
        expect.stringMatching(/(Procédé|Technique favorite) · Laque/),
        expect.stringMatching(/tage 7/),
        "# · ••••73BB",
        expect.stringMatching(/navigation polaire exp/),
      ]),
    );
    expect(prompt()).toBe(before);
  } finally {
    await server.cleanup();
  }
});

test("a quote is named by its words, and a card is not tied to its own file by it", async () => {
  const { server, base, leaBrowser, setReply, upload } = await readerScene();
  const shared = async () => {
    const graph = knowledgeSchema.parse(
      await (await leaBrowser.get(`${base}/knowledge`)).json(),
    );
    return graph.nodes
      .filter((one) => one.kind === "value")
      .map((one) => one.label);
  };
  try {
    setReply(
      invoice([
        party("Nora Sable", "person", [
          {
            key: "Emploi",
            value: "signe « Gardienne du phare »",
            where: "p. 1",
          },
        ]),
      ]),
    );
    await upload(leaBrowser, "one.txt", "Nora, « Gardienne du phare ».");
    await idle();
    expect(await shared()).toEqual([]);
    setReply(invoice([]));
    await upload(leaBrowser, "two.txt", "Avis de la « Gardienne du phare ».");
    await idle();
    expect(await shared()).toContain("« Gardienne du phare »");
  } finally {
    await server.cleanup();
  }
});

test("a field stating a known address or number joins its point instead of adding one", async () => {
  const { server, base, leaBrowser, setReply, upload } = await readerScene();
  const field = (key: string, value: string) => ({ key, value, where: "p. 1" });
  try {
    setReply(
      invoice([
        party("Nora Sable", "person", [
          field("Adresse", "14 avenue des Lilas, 69100 Villeurbanne"),
          field("Numéro de sécurité sociale", "2 81 03 69 123 456 78"),
        ]),
      ]),
    );
    await upload(leaBrowser, "one.txt", "SIRET : 732 829 320 00074");
    await idle();
    setReply(invoice([]));
    await upload(
      leaBrowser,
      "two.txt",
      "Adresse : 14 avenue des Lilas\nSIRET : 732 829 320 00074\nNuméro de sécurité sociale : 2 81 03 69 123 456 78",
    );
    await idle();
    const graph = knowledgeSchema.parse(
      await (await leaBrowser.get(`${base}/knowledge`)).json(),
    );
    const points = graph.nodes.filter((one) => one.kind === "value");
    expect(points.map((one) => one.label).sort()).toEqual([
      "14 avenue des Lilas",
      "732 829 320 00074",
      "••••5678",
    ]);
    expect(graph.edges.filter((e) => e.evidence.includes("03 69 123"))).toEqual(
      [],
    );
  } finally {
    await server.cleanup();
  }
});
