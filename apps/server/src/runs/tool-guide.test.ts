import { expect, test } from "vitest";
import { cardAsText } from "./tool-guide.ts";

test("a past show_ui card keeps its visible text, in order, and is capped", () => {
  const text = cardAsText(
    {
      kind: "ui",
      title: "Météo",
      components: [
        { id: "root", component: "Column", children: ["a", "b", "c"] },
        { id: "a", component: "Text", text: "Lundi :\n  soleil" },
        { id: "b", component: "Button", label: "Ignored" },
        { id: "c", component: "Text", text: { "@path": "/weather/tuesday" } },
      ],
      data: { weather: { tuesday: "Mardi : pluie" } },
    },
    "fr",
  );
  expect(text).toContain("Météo");
  expect(text).toContain("(4 composants)");
  expect(text).toContain("Lundi : soleil\nMardi : pluie");
  expect(text).not.toContain("Ignored");

  const long = cardAsText(
    {
      kind: "ui",
      components: [
        { id: "root", component: "Text", text: "mot ".repeat(1000) },
      ],
      data: {},
    },
    "en",
  );
  expect(long.length).toBeLessThan(1700);
  expect(long).toMatch(/mot…$/);
});
