import type { Role, SidebarMember } from "@felis/shared";
import { expect, test } from "vitest";
import { memberSections } from "./members-list.tsx";

const person = (id: string, kind: "human" | "agent" = "agent") =>
  ({ id, kind, handle: id, displayName: id }) as SidebarMember;
const role = (id: string, memberIds: string[], chief: string | null = null) =>
  ({
    id,
    name: id,
    color: "blue",
    team: chief !== null,
    chiefMemberId: chief,
    memberIds,
  }) as Role;
const titles = {
  owner: "Propriétaire",
  humans: "Humains",
  agents: "Agents",
  none: "Sans rôle",
};
const members = [
  person("teo", "human"),
  person("lea", "human"),
  person("minou"),
  person("veille"),
  person("archi"),
];
const shown = (roles: Role[]) =>
  memberSections(
    members,
    {
      roles,
      members: members.map(({ id, kind }) => ({
        id,
        owner: id === "teo",
        agent: kind === "agent",
      })),
    },
    titles,
  )
    .filter((section) => section.members.length > 0)
    .map((section) => [section.title, section.members.map(({ id }) => id)]);

test("without roles, the humans then the agents", () => {
  expect(shown([])).toEqual([
    ["Humains", ["teo", "lea"]],
    ["Agents", ["minou", "veille", "archi"]],
  ]);
});

test("the owner, then each under their highest role, a chief first, then the rest", () => {
  const roles = [
    role("Amis", ["lea", "veille", "teo"]),
    role("Recherche", ["archi", "minou", "veille"], "archi"),
  ];
  expect(shown(roles)).toEqual([
    ["Propriétaire", ["teo"]],
    ["Amis", ["lea", "veille"]],
    ["Recherche", ["archi", "minou"]],
  ]);
  expect(shown([role("Amis", ["lea"])]).at(-1)).toEqual([
    "Sans rôle",
    ["minou", "veille", "archi"],
  ]);
});
