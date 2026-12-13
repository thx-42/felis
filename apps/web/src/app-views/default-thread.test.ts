import type { Sidebar } from "@felis/shared";
import { expect, test } from "vitest";
import { firstThread } from "./default-thread.ts";
import { quietRoom } from "./testing-room.ts";

function sidebar(ids: string[]): Sidebar {
  return {
    rooms: ids.map((id) => ({
      id,
      name: id,
      description: "",
      mainThreadId: `main-${id}`,
      principalAgentMemberId: null,
      categoryId: null,
      ...quietRoom,
      threads: [{ id: `sub-${id}`, title: "Un fil", unread: 0, working: [] }],
    })),
    categories: [],
    members: [],
  };
}

test("lands in the first room, never in one of its threads", () => {
  expect(firstThread(sidebar(["r1", "r2"]))).toEqual({
    roomId: "r1",
    threadId: "main-r1",
  });
});

test("returns undefined without a room", () => {
  expect(firstThread(sidebar([]))).toBeUndefined();
  expect(firstThread(undefined)).toBeUndefined();
});

test("lands back in the session one left in the first room", () => {
  const kept = (value: string) =>
    ({ getItem: () => value }) as unknown as Storage;
  expect(firstThread(sidebar(["r1"]), kept("sub-r1"))?.threadId).toBe("sub-r1");
  expect(firstThread(sidebar(["r1"]), kept("gone"))?.threadId).toBe("main-r1");
});
