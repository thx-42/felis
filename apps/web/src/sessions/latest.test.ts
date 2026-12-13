import { expect, test } from "vitest";
import { latestSession } from "./latest.ts";

const thread = (id: string, unread = 0, temporary = false) => ({
  id,
  unread,
  temporary,
});

test("opens what waits to be read, else the newest session", () => {
  expect(latestSession([thread("a", 2), thread("b")], "main")).toBe("a");
  expect(latestSession([thread("a"), thread("b")], "main")).toBe("b");
  expect(latestSession([thread("t", 0, true)], "main")).toBe("main");
});

test("the session one left in comes first, if it still exists", () => {
  const threads = [
    { id: "a", unread: 2 },
    { id: "b", unread: 0 },
  ];
  expect(latestSession(threads, "main", "b")).toBe("b");
  expect(latestSession(threads, "main", "gone")).toBe("a");
});
