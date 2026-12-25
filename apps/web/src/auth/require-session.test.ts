import { expect, test } from "vitest";
import { saysSignedOut } from "./require-session.ts";

test("only an answer that says so signs someone out, not a busy server", () => {
  const refused = (status: number) =>
    saysSignedOut({ data: null, error: { status } });
  expect(saysSignedOut({ data: null, error: null })).toBe(true);
  expect(refused(401)).toBe(true);
  expect([429, 502, 503].map(refused)).toEqual([false, false, false]);
  expect(saysSignedOut({ data: { user: {} }, error: null })).toBe(false);
});
