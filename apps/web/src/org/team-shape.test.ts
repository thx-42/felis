import type { Org, SidebarMember } from "@felis/shared";
import { expect, test } from "vitest";
import { bossOf, teamShape } from "./team-shape.ts";

const agent = (id: string): SidebarMember => ({
  id,
  kind: "agent",
  handle: id,
  displayName: id,
});
const members: SidebarMember[] = [
  { id: "leo", kind: "human", handle: "leo", displayName: "Léo" },
  ...["caramel", "luna", "olive", "tofu"].map(agent),
];
const org: Org = {
  groups: [
    {
      id: "g",
      name: "Voyages",
      color: "pink",
      chiefMemberId: "luna",
      position: 0,
    },
  ],
  places: [
    { memberId: "olive", reportsTo: "leo", groupId: null },
    { memberId: "luna", reportsTo: "olive", groupId: "g" },
    { memberId: "caramel", reportsTo: "luna", groupId: "g" },
  ],
};

test("who leads, the groups with their chief first, then the others", () => {
  const { tops, teams, loose } = teamShape(members, org);
  expect(tops.map((one) => one.id)).toEqual(["olive"]);
  expect(teams[0]?.agents.map((one) => one.id)).toEqual(["luna", "caramel"]);
  expect(loose.map((one) => one.id)).toEqual(["tofu"]);
});

test("a group answers to whom its chief answers to", () => {
  expect(bossOf(members, org, "luna")?.id).toBe("olive");
  expect(bossOf(members, org, "tofu")).toBeUndefined();
});
