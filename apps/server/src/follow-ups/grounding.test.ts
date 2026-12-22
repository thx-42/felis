import { expect, test } from "vitest";
import { isStaleFollowUp } from "./grounding.ts";

const daysAgo = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

test("a paper more than a year old calls for nothing", () => {
  expect(isStaleFollowUp(null, "2012-03-01")).toBe(true);
  expect(isStaleFollowUp("2013-01-31", "2013-01-01")).toBe(true);
  expect(isStaleFollowUp("2013-01-31", null)).toBe(false);
  expect(isStaleFollowUp(null, daysAgo(30))).toBe(false);
  expect(isStaleFollowUp(daysAgo(20), daysAgo(50))).toBe(false);
  expect(isStaleFollowUp("2099-01-01", "2012-03-01")).toBe(false);
  expect(isStaleFollowUp(null, null)).toBe(false);
});
