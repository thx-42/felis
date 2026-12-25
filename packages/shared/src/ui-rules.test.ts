import { expect, test } from "vitest";
import type { UiCard } from "./card.ts";
import { uiProblems } from "./ui-rules.ts";

type Component = UiCard["components"][number];
const card = (...components: Component[]): UiCard => ({
  kind: "ui",
  components: [
    {
      id: "root",
      component: "Column",
      children: components.map(({ id }) => id),
    },
    ...components,
  ],
  data: {},
});
const text = (id: string, value: string): Component => ({
  id,
  component: "Text",
  text: value,
});
const button = (id: string, variant = "default"): Component => ({
  id,
  component: "Button",
  child: `${id}_l`,
  variant,
});

test("a card with one clear button and a few fields breaks nothing", () => {
  expect(
    uiProblems(
      card(
        { id: "name", component: "TextField", label: "Nom" },
        button("go", "primary"),
        text("go_l", "Réserver la table"),
      ),
    ),
  ).toEqual([]);
});

test("says which measurable rules a card breaks", () => {
  const cells = ["a", "b", "c", "d", "e", "f"];
  const broken = card(
    text("title", "🏨 Comparatif"),
    { id: "row", component: "Row", children: cells },
    ...cells.map((id) => text(id, id)),
    button("ok", "primary"),
    text("ok_l", "Valider"),
    button("more", "primary"),
    text("more_l", "En savoir plus"),
    button("x"),
    button("y"),
    button("z"),
  );
  expect(uiProblems(broken)).toEqual([
    { rule: "primary", kind: "several", count: 2 },
    { rule: "primary", kind: "vague", label: "Valider" },
    { rule: "narrow", count: 6 },
    { rule: "few", kind: "buttons", count: 5 },
    { rule: "real", label: "🏨 Comparatif" },
  ]);
});

test("what the data holds is the human's, not the agent's drawing", () => {
  const bound = card({
    id: "t",
    component: "Text",
    text: { "@path": "/message" },
  });
  expect(uiProblems({ ...bound, data: { message: "Super 🎉" } })).toEqual([]);
});
