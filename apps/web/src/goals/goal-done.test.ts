import { expect, test } from "vitest";
import { deliverablesOf } from "./goal-done.tsx";

test("a report's links become its clickable deliverables", () => {
  const report =
    "Voir [Comparatif des hôtels](https://example.test/hotels) et [la note](https://example.test/note).\n\n![capture](https://example.test/shot.png)\n\n[la note](https://example.test/note)";
  expect(deliverablesOf(report)).toEqual([
    { label: "Comparatif des hôtels", href: "https://example.test/hotels" },
    { label: "la note", href: "https://example.test/note" },
  ]);
});

test("report shortcuts only open web links", () => {
  expect(
    deliverablesOf(
      "[a](javascript:alert) [b](data:text/html,hi) [c](https://)",
    ),
  ).toEqual([]);
});

test("an address with parentheses is kept whole", () => {
  const href = "https://example.test/wiki/Ada_(language)";
  expect(deliverablesOf(`[Ada](${href}).`)).toEqual([{ label: "Ada", href }]);
});
