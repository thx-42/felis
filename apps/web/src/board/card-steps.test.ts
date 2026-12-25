import { expect, test } from "vitest";
import { stepsOf, withStep } from "./card-steps.ts";

test("steps are read apart from the notes around them", () => {
  const { steps, notes } = stepsOf("Avant mardi.\n- [x] Lire\n- [ ] Payer");
  expect(steps.map(({ text, done }) => [text, done])).toEqual([
    ["Lire", true],
    ["Payer", false],
  ]);
  expect(notes).toBe("Avant mardi.");
});

test("a new step follows the last one, or the notes", () => {
  expect(withStep("- [x] Lire\n\nMerci", "Payer")).toBe(
    "- [x] Lire\n- [ ] Payer\n\nMerci",
  );
  expect(withStep("Avant mardi.", "Payer")).toBe("Avant mardi.\n\n- [ ] Payer");
  expect(withStep("", "Payer")).toBe("- [ ] Payer");
});
