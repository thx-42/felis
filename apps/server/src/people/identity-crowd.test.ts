import { expect, test } from "vitest";
import { bestCandidate, decide, type Resolvable } from "./identity-resolve.ts";

const crowd: Resolvable[] = Array.from({ length: 1000 }, (_, i) => ({
  kind: "person",
  names: [`Person${String.fromCharCode(97 + (i % 26))}${i} Family${i}`],
  facts: [],
}));
const maries: Resolvable[] = Array.from({ length: 30 }, (_, i) => ({
  kind: "person",
  names: [`Marie Name${i}`],
  facts: [],
}));
const cards: Resolvable[] = [
  ...crowd,
  ...maries,
  { kind: "person", names: ["Mme MARTIN Marie"], facts: [] },
];

test("the same first and family name is one person even in a large space", () => {
  const best = bestCandidate(
    "Marie MARTIN",
    { kind: "person", data: [] },
    cards,
    85,
  );
  expect(decide(best, 85, "person")).toBe("link");
  expect(best?.candidate.names[0]).toBe("Mme MARTIN Marie");
});

test("a son written with his father's full name is not silently merged", () => {
  const home = { key: "Adresse", value: "22 rue du Port, 17000 La Rochelle" };
  const best = bestCandidate(
    "M. Jean DURAND (fils)",
    { kind: "person", data: [home] },
    [{ kind: "person", names: ["M. Jean DURAND"], facts: [home] }],
    85,
  );
  expect(decide(best, 85, "person")).not.toBe("link");
});
