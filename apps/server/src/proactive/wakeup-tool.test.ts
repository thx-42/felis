import { expect, test } from "vitest";
import { wakeupInputFor } from "./wakeup-tool.ts";

test("an agent can come back months later to check an improvement, not beyond a year", () => {
  const input = wakeupInputFor("fr");
  const note = "Contrôle de la relance des devis";
  expect(input.safeParse({ inMinutes: 90 * 24 * 60, note }).success).toBe(true);
  expect(input.safeParse({ inMinutes: 366 * 24 * 60, note }).success).toBe(
    false,
  );
});
