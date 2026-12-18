import { afterEach, expect, test } from "vitest";
import { logUnreadableCardsTo, readCard } from "./card.ts";

afterEach(() => {
  logUnreadableCardsTo(undefined);
});

test("a stored card of an unknown kind reads as none, with a warning", () => {
  const warnings: unknown[] = [];
  logUnreadableCardsTo({
    warn: (context: unknown) => {
      warnings.push(context);
    },
  } as Parameters<typeof logUnreadableCardsTo>[0]);
  expect(readCard(null)).toBeNull();
  const choices = {
    kind: "choices",
    question: "Thé ?",
    options: [],
    multiple: false,
  };
  expect(readCard(choices)).toMatchObject(choices);
  expect(warnings).toHaveLength(0);
  expect(readCard({ kind: "from-another-branch", secret: "x" })).toBeNull();
  expect(readCard({ kind: { nested: "leak" } })).toBeNull();
  expect(warnings).toEqual([
    expect.objectContaining({ kind: "from-another-branch" }),
    expect.objectContaining({ kind: undefined }),
  ]);
  expect(JSON.stringify(warnings)).not.toContain('"x"');
  expect(JSON.stringify(warnings)).not.toContain("leak");
});
