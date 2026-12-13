import { expect, test } from "vitest";
import { proseWithout } from "./asked.ts";

test("a question the agent also wrote shows only once, in its box", () => {
  const body = "Parfait.\n\nComment préfères-tu ?\n\nComment préfères-tu ?";
  expect(proseWithout(body, "Comment préfères-tu ?")).toBe("Parfait.");
  expect(proseWithout("Note. Et toi ?", "Et toi ?")).toBe("Note. Et toi ?");
});
