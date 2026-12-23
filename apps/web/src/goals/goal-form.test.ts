import { expect, test } from "vitest";
import { criterion, goalBody, titleFrom } from "./goal-form.ts";

test("a goal takes its title from what is wanted", () => {
  expect(titleFrom("  Comparer trois hôtels\nÀ Séoul, en mai.")).toBe(
    "Comparer trois hôtels",
  );
  const long = `Refaire ${"tout le site ".repeat(10)}`;
  expect(titleFrom(long).length).toBeLessThanOrEqual(80);
  expect(titleFrom(long)).toMatch(/(tout|le|site)…$/);
  const body = goalBody({
    title: "",
    objective: "Une app",
    criteria: [criterion("Elle démarre"), criterion()],
    maxTurns: 40,
    effort: "high",
    inCharge: "member:m1",
  });
  expect(body).toMatchObject({
    title: "Une app",
    criteria: ["Elle démarre"],
    effort: "high",
  });
});
