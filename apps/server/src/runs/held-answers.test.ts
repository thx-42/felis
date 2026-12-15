import { expect, test } from "vitest";
import { createHeldAnswers } from "./held-answers.ts";

test("two runs decided during a third resume in turn; a cancelled one is skipped", () => {
  const held = createHeldAnswers();
  held.hold("t1", "run-a", "oui");
  held.hold("t1", "run-b", undefined);
  held.hold("t1", "run-a", "non");
  const cancelled = new Set(["run-a"]);
  const started: string[] = [];
  const resume = (runId: string, answer?: string) => {
    if (cancelled.has(runId)) return false;
    started.push(`${runId}:${answer ?? ""}`);
    return true;
  };
  expect(held.release("t1", resume)).toBe(true);
  expect(started).toEqual(["run-b:"]);
  expect(held.release("t1", resume)).toBe(false);

  cancelled.clear();
  held.hold("t1", "run-a", "oui");
  held.hold("t1", "run-b", undefined);
  held.hold("t1", "run-a", "non");
  held.release("t1", resume);
  held.release("t1", resume);
  expect(started.slice(1)).toEqual(["run-b:", "run-a:non"]);
});
