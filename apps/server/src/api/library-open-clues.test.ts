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
        "Bassin expérimental",
        expect.stringMatching(/Procédé|Technique favorite/),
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
