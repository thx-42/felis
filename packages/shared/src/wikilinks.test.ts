import { expect, test } from "vitest";
import { linkTarget, replaceWikilinks } from "./wikilinks.ts";

test("links in code stay as they are; others give their target", () => {
  const body = [
    "Voir [[Old#Intro|Start]] et `[[Code]]`.",
    "```",
    "[[Fenced]]",
    "```",
    "Puis [[ Projets/Plan ]].",
  ].join("\n");
  const targets: string[] = [];
  const out = replaceWikilinks(body, (inner) => {
    targets.push(linkTarget(inner));
    return "*";
  });
  expect(targets).toEqual(["Old", "Projets/Plan"]);
  expect(out).toBe(
    ["Voir * et `[[Code]]`.", "```", "[[Fenced]]", "```", "Puis *."].join("\n"),
  );
});
