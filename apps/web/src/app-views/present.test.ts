import type { SidebarMember } from "@felis/shared";
import { expect, test } from "vitest";
import { participants } from "./present.ts";
import { quietRoom } from "./testing-room.ts";

test("only shows a responder who can still answer in the conversation", () => {
  const agent: SidebarMember = {
    id: "m",
    kind: "agent",
    agentId: "a",
    displayName: "Moka",
    handle: "moka",
  };
  const room = {
    ...quietRoom,
    id: "r",
    name: "R",
    mainThreadId: "t",
    categoryId: null,
    description: "",
    threads: [],
    principalAgentMemberId: "m",
  };
  expect(participants(room, [agent]).responder).toBe(agent);
  expect(
    participants({ ...room, writerIds: [] }, [agent]).responder,
  ).toBeUndefined();
  expect(participants(undefined, [agent], "a").responder).toBe(agent);
  expect(
    participants(undefined, [{ ...agent, retired: true }], "a").responder,
  ).toBeUndefined();
});
