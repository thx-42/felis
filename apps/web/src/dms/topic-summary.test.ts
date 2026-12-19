import { expect, test } from "vitest";
import { topicSummary } from "./topic-summary.ts";

const sentences = new Intl.Segmenter("fr", { granularity: "sentence" });
test("the summary skips a greeting and removes link syntax", () => {
  expect(
    topicSummary(
      "Bonjour. J’ai retenu **trois hôtels** à [Séoul](https://example.test). Voir la liste.",
      sentences,
    ),
  ).toBe("J’ai retenu trois hôtels à Séoul.");
});
test("short answers keep meaningful identifiers", () => {
  expect(topicSummary("Annulé pour #42.", sentences)).toBe("Annulé pour #42.");
});
